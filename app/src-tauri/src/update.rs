//! Optional update check – off until you switch it on (first-start screen or Settings → About).
//! When on, steamytoy asks GitHub at each start and then once a day for the list of public steamytoy releases and compares
//! the newest version with its own. Nothing about you, your toys or your videos is sent: it's a plain
//! request for a public page (GitHub sees the request like any website visit). Off = steamytoy never
//! goes online. Updating stays your choice: steamytoy only shows a notice and opens the download page.

use crate::store::{now_secs, SettingsStore};
use anyhow::{anyhow, Result};
use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// The public release list (only these addresses are ever used).
const RELEASES_API: &str = "https://api.github.com/repos/steamycorner/steamytoy/releases?per_page=20";
pub const RELEASES_PAGE: &str = "https://github.com/steamycorner/steamytoy/releases";
/// How often while it runs – once a day.
const EVERY: i64 = 20 * 3600;
/// (1.4.12) at the start it asks again unless it asked in the last few minutes (quick restarts)
const AT_START_GAP: i64 = 10 * 60;

#[derive(Serialize, Clone, Default)]
pub struct UpdateInfo {
    /// switched on?
    pub on: bool,
    /// last check (unix seconds), 0 = never
    pub checked: i64,
    /// newest public version ("" = none found)
    pub latest: String,
    /// newer than this steamytoy?
    pub newer: bool,
    /// the last check failed: why (offline, no releases yet …)
    pub error: String,
}

/// "v0.7.0-alpha" / "0.7.0" → [0, 7, 0]
pub fn parse_version(s: &str) -> Vec<u64> {
    let s = s.trim().trim_start_matches(['v', 'V']);
    let core = s.split(|c: char| !(c.is_ascii_digit() || c == '.')).next().unwrap_or("");
    core.split('.').filter(|p| !p.is_empty()).map(|p| p.parse().unwrap_or(0)).collect()
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    let (a, b) = (parse_version(candidate), parse_version(current));
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return x > y;
        }
    }
    false
}

/// The highest version among the published releases (drafts left out; alphas count – steamytoy is one).
pub fn pick_latest(list: &serde_json::Value) -> Option<String> {
    let mut best: Option<String> = None;
    for r in list.as_array()? {
        if r["draft"].as_bool().unwrap_or(false) {
            continue;
        }
        let tag = r["tag_name"].as_str().unwrap_or("");
        if parse_version(tag).is_empty() {
            continue;
        }
        let v = parse_version(tag).iter().map(|n| n.to_string()).collect::<Vec<_>>().join(".");
        if best.as_deref().map(|b| is_newer(&v, b)).unwrap_or(true) {
            best = Some(v);
        }
    }
    best
}

async fn fetch_latest() -> Result<String> {
    let client = reqwest::Client::builder()
        .user_agent("steamytoy-update-check") // GitHub wants a name – a generic one, nothing personal
        .timeout(Duration::from_secs(15))
        .build()?;
    let res = client.get(RELEASES_API).header("Accept", "application/vnd.github+json").send().await
        .map_err(|_| anyhow!("Couldn't reach GitHub (offline?)"))?;
    if res.status().as_u16() == 404 {
        return Err(anyhow!("No public releases yet"));
    }
    if !res.status().is_success() {
        return Err(anyhow!("GitHub answered {}", res.status()));
    }
    let list: serde_json::Value = res.json().await?;
    pick_latest(&list).ok_or_else(|| anyhow!("No public releases yet"))
}

pub fn info(settings: &SettingsStore, current: &str) -> UpdateInfo {
    let u = settings.data.read().updates.clone();
    UpdateInfo { on: u.check, checked: u.last_check, newer: !u.latest.is_empty() && is_newer(&u.latest, current), latest: u.latest, error: u.error }
}

/// Ask GitHub now (only if switched on, or `force` = the "Check now" button), remember the answer and tell the window.
pub async fn check(app: &AppHandle, settings: &SettingsStore, current: &str, force: bool) -> UpdateInfo {
    let on = settings.data.read().updates.check;
    if !on && !force {
        return info(settings, current);
    }
    let res = fetch_latest().await;
    settings.update(|s| {
        s.updates.last_check = now_secs();
        match &res {
            Ok(v) => { s.updates.latest = v.clone(); s.updates.error.clear(); }
            Err(e) => s.updates.error = e.to_string(),
        }
    });
    match &res {
        Ok(v) => log::info!("[update] newest public version {v} (this one {current})"),
        Err(e) => log::info!("[update] check failed: {e}"),
    }
    let i = info(settings, current);
    let _ = app.emit("update", i.clone());
    i
}

/// In the background: when switched on, check at each start (1.4.12 – a release made today showed up only a day later,
/// user: "I did not get any message that there is a new version") and then about once a day.
pub fn start(app: AppHandle, settings: Arc<SettingsStore>, current: String) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        let mut first = true;
        loop {
            let (on, last, failed) = { let u = &settings.data.read().updates; (u.check, u.last_check, !u.error.is_empty()) };
            let gap = if first || failed { AT_START_GAP } else { EVERY };   // no answer (no internet yet …): asked again in an hour
            if on && now_secs() - last >= gap {
                check(&app, &settings, &current, false).await;
            }
            first = false;
            tokio::time::sleep(Duration::from_secs(3600)).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions() {
        assert_eq!(parse_version("v0.7.0-alpha"), vec![0, 7, 0]);
        assert!(is_newer("0.7.0", "0.6.1"));
        assert!(is_newer("v0.6.10", "0.6.9"));
        assert!(!is_newer("0.6.1", "0.6.1"));
        assert!(!is_newer("0.5.9", "0.6.1"));
        let list = serde_json::json!([
            {"tag_name": "v0.6.1", "draft": false},
            {"tag_name": "v0.8.0", "draft": true},
            {"tag_name": "v0.7.2-alpha", "draft": false, "prerelease": true},
            {"tag_name": "notes", "draft": false}
        ]);
        assert_eq!(pick_latest(&list).as_deref(), Some("0.7.2"));
        assert_eq!(pick_latest(&serde_json::json!([])), None);
    }
}
