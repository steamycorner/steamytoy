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
    /// the clip repeats: how long one round is (ms), 0 = it doesn't (1.14.0, round.rs)
    #[serde(skip)]
    pub round: f64,
    /// this is that many rounds in a row (0 = just the video)
    #[serde(skip)]
    pub copies: usize,
}

/// Share of each band inside [lo, hi] Hz (on a log scale, the way we hear pitch).
pub fn band_weights(lo: f64, hi: f64) -> [f64; 7] {
    let lo = lo.clamp(20.0, 3900.0);
    let hi = hi.clamp(lo * 1.1, 4000.0);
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
        let lo = lo.clamp(20.0, 3900.0);
        let hi = hi.clamp(lo * 1.1, 4000.0);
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
    /// stroker: −1 = slow down / fast up … 0 = as is … 1 = fast down / slow up
    pub stroke_tilt: f64,
    /// stroker, fast songs: 0 = every other beat (as is), 1 = every beat with shorter strokes
    pub short_fast: f64,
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
    /// contrast for the toy: vibrators get real silence between the hits (a motor needs time to spin down)
    pub contrast: bool,
    /// the hard cuts in the video's picture (ms) – the beats on them are accented
    pub cuts: Vec<f64>,
    /// how much the cuts are felt (0 … 1)
    pub cut_accent: f64,
    /// the picture was looked at for cuts (so an empty list means: none found)
    pub cuts_done: bool,
    /// "auto": pick a recipe from what it heard (new steamyscripts); "" = use the settings as they are
    pub auto_recipe: String,
    // ---- 0.28.0 steamygrind
    /// "" = steamybeat (the music), "grind" = steamygrind (the action: movement + voice + slaps)
    pub engine: String,
    /// steamygrind: how much moves in the picture, every 200 ms (from the window); [] = not read yet
    pub motion: Vec<f64>,
    /// steamygrind: follow | tease | build | edging
    pub grind_recipe: String,
    /// steamygrind: 0 = the movement drives it … 1 = the voice drives it
    pub grind_mix: f64,
    /// steamygrind: how much the slaps count (0 … 1)
    pub slaps: f64,
    /// steamytoy Pro: how much nudity the local AI model saw, one value per second of video ([] = not looked)
    pub nudity: Vec<f64>,
    /// steamytoy Pro: the body's back-and-forth where the AI found the bodies (20 per second, + = in) ([] = not looked)
    pub thrust: Vec<f64>,
    /// steamytoy Pro: what the AI saw, one per second ("penis+vagina", "" = nothing)
    pub ai_seen: Vec<String>,
    /// steamytoy Pro: where `thrust` came from – "goblin" (GoblinScript) or "track" (steamytoy's own tracking)
    pub thrust_src: String,
    /// steamytoy Pro: how many looks a second `ai_seen` comes from (4 = already filtered per second; older: 1)
    pub ai_fps: f64,
    /// steamytoy Pro: the steamygrind engine version it was made with (grind::GEN; 0 = before there was one)
    pub engine_gen: u32,
    /// steamytoy Pro: per second, when each shown part was first seen clearly – "ass:600,vagina:200" (ms into it)
    pub ai_onset: Vec<String>,
    /// steamygen Pro (1.10.0): the reveals, from the AI's boxes on every frame – (ms, part, from when the tease before it goes, how strong: 0 … 1);
    /// None = made before 1.10.0 (the older rule from `ai_seen` then)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ai_reveals: Option<Vec<(f64, String, f64, f64)>>,
    /// steamytoy Pro, PMVs: what the AI saw per clip (from ms, to ms, tokens like ai_seen) – one JoyCaption look per clip
    #[serde(default)]
    pub ai_clips: Vec<(f64, f64, String)>,
    /// steamytoy Pro, steamybeat: clips where the bodies clearly move back and forth follow them (snapped to the beat)
    #[serde(default)]
    pub act_follow: bool,
    /// steamytoy Pro, steamygrind: the swings lock onto the music's beat (when she moves to it)
    #[serde(default)]
    pub beat_lock: bool,
    /// steamytoy Pro, steamygen: 0 = all the music … 0.5 = each part as the AI picked it … 1 = all the bodies – a
    /// crossfade, not a switch
    #[serde(default = "half")]
    pub gen_balance: f64,
    /// steamytoy Pro: Beat This!'s beats (ms) – the beat grid for the music when `beat_ai` is on
    #[serde(default)]
    pub ext_beats: Vec<f64>,
    #[serde(default)]
    pub beat_ai: bool,
}
impl Default for AutoParams {
    fn default() -> Self {
        Self { sensitivity: 0.5, density: 0.5, depth: 0.9, floor: 0.0, evenness: 0.3, freq_lo: 30.0, freq_hi: 250.0, shape: "sound".into(), toy: String::new(), bands: vec![], edge: false,
               mix_groove: 1.0, mix_build: 1.0, mix_drop: 1.0, mix_break: 1.0, spd_groove: 1.0, spd_build: 1.0, spd_drop: 1.0,
               build_ramp: 0.5, drop_impact: "hit".into(), breaks: "auto".into(), progression: 0.0, rest_min: 0.0,
               accent: 0.0, push_ms: 0.0, fills: 0.0, variety: 0.0, hit_soft: 0.0, tail: 0.5, stroke_tilt: 0.0, short_fast: 0.0,
               layers: false, layer_kick: 1.0, layer_snare: 0.5, layer_voice: 0.0, handmade: String::new(),
               phrasing: true, contrast: true, cuts: vec![], cut_accent: 0.6, cuts_done: false, auto_recipe: String::new(),
               engine: String::new(), motion: vec![], grind_recipe: "follow".into(), grind_mix: 0.35, slaps: 0.6, nudity: vec![], thrust: vec![], ai_seen: vec![], ai_reveals: None, thrust_src: String::new(), ai_fps: 0.0, engine_gen: 0, ai_onset: vec![], ai_clips: vec![], act_follow: false, beat_lock: false, gen_balance: 0.5, ext_beats: vec![], beat_ai: false }
    }
}

/// The kinds a steamyscript can be made for. "any" = an older steamyscript without a kind (works for both).
pub const KINDS: [&str; 3] = ["vibrate", "stroke", "any"];
fn half() -> f64 { 0.5 }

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
        let pref = match eng { "pro" => c.iter().find(|v| slot_is_pro(&v.0)).copied(), "classic" => c.iter().find(|v| !slot_is_pro(&v.0)).copied(), _ => None };
        return pref.or_else(|| c.iter().copied().max_by_key(|v| mtime(&v.1)));
    }
    versions.first()
}
/// "vibrate+pro" → "vibrate"
pub fn kind_of_slot(s: &str) -> &str { s.strip_suffix("+pro").unwrap_or(s) }
pub fn slot_is_pro(s: &str) -> bool { s.ends_with("+pro") }
/// A steamyscript made by steamygen Pro? Its name says " pro" (1.3.18) or " gen" (before 0.28.13); else the settings
/// inside say engine "gen" (0.28.13 – 1.3.17 named both the same) – looked up as text, without reading the JSON.
pub fn is_pro_path(path: &str) -> bool {
    let p = std::path::Path::new(path);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let base = stem.strip_suffix(" vibe").or_else(|| stem.strip_suffix(" stroke")).unwrap_or(&stem);
    if base.ends_with(" pro") || base.ends_with(" gen") || base.ends_with(" steamyproscript") { return true; }
    if base.ends_with(" beat") || base.ends_with(" grind") { return false; }
    std::fs::read(p).map(|b| b.windows(14).any(|w| w == br#""engine":"gen""#)).unwrap_or(false)
}
/// the slot a version of `kind` at `path` takes: "vibrate" or "vibrate+pro"
pub fn slot(kind: &str, path: &str) -> String {
    let k = kind_of_slot(kind);
    if is_pro_path(path) { format!("{k}+pro") } else { k.to_string() }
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

/// steamytoy Pro: when `part` was first seen clearly in second `s` (ms into that second; 0 = not known)
pub fn onset_ms(p: &AutoParams, s: usize, part: &str) -> f64 {
    p.ai_onset.get(s).and_then(|x| x.split(',').find_map(|q| q.strip_prefix(part)?.strip_prefix(':')?.parse::<f64>().ok())).unwrap_or(0.0).clamp(0.0, 999.0)
}
/// The steamyscript engine's version. Raise it when steamybeat makes clearly better scripts – steamyscripts made with an
/// older one then say so in their card and offer to rebuild (never automatically: they may be tuned by hand).
pub const BEAT_GEN: u32 = 1;

/// Turn the envelope into funscript actions (time ms, position 0..100).
pub fn generate(env: &Envelope, p: &AutoParams) -> Vec<(f64, f64)> {
    generate_with_note(env, p).0
}

/// A funscript's long silent parts, filled from the music: where the script does nothing for at least `gap_ms`
/// (also before its first and after its last move), the generated moves play – a bit softer, with 0.7 s of room
/// at both ends so it hands over smoothly. Returns the merged script and the filled parts (s).
pub fn fill_gaps(real: &[(f64, f64)], generated: &[(f64, f64)], gap_ms: f64, end_ms: f64, stroke: bool) -> (Vec<(f64, f64)>, Vec<(f64, f64)>) {
    let mut gaps: Vec<(f64, f64)> = vec![];
    if let (Some(first), Some(last)) = (real.first(), real.last()) {
        if first.0 >= gap_ms { gaps.push((0.0, first.0)); }
        for w in real.windows(2) {
            if w[1].0 - w[0].0 >= gap_ms { gaps.push((w[0].0, w[1].0)); }
        }
        if end_ms - last.0 >= gap_ms { gaps.push((last.0, end_ms)); }
    }
    let soft = |v: f64| if stroke { 100.0 - (100.0 - v) * 0.8 } else { v * 0.75 };
    let mut out: Vec<(f64, f64)> = real.to_vec();
    let mut filled = vec![];
    for &(a, b) in &gaps {
        let (from, to) = (if a == 0.0 { 0.0 } else { a + 700.0 }, if b >= end_ms { b } else { b - 700.0 });
        let inside: Vec<(f64, f64)> = generated.iter().copied().filter(|p| p.0 > from && p.0 < to).map(|(t, v)| (t, soft(v))).collect();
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
    /// steamytoy Pro, steamygen: who leads each part – (from ms, to ms, "m" music | "a" bodies | "g" both, how much of
    /// it the bodies play 0 … 1 – the Balance slider crossfades)
    pub leads: Vec<(f64, f64, String, f64)>,
}

/// The same, plus a short note for the window ("130 BPM · drops at 0:30 and 1:44", or why "On the beat"
/// fell back to following the sound) and the song map.
pub fn generate_with_note(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    if env.round >= 1000.0 && env.len() >= 50 { return crate::round::generate(env, p); }   // (1.14.0: a clip that repeats)
    apply_note(env, p)
}
pub(crate) fn apply_note(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    let (mut pts, note, map) = generate_inner(env, p);
    // steamytoy Pro: a steamybeat script with the picture (what the AI saw per clip)
    if let Some(pn) = crate::picture::shape(&mut pts, p) { return (pts, if note.is_empty() { pn } else { format!("{note} · {pn}") }, map); }
    (pts, note, map)
}

fn generate_inner(env: &Envelope, p: &AutoParams) -> (Vec<(f64, f64)>, String, Option<SongMap>) {
    // steamytoy Pro: steamygen – per part the music or the bodies
    if p.engine == "gen" { return crate::steamygen::generate(env, p); }
    if p.engine == "grind" {
        return match crate::grind::generate(env, p) {
            Some((pts, info)) if pts.len() >= 2 => {
                let map = SongMap {
                    sections: info.parts.iter().map(|s| (s.0.to_string(), s.1, s.2)).collect(),
                    tempos: info.pace.clone(), recipe: None, leads: vec![],
                };
                (pts, crate::grind::describe(&info), Some(map))
            }
            _ => (generate_sound(env, p), "Too little going on to follow – this one follows the sound".into(), None),
        };
    }
    match p.shape.as_str() {
        "beats" => (generate_beats(env, p), String::new(), None),
        "rhythm" => match crate::rhythm::generate(env, p) {
            Some((pts, info)) if info.confident && pts.len() >= 2 => {
                let map = SongMap {
                    sections: info.sections.iter().map(|s| (s.0.to_string(), s.1, s.2)).collect(),
                    tempos: info.tempos.clone(),
                    recipe: info.recipe.clone(), leads: vec![],
                };
                (pts, crate::rhythm::describe(&info), Some(map))
            }
            // no steady beat (talking, ambient sound …): follow the sound instead – and say so
            _ => (generate_sound(env, p), "No steady beat found – this one follows the sound instead".into(), None),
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
        "type": if params.engine == "gen" { "steamyproscript" } else { "steamyscript" },
        "toy": toy,
        "made": chrono_like_now(),
        "by": format!("steamytoy {}", env!("CARGO_PKG_VERSION")),
        "video": { "name": video.name, "length": (video.length * 10.0).round() / 10.0, "size": video.size },
    })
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
/// The ID card of a file (None: none – an older steamyscript, or not one at all)
pub fn read_card(path: &Path) -> Option<serde_json::Value> {
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    let c = &v["metadata"]["steamytoy_id"];
    (!c.is_null()).then(|| c.clone())
}
/// Is this file one of steamytoy's? By its contents (the settings inside) – never by its name alone.
pub fn is_ours(path: &Path) -> bool {
    std::fs::read_to_string(path).ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .map(|v| !v["metadata"]["steamytoy_auto"].is_null() || v["metadata"]["creator"].as_str().unwrap_or("").contains("steamytoy auto"))
        .unwrap_or(false)
}
/// (kind, pro) of a steamyscript from its contents: "vibrate" / "stroke" / "any", made by Pro
pub fn kind_of_file(path: &Path) -> Option<(&'static str, bool)> {
    let p = read_params(path)?;
    let k = match p.toy.as_str() { "vibrate" => "vibrate", "stroke" => "stroke", _ => "any" };
    Some((k, p.engine == "gen"))
}

/// 1.4.3 – what else goes into a steamyscript's metadata, the way other editors read it: the song's parts as chapters
/// (name, start s, end s) and the length (s)
#[derive(Clone, Debug, Default)]
pub struct Extra {
    pub chapters: Vec<(String, f64, f64)>, pub duration: f64,
    /// 1.12.0 – a changed steamyscript, not a new one: the version it was first made with { by, made }
    pub first: Option<serde_json::Value>,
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
    // what the file had (its chapters and length stay when nothing new comes – Undo of a rebuild, a re-save)
    let old_meta: serde_json::Value = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .map(|v| v["metadata"].clone()).unwrap_or(serde_json::Value::Null);
    let acts: Vec<serde_json::Value> = actions
        .iter()
        .map(|(t, p)| serde_json::json!({ "at": t.round() as i64, "pos": p.round() as i64 }))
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
        "description": "Generated from the video's audio by steamytoy.",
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
    meta["steamytoy_auto"] = serde_json::to_value(params)?;
    let json = serde_json::json!({
        "version": "1.0",
        "inverted": false,
        "range": 100,
        "metadata": meta,
        "actions": acts,
    });
    let tmp = path.with_extension("funscript.tmp");
    std::fs::write(&tmp, serde_json::to_string(&json)?)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

/// Settings stored in an auto-generated funscript (None for real scripts).
pub fn read_params(path: &Path) -> Option<AutoParams> {
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    let m = &v["metadata"]["steamytoy_auto"];
    if m.is_null() { return None; }   // a real funscript
    // a steamyscript whose settings don't read (an older format) – said in the log instead of quietly playing it as a funscript
    serde_json::from_value(m.clone()).map_err(|e| log::warn!("[auto] a steamyscript's settings don't read ({e}): {}", path.display())).ok()
}

/// steamytoy Pro: is t (ms) right at a cut (from 80 ms before to 400 ms after)? Something first seen there isn't a
/// reveal – a PMV cutting to a clip where she's already naked uncovers nothing (and played a full hit every time).
pub fn at_a_cut(p: &AutoParams, t_ms: f64) -> bool { p.cuts.iter().any(|&c| t_ms >= c - 80.0 && t_ms < c + 400.0) }

/// The name added after the video name (0.28.10): "Clip steamyscript beat vibe.funscript" – which app made it, then
/// how (beat = from the music, grind = from the action), then for which toy.
pub const DEFAULT_SUFFIX: &str = "steamyscript";
/// Every other name a steamyscript can carry – still recognised (made by the other build, or by older versions).
const LEGACY_SUFFIXES: [&str; 4] = ["steamyscript", "steamyproscript", "steamytoy-auto-script", "AUTO-GEN"];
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
pub fn script_name_new(video_name: &str, kind: &str) -> String { script_name_for(video_name, kind, false) }
/// 1.3.18: a Pro version is its own file – so it doesn't overwrite the Classic one (both stay, and the player swaps
/// between them). 1.3.26: named with the brand word – "Clip steamyproscript vibe" (with your own word: "Clip <word> pro
/// vibe"); "… steamyscript pro vibe" from 1.3.18 – 1.3.25 stays recognised.
pub fn script_name_for(video_name: &str, kind: &str, pro: bool) -> String {
    let w = suffix();
    let base = match (pro, w.eq_ignore_ascii_case(DEFAULT_SUFFIX)) {
        (true, true) => format!("{video_name} steamyproscript"),
        (true, false) => format!("{video_name} {w} pro"),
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
pub fn file_name_for(video_name: &str, kind: &str, pro: bool) -> String {
    format!("{}.funscript", script_name_for(video_name, kind, pro))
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
    for s in &sufs { for e in ["", "pro", "beat", "grind", "gen"] {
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
    /// "" = replace (the old one to "deleted steamyscripts"), "keep" = keep both (the style's name added)
    pub again: String,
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
        mode: lib.auto_names.clone(), place: lib.auto_place.clone(), dir: lib.auto_dir.clone(), again: lib.auto_again.clone(),
        main: if lib.auto_main.is_empty() { "pro".into() } else { lib.auto_main.clone() },
        main_kind: if lib.auto_main_kind.is_empty() { "vibrate".into() } else { lib.auto_main_kind.clone() },
    });
}
/// A word steamytoy uses itself – your own word can't be one of them
pub fn word_taken(w: &str) -> bool {
    let w = w.trim().to_lowercase();
    ["vibe", "stroke", "pro", "gen", "beat", "grind", "funscript", "steamyproscript"].contains(&w.as_str())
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
pub fn name_tail(kind: &str, pro: bool) -> String { script_name_for("", kind, pro) }

/// Fallback folder for steamyscripts that can't go next to the video / into Eagle.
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
    for w in [" beat", " grind", " gen", " pro"] {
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
const MAGIC: &[u8; 6] = b"STSND1";

pub fn cache_dir() -> PathBuf {
    let d = crate::store::data_dir().join("sound-cache");
    let _ = std::fs::create_dir_all(&d);
    d
}

/// FNV-1a: a stable number for a text (the same in every steamytoy version).
fn fnv(s: &str) -> u64 {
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
    out
}

pub fn decode(data: &[u8]) -> Option<Envelope> {
    if data.len() < 12 || &data[..6] != MAGIC {
        return None;
    }
    let n = u32::from_le_bytes(data[6..10].try_into().ok()?) as usize;
    let nb = data[10] as usize;
    let has_low = data[11] == 1;
    if nb != 0 && nb != BANDS.len() {
        return None;
    }
    let need = 12 + n * 4 * (1 + has_low as usize + nb);
    if data.len() != need {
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
    Some(Envelope { full, low, bands, ..Default::default() })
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
}
impl Default for Style {
    fn default() -> Self {
        Self { steamytoy_style: 1, name: String::new(), made_for: String::new(), settings: StyleSettings::default(), helper: None, versions: Default::default() }
    }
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
        if !on.is_empty() { out.insert("styles".into(), serde_json::Value::Array(on)); }
    }
    let words: [(&str, &[&str]); 8] = [
        ("style", STYLES), ("trail", &["off", "short", "long"]),
        ("flashMode", &["off", "ring", "big", "screen"]), ("handles", &["hover", "always", "hidden"]),
        ("blend", &["normal", "screen", "bright"]), ("outline", &["none", "dark", "light"]), ("beatLayout", &["rail", "lane", "converge"]),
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
    let numbers: [(&str, f64, f64); 12] = [
        ("size", 0.4, 5.0), ("opacity", 0.15, 1.0), ("thick", 1.0, 10.0), ("soft", 0.0, 1.0), ("stretch", 0.0, 2.0),
        ("pulse", 0.0, 3.0), ("boost", 0.5, 3.0), ("spot", 0.0, 0.8), ("edge", 0.0, 1.0), ("beatGlow", 0.0, 1.0),
        ("glitch", 0.0, 1.0), ("edges", 0.0, 1.0),
    ];
    for (k, lo, hi) in numbers {
        if let Some(x) = o.get(k).and_then(|x| x.as_f64()) {
            if x.is_finite() { out.insert(k.into(), serde_json::json!(x.clamp(lo, hi))); }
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
            _ => false,
        });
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
    /// 1.3.26 – names: the brand word for Pro, a long video name made shorter (never the ending), taken words
    #[test]
    fn names_fit_and_words() {
        let _turn = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_suffixes(DEFAULT_SUFFIX, &[]);
        assert_eq!(name_tail("vibrate", true), " steamyproscript vibe");
        assert_eq!(name_tail("stroke", false), " steamyscript stroke");
        let long = "x".repeat(300);
        let n = fit_name(Path::new(r"C:\Videos"), &long, " steamyproscript vibe");
        assert!(n.ends_with("… steamyproscript vibe.funscript") && n.chars().count() + 10 <= 240, "{}", n.len());
        assert_eq!(parse_name(n.trim_end_matches(".funscript")).1, Some("vibrate"));
        assert!(word_taken("Vibe") && word_taken(" pro ") && !word_taken("myscript"));
        assert!(is_pro_path("C:/v/Clip steamyproscript vibe.funscript"));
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
        let (out, gaps) = super::fill_gaps(&real, &made, 10_000.0, 30_000.0, false);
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
}
