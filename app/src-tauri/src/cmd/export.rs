// 1.68.0 (Idea 3, the user's pick C2, 2026-12-11): steamyexport – the only place a script lands in your folders.
// New steamyscripts (Classic, Pro, JOI) wait as drafts in steamytoy's own folder (`autoscript::drafts_dir`), steamyfix's
// in its own folder; they play from there. Export writes the names every player finds (<clip>.funscript for strokes,
// <clip>.vib.funscript for vibration), never over a file without asking (Keep both · Replace → the recycle bin · Skip).
// steamytoy's mark stays inside every exported script (the user, 2026-12-11: "Keep mark + hint") – there's no option to strip it.
use crate::*;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone)]
pub(crate) struct There {
    pub(crate) path: String,
    /// one of steamytoy's own (else handmade / somebody else's)
    pub(crate) ours: bool,
    pub(crate) made: i64,
    /// (1.81.0) which kind: "classic" / "pro" / "joi" / "fix" ("" = handmade)
    pub(crate) way: String,
}
#[derive(Serialize, Clone)]
pub(crate) struct Draft {
    pub(crate) path: String,
    /// the video it's for ("" = not found any more: it can only be cancelled)
    pub(crate) video: String,
    pub(crate) key: String,
    pub(crate) clip: String,
    /// "vibrate" / "stroke"
    pub(crate) kind: String,
    /// "classic" / "pro" / "joi" / "fix"
    pub(crate) way: String,
    /// (1.178.0) its own version, "vibrate+hero:9"
    pub(crate) sv: String,
    pub(crate) made: i64,
    /// the file name Export writes next to the video
    pub(crate) target: String,
    /// (1.127.0, TODO 140) the name as a steamyscript, (1.213.0) "Clip - Beat v41 - vibrator.steamyscript" (`steamy_place`)
    pub(crate) starget: String,
    /// what the draft itself is: "steamyscript" / "funscript" (the hint in steamyexport)
    pub(crate) form: String,
    /// a file with that name is already there
    pub(crate) there: Option<There>,
    /// (1.81.0) the name the new one gets beside it
    pub(crate) beside: String,
    /// characters some players and the Handy can't read (é, #, …)
    pub(crate) odd: String,
    /// already exported as a folder or a zip: (how, where, when)
    pub(crate) exported: Option<(String, String, i64)>,
    /// (1.71.0) made on another PC (the farm, a copy): its card names another PC's code
    pub(crate) other_pc: bool,
    /// (1.96.0, TODO 101) the video's size in bytes, and what the two ways with the video write (there's a file already: the next free name)
    pub(crate) size: u64,
    pub(crate) pack: Pack,
}
#[derive(Serialize, Clone, Default)]
pub(crate) struct Pack {
    /// Video + script, into a folder: the folder, the script in it, and the video is in there already
    pub(crate) folder: String,
    pub(crate) script: String,
    pub(crate) has_video: bool,
    /// Video + script, as a zip
    pub(crate) zip: String,
}
/// The same names `export_one` takes
fn pack_of(video: &Path, clip: &str, target: &str, dir: &Path) -> (u64, Pack) {
    let size = |p: &Path| std::fs::metadata(p).map(|m| m.len()).ok();
    let name = |p: PathBuf| p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let free = |p: PathBuf| if p.exists() { numbered(&p) } else { p };
    let f = dir.join(clip); let f = if f.exists() && !f.is_dir() { numbered(&f) } else { f };
    let own = size(video);
    let has_video = own.is_some() && video.file_name().is_some_and(|n| size(&f.join(n)) == own);
    (own.unwrap_or(0), Pack { script: name(free(f.join(target))), has_video, zip: name(free(dir.join(format!("{clip}.zip")))), folder: name(f) })
}

pub(crate) fn mtime(p: &Path) -> i64 {
    std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0)
}
fn exported_file() -> PathBuf { crate::autoscript::drafts_dir().join("exported.json") }
pub(crate) fn exported_all() -> serde_json::Map<String, serde_json::Value> {
    std::fs::read_to_string(exported_file()).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v.as_object().cloned()).unwrap_or_default()
}
/// what's written down about one draft's exports (for the keeper's Undo)
pub(crate) fn exported_of(path: &str) -> Option<serde_json::Value> { exported_all().get(&path.to_lowercase()).cloned() }
pub(crate) fn exported_put(path: &str, v: Option<serde_json::Value>) {
    let mut m = exported_all();
    match v {
        Some(mut v) => {
            // (1.117.5) the copies it left in folders stay known, also when it goes out another way afterwards
            if v.get("copies").is_none() { if let Some(c) = m.get(&path.to_lowercase()).map(|o| serde_json::json!(copies_of(o).iter().map(|(p, at)| serde_json::json!({ "out": p, "m": at })).collect::<Vec<_>>())) { v["copies"] = c; } }
            m.insert(path.to_lowercase(), v);
        }
        None => { m.remove(&path.to_lowercase()); }
    }
    m.retain(|k, _| Path::new(k).exists());
    exported_keep(&exported_file(), m);
}
/// (1.185.0) nothing to remember = no file: an empty one was left behind and counted as a script
fn exported_keep(f: &Path, m: serde_json::Map<String, serde_json::Value>) {
    let _ = if m.is_empty() { std::fs::remove_file(f) } else { std::fs::write(f, serde_json::Value::Object(m).to_string()) };
}
/// (1.213.0) drafts or their copies got new names or places: what's written down about them follows
pub(crate) fn exported_moved(data: &Path, to: &dyn Fn(&str) -> Option<String>) {
    let f = data.join("drafts").join("exported.json");
    let Some(m) = std::fs::read_to_string(&f).ok().and_then(|s| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&s).ok()) else { return };
    let mut any = false;
    let mut new = |v: &mut serde_json::Value| if let Some(n) = v.as_str().and_then(to) { *v = n.into(); any = true; };
    let mut out = serde_json::Map::new();
    for (k, mut v) in m {
        new(&mut v["out"]);
        if let Some(a) = v["copies"].as_array_mut() { for c in a { new(&mut c["out"]); } }
        let mut key = serde_json::Value::String(k); new(&mut key);
        out.insert(key.as_str().unwrap_or("").to_lowercase(), v);
    }
    if any { exported_keep(&f, out); }
}
/// (1.151.5) the notes of drafts that aren't there any more go: a new script of that clip started as "exported"
pub(crate) fn exported_tidy(data: &Path) {
    let f = data.join("drafts").join("exported.json");
    let Some(mut m) = std::fs::read_to_string(&f).ok().and_then(|s| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&s).ok()) else { return };
    let n = m.len(); m.retain(|k, _| Path::new(k).exists());
    if m.len() != n || m.is_empty() { exported_keep(&f, m); }
}
/// (1.117.5, the user: "The scripts i delete inside steamytoy actually never get deleted" · picked "take them along" and "replace
/// it") every copy *Only the script, into a folder* wrote for one draft: (where, its time when written; 0 = from before 1.117.5)
pub(crate) fn copies_of(v: &serde_json::Value) -> Vec<(String, i64)> {
    let mut out: Vec<(String, i64)> = v["copies"].as_array().map(|a| a.iter().filter_map(|c| Some((c["out"].as_str()?.to_string(), c["m"].as_i64().unwrap_or(0)))).collect()).unwrap_or_default();
    if v["how"] == "copy" { if let Some(o) = v["out"].as_str() { if !out.iter().any(|(p, _)| p.eq_ignore_ascii_case(o)) { out.push((o.to_string(), 0)); } } }
    out
}
/// A funscript steamytoy made (its mark inside), never a handmade one
fn ours(p: &Path) -> bool { crate::autoscript::is_ours(p) || crate::fix::card(p).is_some() }   // (the same as the page's "made by steamytoy")
/// The keeper asks before a draft goes: its copies in other folders (read now, the list forgets the draft once it's gone)
pub(crate) fn copies_for(draft: &Path) -> Vec<(String, i64)> {
    exported_all().get(&draft.to_string_lossy().to_lowercase()).map(copies_of).unwrap_or_default()
}
/// …and after: they go along into the recycle bin. Only steamytoy's own, and only while unchanged since steamytoy wrote them
/// (another draft written over it keeps it). Returns how many went
pub(crate) fn bin_copies(copies: Vec<(String, i64)>) -> usize {
    let mut n = 0;
    for (p, at) in copies {
        let pb = Path::new(&p);
        if !pb.is_file() || !ours(pb) || (at != 0 && mtime(pb) != at) { continue; }
        match to_recycle_bin(pb) { Ok(()) => { n += 1; let d = crate::store::data_dir(); crate::looks::forget(&d, &p); crate::called::forget(&d, &p); log::info!("[export] its copy went along, into the recycle bin: {}", crate::report::shy(pb)); } Err(e) => log::warn!("[export] its copy stays: {}: {}", crate::report::shy(pb), crate::report::clean(&e.to_string(), &[])) }
    }
    n
}
/// Characters that trip some players and the Handy's cloud: anything outside plain ASCII, and # % & + { } [ ] ; ~ '
pub(crate) fn odd_chars(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() { if (!c.is_ascii() || "#%&+{}[];~'`".contains(c)) && !out.contains(c) { out.push(c); } }
    out
}
fn target_name(stem: &str, kind: &str) -> String { if kind == "vibrate" { format!("{stem}.vib.funscript") } else { format!("{stem}.funscript") } }
/// "<clip> (2).vib.funscript", "<clip> (3).zip" … – the first free one
fn numbered(p: &Path) -> PathBuf {
    let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("script.funscript").to_string();
    let (base, ext) = if let Some(b) = name.strip_suffix(".vib.funscript") { (b.to_string(), ".vib.funscript".to_string()) }
        else if let Some(i) = name.rfind('.') { (name[..i].to_string(), name[i..].to_string()) } else { (name.clone(), String::new()) };
    let dir = p.parent().map(|d| d.to_path_buf()).unwrap_or_default();
    // (1.81.0: never the name of another clip – "Clip (2).mp4" would take "Clip (2).funscript" for its own)
    let clips: Vec<String> = std::fs::read_dir(&dir).map(|r| r.flatten().map(|e| e.path()).filter(|q| !q.extension().is_some_and(|e| e.eq_ignore_ascii_case("funscript") || e.eq_ignore_ascii_case(crate::sfile::EXT) || e.eq_ignore_ascii_case("zip")))
        .filter_map(|q| q.file_stem().and_then(|s| s.to_str()).map(|s| s.to_lowercase())).collect()).unwrap_or_default();
    let script = ext.ends_with("funscript") || ext.ends_with(crate::sfile::EXT);
    (2..).map(|n| (format!("{base} ({n})"), n)).filter(|(b, _)| !script || !clips.contains(&b.to_lowercase())).map(|(b, _)| dir.join(format!("{b}{ext}"))).find(|q| !q.exists()).unwrap()
}

/// Are these two files one and the same script (a draft and what went out of it before)? Not another version, not an edit of it
fn same_script(a: &Path, b: &Path) -> bool {
    let id = |p: &Path| { let v = crate::sfile::head(p)?; let m = &v["metadata"]; let c = &m["steamytoy_id"];
        let made = if m["steamyfix"].is_object() { m["steamyfix"]["made"].to_string() } else { c["first"]["made"].as_str().or(c["made"].as_str()).unwrap_or("null").to_string() };
        (made != "null").then(|| (made, crate::sfile::what_is(p), c["video"]["size"].as_u64(), m["steamyedit"] == true)) };
    id(a).is_some_and(|x| id(b) == Some(x))
}
/// (1.213.0, TODO 341) where a draft's steamyscript lands in a folder: "Clip - Beat v41 - vibrator.steamyscript". What went out of the same
/// draft before is replaced (its old file goes into the recycle bin); another version, another toy's or anybody else's file never is
fn steamy_place(dir: &Path, draft: &Path, clip: &str, way: &str, kind: &str, copies: &[(String, i64)]) -> PathBuf {
    let own = own_part(draft);
    let v = crate::sfile::what_is(draft).map_or(0, |w| w.1);
    let mine = |p: &Path| match copies.iter().find(|c| p.to_string_lossy().eq_ignore_ascii_case(&c.0)) { Some((_, at)) => ours(p) && (*at == 0 || *at == mtime(p)), None => ours(p) && same_script(draft, p) };
    crate::sfile::new_name(dir, clip, way, v, kind, &own, &mine)
}
/// The name of its own a script has ("slow one", "take 2"), "" = none
fn own_part(p: &Path) -> String {
    let n = crate::called::of(&crate::store::data_dir(), &p.to_string_lossy());
    if !n.is_empty() { return n; }
    p.file_stem().and_then(|s| s.to_str()).and_then(crate::sfile::split_name).map(|s| s.own.to_string()).unwrap_or_default()
}
/// Every draft: the steamyscripts in the drafts folder and steamyfix's own, newest first
pub(crate) fn drafts(db: &Db) -> Vec<Draft> { drafts_in(db, None) }
/// (1.74.0, "Change…") the same, with `there` looked up in the folder you picked instead of next to the clip
pub(crate) fn drafts_in(db: &Db, dir: Option<&Path>) -> Vec<Draft> {
    let autos = db.all_autos();
    let videos = db.list().unwrap_or_default();
    let clips = crate::twins::merged(videos.clone());   // (1.90.0: the same video in two folders is one clip)
    let done = exported_all();
    let mut files: Vec<PathBuf> = std::fs::read_dir(crate::autoscript::drafts_dir()).map(|r| r.flatten().map(|e| e.path())
        .filter(|p| p.is_file() && crate::sfile::is_script(p) && crate::autoscript::is_ours(p)).collect()).unwrap_or_default();
    files.extend(crate::fix::own_all().into_iter().filter(|p| !p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.contains(" – "))));   // (its kept copies aren't drafts)
    let mut out = vec![];
    for p in files {
        let ps = p.to_string_lossy().into_owned();
        let fixc = crate::fix::card(&p);
        // its video: the library's row for it, else (steamyfix) the card, else the same hashed key
        let mut video = autos.iter().find(|a| a.2.eq_ignore_ascii_case(&ps)).map(|a| a.3.clone()).unwrap_or_default();
        if video.is_empty() { if let Some(c) = &fixc { video = c["video"].as_str().unwrap_or("").to_string(); } }
        // (1.74.0) a clip that was renamed or moved since: the card still has its old place – the hashed key finds it
        if fixc.is_some() && !video.is_empty() && !Path::new(&video).is_file() { video.clear(); }
        if video.is_empty() && fixc.is_some() {
            let h = p.file_name().and_then(|s| s.to_str()).and_then(|s| s.split('.').next()).unwrap_or("").to_string();
            if let Some(v) = videos.iter().find(|v| crate::files::hashed(&v.key) == h) { video = v.video_path.clone(); }
        }
        if video.is_empty() {
            // by the card's video name (a library that was scanned again)
            if let Some(n) = crate::autoscript::read_card(&p).and_then(|c| c["video"]["name"].as_str().map(|s| s.to_lowercase())) {
                let same: Vec<&str> = videos.iter().filter(|v| Path::new(&v.video_path).file_name().and_then(|f| f.to_str()).is_some_and(|f| f.to_lowercase() == n)).map(|v| v.video_path.as_str()).collect();
                let whole = crate::sfile::read(std::path::Path::new(&p)).unwrap_or_default();
                if let Some(v) = by_name(&same, &whole, |f| std::fs::metadata(f).map(|m| m.len()).unwrap_or(0)) { video = v.to_string(); }
            }
        }
        if let Some(c) = clips.iter().find(|c| c.also.iter().any(|a| a.video_path.eq_ignore_ascii_case(&video))) { if Path::new(&c.video_path).is_file() { video = c.video_path.clone(); } }
        let vp = PathBuf::from(&video);
        if !video.is_empty() && !vp.is_file() { video.clear(); }
        let (kind, way) = match &fixc {
            Some(c) => (if c["to"].as_str() == Some("vibrate") || ps.ends_with(".vib.funscript") || ps.ends_with(".vib.steamyscript") { "vibrate" } else { "stroke" }.to_string(), "fix".to_string()),
            // (1.129.0) the toy written inside first (a .steamyscript's own part, the ID card): a vibrator script must never go out as a
            // plain Clip.funscript, every player takes that for a stroker (steamyscript vs funscript, 2026-12-18)
            None => { let (k, w) = crate::autoscript::kind_of_file(&p).unwrap_or(("any", "classic")); let k = crate::sfile::toy_of(&p).unwrap_or(k);
                (if k == "vibrate" || ps.ends_with(".vib.funscript") || ps.contains(" vibe.") { "vibrate" } else { "stroke" }.to_string(), w.to_string()) }
        };
        let clip = if video.is_empty() { p.file_stem().and_then(|s| s.to_str()).map(crate::sfile::plain_base).unwrap_or("").to_string() } else { vp.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string() };
        let target = target_name(&clip, &kind);
        let there = (!video.is_empty()).then(|| match dir { Some(d) => d.join(&target), None => vp.with_file_name(&target) }).filter(|t| t.exists())
            .map(|t| There { ours: crate::autoscript::is_ours(&t) || crate::fix::card(&t).is_some(), made: mtime(&t), way: if crate::fix::card(&t).is_some() { "fix".into() } else { crate::autoscript::kind_of_file(&t).map(|k| k.1.to_string()).unwrap_or_default() }, path: t.to_string_lossy().into_owned() });
        let beside = there.as_ref().and_then(|t| numbered(Path::new(&t.path)).file_name().and_then(|s| s.to_str()).map(|s| s.to_string())).unwrap_or_default();
        let was = done.get(&ps.to_lowercase()).map(copies_of).unwrap_or_default();
        let starget = steamy_place(dir.or(vp.parent()).unwrap_or(Path::new("")), &p, &clip, &way, &kind, &was).file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let form = if crate::sfile::is_steamy(&p) { "steamyscript" } else { "funscript" }.to_string();
        let exported = done.get(&ps.to_lowercase()).map(|v| (v["how"].as_str().unwrap_or("").to_string(), v["out"].as_str().unwrap_or("").to_string(), v["at"].as_i64().unwrap_or(0)))
            .filter(|e| e.2 >= mtime(&p));   // (1.99.1: changed after it went out = it waits again, the exported file is the older one)
        let key = videos.iter().find(|v| v.video_path.eq_ignore_ascii_case(&video)).map(|v| v.key.clone()).unwrap_or_else(|| format!("file:{}", video.to_lowercase()));
        let other_pc = crate::autoscript::read_card(&p).and_then(|c| c["pc"].as_str().map(|s| s != crate::autoscript::pc_tag())).unwrap_or(false);
        let (size, pack) = if video.is_empty() { (0, Pack::default()) } else { pack_of(&vp, &clip, &target, dir.or(vp.parent()).unwrap_or(Path::new(""))) };
        out.push(Draft { sv: sv_of(&p), size, pack, odd: odd_chars(&clip), path: ps, made: mtime(&p), key, clip, kind, way, target, starget, form, there, beside, exported, video, other_pc });
    }
    out.sort_by(|a, b| b.made.cmp(&a.made));
    out
}

#[tauri::command]
pub(crate) async fn drafts_list(dir: Option<String>, st: State<'_, AppState>) -> R<Vec<Draft>> {
    let db = st.db.clone();
    tauri::async_runtime::spawn_blocking(move || drafts_in(&db, dir.as_deref().filter(|d| !d.is_empty()).map(Path::new))).await.map_err(err)
}

/// (1.189.1, TODO 267) Does this file's drive have a recycle bin? A network drive or a stick has none: Windows deletes there for good, without a word
pub(crate) fn has_bin(p: &Path) -> bool {
    #[cfg(windows)] {
        let s = p.to_string_lossy(); let b = s.as_bytes();
        if b.len() < 3 || !b[0].is_ascii_alphabetic() || b[1] != b':' { return false; }   // (a network path)
        let root: Vec<u16> = format!("{}:\\", b[0] as char).encode_utf16().chain([0]).collect();
        unsafe { windows::Win32::Storage::FileSystem::GetDriveTypeW(windows::core::PCWSTR(root.as_ptr())) == 3 }   // (DRIVE_FIXED)
    }
    #[cfg(not(windows))] { let _ = p; false }
}
/// The window asks before it asks you: "bin" or "aside"
#[tauri::command]
pub(crate) async fn script_goes_to(path: String) -> R<&'static str> { Ok(if has_bin(Path::new(&path)) { "bin" } else { "aside" }) }
/// A file to Windows' recycle bin (Replace: the one that was there). Never deleted for good.
pub(crate) fn to_recycle_bin(p: &Path) -> std::result::Result<(), String> { bin_it(p, false) }
/// (1.189.1) …and where the recycle bin is switched off or too small, Windows asks first instead of deleting for good
pub(crate) fn to_bin_or_ask(p: &Path) -> std::result::Result<(), String> { bin_it(p, true) }
fn bin_it(p: &Path, ask: bool) -> std::result::Result<(), String> {
    #[cfg(windows)] {
        use windows::Win32::UI::Shell::{SHFileOperationW, SHFILEOPSTRUCTW, FO_DELETE, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FOF_WANTNUKEWARNING};
        let mut from: Vec<u16> = p.as_os_str().to_string_lossy().encode_utf16().collect();
        from.push(0); from.push(0);   // a list that ends with two zeros
        let mut op = SHFILEOPSTRUCTW { wFunc: FO_DELETE, pFrom: windows::core::PCWSTR(from.as_ptr()),
            fFlags: (FOF_ALLOWUNDO.0 | FOF_NOCONFIRMATION.0 | FOF_NOERRORUI.0 | FOF_SILENT.0 | if ask { FOF_WANTNUKEWARNING.0 } else { 0 }) as u16, ..Default::default() };
        let r = unsafe { SHFileOperationW(&mut op) };
        if r != 0 || op.fAnyOperationsAborted.as_bool() || p.exists() { return Err(format!("Windows didn't put it in the recycle bin ({r})")); }
        Ok(())
    }
    #[cfg(not(windows))] { let _ = ask; Err(format!("no recycle bin here: {}", p.display())) }
}

/// The script as it goes out as a funscript (1.127.0: `sfile::to_funscript`): plain dots – whole numbers 0–100, in order, never two
/// at once, no inverted, no steamy part, no folder paths –, UTF-8 without BOM; the mark stays (metadata.creator "steamytoy")
fn out_text(draft: &Path) -> std::result::Result<String, String> {
    let mut v = crate::sfile::read(draft).ok_or("Couldn't read the draft – it isn't a script any more.")?;
    // (TODO 181) the mix that plays goes out as one plain line
    if let Some(a) = crate::sfile::played(draft) { v["actions"] = serde_json::Value::Array(a.iter().map(|(t, p)| serde_json::json!({ "at": t, "pos": p })).collect()); }
    let mut f = crate::sfile::to_funscript(&v);
    if f["metadata"]["creator"].as_str().unwrap_or("").is_empty() { f["metadata"]["creator"] = "steamytoy".into(); }
    Ok(f.to_string())
}
/// (1.127.0, TODO 140, the user: "make sure … they dont break when doing so") what goes out, checked before anything is written:
/// (file name, text) – the funscript (plain, read back, the same feel every 10 ms, a stroker no faster than its safety facts),
/// its extra motors as Clip.<motor>.funscript, and/or the steamyscript itself. `form`: "fun" · "steamy" · "both".
fn outputs(d: &Draft, form: &str) -> std::result::Result<Vec<(String, String)>, String> {
    let src = crate::sfile::read(Path::new(&d.path)).ok_or("Couldn't read the draft – it isn't a script any more.")?;
    let mut out = vec![];
    if form != "steamy" {
        let text = out_text(Path::new(&d.path))?;
        let mut f: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        crate::sfile::say_first(&mut f, &d.clip, false);
        crate::sfile::check_plain(&f).map_err(|why| format!("The funscript wasn't written: {why}."))?;
        crate::sfile::same_feel(&crate::sfile::played(Path::new(&d.path)).unwrap_or_else(|| crate::sfile::dots(&src)), &crate::sfile::dots(&f)).map_err(|why| format!("The funscript wasn't written: it would feel different ({why})."))?;
        if d.kind == "stroke" {
            let (a, b) = (crate::sfile::safety(&crate::sfile::dots(&f))["fastest"].as_f64().unwrap_or(0.0), src["steamy"]["safety"]["fastest"].as_f64().unwrap_or(f64::MAX));
            if a > b + 2.0 { return Err("The funscript wasn't written: it would move faster than the script's safety facts allow.".into()); }
        }
        out.push((d.target.clone(), f.to_string()));
        for (tail, m) in crate::sfile::motors_out(&src) {
            crate::sfile::check_plain(&m).map_err(|why| format!("The {tail} motor's funscript wasn't written: {why}."))?;
            out.push((format!("{}.{tail}.funscript", d.clip), m.to_string()));
        }
    }
    if form == "steamy" || form == "both" {
        let mut v = src.clone();
        if !v["steamy"].is_object() { let way = match d.way.as_str() { "classic" => "beat", w => w }; crate::sfile::add_steamy(&mut v, &d.kind, way, None); }
        if v["metadata"]["creator"].as_str().unwrap_or("").is_empty() { v["metadata"]["creator"] = "steamytoy".into(); }
        crate::sfile::no_paths(&mut v);   // (bug hunt F15) the exported copy only; the draft keeps what it has
        crate::sfile::say_first(&mut v, &d.clip, true);
        out.push((d.starget.clone(), v.to_string()));
    }
    Ok(out)
}
/// Would both go out as the same funscript? (what the file says about itself may differ: the clip had another name)
fn same_text(a: &Path, b: &Path) -> bool {
    let t = |p: &Path| { let mut v: serde_json::Value = serde_json::from_str(&out_text(p).ok()?).ok()?;
        if let Some(m) = v["metadata"].as_object_mut() { m.remove("description"); m.remove("title"); } Some(v) };
    t(a).is_some_and(|x| t(b) == Some(x))
}
fn write_new(p: &Path, text: &str) -> std::io::Result<()> {
    crate::looks::forget(&crate::store::data_dir(), &p.to_string_lossy());   // (1.169.0: a new file there: the look inside it counts)
    crate::sfile::write_safe(p, text)   // (1.128.0, TODO 179: read back before it's swapped in)
}

/// (bug hunt B17) the same where an old file is to be replaced: the new one is written whole first, then the old one goes to the recycle
/// bin. Before, it was the other way round, and a full drive left neither
fn put_new(p: &Path, text: &str) -> std::io::Result<()> {
    if !p.exists() { return write_new(p, text); }
    let spare = numbered(p);
    write_new(&spare, text)?;
    swap_in(&spare, p).map_err(std::io::Error::other)
}
/// the finished `new` takes `old`'s place; `old` goes to the recycle bin. Doesn't it go, the new one goes and the old one stays
fn swap_in(new: &Path, old: &Path) -> std::result::Result<(), String> {
    if old.exists() { if let Err(e) = to_recycle_bin(old) { let _ = std::fs::remove_file(new); return Err(e); } }
    std::fs::rename(new, old).map_err(|e| format!("the new file is there as “{}” ({e})", new.file_name().unwrap_or_default().to_string_lossy()))
}
/// (bug hunt B18) a zip that's being written: where, so the next start takes a broken-off one away (it's as big as the video)
const HALF_ZIP: &str = "zip being written.txt";
fn half_zip() -> PathBuf { crate::store::data_dir().join(HALF_ZIP) }
pub(crate) fn sweep_zip() {
    let Ok(t) = std::fs::read_to_string(half_zip()) else { return };
    let p = PathBuf::from(t.trim());
    if p.extension().is_some_and(|e| e == "zip-steamytoy-tmp") && p.is_file() { let _ = std::fs::remove_file(&p); log::info!("[export] a broken-off zip is gone"); }
    if !p.is_file() { let _ = std::fs::remove_file(half_zip()); }
}

#[derive(Serialize)]
pub(crate) struct Exported {
    pub(crate) out: String,
    pub(crate) how: String,
    /// Skip: nothing written, the draft stays
    pub(crate) skipped: bool,
}

/// Export one draft. how: "beside" (just the script next to the clip) · "folder" (the clip and its script in a folder next to
/// it, the clip copied) · "zip" (both in one file). there: what to do when the file is already there – "keep" (the new
/// one gets " (2)") · "replace" (the old one to the recycle bin) · "skip".
/// (1.74.0, "Change…") `to`: another folder than the clip's. Beside the video there means a copy of the script goes there and
/// the draft stays a draft (a script that isn't next to its clip wouldn't be found again by name): it's marked exported, "copy".
pub(crate) fn export_one(db: &Db, path: &str, how: &str, there: &str, to: Option<&Path>, form: &str) -> std::result::Result<Exported, String> {
    let d = drafts(db).into_iter().find(|d| d.path.eq_ignore_ascii_case(path)).ok_or("That draft isn't there any more.")?;
    if d.video.is_empty() { return Err("The clip of this draft isn't there any more – it can only be cancelled.".into()); }
    let video = PathBuf::from(&d.video);
    let home = video.parent().ok_or("no folder")?.to_path_buf();
    let dir = match to { Some(t) if !t.is_dir() => return Err("That folder isn't there any more – pick another one, or go back to next to the clip.".into()), Some(t) => t.to_path_buf(), None => home.clone() };
    let elsewhere = crate::files::rest_of(&dir, &home).map_or(true, |r| !r.as_os_str().is_empty());
    // (1.127.0) the files that go out, all checked first; the first one is the one the clip plays afterwards
    let mut files = outputs(&d, form)?;
    if form == "both" { files.rotate_right(1); }   // (the steamyscript first: it keeps everything)
    let decide = |t: PathBuf| -> std::result::Result<Option<PathBuf>, String> {
        if !t.exists() { return Ok(Some(t)); }
        match there {
            "skip" => Ok(None),
            "replace" => Ok(Some(t)),   // (B17: put_new and swap_in take the old one away once the new one is whole)
            _ => Ok(Some(numbered(&t))),
        }
    };
    // (1.213.0) a steamyscript has a name of its own, nobody else's file is in its way
    let was = exported_all().get(&d.path.to_lowercase()).map(copies_of).unwrap_or_default();
    let steamy = |at: &Path, n: &str| crate::sfile::is_steamy_name(n).then(|| steamy_place(at, Path::new(&d.path), &d.clip, &d.way, &d.kind, &was));
    let decide_in = |at: &Path, n: &str| match steamy(at, n) { Some(t) => Ok(Some(t)), None => decide(at.join(n)) };
    let skipped = || Ok(Exported { out: String::new(), how: how.into(), skipped: true });
    match how {
        "folder" => {
            let f = dir.join(&d.clip);
            let f = if f.exists() && !f.is_dir() { numbered(&f) } else { f };
            std::fs::create_dir_all(&f).map_err(|e| format!("Couldn't make the folder: {e}"))?;
            // (bug hunt F17) every check that can still say no comes before `decide`, which may put the old script into the recycle bin
            let vcopy = f.join(video.file_name().ok_or("no name")?);
            let same = std::fs::metadata(&vcopy).ok().map(|m| m.len()) == std::fs::metadata(&video).ok().map(|m| m.len());
            if !same && vcopy.exists() { return Err("Another file with the clip's name is in that folder – nothing was written.".into()); }
            let Some(t) = decide_in(&f, &files[0].0)? else { return skipped() };
            if !same {
                std::fs::copy(&video, &vcopy).map_err(|e| format!("Couldn't copy the clip: {e}"))?; }
            put_new(&t, &files[0].1).map_err(|e| format!("Couldn't write the script: {e}"))?;
            for (n, text) in &files[1..] { if let Some(o) = decide_in(&f, n)? { put_new(&o, text).map_err(|e| format!("Couldn't write {n}: {e}"))?; } }
            exported_put(&d.path, Some(serde_json::json!({ "how": "folder", "form": form, "out": f.to_string_lossy(), "at": crate::store::now_secs() })));
            Ok(Exported { out: t.to_string_lossy().into_owned(), how: how.into(), skipped: false })
        }
        "zip" => {
            let Some(z) = decide(dir.join(format!("{}.zip", d.clip)))? else { return skipped() };
            let tmp = z.with_extension("zip-steamytoy-tmp");
            let _ = std::fs::write(half_zip(), tmp.to_string_lossy().as_bytes());   // (B18)
            let r = (|| -> std::result::Result<(), String> {
                let f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
                let mut w = zip::ZipWriter::new(f);
                let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored).large_file(true);
                w.start_file(video.file_name().and_then(|s| s.to_str()).unwrap_or("clip"), stored).map_err(|e| e.to_string())?;
                let mut src = std::fs::File::open(&video).map_err(|e| e.to_string())?;
                std::io::copy(&mut src, &mut w).map_err(|e| e.to_string())?;
                for (n, text) in &files {
                    w.start_file(n.as_str(), zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated)).map_err(|e| e.to_string())?;
                    std::io::Write::write_all(&mut w, text.as_bytes()).map_err(|e| e.to_string())?;
                }
                w.finish().map_err(|e| e.to_string())?;
                swap_in(&tmp, &z)
            })();
            let _ = std::fs::remove_file(half_zip());
            if let Err(e) = r { let _ = std::fs::remove_file(&tmp); return Err(format!("Couldn't write the zip: {e}")); }
            exported_put(&d.path, Some(serde_json::json!({ "how": "zip", "form": form, "out": z.to_string_lossy(), "at": crate::store::now_secs() })));
            Ok(Exported { out: z.to_string_lossy().into_owned(), how: how.into(), skipped: false })
        }
        _ if elsewhere => {
            // (1.117.5, the user's pick "replace it") one file per clip: a copy steamytoy made there before goes to the recycle bin;
            // a handmade script of that name is still asked about
            let one = |n: &str| -> std::result::Result<Option<PathBuf>, String> {
                if let Some(t) = steamy(&dir, n) { return Ok(Some(t)); }
                let t = dir.join(n);
                if t.is_file() && ours(&t) { Ok(Some(t)) } else { decide(t) } };
            let Some(t) = one(&files[0].0)? else { return skipped() };
            put_new(&t, &files[0].1).map_err(|e| format!("Couldn't write the script: {e}"))?;
            // (1.151.3: every file that went out is known, also Both's second one, so it goes along when the script is deleted)
            let mut wrote = vec![t.clone()];
            for (n, text) in &files[1..] { if let Some(o) = one(n)? { put_new(&o, text).map_err(|e| format!("Couldn't write {n}: {e}"))?; wrote.push(o); } }
            let mut cs = was.clone();
            // (1.213.0) the same draft's steamyscript from before, under an older name there: it goes, or both would lie side by side
            if wrote.iter().any(|w| crate::sfile::is_steamy(w)) {
                let old: Vec<(String, i64)> = cs.iter().filter(|(p, at)| { let q = Path::new(p); *at != 0 && crate::sfile::is_steamy(q) && q.parent() == Some(dir.as_path()) && !wrote.iter().any(|w| w.to_string_lossy().eq_ignore_ascii_case(p)) }).cloned().collect();
                if !old.is_empty() { cs.retain(|c| !old.contains(c)); bin_copies(old); }
            }
            for o in &wrote { let os = o.to_string_lossy().into_owned(); cs.retain(|(p, _)| !p.eq_ignore_ascii_case(&os)); cs.push((os, mtime(o))); }
            let cs: Vec<_> = cs.iter().map(|(p, at)| serde_json::json!({ "out": p, "m": at })).collect();
            exported_put(&d.path, Some(serde_json::json!({ "how": "copy", "form": form, "out": t.to_string_lossy(), "at": crate::store::now_secs(), "copies": cs })));
            Ok(Exported { out: t.to_string_lossy().into_owned(), how: "copy".into(), skipped: false })
        }
        _ => {
            let Some(t) = decide_in(&dir, &files[0].0)? else { return skipped() };
            put_new(&t, &files[0].1).map_err(|e| format!("Couldn't write the script: {e}"))?;
            for (n, text) in &files[1..] { if let Some(o) = decide_in(&dir, n)? { put_new(&o, text).map_err(|e| format!("Couldn't write {n}: {e}"))?; } }
            // the draft is done: it goes (1.76.4; before, a copy stayed behind) and the video plays the exported one from now on
            if Funscript::load(&t.to_string_lossy()).is_ok() && std::fs::remove_file(&d.path).is_ok() {
                let _ = db.rename_script(&d.path, &t.to_string_lossy());
                if d.way != "fix" { let _ = db.add_auto(&d.key, &d.kind, &t.to_string_lossy()); }
            }
            exported_put(&d.path, None);
            Ok(Exported { out: t.to_string_lossy().into_owned(), how: "beside".into(), skipped: false })
        }
    }
}

#[tauri::command]
pub(crate) async fn draft_export(path: String, how: String, there: String, dir: Option<String>, form: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<Exported> {
    let (db, from) = (st.db.clone(), path.clone());
    // (1.127.0, TODO 140) "fun" (a funscript, as before) · "steamy" · "both"
    let form = form.filter(|f| f == "steamy" || f == "both").unwrap_or_else(|| "fun".into());
    let r = tauri::async_runtime::spawn_blocking(move || export_one(&db, &path, &how, &there, dir.as_deref().filter(|d| !d.is_empty()).map(Path::new), &form)).await.map_err(err)??;
    // (1.82.0) its own name stays with it
    if !r.skipped && r.how != "zip" { let n = crate::called::of(&st.data_dir, &from); if !n.is_empty() { crate::called::set(&st.data_dir, &r.out, &n); if !Path::new(&from).exists() { crate::called::forget(&st.data_dir, &from); } } }
    if !r.skipped { let _ = app.asset_protocol_scope().allow_file(&r.out); log::info!("[export] {} · {}", r.how, crate::report::shy(&r.out)); }
    Ok(r)
}

/// (1.151.3, the user on the chip beside a script's name: "Yes show the format in those chips") what a script went out as
#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub(crate) struct OutAs {
    /// steamytoy made it (else it's a file of yours, the chip only says its kind)
    pub(crate) ours: bool,
    /// "" = not exported yet · "fun" · "steamy" · "both" · "some" (went out before 1.151.3 as a zip: the kind wasn't written down)
    pub(crate) form: String,
    /// changed after it went out: the exported file is the older one
    pub(crate) older: bool,
}
/// The kinds of a list of files: "" · "fun" · "steamy" · "both"
fn kinds_of<'a>(l: impl Iterator<Item = &'a str>) -> &'static str {
    let (mut f, mut s) = (false, false);
    for p in l { if crate::sfile::is_steamy_name(p) { s = true } else { f = true } }
    match (f, s) { (true, true) => "both", (true, _) => "fun", (_, true) => "steamy", _ => "" }
}
/// From the list of what went out. The last export counts, and the copies from before that are still there
fn out_as(v: &serde_json::Value, draft_made: i64) -> OutAs {
    let copies = copies_of(v);
    let last = match v["form"].as_str() { Some(f) if !f.is_empty() => f.to_string(), _ => match (v["how"].as_str(), v["out"].as_str()) {
        (Some("copy"), Some(o)) => kinds_of([o].into_iter()).into(),
        (Some("folder"), Some(o)) => { let l: Vec<String> = std::fs::read_dir(o).map(|r| r.flatten().map(|e| e.path()).filter(|p| crate::sfile::is_script(p) && ours(p)).map(|p| p.to_string_lossy().into_owned()).collect()).unwrap_or_default();
            let k = kinds_of(l.iter().map(|s| s.as_str())); if k.is_empty() { "some".into() } else { k.into() } }
        _ => "some".into() } };
    let there = kinds_of(copies.iter().map(|c| c.0.as_str()).filter(|p| Path::new(p).is_file()));
    let form = if last == "both" || there == "both" || (matches!((last.as_str(), there), ("fun", "steamy") | ("steamy", "fun"))) { "both".into() } else { last };
    OutAs { ours: true, form, older: v["at"].as_i64().unwrap_or(0) < draft_made }
}
#[tauri::command]
pub(crate) async fn script_out(path: String) -> R<OutAs> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.is_file() || !ours(p) { return OutAs::default(); }
        // steamytoy's own folders: a draft, exported or not
        if p.starts_with(crate::store::data_dir()) { return exported_all().get(&path.to_lowercase()).map(|v| out_as(v, mtime(p))).unwrap_or(OutAs { ours: true, ..Default::default() }); }
        // else it lies with your files: it is the export, and maybe its other half beside it
        let (dir, name) = (p.parent().unwrap_or(Path::new("")), p.file_name().and_then(|s| s.to_str()).unwrap_or(""));
        let stem = crate::sfile::plain_base(crate::sfile::strip_ext(name)); let base = stem.strip_suffix(".vib").unwrap_or(stem);
        // (1.213.0: the other half is the one with the same dots, its name says more than the clip's)
        let other: Vec<PathBuf> = if crate::sfile::is_steamy_name(name) { vec![dir.join(format!("{base}.vib.funscript")), dir.join(format!("{base}.funscript"))] }
            else { library::steamies_in(dir).into_iter().map(|x| x.0).filter(|q| q.file_stem().and_then(|s| s.to_str()).is_some_and(|s| crate::sfile::plain_base(s).eq_ignore_ascii_case(base))).collect() };
        let both = other.iter().any(|q| q.is_file() && ours(q) && same_text(p, q));
        OutAs { ours: true, form: if both { "both" } else { kinds_of([name].into_iter()) }.into(), older: false }
    }).await.map_err(err)
}

/// 1.81.0 – one script a clip has: for steamygen's cards, its "what plays" switch and steamylib's + (the user: "It should NOT
/// OVERWRITE the already made script")
#[derive(Serialize, Clone)]
pub(crate) struct ClipScript {
    pub(crate) path: String,
    /// "fun" (handmade) / "fix" / "classic" / "pro" / "joi"
    pub(crate) way: String,
    /// "vibrate" / "stroke"
    pub(crate) kind: String,
    pub(crate) made: i64,
    /// waits in steamytoy's own folder (else it lies with your files)
    pub(crate) draft: bool,
    /// this one plays when the clip is opened
    pub(crate) on: bool,
    /// (1.82.0) the name you gave it, "" = none
    pub(crate) name: String,
    /// (1.97.1) the steamytoy that wrote it, "1.97.0", "" = not known
    pub(crate) by: String,
    /// (1.178.0) its own version, "vibrate+hero:9", "" = not known
    pub(crate) sv: String,
}
/// (1.178.0) a script's own version (versions.rs), "" = not known
fn sv_of(p: &Path) -> String { crate::sfile::head(p).as_deref().and_then(crate::versions::of_file).unwrap_or_default() }
/// What's left of a script's name after its clip's: "" · ".vib" · ".vib2", with or without " (2)"
fn plain_rest(rest: &str) -> bool {
    if crate::sfile::split_name(&format!("x{rest}")).is_some_and(|s| s.clip == "x") { return true; }   // (1.213.0: " - Fix v7 - vibrator")
    let mut r = rest.to_string();
    while let (Some(a), Some(b)) = (r.find(" ("), r.find(')')) { if a + 2 < b && r[a + 2..b].chars().all(|c| c.is_ascii_digit()) { r.replace_range(a..=b, ""); } else { break; } }
    r.is_empty() || r.strip_prefix(".vib").is_some_and(|x| x.chars().all(|c| c.is_ascii_digit()))
}
/// Every script of this clip, the newest first: drafts, what the library knows, and what lies beside the video – in each of its
/// folders (1.90.0). A file that says the same as one that's listed (a draft and its export into a folder) isn't a second one
pub(crate) fn clip_scripts_of(db: &Db, key: &str, video: &Path) -> Vec<ClipScript> {
    let mut out: Vec<ClipScript> = vec![];
    let keys = db.twin_keys(key);
    let mut places = vec![video.to_path_buf()];
    for t in db.twins(key) { let p = PathBuf::from(t.path); if !places.iter().any(|x| x.to_string_lossy().eq_ignore_ascii_case(&p.to_string_lossy())) { places.push(p); } }
    let many = places.len() > 1;
    let mut add = |path: String, way: &str, kind: &str, made: i64, draft: bool| {
        // (1.127.0) a steamyscript and the funscript exported from it beside the clip are one script, not two
        let pair = |x: &ClipScript| crate::sfile::is_steamy_name(&x.path) != crate::sfile::is_steamy_name(&path);
        let same = |x: &ClipScript| x.path.eq_ignore_ascii_case(&path) || ((many || pair(x)) && x.way == way && same_text(Path::new(&x.path), Path::new(&path)));
        if !out.iter().any(same) { out.push(ClipScript { path, way: way.into(), kind: if kind == "stroke" { "stroke" } else { "vibrate" }.into(), made, draft, on: false, name: String::new(), by: String::new(), sv: String::new() }); }
    };
    let vs = video.to_string_lossy().to_string();
    // (1.130.0, TODO 182) a draft of this video under its old name or place: its fingerprint has this video's size
    let vsize = std::fs::metadata(video).map(|m| m.len()).unwrap_or(0);
    let printed: Vec<PathBuf> = if vsize == 0 { vec![] } else {
        library::by_print(&[autoscript::drafts_dir(), autoscript::fallback_dir()]).into_iter().filter(|(_, s)| *s == vsize).map(|(p, _)| p).collect()
    };
    for d in drafts(db).into_iter().filter(|d| keys.contains(&d.key) || d.key == key || (!d.video.is_empty() && d.video.eq_ignore_ascii_case(&vs))
        || printed.iter().any(|p| p.to_string_lossy().eq_ignore_ascii_case(&d.path))) { add(d.path, &d.way, &d.kind, d.made, d.exported.is_none()); }
    for (slot, p) in keys.iter().flat_map(|k| db.autos(k)) {
        let pb = PathBuf::from(&p);
        add(p, autoscript::way_of_slot(&slot), autoscript::kind_of_slot(&slot), mtime(&pb), false);
    }
    for video in &places {
    let (Some(dir), Some(stem)) = (video.parent(), video.file_stem().and_then(|s| s.to_str()).map(|s| s.to_lowercase())) else { continue };
    let size = std::fs::metadata(video).map(|m| m.len()).unwrap_or(0);
    for p in std::fs::read_dir(dir).map(|r| r.flatten().map(|e| e.path()).collect::<Vec<_>>()).unwrap_or_default() {
        let Some(name) = p.file_name().and_then(|s| s.to_str()).map(|s| s.to_lowercase()) else { continue };
        if !crate::sfile::is_script_name(&name) { continue; }
        // (1.213.0: a very long clip name is cut in its scripts' names, "Clip with a very lo… - Beat v41 - vibrator")
        let bare = crate::sfile::strip_ext(&name); let base = crate::sfile::plain_base(bare);
        let cut = crate::sfile::is_steamy(&p) && base.strip_suffix('…').is_some_and(|b| stem.starts_with(b));
        let Some(rest) = (if cut { Some(&bare[base.len()..]) } else { bare.strip_prefix(&stem) }) else { continue };
        if !(rest.is_empty() || rest.starts_with([' ', '.'])) || !p.is_file() { continue; }
        if library::farm_tail(crate::sfile::strip_ext(&name)) { continue; }   // (1.117.11: a test lab's scripts made elsewhere, `farm_tail`)
        let ps = p.to_string_lossy().into_owned();
        if let Some(c) = crate::fix::card(&p) { if plain_rest(rest) { let vib = c["to"].as_str() == Some("vibrate") || rest.contains(".vib"); add(ps, "fix", if vib { "vibrate" } else { "stroke" }, mtime(&p), false); } continue; }
        if autoscript::is_ours(&p) {
            // (its card names the video by its size: "Clip 1 long.funscript" belongs to another clip)
            let mine = autoscript::read_card(&p).and_then(|c| c["video"]["size"].as_u64()).map_or(plain_rest(rest) || rest.starts_with(" steamy"), |s| s == size);
            if let (true, Some((k, w))) = (mine, autoscript::kind_of_file(&p)) { add(ps, w, k, mtime(&p), false); }
            continue;
        }
        if rest.is_empty() || (rest.starts_with(".vib") && plain_rest(rest) && !rest.contains('(')) { let k = if made_for_vib(&ps) { "vibrate" } else { "stroke" }; add(ps, "fun", k, mtime(&p), false); }
    }
    }
    out.sort_by(|a, b| b.made.cmp(&a.made));
    out
}
#[tauri::command]
pub(crate) async fn clip_scripts(key: String, video_path: String, kind: Option<String>, st: State<'_, AppState>) -> R<Vec<ClipScript>> {
    let mut info = library::resolve(&video_path, &st.db).await;
    if info.key.is_empty() { info.key = key.clone(); }
    pick_script(&st, &mut info, kind.as_deref());
    let (db, now) = (st.db.clone(), info.script_path.clone().unwrap_or_default());
    let mut v = tauri::async_runtime::spawn_blocking(move || clip_scripts_of(&db, &key, Path::new(&video_path))).await.map_err(err)?;
    for s in &mut v { s.on = s.path.eq_ignore_ascii_case(&now); s.name = crate::called::of(&st.data_dir, &s.path);
        s.sv = sv_of(Path::new(&s.path));
        s.by = autoscript::read_card(Path::new(&s.path)).and_then(|c| c["by"].as_str().and_then(|b| b.strip_prefix("steamytoy ")).map(String::from)).unwrap_or_default(); }
    Ok(v)
}
/// This one of the clip's scripts plays from now on (no file is touched)
#[tauri::command]
pub(crate) async fn script_use(key: String, video_path: String, path: String, st: State<'_, AppState>) -> R<String> {
    let (db, k2) = (st.db.clone(), key.clone());
    let s = tauri::async_runtime::spawn_blocking(move || clip_scripts_of(&db, &k2, Path::new(&video_path)).into_iter().find(|s| s.path.eq_ignore_ascii_case(&path))).await.map_err(err)?
        .ok_or("That script isn't there any more.")?;
    if s.way == "fix" { fix::let_go(Path::new(&s.path)); }
    if s.way == "fun" || s.way == "fix" { set_choice(&st.db, &key, if st.db.clip_autos(&key).is_empty() { "" } else { "fun" })?; }
    else { st.db.add_auto(&key, &s.kind, &s.path).map_err(err)?; set_choice(&st.db, &key, &s.way)?; }
    Ok(s.way)
}
/// "what plays": one of the clip's scripts plays for now, at the same second – nothing is kept, the draft stays what it is
#[tauri::command]
pub(crate) async fn clip_script_play(key: String, video_path: String, path: String, app: AppHandle, st: State<'_, AppState>) -> R<ScriptInfo> {
    let (db, k2, p2) = (st.db.clone(), key.clone(), path.clone());
    let ok = tauri::async_runtime::spawn_blocking(move || clip_scripts_of(&db, &k2, Path::new(&video_path)).iter().any(|s| s.path.eq_ignore_ascii_case(&p2))).await.map_err(err)?;
    if !ok { return Err("That script isn't there any more.".into()); }
    let fs = Funscript::load(&path).map_err(|e| format!("Couldn't read the script: {e}"))?;
    let fs = match crate::sfile::played(Path::new(&path)) { Some(a) if a.len() >= 2 => Funscript::from_actions(a), _ => fs };   // (TODO 181) its mix
    let _ = app.asset_protocol_scope().allow_file(&path);
    let info = script_info(&path, &fs);
    if !st.engine.put_script(&key, fs, || effective_settings(&st, &key), made_for_vib(&path)) { return Err("Another clip is open.".into()); }
    Ok(info)
}

/// 1.169.0 (TODO 210) – this script's steamyhelper look (null: none). In gen a new look on an exported Beat or Hero makes a draft of it
/// (`draft`): the file you exported stays as it went out until you export again. Returns the draft's path then
#[tauri::command]
pub(crate) async fn script_look_set(key: String, video_path: String, path: String, look: serde_json::Value, draft: bool, quiet: bool, app: AppHandle, st: State<'_, AppState>) -> R<Option<String>> {
    let p = PathBuf::from(&path);
    let l = autoscript::clean_helper(&look);
    if draft && l.is_some() && p.is_file() && autoscript::drafts_on() && !p.starts_with(&st.data_dir) && autoscript::read_params(&p).is_some() {
        let mut v = crate::sfile::read(&p).ok_or("Couldn't read the script.")?;
        if crate::looks::of(&st.data_dir, &path) == l { return Ok(None); }
        let kind = autoscript::kind_of_file(&p).map(|k| k.0).unwrap_or("vibrate");
        if !v["steamy"].is_object() { let way = match autoscript::way_of_path(&path) { "classic" => "beat", w => w }; crate::sfile::add_steamy(&mut v, kind, way, None); }
        crate::looks::put(&mut v, l);
        let dir = autoscript::drafts_dir(); std::fs::create_dir_all(&dir).map_err(err)?;
        let stem = Path::new(&video_path).file_stem().and_then(|s| s.to_str()).unwrap_or("video").to_string();
        let (way, n, toy) = crate::sfile::what_is(&p).unwrap_or(("fun", 0, "vibrate"));
        let out = crate::sfile::new_name(&dir, &stem, way, n, toy, &own_part(&p), &|_| false);
        crate::sfile::say_first(&mut v, &stem, true);
        crate::sfile::write_safe(&out, &v.to_string()).map_err(err)?;
        let o = out.to_string_lossy().into_owned();
        st.db.add_auto(&key, kind, &o).map_err(err)?;
        let _ = app.asset_protocol_scope().allow_file(&out);
        log::info!("[helper] a new look on an exported script: a draft of it · {}", crate::report::shy(&o));
        return Ok(Some(o));
    }
    tauri::async_runtime::spawn_blocking({ let d = st.data_dir.clone(); move || crate::looks::set(&d, &path, Some(&look).filter(|l| l.is_object()), quiet) }).await.map_err(err)??;
    Ok(None)
}
#[derive(Serialize)]
pub(crate) struct Named { pub(crate) name: String, pub(crate) path: String }
/// 1.82.0 – a script's own name ("slow one"), shown in the list of the clip's scripts. (1.213.0, TODO 341) A draft's file is called so too; one
/// in your folders keeps its file name. Returns the name that's kept and where the file is now
#[tauri::command]
pub(crate) async fn clip_script_name(path: String, name: String, app: AppHandle, st: State<'_, AppState>) -> R<Named> {
    let p = PathBuf::from(&path);
    if !p.is_file() { return Err("That script isn't there any more.".into()); }
    let name = crate::called::set(&st.data_dir, &path, &name);
    let Some(new) = named_place(&p, &name) else { return Ok(Named { name, path }) };
    // (doesn't it work, the script keeps its file name: its own name is kept beside it anyway)
    if let Err(e) = keeper::rename(&st.db, &st.data_dir, &p, &new) { log::warn!("[names] a script's file keeps its name: {e}"); return Ok(Named { name, path }); }
    let _ = app.asset_protocol_scope().allow_file(&new);
    { let mut e = st.edit_paths.lock(); if e.remove(&p) { e.insert(new.clone()); } }
    Ok(Named { name, path: new.to_string_lossy().into_owned() })
}
/// The file name a draft gets with this name of its own. None: it isn't a draft with a name of ours, or it's called that already
fn named_place(p: &Path, name: &str) -> Option<PathBuf> {
    let dir = p.parent()?;
    if !crate::sfile::is_steamy(p) || !dir.to_string_lossy().eq_ignore_ascii_case(&autoscript::drafts_dir().to_string_lossy()) { return None; }
    let (way, n, toy) = crate::sfile::what_is(p)?;
    let edited = name.is_empty() && crate::sfile::head(p).is_some_and(|v| v["metadata"]["steamyedit"] == true);
    let new = crate::sfile::new_name(dir, crate::sfile::plain_base(p.file_stem()?.to_str()?), way, n, toy, if edited { "edited" } else { name }, &|q| q == p);
    (new != p).then_some(new)
}
/// 1.82.0 – Delete in the list of the clip's scripts: one steamytoy made, for good (the keeper's door). (1.189.1, TODO 267) A handmade one
/// too, but into the recycle bin. Returns how it went: "gone" / "bin" / "aside"
#[tauri::command]
pub(crate) async fn clip_script_delete(key: String, video_path: String, path: String, app: AppHandle, st: State<'_, AppState>) -> R<String> {
    let (db, k2, v2) = (st.db.clone(), key.clone(), video_path.clone());
    let all = tauri::async_runtime::spawn_blocking(move || clip_scripts_of(&db, &k2, Path::new(&v2))).await.map_err(err)?;
    // (a handmade one with a name of its own, attached by hand, isn't in the list, but the library knows it's this clip's)
    let hand = all.iter().any(|s| s.way == "fun" && s.path.eq_ignore_ascii_case(&path))
        || !all.iter().any(|s| s.path.eq_ignore_ascii_case(&path)) && !is_auto_path(&path) && st.db.twin_keys(&key).iter().any(|k| st.db.script_of(k).is_some_and(|s| s.eq_ignore_ascii_case(&path)));
    if hand {
        let p = PathBuf::from(&path);
        let g = keeper::remove(&st.db, &st.data_dir, &key, &p, keeper::May::Handmade, false).await?;
        st.edit_paths.lock().remove(p.as_path());   // edit's Save doesn't write there any more
        log::info!("[script] a handmade one deleted, {}: {}", if g.how == "bin" { "into the recycle bin" } else { "into steamytoy's own folder (its drive has no recycle bin)" }, crate::report::shy(&path));
        return Ok(g.how);
    }
    let s = all.iter().find(|s| s.path.eq_ignore_ascii_case(&path)).ok_or("That script isn't there any more.")?.clone();
    let pb = PathBuf::from(&s.path);
    if s.way == "fix" && fix::card(&pb).is_none() { return Err("That isn't one steamytoy made.".into()); }
    let rest: Vec<&ClipScript> = all.iter().filter(|x| !x.path.eq_ignore_ascii_case(&s.path)).collect();
    // (what the AI saw goes with the last Pro script of this clip, as with Cancel)
    let (may, notes) = if s.way == "fix" { (keeper::May::Own, false) } else { (keeper::May::Auto, !rest.iter().any(|x| x.way == "pro" || x.way == "joi")) };
    let g = keeper::remove(&st.db, &st.data_dir, &key, &pb, may, notes).await?;
    if s.way != "fix" { if let Some(b) = rest.iter().find(|x| x.way == s.way && x.kind == s.kind) { let _ = st.db.add_auto(&key, &s.kind, &b.path); } }
    if s.draft || !g.how.is_empty() { exported_put(&s.path, None); }
    if g.left > 0 { let _ = app.emit("keeper-left", g.left); }
    log::info!("[script] deleted from the clip's list, for good: {}", s.way);
    Ok(g.how)
}

/// Cancel the draft: it's gone for good, with what the AI saw in its video (1.76.4; before, it was only put aside and the notes stayed)
#[tauri::command]
pub(crate) async fn draft_cancel(paths: Vec<String>, app: AppHandle, st: State<'_, AppState>) -> R<usize> {
    let db = st.db.clone();
    let all = tauri::async_runtime::spawn_blocking(move || drafts(&db)).await.map_err(err)?;
    let (mut n, mut left, mut why) = (0, 0, String::new());
    for p in paths {
        let pb = PathBuf::from(&p);
        let Some(d) = all.iter().find(|d| d.path.eq_ignore_ascii_case(&p)) else { why = "That isn't a draft any more.".into(); continue };
        // (1.77.0: Fix made no AI notes – the ones of a Pro script of the same video stay with it)
        // (1.81.0: and those of another Pro script of the same video, which stays)
        let rest: Vec<ClipScript> = clip_scripts_of(&st.db, &d.key, Path::new(&d.video)).into_iter().filter(|s| !s.path.eq_ignore_ascii_case(&p)).collect();
        let (may, forget) = if d.way == "fix" { (keeper::May::Own, st.db.clip_autos(&d.key).is_empty()) } else { (keeper::May::Auto, !rest.iter().any(|s| s.way == "pro" || s.way == "joi")) };
        match keeper::remove(&st.db, &st.data_dir, &d.key, &pb, may, forget).await {
            Ok(g) => {
                // (1.81.0) the one from before is the clip's script of this kind again
                if d.way != "fix" { if let Some(b) = rest.iter().find(|s| s.way == d.way && s.kind == d.kind) { let _ = st.db.add_auto(&d.key, &d.kind, &b.path); } }
                exported_put(&p, None); n += 1; left += g.left; let notes = g.notes;
                log::info!("[draft] cancelled, deleted for good, {notes} of the AI's files for this video too: {}", crate::report::shy(&p));
            }
            Err(e) => { log::warn!("[draft] couldn't be cancelled: {}: {}", crate::report::shy(&p), crate::report::clean(&e, &[])); why = e; }
        }
    }
    if left > 0 { let _ = app.emit("keeper-left", left); }
    if n == 0 && !why.is_empty() { return Err(why); }
    Ok(n)
}

/// 1.184.0 – right before a draft is thrown away: what goes with it stays in memory for a few seconds, for Undo. Returns its number
#[tauri::command]
pub(crate) async fn draft_keep(key: String, paths: Vec<String>, st: State<'_, AppState>) -> R<u64> {
    let (db, data) = (st.db.clone(), st.data_dir.clone());
    let id = tauri::async_runtime::spawn_blocking(move || keeper::keep(&db, &data, &key, &paths.iter().map(PathBuf::from).collect::<Vec<_>>())).await.map_err(err)??;
    tauri::async_runtime::spawn(async move { tokio::time::sleep(std::time::Duration::from_secs(keeper::KEEP_S)).await; keeper::keep_end(id); });
    Ok(id)
}
/// … and Undo
#[tauri::command]
pub(crate) async fn draft_back(id: u64, st: State<'_, AppState>) -> R<()> {
    let db = st.db.clone();
    tauri::async_runtime::spawn_blocking(move || keeper::back(&db, id)).await.map_err(err)??;
    log::info!("[draft] thrown away and brought back (Undo)"); Ok(())
}

/// Open the folder an exported script / folder / zip is in, with it chosen
#[tauri::command]
pub(crate) async fn export_reveal(path: String) -> R<()> {
    let p = PathBuf::from(&path);
    if !p.exists() { return Err("It isn't there any more.".into()); }
    super::lib::reveal(&p)   // (bug hunt F25)
}

/// (bug hunt F18) Which of the videos with the draft's file name is its video? One: that one, as before. Several (two different
/// clips called the same in two folders): the one whose size is the one written into the draft; before, simply the first, so
/// a draft could be shown, played and exported beside the wrong clip. A draft that carries no size keeps the old answer.
pub(crate) fn by_name<'a>(same: &[&'a str], draft: &serde_json::Value, size_of: impl Fn(&str) -> u64) -> Option<&'a str> {
    if same.len() < 2 || draft["steamy"]["print"]["size"].as_u64().is_none() { return same.first().copied(); }
    same.iter().find(|f| crate::sfile::print_fits(draft, size_of(f), 0.0, None)).copied()
}

#[cfg(test)]
mod tests {
    use super::*;
    /// bug hunt F18: two clips with the same file name – the draft goes to the one whose size it carries
    /// bug hunt B17 + B18: the old file only goes once the new one is whole; a broken-off zip is taken away at the next start
    #[cfg(windows)]
    #[test]
    fn replacing_never_leaves_neither() {
        let d = std::env::temp_dir().join(format!("steamytoy-b17-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let t = d.join("Clip.funscript"); let (old, new) = (r#"{"actions":[]}"#, r#"{"actions":[{"at":0,"pos":0}]}"#);
        super::put_new(&t, old).unwrap(); super::put_new(&t, new).unwrap();
        assert_eq!(std::fs::read_to_string(&t).unwrap(), new); assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1);
        // a script that doesn't read back right is never swapped in
        assert!(super::put_new(&t, "{broken").is_err());
        assert_eq!(std::fs::read_to_string(&t).unwrap(), new); assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1);
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn a_draft_finds_its_own_clip_among_namesakes() {
        let d = serde_json::json!({ "steamy": { "print": { "size": 2000, "len": 60.0 } } });
        let size = |f: &str| if f.starts_with("b") { 2000 } else { 1000 };
        assert_eq!(by_name(&["a/Clip.mp4", "b/Clip.mp4"], &d, size), Some("b/Clip.mp4"));
        assert_eq!(by_name(&["a/Clip.mp4", "c/Clip.mp4"], &d, size), None, "neither is it: better none than the wrong one");
        assert_eq!(by_name(&["a/Clip.mp4"], &d, size), Some("a/Clip.mp4"), "one name match: as before");
        assert_eq!(by_name(&["a/Clip.mp4", "b/Clip.mp4"], &serde_json::json!({}), size), Some("a/Clip.mp4"), "no size inside: as before");
        assert_eq!(by_name(&[], &d, size), None);
    }
    #[test]
    fn a_clips_names() {
        for r in ["", ".vib", ".vib2", " (2)", " (2).vib", ".vib (3)"] { assert!(plain_rest(r), "{r}"); }
        for r in [" long", ".roll", " (two)", ".vibe", "0"] { assert!(!plain_rest(r), "{r}"); }
    }
    #[test]
    fn the_chip_says_what_went_out() {
        let d = std::env::temp_dir().join(format!("steamytoy-outas-{}", std::process::id())); std::fs::create_dir_all(&d).unwrap();
        let (f, s) = (d.join("Clip.vib.funscript"), d.join("Clip.steamyscript")); let (fs, ss) = (f.to_string_lossy().into_owned(), s.to_string_lossy().into_owned());
        let rec = |out: &str, l: &[&str], form: Option<&str>| { let mut v = serde_json::json!({ "how": "copy", "out": out, "at": 100, "copies": l.iter().map(|p| serde_json::json!({ "out": p, "m": 1 })).collect::<Vec<_>>() }); if let Some(x) = form { v["form"] = x.into(); } v };
        // lists from before 1.151.3 have no form: the file's name says it
        assert_eq!(out_as(&rec(&fs, &[&fs], None), 90).form, "fun"); assert_eq!(out_as(&rec(&ss, &[&ss], None), 90).form, "steamy");
        assert_eq!(out_as(&rec(&ss, &[&ss, &fs], Some("both")), 90).form, "both");
        // one after the other: both, as long as the first one is still there
        assert_eq!(out_as(&rec(&ss, &[&fs, &ss], Some("steamy")), 90).form, "steamy");
        std::fs::write(&f, "{}").unwrap(); assert_eq!(out_as(&rec(&ss, &[&fs, &ss], Some("steamy")), 90).form, "both");
        assert!(!out_as(&rec(&fs, &[&fs], None), 100).older); assert!(out_as(&rec(&fs, &[&fs], None), 101).older);
        assert_eq!(out_as(&serde_json::json!({ "how": "zip", "out": "x.zip", "at": 1 }), 1).form, "some");
        assert_eq!(out_as(&serde_json::json!({ "how": "zip", "form": "fun", "out": "x.zip", "at": 1 }), 1).form, "fun");
        let _ = std::fs::remove_dir_all(&d);
    }
    /// both toys' scripts into one folder: neither pushes the other one out, and each replaces only its own older copy
    #[test]
    fn both_toys_keep_their_copies() {
        let d = std::env::temp_dir().join(format!("steamytoy-both-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let sub = d.join("drafts"); std::fs::create_dir_all(&sub).unwrap();
        let put = |p: &Path, toy: &str, v: u32, made: &str| std::fs::write(p, serde_json::json!({ "actions": [], "metadata": { "steamytoy_auto": { "toy": toy },
            "steamytoy_id": { "toy": toy, "version": v, "made": made, "video": { "name": "Clip.mp4", "size": 7 } } }, "steamy": { "toy": if toy == "vibrate" { "vibe" } else { "stroke" } } }).to_string()).unwrap();
        let (vib, str_, old) = (sub.join("a.steamyscript"), sub.join("b.steamyscript"), sub.join("c.steamyscript"));
        put(&vib, "vibrate", 41, "2026-12-30 08:04 UTC"); put(&str_, "stroke", 41, "2026-12-30 08:05 UTC"); put(&old, "vibrate", 38, "2026-12-26 08:04 UTC");
        let at = |p: &Path, toy: &str| steamy_place(&d, p, "Clip", "classic", toy, &[]).file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(at(&vib, "vibrate"), "Clip - Beat v41 - vibrator.steamyscript");
        assert_eq!(at(&str_, "stroke"), "Clip - Beat v41 - stroker.steamyscript");
        assert_eq!(at(&old, "vibrate"), "Clip - Beat v38 - vibrator.steamyscript", "another version has its own name");
        let there = d.join(at(&vib, "vibrate"));
        std::fs::copy(&vib, &there).unwrap();
        assert_eq!(at(&vib, "vibrate"), "Clip - Beat v41 - vibrator.steamyscript", "its own older copy is replaced");
        put(&there, "vibrate", 41, "2026-12-29 08:04 UTC");
        assert_eq!(at(&vib, "vibrate"), "Clip - Beat v41 - vibrator - take 2.steamyscript", "another script of the same version stays");
        std::fs::write(&there, r#"{"actions":[]}"#).unwrap();
        assert_eq!(at(&vib, "vibrate"), "Clip - Beat v41 - vibrator - take 2.steamyscript", "somebody else's file stays");
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn export_names_and_odd_characters() {
        assert_eq!(target_name("Clip", "vibrate"), "Clip.vib.funscript");
        assert_eq!(target_name("Clip", "stroke"), "Clip.funscript");
        assert_eq!(odd_chars("Café #2 é"), "é#");
        assert_eq!(odd_chars("plain clip 01"), "");
        let d = std::env::temp_dir().join(format!("steamytoy-export-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let a = d.join("Clip.vib.funscript"); std::fs::write(&a, "{}").unwrap();
        assert!(numbered(&a).ends_with("Clip (2).vib.funscript"));
        std::fs::write(d.join("Clip (2).mp4"), "x").unwrap();
        assert!(numbered(&a).ends_with("Clip (3).vib.funscript"), "another clip's name is left alone");
        let z = d.join("Clip.zip"); std::fs::write(&z, "x").unwrap();
        assert!(numbered(&z).ends_with("Clip (2).zip"));
        let f = d.join("draft.funscript");
        std::fs::write(&f, r#"{"actions":[{"at":200.6,"pos":40},{"at":100,"pos":120.2}],"metadata":{"steamytoy_auto":{"toy":"vibrate"}}}"#).unwrap();
        let t: serde_json::Value = serde_json::from_str(&out_text(&f).unwrap()).unwrap();
        assert_eq!(t["actions"][0]["at"], 100); assert_eq!(t["actions"][0]["pos"], 100); assert_eq!(t["actions"][1]["at"], 201);
        assert_eq!(t["metadata"]["creator"], "steamytoy");
        assert!(!t["metadata"]["steamytoy_auto"].is_null(), "the mark stays");
        let _ = std::fs::remove_dir_all(&d);
    }
}
