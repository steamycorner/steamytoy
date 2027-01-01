// 1.67.0: the commands of 06 steamyhero (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ steamyhero (1.53.0, experimental)

#[tauri::command]
pub(crate) fn hero_list(st: State<'_, AppState>) -> Vec<serde_json::Value> { hero::list(&st.data_dir) }

#[tauri::command]
pub(crate) fn hero_load(id: String, st: State<'_, AppState>) -> R<serde_json::Value> { hero::load(&st.data_dir, &id) }

#[tauri::command]
pub(crate) fn hero_save(id: String, project: serde_json::Value, st: State<'_, AppState>) -> R<()> { hero::save(&st.data_dir, &id, &project) }

#[tauri::command]
pub(crate) fn hero_remove(id: String, st: State<'_, AppState>) -> R<()> { hero::remove(&st.data_dir, &id) }

/// A song for a round: length, waveform, Classic's beats and parts (the song may play in the window afterwards)
#[tauri::command]
pub(crate) async fn hero_song(path: String, app: AppHandle) -> R<serde_json::Value> {
    let _ = app.asset_protocol_scope().allow_file(&path);
    tauri::async_runtime::spawn_blocking(move || hero::song(&path)).await.map_err(err)?
}

/// Beat This! for a song (only with Beat's AI here): beats and downbeats in ms
#[tauri::command]
pub(crate) async fn hero_ai_beats(path: String, st: State<'_, AppState>) -> R<(Vec<f64>, Vec<f64>)> {
    let data = st.data_dir.clone();
    let ff = ffmpeg::find(&data);
    let Some(ff) = ff.filter(|_| beatthis::available()) else { return Err("unavailable".into()) };
    let key = hero::pro_key(&path);
    tauri::async_runtime::spawn_blocking(move || beatthis::beats_kept(&data, &key, &path, &ff)).await.map_err(err)?
}

/// (1.55.0) the beats a song's own script already has (steamyfixscript, a funscript, a steamyjoiscript)
#[tauri::command]
pub(crate) async fn hero_script_beats(path: String) -> R<serde_json::Value> {
    tauri::async_runtime::spawn_blocking(move || hero::script_beats(&path)).await.map_err(err)?
}

/// 1.4.11 – Beat's AI files are all here (quick: no graphics card questions) – see models::ready
#[tauri::command]
pub(crate) fn ai_ready() -> bool { models::ready() }
/// The window of Beat's AI: the graphics card (name, memory), which files are here and where they go. Asked once when the pop-up opens (nvidia-smi / Windows take a moment).
#[tauri::command]
pub(crate) async fn ai_check(st: State<'_, AppState>) -> R<serde_json::Value> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let hidden = |cmd: &mut std::process::Command| {
            #[cfg(windows)]
            { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
            cmd.stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        };
        let run = |exe: &str, args: &[&str]| -> Option<String> {
            let mut c = std::process::Command::new(exe); c.args(args); hidden(&mut c);
            let o = c.output().ok()?; let t = String::from_utf8_lossy(&o.stdout).trim().to_string();
            (o.status.success() && !t.is_empty()).then_some(t)
        };
        // NVIDIA tells name and memory; other cards: the name from Windows (their memory isn't known here)
        let nv = run("nvidia-smi", &["--query-gpu=name", "--format=csv,noheader"]).and_then(|t| t.lines().next().map(str::to_string));
        let name = nv.clone().or_else(|| run("powershell", &["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1 -ExpandProperty Name)"]));
        let gpu = gpu::gpu_info();
        // every brand: the card with the most memory of its own, from Windows (DXGI)
        let dx = models::gpu_dxgi();
        serde_json::json!({
            "gpu_name": dx.as_ref().map(|d| d.0.clone()).filter(|n| !n.is_empty()).or(name).unwrap_or_default(), "nvidia": nv.is_some(),
            "vram_total": gpu.map(|x| x.1).unwrap_or_else(|| dx.as_ref().map(|d| (d.1 / 1_048_576) as u32).unwrap_or(0)), "vram_free": gpu.map(|x| x.0).unwrap_or(0),
            "list": models::list(), "downloading": models::running(),
            "eyes": gpu::model_path("nudenet-320n.onnx").is_file(), "beatthis": beatthis::available(), "ffmpeg": ffmpeg::find(&data).is_some(),
            "models_dir": gpu::models_dir().to_string_lossy(),
        })
    }).await.map_err(err)
}

/// Beat's AI files: fetch everything that's missing (progress as "pro-models" events) – and stop that
#[tauri::command]
pub(crate) async fn ai_download(app: AppHandle) -> R<()> { models::download(app).await }
#[tauri::command]
pub(crate) fn ai_download_stop() { models::stop(); }

/// (1.170.0) how often reading a video's sound was stopped, by its path: Cancel in gen ends the reading that runs, never the next one
static SOUND_STOPS: std::sync::LazyLock<std::sync::Mutex<std::collections::HashMap<String, u64>>> = std::sync::LazyLock::new(Default::default);
#[tauri::command]
pub(crate) fn sound_stop(path: String) { if let Ok(mut m) = SOUND_STOPS.lock() { *m.entry(path).or_default() += 1; } }

/// The video's sound → its curves, read here piece by piece (a big video never goes to the window in one piece).
/// Progress as "sound-progress" (0 … 1). Err "unsupported: …" → the window reads it its own way.
#[tauri::command]
pub(crate) async fn read_sound(path: String, seconds: Option<f64>, app: tauri::AppHandle) -> R<autoscript::Envelope> {
    let now = |p: &str| SOUND_STOPS.lock().ok().and_then(|m| m.get(p).copied()).unwrap_or(0); let mine = now(&path);
    tauri::async_runtime::spawn_blocking(move || {
        let gone = || now(&path) != mine;
        let r = decode::envelope_until(&path, |p| { let _ = app.emit("sound-progress", p); }, &gone);
        // 1.66.3: a file Symphonia turns down goes through FFmpeg when it's there, not the window
        match (&r, ffmpeg::find(&crate::store::data_dir())) {
            (Err(e), Some(ff)) if e.starts_with("unsupported") => {
                log::info!("[sound] read with ffmpeg ({e})");
                decode::envelope_ffmpeg_until(&path, &ff, seconds.unwrap_or(0.0), |p| { let _ = app.emit("sound-progress", p); }, &gone)
            }
            _ => r,
        }
    }).await.map_err(err)?
}

/// (1.109.0) Pro's scripts, the steamyjoiscripts and the ones for strokers are never made again from their settings: only Beat for
/// vibrators is written here. The window doesn't ask for them; this is the net under it, so an old script is never written over
fn not_retired(p: &autoscript::AutoParams) -> R<()> { if autoscript::retired(p) { Err("steamytoy doesn't make this kind of script any more. It stays as it is.".into()) } else { Ok(()) } }

/// The audio's curves (read here or by the window): keep them, build the script, play with it (not saved yet).
#[tauri::command]
pub(crate) async fn autogen_build(key: String, mut env: autoscript::Envelope, params: autoscript::AutoParams, video_path: Option<String>, quiet: Option<bool>,
                       st: State<'_, AppState>) -> R<AutoResult> {
    not_retired(&params)?;
    let silent = autoscript::is_silent(&env);
    if let Some(vp) = video_path.clone() { env.round = tauri::async_runtime::spawn_blocking(move || round::of(std::path::Path::new(&vp))).await.map_err(err)?; }
    let points = if silent { (vec![], String::new(), None) } else { autoscript::generate_with_note(&env, &params) };
    // keep the analysis, so this video never has to be read again for tuning
    if let (false, Some(vp)) = (silent, video_path) {
        let e = env.clone();
        tauri::async_runtime::spawn_blocking(move || autoscript::save_cache(std::path::Path::new(&vp), &e));
    }
    *st.autogen.lock() = Some((key.clone(), env));
    if silent {
        return Ok(AutoResult { silent: true, actions: 0, duration_ms: 0.0, points: vec![], note: String::new(), map: None });
    }
    Ok(apply_auto(&st, if quiet == Some(true) { "" } else { &key }, params.toy == "vibrate", points))
}

/// 1.171.0 (TODO 215, the path): the sound was read just now, so what's in it can be said before the video is watched: the tempo and the song's
/// parts. Keeps the sound like `autogen_build` (afterwards `autogen_tune` writes the script). The toy gets nothing. `env` None: it's kept already
#[tauri::command]
pub(crate) async fn autogen_hear(key: String, env: Option<autoscript::Envelope>, params: autoscript::AutoParams, video_path: String, st: State<'_, AppState>) -> R<AutoResult> {
    not_retired(&params)?;
    if let Some(mut e) = env {
        let vp = video_path.clone();
        e.round = tauri::async_runtime::spawn_blocking(move || round::of(std::path::Path::new(&vp))).await.map_err(err)?;
        if !autoscript::is_silent(&e) { let e = e.clone(); tauri::async_runtime::spawn_blocking(move || autoscript::save_cache(std::path::Path::new(&video_path), &e)); }
        *st.autogen.lock() = Some((key.clone(), e));
    }
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, e)| *k == key && !e.old) else { return Err("need-audio".into()) };
    tauri::async_runtime::spawn_blocking(move || {
        if autoscript::is_silent(&env) { return AutoResult { silent: true, actions: 0, duration_ms: 0.0, points: vec![], note: String::new(), map: None }; }
        let (_, note, map) = autoscript::generate_with_note(&env, &params);
        AutoResult { silent: false, actions: 0, duration_ms: 0.0, points: vec![], note, map }
    }).await.map_err(err)
}

/// The kept sound analysis of a video (read before) – loaded for tuning. Returns the spectrum, or None if
/// the video has to be read (first time, or the file changed).
#[tauri::command]
pub(crate) async fn autogen_cached(key: String, video_path: String, st: State<'_, AppState>) -> R<Option<Vec<f64>>> {
    let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&video_path)))
        .await.map_err(err)?;
    Ok(env.filter(|e| !e.old).map(|e| {
        let db = autoscript::band_db(&e);
        *st.autogen.lock() = Some((key, e));
        db
    }))
}

/// 1.4.9 – the sound check before a script is made (user: "We need to have a sound analyzer that looks at the sound first and
/// recommends classic or pro. But if people already got pro, it just tells them either it's better that the slider is on the
/// left for pmvs or on the right for sex videos / dance videos"): how much of the video has a steady beat – the beat
/// analysis's tempo map (0 BPM = no steady beat there). None: the sound isn't read yet (the page reads it, then asks again).
#[derive(Serialize)]
pub(crate) struct SoundCheck { pub(crate) beat_share: f64, pub(crate) bpm: f64, pub(crate) seconds: f64, pub(crate) silent: bool, pub(crate) fill: f64, pub(crate) gap_db: f64 }
#[tauri::command]
pub(crate) async fn sound_check(key: String, video_path: String, st: State<'_, AppState>) -> R<Option<SoundCheck>> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        match tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)? {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Ok(None),
        }
    }
    let Some((k, env)) = st.autogen.lock().clone() else { return Ok(None) };
    if k != key { return Ok(None); }
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (beat_share, bpm, seconds, silent) = rhythm::beat_share(&env);
        let (fill, gap_db) = rhythm::sound_fill(&env);
        SoundCheck { beat_share, bpm, seconds, silent, fill, gap_db }
    }).await.map_err(err)?;
    Ok(Some(r))
}

#[derive(Serialize)]
pub(crate) struct AutoMapResult {
    pub(crate) note: String,
    pub(crate) map: Option<autoscript::SongMap>,
}

/// What "On the beat" understands about a video's music (the song map in the window) – for a steamyscript
/// saved earlier, from its kept sound analysis. Never changes the script that plays. None: the sound
/// wasn't kept (it shows after the first change).
#[tauri::command]
pub(crate) async fn autogen_map(key: String, video_path: String, params: autoscript::AutoParams, read: Option<f64>, st: State<'_, AppState>) -> R<Option<AutoMapResult>> {
    if autoscript::retired(&params) { return Ok(None); }
    // 1.6.0: made on another PC, so the sound was never read here – read it now (read = the video's seconds), keep it for next time
    if read.is_some() {
        return tauri::async_runtime::spawn_blocking(move || {
            let vp = std::path::Path::new(&video_path);
            let mut env = match autoscript::load_cache(vp).map_or_else(|| decode::envelope(&video_path, |_| {}), Ok) {
                Ok(e) => { if !autoscript::is_silent(&e) { autoscript::save_cache(vp, &e); } e }
                Err(_) => return None,
            };
            env.round = round::of(vp);
            let (_, note, map) = autoscript::generate_with_note(&env, &params);
            Some(AutoMapResult { note, map })
        }).await.map_err(err);
    }
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Ok(None),
        }
    }
    let g = st.autogen.lock().clone();
    let Some((k, env)) = g else { return Ok(None) };
    if k != key {
        return Ok(None);
    }
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (_, note, map) = autoscript::generate_with_note(&env, &params);
        AutoMapResult { note, map }
    }).await.map_err(err)?;
    Ok(Some(r))
}

/// A slider moved: rebuild from the kept audio curves (instant). Err = the audio has to be read first.
#[tauri::command]
pub(crate) async fn autogen_tune(key: String, params: autoscript::AutoParams, quiet: Option<bool>, st: State<'_, AppState>) -> R<AutoResult> {
    not_retired(&params)?;
    let points = {
        let g = st.autogen.lock();
        match g.as_ref() {
            // (1.95.1: a sound track with nothing on it says so here too, as in autogen_build)
            Some((k, env)) if *k == key && autoscript::is_silent(env) =>
                return Ok(AutoResult { silent: true, actions: 0, duration_ms: 0.0, points: vec![], note: String::new(), map: None }),
            Some((k, env)) if *k == key && !env.old => autoscript::generate_with_note(env, &params),
            _ => return Err("need-audio".into()),
        }
    };
    // (1.171.0) quiet: the queue's. The open clip's toy got the other toy's script while the screen showed yours
    Ok(apply_auto(&st, if quiet == Some(true) { "" } else { &key }, params.toy == "vibrate", points))
}

#[derive(Serialize)]
pub(crate) struct AutoSaved {
    pub(crate) path: String,
    pub(crate) place: String,
    /// what the file says about itself now (the version that made it)
    pub(crate) meta: serde_json::Value,
}

/// Save the steamyscript (first time: as a draft / next to the video; later: overwrite it).
#[tauri::command]
pub(crate) async fn autogen_save(key: String, video_path: String, name: String, mut params: autoscript::AutoParams,
                      existing: Option<String>, video_len: Option<f64>, update: Option<String>, app: AppHandle, st: State<'_, AppState>) -> R<AutoSaved> {
    not_retired(&params)?;
    // (1.80.0) a change that was still waiting to be saved never brings a deleted script back
    if existing.as_deref().or(update.as_deref()).is_some_and(|e| keeper::script_deleted(&st.data_dir, e)) {
        log::info!("[keeper] a late save of a deleted script was stopped"); return Err("This script was deleted, so the change wasn't saved.".into());
    }
    let (points, map, beat, music, full) = {
        let g = st.autogen.lock();
        match g.as_ref() {
            Some((k, env)) if *k == key => {
                let (p, _, m) = autoscript::generate_with_note(env, &params);
                // (TODO 181) the same from the music alone: what's missing there, only the picture put in
                let music = (autoscript::way_of(&params) == "classic" && params.toy != "stroke").then(|| {
                    let mut q = params.clone();
                    q.plain = ["ladder", "spikes", "finale", "stronger", "cuts", "pace", "every", "between", "wild"].iter().map(|s| s.to_string()).collect();
                    q.eyes = false; q.look = None; q.show = None;
                    autoscript::generate_with_note(env, &q).0
                });
                (p, m, crate::rhythm::beat_part(env, &params), music, env.full.clone())
            }
            _ => return Err("need-audio".into()),
        }
    };
    if points.len() < 2 {
        return Err("No beats found – nothing to save.".into());
    }
    params.engine_gen = autoscript::BEAT_GEN;   // which engine made it
    // the video's older steamyscripts of this version (a new one made for it) – they go once the new one is saved.
    let slot = "vibrate";
    // (1.24.0) an update takes the place of exactly the one it was made from
    let update = update.filter(|u| st.db.clip_autos(&key).iter().any(|(_, p)| p.eq_ignore_ascii_case(u)));
    let older: Vec<String> = if let Some(u) = &update { vec![u.clone()] } else { st.db.autos(&key).into_iter().filter(|(k, _)| *k == slot).map(|(_, p)| p).collect() };
    let vref = autoscript::VideoRef::of(std::path::Path::new(&video_path), video_len.unwrap_or(0.0));
    // (1.4.3) the song's parts go in as chapters – OFS, OFS-SE and other editors show them; and the length
    let extra = autoscript::Extra {
        chapters: map.map(|m| m.sections.iter().map(|(k, a, b)| (autoscript::part_name(k), *a, *b)).collect()).unwrap_or_default(),
        duration: if vref.length > 0.0 { vref.length } else { points.last().map(|p| p.0 / 1000.0).unwrap_or(0.0) },
        first: None,   // (save_auto knows)
        update: update.clone(),
        beat,
        music,
        // (TODO 182) the video's fingerprint: its length, its size and its sound, no names
        print: Some(crate::sfile::print_of(&full, if vref.length > 0.0 { vref.length } else { full.len() as f64 / 100.0 }, vref.size)),
    };
    // (1.63.2) what the file had before: the log says which settings changed (the user: "Yes, add it" – clip 11 came back
    // with Follow the sound, Detail 0 and Claps 0, and nothing said who or what had changed them)
    let before = existing.as_deref().and_then(|e| autoscript::read_params(std::path::Path::new(e)));
    let (path, place) = library::save_auto(&video_path, &name, &points, &params, existing, &st.db, &vref, &extra).await.map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    keeper::saved(&st.data_dir, &key, &path);
    if let Some(b) = before {
        let file = crate::report::shy(&path);   // (D17)
        let ch = autoscript::changed_settings(&b, &params);
        if ch.is_empty() { log::info!("[auto] saved again, same settings · {file}"); } else { log::info!("[auto] saved with changed settings · {file}: {}", ch.join(", ")); }
    }
    // only older versions, never the one just saved – to steamytoy's "deleted steamyscripts", never for good
    // (1.68.0) and only drafts: an exported one lies in your folders and stays
    // (1.81.0) a new version never takes an older one away, (1.213.0) and an update doesn't either: every version stays
    for old in older.iter().filter(|o| !autoscript::drafts_on() && !o.eq_ignore_ascii_case(&path) && library::draft_place(std::path::Path::new(o))) {
        match library::delete_auto(std::path::Path::new(old), &store::data_dir().join("deleted steamyscripts")).await {
            Ok(w) => log::info!("[auto] older steamyscript removed ({w}): {}", crate::report::shy(&old)),
            Err(e) => log::warn!("[auto] couldn't remove an older steamyscript {}: {}", crate::report::shy(&old), crate::report::clean(&e.to_string(), &[])),
        }
    }
    let meta = std::fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str(&s).ok()).map(|v| crate::looks::meta(engine::meta_of(&v), &path)).unwrap_or_default();
    Ok(AutoSaved { path, place, meta })
}
