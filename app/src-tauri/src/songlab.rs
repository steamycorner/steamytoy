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


// ---------------------------------------------------------------- #50: teaching Classic soft beats (job 039, on a second PC)
// The answer sheet: per music video its sound curves (<id>.snd) and Pro's beat AI's beats (<id>.json, ms). The search tries other
// dials for Classic's ear (rhythm::Ear) and keeps what hears more of the sheet's beats. A third of the songs is never used for
// choosing: the result is also measured on those, so the winner can't just learn these songs by heart. Classic stays AI-free.
//
//   SHEET=<folder> OUT=<folder> [SEARCH_MINUTES=480] <test exe> beat_search --ignored --nocapture --test-threads=1
//   SHEET=<folder> beat_score --ignored --nocapture     (only today's score, a minute)

struct Sheet { id: String, folder: String, env: Envelope, refb: Vec<f64> }

/// the sheet's beats in frames, in Classic's tempo range (68–185 BPM: every second one when faster, one between when slower)
fn sheet_beats(ms: &[f64], n: usize) -> Vec<f64> {
    let mut f: Vec<f64> = ms.iter().map(|x| x / 10.0).filter(|&x| x >= 0.0 && x < n as f64).collect();
    let med = |f: &[f64]| { let mut g: Vec<f64> = f.windows(2).map(|w| w[1] - w[0]).filter(|&d| d < 150.0).collect(); g.sort_by(f64::total_cmp); g.get(g.len() / 2).copied().unwrap_or(0.0) };
    let m = med(&f);
    if m > 0.0 && m < 6000.0 / 185.0 { f = f.iter().step_by(2).copied().collect(); }
    else if m > 6000.0 / 68.0 { f = f.windows(2).flat_map(|w| if w[1] - w[0] < 150.0 { vec![w[0], (w[0] + w[1]) / 2.0] } else { vec![w[0]] }).chain(f.last().copied()).collect(); }
    f
}
fn load_sheet(dir: &Path) -> Vec<Sheet> {
    let mut v = vec![];
    let mut names: Vec<PathBuf> = std::fs::read_dir(dir).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.extension().map(|x| x == "json").unwrap_or(false)).collect()).unwrap_or_default();
    names.sort();
    for j in names {
        let Ok(t) = std::fs::read_to_string(&j) else { continue };
        let Ok(x) = serde_json::from_str::<serde_json::Value>(&t) else { continue };
        let Ok(b) = std::fs::read(j.with_extension("snd")) else { continue };
        let Some(env) = decode(&b) else { continue };
        let ms: Vec<f64> = x["beats"].as_array().map(|a| a.iter().filter_map(|y| y.as_f64()).collect()).unwrap_or_default();
        let refb = sheet_beats(&ms, env.len());
        if refb.len() < 32 || env.bands.len() != BANDS.len() { continue; }   // (Pro's AI heard no beat either: nothing to learn from)
        v.push(Sheet { id: x["id"].as_str().unwrap_or("?").into(), folder: x["folder"].as_str().unwrap_or("").into(), env, refb });
    }
    v
}
/// how many of a's beats have one of b's within ±70 ms (both sorted)
fn matched(a: &[f64], b: &[f64]) -> usize {
    let (mut j, mut n) = (0, 0);
    for &t in a {
        while j < b.len() && b[j] < t - 7.0 { j += 1; }
        if j < b.len() && (b[j] - t).abs() <= 7.0 { n += 1; j += 1; }
    }
    n
}
fn f1(c: &[f64], r: &[f64]) -> f64 {
    if c.is_empty() || r.is_empty() { return 0.0; }
    let m = matched(r, c) as f64; let (p, q) = (m / c.len() as f64, m / r.len() as f64);
    if p + q <= 0.0 { 0.0 } else { 2.0 * p * q / (p + q) }
}
/// one song: the share of the sheet's beats Classic hears (F-measure, ±70 ms). Classic on twice or half the sheet's tempo still
/// counts, a little less (0.8): the script then hits on every second beat, or between them – not wrong, only not the best
fn song_score(c: &[f64], r: &[f64]) -> f64 {
    let exact = f1(c, r);
    let double: Vec<f64> = r.windows(2).flat_map(|w| if w[1] - w[0] < 150.0 { vec![w[0], (w[0] + w[1]) / 2.0] } else { vec![w[0]] }).chain(r.last().copied()).collect();
    let half_a: Vec<f64> = r.iter().step_by(2).copied().collect();
    let half_b: Vec<f64> = r.iter().skip(1).step_by(2).copied().collect();
    let other = f1(c, &double).max(f1(c, &half_a)).max(f1(c, &half_b));
    exact.max(0.8 * other)
}
fn ear_params() -> AutoParams { AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, ..Default::default() } }
/// every song's score with this ear, on all the processor's cores but two (Plex keeps room)
fn scores(songs: &[Sheet], ear: crate::rhythm::Ear) -> Vec<f64> {
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).saturating_sub(2).max(1);
    let next = std::sync::atomic::AtomicUsize::new(0);
    let out = std::sync::Mutex::new(vec![0.0; songs.len()]);
    let p = ear_params();
    std::thread::scope(|s| for _ in 0..threads {
        s.spawn(|| {
            crate::rhythm::set_ear(ear);
            loop {
                let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                if i >= songs.len() { break; }
                let c = crate::rhythm::heard_beats(&songs[i].env, &p);
                out.lock().unwrap()[i] = song_score(&c, &songs[i].refb);
            }
        });
    });
    out.into_inner().unwrap()
}
fn mean(v: &[f64]) -> f64 { if v.is_empty() { 0.0 } else { v.iter().sum::<f64>() / v.len() as f64 } }
fn heard_none(v: &[f64]) -> usize { v.iter().filter(|&&x| x < 0.05).count() }

#[test]
#[ignore]
fn beat_score() {
    let songs = load_sheet(Path::new(&std::env::var("SHEET").expect("SHEET")));
    // EAR = a best.json from the search (or its "ear"): that ear instead of today's
    let ear = std::env::var("EAR").ok().and_then(|f| std::fs::read_to_string(f).ok()).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| serde_json::from_value::<crate::rhythm::Ear>(v.get("ear").cloned().unwrap_or(v)).ok()).unwrap_or(crate::rhythm::Ear::DEFAULT);
    let s = scores(&songs, ear);
    crate::rhythm::set_ear(ear);
    for (x, v) in songs.iter().zip(&s) { println!("{:<16} {:<10} {:.2} · heard {} beats, the sheet has {}", x.id, x.folder, v, crate::rhythm::heard_beats(&x.env, &ear_params()).len(), x.refb.len()); }
    println!("{} songs · Classic today: {:.3} · hears nothing in {}", songs.len(), mean(&s), heard_none(&s));
}

/// (1.54.0) softer ears between today's and the search's best (EAR): the mean, the songs kept aside (SETS = per-song.csv),
/// how many songs get clearly worse than today, and how many hear nothing. Also the best ear with today's bass weights.
#[test]
#[ignore]
fn beat_blend() {
    use crate::rhythm::Ear;
    let songs = load_sheet(Path::new(&std::env::var("SHEET").expect("SHEET")));
    let best: Ear = std::env::var("EAR").ok().and_then(|f| std::fs::read_to_string(f).ok()).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| serde_json::from_value(v.get("ear").cloned().unwrap_or(v)).ok()).expect("EAR");
    let kept: std::collections::HashSet<String> = std::env::var("SETS").ok().and_then(|f| std::fs::read_to_string(f).ok()).map(|t| t.lines()
        .filter(|l| l.contains(",kept aside,")).filter_map(|l| l.split(',').next().map(String::from)).collect()).unwrap_or_default();
    let d = Ear::OLD;
    let mix = |t: f64, bass: bool| { let mut e = d;
        for k in 0..7 { e.w[k] = d.w[k] + t * (best.w[k] - d.w[k]); }
        if bass { e.w[0] = d.w[0]; e.w[1] = d.w[1]; }
        e.loc = (d.loc as f64 + t * (best.loc as f64 - d.loc as f64)).round() as usize;
        e.no_beat = d.no_beat + t * (best.no_beat - d.no_beat); e.jump = d.jump + t * (best.jump - d.jump);
        e.min_comb = d.min_comb + t * (best.min_comb - d.min_comb); e.prior = d.prior + t * (best.prior - d.prior); e };
    let today = scores(&songs, d);
    let kmean = |s: &[f64]| { let v: Vec<f64> = songs.iter().zip(s).filter(|(x, _)| kept.contains(&x.id)).map(|(_, v)| *v).collect(); mean(&v) };
    for (name, e) in [("today", d), ("t .25", mix(0.25, false)), ("t .5", mix(0.5, false)), ("t .75", mix(0.75, false)), ("best", best),
                      ("best+bass", mix(1.0, true)), ("sub 0.2", Ear { w: [0.2, best.w[1], best.w[2], best.w[3], best.w[4], best.w[5], best.w[6]], ..best }), ("sub 0.4", Ear { w: [0.4, best.w[1], best.w[2], best.w[3], best.w[4], best.w[5], best.w[6]], ..best }), ("sub 0.7", Ear { w: [0.7, best.w[1], best.w[2], best.w[3], best.w[4], best.w[5], best.w[6]], ..best }), ("sub 1.4", Ear { w: [1.4, best.w[1], best.w[2], best.w[3], best.w[4], best.w[5], best.w[6]], ..best })] {
        let s = scores(&songs, e);
        let worse: Vec<&str> = songs.iter().zip(s.iter().zip(&today)).filter(|(_, (a, b))| **a < **b - 0.1).map(|(x, _)| x.id.as_str()).collect();
        let better = s.iter().zip(&today).filter(|(a, b)| **a > **b + 0.1).count();
        println!("{name:<11} all {:.3} · kept {:.3} · better {better:>3} · worse {:>2} · none {} · {:?}", mean(&s), kmean(&s), worse.len(), heard_none(&s), e);
    }
}

#[test]
#[ignore]
fn beat_search() {
    use crate::rhythm::Ear;
    let songs = load_sheet(Path::new(&std::env::var("SHEET").expect("SHEET")));
    let out = PathBuf::from(std::env::var("OUT").expect("OUT"));
    let minutes: f64 = std::env::var("SEARCH_MINUTES").ok().and_then(|x| x.parse().ok()).unwrap_or(480.0);
    let stop = out.join("stop.txt");
    assert!(songs.len() >= 20, "only {} songs on the sheet", songs.len());
    // every third song is kept aside (by its id, so the split is the same every run)
    let (train, test): (Vec<&Sheet>, Vec<&Sheet>) = songs.iter().partition(|x| crate::autoscript::fnv(&x.id) % 3 != 0);
    let (train, test): (Vec<Sheet>, Vec<Sheet>) = (train.into_iter().map(|x| Sheet { id: x.id.clone(), folder: x.folder.clone(), env: x.env.clone(), refb: x.refb.clone() }).collect(),
                                                   test.into_iter().map(|x| Sheet { id: x.id.clone(), folder: x.folder.clone(), env: x.env.clone(), refb: x.refb.clone() }).collect());
    let log = |t: String| { println!("{t}"); let _ = std::fs::OpenOptions::new().create(true).append(true).open(out.join("search-log.txt")).and_then(|mut f| { use std::io::Write; writeln!(f, "{t}") }); };
    let t0 = std::time::Instant::now();
    let base = Ear::DEFAULT;
    let (b_tr, b_te) = (scores(&train, base), scores(&test, base));
    log(format!("{} songs ({} to learn from, {} kept aside) · today: {:.3} / {:.3} · hears nothing in {} + {} · one try takes {:.1} s",
        songs.len(), train.len(), test.len(), mean(&b_tr), mean(&b_te), heard_none(&b_tr), heard_none(&b_te), t0.elapsed().as_secs_f64()));
    // the search: change one to three dials a little, keep it when the songs to learn from are heard better (now and then a
    // bigger jump, so it doesn't get stuck); 5 % worse is allowed early on, nothing at the end
    let mut rng: u64 = 0x9E3779B97F4A7C15;
    let mut rnd = move || { rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17; (rng >> 11) as f64 / (1u64 << 53) as f64 };
    let clampe = |mut e: Ear| { for w in e.w.iter_mut() { *w = w.clamp(0.0, 3.0); } e.loc = e.loc.clamp(8, 80); e.no_beat = e.no_beat.clamp(0.02, 0.25);
        e.jump = e.jump.clamp(0.05, 1.0); e.min_comb = e.min_comb.clamp(1.05, 2.0); e.prior = e.prior.clamp(0.0, 0.9); e };
    let (mut cur, mut cur_s) = (base, mean(&b_tr));
    let (mut best, mut best_s) = (base, cur_s);
    let mut tries = 0u64;
    let end = minutes * 60.0;
    while t0.elapsed().as_secs_f64() < end && !stop.exists() {
        tries += 1;
        // first 200 tries anywhere (today's ear sits on a flat spot for soft songs: small steps hear nothing either), then from the best
        if tries == 201 { cur = best; cur_s = best_s; }
        let wide = tries <= 200;
        let big = rnd() < 0.1;
        let mut e = if wide { Ear { w: [0; 7].map(|_| rnd() * 3.0), loc: 8 + (rnd() * 72.0) as usize, no_beat: 0.02 + rnd() * 0.2, jump: 0.05 + rnd() * 0.9, min_comb: 1.05 + rnd() * 0.8, prior: rnd() * 0.9 } } else { cur };
        for _ in 0..if wide { 0 } else { 1 + (rnd() * 3.0) as usize } {
            let g = (rnd() - 0.5) * if big { 1.0 } else { 0.3 };
            match (rnd() * 12.0) as usize {
                k @ 0..=6 => e.w[k] += g * 2.0,
                7 => e.loc = (e.loc as f64 * (1.0 + g)).round() as usize,
                8 => e.no_beat *= 1.0 + g,
                9 => e.jump *= 1.0 + g,
                10 => e.min_comb += g * 0.5,
                _ => e.prior += g,
            }
        }
        let e = clampe(e);
        let s = mean(&scores(&train, e));
        let heat = 0.05 * (1.0 - t0.elapsed().as_secs_f64() / end).max(0.0);
        if !wide && s >= cur_s * (1.0 - heat * rnd()) { cur = e; cur_s = s; }
        if s > best_s + 1e-4 {
            best = e; best_s = s;
            let te = scores(&test, best);
            log(format!("try {tries} · {:.0} min · learn {:.3} · kept aside {:.3} · hears nothing in {} · {:?}", t0.elapsed().as_secs_f64() / 60.0, best_s, mean(&te), heard_none(&te), best));
            let _ = std::fs::write(out.join("best.json"), serde_json::to_string_pretty(&serde_json::json!({ "ear": best, "learn": best_s, "kept_aside": mean(&te),
                "today": { "learn": mean(&b_tr), "kept_aside": mean(&b_te) }, "tries": tries, "minutes": t0.elapsed().as_secs_f64() / 60.0 })).unwrap());
        }
    }
    // the end: every song before and after, and how many got worse
    let (a_tr, a_te) = (scores(&train, best), scores(&test, best));
    let mut csv = String::from("id,folder,set,today,after\n");
    let mut worse = 0;
    for (set, sh, b, a) in [("learn", &train, &b_tr, &a_tr), ("kept aside", &test, &b_te, &a_te)] {
        for i in 0..sh.len() { if a[i] + 0.1 < b[i] { worse += 1; } csv += &format!("{},{},{},{:.3},{:.3}\n", sh[i].id, sh[i].folder, set, b[i], a[i]); }
    }
    let _ = std::fs::write(out.join("per-song.csv"), csv);
    let md = format!("# The search (part 2)\n\n{} tries in {:.0} minutes{}.\n\n| | today | after |\n|---|---|---|\n| songs to learn from ({}) | {:.3} | {:.3} |\n| songs kept aside ({}) | {:.3} | {:.3} |\n| hears no beat at all | {} | {} |\n\nSongs heard clearly worse (by more than 0.1): {}.\nScore: the share of Pro's beats Classic hears (±70 ms; twice or half the tempo counts 0.8). The dials: `best.json`. Every song: `per-song.csv`.\n",
        tries, t0.elapsed().as_secs_f64() / 60.0, if stop.exists() { " (stopped with stop.txt)" } else { "" },
        train.len(), mean(&b_tr), mean(&a_tr), test.len(), mean(&b_te), mean(&a_te), heard_none(&b_tr) + heard_none(&b_te), heard_none(&a_tr) + heard_none(&a_te), worse);
    let _ = std::fs::write(out.join("search-result.md"), &md);
    log(md);
}

/// (1.96.0, TODO 100) What a vibrator does in a stretch: how much of the time it's on, how strong while it's on, hits a second, how long one lasts,
/// and the power a motor gives on average (it needs about 80 ms to follow)
#[derive(Clone, Copy, Debug, Default)]
pub struct Feel { pub on: f64, pub strength: f64, pub hits: f64, pub long: f64, pub power: f64 }
pub fn feel(pts: &[(f64, f64)], from_ms: f64, to_ms: f64) -> Feel {
    let at = |t: f64| -> f64 {
        let i = pts.partition_point(|x| x.0 <= t);
        if i == 0 { return pts.first().map_or(0.0, |x| x.1); }
        let Some(b) = pts.get(i) else { return pts[i - 1].1 };
        let a = pts[i - 1]; a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0).max(1e-6)
    };
    let (mut t, mut motor, mut f, mut n, mut on, mut sum) = ((from_ms - 1000.0).max(0.0), 0.0, Feel::default(), 0.0, 0.0, 0.0);
    let (mut up, mut runs) = (false, 0.0);
    while t < to_ms {
        let v = at(t);
        motor += (v - motor) * (10.0 / 80.0);
        if t >= from_ms {
            n += 1.0; sum += motor;
            if v > 12.0 { on += 1.0; f.strength += v; if !up { runs += 1.0; } }
            up = v > 12.0;
        }
        t += 10.0;
    }
    if n < 1.0 { return f; }
    f.on = on / n; f.strength = if on > 0.0 { f.strength / on } else { 0.0 };
    f.hits = runs / (n / 100.0); f.long = if runs > 0.0 { on * 10.0 / runs } else { 0.0 }; f.power = sum / n;
    f
}

/// (TODO 102) `STEAMYTOY_LIST=list.txt STEAMYTOY_OUT=<dir> cargo test --lib song_dump -- --ignored --nocapture`: what's heard in every song and
/// the scripts written from it (today's defaults, and the user's burn values), one json per clip
#[test]
#[ignore]
fn song_dump() {
    let out = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let list = std::fs::read_to_string(std::env::var("STEAMYTOY_LIST").expect("STEAMYTOY_LIST")).unwrap();
    let dir = out.join(std::env::var("STEAMYTOY_TAG").unwrap_or("now".into())); std::fs::create_dir_all(&dir).unwrap();
    let ff = crate::ffmpeg::find(&crate::store::data_dir()).expect("ffmpeg");
    for (name, video) in list.lines().filter_map(|l| l.split_once('\t')) {
        let snd = out.join(format!("{name}.snd"));
        let env = match std::fs::read(&snd).ok().and_then(|b| decode(&b)) { Some(e) => e, None => match crate::decode::envelope(video, |_| {}) {
            Ok(e) => { std::fs::write(&snd, encode(&e)).unwrap(); e } Err(e) => { println!("FAIL {name}: {e}"); continue } } };
        let beats = crate::beatthis::beats_kept(&out, name, video, &ff).map_err(|e| println!("no beats {name}: {e}")).ok().map(|b| b.0).unwrap_or_default();
        // STEAMYTOY_EYES=0: by the song alone
        let look = if std::env::var("STEAMYTOY_EYES").as_deref() == Ok("0") { None } else { crate::seen::eyes_kept(&out, name, video, &ff, &|| false, &|_, _| {}).map_err(|e| println!("no eyes {name}: {e}")).ok() };
        let base = AutoParams { toy: "vibrate".into(), shape: "rhythm".into(), sensitivity: 1.0, density: 1.0, depth: 1.0, floor: 0.0, evenness: 0.0, freq_lo: 20.0, freq_hi: 200.0, auto_recipe: "auto".into(), beat_ai: !beats.is_empty(), ext_beats: beats, cuts: look.as_ref().map_or(vec![], |l| l.cuts.clone()), look, ..Default::default() };
        let burn = AutoParams { auto_recipe: String::new(), density: 0.6, build_ramp: 0.25, drop_impact: "slam".into(), mix_drop: 1.1, mix_groove: 0.8, progression: 0.7, tail: 0.5, phrasing: true, ..base.clone() };
        // what *Set it for me* may pick: only the middle of the sound
        let mid = AutoParams { freq_lo: 150.0, freq_hi: 2000.0, ..base.clone() };
        let j = serde_json::json!({ "show": base.look.as_ref().map(|l| &l.show), "look": base.look, "own": crate::autoscript::generate_with_note(&env, &AutoParams { beat_ai: false, ext_beats: vec![], ..base.clone() }).0, "mid": crate::autoscript::generate_with_note(&env, &mid).0, "mid_parts": crate::rhythm::heard_json(&env, &mid)["parts"], "heard": crate::rhythm::heard_json(&env, &base), "auto": crate::autoscript::generate_with_note(&env, &base).0, "burn": crate::autoscript::generate_with_note(&env, &burn).0 });
        std::fs::write(dir.join(format!("{name}.json")), j.to_string()).unwrap();
        println!("ok {name}");
    }
}

/// Every drop against the part before it, over many songs: the drop's first 8 s beside the last 8 s of groove or calm in front of it.
/// `STEAMYTOY_LIST=list.txt STEAMYTOY_OUT=<dir> [STEAMYTOY_TAG=before] [STEAMYTOY_BEATS=1: Pro's beat finder] cargo test --release --lib drops_lab -- --ignored --nocapture`
/// The sound and the beats are kept in the folder; every script is written there too (vibrator and stroker), to compare.
#[test]
#[ignore]
fn drops_lab() {
    let out = PathBuf::from(std::env::var("STEAMYTOY_OUT").expect("STEAMYTOY_OUT"));
    let tag = std::env::var("STEAMYTOY_TAG").unwrap_or("now".into());
    let list = std::fs::read_to_string(std::env::var("STEAMYTOY_LIST").expect("STEAMYTOY_LIST")).unwrap();
    let ai = std::env::var("STEAMYTOY_BEATS").is_ok();
    let dir = out.join(&tag); std::fs::create_dir_all(&dir).unwrap();
    let ff = ai.then(|| crate::ffmpeg::find(&crate::store::data_dir()).expect("ffmpeg"));
    let (mut tsv, mut songs, mut none, mut unsure) = (String::from("clip\tsecs\tbpm\trecipe\tdrop_at\tafter\tb_on\tb_str\tb_hits\tb_long\tb_pow\td_on\td_str\td_hits\td_long\td_pow\n"), 0, 0, 0);
    let mut r: Vec<(Feel, Feel)> = vec![];
    for (name, video) in list.lines().filter_map(|l| l.split_once('\t')) {
        let snd = out.join(format!("{name}.snd"));
        let env = match std::fs::read(&snd).ok().and_then(|b| decode(&b)) { Some(e) => e, None => match crate::decode::envelope(video, |_| {}) {
            Ok(e) => { std::fs::write(&snd, encode(&e)).unwrap(); e } Err(e) => { println!("FAIL {name}: {e}"); continue } } };
        let beats = ff.as_ref().and_then(|ff| crate::beatthis::beats_kept(&out, name, video, ff).map_err(|e| println!("no beats {name}: {e}")).ok()).map(|b| b.0).unwrap_or_default();
        let base = AutoParams { shape: "rhythm".into(), sensitivity: 1.0, density: 1.0, depth: 1.0, floor: 0.0, evenness: 0.0, freq_lo: 20.0, freq_hi: 200.0, auto_recipe: "auto".into(), beat_ai: !beats.is_empty(), ext_beats: beats, ..Default::default() };
        let stroke = AutoParams { toy: "stroke".into(), sensitivity: 0.5, density: 0.75, evenness: 0.55, ..base.clone() };
        let (sp, _, _) = crate::autoscript::generate_with_note(&env, &stroke);
        std::fs::write(dir.join(format!("{name}.stroke.json")), serde_json::to_string(&sp).unwrap()).unwrap();
        let (pts, note, map) = crate::autoscript::generate_with_note(&env, &AutoParams { toy: "vibrate".into(), ..base });
        std::fs::write(dir.join(format!("{name}.vibe.json")), serde_json::json!({ "pts": pts, "map": map, "note": note }).to_string()).unwrap();
        songs += 1;
        let Some(map) = map else { unsure += 1; continue };
        let bpm = map.tempos.iter().filter(|t| t.2 > 0.0).max_by(|a, b| (a.1 - a.0).total_cmp(&(b.1 - b.0))).map_or(0.0, |t| t.2);
        let mut any = false;
        for (i, s) in map.sections.iter().enumerate().filter(|x| x.1.0 == "drop" && x.1.2 - x.1.1 >= 4.0) {
            let Some(b) = map.sections[..i].iter().rev().take_while(|x| x.0 != "drop").find(|x| matches!(x.0.as_str(), "groove" | "calm") && x.2 - x.1 >= 3.0) else { continue };
            any = true;
            let beat = if bpm > 0.0 { 60.0 / bpm } else { 0.5 };
            let (x, y) = (feel(&pts, (b.2 - 2.5 * beat - 8.0).max(b.1) * 1000.0, (b.2 - 2.5 * beat) * 1000.0), feel(&pts, s.1 * 1000.0, s.2.min(s.1 + 8.0) * 1000.0));
            tsv += &format!("{name}\t{:.0}\t{bpm:.0}\t{}\t{:.1}\t{}", env.full.len() as f64 / 100.0, map.recipe.as_ref().map_or("", |r| r.0.as_str()), s.1, b.0);
            for f in [x, y] { tsv += &format!("\t{:.2}\t{:.0}\t{:.1}\t{:.0}\t{:.1}", f.on, f.strength, f.hits, f.long, f.power); }
            tsv += "\n"; r.push((x, y));
        }
        if !any { none += 1; }
    }
    std::fs::write(out.join(format!("{tag}.tsv")), &tsv).unwrap();
    let med = |v: Vec<f64>| { let mut v = v; v.sort_by(|a, b| a.total_cmp(b)); v.get(v.len() / 2).copied().unwrap_or(0.0) };
    println!("{tag}: {songs} songs, {unsure} without a steady beat, {none} without a drop after a calmer part, {} drops", r.len());
    for (w, g) in [("before", 0), ("drop  ", 1)] {
        let pick = |f: fn(&Feel) -> f64| med(r.iter().map(|x| f(if g == 0 { &x.0 } else { &x.1 })).collect());
        println!("  {w}  on {:.0} %  strength {:.0}  hits/s {:.1}  a hit {:.0} ms  power {:.0}", pick(|f| f.on) * 100.0, pick(|f| f.strength), pick(|f| f.hits), pick(|f| f.long), pick(|f| f.power));
    }
    let share = |f: &dyn Fn(&(Feel, Feel)) -> bool| 100.0 * r.iter().filter(|x| f(x)).count() as f64 / r.len().max(1) as f64;
    println!("  the drop is weaker than before: {:.0} %  ·  not clearly more (under 1.5×): {:.0} %  ·  power drop/before, middle {:.2}, lowest tenth {:.2}",
        share(&|x| x.1.power <= x.0.power), share(&|x| x.1.power < 1.5 * x.0.power), med(r.iter().map(|x| x.1.power / x.0.power.max(1.0)).collect()),
        { let mut v: Vec<f64> = r.iter().map(|x| x.1.power / x.0.power.max(1.0)).collect(); v.sort_by(|a, b| a.total_cmp(b)); v.get(v.len() / 10).copied().unwrap_or(0.0) });
    println!("  hits a second in the fastest drop: {:.1}", r.iter().map(|x| x.1.hits).fold(0.0, f64::max));
}
