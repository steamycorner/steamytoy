//! steamygen Pro (the optional local AI): a small AI model that runs only on this PC and sees nudity in
//! frames of the video – NudeNet v3.4 "320n" (a YOLOv8n detector, 320×320, ONNX), run with the ONNX Runtime.
//! The window sends one frame per second of video (already letterboxed to 320×320 RGB); this returns how much nudity
//! each frame shows (0 … 1). Nothing leaves the PC. The model is built into the exe (one portable file).

use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use parking_lot::Mutex;
use std::sync::OnceLock;

static SESSION: OnceLock<Result<Mutex<Session>, String>> = OnceLock::new();

const SIZE: usize = 320;
/// NudeNet v3's 18 labels, in the model's order
pub const LABELS: [&str; 18] = [
    "FEMALE_GENITALIA_COVERED", "FACE_FEMALE", "BUTTOCKS_EXPOSED", "FEMALE_BREAST_EXPOSED", "FEMALE_GENITALIA_EXPOSED",
    "MALE_BREAST_EXPOSED", "ANUS_EXPOSED", "FEET_EXPOSED", "BELLY_COVERED", "FEET_COVERED", "ARMPITS_COVERED",
    "ARMPITS_EXPOSED", "FACE_MALE", "BELLY_EXPOSED", "MALE_GENITALIA_EXPOSED", "ANUS_COVERED", "FEMALE_BREAST_COVERED",
    "BUTTOCKS_COVERED",
];
/// how much each exposed label counts for "nudity" (the explicit ones fully)
fn weight(label: usize) -> f32 {
    match LABELS[label] {
        "FEMALE_GENITALIA_EXPOSED" | "MALE_GENITALIA_EXPOSED" | "ANUS_EXPOSED" => 1.0,
        "FEMALE_BREAST_EXPOSED" => 0.85,
        "BUTTOCKS_EXPOSED" => 0.7,
        "BELLY_EXPOSED" | "MALE_BREAST_EXPOSED" => 0.25,
        _ => 0.0,
    }
}

static ENV: OnceLock<Result<ort::environment::Environment, String>> = OnceLock::new();

/// the ONNX Runtime, once for all models
pub fn env() -> Result<&'static ort::environment::Environment, String> {
    ENV.get_or_init(|| ort::init().with_name("steamytoy-pro").build().map_err(|e| e.to_string()))
        .as_ref().map_err(|e| format!("the AI model couldn't start: {e}"))
}

/// the plain names the window shows (the uncovered parts)
pub const LABEL_NAMES: [&str; 5] = ["vagina", "penis", "ass", "anus", "breasts"];
/// (1.16.0) a man's bare chest: kept in the looks, only counts when it was chosen (taste.rs)
pub const CHEST: &str = "chest";

/// NudeNet's raw output ([4 + 18, anchors]) → its nudity (0 … 1) and the best score of each uncovered part (≥ 0.3)
pub fn best_parts(out: &[f32], anchors: usize) -> (f32, Vec<(&'static str, f32)>) {
    if anchors == 0 || out.len() < (4 + LABELS.len()) * anchors { return (0.0, vec![]); }
    let mut best = 0f32;
    let mut parts: Vec<(&'static str, f32)> = vec![];
    for (c, label) in LABELS.iter().enumerate() {
        let sc = out[(4 + c) * anchors..(5 + c) * anchors].iter().cloned().fold(0f32, f32::max);
        best = best.max(weight(c) * sc);
        if let Some(p) = plain(label).or((*label == "MALE_BREAST_EXPOSED").then_some(CHEST)) { if sc >= 0.3 { parts.push((p, sc)); } }
    }
    (best.clamp(0.0, 1.0), parts)
}

fn session() -> Result<&'static Mutex<Session>, String> {
    SESSION.get_or_init(|| {
        let env = env()?;
        let b = Session::builder(env).map_err(|e| e.to_string())?;
        let b = b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|e| e.to_string())?;
        let mut b = b.with_intra_threads(2).map_err(|e| e.to_string())?;
        // (0.30.0: from the models folder – it was built into the exe; NudeNet's weights have their own license)
        b.commit_from_file(crate::watch::model_path("nudenet-320n.onnx")).map(Mutex::new).map_err(|e| format!("the AI model couldn't start: {e}"))
    }).as_ref().map_err(|e| e.clone())
}

/// A body part the model found: its plain name, how sure it is (0 … 1) and where (x0, y0, x1, y1 in 0 … 1 of the
/// 320×320 square the window sent).
#[derive(Clone, Debug, serde::Serialize)]
pub struct Found { pub part: &'static str, pub score: f32, pub x0: f32, pub y0: f32, pub x1: f32, pub y1: f32 }

/// The model's label → the word the window shows (only the uncovered body parts; the rest isn't shown)
pub fn plain(label: &str) -> Option<&'static str> {
    Some(match label {
        "FEMALE_GENITALIA_EXPOSED" => "vagina",
        "MALE_GENITALIA_EXPOSED" => "penis",
        "BUTTOCKS_EXPOSED" => "ass",
        "ANUS_EXPOSED" => "anus",
        "FEMALE_BREAST_EXPOSED" => "breasts",
        _ => return None,
    })
}

fn iou(a: &Found, b: &Found) -> f32 {
    let (x0, y0, x1, y1) = (a.x0.max(b.x0), a.y0.max(b.y0), a.x1.min(b.x1), a.y1.min(b.y1));
    let inter = (x1 - x0).max(0.0) * (y1 - y0).max(0.0);
    let ua = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter;
    if ua <= 0.0 { 0.0 } else { inter / ua }
}

/// One frame (320×320 RGB, row by row) → its nudity (0 … 1) and the body parts it found, with where they are.
pub fn detect(rgb: &[u8]) -> Result<(f32, Vec<Found>), String> {
    if rgb.len() != SIZE * SIZE * 3 { return Err("a frame must be 320×320 RGB".into()); }
    // RGB 0 … 255 → planar float 0 … 1, the layout the model wants: [1, 3, 320, 320]
    let mut data = vec![0f32; 3 * SIZE * SIZE];
    for i in 0..SIZE * SIZE {
        for c in 0..3 { data[c * SIZE * SIZE + i] = rgb[i * 3 + c] as f32 / 255.0; }
    }
    let input = Tensor::from_array(([1usize, 3, SIZE, SIZE], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = session()?.lock();
    let t = std::time::Instant::now();
    let outputs = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
    crate::watch::spent("small NudeNet (processor)", t);
    let (shape, out) = outputs[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    // [1, 4 + 18, anchors]: per class the best score over every anchor
    let anchors = *shape.last().unwrap_or(&0) as usize;
    if anchors == 0 || out.len() < (4 + LABELS.len()) * anchors { return Err("unexpected model output".into()); }
    let mut best = 0f32;
    let mut found: Vec<Found> = vec![];
    for a in 0..anchors {
        // the anchor's strongest class
        let (mut c, mut sc) = (0usize, 0f32);
        for k in 0..LABELS.len() { let v = out[(4 + k) * anchors + a]; if v > sc { sc = v; c = k; } }
        best = best.max(weight(c) * sc);
        let Some(part) = plain(LABELS[c]) else { continue };
        if sc < 0.3 { continue; }
        let (cx, cy, w, h) = (out[a], out[anchors + a], out[2 * anchors + a], out[3 * anchors + a]);
        let s = SIZE as f32;
        found.push(Found { part, score: sc, x0: ((cx - w / 2.0) / s).clamp(0.0, 1.0), y0: ((cy - h / 2.0) / s).clamp(0.0, 1.0),
                           x1: ((cx + w / 2.0) / s).clamp(0.0, 1.0), y1: ((cy + h / 2.0) / s).clamp(0.0, 1.0) });
    }
    // one box per thing: the most certain one wins over the ones that overlap it (same part)
    found.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut keep: Vec<Found> = vec![];
    for f in found { if !keep.iter().any(|k| k.part == f.part && iou(k, &f) > 0.45) { keep.push(f); } }
    keep.truncate(12);
    Ok((best.clamp(0.0, 1.0), keep))
}

/// dev check only: the AI on a video at 4 looks a second (whole frame letterboxed, as the window does it) → per second
/// the parts seen in 2 of 4 looks (or once at ≥ 0.65) – the same rule as the window.
pub fn tests_ai4(video: &str) -> Vec<String> {
    let ff = crate::watch::model_path("ffmpeg/ffmpeg.exe");
    let out = std::process::Command::new(&ff).args(["-v", "error", "-i", video, "-vf",
        "fps=4,scale=320:320:force_original_aspect_ratio=decrease,pad=320:320:(ow-iw)/2:(oh-ih)/2:color=0x727272,format=rgb24", "-f", "rawvideo", "-"])
        .output().map(|o| o.stdout).unwrap_or_default();
    let fsz = SIZE * SIZE * 3;
    let looks: Vec<Vec<(&'static str, f32)>> = out.chunks_exact(fsz).map(|f| detect(f).map(|(_, v)| v.into_iter().map(|x| (x.part, x.score)).collect()).unwrap_or_default()).collect();
    looks.chunks(4).map(|qs| {
        let mut parts: Vec<&str> = vec![];
        for pt in ["anus", "ass", "breasts", "penis", "vagina"] {
            let cnt = qs.iter().filter(|q| q.iter().any(|x| x.0 == pt && x.1 >= 0.4)).count();
            let best = qs.iter().flat_map(|q| q.iter().filter(|x| x.0 == pt).map(|x| x.1)).fold(0.0f32, f32::max);
            if cnt >= 2 || best >= 0.65 { parts.push(pt); }
        }
        parts.join("+")
    }).collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_model_starts_and_a_grey_frame_is_not_nude() {
        // (1.3.8: the model is only there after Pro's download, or with STEAMYTOY_DEV=1 – else nothing to test)
        if !crate::watch::model_path("nudenet-320n.onnx").is_file() { return; }
        let grey = vec![128u8; 320 * 320 * 3];
        let (n, found) = super::detect(&grey).expect("the model runs");
        assert!(n < 0.3, "a plain grey frame shows no nudity: {n}");
        assert!(found.is_empty(), "nothing found in grey: {found:?}");
    }

    /// dev check: how much the model sees – the whole frame letterboxed (as now) vs. square crops of it.
    /// STEAMY_SOUND=<video> cargo test --lib ai_crops -- --ignored --nocapture
    #[test]
    #[ignore]
    fn ai_crops() {
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        let ff = crate::watch::model_path("ffmpeg/ffmpeg.exe");
        // 2 frames a second, longest side 640
        let out = std::process::Command::new(&ff).args(["-v", "error", "-i", &v, "-vf", "fps=2,scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)',format=rgb24", "-f", "rawvideo", "-"]).output().unwrap().stdout;
        let probe = std::process::Command::new(&ff).args(["-v", "error", "-i", &v, "-vf", "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'", "-frames:v", "1", "-f", "null", "-"]).output();
        let _ = probe;
        // size: try the usual portrait / landscape sizes
        let (w, h) = [(360usize, 640usize), (640, 360), (480, 640), (640, 480), (640, 640)].into_iter().find(|&(w, h)| out.len() % (w * h * 3) == 0).unwrap();
        let fsz = w * h * 3; let frames = out.len() / fsz;
        println!("{frames} frames {w}x{h}");
        let crop = |f: &[u8], x0: usize, y0: usize, cw: usize, ch: usize| -> Vec<u8> {
            // a cw×ch region → 320×320 (nearest), letterboxed grey if not square
            let s = 320.0 / cw.max(ch) as f64; let (ow, oh) = ((cw as f64 * s) as usize, (ch as f64 * s) as usize);
            let (ox, oy) = ((320 - ow) / 2, (320 - oh) / 2);
            let mut o = vec![114u8; 320 * 320 * 3];
            for y in 0..oh { for x in 0..ow {
                let sx = x0 + ((x as f64 / s) as usize).min(cw - 1); let sy = y0 + ((y as f64 / s) as usize).min(ch - 1);
                let si = (sy * w + sx) * 3; let di = ((oy + y) * 320 + ox + x) * 3;
                o[di..di + 3].copy_from_slice(&f[si..si + 3]);
            } }
            o
        };
        let tag = |found: &[super::Found]| -> String { let mut p: Vec<&str> = found.iter().filter(|f| f.score >= 0.4).map(|f| f.part).collect(); p.sort(); p.dedup(); p.join("+") };
        let (mut a_cnt, mut b_cnt) = (std::collections::BTreeMap::new(), std::collections::BTreeMap::new());
        for i in 0..frames {
            let f = &out[i * fsz..(i + 1) * fsz];
            let a = tag(&super::detect(&crop(f, 0, 0, w, h)).unwrap().1);
            // square crops along the long side (portrait: top / middle / bottom), each a full-width square
            let side = w.min(h); let n = if w == h { 1 } else { 3 };
            let mut parts: Vec<String> = vec![];
            for k in 0..n {
                let off = if n == 1 { 0 } else { (w.max(h) - side) * k / (n - 1) };
                let (x0, y0) = if h > w { (0, off) } else { (off, 0) };
                let t = tag(&super::detect(&crop(f, x0, y0, side, side)).unwrap().1);
                for q in t.split('+').filter(|q| !q.is_empty()) { parts.push(q.to_string()); }
            }
            parts.sort(); parts.dedup(); let b = parts.join("+");
            for q in a.split('+').filter(|q| !q.is_empty()) { *a_cnt.entry(q.to_string()).or_insert(0) += 1; }
            for q in b.split('+').filter(|q| !q.is_empty()) { *b_cnt.entry(q.to_string()).or_insert(0) += 1; }
            println!("{:5.1}s  whole: {:28}  crops: {}", i as f64 / 2.0, a, b);
        }
        println!("whole frame: {a_cnt:?}\nsquare crops: {b_cnt:?}");
    }
}
