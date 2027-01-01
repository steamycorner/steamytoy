'use strict';
/* the player (steamygen and steamyfun): opening a video, the bar, how it feels, the script's facts, the timing check, a gamepad */
// steamybeat's left sidebar can be hidden for a bigger video – remembered in this window's storage
function setFunSide(on, persist = true) {
    $('#v-fun').classList.toggle('noside', !on);
    const b = $('#fun-side');
    b.classList.toggle('on', !on);
    b.title = on ? 'Hide the sidebar (S)' : 'Show the sidebar (S)';
    b.setAttribute('aria-label', on ? 'Hide the sidebar' : 'Show the sidebar');
    if (persist) try { localStorage.setItem('st-funside', on ? '1' : '0'); } catch (e) {}
    htPlace(); requestAnimationFrame(drawHeat);   // (Helper: at the sidebar's foot, or in the player's bar)
}
/** Open / minimized by itself (0.26.1): a video without a script starts minimized; one with a script opens the panel –
 *  unless you minimized it yourself (S, ›, the button – remembered). A script that appears opens it too. */
let sideFor = { key: null, script: false };
function autoFunSide() {
    if (!cur?.info) return;
    const has = !!cur.script?.points?.length || !!cur.auto;
    const key = cur.info.key;
    // (1.0.0: open on the very first use too – before, it only opened for a video with a script)
    // (1.0.3: open for every video unless you minimized it yourself – user: "it should be open by default")
    if (key !== sideFor.key) { setFunSide(localStorage.getItem('st-funside') !== '0', false); const fs = $('#fun-studio'); if (fs) fs.scrollTop = 0; }   // (1.2.0: scrolled up again)
    else if (has && !sideFor.script && localStorage.getItem('st-funside') !== '0') setFunSide(true, false);
    sideFor = { key, script: has };
    $('#b2-rail-make')?.classList.toggle('hidden', has || !!cur.error);
}
function toggleFunSide() { setFunSide($('#v-fun').classList.contains('noside')); }

// ------------------------------------------------------------------ 03 steamybeat: player
const video = () => $('#video');
/** one round of the repeating clip in s (0 = the video plays as it is), and a moment of the long video → its place in the round */
let roundL = 0;
const roundTime = t => { if (!roundL) return t; const u = t % roundL; return roundL - u < 1e-4 ? 0 : u; };
/** 1.4.1 – scrubbing keeps up (user: "the video playback is lagging behind the timeline scrubbing. It needs to keep up"):
 *  every move set currentTime again, and each new seek threw away the one still decoding – the picture only came once
 *  you stopped. Now one seek at a time: a position asked for while one runs waits (only the newest), and goes as soon
 *  as the picture is there – the frames follow the drag. Reading currentTime gives the newest position at once, so the
 *  timelines stay where the mouse is. For the one player everything shares (steamyedit, steamygen, steamy4k). */
function smoothSeek(v) {
    if (!v || v._smooth) return; v._smooth = true;
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'), len = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'duration');
    let want = null;
    // (1.14.0: a repeating clip plays as one long video of many rounds, see loop.js – here it's always one round)
    const put = t => { if (roundL) t = Math.floor(d.get.call(v) / roundL + 1e-6) * roundL + Math.min(Math.max(0, t), roundL - .002); d.set.call(v, t); };
    v.addEventListener('seeked', () => { if (want != null) { const t = want; want = null; put(t); } });
    for (const ev of ['emptied', 'loadstart']) v.addEventListener(ev, () => { want = null; });
    Object.defineProperty(v, 'currentTime', {
        configurable: true,
        get() { return want ?? roundTime(d.get.call(v)); },
        set(t) { if (v.seeking) want = t; else { want = null; put(t); } },
    });
    Object.defineProperty(v, 'duration', { configurable: true, get() { const l = len.get.call(v); return roundL && isFinite(l) ? roundL : l; } });
}
let syncIv = null, loopA = null, loopB = null;
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

// (1.2.0: the user's first-time defaults – strength 100 %, smoothing off; were 80 % and light)
const FACTORY_FINE = { offset_ms: 0, stroke_min: null, stroke_max: null, speed_limit: null, strength: 1, curve: 'linear', smoothing: 0, invert: false, follow: 'line', speed_fit: true, fill_range: false, base_level: 0, pulse: 0, min_move: 6, skip_holds: true, hold_secs: 3, stroke_shape: 'straight', quiet_below: 0, contrast: 0, peaks: 0, lows: 0, full_hits: true, hit_style: 'punchy', bump_width: 0 };
/** The active toy's fine-tune (saved per toy, used for every video). */
// 1.4.6 (user: "Let me choose in the setup if i want to reset the side bar settings for every new video. (should be enabled
// by default, but changable in settings.)") – on: every new video starts with the default feel and a change in the sidebar
// is for this video only; off: a change is kept for the toy, for all videos (as before)
const resetFeel = () => S?.playback?.reset_feel !== false;
function toyFine() { return { ...FACTORY_FINE, ...(resetFeel() ? {} : (tset().fine || {})), offset_ms: 0 }; }
function defaults() { return toyFine(); }
// 1.66.21 (the user: "All the settings are not getting saved after i come back from another video"):
// the videos whose feel you changed keep it – coming back gives it back; a video you never touched still starts fresh
const FEEL_KEPT = 'st-feel-kept';   // { video key: its feel } – only the videos you changed, the newest 1000
function feelKept() { try { return JSON.parse(localStorage.getItem(FEEL_KEPT) || '{}') || {}; } catch { return {}; } }
function feelKeep(key, f) {
    if (!key) return;
    const k = feelKept(); delete k[key];
    if (f) k[key] = { ...f, offset_ms: 0 };   // (its timing is kept by steamytoy itself)
    const ks = Object.keys(k); for (const x of ks.slice(0, Math.max(0, ks.length - 1000))) delete k[x];
    try { localStorage.setItem(FEEL_KEPT, JSON.stringify(k)); } catch {}
}

/** 1.151.5 (the user: "Clear it all"): a clip whose last script was deleted keeps no feel (the open one forgets it when it's opened again) */
async function feelSweep() {
    const kept = Object.keys(feelKept()); if (!kept.length) return;
    const gone = new Set(await invoke('clips_cleared').catch(() => []) || []);
    for (const k of kept) if (gone.has(k) && k !== cur?.info?.key) feelKeep(k, null);
}
/** 1.97.3: the clip's first script starts raw. The feel kept for it was made for a script that's gone since (its timing stays) */
function feelFresh(c) {
    if (!resetFeel() || c.script || c.realPath || (c.autoVersions || []).length || !feelKept()[c.info?.key]) return;
    feelKeep(c.info.key, null); clearTimeout(paramT); paramT = null;
    c.settings = { ...toyFine(), offset_ms: c.settings?.offset_ms || 0 };
    if (cur === c) { sendParams(true); renderFine(); }
}

/** Unsaved steamyscript changes? Ask first: Save / Don't save / Cancel. Resolves true = go ahead. */
async function confirmLeaveAuto(why = 'open') {
    // an unsaved edit in steamyedit first
    if (typeof edConfirmLeave === 'function' && !(await edConfirmLeave())) return false;
    // the steamyscript saves itself: a change still waiting is saved right now, nothing to ask
    if (cur?.auto && cur.dirty && cur.autoPath) { await autoSave(false, true); return true; }
    if (auFlow && cur?.auto) return askStopMaking(why);
    if (!cur?.auto || !cur.dirty) return true;
    return new Promise(resolve => {
        const box = $('#unsaved'), c = cur;
        $('#uns-t').textContent = `You changed the ${c.autoKind === 'stroke' ? 'stroke' : c.autoKind === 'vibrate' ? 'vibe' : ''} steamyscript for “${c.info?.name || 'this video'}” and haven't saved it yet.`.replace('the  auto', 'the auto');
        box.classList.add('on');
        const done = async v => {
            box.classList.remove('on'); document.removeEventListener('keydown', keys, true);
            if (v === 'save') { await autoSave(false); resolve(!c.dirty); }
            else resolve(v === 'discard');
        };
        const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); done('cancel'); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); done('save'); } };
        document.addEventListener('keydown', keys, true);
        $('#uns-save').onclick = () => done('save');
        $('#uns-discard').onclick = () => done('discard');
        $('#uns-cancel').onclick = () => done('cancel');
        $('#uns-save').focus();
    });
}

/** Where the player reads a video from. A short clip (up to a minute – loops, PMV snippets) is read into memory once
 *  and played from there: from steamytoy's file server the player read the start again on every repeat, and the loop
 *  had a short gap in picture and sound (0.28.22, user: "the gap happens in steamy, not the video itself").
 *  Longer videos (and anything that can't be read) stream from the file as before.
 *  1.14.0: from memory it still stalled at the start (about 60 ms). With Loop on, the clip is one long video now: loop.js */
let memSrcUrl = null, memClip = null;   // memClip: { blob, rounds(file), L } – L 0 = can't be put in rounds
function clipSrc() {
    if (memSrcUrl) URL.revokeObjectURL(memSrcUrl);
    const r = memClip.L && S.playback.loop_video;
    memSrcUrl = URL.createObjectURL(r ? memClip.rounds(memClip.blob) : memClip.blob);
    return { url: memSrcUrl, L: r ? memClip.L : 0 };
}
function setSrc(v, s) { roundL = s.L; v.src = s.url; }
/** 1.28.0 (Road No43) – the original or its upscaled copy: the same time, the toy goes on, the original's script plays with both */
async function upUse(sharp, start = null) {
    const c = cur, pr = c && upPairs().up.get(c.info.id); if (!pr || !!c.sharp === sharp) return;
    // (bug hunt F35) `start`: right at opening, the spot to go on from and whether it plays – the video has no time yet then, so a
    // clip with an upscaled copy always began at 0 and could lose its autoplay
    const v = video(), at = start ? start.at : v.currentTime || 0, on = start ? start.play : !v.paused && !v.ended, rate = v.playbackRate, path = sharp ? pr.row.video_path : c.info.video_path;
    if (sharp) { try { await invoke('allow_file', { path }); } catch (_) {} }
    if (cur !== c) return;
    if (!sharp && !c.origH) c.origH = v.videoHeight || 0;
    c.sharp = sharp; memClip = null; clipLater = false;   // (no clip read into memory turns it back)
    v.dataset.retry = '1';
    const began = Date.now(); let src = '';
    // (bug hunt F29) only for this clip and this file: before, another clip opened meanwhile jumped to this one's spot and
    // could start by itself · (F30) and not after Stop
    v.addEventListener('loadedmetadata', () => { delete v.dataset.retry; if (cur !== c || v.src !== src) return; v.playbackRate = rate; v.currentTime = at; if (on && mayResume(began)) v.play().catch(() => {}); if (!c.sharp) c.origH = v.videoHeight; upRender(); }, { once: true });
    setSrc(v, { url: fileSrc(path), L: 0 }); src = v.src;
    upRender();
}
function upRender() {
    // (1.73.0, Idea 3 B1) a chip in the player's bar, and the same one in steamyedit's bar; the clip's name gets a white 4k mark
    const pr = cur && upPairs().up.get(cur.info?.id);
    $$('.np-4k').forEach(m => m.classList.toggle('hidden', !pr));
    if (pr && !cur.sharp && !cur.origH && video().videoHeight) cur.origH = video().videoHeight;
    for (const el of $$('.up-switch')) {
        el.classList.toggle('hidden', !pr); if (!pr) continue;
        const html = `<button data-up="0" class="${cur.sharp ? '' : 'on'}" title="The original${cur.origH ? ' · ' + cur.origH + 'p' : ''}">original</button><button data-up="1" class="${cur.sharp ? 'on' : ''}" title="The upscaled copy · ${pr.res}">4k upscaled</button>`;
        if (el.dataset.h === html) continue;
        el.dataset.h = html; el.innerHTML = html;
        el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { upKeep(cur?.info?.id, b.dataset.up === '1'); upUse(b.dataset.up === '1'); });
    }
}
/** 1.70.0 T2 (Fable's answer 8): the 4k switch is remembered per clip – a clip you switched to its original opens as the original */
const upWant = id => { try { return localStorage.getItem('st-4k-' + id) !== '0'; } catch (_) { return true; } };
function upKeep(id, sharp) { if (id == null) return; try { if (sharp) localStorage.removeItem('st-4k-' + id); else localStorage.setItem('st-4k-' + id, '0'); } catch (_) {} }
/** Loop switched on or off while a clip is open: the other version, at the same spot */
function clipSwap() {
    const v = video(); if (!memClip?.L || !v.currentSrc || !!roundL === !!S.playback.loop_video) return;
    const at = v.currentTime || 0, on = !v.paused && !v.ended, rate = v.playbackRate;
    v.dataset.retry = '1';
    const began = Date.now(), c = cur; let src = '';
    v.addEventListener('loadedmetadata', () => { delete v.dataset.retry; if (cur !== c || v.src !== src) return; v.playbackRate = rate; v.currentTime = at; if (on && mayResume(began)) v.play().catch(() => {}); }, { once: true });   // (F29, F30)
    setSrc(v, clipSrc()); src = v.src;
}
const loopAside = asideOf('shared/loopwork.js', 20000);   // (1.187.0: beside the window, see loopwork.js)
let clipLater = false;   // a big clip is read by now: it goes into rounds when the video is paused or starts over
async function clipRead(src) {
    const r = await fetch(src); if (!r.ok) return null;
    const clip = { blob: await r.blob(), head: null, L: 0 };
    try {
        const a = await loopAside({ blob: clip.blob }), m = a ? a.m : loopMp4(await clip.blob.arrayBuffer());
        if (m) { clip.rounds = m.blob || loopBlob(m); clip.L = m.L; } else console.info('loop: as it is –', a ? a.why : loopMp4.why);
    } catch (e) { console.warn('loop', e); }
    return clip;
}
async function videoSrc(info) {
    if (memSrcUrl) { URL.revokeObjectURL(memSrcUrl); memSrcUrl = null; }
    memClip = null; clipLater = false;
    const src = fileSrc(info.video_path), file = { url: src, L: 0 }, row = lib.find(r => r.id === info.id), d = row?.duration || 0; let size = row?.size || 0;
    if (!T) return file;
    // (1.14.0: both were read from `info`, which never had them – so no clip was ever read into memory, since 0.28.22)
    if (!size) try { size = +((await fetch(src, { headers: { Range: 'bytes=0-1' } })).headers.get('content-range') || '').split('/')[1] || 0; } catch (_) {}
    if (!(size > 0 && ((d > 0 && d <= 60 && size <= 300e6) || (d <= 0 && size <= 40e6)))) return file;
    if (size > 40e6) {   // a big one starts from the file at once, so it doesn't open late
        const o = cur; (nextClip(src) || clipRead(src)).then(c => { if (c && cur === o && !o.sharp) { memClip = c; clipLater = true; if (video().paused) clipTurn(); } }).catch(() => {});
        return file;
    }
    try { const c = await (nextClip(src) || clipRead(src)); if (!c) return file; if (cur?.info === info) memClip = c; else return file; return clipSrc(); } catch (_) { return file; }
}
// ---- 1.24.0 – the next video of the queue without a gap (user: "there is a pause button in the middle and the transition is
// not seemless. Can we preload them?"): it's read ahead in the last 10 s, the last picture stays until the new one moves, and
// no pause sign in between. The player stays the same one, so the toy, Stop and the limits work as for every other video
let nextUp = null, nextOn = null, autoNo = 0;   // autoNo: when something said stop – a video that's just being opened doesn't start by itself then
function nextDrop() { if (nextUp?.v) { nextUp.v.removeAttribute('src'); nextUp.v.load(); } nextUp = null; }
function nextCheck() {
    if (nextOn) return;   // (it's being opened right now)
    const v = video(), soon = cur && !v.loop && plOn() && isFinite(v.duration) && v.duration - v.currentTime < 10 * (v.playbackRate || 1) && !$('#v-edit').classList.contains('on');
    const x = soon ? plNextX() : null;
    if (nextUp && x !== nextUp.x) nextDrop();
    if (x == null || nextUp || v.paused && !v.ended) return;
    const r = qRow(x); if (!r) return;   // (bug hunt F53: the playlist's next clip left the library: this threw four times a second)
    const src = fileSrc(r.video_path);
    nextUp = { x, src };
    if (T && r.size > 0 && (r.duration > 0 && r.duration <= 60 ? r.size <= 300e6 : !r.duration && r.size <= 40e6)) nextUp.clip = clipRead(src).catch(() => null);
    else { const h = nextUp.v = document.createElement('video'); h.muted = true; h.preload = 'auto'; h.src = src; h.load(); }
}
/** what nextCheck read ahead, when it's this one */
const nextClip = src => nextUp?.src === src && nextUp.clip || null;
function nextCover() {
    const v = video(); nextBare();
    const c = document.createElement('canvas'), k = Math.min(1, v.clientWidth * devicePixelRatio / (v.videoWidth || 1) || 1);
    c.className = 'next-cover'; c.width = Math.max(2, Math.round(v.videoWidth * k)); c.height = Math.max(2, Math.round(v.videoHeight * k));
    try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch (_) {}
    v.after(c); $('#stage').classList.add('next-on');
    nextOn = { c, t: setTimeout(nextBare, 6000) };
}
function nextBare() { if (!nextOn) return; clearTimeout(nextOn.t); nextOn.c.remove(); nextOn = null; $('#stage').classList.remove('next-on'); }
async function nextGo() {
    if (Date.now() - Math.max(timerUpAt, autoNo) < 3000 || nextOn) return;
    nextCover();
    const on = nextOn, ok = await playNextInQueue();
    if (!ok || autoNo && Date.now() - autoNo < 3000) { if (nextOn === on) nextBare(); return; }
    const v = video(), off = () => { if (nextOn === on) nextBare(); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(off); else v.addEventListener('playing', off, { once: true });
}
const stopsAuto = () => { autoNo = Date.now(); nextBare(); };
/** (bug hunt F30) a step that paused the video to carry on later (a drag on the bar, a reload) may only press Play again when
 *  nothing said stop since it began: before, letting go of the bar after Stop started the video and the toy again */
const mayResume = since => autoNo < since;
function clipTurn() { if (clipLater && video().readyState >= 1) { clipLater = false; clipSwap(); } }
/** 1.84.0 (Next 56, the user: "maybe a small loading screen for a video load?", pick A "the line", mockup/opening sign and Stop):
 *  a big video takes a moment to open and the player was just black. After half a second a thin line in the script's colour glides
 *  along the picture's bottom edge, with a few words; gone the moment the picture is there. Short clips never show it. */
let opT = null, opN = 0;
function opSign(row) {
    const el = $('#st-open'), n = ++opN; clearTimeout(opT); el?.classList.add('hidden');
    if (!el) return () => {};
    const d = row?.duration || 0, mb = (row?.size || 0) / 1048576;
    const facts = [d >= 90 ? `${Math.round(d / 60)} min` : d > 0 ? `${Math.round(d)} s` : '', mb >= 1000 ? `${(mb / 1024).toFixed(2)} GB` : mb >= 1 ? `${Math.round(mb)} MB` : ''].filter(Boolean);
    opT = setTimeout(() => { if (n !== opN) return; el.querySelector('em').textContent = facts.length ? ' · ' + facts.join(' · ') : ''; el.classList.remove('hidden'); }, 500);
    return () => { if (n === opN) { opN++; clearTimeout(opT); el.classList.add('hidden'); } };
}
let openSeq = Date.now();   // (bug hunt F28) the newest open wins: an older one that answers late changes nothing any more (the clock: still newer after the window reloads)
async function openVideo(arg) {
    const asked = Date.now();
    // (1.80.1) a draft made in gen waits for Export or Cancel, whoever opens another clip (home, the queue, a dropped file …)
    if (!arg.stay && cur?.info && (arg.id != null ? arg.id !== cur.info.id : arg.path !== cur.info.video_path) && !(await gpLeaveOk())) return false;
    if (!arg.stay && (!$('#v-fun').classList.contains('on') || inVibe) && gpOpen()?.fresh) { show('fun'); return true; }   // (the same clip, its new Fix still open: back to it)
    if (!(await confirmLeaveAuto())) return false;
    const opDone = opSign(arg.id != null ? libById(arg.id) : libByPath(arg.path));
    await lookFlush();   // (1.169.0: the helper you just changed is in its script before it's read again)
    const seq = ++openSeq, before = cur, beforeAt = cur ? video().currentTime || 0 : 0;
    try {
        const v = video();
        // close the old video FIRST – closing after loading would throw away the new script
        if (cur) {
            if (paramT) { clearTimeout(paramT); paramT = null; sendParams(true); }   // (1.66.21: a change from the last moment is saved first)
            qtNext(!!arg.autoplay); v.pause();
            const old = lib.find(r => r.id === cur.info?.id);
            if (old) { old.last_pos = v.currentTime || 0; old.last_played = Date.now() / 1000; }
            await invoke('player_close', { id: cur.info?.id ?? null, pos: v.currentTime || 0, key: cur.info?.key ?? null });   // (F24: by its key)
            if (seq !== openSeq) { opDone(); return false; }   // (F28: another clip was asked for meanwhile)
        }
        if (typeof gpFor !== 'undefined' && (arg.id == null || arg.id !== cur?.info?.id)) gpFor = '';   // (1.168.0: the toy picked on another clip's card stuck to the next one)
        if (arg.kind) pickKind = arg.kind;   // (1.178.0: this very script was clicked, whichever toy is connected)
        else if (toyKind()) pickKind = null;   // (1.7.0: every video starts with your toy's version; without a toy your pick stays)
        // (F28) `seq`: the engine too takes only the newest open – a clip from a sleeping drive that answers after the next
        // one was opened used to take the player over (with autoplay it started by itself, toy included)
        const o = await invoke('open_video', { id: arg.id ?? null, path: arg.path ?? null, kind: genKind(), seq }).catch(e => { if (seq !== openSeq) return null; throw e; });
        if (!o || seq !== openSeq) { opDone(); return false; }
        lastParams = '';   // (bug hunt F36) the engine's player is new: what the window sent last doesn't count, also for the same clip opened again
        cur = o; vrOff(); mlMark();
        if (o.cleared) feelKeep(o.info?.key, null);   // (1.151.5: its last script was deleted, the feel went along)
        const kept = resetFeel() ? feelKept()[o.info?.key] : null;
        if (resetFeel()) cur.settings = { ...toyFine(), ...(kept || {}), offset_ms: o.settings?.offset_ms || 0 };   // (1.4.6) a fresh feel – its own timing stays · (1.66.21) or the feel you gave it last time
        // 1.3.0: a new video starts with steamygen's sidebar at its top – now, and once more after it's drawn
        { const fs = $('#fun-studio'); if (fs) { fs.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { fs.scrollTop = 0; })); setTimeout(() => { if (cur === o) fs.scrollTop = 0; }, 400); } }
        loopA = loopB = null; $('#abmark').classList.add('hidden'); $('#pl-loop').classList.remove('on');
        roundL = 0; v.removeAttribute('src'); v.load();   // (while it's read, Play must not start the old video with the new script)
        const vs = await videoSrc(o.info);
        if (cur !== o) return false;   // (another video was opened while this one was read)
        for (const ev of ['loadeddata', 'error']) v.addEventListener(ev, opDone, { once: true });   // (the picture is there, or it never comes)
        setSrc(v, vs);
        if (resetFeel()) sendParams(true);
        // Continue watching: start where it stopped · queue / surprise me: start playing right away
        // (at: a given spot – e.g. reopened after its steamyscript was deleted in steamylib; 0.28.20: it was ignored)
        const startAt = arg.at ?? (arg.resume ? (lib.find(r => r.id === o.info.id)?.last_pos || 0) : 0);
        if (startAt > 0 || arg.autoplay) v.addEventListener('loadedmetadata', () => {
            if (startAt > 0) v.currentTime = startAt;
            if (arg.autoplay && autoNo < asked && !$('#v-lib').classList.contains('on')) v.play().catch(() => {});
        }, { once: true });
        v.playbackRate = 1; $('#pl-rate').textContent = '1.0×';
        v.volume = S.playback.volume ?? .7;
        v.classList.remove('hidden'); $('#stage-msg').classList.add('hidden'); $('#v-fun').classList.remove('np-bad');
        $('#nowplaying').innerHTML = `<span class="np-do">${npDo()}</span>&nbsp; <span class="np-n">${esc(o.info.name)}</span><span class="np-4k hidden" title="This clip has an upscaled 4k copy">4k</span><span class="np-kind hidden" id="np-kind"></span><span class="np-ftype hidden" id="np-ftype"></span>`; npKind();
        $('#np-copy').classList.remove('hidden', 'ok');
        $('#np-fav').classList.toggle('on', !!o.fav);
        renderScriptInfo(); renderFine();
        if (!arg.stay) show(arg.to || ($('#v-fun').classList.contains('on') && !inVibe || gpDraft() && !inVibe ? 'fun' : 'play'));   // (1.78.0: a clip opens in vibe; inside gen it stays gen. stay: reopened in the background – e.g. its steamyscript deleted in steamylib)
        if (o.error) toast(o.error, 5000);
        const row = lib.find(r => r.id === o.info.id); if (row) { row.plays++; }
        // steamyscript: an existing one can be tuned; no script at all → the sidebar asks (nothing starts by itself)
        cur.autoPath = o.auto ? o.script?.path : null;
        cur.savedAuto = o.auto ? { ...o.auto } : null; cur.openAuto = cur.savedAuto ? { ...cur.savedAuto } : null;
        cur.autoKind = o.auto_kind || ''; cur.autoVersions = o.auto_versions || [];
        cur.realPath = o.real_path || null; cur.choice = o.choice || ''; cur.filled = null; cur.realPoints = null;
        cur.playing = beatWay(o.playing || ''); cur.alts = o.alts || [];   // (1.3.18) the quick swap
        cur.bandDb = savedBands(o.auto);
        cur.dirty = false;
        setFlow(null); auStatus('');                       // nothing left over from the last video
        renderAuto(); renderScriptInfo(); foldAutoFor(cur);
        if (kindBlocked(cur)) blockedToast();
        loadSongMap(cur);
        // a funscript with long silent parts, and filling them is switched on: fill them (once the length is known)
        if (S.playback.fill_gaps && cur.realPath && !cur.auto && cur.script) {
            const c = cur, go = () => { if (cur === c && silentParts(c.script.points).length) fillGaps(c); };
            if (v.duration) go(); else v.addEventListener('loadedmetadata', go, { once: true });
        }
        lookHere();
        cur.sharp = false; upRender();
        if (arg.sharp && upPairs().up.has(o.info.id) && upWant(o.info.id)) upUse(true, { at: startAt, play: !!arg.autoplay && autoNo < asked && !$('#v-lib').classList.contains('on') });   // (1.70.0 T2: unless you switched this clip to its original)   // (1.28.0) opened from its tile: the sharper one
        svVeryOld(o, !!arg.autoplay, !!arg.stay);
        cur.opened = true;
        sndCheck(cur);   // (1.117.7) sound the window can't play
        if (typeof gpShow === 'function') { gpShow(); gpFoot(); }   // (1.69.0 B1) no script yet: the pick on the video
        return true;
    } catch (e) {
        opDone(); fail(e);
        // (bug hunt F37) the clip from before is still on the screen, but the engine let it go: it is opened again, paused, where it
        // was, so Play moves the toy again. Once only (`back`), and not when something else was opened meanwhile
        if (before?.info?.id != null && cur === before && seq === openSeq && !arg.back) setTimeout(() => { if (cur === before && seq === openSeq) openVideo({ id: before.info.id, at: beforeAt, stay: true, back: true }).catch(() => {}); }, 0);
        return false;
    }
}
// ---- 1.117.7 (the user: "if it is too much work, just make a warning sign thats it") sound the window
// can't play: Chromium has no AC-3, E-AC-3, DTS or TrueHD, so such a clip plays silent (Beat hears it anyway, through FFmpeg).
// A warning on the video, nothing is changed
const SF_NAMES = { ac3: 'AC-3 (Dolby Digital)', eac3: 'E-AC-3 (Dolby Digital Plus)', dts: 'DTS', truehd: 'Dolby TrueHD', mlp: 'Dolby TrueHD' };
const sfNo = new Set();
async function sndCheck(c) {
    const box = $('#stage-sound'); if (!box) return;
    box.classList.add('hidden');
    const p = c?.info?.video_path; if (!p || sfNo.has(p)) return;
    const k = await invoke('video_sound', { path: p }).catch(() => '');
    if (cur?.info?.video_path !== p || !k) return;   // (the clip's object can be made again while it opens: its file decides)
    $('#stage-sound-t').textContent = `This video's sound is ${SF_NAMES[k] || k.toUpperCase()}, which steamytoy can't play, so it plays silent. Beat still hears it and makes its script.`;
    box.classList.remove('hidden');
    $('#stage-sound-no').onclick = e => { e.stopPropagation(); sfNo.add(p); box.classList.add('hidden'); };
}
// ---- 1.3.24 – options right on the player bar's switches (user: "Okay, but wait didnt i tell you to make more options for
// those?" – the layers sat only behind the ☰ that shows when you hover the script view). A ▾ beside "Script shown",
// "Sound" and "🧠 AI view" – or a right-click on the switch – opens that switch's menu above it
let pbMenuFor = null;
function setupPbMenus() {
    if ($('#pb-menu')) return;
    const m = document.createElement('div'); m.id = 'pb-menu'; m.className = 'sv-menu pb-menu hidden'; document.body.appendChild(m);
    for (const ev of ['pointerdown', 'wheel', 'click']) m.addEventListener(ev, e => { if (ev === 'click') closeCs(); e.stopPropagation(); });
    const TIP = { reveal: 'What the script view shows', 'sv-bar': 'Hide the beat bar', 'sv-wave': 'How the sound looks', 'ai-view-bar': 'What the AI view shows', 'pl-mark': 'Looks, effects and the backdrop' };
    for (const id of ['reveal', 'sv-bar', 'sv-wave', 'ai-view-bar', 'pl-mark']) {
        const b = $('#' + id); if (!b || b.closest('.pb-split')) continue;
        const wrap = document.createElement('span'); wrap.className = 'pb-split' + (b.classList.contains('hidden') ? ' hidden' : '');
        b.before(wrap); wrap.appendChild(b);
        const c = document.createElement('button'); c.className = 'pb-more'; c.dataset.for = id; c.title = TIP[id];
        c.innerHTML = '<svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
        wrap.appendChild(c);
        c.addEventListener('pointerdown', e => e.stopPropagation());
        c.onclick = e => { e.stopPropagation(); pbMenuToggle(id); };
        b.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); pbMenuToggle(id, true); });
    }
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#pb-menu, .pb-more, #pl-timer, .cpop, .np-kind.many')) pbMenuClose(); });
    addEventListener('resize', pbMenuClose);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !m.classList.contains('hidden')) { pbMenuClose(); e.stopPropagation(); } }, true);
}
function pbMenuClose() { const m = $('#pb-menu'); if (m) m.classList.add('hidden'); $$('.pb-more.open, .np-kind.open').forEach(x => x.classList.remove('open')); pbMenuFor = null; }
function pbMenuToggle(id, keepOpen) {
    const m = $('#pb-menu'); if (!m || !(id === 'np-kind' ? swPlate() : $('#' + id))?.getClientRects().length) return;
    if (id === 'pl-mark') return hlpToggle(keepOpen);   // (1.164.0, 1.196.0: the window Helper)
    if (pbMenuFor === id && !m.classList.contains('hidden') && !keepOpen) { pbMenuClose(); return; }
    $('#sv-menu')?.classList.add('hidden');
    pbMenuFor = id; m.classList.remove('hidden'); pbMenuRender();
    $$('.pb-more').forEach(x => x.classList.toggle('open', x.dataset.for === id));
}
function pbMenuPlace() {
    const m = $('#pb-menu'), ver = pbMenuFor === 'np-kind', a = ver ? (blHides() && !fs ? $('#bl-ab') : swPlate()) : $('#' + pbMenuFor)?.closest('.pb-split'); if (!m || !a) return;
    const r = a.getBoundingClientRect(), mw = m.offsetWidth || 300;
    m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px';
    if (ver && a.id !== 'bl-ab') { m.style.bottom = 'auto'; m.style.top = r.bottom + 6 + 'px'; m.style.maxHeight = Math.max(160, innerHeight - r.bottom - 20) + 'px'; return; }   // (1.213.0: the plate is at the top, its list opens below it)
    m.style.top = 'auto'; m.style.bottom = (innerHeight - r.top + 6) + 'px'; m.style.maxHeight = Math.max(160, r.top - 14) + 'px';
}
function pbMenuRender() {
    const m = $('#pb-menu'); if (!m || m.classList.contains('hidden')) return;
    if (pbMenuFor === 'reveal') svLMenu(m, true);
    else if (pbMenuFor === 'sv-bar') hbMenu(m);
    else if (pbMenuFor === 'sv-wave') sndMenu(m);
    else if (pbMenuFor === 'ai-view-bar') aiMenu(m);
    else if (pbMenuFor === 'pl-timer') timerMenu(m);
    if (pbMenuFor === 'np-kind') swMenu(m); else m.classList.remove('sw-menu');
    pbMenuPlace();
}
const pbSw = (k, label, on, extra = '') => `<div class="svm-r${on ? '' : ' off'}" data-k="${k}"><i class="sw${on ? ' on' : ''}"></i>${extra ? `<span>${label}</span>${extra}` : `<span class="wide">${label}</span>`}</div>`;
const pbRg = (k, label, v, min = 10, max = 100) => `<div class="svm-r" data-k="${k}"><i></i><span>${label}</span><input type="range" min="${min}" max="${max}" value="${v}"><em>${v} %</em></div>`;
function sndMenu(m) {
    const S2 = svL.sound;
    m.innerHTML = `<div class="svm-h"><span>The sound behind the script</span><button class="svm-reset">Back to the default</button></div>
        ${pbSw('on', 'Show the sound', svWave)}
        ${pbRg('a', 'How strong', Math.round(S2.a * 100))}
        <i class="svm-sep"></i>
        ${pbSw('bass', '<b class="pb-dot" style="background:#7b2cff"></b>The bass', S2.bass !== false)}
        ${pbSw('all', '<b class="pb-dot" style="background:#ff3df2"></b>Everything', S2.all !== false)}
        ${pbRg('h', 'How tall', Math.round((S2.h ?? 1) * 100), 30, 100)}`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => { if (k === 'on') $('#sv-wave')?.click(); else { S2[k] = S2[k] === false; if (!svWave) $('#sv-wave')?.click(); } svLSave(); sndMenu(m); };
        if (rg) rg.oninput = () => { S2[k] = +rg.value / 100; r.querySelector('em').textContent = rg.value + ' %'; svLSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { svL.sound = { ...svL.sound, a: 1, bass: true, all: true, h: 1 }; svLSave(); sndMenu(m); };
}

function renderScriptInfo() {
    lookHere();   // (1.169.0: this script's own helper)
    // no script (yet): no script view, no heatmap – they come back as soon as there is one (0.25.6)
    $('#player')?.classList.toggle('noscript', !cur?.script?.points?.length);
    autoFunSide();
    if (!cur) return;
    $('#sc-name').textContent = cur.info.name || 'Video';
    // (1.127.0, TODO 140 idea 8) a steamyscript knows its fastest move: said once before it plays on a stroker it doesn't fit
    { const ss = cur.script?.steamy, k = typeof toyKind === 'function' ? toyKind() : '';
      if (ss?.safety?.fastest && k === 'stroke' && ss.toy === 'stroke' && typeof edTopSpeed === 'function' && ss.safety.fastest > edTopSpeed() * 1.05 && renderScriptInfo._w !== cur.script.path) {
          renderScriptInfo._w = cur.script.path; toast(`This script's fastest move (${Math.round(ss.safety.fastest)} a second) is faster than your stroker is set to. The guard slows those moves down.`); } }
    const st = $('#sc-state');
    if (cur.script && cur.auto) {
        st.innerHTML = `<span class="ok-t">●</span> steamyscript ${cur.autoKind && cur.autoKind !== 'any' ? KIND_FOR[cur.autoKind] : '(from the audio)'} · ${cur.script.actions} moves`;
        st.title = '';
    } else if (cur.script) {
        const m = cur.script.meta || {}, bits = [m.creator ? `by <b>${esc(m.creator)}</b>` : '', (m.performers || []).length ? esc(m.performers.slice(0, 4).join(', ')) : '', (m.tags || []).length ? esc(m.tags.slice(0, 6).join(' · ')) : ''].filter(Boolean);
        // (1.4.4) a script made for vibrators says so; the funscript's own words – who made it, who's in it, its tags – under it
        st.innerHTML = `<span class="ok-t">●</span> ${cur.script.vib ? 'Funscript for vibrators' : 'Funscript'} ${cur.info.script_source === 'dropped' ? 'dropped in' : 'found'} · ${cur.script.actions} moves`
            + (m.title && m.title.toLowerCase() !== (cur.info.name || '').toLowerCase() ? `<span class="sc-meta">“${esc(m.title)}”</span>` : '')
            + (bits.length ? `<span class="sc-meta">${bits.join(' · ')}</span>` : '');
        st.title = m.description || '';
    } else if (cur.error) {
        st.innerHTML = `<span class="err-t">●</span> ${esc(cur.error)}`;
    } else {
        st.innerHTML = `<span class="warn-t">⚠ Warning:</span> No funscript found · drop one onto the player`;
    }
    // (1.12.0) which steamytoy made this steamyscript – under its name in the sidebar
    const ver = $('#au-ver'), m = (cur.auto && cur.autoPath && cur.script?.meta) || {};
    ver.classList.toggle('hidden', !m.ver);
    const sv = svParse(m.sv);   // (1.24.0: the script's own version first)
    if (m.ver) ver.innerHTML = `${sv ? `Script version <b>${SV_WORD[sv.way]} ${sv.n}</b>${sv.hand ? ', written by hand' : sv.old ? '' : sv.n >= svNew(sv.way) ? ' · the newest' : ''}<br>` : ''}Made with steamytoy <b>${esc(verWord(m.ver))}</b>${m.made ? ` · ${esc(new Date(m.made + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}` : ''}${m.first ? `<br>First made with ${esc(m.first)}, changed later` : ''}`;
    const both = !!cur.realPath && (cur.autoVersions || []).length > 0;
    renderSwap();
    $('#sc-also').classList.toggle('hidden', !cur.realPath || both || !!cur.auto);
    // a funscript with long silent parts: fill them from the music (or take that back)
    const fun = !!cur.realPath && !cur.auto && !!cur.script;
    const n = fun ? silentParts(cur.realPoints || cur.script.points).length : 0;
    $('#sc-fill').classList.toggle('hidden', !fun || (!n && !cur.filled) || kindBlocked());   // (1.168.0: for a stroker too, from its own Beat)
    $('#sc-fill-t').textContent = cur.filled ? `Undo the filled parts (${cur.filled.length})` : `Fill ${n} silent part${n === 1 ? '' : 's'} with the music`;
    if (fun && cur.filled) st.innerHTML += ` · <span class="ok-t">${cur.filled.length} silent part${cur.filled.length === 1 ? '' : 's'} filled from the music</span>`;
    $('#sc-vib').classList.toggle('hidden', !fun || cur.info.script_source === 'dropped' || !cur.info.video_path || !!cur.script.vib);
    vcStill();
    requestAnimationFrame(drawHeat);
}
/** 1.38.0 (feedback 003-03: "it should be way more clear what type of script is playing", Fable's B · in the Now playing line):
 *  "Now playing <title>  with  [kind][where it comes from · for vibrator|stroker]", the 03 tab's pill in the same colour */
const NP_KIND = { fun: ['✎', 'Funscript', 'handmade', '#39f3ff'], fix: ['✎', 'steamyfixscript', 'a funscript fitted to your vibrator', '#5ee6a0'],   // (1.46.0: its own name and mint, the user via Fable)
    classic: ['♪', 'steamybeatscript', 'Beat · from the music', '#9b6bff'], hero: ['♥', 'steamyheroscript', 'Hero · from the beat bar', '#ff2d5e'], pro: ['◈', 'steamyproscript', 'Pro · from the video', '#ffb547'], joi: ['♥', 'steamyjoiscript', 'JOI · from the voice', '#ff2d5e'] };
/** 1.83.0 the line says what you do here (Fable's plate): it changes with the tab */
const npDo = () => inVibe ? 'Watching' : cur?.script && !auFlow && !hdSteps() ? 'Script for' : 'Making a script for';   // (1.185.0: it said Making long after it was made)
/** (1.115.0) a steamyheroscript is Beat with a beat bar: it behaves as Beat everywhere, only its name, colour and AI view differ */
const beatWay = w => w === 'hero' ? 'classic' : w;
const isHero = c => !!c?.auto?.bar;
function npPlays() {
    if (!cur?.script || auFlow) return null;
    if (vrOld) return { q: vrOld.way, kind: vrOld.kind };   // (1.81.0: one from before, to compare)
    let q = cur.playing || (cur.auto ? 'classic' : 'fun');
    if (q === 'classic' && isHero(cur)) q = 'hero';   // (1.115.0: Beat underneath, Hero's name and red on top)
    if (q === 'fun' && fixScript()) q = 'fix';   // (1.46.2: also After inside Fix)
    // (1.178.0: a Fix says itself which toy it's for)
    const fixFor = q !== 'fix' ? '' : gpInFix() && fx.to ? fx.to : svParse(cur.script.meta?.sv)?.kind || { stroke: 'stroke', vibe: 'vibrate' }[cur.script.steamy?.toy];
    const kind = fixFor ? fixFor : q === 'fun' || q === 'fix' ? (cur.script.vib || q === 'fix' && toyKind() === 'vibrate' ? 'vibrate' : 'stroke') : (cur.autoKind === 'stroke' ? 'stroke' : cur.autoKind === 'vibrate' ? 'vibrate' : toyKind());
    return { q, kind };
}
/** 1.40.0 the script's accent: the whole app takes the colour of what plays (none = the base). Light ones get dark writing.
 *  [hex, r,g,b, second tone r,g,b] – the canvases read it with accRgb() */
const ACC = { base: ['#ff3df2', '255,61,242', '57,243,255'],   // (1.51.0 CI 2.0: the brand split; Classic Acid)
    fun: ['#39f3ff', '57,243,255', '42,167,255'], classic: ['#9b6bff', '155,107,255', '106,59,255'],
    pro: ['#ffb547', '255,181,71', '255,122,61'], hero: ['#ff2d5e', '255,45,94', '255,61,155'], joi: ['#ff2d5e', '255,45,94', '255,61,155'], fix: ['#5ee6a0', '94,230,160', '57,200,170'] };
let accNow = 'base', accKey = null;
function accRgb(two) {
    const own = S?.playback?.own_colors === true, m = Math.min(80, Math.max(0, +S?.playback?.color_mute || 0)) / 100;
    const rgb = (ACC[own ? 'base' : accNow] || ACC.base)[two ? 2 : 1].split(',').map(Number), g = [138, 132, 146];
    return rgb.map((v, i) => Math.round(v * (1 - m) + g[i] * m)).join(',');   // (1.52.0 own colours, soften)
}
/** 1.52.0 Settings → Look (Colour follows the script = not own_colors): Keep steamytoy's own colours, Soften the colours */
function accSettings() {
    const r = document.documentElement, was = r.classList.contains('own-col') + '|' + r.style.getPropertyValue('--mute');
    r.classList.toggle('own-col', S.playback.own_colors === true);
    const m = Math.min(80, Math.max(0, +S.playback.color_mute || 0));
    r.style.setProperty('--mute', `${m}%`); r.style.setProperty('--mute-n', String(m / 100)); r.classList.toggle('soft', m > 0);   // (1.52.1: the kind marks too)
    if (was !== r.classList.contains('own-col') + '|' + r.style.getPropertyValue('--mute')) try { drawScriptView(); drawHeat(); } catch (_) {}
}
function setAccent(q) {
    const k = ACC[q] ? q : 'base';   // (1.46.0: a steamyfixscript has its own mint)
    if (k === accNow) return;
    const was = accNow; accNow = k; document.documentElement.dataset.acc = k;
    svSoon();
    try { if (was === 'fix' || k === 'fix') { libKindRedraw([cur?.info?.key, accKey]); drawHeat(); } } catch (_) {}   // (1.46.2 steamylib's mint and the heat line)
    accKey = cur?.info?.key;
}
/** 1.151.3 (the user, on the chip: "Yes show the format in those chips") what this script went out as: not steamytoy's own
 *  .steamyscript in its folder, but the file you exported. A script somebody else made just says its kind */
const NP_OUT = { fun: 'funscript', steamy: 'steamyscript', both: 'funscript + steamyscript' };
let npOut = { path: '', r: null }, npOutN = 0;
function npOutDraw(ft, path) {
    const r = npOut.path === path ? npOut.r : null, st = /\.steamyscript$/i.test(path);
    const w = !r ? '' : !r.ours ? (st ? 'steamyscript' : 'funscript') : !r.form ? 'not exported yet' : `exported${NP_OUT[r.form] ? ': ' + NP_OUT[r.form] : ''}${r.older ? ' · changed since' : ''}`;
    const out = !!r?.ours && NP_OUT[r.form] && !r.older && !!cur && !auFlow && !inVibe && !vrOld && vrSay().startsWith('exported');   // (1.184.0: the line beside it says "exported · beside the video" already: only the format)
    ft.classList.toggle('ft-wait', !w); ft.classList.toggle('ft-fun', !r?.ours || !r.form); const t = out ? NP_OUT[r.form] : w;
    if (ft.textContent !== t) ft.textContent = t;
}
/** (1.187.0, TODO 231: asked once, a moment after the last one who wants to know. Opening a clip asked five times) */
let npOutT = 0, npOutP = '';
function npOutAsk(path) { npOutP = path; if (!npOutT) npOutT = setTimeout(() => { npOutT = 0; npOutNow(npOutP); }, 60); }
async function npOutNow(path) {
    const n = ++npOutN, r = await invoke('script_out', { path }).catch(() => null); if (n !== npOutN || !r) return;
    npOut = { path, r }; const ft = $('#np-ftype'); if (ft && (cur?.script?.path || cur?.autoPath || '') === path) npOutDraw(ft, path);
}
/** after a save or an export: look again */
const npOutAgain = () => { const p = cur?.script?.path || cur?.autoPath || ''; if (p) npOutAsk(p); };
function npKind() {
    const el = $('#np-kind'), p = npPlays(), blind = typeof blHides === 'function' && blHides(); setAccent(blind ? 'base' : (typeof hdEl !== 'undefined' && hdEl && 'hero') || (typeof makingKind === 'function' && makingKind()) || p?.q); if (el) {   // (1.116.0: hdEl = Hero's red from the click on its card, while the dot is placed)
        // (1.213.0: while a new one is made the plate stays, greyed: what the clip has. It was drawn for this clip before, or there is none)
        const still = !p && !!auFlow && el.dataset.k === cur?.info?.key;
        el.classList.toggle('hidden', !p && !still);
        if (p) { const [g, , , col] = NP_KIND[p.q] || NP_KIND.fun; el.style.setProperty('--c', col); el.dataset.k = cur.info.key;
            const h = `<i>with</i><b><em>${g}</em>${VR_W[p.q] || 'Funscript'}${vrNowV().replace(' · newest', '')}</b><span>${swWord(p)}</span>`; if (blind) { el.dataset.h = ''; blNp(el); } else if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }
    }
    // (1.127.1, TODO 140, the user's pick 1 in `mockup/steamyscript hint (2026-12-18)`: "there should be a hint what type i am using")
    // a small chip after the name: which kind of file plays – steamyscript (in the script's colour) or funscript (plain)
    const ft = $('#np-ftype'); if (ft) { const path = (cur?.script?.path || cur?.autoPath || ''), on = !!p && !!path;
        ft.classList.toggle('hidden', !on || blind); npOutDraw(ft, path); if (on) npOutAsk(path); }   // (while the cards ask, slim.js's gp-hide hides it)
    // (1.37.0's Edit it in steamyedit: only while the video's own funscript plays)
    $('.gch-edit')?.classList.toggle('hidden', !(p && (p.q === 'fun' || p.q === 'fix')));
    if (typeof gmChip === 'function') gmChip();
    if (typeof swSync === 'function') swSync();
    sendParams();   // (1.116.2: a pure steamyheroscript plays without full hits; sent only when it changes)   // (1.82.0: the button that says which script plays)
    aiViewSync();   // (1.80.1: the AI view comes once the script is done)
}
/** what plays changed: the line above the video and the copies */
function renderSwap() { npKind(); sclCopies(); }
/** (1.66.18) which handmade file plays for a video, when it has several (its key → the path) */
const funPickAll = () => { try { return JSON.parse(localStorage.getItem('st-fun-pick') || '{}') || {}; } catch (_) { return {}; } };
const funPickOf = key => funPickAll()[key] || '';
/** (1.213.0) scripts whose files have new names (old, new): everything the window keeps by a script's path follows */
function pathsMoved(pairs) {
    if (!pairs.length) return;
    const js = s => JSON.stringify(s).slice(1, -1);
    for (const k of Object.keys(localStorage)) {
        if (!k.startsWith('st-')) continue;
        const was = localStorage.getItem(k); let v = was; if (!/steamyscript|funscript/i.test(v)) continue;
        for (const [o, n] of pairs) { if (v === o) v = n; else if (v.includes(`"${js(o)}"`)) v = v.split(`"${js(o)}"`).join(`"${js(n)}"`); }
        if (v !== was) try { localStorage.setItem(k, v); } catch (_) {}
    }
    const to = p => pairs.find(([o]) => vrSame(o, p))?.[1] || p;
    if (cur) {
        if (cur.autoPath) cur.autoPath = to(cur.autoPath);
        if (cur.script?.path) cur.script.path = to(cur.script.path);
        for (const [o, n] of pairs) if (cur.looks?.has(lookKey(o))) { cur.looks.set(lookKey(n), cur.looks.get(lookKey(o))); cur.looks.delete(lookKey(o)); }
    }
    for (const s of [...swL, ...vrList, ...vrHave]) s.path = to(s.path);
    if (vrOld) vrOld.path = to(vrOld.path); if (vrKeep) vrKeep.path = to(vrKeep.path);
    vrPickP = to(vrPickP); vrDoor = to(vrDoor); vrTile = new Set([...vrTile].map(to)); swSig = '';
}
function funPickKeep(key, path) { const a = funPickAll(); a[key] = path; try { localStorage.setItem('st-fun-pick', JSON.stringify(a)); } catch (_) {} }
/** (1.64.0) "Keep both" copies of this row's script, for the toy kind shown: the one that plays first, then the others */
const sclCopyList = q => q === 'fix' ? (cur?.fixCopies || []).filter(x => x.kind === wantedKind()) : (cur?.copies || []).filter(x => x.way === q && x.kind === genKind());
/** when a copy was made, short: "today 14:10", "yesterday 09:02", "5 Dec 14:10" */
function sclWhen(secs) {
    if (!secs) return '';
    const d = new Date(secs * 1000), now = new Date(), hm = d.toTimeString().slice(0, 5);
    const day = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
    return day === 0 ? `today ${hm}` : day === 1 ? `yesterday ${hm}` : `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${hm}`;
}
function sclCopyRows(r) {
    const l = r.have ? sclCopyList(r.q) : [];
    if (l.length < 2) return '';
    const top = Math.max(...l.map(x => x.secs)), newest = l.filter(x => x.secs === top).length === 1 ? top : -1;   // (only when one is really newer)
    return l.filter(x => !x.main).map(x => {
        const name = x.label ? `– ${x.label}` : 'original';
        return `<div class="scl-copy" role="option" tabindex="0" data-q="${r.q}" data-path="${esc(x.path)}" style="--k:${NP_KIND[r.q][3]}">`
            + `<span class="scl-cn">${esc(name)}</span><span class="scl-cw">${sclWhen(x.secs)}${x.secs === newest ? ' · newest' : ''}</span>`
            + `<button class="scl-cplay" type="button">Play</button><button class="scl-cdel" type="button" aria-label="Delete this copy" data-tip="Delete this copy for good">×</button></div>`;
    }).join('');
}
/** (1.65.0) a copy of the fixed version: Play swaps it with the one that plays, × deletes it */
async function sclFixCopyGo(el, del) {
    const c = cur, path = el.dataset.path, to = wantedKind(); if (!c || fx.busy) return;
    try {
        if (del) { await invoke('fix_copy_delete', { key: c.info.key, to, path }); toast('Copy deleted for good'); }
        else {
            await invoke('fix_copy_use', { key: c.info.key, videoPath: c.info.video_path, to, path });
            if (cur !== c) return;
            if (typeof genFix !== 'undefined' && genFix) await fxLoad(); else sclGo('fix', false);
            toast(`Plays the copy ${el.querySelector('.scl-cn')?.textContent || ''} now`);
        }
    } catch (e) { fail(e); }
    sclCopies(true);
}
/** reads the copies again when the video, its scripts or the one that plays changed */
async function sclCopies(force = false) {
    const c = cur; if (!c?.info?.key || typeof invoke !== 'function') return;
    // (1.66.18) the video's handmade files, each its own row; the one you picked for this video plays when the funscript plays
    const varsFor = c.info.key + '|' + wantedKind();   // (1.99.2: a picked Fix counts for its kind of toy only)
    if (c.funVarsFor !== varsFor && c.info.video_path) {
        c.funVarsFor = varsFor;
        c.funVars = await invoke('fun_variants', { videoPath: c.info.video_path }).catch(() => []) || [];
        if (cur !== c) return;
        const pick = funPickOf(c.info.key); let has = pick && c.funVars.find(v => v.path.toLowerCase() === pick.toLowerCase());
        // (1.99.2) one of several exported Fixes can be the pick too
        if (pick && !has) { const l = await invoke('clip_scripts', { key: c.info.key, videoPath: c.info.video_path, kind: wantedKind() }).catch(() => []); if (cur !== c) return; has = l.find(s => s.way === 'fix' && !s.draft && s.kind === wantedKind() && vrSame(s.path, pick)); }
        if (has && (c.realPath || '').toLowerCase() !== pick.toLowerCase()) {
            c.realPath = has.path; c.funVibFor = null;
            if (c.playing === 'fun' && !(typeof genFix !== 'undefined' && genFix)) { await chooseScript('', { force: true, quiet: true }).catch(() => {}); if (cur !== c) return; renderScriptInfo(); }
        }
    }
    // (1.66.17 Fix goes one way, stroker → vibrator: is this video's funscript made for vibrators?)
    if ((c.alts || []).includes('fun') && c.funVibFor !== (c.realPath || '')) {
        c.funVibFor = c.realPath || '';
        const v = await invoke('fix_from_vib', { videoPath: c.info.video_path, playing: c.realPath || null }).catch(() => null);
        if (cur !== c) return;
        c.funVib = v === true ? true : v === false ? false : undefined;
    }
    const to = wantedKind(), fixes = typeof fxCan === 'function' && fxCan();
    const sig = [c.info.key, c.autoPath || '', c.realPath || '', (c.alts || []).join(','), (c.autoVersions || []).join(','), to, fixes].join('|');
    if (!force && c.copySig === sig) return;
    c.copySig = sig;
    const [l, f] = await Promise.all([invoke('script_copies', { key: c.info.key }).catch(() => null),
        fixes ? invoke('fix_copies', { key: c.info.key, videoPath: c.info.video_path, to }).catch(() => null) : null]);   // (1.65.0)
    if (cur !== c || c.copySig !== sig) return;
    c.copies = l || []; c.fixCopies = f || []; if (typeof fxCopies === 'function') fxCopies();
    if (typeof renderLocked === 'function') renderLocked();   // (1.66.15 its "Tune the original" needs the copies)
}
/** one of the cards (or the script button): play that kind if it's there, `make` makes a Beat */
function sclGo(q, make, path) {
    const alts = cur?.alts || [];
    if (q === 'fix') { setGenFix(true, true); return; }
    // (1.66.9) a row picked by hand wins: leaving Fix doesn't put back what played before it (any steamyscript)
    if (typeof fx !== 'undefined' && fx.was) fx.was = null;
    if (q === 'fun') {
        // (1.66.17, the user: "where did the handmade go when i click on funscript?") leaving Fix: the funscript itself is read
        // again – Fix plays its fitted points under 'fun', so the old check thought it was already playing
        const fromFix = typeof genFix !== 'undefined' && genFix;
        if (fromFix) setGenFix(false);
        // (1.66.18) one of several handmade files: it plays, and it's kept for this video
        const other = !!cur && !!path && (cur.realPath || '').toLowerCase() !== path.toLowerCase();
        if (other) { cur.realPath = path; funPickKeep(cur.info.key, path); }
        if (cur && !auFlow && (fromFix || other || cur.playing !== 'fun') && (alts.includes('fun') || cur.realPath)) chooseScript('', { force: fromFix || other, quiet: fromFix }).then(() => { renderSwap(); renderScriptInfo(); });
        return;
    }
    if (genFix) setGenFix(false);
    if (cur && !auFlow && alts.includes(q) && cur.playing !== q) chooseScript(q).then(renderSwap);
    if (make) requestAnimationFrame(() => { setFunSide(true); ftTab('script'); if (cur && !auFlow) aiNeed('classic', autogenFirst); });
}
/** The long parts where a funscript does nothing (ms) – the same rule as filling them in the backend. */
function silentParts(pts) {
    const min = (S.playback.gap_secs ?? 12) * 1000, end = (video().duration || 0) * 1000, out = [];
    if (!pts?.length || vibScript()) return out;   // (made for vibrators: between two points it vibrates on)
    if (pts[0][0] >= min) out.push([0, pts[0][0]]);
    for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] >= min) out.push([pts[i - 1][0], pts[i][0]]);
    if (end && end - pts[pts.length - 1][0] >= min) out.push([pts[pts.length - 1][0], end]);
    return out;
}
/** Fill the funscript's silent parts from the music (reads the sound once, with progress on the video). */
async function fillGaps(c = cur) {
    if (!c?.realPath || c.auto) return;
    if (kindBlocked(c)) return;
    // (bug hunt B25) reading the sound takes seconds: another script picked meanwhile keeps the toy and the line
    const path = c.realPath, way = c.playing, still = () => cur === c && !c.auto && c.realPath === path && c.playing === way;
    const forS = toyKind() === 'stroke', params = { ...autoDefaults(), shape: 'rhythm', toy: forS ? 'stroke' : 'vibrate', ...(forS ? { stroke2: true } : {}) };   // (1.168.0: the parts fit the toy that's connected)
    c.fillFor = toyKind();
    const ask = () => invoke('fill_gaps', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath, params, gapSecs: S.playback.gap_secs ?? 12 });
    try {
        let r;
        try { r = await ask(); }
        catch (e) {
            if (String(e) !== 'need-audio') throw e;
            stageBusy('Reading the sound to fill the silent parts · 0 %');
            const env = await decodeEnvelope(c.info.video_path, p => { if (cur === c) stageBusy(`Reading the sound to fill the silent parts · ${Math.round(p * 100)} %`); });
            if (cur !== c) return;
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            if (!still()) { if (cur === c) stageBusy(null); return; }
            r = await ask();
        }
        if (!still()) { if (cur === c) stageBusy(null); return; }
        c.realPoints = c.realPoints || c.script.points;
        c.script = r.script; c.filled = r.gaps;
        renderScriptInfo(); sync();
        stageBusy(r.gaps.length ? `✓ ${r.gaps.length} silent part${r.gaps.length === 1 ? '' : 's'} filled from the music` : 'No silent parts with music to fill', true);
    } catch (e) { stageBusy(null); fail(e); }
}
async function unfillGaps(c = cur) {
    if (!c?.filled) return;
    try {
        const r = await invoke('script_choose', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath, choice: '', kind: wantedKind() });
        if (cur !== c) return;
        c.script = r.script; c.filled = null; c.realPoints = null;
        renderScriptInfo(); sync(); msg('Back to the funscript as it is');
    } catch (e) { fail(e); }
}
/** Funscript ↔ steamyscript for a video that has both (kept per video). */
/** What plays for this video: '' the funscript, 'classic' / 'pro' that steamyscript, 'steamy' the newer one (1.3.18: three) */
async function chooseScript(choice, { force = false, quiet = false } = {}) {
    const c = cur;
    if (!c) return;
    const target = choice === '' ? 'fun' : choice;
    if (target === 'fun' && !c.realPath) return;
    // (1.4.13) force: read the file again even when it already plays – steamyedit's "Start from" (its edits change the
    // points in memory, the file stays as it was)
    if (!force && (c.playing ? c.playing === target : (c.choice || '') === choice)) return;
    if (!force && !(await confirmLeaveAuto('switch'))) return;
    try {
        const r = await invoke('script_choose', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null, choice, kind: genKind() });
        if (cur !== c) return;
        c.choice = choice; c.script = r.script; c.error = null; c.playing = beatWay(r.playing); c.alts = r.alts || c.alts;
        // (1.66.7: the pick is kept – the tile in steamylib shows it at once; "" = the funscript, kept as "fun" when steamyscripts are there)
        { const row = lib.find(x => x.key === c.info.key); if (row) { row.choice = choice || ((row.autos || '').split(',').some(Boolean) ? 'fun' : ''); libKindRedraw([row.key]); } }
        c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
        c.autoPath = choice ? r.script.path : null;
        c.autoKind = r.auto_kind || ''; c.autoVersions = r.auto_versions || c.autoVersions;
        c.bandDb = savedBands(r.auto); c.dirty = false; c.autoMap = null; c.autoNote = ''; c.filled = null; c.realPoints = null;
        auStatus(''); renderAuto(); renderScriptInfo(); sync();
        if (choice) { loadSongMap(c); const sec = $('#fsec-auto'); if (sec && !sec.open) { sec._quiet = true; sec.open = true; } }
        if (!quiet) toast(`Plays the ${r.playing === 'joi' ? 'steamyjoiscript' : r.playing === 'pro' ? 'steamyproscript' : r.playing === 'classic' ? 'steamybeatscript' : 'funscript'} – kept for this video`);
    } catch (e) { fail(e); }
}
let fineToy = '';
function renderFunToy() {
    if (!S) return;
    if (toy?.state === 'connected' && toyName() !== fineToy) {
        fineToy = toyName();
        if (cur && !(resetFeel() && feelKept()[cur.info?.key])) {   // (1.66.21: a video whose feel you changed keeps it)
            cur.settings = { ...toyFine(), offset_ms: cur.settings?.offset_ms || 0 };
            clearTimeout(paramT);
            sendParams(true);
        }
    }
    const kind = toyKind();
    $('#fun-toy').textContent = toyName() ? shortName(toyName()) + (toy.state === 'lost' ? ' (lost)' : '') : 'No toy';
    $('#fun-toy-how').textContent = kind === 'stroke' ? 'follows the strokes' : kind !== 'vibrate' ? '' : { speed: "follows the script's speed", both: "follows the script's line and speed" }[cur?.settings?.follow] || "follows the script's line";
    renderFine();
}
function renderFine() {
    if (!S) return;
    const pure = funPure();
    const p = cur ? (pure ? { ...cur.settings, ...NEUTRAL_FEEL } : cur.settings) : defaults(), t = tset();
    $('#ft-pure').classList.toggle('hidden', !pure);
    const showCheck = funScript();
    $('#tcheck').classList.toggle('hidden', !showCheck);
    if (cur?.info?.key !== tcKey) { tcKey = cur?.info?.key; $('#tc-res').classList.add('hidden'); }   // another video: the old result goes
    $('#ft-shaped').classList.toggle('hidden', !(funScript() && !fixScript() && !pure));
    $('#fsec-feel').classList.toggle('pure', pure);
    if (cur) sendParams();                          // a funscript ↔ steamyscript switch changes what the engine gets
    $('#tt-v').textContent = toyName() ? fmtMs(t.latency_ms ?? 0) : '–';
    $('#ft-note').textContent = resetFeel() ? 'this video · a new one starts fresh' : toyName() ? `saved for ${shortName(toyName())} · all videos` : 'saved per toy';
    $('#tt-name').textContent = toyName() ? `saved for ${shortName(toyName())} · total ${fmtMs((t.latency_ms ?? 0) + (p.offset_ms || 0))}` : '';
    $('#off-v').textContent = `${p.offset_ms > 0 ? '+' : ''}${p.offset_ms} ms`;
    // Toy feel's range sits inside the toy's safety range, its speed limit under the toy's cap (Settings → Toys)
    const smin = Math.min(t.stroke_min, t.stroke_max), smax = Math.max(t.stroke_min, t.stroke_max);
    const lo = clamp(p.stroke_min ?? smin, smin, smax), hi = clamp(p.stroke_max ?? smax, smin, smax), spd = p.speed_limit ?? t.speed_limit;
    const nm = shortName(toyName()) || 'this toy';
    const rangeLock = smin > 0 || smax < 100 ? { lo: smin, hi: smax, why: `outside ${Math.round(smin)}–${Math.round(smax)}: the safety range for ${nm}`, settings: true } : null;
    setLock($('#ft-lo'), rangeLock && { lo: rangeLock.lo, hi: rangeLock.hi }); setLock($('#ft-hi'), rangeLock);   // (the reason once, under both)
    setLock($('#ft-spd'), t.speed_limit < 1 ? { hi: Math.round(t.speed_limit * 100), why: `above ${Math.round(t.speed_limit * 100)} %: the safety cap for ${nm}`, settings: true } : null);
    const pureLock = cur && pure ? { all: true, why: 'off for this funscript – it plays as made' } : null;
    ['#ft-str', '#ft-smo', '#ft-quiet', '#ft-curve', '#ft-shape', '#ft-base', '#ft-pulse'].forEach(id => setLock($(id), pureLock));
    setRange($('#ft-base'), Math.round((p.base_level || 0) * 100)); $('#ft-base-v').textContent = p.base_level > 0 ? Math.round(p.base_level * 100) + ' %' : 'off';
    setRange($('#ft-pulse'), Math.round((p.pulse || 0) * 100)); $('#ft-pulse-v').textContent = p.pulse > 0 ? Math.round(p.pulse * 100) + ' %' : 'off';
    setRange($('#ft-minmove'), Math.round(p.min_move ?? 6)); $('#ft-minmove-v').textContent = Math.round(p.min_move ?? 6) + ' %' + ((p.min_move ?? 6) === 6 ? ' · default' : '');
    $('#ft-fill').classList.toggle('s-on', !!p.fill_range);
    setRange($('#ft-lo'), Math.round(lo)); $('#ft-lo-v').textContent = Math.round(lo);
    setRange($('#ft-hi'), Math.round(hi)); $('#ft-hi-v').textContent = Math.round(hi);
    setRange($('#ft-spd'), Math.round(Math.min(spd, t.speed_limit) * 100)); $('#ft-spd-v').textContent = Math.round(Math.min(spd, t.speed_limit) * 100) + ' %';
    setRange($('#ft-str'), Math.round(p.strength * 100)); $('#ft-str-v').textContent = Math.round(p.strength * 100) + ' %';
    for (const [id, v] of [['pk', feelPeaks(p)], ['lw', feelLows(p)]]) { setRange($(`#ft-${id}`), Math.round(v * 100)); $(`#ft-${id}-v`).textContent = Math.abs(v) < .03 ? 'off' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} %`; }   // (1.66.0 Contrast split; 1.210.0 both ways)
    setRange($('#ft-bump'), Math.round((p.bump_width || 0) * 100)); $('#ft-bump-v').textContent = Math.abs(p.bump_width || 0) < .03 ? 'as made' : `${p.bump_width < 0 ? 'shorter' : 'wider'} ${Math.round(Math.abs(p.bump_width) * 100)} %`;
    setRange($('#ft-quiet'), Math.round((p.quiet_below || 0) * 100)); $('#ft-quiet-v').textContent = cutSay(p.quiet_below);
    setRange($('#ft-smo'), Math.round(p.smoothing * 100)); $('#ft-smo-v').textContent = p.smoothing < .05 ? 'off' : p.smoothing < .35 ? 'light' : p.smoothing < .65 ? 'medium' : 'strong';
    $$('#ft-curve button').forEach(b => b.classList.toggle('on', b.dataset.v === p.curve));
    $$('#ft-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === (p.stroke_shape || 'straight')));
    $('#ft-inv').classList.toggle('s-on', !!p.invert);
    $$('#ft-follow button').forEach(b => b.classList.toggle('on', b.dataset.v === (p.follow || 'line')));
    $('#ft-fit').classList.toggle('hidden', p.follow !== 'speed' && p.follow !== 'both'); $('#ft-fit').classList.toggle('s-on', p.speed_fit !== false);
    $('#ft-skiph').classList.toggle('s-on', p.skip_holds !== false);
    $('#ft-full').classList.toggle('s-on', p.full_hits !== false); $('#ft-full').classList.toggle('hidden', p.follow === 'speed' || heroNoHold());   // (1.150.0, knobs1500: Beat and Hero play without it)
    $('#ft-hits').classList.toggle('hidden', p.follow === 'speed' || p.full_hits === false || heroNoHold());   // (1.150.0, knobs1500: Beat and Hero play without the hold, it had nothing to change)
    firstMark();
    $$('#ft-hits button').forEach(b => b.classList.toggle('on', b.dataset.v === (p.hit_style === 'smooth' ? 'smooth' : 'punchy')));
    $('#ft-skiph').classList.toggle('hidden', vibScript()); $('#ft-hold-f').classList.toggle('hidden', p.skip_holds === false || vibScript());
    setRange($('#ft-hold'), Math.round(p.hold_secs ?? 3)); $('#ft-hold-v').textContent = Math.round(p.hold_secs ?? 3) + ' s';
}
/** A real funscript plays exactly as it was made (0.20.0): the feel settings that change it rest – strength, curve,
 *  smoothing, quiet below, stroke shape. Range, speed limit, invert and skip long holds still apply (comfort and safety). */
// …unless you chose to change how this video's funscript plays (per video, remembered; the file is never changed)
const funShaped = () => { try { return new Set(JSON.parse(localStorage.getItem('st-fun-shaped') || '[]')); } catch (_) { return new Set(); } };
function setFunShaped(key, on) {
    const s = funShaped(); on ? s.add(key) : s.delete(key);
    try { localStorage.setItem('st-fun-shaped', JSON.stringify([...s].slice(-2000))); } catch (_) {}
}
const funScript = () => !!(cur?.script && !cur.auto);
// 1.46.2 (the user: "Fix should get the same settings as classic once it becomes a steamyfixscript"): a saved steamyfixscript is
// steamytoy's own, like a steamybeatscript – strength, curve, smoothing and the rest apply to it without asking
const fixScript = () => funScript() && (typeof fixOn === 'function' && fixOn() ? fx.play === 'new' : (/steamyfix/i.test(cur.script.meta?.description || '') || /[\\/]fixed scripts[\\/]/i.test(cur.realPath || '')));   // (in Fix: After yes, Before as made; 1.46.3 also one from steamytoy's own folder)
const funPure = () => funScript() && !fixScript() && !funShaped().has(cur.info.key);
/** (1.210.0, TODO 328) Cut off, in words: "below 20 %" · "above 90 %" · "off" */
const cutSay = q => q > 0 ? `below ${Math.round(q * 100)} %` : q < 0 ? `above ${Math.round(100 + q * 100)} %` : 'off';
const NEUTRAL_FEEL = { strength: 1, curve: 'linear', smoothing: 0, quiet_below: 0, contrast: 0, peaks: 0, lows: 0, bump_width: 0, stroke_shape: 'straight', fill_range: false, base_level: 0, pulse: 0 };
/** 1.8.0 – a funscript made for vibrators (Clip.vib.funscript): a level stretch is a steady vibration, not a pause, so
 *  "Skip long holds" doesn't count for it (it went quiet in the middle of a long 100 %) */
const vibScript = () => funScript() && !!cur.script.vib;
const engineParams = () => { const p = funPure() ? { ...cur.settings, ...NEUTRAL_FEEL } : cur.settings; const q = vibScript() ? { ...p, skip_holds: false, follow: 'line' } : p; return heroNoHold() ? { ...q, full_hits: false, every_hit: (heroPlays() || beatQuick()) && (cur.auto.toy === 'stroke' || !!tset().fast_send) } : beatDeep() ? { ...q, every_hit: true } : q; };
/** (1.151.2, the user: "Play every dot") a steamyheroscript goes to a vibrator whole: its top speed from the speed test takes no dot out (Safe sending can't: it keeps the limit) */
const heroPlays = () => !!cur?.auto?.bar && npPlays()?.q === 'hero';
/** (1.116.2) a pure steamyheroscript (What Beat adds all off) plays its short spikes as they are: full hits keep every hit up 150 ms,
 *  and beats closer than about 350 ms ran into one block (the user's CLIP 195). Without, the motor keeps them apart down to 150 ms */
/** 1.191.0 (the user: "the first hit is always too weak after a break … Maybe have the option to toggle it off in the sidebar?") kept with the toy: it's its motor */
const firstMark = () => $$('[data-first]').forEach(e => e.classList.toggle('s-on', tset().first_full !== false));
const heroNoHold = () => { return heroPlays() || beatCrisp() || fixShaped(); };
/** (1.203.0) a Fix with one of Beat's hit shapes: played as Beat's are, or the hold would fill the shape up */
const fixShaped = () => fixScript() && (typeof fixOn === 'function' && fixOn() ? (fx.feel.shape || 'stroke') !== 'stroke' : !!cur.script.meta?.shaped);
/** (1.198.2) a Beat script for strokers made since 1.198.2: every hit all the way in, as Hero's. What's too fast for this toy gets shorter from the top */
const beatDeep = () => beatSince('stroke', '1.198.2');
/** (1.148.0) a Beat script for vibrators made since 1.148.0: crisp blocks as Hero's, played without the hold too */
const beatCrisp = () => beatSince('vibrate', '1.148.0');
/** (1.207.0, TODO 318) with a hit for every fast cut: sent as Hero's dots are, or the motor would run them into one block */
const beatQuick = () => beatSince('vibrate', '1.207.0');
const beatSince = (toy, since) => { const a = cur?.auto; if (!a || a.bar || a.toy !== toy) return false; const q = npPlays()?.q; if (q && q !== 'classic') return false; const s = svParse(cur.script?.meta?.sv), n = SV.classic.findIndex(x => x.since === since) + 1; return !s ? !cur.autoPath : s.way === 'classic' && n > 0 && s.n >= n; };   // (while it's being made, not saved yet: made now, so crisp)   // (1.25.0: and its line is the strength, whatever "Vibration follows" says for strokers' scripts)
let lastParams = '';
function sendParams(force = false) {
    if (!cur) return;
    const p = engineParams(), j = cur.info.key + JSON.stringify(p);
    if (!force && j === lastParams) return;
    lastParams = j;
    invoke('player_params', { key: cur.info.key, params: p }).catch(() => {});
}
/** Changing the feel of a funscript: ask first – a steamyscript is made (or switched to) and the change applies there. */
let purePending = null;
function pureGate(apply) {
    if (!funPure()) { apply(); pushParams(); return; }
    if ($('#fun-pure').classList.contains('on')) return;
    renderFine();                                     // the slider goes back – nothing changes yet
    purePending = apply;
    const both = (cur.autoVersions || []).length > 0;
    $('#fun-pure-t').textContent = `This video's funscript was made by a person – steamytoy plays it exactly as it is.`;
    $('#fun-pure-go').textContent = both ? 'Switch to the steamyscript' : 'Make a steamyscript';
    $('#fun-pure').classList.add('on');
}
/** The other way: your feel settings apply to this funscript (only how it plays – the file stays as it is). */
function pureFun() {
    $('#fun-pure').classList.remove('on');
    const apply = purePending; purePending = null;
    if (!cur || !apply) return;
    setFunShaped(cur.info.key, true);
    apply(); pushParams(); sendParams(true);
    toast('Your feel settings now change how this funscript plays – the file stays as it was made', 5000);
}
async function pureGo() {
    $('#fun-pure').classList.remove('on');
    const apply = purePending; purePending = null;
    if (!cur || !apply) return;
    apply(); pushParams();                            // the toy feel keeps the change (it's for steamyscripts)
    setFunSide(true);
    if ((cur.autoVersions || []).length) await chooseScript('steamy');
    else await aiNeed('classic', autogenFirst);
    renderFine(); sendParams(true);
}
let paramT;
function pushParams() {
    if (!cur) return;
    if (toyName() && !resetFeel()) { tset().fine = { ...cur.settings, offset_ms: 0 }; save(); }   // (1.4.6: kept for the toy only when asked)
    else if (resetFeel()) feelKeep(cur.info?.key, cur.settings);   // (1.66.21: this video keeps its feel)
    renderFine();
    clearTimeout(paramT);
    paramT = setTimeout(() => { paramT = null; sendParams(true); }, 120);
}
function msg(s) { $('#pl-msg').textContent = s; }
function setOffset(d) {
    if (!cur) return;
    cur.settings.offset_ms = clamp(cur.settings.offset_ms + d, -2000, 2000);
    msg(`Offset ${cur.settings.offset_ms > 0 ? '+' : ''}${cur.settings.offset_ms} ms`);
    pushParams();
}
// ------------------------------------------------------------------ the timing check for funscripts (0.22.0)
// The music's beat (found in the sound, like for steamyscripts) against the funscript's hits: which timing for this
// video puts most hits on the beat? Tops and bottoms are both tried (vibrator scripts hit at the top, stroker scripts
// at the bottom); the better fit wins. Only suggested – nothing changes until you say so.
async function beatGrid(c, progress) {
    const params = { ...(c.auto || AUTO_DEFAULTS), shape: 'rhythm', toy: c.auto?.toy || toyKind() || 'vibrate' };
    let r;
    try { r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params }); }
    catch (e) {
        if (String(e) !== 'need-audio') throw e;
        const env = await decodeEnvelope(c.info.video_path, progress);
        if (cur !== c) throw e;   // (bug hunt F52: another clip is open by now; its kept sound stays)
        await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
        r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params });
    }
    const b = (r?.beats || []).filter(Number.isFinite).sort((x, y) => x - y);
    return b.length >= 16 ? b : null;
}
/** The best offset (ms) for these hits: hit + offset lands on a beat (within 35 ms) for the most hits. */
function fitOffset(hits, beats) {
    const near = t => { let lo = 0, hi = beats.length; while (lo < hi) { const m = (lo + hi) >> 1; if (beats[m] < t) lo = m + 1; else hi = m; } const a = beats[Math.max(0, lo - 1)], b = beats[Math.min(beats.length - 1, lo)]; return Math.abs(a - t) < Math.abs(b - t) ? a : b; };
    const score = o => { let n = 0; for (const h of hits) if (Math.abs(near(h + o) - (h + o)) <= 35) n++; return n; };
    // (1.47.2, the user: "i dont understand this switch" – it said 720 ms late in a song with ~550 ms beats: a whole beat later fits
    // a script on every beat nearly as well. Of the shifts that fit nearly as well as the best one, the smallest wins.)
    const all = []; for (let o = -800; o <= 800; o += 5) all.push([o, score(o)]);
    const top = all.reduce((m, x) => Math.max(m, x[1]), -Infinity);   // (F77)
    let best = 0, bestN = -1;
    for (const [o, n] of all) if (n >= top * .9 && (bestN < 0 || Math.abs(o) < Math.abs(best))) { best = o; bestN = n; }
    // fine: the median distance of the matched hits
    const d = hits.map(h => near(h + best) - (h + best)).filter(x => Math.abs(x) <= 35).sort((a, b) => a - b);
    const fine = d.length ? best + d[d.length >> 1] : best;
    return { off: Math.round(fine / 5) * 5, frac: hits.length ? bestN / hits.length : 0, frac0: hits.length ? score(0) / hits.length : 0, n: hits.length };
}
let tcKey = null;
async function timingCheck() {
    const c = cur; if (!c?.script) return;
    const res = $('#tc-res'), btn = $('#tc-run');
    res.classList.remove('hidden'); btn.disabled = true;
    res.innerHTML = 'Finding the beat in the music…';
    try {
        const beats = await beatGrid(c, p => { if (cur === c) res.textContent = `Reading the sound… ${Math.round(p * 100)} %`; });
        if (cur !== c) return;
        if (!beats) { res.innerHTML = 'This video has <b>no steady beat</b> – the timing can\'t be checked against the music.'; return; }
        const pts = c.script.points;
        const tops = scriptHits(pts, 'vibrate').map(h => h[0]); beatCache = { pts: null, hits: [] };
        const bottoms = scriptHits(pts, 'stroke').map(h => h[0]); beatCache = { pts: null, hits: [] };
        const fits = [fitOffset(tops, beats), fitOffset(bottoms, beats)].filter(f => f.n >= 12).sort((a, b) => b.frac - a.frac);
        const f = fits[0];
        if (!f || f.frac < .3) { res.innerHTML = 'The funscript\'s moves <b>don\'t follow the beat</b> closely enough to check (a script that follows the action, not the music).'; return; }
        const now = c.settings.offset_ms || 0, pct = x => Math.round(x * 100) + ' %';
        if (Math.abs(f.off - now) <= 20) { res.innerHTML = `<span><span class="ok-t">✓</span> The funscript sits <b>on the beat</b> – ${pct(f.frac)} of its hits land on it. Nothing to change.</span>`; return; }
        res.innerHTML = `<span>It hits the beat best with <b>${f.off > 0 ? '+' : ''}${f.off} ms</b> for this video (now ${now > 0 ? '+' : ''}${now} ms): ${pct(f.frac)} of its hits land on the beat instead of ${pct(f.frac0)}.</span>
            <div class="row"><button class="s-btn s-btn-primary" id="tc-use">Use ${f.off > 0 ? '+' : ''}${f.off} ms</button><button class="s-btn s-btn-ghost" id="tc-keep">Keep ${now} ms</button></div>`;
        $('#tc-use').onclick = () => { if (cur !== c) return; c.settings.offset_ms = f.off; pushParams(); res.innerHTML = `<span><span class="ok-t">✓</span> Timing for this video: <b>${f.off > 0 ? '+' : ''}${f.off} ms</b>.</span>`; };
        $('#tc-keep').onclick = () => res.classList.add('hidden');
    } catch (e) { res.textContent = String(e?.message || e); }
    finally { btn.disabled = false; }
}

// ------------------------------------------------------------------ a gamepad (0.22.0)
// A play/pause · X next drop · Y the drop before · LB/RB 5 s back/on · LT/RT slower/faster ·   (1.3.22: B no longer – close call is gone)
// D-pad ↑↓ timing ±10 ms, ←→ 1 s · Back: steamyhelper · Start: STOP everything.
const GP_ACTIONS = {
    0: () => togglePlay(), 2: () => jumpPart(1), 3: () => jumpPart(-1),
    4: () => seekBy(-5), 5: () => seekBy(5),
    6: () => gpRate(-1), 7: () => gpRate(1),
    12: () => setOffset(10), 13: () => setOffset(-10), 14: () => seekBy(-1), 15: () => seekBy(1),
    8: () => toggleMarker(), 9: () => { invoke('stop_all'); const v = video(); if (!v.paused) v.pause(); stopSay(); },
};
let gpPrev = [];
function gpRate(d) { const v = video(); v.playbackRate = RATES[clamp(RATES.indexOf(v.playbackRate) + d, 0, RATES.length - 1)] || 1; msg(`Speed ${v.playbackRate}×`); $('#pl-rate').textContent = v.playbackRate + '×'; }
// (1.4.8, user: "What gamepad is even connected, i have none on right now") – only a real gamepad counts: one the browser
// knows the layout of (mapping "standard" – Xbox, PlayStation, Switch Pro …). An analog keyboard (a Keychron HE showed up as
// a 16-button "gamepad") or flight-sim pedals are game controllers to Windows too – their "buttons" could play, pause or
// stop everything
const realPads = () => (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(g => g && g.connected && g.mapping === 'standard');
function gamepadTick() {
    const pads = realPads();
    if (!pads.length) { gpPrev = []; return; }
    const gp = pads[0], now = gp.buttons.map(b => b.pressed || b.value > .5);
    // (bug hunt F32) behind the app lock, the first-start screen or any popup only Stop works, like the keys: before, button A
    // started the video and the toy behind the grey lock screen
    const shut = document.documentElement.classList.contains('locked') || !!document.querySelector('.modal.on, #ask-pop.on, #ai-pop.on');
    const onPlayer = !shut && ($('#v-fun').classList.contains('on') || ['edit', 'k4', 'fix'].some(x => $('#v-' + x)?.classList.contains('on')));
    now.forEach((p, i) => {
        if (!p || gpPrev[i]) return;
        if (i === 9) { GP_ACTIONS[9](); return; }               // Stop works everywhere
        if (onPlayer && cur && GP_ACTIONS[i]) GP_ACTIONS[i]();
    });
    gpPrev = now;
}
window.addEventListener('gamepadconnected', e => {
    if (e.gamepad?.mapping !== 'standard') return;   // a keyboard, pedals … – not a gamepad
    const name = String(e.gamepad.id || '').replace(/\s*\(.*$/, '').trim();
    toast(`Gamepad connected${name ? ` (${name})` : ''} – A play · X next drop · LB/RB ±5 s · Start = STOP`, 6000);
});
setInterval(gamepadTick, 50);   // (also while the window shows another tab – Start always stops)

function sync() {
    const v = video();
    if (!cur || !v.src) return;
    // repeat on: the engine goes round in a circle (no gap at the end, no jump at the start). A short wait for data
    // right at the loop point isn't a pause – the toy stopped for it (0.28.22)
    const atLoop = v.loop && isFinite(v.duration) && (v.currentTime < .6 || v.duration - v.currentTime < .6);
    // (1.163.0: while Hero asks on the video, the video is only there to look at: the toy stays quiet)
    const asks = typeof hdEl !== 'undefined' && !!hdEl, playing = !asks && !v.error && !v.paused && !v.ended && (v.readyState >= 3 || atLoop);   // (bug hunt F33: a video that died doesn't play, also not at its loop point)
    invoke('player_sync', { key: cur.info?.key, playing, ms: v.currentTime * 1000, rate: v.playbackRate, loopMs: v.loop && isFinite(v.duration) ? v.duration * 1000 : 0, edit: $('#v-edit').classList.contains('on'), wait: !asks && !playing && !v.paused && !v.ended })
        .then(left => timerTold(left, playing)).catch(() => {});
}
// ---- 1.6.0 – soft start and a timer for videos (a script fades in after Play; after the time you set the toy fades out and
// the video pauses). The engine counts and stops, also when this window is slow; here only the countdown and the menu
let tmLeft = null, tmAt = 0, tmRuns = false, timerUpAt = 0;
function timerTold(left, playing) { tmLeft = left ?? null; tmAt = Date.now(); tmRuns = playing && !!cur?.script; timerDraw(); }
const timerLeft = () => tmLeft == null ? null : Math.max(0, tmLeft - (tmRuns ? (Date.now() - tmAt) / 1000 : 0));
function timerDraw() {
    const b = $('#pl-timer'); if (!b) return;
    const set = S?.playback.timer_min || 0, left = set ? timerLeft() ?? set * 60 : null, txt = left == null ? '' : fmt(Math.ceil(left));
    if ($('#pl-timer-t').textContent !== txt) $('#pl-timer-t').textContent = txt;
    b.classList.toggle('on', !!set); b.classList.toggle('set', !!set);
    const soon = left != null && tmRuns && left <= 30 && !video().paused;
    $('#stage-timer').classList.toggle('hidden', !soon);
    if (soon) { const t = `Stops in ${Math.ceil(left)} s`; if ($('#stage-timer-t').textContent !== t) $('#stage-timer-t').textContent = t; }
    const r = $('#pb-menu .tm-left'); if (r) r.textContent = left == null ? '' : `${txt} left`;
}
async function timerMore(min) { timerTold(await invoke('player_timer_more', { min }).catch(() => null), !video().paused); }
function timerUp() {
    timerUpAt = haltedAt = Date.now(); tmLeft = null; tmRuns = false; timerDraw();
    toast(`${S.playback.timer_min} minutes are up – the toy and the video stopped`, 8000);
}
function timerMenu(m) {
    const P = S.playback, row = (k, label, v, max, step, unit) => `<div class="svm-r tm-r" data-k="${k}"><span>${label}</span><input type="range" min="0" max="${max}" step="${step}" value="${v}" aria-label="${label}"><em>${v ? v + unit : 'off'}</em></div>`;
    m.innerHTML = `<div class="svm-h"><span>Soft start and timer</span><span class="tm-left"></span></div>
        ${row('soft_start', 'Soft start', Math.round(P.soft_start ?? 1), 10, 1, ' s')}
        <p class="tm-p">When a video starts, the toy fades in over this time. Not after a pause. A script can also begin gently by itself.</p>
        <i class="svm-sep"></i>
        ${row('timer_min', 'Stop after', P.timer_min || 0, 120, 5, ' min')}
        <p class="tm-p">Counts while a script plays, also over several videos. Then the toy fades out and the video pauses.</p>
        <div class="tm-b${P.timer_min ? '' : ' hidden'}"><button class="s-btn s-btn-ghost" data-m="5">5 min more</button><button class="s-btn s-btn-ghost" data-m="0">From the start</button></div>`;
    $$('.tm-r', m).forEach(r => r.querySelector('input').oninput = e => {
        const v = +e.target.value, k = r.dataset.k; P[k] = v; save(); r.querySelector('em').textContent = v ? v + (k === 'timer_min' ? ' min' : ' s') : 'off';
        if (k === 'timer_min') { tmLeft = null; m.querySelector('.tm-b').classList.toggle('hidden', !v); }
        renderSwitches();
    });
    $$('.tm-b button', m).forEach(b => b.onclick = () => timerMore(+b.dataset.m));
    timerDraw();
}
function bindPlayer() {
    const v = video();
    ['play', 'playing', 'pause', 'seeked', 'ratechange', 'ended', 'waiting', 'error', 'emptied'].forEach(ev => v.addEventListener(ev, sync));   // (F33: an error reaches the toy at once, not up to 1 s later)
    v.addEventListener('play', () => { $('#pl-play').innerHTML = icon('i-pause'); clearInterval(syncIv); syncIv = setInterval(sync, 1000); });
    // a video with a script drives the toy – sound mode (steamyvibe) stops, so it can't get in between
    v.addEventListener('play', () => { if (audioOn && cur?.script) { invoke('audio_stop'); toast('Sound mode is off – the script drives the toy now'); } });
    v.addEventListener('pause', () => { $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); });
    v.addEventListener('ended', () => { lmEnded(); $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); if (!v.loop && plOn() && !$('#v-edit').classList.contains('on') && !(typeof blOn !== 'undefined' && blOn)) nextGo(); });   // (1.146.0: a blind test asks first)   // (steamyedit: you work on this one, nothing jumps away)
    v.addEventListener('loadedmetadata', () => {
        if (cur?.info?.id != null && isFinite(v.duration)) {
            const row = lib.find(r => r.id === cur.info.id);
            if (row && !row.duration) { row.duration = v.duration; invoke('set_duration', { key: row.key, secs: v.duration }); }
        }
        requestAnimationFrame(drawHeat);
    });
    // Errors: a video that already played (it got its length) stopped on a hiccup – reload it, go back to the
    // same spot and carry on (up to 3 times in 30 s). Only a file that never opened gets "can't be played".
    let vRetries = [], vOpened = false;
    v.addEventListener('loadstart', () => { if (!v.dataset.retry) vOpened = false; });
    v.addEventListener('loadedmetadata', () => { vOpened = true; });
    v.addEventListener('error', () => {
        const err = v.error, why = err ? ({ 1: 'stopped', 2: 'network / file read', 3: 'decoding', 4: 'format not supported' }[err.code] || 'unknown') + (err.message ? ` – ${err.message}` : '') : '';
        console.warn('video error:', why);
        const now = Date.now();
        vRetries = vRetries.filter(t => now - t < 30000);
        if (vOpened && v.currentSrc && err?.code !== 4 && vRetries.length < 3) {
            vRetries.push(now);
            const at = v.currentTime || 0, wasPlaying = !v.paused || v.dataset.playing === '1', src = v.currentSrc;
            v.dataset.retry = '1';
            v.addEventListener('loadedmetadata', () => {
                delete v.dataset.retry;
                if (v.currentSrc !== src) return;   // (1.16.1: another video was opened meanwhile – it started by itself, at this one's spot)
                try { v.currentTime = Math.min(at, Math.max(0, (v.duration || at) - 0.1)); } catch (_) {}
                if (wasPlaying && mayResume(now)) v.play().catch(() => {});   // (F30: not after Stop)
            }, { once: true });
            v.src = src; v.load();
            toast('The video hiccupped – picked it up again where it was', 3500);
            return;
        }
        // (the queue goes on by itself: one that's gone doesn't end it)
        const auto = !!nextOn; nextBare();
        try { v.pause(); } catch (_) {} v.dataset.playing = '0';   // (F33: it's over – nothing may count it as playing)
        if (auto && !vOpened && plOn()) { toast(`${czName(cur?.info?.name || 'A video')} can't be played, so the next one starts`, 6000); nextGo(); return; }
        v.classList.add('hidden'); $('#stage-msg').classList.remove('hidden');
        $('#stage-msg').innerHTML = vOpened
            ? `<div class="drop"><div class="s-title-sm">The video stopped with an error</div><div class="muted">It played before, but kept failing (${esc(why)}). Open it again from the library – if it happens again, a very large video may be too much while a steamyscript is being tuned.</div></div>`
            : `<div class="drop"><div class="s-title-sm">This video can't be played</div><div class="muted">steamytoy plays mp4, m4v, webm and mov (H.264, VP9, AV1; HEVC if your PC supports it).${why ? ` Windows says: ${esc(why)}.` : ''}</div></div>`;
        if (!vOpened) npStage(true);   // (1.194.0: the reason, and "Repair it" when that helps)
    });
    v.addEventListener('playing', () => { v.dataset.playing = '1'; document.documentElement.classList.add('vid-on'); });   // (1.139.0, research 12: nothing loops while a video plays)
    v.addEventListener('pause', () => { if (!v.dataset.retry) v.dataset.playing = '0'; document.documentElement.classList.remove('vid-on'); });
    const abBack = () => { if (loopB != null && !v.seeking && v.currentTime >= loopB) v.currentTime = loopA; };
    v.addEventListener('timeupdate', abBack);
    v.addEventListener('timeupdate', nextCheck);
    let lastT = 0;
    v.addEventListener('timeupdate', () => { const t = v.currentTime; if (clipLater && t < lastT - .5 && loopB == null) clipTurn(); lastT = t; });
    v.addEventListener('pause', () => { if (!v.dataset.retry) clipTurn(); });
    // (1.14.0: looked at on every picture – timeupdate only comes 4 times a second, so the part ended up to 0.25 s late)
    const abTick = () => { abBack(); v.requestVideoFrameCallback(abTick); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(abTick);
    // single click = play/pause, double click = fullscreen (if switched on in Settings · Watching).
    // The single click waits a moment so a double click doesn't also pause and play again.
    let clickT = null;
    v.addEventListener('click', () => {
        if (S.playback.dblclick_fullscreen === false) { togglePlay(); return; }
        clearTimeout(clickT); clickT = setTimeout(togglePlay, 230);
    });
    v.addEventListener('dblclick', () => {
        clearTimeout(clickT);
        // (bug hunt U4) a double click on one of the four cards picked the card and then counted as the video's: fullscreen while the script was made
        if (typeof gpHidAt !== 'undefined' && Date.now() - gpHidAt < 700) return;
        if (S.playback.dblclick_fullscreen !== false) toggleFs();
    });
    const pauseMark = () => $('#bigpause').classList.toggle('hidden', !v.src || !v.paused || v.classList.contains('hidden') || v.readyState < 1);
    ['play', 'pause', 'ended', 'loadedmetadata', 'emptied', 'error'].forEach(ev => v.addEventListener(ev, pauseMark));
    $('#bigpause').onclick = togglePlay;
    // (1.36.0, the user's bug: "hold the LMB on the play button in gen and you press ESC and then let go, the video starts playing and
    // vibrating but you are already in lib" – the click still came after Esc. Now it only counts while steamygen is on screen)
    $('#pl-play').onclick = () => { if ($('#v-fun').classList.contains('on') || $('#v-edit')?.classList.contains('on') || $('#v-k4')?.classList.contains('on')) togglePlay(); };   // (1.88.0: also in 4k, where it did nothing)
    $('#pl-start').onclick = toStart;
    $('#pl-back').onclick = () => seekBy(-5);
    $('#pl-fwd').onclick = () => seekBy(5);
    $('#pl-rate').onclick = () => { const i = RATES.indexOf(v.playbackRate); v.playbackRate = RATES[(i + 1) % RATES.length]; $('#pl-rate').textContent = v.playbackRate.toFixed(v.playbackRate % 1 ? 2 : 1).replace(/0$/, '') + '×'; };
    $('#pl-loop').onclick = toggleLoop;
    $('#pl-timer').onclick = e => { e.stopPropagation(); pbMenuToggle('pl-timer'); };
    $('#stage-timer-more').onclick = e => { e.stopPropagation(); timerMore(5); };
    setInterval(timerDraw, 500);
    $('#pl-repeat').onclick = toggleRepeat;
    bindLq();
    $('#pl-next').onclick = e => jumpPart(e.shiftKey ? -1 : 1);
    $('#stage-skip-go').onclick = skipGapNow;
    $('#stage-skip-no').onclick = () => { if (gapSkip) gapNo.add(gapSkip.prev); gapSkip = null; $('#stage-skip').classList.add('hidden'); };
    $('#au-edge').onclick = e => { e.preventDefault(); if (!cur?.auto) return; cur.auto = { ...cur.auto, edge: !cur.auto.edge }; autoTune(); };
    $('#sc-vib').onclick = () => show('fix');
    $('#sc-fill').onclick = () => { if (cur?.filled) unfillGaps(); else fillGaps(); };
    $('#sc-also').onclick = () => { if (cur && cur.realPath && !cur.auto) aiNeed('classic', autogenFirst); };
    $('#stage-busy-x').onclick = e => { e.stopPropagation(); cancelMake(); };   // (1.3.0)
    $('#au-make').onclick = () => {
        if (!cur || auFlow) return;
        // (1.168.0) a script for the other toy is there: a second one, beside it (this button did nothing then)
        if (cur.script || cur.auto) { if (otherKind()) nvBeatHere(genKind()); return; }
        aiNeed('classic', autogenFirst);
    };
    applyRepeat();
    $('#pl-full').onclick = toggleFs;
    $('#pl-vol').addEventListener('input', e => { v.volume = e.target.value / 100; setRange(e.target, e.target.value); S.playback.volume = v.volume; save(); });
    bindTimeline(v);
    $('#np-copy').onclick = async e => {
        const b = e.currentTarget, t = cur?.info?.name; if (!t) return;
        try { await navigator.clipboard.writeText(t); } catch (_) { toast("⚠ Warning: Windows didn't let steamytoy copy it. Try again."); return; }
        b.classList.add('ok'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('ok'), 1400);
    };
    $('#reveal').onclick = () => setReveal(!revealOn(), true);
    $('#tt-cal').onclick = openCalib;
    $('#off-m').onclick = () => setOffset(-10);
    $('#tc-run').onclick = timingCheck;
    $('#off-p').onclick = () => setOffset(10);
    const bindF = (id, f) => $(id).addEventListener('input', e => { if (!cur) return; f(+e.target.value); pushParams(); });
    // (inside the toy's safety range and under its speed cap – the locked parts can't be reached)
    const sr = () => { const t = tset(); return [Math.min(t.stroke_min, t.stroke_max), Math.max(t.stroke_min, t.stroke_max)]; };
    bindF('#ft-lo', x => { const [a, b] = sr(), hi = cur.settings.stroke_max ?? b; cur.settings.stroke_min = clamp(Math.min(x, hi - 5), a, b); });
    bindF('#ft-hi', x => { const [a, b] = sr(), lo = cur.settings.stroke_min ?? a; cur.settings.stroke_max = clamp(Math.max(x, lo + 5), a, b); });
    bindF('#ft-spd', x => cur.settings.speed_limit = Math.min(x, Math.round(tset().speed_limit * 100)) / 100);
    // the feel settings: a funscript plays as made – changing one asks first (a steamyscript gets them)
    const bindPure = (id, f) => $(id).addEventListener('input', e => { if (!cur) return; const x = +e.target.value; pureGate(() => f(x)); });
    bindPure('#ft-str', x => cur.settings.strength = x / 100);
    bindPure('#ft-smo', x => cur.settings.smoothing = x / 100);
    const mid = x => Math.abs(x) < 3 ? 0 : x / 100;   // (1.210.0: the middle holds a little, so off is easy to hit)
    bindPure('#ft-quiet', x => cur.settings.quiet_below = Math.abs(x) < 2 ? 0 : x / 100);
    // 1.66.0 Contrast split: an old Contrast becomes both halves the first time one of them moves
    const split = s => { if (s.contrast > 0) { s.peaks = Math.max(s.peaks || 0, s.contrast); s.lows = Math.max(s.lows || 0, s.contrast); s.contrast = 0; } };
    bindPure('#ft-pk', x => { split(cur.settings); cur.settings.peaks = mid(x); });
    bindPure('#ft-lw', x => { split(cur.settings); cur.settings.lows = mid(x); });
    bindPure('#ft-bump', x => cur.settings.bump_width = x / 100);   // (1.63.0)
    bindPure('#ft-base', x => cur.settings.base_level = x / 100);
    bindPure('#ft-pulse', x => cur.settings.pulse = x / 100);
    bindF('#ft-minmove', x => cur.settings.min_move = x);
    $('#ft-fill').onclick = e => { e.preventDefault(); if (!cur) return; pureGate(() => cur.settings.fill_range = !cur.settings.fill_range); };
    $$('#ft-curve button').forEach(b => b.onclick = () => { if (!cur) return; pureGate(() => cur.settings.curve = b.dataset.v); });
    $$('#ft-shape button').forEach(b => b.onclick = () => { if (!cur) return; pureGate(() => cur.settings.stroke_shape = b.dataset.v); });
    $('#fun-pure-go').onclick = pureGo;
    $('#fun-pure-fun').onclick = pureFun;
    $('#ft-asmade').onclick = () => { if (!cur) return; setFunShaped(cur.info.key, false); renderFine(); sendParams(true); toast('This funscript plays exactly as it was made again'); };
    $('#fun-pure-no').onclick = () => { purePending = null; $('#fun-pure').classList.remove('on'); renderFine(); };
    $('#ft-inv').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.invert = !cur.settings.invert; pushParams(); };
    $$('#ft-follow button').forEach(b => b.onclick = () => { if (!cur) return; cur.settings.follow = b.dataset.v; pushParams(); });
    $('#ft-skiph').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.skip_holds = cur.settings.skip_holds === false; pushParams(); };
    $('#ft-full').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.full_hits = cur.settings.full_hits === false; pushParams(); };
    $$('[data-first]').forEach(e => e.onclick = x => { x.preventDefault(); tset().first_full = tset().first_full === false; save(); firstMark(); });
    $$('#ft-hits button').forEach(b => b.onclick = () => { if (!cur) return; cur.settings.hit_style = b.dataset.v; pushParams(); });
    $('#ft-fit').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.speed_fit = cur.settings.speed_fit === false; pushParams(); };
    bindF('#ft-hold', x => cur.settings.hold_secs = x);
    $('#ft-reset').onclick = () => {
        if (!cur) return;
        cur.settings = { ...FACTORY_FINE, offset_ms: cur.settings.offset_ms };
        pushParams(); feelKeep(cur.info?.key, null); msg(`Toy feel reset for ${shortName(toyName()) || 'this toy'}`);
    };
    document.addEventListener('keydown', onKey);
    everyFrame(playerSeen, playerFrame);
    window.addEventListener('resize', () => requestAnimationFrame(drawHeat));
}
function togglePlay() { if (k4LoopPlay()) return; const v = video(); if (nextOn) { stopsAuto(); return; } if (!v.src || (v.paused && playNo())) return; v.paused || v.ended ? v.play() : v.pause(); }
function seekBy(s) { const v = video(); if (v.duration) v.currentTime = clamp(v.currentTime + s, 0, v.duration); }
/** Back to the very beginning of the video (button and Home key) – keeps playing if it was playing. */
function toStart() { const v = video(); if (!v.duration) return; v.currentTime = 0; msg('Back to the start'); }
// Loop the whole video (remembered); the A–B loop repeats one part and wins while it is set
function applyRepeat() {
    const on = !!S.playback.loop_video;
    video().loop = on; clipSwap(); sync();
    $('#pl-repeat').classList.toggle('on', on);
}
function toggleRepeat() {
    S.playback.loop_video = !S.playback.loop_video; save(); applyRepeat();
    msg(S.playback.loop_video ? 'Looping the video' : 'Loop off');
}
function toggleLoop() {
    const v = video(); if (!v.duration) return;
    if (loopA == null) { loopA = v.currentTime; msg(`Loop start ${fmt(loopA)} · press L again for the end`); }
    else if (loopB == null) { loopB = Math.max(v.currentTime, loopA + 1); msg(`Looping ${fmt(loopA)}–${fmt(loopB)}`); }
    else { loopA = loopB = null; msg('A–B loop off'); }
    $('#pl-loop').classList.toggle('on', loopA != null);
    const m = $('#abmark');
    if (loopA != null && loopB != null) { m.classList.remove('hidden'); m.style.left = loopA / v.duration * 100 + '%'; m.style.width = (loopB - loopA) / v.duration * 100 + '%'; }
    else m.classList.add('hidden');
}
let fs = false;
function toggleFs() {
    fs = !fs;
    document.getElementById('app').classList.toggle('fs', fs);
    vcPlace(); pbMenuClose(); if (typeof swFsDraw === 'function') { swFsDraw(); swFsShow(); }
    invoke('win_fullscreen', { on: fs }).catch(() => {});
    requestAnimationFrame(drawHeat);
}
/** is the script line shown? 1.78.0 (the user: "1 A … But people should be able to unhide the script at any point"): vibe starts without it
 *  and remembers its own choice; everywhere else it's Settings' "Show the script view" */
const revealKey = () => inVibe ? 'st-vibe-script' : $('#player')?.parentNode?.id === 'k4-player' ? 'st-k4-script' : '';   // (1.88.0: 4k is for the picture, its line starts folded too)
const revealOn = () => revealKey() ? localStorage.getItem(revealKey()) === '1' : !!S?.playback.show_script;
function setReveal(on, persist) {
    if (persist && revealKey()) { try { localStorage.setItem(revealKey(), on ? '1' : '0'); } catch (_) {} }
    else if (persist) { S.playback.show_script = on; save(); renderSwitches(); }
    $('#player').classList.toggle('reveal', on);
    const b = $('#reveal'); b.classList.toggle('on', on);
    b.innerHTML = `${icon(on ? 'i-eye' : 'i-eyeoff')}<span>${on ? 'Script shown' : 'Script hidden'}</span>`;
    if (typeof olnSync === 'function') olnSync();
    requestAnimationFrame(drawHeat);
}
// ------------------------------------------------------------------ close call, jump to the next drop, skip silent parts
/** 1.41.0 – live controls while you watch (the user: "do all 5. and a cum button", research report 034). Rest and Finish work while
 *  their key / button is held; "I'm close" is the old close call (the user took it out in 1.3.22 – asked for again now). */
let liveRestOn = false, liveFinOn = false, liveCalmT = null, liveCalmEnd = 0, liveCalmHold = 0, liveGainNow = 1;
const liveEase = () => Math.max(2, (S.playback.calm_ramp ?? 8) / 2);
function liveRest(on) { if (on === liveRestOn) return; liveRestOn = on; invoke('live_rest', { on, ease: liveEase() }).catch(() => {}); liveDraw(); }
function liveFinish(on) { if (on === liveFinOn) return; liveFinOn = on; invoke('live_finish', { on, ease: liveEase() }).catch(() => {}); liveDraw(); }
async function imClose() {
    if (!cur?.script) { msg('"I\'m close" works while a script plays'); return; }
    const top = S.playback.calm_secs ?? 15, hold = top * (0.67 + Math.random() * 0.33), ramp = S.playback.calm_ramp ?? 8;   // (a bit different each time)
    const left = await invoke('player_calm', { hold, ramp }).catch(e => { toast(String(e)); return null; }); if (left == null) return;   // (bug hunt F53: an error path)
    liveCalmEnd = Date.now() + left * 1000; liveCalmHold = liveCalmEnd - ramp * 1000;
    clearInterval(liveCalmT); liveCalmT = setInterval(liveDraw, 250); liveDraw();
}
async function liveGain(step) { try { liveGainNow = await invoke('live_gain', { step, set: null }); } catch (e) { toast(String(e)); return; } msg(`Intensity ${Math.round(liveGainNow * 100)} %`); liveDraw(); }
async function liveRange(grow, shift) {
    if (toyKind() !== 'stroke') { msg('Longer / shorter strokes are for strokers'); return; }
    let lo, hi; try { [lo, hi] = await invoke('live_range', { grow, shift, reset: false }); } catch (e) { toast(String(e)); return; } msg(`Strokes ${Math.round(lo)} – ${Math.round(hi)}`);
}
function liveDraw() {
    const t = Date.now(), calm = t < liveCalmEnd, holding = t < liveCalmHold;
    if (!calm) { clearInterval(liveCalmT); liveCalmT = null; }
    $('#pl-rest')?.classList.toggle('on', liveRestOn); $('#pl-fin')?.classList.toggle('on', liveFinOn); $('#pl-close')?.classList.toggle('on', calm);
    const g = $('#pl-gain'); if (g) { g.classList.toggle('hidden', Math.abs(liveGainNow - 1) < .01); g.textContent = `${Math.round(liveGainNow * 100)} %`; }
    const b = $('#stage-calm'), w = liveFinOn ? 'Finish' : liveRestOn ? 'Rest – let go to come back in' : calm ? (holding ? `I'm close – resting · back in ${Math.ceil((liveCalmHold - t) / 1000)} s` : 'Coming back in…') : '';
    b?.classList.toggle('hidden', !w); if (w) $('#stage-calm-t').textContent = w;
}
/** Stop (any way): everything live is cleared – the engine did the same */
function liveStopped() { liveRestOn = liveFinOn = false; liveCalmEnd = liveCalmHold = 0; liveGainNow = Math.min(liveGainNow, 1); liveDraw(); }
function bindLive() {
    const hold = (id, fn) => { const el = $(id); if (!el) return;
        el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); fn(true); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => fn(false)); };
    hold('#pl-rest', liveRest); hold('#pl-fin', liveFinish);
    $('#pl-close')?.addEventListener('click', imClose);
    // the held keys: let go anywhere; the window loses the keyboard while Finish runs = Finish ends (Rest stays: that's the safe side)
    document.addEventListener('keyup', e => { if (e.code === 'KeyZ') liveRest(false); if (e.code === 'KeyX') liveFinish(false); });
    addEventListener('blur', () => liveFinish(false));
    listen('stopped', liveStopped);
    listen('finish-over', e => { liveFinOn = false; liveDraw(); msg(e?.why === 'toy' ? 'Finish ended: the toy is gone' : 'Finish ended by itself after 90 s'); });   // (bug hunt F2)
    listen('stop-checked', r => { if (r?.ok === false) $('#st-stopped')?.remove(); if (r?.ok === false) toast('The toy didn\'t confirm the stop. If it still runs, switch it off by hand.', 8000); });
}
/** 1.4.3 – a script's parts: the song map's (a steamyscript), else the funscript's own chapters (a scripter's – OFS and
 *  OFS-SE write them into its metadata) as [name, start s, end s, true] */
function scriptParts(c = cur) {
    if (c?.autoMap?.sections?.length) return c.autoMap.sections;
    return (c?.script?.chapters || []).map(([n, a, b]) => [String(n || 'part').trim().toLowerCase() || 'part', a, b, true]);
}
/** The parts to jump to: drops and build-ups from the song map (every chapter of a funscript that has them), else where
 *  the script starts moving again after a pause. */
function jumpTargets() {
    const secs = scriptParts();
    if (secs.length && secs[0][3]) return secs.map(s => s[1]);
    if (secs.length) return secs.filter(s => s[0] === 'drop' || s[0] === 'build-up').map(s => s[1]);
    const pts = cur?.script?.points || [], out = [];
    for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] >= 4000) out.push(pts[i - 1][0] / 1000 + Math.max(0, (pts[i][0] - pts[i - 1][0]) / 1000 - 1));
    if (pts.length && pts[0][0] > 4000) out.unshift(pts[0][0] / 1000 - 1);
    return out;
}
function jumpPart(dir) {
    const v = video(); if (!v.src || !cur) return;
    const ts = jumpTargets(), now = v.currentTime;
    const t = dir > 0 ? ts.find(x => x > now + .5) : [...ts].reverse().find(x => x < now - 1.5);
    if (t == null) { msg(dir > 0 ? 'No more drops ahead' : 'No drop before this'); return; }
    v.currentTime = Math.max(0, t - .3);
    const sec = scriptParts().find(s => Math.abs(s[1] - t) < .01), kind = sec?.[0];
    msg(sec?.[3] ? `“${kind}” at ${fmt(t)}` : kind ? `${kind === 'drop' ? 'Drop' : 'Build-up'} at ${fmt(t)}` : `Action again at ${fmt(t)}`);
}
// skipping long parts without action: a countdown, then a jump to just before the script starts again
// (1.87.0) gapDone = the part just jumped over, forgotten once the script goes on (it was never skipped again, also in other clips);
// gapNo = the parts of this clip you wanted to see
let gapSkip = null, gapDone = -1, gapNo = new Set(), gapOf = '';
function gapSkipTick() {
    const box = $('#stage-skip');
    if (!S?.playback.skip_gaps || !cur?.script?.points?.length || video().paused) { if (!box.classList.contains('hidden')) box.classList.add('hidden'); gapSkip = null; return; }
    const pts = cur.script.points, ms = video().currentTime * 1000 - (cur.settings?.offset_ms || 0), min = (S.playback.gap_secs ?? 12) * 1000;
    // the gap we're in: from the last action before now to the next one after it
    let i = 0, end = pts.length; while (i < end) { const m = (i + end) >> 1; if (pts[m][0] > ms) end = m; else i = m + 1; } if (i === pts.length) i = -1;   // (1.216.3: not through the whole script for every picture)
    const next = i < 0 ? null : pts[i][0], prev = i > 0 ? pts[i - 1][0] : (i === 0 ? 0 : pts[pts.length - 1][0]);
    const gapLen = (next ?? (video().duration * 1000)) - prev;
    if (gapOf !== cur.info.key) { gapOf = cur.info.key; gapDone = -1; gapNo.clear(); }
    if (prev !== gapDone) gapDone = -1;
    if (next == null || gapLen < min || (vibScript() && i > 0 && pts[i - 1][1] > 3) || next - ms < 4000 || prev === gapDone || gapNo.has(prev)) { box.classList.add('hidden'); gapSkip = null; return; }
    if (!gapSkip || gapSkip.prev !== prev) gapSkip = { prev, next, at: Date.now() + 3000 };
    const left = Math.ceil((gapSkip.at - Date.now()) / 1000);
    box.classList.remove('hidden');
    $('#stage-skip-t').textContent = `Nothing happens for ${Math.round((next - ms) / 1000)} s – skipping in ${Math.max(0, left)}…`;
    if (Date.now() >= gapSkip.at) skipGapNow();
}
/** 1.6.0 – the bar under the video: click or drag, the time at the mouse (user: "it very hard to see at what point the clip is").
 *  While it's dragged the video (and the toy) waits, like on the script view */
function bindTimeline(v) {
    const el = $('#timeline'), tip = $('#tl-tip'); let drag = null;
    const at = e => { const r = el.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
    const say = e => { if (!v.duration) return; const p = at(e), w = el.clientWidth; (tip.lastElementChild?.tagName === 'EM' ? tip.lastElementChild : tip.appendChild(document.createElement('em'))).textContent = fmt(p * v.duration) + heatWord(p); const half = Math.max(22, tip.offsetWidth / 2); tip.style.left = clamp(p * w, half, Math.max(half, w - half)) + 'px'; el.classList.add('tip'); };
    el.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !v.duration) return;
        e.preventDefault(); el.setPointerCapture(e.pointerId);
        drag = { playing: !v.paused && !v.ended, at: Date.now() }; if (drag.playing) v.pause();
        v.currentTime = at(e) * v.duration; say(e);
    });
    el.addEventListener('pointermove', e => { say(e); if (drag) v.currentTime = at(e) * v.duration; });
    const end = () => { if (!drag) return; const d = drag; drag = null; if (d.playing && mayResume(d.at) && (v.loop || v.currentTime < v.duration - .05)) v.play().catch(() => {}); /* (F30) */ if (!el.matches(':hover')) el.classList.remove('tip'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { if (!drag) el.classList.remove('tip'); });
}
function skipGapNow() {
    if (!gapSkip) return;
    const v = video();
    v.currentTime = Math.max(0, (gapSkip.next + (cur.settings?.offset_ms || 0)) / 1000 - 1.5);
    msg('Skipped a part without action');
    gapDone = gapSkip.prev; gapSkip = null; $('#stage-skip').classList.add('hidden');
}
function drawHeat() {
    $('#player')?.classList.toggle('noscript', !cur?.script?.points?.length);
    const c = $('#heat');
    if (hdSteps()) {   // (1.186.0, TODO 253: while Hero asks and reads, the beats it has found, never the line of the script from before)
        const d = devicePixelRatio || 1, w = c.width = Math.max(1, Math.round(c.clientWidth * d)), h = c.height = Math.max(1, Math.round(c.clientHeight * d)), g = c.getContext('2d'), all = (video().duration || cur?.info?.duration || 0) * 1000, l = hdEl._beats?.() || [];
        g.fillStyle = 'rgba(255,45,94,.16)'; g.fillRect(0, Math.round(h * .35), w, Math.max(1, Math.round(h * .3))); g.fillStyle = '#ff2d5e'; if (all) for (const t of l) g.fillRect(Math.round(t / all * w), Math.round(h * .15), Math.max(1, Math.round(1.5 * d)), Math.round(h * .7));
        return;
    }
    heatNow = null;
    if (!c.offsetParent || !cur?.script) { if (c.width) c.getContext('2d').clearRect(0, 0, c.width, c.height); return; }
    const dpr = devicePixelRatio || 1, w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    c.width = w; c.height = h;
    const g = c.getContext('2d'), pts = cur.script.points;
    const total = Math.max((video().duration || 0) * 1000, cur.script.duration_ms, 1);
    // 1.215.0: hills in the script's own colour, breaks as holes, the crazy parts brightest (heatMap in lib-list.js); Hero's by how close its dots are (dotMap)
    const vibe = cur.auto ? cur.auto.toy === 'vibrate' : !!cur.script.vib;
    const one = HEAT[npPlays()?.q === 'fix' ? 'fix' : !cur.auto ? 'fun' : cur.auto.engine === 'gen' ? 'pro' : cur.auto.bar ? 'hero' : 'classic'];
    heatDraw(g, 0, 0, w, h, heatNow = (cur.auto?.bar ? dotMap : heatMap)(pts, total, vibe), one, dpr);
}
/** the word at the mouse: a break or a crazy part */
const heatWord = p => { const h = cur?.script && !hdSteps() ? heatNow : null; if (!h) return ''; const t = p * h.len, hot = h.parts.some(x => t >= x.a && t < x.b); return hot ? ' · crazy part' : h.breaks.some(([a, b]) => t >= a && t < b) ? ' · break' : ''; };
let heatNow = null;   // (what the line shows, for the word at the mouse)
