//! Settings → Privacy & backup: what steamytoy keeps on this PC, how big it is, and deleting it.
//! steamytoy has no server, no account and no tracking – the only connections are the toy
//! (Bluetooth), only when F19 or Ctrl + Shift + F is pressed, a feedback helper on this same PC (localhost:8737, lib.rs `feedback_send`),
//! and only if you switch it on, the update check (GitHub's public release list, at the start and once a day – update.rs).
//! Downloads only start when you press their button: Beat's AI models, and steamy4k's (upscale.rs).

use crate::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

/// Public links shown in the app. Only these (and the data folders) can be opened from the UI.
pub const DISCORD_URL: &str = "https://discord.gg/Udg9sNTBHb";
pub const STEAMY34_URL: &str = "https://sleazyfork.org/en/scripts/606445-steamy34";
/// (1.117.2, the user: "just so people who really love the work we are doing can help me out by just a small support") a link in About, never a pop-up
pub const SUPPORT_URL: &str = "https://fansly.com/steamycorner";
/// Empty until the public repository exists – the UI hides the button then.
pub const GITHUB_URL: &str = "https://github.com/steamycorner/steamytoy";

#[derive(Serialize)]
pub struct DataItem {
    id: &'static str,
    name: &'static str,
    what: &'static str,
    path: String,
    bytes: u64,
    /// e.g. "24 videos · 3 favorites"; empty when it makes no sense
    count: String,
    /// what deleting does, shown in the confirm question
    delete_note: &'static str,
}

fn dir_size(p: &Path) -> u64 {
    if p.is_file() {
        return p.metadata().map(|m| m.len()).unwrap_or(0);
    }
    walkdir::WalkDir::new(p).into_iter().filter_map(|e| e.ok()).filter(|e| e.file_type().is_file())
        .map(|e| e.metadata().map(|m| m.len()).unwrap_or(0)).sum()
}

fn files_in(p: &Path) -> usize {
    std::fs::read_dir(p).map(|r| r.filter_map(|e| e.ok()).filter(|e| e.path().is_file()).count()).unwrap_or(0)
}
/// (1.185.0: steamytoy's own notes in a scripts folder are no script)
fn scripts_in(p: &Path) -> usize {
    std::fs::read_dir(p).map(|r| r.filter_map(|e| e.ok()).filter(|e| e.path().is_file() && crate::sfile::is_script(&e.path())).count()).unwrap_or(0)
}

pub(crate) fn log_dir(app: &AppHandle) -> PathBuf {
    if let Some(p) = crate::store::own() { return p.join("logs"); }
    app.path().app_log_dir().unwrap_or_default()
}

fn webview_dir(app: &AppHandle) -> PathBuf {
    if let Some(p) = crate::store::own() { return p.join("webview").join("EBWebView"); }
    app.path().app_local_data_dir().map(|d| d.join("EBWebView")).unwrap_or_default()
}

fn plural(n: i64, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

#[tauri::command]
pub fn data_info(app: AppHandle, st: State<AppState>) -> Result<Vec<DataItem>, String> {
    let d = &st.data_dir;
    let db_bytes = ["library.db", "library.db-wal", "library.db-shm", "deleted.json"].iter().map(|f| dir_size(&d.join(f))).sum();
    let (videos, favs, per_video, played) = st.db.counts_once().map_err(|e| e.to_string())?;
    let s = st.settings.get();
    let s_count = format!("{} · {} · {}", plural(s.toys.len() as i64, "toy", "toys"),
        plural(s.patterns.len() as i64, "pattern", "patterns"), plural(s.triggers.len() as i64, "trigger", "triggers"));
    let thumbs = d.join("thumbs");
    let autogen = d.join("auto-gen");
    let snd = crate::autoscript::cache_dir();
    let logs = log_dir(&app);
    let web = webview_dir(&app);
    let mut items = vec![
        DataItem { id: "settings", name: "Settings", path: d.join("settings.json").to_string_lossy().into(),
            what: "Your toys and their limits, patterns, triggers and hotkeys, library folders, which style a new script starts with and every switch – and, if the update check is on, when it last asked GitHub and the newest version it found. Censored mode is one of the switches: it is off again after this.",   // (bug hunt U11: say it, somebody may be sharing the screen)
            bytes: dir_size(&d.join("settings.json")), count: s_count,
            delete_note: "All settings go back to how they were on the first start (export a backup first if you want to keep them)." },
        DataItem { id: "library", name: "Library", path: d.join("library.db").to_string_lossy().into(),
            what: "The list of videos and scripts found in your folders (names and file paths), favourites, your tags, hidden videos, per-video settings and each script's measured intensity – and, as numbers only, which scripts you deleted, so none of them comes back.",
            bytes: db_bytes,
            count: format!("{} · {} · {}", plural(videos, "video", "videos"), plural(favs, "favourite", "favourites"), plural(per_video, "video setting", "video settings")),
            delete_note: "The library is emptied. Resync finds your videos again, but favourites, tags, hidden videos and per-video settings are gone. A damaged library that was put aside goes too. Your video and script files are not touched." },
        DataItem { id: "history", name: "Play history", path: d.join("library.db").to_string_lossy().into(),
            what: "How often and when you played each video, and where you stopped (for \"continue\"). Part of the library file.",
            bytes: 0, count: plural(played, "video", "videos"),
            delete_note: "Play counts, last-played times and resume positions are forgotten. Everything else stays." },
        DataItem { id: "thumbs", name: "Thumbnails", path: thumbs.to_string_lossy().into(),
            what: "Small preview pictures of your videos for the library. Made again when needed.",
            bytes: dir_size(&thumbs), count: plural(files_in(&thumbs) as i64, "picture", "pictures"),
            delete_note: "The preview pictures are deleted; new ones are made the next time the library shows them." },
        DataItem { id: "autogen", name: "Spare steamyscripts", path: autogen.to_string_lossy().into(),
            what: "steamyscripts that could not be saved next to their video (for example on a read-only drive).",
            bytes: dir_size(&autogen), count: plural(files_in(&autogen) as i64, "script", "scripts"),
            delete_note: "These steamyscripts are deleted for good. steamyscripts saved next to your videos are not touched." },
        DataItem { id: "soundcache", name: "Sound analysis", path: snd.to_string_lossy().into(),
            what: "For steamyscripts: the sound of each video you made or tuned one for, boiled down to small curves – so a big video never has to be read again. No audio and no video names (the file names are numbers). At most 500 MB; the oldest go first.",
            bytes: dir_size(&snd), count: plural(files_in(&snd) as i64, "video", "videos"),
            delete_note: "The kept analyses are deleted. Tuning a steamyscript then reads that video's sound again once. Your steamyscripts are not touched." },
        DataItem { id: "logs", name: "Log files", path: logs.to_string_lossy().into(),
            what: "A technical diary for bug hunting: toy connects and disconnects, Bluetooth, errors and which script plays, with its file name. Nothing is sent anywhere. The problem report leaves the names out.",
            bytes: dir_size(&logs), count: plural(files_in(&logs) as i64, "file", "files"),
            delete_note: "Old log files are deleted (the one of this session is in use and is cleared on the next start)." },
        DataItem { id: "webview", name: "Window cache", path: web.to_string_lossy().into(),
            what: "The built-in browser engine (Microsoft WebView2) that draws steamytoy's window keeps its own cache here – plus small window settings: steamylib's view, sort and filters, the queue, the sidebar switch.",
            bytes: dir_size(&web), count: String::new(),
            delete_note: "The window's cache and storage are cleared." },
    ];
    // 1.1.4: everything else steamytoy keeps – listed once it's there (someone who never used the AI or steamyedit
    // doesn't see them; "Settings → Privacy & backup shows everything it keeps" has to stay true)
    let pro_res: u64 = PRO_RESULTS.iter().map(|x| dir_size(&d.join(x))).sum();
    let pro_n: usize = PRO_RESULTS.iter().map(|x| files_in(&d.join(x))).sum();
    let old = old_models(&d.join("models"));
    let old_bytes: u64 = old.iter().map(|p| if p.is_dir() { dir_size(p) } else { p.metadata().map(|m| m.len()).unwrap_or(0) }).sum();
    let old_n: usize = old.iter().map(|p| files_in_all(p)).sum();
    let (lent_bytes, lent_n) = borrowed_bytes(&d.join("models"));
    let drafts = d.join("drafts");
    let extra = [
        // 1.86.0 (Road No163 b): what was missing here
        DataItem { id: "drafts", name: "Drafts waiting in export", path: drafts.to_string_lossy().into(),
            what: "New scripts wait here until you export them. They are nowhere else yet.",
            bytes: dir_size(&drafts), count: plural(scripts_in(&drafts) as i64, "script", "scripts"),
            delete_note: "These scripts were never exported, so they are gone for good. What you exported stays." },
        DataItem { id: "names", name: "Names you gave scripts", path: d.join(crate::called::FILE).to_string_lossy().into(),
            what: "The names from the list of a video's scripts. They are never written into a script or its file name.",
            bytes: dir_size(&d.join(crate::called::FILE)), count: plural(crate::called::count(d) as i64, "name", "names"),
            delete_note: "The scripts stay and show their normal names again." },
        DataItem { id: "helpers", name: "Helper looks of your own scripts", path: d.join(crate::looks::FILE).to_string_lossy().into(),
            what: "The steamyhelper look you gave a funscript that isn't made by steamytoy, or changed after an export. Those files are never written to.",
            bytes: dir_size(&d.join(crate::looks::FILE)), count: plural(crate::looks::count(d) as i64, "look", "looks"),
            delete_note: "The scripts stay. They play without a helper, or with the one they were exported with." },
        DataItem { id: "styles", name: "Your styles and hit shapes", path: d.join(crate::styles::FOLDER).to_string_lossy().into(),
            what: "The styles you saved for Beat, Hero and Fix and the hit shapes you drew, each a file of its own. The ones you deleted wait beside them.",
            bytes: dir_size(&d.join(crate::styles::FOLDER)) + dir_size(&d.join(crate::styles::GONE)) + dir_size(&d.join(crate::shapes::FOLDER)) + dir_size(&d.join(crate::shapes::GONE)), count: format!("{} · {}", plural(crate::styles::count(d) as i64, "style", "styles"), plural(crate::shapes::count(d) as i64, "hit shape", "hit shapes")),
            delete_note: "Your styles and hit shapes are deleted for good. Your scripts stay as they are, and new ones start with steamytoy's own styles." },
        DataItem { id: "hero", name: "steamyhero projects", path: d.join("hero").to_string_lossy().into(),
            what: "The rounds, beats and words of your steamyhero projects. The songs are your own files.",
            bytes: dir_size(&d.join("hero")), count: plural(files_in(&d.join("hero")) as i64, "project", "projects"),
            delete_note: "The projects are deleted for good. Your videos are not touched." },
        DataItem { id: "proresults", name: "What the AI saw", path: d.join("watch").to_string_lossy().into(),
            what: "What the AI worked out per video (what's shown when, the cuts, the beat, and the quick look at your library), so it never has to watch one twice. Numbers only, no pictures, no video names. Also in the \"beats\" and \"seen\" folders next to it.",
            bytes: pro_res, count: plural(pro_n as i64, "file", "files"),
            delete_note: "The next script you make lets the AI watch that video again. Your scripts are not touched." },
        DataItem { id: "models", name: "AI models", path: d.join("models").to_string_lossy().into(),
            what: "The AI models steamytoy downloaded from their makers: Beat's and upscale's, and FFmpeg.",
            bytes: dir_size(&d.join("models")).saturating_sub(old_bytes + lent_bytes), count: plural(files_in_all(&d.join("models")).saturating_sub(old_n + lent_n) as i64, "file", "files"),
            delete_note: "They are deleted. Beat then makes scripts from the sound alone, and upscale asks for its download again." },
        // 1.109.0: Pro went out, its downloads are still there
        DataItem { id: "oldmodels", name: "Old AI models from Pro", path: d.join("models").to_string_lossy().into(),
            what: "Pro is gone, and nothing in steamytoy uses these any more.",
            bytes: old_bytes, count: plural(old_n as i64, "file", "files"),
            delete_note: "They are deleted for good, and the space is free again. Nothing in steamytoy changes." },
        DataItem { id: "deleted", name: "Deleted steamyscripts", path: d.join("deleted steamyscripts").to_string_lossy().into(),
            what: "steamyscripts that a newer one replaced, so you can get one back. One you delete yourself is gone for good.",
            bytes: dir_size(&d.join("deleted steamyscripts")), count: plural(files_in(&d.join("deleted steamyscripts")) as i64, "script", "scripts"),
            delete_note: "These steamyscripts are deleted for good." },
        DataItem { id: "deletedfuns", name: "Deleted funscripts", path: crate::keeper::hand_dir(&d).to_string_lossy().into(),
            what: "Handmade funscripts you deleted from a drive that has no recycle bin, like a network drive. You can get them back from here.",
            bytes: dir_size(&crate::keeper::hand_dir(&d)), count: plural(files_in(&crate::keeper::hand_dir(&d)) as i64, "script", "scripts"),
            delete_note: "These funscripts are deleted for good. Nobody can make them again." },
        DataItem { id: "editbackups", name: "edit's backups", path: d.join("edit-backups").to_string_lossy().into(),
            what: "A copy of each funscript steamyedit saved over – taken right before it saved.",
            bytes: dir_size(&d.join("edit-backups")), count: plural(files_in(&d.join("edit-backups")) as i64, "copy", "copies"),
            delete_note: "The backup copies are deleted for good. Your funscripts are not touched." },
        DataItem { id: "fixed", name: "Scripts from Fix", path: d.join(crate::fix::FOLDER).to_string_lossy().into(),
            what: "The versions steamyfix made for your toy that don't lie next to their video. The funscripts they're made from are your own files.",
            bytes: dir_size(&d.join(crate::fix::FOLDER)), count: plural(scripts_in(&d.join(crate::fix::FOLDER)) as i64, "script", "scripts"),
            delete_note: "These versions are deleted, and the videos play the funscripts they're made from again." },
        DataItem { id: "handbackups", name: "Copies of scripts you changed", path: d.join("hand-made-backups").to_string_lossy().into(),
            what: "A copy of each steamyscript you changed by hand, kept so nothing you drew gets lost.",
            bytes: dir_size(&d.join("hand-made-backups")), count: plural(files_in(&d.join("hand-made-backups")) as i64, "copy", "copies"),
            delete_note: "The copies are deleted for good. Your steamyscripts are not touched." },
        DataItem { id: "leftovers", name: "Small leftovers", path: d.to_string_lossy().into(),
            what: "Upscale's before and after picture, copies on their way into another program, the lists for undoing a rename, and a damaged library that was put aside.",
            bytes: leftovers(&d).iter().map(|p| if p.is_dir() { dir_size(p) } else { p.metadata().map(|m| m.len()).unwrap_or(0) }).sum(), count: String::new(),
            delete_note: "They are deleted. A damaged library that was put aside is the only copy of it. Upscaled videos are not touched." },
    ];
    items.extend(extra.into_iter().filter(|x| x.bytes > 0 && !(x.id == "names" && crate::called::count(d) == 0) && !(x.id == "helpers" && crate::looks::count(d) == 0)));
    Ok(items)
}

/// What's in the models folder that no model of today belongs to: Pro's downloads (1.109.0)
/// 1.109.1: folders in steamytoy's data that another program borrows (a lab tool of ours uses JoyCaption from Pro's old
/// downloads). No delete in steamytoy ever touches them: not "Old AI models", not "AI models", not "Delete all".
const BORROWED: [&str; 1] = ["joycaption"];
fn borrowed(n: &str) -> bool { BORROWED.iter().any(|x| x.eq_ignore_ascii_case(n)) }
fn borrowed_bytes(models: &Path) -> (u64, usize) {
    BORROWED.iter().map(|x| models.join(x)).fold((0, 0), |(b, n), p| (b + dir_size(&p), n + files_in_all(&p)))
}

fn old_models(models: &Path) -> Vec<PathBuf> {
    let now = |n: &str| ["beat-this", "ffmpeg", "nudenet-320n.onnx", "nudenet-640m.onnx", "rife", "upscale"].iter().any(|x| x.eq_ignore_ascii_case(n)) || n.contains(".part") || borrowed(n);
    std::fs::read_dir(models).into_iter().flatten().flatten().filter(|e| !now(&e.file_name().to_string_lossy())).map(|e| e.path()).collect()
}

/// what the AI saw per video (seen.rs, beatthis.rs, boxes.rs; "goblin" is from before 1.109.0)
const PRO_RESULTS: [&str; 4] = ["watch", "beats", "goblin", "seen"];

fn leftovers(d: &Path) -> Vec<std::path::PathBuf> {
    // (the last two before "settings.unreadable.json": what older versions left – cleaned up here)
    let mut v: Vec<_> = ["renamed steamyscripts", "edit-tmp", "listening", "auto-gen/to Eagle", "eagle-deleted.json", "settings.unreadable.json"].iter().map(|x| d.join(x)).filter(|p| p.exists()).collect();
    v.extend(put_aside(d));
    v.extend(std::fs::read_dir(d.join("upscaled")).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.file_name().is_some_and(|n| { let n = n.to_string_lossy(); n.starts_with("preview-") && n.ends_with(".png") || crate::upscale::is_sample(&n) })));
    v
}

/// (1.173.0, new bug 4) a damaged library.db that was put aside, with what belongs to it (store.rs `open_or_fresh`)
fn put_aside(d: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(d).into_iter().flatten().flatten().filter(|e| e.file_name().to_string_lossy().to_lowercase().starts_with("library.unreadable")).map(|e| e.path()).filter(|p| p.is_file()).collect()
}

fn files_in_all(p: &Path) -> usize {
    walkdir::WalkDir::new(p).into_iter().filter_map(|e| e.ok()).filter(|e| e.file_type().is_file()).count()
}

fn remove_files(dir: &Path) {
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.filter_map(|e| e.ok()) {
            let p = e.path();
            if borrowed(&e.file_name().to_string_lossy()) { continue; }
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) }; // files in use stay
        }
    }
}

fn clear_one(app: &AppHandle, st: &AppState, id: &str) -> Result<(), String> {
    let e = |x: anyhow::Error| x.to_string();
    match id {
        "settings" => {
            st.engine.stop_all();
            let window = st.settings.get().window;
            let active = st.toys.active_name();
            st.settings.update(|s| {
                let was = s.clone();
                *s = crate::store::Settings::default();
                s.auto_styles = was.auto_styles.clone(); s.styles_setup = was.styles_setup; s.own_shapes = was.own_shapes.clone();   // (1.190.0: your styles are an item of their own)
                crate::store::keep_connected_toy(s, &was, active.as_deref());   // (bug hunt F90)
                s.window = window; // keep the window where it is
                let _ = std::fs::remove_file(crate::store::data_dir().join(crate::store::BEFORE_STYLES));
                let _ = std::fs::remove_file(crate::store::data_dir().join(crate::store::SETTINGS_KEPT));   // (bug hunt B14: the copy goes with them)
                s.welcome = 1; // they have seen the promise already – don't greet again right away
            });
            st.engine.refresh_pattern();
        }
        "library" => {
            st.db.clear_all().map_err(e)?;
            crate::keeper::forget_all(&st.data_dir);
            remove_files(&st.data_dir.join("thumbs"));
            for p in put_aside(&st.data_dir) { let _ = std::fs::remove_file(&p); }
        }
        "history" => st.db.clear_history().map_err(e)?,
        "thumbs" => {
            remove_files(&st.data_dir.join("thumbs"));
            st.db.clear_thumbs().map_err(e)?;
        }
        "autogen" => { let f = st.data_dir.join("auto-gen"); crate::keeper::forget_folder(&st.data_dir, &f); remove_files(&f); }
        "proresults" => for x in PRO_RESULTS { remove_files(&st.data_dir.join(x)); },
        "models" => remove_files(&st.data_dir.join("models")),
        "oldmodels" => for p in old_models(&st.data_dir.join("models")) { let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) }; },
        "deleted" => remove_files(&st.data_dir.join("deleted steamyscripts")),
        "deletedfuns" => remove_files(&crate::keeper::hand_dir(&st.data_dir)),
        "handbackups" => remove_files(&st.data_dir.join("hand-made-backups")),
        "leftovers" => for p in leftovers(&st.data_dir) { let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) }; },
        "fixed" => { let f = st.data_dir.join(crate::fix::FOLDER); crate::keeper::forget_folder(&st.data_dir, &f); remove_files(&f); }
        "drafts" => { let f = st.data_dir.join("drafts"); crate::keeper::forget_folder(&st.data_dir, &f); remove_files(&f); }
        "names" => crate::called::forget_all(&st.data_dir),
        "helpers" => crate::looks::forget_all(&st.data_dir),
        "styles" => {
            st.settings.update(|s| { s.auto_styles.clear(); s.auto_style_default.clear(); s.own_shapes.clear(); });
            for w in crate::autoscript::WAYS { remove_files(&crate::styles::folder(&st.data_dir, w)); }
            remove_files(&st.data_dir.join(crate::styles::GONE));
            for f in [crate::shapes::FOLDER, crate::shapes::GONE] { remove_files(&st.data_dir.join(f)); }
        }
        "hero" => remove_files(&st.data_dir.join("hero")),
        "editbackups" => remove_files(&st.data_dir.join("edit-backups")),
        "soundcache" => remove_files(&crate::autoscript::cache_dir()),
        "logs" => remove_files(&log_dir(app)),
        "webview" => {
            if let Some(w) = app.get_webview_window("main") {
                w.clear_all_browsing_data().map_err(|x| x.to_string())?;
            }
        }
        _ => return Err(format!("unknown data item {id}")),
    }
    if matches!(id, "autogen" | "fixed" | "drafts" | "deleted" | "proresults") { crate::keeper::tidy(&st.db, &st.data_dir, true); }   // (1.80.0: the library forgets them too)
    log::info!("[privacy] deleted: {id}");
    Ok(())
}

/// Everything in the list of `data_info`, the settings last (1.86.0: drafts, steamyfix's scripts, names and steamyhero were missing)
const ALL: [&str; 21] = ["styles", "drafts", "fixed", "names", "helpers", "hero", "library", "thumbs", "autogen", "soundcache", "proresults", "models", "oldmodels", "deleted", "deletedfuns", "editbackups", "handbackups", "leftovers", "logs", "webview", "settings"];
/// What "Delete all" leaves standing: the fresh settings, the emptied library, and what is in use while steamytoy runs
/// (bug hunt F11) … and what the list never names: the upscaled videos ("Upscaled videos are not touched", with the half-done
/// ones to go on with) and the app lock. Before, the sweep took finished upscales and the lock along, for good.
const LIVE: [&str; 8] = ["settings.json", "library.db", "library.db-wal", "library.db-shm", "logs", "webview", "upscaled", "lock.json"];
/// Deletes everything in the data folder that isn't `LIVE`. Empty folders stay. Returns what it found
fn sweep(d: &Path) -> Vec<String> {
    let mut out = vec![];
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
        let (p, n) = (e.path(), e.file_name().to_string_lossy().into_owned());
        if LIVE.iter().any(|x| x.eq_ignore_ascii_case(&n)) { continue; }
        if p.is_dir() { if files_in_all(&p) > 0 { remove_files(&p); out.push(n); } }
        else if std::fs::remove_file(&p).is_ok() { out.push(n); }
    }
    out
}

/// Delete one item, or "all" of them.
#[tauri::command]
pub fn data_clear(app: AppHandle, st: State<AppState>, id: String) -> Result<(), String> {
    if id == "all" {
        for i in ALL { clear_one(&app, &st, i)?; }
        // look again: whatever is still in the folder goes too, so a folder that comes with a later version can't be forgotten here
        let left = sweep(&st.data_dir);
        if !left.is_empty() { log::warn!("[privacy] also deleted, not in the list: {} entries", left.len()); }
        Ok(())
    } else {
        clear_one(&app, &st, &id)
    }
}

/// Open one of the fixed links or data folders in Explorer / the default browser.
/// Only known targets – the UI can't open arbitrary addresses or programs.
#[tauri::command]
pub fn open_link(app: AppHandle, st: State<AppState>, target: String) -> Result<(), String> {
    let t: String = match target.as_str() {
        "discord" => DISCORD_URL.into(),
        "steamy34" => STEAMY34_URL.into(),
        "support" => SUPPORT_URL.into(),
        "github" if !GITHUB_URL.is_empty() => GITHUB_URL.into(),
        "releases" => crate::update::RELEASES_PAGE.into(),
        "data" => st.data_dir.to_string_lossy().into(),
        "logs" => log_dir(&app).to_string_lossy().into(),
        "webview" => webview_dir(&app).parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        // the AI models' list: a model's maker page / license – only the fixed ones from the model list
        "models" => st.data_dir.join("models").to_string_lossy().into(),
        "ffmpeg-page" => "https://github.com/FFmpeg-Builds/FFmpeg-Builds".into(),
        "ffmpeg-license" => "https://ffmpeg.org/legal.html".into(),
        t if t.starts_with("model-page:") || t.starts_with("model-license:") => {
            let (kind, id) = t.split_once(':').unwrap_or_default();
            let ups = [crate::models::UPSCALE, crate::models::UPSCALE_SHARP, crate::models::UPSCALE_CLEAN, crate::models::UPSCALE_QUICK, crate::models::SMOOTH];
            let it = crate::models::ITEMS.iter().chain(ups.iter()).find(|i| i.id == id).ok_or("unknown link")?;
            (if kind == "model-page" { it.page } else { it.license_url }).into()
        }
        _ => return Err("unknown link".into()),
    };
    if !t.starts_with("https://") {
        let _ = std::fs::create_dir_all(&t);
    }
    std::process::Command::new(crate::winexe::windows("explorer.exe")).arg(&t).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
pub struct Links {
    discord: &'static str,
    steamy34: &'static str,
    github: &'static str,
}

#[tauri::command]
pub fn links() -> Links {
    Links { discord: DISCORD_URL, steamy34: STEAMY34_URL, github: GITHUB_URL }
}

#[cfg(test)]
mod tests {
    /// new bug 4: a library that was put aside is found, all of it, and nothing else
    #[test]
    fn a_put_aside_library_is_a_leftover() {
        let d = std::env::temp_dir().join(format!("steamytoy-aside-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        for n in ["library.db", "library.db-wal", "library.unreadable.db", "library.unreadable (2).db", "library.unreadable.library.db-wal", "settings.json"] { std::fs::write(d.join(n), "x").unwrap(); }
        assert_eq!(super::put_aside(&d).len(), 3);
        assert_eq!(super::leftovers(&d).len(), 3);
        for p in super::put_aside(&d) { std::fs::remove_file(p).unwrap(); }
        assert!(d.join("library.db").exists() && d.join("library.db-wal").exists() && d.join("settings.json").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
    use super::*;
    /// 1.109.1: the borrowed JoyCaption folder survives every delete, and isn't counted as Pro's
    #[test]
    fn the_borrowed_folder_stays() {
        let d = std::env::temp_dir().join(format!("steamytoy-lent-{}", std::process::id()));
        let m = d.join("models");
        for f in ["JoyCaption/model.bin", "whisper/w.bin", "beat-this/b.onnx", "rtmo-l.onnx"] { let p = m.join(f); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(&p, b"x").unwrap(); }
        let mut old: Vec<String> = old_models(&m).iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect(); old.sort();
        assert_eq!(old, ["rtmo-l.onnx", "whisper"]);
        remove_files(&m);
        assert!(m.join("JoyCaption/model.bin").exists() && !m.join("beat-this").exists());
        sweep(&d);
        assert!(m.join("JoyCaption/model.bin").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
    /// Every item of the list can be deleted, "all" takes every one of them, and the sweep leaves only what's live
    #[test]
    fn delete_all_forgets_nothing() {
        let src = include_str!("privacy.rs");
        let ids: Vec<&str> = src.split("DataItem { id: \"").skip(1).filter_map(|x| x.split('"').next()).filter(|x| x.chars().all(|c| c.is_ascii_lowercase())).collect();
        assert!(ids.len() > 15, "{ids:?}");
        for id in ids.iter().filter(|x| **x != "history") { assert!(ALL.contains(id), "\"Delete all\" forgets {id}"); }   // (the history is in the library)
        let d = std::env::temp_dir().join(format!("steamytoy-sweep-{}", std::process::id()));
        for f in ["drafts/a.funscript", "a new folder/b/c.bin", "some.json", "settings.json", "library.db", "logs/x.log", "webview/y", "upscaled/Clip 4k.mp4", "upscaled/go on/x.json", "lock.json"] { let p = d.join(f); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(p, "x").unwrap(); }
        let mut gone = sweep(&d); gone.sort();
        assert_eq!(gone, ["a new folder", "drafts", "some.json"]);
        assert_eq!(files_in_all(&d), 7);
        // bug hunt F11: upscaled videos, half-done upscales and the app lock are not in the list, so they stay
        assert!(d.join("upscaled/Clip 4k.mp4").exists() && d.join("upscaled/go on/x.json").exists() && d.join("lock.json").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
}
