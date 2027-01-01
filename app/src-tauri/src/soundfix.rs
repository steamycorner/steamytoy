//! 1.117.7 – sound the player can't play (the user, 2026-12-15: "Yes"): steamytoy's window is Chromium
//! (WebView2), and Chromium has no decoder for AC-3, E-AC-3, DTS or TrueHD. Such a clip plays silent, although Beat reads its
//! sound fine (FFmpeg). The player warns (the user: "if it is too much work, just make a warning sign thats it").
use std::path::Path;

/// the sound kinds the window can't play
const NOT_HERE: [&str; 5] = ["ac3", "eac3", "dts", "truehd", "mlp"];

fn quiet(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    cmd.stdin(std::process::Stdio::null())
}

/// The first sound track's kind as FFmpeg names it ("ac3", "aac" …), "" = no sound
pub fn codec(ff: &Path, video: &Path) -> String {
    let out = quiet(std::process::Command::new(ff).args(["-hide_banner", "-nostdin", "-i"]).arg(video)).output();
    let text = out.map(|o| String::from_utf8_lossy(&o.stderr).into_owned()).unwrap_or_default();
    text.lines().find_map(|l| l.split_once("Audio: ").map(|(_, r)| r.split([',', ' ', '(']).next().unwrap_or("").to_lowercase())).unwrap_or_default()
}

/// "" = it plays here; else the kind that doesn't
pub fn check(ff: &Path, video: &Path) -> String {
    let c = codec(ff, video);
    if NOT_HERE.contains(&c.as_str()) { c } else { String::new() }
}
