//! (1.115.0, TODO 132) A cockhero's beat bar: where it is and every beat on it.
//! The user, 2026-12-15: "check out clip 324. It's a cockhero with two things: a noticable sound per hit and a visual
//! representation of it" → "A B C and D … What if we have this be a whole extra feature with its own script? … call it
//! steamyheroscript". Learned on CLIP 324: dots of one bright colour slide at a steady speed along a strip into a ring;
//! a dot in the ring is a beat. The hit sound was buried under the music (from the sound alone only a quarter of the
//! beats), so the picture leads. 1) a scan finds the strip: a row where vivid dots move sideways frame after frame,
//! 2) one line through it at the video's own rate gives every dot's place, 3) a dot's arrival in the ring = a beat.
//! (1.116.0, TODO 133) Nothing is looked for by itself any more. CLIP 195's white dots were missed, and the user, 2026-12-15:
//! "There are a billion variations of cock hero bars" → "What if the area inside the ai look dot is all it sees to register a
//! burst?" → "no automatic. I think it's a waste of usage. Have the user place the dot, and then we can see for ourself if it is
//! correct, maybe even be able to shift the whole script time line to match the cockhero". So: the user places the dot on the
//! ring, Hero reads only inside it, and every burst there (a dot arriving, a flash) is a beat. Any bar, any colour, any way.
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};

/// what the reader found
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Bar {
    /// every beat (ms)
    pub beats: Vec<f64>,
    /// stretches without dots (ms from, ms to): the video wants a rest
    pub rests: Vec<(f64, f64)>,
    /// the dot the user placed, as parts of the picture, 0 … 1 (for the AI view's blink)
    pub x: f64, pub y: f64,
    /// (older reads: the dots' colour)
    #[serde(default)]
    pub rgb: [u8; 3],
    /// (1.117.0) the user's dots when the bar moves: each from its time on (ms), for the AI view's blink
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<Part>,
    /// (1.119.2) only while reading: per second of the part, how strongly the lane saw a dot on its way (none: no lane)
    #[serde(skip)]
    pub seen: Vec<f64>,
    /// (1.151.0) the tape knew this video's dot: `beats` are its dots, all of them and nothing else. Nothing takes one out by itself
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub strong: bool,
}
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct Part { pub from: f64, pub x: f64, pub y: f64, pub size: f64 }

/// the dot the user places on the ring: its middle as parts of the picture, its size as a part of the picture's height
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Spot { pub x: f64, pub y: f64, pub size: f64,
    /// (1.118.4, B2) where the dots come from, as parts of the picture: Hero follows them along this lane into the ring
    #[serde(default, skip_serializing_if = "Option::is_none")] pub lane: Option<(f64, f64)> }

const SQ: usize = 16;   // the dot is read as SQ × SQ pixels

fn hide(c: &mut Command) { #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000 | 0x0000_4000); } let _ = c; }

/// (1.150.5, the user: "Make sure the videos are sampled at the same fps the video actually is") the video's size, length and its own frame
/// rate, exactly: from the file itself (23.976… = 24000/1001; ffmpeg's report says 23.98, 0.1 s off after ten minutes)
fn about(ff: &Path, video: &Path) -> Option<(u32, u32, f64, f64)> {
    let (w, h, dur, fps) = crate::gpu::probe(ff, &video.to_string_lossy())?;
    Some((w, h, dur, crate::vfps::own(video, fps)))
}
/// `fps`: the video's own rate (`about`). ffmpeg hands the frames over at exactly that rate, so frame i is at i / fps also in a video
/// whose frames come unevenly
fn frames(ff: &Path, video: &Path, fps: f64, from: f64, len: Option<f64>, vf: &str, size: usize, mut each: impl FnMut(&[u8]) -> bool) {
    let vf = &format!("fps={},{vf}", crate::vfps::rate(fps, 1));
    let mut c = Command::new(ff);
    c.args(["-v", "error"]);
    if from > 0.0 { c.args(["-ss", &format!("{:.3}", from / 1000.0)]); }   // (1.117.0: one part of the video, from one dot to the next)
    if let Some(l) = len { c.args(["-t", &format!("{:.3}", l / 1000.0)]); }
    c.arg("-i").arg(video).args(["-an", "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
        .stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null());
    hide(&mut c);
    let Ok(mut ch) = c.spawn() else { return };
    let Some(mut so) = ch.stdout.take() else { return };
    let mut buf = vec![0u8; size];
    while so.read_exact(&mut buf).is_ok() { if !each(&buf) { break; } }
    let _ = ch.kill(); let _ = ch.wait();
}

/// what happens inside the dot, frame by frame (1.116.3, the user on CLIP 195: "It should be waaaaaaaaaaaay more accurate. Im okay with
/// waiting a bit longer"): every pixel inside the dot against what that pixel shows a moment later (the middle of 0.15–0.5 s on),
/// when the dot has passed and the background is back. A dot arriving stands out from it; the picture going back to normal
/// doesn't (1.116.0 counted that too), and a cut doesn't either: after it the picture stays. Per pixel, so a small dot inside a big
/// ring isn't thinned out by the rest of it. Before: the middle colour against 0.12 s on both sides, which ran CLIP 195's dots,
/// 165 ms apart, into each other
fn bursts(fr: &[Vec<u8>], fps: f64) -> Vec<f64> {
    let c = (SQ as f64 - 1.0) / 2.0;
    let inner: Vec<usize> = (0..SQ * SQ).filter(|&q| { let (x, y) = ((q % SQ) as f64 - c, (q / SQ) as f64 - c); (x * x + y * y).sqrt() <= 0.5 * SQ as f64 }).collect();
    bursts_of(fr, fps, &inner)
}
/// (1.128.0, TODO 176, research 7) the same for a thin ring around the dot, read from a crop twice as big (2·SQ across): what
/// changes there too (a flash, a moving background) is the picture, not a dot. Measured first: only with STEAMY_HERO_RING
fn ring_bursts(fr: &[Vec<u8>], fps: f64) -> Vec<f64> {
    let side = 2 * SQ; let c = (side as f64 - 1.0) / 2.0;
    let px: Vec<usize> = (0..side * side).filter(|&q| { let (x, y) = ((q % side) as f64 - c, (q / side) as f64 - c); let d = (x * x + y * y).sqrt(); d >= 0.7 * SQ as f64 && d <= 0.95 * SQ as f64 }).collect();
    bursts_of(fr, fps, &px)
}
fn bursts_of(fr: &[Vec<u8>], fps: f64, inner: &[usize]) -> Vec<f64> {
    let n = fr.len();
    let (f0, f2) = (((0.15 * fps).round() as usize).max(2), ((0.5 * fps).round() as usize).max(4));
    const PACK: usize = 600;
    many(n.div_ceil(PACK), |p| { let mut col = vec![0u8; f2 - f0 + 1]; (p * PACK..((p + 1) * PACK).min(n)).map(|i| {
        if i + f2 >= n { return 0.0; }
        let mut s = 0.0;
        for &q in inner {
            let mut d2 = 0.0;
            for ch in 0..3 {
                let at = q * 3 + ch;
                for (k, v) in col.iter_mut().enumerate() { *v = fr[i + f0 + k][at]; }
                col.sort_unstable();
                let bg = col[col.len() / 2] as f64;
                d2 += (fr[i][at] as f64 - bg).powi(2);
            }
            s += (d2 / 3.0).sqrt();
        }
        s / inner.len() as f64
    }).collect::<Vec<f64>>() }, |_| {}).concat()
}

/// (1.176.0, the user on CLIP 0554, 17 min: "The loading is stuck") the same sums for 0 … n-1, several at once, in their order. After the last
/// picture Hero calculated for minutes on one core. `tick` hears how many are done (on the caller's thread)
fn many<T: Send>(n: usize, f: impl Fn(usize) -> T + Sync, mut tick: impl FnMut(usize)) -> Vec<T> {
    use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
    let at = AtomicUsize::new(0); let k = (std::thread::available_parallelism().map_or(4, |n| n.get()) / 2).clamp(1, 12).min(n.max(1));
    let (tx, rx) = std::sync::mpsc::channel::<(usize, T)>();
    let mut out: Vec<Option<T>> = (0..n).map(|_| None).collect();
    std::thread::scope(|sc| {
        for _ in 0..k { let (tx, at, f) = (tx.clone(), &at, &f); sc.spawn(move || loop { let i = at.fetch_add(1, SeqCst); if i >= n || tx.send((i, f(i))).is_err() { break; } }); }
        drop(tx);
        for (c, (i, v)) in rx.iter().enumerate() { out[i] = Some(v); tick(c + 1); }
    });
    out.into_iter().flatten().collect()
}

/// the beats inside the dot: each burst's top, never two closer than 120 ms
/// (1.116.4, the user: "stopping doesnt stop it instantly") Cancel counts this up, and a read that sees it change stops at its next frame
pub static RUN: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
pub fn stop() { RUN.fetch_add(1, std::sync::atomic::Ordering::SeqCst); }
/// `from` / `len` (ms): only that part of the video (1.117.0: a dot per part, the bar moves); the beats and rests come back in the video's own time
pub fn read(ff: &Path, video: &Path, spot: Spot, from: f64, len: Option<f64>, mut told: impl FnMut(f64)) -> Option<Bar> {
    if let Some(l) = spot.lane {
        // (1.118.4) the lane leads, the ring alone only fills where the lane found nothing (a dot that changes speed or shape, a lane
        // hidden for a while): measured on the user's clips 0499, 0501, 0502, 0504, 0507, 0508
        // (1.120.0, the user: "steaming loading % is very quick at the beginning but then gets stuck at around 92 - 94%") two reads
        // of the same part: the ring's is the first half of the bar, the lane's the second
        let all = len.map(|l| l / 1000.0).or_else(|| crate::gpu::probe(ff, &video.to_string_lossy()).map(|p| (p.2 - from / 1000.0).max(1.0))).unwrap_or(0.0);
        // (1.176.0) three passes over the pictures, and the sums between them: ring a quarter, the lane the rest (`lane::read` says how far, 0 … 1)
        let ring = ring(ff, video, spot, from, len, &mut |x| told(x * 0.25)); told(all * 0.25);
        let lane = lane::read(ff, video, spot, l, from, len, &ring.as_ref().map_or(vec![], |b| b.beats.iter().map(|x| x - from).collect()), all, |x| told(all * (0.25 + x * 0.75)));
        return match (lane, ring) {
            (Some(a), _) if a.strong => Some(a),
            (Some(mut a), Some(b)) => { a.beats = lane::fill(&a.beats, &b.beats, &a.seen, from); let rel: Vec<f64> = a.beats.iter().map(|t| t - from).collect(); let end = len.unwrap_or_else(|| rel.last().copied().unwrap_or(0.0) + 2000.0); a.rests = rests(&rel, end).into_iter().map(|(x, y)| (x + from, y + from)).collect(); a.rgb = b.rgb; a.parts = b.parts; Some(a) }
            (a, b) => a.or(b),
        };
    }
    ring(ff, video, spot, from, len, &mut told)
}

/// the ring alone (all of Hero before 1.119.0)
fn ring(ff: &Path, video: &Path, spot: Spot, from: f64, len: Option<f64>, told: &mut dyn FnMut(f64)) -> Option<Bar> {
    let run = RUN.load(std::sync::atomic::Ordering::SeqCst);
    let gone = || RUN.load(std::sync::atomic::Ordering::SeqCst) != run;
    let (w, h, _, fps) = about(ff, video)?;
    let s = ((spot.size * h as f64).round() as u32).clamp(4, w.min(h));
    let x0 = ((spot.x * w as f64) as u32).saturating_sub(s / 2).min(w - s);
    let y0 = ((spot.y * h as f64) as u32).saturating_sub(s / 2).min(h - s);
    let mut fr: Vec<Vec<u8>> = vec![];
    frames(ff, video, fps, from, len, &format!("crop={s}:{s}:{x0}:{y0},scale={SQ}:{SQ}:flags=area"), SQ * SQ * 3, |f| {
        fr.push(f.to_vec());
        if fr.len() % 600 == 0 { told(fr.len() as f64 / fps); }
        !gone()
    });
    if gone() { return None; }
    let n = fr.len(); if n < (fps * 5.0) as usize { return None; }
    let mut d = bursts(&fr, fps);
    if std::env::var("STEAMY_HERO_RING").is_ok() {
        let s2 = (s * 2).min(w.min(h)); let (x2, y2) = (((spot.x * w as f64) as u32).saturating_sub(s2 / 2).min(w - s2), ((spot.y * h as f64) as u32).saturating_sub(s2 / 2).min(h - s2));
        let mut f2: Vec<Vec<u8>> = vec![];
        frames(ff, video, fps, from, len, &format!("crop={s2}:{s2}:{x2}:{y2},scale={}:{}:flags=area", 2 * SQ, 2 * SQ), 4 * SQ * SQ * 3, |f| { f2.push(f.to_vec()); !gone() });
        let r = ring_bursts(&f2, fps);
        for (i, x) in d.iter_mut().enumerate() { *x = (*x - r.get(i).copied().unwrap_or(0.0)).max(0.0); }
    }
    // a burst: well above the dot's quiet moments around then (its quieter quarter over ±2 s), so a busy scene behind the
    // ring doesn't hide the quiet ones, and bursts every 0.4 s don't lift the bar over themselves (CLIP 194)
    let k2 = (2.0 * fps) as usize;
    let thr: Vec<f64> = (0..n).map(|i| {
        let (a, b) = (i.saturating_sub(k2), (i + k2 + 1).min(n));
        let mut q: Vec<f64> = (a..b).step_by(2).map(|j| d[j]).collect(); q.sort_by(f64::total_cmp);
        q[q.len() / 4] + 15.0
    }).collect();
    let gap = ((0.1 * fps).round() as usize).max(1);   // (1.116.3: 0.12 s before; CLIP 195's dots come every 165 ms)
    let mut beats = vec![];
    for i in 0..n {
        if d[i] < thr[i] { continue; }
        let (a, b) = (i.saturating_sub(gap), (i + gap + 1).min(n));
        if (a..b).all(|j| d[j] < d[i] || (d[j] == d[i] && j >= i)) { beats.push(i as f64 / fps * 1000.0); }
    }
    if beats.len() < 8 { return None; }
    let beats = looked(&fr, fps, &beats);
    if beats.len() < 8 { return None; }
    let dur = n as f64 / fps * 1000.0;
    let rs = rests(&beats, dur).into_iter().map(|(a, b)| (a + from, b + from)).collect();
    Some(Bar { rests: rs, beats: beats.into_iter().map(|b| b + from).collect(), x: spot.x, y: spot.y, rgb: [0; 3], parts: vec![], seen: vec![], strong: false })
}

/// (1.117.10, the user on CLIP 195: "still a miss" at 1:27 and 1:43, "why does it show two lines for one burst?") the beat's look is
/// learned per stretch of about 10 s, not once for the whole part: behind a see-through ring the picture changes with every scene,
/// so one look for all of it lost real beats where the scene was different. Then never two beats closer than 140 ms
/// (a burst read twice); of two, the first stays (the ring fills the moment it's hit)
fn looked(fr: &[Vec<u8>], fps: f64, first: &[f64]) -> Vec<f64> {
    let n = fr.len(); let win = ((10.0 * fps) as usize).max(1); let pad = fps.round() as usize;
    // (a stretch where the dots come nonstop, CLIP 195 at 1:42: the first read finds nothing there to learn from, as a dot is
    // always in the ring; the look learned from the whole part reads it)
    let all = by_look(fr, fps, first).filter(|v| !v.is_empty());
    let mut out = vec![];
    let mut a = 0;
    while a < n {
        let b = if n - a < win * 3 / 2 { n } else { a + win };
        let (t0, t1) = (a as f64 / fps * 1000.0, b as f64 / fps * 1000.0);
        // (1.118.1, the user on CLIP 0502: "still missing many of the cock hero strokes") each stretch is read with 1 s more on
        // both sides and keeps only its own beats: a beat on a stretch's last frame (0:10, 0:40, 1:10 …) was never a beat before
        let (pa, pb) = (a.saturating_sub(pad), (b + pad).min(n));
        let pt0 = pa as f64 / fps * 1000.0;
        let mine: Vec<f64> = first.iter().filter(|t| **t >= pt0 && **t < pb as f64 / fps * 1000.0).map(|t| t - pt0).collect();
        let got: Vec<f64> = if mine.iter().filter(|t| **t + pt0 >= t0 && **t + pt0 < t1).count() >= 6 {
                by_look(&fr[pa..pb], fps, &mine).unwrap_or(mine).into_iter().map(|t| t + pt0).collect()   // (Some(empty) = no bar here: nothing)
            } else if let Some(g) = &all { g.clone() } else { mine.into_iter().map(|t| t + pt0).collect() };
        out.extend(got.into_iter().filter(|t| *t >= t0 && *t < t1));
        a = b;
    }
    out.sort_by(f64::total_cmp);
    // …and so does a stretch inside a window that found nothing for 1.5 s while the whole part's look sees beats there
    if let Some(g) = &all {
        let edges: Vec<f64> = std::iter::once(0.0).chain(out.iter().copied()).chain(std::iter::once(n as f64 / fps * 1000.0)).collect();
        let mut fill: Vec<f64> = edges.windows(2).filter(|w| w[1] - w[0] > 1500.0).flat_map(|w| g.iter().copied().filter(move |t| *t > w[0] + 100.0 && *t < w[1] - 100.0)).collect();
        // (1.118.1, CLIP 0502 at 0:30.6 and 2:49.3: the stretch's own look missed a clear hit the whole part's look sees) a beat of
        // the whole part's look that's well away from every beat found (200 ms) is one too
        let more: Vec<f64> = g.iter().copied().filter(|t| out.iter().all(|o| (o - t).abs() > 200.0)).collect();
        if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("ADDED {} {:?}", more.len(), more.iter().map(|t| (t / 10.0).round() / 100.0).collect::<Vec<_>>()); }
        fill.extend(more);
        out.extend(fill); out.sort_by(f64::total_cmp);
    }
    let min = 140.0;   // (the ring stays filled a few frames: CLIP 195's pairs 110–130 ms apart, its beats 165 ms and more; not by the usual gap, that ate CLIP 324's fast beats)
    let mut kept: Vec<f64> = vec![];
    for t in out { if kept.last().map_or(true, |l| t - l >= min) { kept.push(t); } }
    kept
}

/// (1.116.3) The second look, the exact one: what the dot looks like on a beat, learned from the bursts found first (each pixel's
/// middle colour over them; CLIP 195: the ring filled solid white), the pixels that are always alike on a beat counting most
/// (the ring and its fill, not the picture behind it). Then every frame is measured against that look: a beat is where a
/// run of frames looks like it, at the run's first frame (the ring fills the moment it's hit), and never two within 0.1 s.
/// A dot sliding through with a gap around it, or the picture behind, doesn't look like it, so it doesn't count
fn by_look(fr: &[Vec<u8>], fps: f64, first: &[f64]) -> Option<Vec<f64>> {
    let n = fr.len(); let len = fr.first()?.len();
    let mut at: Vec<usize> = first.iter().map(|t| ((t / 1000.0 * fps).round() as usize).min(n - 1)).collect();
    let mut look = vec![0f64; len]; let mut weight = vec![1f64; len];
    let mut col: Vec<u8> = Vec::with_capacity(at.len());
    let reach = ((0.1 * fps).round() as usize).max(1);
    let distf = |f: &[u8], look: &[f64], weight: &[f64]| { let ws: f64 = weight.iter().sum(); f.iter().zip(look).zip(weight).map(|((&v, m), w)| (v as f64 - m).abs() * w).sum::<f64>() / ws };
    // the first read is a frame or two off here and there: each beat moves to the frame nearby that's most like the others,
    // and the look gets sharper each round
    for round in 0..4 {
        for q in 0..len {
            col.clear(); col.extend(at.iter().map(|&i| fr[i][q])); col.sort_unstable();
            let m = col[col.len() / 2] as f64;
            let mut dev: Vec<f64> = col.iter().map(|&v| (v as f64 - m).abs()).collect(); dev.sort_by(f64::total_cmp);
            look[q] = m; weight[q] = if round == 0 { 1.0 } else { 1.0 / (dev[dev.len() / 2] + 6.0) };
        }
        for a in at.iter_mut() {
            let (lo, hi) = (a.saturating_sub(reach), (*a + reach).min(n - 1));
            *a = (lo..=hi).min_by(|&x, &y| distf(&fr[x], &look, &weight).total_cmp(&distf(&fr[y], &look, &weight))).unwrap_or(*a);
        }
    }
    let dist: Vec<f64> = fr.iter().map(|f| distf(f, &look, &weight)).collect();
    // how alike is alike: between the beats' own distance and the usual frame's
    let mut on: Vec<f64> = at.iter().map(|&i| dist[i]).collect(); on.sort_by(f64::total_cmp);
    let mut all = dist.clone(); all.sort_by(f64::total_cmp);
    let (near, usual) = (on[on.len() / 2], all[all.len() / 2]);
    if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("near {near:.1} usual {usual:.1} first {}", first.len()); }
    if usual <= near { return None; }
    // (1.117.3) no bar in the dot: its "beats" don't look alike, in plain colour values (a bar: 0.1 to 7.6, CLIP 195 both dots, 324;
    // the picture where there's no bar: 19 to 32). 1.117.0 went by near against usual, and lost the user's second dot on CLIP 195 at
    // 1:02.7, where the bar is real but hardly stands out (near 7.6, usual 18.7)
    const ALIKE: f64 = 14.0;
    if near > ALIKE { return Some(vec![]); }   // the beat's look is nothing special here: keep the first read
    // (1.117.0, the user: "once there is nothing to track for the ball it sometimes puts out wrong bursts when the pattern matches
    // slightly") a real beat looks just like the look (CLIP 195: all of them within 0.05 of the way to the usual frame; once the bar has
    // moved away from the dot after 1:14, 0.18 to 0.49; CLIP 324: all 0; CLIP 194: 114 over 0.15, 70 of them on no handmade stroke)
    // (1.117.3) back to the middle of the way (0.15 in 1.117.0 lost real beats: 200 instead of about 260 in CLIP 195's first minute),
    // never further than ALIKE (or twice the beats' own) from the look: where the bar has gone the frames are 15 to 28 off
    let thr = (near + (usual - near) * 0.5).min(ALIKE.max(near * 2.0));
    // a beat: the frame most like the look within 0.1 s on each side, clearly more alike than just around it (CLIP 195: the
    // dot centred in the ring, one frame before the fill, every 5 to 6 frames; the frames between look nearly as alike), then
    // between frames by the curve through it and its neighbours
    let gap = ((0.1 * fps).round() as usize).max(1);
    let deep = ((usual - near) * 0.1).max(2.0);
    let mut out = vec![];
    for i in 1..n.saturating_sub(1) {
        if dist[i] > thr { continue; }
        let (a, b) = (i.saturating_sub(gap), (i + gap).min(n - 1));
        if !(a..=b).all(|j| dist[j] > dist[i] || (dist[j] == dist[i] && j >= i)) { continue; }
        let side = |r: std::ops::RangeInclusive<usize>| r.map(|j| dist[j]).fold(0.0, f64::max);
        if side(a..=i).min(side(i..=b)) - dist[i] < deep { continue; }
        // (1.118.2, the user on CLIP 0508 from 0:31: "my gush2 starts to scramble the hits") a ring that stays filled for a few
        // frames (0508: solid red for 5 frames) looks alike in every one of them, and the most alike was any of them: the beats
        // wobbled by up to 130 ms (gaps 419 / 547 / 467 for a steady bar). The beat is the fill's first frame: back while the
        // frame before looks as much like the look (within `deep`), at most 0.25 s
        let (top, floor, back) = (i, dist[i] + deep, ((0.25 * fps) as usize).max(1));
        let last = out.last().map_or(0, |t: &f64| (t / 1000.0 * fps).ceil() as usize);
        let mut j = i;
        while j > 1 && j - 1 > last && top - (j - 1) <= back && dist[j - 1] <= floor { j -= 1; }
        if j < top { out.push(j as f64 / fps * 1000.0); continue; }
        let (l, c, r) = (dist[i - 1], dist[i], dist[i + 1]);
        let x = ((l - r) / (2.0 * (l - 2.0 * c + r)).max(1e-6)).clamp(-0.5, 0.5);
        out.push((i as f64 + x) / fps * 1000.0);
    }
    Some(out)
}

// (until 1.174.2 `scout`, `lane::find` and `lane::which` looked for the bar by themselves. The user, 2026-12-23: "the automatic detection is not good a needs to go")
/// (1.150.5, the user on CLIP 0488: "The heroscript completely broke") which gaps between beats belong to a slow, even beat: at most 3 s,
/// and at least three alike (within 15 %) in a row. The usual gap is the whole video's (0488: 0.47 s), so its calm parts with a beat every
/// 1.9 s were taken for strays between rests, and every one of their beats went
pub fn slow_beat(beats: &[f64]) -> Vec<bool> {
    let g: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).collect();
    let mut out = vec![false; g.len()];
    for i in 0..g.len().saturating_sub(2) {
        let m = (g[i] + g[i + 1] + g[i + 2]) / 3.0;
        if m <= 3000.0 && g[i..i + 3].iter().all(|x| (x / m - 1.0).abs() <= 0.15) { out[i..i + 3].fill(true); }
    }
    out
}

/// stretches without beats: more than 1.5 s, and more than 2.5 of the usual gaps; also before the first and after the last
pub fn rests(beats: &[f64], dur: f64) -> Vec<(f64, f64)> {
    let mut g: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp);
    let usual = g.get(g.len() / 2).copied().unwrap_or(500.0);
    let long = (2.5 * usual).max(1500.0);
    let mut r = vec![];
    if beats.first().is_some_and(|&b| b > long) { r.push((0.0, beats[0] - usual / 2.0)); }
    let slow = slow_beat(beats);
    for (i, w) in beats.windows(2).enumerate() { if w[1] - w[0] > long && !slow[i] { r.push((w[0] + usual / 2.0, w[1] - usual / 2.0)); } }
    if beats.last().is_some_and(|&b| dur - b > long) { r.push((beats[beats.len() - 1] + usual / 2.0, dur)); }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_bar_that_moves_every_other_frame() {
        // a blob every 160 points, 4 points a frame at 60 fps; then the same bar drawn only on every other frame
        let row = |f: usize| -> Vec<[u8; 3]> { (0..320).map(|s| { let x = (s as f64 + f as f64 * 4.0).rem_euclid(160.0); if x < 24.0 { [200, 20, 170] } else { [0, 0, 0] } }).collect() };
        let smooth: Vec<_> = (0..600).map(row).collect(); let held: Vec<_> = (0..600).map(|f| row(f / 2 * 2)).collect();
        for r in [&smooth, &held] { let v = lane::speed_test(r, 60.0); assert!((v - 4.0).abs() < 0.12, "speed {v}"); }
    }
    #[test]
    fn a_stretch_unlike_the_others_is_looked_at_twice() {
        // CLIP 0477: 5.81 all through, the picture's 18.04 from 0:56 to 1:04
        let l = lane::usual_test(&[(0, 5.81), (0, 5.81), (1, 18.04), (0, 5.81)]);
        assert_eq!(l, [(0, 0, 5.81), (240, 0, 5.81), (480, 1, 18.04), (480, 0, 5.81), (720, 0, 5.81)]);
        // all alike, or no speed of the whole video: as it was
        assert_eq!(lane::usual_test(&[(0, 5.0); 5]).len(), 5); assert_eq!(lane::usual_test(&[(0, 5.0), (0, 7.0), (1, 9.0), (0, 11.0)]).len(), 4);
    }
    #[test]
    fn an_even_rhythm_is_even() {
        // beats every 477 ms, seen on frames 33.3 ms apart; then a jump to half the gap, which stays where it is
        let f = 1000.0 / 30.0; let mut b: Vec<f64> = (0..20).map(|k| (k as f64 * 477.0 / f).round() * f).collect();
        let x = b[19]; b.extend((1..12).map(|k| x + (k as f64 * 238.5 / f).round() * f));
        let s = lane::straight(&b, f); let g: Vec<f64> = s.windows(2).map(|w| w[1] - w[0]).collect();
        assert!(g[3..16].iter().all(|g| (g - 477.0).abs() <= 11.0), "{g:?}"); assert!(s.windows(2).all(|w| w[1] > w[0]) && s.iter().zip(&b).all(|(x, y)| (x - y).abs() <= 27.0));
        let odd = [0.0, 400.0, 950.0, 1200.0, 1900.0, 2100.0]; assert_eq!(lane::straight(&odd, f), odd);
    }
    #[test]
    fn a_slow_even_beat_is_no_rest() {
        // CLIP 0488: 28 beats 1.917 s apart, then 0.479 s apart; two flashes far apart later stay strays
        let mut b: Vec<f64> = (0..28).map(|k| 83.0 + k as f64 * 1917.0).collect();
        let fast = b[27] + 479.0; b.extend((0..80).map(|k| fast + k as f64 * 479.0));
        let end = *b.last().unwrap(); b.extend([end + 9000.0, end + 11000.0]);
        let r = rests(&b, end + 12000.0);
        assert_eq!(r.len(), 2, "{r:?}"); assert!(r[0].0 > end);
        let kept = crate::autoscript::no_lone_beats(&b);
        assert_eq!(kept.len(), 108, "the slow beats stay, the two flashes go");
    }
    #[test]
    fn rests_where_the_dots_stop() {
        let mut b: Vec<f64> = (0..40).map(|k| 6000.0 + k as f64 * 467.0).collect();
        b.extend((0..40).map(|k| 30000.0 + k as f64 * 467.0));
        let r = rests(&b, 60000.0);
        assert_eq!(r.len(), 3, "{r:?}");
        assert!(r[0].0 == 0.0 && r[1].0 > b[39] && r[1].1 < 30000.0 && r[2].1 == 60000.0);
    }
    /// STEAMY_VIDEO=<a cockhero> STEAMY_SPOT="x,y,size" cargo test --lib a_cockheros_bar -- --ignored --nocapture
    #[test] #[ignore]
    fn a_cockheros_bar() {
        let v = std::env::var("STEAMY_VIDEO").expect("STEAMY_VIDEO");
        let ff = std::env::var("STEAMY_FFMPEG").map(std::path::PathBuf::from).ok().or_else(|| crate::ffmpeg::find(&crate::store::data_dir())).expect("ffmpeg");
        let t = std::time::Instant::now();
        let s: Vec<f64> = std::env::var("STEAMY_SPOT").expect("STEAMY_SPOT").split(',').map(|x| x.trim().parse().unwrap()).collect();
        let b = read(&ff, Path::new(&v), Spot { x: s[0], y: s[1], size: s[2], lane: (s.len() >= 5).then(|| (s[3], s[4])) }, std::env::var("STEAMY_FROM").ok().and_then(|x| x.parse().ok()).unwrap_or(0.0), std::env::var("STEAMY_LEN").ok().and_then(|x| x.parse().ok()), |_| {}).expect("a bar");
        let mut g: Vec<f64> = b.beats.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp);
        println!("{} beats, usual gap {:.0} ms, rests {:?}, first {:?}, {:.0} s", b.beats.len(), g[g.len() / 2], b.rests, b.beats.iter().take(8).map(|x| *x as i64).collect::<Vec<_>>(), t.elapsed().as_secs_f64());
        if let Ok(o) = std::env::var("STEAMY_BAR_OUT") { std::fs::write(o, serde_json::to_string(&b).unwrap()).unwrap(); }
        if std::env::var("STEAMY_NO_SCRIPT").is_ok() { return; }
        // the script: hits on the dots, quiet in the rests
        let env = crate::decode::envelope(&v, |_| {}).expect("sound");
        let p = crate::autoscript::AutoParams { toy: "vibrate".into(), shape: "rhythm".into(), sensitivity: 1.0, density: 1.0, depth: 1.0, freq_lo: 20.0, freq_hi: 200.0, auto_recipe: "auto".into(), bar: Some(b.clone()), ..Default::default() };
        let (pts, note, _) = crate::autoscript::generate_with_note(&env, &p);
        let peaks: Vec<f64> = (1..pts.len().saturating_sub(1)).filter(|&i| pts[i].1 >= 40.0 && pts[i].1 >= pts[i - 1].1 && pts[i].1 > pts[i + 1].1).map(|i| pts[i].0).collect();
        let on = peaks.iter().filter(|t| b.beats.iter().any(|x| (x - *t).abs() < 120.0)).count();
        let loud = pts.iter().filter(|q| q.1 > 0.0 && b.rests.iter().any(|r| q.0 > r.0 + 50.0 && q.0 < r.1 - 50.0)).count();
        let offs: Vec<i64> = peaks.iter().take(12).map(|t| { let x = b.beats.iter().copied().min_by(|a, c| (a - t).abs().total_cmp(&(c - t).abs())).unwrap(); (t - x) as i64 }).collect();
        println!("note '{note}' · {} points, {} peaks, {on} on a dot, {loud} loud in rests, first offsets {offs:?}, round {}", pts.len(), peaks.len(), env.round);
    }
}

/// (1.118.4, B2: the user picked "A + B2" after "We need a more rebust system. Please research.") Hero follows the dots along their lane.
/// Inside the ring alone a scene cut, a flash or a changing picture looked like a beat or hid one (CLIP 0504 at 1:38, 0501's cuts every
/// 0.4 s, 0507's blob). What never changes: the dot slides at a steady speed along its lane into the ring. So the lane (from the ring to
/// where the user says the dots come from) is read as one line per frame; stacked over time every dot draws a straight slanted stripe,
/// and where a stripe meets the ring is the beat. Each dot is seen on every frame of its way (often a whole second), so a cut on a few
/// of them doesn't matter, and the picture behind it never looks like a dot moving at the dots' speed
pub mod lane {
    use super::*;
    /// one frame's lane: L points from the ring (0) outwards, each the middle colour across the lane's width
    type Row = Vec<[u8; 3]>;

    #[allow(clippy::too_many_arguments)]
    pub fn read(ff: &Path, video: &Path, spot: Spot, l: (f64, f64), from: f64, len: Option<f64>, ring_saw: &[f64], all: f64, mut told: impl FnMut(f64)) -> Option<Bar> {
        let run = RUN.load(std::sync::atomic::Ordering::SeqCst);
        let gone = || RUN.load(std::sync::atomic::Ordering::SeqCst) != run;
        let (w, h, _, fps) = about(ff, video)?;
        let (w, h) = (w as f64, h as f64);
        let (ax, ay, bx, by) = (spot.x * w, spot.y * h, l.0 * w, l.1 * h);
        let ring = (spot.size * h).max(8.0);
        // (1.119.1, the user: "0504 is a complete mess": their line pointed up over a striped shirt, the dots came in flat from the
        // right) the click is a hint: straight left, right, up and down are read too, and each stretch takes the way where dots
        // really slide into the ring; the user's way wins when it's nearly as clear
        let ul = ((bx - ax).powi(2) + (by - ay).powi(2)).sqrt().max(1.0);
        let reach = ul.max(ring * 5.0);
        let mut dirs: Vec<(f64, f64)> = vec![((bx - ax) / ul, (by - ay) / ul)];
        for d in [(1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)] { if dirs[0].0 * d.0 + dirs[0].1 * d.1 < 0.94 { dirs.push(d); } }
        let (x0, y0) = ((ax - reach).max(0.0).floor(), (ay - reach).max(0.0).floor());
        let (x1, y1) = ((ax + reach).min(w).ceil(), (ay + reach).min(h).ceil());
        let (cw, ch) = ((x1 - x0).max(8.0), (y1 - y0).max(8.0));
        let sc = (640.0 / cw.max(ch)).min(1.0);
        let (sw, sh) = (((cw * sc) as usize / 2 * 2).max(8), ((ch * sc) as usize / 2 * 2).max(8));
        let (fx, fy) = (sw as f64 / cw, sh as f64 / ch);
        let pa = ((ax - x0) * fx, (ay - y0) * fy);
        let half = (ring * fx.min(fy) * 0.18).clamp(1.0, 6.0);   // across the lane: about a third of a dot
        let across: Vec<f64> = { let k = half.ceil() as i32; (-k..=k).map(|i| i as f64 * half / k.max(1) as f64).collect() };
        // every way: its points (the user's as long as they drew it, the others `reach` long), cut where the picture ends
        let ways: Vec<Vec<Vec<usize>>> = dirs.iter().enumerate().map(|(k, &(ux, uy))| {
            let long = if k == 0 { ul.max(ring * 2.0) } else { reach } * fx.min(fy);
            let mut v = vec![];
            for i in 0..long.round() as usize {
                let (px, py) = (pa.0 + ux * i as f64, pa.1 + uy * i as f64);
                if px < 0.0 || py < 0.0 || px >= sw as f64 || py >= sh as f64 { break; }
                v.push(across.iter().filter_map(|o| {
                    let (qx, qy) = ((px - uy * o).round(), (py + ux * o).round());
                    (qx >= 0.0 && qy >= 0.0 && (qx as usize) < sw && (qy as usize) < sh).then(|| (qy as usize * sw + qx as usize) * 3)
                }).collect());
            }
            v
        }).collect();
        if ways[0].len() < 12 { return None; }
        // (1.151.0, CLIP 0472 with its dot a fifth of a ring too low: the small dots slid past above the line) four more lines along the
        // user's way, two to either side; one of them leads where dots slide along it much more clearly than along the middle
        let beside: Vec<Vec<Vec<usize>>> = [-1.0, 1.0, -2.0, 2.0].iter().map(|side| { let o0 = side * ring * fx.min(fy) * 0.17; let (ux, uy) = dirs[0];
            (0..ways[0].len()).map(|i| across.iter().filter_map(|o| { let o = o + o0;
                let (qx, qy) = ((pa.0 + ux * i as f64 - uy * o).round(), (pa.1 + uy * i as f64 + ux * o).round());
                (qx >= 0.0 && qy >= 0.0 && (qx as usize) < sw && (qy as usize) < sh).then(|| (qy as usize * sw + qx as usize) * 3) }).collect()).collect() }).collect();
        let clock = std::time::Instant::now(); let mut took = vec![]; let mut lap = move |w: &'static str| { took.push(format!("{w} {:.1}", clock.elapsed().as_secs_f64())); took.join(" · ") };
        let mut rows: Vec<Vec<Row>> = vec![vec![]; ways.len() + beside.len()];
        let mut ch3 = [vec![], vec![], vec![]];
        let mut cnt = 0usize;
        frames(ff, video, fps, from, len, &format!("crop={}:{}:{}:{},scale={sw}:{sh}:flags=area", cw as u32, ch as u32, x0 as u32, y0 as u32), sw * sh * 3, |f| {
            for (k, pts) in ways.iter().chain(&beside).enumerate() {
                rows[k].push(pts.iter().map(|ps| {
                    let mut o = [0u8; 3];
                    for (c, v) in ch3.iter_mut().enumerate() { v.clear(); v.extend(ps.iter().map(|&at| f[at + c])); v.sort_unstable(); o[c] = v.get(v.len() / 2).copied().unwrap_or(0); }
                    o
                }).collect());
            }
            cnt += 1; if cnt % 120 == 0 { told((cnt as f64 / fps / all.max(1.0)).min(1.0) * 0.4); }
            !gone()
        });
        if gone() { return None; }
        lap("watched by"); let n = cnt; if n < (fps * 3.0) as usize { return None; }
        let s0 = (ring * 0.5 * fx.min(fy) * 1.25).min(ways[0].len() as f64 * 0.4);   // the ring itself is left out
        let of: Vec<usize> = (0..ways.len()).filter(|&k| ways[k].len() as f64 > s0 * 3.0 && (k == 0 || ways[k].len() as f64 - s0 > ring * fx.min(fy) * 2.5)).collect();   // which way each lane is (CLIP 0516: a stub of a way down to the picture's edge made up a speed that won over the real one from the left)
        let lanes: Vec<(&[Row], f64)> = of.iter().map(|&k| (&rows[k][..], ways[k].len() as f64 - 1.0)).collect();
        if lanes.is_empty() { return None; }
        let (mut beats, mut seen, mut slides, mut clear, picks) = beats_of(&lanes, fps, s0, &mut |x| told(0.4 + x * 0.1));
        let mut of = of; let mut two = pace_of(lanes[0].0, 0, n) == 2;
        // (1.191.1, the user on CLIP 0566: "it could not detect the swapping line … where the line switches places left and right") the ring stands
        // still in the middle, and the dots come from the right for a while, then from the left, in another colour. Such a bar is read once per
        // side, each side by itself with its own dot; together they are its beats. Every other bar is read as before
        let other = if cfg!(test) && std::env::var("STEAMY_NO_SIDES").is_ok() { None } else { (1..of.len()).find(|&j| of[0] == 0 && { let (u, d) = (dirs[0], dirs[of[j]]); u.0 * d.0 + u.1 * d.1 < -0.94 }).filter(|&j| switches(&picks, j)) };
        let mut sides: Vec<(Vec<f64>, Vec<Slide>)> = vec![];
        if let Some(j) = other { for k in [0, j] {
            if gone() { return None; }
            let r = beats_of(&lanes[k..=k], fps, s0, &mut |_| {});
            sides.push((r.0, r.2.into_iter().map(|s| Slide { way: of[k], ..s }).collect()));
        } }
        for k in 0..if sides.is_empty() { beside.len() } else { 0 } {
            let l: Vec<(&[Row], f64)> = vec![(&rows[ways.len() + k][..], ways[0].len() as f64 - 1.0)];
            if gone() { return None; }
            let r = beats_of(&l, fps, s0, &mut |x| told(0.5 + (k as f64 + x) * 0.025));
            if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("tape line {k}: slides {clear:.2} here, {:.2} beside", r.3); }
            if r.3 > clear * 1.25 + 0.05 { (beats, seen, slides, clear) = (r.0, r.1, r.2, r.3); of = vec![0]; two = pace_of(l[0].0, 0, n) == 2; }
        }
        if beats.len() < 4 && ring_saw.len() < 12 || slides.is_empty() { return None; }
        drop(lanes); drop(rows); lap("slides by");
        // (1.151.0) the second look: the bar unrolled as a tape, and this video's own dot found on it wherever it is
        let r = ring * fx.min(fy);
        let slides: Vec<Slide> = slides.into_iter().map(|s| Slide { way: of[s.way], ..s }).collect();
        let again = also_usual(&slides);
        let long: Vec<usize> = ways.iter().map(|w| w.len()).collect();
        let mut tape = Tape::new(&slides, dirs.clone(), pa, (sw, sh), r, s0, long.clone(), n, two);
        let mut second = (again.len() > slides.len()).then(|| Tape::new(&again, dirs.clone(), pa, (sw, sh), r, s0, long.clone(), n, two));
        let mut tapes: Vec<Tape> = sides.iter().map(|s| Tape::new(&s.1, dirs.clone(), pa, (sw, sh), r, s0, long.clone(), n, two)).collect();
        frames(ff, video, fps, from, len, &format!("crop={}:{}:{}:{},scale={sw}:{sh}:flags=area", cw as u32, ch as u32, x0 as u32, y0 as u32), sw * sh * 3, |f| { tape.frame(f); for t in tapes.iter_mut().chain(&mut second) { t.frame(f); } if tape.at % 120 == 0 { told(0.6 + tape.at as f64 / n as f64 * 0.37); } !gone() });
        if gone() { return None; }
        lap("watched again by"); let mut one = tape.read(&beats, ring_saw, fps, r);
        if let (Some(o), Some((two, true))) = (&mut one, second.and_then(|t| t.read(&beats, ring_saw, fps, r))) { fill_holes(&mut o.0, &two, &slides, &again, fps); }
        // both sides have to be clean, or the bar is read as one after all
        let both: Option<Vec<Vec<f64>>> = tapes.into_iter().zip(&sides).map(|(t, s)| t.read(&s.0, ring_saw, fps, r).filter(|x| x.1).map(|x| x.0)).collect();
        let same = match both { Some(b) if b.len() == 2 => Some((together(&b[0], &b[1]), true)), _ => one }; told(1.0);
        let l = lap("learned by"); log::info!("[hero] {:.0} s of video, seconds: {l}", n as f64 / fps); if cfg!(test) { eprintln!("seconds: {l}"); }
        // a clean tape is all there is; one with doubtful places (see-through dots over a moving picture) only adds to and straightens the hits
        let strong = same.as_ref().is_some_and(|s| s.1);
        let beats = match same {
            Some((s, true)) => s,
            Some((s, false)) => { let mut v: Vec<f64> = beats.into_iter().filter(|b| s.iter().all(|x| (x - b).abs() > 130.0)).chain(s.iter().copied()).collect(); v.sort_by(f64::total_cmp); v }
            None => beats,
        };
        if beats.len() < 4 { return None; }
        let beats = straight(&beats, if two { 2000.0 } else { 1000.0 } / fps);
        let dur = n as f64 / fps * 1000.0;
        let rs = rests(&beats, dur).into_iter().map(|(a, b)| (a + from, b + from)).collect();
        Some(Bar { rests: rs, beats: beats.into_iter().map(|b| b + from).collect(), x: spot.x, y: spot.y, rgb: [0; 3], parts: vec![], seen, strong })
    }

    /// does the bar switch sides? The user's way (lane 0) and the one from the other side (lane `j`) each lead at least once where the dots slide
    /// clearly, at the same speed, while nothing like it slides on the other one (a bar with dots from both sides at once is no such bar)
    fn switches(picks: &[Vec<Option<(f64, f64)>>], j: usize) -> bool {
        let lead = |x: usize, y: usize| -> Vec<f64> { picks.iter().filter_map(|p| p[x].filter(|a| a.1 >= 0.25 && p[y].is_none_or(|b| b.1 < a.1 * 0.6)).map(|a| a.0)).collect() };
        let (a, b) = (lead(0, j), lead(j, 0));
        let near = |x: f64, y: f64| (x / y - 1.0).abs() <= 0.03;
        let fit = |v: &[f64], w: &[f64]| v.iter().filter(|x| w.iter().any(|y| near(**x, *y))).count();
        a.len() + b.len() >= 3 && !a.is_empty() && !b.is_empty() && fit(&a, &b) * 2 > a.len() && fit(&b, &a) * 2 > b.len()
    }
    /// the beats of both sides as one list; the same beat seen from both counts once
    fn together(a: &[f64], b: &[f64]) -> Vec<f64> {
        let mut v: Vec<f64> = a.iter().chain(b).copied().collect(); v.sort_by(f64::total_cmp);
        let mut out: Vec<f64> = vec![]; for t in v { if out.last().is_none_or(|l| t - l > 90.0) { out.push(t); } } out
    }

    /// (1.151.0) a video only draws a dot on whole frames, so an even rhythm comes out as 467, 500, 467 ms: where up to seven beats in a row
    /// lie on one even line to within a drawn frame, each sits on that line. Anything less even stays where it was seen
    pub fn straight(b: &[f64], frame: f64) -> Vec<f64> {
        let near = (frame * 0.8).min(27.0);
        (0..b.len()).map(|i| {
            let gap = |k: usize| b[k + 1] - b[k];
            let (mut lo, mut hi) = (i, i);
            while lo > 0 && i - lo < 3 && (lo == i || (gap(lo - 1) / gap(lo) - 1.0).abs() <= 0.18) { lo -= 1; }
            while hi + 1 < b.len() && hi - i < 3 && (hi == i || (gap(hi) / gap(hi - 1) - 1.0).abs() <= 0.18) { hi += 1; }
            if lo < i && hi > i && (gap(i) / gap(i - 1) - 1.0).abs() > 0.18 { return b[i]; }   // (the rhythm changes here)
            if hi - lo < 3 { return b[i]; }
            let n = (hi - lo + 1) as f64; let mx = (lo + hi) as f64 / 2.0; let my = b[lo..=hi].iter().sum::<f64>() / n;
            let k = (lo..=hi).map(|j| (j as f64 - mx) * (b[j] - my)).sum::<f64>() / (lo..=hi).map(|j| (j as f64 - mx).powi(2)).sum::<f64>();
            let on = |j: usize| my + k * (j as f64 - mx);
            if (lo..=hi).all(|j| (b[j] - on(j)).abs() <= near) { on(i) } else { b[i] }
        }).collect()
    }

    /// one stretch of the video: its frames, the way the dots come from and how fast they slide (points per frame)
    #[derive(Clone)]
    struct Slide { a: usize, b: usize, way: usize, v: f64 }
    /// (1.213.1, the user on CLIP 0477 at 1:00: "why hero missed the dots in that area") behind a see-through bar the picture itself slid more
    /// clearly than the dots (0:56 to 1:04: 18 points a frame, the dots 5.8 as everywhere else), so that stretch was unrolled at the picture's speed
    /// and its dots blurred away. Where most stretches agree on one way and speed, one that saw something else is unrolled at that one too
    fn also_usual(slides: &[Slide]) -> Vec<Slide> {
        let Some(m) = usual_of(slides) else { return slides.to_vec() };
        slides.iter().flat_map(|s| { let more = (!alike(s, &m)).then(|| Slide { way: m.way, v: m.v, ..s.clone() }); std::iter::once(s.clone()).chain(more) }).collect()
    }
    fn alike(x: &Slide, y: &Slide) -> bool { x.way == y.way && (x.v / y.v - 1.0).abs() <= 0.012 }
    /// the way and speed most stretches agree on
    fn usual_of(slides: &[Slide]) -> Option<Slide> {
        let (n, m) = slides.iter().map(|x| (slides.iter().filter(|y| alike(x, y)).count(), x)).max_by_key(|x| x.0)?;
        (n >= 3 && n * 2 > slides.len()).then(|| m.clone())
    }
    /// the second look only fills a stretch where the first one found next to nothing, and never touches a beat that's there (CLIP 0550: its
    /// dots stand so evenly that several speeds fit, and the second look put 55 more between them)
    fn fill_holes(have: &mut Vec<f64>, two: &[f64], slides: &[Slide], again: &[Slide], fps: f64) {
        let ms = |f: usize| f as f64 / fps * 1000.0; let mut add = vec![];
        for s in again.iter().filter(|s| !slides.iter().any(|x| x.a == s.a && alike(x, s))) {
            let (a, b) = (ms(s.a), ms(s.b)); if have.iter().filter(|t| **t >= a && **t < b).count() >= 3 { continue; }
            add.extend(two.iter().copied().filter(|t| *t >= a && *t < b && have.iter().all(|h| (h - t).abs() > 90.0)));
        }
        have.extend(add); have.sort_by(f64::total_cmp);
    }
    /// across the bar the tape has this many tracks
    const TR: usize = 9;
    /// one stretch unrolled: when each column meets the ring (frames), and per column and track how far it stands out from the bar itself
    struct Piece { a: f64, b: f64, v: f64, t0: f64, col: Vec<[f32; TR]>, raw: Vec<[f32; TR * 3]> }
    /// a dot found on the tape: when (ms), how alike (0 … 1), which stretch and column
    #[derive(Clone, Copy)]
    struct Found1 { t: f64, q: f32, k: usize, c: i64 }
    /// (1.151.0, the user on CLIP 0488: "Why is it not following the cockhero dots very accurately? This should be the most important
    /// thing") The lane was one thin line through the bar's middle. Its waves are wiggles on a line that's always there, so a dot
    /// placed a hair higher or lower read them differently, and each hit sat on whichever wiggle stood out most. Now the bar is
    /// unrolled over the ring's whole height: whatever slides at the dots' speed lies still on that tape, seen on every frame of its
    /// way in, and everything else blurs away. The sure hits show what this video's dot looks like, and every place on the tape that
    /// looks like it is a beat, at the dot's own middle
    struct Tape<'a> {
        slides: &'a [Slide], dirs: Vec<(f64, f64)>, pa: (f64, f64), size: (usize, usize), r: f64, s0: f64, long: Vec<usize>, n: usize, two: bool,
        at: usize, now: usize, kept: std::collections::VecDeque<(usize, usize, Vec<u8>)>, last: Option<(usize, Vec<u8>)>, pieces: Vec<(Piece, Vec<[f32; TR * 3]>, Vec<[f32; TR]>)>,
    }
    impl<'a> Tape<'a> {
        #[allow(clippy::too_many_arguments)]
        fn new(slides: &'a [Slide], dirs: Vec<(f64, f64)>, pa: (f64, f64), size: (usize, usize), r: f64, s0: f64, long: Vec<usize>, n: usize, two: bool) -> Self {
            Self { slides, dirs, pa, size, r, s0, long, n, two, at: 0, now: 0, kept: Default::default(), last: None, pieces: vec![] }
        }
        /// a stretch is unrolled a dot's width over both its ends
        fn over(&self, s: &Slide) -> f64 { self.r * 2.5 / s.v }
        fn first(&self, s: &Slide) -> f64 { s.a as f64 - self.over(s) - (self.long[s.way] as f64 - 1.0) / s.v - 1.0 }
        fn frame(&mut self, f: &[u8]) {
            let i = self.at; self.at += 1;
            let mut need: Vec<usize> = self.slides[self.now..].iter().take(8).filter(|s| i as f64 >= self.first(s) && (i as f64) <= s.b as f64 + self.over(s)).map(|s| s.way).collect();
            need.sort_unstable(); need.dedup();
            for way in need {
                let (ux, uy) = self.dirs[way]; let (sw, sh) = (self.size.0 as f64, self.size.1 as f64);
                let gap = self.r * 1.1 / TR as f64; let sub = (gap.ceil() as usize).max(1);
                let mut o = Vec::with_capacity(self.long[way] * TR * 3);
                for p in 0..self.long[way] { for q in 0..TR {
                    let mut c = [0u32; 3]; let mut m = 0;
                    for z in 0..sub {
                        let off = (q as f64 - TR as f64 / 2.0 + (z as f64 + 0.5) / sub as f64) * gap;
                        let (x, y) = ((self.pa.0 + ux * p as f64 - uy * off).round(), (self.pa.1 + uy * p as f64 + ux * off).round());
                        if x < 0.0 || y < 0.0 || x >= sw || y >= sh { continue; }
                        let at = (y as usize * self.size.0 + x as usize) * 3; for k in 0..3 { c[k] += f[at + k] as u32; } m += 1;
                    }
                    for v in c { o.push(if m > 0 { (v / m) as u8 } else { 0 }); }
                } }
                // a bar drawn on every other frame: the frame that only shows the one before again would smear the tape
                if self.two {
                    let same = self.last.as_ref().is_some_and(|(w, l)| *w == way && l.len() == o.len() && l.iter().zip(&o).map(|(a, b)| a.abs_diff(*b) as u64).sum::<u64>() < o.len() as u64 / 4);
                    self.last = Some((way, o.clone())); if same { continue; }
                }
                self.kept.push_back((i, way, o));
            }
            while self.now < self.slides.len() && (i as f64 >= self.slides[self.now].b as f64 + self.over(&self.slides[self.now]) || i + 1 >= self.n) { self.unroll(); }
        }
        fn unroll(&mut self) {
            let s = self.slides[self.now].clone(); self.now += 1;
            let over = self.over(&s); let sl = self.long[s.way] as f64 - 1.0;
            let mine: Vec<&(usize, usize, Vec<u8>)> = self.kept.iter().filter(|k| k.1 == s.way).collect();
            let t0 = s.a as f64 - over; let cols = ((s.b as f64 + over - t0) * s.v).ceil() as usize;
            let mut med: Vec<[f32; TR * 3]> = Vec::with_capacity(cols); let mut spread: Vec<[f32; TR]> = Vec::with_capacity(cols);
            let mut buf: Vec<Vec<f32>> = vec![vec![]; TR * 3];
            for c in 0..cols {
                let t = t0 + c as f64 / s.v;
                for b in &mut buf { b.clear(); }
                let lo = mine.partition_point(|k| (k.0 as f64) < t - sl / s.v);
                for k in &mine[lo..] {
                    let x = s.v * (t - k.0 as f64); if x < self.s0 { break; } if x > sl { continue; }
                    let i = x.floor() as usize; let j = (i + 1).min(self.long[s.way] - 1); let f = (x - i as f64) as f32;
                    for q in 0..TR * 3 { buf[q].push(k.2[i * TR * 3 + q] as f32 * (1.0 - f) + k.2[j * TR * 3 + q] as f32 * f); }
                }
                let mut m = [f32::NAN; TR * 3]; let mut d = [0f32; TR];
                if buf[0].len() >= 4 { for q in 0..TR * 3 {
                    let h = buf[q].len() / 2; let v = *buf[q].select_nth_unstable_by(h, f32::total_cmp).1; m[q] = v;
                    d[q / 3] += buf[q].iter().map(|x| (x - v).abs()).sum::<f32>() / buf[q].len() as f32;
                } }
                med.push(m); spread.push(d);
            }
            self.pieces.push((Piece { a: s.a as f64, b: s.b as f64, v: s.v, t0, col: vec![], raw: vec![] }, med, spread));
            let from = self.slides[self.now..].iter().take(8).map(|s| self.first(s)).fold(f64::MAX, f64::min);
            while self.kept.front().is_some_and(|k| (k.0 as f64) < from) { self.kept.pop_front(); }
        }
        /// every place on the tape that looks like this video's dot (ms), learned from the hits the lane (`first`) or the ring (`second`)
        /// saw; None when nothing on it repeats (then the hits stay as they were)
        /// (the second word: whether the tape is clean, nothing on it that's half like the dot)
        fn read(self, first: &[f64], second: &[f64], fps: f64, r: f64) -> Option<(Vec<f64>, bool)> {
            let mid = |v: &mut Vec<f32>| -> f32 { if v.is_empty() { return 0.0; } let h = v.len() / 2; *v.select_nth_unstable_by(h, f32::total_cmp).1 };
            let bug = std::env::var("STEAMY_BAR_DEBUG").is_ok();
            if bug { eprintln!("tape: {} stretches, {} sure before", self.pieces.len(), first.len()); }
            // the bar itself, track by track: what's there most of the time in a stretch, or over the whole video where that's one plain bar
            let own: Vec<[f32; TR * 3]> = self.pieces.iter().map(|p| std::array::from_fn(|q| mid(&mut p.1.iter().map(|m| m[q]).filter(|x| x.is_finite()).collect()))).collect();
            let all: [f32; TR * 3] = std::array::from_fn(|q| mid(&mut own.iter().map(|o| o[q]).collect()));
            let far = |o: &[f32; TR * 3]| (0..TR * 3).map(|q| (o[q] - all[q]).abs()).sum::<f32>() / TR as f32;
            let plain = own.len() >= 5 && own.iter().filter(|o| far(o) <= 20.0).count() as f64 >= own.len() as f64 * 0.7;
            // how far each place stands out from what's around it: from the bar itself where that's one plain bar, else from the tape's own
            // colour two rings to both sides (the picture behind a see-through bar changes all the time)
            let wide = (r * 2.2).round() as usize;
            let pieces: Vec<Piece> = self.pieces.into_iter().map(|(mut p, med, spread)| {
                let n = med.len(); let hop = (wide / 6).max(1);
                let around: Vec<[f32; TR * 3]> = if plain { vec![] } else { (0..n.div_ceil(hop)).map(|j| { let i = j * hop; let (lo, hi) = (i.saturating_sub(wide), (i + wide + 1).min(n));
                    std::array::from_fn(|q| mid(&mut (lo..hi).step_by(2).map(|x| med[x][q]).filter(|x| x.is_finite()).collect())) }).collect() };
                p.col = (0..n).map(|i| { let bg = if plain { &all } else { &around[i / hop] };
                    std::array::from_fn(|q| { let x: f32 = (0..3).map(|c| (med[i][q * 3 + c] - bg[q * 3 + c]).abs()).sum(); if x.is_finite() { x / (spread[i][q] + 20.0) } else { 0.0 } }) }).collect();
                p.raw = med; p
            }).collect();
            let place = |ms: f64| -> Option<(usize, i64)> { let t = ms * fps / 1000.0; pieces.iter().position(|p| t >= p.a && t < p.b).map(|k| (k, ((t - pieces[k].t0) * pieces[k].v).round() as i64)) };
            let look = |k: usize, c: i64, w: i64| -> Option<&[[f32; TR]]> { let p = &pieces[k].col; (c - w >= 0 && c + w < p.len() as i64).then(|| &p[(c - w) as usize..=(c + w) as usize]) };
            // how alike two looks are (1 = the same but for its strength), and the strength of the first beside the second
            let like = |x: &[[f32; TR]], y: &[[f32; TR]]| -> (f32, f32) {
                // (track by track: a bright edge that runs along the whole bar is the same everywhere, so it says nothing)
                let n = x.len() as f32; let (mut mx, mut my) = ([0f32; TR], [0f32; TR]);
                for (a, b) in x.iter().zip(y) { for q in 0..TR { mx[q] += a[q] / n; my[q] += b[q] / n; } }
                let (mut xy, mut xx, mut yy) = (0f32, 0f32, 0f32);
                for (a, b) in x.iter().zip(y) { for q in 0..TR { let (u, v) = (a[q] - mx[q], b[q] - my[q]); xy += u * v; xx += u * u; yy += v * v; } }
                (xy / (xx * yy).sqrt().max(1e-6), xy / yy.max(1e-6))
            };
            // the tops of a line of scores: where (ms) and how high, never two within `reach` columns
            let tops = |of: &dyn Fn(usize, i64) -> f32, reach_w: i64| -> Vec<Found1> {
                let mut out = vec![];
                for (k, p) in pieces.iter().enumerate() {
                    let f: Vec<f32> = (0..p.col.len() as i64).map(|c| of(k, c)).collect();
                    let reach = ((0.08 * fps * p.v).round() as i64).max(reach_w).max(1);
                    for i in 0..f.len() {
                        let t = p.t0 + i as f64 / p.v; if t < p.a || t >= p.b || f[i] < 0.2 { continue; }
                        let (l, h) = ((i as i64 - reach).max(0) as usize, ((i as i64 + reach + 1) as usize).min(f.len()));
                        if (l..h).all(|j| f[j] < f[i] || (f[j] == f[i] && j >= i)) { out.push(Found1 { t: t / fps * 1000.0, q: f[i], k, c: i as i64 }); }
                    }
                }
                out
            };
            // the valley between what is a dot and what isn't: the emptiest place among the scores; and how empty it is (share of the hits above)
            let valley = |v: &[Found1], top: f32| -> (f32, f64) {
                let mut best = (top * 0.7, f64::MAX);
                for i in 0..=22 { let th = top * (0.48 + 0.02 * i as f32); let half = top * 0.05;
                    let near = v.iter().filter(|x| (x.q - th).abs() <= half).count() as f64; let above = v.iter().filter(|x| x.q >= th).count().max(1) as f64;
                    let e = near / above + (th / top - 0.7).abs() as f64 * 0.02;
                    if e < best.1 { best = (th, e); } }
                best
            };
            // one look learned from `seeds`: every place that has it, and how clearly they stand apart from the rest
            let learn = |seeds: &[f64], name: &str| -> Option<(Vec<Found1>, f64, i64)> {
                let mut w = (r * 1.2).round() as i64;
                let mut seat: Vec<(usize, i64)> = seeds.iter().filter_map(|&t| place(t)).filter(|&(k, c)| look(k, c, w).is_some()).collect();
                if seat.len() < 10 { return None; }
                let step = seat.len().div_ceil(120); seat = seat.into_iter().step_by(step).collect();
                // the biggest group that looks like one another: on a video whose bar only shows now and then most first hits are junk (CLIP 0477)
                let shifts: Vec<i64> = { let m = (w / 8).max(1); (-4..=4).map(|x| x * m).collect() };
                let alike: Vec<Vec<Option<i64>>> = seat.iter().map(|&(k, c)| { let me = look(k, c, w).unwrap(); seat.iter().map(|&(k2, c2)|
                    shifts.iter().filter_map(|&d| look(k2, c2 + d, w).map(|l| (like(l, me).0, d))).max_by(|a, b| a.0.total_cmp(&b.0)).filter(|x| x.0 >= 0.8).map(|x| x.1)).collect() }).collect();
                let best = alike.iter().max_by_key(|a| a.iter().flatten().count())?; let all_n = seat.len();
                let group: Vec<(usize, i64)> = seat.iter().zip(best).filter_map(|(&(k, c), d)| d.map(|d| (k, c + d))).collect();
                let few = (group.len() as f64) < all_n as f64 * 0.2; if group.len() >= 10 { seat = group; } else if all_n >= 30 { return None; }
                if bug { eprintln!("tape {name}: {} of {all_n} look like one another", seat.len()); }
                let mean = |seat: &[(usize, i64)], w: i64| -> Vec<[f32; TR]> {
                    let ls: Vec<&[[f32; TR]]> = seat.iter().filter_map(|&(k, c)| look(k, c, w)).collect();
                    (0..(2 * w + 1) as usize).map(|i| std::array::from_fn(|q| mid(&mut ls.iter().map(|l| l[i][q]).collect()))).collect()
                };
                // the middle look of the seeds, each moved to where it fits best, a few times over; then centred on its own middle
                let mut dot = mean(&seat, w);
                for round in 0..5 {
                    let reach = if round < 3 { w / 2 } else { w / 4 };
                    for s in &mut seat { let k = s.0; if let Some(b) = (-reach..=reach).filter_map(|d| look(k, s.1 + d, w).map(|l| (like(l, &dot).0, d))).max_by(|a, b| a.0.total_cmp(&b.0)) { s.1 += b.1; } }
                    dot = mean(&seat, w);
                    let e: Vec<f32> = dot.iter().map(|c| c.iter().sum::<f32>()).collect(); let low = e.iter().copied().fold(f32::MAX, f32::min); let top = e.iter().copied().fold(0f32, f32::max);
                    // (only what hangs together with the strongest place: a neighbour at the edge doesn't pull the middle over)
                    let pk = (0..e.len()).max_by(|&a, &b| e[a].total_cmp(&e[b])).unwrap_or(0);
                    let span = |part: f32, gap: usize| { let on = |i: usize| e[i] > low + (top - low) * part;
                        let mut lo = pk; let mut miss = 0; let mut i = pk; while i > 0 { i -= 1; if on(i) { lo = i; miss = 0; } else { miss += 1; if miss > gap { break; } } }
                        let mut hi = pk; miss = 0; i = pk; while i + 1 < e.len() { i += 1; if on(i) { hi = i; miss = 0; } else { miss += 1; if miss > gap { break; } } }
                        (lo, hi) };
                    let (mut lo, mut hi) = span(0.3, (r * 0.15) as usize + 1);
                    // (1.160.1, the user on CLIP 0185: "it missed all of the slower dots") where the dots come fast, the next ones sit inside
                    // the look and melt into one wide "dot" that only fits the fast parts. It ran from edge to edge: the dot alone, stricter
                    if round == 2 && lo == 0 && hi + 1 == e.len() { let (l2, h2) = span(0.5, 1); if l2 > 0 || h2 + 1 < e.len() { (lo, hi) = (l2, h2); } }
                    let c = (lo + hi) as i64 / 2 - w; for s in &mut seat { s.1 += c; }
                    if round == 2 { w = (((hi - lo) as f64 * 0.62).round() as i64).clamp(((r * 0.3) as i64 + 2).min(w), w); }   // (bug hunt B8: a tiny ring in an 8K video)
                    dot = mean(&seat, w);
                }
                // by its shape: how alike it stands out
                let mut amp = { let mut a: Vec<f32> = seat.iter().filter_map(|&(k, c)| look(k, c, w).map(|l| like(l, &dot).1)).collect(); mid(&mut a) }; if amp < 1e-3 { amp = 1.0; }
                let looks = |k: usize, c: i64| look(k, c, w).map_or(0.0, |l| { let (q, a) = like(l, &dot); if a >= amp * 0.2 { q } else { q.min(a / amp / 0.2 * q) } });
                let shape = tops(&looks, w * 7 / 10);
                let s_top = { let mut v: Vec<f32> = seat.iter().filter_map(|&(k, c)| look(k, c, w).map(|l| like(l, &dot).0)).collect(); v.sort_by(f32::total_cmp); v.get(v.len() * 3 / 4).copied().unwrap_or(0.0) };
                let (s_th, s_v) = valley(&shape, s_top); let by_shape: Vec<Found1> = shape.iter().copied().filter(|x| x.q >= s_th).collect();
                // by its own colours: every cell of its look counts as much as it's the same from dot to dot and unlike the bar there
                let raw = |k: usize, c: i64| -> Option<&[[f32; TR * 3]]> { let p = &pieces[k].raw; (c - w >= 0 && c + w < p.len() as i64).then(|| &p[(c - w) as usize..=(c + w) as usize]) };
                let cells = (2 * w + 1) as usize;
                let by_colour = |mut from: Vec<(usize, i64)>, least: usize| { let mut col: (Vec<Found1>, f64, f32) = (vec![], f64::MAX, 0.0);
                for _ in 0..3 {
                    let ls: Vec<&[[f32; TR * 3]]> = from.iter().filter_map(|&(k, c)| raw(k, c)).collect(); if ls.len() < least { break; }
                    let own: Vec<[f32; TR * 3]> = (0..cells).map(|i| std::array::from_fn(|q| mid(&mut ls.iter().map(|l| l[i][q]).filter(|x| x.is_finite()).collect()))).collect();
                    let cell: Vec<[(f32, f32); TR]> = (0..cells).map(|i| std::array::from_fn(|q| {
                        let off = mid(&mut ls.iter().map(|l| (0..3).map(|c| (l[i][q * 3 + c] - own[i][q * 3 + c]).abs()).sum::<f32>()).filter(|x| x.is_finite()).collect());
                        let un: f32 = (0..3).map(|c| (own[i][q * 3 + c] - all[q * 3 + c]).abs()).sum();
                        ((0.01 + un / (un + 60.0)) / (off + 12.0), 1.0 / (36.0 + 2.0 * off))
                    })).collect();
                    let sum: f32 = cell.iter().flatten().map(|c| c.0).sum();
                    let score = |k: usize, c: i64| -> f32 { raw(k, c).map_or(0.0, |l| { let mut s = 0f32;
                        for i in 0..cells { for q in 0..TR { let (a, b) = (&l[i], &own[i]); let d = ((a[q * 3] - b[q * 3]).abs() + (a[q * 3 + 1] - b[q * 3 + 1]).abs() + (a[q * 3 + 2] - b[q * 3 + 2]).abs()) * cell[i][q].1; let d = d * d; if d.is_finite() { s += cell[i][q].0 / (1.0 + d * d); } } }
                        s / sum }) };
                    let v = tops(&score, w * 7 / 10); let top = { let mut z: Vec<f32> = from.iter().map(|&(k, c)| score(k, c)).collect(); z.sort_by(f32::total_cmp); z[z.len() * 3 / 4] };
                    let (th, e) = valley(&v, top); let hit: Vec<Found1> = v.into_iter().filter(|x| x.q >= th).collect();
                    let step = hit.len().div_ceil(160).max(1); from = hit.iter().step_by(step).map(|x| (x.k, x.c)).collect();
                    col = (hit, e, th / top);
                }
                col };
                let col = by_colour(seat.clone(), 10);
                if bug { eprintln!("tape {name}: {} seeds, w {w} of ring {r:.0} | shape {} hits, th {:.2} of {s_top:.2}, doubt {s_v:.3} | colour {} hits, th {:.2}, doubt {:.3}", seat.len(), by_shape.len(), s_th, col.0.len(), col.2, col.1); }
                // no two alike: nothing here slides into the ring as a dot (CLIP 0516), the first look stays
                if s_top < 0.75 { return None; }
                let reach = |k: usize| ((0.08 * fps * pieces[k].v).round() as i64).max(w * 7 / 10);
                let new = |hits: &[Found1], x: &Found1| hits.iter().all(|h| h.k != x.k || (h.c - x.c).abs() > reach(x.k));
                // the clearer judge leads, the other one adds what the first at least half sees: a dot that's faint on a dark picture keeps
                // its colours, a red one between the grey ones (CLIP 0184) keeps its shape
                let (mut hits, doubt);
                if col.0.len() >= 10 && (col.1 <= 0.003 || s_v > 0.005 && col.1 < s_v * 0.3) {
                    (hits, doubt) = (col.0, col.1);
                    for x in &by_shape { if (x.q >= s_top * 0.93 || x.t < 1000.0) && new(&hits, x) { hits.push(*x); } }
                    // (1.151.6, the user on CLIP 0504: "the parts where there is a different colored dot completely ruins the pattern. It works
                    // great when there is one color, but breaks when there is more. But we need to be very careful to not destroy how good it is
                    // now") the colours only know the usual dot. What has the dot's shape but not its colours is another dot where a whole group
                    // of them shares a colour of its own; each such colour is learned the same way. This only ever adds hits
                    let inner = (w / 3).max(1);
                    let hue = |k: usize, c: i64| -> Option<[f32; 3]> { let l = raw(k, c)?; Some(std::array::from_fn(|ch| mid(&mut ((w - inner) as usize..=(w + inner) as usize).flat_map(|i| (TR / 3..TR - TR / 3).map(move |q| (i, q))).map(|(i, q)| l[i][q * 3 + ch]).filter(|x| x.is_finite()).collect()))) };
                    for more in 0..6 {
                        let left: Vec<(Found1, [f32; 3])> = by_shape.iter().filter(|x| new(&hits, x)).filter_map(|x| hue(x.k, x.c).map(|h| (*x, h))).collect();
                        let near = |a: &[f32; 3], b: &[f32; 3]| (0..3).map(|c| (a[c] - b[c]).abs()).sum::<f32>() <= 45.0;
                        let Some(g) = left.iter().map(|a| left.iter().filter(|b| near(&a.1, &b.1)).map(|b| b.0).collect::<Vec<_>>()).max_by_key(|g| g.len()) else { break };
                        if bug { eprintln!("tape {name}: colour {}: {} left, {} of one colour", more + 2, left.len(), g.len()); }
                        if g.len() < 8 { break; }
                        let two = by_colour(g.iter().map(|x| (x.k, x.c)).collect(), 8);
                        let add: Vec<Found1> = two.0.iter().copied().filter(|x| new(&hits, x) && (-3..=3).map(|d| looks(x.k, x.c + d)).fold(0.0, f32::max) >= s_th).collect();
                        if bug { eprintln!("tape {name}: colour {}: {} hits, th {:.2}, doubt {:.3}, {} new", more + 2, two.0.len(), two.2, two.1, add.len()); }
                        if two.1 > 0.1 || add.len() < 8 { break; }   // (nothing clean: the usual dot stays the only one)
                        hits.extend(add);
                        for x in &g { if new(&hits, x) { hits.push(*x); } }   // (the colour is proven: its whole group is)
                    }
                } else {
                    (hits, doubt) = (by_shape, s_v);
                    if col.1 <= 0.05 && col.0.len() * 3 <= hits.len() * 4 { for x in &col.0 { if new(&hits, x) && (-3..=3).map(|d| looks(x.k, x.c + d)).fold(0.0, f32::max) >= s_th * 0.6 { hits.push(*x); } } }
                }
                if bug { eprintln!("tape {name}: {} together", hits.len()); }
                (hits.len() >= 10 && (!few || doubt <= 0.03)).then_some((hits, doubt, w))
            };
            let a = learn(first, "lane"); let b = if a.as_ref().is_none_or(|a| a.1 > 0.02) { learn(second, "ring") } else { None };
            let (mut hits, doubt, w) = match (a, b) { (Some(a), Some(b)) => if b.1 < a.1 * 0.7 { b } else { a }, (a, b) => a.or(b)? };
            hits.sort_by(|x, y| x.t.total_cmp(&y.t));
            if let Ok(d) = std::env::var("STEAMY_TAPE_OUT") { let _ = std::fs::write(d, serde_json::to_string(&hits.iter().map(|h| (h.t, h.q)).collect::<Vec<_>>()).unwrap_or_default()); }
            // (seen from two stretches at their edge, or in two looks: once)
            let mut out: Vec<f64> = vec![]; for h in &hits { if out.last().is_none_or(|l| h.t - l > 60.0) { out.push(h.t); } }
            #[cfg(test)]
            if let Ok(f) = std::env::var("STEAMY_TAPE_PIC") {   // the tape as a picture (only the bar), 32 stretches spread over the video, what counts as white ticks
                let (wd, k) = (1600usize, 4usize); let mut px: Vec<u8> = vec![]; let m = pieces.len(); let z = m.min(32);
                for i in 0..z { let p = &pieces[i * m / z]; let n = p.raw.len(); let mut tick = vec![0u8; wd * 3 * 6];
                    for s in &out { let c = (s * fps / 1000.0 - p.t0) * p.v; if c >= 0.0 && c < n as f64 { let x = (c / n as f64 * wd as f64) as usize; for y in 0..6 { for q in 0..3 { tick[(y * wd + x.min(wd - 1)) * 3 + q] = 255; } } } }
                    px.extend(tick);
                    for q in 0..TR { for _ in 0..k { for x in 0..wd { let c = &p.raw[x * n / wd]; for ch in 0..3 { px.push(c[q * 3 + ch] as u8); } } } } }
                let mut o = format!("P6\n{wd} {}\n255\n", px.len() / 3 / wd).into_bytes(); o.extend(px); let _ = std::fs::write(f, o);
            }
            if bug { eprintln!("tape: {} dots, doubt {doubt:.3}, w {w}", out.len()); }
            (doubt <= 0.35).then_some((out, doubt <= 0.08))
        }
    }

    fn at(r: &Row, s: f64) -> [f64; 3] {
        let i = s.floor().max(0.0) as usize; let j = (i + 1).min(r.len() - 1); let f = s - i as f64;
        let mut o = [0.0; 3]; for c in 0..3 { o[c] = r[i.min(r.len() - 1)][c] as f64 * (1.0 - f) + r[j][c] as f64 * f; } o
    }

    /// (1.150.5, CLIP 0488: a bar drawn at 30 frames a second in a 60 fps video stands still on every other frame, then jumps twice as far.
    /// From frame to frame it had a different speed in every stretch, and more than half of its beats were lost) 2 = every other frame of
    /// this lane is the one before again, so its speed is measured over pairs of frames; 1 = every frame is a new one
    fn pace_of(rows: &[Row], a: usize, b: usize) -> usize {
        let d = |t: usize| -> f64 { let (p, q) = (&rows[t], &rows[t + 1]); (0..p.len()).step_by(3).map(|i| (0..3).map(|c| (p[i][c] as f64 - q[i][c] as f64).abs()).sum::<f64>()).sum::<f64>() / (p.len() as f64 / 3.0) };
        let step = ((b - a) / 200).max(1); let (mut moved, mut again) = (0, 0);
        let mut t = a; while t + 2 < b {
            let (x, y) = (d(t), d(t + 1));
            if x.max(y) > 0.4 { moved += 1; if x.min(y) < x.max(y) * 0.25 { again += 1; } }
            t += step;
        }
        if moved >= 20 && again as f64 >= moved as f64 * 0.7 { 2 } else { 1 }
    }

    /// how fast the dots slide (points per frame) in frames a..b: the shift that makes a frame most like the one k later, for k = 1, 2, 3
    /// together (another dot one spacing on fits one k, never all three). None: nothing slides here
    fn speed(rows: &[Row], pace: usize, fps: f64, a: usize, b: usize, s0: f64, sl: f64, need: f64) -> Option<(f64, f64)> {
        let tstep = ((b - a) / 300).max(2);   // (the whole video: about 300 frames of it)
        let cost = |v: f64| -> f64 {
            let mut sum = 0.0; let mut cnt = 0.0;
            for k in (1..=3usize).map(|k| k * pace) {
                let d = v * k as f64;
                let mut t = a; while t + k < b {
                    let mut s = s0; while s + d < sl {
                        // against the same shift inside one picture: a smooth picture fits a small shift anyway, only what moves along
                        // the lane fits better through time than in place (CLIP 0501 chose the slowest speed without it)
                        let (p, q, r) = (at(&rows[t + k], s), at(&rows[t], s + d), at(&rows[t + k], s + d));
                        sum += (p[0] - q[0]).abs() + (p[1] - q[1]).abs() + (p[2] - q[2]).abs();
                        cnt += (p[0] - r[0]).abs() + (p[1] - r[1]).abs() + (p[2] - r[2]).abs();
                        s += 2.0;
                    }
                    t += tstep;
                }
            }
            if cnt > 0.0 { sum / (cnt + 1.0) } else { f64::MAX }
        };
        let vmax = ((sl - s0) / 6.0).min(40.0);
        let mut grid: Vec<(f64, f64)> = vec![]; // a dot crosses its lane in 4 s at the most: slower is the picture or something that stands (CLIP 0501 won at 0.6 before)
        let mut v = ((sl - s0) / (4.0 * fps)).max(0.6); while v <= vmax { grid.push((v, cost(v))); v *= 1.06; }
        if grid.len() < 5 { return None; }
        let (bv, be) = grid.iter().copied().min_by(|x, y| x.1.total_cmp(&y.1))?;
        let mut es: Vec<f64> = grid.iter().map(|g| g.1).collect(); es.sort_by(f64::total_cmp);
        let mid = es[es.len() / 2];
        if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("speed {:.1}-{:.1}s v {bv:.2} dip {:.2}", a as f64 / fps, b as f64 / fps, (mid - be) / mid); }
        if (mid - be) / mid < need { return None; }
        // (1.151.0) the fastest it looked for: nothing slides here, a flat picture just fits any big step
        if bv > vmax / 1.13 { return None; }
        // finer around the best
        let mut best = (bv, be); let mut v = bv * 0.94; while v <= bv * 1.06 { let e = cost(v); if e < best.1 { best = (v, e); } v += bv * 0.01; }
        Some((best.0, (mid - be) / mid))
    }

    /// (1.151.0) the same speed, exactly: half a percent off smears a dot over its long way in. Measured over 4, then 8, then 16 frames
    fn exact(rows: &[Row], pace: usize, a: usize, b: usize, s0: f64, sl: f64, v: f64) -> f64 {
        let mut best = v; let tstep = ((b - a) / 150).max(1);
        for k in [4usize, 8, 16].map(|k| k * pace) {
            if best * k as f64 > (sl - s0) * 0.6 { break; }
            let cost = |v: f64| -> f64 {
                let (mut sum, mut cnt) = (0.0, 0.0); let d = v * k as f64;
                let mut t = a; while t + k < b {
                    let mut s = s0; while s + d < sl {
                        let (p, q, r) = (at(&rows[t + k], s), at(&rows[t], s + d), at(&rows[t + k], s + d));
                        for c in 0..3 { sum += (p[c] - q[c]).abs(); cnt += (p[c] - r[c]).abs(); } s += 2.0;
                    }
                    t += tstep;
                }
                sum / (cnt + 1.0)
            };
            let c0 = best;
            if let Some((x, _)) = (-8..=8).map(|i| c0 + i as f64 * 0.25 / k as f64).map(|x| (x, cost(x))).min_by(|a, b| a.1.total_cmp(&b.1)) { best = x; }
        }
        best
    }

    #[cfg(test)]
    pub fn usual_test(v: &[(usize, f64)]) -> Vec<(usize, usize, f64)> { also_usual(&v.iter().enumerate().map(|(i, &(way, v))| Slide { a: i * 240, b: (i + 1) * 240, way, v }).collect::<Vec<_>>()).into_iter().map(|s| (s.a, s.way, s.v)).collect() }

    #[cfg(test)]
    pub fn speed_test(rows: &[Vec<[u8; 3]>], fps: f64) -> f64 { speed(rows, pace_of(rows, 0, rows.len()), fps, 0, rows.len(), 10.0, 318.0, 0.05).map_or(0.0, |x| x.0) }

    /// the beats: per stretch its speed, then for every moment T the colours along the stripe that would meet the ring at T
    fn beats_of(lanes: &[(&[Row], f64)], fps: f64, s0: f64, told: &mut dyn FnMut(f64)) -> (Vec<f64>, Vec<f64>, Vec<Slide>, f64, Vec<Vec<Option<(f64, f64)>>>) {
        let n = lanes[0].0.len(); let win = ((8.0 * fps) as usize).max(30);
        let mut out = vec![];
        let mut seen = vec![-1.0f64;   // (-1: nothing slides there at all; 1.119.3, 0506's title: counts as no dots once the lane proved itself)
            (n as f64 / fps).ceil() as usize + 1];
        // the whole video's speed on the user's way, for a stretch with too few dots to tell by itself (CLIP 0508's slow start)
        let paces: Vec<usize> = lanes.iter().map(|l| pace_of(l.0, 0, n)).collect();   // (once for the whole bar: a calm stretch shows too little to tell)
        let whole = speed(lanes[0].0, paces[0], fps, 0, n, s0, lanes[0].1, 0.05).map(|x| x.0);
        let mut cands: Vec<Cand> = vec![];
        let mut parts: Vec<(usize, f64, f64, Vec<f64>, Vec<[f64; 3]>, Vec<f64>, [f64; 3])> = vec![];   // a stretch: from, speed, step, its moments, their colours, spread, background
        let mut slides: Vec<Slide> = vec![];
        let sum = n.div_ceil(win);
        let (picks, saw): (Vec<Option<(usize, f64, f64)>>, Vec<Vec<Option<(f64, f64)>>>) = super::many(sum, |i| {
            let a = i * win; let b = (a + win).min(n);
            // the speed from a bit more than the stretch, so its edges are read the same way
            let (sa, sb) = (a.saturating_sub(win / 4), (b + win / 4).min(n));
            // the way the dots come from in this stretch: the clearest slide, the user's way when it's nearly as clear
            let mut best: Option<(usize, f64, f64)> = None; let mut every = vec![None; lanes.len()];   // (every way's speed and how clear, for `switches`)
            for (k, &(r, sl)) in lanes.iter().enumerate() {
                if let Some((v, dip)) = speed(r, paces[k], fps, sa, sb, s0, sl, 0.12) {
                    every[k] = Some((v, dip));
                    let dip = if k == 0 { dip * 1.25 } else { dip };
                    if best.is_none_or(|b| dip > b.2) { best = Some((k, v, dip)); }
                }
            }
            (best.map(|(k, v, dip)| (k, exact(lanes[k].0, paces[k], sa, sb, s0, lanes[k].1, v), dip)), every)
        }, |c| told(c as f64 / sum as f64 * 0.7)).into_iter().unzip();
        // how clearly dots slide here, over all stretches: a clear one counts far more than many vague ones
        let clear: f64 = picks.iter().flatten().map(|p| p.2 * p.2).sum();
        // (1.151.0, CLIP 0472: 3.30 all through, read as 3.24 … 3.64 from stretch to stretch, and nothing in four of them) a bar keeps its
        // speed: where most stretches agree on one, the ones near it and the ones that saw too little take it
        let main = { let mut c: Option<(usize, usize, f64)> = None;
            for x in picks.iter().flatten() { let near: Vec<f64> = picks.iter().flatten().filter(|y| y.0 == x.0 && (y.1 / x.1 - 1.0).abs() <= 0.012).map(|y| y.1).collect(); if c.is_none_or(|c| near.len() > c.0) { let mut v = near.clone(); v.sort_by(f64::total_cmp); c = Some((near.len(), x.0, v[v.len() / 2])); } }
            c.filter(|c| c.0 >= 3 && c.0 * 2 > picks.iter().flatten().count()).map(|c| (c.1, c.2)) };
        type Part = (usize, f64, f64, Vec<f64>, Vec<[f64; 3]>, Vec<f64>, [f64; 3]);
        for (slide, part) in super::many(sum, |i| -> (Option<Slide>, Option<Part>) {
            let (mut slide, mut part) = (None, None);
            let a = i * win; let b = (a + win).min(n);
            let (sa, sb) = (a.saturating_sub(win / 4), (b + win / 4).min(n));
            let mine = picks[i];
            let pick = match (mine, main) {
                (Some((k, v, dip)), Some(m)) => Some(if k == m.0 && (v / m.1 - 1.0).abs() < 0.12 || dip < 0.25 { m } else { (k, v) }),
                (None, Some(m)) => Some(m),
                (x, None) => x.map(|b| (b.0, b.1)).or_else(|| speed(lanes[0].0, paces[0], fps, sa, sb, s0, lanes[0].1, 0.05).and(whole).map(|v| (0, v))),
            };
            if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("stretch {:.1}s way {:?}", a as f64 / fps, pick); }
            if let Some((k, v)) = pick {
                slide = Some(Slide { a, b, way: k, v });
                let (rows, sl) = lanes[k];
                let step = 0.5 / v;   // in frames: half a point along the lane
                let mut ts = vec![]; let mut ms: Vec<[f64; 3]> = vec![]; let mut ds = vec![];
                let mut t = a as f64;
                let mut col: [Vec<f64>; 3] = [vec![], vec![], vec![]];
                while t < b as f64 {
                    for c in &mut col { c.clear(); }
                    let first = (t - (sl / v)).ceil().max(0.0) as usize; let last = (t - s0 / v).floor();
                    if last >= 0.0 {
                        let last = (last as usize).min(n - 1);
                        for f in first..=last { let s = v * (t - f as f64); if s < s0 || s > sl { continue; } let p = at(&rows[f], s); for c in 0..3 { col[c].push(p[c]); } }
                    }
                    if col[0].len() >= 4 {
                        let mut m = [0.0; 3]; let mut d = 0.0;
                        for c in 0..3 { let mut v = col[c].clone(); v.sort_by(f64::total_cmp); m[c] = v[v.len() / 2]; }
                        for i in 0..col[0].len() { d += (0..3).map(|c| (col[c][i] - m[c]).abs()).sum::<f64>(); }
                        ts.push(t); ms.push(m); ds.push(d / col[0].len() as f64);
                    }
                    t += step;
                }
                if ts.len() > 8 {
                    let mut bg = [0.0; 3]; for c in 0..3 { let mut v: Vec<f64> = ms.iter().map(|m| m[c]).collect(); v.sort_by(f64::total_cmp); bg[c] = v[v.len() / 2]; }
                    part = Some((a, v, step, ts, ms, ds, bg));
                }
            }
            (slide, part)
        }, |c| told(0.7 + c as f64 / sum as f64 * 0.3)) { slides.extend(slide); parts.extend(part); }
        // (1.150.5, CLIP 0488 at 2:32: waves so close that the stretch's middle colour was theirs, and the gaps between them became the
        // beats) a bar with one plain background all through keeps it in such a stretch too; a see-through one goes by each stretch
        if parts.len() >= 5 {
            let mid: [f64; 3] = std::array::from_fn(|c| { let mut v: Vec<f64> = parts.iter().map(|p| p.6[c]).collect(); v.sort_by(f64::total_cmp); v[v.len() / 2] });
            let far = |g: &[f64; 3]| (0..3).map(|c| (g[c] - mid[c]).abs()).sum::<f64>();
            if parts.iter().filter(|p| far(&p.6) <= 15.0).count() as f64 >= parts.len() as f64 * 0.7 { for p in &mut parts { if far(&p.6) > 15.0 { p.6 = mid; } } }
        }
        for (from, speed, step, ts, ms, ds, bg) in parts {
            let sc: Vec<f64> = ms.iter().zip(&ds).map(|(m, d)| (0..3).map(|c| (m[c] - bg[c]).abs()).sum::<f64>() / (d + 12.0)).collect();
            for (i, &v) in sc.iter().enumerate() { let k = (ts[i] / fps) as usize; if let Some(x) = seen.get_mut(k) { *x = x.max(v); } }
            let mut srt = sc.clone(); srt.sort_by(f64::total_cmp);
            if let Ok(d) = std::env::var("STEAMY_LANE_DUMP") { use std::io::Write; if let Ok(mut f) = std::fs::OpenOptions::new().append(true).create(true).open(&d) { for i in 0..sc.len() { let _ = writeln!(f, "{:.3} {:.2} {:.0} {:.0} {:.0} {:.1}", ts[i] / fps, sc[i], ms[i][0], ms[i][1], ms[i][2], ds[i]); } } }
            // (the quiet quarter = the gaps between dots: a lane full of dots, CLIP 0502 at 1:36, lifted the middle to the dots' own)
            let usual = srt[srt.len() / 4];
            // (1.119.2) a real dot on its stripe stands far out (0506: 15 to 17, 0504: 20 to 40, the picture moving: 1 to 3)
            let thr = (usual * 3.0).max(5.0);
            let reach = ((0.09 * fps) / step).round().max(1.0) as usize;   // never two within 0.09 s
            // (Hero learns the dot, 2026-12-19) every clear top is a candidate: sure from `thr` on, a maybe from `low`;
            // which of them count is decided once the whole video is read, by what this video's sure dots look like
            let low = (usual * 1.8).max(3.0);
            for i in 0..sc.len() {
                if sc[i] < low { continue; }
                let (l, r) = (i.saturating_sub(reach), (i + reach + 1).min(sc.len()));
                if (l..r).all(|j| sc[j] < sc[i] || (sc[j] == sc[i] && j >= i)) { cands.push(Cand { t: ts[i] / fps * 1000.0, sure: sc[i] >= thr, col: ms[i], bg }); }
            }
            if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("  T {:.1}s v {speed:.2} usual {usual:.2} thr {thr:.2} top {:.2}", from as f64 / fps, srt[srt.len() - 1]); }
        }
        out.extend(learned(&cands));
        out.sort_by(f64::total_cmp);
        let mut kept: Vec<f64> = vec![];
        for t in out { if kept.last().map_or(true, |l| t - l >= 90.0) { kept.push(t); } }
        (kept, seen, slides, clear, saw)
    }

    /// a candidate beat: when, whether it stood out enough by itself, the dot's colour on its stripe, the lane's usual colour there
    struct Cand { t: f64, sure: bool, col: [f64; 3], bg: [f64; 3] }

    /// (Hero learns the dot, the plan's step 3, the user's pick "Hero learns the dot", 2026-12-19) This video's dot, learned from its
    /// sure hits: the colour it has on its stripe, and how far that colour is from the lane's own. Then every candidate is judged
    /// against it: a sure one that looks nothing like it (title text, a shirt, a cut) goes, a maybe that looks like it and stands
    /// apart from the lane like the sure ones do comes in. Fewer than 12 sure hits: nothing learned, the sure ones as before
    fn learned(c: &[Cand]) -> Vec<f64> {
        let off = std::env::var("STEAMY_HERO_LEARN").is_ok_and(|v| v == "0");
        let sure: Vec<&Cand> = c.iter().filter(|x| x.sure).collect();
        if off || sure.len() < 12 { return sure.iter().map(|x| x.t).collect(); }
        let med = |mut v: Vec<f64>| { v.sort_by(f64::total_cmp); v[v.len() / 2] };
        let dot: [f64; 3] = std::array::from_fn(|k| med(sure.iter().map(|x| x.col[k]).collect()));
        let dist = |a: &[f64; 3], b: &[f64; 3]| (0..3).map(|k| (a[k] - b[k]).abs()).sum::<f64>();
        let spread = med(sure.iter().map(|x| dist(&x.col, &dot)).collect());
        let apart = med(sure.iter().map(|x| dist(&x.col, &x.bg)).collect());
        let like = |x: &Cand, k: f64| dist(&x.col, &dot) <= (spread * k).max(24.0 * k / 2.0) && dist(&x.col, &x.bg) >= apart * 0.4;
        if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("learned dot {dot:?} spread {spread:.0} apart {apart:.0} sure {} cands {}", sure.len(), c.len()); }
        c.iter().filter(|x| if x.sure { like(x, 4.0) } else { like(x, 1.5) }).map(|x| x.t).collect()
    }

    /// (TODO 134, a first look) which rows and columns of the whole picture have dots sliding along them at a steady speed:
    /// every row (left → right and back) and column (both ways) of a 160 × 90 picture is a lane for `speed`.
    /// STEAMY_VIDEO=<clip> STEAMY_FFMPEG=<ffmpeg> cargo test --release --lib slide_rows -- --ignored --nocapture
    #[test] #[ignore]
    fn slide_rows() {
        let v = std::env::var("STEAMY_VIDEO").expect("STEAMY_VIDEO");
        let ff = std::path::PathBuf::from(std::env::var("STEAMY_FFMPEG").expect("STEAMY_FFMPEG"));
        let (gw, gh) = (160usize, 90usize);
        let fps = crate::gpu::probe(&ff, &v).map(|x| x.3).filter(|f| *f > 1.0).unwrap_or(30.0);
        let len: f64 = std::env::var("STEAMY_LEN").ok().and_then(|x| x.parse().ok()).unwrap_or(60000.0);
        let from: f64 = std::env::var("STEAMY_FROM").ok().and_then(|x| x.parse().ok()).unwrap_or(20000.0);
        let mut fr: Vec<Vec<u8>> = vec![];
        super::frames(&ff, std::path::Path::new(&v), fps, from, Some(len), &format!("scale={gw}:{gh}:flags=area"), gw * gh * 3, |f| { fr.push(f.to_vec()); true });
        let n = fr.len();
        let px = |f: &Vec<u8>, x: usize, y: usize| { let i = (y * gw + x) * 3; [f[i], f[i + 1], f[i + 2]] };
        let mut out: Vec<(f64, String)> = vec![];
        for (horiz, count, long) in [(true, gh, gw), (false, gw, gh)] {
            for k in 0..count {
                for back in [false, true] {
                    let rows: Vec<Row> = fr.iter().map(|f| (0..long).map(|i| { let i = if back { long - 1 - i } else { i }; if horiz { px(f, i, k) } else { px(f, k, i) } }).collect()).collect();
                    if let Some((sp, dip)) = speed(&rows, pace_of(&rows, 0, n), fps, 0, n, 0.0, long as f64 - 1.0, 0.0) {
                        out.push((dip, format!("{} {:.3} {} v {sp:.2} dip {dip:.3}", if horiz { "row" } else { "col" }, (k as f64 + 0.5) / count as f64, if back { "←" } else { "→" })));
                    }
                }
            }
        }
        out.sort_by(|a, b| b.0.total_cmp(&a.0));
        for o in out.iter().take(4) { println!("{}", o.1); }
        // along the best row: where things slide (the picture there a moment later = the picture further up the lane now),
        // against where they only change; and the colour of what slides. Printed every 2.5 % of the row
        let Some(best) = out.first() else { return };
        let w: Vec<&str> = best.1.split_whitespace().collect();
        let (horiz, at, back, sp) = (w[0] == "row", w[1].parse::<f64>().unwrap(), w[2] == "←", w[4].parse::<f64>().unwrap());
        let (count, long) = if horiz { (gh, gw) } else { (gw, gh) };
        let k = ((at * count as f64) - 0.5).round() as usize;
        let rows: Vec<Row> = fr.iter().map(|f| (0..long).map(|i| { let i = if back { long - 1 - i } else { i }; if horiz { px(f, i, k) } else { px(f, k, i) } }).collect()).collect();
        let d = |a: [f64; 3], b: [f64; 3]| (0..3).map(|c| (a[c] - b[c]).abs()).sum::<f64>();
        let mut prof = vec![];
        for x in 0..long {
            let (mut mv, mut st, mut c) = (0.0, 0.0, 0.0);
            let mut col = [0.0; 3]; let mut cw = 0.0;
            for t in 0..n.saturating_sub(2) {
                let s = x as f64;
                if s + sp * 2.0 >= long as f64 - 1.0 { break; }
                let now = at_(&rows[t + 2], s);
                let m = d(now, at_(&rows[t], s + sp * 2.0)); let q = d(now, at_(&rows[t], s));
                mv += m; st += q; c += 1.0;
                if q > 60.0 && m < 30.0 { for j in 0..3 { col[j] += now[j]; } cw += 1.0; }
            }
            if c > 0.0 { prof.push((x, (st - mv) / c, if cw > 0.0 { [col[0] / cw, col[1] / cw, col[2] / cw] } else { [0.0; 3] }, cw)); }
        }
        for (x, e, col, cw) in prof.iter().step_by((long / 40).max(1)) {
            let pos = if back { 1.0 - (*x as f64 + 0.5) / long as f64 } else { (*x as f64 + 0.5) / long as f64 };
            println!("  at {pos:.3}  slide {e:>6.1}  colour {:>3.0} {:>3.0} {:>3.0}  ({cw})", col[0], col[1], col[2]);
        }
    }
    /// (1.191.1) a bar whose dots switch sides, and one with dots from both sides at once
    #[test]
    fn a_bar_that_switches_sides() {
        let (r, l, no) = (vec![Some((5.0, 0.5)), None], vec![None, Some((5.05, 0.4))], vec![None, None]);
        assert!(switches(&[r.clone(), r.clone(), l.clone(), no.clone()], 1));
        assert!(!switches(&[r.clone(), r.clone(), no.clone()], 1));
        assert!(!switches(&vec![vec![Some((5.0, 0.5)), Some((5.0, 0.45))]; 6], 1));
        assert!(!switches(&[r.clone(), r, vec![None, Some((9.0, 0.4))]], 1));   // (something else moves there)
        assert_eq!(together(&[0.0, 500.0], &[540.0, 1000.0]), vec![0.0, 500.0, 1000.0]);
    }
    fn at_(r: &Row, s: f64) -> [f64; 3] { at(r, s) }

    #[test]
    fn hero_learns_the_dot() {
        let bg = [40.0, 40.0, 40.0];
        let purple = |t: f64, sure: bool, w: f64| Cand { t, sure, col: [212.0 + w, 63.0 - w, 236.0], bg };
        let mut c: Vec<Cand> = (0..20).map(|k| purple(k as f64 * 400.0, true, (k % 3) as f64 * 3.0)).collect();
        c.push(Cand { t: 9000.0, sure: true, col: [250.0, 250.0, 250.0], bg });   // white title text, stood out by itself
        c.push(purple(9400.0, false, 2.0));                                       // a faint dot of the same look
        c.push(Cand { t: 9800.0, sure: false, col: [60.0, 70.0, 50.0], bg });    // the picture moving a little
        let got = learned(&c);
        assert!(!got.contains(&9000.0) && got.contains(&9400.0) && !got.contains(&9800.0) && got.len() == 21, "{got:?}");
        // too few sure ones: nothing learned, the sure ones as before
        let few: Vec<Cand> = (0..5).map(|k| purple(k as f64 * 400.0, true, 0.0)).chain([purple(3000.0, false, 0.0)]).collect();
        assert_eq!(learned(&few).len(), 5);
    }

    /// the lane's beats, and the ring's where the lane has a gap (a gap: half again as long as the lane's own beats around it)
    pub fn fill(lane: &[f64], ring: &[f64], seen: &[f64], from: f64) -> Vec<f64> {
        // (1.119.2, 0504's first 40 s have no bar, and the ring took the body moving for hits) a lane that proved itself somewhere
        // (a dot standing out 10 times) also says where there are no dots: a ring hit with nothing on the lane for 2 s around it goes
        let proved = seen.iter().filter(|&&v| v >= 10.0).count() >= 5;
        let empty = |x: f64| { let k = ((x - from) / 1000.0).floor() as i64; proved && (k - 2..=k + 2).all(|i| i >= 0 && seen.get(i as usize).is_some_and(|&v| v < 2.5)) };
        let ring: Vec<f64> = ring.iter().copied().filter(|&x| !empty(x)).collect();
        let ring = &ring[..];
        // (1.119.1, the user: "0504 is a complete mess": a line over a striped shirt made hits 0.14 to 0.3 s apart) the lane's hits
        // count only in 12 s stretches where they come steadily, and fit the ring's own pace (the same, half or double) where the ring
        // sees a bar at all. (1.119.2, CLIP 0506: "it doesnt work": a faint grey ring the ring reader can't see; 1.119.1 also wanted a
        // ring hit within 2.5 s and threw out the lane's right ones, 1.65 s apart)
        let med = |v: &mut Vec<f64>| { v.sort_by(f64::total_cmp); v.get(v.len() / 2).copied() };
        let mut keep: Vec<f64> = vec![];
        if let (Some(&first), Some(&last)) = (lane.first(), lane.last()) {
            let mut t = first;
            while t <= last {
                let lw: Vec<f64> = lane.iter().copied().filter(|&x| x >= t && x < t + 12000.0).collect();
                let rw: Vec<f64> = ring.iter().copied().filter(|&x| x >= t && x < t + 12000.0).collect();
                let lg: Vec<f64> = lw.windows(2).map(|w| w[1] - w[0]).collect();
                let ok = match med(&mut lg.clone()) {
                    Some(m) if lw.len() >= 4 => {
                        let steady = lg.iter().filter(|&&g| [0.5, 1.0, 1.5, 2.0, 3.0].iter().any(|k| (g / (m * k) - 1.0).abs() <= 0.25)).count() as f64 >= 0.75 * lg.len() as f64;
                        let mut rg: Vec<f64> = rw.windows(2).map(|w| w[1] - w[0]).collect();
                        let fits = rw.len() < 4 || med(&mut rg).is_some_and(|r| [0.5, 1.0, 2.0].iter().any(|k| (m / (r * k) - 1.0).abs() <= 0.18)) || lw.len() as f64 > rw.len() as f64 * 1.15;
                        steady && fits
                    }
                    _ => false,
                };
                if ok { keep.extend(lw); }
                t += 12000.0;
            }
        }
        if std::env::var("STEAMY_BAR_DEBUG").is_ok() { eprintln!("lane kept {} of {}", keep.len(), lane.len()); }
        let lane = &keep[..];
        let mut g: Vec<f64> = lane.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp);
        let usual = g.get(g.len() / 2).copied().unwrap_or(500.0);
        let mut out = lane.to_vec();
        for &x in ring {
            let k = lane.partition_point(|&y| y < x);
            let (a, b) = (if k > 0 { lane[k - 1] } else { f64::MIN }, lane.get(k).copied().unwrap_or(f64::MAX));
            let near: Vec<f64> = ring.iter().copied().filter(|y| (y - x).abs() < 3000.0).collect();
            let mut lg: Vec<f64> = near.windows(2).map(|w| w[1] - w[0]).collect(); lg.sort_by(f64::total_cmp);
            let Some(&here) = lg.get(lg.len() / 2) else { continue };
            let apart = (0.35 * here).max(0.55 * usual);
            if b - a > 1.5 * here && out.iter().all(|y| (x - y).abs() > apart) { out.push(x); out.sort_by(f64::total_cmp); }
        }
        out
    }
}
