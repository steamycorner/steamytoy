//! (bug hunt B11) Windows' own programs, by their full place. By the bare name Windows looks beside steamytoy.exe first: a file of that
//! name in the Downloads folder would have been started instead.
use std::path::PathBuf;

fn root() -> PathBuf { std::env::var_os("SystemRoot").map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| PathBuf::from(r"C:\Windows")) }
/// explorer.exe and the like (in the Windows folder)
pub fn windows(name: &str) -> PathBuf { root().join(name) }
/// shutdown.exe and the like (in System32)
pub fn system(name: &str) -> PathBuf { root().join("System32").join(name) }
/// NVIDIA's own little tool, where its driver puts it (older drivers: Program Files). None = no NVIDIA card
pub fn nvidia_smi() -> Option<PathBuf> {
    let old = std::env::var_os("ProgramFiles").map(|p| PathBuf::from(p).join("NVIDIA Corporation").join("NVSMI").join("nvidia-smi.exe"));
    [Some(system("nvidia-smi.exe")), old].into_iter().flatten().find(|p| p.is_file())
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn they_are_there() { assert!(super::windows("explorer.exe").is_file() && super::system("shutdown.exe").is_file()); }
}
