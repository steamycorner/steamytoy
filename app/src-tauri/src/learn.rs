//! Learning lab, stage 1 (tests only, never in the app): steamytoy's own script against the handmade funscript of the
//! same video – how close is it? The first step of "a system that can learn from handmade funscripts" (user,
//! 2026-12-01): measure, then tune the settings so steamytoy gets closer to what people script.
//!
//!   STEAMY_LEARN=pairs.json [STEAMY_LEARN_IDS=1,2,3] [STEAMY_LEARN_PARAMS=override.json] [STEAMY_LEARN_OUT=out.json]
//!   cargo test --lib learn_compare -- --ignored --nocapture
//!
//! pairs.json: [{ "id", "name", "dur", "video", "script" }] – the videos and scripts are only read. The sound of each
//! video is read once and kept like the app keeps it (its sound cache), so a second run is quick.

use crate::autoscript::{AutoParams, Envelope};
use serde_json::{json, Value};

/// the window's defaults for a new stroker steamyscript (gen-styles.js AUTO_DEFAULTS_STROKE + AP_DEF, recipe "auto")
fn stroke_defaults() -> Value {
    json!({ "sensitivity": 0.5, "density": 0.75, "depth": 1.0, "floor": 0.0, "evenness": 0.55, "freq_lo": 20.0, "freq_hi": 200.0,
        "shape": "rhythm", "toy": "stroke", "engine": "", "auto_recipe": "auto",
        "mix_groove": 1.0, "mix_build": 1.0, "mix_drop": 1.0, "mix_break": 1.0, "spd_groove": 1.0, "spd_build": 1.0, "spd_drop": 1.0,
        "build_ramp": 0.5, "drop_impact": "hit", "breaks": "auto", "progression": 0.0, "rest_min": 0.0, "accent": 0.0, "push_ms": 0.0,
        "fills": 0.0, "variety": 0.0, "cut_accent": 0.0, "hit_soft": 0.0, "tail": 0.5, "stroke_tilt": 0.0, "short_fast": 0.0,
        "layers": false, "layer_kick": 1.0, "layer_snare": 0.5, "layer_voice": 0.0 })
}

fn params(over: &Value) -> AutoParams {
    let mut v = serde_json::to_value(AutoParams::default()).unwrap();
    for src in [stroke_defaults(), over.clone()] {
        if let Some(o) = src.as_object() { for (k, x) in o { v[k] = x.clone(); } }
    }
    serde_json::from_value(v).unwrap()
}

/// a funscript (or steamytoy's points) at 20 a second over `dur_ms`
fn sample(a: &[(f64, f64)], dur_ms: f64) -> Vec<f64> {
    let n = (dur_ms / 50.0).ceil() as usize;
    let mut out = vec![0.0; n];
    let mut j = 0usize;
    for (i, o) in out.iter_mut().enumerate() {
        let t = i as f64 * 50.0;
        while j + 1 < a.len() && a[j + 1].0 <= t { j += 1; }
        *o = if a.is_empty() { 0.0 } else if t <= a[0].0 { a[0].1 } else if j + 1 >= a.len() { a[a.len() - 1].1 } else {
            let (t0, p0) = a[j]; let (t1, p1) = a[j + 1];
            if t1 > t0 { p0 + (p1 - p0) * (t - t0) / (t1 - t0) } else { p1 }
        };
    }
    out
}

/// the direction changes (a move of at least 8 first) – where a stroke turns
fn turns(a: &[(f64, f64)]) -> Vec<f64> {
    let mut out = vec![];
    let (mut dir, mut ext) = (0i8, a.first().copied().unwrap_or((0.0, 0.0)));
    for &(t, p) in a.iter().skip(1) {
        let d = p - ext.1;
        if dir >= 0 && d > 0.0 || dir <= 0 && d < 0.0 { ext = (t, p); if dir == 0 && d.abs() >= 8.0 { dir = d.signum() as i8; } continue; }
        if d.abs() >= 8.0 { out.push(ext.0); dir = -dir; ext = (t, p); }
    }
    out
}

fn pearson(x: &[f64], y: &[f64]) -> f64 {
    let n = x.len().min(y.len()); if n < 3 { return 0.0; }
    let (mx, my) = (x[..n].iter().sum::<f64>() / n as f64, y[..n].iter().sum::<f64>() / n as f64);
    let (mut c, mut vx, mut vy) = (0.0, 0.0, 0.0);
    for i in 0..n { let (a, b) = (x[i] - mx, y[i] - my); c += a * b; vx += a * a; vy += b * b; }
    if vx <= 0.0 || vy <= 0.0 { 0.0 } else { c / (vx * vy).sqrt() }
}

/// how close steamytoy's script is to the person's
#[derive(serde::Serialize, Clone, Debug)]
pub struct Score {
    /// how far steamytoy is off in time (ms, + = later than the person) and how well the speed curves match there
    pub offset_ms: f64, pub sync: f64,
    /// share of the person's direction changes steamytoy has within ±120 ms (after the offset), and the other way round
    pub hit_recall: f64, pub hit_precision: f64, pub hit_f1: f64,
    /// tempo: steamytoy's typical time between turns / the person's (1 = the same)
    pub tempo: f64,
    /// strong and calm parts: the speed per 2 s, correlated
    pub intensity: f64,
}

pub fn score(human: &[(f64, f64)], mine: &[(f64, f64)], dur_ms: f64) -> Score {
    let (h, m) = (sample(human, dur_ms), sample(mine, dur_ms));
    let sp = |v: &[f64]| -> Vec<f64> { (0..v.len()).map(|i| if i == 0 { 0.0 } else { (v[i] - v[i - 1]).abs() * 20.0 }).collect() };
    let (hs, ms) = (sp(&h), sp(&m));
    // the offset: ±1 s
    let (mut best, mut lag) = (f64::MIN, 0i64);
    for l in -20i64..=20 {
        let (a, b): (Vec<f64>, Vec<f64>) = (0..hs.len()).filter_map(|i| { let j = i as i64 + l; (j >= 0 && (j as usize) < ms.len()).then(|| (hs[i], ms[j as usize])) }).unzip();
        let c = pearson(&a, &b); if c > best { best = c; lag = l; }
    }
    let off = lag as f64 * 50.0;
    let (th, tm) = (turns(human), turns(mine));
    let near = |set: &[f64], t: f64| set.iter().any(|&x| (x - t).abs() <= 120.0);
    let recall = if th.is_empty() { 0.0 } else { th.iter().filter(|&&t| near(&tm, t + off)).count() as f64 / th.len() as f64 };
    let precision = if tm.is_empty() { 0.0 } else { tm.iter().filter(|&&t| near(&th, t - off)).count() as f64 / tm.len() as f64 };
    let f1 = if recall + precision > 0.0 { 2.0 * recall * precision / (recall + precision) } else { 0.0 };
    let med = |t: &[f64]| { let mut d: Vec<f64> = t.windows(2).map(|w| w[1] - w[0]).filter(|&x| x < 3000.0).collect(); d.sort_by(|a, b| a.total_cmp(b)); d.get(d.len() / 2).copied().unwrap_or(0.0) };
    let tempo = if med(&th) > 0.0 { med(&tm) / med(&th) } else { 0.0 };
    let win = |s: &[f64]| -> Vec<f64> { s.chunks(40).map(|c| c.iter().sum::<f64>() / c.len() as f64).collect() };
    Score { offset_ms: off, sync: best, hit_recall: recall, hit_precision: precision, hit_f1: f1, tempo, intensity: pearson(&win(&hs), &win(&ms)) }
}

fn load_fs(path: &str) -> Vec<(f64, f64)> {
    let s = std::fs::read_to_string(path).unwrap_or_default();
    let v: Value = serde_json::from_str(s.trim_start_matches('\u{feff}')).unwrap_or(Value::Null);
    let mut a: Vec<(f64, f64)> = v["actions"].as_array().map(|x| x.iter().filter_map(|a| Some((a["at"].as_f64()?, a["pos"].as_f64()?))).collect()).unwrap_or_default();
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    a
}

fn envelope(video: &str) -> Option<Envelope> {
    let p = std::path::Path::new(video);
    if let Some(e) = crate::autoscript::load_cache(p) { return Some(e); }
    let e = crate::decode::envelope(video, |_| {}).ok()?;
    crate::autoscript::save_cache(p, &e);
    Some(e)
}

#[test]
#[ignore]
fn learn_compare() {
    let Ok(list) = std::env::var("STEAMY_LEARN") else { return };
    let pairs: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(list).unwrap()).unwrap();
    let ids: Option<Vec<i64>> = std::env::var("STEAMY_LEARN_IDS").ok().map(|s| s.split(',').filter_map(|x| x.trim().parse().ok()).collect());
    let over: Value = std::env::var("STEAMY_LEARN_PARAMS").ok().and_then(|p| serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()).unwrap_or(json!({}));
    let p = params(&over);
    let mut out = vec![];
    for pr in &pairs {
        let id = pr["id"].as_i64().unwrap_or(0);
        if ids.as_ref().is_some_and(|l| !l.contains(&id)) { continue; }
        let (video, script) = (pr["video"].as_str().unwrap_or(""), pr["script"].as_str().unwrap_or(""));
        let human = load_fs(script);
        let t0 = std::time::Instant::now();
        let Some(env) = envelope(video) else { println!("{id:>4} – no sound: {}", pr["name"]); continue };
        let dur = (env.full.len() as f64 * 10.0).max(human.last().map(|x| x.0).unwrap_or(0.0));
        let mine = crate::autoscript::generate(&env, &p);
        let s = score(&human, &mine, dur);
        // chance: the same script 2.37 s off – how much of "hits" would come anyway
        let shifted: Vec<(f64, f64)> = mine.iter().map(|&(t, v)| (t + 2370.0, v)).collect();
        let base = score(&human, &shifted, dur);
        let base_f1 = { let (th, tm) = (turns(&human), turns(&shifted)); let near = |set: &[f64], t: f64| set.iter().any(|&x| (x - t).abs() <= 120.0);
            let r = if th.is_empty() { 0.0 } else { th.iter().filter(|&&t| near(&tm, t)).count() as f64 / th.len() as f64 };
            let pr = if tm.is_empty() { 0.0 } else { tm.iter().filter(|&&t| near(&th, t)).count() as f64 / tm.len() as f64 };
            if r + pr > 0.0 { 2.0 * r * pr / (r + pr) } else { 0.0 } };
        let med_err = |th: &[f64], tm: &[f64], off: f64| -> f64 {
            if th.is_empty() || tm.is_empty() { return 0.0; }
            let mut d: Vec<f64> = th.iter().map(|&t| tm.iter().map(|&x| (x - off - t).abs()).fold(f64::MAX, f64::min)).collect();
            d.sort_by(|a, b| a.total_cmp(b)); d[d.len() / 2]
        };
        let timing = med_err(&turns(&human), &turns(&mine), s.offset_ms);
        let timing_chance = med_err(&turns(&human), &turns(&shifted), 0.0);
        // strong / calm against a big cyclic shift (31.7 s) – 2 s windows barely notice 2.4 s
        let cyc: Vec<(f64, f64)> = { let d = dur.max(1.0); let mut v: Vec<(f64, f64)> = mine.iter().map(|&(t, x)| ((t + 31_700.0) % d, x)).collect(); v.sort_by(|a, b| a.0.total_cmp(&b.0)); v };
        let inten_chance = score(&human, &cyc, dur).intensity;
        let sync_chance = base.sync;
        // the music: how much of the person's script sits on the beat (user: "some scripts for PMVs follow the beats more
        // than the motion. and sometimes there are also build up moments") – and per song part how strong each is
        let grid = crate::rhythm::beat_grid(&env, &p);
        let th = turns(&human);
        let (on_beat, chance) = match &grid {
            Some((beats, _)) if beats.len() >= 8 && !th.is_empty() => {
                let near = |t: f64| beats.iter().any(|&b| (b - t - s.offset_ms.min(0.0)).abs() <= 60.0);
                let per = (beats[beats.len() - 1] - beats[0]) / (beats.len() - 1) as f64;
                (th.iter().filter(|&&t| near(t)).count() as f64 / th.len() as f64, (120.0 / per).min(1.0))
            }
            _ => (0.0, 0.0),
        };
        // does the person stroke at a steady place in the beat – any place (a fixed shift), or twice a beat?
        // R = how concentrated the turns' phase is (1 = always the same place, ~0 = anywhere); per beat and per half beat
        let (r1, ph1, r2) = match &grid {
            Some((beats, _)) if beats.len() >= 8 && th.len() >= 8 => {
                let per = (beats[beats.len() - 1] - beats[0]) / (beats.len() - 1) as f64;
                // each turn's place between ITS beat before and after (a PMV changes songs and tempo – one fixed beat drifted)
                let local = |t: f64| -> Option<f64> {
                    let j = beats.partition_point(|&b| b <= t);
                    (j > 0 && j < beats.len()).then(|| (t - beats[j - 1]) / (beats[j] - beats[j - 1]).max(1.0))
                };
                let conc = |k: f64| { let (mut c, mut sn, mut m) = (0.0f64, 0.0f64, 0.0f64); for &t in &th { if let Some(f) = local(t) { let a = (f * k).fract() * std::f64::consts::TAU; c += a.cos(); sn += a.sin(); m += 1.0; } }
                    let m = m.max(1.0); (((c / m).powi(2) + (sn / m).powi(2)).sqrt(), (sn / m).atan2(c / m) / std::f64::consts::TAU / k * per) };
                let (a1, p1) = conc(1.0); let (a2, _) = conc(2.0);
                (a1, p1, a2)
            }
            _ => (0.0, 0.0, 0.0),
        };
        println!("       person's turns in the beat: steadiness {:.2} at {:+.0} ms · on every half beat {:.2}  (anywhere ≈ {:.2})", r1, ph1, r2, 1.0 / (th.len().max(1) as f64).sqrt());
        let mut parts = serde_json::Map::new();
        if let Some((_, secs)) = &grid {
            let (h, m) = (sample(&human, dur), sample(&mine, dur));
            let sp = |v: &[f64], a: usize, b: usize| (a.max(1)..b.min(v.len())).map(|i| (v[i] - v[i - 1]).abs() * 20.0).sum::<f64>() / (b.min(v.len()).saturating_sub(a.max(1))).max(1) as f64;
            let (hm, mm) = (sp(&h, 0, h.len()).max(1e-6), sp(&m, 0, m.len()).max(1e-6));
            let mut acc: std::collections::BTreeMap<String, (f64, f64, f64)> = Default::default();
            for (k, a, b) in secs {
                let (ia, ib) = ((a * 20.0) as usize, (b * 20.0) as usize);
                let e = acc.entry(k.clone()).or_default();
                let w = (ib.saturating_sub(ia)) as f64;
                e.0 += sp(&h, ia, ib) / hm * w; e.1 += sp(&m, ia, ib) / mm * w; e.2 += w;
            }
            for (k, (hv, mv, w)) in acc { if w > 0.0 { parts.insert(k, json!([ (hv / w * 100.0).round() / 100.0, (mv / w * 100.0).round() / 100.0 ])); } }
        }
        let _ = base_f1;
        println!("{id:>4} {:>5.1}m  off {:>5.0} · turns off by {:>3.0} ms (chance {:>3.0}) · sync {:.2} (chance {:.2}) · tempo {:.2} · strong/calm {:.2} (chance {:.2}) · person on the beat {:.0}% (chance {:.0}%)  ({:.1}s) {}",
            dur / 60000.0, s.offset_ms, timing, timing_chance, s.sync, sync_chance, s.tempo, s.intensity, inten_chance, on_beat * 100.0, chance * 100.0, t0.elapsed().as_secs_f64(),
            pr["name"].as_str().unwrap_or("").chars().take(36).collect::<String>());
        if !parts.is_empty() { println!("       parts (person / steamytoy, speed against its own average): {}", parts.iter().map(|(k, v)| format!("{k} {}/{}", v[0], v[1])).collect::<Vec<_>>().join(" · ")); }
        out.push(json!({ "id": id, "score": s, "timing": timing, "timing_chance": timing_chance, "sync_chance": sync_chance, "inten_chance": inten_chance, "on_beat": on_beat, "chance": chance, "beat_r": r1, "beat_phase": ph1, "half_r": r2, "parts": parts }));
    }
    let n = out.len().max(1) as f64;
    let mean = |k: &str| out.iter().map(|o| o["score"][k].as_f64().unwrap_or(0.0)).sum::<f64>() / n;
    let m2 = |k: &str| out.iter().map(|o| o[k].as_f64().unwrap_or(0.0)).sum::<f64>() / n;
    println!("MEAN over {}: turns off by {:.0} ms (chance {:.0}) · sync {:.3} (chance {:.3}) · strong/calm {:.3} (chance {:.3}) · tempo {:.2}",
        out.len(), m2("timing"), m2("timing_chance"), mean("sync"), m2("sync_chance"), mean("intensity"), m2("inten_chance"), mean("tempo"));
    if let Ok(o) = std::env::var("STEAMY_LEARN_OUT") { std::fs::write(o, serde_json::to_string_pretty(&out).unwrap()).unwrap(); }
}

#[test]
fn a_script_compared_with_itself_scores_full() {
    let a: Vec<(f64, f64)> = (0..200).map(|k| (k as f64 * 400.0, if k % 2 == 0 { 10.0 } else { 90.0 })).collect();
    let s = score(&a, &a, 80_000.0);
    assert!(s.offset_ms == 0.0 && s.hit_f1 > 0.99 && (s.tempo - 1.0).abs() < 1e-9, "{s:?}");
    // the same, 300 ms late: found as the offset, the hits still match
    let late: Vec<(f64, f64)> = a.iter().map(|&(t, p)| (t + 300.0, p)).collect();
    let s = score(&a, &late, 80_000.0);
    assert!((s.offset_ms - 300.0).abs() <= 50.0 && s.hit_f1 > 0.9, "{s:?}");
}

/// Overnight, stage 1 for Pro: for each video in STEAMY_LEARN_IDS a 3-minute clip (from 25 % in, frame-exact, re-encoded
/// fast) is watched by the real AI (`watch::watch`, the graphics card), the result kept as `<out>/watch-<id>.json` with the
/// clip's start – the window's conversion and the comparison come after. Skips what's already there (it can be stopped
/// and started again).
///   STEAMY_LEARN=pairs.json STEAMY_LEARN_IDS=… STEAMY_LEARN_DIR=<out> cargo test --lib learn_watch -- --ignored --nocapture
#[test]
#[ignore]
fn learn_watch() {
    let (Ok(list), Ok(dir)) = (std::env::var("STEAMY_LEARN"), std::env::var("STEAMY_LEARN_DIR")) else { return };
    let pairs: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(list).unwrap()).unwrap();
    let ids: Vec<i64> = std::env::var("STEAMY_LEARN_IDS").unwrap_or_default().split(',').filter_map(|x| x.trim().parse().ok()).collect();
    let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
    let _ = std::fs::create_dir_all(&dir);
    for pr in &pairs {
        let id = pr["id"].as_i64().unwrap_or(0);
        if !ids.contains(&id) { continue; }
        let out = std::path::Path::new(&dir).join(format!("watch-{id}.json"));
        if out.is_file() { println!("{id:>4} already there"); continue; }
        let video = pr["video"].as_str().unwrap_or("");
        let dur = pr["dur"].as_f64().unwrap_or(0.0);
        let (start, len) = if dur > 240.0 { ((dur * 0.25).floor(), 180.0) } else { (0.0, dur) };
        let mut clip = std::path::Path::new(&dir).join(format!("clip-{id}.mp4"));
        let t0 = std::time::Instant::now();
        // (1.3.18) a short video is watched as it is – Pro's FFmpeg has no x264 encoder to cut with
        if start == 0.0 { clip = std::path::PathBuf::from(video); }
        let ok = start == 0.0 || std::process::Command::new(&ff).args(["-v", "error", "-y", "-ss", &format!("{start}"), "-i", video, "-t", &format!("{len}"),
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-c:a", "aac", "-b:a", "128k"]).arg(&clip).status().map(|s| s.success()).unwrap_or(false);
        if !ok { println!("{id:>4} couldn't cut the clip"); continue; }
        match crate::watch::watch(&clip.to_string_lossy(), &ff, |_| {}) {
            Ok(w) => {
                let v = json!({ "id": id, "start_s": start, "len_s": len, "clip": clip.to_string_lossy(), "watch": w });
                std::fs::write(&out, serde_json::to_string(&v).unwrap()).unwrap();
                println!("{id:>4} watched {:.0} s of video in {:.0} s – {}", len, t0.elapsed().as_secs_f64(), pr["name"].as_str().unwrap_or("").chars().take(40).collect::<String>());
            }
            Err(e) => println!("{id:>4} the AI couldn't look: {e}"),
        }
    }
}

/// Stage 1, Pro: the clips the AI looked at (learn_watch) + their settings from the window's own code (towatch.js →
/// params-<id>.json) → steamytoy's steamyproscript (stroker version) against the person's script over the same clip.
///   STEAMY_LEARN=pairs.json STEAMY_LEARN_DIR=<night> [STEAMY_LEARN_PARAMS=over.json] [STEAMY_LEARN_OUT=…]
///   cargo test --lib learn_compare_pro -- --ignored --nocapture
#[test]
#[ignore]
fn learn_compare_pro() {
    let (Ok(list), Ok(dir)) = (std::env::var("STEAMY_LEARN"), std::env::var("STEAMY_LEARN_DIR")) else { return };
    let pairs: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(list).unwrap()).unwrap();
    let over: Value = std::env::var("STEAMY_LEARN_PARAMS").ok().and_then(|p| serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()).unwrap_or(json!({}));
    let mut out = vec![];
    let mut files: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("params-"))).collect();
    files.sort();
    for f in files {
        let j: Value = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
        let id = j["id"].as_i64().unwrap_or(0);
        let Some(pr) = pairs.iter().find(|p| p["id"].as_i64() == Some(id)) else { continue };
        let (start, len) = (j["start_s"].as_f64().unwrap_or(0.0) * 1000.0, j["len_s"].as_f64().unwrap_or(0.0) * 1000.0);
        let human: Vec<(f64, f64)> = load_fs(pr["script"].as_str().unwrap_or("")).into_iter().filter(|x| x.0 >= start && x.0 <= start + len).map(|(t, v)| (t - start, v)).collect();
        let clip = j["clip"].as_str().unwrap_or("");
        let env = crate::decode::envelope(clip, |_| {}).unwrap_or_else(|_| { let n = (len / 10.0) as usize + 5; Envelope { full: vec![0.0; n], low: vec![0.0; n], bands: vec![vec![0.0; n]; 7], ..Default::default() } });
        let mut pv = j["params"].clone();
        if let Some(o) = over.as_object() { for (k, x) in o { pv[k] = x.clone(); } }
        let p = params(&pv);
        let mine = crate::autoscript::generate(&env, &p);
        if std::env::var("STEAMY_LEARN_LEADS").is_ok() {
            let (_, note, map) = crate::autoscript::generate_with_note(&env, &p);
            let (mut m, mut a) = (0.0, 0.0);
            if let Some(mp) = &map { for l in &mp.leads { let d = l.1 - l.0; if l.3 < 0.5 { m += d } else { a += d } } }
            println!("     leads: music {:.0} s · bodies {:.0} s · cuts {} · {}", m / 1000.0, a / 1000.0, p.cuts.len(), note.chars().take(120).collect::<String>());
        }
        let s = score(&human, &mine, len);
        let shifted: Vec<(f64, f64)> = mine.iter().map(|&(t, v)| (t + 2370.0, v)).collect();
        let med_err = |th: &[f64], tm: &[f64], off: f64| -> f64 { if th.is_empty() || tm.is_empty() { return 0.0; }
            let mut d: Vec<f64> = th.iter().map(|&t| tm.iter().map(|&x| (x - off - t).abs()).fold(f64::MAX, f64::min)).collect(); d.sort_by(|a, b| a.total_cmp(b)); d[d.len() / 2] };
        let (timing, timing_chance) = (med_err(&turns(&human), &turns(&mine), s.offset_ms), med_err(&turns(&human), &turns(&shifted), 0.0));
        let cyc: Vec<(f64, f64)> = { let mut v: Vec<(f64, f64)> = mine.iter().map(|&(t, x)| ((t + 31_700.0) % len.max(1.0), x)).collect(); v.sort_by(|a, b| a.0.total_cmp(&b.0)); v };
        let inten_chance = score(&human, &cyc, len).intensity;
        let (nh, nm) = (turns(&human).len() as f64 / (len / 1000.0), turns(&mine).len() as f64 / (len / 1000.0));
        println!("{id:>4} {:>4.0}s  off {:>5.0} · turns off by {:>3.0} ms (chance {:>3.0}) · strokes/s person {:.1} steamytoy {:.1} · strong/calm {:.2} (chance {:.2}) · {} · {}",
            len / 1000.0, s.offset_ms, timing, timing_chance, nh, nm, s.intensity, inten_chance, j["params"]["thrust_src"].as_str().unwrap_or(""),
            pr["name"].as_str().unwrap_or("").chars().take(34).collect::<String>());
        out.push(json!({ "id": id, "timing": timing, "timing_chance": timing_chance, "rate_person": nh, "rate_mine": nm, "intensity": s.intensity, "inten_chance": inten_chance, "offset": s.offset_ms }));
    }
    let n = out.len().max(1) as f64;
    let m = |k: &str| out.iter().map(|o| o[k].as_f64().unwrap_or(0.0)).sum::<f64>() / n;
    println!("MEAN over {}: turns off by {:.0} ms (chance {:.0}) · strokes/s person {:.2} steamytoy {:.2} · strong/calm {:.3} (chance {:.3})", out.len(), m("timing"), m("timing_chance"), m("rate_person"), m("rate_mine"), m("intensity"), m("inten_chance"));
    if let Ok(o) = std::env::var("STEAMY_LEARN_OUT") { std::fs::write(o, serde_json::to_string_pretty(&out).unwrap()).unwrap(); }
}

