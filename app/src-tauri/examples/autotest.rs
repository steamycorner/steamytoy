//! Diagnostic: raw mono f32 audio at 8 kHz (from ffmpeg) → same envelope as the window → auto-script stats.
use steamytoy_lib::autoscript::{generate, AutoParams, Envelope};
fn main() {
    let path = std::env::args().nth(1).expect("raw f32le file");
    let bytes = std::fs::read(path).unwrap();
    let s: Vec<f32> = bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
    let rate = 8000.0f64;
    let a = 1.0 - (-2.0 * std::f64::consts::PI * 150.0 / rate).exp();
    // same band filters as the window (RBJ band-pass, 0 dB peak)
    let mut fl: Vec<[f64; 9]> = steamytoy_lib::autoscript::BANDS.iter().map(|&(lo, hi)| {
        let f0 = (lo * hi as f64).sqrt(); let q = f0 / (hi - lo); let w0 = 2.0 * std::f64::consts::PI * f0.min(rate * 0.45) / rate;
        let al = w0.sin() / (2.0 * q); let a0 = 1.0 + al;
        [al / a0, -al / a0, -2.0 * w0.cos() / a0, (1.0 - al) / a0, 0.0, 0.0, 0.0, 0.0, 0.0]
    }).collect();
    let (mut lp, mut af, mut al, mut k) = (0f64, 0f64, 0f64, 0usize);
    let (mut full, mut low) = (vec![], vec![]);
    let mut bands: Vec<Vec<f32>> = vec![vec![]; fl.len()];
    let mut st2: Vec<[f64; 4]> = vec![[0.0; 4]; fl.len()];
    for &x in &s {
        let x = x as f64;
        lp += a * (x - lp); af += x * x; al += lp * lp; k += 1;
        for (j, f) in fl.iter_mut().enumerate() {
            // two stages per band (4th order), like the window
            let y1 = f[0] * x + f[1] * f[5] - f[2] * f[6] - f[3] * f[7];
            f[5] = f[4]; f[4] = x; f[7] = f[6]; f[6] = y1;
            let s2 = &mut st2[j];
            let y = f[0] * y1 + f[1] * s2[1] - f[2] * s2[2] - f[3] * s2[3];
            s2[1] = s2[0]; s2[0] = y1; s2[3] = s2[2]; s2[2] = y;
            f[8] += y * y;
        }
        if k >= 80 {
            full.push((af / k as f64) as f32); low.push((al / k as f64) as f32);
            for (j, f) in fl.iter_mut().enumerate() { bands[j].push((f[8] / k as f64) as f32); f[8] = 0.0; }
            af = 0.0; al = 0.0; k = 0;
        }
    }
    let secs = full.len() as f64 / 100.0;
    let env = Envelope { full, low, bands, ..Default::default() };
    println!("audio {secs:.0} s");
    let r = |lo: f64, hi: f64| AutoParams { freq_lo: lo, freq_hi: hi, ..Default::default() };
    for (label, p) in [("bass", r(30.0, 150.0)), ("voice", r(300.0, 3000.0)), ("all", r(20.0, 4000.0))] {
        let a = generate(&env, &p);
        // how much the line moves, and how long typical rises / falls take
        let (mut rises, mut falls) = (vec![], vec![]);
        for w in a.windows(2) { let d = w[1].0 - w[0].0; if w[1].1 > w[0].1 + 10.0 { rises.push(d) } else if w[1].1 < w[0].1 - 10.0 { falls.push(d) } }
        rises.sort_by(|a, b| a.total_cmp(b)); falls.sort_by(|a, b| a.total_cmp(b));
        let med = |v: &Vec<f64>| v.get(v.len() / 2).cloned().unwrap_or(0.0);
        let quiet = a.windows(2).filter(|w| w[0].1 < 8.0 && w[1].1 < 8.0).map(|w| w[1].0 - w[0].0).sum::<f64>() / 1000.0;
        println!("sound/{label:6} {:5} points ({:.1}/s) · median rise {:.0} ms · median fall {:.0} ms · quiet {:.0}% of the time",
                 a.len(), a.len() as f64 / secs, med(&rises), med(&falls), quiet * 100.0 / secs);
    }
}
