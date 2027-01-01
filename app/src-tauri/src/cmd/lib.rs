// 1.67.0: the commands of 02 steamylib: the library and its files (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ library

/// (1.180.0, TODO 231) what lies in the folders of the library, each folder looked at once per list: asking Windows for nine files per clip one
/// by one took most of the list's time. A file's date and size come with it, so a script that didn't change isn't opened
#[derive(Default)]
struct Folders(std::collections::HashMap<std::path::PathBuf, Option<std::collections::HashMap<String, (i64, u64)>>>, std::collections::HashMap<std::path::PathBuf, std::collections::HashSet<String>>);
impl Folders {
    fn file(&mut self, p: &std::path::Path) -> Option<(i64, u64)> {
        let (dir, name) = (p.parent()?, p.file_name()?.to_string_lossy().to_lowercase());
        if !self.0.contains_key(dir) { self.0.insert(dir.to_path_buf(), Self::look(dir)); }
        match self.0.get(dir)? { Some(l) => l.get(&name).copied(), None => std::fs::metadata(p).ok().filter(|m| m.is_file()).map(|m| Self::stamp(&m)) }
    }
    /// (1.213.0) is there an exported Fix beside this video: "Clip - Fix v7 - vibrator.steamyscript"
    fn fixed(&mut self, video: &std::path::Path) -> bool {
        let (Some(dir), Some(stem)) = (video.parent(), video.file_stem().map(|s| s.to_string_lossy().to_lowercase())) else { return false };
        if !self.1.contains_key(dir) {
            self.file(video);
            let l = self.0.get(dir).and_then(|l| l.as_ref()).map(|l| l.keys().filter(|n| crate::sfile::is_steamy_name(n)).filter_map(|n| crate::sfile::split_name(crate::sfile::strip_ext(n)).filter(|s| s.way == "fix").map(|s| s.clip.to_string())).collect()).unwrap_or_default();
            self.1.insert(dir.to_path_buf(), l);
        }
        self.1.get(dir).is_some_and(|l| l.contains(&stem))
    }
    fn look(dir: &std::path::Path) -> Option<std::collections::HashMap<String, (i64, u64)>> {
        let l = match std::fs::read_dir(dir) { Ok(l) => l, Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(Default::default()), Err(_) => return None };
        Some(l.flatten().filter_map(|e| { let m = e.metadata().ok()?; let m = if m.file_type().is_symlink() { std::fs::metadata(e.path()).ok()? } else { m };
            m.is_file().then(|| (e.file_name().to_string_lossy().to_lowercase(), Self::stamp(&m))) }).collect())
    }
    fn stamp(m: &std::fs::Metadata) -> (i64, u64) {
        (m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_nanos() as i64).unwrap_or(0), m.len())
    }
}
/// (1.99.2) an exported fix that went beside a file that was there: "Clip (2).funscript"
fn fixed2(r: &VideoRow, to: &str, at: &mut Folders) -> bool {
    !r.video_path.is_empty() && { let v = std::path::Path::new(&r.video_path); (at.fixed(v) && !fix::beside(v, to).is_empty()) || v.file_stem().and_then(|s| s.to_str()).is_some_and(|s|
        at.file(&v.with_file_name(format!("{s} (2).{}funscript", if to == "vibrate" { "vib." } else { "" }))).is_some()) && !fix::beside(v, to).is_empty() }
}
/// (1.179.0, a tester: "Not Responding" at the first start) reads every script of the library the first time: never in the window's own thread,
/// where it stood still until the last file was read. The same for the two below: a folder on a drive that's off takes many seconds to say so.
#[tauri::command]
pub(crate) async fn library_list(st: State<'_, AppState>) -> R<Vec<VideoRow>> {
    let db = st.db.clone();
    tauri::async_runtime::spawn_blocking(move || list_rows(&db)).await.map_err(err)?
}
fn list_rows(db: &store::Db) -> R<Vec<VideoRow>> {
    let t0 = std::time::Instant::now();
    let mut rows = db.list().map_err(err)?;
    let mut at = Folders::default();
    let was = db.hands(HAND_RULE);
    // the handmade scripts of each clip: its own, and the one for vibrators beside it. What's known from before isn't opened; the rest four at a time
    let vib = |r: &VideoRow| (!r.video_path.is_empty()).then(|| std::path::Path::new(&r.video_path).with_extension("vib.funscript"));
    let mut hands: std::collections::HashMap<String, store::Hand> = Default::default();
    let mut new: Vec<(String, std::path::PathBuf, (i64, u64))> = vec![];
    for r in rows.iter().filter(|r| !r.auto && !r.script_path.is_empty()) {
        for p in std::iter::once(std::path::PathBuf::from(&r.script_path)).chain(vib(r)) {
            let (key, Some(is)) = (p.to_string_lossy().to_lowercase(), at.file(&p)) else { continue };
            match was.get(&key).filter(|h| (h.0, h.1) == is) { Some(h) => { hands.insert(key, *h); } None => new.push((key, p, is)) }
        }
    }
    if !new.is_empty() {
        let got: Vec<(String, store::Hand)> = std::thread::scope(|s| new.chunks(new.len().div_ceil(4)).map(|part| s.spawn(move ||
            part.iter().map(|(k, p, is)| (k.clone(), (is.0, is.1, hand_vib(p)))).collect::<Vec<_>>())).collect::<Vec<_>>().into_iter().flat_map(|t| t.join().unwrap_or_default()).collect());
        hands.extend(got);
    }
    if let Err(e) = db.set_hands(HAND_RULE, &hands, &was) { log::warn!("[library] what the scripts are for could not be kept: {e}"); }
    // 1.46.3 – the steamyfixscripts in steamytoy's own folder (the user: Kaleka "was already a fix" but its tile said Funscript)
    for r in rows.iter_mut().filter(|r| !r.auto && !r.script_path.is_empty()) {
        // (1.66.19, the user: "Already created pmvs are not getting displayed as fix correctly"): a fix for vibrators beside the video
        // (Clip.vib.funscript with steamyfix's card) counts too, also when the plain Clip.funscript is the row's script
        let vib = vib(r);
        let beside = vib.as_ref().is_some_and(|v| at.file(v).is_some() && fix::card(v).is_some());
        let mut own = |k: &str| fix::own_if(&r.key, k, |p| at.file(p).is_some()).filter(|p| !fix::held(p));
        let mine = [own("vibrate"), own("stroke")];
        r.fixed = ["vibrate", "stroke"].into_iter().enumerate().filter(|(i, k)| mine[*i].is_some() || (*k == "vibrate" && beside) || fixed2(r, k, &mut at)).map(|(_, k)| k).collect::<Vec<_>>().join(",");
        // (1.178.0) which version of Fix made them
        r.fixed_svs = r.fixed.split(',').filter(|k| !k.is_empty()).filter_map(|k| mine[(k == "stroke") as usize].clone().or_else(|| fix::beside(std::path::Path::new(&r.video_path), k).into_iter().next()))
            .filter_map(|p| fix::version(&p)).collect::<Vec<_>>().join(",");
        // (1.84.0, Next 57, the user: "how do i know which one was handmade for vibrator and which one for stroker?") the tag's two icons
        let hand: Vec<Option<bool>> = std::iter::once(std::path::PathBuf::from(&r.script_path)).chain(vib).filter_map(|p| hands.get(&p.to_string_lossy().to_lowercase())).map(|h| h.2).collect();
        r.fun_kinds = [("vibrate", true), ("stroke", false)].into_iter().filter(|(_, vib)| hand.contains(&Some(*vib))).map(|(k, _)| k).collect::<Vec<_>>().join(",");
    }
    let rows = twins::merged(rows);   // (1.90.0: the same video in two folders is one tile)
    if t0.elapsed().as_millis() > 1000 { log::info!("[library] the list took {:.1} s for {} videos", t0.elapsed().as_secs_f32(), rows.len()); }
    Ok(rows)
}

/// 1.84.0 – a handmade funscript: made for vibrators (true) or for strokers (false)? None = one of steamytoy's own, or a steamyfixscript.
/// (1.180.0: the file is opened once for it, before five times, and the library keeps the answer in its database until the file changes.)
/// **Changed how it's judged (`vib_in`, `handmade_in`)? One more here**, or the old answers stay
const HAND_RULE: i64 = 1;
pub(crate) fn hand_vib(path: &std::path::Path) -> Option<bool> {
    let v = crate::sfile::read(path);
    if v.as_ref().is_some_and(|v| autoscript::ours_in(v) || fix::card_in(v).is_some()) { return None; }
    Some(vib_in(path, v.as_ref()))
}

/// One thing the script check found (0.22.0).
#[derive(Serialize)]
pub(crate) struct ScriptIssue {
    pub(crate) id: i64,
    pub(crate) name: String,
    /// "missing" | "broken" | "long" | "short" | "shared" | "copy"
    pub(crate) kind: String,
    pub(crate) detail: String,
}

/// steamylib's script check: funscripts that can't belong to their video (much longer, or ending far too early), files
/// that are gone or can't be read, and one script used by several videos (the same file, or the same moves). Only reads.
#[tauri::command]
pub(crate) async fn library_check(st: State<'_, AppState>) -> R<Vec<ScriptIssue>> {
    let rows = st.db.clips().map_err(err)?;
    tauri::async_runtime::spawn_blocking(move || check_scripts(&rows)).await.map_err(err)
}
pub(crate) fn check_scripts(rows: &[VideoRow]) -> Vec<ScriptIssue> {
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
pub(crate) async fn library_resync(app: AppHandle, st: State<'_, AppState>) -> R<library::ScanSummary> {
    let _one = files::LOCK.lock().await;   // (1.5.0: not while files are moved)
    let _ = app.emit("library-busy", true);
    allow_library_dirs(&app, &st);   // (1.24.0: before the first tile is shown – its picture was refused)
    // tell the window what is being read and how many videos were found – a few times a second
    let (app2, last) = (app.clone(), Mutex::new(None::<std::time::Instant>));
    let progress = move |what: &str, found: usize| {
        let mut l = last.lock();
        if l.map(|t| t.elapsed().as_millis() < 200).unwrap_or(false) { return; }
        *l = Some(std::time::Instant::now());
        let _ = app2.emit("library-progress", serde_json::json!({ "what": what, "found": found }));
    };
    // (1.24.0) reads thousands of files: never on a worker other things wait for
    let (settings, db, data) = (st.settings.clone(), st.db.clone(), st.data_dir.clone());
    let sum = tauri::async_runtime::spawn_blocking(move || { let s = tauri::async_runtime::block_on(library::scan(&settings, &db, &progress)); keeper::tidy(&db, &data, false); s }).await.map_err(err);
    allow_library_dirs(&app, &st);
    let _ = app.emit("library-busy", false);
    sum
}

// ---- 1.5.0: steamylib like the Explorer – files.rs does the work
/// One change to files, off the window's thread. Waits for a sync that's running, but not for long.
pub(crate) async fn file_job<T: Send + 'static>(app: &AppHandle, f: impl FnOnce(&files::Ctx, files::Tell) -> R<T> + Send + 'static) -> R<T> {
    let _one = tokio::time::timeout(std::time::Duration::from_secs(15), files::LOCK.lock()).await
        .map_err(|_| "The library is syncing right now. Try again when it's done.".to_string())?;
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
pub(crate) async fn library_dirs(st: State<'_, AppState>) -> R<Vec<files::RootDirs>> {
    let roots = st.settings.get().library.folders;
    tauri::async_runtime::spawn_blocking(move || files::dirs_of(&roots)).await.map_err(err)
}
#[tauri::command]
pub(crate) async fn library_move(keys: Vec<String>, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, t| files::move_videos(c, &keys, &dest, t)).await }
#[tauri::command]
pub(crate) async fn library_bring(paths: Vec<String>, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, t| files::bring(c, &paths, &dest, t)).await }
#[tauri::command]
pub(crate) async fn library_new_dir(parent: String, name: String, app: AppHandle) -> R<String> { file_job(&app, move |c, _| files::new_dir(c, &parent, &name)).await }
#[tauri::command]
pub(crate) async fn library_rename_dir(path: String, name: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, _| files::rename_dir(c, &path, &name)).await }
/// (1.74.0) one video gets a new name, with its scripts (steamyexport's name notice)
#[tauri::command]
pub(crate) async fn library_rename_video(key: String, name: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, _| files::rename_video(c, &key, &name)).await }
#[tauri::command]
pub(crate) async fn library_move_dir(path: String, dest: String, app: AppHandle) -> R<files::Done> { file_job(&app, move |c, _| files::move_dir(c, &path, &dest)).await }
#[tauri::command]
pub(crate) async fn library_remove_dir(path: String, app: AppHandle) -> R<()> { file_job(&app, move |c, _| files::remove_dir(c, &path)).await }
#[tauri::command]
pub(crate) async fn library_undo(app: AppHandle) -> R<files::Done> { file_job(&app, files::undo).await }
#[tauri::command]
pub(crate) fn library_can_undo() -> bool { files::can_undo() }
#[tauri::command]
pub(crate) fn library_files_stop() { files::STOP.store(true, std::sync::atomic::Ordering::Relaxed); }
/// which of the dropped paths are folders
#[tauri::command]
pub(crate) async fn paths_are_dirs(paths: Vec<String>) -> Vec<bool> { paths.iter().map(|p| std::path::Path::new(p).is_dir()).collect() }
/// Show a library video or folder in Explorer
/// (bug hunt F25) what Explorer gets to show one file or folder chosen: the whole path in quotes, as one piece. Before, two of the
/// three places passed it without quotes: a comma or a space in a name could open the wrong folder. A quote can't be part of a
/// Windows path; one that comes in anyway is taken out, so nothing can be added after the path
pub(crate) fn select_arg(p: &std::path::Path) -> String { format!("/select,\"{}\"", p.display().to_string().replace('"', "")) }
/// Show in Explorer, with it chosen (the one way for the library, export and upscale)
pub(crate) fn reveal(p: &std::path::Path) -> R<()> {
    let mut c = std::process::Command::new(crate::winexe::windows("explorer.exe"));
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.raw_arg(select_arg(p)); }
    c.spawn().map_err(err)?;
    Ok(())
}
/// (bug hunt F26) `allow_file` opens one more file to the window's player: only a video. Before, any path was let in – harmless
/// while only steamytoy's own scripts run in the window, but the one door that would turn a text slip into reading any file
pub(crate) fn is_playable(path: &str) -> bool {
    std::path::Path::new(path).extension().and_then(|x| x.to_str()).is_some_and(|x| ["mp4", "m4v", "webm", "mov", "mkv", "avi", "wmv"].contains(&x.to_lowercase().as_str()))
}
#[tauri::command]
pub(crate) async fn library_reveal(path: String, st: State<'_, AppState>) -> R<()> {
    let p = std::path::Path::new(&path);
    if !st.settings.get().library.folders.iter().any(|r| files::rest_of(p, std::path::Path::new(r)).is_some()) { return Err("That isn't in the library".into()); }
    let mut c = std::process::Command::new(crate::winexe::windows("explorer.exe"));
    if p.is_dir() { c.arg(p); } else if p.is_file() {
        return reveal(p);
    } else { return Err("It isn't there any more".into()); }
    c.spawn().map_err(err)?;
    Ok(())
}
/// Videos (by key) dragged out of the window, with their scripts. Comes back when the mouse lets go: true = dropped somewhere.
#[tauri::command]
pub(crate) async fn library_drag_out(keys: Vec<String>, app: AppHandle, st: State<'_, AppState>) -> R<bool> {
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
pub(crate) async fn library_fill_stats(st: State<'_, AppState>) -> R<usize> {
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
                Ok(f) => (f.average_speed(), f.strip(192, (r.duration * 1000.0).max(f.duration_ms()), crate::sfile::toy_of(std::path::Path::new(script)).map(|t| t == "vibrate").unwrap_or_else(|| { let l = script.to_lowercase(); l.ends_with(" vibe.funscript") || l.ends_with(".vib.funscript") }), autoscript::way_of_path(script) == "hero")),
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
pub(crate) async fn set_tags(key: String, tags: Vec<String>, st: State<'_, AppState>) -> R<String> {
    let mut out = String::new();
    for k in st.db.twin_keys(&key) { out = st.db.set_tags(&k, &tags).map_err(err)?; }
    Ok(out)
}

#[tauri::command]
pub(crate) async fn set_hidden(key: String, on: bool, st: State<'_, AppState>) -> R<()> {
    st.db.twin_keys(&key).iter().try_for_each(|k| st.db.set_hidden(k, on)).map_err(err)
}

#[tauri::command]
pub(crate) async fn library_orphans(st: State<'_, AppState>) -> R<Vec<(String, String)>> {
    let db = st.db.clone();
    tauri::async_runtime::spawn_blocking(move || db.orphans().map_err(err)).await.map_err(err)?
}

#[derive(Serialize)]
pub(crate) struct FolderState {
    pub(crate) path: String,
    /// another program's media library, not a video folder: left out (library::is_foreign_library)
    pub(crate) other: bool,
    pub(crate) exists: bool,
}

/// The library folders with what each one is.
#[tauri::command]
pub(crate) async fn library_folders(st: State<'_, AppState>) -> R<Vec<FolderState>> {
    let folders = st.settings.data.read().library.folders.clone();   // (copied: the settings aren't held while a drive thinks)
    tauri::async_runtime::spawn_blocking(move || folders.into_iter().map(|f| {
        let p = std::path::Path::new(&f);
        let (other, exists) = (library::is_foreign_library(p), p.exists());
        FolderState { path: f, other, exists }
    }).collect()).await.map_err(err)
}

#[tauri::command]
pub(crate) async fn save_thumb(key: String, data: String, st: State<'_, AppState>) -> R<String> {
    use base64::Engine as _;
    let b64 = data.split(',').nth(1).unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?;
    // named after the video's key, new name every time (0.28.21: thumbs\<row id>.jpg showed other videos' pictures – a
    // row id is given out again after a rescan, and the window kept the old picture of a file name it had seen)
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let dir = st.data_dir.join("thumbs");
    // ("-l" since 1.76.2: large, in the video's own shape; the ones without it are made again, see queueThumbs)
    let path = dir.join(format!("{:016x}-{ms}-l.jpg", hs.finish()));
    std::fs::write(&path, bytes).map_err(err)?;
    let p = path.to_string_lossy().into_owned();
    let old = st.db.thumb_of(&key);
    st.db.set_thumb(&key, &p).map_err(err)?;
    if let Some(o) = old.filter(|o| !o.is_empty() && *o != p && std::path::Path::new(o).parent() == Some(dir.as_path())) { let _ = std::fs::remove_file(o); }
    Ok(p)
}

#[tauri::command]
pub(crate) async fn set_duration(key: String, secs: f64, st: State<'_, AppState>) -> R<()> {
    for k in st.db.twin_keys(&key) { let _ = st.db.set_duration(&k, secs); }
    Ok(())
}

#[tauri::command]
pub(crate) async fn pick_folder(title: Option<String>, app: AppHandle) -> Option<String> {
    if let Some(p) = store::test_pick() { return Some(p.to_string_lossy().into_owned()); }
    let t = title.unwrap_or_else(|| "Choose a folder with videos and funscripts".into());
    app.dialog().file().set_title(&t).blocking_pick_folder().map(|p| p.to_string())
}

/// 1.19.0 (user: "it should [show] all video files in the folder when you try to add a folder"): Windows' folder window never
/// shows files. This one does; the folder of the video you click is the answer
#[tauri::command]
pub(crate) async fn pick_folder_by_video(app: AppHandle) -> Option<String> {
    if let Some(p) = store::test_pick() { return Some(p.to_string_lossy().into_owned()); }
    let f = app.dialog().file().set_title("Open the folder and click any video in it. The whole folder is added")
        .add_filter("Videos", &library::VIDEO_EXTS).blocking_pick_file()?;
    f.into_path().ok()?.parent().map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
pub(crate) fn allow_file(path: String, app: AppHandle) {
    if !is_playable(&path) { log::warn!("[files] not a video, not opened to the window"); return; }
    let _ = app.asset_protocol_scope().allow_file(&path);
}

pub(crate) fn allow_library_dirs(app: &AppHandle, st: &AppState) {
    let s = st.settings.get();
    let scope = app.asset_protocol_scope();
    let _ = scope.allow_directory(st.data_dir.join("thumbs"), true);
    for f in s.library.folders.iter() {
        let _ = scope.allow_directory(f, true);
    }
}

#[cfg(test)]
mod door_tests {
    use super::*;
    /// bug hunt F25: the path goes to Explorer as one quoted piece, whatever is in the name
    #[test]
    fn explorer_gets_one_quoted_path() {
        assert_eq!(select_arg(std::path::Path::new(r"D:\Videos\a, b (1)\Clip 1.mp4")), r#"/select,"D:\Videos\a, b (1)\Clip 1.mp4""#);
        assert_eq!(select_arg(std::path::Path::new(r#"D:\x" /root,C:\"#)).matches('"').count(), 2);
    }
    /// bug hunt F26: only a video is opened to the window
    #[test]
    fn only_videos_are_opened_to_the_window() {
        for ok in [r"D:\v\Clip 1.mp4", r"D:\v\Clip 1 (upscaled 4K).MKV", "/x/y.webm"] { assert!(is_playable(ok), "{ok}"); }
        for no in [r"C:\Users\x\AppData\Roaming\steamytoy\data\settings.json", r"C:\x\id_rsa", r"D:\v\Clip 1.funscript", ""] { assert!(!is_playable(no), "{no}"); }
    }

    /// 1.180.0 (TODO 231): what each script is for is kept over a restart, follows a changed file, and goes with a script that's gone
    #[test]
    fn hands_are_kept() {
        let dir = std::env::temp_dir().join(format!("steamytoy-hands-{}", std::process::id())); let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let line = |top: usize, notes: &str| format!(r#"{{"metadata":{{"notes":"{notes}"}},"actions":[{}]}}"#, (0..400).map(|i| format!(r#"{{"at":{},"pos":{}}}"#, i * 230, if i % 2 == 1 { top } else { 0 })).collect::<Vec<_>>().join(","));
        let put = |n: &str, t: &str| { std::fs::write(dir.join(n), t).unwrap(); dir.join(n).to_string_lossy().into_owned() };
        let db = store::Db::open(&dir).unwrap();
        for n in ["a", "b", "c"] { put(&format!("{n}.mp4"), "x"); }
        let (a, b, c) = (put("a.funscript", &line(100, "")), put("b.funscript", &line(50, "")), put("c.funscript", &line(100, "")));
        put("c.vib.funscript", &line(100, "Made for Lovense Gush"));
        for (n, s) in [("a", &a), ("b", &b), ("c", &c)] { db.test_video(n, &dir.join(format!("{n}.mp4")).to_string_lossy()); db.set_script_path(n, s); }
        let kinds = |db: &store::Db| { let mut l: Vec<(String, String)> = list_rows(db).unwrap().into_iter().map(|r| (std::path::Path::new(&r.script_path).file_stem().unwrap().to_string_lossy().into_owned(), r.fun_kinds)).collect(); l.sort(); l };
        let first = kinds(&db);
        assert_eq!(first.iter().map(|x| x.1.as_str()).collect::<Vec<_>>(), ["stroke", "vibrate", "vibrate,stroke"]);
        let kept = db.hands(HAND_RULE); assert_eq!(kept.len(), 4, "{kept:?}");
        for p in [&a, &b, &c] { let p = std::path::Path::new(p); let h = kept[&p.to_string_lossy().to_lowercase()]; assert_eq!(h.2, hand_vib(p)); assert_eq!(h.1, std::fs::metadata(p).unwrap().len()); }
        // a wrong answer written by hand comes back: so the file wasn't opened again
        let mut lie = kept.clone(); lie.get_mut(&a.to_lowercase()).unwrap().2 = Some(true); db.set_hands(HAND_RULE, &lie, &kept).unwrap();
        assert_eq!(kinds(&db)[0].1, "vibrate");
        // a changed file is looked at again, an older rule's answers don't count, a script that's gone leaves nothing
        put("a.funscript", &line(100, "changed")); assert_eq!(kinds(&db)[0].1, "stroke");
        assert!(db.hands(HAND_RULE + 1).is_empty());
        std::fs::rename(&a, dir.join("away.txt")).unwrap(); list_rows(&db).unwrap(); assert!(!db.hands(HAND_RULE).contains_key(&a.to_lowercase()));
        drop(db); let _ = std::fs::remove_dir_all(&dir);
    }
}
