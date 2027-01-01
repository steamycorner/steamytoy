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
//!    a break; a stroker's Beat is made from these same hits, each one a stroke
//!    all the way in (`autoscript::beat_strokes`). The biggest drop hits hardest.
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
/// (MIN_COMB, NO_BEAT and JUMP are in `Ear` now)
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

/// Classic's ear: the dials of the beat finder (#50, teaching it soft beats). The app always uses `Ear::DEFAULT`; only the song lab's
/// search (tests, job 039) tries other values, per thread, against Pro's beat AI as the answer sheet.
/// 1.54.0: DEFAULT is job 039's winner (38 236 tries on a second PC; 128 music videos: 0.596 → 0.694 of Pro's beats heard, the 44 kept
/// aside 0.601 → 0.687, no beat 4 → 0; 52 songs better, 10 worse – softer mixes and placing on the old curve were tried and lost).
/// It listens to the hi-hats and snare more and the sub-bass much less, pulls less to 120 BPM, follows tempo changes more easily.
/// The sub-bass weight is 0.2, not the search's 0.0: with none a song whose kick has no click (Classic's own test song) got
/// 131 BPM instead of 130 and drifted off the beat; 0.2 costs nothing on the songs kept aside (0.687 against 0.681).
/// The old ear, for comparison: w [1.4, 1.4, 1.0, 0.7, 0.6, 0.5, 0.5], loc 30, no_beat 0.12, jump 0.35, min_comb 1.45, prior 0.4.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Ear {
    /// how much each band's rise counts in the onset curve (20–60, 60–120, 120–250, 250–500, 500–1k, 1–2k, 2–4k Hz)
    pub w: [f64; 7],
    /// the local mean taken off the onset curve (± frames)
    pub loc: usize,
    /// a tempo-map window scoring below this has no real beat
    pub no_beat: f64,
    /// what a tempo change costs in the tempo map
    pub jump: f64,
    /// how much stronger than a wrong tempo a part's grid must be to count as a beat
    pub min_comb: f64,
    /// the pull towards ~120 BPM (0 = none)
    pub prior: f64,
}
impl Ear {
    pub const DEFAULT: Ear = Ear { w: [0.2, 0.15712, 0.82739, 0.40993, 1.67043, 0.42421, 2.62127], loc: 37, no_beat: 0.09229, jump: 0.11088, min_comb: 1.05, prior: 0.09494 };
    /// the ear before 1.54.0 (the song lab compares with it)
    #[allow(dead_code)]
    pub const OLD: Ear = Ear { w: [1.4, 1.4, 1.0, 0.7, 0.6, 0.5, 0.5], loc: 30, no_beat: 0.12, jump: 0.35, min_comb: 1.45, prior: 0.4 };
}
thread_local! { static EAR: std::cell::Cell<Ear> = const { std::cell::Cell::new(Ear::DEFAULT) }; }
pub(crate) fn ear() -> Ear { EAR.with(|e| e.get()) }
/// tests only: this thread's ear (the app never calls it)
#[cfg(test)]
pub(crate) fn set_ear(e: Ear) { EAR.with(|c| c.set(e)); }
/// tests only (the song lab's search): the beats Classic hears with this thread's ear, in frames – none when it isn't sure
#[cfg(test)]
pub(crate) fn heard_beats(env: &Envelope, p: &AutoParams) -> Vec<f64> {
    match analyse(env, p) { Some((info, a)) if info.confident => a.beats, _ => vec![] }
}

/// The onset curve: how strongly the sound rises in each 10 ms frame (spectral flux over the bands, the bass
/// weighted), minus its local mean.
pub(crate) fn onset_curve(env: &Envelope, lo: f64, hi: f64) -> Vec<f64> {
    let n = env.len();
    let mut onset = vec![0.0; n];
    if env.bands.len() == BANDS.len() {
        let bdb: Vec<Vec<f64>> = env.bands.iter().map(|b| b[..n].iter().map(|&x| db(x as f64)).collect()).collect();
        let w = ear().w;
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
    let loc = mean_window(&onset, ear().loc);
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
    let pw = ear().prior;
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
        harm / 2.0 * (1.0 - pw + pw * prior)
    }).collect()
}

const WIN: usize = 800; // 8 s windows for the tempo map …
const HOP: usize = 200; // … every 2 s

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
    let (no_beat, jump) = (ear().no_beat, ear().jump);
    let em = |w: usize, s: usize| if s == l { no_beat } else { scores[w][s] };
    let mut acc: Vec<f64> = (0..=l).map(|s| em(0, s)).collect();
    let mut back: Vec<Vec<usize>> = vec![vec![0; l + 1]; starts.len()];
    for w in 1..starts.len() {
        let (bi, bv) = argmax(&acc);
        let mut next = vec![0.0; l + 1];
        for s in 0..=l {
            let mut best = (s, acc[s]);
            let mut consider = |p: usize, v: f64| if v > best.1 { best = (p, v) };
            consider(bi, bv - jump);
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

/// 1.25.0: how far the drums slide away from one even grid over a piece (measured with Beat This! on 16 songs: in half of them the grid was
/// up to half a beat off by the end – real songs speed up and slow down a little, and so does a wrong digit in the tempo).
/// In 8 s windows every 2 s: how well the drums sit on the grid moved by d, for every d, then the likeliest path, which may only move slowly.
/// So it follows the song and can't jump. Returns (time, how far) – empty when the grid is fine as it is.
fn slide(w: &[f64], wk: &[f64], s: usize, e: usize, ph: f64, q: f64) -> Vec<(f64, f64)> {
    let tau = std::f64::consts::TAU;
    let (len, hop) = (800usize, 200usize);
    if e < s + len + 2 * hop { return vec![]; }
    let m = q.round().max(8.0) as usize;
    let wins: Vec<usize> = (0..).map(|k| s + k * hop).take_while(|&a| a + len <= e).collect();
    let em: Vec<Vec<f64>> = wins.iter().map(|&a| {
        // all the drums, and the kick (what you feel as the beat) as much as all of them together
        let (x1, y1, t1) = comb_at(w, a, a + len, q);
        let (x2, y2, t2) = comb_at(wk, a, a + len, q);
        let (x, y) = (x1 / t1.max(1e-9) + x2 / t2.max(1e-9), y1 / t1.max(1e-9) + y2 / t2.max(1e-9));
        (0..m).map(|d| { let an = tau * (ph + d as f64 * q / m as f64) / q; x * an.cos() + y * an.sin() }).collect()
    }).collect();
    let ring = |a: usize, b: usize| { let d = a.abs_diff(b); d.min(m - d) };
    // it starts on the grid as it was found, or nearly
    let mut acc: Vec<f64> = (0..m).map(|d| em[0][d] - SLIDE_COST * ring(d, 0) as f64 * 0.5).collect();
    let mut back: Vec<Vec<usize>> = vec![(0..m).collect()];
    for k in 1..wins.len() {
        let mut nx = vec![0.0; m]; let mut bk = vec![0; m];
        for d in 0..m {
            let (mut bv, mut bi) = (f64::MIN, d);
            for o in 0..=2 * SLIDE_MAX {
                let f = (d + m + o - SLIDE_MAX) % m;
                let v = acc[f] - SLIDE_COST * o.abs_diff(SLIDE_MAX) as f64;
                if v > bv { bv = v; bi = f; }
            }
            nx[d] = bv + em[k][d]; bk[d] = bi;
        }
        acc = nx; back.push(bk);
    }
    let mut at = argmax(&acc).0;
    let mut path = vec![at; wins.len()];
    for k in (1..wins.len()).rev() { at = back[k][at]; path[k - 1] = at; }
    // unrolled (from one end of the beat over to the other it goes on), and smooth
    let step = q / m as f64;
    let mut d = if path[0] > m / 2 { path[0] as f64 - m as f64 } else { path[0] as f64 };
    let mut out = vec![d * step];
    for k in 1..path.len() { let mut x = path[k] as f64 - path[k - 1] as f64; if x > m as f64 / 2.0 { x -= m as f64; } if x < -(m as f64) / 2.0 { x += m as f64; } d += x; out.push(d * step); }
    if out.iter().all(|x| x.abs() < SLIDE_MIN) { return vec![]; }
    // worth it only when the drums sit clearly better on the new one
    let (old, new): (f64, f64) = (em.iter().map(|x| x[0]).sum(), em.iter().zip(&path).map(|(x, &p)| x[p]).sum());
    if new - old < SLIDE_GAIN * em.len() as f64 { return vec![]; }
    (0..out.len()).map(|k| { let (a, b) = (k.saturating_sub(2), (k + 3).min(out.len())); ((wins[k] + len / 2) as f64, out[a..b].iter().sum::<f64>() / (b - a) as f64) }).collect()
}
const SLIDE_COST: f64 = 0.04;
/// (strict on purpose: with 0.04 more songs were followed, and two that were right before weren't any more)
const SLIDE_GAIN: f64 = 0.22;
const SLIDE_MAX: usize = 3;
const SLIDE_MIN: f64 = 2.5;
fn slid(v: &[(f64, f64)], t: f64) -> f64 {
    if v.is_empty() { return 0.0; }
    let i = v.partition_point(|x| x.0 <= t);
    if i == 0 { return v[0].1; }
    if i >= v.len() { return v[v.len() - 1].1; }
    let (a, b) = (v[i - 1], v[i]);
    a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0).max(1.0)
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
/// (1.56.3, the user: "it almost always thinks there is a bit of music when it is just a sex loop") music fills the sound all
/// the time, a sex scene's slaps and moans have deep quiet gaps between them. (share of the time within 12 dB of the loud
/// parts, how far the quiet fifth lies below them in dB). Test clips: PMVs 0.67–1.00 / 6–15 dB, sex scenes mostly 0.34–0.49 / 16–37 dB.
pub fn sound_fill(env: &Envelope) -> (f64, f64) {
    let mut db: Vec<f64> = env.full.iter().map(|&x| 10.0 * (x as f64 + 1e-12).log10()).collect();
    if db.len() < 100 { return (1.0, 0.0); }
    db.sort_by(|a, b| a.total_cmp(b));
    let at = |q: f64| db[((db.len() as f64 * q) as usize).min(db.len() - 1)];
    let top = at(0.95);
    let fill = db.iter().filter(|&&x| x > top - 12.0).count() as f64 / db.len() as f64;
    (fill, top - at(0.2))
}
#[cfg(test)]
mod sound_fill_check {
    #[test]
    fn music_fills_slaps_leave_gaps() {
        let mut music = crate::autoscript::Envelope::default();
        music.full = (0..1000).map(|i| 0.3 + 0.2 * ((i as f32) * 0.3).sin().abs()).collect();
        let mut slaps = crate::autoscript::Envelope::default();
        slaps.full = (0..1000).map(|i| if i % 50 < 6 { 0.5 } else { 0.0005 }).collect();
        let (mf, mg) = super::sound_fill(&music);
        let (sf, sg) = super::sound_fill(&slaps);
        assert!(mf > 0.9 && mg < 6.0, "music {mf} {mg}");
        assert!(sf < 0.2 && sg > 25.0, "slaps {sf} {sg}");
    }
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
            if strength >= ear().min_comb {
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
            let off = slide(&comb_w, &kick_w, s, e, ph, q);
            let mut g = ph + ((s as f64 - ph) / q).ceil() * q - 4.0 * q;
            while g < e as f64 + 4.0 * q {
                let t = g + slid(&off, g);
                g += q;
                if t < s as f64 || t >= e as f64 { continue; }
                // a new grid right after an old beat: no double hit
                if beats.last().map(|&l| t - l >= q * 0.55).unwrap_or(true) {
                    beats.push(t);
                    beat_part.push(pi);
                }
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
    // (1.115.0 A + C) a steamyheroscript: the beat bar's dots are the beats, exactly, one hit each
    let ext = bar_beats(p, n).or_else(|| ext_beats(p, n, &env.full));
    let (beats, has_beat) = match &ext {
        Some(e) => (e.clone(), { let mut v = vec![false; n]; for w in e.windows(2) { if w[1] - w[0] < 150.0 { let (a, b) = (w[0] as usize, (w[1] as usize).min(n)); if a < b { for x in &mut v[a..b] { *x = true; } } } } v }),   // (bug hunt F20: `a < b` – beats from a hand-changed file that aren't in rising order crashed the maker here; rising ones go exactly as before)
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
    // (2.0's TODO 120: always the whole bass. The chosen range says which hits count, never where the song's parts are)
    let fk = level(&env.range_energy(20.0, 200.0, n), 4);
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
    Some((info, Analysis { n, beats, periods, sections, drive, kick, kick_hits, peaks }))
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

/// What the pattern builder needs from the analysis.
#[derive(Clone)]
#[cfg_attr(not(test), allow(dead_code))]
pub struct Analysis {
    n: usize,
    beats: Vec<f64>,
    /// the beat period at each beat
    periods: Vec<f64>,
    sections: Vec<(&'static str, usize, usize)>,
    /// (what `heard_json` shows the tests)
    drive: Vec<f64>,
    kick: Vec<f64>,
    kick_hits: Vec<f64>,
    peaks: Vec<f64>,
}

#[cfg(test)]
impl Analysis {
    fn section_at(&self, f: usize) -> (&'static str, usize, usize) {
        self.sections.iter().find(|s| s.1 <= f && f < s.2).copied().unwrap_or(("calm", f, f + 1))
    }
}

/// (tests only, TODO 102) everything heard in a song, to try out ways of writing it outside of steamytoy
#[cfg(test)]
pub(crate) fn heard_json(env: &Envelope, p: &AutoParams) -> serde_json::Value {
    let Some((info, a)) = analyse_cached(env, p) else { return serde_json::Value::Null };
    serde_json::json!({ "sure": info.confident, "beats": a.beats, "sections": a.sections, "parts": hits::parts(env, &a), "kick_hits": a.kick_hits, "peaks": a.peaks, "kick": a.kick, "drive": a.drive, "full": env.full, "bands": env.bands })
}

/// Build the "On the beat" script. Returns the points and the analysis summary (None: too short).
/// The last analysis, kept: moving Strength, Dynamics or Detail rebuilds the script from it instantly (only
/// another sound or frequency range analyses again – for an hour-long video that takes a second or more).
static LAST: std::sync::Mutex<Option<(u64, RhythmInfo, std::sync::Arc<Analysis>)>> = std::sync::Mutex::new(None);

/// steamytoy Pro: Beat This!'s beats as frames – only with the switch on, enough of them and steady (a beat that
/// wanders more than 15 % from bar to bar is no beat – moans and slaps don't make one)
fn bar_beats(p: &AutoParams, n: usize) -> Option<Vec<f64>> {
    let b = p.bar.as_ref()?;
    let f: Vec<f64> = b.beats.iter().map(|ms| ms / 10.0).filter(|&x| x >= 0.0 && x < n as f64).collect();
    (f.len() >= 8).then_some(f)
}
fn ext_beats(p: &AutoParams, n: usize, full: &[f32]) -> Option<Vec<f64>> {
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
    // (a stroker keeps the beats as they are)
    (steady >= 0.7).then(|| even_tempos(f, full))
}

/// (1.209.1, TODO 323 c, CLIP 0274: 110, then 125, and a beat was missing at 2:28) A song with two tempos never counted as steady, so its
/// missing beats stayed missing. Now each tempo is looked at by itself: a new one starts where the beats around change by more than 6 %
fn even_tempos(f: Vec<f64>, full: &[f32]) -> Vec<f64> {
    let g: Vec<f64> = f.windows(2).map(|w| w[1] - w[0]).collect();
    let near = |i: usize| { let mut v = g[i.saturating_sub(8)..(i + 9).min(g.len())].to_vec(); v.sort_by(f64::total_cmp); v[v.len() / 2] };
    // (first beat, last beat, tempo) of every stretch
    let mut parts: Vec<(usize, usize, f64)> = vec![];
    for i in 0..g.len() { let m = near(i); match parts.last_mut() { Some(p) if (m - p.2).abs() <= 0.06 * p.2 => p.1 = i + 1, _ => parts.push((i, i + 1, m)) } }
    if parts.iter().filter(|p| p.1 - p.0 >= 16).count() < 2 { return even_grid(f, full); }
    let mut out: Vec<f64> = vec![];
    for &(s, e, m) in &parts {
        let v = if e - s >= 16 { even_grid(f[s..=e].to_vec(), full) } else { f[s..=e].to_vec() };
        for x in v { if out.last().is_none_or(|&l| x > l + 1e-6 && (x >= f[s] - 1e-6 && (x - l > 0.5 * m || f.contains(&x)))) { out.push(x); } }
    }
    // the seam: beats missing right where the new tempo starts
    let loud = |x: f64, y: f64| { let (x, y) = (x.max(0.0) as usize, (y.max(0.0) as usize).min(full.len())); if y <= x { -90.0 } else { percentile(&full[x..y].iter().map(|&v| 10.0 * (v as f64 + 1e-9).log10()).collect::<Vec<_>>(), 0.5) } };
    let seams: Vec<f64> = parts.iter().skip(1).filter(|p| p.1 - p.0 >= 16).map(|p| f[p.0]).collect();
    let mut i = 0;
    while i + 5 < out.len() {
        let (gap, m) = (out[i + 1] - out[i], (out[i + 5] - out[i + 1]) / 4.0);
        let k = (gap / m).round();
        if seams.iter().any(|s| (out[i] - s).abs() < 6.0 * m) && (2.0..=4.0).contains(&k) && (gap / m - k).abs() <= 0.15 && out[i + 1..i + 6].windows(2).all(|w| (w[1] - w[0] - m).abs() <= 0.06 * m)
            && loud(out[i], out[i + 1]) >= loud(out[i + 1], out[i + 5]) - 6.0 {
            let (x, step) = (out[i], gap / k); for q in 1..k as usize { out.insert(i + q, x + step * q as f64); } i += k as usize;
        } else { i += 1; }
    }
    out
}

/// (CLIP 302: house at 130 all the way, and where the bass was away the AI counted 160, left three beats out, or one in between) A song that
/// keeps its tempo keeps its beat: where a whole number of beats fits between two steady stretches, they're put in evenly
fn even_grid(f: Vec<f64>, full: &[f32]) -> Vec<f64> {
    let level = |x: f64, y: f64| { let (x, y) = (x.max(0.0) as usize, (y.max(0.0) as usize).min(full.len())); if y <= x { -90.0 } else { percentile(&full[x..y].iter().map(|&v| 10.0 * (v as f64 + 1e-9).log10()).collect::<Vec<_>>(), 0.5) } };
    let mut g: Vec<f64> = f.windows(2).map(|w| w[1] - w[0]).collect(); if g.len() < 16 { return f; }
    g.sort_by(f64::total_cmp); let beat = g[g.len() / 2];
    let on: Vec<bool> = f.windows(2).map(|w| (w[1] - w[0] - beat).abs() <= 0.06 * beat).collect();
    if (on.iter().filter(|x| **x).count() as f64) < 0.8 * on.len() as f64 { return f; }
    // the steady stretches: (first beat, last beat), at least four gaps long
    let mut runs: Vec<(usize, usize)> = vec![]; let mut i = 0;
    while i < on.len() { if !on[i] { i += 1; continue; } let s = i; while i < on.len() && on[i] { i += 1; } if i - s >= 4 { runs.push((s, i)); } }
    let Some(&(first, _)) = runs.first() else { return f; };
    let mut out: Vec<f64> = vec![];
    if first > 0 && f[first] - f[0] > 10.5 * beat { out.extend_from_slice(&f[..first]); }
    else if first > 0 { let mut t = f[first] - beat; while t >= (f[0] - 0.5 * beat).max(0.0) { out.push(t); t -= beat; } out.reverse(); }
    for (k, &(s, e)) in runs.iter().enumerate() {
        out.extend_from_slice(&f[s..=e]);
        let Some(&(next, _)) = runs.get(k + 1) else { out.extend_from_slice(&f[e + 1..]); break; };
        let gap = f[next] - f[e]; let m = (gap / beat).round();
        // (a real break without a beat stays one)
        // (CLIP 380: and so does a pause between two hits, the music has to go on as loud as around it)
        let around = level(f[e] - 4.0 * beat, f[e]).min(level(f[next], f[next] + 4.0 * beat));
        // longer than ten beats it's no slip: the song plays at half the speed there
        let close = f[e..=next].windows(2).all(|w| w[1] - w[0] < 4.5 * beat) && level(f[e], f[next]) >= around - 4.0;
        if close && (1.0..=10.0).contains(&m) && (gap / beat - m).abs() <= 0.2 { for q in 1..m as usize { out.push(f[e] + gap * q as f64 / m); } } else { out.extend_from_slice(&f[e + 1..next]); }
    }
    out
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
    if let Some(b) = &p.bar { b.beats.len().hash(&mut h); b.beats.iter().take(64).for_each(|x| x.to_bits().hash(&mut h)); }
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
    let ears = env.ears.iter().map(|e| { let e = e.as_bytes(); (0..copies * n * 4).filter_map(|i| e.get((i % (n * 4)).min(e.len().saturating_sub(1))).map(|&b| b as char)).collect() }).collect();
    Some((Envelope { full: tile(&env.full[..n]), low, bands, ears, ..Default::default() }, copies / 2, n))
}
/// steamytoy Pro: a loop played several times in a row – Beat This!'s beats in every copy
fn tile_beats(p: &AutoParams, copies: usize, n: usize) -> AutoParams {
    let mut q = AutoParams { show: None, look: None, ..p.clone() };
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

/// (TODO 180) the beat for a steamyscript's `steamy.beat`: every beat (ms), the downbeats (every 4th, lined up with where the
/// song's parts start) and the tempo. None without a steady beat.
pub fn beat_part(env: &Envelope, p: &AutoParams) -> Option<serde_json::Value> {
    let (beats, secs) = beat_grid(env, p)?;
    if beats.len() < 8 { return None; }
    let gaps: Vec<f64> = { let mut g: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).filter(|g| *g > 0.0).collect(); g.sort_by(|a, b| a.total_cmp(b)); g };
    let gap = *gaps.get(gaps.len() / 2)?;
    if gap <= 0.0 { return None; }
    // which of the four beats is the one: most part starts land on it
    let near = |t: f64| beats.partition_point(|&b| b < t - gap / 2.0);
    let mut score = [0usize; 4];
    for (_, a, _) in secs.iter().filter(|s| s.1 > 0.5) { let i = near(a * 1000.0); if i < beats.len() && (beats[i] - a * 1000.0).abs() < gap / 2.0 { score[i % 4] += 1; } }
    let off = (0..4).max_by_key(|&k| (score[k], 4 - k)).unwrap_or(0);
    let r = |x: f64| x.round();
    Some(serde_json::json!({
        "bpm": (60000.0 / gap * 10.0).round() / 10.0,
        "beats": beats.iter().map(|&b| r(b)).collect::<Vec<_>>(),
        "downs": beats.iter().enumerate().filter(|(i, _)| i % 4 == off).map(|(_, &b)| r(b)).collect::<Vec<_>>(),
    }))
}

fn beat_grid_one(env: &Envelope, p: &AutoParams) -> Option<(Vec<f64>, Vec<(String, f64, f64)>)> {
    let (info, a) = analyse_cached(env, p)?;
    if !info.confident { return None; }
    let beats = a.beats.iter().map(|&b| b * 1000.0 / FPS).collect();
    let secs = a.sections.iter().map(|s| (s.0.to_string(), s.1 as f64 / FPS, s.2 as f64 / FPS)).collect();
    Some((beats, secs))
}

/// The recipes (the same as AP_RECIPES in gen-styles.js): a whole feel as a set of the finer settings.
#[cfg(test)]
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
fn pick_recipe(info: &RhythmInfo) -> String {
    // (TODO 34: a slow burn turned the first minutes of a long video down, CLIP 312 and 291. The strength comes from the song's story; 1.198.2: a stroker's too)
    let drops = info.sections.iter().filter(|s| s.0 == "drop").count();
    if drops == 0 { "no drops – as strong as the song is at each moment".into() } else { format!("{drops} drop{} – as strong as the song is at each moment, quiet before each", if drops == 1 { "" } else { "s" }) }
}

pub fn generate(env: &Envelope, p: &AutoParams) -> Option<(Vec<(f64, f64)>, RhythmInfo)> {
    if p.auto_recipe == "auto" {
        let mut q = p.clone(); q.auto_recipe = String::new();
        let (pts, mut info) = generate(env, &q)?;
        if !info.confident { return Some((pts, info)); }
        info.recipe = Some(("heard".into(), pick_recipe(&info)));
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

/// (1.97.0, TODO 102) **Beat on a vibrator: every beat one hit, accents in fours** – the way the user picked by feel on a real one ("This beat
/// is much better."). A hit goes straight up, has a short top and rings out (the user's own sketch of a bass drum); the big one sits on the kick
/// you hear first; nothing ramps or rolls into it, the toy is quiet before it; and two hits never come closer than a motor can keep apart.
/// The engine's *full hits* keeps every top 150 ms by itself, so the line writes only the moment and the ringing after it.
/// How it was found and measured: analysis/feel 102.
pub(crate) mod hits {
    use super::*;

    /// what one hit needs until the next may come (ms): the 150 ms the engine keeps it, the fall from its height, 80 ms of nothing
    pub(super) fn room(v: f64) -> f64 { 235.0 + v }
    /// (1.147.1, TODO 189) how far `b` must be after `a`. Two hits: `room`. Where the bass itself plays twice a beat (`Hit.small`, a doubled
    /// bass): 230 ms. With the engine's normal 150 ms hold two equal hits half a beat apart at 111 BPM make the motor throb 47 … 91 %:
    /// a beat twice as fast, each with its body (motor.rs's numbers, scratch `motorpy.py`)
    fn apart(a: &Hit, b: &Hit) -> f64 {
        if a.small || b.small { 230.0 } else { room(a.v) }
    }

    /// the hits you hear: (frame, a low one – a kick or a bass – or a snare, how loud 0 … 1)
    fn heard(env: &Envelope, n: usize) -> Vec<(usize, bool, f64)> {
        let banded = env.bands.len() == BANDS.len();
        if n < 12 || !banded && env.low.len() < n { return vec![]; }
        let mut out = vec![];
        for (low, ks) in [(true, 1..3), (false, 3..6)] {
            if !banded && !low { continue; }
            let e = |i: usize| -> f64 { if banded { ks.clone().map(|k| (env.bands[k][i] as f64).powi(2)).sum() } else { (env.low[i] as f64).powi(2) } };
            let d: Vec<f64> = (0..n).map(|i| 10.0 * (e(i) + 1e-9).log10()).collect();
            let top = { let mut s = d.clone(); s.sort_by(|a, b| a.total_cmp(b)); s[(n as f64 * 0.97) as usize] };
            let max = |a: usize, b: usize| d[a..b].iter().copied().fold(f64::MIN, f64::max);
            let nov: Vec<f64> = (0..n).map(|i| if i < 5 || i + 4 >= n || max(i, i + 4) <= top - 20.0 { 0.0 } else { (max(i, i + 4) - d[i - 5..i - 1].iter().sum::<f64>() / 4.0).max(0.0) }).collect();
            let (mut i, mut last) = (5, None::<usize>);
            while i + 5 < n {
                if nov[i] >= 7.0 && nov[i] >= nov[i.saturating_sub(6)..(i + 7).min(n)].iter().copied().fold(0.0, f64::max) {
                    // the moment itself: the steepest 10 ms
                    let k = (i - 2..i + 5).fold(i - 2, |b, q| if d[q] - d[q - 1] > d[b] - d[b - 1] { q } else { b });
                    // (1.100.1: the filters and the curve's steepest point come 30 to 40 ms after the moment you hear, measured on the
                    // raw sound of 7 PMVs, so every hit sat that much behind the beat: the moment itself)
                    if last.map_or(true, |l| k >= l + 10) { out.push((k.saturating_sub(HEARD_LATE), low, ((max(k, (k + 5).min(n)) - (top - 16.0)) / 16.0).clamp(0.0, 1.0))); last = Some(k); i += 6; }
                }
                i += 1;
            }
        }
        out.sort_by_key(|x| x.0);
        out
    }

    const HEARD_LATE: usize = 3;   // frames of 10 ms

    /// the hit you hear nearest to a beat (70 ms at most), a low one first
    fn near(b: f64, heard: &[(usize, bool, f64)]) -> Option<f64> {
        let (i, j) = (heard.partition_point(|o| (o.0 as f64) < b - 7.0), heard.partition_point(|o| o.0 as f64 <= b + 7.0));
        let worth = |o: &(usize, bool, f64)| o.2 - (o.0 as f64 - b).abs() / 30.0;
        let best = |low: bool| heard[i..j].iter().filter(|o| o.1 || !low).max_by(|x, y| worth(x).total_cmp(&worth(y)));
        best(true).or_else(|| best(false)).map(|o| o.0 as f64)
    }

    /// (1.97.2, TODO 112, the user on CLIP 272 at 0:44: "it has already vibrations but the real drop is where my arrow is") **Where the music
    /// really comes in and stays.** A lone boom a bar before it made a drop start too early. So: each beat's loudness in dB, and how much the
    /// four beats from here are above the four before. One boom can't carry a bar. Two things follow from it:
    /// a drop goes to the biggest such step near it, and a drop that comes back after a quiet bar inside a long one is a drop of its own.
    fn settle(env: &Envelope, a: &Analysis, n: usize, parts: &mut Vec<(&'static str, usize, usize)>) {
        let m = a.beats.len(); if m < 12 { return; }
        let lv: Vec<f64> = a.beats.windows(2).map(|w| {
            let (x, y) = ((w[0] - 2.0).max(0.0) as usize, ((w[1] - 2.0).max(0.0) as usize).min(n));
            if y <= x { -90.0 } else { 10.0 * (env.full[x..y].iter().map(|&v| v as f64).sum::<f64>() / (y - x) as f64 + 1e-9).log10() }
        }).collect();
        let mean = |x: usize, y: usize| lv[x..y].iter().sum::<f64>() / (y - x) as f64;
        let step: Vec<f64> = (0..m).map(|k| if k < 4 || k + 5 > m { 0.0 } else { mean(k, k + 4) - mean(k - 4, k) }).collect();
        // (TODO 120, CLIP 291: the bass comes in a beat after the hats get louder, and that's where you hear it) the bass per beat, in dB,
        // nothing under 20 dB below its top; and how much loudness and bass together are above the four beats before
        let banded = env.bands.len() == BANDS.len();
        let bass: Vec<f64> = if !banded { lv.iter().map(|x| 2.0 * x).collect() } else {
            let v: Vec<f64> = a.beats.windows(2).map(|w| {
                let (x, y) = ((w[0] - 2.0).max(0.0) as usize, ((w[1] - 2.0).max(0.0) as usize).min(n));
                if y <= x { -90.0 } else { 10.0 * ((x..y).map(|i| (0..3).map(|b| (env.bands[b][i] as f64).powi(2)).sum::<f64>()).sum::<f64>() / (y - x) as f64 + 1e-12).log10() }
            }).collect();
            let top = percentile(&v, 0.9);
            v.into_iter().map(|x| x.max(top - 20.0)).collect()
        };
        let power = |x: usize, y: usize| (2.0 * mean(x, y) + bass[x..y].iter().sum::<f64>() / (y - x) as f64) / 2.0;
        let jump: Vec<f64> = (0..m).map(|k| if k < 4 || k + 5 > m { 0.0 } else { power(k, k + 4) - power(k - 4, k) }).collect();
        let at = |k: usize| a.beats[k].round() as usize;
        let high = percentile(&lv, 0.8);
        // 1. the drops that are there
        let mut i = 0;
        while i < parts.len() {
            if parts[i].0 == "drop" && (i == 0 || parts[i - 1].0 != "drop") {
                let (s, e) = (parts[i].1, parts[i].2);
                let k = (0..m).min_by(|&x, &y| (a.beats[x] - s as f64).abs().total_cmp(&(a.beats[y] - s as f64).abs())).unwrap_or(0);
                let from = if i > 0 { parts[i - 1].1 } else { 0 };
                let b = (k.saturating_sub(8)..(k + 9).min(m.saturating_sub(4))).filter(|&q| at(q) > from && at(q + 4) <= e).max_by(|&x, &y| jump[x].total_cmp(&jump[y])).unwrap_or(k);
                if b != k && jump[b] >= 7.0 && jump[b] >= jump[k] + 4.0 {
                    let q = at(b);
                    parts[i].1 = q;
                    // until then the beat goes on lightly (a silent break stays as long as it was)
                    if q > s && (i == 0 || parts[i - 1].0 == "break") { parts.insert(i, ("groove", s, q)); i += 1; } else if i > 0 { parts[i - 1].2 = q; }
                }
            }
            i += 1;
        }
        // 2. the ones inside a long drop
        let mut i = 0;
        while i < parts.len() {
            let (kind, s, e) = parts[i];
            let found = if kind != "drop" { None } else { (8..m.saturating_sub(5)).find(|&k| step[k] >= 4.5 && at(k - 8) >= s && at(k + 4) <= e && mean(k, k + 4) >= high - 2.0
                && (k.saturating_sub(8)..(k + 9).min(m)).all(|q| step[q] <= step[k])) };
            if let Some(k) = found {
                let up = mean(k, k + 4);
                let mut c = k; while c > 0 && k - c < 16 && at(c - 1) > s && lv[c - 1] < up - 3.0 { c -= 1; }
                if k - c >= 2 { parts.splice(i..=i, [("drop", s, at(c)), ("groove", at(c), at(k)), ("drop", at(k), e)]); i += 1; }
            }
            i += 1;
        }
        // (TODO 120, CLIP 350: full hits for 11 s, then the real drop and nothing left to feel) what leads straight into a clearly bigger
        // drop isn't one itself: it builds up to it. A real break between them, and both are drops
        let near_beat = |f: usize| a.beats.partition_point(|&q| q < f as f64 - 4.0);
        for i in (1..parts.len()).rev() {
            if parts[i].0 != "drop" { continue; }
            let k = near_beat(parts[i].1);
            let mut j = i - 1;
            while j > 0 && parts[j].0 != "drop" && near_beat(parts[j].2).saturating_sub(near_beat(parts[j].1)) <= 4 && k.saturating_sub(near_beat(parts[j].1)) <= 6 { j -= 1; }
            let (x, y) = (near_beat(parts[j].1), near_beat(parts[j].2).min(lv.len()));
            let to = (k + 16).min(near_beat(parts[i].2)).min(lv.len());
            // (one that comes in with a clear jump of its own is a drop, also when a bigger one follows)
            let own = (x.saturating_sub(1)..(x + 2).min(m)).map(|q| jump[q]).fold(0.0, f64::max);
            if own >= 5.0 || parts[j].0 != "drop" || y < x + 4 || to < k + 8 || k >= m || (k.saturating_sub(1)..(k + 2).min(m)).map(|q| jump[q]).fold(0.0, f64::max) < 6.0 { continue; }
            if power(k, to) - power(x, y) >= 3.5 { parts[j].0 = if y - x <= 32 { "build-up" } else { "groove" }; }
        }
        // 3. a hole: the music drops out for two to eight beats inside a drop and is back. Rest, then it hits again
        let mut i = 0;
        while i < parts.len() {
            let (kind, s, e) = parts[i];
            let found = if kind != "drop" { None } else { (4..m.saturating_sub(5)).filter(|&c| at(c - 4) >= s && at(c) < e).find_map(|c| {
                let was = mean(c - 4, c);
                let k = c + lv[c..(c + 9).min(lv.len())].iter().take_while(|&&v| v < was - 6.0).count();
                ((2..=8).contains(&(k - c)) && k + 4 < m && at(k + 4) <= e && mean(k, k + 4) >= was - 3.0).then_some((c, k))
            }) };
            if let Some((c, k)) = found { parts.splice(i..=i, [("drop", s, at(c)), ("hole", at(c), at(k)), ("drop", at(k), e)]); i += 1; }
            i += 1;
        }
    }

    /// where you hear a drop: near the part's start the low hit with the biggest jump in loudness
    fn heard_start(env: &Envelope, heard: &[(usize, bool, f64)], n: usize, s: usize, beat: f64) -> usize {
        let loud = |a: f64, b: f64| -> f64 {
            let (a, b) = (a.max(0.0) as usize, (b.max(0.0) as usize).min(n));
            if b <= a { return 0.0; }
            (env.full[a..b].iter().map(|&x| (x as f64).powi(2)).sum::<f64>() / (b - a) as f64).sqrt()
        };
        let sf = s as f64;
        let top = loud(sf, sf + 4.0 * beat).max(1e-6);
        let mut best = (f64::MIN, s);
        // (the curves jump HEARD_LATE after the moment you hear: that's where loud and quiet are compared)
        let mut at: Vec<(usize, usize)> = heard.iter().filter(|o| o.1 && ((o.0 + HEARD_LATE) as f64 - sf).abs() <= 1.2 * beat).map(|o| (o.0 + HEARD_LATE, o.0)).collect();
        at.push((s, s)); at.sort();
        for (jump, q) in at {
            let f = jump as f64;
            let j = (loud(f, f + beat) - loud(f - beat, f - 3.0)) / top + 0.5 * (loud(f, f + 8.0) - loud(f - 12.0, f - 3.0)) / top - 0.3 * (f - sf).abs() / beat;
            if j > best.0 { best = (j, q); }
        }
        best.1
    }

    #[derive(Clone, Copy)]
    /// `rise` > 0: a soft wave that swells up to `t`, not a hit
    /// `small`: (1.147.1) a doubled bass: the bass plays between two beats too, so it may come closer (`apart`)
    /// `beat`: (1.147.0) a plain hit on the beat, which `wild` may make bigger or smaller (not a shape the song makes itself)
    struct Hit { t: f64, v: f64, ring: f64, rise: f64, first: bool, big: bool, small: bool, beat: bool }

    /// (TODO 104, the user on CLIP 315: "there is a clear strong rhythm that i want it to follow, but it just has the same boring pattern")
    /// **How strong each beat is in the song**, 0 … 1 under the strongest, for the beats `ks` of one part: the kick and the bass under it, and
    /// the clap or snare on top. Kick and clap together are the strongest, a snare alone is less than a kick. It's the middle of the same place
    /// in every two bars of a stretch of 32 beats, so a groove stays a groove and one loud word doesn't change it.
    /// None: the song makes no difference between its beats there.
    struct Song {
        beat: Vec<Option<f64>>,
        /// its kick is as heavy as the heaviest
        full: Vec<bool>,
        /// between this beat and the next: (how strong, where) when a kick sits there most of the time
        between: Vec<Option<(f64, f64)>>,
    }
    fn song(env: &Envelope, a: &Analysis, heard: &[(usize, bool, f64)], n: usize, ks: &[usize]) -> Song {
        let mut out = Song { beat: vec![None; ks.len()], full: vec![false; ks.len()], between: vec![None; ks.len()] };
        if env.bands.len() != BANDS.len() || ks.len() < 16 { return out; }
        let (lo, hi) = (ks[0], ks[ks.len() - 1]);
        let (from, to) = (a.beats[lo] as usize, (a.beats[hi] as usize + 60).min(n));
        let e = |b: std::ops::Range<usize>, i: usize| 10.0 * (b.map(|b| (env.bands[b][i] as f64).powi(2)).sum::<f64>() + 1e-12).log10();
        let curve = |b: std::ops::Range<usize>| -> (Vec<f64>, f64) { let v: Vec<f64> = (0..n).map(|i| if i + 10 < from || i >= to { -120.0 } else { e(b.clone(), i) }).collect(); let t = percentile(&v[from..to], 0.97); (v, t) };
        let ((low, lt), (high, ht)) = (curve(0..3), curve(5..7));
        let worth = |b: f64| -> f64 {
            let (x, y) = ((b - 4.0).max(0.0) as usize, (b as usize + 12).min(n));
            if y <= x + 4 { return 0.0; }
            let kick = ((low[x..y].iter().copied().fold(f64::MIN, f64::max) - (lt - 16.0)) / 16.0).clamp(0.0, 1.1);
            // a clap or a snare: the top is full for a while (a hat is as high for a moment, so its highest point says nothing)
            let full = 10.0 * (high[x..y].iter().map(|v| 10f64.powf(v / 10.0)).sum::<f64>() / (y - x) as f64 + 1e-12).log10();
            // (on top of a kick it's the loudest hit of all, alone it's less than a kick)
            kick + (0.4 + 0.6 * ((kick - 0.5) / 0.25).clamp(0.0, 1.0)) * ((full - (ht - 12.0)) / 10.0).clamp(0.0, 1.0)
        };
        let w: Vec<f64> = ks.iter().map(|&k| worth(a.beats[k])).collect();
        out.full = ks.iter().map(|&k| { let b = a.beats[k]; let (x, y) = ((b - 4.0).max(0.0) as usize, (b as usize + 12).min(n)); y > x && low[x..y].iter().copied().fold(f64::MIN, f64::max) >= lt - 4.0 }).collect();
        // a kick between two beats: (how loud, where in the beat)
        let off: Vec<Option<(f64, f64)>> = ks.iter().map(|&k| { let (b, q) = (a.beats[k], a.periods[k]);
            heard[heard.partition_point(|o| (o.0 as f64) < b + 0.35 * q)..heard.partition_point(|o| o.0 as f64 <= b + 0.65 * q)].iter().filter(|o| o.1).max_by(|x, y| x.2.total_cmp(&y.2)).map(|o| (worth(o.0 as f64), o.0 as f64)) }).collect();
        let mid = |mut v: Vec<f64>| -> f64 { v.sort_by(|x, y| x.total_cmp(y)); if v.is_empty() { 0.0 } else { (v[(v.len() - 1) / 2] + v[v.len() / 2]) / 2.0 } };
        let mut s = 0;
        while s < w.len() {
            let e = if w.len() - s < 48 { w.len() } else { s + 32 };
            // the same place in every two bars; a short stretch or one that doesn't repeat: in every bar
            let fold = |len: usize| -> Vec<f64> { (0..len).map(|j| mid((s + j..e).step_by(len).map(|i| w[i]).collect())).collect() };
            let miss = |f: &[f64]| (s..e).map(|i| (w[i] - f[(i - s) % f.len()]).abs()).sum::<f64>() / (e - s) as f64;
            let (four, eight) = (fold(4), fold(8));
            let f = if e - s >= 24 && miss(&eight) < 0.8 * miss(&four) { eight } else { four };
            let (top, bottom) = (f.iter().copied().fold(f64::MIN, f64::max), f.iter().copied().fold(f64::MAX, f64::min));
            if top - bottom >= 0.1 && miss(&f) < 1.2 * (top - bottom) {
                for i in s..e { out.beat[i] = Some(top - f[(i - s) % f.len()]); }
            }
            for j in 0..8 {
                let there: Vec<(usize, (f64, f64))> = (s + j..e).step_by(8).filter_map(|i| off[i].map(|o| (i, o))).collect();
                if there.len() < 2 || there.len() * 3 < (s + j..e).step_by(8).count() * 2 { continue; }
                let v = mid(there.iter().map(|x| x.1.0).collect());
                for (i, o) in there { out.between[i] = Some((top - v, o.1)); }
            }
            s = e;
        }
        out
    }

    /// (TODO 34, the user, 2026-12-14: "every *good* pmv is always attached to the beats "story". with build-ups, drop, the action, the
    /// excitment, the cool down and then the grand final.") **The story of a song**: how much is going on, against the song's own loud level.
    /// Measured on 27 handmade PMV scripts: people go down with the song step by step, where Beat knew only "drop" and "no drop". Loudness, how
    /// much rises, the kick and the highs per second, cut where the song itself jumps (the cuts with the least left over, a price for each).
    /// CLIP 291: the tease from 0:16, the real action from 0:32. How it was found: mockup/beat story (2026-12-14).
    pub(super) struct Story { cuts: Vec<(f64, f64)> }   // (from this frame on, how much 0 … 1)
    impl Story {
        /// how strong a hit there is, as a share of the strongest. A quiet part stays light, one with a beat in it never goes limp
        pub(super) fn at(&self, f: f64) -> f64 { let i = self.cuts.partition_point(|c| c.0 <= f + 3.0); strength(self.cuts[i.max(1) - 1].1) }
        /// where it gets clearly more: the first beat there is a big one, with a moment of quiet before it
        fn rises(&self) -> Vec<(f64, f64)> { self.cuts.windows(2).filter(|w| w[1].1 >= 0.6).map(|w| (w[1].0, strength(w[1].1) - strength(w[0].1))).filter(|r| r.1 >= 0.12).collect() }
    }
    fn strength(l: f64) -> f64 {
        const C: [(f64, f64); 6] = [(0.0, 0.3), (0.35, 0.43), (0.5, 0.58), (0.75, 0.68), (0.9, 0.92), (1.0, 1.0)];
        let i = C.iter().rposition(|c| l >= c.0).unwrap_or(0).min(4);
        (C[i].1 + (C[i + 1].1 - C[i].1) * (l - C[i].0) / (C[i + 1].0 - C[i].0)).clamp(0.3, 1.0)
    }
    pub(super) fn story(env: &Envelope, a: &Analysis, parts: &[(&'static str, usize, usize)]) -> Story {
        let n = a.n.min(env.full.len()); let secs = n / 100;
        if secs < 12 { return Story { cuts: vec![(0.0, 1.0)] }; }
        let banded = env.bands.len() == BANDS.len();
        let of = |bs: &[usize], i: usize, f: &dyn Fn(&[f32], usize) -> f64| -> f64 { if banded { bs.iter().map(|&b| f(&env.bands[b], i)).sum() } else { f(&env.full, i) } };
        let per = |db: f64, f: &dyn Fn(usize) -> f64| -> Vec<f64> { (0..secs).map(|k| db * ((k * 100..(k + 1) * 100).map(f).sum::<f64>() / 100.0 + 1e-9).log10()).collect() };
        // 1 = the song's own loud level, 0 = this many dB under it
        let (all, low, high) = ([0, 1, 2, 3, 4, 5, 6], [0, 1], [5, 6]);
        let sq = |v: &[f32], i: usize| (v[i] as f64).powi(2); let up = |v: &[f32], i: usize| if i < 3 { 0.0 } else { (v[i] - v[i - 3]).max(0.0) as f64 };
        let norm = |v: Vec<f64>, range: f64| -> Vec<f64> { let top = percentile(&v, 0.9); v.into_iter().map(|x| (1.0 + (x - top) / range).clamp(0.0, 1.1)).collect() };
        let f = [norm(per(10.0, &|i| of(&all, i, &sq)), 30.0), norm(per(20.0, &|i| of(&all, i, &up)), 30.0), norm(per(20.0, &|i| of(&low, i, &up)), 36.0), norm(per(10.0, &|i| of(&high, i, &sq)), 30.0)];
        let mix: Vec<f64> = (0..secs).map(|k| (f[0][k] + f[1][k] + 0.5 * f[2][k] + 0.5 * f[3][k]) / 3.0).collect();
        let sums: Vec<(Vec<f64>, Vec<f64>)> = f.iter().map(|v| { let (mut x, mut y) = (vec![0.0], vec![0.0]); for q in v { x.push(x[x.len() - 1] + q); y.push(y[y.len() - 1] + q * q); } (x, y) }).collect();
        let left = |i: usize, j: usize| sums.iter().map(|(x, y)| y[j] - y[i] - (x[j] - x[i]).powi(2) / (j - i) as f64).sum::<f64>();
        let (mut best, mut from) = (vec![f64::MAX; secs + 1], vec![0usize; secs + 1]); best[0] = 0.0;
        for j in 4..=secs { for i in j.saturating_sub(600)..=j - 4 { if best[i] < f64::MAX { let c = best[i] + left(i, j) + 0.2; if c < best[j] { best[j] = c; from[j] = i; } } } }
        let mut at = vec![]; let mut j = secs; while j > 0 { at.push((from[j], j)); j = from[j]; } at.reverse();
        // a cut belongs on a beat: the one where it jumps the most
        let db = |x: f64, y: f64| { let (x, y) = (x.max(0.0) as usize, (y.max(0.0) as usize).min(n)); if y <= x { -90.0 } else { 10.0 * ((x..y).map(|i| of(&all, i, &sq)).sum::<f64>() / (y - x) as f64 + 1e-9).log10() } };
        let mut cuts: Vec<(f64, f64)> = vec![];
        for (i, j) in at {
            let mut v = mix[i..j].to_vec(); v.sort_by(|x, y| x.total_cmp(y)); let l = v[v.len() / 2];
            // it grows a little over the song: the last action is the strongest
            let l = (l * (0.94 + 0.06 * (i + j) as f64 / 2.0 / secs as f64)).min(1.0);
            let c = i as f64 * 100.0;
            // (it gets more right where a drop starts: the same moment)
            let drop = parts.iter().filter(|s| s.0 == "drop" && (s.1 as f64 - c).abs() <= 250.0).map(|s| s.1 as f64).min_by(|x, y| (x - c).abs().total_cmp(&(y - c).abs())).filter(|_| cuts.last().is_some_and(|x| l > x.1));
            let q = if i == 0 { 0.0 } else if let Some(d) = drop { d } else { let was = cuts.last().map_or(0.0, |x| x.1);
                a.beats.iter().copied().filter(|b| (b - c).abs() <= 150.0).max_by(|x, y| { let jump = |b: f64| (db(b - 2.0, b + 98.0) - db(b - 102.0, b - 2.0)) * (l - was).signum(); jump(*x).total_cmp(&jump(*y)) }).unwrap_or(c) };
            if cuts.last().is_some_and(|x| (x.1 - l).abs() < 0.04) { continue; }   // (nothing you'd feel)
            if cuts.last().is_some_and(|x| q <= x.0) { cuts.pop(); }
            cuts.push((if cuts.is_empty() { 0.0 } else { q }, l));
        }
        // the strongest part of the song is the strongest there is
        let top = cuts.iter().map(|c| c.1).fold(0.1, f64::max); for c in cuts.iter_mut() { c.1 /= top; }
        Story { cuts }
    }

    /// (1.148.0, the user on 1.147.1: "why are the still so thicc? check how we made hero scripts") how thick a hit is when the setting
    /// says nothing: Hero's *How thick each hit is* (`hero_width`), here too
    pub(super) const THICK: f64 = 80.0;
    /// (each hit as thick as Beat wants it long, the drops' and a bar's first longer: 0.6 … 1.6 × this)
    pub(super) fn thick_of(p: &AutoParams) -> f64 { if p.hero_width > 0.0 { p.hero_width.clamp(20.0, 400.0) } else { THICK } }

    /// (1.149.0, the user's drawing "why is the spike always like 1 and not like 2?" → "Heros shape picker and give it way more options")
    /// the shape of one hit, as (ms from the beat, share of its strength). `w` = *How thick each hit is*. A shape never reaches more than
    /// `before` ms back (the hit before is silent there) nor `after` ms on (the next one starts): where it would, it's squeezed to fit
    pub(super) const SHAPES: [&str; 10] = ["fade", "block", "spike", "peak", "step", "swell", "bell", "kick", "double", "throb"];
    /// one of the ten by name, or one the user drew (1.198.0, `shapes.rs`)
    #[derive(Clone, Copy)]
    pub(crate) enum Sh<'a> { Name(&'a str), Own(&'a crate::shapes::OwnShape) }
    /// the shape a script's hits have
    pub(super) fn sh(p: &AutoParams) -> Sh<'_> { match &p.shape_own { Some(s) if p.beat_shape == "own" => Sh::Own(s), _ => Sh::Name(&p.beat_shape) } }
    pub(super) fn shape_of(kind: Sh, w: f64) -> Vec<(f64, f64)> {
        let kind = match kind { Sh::Name(k) => k, Sh::Own(s) => return s.at(w) };
        let s = |x: f64| (std::f64::consts::FRAC_PI_2 * x).sin().powi(2);   // a soft curve, 0 … 1
        // the soft parts and the taps inside a hit never get shorter than the engine can send (one command every 70 ms): the slider sets
        // the top, `q` the rest
        // (a soft level before the beat is reached 80 ms early and held: the jump to the top then goes out on the beat)
        let (q, top) = (w.max(80.0), (0.3 * w).max(30.0));
        match kind {
            // straight up, flat, straight down (Hero's Block, Beat 1.148.0)
            "block" => vec![(-1.0, 0.0), (0.0, 1.0), (w, 1.0), (w + 1.0, 0.0)],
            // a soft rise, straight up, its top, straight down to a third, a soft tail (Hero's Spike)
            "spike" => vec![(-80.0 - 0.5 * q, 0.0), (-80.0, 0.25), (-1.0, 0.25), (0.0, 1.0), (w, 1.0), (w + 1.0, 0.35), (w + 0.5 * q, 0.12), (w + q, 0.0)],
            // builds up to the beat, falls away slowly (Hero's Peak)
            "peak" => vec![(-0.6 * q, 0.0), (0.0, 1.0), (0.6 * q, 0.45), (1.2 * q, 0.0)],
            // a softer shoulder before and after the full hit (Hero's Step)
            "step" => vec![(-81.0, 0.0), (-80.0, 0.4), (-1.0, 0.4), (0.0, 1.0), (w, 1.0), (w + 1.0, 0.4), (w + 0.5 * q, 0.0)],
            // swells into the beat, then stops dead
            "swell" => { let mut v: Vec<_> = (0..=6).map(|k| { let x = k as f64 / 6.0; (-1.2 * q * (1.0 - x), s(x)) }).collect(); v.extend([(top, 1.0), (top + 1.0, 0.0)]); v }
            // soft on both sides, round at the top
            "bell" => { let mut v: Vec<_> = (0..=12).map(|k| { let x = k as f64 / 12.0; if x <= 0.4 { (-0.6 * q + 1.5 * q * x, s(x / 0.4)) } else { (1.5 * q * (x - 0.4), s((1.0 - x) / 0.6)) } }).collect(); v.insert(5, (0.0, 1.0)); v }
            // a hard hit, then a lower rumble that dies away
            "kick" => { let sh = w.max(top + 60.0); vec![(-1.0, 0.0), (0.0, 1.0), (top, 1.0), (top + 5.0, 0.45), (sh, 0.4), (sh + 0.5 * q, 0.0)] }
            // two taps, the second smaller
            "double" => { let d = w.max(160.0); vec![(-1.0, 0.0), (0.0, 1.0), (0.35 * d, 1.0), (0.35 * d + 1.0, 0.1), (0.6 * d, 0.1), (0.6 * d + 1.0, 0.7), (d, 0.7), (d + 1.0, 0.0)] }
            // a long hit that throbs inside
            "throb" => { let d = w.max(200.0); let mut v = vec![(-1.0, 0.0)]; for k in 0..4 { let a = k as f64 * 0.4 * d; v.extend([(a, 1.0), (a + 0.2 * d, 1.0), (a + 0.3 * d, 0.5)]); } v.push((1.6 * d, 0.0)); v }
            // (default, the user's drawing 2) straight up, a short top, then a long soft fall
            _ => { let mut v = vec![(-1.0, 0.0), (0.0, 1.0), (top, 1.0)]; v.extend((1..=6).map(|k| { let x = k as f64 / 6.0; (top + 1.4 * q * x, (1.0 - x).powf(1.6)) })); v }
        }
    }
    /// draws a shape at `t` with strength `v`, squeezed into `before` / `after`; returns where it's silent again
    pub(crate) fn draw_shape(out: &mut Vec<(f64, f64)>, kind: Sh, t: f64, v: f64, w: f64, before: f64, after: f64) -> f64 {
        let mut sh = shape_of(kind, w);
        // (1.198.0) a drawn one may stay high to its very end: it leaves the motor time to fall before the next hit
        let after = if matches!(kind, Sh::Own(_)) { (after - 100.0).max(after * 0.5) } else { after };
        // no room for its soft start (the hit before is still there): straight up instead, the hit stays on the beat
        let lo = sh.iter().map(|x| x.0).fold(0.0, f64::min);
        if lo < -1.0 && before < -0.5 * lo { sh.retain(|x| x.0 >= 0.0); sh.insert(0, (-1.0, 0.0)); }
        let (lo, hi) = (sh.iter().map(|x| x.0).fold(0.0, f64::min), sh.iter().map(|x| x.0).fold(0.0, f64::max));
        let (kb, ka) = (if lo < 0.0 { (before.max(1.0) / -lo).min(1.0) } else { 1.0 }, if hi > 0.0 { (after.max(20.0) / hi).min(1.0) } else { 1.0 });
        let mut end = t;
        for (x, f) in sh { let at = t + if x < 0.0 { x * kb } else { x * ka }; out.push((at, v * f)); end = end.max(at); }
        end
    }

    /// 1.210.0 (TODO 327, the user: "Often this part here is a bit too long … measure it yourself and see clip 0291 and others" · "Look at the music
    /// yourself, not only the scripts"): **each hit lets go when its own sound does.** In 13 PMVs a bass hit rings 140 ms in one song and 460 in
    /// another, and the way down had nothing to do with it. How long after each hit the bass is 8 dB under its top (ms); the middle of it and the two
    /// before and after, so one word or a crash cuts nothing short; its own bass counts when it's longer. A bass that's still there when the next hit comes rings on
    fn rings(hits: &[Hit], env: &Envelope) -> Vec<Option<f64>> {
        if env.bands.len() != BANDS.len() { return vec![None; hits.len()]; }
        let n = env.bands[0].len();
        // (over 50 ms: a 40 Hz bass swings slower than one frame, frame by frame a long one looked over at once)
        let raw: Vec<f64> = (0..n).map(|i| (0..3).map(|b| env.bands[b].get(i).map_or(0.0, |v| (*v as f64).powi(2))).sum()).collect();
        let e = |i: usize| { let w = &raw[i.saturating_sub(2)..(i + 3).min(n)]; 10.0 * (w.iter().sum::<f64>() / w.len() as f64 + 1e-12).log10() };
        let own: Vec<Option<f64>> = hits.iter().enumerate().map(|(i, h)| {
            let gap = hits.get(i + 1).map_or(1100.0, |x| x.t - h.t);
            let k = (h.t * FPS / 1000.0).max(0.0) as usize + HEARD_LATE as usize;
            let to = (k + (gap.min(1100.0) * FPS / 1000.0) as usize).saturating_sub(4).min(n);
            if gap < 400.0 || k + 14 >= to { return None; }
            let top = (k.saturating_sub(2)..k + 12).max_by(|&a, &b| e(a).total_cmp(&e(b)))?;
            let over = (top..to).find(|&q| e(q) < e(top) - 8.0);
            Some(over.map_or(f64::MAX, |q| (q - k.min(q)) as f64 * 1000.0 / FPS))
        }).collect();
        (0..hits.len()).map(|i| {
            let mut l: Vec<f64> = (i.saturating_sub(2)..(i + 3).min(hits.len())).filter(|&j| (hits[j].t - hits[i].t).abs() < 4000.0).filter_map(|j| own[j]).collect();
            if l.is_empty() { return None; }
            l.sort_by(f64::total_cmp); Some(l[l.len() / 2].max(own[i].unwrap_or(0.0)))
        }).collect()
    }
    /// the way down of a hit ends with its sound: at a quarter where the bass is gone (`rings`), never shorter than a motor needs to be felt letting
    /// go, never longer than it was. → where it's silent, None = nothing changed
    fn let_go(line: &mut [(f64, f64)], t: f64, sound: f64) -> Option<f64> {
        let most_v = line.iter().map(|y| y.1).fold(0.0, f64::max);
        let k = line.iter().rposition(|x| x.1 > 0.0 && x.1 >= most_v)?;
        let (top, end) = (line[k].0, line.last()?.0);
        let most = ((t + sound - top) / 0.58).max(200.0);   // (the curve is at a quarter after 58 % of its way)
        if end - top <= most { return None; }
        for x in &mut line[k + 1..] { x.0 = top + (x.0 - top) * most / (end - top); }
        Some(top + most)
    }

    /// one hit as the user drew it. `ring`: how long after it the line is silent again. `thick` > 0 (since 1.148.0): a block as Hero
    /// draws it, straight up, `thick` ms at its top, straight down, played without the engine's hold (player.js `heroNoHold`)
    fn draw(out: &mut Vec<(f64, f64)>, h: &Hit, ring: f64, swell: f64, thick: f64, kind: Sh, before: f64, after: f64, sound: Option<f64>) -> f64 {
        let (t, v) = (h.t, h.v);
        if h.rise > 0.0 {
            let up = |x: f64| v * (std::f64::consts::FRAC_PI_2 * x).sin().powi(2);
            for k in 0..6 { let x = k as f64 / 6.0; out.push((t - h.rise * (1.0 - x), up(x))); }
            for k in 0..7 { let x = k as f64 / 6.0; out.push((t + ring * x, up(1.0 - x))); }
            return t + ring;
        }
        if thick > 0.0 {
            // (1.149.0) *Hits* swell: a soft start before the shape, if it has room
            if swell > 0.0 { out.push((t - swell.min(before), 0.0)); }
            let from = out.len();
            let end = draw_shape(out, kind, t, v, thick, (before - swell.min(before)).max(0.0), after);
            return match sound { Some(s) if matches!(kind, Sh::Name("fade")) => let_go(&mut out[from..], t, s).unwrap_or(end), _ => end };
        }
        out.push((t - 10.0 - swell, 0.0)); out.push((t, v));
        // a long one: it stays up, and then it's silent

        out.push((t + 20.0, v));
        if ring <= 190.0 { out.push((t + 40.0, 0.0)); return t + 40.0; }
        out.push((t + 30.0, v * 0.55));
        for k in 1..6 {
            let x = (ring - 30.0) * k as f64 / 5.0;
            let left = if k == 5 { 0.0 } else { (-2.6 * (x - 110.0).max(0.0) / (ring - 140.0).max(60.0)).exp() };
            out.push((t + 30.0 + x, v * 0.55 * left));
        }
        t + ring
    }

    /// (TODO 116) Where a song has no beat the line followed the loudness, up and down every 50 ms: on a motor one long buzz. Now the loudest
    /// moments in it, each a hit of its own with room to ring out; a moment counts when it rises by a third out of what was before it.
    pub(super) fn out_of(sound: &[(f64, f64)], thick: f64, kind: Sh) -> Vec<(f64, f64)> {
        let (mut peaks, mut low) = (vec![], f64::MAX);
        for (i, &(t, v)) in sound.iter().enumerate() {
            low = low.min(v);
            let top = sound.get(i + 1).is_none_or(|x| x.1 <= v);
            if top && v >= 10.0 && v - low >= (v * 0.33).max(6.0) { peaks.push((t, v)); low = v; }
        }
        peaks.sort_by(|x: &(f64, f64), y| y.1.total_cmp(&x.1).then(x.0.total_cmp(&y.0)));
        let mut kept: Vec<(f64, f64)> = vec![];
        for (t, v) in peaks { if kept.iter().all(|&(q, w)| (t - q).abs() >= room(if q < t { w } else { v }) + 20.0) { kept.push((t, v)); } }
        kept.sort_by(|x, y| x.0.total_cmp(&y.0));
        let mut out = vec![];
        for (i, &(t, v)) in kept.iter().enumerate() {
            let ring = kept.get(i + 1).map_or(330.0, |x| (x.0 - t - 130.0).clamp(180.0, 330.0));
            let after = kept.get(i + 1).map_or(600.0, |x| x.0 - t - 40.0);
            let before = if i == 0 { 600.0 } else { (t - kept[i - 1].0 - 200.0).max(0.0) };
            draw(&mut out, &Hit { t, v, ring, rise: 0.0, first: false, big: false, small: false, beat: false }, ring, 0.0, thick.min(after).max(20.0), kind, before, after, None);
        }
        out
    }

    /// a setting that makes it stronger never flattens the accents: it takes a share of what's left up to the top
    fn times(v: f64, m: f64) -> f64 { if m <= 1.0 { v * m.max(0.0) } else { (v * m).min(v + (100.0 - v) * (m - 1.0).min(0.8)) } }

    /// (1.151.4) a drop that starts on the beat at `s`: when the bass isn't there yet in the first half of that beat, only at its end, and the
    /// next beat has it all, the drop belongs on the next one. Returns that beat
    pub(super) fn run_up(env: &Envelope, a: &Analysis, n: usize, s: usize) -> Option<usize> {
        if env.bands.len() != BANDS.len() { return None; }
        let k = (0..a.beats.len()).min_by(|&x, &y| (a.beats[x] - s as f64).abs().total_cmp(&(a.beats[y] - s as f64).abs()))?;
        if k + 5 >= a.beats.len() || (a.beats[k] - s as f64).abs() > 12.0 { return None; }
        let (x, y) = ((a.beats[k] - 2.0).max(0.0), a.beats[k + 1] - 2.0);
        // (from where the drop starts, not from the beat: it may be heard between two beats, CLIP 0280, 0283 and 0377)
        let x = x.max(s as f64 - 2.0); let half = x + (a.beats[k + 1] - a.beats[k]) * 0.42;
        let low = |p: f64, q: f64| 10.0 * ((p as usize..(q as usize).min(n)).map(|i| (env.bands[0][i] as f64).powi(2) + (env.bands[1][i] as f64).powi(2)).sum::<f64>() / (q - p).max(1.0) + 1e-12).log10();
        let all = |p: f64, q: f64| 10.0 * ((p as usize..(q as usize).min(n)).map(|i| (env.full[i] as f64).powi(2)).sum::<f64>() / (q - p).max(1.0) + 1e-12).log10();
        // against the drop itself: the next four beats
        let to = a.beats[k + 5] - 2.0;
        let (first, next) = (low(x, half) - low(y, to), low(y, y + (a.beats[k + 1] - a.beats[k]) * 0.5) - low(y, to));
        let loud = all(x, half) - all(y, to);
        // (a run-up is short: when the bass is there for half a beat already, that is where you hear it come in, CLIP 0283, or it swells in on every beat, 0166)
        let b = a.beats[k + 1] - a.beats[k]; let third = low(a.beats[k] - 2.0 + 0.5 * b, a.beats[k] - 2.0 + 0.72 * b) - low(y, to);
        #[cfg(test)] if std::env::var("STEAMY_RUNUP").is_ok() { println!("start {:.2} first half {first:.1} dB, all {loud:.1} dB, the next beat {next:.1} dB, third quarter {third:.1} dB", s as f64 / 100.0); }
        (first <= -12.0 && third <= -6.0 && next >= -4.0 && loud <= -4.0).then(|| a.beats[k + 1].round() as usize)
    }

    /// the song's parts, every drop from where you hear it
    fn song_parts(env: &Envelope, a: &Analysis, heard: &[(usize, bool, f64)], n: usize, beat: f64) -> Vec<(&'static str, usize, usize)> {
        let mut parts: Vec<(&'static str, usize, usize)> = a.sections.clone();
        settle(env, a, n, &mut parts);
        for i in 0..parts.len() {
            if parts[i].0 == "drop" && (i == 0 || parts[i - 1].0 != "drop") {
                let q = heard_start(env, heard, n, parts[i].1, beat);
                parts[i].1 = q;
                if i > 0 { parts[i - 1].2 = q; }
            }
        }
        // (CLIP 302) the bass slams in, stops for two to six beats while the rest of the song goes on, and is back: a pause, then it hits again.
        // 68 such places in 20 handmade scripts: people go down to half, to a third when it's longer than two beats
        if env.bands.len() == BANDS.len() && a.beats.len() > 12 {
            let m = a.beats.len() - 1;
            let low: Vec<f64> = (0..m).map(|k| { let (x, y) = ((a.beats[k] - 2.0).max(0.0) as usize, ((a.beats[k + 1] - 2.0).max(0.0) as usize).min(n));
                if y <= x { -120.0 } else { 10.0 * ((x..y).map(|i| (env.bands[0][i] as f64).powi(2) + (env.bands[1][i] as f64).powi(2)).sum::<f64>() / (y - x) as f64 + 1e-12).log10() } }).collect();
            let rest: Vec<f64> = (0..m).map(|k| { let (x, y) = ((a.beats[k] - 2.0).max(0.0) as usize, ((a.beats[k + 1] - 2.0).max(0.0) as usize).min(n));
                if y <= x { -120.0 } else { 10.0 * ((x..y).map(|i| env.bands[2..].iter().map(|b| (b[i] as f64).powi(2)).sum::<f64>()).sum::<f64>() / (y - x) as f64 + 1e-12).log10() } }).collect();
            let strong = percentile(&low, 0.85) - 7.0;
            let at = |k: usize| a.beats[k].round() as usize;
            let mut i = 0;
            while i < parts.len() {
                let (kind, s, e) = parts[i];
                // (only right after it slams in, ten beats at most: the fake-out. In the middle of a part the song just breathes, CLIP 291 and 380)
                let found = if kind != "drop" || i > 0 && parts[i - 1].0 == "hole" { None } else { (2..m.saturating_sub(4)).filter(|&c| at(c - 2) + 4 >= s && at(c) < e && ((at(c) - s) as f64) < 10.5 * beat).find_map(|c| {
                    let was = percentile(&low[c.saturating_sub(4).max(a.beats.partition_point(|&q| q < s as f64 - 4.0))..c], 0.5);
                    if was < strong || low[c] > was - 12.0 { return None; }
                    let k = c + low[c..(c + 8).min(m)].iter().take_while(|&&v| v < was - 12.0).count();
                    // (the rest goes on: where everything gets quieter the song just breathes, and its own beat says it – CLIP 291 from 2:29)
                    if k > c && percentile(&rest[c..k], 0.5) < percentile(&rest[c.saturating_sub(4)..c], 0.5) - 1.0 { return None; }
                    ((2..=6).contains(&(k - c)) && k + 4 <= m && at(k) + 100 < e && percentile(&low[k..k + 4], 0.5) >= was - 4.0).then_some((c, k))
                }) };
                if let Some((c, k)) = found { parts.splice(i..=i, [(kind, s, at(c)), ("hole", at(c), at(k)), (kind, at(k), e)]); i += 1; }
                i += 1;
            }
        }
        // (1.151.4, CLIP 0252, the user: "at 0:15, the mega drop comes one tick too early?") the bass runs up to the drop: it comes in late in
        // the beat before, and that was loud enough to count as "it's back". Quiet in the first half of the beat = the drop is the next one
        let from: Vec<(usize, usize)> = (1..parts.len()).filter_map(|i| {
            if parts[i].0 != "drop" || parts[i - 1].0 == "drop" { return None; }
            run_up(env, a, n, parts[i].1).filter(|&q| q + 200 < parts[i].2).map(|q| (i, q))
        }).collect();
        for (i, q) in from {
            #[cfg(test)] if std::env::var("STEAMY_RUNUP").is_ok_and(|v| v == "0") { continue; }
            parts[i].1 = q; parts[i - 1].2 = q;
        }
        // (CLIP 380, the user: "why is 0:44 - 0:51 not a nice build-up?") the bass is gone and the song goes on, then it drops: that's a
        // build-up, the last 16 beats of it. 27 handmade scripts: people play 65 to 80 % there, not softer
        if env.bands.len() == BANDS.len() {
            let db = |bs: std::ops::Range<usize>, x: usize, y: usize| 10.0 * ((x..y.min(n)).map(|i| bs.clone().map(|b| (env.bands[b][i] as f64).powi(2)).sum::<f64>()).sum::<f64>() / (y.min(n).max(x + 1) - x) as f64 + 1e-9).log10();
            for i in (1..parts.len()).rev() {
                if parts[i].0 != "drop" { continue; }
                let mut j = i - 1;
                while j > 0 && matches!(parts[j].0, "break" | "hole") && (parts[j].2.saturating_sub(parts[j].1) as f64) < 5.0 * beat { j -= 1; }
                let (kind, s, e) = parts[j];
                let from = s.max((e as f64 - 16.5 * beat).max(0.0) as usize);
                if !matches!(kind, "groove" | "pump") || (e.saturating_sub(from) as f64) < 6.0 * beat { continue; }
                let d = parts[i].1; let to = d + 400;
                if db(0..2, from, e) > db(0..2, d, to) - 15.0 || db(0..BANDS.len(), from, e) < db(0..BANDS.len(), d, to) - 20.0 { continue; }
                parts[j] = ("build-up", from, e);
                if from > s { parts.insert(j, (kind, s, from)); }
            }
        }
        parts
    }

    /// (CLIP 302, the user: "at 0:31 - 0:33 there is a reverse build up", with a drawing: four hits, each lower than the one before)
    /// **The bass slides down**: the kick stops and one long bass note falls, 100 to 65 Hz over four beats there. As loud as before, so the
    /// loudness doesn't show it: the lowest band comes up against the one over it, steadily. Beats (from, to): `to` is the first one after it.
    /// In 47 songs it's in three, every one of them checked by its pitch; a bass line's own notes move less (CLIP 124: 12 dB)
    pub(super) fn dives(env: &Envelope, a: &Analysis, n: usize) -> Vec<(usize, usize)> {
        const S: usize = 5;
        let mut out: Vec<(usize, usize)> = vec![];
        if env.bands.len() != BANDS.len() || a.beats.len() < 8 || n < 600 { return out; }
        let e = |b: usize, i: usize| (i * S..i * S + S).map(|k| (env.bands[b][k] as f64).powi(2)).sum::<f64>() / S as f64 + 1e-12;
        let v: Vec<(f64, f64)> = (0..n / S).map(|i| { let (x, y) = (e(0, i), e(1, i)); (10.0 * (x / y).log10(), 10.0 * (x + y).log10()) }).collect();
        let strong = percentile(&v.iter().map(|x| x.1).collect::<Vec<_>>(), 0.85) - 9.0;
        let mut c = 0;
        while c + 3 < a.beats.len() {
            let (x, beat) = ((a.beats[c] + 2.0).max(0.0) as usize / S + 1, a.beats[c + 1] - a.beats[c]);
            let mut best = None;
            let (mut sy, mut sxy, mut syy) = (0.0, 0.0, 0.0);
            for j in 0..(8.5 * beat / S as f64) as usize {
                let Some(&(y, loud)) = v.get(x + j) else { break };
                // the bass has to go on, and a kick that's back ends it
                if loud < strong || j >= 3 && y - (v[x + j - 1].0 + v[x + j - 2].0 + v[x + j - 3].0) / 3.0 > 8.0 { break; }
                sy += y; sxy += j as f64 * y; syy += y * y;
                let m = (j + 1) as f64;
                if m * (S as f64) < 2.6 * beat { continue; }
                let (mx, sxx) = ((m - 1.0) / 2.0, m * (m * m - 1.0) / 12.0);
                let (co, va) = (sxy - mx * sy, syy - sy * sy / m);
                if co > 0.0 && co * co >= 0.85 * sxx * va && co / sxx * m >= 13.0 { best = Some(((x + j + 1) * S) as f64); }
            }
            let Some(end) = best else { c += 1; continue };
            let to = a.beats.partition_point(|&q| q + 10.0 < end).max(c + 3);
            out.push((c, to));
            c = to;
        }
        out
    }

    /// (TODO 105 and 106) **A part with a rhythm of its own**: its kicks leave beats out and come between them, the same way every four or
    /// eight beats (CLIP 361: 1, a late 2, a late 3, nothing on 4). There Beat kept a hit on every beat and took a kick between them where it
    /// fitted, so the same four beats came out different each time. Now the kicks themselves are the pattern, and a part that comes back gets
    /// the same one. Per beat of `ks`: None = the beat as always, else the hits in it: (where in the beat, how strong 0 … 1, a kick?).
    /// A song that pounds straight, also with its bass between the beats (CLIP 380), has none.
    type Beat4 = Vec<(f64, f64, bool)>;
    pub(super) fn own_rhythm(env: &Envelope, a: &Analysis, n: usize, ks: &[usize], known: &mut Vec<[f64; 32]>) -> Vec<Option<Beat4>> {
        let mut out: Vec<Option<Beat4>> = vec![None; ks.len()];
        if env.bands.len() != BANDS.len() || ks.len() < 16 || n < 600 { return out; }
        let low: Vec<f64> = (0..n).map(|i| 10.0 * ((env.bands[0][i] as f64).powi(2) + (env.bands[1][i] as f64).powi(2) + 1e-9).log10()).collect();
        let top = percentile(&low, 0.95);
        let at = |i: i64| if i < 0 || i as usize >= n { -90.0 } else { low[i as usize] };
        // how loud a kick starts there (0: none does)
        let kick = |t: f64| -> f64 { let t = t.round() as i64; (t - 5..=t + 5).filter_map(|i| { let pk = at(i + 3).max(at(i + 5)); (pk > top - 10.0 && pk - at(i - 2) > 6.0).then_some(((pk - top + 12.0) / 12.0).clamp(0.1, 1.0)) }).fold(0.0, f64::max) };
        let mut s = 0;
        while s + 16 <= ks.len() {
            let e = if ks.len() - s < 48 { ks.len() } else { s + 32 };
            let beat = (a.beats[ks[e - 1]] - a.beats[ks[s]]) / (e - 1 - s) as f64;
            // 8 beats, four places in each: how often a kick is there, and how loud
            let (mut share, mut loud) = ([0.0f64; 32], [0.0f64; 32]);
            for j in 0..32 {
                let v: Vec<f64> = (s + j / 4..e).step_by(8).map(|i| { let q = a.beats[ks[i]]; let next = a.beats.get(ks[i] + 1).copied().unwrap_or(q + beat); kick(q + (next - q) * (j % 4) as f64 / 4.0) }).collect();
                let there: Vec<f64> = v.iter().copied().filter(|x| *x > 0.0).collect();
                share[j] = there.len() as f64 / v.len() as f64;
                loud[j] = if there.is_empty() { 0.0 } else { there.iter().sum::<f64>() / there.len() as f64 };
            }
            let on = |j: usize| share[j] > 0.7;
            let (beats, none) = ((0..8).filter(|&b| on(b * 4)).count(), (0..8).filter(|&b| share[b * 4] < 0.3).count());
            let (unsure, halves) = ((0..32).filter(|&j| (0.3..=0.7).contains(&share[j])).count(), (0..8).filter(|&b| on(b * 4 + 2)).count());
            let between = (0..32).filter(|&j| j % 4 != 0 && on(j)).count();
            if beats >= 2 && none >= 2 && unsure <= 6 && halves <= 4 && between >= 2 && beat >= 34.5 {
                // the same part again? Then what it played before, from the same place in it
                let fits = |p: &[f64; 32], by: usize| (0..32).all(|j| { let v = p[(j + by) % 32]; if v > 0.0 { share[j] >= 0.5 } else { true } })
                    && (0..32).filter(|&j| on(j)).count().abs_diff((0..32).filter(|&j| p[j] > 0.0).count()) <= 8;
                let again = known.iter().find_map(|p| (0..8).map(|b| b * 4).find(|&by| fits(p, by)).map(|by| { let mut q = [0.0; 32]; for j in 0..32 { q[j] = p[(j + by) % 32]; } q }));
                let pattern = again.unwrap_or_else(|| {
                    // four beats that repeat are one pattern of four
                    let four = (0..16).all(|j| (share[j] - share[j + 16]).abs() <= 0.5);
                    let worth = |j: usize| { let l = if four { (loud[j % 16] * share[j % 16] + loud[j % 16 + 16] * share[j % 16 + 16]) / 2.0 } else { loud[j] * share[j] }; (l + match j % 4 { 0 => 0.35, 2 => 0.1, _ => 0.0 }) * 100.0 };
                    let mut order: Vec<usize> = (0..32).filter(|&j| if four { on(j % 16) || on(j % 16 + 16) } else { on(j) }).collect();
                    order.sort_by(|&x, &y| (worth(y).round(), x % 16, x).partial_cmp(&(worth(x).round(), y % 16, y)).unwrap());
                    // never closer than a motor keeps apart
                    let room = (34.0 / (beat / 4.0)).ceil() as usize;
                    let mut kept: Vec<usize> = vec![];
                    for j in order { if kept.iter().all(|&k| { let d = j.abs_diff(k); d.min(32 - d) >= room }) { kept.push(j); } }
                    let best = kept.iter().map(|&j| worth(j)).fold(1.0, f64::max);
                    let mut p = [0.0; 32]; for &j in &kept { p[j] = (worth(j) / best).clamp(0.3, 1.0); }
                    known.push(p); p
                });
                let hit: Vec<usize> = (0..32).filter(|&j| pattern[j] > 0.0).collect();
                for i in s..e {
                    let b = (i - s) % 8;
                    let mut v: Beat4 = (0..4).filter(|x| pattern[b * 4 + x] > 0.0).map(|x| (x as f64 / 4.0, pattern[b * 4 + x], true)).collect();
                    // nothing for more than two beats: a light one keeps the pulse
                    let far = |j: usize| hit.iter().map(|&k| { let d = j.abs_diff(k); d.min(32 - d) }).min().unwrap_or(32);
                    if v.is_empty() && far(b * 4) >= 5 { v.push((0.0, 0.0, false)); }
                    out[i] = Some(v);
                }
            }
            s = e;
        }
        out
    }

    /// (1.105.0, TODO 122, the user: "there is no creativity in the script while the video is being told like a story") **Beat's eyes**: where the
    /// video is bare, in frames, and how much (0 … 1). The song says when something happens, the video what.
    pub(super) struct Eyes { raw: Vec<(f64, f64, f64)>, runs: Vec<(f64, f64, f64)>, tease: bool, by: Vec<(f64, f64)>, bounce: Vec<(f64, f64, f64, f64)>, shots: Vec<(f64, f64, u8)>, pace: Vec<(f64, f64)> }
    impl Eyes {
        pub(super) fn of(p: &AutoParams, n: usize) -> Option<Eyes> {
            if !p.eyes || !p.phrasing { return None; }
            let all: Vec<(f64, f64, f64)> = p.look.as_ref().map(|l| &l.show).or(p.show.as_ref())?.iter().map(|r| (r.0 * FPS / 1000.0, (r.1 * FPS / 1000.0).min(n as f64), r.2)).filter(|r| r.1 > r.0).collect();
            let share = |v: &[(f64, f64, f64)]| v.iter().map(|r| r.1 - r.0).sum::<f64>() / n.max(1) as f64;
            // bare nearly all the time: then only what shows everything is something new. Nothing to tell apart: the song alone
            let most: Vec<_> = all.iter().copied().filter(|r| r.2 >= 0.85).collect();
            // (1.106.0, TODO 124) dressed all the time, but there's something to look at: it teases and bounces all the same. Always bare: near and far
            let f = |ms: f64| ms * FPS / 1000.0;
            let (by, bounce, shots) = p.look.as_ref().map_or((vec![], vec![], vec![]), |l| (l.by.iter().map(|b| (b.1, b.2)).collect::<Vec<_>>(), l.bounce.iter().map(|b| (f(b.0), f(b.1), b.2, b.3)).collect::<Vec<_>>(), l.steps.iter().map(|b| (f(b.0), f(b.1), b.2)).collect::<Vec<_>>()));
            let some = by.iter().filter(|b| b.0 > 0.2).count() * 4 > by.len() || bounce.iter().map(|b| b.1 - b.0).sum::<f64>() > 0.05 * n as f64;
            let (list, tease) = match share(&all) { x if x < 0.03 => if some { (all, true) } else { return None }, x if x <= 0.85 => (all, true), _ if (0.08..0.75).contains(&share(&most)) => (most, false), _ if !by.is_empty() => (all, false), _ => return None };
            // a fast video shows and hides all the time: a stretch is bare where more than half of the two seconds around are. What's shorter is a flash
            let m = n / 10 + 1;
            let mut sum = vec![(0.0, 0.0); m + 1]; let mut v = vec![0.0f64; m];
            for r in &list { for x in v[(r.0 / 10.0) as usize..((r.1 / 10.0) as usize).min(m)].iter_mut() { *x = r.2; } }
            for i in 0..m { sum[i + 1] = (sum[i].0 + if v[i] > 0.0 { 1.0 } else { 0.0 }, sum[i].1 + v[i]); }
            let on: Vec<bool> = (0..m).map(|i| { let (x, y) = (i.saturating_sub(10), (i + 10).min(m)); (sum[y].0 - sum[x].0) * 2.0 > (y - x) as f64 }).collect();
            let mut runs: Vec<(f64, f64, f64)> = vec![];
            let mut i = 0;
            while i < m {
                if !on[i] { i += 1; continue; }
                let s = i; while i < m && on[i] { i += 1; }
                // (from its first bare picture to its last)
                let (Some(x), Some(y)) = ((s.saturating_sub(10)..i).find(|&k| v[k] > 0.0), (s..(i + 10).min(m)).rev().find(|&k| v[k] > 0.0)) else { continue };
                if y - x < 12 { continue; }
                let (x, y) = (x as f64 * 10.0, (y + 1) as f64 * 10.0);
                let lv = (sum[i].1 - sum[s].1) / (sum[i].0 - sum[s].0).max(1.0);
                match runs.last_mut() { Some(l) if x - l.1 < 250.0 => { let (p, q) = (l.1 - l.0, y - x); l.2 = (l.2 * p + lv * q) / (p + q); l.1 = y; } _ => runs.push((x, y, lv)) }
            }
            let pace = p.look.as_ref().map_or(vec![], |l| l.pace.clone());
            Some(Eyes { raw: list, runs, tease, by, bounce, shots, pace })
        }
        fn bare(&self, f: f64) -> Option<f64> { self.runs.iter().find(|r| f >= r.0 - 6.0 && f < r.1 - 6.0).map(|r| r.2) }
        /// what's in the picture at that very moment
        fn now(&self, f: f64) -> Option<f64> { self.raw.iter().find(|r| f + 8.0 >= r.0 && f + 8.0 < r.1).map(|r| r.2) }
        /// (how much it teases while covered, how near the camera is to what's bare) around that moment
        fn by(&self, f: f64) -> (f64, f64) { self.by.get((f / 50.0).max(0.0) as usize).copied().unwrap_or((0.0, 0.4)) }
        /// something bounces here: times a second, how hard
        fn bounce(&self, f: f64) -> Option<(f64, f64)> { self.bounce.iter().find(|b| f >= b.0 - 8.0 && f < b.1 - 8.0).map(|b| (b.2, b.3)) }
        /// what the shot shows that this beat belongs to (a cut sits a little beside its beat): which shot, what
        fn shot(&self, f: f64) -> u8 { self.shots.partition_point(|s| s.0 <= f + 10.0).checked_sub(1).map(|i| self.shots[i]).filter(|s| s.1 > f + 4.0).map_or(0, |s| s.2) }
        /// never softer than the song: what's shown takes it up towards the full hit, each hit by its own picture
        fn lift(&self, f: f64, v: f64) -> f64 {
            if !self.shots.is_empty() { return v; }   // (`ladder` does it)
            let (tease, near) = self.by(f);
            // (near fills the picture: all of it. Far away: a good half)
            let see = match (self.now(f), self.bare(f)) { (Some(l), _) => (0.15 + 0.65 * l) * if self.by.is_empty() { 1.0 } else { 0.6 + 0.6 * near }, (None, Some(l)) => 0.3 * l, _ => 0.35 * tease };
            let see = see.max(self.bounce(f).map_or(0.0, |b| 0.3 + 0.5 * b.1)).min(0.95);
            v.max(v + (0.95 - v) * see)
        }
        /// bare for a moment in a dressed stretch: the beats of it
        fn flashes(&self, a: &Analysis) -> Vec<usize> {
            self.raw.iter().filter(|r| self.bare(r.0 + 6.0).is_none() && self.bare(r.1).is_none())
                .filter_map(|r| (0..a.beats.len()).min_by(|&x, &y| (a.beats[x] - r.0).abs().total_cmp(&(a.beats[y] - r.0).abs())).filter(|&k| (a.beats[k] - r.0).abs() < 40.0)).collect()
        }
        /// dressed for 8 s, then bare for 3 s or more: the beats where that happens
        pub(super) fn reveals(&self, a: &Analysis) -> Vec<usize> {
            self.runs.iter().enumerate().filter(|(i, r)| r.1 - r.0 >= 300.0 && r.0 - if *i == 0 { 0.0 } else { self.runs[i - 1].1 } >= 800.0)
                .filter_map(|(_, r)| (0..a.beats.len()).min_by(|&x, &y| (a.beats[x] - r.0).abs().total_cmp(&(a.beats[y] - r.0).abs())).filter(|&k| (a.beats[k] - r.0).abs() < 60.0)).collect()
        }
    }

    /// (1.105.0) **The moves.** Until now nearly every hit had the same shape. `free`: the beats of a calm stretch where the story may play with the
    /// hits (no drop, no build-up, not strong, dressed). In blocks of 16 beats, so nothing goes on too long:
    /// *Tease* soft waves, and now and then one doesn't come · *Edge* climbs, nearly there, and it's gone · then the song's own hits again.
    /// Right before something is shown it climbs and holds its breath (*Reveal*: the long hit itself is in `line`). `fin`: the last 16 beats of
    /// the last strong part, the *Finale*: long ones close together, and one that doesn't want to end.
    fn moves(hits: &mut Vec<Hit>, a: &Analysis, heard: &[(usize, bool, f64)], story: &Story, free: &[bool], reveals: &[usize], flashes: &[usize], eyes: Option<&Eyes>, fast: usize, mix: f64) {
        let sees = eyes; let eyes = eyes.is_some();
        let t = |k: usize| ms(near(a.beats[k], heard).unwrap_or(a.beats[k]));
        let len = |k: usize| ms(a.beats.get(k + 1).map_or(a.periods[k], |x| x - a.beats[k]));
        let hit = |t: f64, v: f64, ring: f64| Hit { t, v: (v * mix.min(1.0)).clamp(0.0, 100.0), ring, rise: 0.0, first: false, big: false, small: false, beat: false };
        let clear = |hits: &mut Vec<Hit>, x: usize, y: usize| { let (u, w) = (ms(a.beats[x]) - 60.0, a.beats.get(y).map_or(f64::MAX, |q| ms(*q) - 60.0)); hits.retain(|h| h.t < u || h.t >= w); };
        let climb = |hits: &mut Vec<Hit>, x: usize, y: usize, quiet: usize, top: f64| {
            clear(hits, x, y);
            let last = y.saturating_sub(quiet).max(x + 1);
            for k in (x..last).step_by(fast) { let u = (k - x) as f64 / (last - 1 - x).max(1) as f64; hits.push(hit(t(k), 32.0 + (top - 32.0) * u, 200.0 + 170.0 * u)); }
        };
        let mut i = 0;
        while i < free.len() {
            if !free[i] { i += 1; continue; }
            let s = i; while i < free.len() && free[i] { i += 1; }
            let (mut s, mut e) = (s, i);
            let shows = reveals.iter().copied().find(|&r| r + 2 >= e && r <= e + 2);
            if let Some(r) = shows && e - s >= 6 * fast {
                // everything before it belongs to the climb, up to the silence
                let c = e.max(r) - (16 * fast).min((e - s) / 2).max(5 * fast).min(e.max(r) - s);
                climb(hits, c, r, 2 * fast, 84.0);
                e = c;
            } else if !eyes || e < free.len() { e = e.saturating_sub(if eyes { 8 } else { 16 } * fast).max(s); }
            let mut b = 0;
            while e - s >= 10 * fast {
                let end = if e - s < 26 * fast { e } else { s + 16 * fast };
                match (b % 3, eyes) {
                    (0, _) => {
                        clear(hits, s, end);
                        for (c, k) in (s..end).step_by(2 * fast).enumerate() {
                            if c % 8 == 5 { continue; }   // (this one doesn't come)
                            let two = len(k) + a.beats.get(k + 1).map_or(0.0, |_| len((k + 1).min(a.beats.len() - 1)));
                            let two = two * fast as f64;
                            // (how much there is to look at under the clothes)
                            let v = (40.0 + 32.0 * story.at(a.beats[k]) + sees.map_or(0.0, |e| 26.0 * e.by(a.beats[k]).0 - if e.by.is_empty() { 0.0 } else { 6.0 })) * [0.82, 1.0, 0.9, 1.08][c % 4];
                            hits.push(Hit { rise: (two * 0.4).min(420.0), ring: (two * 0.46).min(480.0), ..hit(t(k), v, 0.0) });
                        }
                    }
                    (1, true) => climb(hits, s, end, 4 * fast, 78.0),
                    _ => {}
                }
                s = end; b += 1;
            }
        }
        // a flash in between: one hard hit, and it's gone again
        let mut last = None;
        for &k in flashes.iter().filter(|&&k| free.get(k) == Some(&true) && !reveals.iter().any(|&r| k + 4 * fast >= r && k <= r)) {
            if last.is_some_and(|l| k < l + 4 * fast) { continue; }
            last = Some(k);
            let (x, y) = (ms(a.beats[k]), ms(a.beats.get(k + fast).copied().unwrap_or(a.beats[k] + a.periods[k])));
            hits.retain(|h| h.t + h.ring.min(y - x) < x - 130.0 && h.rise == 0.0 || h.t + h.ring < x - 130.0 || h.t - h.rise > y);
            hits.push(Hit { first: true, big: true, ..hit(t(k), 96.0, 420.0) });
        }
    }

    /// the parts as the line uses them
    pub(super) fn parts(env: &Envelope, a: &Analysis) -> Vec<(&'static str, usize, usize)> {
        if a.beats.is_empty() { return vec![]; }
        let n = a.n.min(env.full.len());
        song_parts(env, a, &heard(env, n), n, beat_of(a))
    }

    /// the song's usual beat, in frames
    fn beat_of(a: &Analysis) -> f64 {
         let mut d: Vec<f64> = a.beats.windows(2).map(|w| w[1] - w[0]).collect(); d.sort_by(|x, y| x.total_cmp(y)); if d.is_empty() { a.periods[0] } else { (d[(d.len() - 1) / 2] + d[d.len() / 2]) / 2.0 }
    }

    /// (1.108.0, TODO 126, the user: "keep it how it was … but change only how strong the bumps are" and "the change should be MUCH more drastic,
    /// from low to high: clothed tits < clothed crotch < bare tits < naked ass (no pussy or asshole) < ass with asshole and/or pussy < PUSSY")
    /// **The ladder**: every hit stays where the song has it, as long as it was. Only its strength goes with what's in the picture at that moment.
    /// A calm part stays softer than a loud one, but the picture counts more.
    /// (1.209.0, TODO 323, CLIP 0274: its drops hit at 73, the good ones' at 83, for the video shows little there) **In a drop and a build-up
    /// the picture only makes a hit stronger, never weaker**: there the song leads.
    fn ladder(hits: &mut [Hit], e: &Eyes, n: usize, parts: &[(&'static str, usize, usize)]) {
        let sees = e.shots.iter().filter(|s| s.2 > 0).map(|s| s.1 - s.0).sum::<f64>() / n.max(1) as f64;
        // nothing there: the lowest step. A video where the eye finds little (dark, drawn) may only be hard for it: half
        let none = if sees >= 0.4 { crate::seen::LADDER[1] } else { 0.5 };
        for h in hits {
            let step = match e.shot(h.t * FPS / 1000.0) { 0 => none, k => crate::seen::LADDER.get(k as usize).copied().unwrap_or(none).max(if sees >= 0.4 { 0.0 } else { none }) };
            // (1.143.0, TODO 129 E, the user's pick "soften, never mute": with the eyes on, 21 % of the groove hits on 58 lab PMVs fell under
            // 20 % – too weak to feel – while people keep their strokes the same size in every part) never below half of what the music gives:
            // half the music's hit + half the ladder's, or the ladder's when that's more – so every step still sits above the one under it
            let l = 100.0 * step * (h.v / 100.0).powf(0.6);
            let f = h.t * FPS / 1000.0 + 4.0;
            let led = parts.iter().any(|s| matches!(s.0, "drop" | "build-up") && f >= s.1 as f64 && f < s.2 as f64);
            h.v = if led { l.max(h.v) } else { l.max(0.5 * h.v + 0.5 * l) }.clamp(8.0, 100.0);
        }
    }

    /// (1.110.0, TODO 128, the user picked A, C and D on mockup/beat better (2026-12-15), "and also increase all spikes by around 20 %".
    /// Their words: "near the end of a pmv, it always be much stronger because that is where you should cum" · "the first tits in a pmv, it
    /// should be way more noticable") Only how strong a hit is changes, never where it is or how long.
    /// **A · The first time counts**: the first time the picture shows more than ever before (bare boobs, an ass, sex, a pussy), its first 4
    /// hits are full (since 1.111.0 one full hit each time it comes back into view, since 1.111.1 on its beat, without a quiet one before). **C · The finale**: from four fifths of the video on, every hit climbs towards the top,
    /// and the last 10 s are the strongest of the whole video, whatever the song does. **D · Hold it, then let go**: the 8 hits (about two
    /// bars) before those last 10 s are held back. Then everything about 20 % stronger. (`finale` does C for what follows the sound.)
    /// (1.110.0) C for a stretch without a steady beat (an outro): the same climb, the last 10 s near the top, 4.5 s before them held back
    pub(crate) fn finale(t: f64, v: f64, len: f64, on: bool) -> f64 {
        if !on { return v; }
        #[cfg(test)] if NO_FINALE.with(|c| c.get()) { return v; }
        let (fin, peak) = (len * 0.8, (len - 10_000.0).max(len * 0.8 + 4_000.0));
        if len < 45_000.0 || t < fin || v <= 0.0 { v }
        else if t >= peak { v + (100.0 - v) * 0.85 }
        else if t >= peak - 4_500.0 { (v * 0.35).max(8.0) }
        else { v + (100.0 - v) * 0.6 * (t - fin) / (peak - 4_500.0 - fin).max(1.0) }
    }
    #[cfg(test)] thread_local! { pub(super) static NO_FINALE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
    /// (1.112.0, TODO 129 B, the user picked it: "The speed of the action") Hard, fast action: each hit a step stronger and snappier. Slow
    /// motion or a still shot: every other hit leaves, the rest ring out longer. (Extra hits between the beats don't fit: at a PMV's 125 BPM
    /// there's a quarter second, and the motor needs more to keep two apart, see `room`.)
    fn pace(hits: &mut Vec<Hit>, e: &Eyes) {
        let at = |t: f64| { let i = e.pace.partition_point(|x| x.0 <= t); if i == 0 { 1.0 } else { e.pace[i - 1].1 } };
        // (a second around the hit, so one shaky picture doesn't count)
        let feel = |t: f64| (at(t - 500.0) + at(t) + at(t + 500.0)) / 3.0;
        let mut drop = vec![false; hits.len()];
        let mut odd = false;
        for (i, h) in hits.iter_mut().enumerate() {
            let f = feel(h.t);
            if f >= 1.8 { h.v += (100.0 - h.v) * 0.3; h.ring *= 0.8; odd = false; }
            else if f <= 0.45 { odd = !odd; if odd && !h.first && !h.big { drop[i] = true; } else { h.ring *= 1.7; } }
            else { odd = false; }
        }
        let mut k = 0; hits.retain(|_| { k += 1; !drop[k - 1] });
    }
    /// (1.209.0, TODO 322) the sounds two octaves of the bands make every 10 ms, for `even`
    const EVEN: [(usize, usize); 4] = [(2, 3), (3, 4), (4, 5), (5, 6)];
    fn rise(env: &Envelope, ks: (usize, usize), n: usize) -> Vec<f64> {
        let d: Vec<f64> = (0..n).map(|i| 10.0 * ((env.bands[ks.0][i] as f64).powi(2) + (env.bands[ks.1][i] as f64).powi(2) + 1e-9).log10()).collect();
        let top = percentile(&d, 0.97);
        let up: Vec<f64> = (0..n).map(|i| if i < 1 || i + 1 >= n || d[i + 1] <= top - 30.0 { 0.0 } else { (d[i + 1] - d[i - 1]).clamp(0.0, 12.0) }).collect();
        (0..n).map(|i| if i < 1 || i + 1 >= n { 0.0 } else { (up[i - 1] + up[i] + up[i + 1]) / 3.0 }).collect()
    }
    /// every quarter second: how often a sound repeats evenly in the 1.7 s from there (frames, 0 = it doesn't)
    const LOOK: usize = 170;
    fn even_every(up: &[f64]) -> Vec<f64> {
        (0..up.len().saturating_sub(LOOK)).step_by(25).map(|s| {
            let w = &up[s..s + LOOK]; let m = w.iter().sum::<f64>() / LOOK as f64;
            let c: Vec<f64> = (0..86).map(|k| (0..LOOK - k).map(|i| (w[i] - m) * (w[i + k] - m)).sum::<f64>() / (LOOK - k) as f64).collect();
            if c[0] <= 1e-6 { return 0.0; }
            let max = |a: usize, b: usize| c[a..b.min(86)].iter().copied().fold(f64::MIN, f64::max) / c[0];
            // (the shortest that also holds at its double)
            (9..84).find(|&k| c[k] / c[0] >= 0.42 && c[k] / c[0] >= max(k.saturating_sub(4).max(8), k + 5) && (2 * k > 84 || max(2 * k - 2, 2 * k + 3) >= 0.3)).unwrap_or(0) as f64
        }).collect()
    }
    use crate::roll::Roll;
    /// The rolls take over from the song's plain hits. A drop's first hit, a big one and a run of fast cuts stay. A stroker gets what it has room for.
    fn feel_rolls(hits: &mut Vec<Hit>, marks: &mut Marks, rolls: &[Roll], stroke: bool) {
        for r in rolls {
            let (Some(&(from, _)), Some(&(to, _))) = (r.first(), r.last()) else { continue };
            let stay = |h: &Hit, marks: &Marks| h.first || h.big || marks.get(&mark_key(h.t)).is_some_and(|m| m.fast);
            hits.retain(|h| h.t <= from - 130.0 || h.t >= to + 130.0 || stay(h, marks));
            let gap = if stroke { RUN - 5.0 } else { 0.0 };
            let (mut add, mut last): (Vec<Hit>, f64) = (vec![], f64::MAX);
            // (a stroker: from the last one back, each one it has room for)
            for &(t, v) in r.iter().rev() {
                if last - t < gap || hits.iter().any(|h| (h.t - t).abs() < if stroke { 300.0 } else { 95.0 }) { continue; }
                add.push(Hit { t, v, ring: 200.0, rise: 0.0, first: false, big: false, small: true, beat: false }); last = t;
            }
            for h in &add { marks.insert(mark_key(h.t), Mark { least: 0.0, level: Some(h.v), fast: true }); }
            hits.append(&mut add); hits.sort_by(|a, b| a.t.total_cmp(&b.t));
        }
    }
    /// the bass's own hits, frame by frame: a rise of 6 dB, loud against the 8 s around it
    fn bass_hits(env: &Envelope, n: usize) -> Vec<usize> {
        let low: Vec<f64> = (0..n).map(|i| 10.0 * ((env.bands[0][i] as f64).powi(2) + (env.bands[1][i] as f64).powi(2) + 1e-9).log10()).collect();
        let top: Vec<f64> = (0..n).step_by(50).map(|i| percentile(&low[i.saturating_sub(400)..(i + 400).min(n)], 0.95)).collect();
        let lev = |i: usize| low[i..(i + 13).min(n)].iter().copied().fold(f64::MIN, f64::max);   // (at its peak: it needs a moment to get loud)
        let up: Vec<f64> = (0..n).map(|i| if i < 2 || i + 6 >= n { 0.0 } else { low[i + 3].max(low[i + 5]) - low[i - 2] }).collect();
        let mut out: Vec<usize> = vec![];
        for i in 3..n.saturating_sub(6) {
            if up[i] < 6.0 || lev(i) <= top[i / 50] - 8.0 || up[i - 3..=i + 3].iter().any(|x| *x > up[i]) { continue; }
            match out.last().copied() { Some(l) if i - l < 16 => if lev(i) > lev(l) + 2.0 { *out.last_mut().unwrap() = i; }, _ => out.push(i) }
        }
        out
    }
    /// **The bass comes every three quarters of a beat and nobody feels it** (1.209.1, TODO 323 c, CLIP 0274 from 4:00: four in ten were felt; CLIP 361
    /// plays the same way). There the bass gets hits of its own, right where it sounds, and the ones between are the light pulse. Only that one
    /// rhythm, and only where fewer than half are felt: on 14 PMVs "the bass is beside the beat" alone is true in the good ones too.
    fn feel_bass(hits: &mut Vec<Hit>, marks: &Marks, env: &Envelope, a: &Analysis, parts: &[(&'static str, usize, usize)], n: usize, stroke: bool) {
        if env.bands.len() != BANDS.len() || n < 1200 || a.beats.len() < 10 { return; }
        let bass = bass_hits(env, n); let late = HEARD_LATE as f64;
        let t_of = |k: usize| ms(k as f64 - late);
        let mut on = vec![false; a.beats.len()];
        for i in 0..a.beats.len() - 8 {
            let b = &a.beats[i..=i + 8]; let g = (b[8] - b[0]) / 8.0;
            if b.windows(2).any(|w| (w[1] - w[0] - g).abs() > 0.12 * g) || !parts.iter().any(|s| matches!(s.0, "drop" | "groove" | "pump") && b[4] >= s.1 as f64 && b[4] < s.2 as f64) { continue; }
            let k: Vec<usize> = bass.iter().copied().filter(|&x| x as f64 >= b[0] - 6.0 && (x as f64) < b[8] - 6.0).collect();
            if !(6..=14).contains(&k.len()) { continue; }
            let three = k.windows(2).filter(|w| ((w[1] - w[0]) as f64 / g - 0.75).abs() <= 0.09).count();
            let felt = k.iter().filter(|&&x| hits.iter().any(|h| (h.t - t_of(x)).abs() <= 75.0 && h.v >= 45.0)).count();
            if 2 * three >= k.len() - 1 && 2 * felt <= k.len() { on[i..i + 8].fill(true); }
        }
        let own = |h: &Hit| h.first || h.big || marks.contains_key(&mark_key(h.t));
        let mut i = 0;
        while i < on.len() {
            if !on[i] { i += 1; continue; }
            let s = i; while i < on.len() && on[i] { i += 1; }
            let (from, to) = (ms(a.beats[s]) - 60.0, ms(a.beats[i - 1]) + 60.0);
            let mut v: Vec<f64> = hits.iter().filter(|h| h.t >= from && h.t <= to).map(|h| h.v).collect(); if v.is_empty() { continue; }
            v.sort_by(f64::total_cmp); let level = v[(v.len() - 1) * 3 / 4];
            let room = if stroke { RUN - 5.0 } else { 200.0 };
            let ks: Vec<f64> = bass.iter().map(|&x| t_of(x)).filter(|t| *t >= from && *t <= to).collect();
            hits.retain(|h| h.t < from || h.t > to || own(h) || ks.iter().all(|t| (t - h.t).abs() >= room));
            for h in hits.iter_mut().filter(|h| h.t >= from && h.t <= to && !own(h)) { h.v *= 0.65; }
            let mut add: Vec<Hit> = vec![];
            for t in ks {
                if add.last().is_some_and(|h| t - h.t < room) || hits.iter().any(|h| (h.t - t).abs() < if stroke { room } else { 150.0 }) { continue; }
                add.push(Hit { t, v: level.clamp(40.0, 100.0), ring: 330.0, rise: 0.0, first: false, big: false, small: false, beat: false });
            }
            hits.append(&mut add); hits.sort_by(|x, y| x.t.total_cmp(&y.t));
        }
    }
    /// (1.209.1) straight kicks: nothing changes. A bass every three quarters of a beat: felt, never too close, the first hit stays
    #[cfg(test)] #[test]
    fn a_bass_beside_the_beat_is_felt() {
        let n = 4800; let env = |step: usize| { let mut b = vec![vec![0.0005f32; n]; 7]; for h in (6..n - 20).step_by(step) { for i in 0..10 { b[0][h + i] = 0.8 * 0.75f32.powi(i as i32); } } Envelope { full: b[0].clone(), bands: b, ..Default::default() } };
        let beats: Vec<f64> = (0..n / 48).map(|i| (i * 48 + 6) as f64).collect();
        let a = Analysis { n, periods: vec![48.0; beats.len()], beats: beats.clone(), sections: vec![], drive: vec![], kick: vec![], kick_hits: vec![], peaks: vec![] };
        let row = || beats.iter().enumerate().map(|(i, &q)| Hit { t: ms(q - 3.0), v: 80.0, ring: 200.0, rise: 0.0, first: i == 0, big: false, small: false, beat: false }).collect::<Vec<Hit>>();
        let run = |step: usize, stroke: bool| { let mut h = row(); feel_bass(&mut h, &Marks::new(), &env(step), &a, &[("groove", 0, n)], n, stroke); h };
        assert!(run(48, false).iter().map(|h| (h.t, h.v)).eq(row().iter().map(|h| (h.t, h.v))), "straight");
        let (e, h) = (env(36), run(36, false)); let k: Vec<f64> = bass_hits(&e, n).iter().map(|&x| ms(x as f64 - HEARD_LATE as f64)).collect();
        let felt = k.iter().filter(|t| h.iter().any(|h| (h.t - **t).abs() < 40.0 && h.v >= 75.0)).count();
        assert!(k.len() > 100 && felt * 10 >= k.len() * 9, "{felt} of {}", k.len());
        assert!(h[0].first && h.windows(2).all(|w| w[1].t - w[0].t >= 118.0));
        assert!(run(36, true).windows(2).all(|w| w[1].t - w[0].t >= 320.0), "a stroker has room for every one");
    }
    /// (1.209.0, TODO 323, CLIP 0274 from 2:30: "some fell short": five to seven clear sounds a second, the script about two hits) stretches
    /// where a voice or a synth (250 to 2000 Hz, never a hat) plays evenly on every half beat for about 3 s and more: (from, to) in frames.
    /// Careful here: 1.147.0 took every hat and snare between the beats and was "aweful. horrible"
    fn half_beats(env: &Envelope, a: &Analysis, n: usize) -> Vec<(f64, f64)> {
        if env.bands.len() != BANDS.len() || n < 400 { return vec![]; }
        let mut out: Vec<(f64, f64)> = vec![];
        for ks in [EVEN[1], EVEN[2]] {
            let p = even_every(&rise(env, ks, n)); let mut run: Option<(usize, usize)> = None;
            for i in 0..=p.len() {
                let yes = i < p.len() && { let k = a.beats.partition_point(|&b| b < i as f64 * 25.0 + 85.0).min(a.beats.len() - 1); (p[i] - a.periods[k] / 2.0).abs() <= 1.6 };
                if yes { run = Some(run.map_or((i, i), |r| (r.0, i))); }
                if run.is_some_and(|r| i == p.len() || i - r.1 > 2) { let r = run.take().unwrap(); if r.1 - r.0 >= 5 { out.push((r.0 as f64 * 25.0 + 35.0, r.1 as f64 * 25.0 + 135.0)); } }
            }
        }
        out
    }
    fn more_hits(hits: &mut Vec<Hit>, a: &Analysis, parts: &[(&'static str, usize, usize)], halves: &[(f64, f64)]) {
        let mut add = vec![];
        for w in a.beats.windows(2) {
            let (q, g) = (w[0], w[1] - w[0]);
            // (under 230 ms a motor can't keep them apart)
            if !(46.5..=90.0).contains(&g) || !halves.iter().any(|h| q >= h.0 && w[1] <= h.1) || !parts.iter().any(|s| s.0 == "drop" && q >= s.1 as f64 - 4.0 && w[1] < s.2 as f64 - 0.5 * g) { continue; }
            let on = |f: f64| hits.iter().find(|h| (h.t - ms(f)).abs() <= 80.0);
            let (Some(x), Some(y)) = (on(q), on(w[1])) else { continue };
            let t = (x.t + y.t) / 2.0;
            if y.t - x.t < 464.0 || x.rise > 0.0 || y.rise > 0.0 || y.first || y.big || hits.iter().any(|h| h.t > x.t && h.t < y.t) { continue; }
            add.push(Hit { t, v: (x.v.min(y.v) - 14.0).max(40.0), ring: 230.0, rise: 0.0, first: false, big: false, small: true, beat: false });
        }
        hits.append(&mut add);
    }
    /// (1.211.0, 1.212.0) a roll among the song's hits: never closer than a toy can, the drop's first hit stays, a stroker gets what it has room for. And in
    /// a drop a picture that shows nothing takes nothing away
    #[cfg(test)] #[test]
    fn a_roll_among_the_hits() {
        let mut t = 72_000.0; let mut one: Roll = vec![]; for (k, g) in [(6, 240.0), (12, 120.0)] { for _ in 0..k { one.push((t, 80.0)); t += g; } } let r = vec![one];
        let row = || (0..240).map(|i| Hit { t: i as f64 * 500.0, v: 80.0, ring: 200.0, rise: 0.0, first: i == 150, big: false, small: false, beat: false }).collect::<Vec<Hit>>();
        let (mut h, mut m) = (row(), Marks::new()); feel_rolls(&mut h, &mut m, &r, false);
        assert!(h.windows(2).all(|w| w[1].t - w[0].t >= 99.0) && h.iter().any(|x| x.first) && h.iter().filter(|x| x.t >= 72_000.0 && x.t < t).count() >= 18, "never closer than a toy can");
        let (mut h, mut m) = (row(), Marks::new()); feel_rolls(&mut h, &mut m, &r, true); assert!(h.windows(2).all(|w| w[1].t - w[0].t >= 299.0), "a stroker has room for every one");
        let row = || (0..100).map(|i| Hit { t: i as f64 * 500.0, v: 80.0, ring: 200.0, rise: 0.0, first: i == 50, big: false, small: false, beat: false }).collect::<Vec<Hit>>();
        let e = Eyes { raw: vec![], runs: vec![], tease: false, by: vec![], bounce: vec![], shots: vec![(0.0, 2000.0, 0), (2000.0, 5000.0, 3)], pace: vec![] };
        let mut h = row(); ladder(&mut h, &e, 5000, &[("groove", 0, 2500), ("drop", 2500, 5000)]);
        assert!(h[10].v < 70.0 && h[60].v >= 80.0, "{} {}", h[10].v, h[60].v);
    }
    /// what a cut makes of a hit: how long it stays up at least (ms), how strong it is, and whether it's one of a run of fast cuts
    #[derive(Clone, Copy, Debug, Default, PartialEq)]
    struct Mark { least: f64, level: Option<f64>, fast: bool }
    type Marks = std::collections::BTreeMap<i64, Mark>;
    fn mark_key(t: f64) -> i64 { (t * 10.0).round() as i64 }
    /// two hits a motor still keeps apart without the engine's hold, sent as Hero's dots are (`SendLimits::DOTS`): 8 a second
    const QUICK: f64 = 118.0;
    /// a run of fast cuts: from here on `room` can't give every cut a hit of its own
    const RUN: f64 = 330.0;
    /// The runs of fast cuts, three or more: (from, to)
    fn cut_runs(cuts: &[f64]) -> Vec<(f64, f64, usize)> {
        let mut out = vec![]; let mut i = 0;
        while i < cuts.len() {
            let mut j = i; while j + 1 < cuts.len() && cuts[j + 1] - cuts[j] <= RUN { j += 1; }
            if j - i >= 2 { out.push((cuts[i], cuts[j], j - i + 1)); }
            i = j + 1;
        }
        out
    }
    /// **You feel every cut** (1.207.0, TODO 318, the user: "the important part is to feel a good hit when there is a cut. Especially very fast
    /// cuts should go crazy on the toy. Similiar to a cockhero"). Before (1.199.0) a cut could only pull one of the song's hits onto it, up to
    /// 0.2 s: fast cuts never got a hit, and the hits that were pulled were missing on the beat (CLIP 0285: 52 % of a drop's hits beside it).
    /// 1 · a drop's first hit and the big ones go onto a cut within 0.3 s, as in 1.199.0 (CLIP 0352).
    /// 2 · a run of fast cuts takes over: a hit for every cut, at most 8 a second, the faster the harder. The song's hits come back after it.
    /// 3 · any other cut: near a hit (0.13 s) that one hit covers both; further away it gets a hit of its own. No hit of
    /// the song goes. A stroker gets one only where a stroke has room.
    fn feel_cuts(hits: &mut Vec<Hit>, cuts: &[f64], stroke: bool) -> Marks {
        let mut marks = Marks::new();
        let runs = cut_runs(cuts);
        let in_run = |t: f64| runs.iter().any(|r| t >= r.0 - 0.5 && t <= r.1 + 0.5);
        // (two within 0.1 s: one cut with a flash in it, so the first counts)
        let single: Vec<f64> = (0..cuts.len()).filter(|&i| !in_run(cuts[i]) && (i == 0 || cuts[i] - cuts[i - 1] > 100.0)).map(|i| cuts[i]).collect();
        leads_onto_cuts(hits, cuts);
        for h in hits.iter().filter(|h| (h.first || h.big) && cuts.contains(&h.t)) { marks.insert(mark_key(h.t), Mark::default()); }
        let (gap, clear) = if stroke { (RUN, 300.0) } else { (QUICK, 130.0) };
        let mut add: Vec<Hit> = vec![];
        for &(from, to, n) in &runs {
            let own: Vec<f64> = cuts.iter().copied().filter(|&c| c >= from && c <= to).collect();
            let mut steps: Vec<f64> = own.windows(2).map(|w| w[1] - w[0]).collect(); steps.sort_by(f64::total_cmp);
            // slow enough: on the cuts themselves. Faster than a toy can: as fast as it can, evenly
            let at: Vec<f64> = if steps[steps.len() / 2] >= gap - 1.0 { let mut v: Vec<f64> = vec![]; for &c in &own { if v.last().is_none_or(|l| c - l >= gap - 1.0) { v.push(c); } } v }
                else { let k = ((to - from) / (gap + 7.0)).floor().max(0.0) as usize; (0..=k).map(|i| if k == 0 { from } else { from + (to - from) * i as f64 / k as f64 }).collect() };
            let level = 74.0 + 26.0 * (((n - 1) as f64 * 1000.0 / (to - from).max(1.0) - 3.0) / 4.0).clamp(0.0, 1.0);
            // the song's own hits make room; a drop's first one hands its place to the nearest
            let mut lead: Vec<Hit> = vec![];
            hits.retain(|h| { let goes = h.t > from - clear && h.t < to + clear; if goes && (h.first || h.big) { lead.push(*h); } !goes });
            let mut now: Vec<Hit> = at.iter().map(|&t| Hit { t, v: level, ring: 200.0, rise: 0.0, first: false, big: false, small: true, beat: false }).collect();
            let mut full = vec![false; now.len()];
            for l in lead { if let Some(i) = (0..now.len()).min_by(|&x, &y| (now[x].t - l.t).abs().total_cmp(&(now[y].t - l.t).abs())) { now[i].first |= l.first; full[i] = true; } }
            for (h, f) in now.iter().zip(full) { marks.insert(mark_key(h.t), Mark { least: 0.0, level: Some(if f { 100.0 } else { level }), fast: true }); }
            add.append(&mut now);
        }
        hits.append(&mut add); hits.sort_by(|a, b| a.t.total_cmp(&b.t));
        for c in single {
            let i = hits.partition_point(|h| h.t < c);
            let near = [i.wrapping_sub(1), i].into_iter().filter(|&k| k < hits.len()).min_by(|&x, &y| (hits[x].t - c).abs().total_cmp(&(hits[y].t - c).abs()));
            let far = near.map_or(f64::MAX, |k| (hits[k].t - c).abs());
            if let Some(k) = near.filter(|_| far <= 130.0) {
                if marks.contains_key(&mark_key(hits[k].t)) { continue; }   // (it has its cut)
                if c < hits[k].t {
                    if k > 0 && c - hits[k - 1].t < clear { continue; }
                    hits[k].t = c;
                } else if far > 60.0 && !hits[k].first && hits.get(k + 1).is_none_or(|n| n.t - hits[k].t > clear + 65.0) {
                    hits[k].t += far - 60.0;   // (the cut comes after the beat: it starts in between, 0.07 s at most from either)
                }
                marks.insert(mark_key(hits[k].t), Mark { least: far + 60.0, ..Mark::default() });
            } else if far >= if stroke { RUN } else { 130.0 } {
                // as strong as what the song does around it, so a cut in a quiet part stays a small one
                let v: Vec<f64> = hits.iter().filter(|h| (h.t - c).abs() <= 1_500.0).map(|h| h.v).collect();
                let level = if v.is_empty() { 40.0 } else { (v.iter().sum::<f64>() / v.len() as f64).clamp(45.0, 95.0) };
                hits.insert(i, Hit { t: c, v: level, ring: 200.0, rise: 0.0, first: false, big: false, small: true, beat: false });
                marks.insert(mark_key(c), Mark::default());
            }
        }
        marks
    }
    /// **A cut stands out**: the song's hits beside one step back a little, and a run is as hard as it is fast (`peaks` and `wild` came between)
    fn cuts_stand_out(hits: &mut [Hit], marks: &Marks, accent: f64) {
        let on: Vec<f64> = marks.keys().map(|k| *k as f64 / 10.0).collect();
        for h in hits.iter_mut() {
            match marks.get(&mark_key(h.t)) {
                Some(m) => if let Some(l) = m.level.filter(|_| h.v < 99.9) { h.v += (l - h.v) * accent; },
                None => if !h.first && !h.big && h.v < 99.9 && on.partition_point(|&c| c < h.t + 1_500.0) > on.partition_point(|&c| c < h.t - 1_500.0) { h.v *= 1.0 - 0.16 * accent; },
            }
        }
    }
    /// (1.199.0, TODO 302, the user on CLIP 0352: "Sadly the drops and cut hits are either delayed or come too late", with an arrow at the cut)
    /// A drop's first hit and the big ones go onto a cut within 0.3 s, one for a cut; a weaker one beside it that has no room any more goes.
    /// (Until 1.206.2 every hit did, up to 0.2 s.)
    fn leads_onto_cuts(hits: &mut Vec<Hit>, cuts: &[f64]) {
        for i in (0..hits.len()).rev() {
            let h = hits[i]; if !(h.first || h.big) { continue; }
            let k = cuts.partition_point(|&c| c < h.t);
            let Some(&c) = [k.wrapping_sub(1), k].iter().filter_map(|&k| cuts.get(k)).min_by(|a, b| (*a - h.t).abs().total_cmp(&(*b - h.t).abs())).filter(|c| (*c - h.t).abs() <= 300.0) else { continue };
            let to = Hit { t: c, ..h };
            let close = |j: usize| if hits[j].t < c { c - hits[j].t < apart(&hits[j], &to) } else { hits[j].t - c < apart(&to, &hits[j]) };
            let away: Vec<usize> = (i.saturating_sub(2)..(i + 3).min(hits.len())).filter(|&j| j != i && close(j)).collect();
            if away.iter().any(|&j| hits[j].first || hits[j].big) { continue; }
            hits[i] = to; for j in away.into_iter().rev() { hits.remove(j); }
            if hits.windows(2).any(|w| w[0].t > w[1].t) { hits.sort_by(|a, b| a.t.total_cmp(&b.t)); }
        }
    }
    /// (1.199.0, 1.207.0)
    #[cfg(test)] #[test]
    fn every_cut_is_felt() {
        let hit = |t: f64, v: f64, first: bool| Hit { t, v, ring: 200.0, rise: 0.0, first, big: false, small: false, beat: false };
        let song = || (0..40).map(|i| hit(i as f64 * 460.0, 80.0, i == 20)).collect::<Vec<_>>();
        let on = |h: &[Hit], t: f64| h.iter().filter(|x| (x.t - t).abs() < 0.6).count();
        // before a beat, after a beat, between two, near a drop's first hit, far from everything
        let mut h = song(); let m = feel_cuts(&mut h, &[2_670.0, 4_720.0, 6_670.0, 9_460.0, 30_000.0], false);
        assert!(on(&h, 2_670.0) == 1 && on(&h, 2_760.0) == 0 && (m[&26_700].least - 150.0).abs() < 1.0, "from the cut to past the beat");
        assert!(on(&h, 4_660.0) == 1 && on(&h, 4_600.0) == 0 && on(&h, 4_720.0) == 0 && m[&46_600].least > 120.0, "between the beat and the cut, to past the cut");
        assert!(on(&h, 6_670.0) == 1 && on(&h, 6_440.0) == 1 && on(&h, 6_900.0) == 1, "a hit of its own, the song's stay");
        assert!(h.iter().find(|x| x.t == 9_460.0).unwrap().first && on(&h, 30_000.0) == 1);
        // fast cuts, 10 a second for 2 s: about 8 hits a second, at full strength, the song's own make room and are back after it
        let storm: Vec<f64> = (0..21).map(|i| 5_000.0 + i as f64 * 100.0).collect();
        let mut s = song(); let m = feel_cuts(&mut s, &storm, false); cuts_stand_out(&mut s, &m, 1.0);
        let inside: Vec<&Hit> = s.iter().filter(|x| x.t >= 5_000.0 && x.t <= 7_000.0).collect();
        assert!(inside.len() == 17 && inside.iter().all(|x| x.v >= 99.9), "{} {:?}", inside.len(), inside[0].v);
        assert!(s.windows(2).all(|w| w[1].t - w[0].t >= QUICK) && on(&s, 4_600.0) == 1 && on(&s, 7_360.0) == 1, "room, and the song around it");
        // four a second: each on its cut, less hard than eight
        let slower: Vec<f64> = (0..9).map(|i| 5_010.0 + i as f64 * 250.0).collect();
        let mut q = song(); let m = feel_cuts(&mut q, &slower, false); cuts_stand_out(&mut q, &m, 1.0);
        assert!(slower.iter().all(|&c| on(&q, c) == 1) && q.iter().any(|x| x.t == 5_260.0 && x.v > 74.0 && x.v < 90.0));
        // a drop in the middle of a run stays the strongest and the first
        let mut d = song(); let m = feel_cuts(&mut d, &(0..15).map(|i| 8_600.0 + i as f64 * 100.0).collect::<Vec<_>>(), false);
        assert!(d.iter().filter(|x| x.first).count() == 1 && m.values().any(|x| x.level == Some(100.0)));
        // a stroker: never nearer than a stroke needs
        let mut st = song(); feel_cuts(&mut st, &storm, true);
        assert!(st.windows(2).all(|w| w[1].t - w[0].t >= 299.0), "{:?}", st.iter().map(|x| x.t).collect::<Vec<_>>());
        // cuts on the beat change nothing but the strength; no cuts: nothing at all
        let mut q = song(); feel_cuts(&mut q, &(0..40).step_by(4).map(|i| i as f64 * 460.0).collect::<Vec<_>>(), false); assert!(q.iter().zip(song()).all(|(a, b)| a.t == b.t) && q.len() == 40);
        let mut q = song(); assert!(feel_cuts(&mut q, &[], false).is_empty() && q.len() == 40);
    }
    fn peaks(hits: &mut [Hit], e: Option<&Eyes>, cuts: &[f64], stronger: bool) {
        #[cfg(test)] let e = e.filter(|_| !NO_FINALE.with(|c| c.get()));
        if let Some(e) = e {
            // (each kind once: CLIP 315 showed an ass at 0:21 and the first bare boobs at 0:36, and those count too)
            // (1.111.0, the user: "i think tits and so on should get a spike always, not only the first time": every time it comes into
            // view one full hit, the first time four. A cut that shows the same again is no new spike)
            let mut seen = [false; 8];
            let (mut was, mut till) = (0u8, f64::MIN);
            for s in &e.shots {
                let back = s.2 >= crate::seen::TITS && (s.2 > was || s.0 - till > 25.0);
                (was, till) = (s.2, s.1);
                if !back { continue; }
                let kind = (s.2 as usize).min(seen.len() - 1);   // (bug hunt F20: a kind from a damaged file that the list doesn't know crashed here)
                let many = if seen[kind] { 1 } else { 4 };
                seen[kind] = true;
                let (from, to) = (s.0 * 1000.0 / FPS, s.1 * 1000.0 / FPS);
                // (1.111.1, the user: "it comes one beat too late. dont do the quite beat at first": the beat where it shows, also one up to
                // 0.3 s before it, the eye sees it a moment late; no quiet beat before)
                let mut i = hits.partition_point(|h| h.t < from - 40.0);
                // (1.198.1, TODO 293: that beat won even when the next one lay right on it) only when it is about as near as the next one
                let before = i > 0 && from - hits[i - 1].t < 300.0 && hits.get(i).is_none_or(|h| from - hits[i - 1].t <= (h.t - from).abs() + 60.0);
                #[cfg(test)] let before = before || std::env::var("STEAMY_OLD_REVEALS").is_ok() && i > 0 && from - hits[i - 1].t < 300.0;
                if before { i -= 1; }
                for h in hits[i..].iter_mut().take_while(|h| h.t < to).take(many) { h.v = 100.0; }
            }
        }
        // (1.112.0, TODO 129 A, the user picked "Cut on the beat = a hit") a cut on the hit: a clear accent. A cut storm: within two seconds
        // either side four cuts or more, and clearly more than the video usually has (PMVs cut all the time): every hit there a step up
        if !cuts.is_empty() {
            let near = |t: f64, w: f64| cuts.partition_point(|&c| c < t + w) - cuts.partition_point(|&c| c < t - w);
            let mut many: Vec<usize> = hits.iter().map(|h| near(h.t, 2_000.0)).collect(); many.sort();
            let usual = many.get(many.len() / 2).copied().unwrap_or(0) as f64;
            for h in hits.iter_mut() {
                if near(h.t, 70.0) > 0 { h.v += (100.0 - h.v) * 0.3; }
                let k = near(h.t, 2_000.0) as f64;
                if k >= 4.0 && k >= usual * 1.6 { h.v += (100.0 - h.v) * 0.3; }
            }
        }
        // (+20 %, so a drop stays as much more as it was; above 80 it bends, so the strongest hits stay apart and 100 stays 100:
        // 50 → 60, 76 → 90, 85 → 95, 100 → 100)
        if stronger { for h in hits.iter_mut() { let x = h.v * 1.2; h.v = (if x > 80.0 { 80.0 + 20.0 * (1.0 - (-(x - 80.0) / 20.0).exp()) / (1.0 - (-2f64).exp()) } else { x }).clamp(8.0, 100.0); } }
    }

    /// (1.110.0) a 100 s video, a hit every half second at 50: the first bare boobs at 20 s, more of them later, a pussy at 50 s
    #[cfg(test)] #[test]
    fn the_first_time() {
        use crate::seen::{TITS, PUSSY, COVERED_TITS};
        let mut hits: Vec<Hit> = (0..200).map(|i| Hit { t: i as f64 * 500.0, v: 50.0, ring: 200.0, rise: 0.0, first: false, big: false, small: false, beat: false }).collect();
        let shots = vec![(0.0, 2000.0, COVERED_TITS), (2000.0, 3000.0, TITS), (3000.0, 4000.0, COVERED_TITS), (4000.0, 4500.0, TITS), (5000.0, 5500.0, PUSSY)];
        let e = Eyes { raw: vec![], runs: vec![], tease: false, by: vec![], bounce: vec![], shots, pace: vec![] };
        peaks(&mut hits, Some(&e), &[], true);
        let v = |s: f64| hits.iter().find(|h| (h.t - s * 1000.0).abs() < 1.0).unwrap().v;
        assert!((v(19.5) - 60.0).abs() < 0.5, "no quiet beat before the first boobs: {}", v(19.5));
        assert!([20.0, 20.5, 21.0, 21.5].iter().all(|&s| v(s) == 100.0), "the first 4 hits are full");
        assert!((v(22.0) - 60.0).abs() < 0.5, "then back to the song, 20 % stronger: {}", v(22.0));
        assert!(v(40.0) == 100.0 && (v(39.5) - 60.0).abs() < 0.5 && (v(40.5) - 60.0).abs() < 0.5, "boobs again: one spike");
        assert!(v(50.0) == 100.0 && (v(49.5) - 60.0).abs() < 0.5, "the first pussy is new again");
        // the eye sees it a moment late: the beat just before takes it
        let mut late: Vec<Hit> = (0..200).map(|i| Hit { t: i as f64 * 500.0, v: 50.0, ring: 200.0, rise: 0.0, first: false, big: false, small: false, beat: false }).collect();
        peaks(&mut late, Some(&Eyes { raw: vec![], runs: vec![], tease: false, by: vec![], bounce: vec![], shots: vec![(0.0, 2020.0, COVERED_TITS), (2020.0, 3000.0, TITS)], pace: vec![] }), &[], true);
        assert!(late.iter().find(|h| h.t == 20_000.0).unwrap().v == 100.0 && late.iter().find(|h| h.t == 21_500.0).unwrap().v == 100.0, "on the beat it shows");
        // (1.198.1, TODO 293) beats every 280 ms: it shows 30 ms before one of them, so that one is it, not the one 250 ms earlier
        let mut near: Vec<Hit> = (0..200).map(|i| Hit { t: i as f64 * 280.0, v: 50.0, ring: 200.0, rise: 0.0, first: false, big: false, small: false, beat: false }).collect();
        peaks(&mut near, Some(&Eyes { raw: vec![], runs: vec![], tease: false, by: vec![], bounce: vec![], shots: vec![(0.0, 2_797.0, COVERED_TITS), (2_795.0, 4_000.0, TITS)], pace: vec![] }), &[], false);
        assert!(near[100].v == 100.0 && near[99].v == 50.0 && near[103].v == 100.0 && near[104].v == 50.0, "the nearest beat");
        // (1.207.0, TODO 317, the user: "lets remove the thing where it goes crazy in the end") the end goes by the song
        assert!(hits.iter().filter(|h| h.t >= 70_000.0).all(|h| (h.v - 60.0).abs() < 0.5));
        // a short clip has no finale
        let mut short: Vec<Hit> = (0..60).map(|i| Hit { t: i as f64 * 500.0, v: 50.0, ring: 200.0, rise: 0.0, first: false, big: false, small: false, beat: false }).collect();
        peaks(&mut short, None, &[], true);
        assert!(short.iter().all(|h| (h.v - 60.0).abs() < 0.5));
    }

    /// (1.112.0) the cuts, the action's speed, and the switches that leave things out
    #[cfg(test)] #[test]
    fn cuts_and_the_action_and_the_switches() {
        let row = || (0..120).map(|i| Hit { t: i as f64 * 500.0, v: 50.0, ring: 200.0, rise: 0.0, first: false, big: false, small: false, beat: false }).collect::<Vec<Hit>>();
        let mut cuts = vec![10_000.0]; cuts.extend((0..9).map(|i| 40_000.0 + i as f64 * 500.0));
        let mut h = row(); peaks(&mut h, None, &cuts, false);
        let v = |h: &[Hit], s: f64| h.iter().find(|x| (x.t - s * 1000.0).abs() < 1.0).map_or(-1.0, |x| x.v);
        assert!((v(&h, 10.0) - 65.0).abs() < 0.1 && (v(&h, 10.5) - 50.0).abs() < 0.1, "a cut on the hit: {} {}", v(&h, 10.0), v(&h, 10.5));
        assert!(v(&h, 42.0) > 75.0 && v(&h, 20.0) == 50.0, "a cut storm: {}", v(&h, 42.0));
        // switched off: nothing changes
        let mut h = row(); peaks(&mut h, None, &[], false); assert!(h.iter().all(|x| x.v == 50.0));
        // the action: twice as much moving → stronger and shorter, slow motion → every other one, longer
        let e = Eyes { raw: vec![], runs: vec![], tease: false, by: vec![], bounce: vec![], shots: vec![], pace: (0..120).map(|i| (i as f64 * 500.0, if i < 40 { 1.0 } else if i < 80 { 2.4 } else { 0.2 })).collect() };
        let mut h = row(); pace(&mut h, &e);
        assert!((v(&h, 5.0) - 50.0).abs() < 0.1 && v(&h, 30.0) == 65.0 && h.iter().find(|x| x.t == 30_000.0).unwrap().ring == 160.0, "fast");
        let slow: Vec<&Hit> = h.iter().filter(|x| x.t >= 42_000.0).collect();
        assert!(slow.len() < 20 && slow.iter().all(|x| x.ring == 340.0), "slow: {}", slow.len());
    }

    /// The line (ms, 0 … 100, before the range is applied)
    pub(super) fn line(env: &Envelope, p: &AutoParams, a: &Analysis, parts: &[(&'static str, usize, usize)]) -> Vec<(f64, f64)> {
        if a.beats.is_empty() { return vec![]; }
        let n = a.n.min(env.full.len());
        let heard = heard(env, n);
        // (1.116.0, TODO 133) Hero's hits sit exactly on the dot's beats, moved as the user moved them: never pulled onto a drum hit nearby
        let hero = p.bar.is_some();
        let snap = |x: f64| if hero { x } else { near(x, &heard).unwrap_or(x) };
        let beat = beat_of(a);
        let mut parts = parts.to_vec();
        // edge mode: every other drop is held back, never the last one
        if p.edge {
            let all: Vec<usize> = (0..parts.len()).filter(|&i| parts[i].0 == "drop").collect();
            for (k, &i) in all.iter().enumerate() { if k % 2 == 0 && k + 1 < all.len() { parts[i].0 = "held"; } }
        }
        let drops = parts.iter().any(|s| s.0 == "drop" && s.2 - s.1 >= 200);   // (a drop of under 2 s isn't one)
        let groove = parts.iter().any(|s| s.0 == "groove" && s.2 - s.1 >= 200);
        let detail = if p.density < 0.35 { 0 } else if p.density < 0.7 { 1 } else { 2 };
        // above about 174 BPM a motor can't follow every beat: every other one
        let fast = if beat < 34.5 { 2 } else { 1 };
        let ramp = |x: f64| x.clamp(0.0, 1.0).powf(2f64.powf(1.0 - 2.0 * p.build_ramp.clamp(0.0, 1.0)));
        let even = p.evenness.clamp(0.0, 1.0);
        let fills = if p.fills >= 6.0 { 32 } else if p.fills >= 2.0 { 16 } else { 0 };
        let quiet = match p.drop_impact.as_str() { "soft" => 0.4, "slam" => 3.2, _ => 2.2 };
        let acc = p.accent.clamp(-1.0, 1.0);   // (1.211.0, TODO 334: below 0 the beats between are the strong ones)
        let mut hits: Vec<Hit> = vec![];
        let mut holds: Vec<(f64, f64, f64)> = vec![];   // a break that isn't silent: (from, to, how strong)
        let story = story(env, a, &parts);
        let rises: Vec<(f64, f64)> = if p.phrasing { story.rises().into_iter().filter(|r| !parts.iter().any(|s| s.0 == "drop" && (s.1 as f64 - r.0).abs() < 150.0 || s.0 == "build-up" && r.0 > s.1 as f64 - 150.0 && r.0 < s.2 as f64)).collect() } else { vec![] };
        // (a drop that starts with such a note slams all the same)
        let dives: Vec<(usize, usize)> = if p.phrasing { dives(env, a, n).into_iter().filter(|d| !parts.iter().any(|s| s.0 == "drop" && (a.beats[d.0] - s.1 as f64).abs() < 2.5 * beat)).collect() } else { vec![] };
        let eyes = Eyes::of(p, n);
        let mut reveals = eyes.as_ref().map_or(vec![], |e| e.reveals(a));
        // (1.107.0, 293 at 2:12: it held its breath in the middle of it) only where there was little to see in the six seconds before
        if let Some(e) = &eyes { reveals.retain(|&r| { let (x, y) = (a.beats[r] - 600.0, a.beats[r] - 30.0); e.shots.iter().filter(|s| s.2 > 2).map(|s| (s.1.min(y) - s.0.max(x)).max(0.0)).sum::<f64>() < 180.0 }); }
        let mut free = vec![false; a.beats.len()];
        let mut known = vec![];
        let no = |w: &str| p.plain.iter().any(|x| x == w);

        let beats_in: Vec<(&'static str, Vec<usize>)> = parts.iter().map(|&(sec, from, to)| (sec, (a.beats.partition_point(|&q| q < from as f64 - 4.0)..a.beats.partition_point(|&q| q < to as f64 - 4.0)).collect())).collect();
        for (si, &(sec, from, to)) in parts.iter().enumerate() {
            let (fa, fb) = (from as f64, to as f64);
            let ks = &beats_in[si].1;
            // quiet before a drop: then it hits. (TODO 120) Also back over a short pump into the part before it
            let next = parts[si + 1..].iter().position(|s| s.0 == "drop").filter(|&j| sec != "drop" || j > 0).map(|j| parts[si + 1 + j].1 as f64);
            let end = match next { Some(d) if p.phrasing => fb.min(d - quiet * beat), _ => fb };
            let (mix, spd) = match sec { "drop" => (p.mix_drop, p.spd_drop), "build-up" => (p.mix_build, p.spd_build), "break" => (p.mix_break, 1.0), "calm" => (1.0, 1.0), _ => (p.mix_groove, p.spd_groove) };
            // (a recipe's 60 % would leave nothing to feel of a part that's light already: 60 % → 77 %, 0 stays 0)
            let mix = if sec != "drop" && mix < 1.0 { mix.max(0.0).sqrt() } else { mix };
            if sec == "hole" { continue; }
            if sec == "break" {
                let hold = match p.breaks.as_str() { "waves" => 45.0, "hold" => 35.0, _ => 0.0 } * mix;
                if hold > 0.0 { holds.push((ms(fa), ms(end), hold)); }
                // the song holds its breath, the video doesn't: soft waves
                else if p.breaks != "silent" { for &k in ks.iter().step_by(2 * fast) { let q = a.beats[k]; if q > end { continue; }
                    // (1.150.0, knob_tests: the eyes' waves ignored Break strength) soft hits on every other beat where she's in view,
                    // stronger where she's bare, as strong as Break strength says; without the eyes "as is" stays silent
                    let Some(l) = eyes.as_ref().and_then(|e| e.bare(q)) else { continue };
                    let v = (42.0 + 24.0 * l) * mix; if v < 5.0 { continue; }
                    let two = ms(beat) * 2.0 * fast as f64; hits.push(Hit { t: ms(q), v, ring: (two * 0.46).min(480.0), rise: (two * 0.4).min(420.0), first: false, big: false, small: false, beat: false }); } }
                continue;
            }
            // a song without a drop: its groove is the main thing and gets the accents too. Nothing but a calm beat: then that
            let lead = sec == "drop" || !drops && (sec == "groove" || sec == "calm" && !groove);
            // (TODO 34: every part has the song's own beat now, how strong it is says the story)
            let main = sec != "held";
            let origin = if sec == "drop" { (0..a.beats.len()).min_by(|&x, &y| (a.beats[x] - fa).abs().total_cmp(&(a.beats[y] - fa).abs())).unwrap_or(0) } else { ks.first().copied().unwrap_or(0) };
            // every how many beats: Detail, the part's own speed, and what a motor can do
            // (1.141.0, TODO 129 A, the user's pick: 58 handmade PMV scripts stroke about once a beat in grooves and build-ups too,
            // Beat hit every other one) grooves and build-ups on every beat, still softer than the drop. Its switch: plain "every"
            let every = matches!(sec, "groove" | "build-up") && !p.plain.iter().any(|x| x == "every");
            // (1.150.0, knob_tests: switched off it only counted at a middle Detail) off = every other beat in grooves and build-ups at any Detail
            let half = matches!(sec, "groove" | "build-up") && !lead && p.plain.iter().any(|x| x == "every");
            let step = fast * match (detail, lead || every) { (0, _) | (1, false) => 2, _ if half => 2, _ => 1 } * if spd < 0.75 { 2 } else { 1 };
            // what builds up climbs, from where the song is to nearly the full hit
            // (its last 16 beats; a longer one follows the story until then)
            let climb = fa.max(fb - 16.5 * beat);
            let grow = |q: f64| if q < climb - 4.0 { story.at(q) } else { let low = story.at(q).clamp(0.5, 0.7); low + (0.86 - low) * ramp((q - climb) / (fb - climb).max(1.0)) };
            let put = |hits: &mut Vec<Hit>, t: f64, v: f64, ring: f64, k: usize, first: bool, big: bool, strong: Option<bool>| {
                let mut m = mix;
                if acc > 0.0 { m *= if strong.unwrap_or(k.abs_diff(origin) / step % 4 == 0) { 1.0 + 0.3 * acc } else { 1.0 - 0.25 * acc }; }
                if acc < 0.0 { m *= if strong.unwrap_or(k.abs_diff(origin) / step % 4 == 0) { 1.0 + 0.45 * acc } else { 1.0 - 0.2 * acc }; }
                if p.variety > 0.0 { m *= 1.0 + 0.2 * p.variety.clamp(0.0, 1.0) * (((k as u64).wrapping_mul(2_654_435_761) % 1000) as f64 / 500.0 - 1.0); }
                // (1.150.0, knob_tests: a drop's hits are at the top already, +20 % on a cut changed nothing) an accent is a difference: the cut's
                // beat up, the beats between cuts down, by how much Cut accents says
                if p.cut_accent > 0.0 && !p.cuts.is_empty() && !p.plain.iter().any(|x| x == "cuts") { let (c, i) = (p.cut_accent.clamp(0.0, 1.0), p.cuts.partition_point(|&x| x < t - 130.0)); m *= if p.cuts.get(i).is_some_and(|&x| x <= t + 130.0) { 1.0 + 0.2 * c } else { 1.0 - 0.15 * c }; }
                // (the story: how much is going on there. What edge mode holds back stays as it is)
                let here = match sec { "held" => 1.0, "build-up" => grow(t * FPS / 1000.0),
                    // (CLIP 302: the bass was in at 0:14.8, the story only 3 s later) a drop is there from its first beat
                    "drop" if t * FPS / 1000.0 < fa + 8.5 * beat => story.at(t * FPS / 1000.0).max(story.at((fa + 10.0 * beat).min(n as f64))),
                    _ => story.at(t * FPS / 1000.0) };
                let here = match &eyes { Some(e) if !matches!(sec, "held" | "build-up") => e.lift(t * FPS / 1000.0, here), _ => here };
                let v = (times(v, m) * here).clamp(0.0, 100.0);
                // (a close-up rings out longer)
                let ring = match &eyes { Some(e) if e.now(t * FPS / 1000.0).is_some() => ring * (1.0 + 0.5 * e.by(t * FPS / 1000.0).1 * !e.by.is_empty() as u8 as f64), _ => ring };
                if v >= 5.0 { hits.push(Hit { t, v, ring, rise: 0.0, first, big, small: false, beat: false }); }
            };
            if sec == "drop" { put(&mut hits, ms(fa), if p.drop_impact == "soft" { 70.0 } else { 100.0 }, if p.drop_impact == "slam" { 650.0 } else { 520.0 }, origin, true, true, Some(true)); }
            let song = song(env, a, &heard, n, ks);
            let mut beat_v = 0.0f64;   // the plain beat's strength just written (a doubled bass gets the same)
            let rhythm = if p.phrasing && detail == 2 && fast == 1 && step == 1 && spd <= 1.5 && matches!(sec, "drop" | "groove" | "pump") { own_rhythm(env, a, n, ks, &mut known) } else { vec![] };
            for (ki, &k) in ks.iter().enumerate() {
                let q = a.beats[k];
                if q > end { break; }
                let since = k as i64 - origin as i64;
                let held = sec == "held" && since < 4;   // edge mode: where it should hit, nothing
                if held || sec == "drop" && since <= 0 || since < 0 { continue; }
                let t = ms(snap(q));
                let c = since as usize / step;
                let bars = since as usize % if fills > 0 { fills } else { 32 * fast };
                let on_step = since as usize % step == 0;
                // the bass slides down: every hit lower than the one before, then it's back with a big one
                if matches!(sec, "drop" | "groove" | "pump") {
                    if let Some(d) = dives.iter().find(|d| k >= d.0 && k < d.1) {
                        if on_step { put(&mut hits, t, 97.0 * (1.0 - 0.82 * (k - d.0) as f64 / (d.1 - 1 - d.0) as f64), 330.0, k, false, false, Some(true)); }
                        continue;
                    }
                    if lead && dives.iter().any(|d| k == d.1) { put(&mut hits, t, 100.0, 520.0, k, false, true, Some(true)); continue; }
                }
                // she shows: it holds its breath, and then a big one
                if !matches!(sec, "held" | "build-up") {
                    let far = |r: usize| !parts.iter().any(|s| s.0 == "drop" && (a.beats[r] - s.1 as f64).abs() < 4.5 * beat);
                    if let Some(&r) = reveals.iter().find(|&&r| k + 2 * fast >= r && k < r + 2 * fast && far(r)) {
                        if k == r { put(&mut hits, t, 100.0, 520.0, k, true, true, Some(true)); if let Some(h) = hits.last_mut().filter(|h| h.t == t) { h.v = 100.0; } }
                        continue;
                    }
                }
                // a calm stretch where the story may play (`moves`)
                if p.phrasing && detail == 2 && p.engine.is_empty() && !dives.iter().any(|d| k + 2 >= d.0 && k <= d.1 + 2) && !rises.iter().any(|r| (q - r.0).abs() < 4.5 * beat) {
                    let l = story.at(q);
                    free[k] = matches!(sec, "groove" | "pump" | "calm") && match &eyes { Some(e) if e.tease => e.bare(q).is_none() && l < 0.75 && e.bounce(q).is_none(), Some(_) => false, None => l < 0.5 };
                }
                // it gets clearly more here: a moment of quiet, then a big one
                if rises.iter().any(|r| q > r.0 - 1.4 * beat && q < r.0 - 4.0) { continue; }
                if rises.iter().any(|r| (q - r.0).abs() <= 4.0) { put(&mut hits, t, 100.0, 520.0, k, true, true, Some(true)); continue; }
                // (1.106.0) something bounces: hard down, light back up. As often as it bounces, on the song's beat, as hard as it does. In a drop too,
                // after its first four beats
                if let Some((often, hard)) = eyes.as_ref().and_then(|e| e.bounce(q)).filter(|_| matches!(sec, "groove" | "pump" | "calm") || sec == "drop" && since >= 4 * fast as i64) && p.phrasing && detail == 2 && p.engine.is_empty() {
                    let next = a.beats.get(k + 1).copied().unwrap_or(q + a.periods[k]);
                    let a_beat = often * (next - q) / FPS;   // how often in one beat
                    let v = 86.0 + 12.0 * hard;
                    // (a motor needs the room for both: under 90 beats a minute they fit into one beat, else they take turns)
                    if a_beat > 1.4 && next - q >= 67.0 {
                        put(&mut hits, t, v, 300.0, k, false, false, Some(since % 4 == 0));
                        let h = (q + next) / 2.0; if h < end { put(&mut hits, ms(snap(h)), v - 28.0, 180.0, k, false, false, Some(false)); }
                    } else if on_step || step > fast && since as usize % fast == 0 {
                        let down = since as usize / fast % 2 == 0;
                        put(&mut hits, t, if down { v + 4.0 } else { v - 26.0 }, if down { 560.0 } else { 220.0 }, k, false, false, Some(down));
                    }
                    continue;
                }
                if main {
                    // fills: the beat before every big one is left out, then it hits
                    if fills > 0 && bars + fast >= fills { continue; }
                    let big = (p.phrasing || fills > 0) && bars == 0 && since > 0;
                    if big && lead { put(&mut hits, t, 100.0, 520.0, k, false, true, Some(true)); continue; }
                    if let Some(Some(own)) = rhythm.get(ki) {
                        let next = a.beats.get(k + 1).copied().unwrap_or(q + a.periods[k]);
                        for &(x, v, kick) in own {
                            let f = q + (next - q) * x; if f > end { break; }
                            let v = if kick { 68.0 + 29.0 * v } else { 50.0 };
                            let at = if x == 0.0 { t } else { ms(snap(f)) };
                            put(&mut hits, at, v + even * (90.0 - v), if kick { 370.0 } else { 250.0 }, k, false, false, Some(kick && v >= 90.0));
                        }
                        continue;
                    }
                    if on_step && matches!(sec, "groove" | "pump" | "calm") && p.phrasing && detail == 2 && step == fast && story.at(q) < 0.5 && eyes.as_ref().is_none_or(|e| e.bare(q).is_none()) {
                        // a calm part: every other beat, and it rings out
                        if c % 2 == 0 { put(&mut hits, t, [96.0, 84.0][c / 2 % 2], 650.0, k, false, false, Some(c % 4 == 0)); }
                        continue;
                    }
                    // as strong as the song's own beat there: the strongest 97, hardly anything 68
                    let own = |under: f64| 97.0 - (70.0 * under).min(29.0);
                    // (CLIP 302: the same kick on every beat, and only the claps made it 93, 65, 80, 70) a heavy kick is never a light hit
                    let heard_here = song.beat[ki].filter(|_| step == fast && fast == 1).map(own).map(|v| if song.full[ki] { v.max(80.0) } else { v });
                    if on_step {
                        let (v, r) = if let Some(v) = heard_here { (v, 330.0 + 70.0 * ((v - 76.0) / 20.0).clamp(0.0, 1.0)) } else if step > fast { ([100.0, 90.0][c % 2], 650.0) } else { ([96.0, 76.0, 88.0, 76.0][c % 4], [400.0, 330.0, 370.0, 330.0][c % 4]) };
                        let v = if p.drop_impact == "burst" && sec == "drop" && since < 4 { 100.0 } else { v + even * (90.0 - v) };
                        put(&mut hits, t, v, r, k, false, false, heard_here.map(|v| v >= 90.0));
                        if let Some(h) = hits.last_mut().filter(|h| h.t == t) { h.beat = true; }
                        beat_v = v;
                    }
                    // a kick of the song between two beats. Where there's no room for both, the stronger one stays
                    // (1.147.1, TODO 189, the user on CLIP 0250: "at 0:13 it gets faster but ... there isnt any real speed up"; 1.147.0 took
                    // every hat and snare there and was "aweful. horrible") What got faster at 0:13 is the bass: once a beat before, twice from
                    // there (the hats and snares ran in sixteenths all along). So in the main part: where the bass itself hits halfway, a second
                    // hit as strong as the beat, a doubled bass (`apart`)
                    let busy = !no("between") && detail == 2 && fast == 1 && step == 1 && lead;
                    let mut mid = song.between[ki].filter(|_| detail == 2 && fast == 1).map(|(under, at)| (own(under) - 6.0, at, 250.0));
                    if busy {
                        let g = a.beats.get(k + 1).copied().unwrap_or(q + a.periods[k]) - q;
                        if let Some(o) = heard[heard.partition_point(|o| (o.0 as f64) < q + 0.38 * g)..heard.partition_point(|o| o.0 as f64 <= q + 0.62 * g)].iter()
                            .filter(|o| o.1 && o.2 >= 0.35).max_by(|x, y| x.2.total_cmp(&y.2)) { mid = Some((beat_v.max(mid.map_or(0.0, |m| m.0)), o.0 as f64, 250.0)); }
                    }
                    if let Some((v, at, r)) = mid.filter(|m| m.1 <= end) {
                        let at = ms(at);
                        put(&mut hits, at, v, r, k, false, false, Some(false));
                        if busy { if let Some(h) = hits.last_mut().filter(|h| h.t == at) { h.small = true; } }
                    }
                } else if on_step {
                    put(&mut hits, t, 40.0 + if song.beat[ki].filter(|_| step == fast).map_or(c % 4 == 0, |u| u < 0.1) { 6.0 * (1.0 - even) } else { 0.0 }, 180.0, k, false, false, None);
                }
                // 2×: one more between two beats – only where the motor can keep them apart (the room below)
                if spd > 1.5 { let nxt = a.beats.get(k + 1).copied().unwrap_or(q + a.periods[k]); let h = (q + nxt) / 2.0; if h < end && nxt - q < a.periods[k] * 1.6 { put(&mut hits, ms(snap(h)), if main { 60.0 } else { 34.0 }, 180.0, k, false, false, None); } }
            }
        }
        if p.phrasing && detail == 2 && p.engine.is_empty() {
            moves(&mut hits, a, if hero { &[] } else { &heard }, &story, &free, &reveals, &eyes.as_ref().filter(|e| e.tease).map_or(vec![], |e| e.flashes(a)), eyes.as_ref(), fast, p.mix_groove.max(0.0).sqrt());
        }
        // (1.209.0, TODO 323) a drop where the song plays on every half beat: a smaller hit between two beats that have none
        if !hero && !no("between") && detail == 2 && fast == 1 && p.phrasing { more_hits(&mut hits, a, &parts, &half_beats(env, a, n)); }
        // never two hits a motor can't keep apart: the stronger one stays, a drop's first before all
        let mut order: Vec<usize> = (0..hits.len()).collect();
        order.sort_by(|&x, &y| (hits[y].first, hits[y].v).partial_cmp(&(hits[x].first, hits[x].v)).unwrap().then(hits[x].t.total_cmp(&hits[y].t)));
        let mut kept: std::collections::BTreeMap<i64, usize> = std::collections::BTreeMap::new();
        for i in order {
            let h = hits[i];
            let key = (h.t * 10.0).round() as i64;
            if kept.range(..=key).next_back().is_some_and(|(_, &j)| h.t - hits[j].t < apart(&hits[j], &h)) { continue; }
            if kept.range(key..).next().is_some_and(|(_, &j)| hits[j].t - h.t < apart(&h, &hits[j])) { continue; }
            kept.insert(key, i);
        }
        let kept: Vec<Hit> = kept.into_values().map(|i| hits[i]).collect();
        let mut kept = kept;
        let off = |w: &str| p.plain.iter().any(|x| x == w);
        if let Some(e) = eyes.as_ref().filter(|e| !e.shots.is_empty() && !off("ladder")) { ladder(&mut kept, e, n, &parts); }
        if let Some(e) = eyes.as_ref().filter(|e| !e.pace.is_empty() && !off("pace")) { pace(&mut kept, e); }
        let cuts: &[f64] = p.look.as_ref().map_or(&p.cuts, |l| if l.cuts.is_empty() { &p.cuts } else { &l.cuts });
        let accent = if hero || off("cuts") { 0.0 } else { p.cut_accent.clamp(0.0, 1.0) };
        let mut marks = if accent > 0.0 { feel_cuts(&mut kept, cuts, p.toy == "stroke") } else { Marks::new() };
        if !hero && !no("between") && detail == 2 && fast == 1 && p.phrasing { feel_bass(&mut kept, &marks, env, a, &parts, n, p.toy == "stroke"); }
        let mut rolled: Vec<Roll> = vec![];
        if !hero && !no("between") && detail == 2 { rolled = crate::roll::rolls(env, &a.beats, &parts); feel_rolls(&mut kept, &mut marks, &rolled, p.toy == "stroke"); }
        let pre: Vec<f64> = kept.iter().map(|h| h.v).collect();
        peaks(&mut kept, eyes.as_ref().filter(|e| !e.shots.is_empty() && !off("spikes")), if off("cuts") { &[] } else { cuts }, !off("stronger"));
        // (a soft drop, the recipe "steady": every hit even on purpose)
        if !off("wild") && even < 0.99 && p.drop_impact != "soft" { wild(&mut kept, &pre, a, &parts, drops, groove, fast, beat, even); }
        cuts_stand_out(&mut kept, &marks, accent);
        // (the even recipe: a roll is never harder than the song's hits after it, or before it where nothing follows. 1.211.0: 97 into a drop of 71)
        if p.drop_impact == "soft" { for r in &rolled {
            let (from, to) = (r[0].0 - 1.0, r[r.len() - 1].0 + 1.0);
            let top = |a: f64, b: f64| kept.iter().filter(|h| h.t > a && h.t < b).map(|h| h.v).fold(0.0, f64::max);
            let near = Some(top(to, to + 4000.0)).filter(|&v| v > 0.0).unwrap_or(top(from - 4000.0, from)); let most = top(from, to);
            if near > 0.0 && near < most { for h in kept.iter_mut().filter(|h| h.t > from && h.t < to) { h.v *= near / most; } }
        } }
        let longer = 4f64.powf(p.tail.clamp(0.0, 1.0) * 2.0 - 1.0);   // How long a hit rings out
        let mut out: Vec<(f64, f64)> = vec![];
        let mut silent = f64::MIN;
        let w = thick_of(p);
        let sound = if hero || off("letgo") { vec![None; kept.len()] } else { rings(&kept, env) };
        for (i, h) in kept.iter().enumerate() {
            let nx = kept.get(i + 1);
            let most = nx.map_or(f64::MAX, |x| x.t - x.rise - h.t - if x.big { 230.0 } else if x.small || h.small { 20.0 } else { 130.0 });
            let ring = if h.rise > 0.0 { h.ring.min(most).max(120.0) } else { (h.ring * longer).min(most).max(180.0) };
            let swell = if p.hit_soft > 0.0 { (p.hit_soft.clamp(0.0, 1.0) * 180.0).min((h.t - silent - 180.0).max(0.0)) } else { 0.0 };
            // (a wave waits until the one before it is silent)
            let rise = if h.rise > 0.0 { h.rise.min(h.t - silent - 130.0).max(60.0) } else { 0.0 };
            let after = nx.map_or(600.0, |x| x.t - x.rise - h.t - 40.0).max(20.0);
            let mark = marks.get(&mark_key(h.t)).copied().unwrap_or_default();
            // (a run of fast cuts: up for half the way to the next one, so the motor lets go; one hit for a cut and a beat: up until both are over)
            let th = if mark.fast { ((after + 40.0) / 2.0).clamp(40.0, 110.0) } else { (w * (h.ring / 260.0).clamp(0.6, 1.6) * (0.4 + 0.6 * h.v / 100.0)).max(mark.least).min(after).max(20.0) };
            let before = (h.t - silent).clamp(0.0, 600.0);
            silent = draw(&mut out, &Hit { rise, ..*h }, ring, swell, if rise > 0.0 { 0.0 } else { th }, sh(p), before, after, sound[i]) + 40.0;
        }
        // (1.207.0: fast cuts play through a break's waves too)
        for (a, b, _) in if marks.is_empty() { vec![] } else { cut_runs(cuts) } {
            holds = holds.into_iter().flat_map(|(f, t, v)| if b + 250.0 <= f || a - 150.0 >= t { vec![(f, t, v)] } else { vec![(f, a - 150.0, v), (b + 250.0, t, v)] }).filter(|x| x.1 > x.0).collect();
        }
        for (from, to, v) in holds {
            if to - from < 600.0 { continue; }
            out.retain(|x| x.0 < from || x.0 > to);
            if p.breaks == "waves" { let (w, mut t, mut up) = (ms(beat) * 2.0, from, false); while t <= to { out.push((t, if up { v } else { v * 0.18 })); up = !up; t += w; } out.push((to, 0.0)); }
            else { out.extend([(from, 0.0), (from + 200.0, v), (to - 200.0, v), (to, 0.0)]); }
        }
        out.sort_by(|x, y| x.0.total_cmp(&y.0));
        out
    }

    fn ms(f: f64) -> f64 { f * 1000.0 / FPS }

    /// (1.147.0, TODO 189, the user: "the strokes are somehow everywhere the same thiccness ... the bumps are mostly all the same") On six
    /// PMVs of 2026-12-20 most drop hits had come up to 85–100 % and all rang out 0.3–0.4 s: the song's own accents, the eyes, the cuts and
    /// +20 % had pressed them together. **Big and small**: in every bar of the main part the first hit is the biggest and longest, the third
    /// a step under it, the two between clearly smaller and shorter. A drop's first hit, a big one, a spike for what shows and the small ones
    /// between the beats stay as they are. Its switch: plain "wild"
    fn wild(hits: &mut [Hit], pre: &[f64], a: &Analysis, parts: &[(&'static str, usize, usize)], drops: bool, groove: bool, fast: usize, beat: f64, even: f64) {
        const BAR: [f64; 4] = [1.0, 0.88, 0.94, 0.88];
        let lead = |sec: &str| sec == "drop" || !drops && (sec == "groove" || sec == "calm" && !groove);
        for &(_, from, to) in parts.iter().filter(|s| lead(s.0) && s.2 - s.1 >= 200) {
            let fa = from as f64;
            let origin = (0..a.beats.len()).min_by(|&x, &y| (a.beats[x] - fa).abs().total_cmp(&(a.beats[y] - fa).abs())).unwrap_or(0);
            // the plain beats here, by bar: (hit, place in its bar)
            let mut bars: std::collections::BTreeMap<i64, Vec<(usize, usize)>> = Default::default();
            for (i, h) in hits.iter().enumerate() {
                let f = h.t * FPS / 1000.0;
                if f < fa - 4.0 || f >= to as f64 || !h.beat || h.first || h.big || h.v >= 99.9 && pre[i] < 99.9 { continue; }
                let j = a.beats.partition_point(|&b| b < f);
                let Some(k) = [j.wrapping_sub(1), j].into_iter().filter(|&k| k < a.beats.len()).min_by(|&x, &y| (a.beats[x] - f).abs().total_cmp(&(a.beats[y] - f).abs())) else { continue };
                if (a.beats[k] - f).abs() > 0.25 * beat { continue; }
                let since = (k as i64 - origin as i64) / fast as i64;
                bars.entry(since.div_euclid(4)).or_default().push((i, since.rem_euclid(4) as usize));
            }
            for row in bars.values() {
                let top = row.iter().map(|&(i, _)| hits[i].v).fold(0.0, f64::max);
                let low = row.iter().map(|&(i, _)| hits[i].v).fold(100.0, f64::min);
                for &(i, at) in row {
                    let h = &mut hits[i];
                    // the song makes its own accents here (claps on 2 and 4 …): those, further apart. Else the bar's: 1 · 3 · 2 and 4
                    let v = if top - low >= 4.0 { (top - (top - h.v) * 2.0).max(0.85 * top) } else { h.v * BAR[at] };
                    // (never under 74: "a heavy kick is never a light hit", CLIP 302)
                    // (Dynamics to the left, `evenness`: less of it)
                    let v = v + (h.v - v) * even;
                    h.v = v.max(74f64.min(h.v)).min(h.v);
                    h.ring *= 1.0 + 0.4 * ((h.v / top.max(1.0) - 0.88) / 0.12).clamp(0.0, 1.0);
                }
            }
        }
    }
}

fn generate_one(env: &Envelope, p: &AutoParams) -> Option<(Vec<(f64, f64)>, RhythmInfo)> {
    let (mut info, a) = analyse_cached(env, p)?;
    if !info.confident {
        return Some((vec![], info));
    }
    // (TODO 120) the parts, every drop from where you hear it: for the hits, for everything after them, and for what the window
    // shows (the song map, *next drop*). (1.198.2: a stroker's strokes come from these hits, autoscript::beat_strokes)
    let parts = hits::parts(env, &a);
    {
        info.sections = merge_same(parts.iter().map(|s| (if s.0 == "hole" { "break" } else { s.0 }, s.1, s.2)).filter(|s| s.2 > s.1).collect()).iter().map(|s| (s.0, s.1 as f64 / FPS, s.2 as f64 / FPS)).collect();
        info.drops = info.sections.iter().filter(|s| s.0 == "drop").map(|s| s.1).collect();
    }
    let part_at = |f: usize| parts.iter().rev().find(|s| s.1 <= f).map_or("calm", |s| s.0);
    let bottom = (p.floor.clamp(0.0, 0.95)) * 100.0;
    let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let scale = |v: f64| bottom + (top - bottom) * v.clamp(0.0, 100.0) / 100.0;
    let ms = |f: f64| f * 1000.0 / FPS;
    let amp = |v: f64, m: f64| (bottom + (v - bottom) * m).clamp(bottom.min(v), top.max(bottom));
    let mut pts: Vec<(f64, f64)> = hits::line(env, p, &a, &parts).into_iter().map(|(t, v)| (t, scale(v))).collect();
    // ---- 0.24.0, the whole video: push (earlier / later), progression, calm moments
    if p.push_ms.abs() > 0.5 { let d = p.push_ms.clamp(-60.0, 60.0); for x in pts.iter_mut() { x.0 += d; } }
    let total = ms(a.n as f64);
    let mut rests: Vec<(f64, f64)> = vec![];
    if p.rest_min >= 1.0 {
        let every = p.rest_min * 60_000.0;
        let mut mark = every;
        while mark < total - 30_000.0 {
            // the first beat after the mark that isn't in a drop or a build-up, with 8 s or more until the next one (1.21.0:
            // the calm moment ends there – it used to run 20 s whatever came, and took most of a drop's strength)
            let loud = |b: f64| matches!(part_at((b.round() as usize).min(a.n - 1)), "drop" | "build-up");
            let until = |s: f64| a.beats.iter().map(|&b| (ms(b), b)).find(|x| x.0 > s && x.0 < s + 20_000.0 && loud(x.1)).map_or(s + 20_000.0, |x| x.0 - 100.0);
            let Some((s, e)) = a.beats.iter().filter(|&&b| ms(b) >= mark && !loud(b)).map(|&b| (ms(b), until(ms(b)))).find(|x| x.1 - x.0 >= 8_000.0) else { break };
            rests.push((s, e));
            mark = s + every;
        }
    }
    let prog = p.progression.clamp(-1.0, 1.0);   // (1.211.0, TODO 334: below 0 it starts strong and gets calmer)
    if prog != 0.0 || !rests.is_empty() {
        for x in pts.iter_mut() {
            // (1.96.0: on a vibrator a drop near the start of a slow burn gives up only half as much)
            let less = if part_at(((x.0 + 60.0) * FPS / 1000.0).max(0.0) as usize) == "drop" { 0.25 } else { 0.5 };
            let at = (x.0 / total.max(1.0)).clamp(0.0, 1.0);
            let mut m = 1.0 - prog.abs() * less * if prog > 0.0 { 1.0 - at } else { at };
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
        let story = hits::story(env, &a, &parts);
        for &(s, e) in &free {
            let (s, e) = (ms(s), ms(e));
            // (1.97.0: quiet before a drop's first hit here too)
            let e = if info.drops.iter().any(|d| (d * 1000.0 - e).abs() < 1500.0) { e - 1200.0 } else { e };
            if e - s < 1500.0 { continue; }
            pts.retain(|x| x.0 < s || x.0 > e);
            pts.push((s, scale(0.0)));
            // (1.96.0: softer in a song with drops, a loud intro was more than the drop after it)
            let here: Vec<(f64, f64)> = sound.iter().copied().filter(|x| x.0 > s + 50.0 && x.0 < e - 50.0).collect();
            {
                let here: Vec<(f64, f64)> = here.into_iter().map(|x| (x.0, (x.1 - bottom).max(0.0) / (top - bottom).max(1.0) * 100.0 * story.at(x.0 * FPS / 1000.0))).collect();
                pts.extend(hits::out_of(&here, hits::thick_of(p), hits::sh(p)).into_iter().filter(|x| x.0 > s && x.0 < e).map(|(t, v)| (t, scale(v))));
            }
            pts.push((e, scale(0.0)));
        }
    }
    // in time order, one point per millisecond, inside the video
    let end = ms(a.n as f64);
    let mut pts: Vec<(f64, f64)> = pts.into_iter().filter(|x| x.0 >= 0.0 && x.0 <= end).map(|(t, v)| (t.round(), v.round().clamp(0.0, 100.0))).collect();
    pts.sort_by(|x, y| x.0.total_cmp(&y.0));
    pts.dedup_by(|later, earlier| later.0 == earlier.0);
    Some((pts, info))
}

/// a song without any beat on a vibrator: hits on its loudest moments instead of a line that buzzes (TODO 116)
pub fn hits_out_of_sound(sound: &[(f64, f64)], p: &AutoParams) -> Vec<(f64, f64)> {
    let bottom = p.floor.clamp(0.0, 0.95) * 100.0; let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let line: Vec<(f64, f64)> = sound.iter().map(|x| (x.0, (x.1 - bottom).max(0.0) / (top - bottom) * 100.0)).collect();
    let mut out: Vec<(f64, f64)> = hits::out_of(&line, hits::thick_of(p), hits::sh(p)).into_iter().map(|(t, v)| (t.max(0.0).round(), (bottom + (top - bottom) * v / 100.0).round())).collect();
    if out.len() < 2 { return sound.to_vec(); }
    if out[0].0 > 0.0 { out.insert(0, (0.0, bottom)); }
    if let Some(l) = sound.last() && out[out.len() - 1].0 < l.0 { out.push((l.0, bottom)); }
    out.dedup_by(|later, earlier| later.0 <= earlier.0);
    out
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
        let f = ext_beats(&p, 2000, &[]).expect("steady");
        assert!((f[1] - f[0] - 48.0).abs() < 0.01, "{:?}", &f[..4]);
        // 120 BPM stays as it is
        let p = AutoParams { beat_ai: true, ext_beats: (0..40).map(|k| 500.0 + k as f64 * 500.0).collect(), ..Default::default() };
        let f = ext_beats(&p, 3000, &[]).expect("steady");
        assert!((f[1] - f[0] - 50.0).abs() < 0.01);
    }

    /// bug hunt F20: a Hero bar whose beats aren't in rising order (a hand-changed file) no longer crashes the maker
    #[test]
    fn beats_out_of_order_dont_crash() {
        let (env, _, _) = song();
        let mut beats: Vec<f64> = (0..60).map(|k| 1000.0 + k as f64 * 460.0).collect();
        beats.swap(10, 11); beats.swap(30, 40);
        let p = AutoParams { bar: Some(crate::bar::Bar { beats, ..Default::default() }), ..Default::default() };
        let _ = analyse(&env, &p);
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

    /// the line's strongest value within `r` ms of `t` (a block of Hero's kind has its points at its edges, not on the beat)
    pub(crate) fn around(pts: &[(f64, f64)], t: f64, r: f64) -> f64 {
        let at = |x: f64| { let i = pts.partition_point(|p| p.0 <= x); if i == 0 || i >= pts.len() { return 0.0; } let (a, b) = (pts[i - 1], pts[i]); a.1 + (b.1 - a.1) * (x - a.0) / (b.0 - a.0).max(1e-9) };
        (0..=(2.0 * r) as usize).map(|k| at(t - r + k as f64)).fold(0.0, f64::max)
    }
    #[test]
    fn vibe_hits_on_every_beat_of_the_drop_silent_break() {
        let (env, period, drop_start) = song();
        let (pts, _) = generate(&env, &params("vibrate")).unwrap();
        let at = |ms: f64| Some(around(&pts, ms, 40.0)).filter(|v| *v > 0.0);
        // first beat of the drop: full power
        assert_eq!(at((drop_start * 10.0).round()), Some(100.0), "drop hit at {:.0} ms", drop_start * 10.0);
        // every following beat in the drop is a hard hit, with a deep gap between
        for k in 1..20 {
            let t = ((drop_start + k as f64 * period) * 10.0).round();
            let v = at(t).unwrap_or(-1.0);
            assert!(v >= 70.0, "beat {k} at {t} ms: {v}");
        }
        let gaps = pts.iter().filter(|x| x.0 > drop_start * 10.0 + 500.0 && x.0 < 50_000.0).map(|x| x.1).fold(100.0, f64::min);
        assert!(gaps <= 30.0, "deep gaps between the hits: {gaps}");
        // the break is silent (a made-up curve has no filter's delay, so here a hit comes HEARD_LATE early)
        assert!(pts.iter().filter(|x| x.0 > 25_300.0 && x.0 < drop_start * 10.0 - 50.0).all(|x| x.1 == 0.0));
        // Range scales it: depth 0.5 → nothing above 50
        let (half, _) = generate(&env, &AutoParams { depth: 0.5, ..params("vibrate") }).unwrap();
        assert!(half.iter().all(|x| x.1 <= 50.0));
    }

    /// (1.198.2, TODO 296) a stroker's Beat is the vibrator's hits: all the way in on every one it plays, behind the guard too, 2× or not
    #[test]
    fn a_strokers_beat_goes_all_the_way_in() {
        let (env, period, drop_start) = song();
        for (density, spd) in [(0.2, 1.0), (0.5, 1.0), (1.0, 1.0), (1.0, 2.0)] {
            let of = |toy: &str| crate::autoscript::generate_with_note(&env, &AutoParams { density, spd_drop: spd, spd_groove: spd, spd_build: spd, shape: "rhythm".into(), ..params(toy) }).0;
            let (pts, vib) = (of("stroke"), of("vibrate"));
            let low: Vec<f64> = pts.windows(3).filter(|w| w[1].1 < w[0].1 && w[1].1 < w[2].1).map(|w| w[1].0).collect();
            assert!(low.len() > 20 && pts.windows(3).all(|w| !(w[1].1 < w[0].1 && w[1].1 < w[2].1) || w[1].1 <= 1.0), "every stroke ends all the way in");
            let hits = crate::autoscript::hit_tops(&vib);
            assert!(low.iter().all(|t| hits.iter().any(|h| (h.0 - t).abs() <= 25.0)), "each on one of the vibrator's hits");
            assert!(low.iter().any(|t| (t - drop_start * 10.0).abs() <= 45.0), "one on the drop");
            if density > 0.4 {
                for k in 0..20 { let t = (drop_start + k as f64 * period) * 10.0; assert!(low.iter().any(|x| (x - t).abs() <= 45.0), "beat {k} of the drop"); }
                let tall = pts.iter().filter(|x| x.0 > drop_start * 10.0 && x.0 < drop_start * 10.0 + 9_000.0 && x.1 >= 60.0).count();
                assert!(tall >= 15, "long strokes in the drop: {tall}");
            }
            let line = crate::strokes::fit_deep(&crate::engine::stroker_points_with(&pts, 6.0), crate::strokes::script_speed(0.8, 0.9));
            let all = crate::strokes::stroke_gate_tests::arrivals(&line, &crate::strokes::stroke_gate_tests::play(&line, 0.8));
            assert!(all.iter().all(|x| x.1.abs() <= 45.0), "{:?}", all.iter().find(|x| x.1.abs() > 45.0));
            assert!(all.iter().filter(|x| x.2 > 5.0).count() * 50 < all.len(), "the toy gets to where the script says");
        }
    }

    /// (1.198.2, TODO 296) a soft hit after a pause comes slowly, a full one faster; *Every beat, shorter* never shakes; nothing leaves the range
    #[test]
    fn a_strokers_soft_hits_are_slow_and_nothing_shakes() {
        let q = |f: f64| AutoParams { short_fast: f, ..params("stroke") };
        let down = |s: f64| { let l = crate::autoscript::beat_strokes(&[(2000.0, 1.0), (9000.0, s)], &q(0.0)); let i = l.iter().rposition(|x| x.0 == 9000.0).unwrap(); (l[i - 1].1 - l[i].1) / (l[i].0 - l[i - 1].0) * 1000.0 };
        assert!(down(0.2) < 230.0 && down(1.0) > 300.0 && down(1.0) < 360.0, "{} {}", down(0.2), down(1.0));
        for gap in [60.0, 110.0, 170.0, 240.0, 330.0, 800.0, 3000.0] { for f in [0.0, 1.0] { for tilt in [-1.0, 0.0, 1.0] { for (floor, depth) in [(0.0, 1.0), (0.3, 0.7)] {
            let hits: Vec<(f64, f64)> = (0..60).map(|i| (300.0 + i as f64 * gap, [1.0, 0.3, 0.6, 0.0][i % 4])).collect();
            let l = crate::autoscript::beat_strokes(&hits, &AutoParams { stroke_tilt: tilt, floor, depth, ..q(f) });
            assert!(l.windows(2).all(|w| w[1].0 > w[0].0 && (w[1].1 - w[0].1).abs() / (w[1].0 - w[0].0) * 1000.0 < 360.0), "{gap} {f} {tilt}: too fast or out of order");
            assert!(l.iter().all(|x| x.1 >= floor * 100.0 - 0.01 && x.1 <= depth * 100.0 + 0.01), "{gap} {f}: outside the range");
            let low: Vec<f64> = l.iter().filter(|x| x.1 <= floor * 100.0 + 0.01).map(|x| x.0).collect();
            assert!(!low.is_empty() && low.windows(2).all(|w| w[1] - w[0] >= if f > 0.5 { 199.0 } else { 289.0 }), "{gap} {f}: a shake");
        } } } }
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
        let in_pump: Vec<f64> = pts.iter().filter(|x| x.0 > 25_600.0 && x.0 < drop_start * 10.0 - 50.0).map(|x| x.1).collect();
        assert!(in_pump.iter().any(|&v| v >= 34.0), "pulses in the pump: {in_pump:?}");
        assert!(in_pump.iter().all(|&v| v <= 70.0), "softer than the drop: {in_pump:?}");
        // the drop still starts with its full hit
        let first = around(&pts, drop_start * 10.0, 40.0);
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
    fn follows_a_song_that_gets_a_little_faster() {
        // 120 → 121.2 BPM over two minutes: one even grid is off by a whole beat somewhere
        let n = 12_000usize; let mut beats = vec![]; let (mut t, mut per) = (20.0f64, 50.0f64);
        while t < n as f64 - 30.0 { beats.push(t); t += per; per = 50.0 - 0.5 * t / n as f64; }
        let mut b = vec![vec![1e-6f32; n]; 7];
        for (k, &t) in beats.iter().enumerate() { let i = t.round() as usize; for j in 0..10 { let v = 0.5f32.powi(j as i32); b[0][i + j] += v; b[1][i + j] += v; b[4][i + j] += 0.2 * v; }
            if k % 2 == 1 { let h = (t + per / 2.0).round() as usize; for j in 0..6 { b[6][h + j] += 0.05 * 0.5f32.powi(j as i32); } } }
        let env = Envelope { full: (0..n).map(|i| b.iter().map(|x| x[i]).sum()).collect(), low: b[0].clone(), bands: b, ..Default::default() };
        let (g, _) = super::beat_grid(&env, &AutoParams { shape: "rhythm".into(), freq_lo: 20.0, freq_hi: 200.0, ..Default::default() }).expect("a beat");
        let off: Vec<f64> = beats.iter().map(|&t| g.iter().map(|x| (x / 10.0 - t).abs()).fold(f64::MAX, f64::min)).collect();
        let ok = off.iter().filter(|&&d| d <= 6.0).count() as f64 / off.len() as f64;
        assert!(ok > 0.9, "only {:.0} % of the beats", ok * 100.0);
    }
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

    /// The made-up song winds up (busier, louder drums) before its drop: that's a build-up, and the hits get stronger in it.
    #[test]
    fn finds_the_build_up_and_gets_stronger_in_it() {
        let (env, _, _) = song();
        let (info, _) = analyse(&env, &params("vibrate")).unwrap();
        let b = info.sections.iter().find(|s| s.0 == "build-up" && s.1 < 23.0 && s.2 > 24.0).unwrap_or_else(|| panic!("{:?}", info.sections));
        let (pts, _) = generate(&env, &params("vibrate")).unwrap();
        let top = |a: f64, e: f64| pts.iter().filter(|x| x.0 > a * 1000.0 && x.0 < e * 1000.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(top(b.2 - 1.5, b.2) > top(b.1 + 0.6, b.1 + 2.0) + 5.0, "{} then {}", top(b.1 + 0.6, b.1 + 2.0), top(b.2 - 1.5, b.2));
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
        let _ = dbl;   // (double time on a vibrator: only where the motor keeps the hits apart, see `a_motor_keeps_every_hit_apart`)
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
mod pmv_side_tests {
    /// (TODO 293) Does the full hit come when it shows? Short pieces with their eyes, all at once; the eyes are kept in STEAMY_OUT, so a second run is
    /// quick. STEAMY_OLD_REVEALS=1 = as before 1.198.1. STEAMY_DIR=<pieces> STEAMY_OUT=<dir> cargo test --release --lib reveals_on_time -- --ignored --nocapture
    #[test]
    #[ignore]
    fn reveals_on_time() {
        let out = std::path::PathBuf::from(std::env::var("STEAMY_OUT").expect("STEAMY_OUT")); std::fs::create_dir_all(&out).unwrap();
        let ff = std::env::var("STEAMY_FFMPEG").map(std::path::PathBuf::from).expect("STEAMY_FFMPEG");
        let old = std::env::var("STEAMY_OLD_REVEALS").is_ok();
        let all: Vec<_> = std::fs::read_dir(std::env::var("STEAMY_DIR").expect("STEAMY_DIR")).unwrap().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "mp4")).collect();
        std::thread::scope(|s| for v in &all { let (out, ff) = (&out, &ff); s.spawn(move || {
            let (name, video) = (v.file_stem().unwrap().to_string_lossy().into_owned(), v.to_string_lossy().into_owned());
            let dir = out.join(&name); let look = crate::seen::eyes_kept(&dir, "x", &video, ff, &|| false, &|_, _| {}).expect("eyes");
            let env = crate::decode::envelope_ffmpeg(&video, ff, 0.0, |_| {}).expect("sound");
            let p = crate::autoscript::AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, auto_recipe: "auto".into(), density: 1.0, sensitivity: 1.0, phrasing: true, eyes: true,
                show: Some(look.show.clone()), cuts: look.cuts.clone(), look: Some(look.clone()), ..Default::default() };
            let (pts, ..) = crate::autoscript::generate_with_note(&env, &p);
            std::fs::write(dir.join(if old { "old.json" } else { "new.json" }), serde_json::to_string(&serde_json::json!({ "pts": pts, "steps": look.steps, "cuts": look.cuts })).unwrap()).unwrap();
        }); });
    }
    /// (TODO 129 D) steamytoy dev: Beat from the sound of many videos, for the side-by-side with handmade PMV scripts.
    /// `STEAMY_LIST=<name\tvideo lines> STEAMY_OUT=<dir> [STEAMY_FFMPEG=<exe>] cargo test --lib pmv_side_by_side -- --ignored --nocapture`
    /// Writes <dir>/<name>.json: the vibrator line (sound only, no eyes, default settings), the beats, the parts, the drops.
    #[test]
    #[ignore]
    fn pmv_side_by_side() {
        let list = std::fs::read_to_string(std::env::var("STEAMY_LIST").expect("STEAMY_LIST")).unwrap();
        let out = std::path::PathBuf::from(std::env::var("STEAMY_OUT").expect("STEAMY_OUT"));
        let ff = std::env::var("STEAMY_FFMPEG").map(std::path::PathBuf::from).ok().or_else(|| crate::ffmpeg::find(&crate::store::data_dir())).expect("ffmpeg");
        std::fs::create_dir_all(&out).unwrap();
        let jobs: Vec<(String, String)> = list.lines().filter_map(|l| l.split_once('\t')).map(|(a, b)| (a.trim().to_string(), b.trim().to_string())).collect();
        let jobs = std::sync::Arc::new(std::sync::Mutex::new(jobs));
        let hs: Vec<_> = (0..4).map(|_| { let (jobs, ff, out) = (jobs.clone(), ff.clone(), out.clone()); std::thread::spawn(move || loop {
            let Some((name, video)) = jobs.lock().unwrap().pop() else { break };
            let dst = out.join(format!("{name}.json"));
            if dst.exists() { continue; }
            // (with the app's own ears first: FFmpeg hears the same song a little differently, and a finder can go wrong on that. 1.211.0)
            let Ok(env) = crate::decode::envelope(&video, |_| {}).or_else(|_| crate::decode::envelope_ffmpeg(&video, &ff, 0.0, |_| {})) else { println!("FAIL {name}"); continue };
            // STEAMY_BANDS=<file>: the seven curves as Beat hears them (f32, frame by frame), for a measuring script
            if let Ok(f) = std::env::var("STEAMY_BANDS") { let b: Vec<u8> = (0..env.bands[0].len()).flat_map(|i| env.bands.iter().flat_map(move |k| k.get(i).copied().unwrap_or(0.0).to_le_bytes())).collect(); std::fs::write(f, b).unwrap(); }
            let mut p = crate::autoscript::AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, auto_recipe: "auto".into(), ..Default::default() };
            // a try: STEAMY_SPD="groove,build" and STEAMY_MIX="groove,build" (the window's own sliders)
            let two = |k: &str| std::env::var(k).ok().and_then(|v| v.split_once(',').and_then(|(a, b)| Some((a.parse::<f64>().ok()?, b.parse::<f64>().ok()?))));
            // STEAMY_PARAMS=<a script steamytoy made>: exactly its settings (beats, eyes, everything), to make it again outside the app
            if let Ok(f) = std::env::var("STEAMY_PARAMS") { let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap(); p = serde_json::from_value(v["metadata"]["steamytoy_auto"].clone()).unwrap(); }
            // STEAMY_EYES=<folder of song_dump jsons (job 051)>: that clip's eyes and Beat This!'s beats, as the app has them
            if let Ok(d) = std::env::var("STEAMY_EYES") {
                let Ok(t) = std::fs::read_to_string(std::path::Path::new(&d).join(format!("{name}.json"))) else { println!("no eyes {name}"); continue };
                let v: serde_json::Value = serde_json::from_str(&t).unwrap();
                let look: Option<crate::seen::Sees> = serde_json::from_value(v["look"].clone()).ok();
                let n = v["heard"]["full"].as_array().map_or(0, |a| a.len()) as f64;
                let b: Vec<f64> = v["heard"]["beats"].as_array().map(|a| a.iter().filter_map(|x| x.as_f64()).collect()).unwrap_or_default();
                let ms = if b.last().is_some_and(|l| *l < n * 2.0) { b.iter().map(|x| x * 10.0).collect() } else { b };
                p.cuts = look.as_ref().map_or(vec![], |l| l.cuts.clone()); p.look = look; p.beat_ai = !ms.is_empty(); p.ext_beats = ms;
                p.sensitivity = 1.0; p.density = 1.0;
            }
            // STEAMY_FAST=1: the fast cuts looked for now (1.207.0), for a script from before; =<folder>: the ones an earlier run wrote there
            if let Ok(d) = std::env::var("STEAMY_FAST") && let Some(l) = p.look.as_mut() {
                let had = std::fs::read_to_string(std::path::Path::new(&d).join(format!("{name}.json"))).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok()).and_then(|v| serde_json::from_value::<Vec<f64>>(v["cuts"].clone()).ok());
                l.cuts = had.unwrap_or_else(|| crate::changes::join(&l.cuts, &crate::changes::scan(&video, &ff, &|| false, &|_| {}).expect("cuts").1)); p.cuts = l.cuts.clone();
            }
            if let Ok(r) = std::env::var("STEAMY_RECIPE") { p.auto_recipe = r; }
            if let Ok(x) = std::env::var("STEAMY_PLAIN") { p.plain = x.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(); }
            if let Some((g, b)) = two("STEAMY_SPD") { p.spd_groove = g; p.spd_build = b; }
            if let Some((g, b)) = two("STEAMY_MIX") { p.mix_groove = g; p.mix_build = b; }
            let (pts, note, _) = crate::autoscript::generate_with_note(&env, &p);
            let (beats, bpm, sections, drops) = match super::analyse(&env, &p) {
                Some((info, a)) => (a.beats.iter().map(|b| b * 10.0).collect::<Vec<f64>>(), info.bpm, serde_json::to_value(&info.sections).unwrap_or_default(), serde_json::to_value(&info.drops).unwrap_or_default()),
                None => (vec![], 0.0, serde_json::Value::Null, serde_json::Value::Null),
            };
            let parts = super::analyse(&env, &p).map(|(_, a)| super::hits::parts(&env, &a)).unwrap_or_default();
            let mut j = serde_json::json!({ "cuts": p.cuts, "pts": pts.iter().map(|x| [x.0.round(), x.1.round()]).collect::<Vec<_>>(), "note": note, "bpm": bpm, "beats": beats, "parts": parts,
                "sections": sections, "drops": drops, "len": env.full.len() as f64 * 10.0 });
            // STEAMY_FLUX=1: how much the sound rises every 10 ms (all bands, log), to check by ear-less maths which grid sits on the song (TODO 107)
            if std::env::var("STEAMY_FLUX").is_ok() {
                let bands: Vec<&Vec<f32>> = if env.bands.is_empty() { vec![&env.full] } else { env.bands.iter().collect() };
                let flux: Vec<i64> = (0..env.full.len()).map(|i| if i == 0 { 0 } else { (bands.iter().map(|b| { let (x, y) = (b.get(i - 1).copied().unwrap_or(0.0), b.get(i).copied().unwrap_or(0.0)); ((y + 1e-6).ln() - (x + 1e-6).ln()).max(0.0) }).sum::<f32>() * 100.0) as i64 }).collect();
                j["flux"] = serde_json::json!(flux);
            }
            std::fs::write(&dst, serde_json::to_string(&j).unwrap()).unwrap();
            println!("ok   {name}  {} points  {:.0} bpm", pts.len(), bpm);
        }) }).collect();
        for h in hs { let _ = h.join(); }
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
    /// (1.97.2, 112) 0 to 10 s calm, one lone boom, a calm bar, then the music comes in for good, with a hole of two beats later: the big
    /// hit belongs where it comes in and stays, with nothing right before it, and the toy rests in the hole
    #[test]
    fn a_lone_boom_is_no_drop() {
        let b = 50usize; let (n, boom, real, hole) = (6000usize, 1000usize, 1200usize, 3200usize);
        let loud = |i: usize| i >= real && !(hole..hole + 2 * b).contains(&i);
        let env = super::Envelope { full: (0..n).map(|i| (if loud(i) || (boom..boom + 25).contains(&i) { 0.2 } else { 0.01 }) * (if i % b < 12 { 1.5 } else { 0.8 })).collect(), ..Default::default() };
        let beats: Vec<f64> = (0..n / b).map(|k| (k * b) as f64).collect();
        let a = super::Analysis { n, periods: vec![b as f64; beats.len()], beats, sections: vec![("groove", 0, boom), ("drop", boom, n)], drive: vec![], kick: vec![], kick_hits: vec![], peaks: vec![] };
        let pts = super::hits::line(&env, &base(), &a, &super::hits::parts(&env, &a));
        let up: Vec<(f64, f64)> = pts.windows(2).filter(|w| w[1].1 > w[0].1 && w[0].1 == 0.0).map(|w| w[1]).collect();
        let near = |t: usize| up.iter().find(|x| (x.0 - t as f64 * 10.0).abs() <= 60.0).map_or(0.0, |x| x.1);
        assert!(near(real) >= 99.0 && near(boom) < 60.0, "{:?}", &up[..30]);
        assert!(!up.iter().any(|x| x.0 > real as f64 * 10.0 - 900.0 && x.0 < real as f64 * 10.0 - 60.0), "quiet before it");
        assert!(!up.iter().any(|x| x.0 > hole as f64 * 10.0 - 60.0 && x.0 < (hole + 2 * b) as f64 * 10.0 - 60.0), "it rests in the hole");
        assert!(near(hole + 2 * b) >= 99.0, "and hits when it's back");
    }
    /// a made-up song from 10 ms frames: per beat (kick, clap, how loud the rest is)
    fn made(beats: usize, of: impl Fn(usize) -> (f32, f32, f32)) -> (super::Envelope, super::Analysis) {
        let b = 48usize; let n = beats * b;
        let mut bands = vec![vec![0.0005f32; n]; 7];
        for k in 0..beats { let (kick, clap, rest) = of(k); for i in 0..b {
            let f = 0.9f32.powi(i as i32);
            for x in 0..3 { bands[x][k * b + i] += kick * f + rest * 0.4; }
            for x in 3..7 { bands[x][k * b + i] += rest * 0.3; }
            if i < 16 { for x in 5..7 { bands[x][k * b + i] += clap; } }
            if i < 2 { for x in 5..7 { bands[x][k * b + i] += 0.12; } }   // a hat on every beat: as high as the clap, only short
        } }
        let full = (0..n).map(|i| bands.iter().map(|x| x[i].powi(2)).sum::<f32>().sqrt()).collect();
        let at: Vec<f64> = (0..beats).map(|k| (k * b) as f64).collect();
        (super::Envelope { full, bands, ..Default::default() }, super::Analysis { n, periods: vec![b as f64; beats], beats: at, sections: vec![], drive: vec![], kick: vec![], kick_hits: vec![], peaks: vec![] })
    }
    /// (TODO 120, CLIP 291) the bass comes in at beat 32, the drop was found 6 beats late
    #[test]
    fn a_late_drop_goes_back_to_where_the_bass_comes_in() {
        let (env, mut a) = made(96, |k| if k < 32 { (0.0, 0.05, 0.02) } else { (0.3, 0.1, 0.05) });
        a.sections = vec![("groove", 0, 38 * 48), ("drop", 38 * 48, a.n)];
        let p = super::hits::parts(&env, &a);
        let d = p.iter().find(|s| s.0 == "drop").unwrap();
        assert!(d.1.abs_diff(32 * 48) <= 4, "{p:?}");
    }
    /// (TODO 120, CLIP 350) 20 beats a bit stronger, two quiet ones, then the real drop: they lead up to it. With a clear jump of its own
    /// the first one is a drop too
    #[test]
    fn what_leads_into_a_bigger_drop_builds_up() {
        for own in [false, true] {
            let (env, mut a) = made(96, |k| match k { 0..=19 => if own { (0.0, 0.0, 0.004) } else { (0.09, 0.02, 0.02) }, 20..=39 => (0.1, 0.02, 0.02), 40..=41 => (0.0, 0.0, 0.005), _ => (0.35, 0.1, 0.06) });
            a.sections = vec![("groove", 0, 20 * 48), ("drop", 20 * 48, 40 * 48), ("pump", 40 * 48, 42 * 48), ("drop", 42 * 48, a.n)];
            let p = super::hits::parts(&env, &a);
            let at = p.iter().find(|s| s.1 <= 25 * 48 && s.2 > 25 * 48).unwrap();
            assert_eq!(at.0, if own { "drop" } else { "build-up" }, "{p:?}");
            assert!(p.iter().any(|s| s.0 == "drop" && s.1.abs_diff(42 * 48) <= 4), "{p:?}");
            let pts = super::hits::line(&env, &base(), &a, &p);
            assert!(!pts.iter().any(|x| x.1 > 0.0 && x.0 > 40.2 * 480.0 && x.0 < 41.8 * 480.0), "quiet before it, over the pump");
        }
    }
    /// (TODO 104, CLIP 315) a kick on every beat, a clap on 2 and 4: they're the strongest. All alike: the accents in fours
    #[test]
    fn the_claps_are_the_strongest() {
        let top = |clap: f32| { let (env, mut a) = made(96, |k| (0.3, if k % 2 == 1 { clap } else { 0.0 }, 0.02)); a.sections = vec![("drop", 0, a.n)];
            let pts = super::hits::line(&env, &AutoParams { density: 1.0, evenness: 0.0, ..base() }, &a, &super::hits::parts(&env, &a));
            [4, 5, 6, 7].map(|k| pts.iter().filter(|x| (x.0 - k as f64 * 480.0).abs() < 60.0).map(|x| x.1).fold(0.0, f64::max)) };
        let v = top(0.12);
        assert!(v[1] >= 95.0 && v[3] >= 95.0 && v[0] <= v[1] - 5.0 && v[2] <= v[3] - 5.0, "{v:?}");   // (1.110.0: +20 % brings the top closer to 100, the order stays)
        let t = top(0.0); assert!(t[0] > t[2] + 1.5 && t[2] > t[1] + 5.0 && t[1] == t[3], "{t:?}");
    }
    /// (TODO 34, CLIP 291, 380) quiet, a tease, the real action (no drop was found there), a cool down with a beat: each as strong as the song
    /// is, the action starts with a big one after a moment of quiet, and what cools down never goes limp
    #[test]
    fn the_script_tells_the_songs_story() {
        super::hits::NO_FINALE.with(|c| c.set(true));   // (1.110.0: this one measures the song and the ladder; the first times and the finale have their own test)
        let (env, mut a) = made(160, |k| match k { 0..=24 => (0.004, 0.0, 0.0005), 25..=59 => (0.08, 0.01, 0.01), 60..=119 => (0.4, 0.08, 0.06), _ => (0.05, 0.006, 0.006) });
        a.sections = vec![("groove", 0, a.n)];
        let parts = vec![("groove", 0, a.n)];
        let pts = super::hits::line(&env, &base(), &a, &parts);
        let up: Vec<(f64, f64)> = pts.windows(2).filter(|w| w[0].1 < 1.0 && w[1].1 > 1.0).map(|w| w[1]).collect();
        let part = |x: f64, y: f64| { let mut v: Vec<f64> = up.iter().filter(|h| h.0 >= x * 480.0 && h.0 < y * 480.0).map(|h| h.1).collect(); v.sort_by(|p, q| p.total_cmp(q)); v[v.len() / 2] };
        let (quiet, tease, action, cool) = (part(2.0, 22.0), part(30.0, 56.0), part(64.0, 116.0), part(126.0, 156.0));
        assert!(quiet + 10.0 < tease && tease + 10.0 < action && cool + 10.0 < action && cool >= 0.5 * action, "{quiet} {tease} {action} {cool}");
        assert!(up.iter().any(|h| (h.0 - 60.0 * 480.0).abs() < 70.0 && h.1 >= 95.0), "a big one where the action starts");
        assert!(!up.iter().any(|h| h.0 > 58.7 * 480.0 && h.0 < 59.7 * 480.0), "quiet right before it");
    }
    /// (CLIP 380) the bass goes away for 16 beats and the song goes on, then it drops: it climbs there. With the bass still in it, it's no build-up
    #[test]
    fn without_the_bass_before_a_drop_it_builds_up() {
        for gone in [true, false] {
            let (env, mut a) = made(128, |k| match k { 0..=47 => (0.12, 0.06, 0.03), 48..=63 => (if gone { 0.0 } else { 0.12 }, 0.06, 0.03), _ => (0.3, 0.1, 0.06) });
            a.sections = vec![("groove", 0, 64 * 48), ("drop", 64 * 48, a.n)];
            let p = super::hits::parts(&env, &a);
            assert_eq!(p.iter().any(|s| s.0 == "build-up" && s.1.abs_diff(48 * 48) < 48 && s.2.abs_diff(64 * 48) < 10), gone, "{p:?}");
            if !gone { continue; }
            let pts = super::hits::line(&env, &base(), &a, &p);
            let top = |x: f64, y: f64| pts.iter().filter(|q| q.0 >= x * 480.0 && q.0 < y * 480.0).map(|q| q.1).fold(0.0, f64::max);
            let (start, end, drop) = (top(48.8, 51.5), top(58.8, 61.5), top(63.8, 65.0));
            assert!(end >= start + 10.0 && drop >= end + 8.0, "{start} {end} {drop}");
        }
    }
    /// (CLIP 302) the AI's beat doubles for a moment and leaves two out: a steady song keeps its beat. At half the speed for longer, it stays
    /// (1.151.4, CLIP 0252, the user: "the mega drop comes one tick too early") after a pause the bass runs up to the drop in the last third of
    /// the beat before it: the pause lasts until the drop. A drop that has its kick from the start of the beat stays where it is
    #[test]
    fn a_run_up_is_not_the_drop() {
        // beat 39: no bass until its last quarter (a run-up), from its middle on, or from its start
        let next = |from: usize| { let (mut env, a) = made(96, |k| match k { 0..=31 => (0.0, 0.05, 0.05), 37..=39 => (0.0, 0.03, 0.02), _ => (0.4, 0.1, 0.03) });
            for i in 39 * 48 + from..40 * 48 { for x in 0..3 { env.bands[x][i] = 0.42; } env.full[i] = 0.75; }
            super::hits::run_up(&env, &a, a.n, 39 * 48) };
        assert_eq!(next(36), Some(40 * 48), "a run-up: the drop is the next beat");
        assert_eq!(next(24), None, "half a beat of bass: it's there"); assert_eq!(next(0), None, "there from the start");
        // one that is heard between two beats stays there
        let (mut env, a) = made(96, |k| if (37..=39).contains(&k) { (0.0, 0.03, 0.02) } else { (0.4, 0.1, 0.03) });
        for i in 39 * 48 + 10..40 * 48 { for x in 0..3 { env.bands[x][i] = 0.42; } env.full[i] = 0.75; }
        assert_eq!(super::hits::run_up(&env, &a, a.n, 39 * 48 + 10), None);
    }
    #[test]
    fn a_steady_song_keeps_its_beat() {
        let full = vec![0.1f32; 8000];
        let mut f: Vec<f64> = (0..120).map(|k| 10.0 + k as f64 * 46.0).collect();
        f.remove(61); f.remove(61); for k in 0..4 { f.push(10.0 + (30.5 + k as f64) * 46.0); } f.sort_by(f64::total_cmp);
        let g = super::even_grid(f, &full);
        assert_eq!(g.len(), 120); assert!(g.windows(2).all(|w| (w[1] - w[0] - 46.0).abs() < 0.5), "{g:?}");
        let half: Vec<f64> = (0..120).filter(|k| !(60..90).contains(k) || k % 2 == 0).map(|k| k as f64 * 46.0).collect();
        assert_eq!(super::even_grid(half.clone(), &full), half);
    }
    /// (1.209.1, CLIP 0274) 110, then 125, a beat missing in each and one right at the change: all three are back. One tempo: as before
    #[test]
    fn two_tempos_keep_their_beats() {
        let mut f = vec![]; let mut x = 100.0; for _ in 0..40 { f.push(x); x += 54.0; } for _ in 0..60 { f.push(x); x += 48.0; }
        let full = vec![0.5f32; x as usize + 50];
        let mut g = f.clone(); g.remove(70); g.remove(41); g.remove(20);
        let out = super::even_tempos(g, &full);
        assert_eq!(out.len(), f.len(), "{out:?}"); assert!(out.iter().zip(&f).all(|(a, b)| (a - b).abs() < 4.0));
        let one: Vec<f64> = f[..40].to_vec(); assert_eq!(super::even_tempos(one.clone(), &full), super::even_grid(one, &full));
    }
    /// (CLIP 302) the bass slams in for four beats, stops for three while the rest goes on, and is back: a pause and a big one. And the same kick
    /// on every beat is strong on every beat, whatever the claps do
    #[test]
    fn the_bass_stops_inside_a_drop_and_is_back() {
        super::hits::NO_FINALE.with(|c| c.set(true));   // (1.110.0: this one measures the song and the ladder; the first times and the finale have their own test)
        let (env, mut a) = made(128, |k| { let clap = if k % 4 == 1 { 0.16 } else { 0.02 }; match k { 0..=31 => (0.0, 0.05, 0.05), 32..=35 | 39.. => (0.3, 0.3, clap), _ => (0.0, 0.3, 0.06) } });
        a.sections = vec![("groove", 0, 32 * 48), ("drop", 32 * 48, a.n)];
        let p = super::hits::parts(&env, &a);
        assert!(p.iter().any(|s| s.0 == "hole" && s.1.abs_diff(36 * 48) <= 4 && s.2.abs_diff(39 * 48) <= 4), "{p:?}");
        let pts = super::hits::line(&env, &base(), &a, &p);
        let top = |x: f64, y: f64| pts.iter().filter(|q| q.0 >= x * 480.0 && q.0 < y * 480.0).map(|q| q.1).fold(0.0, f64::max);
        assert!(top(31.8, 32.5) >= 90.0, "the drop is there from its first beat: {}", top(31.8, 32.5));
        assert!(top(36.2, 38.7) <= 0.0 && top(38.8, 39.5) >= 90.0, "a pause, then it hits: {} {}", top(36.2, 38.7), top(38.8, 39.5));
        let weak = (44..120).map(|k| top(k as f64 - 0.2, k as f64 + 0.3)).fold(100.0, f64::min);
        assert!(weak >= 74.0, "a heavy kick is never light: {weak}");
    }
    /// (TODO 116, CLIP 357) no beat at all: single hits on the loudest moments, with room between them, never a line that buzzes
    /// CLIP 302: one long bass note slides down over four beats, as loud as before: four hits like stairs, then it's back. A note that stays is none
    #[test]
    fn where_the_bass_slides_down_the_hits_fall() {
        for (slides, want) in [(true, 1), (false, 0)] {
            let (mut e, a) = made(64, |_| (1.0, 0.3, 0.3));
            for v in e.bands[1].iter_mut() { *v *= 0.15; }   // (a kick is deeper than the note)
            let (x, y) = (a.beats[32] as usize, a.beats[36] as usize - 12);
            for i in x - 4..a.beats[36] as usize - 4 {
                let f = if slides { ((i.max(x) - x) as f32 / (y - x) as f32).min(1.0) } else { 0.0 };
                for b in e.bands.iter_mut().skip(2) { b[i] = 0.02; }
                e.bands[0][i] = 0.03 * 10f32.powf(f * 1.1); e.bands[1][i] = 1.0 - 0.3 * f;
            }
            let d = super::hits::dives(&e, &a, a.n);
            assert_eq!(d.len(), want, "{d:?}");
            if !slides { continue; }
            assert_eq!(d[0], (32, 36));
            let parts = vec![("groove", 0, a.n)];
            let l = super::hits::line(&e, &base(), &a, &parts);
            let top = |k: usize| l.iter().filter(|x| (x.0 - a.beats[k] * 10.0).abs() < 120.0).map(|x| x.1).fold(0.0, f64::max);
            let v: Vec<f64> = (32..37).map(top).collect();
            assert!(v[0] > 80.0 && v[1] < v[0] - 12.0 && v[2] < v[1] - 15.0 && v[3] < v[2] - 15.0 && v[3] > 10.0 && v[4] > 85.0, "{v:?}");
        }
    }

    fn hits_of(l: &[(f64, f64)]) -> Vec<(f64, f64, f64)> {   // (when, how strong, how long it's up)
        (1..l.len()).filter(|&i| l[i].1 > 5.0 && l[i - 1].1 < 1.0).map(|i| (l[i].0, l[i].1, l[i..].iter().find(|x| x.1 < 1.0).map_or(0.0, |x| x.0 - l[i].0))).collect()
    }

    /// CLIP 361: kicks on 1, the late 2 and the late 3, nothing on 4. The hits are the kicks, every four beats the same
    #[test]
    fn a_part_with_its_own_rhythm_plays_it() {
        let (mut e, a) = made(96, |k| (if k % 4 == 0 { 1.0 } else { 0.0 }, 0.0, 0.0));
        for k in (0..96).filter(|k| k % 4 == 1 || k % 4 == 2) { for i in 0..20 { for b in 0..3 { e.bands[b][k * 48 + 24 + i] += 0.9 * 0.9f32.powi(i as i32); } } }
        e.full = (0..e.full.len()).map(|i| e.bands.iter().map(|x| x[i].powi(2)).sum::<f32>().sqrt()).collect();
        let ks: Vec<usize> = (0..96).collect(); let mut known = vec![];
        let own = super::hits::own_rhythm(&e, &a, a.n, &ks, &mut known);
        assert_eq!(known.len(), 1, "one pattern for all of it");
        for (k, o) in own.iter().enumerate() {
            let at: Vec<f64> = o.as_ref().unwrap().iter().filter(|x| x.2).map(|x| x.0).collect();
            assert_eq!(at, match k % 4 { 0 => vec![0.0], 3 => vec![], _ => vec![0.5] }, "beat {k}");
        }
        // a song that pounds straight has none
        let (e, a) = made(96, |_| (1.0, 0.3, 0.2));
        assert!(super::hits::own_rhythm(&e, &a, a.n, &ks, &mut vec![]).iter().all(|x| x.is_none()));
    }

    /// (TODO 122) Beat's eyes: dressed = soft waves and a climb, silence, a long hit on the beat where it shows, then harder than by the song alone
    #[test]
    fn beat_plays_the_videos_story() {
        super::hits::NO_FINALE.with(|c| c.set(true));   // (1.110.0: this one measures the song and the ladder; the first times and the finale have their own test)
        // a calm groove, then a loud drop at the end
        let (e, a) = made(224, |k| if k >= 160 { (1.0, 0.5, 0.4) } else { (0.3, 0.06, 0.04) });
        let at = |k: usize| k as f64 * 480.0;
        let parts = vec![("groove", 0, 160 * 48), ("drop", 160 * 48, 224 * 48)];
        let p = AutoParams { density: 1.0, phrasing: true, show: Some(vec![(at(64), at(100), 1.0), (at(124), at(125), 1.0)]), ..base() };
        let (with, alone) = (super::hits::line(&e, &p, &a, &parts), super::hits::line(&e, &AutoParams { eyes: false, ..p.clone() }, &a, &parts));
        let most = |l: &[(f64, f64)], x: f64, y: f64| l.iter().filter(|q| q.0 >= x && q.0 < y).map(|q| q.1).fold(0.0, f64::max);
        assert!(most(&with, at(62) - 50.0, at(64) - 100.0) < 1.0, "it holds its breath");
        let long = hits_of(&with).into_iter().find(|h| (h.0 - at(64)).abs() < 60.0).expect("the reveal");
        assert!(long.1 > 95.0 && long.2 < 600.0, "{long:?}");
        assert!(most(&with, at(70), at(94)) > most(&alone, at(70), at(94)) + 8.0);
        assert!(most(&with, at(2), at(14)) < most(&with, at(66), at(98)) - 15.0, "the waves are softer");
        assert!(most(&with, at(124) - 60.0, at(124) + 60.0) > 90.0, "a flash is one hard hit");
        // (1.108.0, the user: "no more this stuff. they ruin the rhythm") no long blocks anywhere
        for l in [&with, &alone] { assert!(hits_of(l).iter().all(|h| h.1 < 80.0 || h.2 < 660.0)); }
        // (1.106.0) more to see: something bounces in the drop
        let look = |bounce: Vec<(f64, f64, f64, f64)>, shots: Vec<(f64, f64, u8)>| Some(crate::seen::Sees { show: p.show.clone().unwrap(), by: (0..216).map(|i| (i as f64 * 500.0, 0.5, 0.5)).collect(), bounce, cuts: vec![], steps: shots , pace: vec![], fast: true });
        let more = super::hits::line(&e, &AutoParams { look: look(vec![(at(168), at(184), 1.04, 0.8)], vec![]), ..p.clone() }, &a, &parts);
        let v = |k: usize| most(&more, at(k) - 60.0, at(k) + 60.0);
        assert!((170..182).step_by(2).all(|k| v(k) > v(k + 1) + 14.0 && v(k + 1) > 35.0), "hard down, light back up: {:?}", (168..186).map(v).collect::<Vec<_>>());
        // (1.108.0) the ladder: the same hits at the same places, as strong as what's in the picture, and only while it's there
        use crate::seen::*;
        let cuts = [PUSSY, COVERED_TITS, HOLE, COVERED_CROTCH, PUSSY, TITS, ASS, PUSSY];
        let shots: Vec<_> = std::iter::once((0.0, at(168), TITS)).chain(cuts.iter().enumerate().map(|(i, &w)| (at(168 + 4 * i), at(172 + 4 * i), w))).collect();
        let line_in = |shots, parts: &[(&'static str, usize, usize)]| super::hits::line(&e, &AutoParams { look: look(vec![], shots), ..p.clone() }, &a, parts);
        // (1.209.0) in the drop a picture that shows little takes nothing away, a pussy still adds
        let (dr, no) = (hits_of(&line_in(shots.clone(), &parts)), hits_of(&line_in(vec![], &parts)));
        for x in dr.iter().filter(|h| h.0 > at(168)) { if let Some(y) = no.iter().find(|y| (y.0 - x.0).abs() < 1.0) { assert!(x.1 >= y.1 - 3.0, "a drop never gets weaker: {x:?} {y:?}"); } }
        assert!(dr.iter().filter(|h| h.0 > at(168)).count() >= 50);
        // everywhere else it does: the same as one long groove
        let flat = vec![("groove", 0, 224 * 48)];
        let (own, song) = (line_in(shots, &flat), line_in(vec![], &flat));
        let top = |i: usize| most(&own, at(168 + 4 * i) - 60.0, at(172 + 4 * i) - 70.0);
        // (1.143.0, E: never below half of the music) the order stays, the steps at the bottom closer together
        for (x, y) in [(1, 3), (3, 5), (5, 6), (6, 2), (2, 0), (2, 4), (2, 7)] { assert!(top(x) < top(y) - 3.0, "step {x} {} under {y} {}", top(x), top(y)); }
        let (u, w): (Vec<_>, Vec<_>) = (hits_of(&own).into_iter().filter(|h| h.0 > at(168) - 60.0).collect(), hits_of(&song).into_iter().filter(|h| h.0 > at(168) - 60.0).collect());
        assert_eq!(u.iter().map(|h| h.0.round()).collect::<Vec<_>>(), w.iter().map(|h| h.0.round()).collect::<Vec<_>>(), "no hit moves, none goes");
        // nothing to see, or all of it: the song alone
        for show in [vec![], vec![(0.0, at(224), 1.0)]] { assert_eq!(super::hits::line(&e, &AutoParams { show: Some(show), ..p.clone() }, &a, &parts), alone); }
    }

    #[test]
    fn a_song_without_a_beat_gets_single_hits() {
        let sound: Vec<(f64, f64)> = (0..1200).map(|i| (i as f64 * 50.0, if i % 23 == 5 { 90.0 } else if i % 2 == 0 { 30.0 } else { 16.0 })).collect();
        let pts = super::hits_out_of_sound(&sound, &base());
        let up: Vec<f64> = pts.windows(2).filter(|w| w[0].1 == 0.0 && w[1].1 > 0.0).map(|w| w[1].0).collect();
        assert!(up.len() > 60 && up.windows(2).all(|w| w[1] - w[0] >= 300.0), "{} {:?}", up.len(), &up[..8]);
        assert!((5..1200).step_by(23).all(|i| up.iter().any(|t| (t - i as f64 * 50.0).abs() <= 30.0)), "every loud moment has its hit");
        assert!(pts.windows(2).all(|w| w[0].0 < w[1].0));
    }
    #[test]
    fn a_motor_keeps_every_hit_apart() {
        use crate::engine::{hit_fall, hit_hold};
        let (env, _, _) = super::tests::song();
        // whatever Detail, speed or recipe says: what the toy is told (after the engine's full hits) is off between two hits, and off
        // for a moment before every big one
        for rec in ["heard", "burn", "drops", "coaster"] { for density in [0.1, 0.5, 1.0] { for spd in [0.5, 1.0, 2.0] {
            let mut p = base(); super::apply_recipe(&mut p, rec);
            p.density = density; p.spd_groove = spd; p.spd_drop = spd; p.spd_build = spd; p.tail = 1.0;
            let pts = super::generate(&env, &p).unwrap().0;
            let (mut st, mut i, mut off, mut up, mut runs) = ((0.0, 0.0, f64::NEG_INFINITY), 0, 0.0, false, vec![]);
            let mut t = 0.0;
            while t < 70_000.0 {
                while i + 1 < pts.len() && pts[i + 1].0 <= t { i += 1; }
                let v = match pts.get(i + 1) { Some(b) if t >= pts[i].0 => pts[i].1 + (b.1 - pts[i].1) * (t - pts[i].0) / (b.0 - pts[i].0), _ => 0.0 };
                let told = hit_hold(&mut st, v / 100.0, t, hit_fall("punchy"));
                if told < 0.05 { off += 10.0; up = false; } else { if !up && told > 0.3 { runs.push((t, off)); up = true; off = 0.0; } else if up { off = 0.0; } }
                t += 10.0;
            }
            assert!(runs.len() > 20, "{rec} {density} {spd}: {runs:?}");
            assert!(runs.iter().skip(1).all(|r| r.1 >= 60.0), "{rec} {density} {spd}: {:?}", runs.iter().find(|r| r.1 < 60.0));
        } } }
    }
    /// (1.149.0) every one of Beat's hit shapes, thin and thick: each beat of the drop still hits, and the motor gives (nearly) every beat
    #[test]
    fn every_hit_shape_keeps_the_beats() {
        let (env, period, d) = super::tests::song();
        let own = crate::shapes::tests::drawn(); let names: Vec<(&str, Option<&crate::shapes::OwnShape>)> = super::hits::SHAPES.iter().map(|k| (*k, None)).chain(own.iter().map(|s| ("own", Some(s)))).collect();   // (1.198.0: drawn ones too)
        for (kind, own) in names { for w in [40.0, 80.0, 300.0] {
            let p = AutoParams { density: 1.0, evenness: 0.0, beat_shape: kind.into(), shape_own: own.cloned(), hero_width: w, ..base() }; let kind = own.map_or(kind, |s| s.name.as_str());
            let pts = super::generate(&env, &p).unwrap().0;
            assert!(pts.windows(2).all(|x| x[1].0 >= x[0].0), "{kind} {w}: goes back in time");
            for k in 0..12 { let v = super::tests::around(&pts, (d + k as f64 * period) * 10.0, 45.0); assert!(v >= 60.0, "{kind} {w}: beat {k} of the drop {v}"); }
            let f = crate::motor::felt(&pts); println!("{kind:>7} {w:>3}: apart {:.2} clear {:.2} felt {}", f.apart, f.clear, f.hits.len());
            // (Double and Throb are taps inside one hit on purpose: what counts is every beat still felt, as with Block)
            let block = crate::motor::felt(&super::generate(&env, &AutoParams { beat_shape: "block".into(), ..p.clone() }).unwrap().0).hits.len();
            assert!(f.hits.len() as f64 >= 0.8 * block as f64, "{kind} {w}: {} of {block} felt", f.hits.len());
        } }
    }
    #[test]
    fn the_accents_stay_in_fours_when_its_stronger() {
        let (env, period, d) = super::tests::song();
        let at = |p: &AutoParams, k: f64| super::tests::around(&super::generate(&env, p).unwrap().0, (d + k * period) * 10.0, 40.0);
        let p = AutoParams { density: 1.0, evenness: 0.0, ..base() };
        let four = |p: &AutoParams| [4.0, 5.0, 6.0, 7.0].map(|k| at(p, k));
        let f = four(&p); assert!(f[0] > f[2] + 1.5 && f[2] > f[1] + 5.0 && f[1] == f[3], "{f:?}");   // (1.110.0: +20 % brings the top closer to 100, the order stays)
        let v = four(&AutoParams { mix_drop: 1.3, ..p.clone() });
        assert!(v[0] > v[1] + 3.0 && v[2] > v[3] + 2.0 && v[1] >= 74.0, "{v:?}");   // (1.110.0: was 8 and 4 apart, the top is closer now. 1.147.0: big and small, the light ones at least 74)
        let v = four(&AutoParams { evenness: 1.0, ..p.clone() });
        assert_eq!(v, [97.0; 4], "Dynamics to the left: every hit the same");   // (90 before 1.110.0)
    }
    #[test]
    fn it_goes_quiet_right_before_the_drop() {
        let (env, period, drop_start) = super::tests::song();
        let pts = super::generate(&env, &base()).unwrap().0;
        let (a, b) = ((drop_start - period * 1.6) * 10.0, (drop_start - period * 0.3) * 10.0);
        let before: Vec<f64> = pts.iter().filter(|x| x.0 > a && x.0 < b).map(|x| x.1).collect();
        assert!(before.iter().all(|&v| v <= 5.0), "quiet before the drop: {before:?}");
        let hit = pts.iter().filter(|x| (x.0 - drop_start * 10.0).abs() < 60.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(hit >= 95.0, "then the drop hits: {hit}");
    }
    /// (1.96.0, TODO 100) the drop is clearly more than the beat before it, whatever recipe is picked, and never faster than 4 hits a second
    #[test]
    fn a_drop_is_clearly_more_than_the_groove() {
        use crate::songlab::feel;
        let (env, period, d) = super::tests::song();
        for rec in ["heard", "burn", "drops", "steady", "coaster"] {
            let mut p = base(); p.density = 1.0; p.evenness = 0.0; super::apply_recipe(&mut p, rec);
            let pts = super::generate(&env, &p).unwrap().0;
            let (a, up, b) = (feel(&pts, 1000.0, 7000.0), feel(&pts, 21_000.0, 24_500.0), feel(&pts, d * 10.0, d * 10.0 + 8000.0));
            // (1.103.1: a build-up climbs to 86 % on purpose, as people do. 1.3 before. 1.211.0: this song's build-up is one real roll of 16ths, 4.6 s long, and
            // the toy plays all of it now: more hits than the drop has beats. So this is asked without the rolls; with them it has to climb, go quiet, then hit)
            let plain = super::generate(&env, &AutoParams { plain: vec!["between".into()], ..p.clone() }).unwrap().0;
            let (up0, b0) = (feel(&plain, 21_000.0, 24_500.0), feel(&plain, d * 10.0, d * 10.0 + 8000.0));
            assert!(b0.power > 1.12 * up0.power, "{rec}, after the build-up: {up0:?} → {b0:?}");
            let top = |x: f64, y: f64| pts.iter().filter(|q| q.0 >= x && q.0 <= y).map(|q| q.1).fold(0.0, f64::max);
            assert!(top(24_000.0, 25_100.0) >= top(20_300.0, 21_300.0), "{rec}: the roll climbs {up:?}");
            // (a soft drop comes in at 70 and climbs)
            let (quiet, drop, roll) = (top(25_500.0, d * 10.0 - 200.0), top(d * 10.0 - 60.0, d * 10.0 + if p.drop_impact == "soft" { 2500.0 } else { 60.0 }), top(20_000.0, 25_100.0));
            assert!((p.breaks == "hold" || quiet <= 5.0) && drop >= 0.95 * roll, "{rec}: quiet {quiet:.0}, then the drop {drop:.0} at least as strong as the roll {roll:.0}");
            assert!(b.power >= 2.0 * a.power && b.strength > 1.3 * a.strength, "{rec}: {a:?} → {b:?}");
            assert!(b.hits <= 4.05, "{rec}: {b:?}");
            // the line is silent before every hit of the drop (what the motor gets of it: `a_motor_keeps_every_hit_apart`)
            let from = (d + 4.0 * period) * 10.0;
            let off: Vec<f64> = pts.windows(2).filter(|w| w[0].0 > from && w[1].0 < from + 8000.0 && w[0].1 <= 1.0 && w[1].1 <= 1.0).map(|w| w[1].0 - w[0].0).collect();
            assert!(!off.is_empty() && off.iter().all(|&x| x >= 110.0), "{rec}: {off:?}");
        }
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

/// (the user, 2026-12-21: "Develop a test system to see if all the sliders and things inside the sidebar of beat and hero actually
/// work") every setting of Beat's sidebar moved over its range on the made-up song: each one has to change the line somewhere. The
/// window's side (does the slider write its setting?) is `desk/real-test/knobs1500.ps1`.
#[cfg(test)]
mod knob_tests {
    use crate::autoscript::AutoParams;
    fn base() -> AutoParams { AutoParams { shape: "rhythm".into(), toy: "vibrate".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, floor: 0.0, density: 1.0, sensitivity: 1.0, cut_accent: 0.6, ..Default::default() } }
    type Set = fn(&mut AutoParams, usize);
    fn knobs() -> Vec<(&'static str, usize, Set)> {
        fn f(i: usize, lo: f64, hi: f64) -> f64 { lo + (hi - lo) * i as f64 / 4.0 }
        fn plain(p: &mut AutoParams, w: &str, i: usize) { if i % 2 == 1 { p.plain.push(w.into()); } }
        vec![
            // (sensitivity: only the old line shapes, hidden in the window for Beat; "between": the made-up song has no bass that doubles,
            //  knobs1500 checks it on a real PMV)
            ("density", 5, |p, i| p.density = f(i, 0.05, 1.0)),
            ("depth", 5, |p, i| p.depth = f(i, 0.2, 1.0)),
            ("floor", 5, |p, i| p.floor = f(i, 0.0, 0.6)),
            ("evenness", 5, |p, i| p.evenness = f(i, 0.0, 1.0)),
            ("mix_groove", 5, |p, i| p.mix_groove = f(i, 0.0, 1.5)),
            ("mix_build", 5, |p, i| p.mix_build = f(i, 0.0, 1.5)),
            ("mix_drop", 5, |p, i| p.mix_drop = f(i, 0.0, 1.5)),
            ("mix_break", 5, |p, i| { p.mix_break = f(i, 0.0, 1.5); p.breaks = "waves".into(); }),   // (without the eyes a break "as is" is silent: Break strength scales Waves, Hold and what the eyes add)
            ("spd_groove", 3, |p, i| p.spd_groove = [0.5, 1.0, 2.0][i]),
            ("spd_build", 3, |p, i| p.spd_build = [0.5, 1.0, 2.0][i]),
            ("spd_drop", 3, |p, i| p.spd_drop = [0.5, 1.0, 2.0][i]),
            ("build_ramp", 5, |p, i| p.build_ramp = f(i, 0.0, 1.0)),
            ("drop_impact", 4, |p, i| p.drop_impact = ["hit", "soft", "burst", "slam"][i].into()),
            ("breaks", 4, |p, i| p.breaks = ["auto", "silent", "waves", "hold"][i].into()),
            ("progression", 5, |p, i| p.progression = f(i, -1.0, 1.0)),
            ("accent", 5, |p, i| p.accent = f(i, -1.0, 1.0)),
            ("push_ms", 5, |p, i| p.push_ms = f(i, -40.0, 40.0)),
            ("fills", 3, |p, i| p.fills = [0.0, 4.0, 8.0][i]),
            ("variety", 5, |p, i| p.variety = f(i, 0.0, 1.0)),
            ("hit_soft", 5, |p, i| p.hit_soft = f(i, 0.0, 1.0)),
            ("hero_width", 5, |p, i| p.hero_width = f(i, 20.0, 300.0)),
            ("beat_shape", 10, |p, i| p.beat_shape = super::hits::SHAPES[i].into()),
            ("cut_accent", 5, |p, i| { p.cuts = (0..60).map(|k| 27_000.0 + k as f64 * 461.5).collect(); p.cut_accent = f(i, 0.0, 1.0) }),
            ("every", 2, |p, i| plain(p, "every", i)),
            ("wild", 2, |p, i| plain(p, "wild", i)),
            ("stronger", 2, |p, i| plain(p, "stronger", i)),
            ("cuts", 2, |p, i| { p.cuts = (0..60).map(|k| 27_000.0 + k as f64 * 461.5).collect(); plain(p, "cuts", i) }),
        ]
    }
    #[test]
    fn every_knob_changes_the_line() {
        let (env, _, _) = super::tests::song();
        let mut dead = vec![];
        for (name, n, set) in knobs() {
            let lines: Vec<Vec<(f64, f64)>> = (0..n).map(|i| { let mut p = base(); set(&mut p, i); super::generate(&env, &p).map(|x| x.0).unwrap_or_default() }).collect();
            let sum = |l: &Vec<(f64, f64)>| l.iter().map(|x| x.1).sum::<f64>();
            let differ = lines.windows(2).filter(|w| w[0] != w[1]).count();
            eprintln!("{name:12} {} of {} steps change it · {}", differ, n - 1, lines.iter().map(|l| format!("{:.0}", sum(l) / 100.0)).collect::<Vec<_>>().join(" / "));
            if differ == 0 { dead.push(name); }
        }
        let (_, info) = super::generate(&env, &base()).unwrap();
        eprintln!("parts: {:?}", info.sections.iter().map(|s| format!("{} {:.0}-{:.0}", s.0, s.1, s.2)).collect::<Vec<_>>());
        assert!(dead.is_empty(), "these do nothing at all: {dead:?}");
    }
}

#[cfg(test)]
mod stroker_songs {
    /// (TODO 296) A stroker's Beat on many real songs with their eyes: the line, the vibrator's line, and where a made-up toy behind the guard really is
    /// (every 10 ms) at three speed limits. Numbers only. STEAMY_LIST=<name\tvideo> STEAMY_EYES=<song_dump jsons> STEAMY_OUT=<dir> STEAMY_SND=<kept sounds>
    /// STEAMY_FFMPEG=<exe> [STEAMY_SET=<json of settings>] cargo test --lib a_strokers_songs -- --ignored
    #[test]
    #[ignore]
    fn a_strokers_songs() {
        let v = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("{k}"));
        let (out, snd, eyes, ff) = (std::path::PathBuf::from(v("STEAMY_OUT")), std::path::PathBuf::from(v("STEAMY_SND")), std::path::PathBuf::from(v("STEAMY_EYES")), std::path::PathBuf::from(v("STEAMY_FFMPEG")));
        std::fs::create_dir_all(&out).unwrap(); std::fs::create_dir_all(&snd).unwrap();
        let set: serde_json::Value = std::env::var("STEAMY_SET").ok().map_or(serde_json::json!({}), |t| serde_json::from_str(&t).unwrap());
        let jobs = std::sync::Mutex::new(std::fs::read_to_string(v("STEAMY_LIST")).unwrap().lines().filter_map(|l| l.split_once('\t')).map(|(a, b)| (a.trim().to_string(), b.trim().to_string())).collect::<Vec<_>>());
        std::thread::scope(|s| for _ in 0..12 { s.spawn(|| loop {
            let Some((name, video)) = jobs.lock().unwrap().pop() else { break };
            let kept = snd.join(format!("{name}.snd"));
            let env = match std::fs::read(&kept).ok().and_then(|b| crate::autoscript::decode(&b)) { Some(e) => e, None => {
                let Ok(e) = crate::decode::envelope_ffmpeg(&video, &ff, 0.0, |_| {}) else { println!("FAIL {name}"); continue };
                std::fs::write(&kept, crate::autoscript::encode(&e)).unwrap(); e } };
            let Ok(t) = std::fs::read_to_string(eyes.join(format!("{name}.json"))) else { println!("no eyes {name}"); continue };
            let j: serde_json::Value = serde_json::from_str(&t).unwrap();
            let look: Option<crate::seen::Sees> = serde_json::from_value(j["look"].clone()).ok();
            let n = j["heard"]["full"].as_array().map_or(0, |a| a.len()) as f64;
            let b: Vec<f64> = j["heard"]["beats"].as_array().map(|a| a.iter().filter_map(|x| x.as_f64()).collect()).unwrap_or_default();
            let beats: Vec<f64> = if b.last().is_some_and(|l| *l < n * 2.0) { b.iter().map(|x| x * 10.0).collect() } else { b };
            let p = crate::autoscript::AutoParams { shape: "rhythm".into(), freq_lo: 20.0, freq_hi: 200.0, depth: 1.0, auto_recipe: "auto".into(), density: 1.0, sensitivity: 1.0, phrasing: true, eyes: true, stroke2: true,
                show: look.as_ref().map(|l| l.show.clone()), cuts: look.as_ref().map_or(vec![], |l| l.cuts.clone()), look, beat_ai: !beats.is_empty(), ext_beats: beats, ..Default::default() };
            let mut q = serde_json::to_value(&p).unwrap(); for (k, x) in set.as_object().unwrap() { q[k] = x.clone(); }
            let p: crate::autoscript::AutoParams = serde_json::from_value(q).unwrap();
            let of = |toy: &str| crate::autoscript::generate_with_note(&env, &crate::autoscript::AutoParams { toy: toy.into(), ..p.clone() });
            let ((vib, _, map), (st, note, _)) = (of("vibrate"), of("stroke"));
            let deep = std::env::var("STEAMY_DEEP").is_ok();
            let mut tr = serde_json::json!({});
            for lim in [0.4, 0.8, 1.0] {
                let l = crate::engine::stroker_points_with(&st, 6.0); let sp = crate::strokes::script_speed(lim, 0.9);
                let l = if deep { crate::strokes::fit_deep(&l, sp) } else { crate::strokes::fit(&l, sp, crate::strokes::EARLY_MS) };
                let t: Vec<i64> = if l.len() < 2 { vec![] } else { crate::strokes::stroke_gate_tests::play(&l, lim).iter().step_by(10).map(|x| x.round() as i64).collect() };
                tr[format!("{lim}")] = serde_json::json!(t);
            }
            let sec: Vec<_> = map.iter().flat_map(|m| m.sections.iter().map(|s| (s.0.clone(), s.1, s.2))).collect();
            std::fs::write(out.join(format!("{name}.json")), serde_json::json!({ "vib": vib, "stroke": st, "note": note, "sections": sec, "beats": p.ext_beats, "len": env.full.len() * 10, "toy": tr }).to_string()).unwrap();
        }); });
    }
}
