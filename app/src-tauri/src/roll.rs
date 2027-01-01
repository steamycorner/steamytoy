//! **Rolls** (1.212.0, TODO 339, the user: "What if we start from scratch with that idea? Build a system that can recognize only the rolls").
//! It has ears of its own: five of them, from the low drums to the hats, one value every 2.5 ms (Beat's curves have 10 ms and end at 4 kHz: too
//! coarse for hits a tenth of a second apart). Every 20 ms it asks how well each ear's sound repeats itself, at every speed from 3 to 20 a second,
//! and takes the best way through that map: in at one speed, on at a faster one, out. What an ear hears all the time is a hat, not a roll; right
//! before a drop it listens closer. Then every hit is put on its real sound. How eager it is = `EAGER`, one number.
use rustfft::{num_complex::Complex, FftPlanner, Fft};
use std::sync::Arc;
/// one value every 2.5 ms
pub const STEP: f64 = 2.5;
/// (from Hz, to Hz, pieces, how many steps back a rise is measured, window ms)
const EARS: [(f64, f64, usize, usize, usize); 5] = [(70., 300., 4, 5, 1), (150., 900., 8, 4, 1), (600., 2500., 6, 3, 0), (2000., 7000., 8, 3, 0), (6000., 14000., 5, 3, 0)];
pub const N: usize = EARS.len();
/// the sound's rises, five ears
pub struct Hearing { hop: f64, buf: Vec<f32>, base: usize, got: usize, frames: usize, ffts: [Arc<dyn Fft<f32>>; 1], win: [Vec<f32>; 2], bins: Vec<Vec<(usize, usize)>>, lev: Vec<Vec<f32>>, tmp: Vec<Complex<f32>> }
const FFT: usize = 1024;
impl Hearing {
    pub fn new(rate: f64) -> Self {
        let mut pl = FftPlanner::new(); let f = pl.plan_fft_forward(FFT);
        let hann = |ms: f64| { let n = ((rate * ms / 1000.0) as usize).min(FFT); (0..n).map(|i| (0.5 - 0.5 * (2.0 * std::f64::consts::PI * (i as f64 + 0.5) / n as f64).cos()) as f32).collect::<Vec<_>>() };
        let bins = EARS.iter().map(|&(lo, hi, k, _, _)| (0..k).map(|i| { let at = |i: usize| lo * (hi / lo).powf(i as f64 / k as f64) * FFT as f64 / rate; let a = at(i).round() as usize; (a.min(FFT / 2 - 1), (at(i + 1).round() as usize).max(a + 1).min(FFT / 2)) }).collect()).collect();
        Hearing { hop: rate * STEP / 1000.0, buf: vec![], base: 0, got: 0, frames: 0, ffts: [f], win: [hann(10.0), hann(20.0)], bins, lev: EARS.iter().map(|_| vec![]).collect(), tmp: vec![Complex::default(); FFT] }
    }
    pub fn push(&mut self, x: f32) { self.buf.push(x); self.got += 1; if self.buf.len() >= 1 << 15 { self.work(false); } }
    fn work(&mut self, all: bool) {
        loop {
            let c = (self.frames as f64 * self.hop) as usize; if c >= self.got || (!all && c + FFT > self.got) { break; }
            let mut pw = [[0f32; FFT / 2]; 2];
            for w in 0..2 {
                let n = self.win[w].len(); let from = c as i64 - n as i64 / 2;
                for (i, t) in self.tmp.iter_mut().enumerate() { let v = if i < n { let k = from + i as i64 - self.base as i64; if k >= 0 { self.buf.get(k as usize).copied().unwrap_or(0.0) * self.win[w][i] } else { 0.0 } } else { 0.0 }; *t = Complex::new(v, 0.0); }
                self.ffts[0].process(&mut self.tmp);
                for i in 0..FFT / 2 { pw[w][i] = self.tmp[i].norm_sqr() / (n * n) as f32; }
            }
            for (q, e) in EARS.iter().enumerate() { for &(a, b) in &self.bins[q] { let s: f32 = pw[e.4][a..b].iter().sum::<f32>() / (b - a) as f32; self.lev[q].push(10.0 * (s + 1e-12).log10()); } }
            self.frames += 1;
        }
        let keep = ((self.frames as f64 * self.hop) as usize).saturating_sub(FFT); if keep > self.base { self.buf.drain(..(keep - self.base).min(self.buf.len())); self.base = keep; }
    }
    /// (rises 0..1 against the loud ones around it, per ear)
    pub fn done(mut self) -> Vec<Vec<f32>> {
        self.work(true);
        EARS.iter().enumerate().map(|(q, &(_, _, k, lag, _))| {
            let n = self.frames; let l = &mut self.lev[q]; let mut o = vec![0f32; n];
            for b in 0..k {
                let mut v: Vec<f32> = (0..n).step_by(7).map(|i| l[i * k + b]).collect(); v.sort_by(f32::total_cmp); let fl = v.get(v.len() * 98 / 100).copied().unwrap_or(0.0) - 50.0;
                for i in 0..n { l[i * k + b] = l[i * k + b].max(fl); }
                for i in lag..n { o[i] += (l[i * k + b] - l[(i - lag) * k + b]).clamp(0.0, 15.0); }
            }
            for x in &mut o { *x /= k as f32; }
            local(&o)
        }).collect()
    }
}
fn pct(v: &mut [f32], p: f64) -> f32 { if v.is_empty() { return 0.0; } let k = ((v.len() - 1) as f64 * p) as usize; *v.select_nth_unstable_by(k, f32::total_cmp).1 }
fn local(o: &[f32]) -> Vec<f32> {
    let n = o.len(); let g = pct(&mut o.to_vec(), 0.97); let w = 800;
    let tops: Vec<f32> = (0..n / 100 + 2).map(|c| { let c = c * 100; pct(&mut o[c.saturating_sub(w).min(n)..(c + w).min(n)].to_vec(), 0.97).max(0.35 * g + 0.02) }).collect();
    (0..n).map(|i| { let f = (i % 100) as f32 / 100.0; (o[i] / (tops[i / 100] * (1.0 - f) + tops[i / 100 + 1] * f)).min(1.2) }).collect()
}

/// lower = more rolls, higher = only the clear ones (0.44: a quarter of the real ones is missed, 0.38: one in ten)
const EAGER: f32 = 0.38;
/// the map: a column every 8 steps = 20 ms, 79 speeds from 50 to 340 ms between two hits
const DS: usize = 8;
const COL: f64 = STEP * DS as f64;
const G: usize = 79;
fn gap(i: usize) -> f64 { 50.0 * 6.8f64.powf(i as f64 / (G - 1) as f64) }
/// how often it is there in a second at most, as time between two hits (ms): a motor still keeps those apart on a quick link
const TOP: f64 = 99.0;
fn smooth(o: &[f32]) -> Vec<f32> {
    let g: Vec<f32> = (-7i32..=7).map(|k| (-(k * k) as f32 / (2.0 * 2.2 * 2.2)).exp()).collect(); let s: f32 = g.iter().sum(); let n = o.len() as i32;
    (0..n).map(|i| g.iter().enumerate().map(|(j, w)| { let k = i + j as i32 - 7; if k >= 0 && k < n { o[k as usize] * w } else { 0.0 } }).sum::<f32>() / s).collect()
}
/// one ear against itself `ms` later, around each column
struct Ear { o: Vec<f32>, c1: Vec<f64>, c2: Vec<f64> }
impl Ear {
    fn new(o: &[f32]) -> Self {
        let o = smooth(o); let sum = |f: &dyn Fn(f64) -> f64| { let mut a = 0.0; std::iter::once(0.0).chain(o.iter().map(|&x| { a += f(x as f64); a })).collect::<Vec<f64>>() };
        let (c1, c2) = (sum(&|x| x), sum(&|x| x * x)); Ear { o, c1, c2 }
    }
    fn alike(&self, ms: f64, wide: f64) -> Vec<f32> {
        let n = self.o.len(); let k = ms / STEP; let (a, f) = (k as usize, (k - k.floor()) as f32); let (h, m) = ((wide / STEP / 2.0) as i64, (k / 2.0) as i64);
        let (mut p, mut d1, mut d2) = (Vec::with_capacity(n + 1), Vec::with_capacity(n + 1), Vec::with_capacity(n + 1)); let (mut x, mut y, mut z) = (0.0f64, 0.0f64, 0.0f64);
        p.push(0.0); d1.push(0.0); d2.push(0.0);
        for i in 0..n { let s = if i + a + 1 < n { (self.o[i + a] * (1.0 - f) + self.o[i + a + 1] * f) as f64 } else { 0.0 }; x += self.o[i] as f64 * s; y += s; z += s * s; p.push(x); d1.push(y); d2.push(z); }
        (0..n).step_by(DS).map(|t| {
            let (i0, i1) = ((t as i64 - m - h).clamp(0, n as i64) as usize, (t as i64 - m + h).clamp(0, n as i64) as usize); let w = (i1 - i0).max(1) as f64;
            let av = |c: &[f64]| (c[i1] - c[i0]) / w; let (e1, e2) = (av(&self.c1), av(&d1));
            ((av(&p) - e1 * e2) / (((av(&self.c2) - e1 * e1) * (av(&d2) - e2 * e2)).max(1e-9) + 4e-5).sqrt()) as f32
        }).collect()
    }
    /// how well it goes at this speed: not if it goes just as well twice or three times as fast
    fn at(&self, g: f64) -> Vec<f32> {
        let w = (6.0 * g).max(420.0); let mut a = self.alike(g, w);
        let mut less = |ms: f64, by: f32| for (x, y) in a.iter_mut().zip(self.alike(ms, w)) { *x -= by * y.max(0.0); };
        if g >= 90.0 { less(g / 2.0, 0.8); less(g / 3.0, 0.3); } else { less(g / 2.0, 0.5); }
        a
    }
}
/// every speed's map for one ear, minus what it hears all the time (for much of the song, or already for the half minute before)
fn map(o: &[f32]) -> Vec<Vec<f32>> {
    let e = Ear::new(o); let mut m: Vec<Vec<f32>> = vec![vec![]; G]; let next = std::sync::atomic::AtomicUsize::new(0);
    let k = std::thread::available_parallelism().map_or(4, |n| n.get() / 2).clamp(2, 10);
    let got: Vec<Vec<(usize, Vec<f32>)>> = std::thread::scope(|s| { let hs: Vec<_> = (0..k).map(|_| s.spawn(|| { let mut v = vec![]; loop { let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= G { break v; } v.push((i, e.at(gap(i)))); } })).collect(); hs.into_iter().filter_map(|h| h.join().ok()).collect() });
    for (i, v) in got.into_iter().flatten() { m[i] = v; }
    let t = m[0].len(); if t == 0 || m.iter().any(|v| v.len() != t) { return vec![]; }
    let on: Vec<Vec<u32>> = (0..G).map(|i| { let mut c = 0; std::iter::once(0).chain((0..t).map(|x| { if (i.saturating_sub(1)..=(i + 1).min(G - 1)).any(|j| m[j][x] > 0.4) { c += 1; } c })).collect() }).collect();
    for (v, on) in m.iter_mut().zip(&on) {
        let all = 1.2 * (on[t] as f32 / t as f32 - 0.1).clamp(0.0, 0.5);
        for (x, v) in v.iter_mut().enumerate() { *v -= all + 0.4 * ((on[x.saturating_sub(300)] - on[x.saturating_sub(1500)]) as f32 / 600.0 - 0.25).clamp(0.0, 1.0); }
    }
    m
}
/// a stretch at one speed (ms)
#[derive(Clone, Copy, Debug)]
pub struct Leg { pub from: f64, pub to: f64, pub gap: f64, pub sure: f64 }
/// the best way through the map: silence, in at a speed, on at one at least half as fast again, out
fn way(e: &[Vec<f32>], lean: &[f32]) -> Vec<Leg> {
    let t = lean.len(); const UP: usize = 18; let slow: Vec<f32> = (0..G).map(|i| if gap(i) > 190.0 { 0.05 } else { 0.0 }).collect();
    let (mut v, mut z) = (vec![-1e9f32; G], 0.0f32); let (mut bk, mut bz) = (vec![[0i16; G]; t], vec![0i16; t]);
    for x in 0..t {
        let b = (0..G).fold(0, |b, i| if v[i] > v[b] { i } else { b }); let (mut a, mut f) = (v.clone(), std::array::from_fn::<i16, G, _>(|i| i as i16));
        let mut take = |i: usize, w: f32, k: i16| if w > a[i] { a[i] = w; f[i] = k; };
        for i in 0..G { if i > 0 { take(i, v[i - 1] - 0.06, i as i16 - 1); } if i + 1 < G { take(i, v[i + 1] - 0.06, i as i16 + 1); } }
        let mut j = G - 1; for i in (0..G - UP).rev() { if v[i + UP] >= v[j] { j = i + UP; } take(i, v[j] - 1.2, j as i16); }
        for i in 0..G { take(i, v[b] - 4.0, b as i16); take(i, z - 2.5, -1); }
        bz[x] = if v[b] > z { b as i16 } else { -1 }; z = z.max(v[b]);
        for i in 0..G { v[i] = a[i] + (e[i][x] + lean[x] - EAGER - slow[i]).clamp(-0.45, 0.6); }
        bk[x] = f;
    }
    let b = (0..G).fold(0, |b, i| if v[i] > v[b] { i } else { b }); let mut s = if z >= v[b] { -1 } else { b as i16 };
    let mut legs: Vec<(usize, usize, Vec<usize>)> = vec![]; let mut open = false;
    for x in (0..t).rev() {
        if s < 0 { open = false; s = bz[x]; continue; }
        let g = s as usize;
        match legs.last_mut() { Some(l) if open && (gap(g) / gap(l.2[l.2.len() - 1]) - 1.0).abs() <= 0.2 => { l.0 = x; l.2.push(g); } _ => { legs.push((x, x, vec![g])); open = true; } }
        s = bk[x][g];
    }
    legs.into_iter().rev().map(|(a, b, mut g)| { let sure = g.iter().rev().zip(a..=b).map(|(&g, x)| (e[g][x] + lean[x]) as f64).sum::<f64>() / g.len() as f64; g.sort_unstable(); Leg { from: a as f64 * COL, to: (b + 1) as f64 * COL, gap: gap(g[g.len() / 2]), sure } }).collect()
}
/// the rolls, each as its legs. `beats` and `parts` in ms, `ears` as `Hearing::done` gives them
pub fn legs(ears: &[Vec<f32>], beats: &[f64], parts: &[(&str, f64, f64)]) -> Vec<Vec<Leg>> {
    let n = ears.iter().map(|e| e.len()).min().unwrap_or(0); if ears.len() != N || n < 1200 { return vec![]; }
    // (a long video: ten minutes at a time, each with half a minute more on both sides)
    let long = (600_000.0 / STEP) as usize; let more = (30_000.0 / STEP) as usize; if n > long + more {
        let mut out = vec![]; let mut a = 0; while a < n { let b = if n - a < long + more { n } else { a + long }; let s = a.saturating_sub(more); let e = (b + more).min(n); let d = s as f64 * STEP;
            let cut: Vec<Vec<f32>> = ears.iter().map(|x| x[s..e].to_vec()).collect(); let bt: Vec<f64> = beats.iter().filter(|x| **x >= d && **x < e as f64 * STEP).map(|x| x - d).collect(); let pt: Vec<(&str, f64, f64)> = parts.iter().filter(|p| p.2 > d && p.1 < e as f64 * STEP).map(|p| (p.0, p.1 - d, p.2 - d)).collect();
            out.extend(legs(&cut, &bt, &pt).into_iter().map(|r| r.into_iter().map(|l| Leg { from: l.from + d, to: l.to + d, ..l }).collect::<Vec<_>>()).filter(|r| r[0].from >= a as f64 * STEP && r[0].from < b as f64 * STEP)); a = b; }
        return out;
    }
    // the clearest two ears at each speed
    let mut one: Vec<Vec<f32>> = vec![]; let mut two: Vec<Vec<f32>> = vec![];
    for o in ears { let m = map(&o[..n]); if m.is_empty() { return vec![]; } if one.is_empty() { two = vec![vec![-9.0; m[0].len()]; G]; one = m; } else { for g in 0..G { for x in 0..m[g].len() { let v = m[g][x]; if v > one[g][x] { two[g][x] = one[g][x]; one[g][x] = v; } else if v > two[g][x] { two[g][x] = v; } } } } }
    for (a, b) in one.iter_mut().zip(&two) { for (a, b) in a.iter_mut().zip(b) { *a = 0.65 * *a + 0.35 * *b; } }
    let mut d: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).collect(); d.sort_by(f64::total_cmp); let beat = d.get(d.len() / 2).copied().unwrap_or(500.0);
    let drops: Vec<(f64, f64)> = parts.iter().filter(|p| p.0 == "drop").map(|p| (p.1, p.2)).collect();
    // before a drop it listens closer, in the middle of one it's stricter
    let lean: Vec<f32> = (0..one[0].len()).map(|x| { let t = x as f64 * COL; if drops.iter().any(|d| t >= d.0 - 20.0 * beat && t < d.0 + 7.0 * beat) { 0.12 } else { -0.05 * drops.iter().filter(|d| t >= d.0 + 8.0 * beat && t < d.1 - 16.0 * beat).count() as f32 } }).collect();
    let mut rolls: Vec<Vec<Leg>> = vec![];
    for l in way(&one, &lean) { match rolls.last_mut() { Some(r) if l.from - r[r.len() - 1].to <= 1.5 * r[r.len() - 1].gap => r.push(l), _ => rolls.push(vec![l]) } }
    rolls.into_iter().filter_map(|mut r| {
        let end = r[r.len() - 1].to; let into = drops.iter().any(|d| d.0 - end >= -300.0 && d.0 - end <= 5.2 * beat); let quick = r.iter().any(|l| l.gap <= 190.0);
        if !quick && !(into && end - r[0].from > 1000.0) { return None; }
        let sum: f64 = r.iter().map(|l| (l.sure - EAGER as f64 + 0.1) * (l.to - l.from) / COL).sum::<f64>() + if into { 3.0 } else { 0.0 } + if r.len() > 1 { 3.0 } else { 0.0 };
        if sum < 3.0 || !into && r.iter().any(|l| l.to - l.from > 16_000.0) { return None; }
        // (slower again at its end: that's the song's own beat)
        while quick && r[r.len() - 1].gap > 190.0 { r.pop(); }
        Some(r)
    }).collect()
}
/// one roll's hits, each on its real sound (ms)
pub fn hits(ears: &[Vec<f32>], r: &[Leg]) -> Vec<f64> {
    let n = ears[0].len(); let mut out: Vec<f64> = vec![];
    for l in r {
        let p = l.gap / STEP; let (a, b) = (((l.from - 0.6 * l.gap) / STEP).max(0.0) as usize, (((l.to + 0.6 * l.gap) / STEP) as usize).min(n)); if b < a + 2 * p as usize { continue; }
        // the ears that hear it, as well as they do
        let mut c = vec![0f64; b - a];
        for o in ears { let o = &smooth(&o[a..b]); let m = o.iter().sum::<f32>() / o.len() as f32; let (k, f) = (p as usize, (p - p.floor()) as f32); let (mut xy, mut xx) = (0f32, 1e-6f32);
            for i in 0..o.len() { let x = o[i] - m; xx += x * x; if i + k + 1 < o.len() { xy += x * (o[i + k] * (1.0 - f) + o[i + k + 1] * f - m); } }
            let w = ((xy / xx) as f64).max(0.0).powi(2); for (c, x) in c.iter_mut().zip(o) { *c += w * *x as f64; } }
        let av = c.iter().sum::<f64>() / c.len() as f64; let sd = (c.iter().map(|x| (x - av).powi(2)).sum::<f64>() / c.len() as f64).sqrt().max(1e-6); for x in &mut c { *x /= sd; }
        // the row of sounds that's the most even and the clearest
        let (lo, hi) = ((0.85 * p) as usize, (1.17 * p).ceil() as usize); let mut s = c.clone(); let mut from = vec![usize::MAX; c.len()];
        for i in lo..c.len() { let mut best = 0.0; for j in i.saturating_sub(hi)..=i - lo { let q = ((i - j) as f64 / p).ln(); let v = s[j] - 120.0 * q * q; if v > best { best = v; from[i] = j; } } s[i] += best; }
        let Some(mut i) = (c.len().saturating_sub(hi)..c.len()).max_by(|&x, &y| s[x].total_cmp(&s[y])) else { continue };
        let mut h = vec![i]; while from[i] != usize::MAX { i = from[i]; h.push(i); } h.reverse();
        // it begins and ends with a sound
        let mut v: Vec<f64> = h.iter().map(|&i| c[i]).collect(); v.sort_by(f64::total_cmp); let weak = 0.4 * v[v.len() / 2];
        while h.first().is_some_and(|&i| c[i] < weak) { h.remove(0); } while h.last().is_some_and(|&i| c[i] < weak) { h.pop(); }
        let t: Vec<f64> = h.iter().map(|&i| (a + i) as f64 * STEP).collect(); let Some(&first) = t.first() else { continue };
        while out.last().is_some_and(|&x| x > first - 0.7 * l.gap) { out.pop(); } out.extend(t);
    }
    out
}
/// what a toy can follow: every sound while it can, then every second one, or the toy's own top speed. Never slower than that, and always the last one
pub fn playable(h: &[f64]) -> Vec<f64> {
    let mut out: Vec<f64> = vec![]; let mut i = 0;
    while i + 1 < h.len() {
        let g = h[i + 1] - h[i]; if g >= TOP { out.push(h[i]); i += 1; continue; }
        let mut j = i + 1; while j + 1 < h.len() && h[j + 1] - h[j] < TOP + 6.0 { j += 1; }
        // (a quick stretch, from its first to its last sound)
        let (a, b) = (h[i], h[j]); let per = (b - a) / (j - i) as f64; let each = (TOP / per).ceil(); let step = if each * per <= 140.0 { each * per } else { 1.12 * TOP };
        let mut k = ((b - a) / step).round().max(1.0); if (b - a) / k < TOP - 1.0 { k = (k - 1.0).max(1.0); } for x in 0..k as usize { out.push(a + (b - a) * x as f64 / k); } i = j;
    }
    out.extend(h.last()); out
}
/// how the ears are kept (in memory, in the sound cache, on their way through the window): one letter per value, '(' = nothing … '[' = the loudest
pub fn pack(e: &[Vec<f32>]) -> Vec<String> { e.iter().map(|v| v.iter().map(|x| (40 + (x / 1.2 * 51.0).round().clamp(0.0, 51.0) as u8) as char).collect()).collect() }
pub fn unpack(s: &[String]) -> Vec<Vec<f32>> { s.iter().map(|t| t.bytes().map(|b| b.saturating_sub(40).min(51) as f32 / 51.0 * 1.2).collect()).collect() }
/// The ears listen on a thread of their own while the video's sound is read, so nobody waits for them
pub struct Listener { send: Option<std::sync::mpsc::SyncSender<Vec<f32>>>, part: Vec<f32>, work: Option<std::thread::JoinHandle<Vec<String>>> }
impl Listener {
    pub fn new(rate: f64) -> Self {
        let (send, get) = std::sync::mpsc::sync_channel::<Vec<f32>>(64);
        let work = std::thread::spawn(move || { let mut h = Hearing::new(rate); for v in get { for x in v { h.push(x); } } pack(&h.done()) });
        Listener { send: Some(send), part: Vec::with_capacity(1 << 14), work: Some(work) }
    }
    #[inline]
    pub fn push(&mut self, x: f64) { self.part.push(x as f32); if self.part.len() == 1 << 14 { let v = std::mem::replace(&mut self.part, Vec::with_capacity(1 << 14)); if let Some(s) = &self.send { let _ = s.send(v); } } }
    pub fn done(mut self) -> Vec<String> { if let Some(s) = self.send.take() { let _ = s.send(std::mem::take(&mut self.part)); } self.work.take().and_then(|w| w.join().ok()).unwrap_or_default() }
}
/// (each hit in ms, how strong)
pub type Roll = Vec<(f64, f64)>;
/// The rolls for Beat, ready to be laid over the song's hits. A slider moves and the script is written again: the last few songs are remembered.
pub fn rolls(env: &crate::autoscript::Envelope, beats: &[f64], parts: &[(&'static str, usize, usize)]) -> Vec<Roll> {
    if env.ears.len() != N || env.bands.len() != 7 || beats.len() < 8 { return vec![]; }
    type Kept = std::sync::Mutex<Vec<(u64, Vec<Roll>)>>; static KEPT: Kept = std::sync::Mutex::new(vec![]);
    let key = { use std::hash::{Hash, Hasher}; let mut h = std::collections::hash_map::DefaultHasher::new(); env.ears.hash(&mut h); for b in beats { b.to_bits().hash(&mut h); } parts.hash(&mut h); h.finish() };
    if let Some(k) = KEPT.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|k| k.0 == key) { return k.1.clone(); }
    let ears = unpack(&env.ears); let b: Vec<f64> = beats.iter().map(|b| b * 10.0).collect(); let p: Vec<(&str, f64, f64)> = parts.iter().map(|p| (p.0, p.1 as f64 * 10.0, p.2 as f64 * 10.0)).collect();
    let mut d: Vec<f64> = b.windows(2).map(|w| w[1] - w[0]).collect(); d.sort_by(f64::total_cmp); let beat = d[d.len() / 2];
    let out: Vec<Roll> = legs(&ears, &b, &p).iter().filter_map(|r| {
        let h = playable(&hits(&ears, r)); if h.len() < 3 { return None; }
        let end = h[h.len() - 1]; let into = p.iter().any(|p| p.0 == "drop" && p.1 - end >= -300.0 && p.1 - end <= 5.2 * beat);
        // **as strong as it sounds**: a clap that comes faster and faster over steady hats is felt just like that, with a light patter in between. All of it climbs
        let loud = |t: f64| { let i = (t / 10.0) as usize; (i + 1..i + 6).map(|i| env.bands[2..].iter().map(|b| b.get(i).copied().unwrap_or(0.0) as f64).sum::<f64>()).fold(1e-9, f64::max).log10() * 10.0 };
        let v: Vec<f64> = h.iter().map(|t| loud(*t)).collect(); let mut s = v.clone(); s.sort_by(f64::total_cmp); let most = s[s.len() * 9 / 10];
        let (lo, hi) = if into { (76.0, 100.0) } else { (76.0, 94.0) }; let m = (end - h[0]).max(1.0);
        Some(h.iter().zip(&v).map(|(&t, v)| (t, (lo + (hi - lo) * (t - h[0]) / m) * (1.0 + (v - most) / 15.0).clamp(0.4, 1.0))).collect())
    }).collect();
    let mut k = KEPT.lock().unwrap_or_else(|e| e.into_inner()); if k.len() >= 6 { k.remove(0); } k.push((key, out.clone())); out
}

#[cfg(test)]
mod tests {
    use super::*;
    /// a made-up song: a kick on every beat (500 ms), a hat on every eighth, and drums where they're asked for
    fn song(secs: f64, drums: &[f64]) -> Vec<Vec<f32>> {
        let rate = 44_100.0; let mut x = vec![0f32; (secs * rate) as usize]; let mut noise = 1u32;
        let mut put = |ms: f64, len: f64, f: &mut dyn FnMut(f64) -> f64| { let a = (ms * rate / 1000.0) as usize; for i in 0..(len * rate / 1000.0) as usize { if let Some(v) = x.get_mut(a + i) { *v += (f(i as f64 / rate) * (-(i as f64) / rate * 5000.0 / len).exp()) as f32; } } };
        let mut hiss = || { noise ^= noise << 13; noise ^= noise >> 17; noise ^= noise << 5; noise as f64 / u32::MAX as f64 * 2.0 - 1.0 };
        for i in 0..(secs * 2.0) as usize { put(i as f64 * 500.0, 180.0, &mut |t| 0.7 * (2.0 * std::f64::consts::PI * 60.0 * t).sin()); }
        for i in 0..(secs * 4.0) as usize { put(i as f64 * 250.0, 30.0, &mut |_| 0.05 * hiss()); }
        for &d in drums { put(d, 70.0, &mut |t| 0.5 * hiss() + 0.4 * (2.0 * std::f64::consts::PI * 220.0 * t).sin()); }
        let mut h = Hearing::new(rate); for v in x { h.push(v); } unpack(&pack(&h.done()))
    }
    fn row(at: f64, k: usize, gap: f64) -> Vec<f64> { (0..k).map(|i| at + i as f64 * gap).collect() }
    #[test]
    fn a_roll_gets_faster_into_the_drop() {
        let beats = row(0.0, 120, 500.0); let parts = [("build-up", 0.0, 30_000.0), ("drop", 30_000.0, 60_000.0)];
        let mut d = row(22_000.0, 8, 500.0); d.extend(row(26_000.0, 8, 250.0)); d.extend(row(28_000.0, 15, 125.0));
        let e = song(60.0, &d); let r = legs(&e, &beats, &parts); assert!(r.iter().any(|r| r[r.len() - 1].to > 29_500.0), "{r:?}");
        let h: Vec<f64> = r.iter().flat_map(|r| hits(&e, r)).collect(); let quick = &d[17..];
        let felt = quick.iter().filter(|t| h.iter().any(|x| (x - **t).abs() <= 25.0)).count(); assert!(felt * 10 >= quick.len() * 8, "{felt} of {}: {h:?}", quick.len());
        assert!(!h.iter().any(|x| *x > 31_000.0 || *x < 20_000.0), "nothing where none is: {h:?}");
    }
    #[test]
    fn a_song_without_one() { let e = song(60.0, &[]); assert!(legs(&e, &row(0.0, 120, 500.0), &[("drop", 30_000.0, 60_000.0)]).is_empty()); }
    /// every sound as long as a toy can follow, else as fast as it can: never half as fast as the music when there's room for more
    #[test]
    fn as_fast_as_a_toy_can() {
        assert_eq!(playable(&row(0.0, 20, 115.0)), row(0.0, 20, 115.0));
        for g in [54.0, 62.0, 66.0, 75.0, 85.0, 95.0] { let h = row(0.0, 25, g); let p = playable(&h); assert!(p.windows(2).all(|w| (98.0..=141.0).contains(&(w[1] - w[0]))) && p[0] == 0.0 && p[p.len() - 1] == h[24], "{g}: {p:?}"); }
        let mut h = row(0.0, 5, 250.0); h.extend(row(1250.0, 9, 125.0)); h.extend(row(2375.0, 17, 62.5)); let p = playable(&h); assert!(p.windows(2).all(|w| w[1] - w[0] >= 98.0) && p[..5] == h[..5] && p.last() == h.last(), "{p:?}");
    }
}
