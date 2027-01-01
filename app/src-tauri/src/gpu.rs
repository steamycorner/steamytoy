//! What everything that looks at a video shares: where the AI models are, the graphics card (one heavy job at a time, a pause when
//! it's hot), and a video's size, length and cuts. (Until 1.108.0 a part of watch.rs, Pro's watching; Pro went out in 1.109.0.)
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use parking_lot::Mutex;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Where the AI models can be (0.30.0 – one app again; nothing is built into the exe): a `models` folder
/// next to the exe, steamytoy's own `models` folder (%APPDATA%\steamytoy\models – where they go when they're fetched),
/// and the developer's folder on the PC they were made on.
fn model_dirs() -> Vec<PathBuf> {
    // a test profile: only its own models folder – plus, if asked for (STEAMYTOY_PROFILE_MODELS), the real one, so the
    // ~10 GB needn't come again
    if crate::store::profile().is_some() {
        let mut v: Vec<PathBuf> = std::env::var_os("STEAMYTOY_PROFILE_MODELS").map(|m| std::env::split_paths(&m).collect()).unwrap_or_default();
        v.push(crate::store::data_dir().join("models"));
        return v;
    }
    let mut v = vec![];
    if let Some(d) = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("models"))) { v.push(d); }
    v.push(crate::store::data_dir().join("models"));
    if crate::store::dev_shortcuts() { v.push(crate::store::dev_root().join("SteamyToy/pro-models")); }   // (1.3.8: only with STEAMYTOY_DEV=1)
    v
}

/// The models folder in use: the first that has the part finder – else steamytoy's own (where new ones go)
pub fn models_dir() -> PathBuf {
    let dirs = model_dirs();
    dirs.iter().find(|d| d.join("nudenet-320n.onnx").is_file()).cloned().unwrap_or_else(|| crate::store::data_dir().join("models"))
}

/// a model file (relative to a models folder) – the first folder that has it
pub fn model_path(rel: &str) -> PathBuf {
    let dirs = model_dirs();
    dirs.iter().map(|d| d.join(rel)).find(|p| p.exists()).unwrap_or_else(|| crate::store::data_dir().join("models").join(rel))
}

static GPU_LOCK: Mutex<()> = parking_lot::const_mutex(());

/// hold this while using the graphics card heavily (upscaling, the AI view, Beat's eyes)
pub fn gpu_lock() -> parking_lot::MutexGuard<'static, ()> { GPU_LOCK.lock() }

/// (free MB, total MB, °C) from nvidia-smi – None when there's no NVIDIA card or no nvidia-smi
pub fn gpu_info() -> Option<(u32, u32, u32)> {
    let mut cmd = Command::new(crate::winexe::nvidia_smi()?);
    cmd.args(["--query-gpu=memory.free,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]).stdin(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let o = cmd.output().ok()?;
    let line = String::from_utf8_lossy(&o.stdout).lines().next()?.to_string();
    let v: Vec<u32> = line.split(',').filter_map(|x| x.trim().parse().ok()).collect();
    (v.len() == 3).then(|| (v[0], v[1], v[2]))
}

/// over 85 °C: pause (3 s steps, at most a minute) until it's below 78 °C – an RTX card slows itself from ~83 °C and
/// its limit is ~90 °C, so this is only the backstop
pub(crate) fn cool_down() {
    let Some((_, _, c)) = gpu_info() else { return };
    if c < 85 { return; }
    log::info!("[gpu] graphics card at {c} °C – a short pause");
    let t0 = std::time::Instant::now();
    while t0.elapsed().as_secs() < 60 {
        std::thread::sleep(std::time::Duration::from_secs(3));
        match gpu_info() { Some((_, _, c)) if c >= 78 => continue, _ => break }
    }
}

pub(crate) fn gpu_session(path: &Path) -> Result<Session, String> { gpu_session_for(path, &[]) }

/// `sizes`: the model's open sizes that are always the same here ("batch" 1, "height" 640 …) – DirectML then puts the whole
/// model together once and runs it as one piece (1.21.0, Road No128)
pub(crate) fn gpu_session_for(path: &Path, sizes: &[(&str, i64)]) -> Result<Session, String> {
    let env = crate::nude::env()?;
    let mk = |gpu: bool| -> Result<Session, String> {
        let b = Session::builder(env).map_err(|e| e.to_string())?;
        let mut b = b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(|e| e.to_string())?;
        if std::env::var("STEAMY_OPEN").is_err() { for (n, v) in sizes { b = b.with_dimension_override(*n, *v).map_err(|e| e.to_string())?; } }   // (dev: STEAMY_OPEN = as before)
        let mut b = if gpu {
            // DirectML wants one stream and no memory patterns
            let b = b.with_parallel_execution(false).map_err(|e| e.to_string())?;
            let b = b.with_memory_pattern(false).map_err(|e| e.to_string())?;
            b.with_execution_providers([ort::ep::DirectML::default().build()]).map_err(|e| e.to_string())?
        } else { b.with_intra_threads(4).map_err(|e| e.to_string())? };
        b.commit_from_file(path).map_err(|e| e.to_string())
    };
    mk(true).or_else(|e| { log::warn!("[gpu] graphics card not used ({e}) – on the CPU"); mk(false) })
}

/// (1.107.0, TODO 125) the big part finder for Beat's eyes, on the graphics card; None = it isn't here
pub(crate) fn big_eye() -> Option<Result<Session, String>> { let f = model_path("nudenet-640m.onnx"); f.is_file().then(|| gpu_session_for(&f, &[("batch", 1), ("height", 640), ("width", 640)])) }

pub(crate) static NUDE: crate::keep::Keep = crate::keep::Keep::new("the big part finder");
fn nude() -> Result<Session, String> { gpu_session_for(&model_path("nudenet-640m.onnx"), &[("batch", 1), ("height", 640), ("width", 640)]) }

/// the video's size and length from ffmpeg's own report
pub fn probe(ff: &Path, video: &str) -> Option<(u32, u32, f64, f64)> { probe_of(&report(ff, video)?) }
/// what ffmpeg prints about a file
pub(crate) fn report(ff: &Path, video: &str) -> Option<String> {
    let mut cmd = Command::new(ff);
    cmd.args(["-hide_banner", "-i", video]).stdin(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }   // no console window flashing up
    let o = cmd.output().ok()?;
    Some(String::from_utf8_lossy(&o.stderr).into_owned())
}
/// (bug hunt F9) the size, length and frame rate out of ffmpeg's printed report. The file's own title and comment are printed
/// before the streams: a title like "Music Video: …" was taken for the picture's line, and "ffmpeg couldn't read this video"
/// was the answer; a cover image stored before the video gave its size instead. Now: the `Duration:` line and the first
/// `Stream #… Video:` line that isn't a cover. A report with neither is read the old way, so nothing that worked stops working
pub(crate) fn probe_of(s: &str) -> Option<(u32, u32, f64, f64)> {
    let dline = s.lines().find(|l| l.trim_start().starts_with("Duration: ")).unwrap_or(s);
    let dur = dline.split("Duration: ").nth(1).and_then(|d| d.split(',').next()).and_then(|d| {
        let p: Vec<f64> = d.trim().split(':').filter_map(|x| x.parse().ok()).collect();
        (p.len() == 3).then(|| p[0] * 3600.0 + p[1] * 60.0 + p[2])
    }).unwrap_or(0.0);
    let line = s.lines().find(|l| l.trim_start().starts_with("Stream #") && l.contains("Video:") && !l.contains("attached pic"))
        .or_else(|| s.lines().find(|l| l.contains("Video:")))?;
    let (w, h) = line.split([',', ' ']).find_map(|t| {
        let (a, b) = t.split_once('x')?;
        let (w, h) = (a.parse::<u32>().ok()?, b.parse::<u32>().ok()?);
        (w >= 16 && h >= 16).then_some((w, h))
    })?;
    let fps = line.split(',').find_map(|t| t.trim().strip_suffix(" fps").and_then(|x| x.trim().parse::<f64>().ok())).unwrap_or(30.0);
    Some((w, h, dur, fps))
}

/// letterbox a region of the frame into a size×size picture (bilinear), as planar floats
pub(crate) fn to_planar(f: &[u8], fw: usize, (x0, y0, cw, ch): (usize, usize, usize, usize), size: usize, top_left: bool, bgr: bool, scale01: bool) -> (Vec<f32>, f64, usize, usize) {
    let r = size as f64 / cw.max(ch) as f64;
    let (ow, oh) = (((cw as f64 * r) as usize).max(1), ((ch as f64 * r) as usize).max(1));
    let (ox, oy) = if top_left { (0, 0) } else { ((size - ow) / 2, (size - oh) / 2) };
    let k = if scale01 { 1.0 / 255.0 } else { 1.0 };
    let mut d = vec![(114.0 * k) as f32; 3 * size * size];
    // (1.21.0: where each column comes from is worked out once, not for every pixel – this ran 5 times a frame)
    let cols: Vec<(usize, usize, f32)> = (0..ow).map(|x| {
        let sx = (x as f64 + 0.5) / r - 0.5; let x0i = (sx.floor().max(0.0) as usize).min(cw - 1);
        (x0i * 3, (x0i + 1).min(cw - 1) * 3, (sx - x0i as f64).clamp(0.0, 1.0) as f32)
    }).collect();
    let (pa, rest) = d.split_at_mut(size * size); let (pb, pc) = rest.split_at_mut(size * size);
    let (first, third) = if bgr { (pc, pa) } else { (pa, pc) };
    for y in 0..oh {
        let sy = (y as f64 + 0.5) / r - 0.5; let y0i = (sy.floor().max(0.0) as usize).min(ch - 1); let y1i = (y0i + 1).min(ch - 1); let fy = (sy - y0i as f64).clamp(0.0, 1.0) as f32;
        let line = |yy: usize| { let a = ((y0 + yy) * fw + x0) * 3; &f[a..a + cw * 3] };
        let (la, lb) = (line(y0i), line(y1i));
        let at = (oy + y) * size + ox;
        let (o0, o1, o2) = (&mut first[at..at + ow], &mut pb[at..at + ow], &mut third[at..at + ow]);
        for (x, &(a, b, fx)) in cols.iter().enumerate() {
            let (p, q, s, t) = (&la[a..a + 3], &la[b..b + 3], &lb[a..a + 3], &lb[b..b + 3]);
            let v = |c: usize| ((p[c] as f32 * (1.0 - fx) + q[c] as f32 * fx) * (1.0 - fy) + (s[c] as f32 * (1.0 - fx) + t[c] as f32 * fx) * fy) * k as f32;
            o0[x] = v(0); o1[x] = v(1); o2[x] = v(2);
        }
    }
    (d, r, ox, oy)
}

/// NudeNet 640m on a picture that's ready for it (640×640) → its raw output goes to `f` (1.5.10, the AI view's boxes)
pub(crate) fn nude_raw<T>(data: Vec<f32>, f: impl FnOnce(&[f32], usize) -> T) -> Result<T, String> {
    let input = Tensor::from_array(([1usize, 3, 640, 640], data.into_boxed_slice())).map_err(|e| e.to_string())?;
    NUDE.with(nude, |s| {
        let out = s.run(ort::inputs!["images" => input]).map_err(|e| e.to_string())?;
        let (shape, o) = out[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        Ok(f(o, *shape.last().unwrap_or(&0) as usize))
    })?
}

/// The video's cuts while it's read – steamybeat's way: the picture (32×18, the middle counts double) jumps far more
/// than usual and more than the frames around it; "usual" = the last ~3 s. JoyCaption then describes every clip (a PMV
/// cuts every ~0.5 s – every 2 s it missed most clips, and the clip's description sets how strong it plays).
pub(crate) struct CutWatch { prev: Option<Vec<f32>>, past: std::collections::VecDeque<f32>, win: usize, cand: Option<(usize, f32)>, last_cut: Option<usize>, min_gap: usize }

impl CutWatch {
    pub(crate) fn new(fps: f64) -> Self {
        CutWatch { prev: None, past: Default::default(), win: ((fps * 3.0) as usize).max(10), cand: None, last_cut: None, min_gap: ((fps * 0.35).ceil() as usize).max(1) }
    }
    /// frame i → Some(frame where a new clip starts), one frame late (a cut must be bigger than the frame after it too)
    pub(crate) fn push(&mut self, i: usize, f: &[u8], fw: usize, fh: usize) -> Option<usize> {
        let mut t = vec![0f32; 32 * 18 * 3];
        for cy in 0..18 { for cx in 0..32 {
            let (x0, x1) = (cx * fw / 32, ((cx + 1) * fw / 32).max(cx * fw / 32 + 1));
            let (y0, y1) = (cy * fh / 18, ((cy + 1) * fh / 18).max(cy * fh / 18 + 1));
            let mut sum = [0f32; 3];
            for sy in 0..4 { let y = (y0 + (y1 - y0) * (2 * sy + 1) / 8).min(fh - 1);
                for sx in 0..4 { let x = (x0 + (x1 - x0) * (2 * sx + 1) / 8).min(fw - 1); let q = (y * fw + x) * 3; for c in 0..3 { sum[c] += f[q + c] as f32; } } }
            for c in 0..3 { t[(cy * 32 + cx) * 3 + c] = sum[c] / 16.0; }
        } }
        let Some(prev) = self.prev.replace(t) else { return None };
        let cur = self.prev.as_ref().unwrap();
        let (mut s, mut w) = (0f32, 0f32);
        for k in 0..32 * 18 {
            let (px, py) = (k % 32, k / 32);
            let wt = if (8..24).contains(&px) && (4..14).contains(&py) { 2.0 } else { 1.0 };
            for c in 0..3 { s += wt * (cur[k * 3 + c] - prev[k * 3 + c]).abs(); }
            w += wt * 3.0;
        }
        let d = s / w;
        // yesterday's candidate is a cut when this frame changes less
        let mut cut = None;
        if let Some((c, cd)) = self.cand.take() {
            if d <= cd && self.last_cut.map_or(true, |l| c - l >= self.min_gap) { cut = Some(c); self.last_cut = Some(c); }
        }
        let mut v: Vec<f32> = self.past.iter().copied().collect();
        if v.len() >= 5 {
            v.sort_by(|a, b| a.total_cmp(b));
            let (med, p90) = (v[v.len() / 2], v[(v.len() as f32 * 0.9) as usize]);
            let thr = 28f32.max(med * 4.0).max(p90 * 1.5);
            if d > thr && self.past.back().is_none_or(|&b| d >= b) { self.cand = Some((i, d)); }
        }
        self.past.push_back(d);
        if self.past.len() > self.win { self.past.pop_front(); }
        cut
    }
}

/// 1.19.0: what the AI worked out is kept under the video's path. Another file at that path (another size) starts anew.
pub fn fresh(data: &Path, key: &str, video: &str) {
    use std::hash::{Hash, Hasher};
    // (bug hunt B20: its callers went with Pro, so Beat's beats, Hero's bar and the censored boxes of the old file stayed) one at a time
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let Ok(now) = std::fs::metadata(video).map(|m| m.len().to_string()) else { return };
    let mut hs = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut hs);
    let f = data.join("watch").join(format!("{:016x}-size.txt", hs.finish()));
    match std::fs::read_to_string(&f) {
        Ok(s) if s.trim() == now => return,
        Ok(_) => {
            crate::keeper::notes_outdated(data, key);
            // (B20) what Hero read there stands in `seen` under the video's own name: <name>.<dot>….bar12.json
            let start = format!("{}.", key.replace(['/', '\\', ':'], "_"));
            for e in std::fs::read_dir(data.join("seen")).into_iter().flatten().flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                let rest = n.strip_prefix(&start).unwrap_or("");
                if rest.contains(".bar") && rest.ends_with(".json") { let _ = std::fs::remove_file(e.path()); }
            }
        }
        Err(_) => {}
    }
    let _ = std::fs::create_dir_all(data.join("watch"));
    let _ = std::fs::write(f, now);
}

#[cfg(test)]
mod probe_tests {
    use super::probe_of;
    const USUAL: &str = "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x.mp4':\n  Metadata:\n    major_brand     : isom\n  Duration: 00:03:25.40, start: 0.000000, bitrate: 5012 kb/s\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 4875 kb/s, 29.97 fps, 29.97 tbr, 30k tbn (default)\n  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo, fltp, 128 kb/s (default)\n";
    /// bug hunt F9: a usual report reads as before; a title with "Video:" and a cover image no longer lead it astray
    #[test]
    fn the_report_is_read_from_the_right_lines() {
        assert_eq!(probe_of(USUAL), Some((1920, 1080, 205.4, 29.97)));
        let titled = USUAL.replace("    major_brand     : isom\n", "    title           : Music Video: the long one, Duration: 99:00:00.00, 640x360\n");
        assert_eq!(probe_of(&titled), Some((1920, 1080, 205.4, 29.97)));
        let cover = USUAL.replace("  Stream #0:0[0x1]", "  Stream #0:2: Video: mjpeg, yuvj420p, 600x600, 90k tbr (attached pic)\n  Stream #0:0[0x1]");
        assert_eq!(probe_of(&cover), Some((1920, 1080, 205.4, 29.97)));
        // a report in a shape we don't know is still read the old way
        assert_eq!(probe_of("Duration: 00:00:10.00, x\nVideo: h264, 640x480, 25 fps"), Some((640, 480, 10.0, 25.0)));
        assert_eq!(probe_of("nothing here"), None);
    }
}
