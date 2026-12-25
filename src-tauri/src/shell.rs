use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

#[derive(Default)]
struct Dialog(std::sync::Mutex<(Value, Value)>);
#[tauri::command]
fn desktop_modal_data(window: tauri::WebviewWindow) -> Result<Value, String> {
    if window.label() != "ai-management" {
        return Err("Invalid dialog".into());
    }
    let value = window.state::<Dialog>().0.lock().unwrap().0.clone();
    Ok(value)
}
#[tauri::command]
fn desktop_modal_preview(window: tauri::WebviewWindow, value: Value) -> Result<(), String> {
    if window.label() != "ai-management" {
        return Err("Invalid dialog".into());
    }
    window
        .emit("desktop-preview-style", value)
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn desktop_modal_finish(window: tauri::WebviewWindow, value: Value) -> Result<(), String> {
    if window.label() != "ai-management" {
        return Err("Invalid dialog".into());
    }
    window.state::<Dialog>().0.lock().unwrap().1 = value;
    window.close().map_err(|e| e.to_string())
}
#[tauri::command]
fn agent_expired(window: tauri::WebviewWindow, code: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Invalid window".into());
    }
    let current = window.state::<Dialog>().0.lock().unwrap().0.clone();
    if current["kind"] == "approval" && current["code"] == code {
        if let Some(child) = window.get_webview_window("ai-management") {
            child.close().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub fn app_settings(w: &tauri::WebviewWindow) -> bool {
    w.label() == "ai-management" && w.state::<Dialog>().0.lock().unwrap().0["kind"] == "app"
}
pub fn network_dialog(w: &tauri::WebviewWindow) -> bool {
    w.label() == "ai-management"
        && matches!(
            w.state::<Dialog>().0.lock().unwrap().0["kind"].as_str(),
            Some("app" | "conflict")
        )
}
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
    data: Value,
    title: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    let state = app.state::<NativeModal>();
    if state.0.swap(true, Ordering::SeqCst) {
        return Err("A modal window is already open".into());
    }
    let language = if language == "ja" { "ja" } else { "en" };
    let size = match data["kind"].as_str() {
        Some("approval") => {
            let restore = !data["previousCode"].is_null();
            let lan = data["lan"].as_bool().unwrap_or(false);
            let height = match (restore, lan) {
                (false, false) => 200.,
                (false, true) => 240.,
                (true, false) => 280.,
                (true, true) => 320.,
            };
            (510., height)
        }
        Some("conflict") => (510., 310.),
        Some("app") => (650., 670.),
        Some("ai") => (540., 440.),
        Some("about") => (540., 590.),
        _ => (600., 650.),
    };
    *app.state::<Dialog>().0.lock().unwrap() = (data, Value::Null);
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
        .browser_accelerator_keys(false)
        .title(title)
        .enable_clipboard_access()
        .visible(false)
        .inner_size(size.0, size.1)
        .min_inner_size(360.0, 200.0)
        .parent(&window)
        .map_err(|e| e.to_string())?
        .build()
        .and_then(|child| {
            if let (Ok(pos), Ok(outer), Ok(inner)) = (
                window.outer_position(),
                window.outer_size(),
                child.outer_size(),
            ) {
                let _ = child.set_position(tauri::PhysicalPosition::new(
                    pos.x + (outer.width as i32 - inner.width as i32) / 2,
                    pos.y + (outer.height as i32 - inner.height as i32) / 2,
                ));
            }
            child.show()?;
            let _ = child.set_focus();
            Ok(())
        })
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
    let _ = app.emit("desktop-preview-style", Value::Null);
    let (_, value) = std::mem::take(&mut *app.state::<Dialog>().0.lock().unwrap());
    let _ = app.emit_to("main", "desktop-modal-closed", value);
}
#[tauri::command]
fn desktop_modal_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "ai-management" {
        return Err("Unexpected window".into());
    }
    window.close().map_err(|e| e.to_string())
}

#[tauri::command]
async fn desktop_close(window: tauri::WebviewWindow, layout: Option<Value>) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    if let Some(layout) = layout {
        if let Err(error) = crate::window_layout::save(&window, layout) {
            eprintln!("Tabletop layout: {error}");
        }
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
        .manage(Dialog::default())
        .manage(crate::agents::Agents::default())
        .manage(crate::popup::Popups::default())
        .manage(crate::popup::Probe::default())
        .on_menu_event(crate::popup::selected)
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
            crate::agents::agent_listen,
            crate::network::agent_network,
            crate::network::agent_certificate,
            crate::agents::agent_reply,
            crate::agents::agent_disconnect,
            crate::agents::agent_editor_reply,
            crate::agents::agent_take,
            crate::agents::agent_check,
            crate::agents::agent_transfer,
            agent_expired,
            crate::popup::desktop_popup,
            crate::popup::desktop_popup_probe,
            desktop_modal_data,
            desktop_modal_finish,
            desktop_modal_preview,
            crate::config::desktop_config,
            crate::config::desktop_config_change,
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
            app.manage(crate::config::Config::open(app.path().app_config_dir()?));
            // Permission is restricted to the local main editor WebView.
            let main = tauri::WebviewWindowBuilder::from_config(
                app.handle(),
                &app.config().app.windows[0],
            )?
            .enable_clipboard_access()
            .build()?;
            crate::window_layout::restore(&main);
            #[cfg(target_os = "macos")]
            crate::mac_quit::install(app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                crate::popup::remove(window);
            }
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
