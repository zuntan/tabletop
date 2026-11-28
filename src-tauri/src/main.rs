#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
use serde_json::{json, Value};
use tauri::{Emitter, Manager};

#[tauri::command]
fn desktop_file(request: Value, window: tauri::WebviewWindow) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Only the main editor may access files".into());
    }
    tabletop_desktop::files::request(request)
}

#[tauri::command]
fn desktop_ready(
    state: tauri::State<'_, bridge::Bridge>,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    state.ready.store(true, std::sync::atomic::Ordering::SeqCst);
    let home = directories::BaseDirs::new()
        .ok_or("Missing user directory")?
        .home_dir()
        .to_path_buf();
    Ok(json!({"deskId":state.desk_id,"saveDirectory":home,"platform":std::env::consts::OS}))
}

#[tauri::command]
fn desktop_reply(
    id: String,
    result: Option<Value>,
    error: Option<String>,
    state: tauri::State<'_, bridge::Bridge>,
    window: tauri::WebviewWindow,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    if let Some(reply) = state.pending.lock().map_err(|e| e.to_string())?.remove(&id) {
        let _ = reply.send(if let Some(error) = error {
            Err(error)
        } else {
            Ok(result.unwrap_or(Value::Null))
        });
    }
    Ok(())
}

#[tauri::command]
fn desktop_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    window.destroy().map_err(|e| e.to_string())
}

// Deliberately small, opt-in window experiment; not a production docking system.
#[cfg(debug_assertions)]
#[tauri::command]
async fn desktop_probe_window(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main"
        || std::env::var("TABLETOP_DESKTOP_TOOL_PROBE").as_deref() != Ok("true")
    {
        return Err("Window probe is disabled".into());
    }
    if let Some(existing) = window.app_handle().get_webview_window("tool-probe") {
        return existing.set_focus().map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(
        window.app_handle(),
        "tool-probe",
        tauri::WebviewUrl::App("desktop-tool-probe.html".into()),
    )
    .title("Tabletop — ツール別窓の検証")
    .inner_size(300.0, 230.0)
    .parent(&window)
    .map_err(|e| e.to_string())?
    .skip_taskbar(true)
    .build()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            desktop_file,
            desktop_ready,
            desktop_reply,
            desktop_close,
            #[cfg(debug_assertions)]
            desktop_probe_window
        ])
        .setup(|app| {
            // Grant clipboard access only to the local editor WebView, not every window.
            tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .enable_clipboard_access()
                .build()?;
            let state = bridge::Bridge::new();
            app.manage(state.clone());
            bridge::start(app.handle().clone(), state)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if !window
                    .state::<bridge::Bridge>()
                    .ready
                    .load(std::sync::atomic::Ordering::SeqCst)
                {
                    return;
                }
                api.prevent_close();
                let _ = window.emit("desktop-close-requested", ());
            }
        })
        .run(tauri::generate_context!())
        .expect("Tabletop Desktop could not start");
}
