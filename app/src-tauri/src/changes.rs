//! 1.5.9 – the picture pass for steamygen Pro: how much the picture changes from frame to frame (steamygen finds the
//! cuts and the movement in it). FFmpeg reads the frames. Before, the window played the video at 4× and looked at what
//! the screen showed in time: on a slower screen that was 1 of 2 or 1 of 4 frames, the cuts were gone and the movement
//! read too high, so the same video got another script on another PC (found with the same clips on three PCs).
//! At most 30 frames per second of video: a 60 fps video and a 30 fps one are measured alike.
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

const W: usize = 32;
const H: usize = 18;

/// Cancel (pro_cancel sets it, every pass starts with it off)
pub static CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Changes {
    pub fps: f64,
    /// how long the video is
    pub dur_ms: f64,
    /// [ms between two frames, how much changed (0 … 255)]
    pub diffs: Vec<(f64, f64)>,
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

/// Frame after frame from `r` → the changes between them
fn read_changes(r: &mut impl Read, fps: f64, mut each: impl FnMut(usize) -> bool) -> Vec<(f64, f64)> {
    let (mut prev, mut buf, mut out) = (vec![], vec![0u8; W * H * 3], vec![]);
    let mut i = 0usize;
    while r.read_exact(&mut buf).is_ok() {
        if !prev.is_empty() { out.push(((i as f64 - 0.5) * 1000.0 / fps, (change(&prev, &buf) * 1000.0).round() / 1000.0)); }
        prev.clone_from(&buf);
        i += 1;
        if !each(i) { break; }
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

/// Read the whole video. `progress` gets 0 … 1.
pub fn pass(video: &str, ff: &Path, mut progress: impl FnMut(f64)) -> Result<Changes, String> {
    let (_, _, dur, vfps) = crate::watch::probe(ff, video).ok_or("ffmpeg couldn't read this video")?;
    let fps = vfps.clamp(5.0, 30.0);
    // fast_bilinear: as rough as the window's own small picture, which the limits for a cut and for movement were tuned
    // with (a smoother one gives lower numbers, and real cuts fell just under the limit)
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-i", video, "-an", "-vf", &format!("fps={fps},scale={W}:{H}:flags=fast_bilinear+accurate_rnd+bitexact,format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut so = std::io::BufReader::new(child.stdout.take().ok_or("no frames from ffmpeg")?);
    let total = (dur * fps).max(1.0);
    let diffs = read_changes(&mut so, fps, |n| {
        if n % 30 == 0 { progress((n as f64 / total).min(1.0)); }
        !CANCEL.load(Relaxed)
    });
    drop(so);
    if CANCEL.load(Relaxed) { let _ = child.kill(); let _ = child.wait(); return Err("cancelled".into()); }
    let ok = child.wait().map(|s| s.success()).unwrap_or(false);
    // a file that breaks off in the middle still gives what was read; nothing at all is an error
    if diffs.is_empty() { return Err("ffmpeg gave no frames".into()); }
    if !ok { log::warn!("[changes] ffmpeg stopped early, {} frames read", diffs.len() + 1); }
    let dur_ms = if dur > 0.0 { dur * 1000.0 } else { (diffs.len() + 1) as f64 * 1000.0 / fps };
    Ok(Changes { fps, dur_ms, diffs })
}

/// Read it, or take the kept result (one per video, beside the AI's look in "watch").
pub fn pass_kept(data: &Path, key: &str, video: &str, ff: &Path, progress: impl FnMut(f64)) -> Result<Changes, String> {
    use std::hash::{Hash, Hasher};
    CANCEL.store(false, Relaxed);
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let dir = data.join("watch");
    let kept = dir.join(format!("{:016x}-c1.json", hs.finish()));
    if let Some(c) = std::fs::read_to_string(&kept).ok().and_then(|s| serde_json::from_str(&s).ok()) { return Ok(c); }
    let c = pass(video, ff, progress)?;
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&kept, serde_json::to_string(&c).unwrap_or_default());
    Ok(c)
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
        let d = read_changes(&mut &film[..], 10.0, |n| { seen = n; true });
        assert_eq!(seen, 5);
        assert_eq!(d, vec![(50.0, 0.0), (150.0, 100.0), (250.0, 0.0), (350.0, 0.0)]);
        // half a frame at the end doesn't count, and Cancel stops it
        assert_eq!(read_changes(&mut &film[..film.len() - 7], 10.0, |_| true).len(), 3);
        assert_eq!(read_changes(&mut &film[..], 10.0, |n| n < 2).len(), 1);
    }

    /// dev check, with a real video: STEAMY_CLIPS=<folder> cargo test --lib changes_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn changes_real() {
        let Ok(dir) = std::env::var("STEAMY_CLIPS") else { return };
        let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
        for e in walk(Path::new(&dir)) {
            let t = std::time::Instant::now();
            let v = e.to_string_lossy().to_string();
            let a = pass(&v, &ff, |_| {}).expect("reads"); let s = t.elapsed().as_secs_f64();
            assert_eq!(a, pass(&v, &ff, |_| {}).expect("reads again"), "the same every time");
            let id = e.parent().and_then(|p| p.file_name()).unwrap_or_default().to_string_lossy().to_string();
            println!("{id}  {:.1} s, {:.2} fps, {} changes, last at {:.1} s, read in {s:.2} s", a.dur_ms / 1000.0, a.fps, a.diffs.len(), a.diffs.last().unwrap().0 / 1000.0);
        }
    }
    fn walk(d: &Path) -> Vec<std::path::PathBuf> {
        let mut v = vec![];
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() { v.extend(walk(&p)); } else if p.extension().is_some_and(|x| ["mp4", "mov", "webm", "mkv"].iter().any(|y| x.eq_ignore_ascii_case(y))) { v.push(p); }
        }
        v
    }
}
