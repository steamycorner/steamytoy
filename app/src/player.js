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
    requestAnimationFrame(drawHeat);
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
const FACTORY_FINE = { offset_ms: 0, stroke_min: null, stroke_max: null, speed_limit: null, strength: 1, curve: 'linear', smoothing: 0, invert: false, follow: 'line', speed_fit: true, fill_range: false, base_level: 0, pulse: 0, min_move: 6, skip_holds: true, hold_secs: 3, stroke_shape: 'straight', quiet_below: 0, contrast: 0 };
/** The active toy's fine-tune (saved per toy, used for every video). */
// 1.4.6 (user: "Let me choose in the setup if i want to reset the side bar settings for every new video. (should be enabled
// by default, but changable in settings.)") – on: every new video starts with the default feel and a change in the sidebar
// is for this video only; off: a change is kept for the toy, for all videos (as before)
const resetFeel = () => S?.playback?.reset_feel !== false;
function toyFine() { return { ...FACTORY_FINE, ...(resetFeel() ? {} : (tset().fine || {})), offset_ms: 0 }; }
function defaults() { return toyFine(); }

/** The version of a style for this toy kind. It has one: that one. A stroker and only a vibrator version: a big warning
 *  with three choices – make a stroker version (starts like Balanced, saved into the style; the vibrator version stays),
 *  use the vibrator version anyway, or cancel. A vibrator and only a stroker version: that one (harmless) – saving later
 *  makes it the vibrator version. Resolves { style, settings } or null (cancelled). */
function pickVersion(style, kind) {
    const v = styleVer(style, kind);
    if (v) return Promise.resolve({ style, settings: v });
    const other = style.settings;
    if (kind !== 'stroke') return Promise.resolve({ style, settings: other });
    return new Promise(resolve => {
        const box = $('#kindwarn');
        $('#kw-title').textContent = `“${style.name}” has no stroker version yet`;
        $('#kw-text').innerHTML = `<span>It was made with a vibrator. What feels good on a vibrator can be <b>far too fast and hard on a stroker</b>: a vibrator style follows every little change in the sound – a stroker turns that into quick, hard moves.</span>
            <span><b>Make a stroker version:</b> “${esc(style.name)}” gets a second version just for strokers. It starts like <b>Balanced</b> (one clear stroke per beat), you tune it from there and save it with <b>Save as “${esc(style.name)}”</b>. The vibrator version stays as it is.</span>
            <span>If you use the vibrator version anyway: keep the speed limit low (Settings → Toys) and test it carefully.</span>`;
        box.classList.add('on');
        const done = v => { box.classList.remove('on'); document.removeEventListener('keydown', keys, true); resolve(v); };
        const make = () => {
            const i = myStyles().indexOf(style);
            const fresh = withVersion(style, 'stroke', styleOf(AUTO_DEFAULTS_STROKE));
            if (keepHelper()) fresh.helper = helperLook();      // like any save: with the steamyhelper look
            if (i >= 0) { myStyles()[i] = fresh; save(); }
            toast(`“${style.name}” now has a stroker version – it starts like Balanced. Tune it, then Save as “${style.name}”.`, 6000);
            done({ style: i >= 0 ? fresh : style, settings: styleOf(AUTO_DEFAULTS_STROKE) });
        };
        const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); make(); } };
        document.addEventListener('keydown', keys, true);
        $('#kw-make').onclick = make;
        $('#kw-go').onclick = () => done({ style, settings: other });
        $('#kw-cancel').onclick = () => done(null);
        $('#kw-make').focus();
    });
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
/** Loop switched on or off while a clip is open: the other version, at the same spot */
function clipSwap() {
    const v = video(); if (!memClip?.L || !v.currentSrc || !!roundL === !!S.playback.loop_video) return;
    const at = v.currentTime || 0, on = !v.paused && !v.ended, rate = v.playbackRate;
    v.dataset.retry = '1';
    v.addEventListener('loadedmetadata', () => { delete v.dataset.retry; v.playbackRate = rate; v.currentTime = at; if (on) v.play().catch(() => {}); }, { once: true });
    setSrc(v, clipSrc());
}
let clipLater = false;   // a big clip is read by now: it goes into rounds when the video is paused or starts over
async function clipRead(src) {
    const r = await fetch(src); if (!r.ok) return null;
    const clip = { blob: await r.blob(), head: null, L: 0 };
    try { const m = loopMp4(await clip.blob.arrayBuffer()); if (m) { clip.rounds = m.blob; clip.L = m.L; } else console.info('loop: as it is –', loopMp4.why); } catch (e) { console.warn('loop', e); }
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
        const o = cur; clipRead(src).then(c => { if (c && cur === o) { memClip = c; clipLater = true; if (video().paused) clipTurn(); } }).catch(() => {});
        return file;
    }
    try { const c = await clipRead(src); if (!c) return file; if (cur?.info === info) memClip = c; else return file; return clipSrc(); } catch (_) { return file; }
}
function clipTurn() { if (clipLater && video().readyState >= 1) { clipLater = false; clipSwap(); } }
async function openVideo(arg) {
    if (!(await confirmLeaveAuto())) return false;
    try {
        const v = video();
        // close the old video FIRST – closing after loading would throw away the new script
        if (cur) {
            v.pause();
            const old = lib.find(r => r.id === cur.info?.id);
            if (old) { old.last_pos = v.currentTime || 0; old.last_played = Date.now() / 1000; }
            await invoke('player_close', { id: cur.info?.id ?? null, pos: v.currentTime || 0 });
        }
        if (toyKind()) pickKind = null;   // (1.7.0: every video starts with your toy's version; without a toy your pick stays)
        const o = await invoke('open_video', { id: arg.id ?? null, path: arg.path ?? null, kind: genKind() });
        cur = o;
        if (resetFeel()) cur.settings = { ...toyFine(), offset_ms: o.settings?.offset_ms || 0 };   // (1.4.6) a fresh feel – its own timing stays
        // 1.3.0: a new video starts with steamygen's sidebar at its top – now, and once more after it's drawn
        { const fs = $('#fun-studio'); if (fs) { fs.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { fs.scrollTop = 0; })); setTimeout(() => { if (cur === o) fs.scrollTop = 0; }, 400); } }
        loopA = loopB = null; $('#abmark').classList.add('hidden'); $('#pl-loop').classList.remove('on');
        roundL = 0; v.removeAttribute('src'); v.load();   // (while it's read, Play must not start the old video with the new script)
        const vs = await videoSrc(o.info);
        if (cur !== o) return false;   // (another video was opened while this one was read)
        setSrc(v, vs);
        if (resetFeel()) sendParams(true);
        // Continue watching: start where it stopped · queue / surprise me: start playing right away
        // (at: a given spot – e.g. reopened after its steamyscript was deleted in steamylib; 0.28.20: it was ignored)
        const startAt = arg.at ?? (arg.resume ? (lib.find(r => r.id === o.info.id)?.last_pos || 0) : 0);
        if (startAt > 0 || arg.autoplay) v.addEventListener('loadedmetadata', () => {
            if (startAt > 0) v.currentTime = startAt;
            if (arg.autoplay && !$('#v-lib').classList.contains('on')) playOn().catch(() => {});
        }, { once: true });
        v.playbackRate = 1; $('#pl-rate').textContent = '1.0×';
        v.volume = S.playback.volume ?? .7;
        v.classList.remove('hidden'); $('#stage-msg').classList.add('hidden');
        $('#nowplaying').innerHTML = `<span class="dim">Now playing</span>&nbsp; ${esc(o.info.name)}`;
        $('#np-copy').classList.remove('hidden', 'ok');
        $('#np-fav').classList.toggle('on', !!o.fav);
        renderScriptInfo(); renderFine();
        syncGenMode(o);   // (0.30.0: Pro's own steamyscripts open in Pro, everything else in Classic)
        if (!arg.stay) show('fun');   // (stay: reopened in the background – e.g. its steamyscript deleted in steamylib)
        if (o.error) toast(o.error, 5000);
        const row = lib.find(r => r.id === o.info.id); if (row) { row.plays++; }
        // steamyscript: an existing one can be tuned; no script at all → the sidebar asks (nothing starts by itself)
        cur.autoPath = o.auto ? o.script?.path : null;
        cur.savedAuto = o.auto ? { ...o.auto } : null; cur.openAuto = cur.savedAuto ? { ...cur.savedAuto } : null;
        cur.autoKind = o.auto_kind || ''; cur.autoVersions = o.auto_versions || [];
        cur.realPath = o.real_path || null; cur.choice = o.choice || ''; cur.filled = null; cur.realPoints = null;
        cur.playing = o.playing || ''; cur.alts = o.alts || [];   // (1.3.18) the quick swap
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
        if (tmOn && !tmRaf) tmRaf = requestAnimationFrame(tmDraw);
        return true;
    } catch (e) { fail(e); return false; }
}
// ---- 1.3.24 – options right on the player bar's switches (user: "Okay, but wait didnt i tell you to make more options for
// those?" – the layers sat only behind the ☰ that shows when you hover the script view). A ▾ beside "Script shown",
// "Sound" and "🧠 AI view" – or a right-click on the switch – opens that switch's menu above it
let pbMenuFor = null;
function setupPbMenus() {
    if ($('#pb-menu')) return;
    const m = document.createElement('div'); m.id = 'pb-menu'; m.className = 'sv-menu pb-menu hidden'; document.body.appendChild(m);
    for (const ev of ['pointerdown', 'wheel', 'click']) m.addEventListener(ev, e => { if (ev === 'click') closeCs(); e.stopPropagation(); });
    const TIP = { reveal: 'What the script view shows', 'sv-wave': 'How the sound looks', 'ai-view-bar': 'What the AI view shows', 'pl-mark': 'What steamyhelper shows' };
    for (const id of ['reveal', 'sv-wave', 'ai-view-bar', 'pl-mark']) {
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
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#pb-menu, .pb-more, #pl-timer, .cpop')) pbMenuClose(); });
    addEventListener('resize', pbMenuClose);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !m.classList.contains('hidden')) { pbMenuClose(); e.stopPropagation(); } }, true);
}
function pbMenuClose() { const m = $('#pb-menu'); if (m) m.classList.add('hidden'); $$('.pb-more.open').forEach(x => x.classList.remove('open')); pbMenuFor = null; }
function pbMenuToggle(id, keepOpen) {
    const m = $('#pb-menu'); if (!m || !$('#' + id)?.offsetParent) return;
    if (pbMenuFor === id && !m.classList.contains('hidden') && !keepOpen) { pbMenuClose(); return; }
    $('#sv-menu')?.classList.add('hidden');
    pbMenuFor = id; m.classList.remove('hidden'); pbMenuRender();
    $$('.pb-more').forEach(x => x.classList.toggle('open', x.dataset.for === id));
}
function pbMenuPlace() {
    const m = $('#pb-menu'), a = $('#' + pbMenuFor)?.closest('.pb-split'); if (!m || !a) return;
    const r = a.getBoundingClientRect(), mw = m.offsetWidth || 300;
    m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px';
    m.style.bottom = (innerHeight - r.top + 6) + 'px'; m.style.maxHeight = Math.max(160, r.top - 14) + 'px';
}
function pbMenuRender() {
    const m = $('#pb-menu'); if (!m || m.classList.contains('hidden')) return;
    if (pbMenuFor === 'reveal') svLMenu(m, true);
    else if (pbMenuFor === 'sv-wave') sndMenu(m);
    else if (pbMenuFor === 'ai-view-bar') aiMenu(m);
    else if (pbMenuFor === 'pl-timer') timerMenu(m);
    else if (pbMenuFor === 'pl-mark') helperMenu(m);
    m.classList.toggle('hp-menu', pbMenuFor === 'pl-mark');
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
    // no script (yet): no script view, no heatmap – they come back as soon as there is one (0.25.6)
    $('#player')?.classList.toggle('noscript', !cur?.script?.points?.length);
    autoFunSide();
    if (!cur) return;
    $('#sc-name').textContent = cur.info.name || 'Video';
    const st = $('#sc-state');
    if (cur.script && cur.auto) {
        st.innerHTML = `<span class="ok-t">●</span> steamyscript ${cur.autoKind && cur.autoKind !== 'any' ? KIND_FOR[cur.autoKind] : '(from the audio)'} · ${cur.script.actions} moves`;
        st.title = '';
    } else if (cur.script) {
        const m = cur.script.meta || {}, bits = [m.creator ? `by <b>${esc(m.creator)}</b>` : '', (m.performers || []).length ? esc(m.performers.slice(0, 4).join(', ')) : '', (m.tags || []).length ? esc(m.tags.slice(0, 6).join(' · ')) : ''].filter(Boolean);
        // (1.4.4) a script made for vibrators says so; the funscript's own words – who made it, who's in it, its tags – under it
        st.innerHTML = `<span class="ok-t">●</span> ${cur.script.vib ? 'Funscript for vibrators (.vib)' : 'Funscript'} ${cur.info.script_source === 'dropped' ? 'dropped in' : 'found'} · ${cur.script.actions} moves`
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
    if (m.ver) ver.innerHTML = `Made with steamytoy <b>${esc(verWord(m.ver))}</b>${m.made ? ` · ${esc(new Date(m.made + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}` : ''}${m.first ? `<br>First made with ${esc(m.first)}, changed later` : ''}`;
    const both = !!cur.realPath && (cur.autoVersions || []).length > 0;
    $('#sc-choice').classList.add('hidden');   // (1.3.18: the quick swap above the sidebar does this now)
    renderSwap();
    { const sb = $('#sc-choice [data-c="steamy"]'); if (sb) sb.textContent = isPro() ? 'steamyproscript' : 'steamyscript'; }
    $$('#sc-choice [data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === (cur.choice || '')));
    $('#sc-also').classList.toggle('hidden', !cur.realPath || both || !!cur.auto);
    // a funscript with long silent parts: fill them from the music (or take that back)
    const fun = !!cur.realPath && !cur.auto && !!cur.script;
    const n = fun ? silentParts(cur.realPoints || cur.script.points).length : 0;
    $('#sc-fill').classList.toggle('hidden', !fun || (!n && !cur.filled));
    $('#sc-fill-t').textContent = cur.filled ? `Undo the filled parts (${cur.filled.length})` : `Fill ${n} silent part${n === 1 ? '' : 's'} with the music`;
    if (fun && cur.filled) st.innerHTML += ` · <span class="ok-t">${cur.filled.length} silent part${cur.filled.length === 1 ? '' : 's'} filled from the music</span>`;
    $('#sc-vib').classList.toggle('hidden', !fun || cur.script.vib || String(cur.info.key).startsWith('eagle:') || cur.info.script_source === 'dropped' || !cur.info.video_path);
    requestAnimationFrame(drawHeat);
}
/** 1.8.0 (Road No36: "from funscript for vibration to funscript for stroke or vice versa. for example if a script was originally
 *  made only for strokers or so") – the stroke way round: a funscript made for strokers, saved as Clip.vib.funscript, with the
 *  vibration steamytoy makes from it ("Vibration follows"). steamytoy and other players load that one for vibrators. */
function vibPoints(pts, follow) {
    const lv = vibeLevels(pts, pts[0][0], pts[pts.length - 1][0] + 200, 2, { follow, speed_fit: true, smoothing: .5, curve: 'linear', strength: 1, skip_holds: true, hold_secs: 3 });
    const q = lv.map(([t, v]) => [t, v * 100]), keep = new Uint8Array(q.length); if (q.length < 2) return [];
    // only the points it needs: the line may be 2 % off at most
    keep[0] = keep[q.length - 1] = 1; const todo = []; const CH = 500;
    for (let a = 0; a < q.length - 1; a += CH) { const b = Math.min(q.length - 1, a + CH); keep[b] = 1; todo.push([a, b]); }
    while (todo.length) {
        const [a, b] = todo.pop(); let best = 2, at = -1;
        for (let i = a + 1; i < b; i++) { const d = Math.abs(q[i][1] - (q[a][1] + (q[b][1] - q[a][1]) * (i - a) / (b - a))); if (d > best) { best = d; at = i; } }
        if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    const out = q.filter((_, i) => keep[i]).map(([t, v]) => [Math.max(0, Math.round(t)), Math.round(clamp(v, 0, 100))]);
    return out.filter((x, i) => !(i && i < out.length - 1 && out[i - 1][1] === x[1] && out[i + 1][1] === x[1]));   // (a level stretch: its two ends)
}
function vibAsk() {
    const c = cur; if (!c?.script || c.auto) return;
    const box = $('#vibsave'), pts = c.realPoints || c.script.points, cv = $('#vs-pic'); let follow = 'speed', made = [];
    const draw = () => {
        $$('#vs-follow [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === follow));
        made = vibPoints(pts, follow);
        const dpr = devicePixelRatio || 1, W = cv.width = cv.clientWidth * dpr, H = cv.height = cv.clientHeight * dpr, g = cv.getContext('2d');
        // the busiest 12 seconds: above the script, under it the vibration
        let a = pts[0][0], most = 0; for (let i = 0, j = 0; i < pts.length; i++) { while (pts[i][0] - pts[j][0] > 12000) j++; if (i - j > most) { most = i - j; a = pts[j][0]; } }
        const X = t => (t - a) / 12000 * W, mid = H / 2, line = (l, y0, h, col, fill) => {
            g.beginPath(); let f = 1; for (const [t, v] of l) { const x = X(t), y = y0 + h - v / 100 * h; f ? g.moveTo(x, y) : g.lineTo(x, y); f = 0; }
            if (fill) { g.lineTo(X(l[l.length - 1][0]), y0 + h); g.lineTo(X(l[0][0]), y0 + h); g.closePath(); g.fillStyle = col; g.fill(); } else { g.strokeStyle = col; g.lineWidth = 1.5 * dpr; g.stroke(); }
        };
        line(pts, 6 * dpr, mid - 14 * dpr, 'rgba(255,255,255,.7)'); if (made.length) line(made, mid + 6 * dpr, mid - 12 * dpr, '#ff3df2', true);
    };
    box.classList.add('on'); draw();
    $$('#vs-follow [data-v]').forEach(b => b.onclick = () => { follow = b.dataset.v; draw(); });
    const close = () => { box.classList.remove('on'); document.removeEventListener('keydown', keys, true); };
    const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
    document.addEventListener('keydown', keys, true);
    $('#vs-no').onclick = close;
    $('#vs-go').onclick = async () => {
        $('#vs-go').disabled = true;
        try {
            const path = await invoke('vib_save', { videoPath: c.info.video_path, actions: made });
            close();
            if (cur === c && toyKind() === 'vibrate') { c.realPath = path; await chooseScript('', { force: true, quiet: true }); }
            toast(`Saved as ${czName(path.split(/[\\/]/).pop())}. Vibrators play it from now on, strokers keep the funscript.`, 6000);
            loadLibrary().catch(() => {});
        } catch (e) { toast(String(e?.message || e), 6000); }
        $('#vs-go').disabled = false;
    };
}
/** 1.3.18 – the quick swap above the sidebar: what this video has (funscript · steamyscript · steamyproscript), what plays */
// (1.4.10, user: "the buttons to select what script is played above the sidebar are also missing"): it showed only with
// two scripts made – now as soon as there's a steamyscript; the kind that isn't made yet says so and leads to its tab
function renderSwap() {
    const el = $('#qswap'); if (!el) return;
    const alts = cur?.alts || [], made = alts.includes('classic') || alts.includes('pro');
    const offer = q => q === 'classic' || (q === 'pro' && !proHidden());
    const show = !!cur && !auFlow && (alts.length > 1 || made);
    el.classList.toggle('hidden', !show);
    if (!show) return;
    $$('#qswap [data-q]').forEach(b => {
        const q = b.dataset.q, have = alts.includes(q), miss = !have && made && offer(q);
        b.classList.toggle('hidden', !have && !miss); b.classList.toggle('miss', miss); b.classList.toggle('on', have && q === cur.playing);
        const word = q === 'fun' ? 'Funscript' : q === 'classic' ? 'steamyscript' : 'steamy<b>pro</b>script';
        b.innerHTML = miss ? `${word}<i> · make</i>` : word;
        if (miss) b.dataset.tip = `Not made for this video yet. Opens the ${q === 'pro' ? 'Pro' : 'Classic'} tab, where you can make it.`; else delete b.dataset.tip;
    });
}
function bindSwap() {
    $$('#qswap [data-q]').forEach(b => {
        b.onclick = () => {
            if (!cur) return;
            if (b.classList.contains('miss')) {   // not made yet: its tab, with its Make button in view
                setGenMode(b.dataset.q === 'pro' ? 'pro' : 'classic');
                requestAnimationFrame(() => { const m = $('#au-make'); if (m && !$('#au-ask').classList.contains('hidden')) { m.scrollIntoView({ block: 'center', behavior: 'smooth' }); m.classList.add('pulse'); setTimeout(() => m.classList.remove('pulse'), 1600); } });
                return;
            }
            if (b.dataset.q === cur.playing) return;
            chooseScript(b.dataset.q === 'fun' ? '' : b.dataset.q).then(renderSwap);
        };
    });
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
    const kind = wantedKind();
    const params = { ...autoDefaults(kind), shape: 'rhythm', toy: kind };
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
            r = await ask();
        }
        if (cur !== c) return;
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
        c.choice = choice; c.script = r.script; c.error = null; c.playing = r.playing; c.alts = r.alts || c.alts;
        c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
        c.autoPath = choice ? r.script.path : null;
        c.autoKind = r.auto_kind || ''; c.autoVersions = r.auto_versions || c.autoVersions;
        c.bandDb = savedBands(r.auto); c.dirty = false; c.autoMap = null; c.autoNote = ''; c.filled = null; c.realPoints = null;
        auStatus(''); renderAuto(); renderScriptInfo(); sync();
        if (choice) { loadSongMap(c); const sec = $('#fsec-auto'); if (sec && !sec.open) { sec._quiet = true; sec.open = true; } }
        // the sidebar follows: a steamyproscript opens Pro, a Classic steamyscript Classic
        if (r.playing === 'pro') syncGenMode({ auto: r.auto }); else if (r.playing === 'classic' && genMode === 'pro') setGenMode('classic', true);
        if (!quiet) toast(`Plays the ${r.playing === 'pro' ? 'steamyproscript' : r.playing === 'classic' ? 'steamyscript' : 'funscript'} – kept for this video`);
    } catch (e) { fail(e); }
}
let fineToy = '';
function renderFunToy() {
    if (!S) return;
    if (toy?.state === 'connected' && toyName() !== fineToy) {
        fineToy = toyName();
        if (cur) {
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
    $('#ft-shaped').classList.toggle('hidden', !(funScript() && !pure));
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
    setRange($('#ft-con'), Math.round((p.contrast || 0) * 100)); $('#ft-con-v').textContent = (p.contrast || 0) < .03 ? 'off' : `${Math.round(p.contrast * 100)} %`;
    setRange($('#ft-quiet'), Math.round((p.quiet_below || 0) * 100)); $('#ft-quiet-v').textContent = p.quiet_below > 0 ? `${Math.round(p.quiet_below * 100)} % of the line` : 'off';
    setRange($('#ft-smo'), Math.round(p.smoothing * 100)); $('#ft-smo-v').textContent = p.smoothing < .05 ? 'off' : p.smoothing < .35 ? 'light' : p.smoothing < .65 ? 'medium' : 'strong';
    $$('#ft-curve button').forEach(b => b.classList.toggle('on', b.dataset.v === p.curve));
    $$('#ft-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === (p.stroke_shape || 'straight')));
    $('#ft-inv').classList.toggle('s-on', !!p.invert);
    $$('#ft-follow button').forEach(b => b.classList.toggle('on', b.dataset.v === (p.follow || 'line')));
    $('#ft-fit').classList.toggle('hidden', p.follow !== 'speed' && p.follow !== 'both'); $('#ft-fit').classList.toggle('s-on', p.speed_fit !== false);
    $('#ft-skip').classList.toggle('s-on', p.skip_holds !== false);
    $('#ft-skip').classList.toggle('hidden', vibScript()); $('#ft-hold-f').classList.toggle('hidden', p.skip_holds === false || vibScript());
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
const funPure = () => funScript() && !funShaped().has(cur.info.key);
const NEUTRAL_FEEL = { strength: 1, curve: 'linear', smoothing: 0, quiet_below: 0, contrast: 0, stroke_shape: 'straight', fill_range: false, base_level: 0, pulse: 0 };
/** 1.8.0 – a funscript made for vibrators (Clip.vib.funscript): a level stretch is a steady vibration, not a pause, so
 *  "Skip long holds" doesn't count for it (it went quiet in the middle of a long 100 %) */
const vibScript = () => funScript() && !!cur.script.vib;
const engineParams = () => { const p = funPure() ? { ...cur.settings, ...NEUTRAL_FEEL } : cur.settings; return vibScript() ? { ...p, skip_holds: false } : p; };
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
    else await autogenFirst();
    renderFine(); sendParams(true);
}
let paramT;
function pushParams() {
    if (!cur) return;
    if (toyName() && !resetFeel()) { tset().fine = { ...cur.settings, offset_ms: 0 }; save(); }   // (1.4.6: kept for the toy only when asked)
    renderFine();
    clearTimeout(paramT);
    paramT = setTimeout(() => sendParams(true), 120);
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
    let best = 0, bestN = -1;
    for (let o = -800; o <= 800; o += 5) { const n = score(o); if (n > bestN || (n === bestN && Math.abs(o) < Math.abs(best))) { bestN = n; best = o; } }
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
    8: () => toggleMarker(), 9: () => { invoke('stop_all'); const v = video(); if (!v.paused) v.pause(); toast('Stopped – everything off'); },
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
    const onPlayer = $('#v-fun').classList.contains('on') || $('#v-edit')?.classList.contains('on') || $('#v-k4')?.classList.contains('on');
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
    const playing = !v.paused && !v.ended && (v.readyState >= 3 || atLoop);
    invoke('player_sync', { playing, ms: v.currentTime * 1000, rate: v.playbackRate, loopMs: v.loop && isFinite(v.duration) ? v.duration * 1000 : 0, edit: $('#v-edit').classList.contains('on') })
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
    ['play', 'playing', 'pause', 'seeked', 'ratechange', 'ended', 'waiting'].forEach(ev => v.addEventListener(ev, sync));
    v.addEventListener('play', () => { $('#pl-play').innerHTML = icon('i-pause'); clearInterval(syncIv); syncIv = setInterval(sync, 1000); });
    // a video with a script drives the toy – sound mode (steamyvibe) stops, so it can't get in between
    v.addEventListener('play', () => { if (audioOn && cur?.script) { invoke('audio_stop'); toast('Sound mode is off – the script drives the toy now'); } });
    v.addEventListener('pause', () => { $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); });
    v.addEventListener('ended', () => { $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); if (!v.loop && queue.length) setTimeout(() => { if (Date.now() - timerUpAt > 3000) playNextInQueue(); }, 600); });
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
                if (wasPlaying) playOn().catch(() => {});
            }, { once: true });
            v.src = src; v.load();
            toast('The video hiccupped – picked it up again where it was', 3500);
            return;
        }
        v.classList.add('hidden'); $('#stage-msg').classList.remove('hidden');
        $('#stage-msg').innerHTML = vOpened
            ? `<div class="drop"><div class="s-title-sm">The video stopped with an error</div><div class="muted">It played before, but kept failing (${esc(why)}). Open it again from the library – if it happens again, a very large video may be too much while a steamyscript is being tuned.</div></div>`
            : `<div class="drop"><div class="s-title-sm">This video can't be played</div><div class="muted">steamytoy plays mp4, m4v, webm and mov (H.264, VP9, AV1; HEVC if your PC supports it).${why ? ` Windows says: ${esc(why)}.` : ''}</div></div>`;
    });
    v.addEventListener('playing', () => { v.dataset.playing = '1'; });
    v.addEventListener('pause', () => { if (!v.dataset.retry) v.dataset.playing = '0'; });
    const abBack = () => { if (loopB != null && !v.seeking && v.currentTime >= loopB) v.currentTime = loopA; };
    v.addEventListener('timeupdate', abBack);
    let lastT = 0;
    v.addEventListener('timeupdate', () => { const t = v.currentTime; if (clipLater && t < lastT - .5 && loopB == null) clipTurn(); lastT = t; });
    v.addEventListener('pause', () => { if (!v.dataset.retry) clipTurn(); });
    // (1.14.0: looked at on every picture – timeupdate only comes 4 times a second, so the part ended up to 0.25 s late)
    const abTick = () => { abBack(); v.requestVideoFrameCallback(abTick); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(abTick);
    // single click = play/pause, double click = fullscreen (if switched on in Settings · Playback).
    // The single click waits a moment so a double click doesn't also pause and play again.
    let clickT = null;
    v.addEventListener('click', () => {
        if (S.playback.dblclick_fullscreen === false) { togglePlay(); return; }
        clearTimeout(clickT); clickT = setTimeout(togglePlay, 230);
    });
    v.addEventListener('dblclick', () => {
        clearTimeout(clickT);
        if (S.playback.dblclick_fullscreen !== false) toggleFs();
    });
    const pauseMark = () => $('#bigpause').classList.toggle('hidden', !v.src || !v.paused || v.classList.contains('hidden') || v.readyState < 1);
    ['play', 'pause', 'ended', 'loadedmetadata', 'emptied', 'error'].forEach(ev => v.addEventListener(ev, pauseMark));
    $('#bigpause').onclick = togglePlay;
    $('#pl-play').onclick = togglePlay;
    $('#pl-start').onclick = toStart;
    $('#pl-back').onclick = () => seekBy(-5);
    $('#pl-fwd').onclick = () => seekBy(5);
    $('#pl-rate').onclick = () => { const i = RATES.indexOf(v.playbackRate); v.playbackRate = RATES[(i + 1) % RATES.length]; $('#pl-rate').textContent = v.playbackRate.toFixed(v.playbackRate % 1 ? 2 : 1).replace(/0$/, '') + '×'; };
    $('#pl-loop').onclick = toggleLoop;
    $('#pl-timer').onclick = e => { e.stopPropagation(); pbMenuToggle('pl-timer'); };
    $('#stage-timer-more').onclick = e => { e.stopPropagation(); timerMore(5); };
    setInterval(timerDraw, 500);
    $('#pl-repeat').onclick = toggleRepeat;
    $$('#sc-choice [data-c]').forEach(b => b.onclick = () => chooseScript(b.dataset.c));
    bindLq();
    $('#pl-next').onclick = e => jumpPart(e.shiftKey ? -1 : 1);
    $('#stage-skip-go').onclick = skipGapNow;
    $('#stage-skip-no').onclick = () => { if (gapSkip) gapDismissed = gapSkip.prev; gapSkip = null; $('#stage-skip').classList.add('hidden'); };
    $('#au-edge').onclick = e => { e.preventDefault(); if (!cur?.auto) return; cur.auto = { ...cur.auto, edge: !cur.auto.edge }; autoTune(); };
    $('#sc-vib').onclick = vibAsk;
    $('#sc-fill').onclick = () => { if (cur?.filled) unfillGaps(); else fillGaps(); };
    $('#sc-also').onclick = () => { if (cur && cur.realPath && !cur.auto) { autogenFirst(); } };
    $('#stage-busy-x').onclick = e => { e.stopPropagation(); cancelMake(); };   // (1.3.0)
    $('#au-make').onclick = () => {
        if (!cur || auFlow || !((!cur.script && !cur.auto) || otherMaker())) return;
        if (!isPro()) toast('♪ steamyscripts work best with PMVs and other music videos – the script follows the beat');
        autogenFirst();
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
    $('#reveal').onclick = () => setReveal(!S.playback.show_script, true);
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
    bindPure('#ft-quiet', x => cur.settings.quiet_below = x / 100);
    bindPure('#ft-con', x => cur.settings.contrast = x / 100);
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
    $('#ft-skip').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.skip_holds = cur.settings.skip_holds === false; pushParams(); };
    $('#ft-fit').onclick = e => { e.preventDefault(); if (!cur) return; cur.settings.speed_fit = cur.settings.speed_fit === false; pushParams(); };
    bindF('#ft-hold', x => cur.settings.hold_secs = x);
    $('#ft-reset').onclick = () => {
        if (!cur) return;
        cur.settings = { ...FACTORY_FINE, offset_ms: cur.settings.offset_ms };
        pushParams(); msg(`Toy feel reset for ${shortName(toyName()) || 'this toy'}`);
    };
    document.addEventListener('keydown', onKey);
    requestAnimationFrame(playerFrame);
    window.addEventListener('resize', () => requestAnimationFrame(drawHeat));
}
function togglePlay() { const v = video(); if (!v.src || waitCancel() || (v.paused && playNo())) return; v.paused || v.ended ? v.play() : v.pause(); }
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
    invoke('win_fullscreen', { on: fs }).catch(() => {});
    requestAnimationFrame(drawHeat);
}
function setReveal(on, persist) {
    if (persist) { S.playback.show_script = on; save(); renderSwitches(); }
    $('#player').classList.toggle('reveal', on);
    const b = $('#reveal'); b.classList.toggle('on', on);
    b.innerHTML = `${icon(on ? 'i-eye' : 'i-eyeoff')}<span>${on ? 'Script shown' : 'Script hidden'}</span>`;
    requestAnimationFrame(drawHeat);
}
// ------------------------------------------------------------------ close call, jump to the next drop, skip silent parts
let calmTimer = null, calmEnd = 0, calmHoldEnd = 0;
/** Close call: the toy calms down, then comes back in (again while calm: back in now). */
async function closeCall() {
    if (!cur?.script) { msg('Close call works while a script plays'); return; }
    const hold = S.playback.calm_secs ?? 15, ramp = S.playback.calm_ramp ?? 8;
    const again = Date.now() < calmHoldEnd;
    const left = await invoke('player_calm', { hold, ramp });
    const now = Date.now();
    calmEnd = now + left * 1000;
    calmHoldEnd = again ? now : now + hold * 1000;
    clearInterval(calmTimer);
    const tick = () => {
        const t = Date.now(), b = $('#stage-calm'), btn = $('#pl-calm');
        if (t >= calmEnd) { clearInterval(calmTimer); b.classList.add('hidden'); btn.classList.remove('on'); $('#pl-calm-t').textContent = 'Close call'; return; }
        b.classList.remove('hidden'); btn.classList.add('on');
        const holding = t < calmHoldEnd;
        $('#stage-calm-t').textContent = holding ? `Close call – calm · back in ${Math.ceil((calmHoldEnd - t) / 1000)} s` : 'Coming back in…';
        $('#pl-calm-t').textContent = holding ? `Calm ${Math.ceil((calmHoldEnd - t) / 1000)} s` : 'Coming back';
    };
    tick(); calmTimer = setInterval(tick, 250);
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
let gapSkip = null, gapDismissed = -1;
function gapSkipTick() {
    const box = $('#stage-skip');
    if (!S?.playback.skip_gaps || !cur?.script?.points?.length || video().paused) { if (!box.classList.contains('hidden')) box.classList.add('hidden'); gapSkip = null; return; }
    const pts = cur.script.points, ms = video().currentTime * 1000 - (cur.settings?.offset_ms || 0), min = (S.playback.gap_secs ?? 12) * 1000;
    // the gap we're in: from the last action before now to the next one after it
    let i = pts.findIndex(p => p[0] > ms);
    const next = i < 0 ? null : pts[i][0], prev = i > 0 ? pts[i - 1][0] : (i === 0 ? 0 : pts[pts.length - 1][0]);
    const gapLen = (next ?? (video().duration * 1000)) - prev;
    if (next == null || gapLen < min || (vibScript() && i > 0 && pts[i - 1][1] > 3) || next - ms < 4000 || prev === gapDismissed) { box.classList.add('hidden'); gapSkip = null; return; }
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
    const say = e => { if (!v.duration) return; const p = at(e), w = el.clientWidth; tip.textContent = fmt(p * v.duration); tip.style.left = clamp(p * w, 22, w - 22) + 'px'; el.classList.add('tip'); };
    el.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !v.duration) return;
        e.preventDefault(); el.setPointerCapture(e.pointerId);
        drag = { playing: !v.paused && !v.ended }; if (drag.playing) v.pause();
        v.currentTime = at(e) * v.duration; say(e);
    });
    el.addEventListener('pointermove', e => { say(e); if (drag) v.currentTime = at(e) * v.duration; });
    const end = () => { if (!drag) return; const d = drag; drag = null; if (d.playing) v.play().catch(() => {}); if (!el.matches(':hover')) el.classList.remove('tip'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { if (!drag) el.classList.remove('tip'); });
}
function skipGapNow() {
    if (!gapSkip) return;
    const v = video();
    v.currentTime = Math.max(0, (gapSkip.next + (cur.settings?.offset_ms || 0)) / 1000 - 1.5);
    msg('Skipped a part without action');
    gapDismissed = gapSkip.prev; gapSkip = null; $('#stage-skip').classList.add('hidden');
}
function drawHeat() {
    $('#player')?.classList.toggle('noscript', !cur?.script?.points?.length);
    const c = $('#heat');
    if (!c.offsetParent || !cur?.script) { if (c.width) c.getContext('2d').clearRect(0, 0, c.width, c.height); return; }
    const dpr = devicePixelRatio || 1, w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    c.width = w; c.height = h;
    const g = c.getContext('2d'), pts = cur.script.points;
    const total = Math.max((video().duration || 0) * 1000, cur.script.duration_ms, 1);
    const stops = [[42, 39, 48], [155, 59, 255], [255, 61, 242], [255, 255, 255]];
    const col = t => { t = clamp(t, 0, .999) * (stops.length - 1); const i = Math.floor(t), f = t - i, a = stops[i], b = stops[i + 1]; return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * f)).join(',')})`; };
    const cols = Math.min(w, 600), speeds = new Float32Array(cols);
    for (let i = 0; i + 1 < pts.length; i++) {
        const [t0, p0] = pts[i], [t1, p1] = pts[i + 1], dt = Math.max(t1 - t0, 1);
        const sp = dt > 4000 ? 0 : Math.abs(p1 - p0) / dt * 1000;
        const a = Math.floor(t0 / total * cols), b = Math.min(cols - 1, Math.floor(t1 / total * cols));
        for (let k = a; k <= b; k++) speeds[k] = Math.max(speeds[k], sp);
    }
    const cw = w / cols;
    // 1.2.0, steamygen Pro: the strip in the colour of who leads there – pink the music, amber the bodies (user: "we
    // should color this bar line the right colors for when it uses what")
    const leads = $('#v-fun').dataset.kind === 'gen' && cur.auto?.engine === 'gen' ? cur.autoMap?.leads : null;
    const BODY = [[42, 39, 48], [140, 82, 18], [255, 181, 71], [255, 244, 222]];
    const colW = (t, wb) => { t = clamp(t, 0, .999) * 3; const i = Math.floor(t), f = t - i;
        const mixS = j => stops[j].map((x, q) => x + (BODY[j][q] - x) * wb);
        const a = mixS(i), b = mixS(i + 1); return `rgb(${a.map((x, q) => Math.round(x + (b[q] - x) * f)).join(',')})`; };
    for (let k = 0; k < cols; k++) {
        let wb = 0;
        if (leads?.length) { const t = (k + .5) / cols * total, l = leads.find(x => t >= x[0] && t < x[1]); if (l) wb = leadMix(l).w; }
        g.fillStyle = leads?.length ? colW(speeds[k] / 500, wb) : col(speeds[k] / 500); g.fillRect(Math.floor(k * cw), 0, Math.ceil(cw), h);
    }
}
