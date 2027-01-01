//! 1.82.0 – a script's own name ("slow one"), given in the list of a clip's scripts (the user's pick: one button in the player's bar).
//! The names lie in `script names.json` in steamytoy's data folder, by the script's path. (1.213.0, TODO 341) A steamyscript's file name says
//! it too: "CLIP - Beat v41 - vibrator - slow one.steamyscript" (`cmd::export::clip_script_name`); the file keeps the date it was made.
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

/// The file in steamytoy's data folder
pub const FILE: &str = "script names.json";
type Names = BTreeMap<String, String>;
static ALL: std::sync::LazyLock<parking_lot::Mutex<HashMap<PathBuf, Names>>> = std::sync::LazyLock::new(Default::default);

fn low(p: &str) -> String { p.replace('/', "\\").to_lowercase() }
fn with<T>(data: &Path, f: impl FnOnce(&mut Names) -> (T, bool)) -> T {
    let mut all = ALL.lock(); let file = data.join(FILE);
    let l = all.entry(data.to_path_buf()).or_insert_with(|| std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default());
    let (out, changed) = f(l);
    if changed {
        let tmp = file.with_extension("json.tmp");
        if let Err(e) = serde_json::to_string_pretty(l).map_err(std::io::Error::other).and_then(|s| std::fs::write(&tmp, s)).and_then(|_| std::fs::rename(&tmp, &file)) { log::warn!("[names] couldn't keep a script's name: {e}"); }
    }
    out
}
/// The name this script was given ("" = none)
pub fn of(data: &Path, path: &str) -> String { let k = low(path); with(data, |l| (l.get(&k).cloned().unwrap_or_default(), false)) }
/// Give it a name; an empty one takes it away. Returns what's kept
pub fn set(data: &Path, path: &str, name: &str) -> String {
    let n: String = name.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(40).collect();
    let k = low(path);
    with(data, |l| { let c = if n.is_empty() { l.remove(&k).is_some() } else { l.insert(k, n.clone()).as_ref() != Some(&n) }; ((), c) });
    n
}
/// Every script that has one
pub fn paths(data: &Path) -> Vec<String> { with(data, |l| (l.keys().cloned().collect(), false)) }
/// How many scripts have one
pub fn count(data: &Path) -> usize { with(data, |l| (l.len(), false)) }
/// Settings → Delete: no script has an own name any more
pub fn forget_all(data: &Path) { ALL.lock().insert(data.to_path_buf(), Names::new()); let _ = std::fs::remove_file(data.join(FILE)); }
/// The script is gone
pub fn forget(data: &Path, path: &str) { set(data, path, ""); }
/// Files got new names or places: their names go along
pub fn moved(data: &Path, to: &dyn Fn(&str) -> Option<String>) {
    with(data, |l| {
        let go: Vec<(String, String)> = l.keys().filter_map(|k| to(k).map(|t| (k.clone(), low(&t)))).filter(|(a, b)| a != b).collect();
        let vals: Vec<(String, String)> = go.iter().filter_map(|(a, b)| l.remove(a).map(|v| (b.clone(), v))).collect();
        let c = !vals.is_empty(); l.extend(vals); ((), c)
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_scripts_own_name() {
        let d = std::env::temp_dir().join(format!("steamytoy-called-{}", std::process::id())); std::fs::create_dir_all(&d).unwrap();
        assert_eq!(of(&d, r"C:\a\Clip.funscript"), "");
        assert_eq!(set(&d, r"C:\a\Clip.funscript", "  slow   one "), "slow one");
        assert_eq!(of(&d, r"c:/A/clip.funscript"), "slow one");
        moved(&d, &|p| p.ends_with("clip.funscript").then(|| r"C:\b\New.funscript".to_string()));
        assert_eq!((of(&d, r"C:\a\Clip.funscript").as_str(), of(&d, r"C:\b\new.funscript").as_str()), ("", "slow one"));
        ALL.lock().clear();   // read again from the disk
        assert_eq!(of(&d, r"C:\b\New.funscript"), "slow one");
        forget(&d, r"C:\b\New.funscript"); assert_eq!(of(&d, r"C:\b\New.funscript"), "");
        assert_eq!(set(&d, "x", &"ü".repeat(99)).chars().count(), 40);
        assert_eq!(count(&d), 1); forget_all(&d); assert_eq!((count(&d), d.join(FILE).exists()), (0, false));
        let _ = std::fs::remove_dir_all(&d);
    }
}
