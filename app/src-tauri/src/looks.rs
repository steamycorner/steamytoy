//! 1.169.0 (TODO 210, the user: "Each script should have its own helper … when you export, the helpers are with the script") –
//! the steamyhelper look belongs to a script, not to the whole app. Where it is kept:
//! · a script in steamytoy's own folder (a draft, a Fix) has it inside, `metadata.steamyhelper`: it goes along with every copy and export
//! · any other file (handmade, or exported) is never written to: its look lies in `script helpers.json` by its path, and counts before
//!   the one inside the file (what it was exported with)
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

pub const FILE: &str = "script helpers.json";
/// the name inside a script's metadata
pub const KEY: &str = "steamyhelper";
type Looks = BTreeMap<String, Value>;
static ALL: std::sync::LazyLock<parking_lot::Mutex<HashMap<PathBuf, Looks>>> = std::sync::LazyLock::new(Default::default);
/// one writer at a time: a look and a slider's change reach the same file in the same second
pub static WRITING: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

fn low(p: &str) -> String { p.replace('/', "\\").to_lowercase() }
fn with<T>(data: &Path, f: impl FnOnce(&mut Looks) -> (T, bool)) -> T {
    let mut all = ALL.lock(); let file = data.join(FILE);
    let l = all.entry(data.to_path_buf()).or_insert_with(|| std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default());
    let (out, changed) = f(l);
    if changed {
        let tmp = file.with_extension("json.tmp");
        if let Err(e) = serde_json::to_string(l).map_err(std::io::Error::other).and_then(|s| std::fs::write(&tmp, s)).and_then(|_| std::fs::rename(&tmp, &file)) { log::warn!("[helper] couldn't keep a script's look: {e}"); }
    }
    out
}
/// The look of this script (None: it never got one)
pub fn of(data: &Path, path: &str) -> Option<Value> {
    let k = low(path);
    with(data, |l| (l.get(&k).cloned(), false))
        .or_else(|| crate::sfile::read(Path::new(path)).and_then(|v| crate::autoscript::clean_helper(&v["metadata"][KEY])))
}
/// Give it one (None takes it away). `quiet`: the file keeps its date, looking on isn't working on it
pub fn set(data: &Path, path: &str, look: Option<&Value>, quiet: bool) -> Result<(), String> {
    let p = Path::new(path); if !p.is_file() { return Ok(()); }   // (deleted meanwhile)
    let look = look.and_then(crate::autoscript::clean_helper);
    if p.starts_with(data) && crate::sfile::is_script(p) {
        let _one = WRITING.lock();
        let mut v = crate::sfile::read(p).ok_or("Couldn't read the script.")?;
        if v["metadata"][KEY] == look.clone().unwrap_or(Value::Null) { return Ok(()); }
        put(&mut v, look);
        let write = if quiet { crate::sfile::write_quiet } else { crate::sfile::write_safe };
        write(p, &v.to_string()).map_err(|e| format!("Couldn't keep the helper: {e}"))?;
        return Ok(());
    }
    let k = low(path);
    with(data, |l| { let c = match look { Some(x) => l.insert(k, x.clone()).as_ref() != Some(&x), None => l.remove(&k).is_some() }; ((), c) });
    Ok(())
}
/// into a script's JSON
pub fn put(v: &mut Value, look: Option<Value>) {
    if !v["metadata"].is_object() { v["metadata"] = serde_json::json!({}); }
    match look { Some(l) => v["metadata"][KEY] = l, None => if let Some(o) = v["metadata"].as_object_mut() { o.remove(KEY); } }
}
/// what the window hears about a script, with its look
pub fn meta(mut m: Value, path: &str) -> Value {
    if let (Some(o), Some(l)) = (m.as_object_mut(), of(&crate::store::data_dir(), path)) { o.insert("helper".into(), l); }
    m
}
pub fn count(data: &Path) -> usize { with(data, |l| (l.len(), false)) }
pub fn forget_all(data: &Path) { ALL.lock().insert(data.to_path_buf(), Looks::new()); let _ = std::fs::remove_file(data.join(FILE)); }
/// The script is gone, or a new file lies there now: what it has inside counts
pub fn forget(data: &Path, path: &str) { let k = low(path); with(data, |l| { let c = l.remove(&k).is_some(); ((), c) }) }
/// Files got new names or places: their looks go along
pub fn moved(data: &Path, to: &dyn Fn(&str) -> Option<String>) {
    with(data, |l| {
        let go: Vec<(String, String)> = l.keys().filter_map(|k| to(k).map(|t| (k.clone(), low(&t)))).filter(|(a, b)| a != b).collect();
        let vals: Vec<(String, Value)> = go.iter().filter_map(|(a, b)| l.remove(a).map(|v| (b.clone(), v))).collect();
        let c = !vals.is_empty(); l.extend(vals); ((), c)
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn a_script_has_its_own_look() {
        let root = std::env::temp_dir().join(format!("steamytoy-looks-{}", std::process::id())); let d = root.join("data"); let mine = root.join("clips");
        std::fs::create_dir_all(d.join("drafts")).unwrap(); std::fs::create_dir_all(&mine).unwrap();
        let body = json!({ "version": "1.0", "metadata": { "creator": "x" }, "actions": [{ "at": 0, "pos": 0 }, { "at": 500, "pos": 90 }] }).to_string();
        let (a, b, h) = (d.join("drafts").join("Clip.steamyscript"), d.join("drafts").join("Clip (2).steamyscript"), mine.join("Clip.funscript"));
        for p in [&a, &b, &h] { std::fs::write(p, &body).unwrap(); }
        let s = |p: &Path| p.to_string_lossy().into_owned();
        assert!(of(&d, &s(&a)).is_none());
        let look = json!({ "styles": ["edge"], "shown": true, "fx": { "rings": 0.8, "../x": 1 }, "bad": 1 });
        set(&d, &s(&a), Some(&look), false).unwrap(); set(&d, &s(&h), Some(&look), false).unwrap();
        let got = of(&d, &s(&a)).unwrap();
        assert_eq!(got, json!({ "styles": ["edge"], "shown": true, "fx": { "rings": 0.8 } }));
        // a draft has it inside, another script of the clip has none, a handmade file isn't touched
        assert_eq!(crate::sfile::read(&a).unwrap()["metadata"][KEY], got);
        assert!(of(&d, &s(&b)).is_none());
        assert_eq!(std::fs::read_to_string(&h).unwrap(), body);
        assert_eq!(of(&d, &s(&h)), Some(got.clone()));
        // it goes out with a plain funscript, and every player can still read that
        let f = crate::sfile::to_funscript(&crate::sfile::read(&a).unwrap());
        assert_eq!(f["metadata"][KEY], got); crate::sfile::check_plain(&f).unwrap();
        // quiet keeps the date
        let t = std::fs::metadata(&a).unwrap().modified().unwrap(); std::thread::sleep(std::time::Duration::from_millis(30));
        set(&d, &s(&a), Some(&json!({ "styles": ["dot"] })), true).unwrap();
        assert_eq!((std::fs::metadata(&a).unwrap().modified().unwrap(), of(&d, &s(&a)).unwrap()), (t, json!({ "styles": ["dot"] })));
        // a handmade one that moves, and one that's gone
        let to = s(&mine.join("New.funscript")); std::fs::rename(&h, &to).unwrap();
        moved(&d, &|p| p.ends_with("clip.funscript").then(|| to.clone()));
        ALL.lock().clear(); assert_eq!(of(&d, &to), Some(got)); forget(&d, &to); assert!(of(&d, &to).is_none());
        set(&d, &s(&a), None, false).unwrap(); assert!(of(&d, &s(&a)).is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}
