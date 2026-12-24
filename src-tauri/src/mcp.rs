#[path = "mcp_help.rs"]
mod manual;
use crate::{
    connection_target::{self, Channel},
    file_common::CHUNK,
    mcp_transfer::{Input, Output, Transfer},
};
use base64::{engine::general_purpose::STANDARD, Engine};
use rmcp::{
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock, ResourceContents},
    schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler, ServiceExt,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{io, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    sync::Mutex,
    time::timeout,
};

#[derive(Clone)]
struct DesktopMcp {
    state: Arc<Mutex<Session>>,
}
struct Session {
    target: connection_target::Target,
    stream: Option<Channel>,
    pending: bool,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct SetTarget {
    /// Endpoint copied from Tabletop. Use tcp://127.0.0.1:4318 or tls://IP:port#fingerprint.
    uri: String,
}
#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct Connect {
    /// A previous four-character code after disconnection. Requires fresh approval.
    #[serde(rename = "previousCode")]
    previous_code: Option<String>,
    /// Optional display name, up to 40 characters. Not a credential.
    name: Option<String>,
}
pub(crate) fn valid_code(code: &str) -> bool {
    code.len() == 4
        && code
            .bytes()
            .all(|c| b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ".contains(&c))
}
impl Session {
    async fn exchange(&mut self, hello: Option<Connect>) -> io::Result<Value> {
        let mut stream = if let Some(request) = hello {
            let mut s = connection_target::connect(self.target).await?;
            let bytes = serde_json::to_vec(
                &json!({"protocol":"tabletop/1","name":request.name.unwrap_or_default(),"previousCode":request.previous_code}),
            )?;
            if bytes.len() > 512 {
                return Err(io::ErrorKind::InvalidInput.into());
            }
            s.write_u16(bytes.len() as u16).await?;
            s.write_all(&bytes).await?;
            s.flush().await?;
            s
        } else {
            let Some(mut s) = self.stream.take() else {
                return Ok(json!({"state":"disconnected"}));
            };
            s.write_u8(0).await?;
            s.flush().await?;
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
    async fn info(&mut self, hello: Option<Connect>) -> Value {
        let mut data = match timeout(Duration::from_secs(12), self.exchange(hello)).await {
            Ok(Ok(value)) if value.is_object() => value,
            Ok(Err(error)) if error.kind() == io::ErrorKind::PermissionDenied => {
                json!({"state":"disconnected","message":error.to_string()})
            }
            _ => {
                json!({"state":"disconnected","message":"Open Tabletop and check the endpoint. A previous request may have been rejected, expired or disconnected."})
            }
        };
        self.pending = data["state"] == "pending";
        data["endpoint"] = json!(self.target.to_string());
        data["connected"] = json!(data["state"] == "connected");
        data["connectionSupported"] = json!(true);
        if data["desks"].is_null() {
            data["desks"] = json!([]);
        }
        data
    }
}
pub(crate) const MAX_COMMAND: usize = 16 * 1024 * 1024;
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
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "lowercase")]
enum Theme {
    Light,
    Dark,
    System,
}
desk_input!(ThemeInput { theme: Theme });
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

#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub(crate) struct Open {
    path: Option<String>,
}
desk_input!(Save {}, path:String, filename:String, overwrite:bool);
desk_input!(Load {confirm:bool, expected_session_id:String, expected_revision:u64}, path:String, filename:String, actor:String);
desk_input!(AssetRead {id:String}, export_file:bool);
desk_input!(AssetImport {id:String,source:Source}, mode:String,x:f64,y:f64,width:f64,height:f64,as_prop:bool,title:String,url:String,snap:String,actor:String,expected_revision:u64);
desk_input!(Raster {}, scale:f64,ids:Vec<String>,bounds:Bounds,expected_revision:u64);
desk_input!(Pdf {}, path:String, overwrite:bool,expected_revision:u64);
desk_input!(Export {}, expected_revision:u64);

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Import {
    byte_length: u64,
}

// The public MCP arguments and on-wire commands deliberately use different
// types: the path and overwrite permission never go to the app.
#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct ImportFile {
    /// Absolute .tabletop source path on the MCP host.
    path: String,
}
#[derive(Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ExportFile {
    desk_id: String,
    /// Absolute .tabletop destination path on the MCP host.
    path: String,
    overwrite: Option<bool>,
    expected_revision: Option<u64>,
}
enum Action {
    Call(Box<Command>),
    Import(ImportFile),
    Export(ExportFile),
}
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(untagged, deny_unknown_fields)]
enum Source {
    Path {
        path: String,
    },
    Svg {
        svg: String,
    },
    Data {
        #[serde(rename = "dataUrl")]
        data_url: String,
    },
}
#[derive(Deserialize, Serialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

macro_rules! desk_tools {
    ($($variant:ident($input:ident) => $name:ident, $description:literal;)+) => {
        #[derive(Deserialize, Serialize)]
        #[serde(tag = "method", rename_all = "snake_case")]
        pub(crate) enum Command { Open(Open), Import(Import), Export(Export), $($variant($input),)+ }
        #[cfg(feature="desktop")]
        impl Command {
            pub fn desk_id(&self)->Option<&str> {
                match self { Self::Open(_) | Self::Import(_)=>None, Self::Export(file)=>Some(&file.desk_id), $(Self::$variant(v)=>Some(&v.desk_id),)+ }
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
    Save(Save) => desk_save, "Local only. Save active assigned desk on the application host. For an MCP-side copy use desk_export. Specify one .tabletop path or simple filename. Overwrite requires path and explicit overwrite=true.";
    Load(Load) => desk_load, "Local only. Replace active assigned desk with a .tabletop path or filename on the application host. Requires explicit user confirmation, confirm=true and current expectedSessionId and expectedRevision. Use desk_open for a new tab.";
    AssetRead(AssetRead) => desk_asset_read, "Read embedded image or SVG, including rendered diagrams and QR. exportFile also saves a local copy on the app host (local connections only).";
    AssetImport(AssetImport) => desk_asset_import, "Add or replace an image, max 10 MB. source is exactly one of {path: local only, absolute app-host path under TABLETOP_ASSET_ROOT (default temp)}, {svg: source}, {dataUrl: base64 image}. mode add (default) or replace. asProp requires SVG.";
    Raster(Raster) => desk_raster, "Return PNG. Only loopback listeners also write a temp file on the app host. Specify ids or world bounds, or point to one text card. scale 0.1 to 3.";
    Pdf(Pdf) => desk_pdf, "Omit path for PDF bytes as an embedded resource without saving. A path writes on the application host (local only). Overwrite only with explicit permission.";
    Summary(Target) => desk_summary, "Read assigned desk summary, revision, object counts and Undo availability.";
    List(Target) => desk_list, "List object metadata from back to front without embedded media.";
    Get(ObjectId) => desk_get, "Read one object by ID, including geometry and applicable source data.";
    State(Target) => desk_state, "Read full desk state including embedded assets. Prefer desk_context for large desks.";
    Context(Context) => desk_context, "Read compact desk context with changes since a revision. Limit 1–200.";
    UiGet(Target) => desk_ui_get, "Read the app-wide theme (light/dark/system) and effectiveTheme (light/dark) through the active assigned desk. Independent of desk wallpaper and revision.";
    UiSet(ThemeInput) => desk_ui_set, "Only when explicitly requested by the human, persist light, dark or system for ALL desk tabs and floating windows, including other agents’ desks. Requires the active assigned desk. Returns theme and effectiveTheme. Does not change the desk file or Undo.";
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
impl Command {
    pub fn is_transfer(&self) -> bool {
        matches!(
            self,
            Self::Import(_) | Self::Export(_) | Self::Pdf(Pdf { path: None, .. })
        )
    }
    #[cfg(feature = "desktop")]
    pub fn allowed_on_lan(&self) -> bool {
        use Command::*;
        match self {
            Save(_) | Load(_) => false,
            Pdf(input) => input.path.is_none(),
            Import(_) | Export(_) => true,
            Open(input) => input.path.is_none(),
            AssetRead(input) => !input.export_file.unwrap_or_default(),
            AssetImport(input) => !matches!(input.source, Source::Path { .. }),
            Raster(_) | Summary(_) | List(_) | Get(_) | State(_) | Context(_) | UiGet(_)
            | UiSet(_) | Settings(_) | Changes(_) | Selection(_) | Execute(_) | Undo(_)
            | Redo(_) | Select(_) | Point(_) | Lock(_) | Fit(_) | CameraGet(_) | CameraMove(_)
            | WayfinderStart(_) | PinFit(_) | TextMeasure(_) | TextSelectionRead(_)
            | TextSelect(_) | TextListRead(_) | TextListGet(_) | TextListSet(_) => true,
        }
    }
}
#[cfg(feature = "desktop")]
pub(crate) async fn read_command(stream: &mut Channel) -> io::Result<Command> {
    let n = stream.read_u32().await? as usize;
    if !(1..=MAX_COMMAND).contains(&n) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut data = vec![0; n];
    stream.read_exact(&mut data).await?;
    Ok(serde_json::from_slice(&data)?)
}
impl Session {
    async fn call(&mut self, action: Action) -> Result<(Value, Option<Vec<u8>>), String> {
        if self.pending && self.info(None).await["state"] != "connected" {
            return Err("Approval required. Check desk_connection_info.".into());
        }
        if self.stream.is_none() {
            return Err("Connect to Tabletop and obtain approval first.".into());
        }
        let mut path = None;
        let (command, mut transfer) = match action {
            Action::Import(file) => {
                let input = Input::open(&file.path)?;
                path = Some(file.path);
                (
                    Command::Import(Import {
                        byte_length: input.size(),
                    }),
                    Some(Transfer::Import(input)),
                )
            }
            Action::Export(file) => {
                let output = Output::create(&file.path, file.overwrite.unwrap_or(false))?;
                path = Some(file.path);
                (
                    Command::Export(Export {
                        desk_id: file.desk_id,
                        expected_revision: file.expected_revision,
                    }),
                    Some(Transfer::Export(output)),
                )
            }
            Action::Call(command) => {
                let command = *command;
                let transfer = if matches!(command, Command::Pdf(Pdf { path: None, .. })) {
                    Some(Transfer::Pdf(vec![]))
                } else {
                    None
                };
                (command, transfer)
            }
        };
        let data = serde_json::to_vec(&command).map_err(|e| e.to_string())?;
        if data.len() > MAX_COMMAND {
            return Err("Request exceeds 16 MiB".into());
        }
        // Never restore a stream after cancellation or a partial response.
        let mut stream = self.stream.take().ok_or("Connection closed")?;
        let exchange = async {
            stream.write_u8(1).await?;
            stream.write_u32(data.len() as u32).await?;
            stream.write_all(&data).await?;
            stream.flush().await?;
            // Keep the same reader across the JSON header and its binary body.
            // Pulls can only refer to a file the caller explicitly selected.
            let mut reader = BufReader::new(&mut stream);
            loop {
                let mut line = String::new();
                (&mut reader)
                    .take(MAX_COMMAND as u64)
                    .read_line(&mut line)
                    .await?;
                if !line.ends_with('\n') {
                    return Err(io::ErrorKind::InvalidData.into());
                }
                let header: Value = serde_json::from_str(&line)?;
                if let Some(count) = header.get("pull").or_else(|| header.get("push")) {
                    let n = count
                        .as_u64()
                        .filter(|n| (1..=CHUNK as u64).contains(n))
                        .ok_or(io::ErrorKind::InvalidData)? as usize;
                    let file = transfer.as_mut().ok_or(io::ErrorKind::InvalidData)?;
                    if header.get("pull").is_some() {
                        let bytes = file.pull(n)?;
                        reader.get_mut().write_all(&bytes).await?;
                        reader.get_mut().flush().await?;
                    } else {
                        let mut bytes = vec![0; n];
                        reader.read_exact(&mut bytes).await?;
                        file.push(&bytes)?;
                    }
                } else {
                    return Ok::<Value, io::Error>(header);
                }
            }
        };
        let mut answer = timeout(
            Duration::from_secs(if command.is_transfer() { 310 } else { 140 }),
            exchange,
        )
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or("Connection lost. Outcome unknown. Check the desk before retrying.")?;
        self.stream = Some(stream);
        if let Some(e) = answer["error"].as_str() {
            return Err(e.into());
        }
        let mut result = answer
            .get_mut("result")
            .map(Value::take)
            .ok_or("Invalid response. Check the desk before retrying.")?;
        if let Some(file) = transfer.as_mut() {
            file.finish(
                result["byteLength"]
                    .as_u64()
                    .ok_or("Missing transfer length")?,
            )?;
        }
        if let Some(path) = path {
            result["path"] = Value::String(path);
        }
        Ok((
            result,
            match transfer {
                Some(Transfer::Pdf(bytes)) => Some(bytes),
                _ => None,
            },
        ))
    }
}
impl DesktopMcp {
    async fn request(&self, command: Command) -> Result<CallToolResult, ErrorData> {
        self.execute_action(Action::Call(Box::new(command))).await
    }
    async fn execute_action(&self, action: Action) -> Result<CallToolResult, ErrorData> {
        let image = matches!(
            &action,
            Action::Call(cmd) if matches!(cmd.as_ref(), Command::Raster(_) | Command::AssetRead(_))
        );
        let result = match self.state.try_lock() {
            Ok(mut session) => session.call(action).await,
            Err(_) => Err("Tabletop connection busy. No request sent.".into()),
        };
        Ok(match result {
            Ok((mut data, pdf)) => {
                let mut blocks = Vec::new();
                if image {
                    if let (Some(Value::String(encoded)), Some(mime)) = (
                        data.as_object_mut().and_then(|v| v.remove("imageBase64")),
                        data["mimeType"].as_str(),
                    ) {
                        blocks.push(ContentBlock::image(encoded, mime.to_owned()));
                    }
                }
                if let Some(bytes) = pdf {
                    let resource =
                        ResourceContents::blob(STANDARD.encode(bytes), "tabletop-pdf:///desk.pdf")
                            .with_mime_type("application/pdf");
                    blocks.push(ContentBlock::resource(resource));
                }
                blocks.insert(0, ContentBlock::text(data.to_string()));
                CallToolResult::success(blocks)
            }
            Err(e) => CallToolResult::error(vec![ContentBlock::text(e)]),
        })
    }
}
impl DesktopMcp {
    fn tool_router() -> rmcp::handler::server::router::tool::ToolRouter<Self> {
        Self::connection_router() + Self::desk_router() + Self::catalog_router()
    }
}
#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct PropId {
    #[schemars(length(min = 1, max = 100))]
    id: String,
}

#[tool_router(router = catalog_router)]
impl DesktopMcp {
    #[tool(
        description = "Read the Tabletop Desktop manual as plain text without an app connection. Omit topic for the index. See desk-connections for approval and assignment, desk-files for opening and saving. Reading help grants no permissions.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn desk_help(&self, Parameters(input): Parameters<manual::Help>) -> String {
        input.topic.text().to_owned()
    }

    #[tool(
        description = "List bundled stamp patterns, artwork text and English descriptions. Use desk_execute to set stamp:{designId,text,angle} on text or file objects. A stamp is a visual mark, not a workflow status update. No connection required.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn desk_stamp_patterns(&self) -> String {
        include_str!(concat!(env!("OUT_DIR"), "/stamps.json")).to_owned()
    }

    #[tool(
        description = "List bundled prop IDs, English names, descriptions and suggested dimensions. Use desk_prop_get to read a preset. No connection required.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn desk_prop_list(&self) -> String {
        include_str!(concat!(env!("OUT_DIR"), "/props.json")).to_owned()
    }

    #[tool(
        description = "Read bundled SVG and metadata by prop ID without a connection. To place a copy on an assigned desk, use desk_asset_import with asProp:true and source:{svg}.",
        annotations(
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn desk_prop_get(
        &self,
        Parameters(input): Parameters<PropId>,
    ) -> Result<CallToolResult, ErrorData> {
        static SOURCES: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
        let sources = SOURCES.get_or_init(|| {
            serde_json::from_str(include_str!(concat!(env!("OUT_DIR"), "/prop-sources.json")))
                .expect("build-generated prop catalog")
        });
        Ok(match sources.get(&input.id) {
            Some(prop) => CallToolResult::success(vec![ContentBlock::text(prop.to_string())]),
            None => CallToolResult::error(vec![ContentBlock::text("Unknown prop preset ID")]),
        })
    }
}

#[tool_router(router = connection_router)]
impl DesktopMcp {
    #[tool(
        description = "Send a .tabletop file from the MCP host to a new active, unsaved tab assigned to this approved connection. The application receives only the data. Available locally and via LAN. Never replaces a tab."
    )]
    async fn desk_import(
        &self,
        Parameters(file): Parameters<ImportFile>,
    ) -> Result<CallToolResult, ErrorData> {
        self.execute_action(Action::Import(file)).await
    }
    #[tool(
        description = "Save a copy of the active assigned desk as a .tabletop file on the MCP host. Does not change the app's saved state or path. Prefer expectedRevision. Set overwrite=true only with explicit permission."
    )]
    async fn desk_export(
        &self,
        Parameters(file): Parameters<ExportFile>,
    ) -> Result<CallToolResult, ErrorData> {
        self.execute_action(Action::Export(file)).await
    }
    #[tool(
        description = "Open a desk assigned to this connection. Omit path for a new blank tab. A local .tabletop path reuses a pristine, untitled active tab if unassigned or yours, otherwise opens a new tab. Use the returned deskId. For a file on the MCP side use desk_import."
    )]
    async fn desk_open(
        &self,
        Parameters(input): Parameters<Open>,
    ) -> Result<CallToolResult, ErrorData> {
        self.request(Command::Open(input)).await
    }
    #[tool(
        description = "Request approval in the running Tabletop app. Immediately tell the user the returned four-character code for comparison. Wait for user approval before checking desk_connection_info. After a disconnection, previousCode requests restoration of still-unassigned tabs with fresh approval. Never retry automatically."
    )]
    async fn app_connect(
        &self,
        Parameters(input): Parameters<Connect>,
    ) -> Result<CallToolResult, ErrorData> {
        if input
            .previous_code
            .as_deref()
            .is_some_and(|s| !valid_code(s))
        {
            return Ok(CallToolResult::error(vec![ContentBlock::text(
                "Invalid previousCode",
            )]));
        }
        let name = input.name.as_deref().unwrap_or_default();
        if name.chars().count() > 40 || name.chars().any(char::is_control) {
            return Ok(CallToolResult::error(vec![ContentBlock::text(
                "Invalid display name",
            )]));
        }
        let mut state = self.state.lock().await;
        let hello = state.stream.is_none().then_some(input);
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
    #[tool(
        description = "Choose a loopback TCP or pinned TLS endpoint while disconnected. Copy the complete URI from the intended app."
    )]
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
pub async fn run(target: connection_target::Target) -> Result<(), Box<dyn std::error::Error>> {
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
    #[cfg(feature = "desktop")]
    #[test]
    fn lan_policy_rejects_host_paths_before_dispatch() {
        let accepts =
            |data: Value| serde_json::from_value::<Command>(data).is_ok_and(|c| c.allowed_on_lan());
        for denied in [
            json!({"method":"open","path":"/tmp/local.tabletop"}),
            json!({"method":"save","deskId":"A","filename":"foo.tabletop"}),
            json!({"method":"load","deskId":"A","filename":"foo.tabletop","confirm":true,"expectedSessionId":"s","expectedRevision":1}),
            json!({"method":"pdf","deskId":"A","path":"/tmp/local.pdf"}),
            json!({"method":"asset_read","deskId":"A","id":"i","exportFile":true}),
            json!({"method":"asset_import","deskId":"A","id":"i","source":{"path":"p"}}),
            json!({"method":"asset_import","deskId":"A","id":"i","source":{"dataUrl":"abc","path":"p"}}),
            json!({"method":"open","lan":false}),
            json!({"method":"export","deskId":"A","path":"bad.tabletop"}),
            json!({"method":"import","byteLength":1,"path":"bad.tabletop"}),
        ] {
            assert!(!accepts(denied.clone()), "{denied}");
        }
        for allowed in [
            json!({"method":"open"}),
            json!({"method":"asset_import","deskId":"A","id":"i","source":{"svg":"<svg/>"}}),
            json!({"method":"asset_read","deskId":"A","id":"i"}),
            json!({"method":"raster","deskId":"A"}),
            json!({"method":"pdf","deskId":"A"}),
            json!({"method":"import","byteLength":42}),
            json!({"method":"export","deskId":"A"}),
        ] {
            assert!(accepts(allowed.clone()), "{allowed}");
        }
    }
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
