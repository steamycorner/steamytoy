//! steamyhero (1.53.0, Road No52, experimental): Cock Hero projects. Step 1 = songs as rounds, their beats, breaks and words.
//! A project is one JSON file in data\hero\<id>.json, kept as the window sends it (the window owns the shape, v:1).
//! Removing a project moves it to data\hero\removed\, never deleted for good.

use std::path::{Path, PathBuf};

use crate::{autoscript, decode, rhythm};

fn dir(data: &Path) -> PathBuf { data.join("hero") }

/// Only plain ids we made ourselves (letters, digits, - and _), so a project file never lands outside its folder.
fn safe_id(id: &str) -> Result<&str, String> {
    if !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') { Ok(id) } else { Err("bad id".into()) }
}

pub fn list(data: &Path) -> Vec<serde_json::Value> {
    let mut out = vec![];
    let Ok(rd) = std::fs::read_dir(dir(data)) else { return out };
    for e in rd.flatten() {
        let p = e.path();
        if p.extension().and_then(|x| x.to_str()) != Some("json") { continue; }
        let Ok(txt) = std::fs::read_to_string(&p) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&txt) else { continue };
        let rounds = v["rounds"].as_array().map(|a| a.len()).unwrap_or(0);
        let len_ms: f64 = v["rounds"].as_array().map(|a| a.iter().map(|r| r["song"]["dur_ms"].as_f64().unwrap_or(0.0)).sum()).unwrap_or(0.0);
        out.push(serde_json::json!({ "id": v["id"], "name": v["name"], "changed": v["changed"], "rounds": rounds, "len_ms": len_ms }));
    }
    out.sort_by(|a, b| b["changed"].as_f64().unwrap_or(0.0).total_cmp(&a["changed"].as_f64().unwrap_or(0.0)));
    out
}

pub fn load(data: &Path, id: &str) -> Result<serde_json::Value, String> {
    let p = dir(data).join(format!("{}.json", safe_id(id)?));
    let txt = std::fs::read_to_string(&p).map_err(|e| e.to_string())?;
    serde_json::from_str(&txt).map_err(|e| e.to_string())
}

pub fn save(data: &Path, id: &str, project: &serde_json::Value) -> Result<(), String> {
    let d = dir(data);
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let p = d.join(format!("{}.json", safe_id(id)?));
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(project).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// Moves the project to removed\ (a second removal of the same id gets a time stamp, nothing is overwritten).
pub fn remove(data: &Path, id: &str) -> Result<(), String> {
    let d = dir(data);
    let p = d.join(format!("{}.json", safe_id(id)?));
    let gone = d.join("removed");
    std::fs::create_dir_all(&gone).map_err(|e| e.to_string())?;
    let mut to = gone.join(format!("{id}.json"));
    if to.exists() {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        to = gone.join(format!("{id}-{t}.json"));
    }
    std::fs::rename(&p, &to).map_err(|e| e.to_string())
}

/// A song for a round: its length, a small waveform (20 per second, 0…1), Classic's beats and parts, the tempo.
/// Reads the sound once; after that it comes from the sound cache.
pub fn song(path: &str) -> Result<serde_json::Value, String> {
    let pp = Path::new(path);
    let env = match autoscript::load_cache(pp) {
        Some(e) => e,
        None => {
            let e = decode::envelope(path, |_| {})?;
            autoscript::save_cache(pp, &e);
            e
        }
    };
    if env.full.is_empty() { return Err("no-audio".into()); }
    let dur_ms = env.full.len() as f64 * 10.0;
    let mut wave: Vec<f32> = env.full.chunks(5).map(|c| c.iter().cloned().fold(0.0f32, f32::max)).collect();
    let top = wave.iter().cloned().fold(0.0f32, f32::max).max(1e-6);
    for w in wave.iter_mut() { *w = (*w / top * 1000.0).round() / 1000.0; }
    let (beats, parts) = rhythm::beat_grid(&env, &autoscript::AutoParams::default()).unwrap_or_default();
    let beats: Vec<f64> = beats.into_iter().map(|b| b.round()).collect();
    Ok(serde_json::json!({ "dur_ms": dur_ms, "wave": wave, "beats": beats, "bpm": bpm(&beats),
        "parts": parts.into_iter().map(|(k, s, e)| serde_json::json!([k, s, e])).collect::<Vec<_>>() }))
}

/// The tempo from the beats: 60 000 / the middle gap between beats (0 = too few beats).
pub fn bpm(beats: &[f64]) -> f64 {
    let mut gaps: Vec<f64> = beats.windows(2).map(|w| w[1] - w[0]).filter(|g| *g > 1.0).collect();
    if gaps.len() < 2 { return 0.0; }
    gaps.sort_by(|a, b| a.total_cmp(b));
    (60000.0 / gaps[gaps.len() / 2] * 10.0).round() / 10.0
}

/// (1.55.0, the flow 01 → 06) The beats a song's own script already has: a stroker's script beats at the bottom of each
/// stroke, a vibrator's at the top of each hit. Turning points closer than 150 ms to the last one are one beat.
pub fn script_beats(path: &str) -> Result<serde_json::Value, String> {
    let txt = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(txt.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let mut a: Vec<(f64, f64)> = v["actions"].as_array().map(|x| x.iter().filter_map(|a| Some((a["at"].as_f64()?, a["pos"].as_f64()?))).collect()).unwrap_or_default();
    a.sort_by(|x, y| x.0.total_cmp(&y.0));
    let name = Path::new(path).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    // (1.127.0) what's inside says it first; then the name
    let vibe = crate::sfile::toy_inside(&v).map(|t| t == "vibrate").unwrap_or_else(|| name.ends_with(" vibe.funscript") || name.contains(".vib."));
    Ok(serde_json::json!({ "beats": turn_beats(&a, vibe), "vibe": vibe }))
}

fn turn_beats(a: &[(f64, f64)], vibe: bool) -> Vec<f64> {
    let mut out: Vec<f64> = vec![];
    for i in 1..a.len().saturating_sub(1) {
        let (p, c, n) = (a[i - 1].1, a[i].1, a[i + 1].1);
        let turn = if vibe { c > p && c >= n && c >= 30.0 } else { c < p && c <= n };
        if turn && out.last().map(|&l| a[i].0 - l >= 150.0).unwrap_or(true) { out.push(a[i].0.round()); }
    }
    out
}

/// The key Pro's Beat This! keeps a song's beats under.
pub fn pro_key(path: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = Sha256::digest(path.to_lowercase().as_bytes());
    format!("hero-{}", h.iter().take(8).map(|b| format!("{b:02x}")).collect::<String>())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tempo_from_beats() {
        let b: Vec<f64> = (0..20).map(|i| i as f64 * 500.0).collect();
        assert_eq!(bpm(&b), 120.0);
        assert_eq!(bpm(&[0.0, 500.0]), 0.0);
    }
    #[test]
    fn beats_from_a_script() {
        let a: Vec<(f64, f64)> = vec![(0.0, 90.0), (250.0, 10.0), (500.0, 90.0), (750.0, 10.0), (800.0, 20.0), (850.0, 10.0), (1000.0, 90.0), (1250.0, 10.0), (1400.0, 50.0)];
        assert_eq!(turn_beats(&a, false), vec![250.0, 750.0, 1250.0]);   // the bottoms; 850 is too close to 750
        let v: Vec<(f64, f64)> = vec![(0.0, 0.0), (100.0, 100.0), (300.0, 0.0), (400.0, 20.0), (450.0, 0.0), (600.0, 100.0), (800.0, 0.0)];
        assert_eq!(turn_beats(&v, true), vec![100.0, 600.0]);   // the hits; 20 is too soft
    }
    #[test]
    fn ids_stay_in_their_folder() {
        assert!(safe_id("h1abc-2_x").is_ok());
        assert!(safe_id("../x").is_err());
        assert!(safe_id("").is_err());
    }
    #[test]
    fn save_list_remove() {
        let d = std::env::temp_dir().join(format!("hero-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let p = serde_json::json!({ "v": 1, "id": "h1", "name": "Test", "changed": 5.0, "rounds": [{ "song": { "dur_ms": 1000.0 } }] });
        save(&d, "h1", &p).unwrap();
        let l = list(&d);
        assert_eq!(l.len(), 1);
        assert_eq!(l[0]["rounds"], 1);
        assert_eq!(load(&d, "h1").unwrap()["name"], "Test");
        remove(&d, "h1").unwrap();
        assert!(list(&d).is_empty());
        assert!(d.join("hero").join("removed").join("h1.json").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
}
