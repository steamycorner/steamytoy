//! The toy side: Buttplug (Bluetooth only) built in, one active toy, auto-reconnect.

use crate::store::{now_secs, SettingsStore, ToySettings};
use buttplug_client::{
    device::{ClientDeviceCommandValue, ClientDeviceFeature, ClientDeviceOutputCommand},
    ButtplugClient, ButtplugClientDevice, ButtplugClientEvent,
};
use buttplug_client_in_process::ButtplugInProcessClientConnectorBuilder;
use buttplug_core::message::{InputType, OutputType};
use buttplug_server::{device::{hardware::communication::HardwareCommunicationManagerBuilder, ServerDeviceManager, ServerDeviceManagerBuilder}, ButtplugServerBuilder};
use buttplug_server_device_config::load_protocol_configs;
use buttplug_server_hwmgr_btleplug::BtlePlugCommunicationManagerBuilder;
use futures::StreamExt;
use parking_lot::Mutex;
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Vibrate,
    Stroke,
}
impl Kind {
    pub fn as_str(&self) -> &'static str {
        match self { Kind::Vibrate => "vibrate", Kind::Stroke => "stroke" }
    }
}

#[derive(Clone)]
enum Handle {
    /// a real toy, and the exact functions steamytoy drives on it (see OutputPlan)
    Bp(ButtplugClientDevice, Vec<ClientDeviceFeature>),
    Sim,
}

#[derive(Clone)]
struct Toy {
    id: String,
    name: String,
    kind: Kind,
    handle: Handle,
    since: i64,
    plan: OutputPlan,
    /// 1.4.2 – its air pump (Constrict), if it has one – only ever driven through the AirGate
    air: Option<ClientDeviceFeature>,
}

// ------------------------------------------------------------ the air pump (1.4.2)
//
// The Lovense Max / Max 2 squeeze with an air pump: Buttplug's Constrict, 4 levels (0 = off … 3), "Air:Level:n".
// User: "Does the Lovense max 2 work well with our setup?" → "Yes, plan it" → "I have ordered it now". Off unless the
// toy's switch is on. The page says which level the music wants (song parts / intensity, every second); these rules
// sit here, right before Bluetooth, whatever the page asks:
//   · never above the toy's top level (1–3) · a change at most every 2.5 s (the pump needs seconds) – letting go always
//     at once · squeezed at most 30 s in a row, then 10 s let go · no word from the page for 3 s → let go (a hang, a
//     closed window) · every stop, a disconnect and closing steamytoy let go (d.stop() covers every function).
pub const AIR_GAP: Duration = Duration::from_millis(2500);
pub const AIR_HOLD: Duration = Duration::from_secs(30);
pub const AIR_REST: Duration = Duration::from_secs(10);
pub const AIR_QUIET: Duration = Duration::from_secs(3);
#[derive(Default, Clone, Debug)]
pub struct AirGate {
    /// the level the toy has now
    pub sent: i32,
    changed: Option<std::time::Instant>,
    on_since: Option<std::time::Instant>,
    rest_until: Option<std::time::Instant>,
    heard: Option<std::time::Instant>,
}
impl AirGate {
    /// The page asks for `want` (0 when the switch is off); Some(level) = send it now.
    pub fn ask(&mut self, want: i32, top: i32, now: std::time::Instant) -> Option<i32> {
        self.heard = Some(now);
        let mut lv = want.clamp(0, top.clamp(0, 3));
        if self.rest_until.is_some_and(|r| now < r) { lv = 0; } else { self.rest_until = None; }
        if lv > 0 && self.on_since.is_some_and(|s| now.duration_since(s) >= AIR_HOLD) { self.rest_until = Some(now + AIR_REST); lv = 0; }
        self.apply(lv, now)
    }
    /// Every second, whether the page speaks or not: the hold limit and the quiet page.
    pub fn tick(&mut self, now: std::time::Instant) -> Option<i32> {
        if self.sent <= 0 { return None; }
        let quiet = self.heard.map_or(true, |h| now.duration_since(h) > AIR_QUIET);
        let held = self.on_since.is_some_and(|s| now.duration_since(s) >= AIR_HOLD);
        if held { self.rest_until = Some(now + AIR_REST); }
        if quiet || held { self.apply(0, now) } else { None }
    }
    fn apply(&mut self, lv: i32, now: std::time::Instant) -> Option<i32> {
        if lv == self.sent { return None; }
        if lv != 0 && self.changed.is_some_and(|c| now.duration_since(c) < AIR_GAP) { return None; }
        self.sent = lv; self.changed = Some(now);
        if lv > 0 { self.on_since.get_or_insert(now); } else { self.on_since = None; }
        Some(lv)
    }
    /// after a stop (the toy let go of everything)
    pub fn reset(&mut self) { let r = self.rest_until; *self = Self::default(); self.rest_until = r; }
}

// ------------------------------------------------------------ what steamytoy drives on a toy
//
// Toys can have many functions: several vibration motors, rotation, thrusting, an air pump, heating,
// lights – strokers can have extra axes (twist, roll, pitch …). steamytoy is made for two things, a
// vibration level and a stroke position. When a toy connects it decides ONCE which functions get
// those, and never touches the rest (only "stop", which stops everything on the toy). So a toy
// steamytoy was never tested with can't be driven in a surprising way – e.g. a multi-axis stroker's
// twist axis doesn't copy every stroke.

/// Every kind of output Buttplug knows (a newer Buttplug's extra kinds are simply ignored).
const ALL_OUTPUTS: [OutputType; 9] = [
    OutputType::Vibrate, OutputType::Rotate, OutputType::Oscillate, OutputType::Constrict, OutputType::Temperature,
    OutputType::Led, OutputType::Spray, OutputType::Position, OutputType::HwPositionWithDuration,
];

/// One function of a toy, as far as the plan needs it.
#[derive(Clone, Debug)]
pub struct FeatureDesc {
    pub index: u32,
    pub description: String,
    pub outputs: Vec<OutputType>,
}

/// The decision: which output type goes to which functions.
#[derive(Clone, Debug, PartialEq)]
pub struct OutputPlan {
    pub kind: Kind,
    /// Vibrate / Oscillate / Rotate carry the vibration level; HwPositionWithDuration / Position the stroke
    pub output: OutputType,
    /// the functions (feature indexes) that get it
    pub features: Vec<u32>,
    /// for the window: "vibration (2 motors)"
    pub uses: String,
    /// for the window: what the toy also has and steamytoy leaves alone
    pub unused: Vec<String>,
}

fn output_name(o: OutputType) -> &'static str {
    match o {
        OutputType::Vibrate => "vibration",
        OutputType::Rotate => "rotation",
        OutputType::Oscillate => "thrusting",
        OutputType::Constrict => "air pump",
        OutputType::Temperature => "heating",
        OutputType::Led => "lights",
        OutputType::Spray => "spray",
        OutputType::Position | OutputType::HwPositionWithDuration => "position",
        #[allow(unreachable_patterns)]
        _ => "other function",
    }
}

/// Words in a function's description that mean "not the main up-and-down stroke".
fn is_extra_axis(desc: &str) -> bool {
    let d = desc.to_lowercase();
    ["twist", "roll", "pitch", "rotat", "surge", "sway", "valve", "suck", "r0", "r1", "r2", "l1", "l2"].iter().any(|w| d.contains(w))
}
fn is_main_stroke(desc: &str) -> bool {
    let d = desc.to_lowercase();
    ["stroke", "up/down", "up-down", "updown", "linear", "l0", "insert"].iter().any(|w| d.contains(w))
}

/// Decide what steamytoy drives on a toy with these functions. None = nothing it can use.
pub fn plan_outputs(features: &[FeatureDesc]) -> Option<OutputPlan> {
    let with = |o: OutputType| -> Vec<&FeatureDesc> {
        let mut v: Vec<&FeatureDesc> = features.iter().filter(|f| f.outputs.contains(&o)).collect();
        v.sort_by_key(|f| f.index);
        v
    };
    let describe = |f: &FeatureDesc, o: OutputType| -> String {
        let d = f.description.trim();
        if d.is_empty() { output_name(o).to_string() } else { format!("{} ({})", output_name(o), d.to_lowercase()) }
    };
    // 1. a stroker: ONE position axis – the main up-and-down one
    let pos_type = if !with(OutputType::HwPositionWithDuration).is_empty() { Some(OutputType::HwPositionWithDuration) }
        else if !with(OutputType::Position).is_empty() { Some(OutputType::Position) } else { None };
    let (kind, output, chosen): (Kind, OutputType, Vec<u32>) = if let Some(pt) = pos_type {
        let axes = with(pt);
        let main = axes.iter().find(|f| is_main_stroke(&f.description))
            .or_else(|| axes.iter().find(|f| !is_extra_axis(&f.description)))
            .or(axes.first())
            .map(|f| f.index)?;
        (Kind::Stroke, pt, vec![main])
    } else {
        // 2. a vibrator: every vibration motor – or, without one, thrusting, else rotation, as the "level"
        let o = [OutputType::Vibrate, OutputType::Oscillate, OutputType::Rotate].into_iter().find(|o| !with(*o).is_empty())?;
        (Kind::Vibrate, o, with(o).iter().map(|f| f.index).collect())
    };
    let uses = match (kind, chosen.len()) {
        (Kind::Stroke, _) => {
            let f = features.iter().find(|f| f.index == chosen[0]);
            match f.map(|f| f.description.trim().to_lowercase()).filter(|d| !d.is_empty()) {
                Some(d) if d != "stroke" => format!("stroke ({d})"),
                _ => "stroke".to_string(),
            }
        }
        (_, 1) => output_name(output).to_string(),
        (_, n) => format!("{} ({n} motors)", output_name(output)),
    };
    // everything else the toy has, left alone
    let mut unused: Vec<String> = vec![];
    for f in features {
        for &o in &ALL_OUTPUTS {
            if !f.outputs.contains(&o) || (chosen.contains(&f.index) && o == output) {
                continue;
            }
            // the other position type on the chosen axis is the same axis – not an extra function
            if chosen.contains(&f.index) && matches!(o, OutputType::Position | OutputType::HwPositionWithDuration) && kind == Kind::Stroke {
                continue;
            }
            let name = if matches!(o, OutputType::Position | OutputType::HwPositionWithDuration) { describe(f, o) } else { output_name(o).to_string() };
            if !unused.contains(&name) {
                unused.push(name);
            }
        }
    }
    Some(OutputPlan { kind, output, features: chosen, uses, unused })
}

/// The "level" command (0..1) for a vibrator-like output.
pub(crate) fn level_cmd(o: OutputType, level: f64) -> Option<ClientDeviceOutputCommand> {
    let v = ClientDeviceCommandValue::Percent(level.clamp(0.0, 1.0));
    match o {
        OutputType::Vibrate => Some(ClientDeviceOutputCommand::Vibrate(v)),
        OutputType::Oscillate => Some(ClientDeviceOutputCommand::Oscillate(v)),
        OutputType::Rotate => Some(ClientDeviceOutputCommand::Rotate(v)),
        _ => None,
    }
}

/// The toy's functions as the plan sees them.
fn describe_features(d: &ButtplugClientDevice) -> Vec<FeatureDesc> {
    let mut list: Vec<FeatureDesc> = vec![];
    for o in ALL_OUTPUTS {
        for f in d.outputs(o) {
            let idx = f.feature_index();
            match list.iter_mut().find(|x| x.index == idx) {
                Some(x) => if !x.outputs.contains(&o) { x.outputs.push(o) },
                None => list.push(FeatureDesc { index: idx, description: f.feature().description().clone(), outputs: vec![o] }),
            }
        }
    }
    list.sort_by_key(|f| f.index);
    list
}

#[derive(Serialize, Clone)]
pub struct ToyInfo {
    pub name: String,
    pub kind: Kind,
    pub tested: bool,
    pub battery: Option<u32>,
    pub since: i64,
    pub sim: bool,
    /// what steamytoy drives on it, e.g. "vibration (2 motors)"
    pub uses: String,
    /// what it also has and steamytoy leaves alone
    pub unused: Vec<String>,
}

#[derive(Serialize, Clone)]
pub struct LogLine {
    pub t: i64,
    pub level: String,
    pub msg: String,
}

#[derive(Serialize, Clone)]
pub struct ToyStatus {
    /// "starting" | "searching" | "connected" | "lost" | "nobluetooth"
    pub state: String,
    pub toy: Option<ToyInfo>,
    pub lost: Option<String>,
    pub lost_at: i64,
    pub pending: Option<String>,
    pub log: Vec<LogLine>,
    /// No toy and the one-minute search is over: Bluetooth isn't scanning until "Search again".
    pub paused: bool,
    /// While searching: when the search ends (unix seconds), for the countdown. 0 otherwise.
    pub search_ends: i64,
    /// the toy was disconnected with the Disconnect button (no help needed, no auto-reconnect)
    pub by_you: bool,
    /// a toy is connected and steamytoy is looking for another one ("Look for another toy")
    pub looking: bool,
    /// 1.16.1 – the PC's Bluetooth is in trouble, so nothing searches by itself: "" | "hung" (a toy connected, never said its
    /// battery level and was gone within 30 s) | "failed" (Windows says the adapter has failed)
    pub trouble: &'static str,
}

pub fn is_tested(name: &str) -> bool {
    let n = name.to_lowercase();
    n.contains("gush 2") || n.contains("handy 2 pro")
}

#[derive(Default)]
struct Inner {
    client: Option<Arc<ButtplugClient>>,
    /// the engine's device manager – on exit it hangs up every toy (see shutdown)
    devices: Option<Arc<ServerDeviceManager>>,
    active: Option<Toy>,
    others: Vec<Toy>,
    lost: Option<(String, Kind)>,
    lost_at: i64,
    pending: Option<String>,
    battery: Option<u32>,
    started: bool,
    adapter_ok: bool,
    /// Is a Bluetooth scan running right now?
    scanning: bool,
    last_scan_change: Option<std::time::Instant>,
    /// The search window: scanning only happens until then (None = not searching).
    search_until: Option<std::time::Instant>,
    search_ends: i64,
    search_gen: u64,
    /// the toy the Disconnect button is hanging up right now (its removal isn't a "lost")
    manual: Option<String>,
    /// the last toy was disconnected by the user
    by_you: bool,
    /// "Look for another toy": a one-minute scan while a toy is connected (normally there's no scan then)
    extra: bool,
    /// steamytoy is closing: a toy going away now is expected – no reconnect
    exiting: bool,
    /// the toy connected right now never answered the question for its battery level
    quiet: bool,
    trouble: &'static str,
}

impl Inner {
    fn searching(&self) -> bool {
        self.search_until.map(|t| std::time::Instant::now() < t).unwrap_or(false)
    }
}

/// 1.16.1 (user: "We need to make sure that a driver crash like that does not happen"): the RZ616 hung again – the toy connected,
/// didn't answer, dropped 13 s later, and steamytoy searched for a minute right into it. steamytoy can't keep a driver from
/// failing, it only stops loading one that doesn't answer any more.
pub fn link_hung(quiet: bool, secs: i64) -> bool { quiet && secs <= 30 }

/// What Windows says about the PC's Bluetooth adapters (USB or built in; not the paired devices below them):
/// true = there is one, and every one of them has failed. Switched off or not there at all is something else.
#[cfg(windows)]
pub fn adapter_failed() -> bool {
    #[link(name = "cfgmgr32")]
    unsafe extern "system" {
        fn CM_Get_Device_ID_List_SizeW(len: *mut u32, filter: *const u16, flags: u32) -> u32;
        fn CM_Get_Device_ID_ListW(filter: *const u16, buf: *mut u16, len: u32, flags: u32) -> u32;
        fn CM_Locate_DevNodeW(dev: *mut u32, id: *const u16, flags: u32) -> u32;
        fn CM_Get_DevNode_Status(status: *mut u32, problem: *mut u32, dev: u32, flags: u32) -> u32;
    }
    const PRESENT_OF_CLASS: u32 = 0x100 | 0x200;
    const HAS_PROBLEM: u32 = 0x400;
    let class: Vec<u16> = "{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\0".encode_utf16().collect();
    let mut states: Vec<Option<u32>> = vec![];
    // SAFETY: plain reads; every buffer lives longer than its call, the sizes are theirs
    unsafe {
        let mut n = 0u32;
        if CM_Get_Device_ID_List_SizeW(&mut n, class.as_ptr(), PRESENT_OF_CLASS) != 0 || n == 0 { return false; }
        let mut buf = vec![0u16; n as usize];
        if CM_Get_Device_ID_ListW(class.as_ptr(), buf.as_mut_ptr(), n, PRESENT_OF_CLASS) != 0 { return false; }
        for id in buf.split(|c| *c == 0).filter(|s| !s.is_empty()) {
            if String::from_utf16_lossy(id).to_uppercase().starts_with("BTH") { continue; }
            let id: Vec<u16> = id.iter().copied().chain([0]).collect();
            let (mut dev, mut st, mut pr) = (0u32, 0u32, 0u32);
            if CM_Locate_DevNodeW(&mut dev, id.as_ptr(), 0) == 0 && CM_Get_DevNode_Status(&mut st, &mut pr, dev, 0) == 0 {
                states.push((st & HAS_PROBLEM != 0).then_some(pr));
            }
        }
    }
    all_failed(&states)
}
#[cfg(not(windows))]
pub fn adapter_failed() -> bool { false }
/// 10 = it can't start, 31 = not working properly, 43 = Windows stopped it. (22 = switched off by someone: not a failure)
fn all_failed(states: &[Option<u32>]) -> bool { !states.is_empty() && states.iter().all(|s| matches!(s, Some(10 | 31 | 43))) }

/// Minimum time between two scan starts/stops. Switching the scan on and off quickly can crash
/// some Bluetooth drivers (it took the RZ616 adapter down once during testing).
const SCAN_GAP: Duration = Duration::from_secs(5);
/// While searching, the scan is restarted this often (clears Buttplug's "already tried" list).
const SCAN_REFRESH_TICKS: u64 = 18; // × 10 s = 3 min
/// How long one search runs. Without a toy after that, the scan stops (less load on the radio, and
/// the window doesn't say "Searching…" forever) until "Search again" – or a toy that was lost.
pub const SEARCH_WINDOW: Duration = Duration::from_secs(60);

/// The latest command per output. The engine / window only put commands here; the worker task sends
/// them to the toy one at a time. If the toy is slow, older commands are replaced ("latest wins"), so
/// nothing piles up and no caller ever waits on Bluetooth.
#[derive(Default)]
struct Mailbox {
    vibe: Option<f64>,
    stroke: Option<(f64, u32, std::time::Instant)>,
    stop: bool,
    /// 1.4.2 – the air pump's level (already through the AirGate)
    air: Option<i32>,
}

/// The last stroke move that went to the toy: from, to (0..1), when, how long (ms).
type StrokeMove = (f64, f64, std::time::Instant, u32);

/// Strokers – the last safety gate before Bluetooth, for every kind of move (scripts, patterns, sound mode, tests):
/// a move never goes faster than the toy's speed limit. The distance counts from where the toy really is now (the
/// last move followed in time – one cut off half way is still under way), not from where the last command pointed.
/// Unknown (first move, after a stop, or long ago): the worst case, the far end. Returns the duration and the start.
pub fn safe_stroke_ms(last: Option<StrokeMove>, now: std::time::Instant, pos: f64, want_ms: u32, limit: f64) -> (u32, f64) {
    let from = match last {
        Some((a, b, at, d)) if now.duration_since(at) < Duration::from_secs(10) => {
            let f = (now.duration_since(at).as_secs_f64() * 1000.0 / d.max(1) as f64).min(1.0);
            Some(a + (b - a) * f)
        }
        _ => None,
    };
    let dist = match from { Some(f) => (pos - f).abs(), None => pos.max(1.0 - pos) };
    let per_ms = limit.clamp(0.05, 1.0) * crate::engine::FULL_STROKE_SPEED / 100.0 / 1000.0;
    let min = (dist / per_ms).ceil() as u32;
    (want_ms.max(min).max(20), from.unwrap_or(pos))
}

pub struct ToyManager {
    app: AppHandle,
    settings: Arc<SettingsStore>,
    inner: Mutex<Inner>,
    log: Mutex<VecDeque<LogLine>>,
    mailbox: Mutex<Mailbox>,
    /// strokers: the last move sent (for the speed limit gate)
    stroke_gate: Mutex<Option<StrokeMove>>,
    wake: tokio::sync::Notify,
    slow_warned: Mutex<Option<std::time::Instant>>,
    /// Only one task at a time may change the scan state.
    scan_lock: tokio::sync::Mutex<()>,
    /// 1.4.2 – the air pump's rules (see AirGate)
    air: Mutex<AirGate>,
}

impl ToyManager {
    pub fn new(app: AppHandle, settings: Arc<SettingsStore>) -> Arc<Self> {
        let me = Arc::new(Self {
            app, settings, inner: Mutex::new(Inner::default()), log: Mutex::new(VecDeque::new()), scan_lock: tokio::sync::Mutex::new(()),
            mailbox: Mutex::new(Mailbox::default()), stroke_gate: Mutex::new(None), wake: tokio::sync::Notify::new(), slow_warned: Mutex::new(None),
            air: Mutex::new(AirGate::default()),
        });
        let w = me.clone();
        tauri::async_runtime::spawn(async move { w.command_worker().await });
        // the air pump's watchdog: the hold limit and a quiet page, every second
        let w = me.clone();
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(1)).await;
                if let Some(lv) = w.air.lock().tick(std::time::Instant::now()) {
                    if lv == 0 { w.log("", "Air pump: let go"); }
                    w.mailbox.lock().air = Some(lv); w.wake.notify_one();
                }
            }
        });
        me
    }

    pub fn log(&self, level: &str, msg: impl Into<String>) {
        let msg = msg.into();
        log::info!("[toy] {msg}");
        let mut l = self.log.lock();
        l.push_back(LogLine { t: now_secs(), level: level.into(), msg });
        while l.len() > 200 {
            l.pop_front();
        }
        drop(l);
        self.emit();
    }

    pub fn status(&self) -> ToyStatus {
        let i = self.inner.lock();
        let state = if !i.started {
            "starting"
        } else if i.active.is_some() {
            "connected"
        } else if i.lost.is_some() {
            "lost"
        } else {
            // also without a Bluetooth adapter – the window tells that apart from Buttplug's log
            "searching"
        };
        ToyStatus {
            state: state.into(),
            toy: i.active.as_ref().map(|t| ToyInfo {
                name: t.name.clone(),
                kind: t.kind,
                tested: is_tested(&t.name),
                battery: i.battery,
                since: t.since,
                sim: matches!(t.handle, Handle::Sim),
                uses: t.plan.uses.clone(),
                unused: t.plan.unused.clone(),
            }),
            lost: i.lost.as_ref().map(|l| l.0.clone()),
            lost_at: i.lost_at,
            pending: i.pending.clone(),
            log: self.log.lock().iter().cloned().collect(),
            paused: i.started && i.client.is_some() && i.active.is_none() && !i.searching(),
            search_ends: if (i.active.is_none() || i.extra) && i.searching() { i.search_ends } else { 0 },
            by_you: i.by_you && i.active.is_none(),
            looking: i.extra && i.active.is_some() && i.searching(),
            trouble: if i.active.is_none() { i.trouble } else { "" },
        }
    }

    fn emit(&self) {
        let _ = self.app.emit("toy", self.status());
    }

    pub fn active_kind(&self) -> Option<Kind> {
        self.inner.lock().active.as_ref().map(|t| t.kind)
    }

    pub fn active_name(&self) -> Option<String> {
        self.inner.lock().active.as_ref().map(|t| t.name.clone())
    }

    /// Caps and range for the active toy.
    pub fn active_settings(&self) -> ToySettings {
        let name = self.active_name().unwrap_or_default();
        self.settings.data.read().toys.get(&name).cloned().unwrap_or_default()
    }

    // ------------------------------------------------------------ startup

    pub async fn start(self: &Arc<Self>) {
        // A test run with a made-up toy (STEAMYTOY_SIM = "vibrate" / "stroke") never touches Bluetooth: no scan, no real toy.
        // (1.5.6 – user: "when you were testing the app, the real toy connected. And when you closed the app, the toy kept
        // going". Before, the made-up toy only came on top of the real ones.)
        let sim = std::env::var("STEAMYTOY_SIM").unwrap_or_default();
        if !sim.is_empty() {
            self.log("", "Test run with a made-up toy – Bluetooth stays off");
            self.settings.data.write().dev_sim = sim.clone();
            self.inner.lock().adapter_ok = true;
            tokio::time::sleep(Duration::from_millis(1500)).await;
            self.sim_set(Some(sim)).await;
            return;
        }
        self.log("", "Starting the built-in toy engine (Bluetooth)…");
        let (client, devices) = match build_client(BtlePlugCommunicationManagerBuilder::default()).await {
            Ok((c, d)) => (Arc::new(c), d),
            Err(e) => {
                self.log("warn", format!("Toy engine failed to start: {e}"));
                return;
            }
        };
        let mut events = client.event_stream();
        {
            let mut i = self.inner.lock();
            i.client = Some(client.clone());
            i.devices = Some(devices);
            i.started = true;
            i.adapter_ok = true;
        }
        self.log("", "Scanning Bluetooth… switch your toy on");
        if !self.check_adapter() {
            self.open_search();
            self.set_scanning(true).await;
        }

        let me = self.clone();
        tauri::async_runtime::spawn(async move {
            while let Some(ev) = events.next().await {
                match ev {
                    ButtplugClientEvent::DeviceAdded(d) => me.on_added(d).await,
                    ButtplugClientEvent::DeviceRemoved(d) => me.on_removed(&d.index().to_string()).await,
                    ButtplugClientEvent::ScanningFinished => {
                        let searching = {
                            let mut i = me.inner.lock();
                            i.scanning = false;
                            i.active.is_none() && i.searching()
                        };
                        log::info!("bluetooth scan finished");
                        if searching && me.settings.data.read().connection.auto_reconnect {
                            // never restart at once – wait, then start again (set_scanning keeps the gap)
                            let me2 = me.clone();
                            tauri::async_runtime::spawn(async move {
                                tokio::time::sleep(Duration::from_secs(10)).await;
                                me2.set_scanning(true).await;
                            });
                        }
                    }
                    ButtplugClientEvent::ServerDisconnect => me.log("warn", "Toy engine stopped"),
                    ButtplugClientEvent::Error(e) => log::warn!("buttplug error: {e}"),
                    _ => {}
                }
            }
        });

        // Watchdog: while no toy is connected, make sure a scan runs, and refresh it every 3 min
        // (a refresh clears Buttplug's "already tried" list, so a toy that failed once is tried again).
        let me = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut tick = 0u64;
            loop {
                tokio::time::sleep(Duration::from_secs(10)).await;
                tick += 1;
                let (none, scanning) = { let i = me.inner.lock(); (i.active.is_none() && i.searching(), i.scanning) };
                let auto = me.settings.data.read().connection.auto_reconnect;
                if none && auto {
                    if !scanning {
                        me.set_scanning(true).await;
                    } else if tick % SCAN_REFRESH_TICKS == 0 {
                        me.restart_scan().await;
                    }
                }
                // (1.16.1: never while it scans – right after connecting the scan still ends)
                if tick % 6 == 0 && !me.inner.lock().scanning {
                    me.read_battery().await;
                }
            }
        });
    }

    /// The one place that switches the Bluetooth scan on or off.
    /// Rules: never two changes at once (lock), at least SCAN_GAP between changes, and no scan while
    /// a toy is connected (less load on the radio, steadier connection).
    pub async fn set_scanning(&self, want: bool) {
        let _g = self.scan_lock.lock().await;
        self.set_scanning_locked(want).await;
    }

    async fn set_scanning_locked(&self, want: bool) {
        let (client, scanning, active, last) = {
            let i = self.inner.lock();
            (i.client.clone(), i.scanning, i.active.is_some() && !i.extra, i.last_scan_change)
        };
        let Some(c) = client else { return };
        if want == scanning || (want && active) {
            return;
        }
        if let Some(t) = last {
            let wait = SCAN_GAP.saturating_sub(t.elapsed());
            if !wait.is_zero() {
                tokio::time::sleep(wait).await;
                // the world may have changed while waiting
                let i = self.inner.lock();
                if want && i.active.is_some() && !i.extra {
                    return;
                }
            }
        }
        let res = if want { c.start_scanning().await } else { c.stop_scanning().await };
        {
            let mut i = self.inner.lock();
            i.last_scan_change = Some(std::time::Instant::now());
            match &res {
                Ok(()) => i.scanning = want,
                Err(_) if !want => i.scanning = false,
                Err(_) => {}
            }
        }
        match res {
            Ok(()) => log::info!("bluetooth scan {}", if want { "started" } else { "stopped" }),
            Err(e) => log::warn!("bluetooth scan {} failed: {e}", if want { "start" } else { "stop" }),
        }
    }

    /// Opens a new one-minute search window. When it ends without a toy, the scan stops.
    fn open_search(self: &Arc<Self>) {
        let my_gen = {
            let mut i = self.inner.lock();
            i.search_gen += 1;
            i.search_until = Some(std::time::Instant::now() + SEARCH_WINDOW);
            i.search_ends = now_secs() + SEARCH_WINDOW.as_secs() as i64;
            i.search_gen
        };
        self.emit();
        let me = self.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(SEARCH_WINDOW).await;
            // None = a newer search took over; Some(true) = a toy is connected ("Look for another toy" ends)
            let outcome = {
                let mut i = me.inner.lock();
                if i.search_gen != my_gen {
                    None
                } else {
                    i.search_until = None;
                    i.search_ends = 0;
                    if i.active.is_some() { Some((true, std::mem::take(&mut i.extra))) } else { Some((false, false)) }
                }
            };
            match outcome {
                None => return,
                Some((true, was_looking)) => {
                    // back to no scanning while a toy is connected
                    if was_looking {
                        me.set_scanning(false).await;
                        me.log("", "No other toy found within a minute");
                    }
                    return;
                }
                Some((false, _)) => {}
            }
            me.set_scanning(false).await;
            if me.check_adapter() { return; }
            me.log("", "No toy found within a minute. Search paused: switch your toy on and press Connect my toy");
        });
    }

    /// Has the PC's Bluetooth adapter failed? Then say so (and nothing searches)
    fn check_adapter(&self) -> bool {
        if !adapter_failed() { return false; }
        self.inner.lock().trouble = "failed";
        self.log("warn", "Windows says the PC's Bluetooth has failed. Switch Bluetooth off and on in Windows. If that doesn't help: shut the PC down and unplug it for a minute");
        true
    }

    /// The search is over once a toy is connected.
    fn close_search(&self) {
        let mut i = self.inner.lock();
        i.search_gen += 1;
        i.search_until = None;
        i.search_ends = 0;
    }

    /// "Search again": a fresh one-minute search with a fresh scan.
    pub async fn search_again(self: &Arc<Self>) {
        if self.inner.lock().active.is_some() {
            // a toy is connected: look for a second one for a minute (it shows up as "… is on too – switch?")
            self.inner.lock().extra = true;
            self.log("", "Looking for another toy for a minute… switch it on");
            self.open_search();
            self.set_scanning(true).await;
            return;
        }
        {
            let mut i = self.inner.lock();
            i.by_you = false;
            i.trouble = "";
        }
        if self.check_adapter() { return; }
        self.log("", "Searching for a minute… switch your toy on");
        self.open_search();
        let scanning = self.inner.lock().scanning;
        if scanning { self.restart_scan().await } else { self.set_scanning(true).await }
    }

    /// Stop + start (only while searching). Clears Buttplug's "already tried" list.
    pub async fn restart_scan(&self) {
        let _g = self.scan_lock.lock().await;
        if self.inner.lock().active.is_some() {
            return;
        }
        log::info!("bluetooth scan refresh");
        self.set_scanning_locked(false).await;
        self.set_scanning_locked(true).await;
    }

    /// On exit: stop the toy and end the Bluetooth scan cleanly (a scan that's killed mid-way can leave
    /// Windows' Bluetooth watcher stuck until Bluetooth is switched off and on).
    pub async fn shutdown(&self) {
        self.inner.lock().exiting = true;   // from here on no new level or move goes out, only the stop
        self.stop_outputs().await;
        let (c, devices, names) = {
            let i = self.inner.lock();
            let names: Vec<String> = i.active.iter().chain(i.others.iter()).filter(|t| !matches!(t.handle, Handle::Sim)).map(|t| t.name.clone()).collect();
            (i.client.clone(), i.devices.clone(), names)
        };
        if !names.is_empty() {
            log::info!("letting go of on exit: {}", names.join(", "));
        }
        if let Some(c) = c {
            let _ = tokio::time::timeout(Duration::from_millis(800), c.stop_scanning()).await;
            self.inner.lock().scanning = false;
            log::info!("bluetooth scan stopped (exit)");
            // Hang up every toy's Bluetooth link. A client disconnect alone leaves the links open – Windows then
            // keeps holding the toy, and the next start can't see it until the toy is switched off and on.
            if let Some(d) = devices {
                match tokio::time::timeout(Duration::from_millis(2500), d.shutdown()).await {
                    Ok(Ok(_)) => log::info!("toys disconnected (exit)"),
                    Ok(Err(e)) => log::warn!("disconnecting the toys on exit: {e:?}"),
                    Err(_) => log::warn!("disconnecting the toys on exit took too long"),
                }
            }
            let _ = tokio::time::timeout(Duration::from_millis(800), c.disconnect()).await;
        }
    }


    // ------------------------------------------------------------ device events

    async fn on_added(self: &Arc<Self>, d: ButtplugClientDevice) {
        let name = d.display_name().clone().unwrap_or_else(|| d.name().clone());
        let features = describe_features(&d);
        let Some(plan) = plan_outputs(&features) else {
            // nothing steamytoy can drive: say what it has, and leave it completely alone
            let mut has: Vec<&str> = features.iter().flat_map(|f| f.outputs.iter().map(|o| output_name(*o))).collect();
            has.dedup();
            let what = if has.is_empty() { "no functions steamytoy knows".to_string() } else { has.join(", ") };
            self.log("warn", format!("Found {name} ({what}) – steamytoy can only drive vibration, thrusting, rotation or strokes, so it leaves this toy alone"));
            return;
        };
        let targets: Vec<ClientDeviceFeature> = d.outputs(plan.output).into_iter().filter(|f| plan.features.contains(&f.feature_index())).collect();
        if targets.is_empty() {
            self.log("warn", format!("Found {name}, but couldn't set it up – it's left alone"));
            return;
        }
        // start from a clean state: anything still running from another app (rotation, a motor …) stops
        let _ = tokio::time::timeout(Duration::from_millis(1500), d.stop()).await;
        let air = d.outputs(OutputType::Constrict).into_iter().next();
        let toy = Toy { id: d.index().to_string(), name, kind: plan.kind, handle: Handle::Bp(d, targets), since: now_secs(), plan, air };
        self.add_toy(toy).await;
    }

    async fn add_toy(self: &Arc<Self>, toy: Toy) {
        let known = self.settings.data.read().toys.contains_key(&toy.name);
        self.log("ok", format!("Found {}{}", toy.name, if known { " (known toy)" } else { "" }));
        let become_active = {
            let mut i = self.inner.lock();
            if i.active.is_none() {
                i.active = Some(toy.clone());
                i.lost = None;
                i.battery = None;
                if i.pending.as_deref() == Some(&toy.name) {
                    i.pending = None;
                }
                i.others.retain(|t| t.id != toy.id);
                true
            } else {
                i.others.retain(|t| t.id != toy.id);
                i.others.push(toy.clone());
                i.pending = Some(toy.name.clone());
                false
            }
        };
        if become_active {
            self.on_connected(&toy).await;
        } else {
            self.log("", format!("{} is on too. Asking whether to switch", toy.name));
            // found what "Look for another toy" was looking for: stop scanning again
            let was_looking = std::mem::take(&mut self.inner.lock().extra);
            if was_looking {
                self.close_search();
                self.set_scanning(false).await;
            }
            self.emit();
        }
    }

    async fn on_connected(self: &Arc<Self>, toy: &Toy) {
        let kind = toy.kind;
        self.settings.update(|s| {
            let e = s.toys.entry(toy.name.clone()).or_insert_with(|| ToySettings {
                kind: kind.as_str().into(),
                // starting point for the toy timing; the sync test finds the exact value
                latency_ms: if kind == Kind::Vibrate { -150 } else { -50 },
                ..Default::default()
            });
            e.kind = kind.as_str().into();
            e.last_connected = now_secs();
            e.has_air = toy.air.is_some();
            if e.air_top == 0 { e.air_top = 1; }
        });
        self.air.lock().reset();
        {
            let mut i = self.inner.lock();
            i.by_you = false;
            i.quiet = false;
            i.trouble = "";
        }
        let t = self.active_settings();
        match kind {
            Kind::Vibrate => self.log("ok", format!("Connected · max vibration {} %", (t.max_vibe * 100.0).round())),
            Kind::Stroke => self.log("ok", format!("Connected · range {:.0}–{:.0}, speed limit {:.0} %", t.stroke_min, t.stroke_max, t.speed_limit * 100.0)),
        }
        // what it drives – and, for toys with more functions, what it leaves alone
        if !toy.plan.unused.is_empty() || toy.plan.features.len() > 1 || !matches!(toy.plan.output, OutputType::Vibrate | OutputType::HwPositionWithDuration) {
            let rest = if toy.plan.unused.is_empty() { String::new() } else { format!(" · not used: {}", toy.plan.unused.join(", ")) };
            self.log("", format!("Uses {}{rest}", toy.plan.uses));
        }
        if !is_tested(&toy.name) && !matches!(toy.handle, Handle::Sim) {
            self.log("warn", "This toy isn't tested with steamytoy yet – start with low limits (Settings → Toys)");
        }
        // A toy is connected: stop scanning until it's gone again.
        self.inner.lock().extra = false;
        self.close_search();
        self.set_scanning(false).await;
        // (1.16.1: the scan is over first, with a moment for the radio, then the first question)
        if !matches!(toy.handle, Handle::Sim) { tokio::time::sleep(Duration::from_millis(700)).await; }
        let quiet = self.read_battery().await;
        self.inner.lock().quiet = quiet;
        if self.settings.data.read().connection.buzz_on_connect {
            self.hello().await;
        }
        self.emit();
    }

    async fn on_removed(self: &Arc<Self>, id: &str) {
        let removed_active = {
            let mut i = self.inner.lock();
            let by_you = i.manual.as_deref() == Some(id);
            if by_you {
                i.manual = None;
            }
            if i.active.as_ref().map(|t| t.id.as_str()) == Some(id) && by_you {
                // the Disconnect button: not "lost", no auto-reconnect
                let t = i.active.take().unwrap();
                i.lost = Some((t.name.clone(), t.kind));
                i.lost_at = now_secs();
                i.battery = None;
                i.by_you = true;
                i.pending = i.others.first().map(|o| o.name.clone());
                drop(i);
                let again = if t.name.to_lowercase().contains("handy") { "Hold its Action button (Bluetooth mode), then press Connect my toy" } else { "Press Connect my toy to connect it again" };
                self.log("", format!("{} disconnected. {again}", t.name));
                let _ = self.app.emit("toy-lost", ());
                self.emit();
                return;
            }
            if i.active.as_ref().map(|t| t.id.as_str()) == Some(id) {
                let t = i.active.take().unwrap();
                i.lost = Some((t.name.clone(), t.kind));
                i.lost_at = now_secs();
                i.battery = None;
                // Another supported toy already on? Offer it.
                i.pending = i.others.first().map(|o| o.name.clone());
                if link_hung(i.quiet, i.lost_at - t.since) { i.trouble = "hung"; }
                Some(t.name)
            } else {
                let gone: Vec<String> = i.others.iter().filter(|t| t.id == id).map(|t| t.name.clone()).collect();
                i.others.retain(|t| t.id != id);
                if let Some(n) = gone.first() {
                    log::info!("{n} disconnected (it was on, but not the active toy)");
                }
                if let Some(n) = gone.first() {
                    if i.pending.as_deref() == Some(n) {
                        i.pending = None;
                    }
                }
                None
            }
        };
        let exiting = self.inner.lock().exiting;
        if let Some(name) = removed_active {
            if exiting {
                log::info!("{name} disconnected (exit)");
                return;
            }
            self.log("warn", format!("{name} lost (switched off?). Output stopped"));
            if name.to_lowercase().contains("handy") {
                self.log("", "The Handy leaves Bluetooth mode when a connection ends – if it doesn't come back, hold its Action button");
            }
            let _ = self.app.emit("toy-lost", ());
            if self.inner.lock().trouble == "hung" {
                if !self.check_adapter() {
                    self.log("warn", "The PC's Bluetooth doesn't answer properly, so steamytoy doesn't search by itself. Switch the toy off and on, then Bluetooth in Windows, then press Connect my toy");
                }
                return;
            }
            if self.settings.data.read().connection.auto_reconnect {
                self.log("", format!("Waiting a minute for {name} to come back… it reconnects by itself"));
                self.open_search();
                self.set_scanning(true).await;
            }
        } else {
            self.emit();
        }
    }

    /// Stop a toy and close its Bluetooth link (the second toy after "Not now").
    async fn let_go(&self, toy: Option<Toy>, devices: Option<Arc<ServerDeviceManager>>) {
        if let Some(Toy { handle: Handle::Bp(d, _), name, .. }) = toy {
            let _ = tokio::time::timeout(Duration::from_millis(1000), d.stop()).await;
            if let Some(dm) = devices {
                if let Ok(Err(e)) = tokio::time::timeout(Duration::from_millis(2500), dm.disconnect_device(d.index())).await {
                    log::warn!("letting go of {name}: {e:?}");
                }
            }
            self.log("", format!("Let go of {name}"));
        }
        self.emit();
    }

    /// Accept or decline the "second toy" notice.
    pub async fn switch_pending(self: &Arc<Self>, accept: bool) {
        if !accept {
            // "Not now": let go of that toy completely, so it isn't held in the background
            let (other, devices) = {
                let mut i = self.inner.lock();
                let Some(name) = i.pending.take() else { return };
                let other = i.others.iter().position(|t| t.name == name).map(|p| i.others.remove(p));
                (other, i.devices.clone())
            };
            self.let_go(other, devices).await;
            return;
        }
        let target = {
            let mut i = self.inner.lock();
            let Some(name) = i.pending.take() else { return };

            let Some(pos) = i.others.iter().position(|t| t.name == name) else { return };
            let new = i.others.remove(pos);
            if let Some(old) = i.active.take() {
                i.others.push(old);
            }
            i.lost = None;
            i.battery = None;
            i.active = Some(new.clone());
            new
        };
        self.stop_outputs().await;
        self.log("", format!("Switched to {}", target.name));
        self.on_connected(&target).await;
    }

    pub async fn disconnect_active(self: &Arc<Self>) {
        let toy = self.inner.lock().active.clone();
        let Some(toy) = toy else { return };
        self.stop_outputs().await;
        self.inner.lock().manual = Some(toy.id.clone());
        match &toy.handle {
            Handle::Sim => self.on_removed(&toy.id).await,
            Handle::Bp(d, _) => {
                // stop it, then really hang up its Bluetooth link – it shows up again with "Search again"
                let _ = tokio::time::timeout(Duration::from_millis(1000), d.stop()).await;
                let devices = self.inner.lock().devices.clone();
                if let Some(dm) = devices {
                    if let Ok(Err(e)) = tokio::time::timeout(Duration::from_millis(2500), dm.disconnect_device(d.index())).await {
                        log::warn!("disconnect {}: {e:?}", toy.name);
                    }
                }
                // the engine reports the removal; if it doesn't within 3 s, mark it ourselves
                tokio::time::sleep(Duration::from_millis(300)).await;
                for _ in 0..27 {
                    if self.inner.lock().active.as_ref().map(|t| t.id != toy.id).unwrap_or(true) {
                        return;
                    }
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
                self.on_removed(&toy.id).await;
            }
        }
    }

    // ------------------------------------------------------------ simulated toy (development)

    pub async fn sim_set(self: &Arc<Self>, kind: Option<String>) {
        let present = {
            let i = self.inner.lock();
            i.active.as_ref().map(|t| t.id == "sim").unwrap_or(false) || i.others.iter().any(|t| t.id == "sim")
        };
        match kind.filter(|k| !k.is_empty()) {
            Some(k) if !present => {
                let kind = if k == "stroke" { Kind::Stroke } else { Kind::Vibrate };
                let name = if kind == Kind::Stroke { "Simulated stroker" } else { "Simulated vibrator" };
                self.inner.lock().started = true;
                let plan = OutputPlan {
                    kind, output: if kind == Kind::Stroke { OutputType::HwPositionWithDuration } else { OutputType::Vibrate },
                    features: vec![0], uses: format!("{} (simulated)", if kind == Kind::Stroke { "stroke" } else { "vibration" }), unused: vec![],
                };
                self.add_toy(Toy { id: "sim".into(), name: name.into(), kind, handle: Handle::Sim, since: now_secs(), plan, air: None }).await;
            }
            None if present => self.on_removed("sim").await,
            _ => {}
        }
    }

    // ------------------------------------------------------------ outputs

    fn handle(&self) -> Option<(Kind, Handle, OutputType)> {
        self.inner.lock().active.as_ref().map(|t| (t.kind, t.handle.clone(), t.plan.output))
    }

    /// 0..1, already capped by the engine. Never blocks: goes into the mailbox.
    pub fn vibrate(&self, level: f64) {
        self.mailbox.lock().vibe = Some(level.clamp(0.0, 1.0));
        self.wake.notify_one();
    }

    /// The worker: sends mailbox commands to the toy one at a time, each with a timeout.
    async fn command_worker(self: Arc<Self>) {
        loop {
            self.wake.notified().await;
            loop {
                let (vibe, stroke, stop, air) = {
                    let mut m = self.mailbox.lock();
                    (m.vibe.take(), m.stroke.take(), std::mem::take(&mut m.stop), m.air.take())
                };
                if vibe.is_none() && stroke.is_none() && !stop && air.is_none() {
                    break;
                }
                let Some((kind, Handle::Bp(d, targets), output)) = self.handle() else { continue };
                let limit = Duration::from_millis(1000);
                if stop {
                    *self.stroke_gate.lock() = None;   // it stops wherever it is – unknown from now on
                    // stop EVERYTHING on the toy (also functions steamytoy doesn't drive); if the toy doesn't
                    // take the stop command, at least set the driven level to zero
                    let ok = matches!(tokio::time::timeout(limit, d.stop()).await, Ok(Ok(())));
                    if !ok && kind == Kind::Vibrate {
                        if let Some(cmd) = level_cmd(output, 0.0) {
                            self.send(&targets, &cmd, limit).await;
                        }
                    }
                }
                if let (Kind::Vibrate, Some(level)) = (kind, vibe) {
                    if let Some(cmd) = level_cmd(output, level) {
                        self.send(&targets, &cmd, limit).await;
                    }
                }
                if let (Kind::Stroke, Some((pos, dur, queued))) = (kind, stroke) {
                    // time spent waiting in the mailbox comes off the move's duration
                    let waited = queued.elapsed().as_millis() as u32;
                    // … but never faster than the speed limit allows (Bluetooth can keep a move waiting long
                    // enough that it would arrive as a 20 ms slam)
                    let now = std::time::Instant::now();
                    let (dur, from) = safe_stroke_ms(*self.stroke_gate.lock(), now, pos, dur.saturating_sub(waited), self.active_settings().speed_limit);
                    *self.stroke_gate.lock() = Some((from, pos, now, dur));
                    let cmd = if output == OutputType::HwPositionWithDuration {
                        ClientDeviceOutputCommand::HwPositionWithDuration(ClientDeviceCommandValue::Percent(pos), dur)
                    } else {
                        ClientDeviceOutputCommand::Position(ClientDeviceCommandValue::Percent(pos))
                    };
                    self.send(&targets, &cmd, limit).await;
                }
                // 1.4.2 – the air pump (its level went through the AirGate)
                if let Some(lv) = air {
                    let f = self.inner.lock().active.as_ref().and_then(|t| t.air.clone());
                    if let Some(f) = f {
                        self.send(&[f], &ClientDeviceOutputCommand::Constrict(ClientDeviceCommandValue::Steps(lv.clamp(0, 3))), limit).await;
                    }
                }
            }
        }
    }

    /// 1.4.2 – the page asks for an air pump level (every second while a video plays; 0 = let go). Nothing happens unless
    /// the toy has an air pump and its switch is on; the AirGate's rules always apply.
    pub fn air(&self, want: i32) {
        let (has, t) = (self.inner.lock().active.as_ref().is_some_and(|x| x.air.is_some()), self.active_settings());
        let want = if has && t.air_on { want } else { 0 };
        let r = self.air.lock().ask(want, t.air_top.max(1) as i32, std::time::Instant::now());
        if let Some(lv) = r {
            self.mailbox.lock().air = Some(lv);
            self.wake.notify_one();
        }
    }
    /// the level the air pump has now (for the window)
    pub fn air_now(&self) -> i32 { self.air.lock().sent }

    /// One command to each planned function – all at once; one that fails doesn't hold up the others.
    async fn send(&self, targets: &[ClientDeviceFeature], cmd: &ClientDeviceOutputCommand, limit: Duration) {
        // while steamytoy closes, the toys are being let go – a command now only fails (the toys were stopped first)
        if self.inner.lock().exiting {
            return;
        }
        let res = tokio::time::timeout(limit, futures::future::join_all(targets.iter().map(|f| f.run_output(cmd)))).await;
        let problem = match res {
            Ok(results) => results.into_iter().find_map(|r| r.err()).map(|e| format!("the toy refused a command ({e})")),
            Err(_) => Some("the toy didn't answer within 1 s".to_string()),
        };
        if let Some(p) = problem {
            // tell the user, but at most every 5 s
            let mut w = self.slow_warned.lock();
            if w.map(|t| t.elapsed() > Duration::from_secs(5)).unwrap_or(true) {
                *w = Some(std::time::Instant::now());
                drop(w);
                self.log("warn", format!("Bluetooth: {p}"));
            }
        }
    }

    /// pos 0..1, duration in ms. Never blocks: goes into the mailbox.
    pub fn stroke(&self, pos: f64, dur_ms: u32) {
        self.mailbox.lock().stroke = Some((pos.clamp(0.0, 1.0), dur_ms.max(1), std::time::Instant::now()));
        self.wake.notify_one();
    }

    pub async fn stop_outputs(&self) {
        {
            let mut m = self.mailbox.lock();
            m.vibe = None;
            m.stroke = None;
            m.air = None;
            m.stop = true;
        }
        self.air.lock().reset();   // the stop lets go of the air pump too
        self.wake.notify_one();
    }

    async fn hello(&self) {
        match self.active_kind() {
            Some(Kind::Vibrate) => {
                self.vibrate(0.35);
                tokio::time::sleep(Duration::from_millis(300)).await;
                self.vibrate(0.0);
            }
            Some(Kind::Stroke) => {
                let t = self.active_settings();
                let mid = (t.stroke_min + t.stroke_max) / 200.0;
                self.stroke(mid, 600);
            }
            None => {}
        }
    }

    pub async fn test(&self) {
        match self.active_kind() {
            Some(Kind::Vibrate) => {
                let cap = self.active_settings().max_vibe;
                self.vibrate(0.5f64.min(cap));
                tokio::time::sleep(Duration::from_millis(1000)).await;
                self.vibrate(0.0);
            }
            Some(Kind::Stroke) => {
                let t = self.active_settings();
                self.stroke(t.stroke_max / 100.0, 700);
                tokio::time::sleep(Duration::from_millis(750)).await;
                self.stroke(t.stroke_min / 100.0, 700);
            }
            None => {}
        }
    }

    /// true = it was asked and didn't say anything for 3 s
    async fn read_battery(&self) -> bool {
        let Some((_, Handle::Bp(d, _), _)) = self.handle() else { return false };
        if !d.input_available(InputType::Battery) {
            return false;
        }
        match tokio::time::timeout(Duration::from_secs(3), d.battery()).await {
            Ok(Ok(b)) => {
                let changed = {
                    let mut i = self.inner.lock();
                    let b = Some(b.min(100));
                    let c = i.battery != b;
                    i.battery = b;
                    c
                };
                if changed {
                    self.emit();
                }
                false
            }
            Ok(Err(_)) => false,
            Err(_) => { log::warn!("no answer from the toy about its battery"); true }
        }
    }
}

pub(crate) async fn build_client(radio: impl HardwareCommunicationManagerBuilder + 'static) -> anyhow::Result<(ButtplugClient, Arc<ServerDeviceManager>)> {
    // Load Buttplug's built-in device list (all Lovense toys, The Handy 2 Pro, …).
    // NB: DeviceConfigurationManagerBuilder::default() is an EMPTY list – no toy would ever be recognised.
    let dcm = load_protocol_configs(&None, &None, false)
        .map_err(|e| anyhow::anyhow!("device list: {e:?}"))?
        .finish()
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let mut dm = ServerDeviceManagerBuilder::new(dcm);
    // Bluetooth only. (Buttplug's default also opens a websocket device server on every network
    // interface, plus Lovense Connect / serial / gamepads – none of that is needed here.)
    dm.comm_manager(radio);
    let server = ButtplugServerBuilder::new(dm.finish().map_err(|e| anyhow::anyhow!("{e:?}"))?)
        .finish()
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let devices = server.device_manager();
    let connector = ButtplugInProcessClientConnectorBuilder::default().server(server).finish();
    let client = ButtplugClient::new("steamytoy");
    client.connect(connector).await.map_err(|e| anyhow::anyhow!("{e:?}"))?;
    Ok((client, devices))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f(index: u32, desc: &str, outs: &[OutputType]) -> FeatureDesc {
        FeatureDesc { index, description: desc.into(), outputs: outs.to_vec() }
    }
    use OutputType::*;

    #[test]
    fn bluetooth_in_trouble() {
        assert!(link_hung(true, 13));        // the crash of 2026-12-03: no answer, gone after 13 s
        assert!(!link_hung(false, 13));      // it answered: just switched off
        assert!(!link_hung(true, 300));      // a toy that never says its battery, switched off later
        assert!(all_failed(&[Some(43)]));
        assert!(!all_failed(&[Some(43), None]));   // the built-in one failed, the stick works
        assert!(!all_failed(&[Some(22)]) && !all_failed(&[None]) && !all_failed(&[]));
        assert!(!adapter_failed(), "this PC's Bluetooth has really failed right now");
    }
    #[test]
    fn plan_plain_toys() {
        // Gush 2: one vibrator
        let p = plan_outputs(&[f(0, "", &[Vibrate])]).unwrap();
        assert_eq!((p.kind, p.output, p.features.clone(), p.uses.as_str()), (Kind::Vibrate, Vibrate, vec![0], "vibration"));
        assert!(p.unused.is_empty());
        // Handy: one stroke axis (position and position-with-duration on the same feature)
        let p = plan_outputs(&[f(0, "", &[Position, HwPositionWithDuration])]).unwrap();
        assert_eq!((p.kind, p.output, p.features.clone()), (Kind::Stroke, HwPositionWithDuration, vec![0]));
        assert!(p.unused.is_empty(), "{:?}", p.unused);
    }

    #[test]
    fn plan_toys_with_more_functions() {
        // two motors + rotation (like a rabbit with a rotating head): both motors, rotation left alone
        let p = plan_outputs(&[f(0, "", &[Vibrate]), f(1, "", &[Vibrate]), f(2, "", &[Rotate])]).unwrap();
        assert_eq!((p.output, p.features.clone(), p.uses.as_str()), (Vibrate, vec![0, 1], "vibration (2 motors)"));
        assert_eq!(p.unused, vec!["rotation"]);
        // vibrator + air pump + heating + lights: only vibration, never the pump / heater
        let p = plan_outputs(&[f(0, "", &[Vibrate]), f(1, "", &[Constrict]), f(2, "", &[Temperature]), f(3, "", &[Led])]).unwrap();
        assert_eq!(p.features, vec![0]);
        assert_eq!(p.unused, vec!["air pump", "heating", "lights"]);
        // only thrusting (no vibration motor): thrusting follows the level
        let p = plan_outputs(&[f(0, "", &[Oscillate])]).unwrap();
        assert_eq!((p.kind, p.output), (Kind::Vibrate, Oscillate));
        // only rotation
        assert_eq!(plan_outputs(&[f(0, "", &[Rotate])]).unwrap().output, Rotate);
    }

    #[test]
    fn plan_multi_axis_stroker_moves_only_the_main_axis() {
        // an OSR/SR6-style stroker: twist, roll, pitch listed BEFORE the stroke axis
        let feats = [
            f(0, "Twist (R0)", &[HwPositionWithDuration]),
            f(1, "Roll (R1)", &[HwPositionWithDuration]),
            f(2, "Pitch (R2)", &[HwPositionWithDuration]),
            f(3, "Stroke (L0)", &[HwPositionWithDuration]),
            f(4, "", &[Vibrate]),
        ];
        let p = plan_outputs(&feats).unwrap();
        assert_eq!((p.kind, p.features.clone()), (Kind::Stroke, vec![3]), "only the stroke axis");
        assert!(p.unused.iter().any(|u| u.contains("twist")) && p.unused.iter().any(|u| u.contains("pitch")), "{:?}", p.unused);
        assert!(p.unused.contains(&"vibration".to_string()));
        // no description says "stroke": the first axis that isn't an extra one
        let p = plan_outputs(&[f(0, "Twist", &[Position]), f(1, "Up", &[Position])]).unwrap();
        assert_eq!(p.features, vec![1]);
        // no descriptions at all: the first axis
        let p = plan_outputs(&[f(5, "", &[Position]), f(2, "", &[Position])]).unwrap();
        assert_eq!(p.features, vec![2]);
    }

    #[test]
    fn plan_nothing_usable() {
        assert!(plan_outputs(&[]).is_none());
        assert!(plan_outputs(&[f(0, "", &[Temperature]), f(1, "", &[Led])]).is_none(), "heating + lights only: left alone");
        assert!(plan_outputs(&[f(0, "", &[Constrict])]).is_none(), "an air pump alone is never driven");
        assert!(plan_outputs(&[f(0, "", &[Spray])]).is_none());
    }

    #[test]
    fn level_commands() {
        assert!(matches!(level_cmd(Vibrate, 2.0), Some(ClientDeviceOutputCommand::Vibrate(ClientDeviceCommandValue::Percent(x))) if x == 1.0));
        assert!(matches!(level_cmd(Oscillate, 0.5), Some(ClientDeviceOutputCommand::Oscillate(_))));
        assert!(level_cmd(Constrict, 0.5).is_none() && level_cmd(Temperature, 0.5).is_none(), "never a level for pump / heating");
    }

    /// The device list must actually contain the toys (an empty list = no toy is ever recognised).
    #[test]
    fn device_list_knows_our_toys() {
        let dcm = load_protocol_configs(&None, &None, false).unwrap().finish().unwrap();
        let specs = dcm.base_communication_specifiers();
        assert!(specs.contains_key("lovense"), "Lovense (Gush 2) missing");
        assert!(specs.contains_key("thehandy-v3"), "The Handy 2 Pro missing");
        assert!(specs.len() > 100, "only {} protocols loaded", specs.len());
    }
}

#[cfg(test)]
mod air_tests {
    use super::*;
    use std::time::Instant;
    /// 1.4.2 – the air pump never goes past the top level, changes at most every 2.5 s (letting go at once), lets go after
    /// 30 s squeezed (10 s rest) and when the page goes quiet
    #[test]
    fn the_air_pump_keeps_its_rules() {
        let t0 = Instant::now(); let s = |x: f64| t0 + Duration::from_secs_f64(x);
        let mut g = AirGate::default();
        assert_eq!(g.ask(3, 1, s(0.0)), Some(1), "never above the top level");
        assert_eq!(g.ask(3, 2, s(1.0)), None, "the next rise waits for the gap");
        assert_eq!(g.ask(3, 2, s(2.6)), Some(2));
        assert_eq!(g.ask(0, 2, s(3.0)), Some(0), "letting go is at once");
        assert_eq!(g.ask(2, 2, s(6.0)), Some(2));
        for k in 0..28 { g.ask(2, 2, s(7.0 + k as f64)); }
        assert_eq!(g.tick(s(36.1)), Some(0), "30 s squeezed → let go");
        assert_eq!(g.ask(2, 2, s(40.0)), None, "resting – stays at 0");
        assert_eq!(g.ask(2, 2, s(46.5)), Some(2), "after the rest it may squeeze again");
        assert_eq!(g.tick(s(47.0)), None);
        assert_eq!(g.tick(s(50.0)), Some(0), "the page went quiet → let go");
        assert_eq!(g.ask(5, 9, s(60.0)), Some(3), "never past the pump's 3 levels");
        g.reset(); assert_eq!(g.sent, 0);
    }
}

#[cfg(test)]
mod stroke_gate_tests {
    use super::*;
    #[test]
    fn a_waiting_move_never_arrives_as_a_slam() {
        let t0 = std::time::Instant::now();
        // the toy went 0 → 1 over 400 ms; 100 ms in, a move back to 0 that waited so long it wants 20 ms
        let last = Some((0.0, 1.0, t0, 400));
        let (d, from) = safe_stroke_ms(last, t0 + Duration::from_millis(100), 0.0, 20, 0.8);
        assert!((from - 0.25).abs() < 0.01, "really at a quarter: {from}");
        // 0.25 of the range at 80 % of 650 %/s ≈ 48 ms at least
        assert!(d >= 48, "{d} ms");
        // from unknown: the far end counts – a full stroke at 80 % takes ≈ 192 ms
        let (d2, _) = safe_stroke_ms(None, t0, 0.0, 20, 0.8);
        assert!(d2 >= 192, "{d2} ms");
        // slow enough already: unchanged
        let (d3, _) = safe_stroke_ms(Some((0.5, 0.5, t0, 100)), t0 + Duration::from_millis(500), 0.6, 300, 0.8);
        assert_eq!(d3, 300);
    }
}
