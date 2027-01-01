# SteamyToy changes to buttplug_server 12.0.2

This is buttplug_server 12.0.2 from crates.io (BSD-3-Clause, © Nonpolynomial Labs LLC, https://buttplug.io)
with these changes:

- `src/device/protocol_impl/thehandy_v3/mod.rs`: when a Handy (firmware 4+) connects, its own stroke zone is set
  to the full length (`RequestSliderStrokeSet { min: 0, max: 1 }`). The Handy fits every move into that zone, so a
  zone set to half on the toy made every stroke go only half way. SteamyToy has its own stroke range per toy.
- `src/device/protocol_impl/thehandy_v3/mod.rs`: position moves are sent with `stop_on_target: true` (was false).
  With false the Handy treats the target as a waypoint and keeps moving at the same speed until the next
  command arrives – after a rest or a long slow move it ran on to the very end of its stroke (0 % or 100 %),
  far beyond the script and the user's stroke range. SteamyToy sends one move per script segment, so every
  move has to end exactly at its target.
- `src/device/server_device_manager.rs`: `ServerDeviceManager::shutdown()` is `pub` instead of `pub(crate)`.
  A client disconnect only stops scanning and the motors – it never disconnects the toys' Bluetooth links. When
  SteamyToy then quits, Windows can keep holding the link and the toy stays invisible to the next start until it's
  switched off and on. SteamyToy calls `shutdown()` on exit, which disconnects every toy cleanly.
- `src/device/server_device_manager.rs`: new `ServerDeviceManager::disconnect_device(index)` hangs up one device
  (SteamyToy's Disconnect button). Buttplug's client has no way to drop a single device.
- `src/device/device_handle.rs`: a stop is always written to the toy. Before, a stop right after a "level 0" was dropped as
  a duplicate and reported as done at once. The 0 was still waiting (Buttplug collects commands for 75 ms), and when
  SteamyToy closed the link right after, it was lost and the toy kept running. Checked by the tests in `src/toy_fake.rs`.
- `src/device/device_task.rs`, `src/device/device_handle.rs` (`collect_time`): a toy that doesn't move to a position waits
  15 ms for commands that belong together, and two writes start at least 75 ms apart. Before, every command waited 75 ms and
  a newer one replaced it, so from 5 hits a second on the pauses between them were swallowed. A stop still goes out at once.
  Checked by the tests in `src/toy_fake.rs`.
- `src/device/device_task.rs` (`set_quick_gap`): while close hits play on a quick Bluetooth link SteamyToy may shorten the least time
  between two writes (75 to 50 ms), only for toys without a gap of their own that don't move to a position. A stop still goes out at once.
- `src/device/device_handle.rs`, `src/device/device_task.rs` (`halt`), `src/device/protocol.rs` (`handle_halt_cmd`),
  `src/device/protocol_impl/thehandy_v3/mod.rs`: a stop reaches toys that move to positions. They have no "level 0", so a stop
  sent them nothing and still said it was done: a slow move ran on to its target, and a move that was still waiting went out
  after the stop. Now the waiting move is dropped, a Handy (firmware 4+) gets its own stop message (`RequestHdspStop`), and the
  same move again after a stop is no longer taken for a repeat. Other toys of this kind have no stop message in this library:
  the move that already runs ends at its target. Checked with a made-up Handy and Launch in `src/toy_fake.rs`.
- `src/device/device_task.rs`, `src/device/device_handle.rs` (`WriteResult`, `write_lost`): a stop says "done" only when it was
  written. Before, a failed write, a toy that didn't answer within a second and an io task that had ended all said Ok, so
  SteamyToy's second try never ran. Now each of them is an error (after 0.8 s at the latest). One command that fails doesn't hold
  up the others, and after a failed write nothing counts as a repeat, so the same "level 0" is written again. While a toy
  connects, a stop that fails is only logged. Checked by the tests in `src/toy_fake.rs`.
- `src/device/device_task.rs`, `src/device/device_handle.rs`: only a disconnect ends a toy's io task. Before, one keepalive that
  got lost, or a toy that sent more messages than fit into the event channel, ended it while the toy stayed connected, and every
  level and stop after that was thrown away with an Ok. A command into a task that has ended is an error now.
- `src/device/protocol_impl/cowgirl.rs`, `sexverse_v1.rs`, `sexverse_v3.rs`, `svakom/svakom_v3.rs`: a negative rotation speed
  (backwards) was cut down to a byte, so -10 became 246, nearly full speed. Now it's 10. These protocols have no direction.
- `src/device/server_device_manager_event_loop.rs` (`connect_failures`): says when a supported device was found but its connection
  failed. Before, that was only a line in the log, and the device was ignored until the next scan. SteamyToy scans again then.
  Checked by the tests in `src/toy_fake.rs`.

Everything else is unchanged. SteamyToy uses it through `[patch.crates-io]` in `app/src-tauri/Cargo.toml`.
