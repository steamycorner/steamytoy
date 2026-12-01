//! steamygen Pro (the optional local AI): CoTracker3 (Meta, CC-BY-NC – fine privately) – it follows 64 points on the bodies
//! from frame to frame, so the back-and-forth comes from the real movement of the skin and not from guessed joints:
//! more exact timing, and it works on 3D and drawn bodies too. Exported once to ONNX as a stateless 16-frame window
//! (pro-models\cotracker\cotracker3_w16_p64.onnx + .data): the points' last positions start the next window.
//!   in:  video [1, 16, 3, 384, 512] (0..255 RGB), queries [1, 64, 3] (t = 0, x, y in 512×384)
//!   out: tracks [1, 16, 64, 2], vis [1, 16, 64] (0..1)
//! The movement: per window the main direction all points swing along together (the first principal component of
//! their positions) – one body or two, riding, doggy or POV alike. Windows join through their speed.

use ort::session::Session;
use ort::value::Tensor;
use parking_lot::{Mutex, MappedMutexGuard, MutexGuard};

pub const W: usize = 512;
pub const H: usize = 384;
pub const T: usize = 16;
pub const N: usize = 64;

pub fn available() -> bool { crate::watch::model_path("cotracker/cotracker3_w16_p64_o17.onnx").is_file() }

// made when needed and let go after each video (`release`): DirectML keeps what it took – ~17 GB after a pass,
// and the next video found no room for JoyCaption
static SESSION: Mutex<Option<Session>> = parking_lot::const_mutex(None);
fn session() -> Result<MappedMutexGuard<'static, Session>, String> {
    let mut g = SESSION.lock();
    if g.is_none() { *g = Some(make()?); }
    Ok(MutexGuard::map(g, |s| s.as_mut().unwrap()))
}
/// the graphics memory back
pub fn release() { *SESSION.lock() = None; }
fn make() -> Result<Session, String> {
    {
        let env = crate::pro::env()?;
        let path = crate::watch::model_path("cotracker/cotracker3_w16_p64_o17.onnx");
        let mk = |gpu: bool| -> Result<Session, String> {
            let b = Session::builder(env).map_err(|e| e.to_string())?;
            let mut b = if gpu {
                let b = b.with_parallel_execution(false).map_err(|e| e.to_string())?;
                let b = b.with_memory_pattern(false).map_err(|e| e.to_string())?;
                b.with_execution_providers([ort::ep::DirectML::default().build()]).map_err(|e| e.to_string())?
            } else { b.with_intra_threads(8).map_err(|e| e.to_string())? };
            b.commit_from_file(&path).map_err(|e| e.to_string())
        };
        if std::env::var("STEAMY_CPU").is_ok() { return mk(false); }   // (dev: compare)
        mk(true).or_else(|e| { log::warn!("[cotracker] graphics card not used ({e}) – on the CPU"); mk(false) })
    }
}

/// a frame (RGB, fw×fh) → 512×384 planar floats (stretched – CoTracker works on that size whatever the shape)
pub fn small(f: &[u8], fw: usize, fh: usize) -> Vec<f32> {
    let mut d = vec![0f32; 3 * W * H];
    for y in 0..H {
        let sy = ((y as f32 + 0.5) * fh as f32 / H as f32) as usize;
        for x in 0..W {
            let sx = ((x as f32 + 0.5) * fw as f32 / W as f32) as usize;
            let q = (sy.min(fh - 1) * fw + sx.min(fw - 1)) * 3;
            for c in 0..3 { d[c * W * H + y * W + x] = f[q + c] as f32; }
        }
    }
    d
}

/// one window: 16 frames (each `small`), 64 points (x, y in 512×384) → their positions per frame and visibility
pub fn window(frames: &[Vec<f32>], pts: &[(f32, f32)]) -> Result<(Vec<[(f32, f32); N]>, Vec<[f32; N]>), String> {
    if frames.len() != T || pts.len() != N { return Err("cotracker: a window is 16 frames and 64 points".into()); }
    let mut v = Vec::with_capacity(T * 3 * W * H);
    for f in frames { v.extend_from_slice(f); }
    let video = Tensor::from_array(([1usize, T, 3, H, W], v.into_boxed_slice())).map_err(|e| e.to_string())?;
    let q: Vec<f32> = pts.iter().flat_map(|&(x, y)| [0.0, x, y]).collect();
    let queries = Tensor::from_array(([1usize, N, 3], q.into_boxed_slice())).map_err(|e| e.to_string())?;
    let mut s = session()?;
    let out = s.run(ort::inputs!["video" => video, "queries" => queries]).map_err(|e| e.to_string())?;
    let (_, tr) = out["tracks"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let (_, vi) = out["vis"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
    let mut tracks = vec![[(0f32, 0f32); N]; T];
    let mut vis = vec![[0f32; N]; T];
    for t in 0..T { for k in 0..N { tracks[t][k] = (tr[(t * N + k) * 2], tr[(t * N + k) * 2 + 1]); vis[t][k] = vi[t * N + k]; } }
    Ok((tracks, vis))
}

/// 64 points in an 8×8 grid over a box (x0, y0, x1, y1 in 512×384)
pub fn seed(b: (f32, f32, f32, f32)) -> Vec<(f32, f32)> {
    (0..N).map(|k| { let (i, j) = ((k % 8) as f32, (k / 8) as f32); (b.0 + (b.2 - b.0) * (i + 0.5) / 8.0, b.1 + (b.3 - b.1) * (j + 0.5) / 8.0) }).collect()
}

/// The swing in a window: the main direction the (well seen) points move along together → one number per frame,
/// in pixels. Returns (per frame, the direction's mean 2-D heading – to keep the sign from window to window).
pub fn swing(tracks: &[[(f32, f32); N]], vis: &[[f32; N]], prev_dir: Option<&[f32]>) -> (Vec<f32>, Vec<f32>) {
    let t_n = tracks.len();
    let good: Vec<usize> = (0..N).filter(|&k| (0..t_n).filter(|&t| vis[t][k] > 0.5).count() >= t_n * 3 / 4).collect();
    if good.len() < 4 { return (vec![0.0; t_n], vec![]); }
    let m = good.len() * 2;
    // positions minus each point's mean over the window
    let mut d = vec![0f32; t_n * m];
    for (j, &k) in good.iter().enumerate() {
        let (mx, my) = (0..t_n).fold((0.0, 0.0), |a, t| (a.0 + tracks[t][k].0, a.1 + tracks[t][k].1));
        let (mx, my) = (mx / t_n as f32, my / t_n as f32);
        for t in 0..t_n { d[t * m + 2 * j] = tracks[t][k].0 - mx; d[t * m + 2 * j + 1] = tracks[t][k].1 - my; }
    }
    // the first principal component (power iteration on DᵀD, starting from the window before's direction)
    let mut v: Vec<f32> = match prev_dir { Some(p) if p.len() == m => p.to_vec(), _ => (0..m).map(|i| if i % 2 == 1 { 1.0 } else { 0.3 }).collect() };
    for _ in 0..30 {
        let s: Vec<f32> = (0..t_n).map(|t| (0..m).map(|i| d[t * m + i] * v[i]).sum()).collect();
        let mut nv = vec![0f32; m];
        for t in 0..t_n { for i in 0..m { nv[i] += d[t * m + i] * s[t]; } }
        let norm = nv.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-9);
        v = nv.into_iter().map(|x| x / norm).collect();
    }
    // the same way round as the window before (the same points: their directions; new points: down = + like the hips)
    let flip = match prev_dir { Some(p) if p.len() == m => p.iter().zip(&v).map(|(a, b)| a * b).sum::<f32>() < 0.0, _ => (0..good.len()).map(|j| v[2 * j + 1]).sum::<f32>() < 0.0 };
    if flip { for x in v.iter_mut() { *x = -*x; } }
    let s: Vec<f32> = (0..t_n).map(|t| (0..m).map(|i| d[t * m + i] * v[i]).sum::<f32>() / (good.len() as f32).sqrt()).collect();
    (s, v)
}

/// 1.3.0 – the fastest spot: what moves AGAINST the body (a dildo, a hand, bouncing breasts). The bodies' common motion
/// taken out of every point, the quarter of the points (at least 6) that then move most from frame to frame, their main
/// direction → one number per frame (px) and its 2-D heading. The main swing above is the body's – a dildo's quick
/// in-and-out on it got lost there (user: "Sadly no dildo thrust are there. only the body movement").
pub fn swing_fast(tracks: &[[(f32, f32); N]], vis: &[[f32; N]]) -> (Vec<f32>, (f32, f32)) {
    let t_n = tracks.len();
    let good: Vec<usize> = (0..N).filter(|&k| (0..t_n).filter(|&t| vis[t][k] > 0.5).count() >= t_n * 3 / 4).collect();
    if good.len() < 8 || t_n < 3 { return (vec![0.0; t_n], (0.0, 0.0)); }
    // each point minus its own mean, then minus the mean of all of them (the body / the camera)
    let mut d: Vec<Vec<(f32, f32)>> = good.iter().map(|&k| {
        let (mx, my) = (0..t_n).fold((0.0, 0.0), |a, t| (a.0 + tracks[t][k].0, a.1 + tracks[t][k].1));
        let (mx, my) = (mx / t_n as f32, my / t_n as f32);
        (0..t_n).map(|t| (tracks[t][k].0 - mx, tracks[t][k].1 - my)).collect()
    }).collect();
    for t in 0..t_n {
        let (cx, cy) = d.iter().fold((0.0, 0.0), |a, p| (a.0 + p[t].0, a.1 + p[t].1));
        let (cx, cy) = (cx / d.len() as f32, cy / d.len() as f32);
        for p in d.iter_mut() { p[t].0 -= cx; p[t].1 -= cy; }
    }
    // the quickest of them
    let mut e: Vec<(usize, f32)> = d.iter().enumerate().map(|(j, p)| (j, (1..t_n).map(|t| (p[t].0 - p[t - 1].0).powi(2) + (p[t].1 - p[t - 1].1).powi(2)).sum::<f32>())).collect();
    e.sort_by(|a, b| b.1.total_cmp(&a.1));
    let pick: Vec<usize> = e.iter().take((good.len() / 4).max(6)).map(|x| x.0).collect();
    // their main direction (power iteration), down = + to start with
    let m = pick.len() * 2;
    let mut flat: Vec<f32> = Vec::with_capacity(t_n * m);
    for t in 0..t_n { for &j in &pick { flat.push(d[j][t].0); flat.push(d[j][t].1); } }
    let mut v: Vec<f32> = (0..m).map(|i| if i % 2 == 1 { 1.0 } else { 0.3 }).collect();
    for _ in 0..30 {
        let s: Vec<f32> = (0..t_n).map(|t| (0..m).map(|i| flat[t * m + i] * v[i]).sum()).collect();
        let mut nv = vec![0f32; m];
        for t in 0..t_n { for i in 0..m { nv[i] += flat[t * m + i] * s[t]; } }
        let norm = nv.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-9);
        v = nv.into_iter().map(|x| x / norm).collect();
    }
    let k = pick.len() as f32;
    let h = (v.iter().step_by(2).sum::<f32>() / k, v.iter().skip(1).step_by(2).sum::<f32>() / k);
    let s: Vec<f32> = (0..t_n).map(|t| (0..m).map(|i| flat[t * m + i] * v[i]).sum::<f32>() / k.sqrt()).collect();
    (s, h)
}

/// where the bodies are in a small frame: the small nudity model's uncovered parts (their box, twice the size), else
/// the middle of the picture – the 64 points go there (512×384 coordinates)
fn roi(f: &[f32]) -> (f32, f32, f32, f32) {
    // 512×384 planar → 320×320 RGB letterboxed (as the small model wants it)
    let (sw, sh) = (320usize, 240usize);
    let mut rgb = vec![114u8; 320 * 320 * 3];
    for y in 0..sh { for x in 0..sw {
        let (sx, sy) = (x * W / sw, y * H / sh);
        for c in 0..3 { rgb[((y + 40) * 320 + x) * 3 + c] = f[c * W * H + sy * W + sx].clamp(0.0, 255.0) as u8; }
    } }
    let mid = (W as f32 * 0.2, H as f32 * 0.25, W as f32 * 0.8, H as f32 * 0.9);
    let Ok((_, found)) = crate::pro::detect(&rgb) else { return mid };
    let core: Vec<&crate::pro::Found> = found.iter().filter(|x| x.score >= 0.35 && matches!(x.part, "vagina" | "penis" | "anus" | "ass")).collect();
    let core: Vec<&crate::pro::Found> = if core.is_empty() { found.iter().filter(|x| x.score >= 0.4).collect() } else { core };
    if core.is_empty() { return mid; }
    // the boxes come as 0 … 1 of the 320 square → 512×384 (minus the letterbox's 40 px top)
    let k = W as f32 / 320.0;
    let px = |v: f32| v * 320.0 * k; let py = |v: f32| ((v * 320.0 - 40.0) * k).clamp(0.0, H as f32);
    let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, 0f32, 0f32);
    for b in &core { x0 = x0.min(px(b.x0)); y0 = y0.min(py(b.y0)); x1 = x1.max(px(b.x1)); y1 = y1.max(py(b.y1)); }
    let (cx, cy) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
    let (w, h) = (((x1 - x0) * 2.0).max(170.0).min(W as f32), ((y1 - y0) * 2.0).max(130.0).min(H as f32));
    let x = (cx - w / 2.0).clamp(0.0, W as f32 - w); let y = (cy - h / 2.0).clamp(0.0, H as f32 - h);
    (x, y, x + w, y + h)
}

/// The whole video, frame by frame (each `small`, in order) → per frame the swing (pixels, joined over the windows).
/// Windows of 16 frames overlap by one; the points carry on from window to window and are put down again when too
/// many got lost (under half seen), every 8 windows (~4 s) anyway (fresh skin to follow), and on a cut – a cut ends
/// the window there (the rest filled with its last frame) and the next starts with the new shot, so no frame is lost.
pub fn follow(frames: std::sync::mpsc::Receiver<(usize, Vec<f32>)>) -> Vec<(usize, f32, f32)> {
    let mut out: Vec<(usize, f32, f32)> = vec![];
    // (1.3.0) the fastest spot, joined the same way; its heading kept the same way round from window to window
    let (mut acc_f, mut head_f): (f32, Option<(f32, f32)>) = (0.0, None);
    let mut buf: Vec<(usize, Vec<f32>)> = vec![];
    let (mut pts, mut dir): (Option<Vec<(f32, f32)>>, Option<Vec<f32>>) = (None, None);
    let (mut since, mut acc) = (0usize, 0f32);
    // the swing's 2-D heading (mean over the points): new points turn the same way round as the ones before
    let mut head: Option<(f32, f32)> = None;
    let timed = std::env::var("STEAMY_CT_TIME").is_ok();   // (dev)
    // one window: `real` frames of it are the video's, the rest repeats the last one
    // (`reset`: a new shot starts with this window – new points)
    let mut run = |buf: &mut Vec<(usize, Vec<f32>)>, out: &mut Vec<(usize, f32, f32)>, reset: bool| -> bool {
        let real = buf.len();
        if reset { pts = None; }
        // one frame alone can't be followed – it keeps the swing where it was
        if real < 2 { if let Some(l) = buf.first() { if !out.last().is_some_and(|o| o.0 == l.0) { out.push((l.0, acc, acc_f)); } } return true; }
        while buf.len() < T { let l = buf.last().unwrap().clone(); buf.push(l); }
        if pts.is_none() || since >= 8 { pts = Some(seed(roi(&buf[0].1))); dir = None; since = 0; }
        let frames: Vec<Vec<f32>> = buf.iter().map(|x| x.1.clone()).collect();
        buf.truncate(real);
        let t0 = std::time::Instant::now();
        let Ok((tr, vis)) = window(&frames, pts.as_ref().unwrap()) else { return false };
        if timed { eprintln!("CT window at frame {} {:.3} s", buf[0].0, t0.elapsed().as_secs_f64()); }
        let fresh = dir.is_none();
        let (mut s, mut v) = swing(&tr, &vis, dir.as_deref());
        if !v.is_empty() {
            let k = (v.len() / 2) as f32;
            let mut h = (v.iter().step_by(2).sum::<f32>() / k, v.iter().skip(1).step_by(2).sum::<f32>() / k);
            if fresh && head.is_some_and(|o| o.0 * h.0 + o.1 * h.1 < 0.0) {
                for x in s.iter_mut() { *x = -*x; } for x in v.iter_mut() { *x = -*x; } h = (-h.0, -h.1);
            }
            if h.0.hypot(h.1) > 0.05 { head = Some(h); }
        }
        let (mut sf, hf) = swing_fast(&tr, &vis);
        if head_f.is_some_and(|o| o.0 * hf.0 + o.1 * hf.1 < 0.0) { for x in sf.iter_mut() { *x = -*x; } head_f = Some((-hf.0, -hf.1)); }
        else if hf.0.hypot(hf.1) > 0.02 { head_f = Some(hf); }
        // (the first frame was the window before's last – it's out already)
        let start = if out.last().is_some_and(|l| l.0 == buf[0].0) { 1 } else { 0 };
        for t in start..real { if t > 0 { acc += s[t] - s[t - 1]; acc_f += sf[t] - sf[t - 1]; } out.push((buf[t].0, acc, acc_f)); }
        // carry on: the points where they are now (if enough are still seen)
        let seen = vis[real - 1].iter().filter(|&&x| x > 0.5).count();
        if seen >= N / 2 { pts = Some(tr[real - 1].to_vec()); dir = if v.is_empty() { None } else { Some(v) }; since += 1; } else { pts = None; }
        true
    };
    // a cut: the picture jumps far more than from frame to frame
    let jump = |a: &[f32], b: &[f32]| (0..a.len()).step_by(97).map(|i| (a[i] - b[i]).abs()).sum::<f32>() / (a.len() / 97) as f32;
    let mut new_shot = false;
    for f in frames {
        if buf.last().is_some_and(|l| jump(&l.1, &f.1) > 45.0) {
            // the shot so far, then the new one from its first frame
            if !run(&mut buf, &mut out, new_shot) { return out; }
            buf.clear(); new_shot = true;
        }
        buf.push(f);
        if buf.len() == T {
            if !run(&mut buf, &mut out, new_shot) { return out; }
            new_shot = false;
            let last = buf.pop().unwrap(); buf.clear(); buf.push(last);   // the window's last frame starts the next
        }
    }
    if !buf.is_empty() { run(&mut buf, &mut out, new_shot); }
    out
}

/// the video at the watch's frame rate, straight in CoTracker's size (ffmpeg scales it) → `follow`. `progress` 0 … 1.
pub fn follow_video(ff: &std::path::Path, video: &str, fps: f64, total: f64, mut progress: impl FnMut(f64)) -> Vec<(usize, f32, f32)> {
    use std::io::Read;
    let mut cmd = std::process::Command::new(ff);
    cmd.args(["-v", "error", "-i", video, "-an", "-vf", &format!("fps={fps},scale={W}:{H},format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }   // no console window
    let Ok(mut child) = cmd.spawn() else { return vec![] };
    let Some(mut so) = child.stdout.take() else { return vec![] };
    let (tx, rx) = std::sync::mpsc::sync_channel::<(usize, Vec<f32>)>(32);
    let h = std::thread::spawn(move || follow(rx));
    let mut buf = vec![0u8; W * H * 3];
    let mut i = 0usize;
    while so.read_exact(&mut buf).is_ok() {
        if crate::watch::CANCEL.load(std::sync::atomic::Ordering::Relaxed) { break; }   // (1.3.0: Cancel)
        if tx.send((i, small(&buf, W, H))).is_err() { break; }
        i += 1;
        if i % 30 == 0 { progress((i as f64 / total.max(1.0)).min(1.0)); }
    }
    drop(tx);
    let _ = child.kill(); let _ = child.wait();
    let r = h.join().unwrap_or_default();
    release();
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    /// dev check: does it run (DirectML), how fast, and does a moving square move?
    #[test]
    #[ignore]
    fn cotracker_video() {
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
        let out = std::process::Command::new(ff).args(["-v", "error", "-i", &v, "-vf", "scale=512:384,format=rgb24", "-f", "rawvideo", "-"]).output().unwrap().stdout;
        let (tx, rx) = std::sync::mpsc::sync_channel(48);
        let h = std::thread::spawn(move || follow(rx));
        let t0 = std::time::Instant::now();
        for (i, f) in out.chunks_exact(W * H * 3).enumerate() { tx.send((i, small(f, W, H))).unwrap(); }
        drop(tx);
        let r = h.join().unwrap();
        println!("CT alone: {} frames in {:.1} s", r.len(), t0.elapsed().as_secs_f64());
    }

    #[test]
    #[ignore]
    fn cotracker_square() {
        if !available() { return; }
        let frames: Vec<Vec<f32>> = (0..T).map(|t| {
            let mut f = vec![60f32; 3 * W * H];
            for c in 0..3 { for y in 150..230 { for x in (200 + t * 3)..(280 + t * 3) { f[c * W * H + y * W + x] = 230.0; } } }
            // a little texture so the points have something to hold on to
            for (i, v) in f.iter_mut().enumerate() { *v += ((i * 2654435761usize) % 31) as f32; }
            f
        }).collect();
        let pts = seed((200.0, 150.0, 280.0, 230.0));
        let t0 = std::time::Instant::now();
        let (tr, vis) = window(&frames, &pts).expect("runs");
        let first = t0.elapsed().as_secs_f64();
        let t1 = std::time::Instant::now();
        let _ = window(&frames, &pts).expect("runs again");
        println!("COTRACKER first {:.2} s, then {:.3} s per window", first, t1.elapsed().as_secs_f64());
        println!("point 27 x: {:?}", tr.iter().map(|f| f[27].0.round()).collect::<Vec<_>>());
        println!("visible at the end: {}", vis[T - 1].iter().filter(|&&v| v > 0.5).count());
        let (s, _) = swing(&tr, &vis, None);
        println!("swing: {:?}", s.iter().map(|x| (x * 10.0).round() / 10.0).collect::<Vec<_>>());
    }
}
