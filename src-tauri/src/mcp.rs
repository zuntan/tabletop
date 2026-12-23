use crate::connection_target;
use rmcp::{
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler, ServiceExt,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{io, net::SocketAddr, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::TcpStream,
    sync::Mutex,
    time::timeout,
};

#[derive(Clone)]
struct DesktopMcp {
    state: Arc<Mutex<Session>>,
}
struct Session {
    target: SocketAddr,
    stream: Option<TcpStream>,
    pending: bool,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct SetTarget {
    /// Application endpoint, for example tcp://127.0.0.1:4318. No secrets belong here.
    uri: String,
}
#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct Connect {
    /// Optional display name, up to 40 characters. Not a credential.
    name: Option<String>,
}
impl Session {
    async fn exchange(&mut self, hello: Option<String>) -> io::Result<Value> {
        let mut stream = if let Some(name) = hello {
            let mut s = TcpStream::connect(self.target).await?;
            let bytes = serde_json::to_vec(&json!({"protocol":"tabletop/1","name":name}))?;
            if bytes.len() > 512 {
                return Err(io::ErrorKind::InvalidInput.into());
            }
            s.write_u16(bytes.len() as u16).await?;
            s.write_all(&bytes).await?;
            s
        } else {
            let Some(mut s) = self.stream.take() else {
                return Ok(json!({"state":"disconnected"}));
            };
            s.write_u8(0).await?;
            s
        };
        let mut line = String::new();
        BufReader::new((&mut stream).take(1024 * 1024))
            .read_line(&mut line)
            .await?;
        let answer: Value = serde_json::from_str(&line)?;
        if matches!(answer["state"].as_str(), Some("connected" | "pending")) {
            self.stream = Some(stream);
        }
        Ok(answer)
    }
    async fn info(&mut self, hello: Option<String>) -> Value {
        let mut data = match timeout(Duration::from_secs(12), self.exchange(hello)).await {
            Ok(Ok(value)) if value.is_object() => value,
            _ => {
                json!({"state":"disconnected","message":"Open Tabletop and check the endpoint. A previous request may have been rejected, expired or disconnected."})
            }
        };
        self.pending = data["state"] == "pending";
        data["endpoint"] = json!(format!("tcp://{}", self.target));
        data["connected"] = json!(data["state"] == "connected");
        data["connectionSupported"] = json!(true);
        if data["desks"].is_null() {
            data["desks"] = json!([]);
        }
        data
    }
}
const MAX_COMMAND: usize = 4 * 1024 * 1024;
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Target {
    /// Exact deskId from desk_connections.
    desk_id: String,
}
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Edit {
    /// Exact deskId from desk_connections.
    desk_id: String,
    /// Atomic Tabletop operations, e.g. [{"kind":"add","object":{"id":"note","type":"text","text":"Hello"}}].
    operations: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    actor: Option<String>,
    /// Use the revision from desk_summary to guard against concurrent changes.
    #[serde(skip_serializing_if = "Option::is_none")]
    expected_revision: Option<u64>,
    /// desk (default) or exact.
    #[serde(skip_serializing_if = "Option::is_none")]
    snap: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    snap_anchor_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    duration_ms: Option<f64>,
}
#[derive(Deserialize, Serialize)]
#[serde(tag = "method", rename_all = "snake_case")]
pub(crate) enum Command {
    Summary(Target),
    Execute(Edit),
}
impl Command {
    #[cfg(feature = "desktop")]
    pub fn desk_id(&self) -> &str {
        match self {
            Self::Summary(t) => &t.desk_id,
            Self::Execute(e) => &e.desk_id,
        }
    }
}
#[cfg(feature = "desktop")]
pub(crate) async fn read_command(stream: &mut TcpStream) -> io::Result<Command> {
    let n = stream.read_u32().await? as usize;
    if !(1..=MAX_COMMAND).contains(&n) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut data = vec![0; n];
    stream.read_exact(&mut data).await?;
    Ok(serde_json::from_slice(&data)?)
}
impl Session {
    async fn call(&mut self, command: Command) -> Result<Value, String> {
        // A pending stream only accepts status probes. Do not send an edit
        // until approval has been observed, or consume the pending session.
        if self.pending && self.info(None).await["state"] != "connected" {
            return Err("Approval required. Check desk_connection_info.".into());
        }
        let data = serde_json::to_vec(&command).map_err(|e| e.to_string())?;
        if data.len() > MAX_COMMAND {
            return Err("Request exceeds 4 MiB".into());
        }
        // Never restore a stream after cancellation or a partial response.
        let mut stream = self
            .stream
            .take()
            .ok_or("Connect to Tabletop and obtain approval first.")?;
        let exchange = async {
            stream.write_u8(1).await?;
            stream.write_u32(data.len() as u32).await?;
            stream.write_all(&data).await?;
            let mut line = String::new();
            BufReader::new((&mut stream).take(4 * 1024 * 1024))
                .read_line(&mut line)
                .await?;
            if !line.ends_with('\n') {
                return Err(io::ErrorKind::InvalidData.into());
            }
            Ok::<Value, io::Error>(serde_json::from_str(&line)?)
        };
        let answer = timeout(Duration::from_secs(15), exchange)
            .await
            .ok()
            .and_then(Result::ok)
            .ok_or("Connection lost. Outcome unknown. Check the desk before retrying.")?;
        self.stream = Some(stream);
        if let Some(e) = answer["error"].as_str() {
            return Err(e.into());
        }
        answer
            .get("result")
            .cloned()
            .ok_or_else(|| "Invalid response. Check the desk before retrying.".into())
    }
}
impl DesktopMcp {
    async fn request(&self, command: Command) -> Result<CallToolResult, ErrorData> {
        let result = match self.state.try_lock() {
            Ok(mut session) => session.call(command).await,
            Err(_) => Err("Tabletop connection busy. No request sent.".into()),
        };
        Ok(match result {
            Ok(data) => CallToolResult::success(vec![ContentBlock::text(data.to_string())]),
            Err(e) => CallToolResult::error(vec![ContentBlock::text(e)]),
        })
    }
}
#[tool_router]
impl DesktopMcp {
    #[tool(
        description = "Read the assigned active desk summary, revision, object counts and undo availability."
    )]
    async fn desk_summary(
        &self,
        Parameters(input): Parameters<Target>,
    ) -> Result<CallToolResult, ErrorData> {
        self.request(Command::Summary(input)).await
    }
    #[tool(
        description = "Apply one atomic batch to the assigned active desk with shared Undo. Use expectedRevision. Never automatically replay an edit after a timeout or disconnection."
    )]
    async fn desk_execute(
        &self,
        Parameters(input): Parameters<Edit>,
    ) -> Result<CallToolResult, ErrorData> {
        self.request(Command::Execute(input)).await
    }
    #[tool(
        description = "Request approval in the running Tabletop app. Immediately tell the user the returned four-character code for comparison. Wait for user approval before checking desk_connection_info. On BUSY do not automatically retry."
    )]
    async fn app_connect(
        &self,
        Parameters(input): Parameters<Connect>,
    ) -> Result<CallToolResult, ErrorData> {
        let name = input.name.unwrap_or_default();
        if name.chars().count() > 40 || name.chars().any(char::is_control) {
            return Ok(CallToolResult::error(vec![ContentBlock::text(
                "Invalid display name",
            )]));
        }
        let mut state = self.state.lock().await;
        let hello = state.stream.is_none().then_some(name);
        let result = state.info(hello).await;
        let text = vec![ContentBlock::text(result.to_string())];
        Ok(
            if result["state"] == "BUSY" || result["state"] == "disconnected" {
                CallToolResult::error(text)
            } else {
                CallToolResult::success(text)
            },
        )
    }
    #[tool(
        description = "Inspect the configured endpoint, approval and connection state. No implicit connection request."
    )]
    async fn desk_connection_info(&self) -> String {
        self.state.lock().await.info(None).await.to_string()
    }
    #[tool(description = "Choose a loopback TCP endpoint while disconnected.")]
    async fn app_connection_set(
        &self,
        Parameters(input): Parameters<SetTarget>,
    ) -> Result<CallToolResult, ErrorData> {
        let target = match connection_target::parse(&input.uri) {
            Ok(t) => t,
            Err(e) => return Ok(CallToolResult::error(vec![ContentBlock::text(e)])),
        };
        let mut state = self.state.lock().await;
        if state.stream.is_some() {
            return Ok(CallToolResult::error(vec![ContentBlock::text(
                "Disconnect first. Check desk_connection_info for closed sessions.",
            )]));
        }
        state.target = target;
        Ok(CallToolResult::success(vec![ContentBlock::text(
            state.info(None).await.to_string(),
        )]))
    }
    #[tool(description = "List only desks assigned by the user to this approved live connection.")]
    async fn desk_connections(&self) -> String {
        let data = self.state.lock().await.info(None).await;
        json!({"desks":data["desks"],"connectionState":data["state"],"connectionSupported":true})
            .to_string()
    }
}
#[tool_handler(
    name = "tabletop-app",
    version = "0.6.0",
    instructions = "Tabletop Desktop. Use app_connect only when requested. Display the code to the user, then check approval. Assignment is controlled by the user in the desk header."
)]
impl ServerHandler for DesktopMcp {}
pub async fn run(target: SocketAddr) -> Result<(), Box<dyn std::error::Error>> {
    let server = DesktopMcp {
        state: Arc::new(Mutex::new(Session {
            target,
            stream: None,
            pending: false,
        })),
    }
    .serve(rmcp::transport::stdio())
    .await?;
    server.waiting().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_supported_desk_requests_cross_the_bridge() {
        let edit = json!({"method":"execute","deskId":"A","operations":[{"kind":"delete","id":"a"}],"expectedRevision":2,"snapAnchorId":"a"});
        let parsed: Command = serde_json::from_value(edit.clone()).unwrap();
        assert_eq!(serde_json::to_value(parsed).unwrap(), edit);
        for invalid in [
            json!({"method":"load_document","deskId":"A"}),
            json!({"method":"summary","deskId":"A","code":"other"}),
            json!({"method":"execute","operations":[]}),
        ] {
            assert!(serde_json::from_value::<Command>(invalid).is_err());
        }
    }
}
