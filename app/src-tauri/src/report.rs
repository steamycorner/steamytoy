//! 1.8.0 (Road No21) – the problem report: version, Windows, graphics card, Bluetooth adapter, toy and the last log lines as
//! text. The window shows all of it in a box you can change, and it only goes to the clipboard. Nothing is sent.
//! The log file itself is not for showing around (video names, folders, every Bluetooth device nearby), so only lines of the
//! parts below go in, and those are cleaned again.
use std::path::Path;

/// The parts whose lines never are about a video or a folder
const PARTS: [&str; 6] = ["[settings]", "[toy]", "[models]", "[update]", "[changes]", "[boxes]"];
/// A line with a file's name in it doesn't go in at all
const FILES: [&str; 17] = [".mp4", ".mkv", ".webm", ".mov", ".avi", ".wmv", ".m4v", ".gif", ".mp3", ".wav", ".funscript", ".steamyscript", ".steamystyle", ".jpg", ".png", ".webp", ".library"];
const LINES: usize = 60;

/// Paths, MAC addresses, email addresses and the names of the PC and its user → "…"
/// (bug hunt D17, the user's yes 2026-12-22) how a file is named in the log: its kind and how long its name is, never the name or
/// the folder ("a .funscript file, name of 31 letters"). The log file itself then holds no paths or clip names from these lines
pub fn shy(p: impl AsRef<Path>) -> String {
    let p = p.as_ref();
    let ext = p.extension().map(|e| format!(".{} ", e.to_string_lossy().to_lowercase())).unwrap_or_default();
    format!("a {ext}file, name of {} letters", p.file_stem().map_or(0, |s| s.to_string_lossy().chars().count()))
}

pub fn clean(line: &str, names: &[String]) -> String {
    let c: Vec<char> = line.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    let word = |x: char| x.is_alphanumeric();
    while i < c.len() {
        let start = i == 0 || !word(c[i - 1]);
        // C:\…, C:/…, \\PC\…, file://… – to the closing quote when there is one before it, else to the end (names have spaces)
        let drive = start && c[i].is_ascii_alphabetic() && c.get(i + 1) == Some(&':') && matches!(c.get(i + 2), Some('\\') | Some('/')) && !(c.get(i + 2) == Some(&'/') && c.get(i + 3) == Some(&'/'));
        let net = c[i] == '\\' && c.get(i + 1) == Some(&'\\');
        let file = c[i..].iter().take(7).collect::<String>().eq_ignore_ascii_case("file://");
        if drive || net || file {
            out.push_str("(a path)");
            let close = i.checked_sub(1).and_then(|k| match c[k] { '"' => Some('"'), '“' => Some('”'), '\'' => Some('\''), '`' => Some('`'), _ => None });
            match close.and_then(|q| c[i..].iter().position(|&x| x == q)) { Some(n) => { i += n; continue; } None => return out }
        }
        // AA:BB:CC:DD:EE:FF
        if start && c.len() >= i + 17 && (0..17).all(|k| if k % 3 == 2 { matches!(c[i + k], ':' | '-') } else { c[i + k].is_ascii_hexdigit() }) && c.get(i + 17).is_none_or(|x| !word(*x)) {
            out.push_str("(an address)"); i += 17; continue;
        }
        out.push(c[i]); i += 1;
    }
    // an email address
    let mut out = out.split(' ').map(|w| if w.contains('@') && w.contains('.') { "(an email)" } else { w }).collect::<Vec<_>>().join(" ");
    for n in names {
        // (short ones like "PC" would hit half of every line)
        if n.chars().count() < 3 { continue; }
        let (lo, nl) = (out.to_lowercase(), n.to_lowercase());
        if lo.len() != out.len() { continue; }
        let (mut s, mut at) = (String::new(), 0);
        while let Some(k) = lo[at..].find(&nl) {
            if !out.is_char_boundary(at + k) || !out.is_char_boundary(at + k + nl.len()) { break; }
            s.push_str(&out[at..at + k]); s.push('…'); at += k + nl.len();
        }
        s.push_str(&out[at..]); out = s;
    }
    out
}

/// The last lines of the log that may be shown
pub fn lines(log: &str, names: &[String]) -> Vec<String> {
    let mut v: Vec<String> = vec![];
    for l in log.lines() {
        // [date][time][module][level] text
        let mut p = l.splitn(5, ['[', ']']).skip(1);
        let (Some(_), Some(_), Some(_)) = (p.next(), p.next(), p.next()) else { continue };
        let Some((head, text)) = l.split_once("] ") else { continue };
        let bits: Vec<&str> = head.trim_start_matches('[').split("][").collect();
        let [_, time, module, level] = bits[..] else { continue };
        let ours = module.starts_with("steamytoy_lib");
        let wanted = if ours { PARTS.iter().any(|t| text.starts_with(t)) || (module == "steamytoy_lib::toy" && !text.starts_with('[')) }
            // the toy engine's own trouble, but not what it says about single devices around
            else { matches!(level, "WARN" | "ERROR") && (module.starts_with("buttplug") || module.starts_with("btleplug")) && !text.contains("unknown communication specifier") && !text.contains("PeripheralId") && !text.contains("Device ") };
        let low = text.to_lowercase();
        if !wanted || FILES.iter().any(|f| low.contains(f)) { continue; }
        let t = format!("{} {}{}", time, if level == "INFO" { String::new() } else { format!("{level} ") }, clean(text, names));
        // the same thing again and again: once, with how often
        if let Some(last) = v.last_mut() {
            let body = |s: &str| s.split_once(' ').map(|x| x.1.split(" (×").next().unwrap_or("").to_string()).unwrap_or_default();
            if body(last) == body(&t) {
                let n: usize = last.rsplit_once(" (×").and_then(|x| x.1.trim_end_matches(')').parse().ok()).unwrap_or(1);
                *last = format!("{} (×{})", last.split(" (×").next().unwrap_or(""), n + 1); continue;
            }
        }
        v.push(t);
    }
    let k = v.len().saturating_sub(LINES);
    v.split_off(k)
}

#[cfg(windows)]
fn reg(key: &str, value: &str) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RRF_RT_REG_SZ, REG_VALUE_TYPE, REG_DWORD};
    let mut buf = [0u8; 1024]; let mut n = buf.len() as u32; let mut ty = REG_VALUE_TYPE::default();
    let e = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, &HSTRING::from(key), &HSTRING::from(value), RRF_RT_REG_SZ | RRF_RT_REG_DWORD, Some(&mut ty), Some(buf.as_mut_ptr() as *mut _), Some(&mut n)) };
    if e.is_err() { return None; }
    if ty == REG_DWORD { return Some(u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]).to_string()); }
    let w: Vec<u16> = buf[..n as usize].chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).take_while(|&x| x != 0).collect();
    Some(String::from_utf16_lossy(&w)).filter(|s| !s.trim().is_empty())
}
#[cfg(not(windows))]
fn reg(_: &str, _: &str) -> Option<String> { None }

fn windows_line() -> String {
    let k = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    let build = reg(k, "CurrentBuildNumber").unwrap_or_default();
    let eleven = build.parse::<u32>().unwrap_or(0) >= 22_000;
    format!("Windows {} {} (build {}.{})", if eleven { "11" } else { "10" }, reg(k, "DisplayVersion").unwrap_or_default(), build, reg(k, "UBR").unwrap_or_default())
}

/// The Bluetooth adapters Windows uses right now, without their serial numbers
fn bluetooth() -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for svc in ["BTHUSB", "BthMini"] {
        let k = format!(r"SYSTEM\CurrentControlSet\Services\{svc}\Enum");
        let n: u32 = reg(&k, "Count").and_then(|x| x.parse().ok()).unwrap_or(0);
        for i in 0..n.min(4) {
            let Some(id) = reg(&k, &i.to_string()) else { continue };
            let e = format!(r"SYSTEM\CurrentControlSet\Enum\{id}");
            // "@oem12.inf,%name%;MediaTek Bluetooth Adapter" → the part after the semicolon
            let name = reg(&e, "FriendlyName").or_else(|| reg(&e, "DeviceDesc")).unwrap_or_else(|| "unknown".into());
            let name = name.rsplit(';').next().unwrap_or("").to_string();
            let hw = id.split('\\').nth(1).unwrap_or("").to_string();
            let drv = reg(&e, "Driver").and_then(|d| reg(&format!(r"SYSTEM\CurrentControlSet\Control\Class\{d}"), "DriverVersion"));
            out.push(format!("{name} ({hw}{})", drv.map(|d| format!(", driver {d}")).unwrap_or_default()));
        }
    }
    out
}

pub fn make(status: &crate::toy::ToyStatus, log_dir: &Path, names: &[String], steady: &str) -> String {
    let mut t = format!("steamytoy {}{}\n{}\n", env!("CARGO_PKG_VERSION"), if std::env::current_exe().map(|p| p.to_string_lossy().contains("portable")).unwrap_or(false) { " (portable)" } else { "" }, windows_line());
    t += &match crate::models::gpu_dxgi() { Some((n, b)) => format!("Graphics card: {n}, {:.0} GB\n", b as f64 / 1_073_741_824.0), None => "Graphics card: not found\n".into() };
    let bt = bluetooth();
    t += &format!("Bluetooth: {}\n", if bt.is_empty() { "no adapter found".into() } else { bt.join(" · ") });
    t += &match (&status.toy, &status.lost) {
        (Some(x), _) => format!("Toy: {} ({}connected)\n", clean(&x.name, names), if crate::toy::is_tested(&x.name) { "" } else { "untested, " }),
        (None, Some(l)) => format!("Toy: {} (lost)\n", clean(l, names)),
        _ => format!("Toy: none ({})\n", status.state),
    };
    t += &format!("{steady}\nThe last log lines (times in UTC):\n");
    // the newest log, and the one before it when the newest is still short
    let mut files: Vec<_> = std::fs::read_dir(log_dir).into_iter().flatten().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "log")).filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    files.sort(); files.reverse(); files.truncate(2); files.reverse();
    let text: String = files.iter().filter_map(|f| std::fs::read(&f.1).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).collect::<Vec<_>>().join("\n");
    let l = lines(&text, names);
    t += &if l.is_empty() { "(none)".into() } else { l.join("\n") };
    t + "\n"
}

#[cfg(test)]
mod tests {
    use super::*;
    fn n() -> Vec<String> { vec!["Miriam".into(), "DESKTOP-77".into()] }

    #[test]
    fn paths_addresses_and_names_never_get_through() {
        let c = |s: &str| clean(s, &n());
        assert_eq!(c(r"couldn't open C:\Users\Miriam\My clips\a b (1).bin now"), "couldn't open (a path)");
        assert_eq!(c(r#"model "D:/ai models/pose.onnx" is broken"#), r#"model "(a path)" is broken"#);
        assert_eq!(c(r"\\NAS\secret\x failed"), "(a path)");
        assert_eq!(c("see file:///C:/x y z"), "see (a path)");
        assert_eq!(c("device AA:bb:0C:dD:eE:Ff is gone"), "device (an address) is gone");
        assert_eq!(c("hello MIRIAM on desktop-77, mail a@b.de"), "hello … on …, mail (an email)");
        // what helps stays
        assert_eq!(c("Lovense Gush 2 connected at 12:34:56, 23 MB free"), "Lovense Gush 2 connected at 12:34:56, 23 MB free");
        assert_eq!(c("https://github.com/x failed: 404"), "https://github.com/x failed: 404");
    }

    #[test]
    fn only_lines_that_may_be_shown() {
        let log = r"[2026-12-03][00:00:01][steamytoy_lib::toy][INFO] [toy] Scanning Bluetooth… switch your toy on
[2026-12-03][00:00:02][buttplug_server::device::server_device_manager_event_loop][INFO] Device Neighbour TV (PeripheralId(E4:A6:34:4A:C3:0B)) found.
[2026-12-03][00:00:02][buttplug_server::device::x][WARN] Device Neighbour TV didn't answer
[2026-12-03][00:00:03][steamytoy_lib][INFO] [play] video: secret clip
[2026-12-03][00:00:03][steamytoy_lib::library][INFO] [library] 3 videos in holiday
[2026-12-03][00:00:04][steamytoy_lib::toy][INFO] bluetooth scan started
[2026-12-03][00:00:05][steamytoy_lib::models][WARN] [models] NudeNet off: no file C:\Users\Miriam\x y
[2026-12-03][00:00:05][steamytoy_lib::models][WARN] [models] ffmpeg couldn't read secret.MP4
[2026-12-03][00:00:06][steamytoy_lib::toy][WARN] [toy] Lost
[2026-12-03][00:00:07][steamytoy_lib::toy][WARN] [toy] Lost
[2026-12-03][00:00:08][steamytoy_lib::toy][WARN] [toy] Lost
a second line of something: secret clip
[2026-12-03][00:00:09][btleplug::winrtble][ERROR] no adapter";
        assert_eq!(lines(log, &n()), vec!["00:00:01 [toy] Scanning Bluetooth… switch your toy on", "00:00:04 bluetooth scan started",
            "00:00:05 WARN [models] NudeNet off: no file (a path)", "00:00:06 WARN [toy] Lost (×3)", "00:00:09 ERROR no adapter"]);
    }

    /// dev check: what it says about this PC – cargo test --lib report_here -- --ignored --nocapture
    #[test]
    #[ignore]
    fn report_here() { println!("{}\n{:?}", windows_line(), bluetooth()); }
}

#[cfg(test)]
mod shy_tests {
    /// bug hunt D17: a file in the log is its kind and the length of its name, never the name or the folder
    #[test]
    fn a_file_in_the_log_has_no_name() {
        let s = super::shy(r"D:\Clips\Private\My Secret Clip steamybeatscript vibe.funscript");
        assert_eq!(s, "a .funscript file, name of 36 letters");
        assert!(!s.contains("Secret") && !s.contains("Clips") && !s.contains('\\'));
        assert_eq!(super::shy("noext"), "a file, name of 5 letters");
    }
}
