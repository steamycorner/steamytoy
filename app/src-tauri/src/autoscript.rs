//! steamyscript: builds a funscript from a video's audio (beats and loudness peaks → movements).
//! Sound isn't motion – this works well for music, beats, moans and rhythmic talking, and weakly for
//! quiet videos.

//! The audio is decoded by the window's video engine (it handles every format the player plays,
//! HEVC included) and arrives here as two curves, one value per 10 ms.

use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Frames per second of the analysis (one frame = 10 ms).
const FPS: f64 = 100.0;

/// The frequency bands the window measures (Hz). The audio is analysed at 8 kHz, so 4 kHz is the top.
pub const BANDS: [(f64, f64); 7] =
    [(20.0, 60.0), (60.0, 120.0), (120.0, 250.0), (250.0, 500.0), (500.0, 1000.0), (1000.0, 2000.0), (2000.0, 4000.0)];

/// The audio, boiled down to curves (one value per 10 ms). Kept in memory while tuning.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Envelope {
    /// whole spectrum energy
    pub full: Vec<f32>,
    /// low end (< ~150 Hz) – used when no bands were measured
    #[serde(default)]
    pub low: Vec<f32>,
    /// energy per frequency band (see BANDS)
    #[serde(default)]
    pub bands: Vec<Vec<f32>>,
    /// (1.212.0) the five fine ears of `roll.rs`, one letter per 2.5 ms (empty: heard before 1.212.0, or by the window)
    #[serde(default)]
    pub ears: Vec<String>,
    /// kept before 1.212.0: a Beat can't hear the rolls in it, so the video's sound is read once more before one is written
    #[serde(skip)]
    pub old: bool,
    /// the clip repeats: how long one round is (ms), 0 = it doesn't (1.14.0, round.rs)
    #[serde(skip)]
    pub round: f64,
    /// this is that many rounds in a row (0 = just the video)
    #[serde(skip)]
    pub copies: usize,
}

/// (bug hunt F57 / F5) A range in Hz that can always be used: `lo` 20 … 3600, `hi` at least a tenth above it, at most 4000.
/// Before, `lo` could be 3900: a tenth above that is 4290, more than the 4000 allowed, and `clamp` crashed the thread that
/// listens (sound mode's "From" slider reaches 4000 and the value is saved). Not-a-number counts as the widest range.
pub(crate) fn band_range(lo: f64, hi: f64) -> (f64, f64) {
    let lo = if lo.is_finite() { lo.clamp(20.0, 3600.0) } else { 20.0 };
    let hi = if hi.is_finite() { hi.clamp(lo * 1.1, 4000.0) } else { 4000.0 };
    (lo, hi)
}

/// Share of each band inside [lo, hi] Hz (on a log scale, the way we hear pitch).
pub fn band_weights(lo: f64, hi: f64) -> [f64; 7] {
    let (lo, hi) = band_range(lo, hi);
    let mut w = [0.0; 7];
    for (i, &(a, b)) in BANDS.iter().enumerate() {
        w[i] = ((b.ln().min(hi.ln()) - a.ln().max(lo.ln())) / (b.ln() - a.ln())).clamp(0.0, 1.0);
    }
    w
}

impl Envelope {
    pub(crate) fn len(&self) -> usize {
        let mut n = self.full.len();
        if self.bands.len() == BANDS.len() {
            for b in &self.bands {
                n = n.min(b.len());
            }
        } else {
            n = n.min(self.low.len());
        }
        n
    }

    /// Energy inside [lo, hi] Hz: each band counts with the share of it that lies in the range
    /// (on a log scale, the way we hear pitch).
    pub(crate) fn range_energy(&self, lo: f64, hi: f64, n: usize) -> Vec<f64> {
        if self.bands.len() != BANDS.len() {
            return self.low[..n].iter().map(|&x| x as f64).collect();
        }
        let (lo, hi) = band_range(lo, hi);
        let w: Vec<f64> = BANDS
            .iter()
            .map(|&(a, b)| ((b.ln().min(hi.ln()) - a.ln().max(lo.ln())) / (b.ln() - a.ln())).clamp(0.0, 1.0))
            .collect();
        (0..n).map(|i| self.bands.iter().zip(&w).map(|(b, w)| b[i] as f64 * w).sum()).collect()
    }

    /// "Follow the sound" with layers (0.24.0): the kick (lowest bands), the snare (its body and its crack) and
    /// voices (the middle) mixed with their own weights.
    pub(crate) fn layer_energy(&self, kick: f64, snare: f64, voice: f64, n: usize) -> Vec<f64> {
        if self.bands.len() != BANDS.len() {
            return self.low[..n].iter().map(|&x| x as f64).collect();
        }
        const K: [f64; 7] = [1.0, 1.0, 0.3, 0.0, 0.0, 0.0, 0.0];
        const S: [f64; 7] = [0.0, 0.0, 1.0, 0.3, 0.0, 0.6, 0.8];
        const V: [f64; 7] = [0.0, 0.0, 0.0, 0.8, 1.0, 0.8, 0.3];
        let (k, s, v) = (kick.clamp(0.0, 1.0), snare.clamp(0.0, 1.0), voice.clamp(0.0, 1.0));
        let w: Vec<f64> = (0..7).map(|i| K[i] * k + S[i] * s + V[i] * v).collect();
        if w.iter().sum::<f64>() < 1e-6 { return vec![0.0; n]; }
        (0..n).map(|i| self.bands.iter().zip(&w).map(|(b, w)| b[i] as f64 * w).sum()).collect()
    }
}

/// The sliders of the steamyscript panel. All 0..1.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct AutoParams {
    /// how small a beat may be and still count
    pub sensitivity: f64,
    /// how many movements: few (slow) … many (fast)
    pub density: f64,
    /// how high the movements go
    pub depth: f64,
    /// lowest point (vibration never goes below this)
    pub floor: f64,
    /// 0 = height follows how loud each beat is, 1 = every movement the same height
    pub evenness: f64,
    /// only beats in this frequency range count (Hz) – e.g. 30–150 = just the bass
    pub freq_lo: f64,
    pub freq_hi: f64,
    /// "sound" = the line follows the loudness curve of the chosen frequencies (a boom with a soft
    /// tail gives a fast rise and a slow fall); "beats" = one up-and-down movement per detected beat;
    /// "rhythm" = on the music's beat grid, shaped by its sections – hard on the drops (rhythm.rs)
    pub shape: String,
    /// which kind of toy this version is made for: "vibrate" | "stroke" ("" = made before there were two versions)
    pub toy: String,
    /// average loudness per frequency band (dB, see BANDS) – saved so the little spectrum shows right away
    /// when the video is opened again, without reading the audio first ([] = not known)
    pub bands: Vec<f64>,
    /// "On the beat" edge mode: every other drop is held back (the last one always hits)
    pub edge: bool,

    // ---- 0.24.0: song parts ("On the beat") – the defaults play exactly as before
    /// strength per part (0 … 1.5, 1 = as is)
    pub mix_groove: f64,
    pub mix_build: f64,
    pub mix_drop: f64,
    pub mix_break: f64,
    /// speed per part: 0.5 = every other beat, 1 = as is, 2 = double time
    pub spd_groove: f64,
    pub spd_build: f64,
    pub spd_drop: f64,
    /// how a build-up winds up: 0 = late (stays calm long), 0.5 = even, 1 = early (racing to the drop)
    pub build_ramp: f64,
    /// the first beat of a drop: "hit" (as is) | "soft" | "burst" | "slam" (hold back a beat, then all in)
    pub drop_impact: String,
    /// breaks: "auto" (as is) | "silent" | "waves" | "hold"
    pub breaks: String,
    /// 0 = the same all through, 1 = calm start, strongest at the end
    pub progression: f64,
    /// a calm moment (20 s) every … minutes (0 = never)
    pub rest_min: f64,
    // ---- groove
    /// beat 1 of a bar stronger, the others softer (0 = off)
    pub accent: f64,
    /// every hit earlier (−) or later (+), ms
    pub push_ms: f64,
    /// a drum roll at the end of every … bars (0 = off, 4, 8)
    pub fills: f64,
    /// small changes from beat to beat (0 = none)
    pub variety: f64,
    // ---- hit shape
    /// vibrator: 0 = sharp hit (as is) … 1 = swells into the beat
    pub hit_soft: f64,
    /// vibrator: how long a hit rings out – 0 = short, 0.5 = as is, 1 = long
    pub tail: f64,
    // ---- layers ("Follow the sound")
    pub layers: bool,
    pub layer_kick: f64,
    pub layer_snare: f64,
    pub layer_voice: f64,
    /// 0.26.3: the points were written by hand (who – e.g. "Claude"), not made from these settings. "" = made by steamytoy.
    pub handmade: String,
    // ---- 0.27.0 "one click, like a person scripted it"
    /// phrasing: the song's 8-bar phrases (a big hit at each start, a roll before it), where a drop really starts, a
    /// quiet moment right before each drop, breather bars, a stronger last drop
    pub phrasing: bool,
    /// the hard cuts in the video's picture (ms) – the beats on them are accented
    pub cuts: Vec<f64>,
    /// how much the cuts are felt (0 … 1)
    pub cut_accent: f64,
    /// the picture was looked at for cuts (so an empty list means: none found)
    pub cuts_done: bool,
    /// (1.207.0) the fast ones are among them
    pub cuts_fast: bool,
    /// "auto": pick a recipe from what it heard (new steamyscripts); "" = use the settings as they are
    pub auto_recipe: String,
    /// who made it: "" = Beat; "gen" (Pro) and "grind" are older scripts
    pub engine: String,
    /// (always 1: how new a script is says versions.rs)
    pub engine_gen: u32,
    /// steamytoy Pro: Beat This!'s beats (ms) – the beat grid for the music when `beat_ai` is on
    #[serde(default)]
    pub ext_beats: Vec<f64>,
    #[serde(default)]
    pub beat_ai: bool,
    /// (1.105.0, TODO 122) Beat looks at the video: where it's bare, (from ms, to ms, how much 0 … 1); None = not looked at
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub show: Option<Vec<(f64, f64, f64)>>,
    /// (1.106.0, TODO 124) and everything else its eyes saw: how much it teases, how near, what bounces, the hottest moment
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub look: Option<crate::seen::Sees>,
    /// Beat plays the video's story with it
    #[serde(default = "yes")]
    pub eyes: bool,
    /// (1.112.0, the user: "is it possible to have switches that turn all of of those extra things off so I can get to a point like it was
    /// before") what Beat leaves out: "ladder", "spikes", "finale", "stronger" (only from before 1.191.0), "cuts", "pace", "every" (1.141.0), "between" and "wild" (1.147.0). Empty: everything is on
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plain: Vec<String>,
    /// an older steamyjoiscript (none are made any more since 1.109.0): only that it is one
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub joi: Option<JoiMark>,
    /// (1.115.0, TODO 132, the user: "hero is just a skin for beat. with the extra tracking") a cockhero's beat bar: its dots are
    /// the beats (each one hit), no dots = a rest; everything else Beat does stays. Some = a steamyheroscript
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bar: Option<crate::bar::Bar>,
    /// (1.116.0, TODO 133) the whole steamyheroscript moved earlier (−) or later (+), ms: the user lines the blinks up with the video.
    /// (1.131.0, TODO 187 pick 6) a Beat's whole line too ("On the beat?")
    #[serde(default, skip_serializing_if = "is_zero")]
    pub hero_shift: f64,
    /// (1.131.0, TODO 187 picks 1, 2, 3) a Hero made since then: how strong each hit is follows the song (`hero_story`; plain "song",
    /// "finale" switch a part off, `edge` holds every other drop back). Older Hero scripts stay as they were
    #[serde(default, skip_serializing_if = "is_false")]
    pub hero_more: bool,
    /// (1.116.3, the user: "let me have a slider that can modify the thiccness of each hit") how long each of Hero's hits stays up, ms (0 = 40)
    #[serde(default, skip_serializing_if = "is_zero")]
    pub hero_width: f64,
    /// (1.120.0, the user's drawing "Is it possible to have more option for the script peaks?") the shape of each Hero hit:
    /// 0 a block (as before), 1 a spike with soft tails, 2 a peak, 3 a step with shoulders. (1.151.0, the user: "add the other new hit
    /// shapes from beats into hero aswell") 4 fade, 5 swell, 6 bell, 7 kick, 8 double, 9 throb: `HERO_SHAPES`, drawn by Beat's own code
    #[serde(default, skip_serializing_if = "is_zero_u8")]
    pub hero_shape: u8,
    /// (1.149.0, the user: "Heros shape picker and give it way more options") the shape of each of Beat's hits on a vibrator:
    /// `rhythm::hits::SHAPES` ("" = "fade": straight up, a short top, a long soft fall)
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub beat_shape: String,
    /// (1.198.0, TODO 292, the user: "I want to be able to draw my own hit shape and save it.") this script's own copy of the shape the user
    /// drew; it counts with `beat_shape` "own" (Beat) or `hero_shape` 10 (Hero), on a vibrator
    #[serde(default, skip_serializing_if = "Option::is_none", deserialize_with = "crate::shapes::maybe")]
    pub shape_own: Option<crate::shapes::OwnShape>,
    /// (1.123.0, TODO 141, idea 006, the user: "you can add your own spikes while you play the hero script in gen ... the original version of
    /// it needs to be saved somewhere, so we can compare"): the user's own hits (ms on the bar's own time, before hero_shift) and the bar's
    /// beats they took out. What Hero read stays in `bar`, so how Hero made it is always kept with the script and goes with it
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hero_add: Vec<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hero_drop: Vec<f64>,
    /// "What plays: As Hero made it": the user's changes are kept but left out
    #[serde(default, skip_serializing_if = "is_false")]
    pub hero_plain: bool,
    /// (1.192.0, TODO 276, the user: "select if we want each new section be increasengly stronger in power or in width or both") Hero:
    /// what grows from section to section (`Grow`, a rule that fits any video; it goes with a style). None = every hit alike, as before
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hero_grow: Option<Grow>,
    /// … and what belongs to this video only, on the bar's own time like `hero_add`: your own height for a section ([a moment in it, %]),
    /// where you split one, and the breaks you joined over
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hero_own: Vec<[f64; 2]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hero_cuts: Vec<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub hero_joins: Vec<f64>,
    /// (1.137.0, research 3·5) the beat the user set in "The beat": [BPM, beat one in ms]. `ext_beats` then holds its grid
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub beat_mine: Option<[f64; 2]>,
    /// (1.125.0, TODO 139, the user: "Bring back the ability to generate fix, beat and now also hero scripts for strokers") a stroker:
    /// −1 = slow down / fast up … 0 = as is … 1 = fast down / slow up
    #[serde(default, skip_serializing_if = "is_zero")]
    pub stroke_tilt: f64,
    /// a stroker, fast songs: 0 = every other beat, 1 = every beat with shorter strokes
    #[serde(default, skip_serializing_if = "is_zero")]
    pub short_fast: f64,
    /// a stroker script made since 1.125.0 (by today's code): made again from its settings. Without it a stroker script is one from
    /// before 1.109.0 and plays as it is (`retired`)
    #[serde(default, skip_serializing_if = "is_false")]
    pub stroke2: bool,
    /// (1.161.0) the style this script is in: "own:<id>" (one of the user's, `Style::id`) or "built:gentle" …; "" = made before, or none
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub style: String,
    /// … and for a built-in one what it had set when it was put on (a new Beat picks a recipe of its own), so the window can say what changed since
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style_at: Option<serde_json::Value>,
}
fn is_false(x: &bool) -> bool { !*x }
/// (1.128.0, TODO 177, research 8: "no beat here" is an answer) fewer than four beats on their own, with a rest's gap on both sides
/// (the same gap `bar::rests` uses: 2.5 usual beats, at least 1.5 s), aren't a rhythm: a flash or a cut in a quiet stretch. They go,
/// and the toy rests there. Only the bar's own beats; your + stay
pub fn no_lone_beats(beats: &[f64]) -> Vec<f64> {
    if beats.len() < 8 { return beats.to_vec(); }
    let mut g: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).collect(); g.sort_by(f64::total_cmp);
    let long = (2.5 * g[g.len() / 2]).max(1500.0);
    let slow = crate::bar::slow_beat(beats);   // (1.150.5, CLIP 0488: a beat every 1.9 s in the calm parts is a rhythm too)
    let mut out = vec![]; let mut run: Vec<f64> = vec![];
    for (i, &b) in beats.iter().enumerate() {
        if run.last().is_some_and(|&l| b - l > long) && !slow[i - 1] { if run.len() >= 4 { out.extend(&run); } run.clear(); }
        run.push(b);
    }
    if run.len() >= 4 { out.extend(&run); }
    out
}
/// (1.123.0) the bar's beats with the user's + and − (a dropped beat is one within 1 ms of a kept drop)
pub fn hero_beats(beats: &[f64], p: &AutoParams) -> Vec<f64> {
    if p.hero_plain || (p.hero_add.is_empty() && p.hero_drop.is_empty()) { return beats.to_vec(); }
    let mut v: Vec<f64> = beats.iter().copied().filter(|t| !p.hero_drop.iter().any(|d| (t - d).abs() < 1.0)).chain(p.hero_add.iter().copied().filter(|t| *t >= 0.0)).collect();
    v.sort_by(|a, b| a.total_cmp(b)); v.dedup_by(|a, b| (*a - *b).abs() < 1.0); v
}
fn is_zero_u8(x: &u8) -> bool { *x == 0 }
fn is_zero(x: &f64) -> bool { *x == 0.0 }
/// (1.192.0) *Harder every section*: what grows ("" = off, power, width, both), the power of the first and the last section in %, how
/// thick the last one's hits are in ms (the first one's = `hero_width`), how it climbs (even, slow, fast, waves), and inside a section too
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Grow { pub what: String, pub from: f64, pub to: f64, pub last: f64, pub curve: String, pub inside: bool,
    /// (1.193.0) what makes a hit strong: "" = its section, one after the other, "close" = how close the hits sit
    pub by: String }
impl Default for Grow { fn default() -> Self { Self { what: String::new(), from: 40.0, to: 100.0, last: 0.0, curve: "even".into(), inside: false, by: String::new() } } }
/// (1.193.0, TODO 282, the user: "why is there not a mode that automatically makes close sitting hits way stronger, because those are usually
/// the exciting and most sexy parts") how close every hit sits to its neighbours, 0 (the loosest of this script) to 1 (the closest), from the
/// hits alone: mostly its own nearest neighbour, a bit the passage around it, so one odd gap in a slow part doesn't jump all the way up.
/// One steady rhythm has no close ones: all 1. A break counts for nobody
pub fn hero_close(beats: &[f64]) -> Vec<f64> {
    let n = beats.len(); if n < 3 { return vec![1.0; n]; }
    let gaps: Vec<f64> = beats.windows(2).map(|w| (w[1] - w[0]).max(40.0)).collect();
    let mut by = gaps.clone(); by.sort_by(f64::total_cmp); let long = (2.5 * by[by.len() / 2]).max(1500.0);
    let near: Vec<Option<f64>> = (0..n).map(|i| [i.checked_sub(1).map(|k| gaps[k]), gaps.get(i).copied()].into_iter().flatten().filter(|g| *g <= long).reduce(f64::min).map(f64::ln)).collect();
    let mut known: Vec<f64> = near.iter().flatten().copied().collect(); if known.len() < 3 { return vec![1.0; n]; }
    known.sort_by(f64::total_cmp); let at = |q: f64| known[((known.len() - 1) as f64 * q).round() as usize];
    let (fast, slow) = (at(0.03), at(0.97)); if slow - fast < 0.18 { return vec![1.0; n]; }   // (under 20 % apart: one rhythm)
    let own: Vec<f64> = near.iter().map(|g| g.map_or(0.0, |g| ((slow - g) / (slow - fast)).clamp(0.0, 1.0))).collect();
    // the passage: the hits up to two seconds away on both sides, the nearer the more
    let mut out: Vec<f64> = (0..n).map(|i| {
        let (mut sum, mut all) = (0.0, 0.0); let mut add = |k: usize| { let w = 1.0 - (beats[k] - beats[i]).abs() / 2000.0; if w <= 0.0 { return false; } sum += w * own[k]; all += w; true };
        for k in (0..=i).rev() { if !add(k) { break; } } for k in i + 1..n { if !add(k) { break; } }
        0.7 * own[i] + 0.3 * sum / f64::max(all, 1e-9)
    }).collect();
    let (lo, hi) = out.iter().fold((1.0_f64, 0.0_f64), |a, v| (a.0.min(*v), a.1.max(*v)));
    if hi - lo > 0.05 { for v in &mut out { *v = (*v - lo) / (hi - lo); } }
    out
}
/// (1.192.0) one of Hero's sections: its first and last hit, and from where to where a moment belongs to it (ms on the bar's own time)
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Section { pub a: f64, pub b: f64, pub lo: f64, pub hi: f64, pub n: usize,
    /// (1.193.0) each hit: when, how close it sits (`hero_close`), the most its thickness may be (`close_room`). Only for the window's picture
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub hits: Vec<[f64; 3]> }
/// (1.193.0) how thick close hit `i` may get: the motor keeps 90 ms to come down before the next one, so they never melt into one buzz
fn close_room(beats: &[f64], i: usize) -> f64 { beats.get(i + 1).map_or(300.0, |n| ((n - beats[i] - 90.0) / 10.0).floor() * 10.0).clamp(20.0, 300.0) }
/// Hero's sections with every hit's closeness, for the window
pub fn hero_sections_seen(beats: &[f64], p: &AutoParams) -> Vec<Section> {
    let (close, mut i, mut out) = (hero_close(beats), 0, hero_sections(beats, p));
    for s in &mut out { s.hits = (i..i + s.n).map(|k| [beats[k], (close[k] * 1000.0).round() / 1000.0, close_room(beats, k)]).collect(); i += s.n; }
    out
}
/// (1.192.1, the user: "why is it so bad at seeing the section when i can so easily spot them", "it should only look at the script") where the
/// script's rhythm changes, from nothing but its hits: the distances are put into groups of like ones, then every stretch between two breaks is
/// cut where the mix of those groups becomes another one (the fewest cuts that explain it, `CUT` = what a cut has to be worth). fast-fast-slow
/// over and over is one mix, so one section. No section under `LEAST` ms. Gives the index of the first hit after each cut
fn rhythm_cuts(hits: &[f64], from: usize, to: usize, kind: &[usize], kinds: usize) -> Vec<usize> {
    const CUT: f64 = 14.0; const LEAST: f64 = 8000.0;
    let n = to - from; if n < 9 || hits[to - 1] - hits[from] < 2.0 * LEAST { return vec![]; }
    let n = n - 1;   // (distances)
    let mut pre = vec![vec![0usize; kinds]; n + 1]; for i in 0..n { pre[i + 1] = pre[i].clone(); pre[i + 1][kind[from + i]] += 1; }
    let ln: Vec<f64> = (0..=n).map(|x| if x < 2 { 0.0 } else { x as f64 * (x as f64).ln() }).collect();
    let mut cost = vec![f64::INFINITY; n + 1]; let mut back = vec![0usize; n + 1]; cost[0] = 0.0;
    for j in 1..=n { for i in 0..j {
        if hits[from + j] - hits[from + i] < LEAST { break; }
        if cost[i].is_infinite() { continue; }
        let c = cost[i] + CUT + ln[j - i] - (0..kinds).map(|q| ln[pre[j][q] - pre[i][q]]).sum::<f64>();
        if c < cost[j] { cost[j] = c; back[j] = i; }
    } }
    let mut out = vec![]; let mut j = back[n];
    while j > 0 {
        // a longer wait right at the change belongs between the two (one of its own kind: not a wait the new rhythm has all the time)
        let k = from + j; let gap = |k: usize| hits[k] - hits[k - 1]; let mut best = k;
        let alone = |q: usize| (q.saturating_sub(6).max(from + 1)..=(q + 6).min(to - 1)).all(|x| x == q || gap(q) > 1.25 * gap(x));
        if let Some(q) = ((from + 3).max(k.saturating_sub(3))..=(to - 3).min(k + 3)).find(|q| alone(*q)) { best = q; }
        out.push(best); j = back[j];
    }
    out
}
/// Groups of like distances (up to 22 % apart), the biggest group first; what's left over is one more
fn gap_kinds(gaps: &[f64]) -> (Vec<usize>, usize) {
    let mut left: Vec<usize> = (0..gaps.len()).collect(); left.sort_by(|a, b| gaps[*a].total_cmp(&gaps[*b]));
    let mut kind = vec![0; gaps.len()]; let mut k = 0;
    while !left.is_empty() && k < 9 {
        let (mut best, mut j) = ((0, 0), 0);
        for i in 0..left.len() { while j < left.len() && gaps[left[j]] <= gaps[left[i]] * 1.22 { j += 1; } if j - i > best.1 - best.0 { best = (i, j); } }
        if best.1 == best.0 { break; }
        for q in left.drain(best.0..best.1) { kind[q] = k; } k += 1;
    }
    for q in left { kind[q] = k; }
    (kind, k + 1)
}
/// Hero's sections, from the script's hits alone: a new one after every break and (1.192.1) wherever the rhythm changes. Fewer than four
/// hits between two breaks aren't one (as in `no_lone_beats`), they belong to the next. Then the user's word: sections joined, sections split
pub fn hero_sections(beats: &[f64], p: &AutoParams) -> Vec<Section> {
    let n = beats.len(); let (Some(&first), Some(&last)) = (beats.first(), beats.last()) else { return vec![] };
    let upto = |t: f64| beats.partition_point(|b| *b < t);
    let mut heads: Vec<usize> = vec![]; let mut from = 0;
    for r in crate::bar::rests(beats, last).iter().filter(|r| r.0 > first) { let k = upto((r.0 + r.1) / 2.0); if k - from >= 4 { heads.push(k); from = k; } }
    if n - from < 4 { heads.pop(); }
    let (kind, kinds) = gap_kinds(&beats.windows(2).map(|w| w[1] - w[0]).collect::<Vec<_>>());
    let mut ends = vec![0]; ends.extend(&heads); ends.push(n);
    for w in ends.windows(2) { heads.extend(rhythm_cuts(beats, w[0], w[1], &kind, kinds)); }
    let mut at: Vec<f64> = heads.into_iter().filter(|&k| !p.hero_joins.iter().any(|j| *j >= beats[k - 1] - 1.0 && *j <= beats[k] + 1.0)).map(|k| (beats[k - 1] + beats[k]) / 2.0)
        .chain(p.hero_cuts.iter().copied().filter(|c| *c > first && *c <= last)).collect();
    at.sort_by(f64::total_cmp); at.push(f64::MAX);
    let mut out: Vec<Section> = vec![]; let (mut lo, mut i) = (f64::MIN, 0);
    for hi in at { let k = if hi == f64::MAX { n } else { upto(hi) }; if k > i { out.push(Section { a: beats[i], b: beats[k - 1], lo, hi, n: k - i, hits: vec![] }); lo = hi; i = k; } }
    out
}
/// How strong (0 … 1 of the hit's full height) and how thick (ms) every beat's hit is, or None: every one alike
pub fn hero_climb(beats: &[f64], p: &AutoParams) -> Option<Vec<(f64, f64)>> {
    // (1.193.0, the user: "i legit have not figured out how to change only one section") only a height of yours, no rule: the others stay full
    let mine = Grow { what: "power".into(), from: 100.0, ..Default::default() };
    let g = match p.hero_grow.as_ref().filter(|g| matches!(g.what.as_str(), "power" | "width" | "both")) { Some(g) => g, None if !p.hero_own.is_empty() => &mine, None => return None };
    let secs = hero_sections(beats, p); let n = secs.len(); if n == 0 { return None; }
    let (pow, wid) = (g.what != "width", g.what != "power");
    let first = if p.hero_width > 0.0 { p.hero_width.clamp(20.0, 400.0) } else { 40.0 }; let last = g.last.max(first);
    let (from, to) = (g.from.clamp(10.0, 100.0), g.to.clamp(10.0, 100.0));
    let curve = |x: f64| match g.curve.as_str() { "slow" => x * x, "fast" => 1.0 - (1.0 - x) * (1.0 - x), _ => x };
    if g.by == "close" {   // (1.193.0) the closer, the stronger; a height of yours is its section's strongest hit, the others keep their distance to it
        let c: Vec<f64> = hero_close(beats).into_iter().map(curve).collect(); let mut out = Vec::with_capacity(beats.len()); let mut i = 0;
        for s in &secs {
            let own = p.hero_own.iter().find(|o| o[0] >= s.lo && o[0] < s.hi).map(|o| o[1]);
            let rule = |k: usize| if pow { from + (to - from) * c[k] } else { 100.0 }; let top = (i..i + s.n).map(rule).fold(1.0, f64::max);
            for k in i..i + s.n {
                let v = own.map_or(rule(k), |o| rule(k) * o / top);
                let w = if wid { (((first + (last - first) * c[k]) / 10.0).round() * 10.0).min(close_room(beats, k).max(first)).clamp(20.0, 300.0_f64.max(first)) } else { first };
                out.push((v.clamp(5.0, 100.0) / 100.0, w));
            }
            i += s.n;
        }
        return Some(out);
    }
    let step = 1.0 / (n.max(2) - 1) as f64;
    let mut out = Vec::with_capacity(beats.len()); let mut i = 0;
    for &t in beats {
        while i + 1 < n && t >= secs[i].hi { i += 1; }
        let s = &secs[i]; let x = if s.b > s.a { ((t - s.a) / (s.b - s.a)).clamp(0.0, 1.0) } else { 1.0 };
        let own = p.hero_own.iter().find(|o| o[0] >= s.lo && o[0] < s.hi).map(|o| o[1]);
        // one section only climbs through itself; else each stands on its step, and with `inside` starts a bit under it
        let mut c = if n == 1 { curve(x) } else { curve(i as f64 * step) };
        if n > 2 && g.curve == "waves" && (n - 1 - i) % 2 == 1 { c = (c - 1.5 * step).max(0.0); }
        let under = if g.inside && n > 1 { (1.0 - x) * 0.6 * step } else { 0.0 }; c = (c - under).max(0.0);
        let mut v = if pow { from + (to - from) * c } else { 100.0 };
        if let Some(o) = own { v = o - under * (to - from).max(0.0) * (pow as u8 as f64); }
        let w = if wid { (((first + (last - first) * c) / 10.0).round() * 10.0).clamp(20.0, 300.0_f64.max(first)) } else { first };
        out.push((v.clamp(5.0, 100.0) / 100.0, w));
    }
    Some(out)
}
/// Reads the orders and the words an older steamyjoiscript has inside as "it's one"
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct JoiMark {}

/// (1.109.0) A script steamytoy doesn't make any more: from Pro, from the spoken words, or for a stroker. It plays, can be edited,
/// exported and deleted; it is never made again from its settings.
pub fn retired(p: &AutoParams) -> bool { p.joi.is_some() || !p.engine.is_empty() || (p.toy == "stroke" && !p.stroke2) }
impl Default for AutoParams {
    fn default() -> Self {
        Self { sensitivity: 0.5, density: 0.5, depth: 0.9, floor: 0.0, evenness: 0.3, freq_lo: 30.0, freq_hi: 250.0, shape: "sound".into(), toy: String::new(), bands: vec![], edge: false,
               mix_groove: 1.0, mix_build: 1.0, mix_drop: 1.0, mix_break: 1.0, spd_groove: 1.0, spd_build: 1.0, spd_drop: 1.0,
               build_ramp: 0.5, drop_impact: "hit".into(), breaks: "auto".into(), progression: 0.0, rest_min: 0.0,
               accent: 0.0, push_ms: 0.0, fills: 0.0, variety: 0.0, hit_soft: 0.0, tail: 0.5,
               layers: false, layer_kick: 1.0, layer_snare: 0.5, layer_voice: 0.0, handmade: String::new(),
               phrasing: true, cuts: vec![], cut_accent: 0.6, cuts_done: false, cuts_fast: false, auto_recipe: String::new(),
               engine: String::new(), engine_gen: 0, ext_beats: vec![], beat_ai: false, show: None, look: None, eyes: true, plain: vec![], joi: None, bar: None, beat_mine: None, hero_shift: 0.0, hero_more: false, hero_width: 0.0, hero_shape: 0, beat_shape: String::new(), shape_own: None, hero_add: vec![], hero_drop: vec![], hero_plain: false, hero_grow: None, hero_own: vec![], hero_cuts: vec![], hero_joins: vec![],
               stroke_tilt: 0.0, short_fast: 0.0, stroke2: false, style: String::new(), style_at: None }
    }
}

/// The kinds a steamyscript can be made for. "any" = an older steamyscript without a kind (works for both).
pub const KINDS: [&str; 3] = ["vibrate", "stroke", "any"];
fn yes() -> bool { true }

/// "vibrate" → "vibe", "stroke" → "stroke" (the word at the end of the file name); "any" → none
fn kind_word(kind: &str) -> Option<&'static str> {
    match kind {
        "vibrate" => Some("vibe"),
        "stroke" => Some("stroke"),
        _ => None,
    }
}

/// Which saved version to play for a toy: its own kind, else an older one without a kind, else the other kind.
/// The version to play. `want` is a toy kind ("vibrate" / "stroke"), optionally with the way it was made: "+pro"
/// (steamygen Pro) or "+classic". 1.3.18: Classic and Pro versions of the same kind live side by side – a Pro one's
/// slot is "<kind>+pro". Without a wish for the way, the newer file of the two plays.
pub fn pick_version<'a>(versions: &'a [(String, String)], want: &str) -> Option<&'a (String, String)> {
    let (wk, eng) = want.split_once('+').unwrap_or((want, ""));
    let mtime = |p: &str| std::fs::metadata(p).and_then(|m| m.modified()).ok();
    for k in [wk, "any"] {
        let c: Vec<&(String, String)> = versions.iter().filter(|v| kind_of_slot(&v.0) == k).collect();
        if c.is_empty() { continue; }
        let pref = if eng.is_empty() { None } else { c.iter().find(|v| way_of_slot(&v.0) == eng).copied() };
        return pref.or_else(|| c.iter().copied().max_by_key(|v| mtime(&v.1)));
    }
    versions.first()
}
/// "vibrate+pro" → "vibrate"
pub fn kind_of_slot(s: &str) -> &str { s.split('+').next().unwrap_or(s) }
/// how a version was made: "classic", "pro" or (1.18.0) "joi"
pub fn way_of_slot(s: &str) -> &'static str { if s.ends_with("+pro") { "pro" } else if s.ends_with("+joi") { "joi" } else if s.ends_with("+hero") { "hero" } else { "classic" } }
pub fn way_of(p: &AutoParams) -> &'static str { if p.joi.is_some() { "joi" } else if p.engine == "gen" { "pro" } else if p.bar.is_some() { "hero" } else { "classic" } }
pub fn slot_for(kind: &str, way: &str) -> String { if way == "classic" { kind.to_string() } else { format!("{kind}+{way}") } }
/// the order they're listed in: Classic, Pro, JOI
pub fn way_rank(s: &str) -> u8 { match way_of_slot(s) { "classic" => 0, "hero" => 1, "pro" => 2, _ => 3 } }
/// "steamyscript", "steamyproscript", "steamyjoiscript"
pub fn way_word(way: &str) -> &'static str { match way { "joi" => "steamyjoiscript", "pro" => "steamyproscript", "hero" => "steamyheroscript", _ => "steamybeatscript" } }
/// 1.76.3 – how it was made, in the file's own description (until then every kind said "from the video's audio")
pub fn made_from(way: &str) -> &'static str {
    match way {
        "joi" => "Made by steamytoy from the spoken words in the video.",
        "hero" => "Made by steamytoy from the video's beat bar and its sound.",
        "pro" => "Made by steamytoy from the video's picture and sound, with AI on the maker's own PC.",
        _ => "Made by steamytoy from the video's sound.",
    }
}
/// How the script at `path` was made, by its name, else by what's inside
pub fn way_of_path(path: &str) -> &'static str {
    let stem = std::path::Path::new(path).file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    // (1.19.0: "Mistress JOI.funscript" is a video's name, not steamytoy's word: what's inside says it)
    if !stem.contains("steamy") && [" joi", " pro", " gen"].iter().any(|x| stem.ends_with(x)) { if let Some(a) = read_params(std::path::Path::new(path)) { return way_of(&a); } }
    // (1.117.1: a second draft is "Clip steamyheroscript vibe 2": the number at the end hid the way, and it counted as Beat)
    let n = stem.trim_end_matches(|c: char| c.is_ascii_digit());
    let stem = if n.len() < stem.len() && n.ends_with(' ') { n.trim_end().to_string() } else { stem };
    let base = stem.strip_suffix(" vibe").or_else(|| stem.strip_suffix(" stroke")).unwrap_or(&stem);
    if base.ends_with(" joi") || base.ends_with(" steamyjoiscript") { return "joi"; }
    if base.ends_with(" hero") || base.ends_with(" steamyheroscript") { return "hero"; }
    // (1.118.1, the user on CLIP 0502: "It still says beat script") an exported one has a plain name ("Clip.vib.funscript"): what's inside says it
    if !base.contains("steamy") { if let Some(a) = read_params(std::path::Path::new(path)) { return way_of(&a); } }
    if !is_pro_path(path) { return "classic"; }
    if base.ends_with(" steamyproscript") || base.ends_with(" pro") { return "pro"; }
    if std::fs::read(path).is_ok_and(|b| b.windows(7).any(|w| w == br#""joi":{"#)) { "joi" } else { "pro" }
}
/// A steamyscript made by steamygen Pro? Its name says " pro" (1.3.18) or " gen" (before 0.28.13); else the settings
/// inside say engine "gen" (0.28.13 – 1.3.17 named both the same) – looked up as text, without reading the JSON.
pub fn is_pro_path(path: &str) -> bool {
    let p = std::path::Path::new(path);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    // (1.19.0: "Mistress JOI.funscript" is a video's name, not steamytoy's word: what's inside says it)
    if !stem.contains("steamy") && [" joi", " pro", " gen"].iter().any(|x| stem.ends_with(x)) { if let Some(a) = read_params(std::path::Path::new(path)) { return a.engine == "gen"; } }
    let base = stem.strip_suffix(" vibe").or_else(|| stem.strip_suffix(" stroke")).unwrap_or(&stem);
    if base.ends_with(" pro") || base.ends_with(" gen") || base.ends_with(" steamyproscript") { return true; }
    if base.ends_with(" beat") || base.ends_with(" grind") { return false; }
    std::fs::read(p).map(|b| b.windows(14).any(|w| w == br#""engine":"gen""#)).unwrap_or(false)
}
/// the slot a version of `kind` at `path` takes: "vibrate" or "vibrate+pro"
pub fn slot(kind: &str, path: &str) -> String {
    let k = kind_of_slot(kind);
    slot_for(k, way_of_path(path))
}

fn moving_mean(v: &[f64], half: usize) -> Vec<f64> {
    let mut pre = vec![0.0; v.len() + 1];
    for (i, x) in v.iter().enumerate() {
        pre[i + 1] = pre[i] + x;
    }
    (0..v.len())
        .map(|i| {
            let a = i.saturating_sub(half);
            let b = (i + half + 1).min(v.len());
            (pre[b] - pre[a]) / (b - a) as f64
        })
        .collect()
}

/// Kept for the files' sake, always 1: how new a script is says versions.rs (1.24.0).
pub const BEAT_GEN: u32 = 1;

/// Turn the envelope into funscript actions (time ms, position 0..100).
pub fn generate(env: &Envelope, p: &AutoParams) -> Vec<(f64, f64)> {
    generate_with_note(env, p).0
}

/// A funscript's long silent parts, filled from the music: where the script does nothing for at least `gap_ms`
/// (also before its first and after its last move), the generated moves play – a bit softer, with 0.7 s of room
/// at both ends so it hands over smoothly. Returns the merged script and the filled parts (s).
pub fn fill_gaps(real: &[(f64, f64)], generated: &[(f64, f64)], gap_ms: f64, end_ms: f64) -> (Vec<(f64, f64)>, Vec<(f64, f64)>) {
    let mut gaps: Vec<(f64, f64)> = vec![];
    if let (Some(first), Some(last)) = (real.first(), real.last()) {
        if first.0 >= gap_ms { gaps.push((0.0, first.0)); }
        for w in real.windows(2) {
            if w[1].0 - w[0].0 >= gap_ms { gaps.push((w[0].0, w[1].0)); }
        }
        if end_ms - last.0 >= gap_ms { gaps.push((last.0, end_ms)); }
    }
    let mut out: Vec<(f64, f64)> = real.to_vec();
    let mut filled = vec![];
    for &(a, b) in &gaps {
        let (from, to) = (if a == 0.0 { 0.0 } else { a + 700.0 }, if b >= end_ms { b } else { b - 700.0 });
        let inside: Vec<(f64, f64)> = generated.iter().copied().filter(|p| p.0 > from && p.0 < to).map(|(t, v)| (t, v * 0.75)).collect();
        if inside.len() >= 4 {
            out.extend(inside);
            filled.push((a / 1000.0, b / 1000.0));
        }
    }
    out.sort_by(|x, y| x.0.total_cmp(&y.0));
    out.dedup_by(|later, earlier| later.0 == earlier.0);
    (out, filled)
}

/// What "On the beat" understood about the song – shown as a strip in the window.
#[derive(Clone, Debug, serde::Serialize)]
pub struct SongMap {
    /// (kind, start s, end s): calm, groove, build-up, break, pump, drop
    pub sections: Vec<(String, f64, f64)>,
    /// (start s, end s, BPM – 0 = no steady beat)
    pub tempos: Vec<(f64, f64, f64)>,
    /// the recipe picked by itself for a new steamyscript: (id, why) – the window shows it and takes its settings
    pub recipe: Option<(String, String)>,
}

/// The same, plus a short note for the window ("130 BPM · drops at 0:30 and 1:44", or why "On the beat"
/// fell back to following the sound) and the song map.
pub fn generate_with_note(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    // (1.131.0, TODO 187 pick 6, the user: Hero's "On the beat?" for Beat too) a Beat moved by the user: the whole line, as written
    if p.bar.is_none() && p.hero_shift != 0.0 {
        let s = p.hero_shift.clamp(-300.0, 300.0); let mut q = p.clone(); q.hero_shift = 0.0;
        let (pts, note, map) = generate_with_note(env, &q);
        let mut out: Vec<(f64, f64)> = pts.into_iter().map(|(t, v)| (t + s, v)).filter(|x| x.0 >= 0.0).collect();
        if out.first().is_some_and(|f| f.0 > 0.0) { let v = out[0].1; out.insert(0, (0.0, v)); }   // (it starts the way it started: no new hit at 0)
        return (out, note, map);
    }
    // (1.116.0) Hero's line moved by the user: the beats and the rests move with it
    if let Some(b) = p.bar.as_ref().filter(|_| p.hero_shift != 0.0) {
        let s = p.hero_shift; let mut q = p.clone();
        q.bar = Some(crate::bar::Bar { beats: b.beats.iter().map(|x| x + s).filter(|x| *x >= 0.0).collect(), rests: b.rests.iter().map(|r| ((r.0 + s).max(0.0), (r.1 + s).max(0.0))).collect(), ..b.clone() });
        q.hero_add = p.hero_add.iter().map(|x| x + s).collect(); q.hero_drop = p.hero_drop.iter().map(|x| x + s).collect();   // (1.123.0: your + and − move with it)
        for o in q.hero_own.iter_mut() { o[0] += s; } for t in q.hero_cuts.iter_mut().chain(q.hero_joins.iter_mut()) { *t += s; }   // (1.192.0)
        q.hero_shift = 0.0;
        return generate_with_note(env, &q);
    }
    // (1.14.0: a clip that repeats; 1.115.0: never a steamyheroscript, its bar's beats run straight through)
    let (pts, note, map) = if env.round >= 1000.0 && env.len() >= 50 && p.bar.is_none() { crate::round::generate(env, p) } else { write_one(env, p) };
    // (1.75.0, back in 1.125.0) a stroker's line inside the guard: Beat's and Hero's tops belong to nothing, they move as far as they need
    if p.toy == "stroke" { return (crate::strokes::written(&pts, f64::INFINITY), note, map); }
    (pts, note, map)
}
pub(crate) fn write_one(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    // (1.116.1, the user on CLIP 195: "it should strictly follow the cock hero") Hero no longer goes through Beat: one hit per beat, all alike
    // With a switch of What Beat adds on, Beat writes over the dot's beats as before (never pulled off them, `rhythm::line` `snap`)
    if let Some(b) = &p.bar {
        // (1.117.9, the user: "it is still not using the hero as the 100% main source") always the dot's beats alone: a switch of
        // What Beat adds left on (from Beat, or an older Hero) let Beat write the line and fill the bar's gaps with its own hits
        // (1.151.0, the user: "The new rule for cockhero is that the most important thing is that it has find all of those dots. Then and
        // only after that all the rest can be optionally layered on top that would remove or add new hits.") a bar whose dots Hero knows
        // plays every one of them; only a doubtful read still loses its lone flashes
        let beats = hero_beats(&if b.strong { b.beats.clone() } else { no_lone_beats(&b.beats) }, p);   // (1.123.0: with your + and −; a hit you added is never muted by a rest) (1.128.0: lone bursts out)
        let climb = hero_climb(&beats, p); let climb = climb.as_deref();   // (1.192.0: harder every section)
        if p.toy == "stroke" {   // (1.125.0, TODO 139) a stroker: one stroke on the beat
            let rests: Vec<(f64, f64)> = b.rests.iter().filter(|r| p.hero_plain || !p.hero_add.iter().any(|a| *a >= r.0 - 500.0 && *a <= r.1 + 500.0)).copied().collect();
            let line = hero_strokes_by(&beats, &rests, p, climb);
            return (line, format!("{} beats from your dot", beats.len()), None);
        }
        let lo = p.floor.clamp(0.0, 0.95) * 100.0;
        let line = if p.hero_add.is_empty() || p.hero_plain { quiet_in(hero_line_by(&beats, p, climb), &b.rests, lo) } else { quiet_in(hero_line_by(&beats, p, climb), &b.rests.iter().filter(|r| !p.hero_add.iter().any(|a| *a >= r.0 - 500.0 && *a <= r.1 + 500.0)).copied().collect::<Vec<_>>(), lo) };
        let line = if p.hero_more { hero_story(env, p, line) } else { line };
        return (line, format!("{} beats from your dot", beats.len()), None);
    }
    write_beat(env, p)
}
/// (1.125.0, TODO 139; 1.192.1, the user's drawing: "when the hit arrives, the shaft should be fully inside the sextoy") Hero for a stroker:
/// all the way down on **every** hit, the top right between two of them. Hits too close for a whole stroke get a shorter one, from the top, as
/// far as the guard's speed goes (before, they were left out, so every other hit came at the top). Only hits closer than `CLOSE` ms can't have
/// one each. After a long gap and in the bar's rests it waits in the middle and only goes up in time for the next hit
#[cfg(test)]
pub fn hero_strokes(beats: &[f64], rests: &[(f64, f64)], p: &AutoParams) -> Vec<(f64, f64)> { hero_strokes_by(beats, rests, p, None) }
/// (1.192.0) … with a section's power = how far its strokes go. Which beats get one never changes with it
pub fn hero_strokes_by(beats: &[f64], rests: &[(f64, f64)], p: &AutoParams, climb: Option<&[(f64, f64)]>) -> Vec<(f64, f64)> {
    const CLOSE: f64 = 110.0;   // (the engine merges points under 50 ms, and a stroke needs a way up and a way down)
    let full = p.depth.clamp(0.3, 1.0) * 100.0; let v = crate::strokes::written_speed() / 1000.0 * 0.97;   // units a ms, a little under the limit: whole numbers in the file
    let half = full / v;                               // one whole way, ms
    let rest = |t: f64| rests.iter().any(|r| t > r.0 && t < r.1);
    let mut kept: Vec<f64> = vec![];
    for &b in beats { if b < CLOSE / 2.0 || rest(b) { continue; } if kept.last().map_or(true, |&l| b - l >= CLOSE) { kept.push(b); } }
    // how far up before hit b, with `way` ms for it: a section's power is its part of what fits there
    let top = |b: f64, way: f64| full.min(v * way) * climb.map_or(1.0, |c| c[beats.partition_point(|x| *x < b).min(c.len() - 1)].0);
    let mut pts = vec![]; let mut prev: Option<f64> = None; let mut mid = full / 2.0;
    for &b in &kept {
        let hi = top(b, half); mid = hi / 2.0; let up = (hi - mid) / v;
        match prev {
            Some(a) if b - a <= half * 4.0 => pts.push(((a + b) / 2.0, top(b, (b - a) / 2.0))),   // straight up and down again
            None if b < half + up => pts.push((0.0, top(b, b))),
            _ => {   // after a long gap: wait in the middle, then up in time
                if let Some(a) = prev { pts.push((a + half / 2.0, mid)); } else { pts.push((0.0, mid)); }
                pts.push((b - half - up, mid)); pts.push((b - half, hi));
            }
        }
        pts.push((b, 0.0)); prev = Some(b);
    }
    if pts.is_empty() { pts.push((0.0, mid)); }
    if let Some(a) = prev { pts.push((a + half / 2.0, mid)); }
    pts.sort_by(|a, b| a.0.total_cmp(&b.0)); pts.dedup_by(|a, b| (a.0 - b.0).abs() < 1.0);
    pts
}
/// Each hit of a vibrator's line: when it's at its top, and how strong (0..1)
pub fn hit_tops(line: &[(f64, f64)]) -> Vec<(f64, f64)> {
    crate::sfile::find_hits(line).iter().filter_map(|h| {
        let (at, len, top) = (h["at"].as_f64()?, h["len"].as_f64()?, h["str"].as_f64()?);
        line[line.partition_point(|x| x.0 < at - 1.0)..].iter().take_while(|x| x.0 <= at + len + 1.0).find(|x| x.1 >= top - 4.0).map(|x| (x.0, top / 100.0))
    }).collect()
}
/// Hits a stroker has time for: closer than 290 ms the stronger one stays, in a fast stretch every other one; `every`: down to 200 ms (closer is only a shake, and the guard's turn takes 150)
pub fn apart(hits: &[(f64, f64)], every: bool) -> Vec<(f64, f64)> {
    let usual = |i: usize| { let w = &hits[i.saturating_sub(6)..(i + 7).min(hits.len())]; let mut g: Vec<f64> = w.windows(2).map(|x| x[1].0 - x[0].0).collect(); g.sort_by(f64::total_cmp); g.get(g.len() / 2).copied().unwrap_or(1e9) };
    let mut kept: Vec<(f64, f64)> = vec![];
    for (i, &h) in hits.iter().enumerate() {
        if h.0 < 55.0 { continue; }
        let close = if every { 200.0 } else { let u = usual(i); if u < 390.0 { (u * 1.5).max(290.0) } else { 290.0 } };
        match kept.last().copied() {
            Some(l) if h.0 - l.0 < close => if h.1 > l.1 + 0.12 { *kept.last_mut().unwrap() = h; },
            _ => kept.push(h),
        }
    }
    kept
}
/// (1.198.2, TODO 296, the user: "the stroker script is reeeeeaaaaalllllyy bad if i even just look at it") Beat for a stroker: every hit ends all
/// the way in, on its moment. How strong it is = how far out it goes before. Hits with no time for a good stroke between them: the stronger one
/// stays (people who script PMVs stroke 1.8 times a beat under 100 BPM, 1.1 times at 128 to 140), in a fast stretch every other one;
/// *Every beat, shorter* (`short_fast`) keeps them all. `stroke_tilt` moves the top. After a long gap it waits in the middle, as Hero does.
pub fn beat_strokes(hits: &[(f64, f64)], p: &AutoParams) -> Vec<(f64, f64)> {
    let lo = p.floor.clamp(0.0, 0.95) * 100.0; let full = (p.depth.clamp(0.05, 1.0) * 100.0 - lo).max(5.0);
    let v = crate::strokes::written_speed() / 1000.0 * 0.97; let half = full / v;   // one whole way, ms
    let kept = apart(hits, p.short_fast >= 0.5);
    let far = |s: f64| full * (0.25 + 0.75 * s.clamp(0.0, 1.0));
    // only the strongest hits go as fast as the guard lets them (all of them did: up to 38 s without a slower moment)
    let pace = |s: f64| v * (0.6 + 0.4 * s.clamp(0.0, 1.0).powi(2));
    let tilt = 2f64.powf(-p.stroke_tilt.clamp(-1.0, 1.0) * 1.2);
    let mid = full / 2.0; let mut pts = vec![(0.0, mid)]; let mut prev: Option<f64> = None;
    for &(b, s) in &kept {
        match prev {
            Some(a) if b - a <= half * 4.0 => {
                let g = b - a; let hi = far(s).min(pace(s) * g / 2.0); let need = (hi / v).min(g / 2.0);   // (rounding: never more than half)
                pts.push((b - (g / 2.0 * tilt).clamp(need, g - need), hi));
            }
            _ => {
                let hi = far(s).max(mid); let q = pace(s); let (down, up) = (hi / q, (hi - mid) / q);   // (a soft hit after a pause comes slowly too)
                if let Some(a) = prev { pts.push((a + mid / pace(0.0), mid)); }
                if b - down - up > 0.0 { pts.push((b - down - up, mid)); pts.push((b - down, hi)); } else { pts[0].1 = hi.min(q * b); }
            }
        }
        pts.push((b, 0.0)); prev = Some(b);
    }
    if let Some(a) = prev { pts.push((a + mid / pace(0.0), mid)); }
    pts.dedup_by(|a, b| a.0 - b.0 < 1.0);
    pts.into_iter().map(|(t, x)| (t, lo + x)).collect()
}
/// (1.131.0, TODO 187, the user picked 1, 2 and 3 on `analysis/settings across kinds (2026-12-19).html`) how strong each of Hero's hits
/// is, never where or how long: **2** the song's parts (Beat's song map: drops full, build-ups climb, the rest calmer, breaks softest),
/// **1** Edge mode (every other drop held back, never the last), **3** Beat's finale (the last fifth climbs, two bars held back, the last
/// 10 s the strongest). Without a steady beat in the sound only the finale is left. (1.191.0: *20 % stronger* is gone here, the user: "Remove
/// 20% stronger. from everywhere." Beat always has it, without a switch: without it thin hits were lost, *Bell* 105 of 137 felt)
pub fn hero_story(env: &Envelope, p: &AutoParams, pts: Vec<(f64, f64)>) -> Vec<(f64, f64)> {
    let off = |w: &str| p.plain.iter().any(|x| x == w);
    let (song, fin) = (!off("song"), !off("finale"));
    if !song && !p.edge && !fin { return pts; }
    let mut secs: Vec<(&'static str, f64, f64)> = vec![];
    if song || p.edge {
        let mut q = p.clone(); q.bar = None; q.hero_more = false; q.shape = "rhythm".into(); q.plain = vec![]; q.edge = false;
        if let Some((_, info)) = crate::rhythm::generate(env, &q) { if info.confident { secs = info.sections.iter().map(|s| (s.0, s.1 * 1000.0, s.2 * 1000.0)).collect(); } }
    }
    if p.edge {
        let all: Vec<usize> = (0..secs.len()).filter(|&i| secs[i].0 == "drop").collect();
        for (k, &i) in all.iter().enumerate() { if k % 2 == 0 && k + 1 < all.len() { secs[i].0 = "held"; } }
    }
    // (the finale counts to the last hit: a Cock Hero's bar often ends long before the video)
    let len = pts.iter().rev().find(|q| q.1 > p.floor.clamp(0.0, 0.95) * 100.0 + 0.01).map_or(env.len() as f64 * 10.0, |q| q.0);
    let part = |t: f64| -> f64 {
        let Some(s) = secs.iter().find(|s| t >= s.1 && t < s.2) else { return 1.0 };
        match (s.0, song) {
            ("held", _) => 0.5,
            (_, false) => 1.0,
            ("drop", _) => 1.0,
            ("pump", _) => 0.85,
            ("build-up", _) => 0.6 + 0.3 * ((t - s.1) / (s.2 - s.1).max(1.0)).clamp(0.0, 1.0),
            ("break" | "hole", _) => 0.45,
            _ => 0.65,
        }
    };
    let lo = p.floor.clamp(0.0, 0.95) * 100.0;
    pts.into_iter().map(|(t, y)| {
        if y <= lo + 0.01 { return (t, y); }
        let v = crate::rhythm::hits::finale(t, 100.0 * part(t), len, fin);
        let f = (v / 100.0).clamp(0.08, 1.0);
        (t, lo + (y - lo) * f)
    }).collect()
}
/// Hero's shapes by number, with Beat's names (0 … 3 are Hero's own drawing)
pub const HERO_SHAPES: [&str; 10] = ["block", "spike", "peak", "step", "fade", "swell", "bell", "kick", "double", "throb"];
/// … and the one the user drew (`shape_own`)
pub const HERO_OWN: u8 = 10;
/// One full hit on every beat of the bar: straight up on the beat, held a moment, down before the next one
#[cfg(test)]
pub fn hero_line(beats: &[f64], p: &AutoParams) -> Vec<(f64, f64)> { hero_line_by(beats, p, None) }
/// (1.192.0) … with each beat's own power and thickness (`hero_climb`), or None: all alike
pub fn hero_line_by(beats: &[f64], p: &AutoParams, climb: Option<&[(f64, f64)]>) -> Vec<(f64, f64)> {
    // Strength (Waves): the hit goes up to its top, between hits down to its bottom
    let lo = p.floor.clamp(0.0, 0.95) * 100.0; let hi = (p.depth.clamp(0.05, 1.0) * 100.0).max(lo + 5.0);
    let mut pts = vec![(0.0, lo)];
    // (1.121.0, feedback 005 points 13, 15, 19, the user: "you can increase the width and if they touch then they merge" · "they merge
    // and it becomes one long vibration. BUT only if they would touch"): every hit keeps the thickness that's set (before 1.121.0 it was
    // squeezed to 70 % of the gap to the next beat, so close beats got thin, uneven spikes and a wide setting looked broken). Hits that
    // would touch (less than TOUCH ms apart, a motor can't keep them apart anyway) become one long hit from the first beat to the
    // last one's end. The engine still gets two commands per hit, on and off (1.118.3: no slopes that choke a Gush on a dense bar).
    const TOUCH: f64 = 30.0;
    let w = if p.hero_width > 0.0 { p.hero_width.clamp(20.0, 400.0) } else { 40.0 };   // (1.116.3: the thickness slider)
    let of = |i: usize| climb.and_then(|c| c.get(i)).copied().unwrap_or((1.0, w));   // (power, thickness)
    // how long one hit's top lasts; a peak (2) falls slowly over twice the thickness
    let core_of = |w: f64| if p.hero_shape == 2 { (w * 2.0).max(60.0) } else { w };
    if p.hero_shape >= 4 {   // Beat's shapes: each beat its own, squeezed where the next one is near, never melted together
        use crate::rhythm::hits::Sh;
        let kind = match &p.shape_own { Some(s) if p.hero_shape == HERO_OWN => Sh::Own(s), _ => Sh::Name(HERO_SHAPES.get(p.hero_shape as usize).unwrap_or(&"fade")) };
        let mut raw: Vec<(f64, f64)> = vec![]; let mut end = 0.0;
        for (i, &t) in beats.iter().enumerate() {
            let after = beats.get(i + 1).map_or(600.0, |n| (n - t - TOUCH - 1.0).max(20.0));
            let (v, w) = of(i); end = crate::rhythm::hits::draw_shape(&mut raw, kind, t, v, w, (t - end - TOUCH).max(1.0), after);
        }
        for (t, f) in raw { if t > 0.0 && pts.last().is_none_or(|l| t > l.0 + 0.4) { pts.push((t, lo + (hi - lo) * f)); } else if t >= 0.0 && let Some(l) = pts.last_mut() && lo + (hi - lo) * f > l.1 { l.1 = lo + (hi - lo) * f; } }
        return pts;
    }
    let mut runs: Vec<(f64, f64)> = vec![]; let mut cores: Vec<f64> = vec![]; let mut tops: Vec<Vec<(f64, f64)>> = vec![];   // (tops: where a run's height starts, and changes)
    for (i, &t) in beats.iter().enumerate() {
        let (v, w) = of(i); let (core, top) = (core_of(w), if v == 1.0 { hi } else { lo + (hi - lo) * v });
        if let Some(l) = runs.last_mut() { if t <= l.1 + TOUCH { l.1 = l.1.max(t + core); *cores.last_mut().unwrap() = core; let q = tops.last_mut().unwrap(); if q.last().unwrap().1 != top { q.push((t, top)); } continue; } }
        runs.push((t, t + core)); cores.push(core); tops.push(vec![(t, top)]);
    }
    for (i, &(s, e)) in runs.iter().enumerate() {
        let room_before = if i > 0 { s - runs[i - 1].1 } else { s.max(0.0) };
        let room_after = runs.get(i + 1).map_or(500.0, |n| n.0 - e);
        // the soft parts never reach into the hit before or the next one, and keep 60 ms steps so a slope is a few commands, not many
        let (pre, tail) = ((room_before * 0.3).min(120.0), (room_after * 0.6).min(240.0));
        let from = pts.last().map_or(0.0, |l| l.0);
        let (hi, steps, end) = (tops[i][0].1, &tops[i][1..], tops[i].last().unwrap().1);
        let at = |f: f64| lo + (hi - lo) * f; let down = |f: f64| lo + (end - lo) * f;
        match p.hero_shape {
            1 if pre >= 40.0 && tail >= 60.0 => {   // a spike: a soft rise, straight up, its top, straight down, a soft tail
                if s - pre > from + 1.0 { pts.push((s - pre, lo)); }
                pts.push((s - pre * 0.4, at(0.25))); pts.push((s, hi)); pts.extend(steps); pts.push((e, end));
                pts.push((e + 1.0, down(0.35))); pts.push((e + tail * 0.5, down(0.12))); pts.push((e + tail, lo));
            }
            2 if pre >= 40.0 => {   // a peak: up to the beat, slowly down (a merged one holds its top until its last fall)
                let fall = cores[i].min(e - s);
                if s - pre > from + 1.0 { pts.push((s - pre, lo)); }
                pts.push((s, hi)); pts.extend(steps.iter().filter(|q| q.0 < e - fall)); if e - fall > s + 1.0 { pts.push((e - fall, end)); }
                pts.push((e - fall * 0.5, down(0.45))); pts.push((e, lo));
            }
            3 if pre >= 40.0 && tail >= 60.0 => {   // a step: a shoulder, the block, a shoulder that fades
                if s - pre > from + 1.0 { pts.push((s - pre, lo)); }
                pts.push((s - 1.0, at(0.4))); pts.push((s, hi)); pts.extend(steps); pts.push((e, end));
                pts.push((e + 1.0, down(0.4))); pts.push((e + tail, lo));
            }
            _ => {
                if s > 0.0 && pts.last().map_or(true, |l| l.0 < s - 1.0) { pts.push((s - 1.0, lo)); }
                pts.push((s, hi)); pts.extend(steps); pts.push((e, end)); pts.push((e + 1.0, lo));
            }
        }
    }
    pts.dedup_by(|a, b| (a.0 - b.0).abs() < 0.5);
    // (1.120.0) a soft part never reaches back over the one before (uneven beats close together)
    let mut out: Vec<(f64, f64)> = Vec::with_capacity(pts.len());
    for q in pts { if out.last().is_none_or(|l: &(f64, f64)| q.0 > l.0 + 0.4) { out.push(q); } else if q.1 > out.last().unwrap().1 { *out.last_mut().unwrap() = q; } }
    out
}
/// (1.115.0 B) where the bar has no dots the video wants a rest: nothing plays there. (1.193.0, TODO 283, the user: "the last hit before a
/// pause is also just not right") it begins when the hit before it is over (back down at `lo`) and ends before the next one's soft start:
/// a thick hit in a fast bar still stood at its top there and was cut into a triangle
pub fn quiet_in(mut pts: Vec<(f64, f64)>, rests: &[(f64, f64)], lo: f64) -> Vec<(f64, f64)> {
    let down = |y: f64| y <= lo + 0.01;
    let rests: Vec<(f64, f64)> = rests.iter().filter_map(|&(a, b)| {
        let (i, k) = (pts.partition_point(|q| q.0 <= a), pts.partition_point(|q| q.0 < b));
        let up = |i: usize| i > 0 && i < pts.len() && !(down(pts[i - 1].1) && (down(pts[i].1) || pts[i].0 - pts[i - 1].0 > 200.0));
        // (still inside a hit: a line that is up, or on its way)
        let a = if up(i) && !down(pts[i - 1].1) { pts[i..].iter().find(|q| down(q.1)).map_or(a, |q| q.0 + 1.0) } else { a };
        let b = if up(k) && !down(pts[k].1) { pts[..k].iter().rev().find(|q| down(q.1)).map_or(b, |q| q.0 - 1.0) } else { b };
        (b > a + 1.0).then_some((a, b))
    }).collect();
    if rests.is_empty() { return pts; }
    pts.retain(|&(t, _)| !rests.iter().any(|r| t > r.0 && t < r.1));
    for r in &rests { pts.push((r.0, 0.0)); pts.push((r.1, 0.0)); }
    pts.sort_by(|a, b| a.0.total_cmp(&b.0));
    pts.dedup_by(|a, b| (a.0 - b.0).abs() < 0.5);
    pts
}
fn write_beat(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    if p.toy == "stroke" {   // (1.198.2, TODO 296) the vibrator's hits, each one a stroke, whatever the pattern (the other two were all the way out on the beat)
        let q = AutoParams { toy: "vibrate".into(), beat_shape: "fade".into(), shape_own: None, hit_soft: 0.0, hero_width: 200.0, tail: 0.5, floor: 0.0, depth: 1.0, ..p.clone() };
        let (line, note, map) = write_beat(env, &q);
        return (beat_strokes(&hit_tops(&line), p), note, map);
    }
    match p.shape.as_str() {
        "beats" => (generate_beats(env, p), String::new(), None),
        "rhythm" => match crate::rhythm::generate(env, p) {
            Some((pts, info)) if info.confident && pts.len() >= 2 => {
                let map = SongMap {
                    sections: info.sections.iter().map(|s| (s.0.to_string(), s.1, s.2)).collect(),
                    tempos: info.tempos.clone(),
                    recipe: info.recipe.clone(),
                };
                (pts, crate::rhythm::describe(&info), Some(map))
            }
            // no steady beat (talking, ambient sound …): its loudest moments instead – and say so
            _ => (crate::rhythm::hits_out_of_sound(&generate_sound(env, p), p), "No steady beat found – this one hits on the loudest moments instead".into(), None),
        },
        _ => (generate_sound(env, p), String::new(), None),
    }
}

/// "Follow the sound": the script line traces the loudness of the chosen frequency range.
pub fn generate_sound(env: &Envelope, p: &AutoParams) -> Vec<(f64, f64)> {
    let n = env.len();
    if n < 10 {
        return vec![];
    }
    let energy = if p.layers { env.layer_energy(p.layer_kick, p.layer_snare, p.layer_voice, n) } else { env.range_energy(p.freq_lo, p.freq_hi, n) };
    let db: Vec<f64> = energy.into_iter().map(|e| 10.0 * (e + 1e-12).log10()).collect();
    let global_max = db.iter().cloned().fold(f64::MIN, f64::max);
    if global_max < -95.0 {
        return vec![];
    }
    // 1. reference level: the loudest moment of the last/next 4 s, but never more than 12 dB below the
    //    loudest moment of the whole video – quiet parts (hum, noise) aren't blown up into fake movement
    let half = 200;
    let mut reference = vec![0.0; n];
    {
        // sliding max (monotonic queue)
        let mut q: std::collections::VecDeque<usize> = std::collections::VecDeque::new();
        let mut j = 0;
        for i in 0..n {
            while j < n && j <= i + half {
                while q.back().map(|&b| db[b] <= db[j]).unwrap_or(false) { q.pop_back(); }
                q.push_back(j);
                j += 1;
            }
            while q.front().map(|&f| f + half < i).unwrap_or(false) { q.pop_front(); }
            reference[i] = db[*q.front().unwrap()].max(global_max - 12.0);
        }
    }
    // 2. sensitivity = how far below the reference still counts (12 … 40 dB)
    let range = 12.0 + 28.0 * p.sensitivity.clamp(0.0, 1.0);
    let level: Vec<f64> = (0..n).map(|i| ((db[i] - (reference[i] - range)) / range).clamp(0.0, 1.0)).collect();
    // 2b. the hits (0.26.2): how far the sound jumps above its own last 250 ms – a kick in a wall of loud, compressed
    //     music still stands out. Loudness alone made such songs one big blob; now the hits punch through it.
    let mut acc = 0.0;
    let punch: Vec<f64> = (0..n).map(|i| {
        let w = i.min(25);
        let slow = if w == 0 { db[i] } else { acc / w as f64 };
        acc += db[i];
        if i >= 25 { acc -= db[i - 25]; }
        ((db[i] - slow) / 9.0).clamp(0.0, 1.0)
    }).collect();
    let raw: Vec<f64> = (0..n).map(|i| (0.55 * level[i] + 0.8 * punch[i]).min(1.0)).collect();
    // 3. fast attack, natural release: a boom rises at once and fades the way the sound fades
    let mut v = vec![0.0; n];
    let mut y = raw[0];
    for i in 0..n {
        let a = if raw[i] > y { 0.7 } else { 0.18 };
        y += (raw[i] - y) * a;
        v[i] = y;
    }
    // evenness: 0 = heights as loud as the sound, 1 = pushed up to nearly the same height
    let ev = p.evenness.clamp(0.0, 1.0);
    let gamma = 1.0 - 0.8 * ev;
    let bottom = p.floor.clamp(0.0, 0.95) * 100.0;
    let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let pts: Vec<(f64, f64)> = (0..n)
        .map(|i| (i as f64 * 1000.0 / FPS, bottom + (top - bottom) * v[i].powf(gamma)))
        .collect();
    // 4. keep only the points that shape the line (Ramer–Douglas–Peucker); "movements" = detail
    let eps = 12.0 - 10.0 * p.density.clamp(0.0, 1.0); // 12 … 2 position units
    let mut keep = vec![false; n];
    keep[0] = true;
    keep[n - 1] = true;
    rdp(&pts, 0, n - 1, eps, &mut keep);
    let mut out: Vec<(f64, f64)> = vec![];
    for (i, k) in keep.iter().enumerate() {
        if *k {
            let (t, y) = pts[i];
            // at least 40 ms between points (toys can't follow faster anyway)
            if out.last().map(|l: &(f64, f64)| t - l.0 < 40.0).unwrap_or(false) {
                continue;
            }
            out.push((t, y.round().clamp(0.0, 100.0)));
        }
    }
    // a line that (almost) never moves isn't a script – steady noise or silence
    let lo = out.iter().map(|x| x.1).fold(f64::MAX, f64::min);
    let hi = out.iter().map(|x| x.1).fold(f64::MIN, f64::max);
    if hi - lo < 5.0 {
        return vec![];
    }
    out
}

/// Ramer–Douglas–Peucker, iterative (long videos have hundreds of thousands of frames).
fn rdp(pts: &[(f64, f64)], a: usize, b: usize, eps: f64, keep: &mut [bool]) {
    let mut stack = vec![(a, b)];
    while let Some((a, b)) = stack.pop() {
        if b <= a + 1 {
            continue;
        }
        let (x0, y0) = pts[a];
        let (x1, y1) = pts[b];
        let (mut best, mut idx) = (0.0, a);
        for (i, &(x, y)) in pts.iter().enumerate().take(b).skip(a + 1) {
            // vertical distance to the straight line a→b (time is the x axis)
            let ly = y0 + (y1 - y0) * (x - x0) / (x1 - x0).max(1e-9);
            let d = (y - ly).abs();
            if d > best {
                best = d;
                idx = i;
            }
        }
        if best > eps {
            keep[idx] = true;
            stack.push((a, idx));
            stack.push((idx, b));
        }
    }
}

/// "Beats": one up-and-down movement per detected beat.
pub fn generate_beats(env: &Envelope, p: &AutoParams) -> Vec<(f64, f64)> {
    let n = env.len();
    if n < 10 {
        return vec![];
    }
    let log = |x: f64| (x + 1e-10).log10();
    let lf: Vec<f64> = env.full[..n].iter().map(|&x| log(x as f64)).collect();
    // the chosen frequency range (with measured bands); older data: the low end
    let banded = env.bands.len() == BANDS.len();
    let ll: Vec<f64> = env.range_energy(p.freq_lo, p.freq_hi, n).into_iter().map(log).collect();

    // 1. onset strength: how sharply the energy in the chosen range rises
    let mut onset = vec![0.0; n];
    for i in 1..n {
        let r = (ll[i] - ll[i - 1]).max(0.0);
        onset[i] = if banded { r } else { 0.7 * r + 0.3 * (lf[i] - lf[i - 1]).max(0.0) };
    }
    let onset: Vec<f64> = (0..n).map(|i| (onset[i] + onset[i.saturating_sub(1)] + onset[(i + 1).min(n - 1)]) / 3.0).collect();

    // 2. silence: more than ~30 dB below the loudest part
    let loud = moving_mean(&lf, 15);
    let max_loud = loud.iter().cloned().fold(f64::MIN, f64::max);
    let quiet = |i: usize| loud[i] < max_loud - 3.0;

    // 3. adaptive threshold: a beat must stand out from its surroundings (±0.6 s)
    let mean = moving_mean(&onset, 60);
    let k = 0.6 + (1.0 - p.sensitivity.clamp(0.0, 1.0)) * 2.4; // sensitive → low threshold
    let min_gap = (75.0 - 60.0 * p.density.clamp(0.0, 1.0)) as usize; // 750 ms … 150 ms

    let mut peaks: Vec<usize> = vec![];
    for i in 1..n - 1 {
        if quiet(i) || onset[i] <= mean[i] * k + 1e-4 || onset[i] < onset[i - 1] || onset[i] < onset[i + 1] {
            continue;
        }
        match peaks.last() {
            Some(&last) if i - last < min_gap => {
                if onset[i] > onset[last] {
                    *peaks.last_mut().unwrap() = i; // keep the stronger of two close beats
                }
            }
            _ => peaks.push(i),
        }
    }
    if peaks.is_empty() {
        return vec![];
    }

    // 4. beats → movements: up to the top on each beat, back down halfway to the next one
    let local_max = |i: usize| {
        let a = i.saturating_sub(250);
        let b = (i + 250).min(n);
        onset[a..b].iter().cloned().fold(1e-9, f64::max)
    };
    let bottom = (p.floor.clamp(0.0, 0.95) * 100.0).round();
    let top_max = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let ms = |i: usize| i as f64 * 1000.0 / FPS;

    let mut actions: Vec<(f64, f64)> = vec![];
    let first = ms(peaks[0]);
    actions.push(((first - 200.0).max(0.0), bottom));
    for (j, &i) in peaks.iter().enumerate() {
        let s = (onset[i] / local_max(i)).clamp(0.0, 1.0);
        let amp = p.evenness.clamp(0.0, 1.0) + (1.0 - p.evenness.clamp(0.0, 1.0)) * s;
        let top = (bottom + (top_max - bottom) * amp).max(bottom + 5.0).min(100.0).round();
        let t = ms(i);
        actions.push((t, top));
        let next = peaks.get(j + 1).map(|&x| ms(x));
        let down = match next {
            Some(nt) if nt - t <= 3000.0 => t + (nt - t) / 2.0,
            _ => t + 400.0, // long gap or end: go back down and stay there
        };
        actions.push((down, bottom));
    }
    actions.sort_by(|a, b| a.0.total_cmp(&b.0));
    actions.dedup_by(|a, b| (a.0 - b.0).abs() < 1.0);
    actions
}

/// 1.3.26 – the video a steamyscript belongs to, as its ID card keeps it: the file's name, its length (s) and size (bytes).
/// No folder – a shared steamyscript says nothing about where your videos are.
#[derive(Clone, Debug, Default)]
pub struct VideoRef { pub name: String, pub length: f64, pub size: u64 }
impl VideoRef {
    pub fn of(video: &Path, length: f64) -> Self {
        Self { name: video.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string(), length,
               size: std::fs::metadata(video).map(|m| m.len()).unwrap_or(0) }
    }
}
/// The ID card inside a steamyscript (1.3.26, user: "We have to have a robust naming system"): what it is and for which
/// video – steamytoy knows its files by this, whatever they're called. (Other players ignore it.)
pub fn id_card(params: &AutoParams, video: &VideoRef) -> serde_json::Value {
    let toy = if params.toy == "stroke" || params.toy == "vibrate" { params.toy.as_str() } else { "any" };
    serde_json::json!({
        "type": way_word(way_of(params)),
        "toy": toy,
        "version": crate::versions::newest(way_of(params)),   // (1.24.0) the script's own version, not the program's
        "made": chrono_like_now(),
        "by": format!("steamytoy {}", env!("CARGO_PKG_VERSION")),
        "video": { "name": video.name, "length": (video.length * 10.0).round() / 10.0, "size": video.size },
        "pc": pc_tag(),   // (1.71.0) which PC made it – a scrambled code, never the PC's name: steamyexport says "from another PC"
    })
}
/// (1.71.0) this PC as a short scrambled code (FNV-1a of the computer's name): the same on every script made here, and it
/// tells nobody what the PC is called
pub fn pc_tag() -> String {
    let n = std::env::var("COMPUTERNAME").unwrap_or_default().to_lowercase();
    let mut h: u32 = 0x811c9dc5;
    for b in n.bytes() { h ^= b as u32; h = h.wrapping_mul(0x01000193); }
    format!("{h:08x}")
}
fn chrono_like_now() -> String {
    // local time without a date crate: Windows gives it through the file system's clock – UTC is fine for "made"
    let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let (d, t) = (s.div_euclid(86400), s.rem_euclid(86400));
    // days → y-m-d (civil from days, Howard Hinnant)
    let z = d + 719468; let era = z.div_euclid(146097); let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365; let y = yoe + era * 400; let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153; let dd = doy - (153 * mp + 2) / 5 + 1; let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:04}-{:02}-{:02} {:02}:{:02} UTC", if m <= 2 { y + 1 } else { y }, m, dd, t / 3600, t % 3600 / 60)
}
/// The version a file was first made with, from its card
pub fn first_of(path: &Path) -> Option<serde_json::Value> {
    let c = read_card(path)?;
    Some(if c["first"].is_object() { c["first"].clone() } else { serde_json::json!({ "by": c["by"], "made": c["made"] }) })
}
/// when a script was made (s since 1970): its card, else the file
pub fn made_at(path: &Path) -> Option<i64> {
    first_of(path).and_then(|f| card_time(f["made"].as_str()?)).or_else(|| {
        Some(std::fs::metadata(path).ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs() as i64)
    })
}
/// "2026-12-04 22:10 UTC" → s since 1970
pub(crate) fn card_time(s: &str) -> Option<i64> {
    let n: Vec<i64> = s.trim_end_matches(" UTC").split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse().ok()).collect();
    let [y, m, d, h, min] = n[..] else { return None };
    let y2 = if m <= 2 { y - 1 } else { y };
    let (era, yoe) = (y2.div_euclid(400), y2.rem_euclid(400));
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    Some((era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468) * 86400 + h * 3600 + min * 60)
}
#[cfg(test)]
#[test]
fn the_cards_time() {
    assert_eq!(card_time("1970-01-02 00:01 UTC"), Some(86460));
    assert_eq!(card_time("2026-12-04 22:10 UTC"), Some(1_796_422_200));
    assert_eq!(card_time("nonsense"), None);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
    assert!((card_time(&chrono_like_now()).unwrap() - now).abs() < 121);
}
/// The ID card of a file (None: none – an older steamyscript, or not one at all)
pub fn read_card(path: &Path) -> Option<serde_json::Value> {
    let v = crate::sfile::head(path)?;
    let c = &v["metadata"]["steamytoy_id"];
    (!c.is_null()).then(|| c.clone())
}
/// Is this file one of steamytoy's? By its contents (the settings inside) – never by its name alone.
pub fn is_ours(path: &Path) -> bool {
    crate::sfile::head(path).is_some_and(|v| ours_in(&v))
}
pub fn ours_in(v: &serde_json::Value) -> bool { !v["metadata"]["steamytoy_auto"].is_null() || v["metadata"]["creator"].as_str().unwrap_or("").contains("steamytoy auto") }
/// (kind, pro) of a steamyscript from its contents: "vibrate" / "stroke" / "any", made by Pro
pub fn kind_of_file(path: &Path) -> Option<(&'static str, &'static str)> {
    let p = read_params(path)?;
    let k = match p.toy.as_str() { "vibrate" => "vibrate", "stroke" => "stroke", _ => "any" };
    Some((k, way_of(&p)))
}

/// 1.4.3 – what else goes into a steamyscript's metadata, the way other editors read it: the song's parts as chapters
/// (name, start s, end s) and the length (s)
#[derive(Clone, Debug, Default)]
pub struct Extra {
    pub chapters: Vec<(String, f64, f64)>, pub duration: f64,
    /// 1.12.0 – a changed steamyscript, not a new one: the version it was first made with { by, made }
    pub first: Option<serde_json::Value>,
    /// 1.24.0 – an update: the older file it takes the place of (same name)
    pub update: Option<String>,
    /// (TODO 180) Beat's beat for the steamy part: { bpm, beats, downs } in ms
    pub beat: Option<serde_json::Value>,
    /// (TODO 181) the same script from the music alone: every hit not in it is "action"
    pub music: Option<Vec<(f64, f64)>>,
    /// (TODO 182) the video's fingerprint (`sfile::print_of`)
    pub print: Option<serde_json::Value>,
}
/// "build-up" → "Build-up"
pub fn part_name(kind: &str) -> String { let mut c = kind.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default() }

/// Write the funscript file. The settings go into its metadata, so tuning can continue later. `video`: the ID card's
/// video – None keeps the card the file has (a re-save, Undo of a rebuild).
pub fn write_funscript(path: &Path, title: &str, actions: &[(f64, f64)], params: &AutoParams) -> Result<()> {
    write_funscript_full(path, title, actions, params, None, None)
}
pub fn write_funscript_with(path: &Path, title: &str, actions: &[(f64, f64)], params: &AutoParams, video: Option<&VideoRef>) -> Result<()> {
    write_funscript_full(path, title, actions, params, video, None)
}
pub fn write_funscript_full(path: &Path, title: &str, actions: &[(f64, f64)], params: &AutoParams, video: Option<&VideoRef>, extra: Option<&Extra>) -> Result<()> {
    let _one = crate::looks::WRITING.lock();
    // what the file had (its chapters and length stay when nothing new comes – Undo of a rebuild, a re-save)
    let old_meta: serde_json::Value = crate::sfile::read(path)
        .map(|v| v["metadata"].clone()).unwrap_or(serde_json::Value::Null);
    let acts: Vec<serde_json::Value> = actions
        .iter()
        .map(|(t, p)| if crate::sfile::is_steamy(path) {
            // (1.127.0, TODO 140 idea 5) a steamyscript keeps half steps (one decimal); export makes whole numbers
            serde_json::json!({ "at": t.round() as i64, "pos": (p.clamp(0.0, 100.0) * 10.0).round() / 10.0 })
        } else { serde_json::json!({ "at": t.round() as i64, "pos": p.round() as i64 }) })
        .collect();
    let card = match video {
        // every change builds the whole script again, so `by` is always the version that made what's in the file
        Some(v) => Some({
            let mut c = id_card(params, v);
            if let Some(f) = extra.and_then(|x| x.first.as_ref()).filter(|f| f["by"].is_string() && f["by"] != c["by"]) { c["first"] = f.clone(); }
            c
        }),
        None => read_card(path).map(|mut c| {   // the same file again: its card stays, what it is follows the settings
            let fresh = id_card(params, &VideoRef::default());
            c["type"] = fresh["type"].clone(); c["toy"] = fresh["toy"].clone(); c
        }),
    };
    let mut meta = serde_json::json!({
        "creator": "steamytoy auto-gen",
        "title": title,
        "description": made_from(way_of(params)),
    });
    if let Some(c) = card { meta["steamytoy_id"] = c; }
    match extra {
        Some(x) => {
            if x.duration > 0.0 {
                meta["duration"] = serde_json::json!((x.duration * 1000.0).round() / 1000.0);
                meta["durationTime"] = serde_json::json!(crate::engine::time_text(x.duration));
            }
            if !x.chapters.is_empty() {
                meta["chapters"] = serde_json::Value::Array(x.chapters.iter().map(|(n, a, b)| serde_json::json!({
                    "name": n, "startTime": crate::engine::time_text(*a), "endTime": crate::engine::time_text(*b) })).collect());
            }
        }
        None => for k in ["duration", "durationTime", "chapters"] { if !old_meta[k].is_null() { meta[k] = old_meta[k].clone(); } },
    }
    if !old_meta[crate::looks::KEY].is_null() { meta[crate::looks::KEY] = old_meta[crate::looks::KEY].clone(); }   // (1.169.0: its helper stays)
    meta["steamytoy_auto"] = serde_json::to_value(params)?;
    let mut json = serde_json::json!({
        "version": "1.0",
        "inverted": false,
        "range": 100,
        "metadata": meta,
        "actions": acts,
    });
    // (1.127.0, TODO 140) a .steamyscript: the same file plus steamytoy's own part (toy, hits, song parts, safety)
    if crate::sfile::is_steamy(path) {
        let way = match way_of(params) { "classic" => "beat", w => w };
        crate::sfile::add_steamy(&mut json, &params.toy, way, None);
        if let Some(b) = extra.and_then(|x| x.beat.clone()).filter(|b| b.is_object()) { json["steamy"]["beat"] = b; }
        if let Some(m) = extra.and_then(|x| x.music.as_deref()).filter(|_| way == "beat" && params.toy != "stroke") { crate::sfile::add_why(&mut json, m); }
        if let Some(p) = extra.and_then(|x| x.print.clone()).filter(|p| p.is_object()) { json["steamy"]["print"] = p; }
    }
    crate::sfile::say_first(&mut json, title, crate::sfile::is_steamy(path));
    crate::sfile::write_safe(path, &serde_json::to_string(&json)?)?;
    Ok(())
}

/// Settings stored in an auto-generated funscript (None for real scripts).
pub fn read_params(path: &Path) -> Option<AutoParams> {
    params_in(&*crate::sfile::head(path)?, path)
}
/// (1.180.0) … from a file that's already read
pub fn params_in(v: &serde_json::Value, path: &Path) -> Option<AutoParams> {
    let m = &v["metadata"]["steamytoy_auto"];
    if m.is_null() { return None; }   // a real funscript
    // a steamyscript whose settings don't read (an older format) – said in the log instead of quietly playing it as a funscript
    serde_json::from_value(m.clone()).map_err(|e| log::warn!("[auto] a steamyscript's settings don't read ({e}): {}", path.display())).ok()
}

/// (1.63.2) Which settings differ between two versions of a steamyscript, for the log: "shape rhythm → sound", lists by
/// their length ("cuts 56 → 60 items"), settings in a group (the JOI's) by name only. Empty: nothing changed.
pub fn changed_settings(a: &AutoParams, b: &AutoParams) -> Vec<String> {
    use serde_json::Value as V;
    let (Ok(V::Object(x)), Ok(V::Object(y))) = (serde_json::to_value(a), serde_json::to_value(b)) else { return vec![] };
    let word = |v: Option<&V>| -> String {
        match v {
            None | Some(V::Null) => "–".into(),
            Some(V::Number(n)) => { let f = n.as_f64().unwrap_or(0.0); let s = format!("{:.2}", f); s.trim_end_matches('0').trim_end_matches('.').to_string() }
            Some(V::String(s)) if s.is_empty() => "\"\"".into(),
            Some(V::String(s)) => s.chars().take(40).collect(),
            Some(V::Bool(t)) => if *t { "on".into() } else { "off".into() },
            Some(V::Array(l)) => format!("{} items", l.len()),
            Some(V::Object(_)) => "set".into(),
        }
    };
    let mut keys: Vec<&String> = x.keys().chain(y.keys()).collect();
    keys.sort(); keys.dedup();
    keys.into_iter().filter(|k| k.as_str() != "engine_gen").filter_map(|k| {
        let (p, q) = (x.get(k), y.get(k));
        let same = match (p, q) {
            (Some(V::Number(m)), Some(V::Number(n))) => (m.as_f64().unwrap_or(0.0) - n.as_f64().unwrap_or(0.0)).abs() < 0.005,
            (Some(V::Array(l)), Some(V::Array(r))) => l.len() == r.len(),   // (what the AI saw: by its size only)
            (Some(V::Object(_)), Some(V::Object(_))) => p == q,
            _ => p == q || (p.is_none() && q == Some(&V::Null)) || (q.is_none() && p == Some(&V::Null)),
        };
        if same { return None; }
        if matches!((p, q), (Some(V::Object(_)), Some(V::Object(_)))) { return Some(format!("{k} changed")); }
        Some(format!("{k} {} → {}", word(p), word(q)))
    }).collect()
}

/// The name added after the video name (0.28.10): "Clip steamyscript beat vibe.funscript" – which app made it, then
/// how (beat = from the music, grind = from the action), then for which toy.
// 1.46.0 (the user via Fable, 2026-12-06: "steamyfixscript and steamybeatscript: yes to both"): Classic's word is steamybeatscript;
// "steamyscript" stays in LEGACY_SUFFIXES, so files with the old name are found for good (others' files, backups, offline ones).
pub const DEFAULT_SUFFIX: &str = "steamybeatscript";
/// 1.46.0 – the default word before (1.3.26 – 1.45.0): a setting that still says it moves to the new one
pub const PREV_DEFAULT_SUFFIX: &str = "steamyscript";
/// Every other name a steamyscript can carry – still recognised (made by the other build, or by older versions).
const LEGACY_SUFFIXES: [&str; 6] = ["steamyscript", "steamyproscript", "steamyjoiscript", "steamytoy-auto-script", "AUTO-GEN", "steamyheroscript"];
/// The name before 0.28.10 – a setting that still says it moves to the new one.
pub const OLD_DEFAULT_SUFFIX: &str = "steamytoy-auto-script";

/// How a steamyscript was made, as the word in its file name: "beat" (from the music) or "grind" (from the action).

/// (current name, every name ever used) – set from the settings at start and on every change.
static SUFFIXES: std::sync::RwLock<(String, Vec<String>)> = std::sync::RwLock::new((String::new(), Vec::new()));

/// Characters Windows doesn't allow in file names are dropped; empty → the default.
pub fn clean_suffix(s: &str) -> String {
    let c: String = s.chars().filter(|c| !r#"<>:"/\|?*"#.contains(*c) && !c.is_control()).collect();
    let c = c.trim().trim_end_matches('.').trim().to_string();
    if c.is_empty() { DEFAULT_SUFFIX.into() } else { c }
}

/// Tests that touch the global name take turns.
#[cfg(test)]
pub static TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub fn set_suffixes(current: &str, history: &[String]) {
    let cur = clean_suffix(current);
    let mut all: Vec<String> = vec![cur.clone(), DEFAULT_SUFFIX.into()];
    all.extend(LEGACY_SUFFIXES.iter().map(|s| s.to_string()));
    all.extend(history.iter().map(|h| clean_suffix(h)));
    all.dedup();
    *SUFFIXES.write().unwrap() = (cur, all);
}

pub fn suffix() -> String {
    let g = SUFFIXES.read().unwrap();
    if g.0.is_empty() { DEFAULT_SUFFIX.into() } else { g.0.clone() }
}

/// "Clip" → "Clip steamytoy-auto-script"
pub fn script_name(video_name: &str) -> String {
    format!("{video_name} {}", suffix())
}

/// A new steamyscript's name: "Clip", "stroke" → "Clip steamyscript stroke" ("any" → without the toy). 0.28.13: no
/// word for how it was made any more (one way per app) – "… beat / grind / gen …" from before stay recognised.
pub fn script_name_new(video_name: &str, kind: &str) -> String { script_name_for(video_name, kind, "classic") }
/// 1.3.18: a Pro version is its own file – so it doesn't overwrite the Classic one (both stay, and the player swaps
/// between them). 1.3.26: named with the brand word – "Clip steamyproscript vibe" (with your own word: "Clip <word> pro
/// vibe"); "… steamyscript pro vibe" from 1.3.18 – 1.3.25 stays recognised.
pub fn script_name_for(video_name: &str, kind: &str, way: &str) -> String {
    let w = suffix();
    let base = match (way != "classic", w.eq_ignore_ascii_case(DEFAULT_SUFFIX)) {
        (true, true) => format!("{video_name} {}", way_word(way)),
        (true, false) => format!("{video_name} {w} {way}"),
        (false, _) => script_name(video_name),
    };
    match kind_word(kind) {
        Some(w) => format!("{base} {w}"),
        None => base,
    }
}

pub fn file_name_new(video_name: &str, kind: &str) -> String {
    format!("{}.funscript", script_name_new(video_name, kind))
}
pub fn file_name_for(video_name: &str, kind: &str, way: &str) -> String {
    format!("{}.funscript", script_name_for(video_name, kind, way))
}

/// Every file name a video's steamyscript of this kind can have – the current name first, then the other build's and
/// the older ones, with and without "beat" / "grind" (for finding existing ones).
pub fn file_names_for(video_name: &str, kind: &str) -> Vec<String> {
    let g = SUFFIXES.read().unwrap();
    let mut sufs: Vec<String> = if g.1.is_empty() { vec![suffix()] } else { g.1.clone() };
    drop(g);
    for l in LEGACY_SUFFIXES { if !sufs.iter().any(|s| s.eq_ignore_ascii_case(l)) { sufs.push(l.to_string()); } }
    let kw = kind_word(kind).map(|w| format!(" {w}")).unwrap_or_default();
    let mut out = vec![];
    for s in &sufs { for e in ["", "pro", "joi", "hero", "beat", "grind", "gen"] {
        let e = if e.is_empty() { String::new() } else { format!(" {e}") };
        out.push(format!("{video_name} {s}{e}{kw}.funscript"));
    } }
    out
}

/// 1.3.26 – how steamyscripts are saved (Settings → Library → steamyscripts, and the first-start setup)
#[derive(Clone, Debug, Default)]
pub struct Naming {
    /// "" = steamytoy style, "players" = the main one under the video's own name, "own" = your word (auto_suffix)
    pub mode: String,
    /// "" = next to the video, "folder" = all in `dir`
    pub place: String,
    pub dir: String,
    /// in "players": which one gets the video's name – "pro" / "classic", "vibrate" / "stroke"
    pub main: String,
    pub main_kind: String,
}
static NAMING: std::sync::RwLock<Option<Naming>> = std::sync::RwLock::new(None);
pub fn naming() -> Naming { NAMING.read().unwrap().clone().unwrap_or_default() }
/// From the settings: the name word (yours only in "own"; one you used before stays recognised) and the rest
pub fn set_naming(lib: &crate::store::LibrarySettings) {
    let mut hist = lib.auto_suffix_history.clone();
    let custom = !lib.auto_suffix.trim().is_empty() && !lib.auto_suffix.trim().eq_ignore_ascii_case(DEFAULT_SUFFIX);
    if custom { hist.push(lib.auto_suffix.clone()); }
    let cur = if lib.auto_names == "own" { lib.auto_suffix.as_str() } else { DEFAULT_SUFFIX };
    set_suffixes(cur, &hist);
    *NAMING.write().unwrap() = Some(Naming {
        mode: lib.auto_names.clone(), place: lib.auto_place.clone(), dir: lib.auto_dir.clone(),
        main: if lib.auto_main.is_empty() { "pro".into() } else { lib.auto_main.clone() },
        main_kind: if lib.auto_main_kind.is_empty() { "vibrate".into() } else { lib.auto_main_kind.clone() },
    });
}
/// A word steamytoy uses itself – your own word can't be one of them
pub fn word_taken(w: &str) -> bool {
    let w = w.trim().to_lowercase();
    ["vibe", "stroke", "pro", "joi", "gen", "beat", "grind", "funscript", "steamyproscript", "steamyjoiscript", "steamyscript", "steamybeatscript", "steamyfixscript", "hero", "steamyheroscript"].contains(&w.as_str())
}
/// The file name for `video` + `tail` (" steamyscript vibe", " steamyproscript vibe – Wild" …) in `dir`, kept under
/// Windows' path limit: a long video name gets shorter ("…") – the tail steamytoy needs stays whole
pub fn fit_name(dir: &Path, video: &str, tail: &str) -> String {
    const MAX: usize = 240;
    let room = MAX.saturating_sub(dir.to_string_lossy().chars().count() + 1 + tail.chars().count() + ".funscript".len());
    let v: String = if video.chars().count() > room { let mut s: String = video.chars().take(room.max(9) - 1).collect(); s = s.trim_end().to_string(); s.push('…'); s } else { video.to_string() };
    format!("{v}{tail}.funscript")
}
/// " steamyscript vibe" – what comes after the video's name
pub fn name_tail(kind: &str, way: &str) -> String { script_name_for("", kind, way) }

/// 1.68.0 (Idea 3, steamyexport – the user, 2026-12-11: "the only place a script lands in your folders"): new steamyscripts
/// wait here as drafts until they're exported (cmd/export.rs). They play from here like any other.
pub fn drafts_dir() -> PathBuf {
    let d = crate::store::data_dir().join("drafts");
    let _ = std::fs::create_dir_all(&d);
    d
}
/// 1.68.0 – drafts, except for the farm (`STEAMYTOY_BESIDE=1`): it collects its scripts next to the videos
pub fn drafts_on() -> bool {
    if cfg!(test) { return false; }   // (the tests check the places next to the video, as before)
    std::env::var("STEAMYTOY_BESIDE").map(|v| v.trim() != "1").unwrap_or(true)
}

/// Fallback folder for steamyscripts that can't go next to the video.
pub fn fallback_dir() -> PathBuf {
    let d = crate::store::data_dir().join("auto-gen");
    let _ = std::fs::create_dir_all(&d);
    d
}

pub fn file_name(video_name: &str) -> String {
    format!("{}.funscript", script_name(video_name))
}

/// Is there anything to feel in this audio at all? (silent tracks are common with animations)
pub fn is_silent(env: &Envelope) -> bool {
    env.full.iter().cloned().fold(0f32, f32::max) < 1e-7
}

/// "Clip steamytoy-auto-script" / "Clip AUTO-GEN" / "Clip <any name used before>" → ("Clip", true);
/// "Clip" → ("Clip", false)
pub fn base_name(script_stem: &str) -> (&str, bool) {
    let (base, kind) = parse_name(script_stem);
    (base, kind.is_some())
}

/// "Clip steamytoy-auto-script stroke" → ("Clip", Some("stroke")); "… vibe" → Some("vibrate");
/// "Clip steamytoy-auto-script" → Some("any"); "Clip" → ("Clip", None)
pub fn parse_name(script_stem: &str) -> (&str, Option<&'static str>) {
    let lower = script_stem.to_lowercase();
    for (word, kind) in [(" vibe", "vibrate"), (" stroke", "stroke")] {
        if lower.ends_with(word) && script_stem.is_char_boundary(script_stem.len() - word.len()) {
            let rest = &script_stem[..script_stem.len() - word.len()];
            if let (base, true) = base_name_engine(rest) {
                return (base, Some(kind));
            }
        }
    }
    match base_name_engine(script_stem) {
        (base, true) => (base, Some("any")),
        (base, false) => (base, None),
    }
}

/// "Clip steamyscript beat" / "Clip steamyscript" → ("Clip", true, 0); "… grind" → 1; "… gen" (steamygen) → 2 – the
/// word for how it was made is optional
fn base_name_engine(stem: &str) -> (&str, bool) {
    let lower = stem.to_lowercase();
    for w in [" beat", " grind", " gen", " pro", " joi", " hero"] {
        if lower.ends_with(w) && stem.is_char_boundary(stem.len() - w.len()) {
            if let (base, true) = base_name_plain(&stem[..stem.len() - w.len()]) { return (base, true); }
        }
    }
    base_name_plain(stem)
}

fn base_name_plain(script_stem: &str) -> (&str, bool) {
    let lower = script_stem.to_lowercase();
    let g = SUFFIXES.read().unwrap();
    let fallback: Vec<String> = std::iter::once(DEFAULT_SUFFIX.to_string()).chain(LEGACY_SUFFIXES.iter().map(|s| s.to_string())).collect();
    let list = if g.1.is_empty() { &fallback } else { &g.1 };
    for suf in list {
        let tail = format!(" {}", suf.to_lowercase());
        if lower.len() > tail.len() && lower.ends_with(&tail) && script_stem.is_char_boundary(script_stem.len() - tail.len()) {
            return (&script_stem[..script_stem.len() - tail.len()], true);
        }
    }
    (script_stem, false)
}


// ------------------------------------------------------------ the sound analysis, kept on disk
//
// Reading a video's sound means reading the WHOLE video file once – slow and memory-hungry for big (4K)
// videos. The result is tiny (the curves above, one value per 10 ms), so it's kept in the data folder:
// tuning a steamyscript later never has to read that video again. The file name is a number made from
// the video's path, size and date – a changed video is simply read again. No audio, no video names.

/// Upper limit for all kept analyses together; the ones used longest ago go first.
const CACHE_MAX_BYTES: u64 = 500 * 1024 * 1024;
const MAGIC: &[u8; 6] = b"STSND2";
/// (until 1.211.0: without the ears for rolls. Still good for everything but writing a Beat, `Envelope::old`)
const MAGIC1: &[u8; 6] = b"STSND1";

pub fn cache_dir() -> PathBuf {
    let d = crate::store::data_dir().join("sound-cache");
    let _ = std::fs::create_dir_all(&d);
    d
}

/// FNV-1a: a stable number for a text (the same in every steamytoy version).
pub(crate) fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// Where a video's analysis is kept (None if the video can't be looked at).
pub fn cache_path(video: &Path) -> Option<PathBuf> {
    let m = std::fs::metadata(video).ok()?;
    let mtime = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
    let id = fnv(&format!("{}|{}|{}", video.to_string_lossy().to_lowercase(), m.len(), mtime));
    Some(cache_dir().join(format!("{id:016x}.snd")))
}

pub fn encode(env: &Envelope) -> Vec<u8> {
    let n = env.len();
    let banded = env.bands.len() == BANDS.len();
    let has_low = env.low.len() >= n;
    let mut out = Vec::with_capacity(12 + n * 4 * (1 + has_low as usize + if banded { BANDS.len() } else { 0 }));
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&(n as u32).to_le_bytes());
    out.push(if banded { BANDS.len() as u8 } else { 0 });
    out.push(has_low as u8);
    let mut put = |v: &[f32]| for x in &v[..n] { out.extend_from_slice(&x.to_le_bytes()) };
    put(&env.full);
    if has_low { put(&env.low); }
    if banded { for b in &env.bands { put(b); } }
    if env.ears.len() == crate::roll::N { for e in &env.ears { out.extend_from_slice(&(e.len() as u32).to_le_bytes()); out.extend_from_slice(e.as_bytes()); } }
    out
}

pub fn decode(data: &[u8]) -> Option<Envelope> {
    if data.len() < 12 || (&data[..6] != MAGIC && &data[..6] != MAGIC1) {
        return None;
    }
    let n = u32::from_le_bytes(data[6..10].try_into().ok()?) as usize;
    let nb = data[10] as usize;
    let has_low = data[11] == 1;
    if nb != 0 && nb != BANDS.len() {
        return None;
    }
    let need = 12 + n * 4 * (1 + has_low as usize + nb);
    if data.len() < need || (&data[..6] == MAGIC1 && data.len() != need) {
        return None;
    }
    let mut at = 12;
    let mut take = || {
        let v: Vec<f32> = data[at..at + n * 4].chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
        at += n * 4;
        v
    };
    let full = take();
    let low = if has_low { take() } else { vec![] };
    let bands = (0..nb).map(|_| take()).collect();
    let (mut ears, mut x) = (vec![], need);
    while x < data.len() {
        let k = u32::from_le_bytes(data.get(x..x + 4)?.try_into().ok()?) as usize;
        ears.push(String::from_utf8(data.get(x + 4..x + 4 + k)?.to_vec()).ok()?); x += 4 + k;
    }
    if !ears.is_empty() && ears.len() != crate::roll::N { return None; }
    Some(Envelope { full, low, bands, ears, old: &data[..6] == MAGIC1, ..Default::default() })
}

/// Keep a video's analysis (and make room if the kept ones grew too big).
pub fn save_cache(video: &Path, env: &Envelope) {
    let Some(p) = cache_path(video) else { return };
    let tmp = p.with_extension("tmp");
    if std::fs::write(&tmp, encode(env)).is_ok() {
        let _ = std::fs::rename(&tmp, &p);
    }
    trim_cache(CACHE_MAX_BYTES);
}

/// A kept analysis of this video, if it's still the same file.
pub fn load_cache(video: &Path) -> Option<Envelope> {
    let p = cache_path(video)?;
    let mut env = decode(&std::fs::read(&p).ok()?)?;
    env.round = crate::round::of(video);
    // used now: it moves to the back of the "drop first" line
    if let Ok(f) = std::fs::File::options().write(true).open(&p) {
        let _ = f.set_modified(std::time::SystemTime::now());
    }
    Some(env)
}

fn trim_cache(max: u64) {
    let Ok(rd) = std::fs::read_dir(cache_dir()) else { return };
    let mut files: Vec<(std::time::SystemTime, u64, PathBuf)> = rd.filter_map(|e| e.ok())
        .filter_map(|e| { let m = e.metadata().ok()?; m.is_file().then(|| (m.modified().unwrap_or(std::time::UNIX_EPOCH), m.len(), e.path())) })
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    files.sort_by_key(|f| f.0);
    for (_, len, p) in files {
        if total <= max {
            break;
        }
        if std::fs::remove_file(&p).is_ok() {
            total = total.saturating_sub(len);
        }
    }
}

/// Average loudness per band (dB) – the little spectrum in the steamyscript panel.
pub fn band_db(env: &Envelope) -> Vec<f64> {
    env.bands.iter().map(|b| {
        let mean = b.iter().map(|&x| x as f64).sum::<f64>() / (b.len().max(1) as f64);
        10.0 * (mean + 1e-12).log10()
    }).collect()
}


// ------------------------------------------------------------ steamyscript styles (your own, and shareable)
//
// A style is the steamyscript's settings under a name – "My hard drops". It can be applied to any video, set as
// the default for new steamyscripts, and shared as ONE small file (name.steamystyle, JSON). The file holds only
// the settings: no video names, no paths. Everything read from a file is checked and kept in range.

/// The settings a style carries (the steamyscript's sliders and choices).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct StyleSettings {
    pub shape: String,
    pub sensitivity: f64,
    pub density: f64,
    pub depth: f64,
    pub floor: f64,
    pub evenness: f64,
    pub freq_lo: f64,
    pub freq_hi: f64,
    /// everything else the panel saves with a style – song parts, groove, hit shape, layers … (0.28.18: they were
    /// dropped here on every save, so a style came back after a restart with only the eight settings above). Checked
    /// in `clean_settings`: short lower-case names, numbers in range, on / off, short words.
    #[serde(flatten)]
    pub extra: std::collections::BTreeMap<String, serde_json::Value>,
}
impl Default for StyleSettings {
    fn default() -> Self {
        Self { shape: "rhythm".into(), sensitivity: 0.5, density: 0.5, depth: 1.0, floor: 0.0, evenness: 0.3, freq_lo: 20.0, freq_hi: 200.0, extra: Default::default() }
    }
}

/// One style – in the settings, and as the shared file.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Style {
    /// file format version (1)
    pub steamytoy_style: u32,
    /// (1.161.0) stays the same when it's renamed: scripts remember their style by it. Never in a shared file
    #[serde(skip_serializing_if = "String::is_empty")]
    pub id: String,
    pub name: String,
    /// "vibrate" | "stroke" | "" (for both)
    pub made_for: String,
    pub settings: StyleSettings,
    /// the steamyhelper look saved with the style (style, colours, size …) – optional, older styles have none
    #[serde(skip_serializing_if = "Option::is_none")]
    pub helper: Option<serde_json::Value>,
    /// one version per toy kind ("vibrate" / "stroke") – a style can have both (since 0.16.6); `settings` stays the
    /// version it was made with (`made_for`), so older steamytoy versions still read it
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub versions: std::collections::BTreeMap<String, StyleSettings>,
    /// (1.150.1, the user: "the saved style does not work well, it doenst save most of the things i set") What Beat adds
    /// (`plain`: what's left out), its eyes on / off and the toy's feel (`feel`: Strength, Hit shape, Bump width …) – optional
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub extra: Option<serde_json::Value>,
    /// (1.190.0, TODO 270 + 271) what it's for: "" = Beat, "hero" = Hero. They have lists, a ★ and files of their own and never mix
    #[serde(skip_serializing_if = "String::is_empty")]
    pub way: String,
    /// a style may hold only some of its three parts (feel · helper); one without the feel says so here
    #[serde(skip_serializing_if = "is_false")]
    pub no_feel: bool,
    /// up to 1.215 steamytreats on or off with this style; the window turns it into the helper's effect Hearts (`styHearts`)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub treats: Option<bool>,
    /// Hero's own feel: how thick each hit is (w), its shape (s), what's left out (plain), edge mode (edge), its strength (lo, hi)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hero: Option<serde_json::Value>,
    /// (1.204.0) Fix's own feel: its switches (set), Thrust strength (thrust) and its sliders (fix.rs `Feel`, only what was changed)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<serde_json::Value>,
}
impl Default for Style {
    fn default() -> Self {
        Self { steamytoy_style: 1, id: String::new(), name: String::new(), made_for: String::new(), settings: StyleSettings::default(), helper: None, versions: Default::default(), extra: None, way: String::new(), no_feel: false, treats: None, hero: None, fix: None }
    }
}

/// (1.150.1) a style's extras from a file: `plain` = up to 20 short words, `eyes` = on / off, `feel` = up to 40 short
/// names each with a number (kept within ±10000), on / off or a short word. Everything else is dropped.
pub fn clean_extra(v: &serde_json::Value) -> Option<serde_json::Value> {
    let o = v.as_object()?;
    let word = |x: &str, n: usize| !x.is_empty() && x.len() <= n && x.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
    let mut out = serde_json::Map::new();
    if let Some(a) = o.get("plain").and_then(|x| x.as_array()) {
        out.insert("plain".into(), serde_json::Value::Array(a.iter().filter_map(|x| x.as_str()).filter(|x| word(x, 24)).take(20).map(|x| serde_json::json!(x)).collect()));
    }
    if let Some(b) = o.get("eyes").and_then(|x| x.as_bool()) { out.insert("eyes".into(), serde_json::json!(b)); }
    if let Some(f) = o.get("feel").and_then(|x| x.as_object()) {
        let mut m = serde_json::Map::new();
        for (k, v) in f.iter().filter(|(k, _)| word(k, 32)).take(40) {
            let v = match v {
                serde_json::Value::Number(n) => match n.as_f64() { Some(x) if x.is_finite() => serde_json::json!(x.clamp(-10000.0, 10000.0)), _ => continue },
                serde_json::Value::Bool(b) => serde_json::json!(b),
                serde_json::Value::String(t) if word(t, 24) => serde_json::json!(t),
                _ => continue,
            };
            m.insert(k.clone(), v);
        }
        out.insert("feel".into(), serde_json::Value::Object(m));
    }
    if out.is_empty() { None } else { Some(serde_json::Value::Object(out)) }
}

/// (1.190.0) Hero's part of a style from a file: a thickness and a shape in range, short words, on / off
pub fn clean_hero(v: &serde_json::Value) -> Option<serde_json::Value> {
    let o = v.as_object()?; let mut out = serde_json::Map::new();
    if let Some(x) = o.get("w").and_then(|x| x.as_f64()).filter(|x| x.is_finite()) { out.insert("w".into(), serde_json::json!(x.clamp(20.0, 300.0))); }
    if let Some(x) = o.get("s").and_then(|x| x.as_f64()).filter(|x| x.is_finite()) { out.insert("s".into(), serde_json::json!(x.clamp(0.0, HERO_OWN as f64) as u8)); }
    // (1.198.0) a drawn shape comes along with its points; without them the number means nothing
    if out.get("s").and_then(|x| x.as_u64()) == Some(HERO_OWN as u64) { match o.get("own").and_then(crate::shapes::OwnShape::read) { Some(s) => { out.insert("own".into(), s.json()); } None => { out.insert("s".into(), 4.into()); } } }
    for k in ["lo", "hi"] { if let Some(x) = o.get(k).and_then(|x| x.as_f64()).filter(|x| x.is_finite()) { out.insert(k.into(), serde_json::json!(x.clamp(0.0, 1.0))); } }
    if let Some(serde_json::Value::Object(p)) = clean_extra(&serde_json::json!({ "plain": o.get("plain") })) { out.extend(p); }
    if let Some(b) = o.get("edge").and_then(|x| x.as_bool()) { out.insert("edge".into(), b.into()); }
    (!out.is_empty()).then_some(serde_json::Value::Object(out))
}

/// what a style can be for: Beat, Hero, Fix (1.204.0)
pub const WAYS: [&str; 3] = ["", "hero", "fix"];
/// (1.204.0) Fix's part of a style from a file: its switches, and each slider in its range. A shape it doesn't know is left out
pub fn clean_fix(v: &serde_json::Value) -> Option<serde_json::Value> {
    let o = v.as_object()?; let mut out = serde_json::Map::new();
    let set: serde_json::Map<_, _> = o.get("set").and_then(|x| x.as_object()).into_iter().flatten()
        .filter(|(k, v)| v.is_boolean() && ["low", "tiny", "fast", "calm", "numb", "end"].contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
    out.insert("set".into(), serde_json::Value::Object(set));
    for (k, lo, hi) in [("thrust", 0.0, 1.0), ("lo", 0.0, 0.95), ("hi", 0.05, 1.0), ("dynamics", 0.0, 1.0), ("width", 20.0, 300.0), ("soft", 0.0, 1.0), ("busy", 0.0, 1.0), ("grow", -1.0, 1.0), ("rest", 0.0, 60.0), ("vary", 0.0, 1.0)] {
        if let Some(x) = o.get(k).and_then(|x| x.as_f64()).filter(|x| x.is_finite()) { out.insert(k.into(), serde_json::json!(x.clamp(lo, hi))); }
    }
    match o.get("shape").and_then(|x| x.as_str()) {
        Some("own") => if let Some(s) = o.get("own").and_then(crate::shapes::OwnShape::read) { out.insert("shape".into(), "own".into()); out.insert("own".into(), s.json()); },
        Some(s) if ["fade", "block", "spike", "peak", "step", "swell", "bell", "kick", "double", "throb"].contains(&s) => { out.insert("shape".into(), s.into()); }
        _ => {}
    }
    Some(serde_json::Value::Object(out))
}

/// The steamyhelper look from a style (maybe a file someone shared): only the known settings, each checked –
/// a list of allowed words, a #rrggbb colour, a number kept in its range, or on / off. Everything else is dropped.
pub fn clean_helper(v: &serde_json::Value) -> Option<serde_json::Value> {
    let o = v.as_object()?;
    let mut out = serde_json::Map::new();
    const STYLES: &[&str] = &["ring", "glow", "dot", "edge", "beat", "glitch"];
    // which helpers are on (several at once since 0.16.0)
    if let Some(list) = o.get("styles").and_then(|x| x.as_array()) {
        let mut on: Vec<serde_json::Value> = vec![];
        for s in list.iter().filter_map(|x| x.as_str()) {
            if STYLES.contains(&s) && !on.iter().any(|x| x == s) { on.push(s.into()); }
        }
        // (1.169.0: a look out of the new effects alone has none of the seven)
        if !on.is_empty() || o.get("fx").is_some_and(|x| x.is_object()) { out.insert("styles".into(), serde_json::Value::Array(on)); }
    }
    let words: [(&str, &[&str]); 10] = [
        ("style", STYLES), ("trail", &["off", "short", "long"]),
        ("flashMode", &["off", "ring", "big", "screen"]), ("handles", &["hover", "always", "hidden"]),
        ("blend", &["normal", "screen", "bright"]), ("outline", &["none", "dark", "light"]), ("beatLayout", &["rail", "lane", "converge"]),
        ("edgeAt", &["player", "picture"]), ("edgeCol", &["mine", "picture"]),
        ("glitchStyle", &["lens", "side", "steamy", "wave", "shaky"]),
    ];
    for (k, allowed) in words {
        if let Some(s) = o.get(k).and_then(|x| x.as_str()) {
            if allowed.contains(&s) { out.insert(k.into(), s.into()); }
        }
    }
    for k in ["low", "high"] {
        if let Some(s) = o.get(k).and_then(|x| x.as_str()) {
            if s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit()) { out.insert(k.into(), s.to_lowercase().into()); }
        }
    }
    let numbers: [(&str, f64, f64); 14] = [
        ("much", 0.0, 1.5), ("flashAmt", 0.0, 1.5),
        ("size", 0.4, 5.0), ("opacity", 0.02, 1.0), ("thick", 1.0, 10.0), ("soft", 0.0, 1.0), ("stretch", 0.0, 2.0),
        ("pulse", 0.0, 3.0), ("boost", 0.5, 3.0), ("spot", 0.0, 0.8), ("edge", 0.0, 1.0), ("beatGlow", 0.0, 1.0),
        ("glitch", 0.0, 1.0), ("edges", 0.0, 1.0),
    ];
    for (k, lo, hi) in numbers {
        if let Some(x) = o.get(k).and_then(|x| x.as_f64()) {
            if x.is_finite() { out.insert(k.into(), serde_json::json!(x.clamp(lo, hi))); }
        }
    }
    // (1.169.0) the effects from 1.164.0: how strong each one is, its size, where the colours come from, which look it is, and the spot on the video
    let id = |k: &str| !k.is_empty() && k.len() <= 24 && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if let Some(m) = o.get("fx").and_then(|x| x.as_object()) {
        let l: serde_json::Map<_, _> = m.iter().filter(|(k, _)| id(k)).filter_map(|(k, v)| v.as_f64().map(|x| (k.clone(), serde_json::json!(x.clamp(0.0, 1.5))))).take(60).collect();
        out.insert("fx".into(), serde_json::Value::Object(l));
    }
    if let Some(m) = o.get("fxo").and_then(|x| x.as_object()) {
        let l: serde_json::Map<_, _> = m.iter().filter(|(k, _)| id(k)).filter_map(|(k, v)| {
            let mut one = serde_json::Map::new();   // (1.170.0: also from which strength of a hit on it shows)
            for (w, lo, hi) in [("size", 0.1, 5.0), ("from", 0.0, 0.95)] { if let Some(x) = v[w].as_f64() { one.insert(w.into(), serde_json::json!(x.clamp(lo, hi))); } }
            (!one.is_empty()).then(|| (k.clone(), serde_json::Value::Object(one)))
        }).take(60).collect();
        out.insert("fxo".into(), serde_json::Value::Object(l));
    }
    for k in ["fxCol", "look"] { if let Some(s) = o.get(k).and_then(|x| x.as_str()).filter(|s| id(s)) { out.insert(k.into(), s.into()); } }
    if let Some(p) = o.get("place").and_then(|x| x.as_object()) {
        let g = |k: &str, lo: f64, hi: f64| p.get(k).and_then(|x| x.as_f64()).map(|x| x.clamp(lo, hi));
        if let (Some(ax), Some(ay), Some(bx), Some(by), Some(r)) = (g("ax", -0.05, 1.05), g("ay", -0.05, 1.05), g("bx", -0.05, 1.05), g("by", -0.05, 1.05), g("r", 0.015, 0.3)) {
            out.insert("place".into(), serde_json::json!({ "ax": ax, "ay": ay, "bx": bx, "by": by, "r": r }));
        }
    }
    // colours per helper (since 0.17.1): spot / edge / beat → low, high (#rrggbb), follow
    if let Some(cs) = o.get("cols").and_then(|x| x.as_object()) {
        let mut out_c = serde_json::Map::new();
        for g in ["spot", "ring", "glow", "dot", "edge", "beat"] {
            let Some(c) = cs.get(g).and_then(|x| x.as_object()) else { continue };
            let mut one = serde_json::Map::new();
            for k in ["low", "high"] {
                if let Some(s) = c.get(k).and_then(|x| x.as_str()) {
                    if s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|ch| ch.is_ascii_hexdigit()) { one.insert(k.into(), s.to_lowercase().into()); }
                }
            }
            if let Some(b) = c.get("follow").and_then(|x| x.as_bool()) { one.insert("follow".into(), b.into()); }
            if !one.is_empty() { out_c.insert(g.into(), serde_json::Value::Object(one)); }
        }
        if !out_c.is_empty() { out.insert("cols".into(), serde_json::Value::Object(out_c)); }
    }
    // each helper's own size, strength … (since 1.10.2): checked like the rest
    if let Some(own) = o.get("own").and_then(|x| x.as_object()) {
        let mut out_o = serde_json::Map::new();
        for g in ["ring", "glow", "dot", "beat"] {
            let Some(c) = own.get(g).and_then(|x| x.as_object()) else { continue };
            let only: serde_json::Map<_, _> = c.iter().filter(|(k, _)| ["size", "opacity", "thick", "pulse", "boost", "trail", "soft", "stretch"].contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
            if let Some(one) = clean_helper(&serde_json::Value::Object(only)) { out_o.insert(g.into(), one); }
        }
        if !out_o.is_empty() { out.insert("own".into(), serde_json::Value::Object(out_o)); }
    }
    for k in ["follow", "line", "edgeFlash", "beatParts", "glitchTear", "shown"] {
        if let Some(b) = o.get(k).and_then(|x| x.as_bool()) { out.insert(k.into(), b.into()); }
    }
    (!out.is_empty()).then_some(serde_json::Value::Object(out))
}

/// Biggest style file read (a real one is about 300 bytes).
pub const STYLE_FILE_MAX: u64 = 64 * 1024;

impl Style {
    /// Everything in range, a usable name, a known movement – whatever a file contained.
    pub fn cleaned(mut self) -> Self {
        self.id.clear();   // (a file's style gets its own id here)
        Self::clean_settings(&mut self.settings);
        // versions: only for the two toy kinds, each checked like the settings
        self.versions.retain(|k, _| k == "vibrate" || k == "stroke");
        for v in self.versions.values_mut() { Self::clean_settings(v); }
        if !["vibrate", "stroke"].contains(&self.made_for.as_str()) {
            self.made_for.clear();
        }
        // a name: printable, no path characters, at most 60 characters
        let name: String = self.name.chars().filter(|c| !c.is_control() && !r#"<>:"/\|?*"#.contains(*c)).take(60).collect();
        self.name = if name.trim().is_empty() { "Shared style".into() } else { name.trim().to_string() };
        self.helper = self.helper.as_ref().and_then(clean_helper);
        self.extra = self.extra.as_ref().and_then(clean_extra);
        if !WAYS.contains(&self.way.as_str()) { self.way.clear(); }
        self.fix = if self.way == "fix" { self.fix.as_ref().and_then(clean_fix) } else { None };
        self.hero = if self.way == "hero" { self.hero.as_ref().and_then(clean_hero) } else { None };
        self.steamytoy_style = 1;
        self
    }

    /// One version's settings, each kept in its range (they may come from a file someone shared).
    fn clean_settings(s: &mut StyleSettings) {
        let unit = |x: f64, d: f64| if x.is_finite() { x.clamp(0.0, 1.0) } else { d };
        let def = StyleSettings::default();
        if !["rhythm", "sound", "beats"].contains(&s.shape.as_str()) {
            s.shape = def.shape.clone();
        }
        s.sensitivity = unit(s.sensitivity, def.sensitivity);
        s.density = unit(s.density, def.density);
        s.depth = unit(s.depth, def.depth).max(0.05);
        s.floor = unit(s.floor, def.floor).min(0.95);
        if s.depth < s.floor + 0.05 {
            s.depth = (s.floor + 0.05).min(1.0);
        }
        s.evenness = unit(s.evenness, def.evenness);
        s.freq_lo = if s.freq_lo.is_finite() { s.freq_lo.clamp(20.0, 3200.0) } else { def.freq_lo };
        s.freq_hi = if s.freq_hi.is_finite() { s.freq_hi.clamp(s.freq_lo * 1.25, 4000.0) } else { def.freq_hi.max(s.freq_lo * 1.25) };
        // the rest: a name of a–z, 0–9, _ (≤ 32), and a number (kept within ±10000), on / off or a short word – no more
        // than 100 of them; anything else a file brought along is dropped
        let word = |x: &str, n: usize| !x.is_empty() && x.len() <= n && x.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
        s.extra.retain(|k, v| word(k, 32) && match v {
            serde_json::Value::Number(n) => n.as_f64().is_some_and(|x| x.is_finite()),
            serde_json::Value::Bool(_) => true,
            serde_json::Value::String(t) => word(t, 24),
            serde_json::Value::Object(_) => k == "shape_own" && crate::shapes::OwnShape::read(v).is_some(),   // (1.198.0)
            _ => false,
        });
        if let Some(v) = s.extra.get_mut("shape_own") { *v = crate::shapes::OwnShape::read(v).map_or(serde_json::Value::Null, |x| x.json()); }
        if s.extra.get("beat_shape").and_then(|x| x.as_str()) == Some("own") && !s.extra.contains_key("shape_own") { s.extra.insert("beat_shape".into(), "fade".into()); }
        for v in s.extra.values_mut() {
            if let Some(x) = v.as_f64() { *v = serde_json::json!(x.clamp(-10000.0, 10000.0)); }
        }
        while s.extra.len() > 100 { let k = s.extra.keys().next_back().cloned().unwrap(); s.extra.remove(&k); }
    }

    /// Read a shared style file (checked).
    pub fn read_file(path: &Path) -> Result<Self> {
        let meta = std::fs::metadata(path)?;
        if meta.len() > STYLE_FILE_MAX {
            anyhow::bail!("That file is too big to be a steamytoy style.");
        }
        let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path)?)
            .map_err(|_| anyhow::anyhow!("That file isn't a steamytoy style."))?;
        if v.get("steamytoy_style").and_then(|x| x.as_u64()).is_none() {
            anyhow::bail!("That file isn't a steamytoy style.");
        }
        let st: Style = serde_json::from_value(v).map_err(|_| anyhow::anyhow!("That style file is damaged."))?;
        Ok(st.cleaned())
    }

    pub fn write_file(&self, path: &Path) -> Result<()> {
        std::fs::write(path, serde_json::to_string_pretty(&self.clone().cleaned())?)?;
        Ok(())
    }

    /// "My hard drops.steamystyle"
    pub fn file_name(&self) -> String {
        format!("{}.steamystyle", self.clone().cleaned().name)
    }
}

#[cfg(test)]
mod tests {
    /// bug hunt F57: no range the window can send crashes the listening (4000 Hz as "From" did)
    #[test]
    fn any_band_range_is_usable() {
        for (lo, hi) in [(4000.0, 4000.0), (3900.0, 100.0), (3700.0, 3700.0), (f64::NAN, 200.0), (50.0, f64::NAN), (-5.0, 1.0e9), (f64::INFINITY, f64::NEG_INFINITY)] {
            let (a, b) = super::band_range(lo, hi);
            assert!(a >= 20.0 && b <= 4000.0 && b >= a * 1.1 - 1e-9, "{lo} … {hi} gave {a} … {b}");
            let w = super::band_weights(lo, hi);
            assert!(w.iter().all(|x| x.is_finite()));
        }
        assert_eq!(super::band_range(60.0, 250.0), (60.0, 250.0), "a normal range stays as it is");
    }
    /// 1.125.0 – Hero for a stroker: never faster than the written speed, every bottom on a beat, nothing in a rest
    /// (1.192.0) sections: found, joined, split; the climb; off = as before; the hits stay where they are
    #[test]
    fn harder_every_section() {
        use super::{hero_climb, hero_line_by, hero_sections, hero_strokes, hero_strokes_by, Grow};
        let mut beats: Vec<f64> = vec![]; for k in 0..4 { beats.extend((0..20).map(|i| 2000.0 + k as f64 * 15000.0 + i as f64 * 500.0)); }
        beats.push(74000.0); beats.push(74500.0);   // two lone ones at the end aren't a section
        let rests = crate::bar::rests(&beats, 80000.0); let mut p = AutoParams { hero_shape: 0, hero_width: 40.0, depth: 1.0, ..Default::default() };
        let heads = |p: &AutoParams| hero_sections(&beats, p).iter().map(|s| s.a as i64).collect::<Vec<_>>();
        assert_eq!(heads(&p), [2000, 17000, 32000, 47000]);
        let mid = hero_sections(&beats, &p)[0].hi; p.hero_joins = vec![mid]; assert_eq!(heads(&p), [2000, 32000, 47000]);
        p.hero_cuts = vec![36750.0]; assert_eq!(heads(&p), [2000, 32000, 37000, 47000]); p.hero_joins.clear(); p.hero_cuts.clear();
        assert!(hero_climb(&beats, &p).is_none()); p.hero_grow = Some(Grow::default()); assert!(hero_climb(&beats, &p).is_none(), "off");
        let g = |what: &str, curve: &str, inside| Some(Grow { what: what.into(), last: 200.0, curve: curve.into(), inside, ..Default::default() });
        let at = |p: &AutoParams| { let c = hero_climb(&beats, p).unwrap(); [19, 39, 59, 79].map(|i| ((c[i].0 * 100.0).round() as i64, c[i].1 as i64)) };
        p.hero_grow = g("both", "even", false); assert_eq!(at(&p), [(40, 40), (60, 90), (80, 150), (100, 200)]);
        p.hero_grow = g("power", "slow", false); assert_eq!(at(&p), [(40, 40), (47, 40), (67, 40), (100, 40)]);
        p.hero_grow = g("power", "waves", false); assert_eq!(at(&p), [(40, 40), (60, 40), (50, 40), (100, 40)]);
        p.hero_own = vec![[33000.0, 25.0]]; assert_eq!(at(&p)[2].0, 25); p.hero_own.clear();
        for shape in 0..10u8 { for inside in [false, true] { for w in [40.0, 300.0] {
            p.hero_shape = shape; p.hero_width = w; p.hero_grow = g("both", "even", inside); let c = hero_climb(&beats, &p).unwrap(); let l = hero_line_by(&beats, &p, Some(&c));
            assert!(l.windows(2).all(|q| q[1].0 > q[0].0), "shape {shape}: time runs forward"); assert!(l.iter().all(|q| (0.0..=100.0).contains(&q.1)));
            let top = |k: usize| l.iter().filter(|q| q.0 >= beats[k * 20] - 1.0 && q.0 < beats[k * 20 + 19] + 700.0).map(|q| q.1).fold(0.0, f64::max);
            for k in 0..3 { assert!((top(k) - [40.0, 60.0, 80.0][k]).abs() < 0.6, "shape {shape} section {k}: {}", top(k)); }
            // a rule that changes nothing writes the same line
            let flat = vec![(1.0, w); beats.len()]; assert_eq!(hero_line_by(&beats, &p, Some(&flat)), super::hero_line(&beats, &p));
        } } }
        p.hero_grow = g("power", "even", false); let c = hero_climb(&beats, &p).unwrap(); let (a, b) = (hero_strokes(&beats, &rests, &p), hero_strokes_by(&beats, &rests, &p, Some(&c)));
        let deep = |l: &[(f64, f64)]| l.iter().filter(|q| q.1 == 0.0).map(|q| q.0 as i64).collect::<Vec<_>>();
        assert_eq!(deep(&a), beats.iter().map(|x| *x as i64).collect::<Vec<_>>(), "every hit is all the way down"); assert_eq!(deep(&a), deep(&b), "… whatever the power");
        let far = |l: &[(f64, f64)], k: usize| l.iter().filter(|q| q.0 > beats[k * 20] && q.0 < beats[k * 20 + 19]).map(|q| q.1).fold(0.0, f64::max);
        for (k, w) in [0.4, 0.6, 0.8, 1.0].iter().enumerate() { assert!((far(&b, k) / far(&a, k) - w).abs() < 0.001, "section {k}"); }
    }
    /// (1.193.0, TODO 283) the last hit before a pause is as long and as strong as the ones before it, whatever its shape and thickness, and nothing plays in the pause
    #[test]
    fn the_last_hit_before_a_pause_is_whole() {
        let mut beats: Vec<f64> = (0..12).map(|i| 5000.0 + i as f64 * 258.0).collect(); let end = beats[11]; beats.extend((0..12).map(|i| end + 2300.0 + i as f64 * 258.0));
        let rests = crate::bar::rests(&beats, 30000.0); assert_eq!(rests.len(), 3, "{rests:?}");
        for floor in [0.0, 0.2] { for shape in 0..10u8 { for w in [40.0, 130.0, 200.0, 300.0] {
            let p = AutoParams { hero_shape: shape, hero_width: w, floor, depth: 1.0, ..Default::default() }; let raw = super::hero_line(&beats, &p); let l = super::quiet_in(raw.clone(), &rests, floor * 100.0);
            let at = |l: &[(f64, f64)], t: f64| { let k = l.partition_point(|q| q.0 <= t).clamp(1, l.len() - 1); let (a, b) = (l[k - 1], l[k]); if t > b.0 { return b.1; } a.1 + (b.1 - a.1) * ((t - a.0) / (b.0 - a.0)).clamp(0.0, 1.0) };
            assert!(l.windows(2).all(|q| q[1].0 > q[0].0), "{shape} {w}: time runs forward");
            // the hits on both sides of the pause are just as they were without it
            for i in [11usize, 12] { for k in -20..40 { let t = beats[i] + k as f64 * 10.0; let (a, b) = (at(&raw, t), at(&l, t)); if a > floor * 100.0 + 1.0 { assert!((a - b).abs() < 1.5, "shape {shape}, {w} ms, floor {floor}: at {} it's {b}, not {a}", t - beats[i]); } } }
            for k in 0..10 { let t = end + 1000.0 + k as f64 * 80.0; assert!(at(&l, t) < 0.5, "shape {shape}, {w} ms: quiet in the pause"); }
        } } }
    }
    /// (1.193.0, TODO 282) the closer the hits sit, the stronger; from the hits alone, never melted, your own height wins
    #[test]
    fn close_hits_are_the_strongest() {
        use super::{hero_climb, hero_close, hero_line_by, hero_sections, Grow};
        // slow · fast · slow with little bunches of three · one odd close pair in a slow part
        let mut t = 1000.0; let mut b = vec![t]; let mut add = |gaps: &[f64], n: usize| { for i in 0..n { t += gaps[i % gaps.len()]; b.push(t); } };
        add(&[600.0], 20); add(&[200.0], 40); add(&[200.0, 200.0, 600.0], 30); add(&[600.0], 20);
        let c = hero_close(&b); let mean = |r: std::ops::Range<usize>| c[r.clone()].iter().sum::<f64>() / r.len() as f64;
        assert!(mean(3..15) < 0.1 && mean(25..55) > 0.95, "{} {}", mean(3..15), mean(25..55)); assert!(c.iter().all(|x| (0.0..=1.0).contains(x)));
        assert!(mean(66..84) > 0.7, "bunches are close hits too: {}", mean(66..84));
        assert!(hero_close(&(0..50).map(|i| i as f64 * 400.0 + [0.0, 12.0][i % 2]).collect::<Vec<_>>()).iter().all(|x| *x == 1.0), "one rhythm: all alike"); assert_eq!(hero_close(&[5.0]), [1.0]); assert!(hero_close(&[]).is_empty());
        let mut p = AutoParams { hero_shape: 4, hero_width: 40.0, depth: 1.0, ..Default::default() }; p.hero_grow = Some(Grow { what: "both".into(), last: 300.0, by: "close".into(), ..Default::default() });
        let v = hero_climb(&b, &p).unwrap(); assert_eq!(v.len(), b.len()); assert!((v[8].0 - 0.4).abs() < 0.03 && v[40].0 > 0.97, "{:?} {:?}", v[8], v[40]);
        for i in 0..b.len() - 1 { assert!(v[i].1 <= 40.0 || b[i + 1] - b[i] - v[i].1 >= 89.0, "hit {i} leaves the motor its gap"); }
        for shape in 0..10u8 { p.hero_shape = shape; let l = hero_line_by(&b, &p, Some(&v)); assert!(l.windows(2).all(|q| q[1].0 > q[0].0) && l.iter().all(|q| (0.0..=100.0).contains(&q.1))); }
        let s = hero_sections(&b, &p); let k = s.iter().position(|s| s.a <= b[40] && s.b >= b[40]).unwrap(); p.hero_own = vec![[s[k].a, 50.0]]; let o = hero_climb(&b, &p).unwrap();
        let top = |v: &[(f64, f64)]| v.iter().zip(&b).filter(|x| *x.1 >= s[k].a && *x.1 <= s[k].b).map(|x| x.0 .0).fold(0.0, f64::max); assert!((top(&o) - 0.5).abs() < 0.001, "your height"); assert_eq!(o[8], v[8]);
        assert_eq!(super::hero_sections_seen(&b, &p).iter().map(|s| s.hits.len()).sum::<usize>(), b.len());
        // one height of yours and no rule: only that section changes
        let q = AutoParams { hero_own: vec![[s[k].a, 50.0]], depth: 1.0, ..Default::default() }; let o = hero_climb(&b, &q).unwrap(); assert!(o.iter().zip(&b).all(|(v, t)| v.0 == if *t >= s[k].a && *t <= s[k].b { 0.5 } else { 1.0 }));
        // a stroker: close ones as far as the speed limit lets them, loose ones shorter than before, every hit still all the way down
        let p2 = AutoParams { hero_own: vec![], hero_grow: p.hero_grow.clone(), depth: 1.0, ..Default::default() }; let v = hero_climb(&b, &p2).unwrap();
        let (a, z) = (super::hero_strokes(&b, &[], &p2), super::hero_strokes_by(&b, &[], &p2, Some(&v))); let far = |l: &[(f64, f64)], i: usize| l.iter().filter(|q| q.0 > b[i] && q.0 < b[i + 1]).map(|q| q.1).fold(0.0, f64::max);
        println!("stroker, how far: loose {:.0} (before {:.0}), close {:.0} (before {:.0})", far(&z, 8), far(&a, 8), far(&z, 40), far(&a, 40));
        assert!(far(&z, 8) < 0.5 * far(&a, 8) && far(&z, 40) > 0.95 * far(&a, 40)); assert!(b.iter().all(|t| z.iter().any(|q| q.1 == 0.0 && (q.0 - t).abs() < 1.0)));
    }
    /// (1.192.1) a section starts where the rhythm changes, without any break; a pattern that repeats stays whole
    #[test]
    fn sections_follow_the_rhythm() {
        let p = AutoParams::default(); let mut t = 1000.0; let mut hits = vec![t];
        let mut add = |gaps: &[f64], ms: f64| { let end = t + ms; let mut i = 0; while t < end - 1.0 { t += gaps[i % gaps.len()] + if i % 3 == 0 { 8.0 } else { -4.0 }; hits.push(t); i += 1; } };
        add(&[400.0], 12800.0); add(&[200.0], 12800.0); add(&[600.0, 600.0, 800.0], 14000.0); add(&[200.0, 400.0], 12800.0); add(&[200.0], 12800.0);
        let heads = |b: &[f64]| super::hero_sections(b, &p).iter().map(|s| s.a).collect::<Vec<_>>();
        let h = heads(&hits); assert_eq!(h.len(), 5, "{h:?}");
        for (x, want) in h.iter().zip([1000.0, 13800.0, 26600.0, 40600.0, 53400.0]) { assert!((x - want).abs() < 1300.0, "{h:?}"); }
        // moved as a whole they are the same sections; one steady rhythm, or one pattern over and over, is one
        assert_eq!(heads(&hits.iter().map(|x| x + 250.0).collect::<Vec<_>>()), h.iter().map(|x| x + 250.0).collect::<Vec<_>>());
        for pat in [&[500.0][..], &[200.0, 200.0, 400.0], &[300.0, 300.0, 300.0, 300.0, 600.0, 600.0]] { let mut t = 0.0; let b: Vec<f64> = (0..400).map(|i| { t += pat[i % pat.len()] + [0.0, 14.0, -14.0][i * 7 % 3]; t }).collect(); assert_eq!(heads(&b).len(), 1, "{pat:?}"); }
        assert!(heads(&[]).is_empty()); assert_eq!(heads(&[5.0]).len(), 1); assert_eq!(heads(&[5.0, 5.0, 9000.0]).len(), 1);
    }
    /// STEAMY_BARS = a json list of {name, beats}: prints every one's sections (scratch)
    #[test]
    #[ignore]
    fn sections_of_real_heroes() {
        let l: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("STEAMY_BARS").unwrap()).unwrap()).unwrap();
        for v in l.as_array().unwrap() {
            let b: Vec<f64> = v["beats"].as_array().unwrap().iter().filter_map(|x| x.as_f64()).collect(); let t = std::time::Instant::now();
            let s = super::hero_sections(&b, &AutoParams::default());
            let c = super::hero_close(&b); let q = |x: f64| c.iter().filter(|v| **v >= x).count() * 100 / c.len().max(1); println!("   closeness: {} % of the hits over .8, {} % under .3", q(0.8), 100 - q(0.3));
            println!("{} | {} hits | {} ms | {}", v["name"].as_str().unwrap_or(""), b.len(), t.elapsed().as_millis(), s.iter().map(|s| format!("{:.1}", s.a / 1000.0)).collect::<Vec<_>>().join(" "));
        }
    }
    #[test]
    fn hero_strokes_land_on_the_beats() {
        let p = AutoParams { toy: "stroke".into(), stroke2: true, ..Default::default() };
        let v = crate::strokes::written_speed() / 1000.0;
        for (gap, far) in [(115.0, 16.0), (150.0, 22.0), (200.0, 30.0), (250.0, 38.0), (400.0, 62.0), (600.0, 88.0), (1000.0, 89.0), (3000.0, 89.0)] {
            let beats: Vec<f64> = (0..60).map(|i| 1000.0 + i as f64 * gap).collect(); let rests = [(beats[20] + 1.0, beats[24] - 1.0)];
            let line = crate::strokes::written(&hero_strokes(&beats, &rests, &p), f64::INFINITY);
            for w in line.windows(2) { let dt = (w[1].0 - w[0].0).max(1.0); assert!(w[1].0 > w[0].0 && (w[1].1 - w[0].1).abs() / dt <= v * 1.05, "{gap}: too fast at {:?}", w); }
            let at = |t: f64| { let k = line.partition_point(|q| q.0 <= t).clamp(1, line.len() - 1); let (a, b) = (line[k - 1], line[k]); a.1 + (b.1 - a.1) * ((t - a.0) / (b.0 - a.0)).clamp(0.0, 1.0) };
            for (i, b) in beats.iter().enumerate() { if !(21..24).contains(&i) { assert!(at(*b) <= 1.5, "{gap}: not all the way down on hit {i}: {}", at(*b)); } }
            for w in beats[30..].windows(2) { let top = (0..=300).map(|k| at(w[0] + gap * k as f64 / 300.0)).fold(0.0, f64::max); assert!(top >= far, "{gap}: only {top} up"); }
        }
    }
    /// STEAMY_BARS: how Hero's strokes arrive on a made-up toy inside the guard (1.192.1; numbers only)
    #[test]
    #[ignore]
    fn strokes_of_real_heroes() {
        let l: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(std::env::var("STEAMY_BARS").unwrap()).unwrap()).unwrap();
        let p = AutoParams { toy: "stroke".into(), stroke2: true, ..Default::default() };
        for v in l.as_array().unwrap().iter().filter(|v| v["name"].as_str().unwrap_or("").contains("steamyscript")) {
            let b: Vec<f64> = v["beats"].as_array().unwrap().iter().filter_map(|x| x.as_f64()).collect();
            let line = crate::strokes::written(&hero_strokes(&b, &crate::bar::rests(&b, b[b.len() - 1]), &p), f64::INFINITY);
            for limit in [1.0, 0.8, 0.4] {
                let s = crate::strokes::fit_deep(&crate::engine::stroker_points_with(&line, 6.0), crate::strokes::script_speed(limit, 0.9));
                let tr = crate::strokes::stroke_gate_tests::play(&s, limit);
                let land: Vec<(f64, f64)> = b.iter().filter(|t| **t + 60.0 < tr.len() as f64).map(|&t| { let (a, e) = ((t - 60.0).max(0.0) as usize, (t + 60.0) as usize); let low = tr[a..e].iter().copied().fold(f64::MAX, f64::min); let k = (a..e).find(|&k| tr[k] <= low + 0.5).unwrap(); (k as f64 - t, low) }).collect();
                let n = land.len() as f64; let sh = |f: &dyn Fn(&&(f64, f64)) -> bool| land.iter().filter(|x| f(x)).count() as f64 / n * 100.0;
                println!("{:28} limit {limit}: {} hits | inside (under 6 %) {:.0} % | over 15 % out {:.0} % | {:.0} ms late on average", v["name"].as_str().unwrap(), land.len(), sh(&|x| x.1 < 6.0), sh(&|x| x.1 > 15.0), land.iter().map(|x| x.0).sum::<f64>() / n);
            }
        }
    }
    #[test]
    fn hero_plus_and_minus() {
        let mut p = super::AutoParams { hero_width: 40.0, ..Default::default() };
        let b = [1000.0, 2000.0, 3000.0];
        p.hero_add = vec![1500.0]; p.hero_drop = vec![2000.0];
        assert_eq!(super::hero_beats(&b, &p), vec![1000.0, 1500.0, 3000.0]);
        p.hero_plain = true; assert_eq!(super::hero_beats(&b, &p), b.to_vec());
    }
    /// 1.120.0 – every Hero hit shape goes forward in time, stays in 0..100 and puts the top on the beat, also with dense and uneven beats
    #[test]
    fn hero_shapes_go_forward() {
        let mut beats = vec![]; let mut t = 500.0;
        for i in 0..200 { beats.push(t); t += [90.0, 130.0, 200.0, 240.0, 410.0, 800.0][i % 6]; }
        let own = crate::shapes::tests::drawn();
        for shape in 0..10 + own.len() { for w in [20.0, 140.0, 300.0] {
            let p = super::AutoParams { hero_shape: shape.min(10) as u8, shape_own: own.get(shape.wrapping_sub(10)).cloned(), hero_width: w, ..Default::default() };
            let l = super::hero_line(&beats, &p);
            assert!(l.windows(2).all(|x| x[1].0 > x[0].0), "shape {shape} w {w}: goes back");
            assert!(l.iter().all(|x| (0.0..=100.0).contains(&x.1)), "shape {shape}: out of range");
            // (1.121.0) a beat inside a merged hit has no point of its own: the line's height there counts
            let h = |at: f64| { let k = l.partition_point(|x| x.0 <= at); if k == 0 { return l[0].1; } if k >= l.len() { return l[k - 1].1; }
                let (a, b) = (l[k - 1], l[k]); a.1 + (b.1 - a.1) * (at - a.0) / (b.0 - a.0) };
            for &b in &beats { assert!(h(b + 0.6) >= 50.0, "shape {shape} w {w}: no top at {b}"); }
        } }
    }
    /// 1.121.0 (feedback 005 points 13, 15, 19) – a hit keeps its thickness; hits that would touch become one long hit, others stay apart
    #[test]
    fn hero_hits_keep_width_and_merge_when_touching() {
        let p = super::AutoParams { hero_shape: 0, hero_width: 280.0, ..Default::default() };
        // 500 ms apart: 280 ms each, all apart and all equal (before: squeezed to 70 % of the gap)
        let l = super::hero_line(&[1000.0, 1500.0, 2000.0], &p);
        let tops: Vec<f64> = l.windows(2).filter(|x| x[0].1 >= 89.0 && x[1].1 >= 89.0).map(|x| x[1].0 - x[0].0).collect();
        assert_eq!(tops.len(), 3, "{l:?}"); assert!(tops.iter().all(|&d| (d - 280.0).abs() < 1.0), "{tops:?}");
        // 250 ms apart with 280 ms hits: they touch, one long hit from 1000 to 1780
        let l = super::hero_line(&[1000.0, 1250.0, 1500.0], &p);
        let tops: Vec<(f64, f64)> = l.windows(2).filter(|x| x[0].1 >= 89.0 && x[1].1 >= 89.0).map(|x| (x[0].0, x[1].0)).collect();
        assert_eq!(tops, vec![(1000.0, 1780.0)], "{l:?}");
        // 300 ms apart with 280 ms hits: 20 ms between them is touching too (a motor can't keep that apart)
        assert_eq!(super::hero_line(&[1000.0, 1300.0], &p).iter().filter(|x| x.1 < 1.0 && x.0 > 1000.0 && x.0 < 1580.0).count(), 0);
        // 340 ms apart: 60 ms rest, two hits
        let l = super::hero_line(&[1000.0, 1340.0], &p);
        assert!(l.iter().any(|x| x.1 < 1.0 && x.0 > 1280.0 && x.0 < 1340.0), "{l:?}");
    }
    /// 1.3.26 – names: the brand word for Pro, a long video name made shorter (never the ending), taken words
    #[test]
    fn names_fit_and_words() {
        let _turn = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_suffixes(DEFAULT_SUFFIX, &[]);
        assert_eq!(name_tail("vibrate", "pro"), " steamyproscript vibe");
        assert_eq!(name_tail("stroke", "classic"), " steamybeatscript stroke");
        let long = "x".repeat(300);
        let n = fit_name(Path::new(r"C:\Videos"), &long, " steamyproscript vibe");
        assert!(n.ends_with("… steamyproscript vibe.funscript") && n.chars().count() + 10 <= 240, "{}", n.len());
        assert_eq!(parse_name(n.trim_end_matches(".funscript")).1, Some("vibrate"));
        assert!(word_taken("Vibe") && word_taken(" pro ") && !word_taken("myscript"));
        assert!(is_pro_path("C:/v/Clip steamyproscript vibe.funscript"));
        // (1.18.0) a steamyjoiscript lives next to both
        assert_eq!(name_tail("stroke", "joi"), " steamyjoiscript stroke");
        assert_eq!(parse_name("Clip steamyjoiscript vibe"), ("Clip", Some("vibrate")));
        assert_eq!((slot("vibrate", "C:/v/Clip steamyjoiscript vibe.funscript"), slot("vibrate", "C:/v/Clip steamyproscript vibe.funscript")), ("vibrate+joi".into(), "vibrate+pro".into()));
        let v: Vec<(String, String)> = ["vibrate", "vibrate+pro", "vibrate+joi"].iter().map(|s| (s.to_string(), format!("C:/nowhere/{s}"))).collect();
        for (w, i) in [("vibrate+classic", 0), ("vibrate+pro", 1), ("vibrate+joi", 2)] { assert_eq!(pick_version(&v, w).unwrap().1, v[i].1); }
    }
    use super::*;

    #[test]
    fn a_style_keeps_all_its_settings() {
        // saved in the settings and read back (a restart): the song parts, groove and hit shape stay
        let j = serde_json::json!({ "steamytoy_style": 1, "name": "Hard drops", "made_for": "vibrate",
            "settings": { "shape": "rhythm", "sensitivity": 0.5, "density": 0.7, "depth": 1.0, "floor": 0.0, "evenness": 0.2, "freq_lo": 20.0, "freq_hi": 200.0,
                "mix_drop": 1.4, "drop_impact": "slam", "accent": 0.6, "layers": true, "Bad Key": 3, "breaks": "<script>", "nested": { "a": 1 } } });
        let s: Style = serde_json::from_value(j).unwrap();
        let back: Style = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
        assert_eq!(back.settings.extra.get("mix_drop").and_then(|v| v.as_f64()), Some(1.4));
        assert_eq!(back.settings.extra.get("drop_impact").and_then(|v| v.as_str()), Some("slam"));
        assert_eq!(back.settings.extra.get("layers").and_then(|v| v.as_bool()), Some(true));
        // a shared file: the junk goes
        let c = back.cleaned();
        assert!(c.settings.extra.contains_key("accent") && !c.settings.extra.contains_key("Bad Key") && !c.settings.extra.contains_key("breaks") && !c.settings.extra.contains_key("nested"));
    }

    #[test]
    fn style_extras_survive() {
        // (1.150.1) What Beat adds, the eyes and the feel go through the settings file and a shared file; junk doesn't
        let s: Style = serde_json::from_value(serde_json::json!({ "steamytoy_style": 1, "name": "Mine", "made_for": "vibrate",
            "settings": { "shape": "rhythm", "sensitivity": 1, "density": 1, "depth": 1, "floor": 0, "evenness": 0, "freq_lo": 20, "freq_hi": 200 },
            "extra": { "plain": ["stronger", "finale", "Bad Word!"], "eyes": false, "feel": { "bump_width": 0.6, "hit_style": "smooth", "skip_holds": false, "x": { "deep": 1 } }, "evil": 1 } })).unwrap();
        let back: Style = serde_json::from_str(&serde_json::to_string(&s.cleaned()).unwrap()).unwrap();
        let e = back.extra.unwrap();
        assert_eq!(e["plain"], serde_json::json!(["stronger", "finale"]));
        assert_eq!(e["eyes"], serde_json::json!(false));
        assert_eq!(e["feel"], serde_json::json!({ "bump_width": 0.6, "hit_style": "smooth", "skip_holds": false }));
        assert!(e.get("evil").is_none());
        // a style from before has none
        let old: Style = serde_json::from_value(serde_json::json!({ "steamytoy_style": 1, "name": "Old", "made_for": "vibrate",
            "settings": { "shape": "rhythm", "sensitivity": 1, "density": 1, "depth": 1, "floor": 0, "evenness": 0, "freq_lo": 20, "freq_hi": 200 } })).unwrap();
        assert!(old.cleaned().extra.is_none());
    }

    #[test]
    fn style_files() {
        let dir = std::env::temp_dir().join(format!("steamytoy-style-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        // round trip
        let mine = Style { name: "My hard drops".into(), made_for: "vibrate".into(),
            settings: StyleSettings { density: 0.3, evenness: 0.8, freq_lo: 30.0, freq_hi: 120.0, ..Default::default() }, ..Default::default() };
        let p = dir.join(mine.file_name());
        assert!(p.to_string_lossy().ends_with("My hard drops.steamystyle"));
        mine.write_file(&p).unwrap();
        assert_eq!(Style::read_file(&p).unwrap(), mine.clone().cleaned());
        // a tampered file: values out of range, unknown movement, a name with path characters
        std::fs::write(&p, r#"{"steamytoy_style":1,"name":"..\\evil/name<>","made_for":"rocket","settings":{"shape":"explode","depth":7,"floor":-3,"density":"x","freq_lo":1,"freq_hi":99999}}"#).unwrap();
        let t = Style::read_file(&p);
        assert!(t.is_err(), "a wrong type is refused: {t:?}");
        std::fs::write(&p, r#"{"steamytoy_style":1,"name":"..\\evil/name<>","made_for":"rocket","settings":{"shape":"explode","depth":7,"floor":-3,"freq_lo":1,"freq_hi":99999}}"#).unwrap();
        let t = Style::read_file(&p).unwrap();
        assert_eq!(t.settings.shape, "rhythm");
        assert!(t.settings.depth <= 1.0 && t.settings.floor >= 0.0);
        assert!(t.settings.freq_lo >= 20.0 && t.settings.freq_hi <= 4000.0);
        assert_eq!(t.made_for, "");
        assert!(!t.name.contains('/') && !t.name.contains('\\') && !t.name.contains('<'), "{}", t.name);
        // not a style at all
        std::fs::write(&p, r#"{"actions":[]}"#).unwrap();
        assert!(Style::read_file(&p).is_err());
        std::fs::write(&p, "nonsense").unwrap();
        assert!(Style::read_file(&p).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sound_analysis_round_trip() {
        let env = bass_and_hats();
        let back = decode(&encode(&env)).expect("decodes");
        assert_eq!(back.full, env.full[..env.len()].to_vec());
        assert_eq!(back.bands.len(), BANDS.len());
        assert_eq!(back.bands[6], env.bands[6][..env.len()].to_vec());
        // older analysis without bands
        let old = beats();
        let b = decode(&encode(&old)).unwrap();
        assert!(b.bands.is_empty() && b.low.len() == old.full.len());
        // damaged files are refused, not misread
        let mut bad = encode(&env);
        bad.truncate(bad.len() - 3);
        assert!(decode(&bad).is_none());
        assert!(decode(b"nonsense").is_none());
        // the spectrum: bass loudest band here
        let db = band_db(&env);
        assert_eq!(db.len(), 7);
        assert!(db[0] > db[3]);
        assert_eq!(fnv("a"), fnv("a"));
        assert_ne!(fnv("a"), fnv("b"));
    }

    /// 20 s of quiet noise with a thump every 500 ms (120 bpm)
    fn beats() -> Envelope {
        let n = 2000;
        let mut full = vec![1e-4f32; n];
        let mut low = vec![1e-5f32; n];
        for i in 0..n {
            let noise = ((i * 7919) % 13) as f32 * 1e-6;
            full[i] += noise;
            low[i] += noise;
            if i % 50 == 0 && i > 0 {
                for k in 0..4 {
                    if i + k < n {
                        full[i + k] = 0.05;
                        low[i + k] = 0.04 / (k as f32 + 1.0);
                    }
                }
            }
        }
        Envelope { full, low, bands: vec![], ..Default::default() }
    }

    #[test]
    fn finds_the_beats() {
        let a = generate(&beats(), &AutoParams { shape: "beats".into(), ..Default::default() });
        let tops: Vec<f64> = a.iter().filter(|x| x.1 > 50.0).map(|x| x.0).collect();
        assert!((35..=40).contains(&tops.len()), "expected ~39 beats, got {}", tops.len());
        // they sit on the thumps (multiples of 500 ms, ±30 ms)
        assert!(tops.iter().all(|t| { let r = t % 500.0; r < 30.0 || r > 470.0 }), "{tops:?}");
    }

    #[test]
    fn density_limits_movements_and_floor_lifts_the_bottom() {
        let few = generate(&beats(), &AutoParams { density: 0.0, shape: "beats".into(), ..Default::default() });
        let tops = few.iter().filter(|x| x.1 > 50.0).count();
        assert!(tops <= 28, "density 0 allows at most one move per 750 ms, got {tops}");
        let lifted = generate(&beats(), &AutoParams { floor: 0.3, shape: "beats".into(), ..Default::default() });
        assert!(lifted.iter().all(|x| x.1 >= 30.0));
    }

    #[test]
    fn silence_gives_nothing() {
        let quiet = Envelope { full: vec![1e-6; 1000], low: vec![1e-7; 1000], bands: vec![], ..Default::default() };
        assert!(generate(&quiet, &AutoParams::default()).is_empty());
    }

    /// bass thump every 500 ms (band 20–60 Hz), hi-hat every 250 ms (band 2–4 kHz), offset by 120 ms
    fn bass_and_hats() -> Envelope {
        let n = 2000;
        let mut bands = vec![vec![1e-6f32; n]; BANDS.len()];
        for i in 0..n {
            if i % 50 == 0 && i > 0 {
                for k in 0..4 { if i + k < n { bands[0][i + k] = 0.05 / (k as f32 + 1.0); } }
            }
            if (i + 12) % 25 == 0 {
                for k in 0..2 { if i + k < n { bands[6][i + k] = 0.02; } }
            }
        }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        Envelope { full, low: vec![], bands, ..Default::default() }
    }

    #[test]
    fn frequency_range_picks_bass_or_hats() {
        let env = bass_and_hats();
        let tops = |p: &AutoParams| -> Vec<f64> { generate(&env, p).iter().filter(|x| x.1 > 50.0).map(|x| x.0).collect() };
        // bass only: the 500 ms thumps
        let bass = tops(&AutoParams { freq_lo: 20.0, freq_hi: 150.0, shape: "beats".into(), ..Default::default() });
        assert!((35..=40).contains(&bass.len()), "bass: {}", bass.len());
        assert!(bass.iter().all(|t| { let r = t % 500.0; r < 30.0 || r > 470.0 }), "bass beats off the thumps: {bass:?}");
        // highs only: the hi-hats (more, and not on the bass grid)
        let hats = tops(&AutoParams { freq_lo: 1500.0, freq_hi: 4000.0, density: 1.0, shape: "beats".into(), ..Default::default() });
        assert!(hats.len() > 60, "hats: {}", hats.len());
        assert!(hats.iter().filter(|t| { let r = *t % 500.0; r < 30.0 || r > 470.0 }).count() < hats.len() / 4);
    }

    /// one bass boom every 2 s with a long soft tail (exponential decay over ~1 s); hi-hats only in the
    /// second half, in the high band
    fn booms() -> Envelope {
        let n = 2000;
        let mut bands = vec![vec![1e-9f32; n]; BANDS.len()];
        for i in 0..n {
            let since = i % 200;
            bands[0][i] += 0.05 * (-(since as f32) / 30.0).exp();
            if i >= 1000 && i % 25 < 2 { bands[6][i] += 0.05; }
        }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        Envelope { full, low: vec![], bands, ..Default::default() }
    }

    #[test]
    fn sound_shape_follows_a_boom() {
        let a = generate(&booms(), &AutoParams { freq_lo: 20.0, freq_hi: 150.0, density: 0.8, ..Default::default() });
        // inside one boom (2.0 s … 4.0 s): a fast rise to the top, then a slow fall over several points
        let seg: Vec<&(f64, f64)> = a.iter().filter(|x| x.0 >= 1990.0 && x.0 < 3990.0).collect();
        let (pi, peak) = seg.iter().enumerate().max_by(|x, y| x.1 .1.total_cmp(&y.1 .1)).map(|(i, p)| (i, **p)).unwrap();
        assert!(peak.1 > 80.0, "peak {peak:?}");
        let first_top = seg.iter().find(|x| x.1 >= peak.1 - 1.0).unwrap();
        assert!(first_top.0 - 2000.0 < 80.0, "rise is fast: the top is reached at {}", first_top.0);
        let fall: Vec<&&(f64, f64)> = seg.iter().skip(pi).collect();
        assert!(fall.len() >= 3, "the soft tail needs several points, got {fall:?}");
        assert!(fall.windows(2).all(|w| w[1].1 <= w[0].1 + 1.0), "the tail only goes down: {fall:?}");
        let fall_ms = fall.iter().find(|x| x.1 < 15.0).map(|x| x.0 - peak.0).unwrap_or(2000.0);
        assert!(fall_ms > 300.0, "fall must be slow like the sound, took {fall_ms} ms");
    }

    #[test]
    fn sound_shape_bass_ignores_hats() {
        // with only the bass range, the hi-hats in the second half must not add movement
        let p = AutoParams { freq_lo: 20.0, freq_hi: 150.0, density: 0.8, ..Default::default() };
        let a = generate(&booms(), &p);
        let first = a.iter().filter(|x| x.0 >= 2000.0 && x.0 < 10000.0).count();
        let second = a.iter().filter(|x| x.0 >= 10000.0 && x.0 < 18000.0).count();
        assert!((second as i64 - first as i64).abs() <= 3, "bass-only: {first} points before the hats, {second} with them");
        // the highs range does see the hats
        let hats = generate(&booms(), &AutoParams { freq_lo: 1500.0, freq_hi: 4000.0, density: 0.8, ..Default::default() });
        assert!(hats.iter().filter(|x| x.0 < 9500.0).count() <= 2, "no hats in the first half");
        assert!(hats.iter().filter(|x| x.0 >= 10000.0).count() > 40, "hats in the second half");
    }

    #[test]
    fn names() {
        let _turn = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        // default name, old name, and a custom one – all recognised; a renamed one keeps working
        set_suffixes("my vibes", &["older name".to_string()]);
        assert_eq!(script_name("Clip"), "Clip my vibes");
        assert_eq!(base_name("Clip my vibes"), ("Clip", true));
        assert_eq!(base_name("Clip steamytoy-auto-script"), ("Clip", true));
        assert_eq!(base_name("Clip AUTO-GEN"), ("Clip", true));
        assert_eq!(base_name("Clip auto-gen"), ("Clip", true));
        assert_eq!(base_name("Clip older name"), ("Clip", true));
        assert_eq!(base_name("Clip"), ("Clip", false));
        // the two versions: for vibrators and for strokers
        assert_eq!(script_name_new("Clip", "vibrate"), "Clip my vibes vibe");
        assert_eq!(script_name_new("Clip", "stroke"), "Clip my vibes stroke");
        assert_eq!(script_name_new("Clip", "any"), "Clip my vibes");
        // 0.28.10: who made it and how – all recognised, also the other build's and the older names
        assert_eq!(parse_name("Clip steamyscript beat vibe"), ("Clip", Some("vibrate")));
        assert_eq!(parse_name("Clip steamyproscript grind stroke"), ("Clip", Some("stroke")));   // an old steamygrind name: a stroke version
        assert_eq!(parse_name("Clip steamyproscript beat"), ("Clip", Some("any")));
        assert_eq!(parse_name("Beat it steamyscript beat vibe"), ("Beat it", Some("vibrate")));
        assert!(file_names_for("Clip", "vibrate").contains(&"Clip steamytoy-auto-script vibe.funscript".to_string()));
        assert_eq!(parse_name("Clip my vibes vibe"), ("Clip", Some("vibrate")));
        assert_eq!(parse_name("Clip steamytoy-auto-script stroke"), ("Clip", Some("stroke")));
        assert_eq!(parse_name("Clip my vibes"), ("Clip", Some("any")));
        assert_eq!(parse_name("Clip stroke"), ("Clip stroke", None)); // a real script that happens to end in "stroke"
        assert_eq!(base_name("Clip my vibes stroke"), ("Clip", true));
        let v = |k: &str| (k.to_string(), format!("{k}.funscript"));
        assert_eq!(pick_version(&[v("vibrate"), v("stroke")], "stroke").unwrap().0, "stroke");
        assert_eq!(pick_version(&[v("vibrate"), v("any")], "stroke").unwrap().0, "any");
        assert_eq!(pick_version(&[v("vibrate")], "stroke").unwrap().0, "vibrate");
        assert!(pick_version(&[], "stroke").is_none());
        assert_eq!(clean_suffix(r#"  a/b:c?  "#), "abc");
        assert_eq!(clean_suffix("   "), DEFAULT_SUFFIX);
        set_suffixes(DEFAULT_SUFFIX, &[]);
    }
}

#[cfg(test)]
mod fill_tests {
    #[test]
    fn fills_only_the_long_silent_parts() {
        let real = vec![(0.0, 0.0), (500.0, 100.0), (1000.0, 0.0), (20_000.0, 100.0), (20_500.0, 0.0)];
        let made: Vec<(f64, f64)> = (0..60).map(|k| (k as f64 * 500.0, if k % 2 == 0 { 100.0 } else { 0.0 })).collect();
        let (out, gaps) = super::fill_gaps(&real, &made, 10_000.0, 30_000.0);
        assert_eq!(gaps, vec![(1.0, 20.0)], "only the 19 s gap (the last 9.5 s are too short)");
        // inside the gap: generated moves, softer; 0.7 s of room at both ends
        assert!(out.iter().any(|p| p.0 > 1700.0 && p.0 < 19_300.0 && p.1 == 75.0));
        assert!(!out.iter().any(|p| (p.0 > 1000.0 && p.0 < 1700.0) || (p.0 > 19_300.0 && p.0 < 20_000.0)));
        // the real moves are untouched
        for r in &real { assert!(out.contains(r)); }
        assert!(out.windows(2).all(|w| w[0].0 < w[1].0));
    }
}

#[cfg(test)]
mod style_helper_tests {
    #[test]
    fn a_shared_steamyhelper_look_is_checked() {
        let v = serde_json::json!({
            "style": "beat", "beatLayout": "converge", "low": "#7B2CFF", "high": "javascript:alert(1)",
            "size": 99.0, "opacity": 0.5, "beatGlow": -3, "follow": true, "evil": "<script>", "blend": "multiply",
            "styles": ["edge", "glitch", "edge", "<img>", 3], "glitch": 7, "shown": true,
            "cols": {"edge": {"low": "#FFFFFF", "high": "red", "follow": false}, "evil": {"low": "#000000"}},
            "own": {"ring": {"size": 99.0, "trail": "long", "own": {"dot": {"size": 1}}, "evil": 1}, "evil": {"size": 1}, "dot": {"trail": "<b>"}}
        });
        let c = super::clean_helper(&v).unwrap();
        let f = super::clean_helper(&serde_json::json!({ "style": "ring", "fxo": { "edge": { "from": 0.9, "size": 2.0 }, "rings": { "from": 7 }, "sky": { "evil": 1 } } })).unwrap();
        assert_eq!(f["fxo"], serde_json::json!({ "edge": { "from": 0.9, "size": 2.0 }, "rings": { "from": 0.95 } }), "how strong a hit has to be stays with the look");
        assert_eq!(c["style"], "beat");
        assert_eq!(c["beatLayout"], "converge");
        assert_eq!(c["low"], "#7b2cff");
        assert!(c.get("high").is_none(), "not a colour: dropped");
        assert_eq!(c["size"], 5.0);
        assert_eq!(c["beatGlow"], 0.0);
        assert_eq!(c["follow"], true);
        assert!(c.get("evil").is_none() && c.get("blend").is_none());
        assert_eq!(c["styles"], serde_json::json!(["edge", "glitch"]), "known helpers only, each once");
        assert_eq!(c["glitch"], 1.0);
        assert_eq!(c["shown"], true);
        assert_eq!(c["own"], serde_json::json!({"ring": {"size": 5.0, "trail": "long"}}), "each helper's own settings, checked");
        assert_eq!(c["cols"], serde_json::json!({"edge": {"low": "#ffffff", "follow": false}}), "colours per helper, checked");
        // versions: only vibrate / stroke, each checked
        let st: super::Style = serde_json::from_str(r#"{"name":"two","made_for":"vibrate","settings":{"shape":"sound"},
            "versions":{"vibrate":{"shape":"sound","depth":0.9},"stroke":{"shape":"rhythm","depth":7},"evil":{"shape":"x"}}}"#).unwrap();
        let st = st.cleaned();
        assert_eq!(st.versions.len(), 2);
        assert_eq!(st.versions["stroke"].depth, 1.0);
        assert_eq!(st.versions["vibrate"].shape, "sound");
        // an older style file without a steamyhelper part stays without one
        let st: super::Style = serde_json::from_str(r#"{"steamytoy_style":1,"name":"steamy","made_for":"vibrate","settings":{"shape":"sound"}}"#).unwrap();
        assert!(st.cleaned().helper.is_none());
    }

    #[test]
    fn the_log_names_the_changed_settings() {
        use crate::autoscript::{AutoParams, changed_settings};
        let a = AutoParams { shape: "rhythm".into(), density: 1.0, accent: 0.6, cuts: vec![1.0, 2.0], engine: "gen".into(), ..Default::default() };
        assert!(changed_settings(&a, &a.clone()).is_empty());
        let b = AutoParams { shape: "sound".into(), density: 0.0, accent: 0.0, cuts: vec![1.0, 2.0, 3.0], engine_gen: 9, ..a.clone() };
        assert_eq!(changed_settings(&a, &b), vec!["accent 0.6 → 0", "cuts 2 items → 3 items", "density 1 → 0", "shape rhythm → sound"]);
    }
}

#[cfg(test)]
mod hero_line_tests {
    #[test]
    fn a_second_draft_keeps_its_way() {
        assert_eq!(super::way_of_path("C:/d/Hero steamyheroscript vibe 2.funscript"), "hero");
        assert_eq!(super::way_of_path("C:/d/Hero steamyheroscript vibe.funscript"), "hero");
        assert_eq!(super::way_of_path("C:/d/Clip steamybeatscript vibe 3.funscript"), "classic");
        assert_eq!(super::way_of_path("C:/d/Clip steamyjoiscript vibe 2.funscript"), "joi");
    }
    /// (1.116.1) every beat one hit, all alike, nothing between them
    #[test]
    fn one_hit_per_beat() {
        let beats: Vec<f64> = (0..40).map(|i| 1000.0 + i as f64 * 467.0).collect();
        let p = super::AutoParams { depth: 1.0, floor: 0.0, ..Default::default() };
        let pts = super::hero_line(&beats, &p);
        let tops: Vec<f64> = pts.windows(2).filter(|w| w[1].1 == 100.0 && w[0].1 < 100.0).map(|w| w[1].0).collect();
        assert_eq!(tops, beats);
        assert!(pts.iter().all(|q| q.1 == 0.0 || q.1 == 100.0));
    }
    /// (1.116.2) what the motor makes of it, played without the engine's full hits: every beat a hit of its own down to 150 ms apart
    /// (with them, only from about 350 ms: they keep each hit up 150 ms)
    #[test]
    fn felt_apart() {
        let p = super::AutoParams { depth: 1.0, floor: 0.0, ..Default::default() };
        for gap in [150.0, 180.0, 200.0, 230.0, 300.0, 470.0] {
            let beats: Vec<f64> = (0..40).map(|i| 1000.0 + i as f64 * gap).collect();
            let (f, g) = (crate::motor::felt(&super::hero_line(&beats, &p)), crate::motor::felt_with(&super::hero_line(&beats, &p), false));
            eprintln!("{gap} ms: {} hits felt of 40, without the hold {} (motor up to {:.0} %, down to {:.0} %)", f.hits.len(), g.hits.len(), g.hits.iter().map(|h| h.top).sum::<f64>() / g.hits.len().max(1) as f64, g.hits.iter().skip(1).map(|h| h.low).sum::<f64>() / g.hits.len().max(2) as f64);
            assert!(g.hits.len() >= 39, "{gap}: {}", g.hits.len());   // (the window plays a pure Hero without full hits: heroNoHold)
            let _ = f;
        }
    }
    #[test]
    fn lone_bursts_are_no_rhythm() {
        // a steady bar, then 3 lone bursts in a 6 s quiet stretch, then the bar again: the three go, the bar stays
        let mut b: Vec<f64> = (0..20).map(|k| k as f64 * 500.0).collect();
        b.extend([13000.0, 13400.0, 13800.0]);
        b.extend((0..20).map(|k| 18000.0 + k as f64 * 500.0));
        let o = super::no_lone_beats(&b);
        assert_eq!(o.len(), 40);
        assert!(!o.contains(&13400.0));
        // four in a row stay
        b.push(14200.0); b.sort_by(f64::total_cmp);
        assert_eq!(super::no_lone_beats(&b).len(), 44);
    }

}
