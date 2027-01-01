# SteamyToy changes to buttplug_server_hwmgr_btleplug 12.0.3

This is buttplug_server_hwmgr_btleplug 12.0.3 from crates.io (BSD-3-Clause, © Nonpolynomial Labs LLC, https://buttplug.io)
with two changes in `src/btleplug_hardware.rs`:

- After connecting, a toy that isn't a Handy gets Windows' quick connection settings (`ThroughputOptimized`). A Bluetooth toy
  only listens in fixed time slots; with the slots Windows picks by itself each command lands up to one slot late, so short
  vibrations came out longer or shorter. It's a request: when the toy or Windows says no, everything is as before. The slots
  before and after are written to the log, and so are commands Windows held for more than 40 ms (at most one line in 10 s).
- `src/echo.rs` (new): times each command of a Lovense toy until its "OK;" is back, so the app knows the link's delay and how even it is.
  When the slots become slow again later, the quick ones are asked for again.

Everything else is unchanged. SteamyToy uses it through `[patch.crates-io]` in `app/src-tauri/Cargo.toml`.
