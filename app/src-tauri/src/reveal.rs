//! steamygen Pro, 1.10.0 – the reveals (user: "see what we can do with it and if it can help us get more accurate action into videos
//! with tit or vagina reveal, strip teases, jois?"). The window finds them in the AI's boxes (`revealsFrom` in gen-pro.js): the exact
//! frame something is uncovered, and since when it was there covered. Over the finished script, whoever leads there:
//! the tease (as long as it's covered, 4 s at most) starts low and rises · a short breath · the hit on the frame · then back.

use crate::autoscript::AutoParams;

/// the breath right before the hit (ms)
const BREATH: f64 = 250.0;
/// a tease shorter than this isn't one – only the breath and the hit
const TEASE_MIN: f64 = 900.0;

/// how long the hit stays (ms)
fn len_of(part: &str) -> f64 { match part { "vagina" | "penis" => 2500.0, "anus" => 2000.0, _ => 1500.0 } }

fn value_at(v: &[(f64, f64)], t: f64) -> f64 {
    let i = v.partition_point(|x| x.0 <= t);
    if i == 0 { return v.first().map(|x| x.1).unwrap_or(0.0); }
    if i >= v.len() { return v.last().map(|x| x.1).unwrap_or(0.0); }
    let (a, b) = (v[i - 1], v[i]);
    if b.0 <= a.0 { b.1 } else { a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0) }
}

/// Put them into the script; returns how many.
/// `music(t)`: a steady beat leads there – its rhythm stays (1.10.1: a tease over a PMV's first seconds had covered the beat,
/// user: "the beginning is always random").
pub fn shape(pts: &mut Vec<(f64, f64)>, p: &AutoParams, music: &dyn Fn(f64) -> bool) -> usize {
    // (1.16.0) only the ones of what turns you on
    let eyes = crate::taste::View::of(p);
    let rs: Vec<&(f64, String, f64, f64)> = p.ai_reveals.iter().flatten().filter(|r| eyes.reveal(&r.1, p.ai_seen.get((r.0.max(0.0) / 1000.0) as usize).map(|s| s.as_str()).unwrap_or(""))).collect();
    if rs.is_empty() { return 0; }
    if pts.len() < 2 { return 0; }
    let bottom = p.floor.clamp(0.0, 0.95) * 100.0;
    let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let scale = |v: f64| bottom + (top - bottom) * v.clamp(0.0, 100.0) / 100.0;
    let un = |v: f64| ((v - bottom) / (top - bottom) * 100.0).clamp(0.0, 100.0);
    let end = pts[pts.len() - 1].0;
    let mut n = 0;
    for (k, (at, part, from, how)) in rs.iter().enumerate() {
        let at = *at;
        if at < 100.0 || at > end - 100.0 { continue; }
        // it ends where the next one's tease or breath begins
        let stop = rs.get(k + 1).map(|x| if x.0 - x.2 >= TEASE_MIN { x.2 } else { x.0 - BREATH }).unwrap_or(end).max(at + 400.0);
        let how = how.clamp(0.3, 1.0);
        let till = (at + len_of(part) * how).min(stop).min(end);
        let stroker = p.toy == "stroke";
        // a stroker needs 0.35 s to get up there, and 0.3 s back into the script
        if music(at) {
            let begin = if at - from >= TEASE_MIN { from.max(0.0) } else { at };
            on_the_beat(pts, at, begin, till, how, stroker, &un, &scale);
            // a vibrator: one more hit on the frame itself, when the beat has none there
            if !stroker && !pts.iter().any(|x| x.0 >= at - 60.0 && x.0 <= at + 120.0 && un(x.1) >= 80.0 * how) {
                let (a, z) = (value_at(pts, at - 1.0), value_at(pts, at + 260.0));
                pts.retain(|x| x.0 < at - 1.0 || x.0 > at + 260.0);
                pts.extend([(at - 1.0, a), (at, scale(100.0 * how)), (at + 180.0, scale(100.0 * how)), (at + 260.0, z)]);
                pts.sort_by(|a, b| a.0.total_cmp(&b.0));
            }
            n += 1; continue;
        }
        let begin = if at - from >= TEASE_MIN { from.max(0.0) } else { (at - BREATH - if stroker { 350.0 } else { 0.0 }).max(0.0) };
        let back = if stroker { (till + 300.0).min(end) } else { till };
        let new = if stroker { stroke(pts, at, begin, till, how, &un) } else { vibe(pts, at, begin, till, how, &un) };
        let (before, after) = (value_at(pts, begin), value_at(pts, back));
        pts.retain(|x| x.0 < begin || x.0 > back);
        // (the script goes on from where it was on both sides)
        if stroker { pts.push((begin, before)); } else if begin > 1.0 { pts.push((begin - 1.0, before)); }
        pts.extend(new.into_iter().map(|(t, v)| (t, scale(v))));
        if back < end - 1.0 { pts.push((if stroker { back } else { back + 1.0 }, after)); }
        pts.sort_by(|a, b| a.0.total_cmp(&b.0));
        pts.dedup_by(|later, earlier| later.0 - earlier.0 < 0.5);
        n += 1;
    }
    for x in pts.iter_mut() { x.0 = x.0.round(); x.1 = x.1.round().clamp(0.0, 100.0); }
    pts.dedup_by(|later, earlier| later.0 <= earlier.0);
    n
}

/// the beat leads: every hit stays where it is – smaller and growing while it's covered, full from the frame it shows on
#[allow(clippy::too_many_arguments)]
fn on_the_beat(pts: &mut [(f64, f64)], at: f64, begin: f64, till: f64, how: f64, stroker: bool, un: &dyn Fn(f64) -> f64, scale: &dyn Fn(f64) -> f64) {
    let (mut lo, mut hi) = (100.0f64, 0.0f64);
    for x in pts.iter().filter(|x| x.0 >= at && x.0 <= till) { lo = lo.min(un(x.1)); hi = hi.max(un(x.1)); }
    for x in pts.iter_mut() {
        let v = un(x.1);
        if x.0 >= begin && x.0 < at {
            let k = 0.5 + 0.35 * (x.0 - begin) / (at - begin);
            x.1 = scale(if stroker { 100.0 - (100.0 - v) * k } else { v * k });
        } else if x.0 >= at && x.0 <= till && hi - lo > 15.0 {
            // up to the full range, twice as much at most (a stroker must not get too fast)
            let k = (100.0 / (hi - lo)).min(2.0); let half = (hi - lo) * k / 2.0;
            let full = if stroker { ((lo + hi) / 2.0).clamp(half, (100.0 - half).max(half)) + (v - (lo + hi) / 2.0) * k } else { v * (100.0 / hi).min(2.0) };
            x.1 = scale(v + (full - v) * how);
        }
    }
}

/// the script's own points between a and b, and one every `step` ms
fn times(pts: &[(f64, f64)], a: f64, b: f64, step: f64) -> Vec<f64> {
    let mut t: Vec<f64> = pts.iter().map(|x| x.0).filter(|&x| x > a && x < b).collect();
    let mut x = a; while x < b { t.push(x); x += step; }
    t.push(b);
    t.sort_by(f64::total_cmp); t.dedup_by(|y, x| *y - *x < 5.0);
    t
}

/// a vibrator: a hum that rises from 10 to 45 with the script's own hits in it (smaller), silence, full
fn vibe(pts: &[(f64, f64)], at: f64, begin: f64, till: f64, how: f64, un: &dyn Fn(f64) -> f64) -> Vec<(f64, f64)> {
    let (mut out, hush) = (vec![], at - BREATH);
    if hush - begin > 100.0 {
        for t in times(pts, begin, hush, 250.0) {
            let u = ((t - begin) / (hush - begin)).clamp(0.0, 1.0);
            out.push((t, (10.0 + 35.0 * u.powf(1.4)).max(un(value_at(pts, t)) * (0.4 + 0.35 * u))));
        }
    }
    out.push((hush + 10.0, 4.0)); out.push((at - 5.0, 4.0)); out.push((at, 100.0 * how));
    // 0.5 s full, then the script's own rhythm comes back in, over a level that falls from 85 to 45
    let full = (at + 500.0).min(till); out.push((full, 100.0 * how));
    // (1.13.0: where the script has a clear rhythm there, it goes on at full strength – the level hid it for 2 s)
    let own: Vec<(f64, f64)> = pts.iter().filter(|x| x.0 > full && x.0 < till).map(|x| (x.0, un(x.1))).collect();
    let (hi, lo) = own.iter().fold((0.0f64, 100.0f64), |m, x| (m.0.max(x.1), m.1.min(x.1)));
    let rises = own.iter().fold((0, false), |(n, up), x| if !up && x.1 > lo + 0.7 * (hi - lo) { (n + 1, true) } else if up && x.1 < lo + 0.3 * (hi - lo) { (n, false) } else { (n, up) }).0;
    let rhythm = hi - lo >= 30.0 && rises >= 2 && rises as f64 / (till - full).max(1.0) * 1000.0 >= 1.5;
    for t in times(pts, full + 10.0, till, 250.0) {
        let u = ((t - full) / (till - full).max(1.0)).clamp(0.0, 1.0);
        let v = un(value_at(pts, t));
        out.push((t, if rhythm { v + (v * (100.0 / hi).min(2.0) - v) * how } else { ((85.0 - 40.0 * u) * how).max(v) }));
    }
    out
}

/// a stroker: short strokes at the top that get deeper, a pause at the top, all the way in, then full strokes
fn stroke(pts: &[(f64, f64)], at: f64, begin: f64, till: f64, how: f64, un: &dyn Fn(f64) -> f64) -> Vec<(f64, f64)> {
    // its own turns there (a rhythm of 0.3 … 1.2 s a half stroke keeps its times)
    let turns = |a: f64, b: f64| -> Vec<f64> {
        let v: Vec<(f64, f64)> = pts.iter().copied().filter(|x| x.0 >= a && x.0 <= b).collect();
        let mut t: Vec<f64> = vec![]; let mut last = None::<f64>;
        for w in v.windows(3) {
            let up = w[1].1 - w[0].1; let dn = w[2].1 - w[1].1;
            if up * dn < 0.0 && last.is_none_or(|l| (un(w[1].1) - un(l)).abs() > 12.0) { t.push(w[1].0); last = Some(w[1].1); }
        }
        let ok = t.len() >= 3 && t.windows(2).all(|g| g[1] - g[0] >= 220.0 && g[1] - g[0] <= 1200.0);
        if ok { t } else { vec![] }
    };
    let steps = |a: f64, b: f64, half: f64| -> Vec<f64> {
        let own = turns(a, b);
        if own.len() >= 3 && own[0] - a < 1300.0 && b - own[own.len() - 1] < 1300.0 { return own; }
        let n = ((b - a) / half).round().max(1.0); (1..=n as usize).map(|i| a + (b - a) * i as f64 / n).collect()
    };
    let (mut out, hush) = (vec![], at - BREATH);
    if hush - begin > 1000.0 {
        out.push((begin + 350.0, 92.0));
        for (i, t) in steps(begin + 350.0, hush - 300.0, 550.0).into_iter().enumerate() {
            let u = ((t - begin) / (hush - begin)).clamp(0.0, 1.0);
            out.push((t, if i % 2 == 0 { 92.0 - (18.0 + 32.0 * u) } else { 92.0 }));
        }
    }
    out.push((hush, 95.0)); out.push((at - 20.0, 95.0)); out.push((at + 180.0, 50.0 * (1.0 - how)));
    let mut last = at + 180.0;
    for (i, t) in steps(last, till, 420.0).into_iter().enumerate() {
        if t - last < 200.0 { continue; }
        let u = ((t - at) / (till - at).max(1.0)).clamp(0.0, 1.0);
        out.push((t, if i % 2 == 0 { 100.0 - 12.0 * u } else { 50.0 * (1.0 - how) + 12.0 * u })); last = t;
    }
    out.dedup_by(|later, earlier| later.0 <= earlier.0);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn script(stroke: bool) -> Vec<(f64, f64)> { (0..40).map(|i| (i as f64 * 500.0, if i % 2 == 0 { if stroke { 70.0 } else { 60.0 } } else { if stroke { 30.0 } else { 0.0 } })).collect() }
    fn params(toy: &str, r: Vec<(f64, &str, f64)>) -> AutoParams { AutoParams { toy: toy.into(), depth: 1.0, floor: 0.0, ai_reveals: Some(r.into_iter().map(|x| (x.0, x.1.to_string(), x.2, 1.0)).collect()), ..Default::default() } }

    #[test]
    fn a_vibrator_rises_holds_its_breath_and_hits_on_the_frame() {
        let mut v = script(false);
        assert_eq!(shape(&mut v, &params("vibrate", vec![(8000.0, "breasts", 4000.0)]), &|_| false), 1);
        assert!(value_at(&v, 8000.0) >= 99.0 && value_at(&v, 8400.0) >= 99.0);
        assert!(value_at(&v, 7900.0) < 10.0, "the breath");
        let mean = |a: f64, b: f64| (0..20).map(|i| value_at(&v, a + (b - a) * i as f64 / 20.0)).sum::<f64>() / 20.0;
        assert!(mean(4000.0, 5000.0) + 8.0 < mean(6700.0, 7700.0), "it rises");
        assert!(mean(6700.0, 7700.0) < 60.0, "and stays under the hit");
        // the rest is as it was, in time order
        assert_eq!((value_at(&v, 3000.0), value_at(&v, 11000.0)), (60.0, 60.0));
        assert!(v.windows(2).all(|w| w[1].0 > w[0].0));
    }

    #[test]
    fn a_stroker_teases_at_the_top_and_goes_all_the_way_in() {
        let mut v = script(true);
        shape(&mut v, &params("stroke", vec![(8000.0, "vagina", 4000.0)]), &|_| false);
        assert!((4000..7700).step_by(50).all(|t| value_at(&v, t as f64) > 35.0), "the tease stays up");
        assert!(value_at(&v, 7950.0) > 90.0 && value_at(&v, 8180.0) < 3.0);
        // never faster than 100 in 0.18 s
        assert!(v.windows(2).all(|w| w[1].0 > w[0].0 && (w[1].1 - w[0].1).abs() / (w[1].0 - w[0].0) < 0.62), "{v:?}");
    }

    #[test]
    fn where_the_music_leads_the_beat_stays() {
        // (between two beats: a hit on the frame)
        let mut v = script(false); shape(&mut v, &params("vibrate", vec![(8500.0, "breasts", 8500.0)]), &|_| true);
        assert!(value_at(&v, 8500.0) >= 99.0 && value_at(&v, 8450.0) < 20.0 && v.windows(2).all(|w| w[1].0 > w[0].0));
        for toy in ["vibrate", "stroke"] {
            let was = script(toy == "stroke"); let mut v = was.clone();
            assert_eq!(shape(&mut v, &params(toy, vec![(8000.0, "breasts", 4000.0)]), &|_| true), 1);
            assert_eq!(v.iter().map(|x| x.0).collect::<Vec<_>>(), was.iter().map(|x| x.0).collect::<Vec<_>>(), "no hit moves");
            let amp = |a: f64, b: f64| { let w: Vec<f64> = v.iter().filter(|x| x.0 >= a && x.0 < b).map(|x| x.1).collect(); w.iter().cloned().fold(0.0, f64::max) - w.iter().cloned().fold(100.0, f64::min) };
            assert!(amp(4000.0, 5500.0) < amp(6500.0, 8000.0) && amp(6500.0, 8000.0) < amp(8000.0, 9500.0), "{toy}: it grows, then full");
            assert!(amp(8000.0, 9500.0) >= 78.0 && amp(2000.0, 4000.0) == amp(11000.0, 13000.0));
        }
    }

    #[test]
    fn without_a_tease_only_the_hit_and_nothing_at_the_edges() {
        let mut v = script(false);
        assert_eq!(shape(&mut v, &params("vibrate", vec![(20.0, "ass", 0.0), (8000.0, "ass", 8000.0), (9000.0, "vagina", 8900.0)]), &|_| false), 2);
        assert_eq!(value_at(&v, 7000.0), 60.0);
        assert!(value_at(&v, 8000.0) >= 99.0 && value_at(&v, 9000.0) >= 99.0 && value_at(&v, 8900.0) < 10.0);
        let mut w = script(false); assert_eq!(shape(&mut w, &params("vibrate", vec![]), &|_| false), 0); assert_eq!(w, script(false));
    }
}
