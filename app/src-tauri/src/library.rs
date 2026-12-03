//! The video library: videos that have a funscript with the same name, from the folders the user
//! added. A folder that is an Eagle library (metadata.json + images\) is recognised by itself: its
//! files sit in one random-named folder each and its folders only exist in Eagle's index, so it is
//! read through Eagle's local API (or its index files when Eagle is closed) instead of a plain scan.

use crate::store::{now_secs, Db, SettingsStore};
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[cfg(not(test))]
const EAGLE: &str = "http://localhost:41595";
/// the made-up Eagle the tests talk to (None = nothing answers, like a closed Eagle)
#[cfg(test)]
static FAKE_EAGLE: parking_lot::Mutex<Option<String>> = parking_lot::Mutex::new(None);
/// Where Eagle answers. Our own tests never reach the real one: they talk to a made-up Eagle, or to nothing.
fn eagle_url() -> String {
    #[cfg(test)]
    return FAKE_EAGLE.lock().clone().unwrap_or_else(|| "http://127.0.0.1:9".into());
    #[cfg(not(test))]
    {
        if cfg!(debug_assertions) { if let Ok(u) = std::env::var("STEAMYTOY_EAGLE") { if !u.is_empty() { return u; } } }
        EAGLE.into()
    }
}

/// Progress while the library is synced: (what is being read, videos found so far).
pub type Progress<'a> = &'a (dyn Fn(&str, usize) + Send + Sync);
pub const VIDEO_EXTS: [&str; 4] = ["mp4", "m4v", "webm", "mov"];

#[derive(Serialize, Clone, Default)]
pub struct ScanSummary {
    pub videos: usize,
    pub eagle: String,
    pub eagle_pairs: usize,
    pub folder_pairs: usize,
    pub orphans: usize,
    pub errors: Vec<String>,
    /// steamyscripts whose Eagle item is in Eagle's trash (they don't count until restored in Eagle)
    pub auto_in_trash: usize,
    /// 1.3.26 – steamyscripts that found their video again (it was renamed): renamed along
    pub relinked: usize,
}
/// Counted while folders are read (one scan at a time).
static RELINKED: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

#[derive(Deserialize, Clone, Debug)]
struct EagleItem {
    id: String,
    name: String,
    ext: String,
    #[serde(default)]
    folders: Vec<String>,
    #[serde(default, rename = "isDeleted")]
    is_deleted: bool,
    #[serde(default)]
    btime: f64,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    size: Option<f64>,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct EagleFolder {
    id: String,
    name: String,
    #[serde(default)]
    children: Vec<EagleFolder>,
}

#[derive(Serialize, Clone)]
pub struct FolderEntry {
    pub id: String,
    pub name: String,
    pub depth: usize,
}

/// Eagle's folder tree (names + nesting), read from the library's own index – Eagle doesn't have to run.
pub fn folder_tree(lib: &Path) -> Vec<EagleFolder> {
    std::fs::read_to_string(lib.join("metadata.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| serde_json::from_value(v["folders"].clone()).ok())
        .unwrap_or_default()
}

/// All Eagle folders as a flat list (depth = nesting), for the folder picker.
pub fn eagle_folders(lib: &Path) -> Vec<FolderEntry> {
    fn walk(fs: &[EagleFolder], depth: usize, out: &mut Vec<FolderEntry>) {
        for f in fs {
            out.push(FolderEntry { id: f.id.clone(), name: f.name.clone(), depth });
            walk(&f.children, depth + 1, out);
        }
    }
    let mut out = vec![];
    walk(&folder_tree(lib), 0, &mut out);
    out
}

/// The chosen folder ids plus all their subfolders.
fn with_subfolders(lib: &Path, chosen: &[String]) -> std::collections::HashSet<String> {
    fn add_all(f: &EagleFolder, set: &mut std::collections::HashSet<String>) {
        set.insert(f.id.clone());
        for c in &f.children { add_all(c, set); }
    }
    fn walk(fs: &[EagleFolder], chosen: &[String], set: &mut std::collections::HashSet<String>) {
        for f in fs {
            if chosen.contains(&f.id) { add_all(f, set); } else { walk(&f.children, chosen, set); }
        }
    }
    let mut set: std::collections::HashSet<String> = chosen.iter().cloned().collect();
    walk(&folder_tree(lib), chosen, &mut set);
    set
}

/// True if this folder is an Eagle library (Eagle's own index + its images folder).
pub fn is_eagle_library(p: &Path) -> bool {
    p.join("metadata.json").is_file() && p.join("images").is_dir()
}

/// The Eagle libraries among the user's folders.
pub fn eagle_libraries(folders: &[String]) -> Vec<String> {
    folders.iter().filter(|f| is_eagle_library(Path::new(f))).cloned().collect()
}

fn same_path(a: &str, b: &str) -> bool {
    let n = |s: &str| s.trim_end_matches(['\\', '/']).replace('/', "\\").to_lowercase();
    n(a) == n(b)
}

fn client() -> reqwest::Client {
    reqwest::Client::builder().timeout(std::time::Duration::from_secs(20)).build().unwrap()
}

async fn eagle_get(path: &str) -> Result<Value> {
    let v: Value = client().get(format!("{}{path}", eagle_url())).send().await?.json().await?;
    if v["status"] != "success" {
        anyhow::bail!("Eagle answered: {}", v["status"]);
    }
    Ok(v["data"].clone())
}

pub async fn eagle_running() -> Option<String> {
    let v = eagle_get("/api/application/info").await.ok()?;
    Some(v["version"].as_str().unwrap_or("?").to_string())
}

async fn eagle_library_path() -> Result<String> {
    let v = eagle_get("/api/library/info").await?;
    v["library"]["path"].as_str().map(|s| s.to_string()).context("no library path")
}

/// The same folder, also when one path has a drive letter and the other one is the network path.
/// Compares the folder on the disk, not the text – a copy of a library is another library.
fn same_library(a: &str, b: &str) -> bool { same_path(a, b) || same_file::is_same_file(a, b).unwrap_or(false) }

/// 1.5.8 – Eagle only ever works in the library it has open. Before anything goes into Eagle (or its trash): is it this one?
/// Before, only the sync asked; with another library open, new scripts and copies would have landed in that one.
#[derive(Debug, PartialEq)]
enum EagleNow { Here, Closed, Other(String) }
async fn eagle_now(lib: &Path) -> EagleNow {
    let Ok(open) = eagle_library_path().await else { return EagleNow::Closed };
    if same_library(&open, &lib.to_string_lossy()) { return EagleNow::Here; }
    log::info!("[eagle] another library is open in Eagle ({open}), not {}", lib.display());
    EagleNow::Other(lib_name(Path::new(&open)))
}
fn lib_name(lib: &Path) -> String { lib.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() }

async fn eagle_items(ext: &str) -> Result<Vec<EagleItem>> {
    let v = eagle_get(&format!("/api/item/list?ext={ext}&limit=100000")).await?;
    let items: Vec<EagleItem> = serde_json::from_value(v).unwrap_or_default();
    // Eagle lists it again: it was restored there
    let (old, mut g) = (now_secs() - 60, gone());
    let n = g.len();
    g.retain(|id, at| *at > old || !items.iter().any(|i| i.id == *id && !i.is_deleted));
    if g.len() != n { gone_keep(&g); }
    drop(g);
    Ok(items)
}

/// 1.6.0 (user: "i dont think it actually deletes the scripts") – what steamytoy put into Eagle's trash: item id → when.
/// Eagle writes that into the item's metadata.json much later (more than 20 minutes were seen), so while Eagle is closed or
/// has another library open, a deleted script would come back. These stay away until Eagle itself lists them again.
fn gone() -> parking_lot::MutexGuard<'static, HashMap<String, i64>> {
    static GONE: std::sync::LazyLock<parking_lot::Mutex<HashMap<String, i64>>> = std::sync::LazyLock::new(|| parking_lot::Mutex::new(
        std::fs::read_to_string(gone_file()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()));
    GONE.lock()
}
fn gone_file() -> PathBuf {
    if cfg!(test) { return std::env::temp_dir().join(format!("steamytoy-gone-{}.json", std::process::id())); }
    crate::store::data_dir().join("eagle-deleted.json")
}
fn gone_keep(g: &HashMap<String, i64>) { let _ = std::fs::write(gone_file(), serde_json::to_string(g).unwrap_or_default()); }

/// Eagle closed: read every images/*.info/metadata.json (read-only).
fn eagle_items_from_disk(lib: &Path) -> Result<Vec<EagleItem>> {
    eagle_items_from_disk_with(lib, &|_, _| {}, "", 0)
}

/// Same, telling `progress` how many of Eagle's index files were read (a big library has many).
fn eagle_items_from_disk_with(lib: &Path, progress: Progress, label: &str, found: usize) -> Result<Vec<EagleItem>> {
    let mut out = vec![];
    let mut n = 0usize;
    for e in std::fs::read_dir(lib.join("images"))?.flatten() {
        n += 1;
        progress(&format!("{label} · reading Eagle's index ({n} files)"), found);
        let meta = e.path().join("metadata.json");
        if let Ok(s) = std::fs::read_to_string(&meta) {
            if let Ok(mut item) = serde_json::from_str::<EagleItem>(&s) {
                item.is_deleted |= gone().contains_key(&item.id);
                out.push(item);
            }
        }
    }
    Ok(out)
}

fn item_dir(lib: &Path, id: &str) -> PathBuf {
    lib.join("images").join(format!("{id}.info"))
}

fn item_file(lib: &Path, it: &EagleItem) -> PathBuf {
    item_dir(lib, &it.id).join(format!("{}.{}", it.name, it.ext))
}

fn eagle_thumb(lib: &Path, it: &EagleItem) -> String {
    let p = item_dir(lib, &it.id).join(format!("{}_thumbnail.png", it.name));
    if p.exists() { p.to_string_lossy().into_owned() } else { String::new() }
}

pub fn is_auto_script(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .map(|v| v["metadata"]["creator"].as_str().unwrap_or("").contains("steamytoy auto"))
        .unwrap_or(false)
}

/// Pair Eagle videos and funscripts: same name (or "name AUTO-GEN"), sharing a folder (or both
/// unfiled). Real scripts are paired first and win over steamyscripts.
/// `whole`: show every video of the library, scripted or not; `all_video_folders`: limit that to these
/// Eagle folders (alone, without `whole`, they still show their videos – the older setting).
fn pair_eagle(lib: &Path, items: &[EagleItem], db: &Db, scan_gen: i64, all_video_folders: &[String], whole: bool,
              progress: Progress, label: &str, found: &mut usize) -> Result<(usize, Vec<(String, String)>)> {
    let tick = |found: &mut usize| { *found += 1; progress(label, *found); };
    // steamyscripts in Eagle's trash: they don't count (the video then has no steamyscript) – but say so after the sync
    let live_videos: std::collections::HashSet<String> = items.iter()
        .filter(|i| !i.is_deleted && VIDEO_EXTS.contains(&i.ext.to_lowercase().as_str())).map(|v| v.name.to_lowercase()).collect();
    let trashed = items.iter().filter(|i| i.is_deleted && i.ext.eq_ignore_ascii_case("funscript"))
        .filter(|s| matches!(crate::autoscript::parse_name(&s.name), (base, Some(_)) if live_videos.contains(&base.to_lowercase()))).count();
    TRASHED_AUTOS.fetch_add(trashed, std::sync::atomic::Ordering::Relaxed);
    let items: Vec<&EagleItem> = items.iter().filter(|i| !i.is_deleted).collect();
    let mut videos: HashMap<String, Vec<&EagleItem>> = HashMap::new();
    for v in items.iter().filter(|i| VIDEO_EXTS.contains(&i.ext.to_lowercase().as_str())) {
        videos.entry(v.name.to_lowercase()).or_default().push(v);
    }
    let mut pairs = 0;
    let mut orphans = vec![];
    let mut paired: std::collections::HashSet<String> = std::collections::HashSet::new();
    // every steamyscript version per video id (kind, path) – for vibrators, for strokers, older ones
    let mut autos: HashMap<String, Vec<(String, String)>> = HashMap::new();
    let mut scripts: Vec<(&EagleItem, String, bool)> = items
        .iter()
        .filter(|i| i.ext.eq_ignore_ascii_case("funscript"))
        .map(|s| {
            let (base, auto) = crate::autoscript::base_name(&s.name);
            (*s, base.to_lowercase(), auto)
        })
        .collect();
    scripts.sort_by_key(|x| x.2); // real (false) before auto (true)
    for (s, base, is_auto_name) in scripts {
        let cands = videos.get(&base);
        let video = cands.and_then(|c| {
            c.iter()
                .find(|v| v.folders.iter().any(|f| s.folders.contains(f)) || (v.folders.is_empty() && s.folders.is_empty()))
                .or_else(|| if c.len() == 1 { c.first() } else { None })
                .copied()
        });
        let script_path = item_file(lib, s);
        if let (Some(v), (_, Some(kind))) = (video, crate::autoscript::parse_name(&s.name)) {
            let list = autos.entry(v.id.clone()).or_default();
            let sp = script_path.to_string_lossy().into_owned();
            let slot = crate::autoscript::slot(kind, &sp);   // (1.3.18) a Classic and a Pro version of each kind
            if !list.iter().any(|x| x.0 == slot) {
                list.push((slot, sp));
            }
        }
        match video {
            Some(v) if paired.contains(&v.id) => {
                let _ = is_auto_name; // the video already has a script: a (real) one wins, other versions are listed above
            }
            Some(v) => {
                paired.insert(v.id.clone());
                let vp = item_file(lib, v);
                let key = format!("eagle:{}", v.id);
                db.upsert(&key, "eagle", &v.id, &v.name, &vp.to_string_lossy(), &script_path.to_string_lossy(),
                          &eagle_thumb(lib, v), v.duration.unwrap_or(0.0), v.size.unwrap_or(0.0) as i64,
                          (v.btime / 1000.0) as i64, is_auto_name || is_auto_script(&script_path), scan_gen)?;
                db.set_folders(&key, &v.folders)?;
                pairs += 1;
                tick(found);
            }
            None => orphans.push((script_path.to_string_lossy().into_owned(), s.name.clone())),
        }
    }
    let fb = crate::autoscript::fallback_dir();
    // versions in steamytoy's own auto-gen folder (saved while Eagle was closed)
    for vs in videos.values() {
        for v in vs.iter() {
            for kind in crate::autoscript::KINDS {
                let list = autos.entry(v.id.clone()).or_default();
                if list.iter().any(|x| x.0 == kind) { continue; }
                if let Some(sp) = crate::autoscript::file_names_for(&v.name, kind).into_iter().map(|n| fb.join(n)).find(|p| p.exists()) {
                    list.push((kind.to_string(), sp.to_string_lossy().into_owned()));
                }
            }
        }
    }
    let mut fb_ids: Vec<String> = vec![];
    for vs in videos.values() {
        for v in vs.iter().filter(|v| !paired.contains(&v.id)) {
            let sp = autos.get(&v.id).and_then(|l| crate::autoscript::pick_version(l, "vibrate")).map(|x| PathBuf::from(&x.1));
            if let Some(sp) = sp {
                let vp = item_file(lib, v);
                db.upsert(&format!("eagle:{}", v.id), "eagle", &v.id, &v.name, &vp.to_string_lossy(), &sp.to_string_lossy(),
                          &eagle_thumb(lib, v), v.duration.unwrap_or(0.0), v.size.unwrap_or(0.0) as i64,
                          (v.btime / 1000.0) as i64, true, scan_gen)?;
                db.set_folders(&format!("eagle:{}", v.id), &v.folders)?;
                pairs += 1;
                tick(found);
                fb_ids.push(v.id.clone());
            }
        }
    }
    paired.extend(fb_ids);
    for vs in videos.values() {
        for v in vs.iter().filter(|v| paired.contains(&v.id)) {
            let mut list = autos.remove(&v.id).unwrap_or_default();
            list.sort_by_key(|(k, _)| (crate::autoscript::KINDS.iter().position(|x| *x == crate::autoscript::kind_of_slot(k)).unwrap_or(9), crate::autoscript::slot_is_pro(k)));
            db.set_autos(&format!("eagle:{}", v.id), &list)?;
        }
    }
    // videos without any script: the whole library, or the Eagle folders the user picked (with subfolders)
    if whole || !all_video_folders.is_empty() {
        let wanted = (!all_video_folders.is_empty()).then(|| with_subfolders(lib, all_video_folders));
        for vs in videos.values() {
            for v in vs.iter().filter(|v| !paired.contains(&v.id)
                && wanted.as_ref().map(|w| v.folders.iter().any(|f| w.contains(f))).unwrap_or(true)) {
                let vp = item_file(lib, v);
                db.upsert(&format!("eagle:{}", v.id), "eagle", &v.id, &v.name, &vp.to_string_lossy(), "", &eagle_thumb(lib, v),
                          v.duration.unwrap_or(0.0), v.size.unwrap_or(0.0) as i64, (v.btime / 1000.0) as i64, false, scan_gen)?;
                db.set_folders(&format!("eagle:{}", v.id), &v.folders)?;
                db.set_autos(&format!("eagle:{}", v.id), &[])?;   // no live steamyscript: forget old ones (e.g. now in Eagle's trash)
                tick(found);
            }
        }
    }
    Ok((pairs, orphans))
}


/// The script for a video file: "name.funscript", else a steamyscript next to it or in the fallback folder
/// (the version for vibrators first). Returns (path, is_auto).
pub fn script_for_file(video: &Path) -> Option<(PathBuf, bool)> {
    let real = video.with_extension("funscript");
    if real.exists() {
        return Some((real, false));
    }
    // (1.4.4) only a script made for vibrators (Clip.vib.funscript)
    let vib = video.with_extension("vib.funscript");
    if vib.exists() && !crate::autoscript::is_ours(&vib) { return Some((vib, false)); }
    let autos = autos_for_file(video);
    crate::autoscript::pick_version(&autos, "vibrate").map(|(_, p)| (PathBuf::from(p), true))
}

/// Every steamyscript version of a video file – next to it, else in the fallback folder: (kind, path)
pub fn autos_for_file(video: &Path) -> Vec<(String, String)> {
    let Some(stem) = video.file_stem().and_then(|s| s.to_str()) else { return vec![] };
    let fb = crate::autoscript::fallback_dir();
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
        for p in cands {
            if !p.exists() { continue; }
            // only names of exactly this kind (the "any" names would also find nothing else – they carry no toy word)
            if p.file_stem().and_then(|s| s.to_str()).map(|s| crate::autoscript::parse_name(s).1 != Some(kind)).unwrap_or(true) { continue; }
            let ps = p.to_string_lossy().into_owned();
            let slot = crate::autoscript::slot(kind, &ps);
            if !out.iter().any(|x| x.0 == slot) { out.push((slot, ps)); }
        }
    }
    // (1.3.26) "Works in other players": the one under the video's own name – known by what's inside; (1.4.4) and the
    // vibrator version as Clip.vib.funscript
    if nm.mode == "players" {
        for f in [video.with_extension("funscript"), video.with_extension("vib.funscript")] {
            if let Some((k, pro)) = f.is_file().then(|| crate::autoscript::kind_of_file(&f)).flatten() {
                let slot = if pro { format!("{k}+pro") } else { k.to_string() };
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
    for p in files.iter().filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("funscript"))) {
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let (base, _) = crate::autoscript::base_name(stem);
        if VIDEO_EXTS.iter().any(|x| p.with_file_name(format!("{base}.{x}")).exists()) { continue; }
        let Some(card) = read_card(p) else { continue };
        let (Some(vname), Some(size)) = (card["video"]["name"].as_str(), card["video"]["size"].as_u64()) else { continue };
        if size == 0 || p.with_file_name(vname).exists() || !is_ours(p) { continue; }   // its video is there (a "– Wild" or shortened name)
        let dir = p.parent().unwrap_or(Path::new(""));
        let same: Vec<&PathBuf> = vids.iter().filter(|(v, s)| *s == size && v.parent() == Some(dir)).map(|(v, _)| *v).collect();
        let [v] = same.as_slice() else { continue };
        let vstem = v.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let old_vstem = Path::new(vname).file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let new = if stem == old_vstem { v.with_extension("funscript") } else {
            let tail = stem.strip_prefix(old_vstem).map(|t| t.to_string()).unwrap_or_else(|| { let (k, pro) = kind_of_file(p).unwrap_or(("any", false)); name_tail(k, pro) });
            dir.join(fit_name(dir, vstem, &tail))
        };
        if new.exists() { continue; }
        if std::fs::rename(p, &new).is_ok() {
            log::info!("[library] a steamyscript found its video again: {} → {}", p.display(), new.display());
            let _ = db.rename_script(&p.to_string_lossy(), &new.to_string_lossy());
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
    let mut files: Vec<PathBuf> = walkdir::WalkDir::new(dir).follow_links(false).into_iter().flatten().map(|e| e.path().to_path_buf()).filter(|p| p.is_file()).collect();
    // (1.3.26) steamyscripts of renamed videos go along first
    for (old, new) in relink_orphans(&files, db) {
        if let Some(f) = files.iter_mut().find(|f| **f == old) { *f = new; }
        RELINKED.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    }
    for pb in &files {
        let p = pb.as_path();
        let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
        if ext == "funscript" {
            // multi-axis files like name.twist.funscript are not the main script
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let (base, _) = crate::autoscript::base_name(stem);
            if Path::new(stem).extension().is_some() && ["twist", "roll", "pitch", "surge", "sway", "vib", "pump", "valve", "suck"].iter().any(|a| stem.to_lowercase().ends_with(&format!(".{a}"))) {
                continue;
            }
            let has_video = VIDEO_EXTS.iter().any(|x| p.with_file_name(format!("{base}.{x}")).exists())
                // (1.3.26) a "– Wild" or shortened steamyscript: its ID card names a video that's there
                || crate::autoscript::read_card(p).and_then(|c| c["video"]["name"].as_str().map(|n| p.with_file_name(n).exists())).unwrap_or(false);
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
        let mut autos = db.autos(&key);
        for a in autos_for_file(p) { if !autos.iter().any(|x| x.0 == a.0) { autos.push(a); } }
        let real = p.with_extension("funscript");
        let vibf = p.with_extension("vib.funscript");
        let picked = if real.exists() { Some((real, false)) }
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
        db.upsert(&key, "folder", "", &name, &vp, &script, "",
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

/// Counted while Eagle libraries are read (one scan at a time).
static TRASHED_AUTOS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// Delete a steamyscript – never for good (see put_away). Refuses anything that isn't a steamyscript (a real
/// funscript is never touched).
pub async fn delete_auto(path: &Path, bin: &Path) -> std::result::Result<String, String> {
    if !path.is_file() { return Err("That steamyscript isn't there anymore.".into()); }
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    if !is_auto_script(path) || !(crate::autoscript::base_name(stem).1 || crate::autoscript::read_card(path).is_some()) { return Err("That isn't a steamyscript – nothing was deleted.".into()); }
    put_away(path, bin).await
}

/// 1.5.3 (user: "Wait but how do delete the script") – a script saved from steamyedit can go too, the same way. Any
/// other funscript is refused.
pub async fn delete_edited(path: &Path, bin: &Path) -> std::result::Result<String, String> {
    if !path.is_file() { return Err("That script isn't there anymore.".into()); }
    let edited = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("funscript"))
        && std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).is_some_and(|v| v["metadata"]["steamyedit"] == true);
    if !edited { return Err("That script wasn't saved from steamyedit – nothing was deleted.".into()); }
    put_away(path, bin).await
}

/// One in an Eagle library goes to Eagle's trash (Eagle must be open), any other script moves to steamytoy's "deleted
/// steamyscripts" folder. Returns "eagle" or the new path.
async fn put_away(path: &Path, bin: &Path) -> std::result::Result<String, String> {
    let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
    if let Some(dir) = path.parent().filter(|d| d.extension().is_some_and(|e| e == "info")) {
        let id = dir.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
        if let Some(lib) = dir.parent().and_then(|x| x.parent()) {
            match eagle_now(lib).await {
                EagleNow::Here => {}
                EagleNow::Closed => return Err("Open Eagle first – this script is in your Eagle library and goes to Eagle's trash.".into()),
                EagleNow::Other(open) => return Err(format!("Eagle has “{open}” open, but this script is in “{}”. Open that library in Eagle, then delete it again. Nothing was deleted.", lib_name(lib))),
            }
        }
        let body = serde_json::json!({ "itemIds": [id] });
        let ok = match client().post(format!("{}/api/item/moveToTrash", eagle_url())).json(&body).send().await {
            Ok(r) => r.json::<Value>().await.ok().and_then(|v| v["status"].as_str().map(|s| s == "success")).unwrap_or(false),
            Err(_) => return Err("Open Eagle first – this script is in your Eagle library and goes to Eagle's trash.".into()),
        };
        if !ok { return Err("Eagle didn't take it – nothing was deleted.".into()); }
        let mut g = gone(); g.insert(id, now_secs()); gone_keep(&g);
        return Ok("eagle".into());
    }
    std::fs::create_dir_all(bin).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let to = bin.join(format!("{stamp} {name}"));
    if std::fs::rename(path, &to).is_err() {
        // another drive (a NAS): copy, then remove
        std::fs::copy(path, &to).map_err(|e| e.to_string())?;
        std::fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(to.to_string_lossy().into_owned())
}

/// Is this file inside an Eagle item that's in Eagle's trash?
pub fn in_eagle_trash(path: &Path) -> bool {
    let Some(dir) = path.parent() else { return false };
    if dir.extension().map(|e| e != "info").unwrap_or(true) {
        return false;
    }
    if dir.file_stem().and_then(|s| s.to_str()).is_some_and(|id| gone().contains_key(id)) { return true; }
    std::fs::read_to_string(dir.join("metadata.json")).ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v["isDeleted"].as_bool())
        .unwrap_or(false)
}

pub async fn scan(settings: &SettingsStore, db: &Db, progress: Progress<'_>) -> ScanSummary {
    TRASHED_AUTOS.store(0, std::sync::atomic::Ordering::Relaxed);
    RELINKED.store(0, std::sync::atomic::Ordering::Relaxed);
    let scan_gen = now_secs();
    let mut found = 0usize;
    let mut sum = ScanSummary::default();
    let lib_settings = settings.get().library;

    // Eagle libraries among the folders: Eagle running with that library open → its API,
    // otherwise its index files (read-only). Eagle is only contacted if there is one.
    let eagle_libs = eagle_libraries(&lib_settings.folders);
    let mut eagle_orphans = vec![];
    let mut eagle_ok = true;
    if eagle_libs.is_empty() {
        sum.eagle = "none".into();
    } else {
        let open_lib = eagle_library_path().await.ok();
        for lib_path in &eagle_libs {
            let label = Path::new(lib_path).file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            progress(&label, found);
            let items = if open_lib.as_deref().is_some_and(|o| same_library(o, lib_path)) {
                sum.eagle = "api".into();
                progress(&format!("{label} · asking Eagle for its list"), found);
                let mut all = vec![];
                let mut err = None;
                for ext in ["funscript"].iter().chain(VIDEO_EXTS.iter()) {
                    match eagle_items(ext).await {
                        Ok(mut v) => all.append(&mut v),
                        Err(e) => err = Some(e),
                    }
                }
                match err { Some(e) => Err(e), None => Ok(all) }
            } else {
                if sum.eagle.is_empty() { sum.eagle = "disk".into(); }
                eagle_items_from_disk_with(Path::new(lib_path), progress, &label, found)
            };
            match items.and_then(|items| pair_eagle(Path::new(lib_path), &items, db, scan_gen, &lib_settings.eagle_video_folders,
                lib_settings.all_video_folders.iter().any(|f| same_path(f, lib_path)), progress, &label, &mut found)) {
                Ok((n, mut orph)) => {
                    sum.eagle_pairs += n;
                    eagle_orphans.append(&mut orph);
                }
                Err(e) => {
                    eagle_ok = false;
                    sum.errors.push(format!("{lib_path}: {e}"));
                }
            }
        }
    }
    sum.orphans += eagle_orphans.len();
    let _ = db.set_orphans("eagle", &eagle_orphans);
    if eagle_ok {
        let _ = db.remove_unseen("eagle", scan_gen); // a failed read must not empty the library
    }

    let mut folder_orphans = vec![];
    for f in lib_settings.folders.iter() {
        let p = PathBuf::from(f);
        if !p.exists() {
            sum.errors.push(format!("Folder not found: {f}"));
            continue;
        }
        if is_eagle_library(&p) {
            continue; // read above
        }
        match scan_folder(&p, db, scan_gen, lib_settings.all_video_folders.contains(f), progress, &mut found) {
            Ok((n, mut orph)) => {
                sum.folder_pairs += n;
                folder_orphans.append(&mut orph);
            }
            Err(e) => sum.errors.push(format!("{f}: {e}")),
        }
    }
    sum.orphans += folder_orphans.len();
    sum.relinked = RELINKED.load(std::sync::atomic::Ordering::Relaxed);
    let _ = db.set_orphans("folder", &folder_orphans);
    let _ = db.remove_unseen("folder", scan_gen);
    settings.update(|s| s.library.last_sync = scan_gen);
    sum.videos = db.list().map(|l| l.len()).unwrap_or(0);
    sum.auto_in_trash = TRASHED_AUTOS.load(std::sync::atomic::Ordering::Relaxed);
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
    if let Ok(Some(row)) = db.find_by_video_path(path) {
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
    // 2. an Eagle item: find a funscript with the same name (in the same folder if possible)
    let parent = p.parent().map(|x| x.to_path_buf()).unwrap_or_default();
    let meta = parent.join("metadata.json");
    if parent.extension().map(|e| e == "info").unwrap_or(false) && meta.exists() {
        let it: Option<EagleItem> = std::fs::read_to_string(&meta).ok().and_then(|s| serde_json::from_str(&s).ok());
        if let (Some(it), Some(lib)) = (it, parent.parent().and_then(|x| x.parent())) {
            info.name = it.name.clone();
            info.key = format!("eagle:{}", it.id);
            let asked = if eagle_now(lib).await == EagleNow::Here { eagle_get(&format!("/api/item/list?ext=funscript&keyword={}&limit=200", urlencode(&it.name))).await.ok() } else { None };
            let found = match asked {
                Some(v) => serde_json::from_value::<Vec<EagleItem>>(v).unwrap_or_default(),
                None => eagle_items_from_disk(lib).unwrap_or_default().into_iter().filter(|x| x.ext.eq_ignore_ascii_case("funscript")).collect(),
            };
            let pick_named = |want_auto: bool| {
                let same: Vec<&EagleItem> = found.iter().filter(|s| {
                    let (base, auto) = crate::autoscript::base_name(&s.name);
                    !s.is_deleted && auto == want_auto && base.eq_ignore_ascii_case(&it.name)
                }).collect();
                same.iter().find(|s| s.folders.iter().any(|f| it.folders.contains(f))).or(same.first()).map(|s| (*s).clone())
            };
            if let Some(s) = pick_named(false).or_else(|| pick_named(true)) {
                info.script_path = Some(item_file(lib, &s).to_string_lossy().into_owned());
                info.script_source = if crate::autoscript::base_name(&s.name).1 { "auto".into() } else { "library".into() };
            } else {
                let fbd = crate::autoscript::fallback_dir();
                let fb = crate::autoscript::file_names_for(&it.name, "any").into_iter().map(|n| fbd.join(n)).find(|p| p.exists())
                    .unwrap_or_else(|| fbd.join(crate::autoscript::file_name(&it.name)));
                if fb.exists() {
                    info.script_path = Some(fb.to_string_lossy().into_owned());
                    info.script_source = "auto".into();
                }
            }
        }
    }
    info
}

/// Which Eagle folder new scripts go into (0.25.2). `setting`: an Eagle folder id; "" = find one by name (`names`,
/// at any depth) and, with `create`, make it at the top when there's none; "video" = the video's own folder.
/// 1.3.19 – a new file (an upscaled copy) into Eagle, in the same folder as the Eagle video it was made from. false =
/// Eagle isn't running or has another library open (the file stays where it is).
pub async fn eagle_add_beside(video: &Path, file: &Path, name: &str) -> bool {
    let Some(lib) = video.parent().and_then(|p| p.parent()).and_then(|p| p.parent()) else { return false };
    if eagle_now(lib).await != EagleNow::Here { return false; }
    let meta = video.parent().map(|p| p.join("metadata.json")).unwrap_or_default();
    let it: Option<EagleItem> = std::fs::read_to_string(&meta).ok().and_then(|s| serde_json::from_str(&s).ok());
    let folder = it.as_ref().and_then(|i| i.folders.first().cloned()).unwrap_or_default();
    let body = serde_json::json!({ "path": file.to_string_lossy(), "name": name, "annotation": "Upscaled ×2 by steamytoy (Real-ESRGAN x2plus)", "folderId": folder });
    client().post(format!("{}/api/item/addFromPath", eagle_url())).json(&body).send().await.ok().is_some_and(|r| r.status().is_success())
}

pub async fn eagle_target_folder(lib: &Path, setting: &str, names: &[&str], create: Option<&str>, video_folders: &[String]) -> Option<String> {
    if setting == "video" { return video_folders.first().cloned(); }
    let all = eagle_folders(lib);
    if !setting.is_empty() && all.iter().any(|f| f.id == setting) { return Some(setting.to_string()); }
    if let Some(f) = all.iter().find(|f| names.iter().any(|n| f.name.trim().eq_ignore_ascii_case(n))) { return Some(f.id.clone()); }
    if let Some(name) = create {
        if let Ok(r) = client().post(format!("{}/api/folder/create", eagle_url())).json(&serde_json::json!({ "folderName": name })).send().await {
            if let Ok(v) = r.json::<Value>().await {
                if v["status"] == "success" { if let Some(id) = v["data"]["id"].as_str() { return Some(id.to_string()); } }
            }
        }
    }
    video_folders.first().cloned()
}

/// The Eagle item a video file belongs to (its .info folder's metadata.json) and the library it lives in.
fn eagle_item_of(video_path: &str) -> Option<(EagleItem, PathBuf)> {
    let parent = Path::new(video_path).parent()?.to_path_buf();
    if !parent.extension().map(|e| e == "info").unwrap_or(false) { return None; }
    let it: EagleItem = serde_json::from_str(&std::fs::read_to_string(parent.join("metadata.json")).ok()?).ok()?;
    let lib = parent.parent()?.parent()?.to_path_buf();
    Some((it, lib))
}
pub fn is_eagle_video(video_path: &str) -> bool { eagle_item_of(video_path).is_some() }

/// steamyedit, a video in Eagle: the edited script goes INTO Eagle – your funscript folder, named like the video so
/// steamylib pairs them (the same way steamyscripts are kept). `tmp` is the written file (Eagle copies it in).
/// Ok(None) = not an Eagle video. Err = Eagle isn't running, or didn't take the file. Returns (path, folder name).
pub async fn save_edit_eagle(video_path: &str, tmp: &Path, folder_setting: &str, db: &Db) -> Result<Option<(String, String)>> {
    let Some((it, lib)) = eagle_item_of(video_path) else { return Ok(None) };
    match eagle_now(&lib).await {
        EagleNow::Here => {}
        EagleNow::Closed => anyhow::bail!("Eagle isn't running – start Eagle, then save again"),
        EagleNow::Other(open) => anyhow::bail!("Eagle has “{open}” open, but this video is in “{}”. Open that library in Eagle, then save again", lib_name(&lib)),
    }
    let folder = eagle_target_folder(&lib, folder_setting, &["funscripts", "funscript"], None, &it.folders).await;
    let folder_name = folder.as_ref().and_then(|id| eagle_folders(&lib).into_iter().find(|f| &f.id == id)).map(|f| f.name).unwrap_or_else(|| "Eagle".into());
    let start = (now_secs() as f64 - 5.0) * 1000.0;
    let body = serde_json::json!({
        "path": tmp.to_string_lossy(),
        "name": it.name,
        "tags": ["steamytoy-edit"],
        "annotation": "Edited in steamytoy (steamyedit)",
        "folderId": folder.clone().unwrap_or_default(),
    });
    let ok = client().post(format!("{}/api/item/addFromPath", eagle_url())).json(&body).send().await.ok().map(|r| r.status().is_success()).unwrap_or(false);
    if !ok { anyhow::bail!("Eagle didn't take the file"); }
    // Eagle imports in the background – look for the new item for a few seconds
    for _ in 0..15 {
        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        let found = eagle_get(&format!("/api/item/list?ext=funscript&limit=50&keyword={}", urlencode(&it.name))).await
            .ok().and_then(|v| serde_json::from_value::<Vec<EagleItem>>(v).ok()).unwrap_or_default();
        if let Some(s) = found.iter().filter(|s| !s.is_deleted && s.name.eq_ignore_ascii_case(&it.name) && s.btime >= start).max_by(|a, b| a.btime.total_cmp(&b.btime)) {
            let p = item_file(&lib, s);
            if p.exists() {
                let _ = std::fs::remove_file(tmp);
                let ps = p.to_string_lossy().into_owned();
                // this video plays it from now on (a real script wins over a steamyscript)
                let key = format!("eagle:{}", it.id);
                db.upsert(&key, "eagle", &it.id, &it.name, video_path, &ps, &eagle_thumb(&lib, &it),
                          it.duration.unwrap_or(0.0), it.size.unwrap_or(0.0) as i64, (it.btime / 1000.0) as i64, false, now_secs())?;
                db.set_folders(&key, &it.folders)?;
                return Ok(Some((ps, folder_name)));
            }
        }
    }
    anyhow::bail!("Eagle took the file but it didn't show up – look in Eagle, then resync steamylib")
}

/// Save a steamyscript the same way real scripts are kept:
/// - it already exists (re-save after tuning) → overwrite that file
/// - Eagle video → into Eagle, same name + " AUTO-GEN", same folder, tag "auto-gen"
///   (Eagle closed or with another library open → steamytoy's auto-gen folder; it's paired from there)
/// - folder video → next to the video (not writable → steamytoy's auto-gen folder)
/// Returns (path, where).
pub async fn save_auto(video_path: &str, name: &str, actions: &[(f64, f64)], params: &crate::autoscript::AutoParams,
                       existing: Option<String>, db: &Db, auto_folder: &str, vref: &crate::autoscript::VideoRef, label: Option<&str>, extra: &crate::autoscript::Extra) -> Result<(String, String)> {
    use crate::autoscript::{fallback_dir, parse_name, is_ours, fit_name, name_tail, naming, kind_of_file};
    // (1.12.0) changed, not new: the version it was first made with stays on its card, whatever the file is called
    let changed = existing.as_deref().map(Path::new).filter(|p| kind_of_file(p) == Some((match params.toy.as_str() { "vibrate" => "vibrate", "stroke" => "stroke", _ => "any" }, params.engine == "gen")));
    let extra = &crate::autoscript::Extra { first: changed.and_then(crate::autoscript::first_of), ..extra.clone() };
    let write_funscript = |p: &Path, t: &str, a: &[(f64, f64)], pr: &crate::autoscript::AutoParams| crate::autoscript::write_funscript_full(p, t, a, pr, Some(vref), Some(extra));
    let nm = naming();
    let keep = nm.again == "keep";
    let label = label.map(|l| l.trim()).filter(|l| !l.is_empty()).unwrap_or("2").replace(|c: char| r#"<>:"/\|?*"#.contains(c), "");
    // the version this is: for vibrators or for strokers (an older one without a kind stays as it is)
    let kind: &str = if params.toy == "stroke" || params.toy == "vibrate" { &params.toy } else { "any" };
    let pro = params.engine == "gen";   // (1.3.18) a Pro version is its own file next to the Classic one
    let file_name = |n: &str| crate::autoscript::file_name_for(n, kind, pro);
    let slot = if pro { format!("{kind}+pro") } else { kind.to_string() };
    let video = Path::new(video_path);
    // 1. re-save (only the same version – the other one gets its own file)
    if let Some(ex) = existing.filter(|e| {
        let p = Path::new(e);
        p.exists() && !in_eagle_trash(p) && p.file_stem().and_then(|s| s.to_str()).map(|s| parse_name(s).1 == Some(kind)).unwrap_or(false)
            && crate::autoscript::is_pro_path(e) == pro
    }) {
        write_funscript(Path::new(&ex), name, actions, params)?;
        return Ok((ex, "updated".into()));
    }
    let now = now_secs();
    // 2. Eagle video?
    let parent = video.parent().map(|x| x.to_path_buf()).unwrap_or_default();
    let meta = parent.join("metadata.json");
    let eagle_item: Option<EagleItem> = if parent.extension().map(|e| e == "info").unwrap_or(false) {
        std::fs::read_to_string(&meta).ok().and_then(|s| serde_json::from_str(&s).ok())
    } else {
        None
    };
    if let (Some(it), Some(lib)) = (eagle_item, parent.parent().and_then(|x| x.parent())) {
        // (1.3.26) "Keep both": a version of this kind there already → the new one gets the style's name
        let had = db.autos(&format!("eagle:{}", it.id)).iter().any(|(k, _)| *k == slot);
        let script_name = if keep && had { format!("{} – {label}", crate::autoscript::script_name_for(&it.name, kind, pro)) } else { crate::autoscript::script_name_for(&it.name, kind, pro) };
        let tmp = fallback_dir().join(format!("{script_name}.funscript"));
        write_funscript(&tmp, &it.name, actions, params)?;
        let mut final_path = tmp.to_string_lossy().into_owned();
        let now_open = eagle_now(lib).await;
        let mut place = if matches!(now_open, EagleNow::Other(_)) { "steamytoy's auto-gen folder (Eagle has another library open)" } else { "steamytoy's auto-gen folder (Eagle is closed)" }.to_string();
        let here = now_open == EagleNow::Here;
        // your steamyscript folder in Eagle (0.25.2) – "steamyscripts", made if it isn't there
        let folder = if here { eagle_target_folder(lib, auto_folder, &["steamyscripts", "steamyscript"], Some("steamyscripts"), &it.folders).await } else { None };
        let body = serde_json::json!({
            "path": tmp.to_string_lossy(),
            "name": script_name,
            "tags": [crate::autoscript::suffix()],
            "annotation": "Generated from the video's audio by steamytoy",
            "folderId": folder.unwrap_or_default(),
        });
        // (1.15.1) what's there already under this name: the new one is another item (an old one was taken for it)
        let list = || async { eagle_get(&format!("/api/item/list?ext=funscript&limit=50&keyword={}", urlencode(&script_name))).await
            .ok().and_then(|v| serde_json::from_value::<Vec<EagleItem>>(v).ok()).unwrap_or_default() };
        let before: std::collections::HashSet<String> = if here { list().await.into_iter().map(|s| s.id).collect() } else { Default::default() };
        let added = here && client().post(format!("{}/api/item/addFromPath", eagle_url())).json(&body).send().await
            .is_ok_and(|r| r.status().is_success());
        if added {
            // Eagle imports in the background – look for the new item for a few seconds
            for _ in 0..12 {
                tokio::time::sleep(std::time::Duration::from_millis(400)).await;
                let found = list().await;
                if let Some(s) = found.iter().filter(|s| !s.is_deleted && !before.contains(&s.id) && s.name.eq_ignore_ascii_case(&script_name))
                    .max_by(|a, b| a.btime.total_cmp(&b.btime)) {
                    let p = item_file(lib, s);
                    if p.exists() {
                        final_path = p.to_string_lossy().into_owned();
                        place = "Eagle".into();
                        let _ = std::fs::remove_file(&tmp);
                        break;
                    }
                }
            }
        }
        let key = format!("eagle:{}", it.id);
        keep_real_script(db, &key, video_path, &final_path, |sp| {
            db.upsert(&key, "eagle", &it.id, &it.name, video_path, sp, &eagle_thumb(lib, &it),
                      it.duration.unwrap_or(0.0), it.size.unwrap_or(0.0) as i64, (it.btime / 1000.0) as i64, sp == final_path, now)
        })?;
        db.set_folders(&key, &it.folders)?;
        db.add_auto(&key, kind, &final_path)?;
        return Ok((final_path, place));
    }
    // 3. a video in a normal folder (1.3.26: where and how it's named from the settings; never over a file that isn't
    // steamytoy's; a long name shortened to fit)
    let stem = video.file_stem().and_then(|s| s.to_str()).unwrap_or("video").to_string();
    let key = format!("file:{}", video_path.to_lowercase());
    let to_folder = nm.place == "folder" && !nm.dir.trim().is_empty();
    let dir: PathBuf = if to_folder { let d = PathBuf::from(nm.dir.trim()); let _ = std::fs::create_dir_all(&d); d } else { parent.clone() };
    let tail = name_tail(kind, pro);
    let named = |t: &str| dir.join(fit_name(&dir, &stem, t));
    let same_video = |p: &Path| crate::autoscript::read_card(p).and_then(|c| c["video"]["size"].as_u64()).map(|s| s == vref.size || vref.size == 0).unwrap_or(true);
    // "Works in other players": the chosen one gets the video's own name – only where no real funscript is
    let real = video.with_extension("funscript");
    let mut main = false;
    if nm.mode == "players" && !to_folder && (kind == nm.main_kind || kind == "any") && (!real.exists() || is_ours(&real)) {
        match real.is_file().then(|| kind_of_file(&real)).flatten() {
            None => main = true,
            Some((k2, p2)) if k2 == kind && p2 == pro => main = true,          // the same version again
            Some((k2, p2)) if (pro && nm.main == "pro") || (!pro && nm.main == "classic") => {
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
        && (!vibf.exists() || (is_ours(&vibf) && kind_of_file(&vibf) == Some(("vibrate", pro))));
    let mut next = if main { real.clone() } else if as_vib { vibf.clone() } else { named(&tail) };
    if next.exists() {
        if !is_ours(&next) {
            // someone else's file: never written over – the steamytoy name, numbered if that's taken too
            next = named(&tail);
            let mut n = 2;
            while next.exists() && !is_ours(&next) { next = named(&format!("{tail} {n}")); n += 1; }
        }
        if next.exists() && is_ours(&next) && !same_video(&next) {
            // your steamyscript folder: another video with the same name – its folder's name added
            let pf = parent.file_name().and_then(|s| s.to_str()).unwrap_or("video").to_string();
            next = named(&format!("{tail} – {pf}"));
        }
        if next.exists() && keep && db.autos(&key).iter().any(|(k, _)| *k == slot) {
            next = named(&format!("{tail} – {label}"));
            let mut n = 2;
            while next.exists() { next = named(&format!("{tail} – {label} {n}")); n += 1; }
        } else if next.exists() && is_ours(&next) {
            // replace: the one there goes to "deleted steamyscripts" first – you can get it back
            let bin = if cfg!(test) { std::env::temp_dir().join(format!("steamytoy-deleted-{}", std::process::id())) } else { crate::store::data_dir().join("deleted steamyscripts") };
            let _ = delete_auto(&next, &bin).await;
        }
    }
    let (path, place) = match write_funscript(&next, &stem, actions, params) {
        Ok(()) => (next, if to_folder { "in your steamyscript folder".to_string() } else if main { "under the video's own name – other players load it".to_string() }
                         else if as_vib { "as the video's script for vibrators (.vib) – other players load it".to_string() } else { "next to the video".to_string() }),
        Err(_) => {
            let fb = fallback_dir().join(file_name(&stem));
            write_funscript(&fb, &stem, actions, params)?;
            (fb, "steamytoy's auto-gen folder (the folder isn't writable)".to_string())
        }
    };
    let size = std::fs::metadata(video).map(|m| m.len() as i64).unwrap_or(0);
    let ps = path.to_string_lossy().into_owned();
    keep_real_script(db, &key, video_path, &ps, |sp| {
        db.upsert(&key, "folder", "", &stem, video_path, sp, "", 0.0, size, now, sp == ps, now)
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

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::autoscript::AutoParams;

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

    #[test]
    fn eagle_trash_is_recognised() {
        let base = std::env::temp_dir().join(format!("steamytoy-trash-{}", std::process::id()));
        let item = base.join("images").join("ABC.info");
        std::fs::create_dir_all(&item).unwrap();
        let f = item.join("clip steamytoy-auto-script vibe.funscript");
        std::fs::write(&f, "{}").unwrap();
        std::fs::write(item.join("metadata.json"), r#"{"id":"ABC","name":"clip steamytoy-auto-script vibe","isDeleted":true}"#).unwrap();
        assert!(in_eagle_trash(&f), "an item in Eagle's trash");
        std::fs::write(item.join("metadata.json"), r#"{"id":"ABC","name":"clip steamytoy-auto-script vibe","isDeleted":false}"#).unwrap();
        assert!(!in_eagle_trash(&f), "a live item");
        assert!(!in_eagle_trash(&base.join("plain.funscript")), "not an Eagle item at all");
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn eagle_folder_includes_subfolders() {
        let lib = std::env::temp_dir().join(format!("steamytoy-lib-{}", std::process::id()));
        std::fs::create_dir_all(&lib).unwrap();
        std::fs::write(lib.join("metadata.json"), r#"{"folders":[
            {"id":"A","name":"My videos","children":[{"id":"A1","name":"Music","children":[{"id":"A1a","name":"Slow"}]},{"id":"A2","name":"Games"}]},
            {"id":"B","name":"Other","children":[]}]}"#).unwrap();
        let set = with_subfolders(&lib, &["A1".to_string()]);
        assert!(set.contains("A1") && set.contains("A1a") && !set.contains("A2") && !set.contains("A"));
        let flat = eagle_folders(&lib);
        assert_eq!(flat.iter().map(|f| (f.name.as_str(), f.depth)).collect::<Vec<_>>(),
                   vec![("My videos", 0), ("Music", 1), ("Slow", 2), ("Games", 1), ("Other", 0)]);
        let _ = std::fs::remove_dir_all(&lib);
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
        let theirs = dir.join("clip steamyscript vibe.funscript");
        std::fs::write(&theirs, r#"{"actions":[{"at":0,"pos":0}]}"#).unwrap();
        let db = Db::open(&dir).unwrap();
        let acts = vec![(0.0, 0.0), (500.0, 90.0), (1000.0, 0.0)];
        let p = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let vref = crate::autoscript::VideoRef::of(&video, 12.5);
        let (mine, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, "", &vref, None, &crate::autoscript::Extra::default()).await.unwrap();
        assert!(mine.ends_with("clip steamyscript vibe 2.funscript"), "{mine}");
        assert_eq!(std::fs::read_to_string(&theirs).unwrap(), r#"{"actions":[{"at":0,"pos":0}]}"#, "theirs untouched");
        let card = crate::autoscript::read_card(Path::new(&mine)).unwrap();
        assert_eq!((card["type"].as_str(), card["toy"].as_str(), card["video"]["size"].as_u64()), (Some("steamyscript"), Some("vibrate"), Some(12)));
        // 1.12.0 – which version made it: now this one; changed later, the first one stays on the card
        let mut at = mine.clone();
        let vers = |at: &str| crate::engine::meta_of(&serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap());
        let now = env!("CARGO_PKG_VERSION");
        assert_eq!((vers(&at)["ver"].as_str(), vers(&at)["first"].as_str()), (Some(now), None));
        let aged = std::fs::read_to_string(&mine).unwrap().replace(&format!("steamytoy {now}"), "steamytoy 1.4.0");
        std::fs::write(&mine, aged).unwrap();
        assert_eq!(vers(&at)["ver"], "1.4.0");
        for _ in 0..2 {
            at = save_auto(&video.to_string_lossy(), "clip", &acts, &p, Some(at.clone()), &db, "", &vref, None, &crate::autoscript::Extra::default()).await.unwrap().0;
            assert_eq!(at, mine, "the same file");
            assert_eq!((vers(&at)["ver"].as_str(), vers(&at)["first"].as_str()), (Some(now), Some("1.4.0")));
        }
        assert_eq!(crate::engine::meta_of(&serde_json::json!({"metadata": {"steamytoy_auto": {}}})), serde_json::json!({"ver": "old"}));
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
        let (path, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
        assert!(path.to_lowercase().ends_with("clip.vib.funscript"), "{path}");
        assert_eq!(std::fs::read_to_string(&real).unwrap(), real_text, "the real funscript is untouched");
        let v: serde_json::Value = serde_json::from_str(real_text).unwrap();
        assert_eq!(crate::engine::meta_of(&v), serde_json::json!({"creator": "someone", "tags": ["handy", "pov"]}));
        assert_eq!(crate::engine::meta_of(&serde_json::json!({"actions": [], "metadata": {"steamyedit": true}})), serde_json::json!({"edited": true}));
        // (1.5.3) deleting: somebody's funscript is refused, one saved from steamyedit moves to the folder
        let bin = dir.join("bin");
        assert!(delete_edited(&real, &bin).await.is_err() && real.exists());
        let ed = dir.join("mine.funscript"); std::fs::write(&ed, r#"{"actions":[],"metadata":{"steamyedit":true}}"#).unwrap();
        let gone = delete_edited(&ed, &bin).await.unwrap();
        assert!(!ed.exists() && Path::new(&gone).exists(), "moved, not gone for good");
        // only a vibrator script made by someone else: the video has a script
        std::fs::remove_file(&real).unwrap(); std::fs::remove_file(&path).unwrap();
        let vib = dir.join("clip.vib.funscript");
        std::fs::write(&vib, r#"{"actions":[{"at":0,"pos":10},{"at":400,"pos":80}]}"#).unwrap();
        assert_eq!(script_for_file(&video).map(|x| x.0), Some(vib.clone()));
        crate::autoscript::set_naming(&crate::store::LibrarySettings::default());
        let _ = std::fs::remove_dir_all(&dir);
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
        let (c, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &classic, None, &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
        let (g, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &pro, Some(c.clone()), &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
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
        let (g2, how) = save_auto(&video.to_string_lossy(), "clip", &acts, &pro, Some(g.clone()), &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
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

        let (path, place) = save_auto(&video.to_string_lossy(), "clip", &acts, &p, None, &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
        assert_eq!(place, "next to the video");
        assert!(path.ends_with(&format!("clip {}.funscript", crate::autoscript::suffix())), "{path}");   // 0.28.13: no "how" word
        assert_eq!(crate::autoscript::read_params(Path::new(&path)).unwrap().depth, 0.9);
        let (found, auto) = script_for_file(&video).unwrap();
        assert!(auto && found.to_string_lossy() == path);

        // tuning + save again overwrites the same file
        let p2 = AutoParams { depth: 0.5, ..Default::default() };
        let (path2, place2) = save_auto(&video.to_string_lossy(), "clip", &acts, &p2, Some(path.clone()), &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
        assert_eq!((path2.as_str(), place2.as_str()), (path.as_str(), "updated"));
        assert_eq!(crate::autoscript::read_params(Path::new(&path)).unwrap().depth, 0.5);

        // two versions: one for vibrators, one for strokers – each its own file, the older one stays
        let pv = AutoParams { toy: "vibrate".into(), ..Default::default() };
        let ps = AutoParams { toy: "stroke".into(), shape: "beats".into(), ..Default::default() };
        let (vib, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &pv, Some(path.clone()), &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
        let (stk, _) = save_auto(&video.to_string_lossy(), "clip", &acts, &ps, Some(vib.clone()), &db, "", &crate::autoscript::VideoRef::default(), None, &crate::autoscript::Extra::default()).await.unwrap();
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

#[cfg(test)]
mod eagle_detect_tests {
    use super::*;
    #[test]
    fn an_eagle_library_is_recognised_a_normal_folder_is_not() {
        let base = std::env::temp_dir().join(format!("st-eagle-{}", std::process::id()));
        let lib = base.join("My.library");
        let plain = base.join("Videos");
        std::fs::create_dir_all(lib.join("images")).unwrap();
        std::fs::create_dir_all(&plain).unwrap();
        std::fs::write(lib.join("metadata.json"), "{\"folders\":[]}").unwrap();
        assert!(is_eagle_library(&lib));
        assert!(!is_eagle_library(&plain));
        let folders = vec![plain.to_string_lossy().into_owned(), lib.to_string_lossy().into_owned()];
        assert_eq!(eagle_libraries(&folders), vec![lib.to_string_lossy().into_owned()]);
        assert!(same_path("D:\\Eagle\\My.library\\", "d:/eagle/my.library"));
        let _ = std::fs::remove_dir_all(&base);
    }
}

#[cfg(test)]
#[path = "eagle_tests.rs"]
mod eagle_tests;
