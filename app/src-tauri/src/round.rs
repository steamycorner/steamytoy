//! 1.14.0 – a clip that repeats gets a script that goes round (user: "we need to fix the loops. They do not really work, not
//! in the player, nor in the script"). The music's part did that since 0.28 (`rhythm::looped`), the bodies' part didn't:
//! at the end it held its last value for up to half a second, then jumped into the start. Now everything the script is
//! made from (the sound, the movement, what the AI saw, the cuts) is laid out as several rounds in a row, the script is
//! made from that, and one round from the middle is taken: its end knows what comes next. One round is as long as the
//! picture, not the sound – as the player plays it (app/src/loop.js).
use crate::autoscript::{write_one, AutoParams, Envelope, SongMap};
use std::path::Path;

/// up to this long a clip always counts as a loop (as for the music's part); longer ones when their last picture runs into the first
const SHORT: f64 = 20_000.0;
const LONGEST: f64 = 60_000.0;

/// How long one round of this video is (ms), 0 = it doesn't repeat
pub fn of(video: &Path) -> f64 {
    static KNOWN: std::sync::Mutex<Vec<(std::path::PathBuf, u64, f64)>> = std::sync::Mutex::new(vec![]);
    let size = std::fs::metadata(video).map(|m| m.len()).unwrap_or(0);
    if let Some(k) = KNOWN.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|k| k.0 == video && k.1 == size) { return k.2; }
    let len = crate::vfps::video_len(video).unwrap_or(0.0) * 1000.0;
    let r = if !(1000.0..=LONGEST).contains(&len) { 0.0 } else if len <= SHORT { len } else {
        let ff = crate::ffmpeg::find(&crate::store::data_dir());
        if ff.is_some_and(|ff| crate::changes::runs_round(&video.to_string_lossy(), &ff, len)) { len } else { 0.0 }
    };
    let mut k = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    if k.len() > 200 { k.clear(); }
    k.push((video.to_path_buf(), size, r));
    r
}

/// Everything as `copies` rounds of `len` ms in a row
fn rounds(env: &Envelope, p: &AutoParams, len: f64, copies: usize) -> (Envelope, AutoParams) {
    let total = len * copies as f64;
    let n = env.len();
    let pick = |v: &[f32]| -> Vec<f32> { (0..(total / 10.0).round() as usize).map(|i| v[(((i as f64 * 10.0) % len / 10.0) as usize).min(n - 1)]).collect() };
    let big = Envelope { full: pick(&env.full), low: if env.low.len() >= n { pick(&env.low) } else { vec![] }, bands: env.bands.iter().map(|b| pick(b)).collect(), ears: env.ears.iter().map(|e| { let e = e.as_bytes(); (0..(total / crate::roll::STEP).round() as usize).filter_map(|i| e.get((((i as f64 * crate::roll::STEP) % len / crate::roll::STEP) as usize).min(e.len().saturating_sub(1))).map(|&b| b as char)).collect() }).collect(), round: 0.0, copies, old: env.old };
    let each = |f: &dyn Fn(f64)| (0..copies).for_each(|k| f(k as f64 * len));
    let mut q = p.clone();
    let times = |v: &[f64]| -> Vec<f64> { let o = std::cell::RefCell::new(vec![]); each(&|at| o.borrow_mut().extend(v.iter().filter(|&&t| t < len).map(|t| t + at))); o.into_inner() };
    q.cuts = times(&p.cuts);
    q.ext_beats = times(&p.ext_beats);
    q.show = None; q.look = None;   // (a short clip that repeats has no story)
    (big, q)
}

fn value_at(v: &[(f64, f64)], t: f64) -> f64 {
    let i = v.partition_point(|x| x.0 <= t);
    if i == 0 { return v.first().map_or(0.0, |x| x.1); }
    if i >= v.len() { return v.last().map_or(0.0, |x| x.1); }
    let (a, b) = (v[i - 1], v[i]);
    if b.0 <= a.0 { b.1 } else { a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0) }
}

/// The script of a clip that repeats
pub fn generate(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    let len = env.round;
    let copies = ((30_000.0 / len).ceil() as usize).max(3);
    let (big, mut q) = rounds(env, p, len, copies);
    let pick = q.auto_recipe == "auto";
    // (1.97.0: it keeps the song as it is – *steady* took the hit out of a short clip's drop)
    if pick { q.auto_recipe = String::new(); }
    let (pts, note, map) = write_one(&big, &q);
    if pts.len() < 2 { return (pts, note, map); }
    let (a, b) = ((copies / 2) as f64 * len, (copies / 2 + 1) as f64 * len);
    // the same place in the circle at both ends – so any player goes round without a step
    let seam = value_at(&pts, a);
    let mut out = vec![(0.0, seam)];
    out.extend(pts.iter().filter(|x| x.0 > a + 4.0 && x.0 < b - 4.0).map(|x| (x.0 - a, x.1)));
    out.push((len.floor(), value_at(&pts, b)));
    let cut = |s: f64, e: f64, k: f64| { let (s, e) = (s.max(a / k), e.min(b / k)); (e > s).then(|| (s - a / k, e - a / k)) };
    let map = map.map(|m| SongMap {
        sections: m.sections.iter().filter_map(|x| cut(x.1, x.2, 1000.0).map(|(s, e)| (x.0.clone(), s, e))).collect(),
        tempos: m.tempos.iter().filter_map(|x| cut(x.0, x.1, 1000.0).map(|(s, e)| (s, e, x.2))).collect(),
        recipe: if pick { Some(("heard".into(), "a loop – the song as it is".into())) } else { m.recipe },
    });
    // the note counts the rounds in a row: without those numbers, and with the tempo of the beats the AI heard
    let bpm = (p.beat_ai && p.ext_beats.len() >= 8).then(|| { let mut g: Vec<f64> = p.ext_beats.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp); 60_000.0 / g[g.len() / 2].max(1.0) }).filter(|b| (68.0..=185.0).contains(b));
    let mut words: Vec<String> = note.split(" · ").filter(|w| !["drop", "build-up"].iter().any(|x| w.contains(x)))
        .map(|w| match bpm { Some(b) if w.ends_with(" BPM") => format!("{b:.0} BPM"), _ => w.to_string() }).collect();
    words.push(format!("a loop of {:.1} s", len / 1000.0));
    let map = map.map(|mut m| { if let Some(b) = bpm { for t in &mut m.tempos { if t.2 > 0.0 { t.2 = b; } } } m });
    (out, words.join(" · "), map)
}

#[cfg(test)]
mod tests {
    use super::*;
    /// a quiet kick twice a second in a clip of `secs`; the sound is 30 ms longer than the picture
    fn clip(secs: f64) -> (Envelope, AutoParams) {
        let n = (secs * 100.0) as usize + 3;
        let mut e = Envelope { full: vec![1e-5; n], low: vec![1e-6; n], bands: vec![vec![1e-6; n]; 7], round: secs * 1000.0, ..Default::default() };
        for i in (0..n).step_by(50) { for k in 0..10 { if i + k < n { let v = 0.4 * 0.5f32.powi(k as i32); e.full[i + k] += v; e.low[i + k] += v; e.bands[0][i + k] += v; e.bands[1][i + k] += v; } } }
        (e, AutoParams { toy: "vibrate".into(), shape: "rhythm".into(), sensitivity: 1.0, density: 1.0, depth: 1.0, freq_lo: 20.0, freq_hi: 200.0, auto_recipe: "auto".into(), cuts_done: true, ..Default::default() })
    }
    #[test]
    fn a_loop_has_no_seam() {
        let (env, p) = clip(6.0);
        let (pts, _, _) = crate::autoscript::generate_with_note(&env, &p);
        assert!((pts[0].0, pts[pts.len() - 1].0) == (0.0, 6000.0), "{:?} {:?}", pts[0], pts[pts.len() - 1]);
        assert!((pts[0].1 - pts[pts.len() - 1].1).abs() < 8.0, "the end is where the start is: {:?} {:?}", pts[0], pts[pts.len() - 1]);
    }
    #[test]
    fn a_video_that_does_not_repeat_stays_as_it_is() {
        let (env, p) = clip(30.0);
        let env = Envelope { round: 0.0, ..env };
        assert_eq!(crate::autoscript::generate_with_note(&env, &p).0, write_one(&env, &p).0);
    }
}
