// 1.123.0 – the app lock (TODO 138, idea 003, the user: "Give the option for an App lock with the first start and in the settings ... lock the App
// with a password so others can't see or do anything with the app unless they type in the password. There should not be any hint of what type of
// app it is when the lock is active. There should also be a timeout when put in wrong 3 times ... the user can recover the password ... without
// using anything that requires an internet connection ... stay locked after every app restart or only after a windows restart or even only if the
// user decides to lock it themself"; picked way 1, a password). Everything stays on this PC in <data>\lock.json: a salted, stretched SHA-256 of
// the password and of the recovery code (shown once), never the password itself. The window draws the lock screen; this file only says yes or no.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
struct Lock {
    salt: String,
    hash: String,
    rsalt: String,
    rhash: String,
    /// when it locks by itself: "start" (every start), "boot" (the first start after Windows started), "self" (only when you lock it)
    when: String,
    /// the Windows start (seconds since 1970) it was last opened in
    boot: u64,
    /// wrong tries in a row, and until when it waits (seconds since 1970)
    fails: u32,
    until: u64,
    /// (bug hunt B13) it is locked right now: closing and starting steamytoy doesn't open it, only the password or the code
    up: bool,
}
fn path() -> std::path::PathBuf { crate::store::data_dir().join("lock.json") }
fn load() -> Option<Lock> { std::fs::read(path()).ok().and_then(|b| serde_json::from_slice::<Lock>(&b).ok()).filter(|l| !l.hash.is_empty()) }
fn save(l: &Lock) -> Result<(), String> {
    let p = path(); let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(l).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) }
/// when Windows started, to the 10 seconds (the same number every time it's asked in one Windows session)
fn boot_time() -> u64 {
    #[cfg(windows)] { let up = unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() } / 1000; (now().saturating_sub(up) + 5) / 10 * 10 }
    #[cfg(not(windows))] { 0 }
}
/// (bug hunt B12) "opened since Windows started": a mark in the registry that Windows itself throws away when you sign out, shut down or
/// restart. The clock above goes on through a normal shutdown (Fast Startup), so the next morning it wasn't locked. One mark per data folder
#[cfg(windows)]
fn mark(set: bool) -> Option<bool> {
    use windows_sys::Win32::System::Registry::*;
    let id = Sha256::digest(crate::store::data_dir().to_string_lossy().to_lowercase().as_bytes());
    let name: Vec<u16> = format!("Software\\steamytoy-session-{}\0", &hex(&id)[..16]).encode_utf16().collect();
    let mut k: HKEY = std::ptr::null_mut();
    unsafe {
        if set {
            let r = RegCreateKeyExW(HKEY_CURRENT_USER, name.as_ptr(), 0, std::ptr::null(), REG_OPTION_VOLATILE, KEY_READ, std::ptr::null(), &mut k, std::ptr::null_mut());
            if r != 0 { return None; }
        } else {
            match RegOpenKeyExW(HKEY_CURRENT_USER, name.as_ptr(), 0, KEY_READ, &mut k) { 0 => {} 2 => return Some(false), _ => return None }
        }
        RegCloseKey(k);
    }
    Some(true)
}
#[cfg(not(windows))]
fn mark(_: bool) -> Option<bool> { None }
/// does it lock at this start? `opened` = the mark (None = can't tell: the clock decides alone)
fn locks(l: &Lock, boot: u64, opened: Option<bool>) -> bool {
    l.up || match l.when.as_str() { "self" => false, "boot" => l.boot.abs_diff(boot) > 20 || opened == Some(false), _ => true }
}
/// some bytes nobody can guess: the time to the nanosecond, the process, the address space and the std's random keys
fn noise(n: usize) -> Vec<u8> {
    use std::hash::{BuildHasher, Hasher};
    let mut out = vec![]; let mut i = 0u64;
    while out.len() < n {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos())); h.write_u32(std::process::id()); h.write_u64(i); h.write_usize(&i as *const u64 as usize);
        out.extend(Sha256::digest(h.finish().to_le_bytes()).iter().copied()); i += 1;
    }
    out.truncate(n); out
}
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
/// 200 000 rounds of SHA-256 over salt + secret: slow enough to make guessing a copied lock.json hard, quick enough to open (about 0.1 s)
fn stretch(salt: &str, secret: &str) -> String {
    let mut h = Sha256::digest(format!("{salt}|{secret}").as_bytes());
    for _ in 0..200_000 { h = Sha256::digest(h); }
    hex(&h)
}
/// a recovery code to write down: 12 letters and digits without the ones that look alike, in three groups (7KQ2-M9XD-4TRP)
fn new_code() -> String {
    const A: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let c: String = noise(12).iter().map(|b| A[*b as usize % A.len()] as char).collect();
    format!("{}-{}-{}", &c[0..4], &c[4..8], &c[8..12])
}
const WAITS: [u64; 4] = [30, 60, 300, 900];

#[derive(Serialize)]
pub(crate) struct LockState { on: bool, when: String, locked: bool, wait: u64 }
/// at the start: is there a lock, and does it lock now
#[tauri::command]
pub(crate) fn lock_state(start: bool) -> LockState {
    let Some(mut l) = load() else { return LockState { on: false, when: String::new(), locked: false, wait: 0 } };
    let b = boot_time();
    let locked = start && locks(&l, b, mark(false));
    if start && !locked { l.boot = b; let _ = save(&l); }
    LockState { on: true, when: l.when.clone(), locked, wait: l.until.saturating_sub(now()) }
}
/// switch it on (or a new password): the recovery code comes back, once
#[tauri::command]
pub(crate) fn lock_set(password: String, when: String, old: Option<String>) -> Result<String, String> {
    if password.chars().count() < 4 { return Err("At least 4 characters.".into()); }
    if let Some(l) = load() { if stretch(&l.salt, old.as_deref().unwrap_or("")) != l.hash { return Err("The old password isn’t right.".into()); } }
    let code = new_code(); let (salt, rsalt) = (hex(&noise(16)), hex(&noise(16)));
    let l = Lock { hash: stretch(&salt, &password), rhash: stretch(&rsalt, &code.replace('-', "")), salt, rsalt, when: if ["start", "boot", "self"].contains(&when.as_str()) { when } else { "start".into() }, boot: boot_time(), fails: 0, until: 0, up: false };
    save(&l)?; mark(true); Ok(code)
}
/// the password at the lock screen: Ok(0) = open, Ok(n) = wrong, wait n seconds (0 when there's no wait yet → Err)
#[tauri::command]
pub(crate) fn lock_try(password: String) -> Result<u64, String> {
    let Some(mut l) = load() else { return Ok(0) };
    let t = now(); if l.until > t { return Err(format!("wait:{}", l.until - t)); }
    if stretch(&l.salt, &password) == l.hash { l.fails = 0; l.until = 0; l.boot = boot_time(); l.up = false; save(&l)?; mark(true); return Ok(0); }
    l.fails += 1;
    let w = if l.fails >= 3 { WAITS[((l.fails - 3) as usize).min(WAITS.len() - 1)] } else { 0 };
    l.until = if w > 0 { t + w } else { 0 }; save(&l)?;
    Err(if w > 0 { format!("wait:{w}") } else { format!("left:{}", 3 - l.fails) })
}
/// forgot it: the recovery code opens it and sets a new password; a new code comes back (the old one is used up)
#[tauri::command]
pub(crate) fn lock_recover(code: String, password: String) -> Result<String, String> {
    let Some(l) = load() else { return Err("There is no lock.".into()) };
    // the code works also while wrong passwords make it wait: 12 characters of 32 can't be guessed, and each try costs the stretch
    let c: String = code.to_uppercase().chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    if stretch(&l.rsalt, &c) != l.rhash { return Err("That code isn’t right.".into()); }
    if password.chars().count() < 4 { return Err("At least 4 characters.".into()); }
    let code = new_code(); let (salt, rsalt) = (hex(&noise(16)), hex(&noise(16)));
    save(&Lock { hash: stretch(&salt, &password), rhash: stretch(&rsalt, &code.replace('-', "")), salt, rsalt, when: l.when, boot: boot_time(), fails: 0, until: 0, up: false })?;
    mark(true);
    Ok(code)
}
/// when it locks by itself (needs no password: it only changes when, never opens anything)
#[tauri::command]
pub(crate) fn lock_when(when: String) -> Result<(), String> {
    let Some(mut l) = load() else { return Err("There is no lock.".into()) };
    if !["start", "boot", "self"].contains(&when.as_str()) { return Err("?".into()); }
    l.when = when; mark(true); save(&l)
}
/// switch it off: only with the password
#[tauri::command]
pub(crate) fn lock_off(password: String) -> Result<(), String> {
    let Some(l) = load() else { return Ok(()) };
    if stretch(&l.salt, &password) != l.hash { return Err("That password isn’t right.".into()); }
    std::fs::remove_file(path()).map_err(|e| e.to_string())
}
/// (bug hunt F39) is the grey lock up? The window says so here; the key hook asks. Before, a locked steamytoy still started the
/// toy on a trigger key or mouse button 4 / 5
static LOCKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn is_locked() -> bool { LOCKED.load(std::sync::atomic::Ordering::SeqCst) }
/// the window's title and the task bar: "Locked" while it's locked, nothing that says what app it is
#[tauri::command]
pub(crate) fn lock_title(locked: bool, app: tauri::AppHandle) {
    use tauri::Manager;
    LOCKED.store(locked, std::sync::atomic::Ordering::SeqCst);   // (bug hunt F39)
    if locked { if let Some(mut l) = load() { if !l.up { l.up = true; let _ = save(&l); } } }   // (B13; only the password or the code takes it back)
    if let Some(w) = app.get_webview_window("main") { let _ = w.set_title(if locked { "Locked" } else { "steamytoy" }); }
    if let Some(t) = app.tray_by_id("main") { let _ = t.set_tooltip(Some(if locked { "Locked" } else { "steamytoy" })); }
}

#[cfg(test)]
mod tests {
    #[test]
    fn it_stays_locked() {
        let l = |when: &str, up| super::Lock { when: when.into(), boot: 1000, up, ..Default::default() };
        // locked by hand: a new start doesn't open it, whatever it's set to
        for w in ["self", "boot", "start"] { assert!(super::locks(&l(w, true), 1000, Some(true))); }
        assert!(!super::locks(&l("self", false), 9000, Some(false)) && super::locks(&l("start", false), 1000, Some(true)));
        // after a Windows restart: also when the clock went on through a normal shutdown (Fast Startup)
        assert!(super::locks(&l("boot", false), 1000, Some(false)) && super::locks(&l("boot", false), 9000, Some(true)) && !super::locks(&l("boot", false), 1000, Some(true)));
        assert!(!super::locks(&l("boot", false), 1000, None));
        // a lock.json from before still counts
        assert!(!serde_json::from_str::<super::Lock>(r#"{"salt":"a","hash":"b","rsalt":"c","rhash":"d","when":"self","boot":1,"fails":0,"until":0}"#).unwrap().up);
        #[cfg(windows)] { assert_eq!(super::mark(true), Some(true)); assert_eq!(super::mark(false), Some(true)); }
    }
    #[test]
    fn a_code_and_a_stretch() {
        let c = super::new_code(); assert_eq!(c.len(), 14); assert_eq!(c.matches('-').count(), 2);
        assert_ne!(super::new_code(), c);
        assert_eq!(super::stretch("a", "b"), super::stretch("a", "b")); assert_ne!(super::stretch("a", "b"), super::stretch("c", "b"));
    }
}
