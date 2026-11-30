//! Settings → Privacy & data: what steamytoy keeps on this PC, how big it is, and deleting it.
//! steamytoy has no server, no account and no tracking – the only connections are the toy
//! (Bluetooth), only if an Eagle library is among the folders, Eagle on this same PC (localhost:41595),
//! and only if you switch it on, the update check (GitHub's public release list, once a day – update.rs).

use crate::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

/// Public links shown in the app. Only these (and the data folders) can be opened from the UI.
pub const DISCORD_URL: &str = "https://discord.gg/Udg9sNTBHb";
pub const STEAMY34_URL: &str = "https://sleazyfork.org/en/scripts/606445-steamy34";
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

fn log_dir(app: &AppHandle) -> PathBuf {
    app.path().app_log_dir().unwrap_or_default()
}

fn webview_dir(app: &AppHandle) -> PathBuf {
    app.path().app_local_data_dir().map(|d| d.join("EBWebView")).unwrap_or_default()
}

fn plural(n: i64, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

#[tauri::command]
pub fn data_info(app: AppHandle, st: State<AppState>) -> Result<Vec<DataItem>, String> {
    let d = &st.data_dir;
    let db_bytes = ["library.db", "library.db-wal", "library.db-shm"].iter().map(|f| dir_size(&d.join(f))).sum();
    let (videos, favs, per_video, played) = st.db.counts().map_err(|e| e.to_string())?;
    let s = st.settings.get();
    let s_count = format!("{} · {} · {}", plural(s.toys.len() as i64, "toy", "toys"),
        plural(s.patterns.len() as i64, "pattern", "patterns"), plural(s.triggers.len() as i64, "trigger", "triggers"));
    let thumbs = d.join("thumbs");
    let autogen = d.join("auto-gen");
    let snd = crate::autoscript::cache_dir();
    let logs = log_dir(&app);
    let web = webview_dir(&app);
    Ok(vec![
        DataItem { id: "settings", name: "Settings", path: d.join("settings.json").to_string_lossy().into(),
            what: "Your toys and their limits, patterns, triggers and hotkeys, library folders, your steamyscript styles and every switch – and, if the update check is on, when it last asked GitHub and the newest version it found.",
            bytes: dir_size(&d.join("settings.json")), count: s_count,
            delete_note: "All settings go back to how they were on the first start (export a backup first if you want to keep them)." },
        DataItem { id: "library", name: "Library", path: d.join("library.db").to_string_lossy().into(),
            what: "The list of videos and scripts found in your folders (names and file paths), favorites, your tags, hidden videos, per-video settings and each script's measured intensity.",
            bytes: db_bytes,
            count: format!("{} · {} · {}", plural(videos, "video", "videos"), plural(favs, "favorite", "favorites"), plural(per_video, "video setting", "video settings")),
            delete_note: "The library is emptied. Resync finds your videos again, but favorites, tags, hidden videos and per-video settings are gone. Your video and script files are not touched." },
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
            what: "A technical diary for bug hunting: toy connects and disconnects, Bluetooth and errors. No video names, nothing is sent anywhere.",
            bytes: dir_size(&logs), count: plural(files_in(&logs) as i64, "file", "files"),
            delete_note: "Old log files are deleted (the one of this session is in use and is cleared on the next start)." },
        DataItem { id: "webview", name: "Window cache", path: web.to_string_lossy().into(),
            what: "The built-in browser engine (Microsoft WebView2) that draws steamytoy's window keeps its own cache here – plus small window settings: steamylib's view, sort and filters, the queue, the sidebar switch.",
            bytes: dir_size(&web), count: String::new(),
            delete_note: "The window's cache and storage are cleared." },
    ])
}

fn remove_files(dir: &Path) {
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.filter_map(|e| e.ok()) {
            let p = e.path();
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
            st.settings.update(|s| {
                *s = crate::store::Settings::default();
                s.window = window; // keep the window where it is
                s.welcome = 1; // they have seen the promise already – don't greet again right away
            });
            st.engine.refresh_pattern();
        }
        "library" => {
            st.db.clear_all().map_err(e)?;
            remove_files(&st.data_dir.join("thumbs"));
        }
        "history" => st.db.clear_history().map_err(e)?,
        "thumbs" => {
            remove_files(&st.data_dir.join("thumbs"));
            st.db.clear_thumbs().map_err(e)?;
        }
        "autogen" => remove_files(&st.data_dir.join("auto-gen")),
        "soundcache" => remove_files(&crate::autoscript::cache_dir()),
        "logs" => remove_files(&log_dir(app)),
        "webview" => {
            if let Some(w) = app.get_webview_window("main") {
                w.clear_all_browsing_data().map_err(|x| x.to_string())?;
            }
        }
        _ => return Err(format!("unknown data item {id}")),
    }
    log::info!("[privacy] deleted: {id}");
    Ok(())
}

/// Delete one item, or "all" of them.
#[tauri::command]
pub fn data_clear(app: AppHandle, st: State<AppState>, id: String) -> Result<(), String> {
    if id == "all" {
        for i in ["library", "thumbs", "autogen", "soundcache", "logs", "webview", "settings"] {
            clear_one(&app, &st, i)?;
        }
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
        "github" if !GITHUB_URL.is_empty() => GITHUB_URL.into(),
        "releases" => crate::update::RELEASES_PAGE.into(),
        "data" => st.data_dir.to_string_lossy().into(),
        "logs" => log_dir(&app).to_string_lossy().into(),
        "webview" => webview_dir(&app).parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        _ => return Err("unknown link".into()),
    };
    if !t.starts_with("https://") {
        let _ = std::fs::create_dir_all(&t);
    }
    std::process::Command::new("explorer.exe").arg(&t).spawn().map_err(|e| e.to_string())?;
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
