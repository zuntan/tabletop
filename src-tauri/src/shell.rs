use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

struct EditorReady(AtomicBool);
#[cfg(target_os = "macos")]
pub(crate) fn editor_ready(app: &tauri::AppHandle) -> bool {
    app.state::<EditorReady>().0.load(Ordering::SeqCst)
}
pub(crate) struct NativeModal(pub AtomicBool);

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
async fn desktop_modal_open(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    language: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    let state = app.state::<NativeModal>();
    if state.0.swap(true, Ordering::SeqCst) {
        return Err("A modal window is already open".into());
    }
    let language = if language == "ja" { "ja" } else { "en" };
    let result = (|| -> Result<(), String> {
        // Parent ownership is not sufficient for modality on every platform.
        for (_, peer) in app.webview_windows() {
            peer.set_enabled(false).map_err(|e| e.to_string())?;
        }
        tauri::WebviewWindowBuilder::new(
            &app,
            "ai-management",
            tauri::WebviewUrl::App(format!("modal.html?language={language}").into()),
        )
        .title(if language == "ja" {
            "AI接続管理"
        } else {
            "AI connections"
        })
        .inner_size(480.0, 240.0)
        .min_inner_size(360.0, 200.0)
        .parent(&window)
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?;
        Ok(())
    })();
    if result.is_err() {
        restore_modal(&app);
    }
    result
}
fn restore_modal(app: &tauri::AppHandle) {
    app.state::<NativeModal>().0.store(false, Ordering::SeqCst);
    for (label, peer) in app.webview_windows() {
        if label != "ai-management" {
            let _ = peer.set_enabled(true);
        }
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_focus();
    }
    let _ = app.emit_to("main", "desktop-modal-closed", ());
}
#[tauri::command]
fn desktop_modal_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "ai-management" {
        return Err("Unexpected window".into());
    }
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
fn desktop_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    for (label, peer) in window.app_handle().webview_windows() {
        if label != "main" {
            let _ = peer.destroy();
        }
    }
    window.destroy().map_err(|error| error.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .manage(crate::panels::Panels::default())
        .manage(crate::preview::Previews::default())
        .manage(EditorReady(AtomicBool::new(false)))
        .manage(NativeModal(AtomicBool::new(false)))
        .manage(crate::message_box::MessageBoxes::default())
        .manage(crate::desktop_files::Transfers::default())
        .invoke_handler(tauri::generate_handler![
            crate::preview::desktop_preview_upload,
            crate::preview::desktop_preview_read,
            crate::preview::desktop_preview_save,
            crate::preview::desktop_preview_external,
            crate::preview::desktop_preview_close,
            crate::external::desktop_open_url,
            desktop_ready,
            desktop_close,
            desktop_modal_open,
            desktop_modal_close,
            crate::desktop_files::desktop_file_io,
            crate::file_dialog::desktop_file_choose,
            crate::file_dialog::desktop_file_dialog_probe,
            crate::message_box::desktop_message_box,
            crate::message_box::desktop_message_box_cancel,
            crate::message_box::desktop_message_box_probe,
            crate::panels::desktop_panel_open,
            crate::panels::desktop_panel_hello,
            crate::panels::desktop_tools_fit_height,
            crate::panels::desktop_panel_publish,
            crate::panels::desktop_panel_focus,
            crate::panels::desktop_panel_request,
            crate::panels::desktop_panel_reply,
            crate::panels::desktop_panel_close,
            crate::panels::desktop_focus_main
        ])
        .setup(|app| {
            // Permission is restricted to the local main editor WebView.
            tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .enable_clipboard_access()
                .build()?;
            #[cfg(target_os = "macos")]
            crate::mac_quit::install(app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            crate::panels::window_event(window, event);
            crate::preview::window_event(window, event);
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                crate::preview::cleanup(window.app_handle());
            }
            if window.label() == "ai-management" && matches!(event, tauri::WindowEvent::Destroyed) {
                restore_modal(window.app_handle());
            }
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if window.state::<NativeModal>().0.load(Ordering::SeqCst) {
                        api.prevent_close();
                        return;
                    }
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
