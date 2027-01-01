'use strict';
/* starts the window. Also the demo data for a normal browser (layout checks only). The last one after all the tabs. */

// ------------------------------------------------------------------ demo data for the browser preview
const Mock = {
    listeners: {},
    on(e, f) { const was = this.listeners[e]; this.listeners[e] = was ? (...a) => { was(...a); f(...a); } : f; },   // (several files may listen to the same thing)
    songNote: '145 BPM · 11 drops, the first at 0:20 · 3 build-ups',
    songMap: { tempos: [[0, 60, 145], [60, 100, 128], [100, 168.4, 145]], sections: [['drop', 0, 1.5], ['groove', 1.5, 2.56], ['build-up', 2.56, 6.66], ['pump', 6.66, 6.97], ['build-up', 6.97, 20.35], ['drop', 20.35, 24.29], ['groove', 24.29, 26.97], ['drop', 26.97, 38.18], ['pump', 38.18, 40.21], ['drop', 40.21, 51.4], ['pump', 51.4, 53.46], ['drop', 53.46, 64.66], ['pump', 64.66, 66.7], ['drop', 66.7, 80.56], ['calm', 80.56, 87.8], ['build-up', 87.8, 90.98], ['pump', 90.98, 92.77], ['drop', 92.77, 98.69], ['groove', 98.69, 106.42], ['drop', 106.42, 117.59], ['pump', 117.59, 119.66], ['drop', 119.66, 130.86], ['pump', 130.86, 132.9], ['drop', 132.9, 144.1], ['pump', 144.1, 146.14], ['drop', 146.14, 157.62], ['groove', 157.62, 159.09], ['break', 159.09, 161.4], ['groove', 161.4, 166.87], ['break', 166.87, 168.36]] },
    settings: {
        version: 1,
        toys: { 'Lovense Gush 2': { kind: 'vibrate', nickname: '', max_vibe: .85, stroke_min: 5, stroke_max: 95, speed_limit: .8, last_connected: Date.now() / 1000 - 600 },
                'The Handy 2 Pro': { kind: 'stroke', nickname: '', max_vibe: 1, stroke_min: 12, stroke_max: 85, speed_limit: .8, last_connected: Date.now() / 1000 - 90000 } },
        connection: { auto_reconnect: true, buzz_on_connect: true },
        vibe: { intensity: 70, ramp_ms: 800, session_min: 0, pattern: 'Edge' },
        patterns: [['Steady', 250, [100]], ['Wave', 125, [50, 69, 85, 96, 100, 96, 85, 69, 50, 31, 15, 4, 0, 4, 15, 31]], ['Pulse', 200, [100, 0]], ['Heartbeat', 100, [100, 20, 100, 0, 0, 0, 0, 0, 0]],
            ['Tease', 250, [20, 35, 20, 0, 50, 70, 50, 0, 30, 90, 30, 0]], ['Edge', 250, [8, 12, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82, 88, 92, 95, 0, 0, 0, 30, 45, 60, 72]], ['Random', 300, [50]]]
            .map(([name, step_ms, steps]) => ({ name, step_ms, looped: true, steps, builtin: true })),
        triggers: [{ id: 't1', key: 'Mouse4', action: 'hold', pattern: 'Steady', level: 0 }, { id: 't2', key: 'F13', action: 'toggle', pattern: 'Wave', level: 0 }, { id: 't3', key: 'Ctrl+Space', action: 'pulse', pattern: 'Heartbeat', level: 80 }],
        stop_keys: ['Pause', 'Esc Esc'],
        library: { folders: ['D:\\Videos\\Scripted', 'D:\\Videos\\Music', 'D:\\Videos\\Clips'], last_sync: Date.now() / 1000 - 120 },
        playback: { show_script: true, show_keys: false, tooltips: true, default_offset: 0, volume: .7 },
        censor: {},   // (1.72.0: without it the demo stopped at the start since 1.65 – czKeyText reads it)
        window: {}, dev_sim: '', updates: { check: false, last_check: 0, latest: '', error: '', notified: '' }
    },
    toy: { state: 'connected', toy: { name: 'Lovense Gush 2', kind: 'vibrate', tested: true, battery: 78, since: Date.now() / 1000 - 600, sim: false }, lost: null, lost_at: 0, pending: null, paused: false, search_ends: 0,
        log: [['', 'Scanning Bluetooth… switch your toy on'], ['ok', 'Found Lovense Gush 2 (known toy)'], ['ok', 'Connected · max vibration 85 %']].map(([level, msg], i) => ({ t: Date.now() / 1000 - 600 + i * 2, level, msg })) },
    lib() {
        if (this._lib) return this._lib;
        const names = ['Beach sunset loop', 'Neon city ride', 'Slow rhythm study', 'Rainy window', 'Bass test 120 bpm', 'Forest walk', 'Night drive', 'Ocean waves'];
        const speeds = [90, 210, 140, 260, 380, 160, -1, 300], tags = ['slow', 'favourite mix', '', 'rain', 'bass,fast', '', '', 'slow'];
        const strip = i => Array.from({ length: 48 }, (_, k) => Math.max(0, Math.min(15, Math.round(7 + 6 * Math.sin(k / (3 + i) + i) + (k % 7 === 0 ? 3 : 0))))).map(v => v.toString(16)).join('');
        return this._lib = names.map((name, i) => ({ id: i + 1, key: 'k' + i, source: 'folder', name, video_path: [`D:\\Videos\\Scripted\\Beach\\`, 'D:\\Videos\\Scripted\\', 'D:\\Videos\\Music\\Slow\\', 'D:\\Videos\\Clips\\', 'D:\\Videos\\Scripted\\City\\Night\\', 'D:\\Videos\\Clips\\', 'D:\\Videos\\Music\\', 'D:\\Videos\\Clips\\'][i] + name + '.mp4', script_path: i === 6 ? '' : 'x' + i + '.funscript', thumb_path: '', duration: 100 + i * 137, size: 0, added: 1e9 - i, auto: i === 3 || i === 5, autos: i === 3 ? 'vibrate' : i === 5 ? 'vibrate,stroke' : '', auto_paths: i === 3 ? `D:/Videos/Clips/${name} steamyscript vibe.funscript` : i === 5 ? `D:/Videos/Clips/${name} steamyscript vibe.funscript|D:/Videos/Clips/${name} steamyscript stroke.funscript` : '', plays: i % 3, last_played: Date.now() / 1000 - i * 5000, last_pos: i % 3 ? 40 : 0, fav: false, tags: tags[i], hidden: false, speed: i === 6 ? -1 : speeds[i], strip: i === 6 ? '' : strip(i), script_meta: i === 1 ? '{"edited":true}' : '', auto_vers: i === 3 ? '1.5.8' : i === 5 ? '1.11.0|old' : '', auto_svs: i === 3 ? 'vibrate:1' : i === 5 ? 'vibrate:2|stroke:1' : '' }));
    },
    async invoke(c, a) {
        switch (c) {
            case 'get_state': return { version: '', settings: this.settings, toy: this.toy, data_dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy', vibe: null };
            case 'library_list': return this.lib().map(r => ({ ...r }));
            case 'library_fill_stats': return 0;
            case 'script_versions': return { classic: [{ what: '' }, { what: 'Bass hits are clearly stronger than the rest' }], pro: [{ what: '' }], joi: [{ what: '' }] };
            case 'script_params': return { ...AUTO_DEFAULTS, toy: 'vibrate', engine: '' };
            case 'library_dirs': return this.settings.library.folders.map(root => ({ root, there: true, other: false, more: false, dirs: { 'D:\\Videos\\Scripted': ['Beach', 'City', 'City\\Night', 'New ones', ...(this.newDirs || [])], 'D:\\Videos\\Music': ['Slow'] }[root] || [] }));
            case 'library_new_dir': (this.newDirs = this.newDirs || []).push((a.parent + '\\' + a.name).slice('D:\\Videos\\Scripted\\'.length)); return a.parent + '\\' + a.name;
            case 'library_move': { const ch = []; this.lib().filter(r => a.keys.includes(r.key)).forEach(r => { const p = a.dest + '\\' + r.video_path.split('\\').pop(); ch.push({ old_key: r.key, key: r.key, old_path: r.video_path, path: p }); r.video_path = p; }); this.undo = ch; return { moved: ch.length, copied: 0, left: [], changed: ch, dir: null, what: '' }; }
            case 'library_can_undo': return !!this.undo;
            case 'library_undo': { const ch = this.undo; this.undo = null; ch.forEach(c => this.lib().find(r => r.key === c.key).video_path = c.old_path); return { moved: ch.length, copied: 0, left: [], changed: ch, dir: null, what: 'moved back' }; }
            case 'paths_are_dirs': return a.paths.map(p => !/\.\w{2,9}$/.test(p));
            case 'pick_folder': return 'D:\\Videos\\Another';
            case 'style_export': return 'Desktop/' + a.style.name + '.steamystyle';
            case 'style_import': return { steamytoy_style: 1, name: "Friend's hard drops", made_for: 'stroke', settings: { shape: 'rhythm', sensitivity: .5, density: .3, depth: .9, floor: .1, evenness: .6, freq_lo: 30, freq_hi: 120 } };
            case 'update_info': return new URLSearchParams(location.search).get('upd') ? { on: true, checked: Date.now() / 1000 - 30, latest: '1.4.12', newer: true, error: '' } : { on: this.settings.updates.check, checked: 0, latest: '', newer: false, error: '' };
            case 'check_update': return { on: true, checked: Date.now() / 1000, latest: '0.7.0', newer: true, error: '' };
            case 'set_tags': { const t = [...new Set(a.tags.map(x => x.trim()).filter(Boolean))].join(','); this.lib().filter(r => r.key === a.key).forEach(r => r.tags = t); return t; }
            case 'set_hidden': this.lib().filter(r => r.key === a.key).forEach(r => r.hidden = a.on); return null;
            case 'set_fav': this.lib().filter(r => r.key === a.key).forEach(r => r.fav = a.on); return null;
            case 'data_info': return [
                { id: 'settings', name: 'Settings', what: 'Your toys and their limits, patterns, triggers and hotkeys, library folders and every switch.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\settings.json', bytes: 14200, count: '2 toys · 9 patterns · 3 triggers', delete_note: 'All settings go back to how they were on the first start.' },
                { id: 'library', name: 'Library', what: 'The list of videos and scripts found in your folders (names and file paths), favourites and per-video settings.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\library.db', bytes: 98304, count: '8 videos · 2 favorites · 3 video settings', delete_note: 'The library is emptied.' },
                { id: 'history', name: 'Play history', what: 'How often and when you played each video, and where you stopped.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\library.db', bytes: 0, count: '5 videos', delete_note: 'Play counts are forgotten.' },
                { id: 'thumbs', name: 'Thumbnails', what: 'Small preview pictures of your videos for the library.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\thumbs', bytes: 412000, count: '8 pictures', delete_note: 'The preview pictures are deleted.' },
                { id: 'autogen', name: 'Spare steamyscripts', what: 'steamyscripts that could not be saved next to their video.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\auto-gen', bytes: 0, count: '0 scripts', delete_note: '' },
                { id: 'logs', name: 'Log files', what: 'A technical diary for bug hunting: toy connects and disconnects, Bluetooth and errors. No video names.', path: 'C:\\Users\\you\\AppData\\Local\\com.steamycorner.steamytoy\\logs', bytes: 23100, count: '2 files', delete_note: 'Old log files are deleted.' },
                { id: 'webview', name: 'Window cache', what: 'The built-in browser engine (Microsoft WebView2) that draws the window keeps its own cache here.', path: 'C:\\Users\\you\\AppData\\Local\\com.steamycorner.steamytoy\\EBWebView', bytes: 31457280, count: '', delete_note: 'The window cache is cleared.' }];
            case 'data_clear': case 'open_link': return null;
            case 'links': return { discord: 'https://discord.gg/x', steamy34: 'https://sleazyfork.org', github: '' };
            case 'library_resync': return { videos: 8, folder_pairs: 8, orphans: 5, errors: [] };
            case 'library_orphans': return [['x', 'some script without video']];
            case 'library_folders': return this.settings.library.folders.map(p => ({ path: p, other: false, exists: true }));
            case 'vibe_start': this.listeners.vibe?.('ui'); return;
            case 'vibe_stop': this.listeners.vibe?.(null); return;
            case 'audio_start': {
                this.listeners['audio-state']?.({ running: true, device: a.params.source === 'mic' ? 'Microphone (USB)' : 'Speakers (Realtek)' });
                let t = 0, beat = 0;
                clearInterval(this.audioT);
                this.audioT = setInterval(() => {
                    t += 40; const ph = (t % 500) / 500; if (ph < .08) beat = Math.floor(t / 500);
                    const thump = Math.exp(-ph * 6);
                    this.listeners['audio-level']?.({ level: thump * .9, bands: [-20 - 18 * ph, -22 - 16 * ph, -30, -34 + Math.random() * 6, -38 + Math.random() * 8, -40 + Math.random() * 8, -44 + Math.random() * 10], beat });
                }, 40);
                return;
            }
            case 'audio_devices': return a.mic ? [{ id: 'm1', name: 'Microphone (USB)', default: true }, { id: 'm2', name: 'Headset microphone', default: false }]
                : [{ id: 's1', name: 'Speakers (Realtek)', default: true }, { id: 's2', name: 'Headphones (USB)', default: false }];
            case 'audio_stop': clearInterval(this.audioT); this.listeners['audio-state']?.({ running: false }); return;
            case 'autogen_map': return { note: this.songNote, map: this.songMap };
            case 'toy_air': return Math.min(a.level, 1);
            case 'toy_thrust_try': case 'toy_thrust_find': return true; case 'toy_thrust_felt': case 'toy_thrust_even': return .25;
            case 'sound_check': return { beat_share: .82, bpm: 128, seconds: 240, silent: false };
            case 'names_check': return [['C:/steamytoy/drafts/Neon city ride (2).steamyscript', 'C:/steamytoy/drafts/Neon city ride - Beat v41 - vibrator.steamyscript', ''], ['C:/Videos/Beach sunset loop steamytoy-auto-script.funscript', 'C:/Videos/Beach sunset loop steamyscript.funscript', ''], ['C:/Videos/Slow rhythm study steamyscript beat vibe.funscript', 'C:/Videos/Slow rhythm study steamyscript vibe.funscript', 'a file with the new name is there already']];
            case 'names_can_undo': return false;
            case 'names_rename': return a.items.length;
            case 'names_undo': return [0, 0, []];
            case 'queue_resolve': { const r = lib.find(x => x.video_path === a.path); return { info: { id: r?.id ?? null, key: r?.key || a.path, name: r?.name || a.path.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), video_path: a.path }, slots: r?.auto ? ['vibrate'] : [] }; }
            case 'edit_auto': { const o = []; for (let t = 180, i = 0; t < 240000; t += 60000 / 145, i++) { o.push([t, a.params.toy === 'stroke' ? Math.round(a.params.floor * 100) : Math.round(a.params.depth * 100 * (.6 + .4 * Math.sin(i / 3)))]); o.push([t + 200, a.params.toy === 'stroke' ? Math.round(a.params.depth * 100) : Math.round(a.params.floor * 100)]); } return o; }
            case 'edit_grid': {
                const b = []; for (let t = 180; t < 240000; t += 60000 / 145) b.push(t);
                // a made-up sound: a kick on every beat (the bass), hats and a pad around it – for the waveform
                const n = 12000, low = [], full = [], per = 60000 / 145 / 20;
                for (let i = 0; i < n; i++) { const ph = ((i * 20 - 180) / 20 % per + per) % per, kick = Math.exp(-ph / 3.2), brk = i * 20 > 34000 && i * 20 < 38000 ? .15 : 1;
                    low.push(Math.round(255 * brk * Math.min(1, .08 + .9 * kick))); full.push(Math.round(255 * Math.min(1, brk * (.35 + .45 * kick) + .12 * Math.abs(Math.sin(i * 1.7))))); }
                return { beats: b, sections: [['groove', 0, 20], ['build-up', 20, 34], ['break', 34, 38], ['drop', 38, 80]], wave_low: low, wave_full: full };
            }
            case 'edit_preview': return null;
            case 'fix_open': return null;
            case 'problem_report': return 'steamytoy 0.0.0 (demo)\nWindows 11\n';
            case 'ai_check': {
                await new Promise(r => setTimeout(r, 300));
                const R = (id, what, sub, maker, host, license, size, here, need = 'extra') => ({ id, what, sub, maker, host, page: 'https://example.org', license, license_url: 'https://example.org', url: '', size, need, here });
                const weak = this.weakPc, none = !!this.noModels;
                const rows = [
                    R('nude', "What's shown", 'uncovered body parts', 'notAI-tech (NudeNet 640m)', 'github.com', 'AGPL-3.0', 103538690, !none, 'core'),
                    R('nude-small', "What's shown (live view)", "the AI view's boxes on the video", 'notAI-tech (NudeNet 320n)', 'github.com', 'AGPL-3.0', 12150158, !none, 'core'),
                    R('beat', 'The beat', 'beats and bars in the music', 'JKU Linz (Beat This!) – ONNX by musetric', 'huggingface.co', 'MIT', 190649026, !none),
                ];
                const missing = rows.filter(r => !r.here).reduce((a, r) => a + r.size, 0) + (none ? 9e7 : 0);
                return { gpu_name: weak ? 'Intel(R) UHD Graphics 770' : 'NVIDIA GeForce RTX 4090', nvidia: !weak, vram_total: weak ? 128 : 24564, vram_free: weak ? 0 : 21000,
                    eyes: !none, beatthis: !none, ffmpeg: !none, downloading: false,
                    list: { rows, ffmpeg_here: !none, dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\models', free_bytes: 214e9, missing_bytes: missing },
                    models_dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\models' };
            }
            case 'ai_download': return null;
            case 'ai_download_stop': return null;
            case 'toy_answer': return [45, false];
            case 'toy_echo': return { last: [28, 23, 24, 19, 18, 28, 31, 23, 23, 47, 18, 28, 27, 22, 21, 32, 32, 27, 25, 20], slot: 15, total: 20, shift: 21 };
            case 'ai_ready': return !this.noModels;
            case 'toy_try_vibe': case 'toy_try_stroke': case 'edit_live': return null;
            case 'library_check': return [{ id: 2, name: this.lib()[1].name, kind: 'long', detail: 'The script runs to 6:12 – the video is only 4:03 long. Probably a script for another version of the video.' }, { id: 4, name: this.lib()[3].name, kind: 'short', detail: 'The script ends at 1:20 – the video runs 5:10. Maybe only part of it is scripted, or it belongs to a shorter cut.' }, { id: 5, name: this.lib()[4].name, kind: 'copy', detail: 'Exactly the same moves as the script of: ' + this.lib()[6].name + ' – a copy under another name?' }];
            case 'edit_save': return { path: a.path, backup: 'C:/Users/you/AppData/Roaming/steamytoy/edit-backups/2026-11-29 – video.funscript' };
            case 'edit_save_as': return 'C:/Videos/video.funscript';
            case 'edit_save_to': return null;
            case 'drafts_list': return [
                { path: 'C:/steamytoy/drafts/Neon city ride steamyproscript vibe.funscript', video: 'C:/Videos/Neon city ride.mp4', key: 'file:c:/videos/neon city ride.mp4', clip: 'Neon city ride', kind: 'vibrate', way: 'pro', made: Date.now() / 1000 - 120, target: 'Neon city ride.vib.funscript', size: 198e6, pack: { folder: 'Neon city ride', script: 'Neon city ride.vib.funscript', has_video: false, zip: 'Neon city ride.zip' }, there: null, odd: '', exported: null },
                { path: 'C:/steamytoy/drafts/Beach sunset loop steamybeatscript stroke.funscript', video: 'C:/Videos/Beach sunset loop.mp4', key: 'file:c:/videos/beach sunset loop.mp4', clip: 'Beach sunset loop', kind: 'stroke', way: 'classic', made: Date.now() / 1000 - 30000, target: 'Beach sunset loop.funscript', size: 64e6, pack: { folder: 'Beach sunset loop', script: 'Beach sunset loop.funscript', has_video: false, zip: 'Beach sunset loop.zip' }, there: { path: 'C:/Videos/Beach sunset loop.funscript', ours: false, made: 1763100000 }, odd: '', exported: null }];
            case 'script_out': return { ours: !/\.funscript$/i.test(a.path) || / steamy/.test(a.path), form: '', older: false };
            case 'draft_export': return { out: 'C:/Videos/' + a.path.split('/').pop().replace(/ steamy\w+script (vibe|stroke)/, (m, k) => k === 'vibe' ? '.vib' : ''), how: a.how, skipped: false };
            case 'draft_cancel': return a.paths.length; case 'draft_keep': return 1; case 'draft_back': return null;
            case 'autogen_save': return { path: `C:/Videos/Neon city ride ${a.params?.joi ? 'steamyjoiscript' : a.params?.engine === 'gen' ? 'steamyproscript' : 'steamybeatscript'} vibe.funscript`, place: 'as a draft – export it in export', meta: { ver: version, made: '2026-12-03' } };
            case 'script_choose': {
                const pro = a.choice === 'pro', pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                return { script: { path: `C:/Videos/Neon city ride ${pro ? 'steamyproscript' : 'steamybeatscript'} vibe.funscript`, actions: pts.length, duration_ms: 168000, points: pts },
                    auto: { ...AUTO_DEFAULTS, toy: 'vibrate', ...(pro ? { engine: 'gen', gen_balance: .5, beat_lock: true } : {}) }, auto_kind: 'vibrate', auto_versions: ['vibrate'], playing: pro ? 'pro' : 'classic', alts: ['classic', 'pro'] };
            }
            case 'autogen_build': case 'autogen_tune': {
                const pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                return { silent: false, actions: pts.length, duration_ms: 168000, points: pts, note: this.songNote, map: this.songMap };
            }
            case 'open_video': if (a.id === 2) {
                // a video with a steamyscript (a song map as the engine makes it: 145 BPM, a short tempo change)
                const pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                const auto = { ...AUTO_DEFAULTS, toy: 'vibrate' };
                return { info: { id: 2, key: 'k1', name: this.lib()[1].name, video_path: '', script_path: 'x', script_source: 'auto' }, script: { path: 'x', actions: pts.length, duration_ms: 168000, points: pts, meta: { ver: '1.11.0', made: '2026-12-03', first: '1.5.8' } },
                    auto, auto_kind: 'vibrate', auto_versions: ['vibrate'], settings: { ...FACTORY_FINE }, fav: false, playing: 'classic', alts: ['classic'] };   // (the real app always sends settings)
            } {
                const pts = []; for (let t = 0; t < 240000; t += 300 + Math.random() * 400) pts.push([t, pts.length % 2 ? 10 + Math.random() * 20 : 70 + Math.random() * 30]);
                return { info: { id: a.id, key: 'k', name: this.lib()[0].name, video_path: '', script_path: 'x', script_source: 'library' }, script: { path: 'x', actions: pts.length, duration_ms: 240000, points: pts }, settings: { offset_ms: -40, stroke_min: null, stroke_max: null, speed_limit: null, strength: .6, curve: 'linear', smoothing: .25, invert: false }, error: null };
            }
            default: return null;
        }
    }
};

mockEars.forEach(([e, f]) => Mock.on(e, f));
// (the demo answers at once, so it would start before the scripts after this one are read: it waits for the page; the real window starts once all its files are read)
const startNow = () => boot().catch(e => { console.error(e); toast('steamytoy failed to start: ' + e, 10000); });
if (T) whenRead(startNow); else addEventListener('load', startNow);
