use crate::connection_target;
use rmcp::{
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler, ServiceExt,
};
use serde::Deserialize;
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
        data["endpoint"] = json!(format!("tcp://{}", self.target));
        data["connected"] = json!(data["state"] == "connected");
        data["connectionSupported"] = json!(true);
        if data["desks"].is_null() {
            data["desks"] = json!([]);
        }
        data
    }
}
#[tool_router]
impl DesktopMcp {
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
        })),
    }
    .serve(rmcp::transport::stdio())
    .await?;
    server.waiting().await?;
    Ok(())
}
