// A live, approved TCP stream is the capability. The display code alone can
// never recover a session. No approval, agent identity or grant is persisted.
use crate::{
    connection_target::Channel,
    file_common::{CHUNK, MAX},
    shell::NativeModal,
};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    io,
    sync::{atomic::Ordering, Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::{mpsc, oneshot, Semaphore},
    time::timeout,
};

#[derive(Default)]
pub struct Agents(Mutex<State>);
#[derive(Default)]
struct State {
    listener: Option<crate::network::Binding>,
    used: HashSet<String>,
    // Only a proposal for a new approval. No grant survives a lost stream.
    dormant: HashSet<String>,
    pending: Option<(String, mpsc::UnboundedSender<String>)>,
    active: HashMap<String, oneshot::Sender<()>>,
    serial: u32,
    commands: HashMap<u32, (String, Value)>,
    executing: HashMap<u32, String>,
    reads: HashMap<u32, oneshot::Sender<Value>>,
    transfers: HashMap<u32, mpsc::Sender<Chunk>>,
}
fn main_only(w: &WebviewWindow) -> Result<(), String> {
    if w.label() == "main" {
        Ok(())
    } else {
        Err("Invalid agent manager".into())
    }
}
fn reserve(s: &mut State) -> io::Result<String> {
    for _ in 0..64 {
        let bytes = getrandom::u32()
            .map_err(|_| io::Error::other("Random generator unavailable"))?
            .to_le_bytes();
        let code: String = bytes
            .iter()
            .map(|b| b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ"[(b & 31) as usize] as char)
            .collect();
        if s.used.insert(code.clone()) {
            return Ok(code);
        }
    }
    Err(io::Error::other("No codes available"))
}
pub fn active_listener(window: &WebviewWindow) -> Option<Value> {
    let state = window.state::<Agents>();
    let active = state.0.lock().unwrap().listener.clone();
    active.map(|binding| binding.summary())
}

#[tauri::command]
pub async fn agent_listen(
    window: WebviewWindow,
    app: AppHandle,
    address: String,
    port: u16,
    tls: bool,
) -> Result<Value, String> {
    use crate::{identity::Action, network};
    if window.label() != "main" && !crate::shell::network_dialog(&window) {
        return Err("Invalid listener owner".into());
    }
    let addr = network::address(&address, port)?;
    let state = app.state::<Agents>();
    if state.0.lock().unwrap().listener.is_some() {
        return Err("The listener is already running. Restart to change it.".into());
    }
    // Classify by the server's bind address, including wildcard listeners.
    // Neither a client-provided flag nor a loopback route can grant file access.
    let lan = !addr.ip().is_loopback();
    // Exercise the stricter LAN policy on a private loopback socket in native
    // integration tests. This can only add restrictions, never relax them.
    #[cfg(debug_assertions)]
    let lan = lan
        || (std::env::var("TAURI_WEBVIEW_AUTOMATION").as_deref() == Ok("true")
            && std::env::var("TABLETOP_TEST_LAN").as_deref() == Ok("1"));
    let identity = if lan || tls {
        let identity = network::credentials(&window, Action::Enable)
            .await?
            .ok_or("TLS identity is unavailable")?;
        if !identity.details.valid {
            return Err("The TLS certificate is expired or not yet valid. Check the clock or regenerate it in settings.".into());
        }
        Some(identity)
    } else {
        None
    };
    let listener = match TcpListener::bind(addr).await {
        Ok(socket) => socket,
        Err(e) if e.kind() == io::ErrorKind::AddrInUse => {
            return Ok(json!({"conflict":true,"suggested":network::candidate(addr).await}))
        }
        Err(e) => return Err(format!("Tabletop MCP ({addr}): {e}")),
    };
    let binding = network::Binding {
        addr,
        lan,
        pin: identity.as_ref().map(|i| i.pin),
        certificate: identity.as_ref().map(|i| i.details.clone()),
    };
    let info = binding.summary();
    {
        let mut s = state.0.lock().unwrap();
        if s.listener.is_some() {
            return Err("The listener is already running.".into());
        }
        s.listener = Some(binding);
    }
    let acceptor = identity.map(|identity| identity.acceptor);
    tauri::async_runtime::spawn(async move {
        let slots = Arc::new(Semaphore::new(32));
        loop {
            let (stream, peer) = match listener.accept().await {
                Ok(pair) => pair,
                Err(e) if e.kind() == io::ErrorKind::ConnectionAborted => continue,
                Err(_) => break,
            };
            if !lan && !peer.ip().is_loopback() {
                continue;
            }
            let Ok(slot) = slots.clone().try_acquire_owned() else {
                continue;
            };
            let owner = app.clone();
            let tls = acceptor.clone();
            tauri::async_runtime::spawn(async move {
                let _slot = slot;
                let _ = stream.set_nodelay(true);
                let secure = tls.is_some();
                let channel: Channel = if let Some(tls) = tls {
                    let Ok(Ok(tls)) = timeout(Duration::from_secs(8), tls.accept(stream)).await
                    else {
                        return;
                    };
                    Box::new(tls)
                } else {
                    Box::new(stream)
                };
                let _ = session(owner, channel, peer.ip(), lan, secure).await;
            });
        }
        app.state::<Agents>().0.lock().unwrap().listener = None;
        let _ = app.emit("desktop-listener-changed", Value::Null);
    });
    let _ = window.emit("desktop-listener-changed", &info);
    Ok(json!({"active":info}))
}
#[tauri::command]
pub fn agent_reply(window: WebviewWindow, code: String, decision: String) -> Result<(), String> {
    main_only(&window)?;
    if let Some((id, send)) = &window.state::<Agents>().0.lock().unwrap().pending {
        if *id == code {
            let _ = send.send(decision);
        }
    }
    Ok(())
}
#[tauri::command]
pub fn agent_disconnect(window: WebviewWindow, code: String) -> Result<(), String> {
    main_only(&window)?;
    window
        .state::<Agents>()
        .0
        .lock()
        .unwrap()
        .active
        .remove(&code);
    Ok(())
}
#[tauri::command]
pub fn agent_editor_reply(window: WebviewWindow, id: u32, response: Value) -> Result<(), String> {
    main_only(&window)?;
    if let Some(tx) = window.state::<Agents>().0.lock().unwrap().reads.remove(&id) {
        let _ = tx.send(response);
    }
    Ok(())
}
// Only the main editor can claim the operation, at most once. Events carry
// a notification ID, never executable data supplied by another window.
#[tauri::command]
pub fn agent_take(window: WebviewWindow, id: u32) -> Result<Value, String> {
    main_only(&window)?;
    let state = window.state::<Agents>();
    let mut s = state.0.lock().unwrap();
    let (code, body) = s.commands.remove(&id).ok_or("Request expired")?;
    if !s.active.contains_key(&code)
        || !s.reads.contains_key(&id)
        || window.state::<NativeModal>().0.load(Ordering::SeqCst)
    {
        return Err("Request expired or busy".into());
    }
    s.executing.insert(id, code);
    Ok(body)
}
#[tauri::command]
pub fn agent_check(window: WebviewWindow, id: u32) -> Result<(), String> {
    main_only(&window)?;
    let state = window.state::<Agents>();
    let s = state.0.lock().unwrap();
    if !s
        .executing
        .get(&id)
        .is_some_and(|code| s.active.contains_key(code))
        || !s.reads.contains_key(&id)
        || window.state::<NativeModal>().0.load(Ordering::SeqCst)
    {
        return Err("Request expired or busy".into());
    }
    Ok(())
}
// At most one frame in flight per approved operation. No archive is buffered
// in the app's Rust process and no transfer is addressable after editor() exits.
enum Part {
    Pull(usize),
    Push(Vec<u8>),
}
struct Chunk {
    offset: u64,
    part: Part,
    reply: oneshot::Sender<Vec<u8>>,
}

#[tauri::command]
pub async fn agent_transfer(
    window: WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<tauri::ipc::Response, String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|s| s.to_str().ok())
            .and_then(|s| s.parse::<u32>().ok())
            .ok_or("Invalid transfer metadata")
    };
    let id = header("tabletop-id")?;
    agent_check(window.clone(), id)?;
    let offset = u64::from(header("tabletop-offset")?);
    let part = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) if (1..=CHUNK).contains(&data.len()) => {
            Part::Push(data.clone())
        }
        tauri::ipc::InvokeBody::Json(_) => {
            let n = header("tabletop-pull")? as usize;
            if !(1..=CHUNK).contains(&n) {
                return Err("Invalid chunk length".into());
            }
            Part::Pull(n)
        }
        _ => return Err("Invalid binary transfer".into()),
    };
    let (reply, rx) = oneshot::channel();
    {
        let state = window.state::<Agents>();
        let s = state.0.lock().unwrap();
        s.transfers
            .get(&id)
            .ok_or("Inactive transfer")?
            .try_send(Chunk {
                offset,
                part,
                reply,
            })
            .map_err(|_| "Transfer busy")?;
    }
    let bytes = rx.await.map_err(|_| "File transfer interrupted")?;
    Ok(tauri::ipc::Response::new(bytes))
}

async fn relay(stream: &mut Channel, offset: &mut u64, chunk: Chunk) -> io::Result<()> {
    let n = match &chunk.part {
        Part::Pull(n) => *n,
        Part::Push(data) => data.len(),
    };
    if chunk.offset != *offset || *offset + n as u64 > MAX {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let reply = match chunk.part {
        Part::Pull(n) => {
            send(stream, json!({"pull":n})).await?;
            let mut bytes = vec![0; n];
            stream.read_exact(&mut bytes).await?;
            bytes
        }
        Part::Push(data) => {
            send(stream, json!({"push":n})).await?;
            stream.write_all(&data).await?;
            stream.flush().await?;
            Vec::new()
        }
    };
    *offset += n as u64;
    chunk
        .reply
        .send(reply)
        .map_err(|_| io::ErrorKind::BrokenPipe.into())
}

async fn editor(
    app: &AppHandle,
    code: &str,
    body: Option<Value>,
    transfer: bool,
    stream: &mut Channel,
    stopped: &mut oneshot::Receiver<()>,
) -> io::Result<Value> {
    let state = app.state::<Agents>();
    let (tx, mut rx) = oneshot::channel();
    let is_command = body.is_some();
    let (sender, mut chunks) = mpsc::channel(1);
    let id = {
        let mut s = state.0.lock().unwrap();
        if !s.active.contains_key(code) {
            return Err(io::ErrorKind::NotConnected.into());
        }
        s.serial = s.serial.checked_add(1).ok_or(io::ErrorKind::InvalidData)?;
        let id = s.serial;
        s.reads.insert(id, tx);
        if transfer {
            s.transfers.insert(id, sender);
        }
        if let Some(body) = body {
            s.commands.insert(id, (code.to_owned(), body));
        }
        id
    };
    let event = if is_command {
        "agent-command"
    } else {
        "agent-list"
    };
    let wait = async {
        app.emit_to("main", event, json!({"id":id,"code":code}))
            .map_err(io::Error::other)?;
        let mut offset = 0;
        loop {
            tokio::select! {
                biased;
                _=stream.read_u8()=>return Err(io::ErrorKind::InvalidData.into()),
                chunk=chunks.recv(),if transfer=>{
                    let part=chunk.ok_or(io::ErrorKind::BrokenPipe)?;
                    timeout(Duration::from_secs(30),relay(stream,&mut offset,part)).await??;
                }
                response=&mut rx=>return response.map_err(io::Error::other),
            }
        }
    };
    let seconds = if transfer {
        300
    } else if is_command {
        120
    } else {
        3
    };
    let result = tokio::select! {
        biased;
        _=stopped=>Err(io::ErrorKind::NotConnected.into()),
        response=timeout(Duration::from_secs(seconds),wait)=>response.unwrap_or_else(|_| Err(io::ErrorKind::TimedOut.into())),
    };
    let mut s = state.0.lock().unwrap();
    s.commands.remove(&id);
    s.executing.remove(&id);
    s.transfers.remove(&id);
    s.reads.remove(&id);
    if !s.active.contains_key(code) {
        return Err(io::ErrorKind::NotConnected.into());
    }
    result
}
fn assigned(desks: &Value, desk_id: &str) -> Option<String> {
    let mut matching = desks.as_array()?.iter().filter(|d| d["deskId"] == desk_id);
    let generation = matching.next()?["generation"].as_str()?;
    if matching.next().is_some() || generation.is_empty() {
        return None;
    }
    Some(generation.to_owned())
}
async fn send(stream: &mut Channel, data: Value) -> io::Result<()> {
    let mut bytes = data.to_string().into_bytes();
    // Keep the next frame aligned even when a full state includes large media.
    if bytes.len() >= crate::mcp::MAX_COMMAND {
        bytes = json!({"error":"Response exceeds 16 MiB. Use desk_context or smaller requests. Check the desk before retrying edits."}).to_string().into_bytes();
    }
    bytes.push(b'\n');
    timeout(Duration::from_secs(15), async {
        stream.write_all(&bytes).await?;
        stream.flush().await
    })
    .await?
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Hello {
    protocol: String,
    #[serde(default)]
    name: String,
    previous_code: Option<String>,
}
async fn hello(stream: &mut Channel) -> io::Result<Hello> {
    let n = stream.read_u16().await?;
    if n == 0 || n > 512 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut buf = vec![0; n as usize];
    stream.read_exact(&mut buf).await?;
    let data: Hello = serde_json::from_slice(&buf)?;
    let name = &data.name;
    if data.protocol != "tabletop/1"
        || data
            .previous_code
            .as_deref()
            .is_some_and(|s| !crate::mcp::valid_code(s))
        || name.chars().count() > 40
        || name
            .chars()
            .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(data)
}
async fn session(
    app: AppHandle,
    mut stream: Channel,
    peer: std::net::IpAddr,
    lan: bool,
    tls: bool,
) -> io::Result<()> {
    let request = timeout(Duration::from_secs(5), hello(&mut stream)).await??;
    let previous = request.previous_code.as_deref();
    let state = app.state::<Agents>();
    let (tx, mut rx) = mpsc::unbounded_channel();
    let code = {
        let mut s = state.0.lock().unwrap();
        if previous.is_some_and(|id| !s.dormant.contains(id)) {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        if s.pending.is_some() || app.state::<NativeModal>().0.load(Ordering::SeqCst) {
            None
        } else {
            let c = reserve(&mut s)?;
            s.pending = Some((c.clone(), tx));
            Some(c)
        }
    };
    let Some(code) = code else {
        return send(&mut stream, json!({"state":"BUSY"})).await;
    };
    let agent = json!({"name":request.name.trim(),"code":code,"previousCode":previous,"ip":peer,"lan":lan,"tls":tls});
    let result = async {
        app.emit_to("main", "agent-request", &agent)
            .map_err(io::Error::other)?;
        let initial = timeout(Duration::from_secs(10), rx.recv()).await?;
        if initial.as_deref() != Some("shown") {
            return send(&mut stream, json!({"state":"BUSY"})).await;
        }
        send(&mut stream, json!({"state":"pending","code":code})).await?;
        let deadline = tokio::time::sleep(Duration::from_secs(120));
        tokio::pin!(deadline);

        loop {
            tokio::select! {
             _=&mut deadline=>return Ok(()),
             answer=rx.recv()=>{
               if answer.as_deref()!=Some("allow"){return Ok(());}
               break;
             },
             byte=stream.read_u8()=>{
               if byte?!=0{return Ok(());}
               send(&mut stream,json!({"state":"pending","code":code})).await?;
             }
            }
        }

        let (stop, mut stopped) = oneshot::channel();
        {
            let mut s = state.0.lock().unwrap();
            if previous.is_some_and(|id| !s.dormant.remove(id)) {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            s.pending = None;
            s.active.insert(code.clone(), stop);
        }
        app.emit_to("main", "agent-connected", &agent)
            .map_err(io::Error::other)?;
        loop {
            let command=tokio::select! {
                biased;
                _=&mut stopped=>return Ok(()),
                input=async {
                    match stream.read_u8().await? {
                        0=>Ok::<_,io::Error>(None),
                        1=>Ok(Some(timeout(Duration::from_secs(30),crate::mcp::read_command(&mut stream)).await??)),
                        _=>Err(io::ErrorKind::InvalidData.into()),
                    }
                }=>input?,
            };
            if command.is_some() && app.state::<NativeModal>().0.load(Ordering::SeqCst){
                send(&mut stream,json!({"error":"Tabletop is busy"})).await?;
                continue;
            }
            if lan && command.as_ref().is_some_and(|cmd|!cmd.allowed_on_lan()) {
                send(&mut stream,json!({"error":"Application-host file access is disabled for LAN connections. Use desk_import or desk_export for .tabletop files."})).await?;
                continue;
            }
            // Always obtain a fresh assignment, never reuse a previous list.
            let mut desks=editor(&app,&code,None,false,&mut stream,&mut stopped).await?;
            let reply=if let Some(command)=command {
                let generation=match command.desk_id(){
                    Some(id)=>assigned(&desks,id),
                    None=>Some(String::new()), // Open and import always create a new tab.
                };
                if let Some(generation)=generation{
                    let body=json!({"code":code,"generation":generation,"lan":lan,"request":command});
                    editor(&app,&code,Some(body),command.is_transfer(),&mut stream,&mut stopped).await?
                } else {json!({"error":"Desk not assigned to this connection"})}
            } else {
                for entry in desks.as_array_mut().ok_or(io::ErrorKind::InvalidData)? {
                    entry.as_object_mut().ok_or(io::ErrorKind::InvalidData)?.remove("generation");
                }
                json!({"state":"connected","code":code,"desks":desks,"lan":lan,"tls":tls})
            };
            send(&mut stream,reply).await?;
        }
    }
    .await;
    let resumable = {
        let mut s = state.0.lock().unwrap();
        // Explicit disconnect already removed the sender. Rejected or expired
        // requests never entered active and cannot supersede a previous code.
        let lost = s.active.remove(&code).is_some();
        if lost {
            s.dormant.insert(code.clone());
        }
        if s.pending.as_ref().is_some_and(|(c, _)| c == &code) {
            s.pending = None;
        }
        lost
    };
    let _ = app.emit_to("ai-management", "agent-gone", &code);
    let _ = app.emit_to(
        "main",
        "agent-gone",
        json!({"code":code,"resumable":resumable}),
    );
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_one_assigned_generation_can_be_targeted() {
        let item = json!({"deskId":"A","generation":"one"});
        assert_eq!(assigned(&json!([item]), "A").as_deref(), Some("one"));
        assert_eq!(assigned(&json!([item]), "B"), None);
        assert_eq!(assigned(&json!([item, item]), "A"), None);
        assert_eq!(assigned(&json!([{"deskId":"A"}]), "A"), None);
    }

    #[test]
    fn codes_do_not_repeat() {
        let mut s = State::default();
        for _ in 0..1024 {
            assert_eq!(reserve(&mut s).unwrap().len(), 4);
        }
        assert_eq!(s.used.len(), 1024);
    }
}
