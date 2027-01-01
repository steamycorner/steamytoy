//! (1.127.0, TODO 140) .steamyscript – steamytoy's own script file, and the one place that knows both endings.
//!
//! A steamyscript IS a funscript on the inside: the same top-level `actions` (the dots the toy plays), the same
//! `metadata` (the recipe `steamytoy_auto`, the card `steamytoy_id`, the song's parts as `chapters`), plus one extra
//! part `steamy` that other players never see:
//!   { format: "steamyscript", v: 1, toy: "vibe" | "stroke", way: "beat" | "hero" | "fix" | "edit" | "fun",
//!     hits: [{at, len, str, base, shape}], parts: [{kind, from, to}], made: [[at, pos] …] (the made one, after an edit),
//!     motors: { vib2 | pump | twist …: [[at, pos] …] }, safety: { fastest, low, high }, from: "funscript" (opened one),
//!     (1.130.0) beat: { bpm, beats, downs } (TODO 180), hits[].why: beat · drop · action · hand + mix: { music, action }
//!     (181), print: { len, size, sound, fine } – the video's fingerprint, no names (182; fine = ten steps a second, 183) }
//! The name says what it is (1.213.0, TODO 341, the user on "CLIP (2)": "a horrible way of naming a new version"):
//! `CLIP - Beat v41 - vibrator.steamyscript`, with ` - slow one` for one with a name of its own and ` - take 2` for a second one of the
//! same version. Names are made (`script_stem`, `new_name`) and read (`split_name`) only here. steamytoy itself never goes by the name: what
//! a script is, and whose, stands inside. Before 1.213.0: `CLIP.steamyscript`, `CLIP (2).steamyscript`, they are read for good.
//! There and back (the user: "so people can use them in other software or upload them as funscripts"): `to_funscript`
//! makes plain dots, `check_plain` refuses anything a strict player could trip over, `same_feel` compares what the toy
//! would get from both, every 10 ms.
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub const EXT: &str = "steamyscript";
pub const FUN: &str = "funscript";

/// funscript or steamyscript
pub fn is_script(p: &Path) -> bool {
    p.extension().and_then(|x| x.to_str()).is_some_and(|x| x.eq_ignore_ascii_case(FUN) || x.eq_ignore_ascii_case(EXT))
}
pub fn is_steamy(p: &Path) -> bool { p.extension().and_then(|x| x.to_str()).is_some_and(|x| x.eq_ignore_ascii_case(EXT)) }
/// the same, for a name or path as text
pub fn is_script_name(s: &str) -> bool { let l = s.to_lowercase(); l.ends_with(".funscript") || l.ends_with(".steamyscript") }
pub fn is_steamy_name(s: &str) -> bool { s.to_lowercase().ends_with(".steamyscript") }
/// "Clip steamybeatscript vibe.funscript" → "Clip steamybeatscript vibe"; "Clip (2).steamyscript" → "Clip (2)"
pub fn strip_ext(name: &str) -> &str {
    let l = name.to_lowercase();
    for e in [".funscript", ".steamyscript"] {
        if l.ends_with(e) && name.is_char_boundary(name.len() - e.len()) { return &name[..name.len() - e.len()]; }
    }
    name
}
/// what stands in a script's name after its clip's
#[derive(Debug, Clone, PartialEq)]
pub struct Said<'a> { pub clip: &'a str, pub way: &'static str, pub version: Option<u32>, pub toy: &'static str, pub own: &'a str }
const WAYS: [(&str, &str); 7] = [("classic", "Beat"), ("beat", "Beat"), ("hero", "Hero"), ("fix", "Fix"), ("pro", "Pro"), ("joi", "JOI"), ("fun", "steamyscript")];
/// "Beat" · "Hero" · "Fix" …, "steamyscript" for one that isn't steamytoy's work
pub fn way_name(way: &str) -> &'static str { WAYS.iter().find(|w| w.0 == way).map_or("steamyscript", |w| w.1) }
pub fn toy_name(toy: &str) -> &'static str { if toy == "stroke" { "stroker" } else { "vibrator" } }
/// "Beat v41 - vibrator - slow one": what comes after the clip's name (version 0 = not known)
fn tail_for(way: &str, version: u32, toy: &str, own: &str) -> String {
    let v = if version > 0 { format!(" v{version}") } else { String::new() };
    let own = name_safe(own);
    format!("{}{v} - {}{}", way_name(way), toy_name(toy), if own.is_empty() { String::new() } else { format!(" - {own}") })
}
/// a name of your own as part of a file name
fn name_safe(n: &str) -> String {
    let s: String = n.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { ' ' } else { c }).collect();
    s.split_whitespace().collect::<Vec<_>>().join(" ").trim_end_matches(['.', ' ']).chars().take(40).collect::<String>().trim_end().to_string()
}
pub fn script_stem(clip: &str, way: &str, version: u32, toy: &str, own: &str) -> String { format!("{clip} - {}", tail_for(way, version, toy, own)) }
/// The other way round: "CLIP - Beat v41 - vibrator - slow one" → its parts. None: a name of another kind. The last such part counts, so a
/// clip that is itself called "Song - Beat v2 - vibrator" keeps its name
pub fn split_name(stem: &str) -> Option<Said<'_>> {
    let mut end = stem.len();
    while let Some(i) = stem[..end].rfind(" - ") {
        end = i;
        let rest = &stem[i + 3..];
        let Some((a, b)) = rest.split_once(" - ") else { continue };
        let (word, version) = match a.rsplit_once(' ') {
            Some((w, v)) => match v.strip_prefix(['v', 'V']).and_then(|n| n.parse::<u32>().ok()) { Some(n) => (w, Some(n)), None => continue },
            None => (a, None),
        };
        let Some(way) = WAYS.iter().find(|w| w.1.eq_ignore_ascii_case(word)).map(|w| w.0) else { continue };
        let (toy, own) = b.split_once(" - ").unwrap_or((b, ""));
        let toy = if toy.eq_ignore_ascii_case("vibrator") { "vibrate" } else if toy.eq_ignore_ascii_case("stroker") { "stroke" } else { continue };
        if i == 0 { continue; }
        return Some(Said { clip: &stem[..i], way, version, toy, own });
    }
    None
}
/// The first free name in `dir` for a script: as `script_stem`, then ` - take 2`, ` - take 3` …, kept under Windows' path limit (the clip's
/// part gets shorter, never what it is). `mine`: a file that's there and may be taken all the same (an export of the same script)
pub fn new_name(dir: &Path, clip: &str, way: &str, version: u32, toy: &str, own: &str, mine: &dyn Fn(&Path) -> bool) -> PathBuf {
    let tail = tail_for(way, version, toy, own);
    for n in 1..10_000 {
        let t = if n == 1 { format!(" - {tail}") } else { format!(" - {tail} - take {n}") };
        let p = with_tail(dir, clip, &t);
        if !p.try_exists().unwrap_or(true) || mine(&p) { return p; }
    }
    with_tail(dir, clip, &format!(" - {tail} - take {}", std::process::id()))
}
/// `clip` + `tail` + .steamyscript in `dir`, never longer than Windows allows
pub fn with_tail(dir: &Path, clip: &str, tail: &str) -> PathBuf {
    const MAX: usize = 240;
    let room = MAX.saturating_sub(dir.to_string_lossy().encode_utf16().count() + 1 + tail.encode_utf16().count() + 1 + EXT.len()).max(9);
    let mut c = clip.to_string();
    if c.encode_utf16().count() > room {
        while c.encode_utf16().count() > room - 1 { c.pop(); }
        c = c.trim_end().to_string(); c.push('…');
    }
    dir.join(format!("{c}{tail}.{EXT}"))
}
/// What a script is, from inside: (way, version, toy). `way` as everywhere: classic · hero · fix · pro · joi, "fun" = not steamytoy's work
pub fn what_is(p: &Path) -> Option<(&'static str, u32, &'static str)> {
    let v = head(p)?;
    let sv = crate::versions::of_file(&v).unwrap_or_default();
    let n = sv.trim_end_matches('!').rsplit(':').next().and_then(|n| n.parse().ok()).unwrap_or(0);
    let way = if v["metadata"]["steamyfix"].is_object() { "fix" } else if let Some((_, w)) = crate::autoscript::kind_of_file(p) { w } else { "fun" };
    let toy = toy_inside(&v).unwrap_or("vibrate");
    Some((way, if matches!(way, "classic" | "hero" | "fix") { n } else { 0 }, toy))
}

/// "Clip - Beat v41 - vibrator" and "Clip (2)" (from before 1.213.0) → "Clip"; anything else stays
pub fn plain_base(stem: &str) -> &str {
    if let Some(s) = split_name(stem) { return s.clip; }
    let t = stem.trim_end();
    if let Some(open) = t.rfind(" (") {
        let inner = &t[open + 2..];
        if inner.ends_with(')') && inner.len() > 1 && inner[..inner.len() - 1].chars().all(|c| c.is_ascii_digit()) { return &t[..open]; }
    }
    t
}
/// the file written first and then swapped in ("Clip.steamyscript" → "Clip.steamyscript.tmp"; never `with_extension`,
/// which would cut "Clip.vib.funscript" at the wrong dot)
pub fn tmp_of(p: &Path) -> PathBuf {
    let mut s = p.as_os_str().to_os_string(); s.push(".tmp"); PathBuf::from(s)
}
/// `write_safe`, but the file keeps its date: looking on isn't working on it. (An export is older than a file that was changed after it,
/// and a changed draft locks library and vibe.)
pub fn write_quiet(p: &Path, text: &str) -> std::io::Result<()> {
    let was = std::fs::metadata(p).and_then(|m| m.modified()).ok();
    write_safe(p, text)?;
    if let Some(t) = was { let _ = std::fs::File::options().write(true).open(p).and_then(|f| f.set_modified(t)); }
    Ok(())
}
/// write text through a .tmp next to it
pub fn write_safe(p: &Path, text: &str) -> std::io::Result<()> {
    let tmp = tmp_of(p);
    std::fs::write(&tmp, text)?;
    // (1.128.0, TODO 179, research 10: safe saves) read it back before it takes the old one's place: the whole text, and a
    // script still a script. Then the last good version of a file in steamytoy's own folder (a draft, a Fix) is kept
    let back = std::fs::read_to_string(&tmp).unwrap_or_default();
    let fine = back == text && (!text.trim_start().starts_with('{') || serde_json::from_str::<Value>(&back).is_ok());
    if !fine { let _ = std::fs::remove_file(&tmp); return Err(std::io::Error::other("the new file didn't read back right – the old one stays")); }
    if p.exists() { if let Some(k) = last_good_of(p) { if let Some(d) = k.parent() { let _ = std::fs::create_dir_all(d); } let _ = std::fs::copy(p, &k); } }
    // (bug hunt F27) a swap that fails (the file in use) leaves no .tmp behind; the old file is still whole
    let r = std::fs::rename(&tmp, p);
    if r.is_err() { let _ = std::fs::remove_file(&tmp); }
    r
}
/// (1.128.0, TODO 179) where the last good version of a file in steamytoy's own folder is kept (`<data>\last good\<print>.json`);
/// None for files elsewhere (beside your clips nothing extra is written). `keeper::remove` takes it along
pub fn last_good_of(p: &Path) -> Option<PathBuf> { last_good_in(&crate::store::data_dir(), p) }
pub fn last_good_in(data: &Path, p: &Path) -> Option<PathBuf> {
    let lp = p.to_string_lossy().to_lowercase().replace('/', "\\");
    if !lp.starts_with(&data.to_string_lossy().to_lowercase().replace('/', "\\")) { return None; }
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;   // FNV-1a: the same print on every build
    for b in lp.bytes() { h ^= b as u64; h = h.wrapping_mul(0x0100_0000_01b3); }
    Some(data.join("last good").join(format!("{h:016x}.json")))
}
pub fn read(p: &Path) -> Option<Value> {
    let t = std::fs::read_to_string(p).ok()?;
    serde_json::from_str(t.trim_start_matches('\u{feff}')).ok()
}

/// (1.210.0, TODO 329) what a script says about itself, without its dots: kept in memory until the file changes. Every look at the drafts opened
/// each of them five to eight times, and with 80 drafts the ＋'s list, the drafts and an export each took a second and more
pub fn head(p: &Path) -> Option<std::sync::Arc<Value>> {
    type Seen = std::collections::HashMap<PathBuf, (std::time::SystemTime, u64, std::sync::Arc<Value>)>;
    static SEEN: std::sync::Mutex<Option<Seen>> = std::sync::Mutex::new(None);
    let m = std::fs::metadata(p).ok().filter(|m| m.is_file())?;
    let (at, len) = (m.modified().ok()?, m.len());
    let lock = || SEEN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(v) = lock().as_ref().and_then(|g| g.get(p)).filter(|k| (k.0, k.1) == (at, len)).map(|k| k.2.clone()) { return Some(v); }
    let mut v = read(p)?;
    if let Some(o) = v.as_object_mut() { o.retain(|k, _| k == "metadata" || k == "steamy" || k == "inverted"); }
    if let Some(o) = v.get_mut("steamy").and_then(|x| x.as_object_mut()) { o.retain(|k, _| matches!(k.as_str(), "format" | "v" | "toy" | "toy_guessed" | "way" | "by" | "from" | "print" | "safety")); }
    let v = std::sync::Arc::new(v);
    let mut g = lock(); let s = g.get_or_insert_with(Seen::new);
    if s.len() > 4000 { s.clear(); }
    s.insert(p.to_path_buf(), (at, len, v.clone()));
    Some(v)
}

// ------------------------------------------------------------ the file says it first (1.213.0, TODO 341)

/// this PC's own clock: (year, month, day, hour, minute) of a time since 1970
pub fn local_time(secs: i64) -> (i64, i64, i64, i64, i64) {
    let (d, t) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let (y, m, day) = crate::cmd::settings::civil_from_days(d);
    let utc = (y, m as i64, day as i64, t / 3600, t % 3600 / 60);
    #[cfg(windows)] {
        use windows_sys::Win32::{Foundation::SYSTEMTIME, System::Time::SystemTimeToTzSpecificLocalTime};
        let a = SYSTEMTIME { wYear: utc.0 as u16, wMonth: utc.1 as u16, wDayOfWeek: 0, wDay: utc.2 as u16, wHour: utc.3 as u16, wMinute: utc.4 as u16, wSecond: 0, wMilliseconds: 0 };
        let mut b = a;
        if unsafe { SystemTimeToTzSpecificLocalTime(std::ptr::null(), &a, &mut b) } != 0 { return (b.wYear as i64, b.wMonth as i64, b.wDay as i64, b.wHour as i64, b.wMinute as i64); }
    }
    utc
}
const MONTHS: [&str; 12] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/// "Beat v41 for a vibrator · CLIP 0250 · made 30 December 2026, 09:04 · steamytoy 1.213.0". None: not one steamytoy made
pub fn about(v: &Value, clip: &str) -> Option<String> {
    let m = &v["metadata"];
    let fix = m["steamyfix"].is_object();
    if !fix && !m["steamytoy_auto"].is_object() { return None; }
    let sv = crate::versions::of_file(v).unwrap_or_default();
    let (slot, n) = sv.split_once(':').unwrap_or((&sv, ""));
    let way = if fix { "fix" } else { crate::autoscript::way_of_slot(slot) };
    let n = n.trim_end_matches('!');
    let word = if n.is_empty() || !matches!(way, "classic" | "hero" | "fix") { way_name(way).to_string() } else { format!("{} v{n}", way_name(way)) };
    let id = &m["steamytoy_id"];
    let made = if fix { m["steamyfix"]["made"].as_i64() } else { id["first"]["made"].as_str().or(id["made"].as_str()).and_then(crate::autoscript::card_time) };
    let mut out = format!("{word} for a {}{} · {clip}", toy_name(toy_inside(v).unwrap_or("vibrate")), if v["steamy"]["edited"] == true { ", edited by hand" } else { "" });
    if let Some(s) = made.filter(|s| *s > 0) { let (y, mo, d, h, mi) = local_time(s); out += &format!(" · made {d} {} {y}, {h:02}:{mi:02}", MONTHS[(mo - 1).clamp(0, 11) as usize]); }
    if let Some(by) = id["by"].as_str().or(m["steamyfix"]["by"].as_str()).or(v["steamy"]["by"].as_str()).filter(|b| b.starts_with("steamytoy ")) { out += &format!(" · {by}"); }
    Some(out)
}
/// The first line of a script says what it is, and its description too (other programs show that one). `first`: only a steamyscript gets the
/// line on top; a funscript stays exactly as every player knows it. Written again at every save, so it's always true
pub fn say_first(v: &mut Value, clip: &str, first: bool) {
    let Some(line) = about(v, clip) else { return };
    let was = v["metadata"]["description"].as_str().unwrap_or("").to_string();
    let rest = match was.find(" · steamytoy ") { Some(i) => was[i..].split_once(". ").map_or("", |x| x.1), None => was.as_str() }.trim().to_string();
    v["metadata"]["description"] = json!(if rest.is_empty() { format!("{line}.") } else { format!("{line}. {rest}") });
    let Some(o) = v.as_object_mut() else { return };
    o.remove("about");
    if !first { return; }
    let mut m = serde_json::Map::new();
    m.insert("about".into(), json!(line));
    m.extend(std::mem::take(o));
    *o = m;
}

/// "vibrate" / "stroke" from what's inside – the steamy part, the card, the recipe, a Fix's card. None: it doesn't say.
pub fn toy_inside(v: &Value) -> Option<&'static str> {
    let w = |s: &str| match s { "vibe" | "vibrate" | "vib" => Some("vibrate"), "stroke" | "stroker" => Some("stroke"), _ => None };
    if v["steamy"]["toy_guessed"].as_bool() != Some(true) { if let Some(t) = v["steamy"]["toy"].as_str().and_then(w) { return Some(t); } }
    let m = &v["metadata"];
    m["steamytoy_id"]["toy"].as_str().and_then(w)
        .or_else(|| m["steamytoy_auto"]["toy"].as_str().and_then(w))
        .or_else(|| m["steamyfix"]["to"].as_str().and_then(w))
        .or_else(|| v["steamy"]["toy"].as_str().and_then(w))
}
pub fn toy_of(p: &Path) -> Option<&'static str> { head(p).as_deref().and_then(toy_inside) }

/// the dots of a file, in order, no two at the same moment (inverted turned round)
pub fn dots(v: &Value) -> Vec<(f64, f64)> {
    let inv = v["inverted"].as_bool().unwrap_or(false);
    let mut a: Vec<(f64, f64)> = crate::engine::stroke_actions(v).into_iter()
        .filter(|(t, p)| t.is_finite() && p.is_finite() && *t >= 0.0)
        .map(|(t, p)| (t, if inv { 100.0 - p.clamp(0.0, 100.0) } else { p.clamp(0.0, 100.0) })).collect();
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    a.dedup_by(|x, y| (x.0 - y.0).abs() < 0.5);
    a
}

// ------------------------------------------------------------ the steamy part

/// how one hit looks
pub const SHAPES: [&str; 4] = ["spike", "block", "swell", "fade"];

/// Hits in a vibrator's line: from a low to the next low, at least 8 higher than where it starts.
pub fn find_hits(d: &[(f64, f64)]) -> Vec<Value> {
    let mut out = vec![];
    if d.len() < 3 { return out; }
    let mut i = 0;
    while i + 1 < d.len() {
        // start: the last dot before it climbs
        while i + 1 < d.len() && d[i + 1].1 <= d[i].1 { i += 1; }
        let s = i;
        let mut j = s;
        while j + 1 < d.len() && d[j + 1].1 >= d[j].1 { j += 1; }   // up to the top (flat tops stay in)
        let top = j;
        let mut k = top;
        while k + 1 < d.len() && d[k + 1].1 <= d[k].1 && !(d[k + 1].1 == d[k].1 && d[k].1 <= d[s].1 + 1.0) { k += 1; }   // down to the next low
        if k == s { break; }
        let (base, peak) = (d[s].1, d[top].1);
        if peak - base >= 8.0 {
            let (at, len) = (d[s].0, (d[k].0 - d[s].0).max(1.0));
            // how long it stays near the top, and where the top is
            let near: f64 = d[s..=k].windows(2).filter(|w| w[0].1 >= peak - 4.0 && w[1].1 >= peak - 4.0).map(|w| w[1].0 - w[0].0).sum();
            let first_top = d[s..=k].iter().find(|x| x.1 >= peak - 4.0).map(|x| x.0).unwrap_or(d[top].0);
            let f = (first_top - at) / len;
            let shape = if near / len > 0.4 { "block" } else if f > 0.55 { "swell" } else if f < 0.25 && len > 250.0 { "fade" } else { "spike" };
            out.push(json!({ "at": at.round(), "len": len.round(), "str": peak.round(), "base": base.round(), "shape": shape }));
        }
        i = k.max(s + 1);
    }
    out
}

/// Draws hits as dots – the one drawer, so the toy and every export get the same. `shape`: one for every hit (the
/// slider), or None = each hit's own.
pub fn draw_hits(hits: &[Value], shape: Option<&str>) -> Vec<(f64, f64)> {
    let mut out: Vec<(f64, f64)> = vec![];
    for h in hits {
        let (Some(at), Some(len), Some(st)) = (h["at"].as_f64(), h["len"].as_f64(), h["str"].as_f64()) else { continue };
        let base = h["base"].as_f64().unwrap_or(0.0).clamp(0.0, 100.0);
        let st = st.clamp(0.0, 100.0);
        let len = len.max(20.0);
        let sh = shape.unwrap_or_else(|| h["shape"].as_str().unwrap_or("spike"));
        let pts: Vec<(f64, f64)> = match sh {
            "block" => { let e = (len * 0.12).clamp(10.0, 40.0); vec![(at, base), (at + e, st), (at + len - e, st), (at + len, base)] }
            "swell" => vec![(at, base), (at + len * 0.45, base + (st - base) * 0.45), (at + len * 0.8, st), (at + len, base)],
            "fade" => { let e = (len * 0.1).clamp(10.0, 40.0); vec![(at, base), (at + e, st), (at + len * 0.45, base + (st - base) * 0.45), (at + len, base)] }
            _ => { let e = (len * 0.3).clamp(10.0, 80.0); vec![(at, base), (at + e, st), (at + len, base)] }
        };
        for p in pts {
            if let Some(l) = out.last_mut() { if (p.0 - l.0).abs() < 1.0 { l.1 = l.1.max(p.1); continue; } if p.0 < l.0 { continue; } }
            out.push(p);
        }
    }
    out
}

/// fastest move (steps a second, the way stroker limits are said) and the range it uses
pub fn safety(d: &[(f64, f64)]) -> Value {
    let fastest = d.windows(2).filter(|w| w[1].0 > w[0].0).map(|w| (w[1].1 - w[0].1).abs() / (w[1].0 - w[0].0) * 1000.0).fold(0.0, f64::max);
    let low = d.iter().map(|x| x.1).fold(100.0, f64::min);
    let high = d.iter().map(|x| x.1).fold(0.0, f64::max);
    json!({ "fastest": fastest.round(), "low": if d.is_empty() { 0.0 } else { low.round() }, "high": high.round() })
}

/// The steamy part for a file steamytoy writes. `way`: beat · hero · fix · edit · fun. `made`: the made one's dots when
/// this is an edit of it.
pub fn steamy_part(toy: &str, way: &str, d: &[(f64, f64)], meta: &Value, made: Option<&[(f64, f64)]>, motors: Option<&Value>) -> Value {
    let toy = if toy == "stroke" { "stroke" } else { "vibe" };
    let parts: Vec<Value> = meta["chapters"].as_array().map(|c| c.iter().filter_map(|x| {
        let (a, b) = (crate::engine::time_span(x["startTime"].as_str()?)?, crate::engine::time_span(x["endTime"].as_str()?)?);
        Some(json!({ "kind": x["name"].as_str().unwrap_or("").to_lowercase(), "from": (a * 1000.0).round(), "to": (b * 1000.0).round() }))
    }).collect()).unwrap_or_default();
    let mut s = json!({
        "format": "steamyscript", "v": 1, "toy": toy, "way": way,
        // (1.134.0, research 2·10) which steamytoy wrote it, in every steamyscript (a later steamytoy knows what it reads)
        "by": format!("steamytoy {}", env!("CARGO_PKG_VERSION")),
        "hits": if toy == "vibe" { Value::Array(find_hits(d)) } else { json!([]) },
        "parts": parts,
        "motors": motors.cloned().unwrap_or_else(|| json!({})),
        "safety": safety(d),
    });
    if let Some(m) = made { s["made"] = Value::Array(m.iter().map(|(t, p)| json!([t.round(), (p * 10.0).round() / 10.0])).collect()); }
    s
}

/// Turns a file (funscript JSON) into a steamyscript's JSON in place: the steamy part on top, nothing else touched.
pub fn add_steamy(v: &mut Value, toy: &str, way: &str, made: Option<&[(f64, f64)]>) {
    let d = dots(v);
    let keep_motors = v["steamy"]["motors"].clone();
    let keep_made: Option<Vec<(f64, f64)>> = made.map(|m| m.to_vec()).or_else(|| made_of(v));
    let meta = v["metadata"].clone();
    let keep: Vec<(String, Value)> = KEEP.iter().filter(|k| !v["steamy"][**k].is_null()).filter(|k| way != "edit" || **k != "mix")
        .map(|k| (k.to_string(), v["steamy"][*k].clone())).collect();
    let old_hits = v["steamy"]["hits"].as_array().cloned().unwrap_or_default();
    v["steamy"] = steamy_part(toy, way, &d, &meta, keep_made.as_deref(), keep_motors.is_object().then_some(&keep_motors));
    for (k, x) in keep { v["steamy"][k] = x; }
    // (TODO 181) each hit keeps its reason; a hit that's new in an edit was put there by hand
    if old_hits.iter().any(|h| h["why"].is_string()) {
        if let Some(hits) = v["steamy"]["hits"].as_array_mut() {
            for h in hits.iter_mut() {
                let at = h["at"].as_f64().unwrap_or(0.0);
                let was = old_hits.iter().filter(|o| o["why"].is_string()).min_by(|a, b| (a["at"].as_f64().unwrap_or(0.0) - at).abs().total_cmp(&(b["at"].as_f64().unwrap_or(0.0) - at).abs()));
                h["why"] = match was { Some(o) if (o["at"].as_f64().unwrap_or(0.0) - at).abs() <= NEAR => o["why"].clone(), _ => json!(if way == "edit" { "hand" } else { "beat" }) };
            }
        }
    }
}
/// what a re-save keeps of the steamy part as it was: the beat (TODO 180), the video's fingerprint (182) and the mix you
/// set while it plays (181; an edit bakes the mix into its line, so an edit leaves it behind)
const KEEP: &[&str] = &["beat", "print", "mix"];
/// two hits this close (ms) are the same hit
const NEAR: f64 = 90.0;

// ------------------------------------------------------------ why each hit is there (TODO 181)

/// Every hit gets its reason: "beat" (the music has it), "drop" (the music has it, in a drop), "action" (only what's shown
/// put it there). `music`: the same script made from the music alone (every extra of Beat off, no eyes).
pub fn add_why(v: &mut Value, music: &[(f64, f64)]) {
    let mh = find_hits(music);
    let drops: Vec<(f64, f64)> = v["steamy"]["parts"].as_array().map(|a| a.iter().filter(|p| p["kind"].as_str() == Some("drop"))
        .filter_map(|p| Some((p["from"].as_f64()?, p["to"].as_f64()?))).collect()).unwrap_or_default();
    let Some(hits) = v["steamy"]["hits"].as_array_mut() else { return };
    for h in hits.iter_mut() {
        let at = h["at"].as_f64().unwrap_or(0.0);
        let heard = mh.iter().any(|m| (m["at"].as_f64().unwrap_or(f64::MAX) - at).abs() <= NEAR);
        let why = if !heard { "action" } else if drops.iter().any(|(a, b)| at >= *a && at < *b) { "drop" } else { "beat" };
        h["why"] = json!(why);
    }
}
/// how many hits of each reason: (beat, drop, action, hand); None when the file has no reasons
pub fn why_counts(v: &Value) -> Option<(usize, usize, usize, usize)> {
    let hits = v["steamy"]["hits"].as_array()?;
    if !hits.iter().any(|h| h["why"].is_string()) { return None; }
    let n = |w: &str| hits.iter().filter(|h| h["why"].as_str() == Some(w)).count();
    Some((n("beat"), n("drop"), n("action"), n("hand")))
}
/// the mix kept in the file: (music, action), 1.0 = as made
pub fn mix_of(v: &Value) -> (f64, f64) {
    let g = |k: &str| v["steamy"]["mix"][k].as_f64().filter(|x| x.is_finite()).unwrap_or(1.0).clamp(0.0, 1.5);
    (g("music"), g("action"))
}
/// The line as it plays with a mix: inside each hit its dots grow or shrink from the hit's floor – music hits (beat, drop) by
/// `music`, action hits by `action`, hits by hand stay. 0 = that hit lies flat. Dots outside the hits stay. Never over 100.
pub fn mixed(v: &Value, music: f64, action: f64) -> Vec<(f64, f64)> {
    let mut d = dots(v);
    if (music - 1.0).abs() < 0.005 && (action - 1.0).abs() < 0.005 { return d; }
    let Some(hits) = v["steamy"]["hits"].as_array() else { return d };
    let spans: Vec<(f64, f64, f64, f64)> = hits.iter().filter_map(|h| {
        let f = match h["why"].as_str()? { "action" => action, "hand" => 1.0, _ => music };
        Some((h["at"].as_f64()?, h["at"].as_f64()? + h["len"].as_f64()?, h["base"].as_f64().unwrap_or(0.0), f))
    }).collect();
    for p in d.iter_mut() {
        if let Some((_, _, base, f)) = spans.iter().find(|s| p.0 > s.0 && p.0 < s.1) {
            if p.1 > *base { p.1 = (base + (p.1 - base) * f).clamp(0.0, 100.0); }
        }
    }
    d
}
/// what plays from this file: the mixed line when it has a mix, else None (play the file as it is)
pub fn played(p: &Path) -> Option<Vec<(f64, f64)>> {
    if !is_steamy(p) { return None; }
    let v = read(p)?;
    let (m, a) = mix_of(&v);
    ((m - 1.0).abs() >= 0.005 || (a - 1.0).abs() >= 0.005).then(|| mixed(&v, m, a))
}

// ------------------------------------------------------------ it finds its video (TODO 182)

/// The video's fingerprint, no names in it: its length (s), its size (bytes) and its sound as 64 loudness steps (0–f each,
/// one hex letter) from the sound curves Beat reads anyway.
pub fn print_of(full: &[f32], len_s: f64, size: u64) -> Value {
    let n = full.len();
    let sound: String = if n < 64 { String::new() } else {
        let slices: Vec<f64> = (0..64).map(|i| { let (a, b) = (i * n / 64, ((i + 1) * n / 64).max(i * n / 64 + 1)); full[a..b].iter().map(|x| *x as f64).sum::<f64>() / (b - a) as f64 }).collect();
        let top = slices.iter().cloned().fold(0.0, f64::max).max(1e-9);
        slices.iter().map(|x| std::char::from_digit(((x / top) * 15.0).round().clamp(0.0, 15.0) as u32, 16).unwrap_or('0')).collect()
    };
    json!({ "len": (len_s * 10.0).round() / 10.0, "size": size, "sound": sound, "fine": fine_of(full) })
}

// ------------------------------------------------------------ another cut slides into place (TODO 183)

/// (1.142.0, TODO 183) the sound ten steps a second, one hex letter each (0–f): how loud, as heard (dB), from 40 dB under
/// the clip's loud parts up to them. Enough to find a stretch of one video inside another; no names, nothing to play back.
pub fn fine_of(full: &[f32]) -> String {
    let n = full.len() / 10;
    if n < 50 { return String::new(); }
    let db: Vec<f64> = (0..n).map(|i| 10.0 * (full[i * 10..i * 10 + 10].iter().map(|x| *x as f64).sum::<f64>() / 10.0 + 1e-10).log10()).collect();
    let mut s = db.clone(); s.sort_by(f64::total_cmp);
    let top = s[(s.len() * 95 / 100).min(s.len() - 1)];
    db.iter().map(|d| std::char::from_digit((((d - top + 40.0) / 40.0) * 15.0).round().clamp(0.0, 15.0) as u32, 16).unwrap_or('0')).collect()
}
pub fn fine_curve(s: &str) -> Vec<f64> { s.chars().map(|c| c.to_digit(16).unwrap_or(0) as f64).collect() }

/// how alike a and b are where b is a moved by k steps (b[i + k] ~ a[i]), and over how many steps; Pearson
fn alike(a: &[f64], b: &[f64], k: i64) -> (f64, usize) {
    let lo = 0i64.max(-k) as usize;
    let hi = (a.len() as i64).min(b.len() as i64 - k).max(0) as usize;
    if hi <= lo + 2 { return (0.0, 0); }
    let n = (hi - lo) as f64;
    let (mut sa, mut sb, mut saa, mut sbb, mut sab) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for i in lo..hi { let (x, y) = (a[i], b[(i as i64 + k) as usize]); sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
    let va = saa - sa * sa / n; let vb = sbb - sb * sb / n;
    if va <= 1e-9 || vb <= 1e-9 { return (0.0, hi - lo); }
    ((sab - sa * sb / n) / (va * vb).sqrt(), hi - lo)
}

/// Where the old video's sound sits in the new one (both `fine_of` curves, ten steps a second): (ms to add to the old
/// script's times, how alike 0 … 1). None unless one place fits clearly: at least 20 s in common and half the shorter
/// video, alike 0.8 or more, and every place 4 s or more away clearly worse (steady music fits a little everywhere).
pub fn slide_of(old: &[f64], new: &[f64]) -> Option<(f64, f64)> {
    const MIN: usize = 200;   // 20 s
    let need = MIN.max(old.len().min(new.len()) / 2);
    if old.len() < MIN || new.len() < MIN { return None; }
    // first half a second at a time, then every step near the best
    let half = |v: &[f64]| -> Vec<f64> { v.chunks(5).map(|c| c.iter().sum::<f64>() / c.len() as f64).collect() };
    let (a2, b2) = (half(old), half(new));
    let mut tops: Vec<(i64, f64)> = vec![];
    for k in -(a2.len() as i64)..(b2.len() as i64) {
        let (r, n) = alike(&a2, &b2, k);
        if n * 5 >= need { tops.push((k, r)); }
    }
    let best = tops.iter().cloned().max_by(|x, y| x.1.total_cmp(&y.1))?;
    let second = tops.iter().filter(|x| (x.0 - best.0).abs() >= 8).map(|x| x.1).fold(f64::MIN, f64::max);
    let mut fine = (best.0 * 5, f64::MIN);
    for k in best.0 * 5 - 7..=best.0 * 5 + 7 {
        let (r, n) = alike(old, new, k);
        if n >= need && r > fine.1 { fine = (k, r); }
    }
    if fine.1 < 0.8 || fine.1 - second < 0.15 { return None; }
    // a fraction of a step from its neighbours
    let (l, r) = (alike(old, new, fine.0 - 1).0, alike(old, new, fine.0 + 1).0);
    let d = l - 2.0 * fine.1 + r;
    let frac = if d < -1e-9 { (0.5 * (l - r) / d).clamp(-0.5, 0.5) } else { 0.0 };
    Some(((fine.0 as f64 + frac) * 100.0, fine.1.min(1.0)))
}

/// The slide to the last few ms: the old script's beats (ms) moved by `off`, then ±150 ms where the new video's sound
/// (`full`, 100 a second) rises most on them. `off` as it was with fewer than 16 beats inside.
pub fn snap_slide(beats: &[f64], full: &[f32], off: f64) -> f64 {
    let rise: Vec<f64> = (0..full.len()).map(|i| if i == 0 { 0.0 } else { ((full[i] as f64 + 1e-10).log10() - (full[i - 1] as f64 + 1e-10).log10()).max(0.0) }).collect();
    let inside: Vec<f64> = beats.iter().map(|b| b + off).filter(|t| *t >= 200.0 && *t < (rise.len() as f64 - 20.0) * 10.0).collect();
    if inside.len() < 16 { return off; }
    let score = |d: f64| -> f64 { inside.iter().map(|t| { let f = ((t + d) / 10.0).round() as usize; rise[f.saturating_sub(1)..(f + 2).min(rise.len())].iter().cloned().fold(0.0, f64::max) }).sum() };
    let mut best = (0.0, score(0.0));
    let mut d = -150.0;
    while d <= 150.0 { let s = score(d); if s > best.1 + 1e-9 { best = (d, s); } d += 5.0; }
    off + best.0
}

/// A steamyscript moved by `off` ms onto a video `len_ms` long: every time in it (dots, hits, parts, the beat, the made
/// one, motors, chapters, and the recipe's own times – cuts, Beat This!'s beats, what the eyes saw), what falls outside
/// left out. The fingerprint and the card are the new video's business (the caller's).
pub fn slid(v: &Value, off: f64, len_ms: f64) -> Value {
    let mut v = v.clone();
    let inside = |t: f64| t >= 0.0 && t <= len_ms;
    let pairs = |x: &mut Value| if let Some(a) = x.as_array_mut() {
        a.retain(|p| p[0].as_f64().is_some_and(|t| inside(t + off)));
        for p in a.iter_mut() { p[0] = json!((p[0].as_f64().unwrap_or(0.0) + off).round()); }
    };
    if let Some(a) = v["actions"].as_array_mut() {
        a.retain(|p| p["at"].as_f64().is_some_and(|t| inside(t + off)));
        for p in a.iter_mut() { p["at"] = json!((p["at"].as_f64().unwrap_or(0.0) + off).round()); }
    }
    let st = &mut v["steamy"];
    if let Some(a) = st["hits"].as_array_mut() {
        a.retain(|h| h["at"].as_f64().is_some_and(|t| inside(t + off)));
        for h in a.iter_mut() { h["at"] = json!((h["at"].as_f64().unwrap_or(0.0) + off).round()); }
    }
    if let Some(a) = st["parts"].as_array_mut() {
        for p in a.iter_mut() { for k in ["from", "to"] { p[k] = json!((p[k].as_f64().unwrap_or(0.0) + off).clamp(0.0, len_ms).round()); } }
        a.retain(|p| p["to"].as_f64() > p["from"].as_f64());
    }
    pairs(&mut st["made"]);
    if let Some(m) = st["motors"].as_object_mut() { for (_, x) in m.iter_mut() { pairs(x); } }
    for k in ["beats", "downs"] {
        if let Some(a) = st["beat"][k].as_array_mut() {
            let t: Vec<f64> = a.iter().filter_map(|x| x.as_f64()).map(|x| x + off).filter(|t| inside(*t)).collect();
            *a = t.into_iter().map(|t| json!(t.round())).collect();
        }
    }
    let m = &mut v["metadata"];
    if let Some(a) = m["chapters"].as_array_mut() {
        for c in a.iter_mut() { for k in ["startTime", "endTime"] {
            if let Some(t) = c[k].as_str().and_then(crate::engine::time_span) { c[k] = json!(crate::engine::time_text(((t * 1000.0 + off).clamp(0.0, len_ms)) / 1000.0)); }
        } }
        a.retain(|c| c["startTime"] != c["endTime"]);
    }
    if !m["duration"].is_null() { m["duration"] = json!(len_ms / 1000.0); m["durationTime"] = json!(crate::engine::time_text(len_ms / 1000.0)); }
    // the recipe's own times (ms): moved too, or a change of a slider later would lay the old cut's cuts and looks on the new one
    let r = &mut m["steamytoy_auto"];
    let ms_list = |x: &mut Value| if let Some(a) = x.as_array_mut() {
        let t: Vec<f64> = a.iter().filter_map(|x| x.as_f64()).map(|x| x + off).filter(|t| inside(*t)).collect();
        *a = t.into_iter().map(|t| json!(t)).collect();
    };
    ms_list(&mut r["cuts"]); ms_list(&mut r["ext_beats"]);
    // (bug hunt F19) your own tempo's beat one moves along ([bpm, beat-one ms]): before, making the script again on the other
    // cut put beat one at the old cut's spot. A beat one before the start steps forward by whole beats.
    if let Some(a) = r.get_mut("beat_mine").and_then(|x| x.as_array_mut()) {
        if let (Some(bpm), Some(one)) = (a.first().and_then(|x| x.as_f64()), a.get(1).and_then(|x| x.as_f64())) {
            let (mut t, beat) = (one + off, if bpm > 0.0 { 60000.0 / bpm } else { 0.0 });
            if t < 0.0 && beat > 0.0 { t += (-t / beat).ceil() * beat; }
            a[1] = json!(t);
        }
    }
    let rows = |x: &mut Value, two: bool| if let Some(a) = x.as_array_mut() {
        for p in a.iter_mut() {
            p[0] = json!(p[0].as_f64().unwrap_or(0.0) + off);
            if two { p[1] = json!(p[1].as_f64().unwrap_or(0.0) + off); }
        }
        a.retain(|p| inside(p[0].as_f64().unwrap_or(-1.0)) || (two && inside(p[1].as_f64().unwrap_or(-1.0))));
    };
    rows(&mut r["show"], true);
    let l = &mut r["look"];
    if l.is_object() {
        rows(&mut l["show"], true); rows(&mut l["by"], false); rows(&mut l["bounce"], true); rows(&mut l["steps"], true); rows(&mut l["pace"], false);
        ms_list(&mut l["cuts"]);
    }
    v
}
/// two sound prints alike: every step within 2 on average (a copy with other bytes, the same sound)
#[allow(dead_code)]   // (TODO 182, the second step: another cut with a longer intro slides into place)
pub fn same_sound(a: &str, b: &str) -> bool {
    if a.len() != 64 || b.len() != 64 { return false; }
    let d: u32 = a.chars().zip(b.chars()).map(|(x, y)| x.to_digit(16).unwrap_or(0).abs_diff(y.to_digit(16).unwrap_or(0))).sum();
    d <= 64 * 2
}
/// Is this steamyscript's video this one? The size alone is enough (a rename or a move keeps every byte); else the
/// length within half a second and the same sound (`sound`: this video's print, when its sound was read).
#[allow(dead_code)]   // (TODO 182, the second step: another cut with a longer intro slides into place)
pub fn print_fits(v: &Value, size: u64, len_s: f64, sound: Option<&str>) -> bool {
    let p = &v["steamy"]["print"];
    if !p.is_object() { return false; }
    if size > 0 && p["size"].as_u64() == Some(size) { return true; }
    let close = p["len"].as_f64().is_some_and(|l| len_s > 0.0 && (l - len_s).abs() <= 0.5);
    close && sound.zip(p["sound"].as_str()).is_some_and(|(a, b)| same_sound(a, b))
}
/// the made one inside an edit
pub fn made_of(v: &Value) -> Option<Vec<(f64, f64)>> {
    v["steamy"]["made"].as_array().map(|a| a.iter().filter_map(|p| Some((p[0].as_f64()?, p[1].as_f64()?))).collect())
}

// ------------------------------------------------------------ there and back

/// A text that is a folder path ("C:\…", "\\server\…", "/Users/…") – never in a file that leaves the PC
fn path_like(s: &str) -> bool {
    let b = s.as_bytes();
    (b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/')) || s.starts_with("\\\\") || s.starts_with("/Users/") || s.starts_with("/home/")
}
fn unpath(v: &mut Value) {
    match v {
        Value::String(s) if path_like(s) => { *s = Path::new(s.as_str()).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(); }
        Value::Array(a) => a.iter_mut().for_each(unpath),
        Value::Object(o) => o.values_mut().for_each(unpath),
        _ => {}
    }
}
/// (bug hunt F15) a script that leaves steamytoy carries no folder paths: every text that is a full path becomes its file name
/// (the dots are left alone). `to_funscript` did this for funscripts; an exported .steamyscript went out as the draft was, and a
/// Fix's card (`metadata.steamyfix.video` and `.from`) holds full paths with the Windows user name
pub fn no_paths(v: &mut Value) {
    if let Some(o) = v.as_object_mut() { for (k, x) in o.iter_mut() { if k != "actions" { unpath(x); } } }
}

/// steamyscript (or any funscript) → plain funscript JSON for other players and uploads: whole numbers 0–100, times from
/// 0 in order, never two at once, no inverted, no steamy part, no folder paths. Extra motors come back as their own
/// funscripts (`motors_out`).
pub fn to_funscript(v: &Value) -> Value {
    let mut out = v.clone();
    if let Some(o) = out.as_object_mut() { o.remove("steamy"); o.remove("channels"); o.remove("axes"); o.remove("about"); }
    let mut acts: Vec<(i64, i64)> = dots(v).into_iter().map(|(t, p)| (t.round() as i64, p.round().clamp(0.0, 100.0) as i64)).collect();
    acts.dedup_by(|x, y| x.0 == y.0);
    out["actions"] = Value::Array(acts.iter().map(|(t, p)| json!({ "at": t, "pos": p })).collect());
    out["inverted"] = json!(false);
    out["range"] = json!(100);
    if !out["version"].is_string() { out["version"] = json!("1.0"); }
    if !out["metadata"].is_object() { out["metadata"] = json!({}); }
    // (1.127.0: every part outside the dots loses its folder paths, e.g. OpenFunscripter's own block – found by the lab's round trip)
    no_paths(&mut out);
    out
}
/// the extra motors as (tail, funscript JSON): "vib2" → Clip.vib2.funscript
pub fn motors_out(v: &Value) -> Vec<(String, Value)> {
    let Some(m) = v["steamy"]["motors"].as_object() else { return vec![] };
    m.iter().filter_map(|(k, a)| {
        let pts: Vec<Value> = a.as_array()?.iter().filter_map(|p| Some(json!({ "at": p[0].as_f64()?.round() as i64, "pos": p[1].as_f64()?.round().clamp(0.0, 100.0) as i64 }))).collect();
        if pts.is_empty() || !k.chars().all(|c| c.is_ascii_alphanumeric()) { return None; }
        let one = json!({ "version": "1.0", "inverted": false, "range": 100, "metadata": { "creator": v["metadata"]["creator"].clone() }, "actions": pts });
        Some((k.to_lowercase(), to_funscript(&one)))
    }).collect()
}

/// Strict, plain dots – what any player can read. Err says what's wrong.
pub fn check_plain(v: &Value) -> Result<(), String> {
    let a = v["actions"].as_array().ok_or("no dots")?;
    if a.is_empty() { return Err("no dots".into()); }
    let mut last = -1i64;
    for x in a {
        let t = x["at"].as_i64().ok_or("a time that isn't a whole number")?;
        let p = x["pos"].as_i64().ok_or("a height that isn't a whole number")?;
        if t < 0 { return Err("a time before the start".into()); }
        if t <= last { return Err("two dots at once or out of order".into()); }
        if !(0..=100).contains(&p) { return Err("a height outside 0–100".into()); }
        last = t;
    }
    if !v["steamy"].is_null() { return Err("steamytoy's own part is still inside".into()); }
    if v["inverted"].as_bool() == Some(true) { return Err("upside down (inverted)".into()); }
    fn has_path(v: &Value) -> bool { match v { Value::String(s) => path_like(s), Value::Array(a) => a.iter().any(has_path), Value::Object(o) => o.values().any(has_path), _ => false } }
    if has_path(v) { return Err("a folder path inside".into()); }
    Ok(())
}

/// What the toy gets from both, every 10 ms: more than one step apart anywhere = Err (when, how far).
pub fn same_feel(a: &[(f64, f64)], b: &[(f64, f64)]) -> Result<(), String> {
    fn at(d: &[(f64, f64)], t: f64) -> f64 {
        if d.is_empty() { return 0.0; }
        let i = d.partition_point(|x| x.0 <= t);
        if i == 0 { return d[0].1; }
        if i >= d.len() { return d[d.len() - 1].1; }
        let (p, q) = (d[i - 1], d[i]);
        if q.0 - p.0 <= 0.0 { q.1 } else { p.1 + (q.1 - p.1) * (t - p.0) / (q.0 - p.0) }
    }
    let end = a.last().map(|x| x.0).unwrap_or(0.0).max(b.last().map(|x| x.0).unwrap_or(0.0));
    let start = a.first().map(|x| x.0).unwrap_or(0.0).min(b.first().map(|x| x.0).unwrap_or(0.0));
    let mut t = start;
    while t <= end {
        // (rounding a time by half a millisecond moves a fast edge: compare with the neighbours too)
        let x = at(a, t);
        let near = [at(b, t), at(b, t - 1.0), at(b, t + 1.0)];
        let d = near.iter().map(|y| (x - y).abs()).fold(f64::MAX, f64::min);
        if d > 1.0 { return Err(format!("{:.1} steps apart at {:.2} s", d, t / 1000.0)); }
        t += 10.0;
    }
    Ok(())
}

/// funscript file(s) → a steamyscript's JSON: the dots exactly as made (tidied: in order, inverted turned round), its
/// extra motor files beside it as motors, chapters as song parts; the toy from what's inside or guessed (and said so).
pub fn from_funscript(path: &Path) -> Option<Value> {
    let mut v = read(path)?;
    let d = dots(&v);
    if d.is_empty() { return None; }
    let guessed = toy_inside(&v).is_none();
    let toy = toy_inside(&v).unwrap_or_else(|| {
        let top = d.iter().map(|x| x.1).fold(0.0, f64::max);
        let name = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        if name.ends_with(".vib.funscript") || top <= 50.0 { "vibrate" } else { "stroke" }
    });
    v["actions"] = Value::Array(d.iter().map(|(t, p)| json!({ "at": t, "pos": p })).collect());
    v["inverted"] = json!(false);
    if let Some(o) = v.as_object_mut() { o.remove("channels"); o.remove("axes"); }
    // the extra motors beside it: Clip.vib2.funscript, Clip.pump.funscript, Clip.twist.funscript …
    let mut motors = serde_json::Map::new();
    if let (Some(dir), Some(name)) = (path.parent(), path.file_name().and_then(|n| n.to_str())) {
        let base = strip_ext(name);
        let base = base.strip_suffix(".vib").unwrap_or(base);
        for tail in ["vib2", "vib3", "pump", "suck", "twist", "roll", "pitch", "surge", "sway", "valve"] {
            let f = dir.join(format!("{base}.{tail}.funscript"));
            if let Some(m) = f.is_file().then(|| read(&f)).flatten() {
                let md = dots(&m);
                if !md.is_empty() { motors.insert(tail.into(), Value::Array(md.iter().map(|(t, p)| json!([t, p])).collect())); }
            }
        }
    }
    let way = if v["metadata"]["steamytoy_auto"].is_object() { "beat" } else if v["metadata"]["steamyfix"].is_object() { "fix" } else { "fun" };
    let meta = v["metadata"].clone();
    let mo = Value::Object(motors);
    let mut s = steamy_part(if toy == "stroke" { "stroke" } else { "vibe" }, way, &d, &meta, None, Some(&mo));
    s["from"] = json!("funscript");
    if guessed { s["toy_guessed"] = json!(true); }
    if !s["hits"].as_array().is_some_and(|h| h.is_empty()) { s["hits_guessed"] = json!(true); }
    v["steamy"] = s;
    Some(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    /// bug hunt F15: what leaves steamytoy has file names, never folders; the dots and everything else stay
    #[test]
    fn an_exported_script_has_no_folders() {
        let mut v = json!({ "actions": [{ "at": 0, "pos": 5 }, { "at": 400, "pos": 90 }], "version": "1.0",
            "metadata": { "creator": "steamytoy", "steamyfix": { "video": "C:\\Users\\somebody\\Videos\\Clip 1.mp4", "from": "D:/scripts/Clip 1.funscript", "to": "vibrate" } },
            "steamy": { "toy": "vibrate", "hits": [{ "at": 400 }] } });
        let before = v.clone();
        no_paths(&mut v);
        assert_eq!(v["metadata"]["steamyfix"]["video"], "Clip 1.mp4");
        assert_eq!(v["metadata"]["steamyfix"]["from"], "Clip 1.funscript");
        assert!(!v.to_string().contains("somebody") && !v.to_string().contains("scripts/"));
        assert_eq!((&v["actions"], &v["steamy"], &v["metadata"]["steamyfix"]["to"], &v["metadata"]["creator"]), (&before["actions"], &before["steamy"], &before["metadata"]["steamyfix"]["to"], &before["metadata"]["creator"]));
    }
    #[test]
    fn a_quiet_write_keeps_the_date() {
        let p = std::env::temp_dir().join(format!("steamytoy-quiet-{}.steamyscript", std::process::id())); std::fs::write(&p, "{}").unwrap();
        let t = std::time::SystemTime::now() - std::time::Duration::from_secs(3600); std::fs::File::options().write(true).open(&p).unwrap().set_modified(t).unwrap();
        write_quiet(&p, r#"{"a":1}"#).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), r#"{"a":1}"#); assert!(std::fs::metadata(&p).unwrap().modified().unwrap().duration_since(t).unwrap_or_default().as_secs() < 2);
        write_safe(&p, "{}").unwrap(); assert!(std::fs::metadata(&p).unwrap().modified().unwrap().duration_since(t).unwrap().as_secs() > 3000);
        let _ = std::fs::remove_file(&p);
    }
    /// (TODO 181) reasons, the mix, an edit's own hit; (182) the fingerprint
    #[test]
    fn why_mix_and_print() {
        // four hits; the music alone has the 1st, 2nd and 4th, the 4th sits in a drop
        let hit = |at: f64, top: f64| vec![(at, 0.0), (at + 60.0, top), (at + 200.0, 0.0)];
        let full: Vec<(f64, f64)> = [hit(1000.0, 60.0), hit(2000.0, 60.0), hit(3000.0, 80.0), hit(4000.0, 90.0)].concat();
        let music: Vec<(f64, f64)> = [hit(1010.0, 50.0), hit(2000.0, 50.0), hit(4020.0, 70.0)].concat();
        let mut v = json!({ "actions": full.iter().map(|(t, p)| json!({"at": t, "pos": p})).collect::<Vec<_>>(),
            "metadata": { "chapters": [{ "name": "Drop", "startTime": "00:00:03.500", "endTime": "00:00:05.000" }] } });
        add_steamy(&mut v, "vibrate", "beat", None);
        add_why(&mut v, &music);
        let why: Vec<&str> = v["steamy"]["hits"].as_array().unwrap().iter().map(|h| h["why"].as_str().unwrap()).collect();
        assert_eq!(why, ["beat", "beat", "action", "drop"]);
        assert_eq!(why_counts(&v), Some((2, 1, 1, 0)));
        // as made = the file's own line; action off = the third hit lies flat, the others stay
        assert_eq!(mixed(&v, 1.0, 1.0), dots(&v));
        let off = mixed(&v, 1.0, 0.0);
        assert!(off.iter().filter(|p| p.0 > 3000.0 && p.0 < 3200.0).all(|p| p.1 == 0.0));
        assert_eq!(off.iter().find(|p| p.0 == 1060.0).unwrap().1, 60.0);
        // more music: stronger, never over 100
        assert!(mixed(&v, 1.5, 1.0).iter().all(|p| p.1 <= 100.0));
        assert_eq!(mixed(&v, 1.5, 1.0).iter().find(|p| p.0 == 1060.0).unwrap().1, 90.0);
        // a re-save keeps the reasons and the mix; an edit adds a hit by hand and leaves the mix behind
        v["steamy"]["mix"] = json!({ "music": 0.5, "action": 1.0 });
        add_steamy(&mut v, "vibrate", "beat", None);
        assert_eq!(v["steamy"]["hits"][2]["why"], "action");
        assert_eq!(mix_of(&v), (0.5, 1.0));
        let mut acts = full.clone(); acts.extend(hit(6000.0, 70.0));
        v["actions"] = json!(acts.iter().map(|(t, p)| json!({"at": t, "pos": p})).collect::<Vec<_>>());
        add_steamy(&mut v, "vibrate", "edit", None);
        assert_eq!(v["steamy"]["hits"][4]["why"], "hand");
        assert!(v["steamy"]["mix"].is_null());
        // the fingerprint: no names, the same sound found again, another sound not
        let snd: Vec<f32> = (0..6400).map(|i| ((i / 100) % 7) as f32).collect();
        let p = print_of(&snd, 64.0, 12345);
        assert_eq!(p["sound"].as_str().unwrap().len(), 64);
        let w = json!({ "steamy": { "print": p.clone() } });
        assert!(print_fits(&w, 12345, 0.0, None));
        assert!(print_fits(&w, 1, 64.2, p["sound"].as_str()));
        let other = print_of(&(0..6400).map(|i| ((i / 300) % 2 * 9) as f32).collect::<Vec<_>>(), 64.0, 1);
        assert!(!print_fits(&w, 1, 64.2, other["sound"].as_str()));
        assert!(!print_fits(&w, 1, 70.0, p["sound"].as_str()));
    }
    /// (TODO 183) another cut: the same song with a 12.3 s intro in front is found, to a few ms with the beats, and the
    /// script moves; another song isn't taken
    #[test]
    fn another_cut_slides() {
        // made-up sound, 100 a second: a beat every 470 ms (a short loud hit), the song's parts louder and quieter
        let song = |len: usize, seed: u64| -> Vec<f32> {
            let mut x = seed; let mut lvl = 1.0f32;
            (0..len).map(|i| {
                if i % 700 == 0 { x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); lvl = 0.2 + (x >> 40) as f32 / (1u64 << 24) as f32; }
                let hit = if (i as f64 * 10.0) % 470.0 < 10.0 { 30.0 } else { 1.0 };
                lvl * hit + 0.01
            }).collect()
        };
        let old = song(18000, 7);
        let mut new: Vec<f32> = (0..1230).map(|i| 0.05 + (i % 37) as f32 * 0.001).collect();
        new.extend(old.iter().take(15000));
        let (a, b) = (fine_curve(&fine_of(&old)), fine_curve(&fine_of(&new)));
        let (off, r) = slide_of(&a, &b).expect("found");
        assert!((off - 12300.0).abs() <= 60.0 && r > 0.9, "{off} {r}");
        let beats: Vec<f64> = (0..380).map(|k| k as f64 * 470.0).collect();
        let snapped = snap_slide(&beats, &new, off);
        assert!((snapped - 12300.0).abs() <= 10.0, "{snapped}");
        // another song: nothing
        assert!(slide_of(&a, &fine_curve(&fine_of(&song(18000, 99)))).is_none());
        // the script moves, what falls outside goes
        let v = json!({ "actions": [{"at": 0, "pos": 0}, {"at": 1000, "pos": 80}, {"at": 170000, "pos": 50}],
            "metadata": { "chapters": [{ "name": "Drop", "startTime": "00:00:10.000", "endTime": "00:00:20.000" }], "duration": 180.0,
                "steamytoy_auto": { "cuts": [5000.0], "look": { "by": [[0.0, 0.1, 0.2]], "show": [[100.0, 900.0, 1.0]] } } },
            "steamy": { "hits": [{ "at": 1000 }], "beat": { "beats": [500.0, 970.0] }, "parts": [{ "kind": "drop", "from": 10000, "to": 20000 }] } });
        let w = slid(&v, 12300.0, 162300.0);
        let at: Vec<f64> = w["actions"].as_array().unwrap().iter().map(|p| p["at"].as_f64().unwrap()).collect();
        assert_eq!(at, vec![12300.0, 13300.0]);
        assert_eq!(w["metadata"]["chapters"][0]["startTime"], "00:00:22.300");
        assert_eq!(w["steamy"]["hits"][0]["at"], 13300.0);
        assert_eq!(w["steamy"]["parts"][0]["from"], 22300.0);
        assert_eq!(w["metadata"]["steamytoy_auto"]["cuts"][0], 17300.0);
        assert_eq!(w["metadata"]["steamytoy_auto"]["look"]["show"][0][1], 13200.0);
        assert_eq!(w["metadata"]["duration"], 162.3);
        // bug hunt F19: your own tempo's beat one moves along; one that would land before the start steps on by whole beats
        let mut m = v.clone(); m["metadata"]["steamytoy_auto"]["beat_mine"] = json!([120.0, 400.0]);
        assert_eq!(slid(&m, 12300.0, 162300.0)["metadata"]["steamytoy_auto"]["beat_mine"], json!([120.0, 12700.0]));
        assert_eq!(slid(&m, -1000.0, 162300.0)["metadata"]["steamytoy_auto"]["beat_mine"], json!([120.0, 400.0]), "-600 ms + two beats of 500 ms");
        assert!(w["metadata"]["steamytoy_auto"]["beat_mine"].is_null(), "none set: none added");
    }
    /// (TODO 183) two real files: STEAMY_A (the one with the Beat), STEAMY_B (another cut) → where A sits in B
    #[test]
    #[ignore]
    fn another_cut_real() {
        let (a, b) = (std::env::var("STEAMY_A").unwrap(), std::env::var("STEAMY_B").unwrap());
        let (ea, eb) = (crate::decode::envelope(&a, |_| {}).unwrap(), crate::decode::envelope(&b, |_| {}).unwrap());
        let (fa, fb) = (fine_curve(&fine_of(&ea.full)), fine_curve(&fine_of(&eb.full)));
        println!("steps {} / {}", fa.len(), fb.len());
        for k in [-90i64, -80, -70, 0, 70, 80, 90] { println!("  at {k}: {:?}", alike(&fa, &fb, k)); }
        println!("slide {:?}", slide_of(&fa, &fb));
    }
    #[test]
    fn names() {
        assert_eq!(plain_base("Clip (2)"), "Clip");
        assert_eq!(plain_base("Clip (two)"), "Clip (two)");
        assert_eq!(plain_base("Clip"), "Clip");
        assert_eq!(strip_ext("A b.Vib.FunScript"), "A b.Vib");
        assert_eq!(strip_ext("A (3).steamyscript"), "A (3)");
        assert!(is_script(Path::new("x.STEAMYSCRIPT")) && is_script(Path::new("x.funscript")) && !is_script(Path::new("x.json")));
        assert_eq!(tmp_of(Path::new("C:/a/Clip.vib.funscript")), PathBuf::from("C:/a/Clip.vib.funscript.tmp"));
        let d = std::env::temp_dir().join(format!("sfile-names-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let new = |own: &str| new_name(&d, "Clip", "classic", 41, "vibrate", own, &|_| false).file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(new(""), "Clip - Beat v41 - vibrator.steamyscript");
        for (now, next) in [("Clip - Beat v41 - vibrator", "Clip - Beat v41 - vibrator - take 2"), ("Clip - Beat v41 - vibrator - take 2", "Clip - Beat v41 - vibrator - take 3")] {
            std::fs::write(d.join(format!("{now}.steamyscript")), "{}").unwrap();
            assert_eq!(new(""), format!("{next}.steamyscript"));
        }
        assert_eq!(new("slow: one?"), "Clip - Beat v41 - vibrator - slow one.steamyscript");
        // Windows' limit: the clip gets shorter, what the script is never does
        let long = new_name(&d, &"ü🎵".repeat(200), "hero", 13, "stroke", "", &|_| false);
        let n = long.file_stem().unwrap().to_string_lossy().into_owned();
        assert!(long.to_string_lossy().encode_utf16().count() <= 240 && n.ends_with("… - Hero v13 - stroker"), "{n}");
        std::fs::write(&long, "{}").unwrap();
        let _ = std::fs::remove_dir_all(&d);
    }
    /// 1.213.0: every name there and back, also where the clip's own name looks like one of ours
    #[test]
    fn a_name_there_and_back() {
        for clip in ["CLIP 0250", "Song - Beat v2 - vibrator", "a.b.c (2)", "Ünï – ✨ [4K] #1", "Beat v3", "x - y - z", "Song - Hero v1 - stroker - take 2"] {
            for (way, v, toy, own) in [("classic", 41, "vibrate", ""), ("hero", 13, "stroke", "slow one"), ("fix", 7, "vibrate", "take 2"), ("fix", 0, "vibrate", ""), ("fun", 0, "stroke", "a - b")] {
                let s = script_stem(clip, way, v, toy, own);
                let r = split_name(&s).unwrap_or_else(|| panic!("{s}"));
                assert_eq!((r.clip, r.way, r.version.unwrap_or(0), r.toy, r.own), (clip, way, v, toy, own), "{s}");
                assert_eq!(plain_base(&s), clip);
            }
        }
        for n in ["CLIP 0250", "CLIP 0250 (2)", "Clip.vib", "Clip steamybeatscript vibe", "A - B", "A - Beat - B", "Song - Beat vX - vibrator", " - Beat v1 - vibrator"] { assert_eq!(split_name(n), None, "{n}"); }
        assert_eq!(plain_base("clip - beat v41 - vibrator"), "clip");
    }
    #[test]
    fn the_file_says_it_first() {
        let mut v = json!({ "version": "1.0", "actions": [{"at": 0, "pos": 0}, {"at": 500, "pos": 90}], "metadata": { "creator": "steamytoy", "description": "Made by steamytoy from the video's sound.",
            "steamytoy_auto": { "engine": "", "toy": "vibrate" }, "steamytoy_id": { "toy": "vibrate", "version": 38, "made": "2026-12-04 22:10 UTC", "by": "steamytoy 1.209.1" } } });
        for clip in ["CLIP 9", "St. Song. Two"] {   // (twice: the line is replaced, never doubled)
            say_first(&mut v, clip, true);
            let t = v.to_string();
            assert!(t.starts_with(&format!("{{\"about\":\"Beat v38 for a vibrator · {clip} · made ")), "{t}");
            assert!(v["about"].as_str().unwrap().ends_with(" · steamytoy 1.209.1"));
            assert_eq!(v["metadata"]["description"], format!("{}. Made by steamytoy from the video's sound.", v["about"].as_str().unwrap()));
        }
        let f = to_funscript(&v);
        assert!(f["about"].is_null() && f["metadata"]["description"].as_str().unwrap().starts_with("Beat v38 for a vibrator"));
        let mut hand = json!({ "actions": [], "metadata": { "description": "by hand" } });
        say_first(&mut hand, "x", true);
        assert!(hand["about"].is_null() && hand["metadata"]["description"] == "by hand");
        let (y, m, d, ..) = local_time(1_796_422_200); assert!(y == 2026 && m == 12 && (4..=5).contains(&d));
    }
    #[test]
    fn there_and_back() {
        // a made-up Beat line with a block, a spike and floats
        let d = vec![(0.0, 0.0), (100.0, 0.0), (130.0, 80.5), (300.0, 80.0), (330.0, 0.0), (600.0, 0.0), (650.0, 60.0), (900.0, 5.0)];
        let mut v = json!({ "version": "1.0", "inverted": false, "range": 100,
            "metadata": { "creator": "steamytoy", "title": "t", "note": "C:\\Users\\x\\clip.mp4", "steamytoy_auto": { "toy": "vibrate" } },
            "actions": d.iter().map(|(t, p)| json!({"at": t, "pos": p})).collect::<Vec<_>>() });
        add_steamy(&mut v, "vibrate", "beat", None);
        assert_eq!(v["steamy"]["toy"], "vibe");
        assert_eq!(v["steamy"]["hits"].as_array().unwrap().len(), 2);
        assert_eq!(v["steamy"]["hits"][0]["shape"], "block");
        let f = to_funscript(&v);
        check_plain(&f).unwrap();
        assert_eq!(f["metadata"]["note"], "clip.mp4");
        same_feel(&dots(&v), &dots(&f)).unwrap();
        // back again: the same dots
        let p = std::env::temp_dir().join(format!("sfile-back-{}.funscript", std::process::id()));
        std::fs::write(&p, serde_json::to_string(&f).unwrap()).unwrap();
        let back = from_funscript(&p).unwrap();
        let _ = std::fs::remove_file(&p);
        same_feel(&dots(&back), &dots(&f)).unwrap();
        assert_eq!(toy_inside(&back), Some("vibrate"));
        // the drawer: one shape for all
        let drawn = draw_hits(v["steamy"]["hits"].as_array().unwrap(), Some("spike"));
        assert!(drawn.len() >= 6);
        // a stranger's mess: out of order, inverted, two at once
        let mess = json!({ "inverted": true, "actions": [{"at": 50, "pos": 100}, {"at": 0, "pos": 0}, {"at": 50, "pos": 90}] });
        let f2 = to_funscript(&mess);
        check_plain(&f2).unwrap();
        assert_eq!(f2["actions"][0]["pos"], 100);
        assert!(check_plain(&json!({ "actions": [{"at": 5, "pos": 101}] })).is_err());
        assert!(check_plain(&json!({ "actions": [{"at": 5.5, "pos": 1}] })).is_err());
        assert!(same_feel(&[(0.0, 0.0), (100.0, 0.0)], &[(0.0, 0.0), (100.0, 50.0)]).is_err());
    }

    /// steamyscript against funscript on real clips: Beat makes a script from the clip's sound, it becomes a steamyscript, then
    /// a plain funscript. What does the funscript still carry, what can be found again from it, what must a player guess?
    /// And each clip's handmade funscript: what the steamy part adds to it. Writes a JSON report to STEAMY_OUT.
    /// STEAMY_CLIPS="<a.mp4>;<b.mp4>" STEAMY_OUT=<file> cargo test --release --lib -- --ignored --nocapture steamy_against_fun
    #[test]
    #[ignore]
    fn steamy_against_fun() {
        let clips: Vec<String> = std::env::var("STEAMY_CLIPS").expect("STEAMY_CLIPS").split(';').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect();
        let mut rep = vec![];
        for c in &clips {
            let t0 = std::time::Instant::now();
            let env = match crate::decode::envelope(c, |_| {}) { Ok(e) => e, Err(e) => { println!("{c}: no sound ({e})"); continue } };
            let p = crate::autoscript::AutoParams { toy: "vibrate".into(), ..Default::default() };
            let (pts, note, _) = crate::autoscript::generate_with_note(&env, &p);
            let mut v = json!({ "actions": pts.iter().map(|(t, q)| json!({ "at": t, "pos": q })).collect::<Vec<_>>(), "metadata": {} });
            add_steamy(&mut v, "vibe", "beat", None);
            let fun = to_funscript(&v);
            let plain_ok = check_plain(&fun).is_ok();
            let feel = same_feel(&dots(&v), &dots(&fun)).map(|_| "same".to_string()).unwrap_or_else(|e| e);
            // what a player can find again from the plain file alone
            let again = steamy_part("vibe", "?", &dots(&fun), &fun["metadata"], None, None);
            let (h1, h2) = (v["steamy"]["hits"].as_array().cloned().unwrap_or_default(), again["hits"].as_array().cloned().unwrap_or_default());
            let same_hits = h1.iter().zip(&h2).filter(|(a, b)| a == b).count();
            let shapes = |h: &[Value]| { let mut m = std::collections::BTreeMap::new(); for x in h { *m.entry(x["shape"].as_str().unwrap_or("?").to_string()).or_insert(0) += 1; } m };
            // a player without the steamy part guesses the toy from the shape of the line (steamytoy's own guess, no name hint)
            let guess_vib = crate::cmd::gen_tab::handmade_vib(&fun.to_string(), None);
            let (sz_s, sz_f) = (v.to_string().len(), fun.to_string().len());
            // the clip's handmade funscript
            let hand = std::path::Path::new(c).with_extension("funscript");
            let hand_rep = from_funscript(&hand).map(|h| { let st = &h["steamy"]; let d = dots(&h);
                json!({ "points": d.len(), "toy_inside": st["toy"], "guess_vib": std::fs::read_to_string(&hand).map(|t| crate::cmd::gen_tab::handmade_vib(&t, None)).unwrap_or(false),
                        "hits": st["hits"].as_array().map(|x| x.len()), "fastest": st["safety"]["fastest"], "parts": st["parts"].as_array().map(|x| x.len()),
                        "has_chapters": h["metadata"]["chapters"].as_array().is_some_and(|x| !x.is_empty()) }) });
            let r = json!({ "clip": std::path::Path::new(c).file_name().unwrap().to_string_lossy(), "note": note, "secs": t0.elapsed().as_secs(),
                "beat": { "points": pts.len(), "hits": h1.len(), "hits_found_again": h2.len(), "hits_identical": same_hits, "shapes": shapes(&h1),
                          "safety_same": v["steamy"]["safety"] == again["safety"], "plain_ok": plain_ok, "feel": feel, "guess_vib_from_plain": guess_vib,
                          "bytes_steamy": sz_s, "bytes_fun": sz_f },
                "handmade": hand_rep });
            println!("{r}");
            rep.push(r);
        }
        if let Ok(o) = std::env::var("STEAMY_OUT") { std::fs::write(o, serde_json::to_string_pretty(&rep).unwrap()).unwrap(); }
    }
    /// (1.128.0, TODO 179) a save over a draft keeps the old one as the last good copy; a file outside steamytoy's data gets none.
    /// STEAMYTOY_PROFILE=<an empty temp folder> cargo test --lib -- --ignored safe_saves_keep_the_last_good
    #[test]
    #[ignore]
    fn safe_saves_keep_the_last_good() {
        let d = crate::store::data_dir().join("drafts"); std::fs::create_dir_all(&d).unwrap();
        assert!(crate::store::profile().is_some(), "set STEAMYTOY_PROFILE");
        let f = d.join("Clip.steamyscript");
        write_safe(&f, r#"{"actions":[{"at":0,"pos":10}]}"#).unwrap();
        write_safe(&f, r#"{"actions":[{"at":0,"pos":90}]}"#).unwrap();
        let k = last_good_of(&f).expect("inside the data");
        assert!(std::fs::read_to_string(&k).unwrap().contains("\"pos\":10"));
        assert!(std::fs::read_to_string(&f).unwrap().contains("\"pos\":90"));
        assert!(last_good_of(&std::env::temp_dir().join("elsewhere.funscript")).is_none());
        assert!(!tmp_of(&f).exists());
    }
    /// funscript that feels the same. STEAMY_SCRIPTS=<folder> cargo test --lib -- --ignored --nocapture every_funscript_there_and_back
    #[test]
    #[ignore]
    fn every_funscript_there_and_back() {
        let dir = std::env::var("STEAMY_SCRIPTS").expect("STEAMY_SCRIPTS");
        let (mut n, mut bad) = (0, 0);
        let mut stack = vec![std::path::PathBuf::from(dir)];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(&d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() { stack.push(p); continue; }
                if !p.to_string_lossy().to_lowercase().ends_with(".funscript") { continue; }
                let Some(orig) = read(&p) else { continue };
                if orig["actions"].as_array().map_or(true, |a| a.len() < 2) { continue; }
                n += 1;
                let r = (|| -> Result<(), String> {
                    let mut ss = from_funscript(&p).ok_or("could not read")?;
                    let toy = toy_inside(&ss).unwrap_or("vibrate").to_string();
                    add_steamy(&mut ss, &toy, "fun", None);
                    let back = to_funscript(&ss);
                    check_plain(&back)?;
                    same_feel(&dots(&to_funscript(&orig)), &dots(&back))?;
                    Ok(())
                })();
                if let Err(e) = r { bad += 1; println!("BAD {}: {e}", p.file_name().unwrap().to_string_lossy()); }
            }
        }
        println!("{n} funscripts, {bad} BAD");
        assert_eq!(bad, 0);
    }
}
