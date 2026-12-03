//! steamygrind (0.28.0): a steamyscript for videos without music – it follows the action instead of a beat.
//! From the sound: the voice (moans, talking – the middle frequencies) and the slaps (short sharp hits up high).
//! From the picture (when the window has looked at it – `AutoParams.motion`, how much moves, every 200 ms): the
//! movement. Out of that: the scene's parts (talking · foreplay · action · finish), the moments where something
//! happens, and the moves – vibrators a hit on each moment (real silence between, ramps where they come fast),
//! strokers a stroke per moment. No AI: plain measuring on the PC.

use crate::autoscript::{AutoParams, Envelope};

const FPS: f64 = 100.0;

/// steamytoy Pro: the engine's version. Raise it whenever steamygrind or what it sees changes – steamygrind scripts
/// made with an older one are moved to the trash when Pro starts (user: older steamyscripts must go). 8 = 2026-11-30:
/// pose + NudeNet 640m + JoyCaption.
pub const GEN: u32 = 10;

/// What steamygrind found – for the window: the parts and the pace.
#[derive(Clone, Debug, Default)]
pub struct GrindInfo {
    /// (kind, start s, end s): "talk" | "calm" | "tease" | "action" | "finish"
    pub parts: Vec<(&'static str, f64, f64)>,
    /// (start s, end s, moments per minute)
    pub pace: Vec<(f64, f64, f64)>,
    pub moments: usize,
    pub has_motion: bool,
    /// steamytoy Pro: where the local AI model first saw nudity (s)
    pub nude_from: Option<f64>,
    /// steamytoy Pro: how many thrusts of the bodies the script follows
    pub thrusts: usize,
    /// steamytoy Pro: how many swings were locked onto the music's beat (switch "Lock to the music")
    pub locked: usize,
    /// steamytoy Pro: stretches whose swings were kept in a steady rhythm (`steady_rhythm`)
    pub steady: usize,
    /// steamytoy Pro: the reveals – (s, what was shown first)
    pub reveals: Vec<(f64, &'static str)>,
    /// steamytoy Pro: the scenes JoyCaption named – (s, scene) where it changes
    pub scenes: Vec<(f64, String)>,
}

fn db(x: f64) -> f64 { 10.0 * (x.max(1e-12)).log10() }
fn pct(v: &[f64], q: f64) -> f64 {
    if v.is_empty() { return 0.0; }
    let mut s: Vec<f64> = v.iter().copied().filter(|x| x.is_finite()).collect();
    if s.is_empty() { return 0.0; }
    s.sort_by(|a, b| a.total_cmp(b));
    s[((s.len() - 1) as f64 * q).round() as usize]
}
/// exponential smoothing, `ms` time constant
fn smooth(v: &[f64], ms: f64) -> Vec<f64> { smooth_from(v, ms, v.first().copied().unwrap_or(0.0)) }
fn smooth_from(v: &[f64], ms: f64, y0: f64) -> Vec<f64> {
    let a = (10.0 / ms).clamp(0.0, 1.0);
    let mut y = y0;
    v.iter().map(|&x| { y += (x - y) * a; y }).collect()
}

pub fn generate(env: &Envelope, p: &AutoParams) -> Option<(Vec<(f64, f64)>, GrindInfo)> {
    let n = env.len();
    if n < 150 { return None; }   // (1.2.0: from 1.5 s – a 3 s clip just missed it)
    let stroke = p.toy == "stroke";
    let bottom = p.floor.clamp(0.0, 0.95) * 100.0;
    let top = (p.depth.clamp(0.05, 1.0) * 100.0).max(bottom + 5.0);
    let scale = |v: f64| bottom + (top - bottom) * v.clamp(0.0, 100.0) / 100.0;
    let banded = env.bands.len() >= 7;
    let band = |b: usize, i: usize| if banded { env.bands[b][i] as f64 } else { env.full[i] as f64 };

    // ---- the voice: 250 Hz … 2 kHz, relative to the video's own loud voice parts
    let vdb: Vec<f64> = (0..n).map(|i| db(band(3, i) + band(4, i) + 0.5 * band(5, i))).collect();
    let v_top = pct(&vdb, 0.95);
    let voice = smooth(&vdb.iter().map(|&d| ((d - (v_top - 20.0)) / 20.0).clamp(0.0, 1.0)).collect::<Vec<_>>(), 300.0);

    // ---- slaps: a sudden jump up high (1 … 4 kHz) far above the last 80 ms
    let hdb: Vec<f64> = (0..n).map(|i| db(band(5, i) + band(6, i))).collect();
    let h_top = pct(&hdb, 0.97);
    let mut slaps: Vec<(usize, f64)> = vec![];
    for i in 8..n {
        let base = hdb[i - 8..i].iter().sum::<f64>() / 8.0;
        let jump = hdb[i] - base;
        if jump > 7.0 && hdb[i] > h_top - 14.0 && hdb[i] >= hdb[i - 1] && (i + 1 >= n || hdb[i] >= hdb[i + 1]) {
            if slaps.last().map(|&(j, _)| i - j >= 12).unwrap_or(true) { slaps.push((i, ((jump - 7.0) / 10.0).clamp(0.2, 1.0))); }
        }
    }

    // ---- the movement in the picture (every 200 ms from the window) → 100 per second
    let has_motion = p.motion.len() >= 10;
    let motion: Vec<f64> = if has_motion {
        let raw: Vec<f64> = (0..n).map(|i| {
            let x = i as f64 / 20.0; let k = x.floor() as usize;
            let a = p.motion.get(k).copied().unwrap_or(0.0); let b = p.motion.get(k + 1).copied().unwrap_or(a);
            a + (b - a) * (x - k as f64)
        }).collect();
        let m_top = pct(&raw, 0.95).max(1e-6);
        smooth(&raw.iter().map(|&x| (x / m_top).clamp(0.0, 1.2)).collect::<Vec<_>>(), 250.0)
    } else { vec![0.0; n] };
    // moments of movement: the movement rising clearly (a thrust, a bounce) – peaks of its rise
    let mut moves: Vec<(usize, f64)> = vec![];
    if has_motion {
        let rise: Vec<f64> = (0..n).map(|i| if i >= 15 { (motion[i] - motion[i - 15]).max(0.0) } else { 0.0 }).collect();
        for i in 16..n.saturating_sub(1) {
            let w0 = i.saturating_sub(200); let local = pct(&rise[w0..i.min(n)], 0.6);
            if rise[i] > 0.06 && rise[i] > local * 1.4 && rise[i] >= rise[i - 1] && rise[i] >= rise[i + 1] {
                if moves.last().map(|&(j, _)| i - j >= 28).unwrap_or(true) { moves.push((i, (rise[i] * 3.0).clamp(0.25, 1.0))); }
            }
        }
    }

    // ---- steamytoy Pro: once the AI / GoblinScript has looked at the picture, only the picture counts – the moans, the
    // voice and the slaps no longer drive anything (user: "it shouldn't react to audio, only to what is on the screen")
    let picture_only = p.thrust.len() >= 100 || p.ai_seen.iter().any(|s| !s.is_empty());
    let voice = if picture_only { vec![0.0; n] } else { voice };
    let slaps = if picture_only { vec![] } else { slaps };

    // ---- the moments: slaps and movement together (never closer than 250 ms – the stronger one stays)
    let slap_w = p.slaps.clamp(0.0, 1.0);
    let mut ev: Vec<(usize, f64)> = slaps.iter().map(|&(i, s)| (i, s * (0.5 + 0.5 * slap_w))).chain(moves.iter().copied()).collect();
    ev.sort_by_key(|x| x.0);
    let mut moments: Vec<(usize, f64)> = vec![];
    for e in ev {
        match moments.last_mut() {
            Some(l) if e.0 - l.0 < 25 => { if e.1 > l.1 { *l = e; } }
            _ => moments.push(e),
        }
    }

    // ---- how much is going on: the movement and the voice, mixed (Movement ↔ Sound)
    let mix = if picture_only { 0.0 } else if has_motion { p.grind_mix.clamp(0.0, 1.0) } else { 1.0 };
    // steamytoy Pro: the nudity the local AI model saw (one per second) → 100 per second
    let has_nude = p.nudity.len() >= 5;
    let nude: Vec<f64> = if has_nude { smooth(&(0..n).map(|i| p.nudity.get(i / 100).copied().unwrap_or(0.0)).collect::<Vec<_>>(), 1500.0) } else { vec![0.0; n] };
    let act: Vec<f64> = (0..n).map(|i| {
        let a = (1.0 - mix) * motion[i] + mix * voice[i];
        (if has_nude { 0.8 * a + 0.3 * nude[i] } else { a }).clamp(0.0, 1.0)
    }).collect();
    let act_s = smooth(&act, 800.0);

    // ---- steamytoy Pro: the sound tools over the bodies (user: "soundtools that work over the already generated Ai
    // script" → on a normal clip "most of the buttom tools dont do anything" → "Sound shapes the AI script"). The picture
    // keeps the timing; the sound picked in *What it listens to* makes each pulse stronger where it's loud (*Dynamics*;
    // *Quiet sounds* = how quiet still counts), *Hit shape* shapes each pulse, *Groove* moves them (timing feel), accents
    // every 4th thrust and varies them, *Detail* low = half time on fast thrusting, *Over the video*, *A calm moment* and
    // *Feel the cuts* as on the music. The defaults play as before, except Dynamics (quiet parts a little softer).
    let picked: Vec<f64> = if p.layers { env.layer_energy(p.layer_kick, p.layer_snare, p.layer_voice, n) } else { env.range_energy(p.freq_lo, p.freq_hi, n) };
    let sdb = smooth(&picked.iter().map(|&x| db(x)).collect::<Vec<_>>(), 150.0);
    let (s_lo, s_hi) = (pct(&sdb, 0.15), pct(&sdb, 0.95));
    let s_th = 0.45 * (1.0 - p.sensitivity.clamp(0.0, 1.0));
    // (a silent or flat sound changes nothing)
    let loud: Vec<f64> = if s_hi - s_lo < 3.0 { vec![1.0; n] } else {
        sdb.iter().map(|&d| (((d - s_lo) / (s_hi - s_lo)).clamp(0.0, 1.0) - s_th).max(0.0) / (1.0 - s_th)).collect()
    };
    let dynamics = (1.0 - p.evenness).clamp(0.0, 1.0);
    let rest_n = (p.rest_min.max(0.0) * 60.0 * FPS) as usize;
    let sound_k = |i: usize| -> f64 {
        let i = i.min(n - 1);
        // (1.3.1: the picture leads here – the music's quiet parts take at most a quarter off, not half: ro0Xi0Xb's twerk
        // sat at 16–36 % because the song got quieter there)
        let mut k = 1.0 - 0.25 * dynamics * (1.0 - loud[i]);
        k *= 1.0 - p.progression.clamp(0.0, 1.0) * 0.5 * (1.0 - i as f64 / n as f64);
        if rest_n >= 6000 && i % rest_n >= rest_n - 2000 { k *= 0.35; }   // the last 20 s of every N minutes: calmer
        let t = i as f64 * 1000.0 / FPS;
        if p.cuts.iter().any(|&c| t >= c && t < c + 400.0) { k *= 1.0 + 0.25 * p.cut_accent.clamp(0.0, 1.0); }
        k
    };
    let groove_k = |pulse: usize| -> f64 {
        let mut k = 1.0;
        if p.accent > 0.0 { k *= if pulse % 4 == 0 { 1.0 + 0.3 * p.accent } else { 1.0 - 0.15 * p.accent }; }
        if p.variety > 0.0 { let r = ((pulse as u64).wrapping_mul(2654435761) % 1000) as f64 / 500.0 - 1.0; k *= 1.0 + 0.25 * p.variety * r; }
        k
    };
    let push = p.push_ms.clamp(-60.0, 60.0);
    // Hit shape (1.0.5, the bodies' line is followed): sharp … soft = how pointed the way up is, the ring-out short … long
    // = how slowly it falls after the push (curve exponents – 1 follows the line exactly)
    let ex_up = 1.6 - 0.8 * p.hit_soft.clamp(0.0, 1.0);
    let ex_down = 1.9 - 1.2 * p.tail.clamp(0.0, 1.0);

    // ---- steamytoy Pro: the body's back-and-forth (20 per second, from the window – tracked where the AI found
    // the bodies) → each thrust in and each pull out, where they really happen
    let th_ok = p.thrust.len() >= 40;   // (1.3.0: from 2 s – haydee's 3 s clip had no line at all)
    let th: Vec<f64> = if th_ok {
        let raw: Vec<f64> = (0..n).map(|i| {
            let x = i as f64 / 5.0; let k = x.floor() as usize;
            let a = p.thrust.get(k).copied().unwrap_or(0.0); let b = p.thrust.get(k + 1).copied().unwrap_or(a);
            a + (b - a) * (x - k as f64)
        }).collect();
        // a centred 50 ms average – the one-sided smoothing before moved every turn ~40 ms later
        (0..n).map(|i| { let (a, b) = (i.saturating_sub(2), (i + 3).min(n)); raw[a..b].iter().sum::<f64>() / (b - a) as f64 }).collect()
    } else { vec![0.0; n] };
    // how big the back-and-forth is around each moment (±1 s)
    let amp: Vec<f64> = if th_ok {
        let mut pre = vec![0.0; n + 1]; for i in 0..n { pre[i + 1] = pre[i] + th[i] * th[i]; }
        (0..n).map(|i| { let (a, b) = (i.saturating_sub(100), (i + 100).min(n)); ((pre[b] - pre[a]) / (b - a) as f64).sqrt() * 1.414 }).collect()
    } else { vec![0.0; n] };
    // the typical swing, not the biggest: a few wild moves (walking into the frame) must not make the real
    // swings look like stillness – side-to-side sways are often half as big as up-and-down ones
    let amp_ref = pct(&amp.iter().copied().filter(|&a| a > 0.004).collect::<Vec<_>>(), 0.5).max(0.01);
    let amp_min = (0.3 * amp_ref).max(0.012);
    // the turns: between two zero crossings the farthest point – "in" (+) or "out" (−)
    let mut turns: Vec<(usize, f64)> = vec![];
    if th_ok {
        let mut start = 0usize;
        for i in 1..=n {
            let cross = i == n || (th[i] >= 0.0) != (th[i - 1] >= 0.0);
            if !cross { continue; }
            let (a, b) = (start, i); start = i;
            if b - a < 7 || b - a > 150 { continue; }
            let (mut k, mut v) = (a, 0.0f64);
            for j in a..b { if th[j].abs() > v.abs() { v = th[j]; k = j; } }
            if amp[k] >= amp_min && v.abs() >= 0.35 * amp[k] { turns.push((k, v)); }
        }
    }
    let steadied = if std::env::var("STEAMY_NO_STEADY").is_ok() { 0 } else { steady_rhythm(&mut turns, &amp, amp_min, &p.cuts) };   // (dev: compare without)
    if std::env::var("STEAMY_TURNS").is_ok() { eprintln!("TURNS {:?}", turns.iter().map(|t| (t.0 as f64 / FPS, (t.1 * 1000.0).round() / 1000.0)).collect::<Vec<_>>()); }
    // (switch "Lock to the music") she moves to the song: each swing in onto her place in the beat, each swing out
    // halfway between – when it's within 90 ms. Her place = the beat (or every other beat: a slow swing) plus her own
    // steady offset (the tracked turn is a little early or late). Only when her timing is clearly regular against the
    // beat (the swings' phase concentration ≥ 0.6) – a dance roughly with the music stays as the AI saw it.
    let mut locked = 0usize;
    if p.beat_lock && th_ok {
        if let Some((beats, _)) = crate::rhythm::beat_grid(env, p).filter(|g| g.0.len() >= 4) {
            let at = |i: usize| i as f64 * 1000.0 / FPS;
            let per = (beats[beats.len() - 1] - beats[0]) / (beats.len() - 1) as f64;
            let ins: Vec<f64> = turns.iter().filter(|t| t.1 > 0.0).map(|t| at(t.0)).collect();
            // (concentration 0 … 1, mean offset in ms) of the swings in against a period
            let phase = |period: f64| -> (f64, f64) {
                let (mut c, mut s) = (0.0f64, 0.0f64);
                for &t in &ins { let a = (t - beats[0]).rem_euclid(period) / period * std::f64::consts::TAU; c += a.cos(); s += a.sin(); }
                let k = ins.len().max(1) as f64;
                (((c / k).powi(2) + (s / k).powi(2)).sqrt(), (s / k).atan2(c / k) / std::f64::consts::TAU * period)
            };
            let ((r1, o1), (r2, o2)) = (phase(per), phase(2.0 * per));
            if ins.len() >= 6 && r1.max(r2) >= 0.6 {
                // the beats she moves on, moved by her offset
                let grid: Vec<f64> = if r1 >= r2 { beats.iter().map(|b| b + o1).collect() } else {
                    let (parity, o) = if o2.abs() <= per / 2.0 { (0, o2) } else { (1, o2 - per * o2.signum()) };
                    beats.iter().enumerate().filter(|(j, _)| j % 2 == parity).map(|(_, b)| b + o).collect()
                };
                let halves: Vec<f64> = grid.windows(2).map(|w| (w[0] + w[1]) / 2.0).collect();
                let near = |g: &[f64], t: f64| g.iter().copied().min_by(|x, y| (x - t).abs().total_cmp(&(y - t).abs())).filter(|b| (b - t).abs() <= 90.0);
                let grid_per = if r1 >= r2 { per } else { 2.0 * per };
                let gap: Vec<f64> = (0..turns.len()).map(|k| {
                    let same = |j: usize| (turns[j].1 > 0.0) == (turns[k].1 > 0.0);
                    let prev = (0..k).rev().find(|&j| same(j)).map(|j| at(turns[k].0) - at(turns[j].0));
                    let next = (k + 1..turns.len()).find(|&j| same(j)).map(|j| at(turns[j].0) - at(turns[k].0));
                    prev.into_iter().chain(next).fold(f64::INFINITY, f64::min)
                }).collect();
                for (k, t) in turns.iter_mut().enumerate() {
                    if gap[k] < 0.7 * grid_per { continue; }   // (1.3.0: faster than the beat – stays as tracked)
                    if let Some(b) = near(if t.1 > 0.0 { &grid } else { &halves }, at(t.0)) {
                        t.0 = ((b * FPS / 1000.0).round().max(0.0) as usize).min(n - 1);
                        locked += 1;
                    }
                }
                turns.sort_by_key(|t| t.0);
                turns.dedup_by_key(|t| t.0);
            }
        }
    }
    // (1.3.0: steady_rhythm's filled-in swings could land one past the end – a crash on a short clip)
    for t in turns.iter_mut() { t.0 = t.0.min(n - 1); }
    turns.dedup_by_key(|t| t.0);
    // where the bodies really move back and forth: 2 s windows with at least two thrusts in
    // (each 2 s window looks 0.5 s past both edges: a swing about once a second – a dance – often had only one in its
    // window, and that stretch went quiet although she kept swinging)
    let mut thrusting: Vec<bool> = (0..n.div_ceil(200)).map(|w| {
        let (a, b) = ((w * 200).saturating_sub(50), ((w + 1) * 200 + 50).min(n));
        turns.iter().filter(|t| t.0 >= a && t.0 < b && t.1 > 0.0).count() >= 2
    }).collect();
    // (1.0.5: the first window has no time before it – one thrust in it while the next window thrusts counts;
    // user: "the first 2 seconds or so are like a motor is starting before it finally goes")
    if thrusting.len() > 1 && !thrusting[0] && thrusting[1] && turns.iter().any(|t| t.0 < 250 && t.1 > 0.0) { thrusting[0] = true; }

    // ---- the parts, in 2 s windows, then joined (at least 6 s each)
    let win = 200usize;
    let nw = n.div_ceil(win);
    let mut kinds: Vec<&'static str> = (0..nw).map(|w| {
        let (a, b) = (w * win, ((w + 1) * win).min(n));
        let am = act_s[a..b].iter().sum::<f64>() / (b - a) as f64;
        let vm = voice[a..b].iter().sum::<f64>() / (b - a) as f64;
        let mm = motion[a..b].iter().sum::<f64>() / (b - a) as f64;
        let rate = moments.iter().filter(|m| m.0 >= a && m.0 < b).count() as f64 / ((b - a) as f64 / FPS);
        let nu = nude[a..b].iter().sum::<f64>() / (b - a) as f64;
        if thrusting[w] { if has_nude && nu < 0.15 { "tease" } else { "action" } }   // the bodies move back and forth
        else if has_nude && nu < 0.15 && rate < 1.4 { if vm > 0.3 { "talk" } else if am > 0.18 { "tease" } else { "calm" } }   // dressed: not the action yet
        else if rate >= 0.9 { "action" }
        else if vm > 0.45 && (mm < 0.3 || !has_motion) && rate < 0.5 { "talk" }
        else if am > 0.5 && rate >= 0.3 { "action" }
        else if am > 0.18 || rate >= 0.4 { "tease" }
        else { "calm" }
    }).collect();
    // steamytoy Pro: what JoyCaption says is happening decides the part – sex is the action, the climax the finish,
    // undressing / dancing / kissing the foreplay
    let act_at = |s: usize| -> &str { p.ai_seen.get(s).and_then(|x| x.split('+').find_map(|q| q.strip_prefix('#'))).unwrap_or("") };
    for (w, k) in kinds.iter_mut().enumerate() {
        let acts = [act_at(w * 2), act_at(w * 2 + 1)];
        if acts.contains(&"finish") { *k = "finish"; }
        else if acts.iter().any(|a| matches!(*a, "oral" | "ride" | "doggy" | "missionary" | "hand" | "solo" | "sex")) { *k = "action"; }
        else if acts.iter().any(|a| matches!(*a, "undress" | "dance" | "kiss")) && matches!(*k, "talk" | "calm") { *k = "tease"; }
    }
    // short islands take their neighbours' kind
    for _ in 0..2 {
        let mut w = 0;
        while w < nw {
            let mut e = w; while e + 1 < nw && kinds[e + 1] == kinds[w] { e += 1; }
            if e - w + 1 < 3 && w > 0 { let k = kinds[w - 1]; for x in kinds.iter_mut().take(e + 1).skip(w) { *x = k; } }
            else if e - w + 1 < 3 && w == 0 && e + 1 < nw { let k = kinds[e + 1]; for x in kinds.iter_mut().take(e + 1) { *x = k; } }   // (1.0.5: the start too)
            w = e + 1;
        }
    }
    // the finish: the last action stretch that ends in the last quarter, from its strongest moment on
    let mut parts: Vec<(&'static str, usize, usize)> = vec![];
    { let mut w = 0; while w < nw { let mut e = w; while e + 1 < nw && kinds[e + 1] == kinds[w] { e += 1; } parts.push((kinds[w], w * win, ((e + 1) * win).min(n))); w = e + 1; } }
    if let Some(li) = parts.iter().rposition(|x| x.0 == "action" && x.2 as f64 > n as f64 * 0.75) {
        let (_, a, b) = parts[li];
        let from = a + (b - a) / 2;
        parts[li] = ("action", a, from);
        parts.insert(li + 1, ("finish", from, b));
    }
    let part_at = |i: usize| parts.iter().find(|x| x.1 <= i && i < x.2).map(|x| x.0).unwrap_or("calm");

    // ---- the recipe
    let (strength_k, thin, prog, backoff) = match p.grind_recipe.as_str() {
        "tease" => (0.78, true, 0.0, false),
        "build" => (1.0, false, 0.6, false),
        "edging" => (1.0, false, 0.2, true),
        _ => (1.0, false, 0.0, false),
    };
    // ---- steamytoy Pro: what the AI sees decides how strong it may get – nothing uncovered stays calm, the more
    // explicit the stronger – and a reveal (something shown for the first time, or again after 8 s) hits:
    // a short dip before, then 1.5 s of a strong burst
    use crate::taste::{weight, PARTS};
    // (1.16.0) only what turns you on: what doesn't count is taken out here (the movement above follows everybody)
    let eyes = crate::taste::View::of(p);
    let seen: Vec<String> = p.ai_seen.iter().enumerate().map(|(i, s)| eyes.see(s, i as f64 * 1000.0, i as f64 * 1000.0 + 1000.0).into_owned()).collect();
    let secs = seen.len();
    let seen_at = |s: usize, part: &str| seen.get(s).is_some_and(|x| x.split('+').any(|q| q == part));
    // what counts as shown: with 4 looks a second the window already dropped the one-off sightings (a part needs 2 of
    // its 4 looks) – a 1-second hole between two seen seconds is filled; older scripts (1 look a second): 2 of 3 seconds
    let filtered = p.ai_fps >= 2.0;
    let there = |s: usize, pt: &str| -> bool {
        if filtered { return seen_at(s, pt) || (s == 0 && secs > 1 && seen_at(1, pt)) || (s > 0 && s + 1 < secs && seen_at(s - 1, pt) && seen_at(s + 1, pt)); }
        let (a, b) = (s.saturating_sub(1), (s + 1).min(secs - 1));
        (a..=b).filter(|&k| seen_at(k, pt)).count() >= 2.min(b - a + 1)
    };
    let shown: Vec<Vec<(&'static str, f64)>> = (0..secs).map(|s| PARTS.iter().copied().filter(|&(pt, _)| there(s, pt)).collect()).collect();
    let wear_at = |s: usize| -> &str { seen.get(s).and_then(|x| x.split('+').find_map(|q| q.strip_prefix('~'))).unwrap_or("") };
    let any_shown = shown.iter().any(|x| !x.is_empty()) || (0..secs).any(|s| matches!(wear_at(s), "nude" | "topless") || seen_at(s, crate::taste::ACT) || seen_at(s, crate::taste::CALM));
    let show_sec: Vec<f64> = shown.iter().enumerate().map(|(s, x)| {
        let w = x.iter().map(|q| q.1).fold(0.0, f64::max);
        // (someone who doesn't turn you on: a sex act is strong by itself, alone it plays on calmly)
        let least = if there(s, crate::taste::ACT) { 0.9 } else if there(s, crate::taste::CALM) { 0.5 } else { 0.0 };
        if w > 0.0 { (0.45 + 0.55 * w).max(least) } else if least > 0.0 { least } else { match wear_at(s) { "nude" => 0.7, "topless" => 0.6, "lingerie" => 0.45, _ => 0.12 } }
    }).collect();
    // (1.0.5: it starts at the level of the first 2 s – it climbed from second 0's value for ~1.5 s)
    let show_lv: Vec<f64> = if any_shown {
        let raw: Vec<f64> = (0..n).map(|i| show_sec.get(i / 100).copied().unwrap_or(0.12)).collect();
        let y0 = raw.iter().take(200).copied().fold(0.0, f64::max);
        smooth_from(&raw, 500.0, y0)
    } else { vec![1.0; n] };
    // (start, what, how long) – a reveal: something shown for the first time, or again after 8 s
    let burst_len = |pt: &str| match pt { "vagina" | "penis" => 250usize, "anus" => 200, _ => 150 };
    let mut reveals: Vec<(usize, &'static str, usize)> = vec![];
    // (1.10.0: steamygen puts its own reveals over the finished script – `reveal::shape`)
    for s in 2..if p.ai_reveals.as_ref().is_some_and(|r| r.is_empty()) { 0 } else { secs } {   // (1.0.5: from 2 s on – at 0 s everything looked "new": a near-silent dip, then a burst)
        let best = shown[s].iter().copied()
            .filter(|&(pt, w)| w >= 0.65 && !(s.saturating_sub(8)..s).any(|k| shown[k].iter().any(|q| q.0 == pt)))
            .max_by(|a, b| a.1.total_cmp(&b.1));
        let Some((pt, w)) = best else { continue };
        if crate::autoscript::at_a_cut(p, s as f64 * 1000.0 + crate::autoscript::onset_ms(p, s, pt)) { continue; }   // a cut, not a reveal
        match reveals.last_mut() {
            // a more explicit part within 3 s (the vagina right after the ass): the running reveal becomes that one and
            // lasts its full length from now
            Some(last) if s * 100 < last.0 + 300 => {
                if w > weight(last.1) { let at = s * 100 + (crate::autoscript::onset_ms(p, s, pt) / 10.0) as usize; last.1 = pt; last.2 = at.saturating_sub(last.0) + burst_len(pt); }
            }
            // it starts when the AI first saw it clearly – not at the start of its second
            _ => reveals.push((s * 100 + (crate::autoscript::onset_ms(p, s, pt) / 10.0) as usize, pt, burst_len(pt))),
        }
    }
    // turning: the view goes from her back (ass) to her front (breasts / vagina) or back, after at least 2 s – an accent
    let view = |s: usize| -> u8 {
        if seen_at(s, "@front") { return 1; }
        if seen_at(s, "@back") { return 2; }
        let has = |q: &str| shown[s].iter().any(|x| x.0 == q);
        let front = has("breasts") || has("vagina") || has("penis") || has("chest");
        let back = has("ass") || has("anus");
        if front && !back { 1 } else if back && !front { 2 } else { 0 }
    };
    let mut accents: Vec<usize> = vec![];
    let (mut cur_v, mut since) = (0u8, 0usize);
    for s in 0..secs {
        let v = view(s);
        if v == 0 || v == cur_v { continue; }
        if cur_v != 0 && s - since >= 2 && !reveals.iter().any(|r| r.0 <= s * 100 + 50 && s * 100 < r.0 + r.2) { accents.push(s * 100); }
        cur_v = v; since = s;
    }
    let reveal_at = |i: usize| -> f64 {   // 1 = a reveal's burst, 0.5 = a turning accent, -1 = the dip right before a reveal
        for &(r, _, len) in &reveals { if i >= r && i < r + len { return 1.0; } if i + 50 >= r && i < r { return -1.0; } }
        for &a in &accents { if i >= a && i < a + 60 { return 0.5; } }
        0.0
    };
    let show_k = |i: usize| -> f64 { match reveal_at(i) { x if x > 0.75 => 1.12, x if x > 0.0 => (show_lv[i.min(n - 1)] + 0.2).min(1.05), x if x < 0.0 => 0.05, _ => show_lv[i.min(n - 1)] } };

    let total = n as f64;
    let level_k = |i: usize| -> f64 {
        let mut k = strength_k * (1.0 - prog * 0.5 * (1.0 - i as f64 / total));
        if backoff {   // edging: every 3 minutes of video, 15 s at a fifth – then back in
            let s = (i as f64 / FPS) % 180.0;
            if s > 150.0 && s < 165.0 { k *= 0.2; }
        }
        match part_at(i) { "finish" => k * 1.12, "tease" => k * 0.72, _ => k }
    };

    // ---- the moves
    let ms = |i: usize| i as f64 * 1000.0 / FPS;
    let mut pts: Vec<(f64, f64)> = if stroke { vec![(0.0, scale(0.0))] } else { vec![] };
    let mut skip = false;
    let in_thrust = |i: usize| thrusting.get(i / 200).copied().unwrap_or(false) && part_at(i) != "talk";   // (1.3.0: not "calm" – haydee)
    let mut thrusts = 0usize;
    // steamytoy Pro, vibrators: a gentle base while something is shown (~15–20 %), only a faint buzz while nothing is –
    // so a still moment with her breasts out isn't silence
    let base = |i: usize| -> f64 { if any_shown { 20.0 * show_lv[i.min(n - 1)] } else { 0.0 } };
    let mut pulses: Vec<(f64, f64)> = vec![];   // (from, to) ms – the base level keeps out of them
    let (mut pulse_n, mut last_pulse) = (0usize, f64::NEG_INFINITY);
    // a dance or undressing (JoyCaption): the hips swing side to side – both turns are a hit, not only the "in"
    let sway = |i: usize| matches!(act_at(i / 100), "dance" | "undress");
    // (1.13.0) how fast they go: 0 up to 1.8 thrusts a second, 1 from 3.6 – faster is stronger (a fast swing is a small one
    // in the picture, it played softer than the slow part before it)
    let ins: Vec<usize> = turns.iter().filter(|t| t.1 > 0.0).map(|t| t.0).collect();
    let fast = |i: usize| -> f64 {
        let k = ins.partition_point(|&x| x < i);
        let mut d: Vec<usize> = ins[k.saturating_sub(3)..(k + 4).min(ins.len())].windows(2).map(|w| w[1] - w[0]).collect();
        if d.len() < 3 { return 0.0; }
        d.sort_unstable();
        ((FPS / d[d.len() / 2].max(1) as f64 - 1.8) / 1.8).clamp(0.0, 1.0)
    };
    for (ti, &(i, v)) in turns.iter().enumerate() {
        if !in_thrust(i) { continue; }
        let t = ms(i);
        let burst = reveal_at(i) > 0.0;
        // Detail low: half time where the thrusts come fast (vibrators – a stroker has to go back up anyway)
        if !stroke && v > 0.0 && !burst && p.density < 0.35 && t - last_pulse < 450.0 { last_pulse = f64::NEG_INFINITY; continue; }
        let snd = sound_k(i) * if v > 0.0 { groove_k(pulse_n) } else { 1.0 };
        let k = (v.abs() / amp_ref).clamp(0.4, 1.0) * level_k(i);
        if stroke {
            // in = down (deep), out = up – as far as the body moves; shallow while nothing is shown, all the way in a reveal
            let len = if burst { 1.0 } else { (k * show_k(i) * snd).clamp(0.15, 1.0) };
            let t = t + push;
            let (mid, reach) = match act_at(i / 100) { "oral" | "hand" => (70.0, 30.0), _ => (50.0, 50.0) };
            pts.push((t, scale(if v > 0.0 { mid - reach * len } else { mid + reach * len })));
        } else if v > 0.0 || sway(i) {
            // 1.0.5: a vibrator FOLLOWS the bodies' line – strong as they push in, low as they pull out, as high as the
            // swing is big (user: "look at the blue line, the toy should move like the line, no? why is the actual toy
            // movement so heavy there?" – it was a flat pulse of 73–100 % held through the whole push, its own shape)
            let kk = (v.abs() / (0.5 * amp_ref + 0.5 * amp[i.min(n - 1)].max(1e-6))).clamp(0.15, 1.0) * level_k(i);
            // (1.2.0: a clear rhythm is felt also while she's dressed – at least 40 % of what a shown part gets; it stayed
            // at ~12 % before: Bounce_Jiggle_, a costume with a steady bounce – "i cannot feel it")
            let sk = if reveal_at(i) < 0.0 { show_k(i) } else { show_k(i).max(0.65) };   // (1.3.0: 0.4 → 0.65 – still under 25 % peaks)
            let h = if burst { 100.0 } else { ((30.0 + 70.0 * kk) * sk * snd).clamp(0.0, 100.0) };
            let f = fast(i) * show_k(i).clamp(0.0, 1.0);
            let h = if burst { h } else { h + (100.0 - h) * 0.6 * f };
            let low = if burst { 25.0 } else { h * (0.08 + 0.1 * f) };
            // the swing: from the turn out before to the turn out after (or as far on the other side); a dance (both
            // sides are a hit): from halfway to the turn before to halfway to the turn after – strong at each side
            let sw = sway(i);
            let (a, b) = if sw {
                let pa = turns[..ti].last().map(|x| x.0).filter(|&a| i - a <= 150).unwrap_or(i.saturating_sub(40));
                let nb = turns.get(ti + 1).map(|x| x.0).filter(|&b| b - i <= 150).unwrap_or((i + 40).min(n - 1));
                ((pa + i) / 2, (i + nb) / 2)
            } else {
                let po = turns[..ti].iter().rev().find(|x| x.1 < 0.0).map(|x| x.0).filter(|&a| i - a <= 150);
                let no = turns[ti + 1..].iter().find(|x| x.1 < 0.0).map(|x| x.0).filter(|&b| b - i <= 150);
                match (po, no) {
                    (Some(a), Some(b)) => (a, b),
                    (Some(a), None) => (a, (2 * i - a).min(n - 1)),
                    (None, Some(b)) => (i.saturating_sub(b - i), b),
                    (None, None) => (i.saturating_sub(40), (i + 40).min(n - 1)),
                }
            };
            // (1.14.2: a steadied turn isn't exactly where the line turns. The line's own shape is moved along with it – read at
            // the pulse's time, it was next to nothing high there and jumped between full and off: flat blocks)
            let at = |x: usize, y: usize, most: bool| (x..=y).max_by(|&q, &r| if most { th[q].total_cmp(&th[r]) } else { th[r].total_cmp(&th[q]) }).unwrap_or(x);
            let m = at(a, b, true);
            let (la, lb) = (at(a, m, false), at(m, b, false));
            let line = m > la && lb > m && th[m] - th[la].max(th[lb]) >= 0.25 * amp[i.min(n - 1)];
            let shape = |j: usize| -> f64 {
                let (from, len, la, lo) = if j <= i { (j - a, i - a, la, th[la]) } else { (b - j, b - i, lb, th[lb]) };
                let x = if len == 0 { 1.0 } else { from as f64 / len as f64 };
                if !line { return 0.5 - 0.5 * (std::f64::consts::PI * x).cos(); }
                let q = la as f64 + (m as f64 - la as f64) * x; let k = (q.floor() as usize).min(n - 1);
                let v = th[k] + (th[(k + 1).min(n - 1)] - th[k]) * (q - k as f64);
                ((v - lo) / (th[m] - lo)).clamp(0.0, 1.0)
            };
            // exactly on the line – the toy's own timing (Connect your Toy) takes care of its motor lag (1.2.0: the 80 ms
            // extra lead drew the line visibly ahead of the bodies)
            let lead = 0.0;
            let mut j = a;
            while j <= b {
                let pos = if sw { (th[j].abs() / v.abs().max(1e-6)).clamp(0.0, 1.0) } else { shape(j) };
                pts.push((ms(j) + push - lead, scale(low + (h - low) * pos.powf(if j <= i { ex_up } else { ex_down }))));
                j += 3;
            }
            pts.push((t + push - lead, scale(h)));
            pulses.push((ms(a) + push - lead, ms(b) + push - lead));
            last_pulse = t;
        }
        if v > 0.0 { thrusts += 1; pulse_n += 1; }
    }
    if !stroke {
        // every reveal gets its peak, also where no thrust lands right on it
        // (where the bodies thrust, the reveal is one hit at its start – the thrusts carry it from there, full while it lasts)
        for &(r, _, len) in &reveals {
            if in_thrust(r) { continue; }   // (1.0.5: the thrusts carry it – full while it lasts)
            pts.push((ms(r), scale(100.0)));
            if !in_thrust(r) { pts.push((ms(r + len - 10), scale(95.0))); } else { pts.push((ms(r) + 200.0, scale(100.0))); pts.push((ms(r) + 240.0, scale(35.0))); }
        }
        // the base where no pulse and no reveal is (every 250 ms)
        if any_shown && picture_only {
            let mut i = 0;
            while i < n {
                let t = ms(i);
                // (the whole pulse is kept free – only its first 300 ms were: a base point in a longer pulse cut it in two,
                // one thrust felt as two short hits)
                if reveal_at(i) == 0.0 && !pulses.iter().any(|&(a, b)| t > a - 50.0 && t < b + 20.0) { pts.push((t, scale(base(i)))); }
                i += 25;
            }
        }
    }
    for (idx, &(i, s)) in moments.iter().enumerate() {
        let part = part_at(i);
        if in_thrust(i) { continue; }   // the thrusts lead there
        if matches!(part, "talk" | "calm") { continue; }
        if thin && part == "action" { skip = !skip; if skip { continue; } }
        let next = moments.get(idx + 1).map(|m| m.0);
        let gap = next.map(|j| ms(j) - ms(i)).unwrap_or(1000.0);
        let a = act_s[i];
        let h = ((52.0 + 48.0 * (0.4 * s + 0.6 * a)) * level_k(i) * show_k(i)).clamp(0.0, 100.0);
        let t = ms(i);
        if stroke {
            let len = (0.35 + 0.65 * a).clamp(0.35, 1.0) * level_k(i).min(1.0);
            let fall = (gap * 0.35).clamp(120.0, 260.0);
            pts.push((t - fall, scale(50.0 + 50.0 * len)));
            pts.push((t, scale(50.0 - 50.0 * len)));
        } else if gap < 350.0 {
            // they come fast: a ramp up to the next one – no gaps a motor can't do
            pts.push((t, scale(h - 30.0)));
            pts.push((t + gap - 15.0, scale(h)));
        } else {
            pts.push((t, scale(h)));
            pts.push((t + 200.0, scale(h)));
            pts.push((t + 245.0, scale(0.0)));
            // a long pause in the middle of the action: a low swell with how much is going on
            if gap > 1200.0 && matches!(part, "action" | "finish") {
                pts.push((t + gap * 0.5, scale((20.0 + 30.0 * a) * show_k(i))));
                pts.push((t + gap - 120.0, scale(10.0)));
            }
        }
    }
    // tease / foreplay without moments: a slow swell with the activity
    for &(k, a, b) in &parts {
        if k != "tease" { continue; }
        if moments.iter().any(|m| m.0 >= a && m.0 < b) { continue; }
        let mut i = a;
        while i < b { pts.push((ms(i), scale((15.0 + 45.0 * act_s[i] * level_k(i)) * show_k(i)))); i += 100; }
        pts.push((ms(b.min(n - 1)), scale(0.0)));
    }
    if stroke {
        // strokers: in talk / calm parts the toy rests at the top
        for &(k, a, b) in &parts { if matches!(k, "talk" | "calm") { pts.push((ms(a), scale(90.0))); pts.push((ms(b.saturating_sub(1)), scale(90.0))); } }
    }
    if stroke { pts.push((ms(n - 1), scale(0.0))); }

    // ---- clean: in time order, one point per moment; vibrators: no silence shorter than 150 ms between two hits
    let mut pts: Vec<(f64, f64)> = pts.into_iter().filter(|x| x.0 >= 0.0 && x.0 <= ms(n)).map(|(t, v)| (t.round(), v.round().clamp(0.0, 100.0))).collect();
    pts.sort_by(|a, b| a.0.total_cmp(&b.0));
    pts.dedup_by(|later, earlier| later.0 == earlier.0);
    if !stroke {
        // (1.0.5) the first and last value carried to the edges
        match (pts.first().copied(), pts.last().copied()) {
            (Some(f), Some(l)) => { if f.0 > 0.0 { pts.insert(0, (0.0, f.1)); } if l.0 < ms(n - 1).round() { pts.push((ms(n - 1).round(), l.1)); } }
            _ => pts = vec![(0.0, scale(0.0)), (ms(n - 1).round(), scale(0.0))],
        }
    }
    if !stroke {
        let hum = scale(34.0);
        let mut i = 1;
        while i < pts.len() {
            if pts[i].1 <= bottom + 1.0 && pts[i - 1].1 > bottom + 25.0 {
                let mut j = i; while j < pts.len() && pts[j].1 <= bottom + 1.0 { j += 1; }
                if j < pts.len() && pts[j].1 > bottom + 25.0 && pts[j].0 - pts[i].0 < 150.0 { for x in pts[i..j].iter_mut() { x.1 = hum; } }
                i = j.max(i + 1);
            } else { i += 1; }
        }
    }

    // ---- what it found
    let pace: Vec<(f64, f64, f64)> = parts.iter().map(|&(_, a, b)| {
        let c = moments.iter().filter(|m| m.0 >= a && m.0 < b).count() as f64;
        (a as f64 / FPS, b as f64 / FPS, c / ((b - a) as f64 / FPS / 60.0).max(1e-6))
    }).collect();
    // where nudity starts: what the AI really showed (2 of 3 seconds), not a one-off sighting
    let nude_from = if any_shown { shown.iter().position(|x| !x.is_empty()).map(|s| s as f64) } else if has_nude { p.nudity.iter().position(|&x| x >= 0.4).map(|s| s as f64) } else { None };
    let info = GrindInfo { parts: parts.iter().map(|&(k, a, b)| (k, a as f64 / FPS, b as f64 / FPS)).collect(), pace, moments: moments.len(), has_motion, nude_from, thrusts, locked, steady: steadied,
        reveals: reveals.iter().map(|&(r, pt, _)| (r as f64 / FPS, pt)).collect(),
        scenes: { let mut v: Vec<(f64, String)> = vec![]; for s in 0..secs { let a = act_at(s); if !a.is_empty() && v.last().map(|x| x.1 != a).unwrap_or(true) { v.push((s as f64, a.to_string())); } } v } };
    Some((pts, info))
}

/// A steady pattern (user: "with dances it is quite difficult to see a pattern, even when the lady is clearly swinging
/// her hips"). Where the swings in come regularly – runs of 6+ with gaps of 0.25 … 2 s that vary ≤ 35 % – they keep
/// their rhythm: each swing in is pulled halfway onto the rhythm so far (a phase-locked beat that follows tempo
/// changes), a swing the tracking missed is filled in (up to 2 in a row, only where it still swings), one far too
/// early (a wobble) is dropped; the swing out between two goes into the middle 40 … 60 % of their gap (a dance's left and right hip evenly apart). Returns how many
/// runs were steadied. `turns`: (index at 100 per second, value; + = in), in time order.
/// (1.13.0: a run ends where its tempo changes – from there it's a new one with its own rhythm. Before, a faster scene kept the
/// slow rhythm from before the cut and its swings were dropped as wobbles; user: "the tempo really speeds up and the ai view shows that but the script itself is not")
fn at_tempo_changes(run: &[usize], turns: &[(usize, f64)], cuts: &[f64]) -> Vec<Vec<usize>> {
    let gaps: Vec<f64> = run.windows(2).map(|w| (turns[w[1]].0 - turns[w[0]].0) as f64).collect();
    let med = |v: &[f64]| { let mut g = v.to_vec(); g.sort_by(f64::total_cmp); g[g.len() / 2] };
    let even = |v: &[f64], m: f64| v.iter().filter(|&&x| (x / m - 1.0).abs() <= 0.25).count() * 5 >= v.len() * 4;
    // how clearly the tempo changes at the swing between gaps j-1 and j (0 = it doesn't)
    let jump: Vec<f64> = (0..gaps.len()).map(|j| {
        if j < 4 || gaps.len() - j < 5 { return 0.0; }
        let (l, r) = (&gaps[j.saturating_sub(6)..j], &gaps[j..(j + 6).min(gaps.len())]);
        let (ml, mr) = (med(l), med(r));
        // (right after a cut only the new tempo has to be even: before it, it's often a mess)
        let at = turns[run[j]].0 as f64 * 1000.0 / FPS;
        let cut = cuts.iter().any(|&c| at >= c - 150.0 && at <= c + 700.0);
        if !even(r, mr) || !(cut || even(l, ml)) || (0.77..=1.3).contains(&(mr / ml)) { 0.0 } else { (mr / ml).ln().abs() + 0.02 * r.iter().take_while(|&&x| (x / mr - 1.0).abs() <= 0.25).count() as f64 + 0.02 * l.iter().rev().take_while(|&&x| (x / ml - 1.0).abs() <= 0.25).count() as f64 }
    }).collect();
    let (mut out, mut from) = (vec![], 0usize);
    for j in 0..jump.len() {
        if jump[j] > 0.0 && j >= from + 4 && (j.saturating_sub(4)..(j + 5).min(jump.len())).all(|k| jump[k] < jump[j] || (jump[k] == jump[j] && k >= j)) { out.push(run[from..j].to_vec()); from = j; }
    }
    out.push(run[from..].to_vec());
    out
}
pub fn steady_rhythm(turns: &mut Vec<(usize, f64)>, amp: &[f64], amp_min: f64, cuts: &[f64]) -> usize {
    let ins: Vec<usize> = (0..turns.len()).filter(|&k| turns[k].1 > 0.0).collect();
    let mut runs: Vec<Vec<usize>> = vec![];
    for &k in &ins {
        // (up to 2.6 s: a missed swing at one a second leaves a 2 s+ gap – it's filled in below, not a new run)
        let cont = runs.last().is_some_and(|r| { let g = turns[k].0 as i64 - turns[*r.last().unwrap()].0 as i64; (25..=260).contains(&g) });
        if cont { runs.last_mut().unwrap().push(k); } else { runs.push(vec![k]); }
    }
    let runs: Vec<Vec<usize>> = runs.iter().flat_map(|r| at_tempo_changes(r, turns, cuts)).collect();
    let mut done: Vec<(usize, usize, Vec<(usize, f64)>)> = vec![];   // (first index, last index, its new turns)
    for r in runs.iter().filter(|r| r.len() >= 6) {
        let t: Vec<f64> = r.iter().map(|&k| turns[k].0 as f64).collect();
        let gaps: Vec<f64> = t.windows(2).map(|w| w[1] - w[0]).collect();
        // regular: most gaps near the median (a missed swing's double gap doesn't count against it) and those even
        let med = { let mut g = gaps.clone(); g.sort_by(f64::total_cmp); g[g.len() / 2] };
        let reg: Vec<f64> = gaps.iter().copied().filter(|&g| g >= 0.6 * med && g <= 1.6 * med).collect();
        if (reg.len() as f64) < 0.7 * gaps.len() as f64 || med > 200.0 { continue; }
        let mean = reg.iter().sum::<f64>() / reg.len() as f64;
        let sd = (reg.iter().map(|g| (g - mean).powi(2)).sum::<f64>() / reg.len() as f64).sqrt();
        if sd / mean > 0.35 { continue; }
        let mut per = med;
        let (mut cur, end) = (t[0], t[t.len() - 1]);
        let mut ins_new: Vec<(f64, f64)> = vec![(t[0], turns[r[0]].1)];
        let (mut j, mut filled) = (1usize, 0usize);
        while j < t.len() {
            let pred = cur + per;
            let obs = t[j];
            if obs < pred - 0.35 * per { j += 1; continue; }   // far too early: a wobble
            if obs > pred + 0.35 * per {
                // missed one: fill it in at the rhythm while it still swings there – else start over from this one
                // (1.14.2: never where they clearly pull out – it put pushes there, against the line)
                let against = turns.iter().any(|x| x.1 < 0.0 && (x.0 as f64 - pred).abs() < 0.3 * per && amp.get(x.0).is_some_and(|&a| x.1.abs() >= 0.5 * a));
                if filled < 2 && pred < end && !against && amp.get(pred as usize).is_some_and(|&a| a >= amp_min) {
                    ins_new.push((pred, turns[r[j]].1)); cur = pred; filled += 1; continue;
                }
                ins_new.push((obs, turns[r[j]].1)); cur = obs; filled = 0; j += 1; continue;
            }
            let nt = pred + 0.5 * (obs - pred);
            per = (0.85 * per + 0.15 * (obs - cur)).clamp(25.0, 200.0);
            ins_new.push((nt, turns[r[j]].1)); cur = nt; filled = 0; j += 1;
        }
        // the swings out between: the strongest seen in that gap, kept inside its middle; none seen → one in the middle
        let (a_idx, b_idx) = (turns[r[0]].0, turns[r[r.len() - 1]].0);
        let outs: Vec<(usize, f64)> = turns.iter().copied().filter(|x| x.1 < 0.0 && x.0 > a_idx && x.0 < b_idx).collect();
        let mut new_turns: Vec<(usize, f64)> = vec![];
        for w in ins_new.windows(2) {
            let (t0, t1) = (w[0].0, w[1].0);
            new_turns.push((t0.round() as usize, w[0].1));
            let o = outs.iter().filter(|x| (x.0 as f64) > t0 && (x.0 as f64) < t1).max_by(|x, y| x.1.abs().total_cmp(&y.1.abs()));
            let (ot, ov) = match o { Some(&(i, v)) => ((i as f64).clamp(t0 + 0.4 * (t1 - t0), t0 + 0.6 * (t1 - t0)), v), None => (0.5 * (t0 + t1), -0.8 * w[0].1.abs()) };
            new_turns.push((ot.round() as usize, ov));
        }
        let last = ins_new[ins_new.len() - 1];
        new_turns.push((last.0.round() as usize, last.1));
        done.push((a_idx, b_idx, new_turns));
    }
    if done.is_empty() { return 0; }
    let n_runs = done.len();
    let mut out: Vec<(usize, f64)> = turns.iter().copied().filter(|x| !done.iter().any(|d| x.0 >= d.0 && x.0 <= d.1)).collect();
    for d in done { out.extend(d.2); }
    out.sort_by_key(|x| x.0);
    out.dedup_by_key(|x| x.0);
    *turns = out;
    n_runs
}

/// For the window: "4 parts · the action from 3:12 · 312 moments" (or why it's thin).
pub fn describe(info: &GrindInfo) -> String {
    let mmss = |s: f64| format!("{}:{:02}", (s / 60.0) as i64, (s % 60.0) as i64);
    let first_action = info.parts.iter().find(|p| p.0 == "action" || p.0 == "finish").map(|p| p.1);
    let mut s = format!("{} part{}", info.parts.len(), if info.parts.len() == 1 { "" } else { "s" });
    if let Some(a) = first_action { s += &format!(" · the action from {}", mmss(a)); }
    s += &format!(" · {} moments", info.moments);
    if !info.has_motion { s += " · the picture isn't read yet (sound only)"; }
    if let Some(n) = info.nude_from { s += &format!(" · nudity from {}", mmss(n)); }
    if info.thrusts > 0 { s += &format!(" · follows the bodies: {} thrusts", info.thrusts); }
    if info.locked > 0 { s += &format!(" · {} swings locked to the music", info.locked); }
    if info.steady > 0 { s += &format!(" · a steady rhythm in {} stretch{}", info.steady, if info.steady == 1 { "" } else { "es" }); }
    if !info.scenes.is_empty() {
        let list: Vec<String> = info.scenes.iter().take(5).map(|(t, a)| format!("{a} {}", mmss(*t))).collect();
        s += &format!(" · scenes: {}{}", list.join(", "), if info.scenes.len() > 5 { " …" } else { "" });
    }
    if !info.reveals.is_empty() {
        let list: Vec<String> = info.reveals.iter().take(4).map(|&(t, pt)| format!("{pt} {}", mmss(t))).collect();
        s += &format!(" · {} reveal{}: {}{}", info.reveals.len(), if info.reveals.len() == 1 { "" } else { "s" }, list.join(", "), if info.reveals.len() > 4 { " …" } else { "" });
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    /// A made-up scene: 20 s talking (voice, no slaps), then 40 s of action (a slap every 0.6 s, voice), then quiet.
    fn scene() -> Envelope {
        let n = 7000usize;
        let mut bands = vec![vec![1e-7f32; n]; 7];
        for i in 0..n {
            let s = i as f64 / FPS;
            let voice = if s < 20.0 { 0.01 } else if s < 60.0 { 0.02 } else { 0.0005 };
            bands[3][i] += voice * (1.0 + (i as f32 * 0.07).sin() * 0.3) as f32 as f64 as f32;
            bands[4][i] += (voice * 0.6) as f32;
        }
        let mut t = 2000usize;
        while t < 6000 { for d in 0..4 { if t + d < n { bands[5][t + d] += 0.05; bands[6][t + d] += 0.04; } } t += 60; }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        Envelope { full, low: vec![], bands, ..Default::default() }
    }
    #[test]
    fn talking_is_calm_and_the_action_hits() {
        let env = scene();
        let p = AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, floor: 0.0, ..Default::default() };
        let (pts, info) = generate(&env, &p).expect("a script");
        assert!(info.moments >= 40, "the slaps are found: {}", info.moments);
        assert!(info.parts.iter().any(|x| x.0 == "talk" && x.2 >= 15.0), "the talking is found: {:?}", info.parts);
        assert!(info.parts.iter().any(|x| x.0 == "action" && x.1 < 25.0), "{:?}", info.parts);
        assert!(info.parts.iter().any(|x| matches!(x.0, "action" | "finish") && x.2 > 50.0), "{:?}", info.parts);
        let talk_max = pts.iter().filter(|x| x.0 > 2000.0 && x.0 < 18000.0).map(|x| x.1).fold(0.0, f64::max);
        let action_max = pts.iter().filter(|x| x.0 > 25000.0 && x.0 < 55000.0).map(|x| x.1).fold(0.0, f64::max);
        assert!(talk_max < 20.0 && action_max > 60.0, "talk {talk_max}, action {action_max}");
        let silent = pts.iter().filter(|x| x.0 > 25000.0 && x.0 < 55000.0 && x.1 <= 1.0).count();
        assert!(silent > 20, "real silence between the hits: {silent}");
    }
    /// dev check: STEAMY_SOUND=<video> STEAMY_SCRIPT=<its steamyscript> cargo test --lib grind_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn grind_real() {
        let (Ok(v), Ok(sp)) = (std::env::var("STEAMY_SOUND"), std::env::var("STEAMY_SCRIPT")) else { return };
        let j: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(sp).unwrap()).unwrap();
        let mut p: AutoParams = serde_json::from_value(j["metadata"]["steamytoy_auto"].clone()).unwrap();
        if let Ok(o) = std::env::var("STEAMY_OVERRIDE") {
            let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(o).unwrap()).unwrap();
            let mut cur = serde_json::to_value(&p).unwrap();
            for (k, x) in v.as_object().unwrap() { cur[k] = x.clone(); }
            p = serde_json::from_value(cur).unwrap();
            println!("override: ai_fps {} thrust {} from {}", p.ai_fps, p.thrust.len(), p.thrust_src);
        }
        if std::env::var("STEAMY_AI4").is_ok() { p.ai_seen = crate::pro::tests_ai4(&v); p.ai_fps = 4.0; println!("ai4: {}", p.ai_seen.iter().enumerate().map(|(i, s)| format!("{i}:{}", if s.is_empty() { "-" } else { s })).collect::<Vec<_>>().join(" ")); }
        let env = crate::decode::envelope(&v, |_| {}).unwrap();
        let (pts, info) = generate(&env, &p).unwrap();
        println!("{}", describe(&info));
        if let Ok(o) = std::env::var("STEAMY_PTS_OUT") { std::fs::write(o, serde_json::to_string(&pts).unwrap()).unwrap(); }
        let mean = pts.iter().map(|x| x.1).sum::<f64>() / pts.len() as f64;
        let hi: Vec<&(f64, f64)> = pts.iter().filter(|x| x.1 >= 40.0).collect();
        println!("FINGER points {} mean {:.1} high {} first-high {:?} span {:.0} ms", pts.len(), mean, hi.len(), hi.iter().take(4).map(|x| (x.0 as i64, x.1 as i64)).collect::<Vec<_>>(),
            pts.windows(2).filter(|w| w[0].1 < 30.0 && w[1].1 >= 40.0).map(|w| w[1].0 - w[0].0).sum::<f64>() / pts.windows(2).filter(|w| w[0].1 < 30.0 && w[1].1 >= 40.0).count().max(1) as f64);
        let secs = (pts.last().unwrap().0 / 1000.0) as usize + 1;
        let mut lv = vec![0.0f64; secs];
        for x in &pts { let s = (x.0 / 1000.0) as usize; if s < secs { lv[s] = lv[s].max(x.1); } }
        println!("{}", lv.iter().enumerate().map(|(i, l)| format!("{i}:{l:.0}")).collect::<Vec<_>>().join(" "));
    }
    #[test]
    fn a_reveal_hits_and_dressed_stays_calm() {
        // thrusts the whole time (1.5 a second from 22 s on); the AI sees breasts from 40 s (a one-off "penis" at 30 s is noise)
        let env = scene();
        let thrust: Vec<f64> = (0..1400).map(|k| { let s = k as f64 / 20.0; if s >= 22.0 { 0.06 * (2.0 * std::f64::consts::PI * 1.5 * s).sin() } else { 0.0 } }).collect();
        let ai_seen: Vec<String> = (0..70).map(|s| if s == 30 { "penis".into() } else if (40..60).contains(&s) { "breasts".into() } else { String::new() }).collect();
        let p = AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, floor: 0.0, thrust, ai_seen, ..Default::default() };
        let (pts, info) = generate(&env, &p).expect("a script");
        assert_eq!(info.reveals.len(), 1, "one reveal (the breasts), the one-off is noise: {:?}", info.reveals);
        assert!((info.reveals[0].0 - 40.0).abs() < 1.1, "{:?}", info.reveals);
        let max_in = |a: f64, b: f64| pts.iter().filter(|x| x.0 >= a && x.0 < b).map(|x| x.1).fold(0.0, f64::max);
        let dressed = max_in(30000.0, 38000.0);
        let reveal = max_in(40000.0, 41500.0);
        let shown = max_in(45000.0, 55000.0);
        // (1.2.0: a clear rhythm is felt while dressed too – but well under what a shown part gets)
        assert!(dressed < 70.0, "nothing shown: clearly softer: {dressed}");
        assert!(reveal > 95.0, "the reveal hits: {reveal}");
        assert!(shown > dressed + 15.0, "shown is stronger than dressed: {shown} vs {dressed}");
    }
    #[test]
    fn small_sways_count_after_big_moves() {
        // she walks into the frame (big moves, 0–8 s), then sways her hips gently (1.2 a second) to the end
        let env = scene();
        let thrust: Vec<f64> = (0..1400).map(|k| { let s = k as f64 / 20.0; let w = 2.0 * std::f64::consts::PI * s;
            if s < 8.0 { 0.4 * (w * 0.7).sin() } else if s >= 10.0 { 0.06 * (w * 1.2).sin() } else { 0.0 } }).collect();
        let ai_seen: Vec<String> = (0..70).map(|_| "ass".to_string()).collect();
        let p = AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, floor: 0.0, thrust, ai_seen, ..Default::default() };
        let (pts, info) = generate(&env, &p).expect("a script");
        assert!(info.thrusts >= 50, "the gentle sways are followed too: {}", info.thrusts);
        // a pulse on the sways, not a flat buzz
        let (lo, hi) = pts.iter().filter(|x| x.0 >= 30000.0 && x.0 < 40000.0).fold((100.0f64, 0.0f64), |(a, b), x| (a.min(x.1), b.max(x.1)));
        assert!(hi - lo > 25.0, "pulses on the sways: {lo}–{hi}");
    }
    #[test]
    fn swings_lock_onto_the_music_when_she_dances_to_it() {
        // 20 s of a kick on every beat at 120 BPM; she swings in once a beat, 70 ms after it, wobbling ±30 ms
        let n = 2000usize;
        let mut bands = vec![vec![0.002f32; n]; 7];
        let mut t = 3.0;
        while t < n as f64 { let i = t.round() as usize; for d in 0..10 { if i + d < n { let k = 0.08 * (-(d as f32) / 3.0).exp(); bands[0][i + d] += k; bands[1][i + d] += k * 0.7; } } t += 50.0; }
        let full: Vec<f32> = (0..n).map(|i| bands.iter().map(|b| b[i]).sum()).collect();
        let env = Envelope { full, low: vec![], bands, ..Default::default() };
        let swing = |shift: &dyn Fn(usize) -> f64| -> Vec<f64> {
            // 20 a second: a sine whose tops sit at beat k + shift(k)
            (0..400).map(|j| { let ms = j as f64 * 50.0; let k = ((ms - 30.0) / 500.0).round() as usize; let top = 30.0 + k as f64 * 500.0 + shift(k);
                0.08 * (std::f64::consts::PI * (ms - top) / 500.0).cos() }).collect()
        };
        let mk = |thrust: Vec<f64>, lock: bool| AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, freq_lo: 20.0, freq_hi: 200.0,
            thrust, beat_lock: lock, ai_seen: (0..20).map(|_| "breasts".to_string()).collect(), ..Default::default() };
        let wobble = |k: usize| 70.0 + [0.0, 25.0, -20.0, 10.0, -30.0, 15.0][k % 6];
        let (_, on) = generate(&env, &mk(swing(&wobble), true)).expect("a script");
        assert!(on.locked >= 20, "a dance on the beat locks: {} swings", on.locked);
        // swings that drift against the beat: nothing moves
        let drift = |k: usize| (k as f64 * 137.0) % 500.0 - 250.0;
        let (_, off) = generate(&env, &mk(swing(&drift), true)).expect("a script");
        assert_eq!(off.locked, 0, "a dance off the beat stays as tracked");
    }
    #[test]
    fn a_regular_swing_keeps_its_rhythm() {
        // swings in every 1 s (index 100 per s) with ±12 % jitter, one missing (at 5 s), one wobble 0.2 s after 7 s
        let mut turns: Vec<(usize, f64)> = vec![];
        let jit = [0, 9, -11, 6, -8, 0, 12, -7, 5, -10, 8, 0];
        for k in 0..12usize { if k == 5 { continue; } let t = (k as i64 * 100 + jit[k]) as usize + 50; turns.push((t, 0.1)); turns.push((t + 50, -0.1)); }
        turns.push((770, 0.08));
        turns.sort_by_key(|x| x.0);
        let amp = vec![0.1; 1400];
        assert_eq!(steady_rhythm(&mut turns, &amp, 0.02, &[]), 1);
        let ins: Vec<usize> = turns.iter().filter(|t| t.1 > 0.0).map(|t| t.0).collect();
        let gaps: Vec<f64> = ins.windows(2).map(|w| (w[1] - w[0]) as f64).collect();
        assert!(gaps.iter().all(|&g| (75.0..=125.0).contains(&g)), "even, with the missing one filled in and the wobble gone: {gaps:?}");
        assert!(ins.iter().any(|&t| (520..=580).contains(&t)), "the missing swing at 5 s is filled in: {ins:?}");
        // every swing out sits between two swings in
        let outs: Vec<usize> = turns.iter().filter(|t| t.1 < 0.0).map(|t| t.0).collect();
        assert!(ins.windows(2).all(|w| outs.iter().filter(|&&o| o > w[0] && o < w[1]).count() == 1), "{turns:?}");
    }

    #[test]
    fn uneven_swings_are_waves_not_blocks() {
        // 1.14.2, the movement of a real clip: a few slower swings in an even rhythm (real pushes at 3.17, 4.21 and 4.94 s)
        let thrust: Vec<f64> = vec![-0.122, -0.107, -0.069, 0.013, 0.107, 0.131, 0.116, 0.082, 0.034, -0.041, -0.113, -0.123, -0.107, -0.057, 0.034, 0.109, 0.118, 0.102, 0.07, 0.011, -0.065, -0.113, -0.116, -0.091, -0.036, 0.063, 0.116, 0.106, 0.085, 0.044, -0.019, -0.079, -0.11, -0.099, -0.068, 0.007, 0.095, 0.112, 0.097, 0.07, 0.023, -0.043, -0.107, -0.12, -0.113, -0.085, -0.026, 0.07, 0.135, 0.135, 0.124, 0.109, 0.077, 0.035, -0.016, -0.069, -0.117, -0.147, -0.158, -0.144, -0.108, -0.012, 0.114, 0.155, 0.154, 0.143, 0.121, 0.091, 0.055, 0.016, -0.019, 0.006, 0.015, 0.0, -0.047, -0.145, -0.203, -0.184, -0.151, -0.099, -0.022, 0.012, 0.047, 0.071, 0.081, 0.078, 0.062, 0.042, 0.025, 0.005, 0.0, -0.03, -0.063, -0.079, -0.079, -0.061, -0.034, 0.036, 0.063, 0.069, 0.056, 0.026, 0.003, -0.028, -0.065, -0.103, -0.128, -0.026, 0.096, 0.099, 0.101, 0.073, 0.041, 0.023, -0.005, -0.049, -0.086, -0.098, 0.052, 0.103, 0.11, 0.089, 0.047, 0.023, 0.002, -0.027, -0.062, -0.09, -0.097, 0.075, 0.104, 0.098, 0.071, 0.034, 0.013, -0.021, -0.062, -0.094, -0.119, -0.048, 0.065, 0.075, 0.082, 0.052, 0.016, -0.004, -0.034, -0.071, -0.1, -0.107, 0.04, 0.092, 0.097, 0.078, 0.034, 0.015, -0.001, -0.031, -0.061, -0.078, -0.079, 0.081, 0.094, 0.085, 0.059, -0.003, -0.009, -0.032, -0.061, -0.092, -0.106, -0.014, 0.107, 0.106, 0.093, 0.061, 0.019, -0.001, -0.037, -0.074, -0.109, -0.122, 0.023, 0.084, 0.086, 0.08, 0.034, 0.011, -0.017, -0.053, -0.087, -0.108, -0.114, 0.072, 0.102, 0.095, 0.078, 0.059, 0.049, 0.021, -0.017, -0.054, -0.078, -0.002, 0.131, 0.139, 0.135, 0.108, 0.096, 0.093];
        let n = thrust.len() * 5;
        let env = Envelope { full: vec![0.0; n], low: vec![0.0; n], bands: vec![vec![0.0; n]; 7], ..Default::default() };
        let p = AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, floor: 0.0, thrust, ai_seen: vec!["#sex+penis".into(); n / 100 + 1], ai_reveals: Some(vec![]), ..Default::default() };
        let (pts, _) = generate(&env, &p).expect("a script");
        for w in pts.windows(2) {
            assert!(!(w[1].0 - w[0].0 >= 70.0 && (w[1].1 - w[0].1).abs() < 0.5 && w[0].1 > 50.0), "a flat block at {} ms", w[0].0);
            assert!(!(w[1].0 - w[0].0 <= 35.0 && (w[1].1 - w[0].1).abs() > 45.0), "a jump at {} ms: {} to {}", w[0].0, w[0].1, w[1].1);
        }
        let at = |ms: f64| pts.iter().min_by(|a, b| (a.0 - ms).abs().total_cmp(&(b.0 - ms).abs())).unwrap().1;
        assert!(at(3170.0) > 50.0 && at(4210.0) > 50.0 && at(2900.0) < 35.0 && at(3810.0) < 35.0, "on the real pushes: {} {} {} {}", at(3170.0), at(4210.0), at(2900.0), at(3810.0));
    }
    #[test]
    fn a_faster_scene_gets_its_own_rhythm() {
        // 12 swings every 0.48 s, then 20 every 0.29 s (the same clip of time, no pause between)
        let (mut turns, mut t): (Vec<(usize, f64)>, f64) = (vec![], 20.0);
        for k in 0..32 { let g = if k < 12 { 48.0 } else { 29.0 }; turns.push((t.round() as usize, 0.1)); turns.push(((t + g / 2.0).round() as usize, -0.1)); t += g; }
        steady_rhythm(&mut turns, &vec![0.1; 1600], 0.02, &[]);
        let ins: Vec<usize> = turns.iter().filter(|t| t.1 > 0.0).map(|t| t.0).collect();
        let (slow, quick) = (ins.iter().filter(|&&x| x < 590).count(), ins.iter().filter(|&&x| x >= 590).count());
        assert!((11..=13).contains(&slow) && (18..=21).contains(&quick), "{slow} {quick} {ins:?}");
    }

    #[test]
    fn a_dance_hits_both_hips() {
        // 20 s, a steady side-to-side swing 1 a second, something shown – as a dance both turns pulse
        let env = scene();
        let thrust: Vec<f64> = (0..400).map(|k| 0.06 * (2.0 * std::f64::consts::PI * (k as f64 / 20.0)).sin()).collect();
        let base = AutoParams { engine: "grind".into(), toy: "vibrate".into(), depth: 1.0, floor: 0.0, thrust, ai_fps: 4.0, ..Default::default() };
        let plain = AutoParams { ai_seen: (0..20).map(|_| "breasts".to_string()).collect(), ..base.clone() };
        let dance = AutoParams { ai_seen: (0..20).map(|_| "breasts+#dance".to_string()).collect(), ..base };
        let (_, a) = generate(&env, &plain).unwrap();
        let (pd, b) = generate(&env, &dance).unwrap();
        assert!(a.thrusts >= 12, "{}", describe(&a));
        // the pulses: rises to 50+ from under 25
        let rises = |p: &[(f64, f64)]| p.windows(2).filter(|w| w[0].1 < 25.0 && w[1].1 >= 50.0).count();
        let (pa, _) = generate(&env, &plain).unwrap();
        assert!(rises(&pd) as f64 >= 1.7 * rises(&pa) as f64, "a dance pulses on both turns: {} vs {}
plain {:?}
dance {:?}", rises(&pd), rises(&pa), &pa[..40.min(pa.len())], &pd[..40.min(pd.len())]);
        assert_eq!(b.thrusts, a.thrusts);
    }

    #[test]
    fn the_stroker_follows_the_bodies() {
        // the bodies: 1.5 thrusts a second from 25 s to 55 s (in = +), still before
        let env = scene();
        let thrust: Vec<f64> = (0..1400).map(|k| { let s = k as f64 / 20.0; if (25.0..55.0).contains(&s) { 0.06 * (2.0 * std::f64::consts::PI * 1.5 * s).sin() } else { 0.0 } }).collect();
        let p = AutoParams { engine: "grind".into(), toy: "stroke".into(), depth: 1.0, floor: 0.0, thrust, ..Default::default() };
        let (pts, info) = generate(&env, &p).expect("a script");
        assert!(info.thrusts >= 35, "the thrusts are found: {}", info.thrusts);
        // every thrust in (sin = 1 at s = (k + 0.25) / 1.5) has a deep point within 60 ms
        let mut hit = 0;
        for k in 40..80 {
            let t = (k as f64 + 0.25) / 1.5 * 1000.0;
            if t < 26000.0 || t > 54000.0 { continue; }
            if pts.iter().any(|x| (x.0 - t).abs() <= 60.0 && x.1 <= 20.0) { hit += 1; }
        }
        assert!(hit >= 38, "the deep points sit on the thrusts: {hit}");
    }
}
