//! Reading a video's sound (0.28.6). The window used to load the WHOLE video file and decode it there – a 1 GB video
//! was 1 GB passed in one piece from here to the window, and the app ran out of memory and closed. Now the sound is
//! read here, piece by piece (Symphonia, pure Rust): only the audio track is decoded, a few KB at a time, and boiled
//! down to the same curves the window made (one value per 10 ms: whole level, low end, 7 bands). The window still
//! reads files Symphonia can't (e.g. Opus in WebM).

use crate::autoscript::Envelope;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::{MediaSourceStream, MediaSourceStreamOptions};
use symphonia::core::meta::MetadataOptions;

/// the bands (Hz) – the same as BANDS in the window and in autoscript.rs
const BANDS: [(f64, f64); 7] = [(20., 60.), (60., 120.), (120., 250.), (250., 500.), (500., 1000.), (1000., 2000.), (2000., 4000.)];

#[derive(Clone, Copy)]
struct Biquad { b0: f64, b1: f64, b2: f64, a1: f64, a2: f64, x1: f64, x2: f64, y1: f64, y2: f64 }
impl Biquad {
    fn new(b0: f64, b1: f64, b2: f64, a0: f64, a1: f64, a2: f64) -> Self {
        Biquad { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, x1: 0., x2: 0., y1: 0., y2: 0. }
    }
    /// band-pass, 0 dB peak (RBJ) – as the window did it
    fn band(lo: f64, hi: f64, rate: f64) -> Self {
        let f0 = (lo * hi).sqrt(); let q = f0 / (hi - lo);
        let w0 = 2.0 * std::f64::consts::PI * f0.min(3600.0) / rate;
        let al = w0.sin() / (2.0 * q);
        Biquad::new(al, 0.0, -al, 1.0 + al, -2.0 * w0.cos(), 1.0 - al)
    }
    /// low-pass (RBJ, Butterworth Q) – stands in for the window's resampling to 8 kHz
    fn low(f: f64, rate: f64) -> Self {
        let w0 = 2.0 * std::f64::consts::PI * f / rate; let al = w0.sin() / (2.0 * std::f64::consts::FRAC_1_SQRT_2); let c = w0.cos();
        Biquad::new((1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0, 1.0 + al, -2.0 * c, 1.0 - al)
    }
    #[inline]
    fn run(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.b1 * self.x1 + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2;
        self.x2 = self.x1; self.x1 = x; self.y2 = self.y1; self.y1 = y; y
    }
}

/// the curves, filled sample by sample
/// `step` (bug hunt F7): 0 for a rate that has a whole number of samples in 10 ms (44.1, 48, 32, 24, 16, 8 kHz: counted with `per`,
/// exactly as before); else the samples in 10 ms as a fraction (22.05 kHz: 220.5), with `n` = samples so far
struct Curves { step: f64, n: u64, per: usize, aa: [Biquad; 2], lp_a: f64, lp: f64, bands: Vec<[Biquad; 2]>, acc: Vec<f64>, af: f64, al: f64, k: usize, env: Envelope, ears: Option<crate::roll::Listener> }
impl Curves {
    fn new(rate: u32) -> Self {
        let r = rate as f64;
        let aa = if r > 9000.0 { [Biquad::low(3800.0, r), Biquad::low(3800.0, r)] } else { [Biquad::new(1., 0., 0., 1., 0., 0.); 2] };
        Curves {
            step: if rate % 100 == 0 { 0.0 } else { r / 100.0 }, n: 0,
            per: ((r / 100.0).round() as usize).max(1), aa, lp_a: 1.0 - (-2.0 * std::f64::consts::PI * 150.0 / r).exp(), lp: 0.0,
            bands: BANDS.iter().map(|&(lo, hi)| [Biquad::band(lo, hi, r), Biquad::band(lo, hi, r)]).collect(),
            acc: vec![0.0; BANDS.len()], af: 0.0, al: 0.0, k: 0,
            env: Envelope { full: vec![], low: vec![], bands: vec![vec![]; BANDS.len()], ..Default::default() }, ears: (rate >= 16_000).then(|| crate::roll::Listener::new(r)),
        }
    }
    #[inline]
    fn push(&mut self, x: f64) {
        if let Some(e) = &mut self.ears { e.push(x); }
        let x0 = self.aa[0].run(x); let x = self.aa[1].run(x0);
        self.lp += self.lp_a * (x - self.lp);
        self.af += x * x; self.al += self.lp * self.lp;
        for (f, a) in self.bands.iter_mut().zip(self.acc.iter_mut()) { let y0 = f[0].run(x); let y = f[1].run(y0); *a += y * y; }
        self.k += 1;
        // (bug hunt F7) one value is 10 ms. At 22.05 kHz that is 220.5 samples: counted as 221 every value was 0.023 ms long and
        // a Beat script ran away from its video, 140 ms a minute. Such a rate now takes 220 and 221 in turns; every other rate
        // goes the old way (`step` is 0)
        let full = if self.step > 0.0 { self.n += 1; self.n as f64 >= (self.env.full.len() + 1) as f64 * self.step } else { self.k >= self.per };
        if full {
            let k = self.k as f64;
            self.env.full.push((self.af / k) as f32); self.env.low.push((self.al / k) as f32);
            for (b, a) in self.env.bands.iter_mut().zip(self.acc.iter_mut()) { b.push((*a / k) as f32); *a = 0.0; }
            self.af = 0.0; self.al = 0.0; self.k = 0;
        }
    }
    fn done(mut self) -> Envelope { if let Some(e) = self.ears.take() { self.env.ears = e.done(); } self.env }
}

/// The video's sound → its curves. `progress` gets 0 … 1. Err("unsupported: …") = this file needs the window's way;
/// Err("no-audio") = there's no sound to read.
pub fn envelope(path: &str, progress: impl FnMut(f64)) -> Result<Envelope, String> { envelope_until(path, progress, &|| false) }
/// (1.170.0) the same, and `gone` stops it at once (Cancel while a script is made)
pub fn envelope_until(path: &str, mut progress: impl FnMut(f64), gone: &dyn Fn() -> bool) -> Result<Envelope, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("Couldn't read the video file: {e}"))?;
    let mss = MediaSourceStream::new(Box::new(file), MediaSourceStreamOptions::default());
    let mut hint = Hint::new();
    if let Some(ext) = std::path::Path::new(path).extension().and_then(|e| e.to_str()) { hint.with_extension(ext); }
    let mut fmt = symphonia::default::get_probe()
        .probe(&hint, mss, FormatOptions::default(), MetadataOptions::default())
        .map_err(|e| format!("unsupported: {e}"))?;
    let track = fmt.default_track(TrackType::Audio).ok_or_else(|| "no-audio".to_string())?.clone();
    let params = track.codec_params.as_ref().and_then(|c| c.audio()).ok_or_else(|| "no-audio".to_string())?.clone();
    let mut dec = symphonia::default::get_codecs().make_audio_decoder(&params, &AudioDecoderOptions::default())
        .map_err(|e| format!("unsupported: {e}"))?;
    let total = track.num_frames.unwrap_or(0) as f64;
    let mut curves: Option<Curves> = None;
    let (mut done, mut shown, mut bad) = (0f64, -1i32, 0usize);
    let mut tmp: Vec<f32> = vec![];
    // (bug hunt B9) a packet's time in seconds. A sound that starts late in the video, or a damaged piece, counts as silence of its length:
    // before, everything after it came too early. Under 0.05 s it stays as it always was
    let secs = |n: f64| track.time_base.map_or(0.0, |b| n * b.numer.get() as f64 / b.denom.get() as f64);
    let mut lost = 0f64;
    loop {
        if gone() { return Err("stopped".into()); }
        let pkt = match fmt.next_packet() {
            Ok(Some(p)) => p,
            Ok(None) => break,
            Err(Error::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(Error::ResetRequired) => break,
            Err(e) => { if curves.is_some() { break; } return Err(format!("unsupported: {e}")); }
        };
        if pkt.track_id != track.id { continue; }
        let buf = match dec.decode(&pkt) {
            Ok(b) => b,
            Err(Error::DecodeError(_)) => { bad += 1; if curves.is_some() { lost += secs(pkt.dur.get() as f64); } if bad > 200 && curves.is_none() { return Err("unsupported: can't decode".into()); } continue; }
            Err(e) => { if curves.is_some() { break; } return Err(format!("unsupported: {e}")); }
        };
        let ch = buf.spec().channels().count().max(1);
        let rate = buf.spec().rate();
        let c = curves.get_or_insert_with(|| { lost = secs(pkt.pts.get() as f64); if lost < 0.05 { lost = 0.0; } Curves::new(rate) });
        if lost > 0.0 { for _ in 0..(lost.min(6.0 * 3600.0) * rate as f64).round() as u64 { c.push(0.0); } lost = 0.0; }
        buf.copy_to_vec_interleaved::<f32>(&mut tmp);
        for fr in tmp.chunks_exact(ch) { c.push(fr.iter().map(|&s| s as f64).sum::<f64>() / ch as f64); }
        done += buf.frames() as f64;
        if total > 0.0 { let p = (done / total * 100.0) as i32; if p != shown { shown = p; progress((done / total).min(1.0)); } }
    }
    let c = curves.ok_or_else(|| "no-audio".to_string())?;
    progress(1.0);
    Ok(c.done())
}

/// 1.66.3 – the same curves through FFmpeg, piece by piece, for files Symphonia turns down (CLIP 194: an HEVC video whose
/// hvcC atom is over 1 KB – "malformed stream", although its sound is plain AAC). Before, those went the window's way, and a
/// 1.4 GB file closed steamytoy. `seconds` (the video's length, 0 = unknown) only drives `progress`.
pub fn envelope_ffmpeg(path: &str, ff: &std::path::Path, seconds: f64, progress: impl FnMut(f64)) -> Result<Envelope, String> { envelope_ffmpeg_until(path, ff, seconds, progress, &|| false) }
pub fn envelope_ffmpeg_until(path: &str, ff: &std::path::Path, seconds: f64, mut progress: impl FnMut(f64), gone: &dyn Fn() -> bool) -> Result<Envelope, String> {
    use std::io::Read;
    const RATE: u32 = 44_100;
    let mut cmd = std::process::Command::new(ff);
    // the MEAN of left and right, as Symphonia's way does it (ffmpeg's own -ac 1 is louder)
    cmd.args(["-v", "error", "-nostdin", "-i", path, "-vn", "-af", "aformat=channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1,aresample=async=1:first_pts=0",
              "-ar", &RATE.to_string(), "-f", "f32le", "-"])
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("unsupported: ffmpeg didn't start: {e}"))?;
    let mut out = child.stdout.take().ok_or("unsupported: no sound from ffmpeg")?;
    let mut c = Curves::new(RATE);
    let (mut buf, mut keep, mut n, mut shown) = (vec![0u8; 1 << 16], Vec::<u8>::with_capacity(4), 0u64, -1i32);
    loop {
        if gone() { let _ = child.kill(); let _ = child.wait(); return Err("stopped".into()); }
        let got = match out.read(&mut buf) { Ok(0) => break, Ok(g) => g, Err(e) => { let _ = child.kill(); return Err(e.to_string()); } };
        keep.extend_from_slice(&buf[..got]);
        let whole = keep.len() / 4 * 4;
        for b in keep[..whole].chunks_exact(4) { c.push(f32::from_le_bytes([b[0], b[1], b[2], b[3]]) as f64); }
        n += (whole / 4) as u64;
        keep.drain(..whole);
        if seconds > 0.0 { let p = (n as f64 / RATE as f64 / seconds * 100.0) as i32; if p != shown { shown = p; progress((p as f64 / 100.0).min(1.0)); } }
    }
    let _ = child.wait();
    if n < RATE as u64 / 10 { return Err("no-audio".into()); }
    progress(1.0);
    Ok(c.done())
}

#[cfg(test)]
mod tests {
    /// dev check: STEAMY_SOUND=<video> cargo test --lib read_a_real_video -- --ignored --nocapture
    #[test]
    #[ignore]
    fn read_a_real_video() {
        let Ok(p) = std::env::var("STEAMY_SOUND") else { return };
        let t = std::time::Instant::now();
        let env = super::envelope(&p, |_| {}).expect("reads");
        println!("{} values ({:.1} s of sound) in {:.1} s", env.full.len(), env.full.len() as f64 / 100.0, t.elapsed().as_secs_f64());
    }
    /// dev check (1.66.3): STEAMY_SOUND=<video> [STEAMY_FFMPEG=<ffmpeg.exe>] cargo test --lib ffmpeg_way -- --ignored --nocapture –
    /// the FFmpeg way, and next to Symphonia's when that one can read the file (the curves should match)
    #[test]
    #[ignore]
    fn ffmpeg_way() {
        let Ok(p) = std::env::var("STEAMY_SOUND") else { return };
        let ff = std::env::var("STEAMY_FFMPEG").map(std::path::PathBuf::from).ok().or_else(|| crate::ffmpeg::find(&crate::store::data_dir())).expect("ffmpeg");
        let t = std::time::Instant::now();
        let a = super::envelope_ffmpeg(&p, &ff, 0.0, |_| {}).expect("ffmpeg reads");
        println!("FFMPEG {} values ({:.1} s of sound) in {:.1} s", a.full.len(), a.full.len() as f64 / 100.0, t.elapsed().as_secs_f64());
        match super::envelope(&p, |_| {}) {
            Ok(b) => {
                let n = a.full.len().min(b.full.len()).min(30_000);
                let (sa, sb): (f64, f64) = (a.full[100..n].iter().map(|&x| x as f64).sum(), b.full[100..n].iter().map(|&x| x as f64).sum());
                // (the best of ±5 values: AAC's start delay may shift one way by a few ms)
                let (ma, mb) = (sa / (n - 100) as f64, sb / (n - 100) as f64);
                let (lag, corr) = (-5i64..=5).map(|l| {
                    let (mut xy, mut xx, mut yy) = (0., 0., 0.);
                    for i in 100..n - 10 { let (x, y) = (a.full[i] as f64 - ma, b.full[(i as i64 + l) as usize] as f64 - mb); xy += x * y; xx += x * x; yy += y * y; }
                    (l, xy / (xx * yy).sqrt())
                }).max_by(|x, y| x.1.total_cmp(&y.1)).unwrap();
                println!("SYMPHONIA {} values · level ratio {:.3} · shape match {:.3} at {} ms", b.full.len(), sa / sb, corr, lag * 10);
                // (a made-up song of 14 ms clicks: the two ways match at 0.82, 20 ms apart – FFmpeg takes AAC's start delay out, Symphonia
                // doesn't; inside Fix's ±20 ms "on time")
                assert!((sa / sb - 1.0).abs() < 0.1 && corr > 0.75 && lag.abs() <= 3, "the two ways should give the same curves");
            }
            Err(e) => println!("SYMPHONIA can't: {e}"),
        }
    }
    #[test]
    fn a_tone_lands_in_its_band() {
        // 1 s of 440 Hz at 48 kHz → the 250–500 Hz band holds most of it, 100 values a second
        let mut c = super::Curves::new(48000);
        for i in 0..48000 { c.push((2.0 * std::f64::consts::PI * 440.0 * i as f64 / 48000.0).sin() * 0.5); }
        assert_eq!(c.env.full.len(), 100);
        let mean = |b: &Vec<f32>| b[20..].iter().map(|&x| x as f64).sum::<f64>() / (b.len() - 20) as f64;
        let m: Vec<f64> = c.env.bands.iter().map(mean).collect();
        let best = m.iter().cloned().enumerate().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap().0;
        assert_eq!(best, 3, "440 Hz is in 250–500 Hz: {m:?}");
        assert!((mean(&c.env.full) - 0.125).abs() < 0.02, "a sine at 0.5 has 0.125 power: {}", mean(&c.env.full));
    }
    /// bug hunt F7: a minute of sound is 6000 values at every sample rate (22.05 kHz gave 5986: 140 ms short)
    #[test]
    fn ten_ms_is_ten_ms_at_every_rate() {
        for rate in [8000u32, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 96000] {
            let mut c = super::Curves::new(rate);
            for _ in 0..rate as usize * 60 { c.push(0.1); }
            assert_eq!(c.env.full.len(), 6000, "{rate} Hz");
            // the usual rates go the old way, untouched
            assert_eq!(c.step > 0.0, rate % 100 != 0, "{rate} Hz");
        }
    }
}
