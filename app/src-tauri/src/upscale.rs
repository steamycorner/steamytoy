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
pub const LOOKS: [(&str, &str, u32); 3] = [
    ("natural", "upscale/realesrgan-x2plus-fp16.onnx", 2),
    ("sharp", "upscale/realesr-general-wdn-x4v3-fp16.onnx", 4),
    ("clean", "upscale/realesr-general-x4v3-fp16.onnx", 4),
];
fn look(id: &str) -> (&'static str, &'static str, u32) { LOOKS.iter().find(|l| l.0 == id).copied().unwrap_or(LOOKS[0]) }
pub fn model_here(look_id: &str) -> bool { crate::watch::model_path(look(look_id).1).is_file() }

/// what the window picked for a video
#[derive(Deserialize, Clone, Debug)]
pub struct Opts {
    /// "x2" | "1080" | "1440" | "2160" – the new shorter side (×2 = twice the old one)
    #[serde(default = "x2")] pub size: String,
    /// "natural" | "sharp" | "clean"
    #[serde(default = "natural")] pub look: String,
    /// 0 = small file … 1 = best picture
    #[serde(default = "q")] pub quality: f64,
    /// a folder of your own ("" = next to the video / Eagle)
    #[serde(default)] pub dest: String,
}
fn x2() -> String { "x2".into() } fn natural() -> String { "natural".into() } fn q() -> f64 { 0.65 }
impl Default for Opts { fn default() -> Self { Opts { size: x2(), look: natural(), quality: q(), dest: String::new() } } }

#[derive(Serialize, Default)]
pub struct Info {
    pub w: u32, pub h: u32, pub dur: f64, pub fps: f64,
    /// the new size and the file name it gets
    pub out_w: u32, pub out_h: u32, pub out_name: String,
    /// how many times the model runs over each frame (2 = 720p → 4K with ×2)
    pub passes: u32,
    pub model_here: bool, pub ffmpeg_here: bool,
    /// "" = it can go; else why not (in plain words)
    pub why_not: String,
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
    let Some((w, h, dur, fps)) = crate::watch::probe(ff, &video.to_string_lossy()) else { i.why_not = "FFmpeg couldn't read this video".into(); return i };
    i.w = w; i.h = h; i.dur = dur; i.fps = fps;
    let (ow, oh) = target(w, h, &o.size);
    i.out_w = ow; i.out_h = oh;
    i.out_name = out_name(video.file_stem().and_then(|s| s.to_str()).unwrap_or("video"), ow, oh);
    let m = look(&o.look).2 as f64;
    let need = ow.min(oh) as f64 / w.min(h) as f64;
    i.passes = if need <= m * 1.001 { 1 } else { 2 };
    if w.min(h) >= MAX_SHORT || w.max(h) >= MAX_LONG { i.why_not = "It's 4K already – steamy4k goes up to 4K".into(); }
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
pub struct Progress { pub done: u64, pub total: u64, pub fps: f64, pub state: String, pub out: String, pub error: String, pub encoder: String }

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

/// The upscaled copy of `video` into `out` (an .mp4). `progress` is called every few frames.
pub fn run(video: &Path, out: &Path, ff: &Path, o: &Opts, mut progress: impl FnMut(&Progress)) -> Result<(), String> {
    let inf = info(video, Some(ff), o);
    if !inf.why_not.is_empty() { return Err(inf.why_not); }
    if !model_here(&o.look) { return Err("the upscale model isn't there yet".into()); }
    let (w, h, fps) = (inf.w as usize, inf.h as usize, if inf.fps > 1.0 { inf.fps } else { 30.0 });
    let (tw, th) = (inf.out_w as usize, inf.out_h as usize);
    let (_, model, scale) = look(&o.look);
    let total = (inf.dur * fps).round().max(1.0) as u64;
    let mut s = crate::watch::gpu_session(&crate::watch::model_path(model))?;
    // the size the frames reach the encoder at (after the model and the halving) – one test frame tells
    let (_, fw, fh) = up_frame(&mut s, &vec![0u8; w * h * 3], w, h, scale as usize, inf.passes, tw, th)?;
    let (enc, eargs) = pick_encoder(ff, o.quality);
    let mut p = Progress { total, state: "running".into(), encoder: enc.into(), ..Default::default() };
    progress(&p);
    let mut rd = Command::new(ff);
    rd.args(["-v", "error", "-i"]).arg(video).args(["-an", "-vf", &format!("fps={fps}"), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout(Stdio::piped()).stderr(Stdio::null());
    hide(&mut rd);
    let mut reader = rd.spawn().map_err(|e| format!("FFmpeg didn't start: {e}"))?;
    let tmp = out.with_extension("part.mp4");
    let mut wr = Command::new(ff);
    wr.args(["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", &format!("{fw}x{fh}"), "-r", &format!("{fps}"), "-i", "-", "-i"]).arg(video)
      .args(["-map", "0:v:0", "-map", "1:a:0?"]);
    if (fw, fh) != (tw, th) { wr.args(["-vf", &format!("scale={tw}:{th}:flags=lanczos")]); }
    wr.args(["-c:v", enc]).args(&eargs).args(["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest"])
      .arg(&tmp).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped());
    hide(&mut wr);
    let mut writer = wr.spawn().map_err(|e| format!("FFmpeg didn't start: {e}"))?;
    let mut so = reader.stdout.take().ok_or("no frames")?;
    let mut si = writer.stdin.take().ok_or("no encoder")?;
    let t0 = std::time::Instant::now();
    let mut buf = vec![0u8; w * h * 3];
    let mut failed: Option<String> = None;
    while so.read_exact(&mut buf).is_ok() {
        if CANCEL.load(Relaxed) { failed = Some("stopped".into()); break; }
        match up_frame(&mut s, &buf, w, h, scale as usize, inf.passes, tw, th) {
            Ok((big, _, _)) => if si.write_all(&big).is_err() { failed = Some("the encoder stopped".into()); break; },
            Err(e) => { failed = Some(format!("the model couldn't run: {e}")); break; }
        }
        p.done += 1;
        if p.done % 5 == 0 { p.fps = p.done as f64 / t0.elapsed().as_secs_f64().max(1e-3); progress(&p); }
    }
    drop(si);
    let _ = reader.kill(); let _ = reader.wait();
    let mut err = String::new();
    if let Some(mut e) = writer.stderr.take() { let _ = e.read_to_string(&mut err); }
    let ok = writer.wait().map(|s| s.success()).unwrap_or(false);
    if let Some(f) = failed { let _ = std::fs::remove_file(&tmp); return Err(f); }
    if !ok { let _ = std::fs::remove_file(&tmp); return Err(format!("the encoder failed: {}", err.lines().last().unwrap_or(""))); }
    std::fs::rename(&tmp, out).map_err(|e| e.to_string())?;
    p.state = "done".into(); p.out = out.to_string_lossy().into_owned(); progress(&p);
    Ok(())
}

/// the before/after: one frame at `t` s, upscaled as asked → a PNG in steamytoy's folder (its path)
pub fn preview(video: &Path, t: f64, ff: &Path, o: &Opts) -> Result<String, String> {
    let inf = info(video, Some(ff), o);
    if inf.w == 0 { return Err(if inf.why_not.is_empty() { "the video couldn't be read".into() } else { inf.why_not }); }
    if !model_here(&o.look) { return Err("the model isn't there yet".into()); }
    let (w, h) = (inf.w as usize, inf.h as usize);
    let mut c = Command::new(ff);
    c.args(["-v", "error", "-ss", &format!("{:.3}", t.max(0.0)), "-i"]).arg(video).args(["-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout(Stdio::piped()).stderr(Stdio::null());
    hide(&mut c);
    let raw = c.output().map_err(|e| e.to_string())?.stdout;
    if raw.len() < w * h * 3 { return Err("no frame there".into()); }
    let (_, model, scale) = look(&o.look);
    let mut s = crate::watch::gpu_session(&crate::watch::model_path(model))?;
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
pub fn preview_rgb(raw: &[u8], w: usize, h: usize, o: &Opts) -> Result<String, String> {
    if raw.len() < w * h * 3 || w < 16 || h < 16 { return Err("no frame".into()); }
    if !model_here(&o.look) { return Err("the model isn't there yet".into()); }
    let (tw, th) = target(w as u32, h as u32, &o.size);
    let (_, model, scale) = look(&o.look);
    let passes = if tw.min(th) as f64 / (w.min(h) as f64) <= scale as f64 * 1.001 { 1 } else { 2 };
    let mut s = crate::watch::gpu_session(&crate::watch::model_path(model))?;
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

/// where a new copy goes: a folder you picked – else next to the video (a normal folder), or for an Eagle video or a
/// folder steamytoy can't write to, steamytoy's own "upscaled" folder first (an Eagle video is then added to Eagle)
pub fn target_path(video: &Path, name: &str, dest: &str) -> (PathBuf, bool) {
    if !dest.is_empty() && Path::new(dest).is_dir() { return (Path::new(dest).join(name), false); }
    let parent = video.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let eagle = parent.extension().is_some_and(|e| e == "info") && parent.join("metadata.json").is_file();
    if !eagle {
        let p = parent.join(name);
        let probe = parent.join(".steamytoy-write-test");
        if std::fs::write(&probe, b"").is_ok() { let _ = std::fs::remove_file(&probe); return (p, false); }
    }
    let d = crate::store::data_dir().join("upscaled");
    let _ = std::fs::create_dir_all(&d);
    (d.join(name), eagle)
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
    /// a real video: STEAMY_UPSCALE=<file> [STEAMY_SIZE=x2|1080|1440|2160] [STEAMY_LOOK=natural|sharp|clean] cargo test upscale_real -- --ignored --nocapture
    #[test] #[ignore]
    fn upscale_real() {
        let v = std::path::PathBuf::from(std::env::var("STEAMY_UPSCALE").unwrap());
        let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
        let o = Opts { size: std::env::var("STEAMY_SIZE").unwrap_or("x2".into()), look: std::env::var("STEAMY_LOOK").unwrap_or("natural".into()), ..Default::default() };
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
