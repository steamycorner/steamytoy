//! 1.27.0 – a quick look at the whole library (Road No104 / No116, user: "let the AI run small parts of the calculation for the whole
//! library … optional … a small part"): one picture every 2 seconds goes to the small part finder, on the processor. So steamylib
//! can show only videos where something is shown, and jump to it. About 40 to 70 times as fast as the video plays. Per video one small file
//! in `data\seen`: numbers only. The window decides when (seen.js), one video at a time.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// one picture every … seconds
pub const STEP: u32 = 2;
const V: u32 = 1;
const SIZE: usize = 320;
/// how sure it has to be
const SURE: f32 = 0.45;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Seen {
    pub v: u32,
    /// the file's size: another file at that path is looked at again
    pub size: u64,
    /// how many pictures it looked at
    pub n: u32,
    /// part → the pictures (times STEP seconds) that show it
    pub p: BTreeMap<String, Vec<u32>>,
}

fn file(data: &Path, key: &str) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    data.join("seen").join(format!("{:016x}-s{V}.json", hs.finish()))
}
pub fn read(data: &Path, key: &str) -> Option<Seen> { std::fs::read_to_string(file(data, key)).ok().and_then(|s| serde_json::from_str(&s).ok()) }

/// What's shown in the pictures of one video. `gone`: stop now.
fn look(ff: &Path, video: &str, gone: &dyn Fn() -> bool) -> Result<(u32, BTreeMap<String, Vec<u32>>), String> {
    let secs = crate::gpu::probe(ff, video).map_or(0.0, |p| p.2);
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error"]);
    // (only its key pictures, there's one every few seconds: that's five times as fast. A short clip is read whole)
    if secs > 45.0 { cmd.args(["-skip_frame", "nokey"]); }
    cmd.args(["-threads", "4", "-i", video, "-an", "-sn", "-vf", &format!("fps=1/{STEP},scale={SIZE}:{SIZE}:force_original_aspect_ratio=decrease,pad={SIZE}:{SIZE}:(ow-iw)/2:(oh-ih)/2,format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000 | 0x0000_4000); }   // no window, and everything else on the PC goes first
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let Some(mut out) = child.stdout.take() else { return Err("no pictures from ffmpeg".into()) };
    let (mut n, mut p) = (0u32, BTreeMap::<String, Vec<u32>>::new());
    let mut buf = vec![0u8; SIZE * SIZE * 3]; let (mut before, mut had) = (vec![], Vec::<String>::new());
    let r = loop {
        if gone() { break Err("stopped".to_string()); }
        if out.read_exact(&mut buf).is_err() { break Ok(()); }
        if buf != before {   // (the same key picture still)
            match crate::nude::detect(&buf) {
                Ok((_, found)) => { had = found.iter().filter(|f| f.score >= SURE).map(|f| f.part.to_string()).collect(); had.sort(); had.dedup(); }
                Err(e) => break Err(e),
            }
            before.clone_from(&buf);
        }
        for part in &had { p.entry(part.clone()).or_default().push(n); }
        n += 1;
    };
    let _ = child.kill(); let _ = child.wait();
    r.map(|_| (n, p))
}

/// Look at it, or take what's kept. A video nothing can be read from is kept too (n = 0), so it isn't tried again each time.
pub fn look_kept(data: &Path, key: &str, video: &str, ff: &Path, gone: &dyn Fn() -> bool) -> Result<Seen, String> {
    let size = std::fs::metadata(video).map_err(|e| e.to_string())?.len();
    if let Some(s) = read(data, key).filter(|s| s.size == size) { return Ok(s); }
    let (n, p) = look(ff, video, gone)?;
    let s = Seen { v: V, size, n, p };
    let f = file(data, key); let _ = std::fs::create_dir_all(data.join("seen"));
    std::fs::write(&f, serde_json::to_string(&s).unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(s)
}

// ------------------------------------------------------------------ Beat's eyes (1.105.0, TODO 122)
/// (1.151.0, the user: "Make Beat sample at the video's actual fps too"; before: 20 looks a second) Beat looks at every real frame of the
/// video; in a long one at every second, third … frame (18 000 looks: 5 minutes at 60 fps, 10 at 30), never under about five a second
fn every_nth(secs: f64, fps: f64) -> usize { ((secs * fps / 18_000.0).ceil() as usize).clamp(1, ((fps / 5.0) as usize).max(1)) }
/// One look: how much the picture changed since the one before (0 … 255), and what's in it: label (pro::LABELS), sure %, then the middle, the width
/// and the height in thousandths of the square
#[derive(Clone, Default, Debug, serde::Serialize, serde::Deserialize)]
struct Eye(f32, Vec<[i16; 6]>);
/// What counts: 0 an ass, 1 breasts, 2 between the legs, 3 a penis; bare, and how much it's worth (bare 0.5 … 1, covered 0.3 … 0.8)
fn what(label: i16) -> Option<(usize, bool, f64)> {
    Some(match *crate::nude::LABELS.get(label as usize)? {
        "FEMALE_GENITALIA_EXPOSED" => (2, true, 1.0), "MALE_GENITALIA_EXPOSED" => (3, true, 1.0), "ANUS_EXPOSED" => (0, true, 1.0),
        "FEMALE_BREAST_EXPOSED" => (1, true, 0.62), "BUTTOCKS_EXPOSED" => (0, true, 0.5),
        "FEMALE_GENITALIA_COVERED" | "ANUS_COVERED" => (2, false, 0.8), "BUTTOCKS_COVERED" => (0, false, 0.75), "FEMALE_BREAST_COVERED" => (1, false, 0.6),
        "BELLY_EXPOSED" => (4, false, 0.3), _ => return None,
    })
}
/// How much is shown in one look: 0 = dressed, 0.5 an ass, 0.62 breasts, 1 all of it
fn shown(e: &Eye) -> f64 { e.1.iter().filter(|b| b[1] >= 40).filter_map(|b| what(b[0])).filter(|w| w.1).map(|w| w.2).fold(0.0, f64::max) }
/// How near the camera is: the widest side of it against the picture's height, 0 … 1 (`side` = the picture's share of the square)
fn near(b: &[i16; 6], side: f64) -> f64 { ((b[4] as f64 * b[5] as f64).sqrt() / 1000.0 / side.sqrt() / 0.6).min(1.0) }

/// (1.106.0, TODO 124) Everything Beat sees in a video
#[derive(Clone, Default, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Sees {
    /// where it's bare: from ms, to ms, how much
    pub show: Vec<(f64, f64, f64)>,
    /// half a second each: from ms, how much it teases while covered, how near the camera is to what's bare (0 … 1)
    pub by: Vec<(f64, f64, f64)>,
    /// where something bounces: from ms, to ms, times a second, how hard (0 … 1)
    pub bounce: Vec<(f64, f64, f64, f64)>,
    pub cuts: Vec<f64>,
    /// (1.108.0, TODO 126) what each piece of the video shows, only as long as it shows: from ms, to ms, its step on the ladder
    pub steps: Vec<(f64, f64, u8)>,
    /// (1.112.0, TODO 129 B) how fast it moves, half a second each: from ms, against the video's own usual (1 = usual, 2 = twice as much)
    pub pace: Vec<(f64, f64)>,
    /// (1.207.0, TODO 318) the fast cuts are among them. A script from before has false: the window asks again when it's made anew
    pub fast: bool,
}
pub const COVERED_TITS: u8 = 1;
pub const COVERED_CROTCH: u8 = 2;
pub const TITS: u8 = 3;
pub const ASS: u8 = 4;
pub const SEX: u8 = 5;
pub const HOLE: u8 = 6;
pub const PUSSY: u8 = 7;
/// The user's own order (2026-12-14). Sex with neither of them in view isn't in it: between an ass and an ass that shows everything
pub const LADDER: [f64; 8] = [0.12, 0.12, 0.22, 0.36, 0.52, 0.64, 0.78, 1.0];
/// the step of one look: the highest thing in it. A pussy or an asshole on an ass = an ass that shows everything
fn step(e: &Eye) -> u8 {
    let b: Vec<&[i16; 6]> = e.1.iter().filter(|b| b[1] >= 40).collect();
    let on_ass = |p: &[i16; 6]| b.iter().any(|a| matches!(a[0], 2 | 17) && (p[2] - a[2]).abs() * 2 < a[4] + 40 && (p[3] - a[3]).abs() * 2 < a[5] + 80);
    b.iter().map(|p| match p[0] { 4 if !on_ass(p) => PUSSY, 4 | 6 => HOLE, 14 => SEX, 2 => ASS, 3 => TITS, 0 | 17 => COVERED_CROTCH, 16 => COVERED_TITS, _ => 0 }).max().unwrap_or(0)
}
/// What's there from cut to cut, and only as long as it's there (the user: "only go as long as it is visible"). A part counts when it's seen for a
/// quarter of a second or more; a third of a second without it is the eye blinking. A pussy always wins
fn shots(looks: &[Eye], fps: f64, cuts: &[f64]) -> Vec<(f64, f64, u8)> {
    let end = looks.len() as f64 * 1000.0 / fps;
    let mut out: Vec<(f64, f64, u8)> = vec![];
    let mut s = 0.0;
    for &e in cuts.iter().chain([&end]) {
        if e - s < 150.0 { continue; }   // (a flash of one picture belongs to the next shot)
        let x = ((s / 1000.0 * fps).round() as usize).min(looks.len());
        let l = &looks[x..((e / 1000.0 * fps).round() as usize).clamp(x, looks.len())];
        let each: Vec<u8> = l.iter().map(step).collect();
        // (is there this much, or more?)
        let seen = |k: u8| -> Vec<bool> {
            let mut m: Vec<bool> = each.iter().map(|&s| s >= k).collect();
            // (1.198.1, TODO 293, the user: "the hit for the … reveals is like a second too early") a stretch starts when it really shows: seen in most
            // of the quarter of a second from there on. Before, one blink ahead of it was enough, and a part seen in nearly all of a shot counted from
            // the shot's first picture. Right after a cut 0.35 s are only the eye waking up
            let (raw, need) = (m.clone(), ((0.25 * fps) as usize).max(1));
            let late = |from: usize, to: usize| {
                let on = (from..to).find(|&i| { let w = &raw[i..(i + need).min(raw.len())]; raw[i] && w.iter().filter(|b| **b).count() * 10 >= w.len() * 7 }).unwrap_or(from);
                #[cfg(test)] let on = if std::env::var("STEAMY_OLD_REVEALS").is_ok() { from } else { on };
                if from == 0 && on as f64 <= 0.35 * fps { from } else { on }
            };
            if m.iter().filter(|b| **b).count() * 5 >= m.len() * 4 { let on = late(0, m.len()); return (0..m.len()).map(|i| i >= on).collect(); }
            for (what, most) in [(false, 0.35), (true, 0.25)] {   // (first the blinks, then the flashes)
                let mut i = 0;
                while i < m.len() {
                    let j = (i..m.len()).find(|&j| m[j] != m[i]).unwrap_or(m.len());
                    if m[i] == what && ((j - i) as f64) < most * fps && (what || i > 0 && j < m.len()) { m[i..j].fill(!what); }
                    i = j;
                }
            }
            let mut i = 0;
            while i < m.len() {
                let j = (i..m.len()).find(|&j| m[j] != m[i]).unwrap_or(m.len());
                if m[i] { let on = late(i, j); m[i..on].fill(false); }
                i = j;
            }
            m
        };
        let up: Vec<Vec<bool>> = (1..=PUSSY).map(seen).collect();
        let first = out.len();
        for i in 0..l.len() {
            let k = (1..=PUSSY).rev().find(|&k| up[k as usize - 1][i]).unwrap_or(0);
            let (u, v) = (if i == 0 { s } else { (x + i) as f64 * 1000.0 / fps }, if i + 1 == l.len() { e } else { (x + i + 1) as f64 * 1000.0 / fps });
            match out.last_mut() { Some(o) if i > 0 && o.2 == k => o.1 = v, _ => out.push((u, v, k)) }
        }
        // (a sliver between two kinds goes to the one before it)
        let mut i = out.len();
        while i > first + 1 { i -= 1; if out[i].1 - out[i].0 < 200.0 && out[i].2 != PUSSY { out[i - 1].1 = out[i].1; out.remove(i); } }
        if out.len() > first + 1 && out[first].1 - out[first].0 < 200.0 { out[first + 1].0 = out[first].0; out.remove(first); }
        s = e;
    }
    out
}
/// The big eye looks five times a second, the small one twenty: what the big one found goes into the small one's looks around it, never over a cut
fn both(small: &[Eye], fps: f64, big: &[Eye], cuts: &[f64]) -> Vec<Eye> {
    if big.is_empty() { return small.to_vec(); }
    small.iter().enumerate().map(|(i, e)| {
        let t = i as f64 * 1000.0 / fps; let j = (t * BIG / 1000.0).round() as usize; let u = j as f64 * 1000.0 / BIG;
        let mut e = e.clone();
        if let Some(b) = big.get(j).filter(|_| !cuts.iter().any(|&c| c > t.min(u) && c <= t.max(u))) {
            // (only what the small one doesn't have at all: the same thing a tenth of a second apart isn't two)
            let had: Vec<i16> = e.1.iter().filter(|y| y[1] >= 40).map(|y| y[0]).collect();
            e.1.extend(b.1.iter().filter(|x| !had.contains(&x[0])));
        }
        e
    }).collect()
}
/// (1.108.0, the user with a picture: two sets of boxes, "often the ai view comes one frame earlier than the cut") `fps` alone hands out the last
/// picture that rounds to a look, up to half a look too late; `round=up` is the picture that's on the screen at that moment
const BIG: f64 = 5.0;
const BIG_SIZE: usize = 640;
/// what is kept of one video: its size, (looks a second, its sides), the two eyes, since 1.207.0 the fast cuts (`changes::Fast`; a file from
/// before has none and gets them)
type Kept = (u64, (f64, f64), (Vec<Eye>, Vec<Eye>), Option<Vec<f64>>);
fn kept_in(f: &Path) -> Option<Kept> {
    let t = std::fs::read_to_string(f).ok()?;
    serde_json::from_str::<Kept>(&t).ok().or_else(|| serde_json::from_str::<(u64, (f64, f64), (Vec<Eye>, Vec<Eye>))>(&t).ok().map(|k| (k.0, k.1, k.2, None)))
}
/// `fast`: the cuts of `changes::Fast`. They are for the hits alone; what's in view, bouncing and the speed go by the calmer list, as before 1.207.0
fn sees(small: &[Eye], big: &[Eye], fps: f64, side: f64, fast: Option<&[f64]>) -> Sees {
    let looks = small;
    let diffs: Vec<(f64, f64)> = looks.iter().enumerate().skip(1).map(|(i, e)| (((i as f64 - 0.5) * 1000.0 / fps).round(), e.0 as f64 / side)).collect();
    let cuts = crate::changes::cuts_of(&diffs);
    // (the bouncing from the small eye alone: it looks at every moment, and its boxes are all its own)
    let bounce = bounces(looks, fps, &cuts);
    let looks = &both(small, fps, big, &cuts)[..];
    let bare: Vec<f64> = looks.iter().map(shown).collect();
    let half = ((fps * 0.5).round() as usize).max(1);
    let by: Vec<(f64, f64, f64)> = looks.chunks(half).enumerate().map(|(i, c)| {
        // (the mean over all looks of the half second: one wrong box hardly counts)
        let mean = |bare: bool| c.iter().map(|e| e.1.iter().filter(|b| b[1] >= 40).filter_map(|b| what(b[0]).filter(|w| w.1 == bare).map(|w| if bare { near(b, side) } else { w.2 * (0.35 + 0.65 * near(b, side)) })).fold(0.0, f64::max)).sum::<f64>() / c.len() as f64;
        ((i * half) as f64 * 1000.0 / fps, (mean(false) * 100.0).round() / 100.0, (mean(true) * 100.0).round() / 100.0)
    }).collect();
    let pace = pace(&diffs, &cuts);
    Sees { steps: shots(looks, fps, &cuts), show: stretches(&bare, fps), by, bounce, cuts: crate::changes::join(&cuts, fast.unwrap_or_default()), pace, fast: fast.is_some() }
}
/// how much the picture moves per half second, the cuts left out, against the video's middle
fn pace(diffs: &[(f64, f64)], cuts: &[f64]) -> Vec<(f64, f64)> {
    let Some(end) = diffs.last().map(|d| d.0) else { return vec![] };
    let near_cut = |t: f64| { let i = cuts.partition_point(|&c| c < t - 120.0); cuts.get(i).is_some_and(|&c| c <= t + 120.0) };
    let mut by: Vec<(f64, f64)> = vec![];
    let mut s = 0.0;
    while s < end {
        let v: Vec<f64> = diffs.iter().filter(|d| d.0 >= s && d.0 < s + 500.0 && !near_cut(d.0)).map(|d| d.1).collect();
        by.push((s, if v.is_empty() { -1.0 } else { v.iter().sum::<f64>() / v.len() as f64 }));
        s += 500.0;
    }
    let mut all: Vec<f64> = by.iter().map(|b| b.1).filter(|&v| v > 0.0).collect();
    if all.len() < 8 { return vec![]; }
    all.sort_by(f64::total_cmp);
    let mid = all[all.len() / 2].max(1e-6);
    by.into_iter().map(|(t, v)| (t, if v < 0.0 { 1.0 } else { ((v / mid) * 100.0).round() / 100.0 })).collect()
}
/// Where an ass, breasts … go up and down (or left and right) again and again: the middle of the biggest one, two seconds at a time, never over a cut
fn bounces(looks: &[Eye], fps: f64, cuts: &[f64]) -> Vec<(f64, f64, f64, f64)> {
    if fps < 10.0 { return vec![]; }
    let at = |ms: f64| ((ms * fps / 1000.0).ceil() as usize).min(looks.len());
    let mut ends: Vec<usize> = cuts.iter().map(|&c| at(c)).collect(); ends.push(looks.len());
    let (two, step) = ((fps * 2.0) as usize, (fps / 2.0) as usize);
    let mut found: Vec<(usize, usize, f64, f64)> = vec![];
    let mut s = 0;
    for e in ends {
        let mut w = s;
        while w + two <= e {
            let mut best: Option<(f64, f64, f64)> = None;   // how sure × how hard, times a second, how hard
            for part in 0..3 {
                let big: Vec<Option<[f64; 4]>> = looks[w..w + two].iter().map(|l| l.1.iter().filter(|b| b[1] >= 35 && what(b[0]).is_some_and(|x| x.0 == part)).max_by_key(|b| b[4] as i32 * b[5] as i32).map(|b| [b[2], b[3], b[4], b[5]].map(|v| v as f64))).collect();
                let have: Vec<(usize, [f64; 4])> = big.iter().enumerate().filter_map(|(i, b)| b.map(|b| (i, b))).collect();
                if have.len() * 4 < two * 3 { continue; }
                let size = have.iter().map(|b| b.1[3].max(b.1[2])).sum::<f64>() / have.len() as f64;
                for ax in [1, 0] {
                    // (a look without it lies between its neighbours)
                    let y: Vec<f64> = (0..two).map(|i| { let k = have.partition_point(|h| h.0 < i); match (k.checked_sub(1).map(|j| have[j]), have.get(k)) {
                        (Some(a), Some(b)) => a.1[ax] + (b.1[ax] - a.1[ax]) * (i - a.0) as f64 / (b.0 - a.0) as f64, (Some(a), None) => a.1[ax], (None, b) => b.map_or(0.0, |b| b.1[ax]) } }).collect();
                    let r = (fps * 0.4) as usize;
                    let z: Vec<f64> = (0..two).map(|i| { let c = &y[i.saturating_sub(r)..(i + r + 1).min(two)]; (y[i] - c.iter().sum::<f64>() / c.len() as f64) / size.max(1.0) }).collect();
                    let hard = (z.iter().map(|v| v * v).sum::<f64>() / two as f64).sqrt();
                    // too little to feel, or the box jumps from one body to the other
                    if !(0.035..0.6).contains(&hard) || z.iter().any(|v| v.abs() > 1.2) { continue; }
                    let same = |k: usize| { let (mut a, mut b, mut c) = (0.0, 1e-9, 1e-9); for i in 0..two - k { a += z[i] * z[i + k]; b += z[i] * z[i]; c += z[i + k] * z[i + k]; } a / f64::sqrt(b * c) };
                    let (lo, hi) = ((fps / 5.0).round().max(3.0) as usize, (fps * 0.85) as usize);
                    let c: Vec<f64> = (lo - 1..=hi + 1).map(same).collect();
                    let Some((k, v)) = (1..c.len() - 1).filter(|&i| c[i] >= c[i - 1] && c[i] >= c[i + 1]).map(|i| (i, c[i])).max_by(|a, b| a.1.total_cmp(&b.1)) else { continue };
                    if v < 0.55 { continue; }
                    // (between two looks: the top of the curve through the three around it)
                    let d = c[k - 1] - 2.0 * c[k] + c[k + 1]; let off = if d.abs() > 1e-9 { (0.5 * (c[k - 1] - c[k + 1]) / d).clamp(-0.5, 0.5) } else { 0.0 };
                    if best.is_none_or(|b| v * hard > b.0) { best = Some((v * hard, fps / ((lo - 1 + k) as f64 + off), hard)); }
                }
            }
            if let Some(b) = best { found.push((w, w + two, b.1, b.2)); }
            w += step;
        }
        s = e;
    }
    // what goes on at about the same speed belongs together; only once in a while is chance
    let mut out: Vec<(usize, usize, Vec<f64>, Vec<f64>)> = vec![];
    for f in found { match out.last_mut() { Some(l) if f.0 <= l.1 && !cuts.iter().any(|&c| at(c) > l.0 && at(c) <= f.0) && (f.2 / l.2[l.2.len() / 2]).ln().abs() < 0.3 => { l.1 = f.1; l.2.push(f.2); l.2.sort_by(f64::total_cmp); l.3.push(f.3); } _ => out.push((f.0, f.1, vec![f.2], vec![f.3])) } }
    let ms = |i: usize| (i as f64 * 1000.0 / fps).round();
    let mut list: Vec<(f64, f64, f64, f64)> = out.into_iter().filter(|o| o.2.len() >= 2).map(|o| (ms(o.0), ms(o.1), (o.2[o.2.len() / 2] * 100.0).round() / 100.0, ((o.3.iter().sum::<f64>() / o.3.len() as f64 / 0.2).min(1.0) * 100.0).round() / 100.0)).collect();
    for i in 1..list.len() { if list[i].0 < list[i - 1].1 { let m = (list[i].0 + list[i - 1].1) / 2.0; list[i - 1].1 = m; list[i].0 = m; } }
    list
}
/// The looks → the stretches where it's bare: (from ms, to ms, how much). One wrong look doesn't count, neither way.
pub fn stretches(looks: &[f64], fps: f64) -> Vec<(f64, f64, f64)> {
    let n = looks.len(); let r = ((fps * 0.1).round() as usize).max(1); let least = ((fps * 0.2).round() as usize).max(2);
    let on: Vec<bool> = (0..n).map(|i| { let w = &looks[i.saturating_sub(r)..(i + r + 1).min(n)]; w.iter().filter(|v| **v > 0.0).count() * 2 > w.len() }).collect();
    let mut out: Vec<(f64, f64, f64)> = vec![];
    let mut i = 0;
    while i < n {
        if !on[i] { i += 1; continue; }
        let s = i; while i < n && on[i] { i += 1; }
        let v: Vec<f64> = looks[s..i].iter().copied().filter(|v| *v > 0.0).collect();
        if i - s < least || v.is_empty() { continue; }
        // (a look stands for the moment around it)
        let at = |i: usize| ((i as f64 - 0.5) * 1000.0 / fps).max(0.0).round();
        out.push((at(s), at(i), (v.iter().sum::<f64>() / v.len() as f64 * 100.0).round() / 100.0));
    }
    out
}
/// Beat looks at the video: every frame (`every_nth`) through the small part finder, on the processor. Kept per video, numbers only.
pub fn eyes_kept(data: &Path, key: &str, video: &str, ff: &Path, gone: &dyn Fn() -> bool, told: &dyn Fn(f64, Option<(usize, usize)>)) -> Result<Sees, String> {
    let size = std::fs::metadata(video).map_err(|e| e.to_string())?.len();
    let f = file(data, key); let f = f.with_file_name(f.file_name().unwrap_or_default().to_string_lossy().replace(&format!("-s{V}."), "-e7."));
    if let Some((s, fps, v, fast)) = kept_in(&f) && s == size {
        if fast.is_some() { return Ok(sees(&v.0, &v.1, fps.0, fps.1, fast.as_deref())); }
        // (looked at before 1.207.0: only the fast cuts are missing. 1.208.0, the user: "it gets stuck at 0% and then jumps to 90": it says how far it is)
        let fast = match crate::changes::scan(video, ff, gone, &|p| told(p, None)) { Ok(x) => Some(x.1), Err(_) if gone() => return Err("stopped".into()), Err(e) => { log::warn!("[eyes] the fast cuts: {e}"); None } };
        if fast.is_some() { let _ = std::fs::write(&f, serde_json::to_string(&(size, fps, (&v.0, &v.1), &fast)).unwrap_or_default()); }
        return Ok(sees(&v.0, &v.1, fps.0, fps.1, fast.as_deref()));
    }
    let about = crate::gpu::probe(ff, video); let secs = about.as_ref().map_or(0.0, |p| p.2);
    let own = crate::vfps::own(Path::new(video), about.as_ref().map_or(30.0, |p| p.3)); let nth = every_nth(secs, own);
    #[cfg(test)]
    let nth = std::env::var("STEAMY_NTH").ok().and_then(|x| x.parse().ok()).unwrap_or(nth);
    let fps = own / nth as f64;
    // (how much the picture changed is still measured over about 1/20 s, whatever the video's rate: a cut or a bounce counts as it did)
    let back = ((fps / 20.0).round() as usize).max(1);
    let side = about.as_ref().map_or(0.5625, |p| { let (w, h) = (p.0 as f64, p.1 as f64); if w > 0.0 && h > 0.0 { w.min(h) / w.max(h) } else { 0.5625 } });
    // the big eye looks beside it, on the graphics card. Nobody waits long for it: on a slow one it's left out
    let off = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let big = { let (ff, video, off) = (ff.to_path_buf(), video.to_string(), off.clone()); std::thread::spawn(move || big_looks(&ff, &video, secs, &off)) };
    // (1.207.0) the fast cuts, beside it
    let quick = { let (ff, video, off) = (ff.to_path_buf(), video.to_string(), off.clone()); std::thread::spawn(move || crate::changes::scan(&video, &ff, &|| off.load(std::sync::atomic::Ordering::Relaxed), &|_| {})) };
    struct Off(std::sync::Arc<std::sync::atomic::AtomicBool>);
    impl Drop for Off { fn drop(&mut self) { self.0.store(true, std::sync::atomic::Ordering::Relaxed); } }
    let _off = Off(off);
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-hwaccel", "auto", "-i", video, "-an", "-sn", "-vf", &format!("fps={}:round=up,scale={SIZE}:{SIZE}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad={SIZE}:{SIZE}:(ow-iw)/2:(oh-ih)/2,format=rgb24", crate::vfps::rate(own, nth)), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000 | 0x0000_4000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let Some(mut out) = child.stdout.take() else { return Err("no pictures from ffmpeg".into()) };
    // several look at once, half of the processor at most
    let many = (std::thread::available_parallelism().map_or(4, |n| n.get()) / 4).clamp(1, 6);
    let mut eyes = vec![]; for _ in 0..many { match crate::nude::small() { Ok(s) => eyes.push(s), Err(e) => { let _ = child.kill(); let _ = child.wait(); return Err(e); } } }
    const EACH: usize = 4;
    let one = SIZE * SIZE * 3;
    let (mut buf, mut looks) = (vec![0u8; one * EACH * many], Vec::<Eye>::new());
    let mut past = std::collections::VecDeque::<Vec<f32>>::new();
    let (mut said, mut wait) = (std::time::Instant::now(), 1.0f64);   // (1.171.0: the cuts and hot moments so far, about once a second, never more than 5 % of the time)
    let r = loop {
        if gone() { break Err("stopped".to_string()); }
        let mut full = 0;
        while full < buf.len() { match out.read(&mut buf[full..]) { Ok(0) | Err(_) => break, Ok(n) => full += n } }
        let n = full / one; if n == 0 { break Ok(()); }
        let got: Vec<Result<Vec<(Vec<f32>, Eye)>, String>> = std::thread::scope(|s| {
            let jobs: Vec<_> = eyes.iter_mut().zip(buf[..n * one].chunks(one * EACH)).map(|(eye, part)| s.spawn(move || part.chunks(one).map(|p| one_look(eye, p)).collect::<Result<Vec<_>, String>>())).collect();
            jobs.into_iter().map(|j| j.join().unwrap_or_else(|_| Err("a look failed".into()))).collect()
        });
        match got.into_iter().collect::<Result<Vec<Vec<_>>, String>>() {
            Ok(v) => for (now, mut eye) in v.into_iter().flatten() {
                if let Some(was) = past.front() { eye.0 = (now.iter().zip(was).map(|(a, b)| (a - b).abs()).sum::<f32>() / now.len() as f32 * 10.0).round() / 10.0; }
                if past.len() >= back { past.pop_front(); }
                past.push_back(now); looks.push(eye);
            },
            Err(e) => break Err(e),
        }
        if n < EACH * many { break Ok(()); }
        if secs > 0.0 {
            let found = (said.elapsed().as_secs_f64() > wait).then(|| { let t = std::time::Instant::now(); let s = sees(&looks, &[], fps, side, None); wait = (t.elapsed().as_secs_f64() * 20.0).max(1.0); said = std::time::Instant::now(); (s.cuts.len(), s.show.len()) });
            told((looks.len() as f64 / fps / secs).min(1.0), found);
        }
    };
    let _ = child.kill(); let _ = child.wait();
    r?;
    // (it broke off in the middle: then nothing is kept, and Beat goes by the song)
    if looks.is_empty() || secs > 0.0 && (looks.len() as f64) < secs * fps * 0.9 - 2.0 * fps { return Err("the picture couldn't be read".into()); }
    while !big.is_finished() { if gone() { return Err("stopped".into()); } std::thread::sleep(std::time::Duration::from_millis(50)); }
    let big = big.join().unwrap_or_default();
    while !quick.is_finished() { if gone() { return Err("stopped".into()); } std::thread::sleep(std::time::Duration::from_millis(50)); }
    let fast = match quick.join() { Ok(Ok(x)) => Some(x.1), Ok(Err(e)) => { log::warn!("[eyes] the fast cuts: {e}"); None } Err(_) => None };
    let _ = std::fs::create_dir_all(data.join("seen"));
    let _ = std::fs::write(&f, serde_json::to_string(&(size, (fps, side), (&looks, &big), &fast)).unwrap_or_default());
    Ok(sees(&looks, &big, fps, side, fast.as_deref()))
}
/// Five pictures a second through the big part finder. Empty when it can't, or when all of it would take far longer than the small one
fn big_looks(ff: &Path, video: &str, secs: f64, off: &std::sync::atomic::AtomicBool) -> Vec<Eye> {
    let mut eye = match crate::gpu::big_eye() { Some(Ok(s)) => s, Some(Err(e)) => { log::warn!("[eyes] the big one didn't start: {e}"); return vec![]; } None => return vec![] };
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-hwaccel", "auto", "-i", video, "-an", "-sn", "-vf", &format!("fps={BIG}:round=up,scale={BIG_SIZE}:{BIG_SIZE}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad={BIG_SIZE}:{BIG_SIZE}:(ow-iw)/2:(oh-ih)/2,format=rgb24"), "-f", "rawvideo", "-"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000 | 0x0000_4000); }
    let Ok(mut child) = cmd.spawn() else { return vec![] };
    let Some(mut out) = child.stdout.take() else { return vec![] };
    let mut buf = vec![0u8; BIG_SIZE * BIG_SIZE * 3]; let mut v = vec![];
    let mut t = std::time::Instant::now();
    while out.read_exact(&mut buf).is_ok() {
        if off.load(std::sync::atomic::Ordering::Relaxed) { v.clear(); break; }
        match one_look(&mut eye, &buf) { Ok(l) => v.push(l.1), Err(e) => { log::warn!("[eyes] the big one: {e}"); v.clear(); break; } }
        if v.len() == 5 { t = std::time::Instant::now(); }   // (the first ones are slow)
        if v.len() == 45 && t.elapsed().as_secs_f64() / 40.0 * secs * BIG > 25f64.max(secs / 6.0) { log::info!("[eyes] the big one would take too long here"); v.clear(); break; }
    }
    let _ = child.kill(); let _ = child.wait();
    v
}
/// (1.107.0) Beat's AI view: looks a second, what was seen in each, where the cuts are (ms)
pub fn eyes_boxes(data: &Path, key: &str) -> Option<(f64, Vec<Vec<[i16; 6]>>, Vec<f64>)> {
    let f = file(data, key); let f = f.with_file_name(f.file_name()?.to_string_lossy().replace(&format!("-s{V}."), "-e7."));
    let (_, (fps, side), (small, big), fast) = kept_in(&f)?;
    let diffs: Vec<(f64, f64)> = small.iter().enumerate().skip(1).map(|(i, e)| (((i as f64 - 0.5) * 1000.0 / fps).round(), e.0 as f64 / side)).collect();
    let cuts = crate::changes::cuts_of(&diffs);
    Some((fps, both(&small, fps, &big, &cuts).into_iter().map(|e| e.1.into_iter().filter(|b| b[1] >= 40).collect()).collect(), crate::changes::join(&cuts, &fast.unwrap_or_default())))
}
/// one picture: a small grid of it (how much it changes comes out of two of those), and everything the part finder knows in it
fn one_look(eye: &mut ort::session::Session, p: &[u8]) -> Result<(Vec<f32>, Eye), String> {
    const G: usize = 40; let z = ((p.len() / 3) as f64).sqrt() as usize; let d = z / G;
    let mut grid = vec![0f32; G * G];
    for y in 0..z { for x in 0..z { let i = (y * z + x) * 3; grid[y / d * G + x / d] += (p[i] as f32 + p[i + 1] as f32 + p[i + 2] as f32) / (3 * d * d) as f32; } }
    let f = crate::nude::detect_all(eye, p)?;
    Ok((grid, Eye(0.0, f.iter().take(12).map(|x| { let b = x.2.map(|v| (v * 1000.0).round() as i16); [x.0 as i16, (x.1 * 100.0).round() as i16, b[0], b[1], b[2], b[3]] }).collect())))
}

#[cfg(test)]
mod tests {
    /// (1.151.0) Beat's eyes on one clip: how long they take, its cuts and bounces. STEAMY_NTH=3 looks at every third frame (20 a second of 60, as before)
    /// STEAMY_VIDEO=<clip> STEAMY_FFMPEG=<ffmpeg> cargo test --release --lib beats_eyes -- --ignored --nocapture
    #[test]
    #[ignore]
    fn beats_eyes() {
        let v = std::env::var("STEAMY_VIDEO").expect("STEAMY_VIDEO"); let ff = std::path::PathBuf::from(std::env::var("STEAMY_FFMPEG").expect("STEAMY_FFMPEG"));
        let d = std::env::temp_dir().join(format!("steamy-eyes-{}", std::process::id())); let t = std::time::Instant::now();
        let s = super::eyes_kept(&d, "x", &v, &ff, &|| false, &|_, _| {}).expect("eyes"); let took = t.elapsed().as_secs_f64(); let t = std::time::Instant::now();
        let c = crate::changes::cuts(&v, &ff, &|| false).expect("cuts");
        println!("eyes {took:.0} s, {} cuts, {} bounces ({:.0} s, {:.2} a second in the middle), {} stretches bare, {} steps · the quick look alone {:.0} s, {} cuts", s.cuts.len(), s.bounce.len(),
            s.bounce.iter().map(|b| b.1 - b.0).sum::<f64>() / 1000.0, { let mut r: Vec<f64> = s.bounce.iter().map(|b| b.2).collect(); r.sort_by(f64::total_cmp); r.get(r.len() / 2).copied().unwrap_or(0.0) }, s.show.len(), s.steps.len(), t.elapsed().as_secs_f64(), c.len());
        println!("CUTS {}", serde_json::to_string(&s.cuts).unwrap()); println!("QUICK {}", serde_json::to_string(&c).unwrap());
        let _ = std::fs::remove_dir_all(&d);
    }
    use super::*;
    #[test]
    fn a_flash_and_a_wrong_look_are_no_stretch() {
        let mut v = vec![0.0; 40]; v[5] = 1.0;                       // one look: nothing
        for x in v[20..30].iter_mut() { *x = 1.0; } v[24] = 0.0;     // two seconds, one look missed
        assert_eq!(stretches(&v, 5.0), vec![(3_900.0, 5_900.0, 1.0)]);
        assert!(stretches(&[], 20.0).is_empty());
    }
    #[test]
    fn it_sees_a_bounce_a_close_up_and_every_shot() {
        // an ass (covered) goes up and down twice a second; from 10 s on it only drifts; at 20 s a cut, and it's bare and near
        let v: Vec<Eye> = (0..800).map(|i| { let t = i as f64 / 20.0;
            if i < 200 { Eye(1.0, vec![[17, 80, 500, (500.0 + 45.0 * (t * 2.0 * std::f64::consts::TAU).sin()) as i16, 200, 200]]) }
            else if i < 400 { Eye(1.0, vec![[17, 80, 500, 400 + (i - 200) as i16 / 2, 200, 200]]) }
            else { Eye(if i == 400 { 90.0 } else { 1.0 }, if i < 600 { vec![[4, 80, 500, 500, 450, 450]] } else { vec![] }) } }).collect();
        let s = sees(&v, &[], 20.0, 0.5625, None);
        assert_eq!(s.cuts, vec![19_975.0]);
        assert_eq!(s.bounce.len(), 1, "{:?}", s.bounce); let b = s.bounce[0];
        assert!(b.0 == 0.0 && (b.1 - 10_000.0).abs() <= 1_500.0 && (b.2 - 2.0).abs() < 0.15 && b.3 > 0.5, "{b:?}");
        assert!(s.by[2].1 > 0.3 && s.by[2].2 == 0.0 && s.by[42].1 == 0.0 && s.by[42].2 > 0.9, "{:?} {:?}", s.by[2], s.by[42]);
        assert_eq!(s.steps.iter().map(|x| x.2).collect::<Vec<_>>(), [COVERED_CROTCH, PUSSY, 0]);
        // tits alone, then a cut to an ass with them, then the big eye finds what the small one missed
        let mut v: Vec<Eye> = (0..60).map(|i| Eye(if i % 20 == 0 { 90.0 } else { 1.0 }, vec![[3, 80, 300, 300, 100, 100]])).collect();
        for e in v[20..40].iter_mut() { e.1.push([2, 70, 600, 600, 200, 200]); }
        let big: Vec<Eye> = (0..15).map(|i| Eye(1.0, if i >= 10 { vec![[4, 70, 500, 700, 80, 80]] } else { vec![] })).collect();
        assert_eq!(sees(&v, &big, 20.0, 0.5625, None).steps.iter().map(|x| x.2).collect::<Vec<_>>(), [TITS, ASS, PUSSY]);
        // (1.198.1, TODO 293) covered for the first second of a ten second shot, then not: from there on. A tenth of a second = from the cut on
        for (wait, from) in [(20, 1_000.0), (2, 0.0)] {
            let v: Vec<Eye> = (0..200).map(|i| Eye(1.0, vec![[if i < wait { 16 } else { 3 }, 80, 300, 300, 100, 100]])).collect();
            let s = sees(&v, &[], 20.0, 0.5625, None).steps;
            assert_eq!(s.iter().find(|x| x.2 == TITS).map(|x| (x.0, x.1)), Some((from, 10_000.0)), "{s:?}");
        }
        // the box jumps from one body to another: no bounce
        let j: Vec<Eye> = (0..200).map(|i| Eye(1.0, vec![[3, 80, if i / 5 % 2 == 0 { 200 } else { 800 }, 500, 120, 120]])).collect();
        assert!(sees(&j, &[], 20.0, 0.5625, None).bounce.is_empty());
    }
    #[test]
    fn what_was_seen_is_kept_until_the_file_changes() {
        let d = std::env::temp_dir().join(format!("steamytoy-seen-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let v = d.join("a.mp4"); std::fs::write(&v, b"12345").unwrap(); let v = v.to_string_lossy().into_owned();
        let s = Seen { v: V, size: 5, n: 10, p: [("breasts".to_string(), vec![3, 4])].into() };
        std::fs::create_dir_all(d.join("seen")).unwrap(); std::fs::write(file(&d, "file:a"), serde_json::to_string(&s).unwrap()).unwrap();
        let none = Path::new("no-ffmpeg-here");
        assert_eq!(look_kept(&d, "file:a", &v, none, &|| false).unwrap(), s);
        std::fs::write(&v, b"123456").unwrap(); assert!(look_kept(&d, "file:a", &v, none, &|| false).is_err(), "looked at again");
        assert!(look_kept(&d, "file:b", "not there.mp4", none, &|| false).is_err()); let _ = std::fs::remove_dir_all(&d);
    }

}
