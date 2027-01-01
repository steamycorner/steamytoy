//! steamyfix (1.25.0) – a funscript made for strokers becomes one for a vibrator, and what doesn't work there is fixed.
//!
//! 1.201.0, the user: "it should only look at the funscript and then transform it into a vibrator script. funscripts can be also for normal
//! sex videos. it makes zero sense to use the beat ai" · "we are not going to do vib to stroker, only stroker to vib". So: no music, no other way.
//!
//! User: "We really need to think about how to convert handmade funscripts that were made for strokers into ones that were made for
//! vibrators and vice versa … The vibrator just reads this part of the script as 'vibration goes down to 0 and then up again', which
//! does not make sense and if i invert the whole script then other parts become bad."
//!
//! A stroker's line is where it is, a vibrator's line is how strong it is. So nothing is turned around here: every stroke that arrives
//! is a hit, as strong as it is long and quick. The file that was there never changes.

use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

type Pt = (f64, f64);

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct Fix {
    pub id: &'static str,
    /// how many spots
    pub n: usize,
    /// where (ms), at most 300
    pub at: Vec<f64>,
    pub on: bool,
}
#[derive(Clone, Debug, Serialize)]
pub struct Fixed { pub fixes: Vec<Fix>, pub points: Vec<Pt> }

pub struct Want<'a> {
    /// what was switched by hand
    pub set: &'a HashMap<String, bool>,
    /// the video's length, 0 = not known
    pub end_ms: f64,
    /// 1.43.0 – stroker → vibrator: how deep the dips between thrusts go (0 = hardly, 0.5 = as before, 1 = deep)
    pub thrust: f64,
    pub feel: &'a Feel,
}

/// 1.203.0 (TODO 310, the user: "we have so many great settings in beat, why cant we use those in fix that arent beat specific?"): Beat's settings
/// that need no music, saved with the script (`card.feel`, only what was changed). The defaults change nothing at all.
#[derive(Clone, Debug, serde::Deserialize)]
#[serde(default)]
pub struct Feel {
    /// Range: the weakest and the strongest point (0 … 1)
    pub lo: f64, pub hi: f64,
    /// Dynamics: 0 = all hits the same, 0.5 = as the strokes are, 1 = strong and weak far apart
    pub dynamics: f64,
    /// "stroke" = as the stroke goes (Fix's own), one of Beat's ten, or "own" (`own`)
    pub shape: String,
    #[serde(deserialize_with = "crate::shapes::maybe")]
    pub own: Option<crate::shapes::OwnShape>,
    /// how thick each hit is (ms, 80 = as it is) · how softly it starts (0 … 1)
    pub width: f64, pub soft: f64,
    /// how many strokes count: 1 = every one, less = only the bigger ones
    pub busy: f64,
    /// stronger over the video (0 … 1) · 20 calm seconds every … minutes (0 = never) · no two hits alike (0 … 1)
    pub grow: f64, pub rest: f64, pub vary: f64,
    /// the whole line earlier (−) or later (+), ms
    pub shift: f64,
}
impl Default for Feel {
    fn default() -> Self { Feel { lo: 0.0, hi: 1.0, dynamics: 0.5, shape: "stroke".into(), own: None, width: 80.0, soft: 0.0, busy: 1.0, grow: 0.0, rest: 0.0, vary: 0.0, shift: 0.0 } }
}

/// two hits closer than this feel like one on a vibrator
const HIT_GAP: f64 = 200.0;
struct List { fixes: Vec<Fix>, set: HashMap<String, bool> }
impl List {
    /// Found something: is its fix on? (nothing found: not in the list, and off)
    fn ask(&mut self, id: &'static str, at: Vec<f64>, by_itself: bool) -> bool {
        if at.is_empty() { return false; }
        let on = self.set.get(id).copied().unwrap_or(by_itself);
        let n = at.len();
        let step = n.div_ceil(300);
        self.fixes.push(Fix { id, n, at: at.into_iter().step_by(step).collect(), on });
        on
    }
}

fn value_at(v: &[Pt], t: f64) -> f64 {
    let i = v.partition_point(|x| x.0 <= t);
    if i == 0 { return v.first().map_or(0.0, |x| x.1); }
    if i >= v.len() { return v[v.len() - 1].1; }
    let (a, b) = (v[i - 1], v[i]);
    a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0).max(1.0)
}

pub fn run(points: &[Pt], w: &Want) -> Fixed {
    let mut l = List { fixes: vec![], set: w.set.clone() };
    let mut p: Vec<Pt> = points.iter().filter(|x| x.0.is_finite() && x.1.is_finite()).map(|x| (x.0, x.1.clamp(0.0, 100.0))).collect();
    p.sort_by(|a, b| a.0.total_cmp(&b.0));
    p.dedup_by(|a, b| a.0 == b.0);
    if p.len() < 2 { return Fixed { fixes: vec![], points: p }; }

    p = to_vibe(&p, &mut l, w);
    if w.end_ms > 1000.0 {
        let at: Vec<f64> = p.iter().filter(|x| x.0 > w.end_ms + 1.0).map(|x| x.0).collect();
        if l.ask("end", at, true) { p.retain(|x| x.0 <= w.end_ms + 1.0); }
    }
    // Range, then Move the whole line (what falls out in front or behind the video goes without a word: it isn't the script's fault)
    let lo = w.feel.lo.clamp(0.0, 0.95) * 100.0; let hi = (w.feel.hi.clamp(0.05, 1.0) * 100.0).max(lo + 5.0);
    if lo > 0.0 || hi < 100.0 { let n = p.len() - 1; for x in &mut p[..n] { x.1 = lo + (hi - lo) * x.1 / 100.0; } }
    let by = w.feel.shift.clamp(-300.0, 300.0).round();
    if by != 0.0 {
        for x in p.iter_mut() { x.0 += by; }
        if p[0].0 < 0.0 { let v = value_at(&p, 0.0); p.retain(|x| x.0 > 0.0); p.insert(0, (0.0, v)); }
        if w.end_ms > 1000.0 && p[p.len() - 1].0 > w.end_ms { let v = value_at(&p, w.end_ms); p.retain(|x| x.0 < w.end_ms); p.push((w.end_ms, v)); }
    }
    for x in p.iter_mut() { x.0 = x.0.round(); x.1 = x.1.round().clamp(0.0, 100.0); }
    p.dedup_by(|later, earlier| later.0 <= earlier.0);
    Fixed { fixes: l.fixes, points: p }
}

// ------------------------------------------------------------------ strokes → vibration

// One hit per stroke in, strongest at the deepest point, and it lets go between two. 1.202.0 (the user, with a picture of CLIP 0149: "yes bring
// it back, because right now it is very bad"): this is the way Fix worked until 1.75.0. From 1.76.0 to 1.201.0 every kind of stroke had its own
// shape (`feel_of`, in Git); it hardly dropped between two strokes (28 there, 8 here) and its peaks were lower, so it was a wobble and no hit.

struct Stroke { at: f64, far: f64, took: f64 }
/// The moves that arrive at a low point (`down`) or at a high one
fn strokes(p: &[Pt], down: bool) -> Vec<Stroke> {
    let v = |i: usize| if down { p[i].1 } else { 100.0 - p[i].1 };
    (1..p.len()).filter(|&i| v(i) < v(i - 1) && (i + 1 == p.len() || v(i + 1) >= v(i))).filter_map(|i| {
        let mut j = i;
        while j > 0 && v(j - 1) > v(j) { j -= 1; }
        let far = v(j) - v(i);
        (far >= 4.0).then(|| Stroke { at: p[i].0, far, took: (p[i].0 - p[j].0).max(50.0) })
    }).collect()
}

/// 1.43.0 – research report 035 "better steamyfix" (the user: "go, do all three"): (1) a calm script is measured against its
/// own fast strokes, (2) Thrust strength sets how deep the dips go, (3) long even stretches drift slowly so they don't numb.
/// (A stroke's full speed: 420 units a second.)
const FULL_SPEED: f64 = 420.0;
fn to_vibe(p: &[Pt], l: &mut List, w: &Want) -> Vec<Pt> {
    let (thrust, f) = (w.thrust, w.feel);
    let down = strokes(p, true);
    l.ask("kind", down.iter().map(|s| s.at).collect(), true);
    // in is low: read as it stands, the toy goes quiet exactly there
    let quiet: Vec<f64> = down.iter().filter(|s| value_at(p, s.at) <= 20.0).map(|s| s.at).collect();
    // (a script that never goes under 20 keeps its strokes in: until 1.75.0 it was turned round by mistake)
    let mut h = if quiet.is_empty() || l.ask("low", quiet, true) { down } else { strokes(p, false) };
    let small = |s: &Stroke| s.far < 30.0 && s.took < 250.0;
    let at: Vec<f64> = h.iter().filter(|s| small(s)).map(|s| s.at).collect();
    if !at.is_empty() && !l.ask("tiny", at, true) { h.retain(|s| !small(s)); }
    // (1) a calm script: its own fast strokes (95 % are slower) count as full speed – not one fixed speed for every script
    let mut sp: Vec<f64> = h.iter().map(|s| s.far / s.took * 1000.0).collect();
    sp.sort_by(f64::total_cmp);
    let p95 = sp.get(((sp.len() as f64 - 1.0) * 0.95).round() as usize).copied().unwrap_or(FULL_SPEED);
    let full = if sp.len() >= 8 && p95 < FULL_SPEED * 0.85 && l.ask("calm", vec![h[0].at], true) { p95.max(140.0) } else { FULL_SPEED };
    // how far and how fast = how strong
    let mut h: Vec<(f64, f64, f64)> = h.iter().map(|s| {
        // (a tiny one is quick too, but it's not as strong as a whole stroke)
        let k = (0.35 * s.far / 100.0 + 0.65 * (s.far / s.took * 1000.0 / full).min(1.0) * (s.far / 45.0).min(1.0)).clamp(0.0, 1.0);
        (s.at, 22.0 + 78.0 * k.powf(0.75), s.took)
    }).collect();
    // faster than you can feel: the stronger of two stays
    let mut at = vec![]; let mut few: Vec<(f64, f64, f64)> = vec![];
    for &x in &h {
        match few.last_mut() {
            Some(y) if x.0 - y.0 < HIT_GAP => { at.push(x.0); if x.1 > y.1 { y.1 = x.1; } }
            _ => few.push(x),
        }
    }
    if l.ask("fast", at, true) { h = few; }
    // (3) 10 s or more of hits that hardly change: a slow drift (±15 % over 7 s, coming in over 3 s), so it doesn't numb
    let (mut at, mut runs) = (vec![], vec![]);
    let mut i = 0;
    while i < h.len() {
        let (mut lo, mut hi, mut j) = (h[i].1, h[i].1, i);
        while j + 1 < h.len() && h[j + 1].0 - h[j].0 < 1500.0 && h[j + 1].1.max(hi) - h[j + 1].1.min(lo) <= 12.0 { j += 1; lo = lo.min(h[j].1); hi = hi.max(h[j].1); }
        if h[j].0 - h[i].0 >= 10000.0 { at.push(h[i].0); runs.push((i, j)); }
        i = j + 1;
    }
    if l.ask("numb", at, true) {
        for (i, j) in runs {
            let t0 = h[i].0;
            for x in &mut h[i..=j] { let ramp = ((x.0 - t0) / 3000.0).min(1.0); x.1 = (x.1 * (1.0 + 0.15 * ramp * (std::f64::consts::TAU * (x.0 - t0) / 7000.0).sin())).clamp(0.0, 100.0); }
        }
    }
    feel_hits(&mut h, f, if w.end_ms > 1000.0 { w.end_ms } else { p[p.len() - 1].0 });
    // (2) Thrust strength: how far it drops between two thrusts (0.5 = as before; a long pause stays quiet either way)
    let deep = thrust.clamp(0.0, 1.0) * 2.0;

    if f.shape != "stroke" { return shaped(p, &h, f, deep); }
    // (at 80 ms thick and no soft start the numbers are the ones from before)
    let (thick, soft) = (f.width.clamp(20.0, 300.0), f.soft.clamp(0.0, 1.0) * 180.0);
    let mut out: Vec<Pt> = vec![(p[0].0, 0.0)];
    let mut add = |t: f64, v: f64| { if out.last().is_none_or(|x| t > x.0) { out.push((t, v)); } };
    let mut low = 0.0;
    for (i, &(t, s, took)) in h.iter().enumerate() {
        let gap = h.get(i + 1).map_or(1200.0, |x| x.0 - t);
        let before = if i == 0 { 1e9 } else { t - h[i - 1].0 };
        // a slow stroke swells with the move, a quick one is there at once
        add(t - if took > 500.0 { (took * 0.8).min(before * 0.5) } else { (40.0 + soft).min((before * 0.5).max(40.0)) }, low);
        add(t, s);
        // a steady buzz while they come quickly, let go of it when there's time
        let ease = (1.15 - gap / 550.0).clamp(if gap < 1500.0 { 0.12 } else { 0.0 }, 0.82);
        low = if gap >= 1500.0 { s * ease } else { s * (1.0 - (1.0 - ease) * deep).clamp(0.0, 0.95) };
        if took > 500.0 {
            let more = (thick - 80.0).clamp(0.0, gap * 0.3);
            if more > 0.0 { add(t + more, s); }
            add(t + (took * 0.8).min(gap * 0.5) + more, low);
        } else {
            let (hold, down) = ((gap * 0.4).min(160.0), (gap * 0.8).min(340.0));
            let held = (hold * thick / 80.0).min(gap * 0.65).max(20.0);
            add(t + held, s * 0.96); add(t + (held + down - hold).min(gap * 0.9), low);
        }
    }
    let end = p[p.len() - 1].0;
    let last = value_at(&out, end);
    out.retain(|x| x.0 < end);
    // it ends in the middle of a hit: off right after it
    out.extend([(end, last), (end + 1.0, 0.0)]);
    out
}

/// 1.203.0 Beat's settings on the hits themselves (when, how strong, how long the stroke took): How busy, Dynamics, Variety, Stronger over the
/// video, A calm moment
fn feel_hits(h: &mut Vec<(f64, f64, f64)>, f: &Feel, total: f64) {
    if f.busy < 0.995 {   // closer than this only one of them stays: the clearly stronger one, else the first (so even strokes stay even)
        let apart = (1.0 - f.busy.clamp(0.0, 1.0)) * 1200.0;
        let mut few: Vec<(f64, f64, f64)> = vec![];
        for &x in h.iter() { match few.last_mut() { Some(y) if x.0 - y.0 < apart => { if x.1 > y.1 + 12.0 { *y = x; } } _ => few.push(x) } }
        *h = few;
    }
    if h.is_empty() { return; }
    let d = f.dynamics.clamp(0.0, 1.0) * 2.0 - 1.0;
    if d.abs() > 0.01 {
        let mut v: Vec<f64> = h.iter().map(|x| x.1).collect(); v.sort_by(f64::total_cmp);
        let strong = v[((v.len() - 1) as f64 * 0.85).round() as usize];
        for x in h.iter_mut() { x.1 = if d < 0.0 { x.1 + (strong - x.1) * -d } else if x.1 < strong { (x.1 - (strong - x.1) * d * 1.5).max(x.1 * 0.25) } else { x.1 + (100.0 - x.1) * d * 0.5 }; }
    }
    let every = if f.rest >= 1.0 { f.rest * 60_000.0 } else { 0.0 };
    for (k, x) in h.iter_mut().enumerate() {
        let mut m = 1.0;
        if f.vary > 0.0 { m *= 1.0 + 0.25 * f.vary.min(1.0) * (((k as u64).wrapping_mul(2_654_435_761) % 1000) as f64 / 500.0 - 1.0); }
        // (1.211.0: below 0 it starts strong and gets calmer)
        if f.grow != 0.0 { let at = (x.0 / total.max(1.0)).clamp(0.0, 1.0); m *= 1.0 - 0.6 * f.grow.abs().min(1.0) * if f.grow > 0.0 { 1.0 - at } else { at }; }
        if every > 0.0 && x.0 >= every {
            let (since, from) = (x.0 % every, x.0 - x.0 % every);
            if since < 20_000.0 && from < total - 30_000.0 { m *= 1.0 - 0.7 * (since.min(20_000.0 - since) / 2000.0).clamp(0.0, 1.0); }
        }
        x.1 = (x.1 * m).clamp(0.0, 100.0);
    }
}
/// … and with one of Beat's shapes, or one the user drew: drawn by Beat's own code. Thrust strength under the middle keeps a buzz between them
fn shaped(p: &[Pt], h: &[(f64, f64, f64)], f: &Feel, deep: f64) -> Vec<Pt> {
    use crate::rhythm::hits::{Sh, draw_shape};
    let kind = match &f.own { Some(s) if f.shape == "own" => Sh::Own(s), _ => Sh::Name(&f.shape) };
    let (thick, soft) = (f.width.clamp(20.0, 300.0), f.soft.clamp(0.0, 1.0) * 180.0);
    let mut out: Vec<Pt> = vec![(p[0].0, 0.0)]; let mut end = p[0].0; let mut buzz = 0.0;
    for (i, &(t, s, _)) in h.iter().enumerate() {
        let gap = h.get(i + 1).map_or(1200.0, |x| x.0 - t); let before = (t - end).max(1.0);
        let lead = soft.min(before * 0.8);
        let mut one: Vec<Pt> = vec![]; if lead > 0.0 { one.push((t - lead, 0.0)); }
        end = draw_shape(&mut one, kind, t, 1.0, thick, (before - lead).max(1.0), gap - 40.0);
        let next = if gap < 1500.0 { s * 0.6 * (1.0 - deep).max(0.0) } else { 0.0 };
        for (at, y) in one { let low = if at < t { buzz } else { next }; if out.last().is_none_or(|x| at > x.0 + 0.4) { out.push((at, low + (s - low) * y)); } }
        buzz = next;
    }
    let stop = p[p.len() - 1].0.max(end); let last = value_at(&out, stop);
    out.retain(|x| x.0 < stop); out.extend([(stop, last), (stop + 1.0, 0.0)]);
    out
}

// ------------------------------------------------------------------ the file

/// (1.127.0, TODO 140) new ones are steamyscripts; the funscripts from before are still found (`legacy_name`)
fn name_for(key: &str, to: &str) -> String { format!("{}.{}", stem_for(key, to), crate::sfile::EXT) }
fn legacy_name(key: &str, to: &str) -> String { format!("{}.funscript", stem_for(key, to)) }
fn stem_for(key: &str, to: &str) -> String { format!("{}.{}", crate::files::hashed(key), if to == "vibrate" { "vib" } else { "stroke" }) }
pub const FOLDER: &str = "fixed scripts";
fn dir() -> PathBuf { crate::store::data_dir().join(FOLDER) }

/// What steamyfix wrote into a file of its own: the funscript it's from, what was switched, the shift
pub fn card(p: &Path) -> Option<serde_json::Value> {
    static SEEN: Kept<Option<serde_json::Value>> = Kept::new();
    SEEN.of(p, || crate::sfile::read(p).as_ref().and_then(card_in)).flatten()
}
pub fn card_in(v: &serde_json::Value) -> Option<serde_json::Value> { v["metadata"]["steamyfix"].is_object().then(|| v["metadata"]["steamyfix"].clone()) }
/// (1.178.0) which version of Fix made it
pub fn version(p: &Path) -> Option<String> {
    static SEEN: Kept<Option<String>> = Kept::new();
    SEEN.of(p, || crate::sfile::read(p).as_ref().and_then(crate::versions::of_file)).flatten()
}
/// (1.180.0, TODO 231) an answer about a file, kept in memory until the file changes: the library asks for every clip each time it's listed.
/// None: no such file (and nothing is kept of it)
struct Kept<T>(std::sync::Mutex<std::collections::BTreeMap<PathBuf, (std::time::SystemTime, u64, T)>>);
impl<T: Clone> Kept<T> {
    const fn new() -> Self { Kept(std::sync::Mutex::new(std::collections::BTreeMap::new())) }
    fn of(&self, p: &Path, look: impl FnOnce() -> T) -> Option<T> {
        let is = std::fs::metadata(p).ok().filter(|m| m.is_file()).and_then(|m| Some((m.modified().ok()?, m.len())));
        let Some((at, len)) = is else { if let Ok(mut g) = self.0.lock() { g.remove(p); } return None };
        if let Some(k) = self.0.lock().ok().and_then(|g| g.get(p).filter(|k| (k.0, k.1) == (at, len)).map(|k| k.2.clone())) { return Some(k); }
        let v = look();
        if let Ok(mut g) = self.0.lock() { g.insert(p.to_path_buf(), (at, len, v.clone())); }
        Some(v)
    }
}
/// The fixed script of a video for this kind of toy, when it's in steamytoy's own folder
pub fn own(key: &str, kind: &str) -> Option<PathBuf> { own_if(key, kind, |p| p.is_file()) }
pub fn own_if(key: &str, kind: &str, there: impl FnMut(&PathBuf) -> bool) -> Option<PathBuf> {
    [name_for(key, kind), legacy_name(key, kind)].into_iter().map(|n| dir().join(n)).find(there)
}
/// 1.99.2 (119) the fixed scripts that were exported beside the video, for this kind of toy, the newest first: Clip.funscript, Clip.vib.funscript
/// and the ones that went beside a file that was there, "Clip (2).funscript", "Clip (3).vib.funscript" …
pub fn beside(video: &Path, to: &str) -> Vec<PathBuf> {
    let (Some(dir), Some(stem)) = (video.parent(), video.file_stem().map(|s| s.to_string_lossy().into_owned())) else { return vec![] };
    let mut out: Vec<(std::time::SystemTime, PathBuf)> = std::iter::once(String::new()).chain((2..=20).map(|n| format!(" ({n})")))
        .flat_map(|n| [format!("{stem}{n}.funscript"), format!("{stem}{n}.vib.funscript"), format!("{stem}{n}.steamyscript")]).map(|n| dir.join(n)).filter(|p| p.is_file())
        // (1.213.0) and "Clip - Fix v7 - vibrator.steamyscript"
        .chain(crate::library::steamies_in(dir).into_iter().map(|x| x.0).filter(|p| p.file_stem().and_then(|s| s.to_str()).and_then(crate::sfile::split_name).is_some_and(|s| s.way == "fix" && s.clip.to_lowercase() == stem.to_lowercase())))
        .filter(|p| card(p).is_some_and(|c| if c["to"].as_str() == Some("stroke") { to == "stroke" } else { to == "vibrate" }))
        .map(|p| (std::fs::metadata(&p).and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH), p)).collect();
    out.sort_by(|a, b| b.0.cmp(&a.0));
    out.into_iter().map(|x| x.1).collect()
}
/// (1.81.0) made from its tile and not opened yet: the clip keeps playing what it played
pub fn held(p: &Path) -> bool { card(p).is_some_and(|c| c["held"] == true) }
/// … opened: from now on it's the clip's fixed script like any other
pub fn let_go(p: &Path) {
    if !held(p) { return; }
    let Some(mut v) = std::fs::read_to_string(p).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()) else { return };
    if let Some(c) = v["metadata"]["steamyfix"].as_object_mut() { c.remove("held"); }
    let _ = crate::sfile::write_safe(p, &v.to_string());
}
/// 1.59.0 – every one in steamytoy's own folder (for "Delete all steamyscripts")
pub fn own_all() -> Vec<PathBuf> {
    std::fs::read_dir(dir()).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.is_file() && card(p).is_some()).collect()).unwrap_or_default()
}

/// 1.76.3 – whose script it's made from: the maker's name, licence and links come along (EroScripts' rules: credit the
/// scripter). Nothing from a file steamytoy made itself. Tags and notes stay behind: they say "for the Handy" and the like
pub fn credit_of(p: &Path) -> serde_json::Map<String, serde_json::Value> {
    let mut out = serde_json::Map::new();
    let Some(v) = std::fs::read_to_string(p).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(s.trim_start_matches('\u{feff}')).ok()) else { return out };
    let m = &v["metadata"];
    if m["creator"].as_str().unwrap_or("").to_lowercase().contains("steamytoy") { return out; }
    for k in ["creator", "license", "script_url", "video_url"] {
        if let Some(s) = m[k].as_str().map(str::trim).filter(|s| !s.is_empty()) { out.insert(k.into(), s.into()); }
    }
    if let Some(a) = m["performers"].as_array().filter(|a| !a.is_empty()) { out.insert("performers".into(), a.clone().into()); }
    out
}

/// Save it: for vibrators next to the video as Clip.vib.funscript (other players load that one too) when that name is free or
/// steamyfix's own. Everything else (strokers, a .vib that's there) goes into steamytoy's own folder.
pub fn save(key: &str, video: &Path, to: &str, beside: bool, card: serde_json::Value, pts: &[Pt]) -> std::io::Result<(PathBuf, bool)> {
    // (the words "steamytoy's steamyfix" stay: the window knows a fixed script by them)
    let mut meta = card["from"].as_str().map(|f| credit_of(Path::new(f))).unwrap_or_default();
    let by = meta.get("creator").and_then(|c| c.as_str()).map(|c| format!(" The original is by {c}.")).unwrap_or_default();
    meta.insert("description".into(), format!("Made by steamytoy's steamyfix from another funscript of this video.{by}").into());
    let mut card = card; if card.is_object() { card["by"] = format!("steamytoy {}", env!("CARGO_PKG_VERSION")).into(); }   // (1.178.0: its version, also in a plain funscript)
    meta.insert("steamyfix".into(), card);
    // (1.169.0) saved again: the look it has stays
    if let Some(l) = own(key, to).and_then(|p| crate::sfile::read(&p)).map(|v| v["metadata"][crate::looks::KEY].clone()).filter(|l| l.is_object()) { meta.insert(crate::looks::KEY.into(), l); }
    // (1.127.0: rounded, no longer cut off – 41.9 was written as 41)
    let mut jv = serde_json::json!({ "version": "1.0", "range": 100, "inverted": false,
        "metadata": meta,
        "actions": pts.iter().map(|(t, v)| serde_json::json!({ "at": t.round() as i64, "pos": v.round().clamp(0.0, 100.0) as i64 })).collect::<Vec<_>>() });
    let clip = video.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    crate::sfile::say_first(&mut jv, &clip, false);
    let json = jv.to_string();
    crate::sfile::add_steamy(&mut jv, to, "fix", None);
    crate::sfile::say_first(&mut jv, &clip, true);
    let sjson = jv.to_string();
    let write = |p: &Path| crate::sfile::write_safe(p, if crate::sfile::is_steamy(p) { &sjson } else { &json });   // (1.128.0, TODO 179)
    let vib = video.with_extension("vib.funscript");
    if to == "vibrate" && beside && (!vib.exists() || self::card(&vib).is_some()) && write(&vib).is_ok() {
        if let Some(old) = own(key, to) { let _ = std::fs::remove_file(old); }   // (one from before, e.g. when the folder couldn't be written)
        return Ok((vib, true));
    }
    std::fs::create_dir_all(dir())?;
    // the one there (a funscript from before) is replaced by the steamyscript
    let p = dir().join(name_for(key, to));
    write(&p)?;
    let old = dir().join(legacy_name(key, to));
    if old.is_file() { let _ = std::fs::remove_file(old); }
    Ok((p, false))
}

// ------------------------------------------------------------------ 1.65.0 copies (the user: "when you have saved for vibrators
// once you can either overwrite the current one or make a copy"). The one that plays keeps its name (Clip.vib.funscript or
// steamytoy's own); the copies lie in steamytoy's own folder as "<video>.vib – 2.funscript" and so on.

/// the fixed script of this video that plays for this kind of toy, wherever it lies
pub fn main_path(key: &str, video: &Path, to: &str) -> Option<PathBuf> {
    let vib = video.with_extension("vib.funscript");
    if to == "vibrate" && vib.is_file() && card(&vib).is_some() { return Some(vib); }
    own(key, to)
}
/// the copies of it: (path, number), oldest number first
pub fn copies(key: &str, to: &str) -> Vec<(PathBuf, u32)> {
    let base = stem_for(key, to);
    let mut out: Vec<(PathBuf, u32)> = std::fs::read_dir(dir()).map(|r| r.flatten().filter_map(|e| {
        let n = e.file_name().to_string_lossy().into_owned();
        let num = crate::sfile::strip_ext(n.strip_prefix(&base)?.strip_prefix(" – ")?).parse::<u32>().ok()?;
        let p = e.path(); (p.is_file() && card(&p).is_some()).then_some((p, num))
    }).collect()).unwrap_or_default();
    out.sort_by_key(|x| x.1);
    out
}
/// "Save as a copy": the one that plays now moves aside as the next copy (the new one takes its place after)
pub fn keep_as_copy(key: &str, video: &Path, to: &str) -> std::io::Result<Option<PathBuf>> {
    let Some(main) = main_path(key, video, to) else { return Ok(None) };
    std::fs::create_dir_all(dir())?;
    let n = copies(key, to).iter().map(|x| x.1).max().unwrap_or(1) + 1;
    let ext = main.extension().map(|x| x.to_string_lossy().into_owned()).unwrap_or_else(|| crate::sfile::EXT.into());
    let p = dir().join(format!("{} – {n}.{ext}", stem_for(key, to)));
    std::fs::copy(&main, &p)?;
    Ok(Some(p))
}
/// "Play" on a copy: it and the one that plays swap what's in them (the names stay, so other players and steamytoy find it)
pub fn swap(main: &Path, copy: &Path) -> std::io::Result<()> {
    let (a, b) = (std::fs::read(main)?, std::fs::read(copy)?);
    let put = |p: &Path, d: &[u8]| { let tmp = crate::sfile::tmp_of(p); std::fs::write(&tmp, d).and_then(|_| std::fs::rename(&tmp, p)) };
    put(copy, &a)?;
    put(main, &b).inspect_err(|_| { let _ = put(copy, &b); })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn go(p: &[Pt], set: &[(&str, bool)]) -> Fixed {
        let set = set.iter().map(|x| (x.0.to_string(), x.1)).collect();
        run(p, &Want { set: &set, end_ms: 0.0, thrust: 0.5, feel: &Feel::default() })
    }
    fn n(f: &Fixed, id: &str) -> usize { f.fixes.iter().find(|x| x.id == id).map_or(0, |x| x.n) }
    fn sound(f: &Fixed) { assert!(f.points.windows(2).all(|w| w[1].0 > w[0].0) && f.points.iter().all(|x| (0.0..=100.0).contains(&x.1)), "{:?}", f.points); }
    /// in and out, every `every` ms between `hi` and `lo`
    fn zigzag(from: f64, count: usize, every: f64, hi: f64, lo: f64) -> Vec<Pt> { (0..count).map(|i| (from + i as f64 * every, if i % 2 == 0 { hi } else { lo })).collect() }


    #[test]
    fn what_comes_after_the_video_goes_and_too_little_is_left_alone() {
        let set = HashMap::new(); let p = zigzag(0.0, 41, 300.0, 100.0, 0.0);
        let f = run(&p, &Want { set: &set, end_ms: 5000.0, thrust: 0.5, feel: &Feel::default() }); sound(&f);
        assert!(n(&f, "end") >= 1, "{:?}", f.fixes);
        assert!(f.points.last().unwrap().0 <= 5001.0);
        assert!(go(&[(0.0, 5.0)], &[]).points.len() == 1 && go(&[], &[]).points.is_empty());
    }
    #[test]
    fn calm_scripts_thrust_strength_and_no_numbing() {
        // (1) a calm script (60 units in 0.6 s): its strokes reach more than before, off = as before
        let p = zigzag(0.0, 41, 600.0, 80.0, 20.0);
        let max = |f: &Fixed| f.points.iter().map(|x| x.1).fold(0.0, f64::max);
        let (on, off) = (go(&p, &[]), go(&p, &[("calm", false)])); sound(&on);
        assert!(n(&on, "calm") == 1 && max(&on) > max(&off) + 15.0, "{} {}", max(&on), max(&off));
        // a fast one isn't calm
        assert_eq!(n(&go(&zigzag(1000.0, 21, 200.0, 100.0, 0.0), &[]), "calm"), 0);
        // (2) Thrust strength: deeper dips, or hardly any
        let q = zigzag(1000.0, 21, 400.0, 100.0, 0.0);
        let dip = |th: f64| { let set = HashMap::new(); let f = run(&q, &Want { set: &set, end_ms: 0.0, thrust: th, feel: &Feel::default() });
            (2000..7000).step_by(10).map(|t| value_at(&f.points, t as f64)).fold(100.0, f64::min) };
        let (d0, d5, d1) = (dip(0.0), dip(0.5), dip(1.0));
        assert!(d1 + 10.0 < d5 && d5 + 10.0 < d0, "{d0} {d5} {d1}");
        // (3) 30 s of the same thrusts: the peaks drift (off: all alike)
        let r = zigzag(0.0, 61, 500.0, 100.0, 0.0);
        let peaks = |f: &Fixed| { let v: Vec<f64> = (1..30).map(|k| value_at(&f.points, 1000.0 * k as f64 - 500.0)).collect(); v.iter().cloned().fold(0.0, f64::max) - v.iter().cloned().fold(100.0, f64::min) };
        let (on, off) = (go(&r, &[]), go(&r, &[("numb", false)])); sound(&on);
        assert!(n(&on, "numb") == 1 && peaks(&on) > 12.0 && peaks(&off) < 3.0, "{} {}", peaks(&on), peaks(&off));
    }
    #[test]
    fn a_stroke_in_is_a_hit_and_not_a_pause() {
        let p = zigzag(1000.0, 21, 400.0, 100.0, 0.0);
        let f = go(&p, &[]); sound(&f);
        assert_eq!((n(&f, "kind"), n(&f, "low")), (10, 10));
        for i in 0..10 { let t = 1400.0 + i as f64 * 800.0; assert!(value_at(&f.points, t) > 70.0, "at {t}: {:?}", f.points); }
        assert!(value_at(&f.points, 1800.0) < 45.0 && value_at(&f.points, 1000.0) < 1.0);
        // off: the hits are where it's out
        let o = go(&p, &[("low", false)]);
        assert!(value_at(&o.points, 1800.0) > 70.0 && !o.fixes.iter().find(|x| x.id == "low").unwrap().on);
    }
    #[test]
    fn tiny_moves_are_felt_and_too_fast_ones_melt_together() {
        // the small spikes of "Lights Go Black": 20 % there and back, every 100 ms
        let p = zigzag(0.0, 61, 100.0, 90.0, 70.0);
        let f = go(&p, &[]); sound(&f);
        assert!(n(&f, "tiny") == 30 && n(&f, "fast") == 0);
        assert!((1000..5000).step_by(10).all(|t| value_at(&f.points, t as f64) > 25.0), "it never drops: {:?}", f.points);
        assert!(go(&p, &[("tiny", false)]).points.iter().all(|x| x.1 < 1.0));
        let g = go(&zigzag(0.0, 61, 60.0, 90.0, 70.0), &[]); sound(&g);
        assert!(n(&g, "fast") >= 14);
        // weak ones are weaker than long ones
        let max = |f: &Fixed| f.points.iter().map(|x| x.1).fold(0.0, f64::max);
        assert!(max(&f) + 10.0 < max(&go(&zigzag(0.0, 21, 250.0, 100.0, 0.0), &[])));
    }
    #[test]
    fn a_slow_stroke_swells_and_a_pause_stays_quiet() {
        let f = go(&[(0.0, 100.0), (3000.0, 0.0), (6000.0, 100.0), (20000.0, 100.0), (20200.0, 10.0), (20400.0, 90.0)], &[]); sound(&f);
        let v = |t| value_at(&f.points, t);
        assert!(v(1000.0) > 3.0 && v(1000.0) < v(2500.0) && v(2500.0) < v(3000.0), "{:?}", f.points);
        assert!(v(12000.0) < 1.0 && v(20200.0) > 60.0);
    }
    fn felt(p: &[Pt], v: serde_json::Value) -> Vec<Pt> { let feel: Feel = serde_json::from_value(v).unwrap(); let f = run(p, &Want { set: &HashMap::new(), end_ms: 40_000.0, thrust: 0.5, feel: &feel }); sound(&f); f.points }
    /// (1.203.0) long strong strokes and short weak ones, 40 s
    fn mixed() -> Vec<Pt> { (0..80).map(|i| (i as f64 * 500.0, if i % 2 == 1 { 5.0 } else if i % 4 == 0 { 95.0 } else { 45.0 })).collect() }
    fn hits(p: &[Pt]) -> Vec<f64> { (1..79).step_by(2).map(|i| { let t = i as f64 * 500.0; (-60..=60).step_by(5).map(|d| value_at(p, t + d as f64)).fold(0.0, f64::max) }).collect() }
    /// every one of Beat's settings does what it says, and untouched ones change nothing
    #[test]
    fn beats_settings_work_in_fix() {
        use serde_json::json; let (p, set) = (mixed(), HashMap::new());
        let base = run(&p, &Want { set: &set, end_ms: 40_000.0, thrust: 0.5, feel: &Feel::default() }).points;
        assert_eq!(base, felt(&p, json!({}))); assert_eq!(base, felt(&p, json!({ "width": 80, "shape": "stroke", "own": null, "later": 5 })));
        let span = |v: &[Pt]| { let h = hits(v); h.iter().cloned().fold(0.0, f64::max) - h.iter().cloned().fold(100.0, f64::min) };
        let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64; let area = |v: &[Pt]| mean(&(0..3900).map(|i| value_at(v, i as f64 * 10.0)).collect::<Vec<_>>());
        let r = felt(&p, json!({ "lo": 0.2, "hi": 0.6 })); assert!(r[..r.len() - 1].iter().all(|x| (20.0..=60.0).contains(&x.1)) && r[r.len() - 1].1 == 0.0, "{r:?}");
        let (same, far) = (span(&felt(&p, json!({ "dynamics": 0 }))), span(&felt(&p, json!({ "dynamics": 1 })))); assert!(same + 8.0 < span(&base) && far > span(&base) + 8.0, "{same} {} {far}", span(&base));
        assert!(area(&felt(&p, json!({ "width": 200 }))) > area(&base) + 3.0 && area(&felt(&p, json!({ "width": 20 }))) < area(&base) - 3.0);
        let few = felt(&p, json!({ "busy": 0 })); assert!(few.len() * 3 < base.len() * 2, "{} {}", few.len(), base.len());
        let g = hits(&felt(&p, json!({ "grow": 1 }))); assert!(mean(&g[..8]) + 20.0 < mean(&g[31..]));
        let g = hits(&felt(&p, json!({ "grow": -1 }))); assert!(mean(&g[..8]) > mean(&g[31..]) + 20.0);
        let quick = zigzag(0.0, 121, 250.0, 100.0, 0.0); assert_ne!(felt(&quick, json!({ "soft": 1 })), felt(&quick, json!({}))); assert_ne!(felt(&p, json!({ "vary": 1 })), base);
        for by in [-120.0, 120.0] { let v = felt(&p, json!({ "shift": by })); assert!(v[0].0 >= 0.0 && v[v.len() - 1].0 <= 40_001.0); for t in [5000.0, 21_500.0, 33_000.0] { assert!((value_at(&v, t + by) - value_at(&base, t)).abs() < 1.5); } }
        // a calm moment after every 3 minutes, 20 s long
        let long = zigzag(0.0, 801, 500.0, 95.0, 5.0); let feel: Feel = serde_json::from_value(json!({ "rest": 3 })).unwrap(); let v = run(&long, &Want { set: &set, end_ms: 400_000.0, thrust: 0.5, feel: &feel }).points;
        let top = |a: usize| (a..a + 4000).step_by(10).map(|t| value_at(&v, t as f64)).fold(0.0, f64::max); assert!(top(188_000) < top(170_000) * 0.5 && top(204_000) > top(188_000) * 2.0);
    }
    /// all ten shapes and a drawn one: a hit on every stroke in, strong and weak ones as before, silent in between
    #[test]
    fn beats_shapes_work_in_fix() {
        use serde_json::json; let p = mixed(); let base = hits(&felt(&p, json!({})));
        let own = json!({ "id": "u-1", "name": "Mine", "points": [[-60, 0], [0, 100], [90, 60], [160, 0]] });
        for k in ["fade", "block", "spike", "peak", "step", "swell", "bell", "kick", "double", "throb", "own"] {
            for w in [20, 80, 300] {
                let v = felt(&p, json!({ "shape": k, "own": own, "width": w })); let h = hits(&v);
                assert!(h.iter().zip(&base).all(|(a, b)| (a - b).abs() < 6.0), "{k} {w}: {h:?} {base:?}");
                assert!((3..70).step_by(2).all(|i| value_at(&v, i as f64 * 500.0 - 400.0) < 12.0), "{k} {w} lets go");
            }
            // strokes much closer than the shape is long: still in order, still hits
            let q = zigzag(0.0, 121, 125.0, 100.0, 0.0); let v = felt(&q, json!({ "shape": k, "own": own, "width": 300, "soft": 1 })); assert!(v.iter().any(|x| x.1 > 60.0), "{k}");
        }
        // Thrust strength on low keeps a buzz between them
        let feel: Feel = serde_json::from_value(json!({ "shape": "block" })).unwrap(); let v = run(&p, &Want { set: &HashMap::new(), end_ms: 0.0, thrust: 0.0, feel: &feel }).points; assert!(value_at(&v, 5000.0) > 20.0);
    }
    /// (1.202.0, CLIP 0149 at 5:13) strokes of 0.5 s: a hit on each, and it lets go in between
    #[test]
    fn it_lets_go_between_two_strokes() {
        let f = go(&zigzag(0.0, 41, 500.0, 90.0, 5.0), &[("numb", false)]); sound(&f);
        for k in 2..18 { let t = 500.0 + k as f64 * 1000.0; assert!(value_at(&f.points, t) > 60.0 && value_at(&f.points, t + 500.0) < 15.0, "at {t}: {:?}", f.points); }
        // never all the way in: the hit still comes on the stroke in
        let g = go(&zigzag(0.0, 41, 500.0, 95.0, 35.0), &[]); assert!(value_at(&g.points, 2500.0) > value_at(&g.points, 3000.0) + 20.0, "{:?}", g.points);
    }
    #[test]
    fn no_hit_comes_later_than_before() {
        // the peaks stay where the strokes arrive
        let f = go(&zigzag(1000.0, 41, 250.0, 100.0, 0.0), &[]);
        let tops: Vec<f64> = f.points.windows(3).filter(|w| w[1].1 > w[0].1 && w[1].1 >= w[2].1 && w[1].1 >= 20.0).map(|w| w[1].0).collect();
        for i in 1..20 { let t = 1250.0 + i as f64 * 500.0; assert!(tops.iter().any(|x| (x - t).abs() <= 2.0), "{t}: {tops:?}"); }
    }
    #[test]
    fn the_file_goes_beside_the_video_and_never_over_somebody_elses() {
        let d = std::env::temp_dir().join(format!("steamyfix-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let v = d.join("a clip.mp4"); std::fs::write(&v, "x").unwrap();
        let (p, beside) = save("k", &v, "vibrate", true, serde_json::json!({ "from": "a" }), &[(0.0, 0.0), (9.0, 50.0)]).unwrap();
        assert!(beside && p.ends_with("a clip.vib.funscript") && card(&p).unwrap()["from"] == "a");
        // again: its own one is replaced
        assert!(save("k", &v, "vibrate", true, serde_json::json!({ "from": "b" }), &[(0.0, 0.0), (9.0, 60.0)]).unwrap().1);
        assert_eq!(card(&p).unwrap()["from"], "b");
        assert_eq!(crate::engine::Funscript::load(&p.to_string_lossy()).unwrap().actions, vec![(0.0, 0.0), (9.0, 60.0)]);
        // (a .vib somebody else made: checked without writing into the real data folder)
        std::fs::write(&p, "{\"actions\":[]}").unwrap();
        assert!(card(&p).is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn an_exported_one_with_a_number_is_found() {
        let d = std::env::temp_dir().join(format!("steamyfix-b-{}", std::process::id())); std::fs::create_dir_all(&d).unwrap();
        let v = d.join("a clip.mp4"); std::fs::write(&v, "x").unwrap();
        let put = |n: &str, to: &str| { std::fs::write(d.join(n), serde_json::json!({ "metadata": { "steamyfix": { "to": to } }, "actions": [] }).to_string()).unwrap(); std::thread::sleep(std::time::Duration::from_millis(30)); };
        std::fs::write(d.join("a clip.funscript"), "{\"actions\":[]}").unwrap();   // (the handmade one is never a fix)
        assert!(beside(&v, "stroke").is_empty());
        put("a clip (2).funscript", "stroke"); put("a clip.vib.funscript", "vibrate"); put("a clip (2).vib.funscript", "vibrate");
        assert!(beside(&v, "stroke") == vec![d.join("a clip (2).funscript")] && beside(&v, "vibrate") == vec![d.join("a clip (2).vib.funscript"), d.join("a clip.vib.funscript")]);
        // … and it comes along when the clip is moved or renamed
        assert!(crate::files::companions(&v, &[]).contains(&d.join("a clip (2).funscript")));
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn play_on_a_copy_swaps_what_is_in_them() {
        let d = std::env::temp_dir().join(format!("steamyfix-swap-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let (a, b) = (d.join("a.vib.funscript"), d.join("k.vib – 2.funscript"));
        std::fs::write(&a, "one").unwrap(); std::fs::write(&b, "two").unwrap();
        swap(&a, &b).unwrap();
        assert_eq!((std::fs::read_to_string(&a).unwrap(), std::fs::read_to_string(&b).unwrap()), ("two".into(), "one".into()));
        assert!(!a.with_extension("funscript.tmp").exists() && !b.with_extension("funscript.tmp").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
    /// dev check: STEAMY_FIX="<funscript>" cargo test --lib fix_real -- --ignored --nocapture (writes fix.json into the temp folder)
    #[test]
    #[ignore]
    fn fix_real() {
        let Ok(list) = std::env::var("STEAMY_FIX") else { return };
        let mut all = vec![];
        for s in list.split('|').filter(|s| !s.is_empty()) {
            let Ok(f) = crate::engine::Funscript::load(s) else { println!("can't read"); continue };
            let a = go(&f.actions, &[]);
            for (w, x) in [("to vibe", &a)] { println!("{w}: {} → {} points, {}", f.actions.len(), x.points.len(), x.fixes.iter().map(|y| format!("{} {}", y.id, y.n)).collect::<Vec<_>>().join(", ")); }
            all.push(serde_json::json!({ "src": f.actions, "vibe": a.points }));
        }
        std::fs::write(std::env::temp_dir().join("fix.json"), serde_json::to_string(&all).unwrap()).unwrap();
    }
}

#[cfg(test)]
mod credit_tests {
    use super::*;
    #[test]
    fn the_scripters_credit_comes_along() {
        let d = std::env::temp_dir().join("steamytoy-credit-test"); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let src = d.join("clip.funscript"); let video = d.join("clip.mp4"); std::fs::write(&video, b"x").unwrap();
        let pts = [(0.0, 0.0), (500.0, 80.0), (900.0, 0.0)];
        let read = |p: &Path| -> serde_json::Value { serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap() };
        std::fs::write(&src, "\u{feff}{\"metadata\":{\"creator\":\"Somebody\",\"license\":\"Free\",\"script_url\":\"https://example.org/1\",\"tags\":[\"handy\"],\"notes\":\"for the Handy\",\"performers\":[\"A\"]},\"actions\":[]}").unwrap();
        let (p, beside) = save("k", &video, "vibrate", true, serde_json::json!({ "from": src.to_str().unwrap() }), &pts).unwrap();
        let m = read(&p)["metadata"].clone();
        assert!(beside && m["creator"] == "Somebody" && m["license"] == "Free" && m["script_url"] == "https://example.org/1" && m["performers"][0] == "A", "{m}");
        let words = m["description"].as_str().unwrap();
        assert!(words.contains("steamyfix") && words.ends_with("The original is by Somebody."), "{words}");
        assert!(m["tags"].is_null() && m["notes"].is_null() && m["steamyfix"].is_object(), "{m}");
        // nobody named, steamytoy's own, or a file that's gone: nothing made up
        for t in [r#"{"metadata":{"creator":" "}}"#, r#"{"metadata":{"creator":"steamytoy auto-gen"}}"#, r#"{"actions":[]}"#, "no json"] { std::fs::write(&src, t).unwrap(); assert!(credit_of(&src).is_empty(), "{t}"); }
        assert!(credit_of(&d.join("gone.funscript")).is_empty());
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn every_kind_says_how_it_was_made() {
        use crate::autoscript::made_from;
        assert!(made_from("pro").contains("picture") && !made_from("classic").contains("AI") && made_from("joi").contains("words"));
    }
}
