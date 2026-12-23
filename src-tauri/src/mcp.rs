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
pub(crate) const MAX_COMMAND: usize = 4 * 1024 * 1024;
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
// Keep the public schema and the TCP allowlist in sync. Optional fields
// must be omitted (not null) so the shared editor can apply its defaults.
macro_rules! desk_input {
    ($name:ident { $($key:ident: $ty:ty),* } $(, $opt:ident: $optional:ty)*) => {
        #[derive(Deserialize, Serialize, schemars::JsonSchema)]
        #[serde(rename_all="camelCase",deny_unknown_fields)]
        pub(crate) struct $name {
            /// Exact deskId from desk_connections.
            desk_id:String,
            $($key:$ty,)*
            $(#[serde(skip_serializing_if="Option::is_none")]
              $opt:Option<$optional>,)*
        }
    }
}
desk_input!(ObjectId { id: String });
desk_input!(ObjectIds {ids:Vec<String>});
desk_input!(History {}, actor:String);
desk_input!(Context {}, since_revision:u64, limit:u32);
desk_input!(Changes {since_revision:u64}, limit:u32);
desk_input!(Lock {locked:bool}, actor:String, expected_revision:u64);
desk_input!(PinFit {series_ids:Vec<String>}, actor:String, expected_revision:u64);
desk_input!(Fit {}, duration_ms:f64);
desk_input!(Move {}, center:Position, pan:Position, zoom:f64, zoom_by:f64, duration_ms:f64);
desk_input!(Wayfinder {}, id:String, line_id:String, from:String, mode:String);
desk_input!(TextSelect {action:String}, id:String, start:u32, end:u32, content_token:String);
desk_input!(ListGet {}, list_number:u32);
desk_input!(ListSet {action:String,list_number:u32}, title:String, items:Vec<TextRange>);

#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct Position {
    x: f64,
    y: f64,
}
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TextRange {
    id: String,
    start: u32,
    end: u32,
    content_token: String,
}

macro_rules! desk_tools {
    ($($variant:ident($input:ident) => $name:ident, $description:literal;)+) => {
        #[derive(Deserialize, Serialize)]
        #[serde(tag = "method", rename_all = "snake_case")]
        pub(crate) enum Command { $($variant($input),)+ }
        #[cfg(feature="desktop")]
        impl Command {
            pub fn desk_id(&self)->&str {
                match self { $(Self::$variant(v)=>&v.desk_id,)+ }
            }
        }
        #[tool_router(router = desk_router)]
        impl DesktopMcp {
            $(
                #[tool(description = $description)]
                async fn $name(&self, Parameters(input):Parameters<$input>)->Result<CallToolResult,ErrorData>{
                    self.request(Command::$variant(input)).await
                }
            )+
        }
    }
}
desk_tools! {
    Summary(Target) => desk_summary, "Read assigned desk summary, revision, object counts and Undo availability.";
    List(Target) => desk_list, "List object metadata from back to front without embedded media.";
    Get(ObjectId) => desk_get, "Read one object by ID, including geometry and applicable source data.";
    State(Target) => desk_state, "Read full desk state including embedded assets. Prefer desk_context for large desks.";
    Context(Context) => desk_context, "Read compact desk context with changes since a revision. Limit 1–200.";
    Settings(Target) => desk_settings, "Read desk settings including grid and creation defaults.";
    Changes(Changes) => desk_changes, "Read changes after sinceRevision in the same session. Page using nextRevision. Limit 1–200.";
    Selection(Target) => desk_selection, "Read human selection, AI pointing and pointer position.";
    Execute(Edit) => desk_execute, "Apply an atomic batch with shared Undo. Use expectedRevision. Example operations: [{\"kind\":\"update\",\"id\":\"note\",\"patch\":{\"text\":\"Hi\"}}] or [{\"kind\":\"delete\",\"id\":\"note\"}]. Never automatically replay edits.";
    Undo(History) => desk_undo, "Undo the latest shared edit, including human edits. Use only on request.";
    Redo(History) => desk_redo, "Redo the latest undone shared edit.";
    Select(ObjectIds) => desk_select, "Replace human selection. Pass [] to clear. Prefer desk_point for AI indication.";
    Point(ObjectIds) => desk_point, "Point to objects without changing human selection. Pass [] to clear.";
    Lock(Lock) => desk_lock, "Set mouse geometry lock on the AI pointing set. This is not an access restriction.";
    Fit(Fit) => desk_fit, "Fit the camera to AI-pointed objects or the whole desk if none. durationMs 0–2000.";
    CameraGet(Target) => desk_camera_get, "Read camera center, zoom and visible bounds.";
    CameraMove(Move) => desk_camera_move, "Pan or set center in world units, and/or set zoom or zoomBy. durationMs 0–2000.";
    WayfinderStart(Wayfinder) => desk_wayfinder_start, "Start navigation via id or lineId with from=start/end. Optional mode move/tour.";
    PinFit(PinFit) => desk_pin_fit, "Fit pin frames to current and next labels for the given series IDs.";
    TextMeasure(ObjectIds) => desk_text_measure, "Measure rendered text heights and overflow without changing cards.";
    TextSelectionRead(ObjectId) => desk_text_selection_read, "Read displayed text, atoms and contentToken for UTF-16 selection.";
    TextSelect(TextSelect) => desk_text_select, "Select text on one card. action mode/all/range needs id. For range use [start,end) and contentToken from desk_text_selection_read. clear takes no id.";
    TextListRead(ObjectIds) => desk_text_list_read, "Read documents and content tokens for building a search list, including diagram source.";
    TextListGet(ListGet) => desk_text_list_get, "Read one search list (1–3) or all three with statuses and active list.";
    TextListSet(ListSet) => desk_text_list_set, "Prefer an unused list (1–3). set replaces the list with title and up to 200 ranges from desk_text_list_read (UTF-16, end exclusive). clear takes no title or items.";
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
            BufReader::new((&mut stream).take(MAX_COMMAND as u64))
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
impl DesktopMcp {
    fn tool_router() -> rmcp::handler::server::router::tool::ToolRouter<Self> {
        Self::connection_router() + Self::desk_router()
    }
}
#[tool_router(router = connection_router)]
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
    instructions = "Tabletop Desktop. Use app_connect only when requested. Display the code to the user, then check approval. Assignment is controlled by the user in the desk header. Document reads can target inactive assigned desks. Changes and view tools require the active desk. Never automatically retry an edit."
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
