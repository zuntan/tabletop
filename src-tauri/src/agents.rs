// A live, approved TCP stream is the capability. The display code alone can
// never recover a session. No endpoint, identity or grant is persisted.
use crate::shell::NativeModal;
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
    net::{TcpListener, TcpStream},
    sync::{mpsc, oneshot, Semaphore},
    time::timeout,
};

#[derive(Default)]
pub struct Agents(Mutex<State>);
#[derive(Default)]
struct State {
    listener: Option<(u16, oneshot::Sender<()>)>,
    used: HashSet<String>,
    pending: Option<(String, mpsc::UnboundedSender<String>)>,
    active: HashMap<String, oneshot::Sender<()>>,
    serial: u32,
    reads: HashMap<u32, oneshot::Sender<Value>>,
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
#[tauri::command]
pub async fn agent_listen(window: WebviewWindow, app: AppHandle, port: u16) -> Result<(), String> {
    if window.label() != "main" && !crate::shell::app_settings(&window) {
        return Err("Invalid listener owner".into());
    }
    if port == 0 {
        return Err("Invalid port".into());
    }
    let state = app.state::<Agents>();
    if state
        .0
        .lock()
        .unwrap()
        .listener
        .as_ref()
        .is_some_and(|(p, _)| *p == port)
    {
        return Ok(());
    }
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let listener = TcpListener::bind(addr)
        .await
        .map_err(|e| format!("Tabletop MCP ({addr}): {e}"))?;
    let (shutdown, mut stop) = oneshot::channel();
    state.0.lock().unwrap().listener = Some((port, shutdown));
    tauri::async_runtime::spawn(async move {
        let slots = Arc::new(Semaphore::new(32));
        loop {
            let Ok((stream, peer)) = (tokio::select! {
             biased;
             _=&mut stop=>break,
             result=listener.accept()=>result
            }) else {
                break;
            };
            if !peer.ip().is_loopback() {
                continue;
            }
            let Ok(slot) = slots.clone().try_acquire_owned() else {
                continue;
            };
            let owner = app.clone();
            tauri::async_runtime::spawn(async move {
                let _slot = slot;
                let _ = session(owner, stream).await;
            });
        }
    });
    Ok(())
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
pub fn agent_list_reply(window: WebviewWindow, id: u32, desks: Value) -> Result<(), String> {
    main_only(&window)?;
    if let Some(tx) = window.state::<Agents>().0.lock().unwrap().reads.remove(&id) {
        let _ = tx.send(desks);
    }
    Ok(())
}
async fn send(stream: &mut TcpStream, data: Value) -> io::Result<()> {
    let mut bytes = data.to_string().into_bytes();
    bytes.push(b'\n');
    timeout(Duration::from_secs(4), stream.write_all(&bytes)).await?
}
async fn hello(stream: &mut TcpStream) -> io::Result<String> {
    let n = stream.read_u16().await?;
    if n == 0 || n > 512 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut buf = vec![0; n as usize];
    stream.read_exact(&mut buf).await?;
    let data: Value = serde_json::from_slice(&buf)?;
    let name = data["name"].as_str().unwrap_or("").trim();
    if data["protocol"] != "tabletop/1"
        || name.chars().count() > 40
        || name
            .chars()
            .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(name.into())
}
async fn session(app: AppHandle, mut stream: TcpStream) -> io::Result<()> {
    let name = timeout(Duration::from_secs(5), hello(&mut stream)).await??;
    let state = app.state::<Agents>();
    let (tx, mut rx) = mpsc::unbounded_channel();
    let code = {
        let mut s = state.0.lock().unwrap();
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
    let agent = json!({"name":name,"code":code});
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
            s.pending = None;
            s.active.insert(code.clone(), stop);
        }
        app.emit_to("main", "agent-connected", &agent)
            .map_err(io::Error::other)?;
        loop {
            tokio::select! {
             biased;
             _=&mut stopped=>return Ok(()),
             byte=stream.read_u8()=>{if byte?!=0{return Ok(());}}
            }
            let (tx, rx) = oneshot::channel();
            let id = {
                let mut s = state.0.lock().unwrap();
                s.serial = s.serial.wrapping_add(1);
                let id = s.serial;
                s.reads.insert(id, tx);
                id
            };
            let _ = app.emit_to("main", "agent-list", json!({"id":id,"code":code}));
            let desks = timeout(Duration::from_secs(3), rx).await;
            {
                let mut s = state.0.lock().unwrap();
                s.reads.remove(&id);
                if !s.active.contains_key(&code) {
                    return Ok(());
                }
            }
            send(
                &mut stream,
                json!({"state":"connected","code":code,"desks":desks?.map_err(io::Error::other)?}),
            )
            .await?;
        }
    }
    .await;
    {
        let mut s = state.0.lock().unwrap();
        s.active.remove(&code);
        if s.pending.as_ref().is_some_and(|(c, _)| c == &code) {
            s.pending = None;
        }
    }
    let _ = app.emit_to("ai-management", "agent-gone", &code);
    let _ = app.emit_to("main", "agent-gone", code);
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn codes_do_not_repeat() {
        let mut s = State::default();
        for _ in 0..1024 {
            assert_eq!(reserve(&mut s).unwrap().len(), 4);
        }
        assert_eq!(s.used.len(), 1024);
    }
}
