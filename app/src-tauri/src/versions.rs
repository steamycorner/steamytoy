//! 1.24.0 – how new a script is, apart from the program's version (user: "What if we instead not follow the program version but
//! rather have a script version for classic, pro and joi"). A number goes up only when the scripts themselves get better, so a
//! program update doesn't make every script look old. Since 1.109.0 only Beat's scripts for vibrators are made, so only they count.
//!
//! The rule: something here changes what Beat's scripts do → one more `Step`, with the program version it comes with and one
//! sentence for people. Nothing else has to be changed: the tile, the filter, "Update" and the note after an update read this.

use serde::Serialize;

#[derive(Serialize, Clone, Copy, Debug)]
pub struct Step {
    /// the program version it came with
    pub since: &'static str,
    /// one sentence: what got better ("" for the first)
    pub what: &'static str,
    /// (1.75.0) only a stroker's scripts changed: a vibrator's script isn't older for it
    pub strokers: bool,
    /// (1.199.0) a vibrator's and a stroker's scripts changed
    pub both: bool,
}
const fn s(since: &'static str, what: &'static str) -> Step { Step { since, what, strokers: false, both: false } }
const STROKES: Step = Step { since: "1.75.0", what: "Strokes on a stroker go all the way down and still turn on the beat", strokers: true, both: false };
const DROPS: Step = Step { since: "1.96.0", what: "You feel the drop: on a vibrator it's clearly stronger and longer than the part before it", strokers: false, both: false };
const HITS: Step = Step { since: "1.97.0", what: "On a vibrator you feel every beat by itself: each hit has a pause after it, and it goes quiet before the drop hits", strokers: false, both: false };
const LANDS: Step = Step { since: "1.97.2", what: "On a vibrator the big hit lands where the music really comes in, not on a lone boom before it", strokers: false, both: false };
const SONGS: Step = Step { since: "1.100.0", what: "On a vibrator the drop starts where the music jumps, what comes before it builds up, and each hit is as strong as the song's own beat there", strokers: false, both: false };
const ONTIME: Step = Step { since: "1.100.1", what: "On a vibrator each hit lands on the beat you hear, not a moment after it", strokers: false, both: false };
const TUNES: Step = Step { since: "1.102.0", what: "On a vibrator parts without a beat are single hits, not a buzz", strokers: false, both: false };
const STORY: Step = Step { since: "1.103.0", what: "On a vibrator the script tells the song's story: the tease is lighter, the real action hits, it cools down with the song and ends with the biggest part", strokers: false, both: false };
const CLIMB: Step = Step { since: "1.103.1", what: "On a vibrator build-ups climb, also where only the bass goes away before a drop", strokers: false, both: false };
const SLAM: Step = Step { since: "1.103.2", what: "On a vibrator a drop is at full strength from its first beat, a pause right after it is a pause, and even kicks feel even", strokers: false, both: false };
const SLIDE: Step = Step { since: "1.103.3", what: "On a vibrator the hits fall with the bass where one long note slides down, then it's back", strokers: false, both: false };
const PATTERN: Step = Step { since: "1.104.0", what: "On a vibrator every part has its own pattern: long hits in long drops, slow ones where it's calm, the song's own rhythm where it has one", strokers: false, both: false };
const EYES: Step = Step { since: "1.105.0", what: "On a vibrator Beat watches the video: it teases while everything is covered, hits when something shows, and has six moves instead of one", strokers: false, both: false };
const LOOK: Step = Step { since: "1.106.0", what: "On a vibrator Beat sees more: what bounces, how near the camera is, how much it teases, and the hottest moment of the video", strokers: false, both: false };
const OWN: Step = Step { since: "1.107.0", what: "On a vibrator every picture has its own feel, as long as it's in view, on the song's own hits", strokers: false, both: false };
const PEAKS: Step = Step { since: "1.110.0", what: "On a vibrator the first bare boobs, ass or pussy hit hard, the end of a video is the strongest part, and every hit is a bit stronger", strokers: false, both: false };
const SPIKES: Step = Step { since: "1.111.0", what: "On a vibrator bare boobs, an ass or a pussy get a full hit every time they come into view", strokers: false, both: false };
const SOFTEN: Step = Step { since: "1.143.0", what: "On a vibrator a calm picture makes a hit softer, but never less than half of what the music gives", strokers: false, both: false };
const EVERY: Step = Step { since: "1.141.0", what: "On a vibrator grooves and build-ups hit on every beat, like handmade PMV scripts", strokers: false, both: false };
const CUTS: Step = Step { since: "1.112.0", what: "On a vibrator a cut on the beat is an accent, fast cuts and hard action hit harder, slow motion rings out", strokers: false, both: false };
const ONBEAT: Step = Step { since: "1.111.1", what: "On a vibrator the hit for bare boobs, an ass or a pussy lands on the beat where it shows, without a quiet beat before", strokers: false, both: false };
const BUSY: Step = Step { since: "1.147.0", what: "On a vibrator a drop speeds up with the song: small hits between the beats, and big and small hits in every bar", strokers: false, both: false };
const BASS: Step = Step { since: "1.147.1", what: "On a vibrator a drop goes twice a beat only where the bass does, and every hit keeps its full length", strokers: false, both: false };
const CRISP: Step = Step { since: "1.148.0", what: "On a vibrator every hit is a crisp block like Hero's, as thick as you set it", strokers: false, both: false };
const SHAPED: Step = Step { since: "1.149.0", what: "On a vibrator each hit has a shape you pick; the default is a hit that fades out", strokers: false, both: false };
const KNOBS: Step = Step { since: "1.150.0", what: "Break strength sets how strong a break's soft waves are, and cut accents stand out in drops too", strokers: false, both: false };
const FRAMES: Step = Step { since: "1.151.0", what: "It looks at every frame of the video, so it catches quick cuts it missed before", strokers: false, both: false };
const REVEALS: Step = Step { since: "1.198.1", what: "The strong hit for a reveal comes when it really shows, on the nearest beat", strokers: false, both: false };
const DEEP: Step = Step { since: "1.198.2", what: "On a stroker every hit is one stroke all the way in, on the same hits as a vibrator's", strokers: true, both: false };
const ONCUT: Step = Step { since: "1.199.0", what: "The strong hits land right on the cuts you see, and the softer cuts count too", strokers: false, both: true };
const EVERYCUT: Step = Step { since: "1.207.0", what: "You feel every cut, fast cuts are fast hits, the beats stay in time, and the end follows the song", strokers: false, both: true };
const ROLLS: Step = Step { since: "1.209.0", what: "Sounds that get faster and faster before a drop are hits that get faster and faster, and a drop stays strong when the video shows little", strokers: false, both: true };
const BESIDE: Step = Step { since: "1.209.1", what: "It keeps the beat when a song changes its tempo, and you feel a bass that plays beside the beat", strokers: false, both: true };
const LETGO: Step = Step { since: "1.210.0", what: "A hit lets go when its sound does, so you feel the pause after it", strokers: false, both: false };
const REALROLLS: Step = Step { since: "1.211.0", what: "A roll in the music is a roll on the toy: hit by hit, exactly as long as you hear it", strokers: false, both: true };
const ROLLEARS: Step = Step { since: "1.212.0", what: "Rolls are found by a new part that listens for nothing else: slow, faster, faster, drop, at the speed you hear", strokers: false, both: true };
const RUNUP: Step = Step { since: "1.151.4", what: "On a vibrator a drop waits for its real beat when the bass runs up to it", strokers: false, both: false };
const LADDER: Step = Step { since: "1.108.0", what: "On a vibrator the beat stays the song's and only its strength goes with the picture, in big steps. No long blocks any more", strokers: false, both: false };

/// version 1 is the first line, 2 the second …
pub const CLASSIC: &[Step] = &[
    s("0.0.0", ""),
    s("1.15.1", "Bass hits are clearly stronger than the rest"),
    s("1.54.0", "It hears the beat in soft songs too and keeps up when the tempo changes"),
    STROKES,
    DROPS,
    HITS,
    LANDS,
    SONGS,
    ONTIME,
    TUNES,
    STORY,
    CLIMB,
    SLAM,
    SLIDE,
    PATTERN,
    EYES,
    LOOK,
    OWN,
    LADDER,
    PEAKS,
    SPIKES,
    ONBEAT,
    CUTS,
    EVERY,
    SOFTEN,
    BUSY,
    BASS,
    CRISP,
    SHAPED,
    KNOBS,
    FRAMES,
    RUNUP,
    REVEALS,
    DEEP,
    ONCUT,
    EVERYCUT,
    ROLLS,
    BESIDE,
    LETGO,
    REALROLLS,
    ROLLEARS,
];
/// (1.121.0, feedback 005 point 05, the user: "the hero script version number is missing") Hero's own versions; before 1.121.0 every
/// steamyheroscript was written as version 1
pub const HERO: &[Step] = &[
    s("1.115.0", ""),
    s("1.116.3", "Every beat where a dot really fills the ring, read frame by frame"),
    s("1.117.0", "A dot for every spot when the bar moves, and no beats where there is no bar"),
    s("1.119.0", "It follows the dots along their way into the ring, so cuts and flashes can't fool it"),
    s("1.120.0", "Hit shapes, and close hits stay apart"),
    s("1.121.0", "Every hit keeps its thickness; hits that would touch melt into one"),
    s("1.128.0", "A few lone bursts in a quiet stretch are no rhythm: the toy rests there"),
    s("1.144.0", "It learns what this video's dots look like: fewer made-up hits, fewer missed ones"),
    s("1.150.5", "Bars that move in small jumps are read in full, and slow beats in calm parts stay"),
    s("1.151.0", "It finds every dot of the bar first, whatever it looks like, and hits each one at its middle"),
    s("1.160.1", "Slow dots between fast ones are no longer missed"),
    s("1.192.1", "On a stroker every hit ends all the way down, close ones with shorter strokes"),
    s("1.193.0", "The last hit before a pause is as full as the others"),
    s("1.213.1", "It keeps following the dots where the picture behind a see-through bar moves a lot"),
];
/// (1.178.0, the user: "having the version always visible") Fix's own versions. They never count as old: a Fix is made from a funscript
pub const FIX: &[Step] = &[
    s("1.25.0", ""),
    s("1.76.0", "Each kind of stroke has its own feel on a vibrator"),
    s("1.125.0", "It fits a stroker's funscript to your stroker too"),
    s("1.168.0", "A vibrator's funscript becomes real strokes"),
    s("1.198.2", "On a stroker every one of these strokes goes all the way in"),
    s("1.201.0", "It goes only by the funscript, never by the music"),
    s("1.202.0", "Every stroke in is a strong hit again, and it lets go in between"),
];
/// Pro's scripts and the steamyjoiscripts aren't made any more (1.109.0): they never count as old, like the ones for strokers
pub const REST: &[Step] = &[s("0.0.0", "")];

pub fn steps(way: &str) -> &'static [Step] { match way { "classic" => CLASSIC, "hero" => HERO, "fix" => FIX, _ => REST } }
pub fn newest(way: &str) -> u32 { steps(way).len() as u32 }

fn num(v: &str) -> [u32; 3] {
    let mut o = [0; 3];
    for (i, x) in v.split(['.', '-']).take(3).enumerate() { o[i] = x.parse().unwrap_or(0); }
    o
}
/// The script version a program version made ("old" or "": before they said it → 1). Only for scripts without a number of their own.
pub fn of_program(way: &str, program: &str) -> u32 {
    steps(way).iter().rposition(|x| num(x.since) <= num(program)).unwrap_or(0) as u32 + 1
}
/// (1.178.0) A script's version from its whole file: Fix's says who wrote it ("vibrate+fix:4"; None: from before it did), the others `of_meta`
pub fn of_file(v: &serde_json::Value) -> Option<String> {
    let c = &v["metadata"]["steamyfix"];
    if !c.is_object() { return of_meta(&v["metadata"]); }
    let by = c["by"].as_str().or_else(|| v["steamy"]["by"].as_str())?.strip_prefix("steamytoy ")?;
    Some(format!("{}+fix:{}", if c["to"] == "stroke" { "stroke" } else { "vibrate" }, of_program("fix", by)))
}
/// A script's version from its file: "vibrate+pro:6", with "!" at the end for one written by hand. None: not a steamyscript, or one
/// of steamygrind's (they aren't made any more).
pub fn of_meta(m: &serde_json::Value) -> Option<String> {
    let (a, c) = (&m["steamytoy_auto"], &m["steamytoy_id"]);
    if !a.is_object() || a["engine"] == "grind" { return None; }
    let way = if a["joi"].is_object() { "joi" } else if a["engine"] == "gen" { "pro" } else if a["bar"].is_object() { "hero" } else { "classic" };
    let toy = match a["toy"].as_str() { Some("vibrate") => "vibrate", Some("stroke") => "stroke", _ => "any" };
    let prog = |x: &serde_json::Value| x.as_str().and_then(|s| s.strip_prefix("steamytoy ")).unwrap_or("").to_string();
    // (1.178.0: Hero's was read as Beat's, so its version never showed; a stroker's says its real one, only a vibrator's Beat counts as old)
    let v = if way == "pro" || way == "joi" { newest(way) } else {
        let mut v = c["version"].as_u64().filter(|n| *n > 0).map(|n| n as u32).unwrap_or_else(|| of_program(way, &prog(&c["by"]))).clamp(1, newest(way));
        // (1.75.0) steps that only changed a stroker's scripts don't make a vibrator's old
        while way == "classic" && toy != "stroke" && CLASSIC.get(v as usize).is_some_and(|x| x.strokers) { v += 1; }
        v
    };
    let hand = a["handmade"].as_str().is_some_and(|h| !h.is_empty());
    Some(format!("{}:{}{}", crate::autoscript::slot_for(toy, way), v, if hand { "!" } else { "" }))
}

/// The table for the window
pub fn table() -> serde_json::Value { serde_json::json!({ "classic": CLASSIC, "hero": HERO, "fix": FIX, "pro": REST, "joi": REST }) }

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn old_scripts_get_the_number_of_their_program() {
        assert_eq!([of_program("classic", "old"), of_program("classic", ""), of_program("classic", "1.15.0"), of_program("classic", "1.17.0")], [1, 1, 1, 2]);
        assert_eq!(of_program("classic", "99.0.0"), newest("classic"));
    }
    #[test]
    fn a_files_version() {
        let f = |by: &str, auto: serde_json::Value, more: serde_json::Value| { let mut c = more; c["by"] = json!(by); of_meta(&json!({ "steamytoy_auto": auto, "steamytoy_id": c })) };
        assert_eq!(f("steamytoy 1.23.0", json!({"engine":"","toy":"vibrate","handmade":"me"}), json!({})).as_deref(), Some("vibrate:2!"));
        assert_eq!(f("steamytoy 1.74.0", json!({"engine":"","toy":"vibrate"}), json!({"version":3})).as_deref(), Some("vibrate:4"), "1.75.0 only changed strokers' scripts");
        assert_eq!(f("steamytoy 1.95.2", json!({"engine":"","toy":"vibrate"}), json!({"version":4})).as_deref(), Some("vibrate:4"));
        assert_eq!(of_meta(&json!({"steamytoy_auto": {}})).as_deref(), Some("any:1"), "no card at all");
        assert_eq!(of_meta(&json!({"creator": "somebody"})), None);
        // the ones that aren't made any more never count as old
        assert_eq!(f("steamytoy 1.17.0", json!({"engine":"gen","toy":"vibrate"}), json!({"version":5})).as_deref(), Some("vibrate+pro:1"));
        assert_eq!(f("steamytoy 1.19.0", json!({"engine":"gen","toy":"vibrate","joi":{}}), json!({})).as_deref(), Some("vibrate+joi:1"));
        assert_eq!(f("steamytoy 1.74.0", json!({"engine":"","toy":"stroke"}), json!({"version":3})).as_deref(), Some("stroke:3"), "a stroker's says its own");
        assert_eq!(f("steamytoy 1.177.0", json!({"engine":"","toy":"vibrate","bar":{}}), json!({"version":9})).as_deref(), Some("vibrate+hero:9"), "Hero counts its own versions");
        let fix = |c: serde_json::Value, by: serde_json::Value| of_file(&json!({ "metadata": { "steamyfix": c }, "steamy": { "by": by } }));
        assert_eq!(fix(json!({"to":"stroke"}), json!("steamytoy 1.170.0")).as_deref(), Some("stroke+fix:4"));
        assert_eq!(fix(json!({"to":"vibrate","by":"steamytoy 1.130.0"}), json!(null)).as_deref(), Some("vibrate+fix:3"));
        assert_eq!(fix(json!({"to":"vibrate"}), json!(null)), None, "from before it said who wrote it");
        assert_eq!(of_meta(&json!({"steamytoy_auto": {"engine":"grind"}})), None);
    }
    /// (1.199.0, TODO 302) a step for both toys makes both old; one only for strokers never a vibrator's
    #[test]
    fn a_step_for_both_toys() {
        let at = |since: &str| CLASSIC.iter().position(|x| x.since == since).unwrap() as u32 + 1;
        let v = |toy: &str| of_meta(&json!({ "steamytoy_auto": {"engine":"","toy":toy}, "steamytoy_id": {"by":"steamytoy 1.198.2","version":at("1.198.2")} })).unwrap();
        assert_eq!([v("vibrate"), v("stroke")], [format!("vibrate:{}", at("1.198.2")), format!("stroke:{}", at("1.198.2"))]);
        assert!(at("1.198.2") < at("1.199.0") && CLASSIC[at("1.199.0") as usize - 1].both && !CLASSIC[at("1.199.0") as usize - 1].strokers);
        assert!(CLASSIC.iter().all(|x| !(x.both && x.strokers)));
    }
    #[test]
    fn the_steps_are_in_order() {
        for w in ["classic", "hero", "fix", "pro"] {
            assert!(steps(w).windows(2).all(|p| num(p[0].since) < num(p[1].since)), "{w}");
            assert!(steps(w).iter().skip(1).all(|x| !x.what.is_empty() && !x.what.contains("AI model")), "{w}: one sentence each");
        }
    }
}
