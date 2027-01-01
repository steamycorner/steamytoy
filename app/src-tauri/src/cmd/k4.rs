// 1.67.0: the commands of 05 steamy4k (upscaling) (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ 1.3.19: Upscale ×2 · 1.3.20: steamy4k
/// what steamy4k would do with this video (its size, the new size and name, passes) and what's missing for it
#[tauri::command]
pub(crate) async fn upscale_info(path: String, opts: Option<upscale::Opts>) -> R<upscale::Info> {
    let o = opts.unwrap_or_default();
    Ok(tokio::task::spawn_blocking(move || { let ff = ffmpeg::find(&store::data_dir()); upscale::info(std::path::Path::new(&path), ff.as_deref(), &o) }).await.map_err(err)?)
}
/// a look's model (+ FFmpeg if it isn't there) – progress as "upscale-models" events
#[tauri::command]
pub(crate) async fn upscale_get_model(look: Option<String>, smooth: Option<bool>, app: AppHandle) -> R<()> { models::download_upscale(app, look.as_deref().unwrap_or("natural"), smooth.unwrap_or(false)).await }
/// (1.89.0) only this look's file, or "smooth" for Smoother's – progress as "upscale-look" events; comes back when it's over
#[tauri::command]
pub(crate) async fn upscale_get_look(what: String, app: AppHandle) -> R<()> { models::download_look(app, &what).await }
/// the maker / license line of a look's model, before anything is downloaded
#[tauri::command]
pub(crate) fn upscale_model_row(look: Option<String>) -> serde_json::Value {
    let l = look.unwrap_or_else(|| "natural".into());
    let u = models::upscale_item(&l);
    serde_json::json!({ "id": u.id, "maker": u.maker, "license": u.license, "license_url": u.license_url, "page": u.page, "size": u.size, "host": u.host, "here": upscale::model_here(&l),
        "smooth": { "id": models::SMOOTH.id, "maker": models::SMOOTH.maker, "license": models::SMOOTH.license, "size": models::SMOOTH.size, "here": upscale::smooth_here() } })
}
/// the before/after: one frame at `t` s upscaled as asked → a PNG the window can show
#[tauri::command]
pub(crate) async fn upscale_preview(path: String, t: f64, opts: upscale::Opts, app: AppHandle) -> R<String> {
    let ff = ffmpeg::find(&store::data_dir()).ok_or("FFmpeg isn't there yet")?;
    let png = tokio::task::spawn_blocking(move || upscale::preview(std::path::Path::new(&path), t, &ff, &opts)).await.map_err(err)??;
    let _ = app.asset_protocol_scope().allow_file(&png);
    Ok(png)
}
/// 1.3.23 – the before / after from the frame the player shows: its pixels (RGB, base64) → the upscaled PNG
#[tauri::command]
pub(crate) async fn upscale_preview_frame(rgb: String, w: usize, h: usize, opts: upscale::Opts, clean: Option<bool>, app: AppHandle) -> R<String> {
    use base64::Engine;
    let raw = base64::engine::general_purpose::STANDARD.decode(rgb.as_bytes()).map_err(err)?;
    // (1.114.0 A: cleaned first when the copy will be: the window says so with `clean`)
    let ff = if opts.clean == "on" || clean.unwrap_or(false) { ffmpeg::find(&store::data_dir()) } else { None };
    let png = tokio::task::spawn_blocking(move || upscale::preview_rgb(&raw, w, h, &opts, ff.as_deref())).await.map_err(err)??;
    let _ = app.asset_protocol_scope().allow_file(&png);
    Ok(png)
}
/// (1.114.0, TODO 131 B) every look on the paused picture, each one told as it's done ("upscale-try" events)
#[tauri::command]
pub(crate) async fn upscale_pick(rgb: String, w: usize, h: usize, opts: upscale::Opts, clean: Option<bool>, app: AppHandle) -> R<Vec<upscale::Tried>> {
    use base64::Engine;
    if upscale::RUNNING.load(std::sync::atomic::Ordering::Relaxed) { return Err("the queue is running – it picks when it's done".into()); }
    let raw = base64::engine::general_purpose::STANDARD.decode(rgb.as_bytes()).map_err(err)?;
    let ff = if opts.clean == "on" || clean.unwrap_or(false) { ffmpeg::find(&store::data_dir()) } else { None };
    tokio::task::spawn_blocking(move || upscale::pick_look(&raw, w, h, &opts, ff.as_deref(), |t| { let _ = app.emit("upscale-try", t); })).await.map_err(err)?
}
/// (1.174.0) Try 5 seconds from `from` on, as the copy will be – progress as "upscale-sample" events (0 … 100). It needs the graphics card
/// alone, like the queue: both take the same turn, and `upscale_cancel` stops it ("stopped")
#[tauri::command]
pub(crate) async fn upscale_sample(path: String, from: f64, opts: upscale::Opts, app: AppHandle) -> R<upscale::Sample> {
    use std::sync::atomic::Ordering::Relaxed;
    if upscale::RUNNING.swap(true, Relaxed) { return Err("an upscale is already running".into()); }
    upscale::CANCEL.store(false, Relaxed);
    struct Free; impl Drop for Free { fn drop(&mut self) { upscale::RUNNING.store(false, Relaxed); } }
    let a2 = app.clone();
    let r = tokio::task::spawn_blocking(move || {
        let _free = Free;   // (whatever happens in here, the queue can start again after)
        let ff = ffmpeg::find(&store::data_dir()).ok_or("FFmpeg isn't there yet")?;
        upscale::sample(std::path::Path::new(&path), from, &ff, &opts, |p| { let _ = a2.emit("upscale-sample", (p.done as f64 / p.total.max(1) as f64 * 100.0).min(100.0)); })
    }).await.map_err(err)?;
    if let Ok(s) = &r { let _ = app.asset_protocol_scope().allow_file(&s.path); }
    log::info!("[upscale] a sample: {}", match &r { Ok(s) => format!("{:.1} s", s.len), Err(e) => e.clone() });
    r
}
/// the loop is over: its file goes
#[tauri::command]
pub(crate) fn upscale_sample_forget() { upscale::forget_samples(); }
/// (1.114.0 C) what was kept to go on with: gone (the video left the queue, or starts over)
#[tauri::command]
pub(crate) fn upscale_forget(path: String, opts: Option<upscale::Opts>) { upscale::forget(std::path::Path::new(&path), &opts.unwrap_or_default()); }
/// make the copy (in the background) – progress as "upscale" events; the result next to the video or in a folder of
/// your own – with the video's scripts (renamed to fit the copy)
#[tauri::command]
pub(crate) async fn upscale_start(path: String, opts: Option<upscale::Opts>, scripts: Option<Vec<String>>, app: AppHandle) -> R<()> {
    if upscale::RUNNING.swap(true, std::sync::atomic::Ordering::Relaxed) { return Err("an upscale is already running".into()); }
    upscale::CANCEL.store(false, std::sync::atomic::Ordering::Relaxed);
    let done = |e: String| { upscale::RUNNING.store(false, std::sync::atomic::Ordering::Relaxed); e };
    let o = opts.unwrap_or_default();
    let ff = ffmpeg::find(&store::data_dir()).ok_or_else(|| done("FFmpeg isn't there yet".into()))?;
    let video = std::path::PathBuf::from(&path);
    let inf = { let (v, f, o2) = (video.clone(), ff.clone(), o.clone()); tokio::task::spawn_blocking(move || upscale::info(&v, Some(&f), &o2)).await.map_err(|e| done(e.to_string()))? };
    if !inf.why_not.is_empty() { return Err(done(inf.why_not)); }
    let out = upscale::target_path(&video, &inf.out_name, &o.dest);
    let out = upscale::free(&out);
    let scripts = scripts.unwrap_or_default();
    let a2 = app.clone();
    tokio::spawn(async move {
        let (v, o2, f, a3, o3) = (video.clone(), out.clone(), ff.clone(), a2.clone(), o.clone());
        let r = tokio::task::spawn_blocking(move || { let _up = Awake::hold(); upscale::run(&v, &o2, &f, &o3, |p| { let _ = a3.emit("upscale", p); }) }).await.map_err(|e| e.to_string()).and_then(|x| x);
        let mut p = upscale::Progress::default();
        match r {
            Ok(ends) => {
                p.ends = ends.unwrap_or(0.0);
                p.state = "done".into(); p.out = out.to_string_lossy().into_owned();
                // the scripts come along – same timing, a name that pairs with the copy
                let old_stem = video.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                let new_stem = out.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                let _copies: Vec<std::path::PathBuf> = scripts.iter().map(std::path::PathBuf::from).filter(|s| s.is_file()).filter_map(|s| {
                    let to = upscale::free(&out.with_file_name(upscale::script_name(&s, &old_stem, &new_stem)));
                    std::fs::copy(&s, &to).ok().map(|_| to)
                }).collect();
            }
            Err(e) => { p.state = if e == "stopped" { "stopped".into() } else { "error".into() }; p.error = e; }
        }
        log::info!("[upscale] {} → {} ({})", crate::report::shy(&video), crate::report::shy(&out), p.state);   // (D17)
        upscale::RUNNING.store(false, std::sync::atomic::Ordering::Relaxed);
        let _ = a2.emit("upscale", &p);
    });
    Ok(())
}
/// (1.127.0, TODO 140) steamytoy's own part of a script file (Null: a funscript, or not there)
#[tauri::command]
pub(crate) fn script_steamy(path: String) -> serde_json::Value {
    let p = std::path::Path::new(&path);
    if !crate::sfile::is_steamy(p) { return serde_json::Value::Null; }
    crate::sfile::read(p).map(|v| v["steamy"].clone()).unwrap_or(serde_json::Value::Null)
}
/// (1.127.0, TODO 140 idea 2) a steamyscript's hits drawn as dots – the one drawer (`sfile::draw_hits`): `shape` one for all
/// ("spike" · "block" · "swell" · "fade"), or none = each hit's own
#[tauri::command]
pub(crate) fn steamy_draw(hits: Vec<serde_json::Value>, shape: Option<String>) -> Vec<(f64, f64)> {
    let sh = shape.filter(|s| crate::sfile::SHAPES.contains(&s.as_str()));
    crate::sfile::draw_hits(&hits, sh.as_deref())
}
/// (TODO 181) why its hits are there, for vibe's mix: { music, action, beat, drop, act, hand } – null when the file has no reasons
#[tauri::command]
pub(crate) fn script_mix_get(path: String) -> serde_json::Value {
    let p = std::path::Path::new(&path);
    let Some(v) = crate::sfile::is_steamy(p).then(|| crate::sfile::read(p)).flatten() else { return serde_json::Value::Null };
    let Some((beat, drop, act, hand)) = crate::sfile::why_counts(&v) else { return serde_json::Value::Null };
    let (music, action) = crate::sfile::mix_of(&v);
    serde_json::json!({ "music": music, "action": action, "beat": beat, "drop": drop, "act": act, "hand": hand })
}
/// (TODO 181) the two sliders: music hits and action hits as strong as this (0 = off, 1 = as made, up to 1.5). Kept in the
/// steamyscript itself (`steamy.mix`), so it plays and exports the same everywhere; the toy gets it at once. Returns the line.
#[tauri::command]
pub(crate) async fn script_mix(path: String, music: f64, action: f64, key: Option<String>, st: State<'_, AppState>) -> R<Vec<(f64, f64)>> {
    let p = std::path::Path::new(&path);
    if !crate::sfile::is_steamy(p) { return Err("Only a steamyscript knows why its hits are there.".into()); }
    let _one = crate::looks::WRITING.lock();
    let mut v = crate::sfile::read(p).ok_or("Couldn't read the script.")?;
    if crate::sfile::why_counts(&v).is_none() { return Err("This script doesn't know why its hits are there.".into()); }
    let (m, a) = (if music.is_finite() { music.clamp(0.0, 1.5) } else { 1.0 }, if action.is_finite() { action.clamp(0.0, 1.5) } else { 1.0 });
    if (m - 1.0).abs() < 0.005 && (a - 1.0).abs() < 0.005 { if let Some(o) = v["steamy"].as_object_mut() { o.remove("mix"); } }
    else { v["steamy"]["mix"] = serde_json::json!({ "music": (m * 100.0).round() / 100.0, "action": (a * 100.0).round() / 100.0 }); }
    // (1.204.1, the user: "lib and vibe become locked, but im still in vibe. and then it wants me to export the script again") without a new date
    crate::sfile::write_quiet(p, &v.to_string()).map_err(err)?;
    let line = crate::sfile::mixed(&v, m, a);
    if line.len() >= 2 && st.engine.player_loaded() { st.engine.player_set_script_for(key.as_deref(), Funscript::from_actions(line.clone()), None); }   // (F12)
    log::info!("[mix] music {:.0} % · action {:.0} %", m * 100.0, a * 100.0);
    Ok(line)
}
/// 1.4.4 – another axis of the video's script, from its own file (Clip.suck.funscript …) – None when there's none
#[tauri::command]
pub(crate) fn funscript_axis(video_path: String, axis: String) -> Option<Vec<(f64, f64)>> {
    if !axis.chars().all(|c| c.is_ascii_alphanumeric()) || axis.is_empty() { return None; }
    let p = std::path::Path::new(&video_path).with_extension(format!("{axis}.funscript"));
    // (1.127.0, TODO 140 idea 6) else the motor inside the clip's steamyscript
    let Some(v) = crate::sfile::read(std::path::Path::new(&p)) else {
        let s = crate::sfile::read(&std::path::Path::new(&video_path).with_extension(crate::sfile::EXT))?;
        let a: Vec<(f64, f64)> = s["steamy"]["motors"][axis.to_lowercase().as_str()].as_array()?.iter().filter_map(|x| Some((x[0].as_f64()?, x[1].as_f64()?))).collect();
        return (!a.is_empty()).then_some(a);
    };
    let mut a = engine::stroke_actions(&v);
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    (!a.is_empty()).then_some(a)
}

/// 1.4.2 – the air pump: the level the music wants (every second while a video plays, 0 = let go) – the toy's switch and
/// top level and the AirGate's rules apply (toy.rs). Returns the level the pump has now.
#[tauri::command]
pub(crate) fn toy_air(level: i32, st: State<'_, AppState>) -> i32 { st.toys.air(if st.engine.player_waits() { 0 } else { level }); st.toys.air_now() }

/// 1.179.0 – Settings › Toys › *Try it* for the thrusting motor: 6 s, slowly up to its limit (false = something else plays)
#[tauri::command]
pub(crate) fn toy_thrust_try(st: State<'_, AppState>) -> bool { st.engine.thrust_try() }
/// 1.182.0 – look for the lowest speed at which it thrusts · "It thrusts now" (the speed) · the search's own Stop
#[tauri::command]
pub(crate) fn toy_thrust_find(st: State<'_, AppState>) -> bool { st.engine.thrust_find() }
#[tauri::command]
pub(crate) fn toy_thrust_felt(st: State<'_, AppState>) -> Option<f64> { st.engine.thrust_felt() }
#[tauri::command]
pub(crate) fn toy_thrust_quit(st: State<'_, AppState>) { st.engine.thrust_quit() }
/// 1.183.0 – evenly at its start value (or its limit), to tap along: the speed
#[tauri::command]
pub(crate) fn toy_thrust_even(st: State<'_, AppState>, fast: bool) -> Option<f64> { st.engine.thrust_even(fast) }

/// (1.213.0, TODO 341) the steamyscripts from before that say nothing in their names ("CLIP (2).steamyscript"): steamytoy's drafts, and the copies
/// it exported itself and nobody changed since. (old, new), the oldest one of a kind gets the plain name, the next ones " - take 2" …
pub(crate) fn steamy_names(dirs: &[PathBuf], exported: &serde_json::Map<String, serde_json::Value>, data: &std::path::Path, clip_of: &dyn Fn(&std::path::Path) -> Option<String>) -> Vec<(PathBuf, PathBuf)> {
    let mut all: Vec<(PathBuf, String, String)> = vec![];   // the file · its clip · its own name
    let own = |draft: &std::path::Path, p: &std::path::Path| { let n = crate::called::of(data, &draft.to_string_lossy());
        if n.is_empty() && crate::sfile::head(p).is_some_and(|v| v["metadata"]["steamyedit"] == true) { "edited".to_string() } else { n } };
    let base = |p: &std::path::Path| crate::sfile::plain_base(p.file_stem().and_then(|s| s.to_str()).unwrap_or("")).to_string();
    for d in dirs { for (p, _, _) in library::steamies_in(d) { let (c, o) = (clip_of(&p).unwrap_or_else(|| base(&p)), own(&p, &p)); all.push((p, c, o)); } }
    for (draft, e) in exported {
        for (out, at) in super::export::copies_of(e) {
            let p = PathBuf::from(out);
            // (changed by somebody since, or not known: it keeps its name)
            if !crate::sfile::is_steamy(&p) || !p.is_file() || at == 0 || at != super::export::mtime(&p) || autoscript::read_card(&p).is_none() && crate::fix::card(&p).is_none() { continue; }
            if !all.iter().any(|x| x.0 == p) { let (c, o) = (base(&p), own(std::path::Path::new(draft), &p)); all.push((p, c, o)); }
        }
    }
    all.retain(|x| !name_is_right(&x.0, "") && !library::in_foreign_library(&x.0));
    all.sort_by_key(|x| (autoscript::made_at(&x.0).unwrap_or(0), x.0.clone()));
    let mut out: Vec<(PathBuf, PathBuf)> = vec![];
    for (p, clip, own) in all {
        let (Some((way, v, toy)), Some(dir)) = (crate::sfile::what_is(&p), p.parent()) else { continue };
        let free = |n: &PathBuf| !out.iter().any(|o| o.1.to_string_lossy().eq_ignore_ascii_case(&n.to_string_lossy()));
        let new = std::iter::once(own.clone()).chain((2..1000).map(|i| if own.is_empty() { format!("take {i}") } else { format!("{own} - take {i}") }))
            .map(|o| crate::sfile::new_name(dir, &clip, way, v, toy, &o, &|_| false)).find(free);
        if let Some(n) = new { out.push((p, n)); }
    }
    out
}

/// (1.185.0) names that are right as they are: steamytoy's own .steamyscript files, and the plain names export writes, which other
/// players look for ("Clip.vib.funscript", "Clip (2).funscript"). They were offered as "old names" and would have got a wrong one
fn name_is_right(p: &std::path::Path, vstem: &str) -> bool {
    if crate::sfile::is_steamy(p) { return p.file_stem().and_then(|s| s.to_str()).and_then(crate::sfile::split_name).is_some(); }   // (1.213.0: "CLIP (2)" says nothing)
    let s = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase(); let v = vstem.to_lowercase();
    let s = s.strip_suffix(".vib").unwrap_or(&s);
    let Some(rest) = s.strip_prefix(v.as_str()) else { return false };
    rest.is_empty() || rest.strip_prefix(" (").and_then(|r| r.strip_suffix(')')).is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}

/// 1.3.26 – "Rename them…": steamyscripts with an older name → the name they'd get now. (old, new, why it stays – "" = it can
/// be renamed)
#[tauri::command]
pub(crate) async fn names_check(st: State<'_, AppState>) -> R<Vec<(String, String, String)>> {
    let mut out = vec![];
    for (_, slot, path, video_path, vname) in st.db.all_autos() {
        let p = std::path::Path::new(&path);
        if !p.is_file() { continue; }
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if library::in_foreign_library(p) { continue; }   // (nothing is renamed inside another program's library)
        // the main one under the video's own name ("Works in other players"), and "– Wild" kept versions: as they are
        if std::path::Path::new(&video_path).with_extension("funscript").to_string_lossy().eq_ignore_ascii_case(&path) || stem.contains(" – ") { continue; }
        let vstem = std::path::Path::new(&video_path).file_stem().and_then(|s| s.to_str()).unwrap_or(&vname).to_string();
        if name_is_right(p, &vstem) { continue; }
        let (kind, way): (String, &str) = match autoscript::kind_of_file(p) { Some((k, pr)) => (k.to_string(), pr), None => (autoscript::kind_of_slot(&slot).to_string(), autoscript::way_of_slot(&slot)) };
        let dir = p.parent().unwrap_or(std::path::Path::new(""));
        let want = dir.join(autoscript::fit_name(dir, &vstem, &autoscript::name_tail(&kind, way)));
        if want.to_string_lossy().eq_ignore_ascii_case(&path) { continue; }
        let why = if want.exists() { "a file with the new name is there already" } else { "" };
        if !out.iter().any(|(o, _, _): &(String, String, String)| o.eq_ignore_ascii_case(&path)) { out.push((path.clone(), want.to_string_lossy().into_owned(), why.to_string())); }
    }
    let (db, data) = (st.db.clone(), st.data_dir.clone());
    let new = tauri::async_runtime::spawn_blocking(move || {
        let vids: std::collections::HashMap<String, String> = super::export::drafts(&db).into_iter().filter(|d| !d.video.is_empty()).map(|d| (d.path.to_lowercase(), d.clip)).collect();
        steamy_names(&[autoscript::drafts_dir(), autoscript::fallback_dir()], &super::export::exported_all(), &data, &|p| vids.get(&p.to_string_lossy().to_lowercase()).cloned())
    }).await.map_err(err)?;
    for (o, n) in new { let (o, n) = (o.to_string_lossy().into_owned(), n.to_string_lossy().into_owned()); if !out.iter().any(|x| x.0.eq_ignore_ascii_case(&o)) { out.push((o, n, String::new())); } }
    out.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    Ok(out)
}
/// (1.213.0) before the names change: a copy of every script that gets one, and of the lists that know them by name. Only the last one is kept
fn names_backup(data: &std::path::Path, items: &[(String, String)]) -> std::io::Result<()> {
    let to = data.join("renamed steamyscripts").join("before");
    if to.is_dir() { std::fs::remove_dir_all(&to)?; }
    std::fs::create_dir_all(&to)?;
    for (i, (o, _)) in items.iter().enumerate() {
        let p = std::path::Path::new(o);
        if p.is_file() { std::fs::copy(p, to.join(format!("{:03} {}", i + 1, p.file_name().unwrap_or_default().to_string_lossy())))?; }
    }
    for p in [data.join("drafts").join("exported.json"), data.join("script names.json"), data.join("script helpers.json")] { if p.is_file() { std::fs::copy(&p, to.join(p.file_name().unwrap_or_default()))?; } }
    Ok(())
}
/// 1.3.26 – rename them (old → new), with a list kept so Undo can put the names back. Returns how many.
// ("names-progress" (done, all) for the popup)
#[tauri::command]
pub(crate) async fn names_rename(items: Vec<(String, String)>, st: State<'_, AppState>, app: AppHandle) -> R<usize> {
    let mut done: Vec<(String, String)> = vec![];
    let all = items.len();
    { let (d, i) = (st.data_dir.clone(), items.clone());
      tauri::async_runtime::spawn_blocking(move || names_backup(&d, &i)).await.map_err(err)?.map_err(|e| format!("Couldn't keep a copy of them first, so nothing was renamed: {e}"))?; }
    for (i, (old, new)) in items.into_iter().enumerate() {
        let _ = app.emit("names-progress", (i, all));
        let (o, n) = (std::path::Path::new(&old), std::path::Path::new(&new));
        if !o.is_file() || n.exists() || !autoscript::is_ours(o) || library::in_foreign_library(o) || o.extension() != n.extension() { continue; }
        if keeper::rename(&st.db, &st.data_dir, o, n).is_ok() { done.push((old, new)); }
    }
    if !done.is_empty() {
        let dir = store::data_dir().join("renamed steamyscripts");
        let _ = std::fs::create_dir_all(&dir);
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        std::fs::write(dir.join(format!("{stamp}.json")), serde_json::to_string_pretty(&done).map_err(err)?).map_err(err)?;
    }
    Ok(done.len())
}
/// 1.3.26 – Undo the last renaming: (how many back, how many the last list had; 0/0 = nothing to undo)
#[tauri::command]
pub(crate) async fn names_undo(st: State<'_, AppState>) -> R<(usize, usize, Vec<(String, String)>)> {
    let dir = store::data_dir().join("renamed steamyscripts");
    let mut logs: Vec<std::path::PathBuf> = std::fs::read_dir(&dir).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect()).unwrap_or_default();
    logs.sort();
    let Some(last) = logs.pop() else { return Ok((0, 0, vec![])) };
    let list: Vec<(String, String)> = serde_json::from_str(&std::fs::read_to_string(&last).map_err(err)?).map_err(err)?;
    // (bug hunt F23) a file that couldn't go back right now (open in another program) stays on the list for the next Undo:
    // before, the list was thrown away and that file kept its new name for good
    let mut back = vec![];
    let left = undo_renames(&list, |new, old| { back.push((new.to_string(), old.to_string())); let _ = st.db.rename_script(new, old); keeper::followed(&st.data_dir, &[(new.to_string(), old.to_string())]); });
    if left.is_empty() { let _ = std::fs::remove_file(&last); }
    else { std::fs::write(&last, serde_json::to_string(&left).map_err(err)?).map_err(err)?; }
    Ok((list.len() - left.len(), list.len(), back))
}
/// Renames every (old, new) back; returns the ones that are still there under the new name and couldn't go back.
/// A pair whose new file is gone has nothing left to undo and leaves the list.
pub(crate) fn undo_renames(list: &[(String, String)], mut done: impl FnMut(&str, &str)) -> Vec<(String, String)> {
    let mut left = vec![];
    for (old, new) in list {
        let (o, nw) = (std::path::Path::new(old), std::path::Path::new(new));
        if !nw.is_file() { continue; }
        if !o.exists() && std::fs::rename(nw, o).is_ok() { done(new, old); } else { left.push((old.clone(), new.clone())); }
    }
    left
}
#[cfg(test)]
mod undo_tests {
    #[test]
    fn right_names_stay() {
        let r = |n: &str| super::name_is_right(std::path::Path::new(n), "Song");
        for n in ["Song - Beat v41 - vibrator.steamyscript", "Song - Hero v13 - stroker - take 2.steamyscript", "Song.funscript", "Song.vib.funscript", "song (3).vib.funscript", "Song (2).funscript"] { assert!(r(n), "{n}"); }
        for n in ["Song.steamyscript", "Song (2).steamyscript", "Song steamyscript vibe.funscript", "Song (auto).funscript", "Songs.funscript", "Other.vib.funscript"] { assert!(!r(n), "{n}"); }
    }
    /// STEAMYTOY_PROFILE=<a folder with a COPY of the data, every path in it changed to the copy> – the whole renaming and its Undo, every clip's scripts before and after
    #[test]
    #[ignore]
    fn a_copy_of_real_scripts() {
        use super::*;
        let Ok(root) = std::env::var("STEAMYTOY_PROFILE") else { return };
        let (data, db) = (store::data_dir(), store::Db::open(&store::data_dir()).unwrap());
        assert!(data.starts_with(&root) && autoscript::drafts_dir().starts_with(&root));
        let videos: Vec<(String, String)> = db.list().unwrap().into_iter().map(|r| (r.key, r.video_path)).collect();
        let t = std::time::Instant::now(); let with: std::collections::HashSet<String> = super::super::export::drafts(&db).into_iter().map(|d| d.key).collect();
        println!("the list of drafts takes {:?}", t.elapsed());
        // (the clips that have some, and ten that have none)
        let look: Vec<_> = videos.iter().filter(|v| with.contains(&v.0)).chain(videos.iter().filter(|v| !with.contains(&v.0)).take(10)).collect();
        let all = || { let mut v: Vec<(String, u64, String, String)> = vec![];
            for (k, p) in &look { for s in super::super::export::clip_scripts_of(&db, k, std::path::Path::new(p)) { if !s.path.starts_with(&root) { continue; }
                let id = std::fs::read(&s.path).map(|b| { use std::hash::{Hash, Hasher}; let mut h = std::collections::hash_map::DefaultHasher::new(); b.hash(&mut h); h.finish() }).unwrap_or(0); v.push((k.clone(), id, s.way, s.kind)); } }
            v.sort(); v };
        let exp = || super::super::export::drafts(&db).iter().filter(|d| d.exported.is_some()).count();
        let autos = || db.all_autos().into_iter().filter(|a| a.2.starts_with(&root) && std::path::Path::new(&a.2).is_file()).count();
        let (a0, e0, n0) = (all(), exp(), autos());
        let vids: std::collections::HashMap<String, String> = super::super::export::drafts(&db).into_iter().filter(|d| !d.video.is_empty()).map(|d| (d.path.to_lowercase(), d.clip)).collect();
        let l = steamy_names(&[autoscript::drafts_dir()], &super::super::export::exported_all(), &data, &|p| vids.get(&p.to_string_lossy().to_lowercase()).cloned());
        println!("clips {} · scripts found {} · exported {e0} · in the library {n0} · renames {}", videos.len(), a0.len(), l.len());
        let mut done = vec![];
        for (o, n) in &l { assert!(o.starts_with(&root) && n.starts_with(&root)); keeper::rename(&db, &data, o, n).unwrap(); done.push((o.to_string_lossy().into_owned(), n.to_string_lossy().into_owned())); }
        for (_, n) in done.iter().step_by(done.len().div_ceil(8).max(1)) { println!("  {}", std::path::Path::new(n).file_name().unwrap().to_string_lossy()); }
        println!("take 2 and up: {}", done.iter().filter(|x| x.1.contains(" - take ")).count());
        let (a1, e1, n1) = (all(), exp(), autos()); println!("after: found {} · exported {e1} · in the library {n1}", a1.len());
        assert!(a0 == a1 && e0 == e1 && n0 == n1);
        // every clip finds its scripts from the files alone, without the library
        let mut miss = 0; for (k, p) in &look { for (slot, path) in db.autos(k) { if path.starts_with(&root) { let f = library::autos_for_file_but(std::path::Path::new(p), &|_| false); if !f.iter().any(|x| x.0 == slot) { miss += 1; println!("  not found by its content: {}", std::path::Path::new(&path).file_name().unwrap().to_string_lossy()); } } } }
        println!("not found by content: {miss}");
        assert!(steamy_names(&[autoscript::drafts_dir()], &super::super::export::exported_all(), &data, &|_| None).is_empty(), "a second time there's nothing left");
        let left = undo_renames(&done, |n, o| { let _ = db.rename_script(n, o); keeper::followed(&data, &[(n.to_string(), o.to_string())]); });
        assert!(left.is_empty() && all() == a0 && exp() == e0 && autos() == n0);
    }
    /// 1.213.0: the old files' names, two of one version, an edited one, a renamed clip, a copy that went out and one somebody changed
    #[test]
    fn old_files_get_names_that_say_something() {
        let d = std::env::temp_dir().join(format!("steamytoy-newnames-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        let (dr, out) = (d.join("drafts"), d.join("out")); std::fs::create_dir_all(&dr).unwrap(); std::fs::create_dir_all(&out).unwrap();
        let put = |p: &std::path::Path, toy: &str, v: u32, made: &str, edit: bool| { std::fs::write(p, serde_json::json!({ "actions": [], "metadata": { "steamytoy_auto": { "toy": toy }, "steamyedit": edit,
            "steamytoy_id": { "toy": toy, "version": v, "made": made, "video": { "name": "Clip.mp4", "size": 7 } } }, "steamy": { "toy": if toy == "vibrate" { "vibe" } else { "stroke" } } }).to_string()).unwrap(); };
        put(&dr.join("Clip (2).steamyscript"), "vibrate", 38, "2026-12-20 08:00 UTC", false);
        put(&dr.join("Clip.steamyscript"), "vibrate", 38, "2026-12-21 08:00 UTC", false);
        put(&dr.join("Clip (3).steamyscript"), "stroke", 41, "2026-12-22 08:00 UTC", false);
        put(&dr.join("Clip (4).steamyscript"), "vibrate", 38, "2026-12-22 08:00 UTC", true);
        put(&dr.join("Clip - Beat v41 - vibrator.steamyscript"), "vibrate", 41, "2026-12-23 08:00 UTC", false);
        put(&dr.join("Old name.steamyscript"), "vibrate", 40, "2026-12-23 08:00 UTC", false);
        put(&out.join("Clip.steamyscript"), "vibrate", 38, "2026-12-21 08:00 UTC", false); put(&out.join("Clip (2).steamyscript"), "stroke", 41, "2026-12-22 08:00 UTC", false);
        let m = |n: &str| super::super::export::mtime(&out.join(n));
        let e = serde_json::json!({ dr.join("Clip.steamyscript").to_string_lossy().to_lowercase(): { "copies": [{ "out": out.join("Clip.steamyscript"), "m": m("Clip.steamyscript") }] },
            dr.join("Clip (3).steamyscript").to_string_lossy().to_lowercase(): { "copies": [{ "out": out.join("Clip (2).steamyscript"), "m": 5 }] } });
        let l = super::steamy_names(std::slice::from_ref(&dr), e.as_object().unwrap(), &d, &|p| p.ends_with("Old name.steamyscript").then(|| "New name".to_string()));
        let mut got: Vec<(String, String)> = l.iter().map(|(a, b)| { let n = |p: &std::path::Path| p.strip_prefix(&d).unwrap().to_string_lossy().replace('\\', "/").replace(".steamyscript", ""); (n(a), n(b)) }).collect(); got.sort();
        let want = [("drafts/Clip", "drafts/Clip - Beat v38 - vibrator - take 2"), ("drafts/Clip (2)", "drafts/Clip - Beat v38 - vibrator"), ("drafts/Clip (3)", "drafts/Clip - Beat v41 - stroker"),
            ("drafts/Clip (4)", "drafts/Clip - Beat v38 - vibrator - edited"), ("drafts/Old name", "drafts/New name - Beat v40 - vibrator"), ("out/Clip", "out/Clip - Beat v38 - vibrator")];
        assert_eq!(got, want.map(|(a, b)| (a.to_string(), b.to_string())));
        let _ = std::fs::remove_dir_all(&d);
    }
    /// bug hunt F23: what couldn't be renamed back stays on the list
    #[test]
    fn a_rename_that_cant_go_back_stays_on_the_list() {
        let d = std::env::temp_dir().join(format!("steamytoy-undo-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let p = |n: &str| d.join(n).to_string_lossy().into_owned();
        for n in ["a new", "b new", "b old"] { std::fs::write(d.join(n), n).unwrap(); }   // b's old name is taken: it can't go back
        let list = vec![(p("a old"), p("a new")), (p("b old"), p("b new")), (p("c old"), p("c new"))];
        let mut told = 0;
        let left = super::undo_renames(&list, |_, _| told += 1);
        assert_eq!(left, vec![(p("b old"), p("b new"))]);
        assert!(d.join("a old").exists() && d.join("b new").exists() && told == 1);
        let _ = std::fs::remove_dir_all(&d);
    }
}
/// (bug hunt B14) the same for the settings: 1 = the copy from the last start was taken, 2 = they start from the beginning
#[tauri::command]
pub(crate) fn settings_rescued(st: State<'_, AppState>) -> u8 { st.settings.rescued.swap(0, std::sync::atomic::Ordering::SeqCst) }
/// (bug hunt F22) did the library have to start empty this time? Asked once by the window: true only the first time
#[tauri::command]
pub(crate) fn library_rescued() -> bool { store::RESCUED.swap(false, std::sync::atomic::Ordering::SeqCst) }
/// 1.3.26 – is there a renaming to undo?
#[tauri::command]
pub(crate) fn names_can_undo() -> bool {
    std::fs::read_dir(store::data_dir().join("renamed steamyscripts")).map(|r| r.flatten().any(|e| e.path().extension().is_some_and(|x| x == "json"))).unwrap_or(false)
}
/// 1.3.26 – your own name word: can it be used? ("" = yes, else why not)
#[tauri::command]
pub(crate) fn names_word_ok(word: String) -> String {
    if autoscript::word_taken(&word) { format!("“{}” is taken – steamytoy uses it itself.", word.trim()) } else { String::new() }
}

/// 1.3.25 – steamylib's queue (user: "So i can just drag clips in and let them generate while i sleep"): a video by its
/// path – its key, name and library row, and the steamyscript versions it has already ("vibrate", "stroke+pro" …)
#[tauri::command]
pub(crate) async fn queue_resolve(path: String, app: AppHandle, st: State<'_, AppState>) -> R<serde_json::Value> {
    let info = library::resolve(&path, &st.db).await;
    let _ = app.asset_protocol_scope().allow_file(&info.video_path);
    let slots: Vec<String> = auto_versions(&st, &info).iter()
        .filter(|(_, p)| std::path::Path::new(p).is_file())
        .map(|(k, p)| autoscript::slot(k, p)).collect();
    Ok(serde_json::json!({ "info": info, "slots": slots }))
}
/// 1.3.25 – Windows stays awake while a queue runs (the screen may still go dark): every 30 s the idle timer starts
/// over, as long as `on`. Nothing is changed in Windows' settings – it ends with the queue or with steamytoy.
pub(crate) static AWAKE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
#[tauri::command]
pub(crate) fn keep_awake(on: bool) {
    AWAKE.store(on, std::sync::atomic::Ordering::Relaxed);
    awake_watch();
}
/// (bug hunt B33) an upscale holds Windows awake itself, as long as it lives: a queue left alone for the night fell asleep
static UPSCALES: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
struct Awake;
impl Awake { fn hold() -> Self { UPSCALES.fetch_add(1, std::sync::atomic::Ordering::Relaxed); awake_watch(); Awake } }
impl Drop for Awake { fn drop(&mut self) { UPSCALES.fetch_sub(1, std::sync::atomic::Ordering::Relaxed); } }
fn awake_watch() {
    static START: std::sync::Once = std::sync::Once::new();
    START.call_once(|| { std::thread::spawn(|| loop {
        #[cfg(windows)]
        if AWAKE.load(std::sync::atomic::Ordering::Relaxed) || UPSCALES.load(std::sync::atomic::Ordering::Relaxed) > 0 {
            unsafe { windows::Win32::System::Power::SetThreadExecutionState(windows::Win32::System::Power::ES_SYSTEM_REQUIRED); }
        }
        std::thread::sleep(std::time::Duration::from_secs(30));
    }); });
}
#[tauri::command]
pub(crate) fn upscale_cancel() { upscale::CANCEL.store(true, std::sync::atomic::Ordering::Relaxed); }
/// show a finished copy in Explorer (only an upscaled copy steamytoy made)
#[tauri::command]
pub(crate) fn upscale_reveal(path: String) -> R<()> {
    let p = std::path::Path::new(&path);
    if !p.is_file() || !p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.contains("(upscaled ")) { return Err("not an upscaled copy".into()); }
    super::lib::reveal(p)   // (bug hunt F25)
}
/// steamy4k's "Shut down when done": Windows shuts down in 60 s (shutdown /a – or the window's Cancel – stops it).
/// (1.3.25: steamylib's queue too – `what` names the queue in Windows' note)
#[tauri::command]
pub(crate) fn upscale_shutdown(cancel: bool, what: Option<String>) -> R<()> {
    let mut c = std::process::Command::new(crate::winexe::system("shutdown.exe"));
    let note = format!("steamytoy: the {} queue is done – shutting down in 60 s", what.as_deref().unwrap_or("upscale"));
    if cancel { c.arg("/a"); } else { c.args(["/s", "/t", "60", "/c", note.as_str()]); }
    c.spawn().map_err(err)?;
    Ok(())
}

/// 1.3.15: the interface size (Settings → Playback → Screen) – the whole window zooms like a browser page, so the
/// layout stays as it is, only bigger (user on the 4K TV: the editor was "tiny")
#[tauri::command]
pub(crate) fn ui_zoom(scale: f64, window: tauri::WebviewWindow) -> R<()> {
    window.set_zoom(scale.clamp(0.75, 3.0)).map_err(|e| e.to_string())
}
/// 1.3.15: the video's real frame rate (steamyedit's ←/→ step exactly one of its frames) – None: measure it while it plays
#[tauri::command]
pub(crate) async fn video_fps(path: String) -> R<Option<f64>> {
    Ok(tokio::task::spawn_blocking(move || {
        let ff = ffmpeg::find(&store::data_dir());
        vfps::video_fps(std::path::Path::new(&path), ff.as_deref())
    }).await.ok().flatten())
}
#[tauri::command]
pub(crate) async fn edit_grid(key: String, video_path: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<Option<EditGrid>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (wave_low, wave_full) = edit_wave(&env);
        let (beats, sections) = rhythm::beat_grid(&env, &params).unwrap_or_default();
        EditGrid { beats, sections, wave_low, wave_full }
    }).await.map_err(err)?;
    Ok(Some(r))
}

/// steamyedit's Auto-script: a steamyscript with these settings, made from the kept sound analysis – only returned
/// (the editor cuts out the picked part); nothing plays and nothing is saved. Err "need-audio" = read the sound first.
#[tauri::command]
pub(crate) async fn edit_auto(key: String, video_path: String, params: autoscript::AutoParams, st: State<'_, AppState>) -> R<Vec<(f64, f64)>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    tauri::async_runtime::spawn_blocking(move || autoscript::generate_with_note(&env, &params).0).await.map_err(err)
}

/// Points from the editor: sorted, one per moment, positions 0..100, a sane amount.
pub(crate) fn edit_clean(actions: Vec<(f64, f64)>) -> R<Vec<(f64, f64)>> {
    if actions.len() > 400_000 { return Err("That script is too long.".into()); }
    let mut a: Vec<(f64, f64)> = actions.into_iter().filter(|(t, p)| t.is_finite() && p.is_finite() && *t >= 0.0)
        .map(|(t, p)| (t.round(), (p.clamp(0.0, 100.0) * 10.0).round() / 10.0)).collect();   // (1.127.0: half steps stay – a funscript is rounded when written)
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    a.dedup_by(|x, y| x.0 == y.0);
    Ok(a)
}

/// steamyedit records live: the toy follows the mouse (0..100) right away.
#[tauri::command]
pub(crate) async fn edit_live(pos: f64, start: Option<bool>, st: State<'_, AppState>) -> R<()> {
    if pos.is_finite() { st.engine.live(pos, start.unwrap_or(false)); }
    Ok(())
}

/// While editing: the toy plays the edited script (nothing is saved).
#[tauri::command]
pub(crate) async fn edit_preview(actions: Vec<(f64, f64)>, key: Option<String>, vib: Option<bool>, st: State<'_, AppState>) -> R<()> {
    let a = edit_clean(actions)?;
    if a.len() >= 2 && st.engine.player_loaded() {
        st.engine.player_set_script_for(key.as_deref(), Funscript::from_actions(a), vib);   // (F12; 1.168.0: a new one says which toy it's for, a stroker never plays levels)
    }
    Ok(())
}

/// A funscript file with these points: the original file's other fields stay (title, metadata …), positions are
/// written as they are now (an "inverted" file was turned around when it was read – it isn't any more).
pub(crate) fn write_edited(path: &std::path::Path, actions: &[(f64, f64)], base: Option<serde_json::Value>) -> anyhow::Result<()> {
    let mut json = base.filter(|v| v.is_object()).unwrap_or_else(|| serde_json::json!({ "version": "1.0", "range": 100 }));
    // (1.127.0, TODO 140 idea 4) a steamyscript keeps the made one inside: the dots it had before its first edit
    let made: Option<Vec<(f64, f64)>> = crate::sfile::made_of(&json).or_else(|| json["steamy"].is_object().then(|| crate::sfile::dots(&json)));
    let toy = crate::sfile::toy_inside(&json).unwrap_or_else(|| if actions.iter().all(|x| x.1 <= 50.0) { "vibrate" } else { "stroke" });
    let way = json["steamy"]["way"].as_str().unwrap_or("edit").to_string();
    // (1.127.0: rounded, no longer cut off)
    let fine = crate::sfile::is_steamy(path);   // (idea 5: a steamyscript keeps half steps)
    let acts: Vec<serde_json::Value> = actions.iter().map(|(t, p)| if fine { serde_json::json!({ "at": t.round() as i64, "pos": (p.clamp(0.0, 100.0) * 10.0).round() / 10.0 }) }
        else { serde_json::json!({ "at": t.round() as i64, "pos": p.round().clamp(0.0, 100.0) as i64 }) }).collect();
    json["actions"] = serde_json::Value::Array(acts.clone());
    json["inverted"] = serde_json::Value::Bool(false);
    // (1.4.3) a 2.0 / 1.1 file: its stroke channel / L0 axis gets the same points (the top-level actions are what
    // one-axis players read, the channel what multi-axis ones read – they'd disagree otherwise)
    for k in ["stroke", "L0"] { if json["channels"][k].is_object() { json["channels"][k]["actions"] = serde_json::Value::Array(acts.clone()); } }
    if let Some(axes) = json["axes"].as_array_mut() {
        for a in axes.iter_mut() { if a["id"].as_str().is_some_and(|i| i.eq_ignore_ascii_case("L0")) { a["actions"] = serde_json::Value::Array(acts.clone()); } }
    }
    if !json["metadata"].is_object() { json["metadata"] = serde_json::json!({}); }
    json["metadata"]["steamyedit"] = serde_json::Value::Bool(true);
    if crate::sfile::is_steamy(path) {
        crate::sfile::add_steamy(&mut json, toy, &way, made.as_deref());
        json["steamy"]["edited"] = serde_json::Value::Bool(true);
        let clip = path.file_stem().and_then(|s| s.to_str()).map(crate::sfile::plain_base).unwrap_or("").to_string();
        crate::sfile::say_first(&mut json, &clip, true);
    } else if let Some(o) = json.as_object_mut() { o.remove("steamy"); }   // (a funscript stays plain)
    crate::sfile::write_safe(path, &serde_json::to_string(&json)?)?;
    Ok(())
}

#[derive(Serialize)]
pub(crate) struct EditSaved {
    pub(crate) path: String,
    /// where the copy of the old file went (None = there was no old file)
    pub(crate) backup: Option<String>,
}

/// Save over the video's own funscript – only that one (never a steamyscript, never another file). A copy of the old
/// file goes to steamytoy's own folder first (%APPDATA%\steamytoy\edit-backups).
#[tauri::command]
pub(crate) async fn edit_save(video_path: String, path: String, actions: Vec<(f64, f64)>, open_key: Option<String>, st: State<'_, AppState>) -> R<EditSaved> {
    let a = edit_clean(actions)?;
    if a.len() < 2 { return Err("A script needs at least two points.".into()); }
    let p = std::path::PathBuf::from(&path);
    let is_fun = crate::sfile::is_script(&p);
    if !is_fun || !p.exists() { return Err("That isn't a funscript edit can save over.".into()); }
    if autoscript::read_params(&p).is_some() { return Err("That's a steamyscript – use “Save as…” for an edited copy.".into()); }
    // only the funscript that belongs to this video
    let row = st.db.clip_at(&video_path);
    // (1.90.0: of one of its places – a script may lie beside the same video in another folder)
    let places: Vec<std::path::PathBuf> = std::iter::once(video_path.clone()).chain(row.iter().flat_map(|r| std::iter::once(r.video_path.clone()).chain(r.also.iter().map(|a| a.video_path.clone())))).map(Into::into).collect();
    let vp = places.iter().find(|v| v.parent() == p.parent()).unwrap_or(&places[0]).as_path();
    let same_name = p.parent() == vp.parent() && p.file_stem() == vp.file_stem();
    let key = row.as_ref().map(|r| r.key.clone()).unwrap_or_default();
    let known = row.map(|r| std::path::Path::new(&r.script_path) == p.as_path()).unwrap_or(false);
    // 1.66.20 (the user: "why cant i save this fix script?"): Clip.vib.funscript / Clip.vib2.funscript beside the video, and
    // the video's steamyfixscript in steamytoy's own folder, are the video's too
    let vstem = vp.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    let pstem = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    let tail_of_video = p.parent() == vp.parent() && vib_tail(&pstem).is_some_and(|t| pstem == format!("{}.{}", vstem, t));
    let own_fix = ["vibrate", "stroke"].iter().any(|k| !key.is_empty() && st.db.twin_keys(&key).iter().any(|x| fix::own(x, k).is_some_and(|o| o == p)));
    if !(known || same_name || tail_of_video || own_fix) { return Err("That funscript doesn't belong to this video.".into()); }
    // the copy of the old file
    let dir = store::data_dir().join("edit-backups");
    std::fs::create_dir_all(&dir).map_err(err)?;
    let stamp = chrono_stamp();
    let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("script.funscript");
    let backup = upscale::free(&dir.join(format!("{} – {}", stamp, fname)));
    std::fs::copy(&p, &backup).map_err(err)?;
    let base = crate::sfile::read(std::path::Path::new(&p));
    write_edited(&p, &a, base).map_err(err)?;
    // (F12) only when the video it was saved for is still the open one (Save as… can stay open for minutes)
    if st.engine.player_loaded() { st.engine.player_set_script_for(open_key.as_deref(), Funscript::from_actions(a), None); }
    Ok(EditSaved { path, backup: Some(backup.to_string_lossy().into_owned()) })
}
