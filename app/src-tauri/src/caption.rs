//! steamygen Pro (the optional local AI): JoyCaption – an image model made to describe adult pictures honestly (Llama 3.1 8B +
//! SigLIP, "Beta One"; Meta's Llama 3.1 licence – private use) – run by llama.cpp's own server on the graphics card
//! (Vulkan). Pro starts the server only while it watches a video and stops it after. Every 2 s a frame goes in and a
//! list of tags comes out ("dancing, solo, nude, cowgirl position …"); steamygrind reads the scene from them.

use std::io::Write as _;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};

/// JoyCaption's folder (the model, its image part and llama.cpp's server) – in the first models folder that has it
pub fn dir() -> PathBuf { crate::watch::model_path("joycaption") }
fn exe() -> PathBuf { dir().join("llama").join("llama-server.exe") }
fn model() -> PathBuf { dir().join("joycaption-q8.gguf") }
fn mmproj() -> PathBuf { dir().join("mmproj-f16.gguf") }
pub fn available() -> bool { exe().is_file() && model().is_file() && mmproj().is_file() }

const PORT: u16 = 8741;

pub struct Server { child: Child }

/// how many pictures JoyCaption describes at once (each slot has its own 4096-token context, ~0.5 GB more each)
pub const SLOTS: usize = 2;

impl Server {
    /// start llama.cpp's server with JoyCaption and wait until it's ready (loading takes a few seconds)
    pub fn start() -> Result<Server, String> {
        if !available() { return Err("JoyCaption isn't set up".into()); }
        // a server left over from before (a crash, a closed window) would sit on ~10 GB of graphics memory: end it first
        end_leftovers();
        let mut cmd = Command::new(exe());
        cmd.arg("-m").arg(model()).arg("--mmproj").arg(mmproj())
            .args(["--host", "127.0.0.1", "--port", &PORT.to_string(), "-ngl", "99", "-c", &(4096 * SLOTS).to_string(), "--parallel", &SLOTS.to_string(), "--no-webui"])
            .current_dir(dir().join("llama")).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
        let child = cmd.spawn().map_err(|e| format!("JoyCaption's server didn't start: {e}"))?;
        let mut s = Server { child };
        let t0 = std::time::Instant::now();
        loop {
            if let Ok(Some(st)) = s.child.try_wait() { return Err(format!("JoyCaption's server stopped ({st})")); }
            if get("/health").is_some_and(|b| b.contains("ok")) { return Ok(s); }
            if t0.elapsed().as_secs() > 180 { return Err("JoyCaption's server didn't get ready".into()); }
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
    }

    /// one frame (RGB, w×h) → its tags, lower case ("dancing, solo, nude")
    pub fn tags(&self, rgb: &[u8], w: usize, h: usize) -> Result<String, String> {
        let png = png_bytes(rgb, w, h)?;
        use base64::Engine as _;
        let b64 = base64::engine::general_purpose::STANDARD.encode(png);
        // (1.6.0: always the same start number – before, the same picture was "nude" one time and "topless" the next, and the
        // same video got another script)
        let body = serde_json::json!({
            "messages": [
                { "role": "system", "content": "You are a helpful image captioner." },
                { "role": "user", "content": [
                    { "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{b64}") } },
                    { "type": "text", "text": "Write a list of Booru-like tags for this image." }
                ] }
            ],
            "temperature": 0.4, "seed": 34, "max_tokens": 160, "stream": false
        });
        let v = post("/v1/chat/completions", &body.to_string()).ok_or("JoyCaption didn't answer")?;
        let j: serde_json::Value = serde_json::from_str(&v).map_err(|e| e.to_string())?;
        Ok(j["choices"][0]["message"]["content"].as_str().unwrap_or("").to_lowercase())
    }
}

impl Drop for Server {
    // our own helper program: it stops with the watching – the whole process tree, so nothing keeps graphics memory
    fn drop(&mut self) {
        let mut k = Command::new("taskkill");
        k.args(["/PID", &self.child.id().to_string(), "/T", "/F"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; k.creation_flags(0x0800_0000); }
        let _ = k.status();
        let _ = self.child.kill(); let _ = self.child.wait();
        end_leftovers();
    }
}

/// End every llama-server.exe that runs from steamytoy Pro's own JoyCaption folder (and only those).
pub fn end_leftovers() {
    let d = dir().join("llama").to_string_lossy().replace('\'', "''");
    let ps = format!("Get-CimInstance Win32_Process -Filter \"Name='llama-server.exe'\" | Where-Object {{ $_.ExecutablePath -like '{d}\\*' }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}");
    let mut c = Command::new("powershell");
    c.args(["-NoProfile", "-NonInteractive", "-Command", &ps]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    let _ = c.status();
}

/// a tiny HTTP client for the local server (no extra crate, no async needed here)
fn request(method: &str, path: &str, body: Option<&str>) -> Option<String> {
    use std::io::Read;
    let mut s = std::net::TcpStream::connect(("127.0.0.1", PORT)).ok()?;
    s.set_read_timeout(Some(std::time::Duration::from_secs(120))).ok()?;
    let b = body.unwrap_or("");
    let req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}", b.len());
    s.write_all(req.as_bytes()).ok()?;
    let mut out = Vec::new();
    s.read_to_end(&mut out).ok()?;
    let text = String::from_utf8_lossy(&out).to_string();
    let (head, rest) = text.split_once("\r\n\r\n")?;
    if !head.starts_with("HTTP/1.1 200") { return None; }
    // chunked bodies: put the pieces together
    if head.to_lowercase().contains("transfer-encoding: chunked") {
        let mut body = String::new(); let mut r = rest;
        while let Some((len, more)) = r.split_once("\r\n") {
            let n = usize::from_str_radix(len.trim(), 16).ok()?;
            if n == 0 { break; }
            body.push_str(more.get(..n)?); r = more.get(n + 2..).unwrap_or("");
        }
        return Some(body);
    }
    Some(rest.to_string())
}
fn get(path: &str) -> Option<String> { request("GET", path, None) }
fn post(path: &str, body: &str) -> Option<String> { request("POST", path, Some(body)) }

fn png_bytes(rgb: &[u8], w: usize, h: usize) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w as u32, h as u32);
        enc.set_color(png::ColorType::Rgb); enc.set_depth(png::BitDepth::Eight);
        let mut wr = enc.write_header().map_err(|e| e.to_string())?;
        wr.write_image_data(rgb).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

/// a frame, longest side `long` (for the model – it looks at ~384 px anyway)
pub fn shrink(f: &[u8], fw: usize, fh: usize, long: usize) -> (Vec<u8>, usize, usize) {
    let r = (long as f64 / fw.max(fh) as f64).min(1.0);
    let (w, h) = (((fw as f64 * r) as usize).max(1), ((fh as f64 * r) as usize).max(1));
    let mut o = vec![0u8; w * h * 3];
    for y in 0..h { for x in 0..w {
        let (sx, sy) = ((((x as f64 + 0.5) / r) as usize).min(fw - 1), (((y as f64 + 0.5) / r) as usize).min(fh - 1));
        o[(y * w + x) * 3..(y * w + x) * 3 + 3].copy_from_slice(&f[(sy * fw + sx) * 3..(sy * fw + sx) * 3 + 3]);
    } }
    (o, w, h)
}

/// the tags one by one ("black hair", "topless" …)
fn tag_list(tags: &str) -> Vec<String> {
    tags.split([',', '\n']).map(|t| t.trim().trim_end_matches('.').to_lowercase()).filter(|t| !t.is_empty()).collect()
}
/// a whole word inside a tag ("sex" isn't in "sexy", "cum" isn't in "cucumber")
fn word_in(t: &str, w: &str) -> bool { t.split(|c: char| !c.is_alphanumeric()).any(|x| x == w) }

/// The tags → the scene, in steamygrind's words ("" = nothing it knows). The most explicit wins.
pub fn act_of(tags: &str) -> &'static str {
    let tl = tag_list(tags);
    let word = |ws: &[&str]| tl.iter().any(|t| ws.iter().any(|w| word_in(t, w)));
    let phrase = |ps: &[&str]| tl.iter().any(|t| ps.iter().any(|p| t.contains(p)));
    if word(&["cum", "cumshot", "ejaculation", "orgasm", "creampie", "facial", "squirting"]) { return "finish"; }
    if word(&["fellatio", "blowjob", "deepthroat", "irrumatio"]) || phrase(&["oral sex"]) { return "oral"; }
    if word(&["doggystyle"]) || phrase(&["doggy style", "prone bone", "sex from behind"]) { return "doggy"; }
    if phrase(&["cowgirl", "girl on top", "straddling"]) { return "ride"; }
    if word(&["missionary"]) { return "missionary"; }
    if word(&["handjob"]) || phrase(&["hand job"]) { return "hand"; }
    if word(&["masturbation", "masturbating", "fingering", "dildo", "vibrator"]) { return "solo"; }
    if tl.iter().any(|t| t == "sex" || t == "having sex") || word(&["penetration", "vaginal", "anal"]) { return "sex"; }
    if word(&["dancing", "dance", "twerking"]) { return "dance"; }
    if word(&["undressing", "stripping"]) || phrase(&["taking off", "pulling down", "lifting shirt"]) { return "undress"; }
    if word(&["kissing", "kiss"]) { return "kiss"; }
    ""
}

/// The tags → how much she wears ("nude", "topless", "lingerie", "" = dressed or unclear)
pub fn wear_of(tags: &str) -> &'static str {
    let tl = tag_list(tags);
    let word = |ws: &[&str]| tl.iter().any(|t| ws.iter().any(|w| word_in(t, w)));
    let phrase = |ps: &[&str]| tl.iter().any(|t| ps.iter().any(|p| t.contains(p)));
    if word(&["naked"]) || tl.iter().any(|t| matches!(t.as_str(), "nude" | "completely nude" | "fully nude" | "nude woman" | "nude female" | "nude man")) { return "nude"; }
    if word(&["topless", "bottomless", "nipples", "pussy", "vagina", "penis"]) || phrase(&["exposed breasts", "bare breasts", "exposed buttocks", "visible buttocks", "bare buttocks"]) { return "topless"; }
    if word(&["lingerie", "underwear", "panties", "thong", "bra", "bikini"]) { return "lingerie"; }
    ""
}

#[cfg(test)]
mod tests {
    #[test]
    fn tags_become_a_scene() {
        assert_eq!(super::act_of("1girl, solo, dancing, nude"), "dance");
        assert_eq!(super::act_of("1girl, 1boy, cowgirl position, sex, vaginal"), "ride");
        assert_eq!(super::act_of("fellatio, penis"), "oral");
        assert_eq!(super::act_of("cum on body, cowgirl"), "finish");
        assert_eq!(super::act_of("1girl, standing, smile"), "");
        assert_eq!(super::act_of("woman, sexy, intimate"), "", "sexy isn't sex");
        assert_eq!(super::wear_of("woman, nude lipstick, black bra"), "lingerie");
        assert_eq!(super::wear_of("woman, topless, black skirt"), "topless");
    }
}
