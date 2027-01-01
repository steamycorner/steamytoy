// 1.67.0: the commands of steamyfix (inside steamygen) (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ steamyfix (1.25.0)

#[derive(Serialize)]
pub(crate) struct FixOpened {
    /// the funscript it starts from: never one steamyfix made
    pub(crate) path: String,
    pub(crate) points: Vec<(f64, f64)>,
    /// made for vibrators (Clip.vib.funscript)
    pub(crate) vib: bool,
    /// what steamyfix wrote into the one that plays now ({from, to, set, shift …}), or null
    pub(crate) card: serde_json::Value,
    /// (1.76.0) where that fixed one is, also while another script of this video plays
    pub(crate) fixed: Option<String>,
    /// the other funscripts of this video it could start from
    pub(crate) others: Vec<String>,
}
/// The funscripts of a video that aren't steamytoy's (the one it starts from first), and the card of the fixed one that plays
pub(crate) fn fix_sources(st: &AppState, video_path: &str, playing: Option<String>, from: Option<String>) -> (Vec<String>, Option<serde_json::Value>) {
    let vp = std::path::Path::new(video_path);
    let card = playing.as_deref().and_then(|p| fix::card(std::path::Path::new(p)));
    let mut all: Vec<String> = vec![];
    let mut add = |p: String| { let q = std::path::Path::new(&p); if q.is_file() && !is_auto_path(&p) && fix::card(q).is_none() && !all.iter().any(|x| x.eq_ignore_ascii_case(&p)) { all.push(p); } };
    for p in [from, card.as_ref().and_then(|c| c["from"].as_str().map(String::from)), playing].into_iter().flatten() { add(p); }
    let clip = st.db.clip_at(video_path);
    if let Some(r) = &clip { add(r.script_path.clone()); }
    for v in std::iter::once(vp.to_path_buf()).chain(clip.iter().flat_map(|r| r.also.iter().map(|p| PathBuf::from(&p.video_path)))) {
        for x in ["funscript", "vib.funscript", crate::sfile::EXT] { add(v.with_extension(x).to_string_lossy().into_owned()); }
    }
    (all, card)
}
/// 1.66.17 (the user: "Fixscript should only go one way for now. from stroke to vib"): is the funscript Fix would start from made
/// for vibrators? null = no funscript. Fix only takes stroker funscripts (1.168.0 to 1.200.1 it took both).
#[tauri::command]
pub(crate) async fn fix_from_vib(video_path: String, playing: Option<String>, st: State<'_, AppState>) -> R<Option<bool>> {
    let (all, _) = fix_sources(&st, &video_path, playing, None);
    if all.is_empty() { return Ok(None); }
    Ok(Some(all.iter().all(|p| made_for_vib(p))))   // (1.66.18: a stroker one among them is enough)
}
#[derive(Serialize)]
pub(crate) struct FunVariant { pub(crate) path: String, pub(crate) label: String, pub(crate) vib: bool }
/// 1.66.18 (with the user's screenshot of CLIP 195): every handmade script of a video, each its own row in steamygen –
/// Clip.funscript, Clip.vib.funscript, Clip.vib2.funscript … (not steamytoy's own, not steamyfix's, not the other axes)
#[tauri::command]
pub(crate) async fn fun_variants(video_path: String, st: State<'_, AppState>) -> R<Vec<FunVariant>> {
    let mut out = fun_beside(&video_path)?;
    // (1.90.0) and what lies beside the same video in another folder, the same file only once
    for p in st.db.clip_at(&video_path).iter().flat_map(|r| std::iter::once(&r.video_path).chain(r.also.iter().map(|a| &a.video_path))).filter(|p| !p.eq_ignore_ascii_case(&video_path)) {
        for v in fun_beside(p).unwrap_or_default() {
            let what = std::fs::read(&v.path).ok();
            if !out.iter().any(|x| std::fs::read(&x.path).ok() == what) { out.push(v); }
        }
    }
    Ok(out)
}
fn fun_beside(video_path: &str) -> R<Vec<FunVariant>> {
    let vp = std::path::Path::new(video_path);
    let (Some(dir), Some(stem)) = (vp.parent(), vp.file_stem().and_then(|s| s.to_str())) else { return Ok(vec![]) };
    let want = stem.to_lowercase(); let mut out = vec![];
    for e in std::fs::read_dir(dir).map_err(err)?.flatten() {
        let p = e.path(); let Some(name) = p.file_name().and_then(|s| s.to_str()) else { continue };
        let low = name.to_lowercase(); if !crate::sfile::is_script_name(&low) { continue; } let fs_stem = crate::sfile::strip_ext(&low);
        let label = if fs_stem == want { String::new() } else if let Some(t) = fs_stem.strip_prefix(&format!("{want}.")) { match vib_tail(&format!("x.{t}")) { Some(t) => t, None => continue } } else { continue };
        if !p.is_file() || autoscript::is_ours(&p) || fix::card(&p).is_some() { continue; }
        let path = p.to_string_lossy().into_owned();
        out.push(FunVariant { vib: made_for_vib(&path), path, label });
    }
    out.sort_by(|a, b| (a.label.len(), &a.label).cmp(&(b.label.len(), &b.label)));
    Ok(out)
}
#[tauri::command]
pub(crate) async fn fix_open(key: String, video_path: String, playing: Option<String>, from: Option<String>, to: Option<String>, st: State<'_, AppState>) -> R<Option<FixOpened>> {
    let picked = from.is_some();
    // (1.76.0: while the original plays, the version saved before is still known – Save would have gone over it without asking)
    let plays = playing.clone().filter(|p| fix::card(std::path::Path::new(p)).is_some());
    let fixed = plays.or_else(|| fix::main_path(&key, std::path::Path::new(&video_path), to.as_deref().unwrap_or("vibrate")).filter(|p| fix::card(p).is_some()).map(|p| p.to_string_lossy().into_owned()));
    let (mut all, _) = fix_sources(&st, &video_path, playing, from);
    let card = fixed.as_deref().and_then(|p| fix::card(std::path::Path::new(p)));
    // (1.66.18 Fix goes stroker → vibrator: with Clip.funscript and Clip.vib.funscript, it starts from the stroker one)
    if !picked { all.sort_by_key(|p| made_for_vib(p)); }
    if all.is_empty() { return Ok(None); }
    let path = all.remove(0);
    let f = Funscript::load(&path).map_err(|e| format!("Couldn't read the funscript: {e}"))?;
    log::info!("[fix] opened ({} points, {} for this video)", f.actions.len(), key.split(':').next().unwrap_or(""));
    Ok(Some(FixOpened { vib: made_for_vib(&path), path, points: f.actions, card: card.unwrap_or_default(), fixed, others: all }))
}
#[tauri::command]
pub(crate) async fn fix_run(points: Vec<(f64, f64)>, set: std::collections::HashMap<String, bool>, end_ms: f64, thrust: Option<f64>, feel: Option<fix::Feel>) -> R<fix::Fixed> {
    if points.len() > 400_000 { return Err("That script is too long.".into()); }
    tauri::async_runtime::spawn_blocking(move || fix::run(&points, &fix::Want { set: &set, end_ms, thrust: thrust.unwrap_or(0.5), feel: &feel.unwrap_or_default() })).await.map_err(err)
}
/// The toy plays it and the window shows it, nothing is saved. `vib` = it's one for vibrators (a stroker doesn't play that).
#[tauri::command]
pub(crate) async fn fix_preview(points: Vec<(f64, f64)>, vib: bool, key: Option<String>, st: State<'_, AppState>) -> R<()> {
    let a = edit_clean(points)?;
    if a.len() >= 2 && st.engine.player_loaded() { st.engine.player_set_script_for(key.as_deref(), Funscript::from_actions(a), Some(vib)); }   // (F12)
    Ok(())
}
#[tauri::command]
pub(crate) async fn fix_save(key: String, video_path: String, to: String, card: serde_json::Value, points: Vec<(f64, f64)>, copy: Option<bool>, app: AppHandle) -> R<(String, bool)> {
    let a = edit_clean(points)?;
    if a.len() < 2 || (to == "vibrate" && a.iter().all(|x| x.1 < 1.0)) { return Err("There's nothing left in this script to play.".into()); }
    if to != "vibrate" && to != "stroke" { return Err("unknown kind".into()); }
    let vp = std::path::Path::new(&video_path);
    if !vp.is_file() { return Err("The video isn't there any more.".into()); }
    // (1.65.0) "Save as a copy": the one there now stays, as a copy; the new one plays
    if copy == Some(true) {
        if let Some(c) = fix::keep_as_copy(&key, vp, &to).map_err(|e| format!("Couldn't keep the copy: {e}"))? {
            let _ = app.asset_protocol_scope().allow_file(&c);
            log::info!("[fix] the one before kept as a copy · {}", c.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default());
        }
    }
    // (nothing is put into another program's library, and never over the funscript it's made from)
    let own = vp.with_extension("vib.funscript");
    // (1.68.0) a draft in steamytoy's own folder until it's exported (the farm: next to the video as before)
    let beside = !crate::autoscript::drafts_on() && !library::in_foreign_library(vp) && card["from"].as_str() != own.to_str();
    let mut card = card; card["video"] = serde_json::json!(video_path);
    let (p, beside) = fix::save(&key, vp, &to, beside, card, &a).map_err(|e| format!("Couldn't save it: {e}"))?;
    let _ = app.asset_protocol_scope().allow_file(&p);
    Ok((p.to_string_lossy().into_owned(), beside))
}
/// "Play the original again": the one steamyfix made is deleted (only one it made itself)
#[tauri::command]
pub(crate) async fn fix_drop(path: String, st: State<'_, AppState>) -> R<()> {
    let p = std::path::PathBuf::from(&path);
    if fix::card(&p).is_none() { return Err("That isn't one Fix made.".into()); }
    keeper::remove(&st.db, &st.data_dir, "", &p, keeper::May::Own, false).await.map(|_| ())
}

/// 1.8.0 – the problem report as text (the window shows it, nothing is sent)
#[tauri::command]
pub(crate) async fn problem_report(app: AppHandle, st: State<'_, AppState>) -> R<String> {
    let names: Vec<String> = ["USERNAME", "COMPUTERNAME"].iter().filter_map(|k| std::env::var(k).ok())
        .chain(std::env::var("USERPROFILE").ok().and_then(|p| std::path::Path::new(&p).file_name().map(|n| n.to_string_lossy().into_owned()))).collect();
    let pro = if models::ready() { "steamygen Pro: set up" } else { "steamygen Pro: not set up" };
    Ok(report::make(&st.toys.status(), &privacy::log_dir(&app), &names, pro))
}

/// Save as a new file, wherever you pick (starts in the video's folder with the video's name).
#[tauri::command]
pub(crate) async fn edit_save_as(video_path: String, name: Option<String>, actions: Vec<(f64, f64)>, from: Option<String>, kind: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<Option<String>> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let vp = std::path::Path::new(&video_path);
    // (1.76.3) made from somebody's funscript: their credit comes along
    let credit = from.map(|f| fix::credit_of(std::path::Path::new(&f))).filter(|m| !m.is_empty()).map(|m| serde_json::json!({ "version": "1.0", "range": 100, "metadata": m }));
    // the video's name as steamylib shows it (a download can have a cryptic file name on disk)
    let stem = name.map(|n| edit_file_name(&n)).filter(|n| !n.is_empty())
        .unwrap_or_else(|| vp.file_stem().and_then(|s| s.to_str()).unwrap_or("script").to_string());
    // (1.168.0) a vibrator's gets the name players know it by, and the file says inside which toy it's for
    let vib = kind.as_deref() == Some("vibrate");
    let name = if vib { format!("{stem}.vib.funscript") } else { format!("{stem}.funscript") };
    let mut credit = credit.unwrap_or_else(|| serde_json::json!({ "version": "1.0", "range": 100, "metadata": {} }));
    if kind.is_some() && credit["metadata"]["notes"].as_str().is_none_or(str::is_empty) { credit["metadata"]["notes"] = serde_json::json!(if vib { "For vibrators" } else { "For strokers" }); }
    let credit = Some(credit);
    let mut dlg = app.dialog().file().add_filter("funscript", &["funscript"]).add_filter("steamyscript", &["steamyscript"]).set_file_name(&name);
    // your folder for new scripts (Settings → Library, or the steamyedit start), else next to the video
    let mine = st.settings.data.read().library.edit_save_dir.clone();
    let mine = std::path::PathBuf::from(mine);
    if !mine.as_os_str().is_empty() && mine.is_dir() { dlg = dlg.set_directory(&mine); }
    else if let Some(dir) = vp.parent().filter(|d| d.exists()) { dlg = dlg.set_directory(dir); }
    let Some(path) = dlg.blocking_save_file() else { return Ok(None) };
    let path = path.into_path().map_err(err)?;
    // a file that's already there gets its copy first, like Save
    if path.exists() {
        let dir = store::data_dir().join("edit-backups");
        std::fs::create_dir_all(&dir).map_err(err)?;
        let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("script.funscript");
        std::fs::copy(&path, dir.join(format!("{} – {}", chrono_stamp(), fname))).map_err(err)?;
    }
    write_edited(&path, &a, credit).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    st.edit_paths.lock().insert(path.clone());
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// A name that works as a Windows file name: no \ / : * ? " < > |, no control characters, no dots or spaces at the end.
pub(crate) fn edit_file_name(n: &str) -> String {
    let s: String = n.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    s.trim_end_matches(['.', ' ']).chars().take(150).collect()
}

/// (1.66.12, the user: "it tries to save the edit beatscript as a normal funscript") an edited steamyscript is saved as a kept
/// copy next to it – "<name> steamybeatscript vibe – edited" (– edited 2 …), its card kept – and plays from now on; the
/// steamyscript it came from stays as a copy row under it (1.64.0). Never over the funscript, never over the steamyscript.
#[tauri::command]
pub(crate) async fn edit_save_steamy(key: String, path: String, actions: Vec<(f64, f64)>, st: State<'_, AppState>) -> R<String> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let (slot, _) = st.db.clip_autos(&key).into_iter().find(|(_, m)| m.eq_ignore_ascii_case(&path) || library::copies_of(m).iter().any(|(p, _)| p.eq_ignore_ascii_case(&path)))
        .ok_or("That isn't one of this video's steamyscripts.")?;
    let src = PathBuf::from(&path);
    let dir = src.parent().ok_or("No folder")?;
    let stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("script");
    // the plain name, without a copy's " – label"
    let base = if autoscript::parse_name(stem).1.is_some() { stem } else { stem.rfind(" – ").map(|i| &stem[..i]).unwrap_or(stem) };
    // already an edited copy: saved again into it
    let mut n = 1;
    let card = crate::sfile::read(std::path::Path::new(&src));
    // (1.127.0, TODO 140) a steamyscript: the edit is a new one beside it, "CLIP - Beat v41 - vibrator - edited", with the made one inside; an edited one is saved again into itself
    let out = if crate::sfile::is_steamy(&src) {
        if card.as_ref().is_some_and(|c| c["steamy"]["edited"] == true) { src.clone() } else {
            let (way, v, toy) = crate::sfile::what_is(&src).unwrap_or(("fun", 0, "vibrate"));
            crate::sfile::new_name(dir, crate::sfile::plain_base(stem), way, v, toy, "edited", &|_| false)
        }
    } else if stem.len() > base.len() && stem[base.len()..].trim_start_matches(" – ").starts_with("edited") { src.clone() } else { loop {
        let label = if n == 1 { "edited".to_string() } else { format!("edited {n}") };
        let p = dir.join(format!("{base} – {label}.funscript"));
        if !p.exists() { break p; }
        n += 1;
    } };
    let look = crate::looks::of(&st.data_dir, &path);
    write_edited(&out, &a, card).map_err(err)?;
    crate::looks::set(&st.data_dir, &out.to_string_lossy(), look.as_ref(), false)?;   // (1.169.0: the edit has the look of the one it was made from)
    st.db.add_auto(&key, autoscript::kind_of_slot(&slot), &out.to_string_lossy()).map_err(err)?;
    st.edit_paths.lock().insert(out.clone());   // Save / Ctrl+S write here from now on
    log::info!("[edit] edited steamyscript kept as a copy: {}", out.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default());
    Ok(out.to_string_lossy().into_owned())
}

/// Save again to the file picked with "Save as…" (only those – any other path is refused).
#[tauri::command]
pub(crate) async fn edit_save_to(path: String, actions: Vec<(f64, f64)>, st: State<'_, AppState>) -> R<()> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let p = PathBuf::from(&path);
    if !st.edit_paths.lock().contains(&p) { return Err("Pick the place with “Save as…” first.".into()); }
    let base = crate::sfile::read(std::path::Path::new(&p));
    write_edited(&p, &a, base).map_err(err)?;
    Ok(())
}

/// "2026-11-29 21-05-33" (local time is not needed – seconds since 1970 in a sortable form are enough)
pub(crate) fn chrono_stamp() -> String {
    let s = store::now_secs();
    let days = s.div_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    let r = s.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02} {:02}-{:02}-{:02} UTC", r / 3600, r % 3600 / 60, r % 60)
}
#[cfg(test)]
mod kind_tests {
    fn script(meta: &str, pts: impl Iterator<Item = (i64, i64)>) -> String {
        let a: Vec<String> = pts.map(|(t, p)| format!("{{\"at\":{t},\"pos\":{p}}}")).collect();
        format!("{{\"version\":\"1.0\",\"metadata\":{meta},\"actions\":[{}]}}", a.join(","))
    }
    #[test]
    fn a_handmade_funscript_for_vibrators_is_known_by_its_shape_or_its_words() {
        let empty = r#"{"creator":"","tags":[],"type":"basic"}"#;
        // CLIP 193's kind: every hit up to 50 and back to 0
        assert!(super::handmade_vib(&script(empty, (0..400).map(|i| (i * 230, if i % 2 == 1 { 50 } else { 0 }))), None));
        // a stroker's: full strokes, or half strokes that don't touch 0
        assert!(!super::handmade_vib(&script(empty, (0..400).map(|i| (i * 230, if i % 2 == 1 { 100 } else { 0 }))), None));
        assert!(!super::handmade_vib(&script(empty, (0..400).map(|i| (i * 230, if i % 2 == 1 { 70 } else { 20 }))), None));
        // the maker says so (CLIP 194: "Made for Lovense Gush"), and a stroker's words win
        let full = || (0..400).map(|i| (i * 230, if i % 2 == 1 { 100 } else { 0 }));
        assert!(super::handmade_vib(&script(r#"{"notes":"Made for Lovense Gush"}"#, full()), None));
        assert!(!super::handmade_vib(&script(r#"{"notes":"for The Handy and Lovense"}"#, full()), None));
        assert!(!super::handmade_vib("not a script", None));
        // 1.66.18: the lab's folder where the maker says nothing, the maker's words before it; the name's tail first of all
        assert!(!super::handmade_vib(&script(empty, (0..400).map(|i| (i * 230, if i % 2 == 1 { 50 } else { 0 }))), Some(false)));
        assert!(super::handmade_vib(&script(r#"{"notes":"Made for Lovense Gush"}"#, full()), Some(false)));
        assert!(super::handmade_vib(&script(empty, full()), Some(true)));
        assert_eq!(super::vib_tail("Clip.vib2").as_deref(), Some("vib2"));
        assert_eq!(super::vib_tail("Clip.vib").as_deref(), Some("vib"));
        assert_eq!(super::vib_tail("Clip.vibe"), None);
        assert_eq!(super::vib_tail("Clip"), None);
    }
    /// dev check: STEAMY_KIND_DIR=<the lab's handmade folder> cargo test --lib kind_real -- --ignored --nocapture – every
    /// funscript under it; a path with "VIBRATOR" in it is the truth for vibrators
    #[test]
    #[ignore]
    fn kind_real() {
        let Ok(d) = std::env::var("STEAMY_KIND_DIR") else { return };
        fn walk(d: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
            for e in std::fs::read_dir(d).into_iter().flatten().flatten() { let p = e.path(); if p.is_dir() { walk(&p, out) } else if p.to_string_lossy().ends_with(".funscript") { out.push(p) } }
        }
        let mut all = vec![]; walk(std::path::Path::new(&d), &mut all);
        let (mut right, mut wrong) = (0, vec![]);
        for p in all.iter().filter(|p| !p.to_string_lossy().to_lowercase().ends_with(".vib.funscript")) {
            let truth = p.to_string_lossy().to_uppercase().contains("VIBRATOR");
            let said = super::made_for_vib(&p.to_string_lossy());
            if said == truth { right += 1 } else { wrong.push(format!("{} (folder: {}, steamytoy: {})", p.file_name().unwrap().to_string_lossy(), if truth { "vibrator" } else { "stroker" }, if said { "vibrator" } else { "stroker" })) }
        }
        println!("KIND {right} right, {} different: {wrong:#?}", wrong.len());
    }
}

#[cfg(test)]
mod check_tests {
    #[test]
    fn the_script_check_finds_long_short_missing_and_copies() {
        let dir = std::env::temp_dir().join(format!("steamytoy-check-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let fs = |name: &str, end: i64| {
            let acts: Vec<String> = (0..=40).map(|k| format!("{{\"at\":{},\"pos\":{}}}", end * k / 40, if k % 2 == 0 { 10 } else { 90 })).collect();
            let p = dir.join(name);
            std::fs::write(&p, format!("{{\"actions\":[{}]}}", acts.join(","))).unwrap();
            p.to_string_lossy().into_owned()
        };
        let row = |id: i64, script: String, dur: f64| crate::store::VideoRow { id, name: format!("v{id}"), script_path: script, duration: dur, ..Default::default() };
        let rows = vec![
            row(1, fs("a.funscript", 200_000), 120.0),            // runs 3:20 – video 2:00
            row(2, fs("b.funscript", 30_000), 300.0),             // ends at 0:30 – video 5:00
            row(3, dir.join("gone.funscript").to_string_lossy().into_owned(), 60.0),
            row(4, fs("c.funscript", 60_000), 60.0),
            row(5, fs("c copy.funscript", 60_000), 60.0),         // the same moves as 4
            row(6, fs("ok.funscript", 59_000), 60.0),
        ];
        let issues = super::check_scripts(&rows);
        let kind = |id: i64| issues.iter().filter(|i| i.id == id).map(|i| i.kind.clone()).collect::<Vec<_>>();
        assert_eq!(kind(1), vec!["long"]);
        assert_eq!(kind(2), vec!["short"]);
        assert_eq!(kind(3), vec!["missing"]);
        assert!(kind(4).contains(&"copy".to_string()) && kind(5).contains(&"copy".to_string()));
        assert!(kind(6).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod edit_tests {
    #[test]
    fn edited_points_are_cleaned_and_dates_are_right() {
        let a = super::edit_clean(vec![(500.4, 120.0), (100.0, -5.0), (100.0, 50.0), (f64::NAN, 3.0)]).unwrap();
        assert_eq!(a, vec![(100.0, 0.0), (500.0, 100.0)]);
        assert_eq!(super::civil_from_days(0), (1970, 1, 1));
        assert_eq!(super::civil_from_days(20_786), (2026, 11, 29));
    }
}

#[tauri::command]
pub(crate) async fn calib_start(bpm: u32, st: State<'_, AppState>) -> R<()> {
    st.engine.calib_start(bpm);
    Ok(())
}
/// 1.3.6: the sync & speed test tries faster sending (Some) or goes back to what's saved for the toy (None)
#[tauri::command]
pub(crate) fn toy_fast_test(on: Option<bool>, st: State<'_, AppState>) { st.engine.set_fast_test(on); }

/// 1.90.0: how long the toy took to answer its last question (ms), and whether the newest one is unanswered
#[tauri::command]
pub(crate) fn toy_answer(st: State<'_, AppState>) -> (Option<f64>, bool) { st.toys.answer() }
/// 1.101.0: how long the toy's last answers took, and what the timing does about it
#[tauri::command]
pub(crate) fn toy_echo(st: State<'_, AppState>) -> serde_json::Value {
    let a = crate::toy::echo::answers();
    serde_json::json!({ "last": a.last, "slot": a.slot_ms, "total": a.total, "shift": st.toys.link_shift().round() })
}
/// 1.3.2: the speed test – hits at `per_s` a second (calib_stop ends it)
#[tauri::command]
pub(crate) async fn rate_test_start(per_s: f64, st: State<'_, AppState>) -> R<()> {
    st.engine.rate_test_start(per_s);
    Ok(())
}
#[tauri::command]
pub(crate) async fn calib_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.calib_stop();
    Ok(())
}
#[tauri::command]
pub(crate) async fn set_fav(key: String, on: bool, st: State<'_, AppState>) -> R<()> {
    st.db.twin_keys(&key).iter().try_for_each(|k| st.db.set_fav(k, on)).map_err(err)   // (1.90.0: every place of the clip, twins.rs)
}
/// (1.85.0) steamylib: stars (0 = no favourite), watch later, seen by hand (0 = as played, 1 = seen, 2 = not seen)
#[tauri::command]
pub(crate) async fn set_stars(key: String, n: i64, st: State<'_, AppState>) -> R<()> { st.db.twin_keys(&key).iter().try_for_each(|k| st.db.set_stars(k, n)).map_err(err) }
#[tauri::command]
pub(crate) async fn set_later(key: String, on: bool, st: State<'_, AppState>) -> R<()> { st.db.twin_keys(&key).iter().try_for_each(|k| st.db.set_later(k, on)).map_err(err) }
#[tauri::command]
pub(crate) async fn set_seen(key: String, mark: i64, st: State<'_, AppState>) -> R<()> { st.db.twin_keys(&key).iter().try_for_each(|k| st.db.set_seen(k, mark)).map_err(err) }

#[tauri::command]
pub(crate) async fn player_sync(playing: bool, ms: f64, rate: f64, loop_ms: Option<f64>, edit: Option<bool>, wait: Option<bool>, key: Option<String>, st: State<'_, AppState>) -> R<Option<f64>> {
    // (bug hunt F28) "it plays" for a video that isn't the open one any more: not for this script
    if !st.engine.is_open(key.as_deref()) { return Ok(None); }
    Ok(st.engine.player_sync(playing, ms, rate, loop_ms.unwrap_or(0.0), edit.unwrap_or(false), wait.unwrap_or(false)))
}

/// The timer for videos (1.6.0): more minutes, or 0 = the whole time again. The seconds left.
#[tauri::command]
pub(crate) async fn player_timer_more(min: f64, st: State<'_, AppState>) -> R<Option<f64>> {
    Ok(st.engine.player_timer_more(min))
}

/// The window's answer to "are you there?" (event "alive", 1.4.14)
#[tauri::command]
pub(crate) async fn window_alive(st: State<'_, AppState>) -> R<()> {
    st.engine.window_alive();
    Ok(())
}

/// What a video plays with: the active toy's fine-tune (same for every video) plus this
/// video's own timing correction.
pub(crate) fn effective_settings(st: &AppState, key: &str) -> VideoSettings {
    let mut vs = st.toys.active_settings().fine;
    vs.offset_ms = st.db.video_settings(key, 0).offset_ms;
    vs
}

#[tauri::command]
pub(crate) async fn player_params(key: String, params: VideoSettings, st: State<'_, AppState>) -> R<()> {
    // (1.151.5: a clip whose last script was deleted has nothing to keep it for)
    if !keeper::cleared(&st.db, &st.data_dir, &key) { for k in st.db.twin_keys(&key) { let _ = st.db.set_video_settings(&k, &params); } }
    st.engine.player_params(&key, params);
    Ok(())
}

/// "Start my toy": it connected while the video was playing already
#[tauri::command]
pub(crate) fn player_go(st: State<'_, AppState>) { st.engine.player_go() }

#[tauri::command]
pub(crate) async fn player_close(id: Option<i64>, pos: Option<f64>, key: Option<String>, st: State<'_, AppState>) -> R<()> {
    if let (Some(id), Some(pos)) = (id, pos) {
        let _ = st.db.set_last_pos(id, key.as_deref(), pos);   // (bug hunt F24)
    }
    st.engine.set_open("");
    st.engine.player_close();
    Ok(())
}
