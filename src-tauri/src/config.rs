//! Per-process snapshots. Only a write looks at other instances' updates.
//! No connection, pairing code, agent assignment or open desk is persisted.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager, WebviewWindow};
use toml_edit::{DocumentMut, Item, Table, TableLike};

const SETTINGS: &str = "settings.toml";
const LAYOUT: &str = "layout.toml";
const RECENT: &str = "recent.toml";
const MAX_CONFIG: usize = 2 * 1024 * 1024;

pub struct Config {
    pub root: PathBuf,
    snapshot: Mutex<Snapshot>,
}
#[derive(Serialize)]
struct Snapshot {
    settings: Value,
    layout: Value,
    recent: Vec<Recent>,
    warnings: Vec<String>,
    #[serde(rename = "settingsError")]
    settings_error: bool,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recent {
    path: String,
    name: String,
    used_at: String,
}

pub fn private_dir(path: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.recursive(true).create(path)?;
    if !path.symlink_metadata()?.is_dir() {
        return Err(io::Error::other("Invalid configuration directory"));
    }
    Ok(())
}
fn private_options() -> OpenOptions {
    let mut options = OpenOptions::new();
    options.write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
}
pub fn lock(root: &Path) -> io::Result<File> {
    private_dir(root)?;
    let file = private_options()
        .read(true)
        .create(true)
        .truncate(false)
        .open(root.join("config.lock"))?;
    let start = Instant::now();
    loop {
        match file.try_lock() {
            Ok(()) => return Ok(file),
            Err(std::fs::TryLockError::WouldBlock) if start.elapsed() < Duration::from_secs(3) => {
                std::thread::sleep(Duration::from_millis(15))
            }
            Err(err) => return Err(err.into()),
        }
    }
}
pub fn atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension(format!(
        "{}.tmp",
        getrandom::u64().map_err(|_| io::Error::other("Random generator unavailable"))?
    ));
    let mut file = private_options().create_new(true).open(&tmp)?;
    let result = (|| {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}
fn load(path: &Path) -> Result<DocumentMut, String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(DocumentMut::new()),
        Ok(meta) if meta.is_file() && meta.len() <= MAX_CONFIG as u64 => {}
        _ => {
            return Err(format!(
                "Invalid or oversized settings file {}",
                path.display()
            ))
        }
    }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    raw.parse().map_err(|_: toml_edit::TomlError| {
        format!(
            "Cannot parse {}. Its contents will be preserved.",
            path.display()
        )
    })
}
fn read_value(path: &Path) -> Result<Value, String> {
    toml_edit::de::from_document(load(path)?).map_err(|e| e.to_string())
}
fn patch(table: &mut dyn TableLike, changes: &Value) -> Result<(), String> {
    for (key, v) in changes.as_object().ok_or("Expected a table")? {
        if v.is_null() {
            table.remove(key);
            continue;
        }
        if v.is_object() {
            if !table.contains_key(key) {
                table.insert(key, Item::Table(Table::new()));
            }
            let sub = table
                .get_mut(key)
                .and_then(Item::as_table_like_mut)
                .ok_or("Expected a settings table")?;
            patch(sub, v)?;
        } else {
            let mut item = toml_edit::ser::to_document(&json!({"v":v}))
                .map_err(|e| e.to_string())?
                .remove("v")
                .ok_or("Invalid preference")?;
            if let Some(old) = table.get_mut(key) {
                if let (Some(a), Some(b)) = (old.as_value(), item.as_value_mut()) {
                    *b.decor_mut() = a.decor().clone();
                }
                *old = item;
            } else {
                table.insert(key, item);
            }
        }
    }
    Ok(())
}
fn save(path: &Path, doc: &DocumentMut) -> Result<(), String> {
    let text = doc.to_string();
    if text.len() > MAX_CONFIG {
        return Err("Configuration too large".into());
    }
    atomic(path, text.as_bytes()).map_err(|e| format!("{}: {e}", path.display()))
}
fn merge(target: &mut Value, changes: &Value) {
    if let Some(changes) = changes.as_object() {
        if !target.is_object() {
            *target = json!({});
        }
        for (key, value) in changes {
            if value.is_null() {
                target.as_object_mut().unwrap().remove(key);
            } else {
                merge(&mut target[key], value);
            }
        }
    } else {
        *target = changes.clone();
    }
}
impl Config {
    pub fn open(root: PathBuf) -> Self {
        let mut warnings = vec![];
        let settings = read_value(&root.join(SETTINGS)).unwrap_or_else(|err| {
            warnings.push(err);
            json!({})
        });
        let settings_error = !warnings.is_empty();
        let mut read = |name: &str| {
            read_value(&root.join(name)).unwrap_or_else(|err| {
                warnings.push(err);
                json!({})
            })
        };
        let layout = read(LAYOUT);
        let recent = serde_json::from_value(read(RECENT)["files"].take()).unwrap_or_default();
        Self {
            root,
            snapshot: Mutex::new(Snapshot {
                settings,
                settings_error,
                layout,
                recent,
                warnings,
            }),
        }
    }
    pub fn remember_window(&self, key: &str, shape: Value) {
        let mut data = self.snapshot.lock().unwrap();
        if !data.layout["windows"].is_object() {
            data.layout["windows"] = json!({});
        }
        data.layout["windows"][key] = shape;
    }
    pub fn layout(&self) -> Value {
        self.snapshot.lock().unwrap().layout.clone()
    }
    pub fn save_layout(&self, value: Value) -> Result<(), String> {
        let _guard = lock(&self.root).map_err(|e| e.to_string())?;
        let dest = self.root.join(LAYOUT);
        let mut doc = load(&dest)?;
        patch(doc.as_table_mut(), &value)?;
        save(&dest, &doc)
    }
    fn settings(&self, changes: Value, initialize: bool) -> Result<Value, String> {
        // Validate changed fields with the same parser as the real listener.
        // A hand-edited bad value in another field must still be repairable.
        if let Some(address) = changes.get("address") {
            crate::network::address(address.as_str().ok_or("Invalid listening address")?, 1)?;
        }
        if let Some(port) = changes.get("port") {
            if !matches!(port.as_u64(), Some(1..=65535)) {
                return Err("Invalid listening port".into());
            }
        }
        if changes.get("tls").is_some_and(|tls| !tls.is_boolean()) {
            return Err("Invalid TLS setting".into());
        }
        let mut state = self.snapshot.lock().unwrap();
        let _guard = lock(&self.root).map_err(|e| e.to_string())?;
        let dest = self.root.join(SETTINGS);
        // A simultaneous first launch may have migrated these preferences already.
        if initialize && dest.exists() {
            if state.settings == json!({}) {
                state.settings = read_value(&dest)?;
            }
        } else {
            let mut doc = load(&dest)?;
            patch(doc.as_table_mut(), &changes)?;
            save(&dest, &doc)?;
            merge(&mut state.settings, &changes);
        }
        Ok(state.settings.clone())
    }
    fn recent(&self, change: History) -> Result<Vec<Recent>, String> {
        let mut state = self.snapshot.lock().unwrap();
        let _guard = lock(&self.root).map_err(|e| e.to_string())?;
        let dest = self.root.join(RECENT);
        let mut doc = load(&dest)?;
        let mut files: Vec<Recent> = if doc.contains_key("files") {
            let mut data: Value =
                toml_edit::de::from_document(doc.clone()).map_err(|e| e.to_string())?;
            serde_json::from_value(data["files"].take()).map_err(|e| e.to_string())?
        } else {
            vec![]
        };
        match change {
            History::Initialize { entries } if !dest.exists() => files = entries,
            History::Initialize { .. } => {
                state.recent = files.clone();
                return Ok(files);
            }
            History::Record { entry } => {
                files.retain(|v| v.path != entry.path);
                files.insert(0, entry);
            }
            History::Remove { path } => files.retain(|v| v.path != path),
            History::Clear => files.clear(),
        }
        files.truncate(30);
        patch(doc.as_table_mut(), &json!({"files":files}))?;
        save(&dest, &doc)?;
        state.recent = files.clone();
        Ok(files)
    }
}
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase")]
pub enum History {
    Initialize { entries: Vec<Recent> },
    Record { entry: Recent },
    Remove { path: String },
    Clear,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Change {
    Settings {
        patch: Value,
        #[serde(default)]
        initialize: bool,
    },
    Recent {
        change: History,
    },
    Control {
        key: String,
        value: String,
    },
}
fn style(settings: &Value) -> Value {
    let mut result = json!({"theme":settings["theme"].as_str().unwrap_or("light"),
        "font":settings["font"].as_str().unwrap_or_default()});
    if let Some(language) = settings["language"].as_str() {
        result["language"] = json!(language);
    }
    result
}
#[tauri::command]
pub fn desktop_config(window: WebviewWindow) -> Result<Value, String> {
    let store = window.state::<Config>();
    let data = store.snapshot.lock().unwrap();
    if window.label() == "main" {
        return serde_json::to_value(&*data).map_err(|e| e.to_string());
    }
    if window.label() == "ai-management" {
        return Ok(json!({"settings":data.settings}));
    }
    let prefs = &data.settings;
    let mut out = json!({"settings":style(prefs)});
    if window.label().starts_with("panel-") {
        out["settings"]["controls"] = prefs["controls"].clone();
        if window.label().starts_with("panel-tools-") {
            out["recent"] = json!(data.recent);
        }
    }
    Ok(out)
}
#[tauri::command]
pub async fn desktop_config_change(window: WebviewWindow, change: Change) -> Result<Value, String> {
    let store = window.state::<Config>();
    let main = window.label() == "main";
    match change {
        Change::Settings { patch, initialize }
            if main || (!initialize && crate::shell::app_settings(&window)) =>
        {
            if !patch.as_object().is_some_and(|map| {
                map.keys().all(|k| {
                    matches!(
                        k.as_str(),
                        "theme"
                            | "font"
                            | "language"
                            | "port"
                            | "address"
                            | "tls"
                            | "defaults"
                            | "controls"
                    )
                })
            }) {
                return Err("Invalid preferences".into());
            }
            let state = store.settings(patch, initialize)?;
            if !initialize {
                window
                    .emit("desktop-settings-changed", style(&state))
                    .map_err(|e| e.to_string())?;
            }
            Ok(state)
        }
        Change::Recent { change } if main => {
            let entries = store.recent(change)?;
            for (label, peer) in window.webview_windows() {
                if label.starts_with("panel-tools-") {
                    let _ = peer.emit_to(&label, "desktop-recent-changed", &entries);
                }
            }
            Ok(json!(entries))
        }
        Change::Control { key, value } if main || window.label().starts_with("panel-") => {
            if !key.starts_with("tabletop.") || key.len() > 90 || value.len() > 100_000 {
                return Err("Invalid control preference".into());
            }
            store.settings(json!({"controls":{(key.clone()):value}}), false)?;
            window
                .emit("desktop-control-changed", json!({"key":key,"value":value}))
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        _ => Err("Invalid settings owner".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    struct TestRoot(PathBuf);
    impl TestRoot {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("tabletop-config-{}", getrandom::u64().unwrap()));
            private_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TestRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn recent(path: &str) -> History {
        History::Record {
            entry: Recent {
                path: path.into(),
                name: "机１".into(),
                used_at: "today".into(),
            },
        }
    }

    #[test]
    fn independent_snapshots_merge_only_changed_leaves() {
        let root = TestRoot::new();
        let path = root.0.join(SETTINGS);
        fs::write(&path,"# User comment\ntheme = 'light'  # after\nport = 4_318\n[defaults.grid]\ninterval = 96\nsnapDivisions = 4\n[future]\ncustom = 'keep'\n").unwrap();
        let a = Config::open(root.0.clone());
        let b = Config::open(root.0.clone());
        a.settings(
            json!({"theme":"dark","defaults":{"grid":{"interval":72}}}),
            false,
        )
        .unwrap();
        let local = b
            .settings(json!({"defaults":{"grid":{"snapDivisions":2}}}), false)
            .unwrap();
        assert_eq!(local["theme"], "light");
        assert_eq!(local["defaults"]["grid"]["interval"], 96);
        let updated = read_value(&path).unwrap();
        assert_eq!(updated["theme"], "dark");
        assert_eq!(
            updated["defaults"]["grid"],
            json!({"interval":72,"snapDivisions":2})
        );
        let text = fs::read_to_string(&path).unwrap();
        for fragment in [
            "# User comment",
            "  # after",
            "port = 4_318",
            "custom = 'keep'",
        ] {
            assert!(text.contains(fragment), "{text}");
        }
        b.settings(
            json!({"theme":"system","defaults":{"grid":{"snapDivisions":null}}}),
            false,
        )
        .unwrap();
        assert_eq!(read_value(&path).unwrap()["theme"], "system");
        assert_eq!(
            read_value(&path).unwrap()["defaults"]["grid"],
            json!({"interval":72})
        );
    }
    #[test]
    fn shared_history_merges_records_with_explicit_remove_and_clear() {
        let root = TestRoot::new();
        let a = Config::open(root.0.clone());
        let b = Config::open(root.0.clone());
        a.recent(recent("/a.tabletop")).unwrap();
        assert!(b.snapshot.lock().unwrap().recent.is_empty());
        b.recent(recent("/b.tabletop")).unwrap();
        let result = a.recent(recent("/a.tabletop")).unwrap();
        assert_eq!(result[1].path, "/b.tabletop");
        assert_eq!(result.len(), 2);
        b.recent(History::Remove {
            path: "/a.tabletop".into(),
        })
        .unwrap();
        assert_eq!(
            read_value(&root.0.join(RECENT)).unwrap()["files"][0]["path"],
            "/b.tabletop"
        );
        a.recent(History::Clear).unwrap();
        assert!(Config::open(root.0.clone())
            .snapshot
            .lock()
            .unwrap()
            .recent
            .is_empty());
    }
    #[test]
    fn invalid_listener_patch_leaves_settings_unchanged() {
        let root = TestRoot::new();
        let path = root.0.join(SETTINGS);
        let app = Config::open(root.0.clone());
        let prefs = json!({"address":"127.0.0.1","tls":false,"port":4318});
        app.settings(prefs.clone(), false).unwrap();
        for invalid in [
            json!({"address":"0:0:0:0:0:ffff:7f00:0001"}),
            json!({"address":"ff02::1"}),
            json!({"address":"example.local"}),
            json!({"port":0}),
            json!({"port":65536}),
            json!({"tls":"yes"}),
        ] {
            assert!(app.settings(invalid, false).is_err());
            assert_eq!(read_value(&path).unwrap(), prefs);
            assert_eq!(app.snapshot.lock().unwrap().settings, prefs);
        }
    }
    #[test]
    fn invalid_toml_is_preserved() {
        let root = TestRoot::new();
        let path = root.0.join(SETTINGS);
        fs::write(&path, "port = [").unwrap();
        let a = Config::open(root.0.clone());
        assert!(!a.snapshot.lock().unwrap().warnings.is_empty());
        assert!(a.settings(json!({"port":1234}), false).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "port = [");
    }
    #[test]
    fn concurrent_config_changes_never_lose_unrelated_edits() {
        let root = TestRoot::new();
        let workers = (0..8)
            .map(|index| {
                let app = Config::open(root.0.clone());
                std::thread::spawn(move || {
                    app.settings(json!({"controls":{(index.to_string()):index}}), false)
                        .unwrap()
                })
            })
            .collect::<Vec<_>>();
        for worker in workers {
            worker.join().unwrap();
        }
        assert_eq!(
            read_value(&root.0.join(SETTINGS)).unwrap()["controls"]
                .as_object()
                .unwrap()
                .len(),
            8
        );
    }
}
