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
    std::thread::spawn(move || {
        while let Ok(ev) = rx.recv() {
            on_event(ev);
        }
    });
    #[cfg(windows)]
    std::thread::spawn(|| unsafe { win::run() });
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
                    let mut p = PRESSED.get().expect("input started").lock().unwrap_or_else(|e| e.into_inner());
                    if down { p.insert(m.to_string()); } else { p.remove(m); }
                } else if let Some(name) = key_name(vk) {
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
                send(name, down);
            }
        }
        unsafe { CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam) }
    }

    pub unsafe fn run() {
        unsafe {
            let hmod = GetModuleHandleW(std::ptr::null());
            let kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_proc), hmod, 0);
            let ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), hmod, 0);
            if kb.is_null() || ms.is_null() {
                log::error!("could not install keyboard/mouse hooks");
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

pub fn capture(on: bool) {
    CAPTURE.store(on, Ordering::SeqCst);
}
