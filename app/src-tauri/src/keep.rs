//! 1.187.0 (TODO 247): a small AI that's loaded when it's needed, stays while it's used, and goes when it had nothing to do for a while.
//! Before, each one stayed in the memory from its first use until steamytoy closed.
use ort::session::Session;
use parking_lot::Mutex;
use std::time::{Duration, Instant};

/// nothing asked for this long: it goes. Longer than the pauses between two clips of the queue
const REST: Duration = Duration::from_secs(90);

pub struct Keep { name: &'static str, at: Mutex<Option<(Session, Instant)>> }

impl Keep {
    pub const fn new(name: &'static str) -> Self { Keep { name, at: parking_lot::const_mutex(None) } }

    /// `f` with the AI, which `make` loads when it isn't there. One at a time. One that can't start is tried again the next time
    pub fn with<T>(&'static self, make: impl FnOnce() -> Result<Session, String>, f: impl FnOnce(&mut Session) -> T) -> Result<T, String> {
        let mut g = self.at.lock();
        if g.is_none() { *g = Some((make()?, Instant::now())); self.watch(REST); }
        let Some((s, t)) = g.as_mut() else { return Err("the AI model couldn't start".into()) };
        let r = f(s); *t = Instant::now();
        Ok(r)
    }

    /// looks now and then, and ends itself together with the AI
    fn watch(&'static self, rest: Duration) {
        std::thread::spawn(move || loop {
            std::thread::sleep(rest / 9);
            let Some(mut g) = self.at.try_lock() else { continue };   // (it's working)
            if g.as_ref().is_some_and(|(_, t)| t.elapsed() < rest) { continue; }
            if g.take().is_some() { log::info!("[ai] {} had nothing to do: out of the memory", self.name); }
            return;
        });
    }
}

#[cfg(test)]
mod tests {
    fn mb() -> i64 {
        let o = std::process::Command::new("powershell").args(["-NoProfile", "-Command", &format!("[int]((Get-Process -Id {}).PrivateMemorySize64/1MB)", std::process::id())]).output().unwrap();
        String::from_utf8_lossy(&o.stdout).trim().parse().unwrap_or(-1)
    }
    /// what each small AI takes and gives back: STEAMYTOY_PROFILE_MODELS=<models> cargo test --release --lib keep_memory -- --ignored --nocapture
    #[test]
    #[ignore]
    fn keep_memory() {
        println!("start {} MB", mb());
        for round in 1..=3 {
            let t = std::time::Instant::now(); let s = crate::beatthis::session().expect("ears"); println!("round {round}: ears loaded {} MB, {} ms", mb(), t.elapsed().as_millis()); drop(s); println!("round {round}: ears gone {} MB", mb());
            let v: Vec<_> = (0..6).map(|_| crate::nude::small().expect("small")).collect(); println!("round {round}: 6 small eyes {} MB", mb()); drop(v); println!("round {round}: small eyes gone {} MB", mb());
            if let Some(Ok(s)) = crate::gpu::big_eye() { println!("round {round}: big eye {} MB", mb()); drop(s); println!("round {round}: big eye gone {} MB", mb()); }
        }
    }
    /// used, then left alone: it goes by itself, and comes back when it's asked again
    #[test]
    fn it_goes_and_comes_back() {
        if !crate::gpu::model_path("nudenet-320n.onnx").is_file() { return; }
        static K: super::Keep = super::Keep::new("a test");
        assert_eq!(K.with(crate::nude::small, |_| 1), Ok(1));
        K.watch(std::time::Duration::from_millis(180));
        let t = std::time::Instant::now(); while K.at.lock().is_some() && t.elapsed().as_secs() < 5 { std::thread::sleep(std::time::Duration::from_millis(20)); }
        assert!(K.at.lock().is_none(), "it left"); assert!(t.elapsed().as_millis() >= 100, "not at once");
        assert_eq!(K.with(crate::nude::small, |_| 2), Ok(2)); assert!(K.at.lock().is_some());
        assert_eq!(K.with(|| panic!("it's there already"), |_| 3), Ok(3));
        static BAD: super::Keep = super::Keep::new("one that can't"); assert!(BAD.with(|| Err("no".into()), |_| ()).is_err()); assert!(BAD.at.lock().is_none());
    }
}
