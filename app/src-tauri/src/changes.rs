//! How much a video's picture changes, read by FFmpeg: where its cuts are, and whether it's a loop. Every frame of the video at its own
//! rate (1.151.0), each against the one about 1/30 s before, so a 60 fps video and a 30 fps one are measured alike.
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};

pub const W: usize = 32;
pub const H: usize = 18;

/// Where the picture jumps far more than in the half second around it: the cuts (ms), at the first picture of the new shot.
/// (1.199.0, TODO 302, the user on CLIP 0352: "the drops and cut hits are either delayed or come too late") Before, one limit for the whole
/// video (at least 28 of 255): a stretch of soft cuts, 18 to 27, had none at all, so no hit there knew about them
pub fn cuts_of(diffs: &[(f64, f64)]) -> Vec<f64> {
    if diffs.len() < 3 { return vec![]; }
    let mut out: Vec<f64> = vec![];
    let mut near: Vec<f64> = vec![];
    for i in 1..diffs.len() - 1 {
        let (t, v) = diffs[i];
        if v < 10.0 || v < diffs[i - 1].1 || v <= diffs[i + 1].1 && !(v == diffs[i + 1].1 && v > diffs[i - 1].1) { continue; }
        // what's usual here: half a second either side, without the jump itself
        let (a, b) = (diffs.partition_point(|d| d.0 < t - 500.0), diffs.partition_point(|d| d.0 <= t + 500.0));
        near.clear(); near.extend(diffs[a..b].iter().filter(|d| (d.0 - t).abs() > 85.0).map(|d| d.1)); near.sort_by(f64::total_cmp);
        if v <= near.get(near.len() / 2).copied().unwrap_or(0.0) * 3.5 + 4.0 { continue; }
        // (a jump shows in two or three looks: the first of them is it)
        let mut j = i; while j > 0 && diffs[j - 1].1 > v * 0.5 && t - diffs[j - 1].0 < 120.0 { j -= 1; }
        if out.last().is_none_or(|l| diffs[j].0 - l > 200.0) { out.push(diffs[j].0); }
    }
    out
}

/// (1.207.0, TODO 318, the user: "im VERY SURE it is recording fast cuts wrong. because i never feel them") `cuts_of` goes by how much changes,
/// and never takes two cuts within 0.2 s. On films put together from real pictures with known cuts it found all at 4 a second, half of them from
/// 5 a second on. `Fast` looks at every step from one frame to the next: is it another picture? The pattern of light and the edges both have to
/// be another one, and the steps around it calmer (wild movement: every step is like that). Brightness doesn't matter. Found: all, at 10 a second too
#[derive(Default)]
pub struct Fast { last: Option<(Vec<f32>, Vec<f32>, Vec<u8>)>, rows: Vec<(f32, f32, f32)> }
impl Fast {
    pub fn push(&mut self, p: &[u8]) {
        let grey: Vec<f32> = p.chunks_exact(3).map(|c| (c[0] as f32 + c[1] as f32 + c[2] as f32) / 3.0).collect();
        let edge: Vec<f32> = (0..(FH - 1) * (FW - 1)).map(|i| { let (x, y) = (i % (FW - 1), i / (FW - 1)); let g = |x: usize, y: usize| grey[y * FW + x]; (g(x, y + 1) - g(x, y)).abs() + (g(x + 1, y) - g(x, y)).abs() }).collect();
        // (the middle taken off, its length 1: then the same pattern gives 1, another one about 0)
        let even = |v: Vec<f32>| { let m = v.iter().sum::<f32>() / v.len() as f32; let l = v.iter().map(|x| (x - m) * (x - m)).sum::<f32>().sqrt() + 1e-3; v.into_iter().map(|x| (x - m) / l).collect::<Vec<f32>>() };
        let now = (even(grey), even(edge), p.to_vec());
        if let Some(was) = &self.last {
            let same = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(x, y)| x * y).sum::<f32>();
            let much = p.iter().zip(&was.2).map(|(a, b)| a.abs_diff(*b) as u32).sum::<u32>() as f32 / p.len() as f32;
            self.rows.push((same(&now.0, &was.0), same(&now.1, &was.1), much));
        }
        self.last = Some(now);
    }
    /// the cuts (ms), at the first picture of the new shot
    pub fn cuts(&self, fps: f64) -> Vec<f64> {
        let r = &self.rows; let mut out: Vec<f64> = vec![];
        for i in 1..r.len().saturating_sub(1) {
            let (g, e, much) = r[i];
            if much < 7.0 || g > 0.72 || e > 0.6 { continue; }
            let mut near: Vec<f32> = r[i.saturating_sub(6)..i].iter().chain(&r[i + 1..(i + 7).min(r.len())]).map(|x| x.0).collect(); near.sort_by(f32::total_cmp);
            let at = (near.len() - 1) as f32 * 0.7; let (k, part) = (at as usize, at.fract());
            let usual = near[k] + (near[(k + 1).min(near.len() - 1)] - near[k]) * part;
            if g > usual - 0.2 { continue; }
            let t = (i as f64 + 0.5) * 1000.0 / fps;
            if out.last().is_none_or(|l| t - l >= 45.0) { out.push(t); }
        }
        out
    }
}
/// `Fast` looks at 48×27 pictures, every dot the average of what it covers (the 32×18 ones skip most of the video's dots: anything fine that
/// moves flickers in them, 85 cuts too many on CLIP 0285). This hands each one to it and passes on every second or so dot of it as 32×18
const FW: usize = 48;
const FH: usize = 27;
struct Finer<'a, R: Read> { from: R, fast: &'a mut Fast, small: Vec<u8>, at: usize }
impl<R: Read> Read for Finer<'_, R> {
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        if self.at >= self.small.len() {
            let mut big = vec![0u8; FW * FH * 3]; if self.from.read_exact(&mut big).is_err() { return Ok(0); }
            self.small = (0..W * H).flat_map(|i| { let k = (i / W * FH / H * FW + i % W * FW / W) * 3; [big[k], big[k + 1], big[k + 2]] }).collect(); self.at = 0;
            self.fast.push(&big);
        }
        let n = out.len().min(self.small.len() - self.at); out[..n].copy_from_slice(&self.small[self.at..self.at + n]); self.at += n; Ok(n)
    }
}
/// Both finders together: every fast one, and what only the other one saw (blends of two to four pictures)
pub fn join(slow: &[f64], fast: &[f64]) -> Vec<f64> {
    let mut out = fast.to_vec();
    out.extend(slow.iter().filter(|q| { let i = fast.partition_point(|f| f < q); ![i.wrapping_sub(1), i].iter().any(|&k| fast.get(k).is_some_and(|f| (f - **q).abs() <= 90.0)) }));
    out.sort_by(f64::total_cmp); out
}

/// How much two 32×18 pictures differ, 0 … 255 (the middle counts double)
fn change(a: &[u8], b: &[u8]) -> f64 {
    let (mut s, mut w) = (0u32, 0u32);
    for (i, (p, q)) in a.chunks_exact(3).zip(b.chunks_exact(3)).enumerate() {
        let (x, y) = (i % W, i / W);
        let k = if (8..24).contains(&x) && (4..14).contains(&y) { 2 } else { 1 };
        s += k * p.iter().zip(q).map(|(c, d)| c.abs_diff(*d) as u32).sum::<u32>();
        w += k * 3;
    }
    if w == 0 { 0.0 } else { s as f64 / w as f64 }
}

/// Frame after frame from `r` → how much each differs from the one `back` before it. A cut then shows in `back` frames, the first of them
/// is it. `each` gets how many there were and the newest one (stop with false)
fn read_changes(r: &mut impl Read, fps: f64, back: usize, mut each: impl FnMut(usize, &[u8]) -> bool) -> Vec<(f64, f64)> {
    let (mut past, mut buf, mut out) = (std::collections::VecDeque::<Vec<u8>>::new(), vec![0u8; W * H * 3], vec![]);
    let mut i = 0usize;
    while r.read_exact(&mut buf).is_ok() {
        if let Some(was) = past.front() { out.push(((i as f64 - 0.5) * 1000.0 / fps, (change(was, &buf) * 1000.0).round() / 1000.0)); }
        if past.len() >= back.max(1) { past.pop_front(); }
        past.push_back(buf.clone());
        i += 1;
        if !each(i, &buf) { break; }
    }
    out
}

/// Does the last picture run into the first one – is it a loop? (1.14.0) The step from the last to the first is no bigger than the
/// steps between the pictures around it
pub fn runs_round(video: &str, ff: &Path, len_ms: f64) -> bool {
    let some = |from: f64| -> Vec<Vec<u8>> {
        let mut cmd = Command::new(ff);
        cmd.args(["-v", "error", "-ss", &format!("{:.3}", from / 1000.0), "-i", video, "-an", "-t", "0.6", "-vf", &format!("scale={W}:{H}:flags=fast_bilinear+accurate_rnd+bitexact,format=rgb24"), "-f", "rawvideo", "-"])
            .stdin(Stdio::null()).stderr(Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
        cmd.output().map(|o| o.stdout.chunks_exact(W * H * 3).map(|c| c.to_vec()).collect()).unwrap_or_default()
    };
    let (end, start) = (some(len_ms - 500.0), some(0.0));
    let (Some(l), Some(f)) = (end.last(), start.first()) else { return false };
    let usual = end.windows(2).chain(start.windows(2)).map(|w| change(&w[0], &w[1])).fold(0.0, f64::max);
    log::info!("[loop] seam {:.2}, usual up to {usual:.2}", change(l, f));
    change(l, f) <= (usual * 1.6).max(1.0)
}

/// A video's cuts (ms), read from the whole video. Beat uses it when its eyes don't look (they bring the cuts along).
#[cfg(test)]
pub fn cuts(video: &str, ff: &Path, gone: &dyn Fn() -> bool) -> Result<Vec<f64>, String> { cuts_told(video, ff, gone, &|_| {}) }
/// the same, and it says how far it is (0 … 1)
pub fn cuts_told(video: &str, ff: &Path, gone: &dyn Fn() -> bool, told: &dyn Fn(f64)) -> Result<Vec<f64>, String> { scan(video, ff, gone, told).map(|(slow, fast)| join(&slow, &fast)) }
/// (1.207.0) the same, apart: what `cuts_of` finds, what `Fast` finds. (1.208.0) `told` hears how far it is, 0 … 1
pub fn scan(video: &str, ff: &Path, gone: &dyn Fn() -> bool, told: &dyn Fn(f64)) -> Result<(Vec<f64>, Vec<f64>), String> {
    let (_, _, secs, vfps) = crate::gpu::probe(ff, video).ok_or("ffmpeg couldn't read this video")?;
    let fps = crate::vfps::own(Path::new(video), vfps); let all = secs * fps; let mut said = 0.0; let back = ((fps / 30.0).round() as usize).max(1);
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-hwaccel", "auto", "-i", video, "-an", "-vf", &format!("fps={},scale={FW}:{FH}:flags=area,format=rgb24", crate::vfps::rate(fps, 1)), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut so = std::io::BufReader::new(child.stdout.take().ok_or("no frames from ffmpeg")?);
    let mut fast = Fast::default();
    let diffs = read_changes(&mut Finer { from: &mut so, fast: &mut fast, small: vec![], at: 0 }, fps, back, |n, _| {
        if all > 0.0 { let p = (n as f64 / all).min(1.0); if p - said >= 0.01 { said = p; told(p); } }
        !gone()
    });
    drop(so);
    let _ = child.kill(); let _ = child.wait();
    if gone() { return Err("stopped".into()); }
    if diffs.is_empty() { return Err("ffmpeg gave no frames".into()); }
    Ok((cuts_of(&diffs), fast.cuts(fps)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(v: u8) -> Vec<u8> { vec![v; W * H * 3] }

    #[test]
    fn a_jump_in_the_picture_is_a_change_and_a_still_is_none() {
        assert_eq!(change(&frame(10), &frame(10)), 0.0);
        assert_eq!(change(&frame(0), &frame(255)), 255.0);
        // the middle counts double
        let (mut mid, mut edge) = (frame(0), frame(0));
        let at = |x: usize, y: usize| (y * W + x) * 3;
        for c in 0..3 { mid[at(16, 9) + c] = 200; edge[at(0, 0) + c] = 200; }
        let (m, e) = (change(&frame(0), &mid), change(&frame(0), &edge));
        assert!((m / e - 2.0).abs() < 1e-9, "{m} {e}");
    }

    #[test]
    fn every_frame_is_read_and_the_time_is_between_the_two_frames() {
        let film: Vec<u8> = [0u8, 0, 100, 100, 100].into_iter().flat_map(frame).collect();
        let mut seen = 0;
        let d = read_changes(&mut &film[..], 10.0, 1, |n, _| { seen = n; true });
        assert_eq!(seen, 5);
        assert_eq!(d, vec![(50.0, 0.0), (150.0, 100.0), (250.0, 0.0), (350.0, 0.0)]);
        // half a frame at the end doesn't count, and Cancel stops it
        assert_eq!(read_changes(&mut &film[..film.len() - 7], 10.0, 1, |_, _| true).len(), 3);
        assert_eq!(read_changes(&mut &film[..], 10.0, 1, |n, _| n < 2).len(), 1);
    }

    /// (1.207.0, TODO 318) another picture every 100 ms: every cut is found, where the older finder takes one in 0.2 s; one picture that moves,
    /// gets brighter or flickers is none
    #[test]
    fn fast_cuts_are_cuts() {
        // (soft shapes, another set for every n)
        let shot = |n: usize, x: f64, y: f64| -> [u8; 3] {
            let r = |k: usize| ((n * 6 + k + 1) as f64 * 78.233).sin() * 43_758.545_3 % 1.0;
            let v = (0..3).map(|k| (x * (0.25 + 0.35 * r(k)) + y * (0.3 + 0.4 * r(k + 3)) + 6.0 * r(k + 1)).sin()).sum::<f64>();
            [(120.0 + 33.0 * v) as u8, (110.0 + 30.0 * v) as u8, (100.0 + 28.0 * v) as u8]
        };
        let film = |f: &dyn Fn(usize) -> Vec<u8>| { let mut a = Fast::default(); for i in 0..300 { a.push(&f(i)); } a.cuts(30.0) };
        let fast = film(&|i| (0..FW * FH).flat_map(|k| shot(i / 3, (k % FW) as f64, (k / FW) as f64)).collect());
        let hit = (1..99).filter(|k| fast.iter().any(|t| (t - (*k as f64 * 100.0 - 16.7)).abs() < 1.0)).count();
        assert!(hit >= 88 && fast.len() < 100, "{hit} of 98, {} in all", fast.len());
        assert!(film(&|i| (0..FW * FH).flat_map(|k| shot(1, (k % FW) as f64 + i as f64 / 8.0, (k / FW) as f64)).collect()).len() < 3, "a slow pan");
        assert!(film(&|i| (0..FW * FH).flat_map(|k| shot(1, (k % FW) as f64, (k / FW) as f64).map(|v| (v as usize * (40 + i % 2 * 60) / 100) as u8)).collect()).is_empty(), "a flicker");
        assert_eq!(join(&[100.0, 500.0, 900.0], &[130.0, 210.0, 700.0]), [130.0, 210.0, 500.0, 700.0, 900.0]);
        assert_eq!(join(&[100.0], &[]), [100.0]);
    }

    /// (1.199.0, TODO 302) soft cuts in a calm stretch count, beside a wild part too; a pan, noise and a slow fade are none
    #[test]
    fn soft_cuts_are_cuts() {
        let film = |f: &dyn Fn(usize) -> f64| -> Vec<(f64, f64)> { (0..600).map(|i| (i as f64 * 1000.0 / 60.0, f(i))).collect() };
        let soft = film(&|i| if i > 400 { 60.0 * (i % 2) as f64 } else if [120, 121, 300, 301].contains(&i) { 20.0 } else { 1.5 });
        let c = cuts_of(&soft); assert_eq!(c.iter().filter(|t| **t < 6000.0).map(|t| t.round()).collect::<Vec<_>>(), [2000.0, 5000.0]);
        assert!(cuts_of(&film(&|i| 12.0 + (i % 3) as f64)).is_empty(), "a pan");
        assert!(cuts_of(&film(&|i| 9.0 * (1.0 + (i as f64 / 40.0).sin()))).is_empty(), "slow fades");
        assert!(cuts_of(&film(&|i| (i % 5) as f64)).is_empty(), "noise");
    }
}
