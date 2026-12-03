//! 1.14.0 – a clip that repeats gets a script that goes round (user: "we need to fix the loops. They do not really work, not
//! in the player, nor in the script"). The music's part did that since 0.28 (`rhythm::looped`), the bodies' part didn't:
//! at the end it held its last value for up to half a second, then jumped into the start. Now everything the script is
//! made from (the sound, the movement, what the AI saw, the cuts) is laid out as several rounds in a row, the script is
//! made from that, and one round from the middle is taken: its end knows what comes next. One round is as long as the
//! picture, not the sound – as the player plays it (app/src/loop.js).
use crate::autoscript::{apply_note, AutoParams, Envelope, SongMap};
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
        let ff = crate::goblin::find(&crate::store::data_dir()).1;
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
    let big = Envelope { full: pick(&env.full), low: if env.low.len() >= n { pick(&env.low) } else { vec![] }, bands: env.bands.iter().map(|b| pick(b)).collect(), round: 0.0, copies };
    // every `step` ms one value; the last one in the clip can lie a little past its end
    let nums = |v: &[f64], step: f64| -> Vec<f64> {
        if v.is_empty() { return vec![]; }
        let m = ((len / step).ceil() as usize).clamp(1, v.len());   // the values inside the round
        (0..(total / step).ceil() as usize).map(|i| {
            let x = (i as f64 * step) % len / step;
            let k = (x as usize).min(m - 1);
            // between the last one and the round's end it goes on to the first
            let (b, span) = if k + 1 < m { (v[k + 1], 1.0) } else { (v[0], (len / step - k as f64).max(1e-6)) };
            v[k] + (b - v[k]) * ((x - k as f64) / span).clamp(0.0, 1.0)
        }).collect()
    };
    let secs = |v: &[String]| -> Vec<String> {
        if v.is_empty() { return vec![]; }
        // (the last second is often only a piece, with nothing seen in it)
        let m = ((len / 1000.0).ceil() as usize).clamp(1, v.len());
        let w: Vec<&String> = (0..m).map(|k| if k > 0 && k == m - 1 && v[k].is_empty() { &v[k - 1] } else { &v[k] }).collect();
        (0..(total / 1000.0).ceil() as usize).map(|s| w[(((s as f64 * 1000.0 + 500.0) % len / 1000.0) as usize).min(m - 1)].clone()).collect()
    };
    let each = |f: &dyn Fn(f64)| (0..copies).for_each(|k| f(k as f64 * len));
    let mut q = p.clone();
    q.thrust = nums(&p.thrust, 50.0);
    q.motion = nums(&p.motion, 200.0);
    q.nudity = nums(&p.nudity, 1000.0);
    q.ai_seen = secs(&p.ai_seen);
    q.ai_onset = secs(&p.ai_onset);
    let times = |v: &[f64]| -> Vec<f64> { let o = std::cell::RefCell::new(vec![]); each(&|at| o.borrow_mut().extend(v.iter().filter(|&&t| t < len).map(|t| t + at))); o.into_inner() };
    q.cuts = times(&p.cuts);
    q.ext_beats = times(&p.ext_beats);
    q.ai_clips = (0..copies).flat_map(|k| p.ai_clips.iter().filter(|c| c.0 < len).map(move |c| (c.0 + k as f64 * len, c.1.min(len) + k as f64 * len, c.2.clone()))).collect();
    q.ai_reveals = p.ai_reveals.as_ref().map(|r| (0..copies).flat_map(|k| r.iter().filter(|x| x.0 < len).map(move |x| (x.0 + k as f64 * len, x.1.clone(), x.2 + k as f64 * len, x.3))).collect());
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
    if pick { crate::rhythm::apply_recipe(&mut q, "steady"); q.auto_recipe = String::new(); }
    let (pts, note, map) = apply_note(&big, &q);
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
        leads: m.leads.iter().filter_map(|x| cut(x.0, x.1, 1.0).map(|(s, e)| (s, e, x.2.clone(), x.3))).collect(),
        recipe: if pick { Some(("steady".into(), "a loop – the same groove all through".into())) } else { m.recipe },
    });
    // the note counts the rounds in a row: without those numbers, and with the tempo of the beats the AI heard
    let bpm = (p.beat_ai && p.ext_beats.len() >= 8).then(|| { let mut g: Vec<f64> = p.ext_beats.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp); 60_000.0 / g[g.len() / 2].max(1.0) }).filter(|b| (68.0..=185.0).contains(b));
    let mut words: Vec<String> = note.split(" · ").filter(|w| !["drop", "picture:", "scene change", "calmer", "build-up", "reveal"].iter().any(|x| w.contains(x)))
        .map(|w| match bpm { Some(b) if w.ends_with(" BPM") => format!("{b:.0} BPM"), _ => w.to_string() }).collect();
    words.push(format!("a loop of {:.1} s", len / 1000.0));
    let map = map.map(|mut m| { if let Some(b) = bpm { for t in &mut m.tempos { if t.2 > 0.0 { t.2 = b; } } } m });
    (out, words.join(" · "), map)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn clip(secs: f64, per: f64) -> (Envelope, AutoParams) {
        // the bodies move with a period that fits the clip; the sound is 30 ms longer than the picture and quiet
        let n = (secs * 100.0) as usize + 3;
        let env = Envelope { full: vec![1e-5; n], low: vec![], bands: vec![vec![1e-6; n]; 7], round: secs * 1000.0, ..Default::default() };
        let thrust: Vec<f64> = (0..(secs * 20.0) as usize + 1).map(|k| 0.1 * (std::f64::consts::TAU * (k as f64 / 20.0) / per + 1.0).sin()).collect();
        let seen: Vec<String> = (0..secs.ceil() as usize).map(|_| "#sex+penis+vagina+~nude".to_string()).collect();
        (env, AutoParams { engine: "gen".into(), depth: 1.0, floor: 0.0, thrust, ai_seen: seen, cuts_done: true, ai_reveals: Some(vec![]), gen_balance: 1.0, ..Default::default() })
    }
    #[test]
    fn a_loop_has_no_seam() {
        for toy in ["vibrate", "stroke"] {
            let (env, p) = clip(5.6, 0.7);
            let p = AutoParams { toy: toy.into(), ..p };
            let (pts, _, _) = crate::autoscript::generate_with_note(&env, &p);
            assert!((pts[0].0, pts[pts.len() - 1].0) == (0.0, 5600.0), "{toy}: {:?} {:?}", pts[0], pts[pts.len() - 1]);
            assert!((pts[0].1 - pts[pts.len() - 1].1).abs() < 8.0, "{toy}: the end is where the start is: {:?} {:?}", pts[0], pts[pts.len() - 1]);
            // the same number of thrusts in every 1.4 s of the circle, also over the seam
            let ups = |from: f64| { let v: Vec<f64> = (0..140).map(|k| value_at(&pts, (from + k as f64 * 10.0) % 5600.0)).collect(); let (lo, hi) = v.iter().fold((100.0f64, 0.0f64), |m, &x| (m.0.min(x), m.1.max(x))); (hi - lo, v.windows(2).filter(|w| w[0] < (lo + hi) / 2.0 && w[1] >= (lo + hi) / 2.0).count()) };
            for k in 0..8 { let u = ups(k as f64 * 700.0 + 100.0); assert!(u.0 > 40.0 && (1..=3).contains(&u.1), "{toy} {k}: {u:?}"); }
        }
    }
    #[test]
    fn a_video_that_does_not_repeat_stays_as_it_is() {
        let (env, p) = clip(30.0, 0.7);
        let env = Envelope { round: 0.0, ..env };
        assert_eq!(crate::autoscript::generate_with_note(&env, &p).0, apply_note(&env, &p).0);
    }
}
