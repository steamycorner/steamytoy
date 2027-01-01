//! (bug hunt D1, the user's yes 2026-12-22) the crash net. A crash in any thread (the 10 ms engine loop, the sound thread, a
//! command) used to end that thread quietly, and a toy that was running kept its last strength until the watchdog noticed. Now
//! every crash stops everything once, the same Stop as the button.
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, OnceLock};
use std::time::Duration;

type Stop = Arc<dyn Fn() + Send + Sync>;
static STOP: OnceLock<Stop> = OnceLock::new();
static BUSY: AtomicBool = AtomicBool::new(false);

/// Runs `stop` on a thread of its own and waits for it at most `wait`. On its own thread because the crashed one may still hold
/// one of the engine's locks: then the stop gets through as soon as that lock is let go, and the crash itself isn't held up.
/// `busy` keeps a crash inside the stop from starting a second one. Returns whether the stop finished in time.
pub(crate) fn stop_once(stop: Stop, busy: &'static AtomicBool, wait: Duration) -> bool {
    if busy.swap(true, Ordering::SeqCst) { return false; }
    let (tx, rx) = mpsc::channel();
    let made = std::thread::Builder::new().name("crash-net".into()).spawn(move || {
        // (bug hunt B1) free again also when the stop itself crashes: before, no later crash stopped anything any more
        struct Free(&'static AtomicBool);
        impl Drop for Free { fn drop(&mut self) { self.0.store(false, Ordering::SeqCst); } }
        let free = Free(busy);
        stop();
        drop(free);
        let _ = tx.send(());
    });
    if made.is_err() { busy.store(false, Ordering::SeqCst); return false; }
    rx.recv_timeout(wait).is_ok()
}

/// Called once at the start, with the engine's Stop. The hook that was there runs first, so the crash still lands in the log.
pub fn install(stop: impl Fn() + Send + Sync + 'static) {
    if STOP.set(Arc::new(stop)).is_err() { return; }
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        before(info);
        if std::thread::current().name() == Some("crash-net") { return; }   // (the stop itself crashed: once is all there is)
        if let Some(stop) = STOP.get() {
            let done = stop_once(stop.clone(), &BUSY, Duration::from_millis(500));
            log::error!("[crash] a part of steamytoy crashed: everything was told to stop{}", if done { "" } else { " (the stop is still on its way)" });
        }
    }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    /// bug hunt D1: a crash stops everything once; a stop that hangs doesn't hold the crash up; a crash inside the stop starts no second one
    #[test]
    fn a_crash_stops_everything_once() {
        static N: AtomicUsize = AtomicUsize::new(0);
        static B1: AtomicBool = AtomicBool::new(false);
        assert!(stop_once(Arc::new(|| { N.fetch_add(1, Ordering::SeqCst); }), &B1, Duration::from_millis(500)));
        assert_eq!(N.load(Ordering::SeqCst), 1);
        assert!(!B1.load(Ordering::SeqCst), "free again for the next crash");

        static B2: AtomicBool = AtomicBool::new(false);
        let t = std::time::Instant::now();
        assert!(!stop_once(Arc::new(|| std::thread::sleep(Duration::from_millis(400))), &B2, Duration::from_millis(50)));
        assert!(t.elapsed() < Duration::from_millis(300), "the crash isn't held up by a slow stop");
        // while that one is still on its way, a second crash starts no second stop
        assert!(!stop_once(Arc::new(|| { N.fetch_add(10, Ordering::SeqCst); }), &B2, Duration::from_millis(50)));
        assert_eq!(N.load(Ordering::SeqCst), 1);
    }

    /// bug hunt B1: a stop that crashes itself doesn't switch the net off for the next crash
    #[test]
    fn a_crash_inside_the_stop_leaves_the_net_working() {
        static B: AtomicBool = AtomicBool::new(false);
        static N: AtomicUsize = AtomicUsize::new(0);
        assert!(!stop_once(Arc::new(|| panic!("a crash for a test")), &B, Duration::from_millis(500)));
        assert!(!B.load(Ordering::SeqCst), "free again");
        assert!(stop_once(Arc::new(|| { N.fetch_add(1, Ordering::SeqCst); }), &B, Duration::from_millis(500)));
        assert_eq!(N.load(Ordering::SeqCst), 1);
    }
}
