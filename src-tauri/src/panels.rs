use serde_json::{json, Value};
use std::{collections::HashMap, sync::Mutex};
use tauri::{Emitter, Manager};

#[derive(Clone)]
pub struct Panel {
    pub instance: String,
    pub ready: bool,
    pub window_label: String,
    pub frame: &'static str,
}
#[derive(Default)]
pub struct Panels(pub Mutex<HashMap<String, Panel>>);
fn label(panel: &str, instance: &str) -> Result<String, String> {
    if !["tools", "inspector", "alignment", "search", "overview"].contains(&panel) {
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
fn panel_title(panel: &str, count: usize, language: &str) -> Result<String, String> {
    // Share the UI's wording instead of maintaining a second native translation table.
    let source = if language == "ja" {
        include_str!("../../src/i18n/ja/desktop.json")
    } else {
        include_str!("../../src/i18n/en/desktop.json")
    };
    let labels: Value = serde_json::from_str(source).map_err(|error| error.to_string())?;
    labels
        .get(if count > 1 { "panelGroup" } else { panel })
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| "Missing floating window title".into())
}

fn main(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Unexpected window".into())
    }
}
fn current(app: &tauri::AppHandle, panel: &str, instance: &str) -> Result<String, String> {
    label(panel, instance)?;
    app.state::<Panels>()
        .0
        .lock()
        .map_err(|_| "Panel state unavailable")?
        .get(panel)
        .filter(|p| p.instance == instance)
        .map(|p| p.window_label.clone())
        .ok_or_else(|| "Panel was replaced".into())
}
#[tauri::command]
pub async fn desktop_panel_open(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
    language: String,
    members: Option<Vec<String>>,
) -> Result<(), String> {
    main(&window)?;
    let name = label(&panel, &instance)?;
    let members = members.unwrap_or_else(|| vec![panel.clone()]);
    if members.is_empty()
        || members.len() > 3
        || !members.contains(&panel)
        || members.iter().any(|p| label(p, &instance).is_err())
        || (members.len() > 1 && members.iter().any(|p| p == "tools" || p == "overview"))
        || members
            .iter()
            .collect::<std::collections::HashSet<_>>()
            .len()
            != members.len()
    {
        return Err("Invalid panel group".into());
    }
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
    let language = if language == "ja" { "ja" } else { "en" };
    let title = panel_title(&panel, members.len(), language)?;
    {
        let state = app.state::<Panels>();
        let mut panels = state.0.lock().map_err(|_| "Panel state unavailable")?;
        if members.iter().any(|p| panels.contains_key(p)) {
            return Err("Panel already open".into());
        }
        for member in &members {
            panels.insert(
                member.clone(),
                Panel {
                    instance: instance.clone(),
                    ready: false,
                    window_label: name.clone(),
                    frame: "pending",
                },
            );
        }
    }
    let (width, height) = if panel == "tools" {
        (300.0, 520.0)
    } else if panel == "overview" {
        (260.0, 230.0)
    } else if panel == "alignment" {
        (300.0, 540.0)
    } else {
        (360.0, 720.0)
    };
    let result =
        (|| -> Result<tauri::WebviewWindow, String> {
            Ok(
                crate::panel_frame::prepare(tauri::WebviewWindowBuilder::new(
                    &app,
                    &name,
                    tauri::WebviewUrl::App(
                        format!(
                    "{}.html?panel={panel}&members={}&instance={instance}&language={language}",
                    if panel == "overview" { "overview" } else { "panel" }, members.join(",")
                )
                        .into(),
                    ),
                ))
                .title(title)
                .inner_size(width, height)
                .min_inner_size(220.0, 160.0)
                .parent(&window)
                .map_err(|e| e.to_string())?
                .enable_clipboard_access()
                .build()
                .map_err(|e| e.to_string())?,
            )
        })();
    let peer = match result {
        Ok(peer) => peer,
        Err(error) => {
            app.state::<Panels>()
                .0
                .lock()
                .map_err(|_| "Panel state unavailable")?
                .retain(|_, value| value.window_label != name);
            return Err(error);
        }
    };
    let configured = async {
        crate::window_layout::restore(&peer);
        let frame = crate::panel_frame::configure(&peer).await?;
        for value in app
            .state::<Panels>()
            .0
            .lock()
            .map_err(|_| "Panel state unavailable")?
            .values_mut()
            .filter(|value| value.window_label == name)
        {
            value.frame = frame;
        }
        peer.show().map_err(|error| error.to_string())?;
        peer.set_focus().map_err(|error| error.to_string())?;
        Ok::<(), String>(())
    }
    .await;
    if let Err(error) = configured {
        let _ = peer.destroy();
        app.state::<Panels>()
            .0
            .lock()
            .map_err(|_| "Panel state unavailable")?
            .retain(|_, value| value.window_label != name);
        return Err(error);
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
    let frame = app
        .state::<Panels>()
        .0
        .lock()
        .map_err(|_| "Panel state unavailable")?
        .get(&panel)
        .map(|value| value.frame)
        .unwrap_or("closed");
    Ok(
        json!({"platform":std::env::consts::OS,"frame":frame,"title":window.title().map_err(|error|error.to_string())?}),
    )
}
#[tauri::command]
pub fn desktop_panel_focus(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    panel: String,
    instance: String,
) -> Result<(), String> {
    main(&window)?;
    let name = current(&app, &panel, &instance)?;
    let peer = app.get_webview_window(&name).ok_or("Panel closed")?;
    peer.show().map_err(|e| e.to_string())?;
    peer.set_focus().map_err(|e| e.to_string())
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
        crate::window_layout::remember(&peer);
        if force.unwrap_or(false) {
            peer.destroy().map_err(|e| e.to_string())?;
            // Release before replying: a replacement must not wait on an OS Destroyed event.
            app.state::<Panels>()
                .0
                .lock()
                .map_err(|_| "Panel state unavailable")?
                .retain(|_, value| value.window_label != name);
        } else {
            peer.close().map_err(|e| e.to_string())?;
        }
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
    let app = window.app_handle();
    let members: Vec<(String, Panel)> = app
        .state::<Panels>()
        .0
        .lock()
        .map(|p| {
            p.iter()
                .filter(|(_, v)| v.window_label == window.label())
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect()
        })
        .unwrap_or_default();
    if members.is_empty() {
        return;
    }
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        if app
            .state::<crate::shell::NativeModal>()
            .0
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            api.prevent_close();
            return;
        }
        if !members.iter().any(|(_, p)| p.ready) {
            return;
        }
        api.prevent_close();
        let (panel, value) = &members[0];
        let _ = app.emit_to(
            window.label(),
            "desktop-panel-close-requested",
            json!({"panel":panel,"instance":value.instance}),
        );
    }
    if matches!(event, tauri::WindowEvent::Destroyed) {
        if let Ok(mut state) = app.state::<Panels>().0.lock() {
            state.retain(|_, v| v.window_label != window.label());
        }
        for (panel, value) in members {
            let _ = app.emit_to(
                "main",
                "desktop-panel-closed",
                json!({"panel":panel,"instance":value.instance}),
            );
        }
    }
}

/// A control view may fit only its own Tools window; no general window capability.
#[tauri::command]
pub async fn desktop_tools_fit_height(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    instance: String,
    viewport_width: f64,
    viewport_height: f64,
    content_height: f64,
) -> Result<(), String> {
    if window.label() != current(&app, "tools", &instance)? {
        return Err("Unexpected window".into());
    }
    if [viewport_width, viewport_height, content_height]
        .iter()
        .any(|v| !v.is_finite() || *v < 1.0 || *v > 100000.0)
    {
        return Err("Invalid window dimensions".into());
    }
    #[cfg(target_os = "linux")]
    {
        let peer = window.clone();
        let (send, receive) = tokio::sync::oneshot::channel();
        window
            .run_on_main_thread(move || {
                use gtk::prelude::*;
                let result = (|| -> Result<(), String> {
                    let gtk = peer.gtk_window().map_err(|e| e.to_string())?;
                    let (width, height) = gtk.size();
                    let ratio = width as f64 / viewport_width;
                    let scale = peer.scale_factor().map_err(|e| e.to_string())?;
                    let monitor = peer
                        .current_monitor()
                        .map_err(|e| e.to_string())?
                        .ok_or("Monitor unavailable")?;
                    let maximum =
                        (monitor.work_area().size.height as f64 / scale - 64.0).max(160.0);
                    let target = (height as f64 + (content_height - viewport_height) * ratio)
                        .ceil()
                        .clamp(160.0, maximum) as i32;
                    if height.abs_diff(target) > 2 {
                        gtk.resize(width, target);
                    }
                    Ok(())
                })();
                let _ = send.send(result);
            })
            .map_err(|e| e.to_string())?;
        return receive
            .await
            .map_err(|_| "Tools window closed".to_string())?;
    }
    #[cfg(not(target_os = "linux"))]
    {
        let inner = window.inner_size().map_err(|e| e.to_string())?;
        let outer = window.outer_size().map_err(|e| e.to_string())?;
        // Derive WebView-to-native scaling from width, preserving OS decorations.
        let ratio = inner.width as f64 / viewport_width;
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let minimum = (160.0 * scale).ceil() as u32;
        let monitor = window
            .current_monitor()
            .map_err(|e| e.to_string())?
            .ok_or("Monitor unavailable")?;
        let maximum = monitor
            .work_area()
            .size
            .height
            .saturating_sub(outer.height.saturating_sub(inner.height))
            .saturating_sub((16.0 * scale) as u32)
            .max(minimum);
        let height = (inner.height as f64 + (content_height - viewport_height) * ratio)
            .ceil()
            .clamp(minimum as f64, maximum as f64) as u32;
        if inner.height.abs_diff(height) > 2 {
            window
                .set_size(tauri::PhysicalSize::new(inner.width, height))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}
