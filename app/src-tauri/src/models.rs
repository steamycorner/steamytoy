//! steamygen Pro's AI models (1.0.1): what Pro needs, **from where** – every file from its maker's own page (user's
//! pick "A · from the makers": "It also needs to be very clear where the models are coming from … No shady thoughts
//! should come over the user") – and the download: in the background, picking up where it stopped, every file checked
//! against its SHA-256 fingerprint before it's used, zips unpacked. Everything goes to steamytoy's own models folder
//! (%APPDATA%\steamytoy\models); nothing is ever uploaded.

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
    /// a zip: unpack everything into `dest` (a folder)
    All,
}

#[derive(Clone, Copy)]
pub struct Item {
    pub id: &'static str,
    /// what it's for, in plain words – one row in Pro's window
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
    /// where it ends up (relative to the models folder); a folder for Unpack::All
    pub dest: &'static str,
    pub unpack: Unpack,
    /// "core" = Pro needs it · "extra" = a part Pro can do without (it says so)
    pub need: &'static str,
}

/// Every file, checked byte for byte against the ones steamygen Pro was built and tested with (2026-12-01).
pub const ITEMS: &[Item] = &[
    Item { id: "pose", what: "Body pose", sub: "where the people are and their hips",
        maker: "OpenMMLab (RTMO-L, MMPose)", host: "download.openmmlab.com", page: "https://github.com/open-mmlab/mmpose/tree/main/projects/rtmo",
        license: "Apache-2.0", license_url: "https://github.com/open-mmlab/mmpose/blob/main/LICENSE",
        url: "https://download.openmmlab.com/mmpose/v1/projects/rtmo/onnx_sdk/rtmo-l_16xb16-600e_body7-640x640-b37118ce_20231211.zip",
        size: 163_241_029, sha256: "", dest: "rtmo-l.onnx",
        unpack: Unpack::Pick("end2end.onnx", "090096ca90f29163cc4f67137dcc0cd4b2ee95ea0af11764fbfda88dd2ae1140"), need: "core" },
    Item { id: "nude", what: "What's shown", sub: "uncovered body parts",
        maker: "notAI-tech (NudeNet 640m)", host: "github.com", page: "https://github.com/notAI-tech/NudeNet",
        license: "AGPL-3.0", license_url: "https://github.com/notAI-tech/NudeNet/blob/v3/LICENSE",
        // (1.3.10) GitHub sends the plain release link to its login page now (a 45 KB web page came back) – the
        // API's asset link still gives the file without an account: 640m.onnx = asset 176832019
        url: "https://api.github.com/repos/notAI-tech/NudeNet/releases/assets/176832019",
        size: 103_538_690, sha256: "04fe3d77980780c1f8297dc6d7f942fd5b3abe6942a188f742a85241e4f634eb", dest: "nudenet-640m.onnx", unpack: Unpack::No, need: "core" },
    Item { id: "nude-small", what: "What's shown (live view)", sub: "the AI view's boxes on the video",
        maker: "notAI-tech (NudeNet 320n)", host: "github.com", page: "https://github.com/notAI-tech/NudeNet",
        license: "AGPL-3.0", license_url: "https://github.com/notAI-tech/NudeNet/blob/v3/LICENSE",
        url: "https://api.github.com/repos/notAI-tech/NudeNet/releases/assets/176831997",   // 320n.onnx (see above)
        size: 12_150_158, sha256: "c15d8273adad2d0a92f014cc69ab2d6c311a06777a55545f2c4eb46f51911f0f", dest: "nudenet-320n.onnx", unpack: Unpack::No, need: "core" },
    Item { id: "palm", what: "Hands", sub: "finds the hands",
        maker: "Google (MediaPipe) – ONNX by OpenCV", host: "huggingface.co", page: "https://huggingface.co/opencv/palm_detection_mediapipe",
        license: "Apache-2.0", license_url: "https://huggingface.co/opencv/palm_detection_mediapipe/blob/main/LICENSE",
        url: "https://huggingface.co/opencv/palm_detection_mediapipe/resolve/main/palm_detection_mediapipe_2023feb.onnx",
        size: 3_905_734, sha256: "78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c", dest: "hands/palm_detection_mediapipe_2023feb.onnx", unpack: Unpack::No, need: "extra" },
    Item { id: "handpose", what: "Fingers", sub: "follows 21 points on each hand",
        maker: "Google (MediaPipe) – ONNX by OpenCV", host: "huggingface.co", page: "https://huggingface.co/opencv/handpose_estimation_mediapipe",
        license: "Apache-2.0", license_url: "https://huggingface.co/opencv/handpose_estimation_mediapipe/blob/main/LICENSE",
        url: "https://huggingface.co/opencv/handpose_estimation_mediapipe/resolve/main/handpose_estimation_mediapipe_2023feb.onnx",
        size: 4_099_621, sha256: "db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c", dest: "hands/handpose_estimation_mediapipe_2023feb.onnx", unpack: Unpack::No, need: "extra" },
    Item { id: "cotracker", what: "Bodies' movement", sub: "follows 64 points on the bodies",
        maker: "Meta AI (CoTracker3) – exported for steamytoy by steamycorner", host: "github.com/steamycorner", page: "https://github.com/facebookresearch/co-tracker",
        license: "CC-BY-NC 4.0", license_url: "https://github.com/facebookresearch/co-tracker/blob/main/LICENSE.md",
        url: "https://github.com/steamycorner/steamytoy/releases/download/ai-models-1/cotracker3_w16_p64_o17.onnx",
        size: 109_181_645, sha256: "f178362faac5ec53c4e088cdcdda6f77bffdb2eb439db895ac32bed9e3abeda9", dest: "cotracker/cotracker3_w16_p64_o17.onnx", unpack: Unpack::No, need: "extra" },
    Item { id: "beat", what: "The beat", sub: "beats and bars in the music",
        maker: "JKU Linz (Beat This!) – ONNX by musetric", host: "huggingface.co", page: "https://huggingface.co/musetric/beat-this-onnx",
        license: "MIT", license_url: "https://github.com/CPJKU/beat_this/blob/main/LICENSE",
        url: "https://huggingface.co/musetric/beat-this-onnx/resolve/main/beat_this.onnx",
        size: 190_649_026, sha256: "1337dc6c21257ed6b803418efc320df42b5d8eb296ef16648ef60457cd4b9e55", dest: "beat-this/beat_this.onnx", unpack: Unpack::No, need: "extra" },
    Item { id: "beat-mel", what: "The beat (its sound filter)", sub: "",
        maker: "JKU Linz (Beat This!) – ONNX by musetric", host: "huggingface.co", page: "https://huggingface.co/musetric/beat-this-onnx",
        license: "MIT", license_url: "https://github.com/CPJKU/beat_this/blob/main/LICENSE",
        url: "https://huggingface.co/musetric/beat-this-onnx/resolve/main/mel-filterbank.bin",
        size: 262_656, sha256: "1ee975d96f44ccf2c3bfe37825c1c1f0b089f5703c7a12a84b1f0a3bce004533", dest: "beat-this/mel-filterbank.bin", unpack: Unpack::No, need: "extra" },
    Item { id: "depth", what: "Distance (POV)", sub: "how near the bodies come",
        maker: "Depth Anything V2 Small – ONNX by onnx-community", host: "huggingface.co", page: "https://huggingface.co/onnx-community/depth-anything-v2-small",
        license: "Apache-2.0", license_url: "https://huggingface.co/depth-anything/Depth-Anything-V2-Small",
        url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx",
        size: 99_060_839, sha256: "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c", dest: "depth/depth-anything-v2-small.onnx", unpack: Unpack::No, need: "extra" },
    Item { id: "caption", what: "Scene words", sub: "oral, sex, dancing, what she wears",
        maker: "fancyfeast (JoyCaption Beta One, Llama 3.1 based) – GGUF by mradermacher", host: "huggingface.co", page: "https://huggingface.co/fancyfeast/llama-joycaption-beta-one-hf-llava",
        license: "Llama 3.1 Community License", license_url: "https://www.llama.com/llama3_1/license/",
        url: "https://huggingface.co/mradermacher/llama-joycaption-beta-one-hf-llava-GGUF/resolve/main/llama-joycaption-beta-one-hf-llava.Q8_0.gguf",
        size: 8_540_773_024, sha256: "7dde03037091224d9765692663734b54016d00790434816dc6d151eb08443ed5", dest: "joycaption/joycaption-q8.gguf", unpack: Unpack::No, need: "extra" },
    Item { id: "caption-eye", what: "Scene words (its image part)", sub: "",
        maker: "fancyfeast (JoyCaption Beta One) – GGUF by concedo", host: "huggingface.co", page: "https://huggingface.co/concedo/llama-joycaption-beta-one-hf-llava-mmproj-gguf",
        license: "Llama 3.1 Community License", license_url: "https://www.llama.com/llama3_1/license/",
        url: "https://huggingface.co/concedo/llama-joycaption-beta-one-hf-llava-mmproj-gguf/resolve/main/llama-joycaption-beta-one-llava-mmproj-model-f16.gguf",
        size: 877_771_808, sha256: "94002cb5c354c7c9e538e64f37d593db9eceeca2e94573bae6cd3b2bd8bb1952", dest: "joycaption/mmproj-f16.gguf", unpack: Unpack::No, need: "extra" },
    Item { id: "llama", what: "Runs the scene model", sub: "llama.cpp, on your graphics card (Vulkan)",
        maker: "ggml.org (llama.cpp b12859)", host: "github.com", page: "https://github.com/ggml-org/llama.cpp",
        license: "MIT", license_url: "https://github.com/ggml-org/llama.cpp/blob/master/LICENSE",
        url: "https://github.com/ggml-org/llama.cpp/releases/download/b12859/llama-b12859-bin-win-vulkan-x64.zip",
        size: 39_436_629, sha256: "e62e0150c1ff7120edc891e47b496b1df34d10fc351d81b811ef7ef02c82d3a0", dest: "joycaption/llama", unpack: Unpack::All, need: "extra" },
];

/// 1.3.19 – the Upscale ×2 model: its own download (not part of Pro's), shown with its maker and license first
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
/// the model for a steamy4k look
pub fn upscale_item(look: &str) -> Item { match look { "sharp" => UPSCALE_SHARP, "clean" => UPSCALE_CLEAN, _ => UPSCALE } }

/// FFmpeg reads the video's frames. Its builds change every day, so it's looked up at download time: the newest
/// release of BtbN's FFmpeg builds on GitHub, its LGPL build, checked against the fingerprint GitHub publishes for it.
pub const FFMPEG_TESTED_MAJOR: u32 = 8;   // (1.4.6) the FFmpeg major version steamytoy is tested with
pub const FFMPEG_REPO: &str = "FFmpeg-Builds/FFmpeg-Builds";   // (1.4.6: BtbN/FFmpeg-Builds was renamed – the old name only redirected)

fn dir() -> PathBuf { crate::store::data_dir().join("models") }

/// Is the model there (in any of the models folders, at its size)? Unpacked ones: the file / folder exists.
fn present(it: &Item) -> bool {
    let p = crate::watch::model_path(it.dest);
    match it.unpack {
        Unpack::No => std::fs::metadata(&p).map(|m| m.len() == it.size).unwrap_or(false),
        Unpack::Pick(..) => p.is_file(),
        Unpack::All => p.join("llama-server.exe").is_file(),
    }
}
/// 1.4.11 – everything Pro needs is on this PC (the core models and FFmpeg) – then Pro counts as set up, whatever the
/// window remembers (its memory was emptied: Pro's window asked again although everything was here)
pub fn ready() -> bool { ITEMS.iter().filter(|it| it.need == "core").all(present) && ffmpeg_present() }
fn ffmpeg_present() -> bool { crate::goblin::find(&crate::store::data_dir()).1.is_some() }

#[derive(Serialize)]
pub struct Row {
    id: &'static str, what: &'static str, sub: &'static str, maker: &'static str, host: &'static str, page: &'static str,
    license: &'static str, license_url: &'static str, url: &'static str, size: u64, need: &'static str, here: bool,
}
#[derive(Serialize)]
pub struct List { rows: Vec<Row>, ffmpeg_here: bool, dir: String, free_bytes: u64, missing_bytes: u64 }

pub fn list() -> List {
    let rows: Vec<Row> = ITEMS.iter().map(|it| Row { id: it.id, what: it.what, sub: it.sub, maker: it.maker, host: it.host, page: it.page,
        license: it.license, license_url: it.license_url, url: it.url, size: it.size, need: it.need, here: present(it) }).collect();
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
    /// "running" · "done" · "stopped" · "error"
    state: String,
    /// ids finished and checked
    done: Vec<String>,
    /// what went wrong (one file – the others still come)
    errors: Vec<(String, String)>,
}

pub fn stop() { STOP.store(true, Relaxed); }
pub fn running() -> bool { RUNNING.load(Relaxed) }

/// Fetch everything that's missing, one file after the other. Progress goes out as "pro-models" events.
pub async fn download(app: AppHandle) -> Result<(), String> { download_items(app, ITEMS, "pro-models").await }
/// 1.3.19 – the Upscale ×2 model (and FFmpeg, if it isn't there): progress as "upscale-models" events
pub async fn download_upscale(app: AppHandle, look: &str) -> Result<(), String> { download_items(app, &[upscale_item(look)], "upscale-models").await }
async fn download_items(app: AppHandle, items: &[Item], ev: &str) -> Result<(), String> {
    if RUNNING.swap(true, Relaxed) { return Err("already downloading".into()); }
    STOP.store(false, Relaxed);
    let r = run(&app, items, ev).await;
    RUNNING.store(false, Relaxed);
    r
}

async fn run(app: &AppHandle, items: &[Item], ev: &str) -> Result<(), String> {
    let client = reqwest::Client::builder().user_agent("steamytoy (model download)").build().map_err(|e| e.to_string())?;
    let d = dir(); std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let mut todo: Vec<Item> = items.iter().filter(|it| !present(it)).copied().collect();
    // FFmpeg: the newest LGPL build (looked up now)
    let mut p = Progress { state: "running".into(), ..Default::default() };
    // (1.4.6) a lookup that fails is said – it ended as "done" without FFmpeg and without a word
    let ff = if ffmpeg_present() { None } else {
        match ffmpeg_item(&client).await { Ok(f) => Some(f), Err(e) => { p.errors.push(("ffmpeg".into(), format!("couldn't look up FFmpeg on GitHub: {e}"))); None } }
    };
    p.all_size = todo.iter().map(|i| i.size).sum::<u64>() + ff.as_ref().map(|f| f.1).unwrap_or(0);
    let _ = app.emit(ev, &p);
    if let Some((url, size, sha)) = ff.clone() {
        // (FFmpeg after the models – the same steps, a dynamic address)
        todo.push(Item { id: "ffmpeg", what: "Reads the video", sub: "", maker: "FFmpeg – build by BtbN", host: "github.com", page: "https://github.com/FFmpeg-Builds/FFmpeg-Builds",
            license: "LGPL-2.1", license_url: "https://ffmpeg.org/legal.html", url: Box::leak(url.into_boxed_str()), size, sha256: Box::leak(sha.into_boxed_str()),
            dest: "ffmpeg/ffmpeg.exe", unpack: Unpack::Pick("bin/ffmpeg.exe", ""), need: "core" });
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

/// The newest LGPL win64 build of BtbN's FFmpeg-Builds: (url, size, sha256) from GitHub's own record of the file
async fn ffmpeg_item(client: &reqwest::Client) -> Result<(String, u64, String), String> {
    // (1.4.6, from the download check) GitHub's answer is checked (a 403 for too many requests was read as "no build"),
    // and of the LGPL win64 release builds the newest of the tested major version is taken
    let j: serde_json::Value = client.get(format!("https://api.github.com/repos/{FFMPEG_REPO}/releases/latest")).send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())?
        .json().await.map_err(|e| e.to_string())?;
    let ver = |n: &str| -> (u32, u32) {
        let v = n.trim_start_matches("ffmpeg-n"); let v = v.split('-').next().unwrap_or("");
        let mut it = v.split('.').map(|x| x.parse::<u32>().unwrap_or(0)); (it.next().unwrap_or(0), it.next().unwrap_or(0))
    };
    let best = j["assets"].as_array().cloned().unwrap_or_default().into_iter()
        .filter(|a| { let n = a["name"].as_str().unwrap_or(""); n.starts_with("ffmpeg-n") && n.contains("-win64-lgpl-") && n.ends_with(".zip") && !n.contains("shared") })
        // the newest of the major version steamytoy is tested with (8) – a newer major one only when there's none
        .max_by_key(|a| { let (ma, mi) = ver(a["name"].as_str().unwrap_or("")); (ma <= FFMPEG_TESTED_MAJOR, ma, mi) });
    let Some(a) = best else { return Err("no FFmpeg build found".into()) };
    let sha = a["digest"].as_str().unwrap_or("").trim_start_matches("sha256:").to_string();
    Ok((a["browser_download_url"].as_str().unwrap_or("").to_string(), a["size"].as_u64().unwrap_or(0), sha))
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
        let mut req = client.get(it.url);
        // GitHub's API asset links give the file only when asked for it as a file
        if it.url.starts_with("https://api.github.com/") { req = req.header(reqwest::header::ACCEPT, "application/octet-stream"); }
        if have > 0 { req = req.header(reqwest::header::RANGE, format!("bytes={have}-")); }
        let mut resp = req.send().await.map_err(|e| format!("couldn't reach {}: {e}", it.host))?;
        if !resp.status().is_success() { return Err(format!("{} answered {}", it.host, resp.status())); }
        // a web page instead of the file (a login or error page) – say so, and keep nothing of it
        if resp.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).is_some_and(|t| t.starts_with("text/html")) {
            let _ = std::fs::remove_file(&part);
            return Err(format!("{} sent a web page instead of the file (moved, or a login is needed)", it.host));
        }
        if have > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT { have = 0; }   // no resume there: from the start
        let mut f = std::fs::OpenOptions::new().create(true).write(true).append(have > 0).truncate(have == 0).open(&part).map_err(|e| e.to_string())?;
        let (mut got, t0) = (have, std::time::Instant::now());
        let (mut last_emit, mut since) = (std::time::Instant::now(), have);
        while let Some(chunk) = resp.chunk().await.map_err(|e| format!("the download broke off: {e}"))? {
            if STOP.load(Relaxed) { return Ok(false); }
            f.write_all(&chunk).map_err(|e| e.to_string())?;
            got += chunk.len() as u64;
            if last_emit.elapsed().as_millis() >= 250 {
                let dt = last_emit.elapsed().as_secs_f64();
                p.speed = 0.7 * p.speed + 0.3 * ((got - since) as f64 / dt.max(1e-3));
                p.got = got; p.all_got = before + got;
                let _ = app.emit(ev, &*p);
                last_emit = std::time::Instant::now(); since = got;
            }
        }
        f.flush().map_err(|e| e.to_string())?;
        let _ = t0;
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
        Unpack::All => {
            unpack_all(&part, &dest).map_err(|(e, broken)| if broken { bad(e) } else { e })?;
            let _ = std::fs::remove_file(&part);
        }
    }
    log::info!("[models] {} – from {} – checked and in place", it.id, it.host);
    Ok(true)
}

/// A whole zip into the folder `dest`. (1.17.0: into a folder next to it first, which gets the name only when everything is out –
/// stopped halfway, e.g. by a full disk, it counted as there.) The error says whether the zip itself is broken.
fn unpack_all(zip: &Path, dest: &Path) -> Result<(), (String, bool)> {
    let (disk, broken) = (|e: std::io::Error| (e.to_string(), false), |e: zip::result::ZipError| (e.to_string(), true));
    let tmp = dest.with_extension("unpacking");
    let _ = std::fs::remove_dir_all(&tmp);
    let r = (|| {
        std::fs::create_dir_all(&tmp).map_err(disk)?;
        let mut z = zip::ZipArchive::new(std::fs::File::open(zip).map_err(disk)?).map_err(broken)?;
        for i in 0..z.len() {
            let mut e = z.by_index(i).map_err(broken)?;
            let Some(rel) = e.enclosed_name() else { continue };   // (never outside the folder)
            let out = tmp.join(rel);
            if e.is_dir() { std::fs::create_dir_all(&out).map_err(disk)?; continue; }
            if let Some(op) = out.parent() { std::fs::create_dir_all(op).map_err(disk)?; }
            let mut f = std::fs::File::create(&out).map_err(disk)?;
            let mut buf = vec![0u8; 1 << 16];
            loop {
                let n = e.read(&mut buf).map_err(|e| (e.to_string(), true))?;
                if n == 0 { break; }
                f.write_all(&buf[..n]).map_err(disk)?;
            }
        }
        if dest.exists() { std::fs::remove_dir_all(dest).map_err(disk)?; }
        std::fs::rename(&tmp, dest).map_err(disk)
    })();
    if r.is_err() { let _ = std::fs::remove_dir_all(&tmp); }
    r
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
    #[test]
    fn a_zip_is_there_whole_or_not_at_all() {
        use std::io::Write;
        let d = std::env::temp_dir().join(format!("steamytoy-zip-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (zip, dest) = (d.join("a.zip"), d.join("llama"));
        let mut w = zip::ZipWriter::new(std::fs::File::create(&zip).unwrap());
        let o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        w.start_file("llama-server.exe", o).unwrap(); w.write_all(b"first").unwrap();
        w.start_file("lib/ggml.dll", o).unwrap(); w.write_all(b"0123456789abcdef").unwrap();
        w.finish().unwrap();
        super::unpack_all(&zip, &dest).unwrap();
        assert_eq!(std::fs::read(dest.join("lib/ggml.dll")).unwrap(), b"0123456789abcdef");
        // the second file is broken: nothing counts as there, and nothing is left over
        std::fs::remove_dir_all(&dest).unwrap();
        let mut b = std::fs::read(&zip).unwrap(); let at = b.windows(4).position(|w| w == b"0123").unwrap(); b[at] = b'x'; std::fs::write(&zip, b).unwrap();
        assert!(super::unpack_all(&zip, &dest).unwrap_err().1);
        assert!(!dest.exists() && !dest.with_extension("unpacking").exists());
        let _ = std::fs::remove_dir_all(&d);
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
        for it in super::ITEMS {
            assert!(!it.maker.is_empty() && !it.host.is_empty() && !it.license.is_empty() && it.page.starts_with("https://"), "{}", it.id);
            assert!(it.url.starts_with("https://") && it.size > 0, "{}", it.id);
            assert!(!it.sha256.is_empty() || matches!(it.unpack, super::Unpack::Pick(_, s) if !s.is_empty()), "{} has no fingerprint", it.id);
        }
    }
}
