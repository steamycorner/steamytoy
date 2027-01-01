// 1.67.0: the commands of 01 steamyvibe: the toy on top and playing without a video (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ toy

#[tauri::command]
pub(crate) async fn toy_test(st: State<'_, AppState>) -> R<()> {
    let t = st.toys.clone(); let _ = toy::spawn(async move { t.test().await }).await;
    Ok(())
}
/// (bug hunt F14) the level "Feel it" sends: never over the toy's own maximum (the window saves it before it asks), and nothing
/// for a value that isn't a number. Before, Rust trusted the window to send the right one
pub(crate) fn try_level(level: f64, max: f64) -> f64 {
    if !level.is_finite() { return 0.0; }
    level.clamp(0.0, 1.0).min(if max.is_finite() { max.clamp(0.0, 1.0) } else { 0.0 })
}
/// First-time setup: feel a vibration level for 1.5 s (the level you're about to set as the maximum).
#[tauri::command]
pub(crate) async fn toy_try_vibe(level: f64, st: State<'_, AppState>) -> R<()> {
    st.toys.vibrate(try_level(level, st.toys.active_settings().max_vibe));
    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
    st.toys.vibrate(0.0);
    Ok(())
}

/// First-time setup: a stroker shows a range – to `lo`, then a few strokes between `lo` and `hi` (0..100) at the
/// toy's speed limit (the safety gate keeps every move within it anyway). `strokes` 0 = only move to `lo`.
#[tauri::command]
pub(crate) async fn toy_try_stroke(lo: f64, hi: f64, strokes: u32, st: State<'_, AppState>) -> R<()> {
    // (1.3.9: every Stop ends a running try at once – since 1.19.0 also the stop keys and the tray's)
    let try_no = st.toys.stops();
    let on = || st.toys.stops() == try_no;
    let t = st.toys.active_settings();
    let (lo, hi) = (lo.clamp(0.0, 100.0), hi.clamp(0.0, 100.0));
    let per_ms = crate::strokes::guard_speed(t.speed_limit) / 1000.0;
    let ms = |a: f64, b: f64| (((b - a).abs() / per_ms).max(250.0)) as u64;
    st.toys.stroke(lo / 100.0, 600);
    tokio::time::sleep(std::time::Duration::from_millis(650)).await;
    for _ in 0..strokes.min(6) {
        if !on() { break; }
        let d = ms(lo, hi);
        st.toys.stroke(hi / 100.0, d as u32);
        tokio::time::sleep(std::time::Duration::from_millis(d + 40)).await;
        if !on() { break; }
        st.toys.stroke(lo / 100.0, d as u32);
        tokio::time::sleep(std::time::Duration::from_millis(d + 40)).await;
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn toy_disconnect(st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    let t = st.toys.clone(); let _ = toy::spawn(async move { t.disconnect_active().await }).await;
    Ok(())
}
#[tauri::command]
pub(crate) async fn toy_switch(accept: bool, st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    let t = st.toys.clone(); let _ = toy::spawn(async move { t.switch_pending(accept).await }).await;
    Ok(())
}
#[tauri::command]
pub(crate) async fn toy_rescan(st: State<'_, AppState>) -> R<()> {
    let t = st.toys.clone(); let _ = toy::spawn(async move { t.search_again().await }).await;
    Ok(())
}
/// 1.72.0 – steamyhome's "stop looking"
#[tauri::command]
pub(crate) async fn toy_stop_search(st: State<'_, AppState>) -> R<()> {
    let t = st.toys.clone(); let _ = toy::spawn(async move { t.stop_search().await }).await;
    Ok(())
}
#[tauri::command]
pub(crate) async fn toy_forget(name: String, st: State<'_, AppState>) -> R<()> {
    // (1.19.0: the toy that is connected would run on without its limits – it's stopped and disconnected first)
    if st.toys.active_name().as_deref() == Some(&name) {
        st.engine.stop_all();
        let t = st.toys.clone(); let _ = toy::spawn(async move { t.disconnect_active().await }).await;
    }
    st.toys.forget_lost(&name);   // (bug hunt B27: as the last one connected it came straight back, with factory limits)
    st.settings.update(|s| {
        s.toys.remove(&name);
    });
    Ok(())
}
#[tauri::command]
pub(crate) async fn stop_all(st: State<'_, AppState>) -> R<()> {
    st.engine.stop_all();
    Ok(())
}

// ------------------------------------------------------------------ vibe

#[tauri::command]
pub(crate) async fn vibe_start(pattern: String, st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_start("ui", &pattern, None);
    Ok(())
}
/// (1.198.0) a drawn hit shape: what the toy is told for one hit, how clear it is on the beat, and the two rows of hits under the picture
#[tauri::command]
pub(crate) async fn shape_look(shape: serde_json::Value, width: f64) -> R<Option<serde_json::Value>> {
    let Some(s) = crate::shapes::OwnShape::read(&shape) else { return Ok(None) };
    let w = if width.is_finite() { width.clamp(20.0, 300.0) } else { 80.0 }; let (told, beat) = crate::shapes::told(&s, w);
    let rows: Vec<_> = [(600.0, 4), (250.0, 9)].iter().map(|r| { let (line, len) = crate::shapes::row(&s, w, r.0, r.1); serde_json::json!({ "gap": r.0, "line": line, "len": len }) }).collect();
    Ok(Some(serde_json::json!({ "told": told, "beat": beat, "rows": rows })))
}
/// … and *Try it*: `close` = the row of close hits; `on` = it plays already, go on with the new line. False = nothing plays (no vibrator)
#[tauri::command]
pub(crate) async fn shape_try(shape: serde_json::Value, width: f64, close: bool, on: bool, st: State<'_, AppState>) -> R<bool> {
    let Some(s) = crate::shapes::OwnShape::read(&shape) else { return Ok(false) };
    let w = if width.is_finite() { width.clamp(20.0, 300.0) } else { 80.0 }; let (line, len) = if close { crate::shapes::row(&s, w, 250.0, 9) } else { crate::shapes::row(&s, w, 600.0, 4) };
    let mut i = 0; let steps = (0..(len / 20.0) as usize).map(|k| { let t = k as f64 * 20.0; while i + 1 < line.len() && line[i + 1].0 <= t { i += 1; }
        line.get(i + 1).map_or(0.0, |b| line[i].1 + (b.1 - line[i].1) * (t - line[i].0) / (b.0 - line[i].0).max(1.0)).round().clamp(0.0, 100.0) as u8 }).collect();
    if !on { st.engine.audio.stop(); st.engine.calib_stop(); }
    Ok(st.engine.shape_try(steps, 20, on))
}
/// Sound mode on: listen to the PC (or the microphone) and let the toy follow it.
#[tauri::command]
pub(crate) async fn audio_start(params: audio::AudioParams, st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_stop(None);
    st.engine.calib_stop();
    st.settings.update(|s| s.audio = params.clone());
    let a = st.engine.audio.clone();
    tauri::async_runtime::spawn_blocking(move || a.start(params)).await.map_err(err)?
}
/// Sound mode: the microphones (mic = true) or speakers / headsets to choose from
#[tauri::command]
pub(crate) async fn audio_devices(mic: bool) -> R<Vec<audio::AudioDevice>> {
    tauri::async_runtime::spawn_blocking(move || audio::devices(mic)).await.map_err(err)
}
#[tauri::command]
pub(crate) async fn audio_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.audio.stop();
    st.engine.stop_outputs_soft();
    Ok(())
}
/// Sliders moved: new settings right away (a new source restarts listening).
#[tauri::command]
pub(crate) async fn audio_params(params: audio::AudioParams, st: State<'_, AppState>) -> R<()> {
    st.settings.update(|s| s.audio = params.clone());
    let a = st.engine.audio.clone();
    if a.set_params(params.clone()) && a.is_running() {
        tauri::async_runtime::spawn_blocking(move || a.start(params)).await.map_err(err)??;
    }
    Ok(())
}
#[tauri::command]
pub(crate) async fn vibe_stop(st: State<'_, AppState>) -> R<()> {
    st.engine.vibe_stop(None);
    Ok(())
}
#[tauri::command]
pub(crate) fn capture_key(on: bool) {
    input::capture(on);
}

#[cfg(test)]
mod try_tests {
    /// bug hunt F14: "Feel it" never goes over the toy's own maximum
    #[test]
    fn feel_it_stays_under_the_toys_maximum() {
        use super::try_level;
        assert_eq!(try_level(0.4, 0.6), 0.4);
        assert_eq!(try_level(1.0, 0.6), 0.6);
        assert_eq!(try_level(7.0, 1.0), 1.0);
        assert_eq!(try_level(-1.0, 1.0), 0.0);
        assert_eq!(try_level(f64::NAN, 1.0), 0.0);
        assert_eq!(try_level(0.5, f64::NAN), 0.0);
    }
}
