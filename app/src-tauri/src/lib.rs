pub mod autoscript;
pub mod audio;
pub mod decode;
mod engine;
pub mod input;
mod library;
mod privacy;
pub mod rhythm;
#[cfg(test)]
mod songlab;
mod store;
mod toy;
mod update;

use engine::{Engine, Funscript};
use parking_lot::Mutex;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use store::{Db, Settings, SettingsStore, VideoRow, VideoSettings, WindowState};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, DragDropEvent, Emitter, Listener, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use toy::{ToyManager, ToyStatus};

pub struct AppState {
    settings: Arc<SettingsStore>,
    db: Arc<Db>,
    toys: Arc<ToyManager>,
    engine: Arc<Engine>,
    window: Mutex<Option<WindowState>>,
    data_dir: PathBuf,
    /// The audio curves of the video being auto-scripted (kept for instant re-tuning).
    autogen: Mutex<Option<(String, autoscript::Envelope)>>,
    /// steamyedit: files you picked with "Save as…" in this session – Save may write to them again without asking
    edit_paths: Mutex<std::collections::HashSet<PathBuf>>,
}

type R<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ------------------------------------------------------------------ state & settings

#[derive(Serialize)]
struct Boot {
    version: String,
    settings: Settings,
    toy: ToyStatus,
    data_dir: String,
    vibe: Option<String>,
    /// the portable version (no installation): no installer's uninstall.exe next to the program
    portable: bool,
}

fn is_portable() -> bool {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| !d.join("uninstall.exe").exists())).unwrap_or(false)
}

#[tauri::command]
fn get_state(app: AppHandle, st: State<AppState>) -> Boot {
    Boot {
        version: app.package_info().version.to_string(),
        settings: st.settings.get(),
        toy: st.toys.status(),
        data_dir: st.data_dir.to_string_lossy().into_owned(),
        vibe: st.engine.vibe_running(),
        portable: is_portable(),
    }
}

#[tauri::command]
async fn save_settings(settings: Settings, st: State<'_, AppState>) -> R<()> {
    let old_sim = st.settings.data.read().dev_sim.clone();
    let new_sim = settings.dev_sim.clone();
    let mut settings = settings;
    // steamyscript name: clean it, and remember the old one so its files are still recognised
    {
        let old = st.settings.data.read().library.clone();
        let new = autoscript::clean_suffix(&settings.library.auto_suffix);
        let mut hist = old.auto_suffix_history.clone();
        let old_clean = autoscript::clean_suffix(&old.auto_suffix);
        if old_clean != new && !hist.contains(&old_clean) {
            hist.push(old_clean);
        }
        settings.library.auto_suffix = new;
        settings.library.auto_suffix_history = hist;
        autoscript::set_suffixes(&settings.library.auto_suffix, &settings.library.auto_suffix_history);
    }
    st.settings.update(|s| {
        let window = s.window.clone();
        // Toys are added by the toy side (when one connects) and removed only with "Forget": the window's copy
        // may be older, so a save never deletes a toy and never turns "last connected" back.
        for (name, old) in s.toys.iter() {
            match settings.toys.get_mut(name) {
                // a blank entry the window made before it knew the real one ("never connected"): keep the real one
                Some(new) if new.last_connected == 0 && old.last_connected > 0 => *new = old.clone(),
                Some(new) => new.last_connected = new.last_connected.max(old.last_connected),
                None => { settings.toys.insert(name.clone(), old.clone()); }
            }
        }
        // the update check's answers belong to the background check – the window only sets on/off and "notified"
        let mut updates = s.updates.clone();
        updates.check = settings.updates.check;
        updates.notified = settings.updates.notified.clone();
        *s = settings;
        s.window = window;
        s.updates = updates;
    });
    st.engine.refresh_pattern();
    if old_sim != new_sim {
        let toys = st.toys.clone();
        toys.sim_set(None).await;
        if !new_sim.is_empty() {
            toys.sim_set(Some(new_sim)).await;
        }
    }
    Ok(())
}

// ------------------------------------------------------------------ update check

#[tauri::command]
async fn update_info(app: AppHandle, st: State<'_, AppState>) -> R<update::UpdateInfo> {
    Ok(update::info(&st.settings, &app.package_info().version.to_string()))
}

/// "Check now" (also when switched off – a click is an OK) and right after switching it on.
#[tauri::command]
async fn check_update(app: AppHandle, st: State<'_, AppState>) -> R<update::UpdateInfo> {
    let v = app.package_info().version.to_string();
    Ok(update::check(&app, &st.settings, &v, true).await)
}

// ------------------------------------------------------------------ toy

#[tauri::command]
async fn toy_test(st: State<'_, AppState>) -> R<()> {
    st.toys.test().await;
    Ok(())
}
/// First-time setup: feel a vibration level for 1.5 s (the level you're about to set as the maximum).
#[tauri::command]
async fn toy_try_vibe(level: f64, st: State<'_, AppState>) -> R<()> {
    st.toys.vibrate(level.clamp(0.0, 1.0));
    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
    st.toys.vibrate(0.0);
    Ok(())
}

/// First-time setup: a stroker shows a range – to `lo`, then a few strokes between `lo` and `hi` (0..100) at the
/// toy's speed limit (the safety gate keeps every move within it anyway). `strokes` 0 = only move to `lo`.
#[tauri::command]
async fn toy_try_stroke(lo: f64, hi: f64, strokes: u32, st: State<'_, AppState>) -> R<()> {
    let t = st.toys.active_settings();
    let (lo, hi) = (lo.clamp(0.0, 100.0), hi.clamp(0.0, 100.0));
    let per_ms = t.speed_limit.clamp(0.05, 1.0) * engine::FULL_STROKE_SPEED / 1000.0;
    let ms = |a: f64, b: f64| (((b - a).abs() / per_ms).max(250.0)) as u64;
    st.toys.stroke(lo / 100.0, 600);
    tokio::time::sleep(std::time::Duration::from_millis(650)).await;
    for _ in 0..strokes.min(6) {
        let d = ms(lo, hi);
        st.toys.stroke(hi / 100.0, d as u32);
        tokio::time::sleep(std::time::Duration::from_millis(d + 40)).await;
        st.toys.stroke(lo / 100.0, d as u32);
        tokio::time::sleep(std::time::Duration::from_millis(d + 40)).await;
    }
    Ok(())
}

#[tauri::command]
async fn toy_disconnect(st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    st.toys.disconnect_active().await;
    Ok(())
}
#[tauri::command]
async fn toy_switch(accept: bool, st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    st.toys.switch_pending(accept).await;
    Ok(())
}
#[tauri::command]
async fn toy_rescan(st: State<'_, AppState>) -> R<()> {
    st.toys.search_again().await;
    Ok(())
}
#[tauri::command]
async fn toy_forget(name: String, st: State<'_, AppState>) -> R<()> {
    st.settings.update(|s| {
        s.toys.remove(&name);
    });
    Ok(())
}
#[tauri::command]
async fn stop_all(st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    Ok(())
}

// ------------------------------------------------------------------ vibe

#[tauri::command]
async fn vibe_start(pattern: String, st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_start("ui", &pattern, None);
    Ok(())
}
/// Sound mode on: listen to the PC (or the microphone) and let the toy follow it.
#[tauri::command]
async fn audio_start(params: audio::AudioParams, st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_stop(None);
    st.engine.calib_stop();
    st.settings.update(|s| s.audio = params.clone());
    let a = st.engine.audio.clone();
    tauri::async_runtime::spawn_blocking(move || a.start(params)).await.map_err(err)?
}
/// Sound mode: the microphones (mic = true) or speakers / headsets to choose from
#[tauri::command]
async fn audio_devices(mic: bool) -> R<Vec<audio::AudioDevice>> {
    tauri::async_runtime::spawn_blocking(move || audio::devices(mic)).await.map_err(err)
}
#[tauri::command]
async fn audio_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.audio.stop();
    st.engine.stop_outputs_soft();
    Ok(())
}
/// Sliders moved: new settings right away (a new source restarts listening).
#[tauri::command]
async fn audio_params(params: audio::AudioParams, st: State<'_, AppState>) -> R<()> {
    st.settings.update(|s| s.audio = params.clone());
    let a = st.engine.audio.clone();
    if a.set_params(params.clone()) && a.is_running() {
        tauri::async_runtime::spawn_blocking(move || a.start(params)).await.map_err(err)??;
    }
    Ok(())
}
#[tauri::command]
async fn vibe_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_stop(None);
    Ok(())
}
#[tauri::command]
fn capture_key(on: bool) {
    input::capture(on);
}

// ------------------------------------------------------------------ library

#[tauri::command]
fn library_list(st: State<AppState>) -> R<Vec<VideoRow>> {
    st.db.list().map_err(err)
}

/// One thing the script check found (0.22.0).
#[derive(Serialize)]
struct ScriptIssue {
    id: i64,
    name: String,
    /// "missing" | "broken" | "long" | "short" | "shared" | "copy"
    kind: String,
    detail: String,
}

/// steamylib's script check: funscripts that can't belong to their video (much longer, or ending far too early), files
/// that are gone or can't be read, and one script used by several videos (the same file, or the same moves). Only reads.
#[tauri::command]
async fn library_check(st: State<'_, AppState>) -> R<Vec<ScriptIssue>> {
    let rows = st.db.list().map_err(err)?;
    tauri::async_runtime::spawn_blocking(move || check_scripts(&rows)).await.map_err(err)
}
fn check_scripts(rows: &[VideoRow]) -> Vec<ScriptIssue> {
    use std::collections::HashMap;
    use std::hash::{Hash, Hasher};
    let mmss = |s: f64| format!("{}:{:02}", (s / 60.0).floor() as i64, (s % 60.0).floor() as i64);
    let mut out = vec![];
    let mut by_path: HashMap<String, Vec<&VideoRow>> = HashMap::new();
    let mut by_moves: HashMap<u64, Vec<&VideoRow>> = HashMap::new();
    let issue = |r: &VideoRow, kind: &str, detail: String| ScriptIssue { id: r.id, name: r.name.clone(), kind: kind.into(), detail };
    for r in rows.iter().filter(|r| !r.script_path.is_empty() && !r.auto) {
        let p = std::path::Path::new(&r.script_path);
        by_path.entry(r.script_path.to_lowercase()).or_default().push(r);
        if !p.exists() { out.push(issue(r, "missing", "The script file isn't there any more.".into())); continue; }
        let Ok(fs) = Funscript::load(&r.script_path) else { out.push(issue(r, "broken", "The script can't be read (damaged or not a funscript).".into())); continue; };
        let end = fs.duration_ms() / 1000.0;
        if r.duration > 5.0 {
            if end > r.duration + 5.0 {
                out.push(issue(r, "long", format!("The script runs to {} – the video is only {} long. Probably a script for another version of the video.", mmss(end), mmss(r.duration))));
            } else if end < r.duration * 0.4 && r.duration - end > 30.0 {
                out.push(issue(r, "short", format!("The script ends at {} – the video runs {}. Maybe only part of it is scripted, or it belongs to a shorter cut.", mmss(end), mmss(r.duration))));
            }
        }
        if fs.actions.len() >= 20 {
            let mut h = std::collections::hash_map::DefaultHasher::new();
            for (t, v) in &fs.actions { (*t as i64).hash(&mut h); (*v as i64).hash(&mut h); }
            by_moves.entry(h.finish()).or_default().push(r);
        }
    }
    for (_, list) in by_path.iter().filter(|(_, l)| l.len() > 1) {
        for r in list {
            let others: Vec<String> = list.iter().filter(|o| o.id != r.id).map(|o| o.name.clone()).take(3).collect();
            out.push(issue(r, "shared", format!("The same script file is used by {} videos – also by: {}.", list.len(), others.join(", "))));
        }
    }
    for (_, list) in by_moves.iter().filter(|(_, l)| l.len() > 1) {
        let paths: std::collections::HashSet<String> = list.iter().map(|r| r.script_path.to_lowercase()).collect();
        if paths.len() < 2 { continue; }   // (that's the same file – listed above)
        for r in list {
            let others: Vec<String> = list.iter().filter(|o| o.id != r.id).map(|o| o.name.clone()).take(3).collect();
            out.push(issue(r, "copy", format!("Exactly the same moves as the script of: {} – a copy under another name?", others.join(", "))));
        }
    }
    out.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.name.cmp(&b.name)));
    out
}

#[tauri::command]
async fn library_resync(app: AppHandle, st: State<'_, AppState>) -> R<library::ScanSummary> {
    let _ = app.emit("library-busy", true);
    // tell the window what is being read and how many videos were found – a few times a second
    let (app2, last) = (app.clone(), Mutex::new(None::<std::time::Instant>));
    let progress = move |what: &str, found: usize| {
        let mut l = last.lock();
        if l.map(|t| t.elapsed().as_millis() < 200).unwrap_or(false) { return; }
        *l = Some(std::time::Instant::now());
        let _ = app2.emit("library-progress", serde_json::json!({ "what": what, "found": found }));
    };
    let sum = library::scan(&st.settings, &st.db, &progress).await;
    allow_library_dirs(&app, &st);
    let _ = app.emit("library-busy", false);
    Ok(sum)
}

/// steamylib: measure intensity + strip for every script that is new or changed since it was measured.
/// Runs in the background after a sync; returns how many scripts were measured.
#[tauri::command]
async fn library_fill_stats(st: State<'_, AppState>) -> R<usize> {
    let db = st.db.clone();
    tauri::async_runtime::spawn_blocking(move || -> anyhow::Result<usize> {
        let known = db.stats_times()?;
        let mut seen = std::collections::HashSet::new();
        let mut n = 0;
        for r in db.list()? {
            if r.script_path.is_empty() || !seen.insert(r.script_path.clone()) { continue; }
            let mtime = std::fs::metadata(&r.script_path).ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64).unwrap_or(0);
            if mtime == 0 || known.get(&r.script_path) == Some(&mtime) { continue; }
            let (speed, strip) = match Funscript::load(&r.script_path) {
                Ok(f) => (f.average_speed(), f.strip(48, (r.duration * 1000.0).max(f.duration_ms()))),
                Err(_) => (0.0, String::new()),
            };
            db.set_stats(&r.script_path, mtime, speed, &strip)?;
            n += 1;
        }
        Ok(n)
    }).await.map_err(err)?.map_err(err)
}

#[tauri::command]
async fn set_tags(key: String, tags: Vec<String>, st: State<'_, AppState>) -> R<String> {
    st.db.set_tags(&key, &tags).map_err(err)
}

#[tauri::command]
async fn set_hidden(key: String, on: bool, st: State<'_, AppState>) -> R<()> {
    st.db.set_hidden(&key, on).map_err(err)
}

#[tauri::command]
fn library_orphans(st: State<AppState>) -> R<Vec<(String, String)>> {
    st.db.orphans().map_err(err)
}

#[derive(Serialize)]
struct FolderState {
    path: String,
    /// an Eagle library (recognised by itself)
    eagle: bool,
    exists: bool,
}

/// The library folders with what each one is – the settings list shows Eagle libraries a bit differently.
#[tauri::command]
fn library_folders(st: State<AppState>) -> Vec<FolderState> {
    st.settings.data.read().library.folders.iter().map(|f| {
        let p = std::path::Path::new(f);
        FolderState { path: f.clone(), eagle: library::is_eagle_library(p), exists: p.exists() }
    }).collect()
}

/// Eagle's folders (flat, with depth) for the "all videos" picker. Works with Eagle closed too.
#[tauri::command]
async fn eagle_folders(st: State<'_, AppState>) -> R<Vec<library::FolderEntry>> {
    let folders = st.settings.data.read().library.folders.clone();
    let lib = library::eagle_libraries(&folders).into_iter().next().ok_or("None of your folders is an Eagle library.")?;
    Ok(library::eagle_folders(std::path::Path::new(&lib)))
}

/// steamylib's folder tree: Eagle's own folders for every Eagle library among the folders
/// (normal folders are built from the video paths in the window).
#[derive(Serialize)]
struct EagleTree { path: String, folders: Vec<library::EagleFolder> }
#[tauri::command]
async fn library_eagle_trees(st: State<'_, AppState>) -> R<Vec<EagleTree>> {
    let folders = st.settings.data.read().library.folders.clone();
    Ok(library::eagle_libraries(&folders).into_iter()
        .map(|p| EagleTree { folders: library::folder_tree(std::path::Path::new(&p)), path: p })
        .collect())
}

#[tauri::command]
async fn eagle_status() -> Option<String> {
    library::eagle_running().await
}

#[tauri::command]
async fn save_thumb(id: i64, data: String, st: State<'_, AppState>) -> R<String> {
    use base64::Engine as _;
    let b64 = data.split(',').nth(1).unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?;
    let path = st.data_dir.join("thumbs").join(format!("{id}.jpg"));
    std::fs::write(&path, bytes).map_err(err)?;
    let p = path.to_string_lossy().into_owned();
    st.db.set_thumb(id, &p).map_err(err)?;
    Ok(p)
}

#[tauri::command]
async fn set_duration(id: i64, secs: f64, st: State<'_, AppState>) -> R<()> {
    let _ = st.db.set_duration(id, secs);
    Ok(())
}

#[tauri::command]
async fn pick_folder(title: Option<String>, app: AppHandle) -> Option<String> {
    let t = title.unwrap_or_else(|| "Choose a folder with videos and funscripts".into());
    app.dialog().file().set_title(&t).blocking_pick_folder().map(|p| p.to_string())
}

#[tauri::command]
fn allow_file(path: String, app: AppHandle) {
    let _ = app.asset_protocol_scope().allow_file(&path);
}

fn allow_library_dirs(app: &AppHandle, st: &AppState) {
    let s = st.settings.get();
    let scope = app.asset_protocol_scope();
    let _ = scope.allow_directory(st.data_dir.join("thumbs"), true);
    for lib in library::eagle_libraries(&s.library.folders) {
        let _ = scope.allow_directory(PathBuf::from(&lib).join("images"), true);
    }
    for f in s.library.folders.iter() {
        let _ = scope.allow_directory(f, true);
    }
}

// ------------------------------------------------------------------ player

#[derive(Serialize)]
struct Opened {
    info: library::VideoInfo,
    script: Option<ScriptInfo>,
    settings: VideoSettings,
    error: Option<String>,
    fav: bool,
    /// set for auto-generated scripts: the sliders they were made with
    auto: Option<autoscript::AutoParams>,
    /// the steamyscript version that is playing: "vibrate" | "stroke" | "any" ("" = not a steamyscript)
    auto_kind: String,
    /// every saved steamyscript version of this video
    auto_versions: Vec<String>,
    /// the video's own (human-made) funscript, if it has one – also while its steamyscript plays
    real_path: Option<String>,
    /// what plays when both exist: "steamy" or "" (the funscript)
    choice: String,
}
#[derive(Serialize)]
struct ScriptInfo {
    path: String,
    actions: usize,
    duration_ms: f64,
    points: Vec<(f64, f64)>,
}

fn load_script(path: &str, key: &str, st: &AppState) -> (Option<ScriptInfo>, VideoSettings, Option<String>) {
    let vs = effective_settings(st, key);
    match Funscript::load(path) {
        Ok(fs) => {
            let info = ScriptInfo { path: path.into(), actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone() };
            st.engine.player_load(fs, vs.clone());
            (Some(info), vs, None)
        }
        Err(e) => {
            st.engine.player_close();
            (None, vs, Some(format!("Couldn't read the funscript: {e}")))
        }
    }
}

/// The saved steamyscript versions of a video (from the library, or found next to the file).
fn auto_versions(st: &AppState, info: &library::VideoInfo) -> Vec<(String, String)> {
    // (a steamyscript whose Eagle item is in Eagle's trash doesn't count – restore it in Eagle to use it again)
    let known: Vec<(String, String)> = st.db.autos(&info.key).into_iter().filter(|(_, p)| !library::in_eagle_trash(std::path::Path::new(p))).collect();
    if !known.is_empty() {
        return known;
    }
    library::autos_for_file(std::path::Path::new(&info.video_path))
}

/// Is the video's script one of steamytoy's steamyscripts (and not a real funscript)?
fn is_auto_path(p: &str) -> bool {
    let path = std::path::Path::new(p);
    path.file_stem().and_then(|s| s.to_str()).map(|s| autoscript::parse_name(s).1.is_some()).unwrap_or(false)
        || autoscript::read_params(path).is_some()
}

#[tauri::command]
async fn open_video(id: Option<i64>, path: Option<String>, kind: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<Opened> {
    let mut info = match (id, path) {
        (Some(id), _) => {
            let row = st.db.get(id).map_err(err)?.ok_or("video not in the library anymore")?;
            library::resolve(&row.video_path, &st.db).await
        }
        (None, Some(p)) => library::resolve(&p, &st.db).await,
        _ => return Err("nothing to open".into()),
    };
    let _ = app.asset_protocol_scope().allow_file(&info.video_path);
    // steamyscripts come in two versions: play the one made for the toy. A video's own funscript wins –
    // unless you picked its steamyscript for this video (both can exist)
    let versions = auto_versions(&st, &info);
    let mut auto_kind = String::new();
    let real = info.script_path.as_deref().map(|p| !is_auto_path(p)).unwrap_or(false);
    let real_path = if real { info.script_path.clone() } else { None };
    let choice = if real && !versions.is_empty() { st.db.script_choice(&info.key) } else { String::new() };
    if !real || choice == "steamy" {
        if let Some((k, p)) = autoscript::pick_version(&versions, kind.as_deref().unwrap_or("vibrate")) {
            info.script_path = Some(p.clone());
            auto_kind = k.clone();
            let _ = app.asset_protocol_scope().allow_file(p);
        }
    }
    let (script, settings, error) = match &info.script_path {
        Some(sp) => load_script(sp, &info.key, &st),
        None => {
            st.engine.player_close();
            (None, effective_settings(&st, &info.key), None)
        }
    };
    if let Some(id) = info.id {
        let _ = st.db.mark_played(id);
    }
    let fav = st.db.is_fav(&info.key);
    let auto = info.script_path.as_ref().and_then(|p| autoscript::read_params(std::path::Path::new(p)));
    if auto.is_some() && auto_kind.is_empty() {
        auto_kind = "any".into();
    }
    let auto_versions = versions.into_iter().map(|v| v.0).collect();
    Ok(Opened { info, script, settings, error, fav, auto, auto_kind, auto_versions, real_path, choice })
}

/// A video with its own funscript AND a steamyscript: play the other one (and remember it for this video).
/// choice "steamy" = the steamyscript version for the toy, "" = the funscript.
#[tauri::command]
async fn script_choose(key: String, video_path: String, real_path: String, choice: String, kind: String, app: AppHandle,
                       st: State<'_, AppState>) -> R<AutoSwitched> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    let (path, auto_kind) = if choice == "steamy" {
        let (k, p) = autoscript::pick_version(&versions, &kind).cloned().ok_or("this video has no steamyscript yet")?;
        (p, k)
    } else {
        (real_path, String::new())
    };
    st.db.set_script_choice(&key, if choice == "steamy" { "steamy" } else { "" }).map_err(err)?;
    let fs = Funscript::load(&path).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    let script = ScriptInfo { path: path.clone(), actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone() };
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs);
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key));
    }
    let auto = if choice == "steamy" { autoscript::read_params(std::path::Path::new(&path)) } else { None };
    Ok(AutoSwitched { script, auto, auto_kind, auto_versions: versions.into_iter().map(|v| v.0).collect() })
}

#[derive(Serialize)]
struct Filled {
    script: ScriptInfo,
    /// the filled parts (start s, end s)
    gaps: Vec<(f64, f64)>,
}

/// Keep the sound curves of a video (read by the window) without making a script – for filling a funscript's
/// silent parts. They're also kept on disk like for a steamyscript.
#[tauri::command]
async fn autogen_keep(key: String, env: autoscript::Envelope, video_path: String, st: State<'_, AppState>) -> R<()> {
    let e = env.clone();
    tauri::async_runtime::spawn_blocking(move || autoscript::save_cache(std::path::Path::new(&video_path), &e));
    *st.autogen.lock() = Some((key, env));
    Ok(())
}

/// Fill the long silent parts of the video's own funscript from the music (the steamyscript engine, softer) and
/// play that. Err "need-audio": the video's sound has to be read first.
#[tauri::command]
async fn fill_gaps(key: String, video_path: String, real_path: String, params: autoscript::AutoParams, gap_secs: f64,
                   st: State<'_, AppState>) -> R<Filled> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let real = Funscript::load(&real_path).map_err(err)?;
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    let stroke = params.toy == "stroke";
    let actions = real.actions.clone();
    let (merged, gaps) = tauri::async_runtime::spawn_blocking(move || {
        let (made, _, _) = autoscript::generate_with_note(&env, &params);
        autoscript::fill_gaps(&actions, &made, gap_secs.max(3.0) * 1000.0, env.full.len() as f64 * 10.0, stroke)
    }).await.map_err(err)?;
    let fs = Funscript::from_actions(merged);
    let script = ScriptInfo { path: real_path, actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone() };
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs);
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key));
    }
    Ok(Filled { script, gaps })
}

/// Close call: the toy calms down for `hold` s, then comes back in over `ramp` s (again while calm: back now).
/// Returns the seconds until it's back to full.
#[tauri::command]
fn player_calm(hold: f64, ramp: f64, st: State<'_, AppState>) -> f64 {
    st.engine.player_calm(hold, ramp)
}

/// Remember what plays for a video with both kinds of script (after making its steamyscript, that one).
#[tauri::command]
async fn script_choice_set(key: String, choice: String, st: State<'_, AppState>) -> R<()> {
    st.db.set_script_choice(&key, if choice == "steamy" { "steamy" } else { "" }).map_err(err)
}

#[derive(Serialize)]
struct AutoSwitched {
    script: ScriptInfo,
    auto: Option<autoscript::AutoParams>,
    auto_kind: String,
    auto_versions: Vec<String>,
}

/// The toy changed (vibrator ↔ stroker) while a steamyscript plays: switch to the version made for it.
/// None = there's no better version (keep playing what plays).
#[tauri::command]
async fn auto_switch(key: String, video_path: String, kind: String, current: String, app: AppHandle, st: State<'_, AppState>) -> R<Option<AutoSwitched>> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    let Some((k, p)) = autoscript::pick_version(&versions, &kind).cloned() else { return Ok(None) };
    if p.eq_ignore_ascii_case(&current) {
        return Ok(None);
    }
    let fs = Funscript::load(&p).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&p);
    let script = ScriptInfo { path: p.clone(), actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone() };
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs);
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key));
    }
    let auto = autoscript::read_params(std::path::Path::new(&p));
    Ok(Some(AutoSwitched { script, auto, auto_kind: k, auto_versions: versions.into_iter().map(|v| v.0).collect() }))
}

#[tauri::command]
async fn attach_script(path: String, key: String, st: State<'_, AppState>) -> R<Opened> {
    let (script, settings, error) = load_script(&path, &key, &st);
    Ok(Opened { info: library::VideoInfo { key, script_path: Some(path), script_source: "dropped".into(), ..Default::default() }, script, settings, error, fav: false, auto: None, auto_kind: String::new(), auto_versions: vec![], real_path: None, choice: String::new() })
}

// ------------------------------------------------------------------ steamyscript

#[derive(Serialize)]
struct AutoResult {
    silent: bool,
    actions: usize,
    duration_ms: f64,
    points: Vec<(f64, f64)>,
    /// e.g. "130 BPM · drops at 0:30 and 1:44" ("On the beat"), or why it fell back
    note: String,
    /// the song's parts and tempo ("On the beat")
    map: Option<autoscript::SongMap>,
}

fn apply_auto(st: &AppState, key: &str, (points, note, map): (Vec<(f64, f64)>, String, Option<autoscript::SongMap>)) -> AutoResult {
    let n = points.len();
    if n < 2 {
        return AutoResult { silent: false, actions: 0, duration_ms: 0.0, points, note, map };
    }
    let fs = Funscript::from_actions(points.clone());
    let dur = fs.duration_ms();
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs);
    } else {
        st.engine.player_load(fs, effective_settings(st, key));
    }
    AutoResult { silent: false, actions: n, duration_ms: dur, points, note, map }
}

/// The video's sound → its curves, read here piece by piece (a big video never goes to the window in one piece).
/// Progress as "sound-progress" (0 … 1). Err "unsupported: …" → the window reads it its own way.
#[tauri::command]
async fn read_sound(path: String, app: tauri::AppHandle) -> R<autoscript::Envelope> {
    tauri::async_runtime::spawn_blocking(move || decode::envelope(&path, |p| { let _ = app.emit("sound-progress", p); }))
        .await.map_err(err)?
}

/// The audio's curves (read here or by the window): keep them, build the script, play with it (not saved yet).
#[tauri::command]
async fn autogen_build(key: String, env: autoscript::Envelope, params: autoscript::AutoParams, video_path: Option<String>,
                       st: State<'_, AppState>) -> R<AutoResult> {
    let silent = autoscript::is_silent(&env);
    let points = if silent { (vec![], String::new(), None) } else { autoscript::generate_with_note(&env, &params) };
    // keep the analysis, so this video never has to be read again for tuning
    if let (false, Some(vp)) = (silent, video_path) {
        let e = env.clone();
        tauri::async_runtime::spawn_blocking(move || autoscript::save_cache(std::path::Path::new(&vp), &e));
    }
    *st.autogen.lock() = Some((key.clone(), env));
    if silent {
        return Ok(AutoResult { silent: true, actions: 0, duration_ms: 0.0, points: vec![], note: String::new(), map: None });
    }
    Ok(apply_auto(&st, &key, points))
}

/// The kept sound analysis of a video (read before) – loaded for tuning. Returns the spectrum, or None if
/// the video has to be read (first time, or the file changed).
#[tauri::command]
async fn autogen_cached(key: String, video_path: String, st: State<'_, AppState>) -> R<Option<Vec<f64>>> {
    let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&video_path)))
        .await.map_err(err)?;
    Ok(env.map(|e| {
        let db = autoscript::band_db(&e);
        *st.autogen.lock() = Some((key, e));
        db
    }))
}

#[derive(Serialize)]
struct AutoMapResult {
    note: String,
    map: Option<autoscript::SongMap>,
}

/// What "On the beat" understands about a video's music (the song map in the window) – for a steamyscript
/// saved earlier, from its kept sound analysis. Never changes the script that plays. None: the sound
/// wasn't kept (it shows after the first change).
#[tauri::command]
async fn autogen_map(key: String, video_path: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<Option<AutoMapResult>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Ok(None),
        }
    }
    let g = st.autogen.lock().clone();
    let Some((k, env)) = g else { return Ok(None) };
    if k != key {
        return Ok(None);
    }
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (_, note, map) = autoscript::generate_with_note(&env, &params);
        AutoMapResult { note, map }
    }).await.map_err(err)?;
    Ok(Some(r))
}

/// A slider moved: rebuild from the kept audio curves (instant). Err = the audio has to be read first.
#[tauri::command]
async fn autogen_tune(key: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<AutoResult> {
    let points = {
        let g = st.autogen.lock();
        match g.as_ref() {
            Some((k, env)) if *k == key => autoscript::generate_with_note(env, &params),
            _ => return Err("need-audio".into()),
        }
    };
    Ok(apply_auto(&st, &key, points))
}

#[derive(Serialize)]
struct AutoSaved {
    path: String,
    place: String,
}

/// Save the steamyscript (first time: next to the video / into Eagle; later: overwrite it).
#[tauri::command]
async fn autogen_save(key: String, video_path: String, name: String, mut params: autoscript::AutoParams,
                      existing: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<AutoSaved> {
    let points = {
        let g = st.autogen.lock();
        match g.as_ref() {
            Some((k, env)) if *k == key => autoscript::generate(env, &params),
            _ => return Err("need-audio".into()),
        }
    };
    if points.len() < 2 {
        return Err("No beats found – nothing to save.".into());
    }
    let auto_folder = st.settings.data.read().library.eagle_auto_folder.clone();
    params.engine_gen = autoscript::BEAT_GEN;   // which engine made it
    // the video's older steamyscripts of this kind (a new one made for it) – they go once the new one is saved
    let kind = if params.toy == "stroke" { "stroke" } else { "vibrate" };
    let older: Vec<String> = st.db.autos(&key).into_iter().filter(|(k, _)| k == kind).map(|(_, p)| p).collect();
    let (path, place) = library::save_auto(&video_path, &name, &points, &params, existing, &st.db, &auto_folder).await.map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    // only older versions, never the one just saved – to Eagle's trash / steamytoy's "deleted steamyscripts", never for good
    for old in older.iter().filter(|o| !o.eq_ignore_ascii_case(&path)) {
        match library::delete_auto(std::path::Path::new(old), &store::data_dir().join("deleted steamyscripts")).await {
            Ok(w) => log::info!("[auto] older steamyscript removed ({w}): {old}"),
            Err(e) => log::warn!("[auto] couldn't remove an older steamyscript {old}: {e}"),
        }
    }
    Ok(AutoSaved { path, place })
}

/// The steamyscript engine's version (a script made with a lower one is from an older steamytoy).
#[tauri::command]
fn autogen_gen() -> u32 { autoscript::BEAT_GEN
}

// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)

/// Delete a video's steamyscript (the one at `path`) – to Eagle's trash or steamytoy's "deleted steamyscripts"
/// folder, never for good – and forget it in the library. Returns "eagle" or where it went.
#[tauri::command]
async fn autogen_delete(key: String, path: String, st: State<'_, AppState>) -> R<String> {
    let p = std::path::PathBuf::from(&path);
    let known = st.db.autos(&key);
    if !known.iter().any(|(_, x)| x.eq_ignore_ascii_case(&path)) && !library::is_auto_script(&p) { return Err("That isn't this video's steamyscript.".into()); }
    let where_ = library::delete_auto(&p, &store::data_dir().join("deleted steamyscripts")).await?;
    let rest: Vec<(String, String)> = known.into_iter().filter(|(_, x)| !x.eq_ignore_ascii_case(&path)).collect();
    st.db.set_autos(&key, &rest).map_err(err)?;
    Ok(where_)
}

/// Before a hand-made steamyscript is rebuilt from the music: a copy in steamytoy's folder (hand-made-backups), so
/// it's never lost. Returns where.
#[tauri::command]
async fn hand_backup(path: String) -> R<String> {
    let p = std::path::Path::new(&path);
    if !p.exists() || !p.extension().map(|e| e.eq_ignore_ascii_case("funscript")).unwrap_or(false) { return Err("no such steamyscript".into()); }
    let dir = store::data_dir().join("hand-made-backups");
    std::fs::create_dir_all(&dir).map_err(err)?;
    let to = dir.join(format!("{} – {}", chrono_stamp(), p.file_name().and_then(|s| s.to_str()).unwrap_or("steamyscript.funscript")));
    std::fs::copy(p, &to).map_err(err)?;
    Ok(to.to_string_lossy().into_owned())
}

/// Undo after a rebuild: the hand-made points (kept since the video was opened) go back into the steamyscript, with
/// its settings and the hand-made marker – only into a steamyscript (name and content checked).
#[tauri::command]
async fn hand_restore(path: String, points: Vec<(f64, f64)>, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<()> {
    let p = std::path::Path::new(&path);
    let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !p.exists() || !library::is_auto_script(p) || !autoscript::base_name(stem).1 { let _ = &name; return Err("That isn't a steamyscript.".into()); }
    let a = edit_clean(points)?;
    if a.len() < 2 { return Err("Nothing to put back.".into()); }
    let title = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
    autoscript::write_funscript(p, &title, &a, &params).map_err(err)?;
    if st.engine.player_loaded() { st.engine.player_set_script(Funscript::from_actions(a)); }
    Ok(())
}

// ------------------------------------------------------------------ steamyedit (0.19.0)

#[derive(Serialize)]
struct EditGrid {
    /// beat times (ms)
    beats: Vec<f64>,
    /// (kind, start s, end s)
    sections: Vec<(String, f64, f64)>,
}

/// The editor's beat grid and song parts, from the video's sound. Err "need-audio": the sound has to be read first.
#[tauri::command]
async fn edit_grid(key: String, video_path: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<Option<EditGrid>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    let r = tauri::async_runtime::spawn_blocking(move || rhythm::beat_grid(&env, &params)).await.map_err(err)?;
    Ok(r.map(|(beats, sections)| EditGrid { beats, sections }))
}

/// steamyedit's Auto-script: a steamyscript with these settings, made from the kept sound analysis – only returned
/// (the editor cuts out the picked part); nothing plays and nothing is saved. Err "need-audio" = read the sound first.
#[tauri::command]
async fn edit_auto(key: String, video_path: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<Vec<(f64, f64)>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    tauri::async_runtime::spawn_blocking(move || autoscript::generate_with_note(&env, &params).0).await.map_err(err)
}

/// Points from the editor: sorted, one per moment, positions 0..100, a sane amount.
fn edit_clean(actions: Vec<(f64, f64)>) -> R<Vec<(f64, f64)>> {
    if actions.len() > 400_000 { return Err("That script is too long.".into()); }
    let mut a: Vec<(f64, f64)> = actions.into_iter().filter(|(t, p)| t.is_finite() && p.is_finite() && *t >= 0.0)
        .map(|(t, p)| (t.round(), p.clamp(0.0, 100.0).round())).collect();
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    a.dedup_by(|x, y| x.0 == y.0);
    Ok(a)
}

/// steamyedit records live: the toy follows the mouse (0..100) right away.
#[tauri::command]
async fn edit_live(pos: f64, st: State<'_, AppState>) -> R<()> {
    if pos.is_finite() { st.engine.live(pos); }
    Ok(())
}

/// While editing: the toy plays the edited script (nothing is saved).
#[tauri::command]
async fn edit_preview(actions: Vec<(f64, f64)>, st: State<'_, AppState>) -> R<()> {
    let a = edit_clean(actions)?;
    if a.len() >= 2 && st.engine.player_loaded() {
        st.engine.player_set_script(Funscript::from_actions(a));
    }
    Ok(())
}

/// A funscript file with these points: the original file's other fields stay (title, metadata …), positions are
/// written as they are now (an "inverted" file was turned around when it was read – it isn't any more).
fn write_edited(path: &std::path::Path, actions: &[(f64, f64)], base: Option<serde_json::Value>) -> anyhow::Result<()> {
    let mut json = base.filter(|v| v.is_object()).unwrap_or_else(|| serde_json::json!({ "version": "1.0", "range": 100 }));
    let acts: Vec<serde_json::Value> = actions.iter().map(|(t, p)| serde_json::json!({ "at": *t as i64, "pos": *p as i64 })).collect();
    json["actions"] = serde_json::Value::Array(acts);
    json["inverted"] = serde_json::Value::Bool(false);
    if !json["metadata"].is_object() { json["metadata"] = serde_json::json!({}); }
    json["metadata"]["steamyedit"] = serde_json::Value::Bool(true);
    let tmp = path.with_extension("funscript.tmp");
    std::fs::write(&tmp, serde_json::to_string(&json)?)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[derive(Serialize)]
struct EditSaved {
    path: String,
    /// where the copy of the old file went (None = there was no old file)
    backup: Option<String>,
}

/// Save over the video's own funscript – only that one (never a steamyscript, never another file). A copy of the old
/// file goes to steamytoy's own folder first (%APPDATA%\steamytoy\edit-backups).
#[tauri::command]
async fn edit_save(video_path: String, path: String, actions: Vec<(f64, f64)>, st: State<'_, AppState>) -> R<EditSaved> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let p = std::path::PathBuf::from(&path);
    let is_fun = p.extension().map(|e| e.eq_ignore_ascii_case("funscript")).unwrap_or(false);
    if !is_fun || !p.exists() { return Err("That isn't a funscript steamyedit can save over.".into()); }
    if autoscript::read_params(&p).is_some() { return Err("That's a steamyscript – use “Save as…” for an edited copy.".into()); }
    // only the funscript that belongs to this video
    let row = st.db.find_by_video_path(&video_path).ok().flatten();
    let vp = std::path::Path::new(&video_path);
    let same_name = p.parent() == vp.parent() && p.file_stem() == vp.file_stem();
    let known = row.map(|r| std::path::Path::new(&r.script_path) == p.as_path()).unwrap_or(false);
    if !(known || same_name) { return Err("That funscript doesn't belong to this video.".into()); }
    // the copy of the old file
    let dir = store::data_dir().join("edit-backups");
    std::fs::create_dir_all(&dir).map_err(err)?;
    let stamp = chrono_stamp();
    let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("script.funscript");
    let backup = dir.join(format!("{} – {}", stamp, fname));
    std::fs::copy(&p, &backup).map_err(err)?;
    let base = std::fs::read_to_string(&p).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());
    write_edited(&p, &a, base).map_err(err)?;
    if st.engine.player_loaded() { st.engine.player_set_script(Funscript::from_actions(a)); }
    Ok(EditSaved { path, backup: Some(backup.to_string_lossy().into_owned()) })
}

/// Save as a new file, wherever you pick (starts in the video's folder with the video's name).
#[tauri::command]
async fn edit_save_as(video_path: String, name: Option<String>, actions: Vec<(f64, f64)>, app: AppHandle, st: State<'_, AppState>) -> R<Option<String>> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let vp = std::path::Path::new(&video_path);
    // the video's name as steamylib shows it (an Eagle file or a download can have a cryptic file name on disk)
    let stem = name.map(|n| edit_file_name(&n)).filter(|n| !n.is_empty())
        .unwrap_or_else(|| vp.file_stem().and_then(|s| s.to_str()).unwrap_or("script").to_string());
    let name = format!("{stem}.funscript");
    // a video in an Eagle library: the script goes into Eagle (your funscript folder) – no file dialog
    if library::is_eagle_video(&video_path) {
        let dir = store::data_dir().join("edit-tmp");
        std::fs::create_dir_all(&dir).map_err(err)?;
        let tmp = dir.join(&name);
        write_edited(&tmp, &a, None).map_err(err)?;
        let setting = st.settings.data.read().library.eagle_script_folder.clone();
        match library::save_edit_eagle(&video_path, &tmp, &setting, &st.db).await {
            Ok(Some((path, folder))) => {
                let p = std::path::PathBuf::from(&path);
                let _ = app.asset_protocol_scope().allow_file(&p);
                st.edit_paths.lock().insert(p);
                return Ok(Some(format!("eagle|{folder}|{path}")));
            }
            Ok(None) => {}
            Err(e) => { let _ = std::fs::remove_file(&tmp); return Err(e.to_string()); }
        }
    }
    let mut dlg = app.dialog().file().add_filter("funscript", &["funscript"]).set_file_name(&name);
    // your folder for new scripts (Settings → Library, or the steamyedit start), else next to the video
    let mine = st.settings.data.read().library.edit_save_dir.clone();
    let mine = std::path::PathBuf::from(mine);
    if !mine.as_os_str().is_empty() && mine.is_dir() { dlg = dlg.set_directory(&mine); }
    else if let Some(dir) = vp.parent().filter(|d| d.exists()) { dlg = dlg.set_directory(dir); }
    let Some(path) = dlg.blocking_save_file() else { return Ok(None) };
    let path = path.into_path().map_err(err)?;
    // a file that's already there gets its copy first, like Save
    if path.exists() {
        let dir = store::data_dir().join("edit-backups");
        std::fs::create_dir_all(&dir).map_err(err)?;
        let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("script.funscript");
        std::fs::copy(&path, dir.join(format!("{} – {}", chrono_stamp(), fname))).map_err(err)?;
    }
    write_edited(&path, &a, None).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    st.edit_paths.lock().insert(path.clone());
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// A name that works as a Windows file name: no \ / : * ? " < > |, no control characters, no dots or spaces at the end.
fn edit_file_name(n: &str) -> String {
    let s: String = n.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    s.trim_end_matches(['.', ' ']).chars().take(150).collect()
}

/// Save again to the file picked with "Save as…" (only those – any other path is refused).
#[tauri::command]
async fn edit_save_to(path: String, actions: Vec<(f64, f64)>, st: State<'_, AppState>) -> R<()> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let p = PathBuf::from(&path);
    if !st.edit_paths.lock().contains(&p) { return Err("Pick the place with “Save as…” first.".into()); }
    let base = std::fs::read_to_string(&p).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());
    write_edited(&p, &a, base).map_err(err)?;
    Ok(())
}

/// "2026-11-29 21-05-33" (local time is not needed – seconds since 1970 in a sortable form are enough)
fn chrono_stamp() -> String {
    let s = store::now_secs();
    let days = s.div_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    let r = s.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02} {:02}-{:02}-{:02} UTC", r / 3600, r % 3600 / 60, r % 60)
}
#[cfg(test)]
mod check_tests {
    #[test]
    fn the_script_check_finds_long_short_missing_and_copies() {
        let dir = std::env::temp_dir().join(format!("steamytoy-check-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let fs = |name: &str, end: i64| {
            let acts: Vec<String> = (0..=40).map(|k| format!("{{\"at\":{},\"pos\":{}}}", end * k / 40, if k % 2 == 0 { 10 } else { 90 })).collect();
            let p = dir.join(name);
            std::fs::write(&p, format!("{{\"actions\":[{}]}}", acts.join(","))).unwrap();
            p.to_string_lossy().into_owned()
        };
        let row = |id: i64, script: String, dur: f64| crate::store::VideoRow { id, name: format!("v{id}"), script_path: script, duration: dur, ..Default::default() };
        let rows = vec![
            row(1, fs("a.funscript", 200_000), 120.0),            // runs 3:20 – video 2:00
            row(2, fs("b.funscript", 30_000), 300.0),             // ends at 0:30 – video 5:00
            row(3, dir.join("gone.funscript").to_string_lossy().into_owned(), 60.0),
            row(4, fs("c.funscript", 60_000), 60.0),
            row(5, fs("c copy.funscript", 60_000), 60.0),         // the same moves as 4
            row(6, fs("ok.funscript", 59_000), 60.0),
        ];
        let issues = super::check_scripts(&rows);
        let kind = |id: i64| issues.iter().filter(|i| i.id == id).map(|i| i.kind.clone()).collect::<Vec<_>>();
        assert_eq!(kind(1), vec!["long"]);
        assert_eq!(kind(2), vec!["short"]);
        assert_eq!(kind(3), vec!["missing"]);
        assert!(kind(4).contains(&"copy".to_string()) && kind(5).contains(&"copy".to_string()));
        assert!(kind(6).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod edit_tests {
    #[test]
    fn edited_points_are_cleaned_and_dates_are_right() {
        let a = super::edit_clean(vec![(500.4, 120.0), (100.0, -5.0), (100.0, 50.0), (f64::NAN, 3.0)]).unwrap();
        assert_eq!(a, vec![(100.0, 0.0), (500.0, 100.0)]);
        assert_eq!(super::civil_from_days(0), (1970, 1, 1));
        assert_eq!(super::civil_from_days(20_786), (2026, 11, 29));
    }
}

#[tauri::command]
async fn calib_start(bpm: u32, st: State<'_, AppState>) -> R<()> {
    st.engine.calib_start(bpm);
    Ok(())
}
#[tauri::command]
async fn calib_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.calib_stop();
    Ok(())
}
#[tauri::command]
async fn set_fav(key: String, on: bool, st: State<'_, AppState>) -> R<()> {
    st.db.set_fav(&key, on).map_err(err)
}

#[tauri::command]
async fn player_sync(playing: bool, ms: f64, rate: f64, loop_ms: Option<f64>, st: State<'_, AppState>) -> R<()> {
    st.engine.player_sync(playing, ms, rate, loop_ms.unwrap_or(0.0));
    Ok(())
}

/// What a video plays with: the active toy's fine-tune (same for every video) plus this
/// video's own timing correction.
fn effective_settings(st: &AppState, key: &str) -> VideoSettings {
    let mut vs = st.toys.active_settings().fine;
    vs.offset_ms = st.db.video_settings(key, 0).offset_ms;
    vs
}

#[tauri::command]
async fn player_params(key: String, params: VideoSettings, st: State<'_, AppState>) -> R<()> {
    let _ = st.db.set_video_settings(&key, &params);
    st.engine.player_params(params);
    Ok(())
}

#[tauri::command]
async fn player_close(id: Option<i64>, pos: Option<f64>, st: State<'_, AppState>) -> R<()> {
    if let (Some(id), Some(pos)) = (id, pos) {
        let _ = st.db.set_last_pos(id, pos);
    }
    st.engine.player_close();
    Ok(())
}

// ------------------------------------------------------------------ backup

#[tauri::command]
async fn export_settings(include_video: bool, app: AppHandle, st: State<'_, AppState>) -> R<Option<String>> {
    let date = chrono_date();
    let Some(path) = app
        .dialog()
        .file()
        .add_filter("steamytoy settings", &["json"])
        .set_file_name(format!("steamytoy-settings-{date}.json"))
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = path.into_path().map_err(err)?;
    store::export_to(&path, &st.settings.get(), &st.db, include_video).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Share a style: save it as one small .steamystyle file. None = the save dialog was cancelled.
#[tauri::command]
async fn style_export(style: autoscript::Style, app: AppHandle) -> R<Option<String>> {
    let style = style.cleaned();
    let Some(path) = app.dialog().file().add_filter("steamytoy style", &["steamystyle"]).set_file_name(style.file_name()).blocking_save_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(err)?;
    style.write_file(&path).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Read a shared style (dropped onto the window, or picked here when no path is given) – checked and in range.
#[tauri::command]
async fn style_import(path: Option<String>, app: AppHandle) -> R<Option<autoscript::Style>> {
    let path = match path {
        Some(p) => std::path::PathBuf::from(p),
        None => match app.dialog().file().add_filter("steamytoy style", &["steamystyle"]).blocking_pick_file() {
            Some(p) => p.into_path().map_err(err)?,
            None => return Ok(None),
        },
    };
    autoscript::Style::read_file(&path).map(Some).map_err(err)
}

#[tauri::command]
async fn import_settings(app: AppHandle, st: State<'_, AppState>) -> R<Option<Settings>> {
    let Some(path) = app.dialog().file().add_filter("steamytoy settings", &["json"]).blocking_pick_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(err)?;
    store::import_from(&path, &st.settings, &st.db).map_err(err)?;
    st.engine.refresh_pattern();
    Ok(Some(st.settings.get()))
}

fn chrono_date() -> String {
    // YYYY-MM-DD from the system clock, no extra crate
    let days = store::now_secs() / 86_400;
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

// ------------------------------------------------------------------ window

#[tauri::command]
fn win_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}
#[tauri::command]
fn win_toggle_max(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_maximized().unwrap_or(false) { let _ = w.unmaximize(); } else { let _ = w.maximize(); }
    }
}
#[tauri::command]
fn win_close(app: AppHandle) {
    app.exit(0);
}
#[tauri::command]
fn win_fullscreen(on: bool, app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_fullscreen(on);
    }
}
#[tauri::command]
fn win_drag(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.start_dragging();
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn remember_window(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let st = app.state::<AppState>();
    let maximized = w.is_maximized().unwrap_or(false);
    let mut ws = st.window.lock().clone().unwrap_or_default();
    ws.maximized = maximized;
    if !maximized && !w.is_minimized().unwrap_or(false) {
        if let (Ok(pos), Ok(size)) = (w.outer_position(), w.inner_size()) {
            ws.x = pos.x;
            ws.y = pos.y;
            ws.w = size.width;
            ws.h = size.height;
        }
    }
    *st.window.lock() = Some(ws);
}

// ------------------------------------------------------------------ run

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// A second start of ANOTHER steamytoy file (a newer build from the release folder, a portable next to an installed
/// one): its path, when it's a different .exe than the one running. The same file again just shows the window.
fn other_build(args: &[String], cwd: &str) -> Option<std::path::PathBuf> {
    let first = args.first()?;
    let mut p = std::path::PathBuf::from(first);
    if p.is_relative() { p = std::path::Path::new(cwd).join(p); }
    if !p.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false) { return None; }
    let other = std::fs::canonicalize(&p).ok()?;
    let me = std::fs::canonicalize(std::env::current_exe().ok()?).ok()?;
    (other.to_string_lossy().to_lowercase() != me.to_string_lossy().to_lowercase()).then_some(other)
}

/// Started with `--replace=<pid>` (handed over by the steamytoy that ran before): wait until that one has stopped the
/// toy, let go of Bluetooth and quit (at most 15 s) – only then start, so the single-instance check lets this one in.
fn wait_for_handover() {
    let Some(pid) = std::env::args().find_map(|a| a.strip_prefix("--replace=").and_then(|v| v.parse::<u32>().ok())) else { return };
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
        let h = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if !h.is_null() { WaitForSingleObject(h, 15_000); CloseHandle(h); }
    }
    #[cfg(not(windows))]
    std::thread::sleep(std::time::Duration::from_millis(3000));
    std::thread::sleep(std::time::Duration::from_millis(300));
}

pub fn run() {
    wait_for_handover();
    tauri::Builder::default()
        // Only one steamytoy at a time: a second start just shows the running window
        // (two copies scanning Bluetooth at once is asking for trouble).
        // "steamytoy.exe --quit" (the installer, before an update): the running copy quits cleanly –
        // stops the toy and lets go of it, so it's found again right away after the update.
        // ANOTHER steamytoy file started (e.g. a newer build): this one hands over – it starts that file, then quits
        // cleanly (toy stopped, Bluetooth let go); the new one waits for that (`--replace`) before it opens.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if args.iter().any(|a| a == "--quit") {
                log::info!("[update] asked to quit (installer) – closing cleanly");
                app.exit(0);
            } else if let Some(newer) = other_build(&args, &cwd) {
                log::info!("[start] another steamytoy was started ({}) – handing over to it", newer.display());
                match std::process::Command::new(&newer).arg(format!("--replace={}", std::process::id())).spawn() {
                    Ok(_) => app.exit(0),
                    Err(e) => { log::warn!("[start] couldn't start {}: {e}", newer.display()); show_main(app); }
                }
            } else {
                show_main(app);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir { file_name: None }),
                    // the Connect tab shows "Bluetooth sees …" and Buttplug's warnings from these
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Webview),
                ])
                // enough history to see what happened before a problem (the default kept only 40 KB and deleted
                // the rest – with many Bluetooth devices nearby that's a few minutes)
                .max_file_size(2_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .level(log::LevelFilter::Info)
                // Keep Buttplug's "Device … found" (Bluetooth diagnostics) but not its chatter
                .level_for("buttplug_server", log::LevelFilter::Warn)
                .level_for("buttplug_server::device::server_device_manager_event_loop", log::LevelFilter::Info)
                .level_for("buttplug_server_hwmgr_btleplug", log::LevelFilter::Warn)
                .level_for("buttplug_client", log::LevelFilter::Warn)
                .level_for("buttplug_client_in_process", log::LevelFilter::Warn)
                .build(),
        )
        .setup(|app| {
            // "--quit" with no steamytoy running (it closed just before): nothing to do – don't open a window
            if std::env::args().any(|a| a == "--quit") {
                std::process::exit(0);
            }
            let data_dir = store::data_dir();
            let settings = Arc::new(SettingsStore::load(&data_dir));
            let db = Arc::new(Db::open(&data_dir)?);
            let toys = ToyManager::new(app.handle().clone(), settings.clone());
            let engine = Engine::new(app.handle().clone(), toys.clone(), settings.clone());
            app.manage(AppState { settings: settings.clone(), db, toys: toys.clone(), engine: engine.clone(), window: Mutex::new(None), data_dir, autogen: Mutex::new(None), edit_paths: Mutex::new(Default::default()) });

            // The window is drawn by Microsoft Edge (WebView2): switch off its browser features – they don't belong
            // in an app (the dropdown of things typed before, right-click menu, Ctrl+F / Ctrl+P / F5 / F12, zoom …)
            #[cfg(windows)]
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.with_webview(|wv| unsafe {
                    use webview2_com::Microsoft::Web::WebView2::Win32::*;
                    use windows::core::Interface;
                    let Ok(core) = wv.controller().CoreWebView2() else { return };
                    let Ok(s) = core.Settings() else { return };
                    let _ = s.SetAreDefaultContextMenusEnabled(false);
                    let _ = s.SetIsStatusBarEnabled(false);
                    let _ = s.SetIsZoomControlEnabled(false);
                    #[cfg(not(debug_assertions))]
                    let _ = s.SetAreDevToolsEnabled(false);
                    if let Ok(s3) = s.cast::<ICoreWebView2Settings3>() { let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false); }
                    if let Ok(s4) = s.cast::<ICoreWebView2Settings4>() {
                        let _ = s4.SetIsGeneralAutofillEnabled(false);
                        let _ = s4.SetIsPasswordAutosaveEnabled(false);
                    }
                    if let Ok(s5) = s.cast::<ICoreWebView2Settings5>() { let _ = s5.SetIsPinchZoomEnabled(false); }
                    if let Ok(s6) = s.cast::<ICoreWebView2Settings6>() { let _ = s6.SetIsSwipeNavigationEnabled(false); }
                });
            }

            // Window: restore size / position / maximized
            if let Some(w) = app.get_webview_window("main") {
                let ws = settings.data.read().window.clone();
                if ws.w >= 1024 && ws.h >= 680 {
                    let _ = w.set_size(tauri::PhysicalSize::new(ws.w, ws.h));
                    let _ = w.set_position(tauri::PhysicalPosition::new(ws.x, ws.y));
                }
                if ws.maximized {
                    let _ = w.maximize();
                }
                let _ = w.show();
            }

            allow_library_dirs(app.handle(), &app.state::<AppState>());

            // When the toy disappears, nothing keeps running.
            let e2 = engine.clone();
            app.listen("toy-lost", move |_| e2.on_toy_lost());

            engine.start();
            update::start(app.handle().clone(), settings.clone(), app.package_info().version.to_string());
            let t2 = toys.clone();
            tauri::async_runtime::spawn(async move { t2.start().await });

            // Global triggers (keyboard + mouse, also while minimised)
            let e3 = engine.clone();
            let handle = app.handle().clone();
            input::start(move |(combo, main, down)| {
                if input::CAPTURE.load(std::sync::atomic::Ordering::SeqCst) {
                    if down {
                        input::capture(false);
                        let _ = handle.emit("key-captured", combo);
                    }
                    return;
                }
                e3.on_key(&combo, &main, down);
            });

            // Tray
            let show = MenuItem::with_id(app, "show", "Show steamytoy", true, None::<&str>)?;
            let stop = MenuItem::with_id(app, "stop", "Stop the toy", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &stop, &PredefinedMenuItem::separator(app)?, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main").tooltip("steamytoy").menu(&menu).show_menu_on_left_click(false);
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, ev| match ev.id().as_ref() {
                "show" => show_main(app),
                "stop" => app.state::<AppState>().engine.stop_all(),
                "quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|tray, ev| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                    show_main(tray.app_handle());
                }
            })
            .build(app)?;
            Ok(())
        })
        .on_window_event(|w, ev| match ev {
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                let list: Vec<String> = paths.iter().map(|p| p.to_string_lossy().into_owned()).collect();
                let _ = w.emit("dropped", list);
            }
            WindowEvent::Resized(_) | WindowEvent::Moved(_) => remember_window(w.app_handle()),
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_state, save_settings, toy_test, toy_disconnect, toy_switch, toy_rescan, toy_forget, stop_all,
            vibe_start, vibe_stop, capture_key, library_list, library_resync, library_orphans, eagle_status, eagle_folders, library_folders,
            save_thumb, set_duration, pick_folder, allow_file, open_video, attach_script, player_sync, player_params,
            edit_grid, edit_preview, edit_save, edit_save_as, edit_save_to, toy_try_vibe, toy_try_stroke, library_check, read_sound, edit_auto, hand_backup, hand_restore, autogen_delete, autogen_gen, edit_live,
            player_close, calib_start, calib_stop, audio_start, audio_stop, audio_params, audio_devices, set_fav, set_tags, set_hidden, library_fill_stats, library_eagle_trees, autogen_build, autogen_tune, autogen_save, autogen_cached, autogen_map, script_choose, script_choice_set, player_calm, autogen_keep, fill_gaps, auto_switch, update_info, check_update, style_export, style_import, export_settings, import_settings, win_minimize, win_toggle_max, win_close, win_drag, win_fullscreen,
            privacy::data_info, privacy::data_clear, privacy::open_link, privacy::links
        ])
        .build(tauri::generate_context!())
        .expect("error while building steamytoy")
        .run(|app, ev| {
            if let RunEvent::ExitRequested { .. } = ev {
                let st = app.state::<AppState>();
                st.engine.stop_all();
                if let Some(ws) = st.window.lock().clone() {
                    st.settings.update(|s| s.window = ws);
                }
                // stop the toy and end the Bluetooth scan cleanly before the process goes away
                let toys = st.toys.clone();
                tauri::async_runtime::block_on(async move { toys.shutdown().await });
            }
        });
}

#[cfg(test)]
mod edit_name_tests {
    #[test]
    fn a_video_name_becomes_a_safe_file_name() {
        assert_eq!(super::edit_file_name("My PMV: part 2/3?"), "My PMV part 2 3");
        assert_eq!(super::edit_file_name("Clip \"best\" <cut>.. "), "Clip best cut");
        assert_eq!(super::edit_file_name("Neon city ride"), "Neon city ride");
    }
}

#[cfg(test)]
mod handover_tests {
    #[test]
    fn the_same_file_again_is_no_other_build() {
        let me = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        assert!(super::other_build(&[me], ".").is_none());
        assert!(super::other_build(&["not-there.exe".into()], ".").is_none());
        assert!(super::other_build(&[], ".").is_none());
    }
}
