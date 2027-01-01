//! SteamyToy: how long the toy takes to answer. A Lovense toy says "OK;" to every command, so each one is timed from the moment it
//! goes out until its answer is back. One toy at a time: the one that got the last command.
use std::{
  collections::VecDeque,
  sync::Mutex,
  time::{Duration, Instant},
};

#[derive(Default)]
struct Echo {
  who: String,
  sent: VecDeque<Instant>,
  got: VecDeque<(Instant, f64)>,
  slot_ms: Option<f64>,
  total: u64,
  /// (1.118.3) the last command that goes out, also when its answer is already back
  last_sent: Option<Instant>,
}

/// The last answers in ms (oldest first, at most 24, not older than a minute), and what Bluetooth's time slots are
#[derive(Default, Clone, Debug)]
pub struct Answers {
  pub last: Vec<f64>,
  pub slot_ms: Option<f64>,
  pub total: u64,
}

const KEEP: usize = 24;
const OLD: Duration = Duration::from_secs(60);
static ECHO: Mutex<Option<Echo>> = Mutex::new(None);

fn with<R>(f: impl FnOnce(&mut Echo) -> R) -> R {
  f(ECHO
    .lock()
    .unwrap_or_else(|e| e.into_inner())
    .get_or_insert_default())
}

/// a command a Lovense toy answers with "OK;" (questions get other answers)
fn answered(data: &[u8]) -> bool {
  data.ends_with(b";")
    && [&b"Vibrate"[..], b"Mply", b"Rotate", b"Air:"]
      .iter()
      .any(|c| data.starts_with(c))
}

/// a toy that just connected: nothing known yet
pub fn fresh(who: &str) {
  with(|e| {
    *e = Echo {
      who: who.to_owned(),
      ..Default::default()
    }
  });
}

pub fn slot(who: &str, ms: Option<f64>) {
  with(|e| {
    if e.who == who {
      e.slot_ms = ms;
    }
  });
}

pub fn sent(who: &str, data: &[u8], at: Instant) {
  if !answered(data) {
    return;
  }
  with(|e| {
    if e.who != who {
      *e = Echo {
        who: who.to_owned(),
        ..Default::default()
      };
    }
    // (an answer that never came: not taken for the next one's)
    while e
      .sent
      .front()
      .is_some_and(|s| at.saturating_duration_since(*s) > Duration::from_millis(1000))
    {
      e.sent.pop_front();
    }
    e.sent.push_back(at);
    e.last_sent = Some(at);
  });
}

pub fn heard(who: &str, data: &[u8], at: Instant) {
  if data != b"OK;" && data != b"ERR;" {
    return;
  }
  with(|e| {
    if e.who != who {
      return;
    }
    if let Some(s) = e.sent.pop_front() {
      e.got
        .push_back((at, at.saturating_duration_since(s).as_secs_f64() * 1000.0));
      e.total += 1;
      while e.got.len() > KEEP {
        e.got.pop_front();
      }
    }
  });
}

pub fn answers() -> Answers {
  with(|e| Answers {
    last: e
      .got
      .iter()
      .filter(|g| g.0.elapsed() < OLD)
      .map(|g| g.1)
      .collect(),
    slot_ms: e.slot_ms,
    total: e.total,
  })
}

/// SteamyToy 1.118.3: may the next command go out now? Not while two are still waiting for their "OK;" (younger than 0.4 s), and not
/// sooner than one Bluetooth time slot after the last one: the toy takes one command per slot, and two in one slot piled up (the
/// user on a dense Hero: "the gush started choking ... it starts to put many of the spikes together and also leave some areas behind").
/// Only a Lovense toy that answers is ever held: for any other `sent` was never called
pub fn may_send(now: Instant) -> bool {
  with(|e| {
    let young = e.sent.iter().filter(|s| now.saturating_duration_since(**s) < Duration::from_millis(400)).count();
    let slot = Duration::from_secs_f64(e.slot_ms.unwrap_or(60.0).clamp(15.0, 60.0) / 1000.0);
    let last = e.sent.back().copied().or(e.last_sent);
    // (1.118.4) on slow slots one command at a time: never a second one waiting behind it
    let most = if e.slot_ms.is_some_and(|s| s > 31.0) { 1 } else { 2 };
    young < most && last.is_none_or(|l| now.saturating_duration_since(l) >= slot)
  })
}

/// SteamyToy 1.118.4: the link has slow time slots right now (Windows' 60 ms ones)
pub fn slow() -> bool {
  with(|e| e.slot_ms.is_some_and(|s| s > 31.0))
}
