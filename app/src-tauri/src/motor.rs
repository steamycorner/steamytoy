//! 1.98.0 (TODO 103) – what a vibrator's motor does with a script: the drawn line → the engine's kept hits (`hit_hold`) → the commands that
//! really go out (*Fast* sending) → a motor that needs a moment. A line can look fine and still be one long buzz (1.96.0 was).
//! `desk/check/motor.mjs` does the same sums for the check and takes its numbers from here.
//!
//! How far it can be trusted: the share of hits that stay apart puts the scripts the user felt on the real Gush 2 in their order
//! (1.96.0 "a buzz" 35 to 45 %, 1.95.2 "a mess" 55 %, "way better" 65 %, the pick of 1.97.0 100 %). How long the motor really needs is a
//! guess: with 50 to 120 ms the buzz stays under 60 % and the pick at 100 %, only the middle moves.
use crate::engine::{hit_fall, hit_hold, SendLimits};

/// how long the motor needs for about two thirds of the way (ms)
pub const LAG_MS: f64 = 80.0;
/// two hits are felt apart when it falls by this much of the weaker one in between
pub const APART: f64 = 0.5;
/// two commands to the toy are at least this far apart (vendor/buttplug_server; 75 ms, seen in steps of 10)
const WRITE_MS: f64 = 70.0;

/// every 10 ms: (the line, what the toy is told, the motor), 0 … 100
/// (1.148.0) Beat's scripts are crisp blocks played without the hold, as Hero's: that's what's judged with `hold` off
/// (1.116.2) `hold` = the engine's full hits (`hit_hold`); a steamyheroscript goes without them
pub fn run_with(p: &[(f64, f64)], hold: bool) -> Vec<(f64, f64, f64)> {
    let Some(end) = p.last().filter(|_| p.len() > 1).map(|x| x.0 + 300.0) else { return vec![] };
    let (gap, min_on) = (SendLimits::FAST.gap.as_secs_f64() * 1000.0, SendLimits::FAST.min_on.as_secs_f64() * 1000.0);
    let (mut out, mut st, mut i) = (Vec::with_capacity(end as usize / 10 + 1), (0.0, 0.0, f64::NEG_INFINITY), 0);
    let (mut last, mut sent, mut on, mut motor, mut t) = (0.0f64, -1e9, -1e9, 0.0, 0.0);
    while t <= end {
        while i + 1 < p.len() && p[i + 1].0 <= t { i += 1; }
        let v = match p.get(i + 1) { Some(b) if t >= p[i].0 => p[i].1 + (b.1 - p[i].1) * (t - p[i].0) / (b.0 - p[i].0).max(1.0), _ => 0.0 };
        let kept = if hold { hit_hold(&mut st, v / 100.0, t, hit_fall("punchy")) } else { v / 100.0 };
        let mut q = (kept * 20.0).round() * 5.0;
        if q < last && t - on < min_on { q = last; }
        if q != last && (q == 0.0 || t - sent >= gap) && t - sent >= WRITE_MS { if q > last { on = t; } last = q; sent = t; }
        motor += (last - motor) * 10.0 / LAG_MS;
        out.push((v, last, motor));
        t += 10.0;
    }
    out
}

#[derive(Clone, Copy, Debug)]
pub struct Hit { pub t: f64, pub top: f64, pub low: f64 }
/// the hits in a curve (one value every 10 ms): where each is at its top, how high, and how low it was before it
pub fn hits(c: &[f64], part: f64) -> Vec<Hit> {
    let (mut out, mut up, mut ext, mut low) = (vec![], true, (0usize, 0.0f64), 0.0);
    for (i, &v) in c.iter().enumerate() {
        if up {
            if v >= ext.1 || ext.1 < 12.0 { ext = (i, v); }
            else if ext.1 - v >= ext.1 * part { out.push(Hit { t: ext.0 as f64 * 10.0, top: ext.1, low }); up = false; ext = (i, v); }
        } else if v <= ext.1 { ext = (i, v); }
        else if v >= 12.0 && v - ext.1 >= v * part { low = ext.1; up = true; ext = (i, v); }
    }
    out
}

/// how a whole script feels: the motor every 10 ms, the hits it gives, how many of the line's hits they are (0 … 1), and how many of the
/// big ones come out of quiet (0 … 1)
pub struct Felt { pub motor: Vec<f64>, pub hits: Vec<Hit>, pub apart: f64, pub clear: f64 }
pub fn felt(p: &[(f64, f64)]) -> Felt { felt_with(p, false) }
pub fn felt_with(p: &[(f64, f64)], hold: bool) -> Felt {
    let c = run_with(p, hold);
    let (line, motor): (Vec<f64>, Vec<f64>) = c.iter().map(|x| (x.0, x.2)).unzip();
    let (asked, hits) = (hits(&line, 0.3).len(), hits(&motor, APART));
    let top = hits.iter().map(|h| h.top).fold(0.0, f64::max);
    let big: Vec<&Hit> = hits.iter().filter(|h| h.top >= 0.8 * top).collect();
    let clear = big.iter().filter(|h| h.low <= 0.25 * h.top).count() as f64 / big.len().max(1) as f64;
    Felt { motor, apart: (hits.len() as f64 / asked.max(1) as f64).min(1.0), clear, hits }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn every(ms: f64, on: f64, top: f64) -> Vec<(f64, f64)> { (0..60).flat_map(|i| { let t = 500.0 + i as f64 * ms; [(t - 10.0, 0.0), (t, top), (t + on, top), (t + on + 30.0, 0.0)] }).collect() }
    #[test]
    fn single_hits_and_one_long_buzz() {
        let (good, buzz) = (felt_with(&every(460.0, 40.0, 90.0), true), felt_with(&every(460.0, 260.0, 90.0), true));   // (with the engine's hold, as handmade scripts play)
        assert!(good.apart > 0.95 && good.clear > 0.95 && good.hits.len() == 60, "{} {} {}", good.apart, good.clear, good.hits.len());
        assert!(buzz.apart < 0.2, "{} {}", buzz.apart, buzz.hits.len());
        assert!(felt(&[]).hits.is_empty() && felt(&[(0.0, 50.0)]).motor.is_empty());
    }
    /// the same as desk/check/motor.mjs: STEAMY_LINE=<funscript;…> cargo test --lib motor_numbers -- --ignored --nocapture
    #[test]
    #[ignore]
    fn motor_numbers() {
        for f in std::env::var("STEAMY_LINE").unwrap().split(';') { let x = felt(&crate::engine::Funscript::load(f).unwrap().actions); println!("{f}: {} hits, {:.0} % apart, {:.0} % of the big ones out of quiet", x.hits.len(), x.apart * 100.0, x.clear * 100.0); }
    }
}
