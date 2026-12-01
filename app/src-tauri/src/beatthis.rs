//! steamygen Pro (the optional local AI): Beat This! (JKU Linz, ISMIR 2024, MIT) – a neural beat and downbeat tracker. It
//! gives steamygen's music parts their beat grid (switch "Beats from the AI"); steamybeat's own analysis keeps the
//! song's parts, drops and kicks. Local, on the graphics card (DirectML), nothing uploaded.
//! The ONNX export takes a log-mel spectrogram; the contract (from its config.json) is exact: 22050 Hz mono (the
//! MEAN of the channels – ffmpeg's -ac 1 is √2 louder and moves beats), STFT n_fft 1024 / hop 441 / periodic Hann /
//! centred with reflect padding, magnitude ÷ √1024, onto the 513×128 mel filterbank, then log1p(1000·x). 50 frames a
//! second, windows of 1500 frames (30 s) with 6 frames of border, the first window's frames win where they overlap.

use ort::session::Session;
use ort::value::Tensor;
use parking_lot::Mutex;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;

const SR: usize = 22050;
const NFFT: usize = 1024;
const HOP: usize = 441;
const MELS: usize = 128;
const CHUNK: usize = 1500;
const BORDER: usize = 6;

fn dir() -> PathBuf { crate::watch::model_path("beat-this") }
pub fn available() -> bool { dir().join("beat_this.onnx").is_file() && dir().join("mel-filterbank.bin").is_file() }

static SESSION: OnceLock<Result<Mutex<Session>, String>> = OnceLock::new();
fn session() -> Result<&'static Mutex<Session>, String> {
    SESSION.get_or_init(|| {
        let env = crate::pro::env()?;
        let mk = |gpu: bool| -> Result<Session, String> {
            let b = Session::builder(env).map_err(|e| e.to_string())?;
            let mut b = if gpu {
                let b = b.with_parallel_execution(false).map_err(|e| e.to_string())?;
                let b = b.with_memory_pattern(false).map_err(|e| e.to_string())?;
                b.with_execution_providers([ort::ep::DirectML::default().build()]).map_err(|e| e.to_string())?
            } else { b.with_intra_threads(4).map_err(|e| e.to_string())? };
            b.commit_from_file(dir().join("beat_this.onnx")).map_err(|e| e.to_string())
        };
        mk(true).or_else(|e| { log::warn!("[beat-this] graphics card not used ({e}) – on the CPU"); mk(false) }).map(Mutex::new)
    }).as_ref().map_err(|e| e.clone())
}

/// the sound as 22050 Hz mono (the mean of left and right), from ffmpeg
fn pcm(video: &str, ff: &Path) -> Result<Vec<f32>, String> {
    let mut cmd = Command::new(ff);
    cmd.args(["-v", "error", "-nostdin", "-i", video, "-vn", "-af", "aformat=channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1",
              "-ar", &SR.to_string(), "-f", "f32le", "-"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg didn't start: {e}"))?;
    let mut raw = vec![];
    child.stdout.take().ok_or("no sound from ffmpeg")?.read_to_end(&mut raw).map_err(|e| e.to_string())?;
    let _ = child.wait();
    Ok(raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

/// log-mel spectrogram [frames][128] exactly as Beat This! was trained on
fn spectrogram(x: &[f32]) -> Result<Vec<[f32; MELS]>, String> {
    let fb_raw = std::fs::read(dir().join("mel-filterbank.bin")).map_err(|e| e.to_string())?;
    if fb_raw.len() != 513 * MELS * 4 { return Err("mel-filterbank.bin has an odd size".into()); }
    let fb: Vec<f32> = fb_raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
    // centred: reflect-pad n_fft/2 on both sides
    let pad = NFFT / 2;
    let n = x.len();
    if n < 2 { return Ok(vec![]); }
    let at = |i: isize| -> f32 {
        let mut j = i;
        while j < 0 || j >= n as isize { if j < 0 { j = -j; } if j >= n as isize { j = 2 * (n as isize - 1) - j; } }
        x[j as usize]
    };
    let frames = 1 + n / HOP;
    let win: Vec<f32> = (0..NFFT).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / NFFT as f32).cos()).collect();   // periodic Hann
    let mut planner = rustfft::FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(NFFT);
    let mut buf = vec![rustfft::num_complex::Complex32::new(0.0, 0.0); NFFT];
    let norm = 1.0 / (NFFT as f32).sqrt();
    let mut out = Vec::with_capacity(frames);
    let mut mag = vec![0f32; 513];
    for f in 0..frames {
        let start = (f * HOP) as isize - pad as isize;
        for i in 0..NFFT { buf[i] = rustfft::num_complex::Complex32::new(at(start + i as isize) * win[i], 0.0); }
        fft.process(&mut buf);
        for k in 0..513 { mag[k] = buf[k].norm() * norm; }
        let mut row = [0f32; MELS];
        for k in 0..513 { let m = mag[k]; if m == 0.0 { continue; } let w = &fb[k * MELS..(k + 1) * MELS]; for j in 0..MELS { row[j] += m * w[j]; } }
        for v in row.iter_mut() { *v = (1000.0 * *v).ln_1p(); }
        out.push(row);
    }
    Ok(out)
}

/// beat and downbeat logits per frame (50 a second): windows of 1500 frames, 6 frames border, the first one wins
fn logits(spec: &[[f32; MELS]]) -> Result<(Vec<f32>, Vec<f32>), String> {
    let n = spec.len();
    let (mut beat, mut down) = (vec![f32::NAN; n], vec![f32::NAN; n]);
    let step = CHUNK - 2 * BORDER;
    let mut starts: Vec<isize> = (0..).map(|k| -(BORDER as isize) + (k * step) as isize).take_while(|&s| s < n as isize - BORDER as isize).collect();
    if starts.is_empty() { starts.push(-(BORDER as isize)); }
    if n > step { if let Some(l) = starts.last_mut() { *l = n as isize - (CHUNK - BORDER) as isize; } }
    let mut s = session()?.lock();
    for &st in &starts {
        let mut data = vec![0f32; CHUNK * MELS];
        for i in 0..CHUNK {
            let f = st + i as isize;
            if f >= 0 && (f as usize) < n { data[i * MELS..(i + 1) * MELS].copy_from_slice(&spec[f as usize]); }
        }
        let input = Tensor::from_array(([1usize, CHUNK, MELS], data.into_boxed_slice())).map_err(|e| e.to_string())?;
        let out = s.run(ort::inputs!["spect" => input]).map_err(|e| e.to_string())?;
        let (_, b) = out["beat"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        let (_, d) = out["downbeat"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        for i in BORDER..CHUNK - BORDER {
            let f = st + i as isize;
            if f < 0 || f as usize >= n { continue; }
            let f = f as usize;
            if beat[f].is_nan() { beat[f] = b[i]; down[f] = d[i]; }
        }
    }
    for v in beat.iter_mut().chain(down.iter_mut()) { if v.is_nan() { *v = -10.0; } }
    Ok((beat, down))
}

/// the minimal postprocessing: a beat where the logit is above 0 and the highest within ±3 frames (one per run)
fn peaks(l: &[f32]) -> Vec<f64> {
    let n = l.len();
    let mut out: Vec<usize> = vec![];
    for i in 0..n {
        if l[i] <= 0.0 { continue; }
        let (a, b) = (i.saturating_sub(3), (i + 4).min(n));
        if l[a..b].iter().any(|&x| x > l[i]) { continue; }
        if out.last().is_some_and(|&p| i - p <= 1) { continue; }
        out.push(i);
    }
    out.into_iter().map(|f| f as f64 * 1000.0 / 50.0).collect()
}

/// a video's beats and downbeats (ms). Kept per video (the sound doesn't change).
pub fn beats(video: &str, ff: &Path) -> Result<(Vec<f64>, Vec<f64>), String> {
    let x = pcm(video, ff)?;
    if x.len() < SR { return Err("too little sound for a beat".into()); }
    let spec = spectrogram(&x)?;
    let _gpu = crate::watch::gpu_lock();
    let (b, d) = logits(&spec)?;
    let beats = peaks(&b);
    // a downbeat is a beat (snapped to the nearest one)
    let downs: Vec<f64> = peaks(&d).into_iter().filter_map(|t| beats.iter().copied().min_by(|x, y| (x - t).abs().total_cmp(&(y - t).abs())).filter(|bt| (bt - t).abs() <= 70.0)).collect();
    Ok((beats, downs))
}

pub fn beats_kept(data: &Path, key: &str, video: &str, ff: &Path) -> Result<(Vec<f64>, Vec<f64>), String> {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let d = data.join("beats");
    let kept = d.join(format!("{:016x}-v1.json", hs.finish()));
    if let Ok(s) = std::fs::read_to_string(&kept) { if let Ok(v) = serde_json::from_str::<(Vec<f64>, Vec<f64>)>(&s) { return Ok(v); } }
    let r = beats(video, ff)?;
    let _ = std::fs::create_dir_all(&d);
    let _ = std::fs::write(&kept, serde_json::to_string(&r).unwrap_or_default());
    Ok(r)
}

#[cfg(test)]
mod tests {
    /// dev check: STEAMY_SOUND=<video> cargo test --lib beatthis_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn beatthis_real() {
        let Ok(v) = std::env::var("STEAMY_SOUND") else { return };
        let ff = crate::goblin::find(&crate::store::data_dir()).1.expect("ffmpeg");
        let t = std::time::Instant::now();
        let (b, d) = super::beats(&v, &ff).expect("beats");
        let bpm = if b.len() > 2 { let mut iv: Vec<f64> = b.windows(2).map(|w| w[1] - w[0]).collect(); iv.sort_by(|x, y| x.total_cmp(y)); 60000.0 / iv[iv.len() / 2] } else { 0.0 };
        println!("BEATTHIS {} beats, {} downbeats, ~{bpm:.1} BPM, in {:.1} s", b.len(), d.len(), t.elapsed().as_secs_f64());
        println!("BEATS {:?}", b.iter().take(40).map(|x| *x as i64).collect::<Vec<_>>());
        println!("DOWNS {:?}", d.iter().take(12).map(|x| *x as i64).collect::<Vec<_>>());
        if let Ok(o) = std::env::var("STEAMY_BEATS_OUT") { std::fs::write(o, serde_json::json!({ "ext_beats": b, "beat_ai": true, "shape": "rhythm" }).to_string()).unwrap(); }
        // steamybeat's own grid on the same video, beat for beat
        let env = crate::decode::envelope(&v, |_| {}).unwrap();
        let p = crate::autoscript::AutoParams { shape: "rhythm".into(), freq_lo: 20.0, freq_hi: 200.0, toy: "vibrate".into(), ..Default::default() };
        match crate::rhythm::beat_grid(&env, &p) {
            Some((own, _)) => {
                let near = |t: f64, g: &[f64]| g.iter().map(|x| x - t).min_by(|a, b| a.abs().total_cmp(&b.abs())).unwrap_or(f64::MAX);
                let mut offs: Vec<f64> = b.iter().map(|&t| near(t, &own)).filter(|d| d.abs() < 200.0).collect();
                offs.sort_by(|x, y| x.total_cmp(y));
                let within = |ms: f64| b.iter().filter(|&&t| near(t, &own).abs() <= ms).count();
                println!("OWN {} beats · Beat This beats with an own beat within 30 ms: {} / 70 ms: {} of {} · median offset own−AI {:+.0} ms",
                    own.len(), within(30.0), within(70.0), b.len(), offs.get(offs.len() / 2).copied().unwrap_or(0.0));
            }
            None => println!("OWN no steady beat (steamybeat follows the sound there)"),
        }
    }
}
