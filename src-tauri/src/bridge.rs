use axum::{
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode},
    routing::post,
    Json, Router,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::{Emitter, Manager};
use tokio::sync::oneshot;

type Replies = Arc<Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>>;
#[derive(Clone)]
pub struct Bridge {
    pub pending: Replies,
    pub ready: Arc<AtomicBool>,
    pub desk_id: String,
    token: String,
}
impl Bridge {
    pub fn new() -> Self {
        Self {
            pending: Default::default(),
            ready: Default::default(),
            desk_id: format!("desktop-{}", uuid::Uuid::new_v4()),
            token: format!(
                "{}{}",
                uuid::Uuid::new_v4().simple(),
                uuid::Uuid::new_v4().simple()
            ),
        }
    }
}
#[derive(Clone)]
struct Host {
    app: tauri::AppHandle,
    bridge: Bridge,
}

pub fn start(app: tauri::AppHandle, bridge: Bridge) -> Result<(), Box<dyn std::error::Error>> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
    listener.set_nonblocking(true)?;
    let port = listener.local_addr()?.port();
    let path = tabletop_desktop::connection_path();
    std::fs::create_dir_all(path.parent().ok_or("Missing discovery directory")?)?;
    let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    use std::io::Write;
    write!(
        file,
        "{}",
        json!({"port":port,"token":bridge.token,"deskId":bridge.desk_id})
    )?;
    file.as_file().sync_all()?;
    file.persist(&path)?;
    eprintln!("Tabletop Desktop connection file: {}", path.display());
    let host = Host { app, bridge };
    tauri::async_runtime::spawn(async move {
        let listener = tokio::net::TcpListener::from_std(listener).expect("Local listener");
        let router = Router::new()
            .route("/request", post(request))
            .layer(DefaultBodyLimit::max(2 * 1024 * 1024))
            .with_state(host);
        if let Err(e) = axum::serve(listener, router).await {
            eprintln!("Desktop bridge stopped: {e}");
        }
    });
    Ok(())
}

async fn request(
    State(host): State<Host>,
    headers: HeaderMap,
    Json(request): Json<Value>,
) -> Result<Json<Value>, (StatusCode, String)> {
    let auth = format!("Bearer {}", host.bridge.token);
    if headers.contains_key("origin")
        || headers.get("authorization").and_then(|v| v.to_str().ok()) != Some(auth.as_str())
    {
        return Err((StatusCode::UNAUTHORIZED, "Unauthorized local client".into()));
    }
    if !host.bridge.ready.load(Ordering::SeqCst) {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            "The editor is not ready".into(),
        ));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let (tx, rx) = oneshot::channel();
    {
        let mut pending = host.bridge.pending.lock().unwrap();
        if pending.len() >= 16 {
            return Err((
                StatusCode::TOO_MANY_REQUESTS,
                "Editor requests are busy".into(),
            ));
        }
        pending.insert(id.clone(), tx);
    }
    let sent = host
        .app
        .get_webview_window("main")
        .ok_or((StatusCode::SERVICE_UNAVAILABLE, "Editor closed".into()))?
        .emit("desktop-request", json!({"id":id,"request":request}));
    if sent.is_err() {
        host.bridge.pending.lock().unwrap().remove(&id);
        return Err((StatusCode::SERVICE_UNAVAILABLE, "Editor unavailable".into()));
    }
    let result = tokio::time::timeout(std::time::Duration::from_secs(30), rx).await;
    host.bridge.pending.lock().unwrap().remove(&id);
    match result {
        Ok(Ok(Ok(result))) => Ok(Json(json!({"result":result}))),
        Ok(Ok(Err(error))) => Ok(Json(json!({"error":error}))),
        _ => Err((
            StatusCode::GATEWAY_TIMEOUT,
            "Editor response timed out; inspect before retrying edits".into(),
        )),
    }
}
