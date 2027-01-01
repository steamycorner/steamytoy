//! The video library: videos that have a funscript with the same name, from the folders the user added.

use crate::store::{now_secs, Db, SettingsStore};
use anyhow::Result;
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

/// Progress while the library is synced: (what is being read, videos found so far).
pub type Progress<'a> = &'a (dyn Fn(&str, usize) + Send + Sync);
pub const VIDEO_EXTS: [&str; 4] = ["mp4", "m4v", "webm", "mov"];

#[derive(Serialize, Clone, Default)]
pub struct ScanSummary {
    pub videos: usize,
    pub folder_pairs: usize,
    pub orphans: usize,
    pub errors: Vec<String>,
    /// 1.3.26 – steamyscripts that found their video again (it was renamed): renamed along
    pub relinked: usize,
}
/// Counted while folders are read (one scan at a time).
static RELINKED: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// A folder that is another program's media library (its own index `metadata.json` + an `images` folder, every file in a
/// folder of its own): never read or written as a video folder, and nothing of steamytoy's goes in there.
pub fn is_foreign_library(p: &Path) -> bool {
    p.join("metadata.json").is_file() && p.join("images").is_dir()
}
/// Is this file somewhere inside such a library?
pub fn in_foreign_library(p: &Path) -> bool { p.ancestors().skip(1).any(is_foreign_library) }

pub fn is_auto_script(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .map(|v| v["metadata"]["creator"].as_str().unwrap_or("").contains("steamytoy auto"))
        .unwrap_or(false)
}

/// The script for a video file: "name.funscript", else a steamyscript next to it or in the fallback folder
/// (the version for vibrators first). Returns (path, is_auto).
pub fn script_for_file(video: &Path) -> Option<(PathBuf, bool)> {
    let real = video.with_extension("funscript");
    if real.exists() {
        return Some((real, false));
    }
    // (1.127.0) someone else's steamyscript beside the clip plays like a real funscript
    let ss = video.with_extension(crate::sfile::EXT);
    if ss.exists() && !crate::autoscript::is_ours(&ss) { return Some((ss, false)); }
    // (1.4.4) only a script made for vibrators (Clip.vib.funscript)
    let vib = video.with_extension("vib.funscript");
    if vib.exists() && !crate::autoscript::is_ours(&vib) { return Some((vib, false)); }
    let autos = autos_for_file(video);
    crate::autoscript::pick_version(&autos, "vibrate").map(|(_, p)| (PathBuf::from(p), true))
}

/// (1.130.0, TODO 182) steamytoy's own steamyscripts in these folders with the size of their video (the fingerprint's, else
/// the card's): (path, size). A folder is read again only when something in it was added, removed or renamed.
pub(crate) fn by_print(dirs: &[PathBuf]) -> Vec<(PathBuf, u64)> { dirs.iter().flat_map(|d| steamies_in(d)).filter(|x| x.1 > 0).map(|x| (x.0, x.1)).collect() }
/// (1.213.0) every steamyscript in a folder: (path, its video's size, its video's file name in small letters), 0 / "" = it doesn't say
pub(crate) fn steamies_in(d: &Path) -> Vec<(PathBuf, u64, String)> {
    type List = Vec<(PathBuf, u64, String)>;
    static CACHE: std::sync::Mutex<Vec<(PathBuf, Option<std::time::SystemTime>, List)>> = std::sync::Mutex::new(Vec::new());
    let mt = std::fs::metadata(d).and_then(|m| m.modified()).ok();
    if mt.is_none() { return vec![]; }
    let mut c = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(e) = c.iter().find(|e| e.0 == *d && e.1 == mt) { return e.2.clone(); }
    let list: List = std::fs::read_dir(d).map(|r| r.filter_map(|e| e.ok()).map(|e| e.path())
        .filter(|p| crate::sfile::is_steamy(p) && p.is_file())
        .filter_map(|p| { let v = crate::sfile::head(&p)?; let card = &v["metadata"]["steamytoy_id"]["video"];
            let size = v["steamy"]["print"]["size"].as_u64().filter(|s| *s > 0).or_else(|| card["size"].as_u64()).unwrap_or(0);
            let name = card["name"].as_str().or_else(|| v["metadata"]["steamyfix"]["video"].as_str().and_then(|v| v.rsplit(['/', '\\']).next())).unwrap_or("").to_lowercase();
            Some((p, size, name)) })
        .collect()).unwrap_or_default();
    c.retain(|e| e.0 != *d);
    // (written this very moment: Windows' clock for folders is coarse, a second file could come under the same time)
    if mt.is_some_and(|t| t.elapsed().is_ok_and(|e| e.as_millis() > 50)) { c.push((d.to_path_buf(), mt, list.clone())); }
    list
}

/// Every steamyscript version of a video file – next to it, else in the fallback folder: (kind, path)
pub fn autos_for_file(video: &Path) -> Vec<(String, String)> { autos_for_file_but(video, &|_| false) }
/// (bug hunt B16) Was this script made for another video that only has the same file name? Its card says another size, and the library
/// knows such a video. (1.213.0: whatever that one is called by now: clips that got new numbers swapped their scripts.) A better copy that took the old one's place under its name keeps its scripts: then no video has the old size
pub fn anothers(db: &Db, video: &Path, script: &Path) -> bool {
    if script.parent() == video.parent() { return false; }
    let Some(size) = crate::autoscript::read_card(script).and_then(|c| c["video"]["size"].as_u64()).filter(|s| *s > 0) else { return false };
    std::fs::metadata(video).is_ok_and(|m| m.len() != size) && db.another_with_size(video, size)
}
/// … leaving out what `not` says isn't this video's
pub fn autos_for_file_but(video: &Path, not: &dyn Fn(&Path) -> bool) -> Vec<(String, String)> {
    let Some(stem) = video.file_stem().and_then(|s| s.to_str()) else { return vec![] };
    let fb = crate::autoscript::fallback_dir();
    let drafts = crate::autoscript::drafts_dir();
    // (1.3.26) your steamyscript folder ("One folder")
    let nm = crate::autoscript::naming();
    let own_dir = (nm.place == "folder" && !nm.dir.trim().is_empty()).then(|| PathBuf::from(nm.dir.trim()));
    // (1.3.18) per kind a Classic and a Pro version can exist side by side – the first found of each
    let mut out: Vec<(String, String)> = vec![];
    for kind in crate::autoscript::KINDS {
        let names = crate::autoscript::file_names_for(stem, kind);
        let mut cands: Vec<PathBuf> = names.iter().map(|n| video.with_file_name(n)).collect();
        if let Some(d) = &own_dir { cands.extend(names.iter().map(|n| d.join(n))); }
        cands.extend(names.iter().map(|n| fb.join(n)));
        cands.extend(names.iter().map(|n| drafts.join(n)));   // (1.68.0) the drafts
        for p in cands {
            if !p.exists() || not(&p) { continue; }
            // only names of exactly this kind (the "any" names would also find nothing else – they carry no toy word)
            if p.file_stem().and_then(|s| s.to_str()).map(|s| crate::autoscript::parse_name(s).1 != Some(kind)).unwrap_or(true) { continue; }
            let ps = p.to_string_lossy().into_owned();
            let slot = crate::autoscript::slot(kind, &ps);
            if !out.iter().any(|x| x.0 == slot) { out.push((slot, ps)); }
        }
    }
    // (1.127.0, TODO 140) steamyscripts: in the drafts, beside the clip (exported) or in your folders. (1.213.0, TODO 341) Whose one is stands
    // inside: the size of its video (also after a rename or a move, TODO 182), else the video's name. Beside the clip its file name counts too.
    // Of several versions the newest one comes first, then the one made last; before, it was the one with the lowest number in its name
    {
        let vname = video.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        let vsize = std::fs::metadata(video).map(|m| m.len()).unwrap_or(0);
        let low = stem.to_lowercase();
        let mut dirs: Vec<(PathBuf, bool)> = vec![(drafts.clone(), true), (fb.clone(), true)];
        if let Some(par) = video.parent() { dirs.push((par.to_path_buf(), false)); }
        if let Some(d) = &own_dir { dirs.push((d.clone(), true)); }
        let mut got: Vec<(String, u32, i64, PathBuf)> = vec![];
        for (d, shared) in dirs {
            for (p, size, name) in steamies_in(&d) {
                let named = !shared && p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| crate::sfile::plain_base(s).to_lowercase() == low);
                let mine = (vsize > 0 && size == vsize) || name == vname || named;
                if !mine || got.iter().any(|g| g.3 == p) || (shared && not(&p)) { continue; }
                let Some((k, way)) = crate::autoscript::kind_of_file(&p) else { continue };
                let version = crate::sfile::what_is(&p).map_or(0, |w| w.1);
                got.push((crate::autoscript::slot_for(k, way), version, crate::autoscript::made_at(&p).unwrap_or(0), p));
            }
        }
        got.sort_by(|a, b| (b.1, b.2).cmp(&(a.1, a.2)));
        for (slot, _, _, p) in got { if !out.iter().any(|x| x.0 == slot) { out.push((slot, p.to_string_lossy().into_owned())); } }
    }
    // (1.3.26) "Works in other players": the one under the video's own name – known by what's inside; (1.4.4) and the
    // vibrator version as Clip.vib.funscript
    // (1.90.0: always – that's how every exported one is called since 1.68.0, so it's found again in a folder that's new here)
    {
        for f in [video.with_extension("funscript"), video.with_extension("vib.funscript")] {
            if let Some((k, way)) = f.is_file().then(|| crate::autoscript::kind_of_file(&f)).flatten() {
                let slot = crate::autoscript::slot_for(k, way);
                if !out.iter().any(|x| x.0 == slot) { out.push((slot, f.to_string_lossy().into_owned())); }
            }
        }
    }
    out
}

/// 1.3.26 – the folder's steamyscripts whose video isn't there by name: the ID card says which video (its size) – one
/// video of that size in the same folder (renamed) → the steamyscript is renamed along. Returns old → new.
fn relink_orphans(files: &[PathBuf], db: &Db) -> Vec<(PathBuf, PathBuf)> {
    use crate::autoscript::{read_card, is_ours, fit_name, name_tail, kind_of_file};
    let mut moved = vec![];
    let vids: Vec<(&PathBuf, u64)> = files.iter()
        .filter(|p| p.extension().and_then(|x| x.to_str()).is_some_and(|x| VIDEO_EXTS.contains(&x.to_lowercase().as_str())))
        .map(|p| (p, std::fs::metadata(p).map(|m| m.len()).unwrap_or(0))).collect();
    for p in files.iter().filter(|p| crate::sfile::is_script(p)) {
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let ss = crate::sfile::is_steamy(p);
        let (base, _) = if ss { (crate::sfile::plain_base(stem), true) } else { crate::autoscript::base_name(stem) };
        if VIDEO_EXTS.iter().any(|x| p.with_file_name(format!("{base}.{x}")).exists()) { continue; }
        let Some(card) = read_card(p) else { continue };
        let (Some(vname), Some(size)) = (card["video"]["name"].as_str(), card["video"]["size"].as_u64()) else { continue };
        if size == 0 || p.with_file_name(vname).exists() || !is_ours(p) { continue; }   // its video is there (a "– Wild" or shortened name)
        let dir = p.parent().unwrap_or(Path::new(""));
        let same: Vec<&PathBuf> = vids.iter().filter(|(v, s)| *s == size && v.parent() == Some(dir)).map(|(v, _)| *v).collect();
        let [v] = same.as_slice() else { continue };
        let vstem = v.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let old_vstem = Path::new(vname).file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let new = if ss {
            // CLIP - Beat v41 - vibrator.steamyscript → NEW - Beat v41 - vibrator.steamyscript
            let tail = stem.strip_prefix(crate::sfile::plain_base(stem)).unwrap_or("");
            crate::sfile::with_tail(dir, vstem, tail)
        } else if stem == old_vstem { v.with_extension("funscript") } else {
            let tail = stem.strip_prefix(old_vstem).map(|t| t.to_string()).unwrap_or_else(|| { let (k, way) = kind_of_file(p).unwrap_or(("any", "classic")); name_tail(k, way) });
            dir.join(fit_name(dir, vstem, &tail))
        };
        if new.try_exists().unwrap_or(true) { continue; }
        if crate::keeper::rename(db, &crate::store::data_dir(), p, &new).is_ok() {
            log::info!("[library] a steamyscript found its video again: {} → {}", p.display(), new.display());
            moved.push((p.clone(), new));
        }
    }
    moved
}

fn scan_folder(dir: &Path, db: &Db, scan_gen: i64, all_videos: bool, progress: Progress, found: &mut usize) -> Result<(usize, Vec<(String, String)>)> {
    let mut pairs = 0;
    let mut orphans = vec![];
    let label = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| dir.to_string_lossy().into_owned());
    progress(&label, *found);
    let mut bad = vec![];
    // (another program's library inside it is left out, see is_foreign_library)
    let mut files: Vec<PathBuf> = walkdir::WalkDir::new(dir).follow_links(false).into_iter().filter_entry(|e| !(e.file_type().is_dir() && is_foreign_library(e.path()))).filter_map(|e| e.map_err(|e| bad.push(e.path().unwrap_or(dir).to_path_buf())).ok()).filter(|e| e.file_type().is_file() || e.path().is_file()).map(|e| e.path().to_path_buf()).collect();
    for b in &bad { db.still_there(b, scan_gen); }   // (1.19.0: what couldn't be read isn't gone)
    // (1.3.26) steamyscripts of renamed videos go along first
    for (old, new) in relink_orphans(&files, db) {
        if let Some(f) = files.iter_mut().find(|f| **f == old) { *f = new; }
        RELINKED.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }
    for pb in &files {
        let p = pb.as_path();
        let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if ext == "funscript" || ext == crate::sfile::EXT {
            // multi-axis files like name.twist.funscript are not the main script
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let (base, _) = if ext == crate::sfile::EXT { (crate::sfile::plain_base(stem), true) } else { crate::autoscript::base_name(stem) };
            let tail = Path::new(stem).extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
            // (1.117.11) a test lab's scripts made elsewhere, beside each clip: no script of the clip's own (`farm_tail`)
            if farm_tail(stem) { continue; }
            if ext != crate::sfile::EXT && Path::new(stem).extension().is_some() && (["twist", "roll", "pitch", "surge", "sway", "vib", "pump", "valve", "suck"].contains(&tail.as_str())
                || (tail.starts_with("vib") && tail.len() > 3 && tail[3..].chars().all(|c| c.is_ascii_digit()))) {   // (1.66.18: Clip.vib2.funscript too)
                continue;
            }
            let has_video = VIDEO_EXTS.iter().any(|x| p.with_file_name(format!("{base}.{x}")).try_exists().unwrap_or(true))
                // (1.3.26) a "– Wild" or shortened steamyscript: its ID card names a video that's there
                || crate::autoscript::read_card(p).and_then(|c| c["video"]["name"].as_str().map(|n| p.with_file_name(n).exists())).unwrap_or(false)
                // (1.99.2) an exported Fix, "Clip (2).funscript": its card names the video too
                || crate::fix::card(p).and_then(|c| c["video"].as_str().and_then(|v| Path::new(v).file_name().map(|n| p.with_file_name(n).exists()))).unwrap_or(false);
            if !has_video {
                orphans.push((p.to_string_lossy().into_owned(), stem.to_string()));
            }
            continue;
        }
        if !VIDEO_EXTS.contains(&ext.as_str()) {
            continue;
        }
        // (1.3.26) the versions: the ones the library knows (a "– Wild" one, a shortened name, your folder) first, then
        // those found by name – a sync no longer forgets what was saved
        let key = format!("file:{}", p.to_string_lossy().to_lowercase());
        let not = |s: &Path| anothers(db, p, s);   // (B16)
        let mut autos = db.autos(&key);
        autos.retain(|x| !not(Path::new(&x.1)));
        for a in autos_for_file_but(p, &not) { if !autos.iter().any(|x| x.0 == a.0) { autos.push(a); } }
        let real = p.with_extension("funscript");
        let vibf = p.with_extension("vib.funscript");
        let theirs = p.with_extension(crate::sfile::EXT);   // (1.127.0) someone else's steamyscript beside it
        let picked = if real.exists() { Some((real, false)) }
            else if theirs.exists() && !crate::autoscript::is_ours(&theirs) { Some((theirs, false)) }
            else if vibf.exists() && !crate::autoscript::is_ours(&vibf) { Some((vibf, false)) }   // (1.4.4) a script made for vibrators
            else { crate::autoscript::pick_version(&autos, "vibrate").map(|(_, s)| (PathBuf::from(s), true)) };
        let (script, auto_name) = match picked {
            Some((s, a)) => (s.to_string_lossy().into_owned(), a),
            None if all_videos => (String::new(), false), // shown in the library without a script
            None => continue,
        };
        let meta = std::fs::metadata(p).ok();
        let added = meta.as_ref().and_then(|m| m.created().ok().or(m.modified().ok()))
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64).unwrap_or(0);
        let vp = p.to_string_lossy().into_owned();
        let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
        let auto = !script.is_empty() && (auto_name || is_auto_script(Path::new(&script)));
        db.upsert(&key, "folder", &name, &vp, &script, "",
                  0.0, meta.map(|m| m.len() as i64).unwrap_or(0), added, auto, scan_gen)?;
        db.set_autos(&key, &autos)?;
        *found += 1;
        progress(&label, *found);
        if !script.is_empty() {
            pairs += 1;
        }
    }
    Ok((pairs, orphans))
}

/// A steamyscript a newer one replaces: put aside (see put_away). Refuses anything that isn't a steamyscript (a real
/// funscript is never touched).
pub async fn delete_auto(path: &Path, bin: &Path) -> std::result::Result<String, String> {
    may_delete(path)?;
    put_away(path, bin).await
}
/// (1.76.4, the user: "i swear my saved pro clips are still there and they did not get removed correctly") Delete and Cancel: gone
/// for good, nothing put aside. The same check, so never a real funscript.
pub async fn erase_auto(path: &Path) -> std::result::Result<String, String> { may_delete(path)?; erase(path).await }
/// Gone for good, without a check: only for files the caller knows are steamytoy's own. Returns "gone"
pub async fn erase(path: &Path) -> std::result::Result<String, String> {
    std::fs::remove_file(path).map_err(|e| format!("Couldn't delete it: {e}"))?;
    Ok("gone".into())
}
fn may_delete(path: &Path) -> std::result::Result<(), String> {
    if !path.is_file() { return Err("That steamyscript isn't there anymore.".into()); }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !is_auto_script(path) || !(crate::autoscript::base_name(stem).1 || crate::autoscript::read_card(path).is_some()) { return Err("That isn't a steamyscript – nothing was deleted.".into()); }
    Ok(())
}

/// 1.5.3 (user: "Wait but how do delete the script") – a script saved from steamyedit can go too, the same way. Any
/// other funscript is refused.
pub async fn delete_edited(path: &Path) -> std::result::Result<String, String> {
    if !path.is_file() { return Err("That script isn't there anymore.".into()); }
    let edited = crate::sfile::is_script(path)
        && crate::sfile::read(Path::new(path)).is_some_and(|v| v["metadata"]["steamyedit"] == true);
    if !edited { return Err("That script wasn't saved from edit – nothing was deleted.".into()); }
    erase(path).await
}

/// Is this script still there? (1.24.0: asked before an update is made, not after)
pub async fn can_put_away(path: &Path) -> std::result::Result<(), String> {
    if !path.is_file() { return Err("gone".into()); }
    Ok(())
}

/// A script moves to steamytoy's "deleted steamyscripts" folder. Returns the new path.
pub async fn put_away(path: &Path, bin: &Path) -> std::result::Result<String, String> {
    let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
    std::fs::create_dir_all(bin).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    // (1.26.0: two of the same name in one second: the second took the first one's place)
    let to = (1..).map(|n| bin.join(if n == 1 { format!("{stamp} {name}") } else { format!("{stamp}-{n} {name}") })).find(|p| !p.try_exists().unwrap_or(false)).unwrap();
    if std::fs::rename(path, &to).is_err() {
        // another drive (a NAS): copy, then remove
        std::fs::copy(path, &to).map_err(|e| e.to_string())?;
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(to.to_string_lossy().into_owned())
}

/// 1.59.0 – may "Delete all steamyscripts" take this file? Ok(way: "classic" / "pro" / "joi" / "fix"), else why not:
/// "gone", "handmade" (points written by hand), "edited" (changed or saved in steamyedit),
/// "no" (not one steamytoy made – a real funscript is never touched). Read from the file itself, never from a name alone.
pub fn wipe_check(path: &Path) -> std::result::Result<&'static str, &'static str> {
    if !path.is_file() || !crate::sfile::is_script(path) { return Err("gone"); }
    let Some(v) = crate::sfile::read(Path::new(path)) else { return Err("no") };
    let m = &v["metadata"];
    if m["steamyedit"] == true { return Err("edited"); }
    if m["steamyfix"].is_object() { return Ok("fix"); }
    if !m["creator"].as_str().unwrap_or("").contains("steamytoy auto") { return Err("no"); }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !(crate::autoscript::base_name(stem).1 || m["steamytoy_auto"].is_object() || crate::autoscript::read_card(path).is_some()) { return Err("no"); }
    if m["steamytoy_auto"]["handmade"].as_str().is_some_and(|s| !s.trim().is_empty()) { return Err("handmade"); }
    Ok(crate::autoscript::way_of_path(&path.to_string_lossy()))
}

/// 1.59.0 (the user: "No it should be 100% delete") – gone for good: a file in a folder is deleted, not put aside. Checked
/// again right here, so nothing but a steamyscript (wipe_check) is ever deleted. Returns "gone".
pub async fn wipe_one(path: &Path) -> std::result::Result<String, String> {
    wipe_check(path).map_err(|why| format!("not deleted ({why})"))?;
    std::fs::remove_file(path).map_err(|e| format!("couldn't delete it: {e}"))?;
    Ok("gone".into())
}

pub async fn scan(settings: &SettingsStore, db: &Db, progress: Progress<'_>) -> ScanSummary {
    RELINKED.store(0, std::sync::atomic::Ordering::Relaxed);
    let scan_gen = db.next_look(now_secs());
    let before = db.newest_id();
    let mut found = 0usize;
    let mut sum = ScanSummary::default();
    let lib_settings = settings.get().library;

    let mut folder_orphans = vec![];
    for f in lib_settings.folders.iter() {
        let p = PathBuf::from(f);
        if !p.exists() {
            sum.errors.push(format!("Folder not found: {f}"));
            db.still_there(&p, scan_gen);   // (1.19.0: a drive that is off – its videos keep their history and their steamyscripts)
            continue;
        }
        if is_foreign_library(&p) {
            log::info!("[library] {f} is another program's library, not a video folder: left out");
            continue;
        }
        match scan_folder(&p, db, scan_gen, lib_settings.all_video_folders.contains(f), progress, &mut found) {
            Ok((n, mut orph)) => {
                sum.folder_pairs += n;
                folder_orphans.append(&mut orph);
            }
            Err(e) => { sum.errors.push(format!("{f}: {e}")); db.still_there(&p, scan_gen); }
        }
    }
    sum.orphans += folder_orphans.len();
    sum.relinked = RELINKED.load(std::sync::atomic::Ordering::Relaxed);
    let _ = db.set_orphans("folder", &folder_orphans);
    // (1.90.0) what you did with a clip stays when one of its files is gone (twins.rs)
    let gone: std::collections::HashSet<String> = db.unseen(scan_gen).into_iter().map(|(k, _)| k).collect();
    if let Err(e) = db.settle_twins(&gone, before) { log::warn!("[library] the places of a clip: {e}"); }
    let _ = db.remove_unseen(scan_gen);   // (what an older version listed from elsewhere goes too)
    settings.update(|s| s.library.last_sync = now_secs());
    sum.videos = db.clips().map(|l| l.len()).unwrap_or(0);
    sum
}

/// What a dropped / chosen video is, and its script.
#[derive(Serialize, Clone, Default)]
pub struct VideoInfo {
    pub id: Option<i64>,
    pub key: String,
    pub name: String,
    pub video_path: String,
    pub script_path: Option<String>,
    pub script_source: String,
}

pub async fn resolve(path: &str, db: &Db) -> VideoInfo {
    let p = Path::new(path);
    let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
    // (1.90.0: the same video in two folders is one clip, whichever of its files was asked for)
    if let Some(row) = db.clip_at(path) {
        return VideoInfo {
            id: Some(row.id), key: row.key, name: row.name, video_path: row.video_path,
            script_source: "library".into(),
            script_path: (!row.script_path.is_empty()).then_some(row.script_path),
        };
    }
    let mut info = VideoInfo { id: None, key: format!("file:{}", path.to_lowercase()), name: name.clone(), video_path: path.into(), ..Default::default() };
    // 1. next to the video (real, or "name AUTO-GEN"), or in the steamyscript fallback folder
    if let Some((sp, auto)) = script_for_file(p) {
        info.script_path = Some(sp.to_string_lossy().into_owned());
        info.script_source = if auto { "auto".into() } else { "next to the video".into() };
        return info;
    }
    info
}

/// Save a steamyscript the same way real scripts are kept:
/// - it already exists (re-save after tuning) → overwrite that file
/// - folder video → next to the video (not writable → steamytoy's auto-gen folder)
/// Returns (path, where).
/// Where a steamyscript goes in steamytoy's own folder: the name it has there already – that one is put aside first –, or a
/// free one when another video has it.
async fn own_place(name: &str, vref: &crate::autoscript::VideoRef) -> PathBuf {
    let dir = crate::autoscript::fallback_dir();
    let at = |n: usize| dir.join(if n < 2 { format!("{name}.funscript") } else { format!("{name} {n}.funscript") });
    let mine = |p: &Path| crate::autoscript::read_card(p).and_then(|c| c["video"]["size"].as_u64()).is_none_or(|s| s == vref.size || vref.size == 0);
    let mut n = 1;
    while at(n).exists() && !mine(&at(n)) { n += 1; }
    let p = at(n);
    if p.exists() { let _ = put_away(&p, &deleted_dir()).await; }
    p
}
/// (1.64.0, the user: "Let me pick copies" → A) The copies "Keep both" left next to a steamyscript: same folder, same name up
/// to its tail (" steamybeatscript vibe"), then " – <label>", made the same way for the same toy and the same video. The library
/// remembers one version per kind; the others are found here. Returns (path, label), the given one first (label "" = the
/// plain name). A script under the video's own name ("Works in other players") has none.
pub fn copies_of(main: &str) -> Vec<(String, String)> {
    use crate::autoscript::{kind_of_file, parse_name, read_card, is_ours};
    let p = Path::new(main);
    let mut out = vec![(main.to_string(), String::new())];
    let (Some((kind, way)), Some(dir), Some(stem)) = (kind_of_file(p), p.parent(), p.file_stem().and_then(|s| s.to_str())) else { return out };
    // the plain name: the stem itself, or what's before its last " – " – by any word steamytoy ever used (steamyscript …)
    let base = if parse_name(stem).1.is_some() { stem } else {
        match stem.rfind(" – ").map(|i| &stem[..i]).filter(|b| parse_name(b).1.is_some()) { Some(b) => b, None => return out }
    };
    let video = |q: &Path| read_card(q).map(|c| c["video"]["name"].as_str().unwrap_or("").to_lowercase()).unwrap_or_default();
    let mine = video(p);
    out[0].1 = stem[base.len()..].trim_start_matches(" – ").trim().to_string();
    let Ok(rd) = std::fs::read_dir(dir) else { return out };
    for f in rd.flatten().map(|e| e.path()) {
        let Some(s) = f.file_stem().and_then(|s| s.to_str()) else { continue };
        if f == p || !f.extension().is_some_and(|e| e.eq_ignore_ascii_case("funscript")) { continue; }
        let label = if s == base { "" } else if let Some(l) = s.strip_prefix(base).and_then(|r| r.strip_prefix(" – ")) { l } else { continue };
        if !is_ours(&f) || kind_of_file(&f) != Some((kind, way)) || (!mine.is_empty() && video(&f) != mine) { continue; }
        out.push((f.to_string_lossy().into_owned(), label.trim().to_string()));
    }
    out
}

/// (1.68.0) may steamytoy change or replace this steamyscript by itself? Only a draft (or the farm's, which works next to the
/// videos). One that was exported – or made before drafts – lies in your folders and stays as it is.
pub fn draft_place(p: &Path) -> bool {
    !crate::autoscript::drafts_on() || p.parent().is_some_and(|d| same_dir(d, &crate::autoscript::drafts_dir()))
}
fn same_dir(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) { (Ok(x), Ok(y)) => x == y, _ => a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy()) }
}
pub fn deleted_dir() -> PathBuf { if cfg!(test) { std::env::temp_dir().join(format!("steamytoy-deleted-{}", std::process::id())) } else { crate::store::data_dir().join("deleted steamyscripts") } }

pub async fn save_auto(video_path: &str, name: &str, actions: &[(f64, f64)], params: &crate::autoscript::AutoParams,
                       existing: Option<String>, db: &Db, vref: &crate::autoscript::VideoRef, extra: &crate::autoscript::Extra) -> Result<(String, String)> {
    use crate::autoscript::{fallback_dir, parse_name, is_ours, fit_name, name_tail, naming, kind_of_file};
    // (1.213.0, TODO 341) one an older version of Beat or Hero made is never written over: every save writes the newest version, so moving a slider
    // turned a v38 you love into a v41 and the v38 was gone. The change becomes a script of its own beside it
    let way = crate::autoscript::way_of(params);   // (1.3.18) a Pro version is its own file next to the Classic one (1.18.0: a JOI version too)
    let newest = if matches!(way, "classic" | "hero") { crate::versions::newest(way) } else { 0 };
    let existing = existing.filter(|e| !crate::autoscript::drafts_on() || crate::sfile::what_is(Path::new(e)).is_none_or(|w| w.0 != way || w.1 >= newest));
    // (1.12.0) changed, not new: the version it was first made with stays on its card, whatever the file is called
    let changed = existing.as_deref().map(Path::new).filter(|p| kind_of_file(p) == Some((match params.toy.as_str() { "vibrate" => "vibrate", "stroke" => "stroke", _ => "any" }, crate::autoscript::way_of(params))));
    let extra = &crate::autoscript::Extra { first: changed.and_then(crate::autoscript::first_of), ..extra.clone() };
    let write_funscript = |p: &Path, t: &str, a: &[(f64, f64)], pr: &crate::autoscript::AutoParams| crate::autoscript::write_funscript_full(p, t, a, pr, Some(vref), Some(extra));
    let nm = naming();
    // the version this is: for vibrators or for strokers (an older one without a kind stays as it is)
    let kind: &str = if params.toy == "stroke" || params.toy == "vibrate" { &params.toy } else { "any" };
    let file_name = |n: &str| crate::autoscript::file_name_for(n, kind, way);
    let video = Path::new(video_path);
    // (1.68.0) one already exported (or made before drafts) isn't changed where it is: a change makes a new draft
    let in_drafts = |p: &Path| draft_place(p);
    // 1. re-save (only the same version – the other one gets its own file)
    if let Some(ex) = existing.filter(|e| {
        let p = Path::new(e);
        p.exists() && in_drafts(p) && ((p.file_stem().and_then(|s| s.to_str()).map(|s| parse_name(s).1 == Some(kind)).unwrap_or(false)
            && crate::autoscript::way_of_path(e) == way)
            // (1.66.14, the user: "it keeps creating new names for the copies") a kept copy ("… vibe – 2", "… – edited") that plays
            // is updated in place too – before, its name didn't pass and every self-save made one more copy ("– 2 2" …)
            || (is_ours(p) && kind_of_file(p) == Some((kind, way))))
    }) {
        write_funscript(Path::new(&ex), name, actions, params)?;
        return Ok((ex, "updated".into()));
    }
    let now = now_secs();
    let parent = video.parent().map(|x| x.to_path_buf()).unwrap_or_default();
    // 2. a video in a normal folder (1.3.26: where and how it's named from the settings; never over a file that isn't
    // steamytoy's; a long name shortened to fit)
    let stem = video.file_stem().and_then(|s| s.to_str()).unwrap_or("video").to_string();
    let key = format!("file:{}", video_path.to_lowercase());
    // (1.68.0, Idea 3) a new one is a draft in steamytoy's own folder until it's exported – never next to the video
    let drafts = crate::autoscript::drafts_on();
    // a video inside another program's library: nothing goes in there – steamytoy's own folder
    let foreign = in_foreign_library(video);
    let to_folder = drafts || foreign || (nm.place == "folder" && !nm.dir.trim().is_empty());
    let dir: PathBuf = if drafts { crate::autoscript::drafts_dir() } else if foreign { fallback_dir() } else if to_folder { let d = PathBuf::from(nm.dir.trim()); let _ = std::fs::create_dir_all(&d); d } else { parent.clone() };
    let tail = name_tail(kind, way);
    let named = |t: &str| dir.join(fit_name(&dir, &stem, t));
    let same_video = |p: &Path| crate::autoscript::read_card(p).and_then(|c| c["video"]["size"].as_u64()).map(|s| s == vref.size || vref.size == 0).unwrap_or(true);
    // "Works in other players": the chosen one gets the video's own name – only where no real funscript is
    let real = video.with_extension("funscript");
    let mut main = false;
    if nm.mode == "players" && !to_folder && (kind == nm.main_kind || kind == "any") && (!real.exists() || is_ours(&real)) {
        match real.is_file().then(|| kind_of_file(&real)).flatten() {
            None => main = true,
            Some((k2, p2)) if k2 == kind && p2 == way => main = true,          // the same version again
            Some((k2, p2)) if (way != "classic" && nm.main == "pro") || (way == "classic" && nm.main == "classic") => {
                // the preferred one takes the name over; the one there gets its steamytoy name
                let out = named(&name_tail(k2, p2));
                if !out.exists() && std::fs::rename(&real, &out).is_ok() { let _ = db.rename_script(&real.to_string_lossy(), &out.to_string_lossy()); main = true; }
            }
            _ => {}
        }
    }
    // (1.4.4) "Works in other players": a vibrator version that doesn't get the video's name becomes Clip.vib.funscript –
    // the name players use for a vibrator's script (MultiFunPlayer's V0) – when that name is free or already this version
    let vibf = video.with_extension("vib.funscript");
    let as_vib = !main && nm.mode == "players" && !to_folder && kind == "vibrate"
        && (!vibf.exists() || (is_ours(&vibf) && kind_of_file(&vibf) == Some(("vibrate", way))));
    // (1.127.0, TODO 140) a new draft is a .steamyscript; (1.213.0) its name says what it is: CLIP - Beat v41 - vibrator.steamyscript.
    // The farm (no drafts) and your own folders keep their funscripts.
    let mut next = if drafts && !foreign { crate::sfile::new_name(&dir, &stem, way, newest, kind, "", &|_| false) } else if main { real.clone() } else if as_vib { vibf.clone() } else { named(&tail) };
    // (1.24.0) an update takes the old one's place, under its name. (1.213.0, the user: "the older versions should just be in the same folder")
    // Only where there are no drafts; a draft stays, and the update is a new one beside it
    let upd = extra.update.as_deref().map(PathBuf::from).filter(|u| !drafts && is_ours(u) && in_drafts(u));
    if let Some(u) = &upd { next = u.clone(); }
    if next.exists() {
        if !is_ours(&next) {
            // someone else's file: never written over – the steamytoy name, numbered if that's taken too
            next = named(&tail);
            let mut n = 2;
            while next.exists() && !is_ours(&next) { next = named(&format!("{tail} {n}")); n += 1; }
        }
        if upd.is_none() && next.exists() && is_ours(&next) && !same_video(&next) {
            // your steamyscript folder: another video with the same name – its folder's name added
            let pf = parent.file_name().and_then(|s| s.to_str()).unwrap_or("video").to_string();
            next = named(&format!("{tail} – {pf}"));
        }
        // (1.81.0, the user: "It should NOT OVERWRITE the already made script") a draft that waits stays: the new one gets a number
        if drafts && upd.is_none() {
            let mut n = 2;
            while next.exists() { next = named(&format!("{tail} {n}")); n += 1; }
        }
        if next.exists() && is_ours(&next) {
            // replace: the one there goes to "deleted steamyscripts" first – you can get it back
            let _ = delete_auto(&next, &deleted_dir()).await;
        }
    }
    let (path, place) = match write_funscript(&next, &stem, actions, params) {
        Ok(()) => (next, if drafts { "as a draft – export it in export".to_string() } else if to_folder { "in your steamyscript folder".to_string() } else if main { "under the video's own name – other players load it".to_string() }
                         else if as_vib { "as the video's script for vibrators (.vib) – other players load it".to_string() } else { "next to the video".to_string() }),
        Err(_) => {
            let fb = own_place(file_name(&stem).trim_end_matches(".funscript"), vref).await;
            write_funscript(&fb, &stem, actions, params)?;
            (fb, "steamytoy's auto-gen folder (the folder isn't writable)".to_string())
        }
    };
    let size = std::fs::metadata(video).map(|m| m.len() as i64).unwrap_or(0);
    let ps = path.to_string_lossy().into_owned();
    keep_real_script(db, &key, video_path, &ps, |sp| {
        db.upsert(&key, "folder", &stem, video_path, sp, "", 0.0, size, now, sp == ps, db.next_look(now))
    })?;
    db.add_auto(&key, kind, &ps)?;
    Ok((ps, place))
}

/// A video that already has a real funscript keeps it as its script; otherwise the new steamyscript is it.
fn keep_real_script(db: &Db, _key: &str, video_path: &str, auto_path: &str, upsert: impl Fn(&str) -> Result<()>) -> Result<()> {
    let row = db.find_by_video_path(video_path).ok().flatten();
    match row {
        Some(r) if !r.script_path.is_empty() && !r.auto => upsert(&r.script_path),
        _ => upsert(auto_path),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_farms_scripts_are_not_the_clips() {
        let w = vec!["lab".to_string(), "mine".to_string()];
        for s in ["CLIP 08 PMV.lab-vib", "CLIP 08 PMV.lab", "CLIP 08 PMV.lab-vib-2", "CLIP 08 PMV.mine-classic", "Clip.LAB-joi-vib"] { assert!(super::tail_of(s, &w), "{s}"); }
        for s in ["CLIP 08 PMV", "CLIP 08 PMV.vib", "Clip.vib2", "Labrador song", "Clip steamybeatscript vibe", "Clip.twist"] { assert!(!super::tail_of(s, &w), "{s}"); }
        assert!(!super::tail_of("Clip.lab-vib", &[]));
    }
    use super::*;
    use crate::autoscript::AutoParams;

    #[test]
    fn kept_copies_are_found_next_to_their_script() {
        let dir = std::env::temp_dir().join(format!("steamytoy-copies-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let tail = crate::autoscript::name_tail("vibrate", "classic");
        let f = |n: &str| dir.join(format!("{n}.funscript"));
        let acts = [(0.0, 10.0), (500.0, 90.0)];
        let beat = AutoParams { toy: "vibrate".into(), shape: "rhythm".into(), ..Default::default() };
        let pro = AutoParams { engine: "gen".into(), ..beat.clone() };
        for n in [format!("clip{tail}"), format!("clip{tail} – 2"), format!("clip{tail} – Wild"), format!("other{tail}")] {
            crate::autoscript::write_funscript(&f(&n), "clip", &acts, &beat).unwrap();
        }
        crate::autoscript::write_funscript(&f(&format!("clip{tail} – pro")), "clip", &acts, &pro).unwrap();   // made another way
        std::fs::write(f(&format!("clip{tail} – someone")), r#"{"actions":[]}"#).unwrap();                    // not ours
        let main = f(&format!("clip{tail}")).to_string_lossy().into_owned();
        let mut got: Vec<String> = copies_of(&main).into_iter().map(|x| x.1).collect();
        assert_eq!(got.remove(0), "", "the given one first");
        got.sort();
        assert_eq!(got, vec!["2", "Wild"]);
        // from a copy: the plain one and the other copy
        let mut back: Vec<String> = copies_of(&f(&format!("clip{tail} – 2")).to_string_lossy()).into_iter().map(|x| x.1).collect();
        assert_eq!(back.remove(0), "2");
        back.sort();
        assert_eq!(back, vec!["", "Wild"]);
        // an older name (before 1.46.0: "steamyscript") is found the same way
        crate::autoscript::write_funscript(&f("old steamyscript vibe"), "old", &acts, &beat).unwrap();
        crate::autoscript::write_funscript(&f("old steamyscript vibe – 2"), "old", &acts, &beat).unwrap();
        assert_eq!(copies_of(&f("old steamyscript vibe").to_string_lossy()).len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn folders_with_all_videos() {
        let dir = std::env::temp_dir().join(format!("steamytoy-all-{}", std::process::id()));
        let vids = dir.join("vids");
        std::fs::create_dir_all(&vids).unwrap();
        std::fs::write(vids.join("scripted.mp4"), b"x").unwrap();
        std::fs::write(vids.join("scripted.funscript"), r#"{"actions":[]}"#).unwrap();
        std::fs::write(vids.join("plain.mp4"), b"x").unwrap();
        let db = Db::open(&dir).unwrap();
        let (mut n, seen) = (0usize, std::sync::Mutex::new(0usize));
        let prog = |_: &str, f: usize| *seen.lock().unwrap() = f;
        scan_folder(&vids, &db, 1, false, &prog, &mut n).unwrap();
        assert_eq!(db.list().unwrap().len(), 1, "only the scripted one");
        scan_folder(&vids, &db, 2, true, &prog, &mut n).unwrap();
        assert_eq!(*seen.lock().unwrap(), 3, "progress counts every video found (1 + 2)");
        let l = db.list().unwrap();
        assert_eq!(l.len(), 2);
        assert!(l.iter().any(|r| r.name == "plain" && r.script_path.is_empty()));
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 1.216.1 – a folder taken out right after the last look (the same second): its videos go with it
    #[tokio::test]
    async fn a_folder_taken_out_in_the_same_second() {
        let dir = std::env::temp_dir().join(format!("steamytoy-out-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (a, b) = (dir.join("a"), dir.join("b"));
        for (d, n) in [(&a, "one"), (&b, "two")] { std::fs::create_dir_all(d).unwrap(); std::fs::write(d.join(format!("{n}.mp4")), n).unwrap(); }
        let (set, db) = (SettingsStore::load(&dir), Db::open(&dir).unwrap());
        let paths: Vec<String> = [&a, &b].iter().map(|d| d.to_string_lossy().into_owned()).collect();
        for _ in 0..5 {
            set.update(|s| { s.library.folders = paths.clone(); s.library.all_video_folders = paths.clone(); });
            assert_eq!(scan(&set, &db, &|_, _| {}).await.videos, 2);
            set.update(|s| s.library.folders.truncate(1));
            assert_eq!(scan(&set, &db, &|_, _| {}).await.videos, 1, "the folder is out, its video too");
        }
        // a script saved while a look runs: its video stays, whether the look had been at it already or not
        for been in [true, false] {
            let look = db.next_look(now_secs());
            let row = db.list().unwrap().remove(0);
            let see = |n: i64| db.upsert(&row.key, "folder", &row.name, &row.video_path, "", "", 0.0, 3, 1, false, n).unwrap();
            if been { see(look); }
            see(db.next_look(now_secs()));
            db.remove_unseen(look).unwrap();
            assert_eq!(db.list().unwrap().len(), 1, "been there already: {been}");
        }
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 1.3.26 – a file that isn't steamytoy's is never written over; the ID card goes in; a renamed video gets its
    /// steamyscript back (renamed along)
    #[tokio::test]
    async fn names_safe_and_relinked() {
        let _turn = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        crate::autoscript::set_suffixes(crate::autoscript::DEFAULT_SUFFIX, &[]);
        let dir = std::env::temp_dir().join(format!("steamytoy-names-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("clip.mp4");
        std::fs::write(&video, b"twelve bytes").unwrap();
        // someone else's file under the steamytoy name
        let theirs = dir.join("clip steamybeatscript vibe.funscript");
        std::fs::write(&theirs, r#"{"actions":[{"at":0,"pos":0}]}"#).unwrap();
        let db = Db::open(&dir).unwrap();
        let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
        let p = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let vref = crate::autoscript::VideoRef::of(&video, 12.5);
        let (mine, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, &vref, &crate::autoscript::Extra::default()).await.unwrap();
        assert!(mine.ends_with("clip steamybeatscript vibe 2.funscript"), "{mine}");
        assert_eq!(std::fs::read_to_string(&theirs).unwrap(), r#"{"actions":[{"at":0,"pos":0}]}"#, "theirs untouched");
        let card = crate::autoscript::read_card(Path::new(&mine)).unwrap();
        assert_eq!((card["type"].as_str(), card["toy"].as_str(), card["video"]["size"].as_u64()), (Some("steamybeatscript"), Some("vibrate"), Some(12)));
        // 1.12.0 – which version made it: now this one; changed later, the first one stays on the card
        let mut at = mine.clone();
        let vers = |at: &str| crate::engine::meta_of(&serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap());
        let now = env!("CARGO_PKG_VERSION");
        assert_eq!((vers(&at)["ver"].as_str(), vers(&at)["first"].as_str()), (Some(now), None));
        let aged = std::fs::read_to_string(&mine).unwrap().replace(&format!("steamytoy {now}"), "steamytoy 1.4.0");
        std::fs::write(&mine, aged).unwrap();
        assert_eq!(vers(&at)["ver"], "1.4.0");
        for _ in 0..2 {
            at = save_auto(&video.to_string_lossy(), "clip", &acts, &p, Some(at.clone()), &db, &vref, &crate::autoscript::Extra::default()).await.unwrap().0;
            assert_eq!(at, mine, "the same file");
            assert_eq!((vers(&at)["ver"].as_str(), vers(&at)["first"].as_str()), (Some(now), Some("1.4.0")));
        }
        assert_eq!(crate::engine::meta_of(&serde_json::json!({"metadata": {"steamytoy_auto": {}}})), serde_json::json!({"ver": "old", "sv": "any:1"}));
        // 1.24.0 – an update: the same file, the newest script version, and what was there lies in "deleted steamyscripts"
        let newest = format!("vibrate:{}", crate::versions::newest("classic"));
        assert_eq!(vers(&at)["sv"], newest.as_str());
        let aged = std::fs::read_to_string(&at).unwrap().replace(&format!("steamytoy {now}"), "steamytoy 1.4.0").replace(&format!(r#""version":{},"#, crate::versions::newest("classic")), "");
        std::fs::write(&at, aged).unwrap();
        assert_eq!(vers(&at)["sv"], "vibrate:1");
        let up = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, &vref, &crate::autoscript::Extra { update: Some(at.clone()), ..Default::default() }).await.unwrap().0;
        assert_eq!((up.as_str(), vers(&up)["sv"].as_str(), vers(&up)["first"].as_str()), (at.as_str(), Some(newest.as_str()), None));
        assert!(std::fs::read_dir(deleted_dir()).unwrap().flatten().any(|f| std::fs::read_to_string(f.path()).is_ok_and(|s| s.contains("steamytoy 1.4.0"))), "the old one is kept");
        // the video renamed: its steamyscript follows (by the size on its ID card)
        std::fs::remove_file(&theirs).unwrap();
        let ok = dir.join("clip steamyscript vibe.funscript");
        std::fs::rename(&mine, &ok).unwrap();
        std::fs::rename(&video, dir.join("beach.mp4")).unwrap();
        let files: Vec<PathBuf> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.path()).filter(|p| p.is_file()).collect();
        let moved = relink_orphans(&files, &db);
        assert_eq!(moved.len(), 1, "{moved:?}");
        assert!(dir.join("beach steamyscript vibe.funscript").is_file());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 1.4.4 – "Works in other players": the vibrator version becomes Clip.vib.funscript next to a real funscript (which
    /// stays untouched); a video with only a .vib script has a script; what a funscript says about itself is read
    #[tokio::test]
    async fn vib_scripts_and_metadata() {
        let _turn = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("steamytoy-vib-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("clip.mp4");
        std::fs::write(&video, b"video").unwrap();
        let real = dir.join("clip.funscript");
        let real_text = r#"{"actions":[{"at":0,"pos":0},{"at":500,"pos":90}],"metadata":{"creator":"someone","tags":["handy"," pov "],"title":""}}"#;
        std::fs::write(&real, real_text).unwrap();
        let mut lib = crate::store::LibrarySettings::default();
        lib.auto_names = "players".into();
        crate::autoscript::set_naming(&lib);
        let db = Db::open(&dir).unwrap();
        let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
        let p = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let (path, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert!(path.to_lowercase().ends_with("clip.vib.funscript"), "{path}");
        assert_eq!(std::fs::read_to_string(&real).unwrap(), real_text, "the real funscript is untouched");
        let v: serde_json::Value = serde_json::from_str(real_text).unwrap();
        assert_eq!(crate::engine::meta_of(&v), serde_json::json!({"creator": "someone", "tags": ["handy", "pov"]}));
        assert_eq!(crate::engine::meta_of(&serde_json::json!({"actions": [], "metadata": {"steamyedit": true}})), serde_json::json!({"edited": true}));
        // (1.5.3) deleting: somebody's funscript is refused, one saved from steamyedit goes (1.76.4: for good)
        assert!(delete_edited(&real).await.is_err() && erase_auto(&real).await.is_err() && real.exists());
        let ed = dir.join("mine.funscript"); std::fs::write(&ed, r#"{"actions":[],"metadata":{"steamyedit":true}}"#).unwrap();
        let aside = || std::fs::read_dir(deleted_dir()).map(|r| r.flatten().filter(|e| e.file_name().to_string_lossy().contains("mine.funscript")).count()).unwrap_or(0);
        assert_eq!(delete_edited(&ed).await.unwrap(), "gone");
        assert!(!ed.exists() && aside() == 0, "gone for good, nothing put aside");
        let copy = dir.join("other steamybeatscript vibe.funscript"); std::fs::copy(&path, &copy).unwrap();
        assert_eq!(erase_auto(&copy).await.unwrap(), "gone"); assert!(!copy.exists());
        // only a vibrator script made by someone else: the video has a script
        std::fs::remove_file(&real).unwrap(); std::fs::remove_file(&path).unwrap();
        let vib = dir.join("clip.vib.funscript");
        std::fs::write(&vib, r#"{"actions":[{"at":0,"pos":10},{"at":400,"pos":80}]}"#).unwrap();
        assert_eq!(script_for_file(&video).map(|x| x.0), Some(vib.clone()));
        crate::autoscript::set_naming(&crate::store::LibrarySettings::default());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// bug hunt B16 + B21: two different videos with one name don't share a script; a better copy keeps its scripts; the hidden mark is read
    #[test]
    fn a_namesake_keeps_its_own_script() {
        let d = std::env::temp_dir().join(format!("steamytoy-b16-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        for s in ["a", "b", "own"] { std::fs::create_dir_all(d.join(s)).unwrap(); }
        let db = Db::open(&d).unwrap();
        let (a, b, s) = (d.join("a").join("clip.mp4"), d.join("b").join("clip.mp4"), d.join("own").join("clip.steamyscript"));
        std::fs::write(&a, vec![0u8; 100]).unwrap(); std::fs::write(&b, vec![0u8; 200]).unwrap();
        std::fs::write(&s, "\u{feff}{\"actions\":[{\"at\":0,\"pos\":0},{\"at\":400,\"pos\":90}],\"metadata\":{\"steamytoy_id\":{\"video\":{\"name\":\"clip.mp4\",\"size\":100}}}}").unwrap();
        assert_eq!(crate::engine::Funscript::load(&s.to_string_lossy()).unwrap().actions.len(), 2, "B21");
        assert!(!anothers(&db, &b, &s), "no video of the old size: a better copy keeps its script");
        db.test_video("A", &a.to_string_lossy()); db.test_size("A", 100);
        assert!(anothers(&db, &b, &s) && !anothers(&db, &a, &s));
        drop(db); let _ = std::fs::remove_dir_all(&d);
    }

    /// 1.3.18 – a Classic and a Pro version of the same kind stay side by side (Pro used to overwrite Classic)
    #[tokio::test]
    async fn classic_and_pro_side_by_side() {
        let _turn = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("steamytoy-swap-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("clip.mp4");
        std::fs::write(&video, b"not really a video").unwrap();
        let db = Db::open(&dir).unwrap();
        let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
        let classic = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let pro = AutoParams { toy: "vibrate".into(), engine: "gen".into(), ..Default::default() };
        let (c, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &classic, None, &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        let (g, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &pro, Some(c.clone()), &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert_ne!(c, g, "Pro gets its own file");
        assert!(g.ends_with(" steamyproscript vibe.funscript"), "{g}");   // (1.3.26: the brand word)
        assert!(Path::new(&c).is_file() && Path::new(&g).is_file(), "the Classic one is still there");
        let found = autos_for_file(&video);
        assert!(found.iter().any(|x| x.0 == "vibrate" && x.1 == c) && found.iter().any(|x| x.0 == "vibrate+pro" && x.1 == g), "{found:?}");
        let key = format!("file:{}", video.to_string_lossy().to_lowercase());
        let known = db.autos(&key);
        assert_eq!(crate::autoscript::pick_version(&known, "vibrate+pro").unwrap().1, g);
        assert_eq!(crate::autoscript::pick_version(&known, "vibrate+classic").unwrap().1, c);
        // re-saving the Pro one updates it, not the Classic one
        let (g2, how) = save_auto(&video.to_string_lossy(), "clip", &acts, &pro, Some(g.clone()), &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert_eq!((g2.as_str(), how.as_str()), (g.as_str(), "updated"));
        // an older Pro file named like a Classic one (0.28.13 – 1.3.17) is still known as Pro by what's inside
        assert!(crate::autoscript::is_pro_path(&g) && !crate::autoscript::is_pro_path(&c));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn auto_script_next_to_a_folder_video() {
        let _turn = crate::autoscript::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("steamytoy-auto-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let video = dir.join("clip.mp4");
        std::fs::write(&video, b"not really a video").unwrap();
        let db = Db::open(&dir).unwrap();
        let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
        let p = AutoParams { depth: 0.9, ..Default::default() };

        let (path, place) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert_eq!(place, "next to the video");
        assert!(path.ends_with(&format!("clip {}.funscript", crate::autoscript::suffix())), "{path}");   // 0.28.13: no "how" word
        assert_eq!(crate::autoscript::read_params(Path::new(&path)).unwrap().depth, 0.9);
        let (found, auto) = script_for_file(&video).unwrap();
        assert!(auto && found.to_string_lossy() == path);

        // tuning + save again overwrites the same file
        let p2 = AutoParams { depth: 0.5, ..Default::default() };
        let (path2, place2) = save_auto(&video.to_string_lossy(), "clip", &acts, &p2, Some(path.clone()), &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert_eq!((path2.as_str(), place2.as_str()), (path.as_str(), "updated"));
        assert_eq!(crate::autoscript::read_params(Path::new(&path)).unwrap().depth, 0.5);

        // two versions: one for vibrators, one for strokers – each its own file, the older one stays
        let pv = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let ps = AutoParams { toy: "stroke".into(), shape: "beats".into(), ..Default::default() };
        let (vib, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &pv, Some(path.clone()), &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        let (stk, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &ps, Some(vib.clone()), &db, &crate::autoscript::VideoRef::default(), &crate::autoscript::Extra::default()).await.unwrap();
        assert!(vib.ends_with(" vibe.funscript") && stk.ends_with(" stroke.funscript"), "{vib} / {stk}");
        let kinds: Vec<String> = autos_for_file(&video).into_iter().map(|x| x.0).collect();
        assert_eq!(kinds, vec!["vibrate", "stroke", "any"]);
        let key = format!("file:{}", video.to_string_lossy().to_lowercase());
        assert_eq!(db.autos(&key).iter().map(|x| x.0.as_str()).collect::<Vec<_>>(), vec!["vibrate", "stroke", "any"]);
        let row_autos = db.list().unwrap()[0].autos.clone();
        assert!(["vibrate", "stroke", "any"].iter().all(|k| row_autos.split(',').any(|x| x == *k)), "{row_autos}");
        assert_eq!(script_for_file(&video).unwrap().0.to_string_lossy(), vib, "the vibrator version comes first");

        // a real script wins
        std::fs::write(dir.join("clip.funscript"), r#"{"actions":[{"at":0,"pos":0},{"at":100,"pos":100}]}"#).unwrap();
        assert!(!script_for_file(&video).unwrap().1);
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// (1.117.11) scripts made elsewhere for a test lab, kept beside each clip as "Clip.<word>….funscript": not the clip's own.
/// The words come from the private file "skip tails.txt" in steamytoy's data folder (one per line), never from the code
pub fn farm_tail(stem: &str) -> bool {
    static WORDS: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    let w = WORDS.get_or_init(|| std::fs::read_to_string(crate::store::data_dir().join("skip tails.txt")).unwrap_or_default()
        .lines().map(|l| l.trim().to_lowercase()).filter(|l| !l.is_empty() && !l.starts_with('#')).collect());
    tail_of(stem, w)
}
pub(crate) fn tail_of(stem: &str, words: &[String]) -> bool {
    !words.is_empty() && stem.to_lowercase().split('.').skip(1).any(|t| words.iter().any(|w| t.starts_with(w.as_str())))
}
