//! Save logical sizes and physical desktop coordinates (including negative
//! monitor origins). The window manager may ignore placement on Wayland.
use crate::config::Config;
use serde_json::{json, Value};
use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalRect, WebviewWindow};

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

type Area = PhysicalRect<i32, u32>;

fn contains(area: &Area, (x, y): (i64, i64)) -> bool {
    let left = i64::from(area.position.x);
    let top = i64::from(area.position.y);
    (left..left + i64::from(area.size.width)).contains(&x)
        && (top..top + i64::from(area.size.height)).contains(&y)
}

// On GTK a window may not have its restored size yet when center() runs.
// Use the requested size, in the chosen monitor's physical coordinates.
fn placement(
    area: &Area,
    scale: f64,
    size: LogicalSize<u32>,
    pos: Option<(i64, i64)>,
) -> PhysicalPosition<i32> {
    let frame = size.to_physical::<u32>(scale);
    let axis = |origin: i32, space: u32, saved: Option<i64>| {
        let lo = i64::from(origin);
        let hi = (lo + i64::from(space)).min(i64::from(i32::MAX));
        saved.unwrap_or(lo + (hi - lo) / 2).clamp(lo, hi) as i32
    };
    PhysicalPosition::new(
        axis(
            area.position.x,
            area.size.width.saturating_sub(frame.width),
            pos.map(|p| p.0),
        ),
        axis(
            area.position.y,
            area.size.height.saturating_sub(frame.height),
            pos.map(|p| p.1),
        ),
    )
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
    let target = pos.and_then(|p| monitors.iter().find(|m| contains(m.work_area(), p)));
    let primary = window.primary_monitor().ok().flatten();
    let screen = target.or(primary.as_ref()).or_else(|| monitors.first());
    let max = screen
        .map(|m| m.work_area().size.to_logical::<u32>(m.scale_factor()))
        .unwrap_or(LogicalSize::new(3840, 2160));
    let size = LogicalSize::new(
        width.clamp(min_w, u64::from(max.width).max(min_w)) as u32,
        height.clamp(min_h, u64::from(max.height).max(min_h)) as u32,
    );
    let _ = window.set_size(size);
    if let Some(m) = screen {
        let _ = window.set_position(placement(
            m.work_area(),
            m.scale_factor(),
            size,
            target.and(pos),
        ));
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restored_windows_follow_the_available_work_area_and_scale() {
        let primary = Area {
            position: PhysicalPosition::new(0, 24),
            size: tauri::PhysicalSize::new(1920, 1056),
        };
        let left = Area {
            position: PhysicalPosition::new(-2560, -400),
            size: tauri::PhysicalSize::new(2560, 1440),
        };
        let size = LogicalSize::new(800, 600);
        let saved = (-2450, -220);
        assert!(!contains(&primary, saved));
        assert!(contains(&left, saved));
        assert_eq!(
            placement(&left, 2., size, Some(saved)),
            PhysicalPosition::new(-2450, -220)
        );
        assert_eq!(
            placement(&left, 2., size, Some((-880, 10))),
            PhysicalPosition::new(-1600, -160)
        );
        assert_eq!(
            placement(&primary, 1., size, None),
            PhysicalPosition::new(560, 252)
        );
        assert_eq!(
            placement(&primary, 1.5, size, None),
            PhysicalPosition::new(360, 102)
        );
        assert_eq!(
            placement(&primary, 1., LogicalSize::new(1920, 1056), None),
            primary.position
        );
        assert!(!contains(&left, (i64::MIN, i64::MAX)));
    }
}
