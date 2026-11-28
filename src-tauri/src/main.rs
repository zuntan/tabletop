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
    Ok(json!({"deskId":state.desk_id,"saveDirectory":home}))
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

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            desktop_file,
            desktop_ready,
            desktop_reply,
            desktop_close
        ])
        .setup(|app| {
            let state = bridge::Bridge::new();
            app.manage(state.clone());
            bridge::start(app.handle().clone(), state)?;
            Ok(())
        })
        .on_window_event(|window, event| {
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
