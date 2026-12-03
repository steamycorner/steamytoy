'use strict';
/* steamytoy – interface. Talks to the Rust side through Tauri; in a normal browser it runs
   with demo data (for layout checks only).
   This file: what every tab uses – small helpers, the window (menus, dropdowns, colours, tooltips, keys), boot().
   Every tab has its own file (1.6.0). They're loaded in the order at the end of index.html and share everything. */

const T = window.__TAURI__;
const $ = s => document.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const invoke = T ? (c, a) => T.core.invoke(c, a) : (c, a) => Mock.invoke(c, a);
const listen = T ? (e, f) => T.event.listen(e, ev => f(ev.payload)) : (e, f) => Mock.on(e, f);
const fileSrc = p => (T && p ? T.core.convertFileSrc(p) : '');

let S = null;          // settings (same shape as Rust Settings)
let toy = null;        // ToyStatus
let vibeRunning = null;
let audioOn = false, audioDev = '';   // sound mode: listening right now? which device
let lib = [];
let libSummary = null;
let cur = null;        // opened video { info, script, settings }
let dataDir = '';
let version = '', portable = false;

// ------------------------------------------------------------------ helpers
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = Math.floor(sec % 60);
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function clock(ts) { return ts ? new Date(ts * 1000).toTimeString().slice(0, 5) : '–'; }
function when(ts) {
    if (!ts) return 'never';
    const d = new Date(ts * 1000), now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    const t = d.toTimeString().slice(0, 5);
    return diff === 0 ? `Today, ${t}` : diff === 1 ? `Yesterday, ${t}` : `${d.toLocaleDateString()}`;
}
function ago(ts) {
    if (!ts) return 'never';
    const s = Date.now() / 1000 - ts;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} d ago`;
}
let toastT;
function toast(msg, ms = 3200) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms);
}
const fail = e => toast(String(e?.message || e), 5000);
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(() => invoke('save_settings', { settings: S }).catch(fail), 150); }
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setP(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }
function setRange(el, v) { el.value = v; const p = (v - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
function icon(id) { return `<svg class="i"><use href="#${id}"/></svg>`; }
/** A bar (or a choice) that's partly or wholly locked: the locked part is marked in amber and a line under it says
 *  why – lock = { lo, hi } in the bar's own units (locked below lo / above hi), { all: true } for all of it, plus
 *  why (text) and settings (adds a link to Settings → Toys). null = nothing locked. */
function setLock(el, lock) {
    if (!el) return;
    if (el.type === 'range') {
        const min = +el.min, max = +el.max, pct = v => ((clamp(v, min, max) - min) / (max - min) * 100) + '%';
        el.style.setProperty('--lock-lo', lock?.lo != null ? pct(lock.lo) : '0%');
        el.style.setProperty('--lock-hi', lock?.hi != null ? pct(lock.hi) : '100%');
    }
    el.classList.toggle('locked-all', !!lock?.all);
    let w = el.nextElementSibling?.classList.contains('lockwhy') ? el.nextElementSibling : null;
    if (!lock?.why) { w?.remove(); return; }
    if (!w) { w = document.createElement('div'); w.className = 'lockwhy'; el.after(w); }
    const html = `🔒 ${lock.why}${lock.settings ? ' – <a data-lockset>Settings → Toys</a>' : ''}`;
    if (w.innerHTML !== html) {
        w.innerHTML = html;
        w.querySelector('[data-lockset]')?.addEventListener('click', () => { openSettings(); $('#snav button[data-p="toys"]')?.click(); });
    }
}
const isVideo = p => /\.(mp4|m4v|webm|mov)$/i.test(p);
const fmtMs = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} ms`;

// ------------------------------------------------------------------ an app, not a web page
// The window is drawn by Microsoft Edge (WebView2). Its browser features are off in the backend (autofill, menus,
// browser keys, zoom …); here the rest: mouse back / forward buttons, middle-click autoscroll, dragging pictures out,
// and steamytoy's own dropdowns and colour picker instead of the ones Edge draws.
function appLike() {
    for (const ev of ['mousedown', 'mouseup', 'auxclick']) {
        window.addEventListener(ev, e => {
            if (e.button === 3 || e.button === 4) { e.preventDefault(); e.stopPropagation(); }   // back / forward
            else if (ev === 'mousedown' && e.button === 1) e.preventDefault();                      // autoscroll
        }, true);
    }
    document.addEventListener('dragstart', e => { if (e.target?.tagName === 'IMG' || e.target?.tagName === 'A') e.preventDefault(); }, true);
    smoothSeek($('#video'));
    // 1.4.6 (user: "when a script is being generated, the clip in gen, edit, and 4k should not be able to be played. Only after
    // it finished the script") – the one player refuses to play while this video's script is made (steamygen's Make, or
    // steamylib's queue working on this very video); it plays again once it's ready
    // (1.5.5: playNo says it before anything starts; this one catches every other way to play – and the player's own listeners don't hear of it)
    $('#video').addEventListener('play', e => { if (!makingNow()) return; e.stopImmediatePropagation(); e.target.pause(); playNo(); });
    // Alt pressed and let go on its own opens Windows' window menu (Restore / Move / Size …) in a window without a
    // normal title bar – steamyedit uses Alt (Alt + wheel), so it popped up there. A lone Alt is ours; Alt+F4 still works.
    for (const ev of ['keydown', 'keyup']) window.addEventListener(ev, e => { if (e.key === 'Alt') e.preventDefault(); }, true);
    $$('select.s-select').forEach(enhanceSelect);
    $$('input.cpick').forEach(enhanceColour);
    // dropdowns made later (e.g. the hotkey triggers) get the same
    new MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.matches?.('select.s-select')) enhanceSelect(n);
            n.querySelectorAll?.('select.s-select').forEach(enhanceSelect);
        }
    }).observe(document.body, { childList: true, subtree: true });
}
let csOpen = null;
function closeCs() { csOpen?.remove(); csOpen = null; }
document.addEventListener('mousedown', e => { if (csOpen && !csOpen.contains(e.target) && !e.target.closest?.('.cselect, .cswatch')) closeCs(); }, true);
document.addEventListener('keydown', e => { if (csOpen && e.key === 'Escape') { e.stopPropagation(); closeCs(); } }, true);
window.addEventListener('resize', closeCs);
/** A dropdown in the steamy look; the real <select> stays (hidden) – its value and 'change' work as before. */
function enhanceSelect(sel) {
    if (sel._cs) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = sel.className + ' cselect';
    if (sel.getAttribute('style')) btn.setAttribute('style', sel.getAttribute('style'));
    if (sel.offsetWidth) btn.style.minWidth = sel.offsetWidth + 'px';   // as wide as the list was (its longest entry)
    btn.innerHTML = '<span></span>';
    sel.after(btn);
    sel.classList.add('cs-real');
    sel._cs = btn;
    const render = () => {
        const o = sel.options[sel.selectedIndex];
        btn.firstChild.textContent = o ? o.textContent : '';
        btn.classList.toggle('hidden', sel.classList.contains('hidden'));
        btn.disabled = sel.disabled;
    };
    // the code sets .value / .selectedIndex and changes the options – the button follows
    for (const prop of ['value', 'selectedIndex']) {
        const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
        Object.defineProperty(sel, prop, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); render(); } });
    }
    new MutationObserver(render).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled'] });
    const pick = v => { if (sel.value === v) return; sel.value = v; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const open = () => {
        if (csOpen && csOpen._for === sel) { closeCs(); return; }
        closeCs();
        const list = document.createElement('div');
        list.className = 'cslist'; list._for = sel;
        [...sel.options].forEach(o => {
            const d = document.createElement('div');
            d.textContent = o.textContent;
            d.className = (o.value === sel.value ? 'on' : '') + (o.disabled ? ' off' : '');
            if (!o.disabled) d.onclick = () => { pick(o.value); closeCs(); btn.focus(); };
            list.appendChild(d);
        });
        document.body.appendChild(list);
        const r = btn.getBoundingClientRect(), h = list.offsetHeight;
        list.style.minWidth = r.width + 'px';
        list.style.left = Math.min(r.left, innerWidth - list.offsetWidth - 8) + 'px';
        list.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
        list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
        csOpen = list;
    };
    btn.onclick = open;
    btn.onkeydown = e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const opts = [...sel.options].filter(o => !o.disabled), i = opts.findIndex(o => o.value === sel.value);
            const n = opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
            if (n) pick(n.value);
            if (csOpen) { closeCs(); open(); }
        }
    };
    render();
}
const SWATCHES = ['#ff3df2', '#e03dff', '#c13bff', '#9b3bff', '#7b2cff', '#5b3dff', '#3d6bff', '#2ec8ff',
                  '#2ee6c8', '#2ee67a', '#c8f03d', '#ffd23d', '#ff9a3d', '#ff5a3d', '#ff3d6e', '#ffffff',
                  '#e6e2ee', '#b8b3c4', '#8f8b99', '#5e5a68', '#3a3742', '#ff7ae0', '#b88cff', '#000000'];
/** A colour field in the steamy look (a swatch and a palette) – the hidden input keeps the value and 'input' event. */
function enhanceColour(inp) {
    if (inp._cp) return;
    const sw = document.createElement('button');
    sw.type = 'button'; sw.className = 'cswatch';
    inp.after(sw); inp._cp = sw;
    const render = () => { sw.style.background = inp.value || '#ff3df2'; };
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(inp, 'value', { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); render(); } });
    const set = v => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
    sw.onclick = e => {
        e.preventDefault(); e.stopPropagation();
        if (csOpen && csOpen._for === inp) { closeCs(); return; }
        closeCs();
        const pop = document.createElement('div');
        pop.className = 'cpop'; pop._for = inp;
        pop.innerHTML = `<div class="grid">${SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="${c.toLowerCase() === (inp.value || '').toLowerCase() ? 'on' : ''}" aria-label="${c}"></button>`).join('')}</div>
            <div class="hex">Hex <input class="s-input" maxlength="7" value="${esc(inp.value || '')}"></div>`;
        pop.addEventListener('click', ev => ev.stopPropagation());
        pop.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { set(b.dataset.c); closeCs(); });
        const hex = pop.querySelector('.hex input');
        hex.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) set(hex.value.trim().toLowerCase()); });
        hex.addEventListener('keydown', ev => { if (ev.key === 'Enter') closeCs(); });
        document.body.appendChild(pop);
        const r = sw.getBoundingClientRect();
        pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
        pop.style.top = (r.bottom + pop.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - pop.offsetHeight - 4) : r.bottom + 4) + 'px';
        csOpen = pop;
    };
    render();
}
async function boot() {
    appLike();
    const b = await invoke('get_state');
    S = b.settings; toy = b.toy; vibeRunning = b.vibe; dataDir = b.data_dir; version = b.version;
    portable = !!b.portable;
    $('#brand-ver').textContent = version ? `${version} alpha${b.profile ? ' · NEW-USER TEST' : portable ? ' · Portable' : ''}` : ''; // empty in the browser demo (no real version)
    $('#brand-ver').title = portable ? 'The portable version – runs without installation. Your data is in %APPDATA%\steamytoy, like with the installer.' : '';
    if (b.profile) { $('#brand-ver').classList.add('test-profile'); $('#brand-ver').title = `A test profile – everything starts empty and stays in ${b.profile}. Your real steamytoy isn't touched.`; }
    setupB2();
    bindStatic();
    // older settings without stroke patterns: add the built-ins (the backend does the same)
    if (!S.patterns.some(isStrokePat)) Object.entries(STROKE_BUILTIN).forEach(([name, points]) => S.patterns.push({ name, step_ms: 0, looped: true, steps: [], builtin: true, kind: 'stroke', points }));
    S.vibe.stroke_pattern = S.vibe.stroke_pattern || 'Steady';
    renderToy(); renderSwitches(); renderVibe(); renderPatterns(); renderEditor(); renderTriggers(); renderStrokePatterns(); renderStrokeEditor();
    $('#pl-vol') && setRange($('#pl-vol'), Math.round((S.playback.volume ?? .7) * 100));
    // 0.25.0: the script view is open by default – switched on once for everyone (you can hide it again)
    if (!localStorage.getItem('st-sview-open')) { localStorage.setItem('st-sview-open', '1'); if (!S.playback.show_script) { S.playback.show_script = true; save(); } }
    setReveal(S.playback.show_script, false);
    applyKeyHints(); svApplySize();
    applyCensor();

    listen('toy', st => {
        // a toy just connected: take its entry (timing, limits, last connected) from steamytoy's settings –
        // never invent one here, or the next save would overwrite the real one
        const name = st?.toy?.name, fresh = name && st.state === 'connected' && toy?.toy?.name !== name;
        toy = st; renderToy();
        if (fresh) invoke('get_state').then(b => {
            const real = b?.settings?.toys?.[name];
            if (real) { S.toys[name] = { ...real, ...(S.toys[name]?.fine ? { fine: { ...real.fine, ...S.toys[name].fine } } : {}) }; renderToy(); }
            if (S.toys[name] && !S.toys[name].setup_done) afterModals(() => { if (S.toys[name] && !S.toys[name].setup_done && !tsu) openToySetup(name); });
        }).catch(() => {});
    });
    listen('vibe', v => { vibeRunning = v; pvwT0 = performance.now(); renderVibeState(); });
    listen('audio-state', v => { audioOn = !!v.running; if (v.device) audioDev = v.device; renderVibeState(); renderSound(); });
    listen('audio-level', onAudioLevel);
    listen('output', o => pushMeter(o.v));
    listen('intensity', v => { S.vibe.intensity = v; renderVibe(); });
    listen('stopped', () => $('#video').pause());   // (always: a video that waits for the AI view is paused already – Stop ends the waiting)
    // the engine asks when it hasn't heard from the window for 2 s (a minimised window's timers are slow) – no answer for
    // 5 s and it stops the toy (1.4.14)
    listen('alive', () => { invoke('window_alive'); if (!$('#video').paused) sync(); });
    // … which happened: the window hung, or the PC slept. Pause, and tell the engine it's paused – it waits for that
    listen('halted', () => {
        $('#video').pause();
        sync();
        if (Date.now() - haltedAt > 5000) toast('steamytoy hung for a moment or the PC slept, so the toy was stopped. Start it again when you’re ready.', 9000);
        haltedAt = Date.now();
        msg('The toy was stopped');
    });
    listen('timer-up', timerUp);   // (the engine stops the toy and the video: 'stopped')
    // the toy is gone: pause the video at once (the backend already stopped all output)
    listen('toy-lost', () => {
        const v = $('#video'), ran = !v.paused;
        v.pause(); if (ran) msg('Paused – the toy disconnected');
    });
    listen('key-captured', combo => onCaptured(combo));
    listen('dropped', paths => onDropped(paths));
    listen('library-busy', busy => libBusy(busy));
    listen('library-progress', p => { $('#lib-sync-t').textContent = p.found ? `${p.what} · ${p.found.toLocaleString()} videos found so far` : p.what; });
    if (T) T.event.listen('log://log', ev => onEngineLog(ev.payload));
    if (T) {
        T.event.listen('tauri://drag-enter', () => { $('#player').classList.add('dropping'); });
        T.event.listen('tauri://drag-leave', () => { $('#player').classList.remove('dropping'); $('#lq')?.classList.remove('drop-on'); });
        T.event.listen('tauri://drag-drop', () => $('#player').classList.remove('dropping'));
    }
    bindPrivacy();
    if ((S.welcome || 0) < WELCOME_VERSION) showWelcome();
    // extras: none of them may stop steamytoy from starting
    try { if ((S.library?.script_setup || 0) < 1) afterModals(openSSetup); } catch (e) { console.warn('script setup', e); }
    try { maybeWhatsNew(); } catch (e) { console.warn('whats-new', e); }
    listen('update', i => { updInfo = i; renderUpdate(); });
    invoke('update_info').then(i => { updInfo = i; renderUpdate(); }).catch(() => {});
    await loadLibrary();
    // browser preview only (demo data): ?shot=connect|vibe|sound|fun|privacy|about|welcome opens that screen, for README screenshots
    if (!T) {
        const shot = new URLSearchParams(location.search).get('shot');
        if (shot && shot !== 'welcome') {
            $('#welcome').classList.remove('on');
            const view = shot === 'sound' ? 'vibe' : ['lib', 'fun'].includes(shot) ? shot : 'vibe';
            $(`.tab[data-view="${view}"]`)?.click();
            if (shot === 'sound') $('#vb-mode [data-v="sound"], #vb-mode button:last-child')?.click();
            if (shot === 'privacy' || shot === 'about') { openSettings(); $(`#snav button[data-p="${shot}"]`).click(); }
        }
    }
    // quick background check of the library folders a moment after start
    setTimeout(() => resync(true), 2500);
}
// ------------------------------------------------------------------ title bar, tabs, generic switches
function bindStatic() {
    $('#dragzone').addEventListener('mousedown', e => { if (e.button === 0) invoke('win_drag'); });
    $('.brand').addEventListener('mousedown', e => { if (e.button === 0) invoke('win_drag'); });
    $('#dragzone').addEventListener('dblclick', () => invoke('win_toggle_max'));
    $('#w-min').onclick = () => invoke('win_minimize');
    $('#w-max').onclick = () => invoke('win_toggle_max');
    $('#w-close').onclick = async () => { if (await confirmLeaveAuto('close')) invoke('win_close'); };
    $('#panic').onclick = $('#panic2').onclick = () => invoke('stop_all');
    // 1.4.16: the bar stays free while a popup is open (Stop!), but the tabs don't go on behind it – Settings closes, every
    // other popup wants its answer first (before: a click on a tab got past the 18+ question and the toy's limits)
    $$('.tab').forEach(t => t.onclick = () => {
        if ($('#modal').classList.contains('on')) closeSettings();
        const p = document.querySelector('.modal.on .s-window');
        if (p) { p.classList.remove('nudge'); void p.offsetWidth; p.classList.add('nudge'); return; }
        show(t.dataset.view);
    });
    $$('input[data-setn]').forEach(i => i.addEventListener('input', () => { setP(S, i.dataset.setn, +i.value); save(); renderSwitches(); }));
    $$('label.s-switch[data-set]').forEach(l => l.onclick = e => {
        e.preventDefault();
        setP(S, l.dataset.set, !getP(S, l.dataset.set)); save(); renderSwitches();
        if (l.dataset.set === 'playback.show_script') setReveal(S.playback.show_script, false);
        if (l.dataset.set === 'playback.show_keys') applyKeyHints();
        if (l.dataset.set === 'library.one_click') renderLibrary();   // (the play button on the pictures)
        if (l.dataset.set.startsWith('censor.')) applyCensor();
        if (l.dataset.set === 'updates.check') { if (S.updates.check) checkUpdateNow(); else renderUpdate(); }
    });
    // connect tab
    $('#rescan').onclick = () => invoke('toy_rescan');
    $('#fh-search').onclick = $('#a-again').onclick = $('#hdr-toy').onclick = $('#vb-connect').onclick = connectToy;
    $('#a-more').onclick = () => toyMore(!$('#v-vibe').classList.contains('more'));
    $('#a-why').onclick = () => toyMore(true); $('#a-back').onclick = () => toyMore(false);
    // the search countdown ("… 42 s left") ticks once a second while a search runs
    setInterval(() => { if (toy?.search_ends) { renderSearchState(); if (toy.looking) renderToy(); } }, 1000);
    $('#a-test').onclick = () => invoke('toy_test');
    $('#a-sync').onclick = openCalib;
    // 1.3.6: the speed test is the sync test window's second tab
    $$('#cb-tabs [data-t]').forEach(b => b.onclick = () => calibTab(b.dataset.t));
    // 1.3.11 (mockup\\toy-test-v3.html, user: "I did like the sync test version that we first made way more … What about
    // the speed test?"): one row – click a speed, the toy plays it; save what plays; Fast | Safe sending, no brake check
    $('#rt-play').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; rateStart(+b.dataset.v === ratePlaying ? 0 : +b.dataset.v); };
    // 1.3.12 – strokers: the gate before the speed test (an empty toy only), every time the tab opens
    $('#rt-check').onclick = e => { e.preventDefault(); $('#rt-check').classList.toggle('on'); $('#rt-go').disabled = !$('#rt-check').classList.contains('on'); };
    $('#rt-go').onclick = () => { if (!$('#rt-check').classList.contains('on')) return; rtGateOk = true; $('#rt-gate').classList.add('hidden'); renderRate(); };
    $('#rt-stop').onclick = () => rateStart(0);
    $('#rt-save').onclick = () => {
        if (!ratePlaying) return;
        const v = ratePlaying;
        tset().max_rate = v; save();
        rateStart(0);   // (1.3.12, user: "the toy is not stopping after i pressed save") – saving ends the test
        toast(`Saved: up to ${v} ${toyKind() === "stroke" ? "strokes" : "hits"} a second on ${shortName(toyName())} – faster parts play every second ${toyKind() === "stroke" ? "stroke" : "hit"}, from the next video you open.`);
    };
    $('#rt-clear').onclick = () => { tset().max_rate = 0; save(); renderRate(); toast(`Saved: ${shortName(toyName())} plays every speed as it is.`); };
    $$('#rt-send button').forEach(b => b.onclick = () => {
        tset().fast_send = b.dataset.v === '1'; save(); invoke('toy_fast_test', { on: null });
        if (ratePlaying) invoke('rate_test_start', { perS: ratePlaying });   // what plays now uses the new sending
        renderRate();
    });
    $('#a-disc').onclick = () => invoke('toy_disconnect');
    $('#n-yes').onclick = () => invoke('toy_switch', { accept: true });
    $('#n-no').onclick = () => invoke('toy_switch', { accept: false });
    bindVibe(); bindFun(); bindSettings(); bindSwap(); bindK4(); bindCalib(); bindAuto(); bindStrokeEditor(); bindMarker(); bindPaneTabs(); bindToySetup();
    $('#censor-btn').onclick = () => {
        S.censor = { ...CZ_DEF, ...(S.censor || {}), on: !S.censor?.on };
        save(); renderSwitches(); applyCensor();
    };
    bindCensor();
    $('#np-fav').onclick = () => toggleFav(cur?.info?.id != null ? lib.find(r => r.id === cur.info.id) : null);
}

function renderSwitches() {
    $$('label.s-switch[data-set]').forEach(l => l.classList.toggle('s-on', !!getP(S, l.dataset.set))); document.body.classList.toggle('notips', S.playback.tooltips === false);
    $$('input[data-setn]').forEach(i => setRange(i, getP(S, i.dataset.setn) ?? +i.min));
    $$('[data-setn-v]').forEach(b => { const v = Math.round(getP(S, b.dataset.setnV) ?? 0); b.textContent = !v && b.dataset.zero ? b.dataset.zero : `${v}${b.dataset.unit || ''}`; });
    timerDraw();
}

// steamygen's sidebar locks when no toy is connected (everything else stays open; 1.9.0: steamyvibe too);
// after a disconnect they stay open for 3 s, so a quick reconnect changes nothing.
let haltedAt = 0;   // when the engine last stopped everything by itself
let lostSince = 0, lockTimer = null, lastKind = null;
function locked() {
    if (!toy) return true;
    if (toy.state === 'connected') return false;
    if (toy.state === 'lost') return Date.now() - lostSince > 3000;
    return true;
}
function closePops(except) { $$('.pop').forEach(p => { if (p !== except) p.classList.add('hidden'); }); }
document.addEventListener('mousedown', e => { if (!e.target?.closest?.('.pop, .popwrap, .tile .more')) closePops(); });
// ---- tooltips in steamytoy's own look, with their keys (1.3.21, user: "people should know the keybinds for things").
// 1.5.1 (user: "They are literally everywhere. They need to smartly applied into spots where the user might need them"):
// one shows only where the screen doesn't say it already –
//   title       the name of a button without words, and its key. With words on it: only its key, nothing if it has none
//   data-tip    a button that does more than its word says (few, on purpose; it waits a little longer)
//   data-help   what a setting does, on the setting's NAME: a dotted line under it shows there's help.
//               "text|option: what it does|option: …". It opens beside the column, so the sliders stay free
//   cut off     a name that doesn't fit ("…") shows in full
// and only when the mouse rests. Never over steamylib's pictures, the video, big areas, or while a button is held.
const TIP_KEYS = {
    'pl-play': () => makingNow() ? null : 'Space', 'bigpause': 'Space', 'pl-back': '←', 'pl-fwd': '→', 'pl-start': 'Home', 'pl-full': 'F', 'reveal': 'H',
    'pl-rate': '[ ]', 'pl-mark': 'M', 'pl-repeat': 'R', 'pl-loop': 'L', 'pl-next': 'N · Shift+N',
    'b2-min': 'S', 'b2-open': 'S', 'panic': () => (S?.stop_keys || []).map(k => k === 'Esc Esc' ? 'Esc Esc' : k).join(' · '),
};
const TIP_NAMED = /^(Space|Home|End|Esc|Enter|Tab|Del|Delete|PgUp|PgDn|Pause|Backspace|F\d{1,2}|[A-Z0-9]|[←→↑↓\[\],.\/*+\-]|Num ?[0-9+\-*\/])$/;
/** "(R)" / "(Ctrl+Z)" / "(Shift+H)" – a key, not a word like "(Classic)" */
function tipIsKey(s) { return s.split(/\s*(?:\/|,|·)\s*/).every(part => part.split('+').every((x, i, a) => i < a.length - 1 ? /^(Ctrl|Shift|Alt)$/.test(x) : TIP_NAMED.test(x))); }
const tipText = el => (el.getAttribute('title') ?? el.dataset.ttl ?? el.getAttribute('aria-label') ?? '').trim();
/** help on a name that only sometimes needs it */
function tipHelp(el, text) { if (text) el.dataset.help = text; else delete el.dataset.help; }
function tipCut(el) {
    const c = [el, ...el.querySelectorAll('span, b')].find(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === 'ellipsis');
    return c ? c.textContent.trim() : '';
}
function tipKeys(el, text) {
    const keys = [], k0 = el.dataset.key || (typeof TIP_KEYS[el.id] === 'function' ? TIP_KEYS[el.id]() : TIP_KEYS[el.id]);
    if (k0) keys.push(...k0.split(' · '));
    text = text.replace(/\s*\(([^()]{1,16})\)/g, (m, k) => { if (!tipIsKey(k)) return m; if (!keys.includes(k)) keys.push(k); return ''; });
    return { text: text.trim(), keys };
}
/** what there is to say about this element – null: nothing that can't be seen already */
function tipWhat(el) {
    if (el.dataset.help) { const [body, ...list] = el.dataset.help.split('|'); return { body, list: list.map(x => x.split(/: (.*)/s)), keys: [], wait: 350, beside: true }; }
    if (el.dataset.tip) {
        const { text, keys } = tipKeys(el, el.dataset.tip), m = text.match(/^(.{2,40}?): (.+)$/s);
        return { head: m ? m[1] : '', body: m ? m[2] : text, keys, wait: 800 };
    }
    const { text, keys } = tipKeys(el, tipText(el)), words = el.matches('input, select') ? '' : el.innerText.trim();
    if (!/\p{L}{2}/u.test(words) && text) { const m = text.match(/^(.{2,40}?): (.+)$/s); return { head: m ? m[1] : text, body: m ? m[2] : '', keys, wait: 600 }; }   // no words on it
    const cut = tipCut(el); if (cut) return { body: text.startsWith(words.slice(0, 8)) || /^[A-Z]:\\|^\\\\/.test(text) ? text : cut, keys, wait: 500 };
    if (el.disabled && text && !text.startsWith(words)) return { body: text, keys: [], wait: 600 };   // why it can't be used
    return keys.length ? { keys, wait: 800 } : null;
}
const TIP_ANY = '[data-help], [data-tip], [title], [data-ttl], [data-key], button[aria-label], [role=tab][aria-label]' + Object.keys(TIP_KEYS).map(k => ', #' + k).join('');
let tipEl = null, tipT = 0, tipFor = null, tipNow = null, tipMute = null, tipAt = [0, 0];
function tipHide() { clearTimeout(tipT); tipFor = tipNow = null; tipEl?.classList.remove('on'); }
function tipShow(el, t) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'stip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
    const keys = t.keys.length ? `<span class="k">${t.keys.map(k => k.split(' ').map(x => `<kbd>${esc(x)}</kbd>`).join('')).join('<i>·</i>')}</span>` : '';
    tipEl.innerHTML = (t.head || keys && !t.body ? `<div class="h">${t.head ? `<span>${esc(t.head)}</span>` : ''}${keys}</div>` : '')
        + (t.body ? `<div class="b">${esc(t.body)}${keys && !t.head ? keys : ''}</div>` : '')
        + (t.list?.length ? `<dl>${t.list.map(([n, d]) => `<dt>${esc(n)}</dt><dd>${esc(d || '')}</dd>`).join('')}</dl>` : '');
    tipEl.classList.remove('on'); tipEl.style.left = '0px'; tipEl.style.top = '0px';
    const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
    if (y + h > innerHeight - 6) y = r.top - h - 8;
    // help on a setting: beside its column, so it doesn't lie on the sliders you're about to use
    const c = t.beside && el.closest('.fun-studio, .fun-left, .k4-col, .ed-panel, .panel')?.getBoundingClientRect();
    if (c && c.width < 480) {
        if (c.right + w + 14 < innerWidth) { x = c.right + 8; y = r.top - 8; } else if (c.left - w - 14 > 0) { x = c.left - w - 8; y = r.top - 8; }
    }
    tipEl.style.left = clamp(x, 6, innerWidth - w - 6) + 'px'; tipEl.style.top = clamp(y, 6, Math.max(6, innerHeight - h - 6)) + 'px';
    tipNow = el; requestAnimationFrame(() => tipEl.classList.add('on'));
}
function tipWait() {   // the mouse has to rest first
    const el = tipFor, t = el && tipWhat(el); clearTimeout(tipT); if (!t) return;
    tipT = setTimeout(() => { if (tipFor === el && el.isConnected) tipShow(el, t); }, t.wait);
}
document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch' || !e.target.closest) return;
    // Windows' own grey tooltips never show
    for (let x = e.target.closest('[title]'); x; x = x.parentElement?.closest('[title]')) { x.dataset.ttl = x.getAttribute('title'); x.removeAttribute('title'); }
    const el = e.target.closest(TIP_ANY) || (getComputedStyle(e.target).textOverflow === 'ellipsis' && e.target.scrollWidth > e.target.clientWidth + 1 ? e.target : null);
    if (el === tipFor) return;
    tipHide();
    if (!el || el === tipMute || e.buttons || S?.playback?.tooltips === false) return;
    if (el.closest('.stip, #grid .tile, #bigpause')) return;
    // censored mode: no tip that says what's blurred
    if (S?.censor?.on && !el.matches('[data-help], [data-tip]') && (czHas('names') && el.closest('.k4-r .nm, #k4-set-n, #sc-name, .cz, #nowplaying, .orphans, .queuebox li, .sl-row') || czHas('folders') && el.closest('.libtree .tn, .tg, .path, .cz-f, .ss-path, #set-folders, #lib-src, .folder') || tipCut(el))) return;
    // not over a menu that's open from this very button, or in one
    if (el.closest('#sv-menu:not(.hidden), #pb-menu:not(.hidden)') || el.classList.contains('pb-more') && el.classList.contains('open') || (el.id === 'sv-layers-b' && !$('#sv-menu')?.classList.contains('hidden'))) return;
    tipFor = el; tipAt = [e.clientX, e.clientY]; tipWait();
}, true);
document.addEventListener('pointermove', e => {
    if (!tipFor || tipNow || Math.hypot(e.clientX - tipAt[0], e.clientY - tipAt[1]) < 4) return;
    tipAt = [e.clientX, e.clientY]; tipWait();
}, true);
document.addEventListener('pointerout', e => {
    if (tipMute && !tipMute.contains(e.relatedTarget)) tipMute = null;
    if (tipFor && !tipFor.contains(e.relatedTarget)) tipHide();
}, true);
// once it's clicked, it's known: nothing more until the mouse has been somewhere else
document.addEventListener('pointerdown', e => { tipMute = e.target.closest?.(TIP_ANY) || null; tipHide(); }, true);
for (const ev of ['wheel', 'keydown']) document.addEventListener(ev, tipHide, true);
addEventListener('scroll', tipHide, true);
addEventListener('blur', tipHide);
// 1.3.21 – a button, tab, switch or slider used with the mouse lets go of the focus right after: the keys stay hotkeys and
// no focus ring jumps onto it (user: "when im watching a video in steamygen and press spacebar to pause, I get a border
// on a random button" – and a slider kept the arrow keys and Space for itself)
document.addEventListener('pointerup', e => {
    const el = e.target.closest?.('button, [role=tab], .s-switch, input[type=range], input[type=checkbox], .seg button');
    if (!el) return;
    setTimeout(() => { const a = document.activeElement; if (a && a !== document.body && (a === el || el.contains(a)) && !a.matches('input[type=text], input:not([type]), textarea, select')) a.blur(); }, 0);
}, true);
function onKey(e) {
    if (e.target?.matches?.('input, select, textarea, [contenteditable]') && !e.target.matches('input[type=range], input[type=checkbox]')) return;
    if ($('#ask-pop').classList.contains('on')) { if (e.key === 'Escape') askDone(''); return; }
    if ($('#turn-pop').classList.contains('on')) { if (e.key === 'Escape') closeTurnOn(false); return; }   // (1.16.0: it can be over Settings)
    // (1.3.21) a hotkey never presses the button that happens to have the focus, and draws no ring on it
    if ([' ', 'ArrowLeft', 'ArrowRight', 'Home'].includes(e.key) && document.activeElement?.matches?.('button, [role=tab], input[type=range], input[type=checkbox]')) document.activeElement.blur();
    if ($('#calib').classList.contains('on')) { if (e.key === 'Escape') $('#cb-close').click(); return; }
    if ($('#modal').classList.contains('on')) { if (e.key === 'Escape') closeSettings(); return; }
    if ($('#styleslib').classList.contains('on')) { if (e.key === 'Escape') closeStylesLib(); return; }
    if (document.querySelector('.modal.on')) return;   // (1.4.16: no key plays the video behind a popup)
    if ($('#v-lib').classList.contains('on')) { libKey(e); return; }   // (1.5.0: like the Explorer)
    const inK4 = $('#v-k4')?.classList.contains('on') && $('#player')?.parentNode?.id === 'k4-player';
    const inPlayer = $('#v-fun').classList.contains('on') || inK4;   // (1.3.22) the player's keys in steamy4k too
    if (!inPlayer) return;
    if (inK4 && e.key === 'Escape') return;
    const v = video();
    switch (e.key) {
        case ' ': e.preventDefault(); togglePlay(); break;
        case 'ArrowLeft': seekBy(-5); break;
        case 'ArrowRight': seekBy(5); break;
        case 'Home': e.preventDefault(); toStart(); break;
        case '[': v.playbackRate = RATES[Math.max(0, RATES.indexOf(v.playbackRate) - 1)] || 1; msg(`Speed ${v.playbackRate}×`); $('#pl-rate').textContent = v.playbackRate + '×'; break;
        case ']': v.playbackRate = RATES[Math.min(RATES.length - 1, RATES.indexOf(v.playbackRate) + 1)] || 1; msg(`Speed ${v.playbackRate}×`); $('#pl-rate').textContent = v.playbackRate + '×'; break;
        case ',': setOffset(-10); break;
        case '.': setOffset(10); break;
        case 'h': case 'H': setReveal(!S.playback.show_script, true); break;
        case 'm': case 'M': toggleMarker(); break;
        case 'f': case 'F': toggleFs(); break;
        case 'l': case 'L': toggleLoop(); break;
        case 'r': case 'R': toggleRepeat(); break;
        case 's': case 'S': toggleFunSide(); break;
        case 'n': case 'N': jumpPart(e.shiftKey ? -1 : 1); break;
        case 'Escape': if (fs) toggleFs(); else { v.pause(); sub('library'); } break;
    }
}
function playerFrame() {
    requestAnimationFrame(playerFrame);
    const v = video();
    if (!$('#v-fun').classList.contains('on') && !$('#v-k4')?.classList.contains('on')) return;   // (1.3.22: steamy4k too)
    const d = v.duration || 0;
    $('#pl-time').textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    $('#done').style.width = $('#tl-head').style.left = d ? (v.currentTime / d * 100) + '%' : '0';
    if (S?.playback.show_script) drawScriptView();
    genBadge();
    gapSkipTick();
}
