pub mod autoscript;
pub mod audio;
pub mod grind;
pub mod pro;
pub mod goblin;
pub mod watch;
mod boxes;
mod hands;   // (1.15.0) hands with their fingers
mod reveal;   // (1.5.10) the AI view's boxes on every frame
mod changes;   // (1.5.9) how much the picture changes from frame to frame, read by FFmpeg
mod models;
pub mod caption;
pub mod picture;
pub mod steamygen;
pub mod beatthis;
pub mod cotrack;
pub mod decode;
mod engine;
mod files;   // (1.5.0) steamylib like the Explorer: move, rename, undo, drag out
pub mod input;
mod library;
mod privacy;
mod report;   // (1.8.0) the problem report
pub mod rhythm;
#[cfg(test)]
mod songlab;
#[cfg(test)]
mod learn;   // (stage 1 of learning from handmade funscripts – tests only)
mod store;
mod toy;
#[cfg(test)]
mod toy_fake;
mod update;
pub mod taste;   // (1.16.0) who turns you on: which body parts make a script stronger
mod round;   // (1.14.0) the script of a clip that repeats
mod vfps;   // (1.3.15) a video's real frame rate for steamyedit
pub mod upscale;   // (1.3.19) Upscale ×2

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
    /// a test profile is running (1.1.2) – its folder
    profile: Option<String>,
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
        profile: store::profile().map(|p| p.to_string_lossy().into_owned()),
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
        autoscript::set_naming(&settings.library);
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

/// 1.3.9: every Stop (and the toy test's "Too much") ends a running try at once – it used to finish its strokes
static TRY_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// First-time setup: a stroker shows a range – to `lo`, then a few strokes between `lo` and `hi` (0..100) at the
/// toy's speed limit (the safety gate keeps every move within it anyway). `strokes` 0 = only move to `lo`.
#[tauri::command]
async fn toy_try_stroke(lo: f64, hi: f64, strokes: u32, st: State<'_, AppState>) -> R<()> {
    let try_no = TRY_GEN.load(std::sync::atomic::Ordering::Relaxed);
    let on = || TRY_GEN.load(std::sync::atomic::Ordering::Relaxed) == try_no;
    let t = st.toys.active_settings();
    let (lo, hi) = (lo.clamp(0.0, 100.0), hi.clamp(0.0, 100.0));
    let per_ms = t.speed_limit.clamp(0.05, 1.0) * engine::FULL_STROKE_SPEED / 1000.0;
    let ms = |a: f64, b: f64| (((b - a).abs() / per_ms).max(250.0)) as u64;
    st.toys.stroke(lo / 100.0, 600);
    tokio::time::sleep(std::time::Duration::from_millis(650)).await;
    for _ in 0..strokes.min(6) {
        if !on() { break; }
        let d = ms(lo, hi);
        st.toys.stroke(hi / 100.0, d as u32);
        tokio::time::sleep(std::time::Duration::from_millis(d + 40)).await;
        if !on() { break; }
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
    TRY_GEN.fetch_add(1, std::sync::atomic::Ordering::Relaxed);   // (1.3.9) a running stroke try stops too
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
    let _one = files::LOCK.lock().await;   // (1.5.0: not while files are moved)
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

// ---- 1.5.0: steamylib like the Explorer – files.rs does the work
/// One change to files, off the window's thread. Waits for a sync that's running, but not for long.
async fn file_job<T: Send + 'static>(app: &AppHandle, f: impl FnOnce(&files::Ctx, files::Tell) -> R<T> + Send + 'static) -> R<T> {
    let _one = tokio::time::timeout(std::time::Duration::from_secs(15), files::LOCK.lock()).await
        .map_err(|_| "steamylib is syncing right now. Try again when it's done.".to_string())?;
    let (st, app2) = (app.state::<AppState>(), app.clone());
    let (db, settings, data) = (st.db.clone(), st.settings.clone(), st.data_dir.clone());
    files::STOP.store(false, std::sync::atomic::Ordering::Relaxed);
    tauri::async_runtime::spawn_blocking(move || {
        let last = Mutex::new(std::time::Instant::now());
        let tell = move |i: usize, n: usize, name: &str, done: u64, all: u64| {
            let mut l = last.lock();
            if l.elapsed().as_millis() < 250 { return; }   // (a move on the same drive is done before anything shows)
            *l = std::time::Instant::now();
            let _ = app2.emit("library-files", serde_json::json!({ "i": i, "n": n, "name": name, "done": done, "all": all }));
        };
        f(&files::Ctx { db: &db, data: &data, settings: &settings }, &tell)
    }).await.map_err(err)?
}
#[tauri::command]
async fn library_dirs(st: State<'_, AppState>) -> R<Vec<files::RootDirs>> {
    let roots = st.settings.get().library.folders;
    tauri::async_runtime::spawn_blocking(move || files::dirs_of(&roots)).await.map_err(err)
}
#[tauri::command]
async fn library_move(keys: Vec<String>, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, t| files::move_videos(c, &keys, &dest, t)).await }
#[tauri::command]
async fn library_bring(paths: Vec<String>, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, t| files::bring(c, &paths, &dest, t)).await }
#[tauri::command]
async fn library_new_dir(parent: String, name: String, app: AppHandle) -> R<String> { file_job(&app, move |c, _| files::new_dir(c, &parent, &name)).await }
#[tauri::command]
async fn library_rename_dir(path: String, name: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, _| files::rename_dir(c, &path, &name)).await }
#[tauri::command]
async fn library_move_dir(path: String, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, _| files::move_dir(c, &path, &dest)).await }
#[tauri::command]
async fn library_remove_dir(path: String, app: AppHandle) -> R<()> { file_job(&app, move |c, _| files::remove_dir(c, &path)).await }
#[tauri::command]
async fn library_undo(app: AppHandle) -> R<files::Done> { file_job(&app, files::undo).await }
#[tauri::command]
fn library_can_undo() -> bool { files::can_undo() }
#[tauri::command]
fn library_files_stop() { files::STOP.store(true, std::sync::atomic::Ordering::Relaxed); }
/// which of the dropped paths are folders
#[tauri::command]
async fn paths_are_dirs(paths: Vec<String>) -> Vec<bool> { paths.iter().map(|p| std::path::Path::new(p).is_dir()).collect() }
/// Show a library video or folder in Explorer
#[tauri::command]
async fn library_reveal(path: String, st: State<'_, AppState>) -> R<()> {
    let p = std::path::Path::new(&path);
    if !st.settings.get().library.folders.iter().any(|r| files::rest_of(p, std::path::Path::new(r)).is_some()) { return Err("That isn't in steamylib".into()); }
    let mut c = std::process::Command::new("explorer.exe");
    if p.is_dir() { c.arg(p); } else if p.is_file() {
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; c.raw_arg(format!("/select,\"{}\"", p.display())); }   // (a comma or a space in the name)
    } else { return Err("It isn't there any more".into()); }
    c.spawn().map_err(err)?;
    Ok(())
}
/// Videos (by key) dragged out of the window, with their scripts. Comes back when the mouse lets go: true = dropped somewhere.
#[tauri::command]
async fn library_drag_out(keys: Vec<String>, app: AppHandle, st: State<'_, AppState>) -> R<bool> {
    let mut paths: Vec<PathBuf> = vec![];
    for r in st.db.list().map_err(err)?.into_iter().filter(|r| keys.contains(&r.key)) {
        let v = PathBuf::from(&r.video_path);
        let mut known: Vec<String> = st.db.autos(&r.key).into_iter().map(|x| x.1).collect(); known.push(r.script_path.clone());
        let with = if r.source == "folder" { files::companions(&v, &known) } else { vec![] };
        for p in std::iter::once(v).chain(with) { if !paths.contains(&p) { paths.push(p); } }
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || { let _ = tx.send(files::drag_out(&paths)); }).map_err(err)?;
    rx.await.map_err(err)?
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
        // (1.12.0: every steamyscript of a video too, also one that isn't playing – steamylib shows which version made it)
        for (r, script) in db.list()?.iter().flat_map(|r| std::iter::once(r.script_path.as_str()).chain(r.auto_paths.split('|')).map(move |s| (r, s))) {
            if script.is_empty() || !seen.insert(script.to_string()) { continue; }
            let mtime = std::fs::metadata(script).ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64).unwrap_or(0);
            if mtime == 0 || known.get(script) == Some(&mtime) { continue; }
            let (speed, strip) = match Funscript::load(script) {
                Ok(f) => (f.average_speed(), f.strip(48, (r.duration * 1000.0).max(f.duration_ms()))),
                Err(_) => (0.0, String::new()),
            };
            // (1.4.4) what it says about itself – searchable in steamylib, shown in its card
            let meta = std::fs::read_to_string(script).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .map(|v| engine::meta_of(&v).to_string()).unwrap_or_else(|| "{}".into());
            db.set_stats(script, mtime, speed, &strip, &meta)?;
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
async fn save_thumb(key: String, data: String, st: State<'_, AppState>) -> R<String> {
    use base64::Engine as _;
    let b64 = data.split(',').nth(1).unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?;
    // named after the video's key, new name every time (0.28.21: thumbs\<row id>.jpg showed other videos' pictures – a
    // row id is given out again after a rescan, and the window kept the old picture of a file name it had seen)
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let dir = st.data_dir.join("thumbs");
    let path = dir.join(format!("{:016x}-{ms}.jpg", hs.finish()));
    std::fs::write(&path, bytes).map_err(err)?;
    let p = path.to_string_lossy().into_owned();
    let old = st.db.thumb_of(&key);
    st.db.set_thumb(&key, &p).map_err(err)?;
    if let Some(o) = old.filter(|o| !o.is_empty() && *o != p && std::path::Path::new(o).parent() == Some(dir.as_path())) { let _ = std::fs::remove_file(o); }
    Ok(p)
}

#[tauri::command]
async fn set_duration(key: String, secs: f64, st: State<'_, AppState>) -> R<()> {
    let _ = st.db.set_duration(&key, secs);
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
    /// what plays when both exist: "steamy" or "" (the funscript) – 1.3.18 also "classic" / "pro"
    choice: String,
    /// 1.3.18 – the quick swap: what plays ("fun" | "classic" | "pro" | "") and what could ("fun", "classic", "pro")
    playing: String,
    alts: Vec<String>,
}
#[derive(Serialize)]
struct ScriptInfo {
    path: String,
    actions: usize,
    duration_ms: f64,
    points: Vec<(f64, f64)>,
    /// 1.4.3 – the file's own chapters (name, start s, end s) and bookmarks (name, s) – a scripter's parts
    chapters: Vec<(String, f64, f64)>,
    bookmarks: Vec<(String, f64)>,
    /// 1.4.4 – what it says about itself (title, creator, tags, performers …), and whether it's made for vibrators (.vib)
    meta: serde_json::Value,
    vib: bool,
}
fn script_info(path: &str, fs: &Funscript) -> ScriptInfo {
    let v = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok());
    let (chapters, bookmarks) = v.as_ref().map(engine::chapters_of).unwrap_or_default();
    let meta = v.as_ref().map(engine::meta_of).unwrap_or(serde_json::Value::Null);
    ScriptInfo { path: path.into(), actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone(), chapters, bookmarks, meta,
                 vib: path.to_lowercase().ends_with(".vib.funscript") }
}

/// A steamyscript made for vibrators? (its settings say so, else its name) – a stroker doesn't play it
fn made_for_vib(path: &str) -> bool {
    let p = std::path::Path::new(path);
    match autoscript::read_params(p).map(|a| a.toy) {
        Some(t) if t == "vibrate" || t == "stroke" => t == "vibrate",
        _ => p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| autoscript::parse_name(s).1 == Some("vibrate")),
    }
}

fn load_script(path: &str, key: &str, st: &AppState) -> (Option<ScriptInfo>, VideoSettings, Option<String>) {
    let vs = effective_settings(st, key);
    match Funscript::load(path) {
        Ok(fs) => {
            let info = script_info(path, &fs);
            st.engine.player_load(fs, vs.clone(), made_for_vib(path));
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

/// 1.3.18 – the quick swap above the sidebar: what can play for this video and this toy – its own funscript ("fun"),
/// a Classic steamyscript ("classic"), a steamyproscript ("pro"). Only versions for this toy (or for any toy) count:
/// a vibrator's version on a stroker isn't offered here.
fn script_alts(versions: &[(String, String)], real: bool, kind: &str) -> Vec<String> {
    let has = |pro: bool| versions.iter().any(|v| autoscript::slot_is_pro(&v.0) == pro && { let k = autoscript::kind_of_slot(&v.0); k == kind || k == "any" });
    let mut a = vec![];
    if real { a.push("fun".to_string()); }
    if has(false) { a.push("classic".to_string()); }
    if has(true) { a.push("pro".to_string()); }
    a
}
/// the versions there are ("vibrate", "stroke+pro" …), each once – what steamygen's switch knows (1.7.0: with the +pro)
fn slots_of(versions: &[(String, String)]) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for v in versions { if !out.contains(&v.0) { out.push(v.0.clone()); } }
    out
}
/// a remembered choice → what to ask pick_version for
fn want_for(kind: &str, choice: &str) -> String {
    match choice { "pro" => format!("{kind}+pro"), "classic" => format!("{kind}+classic"), _ => kind.to_string() }
}
fn playing_of(slot: &str) -> String { if autoscript::slot_is_pro(slot) { "pro".into() } else { "classic".into() } }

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
    // 1.4.4 – a script made for vibrators (Clip.vib.funscript – MultiFunPlayer's V0 name) plays on a vibrator instead of the
    // stroke turned into vibration; a stroker keeps the stroke script
    if kind.as_deref().unwrap_or("vibrate") == "vibrate" {
        let vib = std::path::Path::new(&info.video_path).with_extension("vib.funscript");
        // it's the video's own script for this toy (a real one – the Classic / Pro choice below still picks a steamyscript
        // when you chose one for this video)
        if vib.is_file() && !autoscript::is_ours(&vib) { info.script_path = Some(vib.to_string_lossy().into_owned()); }
    }
    // steamyscripts come in two versions: play the one made for the toy. A video's own funscript wins –
    // unless you picked its steamyscript for this video (both can exist)
    let versions = auto_versions(&st, &info);
    let mut auto_kind = String::new();
    // (1.3.3) a steamyscript that's gone (deleted, moved to the trash) isn't this video's script any more – it opens
    // without one, so a new one can be made (it ended in an error before)
    if info.script_path.as_deref().is_some_and(|p| is_auto_path(p) && !std::path::Path::new(p).is_file()) { info.script_path = None; }
    let real = info.script_path.as_deref().map(|p| !is_auto_path(p)).unwrap_or(false);
    let real_path = if real { info.script_path.clone() } else { None };
    let toy = kind.as_deref().unwrap_or("vibrate").to_string();
    // (1.3.18) the choice also counts without a funscript: Classic or Pro, when both exist
    let choice = if !versions.is_empty() { st.db.script_choice(&info.key) } else { String::new() };
    let mut playing = if real { "fun".to_string() } else { String::new() };
    if !real || !choice.is_empty() {
        if let Some((k, p)) = autoscript::pick_version(&versions, &want_for(&toy, &choice)) {
            info.script_path = Some(p.clone());
            auto_kind = autoscript::kind_of_slot(k).to_string();
            playing = playing_of(k);
            let _ = app.asset_protocol_scope().allow_file(p);
        }
    }
    let alts = script_alts(&versions, real, &toy);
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
    log_play("open", info.script_path.as_deref(), auto.as_ref(), &choice, versions.len());
    let auto_versions = slots_of(&versions);
    Ok(Opened { info, script, settings, error, fav, auto, auto_kind, auto_versions, real_path, choice, playing, alts })
}

/// The log says which script plays (1.0.5, user: "Make sure to know what type of script it is in the logs"):
/// "[play] open: steamyproscript (gen, vibe, engine 1) · choice steamy · 2 versions · <file>" / "funscript"
fn log_play(how: &str, path: Option<&str>, auto: Option<&autoscript::AutoParams>, choice: &str, versions: usize) {
    let what = match (path, auto) {
        (None, _) => "no script".to_string(),
        (Some(_), None) => "funscript".to_string(),
        (Some(_), Some(a)) => {
            let eng = if a.engine.is_empty() { "beat" } else { a.engine.as_str() };
            format!("{} ({eng}, {}, engine {})", if a.engine == "gen" { "steamyproscript" } else { "steamyscript" }, if a.toy.is_empty() { "any toy" } else { a.toy.as_str() }, a.engine_gen)
        }
    };
    let file = path.and_then(|p| std::path::Path::new(p).file_name()).map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
    log::info!("[play] {how}: {what} · choice {} · {versions} steamyscript version(s) · {file}", if choice.is_empty() { "–" } else { choice });
}

/// A video with its own funscript AND a steamyscript: play the other one (and remember it for this video).
/// choice "steamy" = the steamyscript version for the toy, "" = the funscript.
#[tauri::command]
async fn script_choose(key: String, video_path: String, real_path: Option<String>, choice: String, kind: String, app: AppHandle,
                       st: State<'_, AppState>) -> R<AutoSwitched> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    // (1.3.18) "" = the funscript, "steamy" = the newer steamyscript, "classic" / "pro" = that one (the quick swap)
    let (path, auto_kind, playing) = if choice.is_empty() {
        (real_path.clone().ok_or("this video has no funscript of its own")?, String::new(), "fun".to_string())
    } else {
        let (k, p) = autoscript::pick_version(&versions, &want_for(&kind, &choice)).cloned().ok_or("this video has no steamyscript yet")?;
        (p, autoscript::kind_of_slot(&k).to_string(), playing_of(&k))
    };
    let keep = if matches!(choice.as_str(), "steamy" | "classic" | "pro") { choice.as_str() } else { "" };
    st.db.set_script_choice(&key, keep).map_err(err)?;
    let fs = Funscript::load(&path).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    let script = script_info(&path, &fs);
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs, Some(made_for_vib(&path)));
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key), made_for_vib(&path));
    }
    let auto = if !choice.is_empty() { autoscript::read_params(std::path::Path::new(&path)) } else { None };
    log_play("chosen", Some(&path), auto.as_ref(), &choice, versions.len());
    let alts = script_alts(&versions, real_path.is_some(), &kind);
    Ok(AutoSwitched { script, auto, auto_kind, auto_versions: slots_of(&versions), playing, alts })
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
async fn autogen_keep(key: String, mut env: autoscript::Envelope, video_path: String, st: State<'_, AppState>) -> R<()> {
    let e = env.clone();
    env.round = tauri::async_runtime::spawn_blocking(move || { let vp = std::path::Path::new(&video_path); autoscript::save_cache(vp, &e); round::of(vp) }).await.map_err(err)?;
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
    let script = script_info(&real_path, &fs);
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs, Some(false));
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key), false);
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
    st.db.set_script_choice(&key, if matches!(choice.as_str(), "steamy" | "classic" | "pro") { &choice } else { "" }).map_err(err)
}

#[derive(Serialize)]
struct AutoSwitched {
    script: ScriptInfo,
    auto: Option<autoscript::AutoParams>,
    auto_kind: String,
    auto_versions: Vec<String>,
    /// 1.3.18 – the quick swap (see Opened)
    playing: String,
    alts: Vec<String>,
}

/// The toy changed (vibrator ↔ stroker) while a steamyscript plays: switch to the version made for it.
/// None = there's no better version (keep playing what plays).
#[tauri::command]
async fn auto_switch(key: String, video_path: String, kind: String, current: String, pro: Option<bool>, app: AppHandle, st: State<'_, AppState>) -> R<Option<AutoSwitched>> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    // (1.3.18) the same way as what plays (Classic stays Classic, Pro stays Pro)
    let want = format!("{kind}+{}", if pro.unwrap_or_else(|| autoscript::is_pro_path(&current)) { "pro" } else { "classic" });
    let Some((k, p)) = autoscript::pick_version(&versions, &want).cloned() else { return Ok(None) };
    if p.eq_ignore_ascii_case(&current) {
        return Ok(None);
    }
    let fs = Funscript::load(&p).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&p);
    let script = script_info(&p, &fs);
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs, Some(made_for_vib(&p)));
    } else {
        st.engine.player_load(fs, effective_settings(&st, &key), made_for_vib(&p));
    }
    let auto = autoscript::read_params(std::path::Path::new(&p));
    log_play("switched", Some(&p), auto.as_ref(), "steamy", versions.len());
    let real = st.db.script_of(&key).map(|sp| !sp.is_empty() && !is_auto_path(&sp)).unwrap_or(false);
    Ok(Some(AutoSwitched { script, auto, auto_kind: autoscript::kind_of_slot(&k).to_string(), auto_versions: slots_of(&versions), playing: playing_of(&k), alts: script_alts(&versions, real, &kind) }))
}

#[tauri::command]
async fn attach_script(path: String, key: String, st: State<'_, AppState>) -> R<Opened> {
    let (script, settings, error) = load_script(&path, &key, &st);
    Ok(Opened { info: library::VideoInfo { key, script_path: Some(path), script_source: "dropped".into(), ..Default::default() }, script, settings, error, fav: false, auto: None, auto_kind: String::new(), auto_versions: vec![], real_path: None, choice: String::new(), playing: "fun".into(), alts: vec![] })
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

fn apply_auto(st: &AppState, key: &str, vib_only: bool, (points, note, map): (Vec<(f64, f64)>, String, Option<autoscript::SongMap>)) -> AutoResult {
    let n = points.len();
    if n < 2 {
        return AutoResult { silent: false, actions: 0, duration_ms: 0.0, points, note, map };
    }
    let fs = Funscript::from_actions(points.clone());
    let dur = fs.duration_ms();
    if st.engine.player_loaded() {
        st.engine.player_set_script(fs, Some(vib_only));
    } else {
        st.engine.player_load(fs, effective_settings(st, key), vib_only);
    }
    AutoResult { silent: false, actions: n, duration_ms: dur, points, note, map }
}

/// 1.3.0: Cancel while a steamyproscript is made – the AI stops at its next frame (pro_watch then says "cancelled")
#[tauri::command]
fn pro_cancel() { for c in [&watch::CANCEL, &changes::CANCEL] { c.store(true, std::sync::atomic::Ordering::Relaxed); } }

/// steamytoy Pro: watch the whole video with the big models on the graphics card (people + joints, NudeNet 640m on
/// the cut-out) – or the kept result. Progress as "watch-progress" (0 … 1). Err "unavailable" = models or ffmpeg missing.
#[tauri::command]
async fn pro_watch(key: String, video_path: String, app: AppHandle, st: State<'_, AppState>) -> R<watch::Watch> {
    let data = st.data_dir.clone();
    let ff = goblin::find(&data).1;
    let Some(ff) = ff.filter(|_| watch::available()) else { return Err("unavailable".into()) };
    boxes::stop();   // (1.5.10: making a script comes before the AI view)
    tauri::async_runtime::spawn_blocking(move || watch::watch_kept(&data, &key, &video_path, &ff, |p| { let _ = app.emit("watch-progress", p); }))
        .await.map_err(err)?
}

/// 1.5.9: how much the picture changes from frame to frame – every frame, read by FFmpeg, or the kept result. Progress as
/// "changes-progress" (0 … 1). Err "unavailable" = no FFmpeg (the window then looks while it plays the video).
#[tauri::command]
async fn pro_changes(key: String, video_path: String, app: AppHandle, st: State<'_, AppState>) -> R<changes::Changes> {
    let data = st.data_dir.clone();
    let Some(ff) = goblin::find(&data).1 else { return Err("unavailable".into()) };
    tauri::async_runtime::spawn_blocking(move || changes::pass_kept(&data, &key, &video_path, &ff, |p| { let _ = app.emit("changes-progress", p); }))
        .await.map_err(err)?
}

/// 1.5.10, the AI view: the body parts' boxes on every frame of a video – found once, then kept. What's there so far
/// comes as "ai-boxes" ([key, boxes]). Err "unavailable" = no FFmpeg or no model, "stopped" = something else came first.
#[tauri::command]
async fn ai_boxes(key: String, video_path: String, all: Option<bool>, hands: Option<bool>, app: AppHandle, st: State<'_, AppState>) -> R<boxes::Boxes> {
    let data = st.data_dir.clone();
    let Some(ff) = goblin::find(&data).1.filter(|_| watch::available()) else { return Err("unavailable".into()) };
    tauri::async_runtime::spawn_blocking(move || {
        let say = |b: boxes::Boxes| { let _ = app.emit("ai-boxes", (&key, b)); };
        // (a hand is told from a face or a foot by their boxes: so all of them are found)
        if hands.unwrap_or(false) && hands::available() { boxes::find_with_hands(&data, &key, &video_path, &ff, true, say) } else { boxes::find_kept(&data, &key, &video_path, &ff, all.unwrap_or(false), say) }
    })
        .await.map_err(err)?
}
/// The AI view is off, or another video is open: no need to look on
#[tauri::command]
fn ai_boxes_stop() { boxes::stop(); }

/// steamytoy Pro: Beat This!'s beats and downbeats (ms) of a video – kept per video
#[tauri::command]
async fn pro_beats(key: String, video_path: String, st: State<'_, AppState>) -> R<(Vec<f64>, Vec<f64>)> {
    let data = st.data_dir.clone();
    let ff = goblin::find(&data).1;
    let Some(ff) = ff.filter(|_| beatthis::available()) else { return Err("unavailable".into()) };
    tauri::async_runtime::spawn_blocking(move || beatthis::beats_kept(&data, &key, &video_path, &ff)).await.map_err(err)?
}

/// steamytoy Pro: which engines are set up, and the graphics card (free MB, total MB, °C) – for the AI tab
#[tauri::command]
fn pro_engines(st: State<'_, AppState>) -> serde_json::Value {
    let g = goblin::status(&st.data_dir);
    serde_json::json!({ "pose": watch::available(), "depth": watch::has_depth(),
        "joycaption": caption::available(), "goblin": g.ok, "cotracker": cotrack::available(), "beatthis": beatthis::available(), "ffmpeg": !g.ffmpeg.is_empty(), "gpu": watch::gpu_info() })
}

/// One app again (0.30.0): what the private steamytoy Pro had already worked out – the AI's looks at videos, Beat This!'s
/// beats, GoblinScript's strokes – comes along once (only files steamytoy doesn't have yet; Pro's folder stays as it was)
fn take_over_pro_results(data: &std::path::Path) {
    if !store::dev_shortcuts() { return; }   // (1.1.2: a test profile starts empty)
    let Some(pro) = dirs::config_dir().map(|d| d.join("steamytoy-pro")) else { return };
    for sub in ["watch", "beats", "goblin"] {
        let (src, dst) = (pro.join(sub), data.join(sub));
        let Ok(rd) = std::fs::read_dir(&src) else { continue };
        let _ = std::fs::create_dir_all(&dst);
        let mut n = 0;
        for e in rd.flatten() {
            let p = e.path();
            if p.is_file() { let to = dst.join(e.file_name()); if !to.exists() && std::fs::copy(&p, &to).is_ok() { n += 1; } }
        }
        if n > 0 { log::info!("[pro] {n} results taken over from steamytoy Pro ({sub})"); }
    }
}

/// 1.4.11 – Pro's files are all here (quick: no graphics card questions) – see models::ready
#[tauri::command]
fn pro_ready() -> bool { models::ready() }

/// steamygen Pro's pop-up (0.30.0): what this PC can do – the graphics card (name, memory), which AI models are here,
/// ffmpeg, and where the models go. Asked once when the pop-up opens (nvidia-smi / Windows take a moment).
#[tauri::command]
async fn pro_check(st: State<'_, AppState>) -> R<serde_json::Value> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let hidden = |cmd: &mut std::process::Command| {
            #[cfg(windows)]
            { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
            cmd.stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        };
        let run = |exe: &str, args: &[&str]| -> Option<String> {
            let mut c = std::process::Command::new(exe); c.args(args); hidden(&mut c);
            let o = c.output().ok()?; let t = String::from_utf8_lossy(&o.stdout).trim().to_string();
            (o.status.success() && !t.is_empty()).then_some(t)
        };
        // NVIDIA tells name and memory; other cards: the name from Windows (their memory isn't known here)
        let nv = run("nvidia-smi", &["--query-gpu=name", "--format=csv,noheader"]).and_then(|t| t.lines().next().map(str::to_string));
        let name = nv.clone().or_else(|| run("powershell", &["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1 -ExpandProperty Name)"]));
        let gpu = watch::gpu_info();
        let g = goblin::status(&data);
        // every brand: the card with the most memory of its own, from Windows (DXGI)
        let dx = models::gpu_dxgi();
        serde_json::json!({
            "gpu_name": dx.as_ref().map(|d| d.0.clone()).filter(|n| !n.is_empty()).or(name).unwrap_or_default(), "nvidia": nv.is_some(),
            "vram_total": gpu.map(|x| x.1).unwrap_or_else(|| dx.as_ref().map(|d| (d.1 / 1_048_576) as u32).unwrap_or(0)), "vram_free": gpu.map(|x| x.0).unwrap_or(0),
            "list": models::list(), "downloading": models::running(),
            "models": { "pose": watch::available(), "nude_small": watch::model_path("nudenet-320n.onnx").is_file(), "cotracker": cotrack::available(),
                        "beatthis": beatthis::available(), "depth": watch::has_depth(), "joycaption": caption::available() },
            "ffmpeg": !g.ffmpeg.is_empty(), "goblin": g.ok,
            "models_dir": watch::models_dir().to_string_lossy(),
        })
    }).await.map_err(err)
}

/// steamygen Pro's speed test (1.0.1, user: "how do we make sure the software tells the user that the hardware is not
/// enough? And how can we measure that?"): FFmpeg makes a 10-second test clip on the spot (moving test pictures – nothing
/// downloaded, nothing private), and the clip goes through the same look a real video gets – pose, what's shown,
/// distance, scene words – timed. Returns the seconds it took (× 6 = a 1-minute clip). Progress as "pro-speed" events.
#[tauri::command]
async fn pro_speedtest(app: AppHandle, st: State<'_, AppState>) -> R<f64> {
    let data = st.data_dir.clone();
    let Some(ff) = goblin::find(&data).1 else { return Err("FFmpeg isn't there yet".into()) };
    if !watch::available() { return Err("the AI models aren't there yet".into()) }
    tauri::async_runtime::spawn_blocking(move || -> Result<f64, String> {
        let clip = std::env::temp_dir().join("steamytoy-speedtest.mp4");
        let mut c = std::process::Command::new(&ff);
        c.args(["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-t", "10", "-pix_fmt", "yuv420p"]).arg(&clip)
            .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
        if !c.status().map(|s| s.success()).unwrap_or(false) { return Err("FFmpeg couldn't make the test clip".into()); }
        let t0 = std::time::Instant::now();
        let r = watch::watch(&clip.to_string_lossy(), &ff, |p| { let _ = app.emit("pro-speed", p); });
        let secs = t0.elapsed().as_secs_f64();
        let _ = std::fs::remove_file(&clip);
        r.map(|_| secs)
    }).await.map_err(err)?
}

/// steamygen Pro's models: fetch everything that's missing (progress as "pro-models" events) – and stop that
#[tauri::command]
async fn pro_models_download(app: AppHandle) -> R<()> { models::download(app).await }
#[tauri::command]
fn pro_models_stop() { models::stop(); }

/// steamytoy Pro: is GoblinScript set up (goblinscript.exe and ffmpeg found)?
#[tauri::command]
fn goblin_status(st: State<'_, AppState>) -> goblin::Status { goblin::status(&st.data_dir) }

/// steamytoy Pro: pick goblinscript.exe (what = "exe") or ffmpeg.exe (what = "ffmpeg").
#[tauri::command]
async fn goblin_pick(what: String, app: AppHandle, st: State<'_, AppState>) -> R<goblin::Status> {
    let title = if what == "ffmpeg" { "Choose ffmpeg.exe (GoblinScript needs it)" } else { "Choose goblinscript.exe" };
    let Some(p) = app.dialog().file().set_title(title).add_filter("Program", &["exe"]).blocking_pick_file() else { return Ok(goblin::status(&st.data_dir)) };
    let p = p.to_string();
    let mut c = goblin::load(&st.data_dir);
    if what == "ffmpeg" { c.ffmpeg_dir = std::path::Path::new(&p).parent().map(|d| d.to_string_lossy().to_string()).unwrap_or_default(); } else { c.exe = p; }
    goblin::save(&st.data_dir, &c)?;
    Ok(goblin::status(&st.data_dir))
}

/// steamytoy Pro: GoblinScript watches the video (or its kept result) → its points (ms, position; 0 = deep).
/// Its stage lines come as "goblin-progress".
#[tauri::command]
async fn goblin_run(key: String, video_path: String, app: AppHandle, st: State<'_, AppState>) -> R<Vec<(f64, f64)>> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || goblin::run(&data, &key, &video_path, |l| { let _ = app.emit("goblin-progress", l); }))
        .await.map_err(err)?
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
async fn autogen_build(key: String, mut env: autoscript::Envelope, params: autoscript::AutoParams, video_path: Option<String>,
                       st: State<'_, AppState>) -> R<AutoResult> {
    // (1.2.0: steamygen Pro follows the picture – a video without sound is fine there)
    let silent = autoscript::is_silent(&env) && params.engine != "gen";
    if let Some(vp) = video_path.clone() { env.round = tauri::async_runtime::spawn_blocking(move || round::of(std::path::Path::new(&vp))).await.map_err(err)?; }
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
    Ok(apply_auto(&st, &key, params.toy == "vibrate", points))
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

/// 1.4.9 – the sound check before a script is made (user: "We need to have a sound analyzer that looks at the sound first and
/// recommends classic or pro. But if people already got pro, it just tells them either it's better that the slider is on the
/// left for pmvs or on the right for sex videos / dance videos"): how much of the video has a steady beat – the beat
/// analysis's tempo map (0 BPM = no steady beat there). None: the sound isn't read yet (the page reads it, then asks again).
#[derive(Serialize)]
struct SoundCheck { beat_share: f64, bpm: f64, seconds: f64, silent: bool }
#[tauri::command]
async fn sound_check(key: String, video_path: String, st: State<'_, AppState>) -> R<Option<SoundCheck>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        match tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)? {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Ok(None),
        }
    }
    let Some((k, env)) = st.autogen.lock().clone() else { return Ok(None) };
    if k != key { return Ok(None); }
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (beat_share, bpm, seconds, silent) = rhythm::beat_share(&env);
        SoundCheck { beat_share, bpm, seconds, silent }
    }).await.map_err(err)?;
    Ok(Some(r))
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
async fn autogen_map(key: String, video_path: String, params: autoscript::AutoParams, read: Option<f64>, st: State<'_, AppState>) -> R<Option<AutoMapResult>> {
    // 1.6.0: made on another PC, so the sound was never read here – read it now (read = the video's seconds), keep it for next time
    if let Some(secs) = read {
        return tauri::async_runtime::spawn_blocking(move || {
            let vp = std::path::Path::new(&video_path);
            let mut env = match autoscript::load_cache(vp).map_or_else(|| decode::envelope(&video_path, |_| {}), Ok) {
                Ok(e) => { if !autoscript::is_silent(&e) { autoscript::save_cache(vp, &e); } e }
                // no sound at all: Pro followed the picture alone
                Err(e) if e == "no-audio" && params.engine == "gen" => {
                    let z = vec![0f32; (secs * 100.0).ceil().max(1.0) as usize];
                    autoscript::Envelope { full: z.clone(), low: z.clone(), bands: vec![z; autoscript::BANDS.len()], ..Default::default() }
                }
                Err(_) => return None,
            };
            env.round = round::of(vp);
            let (_, note, map) = autoscript::generate_with_note(&env, &params);
            Some(AutoMapResult { note, map })
        }).await.map_err(err);
    }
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
    Ok(apply_auto(&st, &key, params.toy == "vibrate", points))
}

#[derive(Serialize)]
struct AutoSaved {
    path: String,
    place: String,
    /// what the file says about itself now (the version that made it)
    meta: serde_json::Value,
}

/// Save the steamyscript (first time: next to the video / into Eagle; later: overwrite it).
#[tauri::command]
async fn autogen_save(key: String, video_path: String, name: String, mut params: autoscript::AutoParams,
                      existing: Option<String>, video_len: Option<f64>, label: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<AutoSaved> {
    let (points, map) = {
        let g = st.autogen.lock();
        match g.as_ref() {
            Some((k, env)) if *k == key => { let (p, _, m) = autoscript::generate_with_note(env, &params); (p, m) }
            _ => return Err("need-audio".into()),
        }
    };
    if points.len() < 2 {
        return Err("No beats found – nothing to save.".into());
    }
    let auto_folder = st.settings.data.read().library.eagle_auto_folder.clone();
    params.engine_gen = autoscript::BEAT_GEN;   // which engine made it
    // the video's older steamyscripts of this version (a new one made for it) – they go once the new one is saved.
    // (1.3.26: of this very version – Classic and Pro are two. It compared "vibrate" with the slot, so a new steamyproscript
    // threw out the Classic steamyscript of the same toy.) "Keep both": nothing goes.
    let kind = if params.toy == "stroke" { "stroke" } else { "vibrate" };
    let slot = if params.engine == "gen" { format!("{kind}+pro") } else { kind.to_string() };
    let keep = autoscript::naming().again == "keep";
    let older: Vec<String> = if keep { vec![] } else { st.db.autos(&key).into_iter().filter(|(k, _)| *k == slot).map(|(_, p)| p).collect() };
    let vref = autoscript::VideoRef::of(std::path::Path::new(&video_path), video_len.unwrap_or(0.0));
    // (1.4.3) the song's parts go in as chapters – OFS, OFS-SE and other editors show them; and the length
    let extra = autoscript::Extra {
        chapters: map.map(|m| m.sections.iter().map(|(k, a, b)| (autoscript::part_name(k), *a, *b)).collect()).unwrap_or_default(),
        duration: if vref.length > 0.0 { vref.length } else { points.last().map(|p| p.0 / 1000.0).unwrap_or(0.0) },
        first: None,   // (save_auto knows)
    };
    let (path, place) = library::save_auto(&video_path, &name, &points, &params, existing, &st.db, &auto_folder, &vref, label.as_deref(), &extra).await.map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    // only older versions, never the one just saved – to Eagle's trash / steamytoy's "deleted steamyscripts", never for good
    for old in older.iter().filter(|o| !o.eq_ignore_ascii_case(&path)) {
        match library::delete_auto(std::path::Path::new(old), &store::data_dir().join("deleted steamyscripts")).await {
            Ok(w) => log::info!("[auto] older steamyscript removed ({w}): {old}"),
            Err(e) => log::warn!("[auto] couldn't remove an older steamyscript {old}: {e}"),
        }
    }
    let meta = std::fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str(&s).ok()).map(|v| engine::meta_of(&v)).unwrap_or_default();
    Ok(AutoSaved { path, place, meta })
}

// ------------------------------------------------------------------ steamytoy Pro: the local AI model

/// Frames from the window (each 320×320 RGB, base64) → how much nudity each shows (0 … 1) and what it saw most.
/// Runs on this PC only.
#[tauri::command]
async fn pro_detect(frames: Vec<String>) -> R<Vec<(f32, Vec<pro::Found>)>> {
    use base64::Engine as _;
    tauri::async_runtime::spawn_blocking(move || {
        frames.iter().map(|b64| {
            let rgb = base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?;
            pro::detect(&rgb)
        }).collect::<R<Vec<_>>>()
    }).await.map_err(err)?
}

/// The steamyscript engine's version (a script made with a lower one is from an older steamytoy).
#[tauri::command]
fn autogen_gen() -> u32 { autoscript::BEAT_GEN
}

// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)

/// Delete a video's steamyscript (the one at `path`) – to Eagle's trash or steamytoy's "deleted steamyscripts"
/// folder, never for good – and forget it in the library. Returns "eagle" or where it went.
#[tauri::command]
async fn autogen_delete(key: String, path: String, forget: Option<bool>, st: State<'_, AppState>) -> R<String> {
    let p = std::path::PathBuf::from(&path);
    let known = st.db.autos(&key);
    if !known.iter().any(|(_, x)| x.eq_ignore_ascii_case(&path)) && !library::is_auto_script(&p) { return Err("That isn't this video's steamyscript.".into()); }
    let where_ = library::delete_auto(&p, &store::data_dir().join("deleted steamyscripts")).await?;
    let rest: Vec<(String, String)> = known.into_iter().filter(|(_, x)| !x.eq_ignore_ascii_case(&path)).collect();
    st.db.set_autos(&key, &rest).map_err(err)?;
    let _ = st.db.forget_script_path(&key, &path);   // (1.3.3)
    let n = if forget.unwrap_or(false) { boxes::stop(); watch::forget(&st.data_dir, &key) } else { 0 };
    log::info!("[auto] deleted ({}), {n} of the AI's files for this video too: {path}", if where_ == "eagle" { "Eagle's trash" } else { "put aside" });
    Ok(where_)
}

/// 1.5.3 – delete the script this video got from steamyedit, the same way (never for good). Has the video a steamyscript
/// too, that one is its script from now on.
#[tauri::command]
async fn edit_delete(key: String, path: String, st: State<'_, AppState>) -> R<String> {
    if !st.db.list().map_err(err)?.iter().any(|r| r.key == key && r.script_path.eq_ignore_ascii_case(&path)) { return Err("That isn't this video's script.".into()); }
    let where_ = library::delete_edited(std::path::Path::new(&path), &store::data_dir().join("deleted steamyscripts")).await?;
    let next = autoscript::pick_version(&st.db.autos(&key), "vibrate").map(|x| x.1.clone());
    let _ = st.db.forget_script_path(&key, &path);
    if let Some(n) = next { st.db.set_auto_script(&key, &n).map_err(err)?; }
    st.edit_paths.lock().remove(std::path::Path::new(&path));   // steamyedit's Save doesn't write there any more
    Ok(where_)
}

/// Before a hand-made steamyscript is rebuilt from the music: a copy in steamytoy's folder (hand-made-backups), so
/// it's never lost. Returns where, and its points for Undo (1.16.1: from the file itself – the window may be playing the funscript).
#[tauri::command]
async fn hand_backup(path: String) -> R<(String, Vec<(f64, f64)>)> {
    let p = std::path::Path::new(&path);
    if !p.exists() || !p.extension().map(|e| e.eq_ignore_ascii_case("funscript")).unwrap_or(false) { return Err("no such steamyscript".into()); }
    let dir = store::data_dir().join("hand-made-backups");
    std::fs::create_dir_all(&dir).map_err(err)?;
    let to = dir.join(format!("{} – {}", chrono_stamp(), p.file_name().and_then(|s| s.to_str()).unwrap_or("steamyscript.funscript")));
    let points = Funscript::load(&path).map_err(err)?.actions;
    std::fs::copy(p, &to).map_err(err)?;
    Ok((to.to_string_lossy().into_owned(), points))
}

/// Undo after a rebuild: the hand-made points (kept since the video was opened) go back into the steamyscript, with
/// its settings and the hand-made marker – only into a steamyscript (name and content checked).
#[tauri::command]
async fn hand_restore(path: String, points: Vec<(f64, f64)>, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<()> {
    let p = std::path::Path::new(&path);
    let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !p.exists() || !library::is_auto_script(p) || !(autoscript::base_name(stem).1 || autoscript::read_card(p).is_some()) { let _ = &name; return Err("That isn't a steamyscript.".into()); }
    let a = edit_clean(points)?;
    if a.len() < 2 { return Err("Nothing to put back.".into()); }
    let title = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
    autoscript::write_funscript(p, &title, &a, &params).map_err(err)?;
    if st.engine.player_loaded() { st.engine.player_set_script(Funscript::from_actions(a), None); }
    Ok(())
}

// ------------------------------------------------------------------ steamyedit (0.19.0)

#[derive(Serialize)]
struct EditGrid {
    /// beat times (ms)
    beats: Vec<f64>,
    /// (kind, start s, end s)
    sections: Vec<(String, f64, f64)>,
    /// the waveform behind the timeline (0.29.0): how loud the bass and the whole sound are, every 20 ms, 0 … 255
    wave_low: Vec<u8>,
    wave_full: Vec<u8>,
}

/// The sound as a waveform for the editor: every 20 ms the louder of its two 10 ms frames, as an amplitude (the square
/// root of the energy), 255 = the loud parts (the 99th percentile – a single spike doesn't flatten the rest)
fn edit_wave(env: &autoscript::Envelope) -> (Vec<u8>, Vec<u8>) {
    let low: Vec<f32> = if !env.low.is_empty() { env.low.clone() }
        else if env.bands.len() >= 2 { env.bands[0].iter().zip(&env.bands[1]).map(|(a, b)| a + b).collect() }
        else { vec![] };
    let pack = |v: &[f32]| -> Vec<u8> {
        if v.is_empty() { return vec![]; }
        let amp: Vec<f32> = v.chunks(2).map(|c| c.iter().fold(0f32, |m, x| m.max(x.max(0.0).sqrt()))).collect();
        let mut s = amp.clone(); s.sort_by(f32::total_cmp);
        let top = s[((s.len() as f64 * 0.99) as usize).min(s.len() - 1)].max(1e-9);
        amp.iter().map(|a| ((a / top).min(1.0) * 255.0).round() as u8).collect()
    };
    (pack(&low), pack(&env.full))
}

/// The editor's beat grid, song parts and waveform, from the video's sound. Err "need-audio": the sound has to be read
/// first. (No steady beat: no beats and no parts, the waveform still.)
// ------------------------------------------------------------------ 1.3.19: Upscale ×2 · 1.3.20: steamy4k
/// what steamy4k would do with this video (its size, the new size and name, passes) and what's missing for it
#[tauri::command]
async fn upscale_info(path: String, opts: Option<upscale::Opts>) -> R<upscale::Info> {
    let o = opts.unwrap_or_default();
    Ok(tokio::task::spawn_blocking(move || { let ff = goblin::find(&store::data_dir()).1; upscale::info(std::path::Path::new(&path), ff.as_deref(), &o) }).await.map_err(err)?)
}
/// a look's model (+ FFmpeg if it isn't there) – progress as "upscale-models" events
#[tauri::command]
async fn upscale_get_model(look: Option<String>, app: AppHandle) -> R<()> { models::download_upscale(app, look.as_deref().unwrap_or("natural")).await }
/// the maker / license line of a look's model, before anything is downloaded
#[tauri::command]
fn upscale_model_row(look: Option<String>) -> serde_json::Value {
    let l = look.unwrap_or_else(|| "natural".into());
    let u = models::upscale_item(&l);
    serde_json::json!({ "id": u.id, "maker": u.maker, "license": u.license, "license_url": u.license_url, "page": u.page, "size": u.size, "here": upscale::model_here(&l) })
}
/// the before/after: one frame at `t` s upscaled as asked → a PNG the window can show
#[tauri::command]
async fn upscale_preview(path: String, t: f64, opts: upscale::Opts, app: AppHandle) -> R<String> {
    let ff = goblin::find(&store::data_dir()).1.ok_or("FFmpeg isn't there yet")?;
    let png = tokio::task::spawn_blocking(move || upscale::preview(std::path::Path::new(&path), t, &ff, &opts)).await.map_err(err)??;
    let _ = app.asset_protocol_scope().allow_file(&png);
    Ok(png)
}
/// 1.3.23 – the before / after from the frame the player shows: its pixels (RGB, base64) → the upscaled PNG
#[tauri::command]
async fn upscale_preview_frame(rgb: String, w: usize, h: usize, opts: upscale::Opts, app: AppHandle) -> R<String> {
    use base64::Engine;
    let raw = base64::engine::general_purpose::STANDARD.decode(rgb.as_bytes()).map_err(err)?;
    let png = tokio::task::spawn_blocking(move || upscale::preview_rgb(&raw, w, h, &opts)).await.map_err(err)??;
    let _ = app.asset_protocol_scope().allow_file(&png);
    Ok(png)
}
/// make the copy (in the background) – progress as "upscale" events; the result next to the video, in a folder of
/// your own, or in Eagle – with the video's scripts (renamed to fit the copy)
#[tauri::command]
async fn upscale_start(path: String, opts: Option<upscale::Opts>, scripts: Option<Vec<String>>, app: AppHandle) -> R<()> {
    if upscale::RUNNING.swap(true, std::sync::atomic::Ordering::Relaxed) { return Err("an upscale is already running".into()); }
    upscale::CANCEL.store(false, std::sync::atomic::Ordering::Relaxed);
    let done = |e: String| { upscale::RUNNING.store(false, std::sync::atomic::Ordering::Relaxed); e };
    let o = opts.unwrap_or_default();
    let ff = goblin::find(&store::data_dir()).1.ok_or_else(|| done("FFmpeg isn't there yet".into()))?;
    let video = std::path::PathBuf::from(&path);
    let inf = { let (v, f, o2) = (video.clone(), ff.clone(), o.clone()); tokio::task::spawn_blocking(move || upscale::info(&v, Some(&f), &o2)).await.map_err(|e| done(e.to_string()))? };
    if !inf.why_not.is_empty() { return Err(done(inf.why_not)); }
    let (out, eagle) = upscale::target_path(&video, &inf.out_name, &o.dest);
    let scripts = scripts.unwrap_or_default();
    let a2 = app.clone();
    tokio::spawn(async move {
        let (v, o2, f, a3, o3) = (video.clone(), out.clone(), ff.clone(), a2.clone(), o.clone());
        let r = tokio::task::spawn_blocking(move || upscale::run(&v, &o2, &f, &o3, |p| { let _ = a3.emit("upscale", p); })).await.map_err(|e| e.to_string()).and_then(|x| x);
        let mut p = upscale::Progress::default();
        match r {
            Ok(()) => {
                p.state = "done".into(); p.out = out.to_string_lossy().into_owned();
                // the scripts come along – same timing, a name that pairs with the copy
                let old_stem = video.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                let new_stem = out.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                let copies: Vec<std::path::PathBuf> = scripts.iter().map(std::path::PathBuf::from).filter(|s| s.is_file()).filter_map(|s| {
                    let to = out.with_file_name(upscale::script_name(&s, &old_stem, &new_stem));
                    std::fs::copy(&s, &to).ok().map(|_| to)
                }).collect();
                if eagle {
                    let name = new_stem.clone();
                    if library::eagle_add_beside(&video, &out, &name).await {
                        p.state = "done-eagle".into();
                        for c in &copies { let n = c.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string(); let _ = library::eagle_add_beside(&video, c, &n).await; }
                        tokio::time::sleep(std::time::Duration::from_secs(3)).await;   // Eagle copies them in first
                        let _ = std::fs::remove_file(&out); for c in &copies { let _ = std::fs::remove_file(c); }
                    }
                }
            }
            Err(e) => { p.state = if e == "stopped" { "stopped".into() } else { "error".into() }; p.error = e; }
        }
        log::info!("[upscale] {} → {} ({})", video.display(), out.display(), p.state);
        let _ = a2.emit("upscale", &p);
        upscale::RUNNING.store(false, std::sync::atomic::Ordering::Relaxed);
    });
    Ok(())
}
/// 1.4.4 – another axis of the video's script, from its own file (Clip.suck.funscript …) – None when there's none
#[tauri::command]
fn funscript_axis(video_path: String, axis: String) -> Option<Vec<(f64, f64)>> {
    if !axis.chars().all(|c| c.is_ascii_alphanumeric()) || axis.is_empty() { return None; }
    let p = std::path::Path::new(&video_path).with_extension(format!("{axis}.funscript"));
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()?;
    let mut a = engine::stroke_actions(&v);
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    (!a.is_empty()).then_some(a)
}

/// 1.4.2 – the air pump: the level the music wants (every second while a video plays, 0 = let go) – the toy's switch and
/// top level and the AirGate's rules apply (toy.rs). Returns the level the pump has now.
#[tauri::command]
fn toy_air(level: i32, st: State<'_, AppState>) -> i32 { st.toys.air(level); st.toys.air_now() }

/// 1.3.26 – "Rename them…": steamyscripts with an older name → the name they'd get now (Eagle items stay as they are –
/// steamytoy doesn't rename inside Eagle). (old, new, why it stays – "" = it can be renamed)
#[tauri::command]
fn names_check(st: State<'_, AppState>) -> Vec<(String, String, String)> {
    let mut out = vec![];
    for (_, slot, path, video_path, vname) in st.db.all_autos() {
        let p = std::path::Path::new(&path);
        if !p.is_file() || p.parent().is_some_and(|d| d.extension().is_some_and(|e| e == "info")) { continue; }
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        // the main one under the video's own name ("Works in other players"), and "– Wild" kept versions: as they are
        if std::path::Path::new(&video_path).with_extension("funscript").to_string_lossy().eq_ignore_ascii_case(&path) || stem.contains(" – ") { continue; }
        let vstem = std::path::Path::new(&video_path).file_stem().and_then(|s| s.to_str()).unwrap_or(&vname).to_string();
        let (kind, pro): (String, bool) = match autoscript::kind_of_file(p) { Some((k, pr)) => (k.to_string(), pr), None => (autoscript::kind_of_slot(&slot).to_string(), autoscript::slot_is_pro(&slot)) };
        let dir = p.parent().unwrap_or(std::path::Path::new(""));
        let want = dir.join(autoscript::fit_name(dir, &vstem, &autoscript::name_tail(&kind, pro)));
        if want.to_string_lossy().eq_ignore_ascii_case(&path) { continue; }
        let why = if want.exists() { "a file with the new name is there already" } else { "" };
        if !out.iter().any(|(o, _, _): &(String, String, String)| o.eq_ignore_ascii_case(&path)) { out.push((path.clone(), want.to_string_lossy().into_owned(), why.to_string())); }
    }
    out.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    out
}
/// 1.3.26 – rename them (old → new), with a list kept so Undo can put the names back. Returns how many.
#[tauri::command]
fn names_rename(items: Vec<(String, String)>, st: State<'_, AppState>) -> R<usize> {
    let mut done: Vec<(String, String)> = vec![];
    for (old, new) in items {
        let (o, n) = (std::path::Path::new(&old), std::path::Path::new(&new));
        if !o.is_file() || n.exists() || !autoscript::is_ours(o) { continue; }
        if std::fs::rename(o, n).is_ok() { let _ = st.db.rename_script(&old, &new); done.push((old, new)); }
    }
    if !done.is_empty() {
        let dir = store::data_dir().join("renamed steamyscripts");
        let _ = std::fs::create_dir_all(&dir);
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        std::fs::write(dir.join(format!("{stamp}.json")), serde_json::to_string_pretty(&done).map_err(err)?).map_err(err)?;
    }
    Ok(done.len())
}
/// 1.3.26 – Undo the last renaming: (how many back, how many the last list had; 0/0 = nothing to undo)
#[tauri::command]
fn names_undo(st: State<'_, AppState>) -> R<(usize, usize)> {
    let dir = store::data_dir().join("renamed steamyscripts");
    let mut logs: Vec<std::path::PathBuf> = std::fs::read_dir(&dir).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect()).unwrap_or_default();
    logs.sort();
    let Some(last) = logs.pop() else { return Ok((0, 0)) };
    let list: Vec<(String, String)> = serde_json::from_str(&std::fs::read_to_string(&last).map_err(err)?).map_err(err)?;
    let mut n = 0;
    for (old, new) in &list {
        let (o, nw) = (std::path::Path::new(old), std::path::Path::new(new));
        if nw.is_file() && !o.exists() && std::fs::rename(nw, o).is_ok() { let _ = st.db.rename_script(new, old); n += 1; }
    }
    let _ = std::fs::remove_file(&last);
    Ok((n, list.len()))
}
/// 1.3.26 – is there a renaming to undo?
#[tauri::command]
fn names_can_undo() -> bool {
    std::fs::read_dir(store::data_dir().join("renamed steamyscripts")).map(|r| r.flatten().any(|e| e.path().extension().is_some_and(|x| x == "json"))).unwrap_or(false)
}
/// 1.3.26 – your own name word: can it be used? ("" = yes, else why not)
#[tauri::command]
fn names_word_ok(word: String) -> String {
    if autoscript::word_taken(&word) { format!("“{}” is taken – steamytoy uses it itself.", word.trim()) } else { String::new() }
}

/// 1.3.25 – steamylib's queue (user: "So i can just drag clips in and let them generate while i sleep"): a video by its
/// path – its key, name and library row, and the steamyscript versions it has already ("vibrate", "stroke+pro" …)
#[tauri::command]
async fn queue_resolve(path: String, app: AppHandle, st: State<'_, AppState>) -> R<serde_json::Value> {
    let info = library::resolve(&path, &st.db).await;
    let _ = app.asset_protocol_scope().allow_file(&info.video_path);
    let slots: Vec<String> = auto_versions(&st, &info).iter()
        .filter(|(_, p)| std::path::Path::new(p).is_file())
        .map(|(k, p)| autoscript::slot(k, p)).collect();
    Ok(serde_json::json!({ "info": info, "slots": slots }))
}
/// 1.3.25 – Windows stays awake while a queue runs (the screen may still go dark): every 30 s the idle timer starts
/// over, as long as `on`. Nothing is changed in Windows' settings – it ends with the queue or with steamytoy.
static AWAKE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
#[tauri::command]
fn keep_awake(on: bool) {
    AWAKE.store(on, std::sync::atomic::Ordering::Relaxed);
    static START: std::sync::Once = std::sync::Once::new();
    START.call_once(|| { std::thread::spawn(|| loop {
        #[cfg(windows)]
        if AWAKE.load(std::sync::atomic::Ordering::Relaxed) {
            unsafe { windows::Win32::System::Power::SetThreadExecutionState(windows::Win32::System::Power::ES_SYSTEM_REQUIRED); }
        }
        std::thread::sleep(std::time::Duration::from_secs(30));
    }); });
}
#[tauri::command]
fn upscale_cancel() { upscale::CANCEL.store(true, std::sync::atomic::Ordering::Relaxed); }
/// show a finished copy in Explorer (only an upscaled copy steamytoy made)
#[tauri::command]
fn upscale_reveal(path: String) -> R<()> {
    let p = std::path::Path::new(&path);
    if !p.is_file() || !p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.contains("(upscaled ")) { return Err("not an upscaled copy".into()); }
    std::process::Command::new("explorer.exe").arg(format!("/select,{}", p.display())).spawn().map_err(err)?;
    Ok(())
}
/// steamy4k's "Shut down when done": Windows shuts down in 60 s (shutdown /a – or the window's Cancel – stops it).
/// (1.3.25: steamylib's queue too – `what` names the queue in Windows' note)
#[tauri::command]
fn upscale_shutdown(cancel: bool, what: Option<String>) -> R<()> {
    let mut c = std::process::Command::new("shutdown.exe");
    let note = format!("steamytoy: the {} queue is done – shutting down in 60 s", what.as_deref().unwrap_or("steamy4k"));
    if cancel { c.arg("/a"); } else { c.args(["/s", "/t", "60", "/c", note.as_str()]); }
    c.spawn().map_err(err)?;
    Ok(())
}

/// 1.3.15: the interface size (Settings → Playback → Screen) – the whole window zooms like a browser page, so the
/// layout stays as it is, only bigger (user on the 4K TV: the editor was "tiny")
#[tauri::command]
fn ui_zoom(scale: f64, window: tauri::WebviewWindow) -> R<()> {
    window.set_zoom(scale.clamp(0.75, 3.0)).map_err(|e| e.to_string())
}
/// 1.3.15: the video's real frame rate (steamyedit's ←/→ step exactly one of its frames) – None: measure it while it plays
#[tauri::command]
async fn video_fps(path: String) -> R<Option<f64>> {
    Ok(tokio::task::spawn_blocking(move || {
        let ff = goblin::find(&store::data_dir()).1;
        vfps::video_fps(std::path::Path::new(&path), ff.as_deref())
    }).await.ok().flatten())
}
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
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (wave_low, wave_full) = edit_wave(&env);
        let (beats, sections) = rhythm::beat_grid(&env, &params).unwrap_or_default();
        EditGrid { beats, sections, wave_low, wave_full }
    }).await.map_err(err)?;
    Ok(Some(r))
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
        st.engine.player_set_script(Funscript::from_actions(a), None);
    }
    Ok(())
}

/// A funscript file with these points: the original file's other fields stay (title, metadata …), positions are
/// written as they are now (an "inverted" file was turned around when it was read – it isn't any more).
fn write_edited(path: &std::path::Path, actions: &[(f64, f64)], base: Option<serde_json::Value>) -> anyhow::Result<()> {
    let mut json = base.filter(|v| v.is_object()).unwrap_or_else(|| serde_json::json!({ "version": "1.0", "range": 100 }));
    let acts: Vec<serde_json::Value> = actions.iter().map(|(t, p)| serde_json::json!({ "at": *t as i64, "pos": *p as i64 })).collect();
    json["actions"] = serde_json::Value::Array(acts.clone());
    json["inverted"] = serde_json::Value::Bool(false);
    // (1.4.3) a 2.0 / 1.1 file: its stroke channel / L0 axis gets the same points (the top-level actions are what
    // one-axis players read, the channel what multi-axis ones read – they'd disagree otherwise)
    for k in ["stroke", "L0"] { if json["channels"][k].is_object() { json["channels"][k]["actions"] = serde_json::Value::Array(acts.clone()); } }
    if let Some(axes) = json["axes"].as_array_mut() {
        for a in axes.iter_mut() { if a["id"].as_str().is_some_and(|i| i.eq_ignore_ascii_case("L0")) { a["actions"] = serde_json::Value::Array(acts.clone()); } }
    }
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
    if st.engine.player_loaded() { st.engine.player_set_script(Funscript::from_actions(a), None); }
    Ok(EditSaved { path, backup: Some(backup.to_string_lossy().into_owned()) })
}

/// 1.8.0 – a funscript's version for vibrators, as Clip.vib.funscript beside the video. Never over a file that's there, and
/// nothing is put into an Eagle library's folders.
#[tauri::command]
async fn vib_save(video_path: String, actions: Vec<(f64, f64)>) -> R<String> {
    let a = edit_clean(actions)?;
    if a.len() < 2 || a.iter().all(|x| x.1 < 1.0) { return Err("There's nothing in this funscript a vibrator could play.".into()); }
    let vp = std::path::Path::new(&video_path);
    if !vp.is_file() { return Err("The video isn't there any more.".into()); }
    if library::is_eagle_video(&video_path) { return Err("Not for videos in an Eagle library.".into()); }
    let p = vp.with_extension("vib.funscript");
    let json = serde_json::json!({ "version": "1.0", "range": 100, "inverted": false,
        "metadata": { "description": "For vibrators. Made by steamytoy from the funscript with the same name.", "steamyvib": true },
        "actions": a.iter().map(|(t, v)| serde_json::json!({ "at": *t as i64, "pos": *v as i64 })).collect::<Vec<_>>() });
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&p).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => "This video has a version for vibrators already (Name.vib.funscript). Rename or delete it first.".to_string(),
        _ => format!("Couldn't save it next to the video: {e}"),
    })?;
    if let Err(e) = f.write_all(json.to_string().as_bytes()) { drop(f); let _ = std::fs::remove_file(&p); return Err(format!("Couldn't save it: {e}")); }
    Ok(p.to_string_lossy().into_owned())
}

/// 1.8.0 – the problem report as text (the window shows it, nothing is sent)
#[tauri::command]
async fn problem_report(app: AppHandle, st: State<'_, AppState>) -> R<String> {
    let names: Vec<String> = ["USERNAME", "COMPUTERNAME"].iter().filter_map(|k| std::env::var(k).ok())
        .chain(std::env::var("USERPROFILE").ok().and_then(|p| std::path::Path::new(&p).file_name().map(|n| n.to_string_lossy().into_owned()))).collect();
    let pro = if models::ready() { "steamygen Pro: set up" } else { "steamygen Pro: not set up" };
    Ok(report::make(&st.toys.status(), &privacy::log_dir(&app), &names, pro))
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
/// 1.3.6: the sync & speed test tries faster sending (Some) or goes back to what's saved for the toy (None)
#[tauri::command]
fn toy_fast_test(on: Option<bool>, st: State<'_, AppState>) { st.engine.set_fast_test(on); }

/// 1.3.2: the speed test – hits at `per_s` a second (calib_stop ends it)
#[tauri::command]
async fn rate_test_start(per_s: f64, st: State<'_, AppState>) -> R<()> {
    st.engine.rate_test_start(per_s);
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
async fn player_sync(playing: bool, ms: f64, rate: f64, loop_ms: Option<f64>, edit: Option<bool>, st: State<'_, AppState>) -> R<Option<f64>> {
    Ok(st.engine.player_sync(playing, ms, rate, loop_ms.unwrap_or(0.0), edit.unwrap_or(false)))
}

/// The timer for videos (1.6.0): more minutes, or 0 = the whole time again. The seconds left.
#[tauri::command]
async fn player_timer_more(min: f64, st: State<'_, AppState>) -> R<Option<f64>> {
    Ok(st.engine.player_timer_more(min))
}

/// The window's answer to "are you there?" (event "alive", 1.4.14)
#[tauri::command]
async fn window_alive(st: State<'_, AppState>) -> R<()> {
    st.engine.window_alive();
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

/// The window's first size in real pixels: 1600 x 960 at the screen's scale, at most 94 % of the free screen.
fn first_size(free_w: u32, free_h: u32, scale: f64) -> (u32, u32) {
    let fit = |want: f64, free: u32| (want * scale).min(free as f64 * 0.94).round() as u32;
    (fit(1600.0, free_w), fit(960.0, free_h))
}

#[test]
fn the_first_window_fits_the_screen() {
    assert_eq!(first_size(2560, 1392, 1.0), (1600, 960));   // 1440p
    assert_eq!(first_size(3840, 2088, 1.5), (2400, 1440));  // 4K at 150 %
    assert_eq!(first_size(1920, 1032, 1.0), (1600, 960));   // 1080p
    assert_eq!(first_size(1920, 1020, 1.25), (1805, 959));  // a 1080p laptop at 125 %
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
    // a test profile: the window's storage (localStorage, cache) in its folder too – WebView2 takes this over the default
    if let Some(p) = store::profile() {
        let w = p.join("webview");
        let _ = std::fs::create_dir_all(&w);
        // SAFETY: at the very start, before any other thread exists
        unsafe { std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &w); }
    }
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
                    tauri_plugin_log::Target::new(match store::profile() {
                        Some(p) => tauri_plugin_log::TargetKind::Folder { path: p.join("logs"), file_name: None },
                        None => tauri_plugin_log::TargetKind::LogDir { file_name: None },
                    }),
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
            take_over_pro_results(&data_dir);
            let settings = Arc::new(SettingsStore::load(&data_dir));
            let db = Arc::new(Db::open(&data_dir)?);
            // a new-user test that kept the library (desk/new-user-test.ps1): per-video settings and history go
            if store::profile().is_some() && std::env::var("STEAMYTOY_PROFILE_RESET").is_ok_and(|v| v == "1") {
                if let Err(e) = db.forget_per_video() { log::warn!("[profile] couldn't reset the per-video settings: {e}"); }
            }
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
                // 1.4.16 (user: "we should probably make the screen a bit bigger"): 1600 x 960 to begin with, smaller when the
                // screen is. A window still exactly at the old first size (1280 x 800, never resized) gets the new one too.
                let scale = w.scale_factor().unwrap_or(1.0);
                let old_first = (ws.w as f64 - 1280.0 * scale).abs() < 2.0 && (ws.h as f64 - 800.0 * scale).abs() < 2.0;
                if ws.w < 1024 || ws.h < 680 || old_first {
                    if let Ok(Some(m)) = w.current_monitor().map(|m| m.or_else(|| w.primary_monitor().ok().flatten())) {
                        let a = m.work_area();
                        let (nw, nh) = first_size(a.size.width, a.size.height, m.scale_factor());
                        let _ = w.set_size(tauri::PhysicalSize::new(nw, nh));
                        let _ = w.set_position(tauri::PhysicalPosition::new(
                            a.position.x + (a.size.width as i32 - nw as i32) / 2, a.position.y + (a.size.height as i32 - nh as i32) / 2));
                    }
                } else {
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
            save_thumb, set_duration, pick_folder, allow_file, open_video, attach_script, player_sync, player_timer_more, window_alive, player_params,
            edit_grid, video_fps, ui_zoom, upscale_info, upscale_get_model, upscale_model_row, upscale_preview, upscale_preview_frame, upscale_start, upscale_cancel, upscale_reveal, queue_resolve, keep_awake, toy_air, funscript_axis, sound_check, pro_ready, names_check, names_rename, names_undo, names_can_undo, names_word_ok, upscale_shutdown, edit_preview, vib_save, problem_report, edit_save, edit_save_as, edit_save_to, toy_try_vibe, toy_try_stroke, library_check, read_sound, goblin_status, goblin_pick, goblin_run, pro_watch, ai_boxes, ai_boxes_stop, pro_changes, pro_cancel, pro_beats, pro_engines, pro_check, pro_models_download, pro_models_stop, pro_speedtest, edit_auto, edit_delete, hand_backup, hand_restore, autogen_delete, autogen_gen, pro_detect, edit_live,
            player_close, library_dirs, library_move, library_bring, library_new_dir, library_rename_dir, library_move_dir, library_remove_dir, library_undo, library_can_undo, library_files_stop, library_reveal, library_drag_out, paths_are_dirs, calib_start, rate_test_start, toy_fast_test, calib_stop, audio_start, audio_stop, audio_params, audio_devices, set_fav, set_tags, set_hidden, library_fill_stats, library_eagle_trees, autogen_build, autogen_tune, autogen_save, autogen_cached, autogen_map, script_choose, script_choice_set, player_calm, autogen_keep, fill_gaps, auto_switch, update_info, check_update, style_export, style_import, export_settings, import_settings, win_minimize, win_toggle_max, win_close, win_drag, win_fullscreen,
            privacy::data_info, privacy::data_clear, privacy::open_link, privacy::links
        ])
        .build(tauri::generate_context!())
        .expect("error while building steamytoy")
        .run(|app, ev| {
            if let RunEvent::ExitRequested { .. } = ev {
                let st = app.state::<AppState>();
                st.engine.stop_all();
                // steamytoy Pro: JoyCaption's server must not outlive the app (it holds ~9 GB of graphics memory)
                if caption::available() { caption::end_leftovers(); }
                if let Some(ws) = st.window.lock().clone() {
                    st.settings.update(|s| s.window = ws);
                }
                // stop the toy and end the Bluetooth scan cleanly before the process goes away
                let toys = st.toys.clone();
                tauri::async_runtime::block_on(async move { toys.shutdown().await });
                // 1.4.14: seen once in a test (cause unknown): the process stayed behind, invisible – and no new steamytoy
                // could start (only one runs at a time). The toy is off and Bluetooth is let go here, so end it by force
                #[cfg(windows)]
                std::thread::spawn(|| {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    log::warn!("steamytoy didn't end by itself – ended");
                    use windows_sys::Win32::System::Threading::{GetCurrentProcess, TerminateProcess};
                    unsafe { TerminateProcess(GetCurrentProcess(), 0); }
                });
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
