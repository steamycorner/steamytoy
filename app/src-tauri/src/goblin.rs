//! steamygen Pro (the optional local AI): GoblinScript – github.com/ofs69/GoblinScript (MIT, its model weights MIT too).
//! A separate program the user installs; it watches a video with a trained video model (V-JEPA 2.1 + a head trained
//! on human-made scripts) and writes a funscript from how the bodies really move. Pro starts it in the background for
//! steamygrind and uses its strokes as the movement to follow (direction, depth and timing). It needs ffmpeg and a
//! graphics card with 8 GB; nothing leaves the PC. One result per video is kept, so each video is watched once.

use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(default)]
pub struct Cfg {
    /// goblinscript.exe the user picked ("" = look for it)
    pub exe: String,
    /// the folder with ffmpeg.exe the user picked ("" = look for it)
    pub ffmpeg_dir: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Status {
    pub exe: String,
    pub ffmpeg: String,
    pub ok: bool,
}

fn cfg_path(data: &Path) -> PathBuf { data.join("goblin.json") }
pub fn load(data: &Path) -> Cfg {
    std::fs::read_to_string(cfg_path(data)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}
pub fn save(data: &Path, c: &Cfg) -> Result<(), String> {
    std::fs::write(cfg_path(data), serde_json::to_string_pretty(c).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn on_path(name: &str) -> Option<PathBuf> {
    std::env::var_os("PATH").and_then(|p| std::env::split_paths(&p).map(|d| d.join(name)).find(|f| f.is_file()))
}
fn first_file(c: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> { c.into_iter().find(|p| p.is_file()) }

/// Where goblinscript.exe and ffmpeg.exe are (the picked ones first, then the usual places).
pub fn find(data: &Path) -> (Option<PathBuf>, Option<PathBuf>) {
    let c = load(data);
    let env = |k: &str| std::env::var_os(k).map(PathBuf::from).unwrap_or_default();
    // the developer's folders – not in a test profile (1.1.2)
    let dev = |p: &str| if crate::store::dev_shortcuts() { crate::store::dev_root().join(p) } else { PathBuf::new() };
    let exe = first_file([
        PathBuf::from(&c.exe),
        dev("GoblinScript-test/app-cuda/goblinscript.exe"),
        env("LOCALAPPDATA").join("GoblinScript").join("goblinscript.exe"),
        env("USERPROFILE").join("GoblinScript").join("goblinscript.exe"),
        env("USERPROFILE").join("Downloads").join("GoblinScript").join("goblinscript.exe"),
        dev("GoblinScript-test/app/goblinscript.exe"),
    ].into_iter().filter(|p| !p.as_os_str().is_empty())).or_else(|| on_path("goblinscript.exe"));
    let ffmpeg = first_file([
        if c.ffmpeg_dir.is_empty() { PathBuf::new() } else { PathBuf::from(&c.ffmpeg_dir).join("ffmpeg.exe") },
        crate::watch::model_path("ffmpeg/ffmpeg.exe"),   // (1.0.1: the one Pro downloaded)
        exe.as_ref().and_then(|e| e.parent()).map(|d| d.join("ffmpeg.exe")).unwrap_or_default(),
    ].into_iter().filter(|p| !p.as_os_str().is_empty())).or_else(|| on_path("ffmpeg.exe"));
    (exe, ffmpeg)
}

pub fn status(data: &Path) -> Status {
    let (exe, ff) = find(data);
    let s = |p: &Option<PathBuf>| p.as_ref().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
    Status { ok: exe.is_some() && ff.is_some(), exe: s(&exe), ffmpeg: s(&ff) }
}

/// funscript text → its points (ms, position 0 … 100; 0 = deep)
fn points(json: &str) -> Result<Vec<(f64, f64)>, String> {
    let v: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let a = v.get("actions").and_then(|a| a.as_array()).ok_or("no actions in GoblinScript's script")?;
    Ok(a.iter().filter_map(|x| Some((x.get("at")?.as_f64()?, x.get("pos")?.as_f64()?))).collect())
}

fn key_name(key: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Run GoblinScript on a video (or take the kept result). `progress` gets its stage lines.
pub fn run(data: &Path, key: &str, video: &str, mut progress: impl FnMut(String)) -> Result<Vec<(f64, f64)>, String> {
    let dir = data.join("goblin");
    let kept = dir.join(format!("{}.funscript", key_name(key)));
    if let Ok(s) = std::fs::read_to_string(&kept) { if let Ok(p) = points(&s) { if p.len() > 4 { return Ok(p); } } }
    let (exe, ff) = find(data);
    let exe = exe.ok_or("GoblinScript isn't set up (goblinscript.exe not found)")?;
    let ff = ff.ok_or("GoblinScript needs ffmpeg (ffmpeg.exe not found)")?;
    let out = dir.join(format!("out-{}", key_name(key)));
    let _ = std::fs::remove_dir_all(&out);
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let mut path = std::ffi::OsString::from(ff.parent().unwrap_or(Path::new(".")));
    if let Some(p) = std::env::var_os("PATH") { path.push(";"); path.push(p); }
    let mut cmd = Command::new(&exe);
    cmd.arg(video).arg("--out").arg(&out).arg("--cache").arg(dir.join("cache"))
        .args(["--no-crop-edit", "--no-vr", "--force"])
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .env("PATH", path).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }   // no console window
    let _gpu = crate::watch::gpu_lock();   // one heavy job on the graphics card at a time
    let mut child = cmd.spawn().map_err(|e| format!("GoblinScript didn't start: {e}"))?;
    let err_out = child.stderr.take();
    let errs = std::thread::spawn(move || { let mut s = String::new(); if let Some(e) = err_out { for l in BufReader::new(e).lines().map_while(Result::ok) { s.push_str(&l); s.push('\n'); } } s });
    let mut last = String::new();
    if let Some(o) = child.stdout.take() {
        for l in BufReader::new(o).lines().map_while(Result::ok) {
            // its stage lines ("encode ...... done (6s)") – without the colour codes
            let clean: String = strip_ansi(&l).trim().to_string();
            if clean.is_empty() { continue; }
            if let Some(w) = clean.split_whitespace().next() {
                if ["normalize", "exposure", "shot", "auto-crop", "encode", "decode", "style", ">>"].contains(&w) { progress(clean.clone()); }
            }
            last = clean;
        }
    }
    let st = child.wait().map_err(|e| e.to_string())?;
    let errs = errs.join().unwrap_or_default();
    let made = std::fs::read_dir(&out).ok().and_then(|d| d.filter_map(Result::ok).map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x == "funscript")));
    let Some(made) = made else {
        let why = errs.lines().chain(last.lines()).rev().find(|l| !l.trim().is_empty()).unwrap_or("no script written").to_string();
        return Err(format!("GoblinScript stopped ({}): {why}", st.code().unwrap_or(-1)));
    };
    let s = std::fs::read_to_string(&made).map_err(|e| e.to_string())?;
    let p = points(&s)?;
    let _ = std::fs::write(&kept, &s);
    let _ = std::fs::remove_dir_all(&out);
    Ok(p)
}

fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\u{1b}' {
            if it.peek() == Some(&'[') { it.next(); for d in it.by_ref() { if d.is_ascii_alphabetic() { break; } } }
            continue;
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_a_funscript_and_strips_colours() {
        let p = super::points(r#"{"actions":[{"at":0,"pos":10},{"at":300,"pos":80}]}"#).unwrap();
        assert_eq!(p, vec![(0.0, 10.0), (300.0, 80.0)]);
        assert_eq!(super::strip_ansi("\u{1b}[32mencode\u{1b}[0m done"), "encode done");
    }
}
