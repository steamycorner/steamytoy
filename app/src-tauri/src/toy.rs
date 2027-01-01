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
pub(crate) use buttplug_server_hwmgr_btleplug::echo;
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
    /// 1.179.0 – it vibrates and has a motor that thrusts: only ever driven through the ThrustGate
    thrusts: bool,
    thrust: Vec<ClientDeviceFeature>,
}

// ------------------------------------------------------------ the toy's own workers (1.24.0)
//
// Everything that talks to a toy runs on two threads of its own: the engine (every 10 ms), the commands, Stop and Buttplug.
// Before, it shared the window's workers. Reading a big library kept one of them busy for 7.5 s (2026-12-04, right after the
// first folder was added), the engine's next turn waited behind it, and a Stop would have waited too.
fn workers() -> &'static tokio::runtime::Runtime {
    static RT: std::sync::LazyLock<tokio::runtime::Runtime> = std::sync::LazyLock::new(||
        tokio::runtime::Builder::new_multi_thread().worker_threads(2).thread_name("toy").enable_all().build().expect("the toy's threads"));
    &RT
}
/// Run it on the toy's own workers (also everything Buttplug starts from there)
pub fn spawn<F>(f: F) -> tokio::task::JoinHandle<F::Output> where F: std::future::Future + Send + 'static, F::Output: Send + 'static { workers().spawn(f) }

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

// ------------------------------------------------------------ the thrusting motor (1.179.0, TODO 232)
//
// A tester's Sexverse BuCUE and JoyHub Firedragon vibrate AND thrust (Buttplug's Oscillate; 91 of the 806 toys in the list do).
// The user: "yes, build the Thrusting switch". It moves inside a body, so it's off until its switch is on, has its own low
// limit, and the engine has to ask for it anew every 10 ms: only a script that really plays does. Everything else (a pause,
// Rest, I'm close, Stop, a quiet part, the sync test, a lost toy) asks for nothing, and nothing means off at once.
//   · never above its limit · it gets faster by at most 10 % a second, slower by 25 % · an "off" is said three times, one
//     could get lost · the engine stands still → the lease's guard ends it, like the vibration
// 1.182.0 (TODO 238, two real toys: "it also only seems to thrust above a certain speed", and one turned itself off): such a motor needs a
// lowest speed to start. Creeping up to it from nothing only makes it hum and stall. So with a start value (`thrust_from`):
//   · it's told that speed or more, or nothing: never anything between · from there on up as slowly as before · quiet parts rest, with
//     room between starting and resting, and never on again within 0.7 s · a limit below the start value = it stays off
pub const THRUST_UP: f64 = 0.10;
pub const THRUST_DOWN: f64 = 0.25;
const THRUST_GAP: Duration = Duration::from_millis(400);
const THRUST_AGAIN: Duration = Duration::from_millis(300);
/// how much has to go on in the script (0..1, against its own wildest parts) for the motor to start, and below what it rests again. Low on
/// purpose: a slow part beside a wild one is about 0.1, and it should thrust slowly, not rest (two testers' toys)
pub const THRUST_GO: f64 = 0.08;
pub const THRUST_HOLD: f64 = 0.05;
/// without a start value nothing below this: such a crumb of the limit would only hum
const THRUST_CRUMB: f64 = 0.15;
const THRUST_PAUSE: Duration = Duration::from_millis(700);
#[derive(Default, Clone, Debug)]
pub struct ThrustGate {
    level: f64,
    /// what the toy was told last
    pub sent: f64,
    at: Option<std::time::Instant>,
    sent_at: Option<std::time::Instant>,
    offs: u8,
    /// when it last went off (it doesn't start again right away)
    off_at: Option<std::time::Instant>,
}
impl ThrustGate {
    /// None = nothing may thrust now: off at once. Some(how much, 0..1) = between the start value and the limit, slowly. Returns what to send now
    pub fn ask(&mut self, want: Option<f64>, from: f64, top: f64, now: std::time::Instant) -> Option<f64> {
        // (a loop that stood still for a moment doesn't get to jump)
        let dt = self.at.map_or(0.0, |a| now.saturating_duration_since(a).as_secs_f64().min(0.1));
        self.at = Some(now);
        let top = if top.is_finite() { top.clamp(0.0, 1.0) } else { 0.0 };
        let from = if from.is_finite() { from.clamp(0.0, 1.0) } else { 0.0 };
        let Some(want) = want.filter(|w| w.is_finite()).map(|w| w.clamp(0.0, 1.0)) else { return self.off(now) };
        if from > top + 1e-6 { return self.off(now); }
        let on = self.level > 0.0;
        let goal = if from <= 0.0 { if want < THRUST_CRUMB { 0.0 } else { want * top } }
            else if want < if on { THRUST_HOLD } else { THRUST_GO } { 0.0 }
            else { from + (top - from) * (want - THRUST_HOLD) / (1.0 - THRUST_HOLD) };
        if from > 0.0 && !on {
            if goal <= 0.0 { return self.off(now); }
            if self.off_at.is_some_and(|t| now.saturating_duration_since(t) < THRUST_PAUSE) { return self.off(now); }
            self.level = from;
        } else {
            self.level = if goal > self.level { (self.level + THRUST_UP * dt).min(goal) } else { (self.level - THRUST_DOWN * dt).max(goal) }.min(top);
            if from > 0.0 && self.level < from { if goal <= 0.0 { return self.off(now); } self.level = from; }
        }
        if self.level < 0.01 { return if goal < 0.01 { self.off(now) } else { None }; }
        if (self.level - self.sent).abs() < 0.005 || (self.sent <= top && !(from > 0.0 && self.sent <= 0.0) && self.sent_at.is_some_and(|s| now.saturating_duration_since(s) < THRUST_GAP)) { return None; }   // (a start with a start value waits only THRUST_PAUSE)
        self.sent = self.level; self.sent_at = Some(now); self.offs = 0;
        Some(self.level)
    }
    fn off(&mut self, now: std::time::Instant) -> Option<f64> {
        self.level = 0.0;
        if self.sent > 0.0 { self.sent = 0.0; self.offs = 1; self.off_at = Some(now); }
        else if (1..3).contains(&self.offs) && self.sent_at.is_none_or(|s| now.saturating_duration_since(s) >= THRUST_AGAIN) { self.offs += 1; }
        else { return None; }
        self.sent_at = Some(now);
        Some(0.0)
    }
    /// after a stop (which turns off everything on the toy). (bug hunt B4) When it was thrusting, the pause before it may start again
    /// counts from here: before, the stop forgot it, and a round that came late gave one short push
    pub fn reset(&mut self, now: std::time::Instant) {
        let off_at = if self.level > 0.0 || self.sent > 0.0 { Some(now) } else { self.off_at };
        *self = Self { off_at, ..Self::default() };
    }
}

// ------------------------------------------------------------ a Stop in the middle of a round (bug hunt B2)
//
// A round of the engine's loop works out what the toy should do, lets go of its locks and then hands it over. A Stop in between came
// first, and the command after it: one more move, one more level. So the loop says at which count of stops its round began, and what
// it hands over later counts only while no other Stop came. Everything outside the loop (a try-out, a 0) isn't held to it.
thread_local! { static ROUND: std::cell::Cell<Option<u64>> = const { std::cell::Cell::new(None) }; }
pub struct Round;
impl Drop for Round { fn drop(&mut self) { ROUND.with(|r| r.set(None)); } }
fn round_from(stops: u64) -> Round { ROUND.with(|r| r.set(Some(stops))); Round }
fn round_late(stops: u64) -> bool { ROUND.with(|r| r.get()).is_some_and(|b| b != stops) }
/// a stop the round makes itself: what the same round says after it still counts
fn round_own_stop(stops: u64) { ROUND.with(|r| if r.get().is_some() { r.set(Some(stops)) }); }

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

/// 1.179.0 – the functions that thrust on a toy whose vibration steamytoy drives (never the ones it drives already, never a stroker's)
pub fn thrust_features(features: &[FeatureDesc], plan: &OutputPlan) -> Vec<u32> {
    if plan.kind != Kind::Vibrate || plan.output != OutputType::Vibrate { return vec![]; }
    features.iter().filter(|f| f.outputs.contains(&OutputType::Oscillate) && !plan.features.contains(&f.index)).map(|f| f.index).collect()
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
pub(crate) fn describe_features(d: &ButtplugClientDevice) -> Vec<FeatureDesc> {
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
    /// 1.90.0: when it said so (unix seconds), and true when it did not answer the last question: then the number is old
    pub battery_at: i64,
    pub battery_old: bool,
    pub since: i64,
    pub sim: bool,
    /// what steamytoy drives on it, e.g. "vibration (2 motors)"
    pub uses: String,
    /// what it also has and steamytoy leaves alone
    pub unused: Vec<String>,
    /// (1.118.4) Bluetooth gives it slow time slots right now (60 ms): fast hits can run together; steamytoy keeps asking (until 1.151.1 it also let the toy go once)
    pub slow_link: bool,
}

/// (1.151.2, the user: "Play every dot") Hero plays on a quick link: commands may go out `DOTS_GAP_MS` apart (else 75, the engine's own gap)
static QUICK_DOTS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn quick_dots(on: bool) {
    if QUICK_DOTS.swap(on, std::sync::atomic::Ordering::Relaxed) != on { buttplug_server::device::set_quick_gap(if on { crate::engine::DOTS_GAP_MS } else { 0 }); }
}
/// not on Windows' slow time slots: there one command waits for the one before
pub fn quick_link() -> bool { !echo::slow() }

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
    /// battery level and was gone within a minute) | "failed" (Windows says the adapter has failed)
    pub trouble: &'static str,
    /// 1.200.1 (TODO 306) – no toy connected, but this search saw one whose connection failed (its Bluetooth name)
    pub seen: Option<String>,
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
    battery_at: i64,
    battery_old: bool,
    /// 1.90.0: how long the toy took to answer its last battery question, there and back (ms)
    answer_ms: Option<f64>,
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
    /// (1.200.1) this search: the toy whose connection failed, and how often that happened
    seen: Option<String>,
    fails: u32,
}

impl Inner {
    fn forget_battery(&mut self) { self.battery = None; self.battery_at = 0; self.battery_old = false; self.answer_ms = None; }
    fn searching(&self) -> bool {
        self.search_until.map(|t| std::time::Instant::now() < t).unwrap_or(false)
    }
}

/// 1.16.1 (user: "We need to make sure that a driver crash like that does not happen"): the RZ616 hung again – the toy connected,
/// didn't answer, dropped 13 s later, and steamytoy searched for a minute right into it. steamytoy can't keep a driver from
/// failing, it only stops loading one that doesn't answer any more.
pub fn link_hung(quiet: bool, secs: i64) -> bool { quiet && secs <= 60 }   // (1.24.0: 30 s – 2026-12-04 it was gone after 31)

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
/// 1.200.1 (TODO 306): how often one search tries again after a connection failed. The engine itself tries each toy once per scan.
const TRY_AGAIN: u32 = 3;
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
    /// 1.179.0 – the thrusting motor's speed (already through the ThrustGate)
    thrust: Option<f64>,
}

/// The last stroke move that went to the toy: from, to (0..1), when, how long (ms).
/// ((from, at the least and at the most), to, when, how long)
type StrokeMove = ((f64, f64), f64, std::time::Instant, u32);

/// Strokers – the last safety gate before Bluetooth, for every kind of move (scripts, patterns, sound mode, tests):
/// a move never goes faster than the toy's speed limit. The distance counts from where the toy really is now (the
/// last move followed in time – one cut off half way is still under way), not from where the last command pointed.
/// Unknown (first move, after a stop, or long ago): it can be anywhere from 0 to 1, and the farthest of that counts – also for
/// the next moves, until one got to its end (1.21.0: before, the first move's target counted as "it was there already", so a
/// second one during it could be faster than the limit). Returns the duration and where it can be now.
/// 1.66.22 – the stroker guard (the user, 2026-12-11: strokers "have dangerous movement that can hurt the user"), for every
/// stroker and every kind of move until the stroker rework (Idea 3): never faster than this (%/s: a full stroke in a third of a
/// second, whatever the speed limit says) …
pub const GUARD_TOP_SPEED: f64 = 300.0;
/// … a move that turns back while the toy is still under way takes at least this long, and a quarter longer …
pub const GUARD_TURN_MS: u32 = 150;
/// … and the toy keeps this far from both ends (0..1), so it never slams into an end stop
pub const GUARD_EDGE: f64 = 0.05;

/// The engine's 0..1 → the toy's own way, inside the guard's ends
pub(crate) fn toy_pos(pos: f64) -> f64 { GUARD_EDGE + pos.clamp(0.0, 1.0) * (1.0 - 2.0 * GUARD_EDGE) }
/// … and back, as the engine's 0..100
pub(crate) fn engine_pos(x: f64) -> f64 { (x - GUARD_EDGE) / (1.0 - 2.0 * GUARD_EDGE) * 100.0 }
/// 1.92.0: where a stroker is right now, after the last move that went to it (the middle of what's possible)
pub(crate) fn at_now(last: Option<StrokeMove>, now: std::time::Instant) -> Option<crate::softpause::At> {
    let ((lo, hi), to, at, d) = last?;
    let (from, el) = ((lo + hi) / 2.0, now.saturating_duration_since(at).as_secs_f64() * 1000.0);
    let f = (el / d.max(1) as f64).min(1.0);
    Some(crate::softpause::At { pos: engine_pos(from + (to - from) * f), to: engine_pos(to), left_ms: (d as f64 - el).max(0.0) })
}

pub fn safe_stroke_ms(last: Option<StrokeMove>, now: std::time::Instant, pos: f64, want_ms: u32, limit: f64) -> (u32, (f64, f64)) {
    let mut turning = false;
    let (lo, hi) = match last {
        Some(((lo, hi), to, at, d)) if now.duration_since(at) < Duration::from_secs(10) => {
            let f = (now.duration_since(at).as_secs_f64() * 1000.0 / d.max(1) as f64).min(1.0);
            let (a, b) = (lo + (to - lo) * f, hi + (to - hi) * f);
            // still moving, and the new move goes the other way: a sudden turn
            if f < 1.0 {
                let (was, now_mid) = ((lo + hi) / 2.0, (a + b) / 2.0);
                let (d0, d1) = ((to - was).signum(), (pos - now_mid).signum());
                turning = d0 != 0.0 && d1 != 0.0 && d0 != d1;
            }
            (a, b)
        }
        _ => (0.0, 1.0),
    };
    let dist = (pos - lo).abs().max((pos - hi).abs());
    let per_ms = (limit.clamp(0.05, 1.0) * crate::engine::FULL_STROKE_SPEED).min(GUARD_TOP_SPEED) / 100.0 / 1000.0;
    let mut min = (dist / per_ms).ceil() as u32;
    if turning { min = (min + min / 4).max(GUARD_TURN_MS); }
    (want_ms.max(min).max(20), (lo, hi))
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
    /// (1.118.3) when the last vibration level went to Buttplug: never two within 60 ms
    last_vibe_out: Mutex<Option<std::time::Instant>>,
    /// Only one task at a time may change the scan state.
    scan_lock: tokio::sync::Mutex<()>,
    /// 1.4.2 – the air pump's rules (see AirGate)
    air: Mutex<AirGate>,
    /// 1.179.0 – the thrusting motor's rules (see ThrustGate)
    thrust: Mutex<ThrustGate>,
    /// 1.19.0: how many stops there were – a try that runs ends when it goes up
    stops: std::sync::atomic::AtomicU64,
    /// 1.41.0: the last stop: 0 not known yet, 1 the toy took it, 2 it didn't answer
    stop_ok: Arc<std::sync::atomic::AtomicU8>,
    /// 1.172.0: the part that sends to the toy crashed too often and stays off: a Stop goes to the toy directly
    sending_off: std::sync::atomic::AtomicBool,
    /// 1.101.0, link_shift: (the shift in ms, when it was last looked at, answers at the last line in the log)
    link: Mutex<(f64, Option<std::time::Instant>, u64)>,
    ticks_sim: std::sync::atomic::AtomicU64,
    /// the battery is being asked right now (closing waits for the answer)
    asking: std::sync::atomic::AtomicBool,
    /// 1.128.0 (TODO 173, research 4): a vibration level runs out by itself. The engine's loop renews it every round
    /// (`renew`); when the loop stands still longer than `LEASE`, the guard below sets the toy to 0 on its own
    lease: Mutex<Option<std::time::Instant>>,
    /// the level last put into the mailbox (0 = nothing to run out)
    vibe_wanted: Mutex<f64>,
    /// the guard set it to 0: the engine sends its level again on its next round
    lease_dropped: std::sync::atomic::AtomicBool,
    switched: std::sync::atomic::AtomicBool,
}

/// (1.128.0, TODO 173) how long a vibration level is good for without the engine's loop
pub const LEASE: Duration = Duration::from_millis(600);

impl ToyManager {
    pub fn new(app: AppHandle, settings: Arc<SettingsStore>) -> Arc<Self> {
        let me = Arc::new(Self {
            app, settings, inner: Mutex::new(Inner::default()), log: Mutex::new(VecDeque::new()), scan_lock: tokio::sync::Mutex::new(()),
            mailbox: Mutex::new(Mailbox::default()), stroke_gate: Mutex::new(None), wake: tokio::sync::Notify::new(), slow_warned: Mutex::new(None), last_vibe_out: Mutex::new(None),
            air: Mutex::new(AirGate::default()), thrust: Mutex::new(ThrustGate::default()), stops: Default::default(), stop_ok: Default::default(), sending_off: Default::default(), link: Default::default(), ticks_sim: Default::default(), asking: Default::default(),
            lease: Mutex::new(None), vibe_wanted: Mutex::new(0.0), lease_dropped: Default::default(), switched: Default::default(),
        });
        // (1.128.0, TODO 173) the lease's guard: its own task, so it works when the engine's loop is stuck
        let w = me.clone();
        spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_millis(100)).await;
                let now = std::time::Instant::now();
                let out = w.lease.lock().is_some_and(|t| now > t);
                if out && w.thrust_now() > 0.0 {   // (1.179.0)
                    w.thrust(None);
                    w.log("warn", "steamytoy's loop stood still – the thrusting ran out by itself");
                }
                if out && *w.vibe_wanted.lock() > 0.0 {
                    *w.vibe_wanted.lock() = 0.0;
                    w.lease_dropped.store(true, std::sync::atomic::Ordering::SeqCst);
                    w.mailbox.lock().vibe = Some(0.0); w.wake.notify_one();
                    w.log("warn", "steamytoy's loop stood still – the vibration ran out by itself");
                }
            }
        });
        // (1.172.0, bug 14) everything for the toy goes through this one task, the normal Stop too: a crash in it doesn't end it
        let w = me.clone();
        spawn(async move {
            let (work, after) = (w.clone(), w);
            keep_alive(move || work.clone().command_worker(), move |again| after.clone().sending_crashed(again)).await;
        });
        // the air pump's watchdog: the hold limit and a quiet page, every second
        let w = me.clone();
        spawn(async move {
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
                battery_at: i.battery_at,
                battery_old: i.battery_old,
                since: t.since,
                sim: matches!(t.handle, Handle::Sim),
                uses: t.plan.uses.clone(),
                unused: t.plan.unused.clone(),
                slow_link: matches!(t.kind, Kind::Vibrate) && !matches!(t.handle, Handle::Sim) && echo::slow(),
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
            seen: if i.active.is_none() { i.seen.clone() } else { None },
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
        // (1.200.1, TODO 306) a toy that was found but didn't connect: listens before the first scan starts
        let (me, mut failed) = (self.clone(), buttplug_server::device::connect_failures());
        spawn(async move {
            use tokio::sync::broadcast::error::RecvError;
            loop {
                match failed.recv().await {
                    Ok(name) => me.on_connect_failed(name).await,
                    Err(RecvError::Lagged(_)) => {}
                    Err(RecvError::Closed) => return,
                }
            }
        });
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
        spawn(async move {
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
                            spawn(async move {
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
        spawn(async move {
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
            while t.elapsed() < SCAN_GAP {
                if self.inner.lock().exiting { return; }   // (1.19.0: closing ends the scan itself)
                tokio::time::sleep(Duration::from_millis(100).min(SCAN_GAP.saturating_sub(t.elapsed()))).await;
            }
            // the world may have changed while waiting
            let i = self.inner.lock();
            if want && i.active.is_some() && !i.extra {
                return;
            }
        }
        if self.inner.lock().exiting { return; }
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
            i.seen = None;
            i.fails = 0;
            i.search_until = Some(std::time::Instant::now() + SEARCH_WINDOW);
            i.search_ends = now_secs() + SEARCH_WINDOW.as_secs() as i64;
            i.search_gen
        };
        self.emit();
        let me = self.clone();
        spawn(async move {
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
            let seen = me.inner.lock().seen.clone();
            match seen {
                Some(n) => me.log("warn", format!("{n} is there, but it didn't connect. Search paused: close other apps that use the toy, switch it off and on, then press Connect my toy")),
                None => me.log("", "No toy found within a minute. Search paused: switch your toy on and press Connect my toy"),
            }
        });
    }

    /// 1.200.1 (TODO 306; the user's Gush, 2026-12-28): found, but the connection failed. The engine ignores a toy it tried until the
    /// next scan, so before this one failure used up the whole search. Now the scan starts afresh, a few times per search.
    async fn on_connect_failed(&self, name: String) {
        let again = {
            let mut i = self.inner.lock();
            if i.active.is_some() || i.exiting { return; }
            i.seen = Some(name.clone());
            i.fails += 1;
            i.searching() && i.fails <= TRY_AGAIN
        };
        if !again { self.emit(); return; }
        self.log("", format!("{name} is there, but it didn't connect. Trying again…"));
        tokio::time::sleep(Duration::from_secs(2)).await;
        self.restart_scan().await;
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

    /// 1.72.0 – "stop looking" on steamyhome: the search ends now and the scan stops (Find my toy starts a new one).
    /// A toy that is connected stays as it is.
    pub async fn stop_search(&self) {
        {
            let mut i = self.inner.lock();
            if !i.searching() { return; }
            i.extra = false;
        }
        self.close_search();
        self.set_scanning(false).await;
        self.log("", "Stopped looking. Find my toy starts a new search");
    }

    /// Stop + start (only while searching). Clears Buttplug's "already tried" list.
    pub async fn restart_scan(&self) {
        let _g = self.scan_lock.lock().await;
        // (1.200.1: also when the search ended meanwhile, or a scan would start that nobody stops)
        let over = || { let i = self.inner.lock(); i.active.is_some() || i.exiting || !i.searching() };
        if over() { return; }
        log::info!("bluetooth scan refresh");
        self.set_scanning_locked(false).await;
        if over() { return; }
        self.set_scanning_locked(true).await;
    }

    /// On exit: stop the toy and end the Bluetooth scan cleanly (a scan that's killed mid-way can leave
    /// Windows' Bluetooth watcher stuck until Bluetooth is switched off and on).
    pub async fn shutdown(&self) {
        self.inner.lock().exiting = true;   // from here on no new level or move goes out, only the stop
        self.stop_now();
        let (c, devices, real) = {
            let i = self.inner.lock();
            let real: Vec<Toy> = i.active.iter().chain(i.others.iter()).filter(|t| !matches!(t.handle, Handle::Sim)).cloned().collect();
            (i.client.clone(), i.devices.clone(), real)
        };
        futures::future::join_all(real.iter().map(|t| halt_toy(t))).await;
        let names: Vec<String> = real.iter().map(|t| t.name.clone()).collect();
        // 1.19.0: closing right after a toy connected left Windows' Bluetooth stuck (2026-12-03): the scan was ended a second
        // time, too soon, and the battery was still being asked while the toy was let go. One thing after the other now
        for _ in 0..30 {
            if !self.asking.load(std::sync::atomic::Ordering::Relaxed) { break; }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        let _g = tokio::time::timeout(Duration::from_secs(2), self.scan_lock.lock()).await;
        let (scanning, last) = { let i = self.inner.lock(); (i.scanning, i.last_scan_change) };
        if let (true, Some(t)) = (scanning && c.is_some(), last) { tokio::time::sleep(SCAN_GAP.saturating_sub(t.elapsed())).await; }
        if !names.is_empty() {
            log::info!("letting go of on exit: {}", names.join(", "));
        }
        if let Some(c) = c {
            if scanning {
                let _ = tokio::time::timeout(Duration::from_millis(1500), c.stop_scanning()).await;
                self.inner.lock().scanning = false;
                log::info!("bluetooth scan stopped (exit)");
            }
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
        let movers = thrust_features(&describe_features(&d), &plan);
        let thrust: Vec<ClientDeviceFeature> = d.outputs(OutputType::Oscillate).into_iter().filter(|f| movers.contains(&f.feature_index())).collect();
        let toy = Toy { id: d.index().to_string(), name, kind: plan.kind, handle: Handle::Bp(d, targets), since: now_secs(), plan, air, thrusts: !thrust.is_empty(), thrust };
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
                i.forget_battery();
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
            e.has_thrust = toy.thrusts;
        });
        self.air.lock().reset();
        self.thrust.lock().reset(std::time::Instant::now());
        {
            let mut i = self.inner.lock();
            i.by_you = false;
            i.seen = None;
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
        if self.inner.lock().exiting { return; }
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
            // (1.92.0: gone, so nobody knows where it is when it comes back, and a move that waited doesn't go to it then)
            if i.active.as_ref().is_some_and(|t| t.id == id) { *self.stroke_gate.lock() = None; self.mailbox.lock().stroke = None; }
            let by_you = i.manual.as_deref() == Some(id);
            if by_you {
                i.manual = None;
            }
            if i.active.as_ref().map(|t| t.id.as_str()) == Some(id) && by_you {
                // the Disconnect button: not "lost", no auto-reconnect
                let t = i.active.take().unwrap();
                i.lost = Some((t.name.clone(), t.kind));
                i.lost_at = now_secs();
                i.forget_battery();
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
                i.forget_battery();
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
        if let Some(toy @ Toy { handle: Handle::Bp(..), .. }) = toy {
            halt_toy(&toy).await;   // (1.172.0: up to three tries, before it was one)
            let Toy { handle: Handle::Bp(d, _), name, .. } = toy else { return };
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
        let (id, old) = {
            let mut i = self.inner.lock();
            let Some(name) = i.pending.take() else { return };
            let Some(id) = i.others.iter().find(|t| t.name == name).map(|t| t.id.clone()) else { return };
            let old = i.active.take();
            i.others.extend(old.clone());
            (id, old)
        };
        // (1.19.0: the one before gets its own stop. 1.24.1: until that's done no toy is the active one, so what was meant for the
        // one before can't reach the new one)
        if let Some(o) = &old { halt_toy(o).await; }
        let target = {
            let mut i = self.inner.lock();
            // switched off in the meantime: the one before stays
            let Some(pos) = i.others.iter().position(|t| t.id == id) else {
                if i.active.is_none() {
                    let back = old.and_then(|o| i.others.iter().position(|t| t.id == o.id));
                    i.active = back.map(|p| i.others.remove(p));
                }
                drop(i); self.emit(); return
            };
            let new = i.others.remove(pos);
            self.switched.store(true, std::sync::atomic::Ordering::SeqCst);   // (B6: before it's the active one)
            let between = i.active.replace(new.clone());
            i.others.extend(between);
            i.lost = None;
            i.forget_battery();
            new
        };
        self.stop_now();
        self.log("", format!("Switched to {}", target.name));
        self.on_connected(&target).await;
    }

    /// (bug hunt B27) this toy isn't "the one from before" any more
    pub fn forget_lost(&self, name: &str) { let mut i = self.inner.lock(); if i.lost.as_ref().is_some_and(|l| l.0 == name) { i.lost = None; } }
    pub async fn disconnect_active(self: &Arc<Self>) {
        let toy = self.inner.lock().active.clone();
        let Some(toy) = toy else { return };
        self.stop_now();
        self.inner.lock().manual = Some(toy.id.clone());
        match &toy.handle {
            Handle::Sim => self.on_removed(&toy.id).await,
            Handle::Bp(d, _) => {
                // stop it, then really hang up its Bluetooth link – it shows up again with "Search again"
                halt_toy(&toy).await;   // (1.172.0: up to three tries, before it was one)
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
                    features: vec![0], uses: format!("{} (simulated)", if kind == Kind::Stroke { "stroke" } else { "vibration" }), unused: if k == "thrust" { vec!["thrusting".into()] } else { vec![] },
                };
                self.add_toy(Toy { id: "sim".into(), name: name.into(), kind, handle: Handle::Sim, since: now_secs(), plan, air: None, thrusts: k == "thrust", thrust: vec![] }).await;
            }
            None if present => self.on_removed("sim").await,
            _ => {}
        }
    }

    // ------------------------------------------------------------ outputs

    /// 0..1, already capped by the engine. Never blocks: goes into the mailbox.
    /// false = a Stop came since the engine's round began, so it wasn't taken (B2)
    pub fn vibrate(&self, level: f64) -> bool {
        {
            let mut m = self.mailbox.lock();
            if round_late(self.stops()) { return false; }
            m.vibe = Some(level.clamp(0.0, 1.0));
            *self.vibe_wanted.lock() = level.clamp(0.0, 1.0);
        }
        self.wake.notify_one();
        true
    }
    /// (B2) the engine's loop: one round from here until the answer is dropped
    pub fn round(&self) -> Round { round_from(self.stops()) }

    /// (1.128.0, TODO 173) the engine's loop is alive: the level sent may hold for `LEASE` more
    pub fn renew(&self) { *self.lease.lock() = Some(std::time::Instant::now() + LEASE); }
    /// (bug hunt B6) another toy took over since the last look: it waits for Play like one that just connected. Before, the engine only
    /// noticed the switch when stopping the one before took longer than a round
    pub fn switched(&self) -> bool { self.switched.swap(false, std::sync::atomic::Ordering::SeqCst) }
    /// the guard let the level run out since the last look (the engine sends its level again)
    pub fn lease_dropped(&self) -> bool { self.lease_dropped.swap(false, std::sync::atomic::Ordering::SeqCst) }

    /// (1.172.0, bug 14) the worker below crashed. Nobody empties the mailbox now, so the toy is stopped directly; what waited is
    /// thrown away first, or an old level would come back after the stop. `again` = the worker starts again after this
    async fn sending_crashed(self: Arc<Self>, again: bool) {
        use std::sync::atomic::Ordering::SeqCst;
        if !again { self.sending_off.store(true, SeqCst); }
        *self.mailbox.lock() = Mailbox::default();
        *self.vibe_wanted.lock() = 0.0;
        *self.stroke_gate.lock() = None;
        self.thrust.lock().reset(std::time::Instant::now());
        let toy = self.inner.lock().active.clone();
        let ok = match &toy { Some(t) => halt_toy(t).await, None => true };
        self.stop_ok.store(if ok { 1 } else { 2 }, SeqCst);
        self.log("warn", format!("The part that talks to the toy crashed – {}, {}", if ok { "the toy was stopped" } else { "the toy didn't confirm the stop" }, if again { "it runs again" } else { "it stays off now" }));
        // (the window pauses the video and says so; "toy-dead" is the message that stays)
        let _ = if again { self.app.emit("halted", ()) } else { self.app.emit("toy-dead", serde_json::json!({ "stopped": ok })) };
    }

    /// The worker: sends mailbox commands to the toy one at a time, each with a timeout.
    async fn command_worker(self: Arc<Self>) {
        loop {
            self.wake.notified().await;
            loop {
                let (vibe, stroke, stop, air, thrust) = {
                    let mut m = self.mailbox.lock();
                    (m.vibe.take(), m.stroke.take(), std::mem::take(&mut m.stop), m.air.take(), m.thrust.take())
                };
                if vibe.is_none() && stroke.is_none() && !stop && air.is_none() && thrust.is_none() {
                    break;
                }
                // (tests only, a debug build in a test profile: the file "crash-now" crashes this part once)
                #[cfg(debug_assertions)]
                if crate::store::profile().is_some_and(|p| std::fs::remove_file(p.join("crash-now")).is_ok()) { panic!("a crash for a test"); }
                let Some(toy) = self.inner.lock().active.clone() else { continue };
                let (kind, output) = (toy.kind, toy.plan.output);
                if matches!(toy.handle, Handle::Sim) { if stop { self.stop_ok.store(1, std::sync::atomic::Ordering::Relaxed); } self.sim_hears(vibe, stroke, stop, thrust); continue; }
                let Handle::Bp(d, targets) = &toy.handle else { continue };
                let limit = Duration::from_millis(1000);
                if stop {
                    *self.stroke_gate.lock() = None;   // it stops wherever it is – unknown from now on
                    // stop EVERYTHING on the toy (also functions steamytoy doesn't drive); if the toy doesn't
                    // take the stop command, at least set the driven level to zero
                    let ok = matches!(tokio::time::timeout(limit, d.stop()).await, Ok(Ok(())));
                    self.stop_ok.store(if ok { 1 } else { 2 }, std::sync::atomic::Ordering::Relaxed);
                    if !ok { all_zero(&toy).await; }
                }
                if let (Kind::Vibrate, Some(mut level)) = (kind, vibe) {
                    // (1.118.3, the user on a dense Hero: "the gush started choking ... it starts to put many of the spikes together
                    // and also leave some areas behind, while it looks fine in the timeline") Buttplug only queues a command, so two
                    // levels a few ms apart (a hit's fall, then its 0) went out in one Bluetooth slot and the toy fell behind. Now a
                    // level waits for the slot after the last one and for the toy's answers (`echo::may_send`), at most 0.25 s; a newer
                    // level replaces it meanwhile, a Stop goes first
                    let t0 = std::time::Instant::now();
                    let mut stopped = false;
                    loop {
                        let now = std::time::Instant::now();
                        let mine = self.last_vibe_out.lock().is_none_or(|l| now.duration_since(l) >= Duration::from_millis(if QUICK_DOTS.load(std::sync::atomic::Ordering::Relaxed) { crate::engine::DOTS_GAP_MS - 5 } else { 60 }));
                        if (mine && echo::may_send(now)) || now.duration_since(t0) > Duration::from_millis(250) { break; }
                        tokio::time::sleep(Duration::from_millis(4)).await;
                        let mut m = self.mailbox.lock();
                        if m.stop { stopped = true; break; }
                        if let Some(v) = m.vibe.take() { level = v; }
                    }
                    if !stopped {
                        if let Some(cmd) = level_cmd(output, level) {
                            *self.last_vibe_out.lock() = Some(std::time::Instant::now());
                            self.send(targets, &cmd, limit).await;
                        }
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
                    if output == OutputType::HwPositionWithDuration {
                        self.send(targets, &ClientDeviceOutputCommand::HwPositionWithDuration(ClientDeviceCommandValue::Percent(pos), dur), limit).await;
                    } else {
                        // 1.66.22 the guard: a toy that only takes a position goes there as fast as it can – so it glides
                        // there in small steps over the move's time; a stop or a newer move ends the glide at once
                        let start = (from.0 + from.1) / 2.0;
                        let steps = (dur / 40).clamp(1, 200);
                        for k in 1..=steps {
                            { let m = self.mailbox.lock(); if m.stop || m.stroke.is_some() { break; } }
                            let p = start + (pos - start) * k as f64 / steps as f64;
                            self.send(targets, &ClientDeviceOutputCommand::Position(ClientDeviceCommandValue::Percent(p)), limit).await;
                            if k < steps { tokio::time::sleep(Duration::from_millis((dur / steps) as u64)).await; }
                        }
                    }
                }
                // 1.4.2 – the air pump (its level went through the AirGate)
                if let Some(lv) = air {
                    if let Some(f) = toy.air.clone() {
                        self.send(&[f], &ClientDeviceOutputCommand::Constrict(ClientDeviceCommandValue::Steps(lv.clamp(0, 3))), limit).await;
                    }
                }
                // 1.179.0 – the thrusting motor. A Stop that came while the commands above were on their way goes first
                if let Some(lv) = thrust {
                    if !toy.thrust.is_empty() && !(lv > 0.0 && self.mailbox.lock().stop) {
                        self.send(&toy.thrust, &ClientDeviceOutputCommand::Oscillate(ClientDeviceCommandValue::Percent(lv.clamp(0.0, 1.0))), limit).await;
                    }
                }
            }
        }
    }

    /// Road No164, only in a test profile: what a real toy would be told now, through the same stroke guard, as the event "sim"
    /// (desk/real-test/everyset164.mjs looks there whether a setting really does its job)
    fn sim_hears(&self, vibe: Option<f64>, stroke: Option<(f64, u32, std::time::Instant)>, stop: bool, thrust: Option<f64>) {
        if crate::store::profile().is_none() { return; }
        // (tests only: the made-up toy answers like the real one, with STEAMYTOY_SIM_ANSWER=<ms>)
        if let (Some(v), Some(ms)) = (vibe, std::env::var("STEAMYTOY_SIM_ANSWER").ok().and_then(|s| s.parse::<u64>().ok())) {
            let (t, late) = (std::time::Instant::now(), ms + (v * 1000.0) as u64 % 7 + self.ticks_sim.fetch_add(1, std::sync::atomic::Ordering::Relaxed) * 5 % 13);
            echo::sent("sim", b"Vibrate:1;", t); echo::heard("sim", b"OK;", t + Duration::from_millis(late));
        }
        if stop { *self.stroke_gate.lock() = None; let _ = self.app.emit("sim", serde_json::json!({ "stop": true })); }
        if let Some(v) = thrust { let _ = self.app.emit("sim", serde_json::json!({ "thrust": v })); }
        match (self.active_kind(), vibe, stroke) {
            (Some(Kind::Vibrate), Some(v), _) => { let _ = self.app.emit("sim", serde_json::json!({ "vibe": v })); }
            (Some(Kind::Stroke), _, Some((pos, dur, queued))) => {
                let now = std::time::Instant::now();
                let (dur, from) = safe_stroke_ms(*self.stroke_gate.lock(), now, pos, dur.saturating_sub(queued.elapsed().as_millis() as u32), self.active_settings().speed_limit);
                *self.stroke_gate.lock() = Some((from, pos, now, dur));
                let _ = self.app.emit("sim", serde_json::json!({ "pos": pos, "ms": dur, "from": (from.0 + from.1) / 2.0 }));
            }
            _ => {}
        }
    }

    /// 1.4.2 – the page asks for an air pump level (every second while a video plays; 0 = let go). Nothing happens unless
    /// the toy has an air pump and its switch is on; the AirGate's rules always apply.
    pub fn air(&self, want: i32) {
        // (1.38.2) two statements: the lock on `inner` must be let go before active_settings() takes it again – in one
        // tuple it was held to the end, waited on itself and froze the window the first second the switch was on
        let has = self.inner.lock().active.as_ref().is_some_and(|x| x.air.is_some());
        let t = self.active_settings();
        let want = if has && t.air_on { want } else { 0 };
        let r = self.air.lock().ask(want, t.air_top.max(1) as i32, std::time::Instant::now());
        if let Some(lv) = r {
            self.mailbox.lock().air = Some(lv);
            self.wake.notify_one();
        }
    }
    /// 1.179.0 – the engine asks every 10 ms for the thrusting motor's speed; None = off. Nothing happens unless the toy has one and
    /// its switch is on; the ThrustGate's rules always apply
    pub fn thrust(&self, want: Option<f64>) { self.thrust_as(want, None) }
    /// 1.182.0 – while its start value is looked for: exactly this speed, or off. The person holds it in their hand then, so the limit doesn't count
    pub fn thrust_probe(&self, level: Option<f64>) { self.thrust_as(level.map(|_| 1.0), level) }
    /// the active toy has a thrusting motor and its switch is on
    pub fn can_thrust(&self) -> bool { self.inner.lock().active.as_ref().is_some_and(|x| x.thrusts) && self.active_settings().thrust_on }
    fn thrust_as(&self, want: Option<f64>, probe: Option<f64>) {
        let has = want.is_some() && self.inner.lock().active.as_ref().is_some_and(|x| x.thrusts);
        let (want, from, top) = if has { let t = self.active_settings(); (want.filter(|_| t.thrust_on), probe.unwrap_or(t.thrust_from), probe.unwrap_or(t.thrust_top)) } else { (None, 0.0, 0.0) };
        // (the gate stays locked until the mailbox has it: a Stop comes either before both or after both)
        let mut g = self.thrust.lock();
        if round_late(self.stops()) { return; }   // (B2)
        if let Some(lv) = g.ask(want, from, top, std::time::Instant::now()) {
            let mut m = self.mailbox.lock();
            if round_late(self.stops()) { return; }   // (B2: the Stop waits for this gate's lock to reset it, so nothing stays behind)
            m.thrust = Some(lv);
            drop(m);
            self.wake.notify_one();
        }
    }
    /// how fast the toy was told to thrust last, 0..1
    pub fn thrust_now(&self) -> f64 { self.thrust.lock().sent }

    /// the level the air pump has now (for the window)
    pub fn air_now(&self) -> i32 { self.air.lock().sent }

    /// One command to each planned function – all at once; one that fails doesn't hold up the others.
    async fn send(&self, targets: &[ClientDeviceFeature], cmd: &ClientDeviceOutputCommand, limit: Duration) {
        // while steamytoy closes, the toys are being let go – a command now only fails (the toys were stopped first)
        if self.inner.lock().exiting {
            return;
        }
        // (1.90.0: the time this takes says nothing about the toy – Buttplug only puts the command into its queue here)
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
        let pos = toy_pos(pos);   // (1.66.22 the guard: never the last bit to an end)
        {
            let mut m = self.mailbox.lock();
            if round_late(self.stops()) { return; }   // (B2)
            m.stroke = Some((pos, dur_ms.max(1), std::time::Instant::now()));
        }
        self.wake.notify_one();
    }

    /// 1.90.0: how long the toy took to answer its last battery question (ms; None = it never did), and whether it left the
    /// newest question open. Nothing extra is asked for this: the question goes out once a minute anyway
    /// 1.101.0 (the user: "I thought you can massure the delay in real time with the real toy"): how much later (+) or sooner a vibrator's
    /// commands go out because its Bluetooth link is quicker or slower than the one the timings were found with. Moves slowly, 1 ms per 100 ms.
    pub fn link_shift(&self) -> f64 {
        let now = std::time::Instant::now();
        let mut g = self.link.lock();
        if g.1.is_some_and(|t| now.duration_since(t) < Duration::from_millis(100)) { return g.0; }
        let rested = g.1.is_none_or(|t| now.duration_since(t) > Duration::from_secs(2));
        let a = if self.active_kind() == Some(Kind::Vibrate) { echo::answers() } else { Default::default() };
        let want = one_way(&a).map_or(0.0, |w| SLOW_LINK_MS - w);
        g.0 = if rested { want } else { g.0 + (want - g.0).clamp(-1.0, 1.0) };
        g.1 = Some(now);
        if a.total >= g.2 + 200 || a.total < g.2 {
            g.2 = a.total - a.total % 200;
            if let Some((least, mid, most)) = spread(&a.last) { log::info!("[toy] Bluetooth: the toy answers in {mid:.0} ms ({least:.0} to {most:.0}), slots {:?} ms, the timing moves by {:+.0} ms", a.slot_ms, g.0); }
        }
        g.0
    }

    pub fn answer(&self) -> (Option<f64>, bool) { let i = self.inner.lock(); (i.answer_ms, i.battery_old) }

    /// 1.92.0: where the stroker is now. None = nobody knows (no move since the last stop, or since it connected)
    pub fn stroke_at(&self) -> Option<crate::softpause::At> { at_now(*self.stroke_gate.lock(), std::time::Instant::now()) }

    /// how many stops there were so far
    pub fn stops(&self) -> u64 { self.stops.load(std::sync::atomic::Ordering::SeqCst) }

    /// Everything on the toy off, whatever waits is thrown away
    /// 1.41.0: did the toy take the last stop? (None = not known yet)
    pub fn last_stop_ok(&self) -> Option<bool> { match self.stop_ok.load(std::sync::atomic::Ordering::Relaxed) { 1 => Some(true), 2 => Some(false), _ => None } }

    /// (1.172.0) a real toy is connected, not the made-up one of a test
    pub fn real_toy(&self) -> bool { self.inner.lock().active.as_ref().is_some_and(|t| !matches!(t.handle, Handle::Sim)) }

    pub fn stop_now(&self) {
        // (B2) counted while the thrusting gate and the mailbox are held: a command comes before all of it, or sees that a Stop came
        {
            let mut g = self.thrust.lock();
            g.reset(std::time::Instant::now());   // (1.179.0: before the mailbox, so nothing asked for earlier comes after the stop)
            let mut m = self.mailbox.lock();
            let n = self.stops.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
            round_own_stop(n);
            self.stop_ok.store(0, std::sync::atomic::Ordering::Relaxed);
            m.vibe = None;
            m.stroke = None;
            m.air = None;
            m.thrust = None;
            m.stop = true;
        }
        self.air.lock().reset();   // the stop lets go of the air pump too
        self.wake.notify_one();
        if self.sending_off.load(std::sync::atomic::Ordering::SeqCst) {   // (1.172.0: nobody reads the mailbox any more)
            let (toy, ok) = (self.inner.lock().active.clone(), self.stop_ok.clone());
            if let Some(t) = toy { spawn(async move { ok.store(if halt_toy(&t).await { 1 } else { 2 }, std::sync::atomic::Ordering::Relaxed); }); }
        }
    }

    async fn hello(&self) {
        match self.active_kind() {
            Some(Kind::Vibrate) => {
                self.vibrate(0.35f64.min(self.active_settings().max_vibe));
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
                let n = self.stops();
                self.stroke(t.stroke_max / 100.0, 700);
                tokio::time::sleep(Duration::from_millis(750)).await;
                if self.stops() != n { return; }
                self.stroke(t.stroke_min / 100.0, 700);
            }
            None => {}
        }
    }

    /// true = it was asked and didn't say anything for 3 s
    async fn read_battery(&self) -> bool {
        let Some((id, Handle::Bp(d, _))) = self.inner.lock().active.as_ref().map(|t| (t.id.clone(), t.handle.clone())) else { return false };
        if !d.input_available(InputType::Battery) {
            return false;
        }
        use std::sync::atomic::Ordering::Relaxed;
        if self.inner.lock().exiting { return false; }
        self.asking.store(true, Relaxed);
        let t0 = std::time::Instant::now();
        let said = tokio::time::timeout(Duration::from_secs(3), d.battery()).await;
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        self.asking.store(false, Relaxed);
        match said {
            Ok(Ok(b)) => {
                let changed = {
                    let mut i = self.inner.lock();
                    if i.active.as_ref().is_none_or(|t| t.id != id) { return false; }   // (another toy by now: not its battery)
                    let b = Some(b.min(100));
                    let c = i.battery != b || i.battery_old;
                    i.battery = b;
                    i.battery_at = now_secs();
                    i.battery_old = false;
                    i.answer_ms = Some(ms);
                    c
                };
                if changed {
                    self.emit();
                }
                false
            }
            // (1.24.0: Buttplug itself gives up after a second and says so here – that was taken for an answer, so steamytoy
            // never noticed that the link hung)
            Ok(Err(e)) => { log::warn!("no answer from the toy about its battery ({e})"); self.battery_unanswered(&id); true }
            Err(_) => { log::warn!("no answer from the toy about its battery"); self.battery_unanswered(&id); true }
        }
    }
    /// 1.90.0: the number on screen is an old one now (told every time, so the window can say how old)
    fn battery_unanswered(&self, id: &str) {
        {
            let mut i = self.inner.lock();
            // (a toy that never said a number has none to get old: some don't report it at all)
            if i.battery.is_none() || i.active.as_ref().is_none_or(|t| t.id != id) { return; }
            i.battery_old = true;
        }
        self.emit();
    }
}

/// 1.101.0: the way to the toy on the link every saved timing was found with: Windows' own slots of 60 ms, a command waits for the next one,
/// so half of one on average. Measured with a real Gush 2 (2026-12-14): answers after 90 ms in the middle (54 to 196), with 15 ms slots 26 (18 to 47).
const SLOW_LINK_MS: f64 = 30.0;

/// The way there in ms. The answer comes a whole slot after the command got there, the command waits half a slot: a third of the time there and back.
fn one_way(a: &echo::Answers) -> Option<f64> {
    let w = if a.last.len() >= 6 { spread(&a.last)?.1 / 3.0 } else { a.slot_ms? / 2.0 };
    Some(w.clamp(3.0, 80.0))
}
/// (least, middle, most), the one in ten at both ends left out
fn spread(v: &[f64]) -> Option<(f64, f64, f64)> {
    let mut s = v.to_vec(); s.sort_by(f64::total_cmp);
    let k = s.len() / 10;
    Some((*s.get(k)?, s[s.len() / 2], s[s.len() - 1 - k]))
}

#[cfg(test)]
mod link_tests {
    use super::*;
    /// the two links measured with the real Gush 2
    #[test]
    fn the_timing_follows_the_link() {
        let slow = [102., 82., 69., 109., 78., 178., 88., 67., 81., 121., 196., 54., 112., 96., 81., 120., 90., 71., 101., 79., 92., 69., 83., 122.];
        let quick = [28., 23., 24., 19., 18., 28., 31., 23., 23., 47., 18., 28., 27., 22., 21., 32., 32., 27., 25., 20., 20., 29., 26., 21.];
        let way = |v: &[f64], slot| one_way(&echo::Answers { last: v.to_vec(), slot_ms: slot, total: 24 });
        assert!((way(&slow, None).unwrap() - SLOW_LINK_MS).abs() < 2.0);
        assert!((7.0..10.0).contains(&way(&quick, None).unwrap()));
        assert_eq!(way(&[], Some(15.0)), Some(7.5));
        assert_eq!(way(&[], None), None);   // (a toy that never answers: the timing stays as it is)
    }
    #[test]
    fn each_answer_belongs_to_its_command() {
        let t = std::time::Instant::now(); let at = |ms| t + Duration::from_millis(ms);
        echo::fresh("a");
        echo::sent("a", b"Vibrate:8;", at(0)); echo::sent("a", b"Vibrate:0;", at(130)); echo::sent("a", b"Battery;", at(140));
        echo::heard("a", b"OK;", at(150)); echo::heard("a", b"78;", at(160)); echo::heard("a", b"OK;", at(170)); echo::heard("a", b"OK;", at(171));
        assert_eq!(echo::answers().last, [150.0, 40.0]);
        echo::sent("a", b"Vibrate:8;", at(300)); echo::sent("a", b"Vibrate:0;", at(1500)); echo::heard("a", b"OK;", at(1520));   // (one was lost)
        assert_eq!(echo::answers().last, [150.0, 40.0, 20.0]);
        echo::fresh("b"); assert!(echo::answers().last.is_empty());
    }
}

/// One toy (also one that isn't the active one) off, up to three tries
async fn halt_toy(t: &Toy) -> bool {
    let Handle::Bp(d, _) = &t.handle else { return true };
    if halt_device(d).await { return true; }
    log::warn!("{} didn't take the stop", t.name);
    all_zero(t).await;
    false
}
/// (1.172.0, bug 14) runs `work` and starts it again after a crash, at most 3 times a minute. `crashed` comes first, each time;
/// it's told whether `work` starts again after it (false = it stays off). A `work` that simply ends isn't started again
pub(crate) async fn keep_alive<W, WF, C, CF>(work: W, crashed: C)
where W: Fn() -> WF, WF: std::future::Future<Output = ()> + Send + 'static, C: Fn(bool) -> CF, CF: std::future::Future<Output = ()> {
    let mut when: Vec<std::time::Instant> = vec![];
    loop {
        match spawn(work()).await { Err(e) if e.is_panic() => {} _ => return }
        when.retain(|t| t.elapsed() < Duration::from_secs(60));
        let again = when.len() < 3;
        when.push(std::time::Instant::now());
        crashed(again).await;
        if !again { return; }
    }
}
/// true = the toy took it. (1.172.0: a moment between the tries, a link that just dropped one drops the next one right after it too)
pub(crate) async fn halt_device(d: &ButtplugClientDevice) -> bool {
    for n in 0..3 {
        if n > 0 { tokio::time::sleep(Duration::from_millis(100)).await; }
        if matches!(tokio::time::timeout(Duration::from_millis(1000), d.stop()).await, Ok(Ok(()))) { return true; }
    }
    false
}

/// A toy that doesn't take the stop: at least what steamytoy drives to zero, the air pump too (1.24.1).
/// (Not through `send`: that one is shut while steamytoy closes.)
async fn all_zero(t: &Toy) {
    let Handle::Bp(_, targets) = &t.handle else { return };
    let limit = Duration::from_millis(1000);
    if let (Kind::Vibrate, Some(cmd)) = (t.kind, level_cmd(t.plan.output, 0.0)) {
        let _ = tokio::time::timeout(limit, futures::future::join_all(targets.iter().map(|f| f.run_output(&cmd)))).await;
    }
    if !t.thrust.is_empty() {
        let cmd = ClientDeviceOutputCommand::Oscillate(ClientDeviceCommandValue::Percent(0.0));
        let _ = tokio::time::timeout(limit, futures::future::join_all(t.thrust.iter().map(|f| f.run_output(&cmd)))).await;
    }
    if let Some(f) = &t.air {
        let _ = tokio::time::timeout(limit, f.run_output(&ClientDeviceOutputCommand::Constrict(ClientDeviceCommandValue::Steps(0)))).await;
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
mod thrust_tests {
    use super::*;
    use std::time::Instant;
    use OutputType::*;
    fn f(index: u32, outputs: &[OutputType]) -> FeatureDesc { FeatureDesc { index, description: String::new(), outputs: outputs.to_vec() } }

    #[test]
    fn only_a_vibrators_second_motor_thrusts() {
        let of = |v: &[FeatureDesc]| thrust_features(v, &plan_outputs(v).unwrap());
        assert_eq!(of(&[f(0, &[Oscillate]), f(1, &[Vibrate])]), vec![0], "a JoyHub Firedragon, a Sexverse BuCUE");
        assert!(of(&[f(0, &[Vibrate])]).is_empty());
        assert!(of(&[f(0, &[Oscillate])]).is_empty(), "a toy that only thrusts: steamytoy drives it already");
        assert!(of(&[f(0, &[Position]), f(1, &[Oscillate])]).is_empty(), "never a stroker's");
        assert!(of(&[f(0, &[Vibrate, Oscillate])]).is_empty(), "one motor can't do both");
    }
    #[test]
    fn it_starts_slowly_stays_under_its_limit_and_stops_at_once() {
        let t0 = Instant::now(); let at = |ms: u64| t0 + Duration::from_millis(ms);
        let mut g = ThrustGate::default(); let mut out: Vec<(u64, f64)> = vec![];
        for k in 0..600u64 { if let Some(v) = g.ask(Some(1.0), 0.0, 0.3, at(k * 10)) { out.push((k * 10, v)); } }
        assert!(out.iter().all(|x| x.1 <= 0.3 + 1e-9), "{out:?}");
        assert!(out.iter().all(|x| x.1 <= x.0 as f64 / 1000.0 * THRUST_UP + 1e-6), "never faster than 10 % a second: {out:?}");
        assert!(out.windows(2).all(|w| w[1].0 - w[0].0 >= 400), "{out:?}");
        assert!((out.last().unwrap().1 - 0.3).abs() < 0.01, "{out:?}");
        // the limit turned down while it runs: down to it with the next round
        assert_eq!(g.ask(Some(1.0), 0.0, 0.1, at(6010)), Some(0.1));
        // nothing asks any more: off in the same round, said three times
        let offs: Vec<u64> = (0..300u64).filter_map(|k| { let t = 6020 + k * 10; g.ask(None, 0.0, 0.3, at(t)).map(|v| { assert_eq!(v, 0.0); t }) }).collect();
        assert_eq!(offs, vec![6020, 6320, 6620]);
        // and it starts from nothing again
        assert_eq!(g.ask(Some(1.0), 0.0, 1.0, at(9100)), None);
        assert!((1..100u64).filter_map(|k| g.ask(Some(1.0), 0.0, 1.0, at(9100 + k * 10))).all(|v| v <= 0.1));
    }
    #[test]
    fn a_stop_or_a_hang_never_makes_it_jump() {
        let t0 = Instant::now(); let at = |ms: u64| t0 + Duration::from_millis(ms);
        let mut g = ThrustGate::default();
        for k in 0..500u64 { g.ask(Some(1.0), 0.0, 1.0, at(k * 10)); }
        assert!(g.sent > 0.4);
        g.reset(at(5000));
        assert_eq!(g.ask(Some(1.0), 0.0, 1.0, at(5010)), None, "a late round after a Stop sends nothing");
        for k in 0..200u64 { g.ask(Some(1.0), 0.0, 1.0, at(5020 + k * 10)); }
        let was = g.level;   // (what it really has: the last one sent can be 0.4 s older)
        assert!((g.sent..=was + 0.011).contains(&g.ask(Some(1.0), 0.0, 1.0, at(60_000)).unwrap()), "the loop stood still for a minute");
        assert_eq!(g.ask(Some(f64::NAN), 0.0, 1.0, at(60_010)), Some(0.0));
        // (bug hunt B4) the same with a start value: before, a late round got one push
        let mut g = ThrustGate::default();
        for k in 0..300u64 { g.ask(Some(1.0), 0.35, 0.6, at(k * 10)); }
        assert!(g.sent > 0.3);
        g.reset(at(3000));
        assert!((1..69u64).all(|k| g.ask(Some(1.0), 0.35, 0.6, at(3000 + k * 10)).is_none()), "nothing for 0.7 s after a Stop");
        g.reset(at(3690));   // (the stop goes out again a moment later: that doesn't make the pause longer)
        assert_eq!(g.ask(Some(1.0), 0.35, 0.6, at(3710)), Some(0.35));
        // one that rested may start at once
        let mut g = ThrustGate::default(); g.reset(at(0));
        assert_eq!(g.ask(Some(1.0), 0.35, 0.6, at(10)), Some(0.35));
    }
    /// bug hunt B2: what a round hands over after a Stop from somewhere else is late; after its own stop, and outside a round, it isn't
    #[test]
    fn a_round_that_began_before_a_stop_is_late() {
        assert!(!round_late(7), "no round: everything counts");
        let r = round_from(7);
        assert!(!round_late(7)); assert!(round_late(8));
        round_own_stop(8);
        assert!(!round_late(8)); assert!(round_late(9));
        drop(r);
        assert!(!round_late(9));
        round_own_stop(10); assert!(!round_late(11), "a stop outside a round starts none");
    }
    /// 1.182.0 (TODO 238): with a start value it's told that much or more, or nothing
    #[test]
    fn with_a_start_value_it_thrusts_properly_or_rests() {
        let t0 = Instant::now(); let at = |ms: u64| t0 + Duration::from_millis(ms);
        // a script that goes from nothing to wild and back in 40 s, then hangs around the edge of starting
        let drive = |ms: u64| { let s = ms as f64 / 1000.0; if s < 20.0 { s / 20.0 } else if s < 40.0 { 2.0 - s / 20.0 } else { 0.06 + 0.015 * (s * 2.0).sin() } };
        let mut g = ThrustGate::default(); let mut out: Vec<(u64, f64)> = vec![];
        for k in 0..6000u64 { if let Some(v) = g.ask(Some(drive(k * 10)), 0.35, 0.6, at(k * 10)) { out.push((k * 10, v)); } }
        assert!(out.iter().all(|x| x.1 == 0.0 || (0.35 - 1e-9..=0.6 + 1e-9).contains(&x.1)), "never between nothing and the start value: {out:?}");
        let on = out.iter().find(|x| x.1 > 0.0).unwrap(); assert_eq!(on.1, 0.35, "it starts with its start value"); assert!((1500..2100).contains(&on.0), "{on:?}");
        assert!(out.windows(2).all(|w| w[1].1 - w[0].1 <= THRUST_UP * (w[1].0 - w[0].0) as f64 / 1000.0 + 1e-6 || w[0].1 == 0.0), "then slowly: {out:?}");
        assert!(out.iter().map(|x| x.1).fold(0.0, f64::max) > 0.55);
        assert_eq!(out.windows(2).filter(|w| w[0].1 == 0.0 && w[1].1 > 0.0).count(), 0, "it doesn't stutter at the edge: {out:?}");
        assert_eq!(out.last().unwrap().1, 0.0);
        // nothing asks: off at once from any speed; on again only after a moment
        let mut g = ThrustGate::default();
        for k in 0..300u64 { g.ask(Some(1.0), 0.35, 0.6, at(k * 10)); }
        assert_eq!(g.ask(None, 0.35, 0.6, at(3000)), Some(0.0));
        let again = (1..200u64).find_map(|k| g.ask(Some(1.0), 0.35, 0.6, at(3000 + k * 10)).filter(|v| *v > 0.0).map(|v| (k * 10, v))).unwrap();
        assert!((700..=1100).contains(&again.0) && again.1 == 0.35, "{again:?}");
        // the limit always wins
        assert_eq!(g.ask(Some(1.0), 0.35, 0.2, at(9000)), Some(0.0));
        assert!((1..300u64).all(|k| g.ask(Some(1.0), 0.35, 0.2, at(9000 + k * 10)).unwrap_or(0.0) == 0.0));
        assert!((1..300u64).all(|k| ThrustGate::default().ask(Some(f64::NAN), f64::NAN, 0.5, at(k)).is_none()));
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
        let last = Some(((0.0, 0.0), 1.0, t0, 400));
        let (d, from) = safe_stroke_ms(last, t0 + Duration::from_millis(100), 0.0, 20, 0.8);
        assert!((from.0 - 0.25).abs() < 0.01 && from.0 == from.1, "really at a quarter: {from:?}");
        // 0.25 of the range at 80 % of 650 %/s ≈ 48 ms at least
        assert!(d >= 48, "{d} ms");
        // from unknown: the far end counts – a full stroke at 80 % takes ≈ 192 ms
        let (d2, from) = safe_stroke_ms(None, t0, 0.0, 20, 0.8);
        assert!(d2 >= 192, "{d2} ms");
        // … and it's still under way when the next one comes a quarter in: up to 0.75 left, not the 0 it was sent to
        let first = Some((from, 0.0, t0, d2));
        let (d4, from) = safe_stroke_ms(first, t0 + Duration::from_millis(d2 as u64 / 4), 0.0, 20, 0.8);
        assert!(d4 >= 140 && from.0 == 0.0 && (from.1 - 0.75).abs() < 0.02, "{d4} ms {from:?}");
        // once it got there, it's known (0.1 at the guard's 300 %/s ≈ 34 ms)
        let (d5, from) = safe_stroke_ms(first, t0 + Duration::from_millis(d2 as u64), 0.1, 20, 0.8);
        assert!(d5 <= 40 && from == (0.0, 0.0), "{d5} ms {from:?}");
        // slow enough already: unchanged
        let (d3, _) = safe_stroke_ms(Some(((0.5, 0.5), 0.5, t0, 100)), t0 + Duration::from_millis(500), 0.6, 300, 0.8);
        assert_eq!(d3, 300);
    }
    #[test]
    fn the_guard_keeps_strokers_gentle() {
        let t0 = std::time::Instant::now();
        // speed limit 100 %: still never a full stroke faster than a third of a second
        let (d, _) = safe_stroke_ms(Some(((0.0, 0.0), 0.0, t0, 100)), t0 + Duration::from_millis(500), 1.0, 20, 1.0);
        assert!(d >= 333, "{d} ms");
        // turning back half way through a move: at least GUARD_TURN_MS, even for a short way
        let (d, _) = safe_stroke_ms(Some(((0.0, 0.0), 1.0, t0, 1000)), t0 + Duration::from_millis(500), 0.45, 20, 1.0);
        assert!(d >= GUARD_TURN_MS, "{d} ms");
        // going on the same way is no turn
        let (d, _) = safe_stroke_ms(Some(((0.0, 0.0), 1.0, t0, 1000)), t0 + Duration::from_millis(500), 0.55, 20, 1.0);
        assert!(d < GUARD_TURN_MS, "{d} ms");
    }
}
