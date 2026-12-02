# SteamyToy changes to buttplug_server 12.0.2

This is buttplug_server 12.0.2 from crates.io (BSD-3-Clause, © Nonpolynomial Labs LLC, https://buttplug.io)
with five changes:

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

Everything else is unchanged. SteamyToy uses it through `[patch.crates-io]` in `app/src-tauri/Cargo.toml`.
