//! 1.3.19 – Upscale ×2, 1.3.20 – steamy4k (user: "converting a 720p video into much better res as part of an optional
//! button" → three Real-ESRGAN models tested on a 720p clip → "go for x2plus" → "Let's build steamy4k but included with
//! the funscript viewer and the video controls"). On the graphics card through ONNX Runtime + DirectML (as Pro): FFmpeg
//! reads the frames, the model makes each one bigger (in tiles for big frames, so smaller cards don't run out of
//! memory), FFmpeg encodes them on the graphics card (NVENC / AMF / Quick Sync, else SVT-AV1) with the original sound.
//! Up to 4K – above that it would take far too long and look no better. The original stays untouched.
use ort::value::Tensor;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

pub static CANCEL: AtomicBool = AtomicBool::new(false);
pub static RUNNING: AtomicBool = AtomicBool::new(false);
/// a frame up to this longest side goes through in one piece; bigger ones in tiles
const WHOLE: usize = 1280;
const TILE: usize = 640;
const PAD: usize = 16;
/// the top: 4K (the shorter side 2160, the longer one 3840)
pub const MAX_SHORT: u32 = 2160;
pub const MAX_LONG: u32 = 3840;

/// the three looks: (id, model file in the models folder, how much the model makes it bigger)
/// (1.85.0, Road No154) "quick": 2xNomosUni SPAN, a small model of 2024 – measured on a 720p clip to 4K it makes half as many frames
/// again in the same time as x2plus and looks much the same (a touch softer in fine lace)
pub const LOOKS: [(&str, &str, u32); 4] = [
    ("natural", "upscale/realesrgan-x2plus-fp16.onnx", 2),
    ("sharp", "upscale/realesr-general-wdn-x4v3-fp16.onnx", 4),
    ("clean", "upscale/realesr-general-x4v3-fp16.onnx", 4),
    ("quick", "upscale/2xNomosUni_span_multijpg_fp32_opset17.onnx", 2),
];
/// (1.85.0) Smoother: RIFE 4.25 makes the picture between two (two frames and "half way" in, one frame out)
pub const SMOOTH: &str = "rife/rife_v4.25.onnx";
pub fn smooth_here() -> bool { crate::gpu::model_path(SMOOTH).is_file() }
/// a video that already has 50 or 60 pictures a second stays as it is
pub fn doubles(o: &Opts, fps: f64) -> bool { o.smooth && fps > 1.0 && fps <= 31.0 }
fn look(id: &str) -> (&'static str, &'static str, u32) { LOOKS.iter().find(|l| l.0 == id).copied().unwrap_or(LOOKS[0]) }
pub fn model_here(look_id: &str) -> bool { crate::gpu::model_path(look(look_id).1).is_file() }

/// what the window picked for a video
#[derive(Deserialize, Clone, Debug)]
pub struct Opts {
    /// "x2" | "1080" | "1440" | "2160" – the new shorter side (×2 = twice the old one)
    #[serde(default = "x2")] pub size: String,
    /// "natural" | "sharp" | "clean"
    #[serde(default = "natural")] pub look: String,
    /// 0 = small file … 1 = best picture
    #[serde(default = "q")] pub quality: f64,
    /// a folder of your own ("" = next to the video)
    #[serde(default)] pub dest: String,
    /// (1.85.0) twice the pictures a second (24 → 48, 30 → 60)
    #[serde(default)] pub smooth: bool,
    /// (1.114.0, TODO 131 A) "auto" | "on" | "off": blocks and grain out before the AI makes them bigger too
    #[serde(default = "auto")] pub clean: String,
}
fn auto() -> String { "auto".into() }
fn x2() -> String { "x2".into() } fn natural() -> String { "natural".into() } fn q() -> f64 { 0.65 }
impl Default for Opts { fn default() -> Self { Opts { size: x2(), look: natural(), quality: q(), dest: String::new(), smooth: false, clean: auto() } } }

#[derive(Serialize, Default)]
pub struct Info {
    pub w: u32, pub h: u32, pub dur: f64, pub fps: f64,
    /// the new size and the file name it gets
    pub out_w: u32, pub out_h: u32, pub out_name: String,
    /// how many times the model runs over each frame (2 = 720p → 4K with ×2)
    pub passes: u32,
    /// (1.85.0) Smoother: is its model there, and the pictures a second the copy gets
    pub smooth_here: bool, pub out_fps: f64,
    pub model_here: bool, pub ffmpeg_here: bool,
    /// "" = it can go; else why not (in plain words)
    pub why_not: String,
    /// (1.114.0 A) few bits for its size, or small: blocks and grain likely · it will be cleaned first (auto, on, off)
    pub dirty: bool, pub clean: bool,
    /// (1.114.0 C) stopped before with the same settings: how far it got (0 … 1) and goes on from there
    pub resume: f64,
}

/// (1.114.0 A) FFmpeg's cleaning before the AI: the blocks of a small file (deblock) and its grain (nlmeans, gently)
const CLEAN_VF: &str = "deblock=filter=strong:block=8,nlmeans=s=1.4:p=3:r=7";
/// few bits a picture point: a file squeezed small, so blocky (bits per pixel and frame)
pub fn is_dirty(bytes: u64, w: u32, h: u32, dur: f64, fps: f64) -> bool {
    if w == 0 || h == 0 || dur <= 0.0 { return false; }
    let bpp = bytes as f64 * 8.0 / dur / (w as f64 * h as f64 * fps.max(1.0));
    bpp < 0.07 || w.min(h) <= 400
}
fn cleans(o: &Opts, dirty: bool) -> bool { o.clean == "on" || o.clean != "off" && dirty }
/// one picture through the same cleaning (for before and after, and for picking the look)
fn clean_frame(ff: &Path, raw: &[u8], w: usize, h: usize) -> Result<Vec<u8>, String> {
    let mut c = Command::new(ff);
    c.args(["-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", &format!("{w}x{h}"), "-i", "-", "-vf", CLEAN_VF, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    hide(&mut c);
    let mut ch = c.spawn().map_err(|e| e.to_string())?;
    let mut si = ch.stdin.take().ok_or("no input")?; let data = raw.to_vec();
    let t = std::thread::spawn(move || { let _ = si.write_all(&data); });
    let out = ch.wait_with_output().map_err(|e| e.to_string())?.stdout; let _ = t.join();
    if out.len() < w * h * 3 { return Err("cleaning gave no picture".into()); }
    Ok(out[..w * h * 3].to_vec())
}

// ---- (1.114.0, TODO 131 C) go on where it stopped: the copy is written in parts (video only) in steamytoy's folder; a Stop keeps
// them with how many pictures they hold, the next start with the same settings goes on from there, the end puts them together with the sound
fn resume_dir() -> PathBuf { crate::store::data_dir().join("upscaled").join("go on") }
fn resume_key(video: &Path, o: &Opts) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (video.to_string_lossy(), std::fs::metadata(video).map(|m| m.len()).unwrap_or(0), &o.size, &o.look, o.smooth, (o.quality * 100.0).round() as i64, &o.clean).hash(&mut h);
    format!("{:016x}", h.finish())
}
#[derive(Serialize, Deserialize, Default)]
struct Kept { parts: Vec<(String, u64)>, total: u64,
    /// (1.174.1) written with the original's colours. false = stopped by an older steamytoy: the rest is written as it began, or the colours would jump
    #[serde(default)] true_colours: bool }
fn kept(video: &Path, o: &Opts) -> Kept {
    let f = resume_dir().join(format!("{}.json", resume_key(video, o)));
    let k: Kept = std::fs::read_to_string(f).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    if k.parts.iter().all(|p| Path::new(&p.0).is_file()) { k } else { Kept::default() }
}
fn keep(video: &Path, o: &Opts, k: &Kept) { let _ = std::fs::create_dir_all(resume_dir()); let _ = std::fs::write(resume_dir().join(format!("{}.json", resume_key(video, o))), serde_json::to_string(k).unwrap_or_default()); }
/// forget what was kept for this video and these settings (done, out of the queue, settings changed)
pub fn forget(video: &Path, o: &Opts) {
    let k = kept(video, o); for p in &k.parts { let _ = std::fs::remove_file(&p.0); }
    let _ = std::fs::remove_file(resume_dir().join(format!("{}.json", resume_key(video, o))));
}
/// kept parts nobody will go on with: older than two weeks
pub fn tidy_kept() {
    forget_samples();   // (1.174.0: a sample from a steamytoy that was closed while it played)
    let Ok(rd) = std::fs::read_dir(resume_dir()) else { return };
    for e in rd.flatten() { if e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|a| a.as_secs() > 14 * 86_400) { let _ = std::fs::remove_file(e.path()); } }
}

/// "Clip (upscaled 1440p).mp4" – the new shorter side
pub fn out_name(stem: &str, out_w: u32, out_h: u32) -> String {
    let s = out_w.min(out_h);
    format!("{stem} (upscaled {}).mp4", if s >= 2160 { "4K".to_string() } else { format!("{s}p") })
}

/// the new size for (w, h): the shorter side as asked, the aspect kept, even numbers, never past 4K
pub fn target(w: u32, h: u32, size: &str) -> (u32, u32) {
    let short = w.min(h) as f64;
    let mut t = match size { "1080" => 1080.0, "1440" => 1440.0, "2160" | "4k" => 2160.0, _ => 2.0 * short };
    t = t.min(MAX_SHORT as f64);
    let k = (t / short).min(MAX_LONG as f64 / w.max(h) as f64);
    let even = |x: f64| ((x / 2.0).round() * 2.0) as u32;
    (even(w as f64 * k), even(h as f64 * k))
}

pub fn info(video: &Path, ff: Option<&Path>, o: &Opts) -> Info {
    let mut i = Info { model_here: model_here(&o.look), ffmpeg_here: ff.is_some(), ..Default::default() };
    let Some(ff) = ff else { return i };
    let Some((w, h, dur, fps)) = crate::gpu::probe(ff, &video.to_string_lossy()) else { i.why_not = "FFmpeg couldn't read this video".into(); return i };
    i.w = w; i.h = h; i.dur = dur; i.fps = fps;
    i.smooth_here = smooth_here(); i.out_fps = if doubles(o, fps) { fps * 2.0 } else { fps };
    let (ow, oh) = target(w, h, &o.size);
    i.out_w = ow; i.out_h = oh;
    i.out_name = out_name(video.file_stem().and_then(|s| s.to_str()).unwrap_or("video"), ow, oh);
    // (1.85.0, Road No154) once through the model, always: the second time took five times as long for the last bit of size, and what the
    // model drew the first time got drawn over. What's missing to the size FFmpeg scales (lanczos), as it always did for the rest
    i.passes = 1;
    i.dirty = is_dirty(std::fs::metadata(video).map(|m| m.len()).unwrap_or(0), w, h, dur, fps);
    i.clean = cleans(o, i.dirty);
    let k = kept(video, o); let total = (dur * if fps > 1.0 { fps } else { 30.0 }).round().max(1.0);
    i.resume = (k.parts.iter().map(|p| p.1).sum::<u64>() as f64 / total).clamp(0.0, 0.99);
    if w.min(h) >= MAX_SHORT || w.max(h) >= MAX_LONG { i.why_not = "It's 4K already – upscale goes up to 4K".into(); }
    else if ow.min(oh) <= w.min(h) { i.why_not = format!("It's {}p already – pick a bigger size", w.min(h)); }
    i
}

/// the encoder this PC has: the graphics card's own (NVIDIA, AMD, Intel), else SVT-AV1 – tried with a tiny clip –
/// with its settings for the quality (0 = small file … 1 = best picture)
pub fn pick_encoder(ff: &Path, q: f64) -> (&'static str, Vec<String>) {
    let q = q.clamp(0.0, 1.0);
    let n = |a: f64, b: f64| format!("{}", (a + (b - a) * q).round() as i64);
    let tries: Vec<(&str, Vec<String>)> = vec![
        ("hevc_nvenc", vec!["-preset".into(), "p5".into(), "-rc".into(), "vbr".into(), "-cq".into(), n(30.0, 16.0), "-b:v".into(), "0".into()]),
        ("hevc_amf", vec!["-quality".into(), "quality".into(), "-rc".into(), "cqp".into(), "-qp_i".into(), n(30.0, 16.0), "-qp_p".into(), n(32.0, 18.0)]),
        ("hevc_qsv", vec!["-preset".into(), "slower".into(), "-global_quality".into(), n(30.0, 16.0)]),
        ("libsvtav1", vec!["-preset".into(), "8".into(), "-crf".into(), n(40.0, 22.0)]),
    ];
    for (enc, args) in tries {
        let mut c = Command::new(ff);
        c.args(["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.2", "-c:v", enc, "-f", "null", "-"]).stdout(Stdio::null()).stderr(Stdio::null());
        hide(&mut c);
        if c.status().map(|s| s.success()).unwrap_or(false) { return (enc, args); }
    }
    ("mpeg4", vec!["-q:v".into(), n(6.0, 2.0)])
}
fn hide(c: &mut Command) { #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); } let _ = c; }

#[derive(Serialize, Clone, Default)]
pub struct Progress { pub done: u64, pub total: u64, pub fps: f64, pub state: String, pub out: String, pub error: String, pub encoder: String,
    /// the video's picture stops before its end (damaged, cut off): where, in s (0 = all there)
    pub ends: f64 }

/// (1.24.0) Where a video's picture ends when that's clearly before the end it promises (a download that stopped, a
/// damaged file) – None when it's all there. A second and a bit is normal: the sound is often a little longer.
pub fn ends_early(frames: u64, fps: f64, dur: f64) -> Option<f64> {
    let got = frames as f64 / fps.max(1.0);
    (dur > 0.0 && dur - got > (dur * 0.01).max(1.5)).then_some(got)
}

/// one frame (RGB bytes, w × h) through the model (× scale)
fn model_frame(s: &mut ort::session::Session, f: &[u8], w: usize, h: usize, scale: usize) -> Result<Vec<u8>, String> {
    let (ow, oh) = (scale * w, scale * h);
    let mut out = vec![0u8; ow * oh * 3];
    let tiles: Vec<(usize, usize, usize, usize)> = if w.max(h) <= WHOLE { vec![(0, 0, w, h)] } else {
        let mut v = vec![];
        let mut y = 0; while y < h { let th = TILE.min(h - y); let mut x = 0; while x < w { let tw = TILE.min(w - x); v.push((x, y, tw, th)); x += TILE; } y += TILE; }
        v
    };
    for (x, y, tw, th) in tiles {
        // the tile with a margin (cut away after – no seams)
        let (px0, py0) = (x.saturating_sub(PAD), y.saturating_sub(PAD));
        let (px1, py1) = ((x + tw + PAD).min(w), (y + th + PAD).min(h));
        let (pw, ph) = (px1 - px0, py1 - py0);
        let mut data = vec![0f32; 3 * pw * ph];
        for yy in 0..ph { for xx in 0..pw {
            let k = ((py0 + yy) * w + px0 + xx) * 3;
            for c in 0..3 { data[c * pw * ph + yy * pw + xx] = f[k + c] as f32 / 255.0; }
        } }
        let input = Tensor::from_array(([1usize, 3, ph, pw], data.into_boxed_slice())).map_err(|e| e.to_string())?;
        let res = s.run(ort::inputs!["input" => input]).map_err(|e| e.to_string())?;
        let (_, o) = res[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        let (qw, qh) = (scale * pw, scale * ph);
        let (sx, sy) = (scale * (x - px0), scale * (y - py0));
        for yy in 0..scale * th { for xx in 0..scale * tw {
            let (qx, qy) = (sx + xx, sy + yy);
            let k = ((scale * y + yy) * ow + scale * x + xx) * 3;
            for c in 0..3 { out[k + c] = (o[c * qw * qh + qy * qw + qx].clamp(0.0, 1.0) * 255.0).round() as u8; }
        } }
    }
    Ok(out)
}
/// half the size, 2×2 averaged (a 4× model's picture on its way down to the asked size)
fn half(f: &[u8], w: usize, h: usize) -> (Vec<u8>, usize, usize) {
    let (nw, nh) = (w / 2, h / 2);
    let mut o = vec![0u8; nw * nh * 3];
    for y in 0..nh { for x in 0..nw { for c in 0..3 {
        let p = |xx: usize, yy: usize| f[(yy * w + xx) * 3 + c] as u32;
        o[(y * nw + x) * 3 + c] = ((p(2 * x, 2 * y) + p(2 * x + 1, 2 * y) + p(2 * x, 2 * y + 1) + p(2 * x + 1, 2 * y + 1) + 2) / 4) as u8;
    } } }
    (o, nw, nh)
}
/// a frame all the way: the model as often as needed, then halved while it's twice too big (the last bit FFmpeg does)
fn up_frame(s: &mut ort::session::Session, f: &[u8], w: usize, h: usize, scale: usize, passes: u32, tw: usize, th: usize) -> Result<(Vec<u8>, usize, usize), String> {
    let (mut img, mut cw, mut ch) = (f.to_vec(), w, h);
    for _ in 0..passes { img = model_frame(s, &img, cw, ch, scale)?; cw *= scale; ch *= scale; }
    while cw >= 2 * tw && ch >= 2 * th { let (o, nw, nh) = half(&img, cw, ch); img = o; cw = nw; ch = nh; }
    Ok((img, cw, ch))
}

/// (1.85.0) the picture between two (RGB, w × h). Across a cut there is none to make: the first one again (never a blend of two scenes).
/// A cut = the two differ by more than an eighth of the whole range on average, looked at every 8th value.
fn between(s: &mut ort::session::Session, a: &[u8], b: &[u8], w: usize, h: usize) -> Result<Vec<u8>, String> {
    let (mut d, mut n) = (0u64, 0u64);
    for i in (0..a.len()).step_by(8) { d += (a[i] as i32 - b[i] as i32).unsigned_abs() as u64; n += 1; }
    if d as f64 / n.max(1) as f64 > 32.0 { return Ok(a.to_vec()); }
    // the model wants sides it can halve six times: the edge repeated, cut away after
    let (pw, ph) = (w.div_ceil(64) * 64, h.div_ceil(64) * 64);
    let mut data = vec![0f32; 7 * pw * ph];
    for (k, f) in [a, b].into_iter().enumerate() { for y in 0..ph { let sy = y.min(h - 1); for x in 0..pw { let q = (sy * w + x.min(w - 1)) * 3; for c in 0..3 { data[(k * 3 + c) * pw * ph + y * pw + x] = f[q + c] as f32 / 255.0; } } } }
    for q in data[6 * pw * ph..].iter_mut() { *q = 0.5; }
    let input = Tensor::from_array(([1usize, 7, ph, pw], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let res = s.run(ort::inputs!["input" => input]).map_err(|e| e.to_string())?;
    let (shape, o) = res[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (oh, ow) = (shape[2] as usize, shape[3] as usize);
    if oh < h || ow < w { return Err("the picture between came back too small".into()); }
    let mut out = vec![0u8; w * h * 3];
    for y in 0..h { for x in 0..w { for c in 0..3 { out[(y * w + x) * 3 + c] = (o[c * ow * oh + y * ow + x].clamp(0.0, 1.0) * 255.0).round() as u8; } } }
    Ok(out)
}

// ---- (1.174.1, TODO 216, found by the upscale research) the copy has the original's colours. A video's colours are numbers in one of a few
// tables; a label (table / colour space / brightness curve) says which. The copy was written with the old table and without a label, so players
// read it with the new one: red and skin came out warmer. Now: read the way the window's player reads, written with the new table, and labelled.
// What the player (WebView2) really does, measured with colour cards (desk\real-test\labels1741.mjs, codec1741.mjs):
// · a label with a gap counts as none: the old table for small pictures (under 720 lines), the new one from there on
// · it follows the curve in HEVC only, and the copies are HEVC: naming "bt709" there makes the shadows darker than in an H.264 original
#[derive(Debug, PartialEq, Clone)]
struct Paint { /// the table a video without a (whole) label is read with ("" = it has one, FFmpeg knows)
    read: &'static str, /// what the copy is written with, and its label
    matrix: String, prim: String, trc: String }
/// out of FFmpeg's report: "yuv420p(tv, bt709, progressive)", "…(tv, bt2020nc/bt2020/smpte2084)" or nothing. `h` = the picture's height, `out_h` the copy's
fn paint_of(report: &str, h: u32, out_h: u32) -> Paint {
    const MATS: [&str; 12] = ["bt709", "fcc", "bt470bg", "smpte170m", "smpte240m", "ycgco", "gbr", "bt2020nc", "bt2020c", "smpte2085", "ictcp", "unknown"];
    let line = report.lines().find(|l| l.trim_start().starts_with("Stream #") && l.contains("Video:") && !l.contains("attached pic")).unwrap_or("");
    let label = line.split('(').skip(1).filter_map(|g| g.split(')').next()).flat_map(|g| g.split(", "))
        .map(|t| t.trim().split('/').collect::<Vec<_>>()).find(|t| (t.len() == 1 || t.len() == 3) && MATS.contains(&t[0]));
    let (m, p, t) = match label.as_deref() { Some([m, p, t]) if ![m, p, t].contains(&&"unknown") => (*m, *p, *t), Some([a]) if *a != "unknown" => (*a, *a, *a), _ => ("", "bt709", "") };
    let as_is = |m: &str| Paint { read: "", matrix: m.into(), prim: p.into(), trc: t.into() };
    // an HEVC original's label stands for exactly what the player shows, and so does the old TV curve: the copy gets the same one
    if (line.contains("Video: hevc") || matches!(t, "bt470bg" | "bt470m")) && ["bt709", "bt470bg", "smpte170m", "bt2020nc"].contains(&m) { return as_is(m); }
    let wide = |m: &str| m.starts_with("bt2020");
    if wide(m) || wide(t) || matches!(t, "smpte2084" | "arib-std-b67") { return as_is(if wide(m) { "bt2020nc" } else { "bt709" }); }
    // European TV (PAL): its own colours only come out right beside its own table
    if p == "bt470bg" && m == "bt470bg" { return Paint { read: "", matrix: m.into(), prim: p.into(), trc: "iec61966-2-1".into() }; }
    let prim = if matches!(p, "bt2020" | "smpte431" | "smpte432") { p } else { "bt709" };
    // the curve stays open, so every player takes its usual one; only where the label has to count here (a small copy, other colours) it's whole
    let trc = if out_h < 720 || prim != "bt709" { "iec61966-2-1" } else { "unknown" };
    Paint { read: if !m.is_empty() { "" } else if h < 720 { "smpte170m" } else { "bt709" }, matrix: "bt709".into(), prim: prim.into(), trc: trc.into() }
}
impl Paint {
    fn of(ff: &Path, video: &Path, inf: &Info) -> Paint { paint_of(&crate::gpu::report(ff, &video.to_string_lossy()).unwrap_or_default(), inf.h, inf.out_h) }
    /// the last step of reading ("" = FFmpeg does it right by itself)
    fn read_vf(&self) -> String { if self.read.is_empty() { String::new() } else { format!("scale=in_color_matrix={},format=rgb24", self.read) } }
    fn write_vf(&self, size: Option<(usize, usize)>) -> String {
        format!("scale={}out_color_matrix={}:out_range=tv,format=yuv420p,setparams=colorspace={}:color_primaries={}:color_trc={}:range=tv",
            size.map(|(w, h)| format!("{w}:{h}:flags=lanczos:")).unwrap_or_default(), self.matrix, self.matrix, self.prim, self.trc)
    }
    fn label(&self) -> [&str; 8] { ["-colorspace", &self.matrix, "-color_primaries", &self.prim, "-color_trc", &self.trc, "-color_range", "tv"] }
}

/// what the picture loop did: how many pictures it read, why it stopped ("" = it didn't), whether the encoder was happy
struct Made { made: u64, failed: Option<String>, ok: bool, err: String }
/// The pictures of `video` from `ss` seconds on (at most `max` of them) → read, cleaned, made bigger, written into `to`. The copy and
/// "Try 5 seconds" (1.174.0) both go through here, so the sample is what the copy will be. `paint`: None = the colours as before 1.174.1.
#[allow(clippy::too_many_arguments)]
fn frames(video: &Path, ff: &Path, inf: &Info, o: &Opts, ss: f64, max: Option<u64>, to: &Path, extra: &[&str], paint: Option<&Paint>, p: &mut Progress, progress: &mut dyn FnMut(&Progress)) -> Result<Made, String> {
    let (w, h, fps) = (inf.w as usize, inf.h as usize, if inf.fps > 1.0 { inf.fps } else { 30.0 });
    let (tw, th) = (inf.out_w as usize, inf.out_h as usize);
    let (_, model, scale) = look(&o.look);
    let mut s = crate::gpu::gpu_session(&crate::gpu::model_path(model))?;
    let twice = doubles(o, fps);
    if twice && !smooth_here() { return Err("the model for Smoother isn't there yet".into()); }
    let mut mid = if twice { Some(crate::gpu::gpu_session(&crate::gpu::model_path(SMOOTH))?) } else { None };
    let fps_out = if twice { fps * 2.0 } else { fps };
    // the size the frames reach the encoder at (after the model and the halving) – one test frame tells
    let (_, fw, fh) = up_frame(&mut s, &vec![0u8; w * h * 3], w, h, scale as usize, inf.passes, tw, th)?;
    let (enc, eargs) = pick_encoder(ff, o.quality);
    p.encoder = enc.into();
    progress(p);
    let mut vf = format!("{}fps={fps}", if inf.clean { format!("{CLEAN_VF},") } else { String::new() });
    if let Some(r) = paint.map(Paint::read_vf).filter(|r| !r.is_empty()) { vf = format!("{vf},{r}"); }
    let mut rd = Command::new(ff);
    rd.args(["-v", "error"]);
    // (from where it stopped: exactly that picture, FFmpeg decodes up to it)
    if ss > 0.0 { rd.args(["-ss", &format!("{ss:.4}")]); }
    rd.arg("-i").arg(video).args(["-an", "-vf", &vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout(Stdio::piped()).stderr(Stdio::null());
    hide(&mut rd);
    let mut reader = rd.spawn().map_err(|e| format!("FFmpeg didn't start: {e}"))?;
    let mut wr = Command::new(ff);
    wr.args(["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", &format!("{fw}x{fh}"), "-r", &format!("{fps_out}"), "-i", "-"]);
    let bigger = ((fw, fh) != (tw, th)).then_some((tw, th));
    if let Some(c) = paint { wr.args(["-vf", &c.write_vf(bigger)]).args(c.label()); } else if bigger.is_some() { wr.args(["-vf", &format!("scale={tw}:{th}:flags=lanczos")]); }
    wr.args(["-c:v", enc]).args(&eargs).args(["-pix_fmt", "yuv420p", "-an"]).args(extra)
      .arg(to).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped());
    hide(&mut wr);
    let mut writer = match wr.spawn() { Ok(c) => c, Err(e) => { let _ = reader.kill(); let _ = reader.wait(); return Err(format!("FFmpeg didn't start: {e}")); } };
    let mut so = reader.stdout.take().ok_or("no frames")?;
    let mut si = writer.stdin.take().ok_or("no encoder")?;
    let t0 = std::time::Instant::now();
    let mut made: u64 = 0;
    let mut buf = vec![0u8; w * h * 3];
    let mut failed: Option<String> = None;
    let mut before: Vec<u8> = vec![];
    while max.is_none_or(|m| made < m) && so.read_exact(&mut buf).is_ok() {
        if CANCEL.load(Relaxed) { failed = Some("stopped".into()); break; }
        // (1.85.0) Smoother: first the picture between the last one and this one, made at the video's own size, then made big like the others
        if let (Some(m), false) = (mid.as_mut(), before.is_empty()) {
            match between(m, &before, &buf, w, h).and_then(|x| up_frame(&mut s, &x, w, h, scale as usize, inf.passes, tw, th)) {
                Ok((big, _, _)) => if si.write_all(&big).is_err() { failed = Some("the encoder stopped".into()); break; },
                Err(e) => { failed = Some(format!("the model couldn't run: {e}")); break; }
            }
        }
        if twice { before.clear(); before.extend_from_slice(&buf); }
        match up_frame(&mut s, &buf, w, h, scale as usize, inf.passes, tw, th) {
            Ok((big, _, _)) => if si.write_all(&big).is_err() { failed = Some("the encoder stopped".into()); break; },
            Err(e) => { failed = Some(format!("the model couldn't run: {e}")); break; }
        }
        p.done += 1; made += 1;
        if p.done % 5 == 0 { p.fps = made as f64 / t0.elapsed().as_secs_f64().max(1e-3); progress(p); }
    }
    drop(si);
    let _ = reader.kill(); let _ = reader.wait();
    let mut err = String::new();
    if let Some(mut e) = writer.stderr.take() { let _ = e.read_to_string(&mut err); }
    let ok = writer.wait().map(|s| s.success()).unwrap_or(false);
    Ok(Made { made, failed, ok, err })
}

/// The upscaled copy of `video` into `out` (an .mp4). `progress` is called every few frames.
pub fn run(video: &Path, out: &Path, ff: &Path, o: &Opts, mut progress: impl FnMut(&Progress)) -> Result<Option<f64>, String> {
    let inf = info(video, Some(ff), o);
    if !inf.why_not.is_empty() { return Err(inf.why_not); }
    if !model_here(&o.look) { return Err("the upscale model isn't there yet".into()); }
    let fps = if inf.fps > 1.0 { inf.fps } else { 30.0 };
    let total = (inf.dur * fps).round().max(1.0) as u64;
    let mut k = kept(video, o);
    let from: u64 = k.parts.iter().map(|p| p.1).sum::<u64>().min(total.saturating_sub(1));
    if from == 0 { forget(video, o); k = Kept { true_colours: true, ..Default::default() }; }
    let paint = k.true_colours.then(|| Paint::of(ff, video, &inf));
    let mut p = Progress { total, done: from, state: "running".into(), ..Default::default() };
    let _ = std::fs::create_dir_all(resume_dir());
    let part = resume_dir().join(format!("{}-{}.mkv", resume_key(video, o), k.parts.len()));
    let Made { made, failed, ok, err } = frames(video, ff, &inf, o, from as f64 / fps, None, &part, &[], paint.as_ref(), &mut p, &mut progress)?;
    // (Stop: what's written stays, with how many pictures it holds, for the next start)
    if failed.as_deref() == Some("stopped") && ok && made > 0 { k.parts.push((part.to_string_lossy().into_owned(), made)); k.total = total; keep(video, o, &k); return Err("stopped".into()); }
    if let Some(f) = failed { let _ = std::fs::remove_file(&part); return Err(f); }
    if p.done == 0 { let _ = std::fs::remove_file(&part); return Err("no picture could be read from this video, the file is damaged".into()); }
    if !ok { let _ = std::fs::remove_file(&part); return Err(format!("the encoder failed: {}", err.lines().last().unwrap_or(""))); }
    k.parts.push((part.to_string_lossy().into_owned(), made));
    // the parts together, the original's sound beside them
    let tmp = out.with_extension("part.mp4");
    let list = resume_dir().join(format!("{}.txt", resume_key(video, o)));
    std::fs::write(&list, k.parts.iter().map(|p| format!("file '{}'\n", p.0.replace('\\', "/").replace('\'', "'\\''"))).collect::<String>()).map_err(|e| e.to_string())?;
    let mut mx = Command::new(ff);
    mx.args(["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i"]).arg(&list).arg("-i").arg(video)
      .args(["-map", "0:v:0", "-map", "1:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest"]).arg(&tmp)
      .stdout(Stdio::null()).stderr(Stdio::piped());
    hide(&mut mx);
    let mo = mx.output().map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&list);
    if !mo.status.success() { let _ = std::fs::remove_file(&tmp); return Err(format!("the parts couldn't be put together: {}", String::from_utf8_lossy(&mo.stderr).lines().last().unwrap_or(""))); }
    std::fs::rename(&tmp, out).map_err(|e| e.to_string())?;
    forget(video, o);
    // (1.24.0: the "done" comes from lib.rs when everything is – it came twice, and the next video in the queue could start too soon)
    progress(&p);
    Ok(ends_early(p.done, fps, inf.dur))
}

// ---- (1.174.0, the user: "Yes add the 5 seconds, but i should be able to just select a time with the time line and those 5 sec start from
// there.") Try 5 seconds: a piece of the video exactly as the copy will be, without sound, for the window's loop. One at a time, in
// steamytoy's own folder; gone when the loop ends, when the next one is made, and at every start
pub const TRY_S: f64 = 5.0;
fn sample_dir() -> PathBuf { crate::store::data_dir().join("upscaled") }
/// "sample-<digits>.mp4" and nothing else: a real copy of a video called "sample-7" can lie in the same folder
pub fn is_sample(n: &str) -> bool { n.strip_prefix("sample-").and_then(|x| x.strip_suffix(".mp4")).is_some_and(|x| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit())) }
pub fn forget_samples() { drop_samples(&sample_dir()); }
fn drop_samples(dir: &Path) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() { if is_sample(&e.file_name().to_string_lossy()) { let _ = std::fs::remove_file(e.path()); } }
}
/// the first picture and how many: five seconds from `from` on; near the end (or asked past it) the last five, a shorter video whole
pub fn sample_spot(from: f64, dur: f64, fps: f64) -> (u64, u64) {
    let all = (dur * fps).floor().max(1.0) as u64;
    let n = ((TRY_S * fps).round().max(1.0) as u64).min(all);
    let from = if from.is_finite() { from.max(0.0) } else { 0.0 };
    (((from * fps + 0.01).floor() as u64).min(all - n), n)
}
#[derive(Serialize)]
pub struct Sample { pub path: String, /// where it starts in the video and how long it is, s
    pub from: f64, pub len: f64, pub fps: f64 }
pub fn sample(video: &Path, from: f64, ff: &Path, o: &Opts, mut progress: impl FnMut(&Progress)) -> Result<Sample, String> {
    let inf = info(video, Some(ff), o);
    if !inf.why_not.is_empty() { return Err(inf.why_not); }
    if !model_here(&o.look) { return Err("the upscale model isn't there yet".into()); }
    let fps = if inf.fps > 1.0 { inf.fps } else { 30.0 };
    let (first, n) = sample_spot(from, inf.dur, fps);
    let dir = sample_dir(); let _ = std::fs::create_dir_all(&dir); drop_samples(&dir);
    let to = dir.join(format!("sample-{}.mp4", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)));
    let mut p = Progress { total: n, state: "running".into(), ..Default::default() };
    // (a third of a picture early: FFmpeg takes the first one that starts at or after the asked moment)
    let r = frames(video, ff, &inf, o, ((first as f64 - 0.3) / fps).max(0.0), Some(n), &to, &["-movflags", "+faststart"], Some(&Paint::of(ff, video, &inf)), &mut p, &mut progress);
    let why = match &r { Err(e) => Some(e.clone()), Ok(m) if m.failed.is_some() => m.failed.clone(), Ok(m) if m.made == 0 => Some("no picture could be read there".into()),
        Ok(m) if !m.ok => Some(format!("the encoder failed: {}", m.err.lines().last().unwrap_or(""))), _ => None };
    if let Some(w) = why { let _ = std::fs::remove_file(&to); return Err(w); }
    let made = r.map(|m| m.made).unwrap_or(n);
    Ok(Sample { path: to.to_string_lossy().into_owned(), from: first as f64 / fps, len: made as f64 / fps, fps })
}

/// the before/after: one frame at `t` s, upscaled as asked → a PNG in steamytoy's folder (its path)
pub fn preview(video: &Path, t: f64, ff: &Path, o: &Opts) -> Result<String, String> {
    let inf = info(video, Some(ff), o);
    if inf.w == 0 { return Err(if inf.why_not.is_empty() { "the video couldn't be read".into() } else { inf.why_not }); }
    if !model_here(&o.look) { return Err("the model isn't there yet".into()); }
    let (w, h) = (inf.w as usize, inf.h as usize);
    let mut c = Command::new(ff);
    c.args(["-v", "error", "-ss", &format!("{:.3}", t.max(0.0)), "-i"]).arg(video);
    let rv = Paint::of(ff, video, &inf).read_vf(); if !rv.is_empty() { c.args(["-vf", &rv]); }
    c.args(["-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout(Stdio::piped()).stderr(Stdio::null());
    hide(&mut c);
    let raw = c.output().map_err(|e| e.to_string())?.stdout;
    if raw.len() < w * h * 3 { return Err("no frame there".into()); }
    let (_, model, scale) = look(&o.look);
    let mut s = crate::gpu::gpu_session(&crate::gpu::model_path(model))?;
    let (img, iw, ih) = up_frame(&mut s, &raw[..w * h * 3], w, h, scale as usize, inf.passes, inf.out_w as usize, inf.out_h as usize)?;
    let dir = crate::store::data_dir().join("upscaled");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join(format!("preview-{}.png", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)));
    // old previews go (only ours, in our folder)
    if let Ok(rd) = std::fs::read_dir(&dir) { for e in rd.flatten() { let n = e.file_name().to_string_lossy().into_owned(); if n.starts_with("preview-") && n.ends_with(".png") { let _ = std::fs::remove_file(e.path()); } } }
    let f = std::fs::File::create(&path).map_err(|e| e.to_string())?;
    let mut enc = png::Encoder::new(std::io::BufWriter::new(f), iw as u32, ih as u32);
    enc.set_color(png::ColorType::Rgb); enc.set_depth(png::BitDepth::Eight); enc.set_compression(png::Compression::Fast);
    enc.write_header().map_err(|e| e.to_string())?.write_image_data(&img).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// 1.3.23 – the before / after from the frame the player shows (RGB, w × h) – exactly that frame (user: "the frames
/// seem to me not the same": FFmpeg's seek took the next frame when the pause sat between two)
pub fn preview_rgb(raw: &[u8], w: usize, h: usize, o: &Opts, clean: Option<&Path>) -> Result<String, String> {
    if raw.len() < w * h * 3 || w < 16 || h < 16 { return Err("no frame".into()); }
    if !model_here(&o.look) { return Err("the model isn't there yet".into()); }
    // (1.114.0 A: cleaned first, as the copy will be)
    let cl; let raw = match clean { Some(ff) => { cl = clean_frame(ff, &raw[..w * h * 3], w, h)?; &cl[..] } None => raw };
    let (tw, th) = target(w as u32, h as u32, &o.size);
    let (_, model, scale) = look(&o.look);
    let passes = 1;   // (1.85.0: as in `info`)
    let mut s = crate::gpu::gpu_session(&crate::gpu::model_path(model))?;
    let (img, iw, ih) = up_frame(&mut s, &raw[..w * h * 3], w, h, scale as usize, passes, tw as usize, th as usize)?;
    let dir = crate::store::data_dir().join("upscaled");
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(rd) = std::fs::read_dir(&dir) { for e in rd.flatten() { let n = e.file_name().to_string_lossy().into_owned(); if n.starts_with("preview-") && n.ends_with(".png") { let _ = std::fs::remove_file(e.path()); } } }
    let path = dir.join(format!("preview-{}.png", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)));
    let f = std::fs::File::create(&path).map_err(|e| e.to_string())?;
    let mut enc = png::Encoder::new(std::io::BufWriter::new(f), iw as u32, ih as u32);
    enc.set_color(png::ColorType::Rgb); enc.set_depth(png::BitDepth::Eight); enc.set_compression(png::Compression::Fast);
    enc.write_header().map_err(|e| e.to_string())?.write_image_data(&img).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// (1.114.0, TODO 131 B, the user: "b should be visible what it does, so the user can see how it works") every look that's on the PC
/// on the same picture: how much sharper than plain enlarging (edges, the middle counts), and how true to the original (made small
/// again, it has to look like the original; made-up detail and smearing both cost). Best = both together
#[derive(Serialize)]
pub struct Tried { pub look: String, pub sharp: f64, pub truth: f64, pub score: f64, pub ms: u64 }
fn luma(f: &[u8]) -> Vec<f32> { f.chunks_exact(3).map(|p| 0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32).collect() }
fn edges(l: &[f32], w: usize, h: usize) -> f64 {
    let mut s = 0.0f64; let mut n = 0u64;
    for y in (1..h - 1).step_by(2) { for x in (1..w - 1).step_by(2) { let i = y * w + x; s += ((4.0 * l[i] - l[i - 1] - l[i + 1] - l[i - w] - l[i + w]).abs()) as f64; n += 1; } }
    s / n.max(1) as f64
}
/// a picture made small again by averaging (box), to the original's size
fn shrink(l: &[f32], w: usize, h: usize, tw: usize, th: usize) -> Vec<f32> {
    let mut out = vec![0f32; tw * th];
    for y in 0..th { for x in 0..tw {
        let (x0, x1, y0, y1) = (x * w / tw, ((x + 1) * w / tw).max(x * w / tw + 1), y * h / th, ((y + 1) * h / th).max(y * h / th + 1));
        let mut s = 0.0; for yy in y0..y1 { for xx in x0..x1 { s += l[yy * w + xx]; } } out[y * tw + x] = s / ((x1 - x0) * (y1 - y0)) as f32;
    } }
    out
}
/// plain enlarging (bilinear), what the AI has to beat
fn enlarge(l: &[f32], w: usize, h: usize, tw: usize, th: usize) -> Vec<f32> {
    let mut out = vec![0f32; tw * th];
    for y in 0..th { for x in 0..tw {
        let (fx, fy) = (((x as f32 + 0.5) * w as f32 / tw as f32 - 0.5).clamp(0.0, (w - 1) as f32), ((y as f32 + 0.5) * h as f32 / th as f32 - 0.5).clamp(0.0, (h - 1) as f32));
        let (x0, y0) = (fx as usize, fy as usize); let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1)); let (ax, ay) = (fx - x0 as f32, fy - y0 as f32);
        out[y * tw + x] = (l[y0 * w + x0] * (1.0 - ax) + l[y0 * w + x1] * ax) * (1.0 - ay) + (l[y1 * w + x0] * (1.0 - ax) + l[y1 * w + x1] * ax) * ay;
    } }
    out
}
pub fn judge(orig: &[f32], w: usize, h: usize, big: &[u8], bw: usize, bh: usize) -> (f64, f64) {
    let b = luma(big);
    let plain = edges(&enlarge(orig, w, h, bw, bh), bw, bh).max(0.5);
    let sharp = ((edges(&b, bw, bh) / plain - 1.0) / 1.2).clamp(0.0, 1.0);
    let back = shrink(&b, bw, bh, w, h);
    let diff = orig.iter().zip(&back).map(|(a, c)| (a - c).abs() as f64).sum::<f64>() / orig.len().max(1) as f64;
    let truth = (1.0 - (diff - 1.0) / 7.0).clamp(0.0, 1.0);
    (sharp, truth)
}
pub fn pick_look(raw: &[u8], w: usize, h: usize, o: &Opts, ff: Option<&Path>, mut told: impl FnMut(&Tried)) -> Result<Vec<Tried>, String> {
    if raw.len() < w * h * 3 || w < 16 || h < 16 { return Err("no frame".into()); }
    let cl; let raw = match ff { Some(ff) => { cl = clean_frame(ff, &raw[..w * h * 3], w, h)?; &cl[..] } None => &raw[..w * h * 3] };
    // (a middle piece of the picture, so four looks take seconds, not a minute)
    let (cw, ch) = (w.min(480), h.min(480)); let (ox, oy) = ((w - cw) / 2, (h - ch) / 2);
    let mut crop = Vec::with_capacity(cw * ch * 3); for y in 0..ch { let i = ((oy + y) * w + ox) * 3; crop.extend_from_slice(&raw[i..i + cw * 3]); }
    let orig = luma(&crop);
    let mut out = vec![];
    for l in LOOKS.iter().filter(|l| crate::gpu::model_path(l.1).is_file()) {
        let t = std::time::Instant::now();
        let mut s = crate::gpu::gpu_session(&crate::gpu::model_path(l.1))?;
        let (img, bw, bh) = model_frame(&mut s, &crop, cw, ch, l.2 as usize).map(|v| (v, cw * l.2 as usize, ch * l.2 as usize))?;
        let (sharp, truth) = judge(&orig, cw, ch, &img, bw, bh);
        let r = Tried { look: l.0.into(), sharp, truth, score: 0.5 * sharp + 0.5 * truth, ms: t.elapsed().as_millis() as u64 };
        told(&r); out.push(r);
    }
    let _ = o;
    Ok(out)
}

/// where a new copy goes: a folder you picked – else next to the video, or for a folder steamytoy can't write to (or one
/// inside another program's library), steamytoy's own "upscaled" folder
pub fn target_path(video: &Path, name: &str, dest: &str) -> PathBuf {
    if !dest.is_empty() && Path::new(dest).is_dir() { return Path::new(dest).join(name); }
    let parent = video.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    if !crate::library::in_foreign_library(video) {
        let p = parent.join(name);
        let probe = parent.join(".steamytoy-write-test");
        if std::fs::write(&probe, b"").is_ok() { let _ = std::fs::remove_file(&probe); return p; }
    }
    let d = crate::store::data_dir().join("upscaled");
    let _ = std::fs::create_dir_all(&d);
    d.join(name)
}

/// nothing is ever written over: "Clip (upscaled 1440p) 2.mp4" when that name is taken (1.19.0)
pub fn free(p: &Path) -> PathBuf {
    let (dir, stem, ext) = (p.parent().unwrap_or(Path::new("")), p.file_stem().and_then(|s| s.to_str()).unwrap_or(""), p.extension().and_then(|s| s.to_str()).unwrap_or(""));
    if !p.exists() { return p.to_path_buf(); }
    (2..).map(|n| dir.join(format!("{stem} {n}.{ext}"))).find(|q| !q.exists()).unwrap()
}

/// the scripts come along: "Clip.funscript" → "Clip (upscaled 1440p).funscript", "Clip steamyscript pro vibe.funscript"
/// → "Clip (upscaled 1440p) steamyscript pro vibe.funscript" – the timing doesn't change, so they fit as they are
pub fn script_name(script: &Path, old_stem: &str, new_stem: &str) -> String {
    let name = script.file_name().and_then(|n| n.to_str()).unwrap_or("");
    match name.strip_prefix(old_stem) { Some(rest) if rest.starts_with(' ') || rest.starts_with('.') => format!("{new_stem}{rest}"), _ => format!("{new_stem}.funscript") }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// (1.114.0 B) sharper than plain enlarging counts, made-up stuff that doesn't shrink back to the original costs; (A) a squeezed file is dirty
    #[test]
    fn it_judges_a_look_and_knows_a_dirty_file() {
        let (w, h) = (40usize, 40usize);
        let orig: Vec<f32> = (0..w * h).map(|i| if (i % w / 5 + i / w / 5) % 2 == 0 { 40.0 } else { 200.0 }).collect();
        let rgb = |l: &[f32]| l.iter().flat_map(|&v| [v as u8; 3]).collect::<Vec<u8>>();
        // crisp ×2: each point twice → sharp and true; blurred ×2 (plain enlarging) → not sharper; noise → not true
        let crisp: Vec<f32> = (0..4 * w * h).map(|i| orig[(i / (2 * w) / 2) * w + (i % (2 * w)) / 2]).collect();
        let soft = enlarge(&orig, w, h, 2 * w, 2 * h);
        let noisy: Vec<f32> = crisp.iter().enumerate().map(|(i, v)| (v + if i % 3 == 0 { 60.0 } else { -25.0 }).clamp(0.0, 255.0)).collect();
        let (a, b, c) = (judge(&orig, w, h, &rgb(&crisp), 2 * w, 2 * h), judge(&orig, w, h, &rgb(&soft), 2 * w, 2 * h), judge(&orig, w, h, &rgb(&noisy), 2 * w, 2 * h));
        assert!(a.0 > b.0 + 0.1 && a.1 > 0.8, "crisp {a:?} soft {b:?}");
        assert!(c.1 < a.1 - 0.3, "noise isn't true: {c:?}");
        assert!(is_dirty(20_000_000, 1280, 720, 600.0, 30.0) && !is_dirty(2_000_000_000, 1920, 1080, 600.0, 30.0) && is_dirty(2_000_000_000, 640, 360, 60.0, 30.0));
    }
    /// (1.174.0) Try 5 seconds: from the time bar on, near the end the last five, a short clip whole; only its own files are cleared
    #[test]
    fn five_seconds_start_where_the_time_bar_stands() {
        assert_eq!(sample_spot(42.0, 60.0, 30.0), (1260, 150));
        assert_eq!(sample_spot(58.0, 60.0, 30.0), (1650, 150), "near the end: 5 s before it");
        assert_eq!(sample_spot(999.0, 60.0, 30.0), (1650, 150));
        assert_eq!(sample_spot(2.0, 3.0, 30.0), (0, 90), "a clip of three seconds is tried whole");
        assert_eq!(sample_spot(-1.0, 60.0, 25.0), (0, 125)); assert_eq!(sample_spot(f64::NAN, 60.0, 25.0), (0, 125));
        assert_eq!(sample_spot(10.0, 60.0, 23.976).0, 239);
        let d = std::env::temp_dir().join(format!("steamytoy-sample-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        for n in ["sample-1.mp4", "sample-22.mp4", "Clip (upscaled 4K).mp4", "preview-1.png", "sample-7 (upscaled 4K).mp4", "sample-.mp4"] { std::fs::write(d.join(n), b"x").unwrap(); }
        drop_samples(&d);
        let mut left: Vec<String> = std::fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect(); left.sort();
        assert_eq!(left, ["Clip (upscaled 4K).mp4", "preview-1.png", "sample-.mp4", "sample-7 (upscaled 4K).mp4"], "a real copy in that folder is never touched");
        let _ = std::fs::remove_dir_all(&d);
    }
    /// (1.174.1, TODO 216) the colour label out of FFmpeg's report, and what a video without one is read with
    #[test]
    fn the_copy_keeps_the_colours() {
        let q = |codec: &str, fmt: &str, h: u32| paint_of(&format!("  title : Video: (tv, bt2020nc)\n  Stream #0:0[0x1](und): Video: {codec} (High) (avc1 / 0x31637661), {fmt}, 1280x{h}, 11 kb/s, 10 fps\n"), h, h * 2);
        let p = |fmt: &str, h| q("h264", fmt, h);
        let is = |x: Paint, read, matrix: &str, prim: &str, trc: &str| assert_eq!(x, Paint { read, matrix: matrix.into(), prim: prim.into(), trc: trc.into() });
        is(p("yuv420p(tv, bt709, progressive)", 720), "", "bt709", "bt709", "unknown");
        is(p("yuv420p(tv, smpte170m, progressive)", 480), "", "bt709", "bt709", "unknown");
        is(p("yuv420p(tv, smpte170m/smpte170m/bt709)", 240), "", "bt709", "bt709", "iec61966-2-1");
        is(p("yuv420p(tv, bt470bg/bt470bg/smpte170m, progressive)", 576), "", "bt470bg", "bt470bg", "iec61966-2-1");
        is(p("yuv420p(tv, bt470bg, progressive)", 576), "", "bt470bg", "bt470bg", "bt470bg");
        is(p("yuv420p10le(tv, bt2020nc/bt2020/smpte2084, progressive)", 1080), "", "bt2020nc", "bt2020", "smpte2084");
        is(q("hevc", "yuv420p(tv, bt709)", 1080), "", "bt709", "bt709", "bt709"); is(q("hevc", "yuv420p(tv)", 1080), "bt709", "bt709", "bt709", "unknown");
        // no label, or one with a gap: by the size, as the player does
        is(p("yuv420p", 720), "bt709", "bt709", "bt709", "unknown"); is(p("yuv420p(progressive)", 718), "smpte170m", "bt709", "bt709", "unknown");
        is(p("yuv420p(tv, unknown/bt709/bt709)", 1080), "bt709", "bt709", "bt709", "unknown"); is(p("yuvj420p(pc, bt470bg/unknown/unknown, progressive)", 480), "smpte170m", "bt709", "bt709", "unknown");
        // a copy stopped by an older steamytoy goes on in its own colours
        assert!(!serde_json::from_str::<Kept>(r#"{"parts":[["a.mkv",9]],"total":20}"#).unwrap().true_colours);
    }
    #[test]
    fn a_video_that_ends_early() {
        assert_eq!(ends_early(1800, 30.0, 60.0), None);
        assert_eq!(ends_early(1770, 30.0, 60.0), None, "a second of sound after the picture is normal");
        assert_eq!(ends_early(900, 30.0, 60.0), Some(30.0));
        assert_eq!(ends_early(107_000, 30.0, 3600.0), None, "half a percent");
        assert_eq!(ends_early(300, 30.0, 0.0), None, "no length known");
    }
    #[test]
    fn smoother_only_for_slow_videos() {
        let on = Opts { smooth: true, ..Default::default() };
        assert!(doubles(&on, 23.976) && doubles(&on, 30.0) && !doubles(&on, 50.0) && !doubles(&on, 60.0) && !doubles(&on, 0.0));
        assert!(!doubles(&Opts::default(), 24.0), "off unless asked");
        assert!(!serde_json::from_str::<Opts>("{}").unwrap().smooth);
    }
    #[test]
    fn sizes_names_scripts() {
        assert_eq!(target(720, 1280, "x2"), (1440, 2560));
        assert_eq!(target(1280, 720, "1080"), (1920, 1080));
        assert_eq!(target(720, 1280, "2160"), (2160, 3840));
        assert_eq!(target(1080, 1920, "x2"), (2160, 3840), "×2 of 1080p stops at 4K");
        assert_eq!(target(810, 1440, "x2"), (1620, 2880));
        assert_eq!(out_name("Clip", 1440, 2560), "Clip (upscaled 1440p).mp4");
        assert_eq!(out_name("Clip", 2160, 3840), "Clip (upscaled 4K).mp4");
        let n = |s: &str| script_name(Path::new(s), "Clip", "Clip (upscaled 1440p)");
        assert_eq!(n("C:/v/Clip.funscript"), "Clip (upscaled 1440p).funscript");
        assert_eq!(n("C:/v/Clip steamyscript pro vibe.funscript"), "Clip (upscaled 1440p) steamyscript pro vibe.funscript");
        assert_eq!(n("C:/v/Other.funscript"), "Clip (upscaled 1440p).funscript");
    }
    /// dev check: what goes into and comes out of model files. STEAMY_ONNX=<file;file…> cargo test --lib onnx_io -- --ignored --nocapture
    #[test] #[ignore]
    fn onnx_io() {
        for f in std::env::var("STEAMY_ONNX").unwrap().split(';') {
            let s = ort::session::Session::builder(crate::nude::env().unwrap()).unwrap().commit_from_file(f).unwrap();
            println!("== {f}");
            for i in s.inputs() { println!("  in  {} {:?}", i.name(), i.dtype()); }
            for o in s.outputs() { println!("  out {} {:?}", o.name(), o.dtype()); }
        }
    }
    /// the try-out for 60 pictures a second (Road No154): frames 0 and 2 of a video make the one between, beside the real frame 1.
    /// STEAMY_UPSCALE=<file> STEAMY_OUT=<folder> cargo test --lib rife_try -- --ignored --nocapture
    #[test] #[ignore]
    fn rife_try() {
        let v = std::env::var("STEAMY_UPSCALE").unwrap();
        let ff = crate::ffmpeg::find(&crate::store::data_dir()).expect("ffmpeg");
        let (w, h, _, _) = crate::gpu::probe(&ff, &v).unwrap();
        let (w, h) = (w as usize, h as usize);
        let raw = Command::new(&ff).args(["-v", "error", "-i", &v, "-frames:v", "3", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).output().unwrap().stdout;
        assert!(raw.len() >= 3 * w * h * 3);
        let fr = |i: usize| &raw[i * w * h * 3..(i + 1) * w * h * 3];
        let (pw, ph) = (w.div_ceil(64) * 64, h.div_ceil(64) * 64);
        let mut s = crate::gpu::gpu_session(&crate::gpu::model_path("rife/rife_v4.25.onnx")).unwrap();
        let mut mid = vec![];
        for round in 0..6 {
            let mut d = vec![0f32; 7 * pw * ph];
            for (k, f) in [fr(0), fr(2)].into_iter().enumerate() { for y in 0..ph { for x in 0..pw { let (sx, sy) = (x.min(w - 1), y.min(h - 1)); for c in 0..3 { d[(k * 3 + c) * pw * ph + y * pw + x] = f[(sy * w + sx) * 3 + c] as f32 / 255.0; } } } }
            for q in d[6 * pw * ph..].iter_mut() { *q = 0.5; }
            let t0 = std::time::Instant::now();
            let input = Tensor::from_array(([1usize, 7, ph, pw], d.into_boxed_slice())).unwrap();
            let res = s.run(ort::inputs!["input" => input]).unwrap();
            let (shape, o) = res[0].try_extract_tensor::<f32>().unwrap();
            println!("round {round}: {:.0} ms, out {:?}", t0.elapsed().as_secs_f64() * 1000.0, shape);
            let (oh, ow) = (shape[2] as usize, shape[3] as usize);
            mid = vec![0u8; w * h * 3];
            for y in 0..h { for x in 0..w { for c in 0..3 { mid[(y * w + x) * 3 + c] = (o[c * ow * oh + y * ow + x].clamp(0.0, 1.0) * 255.0).round() as u8; } } }
        }
        let err = mid.iter().zip(fr(1)).map(|(a, b)| (*a as f64 - *b as f64).abs()).sum::<f64>() / mid.len() as f64;
        let blend = fr(0).iter().zip(fr(2)).zip(fr(1)).map(|((a, b), m)| ((*a as f64 + *b as f64) / 2.0 - *m as f64).abs()).sum::<f64>() / mid.len() as f64;
        println!("{w}×{h}: off the real middle frame by {err:.2} of 255 a value (a plain blend of the two: {blend:.2})");
        let out = std::path::PathBuf::from(std::env::var("STEAMY_OUT").unwrap());
        for (n, f) in [("made.png", &mid[..]), ("real.png", fr(1))] {
            let mut enc = png::Encoder::new(std::io::BufWriter::new(std::fs::File::create(out.join(n)).unwrap()), w as u32, h as u32);
            enc.set_color(png::ColorType::Rgb); enc.set_depth(png::BitDepth::Eight);
            enc.write_header().unwrap().write_image_data(f).unwrap();
        }
    }
    /// a real video: STEAMY_UPSCALE=<file> [STEAMY_SIZE=x2|1080|1440|2160] [STEAMY_LOOK=natural|sharp|clean] cargo test upscale_real -- --ignored --nocapture
    #[test] #[ignore]
    fn upscale_real() {
        let v = std::path::PathBuf::from(std::env::var("STEAMY_UPSCALE").unwrap());
        let ff = crate::ffmpeg::find(&crate::store::data_dir()).expect("ffmpeg");
        let o = Opts { size: std::env::var("STEAMY_SIZE").unwrap_or("x2".into()), look: std::env::var("STEAMY_LOOK").unwrap_or("natural".into()), smooth: std::env::var("STEAMY_SMOOTH").is_ok(), ..Default::default() };
        let inf = info(&v, Some(&ff), &o);
        let out = v.with_file_name(&inf.out_name);
        let t0 = std::time::Instant::now();
        let mut last = Progress::default();
        run(&v, &out, &ff, &o, |p| last = p.clone()).unwrap();
        println!("{}×{} → {}×{} ({} pass), {} frames in {:.1} s ({:.1} a second), {} → {}", inf.w, inf.h, inf.out_w, inf.out_h, inf.passes, last.done, t0.elapsed().as_secs_f64(), last.fps, last.encoder, out.display());
        let pv = preview(&v, 0.3, &ff, &o).unwrap();
        println!("preview {pv}");
    }
}
