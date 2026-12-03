//! steamygen Pro (the optional local AI): steamygen – steamybeat and steamygrind in one tab. Every part of the video gets the
//! source that fits it: the bodies where they clearly move back and forth and something is shown (sex, a blowjob,
//! riding), the music everywhere else (dancing, teasing, fast PMV cuts, dressed parts). Where she moves to the song her
//! swings lock onto its beat ("both"). Without a steady beat it's the bodies all the way. One slider (gen_balance)
//! crossfades: 0.5 = each part from the source the AI picked, towards 0 the music fades in over the bodies' parts,
//! towards 1 the bodies over the music's (user: "This Slider does not transiton between body and beats at all … it is
//! always this or that"). (user: "I like 1" – auto per clip, the timeline shows who leads)

use crate::autoscript::{AutoParams, Envelope, SongMap};

const SHOWN: [&str; 7] = ["vagina", "penis", "anus", "ass", "breasts", "~nude", "~topless"];

/// value of a script at t (linear between its points)
fn value_at(v: &[(f64, f64)], t: f64) -> f64 {
    let i = v.partition_point(|x| x.0 <= t);
    if i == 0 { return v.first().map(|x| x.1).unwrap_or(0.0); }
    if i >= v.len() { return v.last().map(|x| x.1).unwrap_or(0.0); }
    let (a, b) = (v[i - 1], v[i]);
    if b.0 <= a.0 { b.1 } else { a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0) }
}

/// who leads each part: (from ms, to ms, "m" the music | "a" the bodies | "g" both – the bodies on the beat).
/// The bodies' parts begin where the thrusting begins – not at the next cut (user: "the automatic switch to body
/// movement is lagging behind … Maybe it can be done smarter?"): within each clip (cut to cut) the thrusts in are
/// grouped into runs (no gap over 1.33 s, i.e. at least 0.75 a second, at most 4 a second); a run of 2+ that lasts
/// 0.9 s+ with something shown is the bodies' – from 0.45 s before its first thrust (the first pulse starts there)
/// to 0.4 s after its last, inside its clip. The music has the rest; a music gap under 1.2 s between two of the
/// bodies' runs in one clip goes to the bodies (no flicker).
pub fn leads(p: &AutoParams, dur: f64, beat_ok: bool, locked: bool) -> Vec<(f64, f64, String)> {
    if !beat_ok { return vec![(0.0, dur, "a".into())]; }
    let mut b: Vec<f64> = vec![0.0];
    b.extend(p.cuts.iter().copied().filter(|&c| c > 0.0 && c < dur));
    b.push(dur);
    b.sort_by(|x, y| x.total_cmp(y));
    b.dedup_by(|x, y| (*x - *y).abs() < 200.0);
    let (min_len, max_gap, min_gap) = (900.0, 1333.0, 250.0);
    let turns = crate::picture::body_turns(&p.thrust);
    let shown = |s: usize| p.ai_seen.get(s).is_some_and(|x| x.split('+').any(|q| SHOWN.contains(&q) || matches!(q, "#sex" | "#oral" | "#hand" | "#ride" | "#doggy" | "#missionary" | "#solo")));   // (0.28.21: ride, doggy, missionary, solo – as in grind.rs)
    // a run counts only where something is shown: trimmed to the first … last shown second in it, and split where
    // nothing is shown for 2 s or more (dancing dressed, then undressed: the bodies only from when it shows)
    let shown_parts = |a: f64, e: f64| -> Vec<(f64, f64)> {
        let (s0, s1) = ((a / 1000.0) as usize, (e / 1000.0) as usize);
        let mut out: Vec<(f64, f64)> = vec![];
        for sec in s0..=s1 {
            if !(shown(sec) || (sec == 0 && shown(1))) { continue; }   // (1.0.5: second 0 has nothing before it)
            let (x, y) = ((sec as f64 * 1000.0).max(a), ((sec + 1) as f64 * 1000.0).min(e));
            match out.last_mut() { Some(l) if x - l.1 < 2000.0 => l.1 = y, _ => out.push((x, y)) }
        }
        out
    };
    let k_act = if locked { "g" } else { "a" };
    // the bodies' runs, clip by clip
    let mut act: Vec<(f64, f64)> = vec![];
    if p.thrust.len() >= 40 {
        for w in b.windows(2) {
            let (c0, c1) = (w[0], w[1]);
            // (not right at the cut – the tracked bodies jump there)
            let ins: Vec<f64> = turns.iter().filter(|t| t.1 > 0.0 && t.0 >= c0 + 150.0 && t.0 < c1 - 150.0).map(|t| t.0).collect();
            let mut runs: Vec<Vec<f64>> = vec![];
            for t in ins {
                match runs.last_mut() { Some(r) if t - r[r.len() - 1] <= max_gap => r.push(t), _ => runs.push(vec![t]) }
            }
            let mut mine: Vec<(f64, f64)> = vec![];
            for r in runs {
                if r.len() < 2 { continue; }
                let mean_gap = (r[r.len() - 1] - r[0]) / (r.len() - 1) as f64;
                if mean_gap < min_gap { continue; }   // faster than 4 a second: shaking, not thrusting
                let (mut a, e) = ((r[0] - 450.0).max(c0), (r[r.len() - 1] + 400.0).min(c1));
                if c0 == 0.0 && a <= 1200.0 { a = 0.0; }   // (1.0.5: thrusting from the start – the bodies from frame 1, no music lead-in)
                for (a, e) in shown_parts(a, e) {
                    if e - a < min_len { continue; }
                    match mine.last_mut() { Some(l) if a - l.1 < 1200.0 => l.1 = e, _ => mine.push((a, e)) }
                }
            }
            act.extend(mine);
        }
    }
    // the parts: the bodies' runs, the music between
    let mut out: Vec<(f64, f64, String)> = vec![];
    let mut t = 0.0;
    for (a, e) in act {
        if a > t + 1.0 { out.push((t, a, "m".into())); }
        match out.last_mut() { Some(l) if l.2 == k_act && (a - l.1).abs() < 1.0 => l.1 = e, _ => out.push((a, e, k_act.into())) }
        t = e;
    }
    if t < dur - 1.0 { out.push((t, dur, "m".into())); }
    if out.is_empty() { out.push((0.0, dur, "m".into())); }
    out
}

/// how much of a part the bodies play (0 … 1): the AI's pick (music 0, bodies 1) moved by the Balance slider –
/// 0.5 = as picked, 0 = all the music, 1 = all the bodies, smoothly in between
pub fn weight(k: &str, bal: f64) -> f64 {
    let base = if k == "m" { 0.0 } else { 1.0 };
    let b = bal.clamp(0.0, 1.0);
    if b < 0.5 { base * b / 0.5 } else { base + (1.0 - base) * (b - 0.5) / 0.5 }
}

/// Make a steamygen script: steamybeat's and steamygrind's, then per part the one that leads – crossfaded by Balance.
pub fn generate(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    let dur = env.len() as f64 * 10.0;
    // steamybeat's version (with the picture's strength per clip)
    // (1.10.0: the reveals go over the finished script – the two know there are none for them)
    let parts = AutoParams { ai_reveals: p.ai_reveals.as_ref().map(|_| vec![]), ..p.clone() };
    let mut bp = parts.clone(); bp.engine = String::new(); bp.act_follow = false;
    let (bpts, bnote, bmap) = crate::autoscript::generate_with_note(env, &bp);
    let beat_ok = crate::rhythm::beat_grid(env, &bp).is_some();   // a steady beat (the beat finder is sure)
    // steamygrind's version (the swings locked onto the beat where she moves to it)
    let mut gp = parts; gp.engine = "grind".into();
    let Some((gpts, ginfo)) = crate::grind::generate(env, &gp).filter(|g| g.0.len() >= 2) else { return (bpts, bnote, bmap) };
    let picked = leads(p, dur, beat_ok, p.beat_lock && ginfo.locked > 0);
    let bal = p.gen_balance.clamp(0.0, 1.0);
    let lead: Vec<(f64, f64, String, f64)> = picked.into_iter().map(|(a, e, k)| { let w = weight(&k, bal); (a, e, k, w) }).collect();
    // the bodies' share at t: the part's weight, and across a border a 400 ms fade from one part's to the next
    const FADE: f64 = 400.0;
    let w_at = |t: f64| -> f64 {
        let i = lead.iter().position(|l| t < l.1).unwrap_or(lead.len() - 1);
        let (a, e, _, w) = &lead[i];
        if i > 0 && t < a + FADE / 2.0 { let pw = lead[i - 1].3; return pw + (w - pw) * ((t - (a - FADE / 2.0)) / FADE).clamp(0.0, 1.0); }
        if i + 1 < lead.len() && t > e - FADE / 2.0 { let nw = lead[i + 1].3; return w + (nw - w) * ((t - (e - FADE / 2.0)) / FADE).clamp(0.0, 1.0); }
        *w
    };
    // blend: a vibrator plays the stronger of the two, each faded in to full by the time it has half (both in the
    // middle: every hit of the music and every thrust); a stroker moves between the two positions
    let stroke = p.toy == "stroke";
    let mix = |t: f64| -> f64 {
        let w = w_at(t);
        if w <= 0.0 { return value_at(&bpts, t); }
        if w >= 1.0 { return value_at(&gpts, t); }
        let (bv, gv) = (value_at(&bpts, t), value_at(&gpts, t));
        if stroke { bv + (gv - bv) * w } else { (bv * (2.0 * (1.0 - w)).min(1.0)).max(gv * (2.0 * w).min(1.0)) }
    };
    // where to sample: every point of both versions, the fades' ends, and every 25 ms where they're blended
    let mut ts: Vec<f64> = bpts.iter().chain(gpts.iter()).map(|x| x.0).filter(|&t| t >= 0.0 && t <= dur).collect();
    for l in &lead { ts.push(l.0 - FADE / 2.0); ts.push(l.0 + FADE / 2.0); ts.push(l.1 - FADE / 2.0); ts.push(l.1 + FADE / 2.0); }
    let mut t = 0.0;
    while t < dur { let w = w_at(t); if w > 0.0 && w < 1.0 { ts.push(t); } t += 25.0; }
    ts.retain(|&t| t >= 0.0 && t <= dur);
    ts.sort_by(|x, y| x.total_cmp(y));
    ts.dedup_by(|x, y| (*x - *y).abs() < 5.0);
    let raw: Vec<(f64, f64)> = ts.iter().map(|&t| (t, mix(t))).collect();
    // drop the points a straight line already passes through
    let mut out: Vec<(f64, f64)> = vec![];
    for (i, &q) in raw.iter().enumerate() {
        if i > 0 && i + 1 < raw.len() {
            let (a, b) = (out.last().copied().unwrap_or(raw[i - 1]), raw[i + 1]);
            if b.0 > a.0 && (a.1 + (b.1 - a.1) * (q.0 - a.0) / (b.0 - a.0) - q.1).abs() < 0.3 { continue; }
        }
        out.push(q);
    }
    let reveals = crate::reveal::shape(&mut out, p, &|t| beat_ok && w_at(t) < 0.5);   // (1.10.0)
    let secs = |k: &str| lead.iter().filter(|l| l.2 == k).map(|l| (l.1 - l.0) / 1000.0).sum::<f64>() / env.copies.max(1) as f64;   // (a loop: one round's)
    let mmss = |s: f64| format!("{}:{:02}", (s / 60.0) as i64, (s % 60.0).round() as i64);
    let mut note = format!("steamygen · ♪ the music {} · 〰 the bodies {}", mmss(secs("m")), mmss(secs("a") + secs("g")));
    if secs("g") > 0.0 { note += &format!(" ({} on the beat)", mmss(secs("g"))); }
    let reveals = (reveals + env.copies / 2) / env.copies.max(1);
    if reveals > 0 { note += &format!(" · {reveals} reveal{}", if reveals == 1 { "" } else { "s" }); }
    if !beat_ok { note += " · no steady beat – the bodies all the way"; }
    if (bal - 0.5).abs() > 0.02 { note += &format!(" · Balance {} % bodies", (bal * 100.0).round()); }
    if !bnote.is_empty() && beat_ok { note += &format!(" · {bnote}"); }
    let mut map = bmap.unwrap_or_else(|| SongMap {
        sections: ginfo.parts.iter().map(|s| (s.0.to_string(), s.1, s.2)).collect(), tempos: ginfo.pace.clone(), recipe: None, leads: vec![],
    });
    map.leads = lead;
    (out, note, Some(map))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_music_leads_until_the_bodies_move() {
        // 20 s, cuts at 6 s and 12 s: 0–6 dressed dancing (no thrusts), 6–12 shown + thrusting 1.5/s, 12–20 shown, still
        let thrust: Vec<f64> = (0..400).map(|k| { let s = k as f64 / 20.0; if (6.0..12.0).contains(&s) { 0.08 * (2.0 * std::f64::consts::PI * 1.5 * s).sin() } else { 0.0 } }).collect();
        let ai_seen: Vec<String> = (0..20).map(|s| if s < 6 { "~lingerie".into() } else { "breasts+~nude".into() }).collect();
        let p = AutoParams { thrust, ai_seen, cuts: vec![6000.0, 12000.0], gen_balance: 0.5, ..Default::default() };
        let l = leads(&p, 20000.0, true, false);
        let k: Vec<&str> = l.iter().map(|x| x.2.as_str()).collect();
        assert_eq!(k, vec!["m", "a", "m"], "{l:?}");
        assert!((l[1].0 - 6000.0).abs() < 1.0 && (l[1].1 - 12000.0).abs() < 400.0, "{l:?}");
        // locked onto the beat: "both"; no steady beat: the bodies all the way
        assert_eq!(leads(&p, 20000.0, true, true)[1].2, "g");
        assert_eq!(leads(&p, 20000.0, false, false), vec![(0.0, 20000.0, "a".to_string())]);
        // a part too short to follow stays with the music
        let short = AutoParams { cuts: vec![6000.0, 7000.0], ..p.clone() };
        assert!(leads(&short, 20000.0, true, false).iter().all(|x| x.2 == "m" || x.0 >= 7000.0), "too short to follow");
    }
    #[test]
    fn the_bodies_take_over_where_the_thrusting_starts() {
        // one long shot, no cut: dancing to 8 s, then thrusting 1.5 a second – the bodies from just before 8 s, not later
        let thrust: Vec<f64> = (0..400).map(|k| { let s = k as f64 / 20.0; if s >= 8.0 { 0.08 * (2.0 * std::f64::consts::PI * 1.5 * (s - 8.0)).sin() } else { 0.004 * (s * 7.0).sin() } }).collect();
        let ai_seen: Vec<String> = (0..20).map(|_| "breasts+~nude".into()).collect();
        let p = AutoParams { thrust, ai_seen, cuts: vec![], cuts_done: true, ..Default::default() };
        let l = leads(&p, 20000.0, true, false);
        let a = l.iter().find(|x| x.2 == "a").expect("a bodies part");
        assert!(a.0 >= 7400.0 && a.0 <= 8300.0, "starts with the thrusting: {l:?}");
        assert_eq!(l[0].2, "m", "{l:?}");
    }

    #[test]
    fn balance_crossfades_instead_of_switching() {
        // the AI's pick at 0.5, all the music at 0, all the bodies at 1 – and every step between is a step, not a jump
        assert_eq!((weight("a", 0.5), weight("m", 0.5)), (1.0, 0.0));
        assert_eq!((weight("a", 0.0), weight("m", 1.0)), (0.0, 1.0));
        assert!((weight("a", 0.25) - 0.5).abs() < 1e-9 && (weight("m", 0.75) - 0.5).abs() < 1e-9);
        let steps: Vec<f64> = (0..=20).map(|k| weight("a", k as f64 / 20.0)).collect();
        assert!(steps.windows(2).all(|w| w[1] >= w[0] && w[1] - w[0] <= 0.11), "{steps:?}");
    }
    /// dev check (1.3.0): a saved steamyproscript made again from its own AI data – who leads, the line per second.
    /// STEAMY_SOUND=<video> STEAMY_SCRIPT=<its steamyproscript> [STEAMY_PTS_OUT=<json>] cargo test --lib gen_real -- --ignored --nocapture
    /// (a video without sound gets a silent envelope, as the window makes it)
    #[test]
    #[ignore]
    fn gen_real() {
        let (Ok(v), Ok(sp)) = (std::env::var("STEAMY_SOUND"), std::env::var("STEAMY_SCRIPT")) else { return };
        let j: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(sp).unwrap()).unwrap();
        let p: AutoParams = serde_json::from_value(j["metadata"]["steamytoy_auto"].clone()).unwrap();
        let env = crate::decode::envelope(&v, |_| {}).unwrap_or_else(|_| {
            let n = p.thrust.len() * 5 + 5;
            Envelope { full: vec![0.0; n], low: vec![0.0; n], bands: vec![vec![0.0; n]; 7], ..Default::default() }
        });
        let env = Envelope { round: if std::env::var("STEAMY_NO_ROUND").is_ok() { 0.0 } else { crate::round::of(std::path::Path::new(&v)) }, ..env };
        if let Ok(t) = std::env::var("STEAMY_TURN_ON") { crate::taste::set(Some(&t.split(',').map(|s| s.to_string()).collect::<Vec<_>>())); }
        let (pts, note, map) = crate::autoscript::generate_with_note(&env, &p);
        println!("note: {note}");
        if let Some(m) = &map { for l in &m.leads { println!("lead {:6.1}–{:6.1} s  {}  w {:.2}", l.0 / 1000.0, l.1 / 1000.0, l.2, l.3); } }
        if let Ok(o) = std::env::var("STEAMY_PTS_OUT") { std::fs::write(o, serde_json::to_string(&pts).unwrap()).unwrap(); }
        let secs = (pts.last().map(|x| x.0).unwrap_or(0.0) / 1000.0) as usize + 1;
        let (mut lo, mut hi) = (vec![100.0f64; secs], vec![0.0f64; secs]);
        for x in &pts { let s = (x.0 / 1000.0) as usize; if s < secs { lo[s] = lo[s].min(x.1); hi[s] = hi[s].max(x.1); } }
        println!("{}", (0..secs).map(|s| format!("{s}:{:.0}-{:.0}", lo[s], hi[s])).collect::<Vec<_>>().join(" "));
    }
}
