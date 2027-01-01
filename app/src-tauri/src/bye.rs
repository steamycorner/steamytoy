//! 1.24.0 – closing. There were several ways out (X, Alt + F4, the tray, an update, another steamytoy taking over) and each
//! did it a little differently; a black window stood there until the toy was let go of (user: "this black windows stays much
//! longer than the animation"). Now one way: the toy is off at once, letting go of Bluetooth is never shortened (too quick got
//! Windows' Bluetooth stuck, 2026-12-03), but it happens while the picture glitches, and after that with the window hidden.
use crate::AppState;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static CLOSING: AtomicBool = AtomicBool::new(false);
static GONE: AtomicBool = AtomicBool::new(false);
static AGAIN: AtomicBool = AtomicBool::new(false);
static ASKED: AtomicU64 = AtomicU64::new(0);
static SEEN: AtomicU64 = AtomicU64::new(0);
static CLEAN: tokio::sync::OnceCell<()> = tokio::sync::OnceCell::const_new();

pub fn begin() { CLOSING.store(true, SeqCst); }
pub fn closing() -> bool { CLOSING.load(SeqCst) }
/// on its way out, nothing is asked any more
pub fn gone() -> bool { GONE.load(SeqCst) }
pub fn seen() { SEEN.store(ASKED.load(SeqCst), SeqCst); }

/// Alt + F4 or the tray's Quit: the page does it like its X (it asks when something still runs). Hidden or minimised there's
/// nothing to see, so it just ends – and it also ends when the page doesn't answer.
pub fn ask(app: &AppHandle, really: bool) {   // really: the icon's Quit, so never "next to the clock"
    let seen = app.get_webview_window("main").filter(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    if seen.is_none() { quit(app); return; }
    let n = ASKED.fetch_add(1, SeqCst) + 1;
    let _ = app.emit("close-asked", really);
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2500));
        if SEEN.load(SeqCst) < n { log::warn!("[close] the window doesn't answer – closing without it"); quit(&a); }
    });
}

/// Everything that has to end properly, once: the toy first, then what the AI does, then Bluetooth
pub async fn clean(app: &AppHandle) {
    CLEAN.get_or_init(|| async {
        let st = app.state::<AppState>();
        st.engine.stop_all();
        crate::ai_stop();   // (1.19.0: what the AI does ends too)
        let ws = st.window.lock().clone();
        if let Some(ws) = ws { st.settings.update(|s| s.window = ws); }
        let toys = st.toys.clone();
        let _ = crate::toy::spawn(async move { toys.shutdown().await }).await;
    }).await;
}

/// The window goes, the rest happens unseen, then steamytoy ends
pub fn quit(app: &AppHandle) {
    begin();
    if GONE.swap(true, SeqCst) { return; }
    if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); }
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        let t0 = Instant::now();
        clean(&a).await;
        log::info!("[close] all done {:.1} s after the window was gone", t0.elapsed().as_secs_f64());
        a.exit(0);
    });
}

/// steamytoy was started again while it's closing: a new one that waits for this one to end (`--replace`)
pub fn again(exe: &std::path::Path) {
    if AGAIN.swap(true, SeqCst) { return; }
    log::info!("[close] started again meanwhile – the new one opens when this one is done");
    if let Err(e) = std::process::Command::new(exe).arg(format!("--replace={}", std::process::id())).spawn() { log::warn!("[close] couldn't start again: {e}"); }
}

/// The window itself gets smaller with the picture in it, so the desktop is behind it (not a black window): its outline is
/// cut, around the middle, the window isn't made see-through – that would cost speed and the shadow the whole time. Its own
/// thread does it: the page stands still for a moment when its window gets cut (it's one bright area by then).
pub fn fold(app: &AppHandle) {
    #[cfg(windows)]
    {
        let Some(w) = app.get_webview_window("main") else { return };
        let (Ok(h), Ok(op), Ok(ip), Ok(sz)) = (w.hwnd(), w.outer_position(), w.inner_position(), w.inner_size()) else { return };
        let (h, at, size) = (h.0 as isize, ((ip.x - op.x) as f64, (ip.y - op.y) as f64), (sz.width as f64, sz.height as f64));
        std::thread::spawn(move || {
            use windows_sys::Win32::Graphics::Gdi::{CreateRectRgn, SetWindowRgn};
            let t0 = Instant::now();
            loop {
                let ms = t0.elapsed().as_secs_f64() * 1000.0;
                let (x, y) = left(ms);
                let r = fold_rect(at, size, x, y);
                // SAFETY: plain Win32 calls; the region belongs to the window after SetWindowRgn
                unsafe { SetWindowRgn(h as _, CreateRectRgn(r.0, r.1, r.2, r.3), 1); }
                if ms >= FOLD.0 + FOLD.1 { break; }
                std::thread::sleep(Duration::from_millis(7));
            }
        });
    }
    #[cfg(not(windows))]
    let _ = app;
}
/// ms until it's a line, and from there until it's gone (app.js waits for both)
const FOLD: (f64, f64) = (220.0, 110.0);   // (1.30.2, user: "the zap in the end is too slow": was 300 + 240)
/// how much of the window's width and height is left after `ms`
fn left(ms: f64) -> (f64, f64) {
    if ms < FOLD.0 { (1.0, 1.0 - 0.995 * (ms / FOLD.0).powf(2.2)) } else { (1.0 - ((ms - FOLD.0) / FOLD.1).min(1.0).powf(1.6), 0.005) }
}
/// the part of the window that stays, never outside the page (Windows' own frame around it would come out white)
fn fold_rect(at: (f64, f64), size: (f64, f64), x: f64, y: f64) -> (i32, i32, i32, i32) {
    let (hw, hh) = ((size.0 * x.clamp(0.0, 1.0) / 2.0).max(1.0), (size.1 * y.clamp(0.0, 1.0) / 2.0).max(1.0));
    let (cx, cy) = (at.0 + size.0 / 2.0, at.1 + size.1 / 2.0);
    ((cx - hw).round() as i32, (cy - hh).round() as i32, (cx + hw).round() as i32, (cy + hh).round() as i32)
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_window_folds_around_its_middle() {
        let r = |x, y| super::fold_rect((8.0, 1.0), (1600.0, 960.0), x, y);
        assert_eq!(r(1.0, 1.0), (8, 1, 1608, 961));
        assert_eq!(r(1.02, 0.01), (8, 476, 1608, 486));
        assert_eq!(r(0.0, 0.0), (807, 480, 809, 482));
        assert_eq!(super::left(0.0), (1.0, 1.0)); assert_eq!(super::left(220.0), (1.0, 0.005)); assert_eq!(super::left(330.0).0, 0.0);
    }
}
