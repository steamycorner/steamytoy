// 1.67.0: the commands of 03 steamygen: the player, the steamyscripts, Pro's model, hand-made steamyscripts (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ player

/// (1.117.7) the sound of this video the window can't play: "ac3" … or ""
#[tauri::command]
pub(crate) async fn video_sound(path: String) -> R<String> {
    let Some(ff) = ffmpeg::find(&store::data_dir()) else { return Ok(String::new()) };
    tauri::async_runtime::spawn_blocking(move || soundfix::check(&ff, std::path::Path::new(&path))).await.map_err(err)
}

#[derive(Serialize)]
pub(crate) struct Opened {
    pub(crate) info: library::VideoInfo,
    pub(crate) script: Option<ScriptInfo>,
    pub(crate) settings: VideoSettings,
    /// (1.151.5) its last script was deleted: the window forgets the feel it kept too
    pub(crate) cleared: bool,
    pub(crate) error: Option<String>,
    pub(crate) fav: bool,
    /// set for auto-generated scripts: the sliders they were made with
    pub(crate) auto: Option<autoscript::AutoParams>,
    /// the steamyscript version that is playing: "vibrate" | "stroke" | "any" ("" = not a steamyscript)
    pub(crate) auto_kind: String,
    /// every saved steamyscript version of this video
    pub(crate) auto_versions: Vec<String>,
    /// the video's own (human-made) funscript, if it has one – also while its steamyscript plays
    pub(crate) real_path: Option<String>,
    /// what plays when both exist: "steamy" or "" (the funscript) – 1.3.18 also "classic" / "pro"
    pub(crate) choice: String,
    /// 1.3.18 – the quick swap: what plays ("fun" | "classic" | "pro" | "") and what could ("fun", "classic", "pro")
    pub(crate) playing: String,
    pub(crate) alts: Vec<String>,
}
#[derive(Serialize)]
pub(crate) struct ScriptInfo {
    pub(crate) path: String,
    pub(crate) actions: usize,
    pub(crate) duration_ms: f64,
    pub(crate) points: Vec<(f64, f64)>,
    /// 1.4.3 – the file's own chapters (name, start s, end s) and bookmarks (name, s) – a scripter's parts
    pub(crate) chapters: Vec<(String, f64, f64)>,
    pub(crate) bookmarks: Vec<(String, f64)>,
    /// 1.4.4 – what it says about itself (title, creator, tags, performers …), and whether it's made for vibrators (.vib)
    pub(crate) meta: serde_json::Value,
    pub(crate) vib: bool,
    /// (1.127.0, TODO 140) "steamyscript" / "funscript" – the hint which one plays – and steamytoy's own part of a steamyscript
    /// (toy, way, hits, parts, made, motors, safety; Null for a funscript)
    pub(crate) form: String,
    pub(crate) steamy: serde_json::Value,
}
pub(crate) fn script_info(path: &str, fs: &Funscript) -> ScriptInfo {
    let v = sfile::read(std::path::Path::new(path));
    let (chapters, bookmarks) = v.as_ref().map(engine::chapters_of).unwrap_or_default();
    let meta = crate::looks::meta(v.as_ref().map(engine::meta_of).unwrap_or(serde_json::Value::Null), path);
    ScriptInfo { path: path.into(), actions: fs.actions.len(), duration_ms: fs.duration_ms(), points: fs.actions.clone(), chapters, bookmarks, meta,
        form: if crate::sfile::is_steamy_name(path) { "steamyscript" } else { "funscript" }.into(),
        steamy: v.as_ref().map(|x| x["steamy"].clone()).unwrap_or(serde_json::Value::Null),
                 vib: made_for_vib(path) }   // (1.66.4: a handmade Clip.funscript made for vibrators too, not only the .vib name)
}

/// A steamyscript made for vibrators? (its settings say so, else its name) – a stroker doesn't play it
pub(crate) fn made_for_vib(path: &str) -> bool {
    let p = std::path::Path::new(path);
    vib_in(p, crate::sfile::read(p).as_ref())
}
/// (1.180.0, TODO 231) … from a file that's already read (None: it can't be read): it was opened three times for this
pub(crate) fn vib_in(p: &std::path::Path, v: Option<&serde_json::Value>) -> bool {
    match v.and_then(|v| autoscript::params_in(v, p)).map(|a| a.toy) {
        Some(t) if t == "vibrate" || t == "stroke" => t == "vibrate",
        // (1.19.0: "Clip.vib.funscript" too – a stroker never plays levels as positions)
        // (1.127.0) a steamyscript (or a Fix's card) says it inside
        _ if v.and_then(crate::sfile::toy_inside).is_some() => v.and_then(crate::sfile::toy_inside) == Some("vibrate"),
        _ => {
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            match autoscript::parse_name(stem).1 {
                Some(k) => k == "vibrate",
                None => vib_tail(stem).is_some() || v.is_some_and(|v| handmade_in(v, folder_hint(p))),
            }
        }
    }
}

/// 1.66.4 – a handmade Clip.funscript can be made for vibrators too (the user: "i know for a fact that this clip is made fr vib",
/// CLIP 193). Measured on the lab's 90 handmade scripts (6 for vibrators, 84 for strokers): the maker says so in the file
/// ("Made for Lovense Gush", tags "lovense"), or every hit goes up to at most half and back to 0 – a stroker that only ever
/// moves half its length doesn't happen; for a vibrator that's "hits at 50 %". All 6 found, none of the 84 strokers.
/// 1.66.18 (the user: "something is really wrong how it ready the script type", CLIP 195): the file's own tail first – Clip.vib.funscript,
/// Clip.vib2.funscript … are vibrator scripts ("vib", "vib2"); None for the plain Clip.funscript
pub(crate) fn vib_tail(stem: &str) -> Option<String> {
    let low = stem.to_lowercase(); let t = low.rsplit_once('.')?.1;
    (t.starts_with("vib") && t[3..].chars().all(|c| c.is_ascii_digit())).then(|| t.to_string())
}
/// the lab's sorting as a hint for a plain funscript whose maker says nothing: a folder "FOR STROKERS" / "FOR VIBRATORS" on the way
pub(crate) fn folder_hint(p: &std::path::Path) -> Option<bool> {
    let low = p.parent()?.to_string_lossy().to_lowercase();
    if low.contains("for vibrators") { Some(true) } else if low.contains("for strokers") { Some(false) } else { None }
}
#[cfg(test)]
pub(crate) fn handmade_vib(text: &str, hint: Option<bool>) -> bool {
    serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')).is_ok_and(|v| handmade_in(&v, hint))
}
pub(crate) fn handmade_in(v: &serde_json::Value, hint: Option<bool>) -> bool {
    let meta = v.get("metadata").map(|m| m.to_string().to_lowercase()).unwrap_or_default();
    let says_stroker = ["stroker", "handy", "keon", "osr2", "sr6", "solace"].iter().any(|w| meta.contains(w));
    if !says_stroker && ["vibrat", "gush", "lush", "hush", "vibe"].iter().any(|w| meta.contains(w))
        || (!says_stroker && meta.contains("lovense")) { return true; }
    if says_stroker { return false; }
    if let Some(h) = hint { return h; }   // (1.66.18: where the maker says nothing, the folder it's sorted in)
    let acts = v.get("actions").and_then(|a| a.as_array()).filter(|a| !a.is_empty())
        .or_else(|| v.get("axes")?.as_array()?.first()?.get("actions")?.as_array());
    let Some(acts) = acts else { return false };
    let mut pts: Vec<(f64, f64)> = acts.iter().filter_map(|a| Some((a.get("at")?.as_f64()?, a.get("pos")?.as_f64()?))).collect();
    if pts.len() < 50 { return false; }
    pts.sort_by(|a, b| a.0.total_cmp(&b.0));
    let p: Vec<f64> = pts.iter().map(|x| x.1).collect();
    let n = p.len();
    let med = |mut v: Vec<f64>| -> f64 { if v.is_empty() { return 0.0; } v.sort_by(f64::total_cmp); v[v.len() / 2] };
    let (mut tops, mut bots, mut turns) = (vec![], vec![], 0usize);
    for i in 1..n - 1 {
        if (p[i] - p[i - 1]) * (p[i + 1] - p[i]) < 0.0 { turns += 1; }
        if p[i] > p[i - 1] && p[i] >= p[i + 1] { tops.push(p[i]); }
        if p[i] < p[i - 1] && p[i] <= p[i + 1] { bots.push(p[i]); }
    }
    let step = med((1..n).map(|i| (p[i] - p[i - 1]).abs()).collect());
    let (top, bot) = (med(tops), med(bots));
    top <= 50.0 && bot <= 5.0 && step >= 25.0 && turns as f64 / n as f64 >= 0.9
}

pub(crate) fn load_script(path: &str, key: &str, st: &AppState) -> (Option<ScriptInfo>, VideoSettings, Option<String>) {
    let vs = effective_settings(st, key);
    st.engine.set_open(key);
    match Funscript::load(path) {
        Ok(fs) => {
            // (TODO 181) a steamyscript with a mix plays the mix
            let fs = match crate::sfile::played(std::path::Path::new(path)) { Some(a) if a.len() >= 2 => Funscript::from_actions(a), _ => fs };
            let info = script_info(path, &fs);
            st.engine.player_load(fs, vs.clone(), made_for_vib(path));
            (Some(info), vs, None)
        }
        Err(e) => {
            st.engine.player_close();
            (None, vs, Some(format!("Couldn't read the funscript: {e}")))
        }
    }
}

/// The saved steamyscript versions of a video (from the library, or found next to the file).
pub(crate) fn auto_versions(st: &AppState, info: &library::VideoInfo) -> Vec<(String, String)> {
    let known: Vec<(String, String)> = st.db.clip_autos(&info.key);
    let video = std::path::Path::new(&info.video_path);
    let not = |s: &std::path::Path| library::anothers(&st.db, video, s);   // (bug hunt B16)
    let known: Vec<(String, String)> = known.into_iter().filter(|x| !not(std::path::Path::new(&x.1))).collect();
    let mut files = library::autos_for_file_but(video, &not);
    // (1.90.0) what lies beside the same video in another folder counts too
    for t in st.db.twins(&info.key).iter().filter(|t| t.key != info.key && t.source == "folder") { files.extend(library::autos_for_file_but(std::path::Path::new(&t.path), &not)); }
    all_versions(known, files)
}
/// (1.18.0) a video outside the library's folders is cleaned out of its list, its versions with it – the next one saved was
/// then the only one known. What lies next to the video counts too.
pub(crate) fn all_versions(mut known: Vec<(String, String)>, files: Vec<(String, String)>) -> Vec<(String, String)> {
    for f in files { if !known.iter().any(|k| k.0 == f.0) { known.push(f); } }
    known.sort_by_key(|(k, _)| (autoscript::KINDS.iter().position(|x| *x == autoscript::kind_of_slot(k)).unwrap_or(9), autoscript::way_rank(k)));
    known
}
#[cfg(test)]
mod versions_tests {
    #[test]
    fn forgotten_versions_come_back() {
        let v = |a: &[(&str, &str)]| a.iter().map(|(k, p)| (k.to_string(), p.to_string())).collect::<Vec<_>>();
        let all = super::all_versions(v(&[("stroke+joi", "new"), ("vibrate+pro", "kept")]), v(&[("vibrate+joi", "old"), ("vibrate+pro", "other")]));
        assert_eq!(all.len(), 3);
        assert_eq!(super::autoscript::pick_version(&all, "vibrate+joi").unwrap().1, "old");
        assert_eq!(super::autoscript::pick_version(&all, "vibrate+pro").unwrap().1, "kept");
    }
}

/// 1.3.18 – the quick swap above the sidebar: what can play for this video and this toy – its own funscript ("fun"),
/// a Classic steamyscript ("classic"), a steamyproscript ("pro"). Only versions for this toy (or for any toy) count:
/// a vibrator's version on a stroker isn't offered here.
pub(crate) fn script_alts(versions: &[(String, String)], real: bool, kind: &str) -> Vec<String> {
    let has = |way: &str| versions.iter().any(|v| autoscript::way_of_slot(&v.0) == way && { let k = autoscript::kind_of_slot(&v.0); k == kind || k == "any" });
    let mut a = vec![];
    if real { a.push("fun".to_string()); }
    for w in ["classic", "pro", "joi"] { if has(w) { a.push(w.to_string()); } }
    a
}
/// the versions there are ("vibrate", "stroke+pro" …), each once – what steamygen's switch knows (1.7.0: with the +pro)
pub(crate) fn slots_of(versions: &[(String, String)]) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for v in versions { if !out.contains(&v.0) { out.push(v.0.clone()); } }
    out
}
/// a remembered choice → what to ask pick_version for
pub(crate) fn want_for(kind: &str, choice: &str) -> String {
    match choice { "pro" | "classic" | "joi" | "hero" => format!("{kind}+{choice}"), _ => kind.to_string() }
}
/// (1.115.0, TODO 132) a cockhero's beat bar for a steamyheroscript; since 1.116.0 (TODO 133) read only inside the dot the user
/// placed on the ring: kept per video and dot in `data\seen\<key>.<dot>[.<from>-<len>].bar3.json` (bar2 since 1.116.3: the exact reader; bar3 since 1.117.0: only where the ring is, a part per dot; older reads are read again) (`bar-progress` = how far, in s of video).
/// None = no beats inside that dot
#[tauri::command]
pub(crate) async fn hero_bar(key: String, video_path: String, spot: crate::bar::Spot, from: Option<f64>, len: Option<f64>, app: AppHandle) -> R<Option<crate::bar::Bar>> {
    // (1.213.1: bar14 = a stretch where the picture slid more clearly than the dots)
    // (1.117.0: bar3 = no beats where the ring isn't, one part of the video per dot: from, how long; 1.117.3: bar4 = the fairer no-bar rule; 1.118.1: bar6 = beats on a stretch's edge; 1.118.2: bar7 = a filled ring's first frame; 1.144.0: bar8 = Hero learns the dot; 1.150.5: bar9 = the video's exact frame rate, bars drawn on every other frame, waves; 1.151.0: bar10 = the bar unrolled as a tape, every dot on it that looks like this video's dot; 1.151.6: bar11 = dots in several colours; 1.160.1: bar12 = a dot never melts with its fast neighbours; 1.191.1: bar13 = dots that switch sides)
    let from = from.unwrap_or(0.0).max(0.0);
    let part = if from > 0.0 || len.is_some() { format!(".{:.0}-{:.0}", from, len.unwrap_or(0.0)) } else { String::new() };
    let keep = store::data_dir().join("seen").join(format!("{}.{:.0}-{:.0}-{:.0}{part}{lane}.bar14.json", key.replace(['/', '\\', ':'], "_"), spot.x * 1000.0, spot.y * 1000.0, spot.size * 1000.0, lane = spot.lane.map_or(String::new(), |(a, b)| format!(".lane{:.0}-{:.0}", a * 1000.0, b * 1000.0))));
    crate::gpu::fresh(&store::data_dir(), &key, &video_path);   // (bug hunt B20)
    if let Some(b) = std::fs::read_to_string(&keep).ok().and_then(|t| serde_json::from_str::<Option<crate::bar::Bar>>(&t).ok()) { return Ok(b); }
    let ff = ffmpeg::find(&store::data_dir()).ok_or("FFmpeg isn't there yet")?;
    let b = tauri::async_runtime::spawn_blocking(move || crate::bar::read(&ff, std::path::Path::new(&video_path), spot, from, len, |s| { let _ = app.emit("bar-progress", s); })).await.map_err(err)?;
    // (only a bar that was found is kept: "none" gets another look next time)
    if b.is_some() { let _ = std::fs::create_dir_all(keep.parent().unwrap()); let _ = std::fs::write(&keep, serde_json::to_string(&b).unwrap_or_default()); }
    log::info!("[hero] beat bar: {}", b.as_ref().map(|b| format!("{} beats, {} rests", b.beats.len(), b.rests.len())).unwrap_or("none".into()));
    Ok(b)
}
pub(crate) fn playing_of(slot: &str) -> String { autoscript::way_of_slot(slot).into() }
/// 1.66.7 – the order without a pick: "pro" when there's a steamyproscript for this toy (or one without a kind), then "classic";
/// "" = the funscript (steamyjoiscripts only when picked)
pub(crate) fn first_by_order(versions: &[(String, String)], toy: &str) -> String {
    let fits = |s: &str| { let k = autoscript::kind_of_slot(s); k == toy || k == "any" };
    for way in ["pro", "hero", "classic"] { if versions.iter().any(|v| fits(&v.0) && autoscript::way_of_slot(&v.0) == way) { return way.into(); } }
    String::new()
}

/// The script you picked for a clip, in every folder it's in (1.90.0)
pub(crate) fn set_choice(db: &Db, key: &str, play: &str) -> R<()> { db.twin_keys(key).iter().try_for_each(|k| db.set_script_choice(k, play)).map_err(err) }

/// Is the video's script one of steamytoy's steamyscripts (and not a real funscript)?
pub(crate) fn is_auto_path(p: &str) -> bool {
    let path = std::path::Path::new(p);
    path.file_stem().and_then(|s| s.to_str()).map(|s| autoscript::parse_name(s).1.is_some()).unwrap_or(false)
        || autoscript::read_params(path).is_some()
}

/// Which script of a video plays (open_video and the lists of 1.81.0 ask the same one): `info.script_path` gets it
pub(crate) struct Picked { pub(crate) versions: Vec<(String, String)>, pub(crate) auto_kind: String, pub(crate) real_path: Option<String>, pub(crate) choice: String, pub(crate) playing: String, pub(crate) toy: String }
pub(crate) fn pick_script(st: &AppState, info: &mut library::VideoInfo, kind: Option<&str>) -> Picked {
    // 1.4.4 – a script made for vibrators (Clip.vib.funscript – MultiFunPlayer's V0 name) plays on a vibrator instead of the
    // stroke turned into vibration; a stroker keeps the stroke script
    if kind.unwrap_or("vibrate") == "vibrate" {
        let places: Vec<PathBuf> = std::iter::once(PathBuf::from(&info.video_path)).chain(st.db.twins(&info.key).into_iter().map(|t| PathBuf::from(t.path))).collect();
        // it's the video's own script for this toy (a real one – the Classic / Pro choice below still picks a steamyscript
        // when you chose one for this video)
        if let Some(vib) = places.iter().map(|v| v.with_extension("vib.funscript")).find(|v| v.is_file() && !autoscript::is_ours(v)) { info.script_path = Some(vib.to_string_lossy().into_owned()); }
    }
    // 1.25.0 – what steamyfix made of its funscript for this kind of toy
    if info.script_path.as_deref().is_some_and(|p| !is_auto_path(p)) {
        let to = if kind == Some("stroke") { "stroke" } else { "vibrate" };
        if let Some(p) = st.db.twin_keys(&info.key).iter().find_map(|k| fix::own(k, to).filter(|p| !fix::held(p))) { info.script_path = Some(p.to_string_lossy().into_owned()); }
        // (1.99.2) exported: the newest one beside the video, also "Clip (2).funscript". The handmade one came back before
        else if let Some(p) = std::iter::once(PathBuf::from(&info.video_path)).chain(st.db.twins(&info.key).into_iter().map(|t| PathBuf::from(t.path))).find_map(|v| fix::beside(&v, to).into_iter().next()) { info.script_path = Some(p.to_string_lossy().into_owned()); }
    }
    // steamyscripts come in two versions: play the one made for the toy. A video's own funscript wins –
    // unless you picked its steamyscript for this video (both can exist)
    let versions = auto_versions(st, info);
    let mut auto_kind = String::new();
    // (1.3.3) a steamyscript that's gone (deleted, moved to the trash) isn't this video's script any more – it opens
    // without one, so a new one can be made (it ended in an error before)
    if info.script_path.as_deref().is_some_and(|p| is_auto_path(p) && !std::path::Path::new(p).is_file()) { info.script_path = None; }
    let real = info.script_path.as_deref().map(|p| !is_auto_path(p)).unwrap_or(false);
    let real_path = if real { info.script_path.clone() } else { None };
    let toy = kind.unwrap_or("vibrate").to_string();
    // (1.3.18) the choice also counts without a funscript: Classic or Pro, when both exist
    let choice = if !versions.is_empty() { st.db.twin_keys(&info.key).iter().map(|k| st.db.script_choice(k)).find(|c| !c.is_empty()).unwrap_or_default() } else { String::new() };
    let mut playing = if real { "fun".to_string() } else { String::new() };
    // 1.66.7 (the user: "pro > beat > fix > fun with pro being the highest, but people can click on the top right in gen and change it
    // and it is saved"): without a pick, a steamyproscript for this toy plays first, then a steamybeatscript, then the funscript (its
    // steamyfixscript already took its place above). "fun" = you picked the funscript.
    let pick: Option<String> = if choice == "fun" && real { None }
        else if !choice.is_empty() && choice != "fun" { Some(choice.clone()) }
        else if !real { Some(String::new()) }
        else { Some(first_by_order(&versions, &toy)).filter(|c| !c.is_empty()) };
    if let Some(pick) = pick {
        if let Some((k, p)) = autoscript::pick_version(&versions, &want_for(&toy, &pick)) {
            info.script_path = Some(p.clone());
            auto_kind = autoscript::kind_of_slot(k).to_string();
            playing = playing_of(k);
        }
    }
    Picked { versions, auto_kind, real_path, choice, playing, toy }
}

/// (bug hunt F28) the number of the newest open the window asked for
static OPEN_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// Is the open numbered `seq` still the newest one? (None = a caller that doesn't count)
pub(crate) fn newest_open(seq: Option<u64>, newest: u64) -> bool { seq.is_none_or(|s| s >= newest) }

#[tauri::command]
pub(crate) async fn open_video(id: Option<i64>, path: Option<String>, kind: Option<String>, seq: Option<u64>, app: AppHandle, st: State<'_, AppState>) -> R<Opened> {
    if let Some(s) = seq { OPEN_SEQ.fetch_max(s, std::sync::atomic::Ordering::SeqCst); }
    let mut info = match (id, path) {
        (Some(id), _) => {
            let row = st.db.get(id).map_err(err)?.ok_or("video not in the library anymore")?;
            library::resolve(&row.video_path, &st.db).await
        }
        (None, Some(p)) => library::resolve(&p, &st.db).await,
        _ => return Err("nothing to open".into()),
    };
    // (bug hunt F28) finding the file can take long (a sleeping drive). If another video was asked for meanwhile, this one
    // must not take the player and the toy over when it finally answers
    let late = || !newest_open(seq, OPEN_SEQ.load(std::sync::atomic::Ordering::SeqCst));
    if late() { return Err("another video was opened meanwhile".into()); }
    let _ = app.asset_protocol_scope().allow_file(&info.video_path);
    let Picked { versions, auto_kind, real_path, choice, playing, toy } = pick_script(&st, &mut info, kind.as_deref());
    let mut auto_kind = auto_kind;
    let real = real_path.is_some();
    if let Some(p) = info.script_path.as_deref().filter(|p| is_auto_path(p)) { let _ = app.asset_protocol_scope().allow_file(p); }
    let alts = script_alts(&versions, real, &toy);
    // (bug hunt B19) picking the script can take long too: asked once more, and two opens never cross here. Before, the older one could
    // take the player last, and the newer clip on the screen played without the toy
    static ONE: parking_lot::Mutex<()> = parking_lot::Mutex::new(());
    let one = ONE.lock();
    if late() { return Err("another video was opened meanwhile".into()); }
    let (script, settings, error) = match &info.script_path {
        Some(sp) => load_script(sp, &info.key, &st),
        None => {
            st.engine.set_open(&info.key);
            st.engine.player_close();
            (None, effective_settings(&st, &info.key), None)
        }
    };
    drop(one);
    if let Some(id) = info.id {
        let _ = st.db.mark_played(id);
    }
    let fav = st.db.twin_keys(&info.key).iter().any(|k| st.db.is_fav(k));
    let auto = info.script_path.as_ref().and_then(|p| autoscript::read_params(std::path::Path::new(p)));
    if auto.is_some() && auto_kind.is_empty() {
        auto_kind = "any".into();
    }
    log_play("open", info.script_path.as_deref(), auto.as_ref(), &choice, versions.len());
    let auto_versions = slots_of(&versions);
    let cleared = keeper::cleared(&st.db, &st.data_dir, &info.key);
    Ok(Opened { info, script, settings, cleared, error, fav, auto, auto_kind, auto_versions, real_path, choice, playing, alts })
}

/// The log says which script plays (1.0.5, user: "Make sure to know what type of script it is in the logs"):
/// "[play] open: steamyproscript (gen, vibe, engine 1) · choice steamy · 2 versions · <file>" / "funscript"
pub(crate) fn log_play(how: &str, path: Option<&str>, auto: Option<&autoscript::AutoParams>, choice: &str, versions: usize) {
    let what = match (path, auto) {
        (None, _) => "no script".to_string(),
        (Some(_), None) => "funscript".to_string(),
        (Some(_), Some(a)) => {
            let eng = if a.engine.is_empty() { "beat" } else { a.engine.as_str() };
            format!("{} ({eng}, {}, engine {})", autoscript::way_word(autoscript::way_of(a)), if a.toy.is_empty() { "any toy" } else { a.toy.as_str() }, a.engine_gen)
        }
    };
    let file = path.map(crate::report::shy).unwrap_or_default();   // (D17: no names in the log)
    log::info!("[play] {how}: {what} · choice {} · {versions} steamyscript version(s) · {file}", if choice.is_empty() { "–" } else { choice });
}

/// A video with its own funscript AND a steamyscript: play the other one (and remember it for this video).
/// choice "steamy" = the steamyscript version for the toy, "" = the funscript.
/// (1.64.0) one kept copy of a steamyscript ("Keep both"), for the script list's small rows
#[derive(Serialize)]
pub(crate) struct ScriptCopy { pub(crate) path: String, pub(crate) way: String, pub(crate) kind: String, pub(crate) label: String, pub(crate) made: String, pub(crate) secs: f64, pub(crate) main: bool }
/// (1.64.0, the user: "Let me pick copies" → A) every steamyscript of the video with the copies "Keep both" left next to it,
/// newest first per kind; `main` = the one the library plays for that kind
#[tauri::command]
pub(crate) async fn script_copies(key: String, st: State<'_, AppState>) -> R<Vec<ScriptCopy>> {
    let mut out = vec![];
    for (slot, main) in st.db.clip_autos(&key) {
        let (kind, way) = (autoscript::kind_of_slot(&slot).to_string(), autoscript::way_of_slot(&slot).to_string());
        let mut l: Vec<ScriptCopy> = library::copies_of(&main).into_iter().map(|(p, label)| {
            let path = std::path::Path::new(&p);
            let secs = std::fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0.0, |d| d.as_secs_f64());
            let made = autoscript::read_card(path).and_then(|c| c["made"].as_str().map(String::from)).unwrap_or_default();
            ScriptCopy { main: p == main, path: p, way: way.clone(), kind: kind.clone(), label, made, secs }
        }).collect();
        l.sort_by(|a, b| b.secs.total_cmp(&a.secs));
        out.extend(l);
    }
    Ok(out)
}
/// (1.64.0) play a kept copy: it becomes the one the library knows for its kind (the one there stays as a copy, nothing moves)
#[tauri::command]
pub(crate) async fn script_copy_use(key: String, path: String, st: State<'_, AppState>) -> R<()> {
    let main = st.db.clip_autos(&key).into_iter().find(|(_, m)| library::copies_of(m).iter().any(|(p, _)| *p == path)).ok_or("That copy isn't one of this video's steamyscripts.")?;
    st.db.add_auto(&key, autoscript::kind_of_slot(&main.0), &path).map_err(err)?;
    log::info!("[auto] plays a kept copy now: {}", crate::report::shy(&path));
    Ok(())
}
/// (1.64.0) delete a kept copy – never the one that plays (1.76.4: for good)
#[tauri::command]
pub(crate) async fn script_copy_delete(key: String, path: String, st: State<'_, AppState>) -> R<String> {
    let autos = st.db.clip_autos(&key);
    if autos.iter().any(|(_, m)| m.eq_ignore_ascii_case(&path)) { return Err("That's the one that plays – pick another copy first.".into()); }
    if !autos.iter().any(|(_, m)| library::copies_of(m).iter().any(|(p, _)| *p == path)) { return Err("That copy isn't one of this video's steamyscripts.".into()); }
    let g = keeper::remove(&st.db, &st.data_dir, &key, std::path::Path::new(&path), keeper::May::Auto, false).await?;
    log::info!("[auto] kept copy removed ({}): {}", g.how, crate::report::shy(&path));
    Ok(g.how)
}
/// (1.65.0, the user: "when you have saved for vibrators once you can either overwrite the current one or make a copy") the
/// fixed version that plays for this toy kind and the copies "Save as a copy" kept, for the script list's small rows
#[tauri::command]
pub(crate) async fn fix_copies(key: String, video_path: String, to: String) -> R<Vec<ScriptCopy>> {
    let Some(main) = fix::main_path(&key, std::path::Path::new(&video_path), &to) else { return Ok(vec![]) };
    let when = |p: &std::path::Path| fix::card(p).and_then(|c| c["made"].as_f64()).unwrap_or_else(||
        std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0.0, |d| d.as_secs_f64()));
    let one = |p: &std::path::Path, label: String, main: bool| ScriptCopy { path: p.to_string_lossy().into_owned(), way: "fix".into(), kind: to.clone(), label, made: String::new(), secs: when(p), main };
    let mut out = vec![one(&main, String::new(), true)];
    out.extend(fix::copies(&key, &to).into_iter().rev().map(|(p, n)| one(&p, n.to_string(), false)));
    Ok(out)
}
/// (1.65.0) play a copy of the fixed version: it and the one that plays swap what's in them
#[tauri::command]
pub(crate) async fn fix_copy_use(key: String, video_path: String, to: String, path: String) -> R<()> {
    let main = fix::main_path(&key, std::path::Path::new(&video_path), &to).ok_or("This video has no fixed version for this toy.")?;
    let (copy, _) = fix::copies(&key, &to).into_iter().find(|(p, _)| p.to_string_lossy().eq_ignore_ascii_case(&path)).ok_or("That copy isn't one of this video's.")?;
    fix::swap(&main, &copy).map_err(|e| format!("Couldn't switch: {e}"))?;
    log::info!("[fix] plays a kept copy now (swapped with {})", crate::report::shy(&copy));
    Ok(())
}
/// (1.65.0) delete a copy of the fixed version – never the one that plays (1.76.4: for good)
#[tauri::command]
pub(crate) async fn fix_copy_delete(key: String, to: String, path: String, st: State<'_, AppState>) -> R<()> {
    let (copy, _) = fix::copies(&key, &to).into_iter().find(|(p, _)| p.to_string_lossy().eq_ignore_ascii_case(&path)).ok_or("That's the one that plays – pick another copy first.")?;
    keeper::remove(&st.db, &st.data_dir, &key, &copy, keeper::May::Own, false).await?;
    log::info!("[fix] kept copy removed: {}", crate::report::shy(&path));
    Ok(())
}

#[tauri::command]
pub(crate) async fn script_choose(key: String, video_path: String, real_path: Option<String>, choice: String, kind: String, app: AppHandle,
                       st: State<'_, AppState>) -> R<AutoSwitched> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    // (1.3.18) "" = the funscript, "steamy" = the newer steamyscript, "classic" / "pro" = that one (the quick swap)
    let (path, auto_kind, playing) = if choice.is_empty() {
        (real_path.clone().ok_or("this video has no funscript of its own")?, String::new(), "fun".to_string())
    } else {
        let (k, p) = autoscript::pick_version(&versions, &want_for(&kind, &choice)).cloned().ok_or("this video has no steamyscript yet")?;
        (p, autoscript::kind_of_slot(&k).to_string(), playing_of(&k))
    };
    // (1.66.7: picking the funscript is kept too – "fun" – since without a pick a steamyscript plays first now)
    let keep = if matches!(choice.as_str(), "steamy" | "classic" | "pro" | "joi") { choice.as_str() } else if versions.is_empty() { "" } else { "fun" };
    set_choice(&st.db, &key, keep)?;
    let fs = Funscript::load(&path).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&path);
    let script = script_info(&path, &fs);
    st.engine.put_script(&key, fs, || effective_settings(&st, &key), made_for_vib(&path));
    let auto = if !choice.is_empty() { autoscript::read_params(std::path::Path::new(&path)) } else { None };
    log_play("chosen", Some(&path), auto.as_ref(), &choice, versions.len());
    let alts = script_alts(&versions, real_path.is_some(), &kind);
    Ok(AutoSwitched { script, auto, auto_kind, auto_versions: slots_of(&versions), playing, alts })
}

#[derive(Serialize)]
pub(crate) struct Filled {
    pub(crate) script: ScriptInfo,
    /// the filled parts (start s, end s)
    pub(crate) gaps: Vec<(f64, f64)>,
}

/// Keep the sound curves of a video (read by the window) without making a script – for filling a funscript's
/// silent parts. They're also kept on disk like for a steamyscript.
#[tauri::command]
pub(crate) async fn autogen_keep(key: String, mut env: autoscript::Envelope, video_path: String, st: State<'_, AppState>) -> R<()> {
    let e = env.clone();
    env.round = tauri::async_runtime::spawn_blocking(move || { let vp = std::path::Path::new(&video_path); autoscript::save_cache(vp, &e); round::of(vp) }).await.map_err(err)?;
    *st.autogen.lock() = Some((key, env));
    Ok(())
}

/// Fill the long silent parts of the video's own funscript from the music (Beat, softer) and
/// play that. Err "need-audio": the video's sound has to be read first.
#[tauri::command]
pub(crate) async fn fill_gaps(key: String, video_path: String, real_path: String, params: autoscript::AutoParams, gap_secs: f64,
                   st: State<'_, AppState>) -> R<Filled> {
    let have = st.autogen.lock().as_ref().map(|(k, _)| *k == key).unwrap_or(false);
    if !have {
        let vp = video_path.clone();
        let env = tauri::async_runtime::spawn_blocking(move || autoscript::load_cache(std::path::Path::new(&vp))).await.map_err(err)?;
        match env {
            Some(e) => *st.autogen.lock() = Some((key.clone(), e)),
            None => return Err("need-audio".into()),
        }
    }
    let real = Funscript::load(&real_path).map_err(err)?;
    let Some((_, env)) = st.autogen.lock().clone().filter(|(k, _)| *k == key) else { return Err("need-audio".into()) };
    if params.toy == "stroke" && !params.stroke2 { return Err("stroker".into()); }   // (1.168.0: a stroker's Beat fills them too)
    let actions = real.actions.clone();
    let (merged, gaps) = tauri::async_runtime::spawn_blocking(move || {
        let (made, _, _) = autoscript::generate_with_note(&env, &params);
        autoscript::fill_gaps(&actions, &made, gap_secs.max(3.0) * 1000.0, env.full.len() as f64 * 10.0)
    }).await.map_err(err)?;
    let fs = Funscript::from_actions(merged);
    let script = script_info(&real_path, &fs);
    st.engine.put_script(&key, fs, || effective_settings(&st, &key), made_for_vib(&real_path));
    Ok(Filled { script, gaps })
}

/// (1.137.0) the window's quiet parts: "pattern" = a soft Wave fills the long part without script, "" = the script again
#[tauri::command]
pub(crate) fn player_gap(mode: String, st: State<'_, AppState>) -> bool { st.engine.player_gap(&mode) }
/// Close call: the toy calms down for `hold` s, then comes back in over `ramp` s (again while calm: back now).
/// Returns the seconds until it's back to full.
#[tauri::command]
pub(crate) fn player_calm(hold: f64, ramp: f64, st: State<'_, AppState>) -> f64 {
    st.engine.player_calm(hold, ramp)
}
/// 1.41.0 live controls: Rest (held), Finish (held), intensity, the stroke window
#[tauri::command]
pub(crate) fn live_rest(on: bool, ease: f64, st: State<'_, AppState>) { st.engine.live_rest(on, ease) }
#[tauri::command]
pub(crate) fn live_finish(on: bool, ease: f64, st: State<'_, AppState>) { st.engine.live_finish(on, ease) }
#[tauri::command]
pub(crate) fn live_gain(step: f64, set: Option<f64>, st: State<'_, AppState>) -> f64 { st.engine.live_gain(step, set) }
#[tauri::command]
pub(crate) fn live_range(grow: f64, shift: f64, reset: bool, st: State<'_, AppState>) -> (f64, f64) { st.engine.live_range(grow, shift, reset) }

/// Remember what plays for a video with both kinds of script (after making its steamyscript, that one).
#[tauri::command]
pub(crate) async fn script_choice_set(key: String, choice: String, st: State<'_, AppState>) -> R<()> {
    set_choice(&st.db, &key, if matches!(choice.as_str(), "steamy" | "classic" | "pro" | "joi" | "fun") { &choice } else { "" })
}

#[derive(Serialize)]
pub(crate) struct AutoSwitched {
    pub(crate) script: ScriptInfo,
    pub(crate) auto: Option<autoscript::AutoParams>,
    pub(crate) auto_kind: String,
    pub(crate) auto_versions: Vec<String>,
    /// 1.3.18 – the quick swap (see Opened)
    pub(crate) playing: String,
    pub(crate) alts: Vec<String>,
}

/// The toy changed (vibrator ↔ stroker) while a steamyscript plays: switch to the version made for it.
/// None = there's no better version (keep playing what plays).
#[tauri::command]
pub(crate) async fn auto_switch(key: String, video_path: String, kind: String, current: String, pro: Option<bool>, app: AppHandle, st: State<'_, AppState>) -> R<Option<AutoSwitched>> {
    let info = library::VideoInfo { key: key.clone(), video_path, ..Default::default() };
    let versions = auto_versions(&st, &info);
    // (1.3.18) the same way as what plays (Classic stays Classic, Pro stays Pro)
    // (1.18.0: a steamyjoiscript stays one in the Pro tab)
    let now = autoscript::way_of_path(&current);
    let want = format!("{kind}+{}", match pro { Some(false) => "classic", Some(true) if now != "joi" => "pro", _ => now });
    let Some((k, p)) = autoscript::pick_version(&versions, &want).cloned() else { return Ok(None) };
    if p.eq_ignore_ascii_case(&current) {
        return Ok(None);
    }
    let fs = Funscript::load(&p).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_file(&p);
    let script = script_info(&p, &fs);
    st.engine.put_script(&key, fs, || effective_settings(&st, &key), made_for_vib(&p));
    let auto = autoscript::read_params(std::path::Path::new(&p));
    log_play("switched", Some(&p), auto.as_ref(), "steamy", versions.len());
    let real = st.db.twin_keys(&key).iter().filter_map(|k| st.db.script_of(k)).any(|sp| !sp.is_empty() && !is_auto_path(&sp));
    Ok(Some(AutoSwitched { script, auto, auto_kind: autoscript::kind_of_slot(&k).to_string(), auto_versions: slots_of(&versions), playing: playing_of(&k), alts: script_alts(&versions, real, &kind) }))
}

#[tauri::command]
pub(crate) async fn attach_script(path: String, key: String, st: State<'_, AppState>) -> R<Opened> {
    // (bug hunt F13) only onto the video that is open: a drop answered late made its video's key the open one again and the
    // window put the script on whatever was open by then
    if !st.engine.is_open(Some(&key)) { return Err("another video is open now – drop the script again".into()); }
    let (script, settings, error) = load_script(&path, &key, &st);
    Ok(Opened { info: library::VideoInfo { key, script_path: Some(path), script_source: "dropped".into(), ..Default::default() }, script, settings, cleared: false, error, fav: false, auto: None, auto_kind: String::new(), auto_versions: vec![], real_path: None, choice: String::new(), playing: "fun".into(), alts: vec![] })
}

// ------------------------------------------------------------------ steamyscript

#[derive(Serialize)]
pub(crate) struct AutoResult {
    pub(crate) silent: bool,
    pub(crate) actions: usize,
    pub(crate) duration_ms: f64,
    pub(crate) points: Vec<(f64, f64)>,
    /// e.g. "130 BPM · drops at 0:30 and 1:44" ("On the beat"), or why it fell back
    pub(crate) note: String,
    /// the song's parts and tempo ("On the beat")
    pub(crate) map: Option<autoscript::SongMap>,
}

pub(crate) fn apply_auto(st: &AppState, key: &str, vib_only: bool, (points, note, map): (Vec<(f64, f64)>, String, Option<autoscript::SongMap>)) -> AutoResult {
    let n = points.len();
    if n < 2 {
        return AutoResult { silent: false, actions: 0, duration_ms: 0.0, points, note, map };
    }
    let fs = Funscript::from_actions(points.clone());
    let dur = fs.duration_ms();
    st.engine.put_script(key, fs, || effective_settings(st, key), vib_only);   // (only for the open video, never for the queue's)
    AutoResult { silent: false, actions: n, duration_ms: dur, points, note, map }
}

/// The AI stops what it's doing (steamytoy closes)
pub(crate) fn ai_stop() { boxes::stop(); seen_stop(); beat_eyes_stop(None); }

/// 1.5.10, censored mode: the body parts' boxes on every frame of a video – found once, then kept. What's there so far
/// comes as "ai-boxes" ([key, boxes]). Err "unavailable" = no FFmpeg or no model, "stopped" = something else came first.
#[tauri::command]
pub(crate) async fn ai_boxes(key: String, video_path: String, all: Option<bool>, app: AppHandle, st: State<'_, AppState>) -> R<boxes::Boxes> {
    let data = st.data_dir.clone();
    let Some(ff) = ffmpeg::find(&data).filter(|_| gpu::model_path("nudenet-640m.onnx").is_file()) else { return Err("unavailable".into()) };
    tauri::async_runtime::spawn_blocking(move || {
        let say = |b: boxes::Boxes| { let _ = app.emit("ai-boxes", (&key, b)); };
        boxes::find_kept(&data, &key, &video_path, &ff, all.unwrap_or(false), say)
    })
        .await.map_err(err)?
}
/// The AI view is off, or another video is open: no need to look on
#[tauri::command]
pub(crate) fn ai_boxes_stop() { boxes::stop(); }

/// 1.27.0 – the quick look at one video (seen.rs): what's shown, one picture every 2 s. Err "unavailable" = no FFmpeg or no small model
#[tauri::command]
pub(crate) async fn seen_look(key: String, video_path: String, st: State<'_, AppState>) -> R<seen::Seen> {
    let data = st.data_dir.clone();
    let Some(ff) = ffmpeg::find(&data).filter(|_| gpu::model_path("nudenet-320n.onnx").is_file()) else { return Err("unavailable".into()) };
    let mine = SEEN_RUN.load(std::sync::atomic::Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || seen::look_kept(&data, &key, &video_path, &ff, &|| SEEN_RUN.load(std::sync::atomic::Ordering::SeqCst) != mine)).await.map_err(err)?
}
pub(crate) static SEEN_RUN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// the quick look stops at once (a video plays, Pro works, or it was stopped)
#[tauri::command]
pub(crate) fn seen_stop() { SEEN_RUN.fetch_add(1, std::sync::atomic::Ordering::SeqCst); }
/// what's kept of these videos (None: not looked at yet)
#[tauri::command]
pub(crate) async fn seen_all(keys: Vec<String>, st: State<'_, AppState>) -> R<Vec<Option<seen::Seen>>> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || keys.iter().map(|k| seen::read(&data, k)).collect()).await.map_err(err)
}

/// (1.105.0) Beat looks at the video: where it's bare, (from ms, to ms, how much). Progress as "eyes-progress" (its number, 0 … 1),
/// what it found so far as "eyes-found" (its number, cuts, hot moments). (1.173.0) `look` = the number the window gave this look
#[tauri::command]
pub(crate) async fn beat_eyes(look: u64, key: String, video_path: String, app: AppHandle, st: State<'_, AppState>) -> R<seen::Sees> {
    let data = st.data_dir.clone();
    let Some(ff) = ffmpeg::find(&data).filter(|_| gpu::model_path("nudenet-320n.onnx").is_file()) else { return Err("unavailable".into()) };
    let gone = LOOKS.begin(look);
    tauri::async_runtime::spawn_blocking(move || seen::eyes_kept(&data, &key, &video_path, &ff, &gone, &|p, found| { let _ = app.emit("eyes-progress", (look, p)); if let Some((cuts, hot)) = found { let _ = app.emit("eyes-found", (look, cuts, hot)); } })).await.map_err(err)?
}
/// (1.107.0, TODO 125) Beat's AI view: (looks a second, the boxes of each look), null = not looked at
#[tauri::command]
pub(crate) async fn beat_seen(key: String, st: State<'_, AppState>) -> R<Option<(f64, Vec<Vec<[i16; 6]>>, Vec<f64>)>> {
    let data = st.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || seen::eyes_boxes(&data, &key)).await.map_err(err)
}
/// (1.151.5) the clips whose last script was deleted: the window forgets the feel it kept for them
#[tauri::command]
pub(crate) async fn clips_cleared(st: State<'_, AppState>) -> R<Vec<String>> {
    let (db, data) = (st.db.clone(), st.data_dir.clone());
    tauri::async_runtime::spawn_blocking(move || keeper::cleared_keys(&db, &data)).await.map_err(err)
}
/// (1.109.0) a video's cuts (ms), for Beat when its eyes don't look. Err "unavailable" = no FFmpeg
#[tauri::command]
pub(crate) async fn beat_cuts(look: u64, video_path: String, app: AppHandle, st: State<'_, AppState>) -> R<Vec<f64>> {
    let Some(ff) = ffmpeg::find(&st.data_dir) else { return Err("unavailable".into()) };
    let gone = LOOKS.begin(look);
    tauri::async_runtime::spawn_blocking(move || changes::cuts_told(&video_path, &ff, &gone, &|p| { let _ = app.emit("eyes-progress", (look, p)); })).await.map_err(err)?
}
/// (1.173.0, new bug 2) which looks at a video were stopped. gen and the queue can look at the same time; before, one stop ended
/// both, and the queue's Beat was made without what the AI sees. Every look has its own number now
pub(crate) struct Looks { all: std::sync::atomic::AtomicU64, stopped: parking_lot::Mutex<std::collections::VecDeque<u64>> }
static LOOKS: Looks = Looks::new();
impl Looks {
    pub(crate) const fn new() -> Self { Self { all: std::sync::atomic::AtomicU64::new(0), stopped: parking_lot::Mutex::new(std::collections::VecDeque::new()) } }
    /// a look starts: gives back "was it stopped?". A stop that came before the start counts too
    pub(crate) fn begin(&'static self, look: u64) -> impl Fn() -> bool + Send + Sync + 'static {
        let all = self.all.load(std::sync::atomic::Ordering::SeqCst);
        move || self.all.load(std::sync::atomic::Ordering::SeqCst) != all || self.stopped.lock().contains(&look)
    }
    /// None = all of them (steamytoy closes)
    pub(crate) fn stop(&self, look: Option<u64>) {
        let Some(n) = look else { self.all.fetch_add(1, std::sync::atomic::Ordering::SeqCst); return };
        let mut s = self.stopped.lock();
        if !s.contains(&n) { s.push_back(n); if s.len() > 200 { s.pop_front(); } }   // (the window never uses a number twice)
    }
}
#[cfg(test)]
mod look_tests {
    use super::Looks;
    #[test]
    fn a_stop_ends_only_its_own_look() {
        static L: Looks = Looks::new();
        let (queue, mine) = (L.begin(1), L.begin(2));
        L.stop(Some(2)); L.stop(Some(2));
        assert!(mine() && !queue(), "gen's Cancel leaves the queue's look alone");
        L.stop(Some(3));
        assert!(L.begin(3)(), "a stop that came first counts");
        let again = L.begin(4);
        L.stop(Some(2));
        assert!(!again() && !queue(), "a late second stop doesn't hit the next try");
        L.stop(None);
        assert!(again() && queue(), "closing stops all of them");
        assert!(!L.begin(5)());
    }
}
#[tauri::command]
pub(crate) fn hero_bar_stop() { crate::bar::stop(); }
/// (bug hunt F80) which of a Hero bar's beats the script plays (`autoscript::no_lone_beats` for a bar read before 1.151.0):
/// the window asks, so its ＋/−, ticks and count show what Rust writes
#[tauri::command]
pub(crate) fn hero_kept(beats: Vec<f64>, strong: bool) -> Vec<f64> { if strong { beats } else { autoscript::no_lone_beats(&beats) } }
/// (1.192.0) Hero's sections as the script has them, for the card *How strong* and the blocks above the time bar
#[tauri::command]
pub(crate) fn hero_sections(params: autoscript::AutoParams) -> Vec<autoscript::Section> {
    let Some(b) = &params.bar else { return vec![] };
    let beats = autoscript::hero_beats(&if b.strong { b.beats.clone() } else { autoscript::no_lone_beats(&b.beats) }, &params);
    autoscript::hero_sections_seen(&beats, &params)
}
#[tauri::command]
pub(crate) fn beat_eyes_stop(look: Option<u64>) { LOOKS.stop(look); }

/// Beat This!'s beats and downbeats (ms) of a video – kept per video
#[tauri::command]
pub(crate) async fn ai_beats(key: String, video_path: String, st: State<'_, AppState>) -> R<(Vec<f64>, Vec<f64>)> {
    let data = st.data_dir.clone();
    let ff = ffmpeg::find(&data);
    let Some(ff) = ff.filter(|_| beatthis::available()) else { return Err("unavailable".into()) };
    tauri::async_runtime::spawn_blocking(move || beatthis::beats_kept(&data, &key, &video_path, &ff)).await.map_err(err)?
}

// ------------------------------------------------------------------ the part finder

/// Frames from the window (each 320×320 RGB, base64) → how much nudity each shows (0 … 1) and what it saw most.
/// Runs on this PC only.
#[tauri::command]
pub(crate) async fn ai_parts(frames: Vec<String>) -> R<Vec<(f32, Vec<nude::Found>)>> {
    use base64::Engine as _;
    tauri::async_runtime::spawn_blocking(move || {
        frames.iter().map(|b64| {
            let rgb = base64::engine::general_purpose::STANDARD.decode(b64).map_err(err)?;
            nude::detect(&rgb)
        }).collect::<R<Vec<_>>>()
    }).await.map_err(err)?
}

/// 1.24.0 – how new Beat's scripts are, and what each step made better (versions.rs)
#[tauri::command]
pub(crate) fn script_versions() -> serde_json::Value { versions::table() }
/// 1.24.0 – when these scripts were made (s): what their card says first, else the file's own time (the queue's order)
#[tauri::command]
pub(crate) async fn scripts_made(paths: Vec<String>) -> std::collections::HashMap<String, i64> {
    tokio::task::spawn_blocking(move || paths.into_iter().filter_map(|p| { let t = autoscript::made_at(std::path::Path::new(&p))?; Some((p, t)) }).collect()).await.unwrap_or_default()
}
/// 1.24.0 – an older script's own settings, for making it again ("handmade": never made again; "gone": not there any more)
#[tauri::command]
pub(crate) async fn script_params(path: String) -> R<autoscript::AutoParams> {
    library::can_put_away(std::path::Path::new(&path)).await?;
    let p = autoscript::read_params(std::path::Path::new(&path)).ok_or("gone")?;
    if !p.handmade.is_empty() { return Err("handmade".into()); }
    Ok(p)
}

// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)

/// Delete a video's steamyscript (the one at `path`) for good, and forget it in the library. Returns "gone".
#[tauri::command]
pub(crate) async fn autogen_delete(key: String, path: String, forget: Option<bool>, app: AppHandle, st: State<'_, AppState>) -> R<String> {
    let p = std::path::PathBuf::from(&path);
    let known = st.db.clip_autos(&key);
    if !known.iter().any(|(_, x)| x.eq_ignore_ascii_case(&path)) && !library::is_auto_script(&p) { return Err("That isn't this video's steamyscript.".into()); }
    let g = keeper::remove(&st.db, &st.data_dir, &key, &p, keeper::May::Auto, forget.unwrap_or(true)).await?;
    if g.left > 0 { let _ = app.emit("keeper-left", g.left); }
    let (where_, n) = (g.how, g.notes);
    // (1.62.2) a deleted steamyscript takes what the AI saw in its video along, always (the user: "A "delete" needs to actually DELETE")
    log::info!("[auto] deleted (for good), {n} of the AI's files for this video too: {}", crate::report::shy(&path));
    Ok(where_)
}

/// 1.5.3 – delete the script this video got from steamyedit, the same way (never for good). Has the video a steamyscript
/// too, that one is its script from now on.
#[tauri::command]
pub(crate) async fn edit_delete(key: String, path: String, st: State<'_, AppState>) -> R<String> {
    if !st.db.twin_keys(&key).iter().any(|k| st.db.script_of(k).is_some_and(|s| s.eq_ignore_ascii_case(&path))) { return Err("That isn't this video's script.".into()); }
    let where_ = keeper::remove(&st.db, &st.data_dir, &key, std::path::Path::new(&path), keeper::May::Edited, false).await?.how;
    st.edit_paths.lock().remove(std::path::Path::new(&path));   // steamyedit's Save doesn't write there any more
    Ok(where_)
}

// ------------------------------------------------------------------ another cut (1.142.0, TODO 183)

#[derive(Serialize)]
pub(crate) struct OtherCut {
    /// the Beat that fits, and the clip it was made for (its name, for the window to cover in censored mode)
    pub(crate) script: String,
    pub(crate) clip: String,
    /// ms to add to its times: + = this video starts earlier (a longer intro), − = later
    pub(crate) off: f64,
    /// how alike the two sounds are where both play (0 … 1), and how much of this video the moved script covers (0 … 1)
    pub(crate) alike: f64,
    pub(crate) covers: f64,
}

/// This video's sound as curves: the sound cache, else read now (and kept in the cache)
fn sound_of(video: &str) -> Option<autoscript::Envelope> {
    let p = std::path::Path::new(video);
    if let Some(e) = autoscript::load_cache(p) { return Some(e); }
    let e = decode::envelope(video, |_| {}).or_else(|e| match ffmpeg::find(&store::data_dir()) {
        Some(ff) if e.starts_with("unsupported") => decode::envelope_ffmpeg(video, &ff, 0.0, |_| {}),
        _ => Err(e),
    }).ok()?;
    autoscript::save_cache(p, &e);
    Some(e)
}

/// (TODO 183) A video without a script: is it another cut of a video that has a Beat (a longer intro, a re-encode, cut
/// shorter)? The sound decides, never the name: the best Beat that fits clearly, moved to the last few ms on its beats.
#[tauri::command]
pub(crate) async fn other_cut(video_path: String, kind: Option<String>, st: State<'_, AppState>) -> R<Option<OtherCut>> {
    let db = st.db.clone();
    let want = kind.filter(|k| k == "stroke").unwrap_or_else(|| "vibrate".into());   // (1.168.0: for a stroker, a stroker's Beat)
    tauri::async_runtime::spawn_blocking(move || {
        let me = std::path::Path::new(&video_path);
        let size = std::fs::metadata(me).map(|m| m.len()).unwrap_or(0);
        let mut seen: Vec<String> = vec![];
        let cands: Vec<(String, String, String)> = db.all_autos().into_iter()
            .filter(|(_, k, path, vp, _)| *k == want && !vp.eq_ignore_ascii_case(&video_path) && std::path::Path::new(path).is_file())
            .filter(|(_, _, path, _, _)| { let k = path.to_lowercase(); if seen.contains(&k) { false } else { seen.push(k); true } })
            .map(|(_, _, path, vp, name)| (path, vp, name)).collect();
        log::info!("[cut] {} Beat(s) of other clips to compare", cands.len());
        if cands.is_empty() { return None; }
        let env = sound_of(&video_path)?;
        let mine = sfile::fine_curve(&sfile::fine_of(&env.full));
        let len_ms = env.full.len() as f64 * 10.0;
        let mut best: Option<(OtherCut, Vec<f64>)> = None;
        for (path, vp, name) in cands {
            let Some(v) = sfile::read(std::path::Path::new(&path)) else { continue };
            // only Beat (its recipe moves along); Fix, Hero and edits stay with their video
            if !v["metadata"]["steamytoy_auto"].is_object() || !v["metadata"]["steamytoy_auto"]["bar"].is_null() || v["steamy"]["way"].as_str().is_some_and(|w| w != "beat") { continue; }
            // the same file renamed is TODO 182's (by its size)
            if size > 0 && v["steamy"]["print"]["size"].as_u64() == Some(size) { continue; }
            let theirs = match v["steamy"]["print"]["fine"].as_str().filter(|s| !s.is_empty()) {
                Some(f) => sfile::fine_curve(f),
                // made before 1.142.0: its video's sound cache, if that's still there
                None => match autoscript::load_cache(std::path::Path::new(&vp)) { Some(e) => sfile::fine_curve(&sfile::fine_of(&e.full)), None => continue },
            };
            let l = theirs.len() as f64 / mine.len().max(1) as f64;
            if !(0.3..=3.0).contains(&l) { continue; }
            let Some((off, alike)) = sfile::slide_of(&theirs, &mine) else { log::info!("[cut] not this one ({} / {} steps)", theirs.len(), mine.len()); continue };
            if best.as_ref().is_some_and(|b| b.0.alike >= alike) { continue; }
            let beats: Vec<f64> = v["steamy"]["beat"]["beats"].as_array().map(|a| a.iter().filter_map(|x| x.as_f64()).collect())
                .filter(|b: &Vec<f64>| !b.is_empty())
                .unwrap_or_else(|| v["metadata"]["steamytoy_auto"]["ext_beats"].as_array().map(|a| a.iter().filter_map(|x| x.as_f64()).collect()).unwrap_or_default());
            let their_len = theirs.len() as f64 * 100.0;
            let covers = ((their_len + off).min(len_ms) - off.max(0.0)).max(0.0) / len_ms.max(1.0);
            best = Some((OtherCut { script: path, clip: name, off, alike, covers: covers.min(1.0) }, beats));
        }
        best.map(|(mut c, beats)| { c.off = sfile::snap_slide(&beats, &env.full, c.off).round(); c })
    }).await.map_err(err)
}

/// (TODO 183) The Beat of another cut, moved onto this video: a new draft for it (the other one stays as it is)
#[tauri::command]
pub(crate) async fn other_cut_use(script: String, video_path: String, off: f64, video_len: Option<f64>, st: State<'_, AppState>) -> R<String> {
    let v = sfile::read(std::path::Path::new(&script)).ok_or("That script isn't there any more.")?;
    let vp = video_path.clone();
    let env = tauri::async_runtime::spawn_blocking(move || sound_of(&vp)).await.map_err(err)?.ok_or("steamytoy can't read this video's sound.")?;
    let len_s = video_len.filter(|x| *x > 0.0).unwrap_or(env.full.len() as f64 / 100.0);
    let w = sfile::slid(&v, off, len_s * 1000.0);
    let points: Vec<(f64, f64)> = w["actions"].as_array().map(|a| a.iter().filter_map(|p| Some((p["at"].as_f64()?, p["pos"].as_f64()?))).collect()).unwrap_or_default();
    if points.len() < 2 { return Err("Too little of that Beat falls inside this video.".into()); }
    let params: autoscript::AutoParams = serde_json::from_value(w["metadata"]["steamytoy_auto"].clone()).map_err(err)?;
    let vref = autoscript::VideoRef::of(std::path::Path::new(&video_path), len_s);
    let chapters = w["metadata"]["chapters"].as_array().map(|a| a.iter().filter_map(|c| Some((c["name"].as_str()?.to_string(),
        crate::engine::time_span(c["startTime"].as_str()?)?, crate::engine::time_span(c["endTime"].as_str()?)?))).collect()).unwrap_or_default();
    let extra = autoscript::Extra {
        chapters, duration: len_s, first: None, update: None,
        beat: w["steamy"]["beat"].is_object().then(|| w["steamy"]["beat"].clone()),
        music: None,
        print: Some(sfile::print_of(&env.full, len_s, vref.size)),
    };
    let name = std::path::Path::new(&video_path).file_stem().and_then(|s| s.to_str()).unwrap_or("clip").to_string();
    let (path, _) = library::save_auto(&video_path, &name, &points, &params, None, &st.db, &vref, &extra).await.map_err(err)?;
    log::info!("[cut] a Beat of another cut moved by {off} ms onto a video");
    Ok(path)
}

#[cfg(test)]
mod open_tests {
    /// bug hunt F28: a slow open that was overtaken is dropped; the newest one and callers without a number go through
    #[test]
    fn only_the_newest_open_counts() {
        assert!(super::newest_open(Some(7), 7));
        assert!(!super::newest_open(Some(6), 7), "clip A answers after clip B was asked for");
        assert!(super::newest_open(None, 7));
    }
}
