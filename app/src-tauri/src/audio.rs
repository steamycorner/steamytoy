//! Audio-reactive mode: the toy follows what the PC plays (music, browser videos, games – Windows
//! "loopback") or the microphone, live. Same frequency bands and "follow the sound" idea as the
//! steamyscript, but streaming: only the past is known, so levels adapt with a slowly decaying
//! reference instead of looking ahead.

use crate::autoscript::BANDS;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// A microphone / input, or a speaker / headset whose sound can be listened to.
#[derive(Serialize, Clone, Debug)]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub default: bool,
}

/// The devices Sound mode can listen to: inputs for the microphone, outputs for "what the PC plays".
pub fn devices(mic: bool) -> Vec<AudioDevice> {
    let host = cpal::default_host();
    let def = if mic { host.default_input_device() } else { host.default_output_device() }
        .and_then(|d| d.id().ok()).map(|i| i.to_string());
    let list = if mic { host.input_devices().ok().map(|d| d.collect::<Vec<_>>()) } else { host.output_devices().ok().map(|d| d.collect::<Vec<_>>()) };
    let mut out: Vec<AudioDevice> = list.unwrap_or_default().into_iter().filter_map(|d| {
        let id = d.id().ok()?.to_string();
        let name = d.description().map(|x| x.to_string()).unwrap_or_else(|_| "Audio device".into());
        Some(AudioDevice { default: def.as_deref() == Some(id.as_str()), id, name })
    }).collect();
    out.sort_by(|a, b| b.default.cmp(&a.default).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    out
}

/// One analysis frame = 10 ms.
const FRAME_MS: f64 = 10.0;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct AudioParams {
    /// "system" = what you hear, "mic" = microphone
    pub source: String,
    /// which device of that kind (cpal device id); "" = the Windows default
    pub device: String,
    /// only this frequency range counts (Hz)
    pub freq_lo: f64,
    pub freq_hi: f64,
    /// how quiet a sound may be and still count, 0..1
    pub sensitivity: f64,
    /// vibrator: how strong the loudest moments get, 0..1
    pub strength: f64,
    /// how quickly the toy calms down after a sound, 0 = at once … 1 = slowly
    pub smoothing: f64,
    /// stroker: 0 = only clear, spaced beats … 1 = every little beat
    pub beats: f64,
}
impl Default for AudioParams {
    fn default() -> Self {
        Self { source: "system".into(), device: String::new(), freq_lo: 20.0, freq_hi: 200.0, sensitivity: 0.5, strength: 0.9, smoothing: 0.3, beats: 0.5 }
    }
}

/// What the engine reads every tick.
#[derive(Clone, Copy, Default, Debug)]
pub struct Live {
    pub running: bool,
    /// 0..1 – how loud the chosen range is right now (already shaped)
    pub level: f64,
    /// increases by one on every detected beat
    pub beat_seq: u64,
    /// time between the last two beats (ms)
    pub beat_interval: f64,
}

#[derive(Serialize, Clone)]
struct LevelEvent {
    level: f64,
    bands: [f64; 7],
    beat: u64,
}

pub struct Audio {
    app: AppHandle,
    params: Arc<Mutex<AudioParams>>,
    live: Arc<Mutex<Live>>,
    stop: Mutex<Option<Sender<()>>>,
    /// (bug hunt F4) which listening is the current one (a thread that ends late must not end the next one)
    session: std::sync::atomic::AtomicU64,
}

/// (bug hunt F4) The listening ended by itself (the sound device went away, or its thread crashed): nothing is "running" any
/// more and the level is 0. Before, the last level stayed and the engine sent it to the toy for good. Returns whether it ran.
pub(crate) fn ended_by_itself(l: &mut Live) -> bool { let was = l.running; *l = Live::default(); was }

/// Ends the listening when its thread ends, however it ends (also a crash).
struct EndsWithThread { audio: Arc<Audio>, id: u64 }
impl Drop for EndsWithThread {
    fn drop(&mut self) {
        if self.audio.session.load(std::sync::atomic::Ordering::SeqCst) != self.id { return; }   // (a newer listening runs already)
        if ended_by_itself(&mut self.audio.live.lock()) {
            log::warn!("[audio] the listening ended by itself – the toy is told to be quiet");
            let _ = self.audio.app.emit("audio-state", serde_json::json!({ "running": false, "lost": true }));
        }
    }
}

impl Audio {
    pub fn new(app: AppHandle) -> Arc<Self> {
        Arc::new(Self { app, params: Arc::new(Mutex::new(AudioParams::default())), live: Arc::new(Mutex::new(Live::default())), stop: Mutex::new(None), session: std::sync::atomic::AtomicU64::new(0) })
    }

    pub fn live(&self) -> Live {
        *self.live.lock()
    }

    pub fn is_running(&self) -> bool {
        self.live.lock().running
    }

    /// New settings while listening (no restart needed unless the source or device changes).
    pub fn set_params(&self, p: AudioParams) -> bool {
        let source_changed = { let o = self.params.lock(); o.source != p.source || o.device != p.device };
        *self.params.lock() = p;
        source_changed
    }

    pub fn stop(&self) {
        if let Some(tx) = self.stop.lock().take() {
            let _ = tx.send(());
        }
        let was = {
            let mut l = self.live.lock();
            let w = l.running;
            *l = Live::default();
            w
        };
        if was {
            let _ = self.app.emit("audio-state", serde_json::json!({ "running": false }));
        }
    }

    pub fn start(self: &Arc<Self>, p: AudioParams) -> Result<(), String> {
        self.stop();
        *self.params.lock() = p.clone();
        let (stop_tx, stop_rx) = channel::<()>();
        let (ready_tx, ready_rx) = channel::<Result<String, String>>();
        let me = self.clone();
        let id = self.session.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
        std::thread::Builder::new()
            .name("steamytoy-audio".into())
            .spawn(move || { let _end = EndsWithThread { audio: me.clone(), id }; me.run(p.source == "mic", p.device.clone(), stop_rx, ready_tx) })
            .map_err(|e| e.to_string())?;
        match ready_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(device)) => {
                *self.stop.lock() = Some(stop_tx);
                self.live.lock().running = true;
                let _ = self.app.emit("audio-state", serde_json::json!({ "running": true, "device": device }));
                Ok(())
            }
            Ok(Err(e)) => Err(e),
            Err(_) => Err("The audio device didn't respond.".into()),
        }
    }

    /// The audio thread: owns the capture stream (it must live on one thread) and analyses frames.
    fn run(self: Arc<Self>, mic: bool, want: String, stop_rx: Receiver<()>, ready: Sender<Result<String, String>>) {
        let host = cpal::default_host();
        // the chosen device if it's still there (unplugged → the Windows default)
        let chosen = if want.is_empty() { None } else {
            let list = if mic { host.input_devices().ok().map(|d| d.collect::<Vec<_>>()) } else { host.output_devices().ok().map(|d| d.collect::<Vec<_>>()) };
            list.unwrap_or_default().into_iter().find(|d| d.id().map(|i| i.to_string() == want).unwrap_or(false))
        };
        let device = chosen.or_else(|| if mic { host.default_input_device() } else { host.default_output_device() });
        let Some(device) = device else {
            let _ = ready.send(Err(if mic { "No microphone found." } else { "No audio output device found." }.into()));
            return;
        };
        let name = device.description().map(|d| d.to_string()).unwrap_or_else(|_| "audio device".into());
        let cfg = if mic { device.default_input_config() } else { device.default_output_config() };
        let cfg = match cfg {
            Ok(c) => c,
            Err(e) => {
                let _ = ready.send(Err(format!("The audio device can't be opened: {e}")));
                return;
            }
        };
        let rate = cfg.sample_rate() as f64;
        let channels = cfg.channels().max(1) as usize;
        let (ftx, frx) = channel::<Frame>();
        let mut bands = BandSplitter::new(rate);
        let err_fn = |e: cpal::Error| log::warn!("audio stream: {e}");
        let stream = match cfg.sample_format() {
            cpal::SampleFormat::F32 => device.build_input_stream::<f32, _, _>(
                cfg.config(), move |d: &[f32], _: &_| bands.push(d.iter().copied(), channels, &ftx), err_fn, None),
            cpal::SampleFormat::I16 => device.build_input_stream::<i16, _, _>(
                cfg.config(), move |d: &[i16], _: &_| bands.push(d.iter().map(|&x| x as f32 / 32768.0), channels, &ftx), err_fn, None),
            cpal::SampleFormat::I32 => device.build_input_stream::<i32, _, _>(
                cfg.config(), move |d: &[i32], _: &_| bands.push(d.iter().map(|&x| x as f32 / 2_147_483_648.0), channels, &ftx), err_fn, None),
            other => {
                let _ = ready.send(Err(format!("Unsupported audio format: {other}")));
                return;
            }
        };
        let stream = match stream {
            Ok(s) => s,
            Err(e) => {
                let _ = ready.send(Err(format!("Listening failed: {e}")));
                return;
            }
        };
        if let Err(e) = stream.play() {
            let _ = ready.send(Err(format!("Listening failed: {e}")));
            return;
        }
        let _ = ready.send(Ok(name));

        let mut an = Analyzer::default();
        let mut n = 0u64;
        loop {
            match stop_rx.try_recv() {
                Ok(()) | Err(std::sync::mpsc::TryRecvError::Disconnected) => break,
                Err(_) => {}
            }
            let frame = match frx.recv_timeout(Duration::from_millis(100)) {
                Ok(f) => f,
                // (1.19.0: nothing plays at all – some speakers then send nothing: the toy kept the last strength)
                Err(RecvTimeoutError::Timeout) => { self.live.lock().level = 0.0; continue }
                Err(RecvTimeoutError::Disconnected) => break,
            };
            let p = self.params.lock().clone();
            let out = an.step(&frame, &p);
            {
                // stop() ends this loop through the channel; until then keep the numbers fresh
                let mut l = self.live.lock();
                if !l.running {
                    continue;
                }
                l.level = out.level;
                l.beat_seq = an.beat_seq;
                l.beat_interval = an.beat_interval;
            }
            n += 1;
            if n % 4 == 0 {
                let _ = self.app.emit("audio-level", LevelEvent { level: out.level, bands: out.bands_db, beat: an.beat_seq });
            }
        }
        drop(stream);
    }
}

/// 10 ms of audio boiled down: energy of the whole signal + of each band.
pub struct Frame {
    pub full: f64,
    pub bands: [f64; 7],
}

#[derive(Clone, Copy, Default)]
struct Biquad { b0: f64, b2: f64, a1: f64, a2: f64, x1: f64, x2: f64, y1: f64, y2: f64 }
impl Biquad {
    fn bandpass(lo: f64, hi: f64, rate: f64) -> Self {
        let f0 = (lo * hi).sqrt();
        let q = f0 / (hi - lo);
        let w0 = 2.0 * std::f64::consts::PI * f0.min(rate * 0.45) / rate;
        let al = w0.sin() / (2.0 * q);
        let a0 = 1.0 + al;
        Self { b0: al / a0, b2: -al / a0, a1: -2.0 * w0.cos() / a0, a2: (1.0 - al) / a0, ..Default::default() }
    }
    fn run(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2;
        self.x2 = self.x1;
        self.x1 = x;
        self.y2 = self.y1;
        self.y1 = y;
        y
    }
}

/// Splits incoming samples into the 7 bands (two stacked band-passes each = 4th order, like the
/// window's steamyscript decoder) and sends one Frame per 10 ms.
pub struct BandSplitter {
    filters: Vec<(Biquad, Biquad)>,
    per_frame: usize,
    acc_full: f64,
    acc: [f64; 7],
    n: usize,
    ch_acc: f64,
    ch_n: usize,
}
impl BandSplitter {
    pub fn new(rate: f64) -> Self {
        Self {
            filters: BANDS.iter().map(|&(lo, hi)| (Biquad::bandpass(lo, hi, rate), Biquad::bandpass(lo, hi, rate))).collect(),
            per_frame: (rate * FRAME_MS / 1000.0).round().max(1.0) as usize,
            acc_full: 0.0,
            acc: [0.0; 7],
            n: 0,
            ch_acc: 0.0,
            ch_n: 0,
        }
    }
    pub fn push(&mut self, samples: impl Iterator<Item = f32>, channels: usize, out: &Sender<Frame>) {
        for s in samples {
            // mix the channels down to mono
            self.ch_acc += s as f64;
            self.ch_n += 1;
            if self.ch_n < channels {
                continue;
            }
            let x = self.ch_acc / channels as f64;
            self.ch_acc = 0.0;
            self.ch_n = 0;
            self.acc_full += x * x;
            for (j, (a, b)) in self.filters.iter_mut().enumerate() {
                let y = b.run(a.run(x));
                self.acc[j] += y * y;
            }
            self.n += 1;
            if self.n >= self.per_frame {
                let k = self.n as f64;
                let mut bands = [0.0; 7];
                for j in 0..7 {
                    bands[j] = self.acc[j] / k;
                    self.acc[j] = 0.0;
                }
                let _ = out.send(Frame { full: self.acc_full / k, bands });
                self.acc_full = 0.0;
                self.n = 0;
            }
        }
    }
}

pub struct Step {
    pub level: f64,
    pub bands_db: [f64; 7],
}

/// The live "follow the sound" + beat detection, one 10 ms frame at a time.
/// (1.140.0, research 3·7 "Sound mode, better", same controls) each band in the chosen range has its own auto gain, so a song
/// with a weak bass moves as much as one with a big one, and a quiet song after a loud one comes back within seconds; a soft gate
/// per band keeps steady hum, hiss and a mic's room noise still; a sharp rise in the bass gives a short punch; attack and release
/// are times (the release is the "smoothing" slider).
pub struct Analyzer {
    reference: f64,
    loudest: f64,
    /// the frame the whole range was last near its loudest (the loudest holds 4 s, then fades faster)
    loud_at: u64,
    band_ref: [f64; 7],
    band_loud: [f64; 7],
    band_at: [u64; 7],
    /// each band's noise floor: falls at once, rises 1 dB a second (steady sound sinks into it)
    floor: [f64; 7],
    low_slow: f64,
    punch: f64,
    y: f64,
    prev: f64,
    onsets: std::collections::VecDeque<f64>,
    frame: u64,
    last_beat: u64,
    pub beat_seq: u64,
    pub beat_interval: f64,
}
impl Default for Analyzer {
    fn default() -> Self {
        Self { reference: -100.0, loudest: -100.0, loud_at: 0, band_ref: [-100.0; 7], band_loud: [-100.0; 7], band_at: [0; 7], floor: [-100.0; 7], low_slow: -100.0, punch: 0.0,
            y: 0.0, prev: -100.0, onsets: Default::default(), frame: 0, last_beat: 0, beat_seq: 0, beat_interval: 500.0 }
    }
}
/// a loudest-recent-moment that holds 4 s, then fades 2 dB/s, and 6 dB/s once it's been 8 s (a quiet song after a loud one)
fn loud_follow(db: f64, loud: f64, at: &mut u64, frame: u64) -> f64 {
    if db >= loud - 6.0 { *at = frame; }
    let quiet = frame - *at;
    db.max(if quiet < 400 { loud } else if quiet < 800 { loud - 0.02 } else { loud - 0.06 })
}
fn soft(x: f64) -> f64 { let t = x.clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
/// a time constant (ms) as the share of the way one 10 ms frame goes
fn per_frame(ms: f64) -> f64 { 1.0 - (-FRAME_MS / ms.max(1.0)).exp() }
impl Analyzer {
    pub fn step(&mut self, f: &Frame, p: &AudioParams) -> Step {
        self.frame += 1;
        let w = crate::autoscript::band_weights(p.freq_lo, p.freq_hi);
        let e: f64 = f.bands.iter().zip(w.iter()).map(|(b, w)| b * w).sum();
        let db = 10.0 * (e + 1e-12).log10();
        let bands_db = f.bands.map(|b| 10.0 * (b + 1e-12).log10());
        let range = 12.0 + 28.0 * p.sensitivity.clamp(0.0, 1.0);
        if self.frame == 1 { self.floor = bands_db; }   // (what's there when listening starts is the floor to begin with)
        self.loudest = loud_follow(db, self.loudest, &mut self.loud_at, self.frame);
        self.reference = db.max(self.reference - 0.06).max(self.loudest - 12.0);

        // every band in the range on its own scale, gated by its own noise floor (and 40 dB under the range's loudest)
        let (mut sum, mut wsum, mut open) = (0.0f64, 0.0f64, 0.0f64);
        for j in 0..7 {
            if w[j] < 0.01 { continue; }
            let d = bands_db[j];
            self.floor[j] = if d < self.floor[j] { self.floor[j] + (d - self.floor[j]) * 0.2 } else { self.floor[j] + 0.01 };
            self.band_loud[j] = loud_follow(d, self.band_loud[j], &mut self.band_at[j], self.frame);
            self.band_ref[j] = d.max(self.band_ref[j] - 0.06).max(self.band_loud[j] - 12.0);
            let n = ((d - (self.band_ref[j] - range)) / range).clamp(0.0, 1.0);
            let g = if d < -110.0 { 0.0 } else { soft((d - self.floor[j] - 4.0) / 10.0) * soft((d - (self.loudest - 40.0)) / 12.0) };
            sum += w[j] * g * n;
            wsum += w[j] * g;
            open = open.max(g);
        }
        let raw = if wsum > 1e-6 { sum / wsum * open } else { 0.0 };
        // bass punch: a sharp rise in the lowest two bands (kick, bass drop) gives a short push on top, ~90 ms
        let low_w = w[0] + w[1];
        if low_w > 0.05 {
            let low = 10.0 * (f.bands[0] * w[0] + f.bands[1] * w[1] + 1e-12).log10();
            if self.frame == 1 { self.low_slow = low; }
            let rise = low - self.low_slow;
            self.low_slow += (low - self.low_slow) * 0.15;
            if rise > 6.0 && low > -110.0 && low > self.loudest - 30.0 { self.punch = self.punch.max(((rise - 6.0) / 12.0).clamp(0.0, 1.0)); }
        }
        self.punch *= 1.0 - per_frame(90.0);
        // attack ~12 ms; the release is the "smoothing" slider: 25 ms … 750 ms
        let a = if raw > self.y { per_frame(12.0) } else { per_frame(25.0 * 30f64.powf(p.smoothing.clamp(0.0, 1.0))) };
        self.y += (raw - self.y) * a;
        let shaped = self.y + self.punch * 0.35 * (1.0 - self.y);
        let level = (shaped * p.strength.clamp(0.0, 1.0)).clamp(0.0, 1.0);

        // beats: sharp rises of the chosen range that stand out from the last 0.6 s
        let smooth_prev = self.prev;
        self.prev = smooth_prev + (db - smooth_prev) * 0.5;
        let onset = (db - smooth_prev).max(0.0);
        self.onsets.push_back(onset);
        if self.onsets.len() > 60 {
            self.onsets.pop_front();
        }
        let mean = self.onsets.iter().sum::<f64>() / self.onsets.len() as f64;
        let k = 1.6 + (1.0 - p.beats.clamp(0.0, 1.0)) * 1.6;
        let min_gap = (80.0 - 62.0 * p.beats.clamp(0.0, 1.0)) as u64; // 800 ms … 180 ms
        if db > -105.0 && db > self.loudest - 40.0 && onset > mean * k + 0.8 && self.frame - self.last_beat >= min_gap {
            if self.last_beat > 0 {
                self.beat_interval = ((self.frame - self.last_beat) as f64 * FRAME_MS).min(2000.0);
            }
            self.last_beat = self.frame;
            self.beat_seq += 1;
        }
        Step { level, bands_db }
    }
}

#[cfg(test)]
mod tests {
    /// bug hunt F4: when the sound device goes away the level is 0 and nothing "runs" – the engine reads exactly this
    #[test]
    fn a_lost_sound_device_leaves_no_level() {
        let mut l = super::Live { running: true, level: 0.8, beat_seq: 3, beat_interval: 500.0 };
        assert!(super::ended_by_itself(&mut l));
        assert!(!l.running && l.level == 0.0);
        assert!(!super::ended_by_itself(&mut l), "stopped by hand before: no second news");
    }
    use super::*;

    fn frame(bass: f64, hats: f64) -> Frame {
        let mut bands = [1e-9; 7];
        bands[0] = bass.max(1e-9);
        bands[6] = hats.max(1e-9);
        Frame { full: bands.iter().sum(), bands }
    }

    /// 10 s: a bass thump every 500 ms (decaying over ~200 ms), hi-hats every 125 ms
    fn run(p: &AudioParams) -> (Vec<f64>, u64, f64) {
        let mut an = Analyzer::default();
        let mut levels = vec![];
        for i in 0..1000u64 {
            let since = i % 50;
            let bass = 0.05 * (-(since as f64) / 8.0).exp();
            let hats = if i % 12 < 1 { 0.05 } else { 0.0 };
            levels.push(an.step(&frame(bass, hats), p).level);
        }
        (levels, an.beat_seq, an.beat_interval)
    }

    #[test]
    fn follows_the_bass_and_finds_its_beats() {
        let p = AudioParams { freq_lo: 20.0, freq_hi: 150.0, ..Default::default() };
        let (levels, beats, interval) = run(&p);
        assert!((17..=21).contains(&beats), "≈ one beat per 500 ms over 10 s, got {beats}");
        assert!((interval - 500.0).abs() <= 30.0, "interval {interval}");
        // level: high right after a thump, low before the next one
        let after = levels[501];
        let before = levels[548];
        assert!(after > 0.6 && before < after * 0.6, "after {after}, before {before}");
    }

    #[test]
    fn highs_range_hears_the_hats_not_the_bass() {
        let p = AudioParams { freq_lo: 1500.0, freq_hi: 4000.0, beats: 1.0, ..Default::default() };
        let (_, beats, interval) = run(&p);
        assert!(beats > 40, "hats every 120 ms → many beats, got {beats}");
        assert!(interval < 300.0, "interval {interval}");
    }

    #[test]
    fn silence_stays_still() {
        let mut an = Analyzer::default();
        let p = AudioParams::default();
        let mut max: f64 = 0.0;
        for _ in 0..500 {
            max = max.max(an.step(&frame(0.0, 0.0), &p).level);
        }
        assert!(max < 0.01 && an.beat_seq == 0);
    }

    /// (1.140.0) a song 30 dB quieter moves the toy as much, and right after a loud one within seconds
    #[test]
    fn a_quiet_song_moves_like_a_loud_one() {
        let p = AudioParams { freq_lo: 20.0, freq_hi: 150.0, ..Default::default() };
        let mut an = Analyzer::default();
        let mut quiet_max: f64 = 0.0;
        let mut back_at = None;
        for i in 0..3000u64 {
            let gain = if i < 1000 { 1.0 } else { 0.001 };   // 10 s loud, then 20 s 30 dB quieter
            let since = i % 50;
            let l = an.step(&frame(0.05 * gain * (-(since as f64) / 8.0).exp(), 0.0), &p).level;
            if i >= 1000 && l > 0.6 && back_at.is_none() { back_at = Some(i - 1000); }
            if i >= 2500 { quiet_max = quiet_max.max(l); }
        }
        assert!(quiet_max > 0.7, "the quiet song's peaks: {quiet_max}");
        assert!(back_at.is_some_and(|f| f <= 900), "back after {back_at:?} frames (10 ms each)");
    }

    /// (1.140.0) steady hum, hiss or a mic's room noise: the toy stays still (before, a steady sound was full strength)
    #[test]
    fn steady_hum_stays_still() {
        let p = AudioParams { freq_lo: 20.0, freq_hi: 200.0, ..Default::default() };
        let mut an = Analyzer::default();
        let mut max: f64 = 0.0;
        let mut x = 7u64;
        for i in 0..2000u64 {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let jitter = 1.0 + ((x >> 33) as f64 / (1u64 << 31) as f64 - 0.5) * 0.2;   // ±10 %, like real noise
            let l = an.step(&frame(2e-6 * jitter, 2e-6 * jitter), &p).level;
            if i > 300 { max = max.max(l); }
        }
        assert!(max < 0.08, "hum moved the toy to {max}");
    }

    /// (1.140.0) only the bass moves, the rest of a wide range is quiet: still a full move (each band on its own scale)
    #[test]
    fn one_band_alone_still_moves() {
        let p = AudioParams { freq_lo: 20.0, freq_hi: 1000.0, ..Default::default() };
        let mut an = Analyzer::default();
        let mut top: f64 = 0.0;
        for i in 0..1000u64 {
            let since = i % 50;
            let l = an.step(&frame(0.05 * (-(since as f64) / 8.0).exp(), 0.0), &p).level;
            if i > 500 { top = top.max(l); }
        }
        assert!(top > 0.75, "top {top}");
    }

    /// (1.140.0) a kick right after a calm stretch: the punch lifts it above the plain level
    #[test]
    fn a_kick_punches() {
        let p = AudioParams { freq_lo: 20.0, freq_hi: 150.0, strength: 1.0, ..Default::default() };
        let mut an = Analyzer::default();
        let mut punched: f64 = 0.0;
        for i in 0..1000u64 {
            let since = i % 50;
            let lv = an.step(&frame(0.05 * (-(since as f64) / 8.0).exp(), 0.0), &p).level;
            if i > 500 && since <= 2 { punched = punched.max(lv); }
        }
        assert!(an.punch >= 0.0 && punched > 0.9, "the kick reaches {punched}");
    }

    /// (1.140.0) a real song through sound mode: STEAMY_AUDIO = raw f32 mono 48 kHz (ffmpeg -ac 1 -ar 48000 -f f32le);
    /// prints the level's spread per 10 s, as it is and 30 dB quieter
    #[test]
    #[ignore]
    fn sound_mode_on_a_file() {
        let Ok(path) = std::env::var("STEAMY_AUDIO") else { return };
        let bytes = std::fs::read(path).unwrap();
        let x: Vec<f32> = bytes.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
        for gain in [1.0f32, 0.0316] {
            let (tx, rx) = channel();
            let mut s = BandSplitter::new(48_000.0);
            s.push(x.iter().map(|v| v * gain), 1, &tx);
            let mut an = Analyzer::default();
            let p = AudioParams::default();
            let lv: Vec<f64> = rx.try_iter().map(|f| an.step(&f, &p).level).collect();
            for (i, w) in lv.chunks(1000).enumerate() {
                let mut v = w.to_vec(); v.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let q = |k: f64| v[((v.len() - 1) as f64 * k) as usize];
                println!("gain {gain}: {:>3}s  p10 {:.2}  p50 {:.2}  p90 {:.2}  moving {:.0} %", i * 10, q(0.1), q(0.5), q(0.9), w.iter().filter(|&&l| l > 0.1).count() as f64 / w.len() as f64 * 100.0);
            }
            println!("gain {gain}: beats {}", an.beat_seq);
        }
    }

    #[test]
    fn band_splitter_makes_10ms_frames() {
        let (tx, rx) = channel();
        let mut s = BandSplitter::new(48_000.0);
        // 1 s of a 50 Hz tone, stereo
        let tone: Vec<f32> = (0..48_000).flat_map(|i| {
            let v = (2.0 * std::f32::consts::PI * 50.0 * i as f32 / 48_000.0).sin();
            [v, v]
        }).collect();
        s.push(tone.into_iter(), 2, &tx);
        let frames: Vec<Frame> = rx.try_iter().collect();
        assert_eq!(frames.len(), 100);
        let last = frames.last().unwrap();
        // the 50 Hz tone lands in the 20–60 Hz band, far above the 1–2 kHz band
        assert!(last.bands[0] > last.bands[5] * 1000.0, "{:?}", last.bands);
    }
}
