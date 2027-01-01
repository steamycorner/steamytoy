//! 1.5.0 – steamylib works like the Windows Explorer (user: "We need lib to be like a windows explorer in terms of dragging
//! things, selecting them, and using the left sidebar"). This file does what touches the real files: move videos and folders,
//! bring files in, make / rename / remove a folder, undo, and drag files out to another program.
//!
//! The rules:
//! - Only inside the folders of steamylib. Another program's library is never touched (library::is_foreign_library).
//! - Nothing is ever written over. A name that's taken is left out and said.
//! - A video takes its scripts and subtitles along. If one of them can't move, all of it goes back.
//! - What steamytoy knows about a video is kept under its path (its key): stars, tags, hidden, play history, its settings, the
//!   chosen script, the AI's results and the sound cache. All of that moves along, see `carry`.
//! - Moves and renames can be undone (`Ops`), in this session.
//! - A sync and a move never run at the same time (`LOCK`): the sync would forget a video that just left its folder.

use crate::library::{is_foreign_library, VIDEO_EXTS};
use crate::store::{Db, SettingsStore};
use parking_lot::Mutex;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

/// a sync, or a change to files
pub static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// "Stop" while files are copied to another drive
pub static STOP: AtomicBool = AtomicBool::new(false);

type R<T> = Result<T, String>;

/// One video with its files (the video first): from → to
type Group = Vec<(PathBuf, PathBuf)>;
#[derive(Clone)]
enum Op { Files(Vec<Group>), Dir(PathBuf, PathBuf), NewDir(PathBuf) }
/// what Ctrl + Z takes back, the newest last
static OPS: Mutex<Vec<Op>> = Mutex::new(Vec::new());
fn remember(op: Op) { let mut o = OPS.lock(); o.push(op); if o.len() > 30 { o.remove(0); } }
pub fn can_undo() -> bool { !OPS.lock().is_empty() }

#[derive(Serialize, Default, Debug)]
pub struct Changed { pub old_key: String, pub key: String, pub old_path: String, pub path: String }
#[derive(Serialize, Default, Debug)]
pub struct Done {
    /// videos moved / copied
    pub moved: usize,
    pub copied: usize,
    /// what stayed where it is: (name, why)
    pub left: Vec<(String, String)>,
    pub changed: Vec<Changed>,
    /// a folder that got a new path
    pub dir: Option<(String, String)>,
    /// what was undone, in words
    pub what: String,
}

pub fn key_of(p: &Path) -> String { format!("file:{}", p.to_string_lossy().to_lowercase()) }
fn name_of(p: &Path) -> String { p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() }
fn is_video(p: &Path) -> bool { p.extension().and_then(|x| x.to_str()).is_some_and(|x| VIDEO_EXTS.contains(&x.to_lowercase().as_str())) }
fn low(c: &Component) -> String { c.as_os_str().to_string_lossy().to_lowercase() }

/// `p` below `dir` (or the same) → the parts under it. Upper and lower case don't matter, like on Windows.
pub fn rest_of(p: &Path, dir: &Path) -> Option<PathBuf> {
    let (mut a, b) = (p.components(), dir.components());
    for x in b { if low(&a.next()?) != low(&x) { return None; } }
    Some(a.as_path().to_path_buf())
}
fn same(a: &Path, b: &Path) -> bool { rest_of(a, b).is_some_and(|r| r.as_os_str().is_empty()) }

/// A folder of steamylib: inside one of its folders, there, and not part of another program's library. Written the way a sync writes it,
/// or a moved video would get another key than the next sync gives it.
pub fn lib_dir(dir: &str, roots: &[String]) -> R<PathBuf> {
    let p = Path::new(dir);
    if p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) { return Err("That isn't a folder of the library".into()); }
    for r in roots {
        let root = Path::new(r);
        if let Some(rest) = rest_of(p, root) {
            let out = if rest.as_os_str().is_empty() { root.to_path_buf() } else { root.join(rest) };
            if out.ancestors().any(is_foreign_library) { return Err("That folder belongs to another program's library".into()); }
            if !out.is_dir() { return Err("This folder isn't there any more".into()); }
            return Ok(out);
        }
    }
    Err("That isn't a folder of the library".into())
}

/// A name for a new folder: what Windows allows
pub fn good_name(n: &str) -> R<String> {
    let n = n.trim().trim_end_matches('.').trim().to_string();
    if n.is_empty() { return Err("Give the folder a name".into()); }
    if n.chars().count() > 150 { return Err("That name is too long".into()); }
    if n.chars().any(|c| (c as u32) < 32 || "<>:\"/\\|?*".contains(c)) { return Err("A folder's name can't have any of these: < > : \" / \\ | ? *".into()); }
    let stem = n.split('.').next().unwrap_or("").trim().to_uppercase();
    if ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit())) {
        return Err("Windows keeps that name for itself".into());
    }
    Ok(n)
}

// ------------------------------------------------------------------ one file

#[cfg(windows)]
fn why(code: u32) -> String {
    match code {
        2 | 3 => "It isn't there any more".into(),
        5 => "Windows doesn't allow it there".into(),
        32 | 33 => "It's open in another program".into(),
        39 | 112 => "There isn't enough space on that drive".into(),
        80 | 183 => "There's a file with this name already".into(),
        206 => "The path would be too long".into(),
        1235 => "stopped".into(),
        _ => std::io::Error::from_raw_os_error(code as i32).to_string(),
    }
}

pub type Progress<'a> = &'a dyn Fn(u64, u64);

/// Move (or copy) one file or folder. Never writes over anything. To another drive, Windows copies it and then removes the
/// original; `progress` hears how far it is.
#[cfg(windows)]
fn put(from: &Path, to: &Path, copy: bool, progress: Progress) -> R<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::GetLastError;
    use windows_sys::Win32::Storage::FileSystem::{CopyFileExW, MoveFileWithProgressW, COPY_FILE_FAIL_IF_EXISTS, MOVEFILE_COPY_ALLOWED};
    let w = |p: &Path| p.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<u16>>();
    unsafe extern "system" fn tell(total: i64, done: i64, _: i64, _: i64, _: u32, _: u32, _: windows_sys::Win32::Foundation::HANDLE, _: windows_sys::Win32::Foundation::HANDLE, data: *const core::ffi::c_void) -> u32 {
        let f = unsafe { *(data as *const Progress) };
        f(done.max(0) as u64, total.max(0) as u64);
        if STOP.load(Relaxed) && !BACK.load(Relaxed) { 1 } else { 0 }   // PROGRESS_CANCEL: Windows removes the half copy
    }
    let (a, b) = (w(from), w(to));
    let data = &progress as *const Progress as *const core::ffi::c_void;
    // a file that's being read for a second (a preview, a virus scanner): a few more tries
    for n in 0.. {
        let ok = unsafe {
            if copy { CopyFileExW(a.as_ptr(), b.as_ptr(), Some(tell), data, std::ptr::null_mut(), COPY_FILE_FAIL_IF_EXISTS) }
            else { MoveFileWithProgressW(a.as_ptr(), b.as_ptr(), Some(tell), data, MOVEFILE_COPY_ALLOWED) }
        };
        if ok != 0 { return Ok(()); }
        let code = unsafe { GetLastError() };
        if !(code == 32 || code == 33) || n >= 8 { return Err(why(code)); }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    unreachable!()
}
#[cfg(not(windows))]
fn put(from: &Path, to: &Path, copy: bool, _: Progress) -> R<()> {
    if to.exists() { return Err("There's a file with this name already".into()); }
    if copy { std::fs::copy(from, to).map(|_| ()) } else { std::fs::rename(from, to) }.map_err(|e| e.to_string())
}

/// On the same drive (or network share)?
pub fn same_drive(a: &Path, b: &Path) -> bool {
    let root = |p: &Path| p.components().next().filter(|c| matches!(c, Component::Prefix(_))).map(|c| low(&c));
    root(a) == root(b)
}

// ------------------------------------------------------------------ what belongs to a video

const AXES: [&str; 12] = ["twist", "roll", "pitch", "surge", "sway", "vib", "pump", "valve", "suck", "max", "stroke", "raw"];
const SUBS: [&str; 5] = ["srt", "vtt", "ass", "ssa", "sub"];

/// The files that go along: its funscript (also the other axes), its steamyscripts, subtitles.
/// `known` = the scripts the library knows for it (a steamyscript can have a name of its own).
pub fn companions(video: &Path, known: &[String]) -> Vec<PathBuf> {
    let Some(dir) = video.parent() else { return vec![] };
    let stem = video.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mut out: Vec<PathBuf> = vec![];
    let mut add = |p: PathBuf| if p.is_file() && !same(&p, video) && !out.iter().any(|x| same(x, &p)) { out.push(p) };
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let n = e.file_name().to_string_lossy().to_lowercase();
        // (1.127.0) a steamyscript beside it: Clip - Beat v41 - vibrator.steamyscript, and from before 1.213.0 Clip.steamyscript, Clip (2).steamyscript
        if crate::sfile::is_steamy_name(&n) && crate::sfile::plain_base(crate::sfile::strip_ext(&n)) == stem { add(e.path()); continue; }
        let Some(tail) = n.strip_prefix(&stem).and_then(|t| t.strip_prefix('.')) else { continue };
        let parts: Vec<&str> = tail.split('.').collect();
        let mine = match parts.as_slice() {
            ["funscript"] => true,
            [axis, "funscript"] => AXES.contains(axis),
            [x] => SUBS.contains(x),
            [lang, x] => SUBS.contains(x) && lang.len() <= 7,   // Clip.en.srt
            _ => false,
        };
        if mine { add(e.path()); }
    }
    for to in ["stroke", "vibrate"] { for p in crate::fix::beside(video, to) { add(p); } }   // (1.99.2: "Clip (2).funscript", an exported Fix)
    for (_, p) in crate::library::autos_for_file(video) { add(PathBuf::from(p)); }
    for p in known { add(PathBuf::from(p)); }
    // one in "One folder" or steamytoy's own folder stays where it is: it's found by its name
    out.retain(|p| p.parent().is_some_and(|d| same(d, dir)));
    out
}

/// Another video that uses the same script files (Clip.mp4 and Clip.webm): they can only go together
fn twin(video: &Path, going: &[PathBuf]) -> Option<String> {
    VIDEO_EXTS.iter().map(|x| video.with_extension(x)).find(|t| !same(t, video) && t.is_file() && !going.iter().any(|g| same(g, t))).map(|t| name_of(&t))
}

// ------------------------------------------------------------------ what steamytoy knows goes along

/// The AI's results and the beats are kept under a number made from the key
pub fn hashed(key: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new(); key.hash(&mut h);
    format!("{:016x}", h.finish())
}
/// The video at `old` is at `new` now: every table and every kept result follows. `snd` = its sound cache, asked for before.
fn carry(db: &Db, data: &Path, old: &Path, new: &Path, map: &dyn Fn(&str) -> Option<String>, snd: Option<PathBuf>) -> Changed {
    let (a, b) = (key_of(old), key_of(new));
    if let Err(e) = db.rekey(&a, &b, &new.to_string_lossy(), map) { log::error!("[files] {} → {}: {e}", old.display(), new.display()); }
    // (1.82.0) the scripts' own names come along, also those in steamytoy's folder of fixed scripts
    let own = format!("{}\\", data.join(crate::fix::FOLDER).to_string_lossy()).replace('/', "\\").to_lowercase();
    crate::called::moved(data, &|p| map(p).or_else(|| p.strip_prefix(&own)?.strip_prefix(&hashed(&a)).map(|r| format!("{own}{}{r}", hashed(&b)))));
    crate::looks::moved(data, map);
    if a != b {
        let (ha, hb) = (hashed(&a), hashed(&b));
        for d in ["watch", "beats", "goblin", "seen", crate::fix::FOLDER] {
            // (1.19.0: what an earlier video at that place left behind goes first)
            for e in std::fs::read_dir(data.join(d)).into_iter().flatten().flatten() { if e.file_name().to_string_lossy().starts_with(&hb) { let _ = std::fs::remove_file(e.path()); } }
            for e in std::fs::read_dir(data.join(d)).into_iter().flatten().flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                if let Some(t) = n.strip_prefix(&ha) { let _ = std::fs::rename(e.path(), data.join(d).join(format!("{hb}{t}"))); }
            }
        }
        if let (Some(s), Some(n)) = (snd.filter(|s| s.is_file()), crate::autoscript::cache_path(new)) { let _ = std::fs::rename(s, n); }
    }
    Changed { old_key: a, key: b, old_path: old.to_string_lossy().into_owned(), path: new.to_string_lossy().into_owned() }
}

/// files are being put back: Stop doesn't count (1.19.0 – it left a video and its scripts in two folders)
static BACK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// One video with its files. All of them, or none.
fn put_group(g: &Group, copy: bool, progress: Progress) -> R<()> {
    if let Some((_, t)) = g.iter().find(|(f, t)| t.exists() && !same(f, t)) { return Err(format!("There's “{}” already", name_of(t))); }
    for (i, (f, t)) in g.iter().enumerate() {
        if let Err(e) = put(f, t, copy, progress) {
            BACK.store(true, Relaxed);
            let mut stuck = vec![];   // (bug hunt B10: what couldn't go back was only in the log)
            for (f2, t2) in g[..i].iter().rev() {
                let back = if copy { std::fs::remove_file(t2).map_err(|e| e.to_string()) } else { put(t2, f2, false, &|_, _| {}) };
                if let Err(e2) = back { log::error!("[files] couldn't go back: {} → {}: {e2}", t2.display(), f2.display()); stuck.push(t2); }
            }
            BACK.store(false, Relaxed);
            let e = if i == 0 { e } else { format!("“{}”: {e}", name_of(f)) };
            let Some(at) = stuck.first().and_then(|t| t.parent()) else { return Err(e) };
            let names = stuck.iter().map(|t| format!("“{}”", name_of(t))).collect::<Vec<_>>().join(", ");
            return Err(format!("{e}. {names} couldn't go back and {} now in “{}”", if stuck.len() == 1 { "is" } else { "are" }, at.display()));
        }
    }
    Ok(())
}
fn move_group(db: &Db, data: &Path, g: &Group, progress: Progress) -> R<Option<Changed>> {
    let snd = g.first().filter(|x| is_video(&x.0)).and_then(|x| crate::autoscript::cache_path(&x.0));
    if let Err(e) = put_group(g, false, progress) {
        // (bug hunt B10) the video itself couldn't go back: the library knows its new place, so its stars, tags and plays stay with it
        if let Some((f, t)) = g.first().filter(|x| is_video(&x.0) && !same(&x.0, &x.1) && matches!(x.0.try_exists(), Ok(false)) && x.1.is_file()) {
            let went: HashMap<String, String> = g.iter().filter(|x| x.1.is_file() && !x.0.exists()).map(|(f, t)| (f.to_string_lossy().to_lowercase(), t.to_string_lossy().into_owned())).collect();
            carry(db, data, f, t, &|p| went.get(&p.to_lowercase()).cloned(), snd);
        }
        return Err(e);
    }
    let Some((f, t)) = g.first().filter(|x| is_video(&x.0)) else { return Ok(None) };
    let names: HashMap<String, String> = g.iter().map(|(f, t)| (f.to_string_lossy().to_lowercase(), t.to_string_lossy().into_owned())).collect();
    let ch = carry(db, data, f, t, &|p| names.get(&p.to_lowercase()).cloned(), snd);
    let pairs: Vec<(String, String)> = g[1..].iter().map(|(f, t)| (f.to_string_lossy().into_owned(), t.to_string_lossy().into_owned())).collect();
    crate::keeper::followed(data, &pairs);   // (1.213.0: a renamed clip's draft forgot that it was exported)
    Ok(Some(ch))
}

// ------------------------------------------------------------------ the commands' work

pub struct Ctx<'a> { pub db: &'a Db, pub data: &'a Path, pub settings: &'a SettingsStore }
/// (which video, of how many, its name, bytes done, bytes in all)
pub type Tell<'a> = &'a dyn Fn(usize, usize, &str, u64, u64);

/// Videos (by key) into a folder of steamylib
pub fn move_videos(c: &Ctx, keys: &[String], dest: &str, tell: Tell) -> R<Done> {
    let to = lib_dir(dest, &c.settings.get().library.folders)?;
    let rows = c.db.list().map_err(|e| e.to_string())?;
    let picked: Vec<_> = rows.iter().filter(|r| keys.contains(&r.key)).collect();
    let going: Vec<PathBuf> = picked.iter().map(|r| PathBuf::from(&r.video_path)).collect();
    let mut groups = vec![];
    let mut d = Done::default();
    for r in &picked {
        let v = Path::new(&r.video_path);
        if r.source != "folder" { d.left.push((r.name.clone(), "It isn't in one of the library's folders".into())); continue; }
        if v.parent().is_some_and(|p| same(p, &to)) { d.left.push((r.name.clone(), "It's in this folder already".into())); continue; }
        if let Some(t) = twin(v, &going) { d.left.push((r.name.clone(), format!("“{t}” uses the same scripts. Select both and move them together"))); continue; }
        let mut known: Vec<String> = c.db.autos(&r.key).into_iter().map(|x| x.1).collect();
        known.push(r.script_path.clone());
        groups.push((r.name.clone(), v.to_path_buf(), companions(v, &known)));
    }
    run(c, groups, &to, false, &mut d, tell);
    Ok(d)
}

/// (1.74.0, steamyexport's name notice: "Rename clip + script…") One video gets a new name: its scripts and subtitles beside it
/// and its drafts in steamytoy's own folder take the new name too, everything steamytoy knows about it follows (`carry`), and
/// Undo takes it back. Nothing is written over.
pub fn rename_video(c: &Ctx, key: &str, name: &str) -> R<Done> {
    let rows = c.db.list().map_err(|e| e.to_string())?;
    let r = rows.iter().find(|r| r.key == key).ok_or("This video isn't in the library any more")?;
    let others = c.db.twins_of(&rows, r);
    let Some((g, ch)) = rename_one(c, r, name)? else { return Ok(Done::default()) };
    let mut d = Done { moved: 1, ..Default::default() };
    d.changed.extend(ch);
    let mut gs = vec![g];
    // (1.90.0) the same video in another folder is the same clip: it takes the name too, and one Undo takes both back
    for o in others {
        match rename_one(c, o, name) {
            Ok(Some((g, ch))) => { gs.push(g); d.changed.extend(ch); }
            Ok(None) => {}
            Err(e) => d.left.push((o.name.clone(), e)),
        }
    }
    remember(Op::Files(gs));
    Ok(d)
}
/// One file of it. None = it's called that already
fn rename_one(c: &Ctx, r: &crate::store::VideoRow, name: &str) -> R<Option<(Group, Option<Changed>)>> {
    if r.source != "folder" { return Err("It isn't in one of the library's folders".into()); }
    let v = PathBuf::from(&r.video_path);
    if !v.is_file() { return Err("The video isn't there any more".into()); }
    lib_dir(&v.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(), &c.settings.get().library.folders)?;   // only inside steamylib's folders
    let stem = good_name(name).map_err(|e| e.replace("folder", "video"))?;
    let old = v.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    if stem == old { return Ok(None); }
    if let Some(t) = twin(&v, &[]) { return Err(format!("“{t}” uses the same scripts, so this one keeps its name")); }
    let ext = v.extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default();
    let mut known: Vec<String> = c.db.autos(&r.key).into_iter().map(|x| x.1).collect();
    known.push(r.script_path.clone());
    // a file that carries the video's name gets the new one in front; one with a name of its own stays as it is
    let renamed = |p: &Path| -> Option<PathBuf> {
        let n = name_of(p);
        // (1.213.0) what the script is stays in its name, however long the clip's new name is
        if crate::sfile::is_steamy(p) {
            let s = crate::sfile::strip_ext(&n); let base = crate::sfile::plain_base(s);
            let cut = base.strip_suffix('…').is_some_and(|b| old.to_lowercase().starts_with(&b.to_lowercase()));
            if cut || base.eq_ignore_ascii_case(&old) || base.to_lowercase() == old.to_lowercase() { return Some(crate::sfile::with_tail(p.parent()?, &stem, &s[base.len()..])); }
        }
        let rest = n.get(old.len()..).filter(|_| n.len() >= old.len() && n.is_char_boundary(old.len()) && n[..old.len()].eq_ignore_ascii_case(&old))?;
        Some(p.with_file_name(format!("{stem}{rest}")))
    };
    let mut g: Group = vec![(v.clone(), v.with_file_name(format!("{stem}{ext}")))];
    for p in companions(&v, &known) { if let Some(t) = renamed(&p) { g.push((p, t)); } }
    let drafts = crate::autoscript::drafts_dir();
    // (1.213.0: all of its drafts, not only the one of each kind the library plays)
    let size = std::fs::metadata(&v).map(|m| m.len()).unwrap_or(0);
    let all = crate::library::by_print(std::slice::from_ref(&drafts)).into_iter().filter(|x| size > 0 && x.1 == size).map(|x| x.0);
    for p in known.iter().map(PathBuf::from).chain(all) {
        if p.is_file() && p.parent().is_some_and(|d| same(d, &drafts)) && !g.iter().any(|x| same(&x.0, &p)) { if let Some(t) = renamed(&p) { g.push((p, t)); } }
    }
    let ch = move_group(c.db, c.data, &g, &|_, _| {})?;
    if let Some(ch) = &ch { let _ = c.db.set_name(&ch.key, &stem); }
    Ok(Some((g, ch)))
}

/// a group that gives a video a new name where it is (not a move)
fn is_rename(g: &Group) -> bool { g.first().is_some_and(|(f, t)| is_video(f) && f.parent().zip(t.parent()).is_some_and(|(a, b)| same(a, b))) }
/// (1.74.0) Undo of a rename: a script that was written beside the video since then (exported under the new name) goes back
/// with it, or it would stay behind under a name no video has. Only where the old name is free.
fn with_later(c: &Ctx, mut g: Group) -> Group {
    // (a script that's gone since – a draft that was exported – doesn't hold the video back)
    let mut i = 0; g.retain(|(_, t)| { i += 1; i == 1 || t.exists() });
    if !is_rename(&g) { return g; }
    let Some((f, t)) = g.first().cloned() else { return g };
    let stem = |p: &Path| p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let (old, new) = (stem(&f), stem(&t));
    let known: Vec<String> = c.db.autos(&key_of(&t)).into_iter().map(|x| x.1).collect();
    for p in companions(&t, &known) {
        if g.iter().any(|x| same(&x.1, &p)) { continue; }
        let n = name_of(&p);
        let Some(rest) = n.get(new.len()..).filter(|_| n[..new.len()].eq_ignore_ascii_case(&new)) else { continue };
        let was = p.with_file_name(format!("{old}{rest}"));
        if !was.exists() { g.push((was, p)); }
    }
    g
}

/// Files from outside into a folder of steamylib: moved on the same drive, copied from another one (like Explorer)
pub fn bring(c: &Ctx, paths: &[String], dest: &str, tell: Tell) -> R<Done> {
    let to = lib_dir(dest, &c.settings.get().library.folders)?;
    let mut d = Done::default();
    let all: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
    let vids: Vec<PathBuf> = all.iter().filter(|p| is_video(p)).cloned().collect();
    let (mut mv, mut cp, mut taken) = (vec![], vec![], Vec::<PathBuf>::new());
    for p in vids.iter().chain(all.iter().filter(|p| !is_video(p))) {
        let n = name_of(p);
        if taken.iter().any(|t| same(t, p)) { continue; }   // went along with its video
        let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        let why = if !p.is_file() { "It isn't there" } else if p.ancestors().any(is_foreign_library) { "It belongs to another program's library and stays there" }
            else if !is_video(p) && ext != "funscript" && ext != crate::sfile::EXT && !SUBS.contains(&ext.as_str()) { "The library takes mp4, m4v, webm and mov videos, funscripts, steamyscripts and subtitles" }
            else if p.parent().is_some_and(|x| same(x, &to)) { "It's in this folder already" } else { "" };
        if !why.is_empty() { d.left.push((n, why.into())); continue; }
        let stay = same_drive(p, &to);
        if is_video(p) && stay && let Some(t) = twin(p, &vids) { d.left.push((n, format!("“{t}” uses the same scripts. Bring both together"))); continue; }
        let with: Vec<PathBuf> = if is_video(p) { companions(p, &[]) } else { vec![] }.into_iter().filter(|x| !taken.iter().any(|t| same(t, x))).collect();
        taken.push(p.clone()); taken.extend(with.iter().cloned());
        if stay { mv.push((n, p.clone(), with)); } else { cp.push((n, p.clone(), with)); }
    }
    run(c, mv, &to, false, &mut d, tell);
    run(c, cp, &to, true, &mut d, tell);
    Ok(d)
}

fn run(c: &Ctx, list: Vec<(String, PathBuf, Vec<PathBuf>)>, to: &Path, copy: bool, d: &mut Done, tell: Tell) {
    let n = list.len();
    let (mut undo, mut gone): (Vec<Group>, Vec<PathBuf>) = (vec![], vec![]);
    for (i, (name, video, with)) in list.into_iter().enumerate() {
        if STOP.load(Relaxed) { d.left.push((name, "stopped".into())); continue; }
        let mut g: Group = vec![];
        // (a twin took the shared scripts along already)
        for f in std::iter::once(video).chain(with).filter(|f| !gone.iter().any(|x| same(x, f))) { let t = to.join(name_of(&f)); g.push((f, t)); }
        let p = |a, b| tell(i, n, &name, a, b);
        p(0, 0);
        if copy {
            match put_group(&g, true, &p) { Ok(()) => { d.copied += 1; gone.extend(g.into_iter().map(|x| x.0)); } Err(e) => d.left.push((name, e)) }
            continue;
        }
        match move_group(c.db, c.data, &g, &p) {
            Ok(ch) => { d.moved += 1; d.changed.extend(ch); gone.extend(g.iter().map(|x| x.0.clone())); undo.push(g); }
            Err(e) => d.left.push((name, e)),
        }
    }
    if !undo.is_empty() { remember(Op::Files(undo)); }
}

/// A folder gets a new path (renamed or moved, on the same drive): every video below it goes along
fn dir_to(c: &Ctx, from: &Path, to: &Path) -> R<Done> {
    if to.exists() && !same(from, to) { return Err(format!("There's a folder called “{}” already", name_of(to))); }
    // asked before: the sound cache's name is made from the path
    let keys = c.db.file_keys().map_err(|e| e.to_string())?;
    let low_from = format!("{}\\", from.to_string_lossy().trim_end_matches('\\').to_lowercase());
    let mut vids: HashMap<String, PathBuf> = keys.into_iter().filter_map(|k| { let p = k.strip_prefix("file:")?; p.starts_with(&low_from).then(|| (k.clone(), PathBuf::from(p))) }).collect();
    for r in c.db.list().map_err(|e| e.to_string())? { if vids.contains_key(&r.key) { vids.insert(r.key.clone(), PathBuf::from(&r.video_path)); } }
    let old: Vec<(PathBuf, Option<PathBuf>)> = vids.into_values().map(|p| { let s = crate::autoscript::cache_path(&p); (p, s) }).collect();
    put(from, to, false, &|_, _| {}).map_err(|e| if e.contains("allow") || e.contains("open in") { "Windows can't do that right now. Something in this folder is open in a program.".into() } else { e })?;
    let over = |p: &str| rest_of(Path::new(p), from).map(|r| to.join(r).to_string_lossy().into_owned());
    let mut d = Done { dir: Some((from.to_string_lossy().into_owned(), to.to_string_lossy().into_owned())), ..Default::default() };
    for (p, snd) in old {
        let Some(r) = rest_of(&p, from) else { continue };
        d.changed.push(carry(c.db, c.data, &p, &to.join(r), &over, snd));
    }
    d.moved = d.changed.len();
    Ok(d)
}
fn not_a_root(p: &Path, roots: &[String]) -> R<()> {
    if roots.iter().any(|r| rest_of(Path::new(r), p).is_some()) { return Err("This is one of the library's own folders. Change it in Explorer, then add it again".into()); }
    Ok(())
}

pub fn rename_dir(c: &Ctx, path: &str, name: &str) -> R<Done> {
    let roots = c.settings.get().library.folders;
    let p = lib_dir(path, &roots)?; not_a_root(&p, &roots)?;
    let to = p.with_file_name(good_name(name)?);
    if to == p { return Ok(Done::default()); }
    let d = dir_to(c, &p, &to)?;
    remember(Op::Dir(p, to));
    Ok(d)
}
pub fn move_dir(c: &Ctx, path: &str, dest: &str) -> R<Done> {
    let roots = c.settings.get().library.folders;
    let (p, into) = (lib_dir(path, &roots)?, lib_dir(dest, &roots)?); not_a_root(&p, &roots)?;
    if rest_of(&into, &p).is_some() { return Err("A folder can't go into itself".into()); }
    if p.parent().is_some_and(|x| same(x, &into)) { return Ok(Done::default()); }
    if !same_drive(&p, &into) { return Err("A whole folder can only be moved on the same drive. Move it in Explorer, or move its videos".into()); }
    let to = into.join(name_of(&p));
    let d = dir_to(c, &p, &to)?;
    remember(Op::Dir(p, to));
    Ok(d)
}
pub fn new_dir(c: &Ctx, parent: &str, name: &str) -> R<String> {
    let p = lib_dir(parent, &c.settings.get().library.folders)?.join(good_name(name)?);
    if p.exists() { return Err(format!("There's a folder called “{}” already", name_of(&p))); }
    std::fs::create_dir(&p).map_err(|e| e.to_string())?;
    remember(Op::NewDir(p.clone()));
    Ok(p.to_string_lossy().into_owned())
}
/// Only an empty one: Windows itself refuses any other
pub fn remove_dir(c: &Ctx, path: &str) -> R<()> {
    let roots = c.settings.get().library.folders;
    let p = lib_dir(path, &roots)?; not_a_root(&p, &roots)?;
    std::fs::remove_dir(&p).map_err(|_| "This folder isn't empty. steamytoy only removes empty ones".to_string())
}

/// Take the last change back
pub fn undo(c: &Ctx, tell: Tell) -> R<Done> {
    let Some(op) = OPS.lock().pop() else { return Err("Nothing to undo".into()) };
    match op {
        Op::Files(gs) => {
            let mut d = Done { what: "moved back".into(), ..Default::default() };
            let n = gs.len();
            for (i, g) in gs.into_iter().enumerate() {
                let back: Group = with_later(c, g).into_iter().map(|(f, t)| (t, f)).collect();
                let renamed = is_rename(&back).then(|| back[0].1.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default());
                let name = back.first().map(|x| name_of(&x.0)).unwrap_or_default();
                if !back.iter().all(|(_, f)| f.parent().is_some_and(|p| p.is_dir())) { d.left.push((name, "Its old folder isn't there any more".into())); continue; }
                match move_group(c.db, c.data, &back, &|a, b| tell(i, n, &name, a, b)) {
                    Ok(ch) => { if let (Some(ch), Some(n)) = (&ch, &renamed) { let _ = c.db.set_name(&ch.key, n); } d.moved += 1; d.changed.extend(ch); }
                    Err(e) => d.left.push((name.clone(), e)),
                }
            }
            Ok(d)
        }
        Op::Dir(from, to) => { let mut d = dir_to(c, &to, &from).inspect_err(|_| remember(Op::Dir(from.clone(), to.clone())))?; d.what = format!("“{}” is back", name_of(&from)); Ok(d) }
        Op::NewDir(p) => {
            std::fs::remove_dir(&p).map_err(|_| format!("“{}” isn't empty any more, so it stays", name_of(&p)))?;
            Ok(Done { what: format!("“{}” is gone again", name_of(&p)), ..Default::default() })
        }
    }
}

// ------------------------------------------------------------------ the folder list

#[derive(Serialize)]
pub struct RootDirs { pub root: String, pub there: bool,
    /// another program's library, not a video folder: its folders aren't listed
    pub other: bool, pub dirs: Vec<String>, pub more: bool,
    /// (1.118.0, TODO 135) a folder list file `.folders.json` in the folder: folders that exist only in that list (a flat folder of
    /// videos sorted somewhere else). Read only, never written; None = no such file, the folder works as always
    pub list: Option<FolderList> }
/// `.folders.json`, format "folders", version 1: `folders` [{id, name, color, parent}] in tree order, `clips` {"Clip.mp4": {folders, tags, stars}}
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, Default)]
pub struct FolderList {
    #[serde(default)] pub folders: Vec<ListFolder>,
    #[serde(default)] pub clips: std::collections::HashMap<String, ListClip>,
}
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, Default)]
pub struct ListFolder { #[serde(default)] pub id: String, #[serde(default)] pub name: String, #[serde(default)] pub color: String, #[serde(default)] pub parent: String }
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, Default)]
pub struct ListClip { #[serde(default)] pub folders: Vec<String>, #[serde(default)] pub tags: Vec<String>, #[serde(default)] pub stars: u8 }
/// the folder list file of a folder, if it has one that steamytoy can read (another format or a newer version than 1: as if it weren't there)
pub fn folder_list(root: &Path) -> Option<FolderList> {
    let t = std::fs::read_to_string(root.join(".folders.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(t.trim_start_matches('\u{feff}')).ok()?;
    if v["format"].as_str() != Some("folders") || v["version"].as_u64().unwrap_or(0) != 1 { return None; }
    let mut l: FolderList = serde_json::from_value(v).ok()?;
    l.folders.retain(|f| !f.id.is_empty() && !f.name.trim().is_empty());
    Some(l)
}
const MAX_DIRS: usize = 3000;
/// Every folder below steamylib's folders, also the ones without a video – or there'd be nothing to drag one into
pub fn dirs_of(roots: &[String]) -> Vec<RootDirs> {
    roots.iter().map(|r| {
        let root = Path::new(r);
        let other = is_foreign_library(root);
        let mut out = RootDirs { root: r.clone(), there: root.is_dir(), other, dirs: vec![], more: false, list: None };
        if other || !out.there { return out; }
        out.list = folder_list(root);
        let shown = |e: &walkdir::DirEntry| {
            if !e.file_type().is_dir() { return false; }
            if e.depth() == 0 { return true; }
            let n = e.file_name().to_string_lossy().to_lowercase();
            #[cfg(windows)]
            let hidden = { use std::os::windows::fs::MetadataExt; e.metadata().map(|m| m.file_attributes() & 6 != 0).unwrap_or(true) };   // hidden, system
            #[cfg(not(windows))]
            let hidden = false;
            !(hidden || n.starts_with(['.', '$', '@', '#']) || n.ends_with(".library"))   // (@ and #: a NAS' own folders)
        };
        for e in walkdir::WalkDir::new(root).min_depth(0).follow_links(false).into_iter().filter_entry(shown).flatten().filter(|e| e.depth() > 0) {
            if out.dirs.len() >= MAX_DIRS { out.more = true; break; }
            if let Ok(rel) = e.path().strip_prefix(root) { out.dirs.push(rel.to_string_lossy().into_owned()); }
        }
        out
    }).collect()
}

// ------------------------------------------------------------------ out to another program

/// Drag files out of the window (to Explorer, a chat, a video editor). They're only ever copied there. Has to run on the
/// window's own thread, while the mouse button is held; comes back when it's let go.
#[cfg(windows)]
pub fn drag_out(paths: &[PathBuf]) -> R<bool> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::{implement, BOOL, HRESULT, PCWSTR};
    use windows::Win32::Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, S_OK};
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{DoDragDrop, IDropSource, IDropSource_Impl, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE};
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::UI::Shell::{BHID_DataObject, ILCreateFromPathW, ILFree, SHCreateShellItemArrayFromIDLists};

    #[implement(IDropSource)]
    struct Source;
    impl IDropSource_Impl for Source_Impl {
        fn QueryContinueDrag(&self, esc: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
            if esc.as_bool() { DRAGDROP_S_CANCEL } else if keys.0 & MK_LBUTTON.0 == 0 { DRAGDROP_S_DROP } else { S_OK }
        }
        fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT { DRAGDROP_S_USEDEFAULTCURSORS }
    }
    // without the button really held, Windows would drop the files at once, wherever the mouse is
    if unsafe { windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(1) } >= 0 { return Ok(false); }
    unsafe {
        let ids: Vec<_> = paths.iter().filter(|p| p.is_file()).filter_map(|p| {
            let w: Vec<u16> = p.as_os_str().encode_wide().chain(Some(0)).collect();
            let id = ILCreateFromPathW(PCWSTR(w.as_ptr())); (!id.is_null()).then_some(id)
        }).collect();
        if ids.is_empty() { return Err("The files aren't there".into()); }
        let list: Vec<_> = ids.iter().map(|x| *x as *const _).collect();
        let r = (|| -> windows::core::Result<bool> {
            let data: IDataObject = SHCreateShellItemArrayFromIDLists(&list)?.BindToHandler(None, &BHID_DataObject)?;
            let src: IDropSource = Source.into();
            let mut eff = DROPEFFECT_NONE;
            Ok(DoDragDrop(&data, &src, DROPEFFECT_COPY, &mut eff) == DRAGDROP_S_DROP && eff != DROPEFFECT_NONE)
        })();
        for id in ids { ILFree(Some(id)); }
        r.map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct T { dir: PathBuf, db: Db, set: SettingsStore }
    impl T {
        fn new(n: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("steamytoy-files-{n}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            for d in ["data/watch", "data/beats", "Lib/Beach", "Lib/Music/Slow", "Other"] { std::fs::create_dir_all(dir.join(d)).unwrap(); }
            let db = Db::open(&dir.join("data")).unwrap();
            let set = SettingsStore::load(&dir.join("data"));
            let root = dir.join("Lib").to_string_lossy().into_owned();
            set.update(|s| { s.library.folders = vec![root.clone()]; s.library.all_video_folders = vec![root]; });
            Self { dir, db, set }
        }
        fn p(&self, rel: &str) -> PathBuf { let mut p = self.dir.clone(); for x in rel.split('/') { p.push(x); } p }
        fn file(&self, rel: &str) -> PathBuf { let p = self.p(rel); std::fs::write(&p, rel).unwrap(); p }
        fn s(&self, rel: &str) -> String { self.p(rel).to_string_lossy().into_owned() }
        fn c(&self) -> Ctx<'_> { Ctx { db: &self.db, data: Box::leak(Box::new(self.dir.join("data"))), settings: &self.set } }
        async fn sync(&self) -> crate::library::ScanSummary { crate::library::scan(&self.set, &self.db, &|_, _| {}).await }
        fn key(&self, rel: &str) -> String { key_of(&self.p(rel)) }
    }
    impl Drop for T { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.dir); } }
    const QUIET: Tell = &|_, _, _, _, _| {};
    /// the undo list is one for the whole program: these tests take turns
    static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    #[tokio::test]
    async fn a_video_takes_everything_along_and_back() {
        let _t = TURN.lock().await; let _s = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        crate::autoscript::set_suffixes(crate::autoscript::DEFAULT_SUFFIX, &[]);
        let t = T::new("along");
        for f in ["Lib/Beach/Clip.mp4", "Lib/Beach/Clip.roll.funscript", "Lib/Beach/Clip.en.srt", "Lib/Beach/Clip 2.mp4", "Lib/Beach/Clip 2.funscript", "Lib/Beach/Clip.part.funscript"] { t.file(f); }
        std::fs::write(t.p("Lib/Beach/Clip.funscript"), r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap();
        std::fs::write(t.p("Lib/Beach/Clip steamyscript vibe.funscript"), r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap();
        t.sync().await;
        let (old, new) = (t.key("Lib/Beach/Clip.mp4"), t.key("Lib/Music/Slow/Clip.mp4"));
        let id = t.db.find_by_video_path(&t.s("Lib/Beach/Clip.mp4")).unwrap().unwrap().id;
        t.db.set_fav(&old, true).unwrap(); t.db.set_tags(&old, &["slow".into()]).unwrap(); t.db.mark_played(id).unwrap(); t.db.set_last_pos(id, None, 42.0).unwrap();
        t.db.set_script_choice(&old, "steamy").unwrap();
        t.db.set_stats(&t.s("Lib/Beach/Clip.funscript"), 7, 120.0, "0f", "{}").unwrap();
        let w = t.p("data/watch").join(format!("{}-v7.json", hashed(&old))); std::fs::write(&w, "{}").unwrap();

        let d = move_videos(&t.c(), &[old.clone()], &t.s("Lib/Music/Slow"), QUIET).unwrap();
        assert_eq!((d.moved, d.left.len(), d.changed.len()), (1, 0, 1), "{d:?}");
        for f in ["Clip.mp4", "Clip.funscript", "Clip.roll.funscript", "Clip.en.srt", "Clip steamyscript vibe.funscript"] {
            assert!(t.p("Lib/Music/Slow").join(f).is_file() && !t.p("Lib/Beach").join(f).exists(), "{f}");
        }
        for f in ["Clip 2.mp4", "Clip 2.funscript", "Clip.part.funscript"] { assert!(t.p("Lib/Beach").join(f).is_file(), "{f} isn't its own"); }
        let look = |db: &Db, key: &str| { let r = db.list().unwrap().into_iter().find(|r| r.key == key).unwrap(); (r.id, r.fav, r.tags, r.plays, r.last_pos, r.speed, db.script_choice(key), r.autos) };
        let want = (id, true, "slow".to_string(), 1, 42.0, 120.0, "steamy".to_string(), "vibrate".to_string());
        assert_eq!(look(&t.db, &new), want);
        assert!(t.p("data/watch").join(format!("{}-v7.json", hashed(&new))).is_file() && !w.exists(), "the AI's result came along");
        // the next sync sees the same video, not a new one
        t.sync().await;
        assert_eq!(look(&t.db, &new), want);
        assert_eq!(t.db.list().unwrap().len(), 2);

        let d = undo(&t.c(), QUIET).unwrap();
        assert_eq!((d.moved, d.left.len()), (1, 0));
        assert_eq!(look(&t.db, &old), want);
        assert!(t.p("Lib/Beach/Clip.funscript").is_file() && w.is_file() && std::fs::read_dir(t.p("Lib/Music/Slow")).unwrap().count() == 0);
    }

    #[tokio::test]
    async fn a_video_gets_a_new_name_with_its_scripts_and_back() {
        let _t = TURN.lock().await; let _s = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        crate::autoscript::set_suffixes(crate::autoscript::DEFAULT_SUFFIX, &[]);
        let t = T::new("rename");
        for f in ["Lib/Beach/Café #2.mp4", "Lib/Beach/Café #2.en.srt", "Lib/Beach/Café #2 b.mp4", "Lib/Beach/Café #2 b.funscript", "Lib/Beach/Taken.mp4"] { t.file(f); }
        std::fs::write(t.p("Lib/Beach/Café #2.funscript"), r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap();
        std::fs::write(t.p("Lib/Beach/Café #2 steamyscript vibe.funscript"), r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap();
        t.sync().await;
        let (old, new) = (t.key("Lib/Beach/Café #2.mp4"), t.key("Lib/Beach/Cafe 2.mp4"));
        t.db.set_fav(&old, true).unwrap();
        assert!(rename_video(&t.c(), &old, "Taken").is_err(), "a name that's taken: nothing is written over");
        assert!(rename_video(&t.c(), &old, "a/b").is_err() && t.p("Lib/Beach/Café #2.mp4").is_file());
        let d = rename_video(&t.c(), &old, "Cafe 2").unwrap();
        assert_eq!((d.moved, d.changed.len()), (1, 1), "{d:?}");
        for f in ["Cafe 2.mp4", "Cafe 2.funscript", "Cafe 2.en.srt", "Cafe 2 steamyscript vibe.funscript"] { assert!(t.p("Lib/Beach").join(f).is_file(), "{f}"); }
        for f in ["Café #2.mp4", "Café #2.funscript", "Café #2.en.srt", "Café #2 steamyscript vibe.funscript"] { assert!(!t.p("Lib/Beach").join(f).exists(), "{f} is gone"); }
        for f in ["Café #2 b.mp4", "Café #2 b.funscript"] { assert!(t.p("Lib/Beach").join(f).is_file(), "{f} is another video's"); }
        let row = |key: &str| t.db.list().unwrap().into_iter().find(|r| r.key == key);
        let r = row(&new).expect("the video is known under its new name");
        assert!(r.fav && r.autos == "vibrate" && r.script_path.ends_with("Cafe 2.funscript") && r.name == "Cafe 2", "{} {} {}", r.autos, r.script_path, r.name);
        t.sync().await;
        assert!(row(&new).unwrap().fav && row(&old).is_none(), "the next sync sees the same video");
        t.file("Lib/Beach/Cafe 2.vib.funscript");   // (exported under the new name since)
        std::fs::remove_file(t.p("Lib/Beach/Cafe 2.en.srt")).unwrap();   // (and one of its files is gone since)
        assert_eq!(undo(&t.c(), QUIET).unwrap().moved, 1);
        assert!(row(&old).unwrap().fav && row(&old).unwrap().name == "Café #2" && t.p("Lib/Beach/Café #2 steamyscript vibe.funscript").is_file() && !t.p("Lib/Beach/Cafe 2.mp4").exists());
        assert!(t.p("Lib/Beach/Café #2.vib.funscript").is_file() && !t.p("Lib/Beach/Cafe 2.vib.funscript").exists(), "a script written since goes back with its video");
    }

    #[tokio::test]
    async fn nothing_is_written_over_and_twins_stay_together() {
        let _t = TURN.lock().await; let _s = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let t = T::new("safe");
        for f in ["Lib/Beach/A.mp4", "Lib/Beach/A.funscript", "Lib/Music/A.funscript", "Lib/Beach/B.mp4", "Lib/Beach/B.webm", "Lib/Beach/B.funscript"] { t.file(f); }
        t.sync().await;
        let d = move_videos(&t.c(), &[t.key("Lib/Beach/A.mp4")], &t.s("Lib/Music"), QUIET).unwrap();
        assert_eq!((d.moved, d.left.len()), (0, 1), "{d:?}");
        assert!(t.p("Lib/Beach/A.mp4").is_file() && !t.p("Lib/Music/A.mp4").exists(), "the whole group stays");
        assert_eq!(std::fs::read_to_string(t.p("Lib/Music/A.funscript")).unwrap(), "Lib/Music/A.funscript");
        assert!(put(&t.p("Lib/Beach/A.funscript"), &t.p("Lib/Music/A.funscript"), false, &|_, _| {}).is_err(), "Windows refuses too");
        assert!(put(&t.p("Lib/Beach/A.funscript"), &t.p("Lib/Music/A.funscript"), true, &|_, _| {}).is_err());
        let (b1, b2) = (t.key("Lib/Beach/B.mp4"), t.key("Lib/Beach/B.webm"));
        assert_eq!(move_videos(&t.c(), &[b1.clone()], &t.s("Lib/Music"), QUIET).unwrap().moved, 0, "one alone would take the other's script");
        assert_eq!(move_videos(&t.c(), &[b1, b2], &t.s("Lib/Music"), QUIET).unwrap().moved, 2);
        assert!(["B.mp4", "B.webm", "B.funscript"].iter().all(|f| t.p("Lib/Music").join(f).is_file()));
        assert_eq!(undo(&t.c(), QUIET).unwrap().moved, 2);
        assert!(["B.mp4", "B.webm", "B.funscript"].iter().all(|f| t.p("Lib/Beach").join(f).is_file()));
        // a file that's open: the group goes back as a whole
        use std::os::windows::fs::OpenOptionsExt;
        let held = std::fs::OpenOptions::new().read(true).share_mode(1).open(t.p("Lib/Beach/B.funscript")).unwrap();
        let d = move_videos(&t.c(), &[t.key("Lib/Beach/B.mp4"), t.key("Lib/Beach/B.webm")], &t.s("Lib/Music"), QUIET).unwrap();
        drop(held);
        assert!(d.left.iter().any(|x| x.1.contains("open in another program")), "{d:?}");
        assert!(t.p("Lib/Beach/B.mp4").is_file() && t.p("Lib/Beach/B.funscript").is_file());
    }

    #[tokio::test]
    async fn folders_rename_move_and_undo() {
        let _t = TURN.lock().await; let _s = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let t = T::new("dirs");
        t.file("Lib/Music/Slow/C.mp4"); t.file("Lib/Music/Slow/C.funscript"); t.file("Lib/Musicals.mp4");
        t.sync().await;
        t.db.set_fav(&t.key("Lib/Music/Slow/C.mp4"), true).unwrap();
        let d = rename_dir(&t.c(), &t.s("Lib/Music"), "Songs").unwrap();
        assert_eq!(d.moved, 1);
        let r = t.db.list().unwrap().into_iter().find(|r| r.fav).unwrap();
        assert_eq!((r.video_path.clone(), r.script_path.clone(), r.key.clone()), (t.s("Lib/Songs/Slow/C.mp4"), t.s("Lib/Songs/Slow/C.funscript"), t.key("Lib/Songs/Slow/C.mp4")));
        assert_eq!(move_dir(&t.c(), &t.s("Lib/Songs/Slow"), &t.s("Lib/Beach")).unwrap().moved, 1);
        assert!(move_dir(&t.c(), &t.s("Lib/Beach"), &t.s("Lib/Beach/Slow")).is_err(), "not into itself");
        assert!(rename_dir(&t.c(), &t.s("Lib"), "X").is_err() && rename_dir(&t.c(), &t.s("Other"), "X").is_err(), "only inside steamylib");
        assert!(rename_dir(&t.c(), &t.s("Lib/Beach"), "songs").is_err(), "that name is taken");
        // only the case changes
        assert_eq!(rename_dir(&t.c(), &t.s("Lib/Beach"), "BEACH").unwrap().moved, 1);
        t.sync().await;
        assert!(t.db.list().unwrap().into_iter().any(|r| r.fav && r.video_path == t.s("Lib/BEACH/Slow/C.mp4")));
        for _ in 0..3 { undo(&t.c(), QUIET).unwrap(); }
        assert!(t.p("Lib/Music/Slow/C.mp4").is_file());
        t.sync().await;
        assert!(t.db.list().unwrap().iter().any(|r| r.fav && r.key == t.key("Lib/Music/Slow/C.mp4")));
        // new, full, gone
        let n = new_dir(&t.c(), &t.s("Lib"), " New one. ").unwrap();
        assert!(n.ends_with("New one") && new_dir(&t.c(), &t.s("Lib"), "new ONE").is_err() && new_dir(&t.c(), &t.s("Lib"), "a/b").is_err() && new_dir(&t.c(), &t.s("Lib"), "con").is_err());
        assert!(remove_dir(&t.c(), &t.s("Lib/Music")).is_err() && t.p("Lib/Music/Slow/C.mp4").is_file(), "a full one stays");
        undo(&t.c(), QUIET).unwrap();
        assert!(!t.p("Lib/New one").exists());
        let dirs = dirs_of(&t.set.get().library.folders);
        assert!(dirs[0].there && dirs[0].dirs.contains(&"Beach".to_string()) && dirs[0].dirs.contains(&"Music\\Slow".to_string()), "empty ones too: {:?}", dirs[0].dirs);
    }

    #[tokio::test]
    async fn files_from_outside() {
        let _t = TURN.lock().await; let _s = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let t = T::new("bring");
        for f in ["Other/D.mp4", "Other/D.funscript", "Other/note.txt", "Other/E.funscript"] { t.file(f); }
        let d = bring(&t.c(), &[t.s("Other/D.funscript"), t.s("Other/D.mp4"), t.s("Other/note.txt"), t.s("Other/E.funscript")], &t.s("Lib/Beach"), QUIET).unwrap();
        assert_eq!((d.moved, d.copied, d.left.len()), (2, 0, 1), "{d:?}");
        assert!(t.p("Lib/Beach/D.mp4").is_file() && t.p("Lib/Beach/D.funscript").is_file() && t.p("Lib/Beach/E.funscript").is_file() && t.p("Other/note.txt").is_file());
        t.sync().await;
        undo(&t.c(), QUIET).unwrap();
        assert!(t.p("Other/D.mp4").is_file() && t.p("Other/E.funscript").is_file());
        assert!(bring(&t.c(), &[t.s("Other/D.mp4")], &t.s("Other"), QUIET).is_err(), "only into steamylib");
        assert!(bring(&t.c(), &[t.s("Other/D.mp4")], &format!("{}\\..\\Other", t.s("Lib")), QUIET).is_err());
        // another program's library: never
        std::fs::create_dir_all(t.p("Lib/My.library/images/K.info")).unwrap(); t.file("Lib/My.library/metadata.json");
        assert!(bring(&t.c(), &[t.s("Other/D.mp4")], &t.s("Lib/My.library/images/K.info"), QUIET).is_err());
    }

    #[test]
    fn drives() {
        assert!(same_drive(Path::new(r"D:\a\b"), Path::new(r"d:\c")) && !same_drive(Path::new(r"D:\a"), Path::new(r"C:\a")));
        assert!(same_drive(Path::new(r"\\NAS\videos\a"), Path::new(r"\\nas\videos\b")) && !same_drive(Path::new(r"\\NAS\videos\a"), Path::new(r"\\NAS\music\b")));
    }
}
