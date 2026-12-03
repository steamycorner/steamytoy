//! 1.15.0 – hands in detail (Road No113, user: "what about detailed hand tracking for female masturbation videos, JOIs or
//! handjobs?" → "build handtracking into steamygen pro"). Google's MediaPipe hands, as ONNX from OpenCV's model zoo: one small
//! model finds palms, the other sets 21 points on each hand. From frame to frame a hand is followed by its own points; every few
//! frames the palms are looked for again. Where it's too fast for the model (blurred), the hand goes along with the picture for
//! half a second and is looked for there. Everything runs on the processor: the graphics card has enough to do, so this
//! costs a script next to no time.
//! What comes out: a box and the fingers' lines for the AI view, and how each hand moves for the script.

use crate::boxes::{Det, Track};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};

pub const PALM: &str = "hands/palm_detection_mediapipe_2023feb.onnx";
pub const POSE: &str = "hands/handpose_estimation_mediapipe_2023feb.onnx";
pub fn available() -> bool { crate::watch::model_path(PALM).is_file() && crate::watch::model_path(POSE).is_file() }

/// the long side of the frames it gets
const SIDE: f64 = 960.0;
/// the palms are looked for on every third frame
const EVERY: usize = 3;
/// a script of a longer video does without (it would take too long); the AI view shows them in any
pub const MAX_S: f64 = 1800.0;
type P2 = [f32; 2];
type Pts = [P2; 21];

struct Img<'a> { d: &'a [u8], w: usize, h: usize }

/// one found palm: how sure, its middle, its size, its wrist and the root of its middle finger
#[derive(Clone, Copy, Debug)]
struct Palm { s: f32, c: P2, size: f32, wrist: P2, mid: P2 }
/// where the second model looks: the middle, the side, the turn
#[derive(Clone, Copy, Debug)]
struct Roi { c: P2, n: f32, a: f32 }

fn dist(a: P2, b: P2) -> f32 { ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2)).sqrt() }
fn mean(p: &[P2]) -> P2 { let n = p.len().max(1) as f32; [p.iter().map(|q| q[0]).sum::<f32>() / n, p.iter().map(|q| q[1]).sum::<f32>() / n] }
fn palm_mid(p: &Pts) -> P2 { mean(&[p[0], p[5], p[9], p[13], p[17]]) }
fn tips_mid(p: &Pts) -> P2 { mean(&[p[8], p[12], p[16]]) }
/// wrist to the root of the middle finger
fn size_of(p: &Pts) -> f32 { dist(p[0], p[9]).max(dist(p[5], p[17])) }
fn bounds(p: &Pts) -> [f32; 4] {
    p.iter().fold([f32::MAX, f32::MAX, f32::MIN, f32::MIN], |b, q| [b[0].min(q[0]), b[1].min(q[1]), b[2].max(q[0]), b[3].max(q[1])])
}
fn extent(p: &Pts) -> f32 { let b = bounds(p); (b[2] - b[0]).max(b[3] - b[1]) }

fn session(rel: &str, threads: usize) -> Result<Session, String> {
    let b = Session::builder(crate::pro::env()?).map_err(|e| e.to_string())?;
    let b = b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|e| e.to_string())?;
    let mut b = b.with_intra_threads(threads).map_err(|e| e.to_string())?;
    b.commit_from_file(crate::watch::model_path(rel)).map_err(|e| e.to_string())
}

/// a part of the picture, made small (each small pixel is the mean of what it covers), in the middle of a 192 × 192 square
fn square(im: &Img, (x0, y0, w, h): (usize, usize, usize, usize)) -> (Vec<f32>, f32, f32, f32) {
    const N: usize = 192;
    let k = N as f32 / w.max(h) as f32;
    let (ow, oh) = (((w as f32 * k).round() as usize).clamp(1, N), ((h as f32 * k).round() as usize).clamp(1, N));
    let (ox, oy) = ((N - ow) / 2, (N - oh) / 2);
    let mut o = vec![0f32; N * N * 3];
    let sub = ((1.0 / k).ceil() as usize).clamp(1, 4);
    let q = 1.0 / (255.0 * (sub * sub) as f32);
    for y in 0..oh { for x in 0..ow {
        let mut s = [0u32; 3];
        for j in 0..sub { for i in 0..sub {
            let sx = x0 + (((x as f32 + (i as f32 + 0.5) / sub as f32) / k) as usize).min(w - 1);
            let sy = y0 + (((y as f32 + (j as f32 + 0.5) / sub as f32) / k) as usize).min(h - 1);
            let p = (sy * im.w + sx) * 3; for c in 0..3 { s[c] += im.d[p + c] as u32; }
        } }
        let p = ((oy + y) * N + ox + x) * 3; for c in 0..3 { o[p + c] = s[c] as f32 * q; }
    } }
    (o, k, ox as f32, oy as f32)
}

/// where the model's 2016 boxes sit (24 × 24 places with 2 each, 12 × 12 with 6)
fn anchor(i: usize) -> P2 {
    let (g, k, j) = if i < 1152 { (24usize, 2usize, i) } else { (12, 6, i - 1152) };
    let c = j / k; [((c % g) as f32 + 0.5) / g as f32, ((c / g) as f32 + 0.5) / g as f32]
}

/// the palms in the whole picture and in overlapping parts of it (a small hand is too small in the whole one)
fn palms(s: &mut Session, im: &Img) -> Result<Vec<Palm>, String> {
    let (w, h) = (im.w, im.h); let (lo, hi) = (w.min(h), w.max(h));
    let side = ((lo as f32 * if hi as f32 > 1.3 * lo as f32 { 0.8 } else { 0.62 }) as usize).max(32).min(lo);
    let at = |l: usize| -> Vec<usize> { if l <= side { vec![0] } else { let n = (l.div_ceil(side)).max(2); (0..n).map(|k| k * (l - side) / (n - 1)).collect() } };
    let mut parts = vec![(0, 0, w, h)];
    for y in at(h) { for x in at(w) { parts.push((x, y, side.min(w), side.min(h))); } }
    let mut all: Vec<Palm> = vec![];
    for r in parts {
        let (d, k, ox, oy) = square(im, r);
        let t = Tensor::from_array(([1usize, 192, 192, 3], d.into_boxed_slice())).map_err(|e| e.to_string())?;
        let out = s.run(ort::inputs![t]).map_err(|e| e.to_string())?;
        let (a, b) = (out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?, out[1].try_extract_tensor::<f32>().map_err(|e| e.to_string())?);
        let (bx, sc) = if a.1.len() > b.1.len() { (a.1, b.1) } else { (b.1, a.1) };
        if bx.len() < 2016 * 18 || sc.len() < 2016 { return Err("hands: odd output".into()); }
        for i in 0..2016 {
            if sc[i] <= 0.0 { continue; }   // (0.5 after the sigmoid)
            let an = anchor(i); let v = &bx[i * 18..i * 18 + 18];
            let f = |x: f32, y: f32| -> P2 { [r.0 as f32 + (x + an[0] * 192.0 - ox) / k, r.1 as f32 + (y + an[1] * 192.0 - oy) / k] };
            all.push(Palm { s: 1.0 / (1.0 + (-sc[i]).exp()), c: f(v[0], v[1]), size: v[2].max(v[3]) / k, wrist: f(v[4], v[5]), mid: f(v[8], v[9]) });
        }
    }
    all.sort_by(|a, b| b.s.total_cmp(&a.s));
    let mut keep: Vec<Palm> = vec![];
    for p in all { if keep.len() < 8 && p.size > 8.0 && keep.iter().all(|q| dist(p.c, q.c) > 0.5 * q.size.max(p.size)) { keep.push(p); } }
    Ok(keep)
}

fn turn(wrist: P2, mid: P2) -> f32 { (mid[1] - wrist[1]).atan2(mid[0] - wrist[0]) + std::f32::consts::FRAC_PI_2 }
fn roi_of_palm(p: &Palm) -> Roi { let a = turn(p.wrist, p.mid); Roi { c: [p.c[0] + a.sin() * 0.5 * p.size, p.c[1] - a.cos() * 0.5 * p.size], n: 2.6 * p.size, a } }
/// from a hand's points to where it's looked for in the next frame (as MediaPipe does it)
fn roi_of_pts(p: &Pts) -> Roi {
    let m = [(p[5][0] + 2.0 * p[9][0] + p[13][0]) / 4.0, (p[5][1] + 2.0 * p[9][1] + p[13][1]) / 4.0];
    let a = turn(p[0], m); let (c, s) = (a.cos(), a.sin());
    let (mut lo, mut hi) = ([f32::MAX; 2], [f32::MIN; 2]);
    for i in [0usize, 1, 2, 3, 5, 6, 9, 10, 13, 14, 17, 18] {
        let q = [c * p[i][0] + s * p[i][1], -s * p[i][0] + c * p[i][1]];
        for k in 0..2 { lo[k] = lo[k].min(q[k]); hi[k] = hi[k].max(q[k]); }
    }
    let n = (hi[0] - lo[0]).max(hi[1] - lo[1]); let q = [(lo[0] + hi[0]) / 2.0, (lo[1] + hi[1]) / 2.0 - 0.1 * n];
    Roi { c: [c * q[0] - s * q[1], s * q[0] + c * q[1]], n: 2.0 * n, a }
}

/// the 21 points of the hand in there, and how sure it is that it's one
fn points(s: &mut Session, im: &Img, r: Roi) -> Result<Option<(f32, Pts, f32)>, String> {
    if !(12.0..4000.0).contains(&r.n) { return Ok(None); }
    const N: usize = 224;
    let (c, sn) = (r.a.cos() * r.n / N as f32, r.a.sin() * r.n / N as f32);
    let half = N as f32 / 2.0; let o = [r.c[0] - half * c + half * sn, r.c[1] - half * sn - half * c];
    let mut d = vec![0f32; N * N * 3];
    for y in 0..N { for x in 0..N {
        let (fx, fy) = (o[0] + x as f32 * c - y as f32 * sn, o[1] + x as f32 * sn + y as f32 * c);
        if fx < 0.0 || fy < 0.0 || fx >= (im.w - 1) as f32 || fy >= (im.h - 1) as f32 { continue; }
        let (x0, y0) = (fx as usize, fy as usize); let (u, v) = (fx - x0 as f32, fy - y0 as f32);
        let (a, b) = ((y0 * im.w + x0) * 3, ((y0 + 1) * im.w + x0) * 3);
        for k in 0..3 {
            let t = im.d[a + k] as f32 * (1.0 - u) + im.d[a + 3 + k] as f32 * u; let e = im.d[b + k] as f32 * (1.0 - u) + im.d[b + 3 + k] as f32 * u;
            d[(y * N + x) * 3 + k] = (t * (1.0 - v) + e * v) / 255.0;
        }
    } }
    let t = Tensor::from_array(([1usize, N, N, 3], d.into_boxed_slice())).map_err(|e| e.to_string())?;
    let out = s.run(ort::inputs![t]).map_err(|e| e.to_string())?;
    let (_, lm) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (_, sc) = out[1].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (_, lr) = out[2].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    if lm.len() < 63 || sc.is_empty() || lr.is_empty() { return Err("hands: odd output".into()); }
    let mut p = [[0f32; 2]; 21];
    for (i, q) in p.iter_mut().enumerate() { let (x, y) = (lm[i * 3], lm[i * 3 + 1]); *q = [o[0] + x * c - y * sn, o[1] + x * sn + y * c]; }
    Ok((sc[0] > 0.5).then_some((sc[0], p, lr[0])))
}

/// Whose is it? A body's wrist at the hand's wrist or palm says hand, an ankle there says foot. Looked for in the whole picture
/// and close up (0 = far from one, 1 = right there).
fn body_at(im: &Img, p: &Pts, whole: &mut Option<Vec<[[f32; 3]; 17]>>) -> P2 {
    let all = whole.get_or_insert_with(|| crate::watch::limbs(im.d, im.w, (0, 0, im.w, im.h)).unwrap_or_default());
    let b = bounds(p); let r = (2.2 * extent(p)).max(48.0); let c = [(b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0];
    let at = |v: f32, m: usize| (v.max(0.0) as usize).min(m);
    let (x0, y0, x1, y1) = (at(c[0] - r, im.w), at(c[1] - r, im.h), at(c[0] + r, im.w), at(c[1] + r, im.h));
    let close = if x1 >= x0 + 8 && y1 >= y0 + 8 { crate::watch::limbs(im.d, im.w, (x0, y0, x1 - x0, y1 - y0)).unwrap_or_default() } else { vec![] };
    let (size, m) = (size_of(p).max(1.0), palm_mid(p));
    let near = |v: &[[[f32; 3]; 17]], ids: [usize; 2]| v.iter().flat_map(|k| ids.map(|i| k[i])).filter(|k| k[2] >= 0.3)
        .map(|k| (1.6 - dist([k[0], k[1]], p[0]).min(dist([k[0], k[1]], m)) / size).clamp(0.0, 1.0)).fold(0.0, f32::max);
    let (wa, wc) = (near(all, [9, 10]), near(&close, [9, 10]));
    [0.5 * wa.max(wc) + 0.25 * (wa + wc), near(all, [15, 16]).max(near(&close, [15, 16]))]
}

/// one hand over time: per frame how sure (0 = it only went along with the picture) and its points
#[derive(Clone, Debug)]
pub struct Hand { pub from: usize, pub s: Vec<f32>, pub p: Vec<Pts>,
    /// (1.15.1) per frame: how sure the palm finder is at this place (-1 = it didn't look), and left or right (0 … 1, -1 = not seen)
    pub c: Vec<f32>, pub l: Vec<f32>,
    /// (1.15.1) now and then: how near a body's wrist is, and an ankle (0 … 1, -1 = not looked)
    pub b: Vec<P2> }
/// every hand in the video, in pixels of a w × h picture
#[derive(Clone, Debug, Default)]
pub struct Hands { pub fps: f64, pub w: usize, pub h: usize, pub frames: usize, pub list: Vec<Hand>, pub cuts: Vec<usize> }

struct Live { h: Hand, lost: usize, prof: Option<(Vec<f32>, Vec<f32>)> }

/// Follow the hands through the whole video. `gone` = stop now; `part` gets what's there so far, now and then.
pub fn follow(ff: &Path, video: &str, gone: impl Fn() -> bool, mut part: impl FnMut(&Hands)) -> Result<Hands, String> {
    let (vw, vh, _, vfps) = crate::watch::probe(ff, video).ok_or("ffmpeg couldn't read this video")?;
    let fps = vfps.clamp(5.0, 30.0);   // (the same frames as the AI view's boxes)
    let k = (SIDE / vw.max(vh) as f64).min(1.0);
    let (w, h) = ((((vw as f64 * k) / 2.0).round() as usize).max(8) * 2, (((vh as f64 * k) / 2.0).round() as usize).max(8) * 2);
    let mut pose = session(POSE, 2)?; let limbs = crate::watch::has_limbs();
    let n_work = std::thread::available_parallelism().map(|n| n.get() / 4).unwrap_or(2).clamp(1, 4);
    let finders: Vec<Session> = (0..n_work).map(|_| session(PALM, 1)).collect::<Result<_, _>>()?;
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-i", video, "-an", "-vf", &format!("fps={fps},scale={w}:{h}:flags=bilinear,format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut so = child.stdout.take().ok_or("no frames from ffmpeg")?;
    type Job = (Arc<Vec<u8>>, mpsc::Sender<Vec<Palm>>);
    let mut done: Vec<Hand> = vec![]; let mut live: Vec<Live> = vec![]; let (mut frames, mut cuts) = (0usize, vec![]);
    let r = std::thread::scope(|sc| -> Result<(), String> {
        let (tx, rx) = mpsc::sync_channel::<(Arc<Vec<u8>>, Option<mpsc::Receiver<Vec<Palm>>>, Option<usize>)>(24);
        let (jtx, jrx) = mpsc::channel::<Job>(); let jrx = Arc::new(Mutex::new(jrx));
        for mut f in finders {
            let jrx = jrx.clone();
            sc.spawn(move || loop {
                let job = { let g = jrx.lock().unwrap(); g.recv() };
                let Ok((buf, back)) = job else { break };
                let _ = back.send(palms(&mut f, &Img { d: &buf, w, h }).unwrap_or_default());
            });
        }
        sc.spawn(move || {
            let (mut i, mut cw) = (0usize, crate::watch::CutWatch::new(fps));
            loop {
                let mut b = vec![0u8; w * h * 3];
                if so.read_exact(&mut b).is_err() { break; }
                let b = Arc::new(b);
                let look = (i % EVERY == 0).then(|| { let (a, r) = mpsc::channel(); let _ = jtx.send((b.clone(), a)); r });
                let cut = cw.push(i, &b, w, h);
                if tx.send((b, look, cut)).is_err() { break; }
                i += 1;
            }
        });
        let max_lost = ((fps * 0.5) as usize).max(3);
        let rx = rx;   // (dropped when this ends early, or the reader would wait for room for ever)
        let t0 = std::time::Instant::now(); let mut next = 1.0;
        while let Ok((buf, look, cut)) = rx.recv() {
            cuts.extend(cut);
            if gone() { return Err("stopped".into()); }
            let im = Img { d: &buf, w, h }; let i = frames; frames += 1;
            let near = |p: &Pts, l: &[Live], k: f32| l.iter().any(|o| { let q = o.h.p.last().unwrap(); o.h.from + o.h.p.len() == i + 1 && dist(mean(p), mean(q)) < k * extent(p).max(extent(q)) });
            let mut now: Vec<Live> = vec![];
            live.sort_by_key(|l| l.lost);   // (the ones it sees first)
            for mut l in std::mem::take(&mut live) {
                let last = *l.h.p.last().unwrap();
                let got = points(&mut pose, &im, roi_of_pts(&last))?.filter(|(_, p, _)| { let k = size_of(p) / size_of(&last).max(1.0); (0.5..2.0).contains(&k) });
                let (mut s, mut p, mut lr) = got.unwrap_or((0.0, last, -1.0));
                if s == 0.0 {
                    // too fast for it: the hand goes along with how the picture moved there, and is looked for again
                    let (c, half) = (mean(&last), 0.6 * extent(&last));
                    if let (Some((pr, pc)), Some((cr, cc))) = (&l.prof, crate::watch::box_profiles(&buf, w, h, c[0], c[1], half)) {
                        let u = 2.0 * half / 48.0; let (dy, dx) = (crate::watch::shift(pr, &cr, 10) * u, crate::watch::shift(pc, &cc, 10) * u);
                        if dx.abs() < half * 0.4 && dy.abs() < half * 0.4 { for q in p.iter_mut() { q[0] += dx; q[1] += dy; } }
                    }
                    if let Some((s2, p2, l2)) = points(&mut pose, &im, roi_of_pts(&p))?.filter(|(_, q, _)| (0.5..2.0).contains(&(size_of(q) / size_of(&last).max(1.0)))) { s = s2; p = p2; lr = l2; }
                }
                let m = mean(&p);
                if near(&p, &now, 0.35) || m[0] < 0.0 || m[1] < 0.0 || m[0] >= w as f32 || m[1] >= h as f32 { done.push(l.h); continue; }
                l.lost = if s > 0.0 { 0 } else { l.lost + 1 };
                if l.lost > max_lost { done.push(l.h); continue; }
                l.h.s.push(s); l.h.p.push(p); l.h.l.push(lr); l.h.c.push(-1.0); l.h.b.push([-1.0; 2]);
                l.prof = crate::watch::box_profiles(&buf, w, h, m[0], m[1], 0.6 * extent(&p));
                now.push(l);
            }
            if let Some(ps) = look.and_then(|r| r.recv().ok()) {
                for l in now.iter_mut() {
                    let p = l.h.p.last().unwrap(); let (m, r) = (palm_mid(p), 0.75 * size_of(p));
                    *l.h.c.last_mut().unwrap() = ps.iter().filter(|q| dist(q.c, m) < r.max(0.5 * q.size)).map(|q| q.s).fold(0.0, f32::max);
                }
                for q in ps {
                    let Some((s, p, lr)) = points(&mut pose, &im, roi_of_palm(&q))? else { continue };
                    // a hand that was only carried along: here it is again
                    if let Some(l) = now.iter_mut().find(|l| l.lost > 0 && dist(mean(&p), mean(l.h.p.last().unwrap())) < 0.8 * extent(&p)) {
                        *l.h.p.last_mut().unwrap() = p; *l.h.s.last_mut().unwrap() = s; *l.h.l.last_mut().unwrap() = lr; *l.h.c.last_mut().unwrap() = q.s; l.lost = 0; continue;
                    }
                    if near(&p, &now, 0.5) { continue; }
                    let m = mean(&p);
                    now.push(Live { prof: crate::watch::box_profiles(&buf, w, h, m[0], m[1], 0.6 * extent(&p)), h: Hand { from: i, s: vec![s], p: vec![p], c: vec![q.s], l: vec![lr], b: vec![[-1.0; 2]] }, lost: 0 });
                }
            }
            // a few times in its life: is a body's wrist there, or an ankle?
            if limbs {
                let mut whole = None;
                for l in now.iter_mut().filter(|l| l.lost == 0) {
                    let n = l.h.s.iter().filter(|&&s| s > 0.0).count();
                    if n == 4 || n == 10 || (n < 110 && n % 20 == 0) || n % 60 == 0 { *l.h.b.last_mut().unwrap() = body_at(&im, l.h.p.last().unwrap(), &mut whole); }
                }
            }
            live = now;
            let t = t0.elapsed().as_secs_f64();
            if t >= next {
                next = t * 1.4 + 0.8;
                part(&Hands { fps, w, h, frames, list: done.iter().cloned().chain(live.iter().map(|l| l.h.clone())).collect(), cuts: cuts.clone() });
            }
        }
        Ok(())
    });
    let _ = child.kill(); let _ = child.wait();
    r?;
    done.extend(live.into_iter().map(|l| l.h));
    Ok(Hands { fps, w, h, frames, list: done, cuts })
}

/// What's kept of a video: the cleaned hands as the AI view draws them (the script's moves are read from the same)
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct Kept { pub fps: f64, pub w: usize, pub h: usize, pub frames: usize, /// faces and feet were known (NudeNet's boxes)
    pub parts: bool, pub tracks: Vec<Track> }
fn file(data: &Path, key: &str) -> std::path::PathBuf {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    data.join("watch").join(format!("{:016x}-h2.json", hs.finish()))
}
pub fn read(data: &Path, key: &str) -> Option<Kept> { std::fs::read_to_string(file(data, key)).ok().and_then(|s| serde_json::from_str(&s).ok()) }
/// clean them and keep them; `boxes` = the video's parts, when it has them
pub fn keep(data: &Path, key: &str, mut hs: Hands, boxes: Option<&crate::boxes::Boxes>) -> Kept {
    let d = boxes.map(|b| crate::boxes::per_frame(&b.tracks, hs.frames)).unwrap_or_default();
    let cuts = hs.cuts.clone(); clean(&mut hs, &d, &cuts);
    let k = Kept { fps: hs.fps, w: hs.w, h: hs.h, frames: hs.frames, parts: boxes.is_some(), tracks: tracks(&hs) };
    let f = file(data, key); if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
    let _ = std::fs::remove_file(f.to_string_lossy().replace("-h2.json", "-h1.json"));   // (the ones from before 1.15.1)
    let _ = std::fs::write(f, serde_json::to_string(&k).unwrap_or_default());
    k
}
/// the points again, from the kept ones
fn back(k: &Kept) -> Hands {
    let (w, h) = (k.w as f32, k.h as f32);
    let list = k.tracks.iter().map(|t| Hand { from: t.from, c: vec![], l: vec![], b: vec![], s: t.b.iter().map(|b| b[4] as f32 / 100.0).collect(), p: t.b.iter().zip(&t.p).map(|(b, s)| {
        let n = |i: usize| s.get(i * 2..i * 2 + 2).and_then(|x| u32::from_str_radix(x, 36).ok()).unwrap_or(0) as f32 / 1295.0;
        std::array::from_fn(|i| [(b[0] as f32 + (b[2] as f32 - b[0] as f32) * n(i * 2)) / 10000.0 * w, (b[1] as f32 + (b[3] as f32 - b[1] as f32) * n(i * 2 + 1)) / 10000.0 * h])
    }).collect() }).collect();
    Hands { fps: k.fps, w: k.w, h: k.h, frames: k.frames, list, cuts: vec![] }
}
/// The moves for a script, put into the looks (a look can be every second frame: then both moves together)
pub fn into_looks(k: &Kept, boxes: Option<&crate::boxes::Boxes>, w: &mut crate::watch::Watch) {
    let hs = back(k); if hs.list.is_empty() { return; }
    let d = boxes.map(|b| crate::boxes::per_frame(&b.tracks, hs.frames)).unwrap_or_default();
    let mut hips: Vec<Option<(f32, f32, f32)>> = vec![None; hs.frames];
    for l in &w.looks { if l.hip.0 > 0.0 && l.torso > 0.0 {
        let f = (l.t * hs.fps / 1000.0).round() as usize; let n = (hs.fps / w.fps.max(1.0)).ceil() as usize;
        for x in hips.iter_mut().skip(f).take(n.max(1)) { *x = Some((l.hip.0 / w.w as f32, l.hip.1 / w.h as f32, l.torso / w.h as f32)); }
    } }
    let m = moves(&hs, &d, &hips); let mut from = 0usize;
    for l in w.looks.iter_mut() {
        let f = ((l.t * hs.fps / 1000.0).round() as usize).min(m.len().saturating_sub(1));
        let v: Vec<_> = m[from.min(f)..=f].iter().flatten().collect();
        l.hw = (!v.is_empty()).then(|| (v.iter().map(|x| x.0).fold(0.0, f32::max), v.iter().map(|x| x.1).sum(), v.iter().map(|x| x.2).sum()));
        from = f + 1;
    }
}

/// (1.15.1, user: "it sees hands where there are none") How sure the model must be, measured on 159 hands and mistakes of 24 test
/// clips: less for one that stays long, that the palm finder sees there too and that has a body's wrist. An ankle there: a foot.
fn trusted(sure: f32, secs: f32, palm: &[f32], body: &[P2]) -> bool {
    let of = |v: Vec<f32>, none: f32| if v.is_empty() { none } else { v.iter().sum::<f32>() / v.len() as f32 };
    let hit = of(palm.iter().filter(|&&c| c >= 0.0).map(|&c| (c > 0.5) as u8 as f32).collect(), 0.0);
    let wrist = of(body.iter().filter(|b| b[0] >= 0.0).map(|b| b[0]).collect(), 0.5);
    let ankle = of(body.iter().filter(|b| b[0] >= 0.0).map(|b| b[1]).collect(), 0.0);
    if ankle > 0.35 && ankle > wrist - 0.2 { return false; }
    sure > 0.84 - 0.05 * (wrist - 0.5) - 0.1 * (secs / 6.0).min(1.0) - 0.15 * (hit - 0.7) + if secs < 0.7 { 0.1 } else { 0.0 }
}

/// What's really a hand: it stays for a moment, isn't half the picture, and isn't a face or a foot (NudeNet's boxes per frame
/// know those). A cut ends a hand; the same hand, lost for a moment, is one.
pub fn clean(hs: &mut Hands, dets: &[Vec<Det>], cuts: &[usize]) {
    let (w, h, fps) = (hs.w as f32, hs.h as f32, hs.fps);
    let mut v: Vec<Hand> = vec![];
    for t in std::mem::take(&mut hs.list) {
        let (mut from, end) = (t.from, t.from + t.p.len());
        for &c in cuts.iter().filter(|&&c| c > t.from && c < end).chain([&end]) {
            let (a, b) = (from - t.from, c - t.from);
            if b > a { v.push(Hand { from, s: t.s[a..b].to_vec(), p: t.p[a..b].to_vec(), c: t.c[a..b].to_vec(), l: t.l[a..b].to_vec(), b: t.b[a..b].to_vec() }); }
            from = c;
        }
    }
    // the end where it only went along isn't the hand any more
    for t in v.iter_mut() { let n = t.s.iter().rposition(|&s| s > 0.0).map_or(0, |k| k + 1); t.s.truncate(n); t.p.truncate(n); t.c.truncate(n); t.l.truncate(n); t.b.truncate(n); }
    v.retain(|t| !t.p.is_empty());
    v.sort_by_key(|t| t.from);
    // the same one again after a short gap
    let gap = (fps * 0.3) as usize; let mut out: Vec<Hand> = vec![];
    for t in v {
        let first = t.p[0];
        let same = out.iter().rposition(|o| { let e = o.from + o.p.len(); let l = o.p.last().unwrap(); let k = size_of(&first) / size_of(l).max(1.0);
            t.from >= e && t.from - e <= gap && !cuts.iter().any(|&c| c >= e && c <= t.from) && (0.6..1.7).contains(&k) && dist(mean(&first), mean(l)) < 0.8 * extent(&first).max(extent(l)) });
        match same {
            Some(k) => {
                let o = &mut out[k]; let e = o.from + o.p.len(); let l = *o.p.last().unwrap(); let n = (t.from - e + 1) as f32;
                for j in e..t.from { let u = (j - e + 1) as f32 / n; let mut q = l; for (a, b) in q.iter_mut().zip(first) { a[0] += (b[0] - a[0]) * u; a[1] += (b[1] - a[1]) * u; } o.p.push(q); o.s.push(0.0); o.c.push(-1.0); o.l.push(-1.0); o.b.push([-1.0; 2]); }
                o.p.extend(t.p); o.s.extend(t.s); o.c.extend(t.c); o.l.extend(t.l); o.b.extend(t.b);
            }
            None => out.push(t),
        }
    }
    out.retain(|t| {
        let real: Vec<f32> = t.s.iter().copied().filter(|&s| s > 0.0).collect();
        let sure = real.iter().sum::<f32>() / real.len().max(1) as f32;
        let size = t.p.iter().map(size_of).sum::<f32>() / t.p.len() as f32 / w.min(h);
        if (t.p.len() as f64) < fps * 0.4 || real.len() * 2 < t.p.len() || size > 0.4 || size < 0.015 { return false; }
        if !trusted(sure, t.p.len() as f32 / fps as f32, &t.c, &t.b) { return false; }
        // mostly on a face (and not very sure), or on a foot
        let (mut face, mut foot, mut n) = (0usize, 0usize, 0usize);
        for (j, p) in t.p.iter().enumerate() {
            let Some(ds) = dets.get(t.from + j) else { continue };
            let b = bounds(p); let area = ((b[2] - b[0]) * (b[3] - b[1])).max(1.0); n += 1;
            let on = |part: &str| ds.iter().any(|d| d.part == part && d.score >= 0.35 && { let q = [d.b[0] * w, d.b[1] * h, d.b[2] * w, d.b[3] * h];
                (b[2].min(q[2]) - b[0].max(q[0])).max(0.0) * (b[3].min(q[3]) - b[1].max(q[1])).max(0.0) > 0.6 * area });
            face += on("face") as usize; foot += on("feet") as usize;
        }
        !(n > 0 && ((face * 2 > n && sure < 0.93) || foot * 2 > n))
    });
    // the points shake a little from frame to frame: a short smoothing that doesn't lag
    for t in out.iter_mut() {
        let p = t.p.clone();
        for j in 1..p.len().saturating_sub(1) { for k in 0..21 { for c in 0..2 { t.p[j][k][c] = 0.25 * p[j - 1][k][c] + 0.5 * p[j][k][c] + 0.25 * p[j + 1][k][c]; } } }
    }
    hs.list = out;
}

/// For the AI view: a box like every other part's, and the points inside it (two letters each, base 36, in 1295ths of the box)
pub fn tracks(hs: &Hands) -> Vec<Track> {
    let (w, h) = (hs.w as f32, hs.h as f32); let q = |v: f32| (v.clamp(0.0, 1.0) * 10000.0).round() as u16;
    let two = |v: f32| -> [char; 2] { let n = (v.clamp(0.0, 1.0) * 1295.0).round() as u32; [char::from_digit(n / 36, 36).unwrap(), char::from_digit(n % 36, 36).unwrap()] };
    hs.list.iter().map(|t| {
        // how sure: evened out over half a second
        let r = (hs.fps * 0.25) as usize;
        let sure = |j: usize| { let v: Vec<f32> = t.s[j.saturating_sub(r)..(j + r + 1).min(t.s.len())].iter().copied().filter(|&s| s > 0.0).collect(); if v.is_empty() { 0.5 } else { v.iter().sum::<f32>() / v.len() as f32 } };
        let mut tr = Track { part: "hand".into(), from: t.from, b: vec![], p: vec![] };
        for (j, p) in t.p.iter().enumerate() {
            let b = bounds(p); let m = 0.07 * (b[2] - b[0]).max(b[3] - b[1]);
            let b = [((b[0] - m) / w).clamp(0.0, 1.0), ((b[1] - m) / h).clamp(0.0, 1.0), ((b[2] + m) / w).clamp(0.0, 1.0), ((b[3] + m) / h).clamp(0.0, 1.0)];
            tr.b.push([q(b[0]), q(b[1]), q(b[2]), q(b[3]), (sure(j) * 100.0).round() as u16]);
            tr.p.push(p.iter().flat_map(|c| { let (x, y) = (two((c[0] / w - b[0]) / (b[2] - b[0]).max(1e-4)), two((c[1] / h - b[1]) / (b[3] - b[1]).max(1e-4))); [x[0], x[1], y[0], y[1]] }).collect());
        }
        tr
    }).collect()
}

/// how regularly it swings (0 … 1): alike with itself 0.12 … 1.7 s later
fn regular(v: &[P2], fps: f32) -> f32 {
    let e: f32 = v.iter().map(|q| q[0] * q[0] + q[1] * q[1]).sum(); if e < 1e-6 { return 0.0; }
    let n = v.len(); let mut best = 0f32; let mut was_low = false;
    for l in (0.12 * fps) as usize..=((1.7 * fps) as usize).min(n * 2 / 3) {
        let c: f32 = (l..n).map(|i| v[i][0] * v[i - l][0] + v[i][1] * v[i - l][1]).sum::<f32>() / e * n as f32 / (n - l) as f32;
        if c < 0.1 { was_low = true; }   // (near the start everything is alike: the first time back counts)
        if was_low { best = best.max(c); }
    }
    best.min(1.0)
}

fn evened(v: &[P2], r: usize) -> Vec<P2> { (0..v.len()).map(|i| mean(&v[i.saturating_sub(r)..(i + r + 1).min(v.len())])).collect() }

/// For the script, per frame: (how much the hand is at work at a shown part, 0 … 1; its move since the frame before, right and
/// down, in hand sizes). The palm moves, or the fingers: what swings more regularly counts. Of two hands, the one at work.
pub fn moves(hs: &Hands, dets: &[Vec<Det>], hips: &[Option<(f32, f32, f32)>]) -> Vec<Option<(f32, f32, f32)>> {
    let n = hs.frames; let (w, h) = (hs.w as f32, hs.h as f32); let fps = hs.fps as usize;
    let mut best: Vec<f32> = vec![-1.0; n]; let mut out: Vec<Option<(f32, f32, f32)>> = vec![None; n];
    // where the intimate parts are, also for half a second where the hand covers them
    let there: Vec<Vec<[f32; 4]>> = (0..n).map(|f| dets.get(f).map(|d| d.iter().filter(|d| matches!(d.part, "penis" | "vagina" | "anus" | "c-crotch") && d.score >= 0.35).map(|d| [d.b[0] * w, d.b[1] * h, d.b[2] * w, d.b[3] * h]).collect()).unwrap_or_default()).collect();
    for t in &hs.list {
        let m = t.p.len(); if m < 4 { continue; }
        let mut sz: Vec<f32> = t.p.iter().map(size_of).collect(); sz.sort_by(f32::total_cmp); let size = sz[m / 2].max(4.0);
        let line = |f: &dyn Fn(&Pts) -> P2| -> (Vec<P2>, Vec<f32>, Vec<P2>) {
            let v: Vec<P2> = t.p.iter().map(|p| { let q = f(p); [q[0] / size, q[1] / size] }).collect();
            let slow = evened(&v, fps / 2); let d: Vec<P2> = v.iter().zip(&slow).map(|(a, b)| [a[0] - b[0], a[1] - b[1]]).collect(); let e: Vec<f32> = v.iter().zip(&slow).map(|(a, b)| dist(*a, *b).powi(2)).collect();
            let en = (0..m).map(|i| { let s = &e[i.saturating_sub(fps)..(i + fps + 1).min(m)]; (s.iter().sum::<f32>() / s.len() as f32).sqrt() }).collect();
            (v, en, d)
        };
        let (pv, pe, pd) = line(&palm_mid); let (tv, te, td) = line(&tips_mid);
        // every half second: which of the two, from the 3 s around it
        let half = (fps / 2).max(1); let mut tips: Vec<bool> = vec![]; let mut now = false;
        for c in (0..m).step_by(half) {
            let (a, b) = (c.saturating_sub(half * 5 / 2), (c + half * 7 / 2).min(m));
            let (rp, rt) = (regular(&pd[a..b], fps as f32), regular(&td[a..b], fps as f32));
            now = if now { rt > rp - 0.06 } else { rt > rp + 0.06 }; tips.push(now);
        }
        // at the place: near enough to a shown part (or the hips' middle) around this moment
        let at: Vec<f32> = (0..m).map(|j| {
            let f = t.from + j; let c = mean(&[palm_mid(&t.p[j]), tips_mid(&t.p[j])]);
            let mut near = f32::MAX;
            for bs in there.iter().take((f + fps / 2 + 1).min(n)).skip(f.saturating_sub(fps / 2)) { for b in bs {
                let (dx, dy) = ((b[0] - c[0]).max(c[0] - b[2]).max(0.0), (b[1] - c[1]).max(c[1] - b[3]).max(0.0)); near = near.min((dx * dx + dy * dy).sqrt() / size);
            } }
            if let Some(Some((x, y, torso))) = hips.get(f) { near = near.min(((x * w - c[0]).powi(2) + (y * h - c[1]).powi(2)).sqrt() / (0.35 * torso * h).max(size) * 0.9); }
            if near < 0.9 { 1.0 } else if near < 1.6 { (1.6 - near) / 0.7 } else { 0.0 }
        }).collect();
        for j in 0..m {
            let f = t.from + j; if f >= n { break; }
            let s = &at[j.saturating_sub(fps / 2)..(j + fps / 2 + 1).min(m)]; let work = s.iter().sum::<f32>() / s.len() as f32;
            let (v, en) = if tips[j / half] { (&tv, te[j]) } else { (&pv, pe[j]) };
            let score = work.max(0.05) * (0.1 + en);   // (none at a part: the one that moves most)
            if score > best[f] { best[f] = score; let d = if j > 0 { [v[j][0] - v[j - 1][0], v[j][1] - v[j - 1][1]] } else { [0.0; 2] }; out[f] = Some((work, d[0].clamp(-1.0, 1.0), d[1].clamp(-1.0, 1.0))); }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    /// a made-up open hand, its wrist at (x, y), `s` from the wrist to the middle finger's root
    fn hand(x: f32, y: f32, s: f32) -> Pts {
        let mut p = [[0f32; 2]; 21]; p[0] = [x, y];
        for f in 0..5 { let dx = (f as f32 - 2.0) * 0.25 * s; for k in 0..4 { p[1 + f * 4 + k] = [x + dx, y - s * (1.0 + 0.3 * k as f32) + 0.1 * dx.abs()]; } }
        p
    }
    fn hands(list: Vec<Hand>) -> Hands { Hands { fps: 30.0, w: 540, h: 960, frames: 90, list, cuts: vec![] } }
    fn d(part: &'static str, b: [f32; 4]) -> Det { Det { part, score: 0.8, top: true, b } }

    #[test]
    fn real_hands_stay_and_mistakes_go() {
        let t = |from: usize, n: usize, s: f32, x: f32, y: f32| Hand { from, s: vec![s; n], p: vec![hand(x, y, 60.0); n], c: vec![0.9; n], l: vec![0.9; n], b: vec![[0.9, 0.0]; n] };
        let mut hs = hands(vec![t(0, 60, 0.95, 100.0, 300.0), t(10, 6, 0.9, 400.0, 300.0), t(0, 60, 0.8, 300.0, 700.0), t(5, 40, 0.9, 450.0, 900.0), t(62, 20, 0.9, 110.0, 305.0)]);
        // 6 frames only, on a face, on a foot
        let dets: Vec<Vec<Det>> = (0..90).map(|_| vec![d("face", [0.3, 0.55, 0.8, 0.8]), d("feet", [0.6, 0.8, 1.0, 1.0])]).collect();
        clean(&mut hs, &dets, &[]);
        assert_eq!(hs.list.iter().map(|t| (t.from, t.p.len())).collect::<Vec<_>>(), vec![(0, 82)], "one hand, the short gap filled");
        // a cut ends it
        let mut hs = hands(vec![t(0, 60, 0.95, 100.0, 300.0)]); clean(&mut hs, &[], &[30]);
        assert_eq!(hs.list.iter().map(|t| (t.from, t.p.len())).collect::<Vec<_>>(), vec![(0, 30), (30, 30)]);
    }

    #[test]
    fn a_foot_is_no_hand() {
        let (c, b) = (|v: f32| vec![v; 60], |w: f32, a: f32| vec![[w, a]; 4]);
        assert!(trusted(0.95, 2.0, &c(0.9), &b(0.9, 0.0)));
        assert!(!trusted(0.98, 25.0, &c(0.9), &b(0.2, 1.0)), "an ankle, no wrist");
        assert!(trusted(0.95, 2.0, &c(0.9), &b(1.0, 0.5)), "a hand at a foot");
        assert!(!trusted(0.75, 1.0, &c(0.4), &b(0.1, 0.0)), "not sure, no wrist");
        assert!(trusted(0.75, 25.0, &c(0.9), &b(0.1, 0.0)), "close up there's no body, but it stays");
        assert!(trusted(0.9, 2.0, &c(0.9), &[]), "without the body model");
    }

    #[test]
    fn the_hand_at_work_gives_the_move() {
        // one hand rests far away, the other goes up and down at a shown part
        let up = |f: usize| 600.0 + 40.0 * (f as f32 * 0.4).sin();
        let hs = hands(vec![Hand { from: 0, s: vec![0.9; 90], p: vec![hand(100.0, 150.0, 60.0); 90], c: vec![], l: vec![], b: vec![] }, Hand { from: 0, s: vec![0.9; 90], p: (0..90).map(|f| hand(300.0, up(f), 60.0)).collect(), c: vec![], l: vec![], b: vec![] }]);
        let dets: Vec<Vec<Det>> = (0..90).map(|f| if f % 3 == 0 { vec![d("penis", [0.5, 0.5, 0.6, 0.65])] } else { vec![] }).collect();
        let m = moves(&hs, &dets, &[]);
        let (mut y, mut lo, mut hi) = (0f32, 0f32, 0f32);
        for x in &m { let x = x.expect("a hand in every frame"); assert!(x.0 > 0.9, "it's at work: {}", x.0); assert!(x.1.abs() < 1e-3); y += x.2; lo = lo.min(y); hi = hi.max(y); }
        assert!((hi - lo - 80.0 / 60.0).abs() < 0.1, "as far as it goes: {}", hi - lo);
        // nothing shown there: it's only a hand
        assert!(moves(&hs, &[], &[]).iter().all(|x| x.unwrap().0 < 0.01));
    }

    #[test]
    fn the_points_come_back_as_they_were() {
        let t = tracks(&hands(vec![Hand { from: 3, s: vec![0.9; 20], p: vec![hand(200.0, 400.0, 60.0); 20], c: vec![], l: vec![], b: vec![] }]));
        assert_eq!((t[0].part.as_str(), t[0].from, t[0].b.len(), t[0].p.len(), t[0].p[0].len()), ("hand", 3, 20, 20, 84));
        let h = back(&Kept { fps: 30.0, w: 540, h: 960, frames: 90, parts: true, tracks: t });
        for (a, b) in h.list[0].p[7].iter().zip(hand(200.0, 400.0, 60.0)) { assert!(dist(*a, b) < 0.3, "{a:?} {b:?}"); }
    }

    /// dev check: STEAMY_SOUND=<video> STEAMY_HANDS_OUT=<json> cargo test --lib hands_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn hands_real() {
        // (several: STEAMY_SOUND=a|b|c, then STEAMY_HANDS_OUT is a folder)
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        if v.contains('|') {
            let o = std::env::var("STEAMY_HANDS_OUT").unwrap();
            for x in v.split('|') { let n = Path::new(x).file_stem().unwrap().to_string_lossy().into_owned(); println!("{n}"); one(x, Some(format!("{o}/{n}.json"))); }
        } else { one(&v, std::env::var("STEAMY_HANDS_OUT").ok()); }
    }
    fn one(v: &str, out: Option<String>) {
        let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
        let t = std::time::Instant::now();
        let mut hs = follow(&ff, v, || false, |_| {}).unwrap(); let raw = hs.list.len();
        let cuts = hs.cuts.clone(); clean(&mut hs, &[], &cuts);
        let some = (0..hs.frames).filter(|&f| hs.list.iter().any(|t| f >= t.from && f < t.from + t.p.len())).count();
        println!("HANDS {} frames, {} of {raw} tracks, a hand in {:.0} %, {:.1} ms a frame", hs.frames, hs.list.len(), 100.0 * some as f64 / hs.frames.max(1) as f64, t.elapsed().as_secs_f64() * 1000.0 / hs.frames.max(1) as f64);
        if let Some(o) = out {
            let l: Vec<_> = hs.list.iter().map(|t| serde_json::json!({ "from": t.from, "s": t.s, "p": t.p, "c": t.c, "l": t.l, "b": t.b })).collect();
            std::fs::write(o, serde_json::json!({ "fps": hs.fps, "w": hs.w, "h": hs.h, "frames": hs.frames, "list": l }).to_string()).unwrap();
        }
    }
}
