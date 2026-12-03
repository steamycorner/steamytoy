//! Everything steamytoy remembers: settings.json and library.db in %APPDATA%\steamytoy.

use anyhow::{Context, Result};
use parking_lot::{Mutex, RwLock};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// A test profile (1.1.2, user: "How can i test a software as a new user, if there are still so many things that carry
/// over from old stuff? Make it robust"): with STEAMYTOY_PROFILE=<folder> everything of steamytoy lives in that folder –
/// its data (settings, library, thumbnails, the AI's results, models, steamyscripts that can't go next to a video), the
/// window's storage and the logs – and none of the developer's shortcuts apply (models, FFmpeg and GoblinScript from the
/// dev folders, the old Pro app's results). Nothing outside the folder is read or changed (except the videos / Eagle).
pub fn profile() -> Option<&'static Path> {
    static P: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    P.get_or_init(|| std::env::var_os("STEAMYTOY_PROFILE").map(PathBuf::from).filter(|p| !p.as_os_str().is_empty())).as_deref()
}
/// the developer's shortcuts (dev folders on this PC: models, FFmpeg, GoblinScript) – only when asked for with
/// STEAMYTOY_DEV=1 (the dev tests set it), never in a test profile. 1.3.8: they were on for every normal start on this
/// PC – the user: "treat it like i never had steamytoy installed".
/// 1.4.5 – the developer's own folder (the dev shortcuts and dev checks): STEAMYTOY_DEV_ROOT, else three folders above
/// the running exe (a build in <root>\SteamyToy\release\); in tests above the source. No local path in the source –
/// the public copy's privacy guard looks for them.
pub fn dev_root() -> PathBuf {
    if let Some(p) = std::env::var_os("STEAMYTOY_DEV_ROOT") { return PathBuf::from(p); }
    #[cfg(test)]
    { return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join(".."); }
    #[allow(unreachable_code)]
    std::env::current_exe().ok().and_then(|e| e.parent()?.parent()?.parent().map(|p| p.to_path_buf())).unwrap_or_default()
}
pub fn dev_shortcuts() -> bool { profile().is_none() && std::env::var("STEAMYTOY_DEV").is_ok_and(|v| v == "1") }

pub fn data_dir() -> PathBuf {
    let dir = match profile() { Some(p) => p.join("data"), None => dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("steamytoy") };
    let _ = std::fs::create_dir_all(dir.join("thumbs"));
    dir
}

/// 0.28.21: folder thumbnails were saved as thumbs\<row id>.jpg – but SQLite gives a row id out again once the rows
/// after it are gone (a rescan that drops videos, a library reset), so a new video showed another one's picture (or the
/// window's cached picture of the old file under that name). Those are made again, named after the video's key.
fn forget_numbered_thumbs(conn: &Connection, thumbs: &Path) {
    let numbered = |p: &Path| p.parent() == Some(thumbs) && p.extension().is_some_and(|e| e == "jpg")
        && p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()));
    let rows: Vec<(i64, String)> = conn.prepare("SELECT id, thumb_path FROM videos WHERE thumb_path <> ''")
        .and_then(|mut st| st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect()).unwrap_or_default();
    for (id, t) in rows {
        if numbered(Path::new(&t)) { let _ = conn.execute("UPDATE videos SET thumb_path='' WHERE id=?1", params![id]); }
    }
    if let Ok(rd) = std::fs::read_dir(thumbs) {
        for e in rd.flatten() { if numbered(&e.path()) { let _ = std::fs::remove_file(e.path()); } }
    }
}

pub fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

// ---------------------------------------------------------------- settings

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct ToySettings {
    /// "vibrate" or "stroke"
    pub kind: String,
    pub nickname: String,
    /// Vibrate cap 0..1
    pub max_vibe: f64,
    /// Stroke range 0..100
    pub stroke_min: f64,
    pub stroke_max: f64,
    /// Stroke speed cap 0..1 (1 = the toy's full speed)
    pub speed_limit: f64,
    pub last_connected: i64,
    /// Toy timing in ms, saved per toy: negative = commands go out earlier (to make up for
    /// Bluetooth + motor delay). Every video's own offset is added on top.
    pub latency_ms: i32,
    /// Fine-tune for this toy (invert, strength, curve, …), used for every video.
    /// Its offset_ms is unused – the per-video correction lives in library.db.
    pub fine: VideoSettings,
    /// the first-time setup (limits, a try, timing) was done or skipped for this toy
    pub setup_done: bool,
    /// 1.3.2 – the speed test: the most hits a second this vibrator still plays as separate hits (0 = not tested, no
    /// limit). Faster parts of a script play in half time on it (every other hit, with real pauses).
    #[serde(default)]
    pub max_rate: f64,
    /// 1.3.6 – faster sending for this vibrator (a change every 60 ms, a hit from 80 ms – the safe default is 110 / 190):
    /// switched on in the sync & speed test once it stops at once with it (no commands piling up)
    #[serde(default)]
    pub fast_send: bool,
    /// 1.4.2 – the toy has an air pump (Lovense Max / Max 2 – Buttplug's Constrict), seen when it connects
    #[serde(default)]
    pub has_air: bool,
    /// … steamytoy may use it (off unless switched on), at most this level (1–3), "" = big moments / "intensity"
    #[serde(default)]
    pub air_on: bool,
    #[serde(default)]
    pub air_top: u8,
    #[serde(default)]
    pub air_mode: String,
}
impl Default for ToySettings {
    fn default() -> Self {
        Self { kind: "vibrate".into(), nickname: String::new(), max_vibe: 1.0, stroke_min: 5.0, stroke_max: 95.0, speed_limit: 0.8, last_connected: 0, latency_ms: 0, fine: VideoSettings::default(), setup_done: false, max_rate: 0.0, fast_send: true, has_air: false, air_on: false, air_top: 1, air_mode: String::new() }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Connection_ {
    pub auto_reconnect: bool,
    pub buzz_on_connect: bool,
}
impl Default for Connection_ {
    fn default() -> Self { Self { auto_reconnect: true, buzz_on_connect: true } }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Pattern {
    pub name: String,
    pub step_ms: u32,
    pub looped: bool,
    /// 0..100 per step (vibrator patterns). "Random" is special: generated live.
    pub steps: Vec<u8>,
    pub builtin: bool,
    /// "vibe" (bars = strength) or "stroke" (points = a movement path)
    pub kind: String,
    /// stroke patterns: [time ms, position 0..100]; first point at 0 ms, the last one sets the loop length
    pub points: Vec<[f64; 2]>,
}
impl Default for Pattern {
    fn default() -> Self {
        Self { name: "New".into(), step_ms: 250, looped: true, steps: vec![50; 8], builtin: false, kind: "vibe".into(), points: vec![] }
    }
}
impl Pattern {
    pub fn is_stroke(&self) -> bool {
        self.kind == "stroke"
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Trigger {
    pub id: String,
    /// e.g. "Mouse4", "F13", "Ctrl+Space"
    pub key: String,
    /// "hold" | "toggle" | "pulse" | "up" | "down"
    pub action: String,
    /// pattern used with a vibrator
    pub pattern: String,
    /// pattern used with a stroker
    pub stroke_pattern: String,
    /// 0..100, 0 = use the current intensity / tempo
    pub level: u8,
}
impl Default for Trigger {
    fn default() -> Self {
        Self { id: String::new(), key: String::new(), action: "hold".into(), pattern: "Steady".into(), stroke_pattern: "Steady".into(), level: 0 }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Vibe {
    /// 0..100
    pub intensity: u8,
    pub ramp_ms: u32,
    pub session_min: u32,
    /// chosen vibrator pattern
    pub pattern: String,
    /// chosen stroke pattern
    pub stroke_pattern: String,
    /// stroker tempo 0..100 (100 = as drawn, 0 = 4× slower)
    pub stroke_tempo: u8,
    /// stroker smoothness 0..1: 0 = sharp turns, 1 = gentle easing at both ends of every move
    pub stroke_smooth: f64,
    /// steamyvibe mode: "patterns" or "sound"
    pub mode: String,
}
impl Default for Vibe {
    fn default() -> Self {
        Self { intensity: 60, ramp_ms: 800, session_min: 0, pattern: "Wave".into(), stroke_pattern: "Steady".into(), stroke_tempo: 100, stroke_smooth: 0.5, mode: "patterns".into() }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct LibrarySettings {
    /// Old (≤ 0.4.6): Eagle had its own switch and path. Now an Eagle library is simply one of the
    /// `folders`; `load` moves an old setup over once and switches this off.
    pub use_eagle: bool,
    pub eagle_library: String,
    /// The user's library folders. An Eagle library folder is recognised automatically.
    pub folders: Vec<String>,
    /// of those folders: also show videos that have no funscript (yet)
    pub all_video_folders: Vec<String>,
    /// Eagle folder ids whose videos are all shown, scripted or not (subfolders included)
    pub eagle_video_folders: Vec<String>,
    /// added after the video name for steamyscripts: "Clip steamytoy-auto-script.funscript"
    pub auto_suffix: String,
    /// every name used before (still recognised after renaming)
    pub auto_suffix_history: Vec<String>,
    pub last_sync: i64,
    /// steamylib: a "Continue watching" row with half-watched videos (off unless switched on)
    pub continue_watching: bool,
    /// steamylib (1.5.0): one click opens a video; off = one click selects, a double click opens, like the Explorer
    pub one_click: bool,
    /// steamyedit's "Save as…" starts in this folder ("" = next to the video)
    pub edit_save_dir: String,
    /// Eagle (0.25.2): the Eagle folder (id) edited funscripts go into – "" = the one called "Funscripts" (found by
    /// name; none: the video's folder), "video" = the video's own folder
    pub eagle_script_folder: String,
    /// … and steamyscripts – "" = a folder called "steamyscripts" (made at the top if it isn't there), "video" = the
    /// video's own folder
    pub eagle_auto_folder: String,
    /// 1.3.26 – steamyscripts (the first-start setup, Settings → Library): where ("" next to the video, "folder" = auto_dir),
    /// how they're named ("" steamytoy style, "players" = under the video's name where it has no funscript, "own" =
    /// auto_suffix), making one again ("" replace, "keep" both), which one gets the video's name in "players"
    pub auto_place: String,
    pub auto_dir: String,
    pub auto_names: String,
    pub auto_again: String,
    pub auto_main: String,
    pub auto_main_kind: String,
    /// what's made by default (steamylib's queue starts with it): "vibrate" / "stroke", "classic" / "pro"
    pub make_kinds: Vec<String>,
    pub make_engines: Vec<String>,
    /// the setup screen was seen (its version)
    pub script_setup: u32,
}
impl Default for LibrarySettings {
    fn default() -> Self { Self { use_eagle: false, eagle_library: String::new(), folders: vec![], all_video_folders: vec![], eagle_video_folders: vec![], auto_suffix: crate::autoscript::DEFAULT_SUFFIX.into(), auto_suffix_history: vec![], last_sync: 0, continue_watching: false, one_click: false, edit_save_dir: String::new(), eagle_script_folder: String::new(), eagle_auto_folder: String::new(),
        auto_place: String::new(), auto_dir: String::new(), auto_names: String::new(), auto_again: String::new(), auto_main: String::new(), auto_main_kind: String::new(),
        make_kinds: vec![], make_engines: vec![], script_setup: 0 } }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Playback {
    pub stop_on_pause: bool,
    pub show_script: bool,
    pub default_offset: i32,
    pub volume: f64,
    pub dblclick_fullscreen: bool,
    /// player: start the video again when it ends
    pub loop_video: bool,
    /// close call (C): how long the toy stays calm, and how long it takes to come back in (seconds)
    pub calm_secs: f64,
    pub calm_ramp: f64,
    /// skip long parts of a video where the script does nothing (with a countdown) …
    pub skip_gaps: bool,
    /// … that last at least this many seconds
    pub gap_secs: f64,
    /// a funscript's long silent parts are filled from the music (the steamyscript engine, softer)
    pub fill_gaps: bool,
    /// the row of key hints under the player (off by default – 0.25.0)
    pub show_keys: bool,
    /// 1.4.6 – every new video starts with the default feel (sidebar changes are for this video only); off = what you
    /// change is kept for the toy, for all videos
    pub reset_feel: bool,
    /// 1.4.7 – opening steamy4k puts the video open in steamygen / steamyedit into its queue (nothing starts by itself)
    pub k4_auto_add: bool,
    /// 1.5.1 – names of buttons without words, help on names with a dotted line
    pub tooltips: bool,
    /// 1.6.0 – a script fades in over this many seconds after Play (0 = off), so nothing starts at full strength …
    pub soft_start: f64,
    /// 1.10.2 – 1 = the old standard of 3 s was made 1 s once (a 3 picked after that stays)
    pub soft_setup: u32,
    /// … and stops after this many minutes of playing (0 = off)
    pub timer_min: u32,
}
impl Default for Playback {
    fn default() -> Self {
        Self { stop_on_pause: true, show_script: true, show_keys: false, default_offset: 0, volume: 0.7, dblclick_fullscreen: true, loop_video: false,
               calm_secs: 15.0, calm_ramp: 8.0, skip_gaps: false, gap_secs: 12.0, fill_gaps: false, reset_feel: true, k4_auto_add: true, tooltips: true, soft_start: 1.0, soft_setup: 0, timer_min: 0 }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    pub maximized: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Settings {
    pub version: u32,
    pub toys: BTreeMap<String, ToySettings>,
    pub connection: Connection_,
    pub vibe: Vibe,
    pub patterns: Vec<Pattern>,
    pub triggers: Vec<Trigger>,
    pub stop_keys: Vec<String>,
    pub library: LibrarySettings,
    pub playback: Playback,
    pub window: WindowState,
    /// Developer: "" | "vibrate" | "stroke" – adds a simulated toy. Session only: never written to
    /// disk (see `for_disk`), so a test toy can't stick around and block real toys.
    pub dev_sim: String,
    /// Censored mode for SFW screenshots
    pub censor: Censor,
    /// steamyvibe sound mode (source, frequency range, sliders)
    pub audio: crate::audio::AudioParams,
    /// Which version of the first-start screen (promise + safety note) was accepted; 0 = not yet
    pub welcome: u32,
    /// the newest version whose "What's new" was seen ("" = before the window existed)
    pub whats_new_seen: String,
    /// the optional update check (off until switched on)
    pub updates: Updates,
    /// your own steamyscript styles (shareable as .steamystyle files)
    pub auto_styles: Vec<crate::autoscript::Style>,
    /// the style new steamyscripts start with, per toy kind ("vibrate" / "stroke" → style name); none = Balanced
    pub auto_style_default: std::collections::BTreeMap<String, String>,
    /// steamyhelper's look (style, colours, size, trail …) – set in the window, kept as it is
    pub helper: serde_json::Value,
    /// (1.16.0) steamygen Pro: the body parts that make a script stronger (see taste.rs); None = never chosen, as before: everyone
    #[serde(skip_serializing_if = "Option::is_none")]
    pub turn_on: Option<Vec<String>>,
    /// saving a steamyscript style also keeps the steamyhelper look (on unless switched off)
    pub style_keep_helper: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Censor {
    pub on: bool,
    /// video names
    pub names: bool,
    /// 1.4.15: "blur" | "pixel" | "cover"
    pub look: String,
    /// % of the normal strength (which grows with the size on screen)
    pub strength: u32,
    /// "real" | "grey" | "steamy"
    pub color: String,
    /// where: the player (steamyedit and steamy4k too) · steamylib's pictures · folders, tags and file paths · what the AI saw
    pub player: bool,
    pub pictures: bool,
    pub folders: bool,
    pub ai: bool,
    /// in the player: "all" = the whole picture, "boxes" = only the boxes drawn on a paused picture
    pub area: String,
}
impl Default for Censor {
    fn default() -> Self {
        Self { on: false, names: true, look: "blur".into(), strength: 100, color: "real".into(), player: true, pictures: true, folders: true, ai: true, area: "all".into() }
    }
}

pub fn builtin_patterns() -> Vec<Pattern> {
    let p = |name: &str, step_ms: u32, steps: Vec<u8>| Pattern { name: name.into(), step_ms, looped: true, steps, builtin: true, ..Default::default() };
    let sp = |name: &str, pts: &[(f64, f64)]| Pattern {
        name: name.into(), step_ms: 0, looped: true, steps: vec![], builtin: true, kind: "stroke".into(),
        points: pts.iter().map(|&(t, v)| [t, v]).collect(),
    };
    // edging: full strokes getting faster, then a pause at the top
    let mut edging = vec![(0.0, 0.0)];
    let mut t = 0.0;
    for (i, d) in [1200.0, 1000.0, 850.0, 700.0, 600.0, 500.0, 420.0, 360.0, 320.0, 300.0].iter().enumerate() {
        t += d;
        edging.push((t, if i % 2 == 0 { 100.0 } else { 0.0 }));
    }
    edging.push((t + 3000.0, 0.0));
    edging.push((t + 4200.0, 0.0));
    let wave: Vec<u8> = (0..16).map(|i| (50.0 + 50.0 * ((i as f64) / 16.0 * std::f64::consts::TAU).sin()).round() as u8).collect();
    vec![
        p("Steady", 250, vec![100]),
        p("Wave", 125, wave),
        p("Pulse", 200, vec![100, 0]),
        p("Heartbeat", 100, vec![100, 20, 100, 0, 0, 0, 0, 0, 0]),
        p("Tease", 250, vec![20, 35, 20, 0, 50, 70, 50, 0, 30, 90, 30, 0]),
        p("Edge", 250, vec![8, 12, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82, 88, 92, 95, 0, 0, 0, 30, 45, 60, 72]),
        p("Random", 300, vec![50]),
        // ---- stroke patterns (movement paths)
        sp("Steady", &[(0.0, 0.0), (550.0, 100.0), (1100.0, 0.0)]),
        sp("Slow tease", &[(0.0, 10.0), (1500.0, 60.0), (2600.0, 25.0), (4200.0, 100.0), (5800.0, 10.0)]),
        sp("Wave", &[(0.0, 50.0), (400.0, 65.0), (800.0, 35.0), (1250.0, 80.0), (1700.0, 20.0), (2200.0, 100.0), (2700.0, 0.0),
                      (3150.0, 80.0), (3600.0, 20.0), (4000.0, 65.0), (4400.0, 35.0), (4800.0, 50.0)]),
        sp("Flicks", &[(0.0, 100.0), (160.0, 72.0), (320.0, 100.0), (480.0, 72.0), (640.0, 100.0), (800.0, 72.0), (960.0, 100.0),
                        (1700.0, 30.0), (2400.0, 100.0)]),
        sp("Edging", &edging),
        sp("Bounce", &[(0.0, 0.0), (220.0, 30.0), (440.0, 0.0), (660.0, 30.0), (880.0, 0.0), (1100.0, 30.0), (1320.0, 0.0),
                        (1900.0, 100.0), (2500.0, 0.0)]),
        Pattern { name: "Random".into(), step_ms: 0, looped: true, steps: vec![], builtin: true, kind: "stroke".into(), points: vec![] },
    ]
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            toys: BTreeMap::new(),
            connection: Connection_::default(),
            vibe: Vibe::default(),
            patterns: builtin_patterns(),
            triggers: vec![
                Trigger { id: "t1".into(), key: "Mouse4".into(), action: "hold".into(), pattern: "Steady".into(), stroke_pattern: "Steady".into(), level: 0 },
                Trigger { id: "t2".into(), key: "F13".into(), action: "toggle".into(), pattern: "Wave".into(), stroke_pattern: "Wave".into(), level: 0 },
            ],
            stop_keys: vec!["Pause".into(), "Esc Esc".into()],
            library: LibrarySettings::default(),
            playback: Playback::default(),
            window: WindowState::default(),
            dev_sim: String::new(),
            censor: Censor::default(),
            audio: Default::default(),
            welcome: 0,
            whats_new_seen: String::new(),
            auto_styles: vec![],
            auto_style_default: Default::default(),
            helper: serde_json::Value::Null,
            turn_on: None,
            style_keep_helper: true,
            updates: Updates::default(),
        }
    }
}

/// Optional update check: off by default. Only `check` comes from the window; the rest is the last answer.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Updates {
    pub check: bool,
    pub last_check: i64,
    pub latest: String,
    pub error: String,
    /// the version the "update available" note was shown for (once per version)
    pub notified: String,
}

pub struct SettingsStore {
    path: PathBuf,
    pub data: RwLock<Settings>,
    write_lock: Mutex<()>,
}

impl SettingsStore {
    pub fn load(dir: &Path) -> Self {
        let path = dir.join("settings.json");
        let mut data: Settings = match std::fs::read_to_string(&path) {
            Err(_) => Settings::default(), // first start
            Ok(text) => {
                let text = text.trim_start_matches('\u{feff}');
                match serde_json::from_str::<Settings>(text) {
                    Ok(s) => s,
                    Err(e) => {
                        // Never throw everything away because one field is off: keep a copy of the
                        // file and take over every top-level section that still reads fine.
                        log::warn!("settings.json could not be read completely ({e}); keeping what's valid");
                        let _ = std::fs::copy(&path, dir.join("settings.unreadable.json"));
                        lenient_settings(text)
                    }
                }
            }
        };
        // ≤ 0.4.6 had a separate Eagle switch: put that library into the folder list (once).
        migrate_eagle(&mut data.library);
        // Simulated toys are session-only; clean up files written by older builds.
        data.dev_sim.clear();
        data.toys.retain(|name, _| !is_simulated(name));
        // Built-in patterns always exist (user may have edited their steps – keep those).
        for b in builtin_patterns() {
            if !data.patterns.iter().any(|p| p.name == b.name && p.kind == b.kind) {
                data.patterns.push(b);
            }
        }
        // 0.28.10: the old default name moves to the new one (files with the old name keep being recognised)
        if data.library.auto_suffix.trim().eq_ignore_ascii_case(crate::autoscript::OLD_DEFAULT_SUFFIX) {
            let old = data.library.auto_suffix.clone();
            if !data.library.auto_suffix_history.iter().any(|h| h.eq_ignore_ascii_case(&old)) { data.library.auto_suffix_history.push(old); }
            data.library.auto_suffix = crate::autoscript::DEFAULT_SUFFIX.into();
        }
        // 1.3.26: a word of your own from before is the "own" naming now
        // 1.10.2 (user: "it should be one second"): whoever still has the old standard gets the new one, once
        if data.playback.soft_setup == 0 { if data.playback.soft_start == 3.0 { data.playback.soft_start = 1.0; } data.playback.soft_setup = 1; }
        if data.library.auto_names.is_empty() && data.library.script_setup == 0 && !data.library.auto_suffix.trim().is_empty()
            && !data.library.auto_suffix.trim().eq_ignore_ascii_case(crate::autoscript::DEFAULT_SUFFIX) { data.library.auto_names = "own".into(); }
        crate::autoscript::set_naming(&data.library);
        crate::taste::set(data.turn_on.as_deref());
        let s = Self { path, data: RwLock::new(data), write_lock: Mutex::new(()) };
        let _ = s.save();
        s
    }

    /// Saved immediately (write to temp file, then rename) so a crash never loses settings.
    pub fn save(&self) -> Result<()> {
        let _g = self.write_lock.lock();
        let json = serde_json::to_string_pretty(&for_disk(&self.data.read()))?;
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, json)?;
        std::fs::rename(&tmp, &self.path)?;
        Ok(())
    }

    pub fn update<F: FnOnce(&mut Settings)>(&self, f: F) {
        { let mut d = self.data.write(); f(&mut d); crate::taste::set(d.turn_on.as_deref()); }
        if let Err(e) = self.save() {
            log::error!("saving settings failed: {e}");
        }
    }

    pub fn get(&self) -> Settings {
        self.data.read().clone()
    }
}

/// Old Eagle setup → the library becomes the first entry of the folder list.
pub fn migrate_eagle(l: &mut LibrarySettings) {
    if !l.use_eagle {
        return;
    }
    let lib = l.eagle_library.trim().to_string();
    if !lib.is_empty() && !l.folders.iter().any(|f| f.eq_ignore_ascii_case(&lib)) {
        l.folders.insert(0, lib);
    }
    l.use_eagle = false;
}

pub fn is_simulated(name: &str) -> bool {
    name.starts_with("Simulated ")
}

/// What gets written to disk / exported: everything except the session-only test toy.
pub fn for_disk(s: &Settings) -> Settings {
    let mut s = s.clone();
    s.dev_sim.clear();
    s.toys.retain(|name, _| !is_simulated(name));
    s
}

/// Read a damaged settings file section by section: every top-level key that still parses is kept,
/// the rest falls back to its default.
fn lenient_settings(text: &str) -> Settings {
    use serde_json::Value;
    let src: Value = serde_json::from_str(text).unwrap_or(Value::Null);
    let mut out = serde_json::to_value(Settings::default()).unwrap_or(Value::Null);
    if let (Some(o), Some(src)) = (out.as_object_mut(), src.as_object()) {
        for (k, v) in src {
            if !o.contains_key(k) {
                continue;
            }
            let mut trial = o.clone();
            trial.insert(k.clone(), v.clone());
            if serde_json::from_value::<Settings>(Value::Object(trial.clone())).is_ok() {
                *o = trial;
            } else {
                log::warn!("settings: section '{k}' was unreadable and is reset");
            }
        }
    }
    serde_json::from_value(out).unwrap_or_default()
}

// ---------------------------------------------------------------- library database

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct VideoRow {
    pub id: i64,
    pub key: String,
    pub source: String,
    pub eagle_id: String,
    pub name: String,
    pub video_path: String,
    pub script_path: String,
    pub thumb_path: String,
    pub duration: f64,
    pub size: i64,
    pub added: i64,
    pub auto: bool,
    pub plays: i64,
    pub last_played: i64,
    pub last_pos: f64,
    pub fav: bool,
    /// the user's own tags, comma separated
    pub tags: String,
    /// hidden from the library (the file stays)
    pub hidden: bool,
    /// how fast the funscript moves on average (units per second while it moves); -1 = not measured yet
    pub speed: f64,
    /// the script's speed along the video in 48 steps, one hex digit each (0 = still … f = very fast)
    pub strip: String,
    /// Eagle videos: the ids of the Eagle folders it is in, comma separated (steamylib's folder tree)
    pub folders: String,
    /// the saved steamyscript versions, comma separated: "vibrate", "stroke", "any" (older, without a kind)
    pub autos: String,
    /// their files, "|" separated (the name says who made it and how: "… steamyscript beat vibe")
    pub auto_paths: String,
    /// 1.4.4 – what the funscript says about itself (JSON: title, creator, tags, performers …) – "" / "{}" = nothing
    pub script_meta: String,
    /// 1.12.0 – the steamytoy version that made each file of auto_paths, "|" separated ("old" = before 1.3.26, "" = not read yet)
    pub auto_vers: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct VideoSettings {
    pub offset_ms: i32,
    pub stroke_min: Option<f64>,
    pub stroke_max: Option<f64>,
    pub speed_limit: Option<f64>,
    pub strength: f64,
    /// "soft" | "linear" | "punchy"
    pub curve: String,
    /// 0..1
    pub smoothing: f64,
    pub invert: bool,
    /// Vibrator: "line" = strength follows the height of the script line, "speed" = follows how fast it moves
    pub follow: String,
    /// "speed": this script's fastest moves are full strength (on), or a fixed scale for every script (off)
    pub speed_fit: bool,
    /// Vibrator: stay quiet during long level stretches
    pub skip_holds: bool,
    /// …that last at least this many seconds
    pub hold_secs: f64,
    /// Stroker: the shape of each longer stroke – "straight" (as the script has it), "round" (soft at both
    /// ends) or "peak" (builds up to a sharp top, eases out at the bottom)
    pub stroke_shape: String,
    /// Vibrator: below this much of the line (0..0.5) the toy is off instead of humming low; 0 = off
    pub quiet_below: f64,
    /// 1.3.0 – Contrast (0..1): low parts lower, high parts higher, each level at its own moment (the timing stays)
    pub contrast: f64,
    /// 0.25.0 – stretch the script's own lowest … highest point to the whole range
    pub fill_range: bool,
    /// Vibrator: never below this (0..0.3) while the script moves – a low hum instead of nothing
    pub base_level: f64,
    /// Vibrator: strong parts pulse (0 = off … 1 = deep)
    pub pulse: f64,
    /// Stroker: moves smaller than this (units) are left out (the toy only turns at real turns); 6 = as before
    pub min_move: f64,
}
impl Default for VideoSettings {
    fn default() -> Self {
        Self { offset_ms: 0, stroke_min: None, stroke_max: None, speed_limit: None, strength: 1.0, curve: "linear".into(), smoothing: 0.0, invert: false,
               follow: "line".into(), speed_fit: true, skip_holds: true, hold_secs: 3.0, stroke_shape: "straight".into(), quiet_below: 0.0, contrast: 0.0,
               fill_range: false, base_level: 0.0, pulse: 0.0, min_move: 6.0 }
    }
}

pub struct Db {
    conn: Mutex<Connection>,
}

impl Db {
    pub fn open(dir: &Path) -> Result<Self> {
        let conn = Connection::open(dir.join("library.db")).context("open library.db")?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS videos (
                id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, source TEXT NOT NULL, eagle_id TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL, video_path TEXT NOT NULL, script_path TEXT NOT NULL, thumb_path TEXT NOT NULL DEFAULT '',
                duration REAL NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL DEFAULT 0,
                auto INTEGER NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0, last_played INTEGER NOT NULL DEFAULT 0,
                last_pos REAL NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0);
             CREATE TABLE IF NOT EXISTS orphans (script_path TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS video_settings (key TEXT PRIMARY KEY, json TEXT NOT NULL);
             -- favorites are kept by key in their own table, so a resync never loses them
             CREATE TABLE IF NOT EXISTS favorites (key TEXT PRIMARY KEY, added INTEGER NOT NULL);
             -- tags and hidden are kept by key too (a resync keeps them)
             CREATE TABLE IF NOT EXISTS video_meta (key TEXT PRIMARY KEY, tags TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0);
             -- measured once per script file (made again when the file changes)
             CREATE TABLE IF NOT EXISTS script_stats (script_path TEXT PRIMARY KEY, mtime INTEGER NOT NULL, speed REAL NOT NULL, strip TEXT NOT NULL);
             -- Eagle videos: which Eagle folders they are in (written by every sync)
             CREATE TABLE IF NOT EXISTS item_folders (key TEXT PRIMARY KEY, folders TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS auto_scripts (key TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (key, kind));
             CREATE TABLE IF NOT EXISTS script_choice (key TEXT PRIMARY KEY, play TEXT NOT NULL);",
        )?;
        // 1.4.4 – what each funscript says about itself (its metadata: creator, tags, performers …) as JSON; "" = not read yet
        let _ = conn.execute("ALTER TABLE script_stats ADD COLUMN meta TEXT NOT NULL DEFAULT ''", []);
        // 1.5.2 – and whether steamyedit saved it: every script is read once more, then never again
        if conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0)).unwrap_or(0) < 2 {   // (2 = 1.12.0: the version that made a steamyscript)
            let _ = conn.execute_batch("UPDATE script_stats SET meta=''; PRAGMA user_version=2;");
        }
        forget_numbered_thumbs(&conn, &dir.join("thumbs"));
        Ok(Self { conn: Mutex::new(conn) })
    }

    pub fn list(&self) -> Result<Vec<VideoRow>> {
        let c = self.conn.lock();
        let vers: std::collections::HashMap<String, String> = {
            let mut st = c.prepare("SELECT s.script_path, s.meta FROM script_stats s WHERE s.script_path IN (SELECT path FROM auto_scripts)")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            rows.filter_map(|r| r.ok()).filter_map(|(p, m)| Some((p, serde_json::from_str::<serde_json::Value>(&m).ok()?["ver"].as_str()?.to_string()))).collect()
        };
        let mut st = c.prepare(
            "SELECT v.id,v.key,v.source,v.eagle_id,v.name,v.video_path,v.script_path,v.thumb_path,v.duration,v.size,v.added,v.auto,
                    v.plays,v.last_played,v.last_pos, v.key IN (SELECT key FROM favorites),
                    COALESCE(m.tags,''), COALESCE(m.hidden,0), COALESCE(s.speed,-1), COALESCE(s.strip,''), COALESCE(f.folders,''),
                    COALESCE((SELECT GROUP_CONCAT(kind) FROM auto_scripts a WHERE a.key=v.key), ''),
                    COALESCE((SELECT GROUP_CONCAT(path, '|') FROM auto_scripts a WHERE a.key=v.key), ''), COALESCE(s.meta,'')
             FROM videos v LEFT JOIN video_meta m ON m.key=v.key LEFT JOIN script_stats s ON s.script_path=v.script_path AND v.script_path<>''
                  LEFT JOIN item_folders f ON f.key=v.key
             ORDER BY v.added DESC, v.name",
        )?;
        let rows = st.query_map([], |r| {
            let auto_paths: String = r.get(22)?;
            let auto_vers = auto_paths.split('|').map(|p| vers.get(p).map_or("", |v| v.as_str())).collect::<Vec<_>>().join("|");
            Ok(VideoRow {
                id: r.get(0)?, key: r.get(1)?, source: r.get(2)?, eagle_id: r.get(3)?, name: r.get(4)?,
                video_path: r.get(5)?, script_path: r.get(6)?, thumb_path: r.get(7)?, duration: r.get(8)?,
                size: r.get(9)?, added: r.get(10)?, auto: r.get::<_, i64>(11)? != 0, plays: r.get(12)?,
                last_played: r.get(13)?, last_pos: r.get(14)?, fav: r.get::<_, i64>(15)? != 0,
                tags: r.get(16)?, hidden: r.get::<_, i64>(17)? != 0, speed: r.get(18)?, strip: r.get(19)?, folders: r.get(20)?,
                autos: r.get(21)?, auto_paths, script_meta: r.get(23)?, auto_vers,
            })
        })?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn get(&self, id: i64) -> Result<Option<VideoRow>> {
        Ok(self.list()?.into_iter().find(|v| v.id == id))
    }

    pub fn find_by_video_path(&self, path: &str) -> Result<Option<VideoRow>> {
        let p = path.to_lowercase();
        Ok(self.list()?.into_iter().find(|v| v.video_path.to_lowercase() == p))
    }

    /// Insert or update one pair found by a scan. Keeps play counts and settings.
    #[allow(clippy::too_many_arguments)]
    pub fn upsert(&self, key: &str, source: &str, eagle_id: &str, name: &str, video: &str, script: &str, thumb: &str,
                  duration: f64, size: i64, added: i64, auto: bool, scan_gen: i64) -> Result<()> {
        let c = self.conn.lock();
        c.execute(
            "INSERT INTO videos (key,source,eagle_id,name,video_path,script_path,thumb_path,duration,size,added,auto,seen)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
             ON CONFLICT(key) DO UPDATE SET source=?2, eagle_id=?3, name=?4, video_path=?5, script_path=?6,
               thumb_path=CASE WHEN ?7 <> '' THEN ?7 ELSE thumb_path END,
               duration=CASE WHEN ?8 > 0 THEN ?8 ELSE duration END, size=?9, auto=?11, seen=?12",
            params![key, source, eagle_id, name, video, script, thumb, duration, size, added, auto as i64, scan_gen],
        )?;
        Ok(())
    }

    pub fn remove_unseen(&self, source: &str, scan_gen: i64) -> Result<usize> {
        let c = self.conn.lock();
        let n = c.execute("DELETE FROM videos WHERE source=?1 AND seen<>?2", params![source, scan_gen])?;
        c.execute("DELETE FROM auto_scripts WHERE key NOT IN (SELECT key FROM videos)", [])?;
        Ok(n)
    }

    /// 1.5.0 – a video has a new path, so a new key: everything kept under the old one follows. `map` gives a script's new
    /// path (None = it stayed where it was). What an earlier video at that place left behind goes.
    pub fn rekey(&self, old: &str, new: &str, video: &str, map: &dyn Fn(&str) -> Option<String>) -> Result<()> {
        let mut c = self.conn.lock();
        let t = c.transaction()?;
        let script: Option<String> = t.query_row("SELECT script_path FROM videos WHERE key=?1", params![old], |r| r.get(0)).optional()?;
        let autos: Vec<String> = { let mut st = t.prepare("SELECT path FROM auto_scripts WHERE key=?1")?; st.query_map(params![old], |r| r.get(0))?.filter_map(|x| x.ok()).collect() };
        if old != new {
            for tab in ["videos", "favorites", "video_meta", "video_settings", "script_choice", "item_folders", "auto_scripts"] {
                t.execute(&format!("DELETE FROM {tab} WHERE key=?1"), params![new])?;
                t.execute(&format!("UPDATE {tab} SET key=?2 WHERE key=?1"), params![old, new])?;
            }
        }
        t.execute("UPDATE videos SET video_path=?2 WHERE key=?1", params![new, video])?;
        for p in script.iter().chain(autos.iter()).filter(|p| !p.is_empty()) {
            let Some(n) = map(p).filter(|n| n != p) else { continue };
            t.execute("UPDATE videos SET script_path=?3 WHERE key=?1 AND script_path=?2", params![new, p, n])?;
            t.execute("UPDATE auto_scripts SET path=?3 WHERE key=?1 AND path=?2", params![new, p, n])?;
            t.execute("UPDATE OR REPLACE script_stats SET script_path=?2 WHERE script_path=?1", params![p, n])?;
        }
        t.commit()?;
        Ok(())
    }
    /// Every video file something is kept for – also one that's not in the library right now
    pub fn file_keys(&self) -> Result<Vec<String>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT key FROM videos UNION SELECT key FROM favorites UNION SELECT key FROM video_meta UNION SELECT key FROM video_settings UNION SELECT key FROM script_choice")?;
        Ok(st.query_map([], |r| r.get::<_, String>(0))?.filter_map(|x| x.ok()).filter(|k| k.starts_with("file:")).collect())
    }

    /// All saved steamyscript versions of a video (replaces what was known): (kind, path)
    pub fn set_autos(&self, key: &str, autos: &[(String, String)]) -> Result<()> {
        let c = self.conn.lock();
        c.execute("DELETE FROM auto_scripts WHERE key=?1", params![key])?;
        for (kind, path) in autos {
            c.execute("INSERT OR REPLACE INTO auto_scripts (key,kind,path) VALUES (?1,?2,?3)", params![key, kind, path])?;
        }
        Ok(())
    }

    /// 1.3.26 – a steamyscript got a new name (Rename them… / Undo, found its video again): every table follows
    pub fn rename_script(&self, old: &str, new: &str) -> Result<()> {
        let c = self.conn.lock();
        c.execute("UPDATE auto_scripts SET path=?2 WHERE path=?1", params![old, new])?;
        c.execute("UPDATE videos SET script_path=?2 WHERE script_path=?1", params![old, new])?;
        c.execute("DELETE FROM script_stats WHERE script_path=?1", params![old])?;
        Ok(())
    }
    /// 1.3.26 – every steamyscript version the library knows: (video key, slot, path, video path, video name)
    pub fn all_autos(&self) -> Vec<(String, String, String, String, String)> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT a.key, a.kind, a.path, v.video_path, v.name FROM auto_scripts a JOIN videos v ON v.key = a.key") else { return vec![] };
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)));
        rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    }

    /// One newly saved version.
    pub fn add_auto(&self, key: &str, kind: &str, path: &str) -> Result<()> {
        let kind = crate::autoscript::slot(kind, path);   // (1.3.18) Classic and Pro side by side
        let c = self.conn.lock();
        c.execute("INSERT OR REPLACE INTO auto_scripts (key,kind,path) VALUES (?1,?2,?3)", params![key, kind, path])?;
        Ok(())
    }

    /// The saved versions of a video, files that are gone left out: (kind, path)
    pub fn autos(&self, key: &str) -> Vec<(String, String)> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT kind, path FROM auto_scripts WHERE key=?1") else { return vec![] };
        let rows = st.query_map(params![key], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)));
        let mut v: Vec<(String, String)> = rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default();
        v.retain(|(_, p)| std::path::Path::new(p).exists());
        v.sort_by_key(|(k, _)| (crate::autoscript::KINDS.iter().position(|x| *x == crate::autoscript::kind_of_slot(k)).unwrap_or(9), crate::autoscript::slot_is_pro(k)));
        v
    }

    pub fn set_orphans(&self, source: &str, items: &[(String, String)]) -> Result<()> {
        let c = self.conn.lock();
        c.execute("DELETE FROM orphans WHERE source=?1", params![source])?;
        for (path, name) in items {
            c.execute("INSERT OR REPLACE INTO orphans (script_path,name,source) VALUES (?1,?2,?3)", params![path, name, source])?;
        }
        Ok(())
    }

    pub fn orphans(&self) -> Result<Vec<(String, String)>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT script_path,name FROM orphans ORDER BY name")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    /// A folder video's new thumbnail (by its key – a row's id can belong to another video after a rescan)
    pub fn set_thumb(&self, key: &str, thumb: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET thumb_path=?2 WHERE key=?1", params![key, thumb])?;
        Ok(())
    }
    /// the video's script path as the library knows it (1.3.18)
    pub fn script_of(&self, key: &str) -> Option<String> {
        self.conn.lock().query_row("SELECT script_path FROM videos WHERE key=?1", params![key], |r| r.get(0)).optional().ok().flatten()
    }
    pub fn thumb_of(&self, key: &str) -> Option<String> {
        self.conn.lock().query_row("SELECT thumb_path FROM videos WHERE key=?1", params![key], |r| r.get(0)).optional().ok().flatten()
    }

    /// (videos, favorites, per-video settings, videos with play history)
    pub fn counts(&self) -> Result<(i64, i64, i64, i64)> {
        let c = self.conn.lock();
        let n = |q: &str| c.query_row(q, [], |r| r.get::<_, i64>(0));
        Ok((
            n("SELECT COUNT(*) FROM videos")?,
            n("SELECT COUNT(*) FROM favorites")?,
            n("SELECT COUNT(*) FROM video_settings")?,
            n("SELECT COUNT(*) FROM videos WHERE plays>0 OR last_played>0 OR last_pos>0")?,
        ))
    }

    /// Privacy: forget how often / when videos were played and where they stopped
    /// 1.3.3: a deleted steamyscript was still the video's script in the list – reopened, the video tried to load the
    /// gone file, ended in an error and offered no way to make a new one ("it just does not give me another ability to
    /// redo the generation"). Forget it there (and whether the video counts as auto).
    pub fn forget_script_path(&self, key: &str, path: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET script_path='', auto=0 WHERE key=?1 AND lower(script_path)=lower(?2)", params![key, path])?;
        Ok(())
    }

    /// 1.5.3 – its own script is gone: a steamyscript it has is the video's script now
    pub fn set_auto_script(&self, key: &str, path: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET script_path=?2, auto=1 WHERE key=?1 AND script_path=''", params![key, path])?;
        Ok(())
    }

    pub fn clear_history(&self) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET plays=0, last_played=0, last_pos=0", [])?;
        Ok(())
    }

    /// A new-user test that keeps the library (1.2.0, dev): the videos, favourites, tags and hidden ones stay – what
    /// you set per video, which script plays and the play history go, so it plays like the first time
    pub fn forget_per_video(&self) -> Result<()> {
        self.conn.lock().execute_batch("DELETE FROM video_settings; DELETE FROM script_choice;")?;
        self.clear_history()
    }

    /// Privacy: the thumbnails were deleted – forget their paths so they are made again
    pub fn clear_thumbs(&self) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET thumb_path=''", [])?;
        Ok(())
    }

    /// Privacy: empty the whole library (the next resync finds the videos again)
    pub fn clear_all(&self) -> Result<()> {
        let c = self.conn.lock();
        c.execute_batch("DELETE FROM videos; DELETE FROM orphans; DELETE FROM video_settings; DELETE FROM favorites; DELETE FROM video_meta; DELETE FROM script_stats; DELETE FROM item_folders; DELETE FROM auto_scripts;")?;
        let _ = c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
        Ok(())
    }

    pub fn set_duration(&self, key: &str, d: f64) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET duration=?2 WHERE key=?1", params![key, d])?;
        Ok(())
    }

    pub fn set_fav(&self, key: &str, on: bool) -> Result<()> {
        let c = self.conn.lock();
        if on {
            c.execute("INSERT OR IGNORE INTO favorites (key, added) VALUES (?1, ?2)", params![key, now_secs()])?;
        } else {
            c.execute("DELETE FROM favorites WHERE key=?1", params![key])?;
        }
        Ok(())
    }

    pub fn is_fav(&self, key: &str) -> bool {
        self.conn
            .lock()
            .query_row("SELECT 1 FROM favorites WHERE key=?1", params![key], |_| Ok(()))
            .optional()
            .ok()
            .flatten()
            .is_some()
    }

    /// The user's own tags for a video (cleaned up: trimmed, no doubles, at most 20)
    pub fn set_tags(&self, key: &str, tags: &[String]) -> Result<String> {
        let mut clean: Vec<String> = vec![];
        for t in tags {
            let t = t.replace(',', " ").split_whitespace().collect::<Vec<_>>().join(" ");
            let t: String = t.chars().take(40).collect();
            if !t.is_empty() && !clean.iter().any(|c| c.to_lowercase() == t.to_lowercase()) { clean.push(t); }
        }
        clean.truncate(20);
        let joined = clean.join(",");
        self.conn.lock().execute(
            "INSERT INTO video_meta (key,tags) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET tags=?2",
            params![key, joined],
        )?;
        Ok(joined)
    }

    /// Eagle: the folders a video is in
    pub fn set_folders(&self, key: &str, folders: &[String]) -> Result<()> {
        self.conn.lock().execute(
            "INSERT INTO item_folders (key,folders) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET folders=?2",
            params![key, folders.join(",")],
        )?;
        Ok(())
    }

    pub fn set_hidden(&self, key: &str, on: bool) -> Result<()> {
        self.conn.lock().execute(
            "INSERT INTO video_meta (key,hidden) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET hidden=?2",
            params![key, on as i64],
        )?;
        Ok(())
    }

    /// script path → file time it was measured at
    pub fn stats_times(&self) -> Result<std::collections::HashMap<String, i64>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT script_path, mtime FROM script_stats WHERE meta <> ''")?;   // (1.4.4: one without its metadata yet is read again)
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn set_stats(&self, script: &str, mtime: i64, speed: f64, strip: &str, meta: &str) -> Result<()> {
        self.conn.lock().execute(
            "INSERT INTO script_stats (script_path,mtime,speed,strip,meta) VALUES (?1,?2,?3,?4,?5)
             ON CONFLICT(script_path) DO UPDATE SET mtime=?2, speed=?3, strip=?4, meta=?5",
            params![script, mtime, speed, strip, meta],
        )?;
        Ok(())
    }

    pub fn mark_played(&self, id: i64) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET plays=plays+1, last_played=?2 WHERE id=?1", params![id, now_secs()])?;
        Ok(())
    }

    pub fn set_last_pos(&self, id: i64, pos: f64) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET last_pos=?2 WHERE id=?1", params![id, pos])?;
        Ok(())
    }

/// Which script plays for a video that has its own funscript AND a steamyscript: "steamy" or "" (the funscript).
    pub fn script_choice(&self, key: &str) -> String {
        self.conn.lock().query_row("SELECT play FROM script_choice WHERE key=?1", params![key], |r| r.get(0)).optional().ok().flatten().unwrap_or_default()
    }

    pub fn set_script_choice(&self, key: &str, play: &str) -> Result<()> {
        let c = self.conn.lock();
        if play.is_empty() {
            c.execute("DELETE FROM script_choice WHERE key=?1", params![key])?;
        } else {
            c.execute("INSERT INTO script_choice (key,play) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET play=?2", params![key, play])?;
        }
        Ok(())
    }

    pub fn video_settings(&self, key: &str, default_offset: i32) -> VideoSettings {
        let c = self.conn.lock();
        let json: Option<String> = c
            .query_row("SELECT json FROM video_settings WHERE key=?1", params![key], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        json.and_then(|j| serde_json::from_str(&j).ok())
            .unwrap_or(VideoSettings { offset_ms: default_offset, ..Default::default() })
    }

    pub fn set_video_settings(&self, key: &str, vs: &VideoSettings) -> Result<()> {
        let json = serde_json::to_string(vs)?;
        self.conn.lock().execute(
            "INSERT INTO video_settings (key,json) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET json=?2",
            params![key, json],
        )?;
        Ok(())
    }

    pub fn all_video_settings(&self) -> Result<BTreeMap<String, serde_json::Value>> {
        let c = self.conn.lock();
        let mut st = c.prepare("SELECT key,json FROM video_settings")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        Ok(rows
            .filter_map(|r| r.ok())
            .filter_map(|(k, j)| serde_json::from_str(&j).ok().map(|v| (k, v)))
            .collect())
    }
}

// ---------------------------------------------------------------- export / import

#[derive(Serialize, Deserialize)]
pub struct ExportFile {
    pub app: String,
    pub exported: i64,
    pub settings: Settings,
    #[serde(default)]
    pub video_settings: BTreeMap<String, serde_json::Value>,
}

pub fn export_to(path: &Path, settings: &Settings, db: &Db, include_video: bool) -> Result<()> {
    let mut s = for_disk(settings);
    s.window = WindowState::default();
    let file = ExportFile {
        app: "steamytoy".into(),
        exported: now_secs(),
        settings: s,
        video_settings: if include_video { db.all_video_settings()? } else { BTreeMap::new() },
    };
    std::fs::write(path, serde_json::to_string_pretty(&file)?)?;
    Ok(())
}

pub fn import_from(path: &Path, store: &SettingsStore, db: &Db) -> Result<usize> {
    let file: ExportFile = serde_json::from_str(&std::fs::read_to_string(path)?).context("not a steamytoy settings file")?;
    if file.app != "steamytoy" {
        anyhow::bail!("not a steamytoy settings file");
    }
    let window = store.get().window;
    store.update(|s| {
        *s = file.settings;
        s.window = window;
    });
    let mut n = 0;
    for (k, v) in file.video_settings {
        if let Ok(vs) = serde_json::from_value::<VideoSettings>(v) {
            db.set_video_settings(&k, &vs)?;
            n += 1;
        }
    }
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scripts_measured_before_1_5_2_are_read_once_more() {
        let dir = std::env::temp_dir().join(format!("steamytoy-stats-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("thumbs")).unwrap();
        {
            let db = Db::open(&dir).unwrap();
            db.set_stats("a.funscript", 7, 120.0, "0f", "{}").unwrap();
            db.conn.lock().execute_batch("PRAGMA user_version=0").unwrap();   // as an older steamytoy left it
        }
        {
            let db = Db::open(&dir).unwrap();
            assert!(db.stats_times().unwrap().is_empty(), "read again: it may have been saved from steamyedit");
            db.set_stats("a.funscript", 7, 120.0, "0f", "{\"edited\":true}").unwrap();
        }
        assert_eq!(Db::open(&dir).unwrap().stats_times().unwrap().len(), 1, "only once");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_reused_row_id_never_shows_another_videos_thumbnail() {
        let dir = std::env::temp_dir().join(format!("steamytoy-thumbs-{}", std::process::id()));
        let th = dir.join("thumbs"); std::fs::create_dir_all(&th).unwrap();
        let old = th.join("1.jpg"); std::fs::write(&old, b"x").unwrap();
        let keyed = th.join("00ab-17.jpg"); std::fs::write(&keyed, b"x").unwrap();
        {
            let db = Db::open(&dir).unwrap();
            db.upsert("a", "folder", "", "A", "a.mp4", "", &old.to_string_lossy(), 0.0, 0, 0, false, 1).unwrap();
            db.upsert("b", "folder", "", "B", "b.mp4", "", &keyed.to_string_lossy(), 0.0, 0, 0, false, 1).unwrap();
        }
        let db = Db::open(&dir).unwrap();   // the next start
        assert_eq!(db.thumb_of("a").as_deref(), Some(""));   // made again
        assert!(!old.exists());
        assert_eq!(db.thumb_of("b").as_deref(), Some(keyed.to_string_lossy().as_ref()));
        drop(db); let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn broken_section_keeps_the_rest() {
        let text = r#"{"dev_sim":"vibrate","window":"oops","vibe":{"intensity":42},"library":{"folders":["D:/V"]}}"#;
        assert!(serde_json::from_str::<Settings>(text).is_err());
        let s = lenient_settings(text);
        assert_eq!(s.dev_sim, "vibrate", "got {:?}", s.dev_sim);
        assert_eq!(s.vibe.intensity, 42);
        assert_eq!(s.library.folders, vec!["D:/V".to_string()]);
        assert_eq!(s.window.w, 0); // the broken section fell back to its default
    }

    #[test]
    fn favorites_survive_a_resync() {
        let dir = std::env::temp_dir().join(format!("steamytoy-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Db::open(&dir).unwrap();
        db.upsert("eagle:1", "eagle", "1", "clip", "C:/v.mp4", "C:/v.funscript", "", 10.0, 1, 1, false, 1).unwrap();
        db.set_fav("eagle:1", true).unwrap();
        assert!(db.list().unwrap()[0].fav);
        db.remove_unseen("eagle", 2).unwrap(); // video gone from the library…
        assert!(db.list().unwrap().is_empty());
        db.upsert("eagle:1", "eagle", "1", "clip", "C:/v.mp4", "C:/v.funscript", "", 10.0, 1, 1, false, 3).unwrap();
        assert!(db.list().unwrap()[0].fav, "…and back again: still a favorite");
        db.set_fav("eagle:1", false).unwrap();
        assert!(!db.is_fav("eagle:1"));
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn simulated_toys_are_never_saved() {
        let mut s = Settings::default();
        s.dev_sim = "vibrate".into();
        s.toys.insert("Simulated vibrator".into(), ToySettings::default());
        s.toys.insert("Lovense Gush 2".into(), ToySettings::default());
        let d = for_disk(&s);
        assert_eq!(d.dev_sim, "");
        assert_eq!(d.toys.keys().cloned().collect::<Vec<_>>(), vec!["Lovense Gush 2".to_string()]);
    }
}


#[cfg(test)]
mod eagle_migration_tests {
    use super::*;
    #[test]
    fn old_eagle_setup_moves_into_the_folders() {
        let mut l = LibrarySettings { use_eagle: true, eagle_library: "D:\\Eagle\\My.library".into(), folders: vec!["D:\\Videos".into()], ..Default::default() };
        migrate_eagle(&mut l);
        assert_eq!(l.folders, vec!["D:\\Eagle\\My.library".to_string(), "D:\\Videos".to_string()]);
        assert!(!l.use_eagle);
        migrate_eagle(&mut l); // only once
        assert_eq!(l.folders.len(), 2);
        // Eagle switched on but never found: nothing to move
        let mut l = LibrarySettings { use_eagle: true, ..Default::default() };
        migrate_eagle(&mut l);
        assert!(l.folders.is_empty() && !l.use_eagle);
        // new installs don't use Eagle unless a library folder is added
        assert!(!LibrarySettings::default().use_eagle);
    }
}
