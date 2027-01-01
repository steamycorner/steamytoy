//! 1.90.0 (point 85, the user: "I exported a Pro script, but now it is there two times") – the same video in two folders is one clip.
//!
//! The database keeps one row per file, so moving, renaming and Undo work on files as before. Here those rows are put together
//! for everything that shows or plays a clip: `merged` is what steamylib lists, `Db::twins` the places of one clip.
//! The same video = the same name, kind of file and size, and the same length where both are known. No file is ever touched.

use crate::store::{Db, VideoRow};
use anyhow::Result;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

/// One more place of a clip (VideoRow::also)
#[derive(serde::Serialize, serde::Deserialize, Clone, Default, Debug, PartialEq)]
pub struct Place { pub id: i64, pub key: String, pub source: String, pub video_path: String, pub folders: String }

/// What's needed to tell whether two files are the same video
#[derive(Clone, Default, Debug)]
pub struct File { pub id: i64, pub key: String, pub source: String, pub name: String, pub path: String, pub size: i64, pub duration: f64, pub added: i64, pub folders: String }
impl File {
    fn of(r: &VideoRow) -> Self {
        File { id: r.id, key: r.key.clone(), source: r.source.clone(), name: r.name.clone(), path: r.video_path.clone(), size: r.size, duration: r.duration, added: r.added, folders: r.folders.clone() }
    }
    fn place(&self) -> Place { Place { id: self.id, key: self.key.clone(), source: self.source.clone(), video_path: self.path.clone(), folders: self.folders.clone() } }
}

/// Can the folder of this file be reached? Asked once per folder; a drive that's off is asked once for all of its folders
#[derive(Default)]
struct There(HashMap<PathBuf, bool>);
impl There {
    fn is(&mut self, file: &str) -> bool {
        let p = Path::new(file);
        let root: PathBuf = p.components().take_while(|c| !matches!(c, std::path::Component::Normal(_))).collect();
        if !*self.0.entry(root.clone()).or_insert_with(|| root.as_os_str().is_empty() || root.is_dir()) { return false; }
        let Some(d) = p.parent().map(Path::to_path_buf) else { return false };
        *self.0.entry(d.clone()).or_insert_with(|| d.is_dir())
    }
}

/// The files that are one video, as lists of places in `files`. Only where there are two or more. The first one stands for the
/// clip: the one steamylib has known the longest, and one that can be reached goes before one that can't.
pub fn groups(files: &[File]) -> Vec<Vec<usize>> {
    let mut by: HashMap<(String, String, i64), Vec<usize>> = HashMap::new();
    for (i, f) in files.iter().enumerate().filter(|(_, f)| f.size > 0) {
        let ext = Path::new(&f.path).extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        by.entry((f.name.to_lowercase(), ext, f.size)).or_default().push(i);
    }
    let (mut out, mut there): (Vec<Vec<usize>>, There) = (vec![], There::default());
    for l in by.into_values().filter(|l| l.len() > 1) {
        let mut sets: Vec<Vec<usize>> = vec![];
        for i in l {
            let fits = |s: &Vec<usize>| s.iter().all(|j| { let (a, b) = (files[i].duration, files[*j].duration); a <= 0.0 || b <= 0.0 || (a - b).abs() < 0.5 });
            match sets.iter_mut().find(|s| fits(s)) { Some(s) => s.push(i), None => sets.push(vec![i]) }
        }
        for mut s in sets.into_iter().filter(|s| s.len() > 1) {
            s.sort_by_cached_key(|i| { let f = &files[*i]; (!there.is(&f.path), f.added, f.id) });
            out.push(s);
        }
    }
    out.sort();
    out
}

fn words(a: &str, sep: char) -> Vec<String> { a.split(sep).filter(|s| !s.is_empty()).map(String::from).collect() }
/// "a,b" and "b,c" → "a,b,c"
fn both(a: &str, b: &str) -> String {
    let mut v = words(a, ',');
    for x in words(b, ',') { if !v.iter().any(|y| y.eq_ignore_ascii_case(&x)) { v.push(x); } }
    v.join(",")
}

/// Every clip once, with the scripts of all its places, its plays, stars and tags together
pub fn merged(rows: Vec<VideoRow>) -> Vec<VideoRow> {
    let files: Vec<File> = rows.iter().map(File::of).collect();
    let sets = groups(&files);
    if sets.is_empty() { return rows; }
    let (mut one, mut away): (HashMap<usize, VideoRow>, HashSet<usize>) = Default::default();
    for s in sets {
        let mut r = rows[s[0]].clone();
        for i in &s[1..] { add(&mut r, &rows[*i]); r.also.push(files[*i].place()); away.insert(*i); }
        one.insert(s[0], r);
    }
    rows.into_iter().enumerate().filter(|(i, _)| !away.contains(i)).map(|(i, r)| one.remove(&i).unwrap_or(r)).collect()
}
fn add(r: &mut VideoRow, o: &VideoRow) {
    // its script: a funscript of its own wins over a steamyscript, wherever it lies
    let own = |x: &VideoRow| !x.script_path.is_empty() && !x.auto;
    if (own(o) && !own(r)) || (r.script_path.is_empty() && !o.script_path.is_empty()) {
        r.script_path = o.script_path.clone(); r.auto = o.auto; r.speed = o.speed; r.strip = o.strip.clone(); r.script_meta = o.script_meta.clone();
    }
    // its steamyscripts: one of each kind, as for a single file (the lists belong together, entry by entry)
    let (mut kinds, mut paths) = (words(&r.autos, ','), words(&r.auto_paths, '|'));
    let mut vers: Vec<String> = r.auto_vers.split('|').map(String::from).collect(); vers.resize(kinds.len(), String::new());
    let mut svs: Vec<String> = r.auto_svs.split('|').map(String::from).collect(); svs.resize(kinds.len(), String::new());
    let (ov, os): (Vec<&str>, Vec<&str>) = (o.auto_vers.split('|').collect(), o.auto_svs.split('|').collect());
    for (i, (k, p)) in words(&o.autos, ',').into_iter().zip(words(&o.auto_paths, '|')).enumerate() {
        if kinds.contains(&k) { continue; }
        kinds.push(k); paths.push(p); vers.push(ov.get(i).unwrap_or(&"").to_string()); svs.push(os.get(i).unwrap_or(&"").to_string());
    }
    (r.autos, r.auto_paths, r.auto_vers, r.auto_svs) = (kinds.join(","), paths.join("|"), vers.join("|"), svs.join("|"));
    r.fixed_svs = both(&r.fixed_svs, &o.fixed_svs); r.fixed = both(&r.fixed, &o.fixed); r.fun_kinds = both(&r.fun_kinds, &o.fun_kinds);
    if r.choice.is_empty() { r.choice = o.choice.clone(); }
    // what you did with it
    r.plays += o.plays;
    if o.last_played > r.last_played { r.last_played = o.last_played; r.last_pos = o.last_pos; }
    r.stars = r.stars.max(o.stars); r.fav |= o.fav; r.later |= o.later; r.tags = both(&r.tags, &o.tags);
    if r.seen_mark == 0 { r.seen_mark = o.seen_mark; }
    r.hidden &= o.hidden;   // (one of them hidden, maybe because it was there twice: the clip stays in sight)
    if r.duration <= 0.0 { r.duration = o.duration; }
    if r.thumb_path.is_empty() { r.thumb_path = o.thumb_path.clone(); }
}

impl Db {
    /// steamylib's list: every clip once
    pub fn clips(&self) -> Result<Vec<VideoRow>> { Ok(merged(self.list()?)) }
    /// The clip this file belongs to
    pub fn clip_at(&self, path: &str) -> Option<VideoRow> {
        self.clips().ok()?.into_iter().find(|r| r.video_path.eq_ignore_ascii_case(path) || r.also.iter().any(|p| p.video_path.eq_ignore_ascii_case(path)))
    }
    /// The other files of this clip, out of rows that were read before
    pub fn twins_of<'a>(&self, rows: &'a [VideoRow], r: &VideoRow) -> Vec<&'a VideoRow> {
        let keys = self.twin_keys(&r.key);
        rows.iter().filter(|o| o.key != r.key && keys.contains(&o.key)).collect()
    }
    /// Every place of the clip with this key, the one that stands for it first. Empty = steamylib doesn't know the key
    pub fn twins(&self, key: &str) -> Vec<File> {
        let files: Vec<File> = {
            let c = self.conn.lock();
            let Ok(mut st) = c.prepare("SELECT v.id,v.key,v.source,v.name,v.video_path,v.size,v.duration,v.added,COALESCE(f.folders,'') FROM videos v LEFT JOIN item_folders f ON f.key=v.key
                WHERE v.key=?1 OR v.size=(SELECT size FROM videos WHERE key=?1)") else { return vec![] };
            let rows = st.query_map([key], |r| Ok(File { id: r.get(0)?, key: r.get(1)?, source: r.get(2)?, name: r.get(3)?, path: r.get(4)?, size: r.get(5)?, duration: r.get(6)?, added: r.get(7)?, folders: r.get(8)? }));
            rows.map(|r| r.filter_map(|x| x.ok()).collect()).unwrap_or_default()
        };
        match groups(&files).into_iter().find(|g| g.iter().any(|i| files[*i].key == key)) {
            Some(g) => g.into_iter().map(|i| files[i].clone()).collect(),
            None => files.into_iter().filter(|f| f.key == key).collect(),
        }
    }
    /// … only their keys. A star, a tag, a play position set on the clip goes to each of them
    pub fn twin_keys(&self, key: &str) -> Vec<String> {
        let v: Vec<String> = self.twins(key).into_iter().map(|f| f.key).collect();
        if v.is_empty() { vec![key.to_string()] } else { v }
    }
    /// The saved steamyscripts of all places, one of each kind (the place that stands for the clip first)
    pub fn clip_autos(&self, key: &str) -> Vec<(String, String)> {
        let keys = self.twin_keys(key);
        let mut v = self.autos(&keys[0]);
        for k in &keys[1..] { for a in self.autos(k) { if !v.iter().any(|x| x.0 == a.0) { v.push(a); } } }
        v.sort_by_key(|(k, _)| (crate::autoscript::KINDS.iter().position(|x| *x == crate::autoscript::kind_of_slot(k)).unwrap_or(9), crate::autoscript::way_rank(k)));
        v
    }
    /// (videos, favorites, per-video settings, played) with every clip counted once
    pub fn counts_once(&self) -> Result<(i64, i64, i64, i64)> {
        let (mut v, mut f, mut s, mut p) = self.counts()?;
        let rows = self.list()?; let clips = merged(rows.clone()); let set = self.all_video_settings()?;
        let n = |l: &[VideoRow], x: &dyn Fn(&VideoRow) -> bool| l.iter().filter(|r| x(r)).count() as i64;
        let played = |r: &VideoRow| r.plays > 0 || r.last_played > 0 || r.last_pos > 0.0;
        v -= (rows.len() - clips.len()) as i64; f -= n(&rows, &|r| r.fav) - n(&clips, &|r| r.fav); p -= n(&rows, &played) - n(&clips, &played);
        for c in clips.iter().filter(|c| !c.also.is_empty()) { s -= (std::iter::once(&c.key).chain(c.also.iter().map(|a| &a.key)).filter(|k| set.contains_key(*k)).count() as i64 - 1).max(0); }
        Ok((v, f, s, p))
    }
    pub fn newest_id(&self) -> i64 { self.conn.lock().query_row("SELECT COALESCE(MAX(id),0) FROM videos", [], |r| r.get(0)).unwrap_or(0) }

    /// At the end of a sync, before the rows of files that are gone leave: what you did with the clip is written to each of its
    /// places, so it stays when one of them is deleted or moved in Explorer. `gone` = the keys that leave now, `before` = the
    /// newest row from before this sync.
    pub fn settle_twins(&self, gone: &HashSet<String>, before: i64) -> Result<()> {
        let rows = self.list()?;
        for g in groups(&rows.iter().map(File::of).collect::<Vec<_>>()) {
            let (left, here): (Vec<usize>, Vec<usize>) = g.iter().copied().partition(|i| gone.contains(&rows[*i].key));
            let Some(first) = here.first() else { continue };
            let mut all = rows[g[0]].clone();
            for i in &g[1..] { add(&mut all, &rows[*i]); }
            let old: Vec<&VideoRow> = g.iter().map(|i| &rows[*i]).filter(|r| r.id <= before).collect();
            for r in here.iter().map(|i| &rows[*i]) {
                if all.stars > r.stars { self.set_stars(&r.key, all.stars)?; } else if all.fav && !r.fav { self.set_fav(&r.key, true)?; }
                if words(&all.tags, ',').len() > words(&r.tags, ',').len() { self.set_tags(&r.key, &words(&all.tags, ','))?; }
                if all.later && !r.later { self.set_later(&r.key, true)?; }
                if r.seen_mark == 0 && all.seen_mark != 0 { self.set_seen(&r.key, all.seen_mark)?; }
                if r.choice.is_empty() && !all.choice.is_empty() { self.set_script_choice(&r.key, &all.choice)?; }
                if r.duration <= 0.0 && all.duration > 0.0 { self.set_duration(&r.key, all.duration)?; }
                // (a new copy of a clip you hid doesn't bring it back)
                if r.id > before && !r.hidden && !old.is_empty() && old.iter().all(|o| o.hidden) { self.set_hidden(&r.key, true)?; }
                for o in g.iter().map(|i| &rows[*i]).filter(|o| o.key != r.key) {
                    self.conn.lock().execute("INSERT OR IGNORE INTO video_settings (key,json) SELECT ?1,json FROM video_settings WHERE key=?2", [&r.key, &o.key])?;
                }
            }
            for o in left.iter().map(|i| &rows[*i]).filter(|o| o.plays > 0 || o.last_played > 0) {
                self.conn.lock().execute("UPDATE videos SET plays=plays+?2, last_pos=CASE WHEN ?3>last_played THEN ?4 ELSE last_pos END, last_played=MAX(last_played,?3) WHERE key=?1",
                    rusqlite::params![rows[*first].key, o.plays, o.last_played, o.last_pos])?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn db(n: &str) -> (PathBuf, Db) {
        let d = std::env::temp_dir().join(format!("steamytoy-twins-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d);
        for s in ["old", "new", "other"] { std::fs::create_dir_all(d.join(s)).unwrap(); }
        let db = Db::open(&d).unwrap(); (d, db)
    }
    /// a file of the library: folder, name, size, length, when it came, its funscript
    fn put(d: &Path, db: &Db, dir: &str, name: &str, size: i64, dur: f64, added: i64, script: &str) -> String {
        let p = d.join(dir).join(name).to_string_lossy().into_owned(); let k = format!("file:{}", p.to_lowercase());
        db.upsert(&k, "folder", name.trim_end_matches(".mp4").trim_end_matches(".webm"), &p, script, "", dur, size, added, false, 1).unwrap(); k
    }
    #[test]
    fn one_clip_in_two_folders_is_one() {
        let (d, db) = db("one");
        let b = put(&d, &db, "new", "Clip.mp4", 500, 0.0, 20, "x.funscript");   // the copy came in first here, the older file still stands for it
        let a = put(&d, &db, "old", "Clip.mp4", 500, 60.0, 10, "");
        let other = put(&d, &db, "other", "Clip.mp4", 501, 60.0, 5, "");        // the same name, another video
        let long = put(&d, &db, "other", "clip.webm", 500, 60.0, 5, "");        // another kind of file
        db.mark_played(db.list().unwrap().iter().find(|r| r.key == a).unwrap().id).unwrap();
        db.mark_played(db.list().unwrap().iter().find(|r| r.key == b).unwrap().id).unwrap();
        db.set_stars(&b, 4).unwrap(); db.set_tags(&a, &["slow".into()]).unwrap(); db.set_tags(&b, &["Slow".into(), "pov".into()]).unwrap(); db.set_hidden(&b, true).unwrap();
        let l = db.clips().unwrap();
        assert_eq!(l.len(), 3);
        let r = l.iter().find(|r| r.key == a).expect("the older file stands for the clip");
        assert_eq!((r.plays, r.stars, r.fav, r.tags.as_str(), r.hidden, r.script_path.as_str()), (2, 4, true, "slow,pov", false, "x.funscript"));
        assert_eq!(r.also.iter().map(|p| p.key.clone()).collect::<Vec<_>>(), vec![b.clone()]);
        assert!(l.iter().any(|r| r.key == other && r.also.is_empty()) && l.iter().any(|r| r.key == long && r.also.is_empty()));
        assert_eq!(db.twin_keys(&b), vec![a.clone(), b.clone()]);
        assert_eq!(db.twin_keys("file:nowhere"), vec!["file:nowhere".to_string()]);
        assert_eq!(db.clip_at(&d.join("new").join("CLIP.mp4").to_string_lossy()).unwrap().key, a);
        assert_eq!(db.list().unwrap().len(), 4, "the files themselves stay as they are");
        assert_eq!(db.counts_once().unwrap(), (3, 1, 0, 1));
        // two lengths: two videos
        db.set_duration(&b, 90.0).unwrap(); assert_eq!(db.clips().unwrap().len(), 4);
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn a_place_that_cant_be_reached_steps_back() {
        let (d, db) = db("off");
        let a = put(&d, &db, "old", "Clip.mp4", 500, 60.0, 10, ""); let b = put(&d, &db, "new", "Clip.mp4", 500, 60.0, 20, "");
        assert_eq!(db.clips().unwrap()[0].key, a);
        std::fs::remove_dir(d.join("old")).unwrap();
        assert_eq!(db.clips().unwrap()[0].key, b);
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn the_scripts_of_both_places() {
        let (d, db) = db("scripts");
        let a = put(&d, &db, "old", "Clip.mp4", 500, 60.0, 10, ""); let b = put(&d, &db, "new", "Clip.mp4", 500, 60.0, 20, "");
        let f = |n: &str| { let p = d.join(n); std::fs::write(&p, "{}").unwrap(); p.to_string_lossy().into_owned() };
        let (beat, pro, pro2) = (f("old/a steamybeatscript vibe.funscript"), f("new/a steamyproscript vibe.funscript"), f("old/a steamyproscript vibe.funscript"));
        db.add_auto(&a, "vibrate", &beat).unwrap(); db.add_auto(&b, "vibrate", &pro).unwrap();
        let r = &db.clips().unwrap()[0];
        assert_eq!((r.autos.as_str(), r.auto_paths.clone()), ("vibrate,vibrate+pro", format!("{beat}|{pro}")));
        assert_eq!(db.clip_autos(&b).len(), 2);
        // both have one of a kind: the one of the place that stands for the clip
        db.add_auto(&a, "vibrate", &pro2).unwrap();
        assert!(db.clip_autos(&b).iter().any(|x| x.1 == pro2) && db.clips().unwrap()[0].autos.split(',').count() == 2);
        let _ = std::fs::remove_dir_all(&d);
    }
    #[test]
    fn nothing_is_lost_when_one_file_goes() {
        let (d, db) = db("settle");
        let a = put(&d, &db, "old", "Clip.mp4", 500, 60.0, 10, "");
        db.mark_played(1).unwrap(); db.set_last_pos(1, None, 33.0).unwrap(); db.set_stars(&a, 5).unwrap(); db.set_tags(&a, &["slow".into()]).unwrap(); db.set_script_choice(&a, "pro").unwrap();
        db.set_video_settings(&a, &crate::store::VideoSettings { offset_ms: 120, ..Default::default() }).unwrap();
        db.set_hidden(&a, true).unwrap();
        let before = db.newest_id(); let b = put(&d, &db, "new", "Clip.mp4", 500, 0.0, 20, "");
        db.settle_twins(&Default::default(), before).unwrap();
        assert!(db.clips().unwrap()[0].hidden && db.clips().unwrap()[0].plays == 1, "a copy of a hidden clip doesn't bring it back, nothing counts twice");
        // the old file is gone from the disk
        db.settle_twins(&HashSet::from([a.clone()]), before).unwrap();
        let r = db.list().unwrap().into_iter().find(|r| r.key == b).unwrap();
        assert_eq!((r.plays, r.last_pos, r.stars, r.tags.as_str(), r.choice.as_str(), r.duration), (1, 33.0, 5, "slow", "pro", 60.0));
        assert_eq!(db.video_settings(&b, 0).offset_ms, 120);
        let _ = std::fs::remove_dir_all(&d);
    }
}
