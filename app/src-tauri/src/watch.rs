//! steamygen Pro (the optional local AI): watching a video with two models on the graphics card (DirectML).
//! ffmpeg hands over 10 frames a second (longest side 1280). On every frame RTMO-L (MMPose, Apache-2.0) finds the
//! people and 17 joints each – the hips' movement (the swing, the thrusts) and which way the body faces. On every
//! second frame NudeNet 640m (twice the 320 model's resolution, a bigger network) looks at the people's cut-out –
//! in a portrait video the body fills its picture instead of a narrow strip. Nothing leaves the PC.

use crate::boxes::Det;
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use parking_lot::Mutex;
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
/// 1.3.1 – fast shaking (a twerk, a sex machine: 3–5 times a second, the frames blurred): the pose AI and CoTracker
/// can't follow single swings that fast, they see the slow sway under it. The picture's brightness along its rows and
/// along its columns (the middle 70 × 85 %) – a blurred shake still moves that mass – compared with the frame before:
/// how far it moved down and right (px), added up. User: "when the lady starts shaking ass … the whole thing falls apart".
fn profiles(f: &[u8], fw: usize, fh: usize) -> (Vec<f32>, Vec<f32>, usize) {
    let st = (fw / 240).max(1);
    let (x0, x1, y0, y1) = (fw * 15 / 100, fw * 85 / 100, fh * 10 / 100, fh * 95 / 100);
    let lum = |x: usize, y: usize| { let k = (y * fw + x) * 3; 0.3 * f[k] as f32 + 0.59 * f[k + 1] as f32 + 0.11 * f[k + 2] as f32 };
    let rows: Vec<f32> = (y0..y1).step_by(st).map(|y| { let (mut s, mut n) = (0.0f32, 0.0f32); let mut x = x0; while x < x1 { s += lum(x, y); n += 1.0; x += st * 2; } s / n.max(1.0) }).collect();
    let cols: Vec<f32> = (x0..x1).step_by(st).map(|x| { let (mut s, mut n) = (0.0f32, 0.0f32); let mut y = y0; while y < y1 { s += lum(x, y); n += 1.0; y += st * 2; } s / n.max(1.0) }).collect();
    let centre = |v: Vec<f32>| { let m = v.iter().sum::<f32>() / v.len().max(1) as f32; v.into_iter().map(|x| x - m).collect::<Vec<f32>>() };
    (centre(rows), centre(cols), st)
}
/// how far profile b is moved against a (in samples, + = towards the end), within ±max – sub-sample by a parabola
pub(crate) fn shift(a: &[f32], b: &[f32], max: i32) -> f32 {
    let n = a.len().min(b.len()) as i32;
    if n < 3 * max { return 0.0; }
    let sad = |l: i32| -> f32 {
        let (mut s, mut c) = (0.0f32, 0usize);
        for i in max..n - max { s += (a[i as usize] - b[(i + l) as usize]).abs(); c += 1; }
        s / c.max(1) as f32
    };
    let v: Vec<f32> = (-max..=max).map(sad).collect();
    let (k, _) = v.iter().enumerate().fold((0usize, f32::MAX), |m, (i, &x)| if x < m.1 { (i, x) } else { m });
    let mut off = k as f32 - max as f32;
    if k > 0 && k + 1 < v.len() { let (l, c, r) = (v[k - 1], v[k], v[k + 1]); let d = l - 2.0 * c + r; if d > 1e-6 { off += 0.5 * (l - r) / d; } }
    off
}

/// 1.3.0: "Cancel" while a steamyproscript is made – the AI stops looking (and CoTracker after it); nothing is kept
pub static CANCEL: AtomicBool = AtomicBool::new(false);

/// One look at one frame
#[derive(Serialize, Clone, Debug, Default)]
pub struct Look {
    /// ms
    pub t: f64,
    /// how many people
    pub people: u8,
    /// the main person's hip centre and shoulder centre (frame pixels), and the torso length (px); 0 = not seen
    pub hip: (f32, f32),
    pub shoulder: (f32, f32),
    pub torso: f32,
    /// 1 = faces the camera, -1 = turned away, 0 = can't tell
    pub facing: i8,
    /// NudeNet on the cut-out (every second frame): (part, score) – empty on the frames it skips
    pub parts: Vec<(&'static str, f32)>,
    pub nude: f32,
    /// did NudeNet look at this frame?
    pub looked: bool,
    /// JoyCaption (every 2 s): the scene ("dance", "ride", "oral" … "" = nothing it knows) and how much she wears
    pub act: String,
    pub wear: String,
    pub tags: String,
    /// Depth Anything (10 a second): how near the hips are to the camera, against the rest of the frame (+ = nearer)
    pub depth: Option<f32>,
    /// CoTracker3 (every frame): the bodies' swing – where 64 tracked points on them are along their main direction
    /// (px, joined from window to window; only its up and down matters)
    pub ct: Option<f32>,
    /// CoTracker3, 1.3.0: the fastest spot – what moves against the body (a dildo, a hand, bouncing breasts), px
    #[serde(default)]
    pub ctf: Option<f32>,
    /// 1.3.1: the picture's mass, added up from frame to frame (right, down – px) – a fast shake under motion blur
    #[serde(default)]
    pub shk: Option<(f32, f32)>,
    /// 1.3.18 – the hand nearest the hips: (how far its wrist is from the hips, in torso lengths; the hand's own move
    /// since the frame before, right / down in px – the box at the fingers, its own movement taken out). User: "how do
    /// we handle female masturbation with hands?" – the wrist finds the hand, the fingers make the move.
    #[serde(default)]
    pub hnd: Option<(f32, f32, f32)>,
    /// 1.15.0 – the same from the hand itself (hands.rs): (how much it's at work at a shown part, 0 … 1; its move since the
    /// look before, right / down, in hand sizes). Worked out anew from the kept hands each time
    pub hw: Option<(f32, f32, f32)>,
    /// the box at the fingers (centre x, y, half size – px) and its brightness along rows / columns – only while looking
    #[serde(skip)]
    pub hand_box: Option<(f32, f32, f32)>,
    #[serde(skip)]
    pub hand_prof: Option<(Vec<f32>, Vec<f32>)>,
    /// (1.8.0) where the parts are, for the AI view's boxes – never in the kept look
    #[serde(skip)]
    pub dets: Vec<Det>,
}

/// 1.3.18 – the brightness of a square box (48 × 48 samples) along its rows and its columns, centred; None when the box
/// is tiny or mostly outside the frame
pub(crate) fn box_profiles(f: &[u8], fw: usize, fh: usize, cx: f32, cy: f32, half: f32) -> Option<(Vec<f32>, Vec<f32>)> {
    const N: usize = 48;
    if half < 8.0 { return None; }
    let (x0, y0) = (cx - half, cy - half);
    if cx < 0.0 || cy < 0.0 || cx >= fw as f32 || cy >= fh as f32 { return None; }
    let lum = |x: f32, y: f32| { let (xi, yi) = (x.clamp(0.0, fw as f32 - 1.0) as usize, y.clamp(0.0, fh as f32 - 1.0) as usize); let k = (yi * fw + xi) * 3; 0.3 * f[k] as f32 + 0.59 * f[k + 1] as f32 + 0.11 * f[k + 2] as f32 };
    let step = 2.0 * half / N as f32;
    let mut g = vec![0f32; N * N];
    for r in 0..N { for c in 0..N { g[r * N + c] = lum(x0 + (c as f32 + 0.5) * step, y0 + (r as f32 + 0.5) * step); } }
    let rows: Vec<f32> = (0..N).map(|r| g[r * N..(r + 1) * N].iter().sum::<f32>() / N as f32).collect();
    let cols: Vec<f32> = (0..N).map(|c| (0..N).map(|r| g[r * N + c]).sum::<f32>() / N as f32).collect();
    let centre = |v: Vec<f32>| { let m = v.iter().sum::<f32>() / N as f32; v.into_iter().map(|x| x - m).collect::<Vec<f32>>() };
    Some((centre(rows), centre(cols)))
}

/// 1.3.18 – after all frames are looked at: the hand's own move from frame to frame. The picture in the box moved by
/// `shift`; the box itself moved by its centre's change (the wrist jitters) – the hand's move is both together.
fn hand_moves(looks: &mut [Look]) {
    for i in 1..looks.len() {
        let (a, b) = looks.split_at_mut(i);
        let (p, c) = (&a[i - 1], &mut b[0]);
        if let (Some((pr, pc)), Some((cr, cc)), Some(pb), Some(cb)) = (&p.hand_prof, &c.hand_prof, p.hand_box, c.hand_box) {
            if (cb.2 - pb.2).abs() < 0.15 * pb.2 {
                let unit = 2.0 * cb.2 / 48.0;
                let (sy, sx) = (shift(pr, cr, 6) * unit, shift(pc, cc, 6) * unit);
                let (mx, my) = (sx + (cb.0 - pb.0), sy + (cb.1 - pb.1));
                if mx.abs() < 0.5 * cb.2 && my.abs() < 0.5 * cb.2 { if let Some(h) = c.hnd.as_mut() { h.1 = mx; h.2 = my; } }
            }
        }
    }
    for l in looks.iter_mut() { l.hand_prof = None; l.hand_box = None; }
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Watch { pub fps: f64, pub w: u32, pub h: u32, pub looks: Vec<Look> }

/// Where steamygen Pro's AI models can be (0.30.0 – one app again; nothing is built into the exe): a `models` folder
/// next to the exe, steamytoy's own `models` folder (%APPDATA%\steamytoy\models – where they go when they're fetched),
/// and the developer's folder on the PC they were made on.
fn model_dirs() -> Vec<PathBuf> {
    // a test profile: only its own models folder – plus, if asked for (STEAMYTOY_PROFILE_MODELS), the real one, so the
    // ~10 GB needn't come again
    if crate::store::profile().is_some() {
        let mut v: Vec<PathBuf> = std::env::var_os("STEAMYTOY_PROFILE_MODELS").map(|m| std::env::split_paths(&m).collect()).unwrap_or_default();
        v.push(crate::store::data_dir().join("models"));
        return v;
    }
    let mut v = vec![];
    if let Some(d) = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("models"))) { v.push(d); }
    v.push(crate::store::data_dir().join("models"));
    if crate::store::dev_shortcuts() { v.push(crate::store::dev_root().join("SteamyToy/pro-models")); }   // (1.3.8: only with STEAMYTOY_DEV=1)
    v
}
/// The models folder in use: the first that has the people model – else steamytoy's own (where new ones go)
pub fn models_dir() -> PathBuf {
    let dirs = model_dirs();
    dirs.iter().find(|d| d.join("rtmo-l.onnx").is_file()).cloned().unwrap_or_else(|| crate::store::data_dir().join("models"))
}

/// a model file (relative to a models folder) – the first folder that has it
pub fn model_path(rel: &str) -> PathBuf {
    let dirs = model_dirs();
    dirs.iter().map(|d| d.join(rel)).find(|p| p.exists()).unwrap_or_else(|| crate::store::data_dir().join("models").join(rel))
}

// ---- the crash guard: one job on the graphics card at a time, free memory checked first, a pause when it runs hot
static GPU_LOCK: Mutex<()> = parking_lot::const_mutex(());
/// hold this while using the graphics card heavily (the watching, GoblinScript)
pub fn gpu_lock() -> parking_lot::MutexGuard<'static, ()> { GPU_LOCK.lock() }

/// (free MB, total MB, °C) from nvidia-smi – None when there's no NVIDIA card or no nvidia-smi
pub fn gpu_info() -> Option<(u32, u32, u32)> {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args(["--query-gpu=memory.free,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]).stdin(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let o = cmd.output().ok()?;
    let line = String::from_utf8_lossy(&o.stdout).lines().next()?.to_string();
    let v: Vec<u32> = line.split(',').filter_map(|x| x.trim().parse().ok()).collect();
    (v.len() == 3).then(|| (v[0], v[1], v[2]))
}
/// over 85 °C: pause (3 s steps, at most a minute) until it's below 78 °C – an RTX card slows itself from ~83 °C and
/// its limit is ~90 °C, so this is only the backstop
pub(crate) fn cool_down() {
    let Some((_, _, c)) = gpu_info() else { return };
    if c < 85 { return; }
    log::info!("[watch] graphics card at {c} °C – a short pause");
    let t0 = std::time::Instant::now();
    while t0.elapsed().as_secs() < 60 {
        std::thread::sleep(std::time::Duration::from_secs(3));
        match gpu_info() { Some((_, _, c)) if c >= 78 => continue, _ => break }
    }
}

pub fn available() -> bool { let d = models_dir(); d.join("rtmo-l.onnx").is_file() && d.join("nudenet-640m.onnx").is_file() }

pub(crate) fn gpu_session(path: &Path) -> Result<Session, String> {
    let env = crate::pro::env()?;
    let mk = |gpu: bool| -> Result<Session, String> {
        let b = Session::builder(env).map_err(|e| e.to_string())?;
        let b = b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|e| e.to_string())?;
        let mut b = if gpu {
            // DirectML wants one stream and no memory patterns
            let b = b.with_parallel_execution(false).map_err(|e| e.to_string())?;
            let b = b.with_memory_pattern(false).map_err(|e| e.to_string())?;
            b.with_execution_providers([ort::ep::DirectML::default().build()]).map_err(|e| e.to_string())?
        } else { b.with_intra_threads(4).map_err(|e| e.to_string())? };
        b.commit_from_file(path).map_err(|e| e.to_string())
    };
    mk(true).or_else(|e| { log::warn!("[watch] graphics card not used ({e}) – on the CPU"); mk(false) })
}

static RTMO: OnceLock<Result<Mutex<Session>, String>> = OnceLock::new();
static NUDE: OnceLock<Result<Mutex<Session>, String>> = OnceLock::new();
static DEPTH: OnceLock<Result<Mutex<Session>, String>> = OnceLock::new();
fn rtmo() -> Result<&'static Mutex<Session>, String> { RTMO.get_or_init(|| gpu_session(&model_path("rtmo-l.onnx")).map(Mutex::new)).as_ref().map_err(|e| e.clone()) }
/// (1.9.0, Road No29) where the time goes: seconds and calls per step of the running look, for one line in the log
static SPENT: Mutex<Vec<(&'static str, f64, u32)>> = Mutex::new(vec![]);
pub(crate) fn spent(what: &'static str, t: std::time::Instant) {
    let (s, mut v) = (t.elapsed().as_secs_f64(), SPENT.lock());
    match v.iter_mut().find(|x| x.0 == what) { Some(x) => { x.1 += s; x.2 += 1; } None => v.push((what, s, 1)) }
}

fn nude() -> Result<&'static Mutex<Session>, String> { NUDE.get_or_init(|| gpu_session(&model_path("nudenet-640m.onnx")).map(Mutex::new)).as_ref().map_err(|e| e.clone()) }
/// Depth Anything V2: the Small one (Apache-2.0, what Pro downloads) – else the Base one from before (CC-BY-NC, dev only)
fn depth_file() -> PathBuf { let s = model_path("depth/depth-anything-v2-small.onnx"); if s.is_file() { s } else { model_path("depth/depth-anything-v2-base.onnx") } }
fn depth_s() -> Result<&'static Mutex<Session>, String> { DEPTH.get_or_init(|| gpu_session(&depth_file()).map(Mutex::new)).as_ref().map_err(|e| e.clone()) }
pub fn has_depth() -> bool { depth_file().is_file() }

const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
const STD: [f32; 3] = [0.229, 0.224, 0.225];

/// the whole frame → w×h planar, ImageNet-normalized (bilinear)
fn planar_norm(f: &[u8], fw: usize, fh: usize, w: usize, h: usize) -> Vec<f32> {
    let mut d = vec![0f32; 3 * w * h];
    let (rx, ry) = (fw as f32 / w as f32, fh as f32 / h as f32);
    for y in 0..h {
        let sy = ((y as f32 + 0.5) * ry - 0.5).max(0.0); let y0 = (sy as usize).min(fh - 1); let y1 = (y0 + 1).min(fh - 1); let fy = sy - y0 as f32;
        for x in 0..w {
            let sx = ((x as f32 + 0.5) * rx - 0.5).max(0.0); let x0 = (sx as usize).min(fw - 1); let x1 = (x0 + 1).min(fw - 1); let fx = sx - x0 as f32;
            for c in 0..3 {
                let p = |xx: usize, yy: usize| f[(yy * fw + xx) * 3 + c] as f32 / 255.0;
                let v = (p(x0, y0) * (1.0 - fx) + p(x1, y0) * fx) * (1.0 - fy) + (p(x0, y1) * (1.0 - fx) + p(x1, y1) * fx) * fy;
                d[c * w * h + y * w + x] = (v - MEAN[c]) / STD[c];
            }
        }
    }
    d
}

/// Depth Anything V2: how near the hips are, against the frame (median near the hips − the frame's median, in the
/// frame's 5–95 % spread; + = nearer than the rest)
fn look_depth(f: &[u8], fw: usize, fh: usize, hip: (f32, f32), torso: f32) -> Result<f32, String> {
    let r = 518.0 / fw.max(fh) as f32;
    let w = (((fw as f32 * r) / 14.0).round() as usize).max(1) * 14; let h = (((fh as f32 * r) / 14.0).round() as usize).max(1) * 14;
    let input = Tensor::from_array(([1usize, 3, h, w], planar_norm(f, fw, fh, w, h).into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = depth_s()?.lock();
    let t = std::time::Instant::now();
    let out = s.run(ort::inputs!["pixel_values" => input]).map_err(|e| e.to_string())?;
    spent("depth", t);
    let (shape, d) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (oh, ow) = (shape[1] as usize, shape[2] as usize);
    if d.len() < oh * ow || oh == 0 { return Err("depth: odd output".into()); }
    let mut all: Vec<f32> = d.iter().step_by(7).copied().collect();
    all.sort_by(|a, b| a.total_cmp(b));
    let q = |p: f64| all[((all.len() - 1) as f64 * p) as usize];
    let (cx, cy) = (hip.0 / fw as f32 * ow as f32, hip.1 / fh as f32 * oh as f32);
    let half = (torso * 0.35 / fw as f32 * ow as f32).max(3.0);
    let mut near: Vec<f32> = vec![];
    for y in ((cy - half).max(0.0) as usize)..((cy + half).min(oh as f32) as usize) {
        for x in ((cx - half).max(0.0) as usize)..((cx + half).min(ow as f32) as usize) { near.push(d[y * ow + x]); }
    }
    if near.is_empty() { return Err("depth: no hip area".into()); }
    near.sort_by(|a, b| a.total_cmp(b));
    Ok((near[near.len() / 2] - q(0.5)) / (q(0.95) - q(0.05)).max(1e-6))
}

/// the video's size and length from ffmpeg's own report
pub fn probe(ff: &Path, video: &str) -> Option<(u32, u32, f64, f64)> {
    let mut cmd = Command::new(ff);
    cmd.args(["-hide_banner", "-i", video]).stdin(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }   // no console window flashing up
    let o = cmd.output().ok()?;
    let s = String::from_utf8_lossy(&o.stderr);
    let dur = s.split("Duration: ").nth(1).and_then(|d| d.split(',').next()).and_then(|d| {
        let p: Vec<f64> = d.trim().split(':').filter_map(|x| x.parse().ok()).collect();
        (p.len() == 3).then(|| p[0] * 3600.0 + p[1] * 60.0 + p[2])
    }).unwrap_or(0.0);
    let line = s.lines().find(|l| l.contains("Video:"))?;
    let (w, h) = line.split([',', ' ']).find_map(|t| {
        let (a, b) = t.split_once('x')?;
        let (w, h) = (a.parse::<u32>().ok()?, b.parse::<u32>().ok()?);
        (w >= 16 && h >= 16).then_some((w, h))
    })?;
    let fps = line.split(',').find_map(|t| t.trim().strip_suffix(" fps").and_then(|x| x.trim().parse::<f64>().ok())).unwrap_or(30.0);
    Some((w, h, dur, fps))
}

/// letterbox a region of the frame into a size×size picture (bilinear), as planar floats
pub(crate) fn to_planar(f: &[u8], fw: usize, (x0, y0, cw, ch): (usize, usize, usize, usize), size: usize, top_left: bool, bgr: bool, scale01: bool) -> (Vec<f32>, f64, usize, usize) {
    let r = size as f64 / cw.max(ch) as f64;
    let (ow, oh) = (((cw as f64 * r) as usize).max(1), ((ch as f64 * r) as usize).max(1));
    let (ox, oy) = if top_left { (0, 0) } else { ((size - ow) / 2, (size - oh) / 2) };
    let k = if scale01 { 1.0 / 255.0 } else { 1.0 };
    let mut d = vec![114.0 * k; 3 * size * size];
    for y in 0..oh {
        let sy = (y as f64 + 0.5) / r - 0.5; let y0i = sy.floor().max(0.0) as usize; let y1i = (y0i + 1).min(ch - 1); let fy = (sy - y0i as f64).clamp(0.0, 1.0) as f32;
        for x in 0..ow {
            let sx = (x as f64 + 0.5) / r - 0.5; let x0i = sx.floor().max(0.0) as usize; let x1i = (x0i + 1).min(cw - 1); let fx = (sx - x0i as f64).clamp(0.0, 1.0) as f32;
            for c in 0..3 {
                let px = |xx: usize, yy: usize| f[((y0 + yy) * fw + x0 + xx) * 3 + c] as f32;
                let v = (px(x0i, y0i.min(ch - 1)) * (1.0 - fx) + px(x1i, y0i.min(ch - 1)) * fx) * (1.0 - fy) + (px(x0i, y1i) * (1.0 - fx) + px(x1i, y1i) * fx) * fy;
                let ci = if bgr { 2 - c } else { c };
                d[ci * size * size + (oy + y) * size + ox + x] = v * k as f32;
            }
        }
    }
    (d, r, ox, oy)
}

/// the whole frame letterboxed to 320×320 RGB (interleaved bytes) – what the small model takes
fn rgb320(f: &[u8], fw: usize, fh: usize) -> Vec<u8> {
    let r = 320.0 / fw.max(fh) as f64;
    let (ow, oh) = ((fw as f64 * r) as usize, (fh as f64 * r) as usize);
    let (ox, oy) = ((320 - ow) / 2, (320 - oh) / 2);
    let mut o = vec![114u8; 320 * 320 * 3];
    for y in 0..oh { for x in 0..ow {
        let (sx, sy) = (((x as f64 + 0.5) / r) as usize, ((y as f64 + 0.5) / r) as usize);
        let si = (sy.min(fh - 1) * fw + sx.min(fw - 1)) * 3; let di = ((oy + y) * 320 + ox + x) * 3;
        o[di..di + 3].copy_from_slice(&f[si..si + 3]);
    } }
    o
}

/// a box in the small model's square (0 … 1 of the 320×320 letterbox) → 0 … 1 of the picture
fn from_square(b: [f32; 4], fw: usize, fh: usize) -> [f32; 4] {
    let m = fw.max(fh) as f32; let (w, h) = (fw as f32 / m, fh as f32 / m);
    let at = |v: f32, s: f32| ((v - (1.0 - s) / 2.0) / s).clamp(0.0, 1.0);
    [at(b[0], w), at(b[1], h), at(b[2], w), at(b[3], h)]
}

struct Person { b: [f32; 4], score: f32, kp: [[f32; 3]; 17] }

/// (1.15.1) every body's points in a part of the picture (x, y, w, h), also of bodies it's less sure of: they tell a hand from a foot
pub(crate) fn limbs(f: &[u8], fw: usize, reg: (usize, usize, usize, usize)) -> Result<Vec<[[f32; 3]; 17]>, String> {
    let mut v = people_in(f, fw, reg, 0.3, 6)?;
    for q in v.iter_mut().flat_map(|q| q.kp.iter_mut()) { q[0] += reg.0 as f32; q[1] += reg.1 as f32; }
    Ok(v.into_iter().map(|q| q.kp).collect())
}
pub(crate) fn has_limbs() -> bool { model_path("rtmo-l.onnx").is_file() }
fn find_people(f: &[u8], fw: usize, fh: usize) -> Result<Vec<Person>, String> { people_in(f, fw, (0, 0, fw, fh), 0.4, 4) }
fn people_in(f: &[u8], fw: usize, reg: (usize, usize, usize, usize), least: f32, most: usize) -> Result<Vec<Person>, String> {
    let t = std::time::Instant::now();
    let (data, r, _, _) = to_planar(f, fw, reg, 640, true, true, false);
    spent("pose, getting ready", t);
    let input = Tensor::from_array(([1usize, 3, 640, 640], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = rtmo()?.lock();
    let t = std::time::Instant::now();
    let out = s.run(ort::inputs!["input" => input]).map_err(|e| e.to_string())?;
    spent("pose", t);
    let (ds, dets) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (_, kps) = out[1].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let n = ds.get(1).copied().unwrap_or(0) as usize;
    let r = r as f32;
    let mut v: Vec<Person> = (0..n).filter_map(|i| {
        let d = &dets[i * 5..i * 5 + 5];
        if d[4] < least { return None; }
        let mut kp = [[0f32; 3]; 17];
        for (j, k) in kp.iter_mut().enumerate() { let o = (i * 17 + j) * 3; *k = [kps[o] / r, kps[o + 1] / r, kps[o + 2]]; }
        Some(Person { b: [d[0] / r, d[1] / r, d[2] / r, d[3] / r], score: d[4], kp })
    }).collect();
    v.sort_by(|a, b| b.score.total_cmp(&a.score));
    v.truncate(most);
    Ok(v)
}

/// NudeNet 640m on a region → (nudity, parts, where they are in the region)
fn look_nude(f: &[u8], fw: usize, region: (usize, usize, usize, usize)) -> Result<(f32, Vec<(&'static str, f32)>, Vec<Det>), String> {
    let t = std::time::Instant::now();
    let (data, r, ox, oy) = to_planar(f, fw, region, 640, false, false, true);
    spent("NudeNet, getting ready", t);
    let input = Tensor::from_array(([1usize, 3, 640, 640], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = nude()?.lock();
    let t = std::time::Instant::now();
    let out = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
    spent("NudeNet", t);
    let (shape, o) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let anchors = *shape.last().unwrap_or(&0) as usize;
    let (n, parts) = crate::pro::best_parts(o, anchors);
    Ok((n, parts, crate::boxes::dets(o, anchors, (ox as f32, oy as f32, region.2 as f32 * r as f32, region.3 as f32 * r as f32))))
}

/// NudeNet 640m on a picture that's ready for it (640×640) → its raw output goes to `f` (1.5.10, the AI view's boxes)
pub(crate) fn nude_raw<T>(data: Vec<f32>, f: impl FnOnce(&[f32], usize) -> T) -> Result<T, String> {
    let input = Tensor::from_array(([1usize, 3, 640, 640], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = nude()?.lock();
    let out = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
    let (shape, o) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    Ok(f(o, *shape.last().unwrap_or(&0) as usize))
}

/// The video's cuts while it's read – steamybeat's way: the picture (32×18, the middle counts double) jumps far more
/// than usual and more than the frames around it; "usual" = the last ~3 s. JoyCaption then describes every clip (a PMV
/// cuts every ~0.5 s – every 2 s it missed most clips, and the clip's description sets how strong it plays).
pub(crate) struct CutWatch { prev: Option<Vec<f32>>, past: std::collections::VecDeque<f32>, win: usize, cand: Option<(usize, f32)>, last_cut: Option<usize>, min_gap: usize }
impl CutWatch {
    pub(crate) fn new(fps: f64) -> Self {
        CutWatch { prev: None, past: Default::default(), win: ((fps * 3.0) as usize).max(10), cand: None, last_cut: None, min_gap: ((fps * 0.35).ceil() as usize).max(1) }
    }
    /// frame i → Some(frame where a new clip starts), one frame late (a cut must be bigger than the frame after it too)
    pub(crate) fn push(&mut self, i: usize, f: &[u8], fw: usize, fh: usize) -> Option<usize> {
        let mut t = vec![0f32; 32 * 18 * 3];
        for cy in 0..18 { for cx in 0..32 {
            let (x0, x1) = (cx * fw / 32, ((cx + 1) * fw / 32).max(cx * fw / 32 + 1));
            let (y0, y1) = (cy * fh / 18, ((cy + 1) * fh / 18).max(cy * fh / 18 + 1));
            let mut sum = [0f32; 3];
            for sy in 0..4 { let y = (y0 + (y1 - y0) * (2 * sy + 1) / 8).min(fh - 1);
                for sx in 0..4 { let x = (x0 + (x1 - x0) * (2 * sx + 1) / 8).min(fw - 1); let q = (y * fw + x) * 3; for c in 0..3 { sum[c] += f[q + c] as f32; } } }
            for c in 0..3 { t[(cy * 32 + cx) * 3 + c] = sum[c] / 16.0; }
        } }
        let Some(prev) = self.prev.replace(t) else { return None };
        let cur = self.prev.as_ref().unwrap();
        let (mut s, mut w) = (0f32, 0f32);
        for k in 0..32 * 18 {
            let (px, py) = (k % 32, k / 32);
            let wt = if (8..24).contains(&px) && (4..14).contains(&py) { 2.0 } else { 1.0 };
            for c in 0..3 { s += wt * (cur[k * 3 + c] - prev[k * 3 + c]).abs(); }
            w += wt * 3.0;
        }
        let d = s / w;
        // yesterday's candidate is a cut when this frame changes less
        let mut cut = None;
        if let Some((c, cd)) = self.cand.take() {
            if d <= cd && self.last_cut.map_or(true, |l| c - l >= self.min_gap) { cut = Some(c); self.last_cut = Some(c); }
        }
        let mut v: Vec<f32> = self.past.iter().copied().collect();
        if v.len() >= 5 {
            v.sort_by(|a, b| a.total_cmp(b));
            let (med, p90) = (v[v.len() / 2], v[(v.len() as f32 * 0.9) as usize]);
            let thr = 28f32.max(med * 4.0).max(p90 * 1.5);
            if d > thr && self.past.back().is_none_or(|&b| d >= b) { self.cand = Some((i, d)); }
        }
        self.past.push_back(d);
        if self.past.len() > self.win { self.past.pop_front(); }
        cut
    }
}

/// what a worker needs to look at a frame – the model switches are shared (a model that fails goes off for all)
struct Knobs { fw: usize, fh: usize, nude_every: usize, depth_every: usize, depth_on: AtomicBool, nude_on: AtomicBool }

/// one frame → what the AI sees in it (pose every frame, the others every few)
fn look_frame(i: usize, t: f64, buf: &[u8], k: &Knobs) -> Result<Look, String> {
    let (fw, fh) = (k.fw, k.fh);
    let people = find_people(buf, fw, fh)?;
    let mut l = Look { t, people: people.len() as u8, ..Default::default() };
    // the main person: the biggest box among the sure ones
    if let Some(p) = people.iter().filter(|p| p.score >= 0.5).max_by(|a, b| ((a.b[2] - a.b[0]) * (a.b[3] - a.b[1])).total_cmp(&((b.b[2] - b.b[0]) * (b.b[3] - b.b[1])))) {
        let ok = |j: usize| p.kp[j][2] >= 0.3;
        if ok(11) && ok(12) { l.hip = ((p.kp[11][0] + p.kp[12][0]) / 2.0, (p.kp[11][1] + p.kp[12][1]) / 2.0); }
        if ok(5) && ok(6) { l.shoulder = ((p.kp[5][0] + p.kp[6][0]) / 2.0, (p.kp[5][1] + p.kp[6][1]) / 2.0); }
        if l.hip.0 > 0.0 && l.shoulder.0 > 0.0 { l.torso = ((l.hip.0 - l.shoulder.0).powi(2) + (l.hip.1 - l.shoulder.1).powi(2)).sqrt(); }
        // facing: the person's left shoulder (5) on the picture's right = facing the camera; a face seen counts too
        if ok(5) && ok(6) && l.torso > 0.0 && (p.kp[5][0] - p.kp[6][0]).abs() > 0.25 * l.torso {
            l.facing = if p.kp[5][0] > p.kp[6][0] { 1 } else { -1 };
        }
        if l.facing == 1 && p.kp[0][2] < 0.2 && p.kp[1][2] < 0.2 && p.kp[2][2] < 0.2 { l.facing = 0; }   // no face: unsure
        // 1.3.18 – the hand nearest the hips and a box at its fingers (wrist + a third of a torso along elbow → wrist)
        if l.hip.0 > 0.0 && l.torso > 0.0 {
            let d = |j: usize| ((p.kp[j][0] - l.hip.0).powi(2) + (p.kp[j][1] - l.hip.1).powi(2)).sqrt();
            if let Some((w, e)) = [(9usize, 7usize), (10, 8)].into_iter().filter(|&(w, _)| ok(w)).min_by(|a, b| d(a.0).total_cmp(&d(b.0))) {
                let (wx, wy) = (p.kp[w][0], p.kp[w][1]);
                let (mut dx, mut dy) = if ok(e) { (wx - p.kp[e][0], wy - p.kp[e][1]) } else { (l.hip.0 - wx, l.hip.1 - wy) };
                let n = (dx * dx + dy * dy).sqrt().max(1e-3); dx /= n; dy /= n;
                let (cx, cy, half) = (wx + 0.35 * l.torso * dx, wy + 0.35 * l.torso * dy, 0.32 * l.torso);
                l.hnd = Some((d(w) / l.torso, 0.0, 0.0));
                l.hand_box = Some((cx, cy, half));
                l.hand_prof = box_profiles(buf, fw, fh, cx, cy, half);
            }
        }
        // how near the hips are (Depth Anything) – a model that fails is switched off for this video, nothing crashes
        if k.depth_on.load(Relaxed) && i % k.depth_every == 0 && l.hip.0 > 0.0 && l.torso > 0.0 {
            match look_depth(buf, fw, fh, l.hip, l.torso) { Ok(v) => l.depth = Some(v), Err(e) => { log::warn!("[watch] depth off: {e}"); k.depth_on.store(false, Relaxed); } }
        }
    }
    // NudeNet 5 times a second, on the people's cut-out (or the whole frame) – a big cut-out in 4 tiles as well
    if k.nude_on.load(Relaxed) && i % k.nude_every == 0 {
        let sure: Vec<&Person> = people.iter().filter(|p| p.score >= 0.5).collect();
        let region = if sure.is_empty() { (0, 0, fw, fh) } else {
            let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, 0f32, 0f32);
            for p in &sure { x0 = x0.min(p.b[0]); y0 = y0.min(p.b[1]); x1 = x1.max(p.b[2]); y1 = y1.max(p.b[3]); }
            let (cx, cy) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
            let side = ((x1 - x0).max(y1 - y0) * 1.1).max(64.0).min(fw.max(fh) as f32);
            let (w, h) = (side.min(fw as f32), side.min(fh as f32));
            let x = (cx - w / 2.0).clamp(0.0, fw as f32 - w); let y = (cy - h / 2.0).clamp(0.0, fh as f32 - h);
            (x as usize, y as usize, (w as usize).max(16).min(fw - x as usize), (h as usize).max(16).min(fh - y as usize))
        };
        let (n, mut parts, mut dets) = match look_nude(buf, fw, region) { Ok(x) => x, Err(e) => { log::warn!("[watch] NudeNet off: {e}"); k.nude_on.store(false, Relaxed); (0.0, vec![], vec![]) } };
        let (rx, ry, rw, rh) = region;
        // (1.8.0) the boxes are kept for the AI view: from the cut-out to the whole picture
        let (wx, wy) = (fw as f32, fh as f32);
        for d in dets.iter_mut() { d.b = [(rx as f32 + d.b[0] * rw as f32) / wx, (ry as f32 + d.b[1] * rh as f32) / wy, (rx as f32 + d.b[2] * rw as f32) / wx, (ry as f32 + d.b[3] * rh as f32) / wy]; }
        if k.nude_on.load(Relaxed) && rw.max(rh) > 900 {
            // full resolution: 4 overlapping tiles of the cut-out
            let side = (rw.max(rh) as f32 * 0.6) as usize;
            let (tw, th) = (side.min(rw), side.min(rh));
            for &(tx, ty) in &[(rx, ry), (rx + rw - tw, ry), (rx, ry + rh - th), (rx + rw - tw, ry + rh - th)] {
                if let Ok((_, tp, _)) = look_nude(buf, fw, (tx, ty, tw, th)) {
                    for (pt, sc) in tp { match parts.iter_mut().find(|q| q.0 == pt) { Some(q) => q.1 = q.1.max(sc), None => parts.push((pt, sc)) } }
                }
            }
        }
        // and the small model on the whole frame – each sees things the other misses; the best score counts
        let (n2, small) = crate::pro::detect(&rgb320(buf, fw, fh)).unwrap_or((0.0, vec![]));
        for f in small {
            crate::boxes::add(&mut dets, Det { part: f.part, score: f.score, top: true, b: from_square([f.x0, f.y0, f.x1, f.y1], fw, fh) });
            match parts.iter_mut().find(|q| q.0 == f.part) { Some(q) => q.1 = q.1.max(f.score), None => parts.push((f.part, f.score)) }
        }
        l.nude = n.max(n2); l.parts = parts; l.dets = dets; l.looked = true;
    }
    Ok(l)
}

/// Watch a whole video. `progress` gets 0 … 1.
pub fn watch(video: &str, ff: &Path, progress: impl FnMut(f64)) -> Result<Watch, String> { watch_then(video, ff, progress, |_, _| {}) }

/// The same; `then` gets the result and the cuts while the card is still ours (1.8.0: the AI view waits for it and finds the boxes ready)
fn watch_then(video: &str, ff: &Path, mut progress: impl FnMut(f64), then: impl FnOnce(&Watch, &[usize])) -> Result<Watch, String> {
    CANCEL.store(false, Relaxed);
    let (vw, vh, dur, vfps) = probe(ff, video).ok_or("ffmpeg couldn't read this video")?;
    // one heavy job on the graphics card at a time (GoblinScript waits for this, and the other way round)
    let _gpu = gpu_lock();
    let t_all = std::time::Instant::now(); SPENT.lock().clear();
    // a JoyCaption server left from before (Pro closed mid-way) holds ~9 GB – end it first, or it looks like there's
    // no room for JoyCaption and the captions are quietly skipped
    if crate::caption::available() { crate::caption::end_leftovers(); }
    // what fits in the free graphics memory: JoyCaption ~10 GB, Depth ~1.5 GB (the rest ~1.5 GB). (SAM 2's outline went
    // in 0.28.21: it only stood in where the hips weren't seen – CoTracker and GoblinScript follow the bodies there now)
    // (1.0.1: an AMD / Intel card – nvidia-smi can't tell – counted as 80 % of its own memory free; it used to be 16 GB
    // for every card, and an 8 GB one then tried JoyCaption)
    let free = gpu_info().map(|x| x.0).unwrap_or_else(|| crate::models::gpu_dxgi().map(|g| (g.1 / 1_048_576 * 8 / 10) as u32).unwrap_or(3_000));
    let use_cap = crate::caption::available() && free >= 14_000 && std::env::var("STEAMY_NO_CAP").is_err();   // (dev: measure without it)
    let use_depth = has_depth() && free >= 3_500;
    log::info!("[watch] {free} MB free – JoyCaption {use_cap}, depth {use_depth}");
    // full resolution (up to 1920), every frame for short videos – fewer for long ones
    let long = vw.max(vh) as f64; let k = (1920.0 / long).min(1.0);
    let (fw, fh) = ((((vw as f64 * k) / 2.0).round() * 2.0) as usize, (((vh as f64 * k) / 2.0).round() * 2.0) as usize);
    let fps = if dur <= 600.0 { vfps.clamp(5.0, 30.0) } else if dur <= 1800.0 { vfps.min(15.0) } else { vfps.min(10.0) };
    let every = |per_s: f64| ((fps / per_s).round() as usize).max(1);
    // NudeNet on every frame (user: tie it to the clip's frame rate) – a reveal lands within one frame, short flashes
    // are caught; ~1.8× the time. The window counts a part only when it's seen in a row (one-frame blips are noise).
    let (nude_every, depth_every) = (1usize, every(10.0));
    let knobs = Knobs { fw, fh, nude_every, depth_every, depth_on: AtomicBool::new(use_depth), nude_on: AtomicBool::new(true) };
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-i", video, "-an", "-vf", &format!("fps={fps},scale={fw}:{fh},format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut so = child.stdout.take().ok_or("no frames from ffmpeg")?;
    let fsz = fw * fh * 3;
    let total = (dur * fps).max(1.0);
    // JoyCaption (if it's set up): its own thread with its own server, so the joints and NudeNet don't wait for it
    let (cap_tx, cap_rx) = std::sync::mpsc::channel::<(usize, Vec<u8>, usize, usize)>();
    let cap_done = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let cap_done2 = cap_done.clone();
    let cap_sent = AtomicUsize::new(0);
    let cap = use_cap.then(|| std::thread::spawn(move || -> Vec<(usize, String)> {
        let t = std::time::Instant::now();
        let Ok(server) = crate::caption::Server::start() else { return vec![] };
        spent("JoyCaption, starting", t);
        // as many requests at once as the server has slots
        let (rx, out) = (Mutex::new(cap_rx), Mutex::new(vec![]));
        std::thread::scope(|sc| {
            for _ in 0..crate::caption::SLOTS {
                sc.spawn(|| loop {
                    let Ok((k, rgb, w, h)) = rx.lock().recv() else { break };
                    let t0 = std::time::Instant::now();
                    if let Ok(t) = server.tags(&rgb, w, h) { out.lock().push((k, t)); }
                    spent("JoyCaption", t0);
                    cap_done2.fetch_add(1, Relaxed);
                });
            }
        });
        out.into_inner()
    }));
    // CoTracker3 (if it's there) gets its own pass at the end, with the card to itself: next to the other models it
    // crawled (7 s a window instead of 0.23 – DirectML sessions side by side starve each other) and held all up
    let use_ct = crate::cotrack::available() && std::env::var("STEAMY_NO_CT").is_err();
    let (cap_share, ct_share) = (if cap.is_some() { 0.15 } else { 0.0 }, if use_ct { 0.2 } else { 0.0 });
    let frame_share = 1.0 - cap_share - ct_share;
    let cap_every = ((fps * if dur > 900.0 { 4.0 } else { 2.0 }) as usize).max(1);
    // a reader keeps the next frames ready; 3 workers look at them side by side (each model still takes one frame
    // at a time – its lock); the results go back in order
    const WORKERS: usize = 3;
    let (frame_tx, frame_rx) = std::sync::mpsc::sync_channel::<(usize, Vec<u8>)>(WORKERS * 2);
    let frame_rx = Mutex::new(frame_rx);
    let (res_tx, res_rx) = std::sync::mpsc::channel::<(usize, Result<Look, String>)>();
    let stop = AtomicBool::new(false);
    let shakes: Mutex<Vec<(usize, (f32, f32))>> = Mutex::new(vec![]);   // (1.3.1) per frame: where the picture's mass is
    let mut got: Vec<Option<Look>> = vec![];
    let mut failed: Option<String> = None;
    let with_cap = cap.is_some();
    let all_cuts: Mutex<Vec<usize>> = Mutex::new(vec![]);
    std::thread::scope(|sc| {
        let (stop_r, cap_sent_r, cap_tx_r, shakes_r, cuts_r) = (&stop, &cap_sent, &cap_tx, &shakes, &all_cuts);
        sc.spawn(move || {
            let mut i = 0usize;
            let (mut prev, mut pos): (Option<(Vec<f32>, Vec<f32>)>, (f32, f32)) = (None, (0.0, 0.0));
            // JoyCaption: one look per clip (0.2 s after its cut, past the transition), in a long clip every 2 s too
            let (mut cuts, settle) = (CutWatch::new(fps), ((fps * 0.2).round() as usize).max(1));
            let (mut shot, mut shot_told, mut last_cap) = (0usize, false, 0usize);
            while !stop_r.load(Relaxed) && !CANCEL.load(Relaxed) {
                let mut buf = vec![0u8; fsz];
                let t = std::time::Instant::now();
                if so.read_exact(&mut buf).is_err() { break; }
                spent("reading", t); let t = std::time::Instant::now();
                if let Some(c) = cuts.push(i, &buf, fw, fh) { shot = c; shot_told = false; cuts_r.lock().push(c); }
                if with_cap {
                    let due = if shot_told { i - last_cap >= cap_every } else { i >= shot + settle };
                    if due {
                        let (small, w, h) = crate::caption::shrink(&buf, fw, fh, 448);
                        if cap_tx_r.send((i, small, w, h)).is_ok() { cap_sent_r.fetch_add(1, Relaxed); }
                        shot_told = true; last_cap = i;
                    }
                }
                if i % 300 == 299 { cool_down(); }   // the workers wait meanwhile – the card cools
                {
                    let (r, c, st) = profiles(&buf, fw, fh);
                    if let Some((pr, pc)) = &prev {
                        let (dy, dx) = (shift(pr, &r, 16) * st as f32, shift(pc, &c, 16) * st as f32);
                        // a cut jumps far – it doesn't count as a move
                        if dy.abs() < 15.5 * st as f32 && dx.abs() < 15.5 * st as f32 { pos.0 += dx; pos.1 += dy; }
                    }
                    prev = Some((r, c));
                    shakes_r.lock().push((i, pos));
                }
                spent("cuts and shaking", t);
                if frame_tx.send((i, buf)).is_err() { break; }
                i += 1;
            }
        });
        for _ in 0..WORKERS {
            let (rx, tx, k, stop_w) = (&frame_rx, res_tx.clone(), &knobs, &stop);
            sc.spawn(move || loop {
                let Ok((i, buf)) = rx.lock().recv() else { break };
                if stop_w.load(Relaxed) { continue; }   // something failed: only empty the queue
                if tx.send((i, look_frame(i, i as f64 * 1000.0 / fps, &buf, k))).is_err() { break; }
            });
        }
        drop(res_tx);
        let mut done = 0usize;
        for (i, r) in res_rx {
            match r {
                Ok(l) => { if got.len() <= i { got.resize_with(i + 1, || None); } got[i] = Some(l); }
                Err(e) => { if failed.is_none() { failed = Some(e); } stop.store(true, Relaxed); }
            }
            done += 1;
            if done % 10 == 0 { progress((done as f64 / total).min(1.0) * frame_share * 0.99); }
        }
    });
    if let Some(e) = failed { let _ = child.kill(); let _ = child.wait(); drop(cap_tx); return Err(e); }
    let t_frames = t_all.elapsed().as_secs_f64();
    let mut looks: Vec<Look> = got.into_iter().flatten().collect();
    hand_moves(&mut looks);   // (1.3.18)
    {
        let sh = shakes.into_inner();
        for l in looks.iter_mut() { let i = (l.t * fps / 1000.0).round() as usize; if let Some(x) = sh.get(i).filter(|x| x.0 == i) { l.shk = Some(x.1); } }
    }
    let _ = child.wait();
    drop(cap_tx);
    // JoyCaption's last descriptions: the rest of the bar
    if let Some(h) = cap.as_ref() {
        while !h.is_finished() {
            let d = cap_done.load(std::sync::atomic::Ordering::Relaxed) as f64;
            progress((frame_share + cap_share * d / cap_sent.load(Relaxed).max(1) as f64).min(0.99));
            std::thread::sleep(std::time::Duration::from_millis(300));
        }
    }
    if let Some(h) = cap {
        for (k, tags) in h.join().unwrap_or_default() {
            if let Some(l) = looks.get_mut(k) {
                l.act = crate::caption::act_of(&tags).into(); l.wear = crate::caption::wear_of(&tags).into(); l.tags = tags;
            }
        }
    }
    if CANCEL.load(Relaxed) { return Err("cancelled".into()); }
    let t_cap = t_all.elapsed().as_secs_f64();
    // CoTracker3: the whole video once more, in its size – the card is free now (JoyCaption's server is gone)
    if use_ct && !looks.is_empty() {
        let base = frame_share + cap_share;
        for (i, v, f) in crate::cotrack::follow_video(ff, video, fps, total, |d| progress((base + ct_share * d).min(0.99))) {
            if let Some(l) = looks.get_mut(i) { l.ct = Some(v); l.ctf = Some(f); }
        }
    }
    if CANCEL.load(Relaxed) { return Err("cancelled".into()); }
    let t_ct = t_all.elapsed().as_secs_f64();
    log::info!("[watch] {} frames ({fw}x{fh}) in {t_ct:.1} s: the frames {t_frames:.1} s, then JoyCaption's rest {:.1} s, then CoTracker {:.1} s. Inside the frames, {WORKERS} side by side: {}",
        looks.len(), t_cap - t_frames, t_ct - t_cap, SPENT.lock().iter().map(|x| format!("{} {:.1} s ({}x)", x.0, x.1, x.2)).collect::<Vec<_>>().join(", "));
    progress(1.0);
    if looks.is_empty() { return Err("ffmpeg gave no frames".into()); }
    let w = Watch { fps, w: fw as u32, h: fh as u32, looks };
    then(&w, &all_cuts.into_inner());
    Ok(w)
}

/// Watch it, or take the kept result (one per video).
pub fn watch_kept(data: &Path, key: &str, video: &str, ff: &Path, mut progress: impl FnMut(f64)) -> Result<Watch, String> {
    let (none, t) = (|| CANCEL.load(Relaxed), std::time::Instant::now());
    let mut hands = crate::hands::read(data, key);
    let want = hands.is_none() && crate::hands::available() && probe(ff, video).is_some_and(|p| p.2 <= crate::hands::MAX_S);
    let mut w = if !want { look_kept(data, key, video, ff, progress)? } else if let Some(w) = kept_look(data, key) {
        // (made before 1.15.0, or before the hand models were here: only the hands are missing)
        CANCEL.store(false, Relaxed);
        let total = w.looks.last().map_or(1.0, |l| l.t / 1000.0).max(0.1);
        match crate::hands::follow(ff, video, none, |h| progress((h.frames as f64 / h.fps / total).min(0.99))) {
            Ok(h) => hands = Some(crate::hands::keep(data, key, h, crate::boxes::kept(data, key).as_ref())),
            Err(e) => log::warn!("[hands] {e}"),
        }
        if CANCEL.load(Relaxed) { return Err("cancelled".into()); }
        w
    } else {
        // beside the graphics card's work, on the processor
        CANCEL.store(false, Relaxed);
        let over = AtomicBool::new(false);
        let (w, h) = std::thread::scope(|sc| {
            let t = sc.spawn(|| crate::hands::follow(ff, video, || CANCEL.load(Relaxed) || over.load(Relaxed), |_| {}));
            let w = look_kept(data, key, video, ff, progress);
            if w.is_err() { over.store(true, Relaxed); }
            (w, t.join().unwrap_or_else(|_| Err("it broke off".into())))
        });
        let w = w?;
        match h { Ok(h) => hands = Some(crate::hands::keep(data, key, h, crate::boxes::kept(data, key).as_ref())), Err(e) => log::warn!("[hands] {e}") }
        if CANCEL.load(Relaxed) { return Err("cancelled".into()); }
        w
    };
    if let Some(h) = &hands {
        if want { log::info!("[hands] {} hands in {} frames, {:.1} s with everything else", h.tracks.len(), h.frames, t.elapsed().as_secs_f64()); }
        crate::hands::into_looks(h, crate::boxes::kept(data, key).as_ref(), &mut w);
    }
    Ok(w)
}

fn look_file(data: &Path, key: &str) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    // v4: NudeNet on every frame (v3 looked 5 times a second – those are watched again)
    // v5: + CoTracker3's swing per frame (v4 is watched again)
    // v6 (1.3.0): + the fastest spot (CoTracker3, against the body) – v5 is watched again
    // v7 (1.3.1): + the fast shaking (the picture's mass from frame to frame) – v6 is watched again
    data.join("watch").join(format!("{:016x}-v7.json", hs.finish()))
}
/// 1.15.1 (user: "There is truely something wrong with the deletion of scripts"): a deleted steamyproscript was there again
/// in 2 seconds, made from the kept look. What the AI worked out for this video goes too, so making it starts from the beginning.
pub fn forget(data: &Path, key: &str) -> usize {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let start = format!("{:016x}-", hs.finish());
    ["watch", "beats"].iter().filter_map(|d| std::fs::read_dir(data.join(d)).ok()).flatten().flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with(&start) && std::fs::remove_file(e.path()).is_ok()).count()
}
fn kept_look(data: &Path, key: &str) -> Option<Watch> { std::fs::read_to_string(look_file(data, key)).ok().and_then(|s| serde_json::from_str::<WatchIn>(&s).ok()).map(Into::into) }

fn look_kept(data: &Path, key: &str, video: &str, ff: &Path, progress: impl FnMut(f64)) -> Result<Watch, String> {
    if let Some(w) = kept_look(data, key) { return Ok(w); }
    let kept = look_file(data, key); let _ = std::fs::create_dir_all(data.join("watch"));
    // (1.8.0, Road No97: "one look for everything") the boxes it found are the AI view's, so that one doesn't look again
    let w = watch_then(video, ff, progress, |w, cuts| crate::boxes::keep(data, key, w, cuts))?;
    let _ = std::fs::write(&kept, serde_json::to_string(&w).unwrap_or_default());
    Ok(w)
}

// reading a kept result back (the part names become the fixed ones again)
#[derive(serde::Deserialize)]
struct LookIn { t: f64, people: u8, hip: (f32, f32), shoulder: (f32, f32), torso: f32, facing: i8, parts: Vec<(String, f32)>, nude: f32, looked: bool,
    #[serde(default)] act: String, #[serde(default)] wear: String, #[serde(default)] tags: String,
    #[serde(default)] depth: Option<f32>,
    #[serde(default)] ct: Option<f32>, #[serde(default)] ctf: Option<f32>, #[serde(default)] shk: Option<(f32, f32)>,
    #[serde(default)] hnd: Option<(f32, f32, f32)> }
#[derive(serde::Deserialize)]
struct WatchIn { fps: f64, w: u32, h: u32, looks: Vec<LookIn> }
impl From<WatchIn> for Watch {
    fn from(w: WatchIn) -> Self {
        let name = |s: &str| -> &'static str { crate::pro::LABEL_NAMES.iter().chain([&crate::pro::CHEST]).find(|x| **x == s).copied().unwrap_or("") };
        Watch { fps: w.fps, w: w.w, h: w.h, looks: w.looks.into_iter().map(|l| Look {
            t: l.t, people: l.people, hip: l.hip, shoulder: l.shoulder, torso: l.torso, facing: l.facing,
            parts: l.parts.iter().map(|(p, s)| (name(p), *s)).filter(|x| !x.0.is_empty()).collect(), nude: l.nude, looked: l.looked,
            act: l.act, wear: l.wear, tags: l.tags, depth: l.depth, ct: l.ct, ctf: l.ctf, shk: l.shk, hnd: l.hnd, hw: None,
            hand_box: None, hand_prof: None, dets: vec![],
        }).collect() }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn forget_takes_only_this_video() {
        let d = std::env::temp_dir().join(format!("steamytoy-forget-{}", std::process::id()));
        for s in ["watch", "beats"] { std::fs::create_dir_all(d.join(s)).unwrap(); }
        let (a, b) = (super::look_file(&d, "eagle:A"), super::look_file(&d, "eagle:B"));
        let id = a.file_name().unwrap().to_string_lossy().replace("-v7.json", "");
        for f in [a.clone(), b.clone(), d.join("watch").join(format!("{id}-h1.json")), d.join("beats").join(format!("{id}-v1.json"))] { std::fs::write(f, "x").unwrap(); }
        assert_eq!(super::forget(&d, "eagle:A"), 3);
        assert!(!a.exists() && b.exists());
        assert_eq!(super::forget(&d, "eagle:A"), 0);
        let _ = std::fs::remove_dir_all(&d);
    }
    /// dev check: the inputs / outputs of the models in pro-models
    #[test]
    #[ignore]
    fn model_io() {
        for f in ["depth/depth-anything-v2-base.onnx"] {
            let p = crate::store::dev_root().join("SteamyToy/pro-models").join(f);
            let env = crate::pro::env().unwrap();
            let s = ort::session::Session::builder(env).unwrap().commit_from_file(&p).unwrap();
            println!("== {f}");
            for i in s.inputs() { println!("  in  {} {:?}", i.name(), i.dtype()); }
            for o in s.outputs() { println!("  out {} {:?}", o.name(), o.dtype()); }
        }
    }
    /// dev check: STEAMY_SOUND=<video> cargo test --lib watch_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn watch_real() {
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        let t = std::time::Instant::now();
        let w = super::watch(&v, crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg").as_path(), |_| {}).expect("watches");
        println!("{} looks ({}x{}) in {:.1} s", w.looks.len(), w.w, w.h, t.elapsed().as_secs_f64());
        println!("fps {} · depth looks {} · nudity looks {} · captions {} · gpu {:?}", w.fps, w.looks.iter().filter(|l| l.depth.is_some()).count(), w.looks.iter().filter(|l| l.looked).count(), w.looks.iter().filter(|l| !l.tags.is_empty()).count(), super::gpu_info());
        for l in w.looks.iter().filter(|l| !l.tags.is_empty()) { println!("cap {:5.1}s act={:8} wear={:9} | {}", l.t / 1000.0, l.act, l.wear, l.tags.chars().take(90).collect::<String>()); }
        println!("cotracker looks {}", w.looks.iter().filter(|l| l.ct.is_some()).count());
        if let Ok(out) = std::env::var("STEAMY_WATCH_OUT") { std::fs::write(out, serde_json::to_string(&w).unwrap()).unwrap(); }
        for s in 0..(w.looks.len() / 10) {
            let ls = &w.looks[s * 10..(s * 10 + 10).min(w.looks.len())];
            let mut parts: std::collections::BTreeMap<&str, usize> = Default::default();
            for l in ls { for (p, sc) in &l.parts { if *sc >= 0.4 { *parts.entry(p).or_default() += 1; } } }
            let face: i32 = ls.iter().map(|l| l.facing as i32).sum();
            let hips: Vec<String> = ls.iter().map(|l| if l.hip.0 > 0.0 { format!("{:.0}", l.hip.0) } else { "-".into() }).collect();
            println!("{s:2}s people {} facing {face:+} parts {:?} hip-x {}", ls.iter().map(|l| l.people).max().unwrap_or(0), parts, hips.join(","));
        }
    }
}
