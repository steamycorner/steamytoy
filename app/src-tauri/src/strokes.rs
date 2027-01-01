//! 1.75.0 – strokes that fit inside the stroker guard: the whole way down, and still on the beat.
//!
//! The guard (toy.rs) lets no move go faster than GUARD_TOP_SPEED. A stroke that was written faster turned round on the beat, but
//! before it was down (measured 2026-12-12: at 120 BPM down to 40 instead of 10). So a script is played inside the
//! guard: the way down starts earlier, and where there's no time the stroke gets shorter from the bottom and keeps its tip.
//! The guard itself isn't touched, it still checks every move. (Since 1.109.0 steamytoy makes no stroker scripts any more, it only plays them.)
//! Not in here: the toy's own delay and Bluetooth.

use crate::engine::FULL_STROKE_SPEED;
use crate::toy::{GUARD_EDGE, GUARD_TOP_SPEED};

/// Planned a little slower than the guard allows: a command goes out up to 10 ms after its moment, and a move that isn't done when
/// the next one turns back counts as a sudden turn
const RESERVE: f64 = 0.9;
/// A top that belongs to the picture (a funscript) starts down at most this much earlier (2 frames, hardly felt)
pub const EARLY_MS: f64 = 66.0;
/// steamytoy's normal range (5 – 95)
pub const NORMAL_SPAN: f64 = 0.9;

/// The fastest the guard lets a stroker go, in the engine's positions (0..100, before the guard's own ends) a second
pub fn guard_speed(limit: f64) -> f64 { (limit.clamp(0.05, 1.0) * FULL_STROKE_SPEED).min(GUARD_TOP_SPEED) / (1.0 - 2.0 * GUARD_EDGE) }
/// The fastest a script's line may go (units a second) on a toy that uses `span` (0..1) of its way
pub fn script_speed(limit: f64, span: f64) -> f64 { guard_speed(limit) * RESERVE / span.clamp(0.05, 1.0) }
/// … for a script that's written into a file (1.125.0, TODO 139: steamytoy writes stroker scripts again)
pub fn written_speed() -> f64 { script_speed(1.0, NORMAL_SPAN) }

/// Fits a stroker's line under `speed` (units a second). (1) A top moves inside the time between the two bottoms around it, at most
/// `early` ms, so there's enough time for the way down (and up); with too little time for both, it's shared by their lengths.
/// Bottoms never move: they're the beat. (2) What's still too fast gets shorter from the bottom, the tips stay.
pub fn fit(p: &[(f64, f64)], speed: f64, early: f64) -> Vec<(f64, f64)> {
    let mut a = p.to_vec();
    let n = a.len();
    let v = speed.max(1.0) / 1000.0;
    if n < 3 { return floor_speed(a, v); }
    // the corners of the line: where it changes between up, down and level
    let dir = |i: usize| { let d = p[i + 1].1 - p[i].1; if d > 0.0 { 1 } else if d < 0.0 { -1 } else { 0 } };
    let mut c = vec![0usize];
    for i in 1..n - 1 { if dir(i) != dir(i - 1) { c.push(i); } }
    c.push(n - 1);
    for w in 1..c.len() - 1 {
        let (l, m, r) = (c[w - 1], c[w], c[w + 1]);
        // a top, or an end of a level top
        if p[l].1 > p[m].1 || p[r].1 > p[m].1 { continue; }
        let (t0, t, t1) = (a[l].0, a[m].0, a[r].0);
        let (up, down) = ((p[m].1 - p[l].1) / v, (p[m].1 - p[r].1) / v);
        let all = t1 - t0;
        let want = if up + down <= all { t.clamp(t0 + up, t1 - down) } else { t0 + all * up / (up + down) };
        let to = want.clamp(t - early, t + early).clamp((t0 + 1.0).min(t), (t1 - 1.0).max(t));
        if to == t { continue; }
        // the points on the way up and down come along
        for i in l + 1..m { a[i].0 = t0 + (a[i].0 - t0) * (to - t0) / (t - t0).max(1.0); }
        for i in m + 1..r { a[i].0 = t1 - (t1 - a[i].0) * (t1 - to) / (t1 - t).max(1.0); }
        a[m].0 = to;
    }
    floor_speed(a, v)
}
/// The lowest line that isn't below `a` anywhere and never faster than `v` (units a ms): tips stay, bottoms come up
fn floor_speed(mut a: Vec<(f64, f64)>, v: f64) -> Vec<(f64, f64)> {
    for i in 1..a.len() { a[i].1 = a[i].1.max(a[i - 1].1 - v * (a[i].0 - a[i - 1].0).max(0.0)); }
    for i in (1..a.len()).rev() { a[i - 1].1 = a[i - 1].1.max(a[i].1 - v * (a[i].0 - a[i - 1].0).max(0.0)); }
    a
}
/// (1.192.1) Hero's strokes: every bottom is a hit and stays, in time and all the way down. What's too fast for these settings gets shorter from the top
pub fn fit_deep(p: &[(f64, f64)], speed: f64) -> Vec<(f64, f64)> {
    let mut a = p.to_vec(); let v = speed.max(1.0) / 1000.0;
    for i in 1..a.len() { a[i].1 = a[i].1.min(a[i - 1].1 + v * (a[i].0 - a[i - 1].0).max(0.0)); }
    for i in (1..a.len()).rev() { a[i - 1].1 = a[i - 1].1.min(a[i].1 + v * (a[i].0 - a[i - 1].0).max(0.0)); }
    a
}
/// For a script file: fitted to the normal range, in whole ms and points
pub fn written(p: &[(f64, f64)], early: f64) -> Vec<(f64, f64)> {
    let mut a: Vec<(f64, f64)> = fit(p, written_speed(), early).into_iter().map(|(t, x)| (t.round(), x.round().clamp(0.0, 100.0))).collect();
    a.dedup_by(|later, earlier| later.0 <= earlier.0);
    a
}
#[cfg(test)]
pub(crate) mod stroke_gate_tests {
    use super::*;
    use crate::engine::{note_script_move, script_move, Out, ScriptMove};
    use crate::toy::safe_stroke_ms;
    use std::time::{Duration, Instant};

    /// Plays a stroker's script the way the program does it (a look every 10 ms, the engine's own move rules, then the guard) on a
    /// made-up toy that does exactly what the guard lets through. Range 5 – 95. → where the toy is at every ms (0..100 of the script)
    pub fn play(s: &[(f64, f64)], limit: f64) -> Vec<f64> {
        let t0 = Instant::now();
        let at = |ms: f64| t0 + Duration::from_micros((ms * 1000.0) as u64);
        let real = |p: f64| GUARD_EDGE + (5.0 + 0.9 * p) / 100.0 * (1.0 - 2.0 * GUARD_EDGE);
        let back = |x: f64| ((x - GUARD_EDGE) / (1.0 - 2.0 * GUARD_EDGE) * 100.0 - 5.0) / 0.9;
        let end = s[s.len() - 1].0;
        let (mut gate, mut seg, mut out) = (Some(((real(s[0].1), real(s[0].1)), real(s[0].1), t0, 1u32)), usize::MAX, vec![]);
        let mut o = Out::default();
        o.stroke_pos = 5.0 + 0.9 * s[0].1;
        for ms in 0..end as usize {
            let t = ms as f64;
            if ms % 10 == 3 {
                let i = s.partition_point(|x| x.0 <= t).max(1) - 1;
                if i + 1 < s.len() && i != seg {
                    let target = 5.0 + 0.9 * s[i + 1].1;
                    match script_move(&o, at(t), target) {
                        ScriptMove::Wait => {}
                        ScriptMove::Stay => seg = i,
                        ScriptMove::Go => {
                            seg = i;
                            let dur = note_script_move(&mut o, at(t), target, (s[i + 1].0 - t).max(20.0), limit);
                            let pos = real(s[i + 1].1);
                            let (d, from) = safe_stroke_ms(gate, at(t), pos, dur as u32, limit);
                            gate = Some((from, pos, at(t), d));
                        }
                    }
                }
            }
            let ((a, _), to, t1, d) = gate.unwrap();
            let f = (at(t).duration_since(t1).as_secs_f64() * 1000.0 / d as f64).min(1.0);
            out.push(back(a + (to - a) * f));
        }
        out
    }
    /// For every stroke down that should end at `t` ms: (how late the toy is at its lowest there, how low it got)
    pub fn landings(trace: &[f64], beats: &[f64], per: f64) -> Vec<(f64, f64)> {
        beats.iter().map(|&b| {
            let (a, e) = ((b - per * 0.5).max(0.0) as usize, ((b + per * 0.5) as usize).min(trace.len()));
            let low = trace[a..e].iter().copied().fold(f64::MAX, f64::min);
            let k = (a..e).find(|&k| trace[k] <= low + 0.5).unwrap_or(a);
            (k as f64 - b, low)
        }).collect()
    }
    /// Classic's own stroke: the top `fall` before the beat, the bottom on the beat
    fn classic(bpm: f64, n: usize) -> (Vec<(f64, f64)>, Vec<f64>, f64) {
        let per = 60_000.0 / bpm;
        let fall = (per * 0.3).min(180.0);
        let beats: Vec<f64> = (1..=n).map(|k| 400.0 + k as f64 * per).collect();
        let mut p = vec![(0.0, 95.0)];
        for &b in &beats { p.push(((b - fall).round(), 95.0)); p.push((b.round(), 10.0)); }
        p.push((beats[n - 1] + per, 95.0));
        (p, beats, per)
    }

    /// the fastest moves of a line, in units a second
    fn top(p: &[(f64, f64)]) -> f64 { p.windows(2).map(|w| (w[1].1 - w[0].1).abs() / (w[1].0 - w[0].0).max(1.0) * 1000.0).fold(0.0, f64::max) }

    /// before 1.75.0 the toy crept to the bottom over the whole hold (half a second late and more)
    #[test]
    fn a_stroke_before_a_hold_gets_there() {
        let p = [(0.0, 95.0), (1000.0, 95.0), (1150.0, 10.0), (2500.0, 10.0)];
        let l = landings(&play(&p, 0.8), &[1150.0], 2600.0);
        assert!(l[0].0 < 100.0 && l[0].1 < 11.0, "as written: {l:?}");
        let l = landings(&play(&fit(&p, script_speed(0.8, 0.9), f64::INFINITY), 0.8), &[1150.0], 2600.0);
        assert!(l[0].0.abs() <= 45.0 && l[0].1 < 11.0, "fitted: {l:?}");
    }
    #[test]
    fn classics_strokes_go_down_on_the_beat() {
        for (bpm, deepest) in [(80.0, 11.0), (100.0, 11.0), (120.0, 13.0), (128.0, 18.0), (140.0, 25.0), (170.0, 37.0)] {
            let (p, beats, per) = classic(bpm, 24);
            let q = written(&p, f64::INFINITY);
            assert!(top(&q) <= written_speed() + 8.0, "{bpm}: {}", top(&q));
            let l = landings(&play(&q, 0.8), &beats, per);
            let late = l.iter().map(|x| x.0.abs()).fold(0.0, f64::max);
            let low = l[..23].iter().map(|x| x.1).fold(f64::MIN, f64::max);
            println!("{bpm} BPM: off the beat by {late:.0} ms at most · down to {low:.0} at least");
            assert!(late <= 45.0 && low <= deepest, "{bpm} BPM: {l:?}");
        }
    }
    #[test]
    fn fitting_keeps_the_tips_and_the_bottoms_time() {
        // a script that fits stays exactly as it is
        let slow: Vec<(f64, f64)> = (0..20).map(|k| (k as f64 * 400.0, if k % 2 == 0 { 100.0 } else { 0.0 })).collect();
        assert_eq!(fit(&slow, written_speed(), 66.0), slow);
        // every 100 ms up and down: tips at 100, bottoms on their moments, shorter
        let fast: Vec<(f64, f64)> = (0..41).map(|k| (k as f64 * 100.0, if k % 2 == 0 { 100.0 } else { 0.0 })).collect();
        let f = fit(&fast, 300.0, 66.0);
        assert!(f.iter().zip(&fast).all(|(a, b)| (a.0 - b.0).abs() < 1e-6 && (b.1 < 50.0 || a.1 == 100.0) && a.1 >= b.1), "{f:?}");
        assert!(top(&f) < 300.1);
        // a top of the picture moves at most 2 frames, the points on the way come along, in order
        let p = [(0.0, 0.0), (300.0, 50.0), (700.0, 100.0), (800.0, 50.0), (860.0, 0.0), (2000.0, 0.0)];
        let f = fit(&p, 300.0, EARLY_MS);
        assert_eq!((f[2].0, f[2].1), (634.0, 100.0));
        assert!(f.windows(2).all(|w| w[1].0 > w[0].0) && top(&f) < 300.1 && f[4].0 == 860.0, "{f:?}");
        // a low speed limit and a whole range: slower
        assert!(script_speed(0.2, 1.0) < script_speed(0.8, 0.5) && script_speed(1.0, 1.0) == script_speed(0.6, 1.0));
        assert!(fit(&[], 300.0, 66.0).is_empty() && fit(&[(0.0, 5.0)], 300.0, 66.0).len() == 1);
    }
    /// Every turn and every arrival of a script on the made-up toy: (written ms, how late, how far short, goes down, a hold follows)
    pub fn arrivals(s: &[(f64, f64)], trace: &[f64]) -> Vec<(f64, f64, f64, bool, bool)> {
        let mut out = vec![];
        for i in 1..s.len().saturating_sub(1) {
            let (d0, d1) = (s[i].1 - s[i - 1].1, s[i + 1].1 - s[i].1);
            if d0.abs() < 10.0 || d0 * d1 > 0.0 { continue; }
            let down = d0 < 0.0;
            // from halfway into this move to halfway into the next one
            let (a, e) = (((s[i - 1].0 + s[i].0) / 2.0) as usize, (((s[i].0 + s[i + 1].0) / 2.0) as usize).min(trace.len()));
            if e <= a + 2 { continue; }
            let v = |k: usize| if down { trace[k] } else { -trace[k] };
            let best = (a..e).map(v).fold(f64::MAX, f64::min);
            let k = (a..e).find(|&k| v(k) <= best + 0.5).unwrap();
            let short = if down { trace[k] - s[i].1 } else { s[i].1 - trace[k] };
            out.push((s[i].0, k as f64 - s[i].0, short.max(0.0), down, d1 == 0.0));
        }
        out
    }
    pub fn tell(name: &str, all: &[(f64, f64, f64, bool, bool)]) {
        for (what, down) in [("bottoms", true), ("tips   ", false)] {
            let v: Vec<_> = all.iter().filter(|x| x.3 == down).collect();
            if v.is_empty() { continue; }
            let n = v.len() as f64;
            let share = |f: &dyn Fn(&&(f64, f64, f64, bool, bool)) -> bool| v.iter().filter(|x| f(x)).count() as f64 / n * 100.0;
            println!("{name} {what} {:6}: late over 33 ms {:4.1} %, over 66 ms {:4.1} % (a hold follows: {:4.1} %) | short by over 10: {:4.1} %, over 25: {:4.1} %, {:.0} on average",
                v.len(), share(&|x| x.1 > 33.0), share(&|x| x.1 > 66.0), share(&|x| x.1 > 66.0 && x.4), share(&|x| x.2 > 10.0), share(&|x| x.2 > 25.0), v.iter().map(|x| x.2).sum::<f64>() / n);
        }
    }
    /// STEAMY_SCRIPTS = a folder of scripts: how they land inside the guard (numbers only)
    #[test]
    #[ignore]
    fn measure_a_folder() {
        let Ok(dir) = std::env::var("STEAMY_SCRIPTS") else { return };
        let (mut all, mut fitted, mut own) = (vec![], vec![], vec![]); let mut n = 0;
        let mut todo = vec![std::path::PathBuf::from(dir)];
        while let Some(d) = todo.pop() {
            for f in std::fs::read_dir(d).unwrap().flatten().map(|f| f.path()) {
                if f.is_dir() { todo.push(f); continue; }
                let name = f.file_name().unwrap().to_string_lossy().to_lowercase();
                if !name.ends_with(".funscript") || name.contains("vib") { continue; }
                let Ok(j) = serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(&f).unwrap_or_default()) else { continue };
                if crate::cmd::gen_tab::handmade_vib(&j.to_string(), None) { continue; }
                let a = crate::engine::stroker_points_with(&crate::engine::stroke_actions(&j), 6.0);
                if a.len() < 20 { continue; }
                n += 1; all.extend(arrivals(&a, &play(&a, 0.8)));
                // the same arrivals, asked of the fitted script's own turns …
                let f = fit(&a, script_speed(0.8, NORMAL_SPAN), EARLY_MS);
                let tr = play(&f, 0.8);
                own.extend(arrivals(&f, &tr));
                // … and against the turns as they were written
                fitted.extend(arrivals(&a, &tr));
            }
        }
        println!("{n} scripts"); tell("as they are", &all); tell("fitted", &fitted); tell("fitted, its own turns", &own);
    }
}
