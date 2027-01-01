//! 1.80.0 – the keeper: the one door every script leaves through, and the one who knows what was deleted.
//! (The user: "How is that possible that a simple "delete" is so hard for you? We need a safeguard inside he software that handles
//! deleting and accessing scripts way better than you do")
//!
//! Before, every button had its own way to delete, each forgot something else, and none looked afterwards. Now:
//! - `remove` checks, deletes, forgets it in every table of the library and takes the AI's notes along. Then it LOOKS AGAIN and
//!   says what's still there.
//! - `data\deleted.json` remembers what was deleted, also after a restart (only fingerprints, no names): old notes are never used
//!   again, and a change that was still waiting to be saved can't bring a deleted script back.
//! - `tidy` (at the start and after every sync) takes out what points at scripts that are gone.
//!
//! Nothing outside this file may delete a steamyscript: the test `only_one_door` reads the commands and fails if one does.

use crate::{autoscript, library, store::Db};
use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};

/// What may be deleted here – checked again right before it goes
#[derive(Clone, Copy, PartialEq)]
pub enum May {
    /// a steamyscript (never a real funscript)
    Auto,
    /// one saved from steamyedit
    Edited,
    /// a file the caller knows is steamytoy's own (a fixed version)
    Own,
    /// one from "Delete all steamyscripts"
    Listed,
    /// (1.189.1, TODO 267, the user: "what if the handmade funscript is broken or bad? i should be able to") a handmade one: nobody can make it
    /// again, so it's never gone for good: the recycle bin, or steamytoy's own folder on a drive that has none
    Handmade,
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Gone {
    /// "gone" (for good) · a handmade one: "bin" (the recycle bin) / "aside" (steamytoy's "deleted funscripts")
    pub how: String,
    /// the AI's files that went along
    pub notes: usize,
    /// still there when the keeper looked again: files in use. They go at the next start
    pub left: usize,
}

// ------------------------------------------------------------------ what was deleted

#[derive(Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
struct Ledger { videos: BTreeSet<String>, scripts: BTreeSet<String> }
static LEDGERS: std::sync::LazyLock<parking_lot::Mutex<HashMap<PathBuf, Ledger>>> = std::sync::LazyLock::new(Default::default);

fn print(s: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut hs = std::collections::hash_map::DefaultHasher::new(); s.hash(&mut hs);
    format!("{:016x}", hs.finish())
}
fn file_print(p: &str) -> String { print(&p.replace('/', "\\").to_lowercase()) }
fn with<T>(data: &Path, f: impl FnOnce(&mut Ledger) -> (T, bool)) -> T {
    let mut all = LEDGERS.lock(); let file = data.join("deleted.json");
    let l = all.entry(data.to_path_buf()).or_insert_with(|| std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default());
    let (out, changed) = f(l);
    if changed {
        let tmp = file.with_extension("json.tmp");
        if let Err(e) = serde_json::to_string(l).map_err(std::io::Error::other).and_then(|s| std::fs::write(&tmp, s)).and_then(|_| std::fs::rename(&tmp, &file)) {
            log::warn!("[keeper] couldn't write down what was deleted: {e}");
        }
    }
    out
}
/// Settings → Delete: the library starts empty, so nothing has to be remembered any more
pub fn forget_all(data: &Path) { LEDGERS.lock().insert(data.to_path_buf(), Ledger::default()); let _ = std::fs::remove_file(data.join("deleted.json")); }
/// This video's notes were deleted: nothing is written down about it (or read) until the next script is made there
pub fn notes_deleted(data: &Path, key: &str) -> bool { let k = print(key); with(data, |l| (l.videos.contains(&k), false)) }
/// Was this very script deleted, and is it still gone? Then a late save must not write it again
pub fn script_deleted(data: &Path, path: &str) -> bool { !Path::new(path).exists() && with(data, |l| (l.scripts.contains(&file_print(path)), false)) }
/// A new script was saved here on purpose
pub fn saved(data: &Path, key: &str, path: &str) {
    let (k, f) = (print(key), file_print(path));
    with(data, |l| { let (a, b) = (l.videos.remove(&k), l.scripts.remove(&f)); ((), a || b) });
}

// ------------------------------------------------------------------ a new name (1.213.0, TODO 341)

/// A script file gets another name: the one way to do it. Everything that knows it by its path goes along: the library, what it was exported as,
/// its own name, its helper, its last good copy. Never over a file that's there
pub fn rename(db: &Db, data: &Path, old: &Path, new: &Path) -> std::io::Result<()> {
    let same = old.to_string_lossy().eq_ignore_ascii_case(&new.to_string_lossy());
    if !same && new.try_exists().unwrap_or(true) { return Err(std::io::Error::new(std::io::ErrorKind::AlreadyExists, "a file with that name is there already")); }
    std::fs::rename(old, new)?;
    let (o, n) = (old.to_string_lossy().into_owned(), new.to_string_lossy().into_owned());
    if let Err(e) = db.rename_script(&o, &n) { log::warn!("[keeper] the library couldn't note a script's new name: {e}"); }
    followed(data, &[(o, n)]);
    Ok(())
}
/// Files that have their new names or places already (old, new): what steamytoy keeps about them beside the library follows
pub fn followed(data: &Path, pairs: &[(String, String)]) {
    let low = |p: &str| p.replace('/', "\\").to_lowercase();
    let map: HashMap<String, &String> = pairs.iter().map(|(o, n)| (low(o), n)).collect();
    let to = |p: &str| map.get(&low(p)).map(|n| n.to_string());
    crate::cmd::export::exported_moved(data, &to);
    crate::called::moved(data, &to); crate::looks::moved(data, &to);
    for (o, n) in pairs {
        if let (Some(a), Some(b)) = (crate::sfile::last_good_in(data, Path::new(o)), crate::sfile::last_good_in(data, Path::new(n))) { if a != b && a.is_file() { let _ = std::fs::rename(a, b); } }
        with(data, |l| { let c = l.scripts.remove(&file_print(n)); ((), c) });
    }
}

// ------------------------------------------------------------------ the AI's notes

/// Everything the AI wrote down about one video. `keep_part` = not the half of a run that's going on right now
fn note_list(data: &Path, print: &str, keep_part: bool) -> Vec<PathBuf> {
    let start = format!("{print}-");
    ["watch", "beats"].iter().filter_map(|d| std::fs::read_dir(data.join(d)).ok()).flatten().flatten().map(|e| e.path())
        .filter(|p| { let n = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(); n.starts_with(&start) && !(keep_part && n.ends_with("-part.bin")) }).collect()
}
/// Delete them, trying again when one is being read. Returns how many went and how many are still there
fn drop_notes(data: &Path, print: &str, keep_part: bool) -> (usize, usize) {
    let n = note_list(data, print, keep_part).len();
    for turn in 0..4 {
        for p in note_list(data, print, keep_part) { let _ = std::fs::remove_file(p); }
        if note_list(data, print, keep_part).is_empty() { return (n, 0); }
        if turn < 3 { std::thread::sleep(std::time::Duration::from_millis(150)); }
    }
    let left = note_list(data, print, keep_part).len(); (n.saturating_sub(left), left)
}
/// The video's file is another one now: its notes don't fit any more (nothing was deleted by the user, so nothing is remembered)
pub fn notes_outdated(data: &Path, key: &str) -> usize { drop_notes(data, &print(key), false).0 }

// ------------------------------------------------------------------ the one door

/// Delete one script for good. Err = it's still there and nothing was changed.
pub async fn remove(db: &Db, data: &Path, key: &str, path: &Path, may: May, notes: bool) -> Result<Gone, String> {
    let copies = crate::cmd::export::copies_for(path);   // (1.117.5: its exported copies in other folders go along)
    let how = match may {
        May::Auto => library::erase_auto(path).await?,
        May::Edited => library::delete_edited(path).await?,
        May::Own => library::erase(path).await?,
        May::Listed => library::wipe_one(path).await?,
        May::Handmade => hand_away(path, data, crate::cmd::export::has_bin(path)).await?,
    };
    // look again: Windows can keep a file for a moment while something else reads it
    if path.exists() {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        if path.exists() { return Err("Another program is holding on to the script, so it's still there. Close that program, then delete it again.".into()); }
    }
    if !copies.is_empty() { crate::cmd::export::bin_copies(copies); }
    let p = path.to_string_lossy().into_owned();
    with(data, |l| { let a = l.scripts.insert(file_print(&p)); let b = notes && l.videos.insert(print(key)); ((), a || b) });
    let (mut n, mut left) = (0, 0);
    if notes { crate::boxes::stop(); (n, left) = drop_notes(data, &print(key), false); }
    crate::called::forget(data, &p); crate::looks::forget(data, &p);
    if let Some(k) = crate::sfile::last_good_of(path) { let _ = std::fs::remove_file(k); }   // (1.128.0, TODO 179: its last good copy goes too)
    if let Err(e) = db.forget_script(&p) { log::warn!("[keeper] the library couldn't forget {p}: {e}"); }
    if may == May::Handmade { next_hand(db, key); }
    for k in db.twin_keys(key) { next_script(db, &k); }   // (1.90.0: the same clip in another folder too)
    if !key.is_empty() { n += gone_with(db, data, key); }
    crate::cmd::export::exported_tidy(data);   // (1.151.5: else a new script of this clip said "exported")
    let rows = db.script_rows(&p);
    if rows > 0 || left > 0 { log::warn!("[keeper] still there after deleting {p}: {left} AI files, {rows} library entries"); }
    Ok(Gone { how, notes: n, left: left + rows })
}
/// (1.117.6, the user: "when script is gone then EVERYTHING FOR IT is also gone") what was kept only for a clip's scripts goes
/// with the last one: the last Hero script → Hero's readings of the bar (`seen\<key>.<dot>….bar*.json`, and where it found the bar by itself, `<key>.scout*.json`; the dots themselves live
/// in the window and go there, `hdFresh`); the last steamyscript of any kind → what Beat's eyes and ears noted (`seen\<print>-e7.json`,
/// `watch`, `beats`). steamylib's own quick look (`-s1`) belongs to the library and stays. Returns how many files went
fn gone_with(db: &Db, data: &Path, key: &str) -> usize {
    let mut keys = db.twin_keys(key); if !keys.iter().any(|k| k == key) { keys.push(key.to_string()); }
    let left: Vec<String> = keys.iter().flat_map(|k| db.autos(k)).map(|(s, _)| s).collect();
    let seen = data.join("seen"); let (mut files, mut n) = (Vec::new(), 0);
    if !left.iter().any(|s| autoscript::way_of_slot(s) == "hero") { files = hero_readings(data, &keys); }
    if left.is_empty() {
        for k in &keys { files.push(seen.join(format!("{}-e7.json", print(k)))); n += drop_notes(data, &print(k), false).0; }
        if !has_script(db, &keys) { forget_clip(db, data, &keys); }
    }
    for p in files { if std::fs::remove_file(&p).is_ok() { n += 1; log::info!("[keeper] went with the script: {}", p.file_name().unwrap_or_default().to_string_lossy()); } }
    n
}
/// Hero's readings of these clips
fn hero_readings(data: &Path, keys: &[String]) -> Vec<PathBuf> {
    let starts: Vec<String> = keys.iter().map(|k| format!("{}.", k.replace(['/', '\\', ':'], "_").to_lowercase())).collect();
    std::fs::read_dir(data.join("seen")).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| {
        let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        name.ends_with(".json") && (name.contains(".bar") || name.contains(".scout")) && starts.iter().any(|s| name.starts_with(s.as_str()))
    }).collect()
}

// ------------------------------------------------------------------ Undo (1.184.0)

/// (the user's pick 4, "Draft thrown away · Undo") What goes with a draft, kept in memory and nowhere else, for `KEEP_S` seconds: the delete itself
/// is as real as ever ("a deleted script leaves nothing behind"), and once the time is over, or steamytoy closes, nobody can bring it back
struct Kept { id: u64, data: PathBuf, keys: Vec<String>, paths: Vec<PathBuf>, files: Vec<(PathBuf, Vec<u8>, Option<std::time::SystemTime>)>, rows: crate::store::ClipRows, names: Vec<(String, String)>, out: Vec<(String, Option<serde_json::Value>)> }
static KEPT: parking_lot::Mutex<Option<Kept>> = parking_lot::Mutex::new(None);
static KEPT_N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
pub const KEEP_S: u64 = 12;
/// what else is remembered beside the scripts (the AI's notes, Hero's readings): more than this and it's simply made again
const KEEP_MAX: usize = 64 << 20;

/// Right before `remove`: look at everything that will go. Returns the number `back` wants
pub fn keep(db: &Db, data: &Path, key: &str, paths: &[PathBuf]) -> Result<u64, String> {
    let mut keys = db.twin_keys(key); if !keys.iter().any(|k| k == key) { keys.push(key.to_string()); }
    let read = |p: &Path| Some((p.to_path_buf(), std::fs::read(p).ok()?, std::fs::metadata(p).and_then(|m| m.modified()).ok()));
    let mut files = vec![];
    for p in paths { files.push(read(p).ok_or("That script isn't there any more.")?); }
    let mut more: Vec<PathBuf> = paths.iter().filter_map(|p| crate::sfile::last_good_in(data, p)).collect();
    more.extend(paths.iter().flat_map(|p| crate::cmd::export::copies_for(p)).map(|(p, _)| PathBuf::from(p)));
    more.extend(hero_readings(data, &keys));
    for k in &keys { more.extend(note_list(data, &print(k), false)); more.push(data.join("seen").join(format!("{}-e7.json", print(k)))); }
    let mut size = 0;
    for p in more {
        let n = std::fs::metadata(&p).map_or(0, |m| m.len() as usize); if n == 0 || size + n > KEEP_MAX { continue; }
        if let Some(f) = read(&p) { size += n; files.push(f); }
    }
    let text = |p: &PathBuf| p.to_string_lossy().into_owned();
    let id = KEPT_N.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    *KEPT.lock() = Some(Kept { id, data: data.to_path_buf(), rows: db.clip_rows(&keys), keys, files,
        names: paths.iter().map(|p| (text(p), crate::called::of(data, &text(p)))).filter(|x| !x.1.is_empty()).collect(),
        out: paths.iter().map(|p| (text(p), crate::cmd::export::exported_of(&text(p)))).collect(), paths: paths.to_vec() });
    Ok(id)
}
/// The time is over: it's gone from the memory too
pub fn keep_end(id: u64) { let mut k = KEPT.lock(); if k.as_ref().is_some_and(|x| x.id == id) { *k = None; } }
/// Undo: every file back to its place with its date, the library's entries, the name, and nobody calls it deleted any more. Never writes over
/// something made since: a file that lies there must be one of those that were kept (Fix: the two versions had changed places)
pub fn back(db: &Db, id: u64) -> Result<(), String> {
    let mut slot = KEPT.lock(); if !slot.as_ref().is_some_and(|x| x.id == id) { return Err("That was a moment too late, the draft is gone.".into()); }
    let k = slot.take().unwrap(); drop(slot);
    let known = |p: &Path| std::fs::read(p).is_ok_and(|b| k.files.iter().any(|f| f.1 == b));
    if k.paths.iter().any(|p| p.exists() && !known(p)) { return Err("A new script lies in its place already, so the old draft stays away.".into()); }
    for (p, b, at) in &k.files {
        let own = k.paths.contains(p); if p.exists() && !own { continue; }
        let put = || -> std::io::Result<()> {
            if let Some(d) = p.parent() { std::fs::create_dir_all(d)?; }
            let tmp = crate::sfile::tmp_of(p); std::fs::write(&tmp, b)?; std::fs::rename(&tmp, p)?;
            if let Some(t) = at { let _ = std::fs::File::options().write(true).open(p).and_then(|f| f.set_modified(*t)); } Ok(())
        };
        if let Err(e) = put() { if own { *KEPT.lock() = Some(k); return Err(format!("Couldn't bring it back: {e}")); } log::warn!("[keeper] Undo: one file about it stays away: {e}"); }
    }
    for p in &k.paths { for key in &k.keys { saved(&k.data, key, &p.to_string_lossy()); } }
    for (p, n) in &k.names { crate::called::set(&k.data, p, n); }
    for (p, v) in &k.out { if v.is_some() { crate::cmd::export::exported_put(p, v.clone()); } }
    db.clip_rows_back(&k.rows).map_err(|e| format!("The script is back, but the library couldn't note it: {e}"))
}
/// Does this clip have any script left: a steamyscript, or a funscript of its own?
fn has_script(db: &Db, keys: &[String]) -> bool {
    keys.iter().any(|k| !db.autos(k).is_empty()) || db.list().unwrap_or_default().iter().any(|r| !r.script_path.is_empty() && keys.contains(&r.key) && Path::new(&r.script_path).exists())
}
/// (1.151.5, the user: "there is really nothing left of them?" · picked "Clear it all") the clip's last script was deleted here and it has none
/// since: its feel, its timing and its sound went too, and nothing of the kind is written down again until it gets a script
pub fn cleared(db: &Db, data: &Path, key: &str) -> bool {
    if key.is_empty() { return false; }
    let keys = db.twin_keys(key); keys.iter().any(|k| notes_deleted(data, k)) && !has_script(db, &keys)
}
/// …all of them, for the window: it keeps a feel per clip too
pub fn cleared_keys(db: &Db, data: &Path) -> Vec<String> {
    let known = with(data, |l| (l.videos.clone(), false)); if known.is_empty() { return vec![]; }
    db.list().unwrap_or_default().into_iter().map(|r| r.key).filter(|k| known.contains(&print(k)) && cleared(db, data, k)).collect()
}
/// How the player was set for the clip, and the sound kept of it
fn forget_clip(db: &Db, data: &Path, keys: &[String]) {
    let _ = db.forget_video_settings(keys);
    for r in db.list().unwrap_or_default().iter().filter(|r| keys.contains(&r.key)) {
        if let Some(n) = autoscript::cache_path(Path::new(&r.video_path)).and_then(|p| p.file_name().map(|n| n.to_owned())) { let _ = std::fs::remove_file(data.join("sound-cache").join(n)); }
    }
}
/// (1.117.6, the user: "And now remove the things it saved with my billion saves I did over the weeks and years") at every start:
/// what's left of scripts deleted before `gone_with` existed, or by hand outside steamytoy. Notes and eyes of clips without any
/// steamyscript, Hero's readings of clips without a Hero script, the sound kept for videos that aren't in the library any more
/// (or changed: another size or time = another file). The sound of a clip that's still there stays (steamylib's sound check)
/// (1.173.0, new bug 3) the copies in `last good` that belong to no script any more: deleted drafts and Fixes, drafts with another
/// name now. If one of the folders can't be read, none of them: then nobody knows which copies are still somebody's
fn lone_copies(data: &Path) -> Vec<std::path::PathBuf> {
    let mut have = BTreeSet::new();
    for d in ["drafts", crate::fix::FOLDER, "auto-gen"] {
        let d = data.join(d);
        match d.try_exists() { Ok(true) => {} Ok(false) => continue, Err(_) => return vec![] }
        for e in walkdir::WalkDir::new(&d) {
            let Ok(e) = e else { return vec![] };
            if e.file_type().is_file() { have.extend(crate::sfile::last_good_in(data, e.path())); }
        }
    }
    // (steamytoy's own lists, right in the data folder, can have one too)
    for e in std::fs::read_dir(data).into_iter().flatten().flatten() { have.extend(crate::sfile::last_good_in(data, &e.path())); }
    std::fs::read_dir(data.join("last good")).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json") && !have.contains(p)).collect()
}
/// Privacy deletes a whole folder of scripts: their copies go first
/// (bug hunt B15) a whole folder of scripts goes: their own names and helper looks go too. A new script takes the free file name and wore the old name
pub(crate) fn forget_folder(data: &Path, dir: &Path) {
    forget_copies(data, dir);
    for e in walkdir::WalkDir::new(dir).into_iter().flatten().filter(|e| e.file_type().is_file()) {
        let p = e.path().to_string_lossy();
        crate::called::forget(data, &p); crate::looks::forget(data, &p);
    }
}
pub(crate) fn forget_copies(data: &Path, dir: &Path) {
    for e in walkdir::WalkDir::new(dir).into_iter().flatten().filter(|e| e.file_type().is_file()) {
        if let Some(k) = crate::sfile::last_good_in(data, e.path()) { let _ = std::fs::remove_file(k); }
    }
}
fn left_behind(db: &Db, data: &Path) -> usize {
    let keys: BTreeSet<String> = db.auto_paths().into_iter().map(|(k, _)| k).filter(|k| !k.is_empty()).collect();
    let live: BTreeSet<String> = keys.iter().filter(|k| !db.autos(k).is_empty()).cloned().collect();
    let prints: BTreeSet<String> = live.iter().map(|k| print(k)).collect();
    let hero: Vec<String> = live.iter().filter(|k| db.autos(k).iter().any(|(s, _)| autoscript::way_of_slot(s) == "hero"))
        .map(|k| format!("{}.", k.replace(['/', '\\', ':'], "_").to_lowercase())).collect();
    let mut files = Vec::new();
    let named = |d: &str| std::fs::read_dir(data.join(d)).into_iter().flatten().flatten().map(|e| (e.path(), e.file_name().to_string_lossy().to_lowercase())).collect::<Vec<_>>();
    // notes and eyes are named "<16 hex of the key>-…"
    let theirs = |n: &str| n.len() > 17 && n.as_bytes()[16] == b'-' && n[..16].bytes().all(|b| b.is_ascii_hexdigit());
    for d in ["watch", "beats"] { for (p, n) in named(d) { if theirs(&n) && !prints.contains(&n[..16]) { files.push(p); } } }
    for (p, n) in named("seen") {
        if theirs(&n) && (n.ends_with("-e7.json") && !prints.contains(&n[..16]) || n.ends_with("-e6.json")) { files.push(p); }
        else if n.ends_with(".json") && (n.contains(".bar") || n.contains(".scout")) && !theirs(&n) && !hero.iter().any(|h| n.starts_with(h.as_str())) { files.push(p); }
    }
    // the sound: kept per file (path, size, time) – only once the library knows its videos (an empty list = nothing scanned yet)
    // (a folder that can't be reached right now, a drive that's off: its videos aren't gone, so the sound stays this time)
    if let Ok(rows) = db.list() { if !rows.is_empty() && rows.iter().all(|r| Path::new(&r.video_path).parent().is_some_and(|d| d.is_dir())) {
        let have: BTreeSet<String> = rows.iter().filter_map(|r| autoscript::cache_path(Path::new(&r.video_path))).filter_map(|p| p.file_name().map(|s| s.to_string_lossy().to_lowercase())).collect();
        for (p, n) in named("sound-cache") { if n.ends_with(".snd") && !have.contains(&n) { files.push(p); } }
    } }
    files.extend(lone_copies(data));
    let mut n = 0;
    for p in files { if std::fs::remove_file(&p).is_ok() { n += 1; } }
    if n > 0 { log::info!("[keeper] {n} files left behind by deleted scripts or gone videos: deleted"); }
    n
}
/// (1.189.1) A handmade script goes, but never for good. `bin`: its drive has a recycle bin. A file that can't be read is somebody's too
async fn hand_away(path: &Path, data: &Path, bin: bool) -> Result<String, String> {
    if !path.is_file() { return Err("That script isn't there anymore.".into()); }
    if !crate::sfile::is_script(path) || autoscript::is_ours(path) || crate::fix::card(path).is_some() { return Err("That isn't a handmade script, nothing was deleted.".into()); }
    if !bin { return library::put_away(path, &hand_dir(data)).await.map(|_| "aside".into()).map_err(|e| format!("Couldn't delete it: {e}")); }
    let p = path.to_path_buf();
    tokio::task::spawn_blocking(move || crate::cmd::export::to_bin_or_ask(&p)).await.map_err(|e| e.to_string())??;
    Ok("bin".into())
}
/// Where a handmade script goes on a drive without a recycle bin (a network drive, a stick)
pub fn hand_dir(data: &Path) -> PathBuf { data.join("deleted funscripts") }
/// A handmade script went: does the clip have another one beside it (Clip.vib.funscript)? Then that's its script, as the next sync would say
fn next_hand(db: &Db, key: &str) {
    let mut keys = db.twin_keys(key); if !keys.iter().any(|k| k == key) { keys.push(key.to_string()); }
    let mut other = false;
    for r in db.list().unwrap_or_default().iter().filter(|r| r.script_path.is_empty() && keys.contains(&r.key)) {
        if let Some((p, false)) = library::script_for_file(Path::new(&r.video_path)) { let _ = db.set_hand_script(&r.key, &p.to_string_lossy()); other = true; }
    }
    // (your pick for this clip was "the funscript": it has none any more)
    if !other { for k in &keys { if db.script_choice(k) == "fun" { let _ = db.set_script_choice(k, ""); } } }
}
/// Its script is gone: another steamyscript it has is the video's script from now on
fn next_script(db: &Db, key: &str) {
    if key.is_empty() { return; }
    if let Some((_, n)) = autoscript::pick_version(&db.autos(key), "vibrate") { let _ = db.set_auto_script(key, n); }
}

// ------------------------------------------------------------------ looking after it

#[derive(Debug, Default, PartialEq)]
pub struct Tidy { pub scripts: usize, pub stats: usize, pub notes: usize }

/// Take out what's left of scripts that are gone: library entries without a file, and notes of videos whose notes were deleted.
/// Never deletes a script. A folder that can't be reached right now (a drive that's off) isn't "gone": its entries stay.
/// `own` = only steamytoy's own folders (at the start, quick).
pub fn tidy(db: &Db, data: &Path, own: bool) -> Tidy {
    let mut t = Tidy::default();
    let mine = data.to_string_lossy().to_lowercase() + "\\";
    let gone = |p: &str| { let f = Path::new(p); let m = p.to_lowercase().starts_with(&mine);
        !p.is_empty() && (m || !own) && !f.exists() && (m || f.parent().is_some_and(|d| d.is_dir())) };
    for (key, p) in db.auto_paths() {
        if gone(&p) && db.forget_script(&p).is_ok() { next_script(db, &key); t.scripts += 1; crate::called::forget(data, &p); crate::looks::forget(data, &p); }
    }
    let old: Vec<String> = db.stat_paths().into_iter().filter(|p| gone(p)).collect();
    if db.forget_stats(&old).is_ok() { t.stats = old.len(); }
    for k in with(data, |l| (l.videos.iter().cloned().collect::<Vec<_>>(), false)) { t.notes += drop_notes(data, &k, false).0; }
    // (bug hunt B15) names of scripts that are gone from steamytoy's own folders
    for p in crate::called::paths(data).into_iter().filter(|p| p.starts_with(&mine) && gone(p)) { crate::called::forget(data, &p); crate::looks::forget(data, &p); }
    if own {
        t.notes += left_behind(db, data);
        let c = cleared_keys(db, data); if !c.is_empty() { forget_clip(db, data, &c); }
        crate::cmd::export::exported_tidy(data);
    }
    if t != Tidy::default() { log::info!("[keeper] tidied up: {} library entries and {} script notes without a file, {} AI files of deleted scripts", t.scripts, t.stats, t.notes); }
    t
}

#[cfg(test)]
mod tests {
    /// new bug 3: a deleted draft leaves no hidden copy, a living one keeps its own
    #[test]
    fn a_deleted_draft_leaves_no_copy() {
        let d = std::env::temp_dir().join(format!("steamytoy-lastgood-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        for s in ["drafts", "last good", crate::fix::FOLDER] { std::fs::create_dir_all(d.join(s)).unwrap(); }
        let make = |f: &std::path::Path| { std::fs::write(f, "{}").unwrap(); let k = crate::sfile::last_good_in(&d, f).unwrap(); std::fs::write(&k, "{}").unwrap(); k };
        let (a, b, x) = (d.join("drafts").join("A.steamyscript"), d.join("drafts").join("B.steamyscript"), d.join(crate::fix::FOLDER).join("X.steamyscript"));
        let (ka, kb, kx) = (make(&a), make(&b), make(&x));
        let list = d.join("list.json"); let kl = make(&list);
        assert!(super::lone_copies(&d).is_empty(), "everybody lives");
        std::fs::remove_file(&a).unwrap();
        assert_eq!(super::lone_copies(&d), [ka.clone()]);
        std::fs::rename(&b, d.join("drafts").join("B new.steamyscript")).unwrap();
        assert_eq!(super::lone_copies(&d).len(), 2, "a renamed draft's old copy too");
        super::forget_copies(&d, &d.join(crate::fix::FOLDER));
        assert!(!kx.exists() && ka.exists() && kb.exists() && kl.exists(), "Privacy: only that folder's copies");
        let _ = std::fs::remove_dir_all(&d);
    }
    use super::*;
    fn place(n: &str) -> (PathBuf, Db) {
        let d = std::env::temp_dir().join(format!("steamytoy-keeper-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        for s in ["drafts", "watch", "beats", "clips"] { std::fs::create_dir_all(d.join(s)).unwrap(); }
        let db = Db::open(&d).unwrap(); (d, db)
    }
    fn script(p: &Path) { std::fs::write(p, r#"{"metadata":{"creator":"steamytoy auto-gen","steamytoy_auto":{"engine":"gen"}},"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap(); }
    fn video(db: &Db, d: &Path, key: &str) { db.test_video(key, &d.join("clips").join(format!("{key}.mp4")).to_string_lossy()); }
    fn run<T>(f: impl std::future::Future<Output = T>) -> T { tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(f) }
    /// as after a restart: what's known comes from the file again
    fn restart(d: &Path) { LEDGERS.lock().remove(d); }

    /// bug hunt B15: a folder of drafts deleted at once takes the scripts' own names along, so a new one never wears an old name
    #[test]
    fn a_deleted_folder_takes_its_names_along() {
        let (d, db) = place("b15"); let (a, b) = (d.join("drafts").join("A.steamyscript"), d.join("clips").join("B.steamyscript"));
        for p in [&a, &b] { script(p); crate::called::set(&d, &p.to_string_lossy(), "slow one"); }
        forget_folder(&d, &d.join("drafts"));
        assert_eq!((crate::called::of(&d, &a.to_string_lossy()).as_str(), crate::called::of(&d, &b.to_string_lossy()).as_str()), ("", "slow one"));
        // one that vanished from steamytoy's own folder, outside of it
        crate::called::set(&d, &a.to_string_lossy(), "gone one"); std::fs::remove_file(&a).unwrap();
        tidy(&db, &d, true);
        assert_eq!((crate::called::of(&d, &a.to_string_lossy()).as_str(), crate::called::of(&d, &b.to_string_lossy()).as_str()), ("", "slow one"));
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }
    /// bug hunt B20: another file at the video's place: what was read in the old one goes, a second look at the same file keeps it
    #[test]
    fn another_file_there_starts_anew() {
        let (d, db) = place("b20"); let v = d.join("clips").join("A.mp4"); std::fs::write(&v, "one").unwrap(); let vs = v.to_string_lossy().into_owned();
        std::fs::create_dir_all(d.join("seen")).unwrap();
        let beats = d.join("beats").join(format!("{}-v1.json", print("file:a.mp4")));
        let (bar, other) = (d.join("seen").join("file_a.mp4.400-900-40.bar12.json"), d.join("seen").join("file_a.mp4x.400-900-40.bar12.json"));
        for p in [&beats, &bar, &other] { std::fs::write(p, "x").unwrap(); }
        for _ in 0..2 { crate::gpu::fresh(&d, "file:a.mp4", &vs); assert!(beats.exists() && bar.exists() && other.exists(), "the same file"); }
        std::fs::write(&v, "another").unwrap(); crate::gpu::fresh(&d, "file:a.mp4", &vs);
        assert!(!beats.exists() && !bar.exists() && other.exists());
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn deleted_is_deleted_everywhere_and_stays_so() {
        let (d, db) = place("a");
        video(&db, &d, "A"); video(&db, &d, "B");
        let (a, b) = (d.join("drafts").join("A steamyproscript vibe.funscript"), d.join("drafts").join("B steamyproscript vibe.funscript"));
        for (k, p) in [("A", &a), ("B", &b)] { script(p); let s = p.to_string_lossy(); db.add_auto(k, "vibrate", &s).unwrap(); db.set_auto_script(k, &s).unwrap(); db.test_stat(&s); }
        let note = |k: &str, s: &str| d.join("watch").join(format!("{}-{s}", print(k)));
        for f in [note("A", "v7.json"), note("A", "b1.json"), note("A", "part.bin"), note("B", "v7.json"), d.join("beats").join(format!("{}-v1.json", print("A")))] { std::fs::write(f, "x").unwrap(); }
        let g = run(remove(&db, &d, "A", &a, May::Auto, true)).unwrap();
        assert_eq!(g, Gone { how: "gone".into(), notes: 4, left: 0 });
        assert!(!a.exists() && db.script_rows(&a.to_string_lossy()) == 0 && db.autos("A").is_empty());
        assert!(b.exists() && note("B", "v7.json").exists() && db.script_rows(&b.to_string_lossy()) == 3);   // the other video keeps everything
        // a late save can't bring it back, and old notes that come back aren't used – also after a restart
        restart(&d);
        assert!(script_deleted(&d, &a.to_string_lossy()) && notes_deleted(&d, "A") && !notes_deleted(&d, "B"));
        std::fs::write(note("A", "v7.json"), "from another PC").unwrap();
        assert_eq!(tidy(&db, &d, true), Tidy { scripts: 0, stats: 0, notes: 1 });
        // a new one on purpose: it's a normal script again
        script(&a); saved(&d, "A", &a.to_string_lossy()); std::fs::remove_file(&a).unwrap(); restart(&d);
        assert!(!script_deleted(&d, &a.to_string_lossy()));
        // nothing readable in the file: only fingerprints
        assert!(!std::fs::read_to_string(d.join("deleted.json")).unwrap().contains("steamyproscript"));
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    /// 1.184.0: Undo brings back everything that went, exactly; too late or twice brings back nothing; a new script is never written over
    #[test]
    fn undo_brings_all_of_it_back() {
        let (d, db) = place("undo"); std::fs::create_dir_all(d.join("seen")).unwrap(); video(&db, &d, "A");
        let a = d.join("drafts").join("A steamybeatscript vibe.funscript"); script(&a); let s = a.to_string_lossy().into_owned();
        db.add_auto("A", "vibrate", &s).unwrap(); db.set_auto_script("A", &s).unwrap(); db.set_script_choice("A", "classic").unwrap(); crate::called::set(&d, &s, "slow one");
        let note = d.join("watch").join(format!("{}-v7.json", print("A"))); let eye = d.join("seen").join(format!("{}-e7.json", print("A"))); let bar = d.join("seen").join("a.dot.bar3.json");
        for f in [&note, &eye, &bar] { std::fs::write(f, "x").unwrap(); }
        let all = |db: &Db| (std::fs::read(&a).ok(), std::fs::metadata(&a).and_then(|m| m.modified()).ok(), [&note, &eye, &bar].map(|f| f.exists()), db.autos("A"), db.script_rows(&s), db.script_choice("A"), crate::called::of(&d, &s), notes_deleted(&d, "A"));
        let was = all(&db); assert!(was.0.is_some() && was.2 == [true; 3] && was.4 > 0);
        let go = |db: &Db| { let id = keep(db, &d, "A", std::slice::from_ref(&a)).unwrap(); run(remove(db, &d, "A", &a, May::Auto, true)).unwrap(); id };
        let id = go(&db); let gone = all(&db); assert!(gone.0.is_none() && gone.2 == [false; 3] && gone.4 == 0 && gone.7, "really gone at once: {gone:?}");
        back(&db, id).unwrap(); assert_eq!(all(&db), was); assert!(!script_deleted(&d, &s)); assert!(back(&db, id).is_err(), "once is enough");
        let id = go(&db); keep_end(id); assert!(back(&db, id).is_err() && !a.exists(), "too late");
        script(&a); db.add_auto("A", "vibrate", &s).unwrap(); let id = go(&db); std::fs::write(&a, "a new one").unwrap();
        assert!(back(&db, id).is_err()); assert_eq!(std::fs::read(&a).unwrap(), b"a new one");
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn a_script_in_use_is_not_called_deleted() {
        let (d, db) = place("b"); video(&db, &d, "A");
        let a = d.join("drafts").join("A steamyproscript vibe.funscript"); script(&a); db.add_auto("A", "vibrate", &a.to_string_lossy()).unwrap();
        let n = d.join("watch").join(format!("{}-v7.json", print("A"))); std::fs::write(&n, "x").unwrap();
        #[cfg(windows)] {
            use std::os::windows::fs::OpenOptionsExt;
            let hold = std::fs::OpenOptions::new().read(true).share_mode(1).open(&a).unwrap();   // (others may read, not delete)
            assert!(run(remove(&db, &d, "A", &a, May::Auto, true)).is_err());
            assert!(a.exists() && n.exists() && db.autos("A").len() == 1 && !notes_deleted(&d, "A"));   // nothing half done
            drop(hold);
            // the AI's file in use: the script goes, and it says what's left; the next start takes it
            let hold = std::fs::OpenOptions::new().read(true).share_mode(1).open(&n).unwrap();
            assert_eq!(run(remove(&db, &d, "A", &a, May::Auto, true)).unwrap(), Gone { how: "gone".into(), notes: 0, left: 1 });
            drop(hold); restart(&d);
            assert_eq!(tidy(&db, &d, true).notes, 1); assert!(!n.exists());
        }
        // a real funscript never goes
        let real = d.join("clips").join("A.funscript"); std::fs::write(&real, r#"{"actions":[{"at":0,"pos":0}]}"#).unwrap();
        for m in [May::Auto, May::Edited, May::Listed] { assert!(run(remove(&db, &d, "A", &real, m, true)).is_err() && real.exists()); }
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn tidy_takes_ghosts_and_leaves_a_drive_that_is_off() {
        let (d, db) = place("c"); for k in ["A", "B", "C"] { video(&db, &d, k); }
        let ghost = d.join("drafts").join("A steamyproscript vibe.funscript").to_string_lossy().into_owned();
        let moved = d.parent().unwrap().join("steamytoy-keeper-out.vib.funscript").to_string_lossy().into_owned();   // (the folder is there)
        let off = "Q:\\not here\\C.vib.funscript".to_string();
        for (k, p) in [("A", &ghost), ("B", &moved), ("C", &off)] { db.add_auto(k, "vibrate", p).unwrap(); db.set_auto_script(k, p).unwrap(); db.test_stat(p); }
        assert_eq!(tidy(&db, &d, true), Tidy { scripts: 1, stats: 0, notes: 0 });
        assert_eq!(tidy(&db, &d, false), Tidy { scripts: 1, stats: 0, notes: 0 });
        assert_eq!((db.script_rows(&ghost), db.script_rows(&moved), db.script_rows(&off)), (0, 0, 3));
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    /// 1.189.1 (TODO 267): a handmade funscript goes, a broken one too, but it's never gone for good; the next handmade one takes over,
    /// then a Beat; one of steamytoy's own is refused here. (The recycle bin itself is only used in the program)
    #[test]
    fn a_handmade_one_goes_but_is_kept() {
        let (d, db) = place("hand"); video(&db, &d, "A"); let v = PathBuf::from(db.list().unwrap()[0].video_path.clone()); std::fs::create_dir_all(v.parent().unwrap()).unwrap();
        let (a, b, beat) = (v.with_extension("funscript"), v.with_extension("vib.funscript"), d.join("drafts").join("A steamybeatscript vibe.funscript"));
        std::fs::write(&a, "{ this is broken").unwrap(); std::fs::write(&b, r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}]}"#).unwrap(); script(&beat);
        assert!(run(hand_away(&beat, &d, false)).is_err() && beat.exists(), "steamytoy's own goes another way");
        let names = || std::fs::read_dir(hand_dir(&d)).map(|r| r.flatten().map(|e| std::fs::read_to_string(e.path()).unwrap()).collect::<Vec<_>>()).unwrap_or_default();
        assert_eq!(run(hand_away(&a, &d, false)).unwrap(), "aside"); assert!(!a.exists()); assert_eq!(names(), ["{ this is broken"], "word for word");
        // what the library does with it: the other handmade one, then the Beat
        db.set_hand_script("A", &a.to_string_lossy()).unwrap(); db.add_auto("A", "vibrate", &beat.to_string_lossy()).unwrap(); db.set_script_choice("A", "fun").unwrap();
        let now = || { let r = db.list().unwrap().remove(0); (PathBuf::from(r.script_path), r.auto, db.script_choice("A")) };
        db.forget_script(&a.to_string_lossy()).unwrap(); next_hand(&db, "A"); assert_eq!(now(), (b.clone(), false, "fun".into()));
        std::fs::remove_file(&b).unwrap(); db.forget_script(&b.to_string_lossy()).unwrap(); next_hand(&db, "A"); next_script(&db, "A"); assert_eq!(now(), (beat.clone(), true, String::new()));
        assert!(run(hand_away(&v, &d, false)).is_err(), "never the video");
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    /// Nothing but the keeper deletes a steamyscript or the AI's notes: a new button that does it its own way fails here
    #[test]
    fn only_one_door() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src"); let mut bad = vec![];
        let mut files: Vec<PathBuf> = std::fs::read_dir(src.join("cmd")).unwrap().chain(std::fs::read_dir(&src).unwrap()).flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "rs")).collect();
        files.retain(|p| !["keeper.rs", "library.rs"].iter().any(|n| p.ends_with(n)));
        for f in &files {
            for (i, l) in std::fs::read_to_string(f).unwrap().lines().enumerate() {
                if ["library::erase", "library::delete_edited", "library::wipe_one", "forget_script(", "forget_script_path"].iter().any(|w| l.contains(w)) && !l.contains("pub fn ") { bad.push(format!("{}:{}", f.file_name().unwrap().to_string_lossy(), i + 1)); }
            }
        }
        assert!(files.len() > 20 && bad.is_empty(), "these delete a script past the keeper: {bad:?}");
    }

    /// STEAMY_DB=<folder with a copy of library.db> STEAMY_DATA=<the data folder its paths are in> – what tidy would take out
    #[test]
    #[ignore]
    fn tidy_a_copy() {
        let (Ok(c), Ok(data)) = (std::env::var("STEAMY_DB"), std::env::var("STEAMY_DATA")) else { return };
        let db = Db::open(Path::new(&c)).unwrap(); println!("{:?}", tidy(&db, Path::new(&data), false));
        let k = cleared_keys(&db, Path::new(&data)); println!("cleared clips {}, of them with settings {}", k.len(), k.iter().filter(|k| db.all_video_settings().unwrap().contains_key(*k)).count());
        println!("again: {:?}, videos {}", tidy(&db, Path::new(&data), false), db.list().unwrap().len());
    }

    /// (1.151.5) the last script takes the clip's feel, timing, sound and its "exported" note along. Another script or a funscript of its own
    /// keeps them, and so does a clip that never had one
    #[test]
    fn the_last_script_takes_the_clips_settings() {
        let (d, db) = place("cs"); std::fs::create_dir_all(d.join("sound-cache")).unwrap();
        let vs = |o: i32| crate::store::VideoSettings { offset_ms: o, ..Default::default() };
        let snd = |k: &str| d.join("sound-cache").join(autoscript::cache_path(&d.join("clips").join(format!("{k}.mp4"))).unwrap().file_name().unwrap());
        let mut path = HashMap::new();
        for k in ["A", "B", "C", "N"] {   // A: one script · B: two · C: one and a funscript of its own · N: never one
            video(&db, &d, k); std::fs::write(d.join("clips").join(format!("{k}.mp4")), k).unwrap(); std::fs::write(snd(k), "x").unwrap(); db.set_video_settings(k, &vs(120)).unwrap();
            if k != "N" { let p = d.join("drafts").join(format!("{k} steamybeatscript vibe.funscript")); script(&p); db.add_auto(k, "vibrate", &p.to_string_lossy()).unwrap(); path.insert(k, p); }
        }
        let b2 = d.join("drafts").join("B steamyheroscript vibe.funscript"); script(&b2); db.add_auto("B", "vibrate+hero", &b2.to_string_lossy()).unwrap();
        let own = d.join("clips").join("C.funscript"); std::fs::write(&own, r#"{"actions":[{"at":0,"pos":0}]}"#).unwrap(); db.set_script_path("C", &own.to_string_lossy());
        let ex = d.join("drafts").join("exported.json");
        std::fs::write(&ex, serde_json::to_string(&["A", "B"].map(|k| (path[k].to_string_lossy().to_lowercase(), 1)).into_iter().collect::<HashMap<_, _>>()).unwrap()).unwrap();
        for k in ["A", "B", "C"] { run(remove(&db, &d, k, &path[k], May::Auto, true)).unwrap(); }
        let there = |k: &str| (db.video_settings(k, 0).offset_ms == 120, snd(k).exists());
        assert_eq!(["A", "B", "C", "N"].map(there), [(false, false), (true, true), (true, true), (true, true)]);
        assert_eq!(cleared_keys(&db, &d), vec!["A".to_string()]); assert!(!ex.exists(), "nothing to remember: no file");
        // what an older steamytoy left goes at the next start, also after a restart; only the clip whose script was deleted
        db.set_video_settings("A", &vs(120)).unwrap(); std::fs::write(snd("A"), "x").unwrap(); restart(&d); tidy(&db, &d, true);
        assert_eq!(["A", "B", "C", "N"].map(there), [(false, false), (true, true), (true, true), (true, true)]);
        // a new script: it's a normal clip again
        script(&path["A"]); db.add_auto("A", "vibrate", &path["A"].to_string_lossy()).unwrap(); saved(&d, "A", &path["A"].to_string_lossy()); assert!(!cleared(&db, &d, "A"));
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    /// (1.117.6) what deleted scripts left behind goes at the start; what belongs to a script that's there stays
    #[test]
    fn left_behind_goes() {
        let (d, db) = place("lb"); std::fs::create_dir_all(d.join("seen")).unwrap();
        video(&db, &d, "A"); video(&db, &d, "B");
        let a = d.join("drafts").join("A steamybeatscript vibe.funscript"); script(&a); db.add_auto("A", "vibrate", &a.to_string_lossy()).unwrap();
        let h = d.join("drafts").join("A steamyheroscript vibe.funscript"); script(&h); db.add_auto("A", "vibrate+hero", &h.to_string_lossy()).unwrap();
        let keep = [d.join("watch").join(format!("{}-v7.json", print("A"))), d.join("seen").join(format!("{}-e7.json", print("A"))), d.join("seen").join("a.400-900-40.bar4.json")];
        let go = [d.join("watch").join(format!("{}-v7.json", print("B"))), d.join("beats").join(format!("{}-v1.json", print("B"))), d.join("seen").join(format!("{}-e7.json", print("B"))), d.join("seen").join("b.400-900-40.bar4.json")];
        for f in keep.iter().chain(&go) { std::fs::write(f, "x").unwrap(); }
        let n = tidy(&db, &d, true).notes;
        assert!(keep.iter().all(|f| f.exists()), "a script that's there keeps its notes");
        assert!(go.iter().all(|f| !f.exists()) && n >= 4, "left behind: gone ({n})");
        // the Hero script goes: its readings go, Beat's notes stay with the Beat script
        let _ = std::fs::remove_file(&h); tidy(&db, &d, true);
        assert!(!keep[2].exists() && keep[0].exists() && keep[1].exists());
        let _ = std::fs::remove_dir_all(&d);
    }
}
