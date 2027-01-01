//! Where FFmpeg is: the one that was picked by hand, the one steamytoy downloaded, or the PC's own.
use std::path::{Path, PathBuf};

pub fn find(data: &Path) -> Option<PathBuf> {
    // (picked in Pro's window until 1.108.0: the folder is still honoured)
    let picked = std::fs::read_to_string(data.join("goblin.json")).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v["ffmpeg_dir"].as_str().filter(|d| !d.is_empty()).map(|d| Path::new(d).join("ffmpeg.exe")));
    picked.into_iter().chain([crate::gpu::model_path("ffmpeg/ffmpeg.exe")]).find(|p| p.is_file())
        .or_else(|| std::env::var_os("PATH").and_then(|p| std::env::split_paths(&p).map(|d| d.join("ffmpeg.exe")).find(|f| f.is_file())))
}
