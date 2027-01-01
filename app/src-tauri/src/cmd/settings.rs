// 1.67.0: the commands of Settings, the update check, the backup and Delete all steamyscripts (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ state & settings

#[derive(Serialize)]
pub(crate) struct Boot {
    pub(crate) version: String,
    pub(crate) settings: Settings,
    pub(crate) toy: ToyStatus,
    pub(crate) data_dir: String,
    pub(crate) vibe: Option<String>,
    /// the portable version (no installation): no installer's uninstall.exe next to the program
    pub(crate) portable: bool,
    /// a test profile is running (1.1.2) – its folder
    pub(crate) profile: Option<String>,
}

pub(crate) fn is_portable() -> bool {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| !d.join("uninstall.exe").exists())).unwrap_or(false)
}

#[tauri::command]
pub(crate) fn get_state(app: AppHandle, st: State<AppState>) -> Boot {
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
pub(crate) async fn save_settings(settings: Settings, st: State<'_, AppState>) -> R<()> {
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
    // (bug hunt B22) it applies now, but it isn't on the disk: before, nobody heard that the old values come back at the next start
    let p = st.settings.problem();
    if !p.is_empty() { return Err(format!("Your settings couldn’t be saved, so this change is gone when steamytoy closes ({p})")); }
    Ok(())
}

// ------------------------------------------------------------------ update check

#[tauri::command]
pub(crate) async fn update_info(app: AppHandle, st: State<'_, AppState>) -> R<update::UpdateInfo> {
    Ok(update::info(&st.settings, &app.package_info().version.to_string()))
}

/// "Check now" (also when switched off – a click is an OK) and right after switching it on.
#[tauri::command]
pub(crate) async fn check_update(app: AppHandle, st: State<'_, AppState>) -> R<update::UpdateInfo> {
    let v = app.package_info().version.to_string();
    Ok(update::check(&app, &st.settings, &v, true).await)
}

// ------------------------------------------------------------------ delete all steamyscripts (1.59.0)
// The user (2026-12-07): "Make a button in steamytoy options to delete all scripts (but the handmade ones). it needs to be
// robust." · "No it should be 100% delete". Found from the library, steamytoy's own folders and the steamyscript folder;
// each file is checked by what's inside (library::wipe_check) when it's listed and again right before it goes.

#[derive(Serialize, Clone)]
pub(crate) struct WipeItem { pub(crate) path: String, pub(crate) key: String, pub(crate) way: String, pub(crate) size: u64 }
#[derive(Serialize, Default)]
pub(crate) struct WipeList {
    pub(crate) items: Vec<WipeItem>,
    /// steamyscripts that stay: points written by hand / changed in steamyedit
    pub(crate) handmade: usize, edited: usize,
    /// files in steamytoy's "deleted steamyscripts" folder (put aside before 1.59.0), and their size
    pub(crate) bin: usize, bin_size: u64,
    /// (1.62.2) the notes steamytoy keeps about the scripts – what Pro's AI saw (how many videos), Pro's beats, Classic's sound
    /// notes, a JOI's listening, the rename's undo – their files and size. They always go with Delete all (the user: "A "delete"
    /// needs to actually DELETE. if i want to delete all steamyscripts then ALL INFO about it needs to be gone")
    pub(crate) looks: usize, notes: usize, notes_size: u64,
}
/// (1.62.2) steamytoy's own folders of notes about scripts and videos – never a video, never a funscript somebody else made
pub(crate) const NOTE_DIRS: [&str; 5] = ["watch", "beats", "sound-cache", "listening", "renamed steamyscripts"];
pub(crate) fn note_files(data: &std::path::Path) -> Vec<(std::path::PathBuf, u64)> {
    fn walk(d: &std::path::Path, v: &mut Vec<(std::path::PathBuf, u64)>) {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() { walk(&p, v); } else { v.push((p, e.metadata().map(|m| m.len()).unwrap_or(0))); }
        }
    }
    let mut v = vec![];
    for d in NOTE_DIRS { walk(&data.join(d), &mut v); }
    v
}
pub(crate) static WIPING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub(crate) fn wipe_collect(db: &Db, auto_dir: &str) -> WipeList {
    let mut out = WipeList::default();
    let mut seen = std::collections::HashSet::new();
    let mut add = |out: &mut WipeList, path: &std::path::Path, key: &str| {
        if !seen.insert(path.to_string_lossy().to_lowercase()) { return; }
        match library::wipe_check(path) {
            Ok(way) => out.items.push(WipeItem { path: path.to_string_lossy().into_owned(), key: key.to_string(), way: way.to_string(),
                size: std::fs::metadata(path).map(|m| m.len()).unwrap_or(0) }),
            Err("handmade") => out.handmade += 1,
            Err("edited") => out.edited += 1,
            Err(_) => {}
        }
    };
    for (key, _, path, _, _) in db.all_autos() { add(&mut out, std::path::Path::new(&path), &key); }
    if let Ok(rows) = db.list() {
        for r in &rows {
            if !r.script_path.is_empty() { add(&mut out, std::path::Path::new(&r.script_path), &r.key); }
            if !r.video_path.is_empty() { add(&mut out, &std::path::Path::new(&r.video_path).with_extension("vib.funscript"), &r.key); }   // a steamyfixscript next to the video
        }
    }
    for p in fix::own_all() { add(&mut out, &p, ""); }
    // steamytoy's own steamyscript folder and the one picked in Settings (a few levels down) – steamyscripts the library lost
    fn walk(d: &std::path::Path, depth: u8, v: &mut Vec<std::path::PathBuf>) {
        let Ok(r) = std::fs::read_dir(d) else { return };
        for e in r.flatten() {
            let p = e.path();
            if p.is_dir() { if depth > 0 { walk(&p, depth - 1, v); } } else if crate::sfile::is_script(&p) { v.push(p); }
        }
    }
    let mut more = vec![];
    walk(&autoscript::fallback_dir(), 3, &mut more);
    walk(&autoscript::drafts_dir(), 1, &mut more);   // (1.68.0) the drafts, and the exported ones kept aside
    if !auto_dir.trim().is_empty() { walk(std::path::Path::new(auto_dir.trim()), 3, &mut more); }
    for p in more { add(&mut out, &p, ""); }
    if let Ok(r) = std::fs::read_dir(library::deleted_dir()) {
        for e in r.flatten().filter(|e| e.path().is_file() && crate::sfile::is_script(&e.path())) {
            out.bin += 1; out.bin_size += e.metadata().map(|m| m.len()).unwrap_or(0);
        }
    }
    out
}

pub(crate) async fn wipe_list_now(st: &AppState) -> R<WipeList> {
    let (db, auto_dir) = (st.db.clone(), st.settings.get().library.auto_dir.clone());
    let mut out = tauri::async_runtime::spawn_blocking(move || wipe_collect(&db, &auto_dir)).await.map_err(err)?;
    for (p, n) in note_files(&st.data_dir) {
        out.notes += 1; out.notes_size += n;
        if p.file_name().is_some_and(|f| f.to_string_lossy().ends_with("-v7.json")) { out.looks += 1; }
    }
    Ok(out)
}

/// What "Delete all steamyscripts" would delete, and what stays – nothing is touched.
#[tauri::command]
pub(crate) async fn wipe_list(st: State<'_, AppState>) -> R<WipeList> { wipe_list_now(&st).await }

#[derive(Serialize, Default)]
pub(crate) struct WipeDone { done: usize, bytes: u64, bin: usize, looks: usize, notes: usize,
    /// (1.62.2) the safeguard: what's still there when it's done (steamyscripts of the kinds picked, note files) – 0 and 0 = all gone
    left_scripts: usize, left_notes: usize, failed: Vec<(String, String)> }

/// Delete them: the ways picked ("classic", "pro", "joi", "fix"), and `bin` = also empty "deleted steamyscripts". The list
/// is made again here – the window's paths are never trusted. One that won't
/// go is skipped and listed; the rest go on. "wipe-progress" (done, all) for the popup.
#[tauri::command]
pub(crate) async fn wipe_go(ways: Vec<String>, bin: bool, app: AppHandle, st: State<'_, AppState>) -> R<WipeDone> {
    if WIPING.swap(true, std::sync::atomic::Ordering::SeqCst) { return Err("steamyscripts are being deleted already".into()); }
    struct Free; impl Drop for Free { fn drop(&mut self) { WIPING.store(false, std::sync::atomic::Ordering::SeqCst); } }
    let _free = Free;
    let list = wipe_list_now(&st).await?;
    let items: Vec<WipeItem> = list.items.into_iter().filter(|i| ways.iter().any(|w| *w == i.way)).collect();
    let mut out = WipeDone::default();
    let all = items.len(); let aside = library::deleted_dir();   // (older versions put some aside there)
    for (i, it) in items.iter().enumerate() {
        let _ = app.emit("wipe-progress", (i, all));
        let p = std::path::Path::new(&it.path);
        match keeper::remove(&st.db, &st.data_dir, &it.key, p, keeper::May::Listed, !it.key.is_empty()).await {
            Ok(g) => { out.done += 1; out.looks += g.notes.min(1); out.notes += g.notes; out.bytes += it.size; }
            Err(e) => out.failed.push((it.path.clone(), e)),
        }
    }
    if bin {
        if let Ok(r) = std::fs::read_dir(&aside) {
            for e in r.flatten().filter(|e| e.path().is_file() && crate::sfile::is_script(&e.path())) {
                let n = e.metadata().map(|m| m.len()).unwrap_or(0);
                if std::fs::remove_file(e.path()).is_ok() { out.bin += 1; out.bytes += n; }
            }
        }
    }
    // (1.62.2) every note about them goes too: what Pro's AI saw, its beats, Classic's sound notes, a JOI's listening, the rename's
    // undo. Making any script again starts from the beginning. Only steamytoy's own NOTE_DIRS, never a video
    boxes::stop();
    for (p, n) in note_files(&st.data_dir) {
        let look = p.file_name().is_some_and(|f| f.to_string_lossy().ends_with("-v7.json"));
        match std::fs::remove_file(&p) { Ok(_) => { out.notes += 1; out.bytes += n; if look { out.looks += 1; } } Err(e) => out.failed.push((p.to_string_lossy().into_owned(), e.to_string())) }
    }
    let _ = app.emit("wipe-progress", (all, all));
    // the safeguard: look again – what's left is said in the popup and the log, never kept quiet
    if let Ok(again) = wipe_list_now(&st).await {
        out.left_scripts = again.items.iter().filter(|i| ways.iter().any(|w| *w == i.way)).count();
        out.left_notes = again.notes;
    }
    log::info!("[wipe] deleted {} steamyscripts, {} put-aside files, {} note files ({} AI looks), {} not; left: {} steamyscripts, {} note files: {:?}",
        out.done, out.bin, out.notes, out.looks, out.failed.len(), out.left_scripts, out.left_notes, ways);
    Ok(out)
}

/// Before a hand-made steamyscript is rebuilt from the music: a copy in steamytoy's folder (hand-made-backups), so
/// it's never lost. Returns where, and its points for Undo (1.16.1: from the file itself – the window may be playing the funscript).
#[tauri::command]
pub(crate) async fn hand_backup(path: String) -> R<(String, Vec<(f64, f64)>)> {
    let p = std::path::Path::new(&path);
    if !p.exists() || !crate::sfile::is_script(p) { return Err("no such steamyscript".into()); }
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
pub(crate) async fn hand_restore(path: String, points: Vec<(f64, f64)>, params: autoscript::AutoParams, key: Option<String>, st: State<'_, AppState>) -> R<()> {
    let p = std::path::Path::new(&path);
    let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !p.exists() || !library::is_auto_script(p) || !(autoscript::base_name(stem).1 || autoscript::read_card(p).is_some()) { let _ = &name; return Err("That isn't a steamyscript.".into()); }
    let a = edit_clean(points)?;
    if a.len() < 2 { return Err("Nothing to put back.".into()); }
    let title = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
    autoscript::write_funscript(p, &title, &a, &params).map_err(err)?;
    if st.engine.player_loaded() { st.engine.player_set_script_for(key.as_deref(), Funscript::from_actions(a), None); }   // (F12)
    Ok(())
}

// ------------------------------------------------------------------ backup

#[tauri::command]
pub(crate) async fn export_settings(include_video: bool, window: Option<std::collections::BTreeMap<String, String>>, app: AppHandle, st: State<'_, AppState>) -> R<Option<String>> {
    if let Some(p) = store::test_pick() {
        store::export_to(&p, &st.settings.get(), &st.db, include_video, window.unwrap_or_default()).map_err(err)?;
        return Ok(Some(p.to_string_lossy().into_owned()));
    }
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
    store::export_to(&path, &st.settings.get(), &st.db, include_video, window.unwrap_or_default()).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Share a style: save it as one small .steamystyle file. None = the save dialog was cancelled.
#[tauri::command]
pub(crate) async fn style_export(style: autoscript::Style, app: AppHandle) -> R<Option<String>> {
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
pub(crate) async fn style_import(path: Option<String>, app: AppHandle) -> R<Option<autoscript::Style>> {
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
/// [the settings, the window's own choices]
pub(crate) async fn import_settings(app: AppHandle, st: State<'_, AppState>) -> R<Option<(Settings, std::collections::BTreeMap<String, String>)>> {
    let path = match store::test_pick() {
        Some(p) => p,
        None => match app.dialog().file().add_filter("steamytoy settings", &["json"]).blocking_pick_file() {
            Some(p) => p.into_path().map_err(err)?,
            None => return Ok(None),
        },
    };
    let window = store::import_from(&path, &st.settings, &st.db, st.toys.active_name().as_deref()).map_err(err)?;
    st.engine.refresh_pattern();
    Ok(Some((st.settings.get(), window)))
}

pub(crate) fn chrono_date() -> String {
    // YYYY-MM-DD from the system clock, no extra crate
    let days = store::now_secs() / 86_400;
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}
pub(crate) fn civil_from_days(z: i64) -> (i64, u32, u32) {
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
