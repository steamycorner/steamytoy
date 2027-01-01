//! The output engine: turns steamyvibe patterns, triggers and funscripts into toy commands.
//! Runs one loop every 10 ms. Every output passes the safety caps of the active toy.

use crate::softpause::{Ramp, Settle, RAMP_S, WAIT};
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
/// 1.98.0: a vibrator's command no longer waits 75 ms inside Buttplug, only 15 (vendor/buttplug_server, `collect_time`), so it
/// arrives this much sooner (measured: 124 → 68 ms after it was asked). The toy timing people found in the sync test was found
/// with the wait, so a script and the sync test send this much later: every hit is felt at the same moment as before.
/// 1.100.2: 78, was 55: the clock below wakes on time now, measured with the sync test's pulses (start after the beat 117 ms before
/// 1.98.0, 64 since, 39 with the fine clock).
const SOONER_MS: f64 = 78.0;
/// 1.100.2 (the user: "Some vibrations are shorter or longer than others"): the round below should come every 10 ms, but Windows wakes a
/// program only every 15.6 ms unless it asks for more. So a vibration of 130 ms was 110 to 159 ms long. Asked for once, for as long as
/// steamytoy runs, also while its window is hidden (Windows 11 ignores the wish then, unless it's told not to).
pub(crate) fn fine_clock() {
    #[cfg(windows)]
    {
        static ONCE: std::sync::Once = std::sync::Once::new();
        ONCE.call_once(|| unsafe {
            use windows_sys::Win32::System::Threading::{GetCurrentProcess, SetProcessInformation, ProcessPowerThrottling, PROCESS_POWER_THROTTLING_STATE};
            let s = PROCESS_POWER_THROTTLING_STATE { Version: 1, ControlMask: 4, StateMask: 0 };   // 4 = ignore timer resolution: off
            SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &s as *const _ as *const _, std::mem::size_of_val(&s) as u32);
            windows_sys::Win32::Media::timeBeginPeriod(1);
        });
    }
}
/// A rise that ends this soon is a hit: it's sent at its full height (`Funscript::hit_at`)
const RISE_MS: f64 = 25.0;
/// 1.191.0 `Funscript::first_full`: starts this much earlier · stays this long after its top · a rise longer than this is no hit · silent this long before · that's silent
const FIRST_LEAD: f64 = 100.0; const FIRST_STAY: f64 = 60.0; const FIRST_RISE: f64 = 250.0; const FIRST_REST: f64 = 1500.0; const FIRST_OFF: f64 = 5.0;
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
    /// (1.151.2, the user: "Play every dot") Hero on a quick link: 8 dots a second are 16 commands, `DOTS_GAP_MS` apart
    pub const DOTS: SendLimits = SendLimits { gap: Duration::from_millis(DOTS_GAP_MS), min_on: Duration::from_millis(DOTS_GAP_MS), peak_keep: Duration::from_millis(90), lookahead_ms: 30.0 };
}
pub const DOTS_GAP_MS: u64 = 50;
/// Dots nearer than this get a hard edge: on for half the way to the next one, then off. A soft shape's steps on the way down each cost a
/// command, and the next dot's hit waited behind them (122 ms apart: 17 of 32 arrived)
const DOTS_NEAR_MS: f64 = 170.0;
/// what a vibrator can be told at all: nearer than two commands, every second dot goes
pub const DOTS_MOST: f64 = 850.0 / 98.0;
/// is the line in the middle of dots that near right now? Only there the quicker sending: on a soft shape with room it made extra small bumps
pub fn near_dots(a: &[(f64, f64)], t: f64) -> bool {
    let from = a.partition_point(|x| x.0 < t - DOTS_NEAR_MS).max(1);
    let mut last = f64::NEG_INFINITY;
    for i in from..a.len() {
        if a[i].0 > t + DOTS_NEAR_MS { break; }
        if a[i].1 >= 15.0 && a[i].1 > a[i - 1].1 && a.get(i + 1).is_none_or(|n| n.1 <= a[i].1) {
            if a[i].0 - last < DOTS_NEAR_MS && last <= t + 60.0 && a[i].0 >= t - 60.0 { return true; }
            last = a[i].0;
        }
    }
    false
}
/// Hero's line as the toy gets it (scriptview.js `heroDots` draws the same)
pub fn hero_dots(a: &[(f64, f64)]) -> Vec<(f64, f64)> {
    let a = half_time(a, DOTS_MOST);
    // a hit = its top, from where the line first gets there
    let tops: Vec<(f64, f64)> = (1..a.len()).filter(|&i| a[i].1 > a[i - 1].1 && a[i].1 >= 15.0 && a.get(i + 1).is_none_or(|n| n.1 <= a[i].1)).map(|i| a[i]).collect();
    let near: Vec<(f64, f64, f64)> = tops.windows(2).filter(|w| w[1].0 - w[0].0 < DOTS_NEAR_MS).map(|w| (w[0].0, w[1].0, w[0].1)).collect();
    if near.is_empty() { return a; }
    let mut out = Vec::with_capacity(a.len()); let mut k = 0;
    for &(t, p) in &a {
        while k < near.len() && near[k].1 <= t { k += 1; }
        match near.get(k) {
            Some(&(from, to, top)) if t == from => { let off = from + (to - from) / 2.0; out.extend([(t, p), (off, top), (off + 1.0, 0.0), (to - 1.0, 0.0)]); }
            Some(&(from, _, _)) if t > from => {}
            _ => out.push((t, p)),
        }
    }
    out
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
/// the next level for the toy, if one goes out now (`v` 0 … 1)
pub(crate) fn next_vibe(o: &mut Out, v: f64, now: Instant, lim: &SendLimits) -> Option<f64> {
    let q = (v.clamp(0.0, 1.0) * VIBE_STEPS).round() / VIBE_STEPS;
    let since = o.last_send.map(|t| now.duration_since(t));
    let want = vibe_target(o, q, since, now, lim);
    if !vibe_should_send(o.last_vibe, want, since, lim) { return None; }
    if want > o.last_vibe { o.on_since = Some(now); }
    o.last_vibe = want;
    o.last_send = Some(now);
    Some(want)
}

impl Out {
    /// Stopped: the next tick sends 0 again (even if a tick running right now overwrote it), and a peak that still waits is
    /// gone (1.19.0 – it went out up to 0.2 s after a Stop)
    fn quiet(&mut self) { self.script_end = None; self.last_vibe = -1.0; self.peak = 0.0; self.peak_at = None; self.on_since = None; }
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
    o.move_end = o.stroke_end;
    o.script_end = None;
    o.stroke_busy_until = Some(stroke_handover(now, dur));
}

/// A move that turns back (or holds) must wait until the current one has really arrived –
/// sending it early made the toy turn before the top / bottom (strokes stopped at half height).
fn must_wait(o: &Out, now: Instant, target: f64) -> bool {
    let dir = (target - o.stroke_pos).signum();
    let turning = dir == 0.0 || dir != o.stroke_dir;
    turning && o.stroke_end.map(|e| e > now).unwrap_or(false)
}

/// 1.75.0 – a script's next move on a stroker: now, in a moment, or not at all
#[derive(PartialEq, Debug)]
pub(crate) enum ScriptMove { Go, Wait, Stay }
/// Remember a script's move that's being sent → how long it takes inside the guard (ms)
pub(crate) fn note_script_move(o: &mut Out, now: Instant, target: f64, dur: f64, limit: f64) -> f64 {
    let d = target - o.stroke_pos;
    let dur = dur.max(d.abs() / crate::strokes::guard_speed(limit) * 1000.0);
    o.stroke_dir = d.signum();
    o.stroke_pos = target;
    o.move_end = Some(now + Duration::from_secs_f64(dur / 1000.0));
    o.script_end = o.move_end;
    dur
}
/// A move that's nearly done is let finish before one that turns back (cut off at the last moment it counts as a sudden turn, and
/// the guard makes the next one slower). A hold where the toy is going already needs no command: a new one, as long as the hold,
/// made the toy creep the rest of the way.
pub(crate) fn script_move(o: &Out, now: Instant, target: f64) -> ScriptMove {
    let left = o.script_end.map_or(Duration::ZERO, |e| e.saturating_duration_since(now));
    if left.is_zero() { return ScriptMove::Go; }
    let d = target - o.stroke_pos;
    if d.abs() < 0.5 { return ScriptMove::Stay; }
    if d.signum() != o.stroke_dir && left <= Duration::from_millis(40) { ScriptMove::Wait } else { ScriptMove::Go }
}

// ---------------------------------------------------------------- funscript


#[derive(Clone, Debug)]
pub struct Funscript {
    /// (time ms, position 0..100), sorted
    pub actions: Vec<(f64, f64)>,
    /// Stretches where the line stays (almost) level, as (start ms, end ms). Used to keep a
    /// vibrator quiet during long holds (e.g. a minute at 100 %).
    pub holds: Vec<(f64, f64)>,
    /// 1.63.1 – the real bumps for Bump width (start, top, end, the next dip's height), found once when first asked
    pub bumps: std::sync::OnceLock<Vec<(f64, f64, f64, f64)>>,
}

/// 1.63.1 – the real bumps of a line (the user, 1.63.0: "It creates a ton of smaller ones" – Pro's bumps have small dents on the way
/// up and on top, and each dent was taken for a new bump). A dip counts only if the line comes back up at least 15 from it, a top
/// only if it falls 15 from it. A bump: from the last point of its dip (where the rise starts) to the first point of the next dip;
/// its top = the first point within 5 of its highest
fn find_bumps(a: &[(f64, f64)]) -> Vec<(f64, f64, f64, f64)> {
    const D: f64 = 15.0;
    if a.len() < 3 { return vec![]; }
    let mut piv: Vec<usize> = vec![];   // dip, top, dip, top …
    let (mut rising, mut lo, mut hi) = (false, 0usize, 0usize);
    for k in 1..a.len() {
        if !rising {
            if a[k].1 <= a[lo].1 { lo = k; }
            else if a[k].1 >= a[lo].1 + D { piv.push(lo); rising = true; hi = k; }
        } else if a[k].1 > a[hi].1 { hi = k; }
        else if a[k].1 <= a[hi].1 - D { piv.push(hi); rising = false; lo = k; }
    }
    if rising { piv.push(hi); }
    let mut out = vec![];
    let mut j = 0;
    while j + 1 < piv.len() {
        let (s, h) = (piv[j], piv[j + 1]);
        let next = piv.get(j + 2).copied();
        let top = a[h].1;
        let top_k = (s..=h).find(|&k| a[k].1 >= top - 5.0).unwrap_or(h);
        let (end, low) = match next {
            Some(n) => { let mut e = n; while e > h + 1 && a[e - 1].1 <= a[n].1 + 2.0 { e -= 1; } (a[e].0, a[n].1) }
            None => { let mut e = a.len() - 1; let low = a[e].1; while e > h + 1 && a[e - 1].1 <= low + 2.0 { e -= 1; } (a[e].0, low) }   // (1.211.0: the last hit ends where it is down, not where the script ends)
        };
        out.push((a[s].0, a[top_k].0, end, low));
        j += 2;
    }
    out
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
        if let Some(s) = crate::versions::of_meta(m) { out.insert("sv".into(), s.into()); }   // (1.24.0) the script's own version
        return serde_json::Value::Object(out);
    }
    for k in ["title", "creator", "description", "license", "script_url"] {
        if let Some(s) = m[k].as_str().map(str::trim).filter(|s| !s.is_empty()) { out.insert(k.into(), s.chars().take(400).collect::<String>().into()); }
    }
    if m["steamyfix"].is_object() { if let Some(s) = crate::versions::of_file(v) { out.insert("sv".into(), s.into()); } }   // (1.178.0) Fix's own version
    if m["steamyfix"]["feel"]["shape"].as_str().is_some_and(|s| s != "stroke") { out.insert("shaped".into(), true.into()); }   // (1.203.0) with one of Beat's hit shapes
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
        // (bug hunt B21) some Windows tools put a hidden mark before the text: every other reader took it off, only the one that plays didn't
        let v: serde_json::Value = serde_json::from_str(std::fs::read_to_string(path)?.trim_start_matches('\u{feff}'))?;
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
        Self { actions, holds, bumps: Default::default() }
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

    /// 1.121.0 Bump width, the other way round (feedback 005 point 19, the user: "increasing the bump width does not work. It either breaks
    /// the wave or makes the spikes shorter. This should function like this: you can increase the width and if they touch then they merge").
    /// (1.63.0 to 1.120.x it cut a bump's tail shorter.) Now with `w` (0..1) each bump keeps its top up to BUMP_HOLD ms longer, from where
    /// its line starts to fall; a bump that reaches the next one (closer than BUMP_TOUCH) stays up until the next one's top: one long hit.
    /// Some(the top's height) where the line is held up, None elsewhere. The start of every bump stays on its beat.
    /// 1.149.1 (the user: "Bump width just adds a big straight block, it doesnt respect the actual line shape"): no flat hold any
    /// more – everything from the top to where the line is down again is stretched in time, up to BUMP_HOLD ms longer, so a hit
    /// that fades still fades, only slower. The caller takes the higher of this and the line, so a stretched fall that reaches
    /// the next bump's rise melts into it. Some(the stretched line's height) while a bump is stretched, None elsewhere.
    pub fn bump_high(&self, t: f64, w: f64) -> Option<f64> {
        const BUMP_HOLD: f64 = 500.0;
        if w <= 0.0 { return None; }
        let bumps = self.bumps.get_or_init(|| find_bumps(&self.actions));
        let hold = BUMP_HOLD * w.clamp(0.0, 1.0);
        let k = bumps.partition_point(|b| b.0 <= t);
        let mut best: Option<f64> = None;
        for j in [k.checked_sub(1), k.checked_sub(2)].into_iter().flatten() {
            let (_, top_t, end, _) = bumps[j];
            let len = (end - top_t).max(0.0);
            let long = len + hold;
            if t < top_t || t >= top_t + long { continue; }
            let v = self.pos_at(top_t + (t - top_t) * if long > 0.0 { len / long } else { 0.0 });
            best = Some(best.map_or(v, |b: f64| b.max(v)));
        }
        best
    }

    /// 1.211.0 (TODO 334) Bump width below the middle: a hit is over sooner. Everything from its top to where it's down again is squeezed, down to
    /// a quarter, but never under 60 ms, or a motor wouldn't feel it. The most the line may be here, None on the way up (the top stays on its beat).
    pub fn bump_low(&self, t: f64, w: f64) -> Option<f64> {
        if w >= 0.0 { return None; }
        let bumps = self.bumps.get_or_init(|| find_bumps(&self.actions));
        let (_, top_t, end, low) = bumps[bumps.partition_point(|b| b.0 <= t).checked_sub(1)?];
        if t < top_t { return None; }
        let len = (end - top_t).max(0.0);
        let short = (len * (1.0 - 0.75 * (-w).min(1.0))).max(60.0).min(len);
        Some(if t >= top_t + short { low } else { self.pos_at(top_t + (t - top_t) * len / short) })
    }

    /// 1.191.0 (the user: "the first hit is always too weak after a break") – how high the first hit after a silence is, from `FIRST_LEAD`
    /// before its top until `FIRST_STAY` after it. A motor that stood still needs about a tenth of a second, a Hero hit is 40 ms: it was
    /// over before the motor was there. A slow swell is no hit, and a line that never goes down to nothing has no first one.
    pub fn first_full(&self, t: f64) -> Option<f64> {
        let a = &self.actions;
        for i in a.partition_point(|x| x.0 < t - 400.0).max(1)..a.len() {
            let start = a[i - 1].0; if start > t + FIRST_LEAD { break; }
            if a[i - 1].1 > FIRST_OFF || a[i].1 <= FIRST_OFF { continue; }
            let mut top = (0.0, 0.0); for p in a[i..].iter().take_while(|p| p.0 <= start + FIRST_RISE) { if p.1 > top.1 { top = *p; } }
            if top.1 < 15.0 || t < top.0 - FIRST_LEAD || t > top.0 + FIRST_STAY { continue; }
            // silent for long enough before it?
            let mut k = i - 1; while k > 0 && a[k].1 <= FIRST_OFF && a[k].0 > start - FIRST_REST { k -= 1; }
            if a[k].1 <= FIRST_OFF { return Some(top.1); }
        }
        None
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

    /// 1.100.1 (the user: "im pretty sure the hits are delayed") – the line's height, but a hit that is on its way up in a moment counts as
    /// there. Otherwise the first command of every hit was half of it, caught in the middle of the rise, and the full strength had to wait
    /// for the next command: 75 ms later. Since 1.98.0 nothing held the half one back any more, so every hit came 73 ms later than before.
    pub fn hit_at(&self, t: f64) -> f64 {
        match self.segment(t) {
            Some(i) if self.actions[i + 1].1 > self.actions[i].1 && self.actions[i + 1].0 - t <= RISE_MS => self.actions[i + 1].1,
            _ => self.pos_at(t),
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

    /// The tile strip: `pieces` hex digits (0 = a break, 1 to 6 = how high the hill is, c to f = a crazy part, f the hardest), then ":" and
    /// where the craziest part starts, in ms. 1.215.0 (TODO 351). The same sums as `heatMap` in lib-list.js: change both, and
    /// `user_version` in store.rs, or the library keeps the old ones
    /// `hero` (1.215.1): 1 to f = how close the dots are (`dot_map`), and ":d" at the end
    pub fn strip(&self, pieces: usize, total_ms: f64, vibe: bool, hero: bool) -> String {
        let total = total_ms.max(self.duration_ms()).max(1.0);
        let (h, breaks, parts) = if hero { self.dot_map(total, vibe) } else { self.heat_map(total, vibe) };
        let w = total / pieces as f64;
        let mut s: String = (0..pieces).map(|i| {
            let (a, b) = (i as f64 * w, (i + 1) as f64 * w);
            if breaks.iter().map(|x| (x.1.min(b) - x.0.max(a)).max(0.0)).sum::<f64>() >= w * 0.5 { return '0'; }
            let mid = (a + b) / 2.0;
            if let Some(k) = parts.iter().position(|p| !hero && mid >= p.0 && mid < p.1) { return char::from_digit(12 + (parts[k].2 * 3.0).round() as u32, 16).unwrap_or('f'); }
            let (from, to) = (((a / 1000.0) as usize).min(h.len() - 1), ((b / 1000.0) as usize).min(h.len() - 1));
            let v = h[from..=to].iter().copied().fold(0.0, f64::max);
            let most = if hero { 15.0 } else { 6.0 };
            char::from_digit((v * most).round().clamp(1.0, most) as u32, 16).unwrap_or('1')
        }).collect();
        if let Some(p) = parts.first() { s += &format!(":{}", p.0.round() as i64); } else if hero { s.push(':'); }
        if hero { s += ":d"; }
        s
    }

    /// Hero's heat (1.215.1, the user: "The closer the dots are hitting together, the more heat there is"): the same as `dotMap` in lib-list.js
    #[allow(clippy::type_complexity)]
    fn dot_map(&self, total: f64, vibe: bool) -> (Vec<f64>, Vec<(f64, f64)>, Vec<(f64, f64, f64)>) {
        let n = (total / 1000.0).ceil().max(1.0) as usize;
        let hits = self.heat_hits();
        let (mut dots, mut ms) = (vec![0.0f64; n], vec![0.0f64; n]);
        for w in hits.windows(2) {
            let (a, b) = (w[0].0, w[1].0); let gap = b - a;
            if gap <= 0.0 || gap > 2000.0 { continue; }
            let mut k = (a / 1000.0).max(0.0) as usize;
            while k < n && (k as f64) * 1000.0 < b { let s = k as f64 * 1000.0; let o = b.min(s + 1000.0) - a.max(s); ms[k] += o; dots[k] += o * 1000.0 / gap; k += 1; }
        }
        let v: Vec<f64> = (0..n).map(|k| { let r = k.saturating_sub(1)..(k + 2).min(n); let (s, w) = (dots[r.clone()].iter().sum::<f64>(), ms[r].iter().sum::<f64>()); if w > 50.0 { s / w } else { 0.0 } }).collect();
        let mut on: Vec<f64> = v.iter().copied().filter(|x| *x > 0.0).collect(); on.sort_by(f64::total_cmp);
        let top = if on.is_empty() { 0.0 } else { on[((on.len() - 1) as f64 * 0.97).round() as usize] }.max(2.0);
        let h: Vec<f64> = v.iter().map(|x| (if *x > 0.0 { *x } else { 0.5 } / top).min(1.0)).collect();
        // the closest dots: at least 3 s of them, the longest stretch first; none when nearly all of it is like that
        let (mut parts, mut from): (Vec<(f64, f64, f64)>, Option<usize>) = (vec![], None);
        for k in 0..=n {
            if k < n && h[k] >= 0.9 { from.get_or_insert(k); } else if let Some(f) = from.take() { if k - f >= 3 { parts.push((f as f64 * 1000.0, (k as f64 * 1000.0).min(total), 1.0)); } }
        }
        if parts.iter().map(|p| p.1 - p.0).sum::<f64>() > total * 0.6 { parts.clear(); }
        parts.sort_by(|x, y| (y.1 - y.0).total_cmp(&(x.1 - x.0)).then(x.0.total_cmp(&y.0)));
        (h, self.breaks(total, vibe), parts)
    }

    /// (how high each second is, 0 to 1; the breaks; the crazy parts with how hard they are, 0 to 1, the craziest first), times in ms
    #[allow(clippy::type_complexity)]
    fn heat_map(&self, total: f64, vibe: bool) -> (Vec<f64>, Vec<(f64, f64)>, Vec<(f64, f64, f64)>) {
        let n = (total / 1000.0).ceil().max(1.0) as usize;
        let hits = self.heat_hits();
        let (load, st) = self.heat_load(n, vibe, &hits);
        let breaks = self.breaks(total, vibe);
        let mut sum = vec![0.0f64]; for v in &load { sum.push(sum[sum.len() - 1] + v); }
        let av = |a: i64, b: i64| { let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(n)); if b > a { (sum[b] - sum[a]) / (b - a) as f64 } else { 0.0 } };
        let at = |mut v: Vec<f64>, q: f64| { v.sort_by(f64::total_cmp); if v.is_empty() { 0.0 } else { v[((v.len() - 1) as f64 * q).round() as usize] } };
        let top = at((0..n as i64).map(|k| av(k - 3, k + 4)).collect(), 0.97).max(0.35);
        let mid = at(load.iter().copied().filter(|v| *v > 0.05).collect(), 0.5);
        // beside a break the hill keeps its height: only the time that isn't a break counts
        let mut on = vec![1.0f64; n];
        for (a, b) in breaks.iter().map(|x| (x.0 / 1000.0, x.1 / 1000.0)) {
            for (k, o) in on.iter_mut().enumerate().skip((a - 1.5).floor().max(0.0) as usize) {
                if k as f64 >= b + 0.5 { break; }
                *o -= (b.min(k as f64 + 1.5) - a.max(k as f64 - 0.5)).max(0.0) / 2.0;
            }
        }
        let near: Vec<f64> = (0..n).map(|k| if on[k] <= 0.05 { 0.0 } else { (load[k] / on[k]).min(load[k.saturating_sub(2)..(k + 3).min(n)].iter().copied().fold(0.0, f64::max)) }).collect();
        let h = (0..n).map(|k| {
            let (mut s, mut w) = (0.0, 0.0);
            for i in k.saturating_sub(1)..=(k + 1).min(n - 1) { if on[i] > 0.05 { s += near[i] * on[i]; w += on[i]; } }
            if w > 0.05 { (s / w / top).min(1.0) } else { 0.0 }
        }).collect();
        // where the next seconds are hard and much harder than the 8 s before; the later, the more it counts
        let (run, apart) = ((n as f64 * 0.05).round().clamp(6.0, 20.0) as i64, 12);
        let n = n as i64;
        let mut score: Vec<(f64, i64)> = (0..(n - 6).max(0)).map(|k| {
            let to = av(k, k + run); let be = if k < 4 { to } else { av(k - 8, k) };
            ((to + 0.8 * (to - be).clamp(0.0, 1.0)) * (0.85 + 0.15 * ((k + run) as f64 / n as f64).min(1.0)), k)
        }).collect();
        score.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let mut found: Vec<(i64, i64, f64, f64, f64)> = vec![];   // (second, its last one, from, to, how hard)
        for (_, k0) in score {
            if found.iter().any(|o| (o.0 - k0).abs() < apart || (k0 >= o.0 && k0 < o.1)) { continue; }
            let (mut k, mut best) = (k0, -9.0);
            for i in (k0 - 4).max(0)..=(n - 3).min(k0 + 4) { let d = av(i, i + 3) - if i > 0 { av(i - 3, i) } else { av(0, 3) }; if d > best + 1e-9 { best = d; k = i; } }
            if k0 < 4 { k = 0; }
            if found.iter().any(|o| ((o.0 - k).abs() as f64) < apart as f64 / 2.0 || (k >= o.0 && k < o.1)) { continue; }   // (moved into one that's there)
            let to = av(k, k + run); let be = (k >= 3).then(|| av(k - 8, k));
            // (not much harder than before)
            if to <= 0.05 || !(be.is_some_and(|b| to / b.max(0.02) >= 1.35) || to >= mid * 1.3) { continue; }
            let mut end = k + 4; while end < n && av(end, end + 4) > to * 0.75 { end += 1; }
            // it starts on its first real hit, not on a full second
            let l = &st[k as usize..(k + run).min(n) as usize]; let s = l.iter().sum::<f64>() / l.len().max(1) as f64;
            let hit = be.and_then(|_| hits.iter().find(|x| x.0 >= (k as f64 - 0.6) * 1000.0 && x.0 <= (k as f64 + 5.0) * 1000.0 && (if vibe { x.2 } else { x.2 - x.1 }) / 100.0 >= s * 0.6));
            found.push((k, end, hit.map_or(k as f64 * 1000.0, |x| x.0), (end as f64 * 1000.0).min(total), to));
        }
        let hardest = found.iter().map(|o| o.4).fold(0.0, f64::max);
        let mut parts: Vec<(f64, f64, f64)> = found.iter().map(|o| (o.2, o.3, ((o.4 / hardest - 0.75) / 0.25).clamp(0.0, 1.0))).collect();
        parts.sort_by(|a, b| b.2.total_cmp(&a.2));
        for i in 0..parts.len() { for j in 0..parts.len() { if parts[j].0 > parts[i].0 { parts[i].1 = parts[i].1.min(parts[j].0); } } }
        (h, breaks, parts)
    }

    /// A break: the toy does nothing for more than 2 s (a vibrator is off, a stroker stands still), in ms
    fn breaks(&self, total: f64, vibe: bool) -> Vec<(f64, f64)> {
        let a = &self.actions;
        let Some(last) = a.last() else { return vec![(0.0, total)] };
        let (mut out, mut from) = (vec![], Some(0.0));
        let mut end = |from: &mut Option<f64>, b: f64| if let Some(f) = from.take() { if b - f > 2000.0 { out.push((f, b)); } };
        if vibe && a[0].1 > 2.0 { end(&mut from, a[0].0); }
        for w in a.windows(2) {
            let (far, dt) = ((w[1].1 - w[0].1).abs(), w[1].0 - w[0].0);
            if if vibe { w[0].1 <= 2.0 && w[1].1 <= 2.0 } else { far <= 1.0 || (dt > 2000.0 && far / dt * 1000.0 < 4.0) } { from.get_or_insert(w[0].0); } else { end(&mut from, w[0].0); }
        }
        from.get_or_insert(last.0); end(&mut from, total);
        out
    }

    /// The hits: (when it starts to rest again, from, to). A stroker's: every way up
    fn heat_hits(&self) -> Vec<(f64, f64, f64)> {
        let a = &self.actions;
        let (mut hits, mut i) = (vec![], 0);
        while i + 1 < a.len() {
            if a[i + 1].1 <= a[i].1 { i += 1; continue; }
            let (from, mut up) = (a[i].1, i + 1);
            while i + 1 < a.len() && a[i + 1].1 >= a[i].1 { i += 1; if a[i].1 > a[up].1 + 0.5 { up = i; } }
            if a[up].1 - from >= 10.0 { hits.push((a[up].0, from, a[up].1)); }
        }
        hits
    }

    /// How hard each second is (over 2 s), and how strong its hits are
    fn heat_load(&self, n: usize, vibe: bool, hits: &[(f64, f64, f64)]) -> (Vec<f64>, Vec<f64>) {
        let a = &self.actions;
        // up to each point: how far it has moved, or how long and strong it was on
        let mut sum = vec![0.0f64; a.len()];
        for i in 1..a.len() {
            let (dt, p, q) = ((a[i].0 - a[i - 1].0).max(0.0), a[i - 1].1 / 100.0, a[i].1 / 100.0);
            sum[i] = sum[i - 1] + if vibe { dt * (p * p + p * q + q * q) / 3.0 } else if dt > 0.0 && dt <= 4000.0 { (q - p).abs() * 100.0 } else { 0.0 };
        }
        let till = |t: f64| -> f64 {
            let i = a.partition_point(|x| x.0 <= t);
            if i == 0 { return 0.0; }
            if i >= a.len() { return sum[a.len() - 1]; }
            let d = a[i].0 - a[i - 1].0;
            sum[i - 1] + if d > 0.0 { (sum[i] - sum[i - 1]) * (t - a[i - 1].0) / d } else { 0.0 }
        };
        (0..n).map(|k| {
            let (from, to) = (((k as f64 - 0.5) * 1000.0).max(0.0), (k as f64 + 1.5).min(n as f64) * 1000.0);
            let (w, h) = (to - from, &hits[hits.partition_point(|x| x.0 < from)..hits.partition_point(|x| x.0 < to)]);
            let (on, c) = ((till(to) - till(from)) / w, h.len() as f64);
            let r = c / w * 1000.0;
            let mean = |f: &dyn Fn(&(f64, f64, f64)) -> f64| if h.is_empty() { 0.0 } else { h.iter().map(f).sum::<f64>() / c };
            let st = mean(&|x| if vibe { x.2 } else { x.2 - x.1 } / 100.0);
            if vibe {
                let f = ((mean(&|x| ((2.0 * x.2 - x.1) / 200.0).powi(2)) * 2.0 * r / (r + 2.0) + 1.5 * on) / 1.3).min(2.0);
                (0.5 * f + 0.5 * st * st * (r / 4.0).min(1.8), st)
            } else { (((on * 1000.0 / 460.0).min(2.0) * r.min(6.0) / 2.5).sqrt(), st) }
        }).unzip()
    }
}

/// 1.179.0 (TODO 232) – how much is going on in a script, second by second, 0..1, for the motor that thrusts. It follows the parts,
/// not the beats: a mean over a few seconds, measured by the script's own busiest parts, and calm parts are nothing. A
/// script made for a vibrator goes by its height, every other one by how fast it moves
fn drive_of(s: &Funscript, by_height: bool) -> Vec<f64> {
    let Some(end) = s.actions.last().map(|a| a.0).filter(|e| e.is_finite() && *e > 0.0) else { return vec![] };
    let n = ((end / 1000.0).ceil() as usize + 1).min(6 * 3600);
    let mut v = vec![0.0f64; n];
    for w in s.actions.windows(2) {
        let ((t0, p0), (t1, p1)) = (w[0], w[1]);
        let dt = t1 - t0;
        if dt <= 0.0 { continue; }
        let per = if by_height { (p0 + p1) / 200.0 } else { (p1 - p0).abs() / dt * 1000.0 };
        let mut k = (t0 / 1000.0).floor().max(0.0) as usize;
        while k < n && (k as f64) * 1000.0 < t1 {
            v[k] += per * (t1.min((k + 1) as f64 * 1000.0) - t0.max(k as f64 * 1000.0)).max(0.0) / 1000.0;
            k += 1;
        }
    }
    let soft: Vec<f64> = (0..n).map(|i| { let (a, b) = (i.saturating_sub(3), (i + 4).min(n)); v[a..b].iter().sum::<f64>() / (b - a) as f64 }).collect();
    let mut busy: Vec<f64> = soft.iter().copied().filter(|x| *x > 0.0).collect();
    if busy.is_empty() { return vec![0.0; n]; }
    busy.sort_by(f64::total_cmp);
    let most = busy[(busy.len() - 1) * 95 / 100];
    // (a script that hardly does anything anywhere isn't blown up to full)
    let of = most.max(if by_height { 0.15 } else { 100.0 });
    soft.iter().map(|x| { let y = (x / of).min(1.0); if y < 0.05 { 0.0 } else { y } }).collect()
}
/// 1.183.0 (TODO 239, a tester: "one full thrust per peak. thatd be awesome") – how many peaks a second the script has around each second.
/// A peak = it goes up and down again by 15 or more; a plateau is one. 0 = fewer than two peaks around there
fn peaks_of(s: &Funscript) -> Vec<f64> {
    let Some(end) = s.actions.last().map(|a| a.0).filter(|e| e.is_finite() && *e > 0.0) else { return vec![] };
    let (mut at, mut lo, mut hi, mut up) = (vec![], f64::MAX, (0.0, f64::MIN), true);
    for &(t, p) in &s.actions {
        if up { if p > hi.1 { hi = (t, p); } if lo == f64::MAX { lo = p; } lo = lo.min(p); if hi.1 - p >= 15.0 { if hi.1 - lo >= 15.0 { at.push(hi.0); } up = false; lo = p; } }
        else { lo = lo.min(p); if p - lo >= 15.0 { up = true; hi = (t, p); } }
    }
    let n = ((end / 1000.0).ceil() as usize + 1).min(6 * 3600); let (mut a, mut b) = (0, 0);
    (0..n).map(|k| {
        let (from, to) = (k as f64 * 1000.0 - 1500.0, k as f64 * 1000.0 + 2500.0);   // (a little ahead: the motor needs a moment to follow)
        while a < at.len() && at[a] < from { a += 1; }
        while b < at.len() && at[b] <= to { b += 1; }
        if b >= a + 2 && at[b - 1] > at[a] { (b - a - 1) as f64 / (at[b - 1] - at[a]) * 1000.0 } else { 0.0 }
    }).collect()
}
/// what the ThrustGate is asked for: `x` as it is (1.182.0), or with *One thrust per peak* the x that gives the speed at which this toy thrusts
/// as often as the script peaks. When to start, to rest and to stop stays x's own business, and the gate's rules (start value, limit,
/// slowly up) count for both. Peaks too quick for the toy: one thrust every second (third …) peak
fn thrust_x(x: f64, rate: f64, t: &crate::store::ToySettings) -> f64 {
    let ([s1, r1, s2, r2], from, top) = (t.thrust_cal, t.thrust_from, t.thrust_top);
    if !t.thrust_peaks || !(x >= crate::toy::THRUST_GO) || !(rate > 0.0) || !(from > 0.0 && top - from > 0.01) { return x; }
    if ![s1, r1, s2, r2].iter().all(|v| v.is_finite() && *v > 0.0) || s2 - s1 < 0.01 || r2 - r1 < 0.05 { return x; }
    let most = r1 + (top - s1) * (r2 - r1) / (s2 - s1); if !(most > 0.0) { return x; }
    let want = rate / (rate / (most * 1.08)).ceil().max(1.0);
    let s = (s1 + (want - r1) * (s2 - s1) / (r2 - r1)).clamp(from, top);
    (crate::toy::THRUST_HOLD + (s - from) / (top - from) * (1.0 - crate::toy::THRUST_HOLD)).clamp(crate::toy::THRUST_GO, 1.0)
}
/// 1.182.0 – looking for the start value: a push of 1.2 s every 2.1 s, 10 % first, 5 % more each time, 70 % at most (about 27 s)
const FIND_EACH: i64 = 2100;
const FIND_ON: i64 = 1200;
const FIND_STEPS: i64 = 13;
fn find_level(k: i64) -> f64 { (10 + 5 * k.clamp(0, FIND_STEPS - 1)) as f64 / 100.0 }
fn find_felt(ms: i64) -> f64 { let k = ms / FIND_EACH; find_level(if ms % FIND_EACH < 350 { k - 1 } else { k }) }
/// the drive at a script time (ms), between two seconds in between; outside the script nothing
fn drive_at(d: &[f64], t: f64) -> f64 {
    if !(t >= 0.0) { return 0.0; }
    let x = t / 1000.0; let k = x.floor() as usize;
    let Some(a) = d.get(k) else { return 0.0 };
    a + (d.get(k + 1).unwrap_or(a) - a) * (x - k as f64)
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
    /// (1.151.2) as it came, before the toy's top speed took hits out (`for_this_toy`)
    raw: Funscript,
    script: Funscript,
    /// (1.183.0) peaks a second, second by second (`peaks_of`)
    peaks: Vec<f64>,
    /// (1.179.0) how much is going on, second by second (`drive_of`)
    drive: Vec<f64>,
    /// what a stroker follows: the script without tiny wiggles (see `stroker_points`), with the Stroke shape
    shaped: Funscript,
    playing: bool,
    /// stopped because the window hung (or the PC slept): stays stopped until the window really paused the video –
    /// a late "it's playing" from the hung window doesn't start the toy again
    halted: bool,
    /// 1.19.0: a toy connected while the video was already playing: the toy waits (the video goes on) until Play or "Start my toy"
    waits: bool,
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
    /// 1.30.2, full hits: (the peak kept, its script time, the last tick's script time)
    hit: (f64, f64, f64),
    /// "close call": the toy calms down for a while, then comes back in
    calm: Option<Calm>,
    /// 1.6.0, soft start: the same way back in, from almost nothing, after Play
    soft: Option<Calm>,
    /// 1.128.0 (TODO 171, research 2): after a jump (a seek, another script) a vibrator comes in over a moment as long
    /// as the way up asks for, instead of a jolt
    jump: Option<Calm>,
    /// (1.128.0) a jump seen while the video waited for data: the Play after that wait eases in too
    jump_due: bool,
    /// 1.92.0, a stroker after Play: the strokes grow from the safe spot (softpause.rs), instead of `soft`
    ramp: Option<Ramp>,
    /// not played yet (a new video always starts softly)
    fresh: bool,
    /// the soft start's length at the last Play: changed since = the next Play is soft, so it can be tried (1.11.0)
    soft_len: f64,
    /// steamyedit: every bit plays at its real strength – no soft start, no timer
    edit: bool,
    /// 1.7.0: this steamyscript was made for vibrators – a stroker doesn't move with it (far too fast for one)
    vib_only: bool,
    /// 1.75.0: the top speed `shaped` was fitted to (units a second of the script), 0 = not yet
    fit_speed: f64,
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

/// 1.128.0 (TODO 172): how long a stroker's strokes grow in on the first Play after Stop – never shorter
const AFTER_STOP_S: f64 = 6.0;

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
pub(crate) struct Out {
    last_vibe: f64,
    last_send: Option<Instant>,
    /// 0.27.1: a peak that came between two sends (it waits for the gap instead of getting lost), and since when
    peak: f64,
    peak_at: Option<Instant>,
    /// when the level last went up – it stays on at least VIBE_MIN_ON
    on_since: Option<Instant>,
    pub(crate) stroke_pos: f64,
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
    /// when the running move arrives, whoever sent it (only shown, never used for timing)
    move_end: Option<Instant>,
    stroke_dir: f64,
    /// 1.75.0: when the script's running move arrives. None after anything else moved or stopped the toy
    script_end: Option<Instant>,
}
impl Out {
    /// what the script sent last isn't the running move any more
    pub(crate) fn script_gone(&mut self) { self.stroke_end = None; self.script_end = None; self.stroke_busy_until = None; }
}

#[derive(Serialize, Clone)]
pub struct OutputEvent {
    /// 0..1 – vibration strength, or stroke position
    pub v: f64,
    pub kind: String,
    pub source: String,
    /// (1.23.0) a stroker: this long until it's there (ms), so steamyvibe's picture moves with the real one
    pub ms: f64,
}

/// 1.41.0 – live controls while you watch (the user: "do all 5. and a cum button", research report 034): Rest while a key is
/// held, "I'm close" (the old close call's calm), Finish, intensity and the stroke window. The toy's own limits still come last.
pub struct LiveCtl {
    /// Rest is held: the toy is quiet (a script comes back in softly when it's let go)
    pub rest: bool,
    /// Finish runs since then (it ends by itself after FINISH_MAX – a lost key-up never keeps it going)
    pub finish: Option<Instant>,
    /// intensity, 0.1 … 1.5 (1 = the script as it is)
    pub gain: f64,
    /// the stroke window: this many % cut off the bottom / the top of the range
    pub cut: (f64, f64),
    /// the last stroke targets' middle – intensity grows / shrinks the strokes around it
    mid: Option<f64>,
    /// the stop goes out again: (when it was pressed, retries sent)
    retry: Option<(Instant, u8)>,
}
impl Default for LiveCtl { fn default() -> Self { Self { rest: false, finish: None, gain: 1.0, cut: (0.0, 0.0), mid: None, retry: None } } }
impl LiveCtl {
    /// (bug hunt F2) The toy went away or just came back: a held Finish or Rest ends here. Before, a Finish whose key-up got
    /// lost came back at the toy's full strength the moment it reconnected, without Play. Returns whether a Finish was on.
    /// (1.172.0) The check of the last Stop ends too: a toy that was switched off can't confirm it, and that's fine.
    pub(crate) fn toy_gone(&mut self) -> bool { let was = self.finish.is_some(); self.finish = None; self.rest = false; self.retry = None; was }
}
/// Finish stops by itself after this long
const FINISH_MAX: Duration = Duration::from_secs(90);
/// a calm that lasts until it's let go (Rest)
const REST_HOLD: f64 = 1.0e9;
/// 1.41.0 (report 034: "confirm and retry stops"): the stop goes out again this long after Stop, while nothing plays
const STOP_RETRY_MS: [u64; 3] = [250, 500, 1000];
/// nobody waits longer than this for the toy's word on the last Stop
const STOP_CHECK_MS: u64 = 4000;

/// 1.41.0: intensity for a vibrator – finer at the low end (felt strength grows slower than the motor's level)
pub fn gain_vibe(g: f64) -> f64 { if g <= 1.0 { g.max(0.0).powf(1.5) } else { g.min(1.5) } }
/// 1.41.0: a stroke target through the live controls. `lo`/`hi`: the range it plays in; the window cuts its ends (% of it),
/// intensity grows / shrinks the stroke around `mid`. Never outside lo … hi.
pub fn live_stroke(target: f64, lo: f64, hi: f64, cut: (f64, f64), gain: f64, mid: f64) -> f64 {
    let (lo, hi) = (lo.min(hi), hi.max(lo));
    let (wlo, whi) = (lo + (hi - lo) * cut.0 / 100.0, hi - (hi - lo) * cut.1 / 100.0);
    let f = if hi > lo { (target - lo) / (hi - lo) } else { 0.5 };
    let m = if hi > lo { (mid - lo) / (hi - lo) } else { 0.5 };
    let t = wlo + (whi - wlo) * f;
    let m = wlo + (whi - wlo) * m;
    (m + (t - m) * gain).clamp(wlo, whi.max(wlo))
}

/// (bug hunt F12) is the video `key` still the open one? No key = a caller that doesn't say (as before).
pub(crate) fn still_open(open: &str, key: Option<&str>) -> bool { key.is_none_or(|k| k == open) }

/// Is this key press one of the stop keys? (by the key alone too: Pause stops also while Ctrl, Alt or Shift is held)
pub(crate) fn is_stop_key(stop_keys: &[String], combo: &str, main: &str) -> bool { stop_keys.iter().any(|k| k == combo || k == main) }

/// (bug hunt F54) may a live position go to the toy? A fresh start lifts the block Stop put on.
pub(crate) fn live_may_send(off: &std::sync::atomic::AtomicBool, fresh: bool) -> bool {
    if fresh { off.store(false, std::sync::atomic::Ordering::SeqCst); }
    !off.load(std::sync::atomic::Ordering::SeqCst)
}

/// (bug hunt F1) may the "quiet part" pattern start? Only under a script that really plays: not while a toy that connected
/// mid-video waits for Play, and not after Stop or the timer.
pub(crate) fn gap_may_start(playing: bool, waits: bool, halted: bool) -> bool { playing && !waits && !halted }

/// 1.92.0: the safe spot: the middle of lo … hi, with the live stroke window's ends cut off
fn spot_in(lo: f64, hi: f64, cut: (f64, f64)) -> f64 { (lo + (hi - lo) * cut.0 / 100.0 + hi - (hi - lo) * cut.1 / 100.0) / 2.0 }

pub struct Engine {
    app: AppHandle,
    /// 1.92.0: a stroker on its way to the safe spot (after a pause, or before a script starts). Its lock is held while a move is
    /// handed over, so once Stop has emptied it nothing follows
    settle: Mutex<Option<Settle>>,
    /// when Stop was pressed, until the window has paused: a late "it's playing" doesn't start the toy again
    stopped: Mutex<Option<Instant>>,
    /// 1.128.0 (TODO 172, research 3, the user: "maybe only for strokers"): Stop was pressed – a stroker's next Play grows
    /// in slowly (`AFTER_STOP_S`), whatever the settings say
    stop_soft: std::sync::atomic::AtomicBool,
    /// (1.137.0, research 3·8 "Quiet parts: A pattern") the window says the video is in a long part without script: the script lets
    /// go and the pattern started with source "gap" plays. Stop, a new video and the window's "" end it
    gap_yield: std::sync::atomic::AtomicBool,
    pub live: Mutex<LiveCtl>,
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
    /// (bug hunt F54) Stop was pressed or the toy went: the mouse doesn't drive the toy again until a new recording starts
    live_off: std::sync::atomic::AtomicBool,
    /// 1.179.0 – how fast the second motor may thrust: set anew by the round that plays a script, else None = off
    thrust_want: Mutex<Option<f64>>,
    /// … and *Try it* in Settings, until this moment
    thrust_try: Mutex<Option<Instant>>,
    /// 1.182.0 – its start value is looked for: since when, and which push it's at
    thrust_find: Mutex<Option<(Instant, i64)>>,
    /// 1.183.0 – it thrusts evenly at this speed until then, while the person taps along
    thrust_tap: Mutex<Option<(Instant, f64)>>,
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
    /// 1.19.0: the video that is open (its key). A script made for another one (the queue) never gets to the toy
    open_key: Mutex<String>,
    /// the feel the window sent for the open video, also while it has no script yet (1.97.3)
    open_feel: Mutex<Option<(String, VideoSettings)>>,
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
    /// 1.101.0: the little looping clip instead of the steady beat (vibrators)
    clip: bool,
}
/// The test clip's own script: (from, length) in ms, over and over. Four taps, a long one, a rest. The same list is in toys.js (CLIP_HITS).
const CLIP: [(f64, f64); 5] = [(0.0, 130.0), (500.0, 130.0), (1000.0, 130.0), (1500.0, 130.0), (2000.0, 900.0)];
const CLIP_MS: f64 = 4000.0;
pub(crate) fn clip_on(ms: f64) -> bool { let t = ms.rem_euclid(CLIP_MS); ms >= 0.0 && CLIP.iter().any(|&(a, l)| t >= a && t < a + l) }
/// when the clip's hit number `k` starts
fn clip_hit(k: u64) -> f64 { (k / 5) as f64 * CLIP_MS + CLIP[(k % 5) as usize].0 }

/// Waits for the end of `work`; `crashed` runs once, only when it ended by a crash
async fn after_a_crash<F: std::future::Future<Output = ()>>(work: tokio::task::JoinHandle<()>, crashed: impl FnOnce() -> F) {
    if work.await.is_err_and(|e| e.is_panic()) { crashed().await; }
}

impl Engine {
    pub fn new(app: AppHandle, toys: Arc<ToyManager>, settings: Arc<SettingsStore>) -> Arc<Self> {
        Arc::new(Self {
            audio: crate::audio::Audio::new(app.clone()),
            app,
            live: Mutex::new(LiveCtl::default()),
            toys,
            settings,
            manual: Mutex::new(None),
            pulse_until: Mutex::new(None),
            settle: Mutex::new(None),
            stopped: Mutex::new(None),
            stop_soft: std::sync::atomic::AtomicBool::new(false),
            gap_yield: std::sync::atomic::AtomicBool::new(false),
            player: Mutex::new(None),
            out: Mutex::new(Out { rng: 0x9E3779B97F4A7C15, rand_step: -1, pat_idx: -1, ..Default::default() }),
            esc_at: Mutex::new(None),
            calib: Mutex::new(None),
            live_until: Mutex::new(None),
            live_off: std::sync::atomic::AtomicBool::new(false),
            thrust_want: Mutex::new(None), thrust_try: Mutex::new(None), thrust_find: Mutex::new(None), thrust_tap: Mutex::new(None),
            timer: Mutex::new(PlayTimer::default()),
            alive: Mutex::new(Instant::now()),
            asked: Mutex::new(Instant::now()),
            last_tick: Mutex::new(None),
            ticks: std::sync::atomic::AtomicU64::new(0),
            no_toy: std::sync::atomic::AtomicBool::new(true),
            open_key: Mutex::new(String::new()),
            open_feel: Mutex::new(None),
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
                        w.toys.stop_now();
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
        fine_clock();
        let me2 = self.clone();
        let work = crate::toy::spawn(async move {   // (1.24.0: never behind other work)
            let mut iv = tokio::time::interval(Duration::from_millis(10));
            // (1.134.0, research 2·5) a hiccup never brings a catch-up: missed ticks are skipped, every tick reads the script at
            // *now* (`segment(t)`, `pos_at`), and the toy's mailbox keeps only the newest level or move; a long gap is logged
            iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            let mut last = Instant::now();
            loop {
                iv.tick().await;
                let now = Instant::now();
                let gap = now.duration_since(last);
                if gap > Duration::from_millis(150) { log::info!("[engine] a hiccup of {} ms: skipped, on at now", gap.as_millis()); }
                last = now;
                // (tests only, a debug build in a test profile: the file "crash-loop" crashes this loop)
                #[cfg(debug_assertions)]
                if me.ticks.load(std::sync::atomic::Ordering::Relaxed) % 20 == 0 && crate::store::profile().is_some_and(|p| std::fs::remove_file(p.join("crash-loop")).is_ok()) { panic!("a crash for a test"); }
                me.tick();
            }
        });
        crate::toy::spawn(after_a_crash(work, move || me2.loop_crashed()));
    }

    /// (1.173.0, new bug 5) the loop above is gone, and with it the Stop's own second and third try: they're made here. The window hears
    /// it once and says it (the loop doesn't start again by itself: nobody knows what state it left)
    async fn loop_crashed(self: Arc<Self>) {
        for ms in [0, 250, 500] {
            tokio::time::sleep(Duration::from_millis(ms)).await;
            self.toys.stop_now(); self.toys.vibrate(0.0);
        }
        tokio::time::sleep(Duration::from_millis(1000)).await;
        let ok = self.toys.last_stop_ok();
        self.toys.log("warn", format!("The engine's loop crashed and stays off – {}", match ok { Some(true) => "the toy was stopped", Some(false) => "the toy didn't confirm the stop", None => "no toy answered the stop" }));
        let real = self.toys.real_toy();
        let _ = self.app.emit("engine-dead", serde_json::json!({ "stopped": ok.unwrap_or(!real) }));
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

    /// (1.198.0) *Try it* in the window that draws a hit shape: a row of hits again and again on a vibrator, inside its limits, after a minute
    /// it ends by itself. Only a click starts it; drawn on meanwhile (`on`), the new line goes on where the old one was. Never thrusts
    pub fn shape_try(&self, steps: Vec<u8>, step_ms: u32, on: bool) -> bool {
        if self.toys.active_kind() != Some(Kind::Vibrate) || steps.is_empty() { return false; }
        let mut m = self.manual.lock(); let was = m.as_ref().filter(|m| m.source == "shape").map(|m| m.started);
        if on && was.is_none() { return false; }   // (stopped meanwhile: it stays stopped)
        let n = (60_000 / step_ms.max(20)) as usize; let level = Some(self.toys.active_settings().max_vibe);
        let pattern = Pattern { name: "Try it".into(), step_ms, looped: false, steps: steps.iter().copied().cycle().take(n).collect(), ..Default::default() };
        *m = Some(Manual { source: "shape".into(), pattern, level, started: was.filter(|_| on).unwrap_or_else(Instant::now) });
        drop(m); self.emit_vibe(); true
    }

    pub fn vibe_stop(&self, source: Option<&str>) {
        let mut m = self.manual.lock();
        if source.is_none() || m.as_ref().map(|x| x.source.as_str()) == source {
            *m = None;
        }
        drop(m);
        self.emit_vibe();
    }

    fn vibe_stop_if(&self, source: &str) { if self.vibe_running().as_deref() == Some(source) { self.vibe_stop(Some(source)); } }
    pub fn vibe_running(&self) -> Option<String> {
        self.manual.lock().as_ref().map(|m| m.source.clone())
    }

    /// Pattern edited in the UI while it plays: pick up the new steps.
    pub fn refresh_pattern(&self) {
        let mut m = self.manual.lock();
        if let Some(x) = m.as_mut().filter(|x| x.source != "shape") {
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
        *self.calib.lock() = Some(Calib { start: Instant::now() + Duration::from_millis(300), period_ms, next_beat: 0, next_stroke: 0, square: true, clip: false });
        self.emit_vibe();
    }

    /// `bpm` 0: the test clip (a stroker gets 90 instead)
    pub fn calib_start(&self, bpm: u32) {
        let clip = bpm == 0 && self.toys.active_kind() != Some(Kind::Stroke);
        let period_ms = 60_000.0 / if bpm == 0 { 90 } else { bpm.clamp(30, 180) } as f64;
        *self.manual.lock() = None;
        if let Some(p) = self.player.lock().as_mut() {
            p.playing = false;
        }
        // first beat a moment later, so even a large negative timing has room
        *self.calib.lock() = Some(Calib { start: Instant::now() + Duration::from_millis(800), period_ms, next_beat: 0, next_stroke: 0, square: false, clip });
        self.out.lock().stroke_busy_until = None;
        self.emit_vibe();
    }

    pub fn calib_stop(&self) {
        if self.calib.lock().take().is_some() {
            self.out.lock().quiet();
            self.toys.vibrate(0.0);
            self.end_move(true);
        }
    }

    /// 1.19.0: a stroker in the middle of a long move stops where it is (a pause, a closed video, the end of the sync test).
    /// `always`: also when nobody knows how long the move still takes.
    fn end_move(&self, always: bool) {
        if self.toys.active_kind() != Some(Kind::Stroke) { return; }
        let soon = Instant::now() + Duration::from_millis(250);
        let long = { let mut o = self.out.lock(); let l = o.stroke_end.is_some_and(|e| e > soon) || o.script_end.is_some_and(|e| e > soon); o.stroke_end = None; o.script_end = None; o.stroke_busy_until = None; l };
        if long || always { self.toys.stop_now(); }
    }

    fn tick_calib(&self, kind: Kind, now: Instant) -> bool {
        let mut g = self.calib.lock();
        let Some(c) = g.as_mut() else { return false };
        let lat = self.toys.active_settings().latency_ms as f64 + if kind == Kind::Vibrate { SOONER_MS + self.toys.link_shift() } else { 0.0 };
        let ms_since = |t: Instant| -> f64 {
            if now >= t { now.duration_since(t).as_secs_f64() * 1000.0 } else { -(t.duration_since(now).as_secs_f64() * 1000.0) }
        };
        let el = ms_since(c.start); // ms since beat 0 (negative before it)
        // 1. the beat itself, for the window (flash + click)
        if c.clip {
            if el >= clip_hit(c.next_beat) {
                while el >= clip_hit(c.next_beat + 1) { c.next_beat += 1; }
                let _ = self.app.emit("calib-beat", c.next_beat);
                c.next_beat += 1;
            }
        } else if el >= c.next_beat as f64 * c.period_ms {
            c.next_beat = c.next_beat.max(latest(el, c.period_ms));   // (after a hiccup only the newest one counts)
            let _ = self.app.emit("calib-beat", c.next_beat);
            c.next_beat += 1;
        }
        match kind {
            Kind::Vibrate => {
                // a short pulse that starts at beat + timing
                let phase = (el - lat).rem_euclid(c.period_ms);
                let on = if c.clip { clip_on(el - lat) } else { el - lat >= 0.0 && phase < if c.square { c.period_ms * 0.5 } else { 130.0 } };
                let cap = self.toys.active_settings().max_vibe;
                drop(g);
                self.send_vibe(if on { 0.75f64.min(cap) } else { 0.0 }, "calib", now);
            }
            Kind::Stroke => {
                // arrive at the top / bottom exactly on beat + timing: start the move one period earlier
                // (1.24.1: missed ones are left out, else they'd all go out within a few milliseconds)
                let k = c.next_stroke.max(latest(el - lat + c.period_ms, c.period_ms));
                c.next_stroke = k;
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
                    { let mut o = self.out.lock(); o.stroke_pos = target; o.script_end = None; }
                    self.emit_output(target / 100.0, "stroke", "calib", now);
                }
            }
        }
        true
    }

    pub fn stop_all(&self) {
        *self.stopped.lock() = Some(Instant::now());
        self.stop_soft.store(true, std::sync::atomic::Ordering::SeqCst);
        self.gap_yield.store(false, std::sync::atomic::Ordering::SeqCst);
        self.live_off.store(true, std::sync::atomic::Ordering::SeqCst);   // (F54)
        *self.live_until.lock() = None;
        self.thrust_quit();
        *self.calib.lock() = None;
        self.audio.stop();
        *self.manual.lock() = None;
        *self.pulse_until.lock() = None;
        // (1.129.0, soft192 on 1.128.0: a late "playing" from a slow window, after the 400 ms, moved a stroker once) a script that
        // played stays stopped until the window has really paused the video, like the timer and halt()
        if let Some(p) = self.player.lock().as_mut() {
            if p.playing { p.halted = true; }
            p.playing = false;
        }
        {
            let mut o = self.out.lock();
            o.quiet();
            o.stroke_busy_until = None;
        }
        {   // 1.41.0: Stop clears every live control (a raised intensity goes back to 100 %) and goes out again
            let mut l = self.live.lock();
            l.rest = false; l.finish = None; l.gain = l.gain.min(1.0); l.retry = Some((Instant::now(), 0));
        }
        if let Some(p) = self.player.lock().as_mut() { p.calm = None; p.ramp = None; }
        *self.settle.lock() = None;   // (1.92.0: Stop ends the soft pause too, wherever the toy is)
        self.toys.stop_now();
        self.toys.vibrate(0.0);
        let _ = self.app.emit("stopped", ());
        self.emit_vibe();
    }

    /// 1.41.0: every round after a Stop – the stop again at 0.25 / 0.5 / 1 s while nothing plays, then the window hears whether
    /// the toy took it ("stop-checked" {ok: true / false / null} – a bare null never arrives). Something started meanwhile: no more retries.
    fn stop_retry(&self, busy: bool, now: Instant) {
        let mut l = self.live.lock();
        let Some((at, n)) = l.retry else { return };
        if busy { l.retry = None; return; }
        let ms = now.duration_since(at).as_millis() as u64;
        if let Some(&due) = STOP_RETRY_MS.get(n as usize) {
            if ms >= due { l.retry = Some((at, n + 1)); drop(l); self.toys.stop_now(); self.toys.vibrate(0.0); }
        } else if ms >= STOP_RETRY_MS[2] + 600 {
            // (1.172.0: over a link that hangs each stop takes 0.8 s to fail, so the last one may still be on its way)
            let ok = self.toys.last_stop_ok();
            if ok.is_none() && ms < STOP_CHECK_MS { return; }
            let ok = ok.or_else(|| self.toys.real_toy().then_some(false));   // (bug 14: a toy that never answered didn't confirm it)
            l.retry = None; drop(l);
            if ok == Some(false) { self.toys.log("warn", "The toy didn't confirm the stop – switch it off by hand if it still runs"); }
            let _ = self.app.emit("stop-checked", serde_json::json!({ "ok": ok }));
        }
    }

    /// 1.41.0 Rest: held = the toy is quiet, the video goes on; let go = a playing script comes back in over `ease` s
    pub fn live_rest(&self, on: bool, ease: f64) {
        self.live.lock().rest = on;
        if let Some(p) = self.player.lock().as_mut() {
            if on { p.calm = Some(Calm { start: Instant::now(), hold: REST_HOLD, ramp: ease.clamp(0.5, 20.0) }); }
            else if p.calm.is_some_and(|c| c.hold >= REST_HOLD) { p.calm = Some(Calm { start: Instant::now() - Duration::from_secs_f64(0.3), hold: 0.3, ramp: ease.clamp(0.5, 20.0) }); }
            p.last_seg = None;
        }
    }
    /// 1.41.0 Finish: full (inside the toy's limits) while it's held; let go = a playing script comes back in over `ease` s
    pub fn live_finish(&self, on: bool, ease: f64) {
        let was = { let mut l = self.live.lock(); let w = l.finish.is_some(); l.finish = on.then(Instant::now); w };
        if !on && was {
            if let Some(p) = self.player.lock().as_mut() { p.calm = Some(Calm { start: Instant::now() - Duration::from_secs_f64(0.3), hold: 0.3, ramp: ease.clamp(0.5, 20.0) }); p.last_seg = None; }
            self.out.lock().quiet();
        }
        if !on { self.out.lock().stroke_busy_until = None; }
    }
    /// 1.41.0 intensity: `step` (±0.1) or `set`; returns it
    pub fn live_gain(&self, step: f64, set: Option<f64>) -> f64 {
        let mut l = self.live.lock();
        l.gain = (((set.unwrap_or(l.gain + step)) * 10.0).round() / 10.0).clamp(0.1, 1.5);
        l.gain
    }
    /// 1.41.0 the stroke window: `grow` ±5 (longer / shorter), `shift` ±5 (up / down), `reset`. Returns the window in the
    /// toy's numbers for the open video (lo, hi)
    pub fn live_range(&self, grow: f64, shift: f64, reset: bool) -> (f64, f64) {
        let ts = self.toys.active_settings();
        let params = self.player.lock().as_ref().map(|p| p.params.clone()).unwrap_or_default();
        let mut l = self.live.lock();
        let (mut a, mut b) = if reset { (0.0, 0.0) } else { l.cut };
        if grow != 0.0 { a -= grow; b -= grow; }
        if shift != 0.0 { if shift > 0.0 && b >= shift { a += shift; b -= shift; } else if shift < 0.0 && a >= -shift { a += shift; b -= shift; } }
        a = a.max(0.0); b = b.max(0.0);
        if a + b > 80.0 { let k = 80.0 / (a + b); a *= k; b *= k; }
        l.cut = (a, b);
        let (lo, hi) = (Self::map_pos(&ts, 0.0, &params), Self::map_pos(&ts, 100.0, &params));
        let (lo, hi) = (lo.min(hi), hi.max(lo));
        (lo + (hi - lo) * a / 100.0, hi - (hi - lo) * b / 100.0)
    }

    /// Something stopped on its own (e.g. sound mode off): toy quiet, stroker stays where it is.
    pub fn stop_outputs_soft(&self) {
        self.out.lock().quiet();
        self.toys.vibrate(0.0);
    }

    /// The active toy disappeared: nothing may keep running when it comes back.
    pub fn on_toy_lost(&self) {
        self.thrust_quit();
        self.gap_end();   // (bug hunt B3: or the quiet part's Wave never came back, and the window was told it plays)
        *self.settle.lock() = None;
        *self.calib.lock() = None;   // (1.24.1: the sync test went on when the toy came back, and the window said it was off)
        *self.manual.lock() = None;
        self.audio.stop();
        *self.pulse_until.lock() = None;
        self.live_off.store(true, std::sync::atomic::Ordering::SeqCst);   // (F54) a recording ends with the toy
        // (bug hunt F2) a Finish or Rest that was held when the toy went must not be there when it comes back
        if self.live.lock().toy_gone() { let _ = self.app.emit("finish-over", serde_json::json!({ "why": "toy" })); }
        // the video gets paused by the window too; the script must not run on its own
        if let Some(p) = self.player.lock().as_mut() {
            p.playing = false;
            p.last_seg = None;
        }
        self.emit_vibe();
    }

    // ------------------------------------------------------------ keys (global hooks)

    /// A key went down: is it a stop key (or the second Esc of Esc Esc)? Then everything stops, and true comes back.
    /// (bug hunt F55) Its own door, so the key hook can ask it first, also while a trigger waits for its key: before, that
    /// waiting swallowed the stop key and made it the trigger's key.
    pub fn stop_key_down(&self, combo: &str, main: &str) -> bool {
        let stop_keys = self.settings.data.read().stop_keys.clone();
        // (1.19.0: by the key alone – Pause stops also while Ctrl, Alt or Shift is held)
        if is_stop_key(&stop_keys, combo, main) {
            self.stop_all(); let _ = self.app.emit("stop-said", ());   // (1.184.0: the window says that it stopped)
            return true;
        }
        if main == "Esc" && stop_keys.iter().any(|k| k == "Esc Esc") {
            let mut e = self.esc_at.lock();
            if e.map(|t| t.elapsed() < Duration::from_millis(450)).unwrap_or(false) {
                *e = None;
                drop(e);
                self.stop_all(); let _ = self.app.emit("stop-said", ());
                return true;
            }
            *e = Some(Instant::now());
        }
        false
    }

    pub fn on_key(&self, combo: &str, main: &str, down: bool) {
        if down && self.stop_key_down(combo, main) { return; }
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

    /// The video that is open now ("" = none), see `put_script`
    pub fn set_open(&self, key: &str) { *self.open_feel.lock() = None; *self.open_key.lock() = key.to_string(); }

    /// 1.19.0: a script made for the video `key` – only if that video is (still) the open one. The steamyscript queue makes
    /// scripts for other videos while one plays, and a slow answer can come when the next video is open already.
    pub fn put_script(&self, key: &str, script: Funscript, params: impl FnOnce() -> VideoSettings, vib_only: bool) -> bool {
        if *self.open_key.lock() != key { return false; }
        // 1.97.3 (the user: "im not seeing a line but feeling a vibration?"): a clip opened without a script – the feel was sent
        // before there was anything to play, got lost, and the first script played without it while the line showed it
        let sent = self.open_feel.lock().clone().filter(|(k, _)| k == key).map(|(_, p)| p);
        if self.player_loaded() { self.player_set_script(script, Some(vib_only)); } else { self.player_load(script, sent.unwrap_or_else(params), vib_only); }
        true
    }

    /// "Start my toy": it was connected while the video played already
    pub fn player_go(&self) {
        if let Some(p) = self.player.lock().as_mut() { if p.waits { p.waits = false; p.playing = false; p.fresh = true; } }   // the next sync starts it, softly
    }
    /// The toy waits for Play
    pub fn player_waits(&self) -> bool { self.player.lock().as_ref().is_some_and(|p| p.waits) }

    pub fn player_load(&self, script: Funscript, params: VideoSettings, vib_only: bool) {
        let speed_ref = top_speed(&script);
        let range = pos_range(&script);
        let raw = script.clone();
        let script = self.for_this_toy(script, params.every_hit);
        let shaped = stroke_script(&script, &params, 0.0);
        let drive = drive_of(&raw, vib_only && !params.invert); let peaks = peaks_of(&raw);
        *self.player.lock() = Some(Player {
            drive, peaks,
            speed_ref,
            range,
            raw,
            script,
            shaped,
            playing: false,
            halted: false,
            waits: false,
            media_ms: 0.0,
            synced_at: Instant::now(),
            rate: 1.0,
            params,
            loop_ms: 0.0,
            ring: None,
            ring_shaped: None,
            last_seg: None,
            smoothed: 0.0,
            hit: (0.0, 0.0, f64::NEG_INFINITY),
            calm: None,
            soft: None,
            jump: None,
            jump_due: false,
            ramp: None,
            fresh: true,
            soft_len: 0.0,
            edit: false,
            vib_only,
            fit_speed: 0.0,
        });
    }

    /// Close call: calm down for `hold` s, then ramp back in over `ramp` s. Pressed again while it holds:
    /// come back in right away (the ramp starts now). Returns the seconds left until it's back to full (0 = none).
    /// (1.137.0, research 3·8) a long part without script: "pattern" = a soft Wave plays there (a vibrator), "" = the script again
    /// Returns whether the pattern plays now (the window asks again until it does).
    pub fn player_gap(&self, mode: &str) -> bool {
        if mode == "pattern" && self.toys.active_kind() == Some(Kind::Vibrate) && self.player.lock().as_ref().is_some_and(|p| gap_may_start(p.playing, p.waits, p.halted)) {   // (F1)
            if !self.gap_yield.swap(true, std::sync::atomic::Ordering::SeqCst) { self.vibe_start("gap", "Wave", Some(0.35)); }
            true
        } else {
            if self.gap_yield.swap(false, std::sync::atomic::Ordering::SeqCst) { self.vibe_stop(Some("gap")); }
            false
        }
    }

    /// (bug hunt F3 / F34) the quiet part's soft Wave ends now, if it plays. Only ever stops something
    fn gap_end(&self) {
        if self.gap_yield.swap(false, std::sync::atomic::Ordering::SeqCst) { self.vibe_stop(Some("gap")); }
    }

    pub fn player_calm(&self, hold: f64, ramp: f64) -> f64 {
        // (bug hunt F3) "I'm close" in a quiet part: the soft Wave there ends too. Before, it went on at 35 % because the calm only
        // reaches the script
        self.gap_end();
        let mut g = self.player.lock();
        let Some(p) = g.as_mut() else { return 0.0 };
        let now = Instant::now();
        let left = match p.calm {
            Some(c) if c.factor(0.0).is_some() && c.start.elapsed().as_secs_f64() < c.hold + c.ramp => {
                // 1.41.0 "I'm close" again while it's calm or coming back: quiet again, the whole rest from now
                let h = hold.clamp(2.0, 120.0);
                p.calm = Some(Calm { start: now - Duration::from_secs_f64(0.3), hold: h + 0.3, ramp: ramp.clamp(1.0, 60.0) });
                h + ramp.clamp(1.0, 60.0)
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

    /// (bug hunt F28) is `key` the open video? (None = a caller that doesn't say)
    pub fn is_open(&self, key: Option<&str>) -> bool { still_open(&self.open_key.lock(), key) }

    /// (bug hunt F12) The same, but only when `key` is still the open video: a slider's, a preview's or a save's late answer
    /// must not put clip A's line under clip B, which was opened in the meantime. No key = an older caller, as before.
    pub fn player_set_script_for(&self, key: Option<&str>, script: Funscript, vib_only: Option<bool>) -> bool {
        if !still_open(&self.open_key.lock(), key) { return false; }
        self.player_set_script(script, vib_only);
        true
    }

    /// New script for the open video (steamyscript tuning) – playback position and state stay.
    /// `vib_only`: made for vibrators (None = the same script, changed).
    pub fn player_set_script(&self, script: Funscript, vib_only: Option<bool>) {
        if let Some(p) = self.player.lock().as_mut() {
            if let Some(v) = vib_only { p.vib_only = v; }
            p.speed_ref = top_speed(&script);
            p.range = pos_range(&script);
            p.raw = script.clone();
            p.drive = drive_of(&p.raw, p.vib_only && !p.params.invert); p.peaks = peaks_of(&p.raw);
            p.script = self.for_this_toy(script, p.params.every_hit);
            p.shaped = stroke_script(&p.script, &p.params, p.fit_speed);
            p.make_rings();
            p.last_seg = None;
        }
    }

    /// 1.3.2: a vibrator with a speed test result plays parts faster than it can show in half time – 1.3.12 a stroker
    /// too (every second stroke, full length). `every_hit` (1.151.2, the user: "Play every dot"): Hero on a vibrator goes without it,
    /// each dot of the bar is played. (1.192.1) A stroker too: its strokes get shorter instead (`fit_deep`), never faster than its limit
    fn for_this_toy(&self, script: Funscript, every_hit: bool) -> Funscript {
        let ts = self.toys.active_settings();
        if every_hit && ts.kind != "stroke" { return Funscript { holds: script.holds.clone(), actions: hero_dots(&script.actions), bumps: Default::default() }; }
        if ts.max_rate <= 0.0 || every_hit { return script; }
        let actions = if ts.kind == "stroke" { half_time_strokes(&script.actions, ts.max_rate) } else { half_time(&script.actions, ts.max_rate) };
        Funscript { holds: script.holds.clone(), actions, bumps: Default::default() }
    }

    pub fn player_loaded(&self) -> bool {
        self.player.lock().is_some()
    }

    pub fn player_close(&self) {
        let _ = self.player_gap("");
        let (was, spot) = { let mut g = self.player.lock(); let s = g.as_ref().map(|p| self.safe_spot(p)); (g.take(), s) };
        self.out.lock().quiet();
        self.toys.vibrate(0.0);
        // 1.92.0: a stroker that was moving goes to its safe spot, like with a pause (paused just before: it's on its way already)
        if let (Some(p), Some(s)) = (was, spot) { if p.playing && !p.vib_only && !p.waits { self.settle_from(s, Instant::now()); } }
    }

    pub fn player_params(&self, key: &str, params: VideoSettings) {
        *self.open_feel.lock() = Some((key.to_string(), params.clone()));
        if let Some(p) = self.player.lock().as_mut() {
            if p.params.every_hit != params.every_hit {
                p.script = self.for_this_toy(p.raw.clone(), params.every_hit);
                p.shaped = stroke_script(&p.script, &params, p.fit_speed);
                p.params = params.clone();
                p.make_rings();
            }
            if p.params.stroke_shape != params.stroke_shape || p.params.fill_range != params.fill_range || p.params.min_move != params.min_move {
                p.shaped = stroke_script(&p.script, &params, p.fit_speed);
                p.ring_shaped = ring_of(&p.shaped, p.loop_ms);
            }
            p.params = params;
            p.last_seg = None;
        }
    }

    /// Returns the seconds the timer has left (None = no timer).
    /// `wait`: not playing, but only because the video waits for data (a jump).
    pub fn player_sync(&self, playing: bool, media_ms: f64, rate: f64, loop_ms: f64, edit: bool, wait: bool) -> Option<f64> {
        let (mut seek_to, paused): (Option<f64>, bool);
        seek_to = None;
        let ts = self.toys.active_settings();
        let soft = self.settings.data.read().playback.soft_start.clamp(0.0, 30.0);
        let rested = self.timer.lock().since.is_none_or(|t| t.elapsed() > SOFT_AFTER);
        self.window_alive();
        // (bug hunt F34) paused, or waiting for data: the quiet part's Wave ends here too, not only when the window's timer asks
        if !playing || wait { self.gap_end(); }
        // Stop was pressed and the window hasn't paused yet: the toy stays off
        {
            let mut s = self.stopped.lock();
            if playing && s.is_some_and(|t| t.elapsed() < Duration::from_millis(400)) { return self.timer.lock().left(); }
            *s = None;
        }
        let stroker = self.toys.active_kind() == Some(Kind::Stroke);
        // 1.92.0: it only waited a moment for data, and the toy hasn't left its stroke yet: that's a jump, not a pause
        let hiccup = playing && self.settle.lock().take_if(|s| !s.started() && s.begin > Instant::now()).is_some();
        let (began, spot, moves);
        {
            let mut g = self.player.lock();
            let Some(p) = g.as_mut() else { return None };
            p.edit = edit;
            if !playing && p.waits { p.waits = false; p.fresh = true; }   // paused: the next Play starts the toy
            paused = p.playing && !playing;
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
            began = playing && !p.playing && !hiccup;
            // (a jump makes the video wait for data first: the window says "not playing" for a moment, then plays on from there)
            let (jumped, swapped) = (off > 250.0 || p.jump_due, p.fresh);
            if !playing && off > 250.0 { p.jump_due = true; }
            if playing { p.jump_due = false; }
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
            // (1.128.0, TODO 171) a vibrator after a jump or another script: in from a whisper, 0.15 s … 0.75 s by how
            // high the script is where it lands (the soft start, when it comes, does this already)
            if let (Some(t), false, false, true) = (seek_to, edit, stroker, jumped || swapped) {
                if p.soft.is_none() && playing {
                    // how strong the next half second gets (landing between two hits must not make it short)
                    let sc = p.ring.as_ref().unwrap_or(&p.script);
                    let h = ((0..=5).map(|k| sc.pos_at(t + k as f64 * 100.0)).fold(0.0, f64::max) / 100.0).clamp(0.0, 1.0);
                    let now = Instant::now();
                    p.jump = (h > 0.05).then(|| Calm { start: now.checked_sub(Duration::from_millis(300)).unwrap_or(now), hold: 0.3, ramp: 0.15 + 0.6 * h });
                    log::info!("[engine] a jump to {:.0} ms: in over {:.2} s", t, if h > 0.05 { 0.15 + 0.6 * h } else { 0.0 });
                } else { log::info!("[engine] a jump to {:.0} ms: no ease (soft start {}, playing {playing})", t, p.soft.is_some()); }
            }
            spot = self.safe_spot(p);
            moves = stroker && !p.vib_only && !p.waits;
            // (1.134.0, research 2·3) a vibrator after an emergency Stop: the next Play comes in softly too, whatever the settings say
            if began && !moves && self.stop_soft.swap(false, std::sync::atomic::Ordering::SeqCst) {
                let now = Instant::now();
                p.soft = Some(Calm { start: now.checked_sub(Duration::from_millis(300)).unwrap_or(now), hold: 0.3, ramp: soft.max(AFTER_STOP_S) });
                p.jump = None;
                log::info!("[engine] the first Play after Stop: in over {:.1} s", soft.max(AFTER_STOP_S));
            }
            // a stroker: after every Play the strokes grow from the safe spot (as long as the soft start, if that's longer)
            if moves {
                let s = p.soft.take();
                if began {
                    let after_stop = self.stop_soft.swap(false, std::sync::atomic::Ordering::SeqCst);
                    let len = s.map_or(RAMP_S, |_| soft.max(RAMP_S));
                    p.ramp = Some(Ramp { start: None, len: if after_stop { len.max(AFTER_STOP_S) } else { len } });
                }
            }
            p.playing = playing;
            p.media_ms = media_ms;
            p.synced_at = Instant::now();
            p.rate = rate.max(0.1);
        }
        if !playing {   // (1.87.0: always. The switch for it never did anything when it was off)
            let mut o = self.out.lock();
            if paused { o.quiet(); } else { o.last_vibe = -1.0; } // force a send of 0 on next tick
        }
        if moves && !playing {
            let now = Instant::now();
            if paused { self.settle_from(spot, if wait { now + WAIT } else { now }); }
            // (it only waited, and now it's a real pause)
            else if !wait { if let Some(s) = self.settle.lock().as_mut() { if !s.started() { s.begin = s.begin.min(now); } } }
        }
        if moves && began { self.settle_from(spot, Instant::now()); }
        if self.settle.lock().is_some() { seek_to = None; }   // (on its way to the safe spot: the script takes over from there)
        // After a seek or on play: glide the stroker to where the script is now.
        let vib_only = self.player.lock().as_ref().is_some_and(|p| p.vib_only || p.waits);
        if let (Some(t), Some(Kind::Stroke), false) = (seek_to, self.toys.active_kind(), vib_only) {
            let from = self.out.lock().stroke_pos;
            let (pos, dur) = self.player.lock().as_mut().map(|p| {
                let pos = Self::map_pos(&ts, p.ring.as_ref().unwrap_or(&p.script).pos_at(t), &p.params);
                let f = eased(&mut p.calm, &mut p.soft, 0.0);
                let top = Self::map_pos(&ts, 100.0, &p.params);
                let pos = top - (top - pos) * f;
                // (1.128.0, TODO 171: without the ramp, as long as the way asks at half the guard's speed, never under 350 ms)
                p.ramp.map_or((pos, 350f64.max((pos - from).abs() / (crate::strokes::guard_speed(ts.speed_limit) * 0.5) * 1000.0)), |r| r.ease(Instant::now(), spot, from, pos, 350.0, ts.speed_limit))
            }).unwrap_or((50.0, 350.0));
            self.toys.stroke(pos / 100.0, dur as u32);
            let mut o = self.out.lock();
            o.stroke_pos = pos;
            o.script_end = None;
            o.stroke_busy_until = Some(Instant::now() + Duration::from_millis(300));
        }
        self.timer.lock().left()
    }

    /// 1.92.0: where a stroker rests: the middle of the range it plays in (the toy's, in it this video's and the live window's)
    fn safe_spot(&self, p: &Player) -> f64 {
        let ts = self.toys.active_settings();
        let (a, b) = (Self::map_pos(&ts, 0.0, &p.params), Self::map_pos(&ts, 100.0, &p.params));
        spot_in(a.min(b), a.max(b), self.live.lock().cut)
    }
    /// On to the safe spot, from `begin` on. Already on the way there: it just goes on.
    fn settle_from(&self, spot: f64, begin: Instant) {
        if self.toys.active_kind() != Some(Kind::Stroke) { return; }
        let limit = self.toys.active_settings().speed_limit;
        let mut s = self.settle.lock();
        if s.is_none() { *s = Some(Settle::new(spot, limit, begin)); }
    }
    /// Every round: the next piece of the way. true = the stroker is still on it. `find`: a script wants to start (Settle::tick)
    fn tick_settle(&self, now: Instant, find: bool) -> bool {
        let mut g = self.settle.lock();
        let Some(s) = g.as_mut() else { return false };
        let (over, mv) = s.tick(now, self.toys.stroke_at(), find);
        if let Some((pos, dur)) = mv {
            { let mut o = self.out.lock(); o.script_gone(); o.stroke_pos = pos; o.move_end = Some(now + Duration::from_secs_f64(dur / 1000.0)); }
            self.toys.stroke(pos / 100.0, dur as u32);
        }
        if over {
            *g = None;
            // (something else may have moved it, like the hello after it connected: the script starts from where it really is)
            if let Some(a) = self.toys.stroke_at() { self.out.lock().stroke_pos = a.pos; }
        }
        !over
    }

    fn map_pos(t: &crate::store::ToySettings, p: f64, params: &VideoSettings) -> f64 {
        // Toy feel's range lives inside the toy's safety range (Settings → Toys) – never outside it
        let (smin, smax) = (t.stroke_min.min(t.stroke_max), t.stroke_max.max(t.stroke_min));
        let lo = params.stroke_min.unwrap_or(smin).clamp(smin, smax);
        let hi = params.stroke_max.unwrap_or(smax).clamp(smin, smax).max(lo);
        // (1.72.0: the toy's own "Invert the stroke" – a video's Invert on top of it flips back)
        let p = if params.invert != t.invert { 100.0 - p } else { p };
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
            let running = test || script || self.settle.lock().is_some() || self.manual.lock().is_some() || self.audio.live().running;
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
        let _round = self.toys.round();   // (bug hunt B2) a Stop from now on makes what this round hands over late
        // (1.179.0) the thrusting motor is off unless this very round says otherwise: every way out of a round means off
        *self.thrust_want.lock() = None;
        self.tick_round();
        let want = self.thrust_want.lock().take();
        let want = want.or_else(|| {
            let mut t = self.thrust_try.lock();
            if t.is_some_and(|u| u <= Instant::now()) { *t = None; }
            t.is_some().then_some(1.0)
        });
        let tap = *self.thrust_tap.lock();
        if let Some((until, level)) = tap {
            if want.is_some() || !self.thrust_idle() || !self.toys.can_thrust() || until <= Instant::now() { self.thrust_quit(); }
            else { return self.toys.thrust_probe(Some(level.min(self.toys.active_settings().thrust_top))); }
        }
        if self.thrust_find.lock().is_some() {
            if want.is_some() || !self.thrust_idle() || !self.toys.can_thrust() { self.thrust_quit(); } else { return self.thrust_search(); }
        }
        self.toys.thrust(want);
    }
    /// 1.182.0 (TODO 238) – the person looks for the lowest speed at which their toy really thrusts, the toy in their hand: short pushes,
    /// each a little stronger, with a rest after each, so a motor that can't start yet never stalls for long. Over by itself after the last
    fn thrust_search(&self) {
        let Some((since, was)) = *self.thrust_find.lock() else { return };
        let ms = since.elapsed().as_millis() as i64; let k = ms / FIND_EACH;
        if k >= FIND_STEPS { *self.thrust_find.lock() = None; self.toys.thrust(None); let _ = self.app.emit("thrust-find", serde_json::json!({ "over": true })); return; }
        if k != was { if let Some(f) = self.thrust_find.lock().as_mut() { f.1 = k; } let _ = self.app.emit("thrust-find", serde_json::json!({ "level": find_level(k) })); }
        self.toys.thrust_probe((ms % FIND_EACH < FIND_ON).then(|| find_level(k)));
    }
    fn thrust_idle(&self) -> bool {
        !(self.player.lock().as_ref().is_some_and(|p| p.playing) || self.manual.lock().is_some() || self.audio.live().running || self.calib.lock().is_some())
    }
    /// Try it and the search end (Stop, the toy went, something plays, its Stop button)
    pub fn thrust_quit(&self) {
        *self.thrust_try.lock() = None;
        let was = (self.thrust_find.lock().take().is_some(), self.thrust_tap.lock().take().is_some());
        if was.0 || was.1 { self.toys.thrust(None); let _ = self.app.emit("thrust-find", serde_json::json!({ "stopped": true })); }
    }
    pub fn thrust_find(&self) -> bool {
        if !self.thrust_idle() || !self.toys.can_thrust() { return false; }
        *self.thrust_try.lock() = None; *self.thrust_tap.lock() = None;
        *self.thrust_find.lock() = Some((Instant::now(), -1));
        true
    }
    /// 1.183.0 – evenly at its start value or at its limit for at most 30 s, to tap along (never above the limit). The speed, or None = not now
    pub fn thrust_even(&self, fast: bool) -> Option<f64> {
        let t = self.toys.active_settings(); let level = if fast { t.thrust_top } else { t.thrust_from };
        if !self.thrust_idle() || !self.toys.can_thrust() || !(level > 0.0) || level > t.thrust_top { return None; }
        *self.thrust_try.lock() = None; *self.thrust_find.lock() = None;
        *self.thrust_tap.lock() = Some((Instant::now() + Duration::from_secs(30), level));
        Some(level)
    }
    /// "It thrusts now": the speed of the push that was felt. Pressed right at the start of a push, the one before is meant
    pub fn thrust_felt(&self) -> Option<f64> {
        let (since, _) = self.thrust_find.lock().take()?;
        self.toys.thrust(None);
        let v = find_felt(since.elapsed().as_millis() as i64);
        self.toys.log("info", format!("the thrusting starts at {} %", (v * 100.0).round()));
        Some(v)
    }
    /// 1.179.0 – Settings › Toys › *Try it*: only the thrusting motor, for a few seconds, and only while nothing else plays
    pub fn thrust_try(&self) -> bool {
        if !self.thrust_idle() || !self.toys.can_thrust() { return false; }
        self.thrust_quit();
        *self.thrust_try.lock() = Some(Instant::now() + Duration::from_secs(6));
        true
    }

    fn tick_round(&self) {
        self.ticks.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.set_phase(0);
        // (1.128.0, TODO 173) the loop is alive: what the toy does may hold a moment longer; if the guard let it run out, send it again
        self.toys.renew();
        if self.toys.lease_dropped() { self.out.lock().last_vibe = -1.0; }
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
            o.script_end = None;
            drop(o);
            self.vibe_stop_if("shape");   // (a try never goes on by itself when a toy comes back)
            *self.settle.lock() = None;
            self.no_toy.store(true, std::sync::atomic::Ordering::Relaxed);
            return;
        };
        // 1.9.0: steamyvibe works without a toy (a preview in the window, also by a trigger or with sound mode). A toy that
        // connects meanwhile must not start by itself: all of that stops, Start has to be pressed again.
        let switched = self.toys.switched();   // (B6)
        if self.no_toy.swap(false, std::sync::atomic::Ordering::Relaxed) || switched {
            self.gap_yield.store(false, std::sync::atomic::Ordering::SeqCst);   // (B3)
            *self.manual.lock() = None;
            *self.pulse_until.lock() = None;
            self.audio.stop();
            if self.live.lock().toy_gone() { let _ = self.app.emit("finish-over", serde_json::json!({ "why": "toy" })); }   // (F2)
            self.emit_vibe();
            // 1.19.0 (user: "wait for Play"): a script that plays already doesn't start the toy either. The video goes on
            let waits = self.player.lock().as_mut().is_some_and(|p| { p.waits = p.playing && !p.edit; p.waits });
            if waits { let _ = self.app.emit("toy-waits", ()); }
        }
        let now = Instant::now();

        // 0. The sync test owns the toy while it runs.
        self.set_phase(1);
        if self.tick_calib(kind, now) {
            *self.settle.lock() = None;
            return;
        }
        // steamyedit records live: the toy follows the mouse (edit_live) – nothing else sends meanwhile
        if self.live_until.lock().map(|u| u > now).unwrap_or(false) {
            *self.settle.lock() = None;
            return;
        }

        // 1. A playing script owns the toy – also while sound mode still listens (before 0.16.3 sound mode won:
        //    a stroker followed the video's beats to the ends of its range instead of the script's line).
        let (script_active, waits) = self.player.lock().as_ref().map(|p| (p.playing, p.waits)).unwrap_or((false, false));
        // (1.137.0) a quiet part filled with a pattern: the script stays quiet there and the "gap" pattern plays (vibrators only)
        let script_active = script_active && !(!waits && kind == Kind::Vibrate && self.gap_yield.load(std::sync::atomic::Ordering::SeqCst) && self.manual.lock().as_ref().is_some_and(|m| m.source == "gap"));
        // 1.41.0 the live controls: Finish owns the toy while it's held (full, inside the toy's limits); Rest keeps patterns and
        // sound mode quiet (a script calms down by itself and comes back softly)
        let (rest, finish) = {
            let mut l = self.live.lock();
            if l.finish.is_some_and(|t| now.duration_since(t) > FINISH_MAX) { l.finish = None; drop(l); let _ = self.app.emit("finish-over", ()); l = self.live.lock(); }
            (l.rest, l.finish.is_some())
        };
        let busy = script_active || finish || self.manual.lock().is_some() || self.audio.live().running || self.pulse_until.lock().is_some();
        self.stop_retry(busy, now);
        if finish && !rest {
            if let Some(s) = self.settle.lock().as_mut() { s.again(); }   // (afterwards on to the safe spot, from where it is then)
            match kind {
                Kind::Vibrate => { let ts = self.toys.active_settings(); if script_active { *self.thrust_want.lock() = Some(1.0); } self.send_vibe(ts.max_vibe, "finish", now); }
                Kind::Stroke => self.tick_pattern_stroke(1.0, "finish", now),
            }
            return;
        }
        // 1.92.0: a stroker on its way to the safe spot – a script waits until it's there, a pattern or sound mode takes over
        if kind == Kind::Stroke && !(script_active && waits) {
            if busy && !script_active && !rest { *self.settle.lock() = None; }
            else if self.tick_settle(now, script_active) {
                let pos = self.out.lock().stroke_pos;
                self.emit_output(pos / 100.0, "stroke", if script_active { "script" } else { "" }, now);
                return;
            }
        }
        if rest && !script_active {
            if kind == Kind::Vibrate { self.send_vibe(0.0, "rest", now); }
            return;
        }
        if script_active && waits {
            if kind == Kind::Vibrate { self.send_vibe(0.0, "waits", now); }
            return;
        }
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
        if kind == Kind::Stroke { self.vibe_stop_if("shape"); }   // (a drawn shape is for vibrators)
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
                    .max(dist / crate::strokes::guard_speed(t.speed_limit) * 1000.0);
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
        let val = if t.invert { 100.0 - val } else { val };   // (1.72.0: this toy's "Invert the stroke", inside its range)
        let full = t.stroke_min + (t.stroke_max - t.stroke_min) * val / 100.0;
        let target = mid + (full - mid) * ramp;
        let dist = (target - o.stroke_pos).abs();
        if must_wait(&o, now, target) {
            let p = o.stroke_pos;
            drop(o);
            self.emit_output(p / 100.0, "stroke", &m.source, now);
            return;
        }
        let dur = arrive_in.max(60.0).max(dist / crate::strokes::guard_speed(t.speed_limit) * 1000.0);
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
    /// (bug hunt F54) `fresh` = a new recording (or a tap) starts here. After Stop, or after the toy went, nothing is sent
    /// until then: before, the next mouse move drove the toy again right after Stop.
    pub fn live(&self, pos: f64, fresh: bool) {
        if !live_may_send(&self.live_off, fresh) { return; }
        let now = Instant::now();
        *self.live_until.lock() = Some(now + Duration::from_millis(400));
        let ts = self.toys.active_settings();
        let params = self.player.lock().as_ref().map(|p| p.params.clone()).unwrap_or_default();
        match self.toys.active_kind() {
            Some(Kind::Stroke) => {
                let target = Self::map_pos(&ts, pos.clamp(0.0, 100.0), &params);
                { let mut o = self.out.lock(); o.stroke_pos = target; o.script_end = None; }
                self.toys.stroke(target / 100.0, 90);
            }
            Some(Kind::Vibrate) => self.send_vibe((pos / 100.0).clamp(0.0, 1.0).min(ts.max_vibe), "live", now),
            None => {}
        }
    }

    fn send_vibe(&self, v: f64, src: &str, now: Instant) { self.send_vibe_by(v, src, now, self.send_limits()) }
    fn send_vibe_by(&self, v: f64, src: &str, now: Instant, lim: SendLimits) {
        crate::toy::quick_dots(lim.gap == SendLimits::DOTS.gap);
        let next = next_vibe(&mut self.out.lock(), v, now, &lim);
        if let Some(want) = next { if !self.toys.vibrate(want) { self.out.lock().last_vibe = -1.0; } }   // (B2: not taken = not sent)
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
        let min_dur = dist / crate::strokes::guard_speed(t.speed_limit) * 1000.0;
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
        let dots;
        let v = {
            let mut g = self.player.lock();
            let Some(p) = g.as_mut() else { return };
            let t = Self::wrap(p, Self::script_time(p, lat) + self.send_limits().lookahead_ms - SOONER_MS - self.toys.link_shift());
            let sc = p.ring.as_ref().unwrap_or(&p.script);
            let Some(first) = sc.actions.first().map(|a| a.0) else { return };   // (bug hunt F27: an empty script would have crashed the 10 ms loop)
            let last = sc.duration_ms();
            dots = p.params.every_hit && near_dots(&sc.actions, t);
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
                let mut pos = if p.params.full_hits && !p.params.invert { sc.hit_at(t) } else { sc.pos_at(t) };
                if p.params.fill_range { pos = fill(pos, p.range); }
                let pos = pos / 100.0;
                let line = if p.params.invert { 1.0 - pos } else { pos };
                match p.params.follow.as_str() { "speed" => speed, "both" => line.max(speed), _ => line }
            };
            // full hits: a vibrator's motor needs about a tenth of a second to spin up – a peak that is gone before that
            // was never felt at its height (Pro's vibe scripts: full strength felt 6 % of the time, steamyvibe's Wave 30 %)
            let raw = if p.params.full_hits && p.params.follow != "speed" { hit_hold(&mut p.hit, raw, t, hit_fall(&p.params.hit_style)) } else { p.hit = (raw, t, t); raw };
            // 1.121.0 Bump width: a bump keeps its top longer, bumps that touch melt into one (after the kept hit, as before)
            let raw = match (p.params.follow.as_str(), p.params.invert, sc.bump_high(t, p.params.bump_width)) {
                ("line", false, Some(top)) => raw.max((if p.params.fill_range { fill(top, p.range) } else { top }) / 100.0),
                _ => raw,
            };
            let raw = match (p.params.follow.as_str(), p.params.invert, sc.bump_low(t, p.params.bump_width)) {
                ("line", false, Some(v)) => raw.min((if p.params.fill_range { fill(v, p.range) } else { v }) / 100.0),
                _ => raw,
            };
            let raw = if ts.first_full && !p.params.invert && p.params.follow != "speed" { sc.first_full(t).map_or(raw, |v| raw.max((if p.params.fill_range { fill(v, p.range) } else { v }) / 100.0)) } else { raw };
            let moving = raw > 0.0 || (t >= first && t <= last && !(p.params.skip_holds && sc.in_hold(t, p.params.hold_secs.max(0.5) * 1000.0)));
            // Quiet below: low parts of the line are off, not a low hum (low steps already feel strong)
            let raw = quiet_cut(raw, p.params.quiet_below);
            let curved = match p.params.curve.as_str() {
                "soft" => raw.powf(1.6),
                "punchy" => raw.powf(0.55),
                _ => raw,
            };
            let curved = contrast_split(curved, with_old(p.params.lows, p.params.contrast), with_old(p.params.peaks, p.params.contrast));   // (1.66.0)
            let mut target = curved * p.params.strength * gain_vibe(self.live.lock().gain);   // (1.41.0 intensity)
            // Pulse when strong: above ~55 % the vibration throbs about 4 times a second
            if p.params.pulse > 0.0 && target > 0.55 {
                let ph = (t / 1000.0 * std::f64::consts::TAU * 4.0).sin();
                target *= 1.0 - p.params.pulse.clamp(0.0, 1.0) * 0.45 * (0.5 + 0.5 * ph);
            }
            // Always a little: while the script moves, never below this
            if moving && p.params.base_level > 0.0 { target = target.max(p.params.base_level.clamp(0.0, 0.3)); }
            // close call: down to a whisper, then back in · soft start: in from a whisper · the timer's end: out
            // (1.41.0: Rest and "I'm close" go to nothing, not a whisper)
            let calm = eased(&mut p.calm, &mut None, 0.0);
            let ease = calm * eased(&mut None, &mut p.soft, 0.06) * eased(&mut None, &mut p.jump, 0.15) * fade;
            target *= ease;
            // (1.179.0) the second motor goes with the parts of the script; Rest and "I'm close" end it at once
            if ts.thrust_on && calm > 0.02 { let x = drive_at(&p.drive, t) * ease * self.live.lock().gain.min(1.0); *self.thrust_want.lock() = Some(thrust_x(x, drive_at(&p.peaks, t), &ts)); }
            // smoothing: 0 = none, 1 = very smooth (per 10 ms tick)
            let alpha = 1.0 - p.params.smoothing.clamp(0.0, 0.97);
            let mut a = alpha.powf(1.5).max(0.02);
            // "The speed": a move is short – rise at once (or a fast move never reaches its height), fade smoothly
            if p.params.follow == "speed" && target > p.smoothed { a = (a * 6.0).min(1.0); }
            p.smoothed += (target - p.smoothed) * a;
            p.smoothed
        };
        let lim = self.send_limits();
        let lim = if dots && lim.gap == SendLimits::FAST.gap && crate::toy::quick_link() { SendLimits::DOTS } else { lim };
        self.send_vibe_by(v.min(cap).max(0.0), "script", now, lim);
    }

    fn tick_script_stroke(&self, now: Instant, fade: f64) {
        let ts = self.toys.active_settings();
        let (speed_cap, lat) = (ts.speed_limit, ts.latency_ms);
        // (1.92.0: the player's lock is held until the move is handed over: a Stop in the same moment comes after it, never before)
        let mut g = self.player.lock();
        let cmd = {
            let Some(p) = g.as_mut() else { return };
            if p.vib_only || !p.playing { return; }
            let limit = p.params.speed_limit.unwrap_or(speed_cap).min(speed_cap).max(0.05);
            let (lo, hi) = (Self::map_pos(&ts, 0.0, &p.params), Self::map_pos(&ts, 100.0, &p.params));
            // 1.75.0: the strokes fitted into what the guard lets this toy do now – its range, its limit, the video's speed, the
            // live window and intensity. A change fits them again.
            {
                let (cut, gain) = { let l = self.live.lock(); (l.cut, l.gain) };
                let span = (hi - lo).abs() / 100.0 * (1.0 - (cut.0 + cut.1) / 100.0).clamp(0.05, 1.0) * gain.max(1.0);
                let want = crate::strokes::script_speed(limit, span) / p.rate;
                if (want - p.fit_speed).abs() > want * 0.01 {
                    p.fit_speed = want;
                    p.shaped = stroke_script(&p.script, &p.params, want);
                    p.ring_shaped = ring_of(&p.shaped, p.loop_ms);
                    p.last_seg = None;
                }
            }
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
                // 1.41.0: the stroke window and intensity (around the strokes' own middle), inside the range
                let raw = Self::map_pos(&ts, p1, &p.params);
                let (cut, gain, mid) = { let mut l = self.live.lock(); let m = l.mid.map_or(raw, |m| m + (raw - m) * 0.25); l.mid = Some(m); (l.cut, l.gain, m) };
                let mut target = live_stroke(raw, lo, hi, cut, gain, mid);
                if ease < 1.0 {
                    let top = live_stroke(Self::map_pos(&ts, 100.0, &p.params), lo, hi, cut, 1.0, mid);
                    target = top - (top - target) * ease;
                }
                let mut dur = ((t1 - t) / p.rate).max(20.0);
                let o = self.out.lock();
                // after Play the strokes grow from the safe spot, and so does their speed
                if let Some(r) = p.ramp.as_mut() {
                    r.start.get_or_insert(now);
                    if r.over(now) { p.ramp = None; } else { (target, dur) = r.ease(now, spot_in(lo.min(hi), lo.max(hi), cut), o.stroke_pos, target, dur, limit); }
                }
                match script_move(&o, now, target) {
                    // (the last few ms of the stroke before: the next tick asks again)
                    ScriptMove::Wait => return,
                    ScriptMove::Stay => { p.last_seg = Some(i); None }
                    ScriptMove::Go => { p.last_seg = Some(i); Some((target, dur, limit)) }
                }
            }
        };
        if let Some((target, dur, limit)) = cmd {
            let dur = note_script_move(&mut self.out.lock(), now, target, dur, limit);
            self.toys.stroke(target / 100.0, dur as u32);
            drop(g);
            self.emit_output(target / 100.0, "stroke", "script", now);
        }
    }

    fn emit_output(&self, v: f64, kind: &str, src: &str, now: Instant) {
        let mut o = self.out.lock();
        if o.last_emit.map(|t| now.duration_since(t) < Duration::from_millis(60)).unwrap_or(false) {
            return;
        }
        o.last_emit = Some(now);
        let ms = o.move_end.map_or(0.0, |e| e.saturating_duration_since(now).as_secs_f64() * 1000.0);
        drop(o);
        let _ = self.app.emit("output", OutputEvent { v, kind: kind.into(), source: src.into(), ms });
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
/// (1.210.0, TODO 328, the user: "What if i want the same but the other way around?") below 0 it cuts the top: -0.1 = nothing over 90 %
pub fn quiet_cut(raw: f64, q: f64) -> f64 {
    if q > 0.0 && raw < q.min(0.5) { 0.0 } else if q < 0.0 { raw.min(1.0 + q.max(-0.5)) } else { raw }
}

#[cfg(test)]
mod hit_start_sim {
    use super::*;
    /// 1.146.3 (the user: "it somehow starts too soft for each bump") – scripts through the sending, tick by tick: when does each hit's full
    /// strength go out, and does a weaker command go first? `cargo test --lib -- --ignored --nocapture hit_starts` with STEAMY_LINES = a
    /// folder of (steamy)scripts. On the user's four newest Beats (1,975 hits): full strength from the first command, about 10 ms early.
    pub(super) fn starts(sc: &Funscript, lim: &SendLimits) -> (Vec<f64>, usize, usize) {
        let t0 = Instant::now();
        let mut o = Out::default();
        let mut st = (0.0, 0.0, f64::NEG_INFINITY);
        let mut sent: Vec<(f64, f64)> = vec![];
        let end = sc.duration_ms();
        let mut t = sc.actions[0].0;
        while t <= end {
            let raw = sc.hit_at(t) / 100.0;
            let kept = hit_hold(&mut st, raw, t, hit_fall("punchy"));
            if let Some(w) = next_vibe(&mut o, kept, t0 + Duration::from_secs_f64(t / 1000.0), lim) { sent.push((t, w)); }
            t += 10.0;
        }
        // every drawn hit: a jump up of 25 or more within 25 ms, to a top of 40 or more
        let a = &sc.actions;
        let (mut late, mut soft, mut n) = (vec![], 0, 0);
        for i in 1..a.len() {
            let (tt, top) = a[i];
            if top < 40.0 || top - a[i - 1].1 < 25.0 || tt - a[i - 1].0 > 25.0 { continue; }
            n += 1;
            let full = (top / 100.0 * 20.0).round() / 20.0 - 0.051;
            let Some(f) = sent.iter().find(|x| x.0 >= tt - 30.0 && x.1 >= full) else { continue };
            late.push(f.0 - tt);
            if sent.iter().any(|x| x.0 >= tt - 30.0 && x.0 < f.0 && x.1 > 0.0 && x.1 < full) { soft += 1; }
        }
        (late, soft, n)
    }
    #[test]
    #[ignore]
    fn hit_starts() {
        let dir = std::env::var("STEAMY_LINES").expect("STEAMY_LINES");
        for e in std::fs::read_dir(dir).unwrap() {
            let p = e.unwrap().path();
            let j: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
            let acts: Vec<(f64, f64)> = j["actions"].as_array().unwrap().iter().map(|x| (x["at"].as_f64().unwrap(), x["pos"].as_f64().unwrap())).collect();
            let sc = Funscript::from_actions(acts);
            for (name, lim) in [("safe", SendLimits::SAFE), ("fast", SendLimits::FAST)] {
                let (mut late, soft, n) = starts(&sc, &lim);
                late.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let q = |f: f64| late.get(((late.len() as f64 - 1.0) * f) as usize).copied().unwrap_or(f64::NAN);
                let over = late.iter().filter(|x| **x >= 30.0).count();
                println!("{} {name}: {n} hits, full strength late by median {:.0} ms, 90 % {:.0}, worst {:.0}; 30 ms or more late {:.0} %; a weaker command first {:.0} %",
                    p.file_name().unwrap().to_string_lossy(), q(0.5), q(0.9), q(1.0), 100.0 * over as f64 / n.max(1) as f64, 100.0 * soft as f64 / n.max(1) as f64);
            }
        }
    }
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

/// `speed` (1.75.0): the fastest this toy may go with this script (units a second, strokes::script_speed) – the strokes are fitted
/// into it, so they land on their moments; 0 = not known yet
fn stroke_script(script: &Funscript, params: &VideoSettings, speed: f64) -> Funscript {
    let shape = params.stroke_shape.as_str();
    let range = pos_range(script);
    let src: Vec<(f64, f64)> = if params.fill_range { script.actions.iter().map(|&(t, p)| (t, fill(p, range))).collect() } else { script.actions.clone() };
    let mut thin = stroker_points_with(&src, params.min_move.clamp(2.0, 30.0));
    let deep = params.every_hit;   // (1.192.1: Hero, every hit all the way in)
    if speed > 0.0 { thin = if deep { crate::strokes::fit_deep(&thin, speed) } else { crate::strokes::fit(&thin, speed, crate::strokes::EARLY_MS) }; }
    if shape == "round" || shape == "peak" {
        let s = shape_points(&thin, shape);   // (its middle is faster than the straight stroke)
        Funscript::from_actions(if speed <= 0.0 { s } else if deep { crate::strokes::fit_deep(&s, speed) } else { crate::strokes::fit(&s, speed, 0.0) })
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
mod drive_tests {
    use super::*;
    fn script(parts: &[(f64, f64, f64)]) -> Funscript {   // (seconds, a hit every … ms, how high)
        let (mut a, mut t) = (vec![(0.0, 0.0)], 0.0);
        for &(s, every, high) in parts { let end = t + s * 1000.0; while t < end { a.push((t + 20.0, high)); a.push((t + every * 0.6, 0.0)); t += every; } }
        Funscript { actions: a, holds: vec![], bumps: Default::default() }
    }
    #[test]
    fn it_follows_the_parts_not_the_beats() {
        let s = script(&[(20.0, 1000.0, 25.0), (20.0, 500.0, 100.0), (20.0, 1000.0, 5.0)]);
        for by in [true, false] {
            let d = drive_of(&s, by);
            let (calm, drop, end) = (drive_at(&d, 10_000.0), drive_at(&d, 30_000.0), drive_at(&d, 52_000.0));
            assert!(drop > 0.9 && calm < 0.5 && end == 0.0, "{by}: {calm} {drop} {end}");
            let wob = (260..340).map(|k| drive_at(&d, k as f64 * 100.0)).fold((1.0f64, 0.0f64), |m, x| (m.0.min(x), m.1.max(x)));
            assert!(wob.1 - wob.0 < 0.1, "{by}: it shakes with the beats {wob:?}");
            assert!(d.iter().all(|x| (0.0..=1.0).contains(x)));
            assert_eq!((drive_at(&d, -500.0), drive_at(&d, 9e9), drive_at(&d, f64::NAN)), (0.0, 0.0, 0.0));
        }
    }
    #[test]
    fn a_script_with_hardly_anything_stays_small() {
        let d = drive_of(&script(&[(30.0, 1000.0, 8.0)]), true);
        assert!(d.iter().all(|x| *x < 0.3), "{d:?}");
        assert!(drive_of(&Funscript { actions: vec![], holds: vec![], bumps: Default::default() }, true).is_empty());
        // 1.183.0: one thrust per peak. Off, not measured or no start value: exactly what it was, to the last bit
        let beat = |hz: f64, secs: f64| { let n = (hz * secs) as usize; Funscript { actions: (0..n * 2).map(|i| (i as f64 * 500.0 / hz, if i % 2 == 1 { 80.0 } else { 5.0 })).collect(), holds: vec![], bumps: Default::default() } };
        for hz in [0.5, 1.0, 2.0, 3.5] { let p = peaks_of(&beat(hz, 40.0)); assert!((5..30).all(|k| (p[k] - hz).abs() < 0.02), "{hz}: {p:?}"); }
        assert!(peaks_of(&Funscript { actions: vec![(0.0, 50.0), (9000.0, 60.0), (20000.0, 50.0)], holds: vec![], bumps: Default::default() }).iter().all(|x| *x == 0.0), "a gentle wave has no peaks");
        let on = crate::store::ToySettings { thrust_from: 0.3, thrust_top: 0.6, thrust_peaks: true, thrust_cal: [0.3, 1.0, 0.6, 2.5], ..Default::default() };
        let not = [crate::store::ToySettings { thrust_peaks: false, ..on.clone() }, crate::store::ToySettings { thrust_cal: [0.0; 4], ..on.clone() }, crate::store::ToySettings { thrust_from: 0.0, ..on.clone() }, crate::store::ToySettings { thrust_cal: [0.3, 2.0, 0.6, 1.0], ..on.clone() }, crate::store::ToySettings { thrust_cal: [f64::NAN; 4], ..on.clone() }];
        for i in 0..=100 { for r in 0..60 { let (x, r) = (i as f64 / 100.0, r as f64 / 10.0);
            for t in &not { assert_eq!(thrust_x(x, r, t).to_bits(), x.to_bits()); }
            let y = thrust_x(x, r, &on); assert!((0.0..=1.0).contains(&y)); if x < crate::toy::THRUST_GO || r == 0.0 { assert_eq!(y.to_bits(), x.to_bits(), "resting stays as it is"); } else { assert!(y >= crate::toy::THRUST_GO, "it never stops on its own"); } } }
        let speed = |r: f64| { let y = thrust_x(0.5, r, &on); 0.3 + 0.3 * (y - crate::toy::THRUST_HOLD) / (1.0 - crate::toy::THRUST_HOLD) }; let does = |r: f64| 1.0 + (speed(r) - 0.3) * 5.0;
        for r in [1.2, 1.75, 2.5] { assert!((does(r) - r).abs() < 0.01, "{r} peaks a second: {}", does(r)); }
        assert!((does(4.0) - 2.0).abs() < 0.01, "too quick: every second peak"); assert!(does(0.4) < 1.1, "slower than it can: its start value");
        // 1.182.0: which push was felt
        assert_eq!((find_felt(100), find_felt(1000), find_felt(2200), find_felt(2600), find_felt(4100)), (0.10, 0.10, 0.10, 0.15, 0.15));
        assert_eq!((find_level(0), find_level(12), find_level(40)), (0.10, 0.70, 0.70));
    }
}

#[cfg(test)]
mod loop_tests {
    use super::*;
    fn player(loop_ms: f64) -> Player {
        let script = Funscript::from_actions(vec![(20.0, 0.0), (500.0, 100.0), (980.0, 0.0)]);
        let mut p = Player { drive: vec![], peaks: vec![], speed_ref: 1.0, range: (0.0, 100.0), shaped: script.clone(), raw: script.clone(), script, playing: true, halted: false, media_ms: 0.0, synced_at: Instant::now(),
                 rate: 1.0, params: VideoSettings::default(), loop_ms, ring: None, ring_shaped: None, last_seg: None, smoothed: 0.0, hit: (0.0, 0.0, f64::NEG_INFINITY), calm: None, soft: None, jump: None, jump_due: false, ramp: None, fresh: true, soft_len: 0.0, edit: false, vib_only: false, waits: false, fit_speed: 0.0 };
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
    /// 1.191.0: the motor (80 ms) gets the first hit after a break as high as a long one, the others stay as drawn
    #[test]
    fn the_first_hit_after_a_break_is_full() {
        let beats: Vec<f64> = [1000.0, 1500.0, 2000.0, 12_000.0, 12_500.0].to_vec();
        for shape in [0u8, 4] {
            let sc = super::Funscript::from_actions(crate::autoscript::hero_line(&beats, &crate::autoscript::AutoParams { hero_shape: shape, hero_width: 40.0, ..Default::default() }));
            let felt = |on: bool, b: f64| { let (mut m, mut best, mut t) = (0.0f64, 0.0f64, b - 400.0); while t < b + 200.0 { let v = sc.pos_at(t).max(if on { sc.first_full(t).unwrap_or(0.0) } else { 0.0 }); m += (v - m) * 10.0 / 80.0; best = best.max(m); t += 10.0; } best };
            assert!(felt(false, 12_000.0) < 70.0 && felt(true, 12_000.0) > 80.0, "shape {shape}: {} → {}", felt(false, 12_000.0), felt(true, 12_000.0));
            assert!(felt(true, 1000.0) > 80.0 , "the very first one");
            assert_eq!(felt(true, 12_500.0), felt(false, 12_500.0), "the next one as drawn"); assert_eq!(felt(true, 2000.0), felt(false, 2000.0));
            assert_eq!(sc.first_full(11_890.0), None, "never more than {} ms early", super::FIRST_LEAD); assert_eq!(sc.first_full(11_915.0), Some(90.0));
        }
        // a slow swell out of silence is no hit
        assert_eq!(super::Funscript::from_actions(vec![(0.0, 0.0), (5000.0, 0.0), (6000.0, 100.0), (7000.0, 0.0)]).first_full(5950.0), None);
    }
    #[test]
    fn full_hits_keep_a_short_peak_long_enough() {
        // a 100 % hit for 40 ms between 20 % parts: kept 150 ms, then down to the line within 0.2 s
        let mut st = (0.0, 0.0, f64::NEG_INFINITY);
        let line = |t: f64| if (100.0..140.0).contains(&t) { 1.0 } else { 0.2 };
        let at = |st: &mut (f64, f64, f64), upto: f64| { let mut v = 0.0; let mut t = 0.0; while t <= upto { v = super::hit_hold(st, line(t), t, super::HIT_FALL_PER_MS); t += 10.0; } v };
        assert!((at(&mut st, 230.0) - 1.0).abs() < 1e-9, "still up 100 ms after the hit ended");
        let mut st = (0.0, 0.0, f64::NEG_INFINITY);
        let v = at(&mut st, 340.0);
        assert!(v < 1.0 && v > 0.2, "{v}");
        let mut st = (0.0, 0.0, f64::NEG_INFINITY);
        assert!((at(&mut st, 600.0) - 0.2).abs() < 1e-9, "back on the line");
        // a seek starts over at once
        let mut st = (1.0, 5000.0, 5000.0);
        assert_eq!(super::hit_hold(&mut st, 0.1, 100.0, super::HIT_FALL_PER_MS), 0.1);
        // rising follows the line at once
        let mut st = (0.3, 0.0, 0.0);
        assert_eq!(super::hit_hold(&mut st, 0.9, 10.0, super::HIT_FALL_PER_MS), 0.9);
        // Punchy: kept just as long, but back on the line 0.1 s after the keep ends (Smooth is still on its way down)
        let p = |upto: f64, fall: f64| { let mut st = (0.0, 0.0, f64::NEG_INFINITY); let mut v = 0.0; let mut t = 0.0; while t <= upto { v = super::hit_hold(&mut st, line(t), t, fall); t += 10.0; } v };
        assert!((p(230.0, super::hit_fall("punchy")) - 1.0).abs() < 1e-9);
        assert!((p(380.0, super::hit_fall("punchy")) - 0.2).abs() < 1e-9);
        assert!(p(380.0, super::hit_fall("smooth")) > 0.4);
        assert_eq!(super::hit_fall("anything else"), super::HIT_FALL_PUNCHY);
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
        // (1.210.0) the other way round: the top is cut
        assert_eq!((quiet_cut(1.0, -0.1), quiet_cut(0.5, -0.1), quiet_cut(1.0, -0.9)), (0.9, 0.5, 0.5));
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
    /// new bug 5: a crashed loop is told once, one that ends or is ended isn't
    #[test]
    fn a_crashed_loop_is_told_once() {
        use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
        let told = std::sync::Arc::new(AtomicUsize::new(0));
        let tell = || { let t = told.clone(); move || async move { t.fetch_add(1, SeqCst); } };
        tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().unwrap().block_on(async {
            super::after_a_crash(tokio::spawn(async {}), tell()).await;
            let w = tokio::spawn(std::future::pending::<()>()); w.abort(); super::after_a_crash(w, tell()).await;
            assert_eq!(told.load(SeqCst), 0);
            super::after_a_crash(tokio::spawn(async { for n in 0.. { tokio::task::yield_now().await; if n == 5 { panic!("made up"); } } }), tell()).await;
            assert_eq!(told.load(SeqCst), 1);
        });
    }
    use super::*;

    /// bug hunt F12: a script for another video than the open one is turned away; a caller without a key is let through
    #[test]
    fn a_script_for_another_video_is_turned_away() {
        assert!(still_open("file:a", Some("file:a")));
        assert!(!still_open("file:b", Some("file:a")), "clip A's late line must not land under clip B");
        assert!(!still_open("", Some("file:a")), "nothing open: nothing to give it to");
        assert!(still_open("file:b", None));
    }

    /// bug hunt F55: a stop key is a stop key with or without Ctrl / Alt / Shift; "Esc Esc" is not a single key
    #[test]
    fn a_stop_key_is_known_by_its_key() {
        let keys = vec!["Pause".to_string(), "Esc Esc".to_string()];
        assert!(is_stop_key(&keys, "Pause", "Pause"));
        assert!(is_stop_key(&keys, "Ctrl+Pause", "Pause"));
        assert!(!is_stop_key(&keys, "Esc", "Esc"), "one Esc alone stops nothing");
        assert!(!is_stop_key(&keys, "A", "A"));
    }

    /// bug hunt F1: a toy that connected mid-video waits for Play – the quiet-part pattern must wait with it
    #[test]
    fn the_gap_pattern_waits_for_play() {
        assert!(gap_may_start(true, false, false));
        assert!(!gap_may_start(true, true, false), "the toy waits for Play");
        assert!(!gap_may_start(true, false, true), "after Stop or the timer");
        assert!(!gap_may_start(false, false, false));
    }

    /// bug hunt F2: a Finish (and a Rest) held when the toy drops is gone when it comes back
    #[test]
    fn a_held_finish_ends_with_the_toy() {
        let mut l = LiveCtl { finish: Some(Instant::now()), rest: true, ..Default::default() };
        assert!(l.toy_gone());
        assert!(l.finish.is_none() && !l.rest);
        assert!(!l.toy_gone(), "nothing was held: no news for the window");
    }

    /// bug hunt F54: after Stop the mouse doesn't drive the toy until a new recording starts
    #[test]
    fn live_stays_off_after_stop_until_a_fresh_start() {
        let off = std::sync::atomic::AtomicBool::new(false);
        assert!(live_may_send(&off, false));
        off.store(true, std::sync::atomic::Ordering::SeqCst);   // Stop
        assert!(!live_may_send(&off, false), "a mouse move right after Stop");
        assert!(!live_may_send(&off, false));
        assert!(live_may_send(&off, true), "● Record pressed again");
        assert!(live_may_send(&off, false));
    }

    fn script() -> Funscript {
        Funscript::from_actions(vec![(0.0, 0.0), (500.0, 100.0), (1000.0, 0.0), (6000.0, 0.0)])
    }

    /// 1.72.0 – "Invert the stroke" in a stroker's profile: a mirror inside the toy's own range, never outside it;
    /// a video's own Invert on top of it flips back
    #[test]
    fn the_toys_invert_mirrors_inside_its_range() {
        let mut t = crate::store::ToySettings { stroke_min: 12.0, stroke_max: 85.0, ..Default::default() };
        let (plain, inv) = (VideoSettings::default(), VideoSettings { invert: true, ..Default::default() });
        let at = |t: &crate::store::ToySettings, p: f64, v: &VideoSettings| Engine::map_pos(t, p, v);
        assert_eq!((at(&t, 0.0, &plain), at(&t, 100.0, &plain)), (12.0, 85.0));
        t.invert = true;
        assert_eq!((at(&t, 0.0, &plain), at(&t, 100.0, &plain)), (85.0, 12.0));
        assert_eq!((at(&t, 0.0, &inv), at(&t, 100.0, &inv)), (12.0, 85.0));
        for p in [0.0, 13.0, 50.0, 99.0, 100.0] { let x = at(&t, p, &plain); assert!((12.0..=85.0).contains(&x), "{p} → {x}"); }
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
        let s = f.strip(12, f.duration_ms(), false, false); let s = s.split(':').next().unwrap();
        assert_eq!(s.len(), 12);
        assert!(s.starts_with(|c: char| c != '0'));
        assert!(s.contains('0'), "the pause shows as still: {s}");
    }

    /// (1.211.0, TODO 334) shorter hits: the top stays where it is, the rest is over sooner, a very short one keeps its 60 ms
    #[test]
    fn a_hit_gets_shorter_too() {
        let s = Funscript::from_actions(vec![(0.0, 0.0), (100.0, 90.0), (500.0, 0.0), (1000.0, 0.0), (1100.0, 90.0), (1140.0, 0.0), (2000.0, 0.0)]);
        assert!(s.bump_low(300.0, 0.0).is_none() && s.bump_low(300.0, 0.5).is_none() && s.bump_high(300.0, -1.0).is_none() && s.bump_low(60.0, -1.0).is_none());
        let on = |w: f64| (0..1000).filter(|t| s.pos_at(*t as f64).min(s.bump_low(*t as f64, w).unwrap_or(100.0)) > 10.0).count();
        assert!(on(-0.5) < on(0.0) && on(-1.0) < on(-0.5) && on(-1.0) > 60, "{} {} {}", on(0.0), on(-0.5), on(-1.0));
        assert!((s.bump_low(100.0, -1.0).unwrap() - 90.0).abs() < 0.1 && s.bump_low(400.0, -1.0) == Some(0.0));
        assert!((1100..1140).all(|t| (s.bump_low(t as f64, -1.0).unwrap() - s.pos_at(t as f64)).abs() < 0.1), "40 ms stays as it is");
    }

    /// `STEAMY_STRIPS=<folder>`: every funscript in it, its strip as the library gets it (compared with the window's sums by hand)
    #[test]
    #[ignore]
    fn strips_of_a_folder() {
        for f in std::fs::read_dir(std::env::var("STEAMY_STRIPS").unwrap()).unwrap().flatten() {
            let p = f.path(); if p.extension().is_none_or(|e| e != "funscript" && e != "steamyscript") { continue; }
            if let Ok(s) = Funscript::load(p.to_str().unwrap()) { println!("STRIP\t{}\t{}\t{}", p.file_name().unwrap().to_string_lossy(), s.duration_ms(), s.strip(192, s.duration_ms(), p.to_string_lossy().contains("vib"), crate::autoscript::way_of_path(&p.to_string_lossy()) == "hero")); }
        }
    }

    /// (1.215.0, TODO 351) nothing for more than 2 s is a break and empty; the crazy part starts on its first hit; an even script has none
    #[test]
    fn breaks_and_crazy_parts() {
        let made = |f: &dyn Fn(f64) -> (f64, f64)| { let (mut a, mut t) = (vec![], 0.0); while t < 120_000.0 { let (gap, top) = f(t); if top > 0.0 { a.extend([(t, 0.0), (t + 10.0, top), (t + 110.0, top), (t + 120.0, 0.0)]); } t += gap; } Funscript::from_actions(a) };
        let wild = made(&|t| if (60_000.0..75_000.0).contains(&t) { (300.0, 100.0) } else if (52_000.0..60_000.0).contains(&t) { (1000.0, 0.0) } else { (1000.0, 40.0) });
        let (h, breaks, parts) = wild.heat_map(120_000.0, true);
        assert!(breaks.len() == 1 && (breaks[0].0 - 51_120.0).abs() < 1.0 && (breaks[0].1 - 60_000.0).abs() < 1.0, "{breaks:?}");
        assert!((parts[0].0 - 60_010.0).abs() < 1.0 && (72_000.0..79_500.0).contains(&parts[0].1), "{parts:?}");
        assert!(h[30] > 0.0 && h[30] < 0.5 && h[65] > 0.9 && h[55] == 0.0, "{h:?}");
        let s = wild.strip(192, 120_000.0, true, false); let (l, at) = s.split_once(':').unwrap();
        assert!(l.len() == 192 && at == "60010" && &l[84..94] == "0000000000" && &l[98..116] == "ffffffffffffffffff" && !l[..80].contains('0'), "{s}");
        let even = made(&|_| (500.0, 80.0)).heat_map(120_000.0, true); assert!(even.1.is_empty() && even.2.is_empty(), "{:?} {:?}", even.1, even.2);
        // Hero: the closer the dots, the more heat, however strong each one is
        let dots = made(&|t| if t >= 80_000.0 { (250.0, 30.0) } else if t >= 40_000.0 { (500.0, 100.0) } else { (1000.0, 100.0) });
        let (h, _, parts) = dots.dot_map(120_000.0, true);
        assert!((h[20] - 0.25).abs() < 0.02 && (h[60] - 0.5).abs() < 0.02 && h[100] > 0.98, "{h:?}");
        assert!(parts.len() == 1 && (79_000.0..82_000.0).contains(&parts[0].0), "{parts:?}");
        assert!(dots.strip(192, 120_000.0, true, true).ends_with(":d"));
        // a pause of 1.9 s isn't a break, one of 2.1 s is; the same for a stroker that stands still, wherever it stands
        for (vibe, at) in [(true, 0.0), (false, 50.0)] { for (gap, want) in [(1900.0, 0), (2100.0, 1)] {
            let f = Funscript::from_actions(vec![(0.0, 90.0), (500.0, at), (500.0 + gap, at), (1000.0 + gap, 90.0), (1200.0 + gap, 20.0)]);
            assert_eq!(f.breaks(1200.0 + gap, vibe).len(), want, "{vibe} {gap}");
        } }
        for a in [vec![], vec![(0.0, 0.0)], vec![(0.0, 0.0), (300.0, 100.0), (600.0, 0.0)]] { assert_eq!(Funscript::from_actions(a).strip(192, 9_000.0, true, true).split(':').next().unwrap().len(), 192); }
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
    }
}


#[cfg(test)]
mod speed_fit_tests {
    #[test]
    fn live_controls_stay_inside_the_range() {
        use super::{live_stroke, gain_vibe};
        // nothing changed: the same
        assert!((live_stroke(30.0, 10.0, 90.0, (0.0, 0.0), 1.0, 50.0) - 30.0).abs() < 1e-9);
        // a shorter window: inside it
        let t = live_stroke(90.0, 10.0, 90.0, (25.0, 25.0), 1.0, 50.0); assert!((t - 70.0).abs() < 1e-9, "{t}");
        // intensity 150 % never past the window's ends
        assert!(live_stroke(85.0, 10.0, 90.0, (0.0, 10.0), 1.5, 50.0) <= 82.0 + 1e-9);
        assert!(live_stroke(12.0, 10.0, 90.0, (0.0, 0.0), 1.5, 50.0) >= 10.0);
        // half intensity: half as long around the middle
        assert!((live_stroke(90.0, 10.0, 90.0, (0.0, 0.0), 0.5, 50.0) - 70.0).abs() < 1e-9);
        assert!(gain_vibe(0.5) < 0.5 && gain_vibe(1.0) == 1.0 && gain_vibe(9.0) == 1.5);
    }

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
            if let Some(want) = next_vibe(o, q, ms(at), &SendLimits::SAFE) { sent.push((at, want)); }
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
mod bump_tests {
    fn sc(pts: &[(f64, f64)]) -> super::Funscript { super::Funscript { actions: pts.to_vec(), holds: vec![], bumps: Default::default() } }
    #[test]
    fn a_bump_gets_wider_and_starts_on_time() {
        // a hit: up at 1000, top till 1100, down by 1200; the next at 2000; a third close one at 2350
        let s = sc(&[(0.0, 0.0), (1000.0, 0.0), (1010.0, 90.0), (1100.0, 90.0), (1200.0, 0.0), (2000.0, 0.0), (2010.0, 80.0), (2100.0, 80.0), (2200.0, 0.0), (2350.0, 0.0), (2360.0, 70.0), (2400.0, 70.0), (2500.0, 0.0), (3000.0, 0.0)]);
        assert_eq!(s.bump_high(1150.0, 0.0), None, "off = as written");
        assert_eq!(s.bump_high(1005.0, 1.0), None, "the rise stays on its beat");
        // 1.149.1: the top (1010–1100) and the fall (to 1200) are stretched, never held flat
        let v = |t, w| s.bump_high(t, w).unwrap_or(-1.0);
        assert_eq!(v(1150.0, 0.5), 90.0, "half: the top is longer");
        let (a, b, c) = (v(1300.0, 0.5), v(1350.0, 0.5), v(1400.0, 0.5));
        assert!(a > b && b > c && c > 0.0 && a < 90.0, "and it still falls like the line, only slower: {a} {b} {c}");
        assert_eq!(s.bump_high(1460.0, 0.5), None, "over by 1450 (190 + 250 ms)");
        assert!(v(1690.0, 1.0) < 5.0 && s.bump_high(1700.0, 1.0).is_none(), "full: 500 ms longer, down by 1700");
        // the second hit stretched 500 ms is still falling where the third rises (2350): no dip to nothing between them
        assert!(v(2350.0, 1.0) > 20.0, "melts into the third one: {}", v(2350.0, 1.0));
    }
    #[test]
    fn dents_on_the_way_up_and_on_top_dont_make_new_bumps() {
        // the user's picture: Pro's bump rises with a dent, has a dented top, then falls
        let s = sc(&[(0.0, 5.0), (1000.0, 5.0), (1100.0, 60.0), (1150.0, 52.0), (1250.0, 95.0), (1400.0, 85.0), (1550.0, 95.0), (1700.0, 88.0), (1900.0, 5.0), (3000.0, 5.0), (3100.0, 90.0), (3800.0, 5.0)]);
        assert_eq!(s.bump_high(1120.0, 1.0), None, "the dent on the way up isn't a top");
        let v = s.bump_high(1300.0, 0.5).unwrap_or(0.0);
        assert!(v > 85.0 && v < 95.0, "one bump for the dented one, its shape stretched: {v}");
    }
}

/// 1.66.0 Contrast split: the same S-curve around 40 %, but the part below (Lows) and the part above (Peaks) each with its own
/// strength. `contrast_split(x, c, c)` is `contrast(x, c)`. (contrastSplit in scriptview.js too)
/// 1.210.0 (TODO 328, the user: "I can increase the peaks but i cant decrease them"): below 0 the other way round. Peaks brings the strong parts
/// down (-1: nothing over 40 %), Lows lifts the weak ones; what's off stays off. 0 and more is exactly as before
pub fn contrast_split(x: f64, lows: f64, peaks: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    let p = 0.4;
    if x < p { if lows < 0.0 { p * (x / p).powf(1.0 / (1.0 + 3.0 * (-lows).min(1.0))) } else { contrast(x, lows) } }
    else if peaks < 0.0 { p + (x - p) * (1.0 + peaks.max(-1.0)) }
    else { contrast(x, peaks) }
}
/// an old Contrast counts for both halves until one of them is moved
fn with_old(v: f64, contrast: f64) -> f64 { if contrast > 0.0 { v.max(contrast) } else { v } }

#[cfg(test)]
mod contrast_tests {
    #[test]
    fn split_moves_only_its_own_half() {
        use super::{contrast, contrast_split};
        assert_eq!(contrast_split(0.3, 0.7, 0.7), contrast(0.3, 0.7));
        assert_eq!(contrast_split(0.8, 0.7, 0.7), contrast(0.8, 0.7));
        assert_eq!(contrast_split(0.8, 1.0, 0.0), 0.8, "Lows leaves the peaks alone");
        assert_eq!(contrast_split(0.2, 0.0, 1.0), 0.2, "Peaks leaves the lows alone");
        assert!(contrast_split(0.2, 1.0, 0.0) < 0.2 && contrast_split(0.8, 0.0, 1.0) > 0.8);
        // (1.210.0) below 0: peaks come down, lows come up, off stays off, no jump where they meet, stronger stays stronger
        assert!((contrast_split(1.0, 0.0, -0.5) - 0.7).abs() < 1e-9 && (contrast_split(1.0, 0.0, -1.0) - 0.4).abs() < 1e-9);
        assert!(contrast_split(0.1, -0.5, 0.0) > 0.1 && contrast_split(0.0, -1.0, -1.0) == 0.0 && contrast_split(0.8, -1.0, 0.0) == 0.8);
        for (l, p) in [(-1.0, -1.0), (-0.4, 0.6), (0.7, -0.3)] {
            let v: Vec<f64> = (0..=100).map(|i| contrast_split(i as f64 / 100.0, l, p)).collect();
            assert!(v.windows(2).all(|w| w[1] >= w[0] - 1e-9), "{l} {p}");
            assert!((contrast_split(0.3999, l, p) - contrast_split(0.4, l, p)).abs() < 0.001, "{l} {p}");
        }
    }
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
///
/// 1.216.0 (the user: "Let's try stronger wins"): of two that are too close the clearly stronger one stays (`THIN_MORE`
/// higher), not simply the first: a full hit 95 ms after a weak one was lost.
pub const THIN_MORE: f64 = 8.0;
pub fn half_time(a: &[(f64, f64)], max_rate: f64) -> Vec<(f64, f64)> {
    if max_rate <= 0.0 || a.len() < 5 { return a.to_vec(); }
    let min_gap = 850.0 / max_rate;
    // the peaks, with the lowest point before (since the last peak) and after (until the next)
    let peaks: Vec<usize> = (1..a.len() - 1).filter(|&i| a[i].1 > a[i - 1].1 && a[i].1 >= a[i + 1].1 && a[i].1 >= 15.0).collect();
    if peaks.len() < 3 { return a.to_vec(); }
    let low = |from: usize, to: usize| -> usize { (from..=to).min_by(|&x, &y| a[x].1.total_cmp(&a[y].1)).unwrap_or(from) };
    let mut hits: Vec<(f64, f64, usize, usize)> = Vec::new();   // its time, how high, the dip before, the dip after
    for (k, &pk) in peaks.iter().enumerate() {
        let before = low(if k == 0 { 0 } else { peaks[k - 1] }, pk);
        let after = low(pk, if k + 1 < peaks.len() { peaks[k + 1] } else { a.len() - 1 });
        if a[pk].1 - a[before].1.max(a[after].1) >= 12.0 { hits.push((a[pk].0, a[pk].1, before, after)); }   // (less is a wobble)
    }
    let mut kept: Vec<usize> = Vec::new();
    for (k, h) in hits.iter().enumerate() {
        let Some(&l) = kept.last() else { kept.push(k); continue };
        if h.0 - hits[l].0 >= min_gap { kept.push(k); continue; }
        if h.1 < hits[l].1 + THIN_MORE { continue; }
        // 1.216.0: the stronger one stays; between it and the one before there may be room for one again
        kept.pop();
        let from = kept.last().copied();
        let mut best: Option<usize> = None;
        for (i, x) in hits.iter().enumerate().take(k).skip(from.map_or(0, |f| f + 1)) {
            if from.is_none_or(|f| x.0 - hits[f].0 >= min_gap) && h.0 - x.0 >= min_gap && best.is_none_or(|b| x.1 > hits[b].1) { best = Some(i); }
        }
        kept.extend(best);
        kept.push(k);
    }
    let mut out = a.to_vec();
    for (k, h) in hits.iter().enumerate() {
        if kept.binary_search(&k).is_ok() { continue; }
        let floor = a[h.2].1.min(a[h.3].1);
        for x in out.iter_mut().take(h.3).skip(h.2 + 1) { x.1 = floor; }
    }
    out
}

/// 1.30.2 – how long a peak of the line stays up before it falls, and how fast it falls then (per ms, 0..1 scale: from
/// full to nothing in 0.2 s). Tuned on the user's PMVs with a motor model: felt full strength 6 % → 27 % of the time,
/// about 80 % of the ups and downs within half a second stay (scriptview.js `HIT_KEEP` draws the same).
pub const HIT_KEEP_MS: f64 = 150.0;
pub const HIT_FALL_PER_MS: f64 = 0.005;
/// 1.41.1 – Punchy (the default): the same 150 ms, then twice as fast down (full to nothing in 0.1 s). On 131 Pro vibe
/// scripts with the motor model: clear drops 16 -> 20 a minute, quiet-ish time 12 % -> 21 %, hits at full strength 57 % -> 38 %
/// (the user: "Punchy + Smooth choice"). Smooth = `HIT_FALL_PER_MS`.
pub const HIT_FALL_PUNCHY: f64 = 0.01;
pub fn hit_fall(style: &str) -> f64 { if style == "smooth" { HIT_FALL_PER_MS } else { HIT_FALL_PUNCHY } }

/// Full hits: the line's level with each peak kept `HIT_KEEP_MS`, then falling at `HIT_FALL_PER_MS` (never below the line
/// itself). A jump back or a gap (a seek) starts over. `st` = (peak, its time, the last time).
pub fn hit_hold(st: &mut (f64, f64, f64), raw: f64, t: f64, fall: f64) -> f64 {
    let (mut pk, mut pk_t, last) = *st;
    if t < last || t - last > 300.0 { pk = raw; pk_t = t; }
    if raw >= pk {
        pk = raw; pk_t = t;
    } else if t - pk_t > HIT_KEEP_MS {
        let from = last.max(pk_t + HIT_KEEP_MS);
        pk = (pk - fall * (t - from).max(0.0)).max(raw);
    }
    *st = (pk, pk_t, t);
    pk
}

/// the newest beat that has begun after `ms`
fn latest(ms: f64, period: f64) -> u64 { (ms / period).floor().max(0.0) as u64 }

/// 1.3.12 – the sync test on a stroker: the part of the range one move of `dur_ms` may cover without going past the
/// speed limit and the guard (strokes::guard_speed) – the whole range when it fits, else a shorter stroke around its middle
pub fn calib_span(lo: f64, hi: f64, speed_limit: f64, dur_ms: f64) -> (f64, f64) {
    let allowed = crate::strokes::guard_speed(speed_limit) * dur_ms / 1000.0;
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
        assert_eq!([-10.0, 0.0, 499.0, 500.0, 3200.0].map(|x| super::latest(x, 500.0)), [0, 0, 0, 1, 6]);   // after a 3 s hiccup: one beat, not six
        assert_eq!(super::calib_span(5.0, 95.0, 0.8, 500.0), (5.0, 95.0));   // 90 in 500 ms fits under 0.8
        let (lo, hi) = super::calib_span(5.0, 95.0, 0.2, 333.0);              // 120 bpm with a low limit: shorter
        assert!(hi - lo <= crate::strokes::guard_speed(0.2) * 0.333 + 1e-6 && lo >= 5.0 && hi <= 95.0 && ((lo + hi) / 2.0 - 50.0).abs() < 1e-9);
    }
}

#[cfg(test)]
mod half_time_tests {
    #[test]
    fn hero_plays_every_dot() {
        use super::{hero_dots, near_dots};
        // eight dots a second in a soft shape: all 20 stay, each with a real pause
        let mut a = vec![(0.0, 0.0)];
        for i in 0..20 { let t = 1000.0 + i as f64 * 122.0; a.extend([(t - 1.0, 0.0), (t, 100.0), (t + 50.0, 60.0), (t + 90.0, 0.0)]); }
        let tops = |a: &[(f64, f64)]| (1..a.len()).filter(|&i| a[i].1 >= 95.0 && a[i - 1].1 < 50.0).count();
        let h = hero_dots(&a);
        assert_eq!(tops(&h), 20); assert!(h.windows(2).all(|w| w[1].0 >= w[0].0), "in order");
        assert!(near_dots(&h, 1500.0) && !near_dots(&h, 200.0) && !near_dots(&h, 6000.0));
        // Beat and the speed test's limit: every second one, as before
        assert!(tops(&super::half_time(&a, 5.0)) <= 10);
        // dots with room keep their shape
        let far: Vec<(f64, f64)> = a.iter().map(|x| (x.0 * 2.0, x.1)).collect();
        assert_eq!(hero_dots(&far), far); assert!(!near_dots(&far, 3000.0));
        // nearer than two commands: every second one
        let close: Vec<(f64, f64)> = a.iter().map(|x| (x.0 * 0.6, x.1)).collect();
        assert_eq!(tops(&hero_dots(&close)), 10);
    }
    #[test]
    fn of_two_too_close_the_stronger_one_stays() {
        let line = |hits: &[(f64, f64)]| -> Vec<(f64, f64)> { let mut v = vec![(0.0, 0.0)]; for &(t, h) in hits { v.push((t - 30.0, 0.0)); v.push((t, h)); v.push((t + 30.0, 0.0)); } v };
        let left = |v: &[(f64, f64)]| -> Vec<(f64, f64)> { v.iter().copied().filter(|x| x.1 > 0.0).collect() };
        let r = 850.0 / 98.0;
        // a weak one, then the full one 95 ms later: the full one plays
        assert_eq!(left(&super::half_time(&line(&[(500.0, 60.0), (1000.0, 48.0), (1095.0, 100.0), (1500.0, 60.0)]), r)), vec![(500.0, 60.0), (1095.0, 100.0), (1500.0, 60.0)]);
        // the full one first: as always. Nearly the same: the first
        assert_eq!(left(&super::half_time(&line(&[(500.0, 60.0), (1000.0, 100.0), (1095.0, 48.0), (1500.0, 60.0)]), r)), vec![(500.0, 60.0), (1000.0, 100.0), (1500.0, 60.0)]);
        assert_eq!(left(&super::half_time(&line(&[(500.0, 60.0), (1000.0, 90.0), (1095.0, 95.0), (1500.0, 60.0)]), r)), vec![(500.0, 60.0), (1000.0, 90.0), (1500.0, 60.0)]);
        // a quick run that climbs keeps its rhythm: every second one, never one long hole
        assert_eq!(left(&super::half_time(&line(&[(1000.0, 20.0), (1080.0, 40.0), (1160.0, 60.0), (1240.0, 80.0), (1320.0, 100.0)]), r)), vec![(1000.0, 20.0), (1160.0, 60.0), (1320.0, 100.0)]);
    }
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
