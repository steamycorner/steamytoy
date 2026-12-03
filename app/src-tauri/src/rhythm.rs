//! "On the beat": the steamyscript engine – a script that follows the music's beat and its parts.
//!
//! No AI, no machine learning, nothing uploaded: plain signal analysis of the sound curves on your PC.
//!
//! Music isn't felt sound by sound – it's felt as a steady beat and as parts: a calm intro, a groove, a
//! build-up winding up, a break (or a "pump" where only the bass drops out), and the drop. This finds them:
//!
//! 1. the tempo MAP: per 8 s window how well each tempo (70–180 BPM, with its multiples) explains the drums,
//!    then the most likely path through it – a PMV that switches songs gets a tempo per song
//! 2. per tempo part ONE even beat grid fitted to the kick drum (a tracker following every hit wobbles by up to
//!    ±120 ms and feels out of sync); an edit that shifts the beat gets its own phase
//! 3. the parts: drop (the bass near the loudest the video gets), groove (a beat, less drive), calm (no steady
//!    beat), break / pump, and build-ups – found backwards from each drop where the highs and the drums keep
//!    rising; exact boundaries from the 10 ms data, drops start on a beat
//! 4. the pattern per part: vibrators get a hard hit on every beat in a drop (or the drop's own kick pattern for
//!    trap / half-time songs), medium hits in a groove, rolls that speed up and rise in a build-up, silence in
//!    a break; strokers a fast slam that lands on the beat, waits at the top in a break, speeds up at the end
//!    of a build-up. The biggest drop hits hardest.
//!
//! Without a steady beat anywhere (talking, ambient sound) it says so, and the caller uses "Follow the sound".

use crate::autoscript::{AutoParams, Envelope, BANDS};

const FPS: f64 = 100.0;

#[derive(Clone, Debug, Default)]
pub struct RhythmInfo {
    pub bpm: f64,
    /// beat period in frames (10 ms)
    pub period: f64,
    /// a steady beat was found (otherwise the script isn't used)
    pub confident: bool,
    /// where the drops start (seconds)
    pub drops: Vec<f64>,
    /// the sections: (kind, start s, end s)
    pub sections: Vec<(&'static str, f64, f64)>,
    /// the tempo map: (start s, end s, BPM – 0 = no steady beat there)
    pub tempos: Vec<(f64, f64, f64)>,
    /// the recipe picked by itself ("auto"): (id, why)
    pub recipe: Option<(String, String)>,
}

/// How far below the video's loudest bass (dB) the drive goes from 1 to 0, and the drive that makes a drop.
const DRIVE_RANGE_DB: f64 = 9.0;
const DROP_DRIVE: f64 = 0.55;
/// A build-up rises at least this much (dB of highs + drum busyness) up to the drop.
const BUILD_RISE_DB: f64 = 5.0;
/// How many times better the drums must line up on the grid than at a wrong tempo to count as a steady beat.
const MIN_COMB: f64 = 1.45;
/// The kick decides where the beat sits when its attacks line up at least this well (0…1).
const KICK_CLEAR: f64 = 0.3;
/// A beat shift (an edit) must fit this much better (share of the drums on the beat) to start a new grid piece.
const CUT_GAIN: f64 = 0.15;

/// A break where only the bass drops out: the mids stay within this many dB of the seconds before it.
const PUMP_MID_DROP_DB: f64 = 8.0;

fn db(x: f64) -> f64 {
    10.0 * (x + 1e-12).log10()
}

fn mean_window(v: &[f64], half: usize) -> Vec<f64> {
    let mut pre = vec![0.0; v.len() + 1];
    for (i, x) in v.iter().enumerate() {
        pre[i + 1] = pre[i] + x;
    }
    (0..v.len()).map(|i| {
        let a = i.saturating_sub(half);
        let b = (i + half + 1).min(v.len());
        (pre[b] - pre[a]) / (b - a) as f64
    }).collect()
}

fn percentile(v: &[f64], q: f64) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    s[((s.len() - 1) as f64 * q).round() as usize]
}

/// The onset curve: how strongly the sound rises in each 10 ms frame (spectral flux over the bands, the bass
/// weighted), minus its local mean.
pub(crate) fn onset_curve(env: &Envelope, lo: f64, hi: f64) -> Vec<f64> {
    let n = env.len();
    let mut onset = vec![0.0; n];
    if env.bands.len() == BANDS.len() {
        let bdb: Vec<Vec<f64>> = env.bands.iter().map(|b| b[..n].iter().map(|&x| db(x as f64)).collect()).collect();
        let w = [1.4, 1.4, 1.0, 0.7, 0.6, 0.5, 0.5];
        for i in 1..n {
            onset[i] = (0..7).map(|k| w[k] * (bdb[k][i] - bdb[k][i - 1]).max(0.0)).sum();
        }
    } else {
        let kick: Vec<f64> = env.range_energy(lo, hi, n).iter().map(|&x| db(x)).collect();
        let full: Vec<f64> = env.full[..n].iter().map(|&x| db(x as f64)).collect();
        for i in 1..n {
            onset[i] = (kick[i] - kick[i - 1]).max(0.0) + 0.5 * (full[i] - full[i - 1]).max(0.0);
        }
    }
    let loc = mean_window(&onset, 30);
    (0..n).map(|i| (onset[i] - loc[i]).max(0.0)).collect()
}

/// Beat periods considered: 180 … 70 BPM (in frames).
pub(crate) const MIN_LAG: usize = 33;
pub(crate) const MAX_LAG: usize = 86;

/// How well each beat period (MIN_LAG..=MAX_LAG) explains a stretch of the onset curve: the normalised
/// autocorrelation at the period plus its multiples (a real beat repeats after 2 and 4 beats too – a
/// half or double tempo doesn't line up as well), weighted towards ~120 BPM like a listener would.
pub(crate) fn beat_scores(ons: &[f64]) -> Vec<f64> {
    let n = ons.len();
    let m = ons.iter().sum::<f64>() / n.max(1) as f64;
    let s: Vec<f64> = ons.iter().map(|x| x - m).collect();
    let var = s.iter().map(|x| x * x).sum::<f64>() / n.max(1) as f64;
    let max_lag = (MAX_LAG * 4).min(n.saturating_sub(100));
    let ac: Vec<f64> = (0..=max_lag).map(|lag| {
        if lag == 0 || var <= 0.0 { return 0.0; }
        (0..n - lag).map(|i| s[i] * s[i + lag]).sum::<f64>() / (n - lag) as f64 / var
    }).collect();
    let at = |l: f64| -> f64 {
        // linear between frames, so 2× and 4× of a fractional period land right
        let i = l.floor() as usize;
        if i + 1 >= ac.len() { return 0.0; }
        let f = l - i as f64;
        ac[i] * (1.0 - f) + ac[i + 1] * f
    };
    (MIN_LAG..=MAX_LAG).map(|lag| {
        let l = lag as f64;
        // the best of the neighbouring half-frames (the true period is rarely a whole frame)
        let best = |l: f64| at(l - 0.5).max(at(l)).max(at(l + 0.5));
        let harm = best(l) + 0.6 * best(2.0 * l) + 0.4 * best(4.0 * l) + 0.25 * best(1.5 * l).min(0.0);
        let bpm = 6000.0 / l;
        let prior = (-0.5 * ((bpm / 120.0).log2() / 0.9).powi(2)).exp();
        harm / 2.0 * (0.6 + 0.4 * prior)
    }).collect()
}

const WIN: usize = 800; // 8 s windows for the tempo map …
const HOP: usize = 200; // … every 2 s
const NO_BEAT: f64 = 0.12; // a window scoring below this has no real beat
const JUMP: f64 = 0.35; // what a tempo change costs in the tempo map

fn argmax(v: &[f64]) -> (usize, f64) {
    v.iter().enumerate().fold((0, f64::MIN), |b, (i, &x)| if x > b.1 { (i, x) } else { b })
}

/// The tempo over time. Per 8 s window the beat scores, then the most likely path through them (Viterbi):
/// a tempo change costs something, so the tempo only changes where the music really does (a PMV switching
/// to the next song) – not for a fill that makes half or double the tempo look good for a moment.
/// Returns (start, end, period in frames – 0 = no steady beat there).
fn tempo_map(ons: &[f64]) -> Vec<(usize, usize, f64)> {
    let n = ons.len();
    let mut starts: Vec<usize> = (0..).map(|k| k * HOP).take_while(|&s| s + WIN <= n).collect();
    if starts.is_empty() {
        starts.push(0);
    } else if *starts.last().unwrap() + WIN < n {
        starts.push(n - WIN);
    }
    let scores: Vec<Vec<f64>> = starts.iter().map(|&s| beat_scores(&ons[s..(s + WIN).min(n)])).collect();
    let l = MAX_LAG - MIN_LAG + 1; // states 0..l = periods, l = no beat
    let em = |w: usize, s: usize| if s == l { NO_BEAT } else { scores[w][s] };
    let mut acc: Vec<f64> = (0..=l).map(|s| em(0, s)).collect();
    let mut back: Vec<Vec<usize>> = vec![vec![0; l + 1]; starts.len()];
    for w in 1..starts.len() {
        let (bi, bv) = argmax(&acc);
        let mut next = vec![0.0; l + 1];
        for s in 0..=l {
            let mut best = (s, acc[s]);
            let mut consider = |p: usize, v: f64| if v > best.1 { best = (p, v) };
            consider(bi, bv - JUMP);
            if s < l {
                if s > 0 { consider(s - 1, acc[s - 1] - 0.03); }
                if s + 1 < l { consider(s + 1, acc[s + 1] - 0.03); }
            }
            next[s] = best.1 + em(w, s);
            back[w][s] = best.0;
        }
        acc = next;
    }
    let mut path = vec![0; starts.len()];
    path[starts.len() - 1] = argmax(&acc).0;
    for w in (1..starts.len()).rev() {
        path[w - 1] = back[w][path[w]];
    }
    // runs of (nearly) the same period
    let center = |w: usize| (starts[w] + WIN / 2).min(n);
    let same = |a: usize, b: usize| a == b || (a < l && b < l && a.abs_diff(b) <= 1);
    let mut out = vec![];
    let mut w0 = 0;
    for w in 1..=starts.len() {
        if w == starts.len() || !same(path[w], path[w - 1]) {
            let a = if w0 == 0 { 0 } else { (center(w0 - 1) + center(w0)) / 2 };
            let b = if w == starts.len() { n } else { (center(w - 1) + center(w)) / 2 };
            let period = if path[w0] == l {
                0.0
            } else {
                // the period from all the run's windows together, to a fraction of a frame
                let mut sum = vec![0.0; l];
                for sc in &scores[w0..w] {
                    for (k, x) in sc.iter().enumerate() { sum[k] += x; }
                }
                let lo = path[w0..w].iter().min().unwrap().saturating_sub(1);
                let hi = (*path[w0..w].iter().max().unwrap() + 1).min(l - 1);
                let k = (lo..=hi).max_by(|&x, &y| sum[x].total_cmp(&sum[y])).unwrap();
                let (pa, pb, pc) = (sum[k.saturating_sub(1)], sum[k], sum[(k + 1).min(l - 1)]);
                let d = pa - 2.0 * pb + pc;
                let off = if d.abs() > 1e-12 && k > 0 && k + 1 < l { (0.5 * (pa - pc) / d).clamp(-0.5, 0.5) } else { 0.0 };
                (k + MIN_LAG) as f64 + off
            };
            out.push((a, b, period));
            w0 = w;
        }
    }
    out
}

/// The size and angle of the onset curve's component at period p over [a, b): how strongly the drums line up
/// on a grid of that period, and where (x, y, total weight).
fn comb_at(w: &[f64], a: usize, b: usize, p: f64) -> (f64, f64, f64) {
    let tau = std::f64::consts::TAU;
    let (mut x, mut y, mut t) = (0.0, 0.0, 0.0);
    for i in a..b {
        if w[i] > 0.0 {
            let ang = tau * i as f64 / p;
            x += w[i] * ang.cos();
            y += w[i] * ang.sin();
            t += w[i];
        }
    }
    (x, y, t)
}

/// The beat grid of one tempo part from ALL the drums at once (kicks that don't land on every beat – hip-hop,
/// trap – can't throw it off; snares and hats count too). Measured in 12 s windows, so an edit that shifts
/// the beat doesn't cancel it out: the period is the one the windows agree on best, then windows whose phase
/// jumps start a new piece (boundary found exactly), and each piece gets its own even grid.
/// Returns (period, how many times stronger than at a wrong tempo, pieces as (start frame, phase)).
fn comb_grid(w: &[f64], wk: &[f64], a: usize, b: usize, period0: f64) -> (f64, f64, Vec<(usize, f64)>) {
    let tau = std::f64::consts::TAU;
    const L: usize = 1200;
    const H: usize = 600;
    let mut wins: Vec<(usize, usize)> = vec![];
    let mut s = a;
    loop {
        let e = (s + L).min(b);
        wins.push((s, e));
        if e >= b { break; }
        s += H;
        if b - s < L / 2 { let last = wins.last_mut().unwrap(); last.1 = b; break; }
    }
    let strength = |p: f64| -> f64 {
        let (mut num, mut den) = (0.0, 0.0);
        for &(s, e) in &wins {
            let (x, y, t) = comb_at(w, s, e, p);
            num += (x * x + y * y).sqrt();
            den += t;
        }
        if den > 0.0 { num / den } else { 0.0 }
    };
    let mut best = (period0, 0.0);
    let mut p = period0 - 0.8;
    while p <= period0 + 0.8 {
        let r = strength(p);
        if r > best.1 { best = (p, r); }
        p += 0.02;
    }
    let (period, r0) = best;
    // how much it stands out: compared with the same measure at tempos that are clearly wrong (noise and
    // a busy mix line up a bit at any period – a real beat lines up far better at its own)
    let off: Vec<f64> = [0.83, 0.89, 0.94, 1.06, 1.12, 1.19].iter().map(|f| strength(period * f)).collect();
    let base = off.iter().sum::<f64>() / off.len() as f64;
    let r = if base > 0.0 { r0 / base } else { 0.0 };
    // the phase of each window, and where it jumps. The phase comes from the KICK where it's clear (it's what
    // you feel as the beat – the hats and snares between the kicks would pull the grid onto the off-beat),
    // from all the drums where it isn't
    let phase_of = |s: usize, e: usize, p: f64| {
        let (x, y, t) = comb_at(wk, s, e, p);
        let (x, y) = if t > 0.0 && (x * x + y * y).sqrt() / t >= KICK_CLEAR { (x, y) } else { let (x, y, _) = comb_at(w, s, e, p); (x, y) };
        (y.atan2(x) / tau * p).rem_euclid(p)
    };
    let wrap = |d: f64| { let d = d.rem_euclid(period); if d > period / 2.0 { d - period } else { d } };
    let phases: Vec<f64> = wins.iter().map(|&(s, e)| phase_of(s, e, period)).collect();
    // how well a stretch fits a grid with that phase (kick weighted) – the share of its weight that's on the beat
    let fit_share = |s: usize, e: usize, ph: f64| -> f64 {
        let (mut num, mut den) = (0.0, 0.0);
        for i in s..e {
            let wt = wk[i] + 0.3 * w[i];
            num += wt * (tau * (i as f64 - ph) / period).cos();
            den += wt;
        }
        if den > 0.0 { num / den } else { 0.0 }
    };
    let mut cuts: Vec<usize> = vec![a];
    let mut cur = phases[0];
    for k in 1..wins.len() {
        // a jump only counts if the new phase fits clearly better – here and in the next window too (where
        // 8th notes play evenly, the phase of one window can flip by half a beat without any edit)
        let (s, e) = wins[k];
        let better = |s: usize, e: usize| fit_share(s, e, phases[k]) - fit_share(s, e, cur) >= CUT_GAIN;
        let holds = wins.get(k + 1).map(|&(s2, e2)| better(s2, e2)).unwrap_or(true);
        if wrap(phases[k] - cur).abs() > 4.0 && better(s, e) && holds {
            // the exact spot: before it the drums fit the old grid, after it the new one
            let (pa, pb) = (cur, phases[k]);
            cur = pb;
            let lo = wins[k].0.max(*cuts.last().unwrap() + 1);
            let hi = wins[k - 1].1.min(b);
            if lo >= hi { cuts.push(wins[k].0); continue; }
            let fit = |i: usize, ph: f64| (wk[i] + 0.3 * w[i]) * (tau * (i as f64 - ph) / period).cos();
            let mut acc = 0.0;
            let mut best = (lo, f64::MIN);
            // score(c) = Σ_{lo..c} fit_old + Σ_{c..hi} fit_new = const + Σ_{lo..c} (fit_old - fit_new)
            for c in lo..hi {
                if acc > best.1 { best = (c, acc); }
                acc += fit(c, pa) - fit(c, pb);
            }
            cuts.push(best.0);
        }
    }
    // each piece: its own fine period and phase (no edit inside it, so one long fit is exact)
    let mut pieces = vec![];
    for (k, &c) in cuts.iter().enumerate() {
        let e = cuts.get(k + 1).copied().unwrap_or(b);
        let mut bp = (period, 0.0);
        let mut q = period - 0.2;
        while q <= period + 0.2 {
            let (x, y, t) = comb_at(w, c, e, q);
            let rr = if t > 0.0 { (x * x + y * y).sqrt() / t } else { 0.0 };
            if rr > bp.1 { bp = (q, rr); }
            q += 0.01;
        }
        pieces.push((c, phase_of(c, e, bp.0), bp.0));
    }
    // pieces as (start, phase) on the part's period – the fine period only moves the phase to the piece's middle
    let pieces = pieces.into_iter().map(|(c, ph, q)| {
        let e = cuts.iter().find(|&&x| x > c).copied().unwrap_or(b);
        let mid = (c + e) as f64 / 2.0;
        // the beat nearest the middle on the fine grid, as the phase of the part's grid
        let k = ((mid - ph) / q).round();
        (c, (ph + k * q).rem_euclid(period))
    }).collect();
    (period, r, pieces)
}

/// Where the beat sits in [s, e) according to the kick drum – the way that was checked by ear: the circular
/// mean of the kick attacks, then the mean offset of those within 60 ms of it. None when the kicks don't
/// settle it (too few, or not on a steady grid – syncopated trap kicks).
fn kick_phase(att: &[f64], s: usize, e: usize, period: f64) -> Option<f64> {
    let tau = std::f64::consts::TAU;
    let v: Vec<f64> = att[att.partition_point(|&t| t < s as f64)..att.partition_point(|&t| t < e as f64)].to_vec();
    if v.len() < 8 {
        return None;
    }
    let (sx, sy) = v.iter().fold((0.0, 0.0), |(x, y), &t| (x + (tau * t / period).cos(), y + (tau * t / period).sin()));
    let ph = (sy.atan2(sx) / tau * period).rem_euclid(period);
    let near: Vec<f64> = v.iter().map(|&t| { let d = (t - ph).rem_euclid(period); if d > period / 2.0 { d - period } else { d } }).filter(|d| d.abs() <= 6.0).collect();
    if (near.len() as f64) < 0.3 * v.len() as f64 || near.len() < 6 {
        return None;
    }
    Some((ph + near.iter().sum::<f64>() / near.len() as f64).rem_euclid(period))
}

/// The exact period and phase of a grid over [s, e): a line through the kick attacks near it (a few rounds,
/// attacks further than 60 ms off left out). None with too few kicks or when the fit runs away.
fn refine(att: &[f64], s: usize, e: usize, period: f64, phase: f64) -> Option<(f64, f64)> {
    let v = &att[att.partition_point(|&t| t < s as f64)..att.partition_point(|&t| t < e as f64)];
    let (mut p, mut t0) = (period, phase);
    let mut ok = false;
    for _ in 0..6 {
        let pts: Vec<(f64, f64)> = v.iter().filter_map(|&t| {
            let k = ((t - t0) / p).round();
            ((t - (t0 + k * p)).abs() <= 6.0).then_some((k, t))
        }).collect();
        if pts.len() < 12 { break; }
        let mk = pts.iter().map(|x| x.0).sum::<f64>() / pts.len() as f64;
        let mt = pts.iter().map(|x| x.1).sum::<f64>() / pts.len() as f64;
        let den: f64 = pts.iter().map(|x| (x.0 - mk).powi(2)).sum();
        if den <= 0.0 { break; }
        let np = pts.iter().map(|x| (x.0 - mk) * (x.1 - mt)).sum::<f64>() / den;
        if !(np > 0.0 && (np / period - 1.0).abs() < 0.015) { break; }
        p = np;
        t0 = mt - p * mk;
        ok = true;
    }
    ok.then_some((p, t0))
}

/// The tempo map can pick half, double, or 2/3 of the real tempo where the drums are syncopated (a trap
/// beat repeats every 2 beats). Of those, keep the one the drums really line up on (comb_grid), with a
/// gentle preference for the usual tempos – and only switch when it's clearly better.
fn best_octave(w: &[f64], wk: &[f64], a: usize, b: usize, period0: f64) -> (f64, f64, Vec<(usize, f64)>) {
    let prior = |p: f64| { let bpm = 6000.0 / p; (-0.5 * ((bpm / 120.0).log2() / 1.1).powi(2)).exp().sqrt() };
    let first = comb_grid(w, wk, a, b, period0);
    let mut best = (first.1 * prior(first.0), first);
    for f in [0.5, 2.0, 2.0 / 3.0, 1.5] {
        let p = period0 * f;
        let bpm = 6000.0 / p;
        if !(68.0..=185.0).contains(&bpm) { continue; }
        let c = comb_grid(w, wk, a, b, p);
        let sc = c.1 * prior(c.0);
        if sc > best.0 * 1.15 { best = (sc, c); }
    }
    best.1
}

/// Analyse the music: tempo map, beat grid, sections. None if the envelope is too short.
/// 1.4.9 – the sound check: how much of the video has a steady beat (the tempo map's parts with a tempo), its main tempo,
/// its length (s), silent? – (share 0…1, BPM, seconds, silent)
pub fn beat_share(env: &Envelope) -> (f64, f64, f64, bool) {
    let seconds = env.len() as f64 / 100.0;
    if crate::autoscript::is_silent(env) { return (0.0, 0.0, seconds, true); }
    let p = AutoParams { shape: "rhythm".into(), ..Default::default() };
    let Some((info, _)) = analyse(env, &p) else { return (0.0, 0.0, seconds, false) };
    let (mut beat, mut best) = (0.0, (0.0, 0.0));
    for (a, b, bpm) in &info.tempos {
        let d = (b - a).max(0.0);
        if *bpm > 0.0 { beat += d; if d > best.0 { best = (d, *bpm); } }
    }
    (if seconds > 0.0 { (beat / seconds).clamp(0.0, 1.0) } else { 0.0 }, best.1, seconds, false)
}
#[cfg(test)]
mod beat_share_check {
    /// dev check: STEAMY_SOUNDS="<video>|<video>…" cargo test --lib beat_share_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn beat_share_real() {
        let Ok(list) = std::env::var("STEAMY_SOUNDS") else { return };
        for v in list.split('|').filter(|s| !s.trim().is_empty()) {
            match crate::decode::envelope(v.trim(), |_| {}) {
                Ok(env) => { let (sh, bpm, s, silent) = super::beat_share(&env);
                    println!("{:>4.0} % steady beat · {:>5.1} BPM · {:>6.1} s · silent {} · {}", sh * 100.0, bpm, s, silent, std::path::Path::new(v).file_name().unwrap().to_string_lossy()); }
                Err(e) => println!("couldn't read {v}: {e}"),
            }
        }
    }
}

pub fn analyse(env: &Envelope, p: &AutoParams) -> Option<(RhythmInfo, Analysis)> {
    let n = env.len();
    if n < 600 {
        return None;
    }
    let banded = env.bands.len() == BANDS.len();
    // "the kick": the chosen frequency range (default bass + kick), and the bass for the energy
    // (levels are averaged as energy and only then turned into dB – averaging dB values makes every short
    // gap between two drum hits look like silence)
    let kick_e = env.range_energy(p.freq_lo, p.freq_hi, n);
    let bass_e = env.range_energy(20.0, 250.0, n);
    let full_e: Vec<f64> = env.full[..n].iter().map(|&x| x as f64).collect();
    let hi_e = if banded { env.range_energy(500.0, 4000.0, n) } else { full_e.clone() };
    let kick: Vec<f64> = kick_e.iter().map(|&x| db(x)).collect();
    let level = |e: &[f64], half: usize| -> Vec<f64> { mean_window(e, half).into_iter().map(db).collect() };
    let ons = onset_curve(env, p.freq_lo, p.freq_hi);

    // 1. the tempo map, then per tempo part ONE even grid fitted to the kick drum (pieces where an edit
    //    shifted the beat get their own phase)
    let rise: Vec<f64> = (0..n).map(|i| if i == 0 { 0.0 } else { kick[i] - kick[i - 1] }).collect();
    let is_att = |i: usize| i >= 3 && i + 3 < n && rise[i] > 2.0 && (i - 3..=i + 3).all(|j| rise[i] >= rise[j]);
    let att: Vec<f64> = (0..n).filter(|&i| is_att(i)).map(|i| i as f64).collect();
    let th = ons.iter().cloned().fold(0.0, f64::max) * 0.12;
    let is_peak = |i: usize| i > 0 && i + 1 < n && ons[i] > th && ons[i] >= ons[i - 1] && ons[i] > ons[i + 1];
    let peaks: Vec<f64> = (0..n).filter(|&i| is_peak(i)).map(|i| i as f64).collect();
    // the kicks in the strong parts (bass near its loudest) say best where the beat sits
    let bs_early = level(&bass_e, 100);
    let bs_top = percentile(&bs_early, 0.9);
    let strong_att: Vec<f64> = att.iter().copied().filter(|&t| bs_early[t as usize] >= bs_top - DRIVE_RANGE_DB * 0.5).collect();
    // what the grid is fitted to: every onset, the kick's rises on top
    let comb_w: Vec<f64> = (0..n).map(|i| ons[i] + 0.5 * rise[i].max(0.0)).collect();
    // … and the kick alone, for where the beat sits: its attacks, weighted by how hard they rise
    let kick_w: Vec<f64> = (0..n).map(|i| if is_att(i) { rise[i] } else { 0.0 }).collect();
    let mut parts: Vec<TempoPart> = vec![];
    for (a, b, period0) in tempo_map(&ons) {
        let mut part = TempoPart { start: a, end: b, period: period0, beat: false, pieces: vec![] };
        if period0 > 0.0 {
            let (period, strength, pieces) = best_octave(&comb_w, &kick_w, a, b, period0);
            if strength >= MIN_COMB {
                part.period = period;
                part.beat = true;
                // where each piece's beat sits: from the kick (strong parts first), else from all the drums;
                // pieces that end up on the same grid are one piece again
                let wrap = |d: f64| { let d = d.rem_euclid(period); if d > period / 2.0 { d - period } else { d } };
                let mut kp: Vec<(usize, f64)> = vec![];
                for (k, &(st, ph)) in pieces.iter().enumerate() {
                    let e = pieces.get(k + 1).map(|x| x.0).unwrap_or(b);
                    let ph = kick_phase(&strong_att, st, e, period).or_else(|| kick_phase(&att, st, e, period)).unwrap_or(ph);
                    match kp.last() {
                        Some(&(_, last)) if wrap(ph - last).abs() <= 4.0 => {}
                        _ => kp.push((st, ph)),
                    }
                }
                // a merged piece: its exact tempo and phase from all of its kicks together (a line through them –
                // a tempo off by 0.1 % drifts by a third of a second over a song)
                let pieces: Vec<(usize, f64, f64)> = kp.iter().enumerate().map(|(k, &(st, ph))| {
                    let e = kp.get(k + 1).map(|x| x.0).unwrap_or(b);
                    let ph = kick_phase(&strong_att, st, e, period).or_else(|| kick_phase(&att, st, e, period)).unwrap_or(ph);
                    let (q, ph) = refine(&strong_att, st, e, period, ph).or_else(|| refine(&att, st, e, period, ph)).unwrap_or((period, ph));
                    (st, ph, q)
                }).collect();
                // The broadband attack marks the real moment of a hit (the kick through a narrow low band lags
                // behind, about 80 ms): per piece, shift the grid to where those attacks sit near each beat.
                part.pieces = pieces.iter().enumerate().map(|(k, &(st, ph, q))| {
                    let e = pieces.get(k + 1).map(|x| x.0).unwrap_or(b);
                    let (mut sum, mut wsum) = (0.0, 0.0);
                    let mut t = ph + ((st as f64 - ph) / q).ceil() * q;
                    while t < e as f64 {
                        let c = t.round() as i64;
                        if let Some(j) = (c - 12..=c + 4).filter(|&j| j > 0 && (j as usize) < n).max_by(|&x, &y| ons[x as usize].total_cmp(&ons[y as usize])) {
                            let w = ons[j as usize];
                            if w > 0.0 { sum += w * (j as f64 - t); wsum += w; }
                        }
                        t += q;
                    }
                    let shift = if wsum > 0.0 { (sum / wsum).clamp(-12.0, 4.0) } else { 0.0 };
                    (st, ph + shift, q)
                }).collect();
            }
        }
        parts.push(part);
    }
    // neighbours with the same tempo and no edit between them are one part
    let mut beats: Vec<f64> = vec![];
    let mut beat_part: Vec<usize> = vec![];
    for (pi, part) in parts.iter().enumerate() {
        if !part.beat { continue; }
        for (k, &(s, ph, q)) in part.pieces.iter().enumerate() {
            let e = part.pieces.get(k + 1).map(|x| x.0).unwrap_or(part.end);
            let mut t = ph + ((s as f64 - ph) / q).ceil() * q;
            while t < e as f64 {
                // a new grid right after an old beat: no double hit
                if beats.last().map(|&l| t - l >= q * 0.55).unwrap_or(true) {
                    beats.push(t);
                    beat_part.push(pi);
                }
                t += q;
            }
        }
    }
    let has_beat: Vec<bool> = {
        let mut v = vec![false; n];
        for part in parts.iter().filter(|x| x.beat) { for x in &mut v[part.start..part.end] { *x = true; } }
        v
    };
    // steamytoy Pro ("Beats from the AI"): Beat This!'s beats are the grid – it keeps up with tempo changes and finds
    // the beat where the grid above gives up. Where there's a beat: between two of them less than 1.5 s apart.
    let ext = ext_beats(p, n);
    let (beats, has_beat) = match &ext {
        Some(e) => (e.clone(), { let mut v = vec![false; n]; for w in e.windows(2) { if w[1] - w[0] < 150.0 { for x in &mut v[w[0] as usize..(w[1] as usize).min(n)] { *x = true; } } } v }),
        None => (beats, has_beat),
    };

    // 2. sections (rough, per frame): breaks (the music drops out), the drive (how close the bass is to the
    //    loudest the video gets), and whether there's a beat at all
    let bs = level(&bass_e, 100);
    let beat_bs: Vec<f64> = (0..n).filter(|&i| has_beat[i]).map(|i| bs[i]).collect();
    let top = percentile(if beat_bs.len() > 200 { &beat_bs } else { &bs }, 0.9);
    let drive: Vec<f64> = bs.iter().map(|x| ((x - (top - DRIVE_RANGE_DB)) / DRIVE_RANGE_DB).clamp(0.0, 1.0)).collect();
    let fd = level(&full_e, 15);
    let loud = percentile(&fd, 0.90);
    let around = mean_window(&fd, 400); // the level of the surrounding ±4 s
    let silent: Vec<bool> = (0..n).map(|i| fd[i] < loud - 14.0 && fd[i] < around[i] - 6.0).collect();
    let kind_at = |i: usize| -> &'static str {
        if silent[i] { "break" } else if !has_beat[i] { "calm" } else if drive[i] >= DROP_DRIVE { "drop" } else { "groove" }
    };
    // merge into runs of at least 2 s (breaks may be shorter)
    let mut runs: Vec<(&'static str, usize, usize)> = vec![];
    let mut start = 0;
    for i in 1..=n {
        if i == n || kind_at(i) != kind_at(start) {
            let k = kind_at(start);
            match runs.last_mut() {
                Some(last) if last.0 == k || (i - start < 200 && k != "break") => last.2 = i,
                _ => runs.push((k, start, i)),
            }
            start = i;
        }
    }
    // a "break" is the music stopping for a moment – a long quiet stretch is just calm
    for r in runs.iter_mut() {
        if r.0 == "break" && r.2 - r.1 > 600 {
            r.0 = "calm";
        }
    }
    let mut merged = merge_same(runs);
    // exact boundaries: the jump in the 10 ms data near each rough boundary; drops start on a beat
    let fk = level(&kick_e, 4);
    let ff = level(&full_e, 4);
    let jump = |j: usize, d: f64| -> f64 {
        if j < 6 || j + 6 >= n { return 0.0; }
        d * ((fk[j + 6] - fk[j - 6]) + 0.5 * (ff[j + 6] - ff[j - 6]))
    };
    for idx in 1..merged.len() {
        let (pa, b, ce) = (merged[idx - 1].1, merged[idx].1, merged[idx].2);
        let (lo, hi, dir) = match merged[idx].0 {
            "drop" => (b.saturating_sub(200).max(pa + 1), (b + 60).min(ce.saturating_sub(1)), 1.0),
            "break" => (b.saturating_sub(150).max(pa + 1), (b + 100).min(ce.saturating_sub(1)), -1.0),
            _ => continue,
        };
        if lo >= hi {
            continue;
        }
        let mut best = (lo..hi).max_by(|&x, &y| jump(x, dir).total_cmp(&jump(y, dir))).unwrap_or(b);
        if merged[idx].0 == "drop" {
            if let Some(nb) = beats.iter().map(|&g| g.round() as usize).min_by_key(|&g| g.abs_diff(best)) {
                if nb.abs_diff(best) <= 8 && nb > pa && nb < ce {
                    best = nb;
                }
            }
        }
        merged[idx - 1].2 = best;
        merged[idx].1 = best;
    }
    // a break where the mids keep playing isn't silence: only the bass dropped out – "pump" (the beat goes on, softer)
    let mid_e = env.range_energy(300.0, 3000.0, n);
    let mean_db = |a: usize, b: usize| -> f64 { if b <= a { return -120.0; } db(mid_e[a..b].iter().sum::<f64>() / (b - a) as f64) };
    for r in merged.iter_mut() {
        if r.0 == "break" && r.2 > r.1 + 20 {
            let inside = mean_db(r.1, r.2);
            let before = mean_db(r.1.saturating_sub(400), r.1);
            if inside > -90.0 && inside >= before - PUMP_MID_DROP_DB {
                r.0 = "pump";
            }
        }
    }

    // 3. build-ups: the stretch before a drop where the music winds up – the highs get louder and the drums
    //    busier (snare rolls going from quarters to 16ths, risers). Found per beat, backwards from each drop.
    let beat_ix = |f: usize| beats.partition_point(|&b| b < f as f64);
    let tension: Vec<f64> = (0..beats.len()).map(|k| {
        let a = beats[k].round() as usize;
        let e = beats.get(k + 1).map(|&x| x.round() as usize).unwrap_or(a + 40).min(n);
        if e <= a { return f64::MIN; }
        let hi = db(hi_e[a..e].iter().sum::<f64>() / (e - a) as f64);
        let hits = peaks[peaks.partition_point(|&t| t < a as f64)..peaks.partition_point(|&t| t < e as f64)].len();
        hi + 4.0 * (1.0 + hits as f64).log2()
    }).collect();
    let mut builds: Vec<(usize, usize)> = vec![];
    for idx in 1..merged.len() {
        if merged[idx].0 != "drop" || merged[idx - 1].0 == "drop" {
            continue;
        }
        // the build-up ends where the drop starts – or where the pause right before it starts
        let end_f = if matches!(merged[idx - 1].0, "break" | "pump") { merged[idx - 1].1 } else { merged[idx].1 };
        let floor_f = merged[..idx].iter().rev().find(|r| r.0 == "drop").map(|r| r.2).unwrap_or(0);
        let e = beat_ix(end_f);
        let earliest = beat_ix(floor_f);
        let mut best: Option<usize> = None;
        let mut len = 8;
        while len <= 64 && e >= len && e - len >= earliest {
            let ys = &tension[e - len..e];
            if ys.iter().all(|y| y.is_finite()) {
                let (slope, r) = regression(ys);
                if slope * len as f64 >= BUILD_RISE_DB && r >= 0.45 {
                    best = Some(len);
                }
            }
            len += 4;
        }
        if let Some(len) = best {
            builds.push((beats[e - len].round() as usize, end_f));
        }
    }
    let mut sections = merged;
    for &(a, b) in &builds {
        sections = overlay(&sections, a, b, "build-up", &["groove", "calm"]);
    }
    let sections = merge_same(sections);

    // how hard each drop is compared with the loudest (the biggest drop hits hardest) and whether its kick
    // plays on every beat (four to the floor) or in its own pattern (trap, dubstep, half time …)
    let mut drops: Vec<DropInfo> = sections.iter().filter(|s| s.0 == "drop").map(|s| {
        let lvl = db(bass_e[s.1..s.2].iter().sum::<f64>() / (s.2 - s.1).max(1) as f64);
        let ks = &beats[beat_ix(s.1)..beat_ix(s.2)];
        let on = ks.iter().filter(|&&b| { let j = att.partition_point(|&t| t < b - 4.0); att.get(j).map(|&t| t <= b + 4.0).unwrap_or(false) }).count();
        DropInfo { start: s.1, power: lvl, on_beat: if ks.is_empty() { 1.0 } else { on as f64 / ks.len() as f64 } }
    }).collect();
    let loudest = drops.iter().map(|d| d.power).fold(f64::MIN, f64::max);
    for d in drops.iter_mut() { d.power = (1.0 + (d.power - loudest) / 10.0).clamp(0.8, 1.0); }

    let covered = has_beat.iter().filter(|&&x| x).count() as f64 / n as f64;
    let main = parts.iter().filter(|x| x.beat).max_by_key(|x| x.end - x.start);
    let confident = covered >= 0.15 && beats.len() >= 16;
    // (Beat This!: the tempo from its beats)
    let ext_per = ext.as_ref().map(|e| { let mut iv: Vec<f64> = e.windows(2).map(|w| w[1] - w[0]).filter(|&d| d < 150.0).collect(); iv.sort_by(|a, b| a.total_cmp(b)); iv.get(iv.len() / 2).copied().unwrap_or(50.0) });
    let info = RhythmInfo {
        bpm: ext_per.map(|q| 60.0 * FPS / q).unwrap_or_else(|| main.map(|x| 60.0 * FPS / x.period).unwrap_or(0.0)),
        period: ext_per.unwrap_or_else(|| main.map(|x| x.period).unwrap_or(0.0)),
        confident,
        drops: sections.iter().filter(|r| r.0 == "drop").map(|r| r.1 as f64 / FPS).collect(),
        sections: sections.iter().map(|r| (r.0, r.1 as f64 / FPS, r.2 as f64 / FPS)).collect(),
        tempos: tempo_summary(&parts),
        recipe: None,
    };
    let periods: Vec<f64> = match &ext {
        // each beat's period: the gap to its neighbours (the shorter one, a pause between songs isn't a period)
        Some(e) => (0..e.len()).map(|k| {
            let a = if k > 0 { e[k] - e[k - 1] } else { f64::MAX };
            let b = if k + 1 < e.len() { e[k + 1] - e[k] } else { f64::MAX };
            let q = a.min(b); if q < 150.0 { q } else { ext_per.unwrap_or(50.0) }
        }).collect(),
        None => beat_part.iter().map(|&pi| parts[pi].period).collect(),
    };
    let kick_hits = att;
    Some((info, Analysis { n, beats, periods, sections, drive, kick, kick_hits, peaks, drops, bass: bs, top }))
}

/// Tests only: beats, their periods and the sections (frames).
#[cfg(test)]
pub(crate) fn debug_analysis(env: &Envelope, p: &AutoParams) -> Option<(Vec<f64>, Vec<f64>, Vec<(&'static str, usize, usize)>)> {
    analyse(env, p).map(|(_, a)| (a.beats, a.periods, a.sections))
}

/// Tests only: the beat times.
#[cfg(test)]
pub(crate) fn debug_beats(env: &Envelope, p: &AutoParams) -> Vec<f64> {
    analyse(env, p).map(|(_, a)| a.beats).unwrap_or_default()
}

/// Tests only: "bpm:strength" per tempo part.
#[cfg(test)]
pub(crate) fn debug_parts(env: &Envelope, p: &AutoParams) -> String {
    let n = env.len();
    let ons = onset_curve(env, p.freq_lo, p.freq_hi);
    let kick: Vec<f64> = env.range_energy(p.freq_lo, p.freq_hi, n).iter().map(|&x| db(x)).collect();
    let w: Vec<f64> = (0..n).map(|i| ons[i] + 0.5 * if i == 0 { 0.0 } else { (kick[i] - kick[i - 1]).max(0.0) }).collect();
    tempo_map(&ons).iter().map(|&(a, b, p0)| if p0 > 0.0 {
        let wk: Vec<f64> = (0..n).map(|i| if i >= 3 && i + 3 < n { let r = kick[i] - kick[i - 1]; if r > 2.0 && (i - 3..=i + 3).all(|j| r >= kick[j] - kick[j.saturating_sub(1)]) { r } else { 0.0 } } else { 0.0 }).collect();
        let (pp, r, pcs) = best_octave(&w, &wk, a, b, p0);
        format!("{:.0}s:{:.0}:{:.2}/{}", (b - a) as f64 / 100.0, 6000.0 / pp, r, pcs.len())
    } else { format!("{:.0}s:-", (b - a) as f64 / 100.0) }).collect::<Vec<_>>().join(" ")
}

fn merge_same(runs: Vec<(&'static str, usize, usize)>) -> Vec<(&'static str, usize, usize)> {
    let mut merged: Vec<(&'static str, usize, usize)> = vec![];
    for r in runs {
        if r.2 <= r.1 { continue; }
        match merged.last_mut() {
            Some(last) if last.0 == r.0 => last.2 = r.2,
            _ => merged.push(r),
        }
    }
    merged
}

/// Paint [a, b) as `kind` over the sections of the kinds in `over`.
fn overlay(secs: &[(&'static str, usize, usize)], a: usize, b: usize, kind: &'static str, over: &[&str]) -> Vec<(&'static str, usize, usize)> {
    let mut out = vec![];
    for &(k, s, e) in secs {
        if !over.contains(&k) || e <= a || s >= b {
            out.push((k, s, e));
            continue;
        }
        if s < a { out.push((k, s, a)); }
        out.push((kind, s.max(a), e.min(b)));
        if e > b { out.push((k, b, e)); }
    }
    out
}

/// Least squares over the index: (slope per step, correlation).
fn regression(ys: &[f64]) -> (f64, f64) {
    let n = ys.len() as f64;
    let mx = (n - 1.0) / 2.0;
    let my = ys.iter().sum::<f64>() / n;
    let (mut sxy, mut sxx, mut syy) = (0.0, 0.0, 0.0);
    for (i, &y) in ys.iter().enumerate() {
        let dx = i as f64 - mx;
        sxy += dx * (y - my);
        sxx += dx * dx;
        syy += (y - my) * (y - my);
    }
    if sxx <= 0.0 || syy <= 0.0 { return (0.0, 0.0); }
    (sxy / sxx, sxy / (sxx * syy).sqrt())
}

/// (start s, end s, BPM – 0 = no steady beat), neighbours of the same tempo joined.
fn tempo_summary(parts: &[TempoPart]) -> Vec<(f64, f64, f64)> {
    let mut out: Vec<(f64, f64, f64)> = vec![];
    for p in parts {
        let bpm = if p.beat { 60.0 * FPS / p.period } else { 0.0 };
        match out.last_mut() {
            Some(l) if (l.2 - bpm).abs() < 1.5 || (l.2 > 0.0 && bpm > 0.0 && (l.2 / bpm - 1.0).abs() < 0.015) => l.1 = p.end as f64 / FPS,
            _ => out.push((p.start as f64 / FPS, p.end as f64 / FPS, bpm)),
        }
    }
    out
}

/// A stretch of the video with one tempo (a PMV often switches songs – and tempo – several times).
#[derive(Clone, Debug)]
struct TempoPart {
    start: usize,
    end: usize,
    period: f64,
    beat: bool,
    /// (start frame, phase, exact period) – a new piece where an edit shifted the beat
    pieces: Vec<(usize, f64, f64)>,
}

#[derive(Clone)]
struct DropInfo {
    start: usize,
    /// 0.8 … 1: how hard this drop hits compared with the biggest one
    power: f64,
    /// share of its beats with a kick right on the beat (four to the floor ≈ 1)
    on_beat: f64,
}

/// What the pattern builder needs from the analysis.
#[derive(Clone)]
pub struct Analysis {
    n: usize,
    beats: Vec<f64>,
    /// the beat period at each beat
    periods: Vec<f64>,
    sections: Vec<(&'static str, usize, usize)>,
    drive: Vec<f64>,
    kick: Vec<f64>,
    kick_hits: Vec<f64>,
    peaks: Vec<f64>,
    drops: Vec<DropInfo>,
    bass: Vec<f64>,
    top: f64,
}

impl Analysis {
    fn section_at(&self, f: usize) -> (&'static str, usize, usize) {
        self.sections.iter().find(|s| s.1 <= f && f < s.2).copied().unwrap_or(("calm", f, f + 1))
    }
    fn drop_at(&self, f: usize) -> Option<&DropInfo> {
        self.drops.iter().rev().find(|d| d.start <= f)
    }
    fn hits_in(&self, a: f64, b: f64) -> &[f64] {
        &self.kick_hits[self.kick_hits.partition_point(|&t| t < a)..self.kick_hits.partition_point(|&t| t < b)]
    }
    fn peaks_in(&self, a: f64, b: f64) -> usize {
        self.peaks.partition_point(|&t| t < b) - self.peaks.partition_point(|&t| t < a)
    }
}

/// Build the "On the beat" script. Returns the points and the analysis summary (None: too short).
/// The last analysis, kept: moving Strength, Dynamics or Detail rebuilds the script from it instantly (only
/// another sound or frequency range analyses again – for an hour-long video that takes a second or more).
static LAST: std::sync::Mutex<Option<(u64, RhythmInfo, std::sync::Arc<Analysis>)>> = std::sync::Mutex::new(None);

/// steamytoy Pro: Beat This!'s beats as frames – only with the switch on, enough of them and steady (a beat that
/// wanders more than 15 % from bar to bar is no beat – moans and slaps don't make one)
fn ext_beats(p: &AutoParams, n: usize) -> Option<Vec<f64>> {
    if !p.beat_ai || p.ext_beats.len() < 8 { return None; }
    let mut f: Vec<f64> = p.ext_beats.iter().map(|ms| ms / 10.0).filter(|&x| x >= 0.0 && x < n as f64).collect();
    // faster than 185 BPM (an 11 s clip came out at 250): every second one – the same range (68–185) as steamytoy's own
    // beat finder; slower than 68: one in the middle of each gap
    let med = |f: &[f64]| { let mut g: Vec<f64> = f.windows(2).map(|w| w[1] - w[0]).filter(|&d| d < 150.0).collect(); g.sort_by(f64::total_cmp); g.get(g.len() / 2).copied().unwrap_or(0.0) };
    let m = med(&f);
    if m > 0.0 && m < 6000.0 / 185.0 { f = f.iter().step_by(2).copied().collect(); }
    else if m > 6000.0 / 68.0 { f = f.windows(2).flat_map(|w| if w[1] - w[0] < 150.0 { vec![w[0], (w[0] + w[1]) / 2.0] } else { vec![w[0]] }).chain(f.last().copied()).collect(); }
    let iv: Vec<f64> = f.windows(2).map(|w| w[1] - w[0]).filter(|&d| d < 150.0).collect();
    if iv.len() < 7 { return None; }
    // steadiness: how much each gap differs from its neighbour's
    let steady = iv.windows(2).filter(|w| (w[1] - w[0]).abs() <= 0.15 * w[0].max(w[1])).count() as f64 / (iv.len() - 1).max(1) as f64;
    (steady >= 0.7).then_some(f)
}

fn analysis_key(env: &Envelope, p: &AutoParams) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    let n = env.len();
    n.hash(&mut h);
    env.bands.len().hash(&mut h);
    p.freq_lo.to_bits().hash(&mut h);
    p.freq_hi.to_bits().hash(&mut h);
    p.beat_ai.hash(&mut h);
    p.ext_beats.len().hash(&mut h);
    p.ext_beats.iter().take(64).for_each(|x| x.to_bits().hash(&mut h));
    // a fingerprint of the sound: 256 samples spread over it
    for k in 0..256usize {
        let i = k * n / 256;
        env.full.get(i).map(|x| x.to_bits()).hash(&mut h);
        if let Some(b) = env.bands.first() { b.get(i).map(|x| x.to_bits()).hash(&mut h); }
    }
    h.finish()
}

fn analyse_cached(env: &Envelope, p: &AutoParams) -> Option<(RhythmInfo, std::sync::Arc<Analysis>)> {
    let key = analysis_key(env, p);
    if let Some((k, info, a)) = LAST.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        if *k == key { return Some((info.clone(), a.clone())); }
    }
    let (info, a) = analyse(env, p)?;
    let a = std::sync::Arc::new(a);
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some((key, info.clone(), a.clone()));
    Some((info, a))
}

/// steamyedit: the beat times (ms) and the song's parts (kind, start s, end s) – the editor's grid. None without a
/// steady beat.
/// A short clip (a loop, under 20 s) is too short to find a tempo in – the tempo map looks at 8 s at a time. It's
/// analysed as if it played several times in a row (a loop does), and the middle copy is used: the beat is found, and
/// the script loops without a seam. Returns (the long version, which copy, frames per copy).
fn looped(env: &Envelope) -> Option<(Envelope, usize, usize)> {
    let n = env.len();
    if !(150..2000).contains(&n) { return None; }
    let copies = ((3000 + n - 1) / n).max(3);
    let tile = |v: &[f32]| -> Vec<f32> { (0..copies * n).map(|i| v[i % n]).collect() };
    let low = if env.low.len() >= n { tile(&env.low[..n]) } else { vec![] };
    let bands = env.bands.iter().map(|b| tile(&b[..n])).collect();
    Some((Envelope { full: tile(&env.full[..n]), low, bands, ..Default::default() }, copies / 2, n))
}
/// steamytoy Pro: a loop played several times in a row – Beat This!'s beats in every copy
fn tile_beats(p: &AutoParams, copies: usize, n: usize) -> AutoParams {
    let mut q = p.clone();
    if !p.ext_beats.is_empty() {
        let len = n as f64 * 1000.0 / FPS;
        q.ext_beats = (0..copies).flat_map(|k| p.ext_beats.iter().filter(move |&&t| t < len).map(move |&t| t + k as f64 * len)).collect();
    }
    q
}
/// (start, end) in seconds of the long version → this clip's own time, only the part inside the middle copy.
fn clip_span(s: f64, e: f64, c: usize, n: usize) -> Option<(f64, f64)> {
    let (a, b) = ((c * n) as f64 / FPS, ((c + 1) * n) as f64 / FPS);
    let (s, e) = (s.max(a), e.min(b));
    (e > s).then(|| (s - a, e - a))
}

pub fn beat_grid(env: &Envelope, p: &AutoParams) -> Option<(Vec<f64>, Vec<(String, f64, f64)>)> {
    let Some((big, c, n)) = looped(env) else { return beat_grid_one(env, p) };
    let (beats, secs) = beat_grid_one(&big, &tile_beats(p, big.len() / n, n))?;
    let (a, b) = ((c * n) as f64 * 1000.0 / FPS, ((c + 1) * n) as f64 * 1000.0 / FPS);
    Some((beats.into_iter().filter(|&t| t >= a && t < b).map(|t| t - a).collect(),
          secs.into_iter().filter_map(|(k, s, e)| clip_span(s, e, c, n).map(|(s, e)| (k, s, e))).collect()))
}

fn beat_grid_one(env: &Envelope, p: &AutoParams) -> Option<(Vec<f64>, Vec<(String, f64, f64)>)> {
    let (info, a) = analyse_cached(env, p)?;
    if !info.confident { return None; }
    let beats = a.beats.iter().map(|&b| b * 1000.0 / FPS).collect();
    let secs = a.sections.iter().map(|s| (s.0.to_string(), s.1 as f64 / FPS, s.2 as f64 / FPS)).collect();
    Some((beats, secs))
}

/// The recipes (the same as AP_RECIPES in gen-styles.js): a whole feel as a set of the finer settings.
pub fn apply_recipe(q: &mut AutoParams, id: &str) {
    let d = AutoParams::default();
    q.mix_groove = d.mix_groove; q.mix_build = d.mix_build; q.mix_drop = d.mix_drop; q.mix_break = d.mix_break;
    q.spd_groove = d.spd_groove; q.spd_build = d.spd_build; q.spd_drop = d.spd_drop; q.build_ramp = d.build_ramp;
    q.drop_impact = d.drop_impact.clone(); q.breaks = d.breaks.clone(); q.progression = d.progression; q.rest_min = d.rest_min;
    q.accent = d.accent; q.push_ms = d.push_ms; q.fills = d.fills; q.variety = d.variety;
    match id {
        "burn" => { q.progression = 0.7; q.build_ramp = 0.25; q.mix_groove = 0.8; q.drop_impact = "slam".into(); }
        "drops" => { q.mix_groove = 0.6; q.mix_drop = 1.3; q.drop_impact = "slam".into(); q.accent = 0.3; }
        "steady" => { q.mix_build = 0.85; q.mix_drop = 0.85; q.drop_impact = "soft".into(); q.breaks = "hold".into(); }
        "coaster" => { q.accent = 0.6; q.fills = 4.0; q.variety = 0.5; q.drop_impact = "burst".into(); q.build_ramp = 0.75; }
        _ => {}
    }
}
/// Which recipe fits what it heard – and why (shown in the window).
fn pick_recipe(info: &RhythmInfo, secs: f64) -> (&'static str, String) {
    let drops = info.sections.iter().filter(|s| s.0 == "drop").count();
    let builds = info.sections.iter().filter(|s| s.0 == "build-up").count();
    if secs < 20.0 { return ("steady", "a short loop – the same groove all through".into()); }
    if drops == 0 { return ("steady", "no drops – a steady groove".into()); }
    if secs > 300.0 { return ("burn", format!("a long video with {drops} drop{} – it builds up slowly", if drops == 1 { "" } else { "s" })); }
    if drops >= 2 && builds >= 1 { return ("drops", format!("{drops} drops after build-ups – they hit hard")); }
    ("heard", "the song as it is".into())
}

pub fn generate(env: &Envelope, p: &AutoParams) -> Option<(Vec<(f64, f64)>, RhythmInfo)> {
    if p.auto_recipe == "auto" {
        let mut q = p.clone(); q.auto_recipe = String::new();
        let (pts, mut info) = generate(env, &q)?;
        if !info.confident { return Some((pts, info)); }
        let (id, why) = pick_recipe(&info, env.len() as f64 / FPS);
        if id == "heard" { info.recipe = Some((id.into(), why)); return Some((pts, info)); }
        apply_recipe(&mut q, id);
        let (pts, mut info) = generate(env, &q)?;
        info.recipe = Some((id.into(), why));
        return Some((pts, info));
    }
    let Some((big, c, n)) = looped(env) else { return generate_one(env, p) };
    let q = tile_beats(p, big.len() / n, n);
    let (pts, info) = generate_one(&big, &q)?;
    let (a, b) = ((c * n) as f64 * 1000.0 / FPS, ((c + 1) * n) as f64 * 1000.0 / FPS);
    let mut out: Vec<(f64, f64)> = pts.iter().copied().filter(|x| x.0 >= a && x.0 < b).map(|(t, v)| (t - a, v)).collect();
    // seamless: the end goes back to where the start is (the next round begins there)
    if let Some(&first) = out.first() { if out.last().map(|l| l.0 < (b - a) - 40.0).unwrap_or(false) { out.push(((b - a - 20.0).round(), first.1)); } }
    let info = RhythmInfo {
        drops: info.drops.iter().filter_map(|&d| clip_span(d, d + 0.001, c, n).map(|x| x.0)).collect(),
        sections: info.sections.iter().filter_map(|&(k, s, e)| clip_span(s, e, c, n).map(|(s, e)| (k, s, e))).collect(),
        tempos: info.tempos.iter().filter_map(|&(s, e, bpm)| clip_span(s, e, c, n).map(|(s, e)| (s, e, bpm))).collect(),
        ..info
    };
    Some((out, info))
}

/// Every hit of this beat that's followed by nothing: full for 42 % of the time to the next one (210 ms at most), then off at once
fn longer_hits(pts: &mut [(f64, f64)], start: usize, nxt: f64, bottom: f64) {
    let mut i = start;
    while i < pts.len() {
        if pts[i].1 <= bottom + 1.0 { i += 1; continue; }
        let mut e = i; while e + 1 < pts.len() && pts[e + 1].1 > bottom + 1.0 { e += 1; }
        let z = (e + 1..pts.len()).find(|&j| pts[j].1 > bottom + 1.0).unwrap_or(pts.len());   // the next hit of this beat
        let next = pts.get(z).map(|x| x.0).unwrap_or(nxt);
        let want = pts[i].0 + (0.42 * (next - pts[i].0)).min(210.0);
        if e > i && e + 1 < z && pts[e].0 < want && next - want > 60.0 {
            pts[e].0 = want;
            for x in pts[e + 1..z].iter_mut() { x.0 = x.0.max(want + 40.0).min(next - 5.0); }
            pts[e + 1].0 = want + 40.0;
        }
        i = z.max(i + 1);
    }
}

fn generate_one(env: &Envelope, p: &AutoParams) -> Option<(Vec<(f64, f64)>, RhythmInfo)> {
    let (info, a) = analyse_cached(env, p)?;
    if !info.confident {
        return Some((vec![], info));
    }
    let stroke = p.toy == "stroke";
    let bottom = (p.floor.clamp(0.0, 0.95)) * 100.0;
    let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let scale = |v: f64| bottom + (top - bottom) * v.clamp(0.0, 100.0) / 100.0;
    let ms = |f: f64| f * 1000.0 / FPS;
    // kick accents: how hard each beat's kick is compared with the drops' kicks (Dynamics: the opposite of evenness)
    let kick_at = |b: f64| -> f64 {
        let i = (b.round() as usize).min(a.n - 1);
        a.kick[i.saturating_sub(2)..(i + 3).min(a.n)].iter().cloned().fold(f64::MIN, f64::max)
    };
    let drop_kicks: Vec<f64> = a.beats.iter().filter(|&&b| a.section_at(b.round() as usize).0 == "drop").map(|&b| kick_at(b)).collect();
    let (k_lo, k_hi) = if drop_kicks.len() >= 4 { (percentile(&drop_kicks, 0.10), percentile(&drop_kicks, 0.95)) } else { (0.0, 1.0) };
    let ev = p.evenness.clamp(0.0, 1.0);
    let accent = |b: f64| -> f64 { ev + (1.0 - ev) * ((kick_at(b) - k_lo) / (k_hi - k_lo).max(1e-6)).clamp(0.0, 1.0) };
    let half_time = p.density < 0.35; // Detail: low = every 2nd beat in the drops
    let fine = p.density >= 0.7; // Detail: high = the drop's own kick pattern, down to 16ths
    let _first_of_section = |k: usize| -> bool {
        a.section_at(a.beats[k].round() as usize).0 == "drop" && (k == 0 || a.section_at(a.beats[k - 1].round() as usize).0 != "drop")
    };
    let progress = |f: usize| -> f64 { let s = a.section_at(f); (f - s.1) as f64 / (s.2 - s.1).max(1) as f64 };
    // edge mode: the 1st, 3rd … drop is held back, never the last one
    let denied = |f: usize| -> bool {
        let n = a.drops.len();
        let i = a.drops.iter().rposition(|d| d.start <= f).unwrap_or(0);
        n >= 2 && i % 2 == 0 && i + 1 < n
    };
    // a calm stretch's strength: how much bass there is (0 … 1)
    let calm_level = |f: usize| -> f64 { ((a.bass[f.min(a.n - 1)] - (a.top - 24.0)) / 24.0).clamp(0.0, 1.0) };

    // ---- 0.27.0 phrasing – the song as a person would script it
    let phr = p.phrasing;
    let fr = |k: usize| (a.beats[k].round() as usize).min(a.n - 1);
    let kick_beat: Vec<f64> = a.beats.iter().map(|&b| kick_at(b)).collect();
    // where each drop REALLY starts: the first of its first 8 beats with a real kick (a riser bar often counts as drop)
    let mut true_start: std::collections::HashMap<usize, usize> = std::collections::HashMap::new();
    for k in 0..a.beats.len() {
        let s = a.section_at(fr(k));
        if s.0 != "drop" || true_start.contains_key(&s.1) { continue; }
        let thr = k_lo + 0.45 * (k_hi - k_lo);
        let mut ts = k;
        if phr {
            for j in k..(k + 8).min(a.beats.len()) {
                if a.section_at(fr(j)).1 != s.1 { break; }
                if kick_beat[j] >= thr { ts = j; break; }
            }
        }
        true_start.insert(s.1, ts);
    }
    let mut drop_starts: Vec<usize> = true_start.values().copied().collect();
    drop_starts.sort();
    let first_of_drop = |k: usize| -> bool { drop_starts.contains(&k) };
    // breathers: bars in a drop where the highs and the voice drop out (the kick stays) – half time, softer
    let per_frames = |k: usize| a.periods[k].max(10.0) as usize;
    let highs: Vec<f64> = (0..a.beats.len()).map(|k| {
        let (i0, i1) = (fr(k), (fr(k) + per_frames(k)).min(a.n));
        if env.bands.len() >= 7 { (i0..i1).map(|i| (env.bands[4][i] + env.bands[5][i] + env.bands[6][i]) as f64).sum::<f64>() / (i1 - i0).max(1) as f64 }
        else { (i0..i1).map(|i| env.full[i] as f64).sum::<f64>() / (i1 - i0).max(1) as f64 }
    }).collect();
    let drop_highs: Vec<f64> = (0..a.beats.len()).filter(|&k| a.section_at(fr(k)).0 == "drop").map(|k| highs[k]).collect();
    let highs_med = if drop_highs.len() >= 8 { percentile(&drop_highs, 0.5) } else { 0.0 };
    // the last drop: a little stronger – the finale
    let finale_from = if drop_starts.len() >= 2 { drop_starts.last().copied() } else { None };

    // ---- 0.24.0: song parts, groove, hit shape (the defaults leave everything as it was)
    let ramp = |x: f64| x.clamp(0.0, 1.0).powf(2f64.powf(1.0 - 2.0 * p.build_ramp.clamp(0.0, 1.0)));
    let tilt_k = 2f64.powf(-p.stroke_tilt.clamp(-1.0, 1.0) * 1.2);
    let amp = |v: f64, m: f64| (bottom + (v - bottom) * m).clamp(bottom.min(v), top.max(bottom));
    let fills = if p.fills >= 6.0 { 32 } else if p.fills >= 2.0 { 16 } else { 0 };   // in beats (8 or 4 bars)
    let mut last_sec = usize::MAX;
    let mut sec_idx = 0usize;

    let mut pts: Vec<(f64, f64)> = vec![];
    let mut drop_count = 0usize;
    for (k, &b) in a.beats.iter().enumerate() {
        let f = (b.round() as usize).min(a.n - 1);
        let per = a.periods[k];
        let per_ms = ms(per);
        let t = ms(b);
        let nxt = a.beats.get(k + 1).map(|&x| ms(x)).filter(|&x| x - t < per_ms * 1.6).unwrap_or(t + per_ms);
        let half = (t + nxt) / 2.0;
        let sec = a.section_at(f).0;
        if sec == "drop" { if first_of_drop(k) { drop_count = 0; } drop_count += 1; }
        // edge mode: every other drop is held back – a near-silent moment where it should hit, then only the
        // groove; the next build-up winds up again, and the last drop always hits
        let sec = if sec == "drop" && p.edge && denied(f) { if drop_count <= 4 { "pump" } else { "groove" } } else { sec };
        // which beat of this part (bars, fills, every other beat)
        let s_start = a.section_at(f).1;
        if s_start != last_sec { last_sec = s_start; sec_idx = 0; } else { sec_idx += 1; }
        let (mix, spd) = match sec {
            "drop" | "pump" => (p.mix_drop, p.spd_drop),
            "build-up" => (p.mix_build, p.spd_build),
            "groove" => (p.mix_groove, p.spd_groove),
            "break" => (p.mix_break, 1.0),
            _ => (1.0, 1.0),
        };
        let start = pts.len();
        let mut ramp_beat = false;
        // ½×: every other beat of this part rests (a vibrator stays where it is, a stroker takes its time)
        if spd < 0.75 && sec_idx % 2 == 1 && sec != "break" {
            if !stroke { if let Some(&l) = pts.last() { pts.push((nxt - 10.0, l.1)); } }
            continue;
        }
        let dinfo = a.drop_at(f);
        let power = dinfo.map(|d| d.power).unwrap_or(1.0);
        // a drop whose kick isn't on every beat: follow its own kick pattern (snapped to 8ths / 16ths)
        let own_pattern = sec == "drop" && dinfo.map(|d| d.on_beat < 0.6).unwrap_or(false);
        let grid_hits = |sub: f64| -> Vec<f64> {
            let step = per / sub;
            let mut v: Vec<f64> = a.hits_in(b - 3.0, b + per - 3.0).iter().map(|&h| b + ((h - b) / step).round() * step).collect();
            v.dedup_by(|x, y| (*x - *y).abs() < 1.0);
            v.into_iter().filter(|&x| x >= b - 0.5 && x < b + per - 0.5).map(ms).collect()
        };
        let riser = phr && sec == "drop" && true_start.get(&s_start).map(|&ts| k < ts).unwrap_or(false);
        if riser {
            let (lo, hi) = if stroke { (10.0, 85.0) } else { (0.0, 88.0) };
            if stroke { let hf = (per_ms * 0.22 * tilt_k).min(130.0 * tilt_k); pts.push((t - hf, scale(hi))); pts.push((t, scale(lo))); if per_ms / 2.0 >= 180.0 { pts.push((half - hf, scale(hi))); pts.push((half, scale(lo))); } }
            else { pts.push((t, scale(hi - 34.0))); pts.push((nxt - 15.0, scale(hi))); ramp_beat = true; }
        } else if sec == "break" && p.breaks != "auto" {
            let (lo, hi) = if stroke { (20.0, 80.0) } else { (8.0, 45.0) };
            match p.breaks.as_str() {
                "waves" => pts.push((t, scale(if sec_idx % 2 == 0 { lo } else { hi }))),     // one slow wave every two beats
                "hold" => { pts.push((t, scale(if stroke { 60.0 } else { 35.0 }))); pts.push((nxt - 10.0, scale(if stroke { 60.0 } else { 35.0 }))); }
                _ => if stroke { pts.push((t, scale(90.0))); } else { pts.push((t, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); },   // silent
            }
        } else if stroke {
            // a fast slam down (30 % of a beat, at most 180 ms) that lands ON the beat, then back up
            let fall = (per_ms * 0.3 * tilt_k).min(180.0 * tilt_k);   // Stroke shape (tilt): how fast the way down is
            // above ~150 BPM a full stroke on every beat is more than a stroker does well: every other beat,
            // unless Detail is turned up
            let too_fast = per_ms < 400.0 && !fine && p.short_fast < 0.5;
            // "short & fast": every beat, but a stroke only as long as the toy can do in that time (≈ 520 units/s)
            let lim = if p.short_fast >= 0.5 { 520.0 * fall / 1000.0 * 100.0 / (top - bottom).max(1.0) } else { 1e9 };
            let slam = |pts: &mut Vec<(f64, f64)>, at: f64, up: f64, down: f64| { pts.push((at - fall, scale(up.min(down + lim)))); pts.push((at, scale(down))); };
            // a hit in the music on the half beat (hi-hat, snare …) – people who script PMVs add a short stroke
            // there (measured on human-made PMV scripts: about 60 % of their drop strokes are ½ or ¼ beat long)
            let offbeat = a.peaks_in(b + per / 2.0 - 4.0, b + per / 2.0 + 5.0) > 0;
            let half_fall = (per_ms * 0.22 * tilt_k).min(130.0 * tilt_k);
            let can_half = per_ms / 2.0 >= 200.0 && !half_time && !too_fast;
            let half_stroke = |pts: &mut Vec<(f64, f64)>, up: f64, down: f64| { pts.push((half - half_fall, scale(up))); pts.push((half, scale(down))); };
            match sec {
                // the music stops for a moment: slow strokes every other beat (people keep going here too)
                "break" => if k % 2 == 0 { slam(&mut pts, t, 90.0, 35.0) } else { pts.push((t, scale(90.0))) },
                "pump" => {
                    // a shorter stroke near the top that lands on the beat – the drop's full slams stand out after it
                    let low = 45.0 - 15.0 * progress(f);
                    slam(&mut pts, t, 100.0, low);
                }
                "drop" if own_pattern => {
                    // the kick pattern, but never faster than a stroke every 250 ms
                    let mut last = f64::MIN;
                    let hits = grid_hits(2.0);
                    let hits = if hits.is_empty() && (drop_count - 1) % 2 == 0 { vec![t] } else { hits };
                    for h in hits {
                        if h - last >= per_ms.max(500.0) * 0.5 { slam(&mut pts, h, 95.0 * power, 10.0); last = h; }
                    }
                }
                "drop" => if !(half_time || too_fast) || (drop_count - 1) % 2 == 0 {
                    // the main stroke lands on the beat; a shorter one on the half beat where the music has a hit
                    slam(&mut pts, t, 95.0 * power, 10.0);
                    if can_half && (offbeat || fine) { half_stroke(&mut pts, 72.0, 32.0); }   // Detail high: on every beat
                },
                "build-up" => {
                    let pr = ramp(progress(f));
                    let up = 45.0 + 50.0 * pr;
                    slam(&mut pts, t, up, 5.0);
                    // double time towards the end, if the toy can follow (a stroke every ≥ 220 ms)
                    if pr > 0.66 && !half_time && per_ms / 2.0 >= 220.0 { slam(&mut pts, half, up, 5.0); }
                }
                "groove" => {
                    // the beat, a bit less than a drop: steady medium-deep strokes, a short one on half-beat hits
                    if !too_fast || k % 2 == 0 {
                        let up = 72.0 + 13.0 * a.drive[f];
                        slam(&mut pts, t, up, 20.0);
                        if can_half && offbeat && fine { half_stroke(&mut pts, 62.0, 34.0); }
                    }
                }
                // calm, but with a beat: a soft stroke on every beat (people script these parts too)
                _ => {
                    let depth = 35.0 + 25.0 * calm_level(f);
                    if !too_fast || k % 2 == 0 { slam(&mut pts, t, 75.0, 75.0 - depth); }
                }
            }
        } else {
            match sec {
                "break" => { pts.push((t, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
                "pump" => {
                    let pr = progress(f);
                    let (peak, base) = (42.0 + 20.0 * pr, 10.0);
                    pts.push((t, scale(peak)));
                    pts.push((t + 60.0, scale(peak)));
                    pts.push((t + 160.0, scale(base)));
                    pts.push((nxt - 10.0, scale(base)));
                }
                "drop" if own_pattern && !half_time => {
                    // its own kick pattern: a hit on every kick (8ths, with Detail high 16ths); a beat without a
                    // kick still gets a softer pulse so the rhythm doesn't fall apart
                    let hits = grid_hits(if fine { 4.0 } else { 2.0 });
                    let first = first_of_drop(k);
                    if hits.is_empty() {
                        // (1.15.1: a bass that never lets go has no clear start on some beats – it's as loud there, so it hits as well)
                        let pk = if phr && a.bass[f] > a.top - 6.0 { 84.0 } else { 55.0 } * power;
                        pts.push((t, scale(pk)));
                        pts.push((t + 60.0, scale(pk)));
                        pts.push((t + 160.0, scale(24.0)));
                    }
                    for (j, &h) in hits.iter().enumerate() {
                        let peak = if first && j == 0 { 100.0 } else { (82.0 + 18.0 * accent(b)) * power };
                        let gap = hits.get(j + 1).copied().unwrap_or(nxt) - h;
                        let hold = (gap * 0.35).clamp(30.0, if first && j == 0 { 160.0 } else { 70.0 });
                        pts.push((h, scale(peak)));
                        pts.push((h + hold, scale(peak)));
                        pts.push(((h + hold + 90.0).min(h + gap - 15.0), scale(26.0)));
                    }
                    pts.push((nxt - 10.0, scale(26.0)));
                }
                "drop" => {
                    let first = first_of_drop(k);
                    let peak = if first { 100.0 } else { (82.0 + 18.0 * accent(b)) * power };
                    let hold = if first { 160.0 } else { 70.0 };
                    if half_time && !first && (drop_count - 1) % 2 == 1 {
                        // half time: every other beat only a soft pulse
                        pts.push((t, scale(45.0)));
                        pts.push((t + 120.0, scale(26.0)));
                    } else {
                        pts.push((t, scale(peak)));
                        pts.push((t + hold, scale(peak)));
                        pts.push((t + hold + 100.0, scale(28.0)));
                        if !half_time {
                            pts.push((half - 10.0, scale(28.0)));
                            pts.push((half, scale(58.0)));
                            pts.push((half + 90.0, scale(26.0)));
                        }
                    }
                    pts.push((nxt - 10.0, scale(26.0)));
                }
                "build-up" => {
                    // rising: stronger and with a higher floor towards the drop, and faster – as fast as the drums
                    // are (quarters, 8ths, 16ths), at the end at least 8ths
                    let pr = ramp(progress(f));
                    let (base, peak) = (10.0 + 30.0 * pr, 40.0 + 55.0 * pr);
                    let busy = a.peaks_in(b - 3.0, b + per - 3.0);
                    let mut sub = if busy >= 4 { 4 } else if busy >= 2 { 2 } else { 1 };
                    if pr > 0.66 { sub = sub.max(2); }
                    if half_time { sub = sub.min(2); }
                    while sub > 1 && per_ms / (sub as f64) < 200.0 { sub /= 2; }   // 0.27.1: a motor can't follow faster hits
                    if sub >= 2 && p.contrast {
                        // 0.27.2: hits this close are gaps a vibrator can't do – ramps instead (swell up to the peak, no
                        // gap); two per beat when each still lasts ≥ 200 ms, so a build-up still speeds up
                        let n = if (nxt - t) / 2.0 >= 200.0 { 2 } else { 1 };
                        let st = (nxt - t) / n as f64;
                        for j in 0..n {
                            let h = t + j as f64 * st;
                            pts.push((h, scale((peak - 32.0).max(base))));
                            pts.push((h + st - 15.0, scale(peak)));
                        }
                        ramp_beat = true;
                    } else {
                        let step = (nxt - t) / sub as f64;
                        for j in 0..sub {
                            let h = t + j as f64 * step;
                            let pk = if j == 0 { peak } else { peak - 6.0 };
                            pts.push((h, scale(pk)));
                            pts.push((h + (step * 0.45).min(110.0), scale(base)));
                        }
                        pts.push((nxt - 10.0, scale(base)));
                    }
                }
                "groove" => {
                    // the beat goes on, not as hard as a drop: medium hits, a small pulse on the half beat
                    let peak = if p.contrast { 54.0 + 26.0 * a.drive[f] * accent(b).max(0.6) } else { 48.0 + 22.0 * a.drive[f] * accent(b).max(0.5) };
                    pts.push((t, scale(peak)));
                    pts.push((t + 70.0, scale(peak)));
                    pts.push((t + 170.0, scale(16.0)));
                    if !half_time {
                        pts.push((half, scale(32.0)));
                        pts.push((half + 90.0, scale(16.0)));
                    }
                    pts.push((nxt - 10.0, scale(16.0)));
                }
                _ => {
                    let peak = 18.0 + 22.0 * calm_level(f);
                    pts.push((t, scale(peak)));
                    pts.push((t + 140.0, scale(8.0)));
                    pts.push((nxt - 10.0, scale(8.0)));
                }
            }
        }
        // ---- 0.24.0, after the beat is built
        let fall_s = (per_ms * 0.3 * tilt_k).min(180.0 * tilt_k);
        let next_is_drop = k + 1 < a.beats.len() && first_of_drop(k + 1) && !(p.edge && denied((a.beats[k + 1].round() as usize).min(a.n - 1)));
        let first_drop = sec == "drop" && first_of_drop(k);
        let mut m = mix.clamp(0.0, 1.5);
        // ---- 0.27.0 phrasing
        let origin = if sec == "drop" { true_start.get(&s_start).copied().unwrap_or(k) } else { k.saturating_sub(sec_idx) };
        let since = k as i64 - origin as i64;
        let (bar_in, beat_in) = if since >= 0 { ((since / 4) as usize, (since % 4) as usize) } else { (0, 0) };
        let to_drop = drop_starts.iter().find(|&&d| d > k).map(|&d| d - k);
        let next_denied = to_drop.map(|d| p.edge && denied(fr(k + d))).unwrap_or(false);
        let mut phrase_done = false;
        if phr && !riser {
            if p.drop_impact != "soft" && matches!(to_drop, Some(1) | Some(2)) && !next_denied {
                // the two beats right before a drop: almost nothing – then it hits
                pts.truncate(start);
                if stroke { pts.push((t, scale(100.0))); } else { pts.push((t, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
                phrase_done = true;
            } else if matches!(sec, "drop" | "groove") && bar_in > 0 && bar_in % 8 == 0 && beat_in == 0 && !first_drop {
                // a new 8-bar phrase: the big one
                pts.truncate(start);
                if stroke { pts.push((t - fall_s, scale(100.0))); pts.push((t, scale(0.0))); }
                else { pts.push((t, scale(100.0))); pts.push((t + 240.0, scale(100.0))); pts.push((t + 285.0, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
                phrase_done = true;
            } else if matches!(sec, "drop" | "groove") && fills == 0 && (bar_in + 1) % 8 == 0 && beat_in >= 2 && a.beats.get(k + 1).map(|&x| a.section_at((x.round() as usize).min(a.n - 1)).1 == s_start).unwrap_or(false) {
                // a roll into the next phrase
                pts.truncate(start);
                if stroke { let hf = (per_ms * 0.22 * tilt_k).min(130.0 * tilt_k); pts.push((t - hf, scale(88.0))); pts.push((t, scale(12.0))); if per_ms / 2.0 >= 180.0 { pts.push((half - hf, scale(88.0))); pts.push((half, scale(12.0))); } }
                else { let v1 = if beat_in == 2 { 80.0 } else { 96.0 }; pts.push((t, scale(v1 - 32.0))); pts.push((nxt - 15.0, scale(v1))); ramp_beat = true; }
                phrase_done = true;
            } else if sec == "drop" && highs_med > 0.0 && highs[k] < highs_med * 0.2 && kick_beat[k] >= k_lo + 0.3 * (k_hi - k_lo) {
                // a breather: the highs and the voice are gone, the kick goes on – half time, softer
                pts.truncate(start);
                if beat_in % 2 == 0 {
                    if stroke { pts.push((t - fall_s, scale(80.0))); pts.push((t, scale(12.0))); }
                    else { pts.push((t, scale(78.0))); pts.push((t + 130.0, scale(78.0))); pts.push((t + 175.0, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
                } else if !stroke { pts.push((t, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
                phrase_done = true;
            }
            if finale_from.map(|fs| k >= fs).unwrap_or(false) && matches!(sec, "drop" | "pump" | "groove") { m *= 1.06; }
        }
        // the video's cuts: a beat on a hard cut in the picture gets an accent
        if !p.cuts.is_empty() && p.cut_accent > 0.0 {
            let i = p.cuts.partition_point(|&c| c < t - 130.0);
            if p.cuts.get(i).map(|&c| (c - t).abs() <= 130.0).unwrap_or(false) { m *= 1.0 + 0.2 * p.cut_accent.clamp(0.0, 1.0); }
        }
        // Drop impact: "slam" holds back the beat before the drop – then everything at once
        if p.drop_impact == "slam" && next_is_drop && !phrase_done {
            pts.truncate(start);
            if stroke { pts.push((t, scale(100.0))); } else { pts.push((t, scale(0.0))); pts.push((nxt - 10.0, scale(0.0))); }
        }
        if first_drop && !phrase_done {
            match p.drop_impact.as_str() {
                "soft" => m *= 0.75,
                "burst" => {
                    pts.truncate(start);
                    if stroke {
                        pts.push((t - fall_s, scale(100.0))); pts.push((t, scale(0.0)));
                        if per_ms / 2.0 >= 180.0 { pts.push((half - fall_s * 0.7, scale(85.0))); pts.push((half, scale(5.0))); }
                    } else {
                        let step = (nxt - t) / 6.0;
                        for j in 0..6 { let h = t + j as f64 * step; pts.push((h, scale(100.0))); pts.push((h + step * 0.5, scale(55.0))); }
                        pts.push((nxt - 10.0, scale(30.0)));
                    }
                }
                "slam" => {
                    pts.truncate(start);
                    if stroke { pts.push((t - fall_s, scale(100.0))); pts.push((t, scale(0.0))); }
                    else { let hold = (per_ms * 0.6).min(320.0); pts.push((t, scale(100.0))); pts.push((t + hold, scale(100.0))); pts.push((t + hold + 120.0, scale(28.0))); pts.push((nxt - 10.0, scale(26.0))); }
                }
                _ => {}
            }
        }
        // Fills: a drum roll on the last beat of every 4 / 8 bars of a groove or a drop
        let same_next = a.beats.get(k + 1).map(|&x| a.section_at((x.round() as usize).min(a.n - 1)).1 == s_start).unwrap_or(false);
        if fills > 0 && (sec == "drop" || sec == "groove") && (sec_idx + 1) % fills == 0 && same_next && !first_drop && !phrase_done {
            pts.truncate(start);
            if stroke {
                let hf = (per_ms * 0.22 * tilt_k).min(130.0 * tilt_k);
                pts.push((t - hf, scale(85.0))); pts.push((t, scale(15.0)));
                if per_ms / 2.0 >= 180.0 { pts.push((half - hf, scale(85.0))); pts.push((half, scale(15.0))); }
            } else {
                let step = (nxt - t) / 4.0;
                for j in 0..4 { let h = t + j as f64 * step; pts.push((h, scale(60.0 + 13.0 * j as f64))); pts.push((h + step * 0.5, scale(20.0))); }
                pts.push((nxt - 10.0, scale(20.0)));
            }
        }
        // 2×: the beat's pattern twice, in half the time
        if spd > 1.5 && sec != "break" && pts.len() > start {
            let one: Vec<(f64, f64)> = pts.split_off(start).into_iter().map(|(x, v)| (t + (x - t) / 2.0, v)).collect();
            let d = (nxt - t) / 2.0;
            pts.extend(one.iter().copied());
            pts.extend(one.iter().map(|&(x, v)| (x + d, v)));
        }
        // strength: the parts mixer · accents (beat 1 of a bar) · variety
        if p.accent > 0.0 && matches!(sec, "drop" | "groove" | "build-up" | "pump") {
            let acc = p.accent.clamp(0.0, 1.0);
            m *= if sec_idx % 4 == 0 { 1.0 + 0.3 * acc } else { 1.0 - 0.25 * acc };
        }
        if p.variety > 0.0 {
            let r = ((k as u64).wrapping_mul(2_654_435_761) % 1000) as f64 / 500.0 - 1.0;
            m *= 1.0 + 0.2 * p.variety.clamp(0.0, 1.0) * r;
        }
        if (m - 1.0).abs() > 1e-6 { for x in pts[start..].iter_mut() { x.1 = amp(x.1, m); } }
        // contrast (vibrators): real silence between the hits – a low hum between them made the whole drop one buzz.
        // Everything clearly under the beat's own peak goes to the bottom; very low levels (felt as nothing) too.
        if p.contrast && !stroke && !ramp_beat && pts.len() > start && matches!(sec, "drop" | "groove" | "build-up" | "pump") {
            let pk = pts[start..].iter().map(|x| x.1).fold(bottom, f64::max);
            if pk > bottom + 20.0 {
                let cut = bottom + 0.7 * (pk - bottom);   // (the off-beat pulse goes too – it left gaps too short to feel)
                for x in pts[start..].iter_mut() { if x.1 < cut || x.1 < bottom + 10.0 { x.1 = bottom; } }
                // (1.15.1, user: "the bass punches need to be stronger") a motor needs a moment to get going: 70 ms of full power and
                // then nothing was felt as a tap. Where the pulse between two hits is gone, the hit lasts.
                if sec != "build-up" { longer_hits(&mut pts, start, nxt, bottom); }
            }
        }
        // hit shape (vibrator): swell into the beat, and how long a hit rings out
        if !stroke && pts.len() > start {
            if p.hit_soft > 0.0 {
                let prev = if start > 0 { pts[start - 1].1 } else { bottom };
                let sw = p.hit_soft.clamp(0.0, 1.0) * (per_ms * 0.4).min(180.0);
                if let Some(&(x0, v0)) = pts.get(start) { if v0 > prev + 1.0 && sw > 5.0 { pts.insert(start, (x0 - sw, prev)); } }
            }
            let tf = 4f64.powf(p.tail.clamp(0.0, 1.0) * 2.0 - 1.0);
            if (tf - 1.0).abs() > 0.02 {
                for i in (start + 1)..pts.len() {
                    if pts[i].1 < pts[i - 1].1 - 1.0 {
                        let lim = pts.get(i + 1).map(|q| q.0 - 5.0).unwrap_or(nxt - 5.0);
                        pts[i].0 = (pts[i - 1].0 + (pts[i].0 - pts[i - 1].0) * tf).min(lim).max(pts[i - 1].0 + 10.0);
                    }
                }
            }
        }
    }
    // 0.27.2 – vibrators: no silence shorter than 150 ms between two hits; a motor can't stop and start that fast (it hums low)
    if p.contrast && !stroke {
        let hum = scale(34.0);
        let mut i = 1;
        while i < pts.len() {
            if pts[i].1 <= bottom + 1.0 && pts[i - 1].1 > bottom + 25.0 {
                let mut j = i;
                while j < pts.len() && pts[j].1 <= bottom + 1.0 { j += 1; }
                if j < pts.len() && pts[j].1 > bottom + 25.0 && pts[j].0 - pts[i].0 < 150.0 {
                    for x in pts[i..j].iter_mut() { x.1 = hum; }
                }
                i = j.max(i + 1);
            } else { i += 1; }
        }
    }
    // ---- 0.24.0, the whole video: push (earlier / later), progression, calm moments
    if p.push_ms.abs() > 0.5 { let d = p.push_ms.clamp(-60.0, 60.0); for x in pts.iter_mut() { x.0 += d; } }
    let total = ms(a.n as f64);
    let mut rests: Vec<(f64, f64)> = vec![];
    if p.rest_min >= 1.0 {
        let every = p.rest_min * 60_000.0;
        let mut mark = every;
        while mark < total - 30_000.0 {
            // the first beat after the mark that isn't in a drop or a build-up
            let Some(&bb) = a.beats.iter().find(|&&bb| ms(bb) >= mark && !matches!(a.section_at((bb.round() as usize).min(a.n - 1)).0, "drop" | "build-up")) else { break };
            let s = ms(bb);
            rests.push((s, s + 20_000.0));
            mark = s + every;
        }
    }
    let prog = p.progression.clamp(0.0, 1.0);
    if prog > 0.0 || !rests.is_empty() {
        for x in pts.iter_mut() {
            let mut m = 1.0 - prog * 0.5 * (1.0 - (x.0 / total.max(1.0)).clamp(0.0, 1.0));
            for &(s, e) in &rests {
                if x.0 >= s && x.0 <= e {
                    let edge = ((x.0 - s).min(e - x.0) / 2000.0).clamp(0.0, 1.0);
                    m *= 1.0 - 0.7 * edge;
                }
            }
            x.1 = amp(x.1, m);
        }
    }
    // stretches without a steady beat (an intro, talking, an ambient bridge): there the script follows the
    // sound instead – the same as "Follow the sound", only in those stretches
    let mut free: Vec<(f64, f64)> = vec![];
    {
        let mut prev = 0.0;
        for (k, &b) in a.beats.iter().enumerate() {
            let per = a.periods[k];
            if b - prev > per * 2.5 { free.push((if k == 0 { 0.0 } else { prev + per }, b - per * 0.5)); }
            prev = b;
        }
        if a.n as f64 - prev > 300.0 { free.push((prev + a.periods.last().copied().unwrap_or(50.0), a.n as f64)); }
    }
    if !free.is_empty() {
        let sound = crate::autoscript::generate_sound(env, p);
        for &(s, e) in &free {
            let (s, e) = (ms(s), ms(e));
            if e - s < 1500.0 { continue; }
            pts.retain(|x| x.0 < s || x.0 > e);
            pts.push((s, scale(10.0)));
            pts.extend(sound.iter().copied().filter(|x| x.0 > s + 50.0 && x.0 < e - 50.0));
            pts.push((e, scale(10.0)));
        }
    }
    // in time order, one point per millisecond, inside the video
    let end = ms(a.n as f64);
    let mut pts: Vec<(f64, f64)> = pts.into_iter().filter(|x| x.0 >= 0.0 && x.0 <= end).map(|(t, v)| (t.round(), v.round().clamp(0.0, 100.0))).collect();
    pts.sort_by(|x, y| x.0.total_cmp(&y.0));
    pts.dedup_by(|later, earlier| later.0 == earlier.0);
    Some((pts, info))
}

/// For the window: "130 BPM · drops at 0:30 and 1:44" – or for a PMV with several songs
/// "128 → 150 BPM · 6 drops, the first at 0:26 · 2 build-ups"
pub fn describe(info: &RhythmInfo) -> String {
    let mmss = |s: f64| format!("{}:{:02}", (s / 60.0) as u64, (s % 60.0) as u64);
    let mut tempos: Vec<u64> = vec![];
    for t in info.tempos.iter().filter(|t| t.2 > 0.0 && t.1 - t.0 >= 8.0) {
        let b = t.2.round() as u64;
        if tempos.last().map(|&l| l.abs_diff(b) > 1).unwrap_or(true) { tempos.push(b); }
    }
    let tempo = match tempos.len() {
        0 => format!("{:.0} BPM", info.bpm),
        1..=3 => format!("{} BPM", tempos.iter().map(|b| b.to_string()).collect::<Vec<_>>().join(" → ")),
        k => format!("{} tempos, mostly {:.0} BPM", k, info.bpm),
    };
    let drops: Vec<String> = info.drops.iter().map(|&d| mmss(d)).collect();
    let d = match drops.len() {
        0 => "no drops".to_string(),
        1 => format!("drop at {}", drops[0]),
        2..=3 => format!("drops at {} and {}", drops[..drops.len() - 1].join(", "), drops[drops.len() - 1]),
        k => format!("{k} drops, the first at {}", drops[0]),
    };
    let builds = info.sections.iter().filter(|s| s.0 == "build-up").count();
    let b = match builds { 0 => String::new(), 1 => " · 1 build-up".into(), k => format!(" · {k} build-ups") };
    format!("{tempo} · {d}{b}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn beat_this_keeps_to_the_beat_finders_tempo_range() {
        // 250 BPM (an 11 s clip) → 125: every second beat
        let p = AutoParams { beat_ai: true, ext_beats: (0..40).map(|k| 500.0 + k as f64 * 240.0).collect(), ..Default::default() };
        let f = ext_beats(&p, 2000).expect("steady");
        assert!((f[1] - f[0] - 48.0).abs() < 0.01, "{:?}", &f[..4]);
        // 120 BPM stays as it is
        let p = AutoParams { beat_ai: true, ext_beats: (0..40).map(|k| 500.0 + k as f64 * 500.0).collect(), ..Default::default() };
        let f = ext_beats(&p, 3000).expect("steady");
        assert!((f[1] - f[0] - 50.0).abs() < 0.01);
    }

    /// A made-up song at 130 BPM: calm intro (0–20 s, soft kicks), build-up (20–25 s, busy drums), a break
    /// (25–27 s, almost silence), the drop (27–60 s, hard kicks on every beat + snares in between), calm outro.
    pub(super) fn song() -> (Envelope, f64, f64) {
        let n = 7000;
        let period = 6000.0 / 130.0; // frames
        let phase = 12.3;
        let mut bands = vec![vec![1e-7f32; n]; BANDS.len()];
        let drop_start: f64 = phase + period * ((2700.0_f64 - phase) / period).ceil(); // first beat at/after 27 s
        let mut k = 0.0;
        loop {
            let t = phase + k * period;
            if t >= n as f64 { break; }
            let i = t.round() as usize;
            let s = t / FPS;
            let (kick, snare) = if s < 20.0 { (0.004, 0.001) } else if s < 25.0 { (0.006, 0.004) } else if t < drop_start { (0.0, 0.0) } else if s < 60.0 { (0.08, 0.02) } else { (0.004, 0.001) };
            for d in 0..12 {
                if i + d < n {
                    let decay = (-(d as f32) / 4.0).exp();
                    bands[0][i + d] += kick * decay;
                    bands[1][i + d] += kick * 0.7 * decay;
                }
            }
            // snare on the half-beat, and in the build-up 16ths everywhere
            let hs: Vec<f64> = if (20.0..25.0).contains(&s) { (0..4).map(|q| t + q as f64 * period / 4.0).collect() } else { vec![t + period / 2.0] };
            for h in hs {
                let j = h.round() as usize;
                for d in 0..5 { if j + d < n { bands[3][j + d] += snare as f32 * (-(d as f32) / 2.0).exp(); bands[5][j + d] += snare as f32 * 0.5; } }
            }
            k += 1.0;
        }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        (Envelope { full, low: vec![], bands, ..Default::default() }, period, drop_start)
    }

    fn params(toy: &str) -> AutoParams {
        AutoParams { shape: "rhythm".into(), toy: toy.into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, floor: 0.0, density: 0.5, evenness: 0.3, ..Default::default() }
    }

    #[test]
    fn finds_tempo_grid_and_the_drop() {
        let (env, period, drop_start) = song();
        let (info, a) = analyse(&env, &params("vibrate")).unwrap();
        assert!(info.confident, "a steady beat: {info:?}");
        assert!((info.bpm - 130.0).abs() < 0.5, "tempo {}", info.bpm);
        assert!((info.period - period).abs() < 0.2);
        // the grid sits on the kicks (within 20 ms)
        let off = a.beats.iter().map(|&b| { let k = ((b - 12.3) / period).round(); (b - (12.3 + k * period)).abs() }).fold(0.0, f64::max);
        assert!(off < 2.0, "grid off the kicks by {off} frames");
        // the drop starts exactly on its first beat (±1 frame)
        let d = info.drops.first().copied().expect("a drop");
        assert!((d * FPS - drop_start).abs() <= 1.5, "drop at {d} s, should be {:.2} s · {:?}", drop_start / FPS, info.sections);
        assert!(info.sections.iter().any(|s| s.0 == "break" && s.2 > 25.0 && s.1 < 27.0), "{:?}", info.sections);
        assert!(describe(&info).starts_with("130 BPM · drop at 0:27"), "{}", describe(&info));
    }

    #[test]
    fn vibe_hits_on_every_beat_of_the_drop_silent_break() {
        let (env, period, drop_start) = song();
        let (pts, _) = generate(&env, &params("vibrate")).unwrap();
        let at = |ms: f64| pts.iter().filter(|x| (x.0 - ms).abs() <= 15.0).map(|x| x.1).reduce(f64::max);
        // first beat of the drop: full power
        assert_eq!(at((drop_start * 10.0).round()), Some(100.0), "drop hit at {:.0} ms", drop_start * 10.0);
        // every following beat in the drop is a hard hit, with a deep gap between
        for k in 1..20 {
            let t = ((drop_start + k as f64 * period) * 10.0).round();
            let v = at(t).unwrap_or(-1.0);
            assert!(v >= 82.0, "beat {k} at {t} ms: {v}");
        }
        let gaps = pts.iter().filter(|x| x.0 > drop_start * 10.0 + 500.0 && x.0 < 50_000.0).map(|x| x.1).fold(100.0, f64::min);
        assert!(gaps <= 30.0, "deep gaps between the hits: {gaps}");
        // the break is silent
        assert!(pts.iter().filter(|x| x.0 > 25_300.0 && x.0 < drop_start * 10.0 - 20.0).all(|x| x.1 == 0.0));
        // Range scales it: depth 0.5 → nothing above 50
        let (half, _) = generate(&env, &AutoParams { depth: 0.5, ..params("vibrate") }).unwrap();
        assert!(half.iter().all(|x| x.1 <= 50.0));
    }

    #[test]
    fn stroke_slams_land_on_the_beats() {
        let (env, period, drop_start) = song();
        let (pts, _) = generate(&env, &params("stroke")).unwrap();
        for k in 0..20 {
            let t = ((drop_start + k as f64 * period) * 10.0).round();
            let bottom = pts.iter().filter(|x| (x.0 - t).abs() <= 15.0).map(|x| x.1).reduce(f64::min);
            assert_eq!(bottom, Some(10.0), "slam {k} lands at {t} ms");
            let up = pts.iter().filter(|x| (x.0 - (t - period * 3.0)).abs() <= 15.0).map(|x| x.1).reduce(f64::max);
            assert_eq!(up, Some(95.0), "the top 30 % of a beat before slam {k}");
            // the snare on the half beat gets a shorter stroke (like people script PMVs)
            let mid = (t + period * 5.0).round();
            let hb = pts.iter().filter(|x| (x.0 - mid).abs() <= 15.0).map(|x| x.1).reduce(f64::min);
            assert_eq!(hb, Some(32.0), "half-beat stroke after slam {k}");
        }
        // in the break: slow strokes, not deeper than 35, at most one every other beat
        let brk: Vec<&(f64, f64)> = pts.iter().filter(|x| x.0 > 25_100.0 && x.0 < drop_start * 10.0 - period * 3.0 - 5.0).collect();
        assert!(!brk.is_empty() && brk.iter().all(|x| x.1 >= 35.0), "{brk:?}");
        // Detail low = half time in the drop: half as many slams (and no half-beat strokes)
        let (ht, _) = generate(&env, &AutoParams { density: 0.2, ..params("stroke") }).unwrap();
        let slams = |p: &[(f64, f64)]| p.iter().filter(|x| x.1 == 10.0 && x.0 > drop_start * 10.0 && x.0 < 59_000.0).count();
        let (full_n, half_n) = (slams(&pts), slams(&ht));
        assert!((half_n as f64 / full_n as f64 - 0.5).abs() < 0.1, "{full_n} vs {half_n}");
        assert!(!ht.iter().any(|x| x.1 == 32.0), "no half-beat strokes in half time");
    }

    /// The same song, but in the break only the kick stops – the snares (mids) keep going: a "pump", not silence.
    #[test]
    fn a_break_where_the_mids_go_on_is_a_pump() {
        let (mut env, period, drop_start) = song();
        let n = env.full.len();
        let mut k = 0.0;
        loop {
            let t = 12.3 + k * period;
            if t >= drop_start { break; }
            if t >= 2500.0 {
                for d in 0..5 {
                    let j = (t + period / 2.0).round() as usize + d;
                    if j < n { env.bands[3][j] += 0.003 * (-(d as f32) / 2.0).exp(); }
                    let i = t.round() as usize + d;
                    if i < n { env.bands[3][i] += 0.003 * (-(d as f32) / 2.0).exp(); }
                }
            }
            k += 1.0;
        }
        env.full = (0..n).map(|i| env.bands.iter().map(|b| b[i]).sum()).collect();
        let (info, _) = analyse(&env, &params("vibrate")).unwrap();
        assert!(info.sections.iter().any(|s| s.0 == "pump" && s.1 < 27.0 && s.2 > 25.5), "{:?}", info.sections);
        let (pts, _) = generate(&env, &params("vibrate")).unwrap();
        let in_pump: Vec<f64> = pts.iter().filter(|x| x.0 > 25_600.0 && x.0 < drop_start * 10.0 - 30.0).map(|x| x.1).collect();
        assert!(in_pump.iter().any(|&v| v >= 40.0), "pulses in the pump: {in_pump:?}");
        assert!(in_pump.iter().all(|&v| v <= 70.0), "softer than the drop: {in_pump:?}");
        // the drop still starts with its full hit
        let first = pts.iter().filter(|x| (x.0 - drop_start * 10.0).abs() <= 15.0).map(|x| x.1).fold(0.0, f64::max);
        assert_eq!(first, 100.0);
    }

    /// A made-up PMV: 40 s at 128 BPM, then the next song at 150 BPM (kick on the beat, snare on the half beat).
    fn two_songs() -> (Envelope, f64, f64, f64) {
        let n = 8000;
        let (p1, p2) = (6000.0 / 128.0, 6000.0 / 150.0);
        let cut = 4000.0;
        let mut bands = vec![vec![1e-7f32; n]; BANDS.len()];
        let mut hit = |t: f64, kick: f32, snare: f32| {
            let i = t.round() as usize;
            for d in 0..12 { if i + d < n { let e = (-(d as f32) / 4.0).exp(); bands[0][i + d] += kick * e; bands[1][i + d] += kick * 0.7 * e; } }
            let j = i + 1;
            let _ = j;
            for d in 0..5 { if i + d < n { bands[3][i + d] += snare * (-(d as f32) / 2.0).exp(); bands[5][i + d] += snare * 0.5; } }
        };
        let mut t = 7.0;
        while t < cut { hit(t, 0.05, 0.0); hit(t + p1 / 2.0, 0.0, 0.012); t += p1; }
        let mut t = cut + 13.0;
        while t < n as f64 { hit(t, 0.05, 0.0); hit(t + p2 / 2.0, 0.0, 0.012); t += p2; }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        (Envelope { full, low: vec![], bands, ..Default::default() }, p1, p2, cut)
    }

    #[test]
    fn follows_a_tempo_change() {
        let (env, p1, p2, cut) = two_songs();
        let (info, a) = analyse(&env, &params("vibrate")).unwrap();
        assert!(info.confident);
        let t: Vec<&(f64, f64, f64)> = info.tempos.iter().filter(|t| t.2 > 0.0).collect();
        assert_eq!(t.len(), 2, "two tempos: {:?}", info.tempos);
        assert!((t[0].2 - 128.0).abs() < 1.0 && (t[1].2 - 150.0).abs() < 1.0, "{:?}", info.tempos);
        assert!((t[1].0 * FPS - cut).abs() < 400.0, "the change near 40 s: {:?}", info.tempos);
        // each song's beats sit on its own kicks (within 30 ms)
        for &b in &a.beats {
            let (ph, p) = if b < cut - 300.0 { (7.0, p1) } else if b > cut + 300.0 { (cut + 13.0, p2) } else { continue };
            let off = ((b - ph) / p - ((b - ph) / p).round()).abs() * p;
            assert!(off <= 3.0, "beat at {:.2} s is {off:.1} frames off its song's grid", b / FPS);
        }
        assert!(describe(&info).starts_with("128 → 150 BPM"), "{}", describe(&info));
    }

    /// Kicks on the beat, but much louder hi-hats on every off-beat: the beat must stay on the kick.
    #[test]
    fn loud_offbeat_hats_dont_move_the_beat() {
        let n = 6000;
        let p = 6000.0 / 124.0;
        let mut bands = vec![vec![1e-7f32; n]; BANDS.len()];
        let mut t = 11.0;
        while t < n as f64 {
            let i = t.round() as usize;
            for d in 0..12 { if i + d < n { let e = (-(d as f32) / 4.0).exp(); bands[0][i + d] += 0.04 * e; bands[1][i + d] += 0.03 * e; } }
            let j = (t + p / 2.0).round() as usize;
            for d in 0..4 { if j + d < n { for k in 4..7 { bands[k][j + d] += 0.08 * (-(d as f32) / 1.5).exp(); } } }
            t += p;
        }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        let env = Envelope { full, low: vec![], bands, ..Default::default() };
        let (info, a) = analyse(&env, &params("vibrate")).unwrap();
        assert!(info.confident && (info.bpm - 124.0).abs() < 1.0, "{info:?}");
        let on_kick = a.beats.iter().filter(|&&b| { let x = (b - 11.0) / p; (x - x.round()).abs() * p <= 3.0 }).count();
        assert!(on_kick as f64 >= 0.9 * a.beats.len() as f64, "{on_kick} of {} beats on the kick", a.beats.len());
    }

    /// The made-up song winds up (busier, louder drums) before its drop: that's a build-up, and the vibration
    /// speeds up in it.
    #[test]
    fn finds_the_build_up_and_speeds_up_in_it() {
        let (env, period, drop_start) = song();
        let (info, _) = analyse(&env, &params("vibrate")).unwrap();
        assert!(info.sections.iter().any(|s| s.0 == "build-up" && s.1 < 23.0 && s.2 > 24.0), "{:?}", info.sections);
        let (pts, _) = generate(&env, &params("vibrate")).unwrap();
        // in the last beats before the pause: more than one peak per beat
        let a = (drop_start - 6.0 * period) * 10.0 - 2600.0;
        let peaks = pts.windows(3).filter(|w| w[1].0 > a && w[1].0 < 25_000.0 && w[1].1 > w[0].1 && w[1].1 >= w[2].1).count();
        let beats = ((25_000.0 - a) / (period * 10.0)).floor() as usize;
        assert!(peaks > beats, "{peaks} peaks in {beats} beats");
    }

    #[test]
    fn no_steady_beat_is_said_honestly() {
        // irregular noise bursts, no tempo
        let n = 5000;
        let mut bands = vec![vec![1e-6f32; n]; BANDS.len()];
        let mut x: u64 = 12345;
        for i in 0..n {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let r = ((x >> 33) as f32) / (1u64 << 31) as f32;
            for b in bands.iter_mut() { b[i] = 1e-4 * (0.5 + r); }
        }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        let env = Envelope { full, low: vec![], bands, ..Default::default() };
        let (pts, info) = generate(&env, &params("vibrate")).unwrap();
        assert!(!info.confident && pts.is_empty(), "{info:?}");
    }

    /// Your own video, from its kept sound analysis: STEAMYTOY_SND=path\to\file.snd cargo test real_song -- --ignored --nocapture
    #[test]
    #[ignore]
    fn real_song() {
        let p = std::env::var("STEAMYTOY_SND").expect("STEAMYTOY_SND");
        let env = crate::autoscript::decode(&std::fs::read(p).unwrap()).unwrap();
        let (pts, info) = generate(&env, &params("vibrate")).unwrap();
        println!("{} · confident {} · {} points", describe(&info), info.confident, pts.len());
        for s in &info.sections { println!("  {:9} {:7.2} – {:7.2} s", s.0, s.1, s.2); }
        let hits: Vec<f64> = pts.iter().filter(|x| x.0 > 30_000.0 && x.0 < 32_500.0 && x.1 >= 82.0).map(|x| x.0 / 1000.0).collect();
        println!("hits after the first drop: {hits:?}");
    }
}

#[cfg(test)]
mod parts_tests {
    use crate::autoscript::AutoParams;

    #[test]
    fn the_new_settings_change_the_script_and_the_defaults_dont() {
        let (env, _, _) = super::tests::song();
        let base = AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, floor: 0.0, ..Default::default() };
        let (a, _) = super::generate(&env, &base).unwrap();
        assert!(a.len() > 50);
        // the defaults are neutral: the same script twice
        let (b, _) = super::generate(&env, &AutoParams { ..base.clone() }).unwrap();
        assert_eq!(a, b);
        // half speed everywhere: fewer points; double time: more
        let half = AutoParams { spd_groove: 0.5, spd_drop: 0.5, spd_build: 0.5, ..base.clone() };
        let dbl = AutoParams { spd_groove: 2.0, spd_drop: 2.0, spd_build: 2.0, ..base.clone() };
        assert!(super::generate(&env, &half).unwrap().0.len() < a.len());
        assert!(super::generate(&env, &dbl).unwrap().0.len() > a.len());
        // the mixer at 0: those parts stay at the bottom
        let quiet = AutoParams { mix_groove: 0.0, mix_drop: 0.0, mix_build: 0.0, mix_break: 0.0, ..base.clone() };
        let q = super::generate(&env, &quiet).unwrap().0;
        assert!(q.iter().filter(|x| x.1 > 5.0).count() < a.iter().filter(|x| x.1 > 5.0).count());
        // pushed 30 ms later: the first point moves too
        let pushed = AutoParams { push_ms: 30.0, ..base.clone() };
        let pz = super::generate(&env, &pushed).unwrap().0;
        assert!(pz.iter().zip(a.iter()).any(|(x, y)| (x.0 - y.0 - 30.0).abs() < 1.5));
    }
}

#[cfg(test)]
mod dump_tests {
    /// Hand-made scripts (steamytoy dev): dump a kept sound analysis as JSON – beats, parts, drops, the bands per
    /// beat. `STEAMY_SND=<file.snd> STEAMY_OUT=<out.json> cargo test dump_analysis -- --ignored`
    #[test]
    #[ignore]
    fn dump_analysis() {
        let src = std::env::var("STEAMY_SND").expect("STEAMY_SND");
        let out = std::env::var("STEAMY_OUT").expect("STEAMY_OUT");
        let env = crate::autoscript::decode(&std::fs::read(&src).unwrap()).expect("not a sound file");
        let p = crate::autoscript::AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, ..Default::default() };
        let (info, a) = super::analyse(&env, &p).expect("no analysis");
        let n = env.len();
        // per beat: the energy of each band around the beat (max over the beat's first 60 ms) and the kick value
        let per_beat: Vec<serde_json::Value> = a.beats.iter().enumerate().map(|(k, &b)| {
            let i = (b.round() as usize).min(n - 1);
            let bands: Vec<f64> = env.bands.iter().map(|band| band[i..(i + 6).min(n)].iter().cloned().fold(0f32, f32::max) as f64).collect();
            serde_json::json!({ "t": b * 10.0, "per": a.periods[k] * 10.0, "kick": a.kick[i], "drive": a.drive[i], "sec": a.section_at(i).0, "bands": bands })
        }).collect();
        // the whole sound, every 50 ms: total and per band
        let env50: Vec<serde_json::Value> = (0..n).step_by(5).map(|i| {
            serde_json::json!({ "t": i * 10, "full": env.full[i], "bands": env.bands.iter().map(|b| b[i]).collect::<Vec<f32>>() })
        }).collect();
        let j = serde_json::json!({ "bpm": info.bpm, "confident": info.confident, "drops": info.drops, "sections": info.sections,
            "tempos": info.tempos, "frames": n, "beats": per_beat, "env50": env50, "peaks": a.peaks.iter().map(|x| x * 10.0).collect::<Vec<f64>>() });
        std::fs::write(&out, serde_json::to_string(&j).unwrap()).unwrap();
        println!("bpm {} confident {} beats {} sections {:?}", info.bpm, info.confident, a.beats.len(), info.sections);
    }
}

#[cfg(test)]
mod loop_tests {
    use crate::autoscript::{AutoParams, Envelope};
    /// A 7 s loop at 130 BPM (kick on every beat): too short for the tempo map on its own – as a loop it's found.
    #[test]
    fn a_short_loop_finds_its_beat() {
        let n = 727usize;
        let per = 6000.0 / 130.0;
        let mut bands = vec![vec![0.002f32; n]; 7];
        let mut t = 3.0;
        while t < n as f64 { let i = t.round() as usize; for d in 0..10 { if i + d < n { let k = 0.08 * (-(d as f32) / 3.0).exp(); bands[0][i + d] += k; bands[1][i + d] += k * 0.7; } } t += per; }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        let env = Envelope { full, low: vec![], bands, ..Default::default() };
        let p = AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, ..Default::default() };
        let (pts, info) = super::generate(&env, &p).expect("a script");
        assert!(info.confident, "the beat of a short loop is found: {info:?}");
        assert!((info.bpm - 130.0).abs() < 2.0, "{}", info.bpm);
        assert!(pts.len() > 20 && pts.last().unwrap().0 <= n as f64 * 10.0, "{} points, last at {:?}", pts.len(), pts.last());
        let (beats, _) = super::beat_grid(&env, &p).expect("a grid");
        assert!(beats.len() >= 12 && beats.iter().all(|&b| b >= 0.0 && b < n as f64 * 10.0), "{beats:?}");
    }
}

#[cfg(test)]
mod gen_dump_tests {
    /// steamytoy dev: make the steamyscript for a kept sound file with the default settings and print it coarsely.
    /// `STEAMY_SND=<file.snd> cargo test gen_from_snd -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn gen_from_snd() {
        let env = crate::autoscript::decode(&std::fs::read(std::env::var("STEAMY_SND").unwrap()).unwrap()).unwrap();
        for toy in ["vibrate", "stroke"] {
            let p = crate::autoscript::AutoParams { shape: "rhythm".into(), toy: toy.into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, auto_recipe: "auto".into(), ..Default::default() };
            let (pts, note, map) = crate::autoscript::generate_with_note(&env, &p);
            println!("{toy}: {} points · {note} · recipe {:?}", pts.len(), map.and_then(|m| m.recipe));
            let zero = pts.iter().filter(|x| x.1 <= 1.0).count();
            println!("  points at 0: {} of {}", zero, pts.len());
            let line: String = pts.iter().take_while(|x| x.0 < 3000.0).map(|x| format!("{}:{} ", x.0 as i64, x.1 as i64)).collect();
            println!("  first 3 s: {line}");
        }
        let p = crate::autoscript::AutoParams { shape: "sound".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, ..Default::default() };
        let (pts, _, _) = crate::autoscript::generate_with_note(&env, &p);
        let line: String = pts.iter().take_while(|x| x.0 < 2000.0).map(|x| format!("{}:{} ", x.0 as i64, x.1 as i64)).collect();
        println!("follow the sound, first 2 s: {line}");
    }
}

#[cfg(test)]
mod magic_tests {
    use crate::autoscript::AutoParams;
    fn base() -> AutoParams { AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, floor: 0.0, ..Default::default() } }
    #[test]
    fn contrast_leaves_silence_between_the_hits() {
        let (env, _, drop_start) = super::tests::song();
        let t0 = drop_start * 10.0 + 3000.0;
        let on = super::generate(&env, &base()).unwrap().0;
        let off = super::generate(&env, &AutoParams { contrast: false, ..base() }).unwrap().0;
        let low = |v: &Vec<(f64, f64)>| v.iter().filter(|x| x.0 > t0 && x.0 < t0 + 8000.0 && x.1 <= 2.0).count();
        assert!(low(&on) > low(&off), "with contrast the drop has more silence: {} vs {}", low(&on), low(&off));
    }
    #[test]
    fn it_goes_quiet_right_before_the_drop() {
        let (env, period, drop_start) = super::tests::song();
        let pts = super::generate(&env, &base()).unwrap().0;
        let (a, b) = ((drop_start - period * 1.6) * 10.0, (drop_start - period * 0.3) * 10.0);
        let before: Vec<f64> = pts.iter().filter(|x| x.0 > a && x.0 < b).map(|x| x.1).collect();
        assert!(!before.is_empty() && before.iter().all(|&v| v <= 5.0), "quiet before the drop: {before:?}");
        let hit = pts.iter().filter(|x| (x.0 - drop_start * 10.0).abs() < 60.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(hit >= 95.0, "then the drop hits: {hit}");
    }
    #[test]
    fn auto_recipe_picks_one_and_says_why() {
        let (env, _, _) = super::tests::song();
        let (_, info) = super::generate(&env, &AutoParams { auto_recipe: "auto".into(), ..base() }).unwrap();
        let (id, why) = info.recipe.expect("a recipe");
        assert!(!id.is_empty() && !why.is_empty());
    }
    #[test]
    fn cuts_accent_their_beats() {
        let (env, period, drop_start) = super::tests::song();
        let cut = (drop_start + period * 9.0) * 10.0;    // a beat inside the drop
        let p = AutoParams { cut_accent: 1.0, mix_drop: 0.8, ..base() };
        let plain = super::generate(&env, &p).unwrap().0;
        let with = super::generate(&env, &AutoParams { cuts: vec![cut], ..p.clone() }).unwrap().0;
        let at = |v: &Vec<(f64, f64)>| v.iter().filter(|x| (x.0 - cut).abs() < 40.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(at(&with) > at(&plain), "the cut's beat is stronger: {} vs {}", at(&with), at(&plain));
    }
}
