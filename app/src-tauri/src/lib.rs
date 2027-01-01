pub mod autoscript;
pub mod audio;
mod lock;   // (1.123.0, TODO 138: the app lock)
mod shot;   // (1.24.0) Ctrl + D: a covered picture of the window
mod bye;   // (1.24.0) closing: one way out for everything
mod boxes;   // (1.5.10) the body parts' boxes on every frame, for censored mode
mod busy;   // (1.188.0) does another program need the PC right now?
mod keep;   // (1.187.0) a small AI goes out of the memory when it had nothing to do
pub mod nude;   // the part finder (NudeNet)
pub mod gpu;   // what everything that looks at a video shares
mod ffmpeg;
mod soundfix;   // (1.117.7) AC-3 / DTS sound the window can't play: the player warns
mod changes;   // a video's cuts, and whether it's a loop
mod models;
pub mod beatthis;
pub mod decode;
mod engine;
mod files;   // (1.5.0) steamylib like the Explorer: move, rename, undo, drag out
pub mod input;
mod library;
mod called;   // (1.82.0) a script's own name
mod looks;   // (1.169.0) a script's own steamyhelper look
mod keeper;   // (1.80.0) the one door every script leaves through, and what was deleted
mod privacy;
mod report;   // (1.8.0) the problem report
pub mod rhythm;
mod roll;
#[cfg(test)]
mod songlab;
mod crashnet;
mod store;
mod shapes;   // (1.198.0) the hit shapes you draw yourself
mod styles;   // (1.190.0) every style of yours is a file of its own
mod twins;   // (1.90.0) the same video in two folders is one clip
mod softpause;   // (1.92.0) strokers: pause slows down to the safe spot, play grows from it
mod strokes;   // (1.75.0) strokes that fit inside the stroker guard
mod toy;
#[cfg(test)]
mod toy_fake;
mod update;
mod round;   // (1.14.0) the script of a clip that repeats
mod fix;
#[allow(dead_code)]   // (the tests use all of it, the app only `run_with`)
mod motor;   // what a motor does with a script; since 1.198.0 also behind the drawn hit shapes (shapes.rs)
mod seen;   // (1.27.0) a quick look at the whole library
mod sfile;   // (1.127.0, TODO 140) .steamyscript: both endings, there and back
mod versions;   // (1.24.0) how new a script is
pub mod bar;   // (1.115.0) a cockhero's beat bar → steamyheroscript
mod hero;   // (1.53.0) steamyhero: Cock Hero projects, step 1 = songs, beats, breaks, words
mod vfps;   // (1.3.15) a video's real frame rate for steamyedit
pub mod upscale;
mod winexe;   // (1.3.19) Upscale ×2
mod cmd;   // (1.67.0) the commands, one file per tab
#[allow(unused_imports)]
use cmd::{settings::*, vibe::*, lib::*, gen_tab::*, fix::*, edit::*, k4::*, hero::*, window::*, export::*};

use engine::{Engine, Funscript};
use parking_lot::Mutex;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use store::{Db, Settings, SettingsStore, VideoRow, VideoSettings, WindowState};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, DragDropEvent, Emitter, Listener, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use toy::{ToyManager, ToyStatus};

pub struct AppState {
    settings: Arc<SettingsStore>,
    db: Arc<Db>,
    toys: Arc<ToyManager>,
    engine: Arc<Engine>,
    window: Mutex<Option<WindowState>>,
    data_dir: PathBuf,
    /// The audio curves of the video being auto-scripted (kept for instant re-tuning).
    autogen: Mutex<Option<(String, autoscript::Envelope)>>,
    /// steamyedit: files you picked with "Save as…" in this session – Save may write to them again without asking
    edit_paths: Mutex<std::collections::HashSet<PathBuf>>,
}

type R<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ------------------------------------------------------------------ run

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// (1.130.5) a second start with other data (`--data=` or none) than this one: the same file, but another steamytoy
fn other_data(args: &[String]) -> bool {
    let theirs = args.iter().find_map(|a| a.strip_prefix("--data=").map(|v| std::path::PathBuf::from(v.trim_matches('"'))));
    let low = |p: Option<&std::path::Path>| p.map(|p| p.to_string_lossy().to_lowercase());
    std::env::var_os("STEAMYTOY_PROFILE").is_none() && low(theirs.as_deref()) != low(store::home())
}
/// A second start of ANOTHER steamytoy file (a newer build from the release folder, a portable next to an installed
/// one): its path, when it's a different .exe than the one running. The same file again just shows the window.
fn other_build(args: &[String], cwd: &str) -> Option<std::path::PathBuf> {
    let first = args.first()?;
    let mut p = std::path::PathBuf::from(first);
    if p.is_relative() { p = std::path::Path::new(cwd).join(p); }
    if !p.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false) { return None; }
    let other = std::fs::canonicalize(&p).ok()?;
    let me = std::fs::canonicalize(std::env::current_exe().ok()?).ok()?;
    (other.to_string_lossy().to_lowercase() != me.to_string_lossy().to_lowercase()).then_some(other)
}

/// Started with `--replace=<pid>` (handed over by the steamytoy that ran before): wait until that one has stopped the
/// toy, let go of Bluetooth and quit (at most 15 s) – only then start, so the single-instance check lets this one in.
fn wait_for_handover() {
    let Some(pid) = std::env::args().find_map(|a| a.strip_prefix("--replace=").and_then(|v| v.parse::<u32>().ok())) else { return };
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
        let h = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if !h.is_null() { WaitForSingleObject(h, 15_000); CloseHandle(h); }
    }
    #[cfg(not(windows))]
    std::thread::sleep(std::time::Duration::from_millis(3000));
    std::thread::sleep(std::time::Duration::from_millis(300));
}

pub fn run() {
    // a test profile: the window's storage (localStorage, cache) in its folder too – WebView2 takes this over the default
    if let Some(p) = store::own() {   // (1.130.5: and --data)
        let w = p.join("webview");
        let _ = std::fs::create_dir_all(&w);
        // SAFETY: at the very start, before any other thread exists
        unsafe { std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &w); }
    }
    wait_for_handover();
    tauri::Builder::default()
        // 1.19.0 (user: "the keybind only works after i click out of the steamytoy window"): with raw input on, Windows doesn't
        // call our own keyboard hook while our own window is in front – the keys (also the stop keys) did nothing there
        .device_event_filter(tauri::DeviceEventFilter::Always)
        // Only one steamytoy at a time: a second start just shows the running window
        // (two copies scanning Bluetooth at once is asking for trouble).
        // "steamytoy.exe --quit" (the installer, before an update): the running copy quits cleanly –
        // stops the toy and lets go of it, so it's found again right away after the update.
        // ANOTHER steamytoy file started (e.g. a newer build): this one hands over – it starts that file, then quits
        // cleanly (toy stopped, Bluetooth let go); the new one waits for that (`--replace`) before it opens.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if args.iter().any(|a| a == "--quit") {
                log::info!("[update] asked to quit (installer) – closing cleanly");
                bye::quit(app);
            } else if bye::closing() {
                // (1.24.0: it's still letting go of the toy – the new one waits for that, then opens. It did nothing before)
                let exe = other_build(&args, &cwd).or_else(|| std::env::current_exe().ok());
                if let Some(exe) = exe { bye::again(&exe); }
            } else if let Some(newer) = other_build(&args, &cwd).or_else(|| other_data(&args).then(|| std::env::current_exe().ok()).flatten()) {
                log::info!("[start] another steamytoy was started ({}) – handing over to it", newer.display());
                // (1.130.5) its --data goes along: the Start menu's own steamytoy stays itself, a plain one stays plain
                match std::process::Command::new(&newer).arg(format!("--replace={}", std::process::id())).args(args.iter().filter(|a| a.starts_with("--data="))).spawn() {
                    Ok(_) => bye::quit(app),
                    Err(e) => { log::warn!("[start] couldn't start {}: {e}", newer.display()); show_main(app); }
                }
            } else {
                show_main(app);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(match store::own() {
                        Some(p) => tauri_plugin_log::TargetKind::Folder { path: p.join("logs"), file_name: None },
                        None => tauri_plugin_log::TargetKind::LogDir { file_name: None },
                    }),
                    // the Connect tab shows "Bluetooth sees …" and Buttplug's warnings from these
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Webview),
                ])
                // enough history to see what happened before a problem (the default kept only 40 KB and deleted
                // the rest – with many Bluetooth devices nearby that's a few minutes)
                .max_file_size(2_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .level(log::LevelFilter::Info)
                // Keep Buttplug's "Device … found" (Bluetooth diagnostics) but not its chatter
                .level_for("buttplug_server", log::LevelFilter::Warn)
                .level_for("buttplug_server::device::server_device_manager_event_loop", log::LevelFilter::Info)
                .level_for("buttplug_server_hwmgr_btleplug", log::LevelFilter::Warn)
                .level_for("buttplug_server_hwmgr_btleplug::btleplug_hardware", log::LevelFilter::Info)   // (1.101.0: "Bluetooth time slots" is an info line, it never got here)
                .level_for("buttplug_client", log::LevelFilter::Warn)
                .level_for("buttplug_client_in_process", log::LevelFilter::Warn)
                // (1.186.0, TODO 256: the sound reader says "skipped 4 bytes of junk" for every normal MP4, that's no warning)
                .level_for("symphonia_core", log::LevelFilter::Error)
                .level_for("symphonia_format_isomp4", log::LevelFilter::Error)
                .build(),
        )
        .setup(|app| {
            std::thread::spawn(crate::upscale::tidy_kept);   // (1.114.0: parts of a stopped upscale nobody went on with in two weeks)
            // "--quit" with no steamytoy running (it closed just before): nothing to do – don't open a window
            if std::env::args().any(|a| a == "--quit") {
                std::process::exit(0);
            }
            let data_dir = store::data_dir();
            let settings = Arc::new(SettingsStore::load(&data_dir));
            let db = Arc::new(Db::open_or_fresh(&data_dir)?.0);   // (bug hunt F22)
            cmd::export::sweep_zip();   // (bug hunt B18)
            cmd::repair::sweep();
            keeper::tidy(&db, &data_dir, true);   // (1.80.0: before the window asks for the library, so no deleted script shows)
            // a new-user test that kept the library (desk/new-user-test.ps1): per-video settings and history go
            if store::profile().is_some() && std::env::var("STEAMYTOY_PROFILE_RESET").is_ok_and(|v| v == "1") {
                if let Err(e) = db.forget_per_video() { log::warn!("[profile] couldn't reset the per-video settings: {e}"); }
            }
            let toys = ToyManager::new(app.handle().clone(), settings.clone());
            let engine = Engine::new(app.handle().clone(), toys.clone(), settings.clone());
            // (bug hunt D1) the crash net: a crash anywhere stops the toy, the same Stop as the button
            { let e = engine.clone(); crashnet::install(move || e.stop_all()); }
            app.manage(AppState { settings: settings.clone(), db, toys: toys.clone(), engine: engine.clone(), window: Mutex::new(None), data_dir, autogen: Mutex::new(None), edit_paths: Mutex::new(Default::default()) });

            // The window is drawn by Microsoft Edge (WebView2): switch off its browser features – they don't belong
            // in an app (the dropdown of things typed before, right-click menu, Ctrl+F / Ctrl+P / F5 / F12, zoom …)
            #[cfg(windows)]
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.with_webview(|wv| unsafe {
                    use webview2_com::Microsoft::Web::WebView2::Win32::*;
                    use windows::core::Interface;
                    let Ok(core) = wv.controller().CoreWebView2() else { return };
                    let Ok(s) = core.Settings() else { return };
                    let _ = s.SetAreDefaultContextMenusEnabled(false);
                    let _ = s.SetIsStatusBarEnabled(false);
                    let _ = s.SetIsZoomControlEnabled(false);
                    #[cfg(not(debug_assertions))]
                    let _ = s.SetAreDevToolsEnabled(false);
                    if let Ok(s3) = s.cast::<ICoreWebView2Settings3>() { let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false); }
                    if let Ok(s4) = s.cast::<ICoreWebView2Settings4>() {
                        let _ = s4.SetIsGeneralAutofillEnabled(false);
                        let _ = s4.SetIsPasswordAutosaveEnabled(false);
                    }
                    if let Ok(s5) = s.cast::<ICoreWebView2Settings5>() { let _ = s5.SetIsPinchZoomEnabled(false); }
                    if let Ok(s6) = s.cast::<ICoreWebView2Settings6>() { let _ = s6.SetIsSwipeNavigationEnabled(false); }
                });
            }

            // Window: restore size / position / maximized
            if let Some(w) = app.get_webview_window("main") {
                let ws = settings.data.read().window.clone();
                // 1.4.16 (user: "we should probably make the screen a bit bigger"): 1600 x 960 to begin with, smaller when the
                // screen is. A window still exactly at the old first size (1280 x 800, never resized) gets the new one too.
                let scale = w.scale_factor().unwrap_or(1.0);
                let old_first = (ws.w as f64 - 1280.0 * scale).abs() < 2.0 && (ws.h as f64 - 800.0 * scale).abs() < 2.0;
                // 1.65.3 (the user: "Yes, fix it"): the saved spot must be on a screen that's on now – a switched-off TV or a
                // screen taken away would bring the window back where nobody sees it. At least 120 × 80 px of its top part
                // (where the title bar is) has to lie on one screen's work area, else it starts fresh on the main screen.
                let seen = w.available_monitors().map(|ms| ms.iter().any(|m| {
                    let a = m.work_area();
                    let (l, t, r, b) = (a.position.x, a.position.y, a.position.x + a.size.width as i32, a.position.y + a.size.height as i32);
                    let ov_w = (ws.x + ws.w as i32).min(r) - ws.x.max(l);
                    let ov_h = (ws.y + 80).min(b) - ws.y.max(t);
                    ov_w >= 120 && ov_h >= 40
                })).unwrap_or(true);
                if !seen { log::info!("[window] the saved spot ({}, {}) is on no screen that's on – starting on the main screen", ws.x, ws.y); }
                if ws.w < 1024 || ws.h < 680 || old_first || !seen {
                    let mon = if seen { w.current_monitor().ok().flatten() } else { None }.or_else(|| w.primary_monitor().ok().flatten());
                    if let Some(m) = mon {
                        let a = m.work_area();
                        let (nw, nh) = first_size(a.size.width, a.size.height, m.scale_factor());
                        let _ = w.set_size(tauri::PhysicalSize::new(nw, nh));
                        let _ = w.set_position(tauri::PhysicalPosition::new(
                            a.position.x + (a.size.width as i32 - nw as i32) / 2, a.position.y + (a.size.height as i32 - nh as i32) / 2));
                    }
                } else {
                    let _ = w.set_size(tauri::PhysicalSize::new(ws.w, ws.h));
                    let _ = w.set_position(tauri::PhysicalPosition::new(ws.x, ws.y));
                }
                // a test run goes to the place the test asks for and never takes the keyboard away from the user
                let at = crate::store::profile().and(std::env::var("STEAMYTOY_AT").ok())
                    .and_then(|s| s.split_once(',').and_then(|(x, y)| Some((x.trim().parse::<i32>().ok()?, y.trim().parse::<i32>().ok()?))));
                if let Some((x, y)) = at {
                    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
                    let _ = w.set_focusable(false);
                } else if ws.maximized {
                    let _ = w.maximize();
                }
                let _ = w.show();
                if at.is_some() {
                    let w = w.clone();
                    tauri::async_runtime::spawn(async move { tokio::time::sleep(std::time::Duration::from_secs(4)).await; let _ = w.set_focusable(true); });
                }
            }

            allow_library_dirs(app.handle(), &app.state::<AppState>());

            // When the toy disappears, nothing keeps running.
            let e2 = engine.clone();
            app.listen("toy-lost", move |_| e2.on_toy_lost());

            engine.start();
            update::start(app.handle().clone(), settings.clone(), app.package_info().version.to_string());
            let t2 = toys.clone();
            toy::spawn(async move { t2.start().await });

            // Global triggers (keyboard + mouse, also while minimised)
            let e3 = engine.clone();
            let handle = app.handle().clone();
            input::start(move |(combo, main, down)| {
                if input::capturing() {
                    if down {
                        // (bug hunt F55) the stop keys first: a trigger that waits for its key must not swallow Pause or the
                        // first Esc of Esc Esc – and a stop key never becomes a trigger's key
                        if e3.stop_key_down(&combo, &main) { return; }
                        input::capture(false);
                        let _ = handle.emit("key-captured", combo);
                        return;
                    }
                    // (a key that's let go still ends what it holds)
                }
                // (bug hunt F39) behind the app lock only the stop keys work, and a key that's let go still ends its hold
                if down && crate::lock::is_locked() { e3.stop_key_down(&combo, &main); return; }
                e3.on_key(&combo, &main, down);
            });
            // Road No164, only in a test profile: [combo, main key, down] as if Windows had sent it (no real key is pressed for a test)
            if store::profile().is_some() {
                let e4 = engine.clone();
                app.listen_any("test-key", move |ev| if let Ok((c, m, d)) = serde_json::from_str::<(String, String, bool)>(ev.payload()) { e4.on_key(&c, &m, d) });
            }

            // Tray
            let show = MenuItem::with_id(app, "show", "Show steamytoy", true, None::<&str>)?;
            let stop = MenuItem::with_id(app, "stop", "Stop the toy", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &stop, &PredefinedMenuItem::separator(app)?, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main").tooltip("steamytoy").menu(&menu).show_menu_on_left_click(false);
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, ev| match ev.id().as_ref() {
                "show" => show_main(app),
                "stop" => { app.state::<AppState>().engine.stop_all(); let _ = app.emit("stop-said", ()); }
                "quit" => bye::ask(app, true),
                _ => {}
            })
            .on_tray_icon_event(|tray, ev| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                    show_main(tray.app_handle());
                }
            })
            .build(app)?;
            Ok(())
        })
        .on_window_event(|w, ev| match ev {
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                let list: Vec<String> = paths.iter().map(|p| p.to_string_lossy().into_owned()).collect();
                let _ = w.emit("dropped", list);
            }
            // (1.24.0: Alt + F4 and the taskbar's Close: the same as the X – asks when something still runs, then the old TV)
            WindowEvent::CloseRequested { api, .. } if !bye::gone() => { api.prevent_close(); bye::ask(w.app_handle(), false); }
            WindowEvent::Resized(_) | WindowEvent::Moved(_) => remember_window(w.app_handle()),
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            lock::lock_state, lock::lock_set, lock::lock_try, lock::lock_recover, lock::lock_when, lock::lock_off, lock::lock_title,
            get_state, save_settings, toy_test, toy_disconnect, toy_switch, toy_rescan, toy_stop_search, toy_forget, stop_all,
            vibe_start, vibe_stop, shape_look, shape_try, capture_key, library_list, library_resync, library_orphans, library_folders,
            cmd::repair::video_why, cmd::repair::video_repair, cmd::repair::video_repair_undo, save_thumb, set_duration, pick_folder, pick_folder_by_video, allow_file, open_video, attach_script, player_sync, player_timer_more, window_alive, player_params,
            beat_eyes, beat_eyes_stop, hero_bar_stop, hero_kept, hero_sections, library_rescued, settings_rescued, beat_seen, beat_cuts, clips_cleared, seen_look, seen_stop, seen_all, win_tray, window_picture, feedback_picture, feedback_send, win_closing, win_fold, close_seen, scripts_made, edit_grid, video_fps, ui_zoom, upscale_info, upscale_get_model, upscale_get_look, upscale_model_row, upscale_preview, upscale_preview_frame, hero_bar, upscale_pick, upscale_sample, upscale_sample_forget, upscale_forget, upscale_start, upscale_cancel, upscale_reveal, queue_resolve, keep_awake, toy_air, funscript_axis, steamy_draw, script_mix_get, script_mix, script_look_set, script_steamy, sound_check, ai_ready, names_check, names_rename, names_undo, names_can_undo, names_word_ok, upscale_shutdown, edit_preview, compare_list, compare_points, fix_open, fix_from_vib, fun_variants, fix_run, fix_preview, fix_save, fix_drop, drafts_list, clip_scripts, script_use, clip_script_play, clip_script_name, clip_script_delete, script_goes_to, draft_export, script_out, draft_cancel, draft_keep, draft_back, export_reveal, video_sound, other_cut, other_cut_use, problem_report, edit_save, edit_save_as, edit_save_to, edit_save_steamy, toy_try_vibe, toy_try_stroke, library_check, read_sound, sound_stop, ai_boxes, ai_boxes_stop, ai_beats, ai_check, ai_download, ai_download_stop, edit_auto, edit_delete, hand_backup, hand_restore, autogen_delete, wipe_list, wipe_go, script_versions, script_params, ai_parts, edit_live,
            toy_thrust_try, toy_thrust_find, toy_thrust_felt, toy_thrust_quit, toy_thrust_even, player_go, player_close, live_rest, live_finish, live_gain, live_range, library_dirs, library_move, library_bring, library_new_dir, library_rename_dir, library_rename_video, library_move_dir, library_remove_dir, library_undo, library_can_undo, library_files_stop, library_reveal, library_drag_out, paths_are_dirs, calib_start, rate_test_start, toy_answer, toy_echo, toy_fast_test, calib_stop, audio_start, audio_stop, audio_params, audio_devices, set_fav, set_stars, set_later, set_seen, set_tags, set_hidden, library_fill_stats, autogen_build, autogen_hear, autogen_tune, autogen_save, autogen_cached, autogen_map, script_choose, script_copies, script_copy_use, script_copy_delete, fix_copies, fix_copy_use, fix_copy_delete, script_choice_set, player_calm, player_gap, autogen_keep, fill_gaps, auto_switch, update_info, check_update, style_export, style_import, export_settings, import_settings, win_minimize, work_state, win_toggle_max, win_close, win_drag, win_fullscreen, hero_list, hero_load, hero_save, hero_remove, hero_song, hero_ai_beats, hero_script_beats,
            busy::pc_busy, busy::pc_busy_said, privacy::data_info, privacy::data_clear, privacy::open_link, privacy::links
        ])
        .build(tauri::generate_context!())
        .expect("error while building steamytoy")
        .run(|app, ev| {
            if let RunEvent::ExitRequested { .. } = ev {
                // stop the toy and end the Bluetooth scan cleanly before the process goes away (mostly done by now: bye.rs)
                tauri::async_runtime::block_on(bye::clean(app));
                // 1.4.14: seen once in a test (cause unknown): the process stayed behind, invisible – and no new steamytoy
                // could start (only one runs at a time). The toy is off and Bluetooth is let go here, so end it by force
                #[cfg(windows)]
                std::thread::spawn(|| {
                    std::thread::sleep(std::time::Duration::from_secs(4));
                    log::warn!("steamytoy didn't end by itself – ended");
                    use windows_sys::Win32::System::Threading::{GetCurrentProcess, TerminateProcess};
                    unsafe { TerminateProcess(GetCurrentProcess(), 0); }
                });
            }
        });
}

#[cfg(test)]
mod edit_name_tests {
    #[test]
    fn a_video_name_becomes_a_safe_file_name() {
        assert_eq!(super::edit_file_name("My PMV: part 2/3?"), "My PMV part 2 3");
        assert_eq!(super::edit_file_name("Clip \"best\" <cut>.. "), "Clip best cut");
        assert_eq!(super::edit_file_name("Neon city ride"), "Neon city ride");
    }
}

#[cfg(test)]
mod handover_tests {
    #[test]
    fn the_same_file_again_is_no_other_build() {
        let me = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        assert!(super::other_build(&[me], ".").is_none());
        assert!(super::other_build(&["not-there.exe".into()], ".").is_none());
        assert!(super::other_build(&[], ".").is_none());
    }
}
