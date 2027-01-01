// Buttplug Rust Source Code File - See https://buttplug.io for more info.
//
// Copyright 2016-2026 Nonpolynomial Labs LLC. All rights reserved.
//
// Licensed under the BSD 3-Clause license. See LICENSE file in the project root
// for full license information.
use uuid::Uuid;

use crate::device::{
  hardware::{HardwareCommand, HardwareWriteCmd},
  protocol::{ProtocolHandler, ProtocolKeepaliveStrategy, generic_protocol_setup},
};
use buttplug_core::errors::ButtplugDeviceError;
use buttplug_server_device_config::Endpoint;

generic_protocol_setup!(SvakomV3, "svakom-v3");

#[derive(Default)]
pub struct SvakomV3 {}

impl ProtocolHandler for SvakomV3 {
  fn keepalive_strategy(&self) -> ProtocolKeepaliveStrategy {
    ProtocolKeepaliveStrategy::HardwareRequiredRepeatLastPacketStrategy
  }

  fn handle_output_vibrate_cmd(
    &self,
    feature_index: u32,
    feature_id: Uuid,
    speed: u32,
  ) -> Result<Vec<HardwareCommand>, ButtplugDeviceError> {
    Ok(vec![
      HardwareWriteCmd::new(
        &[feature_id],
        Endpoint::Tx,
        [
          0x55,
          if feature_index == 0 { 0x03 } else { 0x09 },
          if feature_index == 0 { 0x03 } else { 0x00 },
          0x00,
          if speed == 0 { 0x00 } else { 0x01 },
          speed as u8,
        ]
        .to_vec(),
        false,
      )
      .into(),
    ])
  }

  fn handle_output_rotate_cmd(
    &self,
    _feature_index: u32,
    feature_id: Uuid,
    speed: i32,
  ) -> Result<Vec<HardwareCommand>, ButtplugDeviceError> {
    Ok(vec![
      HardwareWriteCmd::new(
        &[feature_id],
        Endpoint::Tx,
        [0x55, 0x08, 0x00, 0x00, speed.unsigned_abs() as u8, 0xff].to_vec(),
        false,
      )
      .into(),
    ])
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  // SteamyToy (F117): -10 used to become 246, nearly full speed
  #[test]
  fn backwards_is_not_full_speed() {
    let handler = SvakomV3::default();
    for (speed, want) in [(-10, 10), (10, 10), (0, 0)] {
      let commands = handler
        .handle_output_rotate_cmd(0, Uuid::nil(), speed)
        .expect("a rotate command");
      let HardwareCommand::Write(write) = &commands[0] else {
        panic!("expected a write");
      };
      assert_eq!(write.data()[4], want, "{speed}");
    }
  }
}
