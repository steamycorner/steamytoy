//! The small part finder: a little AI model that runs only on this PC and sees which body parts a picture shows – NudeNet v3.4
//! "320n" (a YOLOv8n detector, 320×320, ONNX), run with the ONNX Runtime. Nothing leaves the PC.
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use std::sync::OnceLock;

pub(crate) static SESSION: crate::keep::Keep = crate::keep::Keep::new("the small part finder");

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
/// a man's bare chest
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

/// how sure the model is of each uncovered part, however little that is, and where that is in its picture (the middle, px)
pub fn bare(out: &[f32], anchors: usize) -> Vec<(f32, f32, f32)> {
    if anchors == 0 || out.len() < (4 + LABELS.len()) * anchors { return vec![]; }
    LABELS.iter().enumerate().filter(|(_, l)| plain(l).is_some()).map(|(c, _)| {
        let (a, s) = out[(4 + c) * anchors..(5 + c) * anchors].iter().enumerate().fold((0usize, 0f32), |m, (a, &s)| if s > m.1 { (a, s) } else { m });
        (s, out[a], out[anchors + a])
    }).collect()
}

/// one more of the small part finder: Beat's eyes let several look at once (seen.rs)
pub fn small() -> Result<Session, String> {
        let env = env()?;
        let b = Session::builder(env).map_err(|e| e.to_string())?;
        let b = b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|e| e.to_string())?;
        let mut b = b.with_intra_threads(2).map_err(|e| e.to_string())?;
        for (n, v) in [("batch", 1), ("height", SIZE as i64), ("width", SIZE as i64)] { b = b.with_dimension_override(n, v).map_err(|e| e.to_string())?; }   // (always this size: a little faster)
        // (0.30.0: from the models folder – it was built into the exe; NudeNet's weights have their own license)
        b.commit_from_file(crate::gpu::model_path("nudenet-320n.onnx")).map_err(|e| format!("the AI model couldn't start: {e}"))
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

/// (1.106.0, TODO 124) everything the small model knows, the covered parts and the faces too: (label, how sure, middle x, middle y, width, height),
/// the last four 0 … 1 of the square. One box per thing.
/// (1.107.0: the big one too: the picture's size says which)
pub fn detect_all(s: &mut Session, rgb: &[u8]) -> Result<Vec<(usize, f32, [f32; 4])>, String> {
    let z = ((rgb.len() / 3) as f64).sqrt() as usize;
    if z == 0 || z % 32 != 0 || rgb.len() != z * z * 3 { return Err("a frame must be a square RGB picture".into()); }
    let mut data = vec![0f32; 3 * z * z];
    for i in 0..z * z { for c in 0..3 { data[c * z * z + i] = rgb[i * 3 + c] as f32 / 255.0; } }
    let input = Tensor::from_array(([1usize, 3, z, z], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let outputs = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
    let (shape, out) = outputs[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let n = *shape.last().unwrap_or(&0) as usize;
    if n == 0 || out.len() < (4 + LABELS.len()) * n { return Err("unexpected model output".into()); }
    let mut found: Vec<(usize, f32, [f32; 4])> = vec![];
    for a in 0..n {
        let (c, sc) = (0..LABELS.len()).map(|k| (k, out[(4 + k) * n + a])).fold((0, 0f32), |m, x| if x.1 > m.1 { x } else { m });
        if sc >= 0.3 { found.push((c, sc, [0, 1, 2, 3].map(|k| out[k * n + a] / z as f32))); }
    }
    found.sort_by(|a, b| b.1.total_cmp(&a.1));
    let over = |a: &[f32; 4], b: &[f32; 4]| {
        let side = |x: f32, w: f32, y: f32, v: f32| ((x + w / 2.0).min(y + v / 2.0) - (x - w / 2.0).max(y - v / 2.0)).max(0.0);
        let i = side(a[0], a[2], b[0], b[2]) * side(a[1], a[3], b[1], b[3]); i / (a[2] * a[3] + b[2] * b[3] - i).max(1e-6)
    };
    let mut kept: Vec<(usize, f32, [f32; 4])> = vec![];
    for f in found { if kept.iter().all(|k| k.0 != f.0 || over(&k.2, &f.2) < 0.45) { kept.push(f); } }
    Ok(kept)
}

/// One frame (320×320 RGB, row by row) → its nudity (0 … 1) and the body parts it found, with where they are.
pub fn detect(rgb: &[u8]) -> Result<(f32, Vec<Found>), String> { SESSION.with(small, |s| detect_with(s, rgb))? }
pub fn detect_with(s: &mut Session, rgb: &[u8]) -> Result<(f32, Vec<Found>), String> {
    if rgb.len() != SIZE * SIZE * 3 { return Err("a frame must be 320×320 RGB".into()); }
    // RGB 0 … 255 → planar float 0 … 1, the layout the model wants: [1, 3, 320, 320]
    let mut data = vec![0f32; 3 * SIZE * SIZE];
    for i in 0..SIZE * SIZE {
        for c in 0..3 { data[c * SIZE * SIZE + i] = rgb[i * 3 + c] as f32 / 255.0; }
    }
    let input = Tensor::from_array(([1usize, 3, SIZE, SIZE], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    let outputs = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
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

#[cfg(test)]
mod tests {
    #[test]
    fn the_model_starts_and_a_grey_frame_is_not_nude() {
        // (1.3.8: the model is only there after the download, or with STEAMYTOY_DEV=1 – else nothing to test)
        if !crate::gpu::model_path("nudenet-320n.onnx").is_file() { return; }
        let grey = vec![128u8; 320 * 320 * 3];
        let (n, found) = super::detect(&grey).expect("the model runs");
        assert!(n < 0.3, "a plain grey frame shows no nudity: {n}");
        assert!(found.is_empty(), "nothing found in grey: {found:?}");
    }
}
