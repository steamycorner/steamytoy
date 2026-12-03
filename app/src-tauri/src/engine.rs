//! The output engine: turns steamyvibe patterns, triggers and funscripts into toy commands.
//! Runs one loop every 10 ms. Every output passes the safety caps of the active toy.

use crate::store::{Pattern, SettingsStore, VideoSettings};
use crate::toy::{Kind, ToyManager};
use parking_lot::Mutex;
use serde::Serialize;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// A stroker's full speed, in position units (0..100) per second. Speed limit 1.0 = this.
pub const FULL_STROKE_SPEED: f64 = 650.0;
/// Script speed (units per second) that maps to full vibration.
const FULL_VIBE_SPEED: f64 = 350.0;
/// Vibrators: at most one level change per this time. Lovense toys get their commands over Bluetooth without an
/// answer and without any pause between them; at 20 per second (the old 50 ms) a busy script queued commands up
/// and the toy ran seconds behind – it kept vibrating into quiet parts ("bad brakes") until a pause drained it.
const VIBE_GAP: Duration = Duration::from_millis(110);
/// …so a rise can go out up to one gap late. The script is read this far ahead, so on average a hit lands on time.
const VIBE_LOOKAHEAD_MS: f64 = 55.0;
/// Levels are sent in 20 steps (5 %) – what Lovense toys have. Changes inside a step aren't sent at all.
const VIBE_STEPS: f64 = 20.0;
/// A hit stays on at least this long – a vibrator motor needs a moment to spin up; shorter hits weren't felt.
const VIBE_MIN_ON: Duration = Duration::from_millis(190);
/// A peak that had to wait for the gap still goes out this late at most – later it no longer belongs to its moment.
const VIBE_PEAK_KEEP: Duration = Duration::from_millis(260);

/// Should a vibration level go out now? `last` / `next` are already in steps. Off always goes out at once
/// (that's the brake); other changes wait for the gap.
fn vibe_should_send(last: f64, next: f64, since_last: Option<Duration>, lim: &SendLimits) -> bool {
    if next == last { return false; }
    next == 0.0 || since_last.map(|d| d >= lim.gap).unwrap_or(true)
}

/// 1.3.6 – how fast a vibrator gets new levels. SAFE is what every toy had (Lovense toys queued commands at 20 a second
/// and ran on into quiet parts); FAST is for a toy whose sync & speed test showed it keeps up and stops at once
/// (user: "they all feel like separate hits … I picked 8 because 10 was feeling the same" – the limits, not the Gush).
#[derive(Clone, Copy, Debug)]
pub struct SendLimits { pub gap: Duration, pub min_on: Duration, pub peak_keep: Duration, pub lookahead_ms: f64 }
impl SendLimits {
    pub const SAFE: SendLimits = SendLimits { gap: VIBE_GAP, min_on: VIBE_MIN_ON, peak_keep: VIBE_PEAK_KEEP, lookahead_ms: VIBE_LOOKAHEAD_MS };
    pub const FAST: SendLimits = SendLimits { gap: Duration::from_millis(60), min_on: Duration::from_millis(80), peak_keep: Duration::from_millis(140), lookahead_ms: 30.0 };
}
/// What to send now instead of `q` (0.27.1): a short hit between two sends used to get lost – its rise had to wait for
/// the gap, and by then the line was back at 0 (= what was sent last, so nothing went out). Now the peak waits and goes
/// out as soon as it may (at most VIBE_PEAK_KEEP late), and a hit stays on at least VIBE_MIN_ON. Stop is unaffected
/// (stop_all sends 0 directly).
fn vibe_target(o: &mut Out, q: f64, since: Option<Duration>, now: Instant, lim: &SendLimits) -> f64 {
    let gap_ok = since.map(|d| d >= lim.gap).unwrap_or(true);
    if o.peak_at.map(|t| now.duration_since(t) > lim.peak_keep).unwrap_or(false) { o.peak = 0.0; o.peak_at = None; }
    if q > o.last_vibe && !gap_ok && q > o.peak { o.peak = q; o.peak_at = Some(now); }
    let mut want = q;
    if gap_ok && o.peak > q.max(o.last_vibe) { want = o.peak; }
    if want >= o.peak && gap_ok { o.peak = 0.0; o.peak_at = None; }
    // a hit stays on long enough to be felt
    if want < o.last_vibe && o.last_vibe > 0.0 && o.on_since.map(|t| now.duration_since(t) < lim.min_on).unwrap_or(false) { want = o.last_vibe; }
    want
}

/// Strokers (steamyvibe): the next move is sent this long before the current one ends, so it is
/// already on the toy when the current move finishes. Waiting until the end left the stroker
/// standing still for the Bluetooth round trip before every move – it felt bumpy.
const STROKE_LEAD_MS: f64 = 70.0;

/// When a stroke move of `dur` ms sent now may be followed by the next one.
fn stroke_handover(now: Instant, dur: f64) -> Instant {
    now + Duration::from_millis((dur - STROKE_LEAD_MS).max(dur * 0.5) as u64)
}

/// Remember a stroke move that was just sent: where it goes, when it really ends, and from when the
/// next one may follow early (only useful if that one keeps going the same way – see `must_wait`).
fn note_move(o: &mut Out, now: Instant, target: f64, dur: f64) {
    o.stroke_dir = (target - o.stroke_pos).signum();
    o.stroke_pos = target;
    o.stroke_end = Some(now + Duration::from_millis(dur as u64));
    o.stroke_busy_until = Some(stroke_handover(now, dur));
}

/// A move that turns back (or holds) must wait until the current one has really arrived –
/// sending it early made the toy turn before the top / bottom (strokes stopped at half height).
fn must_wait(o: &Out, now: Instant, target: f64) -> bool {
    let dir = (target - o.stroke_pos).signum();
    let turning = dir == 0.0 || dir != o.stroke_dir;
    turning && o.stroke_end.map(|e| e > now).unwrap_or(false)
}

// ---------------------------------------------------------------- funscript


#[derive(Clone, Debug)]
pub struct Funscript {
    /// (time ms, position 0..100), sorted
    pub actions: Vec<(f64, f64)>,
    /// Stretches where the line stays (almost) level, as (start ms, end ms). Used to keep a
    /// vibrator quiet during long holds (e.g. a minute at 100 %).
    pub holds: Vec<(f64, f64)>,
}

// ---- 1.4.3 – the funscript format, all of it (user: "dig deep into the .funscript extension, what can it do more for
// us?"). No official spec – EroScripts' funlib schema and OFS-SE agree: 1.0 = top-level "actions"; 1.1 = "axes"
// [{id: "L0" | "R0" …, actions}]; 2.0 = top-level "actions" (what a one-axis toy plays) + "channels" {stroke, roll …:
// {actions}}. metadata: title, creator, description, tags, performers, license, notes, type, duration (s),
// durationTime, script_url / video_url / topic_url, chapters [{name, startTime, endTime}], bookmarks [{name, time}] –
// times as "HH:MM:SS.mmm" or plain seconds. "inverted" / "range" are deprecated (inverted is still honoured).

/// The stroke from any layout: the top-level actions, else 2.0's channels.stroke (or L0), else 1.1's axes L0.
pub fn stroke_actions(v: &serde_json::Value) -> Vec<(f64, f64)> {
    let read = |a: &serde_json::Value| -> Vec<(f64, f64)> {
        a.as_array().map(|arr| arr.iter().filter_map(|x| Some((x["at"].as_f64()?, x["pos"].as_f64()?))).collect()).unwrap_or_default()
    };
    let root = read(&v["actions"]);
    if !root.is_empty() { return root; }
    for k in ["stroke", "L0"] { let c = read(&v["channels"][k]["actions"]); if !c.is_empty() { return c; } }
    if let Some(axes) = v["axes"].as_array() {
        for a in axes {
            if a["id"].as_str().is_some_and(|i| i.eq_ignore_ascii_case("L0")) { let c = read(&a["actions"]); if !c.is_empty() { return c; } }
        }
    }
    vec![]
}
/// "HH:MM:SS.mmm", "MM:SS.mmm" or seconds → seconds
pub fn time_span(s: &str) -> Option<f64> {
    let mut t = 0.0;
    for part in s.trim().split(':') { t = t * 60.0 + part.trim().parse::<f64>().ok()?; }
    (t.is_finite() && t >= 0.0).then_some(t)
}
pub fn time_text(sec: f64) -> String {
    let ms = (sec.max(0.0) * 1000.0).round() as u64;
    format!("{:02}:{:02}:{:02}.{:03}", ms / 3_600_000, ms / 60_000 % 60, ms / 1000 % 60, ms % 1000)
}
/// 1.4.4 – what a funscript says about itself (metadata): title, creator, description, tags, performers, license,
/// script_url – only what's there. A steamyscript's own say nothing (steamytoy made it).
/// 1.5.2 – edited: saved from steamyedit (steamylib's right-click menu can delete it).
pub fn meta_of(v: &serde_json::Value) -> serde_json::Value {
    let m = &v["metadata"];
    let mut out = serde_json::Map::new();
    if !m.is_object() { return serde_json::Value::Object(out); }
    // 1.12.0 – a steamyscript: the steamytoy version that made it ("old": before 1.3.26, they had no card), when, and the
    // version it was first made with when it was changed later
    if !m["steamytoy_auto"].is_null() {
        let c = &m["steamytoy_id"];
        let ver = |x: &serde_json::Value| x.as_str().and_then(|s| s.strip_prefix("steamytoy ")).map(|s| s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').take(20).collect::<String>()).filter(|s| !s.is_empty());
        out.insert("ver".into(), ver(&c["by"]).unwrap_or_else(|| "old".into()).into());
        if let Some(d) = c["made"].as_str().and_then(|s| s.get(..10)) { out.insert("made".into(), d.into()); }
        if let Some(f) = ver(&c["first"]["by"]) { out.insert("first".into(), f.into()); }
        return serde_json::Value::Object(out);
    }
    for k in ["title", "creator", "description", "license", "script_url"] {
        if let Some(s) = m[k].as_str().map(str::trim).filter(|s| !s.is_empty()) { out.insert(k.into(), s.chars().take(400).collect::<String>().into()); }
    }
    if m["steamyedit"].as_bool() == Some(true) { out.insert("edited".into(), true.into()); }
    for k in ["tags", "performers"] {
        let list: Vec<String> = m[k].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).take(30).collect()).unwrap_or_default();
        if !list.is_empty() { out.insert(k.into(), list.into()); }
    }
    serde_json::Value::Object(out)
}
/// metadata.chapters → (name, start s, end s), bookmarks → (name, s)
pub fn chapters_of(v: &serde_json::Value) -> (Vec<(String, f64, f64)>, Vec<(String, f64)>) {
    let m = &v["metadata"];
    let t = |x: &serde_json::Value| x.as_str().and_then(time_span).or_else(|| x.as_f64());
    let mut ch: Vec<(String, f64, f64)> = m["chapters"].as_array().map(|a| a.iter().filter_map(|c| {
        let (s, e) = (t(&c["startTime"])?, t(&c["endTime"])?);
        (e > s).then(|| (c["name"].as_str().unwrap_or("").trim().to_string(), s, e))
    }).collect()).unwrap_or_default();
    ch.sort_by(|a, b| a.1.total_cmp(&b.1));
    let mut bm: Vec<(String, f64)> = m["bookmarks"].as_array().map(|a| a.iter().filter_map(|b| Some((b["name"].as_str().unwrap_or("").trim().to_string(), t(&b["time"])?))).collect()).unwrap_or_default();
    bm.sort_by(|a, b| a.1.total_cmp(&b.1));
    (ch, bm)
}

impl Funscript {
    pub fn load(path: &str) -> anyhow::Result<Self> {
        let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path)?)?;
        let inverted = v["inverted"].as_bool().unwrap_or(false);
        let mut actions: Vec<(f64, f64)> = stroke_actions(&v)
            .into_iter()
            .map(|(at, pos)| (at, if inverted { 100.0 - pos } else { pos }.clamp(0.0, 100.0)))
            .collect();
        actions.sort_by(|a, b| a.0.total_cmp(&b.0));
        actions.dedup_by(|a, b| a.0 == b.0);
        if actions.is_empty() {
            anyhow::bail!("the funscript has no actions");
        }
        Ok(Self::from_actions(actions))
    }

    pub fn from_actions(actions: Vec<(f64, f64)>) -> Self {
        // a hold = consecutive actions that stay within ±3 of where the stretch started
        let mut holds = vec![];
        let mut i = 0;
        while i < actions.len() {
            let (t0, p0) = actions[i];
            let mut j = i;
            while j + 1 < actions.len() && (actions[j + 1].1 - p0).abs() <= 3.0 {
                j += 1;
            }
            let t1 = actions[j].0;
            if t1 - t0 >= 1000.0 {
                holds.push((t0, t1));
            }
            // the last point of a stretch is also where the next movement starts
            i = if j > i { j } else { i + 1 };
        }
        Self { actions, holds }
    }

    /// Is t inside a level stretch that lasts at least `min_ms`?
    pub fn in_hold(&self, t: f64, min_ms: f64) -> bool {
        let k = self.holds.partition_point(|h| h.0 <= t);
        k > 0 && {
            let (a, b) = self.holds[k - 1];
            t < b && b - a >= min_ms
        }
    }

    pub fn duration_ms(&self) -> f64 {
        self.actions.last().map(|a| a.0).unwrap_or(0.0)
    }

    /// Index i with actions[i].at <= t < actions[i+1].at
    pub fn segment(&self, t: f64) -> Option<usize> {
        if self.actions.len() < 2 || t < self.actions[0].0 || t >= self.duration_ms() {
            return None;
        }
        let i = self.actions.partition_point(|a| a.0 <= t);
        Some(i.saturating_sub(1))
    }

    pub fn pos_at(&self, t: f64) -> f64 {
        match self.segment(t) {
            Some(i) => {
                let (t0, p0) = self.actions[i];
                let (t1, p1) = self.actions[i + 1];
                p0 + (p1 - p0) * ((t - t0) / (t1 - t0).max(1.0))
            }
            None if t < self.actions[0].0 => self.actions[0].1,
            None => self.actions.last().unwrap().1,
        }
    }

    /// Units per second in the segment at t (0 in pauses / outside the script)
    pub fn speed_at(&self, t: f64) -> f64 {
        match self.segment(t) {
            Some(i) => {
                let (t0, p0) = self.actions[i];
                let (t1, p1) = self.actions[i + 1];
                let dt = (t1 - t0).max(1.0);
                if dt > 4000.0 { 0.0 } else { (p1 - p0).abs() / dt * 1000.0 }
            }
            None => 0.0,
        }
    }

    /// steamylib's intensity: the average speed (units per second) while the script moves –
    /// pauses longer than 4 s don't count, so a long intro doesn't make a wild script look calm.
    pub fn average_speed(&self) -> f64 {
        let (mut dist, mut time) = (0.0, 0.0);
        for w in self.actions.windows(2) {
            let dt = w[1].0 - w[0].0;
            if dt <= 0.0 || dt > 4000.0 { continue; }
            dist += (w[1].1 - w[0].1).abs();
            time += dt;
        }
        if time <= 0.0 { 0.0 } else { dist / time * 1000.0 }
    }

    /// The tile strip: the speed along the video in `steps` pieces, one hex digit each (0 … f)
    pub fn strip(&self, steps: usize, total_ms: f64) -> String {
        self.heatmap(steps, total_ms).iter()
            .map(|v| char::from_digit(((v.clamp(0.0, 1.0)) * 15.0).round() as u32, 16).unwrap_or('0'))
            .collect()
    }

    /// Speed per pixel column for the heatmap, 0..1
    pub fn heatmap(&self, columns: usize, total_ms: f64) -> Vec<f32> {
        let total = total_ms.max(self.duration_ms()).max(1.0);
        (0..columns)
            .map(|c| {
                let a = total * c as f64 / columns as f64;
                let b = total * (c + 1) as f64 / columns as f64;
                let mut best: f64 = 0.0;
                let mut t = a;
                while t < b {
                    best = best.max(self.speed_at(t));
                    t += 50.0;
                }
                (best / 500.0).min(1.0) as f32
            })
            .collect()
    }
}

// ---------------------------------------------------------------- state

#[derive(Clone)]
struct Manual {
    /// trigger id, or "ui"
    source: String,
    pattern: Pattern,
    /// 0..1, None = follow the live intensity setting
    level: Option<f64>,
    started: Instant,
}

struct Player {
    script: Funscript,
    /// what a stroker follows: the script without tiny wiggles (see `stroker_points`), with the Stroke shape
    shaped: Funscript,
    playing: bool,
    /// stopped because the window hung (or the PC slept): stays stopped until the window really paused the video –
    /// a late "it's playing" from the hung window doesn't start the toy again
    halted: bool,
    media_ms: f64,
    synced_at: Instant,
    rate: f64,
    params: VideoSettings,
    /// the video repeats (its length in ms, 0 = it doesn't): the script time goes round in a circle – no gap at the
    /// end, no "seek" at the start (a loop PMV hung for a moment there and broke the loop feel)
    loop_ms: f64,
    /// the video repeats: the script (and the stroker's version) as a ring – the last point glides into the next
    /// round's first one, the first is reached from the round before's last. None = it doesn't repeat (0.28.23: it
    /// held the last point, then jumped to the first – "look where it starts and where it ends")
    ring: Option<Funscript>,
    ring_shaped: Option<Funscript>,
    last_seg: Option<usize>,
    smoothed: f64,
    /// "close call": the toy calms down for a while, then comes back in
    calm: Option<Calm>,
    /// 1.6.0, soft start: the same way back in, from almost nothing, after Play
    soft: Option<Calm>,
    /// not played yet (a new video always starts softly)
    fresh: bool,
    /// the soft start's length at the last Play: changed since = the next Play is soft, so it can be tried (1.11.0)
    soft_len: f64,
    /// steamyedit: every bit plays at its real strength – no soft start, no timer
    edit: bool,
    /// 1.7.0: this steamyscript was made for vibrators – a stroker doesn't move with it (far too fast for one)
    vib_only: bool,
    /// "The speed": this script's top speed (units/s) – with speed_fit it's full strength
    speed_ref: f64,
    /// the script's own lowest … highest point (5th … 95th percentile) – "Use the full range" stretches it
    range: (f64, f64),
}

/// A close call: a fast drop to almost nothing, a hold, then a slow ramp back in.
#[derive(Clone, Copy)]
struct Calm {
    start: Instant,
    hold: f64,
    ramp: f64,
}

impl Calm {
    /// 1 = full, the floor while it holds (seconds since the start; None = over)
    fn factor(&self, floor: f64) -> Option<f64> {
        let e = self.start.elapsed().as_secs_f64();
        if e < 0.3 {
            Some(1.0 - (e / 0.3) * (1.0 - floor))
        } else if e < self.hold {
            Some(floor)
        } else if e < self.hold + self.ramp {
            Some(floor + (1.0 - floor) * ((e - self.hold) / self.ramp).powf(1.5))
        } else {
            None
        }
    }
}

/// 1.6.0 – how much of what the script wants gets through: the close call and the soft start together (1 = all of it)
fn eased(calm: &mut Option<Calm>, soft: &mut Option<Calm>, floor: f64) -> f64 {
    let mut f = 1.0;
    for c in [calm, soft] {
        match c.map(|x| x.factor(floor)) { Some(Some(x)) => f *= x, Some(None) => *c = None, None => {} }
    }
    f
}

/// the soft start is for a video that starts, not for going on after a pause (1.10.2, user: "starts after every pause, which is
/// very confusing"; 2 s before) – only after a break this long, or with Play at the video's beginning, it comes again
const SOFT_AFTER: Duration = Duration::from_secs(600);

/// 1.6.0 – the timer for videos: counts only while a script plays, over all videos. It starts again when it ran out, when
/// another time is set, and when nothing has played for ten minutes.
#[derive(Default)]
struct PlayTimer {
    limit: u32,
    used: f64,
    last: Option<Instant>,
    since: Option<Instant>,
}
/// the toy fades out over the last seconds
const TIMER_FADE: f64 = 5.0;
impl PlayTimer {
    /// every round: the seconds left (None = no timer)
    fn run(&mut self, limit: u32, playing: bool, now: Instant) -> Option<f64> {
        if limit != self.limit { self.limit = limit; self.used = 0.0; }
        if playing {
            if let Some(l) = self.last { self.used += now.duration_since(l).as_secs_f64().min(1.0); }
            else if self.since.is_some_and(|s| now.duration_since(s) > Duration::from_secs(600)) { self.used = 0.0; }
            self.last = Some(now);
            self.since = Some(now);
        } else {
            self.last = None;
        }
        self.left()
    }
    fn left(&self) -> Option<f64> { (self.limit > 0).then(|| self.limit as f64 * 60.0 - self.used) }
}

#[derive(Default)]
struct Out {
    last_vibe: f64,
    last_send: Option<Instant>,
    /// 0.27.1: a peak that came between two sends (it waits for the gap instead of getting lost), and since when
    peak: f64,
    peak_at: Option<Instant>,
    /// when the level last went up – it stays on at least VIBE_MIN_ON
    on_since: Option<Instant>,
    stroke_pos: f64,
    stroke_busy_until: Option<Instant>,
    stroke_up: bool,
    last_emit: Option<Instant>,
    rng: u64,
    rand_step: i64,
    rand_val: f64,
    /// stroker pattern playback: index of the last step sent (-1 = none yet)
    pat_idx: i64,
    /// audio mode: last beat the stroker reacted to
    audio_beat: u64,
    /// audio mode: smoothed loudness for the stroke length (no jumpy long/short strokes)
    audio_len: f64,
    /// stroker: when the current move really ends, and its direction (+1 up, -1 down, 0 hold)
    stroke_end: Option<Instant>,
    stroke_dir: f64,
}

#[derive(Serialize, Clone)]
pub struct OutputEvent {
    /// 0..1 – vibration strength, or stroke position
    pub v: f64,
    pub kind: String,
    pub source: String,
}

pub struct Engine {
    app: AppHandle,
    toys: Arc<ToyManager>,
    settings: Arc<SettingsStore>,
    manual: Mutex<Option<Manual>>,
    pulse_until: Mutex<Option<(Instant, f64)>>,
    player: Mutex<Option<Player>>,
    out: Mutex<Out>,
    esc_at: Mutex<Option<Instant>>,
    calib: Mutex<Option<Calib>>,
    /// steamyedit records live: the toy follows the mouse, not the script (until this moment)
    live_until: Mutex<Option<Instant>>,
    /// 1.6.0: the timer for videos, and when a script last played (a short stop isn't a new start)
    timer: Mutex<PlayTimer>,
    /// audio-reactive mode (listens to the PC or the microphone)
    pub audio: Arc<crate::audio::Audio>,
    /// 1.4.14: when the window last said something (a player's position or "I'm here"), and when it was last asked
    alive: Mutex<Instant>,
    asked: Mutex<Instant>,
    /// the loop's last round – a long gap: the PC slept or the loop was stuck
    last_tick: Mutex<Option<Instant>>,
    /// watchdog: tick counter + what the loop is doing right now
    ticks: std::sync::atomic::AtomicU64,
    /// no toy at the last tick – a preview may run then (1.9.0)
    no_toy: std::sync::atomic::AtomicBool,
    phase: std::sync::atomic::AtomicU8,
    /// 1.3.6: the sync & speed test's "faster sending" switch – 0 = as saved for the toy, 1 = on, 2 = off
    fast_test: std::sync::atomic::AtomicU8,
}

/// 1.4.14 – a playing script (and the sync & speed test) is driven from the window. It says every second where the video
/// is; in between the loop works it out by itself – and went on doing that when the window hung, until the script's end
/// (with a repeating video without an end). Now: quiet for ASK → the loop asks it (an event, so a minimised window whose
/// timers Windows slows down still answers), still quiet after HALT → everything stops and the video is paused.
const ASK: Duration = Duration::from_secs(2);
const HALT: Duration = Duration::from_secs(5);
/// the loop itself stood still this long (the PC slept, or something held it up): everything stops
const GAP: Duration = Duration::from_secs(2);

#[derive(Debug, PartialEq, Clone, Copy)]
enum Pulse { Fine, Ask, Halt }

/// `quiet`: how long the window hasn't said anything · `asked`: how long ago it was last asked
fn window_pulse(quiet: Duration, asked: Duration) -> Pulse {
    if quiet >= HALT { Pulse::Halt } else if quiet >= ASK && asked >= Duration::from_secs(1) { Pulse::Ask } else { Pulse::Fine }
}

const PHASES: [&str; 7] = ["idle", "sync test", "script (vibrate)", "script (stroke)", "pattern", "pattern (stroke)", "sound"];

/// Sync test: a steady beat. The window flashes and clicks on each beat (event "calib-beat"),
/// the toy gets its command "toy timing" ms before/after – the user shifts the timing until both match.
struct Calib {
    start: Instant,
    /// 1.3.2: the speed test – half of each period on (not a short pulse)
    square: bool,
    period_ms: f64,
    next_beat: u64,
    next_stroke: u64,
}

impl Engine {
    pub fn new(app: AppHandle, toys: Arc<ToyManager>, settings: Arc<SettingsStore>) -> Arc<Self> {
        Arc::new(Self {
            audio: crate::audio::Audio::new(app.clone()),
            app,
            toys,
            settings,
            manual: Mutex::new(None),
            pulse_until: Mutex::new(None),
            player: Mutex::new(None),
            out: Mutex::new(Out { rng: 0x9E3779B97F4A7C15, rand_step: -1, pat_idx: -1, ..Default::default() }),
            esc_at: Mutex::new(None),
            calib: Mutex::new(None),
            live_until: Mutex::new(None),
            timer: Mutex::new(PlayTimer::default()),
            alive: Mutex::new(Instant::now()),
            asked: Mutex::new(Instant::now()),
            last_tick: Mutex::new(None),
            ticks: std::sync::atomic::AtomicU64::new(0),
            no_toy: std::sync::atomic::AtomicBool::new(true),
            phase: std::sync::atomic::AtomicU8::new(0),
            fast_test: std::sync::atomic::AtomicU8::new(0),
        })
    }

    pub fn start(self: &Arc<Self>) {
        // Watchdog on its own thread: if the loop stops ticking for 2 s, say where it is stuck.
        let w = self.clone();
        std::thread::spawn(move || {
            use std::sync::atomic::Ordering::Relaxed;
            let mut last = 0u64;
            let mut stuck_since: Option<Instant> = None;
            loop {
                std::thread::sleep(Duration::from_millis(500));
                let now = w.ticks.load(Relaxed);
                if now == last {
                    let since = *stuck_since.get_or_insert_with(Instant::now);
                    if since.elapsed() >= Duration::from_secs(2) && since.elapsed() < Duration::from_millis(2500) {
                        let ph = PHASES.get(w.phase.load(Relaxed) as usize).copied().unwrap_or("?");
                        w.toys.log("warn", format!("Engine stalled for 2 s (while: {ph}) – please send me a screenshot of this log"));
                        // the toy would keep its last strength: stop it from here (the loop stops the rest when it's back)
                        let toys = w.toys.clone();
                        tauri::async_runtime::spawn(async move { toys.stop_outputs().await });
                    }
                } else {
                    if let Some(s) = stuck_since.take() {
                        if s.elapsed() >= Duration::from_secs(2) {
                            w.toys.log("", format!("Engine running again after {:.1} s", s.elapsed().as_secs_f64()));
                        }
                    }
                    last = now;
                }
            }
        });
        let me = self.clone();
        tauri::async_runtime::spawn(async move {
            let mut iv = tokio::time::interval(Duration::from_millis(10));
            iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                iv.tick().await;
                me.tick();
            }
        });
    }

    // ------------------------------------------------------------ controls

    /// Pattern by name for the active toy's type (vibrator: bars, stroker: points).
    fn pattern(&self, name: &str) -> Pattern {
        let stroke = self.toys.active_kind() == Some(Kind::Stroke);
        let s = self.settings.data.read();
        s.patterns.iter().find(|p| p.name == name && p.is_stroke() == stroke)
            .or_else(|| s.patterns.iter().find(|p| p.is_stroke() == stroke))
            .or_else(|| s.patterns.first())
            .cloned()
            .unwrap_or_default()
    }

    pub fn vibe_start(&self, source: &str, pattern: &str, level: Option<f64>) {
        *self.manual.lock() = Some(Manual { source: source.into(), pattern: self.pattern(pattern), level, started: Instant::now() });
        {
            let mut o = self.out.lock();
            o.pat_idx = -1;
            o.stroke_busy_until = None; // start right away, not after a leftover move
            o.stroke_end = None;
            o.stroke_dir = 0.0;
        }
        self.emit_vibe();
    }

    pub fn vibe_stop(&self, source: Option<&str>) {
        let mut m = self.manual.lock();
        if source.is_none() || m.as_ref().map(|x| x.source.as_str()) == source {
            *m = None;
        }
        drop(m);
        self.emit_vibe();
    }

    pub fn vibe_running(&self) -> Option<String> {
        self.manual.lock().as_ref().map(|m| m.source.clone())
    }

    /// Pattern edited in the UI while it plays: pick up the new steps.
    pub fn refresh_pattern(&self) {
        let mut m = self.manual.lock();
        if let Some(x) = m.as_mut() {
            x.pattern = self.pattern(&x.pattern.name.clone());
        }
    }

    fn emit_vibe(&self) {
        let _ = self.app.emit("vibe", self.vibe_running());
    }

    /// 1.3.2, the speed test: hits at `per_s` a second – on for half of each, off for the other half – so you feel from
    /// when the toy only buzzes. Uses the same send limits as a script plays with.
    /// 1.3.6: the limits for the active toy – the test's switch first (not saved), else what's saved for the toy
    pub fn send_limits(&self) -> SendLimits {
        let fast = match self.fast_test.load(std::sync::atomic::Ordering::Relaxed) { 1 => true, 2 => false, _ => self.toys.active_settings().fast_send };
        if fast { SendLimits::FAST } else { SendLimits::SAFE }
    }
    /// the sync & speed test's switch: Some(true / false) tries it, None = what's saved for the toy again
    pub fn set_fast_test(&self, on: Option<bool>) {
        self.fast_test.store(match on { Some(true) => 1, Some(false) => 2, None => 0 }, std::sync::atomic::Ordering::Relaxed);
    }

    pub fn rate_test_start(&self, per_s: f64) {
        // a vibrator: a hit every period (1.3.5: up to 10 a second – the user picked 5, the top). A stroker (1.3.12):
        // `per_s` full strokes a second – up or down every half of it (still inside the range and the speed limit)
        let stroke = self.toys.active_settings().kind == "stroke";
        let period_ms = if stroke { 500.0 / per_s.clamp(0.25, 6.0) } else { 1000.0 / per_s.clamp(0.5, 12.0) };
        *self.manual.lock() = None;
        if let Some(p) = self.player.lock().as_mut() { p.playing = false; }
        *self.calib.lock() = Some(Calib { start: Instant::now() + Duration::from_millis(300), period_ms, next_beat: 0, next_stroke: 0, square: true });
        self.emit_vibe();
    }

    pub fn calib_start(&self, bpm: u32) {
        let period_ms = 60_000.0 / bpm.clamp(30, 180) as f64;
        *self.manual.lock() = None;
        if let Some(p) = self.player.lock().as_mut() {
            p.playing = false;
        }
        // first beat a moment later, so even a large negative timing has room
        *self.calib.lock() = Some(Calib { start: Instant::now() + Duration::from_millis(800), period_ms, next_beat: 0, next_stroke: 0, square: false });
        self.out.lock().stroke_busy_until = None;
        self.emit_vibe();
    }

    pub fn calib_stop(&self) {
        if self.calib.lock().take().is_some() {
            self.toys.vibrate(0.0);
            self.out.lock().last_vibe = -1.0; // the next tick sends 0 again, even if a tick running right now overwrote it
        }
    }

    fn tick_calib(&self, kind: Kind, now: Instant) -> bool {
        let mut g = self.calib.lock();
        let Some(c) = g.as_mut() else { return false };
        let lat = self.toys.active_settings().latency_ms as f64;
        let ms_since = |t: Instant| -> f64 {
            if now >= t { now.duration_since(t).as_secs_f64() * 1000.0 } else { -(t.duration_since(now).as_secs_f64() * 1000.0) }
        };
        let el = ms_since(c.start); // ms since beat 0 (negative before it)
        // 1. the beat itself, for the window (flash + click)
        if el >= c.next_beat as f64 * c.period_ms {
            let _ = self.app.emit("calib-beat", c.next_beat);
            c.next_beat += 1;
        }
        match kind {
            Kind::Vibrate => {
                // a short pulse that starts at beat + timing
                let phase = (el - lat).rem_euclid(c.period_ms);
                let on = el - lat >= 0.0 && phase < if c.square { c.period_ms * 0.5 } else { 130.0 };
                let cap = self.toys.active_settings().max_vibe;
                drop(g);
                self.send_vibe(if on { 0.75f64.min(cap) } else { 0.0 }, "calib", now);
            }
            Kind::Stroke => {
                // arrive at the top / bottom exactly on beat + timing: start the move one period earlier
                let k = c.next_stroke;
                let send_at = k as f64 * c.period_ms + lat - c.period_ms;
                if el >= send_at {
                    c.next_stroke += 1;
                    let t = self.toys.active_settings();
                    let dur = (c.period_ms - (el - send_at)).max(60.0);
                    // (1.3.12, user: "they can however test the latency with the dick in the toy") – only inside the
                    // range, never faster than the speed limit: a move that wouldn't fit gets shorter, around the middle
                    let (lo, hi) = calib_span(t.stroke_min, t.stroke_max, t.speed_limit, dur);
                    let target = if k % 2 == 0 { hi } else { lo };
                    drop(g);
                    self.toys.stroke(target / 100.0, dur as u32);
                    self.out.lock().stroke_pos = target;
                    self.emit_output(target / 100.0, "stroke", "calib", now);
                }
            }
        }
        true
    }

    pub fn stop_all(&self) {
        *self.calib.lock() = None;
        self.audio.stop();
        *self.manual.lock() = None;
        *self.pulse_until.lock() = None;
        if let Some(p) = self.player.lock().as_mut() {
            p.playing = false;
        }
        {
            let mut o = self.out.lock();
            o.last_vibe = -1.0; // the next tick sends 0 again, even if a tick running right now overwrote it
            o.stroke_busy_until = None;
        }
        self.toys.vibrate(0.0);
        let toys = self.toys.clone();
        tauri::async_runtime::spawn(async move { toys.stop_outputs().await });
        let _ = self.app.emit("stopped", ());
        self.emit_vibe();
    }

    /// Something stopped on its own (e.g. sound mode off): toy quiet, stroker stays where it is.
    pub fn stop_outputs_soft(&self) {
        self.out.lock().last_vibe = -1.0; // the next tick sends 0 again, even if a tick running right now overwrote it
        self.toys.vibrate(0.0);
    }

    /// The active toy disappeared: nothing may keep running when it comes back.
    pub fn on_toy_lost(&self) {
        *self.manual.lock() = None;
        self.audio.stop();
        *self.pulse_until.lock() = None;
        // the video gets paused by the window too; the script must not run on its own
        if let Some(p) = self.player.lock().as_mut() {
            p.playing = false;
            p.last_seg = None;
        }
        self.emit_vibe();
    }

    // ------------------------------------------------------------ keys (global hooks)

    pub fn on_key(&self, combo: &str, main: &str, down: bool) {
        if down {
            let stop_keys = self.settings.data.read().stop_keys.clone();
            if stop_keys.iter().any(|k| k == combo) {
                self.stop_all();
                return;
            }
            if main == "Esc" && stop_keys.iter().any(|k| k == "Esc Esc") {
                let mut e = self.esc_at.lock();
                if e.map(|t| t.elapsed() < Duration::from_millis(450)).unwrap_or(false) {
                    *e = None;
                    drop(e);
                    self.stop_all();
                    return;
                }
                *e = Some(Instant::now());
            }
        }
        let triggers = self.settings.data.read().triggers.clone();
        for t in triggers.iter() {
            let t_main = t.key.rsplit('+').next().unwrap_or("");
            let hit = if down { t.key == combo } else { t_main == main };
            if !hit {
                continue;
            }
            let level = if t.level > 0 { Some(t.level as f64 / 100.0) } else { None };
            let pat = if self.toys.active_kind() == Some(Kind::Stroke) { t.stroke_pattern.clone() } else { t.pattern.clone() };
            match (t.action.as_str(), down) {
                ("hold", true) => self.vibe_start(&t.id, &pat, level),
                ("hold", false) => self.vibe_stop(Some(&t.id)),
                ("toggle", true) => {
                    if self.vibe_running().as_deref() == Some(&t.id) {
                        self.vibe_stop(Some(&t.id));
                    } else {
                        self.vibe_start(&t.id, &pat, level);
                    }
                }
                ("pulse", true) => {
                    let lv = level.unwrap_or(self.settings.data.read().vibe.intensity as f64 / 100.0);
                    *self.pulse_until.lock() = Some((Instant::now() + Duration::from_millis(450), lv));
                }
                ("up", true) | ("down", true) => {
                    let d: i32 = if t.action == "up" { 10 } else { -10 };
                    self.settings.update(|s| s.vibe.intensity = (s.vibe.intensity as i32 + d).clamp(0, 100) as u8);
                    let _ = self.app.emit("intensity", self.settings.data.read().vibe.intensity);
                }
                _ => {}
            }
        }
    }

    // ------------------------------------------------------------ player

    pub fn player_load(&self, script: Funscript, params: VideoSettings, vib_only: bool) {
        let shaped = stroke_script(&script, &params);
        let speed_ref = top_speed(&script);
        let range = pos_range(&script);
        let script = self.for_this_toy(script);
        *self.player.lock() = Some(Player {
            speed_ref,
            range,
            script,
            shaped,
            playing: false,
            halted: false,
            media_ms: 0.0,
            synced_at: Instant::now(),
            rate: 1.0,
            params,
            loop_ms: 0.0,
            ring: None,
            ring_shaped: None,
            last_seg: None,
            smoothed: 0.0,
            calm: None,
            soft: None,
            fresh: true,
            soft_len: 0.0,
            edit: false,
            vib_only,
        });
    }

    /// Close call: calm down for `hold` s, then ramp back in over `ramp` s. Pressed again while it holds:
    /// come back in right away (the ramp starts now). Returns the seconds left until it's back to full (0 = none).
    pub fn player_calm(&self, hold: f64, ramp: f64) -> f64 {
        let mut g = self.player.lock();
        let Some(p) = g.as_mut() else { return 0.0 };
        let now = Instant::now();
        let left = match p.calm {
            Some(c) if c.factor(0.0).is_some() && c.start.elapsed().as_secs_f64() < c.hold => {
                // already calm: come back in now
                let r = c.ramp.min(ramp).max(1.0);
                p.calm = Some(Calm { start: now - Duration::from_secs_f64(0.3), hold: 0.3, ramp: r });
                r
            }
            _ => {
                p.calm = Some(Calm { start: now, hold: hold.clamp(2.0, 120.0), ramp: ramp.clamp(1.0, 60.0) });
                hold.clamp(2.0, 120.0) + ramp.clamp(1.0, 60.0)
            }
        };
        p.last_seg = None;
        left
    }

    /// The timer for videos: this many minutes more (0 = the whole time again). Returns the seconds left.
    pub fn player_timer_more(&self, min: f64) -> Option<f64> {
        let mut t = self.timer.lock();
        t.used = if min > 0.0 { t.used - min.min(60.0) * 60.0 } else { 0.0 };
        t.left()
    }

    /// 1.6.0: the time you set is up – the toy has faded out already; the video is paused (event "stopped") and stays so.
    fn timer_up(&self) {
        if let Some(p) = self.player.lock().as_mut() { p.halted = true; }
        self.timer.lock().used = 0.0;
        self.toys.log("info", "The timer is up – the toy was stopped");
        let _ = self.app.emit("timer-up", ());
        self.stop_all();
    }

    /// New script for the open video (steamyscript tuning) – playback position and state stay.
    /// `vib_only`: made for vibrators (None = the same script, changed).
    pub fn player_set_script(&self, script: Funscript, vib_only: Option<bool>) {
        if let Some(p) = self.player.lock().as_mut() {
            if let Some(v) = vib_only { p.vib_only = v; }
            p.shaped = stroke_script(&script, &p.params);
            p.speed_ref = top_speed(&script);
            p.range = pos_range(&script);
            p.script = self.for_this_toy(script);
            p.make_rings();
            p.last_seg = None;
        }
    }

    /// 1.3.2: a vibrator with a speed test result plays parts faster than it can show in half time – 1.3.12 a stroker
    /// too (every second stroke, full length)
    fn for_this_toy(&self, script: Funscript) -> Funscript {
        let ts = self.toys.active_settings();
        if ts.max_rate <= 0.0 { return script; }
        let actions = if ts.kind == "stroke" { half_time_strokes(&script.actions, ts.max_rate) } else { half_time(&script.actions, ts.max_rate) };
        Funscript { holds: script.holds.clone(), actions }
    }

    pub fn player_loaded(&self) -> bool {
        self.player.lock().is_some()
    }

    pub fn player_close(&self) {
        *self.player.lock() = None;
        self.toys.vibrate(0.0);
    }

    pub fn player_params(&self, params: VideoSettings) {
        if let Some(p) = self.player.lock().as_mut() {
            if p.params.stroke_shape != params.stroke_shape || p.params.fill_range != params.fill_range || p.params.min_move != params.min_move {
                p.shaped = stroke_script(&p.script, &params);
                p.ring_shaped = ring_of(&p.shaped, p.loop_ms);
            }
            p.params = params;
            p.last_seg = None;
        }
    }

    /// Returns the seconds the timer has left (None = no timer).
    pub fn player_sync(&self, playing: bool, media_ms: f64, rate: f64, loop_ms: f64, edit: bool) -> Option<f64> {
        let mut seek_to: Option<f64> = None;
        let ts = self.toys.active_settings();
        let soft = self.settings.data.read().playback.soft_start.clamp(0.0, 30.0);
        let rested = self.timer.lock().since.is_none_or(|t| t.elapsed() > SOFT_AFTER);
        self.window_alive();
        {
            let mut g = self.player.lock();
            let Some(p) = g.as_mut() else { return None };
            p.edit = edit;
            if p.halted {
                if playing {
                    drop(g);
                    let _ = self.app.emit("halted", ());   // not paused yet: ask once more
                    return None;
                }
                p.halted = false;
            }
            let predicted = p.media_ms + if p.playing { p.synced_at.elapsed().as_secs_f64() * 1000.0 * p.rate } else { 0.0 };
            // a repeating video: back at the start isn't a jump (the distance the short way round the circle)
            let mut off = (predicted - media_ms).abs();
            if loop_ms > 0.0 { off = off.rem_euclid(loop_ms); off = off.min(loop_ms - off); }
            if (p.loop_ms - loop_ms.max(0.0)).abs() > 0.5 { p.loop_ms = loop_ms.max(0.0); p.make_rings(); }
            if off > 250.0 || playing != p.playing {
                p.last_seg = None;
                if playing {
                    seek_to = Some(media_ms - p.params.offset_ms as f64 - ts.latency_ms as f64);
                }
            }
            // a start: a new video, Play at its beginning, after a long break, or the length was just changed
            if playing && !p.playing && !edit && (p.fresh || rested || media_ms < 500.0 || (p.soft_len - soft).abs() > 0.01) {
                p.fresh = false;
                p.soft_len = soft;
                p.soft = (soft > 0.0).then(|| { let now = Instant::now(); Calm { start: now.checked_sub(Duration::from_millis(300)).unwrap_or(now), hold: 0.3, ramp: soft } });
            }
            p.playing = playing;
            p.media_ms = media_ms;
            p.synced_at = Instant::now();
            p.rate = rate.max(0.1);
        }
        if !playing && self.settings.data.read().playback.stop_on_pause {
            self.out.lock().last_vibe = -1.0; // force a send of 0 on next tick
        }
        // After a seek or on play: glide the stroker to where the script is now.
        let vib_only = self.player.lock().as_ref().is_some_and(|p| p.vib_only);
        if let (Some(t), Some(Kind::Stroke), false) = (seek_to, self.toys.active_kind(), vib_only) {
            let pos = self.player.lock().as_mut().map(|p| {
                let pos = Self::map_pos(&ts, p.ring.as_ref().unwrap_or(&p.script).pos_at(t), &p.params);
                let f = eased(&mut p.calm, &mut p.soft, 0.0);
                let top = Self::map_pos(&ts, 100.0, &p.params);
                top - (top - pos) * f
            }).unwrap_or(50.0);
            self.toys.stroke(pos / 100.0, 350);
            let mut o = self.out.lock();
            o.stroke_pos = pos;
            o.stroke_busy_until = Some(Instant::now() + Duration::from_millis(300));
        }
        self.timer.lock().left()
    }

    fn map_pos(t: &crate::store::ToySettings, p: f64, params: &VideoSettings) -> f64 {
        // Toy feel's range lives inside the toy's safety range (Settings → Toys) – never outside it
        let (smin, smax) = (t.stroke_min.min(t.stroke_max), t.stroke_max.max(t.stroke_min));
        let lo = params.stroke_min.unwrap_or(smin).clamp(smin, smax);
        let hi = params.stroke_max.unwrap_or(smax).clamp(smin, smax).max(lo);
        let p = if params.invert { 100.0 - p } else { p };
        lo + (hi - lo) * p / 100.0
    }

    // ------------------------------------------------------------ the loop

    fn set_phase(&self, i: u8) {
        self.phase.store(i, std::sync::atomic::Ordering::Relaxed);
    }

    /// The window is there (it answered, or told where the video is).
    pub fn window_alive(&self) {
        *self.alive.lock() = Instant::now();
    }

    /// Before every round: is the window still there, and did the loop itself stand still? true = everything was stopped.
    fn guard(&self, now: Instant) -> bool {
        let gap = { let mut l = self.last_tick.lock(); l.replace(now).map(|t| now.duration_since(t)).unwrap_or_default() };
        let test = self.calib.lock().is_some();
        let script = self.player.lock().as_ref().is_some_and(|p| p.playing);
        if gap >= GAP {
            let running = test || script || self.manual.lock().is_some() || self.audio.live().running;
            if running {
                self.halt(format!("steamytoy stood still for {:.0} s (the PC slept, or was too busy) – the toy was stopped", gap.as_secs_f64()));
            }
            return running;
        }
        // patterns, keys and sound mode run without the window – only what the window drives has to hear from it
        if !test && !script {
            *self.alive.lock() = now;
            return false;
        }
        let quiet = now.saturating_duration_since(*self.alive.lock());
        let asked = now.saturating_duration_since(*self.asked.lock());
        match window_pulse(quiet, asked) {
            Pulse::Fine => false,
            Pulse::Ask => {
                *self.asked.lock() = now;
                let _ = self.app.emit("alive", ());
                false
            }
            Pulse::Halt => {
                self.halt(format!("steamytoy's window didn't answer for {:.0} s – the toy was stopped", quiet.as_secs_f64()));
                true
            }
        }
    }

    /// Everything stops, and a playing script stays stopped until the window has paused the video.
    fn halt(&self, why: String) {
        if let Some(p) = self.player.lock().as_mut() {
            if p.playing { p.halted = true; }
        }
        self.toys.log("warn", why);
        self.stop_all();
        let _ = self.app.emit("halted", ());
    }

    fn tick(&self) {
        self.ticks.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.set_phase(0);
        if self.guard(Instant::now()) { return; }
        // the timer for videos: also without a toy, so the countdown is right when one connects
        let playing = self.player.lock().as_ref().is_some_and(|p| p.playing && !p.edit);
        let limit = self.settings.data.read().playback.timer_min.min(600);
        let left = self.timer.lock().run(limit, playing, Instant::now());
        if playing && left.is_some_and(|l| l <= 0.0) { self.timer_up(); return; }
        let fade = if playing { left.map_or(1.0, |l| (l / TIMER_FADE).clamp(0.0, 1.0)) } else { 1.0 };
        let Some(kind) = self.toys.active_kind() else {
            let mut o = self.out.lock();
            o.last_vibe = 0.0;
            o.stroke_busy_until = None;
            self.no_toy.store(true, std::sync::atomic::Ordering::Relaxed);
            return;
        };
        // 1.9.0: steamyvibe works without a toy (a preview in the window, also by a trigger or with sound mode). A toy that
        // connects meanwhile must not start by itself: all of that stops, Start has to be pressed again.
        if self.no_toy.swap(false, std::sync::atomic::Ordering::Relaxed) {
            *self.manual.lock() = None;
            *self.pulse_until.lock() = None;
            self.audio.stop();
            self.emit_vibe();
        }
        let now = Instant::now();

        // 0. The sync test owns the toy while it runs.
        self.set_phase(1);
        if self.tick_calib(kind, now) {
            return;
        }
        // steamyedit records live: the toy follows the mouse (edit_live) – nothing else sends meanwhile
        if self.live_until.lock().map(|u| u > now).unwrap_or(false) {
            return;
        }

        // 1. A playing script owns the toy – also while sound mode still listens (before 0.16.3 sound mode won:
        //    a stroker followed the video's beats to the ends of its range instead of the script's line).
        let script_active = self.player.lock().as_ref().map(|p| p.playing).unwrap_or(false);
        if script_active {
            match kind {
                Kind::Vibrate => { self.set_phase(2); self.tick_script_vibe(now, fade) }
                Kind::Stroke => { self.set_phase(3); self.tick_script_stroke(now, fade) }
            }
            return;
        }

        // 2. Sound mode: the toy follows what you hear.
        let live = self.audio.live();
        if live.running {
            self.set_phase(6);
            self.tick_audio(kind, live, now);
            return;
        }

        // 2. Pulse, then a running pattern, else idle.
        let pulse = {
            let mut p = self.pulse_until.lock();
            match *p {
                Some((until, lv)) if until > now => Some(lv),
                Some(_) => {
                    *p = None;
                    None
                }
                None => None,
            }
        };
        let manual = self.manual.lock().clone();
        if pulse.is_none() && kind == Kind::Stroke {
            if let Some(m) = manual.as_ref().filter(|m| m.pattern.is_stroke() || m.pattern.steps.len() > 1 || m.pattern.name == "Random") {
                self.set_phase(5);
                self.tick_pattern_position(m, now);
                return;
            }
        }
        let value = if let Some(lv) = pulse {
            Some((lv, "pulse".to_string()))
        } else if let Some(m) = &manual {
            self.manual_value(m, now).map(|v| (v, m.source.clone()))
        } else {
            None
        };

        self.set_phase(4);
        match kind {
            Kind::Vibrate => {
                let (v, src) = value.unwrap_or((0.0, String::new()));
                let cap = self.toys.active_settings().max_vibe;
                self.send_vibe(v.min(cap).max(0.0), &src, now);
            }
            Kind::Stroke => match value {
                Some((v, src)) if v > 0.02 => { self.set_phase(5); self.tick_pattern_stroke(v, &src, now) }
                _ => {
                    // read first, then emit: emit_output locks `out` itself (holding it here deadlocked the engine)
                    let pos = self.out.lock().stroke_pos;
                    self.emit_output(pos / 100.0, "stroke", "", now)
                }
            },
        }
    }

    /// Sound mode. Vibrator: strength = how loud the chosen range is. Stroker: one stroke per beat,
    /// alternating up/down, as long as the time between beats (louder = longer strokes).
    fn tick_audio(&self, kind: Kind, live: crate::audio::Live, now: Instant) {
        let t = self.toys.active_settings();
        match kind {
            Kind::Vibrate => self.send_vibe(live.level.min(t.max_vibe).max(0.0), "sound", now),
            Kind::Stroke => {
                let mut o = self.out.lock();
                if live.beat_seq == o.audio_beat || o.stroke_end.map(|u| u > now + Duration::from_millis(15)).unwrap_or(false) {
                    let p = o.stroke_pos;
                    if live.beat_seq < o.audio_beat {
                        o.audio_beat = live.beat_seq; // restarted
                    }
                    drop(o);
                    self.emit_output(p / 100.0, "stroke", "sound", now);
                    return;
                }
                o.audio_beat = live.beat_seq;
                o.stroke_up = !o.stroke_up;
                // stroke length follows the loudness, but smoothed over a few beats
                o.audio_len = if o.audio_len == 0.0 { live.level } else { o.audio_len * 0.6 + live.level * 0.4 };
                let mid = (t.stroke_min + t.stroke_max) / 2.0;
                let half = (t.stroke_max - t.stroke_min) / 2.0 * (0.5 + 0.5 * o.audio_len.clamp(0.0, 1.0));
                let target = if o.stroke_up { mid + half } else { mid - half };
                let dist = (target - o.stroke_pos).abs();
                // the whole time to the next beat: one continuous up / down, no pause at the ends
                let dur = live.beat_interval.clamp(150.0, 1400.0)
                    .max(dist / (t.speed_limit.max(0.05) * FULL_STROKE_SPEED) * 1000.0);
                note_move(&mut o, now, target, dur);
                drop(o);
                self.toys.stroke(target / 100.0, dur as u32);
                self.emit_output(target / 100.0, "stroke", "sound", now);
            }
        }
    }

    /// 0..1 for a manual pattern at this moment (None = finished)
    /// Stroker: the pattern is the movement, played like a tiny funscript. The bars are boiled down to
    /// their turning points and corners (few long, smooth moves instead of a jump every step), and a
    /// move is never cut off: the next one starts when the current one is done.
    fn tick_pattern_position(&self, m: &Manual, now: Instant) {
        let (intensity, tempo, smooth, ramp_ms, session_min) = {
            let s = self.settings.data.read();
            (s.vibe.intensity as f64 / 100.0, s.vibe.stroke_tempo as f64 / 100.0, s.vibe.stroke_smooth, s.vibe.ramp_ms, s.vibe.session_min)
        };
        let t = self.toys.active_settings();
        let stroke_pat = m.pattern.is_stroke();
        let level = m.level.unwrap_or(if stroke_pat { tempo } else { intensity }).clamp(0.0, 1.0);
        let factor = 0.25 + 0.75 * level; // tempo: 100 % = as drawn, 0 % = 4× slower
        let step = (m.pattern.step_ms.max(20) as f64 / factor).max(40.0);
        let el = now.duration_since(m.started).as_secs_f64() * 1000.0;
        if session_min > 0 && m.source == "ui" && el >= session_min as f64 * 60_000.0 {
            self.vibe_stop(Some("ui"));
            return;
        }
        let random = m.pattern.name == "Random" && (stroke_pat || m.pattern.steps.len() <= 1);
        let keys = if random {
            vec![]
        } else if stroke_pat {
            let pts: Vec<(f64, f64)> = m.pattern.points.iter().map(|p| (p[0] / factor, p[1].clamp(0.0, 100.0))).collect();
            ease_points(&pts, smooth)
        } else {
            pattern_keypoints(&m.pattern.steps, step, m.pattern.looped)
        };
        if !random && keys.len() < 2 {
            return;
        }
        let loop_ms = if random { 700.0 / factor } else { keys.last().map(|k| k.0).unwrap_or(step).max(1.0) };
        if !m.pattern.looped && !random && el >= loop_ms {
            self.vibe_stop(Some(&m.source));
            return;
        }

        let mut o = self.out.lock();
        if o.stroke_busy_until.map(|u| u > now).unwrap_or(false) {
            let p = o.stroke_pos;
            drop(o);
            self.emit_output(p / 100.0, "stroke", &m.source, now);
            return;
        }
        // next target: the next key point after "now" in the (looping) pattern
        let (val, arrive_in) = if random {
            o.rng ^= o.rng << 13;
            o.rng ^= o.rng >> 7;
            o.rng ^= o.rng << 17;
            // random position, random move time (0.3 … 0.9 s at full tempo)
            let r2 = (o.rng >> 20) % 600;
            ((o.rng % 1000) as f64 / 10.0, (300.0 + r2 as f64) / factor)
        } else {
            let cyc = if m.pattern.looped { (el / loop_ms).floor() } else { 0.0 };
            let tin = el - cyc * loop_ms;
            // look past the lead time: the move being finished right now is not "next"
            match keys.iter().find(|k| k.0 > tin + STROKE_LEAD_MS + 1.0) {
                Some(k) => (k.1, k.0 - tin),
                // past the last point of this cycle: head for the second point of the next one
                // (the first point equals the last – the loop closes on it)
                None => {
                    let k = keys.get(1).copied().unwrap_or(keys[0]);
                    (k.1, loop_ms - tin + k.0)
                }
            }
        };
        let mid = (t.stroke_min + t.stroke_max) / 2.0;
        let ramp = if ramp_ms > 0 { (el / ramp_ms as f64).min(1.0) } else { 1.0 };
        let full = t.stroke_min + (t.stroke_max - t.stroke_min) * val / 100.0;
        let target = mid + (full - mid) * ramp;
        let dist = (target - o.stroke_pos).abs();
        if must_wait(&o, now, target) {
            let p = o.stroke_pos;
            drop(o);
            self.emit_output(p / 100.0, "stroke", &m.source, now);
            return;
        }
        let dur = arrive_in.max(60.0).max(dist / (t.speed_limit.max(0.05) * FULL_STROKE_SPEED) * 1000.0);
        note_move(&mut o, now, target, dur);
        drop(o);
        self.toys.stroke(target / 100.0, dur as u32);
        self.emit_output(target / 100.0, "stroke", &m.source, now);
    }

    fn manual_value(&self, m: &Manual, now: Instant) -> Option<f64> {
        let (intensity, ramp_ms, session_min) = {
            let s = self.settings.data.read();
            (s.vibe.intensity as f64 / 100.0, s.vibe.ramp_ms, s.vibe.session_min)
        };
        let level = m.level.unwrap_or(intensity);
        let el = now.duration_since(m.started).as_millis() as i64;
        let step_ms = m.pattern.step_ms.max(20) as i64;
        let steps = &m.pattern.steps;
        if steps.is_empty() {
            return None;
        }
        let idx = el / step_ms;
        let raw = if m.pattern.name == "Random" {
            let mut o = self.out.lock();
            if o.rand_step != idx {
                o.rng ^= o.rng << 13;
                o.rng ^= o.rng >> 7;
                o.rng ^= o.rng << 17;
                o.rand_val = 0.15 + (o.rng % 1000) as f64 / 1000.0 * 0.85;
                o.rand_step = idx;
            }
            o.rand_val
        } else if !m.pattern.looped && idx as usize >= steps.len() {
            self.vibe_stop(Some(&m.source));
            return None;
        } else {
            steps[idx as usize % steps.len()] as f64 / 100.0
        };
        let ramp = if ramp_ms > 0 { (el as f64 / ramp_ms as f64).min(1.0) } else { 1.0 };
        let mut fade = 1.0;
        if session_min > 0 && m.source == "ui" {
            let end = session_min as i64 * 60_000;
            if el >= end + 5000 {
                self.vibe_stop(Some("ui"));
                return None;
            }
            if el > end {
                fade = 1.0 - (el - end) as f64 / 5000.0;
            }
        }
        Some(raw * level * ramp * fade)
    }

    /// steamyedit records live: `pos` 0..100 (script units) goes to the toy at once – a stroker within its range and
    /// speed limit (the gate in toy.rs), a vibrator within its maximum. The script stays quiet for 0.4 s after the last one.
    pub fn live(&self, pos: f64) {
        let now = Instant::now();
        *self.live_until.lock() = Some(now + Duration::from_millis(400));
        let ts = self.toys.active_settings();
        let params = self.player.lock().as_ref().map(|p| p.params.clone()).unwrap_or_default();
        match self.toys.active_kind() {
            Some(Kind::Stroke) => {
                let target = Self::map_pos(&ts, pos.clamp(0.0, 100.0), &params);
                self.out.lock().stroke_pos = target;
                self.toys.stroke(target / 100.0, 90);
            }
            Some(Kind::Vibrate) => self.send_vibe((pos / 100.0).clamp(0.0, 1.0).min(ts.max_vibe), "live", now),
            None => {}
        }
    }

    fn send_vibe(&self, v: f64, src: &str, now: Instant) {
        let mut o = self.out.lock();
        let q = (v.clamp(0.0, 1.0) * VIBE_STEPS).round() / VIBE_STEPS;
        let since = o.last_send.map(|t| now.duration_since(t));
        let lim = self.send_limits();
        let want = vibe_target(&mut o, q, since, now, &lim);
        if vibe_should_send(o.last_vibe, want, since, &lim) {
            if want > o.last_vibe { o.on_since = Some(now); }
            o.last_vibe = want;
            o.last_send = Some(now);
            drop(o);
            self.toys.vibrate(want);
        } else {
            drop(o);
        }
        self.emit_output(v, "vibrate", src, now);
    }

    fn tick_pattern_stroke(&self, v: f64, src: &str, now: Instant) {
        let t = self.toys.active_settings();
        let mut o = self.out.lock();
        if o.stroke_busy_until.map(|u| u > now).unwrap_or(false) {
            let p = o.stroke_pos;
            drop(o);
            self.emit_output(p / 100.0, "stroke", src, now);
            return;
        }
        let target = if o.stroke_up { t.stroke_max } else { t.stroke_min };
        o.stroke_up = !o.stroke_up;
        let dist = (target - o.stroke_pos).abs().max(1.0);
        // speed from the level: slow (1.6 s per half stroke) … fast, capped by the speed limit
        let mut dur = 1600.0 - (1600.0 - 180.0) * v;
        let min_dur = dist / (t.speed_limit.max(0.05) * FULL_STROKE_SPEED) * 1000.0;
        dur = dur.max(min_dur);
        note_move(&mut o, now, target, dur);
        o.stroke_busy_until = o.stroke_end; // up, down, up …: every move turns, so no early handover
        drop(o);
        self.toys.stroke(target / 100.0, dur as u32);
        self.emit_output(target / 100.0, "stroke", src, now);
    }

    /// Where in the script the toy should be now: video time minus (video offset + toy timing).
    /// Negative values make the toy act earlier.
    fn script_time(p: &Player, toy_latency_ms: i32) -> f64 {
        let media = p.media_ms + p.synced_at.elapsed().as_secs_f64() * 1000.0 * p.rate;
        Self::wrap(p, media - p.params.offset_ms as f64 - toy_latency_ms as f64)
    }
    /// a repeating video: the script time round the circle. With the ring (the script fits into the video) every
    /// moment of the round has a value; without it never outside the script (its first … last point)
    fn wrap(p: &Player, t: f64) -> f64 {
        if p.loop_ms <= 0.0 { return t; }
        let t = t.rem_euclid(p.loop_ms);
        if p.ring.is_some() { return t; }
        let (first, last) = (p.script.actions.first().map(|a| a.0).unwrap_or(0.0), p.script.duration_ms());
        t.clamp(first, last.max(first))
    }

    /// `fade`: the timer's last seconds (1 = not yet)
    fn tick_script_vibe(&self, now: Instant, fade: f64) {
        let ts = self.toys.active_settings();
        let (cap, lat) = (ts.max_vibe, ts.latency_ms);
        let v = {
            let mut g = self.player.lock();
            let Some(p) = g.as_mut() else { return };
            let t = Self::wrap(p, Self::script_time(p, lat) + self.send_limits().lookahead_ms);
            let sc = p.ring.as_ref().unwrap_or(&p.script);
            let first = sc.actions[0].0;
            let last = sc.duration_ms();
            let raw = if t < first || t > last {
                0.0
            } else if p.params.skip_holds && sc.in_hold(t, p.params.hold_secs.max(0.5) * 1000.0) {
                // long level stretch (e.g. a minute at 100 %): stay quiet
                0.0
            } else {
                let full = if p.params.speed_fit { p.speed_ref } else { FULL_VIBE_SPEED };
                let speed = (sc.speed_at(t) / full).min(1.0);
                // "line": the vibration strength follows the height of the script line ("Use the full range": the
                // script's own lowest … highest point is 0 … 100 %)
                let mut pos = sc.pos_at(t);
                if p.params.fill_range { pos = fill(pos, p.range); }
                let pos = pos / 100.0;
                let line = if p.params.invert { 1.0 - pos } else { pos };
                match p.params.follow.as_str() { "speed" => speed, "both" => line.max(speed), _ => line }
            };
            let moving = raw > 0.0 || (t >= first && t <= last && !(p.params.skip_holds && sc.in_hold(t, p.params.hold_secs.max(0.5) * 1000.0)));
            // Quiet below: low parts of the line are off, not a low hum (low steps already feel strong)
            let raw = quiet_cut(raw, p.params.quiet_below);
            let curved = match p.params.curve.as_str() {
                "soft" => raw.powf(1.6),
                "punchy" => raw.powf(0.55),
                _ => raw,
            };
            let curved = contrast(curved, p.params.contrast);
            let mut target = curved * p.params.strength;
            // Pulse when strong: above ~55 % the vibration throbs about 4 times a second
            if p.params.pulse > 0.0 && target > 0.55 {
                let ph = (t / 1000.0 * std::f64::consts::TAU * 4.0).sin();
                target *= 1.0 - p.params.pulse.clamp(0.0, 1.0) * 0.45 * (0.5 + 0.5 * ph);
            }
            // Always a little: while the script moves, never below this
            if moving && p.params.base_level > 0.0 { target = target.max(p.params.base_level.clamp(0.0, 0.3)); }
            // close call: down to a whisper, then back in · soft start: in from a whisper · the timer's end: out
            target *= eased(&mut p.calm, &mut p.soft, 0.06) * fade;
            // smoothing: 0 = none, 1 = very smooth (per 10 ms tick)
            let alpha = 1.0 - p.params.smoothing.clamp(0.0, 0.97);
            let mut a = alpha.powf(1.5).max(0.02);
            // "The speed": a move is short – rise at once (or a fast move never reaches its height), fade smoothly
            if p.params.follow == "speed" && target > p.smoothed { a = (a * 6.0).min(1.0); }
            p.smoothed += (target - p.smoothed) * a;
            p.smoothed
        };
        self.send_vibe(v.min(cap).max(0.0), "script", now);
    }

    fn tick_script_stroke(&self, now: Instant, fade: f64) {
        let ts = self.toys.active_settings();
        let (speed_cap, lat) = (ts.speed_limit, ts.latency_ms);
        let cmd = {
            let mut g = self.player.lock();
            let Some(p) = g.as_mut() else { return };
            if p.vib_only { return; }
            let t = Self::script_time(p, lat);
            // the stroker's version of the script: tiny wiggles out, the Stroke shape in
            let s = p.ring_shaped.as_ref().unwrap_or(&p.shaped);
            let Some(i) = s.segment(t) else { return };
            let (t1, p1) = s.actions[i + 1];
            // close call: the strokes shrink towards the top (and wait there), then grow back · soft start: they grow from
            // there · the timer's end: they shrink
            let ease = eased(&mut p.calm, &mut p.soft, 0.0) * fade;
            if p.last_seg == Some(i) {
                None
            } else {
                p.last_seg = Some(i);
                let mut target = Self::map_pos(&ts, p1, &p.params);
                if ease < 1.0 {
                    let top = Self::map_pos(&ts, 100.0, &p.params);
                    target = top - (top - target) * ease;
                }
                let dur = ((t1 - t) / p.rate).max(20.0);
                let limit = p.params.speed_limit.unwrap_or(speed_cap).min(speed_cap).max(0.05);
                Some((target, dur, limit))
            }
        };
        if let Some((target, dur, limit)) = cmd {
            let mut o = self.out.lock();
            let dist = (target - o.stroke_pos).abs();
            let min_dur = dist / (limit * FULL_STROKE_SPEED) * 1000.0;
            let dur = dur.max(min_dur);
            o.stroke_pos = target;
            drop(o);
            self.toys.stroke(target / 100.0, dur as u32);
            self.emit_output(target / 100.0, "stroke", "script", now);
        }
    }

    fn emit_output(&self, v: f64, kind: &str, src: &str, now: Instant) {
        let mut o = self.out.lock();
        if o.last_emit.map(|t| now.duration_since(t) < Duration::from_millis(60)).unwrap_or(false) {
            return;
        }
        o.last_emit = Some(now);
        drop(o);
        let _ = self.app.emit("output", OutputEvent { v, kind: kind.into(), source: src.into() });
    }
}

/// Pattern bars → the points that shape the movement: turning points and corners only.
/// Each bar is a point in time (step ms apart); a looped pattern closes back to its first bar.
/// Straight runs and tiny wiggles (< 6 % of the range) are dropped, and points closer than 120 ms merge.
pub fn pattern_keypoints(steps: &[u8], step_ms: f64, looped: bool) -> Vec<(f64, f64)> {
    if steps.is_empty() {
        return vec![(0.0, 50.0), (step_ms, 50.0)];
    }
    let mut pts: Vec<(f64, f64)> = steps.iter().enumerate().map(|(i, &v)| (i as f64 * step_ms, v as f64)).collect();
    if looped || steps.len() == 1 {
        pts.push((steps.len() as f64 * step_ms, steps[0] as f64));
    }
    let n = pts.len();
    let mut keep = vec![false; n];
    keep[0] = true;
    keep[n - 1] = true;
    // turning points always stay
    for i in 1..n - 1 {
        let (d1, d2) = (pts[i].1 - pts[i - 1].1, pts[i + 1].1 - pts[i].1);
        if d1 * d2 < 0.0 || (d1 != 0.0 && d2 == 0.0) || (d1 == 0.0 && d2 != 0.0) {
            keep[i] = true;
        }
    }
    // plus corners that matter (Ramer–Douglas–Peucker between the kept points)
    let kept: Vec<usize> = (0..n).filter(|&i| keep[i]).collect();
    for w in kept.windows(2) {
        rdp_points(&pts, w[0], w[1], 6.0, &mut keep);
    }
    let mut out: Vec<(f64, f64)> = vec![];
    for i in 0..n {
        if !keep[i] { continue; }
        if let Some(l) = out.last_mut() {
            if pts[i].0 - l.0 < 120.0 && i != n - 1 {
                // too close: keep the more extreme of the two
                if (pts[i].1 - 50.0).abs() > (l.1 - 50.0).abs() { *l = (l.0, pts[i].1); }
                continue;
            }
        }
        out.push(pts[i]);
    }
    // drop tiny wiggles between neighbours
    let mut cleaned: Vec<(f64, f64)> = vec![];
    for (i, p) in out.iter().enumerate() {
        if i > 0 && i + 1 < out.len() {
            let (a, c) = (cleaned.last().map(|x: &(f64, f64)| x.1).unwrap_or(out[i - 1].1), out[i + 1].1);
            if (p.1 - a).abs() < 6.0 && (c - p.1).abs() < 6.0 { continue; }
        }
        cleaned.push(*p);
    }
    cleaned
}

/// Vibrators, "Quiet below": anything under `q` (0..0.5 of the line) is off. Above it the level is kept as it
/// is, so a dent under the threshold turns into a real pause and everything else feels the same.
pub fn quiet_cut(raw: f64, q: f64) -> f64 {
    if q > 0.0 && raw < q.min(0.5) { 0.0 } else { raw }
}

/// Stroke shape (steamyfun, strokers): how far along a stroke the toy is after fraction `f` of its time.
/// "round" = soft at both ends (cosine); "peak" = builds up into the top and eases out into the bottom –
/// a sharp tip with curved sides. `up` = this stroke goes towards the top (higher script value).
pub fn shape_ease(shape: &str, up: bool, f: f64) -> f64 {
    let f = f.clamp(0.0, 1.0);
    match shape {
        "round" => (1.0 - (std::f64::consts::PI * f).cos()) / 2.0,
        "peak" => if up { f * f } else { 1.0 - (1.0 - f) * (1.0 - f) },
        _ => f,
    }
}

/// Shape the strokes of a script: every stroke of at least 400 ms (and 5 units) gets 2–4 in-between
/// points on the chosen curve. Pieces stay ≥ 200 ms long – each one is a Bluetooth command, and shorter
/// pieces made strokes bumpy (0.4.6). Shorter strokes stay straight: they're over too fast to feel a shape.
pub fn shape_points(acts: &[(f64, f64)], shape: &str) -> Vec<(f64, f64)> {
    if !(shape == "round" || shape == "peak") || acts.len() < 2 {
        return acts.to_vec();
    }
    let mut out = vec![acts[0]];
    for w in acts.windows(2) {
        let ((t0, p0), (t1, p1)) = (w[0], w[1]);
        let d = t1 - t0;
        if d >= 400.0 && (p1 - p0).abs() >= 5.0 {
            let n = ((d / 200.0).floor() as usize).clamp(2, 4);
            for k in 1..n {
                let f = k as f64 / n as f64;
                out.push((t0 + d * f, p0 + (p1 - p0) * shape_ease(shape, p1 > p0, f)));
            }
        }
        out.push((t1, p1));
    }
    out
}

/// "The speed" fitted to the script: the speed of its fast moves (the 90th percentile of its moves of 3+ units,
/// pauses over 4 s out) – those are full strength. At least 60 units/s, so a very calm script isn't blown up.
pub fn top_speed(s: &Funscript) -> f64 {
    let mut v: Vec<f64> = s.actions.windows(2).filter_map(|w| {
        let (dt, d) = (w[1].0 - w[0].0, (w[1].1 - w[0].1).abs());
        (dt > 0.0 && dt <= 4000.0 && d >= 3.0).then(|| d / dt.max(1.0) * 1000.0)
    }).collect();
    if v.is_empty() { return FULL_VIBE_SPEED; }
    v.sort_by(|a, b| a.total_cmp(b));
    v[((v.len() - 1) as f64 * 0.9).round() as usize].max(60.0)
}

/// What a stroker follows: the script without tiny wiggles, then shaped (Stroke shape round / peak).
/// "Use the full range": p inside the script's own range (lo, hi) → 0 … 100. A script that already uses (almost) all of
/// it, or hardly moves, stays as it is.
pub fn fill(p: f64, (lo, hi): (f64, f64)) -> f64 {
    if hi - lo < 10.0 || (lo <= 2.0 && hi >= 98.0) { return p; }
    ((p - lo) / (hi - lo) * 100.0).clamp(0.0, 100.0)
}
/// The script's lowest … highest point, without the odd outlier (5th … 95th percentile of its points).
pub fn pos_range(s: &Funscript) -> (f64, f64) {
    let mut v: Vec<f64> = s.actions.iter().map(|a| a.1).collect();
    if v.len() < 4 { return (0.0, 100.0); }
    v.sort_by(|a, b| a.total_cmp(b));
    let q = |f: f64| v[((v.len() - 1) as f64 * f).round() as usize];
    (q(0.05), q(0.95))
}

/// The script as one round of a ring (the video repeats every `loop_ms`): the round before's last point in front, the
/// next round's first point behind – so the end glides into the start. None when the video doesn't repeat or the script
/// doesn't fit into one round.
fn ring_of(f: &Funscript, loop_ms: f64) -> Option<Funscript> {
    let (first, end) = (*f.actions.first()?, *f.actions.last()?);
    // (1.14.0: up to half a second longer is cut off – sound and picture often aren't equally long)
    if loop_ms <= 0.0 || end.0 > loop_ms + 500.0 || first.0 < 0.0 || first.0 >= loop_ms { return None; }
    let mut acts: Vec<(f64, f64)> = f.actions.iter().copied().filter(|x| x.0 <= loop_ms).collect();
    if end.0 > loop_ms && acts.last().is_some_and(|x| x.0 < loop_ms - 1.0) { acts.push((loop_ms - 1.0, f.pos_at(loop_ms - 1.0))); }
    let last = *acts.last()?;
    let mut a = Vec::with_capacity(acts.len() + 2);
    a.push((last.0 - loop_ms, last.1));
    a.extend_from_slice(&acts);
    a.push((first.0 + loop_ms, first.1));
    a.dedup_by(|x, y| x.0 <= y.0);
    Some(Funscript::from_actions(a))
}
impl Player {
    fn make_rings(&mut self) {
        self.ring = ring_of(&self.script, self.loop_ms);
        self.ring_shaped = ring_of(&self.shaped, self.loop_ms);
    }
}

fn stroke_script(script: &Funscript, params: &VideoSettings) -> Funscript {
    let shape = params.stroke_shape.as_str();
    let range = pos_range(script);
    let src: Vec<(f64, f64)> = if params.fill_range { script.actions.iter().map(|&(t, p)| (t, fill(p, range))).collect() } else { script.actions.clone() };
    let thin = stroker_points_with(&src, params.min_move.clamp(2.0, 30.0));
    if shape == "round" || shape == "peak" {
        Funscript::from_actions(shape_points(&thin, shape))
    } else {
        Funscript::from_actions(thin)
    }
}

/// Strokers: a script as a stroker can follow it safely. Lines that follow a sound, or busy hand-made parts, wiggle
/// up and down by a few percent every few dozen ms – every wiggle turned the toy around at full force (it shook and
/// slammed). Only real turns stay (the line has to go back at least 6 % – hysteresis like a zig-zag), plus the
/// corners along the way (where the line bends more than 5 %, e.g. the start and end of a hold), and points closer
/// than 50 ms merge. Normal scripts (clear strokes) come through unchanged.
/// `turn`: how far the line has to go back to count as a turn ("Ignore small moves", 6 by default; corners scale along).
pub fn stroker_points_with(pts: &[(f64, f64)], turn: f64) -> Vec<(f64, f64)> {
    #[allow(non_snake_case)]
    let TURN = turn;
    #[allow(non_snake_case)]
    let CORNER: f64 = (turn - 1.0).max(5.0);
    const GAP: f64 = 50.0;
    let n = pts.len();
    if n < 3 { return pts.to_vec(); }
    // 1. the real turns
    let mut turn = vec![false; n];
    turn[0] = true;
    turn[n - 1] = true;
    let (mut ext, mut dir) = (0usize, 0.0f64);
    for i in 1..n {
        let v = pts[i].1;
        if dir == 0.0 {
            if (v - pts[0].1).abs() >= TURN { dir = (v - pts[0].1).signum(); ext = i; }
        } else if dir > 0.0 {
            if v >= pts[ext].1 { ext = i; } else if pts[ext].1 - v >= TURN { turn[ext] = true; dir = -1.0; ext = i; }
        } else if v <= pts[ext].1 { ext = i; } else if v - pts[ext].1 >= TURN { turn[ext] = true; dir = 1.0; ext = i; }
    }
    if dir != 0.0 { turn[ext] = true; }
    // a hold at a turn: keep both of its ends (the zig-zag keeps the last point of a flat top)
    for i in 1..n - 1 {
        if turn[i] && pts[i - 1].1 == pts[i].1 {
            let mut j = i;
            while j > 0 && pts[j - 1].1 == pts[i].1 { j -= 1; }
            turn[j] = true;
        }
    }
    // 2. corners between the turns
    let mut keep = turn.clone();
    let idx: Vec<usize> = (0..n).filter(|&i| turn[i]).collect();
    for w in idx.windows(2) {
        rdp_points(pts, w[0], w[1], CORNER, &mut keep);
    }
    // 3. points closer than GAP merge – a turn wins over a corner
    let mut out: Vec<(f64, f64, bool)> = vec![];
    for i in 0..n {
        if !keep[i] { continue; }
        if let Some(l) = out.last_mut() {
            if pts[i].0 - l.0 < GAP {
                if i == n - 1 || (turn[i] && !l.2) { *l = (pts[i].0.max(l.0), pts[i].1, turn[i]); }
                continue;
            }
        }
        out.push((pts[i].0, pts[i].1, turn[i]));
    }
    out.into_iter().map(|(t, p, _)| (t, p)).collect()
}

#[cfg(test)]
mod loop_tests {
    use super::*;
    fn player(loop_ms: f64) -> Player {
        let script = Funscript::from_actions(vec![(20.0, 0.0), (500.0, 100.0), (980.0, 0.0)]);
        let mut p = Player { speed_ref: 1.0, range: (0.0, 100.0), shaped: script.clone(), script, playing: true, halted: false, media_ms: 0.0, synced_at: Instant::now(),
                 rate: 1.0, params: VideoSettings::default(), loop_ms, ring: None, ring_shaped: None, last_seg: None, smoothed: 0.0, calm: None, soft: None, fresh: true, soft_len: 0.0, edit: false, vib_only: false };
        p.make_rings();
        p
    }
    #[test]
    fn a_repeating_video_goes_round_in_a_circle() {
        let p = player(1000.0);
        // just past the end: the next round's start, not a gap
        assert!((Engine::wrap(&p, 1500.0) - 500.0).abs() < 0.01);
        // the toy's timing pulls it before 0: the end of the round before
        assert!((Engine::wrap(&p, -100.0) - 900.0).abs() < 0.01);
        // between the last point and the end (and before the first): the ring goes on there, nothing is held
        assert_eq!(Engine::wrap(&p, 995.0), 995.0);
        assert_eq!(Engine::wrap(&p, 5.0), 5.0);
        // no repeat: as it is
        assert_eq!(Engine::wrap(&player(0.0), 1500.0), 1500.0);
    }
    #[test]
    fn the_end_glides_into_the_start() {
        // user: "it is still not a clean loop … look where it starts and where it ends" – a script that ends at 40 and
        // starts at 80: across the loop point it goes 40 → 80 in a line, it doesn't hold 40 and jump
        let script = Funscript::from_actions(vec![(33.0, 80.0), (3000.0, 10.0), (7233.0, 40.0)]);
        let ring = ring_of(&script, 7296.0).expect("fits");
        let (a, b) = (ring.pos_at(7233.0), ring.pos_at(7296.0 + 33.0));
        assert_eq!((a, b), (40.0, 80.0));
        let mid = ring.pos_at(7264.5);   // halfway from 7233 to 7329 (the next round's 33)
        assert!((mid - 53.0).abs() < 1.0, "{mid}");
        // and the start is reached from the round before's end
        assert!((ring.pos_at(0.0) - 66.0).abs() < 1.5, "{}", ring.pos_at(0.0));
        // a script longer than the video: no ring
        assert!(ring_of(&script, 5000.0).is_none());
        assert!(ring_of(&script, 0.0).is_none());
    }
}

#[cfg(test)]
mod stroker_tests {
    use super::*;
    #[test]
    fn tiny_wiggles_are_dropped_real_strokes_stay() {
        // clear strokes: unchanged
        let clear = vec![(0.0, 10.0), (400.0, 90.0), (800.0, 10.0), (1200.0, 90.0), (1600.0, 10.0)];
        assert_eq!(stroker_points_with(&clear, 6.0), clear);
        // a line that follows a sound: a slow fall with ±2 wiggles every 30 ms, and a sharp rise every 600 ms
        let mut busy = vec![];
        let mut t = 0.0;
        for k in 0..6 {
            let start = k as f64 * 600.0;
            busy.push((start, 25.0));
            busy.push((start + 40.0, 45.0));
            t = start + 70.0;
            let mut j = 0;
            while t < start + 600.0 - 1.0 {
                let base = 45.0 - (t - start - 40.0) / 560.0 * 20.0;
                busy.push((t, base + if j % 2 == 0 { 2.0 } else { -2.0 }));
                t += 30.0; j += 1;
            }
        }
        busy.push((t, 25.0));
        let thin = stroker_points_with(&busy, 6.0);
        assert!(thin.len() * 3 < busy.len(), "{} of {} points left", thin.len(), busy.len());
        // no turn back smaller than 6 %
        for w in thin.windows(3) {
            let (a, b, c) = (w[0].1, w[1].1, w[2].1);
            if (b - a).signum() != (c - b).signum() && (b - a) != 0.0 && (c - b) != 0.0 {
                assert!((b - a).abs() >= 3.0 && (c - b).abs() >= 3.0, "a wiggle stayed: {a} {b} {c}");
            }
        }
        // the peaks are still there
        for k in 0..6 { assert!(thin.iter().any(|p| (p.0 - (k as f64 * 600.0 + 40.0)).abs() < 60.0 && p.1 >= 44.0), "peak {k}"); }
        // no two points closer than 50 ms
        assert!(thin.windows(2).all(|w| w[1].0 - w[0].0 >= 50.0));
    }
    #[test]
    fn holds_keep_both_ends() {
        let pts = vec![(0.0, 10.0), (500.0, 90.0), (2500.0, 90.0), (3000.0, 10.0)];
        assert_eq!(stroker_points_with(&pts, 6.0), pts);
    }
}

/// Smoothness: each move between two points gets eased ends (slow out of a turn, slow into the next)
/// by adding in-between points on a cosine curve. 0 = straight lines, 1 = fully eased.
/// Short moves (< 240 ms) stay as they are – the toy can't follow finer steps.
pub fn ease_points(pts: &[(f64, f64)], smooth: f64) -> Vec<(f64, f64)> {
    let s = smooth.clamp(0.0, 1.0);
    let mut sorted: Vec<(f64, f64)> = pts.to_vec();
    sorted.sort_by(|a, b| a.0.total_cmp(&b.0));
    if s < 0.01 || sorted.len() < 2 {
        return sorted;
    }
    let mut out = vec![sorted[0]];
    for w in sorted.windows(2) {
        let ((t0, p0), (t1, p1)) = (w[0], w[1]);
        let d = t1 - t0;
        if d >= 400.0 && (p1 - p0).abs() >= 5.0 {
            // pieces of at least ~200 ms: each one is a Bluetooth command, more pieces = more seams
            let n = ((d / 200.0).floor() as usize).clamp(2, 4);
            for k in 1..n {
                let f = k as f64 / n as f64;
                let e = (1.0 - s) * f + s * (1.0 - (std::f64::consts::PI * f).cos()) / 2.0;
                out.push((t0 + d * f, p0 + (p1 - p0) * e));
            }
        }
        out.push((t1, p1));
    }
    out
}

#[cfg(test)]
mod smooth_tests {
    use super::*;
    #[test]
    fn vibration_commands_are_few_but_off_is_instant() {
        let ms = |x| Some(Duration::from_millis(x));
        let l = &SendLimits::SAFE;
        assert!(!vibe_should_send(0.5, 0.5, ms(500), l), "same step: nothing to send");
        assert!(!vibe_should_send(0.5, 0.55, ms(50), l), "too soon after the last one");
        assert!(vibe_should_send(0.5, 0.55, ms(120), l));
        assert!(vibe_should_send(0.5, 0.0, ms(10), l), "off goes out at once");
        assert!(vibe_should_send(-1.0, 0.0, ms(10), l), "forced send after a pause");
        assert!(vibe_should_send(0.0, 0.3, None, l));
        assert!(vibe_should_send(0.5, 0.55, ms(70), &SendLimits::FAST), "fast: 60 ms are enough");
    }

    #[test]
    fn quiet_below_turns_low_parts_off() {
        assert_eq!(quiet_cut(0.13, 0.2), 0.0);
        assert_eq!(quiet_cut(0.25, 0.2), 0.25);
        assert_eq!(quiet_cut(0.13, 0.0), 0.13);
    }

    #[test]
    fn stroke_shapes() {
        let up = [(0.0, 0.0), (800.0, 100.0)];
        let down = [(0.0, 100.0), (800.0, 0.0)];
        // straight leaves the script alone
        assert_eq!(shape_points(&up, "straight"), up.to_vec());
        // 800 ms = 4 pieces of 200 ms
        let r = shape_points(&up, "round");
        assert_eq!(r.len(), 5);
        assert!(r.windows(2).all(|w| w[1].0 - w[0].0 >= 199.0));
        assert!(r[1].1 < 25.0 && (r[2].1 - 50.0).abs() < 0.01 && r[3].1 > 75.0, "round: soft at both ends {r:?}");
        // peak: slow out of the bottom, fast into the top …
        let pu = shape_points(&up, "peak");
        assert!(pu[1].1 < 10.0 && pu[3].1 < 75.0, "peak up {pu:?}");
        // … fast away from the top, slow into the bottom
        let pd = shape_points(&down, "peak");
        assert!(pd[1].1 < 60.0 && pd[3].1 < 10.0, "peak down {pd:?}");
        // short strokes stay straight
        assert_eq!(shape_points(&[(0.0, 0.0), (300.0, 100.0)], "peak").len(), 2);
        // ends are untouched
        assert_eq!(*pu.last().unwrap(), (800.0, 100.0));
    }

    #[test]
    fn eased_moves_use_few_long_pieces() {
        // one 1.2 s stroke 0 -> 100 with full smoothing: at most 4 pieces, each >= 200 ms
        let out = ease_points(&[(0.0, 0.0), (1200.0, 100.0)], 1.0);
        assert!(out.len() - 1 <= 4, "{} pieces", out.len() - 1);
        assert!(out.windows(2).all(|w| w[1].0 - w[0].0 >= 199.0));
        // short moves are not split at all
        assert_eq!(ease_points(&[(0.0, 0.0), (300.0, 100.0)], 1.0).len(), 2);
    }
    #[test]
    fn turning_moves_wait_for_the_top() {
        let now = Instant::now();
        let mut o = Out::default();
        o.stroke_pos = 0.0;
        note_move(&mut o, now, 100.0, 300.0); // going up to the top, 300 ms
        let early = now + Duration::from_millis(240);
        assert!(must_wait(&o, early, 20.0), "turning down before the top must wait");
        o.stroke_pos = 60.0; o.stroke_dir = 1.0; // mid-way up, next point higher: may go early
        assert!(!must_wait(&o, early, 90.0));
        assert!(!must_wait(&o, now + Duration::from_millis(301), 20.0), "after arriving it may turn");
    }
    #[test]
    fn next_move_is_handed_over_early() {
        let now = Instant::now();
        assert_eq!(stroke_handover(now, 500.0) - now, Duration::from_millis(430));
        assert_eq!(stroke_handover(now, 100.0) - now, Duration::from_millis(50)); // never before half
    }
}

fn rdp_points(pts: &[(f64, f64)], a: usize, b: usize, eps: f64, keep: &mut [bool]) {
    if b <= a + 1 { return; }
    let (x0, y0) = pts[a];
    let (x1, y1) = pts[b];
    let (mut best, mut idx) = (0.0, a);
    for i in a + 1..b {
        let (x, y) = pts[i];
        let ly = y0 + (y1 - y0) * (x - x0) / (x1 - x0).max(1e-9);
        if (y - ly).abs() > best { best = (y - ly).abs(); idx = i; }
    }
    if best > eps {
        keep[idx] = true;
        rdp_points(pts, a, idx, eps, keep);
        rdp_points(pts, idx, b, eps, keep);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn script() -> Funscript {
        Funscript::from_actions(vec![(0.0, 0.0), (500.0, 100.0), (1000.0, 0.0), (6000.0, 0.0)])
    }

    #[test]
    fn a_script_starts_softly_and_the_timer_stops_it() {
        // soft start: from a whisper to everything in 3 s, always upwards, together with a close call
        let now = Instant::now();
        let at = |s: f64| Some(Calm { start: now.checked_sub(Duration::from_secs_f64(0.3 + s)).unwrap(), hold: 0.3, ramp: 3.0 });
        let f = |s: f64| eased(&mut None, &mut at(s), 0.06);
        assert!(f(0.0) < 0.08 && f(1.0) < 0.3 && f(1.5) > f(1.0) && f(2.9) > 0.9, "{} {} {} {}", f(0.0), f(1.0), f(1.5), f(2.9));
        let mut over = at(3.1);
        assert_eq!(eased(&mut None, &mut over, 0.06), 1.0);
        assert!(over.is_none());
        assert!(eased(&mut at(1.0), &mut at(1.0), 0.0) < eased(&mut None, &mut at(1.0), 0.0));
        // the timer: only playing counts, a longer gap between two rounds counts as one second at most
        let mut t = PlayTimer::default();
        let s = |x: f64| now + Duration::from_secs_f64(x);
        assert_eq!(t.run(0, true, s(0.0)), None);
        let mut x = 0.0;
        let mut left = 0.0;
        while x <= 30.0 { left = t.run(1, true, s(x)).unwrap(); x += 0.5; }
        assert!((left - 30.0).abs() < 1.0, "{left}");
        t.run(1, false, s(31.0));
        assert!((t.run(1, true, s(300.0)).unwrap() - left).abs() < 0.01, "a pause doesn't count");
        assert!(t.run(2, true, s(300.5)).unwrap() > 119.0, "another time: from the start");
        t.run(2, true, s(310.0));
        t.run(2, false, s(310.5));
        assert_eq!(t.run(2, true, s(1000.0)).unwrap(), 120.0, "after ten quiet minutes: from the start");
    }

    #[test]
    fn a_silent_window_is_asked_and_then_everything_stops() {
        let s = Duration::from_secs_f64;
        // a message every second, also a late one: nothing happens
        assert_eq!(window_pulse(s(0.0), s(60.0)), Pulse::Fine);
        assert_eq!(window_pulse(s(1.9), s(60.0)), Pulse::Fine);
        // quiet: asked once a second, not in every round (100 a second)
        assert_eq!(window_pulse(s(2.0), s(60.0)), Pulse::Ask);
        assert_eq!(window_pulse(s(2.01), s(0.01)), Pulse::Fine);
        assert_eq!(window_pulse(s(3.1), s(1.0)), Pulse::Ask);
        // no answer: stop – also when it was asked a moment ago
        assert_eq!(window_pulse(s(5.0), s(0.1)), Pulse::Halt);
        assert_eq!(window_pulse(s(3600.0), s(3600.0)), Pulse::Halt);
        // it's asked at least twice before that
        let (mut asked_at, mut asks, mut t) = (-60.0f64, 0, 0.0f64);
        loop {
            match window_pulse(s(t), s(t - asked_at)) {
                Pulse::Ask => { asks += 1; asked_at = t; }
                Pulse::Halt => break,
                Pulse::Fine => {}
            }
            t += 0.01;
        }
        assert!(asks >= 2 && t <= 5.02, "{asks} times asked, stopped after {t} s");
    }

    #[test]
    fn easing_adds_soft_ends() {
        let pts = vec![(0.0, 0.0), (1200.0, 100.0)];
        assert_eq!(ease_points(&pts, 0.0), pts, "no smoothing: unchanged");
        let e = ease_points(&pts, 1.0);
        assert!(e.len() > 3 && e.first() == Some(&(0.0, 0.0)) && e.last() == Some(&(1200.0, 100.0)));
        // fully eased: slow at both ends – the first in-between point moved less than a straight line would
        let (t1, p1) = e[1];
        assert!(p1 < t1 / 1200.0 * 100.0, "slow start: {e:?}");
        let (tn, pn) = e[e.len() - 2];
        assert!(pn > tn / 1200.0 * 100.0, "slow end: {e:?}");
        assert!(e.windows(2).all(|w| w[1].0 > w[0].0 && w[1].1 >= w[0].1));
        // short moves stay untouched
        assert_eq!(ease_points(&[(0.0, 0.0), (150.0, 100.0)], 1.0).len(), 2);
    }

    #[test]
    fn builtin_stroke_patterns_are_valid() {
        for p in crate::store::builtin_patterns().iter().filter(|p| p.is_stroke() && p.name != "Random") {
            assert!(p.points.len() >= 3, "{}", p.name);
            assert_eq!(p.points[0][0], 0.0, "{} starts at 0 ms", p.name);
            assert!(p.points.windows(2).all(|w| w[1][0] > w[0][0]), "{}: times rise", p.name);
            assert!(p.points.iter().all(|q| (0.0..=100.0).contains(&q[1])), "{}: positions 0..100", p.name);
        }
    }

    #[test]
    fn pattern_keypoints_are_few_and_smooth() {
        // the built-in Wave: 16 bars → only a handful of points, peak and trough included
        let wave: Vec<u8> = (0..16).map(|i| (50.0 + 50.0 * ((i as f64) / 16.0 * std::f64::consts::TAU).sin()).round() as u8).collect();
        let k = pattern_keypoints(&wave, 125.0, true);
        assert!(k.len() <= 9, "wave → {} points: {k:?}", k.len());
        assert!(k.iter().any(|p| p.1 >= 99.0) && k.iter().any(|p| p.1 <= 1.0), "peak and trough kept: {k:?}");
        assert!(k.windows(2).all(|w| w[1].0 - w[0].0 >= 120.0 - 1e-9 || w[1].0 == 2000.0), "no tiny moves: {k:?}");
        assert_eq!(k.last().unwrap().0, 2000.0, "loop closes after 16 × 125 ms");
        // a jagged hand-drawn pattern: neighbouring bars closer than 120 ms merge, wiggles < 6 % vanish
        let jag = [50u8, 52, 49, 51, 90, 10, 88, 12, 50, 53];
        let j = pattern_keypoints(&jag, 50.0, true);
        assert!(j.windows(2).all(|w| w[1].0 - w[0].0 >= 120.0 - 1e-9 || w[1].0 == 500.0), "{j:?}");
        assert!(j.len() < jag.len(), "{j:?}");
        // a straight ramp keeps only its ends
        let ramp: Vec<u8> = (0..10).map(|i| i * 10).collect();
        assert_eq!(pattern_keypoints(&ramp, 100.0, false).len(), 2);
    }

    #[test]
    fn long_holds_are_found() {
        // up-down, then 100 % from 2 s to 62 s, then down
        let s = Funscript::from_actions(vec![(0.0, 0.0), (500.0, 100.0), (1000.0, 0.0), (2000.0, 100.0),
            (30000.0, 99.0), (62000.0, 100.0), (62500.0, 0.0)]);
        assert!(!s.in_hold(700.0, 3000.0));
        assert!(s.in_hold(10000.0, 3000.0));
        assert!(s.in_hold(61000.0, 3000.0));
        assert!(!s.in_hold(10000.0, 120_000.0)); // shorter than the threshold
        assert!(!s.in_hold(62200.0, 3000.0));
        // the 5 s pause at 0 in the basic script counts too
        assert!(script().in_hold(3000.0, 3000.0));
    }

    #[test]
    fn intensity_and_strip() {
        // 0→100→0 every 500 ms = 200 units/s; a 10 s pause in the middle doesn't count
        let mut a = vec![];
        for k in 0..20 { a.push((k as f64 * 500.0, if k % 2 == 0 { 0.0 } else { 100.0 })); }
        let last = a.last().unwrap().0;
        for k in 0..20 { a.push((last + 10_000.0 + k as f64 * 500.0, if k % 2 == 0 { 100.0 } else { 0.0 })); }
        let f = Funscript::from_actions(a);
        assert!((f.average_speed() - 200.0).abs() < 1.0, "{}", f.average_speed());
        let s = f.strip(12, f.duration_ms());
        assert_eq!(s.len(), 12);
        assert!(s.starts_with(|c: char| c != '0'));
        assert!(s.contains('0'), "the pause shows as still: {s}");
    }

    #[test]
    fn segments_and_positions() {
        let s = script();
        assert_eq!(s.segment(-1.0), None);
        assert_eq!(s.segment(0.0), Some(0));
        assert_eq!(s.segment(499.0), Some(0));
        assert_eq!(s.segment(500.0), Some(1));
        assert_eq!(s.segment(6000.0), None);
        assert!((s.pos_at(250.0) - 50.0).abs() < 1e-9);
        assert!((s.pos_at(750.0) - 50.0).abs() < 1e-9);
    }

    #[test]
    fn speed_and_pauses() {
        let s = script();
        assert!((s.speed_at(100.0) - 200.0).abs() < 1e-9); // 100 units in 500 ms
        assert_eq!(s.speed_at(2000.0), 0.0); // 5 s hold counts as a pause
        let h = s.heatmap(10, 6000.0);
        assert_eq!(h.len(), 10);
        assert!(h[0] > 0.0 && h[9] == 0.0);
    }
}


#[cfg(test)]
mod speed_fit_tests {
    #[test]
    fn the_fast_moves_of_a_script_are_full_strength() {
        // slow waves and a few fast hits: the fast hits set the scale, not the fixed 350 units/s
        let mut a = vec![];
        let mut t = 0.0;
        for i in 0..40 { a.push((t, if i % 2 == 0 { 0.0 } else { 60.0 })); t += if i < 30 { 600.0 } else { 300.0 }; }
        let s = super::Funscript::from_actions(a);
        let top = super::top_speed(&s);
        assert!((top - 200.0).abs() < 1.0, "top {top}");
        let calm = super::Funscript::from_actions(vec![(0.0, 0.0), (5000.0, 10.0), (9000.0, 0.0)]);
        assert_eq!(super::top_speed(&calm), 60.0);
    }
}

#[cfg(test)]
mod fill_tests {
    #[test]
    fn the_full_range_stretches_a_script_that_uses_only_part_of_it() {
        let s = super::Funscript::from_actions((0..40).map(|i| (i as f64 * 300.0, if i % 2 == 0 { 30.0 } else { 70.0 })).collect());
        let r = super::pos_range(&s);
        assert_eq!(r, (30.0, 70.0));
        assert_eq!(super::fill(30.0, r), 0.0);
        assert_eq!(super::fill(70.0, r), 100.0);
        assert_eq!(super::fill(50.0, r), 50.0);
        // a script using all of it stays as it is
        assert_eq!(super::fill(40.0, (0.0, 100.0)), 40.0);
        // bigger "small moves": a 10-unit wiggle is left out
        let w: Vec<(f64, f64)> = (0..20).map(|i| (i as f64 * 200.0, if i % 2 == 0 { 50.0 } else { 60.0 })).collect();
        assert!(super::stroker_points_with(&w, 12.0).len() < super::stroker_points_with(&w, 6.0).len());
    }
}

#[cfg(test)]
mod vibe_peak_tests {
    use super::*;
    /// A 60 ms hit right after a send: before, nothing went out (the rise waited, then the line was 0 again).
    #[test]
    fn a_short_hit_is_never_lost_and_stays_on() {
        let mut o = Out::default();
        let t0 = Instant::now();
        let ms = |x: u64| t0 + Duration::from_millis(x);
        let mut sent: Vec<(u64, f64)> = vec![];
        let mut step = |o: &mut Out, at: u64, q: f64| {
            let since = o.last_send.map(|t| ms(at).duration_since(t));
            let want = vibe_target(o, q, since, ms(at), &SendLimits::SAFE);
            if vibe_should_send(o.last_vibe, want, since, &SendLimits::SAFE) { if want > o.last_vibe { o.on_since = Some(ms(at)); } o.last_vibe = want; o.last_send = Some(ms(at)); sent.push((at, want)); }
        };
        step(&mut o, 0, 0.3);                       // something was just sent
        for at in (10..400).step_by(10) {            // a 60 ms hit at 20 … 80 ms, then nothing
            let q = if (20..80).contains(&at) { 0.9 } else { 0.0 };
            step(&mut o, at, q);
        }
        let hit = sent.iter().find(|x| x.1 >= 0.9).expect("the hit went out");
        let off = sent.iter().find(|x| x.0 > hit.0 && x.1 == 0.0).expect("and off again");
        assert!(off.0 - hit.0 >= 190, "it stayed on long enough: {sent:?}");
    }
}

/// Contrast (1.3.0): an S-curve around 40 % – below it lower, above it higher, the stronger the more (c 0 … 1). Each
/// level is changed on its own at its own moment, so nothing moves in time. 0 = as it is. (vibeLevels in scriptview.js too)
pub fn contrast(x: f64, c: f64) -> f64 {
    let c = c.clamp(0.0, 1.0);
    if c <= 0.0 { return x; }
    let (p, g) = (0.4, 1.0 + 3.0 * c);
    let x = x.clamp(0.0, 1.0);
    if x < p { p * (x / p).powf(g) } else { 1.0 - (1.0 - p) * ((1.0 - x) / (1.0 - p)).powf(g) }
}

#[cfg(test)]
mod contrast_tests {
    #[test]
    fn contrast_spreads_low_and_high() {
        assert_eq!(super::contrast(0.3, 0.0), 0.3);
        let (lo, hi) = (super::contrast(0.25, 1.0), super::contrast(0.6, 1.0));
        assert!(lo < 0.1 && hi > 0.8, "{lo} {hi}");
        assert!((super::contrast(0.4, 1.0) - 0.4).abs() < 1e-9 && super::contrast(1.0, 1.0) == 1.0 && super::contrast(0.0, 1.0) == 0.0);
    }
}

/// 1.3.2 – half time for a vibrator that can't show a quick rhythm (the speed test, user: "I think it's an issue with the
/// toy and not the script" – the Gush blurred a twerk's 4 hits a second into an even buzz). The hits (a rise of at least
/// 12 over the dips on both sides) closer than 0.85 / max_rate s after the last one kept are taken out – flat at the
/// lower dip – so the ones that stay come with real pauses. Every kept hit stays exactly where it was. (thinForRate in
/// scriptview.js draws the same.)
pub fn half_time(a: &[(f64, f64)], max_rate: f64) -> Vec<(f64, f64)> {
    if max_rate <= 0.0 || a.len() < 5 { return a.to_vec(); }
    let min_gap = 850.0 / max_rate;
    // the peaks, with the lowest point before (since the last peak) and after (until the next)
    let peaks: Vec<usize> = (1..a.len() - 1).filter(|&i| a[i].1 > a[i - 1].1 && a[i].1 >= a[i + 1].1 && a[i].1 >= 15.0).collect();
    if peaks.len() < 3 { return a.to_vec(); }
    let low = |from: usize, to: usize| -> usize { (from..=to).min_by(|&x, &y| a[x].1.total_cmp(&a[y].1)).unwrap_or(from) };
    let mut out = a.to_vec();
    let mut last_kept: Option<f64> = None;
    for (k, &pk) in peaks.iter().enumerate() {
        let before = low(if k == 0 { 0 } else { peaks[k - 1] }, pk);
        let after = low(pk, if k + 1 < peaks.len() { peaks[k + 1] } else { a.len() - 1 });
        let rise = a[pk].1 - a[before].1.max(a[after].1);
        if rise < 12.0 { continue; }   // a wobble, not a hit
        match last_kept {
            Some(t) if a[pk].0 - t < min_gap => {
                let floor = a[before].1.min(a[after].1);
                for x in out.iter_mut().take(after).skip(before + 1) { x.1 = floor; }
            }
            _ => last_kept = Some(a[pk].0),
        }
    }
    out
}

/// 1.3.12 – the sync test on a stroker: the part of the range one move of `dur_ms` may cover without going past the
/// speed limit (FULL_STROKE_SPEED · limit) – the whole range when it fits, else a shorter stroke around its middle
pub fn calib_span(lo: f64, hi: f64, speed_limit: f64, dur_ms: f64) -> (f64, f64) {
    let allowed = speed_limit.max(0.05) * FULL_STROKE_SPEED * dur_ms / 1000.0;
    if hi - lo <= allowed { return (lo, hi); }
    let mid = (lo + hi) / 2.0;
    (mid - allowed / 2.0, mid + allowed / 2.0)
}

/// 1.3.12 – half time for a stroker (user: "We can build the same test for the stroker"): where the strokes come
/// faster than the toy's top speed (`max_rate` full strokes a second, from the speed test), every second stroke goes –
/// the toy turns at every second turn of the script instead, at full length. Turning points t0 (one way), t1, t2, t3,
/// t4 that come too quickly become t0 → (t2's time, the deepest of t1 and t3) → t4: half the speed, the same depth,
/// every kept turn exactly where it was. Slow parts keep every point.
pub fn half_time_strokes(a: &[(f64, f64)], max_rate: f64) -> Vec<(f64, f64)> {
    if max_rate <= 0.0 || a.len() < 5 { return a.to_vec(); }
    let min_half = 0.85 * 500.0 / max_rate;   // ms one way (up or down) may take at the least
    // the turning points: the first, every change of direction (a flat part turns where it starts), the last
    let mut tp = vec![0usize];
    let mut dir = 0.0f64;
    for i in 1..a.len() {
        let d = (a[i].1 - a[i - 1].1).signum();
        if d == 0.0 { continue; }
        if dir != 0.0 && d != dir {
            // the turn: the point where the move stopped (the start of a flat part before it)
            let mut j = i - 1;
            while j > *tp.last().unwrap() && a[j - 1].1 == a[j].1 { j -= 1; }
            if j > *tp.last().unwrap() { tp.push(j); }
        }
        dir = d;
    }
    if *tp.last().unwrap() != a.len() - 1 { tp.push(a.len() - 1); }
    if tp.len() < 5 { return a.to_vec(); }
    let mut out = vec![a[0]];
    let mut k = 0usize;
    while k + 1 < tp.len() {
        let fast = a[tp[k + 1]].0 - a[tp[k]].0 < min_half;
        if fast && k + 4 < tp.len() {
            let deep_a = a[tp[k + 1]].1; let deep_b = a[tp[k + 3]].1;
            // t1 goes up or down from t0 – the deepest of t1 / t3 in that direction
            let deep = if deep_a > a[tp[k]].1 { deep_a.max(deep_b) } else { deep_a.min(deep_b) };
            out.push((a[tp[k + 2]].0, deep));
            out.push(a[tp[k + 4]]);
            k += 4;
        } else {
            out.extend_from_slice(&a[tp[k] + 1..=tp[k + 1]]);
            k += 1;
        }
    }
    out
}

#[cfg(test)]
mod half_time_strokes_tests {
    #[test]
    fn fast_strokes_play_every_second_one_at_full_length() {
        // 5 full strokes a second (a turn every 100 ms) for 2 s, 10 – 90
        let a: Vec<(f64, f64)> = (0..=20).map(|k| (k as f64 * 100.0, if k % 2 == 1 { 90.0 } else { 10.0 })).collect();
        let h = super::half_time_strokes(&a, 2.5);
        // turns every 200 ms now, still 10 – 90, every kept turn on one of the script's turns
        assert!(h.windows(2).all(|w| w[1].0 - w[0].0 >= 199.0), "{h:?}");
        assert!(h.iter().all(|x| x.1 == 10.0 || x.1 == 90.0));
        assert!(h.iter().all(|x| a.iter().any(|y| y.0 == x.0)));
        assert!(h.windows(2).all(|w| w[0].1 != w[1].1), "it still goes up and down: {h:?}");
        // a toy that keeps up: nothing changes
        assert_eq!(super::half_time_strokes(&a, 6.0), a);
    }
    #[test]
    fn slow_parts_keep_their_points() {
        // a slow stroke with points in between (a curve), then fast ones
        let mut a = vec![(0.0, 10.0), (200.0, 40.0), (400.0, 70.0), (600.0, 90.0), (800.0, 60.0), (1000.0, 10.0)];
        a.extend((1..=12).map(|k| (1000.0 + k as f64 * 100.0, if k % 2 == 1 { 90.0 } else { 10.0 })));
        let h = super::half_time_strokes(&a, 2.0);
        assert_eq!(&h[..6], &a[..6], "the slow part stays as it was");
        assert!(h.len() < a.len());
    }
    #[test]
    fn the_sync_test_stays_in_the_range_and_under_the_limit() {
        assert_eq!(super::calib_span(5.0, 95.0, 0.8, 500.0), (5.0, 95.0));   // 90 in 500 ms fits under 0.8
        let (lo, hi) = super::calib_span(5.0, 95.0, 0.2, 333.0);              // 120 bpm with a low limit: shorter
        assert!(hi - lo <= 0.2 * super::FULL_STROKE_SPEED * 0.333 + 1e-6 && lo >= 5.0 && hi <= 95.0 && ((lo + hi) / 2.0 - 50.0).abs() < 1e-9);
    }
}

#[cfg(test)]
mod half_time_tests {
    #[test]
    fn half_time_keeps_every_other_fast_hit() {
        // 4 hits a second for 3 s: 0 – 100 – 0 …
        let a: Vec<(f64, f64)> = (0..=24).map(|k| (k as f64 * 125.0, if k % 2 == 1 { 100.0 } else { 0.0 })).collect();
        let h = super::half_time(&a, 2.0);
        let hits = h.iter().filter(|x| x.1 >= 90.0).count();
        assert!((5..=7).contains(&hits), "about half of the 12 hits stay: {hits}");
        // the ones that stay are where they were
        assert!(h.iter().zip(&a).all(|(x, y)| x.0 == y.0 && (x.1 == y.1 || x.1 == 0.0)));
        // slow enough: nothing changes
        assert_eq!(super::half_time(&a, 5.0), a);
    }
}

#[cfg(test)]
mod funscript_format_tests {
    use super::*;
    /// 1.4.3 – every layout gives its stroke; chapters and bookmarks with "HH:MM:SS.mmm" or seconds
    #[test]
    fn every_funscript_layout_reads() {
        let one = serde_json::json!({"version": "1.0", "actions": [{"at": 0, "pos": 10}, {"at": 500, "pos": 90}]});
        assert_eq!(stroke_actions(&one).len(), 2);
        let two = serde_json::json!({"version": "2.0", "channels": {"roll": {"actions": [{"at": 0, "pos": 50}]}, "stroke": {"actions": [{"at": 0, "pos": 1}, {"at": 9, "pos": 2}, {"at": 20, "pos": 3}]}}});
        assert_eq!(stroke_actions(&two).len(), 3, "2.0 without top-level actions: channels.stroke");
        let axes = serde_json::json!({"version": "1.1", "axes": [{"id": "R0", "actions": [{"at": 0, "pos": 5}]}, {"id": "L0", "actions": [{"at": 0, "pos": 7}, {"at": 5, "pos": 8}]}]});
        assert_eq!(stroke_actions(&axes), vec![(0.0, 7.0), (5.0, 8.0)], "1.1: the L0 axis");
        assert!(stroke_actions(&serde_json::json!({"channels": {"roll": {"actions": [{"at": 0, "pos": 1}]}}})).is_empty(), "no stroke anywhere");
        assert_eq!(time_span("00:01:02.500"), Some(62.5));
        assert_eq!(time_span("90.25"), Some(90.25));
        assert_eq!(time_text(62.5), "00:01:02.500");
        let m = serde_json::json!({"metadata": {"chapters": [{"name": "Drop", "startTime": "00:00:30.000", "endTime": "00:00:45.5"}, {"name": "bad", "startTime": "x", "endTime": "1"}],
            "bookmarks": [{"name": "here", "time": "00:00:10.000"}]}});
        let (ch, bm) = chapters_of(&m);
        assert_eq!(ch, vec![("Drop".to_string(), 30.0, 45.5)]);
        assert_eq!(bm, vec![("here".to_string(), 10.0)]);
    }
}
