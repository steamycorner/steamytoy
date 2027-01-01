// Buttplug Rust Source Code File - See https://buttplug.io for more info.
//
// Copyright 2016-2026 Nonpolynomial Labs LLC. All rights reserved.
//
// Licensed under the BSD 3-Clause license. See LICENSE file in the project root
// for full license information.

//! Device Task - Unified async task for device communication
//!
//! This module contains the main event loop that handles:
//! - Outgoing hardware commands (with optional batching/deduplication)
//! - Keepalive packet management
//! - Hardware disconnect detection

use std::{
  collections::VecDeque,
  sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
  },
  time::Duration,
};

use buttplug_core::{errors::ButtplugDeviceError, util::async_manager};
use futures::future;
use tokio::{
  select,
  sync::{broadcast::error::RecvError, mpsc::Receiver, oneshot},
  time::Instant,
};

use super::{
  hardware::{Hardware, HardwareCommand, HardwareEvent, HardwareWriteCmd},
  protocol::{ProtocolHandler, ProtocolKeepaliveStrategy},
};

/// Bounded wait for a write-acknowledged command to reach hardware.
///
/// Stop commands (and therefore shutdown) end after this elapses even if the
/// device io task never reports the write, so a wedged or dead device cannot
/// hang shutdown.
/// SteamyToy: with an error then, never Ok, and 0.8 s instead of 1 s: SteamyToy itself waits 1 s.
pub(crate) const WRITE_ACK_TIMEOUT: Duration = Duration::from_millis(800);

/// SteamyToy: what an acknowledged message hears back: Ok only when every one of its writes worked
pub(crate) type WriteResult = Result<(), ButtplugDeviceError>;

/// A unit of work handed to the device io task.
///
/// A message carrying an [`oneshot::Sender`] ack is *urgent*: the io task merges
/// it into any pending batch, flushes everything to hardware immediately
/// regardless of the batch deadline, then fires the ack. Messages without an ack
/// keep the exact prior batching behaviour, so normal output is unchanged.
pub struct DeviceTaskMessage {
  /// Hardware commands to write.
  pub commands: Vec<HardwareCommand>,
  /// When set, the io task flushes immediately and signals once the write has
  /// reached hardware.
  pub write_ack: Option<oneshot::Sender<WriteResult>>,
  /// SteamyToy: a stop for a toy that moves to positions. Every write that still waits is thrown away first: a move has
  /// nothing in common with the stop that would replace it, so it went out after the stop.
  pub halt: bool,
}

impl DeviceTaskMessage {
  /// Build a fire-and-forget message (normal output path).
  pub fn fire_and_forget(commands: Vec<HardwareCommand>) -> Self {
    Self {
      commands,
      write_ack: None,
      halt: false,
    }
  }

  /// Build a write-acknowledged message and return the receiver its caller
  /// awaits to know the write reached hardware.
  pub fn acknowledged(commands: Vec<HardwareCommand>) -> (Self, oneshot::Receiver<WriteResult>) {
    let (tx, rx) = oneshot::channel();
    (
      Self {
        commands,
        write_ack: Some(tx),
        halt: false,
      },
      rx,
    )
  }
}

/// SteamyToy 1.151.2: the least time between two writes while fast hits play on a quick link (ms), 0 = each device's own gap.
/// Only shortens it, and only for toys with `collect`
static QUICK_GAP_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
pub fn set_quick_gap(ms: u64) {
  QUICK_GAP_MS.store(ms, std::sync::atomic::Ordering::Relaxed);
}
fn least_gap(own: Duration) -> Duration {
  match QUICK_GAP_MS.load(std::sync::atomic::Ordering::Relaxed) {
    0 => own,
    ms => own.min(Duration::from_millis(ms)),
  }
}

/// Configuration for the device task
pub struct DeviceTaskConfig {
  /// Duration to wait before flushing batched commands (None = no batching)
  pub message_gap: Option<Duration>,
  /// SteamyToy: with this set, a command only waits this long for others that belong to it, and `message_gap` is the
  /// least time between two flushes (start to start) instead of a wait in front of every one. None = as it always was
  pub collect: Option<Duration>,
  /// Whether the hardware requires keepalive packets
  pub requires_keepalive: bool,
  /// The keepalive strategy from the protocol handler
  pub keepalive_strategy: ProtocolKeepaliveStrategy,
  /// SteamyToy: set when a write failed. The device handle then forgets what it sent last, or the same command again
  /// (a "level 0") would count as a repeat and never be written
  pub write_lost: Arc<AtomicBool>,
}

/// Run the device communication task under its device owner's task group.
pub async fn run_owned_device_task(
  hardware: Arc<Hardware>,
  _handler: Arc<dyn ProtocolHandler>,
  config: DeviceTaskConfig,
  mut command_receiver: Receiver<DeviceTaskMessage>,
) {
  run_device_task(hardware, config, &mut command_receiver).await;
}

/// Run the device communication task (internal implementation).
///
/// This is separated from spawn_device_task to allow for easier testing
/// and potential future use in non-spawned contexts.
/// Drain every pending command to hardware, returning the last write command so
/// the caller can record it for keepalive replay. Shared by the batch-deadline
/// and urgent-flush paths so neither duplicates the flush logic.
///
/// SteamyToy: one that fails doesn't hold up the rest; the first error comes back too.
async fn flush_pending(
  hardware: &Hardware,
  pending: &mut VecDeque<HardwareCommand>,
  track_keepalive: bool,
  write_lost: &AtomicBool,
) -> (Option<HardwareWriteCmd>, WriteResult) {
  let mut last_write: Option<HardwareWriteCmd> = None;
  let mut result = Ok(());
  while let Some(cmd) = pending.pop_front() {
    if let Err(e) = hardware.parse_message(&cmd).await {
      warn!("A command didn't reach {}: {:?}", hardware.name(), e);
      write_lost.store(true, Ordering::Release);
      if result.is_ok() {
        result = Err(e);
      }
    }
    if track_keepalive && let HardwareCommand::Write(ref write_cmd) = cmd {
      last_write = Some(write_cmd.clone());
    }
  }
  (last_write, result)
}

async fn run_device_task(
  hardware: Arc<Hardware>,
  config: DeviceTaskConfig,
  command_receiver: &mut Receiver<DeviceTaskMessage>,
) {
  let mut hardware_events = hardware.event_stream();
  let device_wait_duration = config.message_gap;
  let requires_keepalive = config.requires_keepalive;
  let strategy = config.keepalive_strategy;
  let write_lost = config.write_lost;

  let strategy_duration =
    if let ProtocolKeepaliveStrategy::RepeatLastPacketStrategyWithTiming(duration) = strategy {
      Some(duration)
    } else {
      None
    };

  // Track last write command for keepalive replay
  let track_keepalive = (requires_keepalive
    && matches!(
      strategy,
      ProtocolKeepaliveStrategy::HardwareRequiredRepeatLastPacketStrategy
    ))
    || matches!(
      strategy,
      ProtocolKeepaliveStrategy::RepeatLastPacketStrategyWithTiming(_)
    );
  let mut keepalive_packet: Option<HardwareWriteCmd> = None;

  // Batching state: pending commands and when to flush them
  let mut pending_commands: VecDeque<HardwareCommand> = VecDeque::new();
  let mut batch_deadline: Option<Instant> = None;
  let mut last_flush: Option<Instant> = None;
  // SteamyToy: the last keepalive didn't get through (said once, not every time)
  let mut keepalive_failing = false;

  loop {
    // Calculate keepalive timeout
    let keepalive_fut = async {
      if let Some(duration) = strategy_duration {
        async_manager::sleep(duration).await;
      } else if requires_keepalive {
        async_manager::sleep(Duration::from_secs(5)).await; // iOS Bluetooth default
      } else {
        future::pending::<()>().await;
      }
    };

    // Calculate batch flush timeout (only if we're batching)
    let batch_fut = async {
      match batch_deadline {
        Some(deadline) => {
          async_manager::sleep(deadline.saturating_duration_since(Instant::now())).await
        }
        None => future::pending::<()>().await,
      }
    };

    select! {
      biased;

      // Priority 1: Incoming commands
      msg = command_receiver.recv() => {
        let Some(message) = msg else {
          info!("No longer receiving messages from device parent, breaking");
          // Best-effort flush so a stop sitting in the batch window still lands
          // when our command channel closes (e.g. during shutdown teardown).
          // We are about to break, so keepalive tracking is unnecessary here.
          let _ = flush_pending(&hardware, &mut pending_commands, false, &write_lost).await;
          break;
        };
        let commands = message.commands;
        let write_ack = message.write_ack;

        if message.halt {
          pending_commands.retain(|waiting| !matches!(waiting, HardwareCommand::Write(_)));
        }

        if let Some(ack) = write_ack {
          // An acknowledged message is urgent (stop path): merge it into any
          // pending batch with the standard dedupe, flush everything to hardware
          // now regardless of the batch deadline, then signal the caller. The
          // dedupe must apply even with an empty pending queue: a multi-feature
          // stop accumulates one full-state write per feature in a single
          // message, and only the final state may reach hardware.
          for command in commands {
            pending_commands.retain(|existing| !command.overlaps(existing));
            pending_commands.push_back(command);
          }
          last_flush = Some(Instant::now());
          let (write, result) =
            flush_pending(&hardware, &mut pending_commands, track_keepalive, &write_lost).await;
          if let Some(write) = write {
            keepalive_packet = Some(write);
          }
          batch_deadline = None;
          // Acknowledgement is best-effort: a dropped receiver means the caller
          // no longer cares (e.g. they raced ahead to disconnect).
          let _ = ack.send(result);
        } else if let Some(device_wait_duration) = device_wait_duration {
          // Batching enabled
          if pending_commands.is_empty() {
            // First batch - add directly without deduplication (matches old behavior)
            pending_commands.extend(commands);
            let now = Instant::now();
            batch_deadline = Some(match config.collect {
              Some(collect) => {
                (now + collect).max(last_flush.map_or(now, |t| t + least_gap(device_wait_duration)))
              }
              None => now + device_wait_duration,
            });
          } else {
            // Subsequent batches - deduplicate each command against existing
            for command in commands {
              pending_commands.retain(|existing| !command.overlaps(existing));
              pending_commands.push_back(command);
            }
          }
        } else {
          // No batching - send immediately
          trace!("No wait duration, sending commands immediately: {:?}", commands);
          let mut now = VecDeque::from(commands);
          if let (Some(write), _) =
            flush_pending(&hardware, &mut now, track_keepalive, &write_lost).await
          {
            keepalive_packet = Some(write);
          }
        }
      }

      // Priority 2: Batch deadline reached - flush pending commands
      _ = batch_fut => {
        trace!("Batch deadline reached, sending {} commands", pending_commands.len());
        last_flush = Some(Instant::now());
        if let (Some(write), _) =
          flush_pending(&hardware, &mut pending_commands, track_keepalive, &write_lost).await
        {
          keepalive_packet = Some(write);
        }
        batch_deadline = None;
      }

      // Priority 3: Keepalive timer
      _ = keepalive_fut => {
        let result = match &strategy {
          ProtocolKeepaliveStrategy::RepeatLastPacketStrategyWithTiming(duration) => {
            if hardware.time_since_last_write().await > *duration {
              if let Some(ref packet) = keepalive_packet {
                hardware.write_value(packet).await
              } else {
                warn!("No keepalive packet available, device may disconnect.");
                Ok(())
              }
            } else {
              Ok(())
            }
          }
          ProtocolKeepaliveStrategy::HardwareRequiredRepeatPacketStrategy(packet) => {
            hardware.write_value(packet).await
          }
          ProtocolKeepaliveStrategy::HardwareRequiredRepeatLastPacketStrategy => {
            if let Some(ref packet) = keepalive_packet {
              hardware.write_value(packet).await
            } else {
              Ok(())
            }
          }
        };
        // SteamyToy: tried again next time. Before, one lost keepalive ended this task while the toy stayed connected, and
        // every level and every stop after it was thrown away. Only a disconnect ends it.
        if let Err(e) = &result
          && !keepalive_failing
        {
          warn!("Error writing keepalive packet, trying again: {:?}", e);
        }
        keepalive_failing = result.is_err();
      }

      // Priority 4: Hardware events (disconnection)
      hw_event = hardware_events.recv() => {
        match hw_event {
          Ok(HardwareEvent::Disconnected(_)) | Err(RecvError::Closed) => {
            info!("Hardware disconnected, shutting down task");
            return;
          }
          // SteamyToy: the toy said more than fits while a write was on its way. The oldest ones are gone, the toy isn't
          Err(RecvError::Lagged(n)) => debug!("Missed {n} hardware events"),
          Ok(_) => {}
        }
      }
    }
  }
  info!("Leaving task for {}", hardware.name());
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::device::{
    hardware::{
      HardwareInternal,
      HardwareReadCmd,
      HardwareReading,
      HardwareSubscribeCmd,
      HardwareUnsubscribeCmd,
    },
    protocol::ProtocolKeepaliveStrategy,
  };
  use buttplug_server_device_config::Endpoint;
  use futures::future::{self, BoxFuture, FutureExt};
  use std::sync::Mutex as StdMutex;
  use tokio::sync::broadcast;
  use uuid::Uuid;

  struct RecordingHardwareInternal {
    writes: Arc<StdMutex<Vec<HardwareWriteCmd>>>,
    event_sender: broadcast::Sender<HardwareEvent>,
  }

  impl RecordingHardwareInternal {
    fn new(writes: Arc<StdMutex<Vec<HardwareWriteCmd>>>) -> Self {
      let (event_sender, _) = broadcast::channel(256);
      Self {
        writes,
        event_sender,
      }
    }
  }

  impl HardwareInternal for RecordingHardwareInternal {
    fn disconnect(
      &self,
    ) -> BoxFuture<'static, Result<(), buttplug_core::errors::ButtplugDeviceError>> {
      future::ready(Ok(())).boxed()
    }

    fn event_stream(&self) -> broadcast::Receiver<HardwareEvent> {
      self.event_sender.subscribe()
    }

    fn read_value(
      &self,
      msg: &HardwareReadCmd,
    ) -> BoxFuture<'static, Result<HardwareReading, buttplug_core::errors::ButtplugDeviceError>>
    {
      future::ready(Ok(HardwareReading::new(msg.endpoint(), &[]))).boxed()
    }

    fn write_value(
      &self,
      msg: &HardwareWriteCmd,
    ) -> BoxFuture<'static, Result<(), buttplug_core::errors::ButtplugDeviceError>> {
      self
        .writes
        .lock()
        .expect("Test mutex poisoned")
        .push(msg.clone());
      future::ready(Ok(())).boxed()
    }

    fn subscribe(
      &self,
      _msg: &HardwareSubscribeCmd,
    ) -> BoxFuture<'static, Result<(), buttplug_core::errors::ButtplugDeviceError>> {
      future::ready(Ok(())).boxed()
    }

    fn unsubscribe(
      &self,
      _msg: &HardwareUnsubscribeCmd,
    ) -> BoxFuture<'static, Result<(), buttplug_core::errors::ButtplugDeviceError>> {
      future::ready(Ok(())).boxed()
    }
  }

  fn rotate_direction_toggle_write() -> HardwareCommand {
    HardwareWriteCmd::new(
      &[Uuid::new_v4()],
      Endpoint::Tx,
      b"RotateChange;".to_vec(),
      false,
    )
    .into()
  }

  fn rotate_speed_write(speed: u32) -> HardwareCommand {
    const SPEED_COMMAND_UUID: Uuid = uuid::uuid!("11111111-1111-1111-1111-111111111111");
    HardwareWriteCmd::new(
      &[SPEED_COMMAND_UUID],
      Endpoint::Tx,
      format!("Rotate:{speed};").into_bytes(),
      false,
    )
    .into()
  }

  #[tokio::test]
  async fn batched_direction_toggles_all_survive() {
    let writes = Arc::new(StdMutex::new(Vec::new()));
    let hardware = Arc::new(Hardware::new(
      "test",
      "test-address",
      &[Endpoint::Tx],
      &None,
      false,
      Box::new(RecordingHardwareInternal::new(writes.clone())),
    ));

    let (sender, mut receiver) = tokio::sync::mpsc::channel(16);
    let config = DeviceTaskConfig {
      message_gap: Some(Duration::from_millis(75)),
      collect: None,
      requires_keepalive: false,
      keepalive_strategy: ProtocolKeepaliveStrategy::HardwareRequiredRepeatLastPacketStrategy,
      write_lost: Default::default(),
    };
    let task = tokio::spawn(async move {
      run_device_task(hardware, config, &mut receiver).await;
    });

    // Both messages land inside the 75ms batching window.
    sender
      .send(DeviceTaskMessage::fire_and_forget(vec![
        rotate_direction_toggle_write(),
        rotate_speed_write(10),
      ]))
      .await
      .unwrap();
    sender
      .send(DeviceTaskMessage::fire_and_forget(vec![
        rotate_direction_toggle_write(),
        rotate_speed_write(10),
      ]))
      .await
      .unwrap();

    async_manager::sleep(Duration::from_millis(150)).await;
    drop(sender);
    let _ = task.await;

    let recorded = writes.lock().expect("Test mutex poisoned");
    let toggle_count = recorded
      .iter()
      .filter(|cmd| cmd.data() == b"RotateChange;")
      .count();
    assert_eq!(
      toggle_count, 2,
      "Both direction toggles must reach hardware"
    );
  }
}
