use serde_json::{json, Value};
use std::{collections::HashMap, sync::Mutex};
use tauri::{Emitter, Manager};

#[derive(Clone)]
pub struct Panel {
    pub instance: String,
    pub ready: bool,
}
#[derive(Default)]
pub struct Panels(pub Mutex<HashMap<String, Panel>>);
fn label(panel: &str, instance: &str) -> Result<String, String> {
    if !["tools", "inspector", "alignment", "search"].contains(&panel) {
        return Err("Unknown panel".into());
    }
    if instance.len() != 36
        || !instance.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Err("Invalid panel instance".into());
    }
    Ok(format!("panel-{panel}-{instance}"))
}
fn main(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Unexpected window".into())
    }
}
fn current(app: &tauri::AppHandle, panel: &str, instance: &str) -> Result<String, String> {
    let name = label(panel, instance)?;
    if app
        .state::<Panels>()
        .0
        .lock()
        .map_err(|_| "Panel state unavailable")?
        .get(panel)
        .is_some_and(|p| p.instance == instance)
    {
        Ok(name)
    } else {
        Err("Panel was replaced".into())
    }
}
#[tauri::command]
pub async fn desktop_panel_open(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
    language: String,
) -> Result<(), String> {
    main(&window)?;
    let name = label(&panel, &instance)?;
    if instance.len() != 36 {
        return Err("Invalid panel instance".into());
    }
    if app
        .state::<crate::shell::NativeModal>()
        .0
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        return Err("A modal window is open".into());
    }
    {
        let state = app.state::<Panels>();
        let mut panels = state.0.lock().map_err(|_| "Panel state unavailable")?;
        if panels.contains_key(&panel) {
            return Err("Panel already open".into());
        }
        panels.insert(
            panel.clone(),
            Panel {
                instance: instance.clone(),
                ready: false,
            },
        );
    }
    let language = if language == "ja" { "ja" } else { "en" };
    let (width, height) = if panel == "tools" {
        (300.0, 520.0)
    } else if panel == "alignment" {
        (300.0, 540.0)
    } else {
        (360.0, 720.0)
    };
    let result = (|| -> Result<tauri::WebviewWindow, String> {
        Ok(tauri::WebviewWindowBuilder::new(
            &app,
            &name,
            tauri::WebviewUrl::App(
                format!("panel.html?panel={panel}&instance={instance}&language={language}").into(),
            ),
        )
        .title(format!("Tabletop — {panel}"))
        .inner_size(width, height)
        .min_inner_size(220.0, 160.0)
        .parent(&window)
        .map_err(|e| e.to_string())?
        .enable_clipboard_access()
        .build()
        .map_err(|e| e.to_string())?)
    })();
    if let Err(error) = result {
        app.state::<Panels>()
            .0
            .lock()
            .map_err(|_| "Panel state unavailable")?
            .remove(&panel);
        return Err(error.to_string());
    }
    Ok(())
}
#[tauri::command]
pub fn desktop_panel_hello(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
) -> Result<Value, String> {
    let name = current(&app, &panel, &instance)?;
    if window.label() != name {
        return Err("Unexpected window".into());
    }
    if let Some(value) = app
        .state::<Panels>()
        .0
        .lock()
        .map_err(|_| "Panel state unavailable")?
        .get_mut(&panel)
    {
        value.ready = true;
    }
    app.emit_to(
        "main",
        "desktop-panel-ready",
        json!({"panel":panel,"instance":instance}),
    )
    .map_err(|e| e.to_string())?;
    Ok(json!({"platform":std::env::consts::OS}))
}
#[tauri::command]
pub fn desktop_panel_publish(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
    payload: Value,
) -> Result<(), String> {
    main(&window)?;
    let name = current(&app, &panel, &instance)?;
    app.emit_to(&name, "desktop-panel-state", payload)
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn desktop_panel_request(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    request: Value,
) -> Result<(), String> {
    let panel = request
        .get("panel")
        .and_then(Value::as_str)
        .ok_or("Missing panel")?;
    let instance = request
        .get("instance")
        .and_then(Value::as_str)
        .ok_or("Missing panel instance")?;
    if window.label() != current(&app, panel, instance)? {
        return Err("Unexpected window".into());
    }
    if request.to_string().len() > 24 * 1024 * 1024 {
        return Err("Panel request too large".into());
    }
    app.emit_to("main", "desktop-panel-request", request)
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn desktop_panel_reply(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
    id: String,
    result: Value,
) -> Result<(), String> {
    main(&window)?;
    let name = current(&app, &panel, &instance)?;
    app.emit_to(
        &name,
        "desktop-panel-reply",
        json!({"id":id,"result":result}),
    )
    .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn desktop_panel_close(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
    force: Option<bool>,
) -> Result<(), String> {
    main(&window)?;
    let name = current(&app, &panel, &instance)?;
    if let Some(peer) = app.get_webview_window(&name) {
        if force.unwrap_or(false) {
            peer.destroy()
        } else {
            peer.close()
        }
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub fn desktop_focus_main(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
) -> Result<(), String> {
    main(&window)?;
    app.get_webview_window("main")
        .ok_or("Editor is closed")?
        .set_focus()
        .map_err(|e| e.to_string())
}
pub fn window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    let Some(rest) = window.label().strip_prefix("panel-") else {
        return;
    };
    let Some((panel, instance)) = rest.split_once('-') else {
        return;
    };
    let app = window.app_handle();
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        let ready = app
            .state::<Panels>()
            .0
            .lock()
            .ok()
            .and_then(|p| p.get(panel).map(|v| v.instance == instance && v.ready))
            .unwrap_or(false);
        if ready {
            api.prevent_close();
            let _ = app.emit_to(
                window.label(),
                "desktop-panel-close-requested",
                json!({"panel":panel,"instance":instance}),
            );
        }
    }
    if matches!(event, tauri::WindowEvent::Destroyed) {
        if let Some(value) = app.state::<Panels>().0.lock().ok().and_then(|mut p| {
            if p.get(panel).is_some_and(|value| value.instance == instance) {
                p.remove(panel)
            } else {
                None
            }
        }) {
            let _ = app.emit_to(
                "main",
                "desktop-panel-closed",
                json!({"panel":panel,"instance":value.instance}),
            );
        }
    }
}
