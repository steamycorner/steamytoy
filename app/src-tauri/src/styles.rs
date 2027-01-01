//! (1.190.0, TODO 270 + 271; the user: "they have to save as seperate files and dont collide into each other") every style of yours is a
//! file of its own: `<data>\styles\beat\<name>.steamystyle` and `<data>\styles\hero\<name>.steamystyle`. The list in the settings stays:
//! it holds the order, and it's a second copy. Before, all of them stood only in there.
//! A file knows its style by the id inside, so a rename moves the file, and two styles never share one.
use crate::autoscript::{Style, WAYS};
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "styles";
/// where the file of a deleted style goes; Undo takes it out again
pub const GONE: &str = "deleted styles";
const EXT: &str = "steamystyle";

pub fn folder(data: &Path, way: &str) -> PathBuf { data.join(FOLDER).join(if way.is_empty() { "beat" } else { way }) }

/// The files in one folder, each with what's in it (a broken one is left out and left alone)
fn read_in(dir: &Path) -> Vec<(PathBuf, Style)> {
    let mut v: Vec<PathBuf> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|x| x.eq_ignore_ascii_case(EXT))).collect();
    v.sort();
    v.into_iter().filter_map(|p| read_own(&p).map(|s| (p, s))).collect()
}
/// one of ours: checked like a shared one, but it keeps its id
fn read_own(p: &Path) -> Option<Style> {
    let mut s = Style::read_file(p).ok()?;
    let id = serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(p).ok()?).ok()?["id"].as_str().unwrap_or("").to_string();
    if id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric()) { s.id = id; }
    Some(s)
}
/// what a file holds (never a word Windows can't use as a name)
fn text_of(s: &Style) -> String {
    let mut c = s.clone().cleaned(); c.id = s.id.clone(); serde_json::to_string_pretty(&c).unwrap_or_default()
}
fn stem_of(s: &Style) -> String { safe_stem(&s.clone().cleaned().name) }
/// a name as a file's name (never a word Windows can't use)
pub fn safe_stem(n: &str) -> String {
    let n = n.trim_end_matches(['.', ' ']).to_string();
    let head = n.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    let taken = ["CON", "PRN", "AUX", "NUL"].contains(&head.as_str()) || head.len() == 4 && (head.starts_with("COM") || head.starts_with("LPT")) && head.ends_with(|c: char| c.is_ascii_digit());
    if n.is_empty() { "Style".into() } else if taken { format!("_{n}") } else { n }
}
/// the name this style's file should have, beside files that belong to others
fn place(dir: &Path, s: &Style, own: Option<&Path>, others: &[PathBuf]) -> PathBuf {
    let stem = stem_of(s); let same = |a: &Path, b: &Path| a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase();
    (1..).map(|n| dir.join(if n == 1 { format!("{stem}.{EXT}") } else { format!("{stem} ({n}).{EXT}") }))
        .find(|p| own.is_some_and(|o| same(o, p)) || !others.iter().any(|o| same(o, p)) && !p.exists()).unwrap()
}
fn new_id(n: usize) -> String {
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("s{:x}{n:x}", t as u64)
}

/// The start: a style that's only a file comes into the list, every style has an id. `sync` writes the ones that are only in the list.
pub fn bring_in(data: &Path, list: &mut Vec<Style>) {
    let mut seen = std::collections::HashSet::new();
    for (i, s) in list.iter_mut().enumerate() { if s.id.is_empty() || !seen.insert(s.id.clone()) { s.id = new_id(i); seen.insert(s.id.clone()); } }
    for way in WAYS {
        for (p, mut s) in read_in(&folder(data, way)) {
            if !s.id.is_empty() && seen.contains(&s.id) {
                // (an older steamytoy saved the list meanwhile: it drops what it doesn't know, the file still has it)
                if let Some(x) = list.iter_mut().find(|x| x.id == s.id) {
                    if !way.is_empty() { x.way = way.into(); }
                    x.no_feel |= s.no_feel; if x.treats.is_none() { x.treats = s.treats; } if x.hero.is_none() { x.hero = s.hero; } if x.fix.is_none() { x.fix = s.fix; }
                }
                continue;
            }
            s.way = way.into();   // (the folder says what it's for)
            if s.id.is_empty() {
                s.id = new_id(list.len());
                if let Err(e) = crate::sfile::write_safe(&p, &text_of(&s)) { log::warn!("[styles] a new file couldn't be marked: {e}"); continue; }
            }
            let base = s.name.clone(); let mut n = 2;
            while list.iter().any(|x| x.way == s.way && x.name.eq_ignore_ascii_case(&s.name)) { s.name = format!("{base} ({n})"); n += 1; }
            seen.insert(s.id.clone()); list.push(s);
        }
    }
}

/// The files as the list says: new and changed ones are written, a renamed one gets its new name, one that was in `was` and isn't in
/// `now` moves to *deleted styles*. A file nobody knows (you copied it in just now) stays: the next start takes it in.
pub fn sync(data: &Path, was: &[Style], now: &[Style]) -> std::io::Result<()> {
    let mut bad = None;
    for way in WAYS {
        let dir = folder(data, way); let mut files = read_in(&dir);
        let mine: Vec<&Style> = now.iter().filter(|s| (if WAYS.contains(&s.way.as_str()) { s.way.as_str() } else { "" }) == way && !s.id.is_empty()).collect();
        for (p, s) in files.clone() {
            if s.id.is_empty() || mine.iter().any(|m| m.id == s.id) || !was.iter().any(|w| w.id == s.id) { continue; }
            if let Err(e) = put_away(data, &p, &s.id) { bad = Some(e); } else { files.retain(|(q, _)| *q != p); }
        }
        if !mine.is_empty() { std::fs::create_dir_all(&dir)?; }
        for s in mine {
            let own = files.iter().find(|(_, f)| f.id == s.id).map(|(p, _)| p.clone());
            let others: Vec<PathBuf> = files.iter().filter(|(_, f)| f.id != s.id).map(|(p, _)| p.clone()).collect();
            let (to, text) = (place(&dir, s, own.as_deref(), &others), text_of(s));
            let r = (|| {
                if let Some(o) = own.as_ref().filter(|o| **o != to) { std::fs::rename(o, &to)?; }
                if std::fs::read_to_string(&to).ok().as_deref() != Some(text.as_str()) { crate::sfile::write_safe(&to, &text)?; }
                Ok::<_, std::io::Error>(())
            })();
            if let Err(e) = r { bad = Some(e); continue; }
            files.retain(|(_, f)| f.id != s.id); files.push((to, s.clone()));
            let _ = std::fs::remove_file(gone_file(data, &s.id));   // (Undo: it's back)
        }
    }
    bad.map_or(Ok(()), Err)
}
fn gone_file(data: &Path, id: &str) -> PathBuf { data.join(GONE).join(format!("{id}.{EXT}")) }
fn put_away(data: &Path, p: &Path, id: &str) -> std::io::Result<()> {
    std::fs::create_dir_all(data.join(GONE))?;
    let to = gone_file(data, id); let _ = std::fs::remove_file(&to);
    std::fs::rename(p, to)?;
    if let Some(k) = crate::sfile::last_good_in(data, p) { let _ = std::fs::remove_file(k); }
    Ok(())
}
pub fn count(data: &Path) -> usize { WAYS.iter().map(|w| read_in(&folder(data, w)).len()).sum() }

#[cfg(test)]
mod tests {
    use super::*;
    fn st(id: &str, name: &str, way: &str) -> Style { Style { id: id.into(), name: name.into(), way: way.into(), made_for: "vibrate".into(), ..Default::default() } }
    fn names(d: &Path, way: &str) -> Vec<String> { read_in(&folder(d, way)).iter().map(|(p, _)| p.file_name().unwrap().to_string_lossy().into_owned()).collect() }

    /// (1.204.0) Fix's styles: a folder of their own, the values kept in range, back from the file
    #[test]
    fn fix_has_its_own_styles() {
        let d = std::env::temp_dir().join(format!("steamytoy-fixstyles-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        let mut l = vec![st("a", "Mine", ""), st("b", "Mine", "fix")];
        l[1].fix = Some(serde_json::json!({ "set": { "tiny": false, "evil": true, "numb": 3 }, "thrust": 7, "lo": 0.2, "shape": "own", "own": { "id": "u-1", "name": "Mine", "points": [[-60, 0], [0, 100], [160, 0]] }, "width": 999, "junk": "x" }));
        sync(&d, &[], &l).unwrap(); assert_eq!((names(&d, "").len(), names(&d, "fix")), (1, vec!["Mine.steamystyle".to_string()])); assert_eq!(count(&d), 2);
        let mut back = vec![]; bring_in(&d, &mut back); let f = back.iter().find(|s| s.way == "fix").unwrap().fix.clone().unwrap();
        assert_eq!((&f["set"], &f["thrust"], &f["lo"], &f["width"], &f["shape"]), (&serde_json::json!({ "tiny": false }), &serde_json::json!(1.0), &serde_json::json!(0.2), &serde_json::json!(300.0), &serde_json::json!("own")));
        assert!(f["own"]["points"].as_array().unwrap().len() == 3 && f.get("junk").is_none());
        // one with a shape nobody knows, or a drawn one without its points, starts as the stroke
        assert!(crate::autoscript::clean_fix(&serde_json::json!({ "shape": "own" })).unwrap().get("shape").is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
    /// the user: "they have to save as seperate files and dont collide into each other"
    #[test]
    fn every_style_is_a_file_of_its_own() {
        let d = std::env::temp_dir().join(format!("steamytoy-styles-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        let mut l = vec![st("a", "My PMVs", ""), st("b", "My PMVs", "hero"), st("c", "CON", ""), st("e", "Late...", "")];
        l[1].hero = Some(serde_json::json!({ "w": 120, "s": 4 }));
        sync(&d, &[], &l).unwrap();
        assert_eq!(names(&d, ""), ["Late.steamystyle", "My PMVs.steamystyle", "_CON.steamystyle"]); assert_eq!(names(&d, "hero"), ["My PMVs.steamystyle"]);
        // one changed, one renamed (only the case, too), one deleted: the others stay as they are
        let was = l.clone(); l[0].name = "my pmvs".into(); l[1].name = "Hero night".into(); l.remove(2);
        sync(&d, &was, &l).unwrap();
        assert_eq!(names(&d, ""), ["Late.steamystyle", "my pmvs.steamystyle"]); assert_eq!(names(&d, "hero"), ["Hero night.steamystyle"]);
        assert!(gone_file(&d, "c").exists());
        assert_eq!(read_own(&folder(&d, "hero").join("Hero night.steamystyle")).unwrap().hero, Some(serde_json::json!({ "w": 120.0, "s": 4 })));
        // Undo
        let now = l.clone(); l.push(st("c", "CON", "")); sync(&d, &now, &l).unwrap();
        assert!(!gone_file(&d, "c").exists() && names(&d, "").len() == 3);
        // two that swap their names in one go never lose one
        let was = l.clone(); l[0].name = "Late".into(); l[2].name = "my pmvs".into(); sync(&d, &was, &l).unwrap(); assert_eq!(names(&d, "").len(), 3);
        // the settings are lost, the files bring all of them back; a file somebody copied in comes along, under a free name
        std::fs::write(folder(&d, "").join("from a friend.steamystyle"), r#"{"steamytoy_style":1,"name":"CON","settings":{}}"#).unwrap();
        std::fs::write(folder(&d, "").join("broken.steamystyle"), "{").unwrap();
        sync(&d, &l, &l).unwrap();
        let mut back = vec![]; bring_in(&d, &mut back);
        assert_eq!(back.len(), 5); assert!(back.iter().all(|s| !s.id.is_empty())); assert!(back.iter().any(|s| s.name == "CON (2)"));
        assert_eq!(back.iter().filter(|s| s.way == "hero").count(), 1);
        let n = back.len(); bring_in(&d, &mut back); assert_eq!(back.len(), n, "only once");
        // an older version in between forgets what it doesn't know: the files bring it back
        let full = back.clone(); for s in back.iter_mut() { s.way.clear(); s.hero = None; } bring_in(&d, &mut back);
        assert!(full.iter().zip(&back).all(|(a, b)| a.way == b.way && a.hero == b.hero), "Hero's stay Hero's");
        assert!(folder(&d, "").join("broken.steamystyle").exists());
        let _ = std::fs::remove_dir_all(&d);
    }

    /// the way through the settings: saved, started again, without the settings file
    #[test]
    fn the_settings_write_the_files() {
        let d = std::env::temp_dir().join(format!("steamytoy-styles-set-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        // from 1.189: no id, no files
        std::fs::write(d.join("settings.json"), r#"{"auto_styles":[{"steamytoy_style":1,"name":"My PMVs","made_for":"vibrate","settings":{"density":0.4}}],"auto_style_default":{"vibrate":"My PMVs"}}"#).unwrap();
        let s = crate::store::SettingsStore::load(&d);
        assert_eq!(names(&d, ""), ["My PMVs.steamystyle"]); assert!(d.join(crate::store::BEFORE_STYLES).exists());
        s.update(|x| x.auto_styles.push(st("n", "Night", "hero")));
        assert_eq!(names(&d, "hero"), ["Night.steamystyle"]);
        s.update(|x| { x.auto_styles.remove(0); });
        assert_eq!(count(&d), 1);
        drop(s); std::fs::remove_file(d.join("settings.json")).unwrap();
        let s = crate::store::SettingsStore::load(&d);
        assert_eq!(s.get().auto_styles.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["Night"]);
        let _ = std::fs::remove_dir_all(&d);
    }
}
