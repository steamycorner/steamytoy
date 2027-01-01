//! 1.188.0 (the user, 2026-12-25: "It's an issue of steamytoy ignoring the fact that the PC is currently doing a heavy task with its
//! resources being used for that. There should be a popup telling people that before a script starts generating."): how much of the
//! processor and the graphics card other programs use right now, and which ones. steamytoy and everything it started (its window, its
//! FFmpeg) don't count. Nothing is kept, and only the two numbers go into the log, never a program's name.
use serde::Serialize;

#[derive(Serialize, Default, Clone, Debug)]
pub struct Busy {
    /// percent of the whole processor / of the busiest part of the graphics card, used by other programs
    pub cpu: f64, pub gpu: f64,
    /// (the user: "what about the ram? and vram ?") GB: what's free and all there is, of the PC's memory and of the card the AIs use
    /// (what steamytoy itself holds there counts as free). 0 of 0 = not known
    pub ram: (f64, f64), pub vram: (f64, f64),
    /// the ones that use the most, two of each: name, who started it ("" = nobody worth saying), percent or GB, "cpu" "gpu" "ram" "vram"
    pub top: Vec<(String, String, f64, &'static str)>,
}

#[derive(Clone, Debug)]
struct Proc { pid: u32, parent: u32, name: String, born: u64, used: u64, mem: u64 }

/// programs that only open others: saying them helps nobody
/// Windows itself: nobody can close it, and what it says it holds on the card is wrong (dwm: 20.5 GB while the whole card held 2)
const WINDOWS: [&str; 4] = ["dwm", "csrss", "system", "registry"];
const DOORS: [&str; 14] = ["lsass", "sihost", "taskhostw", "runtimebroker", "explorer", "cmd", "powershell", "pwsh", "conhost", "services", "svchost", "wininit", "winlogon", "openconsole"];

/// a parent is only one if it was there before its child (Windows gives numbers of ended programs to new ones)
fn parent_of<'a>(all: &'a [Proc], p: &Proc) -> Option<&'a Proc> { all.iter().find(|x| x.pid == p.parent && x.pid != p.pid && x.born <= p.born) }

/// `me` and everything it started, and what those started
fn mine(all: &[Proc], me: u32) -> Vec<u32> {
    all.iter().filter(|p| {
        let mut at = Some(*p);
        for _ in 0..12 { match at { Some(x) if x.pid == me => return true, Some(x) => at = parent_of(all, x), None => return false } }
        false
    }).map(|p| p.pid).collect()
}

fn started_by(all: &[Proc], p: &Proc) -> String {
    let mut at = p;
    for _ in 0..6 {
        let Some(x) = parent_of(all, at) else { return String::new() };
        if x.name != p.name && !DOORS.contains(&x.name.to_lowercase().as_str()) { return x.name.clone(); }
        at = x;
    }
    String::new()
}

/// "pid_1234_luid_0x0_0x1_phys_0_eng_3_engtype_VideoDecode" → (1234, everything after the number: one part of one card)
fn gpu_part(s: &str) -> Option<(u32, &str)> { let (pid, part) = s.strip_prefix("pid_")?.split_once('_')?; Some((pid.parse().ok()?, part)) }

/// the busiest part of a card, only what others do there, and how much each of them does on it
fn gpu_of(rows: &[(String, f64)], mine: &[u32]) -> (f64, Vec<(u32, f64)>) {
    let mut parts: std::collections::HashMap<&str, Vec<(u32, f64)>> = Default::default();
    for (n, v) in rows { if let Some((pid, part)) = gpu_part(n) && !mine.contains(&pid) && *v > 0.0 { parts.entry(part).or_default().push((pid, *v)); } }
    parts.into_values().map(|l| (l.iter().map(|x| x.1).sum::<f64>().min(100.0), l)).max_by(|a, b| a.0.total_cmp(&b.0)).unwrap_or_default()
}

/// `lists`: what, from how much on it's worth a line, and who uses how much
fn top_of(all: &[Proc], lists: &[(&'static str, f64, &[(u32, f64)])]) -> Vec<(String, String, f64, &'static str)> {
    let mut every = vec![];
    for &(what, least, l) in lists {
        let mut out: Vec<(String, String, f64, &'static str)> = vec![];
        for (pid, v) in l {
            let Some(p) = all.iter().find(|p| p.pid == *pid).filter(|p| !WINDOWS.contains(&p.name.to_lowercase().as_str())) else { continue };
            let by = started_by(all, p);
            match out.iter_mut().find(|o| o.0 == p.name && o.1 == by) { Some(o) => o.2 += v, None => out.push((p.name.clone(), by, *v, what)) }
        }
        out.retain(|o| o.2 >= least); out.sort_by(|a, b| b.2.total_cmp(&a.2)); out.truncate(2); every.extend(out);
    }
    every
}

/// what others hold on one card: "luid_0x00000000_0x0000D2C5_phys_0" is the card, "pid_1234_luid_…" one program on it. GB: free for steamytoy, and who holds how much
fn vram_of(card: &str, all: f64, held: &[(String, f64)], by: &[(String, f64)], mine: &[u32]) -> (f64, Vec<(u32, f64)>) {
    let on = |s: &str| s.to_lowercase().starts_with(&card.to_lowercase());
    let who: Vec<(u32, f64)> = by.iter().filter_map(|(n, v)| gpu_part(n).filter(|x| on(x.1)).map(|x| (x.0, v / GB))).collect();
    let ours: f64 = who.iter().filter(|x| mine.contains(&x.0)).map(|x| x.1).sum(); let used: f64 = held.iter().filter(|x| on(&x.0)).map(|x| x.1 / GB).sum();
    // (nobody holds more than all of them together: such a number is Windows' mistake)
    ((all - (used - ours).max(0.0)).clamp(0.0, all), who.into_iter().filter(|x| !mine.contains(&x.0) && x.1 <= used + 0.05).collect())
}
const GB: f64 = 1024.0 * 1024.0 * 1024.0;

#[cfg(windows)]
mod win {
    use super::Proc;
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows_sys::Win32::System::Performance::*;
    use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows_sys::Win32::System::Threading::{GetProcessTimes, GetSystemTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    fn n(f: FILETIME) -> u64 { (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64 }
    fn zero() -> FILETIME { FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 } }

    /// (time all cores had, time they had nothing to do)
    pub fn whole() -> Option<(u64, u64)> {
        let (mut i, mut k, mut u) = (zero(), zero(), zero());
        // SAFETY: three places for the answer, alive during the call
        if unsafe { GetSystemTimes(&mut i, &mut k, &mut u) } == 0 { return None; }
        Some((n(k) + n(u), n(i)))   // (the kernel's time has the idle time in it)
    }

    /// (free, all) of the PC's memory, in GB
    pub fn ram() -> (f64, f64) {
        // SAFETY: the place knows its own size
        unsafe { let mut m: MEMORYSTATUSEX = std::mem::zeroed(); m.dwLength = size_of::<MEMORYSTATUSEX>() as u32;
            if GlobalMemoryStatusEx(&mut m) == 0 { return (0.0, 0.0); } (m.ullAvailPhys as f64 / super::GB, m.ullTotalPhys as f64 / super::GB) }
    }

    /// the card the AIs use (DirectML takes the first one): its name in the counters, its own memory in GB. None = a chip inside the processor, it has none of its own
    pub fn card() -> Option<(String, f64)> {
        use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
        // SAFETY: plain questions to Windows, everything it hands out is let go by itself
        let d = unsafe { let f: IDXGIFactory1 = CreateDXGIFactory1().ok()?; f.EnumAdapters1(0).ok()?.GetDesc1().ok()? };
        let all = d.DedicatedVideoMemory as f64 / super::GB; if d.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 || all < 1.0 { return None; }
        Some((format!("luid_0x{:08X}_0x{:08X}", d.AdapterLuid.HighPart, d.AdapterLuid.LowPart), all))
    }

    pub fn programs() -> Vec<Proc> {
        let mut out = vec![];
        // SAFETY: the list is closed below; the entry knows its own size, every program's handle is closed again
        unsafe {
            let h = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0); if h == INVALID_HANDLE_VALUE { return out; }
            let mut e: PROCESSENTRY32W = std::mem::zeroed(); e.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut on = Process32FirstW(h, &mut e);
            while on != 0 {
                let name = String::from_utf16_lossy(&e.szExeFile[..e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len())]);
                let name = if name.to_lowercase().ends_with(".exe") { name[..name.len() - 4].to_string() } else { name };
                let (mut born, mut used, mut mem) = (0, 0, 0);
                let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, e.th32ProcessID);
                if !p.is_null() {
                    let (mut c, mut x, mut k, mut u) = (zero(), zero(), zero(), zero());
                    if GetProcessTimes(p, &mut c, &mut x, &mut k, &mut u) != 0 { born = n(c); used = n(k) + n(u); }
                    let mut m: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
                    if K32GetProcessMemoryInfo(p, &mut m, size_of::<PROCESS_MEMORY_COUNTERS>() as u32) != 0 { mem = m.WorkingSetSize as u64; }
                    CloseHandle(p);
                }
                if e.th32ProcessID != 0 { out.push(Proc { pid: e.th32ProcessID, parent: e.th32ParentProcessID, name, born, used, mem }); }
                on = Process32NextW(h, &mut e);
            }
            CloseHandle(h);
        }
        out
    }

    /// the graphics card, the way the Task Manager counts it. Two looks with some time between them make a number
    pub struct Gpu { q: PDH_HQUERY, c: [PDH_HCOUNTER; 3] }
    impl Gpu {
        pub fn new() -> Option<Gpu> {
            let mut g = Gpu { q: std::ptr::null_mut(), c: [std::ptr::null_mut(); 3] };
            // SAFETY: every path ends with a zero; `q` is closed when `g` goes. One the PC doesn't have stays empty
            unsafe {
                if PdhOpenQueryW(std::ptr::null(), 0, &mut g.q) != 0 { g.q = std::ptr::null_mut(); return None; }
                for (i, p) in ["\\GPU Engine(*)\\Utilization Percentage\0", "\\GPU Adapter Memory(*)\\Dedicated Usage\0", "\\GPU Process Memory(*)\\Dedicated Usage\0"].iter().enumerate() {
                    let path: Vec<u16> = p.encode_utf16().collect(); if PdhAddEnglishCounterW(g.q, path.as_ptr(), 0, &mut g.c[i]) != 0 { g.c[i] = std::ptr::null_mut(); }
                }
                PdhCollectQueryData(g.q);
            }
            Some(g)
        }
        /// how busy each part is · what's held on each card · … by each program (bytes)
        pub fn rows(&self) -> [Vec<(String, f64)>; 3] { if unsafe { PdhCollectQueryData(self.q) } != 0 { return Default::default(); } [self.of(0), self.of(1), self.of(2)] }
        fn of(&self, i: usize) -> Vec<(String, f64)> {
            let c = self.c[i]; if c.is_null() { return vec![]; }
            // SAFETY: first the size it needs, then a place of that size (u64s, so it lies right for its rows); every row's name points into that place
            unsafe {
                let (mut size, mut count) = (0u32, 0u32);
                PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, std::ptr::null_mut());
                if size == 0 { return vec![]; }
                let mut buf = vec![0u64; size as usize / 8 + 1]; let at = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
                if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, at) != 0 { return vec![]; }
                std::slice::from_raw_parts(at, count as usize).iter().filter(|r| r.FmtValue.CStatus <= 1 && !r.szName.is_null()).map(|r| {
                    let mut l = 0; while *r.szName.add(l) != 0 { l += 1; }
                    (String::from_utf16_lossy(std::slice::from_raw_parts(r.szName, l)), r.FmtValue.Anonymous.doubleValue)
                }).collect()
            }
        }
    }
    impl Drop for Gpu { fn drop(&mut self) { if !self.q.is_null() { unsafe { PdhCloseQuery(self.q); } } } }
}

/// looks twice, `ms` apart. `own` = steamytoy's own work counts too (it's upscaling a video)
#[cfg(windows)]
pub fn look(ms: u64, own: bool) -> Option<Busy> {
    let g = win::Gpu::new(); let (a, was) = (win::whole()?, win::programs());
    std::thread::sleep(std::time::Duration::from_millis(ms));
    let (b, all) = (win::whole()?, win::programs()); let [gpu, held, holds] = g.map_or(Default::default(), |g| g.rows());
    let time = b.0.saturating_sub(a.0) as f64; if time <= 0.0 { return None; }
    let ours_all = mine(&all, std::process::id()); let me = if own { vec![] } else { ours_all.clone() };
    let part = |p: &Proc| was.iter().find(|w| w.pid == p.pid && w.born == p.born).map_or(0.0, |w| p.used.saturating_sub(w.used) as f64 / time * 100.0);
    let ours: f64 = all.iter().filter(|p| me.contains(&p.pid)).map(part).sum();
    let busy = (time - b.1.saturating_sub(a.1) as f64) / time * 100.0;
    let mut cpu: Vec<(u32, f64)> = all.iter().filter(|p| !me.contains(&p.pid)).map(|p| (p.pid, part(p))).filter(|x| x.1 >= 0.5).collect();
    cpu.sort_by(|a, b| b.1.total_cmp(&a.1));
    let (g, by) = gpu_of(&gpu, &me);
    let mem: Vec<(u32, f64)> = all.iter().filter(|p| !ours_all.contains(&p.pid)).map(|p| (p.pid, p.mem as f64 / GB)).collect();
    let (vram, holds) = win::card().filter(|_| !held.is_empty()).map_or(((0.0, 0.0), vec![]), |(card, all)| { let (free, l) = vram_of(&card, all, &held, &holds, &ours_all); ((free, all), l) });
    Some(Busy { cpu: (busy - ours).clamp(0.0, 100.0), gpu: g, ram: win::ram(), vram, top: top_of(&all, &[("cpu", 5.0, &cpu), ("gpu", 5.0, &by), ("ram", 0.5, &mem), ("vram", 0.3, &holds)]) })
}
#[cfg(not(windows))]
pub fn look(_: u64, _: bool) -> Option<Busy> { None }

/// None = nothing to say (a check of ours that must not be asked: STEAMYTOY_BUSY=off)
#[tauri::command]
pub async fn pc_busy(own: Option<bool>) -> Result<Option<Busy>, String> {
    if std::env::var("STEAMYTOY_BUSY").is_ok_and(|v| v == "off") { return Ok(None); }
    tauri::async_runtime::spawn_blocking(move || look(500, own == Some(true))).await.map_err(|e| e.to_string())
}
/// the popup came: the numbers for the problem report, no names
#[tauri::command]
pub fn pc_busy_said(cpu: f64, gpu: f64, ram: f64, vram: f64, go: bool) { log::info!("[busy] other programs: processor {cpu:.0} %, graphics card {gpu:.0} %; free: {ram:.1} GB, on the card {vram:.1} GB: {}", if go { "started anyway" } else { "not now" }); }

#[cfg(test)]
mod tests {
    use super::*;
    fn p(pid: u32, parent: u32, name: &str, born: u64) -> Proc { Proc { pid, parent, name: name.into(), born, used: 0, mem: 0 } }

    #[test]
    fn what_steamytoy_started_is_its_own() {
        let all = [p(1, 0, "explorer", 1), p(10, 1, "steamytoy", 5), p(11, 10, "msedgewebview2", 6), p(12, 11, "msedgewebview2", 7), p(13, 10, "ffmpeg", 9),
            p(20, 1, "pythonw", 4), p(21, 20, "pythonw", 5), p(22, 21, "ffmpeg", 8), p(30, 10, "old", 2)];   // (30: older than its "parent", which only got a used number)
        assert_eq!(mine(&all, 10), [10, 11, 12, 13]);
        assert_eq!(started_by(&all, &all[7]), "pythonw");
        assert_eq!(started_by(&all, &all[5]), "", "the desktop opened it: not worth saying");
        let t = top_of(&all, &[("cpu", 5.0, &[(22, 40.0), (20, 3.0)]), ("gpu", 5.0, &[(1, 60.0)])]);
        assert_eq!(t.len(), 2); assert_eq!((t[0].0.as_str(), t[0].1.as_str(), t[0].3), ("ffmpeg", "pythonw", "cpu"));
    }
    #[test]
    fn the_card_counts_its_busiest_part_without_steamytoy() {
        let r = |p: u32, e: &str, v: f64| (format!("pid_{p}_luid_0x0_0x1_phys_0_eng_{e}"), v);
        let rows = [r(5, "0_engtype_3D", 40.0), r(6, "0_engtype_3D", 30.0), r(10, "0_engtype_3D", 25.0), r(5, "3_engtype_VideoDecode", 20.0), r(10, "3_engtype_VideoDecode", 80.0)];
        let (v, by) = gpu_of(&rows, &[10]);
        assert_eq!(v, 70.0); assert_eq!(by.len(), 2);
        assert_eq!(gpu_of(&[], &[]).0, 0.0);
    }
    #[test]
    fn what_is_left_on_the_card() {
        let r = |n: &str, gb: f64| (n.to_string(), gb * GB);
        let held = [r("luid_0x00000000_0x0000d2c5_phys_0", 20.0), r("luid_0x00000000_0x00009999_phys_0", 3.0)];
        let by = [r("pid_5_luid_0x00000000_0x0000D2C5_phys_0", 17.0), r("pid_10_luid_0x00000000_0x0000D2C5_phys_0", 2.0), r("pid_6_luid_0x00000000_0x00009999_phys_0", 3.0), r("pid_7_luid_0x00000000_0x0000D2C5_phys_0", 33.0)];
        let (free, who) = vram_of("luid_0x00000000_0x0000D2C5", 24.0, &held, &by, &[10]);
        assert!((free - 6.0).abs() < 1e-9, "20 held, 2 of them ours: {free}"); assert_eq!(who.len(), 1); assert_eq!(who[0].0, 5);
        assert_eq!(vram_of("luid_0x0_0x1", 8.0, &held, &by, &[]).0, 8.0);
    }
    /// a real look at this PC: with four threads working hard in this very program, `own` sees them and the normal look doesn't
    #[cfg(windows)]
    #[test]
    fn a_real_look() {
        let on = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(true));
        for _ in 0..4 { let on = on.clone(); std::thread::spawn(move || while on.load(std::sync::atomic::Ordering::Relaxed) { std::hint::spin_loop(); }); }
        let b = look(400, true).unwrap(); let others = look(400, false).unwrap(); on.store(false, std::sync::atomic::Ordering::Relaxed);
        eprintln!("with own {b:?}\nothers {others:?}");
        assert!((0.0..=100.0).contains(&b.cpu) && (0.0..=100.0).contains(&b.gpu) && b.cpu > 0.0);
        assert!(b.ram.1 > 1.0 && b.ram.0 > 0.0 && b.ram.0 < b.ram.1 && b.vram.0 <= b.vram.1, "{b:?}");
        assert!(!others.top.iter().any(|t| t.0.starts_with("steamytoy_lib")), "{others:?}");
    }
}
