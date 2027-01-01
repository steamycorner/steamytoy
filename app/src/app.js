'use strict';
/* steamytoy – interface. Talks to the Rust side through Tauri; in a normal browser it runs
   with demo data (for layout checks only).
   This file: what every tab uses – small helpers, the window (menus, dropdowns, colours, tooltips, keys), boot().
   Every tab has its own file (1.6.0). They're loaded in the order at the end of index.html and share everything. */

/* The one colour list (1.34.0): canvases read their colours from the CSS variables at the top of app.css.
   stCol('--c-heat-pro', '#ffb547') gives '#ffb547'; stRgb(…) gives [255, 181, 71]. The second value is used if the CSS isn't there. */
function stCol(name, fallback) {
    try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase(); } catch { }
    return fallback;
}
function stRgb(name, fallback) {
    const h = stCol(name, null);
    return h ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : fallback;
}

const T = window.__TAURI__;
const $ = s => document.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const invoke = T ? (c, a) => T.core.invoke(c, a) : (c, a) => Mock.invoke(c, a);
// (the browser demo: Mock comes with start.js, the last script, so a file that listens while it loads is kept in mockEars until then)
const mockEars = [];
const listen = T ? (e, f) => T.event.listen(e, ev => f(ev.payload)) : (e, f) => typeof Mock === 'undefined' ? mockEars.push([e, f]) : Mock.on(e, f);
const fileSrc = p => (T && p ? T.core.convertFileSrc(p) : '');
/** 1.183.2 (TODO 231): what is drawn with every picture, all of it in one place. Each had a loop of its own that ran all the time, on every tab, so the
 *  window made 60 to 120 pictures a second of a library that stood still. want() says if it's needed now (keep it cheap, never a size); when it isn't
 *  any more, fn runs one last time to tidy up. With nothing wanted there is no loop, only a look five times a second and at every change of tab */
const frAll = []; let frRaf = 0;
function everyFrame(want, fn) { frAll.push({ want, fn, on: false }); frWake(); }
function frTick() {
    frRaf = 0; let any = false;
    for (const l of frAll) {
        try { const on = !!l.want(); if (on || l.on) { l.on = on; l.fn(); } if (on) any = true; } catch (e) { any = any || l.on; reportError(e); }
    }
    if (any) frWake();
}
function frWake() { if (!frRaf) frRaf = requestAnimationFrame(frTick); }
setInterval(() => { if (!frRaf && frAll.some(l => { try { return l.want(); } catch (_) { return false; } })) frWake(); }, 200);

/** 1.187.0 (TODO 245, 231): heavy sums beside the window, in a worker of its own (`file`), so the page never waits for them. Gives back ask(data, move) → its answer,
 *  or null when it can't start, fails or takes longer than `ms`: whoever asks then does it itself, as before. Nothing asked for a minute: it goes */
function asideOf(file, ms) {
    let w = null, n = 0, rest = 0; const wait = new Map();
    const off = dead => { w?.terminate(); w = dead ? false : null; for (const f of [...wait.values()]) f(null); };
    return (data, move = []) => new Promise(res => {
        clearTimeout(rest);
        if (w === null) try { w = new Worker(file); w.onerror = e => { e.preventDefault(); off(true); }; w.onmessage = e => wait.get(e.data.id)?.(e.data.err ? null : e.data); } catch (_) { w = false; }
        if (!w) { res(null); return; }
        const id = ++n, to = setTimeout(() => wait.get(id)?.(null), ms);
        wait.set(id, a => { clearTimeout(to); wait.delete(id); if (!wait.size) { clearTimeout(rest); rest = setTimeout(() => off(false), 60000); } res(a); });
        try { w.postMessage({ ...data, id }, move); } catch (_) { wait.get(id)?.(null); }
    });
}

/** 1.183.3 (TODO 231): is a popup open? Two classes on <body> (pop-on: any but Settings, wel-on: the first start) instead of body:has(...) in the css. With
 *  such a rule the browser asked the whole page again whenever anything small came or went, and went through every <button>: all 1,000 clips each time the
 *  mouse reached another one. NEVER write a :has() on body, html or .app: a class here does the same for nothing. Checked by has1833.mjs */
const popMo = new MutationObserver(popSync);
function popSync() { const on = $$('.modal.on'), b = document.body.classList; b.toggle('pop-on', on.some(m => m.id !== 'modal')); b.toggle('wel-on', on.some(m => m.id === 'welcome')); }
function popWatch(m) { popMo.observe(m, { attributes: true, attributeFilter: ['class'] }); popSync(); }
$$('.modal').forEach(popWatch);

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
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden', 't-rich');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms);
}
const fail = e => toast(String(e?.message || e), 5000);
/** 1.184.0 (the user's pick for Stop) you pressed Stop, or its keys: the button fills red for a moment, the box that says who drives the toy gets a
 *  red frame, and a line on the video says so for about two seconds. Never what stops the toy: that's the engine, before this */
let stopSayT;
function stopSay() {
    const p = $('#panic'), h = $('#hdr-drv'), st = $('#stage'), keys = S?.stop_keys || [], key = keys.includes('Esc Esc') ? 'Esc Esc' : keys[0] || '';
    clearTimeout(stopSayT); $('#st-stopped')?.remove(); if (closing || document.documentElement.classList.contains('locked')) return;
    p?.classList.add('did'); h?.classList.add('dv-stop');
    if (cur?.info && st?.getClientRects().length && !st.classList.contains('gp-on') && !auFlow) {
        const b = document.createElement('div'); b.id = 'st-stopped'; b.setAttribute('role', 'status');
        b.innerHTML = `<i></i><b>Stopped</b><span>${toy?.state === 'connected' ? 'Your toy is off. ' : ''}Play goes on from here.</span>${key ? `<kbd>${esc(key)}</kbd>` : ''}`; st.append(b);
    }
    stopSayT = setTimeout(() => { p?.classList.remove('did'); h?.classList.remove('dv-stop'); $('#st-stopped')?.remove(); }, 2200);
}
/** 1.184.0 a message with a bold word (html: our own words only) and one button at its end */
function toastDo(html, word, fn, ms = 8000) {
    toast('', ms); const t = $('#toast'), s = document.createElement('span'), b = document.createElement('button'); t.classList.add('t-rich'); s.innerHTML = html;
    b.className = 's-btn t-undo'; b.textContent = word; b.onclick = () => { t.classList.add('hidden'); fn(); }; t.append(s, b);
}
let saveT;
/** 1.19.0 – what's being made, for the taskbar button and the icon next to the clock (one number for everything) */
let workWas = '';
function workSay() {
    let w = null;
    if (auFlow) w = [parseInt($('#tab-gen-prog').textContent) || 0, makingLabel()];
    else if (lqRun) { const all = lqQ.filter(q => q.state !== 'skip' && q.state !== 'error'), done = all.filter(q => q.state === 'done').length; w = [all.length ? (done + (all.find(q => q.state === 'running')?.pct || 0) / 100) / all.length * 100 : 0, `Making steamyscripts, ${done} of ${all.length} done`]; }
    else if (k4Run) w = [k4Q.find(q => q.state === 'running')?.pct || 0, 'upscaling'];
    const s = w ? Math.round(w[0]) + '|' + w[1] : '';
    if (s !== workWas) { workWas = s; invoke('work_state', { pct: w ? Math.round(w[0]) : null, text: w ? w[1] : '' }).catch(() => {}); }
}
let saveSaid = -1e9;   // (bug hunt B22: a drive that's full says so once a minute, not with every click)
function save() { clearTimeout(saveT); saveT = setTimeout(() => invoke('save_settings', { settings: S }).catch(e => { if (performance.now() - saveSaid > 60000) { saveSaid = performance.now(); fail(e); } }), 150); }
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setP(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; }
function setRange(el, v) { el.value = v; const p = (v - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
function icon(id) { return `<svg class="i"><use href="#${id}"/></svg>`; }
/** a toy in front of its word: 'vibrate', 'stroke' or 'both' (1.206.1; before: the signs of a wave and an arrow) */
const toyPic = k => (k === 'both' ? ['vibrate', 'stroke'] : [k]).map(t => `<svg class="i toy-i"><use href="#${t === 'stroke' ? 'i-stroke' : 'i-vib'}"/></svg>`).join('');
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
    const html = `🔒 ${esc(lock.why)}${lock.settings ? ' – <a data-lockset>Settings → Toys</a>' : ''}`;
    if (w.innerHTML !== html) {
        w.innerHTML = html;
        w.querySelector('[data-lockset]')?.addEventListener('click', () => openSettings('toys'));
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
    document.addEventListener('dragstart', e => { if (['IMG', 'A', 'VIDEO'].includes(e.target?.tagName)) e.preventDefault(); }, true);
    // 1.65.2 (the user: "remove all the annoying browser functions"): no picture-in-picture, download or casting on any video,
    // also the ones made in code (hover previews, steamyhero's small one); the right-click menu stays steamytoy's own (Edge's is off)
    document.addEventListener('loadstart', e => { const v = e.target; if (v?.tagName !== 'VIDEO') return;
        v.disablePictureInPicture = true; v.disableRemotePlayback = true; v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback'); }, true);
    document.addEventListener('contextmenu', e => { if (!e.defaultPrevented && !e.target.closest?.('input, textarea')) e.preventDefault(); });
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
document.addEventListener('keydown', e => { if (csOpen && e.key === 'Escape') { e.stopImmediatePropagation(); closeCs(); } }, true);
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
/** (1.216.1) runs once every file of the window has been read. Before, the start didn't wait for the last ones: when one came late it broke off
 *  halfway, and the app lock, the censored mode's eye and Hero's buttons did nothing. What a file starts by itself goes through here */
function whenRead(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => fn(), { once: true }); else setTimeout(fn); }
async function boot() {
    appLike();
    if (typeof lkBoot === 'function') await lkBoot();   // (1.123.0, TODO 138: the lock comes before anything else)
    const b = await invoke('get_state');
    S = b.settings; styMove(); toy = b.toy; vibeRunning = b.vibe; dataDir = b.data_dir; version = b.version;
    portable = !!b.portable;
    $('#brand-ver').textContent = version ? `${version} alpha${b.profile ? ' · NEW-USER TEST' : portable ? ' · Portable' : ''}` : ''; // empty in the browser demo (no real version)
    $('#brand-ver').title = portable ? 'The portable version – runs without installation. Your data is in %APPDATA%\\steamytoy, like with the installer.' : '';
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
    setReveal(revealOn(), false);
    applyKeyHints(); svApplySize();
    applyCensor();

    listen('toy', st => {
        // a toy just connected: take its entry (timing, limits, last connected) from steamytoy's settings –
        // never invent one here, or the next save would overwrite the real one
        const name = st?.toy?.name, fresh = name && st.state === 'connected' && toy?.toy?.name !== name;
        const wasConn = toy?.state === 'connected';
        toy = btHeard(st, toy); renderToy();
        if (st.state === 'connected' && !wasConn) toyOnJolt();   // (1.51.1 CI 2.0 jolt C12)
        if ($('#v-home')?.classList.contains('on')) renderHomeSide();   // (1.30.0: steamyhome's "Connect my toy" goes; 1.31.0: the whole right column)
        if (fresh) invoke('get_state').then(b => {
            const real = b?.settings?.toys?.[name];
            if (real) { S.toys[name] = { ...real, ...(S.toys[name]?.fine ? { fine: { ...real.fine, ...S.toys[name].fine } } : {}) }; renderToy(); }
            if (S.toys[name] && !S.toys[name].setup_done) afterModals(() => { if (S.toys[name] && !S.toys[name].setup_done && !tsu) openToySetup(name); });
        }).catch(() => {});
    });
    listen('vibe', v => { vibeRunning = v; pvwT0 = performance.now(); renderVibeState(); });
    listen('audio-state', v => { audioOn = !!v.running; if (v.device) audioDev = v.device; renderVibeState(); renderSound(); if (v.lost) toast('Sound mode stopped: the sound device is gone. Start it again when it is back', 6000); });   // (bug hunt F4)
    listen('audio-level', onAudioLevel);
    listen('output', o => pushMeter(o.v, o.kind, o.source, o.ms || 0));
    // (1.80.0) the keeper looked again after a delete, and something is still in use
    listen('keeper-left', n => setTimeout(() => toast(`The script is gone. ${plural(n, 'file')} about it ${n === 1 ? 'is' : 'are'} still in use and will go when steamytoy starts again.`, 7000), 3000));
    listen('intensity', v => { S.vibe.intensity = v; renderVibe(); });
    listen('stop-said', stopSay);   // (1.184.0: a stop key or the tray's Stop)
    listen('stopped', () => { stopsAuto(); $('#video').pause(); $('#video').dataset.playing = '0'; airTryUntil = 0; });   // (bug hunt F30: the error retry reads this)   // (always: a video that waits for the AI view is paused already – Stop ends the waiting)
    // the engine asks when it hasn't heard from the window for 2 s (a minimised window's timers are slow) – no answer for
    // 5 s and it stops the toy (1.4.14)
    listen('alive', () => { invoke('window_alive'); if (!$('#video').paused) sync(); });
    // … which happened: the window hung, or the PC slept. Pause, and tell the engine it's paused – it waits for that
    listen('halted', () => {
        stopsAuto();
        $('#video').pause();
        sync();
        if (Date.now() - haltedAt > 5000) toast('steamytoy hung for a moment or the PC slept, so the toy was stopped. Start it again when you’re ready.', 9000);
        haltedAt = Date.now();
        msg('The toy was stopped');
    });
    // 1.172.0 (bug 14): the part that talks to the toy crashed four times in a minute and stays off until steamytoy starts again
    // 1.173.0 (new bug 5): the engine's own loop crashed: the same message. Nothing plays any more until steamytoy starts again
    for (const ev of ['toy-dead', 'engine-dead']) listen(ev, r => {
        stopsAuto(); $('#video').pause(); sync();
        askPop({ title: 'Something in steamytoy crashed', warn: true, btns: [['', 'OK', true]],
            body: `<p>${r?.stopped === false ? '<b>Your toy didn’t confirm the stop.</b> If it still runs, switch it off by hand.' : 'Your toy is stopped.'} Please close steamytoy and open it again.</p>` });
    });
    // 1.19.0: a toy that connects while a video plays waits for you – the video goes on
    listen('toy-waits', () => $('#waits').classList.remove('hidden'));
    $('#waits-go').onclick = () => { $('#waits').classList.add('hidden'); invoke('player_go').then(sync); };
    $('#waits-x').onclick = () => $('#waits').classList.add('hidden');
    for (const ev of ['pause', 'emptied']) $('#video').addEventListener(ev, () => $('#waits').classList.add('hidden'));
    $('#bat-x').onclick = () => $('#bat-say').classList.add('hidden');
    setInterval(workSay, 1000);
    listen('timer-up', timerUp);   // (the engine stops the toy and the video: 'stopped')
    // the toy is gone: pause the video at once (the backend already stopped all output)
    listen('toy-lost', () => {
        const v = $('#video'), ran = !v.paused || !!nextOn;
        stopsAuto();
        v.pause(); if (ran) msg('Paused – the toy disconnected');
    });
    listen('key-captured', combo => onCaptured(combo));
    listen('dropped', paths => { if (document.documentElement.classList.contains('locked')) return; onDropped(paths); });   // (bug hunt F41: nothing is taken in behind the lock)
    listen('library-busy', busy => libBusy(busy));
    listen('library-progress', p => { const t = p.found ? `${p.what} · ${p.found.toLocaleString()} videos found so far` : p.what; $('#lib-sync-t').textContent = t; if (busy) $('#lib-synced').textContent = 'Syncing · ' + t; });
    if (T) T.event.listen('log://log', ev => onEngineLog(ev.payload));
    if (T) {
        T.event.listen('tauri://drag-enter', () => { $('#player').classList.add('dropping'); });
        T.event.listen('tauri://drag-leave', () => { $('#player').classList.remove('dropping'); $('#lq')?.classList.remove('drop-on'); });
        T.event.listen('tauri://drag-drop', () => $('#player').classList.remove('dropping'));
    }
    bindPrivacy();
    if ((S.welcome || 0) < WELCOME_VERSION) showWelcome();
    // extras: none of them may stop steamytoy from starting
    try { if ((S.library?.script_setup || 0) < 1) afterModals(() => { if ((S.library?.script_setup || 0) < 1) openSSetup(); }); } catch (e) { console.warn('script setup', e); }   // (the first-start tour answers it: asked again only when it didn't)
    try { maybeWhatsNew(); } catch (e) { console.warn('whats-new', e); }
    listen('update', i => { updInfo = i; renderUpdate(); });
    invoke('update_info').then(i => { updInfo = i; renderUpdate(); }).catch(() => {});
    await loadLibrary();
    // (bug hunt F22) the library file couldn't be opened and was moved aside: say it once, and how the videos come back
    if (T) invoke('library_rescued').then(y => { if (y) toast('Your library file was damaged, so steamytoy started with an empty one. Your folders are still set: Settings → Library → Resync brings the videos back. The old file is kept as library.unreadable.db.', 15000); }).catch(() => {});
    // (bug hunt B14) the same for the settings: a toy's limits may be back at their first values, so that is said
    if (T) invoke('settings_rescued').then(n => { if (n) toast(n === 1 ? 'Your settings file couldn’t be read, so steamytoy took its copy from the last start. Changes made since then are gone.' : 'Your settings file couldn’t be read, so the settings start from the beginning. Check your toy’s limits before you play. The old file is kept as settings.unreadable.json.', 15000); }).catch(() => {});
    try { if (T) afterModals(ssNamesOnce); } catch (e) { console.warn('names', e); }   // (1.46.0: once, the new names)
    // 1.30.0: steamyhome first – or the tab picked in Settings → Look → steamytoy opens on
    try { renderHome(); const sv = homeStartView(); if (sv !== 'home' && $('#v-home').classList.contains('on')) show(sv); } catch (e) { console.warn('home', e); }
    // browser preview only (demo data): ?shot=connect|vibe|sound|fun|privacy|about|welcome opens that screen, for README screenshots
    if (!T) {
        const shot = new URLSearchParams(location.search).get('shot');
        if (shot && shot !== 'welcome') {
            $('#welcome').classList.remove('on');
            const view = shot === 'sound' ? 'vibe' : ['lib', 'fun'].includes(shot) ? shot : 'vibe';
            $(`.tab[data-view="${view}"]`)?.click();
            if (shot === 'sound') $('#vb-mode [data-v="sound"], #vb-mode button:last-child')?.click();
            if (shot === 'privacy' || shot === 'about') openSettings(shot);
        }
    }
    // quick background check of the library folders a moment after start
    setTimeout(() => resync(true), 2500);
}
// ------------------------------------------------------------------ closing (1.22.0)
/** the queue or steamy4k is still working: closing stops that, so it asks */
async function closeAsk() {
    if (!lqRun && !k4Run) return true;
    const v = await askPop({ title: 'Still working. Close anyway?', body: `<p>${lqRun ? 'The queue is making scripts. What’s finished is kept, the rest waits for next time.' : 'upscale is making a video bigger. This video starts over next time.'}</p>`,
        btns: [['close', 'Stop and close'], ['stay', 'Keep working', true]] });
    if (v !== 'close') return false;
    if (lqRun) lqStop();
    return true;
}
/** 1.97.3 (the user: "Why can i just close the app without it asking to first export the draft???"): the open script still waits for
 *  Export. Closing never loses it, a Fix that isn't kept yet becomes a draft first; it only says so and offers Export */
async function closeDraft() {
    const o = typeof gpOpen === 'function' ? gpOpen() : null; if (!o) return true;
    const v = await askPop({ title: 'This script isn’t exported yet', body: '<p>You can close, nothing is lost: it stays in steamytoy as a <b>draft</b>, and this clip opens with it next time. Only <b>Export</b> puts it beside your video.' + (gpBothGo(o.fresh ? null : o.d) ? ' Throwing it away takes the one for your other toy along.' : '') + '</p>',
        btns: [['cancel', 'Throw it away and close', 0, 'far'], ['stay', 'Keep working'], ['close', 'Keep it and close'], ['export', 'Export →', true]] });
    if (v === 'export') { gpExport(o.fresh ? null : o.d); return false; }
    if (v === 'cancel') { await (o.fresh ? fxCancel() : gpCancel(o.d)); return !gpOpen(); }   // (1.117.10, the user: "when i press X it should also have a button to first cancel the current script work")
    return v === 'close' && (!o.fresh || !!(await fxKeep()));
}
/** 1.26.0 (user: "it should ask first!" · "with a good vector graphic to explain it visually"): X asks once what it should do.
 *  '' = stay, 'keep' = only the icon next to the clock is left, 'close' = closes */
const CLOSE_WAYS = [['', 'Asks'], ['keep', 'Hides by the clock'], ['close', 'Closes']];
async function closeWay() {
    const set = S.playback.on_close; if (set || lqRun || k4Run) return lqRun || k4Run ? 'close' : set;   // (still working: closeAsk asks)
    const pc = `<rect class="m" x="9" y="5" width="142" height="84"/><path class="m" d="M9 76h142M66 103h28M80 89v14"/>`;
    const toy = `<g class="toy"><rect x="184" y="42" width="15" height="40" rx="7.5"/><path class="wv" d="M177 52q-5 10 0 20M206 52q5 10 0 20M170 47q-8 15 0 30M213 47q8 15 0 30"/></g>`;
    const r = askPop({ title: 'What should × do?', cards: [
        ['keep', `<svg viewBox="0 0 224 108" aria-hidden="true">${pc}<circle class="ic" cx="139" cy="82.5" r="4"/><g class="win"><rect x="36" y="17" width="84" height="48"/><path d="M36 27h84"/></g>${toy}</svg>Keep it running`, 'Only the icon next to the clock is left. Your keys and patterns go on, a video pauses.', 'Click the icon and it’s back', 'cw-keep'],
        ['close', `<svg viewBox="0 0 224 108" aria-hidden="true">${pc}<g class="win"><rect x="36" y="17" width="84" height="48"/><path d="M36 27h84"/></g><path class="ln" d="M30 41h96"/>${toy}</svg>Close steamytoy`, 'Your toy is turned off first, then everything ends.', 'Start it again from Windows', 'cw-close']] });
    $('#ask-note').innerHTML = '<label class="s-switch s-on" id="cw-mem"><i></i>Don’t ask again (you can change it in Settings → Look)</label>';
    $('#cw-mem').onclick = e => { e.preventDefault(); $('#cw-mem').classList.toggle('s-on'); };
    const v = await r;
    if (v && $('#cw-mem')?.classList.contains('s-on')) { S.playback.on_close = v; save(); renderSwitches(); }
    return v;
}
function closeSet() {
    const el = $('#set-close'); if (!el) return;
    el.innerHTML = CLOSE_WAYS.map(([v, n]) => `<button data-v="${v}" class="${(S.playback.on_close || '') === v ? 'on' : ''}">${n}</button>`).join('');
    el.querySelectorAll('button').forEach(b => b.onclick = () => { S.playback.on_close = b.dataset.v; save(); closeSet(); });
}
/** Old TV (user's pick): the window folds into a bright line and is gone. The toy stops first, and nothing waits for the picture */
let closing = false, closeAsks = false, byeFold = null;
/** 1.24.0 (user: "the effect happens, but only inside the window and this black windows stays much longer than the animation" ·
 *  "make the animation longer maybe? so that first glitches start appear"): the toy is off and let go of right away, the picture
 *  glitches while that takes (1 to 2.5 s), then the window itself folds and the desktop is behind it. X again folds at once */
async function closeTv() {
    if (closing) { byeFold?.(); return; } closing = true;
    try { rcClosed(); } catch (_) {}   // (1.136.0: a normal close; only a crash leaves the recover note)
    invoke('stop_all').catch(() => {}); stopsAuto(); video().pause();
    const clean = invoke('win_closing').catch(() => {}), wait = ms => new Promise(r => setTimeout(r, ms));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { invoke('win_close'); return; }
    const t0 = performance.now(), b = document.body; b.classList.add('bye-g');
    let on = true;
    const step = () => {   // 12 times a second: lines of the picture slip sideways, the colours come apart – more and more
        if (!on) return;
        const k = Math.min(1, (performance.now() - t0) / 1000), hit = Math.random() < .25 + .5 * k;
        $('#bye-n').setAttribute('seed', Math.floor(Math.random() * 99)); $('#bye-n').setAttribute('baseFrequency', `0 ${(.004 + Math.random() * .03).toFixed(4)}`);
        $('#bye-d').setAttribute('scale', hit ? (20 + 150 * k * Math.random()).toFixed(0) : (6 * k).toFixed(0));
        const c = hit ? 2 + 9 * k * Math.random() : 1 + k; $('#bye-r').setAttribute('dx', c.toFixed(1)); $('#bye-b').setAttribute('dx', (-c).toFixed(1));
        b.style.setProperty('--bye-y', Math.round(Math.random() * 90) + '%'); b.style.setProperty('--bye-k', k.toFixed(2));
        setTimeout(step, 83);
    };
    step();
    await Promise.race([new Promise(r => byeFold = r), Promise.all([wait(1000), Promise.race([clean, wait(2500)])])]);
    on = false; byeFold = null; b.classList.remove('bye-g'); b.classList.add('bye');
    await wait(60); invoke('win_fold').catch(() => {}); await wait(340);   // (the picture starts to fold and glow first: app.css)
    invoke('win_close');
}
// ------------------------------------------------------------------ title bar, tabs, generic switches
/** (1.93.1) the tabs in a narrow window slide sideways, so Stop always has its place: which side has more, and (go) the tab you're in comes into view */
function tabsRoom(go) {
    const t = $('.tabs'), on = t.querySelector('.tab.on'), most = t.scrollWidth - t.clientWidth;
    if (go && on && most > 1) { const a = t.getBoundingClientRect(), b = on.getBoundingClientRect(); t.scrollLeft += (b.left + b.right - a.left - a.right) / 2; }
    t.classList.toggle('more-l', most > 1 && t.scrollLeft > 1); t.classList.toggle('more-r', most > 1 && t.scrollLeft < most - 1);
}
function bindStatic() {
    $('#dragzone').addEventListener('mousedown', e => { if (e.button === 0) invoke('win_drag'); });
    $('.brand').addEventListener('mousedown', e => { if (e.button === 0) invoke('win_drag'); });
    $('#dragzone').addEventListener('dblclick', () => invoke('win_toggle_max'));
    $('#w-min').onclick = () => invoke('win_minimize');
    $('#w-max').onclick = () => invoke('win_toggle_max');
    const bye = async really => {
        if (closing) { closeTv(); return; }
        drShut?.();   // (1.89.0: the question would be under the drawing)
        // (bug hunt B24) locked: a question would wait unseen behind the lock, and × did nothing from then on. With nothing to ask it closes
        // as set; else it hides by the clock, still locked
        if (lkUp && (cur?.dirty || auFlow || lqRun || k4Run || (typeof ed !== 'undefined' && ed.dirty) || (typeof gpOpen === 'function' && gpOpen()) || (!really && S.playback.on_close !== 'close'))) { video().pause(); await invoke('win_tray'); return; }
        if (closeAsks) return; closeAsks = true;
        try { const way = really ? 'close' : await closeWay(); if (!way) return; if (way === 'keep') { video().pause(); await invoke('win_tray'); return; }
             if (exWorks()) { exPopClose(); toast('One moment, your script is still being written…', 60000); await exIdle(); }   // (1.210.0, TODO 326: a script being exported is finished first. Closed right after Export, the second of two was left behind)
             if (await confirmLeaveAuto('close') && await closeDraft() && await closeAsk()) { await exIdle(); closeTv(); } } finally { closeAsks = false; }
    };
    $('#w-close').onclick = () => bye(false);
    listen('close-asked', x => { invoke('close_seen'); bye(x === true); });   // (Alt + F4, the tray's Quit)
    { const t = $('.tabs'); new ResizeObserver(() => tabsRoom(true)).observe(t); t.addEventListener('scroll', () => tabsRoom(false)); t.addEventListener('wheel', e => { if (t.scrollWidth > t.clientWidth) t.scrollLeft += e.deltaY || e.deltaX; }, { passive: true }); }
    $('#panic').onclick = $('#panic2').onclick = () => { invoke('stop_all'); stopSay(); };
    // 1.4.16: the bar stays free while a popup is open (Stop!), but the tabs don't go on behind it – Settings closes, every
    // other popup wants its answer first (before: a click on a tab got past the 18+ question and the toy's limits)
    $$('.tab').forEach(t => t.onclick = async () => {
        if ($('#modal').classList.contains('on')) closeSettings();
        const p = document.querySelector('.modal.on .s-window');
        if (p) { p.classList.remove('nudge'); void p.offsetWidth; p.classList.add('nudge'); return; }
        show(t.dataset.view);
    });
    { let was = false;   // (1.132.0: the one Export, left of the toy; the same rules as the tabs. Open or not is read before a click elsewhere closes the popups)
      $('#xb').addEventListener('pointerdown', () => { was = !!$('#ex-pop') && !$('#ex-pop').classList.contains('hidden'); }, true);
      $('#xb').onclick = () => {
        if ($('#modal').classList.contains('on')) closeSettings();
        const p = document.querySelector('.modal.on .s-window');
        if (p) { p.classList.remove('nudge'); void p.offsetWidth; p.classList.add('nudge'); return; }
        exClick(was); was = false;
      }; }
    $$('input[data-setn]').forEach(i => i.addEventListener('input', () => { setP(S, i.dataset.setn, +i.value); save(); renderSwitches(); }));
    $$('label.s-switch[data-set]').forEach(l => l.onclick = e => {
        e.preventDefault();
        setP(S, l.dataset.set, !getP(S, l.dataset.set)); save(); renderSwitches();
        if (l.dataset.set === 'playback.show_script') setReveal(revealOn(), false);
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
    bindVibe(); bindFun(); bindVibeCol(); bindSettings(); bindK4(); bindFix(); bindCalib(); bindAuto(); bindStrokeEditor(); bindMarker(); bindPaneTabs(); bindToySetup(); bindFirstTry(); bindLive(); bindMiniLib(); if (typeof bindExport === 'function') bindExport(); if (typeof bindPick === 'function') bindPick();
    if (typeof bindSlim === 'function') { glFix(); bindSlim(); }
    if (typeof bindVers === 'function') { bindVers(); swBind(); bindList(); bindOneList(); }
    if (typeof bindLock === 'function') bindLock();
    if (typeof bindTabMenu === 'function') bindTabMenu();
    $('#censor-btn').onclick = () => {
        S.censor = { ...CZ_DEF, ...(S.censor || {}), on: !S.censor?.on };
        save(); renderSwitches(); applyCensor();
    };
    bindCensor();
    $('#np-fav').onclick = () => toggleFav(cur?.info?.id != null ? lib.find(r => r.id === cur.info.id) : null);
}

function renderSwitches() {
    $$('label.s-switch[data-set]').forEach(l => l.classList.toggle('s-on', !!getP(S, l.dataset.set) !== ('not' in l.dataset))); document.body.classList.toggle('notips', S.playback.tooltips === false); document.documentElement.classList.toggle('no-frame', S.playback.neon_frame === false); accSettings();
    $$('input[data-setn]').forEach(i => setRange(i, getP(S, i.dataset.setn) ?? +i.min));
    $$('[data-setn-v]').forEach(b => { const v = Math.round(getP(S, b.dataset.setnV) ?? 0); b.textContent = !v && b.dataset.zero ? b.dataset.zero : `${v}${b.dataset.unit || ''}`; });
    timerDraw(); closeSet(); homeStartSet();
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
document.addEventListener('mousedown', e => { if (!e.target?.closest?.('.pop, .popwrap, .tile .more, .cslist')) closePops(); });   // (1.151.3: a dropdown's list hangs on the page, not in its popup: picking there closed the export popup)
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
    'b2-open': 'S', 'panic': () => (S?.stop_keys || []).map(k => k === 'Esc Esc' ? 'Esc Esc' : k).join(' · '),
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
    if (el.closest('.stip, #grid .tile, #bigpause, #hs-strip')) return;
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
    if ($('#ai-pop').classList.contains('on')) { if (e.key === 'Escape') $('#aip-close').click(); return; }   // (it can be over Settings)
    // (1.3.21) a hotkey never presses the button that happens to have the focus, and draws no ring on it
    if ([' ', 'ArrowLeft', 'ArrowRight', 'Home'].includes(e.key) && document.activeElement?.matches?.('button, [role=tab], input[type=range], input[type=checkbox]')) document.activeElement.blur();
    if ($('#calib').classList.contains('on')) { if (e.key === 'Escape') $('#cb-close').click(); return; }
    if ($('#modal').classList.contains('on')) { if (e.key === 'Escape') closeSettings(); return; }
    if ($('#whatsnew').classList.contains('on')) { if (e.key === 'Escape') closeWhatsNew(); else wnxKey(e); return; }   // (1.56.0: "Esc closes"; 1.88.0: the arrows walk through the news)
    if ($('#fun-pure').classList.contains('on')) { if (e.key === 'Escape') $('#fun-pure-no').click(); return; }
    if (document.querySelector('.modal.on')) return;   // (1.4.16: no key plays the video behind a popup)
    if ($('#v-lib').classList.contains('on')) { libKey(e); return; }   // (1.5.0: like the Explorer)
    if ($('#v-hero')?.classList.contains('on')) { if (typeof heroKey === 'function') heroKey(e); return; }   // (1.53.0) steamyhero's own keys
    const inK4 = ['k4', 'fix'].some(x => $('#v-' + x).classList.contains('on') && $('#player')?.parentNode?.id === (x === 'k4' ? 'k4-player' : 'fx-player'));
    const inPlayer = $('#v-fun').classList.contains('on') || inK4;   // (1.3.22) the player's keys in steamy4k too
    if (!inPlayer) return;
    if (inK4 && e.key === 'Escape') return;
    // (bug hunt F38) the player's keys are plain keys: with Ctrl, Alt or the Windows key held they belong to something else.
    // Before, Ctrl + X was Finish (full strength) and Ctrl + = raised the intensity
    if (e.ctrlKey || e.altKey || e.metaKey) return;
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
        case 'h': case 'H': setReveal(!revealOn(), true); break;
        case 'm': case 'M': toggleMarker(); break;
        case 'f': case 'F': toggleFs(); break;
        case 'l': case 'L': toggleLoop(); break;
        case 'r': case 'R': toggleRepeat(); break;
        case 's': case 'S': if (!inVibe) toggleFunSide(); break;
        case 'b': case 'B': toggleMiniLib(); break;
        case 'v': case 'V': if (!e.ctrlKey && !e.metaKey) swStep(e.shiftKey ? -1 : 1); break;   // (1.82.0: the clip's next script)
        case 'n': case 'N': jumpPart(e.shiftKey ? -1 : 1); break;
        // 1.41.0 live controls (Settings → Watching → Live controls; the list of keys: SET_KEYS in settings.js)
        case 'z': case 'Z': if (!e.repeat) liveRest(true); break;
        case 'x': case 'X': if (!e.repeat) liveFinish(true); break;
        case 'e': case 'E': if (!e.repeat) imClose(); break;
        case '-': case '_': liveGain(-.1); break;
        case '=': case '+': liveGain(.1); break;
        case 'ArrowUp': e.preventDefault(); liveRange(e.shiftKey ? 0 : 5, e.shiftKey ? 5 : 0); break;
        case 'ArrowDown': e.preventDefault(); liveRange(e.shiftKey ? 0 : -5, e.shiftKey ? -5 : 0); break;
        case 'Escape': if (fs) toggleFs(); break;   // (1.184.0, the user's pick 2: Esc closes what is open, nothing else. Before, it left the video, so Esc Esc threw you into the library)
    }
}
/** 1.97.0 (109): a text that changes while a video is open. Only when it's new, and inside the text that's there: a replaced text makes the
 *  browser look at the whole page again (the :has() rules), with a full list of videos 4 ms each time. At 120 pictures a second that was a
 *  whole processor core, also while paused. */
function putText(el, s) { if (el.textContent === s) return; const n = el.firstChild; if (s && n && n === el.lastChild && n.nodeType === 3) n.data = s; else el.textContent = s; }
let plAt = '';
const playerSeen = () => ['fun', 'k4', 'fix'].some(x => $('#v-' + x)?.classList.contains('on'));   // (1.3.22: steamy4k too)
function playerFrame() {
    const v = video();
    if (!playerSeen()) return;
    const d = v.duration || 0;
    putText($('#pl-time'), `${fmt(v.currentTime)} / ${fmt(d)}`);
    const at = d ? (v.currentTime / d * 100) + '%' : '0'; if (at !== plAt) { plAt = at; $('#done').style.width = $('#tl-head').style.left = at; }
    if (revealOn()) drawScriptView();
    gapSkipTick();
}
