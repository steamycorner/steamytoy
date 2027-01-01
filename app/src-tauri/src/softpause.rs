//! 1.92.0 – a soft pause for strokers (Road No170, the user, 2026-12-13: "we should add this feature … because this is dangerous").
//! Pause: the stroke that's under way slows down (never past where it was going anyway), glides to the safe spot and rests there.
//! Play: first the same way to the safe spot, if it isn't there, then the strokes grow from it. Stop isn't in here: it ends all of
//! this at once. Every move still goes through the guard in toy.rs, this only ever asks for slower ones.
//! The safe spot is the middle of the range the toy plays in. Numbers: positions 0..100, times in seconds unless they say ms.

use crate::strokes::guard_speed;
use std::time::{Duration, Instant};

/// the running stroke takes at most this long to come to a stop
pub const SLOW_S: f64 = 1.0;
/// after Play the strokes need this long to be whole again
pub const RAMP_S: f64 = 3.0;
/// the glide to the safe spot: this fast on average (its middle about half as fast again)
const GLIDE: f64 = 35.0;
/// nobody knows where the toy is (after a Stop): one move this long, so even the whole way is a slow one
const UNKNOWN_MS: f64 = 1500.0;
/// a video that only waits for data: shorter than this isn't a pause (a jump, the round of an A-B loop)
pub const WAIT: Duration = Duration::from_millis(400);
/// a new piece of the way this often, each one sent a little before the one before has arrived, so the toy never halts between two
const STEP: f64 = 0.15;
const LEAD: f64 = 0.07;

/// Where the toy is now, where its move goes, and how much of that move is left (ms)
#[derive(Clone, Copy, Debug)]
pub struct At { pub pos: f64, pub to: f64, pub left_ms: f64 }

/// The way: slowing down from x0 at speed v (with its direction) for `slow` s, then a glide to the safe spot in `glide` s
#[derive(Clone, Copy, Debug)]
struct Way { x0: f64, v: f64, slow: f64, glide: f64, spot: f64 }
impl Way {
    fn new(at: At, spot: f64, limit: f64) -> Self {
        let way = at.to - at.pos;
        let (mut v, mut slow) = (0.0, 0.0);
        if way.abs() > 1.0 && at.left_ms > 1.0 {
            v = way / at.left_ms * 1000.0;
            // it stops where it was going at the latest
            slow = (2.0 * way / v).min(SLOW_S).max(STEP);
            v = v.signum() * v.abs().min(2.0 * way.abs() / slow);
        }
        let mut w = Way { x0: at.pos, v, slow, glide: 0.0, spot };
        let d = (spot - w.turn()).abs();
        if d > 1.0 { w.glide = (d / GLIDE.min(guard_speed(limit) * 0.5)).max(0.5); }
        w
    }
    /// where it has stopped, before it glides
    fn turn(&self) -> f64 { self.x0 + self.v * self.slow / 2.0 }
    fn end(&self) -> f64 { self.slow + self.glide }
    fn pos(&self, t: f64) -> f64 {
        if t < self.slow { return self.x0 + self.v * t - self.v * t * t / (2.0 * self.slow); }
        if self.glide <= 0.0 { return self.turn(); }
        let f = ((t - self.slow) / self.glide).clamp(0.0, 1.0);
        self.turn() + (self.spot - self.turn()) * (0.5 - 0.5 * (f * std::f64::consts::PI).cos())
    }
}

/// On the way to the safe spot. It goes on by its own pieces, not by the clock: after a hiccup of the PC it's later, never faster.
pub struct Settle {
    spot: f64,
    limit: f64,
    /// it starts then (a video that waits for data: in a moment)
    pub begin: Instant,
    way: Option<Way>,
    t: f64,
    due: Instant,
}
impl Settle {
    pub fn new(spot: f64, limit: f64, begin: Instant) -> Self { Settle { spot, limit, begin, way: None, t: 0.0, due: begin } }
    pub fn started(&self) -> bool { self.way.is_some() }
    /// something else moved the toy meanwhile: from where it is then, anew
    pub fn again(&mut self) { self.way = None; self.t = 0.0; }
    /// Every round → (over, the next move: where to and how long in ms). `at`: None = nobody knows where the toy is.
    /// `find`: then look for the safe spot slowly (Play); without it the toy stays where it is (it hasn't moved since the last Stop).
    pub fn tick(&mut self, now: Instant, at: Option<At>, find: bool) -> (bool, Option<(f64, f64)>) {
        if now < self.begin { return (false, None); }
        let w = match (self.way, at) {
            (Some(w), _) => w,
            (None, Some(a)) => {
                let w = Way::new(a, self.spot, self.limit);
                self.way = Some(w); self.t = 0.0; self.due = now;
                w
            }
            (None, None) if !find => return (true, None),
            (None, None) => {
                self.way = Some(Way { x0: self.spot, v: 0.0, slow: 0.0, glide: 0.0, spot: self.spot });
                self.due = now + Duration::from_millis(UNKNOWN_MS as u64);
                return (false, Some((self.spot, UNKNOWN_MS)));
            }
        };
        if now < self.due { return (false, None); }
        if self.t >= w.end() - 1e-6 { return (true, None); }
        // up to the next stop (the turn, the end), or a piece that overlaps with the one after it
        let stop = if self.t < w.slow - 1e-6 { w.slow } else { w.end() };
        let last = self.t + STEP + LEAD > stop - 0.06;
        let to = if last { stop } else { self.t + STEP + LEAD };
        let mv = (w.pos(to), (to - self.t) * 1000.0);
        let next = if last { stop } else { self.t + STEP };
        self.due = now + Duration::from_secs_f64(next - self.t);
        self.t = next;
        (false, Some(mv))
    }
}

/// After Play: how much of the strokes gets through. It counts from the moment the toy is at the safe spot.
#[derive(Clone, Copy, Debug)]
pub struct Ramp { pub start: Option<Instant>, pub len: f64 }
impl Ramp {
    /// 0..1, `ms` from now
    pub fn at(&self, now: Instant, ms: f64) -> f64 {
        let e = self.start.map_or(0.0, |s| now.saturating_duration_since(s).as_secs_f64()) + ms.max(0.0) / 1000.0;
        (e / self.len.max(0.1)).clamp(0.0, 1.0).powf(1.5)
    }
    pub fn over(&self, now: Instant) -> bool { self.start.is_some() && self.at(now, 0.0) >= 1.0 }
    /// A stroke while it grows: `target` in `dur` ms, the toy is at (or going to) `from` → (target, how long it takes in ms)
    pub fn ease(&self, now: Instant, spot: f64, from: f64, target: f64, dur: f64, limit: f64) -> (f64, f64) {
        let to = spot + (target - spot) * self.at(now, dur);
        // the speed grows too: a stroke that's joined in its last moment must not be a jolt
        let top = guard_speed(limit) * (0.15 + 0.85 * self.at(now, 0.0));
        (to, dur.max((to - from).abs() / top * 1000.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::{note_script_move, script_move, Out, ScriptMove};
    use crate::toy::{at_now, engine_pos, safe_stroke_ms, toy_pos, GUARD_TOP_SPEED};

    type Gate = Option<((f64, f64), f64, Instant, u32)>;
    /// What the engine does with a stroker, on a made-up toy that does exactly what the guard lets through (a look every 10 ms)
    struct Bench {
        t0: Instant, ms: u64, gate: Gate, o: Out, settle: Option<Settle>, ramp: Option<Ramp>, playing: bool, seg: usize,
        script: Vec<(f64, f64)>, media: f64, limit: f64, range: (f64, f64), moves: usize, trace: Vec<f64>,
    }
    impl Bench {
        fn new(per: f64, range: (f64, f64)) -> Self {
            let script = (0..400).map(|k| (k as f64 * per, if k % 2 == 0 { 0.0 } else { 100.0 })).collect();
            Bench { t0: Instant::now(), ms: 0, gate: None, o: Out::default(), settle: None, ramp: None, playing: false, seg: usize::MAX,
                    script, media: 0.0, limit: 0.8, range, moves: 0, trace: vec![] }
        }
        fn now(&self) -> Instant { self.t0 + Duration::from_millis(self.ms) }
        fn spot(&self) -> f64 { (self.range.0 + self.range.1) / 2.0 }
        fn real(&self) -> f64 { at_now(self.gate, self.now()).map_or(50.0, |a| a.pos) }
        fn send(&mut self, pos: f64, dur: f64) {
            let (now, pos) = (self.now(), toy_pos(pos / 100.0));
            let (d, from) = safe_stroke_ms(self.gate, now, pos, dur as u32, self.limit);
            // never faster than the guard, from wherever the toy may be
            let way = (pos - from.0).abs().max((pos - from.1).abs()) * 100.0;
            assert!(way / d as f64 * 1000.0 <= GUARD_TOP_SPEED + 1.0, "{way} in {d} ms");
            self.gate = Some((from, pos, now, d));
            self.moves += 1;
        }
        fn go(&mut self) { if self.settle.is_none() { self.settle = Some(Settle::new(self.spot(), self.limit, self.now())); } }
        fn pause(&mut self) { self.playing = false; self.go(); self.o.script_gone(); }
        fn play(&mut self) { self.playing = true; self.seg = usize::MAX; self.go(); self.ramp = Some(Ramp { start: None, len: RAMP_S }); }
        fn stop(&mut self) { self.playing = false; self.settle = None; self.ramp = None; self.gate = None; }
        fn run(&mut self, ms: u64) {
            for _ in 0..ms / 10 {
                let now = self.now();
                if let Some(s) = self.settle.as_mut() {
                    let (over, mv) = s.tick(now, at_now(self.gate, now), self.playing);
                    if over { self.settle = None; }
                    if let Some((p, d)) = mv { self.o.stroke_pos = p; self.send(p, d); }
                }
                if self.settle.is_none() && self.playing { self.script_tick(now); }
                if self.playing { self.media += 10.0; }
                self.trace.push(self.real());
                self.ms += 10;
            }
        }
        fn script_tick(&mut self, now: Instant) {
            let i = self.script.partition_point(|x| x.0 <= self.media).max(1) - 1;
            if i + 1 >= self.script.len() || i == self.seg { return; }
            let (t1, p1) = self.script[i + 1];
            let mut target = self.range.0 + (self.range.1 - self.range.0) * p1 / 100.0;
            let mut dur = (t1 - self.media).max(20.0);
            let (spot, from, limit) = (self.spot(), self.o.stroke_pos, self.limit);
            if let Some(r) = self.ramp.as_mut() {
                r.start.get_or_insert(now);
                if r.over(now) { self.ramp = None; } else { (target, dur) = r.ease(now, spot, from, target, dur, limit); }
            }
            match script_move(&self.o, now, target) {
                ScriptMove::Wait => {}
                ScriptMove::Stay => self.seg = i,
                ScriptMove::Go => { self.seg = i; let d = note_script_move(&mut self.o, now, target, dur, limit); self.send(target, d); }
            }
        }
        fn cut(&self, a: u64, b: u64) -> &[f64] { &self.trace[(a / 10) as usize..((b / 10) as usize).min(self.trace.len())] }
        /// the fastest the toy was between two moments (ms), % a second, looked at over 50 ms
        fn top(&self, a: u64, b: u64) -> f64 { self.cut(a, b).windows(6).map(|w| (w[5] - w[0]).abs() * 20.0).fold(0.0, f64::max) }
        fn ends(&self, a: u64, b: u64) -> (f64, f64) { self.cut(a, b).iter().fold((100.0f64, 0.0f64), |e, &x| (e.0.min(x), e.1.max(x))) }
        fn wide(&self, a: u64, b: u64) -> f64 { let e = self.ends(a, b); e.1 - e.0 }
    }

    /// pause at every moment of a stroke, slow and fast scripts, a normal and a narrow range
    #[test]
    fn pause_slows_down_and_rests_in_the_middle() {
        for per in [200.0, 350.0, 600.0, 2500.0] { for range in [(5.0, 95.0), (60.0, 90.0)] { for cut in 0..12 {
            let mut b = Bench::new(per, range);
            b.play();
            b.run(7000 + cut * 50);
            let p = b.ms;
            let before = b.top(p - 2000, p);
            b.pause();
            b.run(4000);
            let what = format!("{per} ms, {range:?}, {cut}");
            assert!(b.settle.is_none(), "{what}: over");
            assert!((b.real() - b.spot()).abs() < 1.0, "{what}: rests at {}", b.real());
            assert!(b.wide(b.ms - 1000, b.ms) < 0.5, "{what}: still");
            // never faster than the script was (or the glide itself, about 55), and after the slowing down it's gentle
            assert!(b.top(p, p + 1000) <= before.max(52.0) + 8.0, "{what}: {} after {before}", b.top(p, p + 1000));
            assert!(b.top(p + 1050, b.ms) <= 80.0, "{what}: {}", b.top(p + 1050, b.ms));
            let (lo, hi) = b.ends(p, b.ms);
            assert!(lo >= range.0 - 1.0 && hi <= range.1 + 1.0, "{what}: {lo} to {hi}");
            // … and it stays there
            let n = b.moves; b.run(3000); assert_eq!(n, b.moves, "{what}");
        } } }
    }
    #[test]
    fn play_grows_from_the_middle() {
        for per in [200.0, 350.0, 600.0] {
            let mut b = Bench::new(per, (5.0, 95.0));
            b.play(); b.run(8000); b.pause(); b.run(5000);
            let p = b.ms;
            b.play(); b.run(8000);
            let w: Vec<f64> = [(0, 700), (700, 1700), (1700, 2700), (4500, 6500)].iter().map(|&(x, y)| b.wide(p + x, p + y)).collect();
            assert!(w[0] < 15.0 && w[0] <= w[1] && w[1] < w[2] && w[2] <= w[3] + 2.0, "{per}: {w:?}");
            assert!(b.top(p, p + 700) < 90.0, "{per}: {}", b.top(p, p + 700));
            assert!(b.ramp.is_none() && w[3] > 40.0, "{per}: whole again {w:?}");
        }
    }
    /// after a Stop nobody knows where the toy is: even from the far end it's a slow move
    #[test]
    fn play_after_stop_looks_for_the_middle_slowly() {
        let mut b = Bench::new(350.0, (5.0, 95.0));
        b.play(); b.run(20);
        let (from, to, _, d) = b.gate.unwrap();
        assert!(from == (0.0, 1.0) && d as f64 >= UNKNOWN_MS && (to - 0.5).abs() < 0.01, "{:?}", b.gate);
        // … and paused without one known move nothing starts
        let mut b = Bench::new(350.0, (5.0, 95.0));
        b.pause(); b.run(2000);
        assert!(b.moves == 0 && b.settle.is_none());
    }
    /// Stop in the middle of every step: not one more move
    #[test]
    fn stop_ends_it_at_once() {
        for at in (10..2500).step_by(70) { for again in [false, true] {
            let mut b = Bench::new(350.0, (5.0, 95.0));
            b.play(); b.run(8130); b.pause(); b.run(if again { 400 } else { at });
            if again { b.play(); b.run(at); }
            b.stop();
            let n = b.moves; b.run(3000);
            assert_eq!(n, b.moves, "{at} {again}");
        } }
    }
    /// pause, play, pause … faster than any of the steps: never faster than the guard (looked at in every move), never out of the
    /// range, and after the last pause it rests in the middle
    #[test]
    fn quick_pause_play_pause() {
        for gap in [10, 30, 80, 150, 260, 500, 900] {
            let mut b = Bench::new(260.0, (10.0, 90.0));
            b.play(); b.run(8070);
            let p = b.ms;
            for k in 0..9 { if k % 2 == 0 { b.pause() } else { b.play() } b.run(gap); }
            b.run(4000);
            assert!(b.settle.is_none() && (b.real() - 50.0).abs() < 1.0, "{gap}: {}", b.real());
            let (lo, hi) = b.ends(p, b.ms);
            assert!(lo >= 9.0 && hi <= 91.0, "{gap}: {lo} to {hi}");
            assert!(b.top(p + 1050, b.ms) < 80.0, "{gap}: {}", b.top(p + 1050, b.ms));
        }
    }
    /// a PC that stands still for a moment: the rest of the way is later, not faster
    #[test]
    fn a_hiccup_never_makes_it_faster() {
        let mut b = Bench::new(600.0, (5.0, 95.0));
        b.play(); b.run(8500); b.pause(); b.run(700);
        for _ in 0..90 { let x = b.real(); b.trace.push(x); b.ms += 10; }
        let from = b.ms;
        b.run(3000);
        assert!(b.top(from, b.ms) <= 80.0, "{}", b.top(from, b.ms));
        assert!((b.real() - 50.0).abs() < 1.0);
    }
    /// a toy with a very low speed limit still arrives
    #[test]
    fn a_slow_toy_arrives_too() {
        let mut b = Bench::new(2500.0, (5.0, 95.0));
        b.limit = 0.05;
        b.play(); b.run(12_000); b.pause(); b.run(9000);
        assert!((b.real() - 50.0).abs() < 1.0, "{}", b.real());
    }
    /// a video that waits for data: nothing for a moment, then it's a pause
    #[test]
    fn a_short_wait_is_no_pause() {
        let now = Instant::now();
        let mut s = Settle::new(50.0, 0.8, now + WAIT);
        let at = Some(At { pos: 20.0, to: 20.0, left_ms: 0.0 });
        assert!(matches!(s.tick(now + Duration::from_millis(390), at, false), (false, None)) && !s.started());
        assert!(s.tick(now + WAIT, at, false).1.is_some() && s.started());
    }
    #[test]
    fn positions_go_there_and_back() { for p in [0.0, 5.0, 50.0, 95.0, 100.0] { assert!((engine_pos(toy_pos(p / 100.0)) - p).abs() < 1e-9); } }
}
