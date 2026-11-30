//! Diagnostic: install steamytoy's global keyboard hook, send one F13 press, print what the hook saw.
use std::time::Duration;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;

fn main() {
    let (tx, rx) = std::sync::mpsc::channel();
    steamytoy_lib::input::start(move |ev| { let _ = tx.send(ev); });
    std::thread::sleep(Duration::from_millis(600));
    unsafe {
        let mut inputs: [INPUT; 2] = std::mem::zeroed();
        for (k, flags) in [(0usize, 0u32), (1, KEYEVENTF_KEYUP)] {
            inputs[k].r#type = INPUT_KEYBOARD;
            inputs[k].Anonymous.ki = KEYBDINPUT { wVk: VK_F13, wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 };
        }
        let n = SendInput(2, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32);
        println!("sent {n} key events");
    }
    let deadline = std::time::Instant::now() + Duration::from_secs(2);
    while let Some(left) = deadline.checked_duration_since(std::time::Instant::now()) {
        match rx.recv_timeout(left) {
            Ok((combo, main, down)) => println!("hook saw: {combo} ({main}) {}", if down { "down" } else { "up" }),
            Err(_) => break,
        }
    }
}
