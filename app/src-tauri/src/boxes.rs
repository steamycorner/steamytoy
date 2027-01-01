//! 1.5.10 – the AI view's boxes on every frame (user: "can we make it so the AI view boxes get tracked for every frame?").
//! Before, the window sent a small picture four times a second and the boxes jumped after the bodies. Now, once per
//! video: FFmpeg reads every frame, NudeNet 640m finds the parts, and what belongs together becomes one track over time.
//! Short gaps are filled, one-frame mistakes go away and the edges don't shake. The window draws the box of exactly the
//! frame that's on the screen. While it's still looking, the part that's done is there already.
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering::SeqCst};

/// the long side of the picture the model gets
const SIDE: usize = 640;
/// a track needs some sure boxes; weaker ones begin it earlier, and the weakest only carry it on
const START: f32 = 0.35;
const WEAK: f32 = 0.25;
const KEEP: f32 = 0.15;

/// Only the newest run goes on (another video, the AI view off, a script being made)
static RUN: AtomicU64 = AtomicU64::new(0);
pub fn stop() { RUN.fetch_add(1, SeqCst); }

/// one box in one frame: x0, y0, x1, y1 in 0 … 1 of the picture
#[derive(Clone, Debug)]
pub struct Det { pub part: &'static str, pub score: f32, pub top: bool, pub b: [f32; 4] }

/// one body part over time: from frame `from` on, per frame x0, y0, x1, y1 (0 … 10000 of the picture) and the score in %
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct Track { pub part: String, pub from: usize, pub b: Vec<[u16; 5]>, }

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Boxes { pub fps: f64, pub frames: usize, pub done: bool, pub tracks: Vec<Track>,
    /// 2 (1.9.0) = with faces, feet, bellies and covered parts; 1 = only the uncovered parts
    #[serde(default = "first")] pub v: u8 }
fn first() -> u8 { 1 }
const V: u8 = 2;

/// The model's label → the box's name. The uncovered parts are the ones Pro's scripts know (`pro::plain`); the others (1.9.0,
/// Road No100) are only kept here, so nothing changes in a script.
fn part_of(label: &str) -> Option<&'static str> {
    crate::nude::plain(label).or(match label {
        "FACE_FEMALE" | "FACE_MALE" => Some("face"),
        "FEET_EXPOSED" | "FEET_COVERED" => Some("feet"),
        "BELLY_EXPOSED" | "BELLY_COVERED" => Some("belly"),
        "MALE_BREAST_EXPOSED" => Some(crate::nude::CHEST),
        "FEMALE_BREAST_COVERED" => Some("c-breasts"),
        "BUTTOCKS_COVERED" => Some("c-ass"),
        "FEMALE_GENITALIA_COVERED" => Some("c-crotch"),
        _ => None,
    })
}
fn more(part: &str) -> bool { !crate::nude::LABEL_NAMES.contains(&part) }

fn iou(a: &[f32; 4], b: &[f32; 4]) -> f32 {
    let i = (a[2].min(b[2]) - a[0].max(b[0])).max(0.0) * (a[3].min(b[3]) - a[1].max(b[1])).max(0.0);
    let u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
    if u <= 0.0 { 0.0 } else { i / u }
}

/// The model's raw output ([4 + 18, anchors], in pixels of its square) → the parts in this frame
pub(crate) fn dets(out: &[f32], anchors: usize, (ox, oy, w, h): (f32, f32, f32, f32)) -> Vec<Det> {
    let n = crate::nude::LABELS.len();
    if anchors == 0 || out.len() < (4 + n) * anchors { return vec![]; }
    let parts: Vec<(usize, &'static str)> = (0..n).filter_map(|c| part_of(crate::nude::LABELS[c]).map(|p| (c, p))).collect();
    let mut all: Vec<Det> = vec![];
    for a in 0..anchors {
        if parts.iter().all(|&(c, _)| out[(4 + c) * anchors + a] < KEEP) { continue; }
        let most = (0..n).map(|c| out[(4 + c) * anchors + a]).fold(0f32, f32::max);
        let (cx, cy, bw, bh) = (out[a], out[anchors + a], out[2 * anchors + a], out[3 * anchors + a]);
        let b = [((cx - bw / 2.0 - ox) / w).clamp(0.0, 1.0), ((cy - bh / 2.0 - oy) / h).clamp(0.0, 1.0),
                 ((cx + bw / 2.0 - ox) / w).clamp(0.0, 1.0), ((cy + bh / 2.0 - oy) / h).clamp(0.0, 1.0)];
        if b[2] - b[0] < 0.002 || b[3] - b[1] < 0.002 { continue; }
        for &(c, part) in &parts {
            let score = out[(4 + c) * anchors + a];
            if score >= KEEP { all.push(Det { part, score, top: score >= most, b }); }
        }
    }
    // one box per thing
    all.sort_by(|a, b| b.score.total_cmp(&a.score));
    let mut keep: Vec<Det> = vec![];
    for d in all { if !keep.iter().any(|k| k.part == d.part && iou(&k.b, &d.b) > 0.45) { keep.push(d); } }
    // (each kind has its own room: many faces don't push a part out)
    let (mut a, mut b): (Vec<Det>, Vec<Det>) = keep.into_iter().partition(|d| !more(d.part));
    a.truncate(24); b.truncate(24); a.append(&mut b);
    let keep = a;
    keep
}

/// how well a box goes on from the one before (0 = not the same thing)
fn fits(a: &[f32; 4], b: &[f32; 4]) -> f32 {
    let o = iou(a, b);
    if o > 0.1 { return 0.3 + o; }
    // a quick move: no overlap left, but close by and about as big
    let (aw, ah, bw, bh) = (a[2] - a[0], a[3] - a[1], b[2] - b[0], b[3] - b[1]);
    let (dx, dy) = ((a[0] + a[2] - b[0] - b[2]) / 2.0, (a[1] + a[3] - b[1] - b[3]) / 2.0);
    let d = ((dx / aw.max(bw)).powi(2) + (dy / ah.max(bh)).powi(2)).sqrt();
    let size = (aw * ah / (bw * bh)).min(bw * bh / (aw * ah));
    if d < 1.1 && size > 0.4 { 0.3 * (1.0 - d / 1.1) + 0.01 } else { 0.0 }
}

/// a smooth curve, looking as far back as ahead – so it never lags behind
fn smooth(v: &[f32], sigma: f32) -> Vec<f32> {
    let r = (sigma * 3.0).ceil() as isize;
    (0..v.len() as isize).map(|i| {
        // near the ends the window gets smaller on both sides, or the first and last boxes would be pulled inwards
        let r = r.min(i).min(v.len() as isize - 1 - i);
        let (mut s, mut w) = (0f32, 0f32);
        for k in -r..=r { let g = (-((k * k) as f32) / (2.0 * sigma * sigma)).exp(); s += g * v[(i + k) as usize]; w += g; }
        s / w
    }).collect()
}

/// Every frame's boxes → tracks. `cuts` = the frames where a new clip starts (nothing goes on over a cut).
pub fn link(frames: &[Vec<Det>], cuts: &[usize], fps: f64) -> Vec<Track> {
    struct Open { part: &'static str, pts: Vec<(usize, f32, [f32; 4])> }
    let gap = ((fps * 0.6).round() as usize).max(2);
    let (mut open, mut closed): (Vec<Open>, Vec<Open>) = (vec![], vec![]);
    for (f, ds) in frames.iter().enumerate() {
        if cuts.contains(&f) { closed.append(&mut open); }
        let (go, old): (Vec<Open>, Vec<Open>) = open.into_iter().partition(|t| f - t.pts[t.pts.len() - 1].0 <= gap);
        open = go; closed.extend(old);
        let mut pairs: Vec<(f32, usize, usize)> = vec![];
        for (i, t) in open.iter().enumerate() { for (j, d) in ds.iter().enumerate() {
            if t.part != d.part { continue; }
            let q = fits(&t.pts[t.pts.len() - 1].2, &d.b);
            if q > 0.0 { pairs.push((q + 0.3 * d.score, i, j)); }
        } }
        pairs.sort_by(|a, b| b.0.total_cmp(&a.0));
        let (mut ti, mut dj) = (vec![false; open.len()], vec![false; ds.len()]);
        for (_, i, j) in pairs { if !ti[i] && !dj[j] { ti[i] = true; dj[j] = true; open[i].pts.push((f, ds[j].score, ds[j].b)); } }
        for (j, d) in ds.iter().enumerate() {
            // (not on top of a track of the same part that just went on)
            if !dj[j] && d.top && d.score >= WEAK && !open.iter().any(|t| t.part == d.part && t.pts[t.pts.len() - 1].0 == f && iou(&t.pts[t.pts.len() - 1].2, &d.b) > 0.3) {
                open.push(Open { part: d.part, pts: vec![(f, d.score, d.b)] });
            }
        }
    }
    closed.append(&mut open);
    let least = ((fps * 0.12).round() as usize).clamp(2, 4).min(frames.len().max(1));
    let mut out: Vec<Track> = closed.into_iter().filter_map(|t| {
        // a one-frame mistake, or something it was never sure of
        let sure = t.pts.iter().filter(|p| p.1 >= START).count();
        if sure < least || t.pts.iter().map(|p| p.1).fold(0f32, f32::max) < 0.45 { return None; }
        // weak boxes at the end aren't the thing any more
        let last = t.pts.iter().rposition(|p| p.1 >= WEAK)?;
        let pts = &t.pts[..=last];
        let (from, to) = (pts[0].0, pts[pts.len() - 1].0);
        let mut c: [Vec<f32>; 5] = Default::default();   // middle x, y, width, height, score – every frame
        let mut k = 0;
        for f in from..=to {
            while k + 1 < pts.len() && pts[k + 1].0 <= f { k += 1; }
            let (a, b) = (&pts[k], pts.get(k + 1).unwrap_or(&pts[k]));
            let u = if b.0 > a.0 { (f - a.0) as f32 / (b.0 - a.0) as f32 } else { 0.0 };
            let at = |i: usize| a.2[i] + (b.2[i] - a.2[i]) * u;
            let (x0, y0, x1, y1) = (at(0), at(1), at(2), at(3));
            for (v, x) in c.iter_mut().zip([(x0 + x1) / 2.0, (y0 + y1) / 2.0, x1 - x0, y1 - y0, a.1 + (b.1 - a.1) * u]) { v.push(x); }
        }
        let k = (fps / 30.0) as f32;
        let (x, y, w, h, s) = (smooth(&c[0], 0.8 * k), smooth(&c[1], 0.8 * k), smooth(&c[2], 2.5 * k), smooth(&c[3], 2.5 * k), smooth(&c[4], 4.0 * k));
        let q = |v: f32| (v.clamp(0.0, 1.0) * 10000.0).round() as u16;
        Some(Track { part: t.part.into(), from, b: (0..x.len()).map(|i| [q(x[i] - w[i] / 2.0), q(y[i] - h[i] / 2.0), q(x[i] + w[i] / 2.0), q(y[i] + h[i] / 2.0), (s[i] * 100.0).round() as u16]).collect() })
    }).collect();
    out.sort_by(|a, b| a.from.cmp(&b.from).then(a.part.cmp(&b.part)));
    out
}

/// Look at the whole video. `part` gets what's there so far (after about 1 s, then less and less often).
pub fn find(video: &str, ff: &Path, mine: u64, kept: &Path, all: bool, mut part: impl FnMut(Boxes)) -> Result<Boxes, String> {
    let gone = || RUN.load(SeqCst) != mine;
    let (vw, vh, _dur, vfps) = crate::gpu::probe(ff, video).ok_or("ffmpeg couldn't read this video")?;
    let fps = vfps.clamp(5.0, 30.0);
    // one heavy job on the graphics card at a time: a script that's being made comes first
    let _gpu = crate::gpu::gpu_lock();
    if gone() { return Err("stopped".into()); }
    if let Some(b) = read(kept, all) { return Ok(b); }   // (1.8.0) a script was made meanwhile: it found them
    let k = SIDE as f64 / vw.max(vh) as f64;
    let (w, h) = (((vw as f64 * k).round() as usize).clamp(2, SIDE), ((vh as f64 * k).round() as usize).clamp(2, SIDE));
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-i", video, "-an", "-vf", &format!("fps={fps},scale={w}:{h}:flags=bilinear,format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut so = child.stdout.take().ok_or("no frames from ffmpeg")?;
    let (tx, rx) = std::sync::mpsc::sync_channel::<(Vec<f32>, Option<usize>)>(6);
    let (mut frames, mut cuts): (Vec<Vec<Det>>, Vec<usize>) = (vec![], vec![]);
    let place = (((SIDE - w) / 2) as f32, ((SIDE - h) / 2) as f32, w as f32, h as f32);
    let r = std::thread::scope(|sc| -> Result<(), String> {
        let rx = rx;   // dropped when this ends early, or the reader would wait forever for room (and the card stay locked)
        // reading and getting the frame ready, while the card works on the one before
        sc.spawn(move || {
            let (mut buf, mut cw, mut i) = (vec![0u8; w * h * 3], crate::gpu::CutWatch::new(fps), 0usize);
            while so.read_exact(&mut buf).is_ok() {
                let cut = cw.push(i, &buf, w, h);
                let (data, _, _, _) = crate::gpu::to_planar(&buf, w, (0, 0, w, h), SIDE, false, false, true);
                if tx.send((data, cut)).is_err() { break; }
                i += 1;
            }
        });
        let t0 = std::time::Instant::now(); let mut next = 0.8;
        while let Ok((data, cut)) = rx.recv() {
            if gone() { return Err("stopped".into()); }
            if let Some(c) = cut { cuts.push(c); }
            frames.push(crate::gpu::nude_raw(data, |out, anchors| dets(out, anchors, place))?);
            if frames.len() % 600 == 0 { crate::gpu::cool_down(); }
            let t = t0.elapsed().as_secs_f64();
            if t >= next {
                next = t * 1.4 + 0.8;
                // (the last moments can still change with what comes next)
                let safe = frames.len().saturating_sub((fps * 0.7) as usize);
                if safe > 0 { part(Boxes { fps, frames: safe, done: false, tracks: link(&frames, &cuts, fps), v: V }); }
            }
        }
        Ok(())
    });
    let _ = child.kill(); let _ = child.wait();
    r?;
    if frames.is_empty() { return Err("ffmpeg gave no frames".into()); }
    Ok(Boxes { fps, frames: frames.len(), done: true, tracks: link(&frames, &cuts, fps), v: V })
}

/// Find them, or take the kept result (one per video, beside the AI's look in "watch"). `all` = faces, feet, bellies and covered
/// parts too: boxes from before 1.9.0 don't have them, so the video is looked at once more.
pub fn find_kept(data: &Path, key: &str, video: &str, ff: &Path, all: bool, part: impl FnMut(Boxes)) -> Result<Boxes, String> {
    let mine = RUN.fetch_add(1, SeqCst) + 1;
    let kept = file(data, key);
    crate::gpu::fresh(data, key, video);   // (bug hunt B20)
    if !crate::keeper::notes_deleted(data, key) { if let Some(b) = read(&kept, all) { return Ok(b); } }
    let t = std::time::Instant::now();
    let b = find(video, ff, mine, &kept, all, part)?;
    log::info!("[boxes] {} frames, {} tracks in {:.1} s", b.frames, b.tracks.len(), t.elapsed().as_secs_f64());
    if !crate::keeper::notes_deleted(data, key) { write(&kept, &b); }
    Ok(b)
}

fn file(data: &Path, key: &str) -> std::path::PathBuf {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    data.join("watch").join(format!("{:016x}-b1.json", hs.finish()))
}
fn read(f: &Path, all: bool) -> Option<Boxes> { std::fs::read_to_string(f).ok().and_then(|s| serde_json::from_str::<Boxes>(&s).ok()).filter(|b| !all || b.v >= V) }
fn write(f: &Path, b: &Boxes) {
    if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
    let _ = std::fs::write(f, serde_json::to_string(b).unwrap_or_default());
}

#[cfg(test)]
mod tests {
    use super::*;
    fn d(part: &'static str, score: f32, x: f32, y: f32) -> Det { Det { part, score, top: true, b: [x, y, x + 0.2, y + 0.1] } }

    #[test]
    fn one_thing_is_one_track_with_a_box_on_every_frame() {
        // it moves right; three frames in between weren't seen, two only weakly
        let fr: Vec<Vec<Det>> = (0..40).map(|f| match f { 10..=12 => vec![], 20 | 21 => vec![d("ass", 0.2, 0.1 + f as f32 * 0.01, 0.3)], _ => vec![d("ass", 0.8, 0.1 + f as f32 * 0.01, 0.3)] }).collect();
        let t = link(&fr, &[], 30.0);
        assert_eq!(t.len(), 1);
        assert_eq!((t[0].from, t[0].b.len()), (0, 40));
        for (f, b) in t[0].b.iter().enumerate() {
            let want = 1000.0 + f as f32 * 100.0;
            assert!((b[0] as f32 - want).abs() < 25.0, "frame {f}: {} instead of {want}", b[0]);
            assert!((b[2] as f32 - b[0] as f32 - 2000.0).abs() < 5.0);
        }
    }

    #[test]
    fn mistakes_go_and_cuts_end_a_track() {
        let mut fr: Vec<Vec<Det>> = (0..30).map(|_| vec![d("breasts", 0.7, 0.4, 0.4)]).collect();
        fr[8].push(d("penis", 0.9, 0.1, 0.8));                                       // one frame only
        for f in fr.iter_mut() { f.push(d("anus", 0.3, 0.7, 0.1)); }                 // never sure
        let t = link(&fr, &[15], 30.0);
        assert_eq!(t.iter().map(|x| (x.part.as_str(), x.from, x.b.len())).collect::<Vec<_>>(), vec![("breasts", 0, 15), ("breasts", 15, 15)]);
    }

    #[test]
    fn two_of_the_same_stay_two_and_quick_moves_are_followed() {
        // two breasts, swinging fast (more than their own height per frame would be lost, half of it isn't)
        let fr: Vec<Vec<Det>> = (0..60).map(|f| { let y = 0.4 + 0.08 * (f as f32 * 0.8).sin(); vec![d("breasts", 0.8, 0.2, y), d("breasts", 0.7, 0.55, y)] }).collect();
        let t = link(&fr, &[], 30.0);
        assert_eq!(t.len(), 2);
        assert!(t.iter().all(|x| x.b.len() == 60));
        // the smoothing doesn't eat the move: at least 80 % of it is left
        let (lo, hi) = (t[0].b.iter().map(|b| b[1]).min().unwrap(), t[0].b.iter().map(|b| b[1]).max().unwrap());
        assert!(hi - lo > 1250, "{lo} … {hi}");
    }

    #[test]
    fn faces_and_covered_parts_are_kept_and_dont_push_others_out() {
        // 30 faces in a row and one weaker breast: the raw output of the model, one column per box
        let (n, at) = (31usize, |label: &str| crate::nude::LABELS.iter().position(|l| *l == label).unwrap());
        let mut o = vec![0f32; (4 + crate::nude::LABELS.len()) * n];
        for a in 0..n {
            o[a] = 10.0 + 20.0 * a as f32; o[n + a] = 300.0; o[2 * n + a] = 18.0; o[3 * n + a] = 18.0;
            o[(4 + at(if a < 30 { "FACE_FEMALE" } else { "FEMALE_BREAST_EXPOSED" })) * n + a] = if a < 30 { 0.9 } else { 0.4 };
        }
        let d = dets(&o, n, (0.0, 0.0, 640.0, 640.0));
        assert_eq!((d.iter().filter(|x| x.part == "face").count(), d.iter().filter(|x| x.part == "breasts").count()), (24, 1));
        // the scripts don't know them
        assert!(crate::nude::best_parts(&o, n).1.iter().all(|x| x.0 == "breasts"));
        // boxes from before don't count when all of them are wanted
        let f = std::env::temp_dir().join(format!("steamytoy-b-{}.json", std::process::id()));
        std::fs::write(&f, r#"{"fps":30.0,"frames":3,"done":true,"tracks":[]}"#).unwrap();
        assert!(read(&f, false).is_some() && read(&f, true).is_none());
        let _ = std::fs::remove_file(&f);
    }

    /// dev check, with a real video: STEAMY_SOUND=<video> cargo test --lib boxes_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn boxes_real() {
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        let ff = crate::ffmpeg::find(&crate::store::data_dir()).expect("ffmpeg");
        let t = std::time::Instant::now(); let mine = RUN.fetch_add(1, SeqCst) + 1;
        let b = find(&v, &ff, mine, Path::new(""), true, |p| println!("  so far {} frames, {} tracks ({:.1} s)", p.frames, p.tracks.len(), t.elapsed().as_secs_f64())).expect("finds");
        println!("{} frames at {:.2} fps in {:.1} s, {} kB", b.frames, b.fps, t.elapsed().as_secs_f64(), serde_json::to_string(&b).unwrap().len() / 1000);
        for x in &b.tracks { println!("  {:8} {:6.2} – {:6.2} s  ({} frames, ø {} %)", x.part, x.from as f64 / b.fps, (x.from + x.b.len()) as f64 / b.fps, x.b.len(), x.b.iter().map(|q| q[4] as usize).sum::<usize>() / x.b.len()); }
    }
}
