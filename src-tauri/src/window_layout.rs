//! Save logical sizes and physical desktop coordinates (including negative
//! monitor origins). The window manager may ignore placement on Wayland.
use crate::config::Config;
use serde_json::{json, Value};
use tauri::{Manager, WebviewWindow};

fn key(window: &WebviewWindow) -> Option<&str> {
    match window.label() {
        "main" => Some("main"),
        label => label
            .strip_prefix("panel-")?
            .split_once('-')
            .map(|(key, _)| key),
    }
}
pub fn remember(window: &WebviewWindow) {
    let Some(id) = key(window) else { return };
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let Ok(size) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.);
    let size = size.to_logical::<u32>(scale);
    if size.width < 120 || size.height < 80 {
        return;
    }
    let store = window.state::<Config>();
    let maximized = window.is_maximized().unwrap_or(false);
    let mut shape = store.layout()["windows"][id].clone();
    if !maximized || !shape.is_object() {
        shape = json!({"width":size.width,"height":size.height});
        if let Ok(p) = window.outer_position() {
            shape["x"] = json!(p.x);
            shape["y"] = json!(p.y);
        }
    }
    shape["maximized"] = json!(maximized);
    store.remember_window(id, shape);
}

pub fn restore(window: &WebviewWindow) {
    let Some(id) = key(window) else { return };
    let layout = window.state::<Config>().layout();
    let saved = &layout["windows"][id];
    let (Some(width), Some(height)) = (saved["width"].as_u64(), saved["height"].as_u64()) else {
        return;
    };
    let (min_w, min_h) = if id == "main" { (640, 480) } else { (220, 160) };
    let pos = saved["x"].as_i64().zip(saved["y"].as_i64());
    let monitors = window.available_monitors().unwrap_or_default();
    let target = pos.and_then(|(x, y)| {
        monitors.iter().find(|screen| {
            let area = screen.work_area();
            let px = i64::from(area.position.x);
            let py = i64::from(area.position.y);
            x >= px
                && y >= py
                && x.saturating_add(100) <= px + i64::from(area.size.width)
                && y.saturating_add(40) <= py + i64::from(area.size.height)
        })
    });
    let primary = window.primary_monitor().ok().flatten();
    let max = target
        .or(primary.as_ref())
        .map(|m| m.work_area().size.to_logical::<u32>(m.scale_factor()))
        .unwrap_or(tauri::LogicalSize::new(3840, 2160));
    let _ = window.set_size(tauri::LogicalSize::new(
        width.clamp(min_w, u64::from(max.width).max(min_w)) as u32,
        height.clamp(min_h, u64::from(max.height).max(min_h)) as u32,
    ));
    if let (Some(_), Some((x, y))) = (target, pos) {
        let _ = window.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
    } else {
        let _ = window.center();
    }
    if saved["maximized"] == true {
        let _ = window.maximize();
    }
}

pub fn save(main: &WebviewWindow, mut layout: Value) -> Result<(), String> {
    if !layout.is_object() {
        return Err("Invalid desktop layout".into());
    }
    for window in main.webview_windows().values() {
        remember(window);
    }
    let store = main.state::<Config>();
    layout["windows"] = store.layout()["windows"].clone();
    store.save_layout(layout)
}
