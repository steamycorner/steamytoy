//! The AI models (1.0.1): what Beat's eyes and ears need, **from where** – every file from its maker's own page (user's
//! pick "A · from the makers": "It also needs to be very clear where the models are coming from … No shady thoughts
//! should come over the user") – and the download: in the background, picking up where it stopped, every file checked
//! against its SHA-256 fingerprint before it's used, zips unpacked. Everything goes to steamytoy's own models folder
//! (%APPDATA%\steamytoy\models); nothing is ever uploaded.

use std::time::Duration;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use tauri::{AppHandle, Emitter};

/// How a downloaded file becomes the model file(s)
#[derive(Clone, Copy)]
pub enum Unpack {
    /// the file is the model
    No,
    /// a zip: take the one file whose name ends like this (and check *it* – the zip's own fingerprint isn't published)
    Pick(&'static str, &'static str),
}

#[derive(Clone, Copy)]
pub struct Item {
    pub id: &'static str,
    /// what it's for, in plain words – one row in the list
    pub what: &'static str,
    pub sub: &'static str,
    /// who made it, which host it comes from, the page to look at, the license
    pub maker: &'static str,
    pub host: &'static str,
    pub page: &'static str,
    pub license: &'static str,
    pub license_url: &'static str,
    pub url: &'static str,
    pub size: u64,
    /// SHA-256 of what's downloaded ("" = the file inside is checked instead, see Unpack::Pick)
    pub sha256: &'static str,
    /// where it ends up (relative to the models folder)
    pub dest: &'static str,
    pub unpack: Unpack,
    /// "core" = Beat's AI needs it · "upscale" = only upscale does
    pub need: &'static str,
}

/// What Beat's AI needs: it watches the video and hears the beat. (Pro's thirteen other models went out in 1.109.0.)
pub const ITEMS: &[Item] = &[
    Item { id: "nude", what: "Sees what's shown", sub: "for each picture",
        maker: "notAI-tech (NudeNet 640m)", host: "github.com", page: "https://github.com/notAI-tech/NudeNet",
        license: "AGPL-3.0", license_url: "https://github.com/notAI-tech/NudeNet/blob/v3/LICENSE",
        // (1.3.10) GitHub sends the plain release link to its login page now (a 45 KB web page came back) – the
        // API's asset link still gives the file without an account: 640m.onnx = asset 176832019
        url: "https://api.github.com/repos/notAI-tech/NudeNet/releases/assets/176832019",
        size: 103_538_690, sha256: "04fe3d77980780c1f8297dc6d7f942fd5b3abe6942a188f742a85241e4f634eb", dest: "nudenet-640m.onnx", unpack: Unpack::No, need: "core" },
    Item { id: "nude-small", what: "Sees what's shown (the quick one)", sub: "twenty pictures a second",
        maker: "notAI-tech (NudeNet 320n)", host: "github.com", page: "https://github.com/notAI-tech/NudeNet",
        license: "AGPL-3.0", license_url: "https://github.com/notAI-tech/NudeNet/blob/v3/LICENSE",
        url: "https://api.github.com/repos/notAI-tech/NudeNet/releases/assets/176831997",   // 320n.onnx (see above)
        size: 12_150_158, sha256: "c15d8273adad2d0a92f014cc69ab2d6c311a06777a55545f2c4eb46f51911f0f", dest: "nudenet-320n.onnx", unpack: Unpack::No, need: "core" },
    Item { id: "beat", what: "Hears the beat", sub: "beats and bars in the music",
        maker: "JKU Linz (Beat This!) – ONNX by musetric", host: "huggingface.co", page: "https://huggingface.co/musetric/beat-this-onnx",
        license: "MIT", license_url: "https://github.com/CPJKU/beat_this/blob/main/LICENSE",
        url: "https://huggingface.co/musetric/beat-this-onnx/resolve/main/beat_this.onnx",
        size: 190_649_026, sha256: "1337dc6c21257ed6b803418efc320df42b5d8eb296ef16648ef60457cd4b9e55", dest: "beat-this/beat_this.onnx", unpack: Unpack::No, need: "core" },
    Item { id: "beat-mel", what: "Hears the beat (its sound filter)", sub: "",
        maker: "JKU Linz (Beat This!) – ONNX by musetric", host: "huggingface.co", page: "https://huggingface.co/musetric/beat-this-onnx",
        license: "MIT", license_url: "https://github.com/CPJKU/beat_this/blob/main/LICENSE",
        url: "https://huggingface.co/musetric/beat-this-onnx/resolve/main/mel-filterbank.bin",
        size: 262_656, sha256: "1ee975d96f44ccf2c3bfe37825c1c1f0b089f5703c7a12a84b1f0a3bce004533", dest: "beat-this/mel-filterbank.bin", unpack: Unpack::No, need: "core" },
];

/// 1.3.19 – the Upscale ×2 model: its own download (not part of Beat's), shown with its maker and license first
pub const UPSCALE: Item = Item { id: "upscale", what: "Upscale ×2", sub: "makes a video twice as big and sharper",
    maker: "Real-ESRGAN x2plus (Xintao Wang) – half precision ONNX for steamytoy by steamycorner", host: "github.com/steamycorner", page: "https://github.com/xinntao/Real-ESRGAN",
    license: "BSD-3-Clause", license_url: "https://github.com/xinntao/Real-ESRGAN/blob/master/LICENSE",
    url: "https://github.com/steamycorner/steamytoy/releases/download/ai-models-1/realesrgan-x2plus-fp16.onnx",
    size: 33_760_816, sha256: "01b2c092aed5d71e7623bc6b50d0f54bf65cf34817650169f163fd78558e7607", dest: "upscale/realesrgan-x2plus-fp16.onnx", unpack: Unpack::No, need: "upscale" };
/// 1.3.20 – steamy4k's other two looks: Sharp (general, light denoise) and Clean (general, strong denoise)
pub const UPSCALE_SHARP: Item = Item { id: "upscale-sharp", what: "steamy4k · Sharp", sub: "crisper edges",
    maker: "Real-ESRGAN general-wdn-x4v3 (Xintao Wang) – half precision ONNX for steamytoy by steamycorner", host: "github.com/steamycorner", page: "https://github.com/xinntao/Real-ESRGAN",
    license: "BSD-3-Clause", license_url: "https://github.com/xinntao/Real-ESRGAN/blob/master/LICENSE",
    url: "https://github.com/steamycorner/steamytoy/releases/download/ai-models-1/realesr-general-wdn-x4v3-fp16.onnx",
    size: 2_444_910, sha256: "41d9b7ea42c569d665e4dff36825cfebda789d6fb95a3dc256e7b9bc4a8711de", dest: "upscale/realesr-general-wdn-x4v3-fp16.onnx", unpack: Unpack::No, need: "upscale" };
pub const UPSCALE_CLEAN: Item = Item { id: "upscale-clean", what: "steamy4k · Clean", sub: "for blocky, compressed videos",
    maker: "Real-ESRGAN general-x4v3 (Xintao Wang) – half precision ONNX for steamytoy by steamycorner", host: "github.com/steamycorner", page: "https://github.com/xinntao/Real-ESRGAN",
    license: "BSD-3-Clause", license_url: "https://github.com/xinntao/Real-ESRGAN/blob/master/LICENSE",
    url: "https://github.com/steamycorner/steamytoy/releases/download/ai-models-1/realesr-general-x4v3-fp16.onnx",
    size: 2_444_910, sha256: "c5d36c0555c1a23d5879694e519eec3e393675b909d55fd48edf066be846f45c", dest: "upscale/realesr-general-x4v3-fp16.onnx", unpack: Unpack::No, need: "upscale" };
/// 1.85.0 – steamy4k's fourth look, Quick: a small model of 2024, straight from its maker's GitHub
pub const UPSCALE_QUICK: Item = Item { id: "upscale-quick", what: "steamy4k · Quick", sub: "half as fast again, a touch softer",
    maker: "2xNomosUni SPAN multijpg (Philip Hofmann, Helaman)", host: "github.com/Phhofm", page: "https://github.com/Phhofm/models/releases/tag/2xNomosUni_span_multijpg",
    license: "CC-BY-4.0", license_url: "https://creativecommons.org/licenses/by/4.0/",
    url: "https://github.com/Phhofm/models/releases/download/2xNomosUni_span_multijpg/2xNomosUni_span_multijpg_fp32_opset17.onnx",
    size: 1_655_053, sha256: "4c088922fcb40584a95a1b98009e3042a61ada46f237a9e72e8a2ed127832004", dest: "upscale/2xNomosUni_span_multijpg_fp32_opset17.onnx", unpack: Unpack::No, need: "upscale" };
/// 1.85.0 – steamy4k's Smoother: makes the picture between two
pub const SMOOTH: Item = Item { id: "smooth", what: "steamy4k · Smoother", sub: "twice the pictures a second",
    maker: "RIFE 4.25 (Zhewei Huang, hzwer) – the ONNX file from AmusementClub's vs-mlrt, passed on by steamycorner", host: "github.com/steamycorner", page: "https://github.com/hzwer/Practical-RIFE",
    license: "MIT", license_url: "https://github.com/hzwer/Practical-RIFE/blob/main/LICENSE",
    url: "https://github.com/steamycorner/steamytoy/releases/download/ai-models-1/rife_v4.25.onnx",
    size: 22_748_049, sha256: "65c57a5e4abb17ad67faf35054291ac53affab0506d509d2e66698f6ecd75584", dest: "rife/rife_v4.25.onnx", unpack: Unpack::No, need: "upscale" };
/// the model for a steamy4k look
pub fn upscale_item(look: &str) -> Item { match look { "sharp" => UPSCALE_SHARP, "clean" => UPSCALE_CLEAN, "quick" => UPSCALE_QUICK, _ => UPSCALE } }

/// FFmpeg reads the video's frames: BtbN's LGPL build from GitHub. Until 1.158 the newest one was looked up at download time and
/// checked against the fingerprint GitHub published beside it; since D10 it is one pinned build (below).
#[allow(dead_code)]   // (read by the desk's models.ps1 and by the pin's test)
pub const FFMPEG_TESTED_MAJOR: u32 = 8;   // (1.4.6) the FFmpeg major version steamytoy is tested with
#[allow(dead_code)]   // (the same)
pub const FFMPEG_REPO: &str = "FFmpeg-Builds/FFmpeg-Builds";   // (1.4.6: BtbN/FFmpeg-Builds was renamed – the old name only redirected)
// (bug hunt D10, the user's yes 2026-12-22) the one build steamytoy downloads: BtbN's LGPL win64 month-end build of 2026-11-30
// (n8.1.3-1018-g945159fc5b; month-end builds stay up, daily ones are taken down). Both fingerprints were read from a real download
// on 2026-12-22 (the zip's is also GitHub's record). A new FFmpeg build needs these four lines and a new steamytoy version (the desk's
// step 7 looks for newer builds: it reads FFMPEG_TESTED_MAJOR and FFMPEG_REPO above, so both stay).
pub const FFMPEG_URL: &str = "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-8.1.zip";
pub const FFMPEG_SIZE: u64 = 171_076_505;
pub const FFMPEG_ZIP_SHA256: &str = "a38f0e8a61686838186ac51e7b81afe3e23a5950b5e9346b38114689da8e02bc";
pub const FFMPEG_EXE_SHA256: &str = "41053d0001dd78ea4858dfe90e8458bdefda1eab0a7a57797b8079b30b5cbdbf";

fn dir() -> PathBuf { crate::store::data_dir().join("models") }

/// Is the model there (in any of the models folders, at its size)? Unpacked ones: the file / folder exists.
fn present(it: &Item) -> bool {
    let p = crate::gpu::model_path(it.dest);
    match it.unpack {
        Unpack::No => std::fs::metadata(&p).map(|m| m.len() == it.size).unwrap_or(false),
        Unpack::Pick(..) => p.is_file(),
    }
}
/// 1.4.11 – everything Beat's AI needs is on this PC (the core models and FFmpeg)
pub fn ready() -> bool { ITEMS.iter().filter(|it| it.need == "core").all(present) && ffmpeg_present() }
fn ffmpeg_present() -> bool { crate::ffmpeg::find(&crate::store::data_dir()).is_some() }

#[derive(Serialize)]
pub struct Row {
    id: &'static str, what: &'static str, sub: &'static str, maker: &'static str, host: &'static str, page: &'static str,
    license: &'static str, license_url: &'static str, url: &'static str, size: u64, need: &'static str, here: bool,
}
#[derive(Serialize)]
pub struct List { rows: Vec<Row>, ffmpeg_here: bool, dir: String, free_bytes: u64, missing_bytes: u64 }

fn rows(items: &[Item]) -> Vec<Row> {
    items.iter().map(|it| Row { id: it.id, what: it.what, sub: it.sub, maker: it.maker, host: it.host, page: it.page,
        license: it.license, license_url: it.license_url, url: it.url, size: it.size, need: it.need, here: present(it) }).collect()
}
pub fn list() -> List {
    let rows = rows(ITEMS);
    let ffmpeg_here = ffmpeg_present();
    let missing_bytes = rows.iter().filter(|r| !r.here).map(|r| r.size).sum::<u64>() + if ffmpeg_here { 0 } else { 180_000_000 };
    let d = dir(); let _ = std::fs::create_dir_all(&d);
    List { rows, ffmpeg_here, free_bytes: free_space(&d), missing_bytes, dir: d.to_string_lossy().into_owned() }
}

/// Free space on the drive of `p` (0 = couldn't tell)
pub fn free_space(p: &Path) -> u64 {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let w: Vec<u16> = p.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut free: u64 = 0;
        let ok = unsafe { windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(w.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
        if ok != 0 { return free; }
    }
    let _ = p; 0
}

// ---------------------------------------------------------------- the download
static RUNNING: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone, Default)]
pub struct Progress {
    /// the file being fetched now ("" = between files), its bytes so far / its size
    id: String, got: u64, size: u64,
    /// all missing files together
    all_got: u64, all_size: u64,
    /// bytes per second (over the last few seconds)
    speed: f64,
    /// (1.24.0) how many seconds are left, at the pace of the last minute (0 = not known yet)
    left: f64,
    #[serde(skip)]
    seen: std::collections::VecDeque<(std::time::Instant, u64)>,
    /// "running" · "done" · "stopped" · "error"
    state: String,
    /// ids finished and checked
    done: Vec<String>,
    /// what went wrong (one file – the others still come)
    errors: Vec<(String, String)>,
}

impl Progress {
    fn pace(&mut self, now: std::time::Instant) {
        if self.seen.back().is_some_and(|b| b.1 > self.all_got) { self.seen.clear(); }   // (a file that began again)
        self.seen.push_back((now, self.all_got));
        while self.seen.len() > 2 && now.duration_since(self.seen[1].0).as_secs() >= 60 { self.seen.pop_front(); }
        let over = |s: f64| { let a = self.seen.iter().rev().find(|x| now.duration_since(x.0).as_secs_f64() >= s).or(self.seen.front()); a.map_or(0.0, |a| (self.all_got - a.1) as f64 / now.duration_since(a.0).as_secs_f64().max(0.25)) };
        self.speed = over(4.0);
        let minute = over(60.0);
        let known = self.seen.front().is_some_and(|a| now.duration_since(a.0).as_secs_f64() >= 3.0);
        self.left = if known && minute > 1.0 { self.all_size.saturating_sub(self.all_got) as f64 / minute } else { 0.0 };
    }
}

pub fn stop() { STOP.store(true, Relaxed); }
pub fn running() -> bool { RUNNING.load(Relaxed) }

/// Fetch everything that's missing, one file after the other. Progress goes out as "ai-models" events.
pub async fn download(app: AppHandle) -> Result<(), String> { download_items(app, ITEMS, "ai-models").await }
/// 1.3.19 – the Upscale ×2 model (and FFmpeg, if it isn't there): progress as "upscale-models" events
pub async fn download_upscale(app: AppHandle, look: &str, smooth: bool) -> Result<(), String> {
    let mut items = vec![upscale_item(look)];
    if smooth { items.push(SMOOTH); }
    download_items(app, &items, "upscale-models").await
}
/// 1.89.0 – one look (or Smoother) by its own button, without starting the queue and without FFmpeg; progress as "upscale-look" events
pub async fn download_look(app: AppHandle, what: &str) -> Result<(), String> {
    let it = if what == SMOOTH.id { SMOOTH } else { upscale_item(what) };
    download_items(app, &[it], LOOK_EV).await
}
const LOOK_EV: &str = "upscale-look";
/// where a file comes from: its maker's link. Only a test profile may point it at a folder on this PC instead
fn source(it: &Item) -> String {
    if crate::store::profile().is_some() && let Ok(b) = std::env::var("STEAMYTOY_MODELS_URL") && b.starts_with("http://localhost:") { return format!("{b}/{}", it.dest); }
    it.url.to_string()
}
async fn download_items(app: AppHandle, items: &[Item], ev: &str) -> Result<(), String> {
    if RUNNING.swap(true, Relaxed) { return Err("already downloading".into()); }
    STOP.store(false, Relaxed);
    let r = run(&app, items, ev).await;
    RUNNING.store(false, Relaxed);
    r
}

async fn run(app: &AppHandle, items: &[Item], ev: &str) -> Result<(), String> {
    let client = new_client()?;
    let d = dir(); std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let mut todo: Vec<Item> = items.iter().filter(|it| !present(it)).copied().collect();
    // FFmpeg: the pinned LGPL build (D10)
    let mut p = Progress { state: "running".into(), ..Default::default() };
    // (1.4.6) a lookup that fails is said – it ended as "done" without FFmpeg and without a word
    let ff = if ev == LOOK_EV || ffmpeg_present() { None } else {
        Some(ffmpeg_item())
    };
    p.all_size = todo.iter().map(|i| i.size).sum::<u64>() + ff.as_ref().map(|f| f.1).unwrap_or(0);
    let _ = app.emit(ev, &p);
    if let Some((url, size, sha)) = ff.clone() {
        // (FFmpeg after the models – the same steps, a dynamic address)
        todo.push(Item { id: "ffmpeg", what: "Reads the video", sub: "", maker: "FFmpeg – build by BtbN", host: "github.com", page: "https://github.com/FFmpeg-Builds/FFmpeg-Builds",
            license: "LGPL-3.0", license_url: "https://ffmpeg.org/legal.html", url: Box::leak(url.into_boxed_str()), size, sha256: Box::leak(sha.into_boxed_str()),
            dest: "ffmpeg/ffmpeg.exe", unpack: Unpack::Pick("bin/ffmpeg.exe", FFMPEG_EXE_SHA256), need: "core" });
    }
    let mut before = 0u64;
    for it in todo {
        if STOP.load(Relaxed) { p.state = "stopped".into(); let _ = app.emit(ev, &p); return Ok(()); }
        p.id = it.id.into(); p.got = 0; p.size = it.size;
        match fetch(&client, app, &it, &mut p, before, ev).await {
            Ok(true) => p.done.push(it.id.into()),
            Ok(false) => { p.state = "stopped".into(); let _ = app.emit(ev, &p); return Ok(()); }
            Err(e) => { log::warn!("[models] {}: {e}", it.id); p.errors.push((it.id.into(), e)); }
        }
        before += it.size; p.all_got = before;
        let _ = app.emit(ev, &p);
    }
    p.id.clear(); p.state = if p.errors.is_empty() { "done".into() } else { "error".into() };
    let _ = app.emit(ev, &p);
    Ok(())
}

/// (bug hunt D10, the user's yes 2026-12-22) FFmpeg is one pinned build now, like every AI model: (url, size, the zip's
/// fingerprint). Before, the fingerprint came from the same GitHub answer as the file, so it only caught a broken download,
/// not a swapped one. `ffmpeg.exe` inside has its own fingerprint too (`FFMPEG_EXE_SHA256`).
fn ffmpeg_item() -> (String, u64, String) { (FFMPEG_URL.into(), FFMPEG_SIZE, FFMPEG_ZIP_SHA256.into()) }

/// When a connection is too slow or has gone quiet (1.24.0, a new user's download: 1 MB/s, "about 2941 min left", while a new
/// connection to the same place gave 50 MB/s)
struct Pace { slow: f64, look: Duration, quiet: Duration, rest: Duration }
impl Default for Pace { fn default() -> Self { Pace { slow: 4e6, look: Duration::from_secs(10), quiet: Duration::from_secs(15), rest: Duration::from_secs(240) } } }

fn new_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("steamytoy (model download)").connect_timeout(Duration::from_secs(20)).build().map_err(|e| e.to_string())
}

/// The bytes of one file into `part`, from `have` on. A connection that stays slow is swapped for a new one that goes on where it was
/// (three times; when none of them is faster, the internet is slow and it's left alone for a while). One that breaks off or goes quiet
/// as well. → how many bytes the file has now, None = stopped
async fn pull(first: &reqwest::Client, it: &Item, part: &Path, have: u64, pace: &Pace, each: &mut (dyn FnMut(u64) + Send)) -> Result<Option<u64>, String> {
    let (mut got, mut client) = (have, first.clone());
    let (mut bad, mut no_better, mut best) = (0u32, 0u32, 0f64);   // failures in a row · new connections that weren't faster · the fastest so far
    let mut leave_till: Option<std::time::Instant> = None;
    loop {
        if STOP.load(Relaxed) { return Ok(None); }
        let mut req = client.get(source(it));
        // GitHub's API asset links give the file only when asked for it as a file
        if it.url.starts_with("https://api.github.com/") { req = req.header(reqwest::header::ACCEPT, "application/octet-stream"); }
        if got > 0 { req = req.header(reqwest::header::RANGE, format!("bytes={got}-")); }
        let from = got;
        // → why this connection ended (Ok(true) = the file is whole, Ok(false) = too slow)
        let end: Result<bool, String> = async {
            let mut resp = tokio::time::timeout(pace.quiet * 2, req.send()).await.map_err(|_| format!("{} doesn't answer", it.host))?.map_err(|e| format!("couldn't reach {}: {e}", it.host))?;
            if !resp.status().is_success() { return Err(format!("{} answered {}", it.host, resp.status())); }
            // a web page instead of the file (a login or error page) – say so, and keep nothing of it
            if resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).is_some_and(|t| t.starts_with("text/html")) {
                let _ = std::fs::remove_file(part); got = 0;
                return Err(format!("{} sent a web page instead of the file (moved, or a login is needed)", it.host));
            }
            if got > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT { got = 0; }   // no resume there: from the start
            let resumes = got > 0 || resp.headers().get(reqwest::header::ACCEPT_RANGES).is_some_and(|v| v == "bytes");
            let mut f = std::fs::OpenOptions::new().create(true).write(true).append(got > 0).truncate(got == 0).open(part).map_err(|e| e.to_string())?;
            let (mut t0, mut since, mut heard) = (std::time::Instant::now(), got, std::time::Instant::now());
            loop {
                if STOP.load(Relaxed) { f.flush().map_err(|e| e.to_string())?; return Ok(true); }
                match tokio::time::timeout(Duration::from_millis(400).min(pace.quiet), resp.chunk()).await {
                    Err(_) if heard.elapsed() >= pace.quiet => return Err("the download went quiet".into()),
                    Err(_) => {}
                    Ok(Err(e)) => return Err(format!("the download broke off: {e}")),
                    Ok(Ok(None)) => {
                        f.flush().map_err(|e| e.to_string())?;
                        return if it.size > 0 && got < it.size { Err("the download broke off".into()) } else { Ok(true) };
                    }
                    Ok(Ok(Some(chunk))) => {
                        std::io::Write::write_all(&mut f, &chunk).map_err(|e| format!("DISK {e}"))?;
                        got += chunk.len() as u64; heard = std::time::Instant::now();
                        each(got);
                    }
                }
                if t0.elapsed() < pace.look { continue; }
                let speed = (got - since) as f64 / t0.elapsed().as_secs_f64();
                (t0, since) = (std::time::Instant::now(), got);
                if speed > 1.3 * best { best = speed; no_better = 0; }
                // (what's left would be through soon anyway: not worth it)
                let long = it.size > got && (it.size - got) as f64 / speed.max(1.0) > 2.0 * pace.look.as_secs_f64();
                if speed < pace.slow && resumes && long && leave_till.is_none_or(|t| std::time::Instant::now() >= t) {
                    if no_better >= 3 { no_better = 0; leave_till = Some(std::time::Instant::now() + pace.rest); log::info!("[models] {}: new connections aren't faster either", it.id); continue; }
                    no_better += 1;
                    log::info!("[models] {}: {:.1} MB/s, going on with a new connection", it.id, speed / 1e6);
                    return Ok(false);
                }
            }
        }.await;
        match end {
            Ok(true) => return Ok((!STOP.load(Relaxed) || (it.size > 0 && got == it.size)).then_some(got)),
            Ok(false) => {}
            Err(e) if e.starts_with("DISK ") => return Err(e[5..].into()),
            Err(e) => {
                bad = if got > from + 1_000_000 { 1 } else { bad + 1 };
                // an answer that says no doesn't get better by asking again; the rest does, a few times
                if bad > 4 || got == 0 && from == 0 && bad > 1 || e.contains("web page") || e.contains("answered 4") { return Err(e); }
                log::info!("[models] {}: {e}, trying again", it.id);
                for _ in 0..bad * 4 { if STOP.load(Relaxed) { return Ok(None); } tokio::time::sleep(pace.look / 20).await; }
            }
        }
        client = new_client()?;   // (a new one: the old one would go on using the same connection)
    }
}

/// One file: download (continuing a `.part` from before), check, unpack. Ok(false) = stopped.
async fn fetch(client: &reqwest::Client, app: &AppHandle, it: &Item, p: &mut Progress, before: u64, ev: &str) -> Result<bool, String> {
    let d = dir();
    let part = d.join(format!("{}.part", it.id));
    // (1.3.13) a part is only carried on when it came from this very link and isn't a web page: 1.3.10's user had
    // 45 KB of GitHub's login page as a part, the new link appended the real file to it – "didn't match its fingerprint"
    let src = d.join(format!("{}.part.src", it.id));
    let same_link = std::fs::read_to_string(&src).map(|s| s.trim() == it.url).unwrap_or(false);
    let looks_html = std::fs::File::open(&part).ok().and_then(|mut f| { use std::io::Read; let mut b = [0u8; 64]; f.read(&mut b).ok().map(|n| {
        let s = String::from_utf8_lossy(&b[..n]).trim_start().to_ascii_lowercase(); s.starts_with('<') }) }).unwrap_or(false);
    if !same_link || looks_html { let _ = std::fs::remove_file(&part); }
    let _ = std::fs::write(&src, it.url);
    let mut have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if it.size > 0 && have > it.size { let _ = std::fs::remove_file(&part); have = 0; }
    if have < it.size || it.size == 0 {
        let mut last_emit = std::time::Instant::now();
        let got = pull(client, it, &part, have, &Pace::default(), &mut |got| {
            if last_emit.elapsed().as_millis() < 250 { return; }
            last_emit = std::time::Instant::now();
            p.got = got; p.all_got = before + got;
            p.pace(std::time::Instant::now());
            let _ = app.emit(ev, &*p);
        }).await?;
        let Some(got) = got else { return Ok(false) };
        if it.size > 0 && got != it.size {
            if got > it.size { let _ = std::fs::remove_file(&part); }   // too big can't be resumed – start over next time
            return Err(format!("the file came out {got} bytes instead of {}", it.size));
        }
    }
    // check the fingerprint (the whole file – also the part from before)
    if !it.sha256.is_empty() {
        let h = sha256_file(&part)?;
        if !h.eq_ignore_ascii_case(it.sha256) { let _ = std::fs::remove_file(&part); return Err("the file didn't match its fingerprint – it was thrown away".into()); }
    }
    let _ = std::fs::remove_file(&src);   // the part is whole – its link note isn't needed any more
    // into place
    let dest = d.join(it.dest);
    if let Some(dp) = dest.parent() { std::fs::create_dir_all(dp).map_err(|e| e.to_string())?; }
    // (1.4.6, from the download check) an archive that won't open, lacks the file or can't be read is thrown away – a
    // broken part of the right size was kept before and failed the same way on every try
    let bad = |e: String| { let _ = std::fs::remove_file(&part); format!("{e} – the download was thrown away, try again") };
    match it.unpack {
        Unpack::No => { std::fs::rename(&part, &dest).map_err(|e| e.to_string())?; }
        Unpack::Pick(suffix, inner_sha) => {
            let tmp = dest.with_extension("unpacking");
            {
                let mut z = zip::ZipArchive::new(std::fs::File::open(&part).map_err(|e| e.to_string())?).map_err(|e| bad(e.to_string()))?;
                let idx = (0..z.len()).find(|&i| z.by_index(i).map(|e| e.name().replace('\\', "/").ends_with(suffix)).unwrap_or(false))
                    .ok_or_else(|| bad(format!("{suffix} wasn't in the download")))?;
                let mut e = z.by_index(idx).map_err(|e| bad(e.to_string()))?;
                let mut out = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
                if let Err(err) = std::io::copy(&mut e, &mut out) { drop(out); let _ = std::fs::remove_file(&tmp); return Err(bad(err.to_string())); }
            }
            if !inner_sha.is_empty() && !sha256_file(&tmp)?.eq_ignore_ascii_case(inner_sha) {
                let _ = std::fs::remove_file(&tmp); let _ = std::fs::remove_file(&part);
                return Err("the unpacked file didn't match its fingerprint – it was thrown away".into());
            }
            std::fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
            let _ = std::fs::remove_file(&part);
        }
    }
    log::info!("[models] {} – from {} – checked and in place", it.id, it.host);
    Ok(true)
}

fn sha256_file(p: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(p).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop { let n = f.read(&mut buf).map_err(|e| e.to_string())?; if n == 0 { break; } h.update(&buf[..n]); }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// The graphics card with the most memory of its own – name and that memory (bytes), from Windows (every brand)
pub fn gpu_dxgi() -> Option<(String, u64)> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
        let f: IDXGIFactory1 = CreateDXGIFactory1().ok()?;
        let mut best: Option<(String, u64)> = None;
        let mut i = 0;
        while let Ok(a) = f.EnumAdapters1(i) {
            i += 1;
            let Ok(d) = a.GetDesc1() else { continue };
            if d.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 { continue; }
            let name = String::from_utf16_lossy(&d.Description).trim_end_matches('\0').trim().to_string();
            let mem = d.DedicatedVideoMemory as u64;
            if best.as_ref().map(|b| mem > b.1).unwrap_or(true) { best = Some((name, mem)); }
        }
        return best;
    }
    #[allow(unreachable_code)]
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    /// A small server on this PC: connection k sends `how(k)` = (bytes at once, ms between, how many bytes before it breaks off)
    fn server(file: Vec<u8>, how: impl Fn(usize) -> (usize, u64, usize) + Send + Sync + 'static) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::io::{Read, Write};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/f", l.local_addr().unwrap());
        let n = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let (n2, file, how) = (n.clone(), std::sync::Arc::new(file), std::sync::Arc::new(how));
        std::thread::spawn(move || for s in l.incoming() {
            let (Ok(mut s), k, file, how) = (s, n2.fetch_add(1, Relaxed), file.clone(), how.clone()) else { return };
            std::thread::spawn(move || {
                let mut b = [0u8; 4096]; let m = s.read(&mut b).unwrap_or(0);
                let from = String::from_utf8_lossy(&b[..m]).to_lowercase().split("range: bytes=").nth(1).and_then(|x| x.split('-').next()?.parse::<usize>().ok()).unwrap_or(0);
                let _ = write!(s, "HTTP/1.1 {}\r\nAccept-Ranges: bytes\r\nContent-Length: {}\r\nContent-Range: bytes {from}-{}/{}\r\n\r\n", if from > 0 { "206 Partial Content" } else { "200 OK" }, file.len() - from, file.len() - 1, file.len());
                let (at_once, wait, end) = how(k);
                for c in file[from..].chunks(at_once).take(end / at_once.max(1)) { if s.write_all(c).is_err() { return; } std::thread::sleep(Duration::from_millis(wait)); }
            });
        });
        (url, n)
    }
    async fn get(file: &[u8], name: &str, how: impl Fn(usize) -> (usize, u64, usize) + Send + Sync + 'static) -> (Result<Option<u64>, String>, Vec<u8>, usize) {
        let (url, n) = server(file.to_vec(), how);
        let it = Item { id: "t", what: "", sub: "", maker: "", host: "here", page: "", license: "", license_url: "", url: Box::leak(url.into_boxed_str()), size: file.len() as u64, sha256: "", dest: "", unpack: Unpack::No, need: "" };
        let part = std::env::temp_dir().join(format!("steamytoy-pull-{name}-{}", std::process::id()));
        let _ = std::fs::remove_file(&part);
        let pace = Pace { slow: 3e6, look: Duration::from_millis(200), quiet: Duration::from_millis(500), rest: Duration::from_secs(30) };
        let r = tokio::time::timeout(Duration::from_secs(60), pull(&new_client().unwrap(), &it, &part, 0, &pace, &mut |_| {})).await.expect("it ends");
        let b = std::fs::read(&part).unwrap_or_default(); let _ = std::fs::remove_file(&part);
        (r, b, n.load(Relaxed))
    }
    #[tokio::test]
    async fn a_slow_connection_is_swapped_for_a_new_one() {
        let file: Vec<u8> = (0..6_000_000u32).map(|i| (i.wrapping_mul(2654435761) >> 13) as u8).collect();
        // the first three are slow (about 0.1 to 0.6 MB/s), the next one isn't
        let (r, b, n) = get(&file, "slow", |k| if k < 2 { (2000, 10, usize::MAX) } else { (1 << 20, 1, usize::MAX) }).await;
        assert_eq!(r, Ok(Some(file.len() as u64))); assert!(b == file, "every byte, in its place"); assert_eq!(n, 3);
        // it breaks off twice and goes quiet once: it goes on from there
        let (r, b, n) = get(&file, "breaks", |k| match k { 0 | 1 => (1 << 20, 1, 2 << 20), 2 => (1 << 19, 3000, usize::MAX), _ => (1 << 20, 1, usize::MAX) }).await;
        assert_eq!(r, Ok(Some(file.len() as u64))); assert!(b == file, "every byte, in its place"); assert!((3..=4).contains(&n), "{n}");
        // slow internet: a few tries, then it's left alone
        let small = &file[..700_000];
        let (r, b, n) = get(small, "always", |_| (4000, 10, usize::MAX)).await;
        assert_eq!(r, Ok(Some(small.len() as u64))); assert!(b == small); assert!((2..=5).contains(&n), "{n} connections");
        // nothing there
        let (r, _, n) = get(small, "dead", |_| (4000, 1, 0)).await;
        assert!(r.is_err() && n <= 5, "{r:?} {n}");
    }
    #[test]
    fn the_time_left_is_the_last_minutes() {
        let mut p = Progress { all_size: 10_000_000_000, ..Default::default() };
        let t = std::time::Instant::now();
        for s in 0..120u64 { p.all_got = if s < 60 { s * 1_000_000 } else { 60_000_000 + (s - 60) * 20_000_000 }; p.pace(t + Duration::from_secs(s)); }
        assert!((p.speed / 20e6 - 1.0).abs() < 0.05, "{}", p.speed);
        assert!((p.left / (8_760_000_000.0 / 20e6) - 1.0).abs() < 0.1, "{}", p.left);
    }
    /// dev check: what Windows says about the graphics card, and what's missing – cargo test --lib show_pc -- --ignored --nocapture
    #[test]
    #[ignore]
    fn show_pc() {
        println!("gpu: {:?}", super::gpu_dxgi());
        let l = super::list();
        println!("free {} GB, missing {} MB", l.free_bytes / 1_000_000_000, l.missing_bytes / 1_000_000);
        for r in l.rows { println!("{:12} here={}", r.id, r.here); }
    }
    #[test]
    fn every_model_names_its_maker_host_and_license() {
        for it in super::ITEMS.iter() {
            assert!(!it.maker.is_empty() && !it.host.is_empty() && !it.license.is_empty() && it.page.starts_with("https://"), "{}", it.id);
            assert!(it.url.starts_with("https://") && it.size > 0, "{}", it.id);
            assert!(!it.sha256.is_empty() || matches!(it.unpack, super::Unpack::Pick(_, s) if !s.is_empty()), "{} has no fingerprint", it.id);
        }
    }
}

#[cfg(test)]
mod ffmpeg_pin_tests {
    use super::*;
    /// bug hunt D10: FFmpeg is one pinned build with two fingerprints, not "whatever GitHub names today"
    #[test]
    fn ffmpeg_is_one_pinned_build() {
        let (url, size, sha) = ffmpeg_item();
        assert!(url.starts_with(&format!("https://github.com/{FFMPEG_REPO}/releases/download/autobuild-")) && url.ends_with(".zip"), "a fixed build's own address");
        assert!(!url.contains("/latest/") && url.contains("-win64-lgpl-") && !url.contains("shared"));
        assert!(url.contains(&format!("/ffmpeg-n{FFMPEG_TESTED_MAJOR}.")), "the major version steamytoy is tested with");
        assert!(size > 50_000_000);
        for h in [sha.as_str(), FFMPEG_EXE_SHA256] { assert!(h.len() == 64 && h.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()), "{h}"); }
        assert_ne!(sha, FFMPEG_EXE_SHA256);
    }
    /// the file on this PC against the pin: `STEAMY_FFMPEG_EXE=<…\ffmpeg.exe> cargo test --release --lib ffmpeg_on_this_pc -- --ignored`
    #[test]
    #[ignore]
    fn ffmpeg_on_this_pc_is_the_pinned_one() {
        let p = std::env::var("STEAMY_FFMPEG_EXE").expect("STEAMY_FFMPEG_EXE");
        assert_eq!(sha256_file(Path::new(&p)).unwrap(), FFMPEG_EXE_SHA256);
    }
}
