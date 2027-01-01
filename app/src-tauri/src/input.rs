//! Global keyboard + mouse triggers via Windows low-level hooks.
//! Works while steamytoy is minimised, sees key *release* (for "hold"), and mouse buttons 4/5.
//! Keys are never swallowed: every event is passed on to the other programs.

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};

/// (combo like "Ctrl+Space", main key like "Space", down)
pub type KeyEvent = (String, String, bool);

static TX: OnceLock<Mutex<Sender<KeyEvent>>> = OnceLock::new();
static PRESSED: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

/// (bug hunt F8) A key or mouse button the hook saw go down, until it sees it go up – or until Windows says it isn't down.
/// Windows' hook hears nothing while the lock screen (Win + L), a "Do you want to allow…" prompt, Ctrl + Alt + Del or an
/// administrator's window has the keyboard, so the key-up of a "hold" trigger got lost there and the toy ran on behind a
/// locked screen. A watcher asks Windows ten times a second; a key that isn't down twice in a row is let go for the hook.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Held { pub name: String, pub modifier: bool, pub misses: u8 }
static HELD: OnceLock<Mutex<std::collections::HashMap<u32, Held>>> = OnceLock::new();
fn held(vk: u32, name: &str, modifier: bool, down: bool) {
    if let Some(h) = HELD.get() {
        let mut h = h.lock().unwrap_or_else(|e| e.into_inner());
        if down { h.insert(vk, Held { name: name.to_string(), modifier, misses: 0 }); } else { h.remove(&vk); }
    }
}
/// One round of the watcher: every held key Windows no longer reports as down, twice in a row, leaves the list and is returned.
pub(crate) fn let_go(held: &mut std::collections::HashMap<u32, Held>, is_down: impl Fn(u32) -> bool) -> Vec<Held> {
    let mut gone = Vec::new();
    held.retain(|&vk, h| {
        if is_down(vk) { h.misses = 0; return true; }
        h.misses += 1;
        if h.misses < 2 { return true; }
        gone.push(h.clone()); false
    });
    gone
}
/// The hook's own state follows what the watcher found: a modifier is let go (unless its other side is still held), a key
/// or mouse button gets the key-up the hook never saw.
fn release(gone: Vec<Held>) {
    for g in gone {
        if g.modifier {
            let other = HELD.get().is_some_and(|h| h.lock().unwrap_or_else(|e| e.into_inner()).values().any(|o| o.modifier && o.name == g.name));
            if !other { if let Some(p) = PRESSED.get() { p.lock().unwrap_or_else(|e| e.into_inner()).remove(&g.name); } }
        } else {
            if let Some(p) = PRESSED.get() { p.lock().unwrap_or_else(|e| e.into_inner()).remove(&g.name); }
            log::info!("[keys] {} was let go where the hook couldn't hear it – its hold ends", g.name);
            send(&g.name, false);
        }
    }
}
pub static CAPTURE: AtomicBool = AtomicBool::new(false);

pub fn key_name(vk: u32) -> Option<String> {
    let s = match vk {
        0x70..=0x87 => format!("F{}", vk - 0x6F),
        0x41..=0x5A => ((vk as u8) as char).to_string(),
        0x30..=0x39 => ((vk as u8) as char).to_string(),
        0x60..=0x69 => format!("Num{}", vk - 0x60),
        0x20 => "Space".into(),
        0x13 => "Pause".into(),
        0x1B => "Esc".into(),
        0x21 => "PgUp".into(),
        0x22 => "PgDn".into(),
        0x23 => "End".into(),
        0x24 => "Home".into(),
        0x25 => "Left".into(),
        0x26 => "Up".into(),
        0x27 => "Right".into(),
        0x28 => "Down".into(),
        0x2D => "Insert".into(),
        0x2E => "Delete".into(),
        0x09 => "Tab".into(),
        0x0D => "Enter".into(),
        0x08 => "Backspace".into(),
        0x91 => "ScrollLock".into(),
        0x6A => "Num*".into(),
        0x6B => "Num+".into(),
        0x6D => "Num-".into(),
        0x6F => "Num/".into(),
        0xB3 => "MediaPlay".into(),
        0xB0 => "MediaNext".into(),
        0xB1 => "MediaPrev".into(),
        _ => return None,
    };
    Some(s)
}

fn modifier(vk: u32) -> Option<&'static str> {
    match vk {
        0x10 | 0xA0 | 0xA1 => Some("Shift"),
        0x11 | 0xA2 | 0xA3 => Some("Ctrl"),
        0x12 | 0xA4 | 0xA5 => Some("Alt"),
        _ => None,
    }
}

fn combo(main: &str) -> String {
    let p = PRESSED.get().expect("input started").lock().unwrap_or_else(|e| e.into_inner());
    let mut parts: Vec<&str> = ["Ctrl", "Alt", "Shift"].into_iter().filter(|m| p.contains(*m)).collect();
    parts.push(main);
    parts.join("+")
}

fn send(main: &str, down: bool) {
    let c = combo(main);
    if let Some(tx) = TX.get() {
        let _ = tx.lock().unwrap_or_else(|e| e.into_inner()).send((c, main.to_string(), down));
    }
}

/// Starts the hook thread; `on_event` runs on a separate worker thread.
pub fn start<F: Fn(KeyEvent) + Send + 'static>(on_event: F) {
    let (tx, rx) = channel::<KeyEvent>();
    let _ = TX.set(Mutex::new(tx));
    let _ = PRESSED.set(Mutex::new(HashSet::new()));
    let _ = HELD.set(Mutex::new(std::collections::HashMap::new()));
    std::thread::spawn(move || {
        while let Ok(ev) = rx.recv() {
            // (bug hunt B7) one crash in here used to end this thread, and with it every stop key for the rest of the run
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| on_event(ev)));
        }
    });
    #[cfg(windows)]
    std::thread::spawn(|| unsafe { win::run() });
    // (bug hunt F8) the watcher
    #[cfg(windows)]
    std::thread::spawn(|| loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
        let gone = { let mut h = HELD.get().expect("input started").lock().unwrap_or_else(|e| e.into_inner()); if h.is_empty() { continue; } let_go(&mut h, win::is_down) };
        release(gone);
    });
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    unsafe extern "system" fn kb_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let info = unsafe { &*(lparam as *const KBDLLHOOKSTRUCT) };
            let down = wparam as u32 == WM_KEYDOWN || wparam as u32 == WM_SYSKEYDOWN;
            let up = wparam as u32 == WM_KEYUP || wparam as u32 == WM_SYSKEYUP;
            let vk = info.vkCode;
            // Keys sent by keyboard / mouse software (G HUB, Stream Deck macros, …) count too.
            if down || up {
                if let Some(m) = modifier(vk) {
                    held(vk, m, true, down);   // (F8)
                    let mut p = PRESSED.get().expect("input started").lock().unwrap_or_else(|e| e.into_inner());
                    if down { p.insert(m.to_string()); } else { p.remove(m); }
                } else if let Some(name) = key_name(vk) {
                    held(vk, &name, false, down);   // (F8)
                    let first = {
                        let mut p = PRESSED.get().expect("input started").lock().unwrap_or_else(|e| e.into_inner());
                        if down { p.insert(name.clone()) } else { p.remove(&name); true }
                    };
                    // Ignore key-repeat (held keys send many "down" events).
                    if first {
                        send(&name, down);
                    }
                }
            }
        }
        unsafe { CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam) }
    }

    unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let info = unsafe { &*(lparam as *const MSLLHOOKSTRUCT) };
            let msg = wparam as u32;
            let x = ((info.mouseData >> 16) & 0xFFFF) as u16;
            let ev = match msg {
                WM_XBUTTONDOWN => Some((if x == 1 { "Mouse4" } else { "Mouse5" }, true)),
                WM_XBUTTONUP => Some((if x == 1 { "Mouse4" } else { "Mouse5" }, false)),
                WM_MBUTTONDOWN => Some(("Mouse3", true)),
                WM_MBUTTONUP => Some(("Mouse3", false)),
                _ => None,
            };
            if let Some((name, down)) = ev {
                held(match name { "Mouse3" => 0x04, "Mouse4" => 0x05, _ => 0x06 }, name, false, down);   // (F8: VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2)
                send(name, down);
            }
        }
        unsafe { CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam) }
    }

    /// Does Windows say this key or mouse button is down right now? (No, too, while the lock screen has the keyboard.)
    pub fn is_down(vk: u32) -> bool {
        (unsafe { windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(vk as i32) } as u16) & 0x8000 != 0
    }

    pub unsafe fn run() {
        unsafe {
            let hmod = GetModuleHandleW(std::ptr::null());
            let mut kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_proc), hmod, 0);
            let mut ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), hmod, 0);
            if kb.is_null() || ms.is_null() {
                log::error!("could not install keyboard/mouse hooks");
            }
            // (bug hunt B7) Windows takes such a hook away without a word when the PC stalls for a moment, and the stop keys were dead
            // until the next start. So both are set anew every 20 s, the new one first: no key falls in between (one thread does it all)
            SetTimer(std::ptr::null_mut(), 0, 20_000, None);
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                if msg.message == WM_TIMER {
                    let new = (SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_proc), hmod, 0), SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), hmod, 0));
                    let mut gone = false;
                    if !new.0.is_null() { gone |= UnhookWindowsHookEx(kb) == 0 && !kb.is_null(); kb = new.0; }
                    if !new.1.is_null() { gone |= UnhookWindowsHookEx(ms) == 0 && !ms.is_null(); ms = new.1; }
                    if gone { log::warn!("[keys] Windows had taken the stop keys away: they work again"); }
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

pub fn capture(on: bool) {
    if on { *CAPTURE_AT.lock().unwrap_or_else(|e| e.into_inner()) = Some(std::time::Instant::now()); }
    CAPTURE.store(on, Ordering::SeqCst);
}
/// (bug hunt F55) when the waiting for a key began: it ends by itself, so a forgotten "press a key…" can't take a key
/// minutes later
static CAPTURE_AT: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
const CAPTURE_MAX: std::time::Duration = std::time::Duration::from_secs(15);
pub(crate) fn capture_live(on: bool, since: Option<std::time::Instant>, now: std::time::Instant) -> bool { on && since.is_none_or(|t| now.duration_since(t) < CAPTURE_MAX) }
/// Does a trigger wait for its key right now?
pub fn capturing() -> bool {
    let on = CAPTURE.load(Ordering::SeqCst);
    let live = capture_live(on, *CAPTURE_AT.lock().unwrap_or_else(|e| e.into_inner()), std::time::Instant::now());
    if on && !live { CAPTURE.store(false, Ordering::SeqCst); }
    live
}

#[cfg(test)]
mod capture_tests {
    /// bug hunt F8: a held key Windows no longer reports as down is let go after two looks, not after one, and only once
    #[test]
    fn a_key_let_go_behind_the_lock_screen_ends_its_hold() {
        use super::{let_go, Held};
        let mut h = std::collections::HashMap::new();
        h.insert(0x70, Held { name: "F1".into(), modifier: false, misses: 0 });
        h.insert(0x11, Held { name: "Ctrl".into(), modifier: true, misses: 0 });
        assert!(let_go(&mut h, |_| true).is_empty() && h.len() == 2, "still held: nothing happens");
        assert!(let_go(&mut h, |vk| vk == 0x11).is_empty(), "one look that says 'up' is not enough");
        assert!(let_go(&mut h, |_| true).is_empty() && h[&0x70].misses == 0, "down again: the count starts over");
        assert!(let_go(&mut h, |vk| vk == 0x11).is_empty());
        let gone = let_go(&mut h, |vk| vk == 0x11);
        assert_eq!(gone.len(), 1); assert_eq!(gone[0].name, "F1");
        assert!(h.len() == 1 && let_go(&mut h, |vk| vk == 0x11).is_empty(), "let go once only");
    }
    /// bug hunt F55: waiting for a key ends by itself
    #[test]
    fn waiting_for_a_key_ends_by_itself() {
        let t = std::time::Instant::now();
        assert!(super::capture_live(true, Some(t), t + std::time::Duration::from_secs(5)));
        assert!(!super::capture_live(true, Some(t), t + std::time::Duration::from_secs(16)));
        assert!(!super::capture_live(false, Some(t), t));
    }
}
