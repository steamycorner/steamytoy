// 1.67.0: the commands of the window itself (taken out of lib.rs as they were; lib.rs keeps the start and the list of commands).
use crate::*;

// ------------------------------------------------------------------ window

#[tauri::command]
pub(crate) fn win_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}
/// 1.26.0 – only the icon next to the clock is left (user: "it should ask first!": the – button did this without a word)
#[tauri::command]
pub(crate) fn win_tray(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); }
}
/// 1.19.0 – something is being made: a bar on the taskbar button, a bar and the number on the icon next to the clock
#[tauri::command]
pub(crate) fn work_state(pct: Option<u32>, text: String, app: AppHandle) {
    use tauri::window::{ProgressBarState, ProgressBarStatus};
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_progress_bar(ProgressBarState { status: Some(if pct.is_some() { ProgressBarStatus::Normal } else { ProgressBarStatus::None }), progress: pct.map(|p| p.max(2) as u64) });
    }
    let Some(tray) = app.tray_by_id("main") else { return };
    // (bug hunt F46) behind the app lock the tray says "Locked" and nothing else: a job's line used to write over it
    let _ = tray.set_tooltip(Some(if crate::lock::is_locked() { "Locked".to_string() } else { match pct { Some(p) => format!("steamytoy – {text} – {p} %"), None => "steamytoy".into() } }));
    let Some(icon) = app.default_window_icon() else { return };
    let _ = tray.set_icon(Some(match pct { None => icon.clone(), Some(p) => {
        let (w, h) = (icon.width() as usize, icon.height() as usize);
        tauri::image::Image::new_owned(with_bar(icon.rgba(), w, h, p.min(100) as usize), w as u32, h as u32)
    } }));
}
/// The program's icon with a bar at the bottom, filled up to `pct` %
pub(crate) fn with_bar(rgba: &[u8], w: usize, h: usize, pct: usize) -> Vec<u8> {
    let (mut v, top) = (rgba.to_vec(), h - h * 3 / 10);
    for y in top..h { for x in 0..w {
        let edge = y < top + h / 20 + 1;
        let c: [u8; 4] = if edge { [0, 0, 0, 255] } else if x * 100 < w * pct { [255, 61, 242, 255] } else { [70, 66, 78, 255] };
        v[(y * w + x) * 4..][..4].copy_from_slice(&c);
    } }
    v
}
#[tauri::command]
pub(crate) fn win_toggle_max(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_maximized().unwrap_or(false) { let _ = w.unmaximize(); } else { let _ = w.maximize(); }
    }
}
#[tauri::command]
pub(crate) fn win_close(app: AppHandle) {
    bye::quit(&app);
}
/// 1.24.0 – closing starts: the toy is let go of while the window still glitches. Comes back when that's done
#[tauri::command]
pub(crate) async fn win_closing(app: AppHandle) {
    bye::begin();
    bye::clean(&app).await;
}
/// the window folds like an old TV: a bright line, then gone (0.54 s)
#[tauri::command]
pub(crate) fn win_fold(app: AppHandle) { bye::fold(&app); }
/// 1.24.0 – the window's picture on the clipboard (the page has covered everything before it asks)
#[tauri::command]
pub(crate) async fn window_picture(app: AppHandle) -> R<()> {
    let w = app.get_webview_window("main").ok_or("no window")?;
    #[cfg(windows)]
    {
        let (h, op, ip, sz, os) = (w.hwnd().map_err(err)?.0 as isize, w.outer_position().map_err(err)?, w.inner_position().map_err(err)?, w.inner_size().map_err(err)?, w.outer_size().map_err(err)?);
        return tokio::task::spawn_blocking(move || shot::to_clipboard(h, (ip.x - op.x, ip.y - op.y), (sz.width as i32, sz.height as i32), (os.width as i32, os.height as i32))).await.map_err(err)?;
    }
    #[cfg(not(windows))]
    { let _ = w; Err("only on Windows".into()) }
}
/// (1.39.1) the feedback key (Ctrl + Shift + F): the window's picture (the page has covered it first, unless the user switched
/// that off) goes to the feedback desk on this PC – a small helper of our own at localhost:8737, never anywhere else. It files
/// the picture as a new point with the version and the tab. Answers the desk's message; "not-open" when nothing listens there.
/// 1.89.0: `data` = a picture you've drawn on (from `feedback_picture`); without it the window's picture is taken and sent at once.
/// (bug hunt D11) only in our own builds (`cfg(feedback_desk)`, see build.rs): a public build answers "not-built" and holds none
/// of the sending code or its address
#[cfg(not(feedback_desk))]
#[tauri::command]
pub(crate) async fn feedback_send(tab: String, data: Option<String>, app: AppHandle) -> R<String> {
    let _ = (tab, data, app);
    Err("not-built".into())
}
#[cfg(feedback_desk)]
#[tauri::command]
pub(crate) async fn feedback_send(tab: String, data: Option<String>, app: AppHandle) -> R<String> {
    use base64::Engine as _;
    let png = match data {
        Some(d) => {
            let b = d.strip_prefix(PNG_URL).ok_or("that's no picture")?;
            let v = base64::engine::general_purpose::STANDARD.decode(b).map_err(err)?;
            if !v.starts_with(b"\x89PNG") { return Err("that's no picture".into()); }
            v
        }
        None => own_picture(&app).await?,
    };
    if png.len() > 25 << 20 { return Err("the picture is too big".into()); }
    // (a test run: the picture goes to a file, nothing is sent)
    if let (Some(_), Some(f)) = (store::profile(), std::env::var_os("STEAMYTOY_SHOT")) { std::fs::write(f, &png).map_err(err)?; return Ok("test: saved".into()); }
    let body = serde_json::json!({ "program": "steamytoy", "version": app.package_info().version.to_string(), "tab": tab,
        "data": format!("{PNG_URL}{}", base64::engine::general_purpose::STANDARD.encode(&png)) });
    let c = reqwest::Client::builder().no_proxy().timeout(std::time::Duration::from_secs(20)).build().map_err(err)?;
    // (a test run may point it at a made-up desk; only with its own test profile)
    let url = store::profile().and(std::env::var("STEAMYTOY_FB_URL").ok()).unwrap_or_else(|| "http://localhost:8737/api/fb-quick".into());
    let r = c.post(url).header("X-Steamy-Feedback", "1").json(&body).send().await
        .map_err(|e| if e.is_connect() { "not-open".to_string() } else { e.to_string() })?;
    let ok = r.status().is_success();
    let j: serde_json::Value = r.json().await.unwrap_or_default();
    if !ok || j["ok"] != true { return Err(j["error"].as_str().unwrap_or("the feedback desk said no").to_string()); }
    Ok(j["message"].as_str().unwrap_or("Sent").to_string())
}
#[cfg(test)]
mod feedback_tests {
    /// bug hunt D11: a normal build (and the tests) still has the feedback key; only STEAMYTOY_PUBLIC_BUILD leaves it out
    #[test]
    fn a_normal_build_keeps_the_feedback_key() { assert!(cfg!(feedback_desk) == std::env::var_os("STEAMYTOY_PUBLIC_BUILD").is_none()); }
}
const PNG_URL: &str = "data:image/png;base64,";
/// (1.89.0, *Draw first*) the same picture for the window itself, to draw on before it's sent. Nothing leaves steamytoy here
#[tauri::command]
pub(crate) async fn feedback_picture(app: AppHandle) -> R<String> {
    use base64::Engine as _;
    Ok(format!("{PNG_URL}{}", base64::engine::general_purpose::STANDARD.encode(own_picture(&app).await?)))
}
/// the window's picture as a PNG file's bytes
async fn own_picture(app: &AppHandle) -> R<Vec<u8>> {
    let w = app.get_webview_window("main").ok_or("no window")?;
    #[cfg(windows)]
    {
        let (h, op, ip, sz, os) = (w.hwnd().map_err(err)?.0 as isize, w.outer_position().map_err(err)?, w.inner_position().map_err(err)?, w.inner_size().map_err(err)?, w.outer_size().map_err(err)?);
        tokio::task::spawn_blocking(move || shot::png(h, (ip.x - op.x, ip.y - op.y), (sz.width as i32, sz.height as i32), (os.width as i32, os.height as i32))).await.map_err(err)?
    }
    #[cfg(not(windows))]
    { let _ = w; Err("only on Windows".into()) }
}
/// the page got Alt + F4 or the tray's Quit and takes care of it
#[tauri::command]
pub(crate) fn close_seen() { bye::seen(); }
#[tauri::command]
pub(crate) fn win_fullscreen(on: bool, app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_fullscreen(on);
    }
}
#[tauri::command]
pub(crate) fn win_drag(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.start_dragging();
    }
}

pub(crate) fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// The window's first size in real pixels: 1600 x 960 at the screen's scale, at most 94 % of the free screen.
pub(crate) fn first_size(free_w: u32, free_h: u32, scale: f64) -> (u32, u32) {
    let fit = |want: f64, free: u32| (want * scale).min(free as f64 * 0.94).round() as u32;
    (fit(1600.0, free_w), fit(960.0, free_h))
}

#[test]
pub(crate) fn the_first_window_fits_the_screen() {
    assert_eq!(first_size(2560, 1392, 1.0), (1600, 960));   // 1440p
    assert_eq!(first_size(3840, 2088, 1.5), (2400, 1440));  // 4K at 150 %
    assert_eq!(first_size(1920, 1032, 1.0), (1600, 960));   // 1080p
    assert_eq!(first_size(1920, 1020, 1.25), (1805, 959));  // a 1080p laptop at 125 %
}

pub(crate) fn remember_window(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let st = app.state::<AppState>();
    let maximized = w.is_maximized().unwrap_or(false);
    let mut ws = st.window.lock().clone().unwrap_or_default();
    ws.maximized = maximized;
    // (1.46.0: not while the video fills the screen (F): closing like that saved the screen's size as the window's)
    if !maximized && !w.is_minimized().unwrap_or(false) && !w.is_fullscreen().unwrap_or(false) {
        if let (Ok(pos), Ok(size)) = (w.outer_position(), w.inner_size()) {
            ws.x = pos.x;
            ws.y = pos.y;
            ws.w = size.width;
            ws.h = size.height;
        }
    }
    *st.window.lock() = Some(ws);
}
