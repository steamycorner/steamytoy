//! Song lab (tests only, never in the app): turns many videos into the same sound curves the app makes, and runs
//! the "On the beat" analysis over all of them – so changes to rhythm.rs can be checked against real music.
//!
//!   STEAMYTOY_FFMPEG=…\ffmpeg.exe STEAMYTOY_LIST=list.txt STEAMYTOY_OUT=dir  cargo test --lib make_snds -- --ignored --nocapture
//!   STEAMYTOY_OUT=dir cargo test --lib survey -- --ignored --nocapture
//!
//! list.txt: one "name<TAB>path" per line. The videos are only read.

use crate::autoscript::{encode, decode, AutoParams, Envelope, BANDS};
use std::io::Read;
use std::path::{Path, PathBuf};

/// Exactly what gen.js decodeEnvelope does: 8 kHz mono, 10 ms frames, two RBJ band-pass stages per band.
fn envelope_from_pcm(x: &[f32], rate: f64) -> Envelope {
    struct St { b0: f64, b2: f64, a1: f64, a2: f64, x1: f64, x2: f64, y1: f64, y2: f64 }
    let stage = |lo: f64, hi: f64| {
        let f0 = (lo * hi).sqrt();
        let q = f0 / (hi - lo);
        let w0 = 2.0 * std::f64::consts::PI * f0.min(rate * 0.45) / rate;
        let al = w0.sin() / (2.0 * q);
        let a0 = 1.0 + al;
        St { b0: al / a0, b2: -al / a0, a1: -2.0 * w0.cos() / a0, a2: (1.0 - al) / a0, x1: 0.0, x2: 0.0, y1: 0.0, y2: 0.0 }
    };
    let run = |f: &mut St, x: f64| { let y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; y };
    let mut fl: Vec<(St, St, f64)> = BANDS.iter().map(|&(lo, hi)| (stage(lo, hi), stage(lo, hi), 0.0)).collect();
    let per = (rate / 100.0).round().max(1.0) as usize;
    let a = 1.0 - (-2.0 * std::f64::consts::PI * 150.0 / rate).exp();
    let (mut full, mut low, mut bands) = (vec![], vec![], vec![vec![]; BANDS.len()]);
    let (mut lp, mut af, mut al, mut k) = (0.0, 0.0, 0.0, 0usize);
    for &s in x {
        let s = s as f64;
        lp += a * (s - lp); af += s * s; al += lp * lp;
        for f in fl.iter_mut() { let y1 = run(&mut f.0, s); let y = run(&mut f.1, y1); f.2 += y * y; }
        k += 1;
        if k >= per {
            full.push((af / k as f64) as f32); low.push((al / k as f64) as f32);
            for (j, f) in fl.iter_mut().enumerate() { bands[j].push((f.2 / k as f64) as f32); f.2 = 0.0; }
            af = 0.0; al = 0.0; k = 0;
        }
    }
    Envelope { full, low, bands, ..Default::default() }
}

fn pcm(ffmpeg: &str, video: &Path) -> Option<Vec<f32>> {
    let mut child = std::process::Command::new(ffmpeg)
        .args(["-nostdin", "-v", "error", "-i"]).arg(video)
        .args(["-vn", "-ac", "1", "-ar", "8000", "-f", "f32le", "pipe:1"])
        .stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null()).spawn().ok()?;
    let mut raw = vec![];
    child.stdout.take()?.read_to_end(&mut raw).ok()?;
    let _ = child.wait();
    Some(raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

pub fn load_dir(dir: &Path) -> Vec<(String, Envelope)> {
    let mut v: Vec<(String, Envelope)> = std::fs::read_dir(dir).into_iter().flatten().flatten()
        .filter(|e| e.path().extension().map(|x| x == "snd").unwrap_or(false))
        .filter_map(|e| Some((e.path().file_stem()?.to_string_lossy().to_string(), decode(&std::fs::read(e.path()).ok()?)?)))
        .collect();
    v.sort_by(|a, b| a.0.cmp(&b.0));
    v
}

#[test]
#[ignore]
fn make_snds() {
    let ffmpeg = std::env::var("STEAMYTOY_FFMPEG").expect("STEAMYTOY_FFMPEG");
    let out = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let list = std::fs::read_to_string(std::env::var("STEAMYTOY_LIST").expect("STEAMYTOY_LIST")).unwrap();
    std::fs::create_dir_all(&out).unwrap();
    let jobs: Vec<(String, PathBuf)> = list.lines().filter_map(|l| l.split_once('\t')).map(|(n, p)| (n.to_string(), PathBuf::from(p))).collect();
    let jobs = std::sync::Arc::new(std::sync::Mutex::new(jobs));
    let hs: Vec<_> = (0..4).map(|_| {
        let (jobs, ffmpeg, out) = (jobs.clone(), ffmpeg.clone(), out.clone());
        std::thread::spawn(move || loop {
            let Some((name, video)) = jobs.lock().unwrap().pop() else { break };
            let dst = out.join(format!("{name}.snd"));
            if dst.exists() { continue; }
            match pcm(&ffmpeg, &video) {
                Some(x) if x.len() > 8000 => {
                    let env = envelope_from_pcm(&x, 8000.0);
                    std::fs::write(&dst, encode(&env)).unwrap();
                    println!("ok   {name}  {:.0} s", env.full.len() as f64 / 100.0);
                }
                _ => println!("FAIL {name}"),
            }
        })
    }).collect();
    for h in hs { let _ = h.join(); }
}

/// One line per song: tempo, confidence, how the sections came out – and, with STEAMYTOY_DETAIL=1, every section.
#[test]
#[ignore]
fn survey() {
    let dir = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let detail = std::env::var("STEAMYTOY_DETAIL").is_ok();
    let only = std::env::var("STEAMYTOY_ONLY").ok();
    let mut tot = (0.0, 0.0);
    for kind in ["vibrate"] {
        let p = AutoParams { shape: "rhythm".into(), toy: kind.into(), ..Default::default() };
        for (name, env) in load_dir(&dir) {
            if only.as_ref().map(|o| !name.contains(o.as_str())).unwrap_or(false) { continue; }
            let len = env.full.len() as f64 / 100.0;
            match crate::rhythm::analyse(&env, &p) {
                Some((info, a)) => {
                    let beats = crate::rhythm::debug_beats(&env, &p);
                    let _ = a;
                    let n = env.full.len();
                    let kick: Vec<f64> = env.range_energy(20.0, 200.0, n).iter().map(|&x| 10.0 * (x + 1e-12).log10()).collect();
                    let ks: Vec<f64> = (4..n - 4).filter(|&i| { let r = kick[i] - kick[i - 1]; r > 4.0 && (i - 3..=i + 3).all(|j| kick[j] - kick[j - 1] <= r) }).map(|i| i as f64).collect();
                    let near = |t: f64| { let j = beats.partition_point(|&x| x < t - 13.0); beats.get(j).map(|&x| x <= t + 2.0).unwrap_or(false) };
                    let on = ks.iter().filter(|&&t| near(t)).count() as f64 / ks.len().max(1) as f64;
                    tot.0 += on * ks.len() as f64; tot.1 += ks.len() as f64;
                    print!("kick {:>3.0}%  ", on * 100.0);
                    let mut share = std::collections::BTreeMap::<&str, f64>::new();
                    for s in &info.sections { *share.entry(s.0).or_default() += (s.2 - s.1) / len * 100.0; }
                    let sh: Vec<String> = share.iter().map(|(k, v)| format!("{k} {v:.0}%")).collect();
                    println!("{name:<40} {len:>4.0}s  {}  conf {}  {}", crate::rhythm::describe(&info).chars().take(60).collect::<String>(), info.confident, sh.join(" · "));
                    if detail { for s in &info.sections { println!("      {:<9} {:>7.2} – {:>7.2}", s.0, s.1, s.2); } }
                }
                None => println!("{name:<40} {len:>4.0}s  (no analysis)"),
            }
        }
    }
    println!("ALL: clear kicks on the grid {:.1}%", tot.0 / tot.1.max(1.0) * 100.0);
}

/// The tempo over time: per 8 s window the strongest beat period (70–180 BPM, with its harmonics).
#[test]
#[ignore]
fn tempo_tracks() {
    let dir = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let only = std::env::var("STEAMYTOY_ONLY").ok();
    for (name, env) in load_dir(&dir) {
        if only.as_ref().map(|o| !name.contains(o.as_str())).unwrap_or(false) { continue; }
        let ons = crate::rhythm::onset_curve(&env, 20.0, 200.0);
        let mut line = String::new();
        let mut i = 0;
        while i + 800 <= ons.len() {
            let sc = crate::rhythm::beat_scores(&ons[i..i + 800]);
            let (bl, bs) = sc.iter().enumerate().fold((0, f64::MIN), |b, (l, &s)| if s > b.1 { (l, s) } else { b });
            line += &format!("{:.0}{} ", 6000.0 / (bl + crate::rhythm::MIN_LAG) as f64, if bs < 0.15 { "?" } else { "" });
            i += 400;
        }
        println!("{name:<38} {line}");
    }
}

/// The comb strength per tempo part (to set MIN_COMB).
#[test]
#[ignore]
fn comb_strengths() {
    let dir = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let p = AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), ..Default::default() };
    for (name, env) in load_dir(&dir) {
        println!("{name:<38} {}", crate::rhythm::debug_parts(&env, &p));
    }
}

/// How long one analysis + script takes per song (the slowest first).
#[test]
#[ignore]
fn timing() {
    let dir = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let p = AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), ..Default::default() };
    let mut v: Vec<(f64, String, f64)> = load_dir(&dir).into_iter().map(|(name, env)| {
        let t = std::time::Instant::now();
        let _ = crate::autoscript::generate_with_note(&env, &p);
        (t.elapsed().as_secs_f64() * 1000.0, name, env.full.len() as f64 / 100.0)
    }).collect();
    v.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (ms, name, len) in v.iter().take(5) { println!("{ms:>7.0} ms  {len:>4.0} s  {name}"); }
}

/// Human-made funscripts against the engine, per section kind: strokes per beat, how deep, how exactly the
/// bottom of a stroke lands on the beat, and the stroke lengths in beats. STEAMYTOY_SCRIPTS = "name<TAB>funscript" lines.
#[test]
#[ignore]
fn human_compare() {
    let dir = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let list = std::fs::read_to_string(std::env::var("STEAMYTOY_SCRIPTS").expect("STEAMYTOY_SCRIPTS")).unwrap();
    let scripts: std::collections::HashMap<String, String> = list.lines().filter_map(|l| l.split_once('\t')).map(|(a, b)| (a.to_string(), b.to_string())).collect();
    let p = AutoParams { shape: "rhythm".into(), toy: "stroke".into(), ..Default::default() };
    // per kind: [beats, human bottoms, engine bottoms, human depth sum, engine depth sum, human on-beat, engine on-beat]
    let mut tot: std::collections::BTreeMap<&str, [f64; 7]> = Default::default();
    // stroke length in beats (bottom to bottom), drops only: buckets 0.25 0.5 1 2 4
    let mut hist_h = [0usize; 6];
    let mut hist_e = [0usize; 6];
    let mut offs: Vec<f64> = vec![];
    let bottoms = |a: &[(f64, f64)]| -> Vec<(f64, f64)> {
        (1..a.len().saturating_sub(1)).filter(|&i| a[i].1 <= a[i - 1].1 && a[i].1 < a[i + 1].1)
            .map(|i| (a[i].0, a[i - 1].1.max(a[i + 1].1) - a[i].1)).filter(|x| x.1 >= 15.0).collect()
    };
    let bucket = |r: f64| if r < 0.37 { 0 } else if r < 0.75 { 1 } else if r < 1.5 { 2 } else if r < 3.0 { 3 } else if r < 6.0 { 4 } else { 5 };
    for (name, env) in load_dir(&dir) {
        let Some(sp) = scripts.get(&name) else { continue };
        let Ok(fs) = crate::engine::Funscript::load(sp) else { continue };
        let Some((beats, periods, secs)) = crate::rhythm::debug_analysis(&env, &p) else { continue };
        let Some((eng, _)) = crate::rhythm::generate(&env, &p) else { continue };
        let hb = bottoms(&fs.actions);
        let eb = bottoms(&eng);
        let kind_at = |ms: f64| secs.iter().find(|s| (s.1 as f64) * 10.0 <= ms && ms < (s.2 as f64) * 10.0).map(|s| s.0).unwrap_or("calm");
        for (k, &b) in beats.iter().enumerate() {
            let t = b * 10.0;
            let per = periods[k] * 10.0;
            let e = tot.entry(kind_at(t)).or_default();
            e[0] += 1.0;
            let within = |v: &[(f64, f64)], lo: f64, hi: f64| v.iter().filter(|x| x.0 >= lo && x.0 < hi).cloned().collect::<Vec<_>>();
            let h = within(&hb, t - per / 2.0, t + per / 2.0);
            let g = within(&eb, t - per / 2.0, t + per / 2.0);
            e[1] += h.len() as f64; e[2] += g.len() as f64;
            e[3] += h.iter().map(|x| x.1).sum::<f64>(); e[4] += g.iter().map(|x| x.1).sum::<f64>();
            if h.iter().any(|x| (x.0 - t).abs() <= 80.0) { e[5] += 1.0; }
            if g.iter().any(|x| (x.0 - t).abs() <= 80.0) { e[6] += 1.0; }
            if kind_at(t) == "drop" {
                if let Some(x) = h.iter().min_by(|a, b| (a.0 - t).abs().total_cmp(&(b.0 - t).abs())) { offs.push(x.0 - t); }
            }
        }
        {
            let bpm = 6000.0 / (periods.iter().sum::<f64>() / periods.len().max(1) as f64);
            let in_drop = |v: &[(f64, f64)]| v.iter().filter(|x| kind_at(x.0) == "drop").count() as f64;
            let drop_beats = beats.iter().filter(|&&b| kind_at(b * 10.0) == "drop").count().max(1) as f64;
            println!("  {name:<38} {bpm:>4.0} BPM  drop strokes/beat human {:>4.2} engine {:>4.2}", in_drop(&hb) / drop_beats, in_drop(&eb) / drop_beats);
        }
        let per_at = |ms: f64| { let k = beats.partition_point(|&b| b * 10.0 < ms).min(periods.len().saturating_sub(1)); periods.get(k).copied().unwrap_or(50.0) * 10.0 };
        for w in hb.windows(2) { if kind_at(w[0].0) == "drop" { hist_h[bucket((w[1].0 - w[0].0) / per_at(w[0].0))] += 1; } }
        for w in eb.windows(2) { if kind_at(w[0].0) == "drop" { hist_e[bucket((w[1].0 - w[0].0) / per_at(w[0].0))] += 1; } }
    }
    println!("{:<9} {:>6} | strokes/beat human engine | depth human engine | bottom on the beat (±80 ms) human engine", "part", "beats");
    for (k, e) in &tot {
        println!("{:<9} {:>6} |            {:>5.2} {:>5.2}  |      {:>5.0} {:>5.0}  |   {:>4.0}% {:>4.0}%", k, e[0], e[1] / e[0], e[2] / e[0],
            e[3] / e[1].max(1.0), e[4] / e[2].max(1.0), e[5] / e[0] * 100.0, e[6] / e[0] * 100.0);
    }
    let pc = |h: &[usize; 6]| { let s: usize = h.iter().sum(); h.iter().map(|&x| format!("{:>3.0}%", x as f64 / s.max(1) as f64 * 100.0)).collect::<Vec<_>>().join(" ") };
    println!("drop stroke length in beats  ¼ ½ 1 2 4 more\n  human  {}\n  engine {}", pc(&hist_h), pc(&hist_e));
    offs.sort_by(|a, b| a.total_cmp(b));
    if !offs.is_empty() {
        println!("human bottoms vs the beat in drops: median {:.0} ms, 25% {:.0}, 75% {:.0}", offs[offs.len() / 2], offs[offs.len() / 4], offs[offs.len() * 3 / 4]);
    }
}
