//! steamygen Pro (the optional local AI): PMVs with the picture. The music keeps the timing (steamybeat's own beat, drops,
//! phrases) – the picture decides how it feels: every clip (from cut to cut) gets a strength from what the AI saw in it,
//! a reveal turns the next strong beat into a full hit, a blowjob / handjob clip strokes short at the top, and a new
//! scene at a cut gets a small accent. Unlike steamygrind nothing goes quiet: a PMV's music always carries it.

use crate::autoscript::AutoParams;

use crate::taste::{weight, PARTS};

fn tokens(seen: &[String], s: usize) -> Vec<&str> { seen.get(s).map(|x| x.split('+').filter(|q| !q.is_empty()).collect()).unwrap_or_default() }

/// how strong a second may be: nothing uncovered 0.6 · lingerie 0.75 · topless / nude (JoyCaption) 0.9 · a part
/// 0.8 + 0.2 × its weight (breasts 0.93 … vagina 1.0) · a sex act with someone who doesn't turn you on 0.9 (1.16.0, taste.rs)
fn level_of(t: &[&str]) -> f64 {
    let w = t.iter().map(|q| weight(q)).fold(0.0, f64::max);
    let act = t.contains(&crate::taste::ACT);
    if w > 0.0 { return (0.8 + 0.2 * w).max(if act { 0.9 } else { 0.0 }); }
    if act { return 0.9; }
    if t.iter().any(|q| *q == "~nude" || *q == "~topless") { return 0.9; }
    if t.contains(&"~lingerie") { return 0.75; }
    0.6
}

/// the bodies' turns (p.thrust, 20 a second, + = in) → (ms, value): the farthest point between two zero crossings,
/// where the back-and-forth is clearly bigger than its noise (the typical swing is the reference – see grind.rs)
pub fn body_turns(th: &[f64]) -> Vec<(f64, f64)> {
    let n = th.len();
    if n < 40 { return vec![]; }
    let s: Vec<f64> = (0..n).map(|i| { let (a, b) = (i.saturating_sub(1), (i + 2).min(n)); th[a..b].iter().sum::<f64>() / (b - a) as f64 }).collect();
    let mut pre = vec![0.0; n + 1];
    for i in 0..n { pre[i + 1] = pre[i] + s[i] * s[i]; }
    let amp: Vec<f64> = (0..n).map(|i| { let (a, b) = (i.saturating_sub(20), (i + 20).min(n)); ((pre[b] - pre[a]) / (b - a) as f64).sqrt() * 1.414 }).collect();
    let mut v: Vec<f64> = amp.iter().copied().filter(|&a| a > 0.004).collect();
    if v.is_empty() { return vec![]; }
    v.sort_by(|a, b| a.total_cmp(b));
    let amp_min = (0.3 * v[v.len() / 2]).max(0.012);
    let (mut out, mut start) = (vec![], 0usize);
    for i in 1..=n {
        if i < n && (s[i] >= 0.0) == (s[i - 1] >= 0.0) { continue; }
        let (a, b) = (start, i);
        start = i;
        if b - a < 2 || b - a > 30 { continue; }   // a half swing of 0.1 … 1.5 s
        let k = (a..b).max_by(|&x, &y| s[x].abs().total_cmp(&s[y].abs())).unwrap_or(a);
        if amp[k] >= amp_min && s[k].abs() >= 0.35 * amp[k] { out.push((k as f64 * 50.0, s[k])); }
    }
    out
}

/// Shape a steamybeat script with what the AI saw. Returns a short note, or None when there's no picture data.
pub fn shape(pts: &mut Vec<(f64, f64)>, p: &AutoParams) -> Option<String> {
    let secs = p.ai_seen.len();
    if secs < 3 || p.engine == "grind" || p.engine == "gen" { return None; }
    // (1.16.0) only what turns you on makes it stronger
    let eyes = crate::taste::View::of(p);
    let seen: Vec<String> = p.ai_seen.iter().enumerate().map(|(i, s)| eyes.see(s, i as f64 * 1000.0, i as f64 * 1000.0 + 1000.0).into_owned()).collect();
    let ai_clips: Vec<(f64, f64, String)> = p.ai_clips.iter().map(|c| (c.0, c.1, eyes.see(&c.2, c.0, c.1).into_owned())).collect();
    let stroke = p.toy == "stroke";
    let dur_ms = secs as f64 * 1000.0;
    // the clips: from cut to cut (no cuts found: 4 s pieces)
    let mut bounds: Vec<f64> = vec![0.0];
    if !p.cuts.is_empty() { bounds.extend(p.cuts.iter().copied().filter(|&c| c > 0.0 && c < dur_ms)); }
    else { let mut t = 4000.0; while t < dur_ms { bounds.push(t); t += 4000.0; } }
    bounds.push(dur_ms + 1.0);
    bounds.sort_by(|a, b| a.total_cmp(b)); bounds.dedup_by(|a, b| (*a - *b).abs() < 200.0);
    let secs_in = |a: f64, b: f64| ((a / 1000.0).floor() as usize)..(((b / 1000.0).ceil() as usize).min(secs).max((a / 1000.0).floor() as usize + 1));
    let act_of = |s: usize| tokens(&seen, s).iter().find_map(|q| q.strip_prefix('#')).unwrap_or("").to_string();
    // per clip: its level (the most shown second in it), its scene
    struct Clip { a: f64, b: f64, lv: f64, act: String, /// it couldn't tell what's in there
        blind: bool }
    let mut clips: Vec<Clip> = bounds.windows(2).map(|w| {
        // what the AI saw in exactly this clip (its parts, its own JoyCaption look) – per second a dressed clip next to
        // a nude one in the same second took the nude strength
        // (every AI clip that overlaps it by 0.1 s+ – the same cuts line up exactly; without cuts the pieces are 4 s and
        // the AI's clip is the whole shot)
        let own: Vec<&str> = ai_clips.iter().filter(|(a, b, _)| b.min(w[1]) - a.max(w[0]) >= 100.0)
            .flat_map(|(_, _, t)| t.split('+').filter(|q| !q.is_empty())).collect();
        if !ai_clips.is_empty() {
            let act = own.iter().find_map(|q| q.strip_prefix('#')).unwrap_or("").to_string();
            return Clip { a: w[0], b: w[1], lv: level_of(&own).max(0.6), act, blind: own.is_empty() };
        }
        let r = secs_in(w[0], w[1]);
        let lv = r.clone().map(|s| level_of(&tokens(&seen, s))).fold(0.0, f64::max).max(0.6);
        let mut acts: Vec<String> = r.map(act_of).filter(|a| !a.is_empty()).collect();
        acts.sort(); acts.dedup();
        Clip { a: w[0], b: w[1], lv, act: acts.into_iter().next().unwrap_or_default(), blind: false }
    }).collect();
    // (1.15.1) short clips it couldn't tell anything about (up to three in a row), between two it could: as strong as the weaker of
    // them, or a hit in the middle of a drop was suddenly a weak one
    let unsure = |c: &Clip| c.blind && c.b - c.a <= 1200.0;
    let mut i = 1;
    while i < clips.len() {
        let e = (i..clips.len()).find(|&k| !unsure(&clips[k])).unwrap_or(clips.len());
        if e > i && e - i <= 3 && e < clips.len() && !clips[e].blind && !clips[i - 1].blind {
            let lv = clips[i - 1].lv.min(clips[e].lv);
            for c in clips[i..e].iter_mut() { c.lv = c.lv.max(lv); }
        }
        i = e.max(i) + 1;
    }
    let clip_at = |t: f64| clips.iter().find(|c| t >= c.a && t < c.b);
    // the reveals: a part shown for the first time (or after 8 s), the more explicit one wins within 3 s
    let shown = |s: usize, pt: &str| tokens(&seen, s).contains(&pt);
    let mut reveals: Vec<(usize, &str)> = vec![];   // (second, part) – the exact moment comes from ai_onset
    for s in 0..if p.ai_reveals.as_ref().is_some_and(|r| r.is_empty()) { 0 } else { secs } {   // (1.10.0: else `reveal::shape` does it)
        let best = PARTS.iter().filter(|x| x.1 >= 0.65 && shown(s, x.0) && !(s.saturating_sub(8)..s).any(|k| shown(k, x.0))).max_by(|a, b| a.1.total_cmp(&b.1));
        let Some(&(pt, w)) = best else { continue };
        if crate::autoscript::at_a_cut(p, s as f64 * 1000.0 + crate::autoscript::onset_ms(p, s, pt)) { continue; }   // a cut, not a reveal
        match reveals.last_mut() {
            Some(last) if s < last.0 + 3 => { if w > weight(last.1) { last.1 = pt; } }
            _ => reveals.push((s, pt)),
        }
    }
    // 1. strength per clip (a vibrator's hits, a stroker's reach)
    for x in pts.iter_mut() {
        let Some(c) = clip_at(x.0) else { continue };
        if stroke {
            // a blowjob / handjob clip: short strokes at the top; else the reach follows the clip's level
            if c.act == "oral" || c.act == "hand" { x.1 = 100.0 - (100.0 - x.1) * 0.45; }
            else { x.1 = 50.0 + (x.1 - 50.0) * c.lv; }
        } else { x.1 *= c.lv; }
    }
    let peak_ok = |i: usize, v: &[(f64, f64)]| if stroke { (i == 0 || v[i].1 <= v[i - 1].1) && (i + 1 >= v.len() || v[i].1 <= v[i + 1].1) } else { (i == 0 || v[i].1 >= v[i - 1].1) && (i + 1 >= v.len() || v[i].1 >= v[i + 1].1) };
    // 1b. (switch "Follow the bodies in action clips") a clip where the bodies clearly move back and forth – sex, a
    // blowjob, riding – follows them: a pulse / a stroke on each thrust, snapped onto the beat when one is within 0.1 s
    // (PMV clips are cut to the music, the bodies in them rarely move to it)
    let mut followed = 0;
    if p.act_follow && p.thrust.len() >= 40 {
        let turns = body_turns(&p.thrust);
        for c in &clips {
            let (a, b) = (c.a + 150.0, c.b - 150.0);   // not right at the cut (the tracked hips jump there)
            if b - a < 800.0 || !matches!(c.act.as_str(), "sex" | "oral" | "hand" | "solo" | "") { continue; }
            let here: Vec<(f64, f64)> = turns.iter().copied().filter(|t| t.0 >= a && t.0 < b).collect();
            let ins = here.iter().filter(|t| t.1 > 0.0).count();
            let rate = ins as f64 / ((b - a) / 1000.0);
            if ins < 2 || !(0.7..=4.0).contains(&rate) { continue; }
            let beats: Vec<f64> = (0..pts.len()).filter(|&i| pts[i].0 >= c.a && pts[i].0 < c.b && peak_ok(i, pts)).map(|i| pts[i].0).collect();
            let snap = |t: f64| beats.iter().copied().filter(|&x| (x - t).abs() <= 100.0).min_by(|x, y| (x - t).abs().total_cmp(&(y - t).abs())).unwrap_or(t);
            pts.retain(|x| x.0 < c.a || x.0 >= c.b);
            if stroke {
                let top = |pos: f64| if c.act == "oral" || c.act == "hand" { 100.0 - (100.0 - pos) * 0.45 } else { pos };
                for t in &here { pts.push((snap(t.0), top(if t.1 > 0.0 { 50.0 - 50.0 * c.lv } else { 50.0 + 50.0 * c.lv }))); }
            } else {
                let (h, low) = (100.0 * c.lv, 15.0 * c.lv);
                pts.push((c.a, low));
                for t in here.iter().filter(|t| t.1 > 0.0) {
                    let tt = snap(t.0);
                    pts.extend([(tt - 30.0, low), (tt, h), (tt + 150.0, h), (tt + 190.0, low)]);
                }
                pts.push((c.b - 1.0, low));
            }
            followed += 1;
        }
        if followed > 0 {
            pts.sort_by(|x, y| x.0.total_cmp(&y.0));
            pts.dedup_by(|x, y| (x.0 - y.0).abs() < 15.0);
        }
    }
    // 2. a reveal: the next strong beat (within 1.5 s) becomes a full hit (a stroker: all the way in)
    let mut hit = 0;
    for &(s, pt) in &reveals {
        let t0 = s as f64 * 1000.0 + crate::autoscript::onset_ms(p, s, pt) - 200.0;
        // the first beat that's (nearly) as strong as the strongest one there – not a weak off-beat, not a later one
        let cand: Vec<usize> = (0..pts.len()).filter(|&i| pts[i].0 >= t0 && pts[i].0 <= t0 + 1700.0 && peak_ok(i, pts)).collect();
        let strength = |i: usize| if stroke { 100.0 - pts[i].1 } else { pts[i].1 };
        let top = cand.iter().map(|&i| strength(i)).fold(0.0, f64::max);
        let idx = cand.into_iter().find(|&i| strength(i) >= top * 0.9 && top > 0.0);
        if let Some(i) = idx { pts[i].1 = if stroke { 0.0 } else { 100.0 }; hit += 1; }
    }
    // 3. a new scene at a cut: its first beat a little stronger
    let mut accents = 0;
    for w in clips.windows(2) {
        if w[1].act.is_empty() || w[0].act == w[1].act { continue; }
        if let Some(i) = (0..pts.len()).find(|&i| pts[i].0 >= w[1].a && pts[i].0 < w[1].a + 1500.0 && peak_ok(i, pts)) {
            pts[i].1 = if stroke { (pts[i].1 - 15.0).max(0.0) } else { (pts[i].1 * 1.15).min(100.0) }; accents += 1;
        }
    }
    let calm = clips.iter().filter(|c| c.lv < 0.7).count();
    Some(format!("picture: {} clips{}{}{}{}", clips.len(),
        if followed > 0 { format!(" · {followed} action clip{} follow the bodies", if followed == 1 { "" } else { "s" }) } else { String::new() },
        if hit > 0 { format!(" · {hit} reveal{} on the beat", if hit == 1 { "" } else { "s" }) } else { String::new() },
        if calm > 0 { format!(" · {calm} calmer (nothing uncovered)") } else { String::new() },
        if accents > 0 { format!(" · {accents} scene change{}", if accents == 1 { "" } else { "s" }) } else { String::new() }))
}

#[cfg(test)]
mod tests {
    use super::*;
    /// dev check: STEAMY_SOUND=<video> STEAMY_SCRIPT=<its steamyscript> STEAMY_OVERRIDE=<json> cargo test --lib beat_real -- --ignored --nocapture
    #[test]
    fn action_clips_follow_the_bodies() {
        // a beat every 500 ms (peak 100 · low 10) for 10 s; a dance clip 0–5 s, a sex clip 5–10 s where the bodies
        // thrust 1.5 times a second (+ = in)
        let base: Vec<(f64, f64)> = (0..40).map(|k| (k as f64 * 250.0, if k % 2 == 0 { 100.0 } else { 10.0 })).collect();
        let thrust: Vec<f64> = (0..200).map(|k| { let s = k as f64 / 20.0; if s >= 5.0 { 0.1 * (2.0 * std::f64::consts::PI * 1.5 * s).sin() } else { 0.0 } }).collect();
        let ai_seen: Vec<String> = (0..10).map(|_| "breasts".to_string()).collect();
        let ai_clips = vec![(0.0, 5000.0, "breasts+#dance".to_string()), (5000.0, 10000.0, "breasts+#sex".to_string())];
        let mk = |on: bool| AutoParams { ai_seen: ai_seen.clone(), ai_clips: ai_clips.clone(), cuts: vec![5000.0], thrust: thrust.clone(), act_follow: on, ..Default::default() };
        let mut off = base.clone(); shape(&mut off, &mk(false)).unwrap();
        let mut on = base.clone(); let note = shape(&mut on, &mk(true)).unwrap();
        assert!(note.contains("1 action clip follow"), "{note}");
        // the dance clip keeps the beat
        let first = |v: &[(f64, f64)]| v.iter().filter(|x| x.0 < 5000.0).copied().collect::<Vec<_>>();
        assert_eq!(first(&on), first(&off), "the dance clip is untouched");
        // the sex clip: a peak near every thrust in (sin top at (k + 0.25) / 1.5 s), snapped to a beat when within 0.1 s
        let peaks: Vec<f64> = on.iter().filter(|x| x.0 >= 5150.0 && x.0 < 9850.0 && x.1 > 50.0).map(|x| x.0).collect();
        let mut hit = 0;
        for k in 8..15 {
            let t = (k as f64 + 0.25) / 1.5 * 1000.0;
            if t < 5200.0 || t > 9800.0 { continue; }
            if peaks.iter().any(|&p| (p - t).abs() <= 120.0) { hit += 1; }
        }
        assert!(hit >= 6, "pulses on the thrusts: {hit} – {peaks:?}");
    }
    #[test]
    fn a_short_clip_it_couldnt_tell_keeps_the_rhythm() {
        let run = |mid: &str, len: f64| {
            let mut pts: Vec<(f64, f64)> = (0..40).map(|k| (k as f64 * 125.0, 100.0)).collect();
            let c = vec![(0.0, 2000.0, "penis+~nude".to_string()), (2000.0, 2000.0 + len, mid.to_string()), (2000.0 + len, 5000.0, "penis+~nude".to_string())];
            let p = AutoParams { ai_seen: vec!["penis+~nude".into(); 5], ai_clips: c, cuts: vec![2000.0, 2000.0 + len], ..Default::default() };
            shape(&mut pts, &p).unwrap(); (pts[8].1, pts[17].1)
        };
        let (a, b) = run("", 500.0); assert_eq!(a, b);
        let (a, b) = run("~lingerie", 500.0); assert!(b < a, "dressed is dressed: {a} {b}");
        let (a, b) = run("", 2000.0); assert!(b < a, "a long one: {a} {b}");
        // two in a row
        let mut pts: Vec<(f64, f64)> = (0..40).map(|k| (k as f64 * 125.0, 100.0)).collect();
        let c = vec![(0.0, 2000.0, "penis+~nude".to_string()), (2000.0, 2500.0, String::new()), (2500.0, 3000.0, String::new()), (3000.0, 5000.0, "penis+~nude".to_string())];
        shape(&mut pts, &AutoParams { ai_seen: vec!["penis+~nude".into(); 5], ai_clips: c, cuts: vec![2000.0, 2500.0, 3000.0], ..Default::default() }).unwrap();
        assert!(pts[17].1 == pts[8].1 && pts[22].1 == pts[8].1);
    }
    #[test]
    fn two_clips_in_one_second_keep_their_own_strength() {
        // a PMV: a dressed clip 0–0.5 s, a nude one 0.5–1 s, dressed again after – per clip, not per second
        let mut pts: Vec<(f64, f64)> = (0..40).map(|k| (k as f64 * 125.0, if k % 2 == 0 { 100.0 } else { 20.0 })).collect();
        let ai_seen: Vec<String> = (0..5).map(|s| if s == 0 { "breasts+~nude".into() } else { String::new() }).collect();
        let ai_clips = vec![(0.0, 500.0, "~lingerie".to_string()), (500.0, 1000.0, "breasts+~nude".to_string()), (1000.0, 5000.0, String::new())];
        let p = AutoParams { ai_seen, ai_clips, cuts: vec![500.0, 1000.0], ..Default::default() };
        shape(&mut pts, &p).expect("shaped");
        let at = |t: f64| pts.iter().find(|x| x.0 == t).unwrap().1;
        assert!((at(250.0) - 75.0).abs() < 0.1, "the dressed clip plays at lingerie strength: {}", at(250.0));
        assert!(at(750.0) > 90.0, "the nude clip plays strong: {}", at(750.0));
        assert!((at(2000.0) - 60.0).abs() < 0.1, "nothing shown: {}", at(2000.0));
    }
    #[test]
    #[ignore]
    fn beat_real() {
        let (Ok(v), Ok(sp)) = (std::env::var("STEAMY_SOUND"), std::env::var("STEAMY_SCRIPT")) else { return };
        let j: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(sp).unwrap()).unwrap();
        let mut cur = j["metadata"]["steamytoy_auto"].clone();
        let env = crate::decode::envelope(&v, |_| {}).unwrap();
        let base: AutoParams = serde_json::from_value(cur.clone()).unwrap();
        let (a, note_a, _) = crate::autoscript::generate_with_note(&env, &base);
        if let Ok(o) = std::env::var("STEAMY_OVERRIDE") {
            let ov: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(o).unwrap()).unwrap();
            for (k, x) in ov.as_object().unwrap() { cur[k] = x.clone(); }
        }
        let p: AutoParams = serde_json::from_value(cur).unwrap();
        let (b, note_b, map_b) = crate::autoscript::generate_with_note(&env, &p);
        if let Some(m) = &map_b { if !m.leads.is_empty() { println!("LEADS {}", m.leads.iter().map(|l| format!("{:.1}-{:.1}:{}", l.0 / 1000.0, l.1 / 1000.0, l.2)).collect::<Vec<_>>().join(" ")); } }
        let per = |pts: &[(f64, f64)]| { let n = (pts.last().unwrap().0 / 1000.0) as usize + 1; let mut v = vec![0.0f64; n]; for x in pts { let s = (x.0 / 1000.0) as usize; if s < n { v[s] = v[s].max(x.1); } } v.iter().map(|x| format!("{x:.0}")).collect::<Vec<_>>().join(" ") };
        // (dev: STEAMY_DUMP=from-to in ms prints the "with" points there)
        if let Some((f, t)) = std::env::var("STEAMY_DUMP").ok().and_then(|x| { let (a, b) = x.split_once('-')?; Some((a.parse::<f64>().ok()?, b.parse::<f64>().ok()?)) }) {
            println!("DUMP {:?}", b.iter().filter(|x| x.0 >= f && x.0 < t).map(|x| (x.0 as i64, x.1 as i64)).collect::<Vec<_>>());
        }
        println!("without: {note_a}
  {}
with:    {note_b}
  {}", per(&a), per(&b));
    }
    #[test]
    fn dressed_clips_play_softer_and_a_reveal_hits() {
        // a hit every 500 ms at 80; a cut at 3 s; dressed before, breasts uncovered within the clip at 5 s
        let mut pts: Vec<(f64, f64)> = (0..16).flat_map(|k| { let t = k as f64 * 500.0; [(t, 80.0), (t + 200.0, 0.0)] }).collect();
        let ai_seen: Vec<String> = (0..8).map(|s| if s >= 5 { "breasts".into() } else { String::new() }).collect();
        let p = AutoParams { ai_seen: ai_seen.clone(), cuts: vec![3000.0], ..Default::default() };
        let note = shape(&mut pts, &p).expect("shaped");
        let before = pts.iter().filter(|x| x.0 < 2800.0).map(|x| x.1).fold(0.0, f64::max);
        let reveal = pts.iter().filter(|x| x.0 >= 4800.0 && x.0 < 6500.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(before <= 49.0, "dressed: softer: {before}");
        assert_eq!(reveal, 100.0, "the reveal hits: {note}");
        // a cut straight to her already uncovered (a PMV) isn't a reveal: no hit
        let mut pts2: Vec<(f64, f64)> = (0..16).flat_map(|k| { let t = k as f64 * 500.0; [(t, 80.0), (t + 200.0, 0.0)] }).collect();
        let p2 = AutoParams { ai_seen, cuts: vec![5000.0], ..Default::default() };
        let note2 = shape(&mut pts2, &p2).expect("shaped");
        assert!(!note2.contains("reveal"), "a cut, not a reveal: {note2}");
    }
}
