//! steamygen Pro, 1.16.0 – who turns you on (Road No114). The one list of how much a body part counts, and which of them count for you.
//! The AI always sees everything and the movement is always followed; this only decides what may make a script stronger.
//! It comes from the settings when a script is made and is never written into one (people share those).
//! With the standard choice (everyone) `View` changes nothing, so those scripts stay what they were.

use crate::autoscript::AutoParams;
use std::borrow::Cow;

/// how much a part counts (the window's copy: `PART_W` in gen-pro.js)
pub const PARTS: [(&str, f64); 6] = [("vagina", 1.0), ("penis", 1.0), ("anus", 0.9), ("ass", 0.75), ("breasts", 0.65), ("chest", 0.65)];
pub fn weight(part: &str) -> f64 { PARTS.iter().find(|x| x.0 == part).map(|x| x.1).unwrap_or(0.0) }

/// added to what the AI saw when a part that doesn't count was taken out: a sex act (strong by itself) …
pub const ACT: &str = "!act";
/// … or only someone who doesn't turn you on (it plays on calmly, never silent)
pub const CALM: &str = "!calm";

/// which parts make it stronger ("ass" stands for the anus too; "chest" = a man's, only known since 1.16.0)
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Taste { pub vagina: bool, pub breasts: bool, pub penis: bool, pub chest: bool, pub ass: bool }
pub const EVERYONE: Taste = Taste { vagina: true, breasts: true, penis: true, chest: false, ass: true };

impl Taste {
    /// the settings' list; None = never asked or skipped
    pub fn from(list: Option<&[String]>) -> Taste {
        let Some(l) = list else { return EVERYONE };
        let on = |p: &str| l.iter().any(|x| x == p);
        Taste { vagina: on("vagina"), breasts: on("breasts"), penis: on("penis"), chest: on("chest"), ass: on("ass") }
    }
    fn on(&self, part: &str) -> bool {
        match part { "vagina" => self.vagina, "breasts" => self.breasts, "penis" => self.penis, "chest" => self.chest, "ass" | "anus" => self.ass, _ => true }
    }
    fn women(&self) -> bool { (self.vagina || self.breasts) && !self.penis && !self.chest }
    fn men(&self) -> bool { (self.penis || self.chest) && !self.vagina && !self.breasts }
}

#[cfg(not(test))]
static NOW: std::sync::RwLock<Taste> = std::sync::RwLock::new(EVERYONE);
#[cfg(not(test))]
pub fn set(list: Option<&[String]>) { *NOW.write().unwrap() = Taste::from(list); }
#[cfg(not(test))]
pub fn now() -> Taste { *NOW.read().unwrap() }
// (the tests run next to each other: each has its own)
#[cfg(test)]
thread_local! { static NOW: std::cell::Cell<Taste> = const { std::cell::Cell::new(EVERYONE) }; }
#[cfg(test)]
pub fn set(list: Option<&[String]>) { NOW.with(|n| n.set(Taste::from(list))); }
#[cfg(test)]
pub fn now() -> Taste { NOW.with(|n| n.get()) }

fn has(tokens: &str, q: &str) -> bool { tokens.split('+').any(|x| x == q) }
/// two people at it (alone it's "solo")
fn pair(act: &str) -> bool { matches!(act, "sex" | "oral" | "hand" | "ride" | "doggy" | "missionary" | "finish") }

/// one video through your eyes
pub struct View { t: Taste, /// the only body in this video is the other sex's: its ass doesn't count either
    other: bool,
    /// the bodies' thrusts in (ms)
    ins: Vec<f64> }

impl View {
    pub fn of(p: &AutoParams) -> View {
        let t = now();
        let any = |q: &str| p.ai_seen.iter().any(|s| has(s, q)) || p.ai_clips.iter().any(|c| has(&c.2, q));
        // (a penis and an ass, and nothing else, is mostly a man behind a woman: only when nobody has sex there it's his)
        let acts = || p.ai_seen.iter().map(|s| s.as_str()).chain(p.ai_clips.iter().map(|c| c.2.as_str())).any(|s| s.split('+').any(|q| q.strip_prefix('#').is_some_and(pair)));
        let other = if t.men() { (any("vagina") || any("breasts")) && !any("penis") && !any("chest") }
            else if t.women() { (any("penis") || any("chest")) && !any("vagina") && !any("breasts") && !acts() } else { false };
        let ins = if t == EVERYONE { vec![] } else { crate::picture::body_turns(&p.thrust).into_iter().filter(|x| x.1 > 0.0).map(|x| x.0).collect() };
        View { t, other, ins }
    }

    /// what the AI saw from a to b (ms: a second or a clip), with only what counts for you
    pub fn see<'a>(&self, tokens: &'a str, a: f64, b: f64) -> Cow<'a, str> {
        let t = &self.t;
        if *t == EVERYONE {
            if !has(tokens, "chest") { return Cow::Borrowed(tokens); }
            return Cow::Owned(tokens.split('+').filter(|q| *q != "chest").collect::<Vec<_>>().join("+"));
        }
        let act = tokens.split('+').find_map(|q| q.strip_prefix('#')).unwrap_or("");
        let (her, him) = (has(tokens, "vagina") || has(tokens, "breasts"), has(tokens, "penis") || has(tokens, "chest"));
        // whose ass is it? the other sex's, when only that one is in the picture
        let no_ass = self.other || (t.men() && her && !him) || (t.women() && him && !her && !pair(act));
        let (mut out, mut kept, mut gone, mut chest) = (vec![], false, false, false);
        for q in tokens.split('+').filter(|q| !q.is_empty()) {
            if weight(q) > 0.0 {
                if t.on(q) && !(no_ass && matches!(q, "ass" | "anus")) { kept = true; } else { if q == "chest" { chest = true; } else { gone = true; } continue; }
            }
            if q == "~lingerie" && t.men() { continue; }
            out.push(q);
        }
        // naked, but only someone who doesn't count is
        if (gone || chest) && !kept { out.retain(|q| !matches!(*q, "~nude" | "~topless")); }
        // (not every handjob gets its name from the AI, and smaller cards have no scene words at all: a steady movement with a penis
        // in the picture is one, unless the AI says he's alone)
        let at_it = || act.is_empty() && has(tokens, "penis") && self.ins.iter().filter(|x| **x >= a - 1000.0 && **x < b + 1000.0).count() >= 3;
        if gone && (pair(act) || at_it()) { out.push(ACT); } else if gone && !kept { out.push(CALM); }
        Cow::Owned(out.join("+"))
    }

    /// does this part's reveal count? (`tokens`: what the AI saw in that second)
    pub fn reveal(&self, part: &str, tokens: &str) -> bool {   // (the movement doesn't matter here)
        if weight(part) == 0.0 { return true; }
        if tokens.split('+').any(|q| q == part) { return has(&self.see(tokens, 0.0, 0.0), part); }
        self.t.on(part) && !(self.other && matches!(part, "ass" | "anus"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn l(x: &[&str]) -> Vec<String> { x.iter().map(|s| s.to_string()).collect() }
    const W: [&str; 3] = ["vagina", "breasts", "ass"];
    const M: [&str; 3] = ["penis", "chest", "ass"];
    fn see(who: Option<&[&str]>, s: &str) -> String {
        set(who.map(l).as_deref());
        let p = AutoParams { ai_seen: vec![s.into(), "penis+vagina+breasts".into()], ..Default::default() };
        let r = View::of(&p).see(s, 0.0, 1000.0).into_owned(); set(None); r
    }
    #[test]
    fn only_what_counts_for_you() {
        for s in ["", "penis+#oral+~nude", "ass+breasts+@front", "~lingerie+#dance"] { assert_eq!(see(None, s), s, "everyone: nothing changes"); }
        assert_eq!(see(None, "chest+~topless"), "~topless");
        // a blowjob stays strong by itself, the penis is gone
        assert_eq!(see(Some(&W), "penis+#oral"), "#oral+!act");
        assert_eq!(see(Some(&W), "breasts+penis+#hand"), "breasts+#hand+!act");
        // only he is there: calm
        assert_eq!(see(Some(&W), "penis+#solo+~nude"), "#solo+!calm");
        assert_eq!(see(Some(&M), "breasts+vagina+#solo+~nude"), "#solo+!calm");
        assert_eq!(see(Some(&M), "breasts+ass+#dance+~topless"), "#dance+!calm", "her ass isn't his");
        assert_eq!(see(Some(&M), "~lingerie"), "");
        assert_eq!(see(Some(&M), "penis+vagina+#sex"), "penis+#sex+!act");
        // a man behind a woman: the ass counts for both
        assert_eq!(see(Some(&W), "ass+penis+#doggy"), "ass+#doggy+!act");
        assert_eq!(see(Some(&M), "ass+penis+#doggy"), "ass+penis+#doggy");
        // a handjob the AI had no word for: a penis and a steady movement
        set(Some(&l(&W)));
        let p = AutoParams { ai_seen: vec!["penis".into(); 10], thrust: (0..200).map(|k| if k < 100 { 0.1 * (k as f64 * 0.6).sin() } else { 0.0 }).collect(), ..Default::default() };
        let v = View::of(&p); set(None);
        assert_eq!((v.see("penis", 2000.0, 3000.0), v.see("penis", 8000.0, 9000.0), v.see("penis+#solo", 2000.0, 3000.0)), ("!act".into(), "!calm".into(), "#solo+!calm".into()));
        // nobody to take out: as it was
        assert_eq!(see(Some(&W), "~nude+#solo"), "~nude+#solo");
    }
    #[test]
    fn the_moves_stay_and_the_strength_follows_the_choice() {
        // 40 s of steady thrusting: 0–20 s a blowjob, 20–40 s a man alone
        let thrust: Vec<f64> = (0..800).map(|k| 0.1 * (2.0 * std::f64::consts::PI * 1.5 * k as f64 / 20.0).sin()).collect();
        let ai_seen: Vec<String> = (0..40).map(|s| if s < 20 { "penis+#oral".into() } else { "penis+#solo".into() }).collect();
        let n = 4000;
        let env = crate::autoscript::Envelope { full: vec![0.01; n], low: vec![0.01; n], bands: vec![vec![0.01; n]; 7], ..Default::default() };
        for toy in ["vibrate", "stroke"] {
            let run = |who: Option<&[&str]>| {
                set(who.map(l).as_deref());
                let p = AutoParams { engine: "gen".into(), toy: toy.into(), depth: 1.0, floor: 0.0, thrust: thrust.clone(), ai_seen: ai_seen.clone(), cuts: vec![20000.0], cuts_done: true, ai_reveals: Some(vec![(21000.0, "penis".into(), 21000.0, 1.0)]), gen_balance: 1.0, ..Default::default() };
                let r = crate::steamygen::generate(&env, &p).0; set(None); r
            };
            let (all, men, women) = (run(None), run(Some(&M)), run(Some(&W)));
            assert_eq!(all, men, "{toy}: nobody else is in it");
            let range = |v: &[(f64, f64)], a: f64, b: f64| v.iter().filter(|x| x.0 >= a && x.0 < b).fold((100.0f64, 0.0f64), |m, x| (m.0.min(x.1), m.1.max(x.1)));
            let size = |v: &[(f64, f64)], a: f64, b: f64| { let r = range(v, a, b); r.1 - r.0 };
            assert!(size(&women, 4000.0, 18000.0) >= 0.8 * size(&all, 4000.0, 18000.0), "{toy}: the blowjob stays strong {} {}", size(&women, 4000.0, 18000.0), size(&all, 4000.0, 18000.0));
            let (w, a) = (size(&women, 26000.0, 38000.0), size(&all, 26000.0, 38000.0));
            assert!(w < 0.85 * a && w > 0.3 * a, "{toy}: calmer, never silent: {w} {a}");
            // the turns stay where they are
            let tops = |v: &[(f64, f64)]| -> Vec<f64> { (1..v.len() - 1).filter(|&i| v[i].0 > 26000.0 && v[i].0 < 38000.0 && v[i].1 > v[i - 1].1 && v[i].1 >= v[i + 1].1).map(|i| v[i].0).collect() };
            let (x, y) = (tops(&all), tops(&women));
            assert!(x.len() > 10 && x.iter().filter(|t| y.iter().any(|u| (u - **t).abs() <= 60.0)).count() as f64 >= 0.9 * x.len() as f64, "{toy}: {x:?} {y:?}");
        }
    }
}
