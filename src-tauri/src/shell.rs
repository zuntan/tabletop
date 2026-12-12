use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

struct EditorReady(AtomicBool);

#[tauri::command]
fn desktop_ready(
    window: tauri::WebviewWindow,
    ready: tauri::State<'_, EditorReady>,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    ready.0.store(true, Ordering::SeqCst);
    Ok(json!({"platform":std::env::consts::OS}))
}

#[tauri::command]
fn desktop_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    window.destroy().map_err(|error| error.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .manage(EditorReady(AtomicBool::new(false)))
        .invoke_handler(tauri::generate_handler![desktop_ready, desktop_close])
        .setup(|app| {
            // Permission is restricted to the local main editor WebView.
            tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .enable_clipboard_access()
                .build()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if window.state::<EditorReady>().0.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.emit("desktop-close-requested", ());
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Tabletop could not start");
}
