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
/// dev folders, the old Pro app's results). Nothing outside the folder is read or changed (except the videos).
pub fn profile() -> Option<&'static Path> {
    static P: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    P.get_or_init(|| std::env::var_os("STEAMYTOY_PROFILE").map(PathBuf::from).filter(|p| !p.as_os_str().is_empty())).as_deref()
}
/// (1.130.5, the user: "is it possible to have the start menu app be my regular user and then the one in download be the fresh user?")
/// `--data=<folder>` (or STEAMYTOY_DATA): everything of steamytoy in that folder, laid out like a profile (data, logs, webview), but
/// nothing else changes – no test signals, no test label, the developer's shortcuts as usual. A double-clicked exe has none, so it's
/// the normal steamytoy; a shortcut with it is another one
pub fn home() -> Option<&'static Path> {
    static H: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    H.get_or_init(|| std::env::args().find_map(|a| a.strip_prefix("--data=").map(|v| PathBuf::from(v.trim_matches('"'))))
        .or_else(|| std::env::var_os("STEAMYTOY_DATA").map(PathBuf::from)).filter(|p| !p.as_os_str().is_empty())).as_deref()
}
/// the folder that holds everything (a test profile or `--data`), None = the usual places
pub fn own() -> Option<&'static Path> { profile().or(home()) }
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

/// Road No164, only in a test profile: the answer to the next file or folder window (a path in <profile>/pick.txt, used once).
/// A script can't click Windows' own file windows
pub fn test_pick() -> Option<PathBuf> {
    let f = profile()?.join("pick.txt");
    let p = std::fs::read_to_string(&f).ok()?;
    let _ = std::fs::remove_file(&f);
    Some(PathBuf::from(p.trim())).filter(|p| !p.as_os_str().is_empty())
}

pub fn data_dir() -> PathBuf {
    let dir = match own() { Some(p) => p.join("data"), None => dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("steamytoy") };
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
    /// 1.191.0 – the first hit after a break starts a moment earlier, so the motor is up to speed when it lands (`Funscript::first_full`)
    pub first_full: bool,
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
    /// 1.179.0 (TODO 232) – a vibrator that also has a motor that thrusts (Buttplug's Oscillate), seen when it connects
    pub has_thrust: bool,
    /// … steamytoy may use it (off unless switched on), and its own limit 0..1
    pub thrust_on: bool,
    pub thrust_top: f64,
    /// 1.182.0 (TODO 238) – the lowest speed at which its motor really thrusts, found by the person (0 = not set)
    pub thrust_from: f64,
    /// 1.183.0 (TODO 239) – as many thrusts as the script has peaks: an option, off. Needs `thrust_cal`: how fast this toy thrusts,
    /// tapped along at two speeds: speed, thrusts a second, speed, thrusts a second (zeros = not measured)
    pub thrust_peaks: bool,
    pub thrust_cal: [f64; 4],
    /// 1.72.0 – "Invert the stroke" in this stroker's profile (steamyhome): up is down, for everything it plays. A mirror
    /// inside the toy's own range – the range and the stroker guard stay as they are. A video's own Invert flips it back.
    #[serde(default)]
    pub invert: bool,
}
impl Default for ToySettings {
    fn default() -> Self {
        Self { kind: "vibrate".into(), nickname: String::new(), max_vibe: 1.0, stroke_min: 5.0, stroke_max: 95.0, speed_limit: 0.8, last_connected: 0, latency_ms: 0, fine: VideoSettings::default(), setup_done: false, max_rate: 0.0, fast_send: true, first_full: true, has_air: false, air_on: false, air_top: 1, air_mode: String::new(), has_thrust: false, thrust_on: false, thrust_top: 0.3, thrust_from: 0.0, thrust_peaks: false, thrust_cal: [0.0; 4], invert: false }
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
    /// The user's library folders. (Fields older versions wrote and this one doesn't know are skipped when it loads.)
    pub folders: Vec<String>,
    /// of those folders: also show videos that have no funscript (yet)
    pub all_video_folders: Vec<String>,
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
    /// 1.3.26 – steamyscripts (the first-start setup, Settings → Library): where ("" next to the video, "folder" = auto_dir),
    /// how they're named ("" steamytoy style, "players" = under the video's name where it has no funscript, "own" =
    /// auto_suffix), (until 1.76.0 also "Keep both" when making one again), which one gets the video's name in "players"
    pub auto_place: String,
    pub auto_dir: String,
    pub auto_names: String,
    pub auto_main: String,
    pub auto_main_kind: String,
    /// what's made by default (steamylib's queue starts with it): "vibrate" / "stroke", "classic" / "pro"
    pub make_kinds: Vec<String>,
    pub make_engines: Vec<String>,
    /// 1.23.0 – what the three make boxes have on ("vibrate", "stroke+pro", "vibrate+joi" …); empty: from the two above
    pub make: Vec<String>,
    /// the setup screen was seen (its version)
    pub script_setup: u32,
}
impl Default for LibrarySettings {
    fn default() -> Self { Self { folders: vec![], all_video_folders: vec![], auto_suffix: crate::autoscript::DEFAULT_SUFFIX.into(), auto_suffix_history: vec![], last_sync: 0, continue_watching: false, one_click: false, edit_save_dir: String::new(),
        auto_place: String::new(), auto_dir: String::new(), auto_names: String::new(), auto_main: String::new(), auto_main_kind: String::new(),
        make_kinds: vec![], make_engines: vec![], make: vec![], script_setup: 0 } }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Playback {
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
    pub k4_add_now: bool,
    /// 1.5.1 – names of buttons without words, help on names with a dotted line
    pub tooltips: bool,
    /// 1.6.0 – a script fades in over this many seconds after Play (0 = off), so nothing starts at full strength …
    pub soft_start: f64,
    /// 1.26.0 – X: "" = it asks, "keep" = next to the clock, "close" = closes
    pub on_close: String,
    /// 1.30.0 – the tab steamytoy opens on: "" = 00 steamyhome, "lib", "vibe", "last" = the one open when it closed
    pub start_on: String,
    /// 1.10.2 – 1 = the old standard of 3 s was made 1 s once (a 3 picked after that stays)
    pub soft_setup: u32,
    /// … and stops after this many minutes of playing (0 = off)
    pub timer_min: u32,
    /// 1.34.1 – the fresh look's neon frame around the live pictures (off = no frame)
    pub neon_frame: bool,
    /// 1.52.0 – the brand colours whatever plays; only the script's name shows its kind's colour
    pub own_colors: bool,
    /// 1.52.0 – softens the accent colours with grey, 0–80 %
    pub color_mute: f64,
}
impl Default for Playback {
    fn default() -> Self {
        Self { show_script: true, show_keys: false, default_offset: 0, volume: 0.7, dblclick_fullscreen: true, loop_video: false,
               calm_secs: 15.0, calm_ramp: 8.0, skip_gaps: false, gap_secs: 12.0, fill_gaps: false, reset_feel: true, k4_add_now: false, tooltips: true, soft_start: 1.0, soft_setup: 0, timer_min: 0, on_close: String::new(), start_on: String::new(), neon_frame: true, own_colors: false, color_mute: 0.0 }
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
    /// (1.198.0) the hit shapes you drew (`shapes.rs`), in your order
    #[serde(deserialize_with = "crate::shapes::all")]
    pub own_shapes: Vec<crate::shapes::OwnShape>,
    /// the style new steamyscripts start with, per toy kind ("vibrate" / "stroke" → style name); none = Balanced
    pub auto_style_default: std::collections::BTreeMap<String, String>,
    /// steamyhelper's look (style, colours, size, trail …) – set in the window, kept as it is
    pub helper: serde_json::Value,
    /// saving a steamyscript style also keeps the steamyhelper look (on unless switched off)
    pub style_keep_helper: bool,
    /// (1.190.0) 1 = your looks, treats and Hero's keep have moved into the styles (the window does it once, `styMove`) · 2 = treats became the helper's effect Hearts (1.216.0)
    pub styles_setup: u32,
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
    /// in the player: "all" = the whole picture, "boxes" = only the boxes drawn on a paused picture,
    /// "move" (1.26.0) = the body parts the AI finds, also while it plays, "window" (1.160.0) = all black but one rectangle you drew
    pub area: String,
    /// … the faces too
    pub faces: bool,
    /// 1.24.0: the key for a covered picture on the clipboard ("" = none); Ctrl+Shift+D since 1.35.0
    pub key: String,
    /// 1.35.0 (feedback 1.34.1-01: "CTRL+D just clicks censored mode on and off again, it doesnt stay censored"): the key that switches censored mode on and off
    pub toggle_key: String,
    /// 1.35.0: an old "Ctrl+D" picture key was moved to Ctrl+Shift+D once
    pub key_moved: bool,
    /// 1.87.0: the feedback picture's own key (None = F19, "" = none). The window kept it since 1.40.1, but it was never saved
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fb_key: Option<String>,
    /// 1.160.0, area "window": the one rectangle that stays visible, per video (its key) – x, y, width, height in parts of the picture
    pub wins: BTreeMap<String, [f64; 4]>,
    /// … how much darker what's behind it is (0 … 100)
    pub win_dark: u32,
}
impl Default for Censor {
    fn default() -> Self {
        Self { on: false, names: true, look: "pixel".into(), strength: 100, color: "real".into(), player: true, pictures: true, folders: true, ai: true, area: "all".into(), faces: false, key: "Ctrl+Shift+D".into(), toggle_key: "Ctrl+D".into(), key_moved: false, fb_key: None, wins: BTreeMap::new(), win_dark: 0 }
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
            own_shapes: vec![],
            auto_style_default: Default::default(),
            helper: serde_json::Value::Null,
            style_keep_helper: true,
            styles_setup: 0,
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
    /// (bug hunt B14) the file on the disk couldn't be read at the start: it's copied away before anything is written over it
    unread: std::sync::atomic::AtomicBool,
    /// (bug hunt B22) why the last save didn't work ("" = it did)
    problem: Mutex<String>,
    /// for the window, once: 0 = read as always · 1 = damaged, the copy from the last start was taken · 2 = nothing could be kept
    pub rescued: std::sync::atomic::AtomicU8,
    /// (1.190.0) the styles as their files are now
    styles: Mutex<Option<Vec<crate::autoscript::Style>>>,
    shapes: Mutex<Option<Vec<crate::shapes::OwnShape>>>,
}

/// (bug hunt B14) the settings as they were at the last start that could read them
pub const SETTINGS_KEPT: &str = "settings.last good.json";
/// (1.190.0) the settings as they were before the styles got files of their own, kept once
pub const BEFORE_STYLES: &str = "settings before 1.190.json";

/// A file somebody else holds for a moment is tried again for `wait`; only "it isn't there" counts as a first start
fn read_patiently(path: &Path, wait: std::time::Duration) -> std::io::Result<Vec<u8>> {
    let t0 = std::time::Instant::now();
    loop {
        match std::fs::read(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound && t0.elapsed() < wait => std::thread::sleep(std::time::Duration::from_millis(50)),
            r => return r,
        }
    }
}

impl SettingsStore {
    pub fn load(dir: &Path) -> Self {
        let path = dir.join("settings.json");
        let kept = dir.join(SETTINGS_KEPT);
        let last_good = || std::fs::read_to_string(&kept).ok().and_then(|t| serde_json::from_str::<Settings>(&t).ok());
        let (mut rescued, mut unread) = (0u8, false);
        let mut data: Settings = match read_patiently(&path, std::time::Duration::from_secs(2)) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Settings::default(), // first start
            // (bug hunt B14) it's there, but it can't be read: before, that counted as a first start, and the first-start values went over it
            Err(e) => {
                log::error!("[settings] settings.json can't be read ({e})");
                unread = true;
                let g = last_good(); rescued = if g.is_some() { 1 } else { 2 }; g.unwrap_or_default()
            }
            Ok(bytes) => {
                let text = String::from_utf8_lossy(&bytes);
                let text = text.trim_start_matches('\u{feff}');
                match serde_json::from_str::<Settings>(text) {
                    Ok(s) => {
                        let _ = std::fs::write(&kept, text);
                        let old = dir.join(BEFORE_STYLES); if s.styles_setup == 0 && !old.exists() { let _ = std::fs::write(old, text); }
                        s
                    }
                    // (B14) nothing in it can be kept (cut off, empty after a power cut): the copy from the last start
                    Err(e) if !serde_json::from_str::<serde_json::Value>(text).is_ok_and(|v| v.is_object()) => {
                        log::error!("[settings] settings.json is damaged ({e})");
                        let _ = std::fs::copy(&path, dir.join("settings.unreadable.json"));
                        let g = last_good(); rescued = if g.is_some() { 1 } else { 2 }; g.unwrap_or_default()
                    }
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
        bring_up(&mut data);
        crate::styles::bring_in(dir, &mut data.auto_styles);   // (1.190.0)
        crate::shapes::bring_in(dir, &mut data.own_shapes);   // (1.198.0)
        crate::autoscript::set_naming(&data.library);
        let s = Self { path, data: RwLock::new(data), write_lock: Mutex::new(()), unread: unread.into(), problem: Default::default(), rescued: rescued.into(), styles: Default::default(), shapes: Default::default() };
        let _ = s.save();
        s
    }

    /// Saved immediately (write to temp file, then rename) so a crash never loses settings.
    pub fn save(&self) -> Result<()> {
        let _g = self.write_lock.lock();
        let json = serde_json::to_string_pretty(&for_disk(&self.data.read()))?;
        if self.unread.load(std::sync::atomic::Ordering::SeqCst) {   // (B14)
            std::fs::copy(&self.path, self.path.with_file_name("settings.unreadable.json")).context("the old settings file can't be read")?;
            self.unread.store(false, std::sync::atomic::Ordering::SeqCst);
        }
        let tmp = self.path.with_extension("json.tmp");
        {   // (B14: really on the disk before it takes the old one's place, or a power cut leaves an empty file)
            use std::io::Write;
            let mut f = std::fs::File::create(&tmp)?;
            f.write_all(json.as_bytes())?;
            f.sync_all()?;
        }
        std::fs::rename(&tmp, &self.path)?;
        // (1.190.0) your styles are files of their own too, written when one changed. The settings are safe by now, so a file that can't be
        // written is only a line in the log: the next change tries again
        let now = self.data.read().auto_styles.clone(); let mut was = self.styles.lock();
        if was.as_ref() != Some(&now) {
            match crate::styles::sync(self.path.parent().unwrap_or(Path::new(".")), was.as_deref().unwrap_or_default(), &now) {
                Ok(()) => *was = Some(now),
                Err(e) => log::warn!("[styles] a style's file couldn't be written: {e}"),
            }
        }
        let now = self.data.read().own_shapes.clone(); let mut was = self.shapes.lock();   // (1.198.0: the hit shapes you drew, the same way)
        if was.as_ref() != Some(&now) {
            match crate::shapes::sync(self.path.parent().unwrap_or(Path::new(".")), was.as_deref().unwrap_or_default(), &now) {
                Ok(()) => *was = Some(now),
                Err(e) => log::warn!("[shapes] a hit shape's file couldn't be written: {e}"),
            }
        }
        Ok(())
    }
    /// (bug hunt B22) why the last change isn't on the disk, or ""
    pub fn problem(&self) -> String { self.problem.lock().clone() }

    pub fn update<F: FnOnce(&mut Settings)>(&self, f: F) {
        f(&mut self.data.write());
        let r = self.save();
        if let Err(e) = &r { log::error!("[settings] saving failed: {e}"); }
        *self.problem.lock() = r.err().map(|e| e.to_string()).unwrap_or_default();
    }

    pub fn get(&self) -> Settings {
        self.data.read().clone()
    }
}

/// The one-time changes: what an older steamytoy wrote becomes what this one means. At every start, and (1.87.0) also for a backup that's
/// loaded: one from 1.17 kept its old script name and old starting values until the next start.
fn bring_up(data: &mut Settings) {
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
    // 1.46.0: and "steamyscript" (the default 1.3.26 – 1.45.0) moves to "steamybeatscript" the same way
    if [crate::autoscript::OLD_DEFAULT_SUFFIX, crate::autoscript::PREV_DEFAULT_SUFFIX].iter().any(|o| data.library.auto_suffix.trim().eq_ignore_ascii_case(o)) {
        let old = data.library.auto_suffix.clone();
        if !data.library.auto_suffix_history.iter().any(|h| h.eq_ignore_ascii_case(&old)) { data.library.auto_suffix_history.push(old); }
        data.library.auto_suffix = crate::autoscript::DEFAULT_SUFFIX.into();
    }
    // 1.3.26: a word of your own from before is the "own" naming now
    // 1.10.2 (user: "it should be one second"): whoever still has the old standard gets the new one, once
    if data.playback.soft_setup == 0 { if data.playback.soft_start == 3.0 { data.playback.soft_start = 1.0; } data.playback.soft_setup = 1; }
    if data.library.auto_names.is_empty() && data.library.script_setup == 0 && !data.library.auto_suffix.trim().is_empty()
        && !data.library.auto_suffix.trim().eq_ignore_ascii_case(crate::autoscript::DEFAULT_SUFFIX) { data.library.auto_names = "own".into(); }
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
            // (1.26.0: also keys that aren't in the defaults: "who turns you on" is only written once it's chosen)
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
    /// (1.85.0) how much you like it: 0 = no favourite, 1 … 5
    #[serde(default)]
    pub stars: i64,
    /// (1.85.0) marked for later · seen marked by hand (0 = as played, 1 = seen, 2 = not seen)
    #[serde(default)]
    pub later: bool,
    #[serde(default)]
    pub seen_mark: i64,
    /// the user's own tags, comma separated
    pub tags: String,
    /// hidden from the library (the file stays)
    pub hidden: bool,
    /// how fast the funscript moves on average (units per second while it moves); -1 = not measured yet
    pub speed: f64,
    /// the script's speed along the video in 48 steps, one hex digit each (0 = still … f = very fast)
    pub strip: String,
    /// the folder ids a video is in, comma separated (written by older versions only; old libraries still read)
    pub folders: String,
    /// the saved steamyscript versions, comma separated: "vibrate", "stroke", "any" (older, without a kind)
    pub autos: String,
    /// their files, "|" separated (the name says who made it and how: "… steamyscript beat vibe")
    pub auto_paths: String,
    /// 1.4.4 – what the funscript says about itself (JSON: title, creator, tags, performers …) – "" / "{}" = nothing
    pub script_meta: String,
    /// 1.12.0 – the steamytoy version that made each file of auto_paths, "|" separated ("old" = before 1.3.26, "" = not read yet)
    pub auto_vers: String,
    /// 1.24.0 – and each file's own script version, "vibrate+pro:6" (versions.rs), "|" separated
    pub auto_svs: String,
    /// 1.46.3 – steamyfix made a version of its funscript in steamytoy's own folder: "vibrate", "stroke" (comma separated; filled by library_list)
    #[serde(default)]
    pub fixed: String,
    /// 1.178.0 – and their versions, "vibrate+fix:4" (comma separated; filled by library_list)
    #[serde(default)]
    pub fixed_svs: String,
    /// 1.84.0 – what its handmade funscripts are made for: "vibrate", "stroke" or both (comma separated; filled by library_list)
    #[serde(default)]
    pub fun_kinds: String,
    /// 1.66.7 – the script you picked for this video in steamygen ("fun", "classic", "pro", "joi", "steamy"; "" = none, the order decides)
    #[serde(default)]
    pub choice: String,
    /// 1.90.0 – the same video in other folders too (twins.rs; only in `Db::clips`, the lists here keep one row per file)
    #[serde(default)]
    pub also: Vec<crate::twins::Place>,
}

/// (1.184.0) `Db::clip_rows`: (key, kind, path) · (key, which one plays) · (key, how the player was set) · (key, its script, auto)
#[derive(Default, Debug)]
pub struct ClipRows { autos: Vec<(String, String, String)>, choice: Vec<(String, Option<String>)>, settings: Vec<(String, String)>, plays: Vec<(String, String, i64)> }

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
    /// Vibrator: below this much of the line (0..0.5) the toy is off instead of humming low; 0 = off · (1.210.0) -0.5..0: the top is cut, -0.1 = nothing over 90 %
    pub quiet_below: f64,
    /// 1.3.0 – Contrast (0..1): low parts lower, high parts higher, each level at its own moment (the timing stays)
    pub contrast: f64,
    /// 1.66.0 – Contrast split (the user: "two sliders controling how extreme it can go at the peaks and how low it can go at the
    /// lowest, basically like contrast, but split"): Peaks (0..1) pushes the strong parts up, Lows (0..1) the weak parts down.
    /// An old Contrast counts for both until one of them is moved. (1.210.0: -1..0 the other way round, `contrast_split`)
    pub peaks: f64,
    pub lows: f64,
    /// 0.25.0 – stretch the script's own lowest … highest point to the whole range
    pub fill_range: bool,
    /// Vibrator: never below this (0..0.3) while the script moves – a low hum instead of nothing
    pub base_level: f64,
    /// Vibrator: strong parts pulse (0 = off … 1 = deep)
    pub pulse: f64,
    /// Stroker: moves smaller than this (units) are left out (the toy only turns at real turns); 6 = as before
    pub min_move: f64,
    /// 1.30.2 – Vibrator: a quick hit stays up 150 ms before it falls, so the motor has time to get there (user: "not
    /// using 100% of my toy", "the vibration felt much stronger in vibe than in gen")
    pub full_hits: bool,
    /// 1.41.1 – how a kept hit falls afterwards: "punchy" (fast, the dips between hits stay – the user's pick after
    /// `analysis/pro vibe contrast (2026-12-06).html`) or "smooth" (1.30.2's slow fall)
    pub hit_style: String,
    /// 1.63.0 – Vibrator: Bump width (0..1), a sideways Contrast – each bump ends sooner (up to 70 %) and drops straight down; its start stays on the beat
    pub bump_width: f64,
    /// (1.151.2) Vibrator: Hero plays every dot, also faster than the toy's top speed (set by the window when it plays, never kept)
    #[serde(skip_serializing)]
    pub every_hit: bool,
}
impl Default for VideoSettings {
    fn default() -> Self {
        Self { offset_ms: 0, stroke_min: None, stroke_max: None, speed_limit: None, strength: 1.0, curve: "linear".into(), smoothing: 0.0, invert: false,
               follow: "line".into(), speed_fit: true, skip_holds: true, hold_secs: 3.0, stroke_shape: "straight".into(), quiet_below: 0.0, contrast: 0.0, peaks: 0.0, lows: 0.0,
               fill_range: false, base_level: 0.0, pulse: 0.0, min_move: 6.0, full_hits: true, hit_style: "punchy".into(), bump_width: 0.0, every_hit: false }
    }
}

pub struct Db {
    pub(crate) conn: Mutex<Connection>,
}

/// (1.180.0) a script file as it was looked at: changed (ns since 1970), size, made for vibrators? (None: not a handmade one)
pub type Hand = (i64, u64, Option<bool>);
impl Db {
    /// (bug hunt F22) A library file that can't be opened no longer stops steamytoy at the start: it is moved aside as
    /// `library.unreadable.db` (an older one of that name gets a number, nothing is deleted) and an empty library begins.
    /// The folders are still in the settings, so the videos come back with the next sync; stars, tags and the history are in
    /// the file that was moved aside. true = that happened.
    /// Only for a file that is really damaged or not ours (`damaged`). Anything that can pass (the file busy or locked for a moment,
    /// a disk that isn't ready, an antivirus holding it) is tried again for about 2 seconds and then fails as it always did:
    /// the library with its stars, tags and history is never put aside for that
    pub fn open_or_fresh(dir: &Path) -> Result<(Self, bool)> {
        let t0 = std::time::Instant::now();
        loop {
            let e = match Self::open(dir) { Ok(db) => return Ok((db, false)), Err(e) => e };
            if !Self::damaged(&e) {
                if t0.elapsed() < std::time::Duration::from_secs(2) { std::thread::sleep(std::time::Duration::from_millis(250)); continue; }
                log::error!("[library] library.db can't be opened right now ({e:#}): left where it is");
                return Err(e);
            }
            {
                log::error!("[library] library.db can't be opened ({e:#}): moved aside, starting with an empty library");
                let mut to = dir.join("library.unreadable.db");
                let mut i = 2; while to.exists() { to = dir.join(format!("library.unreadable ({i}).db")); i += 1; }
                std::fs::rename(dir.join("library.db"), &to).context("move the unreadable library.db aside")?;
                for x in ["library.db-wal", "library.db-shm"] { let p = dir.join(x); if p.exists() { let _ = std::fs::rename(&p, dir.join(format!("{}.{x}", to.file_stem().and_then(|s| s.to_str()).unwrap_or("library.unreadable")))); } }
                RESCUED.store(true, std::sync::atomic::Ordering::SeqCst);
                return Ok((Self::open(dir)?, true));
            }
        }
    }
    /// is this open error a damaged or foreign file? SQLite's "not a database" and "corrupt", or a step of the set-up that fails
    /// on a file that could be read was here once, taken out (see below). Busy, locked, can't open, I/O, no rights, disk full: no
    fn damaged(e: &anyhow::Error) -> bool {
        use rusqlite::ErrorCode as C;
        e.chain().filter_map(|x| x.downcast_ref::<rusqlite::Error>()).any(|x| match x {
            rusqlite::Error::SqliteFailure(f, _) => matches!(f.code, C::NotADatabase | C::DatabaseCorrupt),
            // (bug hunt F22) a plain SQL error in the set-up is NOT damage: an older steamytoy opening a newer library, or a
            // set-up step with a bug of ours, would put a good library aside. Only "not a database" and "corrupt" count
            _ => false,
        })
    }
    pub fn open(dir: &Path) -> Result<Self> {
        let conn = Connection::open(dir.join("library.db")).context("open library.db")?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS videos (
                id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, source TEXT NOT NULL,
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
             -- (older versions: the folder ids a video is in)
             CREATE TABLE IF NOT EXISTS script_hand (script_path TEXT PRIMARY KEY, at INTEGER NOT NULL, len INTEGER NOT NULL, rule INTEGER NOT NULL, hand INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS item_folders (key TEXT PRIMARY KEY, folders TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS auto_scripts (key TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (key, kind));
             CREATE TABLE IF NOT EXISTS script_choice (key TEXT PRIMARY KEY, play TEXT NOT NULL);",
        )?;
        // 1.85.0 – stars (a favourite has 1 to 5; the ones from before start with 3), watch later, and seen marked by hand (1 = seen, 2 = not seen)
        let _ = conn.execute("ALTER TABLE favorites ADD COLUMN stars INTEGER NOT NULL DEFAULT 3", []);
        let _ = conn.execute("ALTER TABLE video_meta ADD COLUMN later INTEGER NOT NULL DEFAULT 0", []);
        let _ = conn.execute("ALTER TABLE video_meta ADD COLUMN seen INTEGER NOT NULL DEFAULT 0", []);
        // 1.4.4 – what each funscript says about itself (its metadata: creator, tags, performers …) as JSON; "" = not read yet
        let _ = conn.execute("ALTER TABLE script_stats ADD COLUMN meta TEXT NOT NULL DEFAULT ''", []);
        // 1.5.2 – and whether steamyedit saved it: every script is read once more, then never again
        if conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0)).unwrap_or(0) < 11 {   // (11 = 1.215.1: Hero's by how close its dots are · 10 = 1.215.0: hills, breaks and crazy parts · 9 = 1.214.0: the heatmap's three steps · 8 = 1.211.0: white = the script's own hotspots · 7 = 1.208.0: one heat scale · 6 = 1.199.1: the strips say how wild it gets · 2 = 1.12.0: the version that made a steamyscript · 3 = 1.22.0: the Heat line · 4 = 1.24.0: the script's own version · 5 = 1.178.0: Hero's)
            let _ = conn.execute_batch("UPDATE script_stats SET meta=''; PRAGMA user_version=11;");
        }
        forget_numbered_thumbs(&conn, &dir.join("thumbs"));
        Ok(Self { conn: Mutex::new(conn) })
    }

    pub fn list(&self) -> Result<Vec<VideoRow>> {
        let c = self.conn.lock();
        let vers: std::collections::HashMap<String, (String, String)> = {
            let mut st = c.prepare("SELECT s.script_path, s.meta FROM script_stats s WHERE s.script_path IN (SELECT path FROM auto_scripts)")?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            rows.filter_map(|r| r.ok()).filter_map(|(p, m)| { let m = serde_json::from_str::<serde_json::Value>(&m).ok()?; Some((p, (m["ver"].as_str()?.to_string(), m["sv"].as_str().unwrap_or("").to_string()))) }).collect()
        };
        let mut st = c.prepare(
            "SELECT v.id,v.key,v.source,'',v.name,v.video_path,v.script_path,v.thumb_path,v.duration,v.size,v.added,v.auto,
                    v.plays,v.last_played,v.last_pos, v.key IN (SELECT key FROM favorites),
                    COALESCE(m.tags,''), COALESCE(m.hidden,0), COALESCE(s.speed,-1), COALESCE(s.strip,''), COALESCE(f.folders,''),
                    COALESCE((SELECT GROUP_CONCAT(kind) FROM auto_scripts a WHERE a.key=v.key), ''),
                    COALESCE((SELECT GROUP_CONCAT(path, '|') FROM auto_scripts a WHERE a.key=v.key), ''), COALESCE(s.meta,''),
                    COALESCE((SELECT play FROM script_choice sc WHERE sc.key=v.key), ''),
                    COALESCE((SELECT stars FROM favorites fv WHERE fv.key=v.key), 0), COALESCE(m.later,0), COALESCE(m.seen,0)
             FROM videos v LEFT JOIN video_meta m ON m.key=v.key LEFT JOIN script_stats s ON s.script_path=v.script_path AND v.script_path<>''
                  LEFT JOIN item_folders f ON f.key=v.key
             ORDER BY v.added DESC, v.name",
        )?;
        let rows = st.query_map([], |r| {
            let auto_paths: String = r.get(22)?;
            let auto_vers = auto_paths.split('|').map(|p| vers.get(p).map_or("", |v| v.0.as_str())).collect::<Vec<_>>().join("|");
            let auto_svs = auto_paths.split('|').map(|p| vers.get(p).map_or("", |v| v.1.as_str())).collect::<Vec<_>>().join("|");
            Ok(VideoRow {
                id: r.get(0)?, key: r.get(1)?, source: r.get(2)?, name: r.get(4)?,
                video_path: r.get(5)?, script_path: r.get(6)?, thumb_path: r.get(7)?, duration: r.get(8)?,
                size: r.get(9)?, added: r.get(10)?, auto: r.get::<_, i64>(11)? != 0, plays: r.get(12)?,
                last_played: r.get(13)?, last_pos: r.get(14)?, fav: r.get::<_, i64>(15)? != 0,
                tags: r.get(16)?, hidden: r.get::<_, i64>(17)? != 0, speed: r.get(18)?, strip: r.get(19)?, folders: r.get(20)?,
                autos: r.get(21)?, auto_paths, script_meta: r.get(23)?, auto_vers, auto_svs, fixed: String::new(), fixed_svs: String::new(), fun_kinds: String::new(), choice: r.get(24)?,
                stars: r.get(25)?, later: r.get::<_, i64>(26)? != 0, seen_mark: r.get(27)?, also: vec![],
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
    pub fn upsert(&self, key: &str, source: &str, name: &str, video: &str, script: &str, thumb: &str,
                  duration: f64, size: i64, added: i64, auto: bool, scan_gen: i64) -> Result<()> {
        let c = self.conn.lock();
        c.execute(
            "INSERT INTO videos (key,source,name,video_path,script_path,thumb_path,duration,size,added,auto,seen)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
             ON CONFLICT(key) DO UPDATE SET source=?2, name=?3, video_path=?4, script_path=?5,
               thumb_path=CASE WHEN ?6 <> '' THEN ?6 ELSE thumb_path END,
               duration=CASE WHEN ?7 > 0 THEN ?7 ELSE duration END, size=?8, auto=?10, seen=?11",
            params![key, source, name, video, script, thumb, duration, size, added, auto as i64, scan_gen],
        )?;
        Ok(())
    }

    /// A folder that couldn't be read: its videos count as seen
    pub fn still_there(&self, root: &Path, scan_gen: i64) {
        let root = root.to_string_lossy().to_lowercase().replace('/', "\\").trim_end_matches(['\\', '/']).to_string() + "\\";
        let c = self.conn.lock();
        let keys: Vec<String> = c.prepare("SELECT key, video_path FROM videos WHERE source='folder'").and_then(|mut s| {
            let r = s.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
            Ok(r.flatten().filter(|(_, p)| p.to_lowercase().replace('/', "\\").starts_with(&root)).map(|(k, _)| k).collect())
        }).unwrap_or_default();
        for k in keys { let _ = c.execute("UPDATE videos SET seen=?2 WHERE key=?1", params![k, scan_gen]); }
    }

    /// (1.216.1) The number of the next look: the time, but always higher than every one before. Two looks in the same second had the
    /// same number, so the videos of a folder taken out in between stayed in the library. A script saved while a look runs takes one too:
    /// it's never lower than the look's own, so its video isn't dropped at the end (`<` in `unseen` and `remove_unseen`).
    pub fn next_look(&self, now: i64) -> i64 {
        now.max(self.conn.lock().query_row("SELECT COALESCE(MAX(seen),0) FROM videos", [], |r| r.get::<_, i64>(0)).unwrap_or(0) + 1)
    }

    /// The files the last sync didn't find: (key, source)
    pub fn unseen(&self, scan_gen: i64) -> Vec<(String, String)> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT key, source FROM videos WHERE seen<?1") else { return vec![] };
        let rows = st.query_map(params![scan_gen], |r| Ok((r.get(0)?, r.get(1)?)));
        rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    }

    /// What the last sync didn't find goes (whatever source an older version gave it), and orphans of other sources with it
    pub fn remove_unseen(&self, scan_gen: i64) -> Result<usize> {
        let c = self.conn.lock();
        let n = c.execute("DELETE FROM videos WHERE seen<?1", params![scan_gen])?;
        c.execute("DELETE FROM orphans WHERE source<>'folder'", [])?;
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
        v.sort_by_key(|(k, _)| (crate::autoscript::KINDS.iter().position(|x| *x == crate::autoscript::kind_of_slot(k)).unwrap_or(9), crate::autoscript::way_rank(k)));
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
    /// (1.80.0) a script that's gone leaves every table at once, or none. Only keeper.rs calls this
    pub fn forget_script(&self, path: &str) -> Result<()> {
        let mut c = self.conn.lock(); let t = c.transaction()?;
        // its video has no other steamyscript: which one plays isn't a question any more
        t.execute("DELETE FROM script_choice WHERE key IN (SELECT key FROM auto_scripts WHERE lower(path)=lower(?1)) AND key NOT IN (SELECT key FROM auto_scripts WHERE lower(path)<>lower(?1))", params![path])?;
        t.execute("DELETE FROM auto_scripts WHERE lower(path)=lower(?1)", params![path])?;
        t.execute("UPDATE videos SET script_path='', auto=0 WHERE lower(script_path)=lower(?1)", params![path])?;
        t.execute("DELETE FROM script_stats WHERE lower(script_path)=lower(?1)", params![path])?;
        t.execute("DELETE FROM script_hand WHERE script_path=?1", params![path.to_lowercase()])?;
        t.commit()?; Ok(())
    }
    /// (1.184.0) what the library knows about these clips' scripts, for an Undo right after one was thrown away
    pub fn clip_rows(&self, keys: &[String]) -> ClipRows {
        let c = self.conn.lock(); let mut out = ClipRows::default();
        for k in keys {
            if let Ok(mut st) = c.prepare("SELECT kind, path FROM auto_scripts WHERE key=?1") {
                if let Ok(rows) = st.query_map(params![k], |r| Ok((k.clone(), r.get(0)?, r.get(1)?))) { out.autos.extend(rows.flatten()); }
            }
            let one = |q: &str| c.query_row(q, params![k], |r| r.get::<_, String>(0)).optional().ok().flatten();
            out.choice.push((k.clone(), one("SELECT play FROM script_choice WHERE key=?1")));
            if let Some(j) = one("SELECT json FROM video_settings WHERE key=?1") { out.settings.push((k.clone(), j)); }
            if let Ok((p, a)) = c.query_row("SELECT script_path, auto FROM videos WHERE key=?1", params![k], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))) { out.plays.push((k.clone(), p, a)); }
        }
        out
    }
    /// … and back, all or nothing. A script whose file isn't there gets no entry; settings changed since stay as they are now
    pub fn clip_rows_back(&self, r: &ClipRows) -> Result<()> {
        let there = |p: &str| std::path::Path::new(p).exists();
        let mut c = self.conn.lock(); let t = c.transaction()?;
        for (k, kind, path) in r.autos.iter().filter(|x| there(&x.2)) { t.execute("INSERT OR REPLACE INTO auto_scripts (key,kind,path) VALUES (?1,?2,?3)", params![k, kind, path])?; }
        for (k, play) in &r.choice {
            t.execute("DELETE FROM script_choice WHERE key=?1", params![k])?;
            if let Some(p) = play { t.execute("INSERT INTO script_choice (key,play) VALUES (?1,?2)", params![k, p])?; }
        }
        for (k, j) in &r.settings { t.execute("INSERT OR IGNORE INTO video_settings (key,json) VALUES (?1,?2)", params![k, j])?; }
        for (k, p, a) in r.plays.iter().filter(|x| x.1.is_empty() || there(&x.1)) { t.execute("UPDATE videos SET script_path=?2, auto=?3 WHERE key=?1", params![k, p, a])?; }
        t.commit()?; Ok(())
    }
    /// (1.80.0) how many entries still name this script – the keeper looks again after a delete
    pub fn script_rows(&self, path: &str) -> usize {
        self.conn.lock().query_row("SELECT (SELECT COUNT(*) FROM auto_scripts WHERE lower(path)=lower(?1)) + (SELECT COUNT(*) FROM videos WHERE lower(script_path)=lower(?1)) + (SELECT COUNT(*) FROM script_stats WHERE lower(script_path)=lower(?1)) + (SELECT COUNT(*) FROM script_hand WHERE script_path=?2)",
            params![path, path.to_lowercase()], |r| r.get::<_, i64>(0)).unwrap_or(0) as usize
    }
    #[cfg(test)]
    pub fn test_size(&self, key: &str, size: i64) { self.conn.lock().execute("UPDATE videos SET size=?2 WHERE key=?1", params![key, size]).unwrap(); }
    /// (bug hunt B16) does the library know another video with this file name and exactly this size?
    pub fn another_with_size(&self, video: &Path, size: u64) -> bool {
        let me = video.to_string_lossy().to_lowercase();
        let c = self.conn.lock();
        let Ok(mut q) = c.prepare("SELECT video_path FROM videos WHERE size=?1") else { return false };
        let Ok(rows) = q.query_map([size as i64], |r| r.get::<_, String>(0)) else { return false };
        let found = rows.flatten().any(|p| p.to_lowercase() != me);
        found
    }
    /// (1.80.0) every steamyscript the library names, with its video – whether the file is there or not
    pub fn auto_paths(&self) -> Vec<(String, String)> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT key, path FROM auto_scripts UNION SELECT key, script_path FROM videos WHERE auto=1 AND script_path<>''") else { return vec![] };
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)));
        rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    }
    pub fn stat_paths(&self) -> Vec<String> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT script_path FROM script_stats") else { return vec![] };
        let rows = st.query_map([], |r| r.get(0));
        rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    }
    pub fn forget_stats(&self, paths: &[String]) -> Result<()> {
        let mut c = self.conn.lock(); let t = c.transaction()?;
        for p in paths { t.execute("DELETE FROM script_stats WHERE script_path=?1", params![p])?; }
        t.commit()?; Ok(())
    }
    #[cfg(test)]
    pub fn test_video(&self, key: &str, path: &str) {
        self.conn.lock().execute("INSERT INTO videos (key,source,name,video_path,script_path,thumb_path,duration,size,added,auto) VALUES (?1,'t',?1,?2,'','',10,1,1,0)", params![key, path]).unwrap();
    }
    #[cfg(test)]
    pub fn set_script_path(&self, key: &str, path: &str) { self.conn.lock().execute("UPDATE videos SET script_path=?2, auto=0 WHERE key=?1", params![key, path]).unwrap(); }
    #[cfg(test)]
    pub fn test_stat(&self, path: &str) {
        self.conn.lock().execute("INSERT INTO script_stats (script_path,mtime,speed,strip,meta) VALUES (?1,1,1.0,'','{}')", params![path]).unwrap();
    }

    /// 1.5.3 – its own script is gone: a steamyscript it has is the video's script now
    pub fn set_auto_script(&self, key: &str, path: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET script_path=?2, auto=1 WHERE key=?1 AND script_path=''", params![key, path])?;
        Ok(())
    }

    /// (1.189.1) the same for a handmade one
    pub fn set_hand_script(&self, key: &str, path: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET script_path=?2, auto=0 WHERE key=?1 AND script_path=''", params![key, path])?;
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
        c.execute_batch("DELETE FROM videos; DELETE FROM orphans; DELETE FROM video_settings; DELETE FROM favorites; DELETE FROM video_meta; DELETE FROM script_stats; DELETE FROM script_hand; DELETE FROM item_folders; DELETE FROM auto_scripts; DELETE FROM script_choice;")?;
        let _ = c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
        Ok(())
    }

    pub fn set_duration(&self, key: &str, d: f64) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET duration=?2 WHERE key=?1", params![key, d])?;
        Ok(())
    }

    /// (1.74.0) a renamed video shows its new name at once, not only after the next sync
    pub fn set_name(&self, key: &str, name: &str) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET name=?2 WHERE key=?1", params![key, name])?;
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

    /// (1.85.0) 0 takes the favourite away, 1 … 5 makes it one with so many stars
    pub fn set_stars(&self, key: &str, n: i64) -> Result<()> {
        let c = self.conn.lock();
        if n <= 0 { c.execute("DELETE FROM favorites WHERE key=?1", params![key])?; }
        else { c.execute("INSERT INTO favorites (key, added, stars) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET stars=?3", params![key, now_secs(), n.min(5)])?; }
        Ok(())
    }
    pub fn set_later(&self, key: &str, on: bool) -> Result<()> {
        self.conn.lock().execute("INSERT INTO video_meta (key,later) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET later=?2", params![key, on as i64])?;
        Ok(())
    }
    pub fn set_seen(&self, key: &str, mark: i64) -> Result<()> {
        self.conn.lock().execute("INSERT INTO video_meta (key,seen) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET seen=?2", params![key, mark.clamp(0, 2)])?;
        Ok(())
    }

    /// 1.86.0 – everything you marked, for the backup file
    pub fn marks(&self) -> Result<BTreeMap<String, Mark>> {
        let c = self.conn.lock(); let mut out: BTreeMap<String, Mark> = BTreeMap::new();
        let mut st = c.prepare("SELECT key,tags,hidden,later,seen FROM video_meta WHERE tags<>'' OR hidden<>0 OR later<>0 OR seen<>0")?;
        for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, Mark { tags: r.get(1)?, hidden: r.get::<_, i64>(2)? != 0, later: r.get::<_, i64>(3)? != 0, seen: r.get(4)?, ..Default::default() })))?.flatten() { out.insert(r.0, r.1); }
        let mut st = c.prepare("SELECT key,added,stars FROM favorites")?;
        for (k, added, stars) in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)))?.flatten() { let m = out.entry(k).or_default(); m.added = added; m.stars = Some(stars); }
        Ok(out)
    }
    /// … and back: a video in the file gets what the file says, every other one keeps its marks
    pub fn put_marks(&self, marks: &BTreeMap<String, Mark>) -> Result<()> {
        let mut c = self.conn.lock(); let t = c.transaction()?;
        for (k, m) in marks {
            t.execute("INSERT INTO video_meta (key,tags,hidden,later,seen) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(key) DO UPDATE SET tags=?2,hidden=?3,later=?4,seen=?5", params![k, m.tags, m.hidden as i64, m.later as i64, m.seen.clamp(0, 2)])?;
            match m.stars {
                Some(n) => t.execute("INSERT INTO favorites (key,added,stars) VALUES (?1,?2,?3) ON CONFLICT(key) DO UPDATE SET added=?2,stars=?3", params![k, m.added, n.clamp(1, 5)])?,
                None => t.execute("DELETE FROM favorites WHERE key=?1", params![k])?,
            };
        }
        t.commit()?; Ok(())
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

    pub fn set_hidden(&self, key: &str, on: bool) -> Result<()> {
        self.conn.lock().execute(
            "INSERT INTO video_meta (key,hidden) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET hidden=?2",
            params![key, on as i64],
        )?;
        Ok(())
    }

    /// script path → file time it was measured at
    /// (1.180.0, TODO 231) what the library knows of each handmade script without opening it: (path in small letters) → (changed, size, made for
    /// vibrators / for strokers / not a handmade one). An answer from an older rule isn't given back
    pub fn hands(&self, rule: i64) -> std::collections::HashMap<String, Hand> {
        let c = self.conn.lock();
        let Ok(mut st) = c.prepare("SELECT script_path, at, len, hand FROM script_hand WHERE rule=?1") else { return Default::default() };
        let rows = st.query_map(params![rule], |r| Ok((r.get::<_, String>(0)?, (r.get::<_, i64>(1)?, r.get::<_, i64>(2)? as u64, match r.get::<_, i64>(3)? { 0 => Some(false), 1 => Some(true), _ => None }))));
        rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    }
    /// … exactly these from now on: what was changed or is new, and nothing of a script that isn't in the library any more
    pub fn set_hands(&self, rule: i64, now: &std::collections::HashMap<String, Hand>, was: &std::collections::HashMap<String, Hand>) -> Result<()> {
        if now == was { return Ok(()); }
        let mut c = self.conn.lock(); let t = c.transaction()?;
        for p in was.keys().filter(|p| !now.contains_key(*p)) { t.execute("DELETE FROM script_hand WHERE script_path=?1", params![p])?; }
        for (p, h) in now.iter().filter(|(p, h)| was.get(*p) != Some(h)) {
            t.execute("INSERT OR REPLACE INTO script_hand (script_path,at,len,rule,hand) VALUES (?1,?2,?3,?4,?5)", params![p, h.0, h.1 as i64, rule, match h.2 { Some(false) => 0, Some(true) => 1, None => 2 }])?;
        }
        t.execute("DELETE FROM script_hand WHERE rule<>?1", params![rule])?;
        t.commit()?; Ok(())
    }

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

    /// (bug hunt F24) `key`: the clip the window means. A row number can go to another video after a resync, so a late "it stopped
    /// here" for a video that left would have marked that other one. With the key it only lands on its own clip; None = as before
    pub fn set_last_pos(&self, id: i64, key: Option<&str>, pos: f64) -> Result<()> {
        self.conn.lock().execute("UPDATE videos SET last_pos=?2 WHERE id=?1 AND (?3 IS NULL OR key=?3)", params![id, pos, key])?;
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

    /// (1.151.5) how the player was set for these clips
    pub fn forget_video_settings(&self, keys: &[String]) -> Result<()> {
        let mut c = self.conn.lock(); let t = c.transaction()?;
        for k in keys { t.execute("DELETE FROM video_settings WHERE key=?1", params![k])?; }
        t.commit()?; Ok(())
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
    /// 1.86.0 – the choices the window keeps itself (its size, pinned sliders, Show Pro …), as it sent them
    #[serde(default)]
    pub window: BTreeMap<String, String>,
    /// 1.86.0 – what you marked, per video
    #[serde(default)]
    pub marks: BTreeMap<String, Mark>,
}
/// One video's favourite, stars, tags, hidden, watch later and seen
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct Mark {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stars: Option<i64>,
    pub added: i64,
    pub tags: String,
    pub hidden: bool,
    pub later: bool,
    pub seen: i64,
}

pub fn export_to(path: &Path, settings: &Settings, db: &Db, include_video: bool, window: BTreeMap<String, String>) -> Result<()> {
    let mut s = for_disk(settings);
    s.window = WindowState::default();
    let file = ExportFile {
        app: "steamytoy".into(),
        exported: now_secs(),
        settings: s,
        video_settings: if include_video { db.all_video_settings()? } else { BTreeMap::new() },
        window,
        marks: if include_video { db.marks()? } else { BTreeMap::new() },
    };
    std::fs::write(path, serde_json::to_string_pretty(&file)?)?;
    Ok(())
}

/// (bug hunt F22) the library had to start empty this time (see `Db::open_or_fresh`): the window says so once
pub static RESCUED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// (bug hunt F90) The toy that is connected right now keeps its own entry (limits, range, timing) when the settings are
/// replaced – deleted or loaded from a backup. Before, it went on without limits: Max vibration 40 % was 100 % at once, and
/// Settings → Toys had no entry to set it again until the toy reconnected.
pub fn keep_connected_toy(new: &mut Settings, was: &Settings, active: Option<&str>) {
    if let Some((name, t)) = active.and_then(|n| was.toys.get_key_value(n)) { new.toys.insert(name.clone(), t.clone()); }
}

/// Returns the window's own choices (empty: a file from before 1.86.0). `active` = the connected toy's name, see above.
pub fn import_from(path: &Path, store: &SettingsStore, db: &Db, active: Option<&str>) -> Result<BTreeMap<String, String>> {
    let file: ExportFile = serde_json::from_str(&std::fs::read_to_string(path)?).context("not a steamytoy settings file")?;
    if file.app != "steamytoy" {
        anyhow::bail!("not a steamytoy settings file");
    }
    let was = store.get();
    let mut new = file.settings;
    bring_up(&mut new);
    crate::shapes::bring_in(Path::new(""), &mut new.own_shapes);
    crate::styles::bring_in(Path::new(""), &mut new.auto_styles);   // (1.190.0: each one has an id, so each gets its file)
    // (1.87.0) a made-up toy is never in a file: the one that's on stays on, with its limits (the page said Off while it ran)
    keep_connected_toy(&mut new, &was, active);   // (F90)
    new.dev_sim = was.dev_sim;
    new.toys.extend(was.toys.into_iter().filter(|(name, _)| is_simulated(name)));
    new.window = was.window;
    crate::autoscript::set_naming(&new.library);
    store.update(|s| *s = new);
    for (k, v) in file.video_settings {
        if let Ok(vs) = serde_json::from_value::<VideoSettings>(v) {
            db.set_video_settings(&k, &vs)?;
        }
    }
    db.put_marks(&file.marks)?;
    Ok(file.window)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// bug hunt B14: a damaged settings file never turns steamytoy into a first start without a way back
    #[test]
    fn damaged_settings_come_back_from_the_last_start() {
        let dir = std::env::temp_dir().join(format!("steamytoy-b14-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("settings.json");
        let how = |s: &SettingsStore| s.rescued.load(std::sync::atomic::Ordering::SeqCst);
        let first = SettingsStore::load(&dir);
        assert_eq!(how(&first), 0); assert!(!dir.join(SETTINGS_KEPT).exists(), "a first start has nothing to keep");
        first.update(|s| { s.toys.insert("Lovense Test".into(), ToySettings { max_vibe: 0.4, ..Default::default() }); });
        assert_eq!(first.problem(), "");
        assert_eq!(SettingsStore::load(&dir).get().toys["Lovense Test"].max_vibe, 0.4);
        // bytes that aren't text, a file cut off in the middle, an empty one: the limit is still there, and what was there is kept
        let whole = std::fs::read(&file).unwrap();
        for bad in [vec![0u8, 0xff, 0xfe, 7], whole[..whole.len() / 2].to_vec(), vec![]] {
            std::fs::write(&file, &bad).unwrap();
            let s = SettingsStore::load(&dir);
            assert_eq!(s.get().toys["Lovense Test"].max_vibe, 0.4); assert_eq!(how(&s), 1);
            assert_eq!(std::fs::read(dir.join("settings.unreadable.json")).unwrap(), bad);
        }
        // no copy from before: first-start values, said so
        std::fs::write(&file, b"x").unwrap(); std::fs::remove_file(dir.join(SETTINGS_KEPT)).unwrap();
        assert_eq!(how(&SettingsStore::load(&dir)), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }
    /// bug hunt B14 + B22: a file another program holds isn't written over, and a save that didn't work is known
    #[cfg(windows)]
    #[test]
    fn held_settings_are_never_written_over() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = std::env::temp_dir().join(format!("steamytoy-b22-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("settings.json");
        SettingsStore::load(&dir).update(|s| { s.toys.insert("Lovense Test".into(), ToySettings { max_vibe: 0.4, ..Default::default() }); });
        let was = std::fs::read(&file).unwrap();
        let hold = std::fs::OpenOptions::new().read(true).share_mode(0).open(&file).unwrap();
        let s = SettingsStore::load(&dir);
        s.update(|x| x.welcome = 9);
        assert!(!s.problem().is_empty(), "the window hears it");
        drop(hold);
        assert_eq!(std::fs::read(&file).unwrap(), was, "untouched");
        s.update(|x| x.welcome = 9);
        assert_eq!(s.problem(), ""); assert_eq!(std::fs::read(dir.join("settings.unreadable.json")).unwrap(), was, "the old one is kept before the new one takes its place");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_old_backup_gets_the_one_time_changes_too() {
        let mut s = Settings::default();
        s.library.auto_suffix = crate::autoscript::PREV_DEFAULT_SUFFIX.into(); s.playback.soft_setup = 0; s.playback.soft_start = 3.0;
        s.toys.insert("Simulated vibrator".into(), ToySettings::default()); s.toys.insert("Lovense Test".into(), ToySettings { max_vibe: 0.4, ..Default::default() });
        bring_up(&mut s);
        assert_eq!((s.library.auto_suffix.as_str(), s.playback.soft_start, s.playback.soft_setup), (crate::autoscript::DEFAULT_SUFFIX, 1.0, 1));
        assert!(s.library.auto_suffix_history.iter().any(|h| h == crate::autoscript::PREV_DEFAULT_SUFFIX));
        assert_eq!(s.toys.keys().collect::<Vec<_>>(), ["Lovense Test"]); assert_eq!(s.toys["Lovense Test"].max_vibe, 0.4);
    }

    /// bug hunt F24: "where it stopped" lands on the clip the window means, never on another one that got its row number
    #[test]
    fn where_it_stopped_goes_to_its_own_clip() {
        let dir = std::env::temp_dir().join(format!("steamytoy-lastpos-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        let db = Db::open(&dir).unwrap();
        db.test_video("clip a", "a.mp4");
        let pos = |db: &Db| db.conn.lock().query_row("SELECT last_pos FROM videos WHERE key='clip a'", [], |r| r.get::<_, f64>(0)).unwrap();
        let id: i64 = db.conn.lock().query_row("SELECT id FROM videos WHERE key='clip a'", [], |r| r.get(0)).unwrap();
        db.set_last_pos(id, Some("another clip"), 77.0).unwrap(); assert_eq!(pos(&db), 0.0);
        db.set_last_pos(id, Some("clip a"), 12.0).unwrap(); assert_eq!(pos(&db), 12.0);
        db.set_last_pos(id, None, 30.0).unwrap(); assert_eq!(pos(&db), 30.0);
        drop(db); let _ = std::fs::remove_dir_all(&dir);
    }

    /// bug hunt F22: a library file that isn't a database is moved aside and an empty one starts
    #[test]
    fn a_damaged_library_is_moved_aside() {
        let dir = std::env::temp_dir().join(format!("steamytoy-baddb-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("library.db"), b"this is not a database, it only has the name").unwrap();
        assert!(Db::open(&dir).is_err());
        let (db, fresh) = Db::open_or_fresh(&dir).unwrap();
        assert!(fresh && db.clips().unwrap().is_empty());
        assert_eq!(std::fs::read(dir.join("library.unreadable.db")).unwrap(), b"this is not a database, it only has the name");
        drop(db);
        let (_, again) = Db::open_or_fresh(&dir).unwrap(); assert!(!again, "a good library opens as always");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// bug hunt F22: a library that is only busy (another connection holds the write lock) is never moved aside
    #[test]
    fn a_busy_library_stays_where_it_is() {
        let dir = std::env::temp_dir().join(format!("steamytoy-busydb-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir).unwrap();
        // (a file in SQLite's plain journal mode: there an exclusive lock keeps every other connection out, readers too)
        let other = Connection::open(dir.join("library.db")).unwrap();
        other.execute_batch("CREATE TABLE held (x INTEGER); BEGIN EXCLUSIVE; INSERT INTO held VALUES (1);").unwrap();
        let r = Db::open_or_fresh(&dir);
        assert!(r.is_err(), "a locked library fails as before");
        assert!(dir.join("library.db").exists() && !dir.join("library.unreadable.db").exists(), "and is not moved");
        other.execute_batch("ROLLBACK;").unwrap(); drop(other);
        let (_, fresh) = Db::open_or_fresh(&dir).unwrap(); assert!(!fresh, "once it's free it opens, the same file");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// bug hunt F90: deleting the settings or loading a backup never takes the connected toy's limits away
    #[test]
    fn the_connected_toy_keeps_its_limits() {
        let mut was = Settings::default();
        was.toys.insert("Lovense Gush".into(), ToySettings { max_vibe: 0.4, ..Default::default() });
        was.toys.insert("Another".into(), ToySettings { max_vibe: 0.7, ..Default::default() });
        let mut fresh = Settings::default();
        keep_connected_toy(&mut fresh, &was, Some("Lovense Gush"));
        assert_eq!(fresh.toys.keys().collect::<Vec<_>>(), ["Lovense Gush"], "only the connected one stays");
        assert_eq!(fresh.toys["Lovense Gush"].max_vibe, 0.4);
        // a backup that knows the toy with wider limits: what is set on the running toy wins
        let mut backup = Settings::default();
        backup.toys.insert("Lovense Gush".into(), ToySettings { max_vibe: 1.0, ..Default::default() });
        keep_connected_toy(&mut backup, &was, Some("Lovense Gush"));
        assert_eq!(backup.toys["Lovense Gush"].max_vibe, 0.4);
        let mut none = Settings::default();
        keep_connected_toy(&mut none, &was, None);
        assert!(none.toys.is_empty(), "no toy connected: a reset is a reset");
    }

    #[test]
    fn a_backup_brings_the_marks_and_the_windows_choices_back() {
        let dir = std::env::temp_dir().join(format!("steamytoy-backup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);   // (an older run with the same number left its marks here)
        std::fs::create_dir_all(dir.join("thumbs")).unwrap();
        let db = Db::open(&dir).unwrap();
        db.set_stars("a", 4).unwrap(); db.set_tags("a", &["zzz tag".into(), "pov".into()]).unwrap(); db.set_later("b", true).unwrap(); db.set_hidden("c", true).unwrap();
        let was = db.marks().unwrap(); assert_eq!((was.len(), was["a"].stars, was["b"].stars), (3, Some(4), None));
        let f = dir.join("backup.json");
        export_to(&f, &Settings::default(), &db, true, BTreeMap::from([("st-ui-zoom".to_string(), "1.5".to_string())])).unwrap();
        db.clear_all().unwrap(); db.set_fav("b", true).unwrap(); db.set_fav("other", true).unwrap();
        let store = SettingsStore::load(&dir);
        assert_eq!(import_from(&f, &store, &db, None).unwrap()["st-ui-zoom"], "1.5");
        let now = db.marks().unwrap();
        for k in ["a", "b", "c"] { assert_eq!(now[k], was[k], "{k}"); }
        assert!(db.is_fav("other"), "a video that isn't in the file keeps its marks");
        export_to(&f, &Settings::default(), &db, false, BTreeMap::new()).unwrap();
        assert!(!std::fs::read_to_string(&f).unwrap().contains("zzz tag"), "without the videos: none of them is in the file");
        let _ = std::fs::remove_dir_all(&dir);
    }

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
            db.upsert("a", "folder", "A", "a.mp4", "", &old.to_string_lossy(), 0.0, 0, 0, false, 1).unwrap();
            db.upsert("b", "folder", "B", "b.mp4", "", &keyed.to_string_lossy(), 0.0, 0, 0, false, 1).unwrap();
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
        db.upsert("file:1", "folder", "clip", "C:/v.mp4", "C:/v.funscript", "", 10.0, 1, 1, false, 1).unwrap();
        db.set_fav("file:1", true).unwrap();
        assert!(db.list().unwrap()[0].fav);
        db.remove_unseen(2).unwrap(); // video gone from the library…
        assert!(db.list().unwrap().is_empty());
        db.upsert("file:1", "folder", "clip", "C:/v.mp4", "C:/v.funscript", "", 10.0, 1, 1, false, 3).unwrap();
        assert!(db.list().unwrap()[0].fav, "…and back again: still a favorite");
        // (1.85.0) a favourite from before has 3 stars; stars make a favourite, none takes it away; later and seen stay through it
        assert_eq!(db.list().unwrap()[0].stars, 3);
        db.set_stars("file:1", 5).unwrap(); db.set_later("file:1", true).unwrap(); db.set_seen("file:1", 2).unwrap();
        let r = &db.list().unwrap()[0];
        assert!(r.fav && r.stars == 5 && r.later && r.seen_mark == 2 && !r.hidden);
        db.set_stars("file:1", 0).unwrap();
        assert!(!db.list().unwrap()[0].fav && db.list().unwrap()[0].stars == 0 && db.list().unwrap()[0].later);
        db.set_stars("file:1", 2).unwrap();
        db.set_fav("file:1", false).unwrap();
        assert!(!db.is_fav("file:1"));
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

