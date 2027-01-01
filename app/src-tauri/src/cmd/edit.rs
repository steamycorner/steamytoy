// 1.67.0: the commands of 04 steamyedit (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ steamyedit (0.19.0)

#[derive(Serialize)]
pub(crate) struct EditGrid {
    /// beat times (ms)
    pub(crate) beats: Vec<f64>,
    /// (kind, start s, end s)
    pub(crate) sections: Vec<(String, f64, f64)>,
    /// the waveform behind the timeline (0.29.0): how loud the bass and the whole sound are, every 20 ms, 0 … 255
    pub(crate) wave_low: Vec<u8>,
    pub(crate) wave_full: Vec<u8>,
}

/// The sound as a waveform for the editor: every 20 ms the louder of its two 10 ms frames, as an amplitude (the square
/// root of the energy), 255 = the loud parts (the 99th percentile – a single spike doesn't flatten the rest)
pub(crate) fn edit_wave(env: &autoscript::Envelope) -> (Vec<u8>, Vec<u8>) {
    let low: Vec<f32> = if !env.low.is_empty() { env.low.clone() }
        else if env.bands.len() >= 2 { env.bands[0].iter().zip(&env.bands[1]).map(|(a, b)| a + b).collect() }
        else { vec![] };
    let pack = |v: &[f32]| -> Vec<u8> {
        if v.is_empty() { return vec![]; }
        let amp: Vec<f32> = v.chunks(2).map(|c| c.iter().fold(0f32, |m, x| m.max(x.max(0.0).sqrt()))).collect();
        let mut s = amp.clone(); s.sort_by(f32::total_cmp);
        let top = s[((s.len() as f64 * 0.99) as usize).min(s.len() - 1)].max(1e-9);
        amp.iter().map(|a| ((a / top).min(1.0) * 255.0).round() as u8).collect()
    };
    (pack(&low), pack(&env.full))
}

/// The editor's beat grid, song parts and waveform, from the video's sound. Err "need-audio": the sound has to be read
/// first. (No steady beat: no beats and no parts, the waveform still.)
// ------------------------------------------------------------------ steamyedit: two scripts on one timeline (1.28.0, Road No27)

/// The scripts of a video steamyedit can lay over the one being edited: its funscripts and every steamyscript version.
/// (slot, path): slot "fun" / "fun-vib" for a funscript, else the steamyscript's slot ("vibrate+pro" …)
pub(crate) fn compare_paths(st: &AppState, key: &str, video_path: &str, real_path: Option<String>) -> Vec<(String, String)> {
    let vp = std::path::Path::new(video_path);
    let mut out: Vec<(String, String)> = vec![];
    let mut add = |slot: &str, p: String| { if std::path::Path::new(&p).is_file() && !out.iter().any(|x| x.1.eq_ignore_ascii_case(&p)) { out.push((slot.to_string(), p)); } };
    if let Some(r) = real_path { if !is_auto_path(&r) { add(if made_for_vib(&r) { "fun-vib" } else { "fun" }, r); } }
    add("fun", vp.with_extension("funscript").to_string_lossy().into_owned());
    add("fun-vib", vp.with_extension("vib.funscript").to_string_lossy().into_owned());
    // (1.127.0) someone else's steamyscript beside it
    let ss = vp.with_extension(crate::sfile::EXT);
    if !crate::autoscript::is_ours(&ss) { add(if made_for_vib(&ss.to_string_lossy()) { "fun-vib" } else { "fun" }, ss.to_string_lossy().into_owned()); }
    let info = library::VideoInfo { key: key.to_string(), video_path: video_path.to_string(), ..Default::default() };
    for (k, p) in auto_versions(st, &info) { add(&k, p); }
    out
}
#[tauri::command]
pub(crate) async fn compare_list(key: String, video_path: String, real_path: Option<String>, st: State<'_, AppState>) -> R<Vec<(String, String)>> {
    Ok(compare_paths(&st, &key, &video_path, real_path))
}
/// the points of one of them (only one of this video's scripts, nothing else is read)
#[tauri::command]
pub(crate) async fn compare_points(key: String, video_path: String, real_path: Option<String>, path: String, st: State<'_, AppState>) -> R<Vec<(f64, f64)>> {
    if !compare_paths(&st, &key, &video_path, real_path).iter().any(|x| x.1.eq_ignore_ascii_case(&path))
        && !crate::cmd::export::clip_scripts_of(&st.db, &key, std::path::Path::new(&video_path)).iter().any(|x| x.path.eq_ignore_ascii_case(&path)) { return Err("That isn't a script of this video.".into()); }
    Ok(Funscript::load(&path).map_err(|e| format!("Couldn't read that script: {e}"))?.actions)
}
