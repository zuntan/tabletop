use serde::Deserialize;
use std::{collections::HashMap, sync::Mutex};
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager, WebviewWindow, Wry,
};

#[derive(Default)]
pub struct Popups(Mutex<HashMap<String, (String, Menu<Wry>)>>);
#[derive(Deserialize)]
pub struct Entry {
    text: Option<String>,
    id: Option<u32>,
    checked: Option<bool>,
    enabled: Option<bool>,
    items: Option<Vec<Entry>>,
}
fn make(w: &WebviewWindow, key: &str, e: Entry) -> tauri::Result<Box<dyn IsMenuItem<Wry>>> {
    let Some(label) = e.text else {
        return Ok(Box::new(PredefinedMenuItem::separator(w)?));
    };
    let label = label
        .replace('&', "&&")
        .replace(['\n', '\r', '\t', '\0'], " ");
    let enabled = e.enabled.unwrap_or(true);
    if let Some(items) = e.items {
        let sub = Submenu::new(w, label, enabled)?;
        for item in items {
            let child = make(w, key, item)?;
            sub.append(child.as_ref())?;
        }
        return Ok(Box::new(sub));
    }
    let id = format!("desk/{key}/{}", e.id.unwrap_or_default());
    if let Some(check) = e.checked {
        return Ok(Box::new(CheckMenuItem::with_id(
            w,
            id,
            label,
            enabled,
            check,
            None::<&str>,
        )?));
    }
    Ok(Box::new(MenuItem::with_id(
        w,
        id,
        label,
        enabled,
        None::<&str>,
    )?))
}
#[tauri::command]
pub async fn desktop_popup(
    window: WebviewWindow,
    key: String,
    x: f64,
    y: f64,
    items: Vec<Entry>,
) -> Result<(), String> {
    if window.label() != "main" && !window.label().starts_with("panel-tools-") {
        return Err("Invalid menu owner".into());
    }
    let probe = window
        .state::<Probe>()
        .0
        .lock()
        .unwrap()
        .remove(window.label());
    let selected = probe.as_ref().and_then(|path| choice(&items, path));
    let build = || -> tauri::Result<Menu<Wry>> {
        let menu = Menu::new(&window)?;
        for e in items {
            let item = make(&window, &key, e)?;
            menu.append(item.as_ref())?;
        }
        Ok(menu)
    };
    let menu = build().map_err(|e| e.to_string())?;
    if probe.is_some() {
        let id = selected.ok_or("Invalid menu path")?;
        return window
            .emit_to(window.label(), "desktop-menu-choice", (key, id.to_string()))
            .map_err(|e| e.to_string());
    }
    window
        .state::<Popups>()
        .0
        .lock()
        .unwrap()
        .insert(window.label().to_owned(), (key, menu.clone()));
    window
        .popup_menu_at(&menu, tauri::LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}
pub fn selected(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    let Some((key, id)) = event
        .id()
        .as_ref()
        .strip_prefix("desk/")
        .and_then(|v| v.split_once('/'))
    else {
        return;
    };
    let owner = app
        .state::<Popups>()
        .0
        .lock()
        .unwrap()
        .iter()
        .find(|(_, v)| v.0 == key)
        .map(|(l, _)| l.clone());
    if let Some(label) = owner {
        let _ = app.emit_to(label, "desktop-menu-choice", (key, id));
    }
}
pub fn remove(w: &tauri::Window) {
    w.state::<Popups>().0.lock().unwrap().remove(w.label());
}

// WebDriver sees the WebView but cannot drive GTK/Win32 menus. The debug
// harness can select a path on the next menu after native construction.
#[derive(Default)]
pub struct Probe(Mutex<HashMap<String, Vec<usize>>>);
#[tauri::command]
pub fn desktop_popup_probe(window: WebviewWindow, path: Vec<usize>) -> Result<(), String> {
    if !cfg!(debug_assertions) || std::env::var("TAURI_WEBVIEW_AUTOMATION").as_deref() != Ok("true")
    {
        return Err("Automation disabled".into());
    }
    window
        .state::<Probe>()
        .0
        .lock()
        .unwrap()
        .insert(window.label().to_owned(), path);
    Ok(())
}
fn choice(mut items: &[Entry], path: &[usize]) -> Option<u32> {
    for (i, &index) in path.iter().enumerate() {
        let item = items.get(index)?;
        if item.enabled == Some(false) {
            return None;
        }
        if i + 1 == path.len() {
            return item.id;
        }
        items = item.items.as_deref()?;
    }
    None
}
