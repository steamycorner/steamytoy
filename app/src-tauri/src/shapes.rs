//! (1.198.0, TODO 292; the user: "I want to be able to draw my own hit shape and save it.") the hit shapes you draw yourself. One is a short
//! list of points: ms from the beat (before it = negative) and % of the hit's strength, drawn at 80 ms *How thick each hit is*.
//! Each is a file of its own, `<data>\shapes\<name>.steamyshape`, like the styles; the settings hold the order and a second copy. Every script
//! and every style keeps its own copy (`AutoParams.shape_own`), so a shape that's changed or deleted never changes what was made with it.
//! Points come from files too, so `OwnShape::read` checks them the same way everywhere.
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "shapes";
pub const GONE: &str = "deleted shapes";
const EXT: &str = "steamyshape";
/// how far a shape may reach (ms), how many points it has
pub const REACH: (i32, i32) = (-200, 400);
pub const POINTS: (usize, usize) = (3, 16);
/// the thickness it's drawn at
pub const DRAWN: f64 = 80.0;
const NAME: usize = 24;

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct OwnShape {
    /// "u-…": never used twice; scripts and styles point at it
    pub id: String,
    pub name: String,
    pub points: Vec<[i32; 2]>,
}
impl OwnShape {
    /// Checked, or None: 3 to 16 points, forward in time, in reach, 0 … 100 %, silent at both ends, and a hit in it
    pub fn read(v: &Value) -> Option<Self> {
        let id = v["id"].as_str().filter(|s| s.len() <= 40 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))?.to_string();
        let name: String = v["name"].as_str().unwrap_or("").chars().filter(|c| !c.is_control() && !r#"<>:"/\|?*"#.contains(*c)).take(NAME).collect();
        let name = if name.trim().is_empty() { "My shape".to_string() } else { name.trim().to_string() };
        let raw = v["points"].as_array().filter(|a| (POINTS.0..=POINTS.1).contains(&a.len()))?;
        let mut points = Vec::with_capacity(raw.len());
        for q in raw {
            let (t, y) = (q.get(0)?.as_f64()?, q.get(1)?.as_f64()?);
            if !t.is_finite() || !y.is_finite() || t < REACH.0 as f64 - 0.5 || t > REACH.1 as f64 + 0.5 { return None; }
            points.push([t.round() as i32, y.round().clamp(0.0, 100.0) as i32]);
        }
        let n = points.len() - 1; points[0][1] = 0; points[n][1] = 0;
        if points.windows(2).any(|w| w[1][0] <= w[0][0]) || points[n][0] <= 0 || points.iter().all(|p| p[1] < 40) { return None; }
        Some(Self { id, name, points })
    }
    pub fn json(&self) -> Value { serde_json::to_value(self).unwrap_or(Value::Null) }
    /// as (ms from the beat, share of the strength) at thickness `w`: the part after the beat gets longer or shorter with it, the soft start
    /// keeps its length (as with the built-in ones). Never thinner than a motor can follow
    pub fn at(&self, w: f64) -> Vec<(f64, f64)> {
        let end = self.points.last().map_or(1, |p| p[0]).max(1) as f64;
        let k = (w / DRAWN).max((120.0 / end).min(1.0)).max(70.0 / end);   // (thinner and a motor misses every fourth hit)
        let mut v: Vec<(f64, f64)> = Vec::with_capacity(self.points.len() + 1);
        if self.points[0][0] > 0 { v.push((0.0, 0.0)); }
        for (i, p) in self.points.iter().enumerate() {
            let (t, y) = (p[0] as f64, p[1] as f64 / 100.0);
            // (a point on the beat itself: without room for the soft start the hit goes straight up to it)
            if t > 0.0 && i > 0 && self.points[i - 1][0] < 0 { let (a, b) = (self.points[i - 1][0] as f64, self.points[i - 1][1] as f64 / 100.0); v.push((0.0, b + (y - b) * -a / (t - a))); }
            v.push((if t > 0.0 { t * k } else { t }, y));
        }
        v
    }
}
impl<'de> Deserialize<'de> for OwnShape {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> { Self::read(&Value::deserialize(d)?).ok_or_else(|| serde::de::Error::custom("not a hit shape")) }
}
/// a script's own copy: a broken one is no reason to lose the rest of its settings
pub fn maybe<'de, D: Deserializer<'de>>(d: D) -> Result<Option<OwnShape>, D::Error> { Ok(OwnShape::read(&Value::deserialize(d)?)) }
pub fn all<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<OwnShape>, D::Error> { Ok(Value::deserialize(d)?.as_array().into_iter().flatten().filter_map(OwnShape::read).collect()) }

// ---- what a drawn shape feels like, from the engine's own sums

/// a row of hits with this shape: (the line in ms and 0 … 100, how long it is)
pub fn row(s: &OwnShape, w: f64, gap: f64, n: usize) -> (Vec<(f64, f64)>, f64) {
    const STRONG: [f64; 8] = [100.0, 70.0, 100.0, 85.0, 100.0, 60.0, 100.0, 75.0];
    let (mut out, mut end) = (vec![(0.0, 0.0)], 0.0);
    for i in 0..n {
        let (t, mut one) = (200.0 + i as f64 * gap, vec![]);
        end = crate::rhythm::hits::draw_shape(&mut one, crate::rhythm::hits::Sh::Own(s), t, STRONG[i % 8], w, (t - end).max(1.0), gap - 40.0) + 40.0;
        for q in one { if q.0 > out[out.len() - 1].0 { out.push(q); } }
    }
    let len = 200.0 + n as f64 * gap; if out[out.len() - 1].0 < len { out.push((len, 0.0)); }
    (out, len)
}
/// what the toy is really told for one full hit: [ms from the beat, %] every 10 ms, and how far that rises out of what was just before (0 … 100)
pub fn told(s: &OwnShape, w: f64) -> (Vec<[i32; 2]>, i32) {
    let mut line = vec![(0.0, 0.0)];
    for i in 0..3 { crate::rhythm::hits::draw_shape(&mut line, crate::rhythm::hits::Sh::Own(s), 700.0 + i as f64 * 1500.0, 100.0, w, 400.0, 1000.0); }
    let c = crate::motor::run_with(&line, false); let at = |t: i32| c.get(((2200 + t) / 10).max(0) as usize).map_or(0.0, |x| x.1);
    let steps: Vec<[i32; 2]> = (-20..80).map(|k| [k * 10, at(k * 10).round() as i32]).collect();
    let top = (0..8).map(|k| at(k * 10)).fold(0.0, f64::max); let low = (-11..0).map(|k| at(k * 10)).fold(100.0, f64::min);
    (steps, (top - low).clamp(0.0, 100.0).round() as i32)
}

// ---- the files

pub fn folder(data: &Path) -> PathBuf { data.join(FOLDER) }
fn read_in(dir: &Path) -> Vec<(PathBuf, OwnShape)> {
    let mut v: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|x| x.eq_ignore_ascii_case(EXT)) && p.metadata().is_ok_and(|m| m.len() < 16 * 1024)).collect();
    v.sort();
    v.into_iter().filter_map(|p| { let s = OwnShape::read(&serde_json::from_str(&std::fs::read_to_string(&p).ok()?).ok()?)?; Some((p, s)) }).collect()
}
fn text_of(s: &OwnShape) -> String { let mut v = s.json(); v["steamytoy_shape"] = 1.into(); serde_json::to_string_pretty(&v).unwrap_or_default() }
fn place(dir: &Path, s: &OwnShape, own: Option<&Path>) -> PathBuf {
    let stem = crate::styles::safe_stem(&s.name); let same = |a: &Path, b: &Path| a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase();
    (1..).map(|n| dir.join(if n == 1 { format!("{stem}.{EXT}") } else { format!("{stem} ({n}).{EXT}") })).find(|p| own.is_some_and(|o| same(o, p)) || !p.exists()).unwrap()
}
/// The start: a shape that's only a file comes into the list; ids and names stay one of a kind
pub fn bring_in(data: &Path, list: &mut Vec<OwnShape>) {
    let mut ids = std::collections::HashSet::new(); list.retain(|s| ids.insert(s.id.clone()));
    if data.as_os_str().is_empty() { return; }
    for (_, mut s) in read_in(&folder(data)) {
        if !ids.insert(s.id.clone()) { continue; }
        let base: String = s.name.chars().take(NAME - 4).collect(); let mut n = 2;
        while list.iter().any(|x| x.name.eq_ignore_ascii_case(&s.name)) { s.name = format!("{base} {n}"); n += 1; }
        list.push(s);
    }
}
/// The files as the list says. One that was in `was` and isn't in `now` waits in *deleted shapes*; a file nobody knows stays
pub fn sync(data: &Path, was: &[OwnShape], now: &[OwnShape]) -> std::io::Result<()> {
    let (dir, mut bad) = (folder(data), None); let files = read_in(&dir);
    for (p, s) in &files {
        if now.iter().any(|m| m.id == s.id) || !was.iter().any(|w| w.id == s.id) { continue; }
        let r = (|| { std::fs::create_dir_all(data.join(GONE))?; let to = data.join(GONE).join(format!("{}.{EXT}", s.id)); let _ = std::fs::remove_file(&to); std::fs::rename(p, to) })();
        if let Err(e) = r { bad = Some(e); }
    }
    if !now.is_empty() { std::fs::create_dir_all(&dir)?; }
    for s in now {
        let own = files.iter().find(|(_, f)| f.id == s.id).map(|x| x.0.clone()); let (to, text) = (place(&dir, s, own.as_deref()), text_of(s));
        let r = (|| {
            if let Some(o) = own.as_ref().filter(|o| **o != to) { std::fs::rename(o, &to)?; }
            if std::fs::read_to_string(&to).ok().as_deref() != Some(text.as_str()) { crate::sfile::write_safe(&to, &text)?; }
            Ok::<_, std::io::Error>(())
        })();
        if let Err(e) = r { bad = Some(e); continue; }
        let _ = std::fs::remove_file(data.join(GONE).join(format!("{}.{EXT}", s.id)));   // (Undo: it's back)
    }
    bad.map_or(Ok(()), Err)
}
pub fn count(data: &Path) -> usize { read_in(&folder(data)).len() }

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;
    pub(crate) fn shape(id: &str, name: &str, points: Value) -> OwnShape { OwnShape::read(&json!({ "id": id, "name": name, "points": points })).unwrap() }
    /// a late top, a plateau, a slow wave, a double, all of it in 200 ms before and 400 after
    pub(crate) fn drawn() -> Vec<OwnShape> { vec![
        shape("u-1", "Bloom", json!([[-130, 0], [-70, 16], [-1, 30], [0, 100], [45, 100], [95, 52], [180, 26], [270, 0]])),
        shape("u-2", "Late", json!([[-20, 0], [0, 60], [50, 100], [160, 0]])),
        shape("u-3", "Plateau", json!([[-10, 0], [0, 100], [200, 100], [260, 0]])),
        shape("u-4", "Tiny", json!([[-1, 0], [0, 100], [20, 0]])),
        shape("u-5", "Two", json!([[-1, 0], [0, 100], [60, 100], [70, 5], [130, 5], [140, 70], [220, 70], [230, 0]])),
        shape("u-6", "Long", json!([[-200, 0], [-100, 10], [0, 100], [200, 60], [400, 0]])),
    ] }

    #[test]
    fn only_a_real_shape_comes_in() {
        let ok = |p: Value| OwnShape::read(&json!({ "id": "u-1", "name": "x", "points": p })).is_some();
        assert!(ok(json!([[-10, 0], [0, 100], [80, 0]])));
        for p in [json!([]), json!([[0, 0], [10, 100]]), json!([[0, 0], [10, 100], [10, 0]]), json!([[0, 0], [30, 100], [20, 50], [40, 0]]), json!([[-900, 0], [0, 100], [80, 0]]), json!([[-10, 0], [0, 100], [9e9, 0]]), json!([[-10, 0], [0, "a"], [80, 0]]), json!([[-10, 0], [0, 5], [80, 0]]), json!([[-80, 0], [-40, 100], [-10, 0]]), json!("x"),
            Value::Array((0..30).map(|i| json!([i, 50])).collect())] { assert!(!ok(p.clone()), "{p}"); }
        assert!(OwnShape::read(&json!({ "id": "../x", "name": "x", "points": [[-10, 0], [0, 100], [80, 0]] })).is_none());
        let s = shape("u-1", "a/b:c\nwith a very, very long name", json!([[-10, 30], [0, 100], [80, 40]]));
        assert!(s.name.chars().count() <= 24 && !s.name.contains('/')); assert_eq!((s.points[0][1], s.points[2][1]), (0, 0));
        // a script with a broken copy keeps all its other settings
        let p: crate::autoscript::AutoParams = serde_json::from_value(json!({ "density": 0.7, "beat_shape": "own", "shape_own": { "id": 5 } })).unwrap();
        assert!(p.shape_own.is_none() && p.density == 0.7);
    }
    /// thicker = a longer tail, the soft start stays, the hit stays on the beat
    #[test]
    fn thick_and_thin() {
        for s in drawn() { for w in [20.0, 80.0, 300.0] {
            let v = s.at(w); assert!(v.windows(2).all(|x| x[1].0 > x[0].0), "{} {w} {v:?}", s.name);
            assert_eq!(v[0].0, s.points[0][0] as f64); assert!(v.iter().any(|x| x.0 == 0.0), "{} {w}: nothing on the beat", s.name);
        } }
        assert_eq!(drawn()[2].at(160.0).last().unwrap().0, 520.0);
    }
    /// what the meter says comes from what the toy is told
    #[test]
    fn the_meter_knows_a_hit_from_a_hum() {
        for s in drawn() { let (steps, j) = told(&s, 80.0); println!("{} {j}", s.name); assert!(j >= 60, "{} {j}", s.name); assert!(steps.iter().any(|x| x[1] >= 80)); }
        let hum = shape("u-9", "Hum", json!([[-200, 0], [-150, 90], [100, 100], [300, 90], [400, 0]])); let (_, j) = told(&hum, 80.0); println!("hum {j}"); assert!(j < 40, "{j}");
        let (l, len) = row(&drawn()[0], 80.0, 250.0, 9); assert!(l.windows(2).all(|x| x[1].0 > x[0].0) && l.last().unwrap().0 <= len);
    }
    #[test]
    fn every_shape_is_a_file_of_its_own() {
        let d = std::env::temp_dir().join(format!("steamytoy-shapes-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        let names = || read_in(&folder(&d)).iter().map(|(p, _)| p.file_name().unwrap().to_string_lossy().into_owned()).collect::<Vec<_>>();
        let mut l = drawn()[..2].to_vec(); l.push(OwnShape { name: "CON".into(), ..drawn()[2].clone() });
        sync(&d, &[], &l).unwrap(); assert_eq!(names(), ["Bloom.steamyshape", "Late.steamyshape", "_CON.steamyshape"]);
        let was = l.clone(); l[0].name = "bloom".into(); l[0].points[3][1] = 90; let gone = l.remove(1); sync(&d, &was, &l).unwrap();
        assert_eq!(names(), ["_CON.steamyshape", "bloom.steamyshape"]); assert!(d.join(GONE).join("u-2.steamyshape").exists());
        let was = l.clone(); l.insert(1, gone); sync(&d, &was, &l).unwrap(); assert!(!d.join(GONE).join("u-2.steamyshape").exists() && names().len() == 3);
        std::fs::write(folder(&d).join("broken.steamyshape"), "{").unwrap();
        let mut back = vec![]; bring_in(&d, &mut back); assert_eq!(back.len(), 3); let n = back.clone(); bring_in(&d, &mut back); assert_eq!(back, n, "only once");
        let _ = std::fs::remove_dir_all(&d);
    }
}
