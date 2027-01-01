//! 1.194.0 (TODO 279) A clip without a picture says why, and one that is only packed wrong gets repaired.
//! The user had an MPEG transport stream that was only called .mp4: the window can't open that, and nothing said so. FFmpeg puts the very same
//! picture and sound into a real mp4 (nothing is made again, so it takes a second), the result is checked, and the old file goes into the
//! recycle bin. Undo takes it back out of there. On a drive without a recycle bin the old one stays beside it as "Clip.mp4.old".
use super::export::{has_bin, to_bin_or_ask};
use super::lib::file_job;
use crate::{files, gpu, store, AppState};
use parking_lot::Mutex;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

type R<T> = Result<T, String>;

/// `state`: fix (can be repaired) · dead (damaged) · format (a kind of video this PC's window doesn't show) · gone (not there right now) · none (no idea why)
#[derive(Serialize, Debug, PartialEq, Clone)]
pub(crate) struct Look { pub state: &'static str, pub why: String }
fn look(state: &'static str, why: impl Into<String>) -> Look { Look { state, why: why.into() } }

/// one stream of FFmpeg's report: the word after "Video: " / "Audio: "
fn codec<'a>(rep: &'a str, kind: &str) -> Option<(&'a str, &'a str)> {
    let l = rep.lines().find(|l| l.trim_start().starts_with("Stream #") && l.contains(kind) && !l.contains("attached pic"))?;
    let rest = l.split_once(kind)?.1;
    Some((rest.split([' ', ',', '(']).next().unwrap_or(""), l))
}
/// what a file is really packed as: "mpegts", "mov,mp4,m4a,3gp,3g2,mj2", "matroska,webm" …
fn packed(rep: &str) -> Option<&str> { rep.lines().find_map(|l| l.strip_prefix("Input #0, ")).and_then(|l| l.split_once(", from ")).map(|x| x.0) }

/// FFmpeg's report on a file the window got no picture from. `failed` = the window said it can't open it (not only: too slow, or no picture in it)
fn judge(rep: &str, ext: &str, failed: bool) -> Look {
    let (Some(pack), Some((v, line))) = (packed(rep), codec(rep, "Video: ")) else { return look("dead", "Can’t be played or repaired") };
    if gpu::probe_of(rep).is_none() { return look("dead", "Can’t be played or repaired"); }   // (a stream without a size: only its head is left)
    let known = ["h264", "hevc", "av1", "vp9", "vp8"].contains(&v);
    if !known || v == "h264" && !(line.contains("yuv420p,") || line.contains("yuv420p(") || line.contains("yuvj420p")) { return look("format", format!("steamytoy can’t show this kind of video ({v})")); }
    let mp4 = pack.contains("mp4");
    if !mp4 && failed && ext != "webm" && v != "vp8" { return look("fix", format!("Its inside isn’t really an {}", if ext == "mov" { "mov" } else { "mp4" }).replace("an mov", "a mov")); }
    if !failed { return look("none", "steamytoy got no picture out of it"); }
    if v == "hevc" { return look("format", "Windows can’t show this kind of video (HEVC)"); }
    look("dead", "Can’t be played or repaired")
}
fn ext_of(p: &Path) -> String { p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default() }

/// Why has this video no picture?
#[tauri::command]
pub(crate) async fn video_why(path: String, failed: bool, st: State<'_, AppState>) -> R<Look> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.is_file() { return look("gone", "The file isn’t there right now"); }
        let Some(ff) = crate::ffmpeg::find(&data) else { return look("none", "steamytoy got no picture out of it") };
        let l = gpu::report(&ff, &path).map(|r| judge(&r, &ext_of(p), failed)).unwrap_or_else(|| look("none", "steamytoy got no picture out of it"));
        log::info!("[repair] a video without a picture: {}", l.state);
        l
    }).await.map_err(|e| e.to_string())
}

/// a repair that's being written: "<the unfinished file>\n<the video>". The next start tidies a broken-off one
fn note() -> PathBuf { store::data_dir().join("repair being written.txt") }
fn with_tail(p: &Path, tail: &str) -> PathBuf { let mut s = p.as_os_str().to_owned(); s.push(tail); s.into() }
const TMP: &str = ".steamytoy-tmp";
pub(crate) fn sweep() {
    let Ok(t) = std::fs::read_to_string(note()) else { return };
    let mut l = t.lines(); let (Some(tmp), Some(video)) = (l.next().map(PathBuf::from), l.next().map(PathBuf::from)) else { let _ = std::fs::remove_file(note()); return };
    tidy(&tmp, &video);
    if !tmp.exists() { let _ = std::fs::remove_file(note()); }
}
/// The video is there: the unfinished one goes. It isn't: steamytoy ended between the two steps, the checked new one takes its place
fn tidy(tmp: &Path, video: &Path) {
    if tmp != with_tail(video, TMP) || !tmp.is_file() { return; }
    let r = if video.exists() { std::fs::remove_file(tmp) } else { std::fs::rename(tmp, video) };
    log::info!("[repair] a broken-off repair tidied ({})", if r.is_ok() { "ok" } else { "not yet" });
}

struct Was { aside: Option<PathBuf>, bytes: u64 }
/// what Undo needs, in this session
static DONE: Mutex<Option<HashMap<PathBuf, Was>>> = Mutex::new(None);

#[derive(Serialize)]
pub(crate) struct Repaired { /// the old file's name beside it, on a drive without a recycle bin
    pub aside: Option<String> }

/// the same picture and sound in a real mp4 / mov at `to`, checked against the old one
fn repack(ff: &Path, from: &Path, to: &Path) -> R<()> {
    let old = gpu::report(ff, &from.to_string_lossy()).ok_or("FFmpeg didn't start")?;
    if judge(&old, &ext_of(from), true).state != "fix" { return Err("This one can't be repaired".into()); }
    let hevc = codec(&old, "Video: ").is_some_and(|c| c.0 == "hevc");
    let sound = codec(&old, "Audio: ").map(|c| c.0.to_string());
    let mut c = std::process::Command::new(ff);
    c.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i"]).arg(from).args(["-map", "0:v:0", "-map", "0:a:0?", "-c", "copy"]);
    if hevc { c.args(["-tag:v", "hvc1"]); }
    // (a sound the window can't play, like AC-3: only the sound is made anew)
    if sound.as_deref().is_some_and(|s| !["aac", "mp3", "opus", "flac"].contains(&s)) { c.args(["-c:a", "aac", "-b:a", "256k"]); }
    c.args(["-movflags", "+faststart", "-f", if ext_of(from) == "mov" { "mov" } else { "mp4" }]).arg(to).stdin(std::process::Stdio::null());
    #[cfg(windows)] { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    let o = c.output().map_err(|e| e.to_string())?;
    if !o.status.success() { return Err(format!("FFmpeg stopped: {}", String::from_utf8_lossy(&o.stderr).lines().last().unwrap_or("no reason given"))); }
    let new = gpu::report(ff, &to.to_string_lossy()).ok_or("The new file can't be read")?;
    same_film(&old, &new)
}
/// Is everything in the new file that was in the old one? The kind of picture, its size, its length, a sound if there was one
fn same_film(old: &str, new: &str) -> R<()> {
    let (a, b) = (gpu::probe_of(old).ok_or("The old file can't be read")?, gpu::probe_of(new).ok_or("The new file can't be read")?);
    let v = |r: &str| codec(r, "Video: ").map(|c| c.0.to_string());
    if v(old) != v(new) || (a.0, a.1) != (b.0, b.1) { return Err("The new file isn't the same video".into()); }
    if codec(old, "Audio: ").is_some() != codec(new, "Audio: ").is_some() { return Err("The sound got lost".into()); }
    if b.2 <= 0.0 || a.2 > 0.0 && (a.2 - b.2).abs() > 1.0 + a.2 * 0.01 { return Err(format!("The new file is {:.0} s long, the old one {:.0} s", b.2, a.2)); }
    Ok(())
}

/// "Repair it"
#[tauri::command]
pub(crate) async fn video_repair(key: String, app: AppHandle) -> R<Repaired> {
    file_job(&app, move |c, _| {
        let ff = crate::ffmpeg::find(c.data).ok_or("FFmpeg isn't there yet. Upscale or the first-start tour gets it.")?;
        let p = video_of(c, &key)?;
        let tmp = with_tail(&p, TMP);
        let _ = std::fs::write(note(), format!("{}\n{}", tmp.display(), p.display()));
        let end = |r: R<Repaired>| { if !tmp.exists() { let _ = std::fs::remove_file(note()); } r };
        if let Err(e) = repack(&ff, &p, &tmp) { let _ = std::fs::remove_file(&tmp); log::warn!("[repair] not repaired"); return end(Err(e)); }
        // (the same day as before, so the library doesn't sort it as a new video)
        if let (Ok(t), Ok(f)) = (std::fs::metadata(&p).and_then(|m| m.modified()), std::fs::File::options().write(true).open(&tmp)) { let _ = f.set_modified(t); }
        let bytes = std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(0);
        let r = swap(&tmp, &p, has_bin(&p));
        if let Ok(aside) = &r { DONE.lock().get_or_insert_with(HashMap::new).insert(p.clone(), Was { aside: aside.clone(), bytes }); log::info!("[repair] repaired, the old file {}", if aside.is_some() { "beside it" } else { "in the recycle bin" }); }
        end(r.map(|a| Repaired { aside: a.and_then(|a| a.file_name().map(|n| n.to_string_lossy().into_owned())) }))
    }).await
}
fn video_of(c: &files::Ctx, key: &str) -> R<PathBuf> {
    let r = c.db.list().map_err(|e| e.to_string())?.into_iter().find(|r| r.key == key).ok_or("This video isn't in the library any more")?;
    let p = PathBuf::from(&r.video_path);
    files::lib_dir(&p.parent().unwrap_or(Path::new("")).to_string_lossy(), &c.settings.get().library.folders)?;
    Ok(p)
}
/// the checked `new` takes `p`'s place. The old one: the recycle bin, or beside it (→ its path). Goes something wrong, the old one stays
fn swap(new: &Path, p: &Path, bin: bool) -> R<Option<PathBuf>> {
    let aside = if bin { None } else { Some((1..).map(|i| with_tail(p, &if i == 1 { ".old".into() } else { format!(".old{i}") })).find(|x| !x.exists()).unwrap()) };
    let went = match &aside { None => to_bin_or_ask(p), Some(a) => std::fs::rename(p, a).map_err(|e| e.to_string()) };
    if let Err(e) = went { let _ = std::fs::remove_file(new); return Err(e); }
    if let Err(e) = std::fs::rename(new, p) {
        let back = match &aside { Some(a) => std::fs::rename(a, p).map_err(|e| e.to_string()), None => from_bin(p).and_then(|b| out_of_bin(&b, p)) };
        if back.is_ok() { let _ = std::fs::remove_file(new); return Err(e.to_string()); }
        return Err(format!("the repaired file is there as “{}” ({e})", new.file_name().unwrap_or_default().to_string_lossy()));   // (the next start puts it in place)
    }
    Ok(aside)
}

/// Undo: the old file is back as it was, the repaired one is gone
#[tauri::command]
pub(crate) async fn video_repair_undo(key: String, app: AppHandle) -> R<()> {
    file_job(&app, move |c, _| {
        let p = video_of(c, &key)?;
        let was = DONE.lock().as_mut().and_then(|m| m.remove(&p)).ok_or("There's nothing to undo any more")?;
        // first look if the old one is still there, then touch the new one
        let bin = if was.aside.is_none() { Some(from_bin(&p)?) } else { None };
        if let Some(a) = &was.aside { if !a.is_file() { return Err("The old file isn't there any more".into()); } }
        let tmp = with_tail(&p, TMP);
        if std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0) != was.bytes { return Err("The file has changed since. The old one is still where it was put.".into()); }
        std::fs::rename(&p, &tmp).map_err(|e| e.to_string())?;
        let back = match (&bin, &was.aside) { (Some(b), _) => out_of_bin(b, &p), (_, Some(a)) => std::fs::rename(a, &p).map_err(|e| e.to_string()), _ => Err("no old file".into()) };
        if let Err(e) = back { let _ = std::fs::rename(&tmp, &p); return Err(e); }
        let _ = std::fs::remove_file(&tmp);
        // its picture and its length were the repaired one's
        if let Some(t) = c.db.thumb_of(&key).filter(|t| Path::new(t).parent() == Some(c.data.join("thumbs").as_path())) { let _ = std::fs::remove_file(t); }
        let _ = c.db.set_thumb(&key, ""); let _ = c.db.set_duration(&key, 0.0);
        log::info!("[repair] undone");
        Ok(())
    }).await
}

/// Where a deleted file came from: Windows keeps a small "$I…" note beside every "$R…" in the drive's recycle bin (its version, the size, when, the path)
fn bin_note(b: &[u8]) -> Option<(u64, String)> {
    let n = |i: usize| Some(u64::from_le_bytes(b.get(i..i + 8)?.try_into().ok()?));
    let when = n(16)?;
    let text = match n(0)? { 2 => b.get(28..28 + 2 * u32::from_le_bytes(b.get(24..28)?.try_into().ok()?) as usize)?, 1 => b.get(24..)?, _ => return None };
    let w: Vec<u16> = text.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
    Some((when, String::from_utf16(&w).ok()?))
}
struct InBin { file: PathBuf, note: PathBuf }
/// the newest file in the recycle bin that was at `p`
fn from_bin(p: &Path) -> R<InBin> {
    let full = p.to_string_lossy().replace('/', "\\");
    find_in(Path::new(&format!("{}\\$Recycle.Bin", full.get(..2).unwrap_or(""))), &full).ok_or_else(|| "The old file isn't in the recycle bin any more".into())
}
fn find_in(bin: &Path, full: &str) -> Option<InBin> {
    let mut best: Option<(u64, InBin)> = None;
    for d in std::fs::read_dir(bin).into_iter().flatten().flatten() {   // (one folder per Windows user; the others' can't be read)
        for e in std::fs::read_dir(d.path()).into_iter().flatten().flatten() {
            let n = e.file_name().to_string_lossy().into_owned();
            let Some(tail) = n.strip_prefix("$I") else { continue };
            let file = d.path().join(format!("$R{tail}"));
            let Some((when, was)) = std::fs::read(e.path()).ok().and_then(|b| bin_note(&b)) else { continue };
            if was.to_lowercase() == full.to_lowercase() && file.is_file() && best.as_ref().is_none_or(|b| when > b.0) { best = Some((when, InBin { file, note: e.path() })); }
        }
    }
    best.map(|b| b.1)
}
fn out_of_bin(b: &InBin, p: &Path) -> R<()> {
    if p.exists() { return Err("There's a file with this name already".into()); }
    std::fs::rename(&b.file, p).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&b.note);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn rep(pack: &str, video: &str, audio: &str, len: &str) -> String {
        format!("Input #0, {pack}, from 'D:\\v\\Clip, from 1.mp4':\n  Duration: {len}, start: 1.400000, bitrate: 5000 kb/s\n  Stream #0:0[0x100]: Video: {video}, 1280x720 [SAR 1:1 DAR 16:9], 30 fps, 30 tbr\n{}", if audio.is_empty() { String::new() } else { format!("  Stream #0:1[0x101]: Audio: {audio}, 48000 Hz, stereo\n") })
    }
    const H264: &str = "h264 (High) ([27][0][0][0] / 0x001B), yuv420p(tv, bt709, progressive)";
    const MP4: &str = "mov,mp4,m4a,3gp,3g2,mj2";
    #[test]
    fn every_reason_has_its_state() {
        let s = |r: &str, e: &str, f: bool| judge(r, e, f).state;
        let ts = rep("mpegts", H264, "aac (LC)", "00:10:00.00");
        assert_eq!(judge(&ts, "mp4", true), look("fix", "Its inside isn’t really an mp4"));
        assert_eq!(judge(&ts, "mov", true).why, "Its inside isn’t really a mov");
        assert_eq!(s(&ts, "webm", true), "dead");
        assert_eq!(s(&rep(MP4, H264, "", "00:10:00.00"), "mp4", true), "dead");
        assert_eq!(s(&rep(MP4, H264, "", "00:10:00.00"), "mp4", false), "none");   // (only slow: never called damaged)
        assert_eq!(s(&rep(MP4, "mpeg4 (Simple Profile), yuv420p", "", "00:10:00.00"), "mp4", false), "format");
        assert_eq!(s(&rep(MP4, "h264 (High 10), yuv420p10le(tv)", "", "00:10:00.00"), "mp4", true), "format");
        assert_eq!(s(&rep(MP4, "hevc (Main), yuv420p(tv)", "", "00:10:00.00"), "mp4", true), "format");
        assert_eq!(s("[mov,mp4] moov atom not found\nError opening input: Invalid data found when processing input", "mp4", true), "dead");
        assert_eq!(s("Input #0, mp3, from 'x.mp4':\n  Stream #0:0: Audio: mp3, 44100 Hz", "mp4", true), "dead");
        assert_eq!(s("Input #0, mp3, from 'x.mp4':\n  Stream #0:1: Video: mjpeg, yuvj420p, 600x600 (attached pic)", "mp4", true), "dead");
    }
    #[test]
    fn a_shorter_or_silent_repair_is_refused() {
        let old = rep("mpegts", H264, "aac (LC)", "00:10:00.00");
        assert!(same_film(&old, &rep(MP4, H264, "aac (LC)", "00:09:59.80")).is_ok());
        assert!(same_film(&old, &rep(MP4, H264, "aac (LC)", "00:05:00.00")).is_err());
        assert!(same_film(&old, &rep(MP4, H264, "", "00:10:00.00")).is_err());
        assert!(same_film(&old, &rep(MP4, "hevc (Main), yuv420p", "aac (LC)", "00:10:00.00")).is_err());
        assert!(same_film(&old, "nothing").is_err());
    }
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("steamytoy-repair-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d }
    #[test]
    fn a_broken_off_repair_never_loses_the_video() {
        let d = dir("tidy"); let v = d.join("Clip.mp4"); let t = with_tail(&v, TMP);
        std::fs::write(&v, "old").unwrap(); std::fs::write(&t, "half").unwrap(); tidy(&t, &v);
        assert!(!t.exists()); assert_eq!(std::fs::read_to_string(&v).unwrap(), "old");
        std::fs::remove_file(&v).unwrap(); std::fs::write(&t, "whole").unwrap(); tidy(&t, &v);
        assert!(!t.exists()); assert_eq!(std::fs::read_to_string(&v).unwrap(), "whole");
        let other = d.join("Other.mp4"); std::fs::write(&other, "x").unwrap(); tidy(&other, &v); assert!(other.exists());   // (a made-up note deletes nothing)
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn without_a_bin_the_old_one_stays_beside_it() {
        let d = dir("aside"); let v = d.join("Clip.mp4"); let t = with_tail(&v, TMP);
        std::fs::write(d.join("Clip.mp4.old"), "somebody's").unwrap(); std::fs::write(&v, "old").unwrap(); std::fs::write(&t, "new").unwrap();
        let a = swap(&t, &v, false).unwrap().unwrap();
        assert_eq!(a, d.join("Clip.mp4.old2")); assert_eq!(std::fs::read_to_string(&a).unwrap(), "old"); assert_eq!(std::fs::read_to_string(&v).unwrap(), "new");
        assert_eq!(std::fs::read_to_string(d.join("Clip.mp4.old")).unwrap(), "somebody's");
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn the_newest_one_comes_back_out_of_the_bin() {
        let d = dir("bin"); let u = d.join("S-1-5"); std::fs::create_dir_all(&u).unwrap();
        let put = |id: &str, when: u64, path: &str, inside: &str| {
            let w: Vec<u16> = path.encode_utf16().chain([0]).collect();
            let mut b = vec![]; b.extend(2u64.to_le_bytes()); b.extend(3u64.to_le_bytes()); b.extend(when.to_le_bytes()); b.extend((w.len() as u32).to_le_bytes()); b.extend(w.iter().flat_map(|c| c.to_le_bytes()));
            std::fs::write(u.join(format!("$I{id}.mp4")), b).unwrap(); std::fs::write(u.join(format!("$R{id}.mp4")), inside).unwrap();
        };
        put("AAA", 10, r"D:\v\Clip é.mp4", "first"); put("BBB", 20, r"d:\V\clip é.mp4", "second"); put("CCC", 30, r"D:\v\Other.mp4", "other");
        std::fs::write(u.join("$IDDD.mp4"), "rubbish").unwrap();
        let b = find_in(&d, r"D:\v\Clip é.mp4").unwrap(); let to = d.join("back.mp4");
        out_of_bin(&b, &to).unwrap(); assert_eq!(std::fs::read_to_string(&to).unwrap(), "second"); assert!(!b.note.exists());
        assert!(out_of_bin(&find_in(&d, r"D:\v\Clip é.mp4").unwrap(), &to).is_err());   // (never over a file)
        assert!(find_in(&d, r"D:\v\None.mp4").is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
}
