'use strict';
/* steamytoy – interface. Talks to the Rust side through Tauri; in a normal browser it runs
   with demo data (for layout checks only). */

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

// ------------------------------------------------------------------ boot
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
    listen('vibe', v => { vibeRunning = v; renderVibeState(); });
    listen('audio-state', v => { audioOn = !!v.running; if (v.device) audioDev = v.device; renderVibeState(); renderSound(); });
    listen('audio-level', onAudioLevel);
    listen('output', o => pushMeter(o.v));
    listen('intensity', v => { S.vibe.intensity = v; renderVibe(); });
    listen('stopped', () => { const v = $('#video'); if (!v.paused) v.pause(); });
    // the engine asks when it hasn't heard from the window for 2 s (a minimised window's timers are slow) – no answer for
    // 5 s and it stops the toy (1.4.14)
    listen('alive', () => { invoke('window_alive'); if (!$('#video').paused) sync(); });
    // … which happened: the window hung, or the PC slept. Pause, and tell the engine it's paused – it waits for that
    listen('halted', () => {
        const v = $('#video');
        if (!v.paused) v.pause();
        sync();
        if (Date.now() - haltedAt > 5000) toast('steamytoy hung for a moment or the PC slept, so the toy was stopped. Start it again when you’re ready.', 9000);
        haltedAt = Date.now();
        msg('The toy was stopped');
    });
    // the toy is gone: pause the video at once (the backend already stopped all output)
    listen('toy-lost', () => {
        const v = $('#video');
        if (!v.paused) { v.pause(); msg('Paused – the toy disconnected'); }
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
            const view = shot === 'sound' ? 'vibe' : ['vibe', 'lib', 'fun'].includes(shot) ? shot : 'connect';
            $(`.tab[data-view="${view}"]`)?.click();
            if (shot === 'sound') $('#vb-mode [data-v="sound"], #vb-mode button:last-child')?.click();
            if (shot === 'privacy' || shot === 'about') { openSettings(); $(`#snav button[data-p="${shot}"]`).click(); }
        }
    }
    // quick background check of the library folders a moment after start
    setTimeout(() => resync(true), 2500);
}

// ------------------------------------------------------------------ title bar, tabs, generic switches
// ------------------------------------------------------------------ steamybeat B2 (0.26.0): one panel – Video · How it feels · Timing
function setupB2() {
    const left = document.querySelector('.fun-left'); if (!left || $('#b2-video').children.length) return;
    $('#b2-lockslot').append($('#side-lock'));
    $('#b2-video').append(left.querySelector('[data-card="video"]'));
    $('#b2-feel').prepend($('#fsec-feel'));          // your toy on top …
    $('#b2-feel').append($('#fsec-auto'));           // … the steamyscript under it
    $('#b2-timing').append($('#fsec-timing'));
    // your toy, compact: strength and smoothing side by side, the rarer settings behind "More" (open state remembered)
    const fld = id => $(id)?.closest('.field');
    const two = document.createElement('div'); two.className = 'b2-two';
    const curveF = fld('#ft-curve');
    if (curveF && fld('#ft-str') && fld('#ft-smo')) { curveF.before(two); two.append(fld('#ft-str'), fld('#ft-smo')); }
    const more = (key, title, nodes) => {
        const d = document.createElement('details'); d.className = 'b2-more'; d.id = 'b2-more-' + key;
        d.innerHTML = `<summary><span>${title}</span><em></em></summary><div class="b2-more-b"></div>`;
        nodes.filter(Boolean).forEach(n => d.lastElementChild.append(n));
        d.open = localStorage.getItem('st-b2-more-' + key) === '1';
        d.addEventListener('toggle', () => { try { localStorage.setItem('st-b2-more-' + key, d.open ? '1' : '0'); } catch (_) {} });
        return d;
    };
    const vib = $('#ft-follow')?.closest('.fgroup');
    if (vib) vib.append(more('vib', 'More · always a little, pulse, quiet below, long holds', [fld('#ft-base'), fld('#ft-pulse'), fld('#ft-quiet'), $('#ft-skip'), $('#ft-hold-f')]));
    const pb = $('#ft-inv')?.closest('.fgroup');
    if (pb) { const d = more('play', 'Playback · invert, full range, stop on pause', [...pb.children].filter(n => !n.classList.contains('fg-t'))); pb.replaceChildren(d); }
    $$('#b2-tabs [data-b2]').forEach(b => b.onclick = () => b2Tab(b.dataset.b2));
    $$('#b2-rail [data-b2r]').forEach(b => b.onclick = () => { setFunSide(true); b2Tab(b.dataset.b2r); });
    $('#b2-open').onclick = () => setFunSide(true);
    $('#b2-min').onclick = () => setFunSide(false);
    $('#b2-rail-make').onclick = () => { setFunSide(true); b2Tab('feel'); $('#au-make')?.click(); };
    $('#b2-make').onclick = () => { if ($('#sc-also') && !$('#sc-also').classList.contains('hidden')) $('#sc-also').click(); else autogenFirst?.(); };
    $('#b2-change').onclick = () => { if (!cur) return; setFunShaped(cur.info.key, true); renderFine(); sendParams(true); toast('Your feel settings now change how this funscript plays – the file stays as it was made', 5000); };
    bindGenMode();   // (0.30.0: one app – Classic first, Pro on its tab)
    b2Tab(localStorage.getItem('st-b2-tab') || 'feel', false);
    setInterval(b2Sums, 700);
}
/** steamytoy Pro: steamygen's sidebar (user picked mock-up 2B: "clearer separation", "no tabs", "don't close important
 *  things"). One column in three chapters: 1 AI – what it made and how (the steamyproscript, who leads, the parts with
 *  their scenes and reveals, what it follows, the engines) → 2 Toy – your toy and its timing → 3 Sound tools – they work
 *  on top of the AI script. Nothing in it folds. The minimized rail jumps to a chapter. */
let genHome = null, genTimer = 0;   // where the cards sat before Pro's chapters took them
// 1.4.1 – Classic gets the same column (user: "redesign the classic tab in gen, so it is looking like pro with different
// colors and normal non-AI script creator"): 1 steamyscript – from the music, no AI → 2 Toy → 3 Sound tools, in Classic's
// own colours (violet, green, coral – Pro's are cyan, magenta, amber). `kind` = "pro" / "classic".
function setupGenFlow(kind = 'pro') {
    const st = $('#fun-studio'); if (!st) return;
    if ($('#gen-flow')) { if (st.dataset.gf === kind) return; leaveGenFlow(); }
    const classic = kind === 'classic';
    st.dataset.gf = kind; st.classList.toggle('gf-classic', classic);
    genHome = [];
    const keep = n => { if (n && n.parentNode && !genHome.some(h => h[0] === n)) genHome.push([n, n.parentNode, n.nextSibling]); return n; };
    const ch = (k, n, t, s) => `<div class="gch gch-${k}" id="gch-${k}"><div class="gch-hd"><span class="n">${n}</span><span class="t">${t}</span><span class="s">${s}</span></div><div class="gch-in b2-pane on"></div></div>`;
    const flow = document.createElement('div'); flow.id = 'gen-flow';
    flow.innerHTML = classic
        ? ch('ai', 1, 'steamyscript', 'from the music · no AI') + '<div class="gch-div"></div>' + ch('toy', 2, 'Toy', 'how your toy plays it') + '<div class="gch-div"></div>' + ch('snd', 3, 'Sound tools', 'shape the steamyscript')
        : ch('ai', 1, 'AI', 'what it made, and how') + '<div class="gch-div"></div>' + ch('toy', 2, 'Toy', 'how your toy plays it') + '<div class="gch-div"></div>' + ch('snd', 3, 'Sound tools', 'on top of the AI script');
    $('#b2-tabs').after(flow);
    const rg = $('#b2-rail [data-gch="ai"]'); if (rg) rg.textContent = classic ? 'Script' : 'AI';
    const into = (k, ...n) => n.filter(Boolean).forEach(x => $(`#gch-${k} .gch-in`).append(keep(x)));
    if (classic) {
        into('ai', $('#sc-choice'), $('#b2-own'), $('#fsec-auto'), $('#fsec-video'));
        into('toy', $('#fsec-feel'), $('#b2-timing'));
        const none = document.createElement('div'); none.className = 'gch-none hint';
        none.textContent = 'The sound tools work on a steamyscript – make one above, then tune it here while it plays.';
        into('snd', $('#au-ctrl'), none);
        $('#gch-snd .gch-in').classList.add('studio-card');
        st.classList.add('gen-flow');
        flow.querySelectorAll('details.b2-more, details.au-adv').forEach(d => { d.open = true; });
        flow.querySelectorAll('.pcard.folded').forEach(c => c.classList.remove('folded'));
        $$('#b2-rail [data-gch]').forEach(b => b.onclick = () => { setFunSide(true); requestAnimationFrame(() => $('#gch-' + b.dataset.gch)?.scrollIntoView({ block: 'start' })); });
        clearInterval(genTimer);
        return;
    }
    // the AI's long story and its list sit behind a one-line summary – they open on a click (0.30.0, user: "the pro gen
    // tab should always minimize this long story and AI list and just have a sum up. only i open it it gets fully revealed")
    const more = document.createElement('details'); more.className = 'gn-more'; more.id = 'gn-more';
    more.innerHTML = '<summary><span class="gn-more-t">What the AI saw</span><em id="gn-sum"></em></summary>';
    keep($('#b2-story')); keep($('#b2-ai'));
    more.append(...[$('#b2-story'), $('#b2-ai')].filter(Boolean));
    into('ai', $('#sc-choice'), $('#b2-own'), $('#fsec-auto'));   // (1.0.5: the switch on top – it sat in the folded part)
    $('#gch-ai .gch-in').append(more);
    into('toy', $('#fsec-feel'), $('#b2-timing'));
    // the tools that only shape music parts (the song's parts, its recipes, the beat patterns, edge mode, fills, the
    // stroker's beat strokes) – greyed out with a note when a video has no music part (a normal clip: the bodies lead
    // all the way); everything else in the chapter shapes the bodies' pulses too (grind.rs: the sound tools)
    [$('[data-card="recipe"]'), $('#au-shape'), $('#au-edge'), $('.ap-mix'), $('[data-ap="build_ramp"]')?.closest('.au-sl'),
     $('[data-ap-seg="drop_impact"]')?.closest('.au-sl'), $('[data-ap-seg="breaks"]')?.closest('.au-sl'), $('[data-ap-seg="fills"]')?.closest('.au-sl'),
     ...$$('#fun-studio .ap-str')].filter(Boolean).forEach(x => x.classList.add('mus-only', 'mus-was'));
    const nomus = document.createElement('div'); nomus.className = 'gch-nomus';
    // (always there once a steamyproscript is: it only changes its words – it used to appear and vanish as Balance
    // reached or left "all the bodies", and the chapter below jumped)
    nomus.innerHTML = '<span class="nm-yes"><b>No music parts in this video</b> – the bodies lead all the way. The greyed tools only change music parts; everything else shapes the bodies’ pulses.</span><span class="nm-no">The song tools (recipes, song parts, beat patterns, edge mode, fills) only change the music parts; everything else shapes the bodies’ pulses too.</span>';
    const none = document.createElement('div'); none.className = 'gch-none hint';
    none.textContent = 'The sound tools work on a steamyproscript – make one above, then tune it here while it plays.';
    into('snd', nomus, $('#au-ctrl'), none);
    $('#gch-snd .gch-in').classList.add('studio-card');   // (the sound cards keep their steamyscript-card look)
    st.classList.add('gen-flow');
    // the small "More" parts start open – nothing important behind a click
    flow.querySelectorAll('details.b2-more, details.au-adv').forEach(d => { d.open = true; });
    flow.querySelectorAll('.pcard.folded').forEach(c => c.classList.remove('folded'));
    $$('#b2-rail [data-gch]').forEach(b => b.onclick = () => { setFunSide(true); requestAnimationFrame(() => $('#gch-' + b.dataset.gch)?.scrollIntoView({ block: 'start' })); });
    // the AI part (what it follows, the engines) when the video or its steamyproscript changes – not on a timer (nvidia-smi)
    let aiKey = '';
    clearInterval(genTimer);
    genTimer = setInterval(() => {
        if (!isPro()) return;
        const p = cur?.auto, k = [cur?.info?.key, p?.thrust_src, p?.ai_fps, p?.ai_clips?.length, p?.ai_seen?.length, cur?.autoMap?.leads?.length].join('|');
        if (k !== aiKey && !$('#v-fun').classList.contains('noside')) { aiKey = k; renderAiTab(); const sm = $('#gn-sum'); if (sm) sm.textContent = genSummary(); }
    }, 1000);
}
/** Back to Classic: the cards go back where they were (in reverse order – each one's neighbour is back first) */
function leaveGenFlow() {
    const flow = $('#gen-flow'); if (!flow) return;
    clearInterval(genTimer);
    for (const [n, par, next] of [...(genHome || [])].reverse()) { if (next && next.parentNode === par) par.insertBefore(n, next); else par.appendChild(n); }
    flow.remove(); genHome = null;
    $('#fun-studio').classList.remove('gen-flow', 'gf-classic'); delete $('#fun-studio').dataset.gf;
    $$('#fun-studio .mus-was').forEach(x => x.classList.remove('mus-only', 'mus-was'));
    aiViewSync();   // the live AI view stops with Pro (1.0.3: without writing "off" into its setting)
}
/** The one line on top of the AI's story: how many parts the bodies lead, what follows them, the scenes it saw */
function genSummary() {
    const p = cur?.auto;
    if (!p && cur?.realPath && cur?.autoVersions?.length) return 'The video’s own funscript plays – its steamyscript is one click away, above';
    if (!p || p.engine !== 'gen') return cur?.info ? 'Make a steamyproscript – the AI’s story shows here' : '';
    const L = cur?.autoMap?.leads || [];
    const bits = [L.length ? `${L.length} part${L.length > 1 ? 's' : ''} where the bodies lead` : 'the music leads all the way'];
    const mv = typeof moveLabel === 'function' ? moveLabel(p.thrust_src) : ''; if (mv) bits.push(mv);
    const acts = {}; (p.ai_seen || []).forEach(x => (x || '').split('+').forEach(q => { if (q.startsWith('#')) acts[q.slice(1)] = (acts[q.slice(1)] || 0) + 1; }));
    const top = Object.entries(acts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(a => a[0]);
    if (top.length) bits.push(top.join(', '));
    return bits.join(' · ');
}
/** steamytoy Pro: steamygen (one tab, 0.28.11) – the open page and a script that needs the bodies (grind or gen) */
const actK = () => ['grind', 'gen'].includes($('#v-fun')?.dataset.kind);
const actE = p => p?.engine === 'grind' || p?.engine === 'gen';
function b2Tab(t, persist = true) {
    if ($('#fun-studio')?.classList.contains('gen-flow')) {   // steamytoy Pro: one column, no tabs – everything shown
        $$('#fun-studio .b2-pane').forEach(p => p.classList.add('on'));
        $('#fun-studio').classList.add('b2-feel');
        renderStory();
        requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
        return;
    }
    if (!['video', 'feel', 'timing', 'story', 'ai'].includes(t)) t = 'feel';
    // steamygrind has Story / AI instead of Video (its video card lives in the AI tab), steamybeat the other way round
    const grindK = actK();
    if (grindK && t === 'video') t = 'story';
    if (!grindK && (t === 'story' || t === 'ai')) t = 'feel';   // (1.0.3: Classic has no AI tab – user: "AI things are still visible")
    $$('#b2-tabs [data-b2]').forEach(b => b.classList.toggle('on', b.dataset.b2 === t));
    $$('.b2-pane').forEach(p => p.classList.toggle('on', p.dataset.b2p === t));
    $('#fun-studio').classList.toggle('b2-feel', t === 'feel');
    if (t === 'story') renderStory(); if (t === 'ai') renderAiTab();
    if (persist) try { localStorage.setItem('st-b2-tab', t); } catch (_) {}
    requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
}
/** The tabs' small second line: what's set there (read from the cards' own summaries). */
function b2Sums() {
    const t = id => ($(id)?.textContent || '').trim();
    const put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
    put('#b2-s-video', t('#tab-video-s'));
    put('#b2-s-feel', [cur?.auto ? (t('#tab-recipe-s') !== 'your own' ? t('#tab-recipe-s') : 'steamyscript') : '', t('#tab-feel-s')].filter(Boolean).join(' · '));
    put('#b2-s-timing', t('#tab-timing-s'));
    // a funscript as made: offer to make it your own, where the steamyscript would be
    // (1.3.16, user: "now it plays your generated funscript, but i cant generate another steamyproscript" – the card hid as
    // soon as a feel setting was changed (Invert); now it stays while the video has no steamyscript yet, and only "Change
    // how the funscript plays" needs the file to play as made)
    const pure = typeof funPure === 'function' && funPure();
    const own = !!cur?.script && !cur?.auto && !(cur?.autoVersions || []).length;
    $('#b2-own')?.classList.toggle('hidden', !own);
    $('#b2-change')?.classList.toggle('hidden', !pure);
    { const mk = $('#b2-make'), w = isPro() ? 'steamyproscript' : 'steamyscript'; if (mk && !mk.textContent.includes(w)) mk.lastChild.textContent = `Make a ${w} for it`; }
    // "More": how many of its settings are on
    const on = (sel, test) => { const el = $(sel); return el ? test(el) : false; };
    const nv = [on('#ft-base', e => +e.value > 0), on('#ft-pulse', e => +e.value > 0), on('#ft-quiet', e => +e.value > 0), on('#ft-skip', e => e.classList.contains('s-on'))].filter(Boolean).length;
    const np = ['#ft-inv', '#ft-fill', '[data-set="playback.stop_on_pause"]'].filter(s => $(s)?.classList.contains('s-on')).length;
    put('#b2-more-vib > summary em', nv ? `${nv} on` : 'all off'); put('#b2-more-play > summary em', np ? `${np} on` : 'all off');
    const h = $('#fsec-feel .pcard-h span'); const name = typeof toyName === 'function' && toyName() ? shortName(toyName()) : '';
    if (h) { const v = name ? `Your toy · ${name}` : 'Your toy'; if (h.textContent !== v) h.textContent = v; }
}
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
    $('#rescan').onclick = $('#fh-search').onclick = () => invoke('toy_rescan');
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
    $$('[data-setn-v]').forEach(b => b.textContent = `${Math.round(getP(S, b.dataset.setnV) ?? 0)}${b.dataset.unit || ''}`);
}

// steamyvibe and steamybeat's sidebar lock when no toy is connected (steamylib and the video player stay open);
// after a disconnect they stay open for 3 s, so a quick reconnect changes nothing.
let haltedAt = 0;   // when the engine last stopped everything by itself
let lostSince = 0, lockTimer = null, resumeView = null, lastKind = null;
function locked() {
    if (!toy) return true;
    if (toy.state === 'connected') return false;
    if (toy.state === 'lost') return Date.now() - lostSince > 3000;
    return true;
}

// ---- 0.30.0: one steamytoy again. steamygen (04) has two tabs: Classic (steamybeat as it always was – from the music,
// in seconds) and Pro (the local AI watches the video). Classic always comes first; a video whose steamyscript Pro made
// opens in Pro. Pro can be hidden completely (user: "some people are VERY ALLERGIC when it comes to the word AI").
let genMode = 'classic';
const proHidden = () => { try { return localStorage.getItem('st-pro-hidden') === '1'; } catch (_) { return false; } };
// (1.4.11) Pro counts as set up when its files are here – not only when this window remembers saying yes (user, after a
// fresh start that emptied the window's memory: "it keeps asking me this, I ALREADY HAVE IT")
let PRO_READY = false;
const proOk = () => { if (PRO_READY) return true; try { return localStorage.getItem('st-pro-ok') === '1'; } catch (_) { return false; } };
async function proReadyCheck() {
    try { PRO_READY = !!(await invoke('pro_ready')); } catch (_) {}
    if (PRO_READY) { try { localStorage.setItem('st-pro-ok', '1'); } catch (_) {} }
    return PRO_READY;
}
const isPro = () => genMode === 'pro' && !proHidden();
function bindGenMode() {
    $$('#gen-mode [data-gm]').forEach(b => b.onclick = e => { if (e.target.closest('#gm-info')) return; setGenMode(b.dataset.gm); });
    $('#gm-info').onclick = e => { e.stopPropagation(); openProPop(); };
    $('#pp-stay').onclick = () => { closeProPop(); setGenMode('classic'); };
    $('#pp-hide').onclick = () => {
        try { localStorage.setItem('st-pro-hidden', '1'); } catch (_) {}
        closeProPop(); setGenMode('classic'); applyProHidden();
        toast('Pro is hidden – no AI anywhere. Settings → Playback brings it back.', 6000);
    };
    $('#pp-go').onclick = () => proGo($('#pp-go').dataset.act);
    $('#pp-anyway').onclick = () => proGo('download');
    $('#pp-stop').onclick = () => invoke('pro_models_stop').catch(() => {});
    listen('pro-models', p => { proDl = p; if (p.state !== 'running') proAfterDownload(p); renderProPop(); proTabNote(); });
    listen('pro-speed', x => { proSpeedPct = Math.round(x * 100); renderProPop(); });
    $('#pro-pop').addEventListener('click', e => { if (e.target.id === 'pro-pop') closeProPop(); });
    const sw = $('#set-pro-show');
    if (sw) sw.onclick = e => {
        e.preventDefault();
        const hide = !proHidden();
        try { localStorage.setItem('st-pro-hidden', hide ? '1' : '0'); } catch (_) {}
        if (hide) setGenMode('classic');
        applyProHidden();
    };
    applyProHidden();
    // the tab you picked last time (Classic for everyone who never picked Pro)
    let last = 'classic'; try { last = localStorage.getItem('st-gen-mode') || 'classic'; } catch (_) {}
    if (last === 'pro' && proOk() && !proHidden()) setGenMode('pro', true);
    else { setupGenFlow('classic'); gmChip(); }   // (1.4.1: Classic in its own column too)
    proReadyCheck().then(ok => { if (ok && last === 'pro' && !proHidden() && genMode !== 'pro') setGenMode('pro', true); });
    // the sound behind the script (steamygen's script view)
    $('#sv-wave').onclick = () => { svWave = !svWave; try { localStorage.setItem('st-sv-wave', svWave ? '1' : '0'); } catch (_) {} svWaveBtn(); if (svWave) svWaveLoad(); };
    svWaveBtn();
}
/** Pro hidden: no tab, no AI view, no AI words – steamytoy as it was before Pro */
function applyProHidden() {
    const hid = proHidden();
    document.getElementById('app')?.classList.toggle('pro-hidden', hid);
    aiViewSync();
    $('#set-pro-show')?.classList.toggle('s-on', !hid);
}
/** Classic ↔ Pro. Pro asks first (the pop-up) until it's set up; `quiet`: no pop-up (a video Pro made, "Use Pro") */
function setGenMode(m, quiet = false) {
    if (m === 'pro' && (proHidden() || (!quiet && !proOk()))) { if (!proHidden()) openProPop(); return; }
    genMode = m === 'pro' ? 'pro' : 'classic';
    try { localStorage.setItem('st-gen-mode', genMode); } catch (_) {}   // (1.0.0: the choice sticks – the next video, the next start)
    if (genMode === 'pro') { setupGenFlow('pro'); const sm = $('#gn-sum'); if (sm) sm.textContent = genSummary(); } else { leaveGenFlow(); setupGenFlow('classic'); }
    aiViewSync(); gmChip();
    $$('#gen-mode [data-gm]').forEach(b => b.classList.toggle('on', b.dataset.gm === genMode));
    if ($('#v-fun').classList.contains('on')) show('fun'); else { $('#v-fun').dataset.kind = isPro() ? 'gen' : 'beat'; renderKind?.(); }
    b2Tab(localStorage.getItem('st-b2-tab') || 'feel', false);
    if (cur) { renderAuto?.(); renderGen?.(cur.auto); }
    // (1.4.10) the video has this tab's kind too: it plays now (the tab and what plays always match)
    const want = genMode === 'pro' ? 'pro' : 'classic';
    if (cur && !auFlow && cur.playing && cur.playing !== 'fun' && cur.playing !== want && (cur.alts || []).includes(want)) chooseScript(want);
}
/** 1.4.1 – which script maker is picked, seen from everywhere (user: "It needs to be clear what script creator is selected
 *  at all times, even when you are not in the tab"): a chip on steamygen's tab at the top and a word on the folded rail */
function gmChip() {
    const tab = $('.tab[data-view="fun"]'); if (!tab) return;
    let c = $('#gm-chip'); if (!c) { c = document.createElement('span'); c.id = 'gm-chip'; c.className = 'gm-chip'; tab.querySelector('.i.lock') ? tab.querySelector('.i.lock').before(c) : tab.append(c); }
    const pro = genMode === 'pro' && !proHidden();
    c.className = 'gm-chip ' + (pro ? 'pro' : 'classic'); c.textContent = pro ? 'PRO' : 'Classic';
    c.title = pro ? 'steamygen makes steamyproscripts – a local AI watches the video' : 'steamygen makes steamyscripts from the music – no AI';
    let r = $('#gm-rail'); if (!r) { r = document.createElement('span'); r.id = 'gm-rail'; $('#b2-rail')?.prepend(r); }
    if (r) { r.className = 'gm-rail ' + (pro ? 'pro' : 'classic'); r.textContent = pro ? 'PRO' : 'CLASSIC'; }
}
/** A video Pro made a steamyscript for opens in Pro; otherwise the tab you picked stays (user: "if someone has selected
 *  pro, it should also stick with pro when they open a new video") */
function syncGenMode(o) {
    if (o?.auto?.engine === 'gen' && proOk() && !proHidden() && genMode !== 'pro') setGenMode('pro', true);
    if (svWave) svWaveLoad();
}
// ---- the pop-up: what Pro is, in plain words, what this PC can do, where every file comes from, the download, the
// speed test (1.0.1, user: "No shady thoughts should come over the user when they see the pro popup")
let proC = null, proDl = null, proSpeedPct = null, proSpeedBusy = false;
const proSpeed = () => { try { return JSON.parse(localStorage.getItem('st-pro-speed') || 'null'); } catch (_) { return null; } };
const gb = b => b >= 1e9 ? `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
function closeProPop() { $('#pro-pop').classList.remove('on'); }
async function openProPop() {
    $('#pro-pop').classList.add('on');
    $('#pp-pc').innerHTML = '<div class="r"><span>Your graphics card</span><b class="dim">looking…</b></div>';
    proC = null; renderProPop();
    try { proC = await invoke('pro_check'); } catch (_) {}
    renderProPop();
}
/** The first guess from the graphics card's own memory (every brand, from Windows) – before anything is downloaded */
function proGuess(c) {
    const mb = c?.vram_total || 0, name = c?.gpu_name || '';
    if (!name && !mb) return { cls: 'bad', short: '✗ No graphics card found', mins: 'many hours', why: 'steamytoy found no graphics card of its own – the AI would run on the processor.' };
    if (mb && mb < 6000) return { cls: 'bad', short: '✗ Not strong enough', mins: 'several hours', why: (mb < 1024 ? 'It has no memory of its own (it shares the PC’s), so the AI would run on the processor.' : `It has ${Math.round(mb / 1024)} GB of its own memory.`) + ' Pro needs a graphics card with at least 6 GB of its own – 8 GB or more recommended (an NVIDIA RTX 3060 or better, or a similar AMD card).' };
    if (mb && mb < 14000) return { cls: 'w', short: '✓ Works – slower, without scene words', mins: mb < 10000 ? 'about 30 minutes' : 'about 20 minutes', why: '' };
    return { cls: '', short: '✓ Strong enough', mins: mb >= 20000 ? 'about 10 minutes' : 'about 15 minutes', why: '' };
}
function renderProPop() {
    if (!$('#pro-pop').classList.contains('on')) return;
    const c = proC, L = c?.list, rows = L?.rows || [], dl = proDl, running = !!(dl && dl.state === 'running') || !!c?.downloading;
    const missing = rows.filter(r => !r.here), needCore = rows.some(r => !r.here && r.need === 'core') || (L && !L.ffmpeg_here);
    const g = c ? proGuess(c) : null, sp = proSpeed(), measured = sp && c && sp.gpu === c.gpu_name ? sp : null;
    // your PC
    if (c) {
        const mins = measured ? `<b class="v ${measured.cls}">${measured.text}</b> <span class="hint">(measured on this PC)</span>` : `<b>${g.mins}</b> <span class="hint">(a first guess – the speed test after the download measures it)</span>`;
        $('#pp-pc').innerHTML = `<div class="r"><span>Your graphics card</span><b>${esc(c.gpu_name || 'none found')}${c.vram_total >= 1024 ? ` · ${Math.round(c.vram_total / 1024)} GB of its own` : c.vram_total ? ' · shares the PC’s memory' : ''}</b></div>`
            + `<div class="r"><span>Free disk space</span><b>${L?.free_bytes ? gb(L.free_bytes) : '–'}</b>${L?.missing_bytes ? ` <span class="hint">(Pro needs about ${gb(L.missing_bytes)} more)</span>` : ''}</div>`
            + `<div class="r"><span>A 1-minute clip</span>${mins}</div>`
            + `<div class="r"><span>Verdict</span><b class="v ${measured ? measured.cls : g.cls === 'bad' ? 'w' : g.cls}" style="${g.cls === 'bad' && !measured ? 'color:#ff8a95!important' : ''}">${measured ? measured.short : g.short}</b></div>`;
    }
    // not strong enough – said plainly, before anything is downloaded
    const bad = g?.cls === 'bad' && !measured;
    $('#pp-bad').classList.toggle('hidden', !bad);
    if (bad) $('#pp-bad').innerHTML = `<b>Pro would take ${g.mins} for a 1-minute clip on this PC.</b> ${esc(g.why)} <b style="color:#fff">Classic</b> works perfectly on this PC – best with music videos. You can still download Pro and run the speed test – then you know for sure.`;
    // where every file comes from
    const hostCls = h => /steamycorner/.test(h) ? 'sc' : /github/.test(h) ? 'gh' : /hugging/.test(h) ? 'hf' : /openmmlab/.test(h) ? 'mm' : '';
    const total = rows.reduce((a, r) => a + r.size, 0);
    $('#pp-src-sum').textContent = missing.length ? `${missing.length} file${missing.length > 1 ? 's' : ''} · ${gb(L.missing_bytes)}` : 'all here ✓';
    $('#pp-src').innerHTML = !rows.length ? '' : `<table><tr><th>For</th><th>Made by</th><th>From</th><th>License</th><th style="text-align:right">Size</th></tr>`
        + rows.map(r => `<tr><td><b>${esc(r.what)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</td><td><a data-link="model-page:${esc(r.id)}" title="${esc(r.page)}">${esc(r.maker)}</a></td><td><span class="pp-host ${hostCls(r.host)}">${esc(r.host)}</span></td><td><a data-link="model-license:${esc(r.id)}" title="${esc(r.license_url)}">${esc(r.license)}</a></td>${r.here ? '<td class="ok">✓ here</td>' : `<td class="sz">${gb(r.size)}</td>`}</tr>`).join('')
        + `<tr><td><b>Reads the video</b><small>FFmpeg – the newest build, looked up when it's fetched</small></td><td><a data-link="ffmpeg-page" title="https://github.com/BtbN/FFmpeg-Builds">BtbN (FFmpeg builds)</a></td><td><span class="pp-host gh">github.com</span></td><td><a data-link="ffmpeg-license" title="https://ffmpeg.org/legal.html">LGPL-2.1</a></td>${L?.ffmpeg_here ? '<td class="ok">✓ here</td>' : '<td class="sz">≈ 90 MB</td>'}</tr>`
        + `</table><div class="note">Every file comes from its maker (CoTracker3 as steamycorner's conversion for steamytoy, weights unchanged) and is checked against its fingerprint (SHA-256) before steamytoy uses it – a file that doesn't match is thrown away. Click a maker or a license to read it. The files go into <a data-link="models"><b>${esc(L?.dir || '')}</b></a> – delete them there any time. Total ≈ ${gb(total + (L?.ffmpeg_here ? 0 : 9e7))}.</div>`;
    $$('#pp-src [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    // (1.3.10, user: "this thing should start minimized") – the list stays closed until you open it
    // the download – in the same pop-up
    $('#pp-dl').classList.toggle('hidden', !dl);
    if (dl) {
        const pct = dl.all_size ? Math.min(100, dl.all_got / dl.all_size * 100) : 0, left = dl.speed > 1 ? (dl.all_size - dl.all_got) / dl.speed : 0;
        const nm = id => rows.find(r => r.id === id)?.what || (id === 'ffmpeg' ? 'Reads the video (FFmpeg)' : id);
        $('#pp-dl').innerHTML = `<div class="tot"><span>${dl.state === 'running' ? 'Downloading' : dl.state === 'done' ? '✓ Downloaded and checked' : dl.state === 'stopped' ? 'Stopped – it goes on where it stopped' : 'Some files didn\u2019t come'} · <b>${gb(dl.all_got)}</b> of ${gb(dl.all_size)}${dl.state === 'running' && dl.speed > 1 ? ` · ${gb(dl.speed)}/s · about ${Math.max(1, Math.round(left / 60))} min left` : ''}</span></div>`
            + `<div class="pp-bar"><i style="width:${pct.toFixed(1)}%"></i></div>`
            + (dl.id && dl.state === 'running' ? `<div class="row"><span>${esc(nm(dl.id))}</span><span class="st">${gb(dl.got)} / ${gb(dl.size)}</span><div class="pp-bar"><i style="width:${dl.size ? (dl.got / dl.size * 100).toFixed(1) : 0}%"></i></div></div>` : '')
            + (dl.done || []).map(id => `<div class="row done"><span>${esc(nm(id))}</span><span class="st">✓ checked</span></div>`).join('')
            + (dl.errors || []).map(([id, e]) => `<div class="row err"><span>${esc(nm(id))}<small> – ${esc(e)}${rows.find(r => r.id === id)?.need === 'extra' ? ' · optional – Pro works without it, and it’s fetched next time' : ''}</small></span><span class="st">✗</span></div>`).join('')
            + (dl.state === 'running' ? '<span class="hint">You can close this window – the download goes on (the Pro tab shows how far), and Classic works as usual meanwhile.</span>' : '');
    }
    // the speed test
    const sbox = $('#pp-speed'); sbox.classList.toggle('hidden', !proSpeedBusy && !measured);
    if (proSpeedBusy) sbox.innerHTML = `<b>Testing your PC…</b> the AI looks at a 10-second test picture and is timed. The picture is made on your PC right now (moving colour bars, no real video, nothing downloaded) and deleted afterwards ${proSpeedPct != null ? `· ${proSpeedPct} %` : ''}<div class="pp-bar"><i style="width:${proSpeedPct || 0}%"></i></div>`;
    else if (measured) sbox.innerHTML = `<span class="big ${measured.cls}">${measured.text}</span><span>for a <b>1-minute clip</b> on this PC – measured once with a 10-second test picture made on your PC (moving colour bars, no real video) and kept. It's tested again when the graphics card changes.</span>`;
    // the buttons
    const ready = rows.length && !needCore;
    let act = 'use', label = proOk() ? 'Open Pro' : 'Use Pro';
    // (1.3.14) only optional files missing and they just failed (CoTracker not on GitHub yet): Pro goes on without them
    const extrasFailed = ready && missing.length && missing.every(r => r.need !== 'core') && dl?.state === 'error';
    if (running) { act = 'bg'; label = 'Close – keep downloading'; }
    else if (!ready || (missing.length && !extrasFailed)) { act = 'download'; label = `Download ${gb(L?.missing_bytes || 0)} and test`; }
    else if (!measured && !proSpeedBusy) { act = 'test'; label = 'Test the speed'; }
    if (bad && act === 'download') { act = 'stay'; label = 'Stay with Classic'; }
    $('#pp-go').dataset.act = act; $('#pp-go').textContent = label; $('#pp-go').disabled = proSpeedBusy || !c;
    $('#pp-anyway').classList.toggle('hidden', !(bad && (!ready || missing.length) && !running));
    $('#pp-stop').classList.toggle('hidden', !running);
    $('#pp-stay').classList.toggle('hidden', act === 'stay');
}
function proGo(act) {
    if (act === 'stay') { closeProPop(); setGenMode('classic'); return; }
    if (act === 'bg') { closeProPop(); return; }
    if (act === 'download') {
        proDl = { state: 'running', all_got: 0, all_size: proC?.list?.missing_bytes || 0, done: [], errors: [] }; renderProPop(); proTabNote();
        invoke('pro_models_download').catch(e => { proDl = { ...(proDl || {}), state: 'error', errors: [['', String(e?.message || e)]] }; renderProPop(); });
        return;
    }
    if (act === 'test') { proSpeedTest(); return; }
    try { localStorage.setItem('st-pro-ok', '1'); } catch (_) {}
    closeProPop(); setGenMode('pro', true);
}
/** After the download: check again what's here, then the speed test right away */
async function proAfterDownload(p) {
    try { proC = await invoke('pro_check'); } catch (_) {}
    await proRecheck();   // (1.4.10) FFmpeg and the models are here now – Make in Pro asked for them again until a restart
    if (p.state === 'done' && !proSpeedBusy) proSpeedTest();
    renderProPop();
}
async function proSpeedTest() {
    if (proSpeedBusy) return;
    proSpeedBusy = true; proSpeedPct = 0; renderProPop();
    try {
        const secs = await invoke('pro_speedtest'), perMin = secs * 6, m = Math.round(perMin / 60);
        const cls = perMin <= 25 * 60 ? '' : perMin <= 90 * 60 ? 'w' : 'bad';
        const text = perMin < 3600 ? `≈ ${Math.max(1, m)} min` : `≈ ${(perMin / 3600).toFixed(1)} hours`;
        const short = cls === '' ? '✓ Everything runs' : cls === 'w' ? '✓ Runs – slowly' : '✗ Too slow for Pro – Classic works best on this PC';
        localStorage.setItem('st-pro-speed', JSON.stringify({ gpu: proC?.gpu_name || '', perMin, text, cls, short, at: Date.now() }));
    } catch (e) { toast(`The speed test didn't run: ${String(e?.message || e)}`, 6000); }
    proSpeedBusy = false; proSpeedPct = null; renderProPop();
}
/** The Pro tab shows how far the download is while the window is closed */
function proTabNote() {
    const b = $('#gen-mode [data-gm="pro"]'); if (!b) return;
    let n = b.querySelector('.gm-dl');
    const on = proDl?.state === 'running';
    if (!on) { n?.remove(); return; }
    if (!n) { n = document.createElement('span'); n.className = 'gm-dl'; b.append(n); }
    n.textContent = `${proDl.all_size ? Math.round(proDl.all_got / proDl.all_size * 100) : 0} %`;
}

function show(v) {
    if (v === 'vibe' && locked()) { toast('Connect a toy first. steamyvibe unlocks as soon as one is found.'); return; }
    const kind = v === 'fun' ? (isPro() ? 'gen' : 'beat') : null;   // steamytoy Pro: 04 is steamygen
    // (steamygen's video card lives in its AI chapter)
    if (kind === 'gen' && $('#v-fun').dataset.kind !== 'gen') { const vc = document.querySelector('#fun-studio [data-card="video"]'); if (vc) $('#b2-ai')?.append(vc); }
    if (kind === 'beat') { const vc = document.querySelector('#fun-studio [data-card="video"]'); if (vc && vc.parentNode !== $('#b2-video')) $('#b2-video')?.append(vc); }
    if (kind) { $('#v-fun').dataset.kind = kind; if (cur?.info?.key) { try { localStorage.setItem('st-tab-' + cur.info.key, kind); } catch (_) {} } }
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    $$('.view').forEach(m => m.classList.toggle('on', m.id === 'v-' + v));
    { const tp = $('#tab-gen-prog'), tb = $('.tab[data-view="fun"]');   // (1.3.7) the making badge: only away from steamygen
      if (tp && tb && !tp.classList.contains('done')) { const making = !!auFlow; tp.classList.toggle('hidden', !making || !tp.textContent); tb.classList.toggle('making', making); } }   // (1.3.22: also on the tab itself)
    if (kind && typeof renderKind === 'function') renderKind();
    if (v === 'lib') renderLibrary();
    if (v === 'fun') requestAnimationFrame(drawHeat);
    if (v === 'vibe') requestAnimationFrame(drawSed);
    // 05 steamyedit borrows the video (and the steamyhelper) while it's open
    if (typeof edEnter === 'function') { if (v === 'edit') edEnter(); else edLeave(); }
    // 06 steamy4k borrows the whole player (the picture, the script view, the controls) – after steamyedit gave it back
    if (typeof k4Enter === 'function') { if (v === 'k4') k4Enter(); else k4Leave(); }
}

// ------------------------------------------------------------------ 01 connect
function toyName() { return toy?.toy?.name || toy?.lost || ''; }
function toyKind() {
    if (toy?.toy) return toy.toy.kind;
    if (toy?.lost && S.toys[toy.lost]) return S.toys[toy.lost].kind;
    return '';
}
function tset() {
    const n = toyName();
    if (!n) return { kind: 'vibrate', max_vibe: 1, stroke_min: 5, stroke_max: 95, speed_limit: .8 };
    if (!S.toys[n]) S.toys[n] = { kind: toyKind() || 'vibrate', nickname: '', max_vibe: 1, stroke_min: 5, stroke_max: 95, speed_limit: .8, last_connected: 0 };
    return S.toys[n];
}
/** A Handy among the remembered toys (or the one just lost)? It needs its Action button after every disconnect. */
const handyKnown = () => /handy/i.test(toy?.lost || '') || Object.keys(S?.toys || {}).some(n => /handy/i.test(n));
const shortName = n => (n || '').replace(/^Lovense\s+/i, '').replace(/^The\s+/i, '');

// The state line of the toy card, with the search countdown (searches stop after a minute).
function renderSearchState() {
    const st = toy.state, t = toy.toy;
    const left = toy.search_ends ? Math.max(0, Math.round(toy.search_ends - Date.now() / 1000)) : 0;
    const more = left ? ` · ${left} s left` : '';
    $('#a-state').textContent = st === 'connected' ? (t.sim ? 'Connected (simulated)' : 'Connected')
        : st === 'lost' && toy.by_you ? 'Disconnected · press Search again to connect it again'
        : st === 'lost' ? (toy.paused ? 'Lost (switched off?) · stopped waiting. Switch it on, then search again.' : `Lost (switched off?) · waiting for it to come back${more}`)
        : st === 'starting' ? 'Starting the toy engine…'
        : toy.paused ? 'Nothing found within a minute. Switch your toy on, then search again.'
        : `Switch your toy on. steamytoy is looking${more}`;
}

function renderToy() {
    if (!toy) return;
    const st = toy.state, t = toy.toy, kind = toyKind();
    document.getElementById('app').dataset.toy = kind || 'none';
    if (kind !== lastKind) {
        // vibrator ↔ stroker: steamyvibe switches its editor, triggers show the other pattern
        lastKind = kind;
        renderTriggers(); pvStart = performance.now();
        if (kind) autoFollowToy();
        if (typeof renderLibrary === 'function' && document.getElementById('v-lib')?.classList.contains('on')) renderLibrary();
        requestAnimationFrame(drawSed);
    }
    // title bar
    const hdot = $('#hdr-dot'), htxt = $('#hdr-txt');
    if (st === 'connected') {
        hdot.className = 'dot ok';
        htxt.textContent = `${shortName(t.name)}${t.battery != null ? ` · ${t.battery} %` : ''}`;
    } else if (st === 'lost') { hdot.className = 'dot lost'; htxt.textContent = `${shortName(toy.lost)} · ${toy.by_you ? 'disconnected' : 'lost'}`; }
    else if (toy.paused) { hdot.className = 'dot'; htxt.textContent = 'Search paused'; }
    else { hdot.className = 'dot scan'; htxt.textContent = st === 'starting' ? 'Starting…' : 'Searching…'; }

    // active card
    const card = $('#active');
    card.classList.toggle('on', st === 'connected');
    card.classList.toggle('lost', st === 'lost');
    const name = t?.name || toy.lost;
    $('#a-label').textContent = name ? 'Active toy' : toy.paused ? 'No toy found' : 'Looking for a toy';
    $('#a-name').textContent = name || (toy.paused ? 'Search paused' : 'Searching…');
    $('#a-pic').innerHTML = icon(kind === 'stroke' ? 'i-stroke' : kind === 'vibrate' ? 'i-wave' : 'i-bt');
    $('#a-dot').className = 'dot ' + (st === 'connected' ? 'ok' : st === 'lost' ? 'lost' : toy.paused ? '' : 'scan');
    renderSearchState();
    renderFindHelp();
    const tested = name && /gush 2|handy 2 pro/i.test(name);
    $('#a-tested').classList.toggle('hidden', !name || !tested);
    $('#a-untested').classList.toggle('hidden', !name || tested || t?.sim);
    $('#a-actions').classList.toggle('hidden', st !== 'connected');
    // what steamytoy drives on this toy – and what it leaves alone (toys with more functions);
    // while searching, for Handy owners: how to get it back into Bluetooth mode
    const uses = st === 'connected' && t?.uses ? t.uses : '';
    const handyTip = st !== 'connected' && st !== 'starting' && handyKnown();
    $('#a-uses').classList.toggle('hidden', !uses && !handyTip);
    $('#a-uses').innerHTML = uses ? `Uses <b>${esc(uses)}</b>${t.unused?.length ? ` · <span data-help="steamytoy only drives what it was made for. The other functions stay off. Stop still stops everything on the toy.">leaves alone</span>: ${esc(t.unused.join(', '))}` : ''}`
        : handyTip ? '<b>The Handy:</b> hold its Action button to switch it back to Bluetooth mode – it leaves Bluetooth mode whenever a connection ends.' : '';
    
    $('#a-meta').classList.toggle('hidden', !name);
    $('#a-indet').classList.toggle('hidden', st === 'connected' || !!toy.paused);
    $('#a-test').innerHTML = kind === 'stroke' ? `${icon('i-stroke')}Test stroke` : `${icon('i-zap')}Test buzz`;
    const ts = tset();
    $('#m1').textContent = st === 'connected' && t.battery != null ? `${t.battery} %` : st === 'connected' ? 'not reported' : '–';
    tipHelp($('#m1'), st === 'connected' && t.battery == null ? "This toy doesn't send its battery level over Bluetooth." : '');
    $('#hello-l').textContent = kind === 'stroke' ? 'Short move on connect' : 'Short buzz on connect';
    $('#m3').textContent = name ? fmtMs(ts.latency_ms ?? 0) : '–';
    $('#m2').textContent = kind === 'stroke' ? `${Math.round(ts.stroke_min)}–${Math.round(ts.stroke_max)} · ${Math.round(ts.speed_limit * 100)} %` : `${Math.round(ts.max_vibe * 100)} %`;
    $('#m4').textContent = st === 'connected' ? `since ${clock(t.since)}` : st === 'lost' ? `lost at ${clock(toy.lost_at)}` : '–';

    // the left button: search again – or, with a toy connected, look for a second one
    const rs = $('#rescan'), left = toy.search_ends ? Math.max(0, Math.round(toy.search_ends - Date.now() / 1000)) : 0;
    rs.innerHTML = `${icon('i-refresh')}${st === 'connected' ? (toy.looking ? `Looking for another toy… ${left} s` : 'Look for another toy') : 'Search again'}`;
    rs.title = st === 'connected' ? 'Scans for a minute. A second toy you switch on then asks whether to switch to it.' : '';
    rs.disabled = !!toy.looking;
    // second toy
    $('#notice').classList.toggle('hidden', !toy.pending);
    $('#notice-txt').innerHTML = toy.pending ? `<b>${esc(toy.pending)}</b> is on too. Switch to it?` : '';

    // my toys
    const entries = Object.entries(S.toys).sort((a, b) => b[1].last_connected - a[1].last_connected);
    $('#mytoys').innerHTML = entries.length ? entries.map(([n, x]) => {
        const status = (t && t.name === n) ? '<i class="dot ok"></i>Active'
            : (toy.lost === n) ? '<i class="dot lost"></i>Lost'
            : (toy.pending === n) ? '<i class="dot scan"></i>On, not used' : esc(when(x.last_connected));
        return `<div class="mytoy"><div class="ic">${icon(x.kind === 'stroke' ? 'i-stroke' : 'i-wave')}</div>
            <div class="what">${esc(n)}<small>${x.kind === 'stroke' ? 'Stroke' : 'Vibrate'} · ${/gush 2|handy 2 pro/i.test(n) ? 'tested' : 'untested'}</small></div>
            <span class="st">${status}</span></div>`;
    }).join('') : '<div class="hint">Toys you connect are remembered here, with their settings.</div>';

    // log
    const ol = $('#log');
    const atBottom = ol.scrollTop + ol.clientHeight >= ol.scrollHeight - 4;
    const lines = toy.log.concat(diagLog).sort((a, b) => a.t - b.t);
    ol.innerHTML = lines.map(l => `<li><time>${new Date(l.t * 1000).toTimeString().slice(0, 8)}</time><span class="${esc(l.level)}">${esc(l.msg)}</span></li>`).join('');
    if (atBottom) ol.scrollTop = ol.scrollHeight;

    // tabs
    if (st === 'lost' && !lostSince) {
        lostSince = Date.now();
        clearTimeout(lockTimer); lockTimer = setTimeout(renderToy, 3100);
    }
    if (st !== 'lost') lostSince = 0;
    const lk = locked();
    $('.tab[data-view="vibe"]').classList.toggle('locked', lk);
    $('#v-fun').classList.toggle('notoy', lk);
    const curView = $$('.view').find(m => m.classList.contains('on'))?.id.slice(2);
    if (lk && curView === 'vibe') { resumeView = curView; show('connect'); }
    // reconnected: go back to where you were (the video stays paused)
    if (st === 'connected' && resumeView) { const v = resumeView; resumeView = null; show(v); }
    renderVibe();
    renderFunToy();
}

// Bluetooth diagnostics from Buttplug's own log: which devices are nearby, and its warnings
const btSeen = new Map();   // peripheral id → name
const diagLog = [];
let btAdapterMissing = false, diagRaf = 0;
function onEngineLog(p) {
    const msg = String(p?.message || '').replace(/^(\[[^\]]*\])+\s*/, '');
    const m = msg.match(/Device (.*) \(PeripheralId\(([^)]*)\)\) found/);
    if (m) {
        const name = m[1].trim(), id = m[2];
        if (!btSeen.has(id) || (name && !btSeen.get(id))) { btSeen.set(id, name); renderBtSeen(); }
        return;
    }
    if (/adapter not found/i.test(msg)) { btAdapterMissing = true; renderBtSeen(); }
    if (/adapter found/i.test(msg) && !/not found/i.test(msg)) { btAdapterMissing = false; renderBtSeen(); }
    // Buttplug warnings / errors (level 4 = warn, 5 = error) go into the visible log
    if (p?.level >= 4 && !/DeviceListReceived dropped/.test(msg)) {
        diagLog.push({ t: Date.now() / 1000, level: 'warn', msg: 'Bluetooth: ' + msg.slice(0, 220) });
        if (diagLog.length > 30) diagLog.shift();
        if (!diagRaf) diagRaf = requestAnimationFrame(() => { diagRaf = 0; renderToy(); });
    }
}
let btT;
function renderBtSeen() {
    clearTimeout(btT);
    btT = setTimeout(() => {
        const el = $('#bt-seen'); if (!el) return;
        if (btAdapterMissing) { el.innerHTML = '<span class="warn-t">Bluetooth adapter not found. Is Bluetooth switched on?</span>'; return; }
        // other people's device names stay hidden – only toy names are shown
        const toyish = btToySignals();
        el.innerHTML = `Bluetooth sees <b>${btSeen.size}</b> device${btSeen.size === 1 ? '' : 's'} nearby`
            + (toyish.length ? ` · <span class="toyhit">toy signals: ${toyish.map(esc).join(', ')}</span>` : ' · no toy signal yet');
        renderFindHelp();
    }, 150);
}
const btToySignals = () => [...new Set([...btSeen.values()].filter(n => n && /^(LVS|OHD|Lovense|The Handy|Handy)/i.test(n.trim())))].sort();

// After a search found nothing: what steamytoy saw decides which help step comes first.
function renderFindHelp() {
    const box = $('#findhelp'); if (!box || !toy) return;
    const on = !!toy.paused && toy.state !== 'connected' && !toy.by_you;
    box.classList.toggle('hidden', !on);
    if (!on) return;
    const toys = btToySignals(), n = btSeen.size;
    let lead, hot;
    if (btAdapterMissing) { lead = 'Windows reports no Bluetooth adapter – Bluetooth is probably switched off, or its driver is missing.'; hot = ['bt', 'driver']; }
    else if (toys.length) { lead = `steamytoy saw a toy signal (${toys.join(', ')}), but it didn't connect – usually something else is holding the toy, or it's paired in Windows.`; hot = ['held', 'paired']; }
    else if (!n) { lead = "Bluetooth didn't see a single device nearby – that points to Bluetooth itself (switched off, or a driver problem) rather than the toy."; hot = ['bt', 'driver']; }
    else { lead = `Bluetooth works (it sees ${n} device${n === 1 ? '' : 's'} nearby), but none of them was a toy – it's probably off, busy with another app or phone, or out of reach.`; hot = ['toy', 'held', 'near']; }
    if (handyKnown() && !hot.includes('toy')) hot = ['toy', ...hot];
    $('#fh-lead').textContent = lead;
    $$('#findhelp .fh-steps li').forEach(li => li.classList.toggle('hot', hot.includes(li.dataset.k)));
}

// ------------------------------------------------------------------ 02 steamyvibe
function bindVibe() {
    $('#vb-start').onclick = () => {
        if (soundMode()) { audioOn ? invoke('audio_stop') : startSound(); return; }
        if (vibeRunning) invoke('vibe_stop'); else invoke('vibe_start', { pattern: playName() });
    };
    $$('#vb-mode button').forEach(b => b.onclick = () => {
        const m = b.dataset.m;
        if ((S.vibe.mode || 'patterns') === m) return;
        if (m === 'sound' && vibeRunning) invoke('vibe_stop');
        if (m !== 'sound' && audioOn) invoke('audio_stop');
        S.vibe.mode = m; save(); renderVibe();
    });
    bindSound();
    const bindR = (id, apply) => $(id).addEventListener('input', e => { apply(+e.target.value); save(); renderVibe(); renderToy(); });
    bindR('#vb-int', v => { if (toyKind() === 'stroke') S.vibe.stroke_tempo = v; else S.vibe.intensity = v; });
    bindR('#vb-smooth', v => { S.vibe.stroke_smooth = v / 100; drawSed(); });
    bindR('#vb-cap', v => { const t = tset(); if (toyKind() === 'stroke') t.speed_limit = v / 100; else t.max_vibe = v / 100; });
    bindR('#vb-lo', v => { const t = tset(); t.stroke_min = Math.min(v, t.stroke_max - 5); });
    bindR('#vb-hi', v => { const t = tset(); t.stroke_max = Math.max(v, t.stroke_min + 5); });
    // two handles on one track: the one nearer to the click moves (both inputs overlap)
    $('#vb-range').addEventListener('pointerdown', e => {
        if (e.target.tagName === 'INPUT') return;
        const r = e.currentTarget.getBoundingClientRect(), v = (e.clientX - r.left) / r.width * 100, t = tset();
        if (Math.abs(v - t.stroke_min) < Math.abs(v - t.stroke_max)) t.stroke_min = Math.min(Math.round(v), t.stroke_max - 5);
        else t.stroke_max = Math.max(Math.round(v), t.stroke_min + 5);
        save(); renderVibe(); renderToy();
    });
    bindR('#vb-ramp', v => S.vibe.ramp_ms = v);
    bindR('#vb-sess', v => S.vibe.session_min = v);
    $('#tr-add').onclick = () => {
        const t = { id: 't' + Date.now(), key: '', action: 'hold', pattern: S.vibe.pattern, stroke_pattern: S.vibe.stroke_pattern || 'Steady', level: 0 };
        S.triggers.push(t); openTrig = t.id; save(); renderTriggers(); startCapture(t.id);
    };
    // editor
    const steps = [50, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
    $('#ed-step').innerHTML = steps.map(s => `<option value="${s}">${s} ms</option>`).join('');
    $('#ed-count').innerHTML = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48].map(s => `<option value="${s}">${s}</option>`).join('');
    // every change in the editor is saved right away (and a running pattern picks it up live)
    $('#ed-step').onchange = e => { edit.step_ms = +e.target.value; commitEdit(); };
    $('#ed-count').onchange = e => {
        const n = +e.target.value, old = edit.steps;
        edit.steps = Array.from({ length: n }, (_, i) => old[Math.floor(i * old.length / n)] ?? 50);
        drawBars(); commitEdit();
    };
    $('#ed-loop').onclick = e => { e.preventDefault(); edit.looped = !edit.looped; $('#ed-loop').classList.toggle('s-on', edit.looped); commitEdit(); };
    $('#ed-name').addEventListener('change', renamePattern);
    $('#ed-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#ed-new').onclick = duplicatePattern;
    $('#ed-reset').onclick = () => {
        const d = BUILTIN.find(b => b[0] === editOrig);
        if (!d) return;
        edit.step_ms = d[1]; edit.steps = [...d[2]]; edit.looped = true;
        commitEdit(); renderEditor(); toast(`${editOrig} reset to its original steps`);
    };
    $('#ed-del').onclick = () => {
        if (edit.builtin) return;
        S.patterns = S.patterns.filter(p => !(p.name === editOrig && isVibePat(p)));
        S.triggers.forEach(t => { if (t.pattern === editOrig) t.pattern = 'Steady'; });
        S.vibe.pattern = 'Steady'; save(); renderPatterns(); renderEditor(); renderTriggers();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.pattern });
    };
    const bars = $('#bars');
    let drawing = false;
    const paint = e => {
        if (edit.name === 'Random') return;
        const r = bars.getBoundingClientRect();
        const x = clamp((e.clientX - r.left - 10) / (r.width - 20), 0, .9999);
        const y = clamp(1 - (e.clientY - r.top - 10) / (r.height - 20), 0, 1);
        edit.steps[Math.floor(x * edit.steps.length)] = Math.round(y * 20) * 5;
        drawBars();
    };
    bars.addEventListener('pointerdown', e => { drawing = true; bars.setPointerCapture(e.pointerId); paint(e); });
    bars.addEventListener('pointermove', e => { if (drawing) paint(e); });
    bars.addEventListener('pointerup', () => { if (drawing) commitEdit(); drawing = false; });
    // meter canvas
    requestAnimationFrame(drawMeter);
}

function renderVibe() {
    if (!S) return;
    const kind = toyKind(), t = tset();
    const v = kind === 'stroke' ? (S.vibe.stroke_tempo ?? 100) : S.vibe.intensity;
    $('#vb-title').textContent = kind === 'stroke' ? 'Tempo' : 'Intensity';
    $('#vb-int-l').textContent = kind === 'stroke' ? 'Tempo' : 'Intensity';
    const lo = Math.round(t.stroke_min), hi = Math.round(t.stroke_max);
    $('#vb-lo').value = lo; $('#vb-hi').value = hi;
    $('#vb-dsel').style.left = lo + '%'; $('#vb-dsel').style.right = (100 - hi) + '%';
    $('#vb-range-v').textContent = `${lo} – ${hi}`;
    const sm = Math.round((S.vibe.stroke_smooth ?? .5) * 100);
    setRange($('#vb-smooth'), sm); $('#vb-smooth-v').textContent = sm < 10 ? 'sharp' : sm < 45 ? 'light' : sm < 80 ? 'medium' : 'very smooth';
    tipHelp($('#vb-int-l'), kind === 'stroke' ? '100 %: the pattern plays as drawn. Lower: slower.' : '');
    $('#ed-hint').textContent = kind === 'stroke' ? 'bar height = position of the stroker · draw with the mouse' : 'bar height = strength · draw with the mouse';
    $('#vb-toy').textContent = shortName(toyName());
    setRange($('#vb-int'), v); $('#vb-int-v').textContent = v + ' %';
    const cap = kind === 'stroke' ? Math.round(t.speed_limit * 100) : Math.round(t.max_vibe * 100);
    $('#vb-cap-l').textContent = kind === 'stroke' ? 'Speed limit' : 'Max vibration';
    setRange($('#vb-cap'), cap); $('#vb-cap-v').textContent = cap + ' %';
    setRange($('#vb-ramp'), S.vibe.ramp_ms); $('#vb-ramp-v').textContent = S.vibe.ramp_ms ? (S.vibe.ramp_ms / 1000).toFixed(1) + ' s' : 'off';
    setRange($('#vb-sess'), S.vibe.session_min); $('#vb-sess-v').textContent = S.vibe.session_min ? S.vibe.session_min + ' min' : 'off';
    const sm2 = soundMode();
    document.getElementById('app').dataset.vmode = sm2 ? 'sound' : 'patterns';
    $$('#vb-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === (sm2 ? 'sound' : 'patterns')));
    if (sm2) { $('#vb-title').textContent = 'Sound'; renderSound(); }
    else {
        $('#g-num').textContent = v;
        $('#g-arc').setAttribute('stroke-dasharray', `${(202.6 * v / 100).toFixed(1)} 270.2`);
    }
    renderVibeState();
}

// ------------------------------------------------------------------ sound mode (audio-reactive)
const AUDIO_DEFAULTS = { source: 'system', device: '', freq_lo: 20, freq_hi: 200, sensitivity: .5, strength: .9, smoothing: .3, beats: .5 };
const soundMode = () => S?.vibe?.mode === 'sound';
const aud = () => (S.audio = { ...AUDIO_DEFAULTS, ...(S.audio || {}) });
async function startSound() {
    $('#snd-hint').textContent = 'Opening the audio device…';
    try { await invoke('audio_start', { params: aud() }); }
    catch (e) { $('#snd-hint').innerHTML = `<span class="err-t">●</span> ${esc(e?.message || e)}`; toast(String(e?.message || e)); }
}
let audioParamsT = null;
function soundChanged() {
    save(); renderSound();
    clearTimeout(audioParamsT);
    audioParamsT = setTimeout(() => invoke('audio_params', { params: aud() }).catch(e => toast(String(e))), 60);
}
function bindSound() {
    $$('#snd-src button').forEach(b => b.onclick = () => { if (aud().source === b.dataset.v) return; aud().source = b.dataset.v; aud().device = ''; soundChanged(); loadAudioDevices(); });
    // which microphone / which speaker: the list is read again whenever it's opened (headsets come and go)
    $('#snd-devsel').addEventListener('mousedown', loadAudioDevices);
    $('#snd-devsel').addEventListener('change', e => { aud().device = e.target.value; soundChanged(); });
    loadAudioDevices();
    $$('#snd-pre button').forEach(b => b.onclick = () => { const a = aud(); a.freq_lo = +b.dataset.lo; a.freq_hi = +b.dataset.hi; soundChanged(); });
    $('#snd-flo').addEventListener('input', e => {
        const a = aud(); a.freq_lo = Math.round(hzFromSlider(+e.target.value));
        if (a.freq_hi < a.freq_lo * 1.25) a.freq_hi = Math.min(4000, Math.round(a.freq_lo * 1.25));
        soundChanged();
    });
    $('#snd-fhi').addEventListener('input', e => {
        const a = aud(); a.freq_hi = Math.round(hzFromSlider(+e.target.value));
        if (a.freq_lo > a.freq_hi / 1.25) a.freq_lo = Math.max(20, Math.round(a.freq_hi / 1.25));
        soundChanged();
    });
    const map = { '#snd-sens': 'sensitivity', '#snd-str': 'strength', '#snd-smooth': 'smoothing', '#snd-beats': 'beats' };
    Object.entries(map).forEach(([id, k]) => $(id).addEventListener('input', e => { aud()[k] = +e.target.value / 100; soundChanged(); }));
}
let audioDevs = { mic: null, list: [] };
async function loadAudioDevices() {
    const mic = aud().source === 'mic';
    try { audioDevs = { mic, list: await invoke('audio_devices', { mic }) || [] }; } catch (e) { audioDevs = { mic, list: [] }; }
    renderAudioDevices();
}
function renderAudioDevices() {
    const sel = $('#snd-devsel'), a = aud(), mic = a.source === 'mic';
    if (audioDevs.mic !== mic) return;
    const def = audioDevs.list.find(d => d.default);
    const known = audioDevs.list.some(d => d.id === a.device);
    const opts = [`<option value="">Windows default${def ? ' – ' + esc(def.name) : ''}</option>`]
        .concat(audioDevs.list.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`));
    if (a.device && !known) opts.push(`<option value="${esc(a.device)}">Not connected – uses the default</option>`);
    sel.innerHTML = opts.join('');
    sel.value = a.device || '';
}
function renderSound() {
    if (!S) return;
    const a = aud();
    $$('#snd-src button').forEach(b => b.classList.toggle('on', b.dataset.v === a.source));
    setRange($('#snd-flo'), Math.round(sliderFromHz(a.freq_lo))); $('#snd-flo-v').textContent = fmtHz(a.freq_lo);
    setRange($('#snd-fhi'), Math.round(sliderFromHz(a.freq_hi))); $('#snd-fhi-v').textContent = fmtHz(a.freq_hi);
    $('#snd-freq-v').textContent = `${fmtHz(a.freq_lo)} – ${fmtHz(a.freq_hi)}`;
    $$('#snd-pre button').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - a.freq_lo) < 1 && Math.abs(+b.dataset.hi - a.freq_hi) < 1));
    const pc = x => Math.round(x * 100);
    setRange($('#snd-sens'), pc(a.sensitivity)); $('#snd-sens-v').textContent = pc(a.sensitivity) + ' %';
    setRange($('#snd-str'), pc(a.strength)); $('#snd-str-v').textContent = pc(a.strength) + ' %';
    setRange($('#snd-smooth'), pc(a.smoothing)); $('#snd-smooth-v').textContent = a.smoothing < .2 ? 'at once' : a.smoothing < .5 ? 'quick' : a.smoothing < .8 ? 'slow' : 'very slow';
    setRange($('#snd-beats'), pc(a.beats)); $('#snd-beats-v').textContent = a.beats < .25 ? 'only clear ones' : a.beats < .6 ? 'most' : a.beats < .85 ? 'many' : 'every little one';
    $('#snd-dev').textContent = audioOn ? `listening · ${audioDev}` : 'not listening';
    if (audioOn) $('#snd-hint').textContent = toyKind() === 'stroke' ? 'One stroke per beat – louder beats make longer strokes.' : 'The vibration follows how loud the pink frequencies are.';
    else if (!/err-t|Opening/.test($('#snd-hint').innerHTML)) $('#snd-hint').textContent = "Press Start, then play something. The volume doesn't matter – steamytoy adapts to it.";
    const spec = $('#snd-spec');
    if (spec.children.length !== BANDS.length) {
        spec.innerHTML = BANDS.map(b => `<i><b></b><span>${fmtHz(b[0])}</span></i>`).join('');
        sndPeak = -60;
    }
    const used = ([x, y]) => Math.min(Math.log(y), Math.log(a.freq_hi)) - Math.max(Math.log(x), Math.log(a.freq_lo)) > 0;
    [...spec.children].forEach((el, j) => {
        el.classList.toggle('on', used(BANDS[j]));
        if (!audioOn) el.firstChild.style.transform = 'scaleY(.04)';
    });
}
let sndPeak = -60, sndBeat = 0, sndBeatT = null;
function onAudioLevel(e) {
    if (!soundMode() || !audioOn) return;
    // bars: dB relative to the loudest band lately (slowly fading), 45 dB tall
    const mx = Math.max(...e.bands);
    sndPeak = Math.max(mx, sndPeak - 0.15);
    const spec = $('#snd-spec');
    [...spec.children].forEach((el, j) => {
        el.firstChild.style.transform = `scaleY(${Math.max(.03, Math.min(1, (e.bands[j] - (sndPeak - 45)) / 45)).toFixed(3)})`;
    });
    if (e.beat !== sndBeat) {
        sndBeat = e.beat; spec.classList.add('beat');
        clearTimeout(sndBeatT); sndBeatT = setTimeout(() => spec.classList.remove('beat'), 90);
    }
    const v = Math.round(e.level * 100);
    $('#g-num').textContent = v;
    $('#g-arc').setAttribute('stroke-dasharray', `${(202.6 * v / 100).toFixed(1)} 270.2`);
}
function renderVibeState() {
    if (soundMode()) {
        $('#g-sub').textContent = `% · ${audioOn ? 'listening' : 'stopped'}`;
        $('#vb-start').innerHTML = audioOn ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start listening`;
        if (!audioOn) { $('#g-num').textContent = 0; $('#g-arc').setAttribute('stroke-dasharray', '0 270.2'); }
        return;
    }
    const running = !!vibeRunning;
    const src = vibeRunning === 'ui' ? 'running' : running ? 'trigger' : 'stopped';
    $('#g-sub').textContent = `% · ${src}`;
    $('#vb-start').innerHTML = running ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start`;
}

// ------------------------------------------------------------------ pattern types
const isVibePat = p => p.kind !== 'stroke';
const isStrokePat = p => p.kind === 'stroke';
const strokePats = () => S.patterns.filter(isStrokePat);
const playName = () => toyKind() === 'stroke' ? S.vibe.stroke_pattern : S.vibe.pattern;

// The built-in stroke patterns as shipped (for "Reset"). Same as builtin_patterns() in store.rs.
const STROKE_BUILTIN = (() => {
    const edging = [[0, 0]]; let t = 0;
    [1200, 1000, 850, 700, 600, 500, 420, 360, 320, 300].forEach((d, i) => { t += d; edging.push([t, i % 2 === 0 ? 100 : 0]); });
    edging.push([t + 3000, 0], [t + 4200, 0]);
    return {
        'Steady': [[0, 0], [550, 100], [1100, 0]],
        'Slow tease': [[0, 10], [1500, 60], [2600, 25], [4200, 100], [5800, 10]],
        'Wave': [[0, 50], [400, 65], [800, 35], [1250, 80], [1700, 20], [2200, 100], [2700, 0], [3150, 80], [3600, 20], [4000, 65], [4400, 35], [4800, 50]],
        'Flicks': [[0, 100], [160, 72], [320, 100], [480, 72], [640, 100], [800, 72], [960, 100], [1700, 30], [2400, 100]],
        'Edging': edging,
        'Bounce': [[0, 0], [220, 30], [440, 0], [660, 30], [880, 0], [1100, 30], [1320, 0], [1900, 100], [2500, 0]],
        'Random': [],
    };
})();
// smoothness: eased ends on longer moves (same curve as ease_points in engine.rs)
const easeF = (f, s) => (1 - s) * f + s * (1 - Math.cos(Math.PI * f)) / 2;
function evalStroke(pts, t, s) {
    if (!pts.length) return 50;
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 0; i + 1 < pts.length; i++) {
        const [t0, p0] = pts[i], [t1, p1] = pts[i + 1];
        if (t <= t1) {
            const f = (t - t0) / Math.max(1, t1 - t0);
            return p0 + (p1 - p0) * easeF(f, (t1 - t0) >= 240 && Math.abs(p1 - p0) >= 5 ? s : 0);
        }
    }
    return pts[pts.length - 1][1];
}
function strokePath(pts, w = 100, h = 30) {
    if (!pts.length) return 'M0 18 L12 6 L25 24 L37 10 L50 26 L62 4 L75 20 L87 8 L100 16';
    const len = pts[pts.length - 1][0] || 1;
    return 'M' + pts.map(([t, p]) => `${(t / len * w).toFixed(1)},${(h - 2 - p / 100 * (h - 4)).toFixed(1)}`).join(' L');
}
function renderStrokePatterns() {
    if (!S) return;
    $('#spatterns').innerHTML = strokePats().map(p => `<button class="pat ${p.name === S.vibe.stroke_pattern ? 'on' : ''}" data-n="${esc(p.name)}"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${strokePath(p.points)}"/></svg><b>${esc(p.name)}</b></button>`).join('')
        + `<button class="pat add" id="spat-new">${icon('i-plus')}<b>New</b></button>`;
    $$('#spatterns .pat[data-n]').forEach(b => b.onclick = () => {
        S.vibe.stroke_pattern = b.dataset.n; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.stroke_pattern });
    });
    $('#spat-new').onclick = () => {
        let i = 1; while (strokePats().some(p => p.name === `My strokes ${i}`)) i++;
        const np = { name: `My strokes ${i}`, step_ms: 0, looped: true, steps: [], builtin: false, kind: 'stroke', points: [[0, 0], [600, 100], [1200, 0]] };
        S.patterns.push(np); S.vibe.stroke_pattern = np.name; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: np.name });
    };
}
let sedit = null, sOrig = '', sedDrag = null, sedSpan = 0, pvStart = performance.now();
function renderStrokeEditor() {
    const p = strokePats().find(x => x.name === S.vibe.stroke_pattern) || strokePats()[0];
    if (!p) return;
    sedit = JSON.parse(JSON.stringify(p)); sOrig = p.name;
    $('#sed-title').textContent = `Stroke editor · ${p.name}`;
    $('#sed-name').value = p.name;
    $('#sed-name').disabled = p.builtin;
    $('#sed-loop').classList.toggle('s-on', p.looped !== false);
    $('#sed-del').classList.toggle('hidden', p.builtin);
    $('#sed-reset').classList.toggle('hidden', !p.builtin || p.name === 'Random');
    pvStart = performance.now();
    drawSed();
}
const sedLen = () => sedit?.points?.length ? sedit.points[sedit.points.length - 1][0] : 0;
function sedGeom() {
    const svg = $('#sed'), r = svg.getBoundingClientRect(), pad = 16;
    const span = Math.max(sedLen(), 300) * 1.06; // the whole pattern, always; the last point sits on the right edge
    return { W: r.width, H: r.height, pad, span, x: t => pad + t / span * (r.width - 2 * pad), y: p => pad + (1 - p / 100) * (r.height - 2 * pad),
             t: x => (x - pad) / (r.width - 2 * pad) * span, p: y => 100 * (1 - (y - pad) / (r.height - 2 * pad)) };
}
function drawSed() {
    const svg = $('#sed');
    if (!sedit || !svg.getClientRects().length) return; // (svg elements have no offsetParent)
    const g = sedGeom(), len = sedLen();
    const lenIn = $('#sed-len');
    lenIn.disabled = sedit.name === 'Random';
    if (document.activeElement !== lenIn) lenIn.value = sedit.name === 'Random' ? '' : (len / 1000).toFixed(2).replace(/0$/, '');
    if (sedit.name === 'Random' || !sedit.points.length) {
        svg.innerHTML = `<text class="msg" x="${g.W / 2}" y="${g.H / 2}">Random: a new position and move time every time – within your range and tempo.</text>`;
        return;
    }
    let h = '';
    for (let p = 0; p <= 100; p += 25) h += `<line class="grid" x1="${g.pad}" x2="${g.W - g.pad}" y1="${g.y(p)}" y2="${g.y(p)}"/>`;
    // grid and labels thin out on long patterns, so the seconds never pile up
    const minor = g.span > 8000 ? 1000 : 250, major = g.span > 12000 ? 5000 : g.span > 6000 ? 2000 : 1000;
    for (let t = 0; t <= g.span; t += minor) {
        h += `<line class="grid" x1="${g.x(t)}" x2="${g.x(t)}" y1="${g.pad}" y2="${g.H - g.pad}" ${t % major ? 'stroke-opacity=".5"' : ''}/>`;
        if (t % major === 0) h += `<text class="lbl" x="${g.x(t) + 3}" y="${g.H - 4}">${t / 1000}s</text>`;
    }
    h += `<text class="lbl" x="2" y="${g.y(100) + 3}">top</text><text class="lbl" x="2" y="${g.y(0) + 3}">bot</text>`;
    // the path the toy travels (with smoothness)
    const s = S.vibe.stroke_smooth ?? .5, pts = sedit.points, d = [];
    for (let t = 0; t <= len; t += Math.max(5, len / 400)) d.push(`${g.x(t).toFixed(1)},${g.y(evalStroke(pts, t, s)).toFixed(1)}`);
    d.push(`${g.x(len).toFixed(1)},${g.y(pts[pts.length - 1][1]).toFixed(1)}`);
    h += `<polyline class="path" points="${d.join(' ')}"/>`;
    if (sedit.looped !== false && pts.length) h += `<line class="loopline" x1="${g.x(len)}" y1="${g.y(pts[pts.length - 1][1])}" x2="${g.x(len) + 24}" y2="${g.y(pts[0][1])}"/>`;
    h += pts.map(([t, p], i) => `<circle class="pt ${i === 0 ? 'first' : ''} ${sedDrag?.i === i ? 'drag' : ''}" data-i="${i}" cx="${g.x(t)}" cy="${g.y(p)}" r="6"/>`).join('');
    h += `<line class="ph" id="sed-ph" x1="${g.pad}" x2="${g.pad}" y1="${g.pad}" y2="${g.H - g.pad}"/>`;
    svg.innerHTML = h;
}
function commitStroke() {
    const i = S.patterns.findIndex(p => p.name === sOrig && isStrokePat(p));
    if (i < 0) return;
    S.patterns[i] = JSON.parse(JSON.stringify({ ...sedit, name: sOrig }));
    save(); renderStrokePatterns();
}
const SED_MAX_MS = 20000;
function bindStrokeEditor() {
    const svg = $('#sed');
    const snapT = t => Math.round(t / 50) * 50;
    svg.addEventListener('pointerdown', e => {
        if (!sedit || sedit.name === 'Random' || e.button !== 0) return;
        const g = sedGeom(), r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        let i = e.target.dataset?.i != null ? +e.target.dataset.i : -1;
        if (i < 0) {
            // add a point here
            const pts = sedit.points;
            const t = snapT(g.t(x)), p = Math.round(clamp(g.p(y), 0, 100));
            if (t < 50 || t > sedLen() - 50) return; // only between the first and the last point
            i = pts.findIndex(q => q[0] > t);
            if (i < 0) i = pts.length;
            if (pts.some(q => Math.abs(q[0] - t) < 50)) return;
            pts.splice(i, 0, [t, p]);
        }
        sedSpan = g.span; sedDrag = { i };
        svg.setPointerCapture(e.pointerId);
        drawSed();
    });
    svg.addEventListener('pointermove', e => {
        if (!sedDrag) return;
        const g = sedGeom(), r = svg.getBoundingClientRect(), pts = sedit.points, i = sedDrag.i;
        // first and last point stay at the start / end (up and down only) – the length is set in its own field
        const last = i === pts.length - 1;
        const lo = i === 0 ? 0 : pts[i - 1][0] + 50, hi = last ? pts[i][0] : pts[i + 1][0] - 50;
        const t = i === 0 ? 0 : last ? pts[i][0] : clamp(snapT(g.t(e.clientX - r.left)), lo, hi);
        pts[i] = [t, Math.round(clamp(g.p(e.clientY - r.top), 0, 100))];
        drawSed();
    });
    const end = () => { if (sedDrag) { sedDrag = null; commitStroke(); drawSed(); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', e => {
        const i = e.target.dataset?.i != null ? +e.target.dataset.i : -1;
        if (i <= 0 || sedit.points.length <= 2) return;
        sedit.points.splice(i, 1); commitStroke(); drawSed();
    });
    // Length: stretch or squeeze the whole pattern – the shape stays, only the time changes
    $('#sed-len').addEventListener('change', () => {
        const pts = sedit?.points, len = sedLen();
        if (!pts || pts.length < 2 || !len) return;
        const minLen = (pts.length - 1) * 50;
        const want = clamp(Math.round(parseFloat($('#sed-len').value.replace(',', '.')) * 1000) || len, Math.max(300, minLen), SED_MAX_MS);
        const f = want / len;
        let prev = -50;
        sedit.points = pts.map(([t, p], i) => {
            let nt = i === pts.length - 1 ? want : Math.round(t * f / 10) * 10;
            nt = Math.max(nt, prev + 50); prev = nt;
            return [nt, p];
        });
        commitStroke(); drawSed();
    });
    $('#sed-len').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#sed-loop').onclick = e => { e.preventDefault(); sedit.looped = sedit.looped === false; $('#sed-loop').classList.toggle('s-on', sedit.looped); commitStroke(); drawSed(); };
    $('#sed-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#sed-name').addEventListener('change', () => {
        const name = $('#sed-name').value.trim();
        if (sedit.builtin || !name || name === sOrig) { $('#sed-name').value = sOrig; return; }
        if (strokePats().some(p => p.name === name)) { toast('A stroke pattern with that name already exists.'); $('#sed-name').value = sOrig; return; }
        const i = S.patterns.findIndex(p => p.name === sOrig && isStrokePat(p));
        S.patterns[i].name = name;
        S.triggers.forEach(t => { if (t.stroke_pattern === sOrig) t.stroke_pattern = name; });
        S.vibe.stroke_pattern = name; save(); renderStrokePatterns(); renderStrokeEditor(); renderTriggers();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: name });
    });
    $('#sed-dup').onclick = () => {
        const base = sedit.name === 'Random' ? 'My strokes' : sedit.name.replace(/ \d+$/, '');
        let n = base + ' 2', k = 3; while (strokePats().some(p => p.name === n)) n = `${base} ${k++}`;
        const pts = sedit.points.length ? JSON.parse(JSON.stringify(sedit.points)) : [[0, 0], [600, 100], [1200, 0]];
        S.patterns.push({ name: n, step_ms: 0, looped: sedit.looped !== false, steps: [], builtin: false, kind: 'stroke', points: pts });
        S.vibe.stroke_pattern = n; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: n });
    };
    $('#sed-reset').onclick = () => {
        const d = STROKE_BUILTIN[sOrig]; if (!d) return;
        sedit.points = JSON.parse(JSON.stringify(d)); sedit.looped = true;
        commitStroke(); renderStrokeEditor(); toast(`${sOrig} reset to its original path`);
    };
    $('#sed-del').onclick = () => {
        if (sedit.builtin) return;
        S.patterns = S.patterns.filter(p => !(p.name === sOrig && isStrokePat(p)));
        S.triggers.forEach(t => { if (t.stroke_pattern === sOrig) t.stroke_pattern = 'Steady'; });
        S.vibe.stroke_pattern = 'Steady'; save(); renderStrokePatterns(); renderStrokeEditor(); renderTriggers();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: 'Steady' });
    };
    window.addEventListener('resize', () => drawSed());
    requestAnimationFrame(previewFrame);
}
// live preview: the knob on the rail and the playhead follow the pattern at the current tempo
function previewFrame() {
    requestAnimationFrame(previewFrame);
    if (!sedit || !$('#v-vibe').classList.contains('on') || toyKind() !== 'stroke') return;
    const knob = $('#sed-knob'), ph = $('#sed-ph');
    const pts = sedit.points, len = sedLen();
    if (!pts.length || !len) return;
    const factor = .25 + .75 * ((S.vibe.stroke_tempo ?? 100) / 100);
    let t = (performance.now() - pvStart) * factor;
    t = sedit.looped === false ? Math.min(t, len) : t % len;
    const pos = evalStroke(pts, t, S.vibe.stroke_smooth ?? .5);
    knob.style.top = `calc(${(1 - pos / 100) * 100}% - ${(1 - pos / 100) * 14}px)`;
    if (ph && !sedDrag) { const g = sedGeom(); ph.setAttribute('x1', g.x(t)); ph.setAttribute('x2', g.x(t)); }
}

function patPath(steps) {
    if (!steps.length) return '';
    const n = steps.length, pts = [];
    steps.forEach((v, i) => { const x0 = i / n * 100, x1 = (i + 1) / n * 100, y = 28 - v / 100 * 26; pts.push(`${x0.toFixed(1)},${y.toFixed(1)}`, `${x1.toFixed(1)},${y.toFixed(1)}`); });
    return 'M' + pts.join(' L');
}
function renderPatterns() {
    $('#patterns').innerHTML = S.patterns.filter(isVibePat).map(p => {
        const d = p.name === 'Random' ? 'M0 18 L10 6 L20 22 L30 12 L40 26 L50 4 L60 16 L70 10 L80 24 L90 8 L100 18' : patPath(p.steps.length === 1 ? [p.steps[0], p.steps[0]] : p.steps);
        return `<button class="pat ${p.name === S.vibe.pattern ? 'on' : ''}" data-n="${esc(p.name)}"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${d}"/></svg><b>${esc(p.name)}</b></button>`;
    }).join('') + `<button class="pat add" id="pat-new">${icon('i-plus')}<b>New</b></button>`;
    $$('#patterns .pat[data-n]').forEach(b => b.onclick = () => {
        S.vibe.pattern = b.dataset.n; save(); renderPatterns(); renderEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.pattern });
    });
    $('#pat-new').onclick = () => {
        const base = S.patterns.find(p => p.name === S.vibe.pattern && isVibePat(p)) || S.patterns.find(isVibePat);
        let i = 1; while (S.patterns.some(p => p.name === `My pattern ${i}` && isVibePat(p))) i++;
        const np = { name: `My pattern ${i}`, step_ms: base.step_ms, looped: true, steps: base.name === 'Random' ? [50, 80, 30, 100] : [...base.steps], builtin: false };
        np.kind = 'vibe'; np.points = [];
        S.patterns.push(np); S.vibe.pattern = np.name; save(); renderPatterns(); renderEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: np.name });
    };
}

let edit = null, editOrig = '';
function renderEditor() {
    const p = S.patterns.find(x => x.name === S.vibe.pattern && isVibePat(x)) || S.patterns.find(isVibePat);
    edit = JSON.parse(JSON.stringify(p)); editOrig = p.name;
    $('#ed-title').textContent = `Pattern editor · ${p.name}`;
    $('#ed-name').value = p.name;
    $('#ed-step').value = String(p.step_ms);
    if (!$('#ed-step').value) $('#ed-step').value = '250';
    const counts = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48];
    if (!counts.includes(p.steps.length)) $('#ed-count').insertAdjacentHTML('beforeend', `<option value="${p.steps.length}">${p.steps.length}</option>`);
    $('#ed-count').value = String(p.steps.length);
    $('#ed-loop').classList.toggle('s-on', p.looped);
    $('#ed-del').classList.toggle('hidden', p.builtin);
    $('#ed-reset').classList.toggle('hidden', !p.builtin || p.name === 'Random');
    $('#ed-name').disabled = p.builtin;
    
    $('#ed-count').disabled = p.name === 'Random';
    drawBars();
}
function drawBars() {
    const bars = $('#bars');
    if (edit.name === 'Random') {
        bars.className = 'bars random'; bars.style.gridTemplateColumns = '';
        bars.textContent = 'Random is generated while it plays: new strength every step, within your intensity.';
        return;
    }
    bars.className = 'bars' + (edit.steps.length <= 12 ? ' few' : '');
    bars.style.gridTemplateColumns = `repeat(${edit.steps.length}, 1fr)`;
    bars.innerHTML = edit.steps.map(v => `<i style="height:${Math.max(v, 2)}%" data-v="${Math.round(v)}"></i>`).join('');
}
// The built-in patterns as shipped (for "Reset"). Same as builtin_patterns() in store.rs.
const BUILTIN = [['Steady', 250, [100]], ['Wave', 125, [50, 69, 85, 96, 100, 96, 85, 69, 50, 31, 15, 4, 0, 4, 15, 31]], ['Pulse', 200, [100, 0]],
    ['Heartbeat', 100, [100, 20, 100, 0, 0, 0, 0, 0, 0]], ['Tease', 250, [20, 35, 20, 0, 50, 70, 50, 0, 30, 90, 30, 0]],
    ['Edge', 250, [8, 12, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82, 88, 92, 95, 0, 0, 0, 30, 45, 60, 72]], ['Random', 300, [50]]];

/** Store the edited pattern (keeps its name), save, refresh the previews. A running pattern picks it up. */
function commitEdit() {
    const i = S.patterns.findIndex(p => p.name === editOrig && isVibePat(p));
    if (i < 0) return;
    S.patterns[i] = JSON.parse(JSON.stringify({ ...edit, name: editOrig }));
    save(); renderPatterns();
}
function renamePattern() {
    if (edit.builtin) return;
    const name = $('#ed-name').value.trim();
    if (!name || name === editOrig) { $('#ed-name').value = editOrig; return; }
    if (S.patterns.some(p => p.name === name && isVibePat(p))) { toast('A pattern with that name already exists.'); $('#ed-name').value = editOrig; return; }
    const i = S.patterns.findIndex(p => p.name === editOrig && isVibePat(p));
    S.patterns[i].name = name;
    S.triggers.forEach(t => { if (t.pattern === editOrig) t.pattern = name; });
    S.vibe.pattern = name; editOrig = name; edit.name = name;
    save(); renderPatterns(); renderEditor(); renderTriggers();
    if (vibeRunning === 'ui') invoke('vibe_start', { pattern: name });
}
function duplicatePattern() {
    const baseName = edit.name === 'Random' ? 'My pattern' : edit.name.replace(/ \d+$/, '');
    let n = baseName + ' 2', i = 3;
    while (S.patterns.some(p => p.name === n && isVibePat(p))) n = `${baseName} ${i++}`;
    const steps = edit.name === 'Random' ? [50, 80, 30, 100] : [...edit.steps];
    S.patterns.push({ name: n, step_ms: edit.step_ms, looped: edit.looped, steps, builtin: false, kind: 'vibe', points: [] });
    S.vibe.pattern = n; save(); renderPatterns(); renderEditor();
    if (vibeRunning === 'ui') invoke('vibe_start', { pattern: n });
}

// triggers
let openTrig = null, capturing = null;
const ACTIONS = { hold: 'Hold', toggle: 'Toggle', pulse: 'Pulse', up: 'Intensity +10', down: 'Intensity −10' };
function renderTriggers() {
    $('#triggers').innerHTML = S.triggers.map(t => {
        const keys = t.key ? t.key.split('+').map(k => `<span class="s-kbd">${esc(k)}</span>`).join('') : '<span class="note">no key</span>';
        const pat = toyKind() === 'stroke' ? (t.stroke_pattern || 'Steady') : t.pattern;
        const what = ['up', 'down'].includes(t.action) ? ACTIONS[t.action] : `${ACTIONS[t.action]} → ${esc(pat)}${t.level ? ' ' + t.level + ' %' : ''}`;
        const open = openTrig === t.id;
        let html = `<div class="trig ${open ? 'open' : ''} ${capturing === t.id ? 'capturing' : ''}" data-id="${t.id}">${icon(t.key.startsWith('Mouse') ? 'i-mouse' : 'i-key')}
            <div class="what">${what}<small>${capturing === t.id ? 'Press a key or mouse button…' : t.key.startsWith('Mouse') ? 'Mouse' : 'Keyboard'}</small></div>${keys}</div>`;
        if (open) {
            html += `<div class="trig-ed" data-id="${t.id}">
                <button class="s-btn full t-key">${capturing === t.id ? 'Press a key or mouse button…' : 'Change key'}</button>
                <select class="s-select t-act">${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${k === t.action ? 'selected' : ''}>${v}</option>`).join('')}</select>
                <select class="s-select t-pat" data-tip="The pattern when a vibrator is connected" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${S.patterns.filter(isVibePat).map(p => `<option ${p.name === t.pattern ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
                <select class="s-select t-spat full" data-tip="The pattern when a stroker is connected" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${strokePats().map(p => `<option value="${esc(p.name)}" ${p.name === (t.stroke_pattern || 'Steady') ? 'selected' : ''}>Stroker: ${esc(p.name)}</option>`).join('')}</select>
                <select class="s-select t-lvl" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}><option value="0">Current intensity</option>${[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(l => `<option value="${l}" ${l === t.level ? 'selected' : ''}>${l} %</option>`).join('')}</select>
                <button class="s-btn s-btn-ghost t-del">${icon('i-trash')}Delete</button></div>`;
        }
        return html;
    }).join('');
    $$('#triggers .trig').forEach(r => r.onclick = () => { openTrig = openTrig === r.dataset.id ? null : r.dataset.id; renderTriggers(); });
    $$('#triggers .trig-ed').forEach(ed => {
        const t = S.triggers.find(x => x.id === ed.dataset.id);
        ed.querySelector('.t-key').onclick = () => startCapture(t.id);
        ed.querySelector('.t-act').onchange = e => { t.action = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-pat').onchange = e => { t.pattern = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-spat').onchange = e => { t.stroke_pattern = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-lvl').onchange = e => { t.level = +e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-del').onclick = () => { S.triggers = S.triggers.filter(x => x.id !== t.id); openTrig = null; save(); renderTriggers(); };
    });
}
function startCapture(id) { capturing = id; invoke('capture_key', { on: true }); renderTriggers(); }
// Recording also works through the steamytoy window itself (same names as the global hook).
const DOM_KEYS = { Space: 'Space', Pause: 'Pause', Escape: 'Esc', PageUp: 'PgUp', PageDown: 'PgDn', Home: 'Home', End: 'End',
    ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down', Insert: 'Insert', Delete: 'Delete', Tab: 'Tab',
    Enter: 'Enter', Backspace: 'Backspace', ScrollLock: 'ScrollLock', NumpadMultiply: 'Num*', NumpadAdd: 'Num+',
    NumpadSubtract: 'Num-', NumpadDivide: 'Num/', MediaPlayPause: 'MediaPlay', MediaTrackNext: 'MediaNext', MediaTrackPrevious: 'MediaPrev' };
function domKeyName(code) {
    if (/^F\d{1,2}$/.test(code)) return code;
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Numpad\d$/.test(code)) return 'Num' + code.slice(6);
    return DOM_KEYS[code] || null;
}
function domCombo(e, main) {
    return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', main].filter(Boolean).join('+');
}
document.addEventListener('keydown', e => {
    if (!capturing) return;
    const main = domKeyName(e.code);
    if (!main) return; // a modifier on its own, or an unsupported key
    e.preventDefault(); e.stopPropagation();
    invoke('capture_key', { on: false });
    onCaptured(domCombo(e, main));
}, true);
document.addEventListener('mousedown', e => {
    if (!capturing) return;
    const main = { 1: 'Mouse3', 3: 'Mouse4', 4: 'Mouse5' }[e.button];
    if (!main) return; // left / right click: keep using the window
    e.preventDefault();
    invoke('capture_key', { on: false });
    onCaptured(main);
}, true);
function onCaptured(combo) {
    if (!capturing) return; // the global hook and the window may both report the same press
    const t = S.triggers.find(x => x.id === capturing);
    capturing = null;
    if (t) { t.key = combo; save(); }
    renderTriggers();
}

// live output meter
const meterVals = new Array(120).fill(0);
let meterDirty = true;
function pushMeter(v) { meterVals.push(v); meterVals.shift(); meterDirty = true; }
function drawMeter() {
    requestAnimationFrame(drawMeter);
    if (!meterDirty) return;
    const c = $('#meter'); if (!c.offsetParent) return;
    meterDirty = false;
    const dpr = devicePixelRatio || 1, w = c.clientWidth * dpr, h = c.clientHeight * dpr;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    g.strokeStyle = '#ff3df2'; g.lineWidth = 1.5 * dpr; g.beginPath();
    meterVals.forEach((v, i) => { const x = i / (meterVals.length - 1) * w, y = h - 4 * dpr - v * (h - 8 * dpr); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
}

// ------------------------------------------------------------------ 03 steamybeat: library
// ------------------------------------------------------------------ censored mode (SFW screenshots)
// How strong: grows with the covered area – √(width × height) × 0.06, at least 10 px – times the strength you picked.
// 1.4.15 (user: "a more costumizable censore mode, where you can choose how strong, where and so on"): the look (blur,
// pixels, cover), strength and colours are one CSS filter per covered element (--czf), what's covered are classes on #app.
// "Only boxes": boxes drawn on a paused picture – they belong to that one frame; as soon as it plays or jumps, or another
// video opens, the whole picture is covered again (nothing uncovered slips through while you don't look).
const CZ_DEF = { on: false, names: true, look: 'blur', strength: 100, color: 'real', player: true, pictures: true, folders: true, ai: true, area: 'all' };
const czHas = k => !!S?.censor?.on && S.censor[k] !== false;
const czName = n => czHas('names') ? 'a video' : n;   // (for messages: they can't be blurred in the middle)
/** the SVG filters: one mosaic per block size, and the steamy colours (dark violet → violet → magenta → amber) */
function czSvg() {
    let s = $('#cz-svg');
    if (!s) {
        s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'cz-svg'; s.setAttribute('width', 0); s.setAttribute('height', 0); s.style.position = 'absolute';
        s.innerHTML = `<filter id="cz-steamy" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="table" tableValues=".03 .3 .8 1 1"/><feFuncG type="table" tableValues=".02 .1 .2 .55 .85"/><feFuncB type="table" tableValues=".06 .7 .85 .45 .6"/></feComponentTransfer></filter>`;
        document.body.appendChild(s);
    }
    return s;
}
function czMosaic(n) {
    const id = 'cz-px' + n, s = czSvg();
    if (!document.getElementById(id)) {
        const h = Math.floor(n / 2);
        // soften (so a block shows the average of what's under it), take one pixel per block, spread it over the block; under it the softened picture, so a cut-off block at the edge is covered too
        s.insertAdjacentHTML('beforeend', `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="${(n / 2.5).toFixed(1)}"/><feComponentTransfer result="soft"><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer><feFlood x="${h}" y="${h}" width="1" height="1"/><feComposite width="${n}" height="${n}"/><feTile result="grid"/><feComposite in="soft" in2="grid" operator="in"/><feMorphology operator="dilate" radius="${h}" result="blocks"/><feMerge><feMergeNode in="soft"/><feMergeNode in="blocks"/></feMerge></filter>`);
    }
    return `url(#${id})`;
}
/** w, h: the size it's for (a box is covered by its own size, a bit stronger – it's drawn around one spot) */
function czFilter(el, w, h) {
    const c = S?.censor || CZ_DEF, r = w ? { width: w, height: h } : el.getBoundingClientRect();
    const px = Math.max(4, Math.round(Math.max(10, Math.sqrt(r.width * r.height) * (w ? .1 : .06)) * (c.strength || 100) / 100));
    const tone = c.color === 'grey' ? ' grayscale(1) brightness(.9)' : c.color === 'steamy' ? ' url(#cz-steamy)' : ' saturate(.7) brightness(.9)';
    if (c.look === 'cover') return c.color === 'steamy' ? 'contrast(0) brightness(.45) url(#cz-steamy)' : 'contrast(0) brightness(.25)';
    if (c.look === 'pixel') {
        // the block size next to the wanted one whose last column and row are whole, or at least half a block
        const n0 = Math.max(3, Math.round(px * .9)) * 2 + 1, fits = (v, n) => { const m = Math.floor(v) % n; return m === 0 || m > n / 2 + 1; };
        let n = n0;
        for (let d = 0; d <= n0 * .4; d += 2) { const k = [n0 + d, n0 - d].find(q => q > 4 && fits(r.width, q) && fits(r.height, q)); if (k) { n = k; break; } }
        return czMosaic(n) + tone;
    }
    return `blur(${px}px)` + tone;
}
const czSet = el => el.style.setProperty('--czf', czFilter(el));
const censorRO = new ResizeObserver(entries => { for (const e of entries) { czSet(e.target); if (e.target.id === 'stage') czDraw(); } });
function applyCensor() {
    if (!S) return;
    S.censor = { ...CZ_DEF, ...(S.censor || {}) };
    const on = !!S.censor.on, c = S.censor;
    const app = document.body;   // (the dialogs and Settings are outside #app)
    czSvg();
    app.classList.toggle('censor', on);
    for (const [k, cl] of [['names', 'names'], ['player', 'cz-player'], ['pictures', 'cz-pics'], ['folders', 'cz-folders'], ['ai', 'cz-ai']]) app.classList.toggle(cl, on && c[k]);
    app.classList.toggle('cz-blur', c.look === 'blur');
    $$('#cz-pop [data-cz]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === c[g.dataset.cz])));
    $('#cz-str').classList.toggle('off', c.look === 'cover');
    $('#cz-area').classList.toggle('hidden', !c.player);
    $('#cz-boxrow').classList.toggle('hidden', c.area !== 'boxes');
    $('#cz-find').classList.toggle('hidden', proHidden());
    if (!on || !c.player || c.area !== 'boxes') czEditEnd();
    renderSwitches();
    [$('#stage'), ...$$('#grid .thumb')].forEach(czSet);
    czSync();
    $('#censor-btn').classList.toggle('on', on);
    $('#censor-btn').innerHTML = icon(on ? 'i-eyeoff' : 'i-eye');
    $('#censor-btn').title = on ? 'Censored mode is on' : 'Censored mode: covers everything private, for screenshots';
    censorRO.observe($('#stage'));
    $$('#grid .thumb').forEach(t => censorRO.observe(t));
    renderLibrary();
}
/** the boxes: in parts of the picture (0 … 1), for one frame of one video */
const czB = { key: null, t: -1, list: [], edit: false };
const czHere = () => { const v = video(); return v.paused && !v.seeking && czB.key === (cur?.info?.video_path || v.src) && Math.abs(v.currentTime - czB.t) < .001; };
function czSync() {
    const part = czHas('player') && S.censor.area === 'boxes' && czHere() && czB.list.length > 0;
    document.body.classList.toggle('cz-part', part);
    czDraw();
}
function czDraw() {
    const el = $('#cz-boxes'), r = k4VideoRect(), show = !!r && (czB.edit || document.body.classList.contains('cz-part'));
    el.classList.toggle('hidden', !show);
    if (!show) return;
    Object.assign(el.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' });
    el.innerHTML = czB.list.map((b, i) => `<i data-i="${i}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%;--czf:${esc(czFilter(null, Math.max(40, b[2] * r.w), Math.max(40, b[3] * r.h)))}">${czB.edit ? '<b></b><u title="Remove this box">×</u>' : ''}</i>`).join('');
}
/** this frame gets its own boxes (the ones of another frame are gone) */
function czFrame() {
    const v = video();
    if (!cur || !v.videoWidth) { toast('Open a video first.'); return false; }
    if (!v.paused) v.pause();
    const here = czB.key === (cur.info?.video_path || v.src) && Math.abs(v.currentTime - czB.t) < .001;
    if (!here) czB.list = [];
    czB.key = cur.info?.video_path || v.src; czB.t = v.currentTime;
    return true;
}
function czEditStart() {
    if (!czFrame()) return;
    if (!S.censor.on) { S.censor.on = true; save(); applyCensor(); }
    czB.edit = true; document.body.classList.add('cz-edit');
    if (!$('#cz-bar')) {
        const b = document.createElement('div'); b.id = 'cz-bar'; b.className = 'cz-bar';
        b.innerHTML = '<span>Drag over each spot to cover it</span><button class="s-btn s-btn-primary">Done</button>';
        b.querySelector('button').onclick = e => { e.stopPropagation(); czEditEnd(); };
        for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown']) b.addEventListener(ev, e => e.stopPropagation());
        $('#stage').appendChild(b);
    }
    czSync();
}
function czEditEnd() {
    if (!czB.edit) return;
    czB.edit = false; document.body.classList.remove('cz-edit'); $('#cz-bar')?.remove();
    czB.list = czB.list.filter(b => b[2] > .008 && b[3] > .008);
    czSync();
    if (!czB.list.length && czHas('player') && S.censor.area === 'boxes') toast('No boxes – the whole picture stays covered.');
}
async function czFind() {
    if (!czFrame()) return;
    const v = video(), b = $('#cz-find'); b.disabled = true; b.textContent = 'Looking…';
    try {
        const g = Object.assign(document.createElement('canvas'), { width: 320, height: 320 }).getContext('2d', { willReadFrequently: true });
        const t = v.currentTime, found = (await invoke('pro_detect', { frames: [aiFrame(v, g)] }))?.[0]?.[1] || [];
        if (v.currentTime !== t || !v.paused) return;
        let n = 0;
        for (const f of found) {
            const q = aiToVideo([f], v), px = q.w * .2, py = q.h * .2;   // a bit bigger than what it found
            const x = clamp((q.x - px) / v.videoWidth, 0, 1), y = clamp((q.y - py) / v.videoHeight, 0, 1);
            const nb = [x, y, clamp((q.x + q.w + px) / v.videoWidth, 0, 1) - x, clamp((q.y + q.h + py) / v.videoHeight, 0, 1) - y];
            const o = a => ({ x: a[0], y: a[1], w: a[2], h: a[3] });
            if (!czB.list.some(a => { const A = o(a), B = o(nb), w = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), h = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y); return w > 0 && h > 0 && w * h > .8 * B.w * B.h; })) { czB.list.push(nb); n++; }
        }
        toast(n ? `${n} box${n === 1 ? '' : 'es'} added. Check the picture – the AI can miss something.` : 'The AI found nothing new here. Check the picture yourself – it can miss something.', 6000);
        czEditStart();
    } catch (e) { toast("⚠ Pro's AI can't look – it needs steamygen Pro's files (steamygen → Pro). Or draw the boxes yourself.", 7000); console.warn('czFind', e); }
    finally { b.disabled = false; b.textContent = 'Find them (Pro)'; }
}
function bindCensor() {
    const pop = $('#cz-pop'), open = on => { pop.classList.toggle('hidden', !on); $('#cz-more').classList.toggle('open', on); };
    const toggle = e => { e.preventDefault(); e.stopPropagation(); open(pop.classList.contains('hidden')); };
    $('#cz-more').onclick = toggle; $('#censor-btn').oncontextmenu = toggle;
    $('#cz-open').onclick = () => { closeSettings(); setTimeout(() => open(true), 0); };
    document.addEventListener('pointerdown', e => { if (!pop.classList.contains('hidden') && !e.target.closest('.cz-wrap, #stage, .s-toast, .toast')) open(false); });
    $$('#cz-pop [data-cz] button').forEach(b => b.onclick = () => { S.censor[b.parentNode.dataset.cz] = b.dataset.v; save(); applyCensor(); });
    $('#cz-pop [data-setn]').addEventListener('input', () => { [$('#stage'), ...$$('#grid .thumb')].forEach(czSet); czDraw(); });
    $('#cz-draw').onclick = czEditStart; $('#cz-find').onclick = czFind;
    $('#cz-clear').onclick = () => { czB.list = []; czSync(); };
    for (const ev of ['play', 'seeking', 'emptied', 'loadedmetadata']) video().addEventListener(ev, () => { if (czB.edit) { czB.edit = false; document.body.classList.remove('cz-edit'); $('#cz-bar')?.remove(); } czSync(); });
    for (const ev of ['pause', 'seeked']) video().addEventListener(ev, czSync);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (czB.edit) { e.stopPropagation(); e.preventDefault(); czEditEnd(); } else if (!pop.classList.contains('hidden')) { e.stopPropagation(); open(false); }
    }, true);
    // drawing: on the picture = a new box, on a box = move it, its corner = resize, × = remove
    const el = $('#cz-boxes');
    for (const ev of ['click', 'dblclick', 'mousedown', 'contextmenu']) el.addEventListener(ev, e => { if (czB.edit) { e.stopPropagation(); e.preventDefault(); } });
    el.addEventListener('pointerdown', e => {
        if (!czB.edit || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const r = el.getBoundingClientRect(), at = ev => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)];
        const box = e.target.closest('i'), [x0, y0] = at(e); let i = box ? +box.dataset.i : -1;
        if (e.target.tagName === 'U') { czB.list.splice(i, 1); czSync(); return; }
        const size = e.target.tagName === 'B', from = i >= 0 ? [...czB.list[i]] : null;
        if (i < 0) { czB.list.push([x0, y0, 0, 0]); i = czB.list.length - 1; }
        const move = ev => {
            const [x, y] = at(ev);
            czB.list[i] = !from ? [Math.min(x0, x), Math.min(y0, y), Math.abs(x - x0), Math.abs(y - y0)]
                : size ? [from[0], from[1], clamp(from[2] + x - x0, .02, 1 - from[0]), clamp(from[3] + y - y0, .02, 1 - from[1])]
                : [clamp(from[0] + x - x0, 0, 1 - from[2]), clamp(from[1] + y - y0, 0, 1 - from[3]), from[2], from[3]];
            czDraw();
        };
        const up = () => {
            removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
            czB.list = czB.list.filter(b => b[2] > .008 && b[3] > .008); czSync();
        };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
}

// ------------------------------------------------------------------ 1.4.9 – the sound check before a script is made
// (user: "We need to have a sound analyzer that looks at the sound first and recommends classic or pro. But if people already
// got pro, it just tells them either it's better that the slider is on the left for pmvs or on the right for sex videos /
// dance videos"). How much of the video has a steady beat (the beat analysis's tempo map). Classic tab: Classic or Pro
// (Pro only when it's offered); Pro tab: where steamygen's balance should sit – and it starts there. From the sound alone a
// dance video looks like a PMV (music all the way) – its name / folder / tags tell them apart (dance, twerk …).
const DANCE_WORDS = /\b(danc\w*|twerk\w*|strip\w*|pole|tiktok|bounc\w*|jiggl\w*|booty|lapdance)\b/i;
function videoWords(info) {
    const r = lib.find(x => x.id === info?.id) || {};
    const path = (info?.video_path || r.video_path || '').split(/[\\/]/).slice(0, -1).join(' ');
    return [info?.name, r.name, path, (r.tags || '').replace(/,/g, ' '), ...eagleFolderNames(r), ...(scriptMetaOf(r).tags || [])].join(' ');
}
/** where steamygen's balance should sit (0 = the music leads … 1 = the bodies) and why */
function sndBalance(sc, info) {
    const w = videoWords(info), dance = DANCE_WORDS.test(w), music = BEAT_WORDS.test(w), sh = sc.beat_share;
    if (sc.silent) return { bal: 1, side: 'right', why: 'there is no sound – the bodies lead all the way' };
    if (dance) return { bal: .75, side: 'right', why: sh >= .5 ? 'music all the way, but the name says dance – her moves lead, on the beat' : 'a dance video – her moves lead' };
    if (music || sh >= .65) return { bal: .25, side: 'left', why: music && sh < .65 ? 'the name says music video' : 'steady music almost all the way, like a PMV' };
    if (sh < .3) return { bal: .8, side: 'right', why: 'little steady music – a regular video, the bodies set the rhythm' };
    return { bal: .5, side: 'middle', why: 'music in parts – the music where it plays, the bodies in between' };
}
let sndBusy = '';
async function sndCheckSoon(c) {
    if (!c?.info?.key || !c.info.video_path || c.sndCheck || sndBusy === c.info.key || auFlow) { sndTip(c); return; }
    sndBusy = c.info.key;
    try {
        let r = await invoke('sound_check', { key: c.info.key, videoPath: c.info.video_path });
        if (!r && cur === c && !auFlow) {   // the sound isn't read yet: read it now (it's kept – making the script later is quicker)
            const tip = $('#snd-tip'); if (tip) { tip.classList.remove('hidden'); tip.innerHTML = '<span class="st-ic">🎧</span><span>Listening to the sound first…</span>'; }
            try {
                const env = await decodeEnvelope(c.info.video_path, () => {});
                await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            } catch (e) { if (String(e?.message || e) === 'no-audio') c.sndCheck = { beat_share: 0, bpm: 0, seconds: 0, silent: true }; }
            if (!c.sndCheck) r = await invoke('sound_check', { key: c.info.key, videoPath: c.info.video_path });
        }
        if (r) c.sndCheck = r;
    } catch (_) {}
    if (sndBusy === c.info.key) sndBusy = '';
    if (cur === c) sndTip(c);
}
function sndTip(c) {
    const el = $('#snd-tip'); if (!el) return;
    const sc = c?.sndCheck; if (!sc || cur !== c) { if (!sndBusy) el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const pc = Math.round(sc.beat_share * 100), bpm = sc.bpm ? ` · about ${Math.round(sc.bpm)} BPM` : '';
    const proOn = !proHidden(), proReady = proOn && proOk();
    if (isPro()) {
        const b = sndBalance(sc, c.info);
        const where = b.side === 'left' ? 'towards <b>the music</b> (left)' : b.side === 'right' ? 'towards <b>the bodies</b> (right)' : '<b>in the middle</b>';
        el.innerHTML = `<span class="st-ic">${b.side === 'left' ? '🎵' : b.side === 'right' ? '🕺' : '⚖'}</span><span>Balance ${where} – ${esc(b.why)}${sc.silent ? '' : ` (steady beat in ${pc} %${bpm})`}. steamygen starts there; you can move it after.</span>`;
        return;
    }
    let ic, txt;
    if (sc.silent) { ic = '🔇'; txt = `No sound to follow – Classic makes its scripts from the music.${proOn ? ' <b>Pro</b> follows the picture alone.' : ''}`; }
    else if (sc.beat_share >= .65) { ic = '🎵'; txt = `Steady music in ${pc} % of the video${bpm} – <b>Classic fits</b>: made in seconds.`; }
    else if (sc.beat_share >= .3) { ic = '🎵'; txt = `Music in parts (${pc} %${bpm}) – Classic follows those parts and stays calm in between.${proOn ? ' <b>Pro</b> also follows the picture in between.' : ''}`; }
    else { ic = '🎙'; txt = `Little steady music (${pc} %) – a Classic script would be calm and sparse here.${proOn ? ' <b>Pro fits this one better</b> – it follows the picture.' : ''}`; }
    const proBtn = proOn && !sc.silent && sc.beat_share >= .65 ? '' : proOn ? `<button class="s-btn s-btn-ghost" id="snd-pro">${proReady ? 'Switch to Pro' : 'What is Pro?'}</button>` : '';
    el.innerHTML = `<span class="st-ic">${ic}</span><span>${txt}</span>${proBtn}`;
    $('#snd-pro') && ($('#snd-pro').onclick = () => { if (!proHidden() && proOk()) setGenMode('pro'); else openProPop(); });   // (1.4.11: on the click – it kept the answer from when it was drawn)
}
// ------------------------------------------------------------------ steamytoy Pro: a music video? (steamygen's balance)
// A PMV / music video, hentai or an animation (folder, tags, name) – a new steamygen script leans to the music. The long
// words also without \b: "my_hentai_clip" (_ is a word character)
const BEAT_WORDS = /\b(pmv|hmv|cock ?hero|music|musik|hentai|anime|animat\w*|sfm|mmd|blender)\b|pmv|hmv|cockhero|hentai|animat(ed|ion)/i;
function eagleFolderNames(r) {
    const ids = (r?.folders || '').split(',').filter(Boolean); if (!ids.length) return [];
    const names = []; const walk = fs => fs.forEach(f => { if (ids.includes(f.id)) names.push(f.name); walk(f.children || []); });
    eagleTrees.forEach(t => walk(t.folders || []));
    return names;
}
/** steamygen's balance for a new script: a PMV / music video / hentai / animation leans to the music (0.3), the rest 0.5 –
 *  (1.4.9) or what the sound check found */
function genBalanceFor(info) {
    if (!info) return .5;
    if (cur?.sndCheck && cur.info?.key === info.key) return sndBalance(cur.sndCheck, info).bal;
    const r = lib.find(x => x.id === info.id) || {};
    const path = (info.video_path || r.video_path || '').split(/[\\/]/).slice(0, -1).join(' ');
    const text = [info.name, r.name, path, (r.tags || '').replace(/,/g, ' '), ...eagleFolderNames(r)].join(' ');
    return BEAT_WORDS.test(text) ? .3 : .5;
}

// Library and player are their own tabs now (03 steamylib, 04 steamybeat)
function sub(x) { show(x === 'library' ? 'lib' : 'fun'); }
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
let libLoaded = false;   // until the library is here, a remembered folder / tag can't be checked – it stays
async function loadLibrary() {
    try { lib = await invoke('library_list'); } catch (e) { lib = []; fail(e); }
    try { eagleTrees = await invoke('library_eagle_trees') || []; } catch (e) { eagleTrees = []; }
    libLoaded = true;
    if (!busy) invoke('library_dirs').then(d => { if (d && JSON.stringify(d) !== JSON.stringify(libDirs)) { libDirs = d; renderLibrary(); } }).catch(() => {});
    renderLibrary(); queueThumbs(); fillStatsSoon();
}
// (1.3.26, user: "the funscript bar line is not showing here. it is generated with the right sidebar") – the strip under a
// tile and its intensity were measured only after a sync: a steamyscript made (or a funscript saved) since had none.
// Now after every library load – only new or changed scripts are measured, then the tiles are drawn again
let statsBusy = false, statsT = 0;
function fillStatsSoon() {
    clearTimeout(statsT);
    statsT = setTimeout(async () => {
        if (statsBusy || busy) return; statsBusy = true;
        try { if (await invoke('library_fill_stats') > 0) { lib = await invoke('library_list'); renderLibrary(); } } catch (_) {}
        statsBusy = false;
    }, 1500);
}
let busy = false;
function libBusy(b) {
    busy = b;
    $('#lib-resync').disabled = b; $('#set-resync').disabled = b;
    $('#lib-resync span').textContent = b ? 'Syncing…' : 'Resync library';
    $('#set-resync').lastChild.textContent = b ? 'Syncing…' : 'Resync library';
    // a bar across the library, a spinning button and a dot on the steamylib tab – a big library takes a while
    $('#lib-sync').classList.toggle('hidden', !b);
    if (b) $('#lib-sync-t').textContent = 'looking through your folders';
    $('#lib-resync').classList.toggle('spin', b); $('#set-resync').classList.toggle('spin', b);
    $('.tab[data-view="lib"]').classList.toggle('syncing', b);
    // while it runs: footer and empty state say so, and new videos show up every few seconds
    clearInterval(libLiveT);
    if (b) { renderLibrary(); libLiveT = setInterval(() => loadLibrary(), 4000); }
}
let libLiveT = null;
async function resync(quiet) {
    if (busy) return;
    try {
        libSummary = await invoke('library_resync');
        await loadLibrary();
        fillStats();
        if (!quiet || libSummary.errors.length) {
            toast(`Library synced · ${libSummary.videos} videos${libSummary.errors.length ? ' · ' + libSummary.errors[0] : ''}`, 4000);
        }
        if (libSummary.relinked) {
            const n = libSummary.relinked;
            setTimeout(() => toast(`✓ ${n} steamyscript${n === 1 ? '' : 's'} found ${n === 1 ? 'its' : 'their'} video again – it was renamed`, 6000), 1200);
        }
        if (libSummary.auto_in_trash) {
            const n = libSummary.auto_in_trash;
            setTimeout(() => toast(`${n} steamyscript${n === 1 ? ' is' : 's are'} in Eagle's trash and won't be used – to get ${n === 1 ? 'it' : 'them'} back: Eagle → Trash → Restore, then Resync library`, 9000), 4200);
        }
        renderSettingsLibrary();
    } catch (e) { fail(e); }
}
function bindFun() {
    bindLibExtras();
    bindLibX();   // (lib.js: folders, selecting, dragging)
    bindScriptScrub();
    setupAiView();
    setupPbMenus();
    goblinCheck();
    // steamygrind is Pro only: without it steamyedit is tab 05
    if (!isPro()) { $('.tab[data-view="grind"]')?.remove(); const e = $('.tab[data-view="edit"] small'); if (e) e.textContent = '05'; }
    invoke('autogen_gen').then(g => { BEAT_GEN = g || 1; }).catch(() => {});   // which steamyscript engine this is
    $('#fun-side').onclick = toggleFunSide;
    $('#side-connect').onclick = () => show('connect');
    // 1.0.3: everyone starts with the panel open once (before, a remembered "open" still started minimized without a script)
    try { if (!localStorage.getItem('st-funside-103')) { localStorage.removeItem('st-funside'); localStorage.setItem('st-funside-103', '1'); } } catch (_) {}
    setFunSide(localStorage.getItem('st-funside') !== '0');
    ['#lib-q', '#lib-sort', '#lib-src', '#lib-kind'].forEach(id => $(id).addEventListener('input', renderLibrary));
    // sort order + direction are remembered in this window's storage
    try { const k = JSON.parse(localStorage.getItem('st-libsort') || '{}'); if (k.sort) $('#lib-sort').value = k.sort; libReverse = !!k.reverse; } catch (e) {}
    $('#lib-sort').addEventListener('input', saveSort);
    $('#lib-dir').onclick = () => { libReverse = !libReverse; saveSort(); renderLibrary(); };
    $('#lib-resync').onclick = () => resync();
    $('#lib-check').onclick = scriptCheck;
    $('#sc-close').onclick = () => $('#scheck').classList.remove('on');
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#scheck').classList.contains('on')) $('#scheck').classList.remove('on'); });
    bindPlayer();
}
// steamylib's own state (this window's storage): view, tile size, extra filters
let libView = 'grid', libSize = 196, libF = { len: '', int: '', tag: '', dirs: [] }, lastRows = [], libTreeOn = true;
// Intensity from the script: average speed while it moves (units per second)
const INT_LEVELS = [['calm', 'Calm', 100], ['easy', 'Easy', 175], ['medium', 'Medium', 250], ['fast', 'Fast', 325], ['wild', 'Wild', Infinity]];
function intLevel(r) {
    if (!r.script_path || !(r.speed > 0)) return null;
    const k = INT_LEVELS.findIndex(l => r.speed < l[2]);
    return { n: k + 1, id: INT_LEVELS[k][0], word: INT_LEVELS[k][1] };
}
const LENGTHS = [['short', 'Under 5 min', d => d < 300], ['medium', '5 – 20 min', d => d >= 300 && d <= 1200], ['long', 'Over 20 min', d => d > 1200]];
const tagsOf = r => (r.tags || '').split(',').filter(Boolean);
/** 1.4.4 – what a funscript says about itself (title, creator, tags, performers …) – from the library row, parsed once */
const scriptMetaOf = r => { if (r._meta === undefined) { try { r._meta = r.script_meta ? JSON.parse(r.script_meta) : {}; } catch (_) { r._meta = {}; } } return r._meta; };
/** its script was saved from steamyedit: steamytoy wrote it, so steamylib's right-click menu can delete it. (1.5.2 marked
 *  these EDITED; 1.5.7 took the mark out – user: "it just very confusing what is edited") */
const isEdited = r => !!r.script_path && !r.auto && !!scriptMetaOf(r).edited;
const metaText = r => { const m = scriptMetaOf(r); return [m.title, m.creator, ...(m.tags || []), ...(m.performers || [])].filter(Boolean).join(' ').toLowerCase(); };
const allTags = () => [...new Set(lib.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b));
function libFiltered() {
    const q = $('#lib-q').value.trim().toLowerCase(), kind = $('#lib-kind').value;
    const inFolder = r => !libF.dirs.length || libF.dirs.some(k => libTree.members.get(k)?.has(r.id));
    const len = LENGTHS.find(l => l[0] === libF.len);
    return lib.filter(r => (kind === 'hidden' ? r.hidden : !r.hidden)
        && (!q || r.name.toLowerCase().includes(q) || tagsOf(r).some(t => t.toLowerCase().includes(q)) || metaText(r).includes(q)) && inFolder(r)
        && (!kind || kind === 'hidden' || (kind === 'auto' ? hasSteamy(r) : kind === 'real' ? (r.script_path && !r.auto) : kind === 'none' ? !r.script_path : r.plays === 0))
        && (!len || (r.duration > 0 && len[2](r.duration)))
        && (!libF.int || intLevel(r)?.id === libF.int)
        && (!libF.tag || tagsOf(r).includes(libF.tag)));
}
// half-watched: stopped after the first 10 s and more than 15 s before the end
const halfWatched = r => !r.hidden && r.duration > 0 && r.last_pos >= 10 && r.last_pos < r.duration - 15;
function renderLibrary() {
    if (!S) return;
    const sort = $('#lib-sort').value;
    buildLibTree(); renderLibTree();
    renderKindCounts();
    renderLibFilters();
    let rows = libFiltered();
    const by = { added: (a, b) => b.added - a.added, name: (a, b) => a.name.localeCompare(b.name), duration: (a, b) => b.duration - a.duration, plays: (a, b) => b.plays - a.plays, last: (a, b) => b.last_played - a.last_played, intensity: (a, b) => (b.script_path ? b.speed : -2) - (a.script_path ? a.speed : -2) };
    rows.sort(by[sort] || by.added);
    if (libReverse) rows.reverse();
    lastRows = rows;
    renderSortDir(sort);
    $('#lib-count').textContent = lib.filter(r => !r.hidden).length;
    const grid = $('#grid'), empty = $('#lib-empty');
    grid.classList.toggle('list', libView === 'list'); grid.classList.toggle('one', oneClick());
    grid.style.setProperty('--tile', libSize + 'px');
    // favorites get their own section on top; the rest follows below (nothing shows twice).
    // "Continue watching" (if switched on) is a shortcut row above them, only while nothing is filtered.
    const plain = !$('#lib-q').value.trim() && !$('#lib-kind').value && !libF.len && !libF.int && !libF.tag && !libF.dirs.length;
    const cw = S.library.continue_watching && plain ? lib.filter(halfWatched).sort((a, b) => b.last_played - a.last_played).slice(0, libView === 'list' ? 5 : 8) : [];
    const favs = rows.filter(r => r.fav), rest = rows.filter(r => !r.fav);
    const head = libView === 'list' ? `<div class="listhead"><span></span>${[['name', 'Name'], ['', 'Script'], ['intensity', 'Intensity'], ['duration', 'Length'], ['plays', 'Played'], ['last', 'Last played']]
        .map(([k, w]) => `<span${k ? ` data-sort="${k}" class="${k === sort ? 'on' : ''}"` : ''}>${w}${k === sort ? (libReverse ? ' ↑' : ' ↓') : ''}</span>`).join('')}</div>` : '';
    const section = (title, list, cls, resume) => list.length
        ? `<section class="libsec ${cls}">${title ? `<div class="libhead">${title}<span class="s-count">${list.length}</span></div>` : ''}${head}<div class="grid">${list.map(r => tileHtml(r, resume)).join('')}</div></section>` : '';
    grid.innerHTML = section(`${icon('i-play')}Continue watching`, cw, 'cw', true)
        + section(`${icon('i-star')}Favorites`, favs, 'favs') + section(favs.length || cw.length ? 'All videos' : '', rest, 'rest');
    $$('#grid .tile').forEach(t => {
        bindTile(t);   // (lib.js)
    });
    $$('#grid .listhead [data-sort]').forEach(s => s.onclick = () => {
        if ($('#lib-sort').value === s.dataset.sort) libReverse = !libReverse;
        else { $('#lib-sort').value = s.dataset.sort; libReverse = false; }
        saveSort(); renderLibrary();
    });
    renderLibraryRest(rows, empty);
    libSelKeep();
    if (S.censor?.on) $$('#grid .thumb').forEach(t => { czSet(t); censorRO.observe(t); });
}
// What drives the toy for this video – shown on the picture, the first thing you see
const CAPSULE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9.5" y="4" width="5" height="16" rx="2.5" fill="currentColor"/><path d="M6.5 8.5c-1.2 2.2-1.2 4.8 0 7M17.5 8.5c1.2 2.2 1.2 4.8 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
/** Has a steamyscript – as its only script, or next to its own funscript. */
const hasSteamy = r => !!r.auto || (r.autos || '').split(',').some(Boolean);
// ---- 0.28.10: what a steamyscript is, at all times – the name says which app made it, the icon how:
// bars = from the music (beat), hips = from the action (grind)
const PRO_APP = () => !proHidden();   // (0.30.0: one app – Pro's scripts are named by how they were made)
/** a steamyscript file (or the one being made) → { pro, grind } */
function scriptLook(path, engine) {
    const n = (path || '').split(/[\\/]/).pop().toLowerCase();
    const gen = engine === 'gen' || /(^| )gen( |\.)/.test(n);
    return { pro: PRO_APP() && (gen || /(^| )steamyproscript( |\.)/.test(n)), grind: !gen && (engine === 'grind' || /(^| )grind( |\.)/.test(n)), gen };
}
/** the word for a new one, in this app */
const scriptWord = () => isPro() ? 'steamyproscript' : 'steamyscript';
/** the label: icon + name (steamy<b>pro</b>script in Pro) */
function scriptBadge(look) {
    return `<span class="sk-ic">${CAPSULE_SVG}</span>${look.pro ? '<span class="sk-n">steamy<b>pro</b>script</span>' : '<span class="sk-n">steamyscript</span>'}`;
}
function scriptMark(r) {
    if (!r.script_path) return '<span class="mark none">No script</span>';
    if (r.auto) {
        const have = (r.autos || '').split(',').filter(Boolean), want = wantedKind();
        const old = have.includes('any');
        const ic = k => {
            const on = have.includes(k);
            return `<svg class="i ${on ? 'on' : old ? 'old' : ''}"><use href="#${KIND_ICON[k]}"/></svg>`;
        };
        const says = ['vibrate', 'stroke'].map(k => `${k === 'vibrate' ? 'Vibrators' : 'Strokers'}: ${have.includes(k) ? 'made' : old ? 'uses the older steamyscript' : 'not made yet'}`).join(' · ');
        const fits = have.includes(want) ? '' : ` – none for your ${want === 'stroke' ? 'stroker' : 'vibrator'} yet, open the video to make it`;
        const lk = scriptLook((r.auto_paths || '').split('|')[0]);
        return `<span class="mark auto${lk.pro ? ' pro' : ''}" title="${lk.pro ? 'steamyproscript' : 'steamyscript'} – made by steamytoy. ${says}${fits}">${scriptBadge(lk)}<span class="ak">${ic('vibrate')}${ic('stroke')}</span></span>`;
    }
    const word = `${icon('i-wave')}Funscript`;
    if (hasSteamy(r)) { const lk = scriptLook((r.auto_paths || '').split('|')[0]); return `<span class="mark real">${word}<span class="also${lk.pro ? ' pro' : ''}">+ <span class="sk-ic">${CAPSULE_SVG}</span></span></span>`; }
    return `<span class="mark real">${word}</span>`;
}
// Intensity as five little bars (+ the word): calm … wild
function intMeter(r, word) {
    const l = intLevel(r);
    if (!l) return '';
    return `<span class="intm lv${l.n}" title="Intensity: ${l.word} – the script moves ${Math.round(r.speed)} units per second on average">${'<i></i>'.repeat(5)}${word ? `<em>${l.word}</em>` : ''}</span>`;
}
// The script along the video as a thin strip: brighter = faster
function stripHtml(r) {
    if (!r.strip) return '<div class="strip none"></div>';
    const n = r.strip.length, stops = [...r.strip].map((c, i) => {
        const a = (parseInt(c, 16) / 15).toFixed(2);
        return `rgba(255,61,242,${a}) ${(i / n * 100).toFixed(2)}% ${((i + 1) / n * 100).toFixed(2)}%`;
    });
    return `<div class="strip" style="background:linear-gradient(90deg,${stops.join(',')})"></div>`;
}
function tileHtml(r, resume) {
        const prog = r.duration > 0 && r.last_pos > 0 ? Math.min(100, r.last_pos / r.duration * 100) : 0;
        const tags = tagsOf(r);
        const meta = resume ? `Continue at ${fmt(r.last_pos)}` : r.plays ? r.plays + '× played' : 'new';
        return `<button class="tile${r.hidden ? ' ishidden' : ''}" data-id="${r.id}"${resume ? ' data-resume="1"' : ''} ${S.censor?.on && S.censor?.names ? '' : `aria-label="${esc(r.name)}"`}><div class="thumb">${r.thumb_path ? `<img class="th-bg" loading="lazy" src="${fileSrc(r.thumb_path)}" alt=""><img class="th" loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}
            <span class="fav ${r.fav ? 'on' : ''}" role="button" aria-label="Favorite" title="${r.fav ? 'Remove from favorites' : 'Add to favorites'}">${icon('i-star')}</span>
            <span class="more" role="button" aria-label="More">${icon('i-more')}</span>
            <span class="go" role="button" aria-label="Play">${icon('i-play')}</span>
            ${scriptMark(r)}
            ${r.duration ? `<span class="dur">${fmt(r.duration)}</span>` : ''}${prog ? `<i class="bar2" style="width:${prog}%"></i>` : ''}</div>
            ${r.script_path ? stripHtml(r) : '<div class="strip none"></div>'}
            <span class="t">${esc(r.name)}</span>
            <span class="m">${meta}${intMeter(r)}</span>
            ${tags.length ? `<span class="tg">${tags.map(t => `<b>${esc(t)}</b>`).join('')}</span>` : ''}
            <span class="c c-script">${scriptMark(r)}</span><span class="c c-int">${intMeter(r, true)}</span>
            <span class="c c-len">${r.duration ? fmt(r.duration) : '–'}</span><span class="c c-plays">${resume ? 'at ' + fmt(r.last_pos) :r.plays ? r.plays + '×' : 'new'}</span>
            <span class="c c-last">${r.last_played ? ago(r.last_played) : '–'}</span></button>`;
}

// ---- steamylib extras: filters popover, tile menu, view, queue, surprise me
// remembered: list or tiles, tile size, the folder (tree), filters, which scripts, which source folder
function saveLibView() { try { localStorage.setItem('st-libview', JSON.stringify({ view: libView, size: libSize, f: libF, tree: libTreeOn, kind: $('#lib-kind')?.value || '', src: libSrc })); } catch (e) {} }
let libSrc = '';
// ------------------------------------------------------------------ steamylib: the script check (0.22.0)
const SCHECK_GROUPS = [['long', 'Longer than the video'], ['short', 'Ends far too early'], ['missing', 'File is gone'], ['broken', "Can't be read"], ['shared', 'One file for several videos'], ['copy', 'The same moves twice']];
async function scriptCheck() {
    $('#scheck').classList.add('on');
    $('#scheck-t').textContent = 'Looking through your funscripts…'; $('#scheck-list').innerHTML = '';
    try {
        const items = await invoke('library_check');
        const sc = (k, s) => (S.censor?.on && S.censor?.names !== false) ? `<span class="cz">${s}</span>` : s;
        $('#scheck-t').innerHTML = items.length ? `<b>${items.length}</b> thing${items.length > 1 ? 's' : ''} to look at. Nothing is changed – open a video to fix it (steamyedit, or the timing check), or ignore what's fine.`
            : '<span class="ok-t">✓</span> Nothing found – every funscript fits its video.';
        $('#scheck-list').innerHTML = SCHECK_GROUPS.map(([k, title]) => {
            const g = items.filter(x => x.kind === k); if (!g.length) return '';
            return `<div class="scheck-group">${title} · ${g.length}</div>` + g.map(x => `<div class="scheck-item"><b>${sc(k, esc(x.name))}</b><button class="s-btn" data-open="${x.id}">Open</button><span>${esc(x.detail).replace(/(script of: )(.*)( – a copy)/, (_, a, n, z) => a + sc(k, n) + z)}</span></div>`).join('');
        }).join('');
        $$('#scheck-list [data-open]').forEach(b => b.onclick = () => { $('#scheck').classList.remove('on'); openVideo({ id: +b.dataset.open }); });
    } catch (e) { $('#scheck-t').textContent = String(e?.message || e); }
}
function closePops(except) { $$('.pop').forEach(p => { if (p !== except) p.classList.add('hidden'); }); }
document.addEventListener('mousedown', e => { if (!e.target?.closest?.('.pop, .popwrap, .tile .more')) closePops(); });
function renderLibFilters() {
    const tags = allTags();
    if (libLoaded && lib.length && libF.tag && !tags.includes(libF.tag)) libF.tag = '';
    const n = (libF.len ? 1 : 0) + (libF.int ? 1 : 0) + (libF.tag ? 1 : 0);
    $('#lib-more-n').textContent = n; $('#lib-more-n').classList.toggle('hidden', !n);
    $('#lib-more').classList.toggle('on', !!n);
    const chips = (key, items) => `<div class="chips">${[['', 'Any'], ...items].map(([v, w]) => `<button data-k="${key}" data-v="${esc(v)}" class="${libF[key] === v ? 'on' : ''}">${esc(w)}</button>`).join('')}</div>`;
    $('#lib-filters').innerHTML = `<span class="s-label">Length</span>${chips('len', LENGTHS.map(l => [l[0], l[1]]))}
        <span class="s-label">Intensity <small>from the script's speed</small></span>${chips('int', INT_LEVELS.map(l => [l[0], l[1]]))}
        <span class="s-label">Your tags</span>${tags.length ? chips('tag', tags.map(t => [t, t])) : '<div class="hint">No tags yet – right-click a video (or its ⋯ button) → Tags.</div>'}
        ${n ? '<button class="s-btn s-btn-ghost" id="lf-clear">Clear these filters</button>' : ''}`;
    $$('#lib-filters .chips button').forEach(b => b.onclick = () => { libF[b.dataset.k] = b.dataset.v; saveLibView(); renderLibrary(); });
    $('#lf-clear') && ($('#lf-clear').onclick = () => { libF = { ...libF, len: '', int: '', tag: '' }; saveLibView(); renderLibrary(); });
}
/** "Delete this steamyscript?" – from its card or the library's right-click menu. t = { key, id, path } */
let delTarget = null;
function askDeleteAuto(t) {
    delTarget = t;
    $('#del-ask-h').textContent = `Delete this ${t.edited ? 'funscript' : scriptLook(t.path).pro ? 'steamyproscript' : 'steamyscript'}?`;
    $('#del-ask-k').textContent = t.edited ? `Only the script goes, the video stays.${t.auto ? ' Its steamyscript plays then.' : ''}` : 'The video and its own funscript stay. You can make a new steamyscript any time.';
    const inEagle = /\.info[\\/][^\\/]+$/i.test(t.path);
    $('#del-ask-t').innerHTML = `<b>${czHas('names') ? 'The script' : esc(t.path.split(/[\\/]/).pop())}</b> will be removed. ` + (inEagle
        ? 'It goes to <b>Eagle’s trash</b> – restore it there if you change your mind (Eagle has to be open).'
        : 'It moves to steamytoy’s <b>deleted steamyscripts</b> folder – you can get it back from there.');
    $('#del-ask').classList.add('on');
}
// ---- 1.3.20 – steamy4k (user: "converting a 720p video into much better res as part of an optional button" → tested
// three Real-ESRGAN models → "go for x2plus" → "maybe steamy4k? … everything above 4k just takes too long" → "Let's build
// steamy4k but included with the funscript viewer and the video controls"). A queue on the left; the player in the
// middle (the picture, the script view, the controls – borrowed from steamybeat like steamyedit does) with a before /
// after on the paused frame; the settings for the picked video on the right. Up to 4K. The original stays as it is.
const K4_LOOK = { natural: 'Natural', sharp: 'Sharp', clean: 'Clean' };
let k4Q = (() => { try { return JSON.parse(localStorage.getItem('st-k4-queue') || '[]'); } catch (_) { return []; } })();
let k4Sel = -1, k4Run = false, k4Stopping = false, k4Home = null, k4Ba = null, k4BaX = 50, k4Dl = null;
k4Q.forEach(q => { if (q.state === 'running') q.state = 'waiting'; });
const k4Save = () => { try { localStorage.setItem('st-k4-queue', JSON.stringify(k4Q.map(q => ({ ...q, pct: q.state === 'done' ? 100 : 0 })))); } catch (_) {} };
const k4Opts = () => { try { return JSON.parse(localStorage.getItem('st-k4-opts') || 'null') || { size: 'x2', look: 'natural', quality: .65, dest: '' }; } catch (_) { return { size: 'x2', look: 'natural', quality: .65, dest: '' }; } };
/** frames a second, measured on this PC (per look, for a 720p frame, one pass) – the time guesses learn */
const k4Speed = () => { try { return { natural: 4.2, sharp: 6, clean: 6, ...JSON.parse(localStorage.getItem('st-k4-speed') || '{}') }; } catch (_) { return { natural: 4.2, sharp: 6, clean: 6 }; } };
function k4Secs(q) {
    const i = q.info; if (!i?.w || !i.dur) return 0;
    const fps = k4Speed()[q.opts.look] * (921600 / (i.w * i.h)) / (i.passes === 2 ? 5 : 1);
    return i.dur * (i.fps || 30) / Math.max(.05, fps);
}
const k4Dur = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)}` : s >= 90 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`;
/** a video into the queue (from a steamylib row) */
function k4Add(r) {
    if (!r?.video_path) return;
    if (k4Q.some(q => q.path === r.video_path && q.state !== 'done')) { k4Sel = k4Q.findIndex(q => q.path === r.video_path && q.state !== 'done'); k4Render(); return; }
    const scripts = [...(r.script_path && !r.auto ? [r.script_path] : []), ...(r.auto_paths || '').split('|').filter(Boolean)];
    k4Q.push({ id: r.id, key: r.key, name: r.name, path: r.video_path, eagle: r.source === 'eagle', scripts, opts: { ...k4Opts() }, state: 'waiting', pct: 0, info: null });
    k4Sel = k4Q.length - 1; k4Save(); k4Info(k4Q[k4Sel]); k4Render();
    toast(`steamy4k: ${czName(r.name)} is in the queue`);
}
async function k4Info(q) {
    try { q.info = await invoke('upscale_info', { path: q.path, opts: q.opts }); if (q.info?.why_not && q.state === 'waiting') q.state = 'skip'; else if (q.state === 'skip') q.state = 'waiting'; }
    catch (e) { q.info = { why_not: String(e) }; }
    k4Render();
}
function k4Render() {
    const list = $('#k4-list'); if (!list) return;
    $('#k4-n').textContent = k4Q.length ? `${k4Q.length} video${k4Q.length > 1 ? 's' : ''}` : '';
    list.innerHTML = k4Q.map((q, i) => {
        const inf = q.info || {}, sz = inf.w ? `<b>${Math.min(inf.w, inf.h)}p → ${Math.min(inf.out_w, inf.out_h) >= 2160 ? '4K' : Math.min(inf.out_w, inf.out_h) + 'p'}</b> · ${K4_LOOK[q.opts.look]}` : '…';
        const st = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="pl" data-play="${i}">▶ Play the copy</button></span>` : q.state === 'running' ? `<span class="st run">${Math.round(q.pct || 0)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>` : `<span class="st">waiting${k4Secs(q) ? `<br>~${k4Dur(k4Secs(q))}` : ''}</span>`;
        const note = q.state === 'skip' || q.state === 'error' ? `<span class="w">${esc(q.err || inf.why_not || '')}</span>` : `${sz}${inf.dur ? ` · ${fmt(inf.dur)}` : ''}`;
        return `<div class="k4-r${i === k4Sel ? ' sel' : ''}" data-i="${i}"><span class="nm">${esc(q.name)}</span>${st.replace('</span>', `${q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : ''}</span>`)}<span class="mt">${note}</span><span class="bar"><i style="width:${q.state === 'done' ? 100 : q.pct || 0}%"></i></span></div>`;
    }).join('');
    $$('#k4-list .k4-r').forEach(el => el.onclick = e => { if (e.target.dataset.x != null || e.target.dataset.play != null) return; k4Pick(+el.dataset.i); });
    $$('#k4-list [data-play]').forEach(b => b.onclick = e => { e.stopPropagation(); k4PlayCopy(k4Q[+b.dataset.play]); });
    $$('#k4-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); const i = +b.dataset.x; k4Q.splice(i, 1); if (k4Sel >= k4Q.length) k4Sel = k4Q.length - 1; k4Save(); k4Render(); });
    const left = k4Q.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + (q.state === 'running' ? q.left || 0 : k4Secs(q)), 0);
    $('#k4-tot').innerHTML = left ? `All together <b>~${k4Dur(left)}</b>` : k4Q.length ? 'Nothing waiting' : '';
    $('#k4-go').disabled = k4Run || !k4Q.some(q => q.state === 'waiting');
    $('#k4-go').textContent = k4Run ? (k4Stopping ? 'Stops after this one…' : '● Running…') : '▶ Start the queue';
    $('#k4-stop').disabled = !k4Run;
    k4RenderSet();
}
function k4RenderSet() {
    const q = k4Q[k4Sel]; $('#v-k4').classList.toggle('k4-empty', !q);
    if (!q) { $('#k4-set-n').textContent = 'pick a video in the queue'; $('#k4-out').textContent = ''; $('#k4-model').innerHTML = ''; return; }
    const o = q.opts, inf = q.info || {};
    $('#k4-set-n').textContent = q.name;
    $$('#k4-size button').forEach(b => b.classList.toggle('on', b.dataset.v === o.size));
    $$('#k4-look button').forEach(b => b.classList.toggle('on', b.dataset.v === o.look));
    $$('#k4-dest button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'pick') === !!o.dest));
    $('#k4-dest-n').textContent = o.dest ? o.dest : q.eagle ? 'An Eagle video: the copy goes into Eagle, in the same folder.' : 'Next to the original.';
    setRange($('#k4-q'), Math.round(o.quality * 100));
    $('#k4-out').innerHTML = inf.w ? `${inf.w} × ${inf.h} → ${inf.out_w} × ${inf.out_h}<small>${inf.passes === 2 ? 'twice through the model' : ''}</small>` : inf.why_not ? `<small class="warn-t">${esc(inf.why_not)}</small>` : '…';
    invoke('upscale_model_row', { look: o.look }).then(m => {
        if (k4Q[k4Sel] !== q) return;
        $('#k4-model').innerHTML = `${esc(m.maker.split(' – ')[0])} · <a data-link="model-license:${m.id}">${esc(m.license)}</a> · <a data-link="model-page:${m.id}">the maker's page</a><br>${m.here ? 'On your PC – nothing is uploaded.' : `Downloaded once when the queue starts (${Math.max(1, Math.round(m.size / 1e6))} MB, from steamytoy's GitHub, checked against its fingerprint).`}`;
        $$('#k4-model [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    }).catch(() => {});
}
/** 1.3.22 – play the finished copy in the middle (user: "After upscale … Maybe have an option to re-generate the clip in
 *  higher res?"): a copy next to the video opens from its file; one in Eagle from steamylib once it's synced */
async function k4PlayCopy(q) {
    if (!q) return;
    if (q.out) { await openVideo({ path: q.out, stay: true }); k4Enter(); return; }
    const stem = (q.info?.out_name || '').replace(/\.mp4$/i, '').toLowerCase();
    const row = lib.find(r => (r.name || '').toLowerCase() === stem);
    if (row) { await openVideo({ id: row.id, stay: true }); k4Enter(); return; }
    toast('The copy is in Eagle – resync steamylib once, then it plays here.', 5000);
}
/** pick a queue row: its settings show, and it plays in the middle (without leaving the tab) */
async function k4Pick(i) {
    k4Sel = i; k4BaOff(); k4Render();
    const q = k4Q[i]; if (!q) return;
    if (!q.info) k4Info(q);
    if (cur?.info?.video_path !== q.path) { await openVideo(q.id ? { id: q.id, stay: true } : { path: q.path, stay: true }); k4Enter(); }
}
function k4Set(ch) {
    const q = k4Q[k4Sel]; if (!q || q.state === 'running' || q.state === 'done') return;
    Object.assign(q.opts, ch); localStorage.setItem('st-k4-opts', JSON.stringify({ ...q.opts, dest: q.opts.dest }));
    k4BaOff(); k4Save(); k4Info(q);
}
// ---- the player moves in (and back out)
function k4Enter() {
    const pl = $('#player'), slot = $('#k4-player'); if (!pl || !slot) return;
    if (!k4Home) k4Home = { parent: pl.parentNode, next: pl.nextSibling };
    $('#k4-none').classList.toggle('hidden', !!cur);
    if (cur && pl.parentNode !== slot) { const v = video(), playing = !v.paused; slot.appendChild(pl); if (playing && v.paused) v.play().catch(() => {}); requestAnimationFrame(drawHeat); }
    // (1.4.7, user: "If i already have a video in gen or edit, it should just be auto added into 4k when i click the tab. But
    // the auto-add option should able to be toggled off in settings.") – once per video (not again after it's done or taken out)
    if (cur?.info?.video_path && S?.playback?.k4_auto_add !== false && !k4Q.some(q => q.path === cur.info.video_path) && k4AutoFor !== cur.info.key) {
        k4AutoFor = cur.info.key;
        k4Add(k4RowOfCur());
    }
    if (k4Sel < 0 && k4Q.length) k4Sel = k4Q.findIndex(q => q.path === cur?.info?.video_path);
    k4Render();
}
let k4AutoFor = '';
/** the open video as a steamylib row (for steamy4k's queue) */
function k4RowOfCur() { return lib.find(x => x.key === cur.info.key) || { id: cur.info.id, key: cur.info.key, name: cur.info.name, video_path: cur.info.video_path, source: cur.info.source, script_path: cur.realPath || '', auto: false, auto_paths: '' }; }
function k4Leave() {
    k4BaOff();
    const pl = $('#player'); if (!pl || !k4Home || pl.parentNode === k4Home.parent) return;
    const v = video(), playing = !v.paused;
    k4Home.parent.insertBefore(pl, k4Home.next);
    if (playing && v.paused) v.play().catch(() => {});
}
// ---- before / after on the paused frame
function k4VideoRect() {
    const st = $('#stage'), v = video(); if (!st || !v.videoWidth) return null;
    const W = st.clientWidth, H = st.clientHeight, k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    return { l: (W - w) / 2, t: (H - h) / 2, w, h };
}
function k4BaDraw() {
    if (!k4Ba) return; const r = k4VideoRect(); if (!r) return;
    const img = k4Ba.querySelector('img'), kn = k4Ba.querySelector('.kn'), x = r.w * k4BaX / 100;
    Object.assign(img.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', clipPath: `inset(0 0 0 ${k4BaX}%)` });
    Object.assign(kn.style, { left: r.l + x - 1 + 'px', top: r.t + 'px', height: r.h + 'px' });
    k4Ba.querySelector('.tg.l').style.cssText = `left:${r.l + 10}px;top:${r.t + 10}px`;
    k4Ba.querySelector('.tg.r').style.cssText = `right:${$('#stage').clientWidth - r.l - r.w + 10}px;top:${r.t + 10}px`;
}
function k4BaOff() { if (k4Ba) { k4Ba.remove(); k4Ba = null; } $('#k4-ba-b')?.classList.remove('on'); }
async function k4BaOn() {
    const q = k4Q[k4Sel], v = video();
    if (!q || !cur || cur.info?.video_path !== q.path) { toast('Pick the video in the queue first – it plays here.'); return; }
    if (q.info?.why_not) { toast(q.info.why_not); return; }
    const m = await invoke('upscale_model_row', { look: q.opts.look }).catch(() => null);
    if (!m?.here) { $('#k4-ba-st').textContent = `The ${K4_LOOK[q.opts.look]} model comes first – start the queue once, or pick a look you have.`; return; }
    v.pause(); k4BaOff(); $('#k4-ba-b').classList.add('on'); $('#k4-ba-st').textContent = 'Upscaling this frame…';
    // (1.3.23, user: "The before and after keeps pressing play when i try to drag too early. the video should get blurry
    // until it is done. and also the frames seem to me not the same") – right away: the picture blurred and the clicks
    // caught; the frame comes from the player itself (exactly the one you see), not from a seek
    k4Ba = document.createElement('div'); k4Ba.className = 'k4-ba busy';
    k4Ba.innerHTML = `<div class="blur"><span><i class="au-spin"></i>Upscaling this frame…</span></div>`;
    const stop = e => { e.stopPropagation(); e.preventDefault(); };
    for (const ev of ['pointerdown', 'mousedown', 'click', 'dblclick']) k4Ba.addEventListener(ev, stop);
    $('#stage').appendChild(k4Ba);
    { const r = k4VideoRect(), b = k4Ba.querySelector('.blur'); if (r) Object.assign(b.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' }); }
    const busy = k4Ba;
    try {
        const w = v.videoWidth, h = v.videoHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
        for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
        let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
        const png = await invoke('upscale_preview_frame', { rgb: btoa(bin), w, h, opts: q.opts });
        if (k4Ba !== busy) return;   // closed meanwhile
        k4BaOff(); $('#k4-ba-b').classList.add('on');
        k4Ba = document.createElement('div'); k4Ba.className = 'k4-ba';
        for (const ev of ['click', 'dblclick']) k4Ba.addEventListener(ev, stop);
        const i = q.info || {};
        k4Ba.innerHTML = `<img src="${fileSrc(png)}"><i class="kn"></i><span class="tg l">${Math.min(i.w, i.h)}p as it is</span><span class="tg r">${Math.min(i.out_w, i.out_h) >= 2160 ? '4K' : Math.min(i.out_w, i.out_h) + 'p'} · ${K4_LOOK[q.opts.look]}</span>`;
        $('#stage').appendChild(k4Ba);
        const drag = e => { const r = k4VideoRect(), b = $('#stage').getBoundingClientRect(); if (!r) return; k4BaX = clamp((e.clientX - b.left - r.l) / r.w * 100, 0, 100); k4BaDraw(); };
        k4Ba.onmousedown = e => { drag(e); const mv = ev => drag(ev), up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); };
        k4Ba.querySelector('img').onload = k4BaDraw; k4BaDraw();
        $('#k4-ba-st').textContent = `${fmt(v.currentTime)} – drag across the picture · it goes away when the video plays`;
    } catch (e) { if (k4Ba === busy) k4BaOff(); $('#k4-ba-st').textContent = `Couldn't make the preview: ${e}`; }
}
// ---- the queue runs
async function k4Start() {
    if (k4Run) return;
    k4Run = true; k4Stopping = false; k4Render();
    while (!k4Stopping) {
        const q = k4Q.find(x => x.state === 'waiting'); if (!q) break;
        if (!q.info || q.info.why_not) { await k4Info(q); if (q.state === 'skip') continue; }
        try {
            const m = await invoke('upscale_model_row', { look: q.opts.look });
            if (!m.here || !q.info.ffmpeg_here) {
                q.state = 'running'; q.pct = 0; k4Render();
                await invoke('upscale_get_model', { look: q.opts.look });
                await new Promise((res, rej) => { k4Dl = { res, rej }; });
                await k4Info(q); if (q.state === 'skip') continue;
            }
            q.state = 'running'; q.pct = 0; q.left = k4Secs(q); q.t0 = Date.now(); k4Render();
            await invoke('upscale_start', { path: q.path, opts: q.opts, scripts: q.opts.scripts === false ? [] : (k4ScriptsOn() ? q.scripts : []) });
            const r = await new Promise(res => { q.wait = res; });
            if (r.state === 'done' || r.state === 'done-eagle') {
                q.state = 'done'; q.pct = 100; q.out = r.state === 'done' ? r.out : ''; q.inEagle = r.state === 'done-eagle';
                // the time guesses learn this PC's speed
                const i = q.info, secs = (Date.now() - q.t0) / 1000, frames = i.dur * (i.fps || 30);
                if (secs > 5 && frames) { const sp = k4Speed(); sp[q.opts.look] = frames / secs * (i.w * i.h / 921600) * (i.passes === 2 ? 5 : 1); localStorage.setItem('st-k4-speed', JSON.stringify(sp)); }
                if ($('#k4-hide').classList.contains('s-on') && q.key) { invoke('set_hidden', { key: q.key, on: true }).then(() => { lib.filter(x => x.key === q.key).forEach(x => x.hidden = true); }).catch(() => {}); }
                toast(`steamy4k: ${czName(q.name)} done${q.inEagle ? ' – in Eagle' : ''} · steamylib finds it after the next resync`, 5000);
            } else if (r.state === 'stopped') { q.state = 'waiting'; q.pct = 0; break; }
            else { q.state = 'error'; q.err = r.error || 'unknown'; }
        } catch (e) { q.state = 'error'; q.err = String(e); }
        k4Save(); k4Render();
    }
    const all = !k4Stopping && !k4Q.some(q => q.state === 'waiting');
    k4Run = false; k4Stopping = false; k4Save(); k4Render(); k4TabProg(null);
    if (all && k4Q.some(q => q.state === 'done') && $('#k4-shut').classList.contains('s-on')) {
        invoke('upscale_shutdown', { cancel: false }).catch(fail);
        toast('steamy4k is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
    }
}
const k4ScriptsOn = () => $('#k4-scripts').classList.contains('s-on');
function k4TabProg(pct) {
    const el = $('#tab-k4-prog'), tab = $('.tab[data-view="k4"]'); if (!el || !tab) return;
    const show = pct != null;   // (1.3.22: also while you're on steamy4k)
    el.classList.toggle('hidden', !show); el.textContent = show ? `${Math.round(pct)} %` : '';
    tab.classList.toggle('making', show); if (show) tab.style.setProperty('--p', pct / 100); else tab.style.removeProperty('--p');
}
function bindK4() {
    $('#k4-addcur').onclick = () => { if (!cur) { toast('Open a video first – or right-click one in steamylib → Add to steamy4k.'); return; } k4Add(k4RowOfCur()); };
    $('#k4-go').onclick = k4Start;
    $('#k4-stop').onclick = () => { if (!k4Run) return; k4Stopping = true; invoke('upscale_cancel'); k4Render(); };
    $$('#k4-size button').forEach(b => b.onclick = () => k4Set({ size: b.dataset.v }));
    $$('#k4-look button').forEach(b => b.onclick = () => k4Set({ look: b.dataset.v }));
    $$('#k4-dest button').forEach(b => b.onclick = async () => {
        if (b.dataset.v !== 'pick') { k4Set({ dest: '' }); return; }
        const f = await invoke('pick_folder', { title: 'Where should the upscaled copies go?' }).catch(() => null); if (f) k4Set({ dest: f });
    });
    $('#k4-q').addEventListener('input', e => { setRange(e.target, e.target.value); });
    $('#k4-q').addEventListener('change', e => k4Set({ quality: +e.target.value / 100 }));
    for (const id of ['#k4-scripts', '#k4-hide', '#k4-shut']) $(id).onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); if (id === '#k4-shut' && !e.currentTarget.classList.contains('s-on')) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    $('#k4-ba-b').onclick = () => (k4Ba ? k4BaOff() : k4BaOn());
    const v = video(); ['play', 'seeking'].forEach(ev => v.addEventListener(ev, () => { if (k4Ba) { k4BaOff(); $('#k4-ba-st').textContent = 'Pause on a spot and compare – one frame takes a second or two'; } }));
    addEventListener('resize', k4BaDraw);
    listen('upscale-models', p => {
        const q = k4Q.find(x => x.state === 'running');
        if (p.state === 'running' && q) { q.pct = p.all_size ? p.all_got / p.all_size * 100 : 0; q.left = 0; k4Render(); }
        if (p.state === 'done') k4Dl?.res();
        if (p.state === 'error' || p.state === 'stopped') k4Dl?.rej((p.errors || []).map(e => e[1]).join(' · ') || p.state);
    });
    listen('upscale', p => {
        const q = k4Q.find(x => x.state === 'running'); if (!q) return;
        if (p.state === 'running') {
            q.pct = p.total ? Math.min(100, p.done / p.total * 100) : 0; q.left = p.fps > 0 ? (p.total - p.done) / p.fps : q.left;
            k4TabProg(q.pct);
            const el = $(`#k4-list .k4-r[data-i="${k4Q.indexOf(q)}"]`);
            if (el) { el.querySelector('.bar i').style.width = q.pct.toFixed(1) + '%'; const st = el.querySelector('.st'); if (st) st.innerHTML = `${Math.round(q.pct)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}`; }
            return;
        }
        q.wait?.(p); q.wait = null;
    });
    k4Q.filter(q => !q.info).forEach(k4Info);
}

// Queue: videos that play one after another (kept in this window's storage)
let queue = [];
function saveQueue() {
    queue = queue.filter(id => lib.some(r => r.id === id));
    try { localStorage.setItem('st-queue', JSON.stringify(queue)); } catch (e) {}
    renderQueue();
}
function renderQueue() {
    $('#np-queue-n').textContent = queue.length; $('#np-queue-n').classList.toggle('hidden', !queue.length);
    const box = $('#queuebox');
    const rows = queue.map(id => lib.find(r => r.id === id)).filter(Boolean);
    box.innerHTML = `<div class="qhead"><span class="s-label">Up next</span><div class="grow"></div>
            <button class="s-btn s-btn-ghost" id="q-shuf" ${rows.length < 2 ? 'disabled' : ''}>${icon('i-shuffle')}Shuffle</button>
            <button class="s-btn s-btn-ghost" id="q-clear" ${rows.length ? '' : 'disabled'}>Clear</button></div>
        ${rows.length ? `<ol>${rows.map((r, i) => `<li><span>${esc(r.name)}</span><button data-i="${i}" aria-label="Remove">${icon('i-x')}</button></li>`).join('')}</ol>`
            : '<div class="hint">Nothing queued. In steamylib, right-click a video (or its ⋯ button) → Play next / Add to the queue. When a video ends, the next one starts.</div>'}
        <button class="s-btn" id="q-add" ${lastRows.length ? '' : 'disabled'}>${icon('i-plus')}Add everything steamylib shows (${lastRows.length})</button>`;
    $('#q-shuf').onclick = () => { for (let i = queue.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [queue[i], queue[k]] = [queue[k], queue[i]]; } saveQueue(); };
    $('#q-clear').onclick = () => { queue = []; saveQueue(); };
    $('#q-add').onclick = () => { lastRows.forEach(r => { if (!queue.includes(r.id) && r.id !== cur?.info?.id) queue.push(r.id); }); saveQueue(); };
    $$('#queuebox li button').forEach(b => b.onclick = () => { queue.splice(+b.dataset.i, 1); saveQueue(); });
}
function playNextInQueue() {
    while (queue.length) {
        const id = queue.shift();
        if (lib.some(r => r.id === id)) { saveQueue(); openVideo({ id, autoplay: true }); return true; }
    }
    saveQueue();
    return false;
}
function surpriseMe() {
    const pool = lastRows.filter(r => r.id !== cur?.info?.id);
    if (!pool.length) { toast('Nothing to pick from – change the filters in steamylib.'); return; }
    openVideo({ id: pool[Math.floor(Math.random() * pool.length)].id, autoplay: true });
}
// measure intensity + strip for new or changed scripts, then show them
async function fillStats() {
    try { if (await invoke('library_fill_stats') > 0) await loadLibrary(); } catch (e) { console.warn(e); }
}
function bindLibExtras() {
    try {
        const v = JSON.parse(localStorage.getItem('st-libview') || '{}');
        if (v.view === 'list') libView = 'list';
        if (v.size >= 140 && v.size <= 320) libSize = v.size;
        if (v.f) libF = { len: v.f.len || '', int: v.f.int || '', tag: v.f.tag || '', dirs: Array.isArray(v.f.dirs) ? v.f.dirs : v.f.folder ? [v.f.folder] : [] };
        if (v.tree === false) libTreeOn = false;
        if (v.kind && [...$('#lib-kind').options].some(o => o.value === v.kind)) $('#lib-kind').value = v.kind;
        if (typeof v.src === 'string') libSrc = v.src;
        queue = JSON.parse(localStorage.getItem('st-queue') || '[]').filter(Number.isFinite);
    } catch (e) {}
    setRange($('#lib-size'), libSize);
    $('#grid').style.setProperty('--tile', libSize + 'px');
    $('#lib-kind').addEventListener('input', saveLibView);
    $('#lib-src').addEventListener('input', () => { libSrc = $('#lib-src').value; saveLibView(); });
    $('#lib-size').oninput = () => { libSize = +$('#lib-size').value; setRange($('#lib-size'), libSize);$('#grid').style.setProperty('--tile', libSize + 'px'); saveLibView(); };
    const setView = v => { libView = v; $$('#lib-view button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('#lib-size').classList.toggle('hidden', v === 'list'); saveLibView(); };
    setView(libView);
    $$('#lib-view button').forEach(b => b.onclick = () => { setView(b.dataset.v); renderLibrary(); });
    $('#lib-more').onclick = () => { const p = $('#lib-filters'); closePops(p); p.classList.toggle('hidden'); };
    $('#np-queue').onclick = () => { const p = $('#queuebox'); closePops(p); renderQueue(); p.classList.toggle('hidden'); };
    $('#lib-random').onclick = $('#np-random').onclick = surpriseMe;
    $('#lib-treebtn').onclick = () => { libTreeOn = !libTreeOn; saveLibView(); renderLibTree(); };
    $('#set-cw').addEventListener('click', () => setTimeout(renderLibrary));
    renderQueue();
}
// Sort direction: each sort has a natural order (newest, A–Z, longest, most played, last played first); the button flips it
let libReverse = false;
const SORT_WORDS = { added: ['Newest first', 'Oldest first'], name: ['A → Z', 'Z → A'], duration: ['Longest first', 'Shortest first'],
                     plays: ['Most played first', 'Least played first'], last: ['Last played first', 'Played longest ago first'],
                     intensity: ['Wildest first', 'Calmest first'] };
function renderSortDir(sort) {
    const w = SORT_WORDS[sort] || SORT_WORDS.added, b = $('#lib-dir');
    // the arrow shows the direction: down = the natural order (big / new / A first), up = reversed
    b.querySelector('span').textContent = libReverse ? '↑' : '↓';
    b.title = `${w[libReverse ? 1 : 0]} – click for ${w[libReverse ? 0 : 1].toLowerCase()}`;
    b.classList.toggle('on', libReverse);
}
function saveSort() { try { localStorage.setItem('st-libsort', JSON.stringify({ sort: $('#lib-sort').value, reverse: libReverse })); } catch (e) {} }
function renderLibraryRest(rows, empty) {
    empty.classList.toggle('hidden', rows.length > 0);
    if (!rows.length) {
        empty.innerHTML = libF.dirs.length && libF.dirs.every(k => !libTree.members.get(k)?.size) ? `<div class="s-title-sm">This folder is empty</div><div>Drag videos onto it: from another folder here, or from Explorer.</div>`
            : lib.length ? '<div>Nothing matches these filters.</div>'
            : busy ? `<div class="s-title-sm">Syncing your library…</div><div>Your videos show up here as they are found.</div>`
            : `<div class="s-title-sm">No videos yet</div><div>Add the folders with your videos. steamytoy shows every video that has a funscript with the same name – and can make one for the others.</div>
               <div class="row"><button class="s-btn" id="e-resync">${icon('i-refresh')}Resync library</button><button class="s-btn" id="e-folder">${icon('i-plus')}Add folder</button></div>`;
        $('#e-resync') && ($('#e-resync').onclick = () => resync());
        $('#e-folder') && ($('#e-folder').onclick = addFolder);
    }
    const autoN = lib.filter(r => r.auto).length;
    const noneN = lib.filter(r => !r.script_path).length;
    $('#lib-foot').innerHTML = `<span>${lib.length} videos · ${lib.length - autoN - noneN} real scripts, ${autoN} auto${noneN ? `, ${noneN} without a script` : ''}</span>
        <span>${S.library.folders.length === 1 ? `Folder: <span class="cz-f">${esc(S.library.folders[0])}</span>` : S.library.folders.length + ' folders'}</span>
        ${libSummary && libSummary.orphans ? `<span>${libSummary.orphans} scripts without a video → Settings · Library</span>` : ''}`;
    $('#lib-synced').textContent = S.library.last_sync ? `synced ${ago(S.library.last_sync)}` : '';
}

// thumbnails for folder videos: grab a frame in the background, one at a time
let thumbBusy = false;
// (0.28.21: saved by the video's key – the library can be loaded again while this runs, e.g. a rescan, and a row id can
// belong to another video then; it went round until none is missing, so the rows of a new load get theirs too)
async function queueThumbs() {
    if (thumbBusy || !T) return;
    thumbBusy = true;
    const tried = new Set();
    for (let r; (r = lib.find(x => !x.thumb_path && !tried.has(x.key))); ) {
        tried.add(r.key);
        try {
            const data = await grabFrame(r.video_path, r);
            if (data) { const p = await invoke('save_thumb', { key: r.key, data }); lib.filter(x => x.key === r.key).forEach(x => x.thumb_path = p); }
        } catch (e) { /* unreadable video: keep the placeholder */ }
    }
    thumbBusy = false;
    renderLibrary();
}
function grabFrame(path, row) {
    return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = fileSrc(path);   // crossOrigin: so the frame can be read (the asset server allows it)
        const done = (x) => { v.removeAttribute('src'); v.load(); resolve(x); };
        const to = setTimeout(() => done(null), 8000);
        v.onloadedmetadata = () => {
            if (!row.duration && isFinite(v.duration)) { row.duration = v.duration; invoke('set_duration', { key: row.key, secs: v.duration }); }
            v.currentTime = spot(0);
        };
        // a dark frame (a fade, a black scene) makes a black tile: then a later spot – the brightest one if all are dark
        const spot = k => Math.min((v.duration || 5) * [.2, .45, .7][k], k ? 1e9 : 30);
        let k = 0, best = null;
        v.onseeked = () => {
            const c = document.createElement('canvas'); c.width = 384; c.height = 216;
            const g = c.getContext('2d', { willReadFrequently: true });
            const r = Math.min(c.width / v.videoWidth, c.height / v.videoHeight) || 1;
            const w = v.videoWidth * r, h = v.videoHeight * r;
            g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
            g.drawImage(v, (c.width - w) / 2, (c.height - h) / 2, w, h);
            let lum = 255;
            try { const d = g.getImageData((c.width - w) / 2, (c.height - h) / 2, Math.max(1, w), Math.max(1, h)).data; let s = 0; for (let i = 0; i < d.length; i += 64) s += d[i] + d[i + 1] + d[i + 2]; lum = s / 3 / (d.length / 64); } catch (_) {}
            if (!best || lum > best.lum) best = { lum, url: c.toDataURL('image/jpeg', .78) };
            if (lum < 24 && k < 2 && v.duration > 2) { k++; v.currentTime = spot(k); return; }
            clearTimeout(to); done(best.url);
        };
        v.onerror = () => { clearTimeout(to); reject(new Error('cannot read video')); };
    });
}

// favorites (kept in library.db, survive resyncs and restarts)
// when a favorite re-sorts the library, the tiles move under the mouse – a click in that moment opened the video that
// slid into the place (and stopped the steamyscript being made for the open one) (0.28.17)
let libResortAt = 0;
async function toggleFav(row) {
    const key = row?.key ?? cur?.info?.key;
    if (!key) return;
    const on = !(row ? row.fav : $('#np-fav').classList.contains('on'));
    try {
        await invoke('set_fav', { key, on });
        lib.filter(r => r.key === key).forEach(r => r.fav = on);
        if (cur?.info?.key === key) { cur.fav = on; $('#np-fav').classList.toggle('on', on); }
        libResortAt = performance.now();
        renderLibrary();
    } catch (e) { fail(e); }
}

// hover preview: the video plays muted inside the tile and jumps ahead every 2.5 s
let prevT = null, prevJump = null;
function startPreview(tile) {
    clearTimeout(prevT);
    prevT = setTimeout(() => {
        const row = lib.find(r => r.id === +tile.dataset.id);
        if (!row || !T || !tile.matches(':hover')) return;
        const th = tile.querySelector('.thumb');
        const v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = fileSrc(row.video_path);
        // (1.0.5: it used to jump to 15 / 35 / 55 / 75 % every 2.5 s – user: "jumping around when i hover over it")
        v.loop = true; v.style.opacity = '0';
        v.onloadedmetadata = () => { v.currentTime = (v.duration || 0) * .25; v.play().catch(() => {}); };
        v.addEventListener('playing', () => { v.style.opacity = '1'; }, { once: true });
        clearInterval(prevJump);
        th.appendChild(v);
    }, 350);
}
function stopPreview(tile) {
    clearTimeout(prevT); clearInterval(prevJump);
    tile.querySelectorAll('.thumb video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); });
}

// ------------------------------------------------------------------ sync test (toy timing calibration)
let calibOn = false, calibBpm = 90, audioCtx = null;
/** 1.3.2 – the speed test: the toy plays hits at 1 … 5 a second (half on, half off, through the same send limits as a
 *  script); you pick the fastest you still feel as separate hits – faster parts then play in half time (engine.rs
 *  half_time). User: "I think it's an issue with the toy and not the script." */
let ratePlaying = 0, rateT0 = 0, rateAnim = 0, rateLast = -1, rtGateOk = false;
const RT_VIB = [1, 2, 3, 4, 5, 6, 8, 10], RT_STR = [1, 1.5, 2, 2.5, 3, 4];
/** a stroker's fastest full strokes a second under its speed limit, over its range (engine FULL_STROKE_SPEED = 650) */
function strokeCapRate() { const t = tset(); return (t.speed_limit ?? .8) * 650 / (2 * Math.max(5, (t.stroke_max ?? 95) - (t.stroke_min ?? 5))); }
/** play a speed (0 = stop): the toy, and the square and strip (vibrator) or the rail (stroker) */
function rateStart(v) {
    const stroke = toyKind() === 'stroke';
    if (v && stroke && !rtGateOk) return;   // (1.3.12) never past the gate
    ratePlaying = v; rateT0 = performance.now(); rateLast = -1;
    if (v) invoke('rate_test_start', { perS: v }); else invoke('calib_stop');
    if (stroke) {
        cancelAnimationFrame(rateAnim);
        const knob = $('#rt-knob');
        if (v) { const step = () => {
                if (!ratePlaying) return;
                const ph = ((performance.now() - rateT0) / 1000 * ratePlaying) % 1, up = ph < .5 ? ph * 2 : 2 - ph * 2;   // 0 bottom … 1 top
                knob.style.top = `calc(${(1 - up).toFixed(4)} * (100% - 34px) + 6px)`;
                rateAnim = requestAnimationFrame(step);
            }; rateAnim = requestAnimationFrame(step); }
        renderRate(); return;
    }
    $('#rt-strip').innerHTML = v ? Array.from({ length: v }, (_, i) => `<s style="left:${(i + .5) / v * 100}%"></s>`).join('') + '<i class="head"></i>' : '';
    cancelAnimationFrame(rateAnim);
    if (v) { const beat = $('#rt-beat'), head = $('#rt-strip .head'), hits = [...$$('#rt-strip s')];
        const step = () => {
            if (!ratePlaying) return;
            const t = (performance.now() - rateT0) / 1000, ph = t % 1, k = Math.floor(t * ratePlaying);
            if (k !== rateLast) { rateLast = k; beat.classList.add('hit'); setTimeout(() => beat.classList.remove('hit'), 25); }
            head.style.left = ph * 100 + '%'; hits.forEach((h, i) => h.classList.toggle('lit', (i + .5) / ratePlaying <= ph));
            rateAnim = requestAnimationFrame(step);
        };
        rateAnim = requestAnimationFrame(step); }
    renderRate();
}
/** the sync & speed test's tabs (1.3.6) – switching stops whatever plays */
function calibTab(t) {
    calibStop(); if (ratePlaying) rateStart(0);
    const speed = t === 'speed', stroke = toyKind() === 'stroke';
    rtGateOk = false;   // (1.3.12) the gate asks again every time
    if (speed) {
        $$('#cb-speed .rt-vib').forEach(e => e.classList.toggle('hidden', stroke));
        $$('#cb-speed .rt-str').forEach(e => e.classList.toggle('hidden', !stroke));
        $('#rt-warn').classList.add('hidden');
        const cap = stroke ? strokeCapRate() : 99;
        $('#rt-play').innerHTML = (stroke ? RT_STR : RT_VIB).map(r => `<button data-v="${r}"${r > cap + 1e-6 ? ' disabled title="Faster than your speed limit allows over your range (Settings → Toys)"' : ''}>${r}</button>`).join('');
        $('#rt-play-n').textContent = stroke ? 'full strokes a second' : 'click one – the toy plays it';
        $('#rt-check').classList.remove('on'); $('#rt-go').disabled = true;
        $('#rt-gate').classList.toggle('hidden', !stroke);
    }
    $$('#cb-tabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === (speed ? 'speed' : 'timing')));
    $('#cb-timing').classList.toggle('hidden', speed); $('#cb-speed').classList.toggle('hidden', !speed);
    if (speed) renderRate();
}
function openRate() { openCalib(); calibTab('speed'); }
/** closing the window: the faster-sending try goes back to what's saved */
function closeRate() { if (ratePlaying) rateStart(0); invoke('toy_fast_test', { on: null }); }
function renderRate() {
    const m = tset().max_rate || 0;
    $$('#rt-play button').forEach(b => { const v = +b.dataset.v; b.classList.toggle('on', v === ratePlaying); b.classList.toggle('top', v === m); });
    $('#rt-big').firstChild.textContent = ratePlaying || '–';
    const stroke = toyKind() === 'stroke';
    $('#rt-big-s').textContent = ratePlaying ? `${stroke ? 'strokes' : 'hits'} a second · playing` : 'click a speed';
    $('#rt-warn').classList.toggle('hidden', !(stroke && ratePlaying));
    $('#rt-save').disabled = !ratePlaying;
    $('#rt-save').textContent = ratePlaying ? `Save ${ratePlaying} as my top speed` : 'Save as my top speed';
    $('#rt-top').textContent = m ? `${m} a second` : 'not set';
    $('#rt-clear').classList.toggle('hidden', !m);
    $$('#rt-send button').forEach(b => b.classList.toggle('on', (b.dataset.v === '1') === !!tset().fast_send));
    $('#rt-stop').disabled = !ratePlaying;
}
function openCalib() {
    if (toy?.state !== 'connected') { toast('Connect a toy first.'); return; }
    const stroke = toyKind() === 'stroke';
    $('#cb-title').textContent = `Sync & speed test · ${shortName(toyName())}`;   // (1.3.12: strokers get the speed tab too)
    $('#cb-beat').classList.toggle('hidden', stroke);
    $('#cb-rail').classList.toggle('hidden', !stroke);
    $('#cb-how').innerHTML = stroke
        ? `The marker reaches the <b>top or bottom</b> exactly on every beat (with a click). ${esc(shortName(toyName()))} should arrive at the same moment.<br>Toy late → move the timing to the left (more −). Toy early → to the right.<br><b>Fine with the toy on</b> – it stays inside your range and never goes past your speed limit.`
        : `The square flashes and clicks on every beat. ${esc(shortName(toyName()))} gives a <b>short pulse</b> – it should land exactly then.<br>Pulse late → move the timing to the left (more −). Pulse early → to the right.`;
    renderCalib();
    calibTab('timing');   // (1.3.6) always opens on Timing
    $('#calib').classList.add('on');
}
function renderCalib() {
    const v = tset().latency_ms ?? 0;
    $('#cb-val').textContent = fmtMs(v);
    setRange($('#cb-rng'), v);
    $$('#cb-bpm button').forEach(b => b.classList.toggle('on', +b.dataset.v === calibBpm));
    $('#cb-start').innerHTML = calibOn ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start`;
}
function setLatency(v) {
    tset().latency_ms = clamp(Math.round(v / 5) * 5, -400, 200);
    save(); renderCalib(); renderToy();
}
function calibStop() { if (calibOn) { calibOn = false; invoke('calib_stop'); } renderCalib(); }
function bindCalib() {
    $('#cb-close').onclick = () => { calibStop(); closeRate(); $('#calib').classList.remove('on'); };
    $('#calib').addEventListener('mousedown', e => { if (e.target.id === 'calib') $('#cb-close').click(); });
    $$('#cb-steps button, .cb-steps button').forEach(b => b.onclick = () => setLatency((tset().latency_ms ?? 0) + +b.dataset.d));
    $('#cb-rng').addEventListener('input', e => setLatency(+e.target.value));
    $$('#cb-bpm button').forEach(b => b.onclick = () => { calibBpm = +b.dataset.v; if (calibOn) invoke('calib_start', { bpm: calibBpm }); renderCalib(); });
    $('#cb-sound').onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); };
    $('#cb-start').onclick = () => {
        if (calibOn) { calibStop(); return; }
        audioCtx = audioCtx || new AudioContext();
        calibOn = true; invoke('calib_start', { bpm: calibBpm }); renderCalib();
    };
    listen('calib-beat', k => {
        if (!calibOn) return;
        if (toyKind() === 'stroke') {
            // beat k: the toy is at the top (even) or bottom (odd); the marker moves on and arrives at the next beat
            const rail = $('#cb-rail'), knob = $('#cb-knob'), period = 60000 / calibBpm;
            const atTop = k % 2 === 0;
            rail.classList.remove('hit-top', 'hit-bottom'); void rail.offsetWidth;
            rail.classList.add(atTop ? 'hit-top' : 'hit-bottom');
            setTimeout(() => rail.classList.remove('hit-top', 'hit-bottom'), 120);
            knob.style.transitionDuration = '0ms'; knob.style.top = atTop ? '6px' : 'calc(100% - 28px)';
            void knob.offsetWidth;
            knob.style.transitionDuration = period + 'ms'; knob.style.top = atTop ? 'calc(100% - 28px)' : '6px';
        } else {
            const b = $('#cb-beat'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90);
        }
        if ($('#cb-sound').classList.contains('s-on') && audioCtx) {
            const o = audioCtx.createOscillator(), g = audioCtx.createGain();
            o.frequency.value = 1400; g.gain.setValueAtTime(.35, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .05);
            o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .06);
        }
    });
    listen('stopped', () => { calibOn = false; renderCalib(); });
    listen('toy-lost', () => { calibOn = false; renderCalib(); $('#calib').classList.remove('on'); });
}

// ------------------------------------------------------------------ 03 steamybeat: player
const video = () => $('#video');
/** 1.4.1 – scrubbing keeps up (user: "the video playback is lagging behind the timeline scrubbing. It needs to keep up"):
 *  every move set currentTime again, and each new seek threw away the one still decoding – the picture only came once
 *  you stopped. Now one seek at a time: a position asked for while one runs waits (only the newest), and goes as soon
 *  as the picture is there – the frames follow the drag. Reading currentTime gives the newest position at once, so the
 *  timelines stay where the mouse is. For the one player everything shares (steamyedit, steamygen, steamy4k). */
function smoothSeek(v) {
    if (!v || v._smooth) return; v._smooth = true;
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    let want = null;
    v.addEventListener('seeked', () => { if (want != null) { const t = want; want = null; d.set.call(v, t); } });
    for (const ev of ['emptied', 'loadstart']) v.addEventListener(ev, () => { want = null; });
    Object.defineProperty(v, 'currentTime', {
        configurable: true,
        get() { return want ?? d.get.call(v); },
        set(t) { if (v.seeking) want = t; else { want = null; d.set.call(v, t); } },
    });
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
 *  Longer videos (and anything that can't be read) stream from the file as before. */
let memSrcUrl = null;
async function videoSrc(info) {
    if (memSrcUrl) { URL.revokeObjectURL(memSrcUrl); memSrcUrl = null; }
    const src = fileSrc(info.video_path), d = info.duration || 0, size = info.size || 0;
    const small = size > 0 && ((d > 0 && d <= 60 && size <= 300e6) || (d <= 0 && size <= 40e6));
    if (!small || !T) return src;
    try {
        const r = await fetch(src);
        if (!r.ok) return src;
        memSrcUrl = URL.createObjectURL(await r.blob());
        return memSrcUrl;
    } catch (_) { return src; }
}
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
        const o = await invoke('open_video', { id: arg.id ?? null, path: arg.path ?? null, kind: wantedKind() });
        cur = o;
        if (resetFeel()) cur.settings = { ...toyFine(), offset_ms: o.settings?.offset_ms || 0 };   // (1.4.6) a fresh feel – its own timing stays
        // 1.3.0: a new video starts with steamygen's sidebar at its top – now, and once more after it's drawn
        { const fs = $('#fun-studio'); if (fs) { fs.scrollTop = 0; requestAnimationFrame(() => requestAnimationFrame(() => { fs.scrollTop = 0; })); setTimeout(() => { if (cur === o) fs.scrollTop = 0; }, 400); } }
        loopA = loopB = null; $('#abmark').classList.add('hidden'); $('#pl-loop').classList.remove('on');
        v.src = await videoSrc(o.info);
        if (cur !== o) return false;   // (another video was opened while this one was read)
        if (resetFeel()) sendParams(true);
        // Continue watching: start where it stopped · queue / surprise me: start playing right away
        // (at: a given spot – e.g. reopened after its steamyscript was deleted in steamylib; 0.28.20: it was ignored)
        const startAt = arg.at ?? (arg.resume ? (lib.find(r => r.id === o.info.id)?.last_pos || 0) : 0);
        if (startAt > 0 || arg.autoplay) v.addEventListener('loadedmetadata', () => {
            if (startAt > 0) v.currentTime = startAt;
            if (arg.autoplay) v.play().catch(() => {});
        }, { once: true });
        v.playbackRate = 1; $('#pl-rate').textContent = '1.0×';
        v.volume = S.playback.volume ?? .7;
        v.classList.remove('hidden'); $('#stage-msg').classList.add('hidden');
        $('#nowplaying').innerHTML = `<span class="dim">Now playing</span>&nbsp; ${esc(o.info.name)}`;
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
// ------------------------------------------------------------------ steamyscript (built from the audio)
// new steamyscripts follow the music's beat and its drops ("On the beat", rhythm.rs); without a steady beat
// steamytoy falls back to following the sound by itself
// (1.2.0, the user's first-time defaults: Dynamics 100 %, Detail "every kick, fast rolls", Quiet sounds "all count")
const AUTO_DEFAULTS = { sensitivity: 1, density: 1, depth: 1, floor: 0, evenness: 0, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
// a stroker wants clear up-and-down moves: one stroke per beat, full height, steadier heights
// (1.3.4, learned from the user's 71 handmade funscripts – analysis\learning-stage1.md: Detail 0.75 brought the stroker
// version closer to what people script – Classic's music scripts strong/calm 0.38 → 0.46, Pro's clips timing 0.84 → 0.80
// of chance, the clips that were already close unchanged)
const AUTO_DEFAULTS_STROKE = { sensitivity: .5, density: .75, depth: 1, floor: 0, evenness: .55, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
const autoDefaults = kind => autoDefaultsFor(kind, $('#v-fun')?.dataset.kind === 'gen', cur?.info);   // steamytoy Pro: steamygen
/** (1.3.25) the start settings for any video – steamylib's queue makes Classic or Pro for videos that aren't open */
const autoDefaultsFor = (kind, pro, info) => {
    const toy = kind === 'stroke' || kind === 'vibrate' ? kind : '';
    const mine = defaultStyleFor(toy);          // your own default style for this kind of toy, if you set one
    const mv = styleVer(mine, toy);
    const engine = pro ? 'gen' : '';
    // steamygen: the bodies lock onto the beat, the balance from the video's folder / tags
    const genSet = engine === 'gen' ? { beat_lock: true, beat_ai: true, gen_balance: genBalanceFor(info) } : {};
    if (mv) return { ...mv, toy, engine, ...genSet };
    return { ...(kind === 'stroke' ? AUTO_DEFAULTS_STROKE : AUTO_DEFAULTS), toy, auto_recipe: engine === '' ? 'auto' : '', engine, ...genSet };
};
// ---- your own styles (S.auto_styles) – saved settings under a name, shareable as one .steamystyle file
// ---- the steamyscript's finer settings (0.24.0): song parts, groove, hit shape, layers – defaults play as before
const AP_DEF = { mix_groove: 1, mix_build: 1, mix_drop: 1, mix_break: 1, spd_groove: 1, spd_build: 1, spd_drop: 1, build_ramp: .5, drop_impact: 'hit', breaks: 'auto',
    progression: 0, rest_min: 0, accent: 0, push_ms: 0, fills: 0, variety: 0, cut_accent: 0, hit_soft: 0, tail: .5, stroke_tilt: 0, short_fast: 0, layers: false, layer_kick: 1, layer_snare: .5, layer_voice: 0 };
const AP_RANGE = { mix_groove: [0, 1.5], mix_build: [0, 1.5], mix_drop: [0, 1.5], mix_break: [0, 1.5], build_ramp: [0, 1], progression: [0, 1], accent: [0, 1], push_ms: [-40, 40],
    variety: [0, 1], cut_accent: [0, 1], hit_soft: [0, 1], tail: [0, 1], stroke_tilt: [-1, 1], layer_kick: [0, 1], layer_snare: [0, 1], layer_voice: [0, 1] };
const apGet = (p, k) => p?.[k] ?? AP_DEF[k];
const AP_FMT = {
    build_ramp: v => v < .35 ? 'late' : v < .65 ? 'even' : 'early',
    push_ms: v => Math.abs(v) < 1 ? 'on the beat' : `${v > 0 ? '+' : ''}${Math.round(v)} ms`,
    progression: v => v < .03 ? 'off' : Math.round(v * 100) + ' %', accent: v => v < .03 ? 'off' : Math.round(v * 100) + ' %', variety: v => v < .03 ? 'off' : Math.round(v * 100) + ' %',
    hit_soft: v => v < .1 ? 'sharp' : v < .6 ? 'softer' : 'swelling', tail: v => v < .35 ? 'short' : v < .65 ? 'medium' : 'long',
    stroke_tilt: v => v < -.3 ? 'slow down' : v > .3 ? 'fast down' : 'even',
};
const apFmt = (k, v) => AP_FMT[k] ? AP_FMT[k](v) : Math.round(v * 100) + ' %';
/** How many of a card's settings differ from the default – the card header's summary. */
function apChanged(p, keys) { const n = keys.filter(k => { const a = apGet(p, k), d = AP_DEF[k]; return typeof d === 'number' ? Math.abs(a - d) > .005 : a !== d; }).length; return n ? `${n} changed` : 'as is'; }
const AP_CARDS = { parts: ['mix_groove', 'mix_build', 'mix_drop', 'mix_break', 'spd_groove', 'spd_build', 'spd_drop', 'build_ramp', 'drop_impact', 'breaks', 'progression', 'rest_min'],
    groove: ['accent', 'push_ms', 'fills', 'variety', 'cut_accent'], hitshape: ['hit_soft', 'tail', 'stroke_tilt', 'short_fast'] };
function renderAP(p) {
    if (!p) return;
    const rhythm = (p.shape || 'sound') === 'rhythm', sound = !['rhythm', 'beats'].includes(p.shape), str = p.toy === 'stroke';
    $$('.ap-rhythm').forEach(el => el.classList.toggle('hidden', !rhythm));
    $$('.ap-sound').forEach(el => el.classList.toggle('hidden', !sound));
    $$('.ap-vib').forEach(el => el.classList.toggle('hidden', str)); $$('.ap-str').forEach(el => el.classList.toggle('hidden', !str));
    $$('[data-ap]').forEach(el => { const k = el.dataset.ap, [lo, hi] = AP_RANGE[k], v = apGet(p, k); setRange(el, Math.round((v - lo) / (hi - lo) * 100)); });
    $$('[data-apv]').forEach(el => { el.textContent = apFmt(el.dataset.apv, apGet(p, el.dataset.apv)); });
    $$('[data-ap-seg]').forEach(sg => { const k = sg.dataset.apSeg, v = apGet(p, k); sg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', sg.hasAttribute('data-num') ? Math.abs(+b.dataset.v - v) < .01 : b.dataset.v === v)); });
    const lay = !!apGet(p, 'layers');
    $('#ap-layers').classList.toggle('s-on', lay); $('.ap-layers').classList.toggle('on', lay);
    document.querySelector('.pcard[data-card="listens"]')?.classList.toggle('layers-on', lay && sound);
    if (lay && sound) $('#au-freq-v').textContent = [['kick', 'layer_kick'], ['snare', 'layer_snare'], ['voices', 'layer_voice']].filter(([, k]) => apGet(p, k) > .02).map(([n, k]) => `${n} ${Math.round(apGet(p, k) * 100)}`).join(' · ') || 'nothing';
    for (const [card, keys] of Object.entries(AP_CARDS)) { const el = document.getElementById(`tab-${card}-s`); if (el) el.textContent = apChanged(p, keys); }
    const rc = apRecipeOf(p);
    $$('[data-recipe]').forEach(b => b.classList.toggle('on', b.dataset.recipe === rc));
    const rs = document.getElementById('tab-recipe-s'); if (rs) rs.textContent = rc ? AP_RECIPES[rc].name : 'your own';
    $$('[data-ap-set]').forEach(b => { const o = JSON.parse(b.dataset.apSet); b.classList.toggle('on', Object.keys(o).every(k => Math.abs(apGet(p, k) - o[k]) < .02)); });
    drawOver(p);
    const why = $('#ap-recipe-why'); if (why) why.textContent = cur?.autoWhy || 'A recipe sets the cards below – fine-tune them there.';
    renderCuts(p);
}
// recipes: a whole feel in one click – each is only a set of the finer settings (the rest goes back to the start)
const AP_RECIPES = {
    heard: { name: 'As heard', set: {} },
    burn: { name: 'Slow burn', set: { progression: .7, build_ramp: .25, mix_groove: .8, drop_impact: 'slam' } },
    drops: { name: 'Big drops', set: { mix_groove: .6, mix_drop: 1.3, drop_impact: 'slam', accent: .3 } },
    steady: { name: 'Steady', set: { mix_build: .85, mix_drop: .85, drop_impact: 'soft', breaks: 'hold' } },
    coaster: { name: 'Rollercoaster', set: { accent: .6, fills: 4, variety: .5, drop_impact: 'burst', build_ramp: .75 } },
    edging: { name: 'Edging', set: { rest_min: 5, progression: .3 }, edge: true },
};
const apRecipeOf = p => Object.keys(AP_RECIPES).find(k => { const r = AP_RECIPES[k]; return !!p.edge === !!r.edge && Object.keys(AP_DEF).every(key => { const want = key in r.set ? r.set[key] : AP_DEF[key], v = apGet(p, key); return typeof want === 'number' ? Math.abs(v - want) < .005 : v === want; }); });
/** "Over the video" as a picture: the strength over the whole video, with the calm moments. */
function drawOver(p) {
    const el = $('#ap-over'); if (!el) return;
    const prog = apGet(p, 'progression'), rest = apGet(p, 'rest_min'), dur = (video()?.duration || 600) * 1000;
    const pts = [];
    for (let i = 0; i <= 120; i++) {
        const x = i / 120, t = x * dur;
        let m = 1 - prog * .5 * (1 - x);
        if (rest >= 1) { const every = rest * 60000; for (let s = every; s < dur - 30000; s += every) if (t >= s && t <= s + 20000) m *= .3 + .7 * (1 - Math.min(1, Math.min(t - s, s + 20000 - t) / 2000)); }
        pts.push(`${(x * 300).toFixed(1)} ${(48 - m * 42).toFixed(1)}`);
    }
    el.innerHTML = `<defs><linearGradient id="apog" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff3df2" stop-opacity=".5"/><stop offset="1" stop-color="#7b2cff" stop-opacity=".12"/></linearGradient></defs>
        <path d="M0 50 L${pts.join(' L')} L300 50 Z" fill="url(#apog)"/><path d="M${pts.join(' L')}" fill="none" stroke="#ff3df2" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
}
// ------------------------------------------------------------------ the cuts in the picture (0.27.0)
// PMVs cut on the beat. steamytoy plays the video once, hidden and fast (4×, muted), compares tiny frames and keeps the
// hard cuts; the beats on them are accented (Groove → Feel the cuts). Once per video, in the background.
function renderKind() {
    const st = $('#fun-studio'); if (!st) return;
    const gen = isPro();   // steamytoy Pro: 04 is steamygen
    st.classList.toggle('k-gen', gen);
    // the first time on a video: what a steamyscript is
    const ask = (!cur?.auto && !cur?.script) || otherMaker();
    if (ask) askWords();
    const why = $('#gr-why');
    if (why) {
        const fromTab = cur?.info && !cur.auto && !cur.script;
        why.classList.toggle('hidden', !fromTab || gen);
        if (fromTab) why.innerHTML = '♪ steamyscripts work best with <b>PMVs</b> and other music videos – the script follows the beat.';
    }
    if (gen) renderGen(cur?.auto);
}
/** 1.4.10 – this video's steamyscript is the other maker's (a Classic one in the Pro tab, or the other way round), and this
 *  tab's own isn't made yet: the tab offers to make its own – the other keeps playing until then. (It showed the Classic
 *  one's settings as if they were Pro's, and moving Pro's balance changed the Classic file.) */
function otherMaker(c = cur) { return !!c?.auto && !proHidden() && (c.auto.engine === 'gen') !== isPro(); }
/** the words of the "make one" box: no script yet, or one from the other maker */
function askWords() {
    const gen = isPro(), other = otherMaker();
    $('#au-make-t').textContent = `Make a ${scriptWord()} ${KIND_FOR[wantedKind()] || ''}`;
    const head = $('#au-ask > b');
    if (head) head.textContent = other ? (gen ? 'This video has a Classic steamyscript – it plays now.' : 'This video has a steamyproscript – it plays now.') : 'This video has no script yet.';
    const txt = $('#au-ask > span'); if (!txt) return;
    if (other) {
        txt.innerHTML = (gen ? 'Make a <em>steamyproscript</em> too: the AI watches the video – <b>the music</b> where the picture has no rhythm of its own, <b>the bodies</b> where they clearly move.'
            : 'Make a Classic <em>steamyscript</em> too: from the music alone, in a few seconds.')
            + ' Both are kept – the bar at the top switches between them.';
    } else txt.innerHTML = gen
            ? "steamygen writes a <em>steamyproscript</em> for it: <b>the music</b> where the picture has no rhythm of its own – dancing, teasing, fast cuts – and <b>the bodies</b> where they clearly move. Where she moves to the song, her swings land on its beat."
            : (proHidden() ? '' : '<b>Classic</b> works best with <b>music videos</b> (PMVs) – for normal videos, try the <b>Pro</b> tab. ') + 'steamytoy can write a <em>steamyscript</em> for it from the music: it finds the tempo, the build-ups, the breaks and the drops and turns them into moves – in a few seconds, saved next to the video. You can tune it while it plays.';
    const noai = $('#au-ask .au-noai'); if (noai) noai.textContent = gen ? 'A local AI watches the video – on your PC. Nothing is uploaded.' : 'No AI: plain sound analysis, done on your PC. Nothing is uploaded.';
}
// ---------------------------------------------------------------- steamytoy Pro: steamygen (one tab)
const LEAD_COL = { m: [255, 61, 242], a: [255, 181, 71] };
/** a part of the who-leads lane as it plays: [from, to, AI's pick, bodies' share 0…1] → its share, the kind it shows
 *  (m / a / g, or x = both mixed by the Balance slider), its colour and its label */
function leadMix(l) {
    const w = l[3] ?? (l[2] === 'm' ? 0 : 1);
    const k = w <= .001 ? 'm' : w >= .999 ? (l[2] === 'm' ? 'a' : l[2]) : 'x';
    const col = LEAD_COL.m.map((c, i) => Math.round(c + (LEAD_COL.a[i] - c) * w));
    const pc = Math.round(w * 100);
    const label = k === 'x' ? `♪ ${100 - pc} % · 〰 ${pc} %` : k === 'm' ? '♪ music' : k === 'a' ? '〰 bodies' : '⟲ both';
    return { w, k, col, label, ic: k === 'm' ? '♪' : k === 'a' ? '〰' : k === 'g' ? '⟲' : '♪〰' };
}
/** a horizontal gradient: each part in its leader's colour (both = pink → amber across the part) */
function leadGrad(g, leads, X, w, alpha) {
    const gr = g.createLinearGradient(0, 0, w, 0), rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    let any = false;
    for (const l of leads) {
        const [a, b] = l, mx = leadMix(l);
        const x0 = X(a) / w, x1 = X(b) / w;
        if (x1 < 0 || x0 > 1) continue;
        const f0 = Math.min(1, Math.max(0, x0)), f1 = Math.min(1, Math.max(0, x1));
        gr.addColorStop(f0, rgba(mx.k === 'g' ? LEAD_COL.m : mx.col, alpha));
        gr.addColorStop(Math.max(f0, f1 - .0001), rgba(mx.k === 'g' ? LEAD_COL.a : mx.col, alpha));
        any = true;
    }
    return any ? gr : rgba(LEAD_COL.m, alpha);
}
/** the parts' names: the scene the AI saw most in it (JoyCaption), else what leads */
function leadName(p, a, b, k) {
    const act = partInfo(p, a, b).act;
    return act ? (ACT_NAME[act] || act) : k === 'm' ? 'the music' : 'the bodies';
}
/** what the AI saw in a part (from … to ms): its scene and clothing (the longest-running), the body parts on screen for
 *  a quarter of it or more – from the per-clip looks (each clip counts by how long it runs in the part), else per second */
function partInfo(p, a, b) {
    const act = {}, wear = {}, parts = {};
    const add = (tok, d) => (tok || '').split('+').forEach(q => {
        if (q[0] === '#') act[q.slice(1)] = (act[q.slice(1)] || 0) + d;
        else if (q[0] === '~') wear[q.slice(1)] = (wear[q.slice(1)] || 0) + d;
        else if (PART_W[q]) parts[q] = (parts[q] || 0) + d;
    });
    const clips = (p?.ai_clips || []).filter(c => Math.min(c[1], b) - Math.max(c[0], a) > 0);
    if (clips.length) clips.forEach(c => add(c[2], Math.min(c[1], b) - Math.max(c[0], a)));
    else for (let s = Math.floor(a / 1000); s < Math.ceil(b / 1000); s++) add(p?.ai_seen?.[s], 1000);
    const top = o => Object.entries(o).sort((x, y) => y[1] - x[1])[0]?.[0];
    return { act: top(act), wear: top(wear), parts: Object.entries(parts).filter(([, d]) => d >= (b - a) * .25).map(([k]) => k).sort((x, y) => PART_W[y] - PART_W[x]) };
}
/** who leads, on top of the script view: pink = the music, amber = the bodies, both = locked onto the beat */
function drawLeadLane(g, p, leads, X, w, dpr, from, to) {
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const l of leads) {
        const [a, b, k] = l, mx = leadMix(l);
        const x0 = Math.max(0, X(a)), x1 = Math.min(w, X(b));
        if (x1 <= 0 || x0 >= w) continue;
        g.fillStyle = mx.k === 'g' ? (() => { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, 'rgba(255,61,242,.32)'); gr.addColorStop(1, 'rgba(255,181,71,.32)'); return gr; })() : `rgba(${mx.col.join(',')},.28)`;
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        if (x1 - x0 > 56 * dpr) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(`${mx.k === 'x' ? mx.label : mx.ic} ${czHas('ai') ? (k === 'm' ? 'the music' : 'the bodies') : leadName(p, a, b, k)}`, x0 + 5 * dpr, 12 * dpr); }
    }
    if (p?.ai_seen?.length) drawStoryLane(g, { scenes: [], reveals: grindStory(p).reveals, turns: [] }, X, w, dpr, from, to);
}
/** the badge on the video: who leads right now */
let genBadgeTxt = '';
function genBadge() {
    const el = $('#gen-badge'); if (!el) return;
    const leads = $('#v-fun').dataset.kind === 'gen' && cur?.auto?.engine === 'gen' ? cur.autoMap?.leads : null;
    let html = '';
    if (leads?.length) {
        const t = video().currentTime * 1000, l = leads.find(x => t >= x[0] && t < x[1]) || leads[leads.length - 1];
        const bpm = (cur.autoMap?.tempos || []).find(x => t / 1000 >= x[0] && t / 1000 < x[1])?.[2];
        const beat = bpm ? ` · ${Math.round(bpm)} BPM` : '';
        const mx = leadMix(l);
        html = mx.k === 'x' ? `now: <b class="g">${mx.label}</b>${beat}` : mx.k === 'm' ? `now: <b class="m">♪ the music</b>${beat}` : mx.k === 'g' ? `now: <b class="g">⟲ the bodies</b> · on the beat${beat}` : `now: <b class="a">〰 the bodies</b>`;
    }
    // (1.0.5: never on the video – user: "where is there stuff on the screen again on the right?"; the lane over the script view says it)
    html = '';
    if (html !== genBadgeTxt) { genBadgeTxt = html; el.innerHTML = html; el.classList.toggle('hidden', !html); }
}
/** steamygen's cards: the balance, the lock, the parts of this video */
function renderGen(p) {
    if (!$('#gn-bal')) return;
    const bal = p?.gen_balance ?? .5;
    setRange($('#gn-bal'), Math.round(bal * 100));
    $('#gn-bal-v').textContent = bal <= .02 ? 'all the music' : bal >= .98 ? 'all the bodies' : Math.abs(bal - .5) <= .02 ? 'as the AI picked' : bal < .5 ? `music fades in · ${Math.round((.5 - bal) * 200)} %` : `bodies fade in · ${Math.round((bal - .5) * 200)} %`;
    $('#gn-lock').classList.toggle('s-on', p?.beat_lock !== false);
    $('#gn-beatai').classList.toggle('s-on', !!p?.beat_ai);
    const nb = p?.ext_beats?.length || 0;
    $('#gn-how-h').textContent = (p?.beat_ai ? (nb ? `Beat This! found ${nb} beats – they set the music's beat. ` : 'Beat This! listens next time it\'s made. ') : '')
        + 'In the middle every part plays what the AI picked (action → the bodies, dancing, teasing and fast cuts → the beat). Slide left and the music fades in over the bodies\' parts, right and the bodies over the music\'s – a crossfade, both play in between.';
    const leads = cur?.autoMap?.leads || [];
    $('#fun-studio')?.classList.toggle('no-music', !!cur?.auto && leads.length > 0 && !leads.some(l => leadMix(l).w < 1));
    // how much of the video each plays (a crossfaded part counts by its share)
    const mus = leads.reduce((s, l) => s + (1 - leadMix(l).w) * (l[1] - l[0]) / 1000, 0), bod = leads.reduce((s, l) => s + leadMix(l).w * (l[1] - l[0]) / 1000, 0);
    $('#tab-gnhow-s').textContent = leads.length ? `♪ ${fmt(mus)} · 〰 ${fmt(bod)}` : '';
    $('#tab-gnparts-s').textContent = leads.length ? `${leads.length} part${leads.length === 1 ? '' : 's'}` : '';
    const t = video().currentTime * 1000;
    $('#gn-list').innerHTML = leads.length ? leads.map(l => { const [a, b, k] = l, mx = leadMix(l); return `<button data-t="${a}" class="${t >= a && t < b ? 'cur' : ''}"><span class="tm">${fmt(a / 1000)}</span><span class="ic">${mx.ic}</span><span>${esc(leadName(p, a, b, k))}</span><span class="gn-src ${mx.k}">${mx.label}</span></button>`; }).join('')
        : `<span class="hint">${p ? 'Make it again – the parts show here.' : 'Make a steamyproscript – its parts show here: which follow the music, which the bodies.'}</span>`;
    $$('#gn-list [data-t]').forEach(x => x.onclick = () => { video().currentTime = +x.dataset.t / 1000 + .05; renderGen(cur?.auto); });
}
setInterval(() => { if ($('#v-fun')?.dataset.kind === 'gen' && cur?.auto?.engine === 'gen' && !$('#gn-list')?.closest('.pcard')?.classList.contains('folded')) { const on = $('#gn-list .cur'), t = video().currentTime * 1000, l = (cur.autoMap?.leads || []).findIndex(x => t >= x[0] && t < x[1]); if (l >= 0 && $$('#gn-list [data-t]')[l] !== on) renderGen(cur.auto); } }, 700);
function bindGrind(P) {
    $('#gn-bal').addEventListener('input', e => { if (!P()) return; P().gen_balance = Math.round(+e.target.value) / 100; renderGen(P()); autoTune(); });
    $('#gn-lock').onclick = e => { e.preventDefault(); if (!P()) return; P().beat_lock = P().beat_lock === false; renderGen(P()); autoTune(); };
    $('#gn-beatai').onclick = e => { e.preventDefault(); if (!P()) return; P().beat_ai = !P().beat_ai; renderGen(P()); autoTune(); };
}
// ---------------------------------------------------------------- steamytoy Pro: the AI's eyes
const AI_COL = { penis: '#39f3ff', vagina: '#ff3d8c', ass: '#ffb547', anus: '#ff6a3d', breasts: '#b58cff' };
/** the video's current frame, letterboxed to 320×320 RGB, as base64 – what the model wants */
function aiFrame(v, ng) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), w = vw * k, h = vh * k;
    ng.fillStyle = '#727272'; ng.fillRect(0, 0, 320, 320);
    ng.drawImage(v, (320 - w) / 2, (320 - h) / 2, w, h);
    const d = ng.getImageData(0, 0, 320, 320).data, rgb = new Uint8Array(320 * 320 * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
    let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
    return btoa(bin);
}
/** boxes from the model (0 … 1 of the 320 square) → one box around them all, in video pixels */
function aiToVideo(found, v) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), ox = (320 - vw * k) / 2, oy = (320 - vh * k) / 2;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const f of found) {
        x0 = Math.min(x0, (f.x0 * 320 - ox) / k); y0 = Math.min(y0, (f.y0 * 320 - oy) / k);
        x1 = Math.max(x1, (f.x1 * 320 - ox) / k); y1 = Math.max(y1, (f.y1 * 320 - oy) / k);
    }
    x0 = clamp(x0, 0, vw); x1 = clamp(x1, 0, vw); y0 = clamp(y0, 0, vh); y1 = clamp(y1, 0, vh);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
const boxOverlap = (a, b) => {
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return w * h / Math.max(1, a.w * a.h + b.w * b.h - w * h);
};
/** brightness per row and per column of a small picture (mean taken away) */
function rowColProfiles(d, n) {
    const rows = new Float32Array(n), cols = new Float32Array(n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; rows[y] += l; cols[x] += l; }
    for (const a of [rows, cols]) { let m = 0; for (const x of a) m += x; m /= n; for (let i = 0; i < n; i++) a[i] -= m; }
    return { rows, cols };
}
/** how far profile b moved against a (in samples, with a part of a sample) */
function profShift(a, b) {
    const R = 10, n = a.length, err = [];
    for (let s = -R; s <= R; s++) { let e = 0, c = 0; for (let i = Math.max(0, s); i < Math.min(n, n + s); i++) { e += Math.abs(b[i] - a[i - s]); c++; } err.push(e / c); }
    let k = 0; for (let i = 1; i < err.length; i++) if (err[i] < err[k]) k = i;
    let off = 0; if (k > 0 && k < err.length - 1) { const dd = err[k - 1] - 2 * err[k] + err[k + 1]; if (dd > 0) off = .5 * (err[k - 1] - err[k + 1]) / dd; }
    return k - R + off;
}
/** the tracked moves → the bodies' back-and-forth, 20 per second, + = in (the quicker way – a thrust in is faster than the pull out) */
function thrustFrom(moves, durMs, cuts) {
    if (moves.length < 40 || !durMs) return [0];
    const nb = Math.ceil(durMs / 50), vx = new Float64Array(nb), vy = new Float64Array(nb);
    const cutBins = new Set(); for (const t of cuts || []) { const b = Math.floor(t / 50); cutBins.add(b - 1); cutBins.add(b); cutBins.add(b + 1); }
    for (const [t, dx, dy] of moves) { const b = Math.min(nb - 1, Math.floor(t / 50)); if (!cutBins.has(b)) { vx[b] += dx; vy[b] += dy; } }
    // position = the moves added up; minus its 1.2 s average = only the back-and-forth (no pans, no drift)
    const hp = vel => {
        const pos = new Float64Array(nb); let s = 0; for (let i = 0; i < nb; i++) { s += vel[i]; pos[i] = s; }
        const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + pos[i];
        return pos.map((p, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return p - (pre[b] - pre[a]) / (b - a); });
    };
    const hx = hp(vx), hy = hp(vy), th = new Float64Array(nb);
    // every 3 s: the main direction of the back-and-forth (kept pointing the same way as before)
    let ux = 0, uy = 1;
    for (let a = 0; a < nb; a += 60) {
        const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
        for (let i = a; i < b; i++) { sxx += hx[i] * hx[i]; syy += hy[i] * hy[i]; sxy += hx[i] * hy[i]; }
        const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
        if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
        ux = nx; uy = ny;
        for (let i = a; i < b; i++) th[i] = hx[i] * ux + hy[i] * uy;
    }
    let fwd = 0, back = 0;
    for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
    const sgn = back > fwd ? -1 : 1;
    return Array.from(th, x => Math.round(sgn * x * 1000) / 1000);
}
// ---------------------------------------------------------------- steamytoy Pro: steamygrind's story
const ACT_NAME = { undress: 'Undressing', dance: 'Dancing', kiss: 'Kissing', oral: 'Blowjob', ride: 'Riding', doggy: 'Doggy', missionary: 'Missionary', hand: 'Handjob', solo: 'Masturbating', sex: 'Sex', finish: 'Finish' };
const PART_W = { vagina: 1, penis: 1, anus: .9, ass: .75, breasts: .65 };
const PART_NAME = { vagina: 'Vagina', penis: 'Penis', anus: 'Anus', ass: 'Ass', breasts: 'Breasts' };
let storyCache = null;
/** what the AI found, as a story: scenes (blocks), reveals (pins – the same rule as grind.rs), turns, what she wears */
function grindStory(p) {
    const seen = p.ai_seen || [];
    if (storyCache?.src === seen) return storyCache.v;
    const tok = s => (seen[s] || '').split('+').filter(Boolean);
    const parts = s => tok(s).filter(x => PART_W[x]);
    const scenes = [];
    for (let s = 0; s < seen.length; s++) {
        const a = tok(s).find(x => x[0] === '#')?.slice(1);
        if (!a) continue;
        const last = scenes[scenes.length - 1];
        if (last && last.act === a && s - last.b <= 2) last.b = s + 1; else scenes.push({ act: a, a: s, b: s + 1 });
    }
    const reveals = [];
    const onsetOf = (s, pt) => { const m = (p.ai_onset?.[s] || '').split(',').find(x => x.startsWith(pt + ':')); return m ? +m.split(':')[1] / 1000 : 0; };
    for (let s = 2; s < seen.length; s++) {   // (1.2.0: from 2 s on, as the script – what's there from the start wasn't revealed)
        const fresh = parts(s).filter(pt => PART_W[pt] >= .65 && ![...Array(Math.min(8, s)).keys()].some(k => parts(s - 1 - k).includes(pt)));
        if (!fresh.length) continue;
        const pt = fresh.sort((a, b) => PART_W[b] - PART_W[a])[0], last = reveals[reveals.length - 1];
        // (right at a cut it's not a reveal – the same rule as the script)
        const at = (s + onsetOf(s, pt)) * 1000;
        if ((p.cuts || []).some(c => at >= c - 80 && at < c + 400)) continue;
        if (last && s - last.t < 3) { if (PART_W[pt] > PART_W[last.part]) { last.part = pt; last.t = s + onsetOf(s, pt); } } else reveals.push({ t: s + onsetOf(s, pt), part: pt });
    }
    const turns = []; let view = 0, since = 0;
    for (let s = 0; s < seen.length; s++) {
        const v = tok(s).includes('@front') ? 1 : tok(s).includes('@back') ? 2 : 0;
        if (!v || v === view) continue;
        if (view && s - since >= 2) turns.push({ t: s, to: v === 1 ? 'Faces you again' : 'Turns around' });
        view = v; since = s;
    }
    const wear = []; let wl = '';
    for (let s = 0; s < seen.length; s++) { const x = tok(s).find(q => q[0] === '~')?.slice(1) || ''; if (x && x !== wl && (x === 'topless' || x === 'nude')) wear.push({ t: s, x }); if (x) wl = x; }
    const moments = [
        ...scenes.map(x => ({ t: x.a, ic: x.act === 'finish' ? '💦' : x.act === 'dance' ? '〰' : x.act === 'undress' ? '👗' : '🔥', text: ACT_NAME[x.act] || x.act, sub: x.b - x.a > 2 ? `${x.b - x.a} s` : '', kind: 'scene' })),
        ...reveals.map(x => ({ t: x.t, ic: '💗', text: `${PART_NAME[x.part]} revealed`, sub: x.part === 'vagina' || x.part === 'penis' ? '100 % · 2.5 s' : '100 %', kind: 'reveal', strong: true })),
        ...turns.map(x => ({ t: x.t, ic: '↻', text: x.to, sub: 'accent', kind: 'turn' })),
        ...wear.map(x => ({ t: x.t, ic: '·', text: x.x === 'nude' ? 'Naked' : 'Topless', sub: '', kind: 'wear' })),
    ].sort((a, b) => a.t - b.t || (a.kind === 'reveal' ? -1 : 1));
    const v = { scenes, reveals, turns, moments };
    storyCache = { src: seen, v };
    return v;
}
/** steamytoy Pro, steamybeat (PMVs): how strong a clip plays from what the AI saw in it – the same rule as picture.rs:
 *  nothing uncovered 0.6 · lingerie 0.75 · topless / nude 0.9 · a part 0.8 + 0.2 × its weight */
const CLIP_PARTS = { vagina: 1, penis: 1, anus: .9, ass: .75, breasts: .65 };
function clipLevel(tok) {
    const t = (tok || '').split('+');
    const w = Math.max(0, ...t.map(q => CLIP_PARTS[q] || 0));
    if (w) return .8 + .2 * w;
    if (t.includes('~nude') || t.includes('~topless')) return .9;
    return t.includes('~lingerie') ? .75 : .6;
}
/** the clips on top of the script view: grey = nothing uncovered (plays softer), soft pink = lingerie, pink = shown;
 *  the scene's name where it fits – then the reveal pins (they hit on the beat) */
function drawClipLane(g, p, X, w, dpr, from, to) {
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const [a, b, tok] of p.ai_clips) {
        const x0 = Math.max(0, X(a)), x1 = Math.min(w, X(b));
        if (x1 <= 0 || x0 >= w) continue;
        const lv = clipLevel(tok);
        g.fillStyle = lv <= .6 ? 'rgba(255,255,255,.07)' : lv <= .75 ? 'rgba(255,61,242,.16)' : `rgba(255,61,242,${(.24 + (lv - .8) * 1.2).toFixed(2)})`;
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        const act = (tok || '').split('+').find(q => q[0] === '#')?.slice(1);
        if (act && x1 - x0 > 46 * dpr) { g.fillStyle = 'rgba(255,255,255,.82)'; g.fillText(ACT_NAME[act] || act, x0 + 4 * dpr, 12 * dpr); }
    }
    drawStoryLane(g, { scenes: [], reveals: grindStory(p).reveals, turns: [] }, X, w, dpr, from, to);
}
/** the story lane on top of the script view: scene blocks, reveal pins, turn marks */
function drawStoryLane(g, st, X, w, dpr, from, to) {
    if (czHas('ai')) return;   // (its icons say what's shown)
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const sc of st.scenes) {
        const x0 = Math.max(0, X(sc.a * 1000)), x1 = Math.min(w, X(sc.b * 1000));
        if (x1 <= 0 || x0 >= w) continue;
        g.fillStyle = sc.act === 'undress' || sc.act === 'kiss' ? 'rgba(255,255,255,.07)' : 'rgba(255,181,71,.13)';
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        if (x1 - x0 > 50 * dpr) { g.fillStyle = sc.act === 'undress' ? 'rgba(200,197,210,.8)' : '#ffd9a0'; g.fillText(ACT_NAME[sc.act] || sc.act, x0 + 5 * dpr, 12 * dpr); }
    }
    const labels = svSpan <= 30000;
    for (const r of st.reveals) {
        const x = X(r.t * 1000); if (x < -20 || x > w + 20) continue;
        const big = r.part === 'vagina' || r.part === 'penis';
        g.fillStyle = '#ff3d8c'; g.beginPath(); g.arc(x, 22 * dpr, (big ? 5 : 3.8) * dpr, 0, Math.PI * 2); g.fill();
        if (labels) { g.fillStyle = '#ff9cc4'; g.fillText(PART_NAME[r.part].toLowerCase(), x + 8 * dpr, 25.5 * dpr); }
    }
    for (const tn of st.turns) {
        const x = X(tn.t * 1000); if (x < -10 || x > w + 10) continue;
        g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(x - 4 * dpr, 18 * dpr); g.lineTo(x + 4 * dpr, 18 * dpr); g.lineTo(x, 24 * dpr); g.closePath(); g.fill();
    }
}
/** the Story tab: every scene, reveal and turn – click one to jump there */
const WEAR_NAME = { nude: 'naked', topless: 'topless', lingerie: 'lingerie', dressed: 'dressed' };
/** steamygen's Story: the parts of the who-leads lane – per part its scene, what she wears, what's on screen and the
 *  reveals the script plays there (uncovered within a shot – not a cut). Click a part to jump there. */
function renderGenStory(el, p, leads) {
    const st = grindStory(p), t = video().currentTime, tm = t * 1000;
    const key = 'gen:' + leads.length + ':' + leads.map(l => leadMix(l).w.toFixed(2)).join(',') + ':' + leads.findIndex(l => tm >= l[0] && tm < l[1]) + ':' + st.reveals.length;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const rows = leads.map(l => { const [a, b, k] = l, mx = leadMix(l);
        const inf = partInfo(p, a, b), rv = st.reveals.filter(r => r.t * 1000 >= a && r.t * 1000 < b);
        const name = inf.act ? (ACT_NAME[inf.act] || inf.act) : k === 'm' ? 'The music' : 'The bodies';
        const what = [inf.wear && WEAR_NAME[inf.wear], inf.parts.length ? inf.parts.map(x => PART_NAME[x].toLowerCase()).join(', ') : (inf.wear ? '' : 'nothing uncovered')].filter(Boolean).join(' · ');
        const reveals = rv.length ? `<span class="st-rv">💗 ${rv.map(r => `<a data-t="${r.t}">${PART_NAME[r.part].toLowerCase()} ${fmt(r.t)}</a>`).join(' · ')}</span>` : '';
        return `<div class="st-part${tm >= a && tm < b ? ' cur' : tm >= b ? ' past' : ''}" data-t="${a / 1000}">
            <div class="st-p1"><span class="tm">${fmt(a / 1000)}</span><span class="gn-src ${mx.k}">${mx.label}</span><b>${esc(name)}</b><span class="sm">${Math.round((b - a) / 1000)} s</span></div>
            <div class="st-p2">${esc(what)}${reveals}</div></div>`;
    }).join('');
    el.innerHTML = `<div class="st-card"><h4>The video's parts<em>click to jump</em></h4><div class="b"><div class="st-parts">${rows}</div></div></div>
        <div class="st-card"><h4>How it plays</h4><div class="b"><span class="st-hint">♪ music parts: the beat, stronger the more is shown · 〰 bodies parts: a pulse with every thrust · ⟲ both: the thrusts on the beat · 💗 a reveal (uncovered within a shot – a cut to a naked clip isn't one) → a full hit.</span></div></div>`;
    el.querySelectorAll('[data-t]').forEach(x => x.onclick = e => { e.stopPropagation(); video().currentTime = Math.max(0, +x.dataset.t - (x.tagName === 'A' ? .5 : 0) + .05); });
    $('#b2-s-story').textContent = `${leads.length} part${leads.length === 1 ? '' : 's'}${st.reveals.length ? ` · ${st.reveals.length} reveal${st.reveals.length === 1 ? '' : 's'}` : ''}`;
}
function renderStory() {
    const el = $('#b2-story'); if (!el) return;
    const p = cur?.auto;
    const leads = $('#v-fun')?.dataset.kind === 'gen' && p?.engine === 'gen' ? cur.autoMap?.leads : null;
    if (leads?.length && p?.ai_seen?.length) { renderGenStory(el, p, leads); return; }
    if (!p?.ai_seen?.length) {
        el.innerHTML = `<div class="st-card"><h4>The video's story</h4><div class="b"><span class="st-hint">${cur?.script ? 'This steamyscript was made without the AI. Make it again and the story shows here.' : 'Make a steamyproscript – the AI watches the whole video and its story shows here: the scenes, every reveal, when she turns.'}</span></div></div>`;
        $('#b2-s-story').textContent = ''; return;
    }
    const st = grindStory(p), t = video().currentTime;
    const key = st.moments.length + ':' + Math.floor(t);
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const curIdx = st.moments.reduce((k, m, i) => (m.t <= t + .2 ? i : k), -1);
    el.innerHTML = `<div class="st-card"><h4>The video's story<em>click to jump</em></h4><div class="b"><div class="st-list">${st.moments.map((m, i) =>
        `<button class="st-li${i === curIdx ? ' cur' : i < curIdx ? ' past' : ''}" data-t="${m.t}"><span class="tm">${fmt(m.t)}</span><span class="ic">${m.ic}</span><span>${m.strong ? `<b>${esc(m.text)}</b>` : esc(m.text)}</span><span class="sm">${esc(m.sub)}</span></button>`).join('')}</div></div></div>
        <div class="st-card"><h4>How it plays</h4><div class="b"><span class="st-hint">Nothing uncovered → only a faint buzz · something shown → stronger the more explicit it is · a reveal → a burst · each swing or thrust → a pulse · she turns → a small accent.</span></div></div>`;
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const v = video(); v.currentTime = Math.max(0, +b.dataset.t - .5); });
    const n = st.reveals.length; $('#b2-s-story').textContent = n ? `${n} reveal${n === 1 ? '' : 's'}` : `${st.moments.length} moments`;
}
/** the AI tab: what the movement follows, the engines and the graphics card, the AI view switch, the video card */
let ENGINES = null;
async function renderAiTab() {
    const el = $('#b2-ai'); if (!el) return;
    let box = $('#ai-tab-info');
    if (!box) { box = document.createElement('div'); box.id = 'ai-tab-info'; $('#ai-view') ? $('#ai-view').after(box) : el.prepend(box); }
    try { ENGINES = await invoke('pro_engines'); } catch (_) {}
    const p = cur?.auto, src = moveLabel(p?.thrust_src, true) || '–';
    const kd = $('#v-fun')?.dataset.kind, beat = kd !== 'grind', follows = kd !== 'beat';
    const caps = (p?.ai_seen || []).filter(s => s.includes('#') || s.includes('~')).length;
    const e = ENGINES || {}, ok = v => v ? '<span class="ok">✓</span>' : '<span class="off">–</span>';
    const gpu = e.gpu ? `${e.gpu[3] ? '' : ''}${Math.round((e.gpu[1] - e.gpu[0]) / 1024)} / ${Math.round(e.gpu[1] / 1024)} GB · ${e.gpu[2]} °C` : '';
    // steamybeat: the music keeps the timing, the AI sets each clip's strength
    const clips = p?.ai_clips || [], lv = clips.map(c => clipLevel(c[2]));
    const reveals = p?.ai_seen?.length ? grindStory(p).reveals.length : 0;
    const beatCard = !beat ? '' : clips.length
        ? `<div class="st-card"><h4>What the AI does here</h4><div class="b">
            <span>The beat comes from the music – <b style="color:#fff">the strength from the picture</b>.</span>
            <span>${clips.length} clip${clips.length === 1 ? '' : 's'} described · ${lv.filter(x => x <= .6).length} softer (nothing uncovered) · ${lv.filter(x => x > .6 && x <= .75).length} lingerie · ${lv.filter(x => x > .75).length} shown</span>
            <span>${reveals} reveal${reveals === 1 ? '' : 's'} on the beat${clips.some(c => /#(oral|hand)/.test(c[2])) ? ' · oral / hand clips stroke short at the top (strokers)' : ''}</span>
            <span class="st-hint">The lane over the script shows every clip – grey plays softer, pink stronger.</span></div></div>`
        : `<div class="st-card"><h4>What the AI does here</h4><div class="b"><span class="st-hint">${p?.ai_seen?.length ? 'Made before the AI looked per clip – make it again and every clip gets its own strength.' : cur?.auto ? 'Made from the music only – make it again and the AI sets each clip’s strength.' : 'Make a steamyproscript – the beat comes from the music, the AI sets each clip’s strength from what’s shown.'}</span></div></div>`;
    const followCard = !follows ? '' : `<div class="st-card"><h4>What it follows</h4><div class="b">
            <span>The movement: <b style="color:#fff">${src}</b></span>
            <span class="st-hint">${p?.ai_fps >= 5 ? 'Watched with the big models' : p?.ai_fps ? 'Watched with the small model – make it again for the big ones' : 'Not watched yet'}${caps ? ` · JoyCaption named ${caps} s` : ''}</span></div></div>`;
    box.innerHTML = beatCard + followCard + `<div class="st-card"><h4>AI engines<em>${esc(gpu)}</em></h4><div class="b"><div class="st-eng">
            <span>Pose · hips, which way she faces</span>${ok(e.pose)}<span>Nudity · 640m + full-res tiles</span>${ok(e.pose)}
            <span>Depth · POV, toward the camera</span>${ok(e.depth)}
            <span>JoyCaption · scenes, what she wears</span>${ok(e.joycaption)}<span>GoblinScript · the bodies' strokes</span>${ok(e.goblin)}
            <span>CoTracker · the bodies' movement</span>${ok(e.cotracker)}<span>Beat This! · the beat</span>${ok(e.beatthis)}
        </div>${e.gpu ? `<div class="st-meter"><i style="width:${Math.round((e.gpu[1] - e.gpu[0]) / e.gpu[1] * 100)}%"></i></div>` : ''}<span class="st-hint">One job on the graphics card at a time · a pause when it runs hot · a model that fails is switched off, nothing crashes.</span></div></div>`;
    const ai = $('#b2-s-ai'); if (ai) ai.textContent = beat ? (clips.length ? `${clips.length} clips` : '') : moveLabel(p?.thrust_src);
}
setInterval(() => { if ($('#b2-story')?.classList.contains('on')) renderStory(); }, 600);

/** steamytoy Pro: the big models (pro_watch) aren't there – don't ask again this session */
let WATCH_NA = false;
/** steamytoy Pro: the big models' look at the whole video → per second what's shown (+ "@front" / "@back": which way
 *  she faces), the nudity, whether one person is alone on screen, and her hips' back-and-forth (20 per second) */
/** steamytoy Pro, PMVs: what the AI saw in each clip (cut to cut) – the parts seen in it and the clip's own JoyCaption
 *  look (one per clip since 0.28.11). A PMV has 1–2 clips a second: per second a dressed clip next to a nude one got
 *  the nude strength. → [[from ms, to ms, 'breasts+#solo+~nude'], …] */
function clipsFromWatch(w, sight, cuts, durMs) {
    const caps = (w.looks || []).filter(l => l.tags);
    // from cut to cut – without cuts 4 s pieces (as picture.rs cuts it), else one block would carry the whole video's parts
    const inner = (cuts || []).filter(t => t > 0 && t < durMs);
    if (!inner.length) for (let t = 4000; t < durMs; t += 4000) inner.push(t);
    const b = [0, ...inner, durMs].sort((x, y) => x - y);
    const out = [];
    for (let k = 0; k + 1 < b.length; k++) {
        const a = b[k], e = b[k + 1];
        if (e - a < 100) continue;
        // a part seen in this clip (past its first 0.1 s – the cut itself), and the clip's own description
        const tok = Object.entries(sight || {}).filter(([, rs]) => rs.some(([x, y]) => y >= a + 100 && x < e)).map(([pt]) => pt);
        const cap = caps.find(l => l.t >= a && l.t < e);
        if (cap?.act) tok.push('#' + cap.act);
        if (cap?.wear) tok.push('~' + cap.wear);
        out.push([Math.round(a), Math.round(e), tok.sort().join('+')]);
    }
    return out;
}
function fromWatch(w, durMs, gobThrust = null) {
    const L = w.looks || [], secs = Math.ceil(durMs / 1000), nudity = [], seen = [], onset = [], actOf = [];
    // NudeNet looks at every frame (0.28.11): a part counts where it's seen in a row – at least ~0.1 s (2+ looks at
    // ≥ 0.5) with one clear look (≥ 0.6), or once very clearly (≥ 0.8). A one-frame blip is noise (with 30 looks a
    // second "seen twice" let a 0.55 "penis" through in a solo video).
    const LK = L.filter(l => l.looked);
    const rate = LK.length > 1 ? 1000 * (LK.length - 1) / Math.max(1, LK[LK.length - 1].t - LK[0].t) : 5;
    const minRun = Math.max(2, Math.round(rate * .1));
    const sight = {};   // part → [[from ms, to ms], …]
    for (const pt of new Set(LK.flatMap(l => l.parts.map(p => p[0])))) {
        const out = sight[pt] = []; let run = null;
        const close = () => { if (run && ((run.n >= minRun && run.best >= .6) || run.best >= .8)) out.push([run.a, run.b]); run = null; };
        for (const l of LK) {
            const sc = l.parts.reduce((m, [q, v]) => q === pt ? Math.max(m, v) : m, 0);
            if (sc >= .5) { if (!run) run = { a: l.t, b: l.t, n: 0, best: 0 }; run.b = l.t; run.n++; run.best = Math.max(run.best, sc); } else close();
        }
        close();
    }
    // 1.2.0: a penis in a video whose scene descriptions never mention a man, a toy or sex is the AI misreading the
    // picture (ro0Xi0Xb: a woman dancing alone – "penis" for 3 s, and a full reveal burst there)
    const capsAll = L.filter(l => l.tags);
    if (sight.penis && capsAll.length >= 3 && !capsAll.some(l => /(^|[^a-z])(man|men|male|boy|guy|penis|cock|dick|dildo|toy|strap|futa|futanari|blowjob|handjob|sex|vibrator|couple)([^a-z]|$)/i.test(l.tags))) delete sight.penis;
    let li = 0;
    for (let s = 0; s < secs; s++) {
        const ls = [];
        while (li < L.length && L[li].t < (s + 1) * 1000) { if (L[li].t >= s * 1000) ls.push(L[li]); li++; }
        if (!ls.length) { seen[s] = ''; nudity[s] = 0; onset[s] = ''; continue; }
        const looked = ls.filter(l => l.looked);
        const ns = looked.map(l => l.nude).sort((a, b) => b - a);
        nudity[s] = Math.round(((ns[0] || 0) + (ns[1] ?? ns[0] ?? 0)) / 2 * 100) / 100;
        // the parts seen in this second – and where each was first seen in it (a reveal starts there)
        const a0 = s * 1000, a1 = a0 + 1000, first = {};
        for (const [pt, rs] of Object.entries(sight)) { const r = rs.find(([a, b]) => b >= a0 && a < a1); if (r) first[pt] = Math.max(0, Math.round(r[0] - a0)); }
        const parts = Object.keys(first);
        // the exact moment each part was first seen clearly in this second – a reveal starts there, not at the second's start
        onset[s] = parts.map(pt => `${pt}:${first[pt]}`).join(',');
        // JoyCaption (every 2 s): the scene and how much she wears hold until its next look
        const capL = L.filter(l => l.tags && l.t <= (s + 1) * 1000 - 1).pop();
        if (capL && s * 1000 - capL.t < 4500) { if (capL.act) parts.push('#' + capL.act); if (capL.wear) parts.push('~' + capL.wear); actOf[s] = capL.act || ''; }
        const face = ls.reduce((a, l) => a + l.facing, 0), need = Math.max(3, ls.length * .4);
        if (face >= need) parts.push('@front'); else if (face <= -need) parts.push('@back');
        seen[s] = parts.sort().join('+');
    }
    const solo = L.filter(l => l.people <= 1).length >= L.length * .7;
    const caps = L.filter(l => l.tags), pov = caps.length >= 3 && caps.filter(l => /(^|[ ,])pov([ ,]|$)|first-person|first person/.test(l.tags)).length >= caps.length * .3;
    // a series (ms, value) → 20 per second, minus its 1.2 s average (no drift)
    const series = (pts, durMs) => {
        if (pts.length < 10) return null;
        const nb = Math.ceil(durMs / 50), v = new Float64Array(nb); let j = 0;
        for (let i = 0; i < nb; i++) {
            const t = i * 50; while (j < pts.length - 2 && pts[j + 1][0] < t) j++;
            const [t0, a] = pts[j], [t1, b] = pts[Math.min(j + 1, pts.length - 1)];
            v[i] = t1 > t0 && t1 - t0 <= 800 ? a + (b - a) * clamp((t - t0) / (t1 - t0), 0, 1) : (t >= t1 ? b : a);
        }
        const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + v[i];
        return v.map((x, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return x - (pre[b] - pre[a]) / (b - a); });
    };
    // POV: how near the hips come (Depth Anything) – nearer = in
    let depthThrust = null;
    if (pov) {
        const s = series(L.filter(l => l.depth != null).map(l => [l.t, l.depth]), durMs);
        if (s) { let mx = 1e-6; for (const x of s) mx = Math.max(mx, Math.abs(x)); depthThrust = Array.from(s, x => Math.round(x / mx * .25 * 1000) / 1000); }
    }
    // the hips, in torso lengths (near and far count the same); a look without hips holds the last place
    const tors = L.map(l => l.torso).filter(x => x > 0).sort((a, b) => a - b), T = tors[tors.length >> 1] || 0;
    const hipL = L.filter(l => l.hip[0] > 0);
    let thrust = null, side = null;   // side: per 50 ms how sideways the hips swing (1 = left–right)
    if (T > 0 && hipL.length > L.length * .3) {
        const nb = Math.ceil(durMs / 50), hx = new Float64Array(nb), hy = new Float64Array(nb);
        let j = 0;
        for (let i = 0; i < nb; i++) {
            const t = i * 50;
            while (j < hipL.length - 2 && hipL[j + 1].t < t) j++;
            const a = hipL[j], b = hipL[Math.min(j + 1, hipL.length - 1)];
            const f = b.t > a.t && b.t - a.t <= 600 ? clamp((t - a.t) / (b.t - a.t), 0, 1) : (t >= b.t ? 1 : 0);
            hx[i] = (a.hip[0] + (b.hip[0] - a.hip[0]) * f) / T; hy[i] = (a.hip[1] + (b.hip[1] - a.hip[1]) * f) / T;
        }
        // minus the 1.2 s average (no drift), the main direction every 3 s, + = the quicker way
        const hp = v => { const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + v[i]; return v.map((x, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return x - (pre[b] - pre[a]) / (b - a); }); };
        const px = hp(hx), py = hp(hy), th = new Float64Array(nb); side = new Float64Array(nb);
        let ux = 1, uy = 0;
        for (let a = 0; a < nb; a += 60) {
            const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
            for (let i = a; i < b; i++) { sxx += px[i] * px[i]; syy += py[i] * py[i]; sxy += px[i] * py[i]; }
            const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
            if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
            ux = nx; uy = ny;
            for (let i = a; i < b; i++) { th[i] = px[i] * ux + py[i] * uy; side[i] = Math.abs(ux); }
        }
        let fwd = 0, back = 0;
        for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
        const sg = back > fwd ? -1 : 1;
        thrust = Array.from(th, x => Math.round(sg * x * 1000) / 1000);
    }
    // CoTracker3 (Pro, every frame): 64 points on the bodies, their swing along the main direction – the most exact
    // back-and-forth there is. Only where it covered most of the video; + = the quicker way (the thrust in)
    let ctThrust = null;
    const ctp = L.filter(l => l.ct != null).map(l => [l.t, l.ct]);
    if (ctp.length >= L.length * .6) {
        const s = series(ctp, durMs);
        if (s) {
            let fwd = 0, back = 0;
            for (let i = 1; i < s.length; i++) { const d = s[i] - s[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            // pixels → about the pose's size (its typical swing ~0.1)
            const ab = Array.from(s, Math.abs).sort((a, b) => a - b), ref = Math.max(.5, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            ctThrust = Array.from(s, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    // 1.3.0, CoTracker3's fastest spot: what moves against the body – a dildo, a hand, bouncing breasts (user: "Sadly no
    // dildo thrust are there. only the body movement" / "the breast jiggle is not noticable")
    // 1.3.1, the fast shaking: the picture's mass from frame to frame (Rust: profiles / shift) – a twerk or a quick
    // bounce under motion blur that the pose AI and CoTracker see only as the slow sway under it (ro0Xi0Xb's twerk:
    // 2.1 a second here, 1.1 there). Its main direction every 3 s, + = the quicker way, at the others' size.
    let shakeT = null;
    const shp = L.filter(l => Array.isArray(l.shk)).map(l => [l.t, l.shk]);
    if (shp.length >= L.length * .6) {
        const sx = series(shp.map(([t, v]) => [t, v[0]]), durMs), sy = series(shp.map(([t, v]) => [t, v[1]]), durMs);
        if (sx && sy) {
            const nb = Math.min(sx.length, sy.length), th = new Float64Array(nb);
            let ux = 0, uy = 1;
            for (let a = 0; a < nb; a += 60) {
                const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
                for (let i = a; i < b; i++) { sxx += sx[i] * sx[i]; syy += sy[i] * sy[i]; sxy += sx[i] * sy[i]; }
                const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
                if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
                ux = nx; uy = ny;
                for (let i = a; i < b; i++) th[i] = sx[i] * ux + sy[i] * uy;
            }
            let fwd = 0, back = 0;
            for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            const ab = Array.from(th, Math.abs).sort((a, b) => a - b), ref = Math.max(.3, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            shakeT = Array.from(th, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    let ctFast = null;
    const cfp = L.filter(l => l.ctf != null).map(l => [l.t, l.ctf]);
    if (cfp.length >= L.length * .6) {
        const s = series(cfp, durMs);
        if (s) {
            let fwd = 0, back = 0;
            for (let i = 1; i < s.length; i++) { const d = s[i] - s[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            const ab = Array.from(s, Math.abs).sort((a, b) => a - b), ref = Math.max(.3, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            ctFast = Array.from(s, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    // 1.3.18 – the hand at the crotch (user: "how do we handle female masturbation with hands?" → "Build it"): the wrist
    // finds the hand, a box at the fingers gives its own move frame to frame (Rust: hand_moves). Added up in torso
    // lengths, its main direction every 3 s, at the others' size – plus how near the hand is to the hips (50 ms steps)
    let handT = null, handNear = null;
    const hnp = L.filter(l => Array.isArray(l.hnd));
    if (hnp.length >= L.length * .3) {
        let hx = 0, hy = 0; const px = [], py = [];
        for (const l of hnp) { const tor = Math.max(20, l.torso || 0); hx += l.hnd[1] / tor; hy += l.hnd[2] / tor; px.push([l.t, hx]); py.push([l.t, hy]); }
        const sx = series(px, durMs), sy = series(py, durMs);
        if (sx && sy) {
            const nb = Math.min(sx.length, sy.length), th = new Float64Array(nb);
            let ux = 0, uy = 1;
            for (let a = 0; a < nb; a += 60) {
                const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
                for (let i = a; i < b; i++) { sxx += sx[i] * sx[i]; syy += sy[i] * sy[i]; sxy += sx[i] * sy[i]; }
                const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
                if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
                ux = nx; uy = ny;
                for (let i = a; i < b; i++) th[i] = sx[i] * ux + sy[i] * uy;
            }
            const ab = Array.from(th, Math.abs).sort((a, b) => a - b), ref = Math.max(.004, ab[Math.floor(ab.length * .75)] || 0);
            handT = Array.from(th, x => Math.round(x / ref * .1 * 1000) / 1000);
            handNear = new Float64Array(nb).fill(9); let j = 0;
            for (let i = 0; i < nb; i++) { const t = i * 50; while (j < hnp.length - 1 && hnp[j + 1].t <= t) j++; if (Math.abs(hnp[j].t - t) < 400) handNear[i] = hnp[j].hnd[0]; }
        }
    }
    // per stretch the most regular of them – her hips (pose), CoTracker, GoblinScript (user: "with dances it is quite
    // difficult to see a pattern, even when the lady is clearly swinging her hips"). CoTracker finds each window's
    // direction in 0.53 s – shorter than a dance swing, so on dances her hips are clearer; on a ride CoTracker is. And
    // GoblinScript (trained on people's scripts) was by far the clearest on the 3-minute dildo video (0.35 vs 0.08),
    // but was never used while CoTracker was there (0.28.21). One clearly more regular over the whole video (+0.15):
    // that one all through (a fade between swings that aren't in step makes extra turns); else every 1 s the 4 s
    // around it – another one takes over where it swings clearly more regularly (+0.08); 0.5 s fades between.
    const reg = (x, a, b) => {   // autocorrelation peak, lags 0.3 … 2.5 s
        let m = 0; for (let i = a; i < b; i++) m += x[i]; m /= Math.max(1, b - a);
        let e0 = 0; for (let i = a; i < b; i++) e0 += (x[i] - m) ** 2;
        if (e0 <= 1e-9) return 0;
        let best = 0;
        for (let L = 4; L <= 50 && L < (b - a) / 2; L++) { let c = 0; for (let i = a + L; i < b; i++) c += (x[i] - m) * (x[i - L] - m); best = Math.max(best, c / e0 * (b - a) / (b - a - L)); }
        return best;
    };
    const cands = [];
    if (ctThrust) cands.push(['cotracker', ctThrust]);
    if (ctFast) cands.push(['ctfast', ctFast]);
    if (shakeT) cands.push(['shake', shakeT]);
    if (thrust) cands.push(['pose', thrust]);
    if (handT) cands.push(['hand', handT]);   // (1.3.18 – only where a hand is at the crotch, see below)
    if (gobThrust?.length) {   // GoblinScript's strokes, at the others' size (its typical swing ~0.1)
        const ab = Array.from(gobThrust, Math.abs).sort((a, b) => a - b), ref = Math.max(1e-3, ab[Math.floor(ab.length * .75)] || 0);
        cands.push(['goblin', Array.from(gobThrust, x => Math.round(x / ref * .1 * 1000) / 1000)]);
    }
    let move = null, moveSrc = '', moveLead = null;
    // 1.3.18 – the scene decides what may lead (user: "how does the software know what to track then? hand, dildo, body,
    // hips???" → "Build it"): where a hand is at the crotch and the bodies swing without a clear rhythm, the hand leads
    // (fingering, rubbing); where they ride / have sex / dance, the quickest spot (often a bouncing breast) counts less;
    // on a dance her hips a bit more. Regularity then picks among what fits.
    const BODY = new Set(['pose', 'cotracker', 'shake', 'goblin']), BOUNCY = new Set(['ride', 'doggy', 'missionary', 'sex', 'dance']);
    // how much her hips move, second by second (the spread of the hip point in torso lengths) – the other trackers see a
    // moving hand as "the bodies swing" too; the hips don't (Indigo, fingering: 0.006–0.043; a dildo ride: 0.039–0.11)
    const hipSwing = Array.from({ length: secs }, (_, sec) => {
        const ls = L.filter(l => l.t >= sec * 1000 && l.t < (sec + 1) * 1000 && l.hip?.[0] > 0);
        if (ls.length < 5) return 1;
        const mx = ls.reduce((a, l) => a + l.hip[0], 0) / ls.length, my = ls.reduce((a, l) => a + l.hip[1], 0) / ls.length;
        const sd = Math.sqrt(ls.reduce((a, l) => a + (l.hip[0] - mx) ** 2 + (l.hip[1] - my) ** 2, 0) / ls.length);
        const tor = ls.map(l => l.torso || 0).sort((a, b) => a - b)[ls.length >> 1] || 1;
        return sd / Math.max(20, tor);
    });
    const sceneOf = (a, b) => {
        let near = 0, cnt = 0, hs = 0, hn = 0; const acts = {};
        for (let i = a; i < b; i++) { if (handNear) { cnt++; if (handNear[Math.min(handNear.length - 1, i)] < .8) near++; } const k = actOf[Math.floor(i / 20)] || ''; acts[k] = (acts[k] || 0) + 1; }
        for (let sec = Math.floor(a / 20); sec < Math.ceil(b / 20) && sec < secs; sec++) { hs += hipSwing[sec]; hn++; }
        const act = Object.entries(acts).filter(x => x[0]).sort((x, y) => y[1] - x[1])[0]?.[0] || '';
        return { near: cnt ? near / cnt : 0, act, hips: hn ? hs / hn : 1 };
    };
    const mult = (src, sc) => src === 'hand' ? (sc.near >= .6 ? 1 : 0) : src === 'ctfast' && BOUNCY.has(sc.act) ? .6 : src === 'pose' && sc.act === 'dance' ? 1.15 : 1;
    if (cands.length === 1 && cands[0][0] !== 'hand') [moveSrc, move] = cands[0];
    else if (cands.length > 1) {
        const n = Math.min(...cands.map(c => c[1].length));
        const all = sceneOf(0, n), hi = cands.findIndex(c => c[0] === 'hand');
        const g = cands.map((c, j) => reg(c[1], 0, n) * mult(c[0], all)), order = g.map((_, k) => k).sort((x, y) => g[y] - g[x]), top = order[0];
        const pick = new Int8Array(n).fill(top);
        // a hand at the crotch somewhere: always stretch by stretch (the hand may lead there)
        let handSome = false;
        if (hi >= 0) for (let c = 0; c < n && !handSome; c += 20) handSome = sceneOf(Math.max(0, c - 40), Math.min(n, c + 40)).near >= .6;
        if (handSome || !(g[top] > g[order[1]] + .15)) {
            let prev = top;
            for (let c = 0; c < n; c += 20) {
                const a = Math.max(0, c - 40), b = Math.min(n, c + 40), sc = sceneOf(a, b), r = cands.map(cd => reg(cd[1], a, b));
                const s2 = r.map((v, j) => v * mult(cands[j][0], sc));
                let k = s2.indexOf(Math.max(...s2));
                if (prev !== k && s2[k] < s2[prev] + .08 && mult(cands[prev][0], sc) > 0) k = prev;   // no flicker
                // the hand leads where it's at the crotch, it moves, and the bodies don't swing clearly
                if (hi >= 0 && sc.near >= .6) {
                    const bodyBest = Math.max(0, ...r.filter((_, j) => BODY.has(cands[j][0])));
                    let e = 0; for (let i = a; i < b; i++) e += Math.abs(cands[hi][1][i]);
                    if ((bodyBest < .35 || sc.hips < .035) && e / Math.max(1, b - a) > .008) k = hi;
                }
                if (mult(cands[k][0], sc) === 0) k = order.find(j => mult(cands[j][0], sc) > 0) ?? top;
                pick.fill(k, c, Math.min(n, c + 20)); prev = k;
            }
        }
        const wts = cands.map((_, k) => Array.from({ length: n }, (_, i) => { let t = 0, m = 0; for (let j = Math.max(0, i - 5); j <= Math.min(n - 1, i + 5); j++) { t += pick[j] === k ? 1 : 0; m++; } return t / m; }));
        move = Array.from({ length: n }, (_, i) => Math.round(cands.reduce((acc, c, k) => acc + wts[k][i] * c[1][i], 0) * 1000) / 1000);
        const share = wts.map(w => w.reduce((x, y) => x + y, 0) / Math.max(1, n));
        // (1.3.18) which one leads, second by second – for the AI tab and the log
        moveLead = Array.from({ length: Math.ceil(n / 20) }, (_, sec) => cands[pick[Math.min(n - 1, sec * 20 + 10)]][0]);
        moveSrc = cands.map((c, k) => [c[0], share[k]]).filter(x => x[1] >= .1).sort((x, y) => y[1] - x[1]).map(x => x[0]).join('+');
    }
    // a dance without JoyCaption's word (it said "dance" 0 times on 10 real videos – and a smaller card has no
    // JoyCaption): her hips swing left–right, regularly, alone in the picture, no penis around and no other scene word.
    // Such seconds get "#dance" – both turns of the swing are a hit then (grind.rs).
    if (thrust && side) {
        const nb = thrust.length, penis = sight.penis || [];
        for (let s = 0; s < secs; s++) {
            if (actOf[s] || (seen[s] || '').includes('#')) continue;
            const ls = L.filter(l => l.t >= s * 1000 && l.t < (s + 1) * 1000);
            if (ls.length < 3 || ls.filter(l => l.people <= 1).length < ls.length * .7 || ls.filter(l => l.hip[0] > 0).length < ls.length * .6) continue;
            if (penis.some(([a, b]) => b >= s * 1000 - 2000 && a < (s + 1) * 1000 + 2000)) continue;
            const c = s * 20 + 10, a = Math.max(0, c - 40), b = Math.min(nb, c + 40);
            if (b - a < 40) continue;
            let sd = 0, sw = 0; for (let i = a; i < b; i++) { sd += thrust[i] * thrust[i]; sw += side[i]; }
            sd = Math.sqrt(sd / (b - a)); sw /= b - a;
            if (sw >= .8 && sd >= .04 && reg(thrust, a, b) >= .45) seen[s] = (seen[s] ? seen[s].split('+') : []).concat('#dance').sort().join('+');
        }
    }
    return { nudity, seen, onset, solo, thrust, pov, depthThrust, ctThrust, move, moveSrc, moveLead, sight };
}
/** what the movement followed ("cotracker+goblin" …; after a | what else was looked at) → words */
const MOVE_NAMES = { hand: ['the hand', 'the hand at the crotch (its own move – the wrists find it)'], cotracker: ['CoTracker', 'CoTracker (64 points on the bodies)'], ctfast: ['the quickest spot', 'the quickest spot (a toy, a hand, a bounce – CoTracker)'], shake: ['the shaking', 'the fast shaking (how the picture moves from frame to frame)'], pose: ['her hips', 'her hips (pose AI)'], goblin: ['GoblinScript', 'GoblinScript (trained on people\'s scripts)'], depth: ['POV depth', 'toward the camera (depth AI, POV)'], track: ['tracking', "steamytoy's own tracking"] };
function moveLabel(src, long = false) {
    const parts = String(src || '').split('|')[0].split('+').filter(Boolean);
    if (!parts.length) return '';
    return parts.map(x => (MOVE_NAMES[x] || [x, x])[long ? 1 : 0]).join(' + ') + (long && parts.length > 1 ? ' – per stretch whichever swings more regularly' : '');
}
/** steamytoy Pro: GoblinScript set up? ({ exe, ffmpeg, ok } – null = couldn't ask) */
let GOBLIN = null;
async function goblinCheck() { try { GOBLIN = await invoke('goblin_status'); } catch (_) { GOBLIN = null; } }
/** 1.4.10 – is Pro's AI complete now? FFmpeg and the models were only looked at when steamytoy started (and once the AI
 *  found them missing, never again): after the download in Pro's window, Make kept opening that window – until a restart
 *  (user: "it keeps showing me the download popup!!! It is fixed after a restart, but still") */
async function proRecheck() {
    await goblinCheck(); await proReadyCheck();
    try {
        const L = (await invoke('pro_check'))?.list;
        if (L) WATCH_NA = !L.ffmpeg_here || (L.rows || []).some(r => !r.here && r.need === 'core');
    } catch (_) {}
}
/** GoblinScript's points (ms, position; 0 = deep) → the bodies' back-and-forth, 20 per second, + = in */
function thrustFromGoblin(acts, durMs) {
    const nb = Math.ceil(durMs / 50), pos = new Float64Array(nb); let j = 0;
    for (let i = 0; i < nb; i++) {
        const t = i * 50;
        while (j < acts.length - 2 && acts[j + 1][0] < t) j++;
        const [t0, p0] = acts[j], [t1, p1] = acts[Math.min(j + 1, acts.length - 1)];
        pos[i] = t <= t0 ? p0 : t >= t1 ? p1 : p0 + (p1 - p0) * (t - t0) / (t1 - t0);
    }
    const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + pos[i];
    return Array.from(pos, (p, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return Math.round(-(p - (pre[b] - pre[a]) / (b - a)) * 10) / 1000; });
}
/** the live AI view: boxes with names over the video, about 4 times a second */
let aiView = false, aiBusy = false, aiTimer = 0;
function setupAiView() {
    const stage = $('#stage'); if (!stage || $('#ai-view')) return;
    const cv = document.createElement('canvas'); cv.id = 'ai-boxes'; cv.className = 'ai-boxes hidden'; stage.append(cv);
    const b = document.createElement('button'); b.id = 'ai-view'; b.className = 'ai-view-btn s-btn';
    b.title = 'Show what the AI sees – boxes around the body parts it finds, live'; b.textContent = '🧠 AI view on the video';
    ($('#b2-ai') || stage).prepend(b);   // in the AI tab – nothing on the video's corners
    const ng = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); ng.canvas.width = ng.canvas.height = 320;
    const draw = found => {
        const v = video(); const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
        const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
        if (!v.videoWidth) return;
        // where the picture sits in the stage (object-fit: contain)
        const s = Math.min(cv.width / v.videoWidth, cv.height / v.videoHeight), ox = (cv.width - v.videoWidth * s) / 2, oy = (cv.height - v.videoHeight * s) / 2;
        g.font = `600 ${12 * dpr}px Inter, Segoe UI, sans-serif`; g.lineWidth = aiO.thick * dpr;
        // (1.3.24) the AI view's options (▾ next to 🧠 AI view): how strong, labels, the score, which body parts, filled
        found = found.filter(f => aiO.parts[f.part] !== false);
        g.globalAlpha = aiO.a;
        for (const f of found) {
            const bx = aiToVideo([f], v), col = AI_COL[f.part] || '#fff';
            const x = ox + bx.x * s, y = oy + bx.y * s, w = bx.w * s, h = bx.h * s;
            if (aiO.fill) { g.fillStyle = col + '2e'; g.fillRect(x, y, w, h); }
            g.strokeStyle = col; g.strokeRect(x, y, w, h);
            if (!aiO.labels) continue;
            const label = (PART_NAME[f.part] || f.part) + (aiO.score ? ` ${Math.round(f.score * 100)} %` : ''), tw = g.measureText(label).width + 8 * dpr;
            g.fillStyle = col; g.fillRect(x, Math.max(0, y - 17 * dpr), tw, 17 * dpr);
            g.fillStyle = '#0a0a0e'; g.fillText(label, x + 4 * dpr, Math.max(0, y - 17 * dpr) + 12.5 * dpr);
        }
        g.globalAlpha = 1;
        if (!found.length && aiO.labels) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('AI: nothing uncovered here', ox + 10 * dpr, oy + 22 * dpr); }
    };
    const look = async () => {
        if (!aiView) return;
        const v = video();
        if (!aiBusy && v.videoWidth && !v.classList.contains('hidden')) {
            aiBusy = true;
            try { const r = await invoke('pro_detect', { frames: [aiFrame(v, ng)] }); draw(r[0][1]); }
            catch (e) { aiView = false; toast(`⚠ Warning: the AI couldn't look: ${e?.message || e}`); }
            aiBusy = false;
        }
        aiTimer = setTimeout(look, 250);
    };
    // a switch in the player bar, next to "Script shown" – always at hand (the AI tab's button does the same)
    const bar = document.createElement('button'); bar.id = 'ai-view-bar'; bar.className = 'reveal-btn ai-bar-btn';
    bar.title = 'AI view: boxes around what the AI sees, live (Pro)'; bar.innerHTML = '<span>🧠 AI view</span>';
    $('#reveal')?.before(bar);
    const set = (on, persist) => {
        on = on && isPro() && !proHidden();   // (1.0.3: never in Classic or with Pro hidden)
        if (aiMenuOpen()) setTimeout(() => pbMenuRender(), 0);
        aiView = on;
        b.classList.toggle('on', on); bar.classList.toggle('on', on); cv.classList.toggle('hidden', !on);
        b.textContent = on ? '🧠 AI view on the video · on' : '🧠 AI view on the video';
        clearTimeout(aiTimer); if (on) look(); else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
        aiRedraw = on ? () => { clearTimeout(aiTimer); look(); } : null;
        if (persist) try { localStorage.setItem('st-aiview', on ? '1' : '0'); } catch (_) {}
    };
    b.onclick = e => { e.stopPropagation(); set(!aiView, true); };
    bar.onclick = e => { e.stopPropagation(); set(!aiView, true); };
    // off by default (1.1.1, user: "Why is AI view enabled by default?" – it was the old Pro app's check tool); the 🧠 AI view
    // switch turns it on and it's remembered. Classic: the switch isn't there at all
    aiViewSyncFn = () => {
        const pro = isPro() && !proHidden(); bar.classList.toggle('hidden', !pro); bar.closest('.pb-split')?.classList.toggle('hidden', !pro);
        let was = '0'; try { was = localStorage.getItem('st-aiview') ?? '0'; } catch (_) {}
        if ((pro && was === '1') !== aiView) set(pro && was === '1', false);
    };
    aiViewSyncFn();
}
/** hoisted on purpose – applyProHidden / setGenMode can run before the AI view exists */
var aiViewSyncFn = null, aiRedraw = null;
// ---- 1.3.24 – options right on the player bar's switches (user: "Okay, but wait didnt i tell you to make more options for
// those?" – the layers sat only behind the ☰ that shows when you hover the script view). A ▾ beside "Script shown",
// "Sound" and "🧠 AI view" – or a right-click on the switch – opens that switch's menu above it
const AI_O_DEF = () => ({ a: 1, thick: 2, labels: true, score: true, fill: false, parts: Object.fromEntries(Object.keys(AI_COL).map(k => [k, true])) });
var aiO = (() => { try { const s = JSON.parse(localStorage.getItem('st-aiview-opts') || 'null'); const d = AI_O_DEF(); return s ? { ...d, ...s, parts: { ...d.parts, ...(s.parts || {}) } } : d; } catch (_) { return AI_O_DEF(); } })();
function aiOSave() { try { localStorage.setItem('st-aiview-opts', JSON.stringify(aiO)); } catch (_) {} aiRedraw?.(); }
let pbMenuFor = null;
function aiMenuOpen() { return pbMenuFor === 'ai-view-bar' && !$('#pb-menu')?.classList.contains('hidden'); }
function setupPbMenus() {
    if ($('#pb-menu')) return;
    const m = document.createElement('div'); m.id = 'pb-menu'; m.className = 'sv-menu pb-menu hidden'; document.body.appendChild(m);
    for (const ev of ['pointerdown', 'wheel', 'click']) m.addEventListener(ev, e => e.stopPropagation());
    const TIP = { reveal: 'What the script view shows', 'sv-wave': 'How the sound looks', 'ai-view-bar': 'What the AI view shows' };
    for (const id of ['reveal', 'sv-wave', 'ai-view-bar']) {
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
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#pb-menu, .pb-more')) pbMenuClose(); });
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
function aiMenu(m) {
    const parts = Object.keys(AI_COL);
    m.innerHTML = `<div class="svm-h"><span>AI view</span><button class="svm-reset">Back to the default</button></div>
        ${pbSw('on', 'Show the boxes on the video', aiView)}
        ${pbRg('a', 'How strong', Math.round(aiO.a * 100))}
        ${pbRg('thick', 'Line width', Math.round(aiO.thick / 4 * 100), 25, 100)}
        ${pbSw('fill', 'Fill the boxes', aiO.fill)}
        ${pbSw('labels', 'Names on the boxes', aiO.labels)}
        ${pbSw('score', 'How sure the AI is (%)', aiO.score && aiO.labels)}
        <i class="svm-sep"></i>
        ${parts.map(p => pbSw('p:' + p, `<b class="pb-dot" style="background:${AI_COL[p]}"></b>${esc(PART_NAME[p] || p)}`, aiO.parts[p] !== false)).join('')}`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => {
            if (k === 'on') { $('#ai-view-bar')?.click(); return; }
            if (k.startsWith('p:')) { const p = k.slice(2); aiO.parts[p] = aiO.parts[p] === false; }
            else if (k === 'score') { aiO.score = !(aiO.score && aiO.labels); if (aiO.score) aiO.labels = true; }
            else aiO[k] = !aiO[k];
            aiOSave(); aiMenu(m);
        };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'thick') aiO.thick = Math.round(v * 4 * 2) / 2; else aiO[k] = v; r.querySelector('em').textContent = rg.value + ' %'; aiOSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { aiO = AI_O_DEF(); aiOSave(); aiMenu(m); };
}
function aiViewSync() { if (aiViewSyncFn) aiViewSyncFn(); }
function renderCuts(p) {
    const el = $('#au-cuts'); if (!el) return;
    const busy = cur?.cutScan === 'busy', grind = actE(p);
    el.classList.toggle('hidden', !(busy || p?.cuts_done));
    const cutTxt = p?.cuts?.length ? `✂ <b>${p.cuts.length} cuts</b> in the picture` + (grind ? '' : ' – the beats on them hit harder') : p?.cuts_done ? '✂ No hard cuts in the picture' : '';
    // steamytoy Pro: what the local AI model saw
    let aiTxt = '';
    if (grind) {
        if (busy) aiTxt = `🧠 <b>The AI is looking at the video…</b> ${cur.scanPct || 0} %<span class="au-ai-bar"><i style="width:${cur.scanPct || 0}%"></i></span>`;
        else if (cur?.aiErr) aiTxt = `<span class="warn-t">⚠ Warning:</span> the AI couldn't look: ${esc(cur.aiErr)}`;
        else if (p?.nudity?.length) {
            const from = p.nudity.findIndex(x => x >= .4);
            const th = p.thrust?.length > 1;
            aiTxt = (from >= 0 ? `🧠 AI: <b>nudity from ${fmt(from)}</b> – the coloured strip in the script view shows what it saw` : '🧠 AI: no nudity seen')
                + (th ? ` · it follows <b>${esc(moveLabel(p.thrust_src) || 'the bodies')}</b> (the cyan line in the script view)` : ' · no bodies to follow – it goes by movement and sound')
                + (cur?.scanRate ? ` · looked at ${Math.round(cur.scanRate)} frames a second` : '');
        }
    }
    // steamytoy Pro: GoblinScript – set up or not, and why it didn't help
    let gobTxt = '';
    if (grind && !busy && GOBLIN) {
        if (!GOBLIN.exe) gobTxt = '👺 GoblinScript follows the bodies far better – <a data-gob="exe">choose goblinscript.exe</a>';
        else if (!GOBLIN.ffmpeg) gobTxt = '👺 GoblinScript needs ffmpeg – <a data-gob="ffmpeg">choose ffmpeg.exe</a>';
        else if (cur?.goblinErr) gobTxt = `<span class="warn-t">⚠ Warning:</span> GoblinScript: ${esc(cur.goblinErr)}`;
    }
    el.innerHTML = busy ? (grind ? aiTxt + (cur.gobLine ? `<br>👺 GoblinScript: ${esc(cur.gobLine)}` : '') : '✂ Looking at the picture for cuts…') : [aiTxt, gobTxt, cutTxt].filter(Boolean).join('<br>');
    el.querySelectorAll('[data-gob]').forEach(a => a.onclick = async () => {
        try { GOBLIN = await invoke('goblin_pick', { what: a.dataset.gob }); } catch (e) { fail(e); }
        if (GOBLIN?.ok && cur?.auto) cur.cutScan = null;   // set up now: look again, with GoblinScript
        renderCuts(cur?.auto);
    });
    const maxLen = grind ? 5400 : 1200;
    // steamygrind needs its own look (movement + the AI), even when steamybeat already looked for cuts
    const needs = !p?.cuts_done || (grind && (!p.motion?.length || !p.nudity?.length || !p.thrust?.length || (GOBLIN?.ok && !/goblin/.test(p.thrust_src || '') && !cur?.goblinErr) || (p.ai_fps || 1) < 4 || (GOBLIN?.ffmpeg && !WATCH_NA && ((p.ai_fps || 1) < 5 || !p.ai_onset?.length))))
        // steamytoy Pro: a steamybeat script (PMV) gets the picture too – watched once, then rebuilt with it
        || (!grind && isPro() && GOBLIN?.ffmpeg && !WATCH_NA && ((p?.ai_fps || 0) < 5 || !p?.ai_onset?.length));
    if (cur?.auto && cur.autoPath && needs && !p?.handmade && !cur.cutScan && (cur.info?.duration || 0) <= maxLen) {
        const c = cur; c.cutScan = 'wait';
        setTimeout(() => { if (cur === c) scanCuts(c); }, 2500);
    }
}
/** The picture pass: cuts (and for steamygrind the movement). `first` = a step of making the script: the whole video is
 *  watched before the script is built – progress in the card, no rebuild afterwards (the build comes next). */
async function scanCuts(c, first = false) {
    if (!c?.info?.video_path) { if (c) c.cutScan = 'done'; return; }
    if (!first && (c.cutScan === 'busy' || c.cutScan === 'done')) return;
    // (1.3.25) steamylib's queue: c.bg – no video is open for it; it goes on while it isn't stopped
    const here = () => c.bg ? !c.makeCancel : cur === c, proC = c.bg ? !!c.pro : isPro();
    c.cutScan = 'busy'; c.scanPct = 0; c.aiErr = null; if (!first) renderCuts(c.auto);
    // (as a step of making the script the card shows the progress; afterwards, in the background, a toast says so)
    if (!first && actE(c.auto)) toast('🧠 The AI is looking at the video – a script that follows the action is on its way');
    let lastPct = -1;
    const v = document.createElement('video');
    // crossOrigin before src: without it the picture can't be read ("tainted canvas") and no cuts / movement are found
    v.crossOrigin = 'anonymous';
    Object.assign(v, { muted: true, preload: 'auto', playsInline: true, src: fileSrc(c.info.video_path) });
    Object.assign(v.style, { position: 'fixed', left: '0', top: '0', width: '8px', height: '8px', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
    document.body.append(v);
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const diffs = []; let prev = null, prevT = 0;
    // steamytoy Pro: one frame per second of video (letterboxed to 320×320) → the local AI model, in batches
    const pro = actE(c.auto) && typeof invoke === 'function';
    c.goblinErr = null; c.gobLine = '';
    let gobDone = false;
    c.watchPct = null;
    const watchP = (pro || (proC && c.auto?.engine !== 'grind')) && GOBLIN?.ffmpeg && !WATCH_NA ? (async () => {
        const un = await listen('watch-progress', x => { c.watchPct = Math.round(x * 100); lookStatus(); });
        try { return await invoke('pro_watch', { key: c.info.key, videoPath: c.info.video_path }); }
        catch (e) { if (String(e) === 'unavailable') WATCH_NA = true; else c.aiErr = String(e?.message || e); return null; }
        finally { un?.(); }
    })() : null;
    // making the script: the bar shows the slower of the two – the picture pass (4×) and the AI (pose, nudity, JoyCaption …)
    function lookStatus() {
        if (!first || cur !== c) return;
        const sp = c.scanPct ?? 0, ap = watchP ? (c.watchPct ?? 0) : 100, pc = Math.min(sp, ap, 99);
        auStatus(`Watching the whole video… ${pc} %` + (sp >= 100 && watchP && ap < 100 ? ' · the AI is still watching' : ''), pc / 100);
    }
    const gob = pro && GOBLIN?.ok ? (async () => {
        const un = await listen('goblin-progress', l => {
            c.gobLine = l;
            if (cur !== c) return;
            if (first) auStatus(`Watching the whole video… ${c.scanPct || 0} % · GoblinScript: ${l}`, (c.scanPct || 0) / 100); else renderCuts(c.auto);
        });
        try { return await invoke('goblin_run', { key: c.info.key, videoPath: c.info.video_path }); }
        catch (e) { c.goblinErr = String(e?.message || e); return null; }
        finally { gobDone = true; un?.(); }
    })() : null;
    // steamytoy Pro: Beat This! listens alongside – the beat grid for the music (kept per video, ~1 s)
    const beatsP = proC && c.auto?.engine !== 'grind' && typeof invoke === 'function'
        ? invoke('pro_beats', { key: c.info.key, videoPath: c.info.video_path }).catch(() => null) : null;
    const nudeCv = document.createElement('canvas'); nudeCv.width = nudeCv.height = 320;
    const ng = nudeCv.getContext('2d', { willReadFrequently: true });
    // 4 looks a second (a reveal can be short – one a second missed the vagina in ro0Xi0Xb); per look: nudity and
    // each part's best score
    const nudity = [], seen = [], qN = [], qParts = []; let nextQ = 0; const pending = [];
    const flush = () => {};
    // where the bodies are (from the AI): the tracking area, in video pixels
    let roi = null, roiAt = -1e9, roiGen = 0, prevProf = null, prevGen = -1;
    const moves = [];   // [ms, dx, dy] – how far the picture in the area moved since the frame before (share of the area)
    const onFound = (q, n, found) => {
        qN[q] = n;
        const m = {}; for (const f of found) if (f.score >= .3) m[f.part] = Math.max(m[f.part] || 0, f.score);
        qParts[q] = m;
        let core = found.filter(f => f.score >= .35 && f.part !== 'breasts');
        if (!core.length) core = found.filter(f => f.score >= .4);
        if (!core.length) return;
        const r = aiToVideo(core, v);
        const vw = v.videoWidth, vh = v.videoHeight;
        const w = Math.min(vw, Math.max(r.w * 1.8, vw * .18)), h = Math.min(vh, Math.max(r.h * 1.8, vh * .18));
        const nr = { x: clamp(r.x + r.w / 2 - w / 2, 0, vw - w), y: clamp(r.y + r.h / 2 - h / 2, 0, vh - h), w, h };
        if (!roi || boxOverlap(roi, nr) < .5) { roi = nr; roiGen++; }
        roiAt = q * 250;
    };
    const grabNude = q => {
        const b64 = aiFrame(v, ng);
        pending.push(invoke('pro_detect', { frames: [b64] }).then(r => { const [n, found] = r[0]; onFound(q, n, found); }).catch(e => { c.aiErr = String(e?.message || e); }));
    };
    const TR = 48, trCv = document.createElement('canvas'); trCv.width = trCv.height = TR;
    const tg = trCv.getContext('2d', { willReadFrequently: true });
    const track = t => {
        if (!roi || t - roiAt > 3500) { prevProf = null; return; }
        tg.drawImage(v, roi.x, roi.y, roi.w, roi.h, 0, 0, TR, TR);
        const prof = rowColProfiles(tg.getImageData(0, 0, TR, TR).data, TR);
        if (prevProf && prevGen === roiGen) moves.push([t, profShift(prevProf.cols, prof.cols) / TR, profShift(prevProf.rows, prof.rows) / TR]);
        prevProf = prof; prevGen = roiGen;
    };
    try {
        await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('video')); setTimeout(() => rej(new Error('timeout')), 15000); });
        const grind = actE(c.auto);
        if (!v.requestVideoFrameCallback || v.duration > (grind ? 5400 : 1200)) throw new Error('skip');
        v.playbackRate = v.duration > 1200 && !pro ? 8 : 4;
        const step = (now, meta) => {
            if (!here()) return;
            g.drawImage(v, 0, 0, 32, 18);
            const d = g.getImageData(0, 0, 32, 18).data, t = meta.mediaTime * 1000;
            if (prev) {
                let s = 0, w = 0;
                for (let i = 0; i < d.length; i += 4) {
                    const px = (i >> 2) % 32, py = (i >> 2) >> 5, k = px >= 8 && px < 24 && py >= 4 && py < 14 ? 2 : 1;   // the middle counts double
                    s += k * (Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2])); w += k * 3;
                }
                diffs.push([(t + prevT) / 2, s / w]);
            }
            prev = d.slice(); prevT = t;
            if (pro && !watchP && t / 250 >= nextQ) { grabNude(Math.floor(t / 250)); nextQ = Math.floor(t / 250) + 1; }
            if (pro && !watchP) track(t);
            const pct = v.duration ? Math.min(99, Math.round(t / 10 / v.duration)) : 0;
            if (pct !== c.scanPct) { c.scanPct = pct; if (cur === c) { if (first) lookStatus(); else renderCuts(c.auto); } }
            if (!v.ended) v.requestVideoFrameCallback(step);
        };
        v.requestVideoFrameCallback(step);
        await v.play();
        await new Promise(res => { v.onended = res; setTimeout(res, v.duration * 1000 / 4 + 20000); const iv = setInterval(() => { if (c.makeCancel || !here()) { clearInterval(iv); res(); } else if (v.ended) clearInterval(iv); }, 200); });
    } catch (e) { /* no picture to look at: nothing changes */ }
    flush(); await Promise.all(pending);
    v.pause(); v.removeAttribute('src'); v.load(); v.remove();
    c.scanPct = 100; lookStatus();   // the picture pass is through – the bar goes on with the AI
    if (!here() || !c.auto) { c.cutScan = null; return; }
    // a cut: a jump in the picture far bigger than usual, and bigger than the frames around it
    const vals = diffs.map(x => x[1]).sort((a, b) => a - b);
    const med = vals[vals.length >> 1] || 0, p90 = vals[Math.floor(vals.length * .9)] || 0;
    const thr = Math.max(28, med * 4, p90 * 1.5);
    const cuts = [];
    for (let i = 1; i < diffs.length - 1; i++) {
        const [t, d] = diffs[i];
        if (d > thr && d >= diffs[i - 1][1] && d >= diffs[i + 1][1] && (!cuts.length || t - cuts[cuts.length - 1] > 350)) cuts.push(Math.round(t));
    }
    c.cutScan = 'done';
    if (diffs.length < 10) { if (!c.bg) renderCuts(c.auto); return; }    // couldn't look at it (an unusual format): try again next time
    c.auto.cuts = cuts; c.auto.cuts_done = true;
    // steamygrind: how much moves, every 200 ms (a cut isn't movement – those frames take their neighbours' value)
    if (actE(c.auto)) {
        const dur = (v.duration || diffs[diffs.length - 1][0] / 1000) * 1000, nb = Math.ceil(dur / 200);
        const sum = new Float64Array(nb), cnt = new Uint32Array(nb);
        const cutSet = new Set(cuts.map(t => Math.floor(t / 200)));
        for (const [t, d] of diffs) { const b = Math.min(nb - 1, Math.floor(t / 200)); if (!cutSet.has(b)) { sum[b] += d; cnt[b]++; } }
        const mot = []; let last = 0;
        for (let b = 0; b < nb; b++) { last = cnt[b] ? sum[b] / cnt[b] : last; mot.push(Math.round(last * 10) / 10); }
        c.auto.motion = mot;
        // steamytoy Pro: the nudity per second (gaps take the value before)
        // the big models' look (people, joints, NudeNet 640m): what's shown per second, which way she faces, the hips
        if (watchP && cur === c && first) lookStatus();
        const wres = watchP ? await watchP : null;
        // GoblinScript's strokes (when it's set up) – one of the movements to choose from
        if (gob && !gobDone && cur === c) { if (first) auStatus('Watching the whole video… GoblinScript is finishing', .99); else renderCuts(c.auto); }
        const gact = gob ? await gob : null, gobThrust = gact?.length > 4 ? thrustFromGoblin(gact, dur) : null;
        let depthThrust = null, onsetW = null, sightW = null, move = null, moveSrc = '';
        if (wres?.looks?.length) {
            const r = fromWatch(wres, dur, gobThrust); sightW = r.sight;
            r.nudity.forEach((x, i) => { nudity[i] = x; }); r.seen.forEach((x, i) => { seen[i] = x; });
            depthThrust = r.depthThrust; onsetW = r.onset; move = r.move; moveSrc = r.moveSrc;
        }
        // per second: a part counts when the AI saw it in 2 of its 4 looks (or once, very sure) – one-off mistakes drop out
        for (let s = 0; s * 4 < qN.length; s++) {
            const qs = [0, 1, 2, 3].map(k => s * 4 + k).filter(q => qN[q] != null);
            if (!qs.length) continue;
            const ns = qs.map(q => qN[q]).sort((a, b) => b - a);
            nudity[s] = Math.round((ns[0] + (ns[1] ?? ns[0])) / 2 * 100) / 100;
            const cnt = {}, best = {};
            for (const q of qs) for (const [pt, sc] of Object.entries(qParts[q] || {})) { if (sc >= .4) cnt[pt] = (cnt[pt] || 0) + 1; best[pt] = Math.max(best[pt] || 0, sc); }
            seen[s] = Object.keys(best).filter(pt => (cnt[pt] || 0) >= 2 || best[pt] >= .65).sort().join('+');
        }
        if (nudity.length) { const nu = []; let lastN = 0; for (let s = 0; s < nudity.length; s++) { lastN = nudity[s] ?? lastN; nu.push(lastN); } c.auto.nudity = nu; }
        if (pro) {
            c.auto.ai_seen = Array.from({ length: nudity.length }, (_, s) => seen[s] || '');
            c.auto.ai_onset = onsetW ? Array.from({ length: nudity.length }, (_, s) => onsetW[s] || '') : [];
            c.auto.ai_fps = wres?.looks?.length ? 5 : 4;
            // steamygen: what the AI saw per clip too (the music's parts take their strength from it)
            if (c.auto.engine === 'gen' && sightW) c.auto.ai_clips = clipsFromWatch(wres, sightW, cuts, dur);
            // POV: toward the camera (depth); else the most regular of her hips, CoTracker and GoblinScript (per
            // stretch); else steamytoy's own tracking. "|goblin": GoblinScript was looked at (no new look for it)
            const tried = gob ? '|goblin' : '';
            if (depthThrust) { c.auto.thrust = depthThrust; c.auto.thrust_src = 'depth' + tried; }
            else if (move) { c.auto.thrust = move; c.auto.thrust_src = moveSrc + tried; }
            else if (gobThrust) { c.auto.thrust = gobThrust; c.auto.thrust_src = 'goblin'; }
            else { c.auto.thrust = thrustFrom(moves, dur, cuts); c.auto.thrust_src = 'track' + tried; }   // [0] = looked, no bodies to follow
        }
        const nf = c.auto.nudity?.findIndex(x => x >= .4) ?? -1;
        if (!c.bg) toast(c.aiErr ? `⚠ Warning: the AI couldn't look: ${c.aiErr}` : !nudity.length ? '🧠 The AI got no frames from this video' : nf >= 0 ? `🧠 AI done – nudity from ${fmt(nf)}, the script follows it` : '🧠 AI done – no nudity seen');
    }
    c.scanRate = diffs.length / Math.max(1, (diffs[diffs.length - 1][0] || 1) / 1000);   // frames looked at per second of video
    // steamytoy Pro: a PMV – what the AI saw per second (the music keeps the timing, the picture the strength)
    if (!actE(c.auto) && watchP) {
        if (cur === c && first) lookStatus();
        const wres = await watchP;
        if (wres?.looks?.length && here() && c.auto) {
            const durMs = (c.info?.duration || 0) * 1000 || wres.looks[wres.looks.length - 1].t + 1000;
            const r = fromWatch(wres, durMs);
            c.auto.ai_seen = r.seen; c.auto.nudity = r.nudity; c.auto.ai_onset = r.onset; c.auto.ai_fps = 5;
            c.auto.ai_clips = clipsFromWatch(wres, r.sight, cuts, durMs);
            // the bodies' back-and-forth – for "Follow the bodies in action clips" (POV: toward the camera)
            c.auto.thrust = r.depthThrust || r.move || []; c.auto.thrust_src = r.depthThrust ? 'depth' : r.moveSrc || '';
        }
    }
    if (beatsP) {
        const bt = await beatsP;
        if (bt?.[0]?.length && c.auto) { c.auto.ext_beats = bt[0]; if (c.auto.beat_ai == null) c.auto.beat_ai = true; }
    }
    if (c.openAuto) { c.openAuto.cuts = cuts; c.openAuto.cuts_done = true; }
    if (!first) autoTune();   // the accents go in, and it saves itself (the cuts make it differ from the saved one)
}
function bindAP(P) {
    $$('[data-recipe]').forEach(b => b.onclick = () => {
        if (!P()) return; const r = AP_RECIPES[b.dataset.recipe];
        Object.assign(P(), AP_DEF, r.set); P().layers = false; P().edge = !!r.edge;
        toast(`${r.name} – the cards below show what it set`); autoTune();
    });
    $$('[data-ap-set]').forEach(b => b.onclick = () => { if (!P()) return; Object.assign(P(), JSON.parse(b.dataset.apSet)); autoTune(); });
    $$('[data-ap]').forEach(el => el.addEventListener('input', () => {
        if (!P()) return; const k = el.dataset.ap, [lo, hi] = AP_RANGE[k];
        let v = lo + (hi - lo) * +el.value / 100; v = k === 'push_ms' ? Math.round(v) : Math.round(v * 100) / 100;
        P()[k] = v; autoTune();
    }));
    $$('[data-ap-seg]').forEach(sg => sg.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
        if (!P()) return; P()[sg.dataset.apSeg] = sg.hasAttribute('data-num') ? +b.dataset.v : b.dataset.v; autoTune();
    }));
    $('#ap-layers').onclick = e => { e.preventDefault(); if (!P()) return; P().layers = !apGet(P(), 'layers'); autoTune(); };
}
// steamytoy Pro: a style keeps the AI part too – Balance, Beats from the AI, Lock the bodies onto the beat (user: "The
// presets should also save the AI settings"); these are their defaults for a style made before
const AI_STYLE = { gen_balance: .5, beat_ai: true, beat_lock: true };
const STYLE_KEYS = ['shape', 'sensitivity', 'density', 'depth', 'floor', 'evenness', 'freq_lo', 'freq_hi', ...Object.keys(AP_DEF), ...Object.keys(AI_STYLE)];
/** what a video's steamyscript knows besides its settings (the cuts it found …) – kept when a style is put on it
 *  (0.28.18: a style replaced everything, and the cuts had to be looked for again) */
const analysisOf = p => Object.fromEntries(Object.entries(p || {}).filter(([k]) => !STYLE_KEYS.includes(k) && k !== 'handmade' && k !== 'auto_recipe'));
const myStyles = () => (Array.isArray(S?.auto_styles) ? S.auto_styles : (S.auto_styles = []));
const styleOf = p => Object.fromEntries(STYLE_KEYS.map(k => [k, p[k]]));
const defaultStyleFor = toy => { const n = S?.auto_style_default?.[toy]; return n ? myStyles().find(s => s.name === n) : null; };
/** A style has a version per toy kind (a vibrator and a stroker want very different settings). This one's settings for
 *  `kind`, or null when it has none yet. Older styles have one version: `settings` (`made_for`; "" = for both). */
const styleVer = (s, kind) => !s ? null : s.versions?.[kind] || (!s.made_for || s.made_for === kind ? s.settings : null);
const styleKinds = s => ['vibrate', 'stroke'].filter(k => styleVer(s, k));
const autoKindNow = () => cur?.auto?.toy === 'stroke' ? 'stroke' : 'vibrate';
const KIND_WORD = { vibrate: 'vibrator', stroke: 'stroker' };
/** A style with the settings you have now saved as its version for `kind` (the other version stays as it is). */
function withVersion(s, kind, settings) {
    const versions = { ...(s.made_for ? { [s.made_for]: s.settings } : {}), ...(s.versions || {}), [kind]: settings };
    return { ...s, steamytoy_style: 1, made_for: s.made_for || kind, settings: (s.made_for || kind) === kind ? settings : s.settings, versions };
}
const ownMatch = p => myStyles().findIndex(s => sameAuto(p, styleVer(s, p?.toy === 'stroke' ? 'stroke' : 'vibrate')));
/** Which steamyscript version fits: the connected (or lost) toy, else the toy used last, else a vibrator. */
function wantedKind() {
    const k = toyKind();
    if (k) return k;
    const last = Object.values(S?.toys || {}).sort((a, b) => (b.last_connected || 0) - (a.last_connected || 0))[0];
    return last?.kind === 'stroke' ? 'stroke' : 'vibrate';
}
/** The sound levels saved in a steamyscript (7 bands), or null for older ones. */
const savedBands = a => Array.isArray(a?.bands) && a.bands.length === BANDS.length && a.bands.every(Number.isFinite) ? [...a.bands] : null;
const KIND_FOR = { vibrate: 'for vibrators', stroke: 'for strokers', any: 'older, without a toy kind' };
const KIND_ICON = { vibrate: 'i-wave', stroke: 'i-stroke' };
/** The toy changed (vibrator ↔ stroker): a steamyscript switches to the version made for that toy. */
async function autoFollowToy() {
    const c = cur;
    if (!c?.info || !c.autoKind || c.dirty) { renderAuto(); renderScriptInfo(); return; }
    try {
        const r = await invoke('auto_switch', { key: c.info.key, videoPath: c.info.video_path, kind: wantedKind(), current: c.script?.path || '' });
        if (cur !== c) return;
        if (r) {
            c.script = r.script; c.autoPath = r.script.path; c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
            c.autoKind = r.auto_kind; c.autoVersions = r.auto_versions; c.dirty = false;
            if (r.alts) { c.playing = r.playing; c.alts = r.alts; }
            c.bandDb = savedBands(r.auto) || c.bandDb;
            c.autoMap = null; c.autoNote = ''; loadSongMap(c);
            toast(`steamyscript switched to the version ${KIND_FOR[r.auto_kind] || ''}`);
            sync();
        }
    } catch (e) { /* keep playing what plays */ }
    renderAuto(); renderScriptInfo();
}
// one-click styles for the steamyscript (all values of AutoParams)
const AUTO_STYLES = {
    gentle:   { sensitivity: .5, density: .2, depth: .6, floor: 0, evenness: .7, freq_lo: 20, freq_hi: 200, shape: 'rhythm' },
    balanced: { ...AUTO_DEFAULTS },
    intense:  { sensitivity: .5, density: .85, depth: 1, floor: .05, evenness: .6, freq_lo: 20, freq_hi: 250, shape: 'rhythm' },
    bass:     { sensitivity: .5, density: .5, depth: 1, floor: .05, evenness: .4, freq_lo: 20, freq_hi: 90, shape: 'rhythm' },
    voice:    { sensitivity: .65, density: .6, depth: .85, floor: 0, evenness: .2, freq_lo: 300, freq_hi: 3000, shape: 'sound' },
};
const sameAuto = (a, b) => !!a && !!b && ['sensitivity', 'density', 'depth', 'floor', 'evenness'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < .005)
    && Object.keys(AP_DEF).every(k => { const x = apGet(a, k), y = apGet(b, k); return typeof AP_DEF[k] === 'number' ? Math.abs(x - y) < .005 : x === y; })
    // (the AI part only where both have it – the built-in styles don't carry it)
    && (a.gen_balance == null || b.gen_balance == null || Math.abs(a.gen_balance - b.gen_balance) < .005)
    && (a.beat_ai == null || b.beat_ai == null || !!a.beat_ai === !!b.beat_ai) && (a.beat_lock == null || b.beat_lock == null || !!a.beat_lock === !!b.beat_lock)
    && ['engine', 'grind_recipe'].every(k => (a[k] || '') === (b[k] || '')) && ['grind_mix', 'slaps'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < .005)
    && !!a.cuts_done === !!b.cuts_done && ['motion', 'nudity', 'thrust'].every(k => (a[k]?.length || 0) === (b[k]?.length || 0)) && (a.engine_gen || 0) === (b.engine_gen || 0)
    && Math.abs((a.freq_lo ?? 30) - (b.freq_lo ?? 30)) < 1 && Math.abs((a.freq_hi ?? 250) - (b.freq_hi ?? 250)) < 1 && (a.shape || 'sound') === (b.shape || 'sound');
const autoStyle = p => Object.keys(AUTO_STYLES).find(k => sameAuto(p, AUTO_STYLES[k])) || (ownMatch(p) >= 0 ? 'own' : 'custom');
// the frequency bands measured while reading the audio (same as BANDS in autoscript.rs)
const BANDS = [[20, 60], [60, 120], [120, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 4000]];
const hzFromSlider = v => 20 * Math.pow(200, v / 100);           // 0..100 → 20 Hz … 4 kHz (log scale)
const sliderFromHz = hz => 100 * Math.log(hz / 20) / Math.log(200);
const fmtHz = hz => hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 2000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`;

/** Decode a video's audio with the window's own video engine (handles every format the player
 *  plays) at 8 kHz and boil it down to two curves, one value per 10 ms. */
async function decodeEnvelope(path, progress) {
    // 0.28.6: read here (piece by piece, any size); only files it can't read go the old way through the window
    if (typeof invoke === 'function' && T) {
        const un = await listen('sound-progress', p => progress(p * .95));
        try { const env = await invoke('read_sound', { path }); progress(1); return env; }
        catch (e) {
            const m = String(e?.message || e);
            if (m === 'no-audio') throw new Error('no-audio');
            if (!/^unsupported/.test(m)) throw e;
        } finally { un?.(); }
    }
    return decodeInWindow(path, progress);
}
/** The old way: the whole file into the window, decoded there. Only for files the app can't read itself – and not
 *  for huge ones (a 1 GB file in one piece closed the app). */
async function decodeInWindow(path, progress) {
    const res = await fetch(fileSrc(path));
    if (!res.ok) throw new Error("Couldn't read the video file.");
    const total = +res.headers.get('content-length') || 0;
    if (total > 600 * 1048576) { res.body?.cancel?.(); throw new Error(`This video's sound can't be read – the file is too big (${Math.round(total / 1048576)} MB) for its format.`); }
    const reader = res.body.getReader();
    // straight into ONE buffer of the file's size – not pieces plus a copy (that held a big video twice in
    // memory, next to the playing video, and a 4K video could then stop with an error)
    let bytes = total ? new Uint8Array(total) : null, got = 0;
    const chunks = [];
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (bytes && got + value.length <= bytes.length) bytes.set(value, got); else chunks.push(value);
        got += value.length;
        if (total) progress(got / total * .75);
    }
    if (!bytes || chunks.length || got !== bytes.length) {
        // size unknown or different than announced: put it together once
        const all = new Uint8Array(got); let o = 0;
        if (bytes) { const head = Math.min(bytes.length, got); all.set(bytes.subarray(0, head), 0); o = head; }
        for (const c of chunks) { all.set(c, o); o += c.length; }
        bytes = all; chunks.length = 0;
    }
    progress(.8);
    let audio;
    try { audio = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(bytes.buffer); }
    catch { throw new Error('no-audio'); }
    progress(.95);
    const ch = audio.numberOfChannels, n = audio.length, rate = audio.sampleRate;
    const data = Array.from({ length: ch }, (_, c) => audio.getChannelData(c));
    const per = Math.max(1, Math.round(rate / 100)), a = 1 - Math.exp(-2 * Math.PI * 150 / rate);
    // one band-pass filter per band (RBJ biquad, 0 dB peak)
    const stage = (lo, hi) => {
        const f0 = Math.sqrt(lo * hi), q = f0 / (hi - lo), w0 = 2 * Math.PI * Math.min(f0, rate * .45) / rate;
        const al = Math.sin(w0) / (2 * q), a0 = 1 + al;
        return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
    };
    // two stages per band = 4th order: far less leakage from neighbouring frequencies
    const fl = BANDS.map(([lo, hi]) => ({ s1: stage(lo, hi), s2: stage(lo, hi), acc: 0 }));
    const run = (f, x) => { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; };
    const full = [], low = [], bands = BANDS.map(() => []); let lp = 0, af = 0, al = 0, k = 0;
    for (let i = 0; i < n; i++) {
        let x = 0; for (let c = 0; c < ch; c++) x += data[c][i]; x /= ch;
        lp += a * (x - lp); af += x * x; al += lp * lp;
        for (const f of fl) { const y = run(f.s2, run(f.s1, x)); f.acc += y * y; }
        if (++k >= per) {
            full.push(af / k); low.push(al / k);
            fl.forEach((f, j) => { bands[j].push(f.acc / k); f.acc = 0; });
            af = al = 0; k = 0;
        }
    }
    progress(1);
    return { full, low, bands };
}
// what steamytoy is doing for the steamyscript: with a progress (prog 0…1) the big "busy" panel shows – with
// the steps of the whole job (auFlow) ticked off – and a badge on the video; without, the result line
let auFlow = null, stageBusyT = null;
function setFlow(f) { auFlow = f; playLock(); }
/** 1.5.5 (user: "Why can i already press play when the script is still being created?") – while it's made there's nothing
 *  that looks like play: no mark in the middle, the play buttons are grey, and a press only says why */
const PLAY_NO = 'The script is still being made. The video plays once it’s ready.';
let playNoT = 0;
function playNo() { if (!makingNow()) return false; if (Date.now() - playNoT > 1500) { playNoT = Date.now(); toast(PLAY_NO); } return true; }
function playLock() {
    const on = makingNow();
    document.body.classList.toggle('play-no', on);
    for (const id of ['#pl-play', '#ed-play']) { const b = $(id); if (!b) continue; b.setAttribute('aria-disabled', on); if (on) b.dataset.tip = PLAY_NO; else delete b.dataset.tip; }
    auSaved();
}
/** the card's corner: being made… / saving… / ✓ saved for this video */
function auSaved() {
    if (!cur?.auto) return;
    const dirty = !!cur.dirty || !cur.autoPath;
    $('#au-state').classList.toggle('dirty', dirty);
    $('#au-state-t').textContent = auFlow ? 'being made…' : dirty ? 'saving…' : '✓ saved for this video';
}
/** 1.4.6 – this video's script is being made right now (steamygen's Make, or the queue on this very video) */
function makingNow() { return !!auFlow || (typeof lqRun !== 'undefined' && lqRun && !!cur && lqQ.some(q => q.state === 'running' && q.key === cur.info?.key)); }
/** a steamyscript is being made for the open video and another one is about to open: ask – it stops the making
 *  (0.28.17; the same window as "Save the changes?", with its own words) */
function askStopMaking(why = 'open') {
    return new Promise(resolve => {
        const box = $('#unsaved'), c = cur, h = box.querySelector('.s-title-sm');
        const old = [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent];
        // (1.3.18, user: "why does it say 'stop it and open' if I want to close steamytoy, lmao") – the words fit what you do
        const w = c?.auto?.engine === 'gen' || isPro() ? 'steamyproscript' : 'steamyscript';
        const say = { open: ['Opening another video stops it', 'Stop it and open'], close: ['Closing steamytoy stops it', 'Stop it and close'],
                      switch: ['Switching to another script stops it', 'Stop it and switch'] }[why] || ['This stops it', 'Stop it'];
        h.textContent = `Stop making the ${w}?`;
        $('#uns-t').textContent = `steamytoy is still making the ${w} for “${c.info?.name || 'this video'}”. ${say[0]} – you can make it again later.`;
        $('#uns-discard').textContent = say[1]; $('#uns-cancel').textContent = 'Keep making it';
        $('#uns-save').classList.add('hidden');
        box.classList.add('on');
        const done = v => {
            box.classList.remove('on'); document.removeEventListener('keydown', keys, true);
            [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent] = old; $('#uns-save').classList.remove('hidden');
            resolve(v);
        };
        const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
        document.addEventListener('keydown', keys, true);
        $('#uns-discard').onclick = () => done(true);
        $('#uns-cancel').onclick = () => done(false);
        $('#uns-cancel').focus();
    });
}
const AU_STEPS = { read: 'Reading the sound', look: 'Watching the whole video', beat: 'Finding the beat and the parts', save: 'Saving it next to the video' };
function auStatus(html, prog = null) {
    const busy = prog != null;
    $('#au-busy').classList.toggle('hidden', !busy);
    $('#au-status').classList.toggle('hidden', busy);
    if (busy) {
        const st0 = $('#au-status'); st0.innerHTML = ''; st0.classList.remove('ok', 'warn', 'err');
        const text = html.replace(/<[^>]+>/g, '');
        const step = /^Reading/.test(text) ? 'read' : /^Watching/.test(text) ? 'look' : /^Building/.test(text) ? 'beat' : /^Saving/.test(text) ? 'save' : '';
        const flow = auFlow || (step ? [step] : []);
        const k = flow.indexOf(step);
        const exact = step === 'read' || step === 'look';   // reading and watching have a real percentage
        $('#au-busy-t').textContent = auFlow ? makingLabel() + '…' : (step ? AU_STEPS[step] + '…' : text);
        const pc = auFlow ? jobPc(flow, step, exact ? prog : .5) : exact ? Math.round(prog * 100) : null;   // (1.5.5) the whole job, the same number as on the tab
        $('#au-busy-pc').textContent = pc != null ? pc + ' %' : '';
        $('#au-bar').classList.toggle('indet', pc == null);
        $('#au-prog').style.width = pc != null ? pc + '%' : '';
        $('#au-busy-steps').innerHTML = flow.length > 1 ? flow.map((s, i) => `<li class="${i < k ? 'done' : i === k ? 'now' : ''}">${AU_STEPS[s]}</li>`).join('') : '';
        const vd = cur?.info?.duration || 0;
        $('#au-busy-note').textContent = step === 'read' ? 'Only the first time for this video – afterwards changes play instantly.'
            : step === 'look' ? `The whole video is watched once, at 4× speed${vd ? ` – about ${Math.max(1, Math.round(vd / 4 / 60))} min` : ''}. Then the script is ready and the video plays again.` : '';
        stageBusy(`${auFlow ? makingLabel() : AU_STEPS[step] || text}${pc != null ? ' · ' + pc + ' %' : '…'}`);
        if (auFlow) tabProg(flow, step, exact ? prog : .5);
        return;
    }
    tabProg(null);
    const st = $('#au-status');
    st.innerHTML = html;
    st.classList.toggle('ok', /class="ok-t"/.test(html));
    st.classList.toggle('warn', /class="warn-t"/.test(html));
    st.classList.toggle('err', /class="err-t"/.test(html));
    stageBusy(null);
}
/** 1.3.7 – the steamygen tab while a steamyscript is made: the whole job's % (reading the sound ~15 %, the look ~80 %,
 *  the rest quick), a flowing badge and a glowing line under the tab; "✓ ready" for a moment at the end. Shown from the
 *  other tabs – on steamygen itself the card and the video say it already. null = away, 'done' = finished. */
let tabProgT = 0;
function jobPc(flow, step, prog) {
    const W = { read: .15, look: .8, beat: .03, save: .02 }, w = s => W[s] || .05;
    const tot = flow.reduce((a, s) => a + w(s), 0) || 1, k = Math.max(0, flow.indexOf(step));
    return Math.min(99, Math.round((flow.slice(0, k).reduce((a, s) => a + w(s), 0) + w(step) * clamp(prog, 0, 1)) / tot * 100));
}
function tabProg(flow, step, prog) {
    const el = $('#tab-gen-prog'), tab = $('.tab[data-view="fun"]'); if (!el || !tab) return;
    if (flow === 'done') {
        clearTimeout(tabProgT); tab.classList.remove('making'); tab.style.removeProperty('--p');
        el.textContent = '✓ ready'; el.classList.add('done'); el.classList.remove('hidden');
        tabProgT = setTimeout(() => { el.classList.add('hidden'); el.classList.remove('done'); }, 6000);
        return;
    }
    if (!flow) { if (!el.classList.contains('done')) { el.classList.add('hidden'); tab.classList.remove('making'); tab.style.removeProperty('--p'); } return; }
    const pc = jobPc(flow, step, prog);
    clearTimeout(tabProgT); el.classList.remove('done');   // (1.3.22: shown also while you're on steamygen – user: "the timer inside the tab too")
    el.textContent = pc + ' %'; el.classList.remove('hidden');
    tab.classList.add('making'); tab.style.setProperty('--p', pc / 100);
}
/** The badge on the video while a steamyscript is being made (null = away; ok = a short green "done"). */
/** 1.3.0: what's being made, in words – "Making the steamyproscript for vibrators" (user: "it should of course say what
 *  type of script it is making") */
function makingLabel() {
    const k = cur?.autoKind && cur.autoKind !== 'any' ? cur.autoKind : wantedKind();
    return `Making the ${scriptWord()}${KIND_FOR[k] ? ' ' + KIND_FOR[k] : ''}`;
}
/** 1.3.0: Cancel while it's made – the AI stops, nothing of it is kept (nothing is saved before the end anyway) */
function cancelMake() {
    const c = cur;
    if (!c || !auFlow) return;
    c.makeCancel = true;
    invoke('pro_cancel').catch(() => {});
    stageBusy('Stopping…');
}
function stageBusy(text, ok = false) {
    const b = $('#stage-busy');
    $('#stage-busy-x')?.classList.toggle('hidden', !auFlow || ok || text == null || text === 'Stopping…');
    if (text == null) { if (!b.classList.contains('ok')) { clearTimeout(stageBusyT); b.classList.add('hidden'); } return; }   // (1.0.5: the ✓ note keeps its timer)
    clearTimeout(stageBusyT);
    b.classList.remove('hidden'); b.classList.toggle('ok', ok);
    $('#stage-busy-t').textContent = text;
    if (ok) stageBusyT = setTimeout(() => { b.classList.add('hidden'); b.classList.remove('ok'); }, 3500);
}
function renderAuto() {
    setTimeout(tabSums, 0);
    setTimeout(renderFine, 0);   // funscript ↔ steamyscript: Toy feel shows (and the engine gets) the right thing
    const other = otherMaker(), on = !!cur?.auto && !other;
    $('#fun-studio')?.classList.toggle('mk-other', other);
    $('#au-ctrl').classList.toggle('hidden', !on);
    $('#au-state').classList.toggle('hidden', !on);
    const ask = !!cur && ((!cur.auto && !cur.script && !cur.error) || other);
    $('#au-ask').classList.toggle('hidden', !ask);
    if (ask) askWords();
    if (ask) sndCheckSoon(cur); else $('#snd-tip')?.classList.add('hidden');
    $('#au-status').classList.toggle('hidden', ask);
    $('#au-make-t').textContent = `Make a ${scriptWord()} ${KIND_FOR[wantedKind()]}`;
    // the steamyscript section: only for videos that don't have their own funscript
    const noStudio = !cur || (!!cur.script && !cur.auto);
    $('#fsec-auto').classList.toggle('hidden', noStudio);
    $('#f-play').classList.toggle('no-studio', noStudio);   // the right sidebar only when there's a steamyscript (or none yet)
    renderAutoKind();
    if (!cur) { auStatus(''); return; }
    if (!on) return;
    const p = cur.auto, pc = x => Math.round(x * 100);
    // this video's steamyscript saves itself (0.17.1) – the header only says where it stands
    auSaved();
    $('#au-undo').disabled = !cur.openAuto || (sameAuto(cur.auto, cur.openAuto) && !!cur.auto.edge === !!cur.openAuto.edge);
    const style = autoStyle(p);
    $$('#au-styles button').forEach(b => b.classList.toggle('on', b.dataset.s === style));
    renderOwnStyles();
    renderPicker(style);
    // 2 – frequencies
    const lo = p.freq_lo ?? 30, hi = p.freq_hi ?? 250;
    $('#au-freq-v').textContent = `${fmtHz(lo)} – ${fmtHz(hi)}`;
    $$('#au-pre button').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - lo) < 1 && Math.abs(+b.dataset.hi - hi) < 1));
    renderSpectrum();
    // 3 – movement
    const shape = ['rhythm', 'beats'].includes(p.shape) ? p.shape : 'sound', sound = shape === 'sound', rhythm = shape === 'rhythm';
    $$('#au-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === shape));
    setRange($('#au-dens'), pc(p.density));
    $('#au-dens-v').textContent = rhythm ? (p.density < .35 ? 'half time' : p.density < .7 ? 'every beat' : 'every kick, fast rolls')
        : sound ? (p.density < .25 ? 'smooth' : p.density < .6 ? 'medium' : p.density < .85 ? 'fine' : 'very fine')
        : (p.density < .25 ? 'few, slow' : p.density < .6 ? 'medium' : p.density < .85 ? 'many' : 'very many');
    $('#au-dens-l').textContent = rhythm ? 'half time' : sound ? 'smooth outline' : 'few, slow moves';
    $('#au-dens-r').textContent = rhythm ? 'every kick' : sound ? 'every wiggle' : 'many, fast moves';
    $('#au-sens-f').classList.toggle('hidden', rhythm && $('#fun-studio')?.dataset.gf !== 'pro');   // "On the beat" doesn't use it (steamygen's bodies parts do)
    $('#au-edge').classList.toggle('hidden', !rhythm); $('#au-edge').classList.toggle('s-on', !!p.edge);
    setRange($('#au-sens'), pc(p.sensitivity));
    $('#au-sens-v').textContent = p.sensitivity < .25 ? 'ignored' : p.sensitivity < .6 ? 'some count' : p.sensitivity < .85 ? 'most count' : 'all count';
    // 4 – range + dynamics (dynamics = the opposite of evenness)
    const f = pc(p.floor), d = pc(p.depth);
    $('#au-floor').value = f; $('#au-depth').value = d;
    $('#au-dsel').style.left = f + '%'; $('#au-dsel').style.right = (100 - d) + '%';
    $('#au-range-v').textContent = `${f} – ${d}`;
    setRange($('#au-dyn'), 100 - pc(p.evenness)); $('#au-dyn-v').textContent = (100 - pc(p.evenness)) + ' %';
    renderAP(p);
    renderHand(p);
    renderOlder(p);
    const nm = $('#au-name');
    if (nm) { const lk = cur?.autoPath ? scriptLook(cur.autoPath, p?.engine) : { pro: isPro() }; const h = scriptBadge(lk); if (nm.innerHTML !== h) nm.innerHTML = h; }
    renderKind();
    $('#au-fname').textContent = `“video name ${ssWord(p.engine === 'gen')}${p.toy === 'stroke' ? ' stroke' : p.toy === 'vibrate' ? ' vibe' : ''}”`;
    renderSongMap();
    drawAutoLine();
}
// ------------------------------------------------------------------ the song map (what "On the beat" heard)
const MAP_KINDS = {
    'drop': ['Drop', 'the bass comes in hard – the strongest hits'],
    'build-up': ['Build-up', 'the music winds up to a drop – stronger and faster towards it'],
    'groove': ['Groove', 'a steady beat, not as hard as a drop – medium hits'],
    'pump': ['Pump', 'only the bass drops out for a moment – softer pulses on the beat'],
    'break': ['Break', 'the music stops for a moment – the toy too'],
    'calm': ['Calm', 'no steady beat (intro, talking) – it follows the sound softly'],
};
function renderSongMap() {
    const el = $('#au-map'), lg = $('#au-legend'), note = $('#au-note');
    const map = cur?.autoMap, rhythm = (cur?.auto?.shape || 'rhythm') === 'rhythm';
    note.innerHTML = rhythm ? (cur?.autoNote || '') : '<span class="dim">The song map is for “On the beat” (Fine-tune → How it moves).</span>';
    const dur = map?.sections?.length ? map.sections[map.sections.length - 1][2] : 0;
    const show = rhythm && dur > 0;
    el.classList.toggle('hidden', !show); lg.classList.toggle('hidden', !show);
    $('#au-map-q').classList.toggle('hidden', !show);
    if (!show) { el.innerHTML = ''; lg.innerHTML = ''; return; }
    if (el.dataset.for === cur.info.key + '|' + JSON.stringify(map.sections.slice(0, 3)) + map.sections.length) return;
    el.dataset.for = cur.info.key + '|' + JSON.stringify(map.sections.slice(0, 3)) + map.sections.length;
    const pc = t => (t / dur * 100).toFixed(3) + '%';
    const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    let html = map.sections.map(([k, a, b]) => `<i class="k-${k}" style="left:${pc(a)};width:${pc(Math.max(b - a, dur / 400))}" data-t="${a}" title="${MAP_KINDS[k]?.[0] || k} · ${mmss(a)}–${mmss(b)}"></i>`).join('');
    // a dashed line where the tempo changes (a PMV switching songs)
    const tempos = (map.tempos || []).filter(t => t[2] > 0);
    tempos.slice(1).forEach(t => { html += `<b class="tc" style="left:${pc(t[0])}" title="${Math.round(t[2])} BPM from ${mmss(t[0])}"></b>`; });
    el.innerHTML = html + '<b class="ph" id="au-map-ph"></b>';
    const kinds = Object.keys(MAP_KINDS).filter(k => map.sections.some(s => s[0] === k));
    lg.innerHTML = kinds.map(k => `<span class="k-${k}" data-help="${esc(MAP_KINDS[k][1])}">${MAP_KINDS[k][0]}</span>`).join('')
        + (tempos.length > 1 ? '<span class="k-tempo" data-help="The tempo changes here. Usually the video switches to the next song.">new tempo</span>' : '');
}
function songMapPlayhead() {
    const ph = document.getElementById('au-map-ph'), map = cur?.autoMap;
    if (!ph || !map?.sections?.length) return;
    const dur = map.sections[map.sections.length - 1][2];
    ph.style.left = Math.min(100, ($('#video').currentTime || 0) / dur * 100).toFixed(3) + '%';
}
/** The song map of a steamyscript saved earlier – from its kept sound analysis (never changes what plays). */
async function loadSongMap(c) {
    if (!c?.auto || (c.auto.shape || 'rhythm') !== 'rhythm') return;
    try {
        const r = await invoke('autogen_map', { key: c.info.key, videoPath: c.info.video_path, params: c.auto });
        if (cur !== c || !r) return;
        if (!c.autoNote) c.autoNote = autoNote(r);
        c.autoMap = r.map || null;
        renderSongMap();
        if (c.auto?.engine === 'gen') renderGen(c.auto);   // steamygen: who leads comes with the map
    } catch (_) { /* no map – nothing to show */ }
}
/** Which steamyscript version plays – and, if the toy needs the other one, a button to make it. */
function renderAutoKind() {
    const el = $('#au-kind');
    if (auFlow || otherMaker()) { el.classList.add('hidden'); return; }   // while it's being made, the progress says it all
    const show = !!cur?.autoKind && !!cur.script;
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const want = wantedKind(), have = cur.autoVersions || [];
    const missing = !have.includes(want);
    const chip = k => `<span class="${cur.autoKind === k ? 'on' : have.includes(k) ? 'have' : ''}">${icon(KIND_ICON[k])}${k === 'vibrate' ? 'Vibrator' : 'Stroker'}${have.includes(k) ? '' : ' · not made'}</span>`;
    el.classList.toggle('warn', missing);
    el.classList.toggle('danger', missing && want === 'stroke');   // a vibrator version on a stroker: safety → red
    el.innerHTML = `<div>Playing the version <b>${KIND_FOR[cur.autoKind] || ''}</b>.</div>
        <div class="vers">${chip('vibrate')}${chip('stroke')}</div>`
        + (missing ? `${want === 'stroke' ? '<div class="kw-danger">⚠ Careful: this version was made for a vibrator and can be far too fast and hard on a stroker.</div>' : ''}<div>Your ${want === 'stroke' ? 'stroker' : 'vibrator'} gets its own version – ${want === 'stroke' ? 'one clear stroke per beat' : 'following the sound'}. steamytoy picks it by itself from then on.</div>
        <button class="s-btn s-btn-primary" id="au-make-kind">${icon(KIND_ICON[want])}Make the version ${KIND_FOR[want]}</button>` : '');
    const b = $('#au-make-kind');
    if (b) b.onclick = () => { if (cur && !cur.dirty) autogenFirst(want); else toast('Save or undo your changes first.'); };
}
/** Your own styles: a button each, and – for the one in use – default / share / rename / delete. */
let styleDelArm = -1;
/** The steamyhelper look as a style keeps it: which helpers are on and shown, and everything from its panel
 *  (the place on the video stays per video). */
function helperLook() { return { ...helper(), shown: tmOn }; }
const keepHelper = () => S.style_keep_helper !== false;
/** Same look? (keys sorted; whether it's shown right now doesn't count – M hides it for a moment) */
function sameLook(a, b) {
    const canon = o => o && typeof o === 'object' ? JSON.stringify(Object.keys(o).filter(k => k !== 'shown').sort().map(k => [k, o[k]])) : '';
    return canon(a) === canon(b);
}
/** A style with a steamyhelper look: use that look (styles saved before 0.15.1 have none – the look stays). */
function applyStyleHelper(s) {
    if (!s?.helper || typeof s.helper !== 'object') return;
    const { shown, ...look } = s.helper;
    if (!Array.isArray(look.styles)) look.styles = [HELPER_STYLES.includes(look.style) ? look.style : 'ring'];
    S.helper = { ...HELPER_DEFAULT, ...look }; save();
    if (typeof shown === 'boolean' && shown !== tmOn) toggleMarker(shown);
    renderHelperPanel();
    if (tmOn && !tmRaf && cur) tmRaf = requestAnimationFrame(tmDraw);
}
/** The style these settings came from: the one they match, the one picked last, or the default for new ones. */
function styleBase() {
    const p = cur?.auto; if (!p) return null;
    const m = ownMatch(p); if (m >= 0) return myStyles()[m];
    const b = cur.autoBase && myStyles().find(s => s.name === cur.autoBase);
    return b || defaultStyleFor(p.toy === 'stroke' ? 'stroke' : 'vibrate');
}
/** Changed against that style? Its settings – and the steamyhelper look when styles keep it. */
const styleChanged = s => !sameAuto(cur.auto, styleVer(s, autoKindNow())) || (keepHelper() && !sameLook(helperLook(), s.helper));
/** Save the settings you have now into an existing style (same name, same place in the list). */
function overwriteStyle(s, quiet = false) {
    const i = myStyles().indexOf(s); if (i < 0 || !cur?.auto) return;
    const kind = autoKindNow(), had = !!styleVer(s, kind) && !!(s.versions?.[kind] || s.made_for === kind);
    const n = withVersion(s, kind, styleOf(cur.auto));
    if (keepHelper()) n.helper = helperLook();
    myStyles()[i] = n;
    cur.autoBase = s.name;
    save(); renderAuto();
    if (quiet) return;
    const isDef = Object.values(S.auto_style_default || {}).includes(s.name);
    toast(`${had ? `The ${KIND_WORD[kind]} version of “${s.name}” is saved` : `“${s.name}” now has a ${KIND_WORD[kind]} version`}${keepHelper() ? ' (with the steamyhelper look)' : ''}${isDef ? ' – new steamyscripts start with it' : ''}`, 5000);
}
/** "New steamyscripts for vibrators start with …" and the button that makes these settings the start. */
function renderDefBox() {
    const p = cur?.auto; if (!p) return;
    const kind = autoKindNow(), word = KIND_WORD[kind];
    const base = styleBase(), changed = !!base && styleChanged(base), hasVer = !!base && !!styleVer(base, kind);
    // 3 – keep for other videos: which style, which version, where it stands
    const vk = k => `<span class="vk${k === kind ? ' on' : ''}${base && styleVer(base, k) ? ' have' : ''}">${k === 'vibrate' ? 'Vibrator' : 'Stroker'}</span>`;
    // the box always stays (same place, same height) and just says where it stands – it used to appear and vanish as
    // the settings matched the preset or not; a slider dragged to its end made it come and go and the panel jumped
    const custom = !base && autoStyle(p) === 'custom';
    const builtIn = { gentle: 'Gentle', balanced: 'Balanced', intense: 'Intense', bass: 'Bass hits', voice: 'Voice' }[autoStyle(p)];
    $('#au-ver').innerHTML = (base
        ? (!hasVer ? `<span class="t"><b>${esc(base.name)}</b> has no ${word} version yet</span>` : changed ? `<span class="t">You changed <b>${esc(base.name)}</b> · ${word} version</span>` : `<span class="t"><span class="ok-t">✓</span> <b>${esc(base.name)}</b> is up to date</span>`)
        : custom ? `<span class="t">Your own settings – not saved as a preset</span>` : `<span class="t"><b>${builtIn || 'Built in'}</b> – built in. Change something to make it yours.</span>`)
        + (base ? `<span class="grow"></span>${vk('vibrate')}${vk('stroke')}` : '');
    $('#au-keep').classList.remove('hidden');
    const over = $('#au-style-over');
    over.classList.toggle('hidden', !base);
    if (base) {
        over.disabled = !changed;
        over.textContent = !hasVer ? `Add it` : changed ? `Update it` : `✓ up to date`;
        over.title = changed ? `Save what you have now into the ${word} version of “${base.name}”${keepHelper() ? ' – with the steamyhelper look' : ''}` : '';
        over.onclick = () => overwriteStyle(base);
    }
    $('#au-style-save').classList.toggle('s-btn-primary', !base);
    // the ★ next to the picker: new videos for this toy start with it
    const isDef = !!base && S.auto_style_default?.[kind] === base.name;
    $('#au-star').onclick = e => {
        e.preventDefault(); if (!base) return;
        S.auto_style_default = S.auto_style_default || {};
        if (isDef) { delete S.auto_style_default[kind]; save(); renderAuto(); toast(`New ${word} videos start with Balanced again`); return; }
        if (changed) overwriteStyle(base, true);      // the start gets what you have now
        S.auto_style_default[kind] = base.name; save(); renderAuto();
        toast(`New ${word} videos start with “${base.name}”`, 4000);
    };
    nameBoxLabel();
    if (!$('#styleslib').classList.contains('hidden-x') && $('#styleslib').classList.contains('on')) renderStylesLib();
}
/** The style picker (built-in styles, then yours) and the ★ (new videos for this toy start with it). */
function renderPicker(style) {
    const p = cur?.auto; if (!p) return;
    const kind = autoKindNow(), sel = $('#au-pick'), mine = myStyles(), on = ownMatch(p);
    const BUILT = [['gentle', 'Gentle – soft, every other beat'], ['balanced', 'Balanced – the default'], ['intense', 'Intense – every kick, hard'], ['bass', 'Bass hits – kick & boom only'], ['voice', 'Voice – moans, talking']];
    const base = styleBase();
    const html = BUILT.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')
        + mine.map((s, i) => `<option value="own:${i}">${esc(s.name)}${!styleVer(s, kind) ? (kind === 'stroke' ? ' – ⚠ no stroker version' : ' – stroker version') : ' – yours'}${S.auto_style_default?.[kind] === s.name ? ' ★' : ''}</option>`).join('')
        + (style === 'custom' ? `<option value="custom">${base ? `${esc(base.name)} – changed` : 'Custom – you changed it'}</option>` : '');
    if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; }
    // the style you picked wins over a built-in one with the same settings
    const bi = base ? mine.indexOf(base) : -1;
    sel.value = bi >= 0 && sameAuto(p, styleVer(base, kind)) ? `own:${bi}` : style === 'own' && on >= 0 ? `own:${on}` : style;
    const star = $('#au-star'), isDef = !!base && S.auto_style_default?.[kind] === base.name;
    star.classList.toggle('on', isDef); star.disabled = !base;
    star.textContent = isDef ? `★ start for ${KIND_WORD[kind]}s` : `☆ start for ${KIND_WORD[kind]}s`;
    star.dataset.tip = !base ? 'Save it as a style first. Then new videos can start with it.' : isDef ? `New ${KIND_WORD[kind]} videos start with “${base.name}”. Click: with Balanced again.` : `New ${KIND_WORD[kind]} videos start with “${base.name}”.`;
}
/** The Styles window: every style with its versions, the ★ per toy kind, use · rename · share · delete, new, import. */
let slDelArm = -1, slRename = -1;
function openStylesLib() { slDelArm = -1; slRename = -1; renderStylesLib(); $('#styleslib').classList.add('on'); }
function closeStylesLib() { $('#styleslib').classList.remove('on'); }
function renderStylesLib() {
    const list = myStyles(), kind = cur?.auto ? autoKindNow() : wantedKind(), on = cur?.auto ? ownMatch(cur.auto) : -1;
    const cell = (s, i, k) => {
        if (!styleVer(s, k)) return `<span class="no">—</span>`;
        const def = S.auto_style_default?.[k] === s.name;
        return `✓<button class="star${def ? ' on' : ''}" data-star="${i}" data-k="${k}" data-tip="${def ? `New ${KIND_WORD[k]} videos start with it. Click: with Balanced again.` : `New ${KIND_WORD[k]} videos start with it.`}">★${def ? ' start' : ''}</button>`;
    };
    $('#sl-list').innerHTML = !list.length ? `<div class="sl-empty">No styles yet. Tune a steamyscript the way you like it, then <b>+ New from what you have now</b> – or import one someone shared.</div>`
        : `<div class="sl-row head"><span>Style</span><span>Vibrator</span><span>Stroker</span><span>steamyhelper</span><span></span></div>` + list.map((s, i) => `
        <div class="sl-row${i === on ? ' on' : ''}">
            ${slRename === i ? `<input class="s-input" id="sl-name" maxlength="60" value="${esc(s.name)}">` : `<b title="${esc(s.name)}">${esc(s.name)}</b>`}
            <span>${cell(s, i, 'vibrate')}</span><span>${cell(s, i, 'stroke')}</span>
            <span>${s.helper ? '✓' : '<span class="no">—</span>'}</span>
            <span class="acts">${slRename === i ? `<button data-a="ren-ok" data-i="${i}">OK</button><button data-a="ren-x" data-i="${i}">Cancel</button>`
                : `${cur?.auto ? `<button data-a="use" data-i="${i}">Use</button>` : ''}<button data-a="ren" data-i="${i}">Rename</button><button data-a="share" data-i="${i}">Share…</button><button data-a="del" data-i="${i}" class="danger">${slDelArm === i ? 'Really delete?' : 'Delete'}</button>`}</span>
        </div>`).join('');
    $('#au-keep-helper').classList.toggle('s-on', keepHelper());
    $$('#sl-list [data-star]').forEach(b => b.onclick = () => {
        const s = myStyles()[+b.dataset.star], k = b.dataset.k; if (!s) return;
        S.auto_style_default = S.auto_style_default || {};
        if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k]; else S.auto_style_default[k] = s.name;
        save(); renderStylesLib(); if (cur?.auto) renderAuto();
    });
    $$('#sl-list [data-a]').forEach(b => b.onclick = async () => {
        const i = +b.dataset.i, s = myStyles()[i]; if (!s) return;
        const a = b.dataset.a;
        if (a === 'use') { closeStylesLib(); const chip = document.querySelector(`#au-own [data-own="${i}"]`); if (chip) { setPaneTab('studio', 'feels'); chip.click(); } }
        else if (a === 'ren') { slRename = i; slDelArm = -1; renderStylesLib(); const inp = $('#sl-name'); inp.focus(); inp.select(); inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') b.closest('.sl-row') && doRename(i); else if (e.key === 'Escape') { slRename = -1; renderStylesLib(); } }; }
        else if (a === 'ren-ok') doRename(i);
        else if (a === 'ren-x') { slRename = -1; renderStylesLib(); }
        else if (a === 'share') styleAction('share', i);
        else if (a === 'del') {
            if (slDelArm !== i) { slDelArm = i; renderStylesLib(); setTimeout(() => { if (slDelArm === i) { slDelArm = -1; renderStylesLib(); } }, 3000); return; }
            slDelArm = -1;
            for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k];
            if (cur?.autoBase === s.name) cur.autoBase = null;
            myStyles().splice(i, 1); save(); renderStylesLib(); if (cur?.auto) renderAuto(); toast(`Style “${s.name}” deleted`);
        }
    });
}
function doRename(i) {
    const s = myStyles()[i], inp = $('#sl-name'); if (!s || !inp) return;
    const raw = inp.value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60);
    if (raw) {
        const n = uniqueStyleName(raw, i);
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) S.auto_style_default[k] = n;
        if (cur?.autoBase === s.name) cur.autoBase = n;
        s.name = n; save(); toast(`Renamed to “${n}”`);
    }
    slRename = -1; renderStylesLib(); if (cur?.auto) renderAuto();
}
function useAsDefault() {
    const p = cur?.auto; if (!p) return;
    const kind = p.toy === 'stroke' ? 'stroke' : 'vibrate';
    const base = styleBase();
    if (base) {
        // the style you're in (saved into it first if you changed something) becomes the start
        if (styleChanged(base)) overwriteStyle(base, true);
        S.auto_style_default = S.auto_style_default || {};
        S.auto_style_default[kind] = base.name;
        save(); renderAuto();
        toast(`All new steamyscripts for ${kind === 'stroke' ? 'strokers' : 'vibrators'} start with “${base.name}”`, 5000);
        return;
    }
    // not saved yet: a name, then saved and used in one go
    openNameBox('default', -1, uniqueStyleName(kind === 'stroke' ? 'My stroke style' : 'My style'));
}
function renderOwnStyles() {
    renderDefBox();
    const list = myStyles(), p = cur?.auto, kind = p?.toy === 'stroke' ? 'stroke' : 'vibrate';
    const on = p ? ownMatch(p) : -1;
    const forTxt = s => { const k = styleKinds(s); return (!s.made_for && !s.versions ? 'for both' : k.length === 2 ? 'vibrator + stroker' : k[0] === 'stroke' ? 'for strokers' : 'for vibrators') + (s.helper ? ' · + steamyhelper' : ''); };
    $('#au-own').classList.toggle('hidden', !list.length);
    const warnKind = s => kind === 'stroke' && !styleVer(s, 'stroke');
    $('#au-own').innerHTML = list.map((s, i) => `<button data-own="${i}" class="${i === on ? 'on' : ''}${warnKind(s) ? ' kw' : ''}" ${warnKind(s) ? 'data-tip="Only made for vibrators so far. Click to make the stroker version, or to use this one."' : ''}><b>${esc(s.name)}</b><small>${warnKind(s) ? '⚠ no stroker version · ' : ''}${forTxt(s)}${Object.entries(S.auto_style_default || {}).filter(([, n]) => n === s.name).map(([k]) => ` · ★ default ${k === 'stroke' ? 'stroke' : 'vibe'}`).join('')}</small></button>`).join('');
    $$('#au-own [data-own]').forEach(b => b.onclick = async () => {
        let s = myStyles()[+b.dataset.own]; if (!s || !cur?.auto) return;
        const got = await pickVersion(s, autoKindNow()); if (!got) return;
        s = got.style;
        cur.autoBase = s.name;
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AI_STYLE, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands, edge: !!cur.auto.edge }; autoTune();
        applyStyleHelper(s);
    });
}
async function styleAction(a, i) {
    const s = myStyles()[i]; if (!s) return;
    const kind = cur?.auto?.toy === 'stroke' ? 'stroke' : 'vibrate';
    if (a === 'def') {
        S.auto_style_default = S.auto_style_default || {};
        if (S.auto_style_default[kind] === s.name) delete S.auto_style_default[kind]; else S.auto_style_default[kind] = s.name;
        save(); renderOwnStyles();
        toast(S.auto_style_default[kind] ? `New ${kind === 'stroke' ? 'stroke' : 'vibe'} steamyscripts start with “${s.name}”` : 'New steamyscripts start with Balanced again');
    } else if (a === 'share') {
        try {
            const path = await invoke('style_export', { style: { steamytoy_style: 1, name: s.name, made_for: s.made_for || '', settings: s.settings, ...(s.versions ? { versions: s.versions } : {}), ...(s.helper ? { helper: s.helper } : {}) } });
            if (path) toast(`Saved – give this file to someone: ${path.split(/[\\/]/).pop()}`, 6000);
        } catch (e) { fail(e); }
    } else if (a === 'rename') {
        openNameBox('rename', i, s.name);
    } else if (a === 'del') {
        if (styleDelArm !== i) { styleDelArm = i; renderOwnStyles(); setTimeout(() => { if (styleDelArm === i) { styleDelArm = -1; renderOwnStyles(); } }, 3000); return; }
        styleDelArm = -1;
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k];
        myStyles().splice(i, 1); save(); renderAuto(); toast(`Style “${s.name}” deleted`);
    }
}
let nameMode = null;
function openNameBox(mode, i = -1, value = '') {
    nameMode = { mode, i };
    $('#au-keep')?.classList.remove('hidden');
    $('#au-namebox').classList.remove('hidden');
    const inp = $('#au-name'); inp.value = value;
    nameBoxLabel(); inp.focus(); inp.select();
}
/** Save / Overwrite: a name that's already one of your styles overwrites it. */
function nameBoxLabel() {
    if (!nameMode) return;
    const raw = $('#au-name').value.trim().toLowerCase();
    const taken = nameMode.mode !== 'rename' && raw && myStyles().some(s => s.name.toLowerCase() === raw);
    $('#au-name-ok').textContent = taken ? 'Overwrite' : nameMode.mode === 'rename' ? 'Rename' : 'Save as new preset';
    // … next to it: save into the style you're in instead
    const base = nameMode.mode !== 'rename' && cur?.auto ? styleBase() : null, ob = $('#au-name-over');
    ob.classList.toggle('hidden', !base);
    if (base) {
        ob.textContent = `Save as “${base.name}”`;
        ob.onclick = () => { const mode = nameMode?.mode; closeNameBox(); if (mode === 'default') useAsDefault(); else overwriteStyle(base); };
    }
}
function closeNameBox() { nameMode = null; $('#au-namebox').classList.add('hidden'); }
function uniqueStyleName(name, skip = -1) {
    let n = name, k = 2;
    while (myStyles().some((s, j) => j !== skip && s.name.toLowerCase() === n.toLowerCase())) n = `${name} (${k++})`;
    return n;
}
function commitName() {
    const raw = $('#au-name').value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60);
    if (!raw || !nameMode) { closeNameBox(); return; }
    if (nameMode.mode === 'rename') {
        const s = myStyles()[nameMode.i]; if (!s) { closeNameBox(); return; }
        const n = uniqueStyleName(raw, nameMode.i);
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) S.auto_style_default[k] = n;
        s.name = n; toast(`Renamed to “${n}”`);
    } else if (cur?.auto) {
        // the same name again = update that style
        const same = myStyles().findIndex(s => s.name.toLowerCase() === raw.toLowerCase());
        const kind = autoKindNow();
        const st = same >= 0 ? withVersion(myStyles()[same], kind, styleOf(cur.auto))
            : { steamytoy_style: 1, name: raw, made_for: kind, settings: styleOf(cur.auto), versions: { [kind]: styleOf(cur.auto) } };
        if (keepHelper()) st.helper = helperLook();
        if (same >= 0) myStyles()[same] = st; else myStyles().push(st);
        cur.autoBase = st.name;
        if (nameMode.mode === 'default') {
            const kind = cur.auto.toy === 'stroke' ? 'stroke' : 'vibrate';
            S.auto_style_default = S.auto_style_default || {};
            S.auto_style_default[kind] = st.name;
            toast(`Saved as “${st.name}” – all new steamyscripts for ${kind === 'stroke' ? 'strokers' : 'vibrators'} start with it`, 5000);
        } else {
            toast(same >= 0 ? `Style “${st.name}” updated` : `Saved as style “${st.name}” – use it on any video, or share it`);
        }
    }
    save(); closeNameBox(); renderAuto();
}
/** A style someone shared: from Import style, or a .steamystyle file dropped onto steamytoy. */
async function importStyle(path = null) {
    try {
        const st = await invoke('style_import', { path });
        if (!st) return;
        st.name = uniqueStyleName(st.name);
        myStyles().push(st); save();
        if (cur) cur.autoBase = st.name;
        if (cur?.auto) {
            const got = await pickVersion(st, autoKindNow());
            if (!got) { renderAuto(); toast(`Imported “${st.name}” – it's in your styles, not used for this video`, 5000); return; }
            applyStyleHelper(got.style); cur.autoBase = got.style.name;
            cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AI_STYLE, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands }; autoTune(); toast(`Imported “${st.name}” and used its ${KIND_WORD[autoKindNow()]} version for this video`);
        } else { applyStyleHelper(st); }
        if (!cur?.auto) {
            renderAuto(); toast(`Imported “${st.name}” – it's in your styles (steamyscript panel)`, 5000);
        }
    } catch (e) { fail(e); }
}
/** The little line at the top: the script 10 s before and after the playhead. */
function drawAutoLine() {
    const cv = $('#au-line');
    if (!cv || !cur?.auto || !cv.getClientRects().length) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const pts = cur.script?.points; if (!pts?.length) return;
    const now = ($('#video').currentTime || 0) * 1000, span = 10000;
    const x = t => (t - now + span) / (2 * span) * w, y = v => h - 4 - v / 100 * (h - 8);
    // first point just left of the window
    let i = 0, a = 0, b = pts.length - 1;
    while (a <= b) { const m = (a + b) >> 1; if (pts[m][0] < now - span) { i = m; a = m + 1; } else b = m - 1; }
    g.beginPath();
    for (let k = i, first = true; k < pts.length; k++) {
        const [t, v] = pts[k];
        if (first) { g.moveTo(x(t), y(v)); first = false; } else g.lineTo(x(t), y(v));
        if (t > now + span) break;
    }
    g.strokeStyle = '#ff3df2'; g.lineWidth = 1.5; g.stroke();
}
(function autoLineLoop() {
    if (cur?.auto && document.getElementById('v-fun')?.classList.contains('on')) { drawAutoLine(); songMapPlayhead(); }
    requestAnimationFrame(autoLineLoop);
})();
/** Shows a new steamyscript (from build or tune) in the player. */
/** "130 BPM · drops at 0:30 and 1:44" – or why "On the beat" followed the sound instead. */
const autoNote = r => !r?.note ? '' : (/^No steady beat/.test(r.note) ? `<span class="warn-t">⚠ Warning:</span> ${esc(r.note)}` : `♪ ${esc(r.note)}`);
function applyAuto(r) {
    if (cur) { cur.autoNote = autoNote(r); cur.autoMap = r.map || null; }
    if (cur?.auto && r.map?.recipe && cur.auto.auto_recipe === 'auto') {
        const [id, why] = r.map.recipe;
        Object.assign(cur.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: cur.auto.cut_accent ?? .6 });
        cur.autoWhy = `Picked by itself: ${AP_RECIPES[id]?.name || id} – ${why}.`;
    } else if (cur?.auto?.auto_recipe === 'auto') cur.auto.auto_recipe = '';
    cur.script = { path: cur.autoPath || '', actions: r.actions, duration_ms: r.duration_ms, points: r.points };
    cur.error = null;
    renderScriptInfo(); renderSongMap(); sync();   // the map that came with this script, right away
    if (cur?.auto?.engine === 'gen') renderGen(cur.auto);
}
/** The video's sound analysis kept from an earlier read – no need to read the (maybe huge) video again. */
async function loadKeptSound(c) {
    try {
        const db = await invoke('autogen_cached', { key: c.info.key, videoPath: c.info.video_path });
        if (!Array.isArray(db)) return false;
        if (db.length === BANDS.length) c.bandDb = db;
        if (cur === c) renderAuto();
        return true;
    } catch (_) { return false; }
}
async function readAudio(c) {
    auStatus('Reading the audio… 0 %', 0);
    let env;
    try { env = await decodeEnvelope(c.info.video_path, p => { if (cur === c) auStatus(`Reading the audio… ${Math.round(p * 100)} %`, p); }); }
    catch (e) {
        // 1.2.0: no sound at all – Pro follows the picture alone (user: "this video has no audio track. but why does pro
        // need one can it not only use the video?"); Classic needs the music, so it still says so
        if (String(e?.message || e) !== 'no-audio' || !isPro()) throw e;
        const secs = cur === c && video().duration ? video().duration : (c.script?.duration_ms || 0) / 1000;
        if (!secs) throw e;
        const n = Math.ceil(secs * 100), z = () => new Array(n).fill(0);
        env = { full: z(), low: z(), bands: BANDS.map(z) };
        c.noSound = true;
        toast('This video has no sound – Pro follows the picture alone.');
    }
    // average level per band (dB) for the little spectrum
    c.bandDb = env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); });
    if (cur === c) renderAuto();
    return env;
}
const SPEC_L = Math.log(20), SPEC_R = Math.log(4000);
// The picker shows one column per band. Position 0..1 across it: whole columns per band, log scale inside a
// column – so the pink selection lines up exactly with the bars.
function specPos(hz) {
    const h = clamp(hz, BANDS[0][0], BANDS[BANDS.length - 1][1]);
    const j = Math.max(0, BANDS.findIndex(([a, b]) => h <= b));
    const [a, b] = BANDS[j];
    return (j + Math.log(h / a) / Math.log(b / a)) / BANDS.length;
}
function specHz(f) {
    const x = clamp(f, 0, 1) * BANDS.length, j = Math.min(BANDS.length - 1, Math.floor(x));
    const [a, b] = BANDS[j];
    return a * Math.pow(b / a, x - j);
}
function renderSpectrum() {
    const el = $('#au-spec'), p = cur?.auto;
    if (!p) return;
    const lo = p.freq_lo ?? 30, hi = p.freq_hi ?? 250;
    const used = ([a, b]) => Math.min(Math.log(b), Math.log(hi)) - Math.max(Math.log(a), Math.log(lo)) > 0;
    const at = f => `calc(6px + (100% - 12px) * ${f.toFixed(4)})`;
    const fl = specPos(lo), fh = specPos(hi);
    const sel = `<div class="sel" style="left:${at(fl)};right:calc(6px + (100% - 12px) * ${(1 - fh).toFixed(4)})"></div>`
        + `<b class="hd lo" style="left:${at(fl)}"></b><b class="hd hi" style="left:${at(fh)}"></b>`;
    if (!cur.bandDb) {
        // an older steamyscript: its sound levels aren't saved – they're measured on the first change
        el.innerHTML = BANDS.map(b => `<i class="${used(b) ? 'on' : ''}" style="height:6%"><span>${fmtHz(b[0])}</span></i>`).join('') + sel
            + '<em class="nolv">Sound levels show after your first change</em>';
        return;
    }
    const max = Math.max(...cur.bandDb), floor = max - 40;
    el.innerHTML = BANDS.map((b, j) => {
        const h = Math.max(4, Math.min(100, (cur.bandDb[j] - floor) / 40 * 100));
        return `<i class="${used(b) ? 'on' : ''}" style="height:${h}%"><span>${fmtHz(b[0])}</span></i>`;
    }).join('') + sel;
}
/** (1.4.10) the script that played before making another one – back (true), or there was none */
function putBefore(c) { const b = c.before; c.before = null; if (!b) return false; Object.assign(c, b); return true; }
/** Cancel took effect: back to how the video was – no script, nothing saved */
function makeCancelled(c) {
    setFlow(null); c.makeCancel = false;
    if (!putBefore(c)) { c.auto = null; c.autoPath = null; c.savedAuto = null; }
    stageBusy(null); $('#stage-busy').classList.add('hidden');
    if (cur === c) { renderAuto(); renderScriptInfo?.(); auStatus(''); }
    toast('Stopped – nothing of it was kept.');
}
async function autogenFirst(kind = wantedKind()) {
    const c = cur;
    c.makeCancel = false;
    $('#au-status').classList.remove('hidden');
    // 1.2.0: Pro without its AI (FFmpeg or the models missing) used to make a steamyproscript from the quick look only,
    // without a word – it says so now and opens Pro's window, where the missing files come in one click
    if (isPro() && (!GOBLIN?.ffmpeg || WATCH_NA)) { await proRecheck(); if (cur !== c) return; }   // (1.4.10) here by now?
    if (isPro() && (!GOBLIN?.ffmpeg || WATCH_NA)) {
        auStatus(`<span class="warn-t">⚠ Warning:</span> Pro's AI isn't complete – ${!GOBLIN?.ffmpeg ? 'FFmpeg (it reads the video for the AI)' : 'some AI models'} ${!GOBLIN?.ffmpeg ? 'is' : 'are'} missing. Pro's window gets ${!GOBLIN?.ffmpeg ? 'it' : 'them'} in one click.`);
        openProPop?.();
        return;
    }
    // (1.4.10) making the other maker's script (or the other toy's version): what plays now comes back if it's stopped
    c.before = c.auto ? { auto: c.auto, autoPath: c.autoPath, savedAuto: c.savedAuto, openAuto: c.openAuto, autoKind: c.autoKind } : null;
    c.auto = autoDefaults(kind);
    const ds = defaultStyleFor(kind);
    if (ds) { c.autoBase = ds.name; applyStyleHelper(ds); }
    c.autoPath = null; c.savedAuto = null; c.autoKind = kind;   // a new file for this version
    renderAuto();
    // steamygrind needs the picture before it can build; in Pro a PMV gets it too (the picture decides the strength)
    const look = (actE(c.auto) || (isPro() && !!GOBLIN?.ffmpeg && !WATCH_NA)) && !!c.info?.video_path;
    setFlow(look ? ['read', 'look', 'beat', 'save'] : ['read', 'beat', 'save']);
    video().pause();   // (1.4.6) it plays once the script is ready
    renderScriptInfo();      // (a video with a funscript: "Make a steamyscript too" goes away while it's made)
    // the card opens and comes into view, so the progress can't be missed
    const card = $('#fsec-auto');
    if (card && !card.open) { card._quiet = true; card.open = true; }
    auStatus('Reading the audio… 0 %', 0);
    requestAnimationFrame(() => $('#au-busy').scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    try {
        let r, env = null;
        const kept = await loadKeptSound(c);
        if (kept) setFlow(look ? ['look', 'beat', 'save'] : ['beat', 'save']);
        else { env = await readAudio(c); if (cur !== c) return; }
        if (c.makeCancel) return makeCancelled(c);
        if (look) {
            auStatus('Watching the whole video… 0 %', 0);
            await scanCuts(c, true);
            if (cur !== c) return;
        }
        if (c.makeCancel) return makeCancelled(c);
        auStatus('Building the script…', 1);
        r = kept ? await invoke('autogen_tune', { key: c.info.key, params: c.auto })
                 : await invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path });
        if (cur !== c) return;
        if (r.silent) { setFlow(null); if (!putBefore(c)) c.auto = null; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> This video\'s audio is silent – there\'s nothing to build a script from.'); return; }
        if (!r.actions) { setFlow(null); c.dirty = true; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> No clear beats found. Try a higher sensitivity or more movements.'); return; }
        c.before = null;
        applyAuto(r);
        await autoSave(true);
        setFlow(null);
        if (cur === c) renderAutoKind();
    } catch (e) {
        setFlow(null);
        if (cur !== c) return;
        if (!putBefore(c)) c.auto = null; renderAuto();
        auStatus(`<span class="err-t">●</span> ${String(e?.message || e) === 'no-audio' ? "This video has no audio track steamytoy can read." : esc(e?.message || e)}`);
    }
}
let autoT = null;
// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)
// A steamyscript can carry "handmade" (who wrote it): its points weren't made from its settings. The card says so, and
// anything that would rebuild it from the music asks first; a copy is kept, and Undo puts the hand-made points back.
// ---- 0.28.9: a steamyscript from an older steamytoy says so – and offers to rebuild it (never by itself)
let BEAT_GEN = 1;
function renderOlder(p) {
    let el = $('#au-older');
    if (!el) { el = document.createElement('div'); el.className = 'au-older hidden'; el.id = 'au-older'; $('#au-ctrl')?.prepend(el); }
    const old = !!p && !!cur?.autoPath && !p.handmade && !cur?.savedAuto?.handmade && Math.max(1, p.engine_gen || 0) < BEAT_GEN;
    el.classList.toggle('hidden', !old);
    if (!old) return;
    el.innerHTML = `<span>Made with an older steamytoy – the newest makes better steamyscripts.</span><button class="s-btn" id="au-older-go">Rebuild it</button>`;
    $('#au-older-go').onclick = () => { if (!cur?.auto) return; cur.auto.engine_gen = BEAT_GEN; autoTune(); toast('Rebuilt with the newest steamytoy – Undo brings the old one back', 4000); };
}
function renderHand(p) {
    let el = $('#au-hand');
    if (!el) { el = document.createElement('div'); el.className = 'au-hand hidden'; el.id = 'au-hand'; $('#au-ctrl')?.prepend(el); }
    const who = (cur?.handOk ? '' : (p?.handmade || cur?.savedAuto?.handmade)) || '';
    el.classList.toggle('hidden', !who);
    if (who) el.innerHTML = `<b>✍ Hand-made${who && who !== 'yes' ? ' by ' + esc(who) : ''}</b><span>Written by hand on this song's beat – not from a style. The settings below are only where it started from; changing one rebuilds it from the music (it asks first, and Undo brings this one back).</span>`;
    if (who) { const s = $('#tab-feels-s'); if (s) s.textContent = 'hand-made'; const r = $('#tab-recipe-s'); if (r) r.textContent = 'hand-made'; }
}
let handCb = null;
/** true = wait: a hand-made steamyscript asks first (then runs `go` again, or puts the settings back). */
function handGate(go) {
    if (!(cur?.auto?.handmade || cur?.savedAuto?.handmade) || cur.handOk) return false;
    handCb = go;
    $('#hand-ask').classList.add('on');
    return true;
}
function handAnswer(yes) {
    $('#hand-ask').classList.remove('on');
    const c = cur, go = handCb; handCb = null;
    if (!c?.auto) return;
    if (!yes) { c.auto = { ...(c.handAuto || c.savedAuto || c.auto) }; renderAuto(); toast('Kept the hand-made one'); return; }
    c.handPoints = (c.script?.points || []).map(x => [x[0], x[1]]);
    c.handAuto = { ...(c.savedAuto || c.auto), handmade: c.savedAuto?.handmade || c.auto.handmade };
    c.handOk = true; c.auto.handmade = '';
    if (c.autoPath) invoke('hand_backup', { path: c.autoPath }).then(p => toast(`A copy of the hand-made one is kept: ${p.split(/[\\/]/).pop()}`, 5000)).catch(() => {});
    go?.();
}
async function handUndo() {
    const c = cur;
    if (!c?.handPoints || !c.handAuto || !c.autoPath) return false;
    try {
        await invoke('hand_restore', { path: c.autoPath, points: c.handPoints, params: c.handAuto });
        c.auto = { ...c.handAuto }; c.savedAuto = { ...c.handAuto }; c.openAuto = { ...c.handAuto }; c.dirty = false; c.handOk = false;
        c.script = { ...(c.script || {}), points: c.handPoints.map(x => [x[0], x[1]]) };
        renderAuto(); renderScriptInfo(); sync();
        toast('The hand-made steamyscript is back');
    } catch (e) { fail(e); }
    return true;
}
function autoTune() {
    if (!cur?.auto) return;
    if (handGate(autoTune)) return;
    cur.dirty = !cur.autoPath || !sameAuto(cur.auto, cur.savedAuto) || !!cur.auto.edge !== !!cur.savedAuto?.edge; renderAuto();
    clearTimeout(autoT);
    autoT = setTimeout(async () => {
        const c = cur;
        try {
            let r;
            try { r = await invoke('autogen_tune', { key: c.info.key, params: c.auto }); }
            catch (e) {
                if (String(e) !== 'need-audio') throw e;
                if (await loadKeptSound(c)) {               // read before: the kept analysis, instantly
                    if (cur !== c) return;
                    r = await invoke('autogen_tune', { key: c.info.key, params: c.auto });
                } else {
                    const env = await readAudio(c);         // first time: read the video's sound once
                    if (cur !== c) return;
                    r = await invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path });
                }
            }
            if (cur !== c) return;
            if (!r.actions) { auStatus('<span class="warn-t">⚠ Warning:</span> With these settings no beats are left. Try more sensitivity.'); return; }
            applyAuto(r);
            // no line of its own while tuning (it came and went with every change and moved the sidebar) – the header
            // says saving… / ✓ saved for this video; a warning or an error still shows here
            auStatus('');   // (worked – an older warning no longer applies)
            if (cur.dirty && cur.autoPath) { clearTimeout(autoSaveT); autoSaveT = setTimeout(() => { if (cur === c && c.dirty) autoSave(false, true); }, 1200); }
        } catch (e) { auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`); }
    }, 180);
}
let autoSaveT = null, libReloadT = null;
/** Write this video's steamyscript (first = just made; quiet = saved by itself after a change). */
async function autoSave(first, quiet = false) {
    const c = cur;
    if (!c?.auto) return;
    clearTimeout(autoSaveT);
    try {
        if (!quiet) auStatus(first ? 'Saving the steamyscript…' : 'Saving…', 1);
        const r = await invoke('autogen_save', { key: c.info.key, videoPath: c.info.video_path, name: c.info.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: c.autoPath, videoLen: (cur === c && video().duration) || c.info.duration || null, label: c.autoBase || null });
        c.autoPath = r.path; c.dirty = false; c.info.script_source = 'auto'; c.savedAuto = { ...c.auto };
        const k = c.auto.toy === 'stroke' || c.auto.toy === 'vibrate' ? c.auto.toy : 'any';
        c.autoKind = k; c.autoVersions = [...new Set([...(c.autoVersions || []), k])];
        { const w = c.auto.engine === 'gen' ? 'pro' : 'classic'; c.playing = w; c.alts = ['fun', 'classic', 'pro'].filter(x => x === w || (c.alts || []).includes(x) || (x === 'fun' && c.realPath)); }
        // the one just made plays from now on, also after a restart (1.4.10: this ran before `playing` was set and kept the
        // one before – a Classic steamyscript came back over the new steamyproscript; user: "if you create a classic script
        // first and then a pro script, only the classic get played")
        if (first && (c.realPath || c.alts.length > 1)) { c.choice = c.playing; invoke('script_choice_set', { key: c.info.key, choice: c.playing }).catch(() => {}); }
        if (c.script) c.script.path = r.path;
        if (cur === c) {
            // (the making is over before the redraw – the "Playing the version for …" box stayed hidden and popped up
            // with the next change, pushing everything down: 0.28.19)
            setFlow(null);
            renderAuto(); renderScriptInfo();
            if (quiet) auStatus('');   // (the header already says ✓ saved for this video)
            else auStatus(`<span class="ok-t">●</span> <b class="big">${first ? `✓ ${scriptWord()} ready – it plays now` : '✓ Saved'}</b><span class="cz">${esc(r.path.split(/[\\/]/).pop())}</span> · <span class="cz-f">${esc(r.place)}</span>`);
            if (first) { stageBusy(`✓ ${scriptWord()} ready – it plays now`, true); tabProg('done'); }
            if (first) c.openAuto = { ...c.auto };
        }
        // the library learns about it – not after every little change
        clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, quiet ? 4000 : 0);
    } catch (e) {
        if (String(e) === 'need-audio') { autoTune(); return; }
        setFlow(null);
        auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`);
        renderAuto();
    }
}
// ---- steamybeat's tabs (0.17.0): each sidebar and the steamyhelper panel show one part at a time; the tab you
// picked is remembered per place, and a short summary under each tab says what's set there
const PANE_TABS_DEFAULT = { left: 'video', studio: 'feels', helper: 'show' };
function paneTab(key) { try { return JSON.parse(localStorage.getItem('st-tabs') || '{}')[key] || PANE_TABS_DEFAULT[key]; } catch (_) { return PANE_TABS_DEFAULT[key]; } }
function setPaneTab(key, tab, persist = true) {
    if (key !== 'helper') { openCard(tab); return; }      // the sidebars are cards (0.18.1): open that one
    const bar = document.querySelector(`.ptabs[data-tabs="${key}"]`); if (!bar) return;
    const root = key === 'left' ? bar.closest('.fun-left') : key === 'studio' ? $('#au-ctrl') : $('#tm-menu');
    bar.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    root.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('pane-on', p.dataset.pane === tab));
    if (persist) { try { const st = JSON.parse(localStorage.getItem('st-tabs') || '{}'); st[key] = tab; localStorage.setItem('st-tabs', JSON.stringify(st)); } catch (_) {} }
    // canvases in a part that was hidden draw again once they can be seen
    requestAnimationFrame(() => { drawAutoLine(); renderSpectrum(); });
}
// the sidebars' cards: open from the start, a click on the header folds one (remembered per card)
function cardState() { try { return JSON.parse(localStorage.getItem('st-cards') || '{}'); } catch (_) { return {}; } }
function foldCard(card, folded, persist = true) {
    if (folded && card.closest('#gen-flow')) return;   // steamytoy Pro: steamygen's column keeps everything open
    card.classList.toggle('folded', folded);
    if (persist) { const st = cardState(); st[card.dataset.card] = !folded; try { localStorage.setItem('st-cards', JSON.stringify(st)); } catch (_) {} }
    if (!folded) requestAnimationFrame(() => { drawAutoLine(); renderSpectrum(); });
}
function openCard(key) {
    const card = document.querySelector(`.pcard[data-card="${key}"]`); if (!card) return;
    if (card.classList.contains('folded')) foldCard(card, false);
    card.scrollIntoView({ block: 'nearest' });
}
function bindCards() {
    const st = cardState();
    $$('.pcard').forEach(card => {
        if (!card.closest('#gen-flow') && (st[card.dataset.card] === false || (st[card.dataset.card] === undefined && card.hasAttribute('data-folded')))) card.classList.add('folded');
        card.querySelector('.pcard-h').onclick = () => foldCard(card, !card.classList.contains('folded'));
    });
}
function bindPaneTabs() {
    bindCards();
    $$('.ptabs[data-tabs]').forEach(bar => {
        const key = bar.dataset.tabs;
        bar.querySelectorAll('[data-tab]').forEach(b => b.onclick = e => { e.stopPropagation(); setPaneTab(key, b.dataset.tab); if (key === 'helper') renderHelperPanel(); });
        if (key !== 'helper') setPaneTab(key, paneTab(key), false);
    });
    // the summaries follow whatever the sidebars show (read from them, so they never disagree)
    let tid = 0;
    const mo = new MutationObserver(() => { if (!tid) tid = setTimeout(() => { tid = 0; tabSums(); }, 30); });
    for (const el of [document.querySelector('.fun-left'), $('#fun-studio')]) if (el) mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    tabSums();
}
function tabSums() {
    const txt = sel => ($(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
    const put = (id, v) => { const el = document.getElementById(id); if (el && el.textContent !== v) el.textContent = v; };
    put('tab-video-s', !cur ? '' : cur.auto ? 'steamyscript' : cur.script ? 'funscript' : 'no script');
    const stroke = toyKind() === 'stroke';
    put('tab-feel-s', funPure() ? 'as made' : stroke ? [txt('#ft-lo-v'), txt('#ft-hi-v')].filter(Boolean).join(' – ') : [txt('#ft-str-v'), txt('#ft-curve .on')].filter(Boolean).join(' · ').toLowerCase());
    const off = txt('#off-v');
    put('tab-timing-s', [txt('#tt-v'), off && off !== '0 ms' ? `video ${off}` : ''].filter(Boolean).join(' · '));
    const bpm = /(\d+(?:\s*→\s*\d+)?)\s*BPM/.exec(txt('#au-note'));
    put('tab-heard-s', bpm ? `${bpm[1]} BPM` : '');
    const style = $('#au-own button.on b')?.textContent || $('#au-styles button.on')?.firstChild?.textContent || '';
    put('tab-feels-s', (cur?.auto?.handmade || cur?.savedAuto?.handmade) && !cur?.handOk ? 'hand-made' : style.trim());
    put('tab-moves-s', txt('#au-dens-v').toLowerCase());
    put('tab-listens-s', txt('#au-freq-v'));
}
// the sidebar's foldable sections remember whether they're open
function bindFoldSections() {
    let st = {};
    try { st = JSON.parse(localStorage.getItem('st-fsec') || '{}'); } catch (_) {}
    $$('details.fsec').forEach(d => {
        if (st[d.id] === false) d.open = false;
        d.addEventListener('toggle', () => {
            if (d._quiet) { d._quiet = false; return; }   // opened / closed by steamytoy, not by you: not remembered
            st[d.id] = d.open;
            try { localStorage.setItem('st-fsec', JSON.stringify(st)); } catch (_) {}
            if (d.open) requestAnimationFrame(() => { drawAutoLine(); renderSpectrum(); });
        });
    });
}
/** A video without a steamyscript (yet): the steamyscript section starts closed. Otherwise as you left it. */
function foldAutoFor(c) {
    const d = $('#fsec-auto'); if (!d || d.tagName !== 'DETAILS') return;   // (in the right sidebar it doesn't fold)
    let st = {}; try { st = JSON.parse(localStorage.getItem('st-fsec') || '{}'); } catch (_) {}
    const want = c && !c.auto && !c.script ? false : st['fsec-auto'] !== false;
    if (d.open !== want) { d._quiet = true; d.open = want; }
}
function bindAuto() {
    bindFoldSections();
    const P = () => otherMaker() ? null : cur?.auto;   // (1.4.10: never the other maker's script)
    $$('#au-styles button').forEach(b => b.onclick = () => {
        if (!P() || !AUTO_STYLES[b.dataset.s]) return;
        // (a built-in style carries no AI part – this video's stays)
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AUTO_STYLES[b.dataset.s], gen_balance: cur.auto.gen_balance, beat_ai: cur.auto.beat_ai, beat_lock: cur.auto.beat_lock, toy: cur.auto.toy || '', edge: !!cur.auto.edge }; autoTune();
    });
    $$('#au-pre button').forEach(b => b.onclick = () => { if (!P()) return; P().freq_lo = +b.dataset.lo; P().freq_hi = +b.dataset.hi; autoTune(); });
    $$('#au-shape button').forEach(b => b.onclick = () => { if (!P()) return; P().shape = b.dataset.v; autoTune(); });
    $('#au-dens').addEventListener('input', e => { if (!P()) return; P().density = +e.target.value / 100; autoTune(); });
    $('#au-sens').addEventListener('input', e => { if (!P()) return; P().sensitivity = +e.target.value / 100; autoTune(); });
    $('#au-dyn').addEventListener('input', e => { if (!P()) return; P().evenness = 1 - +e.target.value / 100; autoTune(); });
    $('#au-floor').addEventListener('input', e => { if (!P()) return; P().floor = Math.min(+e.target.value, Math.round(P().depth * 100) - 5) / 100; autoTune(); });
    $('#au-depth').addEventListener('input', e => { if (!P()) return; P().depth = Math.max(+e.target.value, Math.round(P().floor * 100) + 5, 5) / 100; autoTune(); });
    // range track: the handle nearer to the click moves
    $('#au-range').addEventListener('pointerdown', e => {
        if (e.target.tagName === 'INPUT' || !P()) return;
        const r = e.currentTarget.getBoundingClientRect(), v = Math.round((e.clientX - r.left) / r.width * 100), p = P();
        if (Math.abs(v - p.floor * 100) < Math.abs(v - p.depth * 100)) p.floor = Math.min(v, p.depth * 100 - 5) / 100;
        else p.depth = Math.max(v, p.floor * 100 + 5, 5) / 100;
        autoTune();
    });
    // the frequency picker: click a bar · drag across bars · drag a white edge · drag the pink middle
    const spec = $('#au-spec'); let drag = null;
    const fAt = e => { const r = spec.getBoundingClientRect(); return clamp((e.clientX - r.left - 6) / (r.width - 12), 0, 1); };
    const pxPer = () => spec.getBoundingClientRect().width - 12;
    const bandAt = f => Math.min(BANDS.length - 1, Math.floor(f * BANDS.length));
    // what a press at f would do: 'lo' / 'hi' (an edge, 12 px either side), 'move' (inside), 'bands' (outside)
    const zone = f => {
        const p = P(); if (!p) return null;
        const fl = specPos(p.freq_lo ?? 30), fh = specPos(p.freq_hi ?? 250), px = pxPer();
        const dl = Math.abs(f - fl) * px, dh = Math.abs(f - fh) * px;
        if (Math.min(dl, dh) <= 12) return dl <= dh ? 'lo' : 'hi';
        return f > fl && f < fh ? 'move' : 'bands';
    };
    const setFreq = (lo, hi) => {
        const p = P();
        p.freq_lo = Math.round(clamp(lo, 20, 3200)); p.freq_hi = Math.round(clamp(hi, p.freq_lo * 1.25, 4000));
        autoTune();
    };
    const hover = e => {
        const f = fAt(e), z = drag ? drag.kind : zone(f);
        spec.style.cursor = z === 'lo' || z === 'hi' ? 'ew-resize' : z === 'move' ? (drag ? 'grabbing' : 'grab') : 'pointer';
        const j = bandAt(f);
        spec.querySelectorAll('i').forEach((el, k) => el.classList.toggle('hov', (z === 'bands' || drag?.kind === 'bands') && k === j));
        spec.querySelectorAll('.hd').forEach(h => h.classList.toggle('near', !drag && h.classList.contains(z || '-')));
    };
    spec.addEventListener('pointerdown', e => {
        const p = P(); if (!p) return;
        const f = fAt(e), kind = zone(f);
        drag = { kind, f0: f, fl: specPos(p.freq_lo ?? 30), fh: specPos(p.freq_hi ?? 250), j0: bandAt(f) };
        spec.setPointerCapture(e.pointerId);
        spec.classList.toggle('drag-lo', kind === 'lo'); spec.classList.toggle('drag-hi', kind === 'hi');
        if (kind === 'bands') setFreq(BANDS[drag.j0][0], BANDS[drag.j0][1]);
        hover(e);
    });
    spec.addEventListener('pointermove', e => {
        hover(e);
        if (!drag || !P()) return;
        const f = fAt(e), p = P();
        if (drag.kind === 'lo') setFreq(Math.min(specHz(f), (p.freq_hi ?? 250) / 1.25), p.freq_hi ?? 250);
        else if (drag.kind === 'hi') setFreq(p.freq_lo ?? 30, Math.max(specHz(f), (p.freq_lo ?? 30) * 1.25));
        else if (drag.kind === 'move') {
            const w = drag.fh - drag.fl, nl = clamp(drag.fl + f - drag.f0, 0, 1 - w);
            setFreq(specHz(nl), specHz(nl + w));
        } else {
            const j = bandAt(f);
            setFreq(BANDS[Math.min(drag.j0, j)][0], BANDS[Math.max(drag.j0, j)][1]);
        }
    });
    const endDrag = () => { drag = null; spec.classList.remove('drag-lo', 'drag-hi'); };
    spec.addEventListener('pointerup', endDrag);
    spec.addEventListener('pointercancel', endDrag);
    spec.addEventListener('pointerleave', () => { if (!drag) spec.querySelectorAll('i.hov, .hd.near').forEach(x => x.classList.remove('hov', 'near')); });
    // keyboard: ← → shift the range, Shift + ← → widen / narrow it
    spec.addEventListener('keydown', e => {
        const p = P(); if (!p || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const d = (e.key === 'ArrowRight' ? 1 : -1) * 0.02, fl = specPos(p.freq_lo ?? 30), fh = specPos(p.freq_hi ?? 250);
        if (e.shiftKey) setFreq(p.freq_lo ?? 30, specHz(clamp(fh + d, fl + 0.03, 1)));
        else { const w = fh - fl, nl = clamp(fl + d, 0, 1 - w); setFreq(specHz(nl), specHz(nl + w)); }
    });
    // the song map: click a part to jump there
    $('#au-map').onclick = e => {
        const map = cur?.autoMap; if (!map?.sections?.length) return;
        const r = $('#au-map').getBoundingClientRect(), dur = map.sections[map.sections.length - 1][2];
        const t = e.target.dataset?.t != null ? +e.target.dataset.t : (e.clientX - r.left) / r.width * dur;
        const v = $('#video'); if (v && isFinite(t)) { v.currentTime = Math.max(0, t); songMapPlayhead(); }
    };
    $('#au-undo').onclick = async () => { if (!P() || !cur.openAuto) return; if (await handUndo()) return; cur.auto = { ...cur.openAuto }; autoTune(); toast('Back to how this video was when you opened it'); };
    // delete the video's steamyscript (asks first; never for good – Eagle's trash or steamytoy's folder)
    $('#au-del').onclick = () => {
        if (!cur?.autoPath) { toast("This steamyscript isn't saved yet – nothing to delete"); return; }
        askDeleteAuto({ key: cur.info.key, id: cur.info.id, path: cur.autoPath });
    };
    $('#del-no').onclick = () => { $('#del-ask').classList.remove('on'); delTarget = null; };
    $('#del-yes').onclick = async () => {
        $('#del-ask').classList.remove('on');
        const t = delTarget; delTarget = null; if (!t) return;
        try {
            const where = await invoke(t.edited ? 'edit_delete' : 'autogen_delete', { key: t.key, path: t.path });
            toast(where === 'eagle' ? 'Deleted – it’s in Eagle’s trash' : 'Deleted – it’s in steamytoy’s “deleted steamyscripts” folder', 4000);
            // the video is open with this steamyscript: open it again without it
            // (from steamylib's right-click menu: in the background, where it was – the page stays on steamylib)
            const low = t.path.toLowerCase(); if (ed.saveTo?.toLowerCase() === low) ed.saveTo = null;
            if (cur?.info?.id === t.id && [cur.autoPath, cur.realPath].some(p => p?.toLowerCase() === low)) await openVideo({ id: t.id, at: video().currentTime || 0, stay: !$('#v-fun').classList.contains('on') });
            loadLibrary().catch(() => {});
        } catch (e) { fail(e); }
    };
    $('#hand-yes').onclick = () => handAnswer(true);
    $('#hand-no').onclick = () => handAnswer(false);
    $('#au-reset').onclick = () => { if (!P()) return; cur.auto = { ...autoDefaults(cur.auto.toy), engine: cur.auto.engine || '' }; autoTune(); };
    // 1.2.0: "start from scratch again and regenerate it" – the script is made again like the first time, default
    // settings, saved as a new file (the old one is put aside, never deleted for good)
    $('#au-again').onclick = e => {
        const b = e.currentTarget;
        if (!cur?.auto) return;
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Sure? Your changes to it are replaced – click again'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Start over – make it again'; }, 4000); return; }
        b.classList.remove('sure'); b.textContent = 'Start over – make it again';
        const kind = cur.autoKind && cur.autoKind !== 'any' ? cur.autoKind : wantedKind();
        cur.auto = null; renderAuto();
        autogenFirst(kind);
    };
    bindAP(P);
    bindGrind(P);
    $('#au-style-save').onclick = () => { $('#au-keep').classList.remove('hidden'); if (!P()) { toast('Open a video with a steamyscript first'); return; } openNameBox('save', -1, uniqueStyleName(cur.auto.toy === 'stroke' ? 'My stroke style' : 'My style')); };
    $('#au-name-ok').onclick = commitName;
    // the Styles window
    $('#au-lib-open').onclick = openStylesLib;
    $('#sl-close').onclick = closeStylesLib;
    $('#sl-import').onclick = async () => { await importStyle(null); renderStylesLib(); };
    $('#sl-new').onclick = () => {
        if (!P()) { toast('Open a video with a steamyscript first – a new style is made from what you have there'); return; }
        closeStylesLib(); setPaneTab('studio', 'feels');
        openNameBox('save', -1, uniqueStyleName(cur.auto.toy === 'stroke' ? 'My stroke style' : 'My style'));
    };
    $('#styleslib').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeStylesLib(); } });
    $('#styleslib').addEventListener('mousedown', e => { if (e.target === $('#styleslib')) closeStylesLib(); });
    $('#au-name-cancel').onclick = () => { closeNameBox(); renderAuto(); };
    // the picker does what a click on a style button does
    $('#au-pick').addEventListener('change', e => {
        const v = e.target.value;
        if (v.startsWith('own:')) document.querySelector(`#au-own [data-own="${v.slice(4)}"]`)?.click();
        else document.querySelector(`#au-styles [data-s="${v}"]`)?.click();
        setTimeout(renderAuto, 50);      // (cancelled in the warning: the picker shows what's really used)
    });
    $('#au-name').addEventListener('input', nameBoxLabel);
    $('#au-keep-helper').onclick = e => { e.preventDefault(); S.style_keep_helper = !keepHelper(); save(); renderDefBox(); renderStylesLib(); toast(keepHelper() ? 'Styles keep the steamyhelper look from now on' : 'Styles keep only the steamyscript settings from now on'); };
    $('#au-name').addEventListener('keydown', e => { if (e.key === 'Enter') commitName(); else if (e.key === 'Escape') closeNameBox(); e.stopPropagation(); });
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
    requestAnimationFrame(drawHeat);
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
    if (!pts?.length) return out;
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
        const r = await invoke('script_choose', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null, choice, kind: wantedKind() });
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
    $('#fun-toy-how').textContent = kind === 'stroke' ? 'follows the strokes' : kind === 'vibrate' ? "follows the script's speed" : '';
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
    $('#ft-hold-f').classList.toggle('hidden', p.skip_holds === false);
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
const engineParams = () => funPure() ? { ...cur.settings, ...NEUTRAL_FEEL } : cur.settings;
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
    invoke('player_sync', { playing, ms: v.currentTime * 1000, rate: v.playbackRate, loopMs: v.loop && isFinite(v.duration) ? v.duration * 1000 : 0 });
}
function bindPlayer() {
    const v = video();
    ['play', 'playing', 'pause', 'seeked', 'ratechange', 'ended', 'waiting'].forEach(ev => v.addEventListener(ev, sync));
    v.addEventListener('play', () => { $('#pl-play').innerHTML = icon('i-pause'); clearInterval(syncIv); syncIv = setInterval(sync, 1000); });
    // a video with a script drives the toy – sound mode (steamyvibe) stops, so it can't get in between
    v.addEventListener('play', () => { if (audioOn && cur?.script) { invoke('audio_stop'); toast('Sound mode is off – the script drives the toy now'); } });
    v.addEventListener('pause', () => { $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); });
    v.addEventListener('ended', () => { $('#pl-play').innerHTML = icon('i-play'); clearInterval(syncIv); if (!v.loop && queue.length) setTimeout(playNextInQueue, 600); });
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
                try { v.currentTime = Math.min(at, Math.max(0, (v.duration || at) - 0.1)); } catch (_) {}
                if (wasPlaying) v.play().catch(() => {});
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
    v.addEventListener('timeupdate', () => {
        if (loopB != null && v.currentTime >= loopB) v.currentTime = loopA;
    });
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
    $('#pl-repeat').onclick = toggleRepeat;
    $$('#sc-choice [data-c]').forEach(b => b.onclick = () => chooseScript(b.dataset.c));
    bindLq();
    $('#pl-next').onclick = e => jumpPart(e.shiftKey ? -1 : 1);
    $('#stage-skip-go').onclick = skipGapNow;
    $('#stage-skip-no').onclick = () => { if (gapSkip) gapDismissed = gapSkip.prev; gapSkip = null; $('#stage-skip').classList.add('hidden'); };
    $('#au-edge').onclick = e => { e.preventDefault(); if (!cur?.auto) return; cur.auto = { ...cur.auto, edge: !cur.auto.edge }; autoTune(); };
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
    $('#timeline').addEventListener('click', e => {
        if (!v.duration) return;
        const r = e.currentTarget.getBoundingClientRect();
        v.currentTime = clamp((e.clientX - r.left) / r.width, 0, 1) * v.duration;
    });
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
function togglePlay() { const v = video(); if (!v.src || (v.paused && playNo())) return; v.paused || v.ended ? v.play() : v.pause(); }
function seekBy(s) { const v = video(); if (v.duration) v.currentTime = clamp(v.currentTime + s, 0, v.duration); }
/** Back to the very beginning of the video (button and Home key) – keeps playing if it was playing. */
function toStart() { const v = video(); if (!v.duration) return; v.currentTime = 0; msg('Back to the start'); }
// Loop the whole video (remembered); the A–B loop repeats one part and wins while it is set
function applyRepeat() {
    const on = !!S.playback.loop_video;
    video().loop = on; sync();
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
    const c = t.beside && el.closest('.tm-menu, .fun-studio, .fun-left, .k4-col, .ed-panel, .panel')?.getBoundingClientRect();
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
    if ((el.id === 'pl-mark' && !$('#tm-menu')?.classList.contains('hidden')) || el.closest('#sv-menu:not(.hidden), #pb-menu:not(.hidden)') || el.classList.contains('pb-more') && el.classList.contains('open') || (el.id === 'sv-layers-b' && !$('#sv-menu')?.classList.contains('hidden'))) return;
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
    $('#done').style.width = d ? (v.currentTime / d * 100) + '%' : '0';
    if (S?.playback.show_script) drawScriptView();
    genBadge();
    gapSkipTick();
}
// ------------------------------------------------------------------ steamylib's queue (1.3.25)
// (user: "Can we have a similiar thing like the left sidebar in steamy4k but for steamylib? So i can just drag clips in and
// let them generate while i sleep") – replaces the old "Make steamyscripts" box. A column on steamylib's right: drag tiles
// (or files from Explorer) in, pick what to make (vibrator / stroker, Classic / Pro), start. One video after the other in
// the background – the same making as steamygen's (scanCuts runs with c.bg: no video has to be open), the PC stays awake,
// optionally Windows shuts down at the end. Versions a video has already are skipped.
const batchTargets = () => libFiltered().filter(r => !r.script_path);
let lqQ = (() => { try { return JSON.parse(localStorage.getItem('st-lq') || '[]'); } catch (_) { return []; } })();
lqQ.forEach(q => { if (q.state === 'running') q.state = 'waiting'; q.pct = 0; q.step = ''; });
let lqSet = (() => { try { return JSON.parse(localStorage.getItem('st-lq-set') || 'null'); } catch (_) { return null; } })();
let lqRun = false, lqStopping = false, lqCur = null, lqTickT = 0;
const lqSave = () => { try { localStorage.setItem('st-lq', JSON.stringify(lqQ.map(q => ({ ...q, pct: 0, step: '', wait: '' })))); localStorage.setItem('st-lq-set', JSON.stringify(lqSet)); } catch (_) {} };
const lqOpen = () => $('#v-lib')?.classList.contains('lq-open');
const lqProOk = () => proOk() && !proHidden();
const LQ_WORD = { vibrate: 'vibe', stroke: 'stroke', 'vibrate+pro': 'pro vibe', 'stroke+pro': 'pro stroke' };
/** seconds of making per second of video (measured here, per Classic / Pro) – the time guess learns */
const lqRate = () => { try { return { classic: .03, pro: .6, ...JSON.parse(localStorage.getItem('st-lq-rate') || '{}') }; } catch (_) { return { classic: .03, pro: .6 }; } };
function lqJobs(q) {
    const eng = lqSet.eng.filter(e => e !== 'pro' || lqProOk()), out = [];
    for (const k of lqSet.kinds) for (const e of eng) { const s = k + (e === 'pro' ? '+pro' : ''); if (!(q.slots || []).includes(s)) out.push([k, e === 'pro', s]); }
    return out;
}
const lqSecs = q => lqJobs(q).reduce((a, [, pro]) => a + (q.dur || 0) * lqRate()[pro ? 'pro' : 'classic'], 0);
const lqFromSettings = () => ({ kinds: [...ssKinds()], eng: S.library.make_engines?.length ? [...S.library.make_engines] : [isPro() ? 'pro' : 'classic'] });
function lqToggle(on = !lqOpen()) {
    if (!lqSet) lqSet = lqFromSettings();
    $('#v-lib').classList.toggle('lq-open', on);
    $('#lib-batch').classList.toggle('on', on);
    if (on) lqRender();
}
/** a video into the queue: a steamylib row or a path (Explorer) – its versions are asked for */
async function lqAdd(src, quiet = false) {
    const path = src.video_path || src;
    if (!path || !isVideo(path)) return false;
    if (lqQ.some(q => q.path === path && (q.state === 'waiting' || q.state === 'running'))) return false;
    const q = { path, key: src.key || '', id: src.id ?? null, name: src.name || path.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), dur: src.duration || 0, slots: [], state: 'waiting', made: [], why: '' };
    lqQ.push(q); lqRender();
    try {
        const r = await invoke('queue_resolve', { path });
        Object.assign(q, { key: r.info.key, id: r.info.id ?? q.id, name: r.info.name || q.name, slots: r.slots || [] });
        if (!q.dur) q.dur = await lqDur(path);
    } catch (e) { q.state = 'error'; q.why = String(e?.message || e); }
    lqSave(); lqRender();
    if (!quiet) toast(`In the queue: ${czName(q.name)}`);
    return true;
}
function lqDur(path) {
    return new Promise(res => {
        const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
        const done = d => { v.removeAttribute('src'); v.load(); res(d || 0); };
        v.onloadedmetadata = () => done(isFinite(v.duration) ? v.duration : 0); v.onerror = () => done(0); setTimeout(() => done(0), 8000);
        v.src = fileSrc(path);
    });
}
async function lqAddMany(list) {
    let n = 0; for (const x of list) if (await lqAdd(x, true)) n++;
    toast(n ? `${n} video${n === 1 ? '' : 's'} in the queue` : 'Those are in the queue already');
}
function lqRender() {
    if (!lqSet) lqSet = lqFromSettings();
    playLock();   // (the queue may be on the open video)
    const badge = $('#lib-batch-n'), waiting = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').length;
    if (badge) { badge.textContent = waiting || ''; badge.classList.toggle('hidden', !waiting); }
    lqTab();
    const list = $('#lq-list'); if (!list || !lqOpen()) return;
    $('#lq-n').textContent = lqQ.length ? `${lqQ.length} video${lqQ.length > 1 ? 's' : ''}` : '';
    $$('#lq-kinds [data-lk]').forEach(l => l.classList.toggle('s-on', lqSet.kinds.includes(l.dataset.lk)));
    $$('#lq-eng [data-le]').forEach(l => { l.classList.toggle('s-on', lqSet.eng.includes(l.dataset.le)); l.classList.toggle('hidden', l.dataset.le === 'pro' && !lqProOk()); });
    const st = k => esc(defaultStyleFor(k)?.name || 'Balanced');
    $('#lq-hint').innerHTML = (lqSet.eng.includes('pro') && lqProOk() ? '<b>steamyproscripts</b>: the AI watches each whole video – about as long as the video. Made for overnight. ' : '')
        + `Start style: ${lqSet.kinds.map(k => `${KIND_WORD[k]}s <b>${st(k)}</b>`).join(' · ') || '–'}. A version a video has already is skipped.`;
    const cens = S.censor?.on && S.censor?.names !== false;
    list.innerHTML = lqQ.map((q, i) => {
        const jobs = lqJobs(q), nm = cens ? `video ${i + 1}` : q.name;
        const stx = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="op" data-op="${i}">▶ Open</button></span>`
            : q.state === 'running' ? `<span class="st run">${q.wait ? 'waiting' : Math.round(q.pct || 0) + ' %'}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>`
            : `<span class="st">waiting${lqSecs(q) > 20 ? `<br>~${k4Dur(lqSecs(q))}` : ''}</span>`;
        const meta = q.state === 'running' ? `<b>${esc(q.wait || q.step || '…')}</b>`
            : q.state === 'done' ? `<span class="ok">made: ${q.made.map(s => LQ_WORD[s] || s).join(' · ') || '–'}</span>${q.why ? ` · <span class="w">${esc(q.why)}</span>` : ''}`
            : q.state === 'skip' || q.state === 'error' ? `<span class="w">${esc(q.why || '')}</span>`
            : `${q.dur ? fmt(q.dur) + ' · ' : ''}${jobs.length ? 'makes ' + jobs.map(j => LQ_WORD[j[2]]).join(' · ') : '<span class="w">has these versions already</span>'}`;
        const x = q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : '';
        return `<div class="k4-r${q.wait ? ' wait-x' : ''}" data-i="${i}"><span class="nm">${esc(nm)}</span>${stx.replace(/<\/span>$/, x + '</span>')}<span class="mt">${meta}</span>${q.state === 'running' ? `<span class="bar"><i style="width:${Math.round(q.pct || 0)}%"></i></span>` : ''}</div>`;
    }).join('');
    $$('#lq-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); lqQ.splice(+b.dataset.x, 1); lqSave(); lqRender(); });
    $$('#lq-list [data-op]').forEach(b => b.onclick = e => { e.stopPropagation(); const q = lqQ[+b.dataset.op]; openVideo(q.id != null ? { id: q.id } : { path: q.path }); });
    const n = batchTargets().filter(r => !lqQ.some(q => q.path === r.video_path && q.state === 'waiting')).length;
    $('#lq-view').textContent = n ? `+ This view's ${n} video${n === 1 ? '' : 's'} without a script` : '';
    const left = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + lqSecs(q) * (q.state === 'running' ? 1 - (q.pct || 0) / 100 : 1), 0);
    $('#lq-tot').innerHTML = left > 20 ? `All together <b>~${k4Dur(left)}</b>` : waiting ? `${waiting} waiting` : lqQ.length ? 'Nothing waiting' : '';
    $('#lq-clear').disabled = !lqQ.some(q => q.state === 'done' || q.state === 'skip' || q.state === 'error');
    $('#lq-go').disabled = lqRun || !lqQ.some(q => q.state === 'waiting') || !lqSet.kinds.length || !lqSet.eng.filter(e => e !== 'pro' || lqProOk()).length;
    $('#lq-go').textContent = lqRun ? (lqStopping ? 'Stopping…' : '● Running…') : '▶ Start the queue';
    $('#lq-stop').disabled = !lqRun;
    $('.lq-awake')?.classList.toggle('on', lqRun);
}
function lqTab() {
    const el = $('#tab-lib-prog'); if (!el) return;
    const all = lqQ.filter(q => q.state !== 'skip' && q.state !== 'error'), done = all.filter(q => q.state === 'done').length;
    el.classList.toggle('hidden', !lqRun); el.textContent = lqRun ? `${done}/${all.length}` : '';
    const tab = $('.tab[data-view="lib"]'), run = all.find(q => q.state === 'running');
    if (tab) { tab.classList.toggle('making', lqRun); tab.style.setProperty('--p', all.length ? (done + (run?.pct || 0) / 100) / all.length : 0); }
}
function lqTick() {
    const c = lqCur, q = lqQ.find(x => x.state === 'running');
    if (c && q && c.lqStep === 'look') {
        const sp = c.scanPct ?? 0, ap = c.watchPct ?? (c.pro ? 0 : 100);
        q.pct = c.lqBase + Math.min(sp, ap, 99) * c.lqSpan / 100;
        q.step = `${c.lqWhat}: the AI is watching… ${Math.min(sp, ap, 99)} %`;
    }
    lqRender();
}
const lqSleep = ms => new Promise(r => setTimeout(r, ms));
async function lqStart() {
    if (lqRun) return;
    lqRun = true; lqStopping = false; lqSave(); lqRender();
    invoke('keep_awake', { on: true }).catch(() => {});
    lqTickT = setInterval(lqTick, 1000);
    try {
        while (!lqStopping) {
            const q = lqQ.find(x => x.state === 'waiting'); if (!q) break;
            q.state = 'running'; q.pct = 0; q.made = q.made || []; q.why = '';
            // steamygen is making a script by hand, or steamytoy is minimised (its picture pass doesn't run then): wait
            while ((auFlow || document.hidden) && !lqStopping) { q.wait = auFlow ? 'waits – steamygen is making a script' : 'waits – steamytoy is minimised, bring it back'; lqRender(); await lqSleep(1000); }
            q.wait = '';
            if (lqStopping) { q.state = 'waiting'; break; }
            const t0 = Date.now();
            let r;
            try { r = await lqItem(q); } catch (e) { q.state = 'error'; q.why = String(e?.message || e) === 'no-audio' ? 'No sound steamytoy can read' : String(e?.message || e); }
            if (r === 'again' || (lqStopping && q.state === 'running')) { q.state = 'waiting'; q.pct = 0; }
            else if (q.state === 'running') {
                q.state = q.made.length ? 'done' : 'skip';
                if (q.made.length && q.dur > 20) {   // the time guess learns
                    const rate = lqRate(), k = q.made.some(s => s.endsWith('+pro')) ? 'pro' : 'classic';
                    rate[k] = rate[k] * .6 + (Date.now() - t0) / 1000 / q.dur / q.made.length * .4;
                    try { localStorage.setItem('st-lq-rate', JSON.stringify(rate)); } catch (_) {}
                }
            }
            lqCur = null; lqSave(); lqRender();
            if (q.made.length) { clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, 1500); }
        }
    } finally {
        clearInterval(lqTickT);
        invoke('keep_awake', { on: false }).catch(() => {});
        const all = !lqStopping && !lqQ.some(q => q.state === 'waiting');
        const made = lqQ.reduce((a, q) => a + (q.state === 'done' ? q.made.length : 0), 0);
        lqRun = false; lqStopping = false; lqCur = null; lqSave(); lqRender();
        loadLibrary();
        if (all) toast(`The steamyscript queue is done – ${made} made`, 8000);
        if (all && made && $('#lq-shut').classList.contains('s-on')) {
            invoke('upscale_shutdown', { cancel: false, what: 'steamylib' }).catch(fail);
            toast('The queue is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
        }
    }
}
function lqStop() {
    if (!lqRun) return;
    lqStopping = true;
    if (lqCur) { lqCur.makeCancel = true; if (lqCur.pro) invoke('pro_cancel').catch(() => {}); }
    lqRender();
}
/** one video: every version that's picked and not there yet – the same steps as steamygen's "Make a steamyscript" */
async function lqItem(q) {
    const jobs = lqJobs(q);
    if (!jobs.length) { q.why = 'Has these versions already'; return; }
    if (jobs.some(j => j[1]) && (!GOBLIN?.ffmpeg || WATCH_NA)) throw new Error("Pro's AI isn't complete – steamygen → Pro gets the missing files");
    const info = { id: q.id, key: q.key, name: q.name, video_path: q.path, duration: q.dur || 0 };
    await invoke('allow_file', { path: q.path }).catch(() => {});
    const skipped = [];
    for (let j = 0; j < jobs.length; j++) {
        const [kind, pro, slot] = jobs[j], what = LQ_WORD[slot], base = j / jobs.length * 100, span = 100 / jobs.length;
        if (lqStopping) return;
        const c = { bg: true, pro, info, makeCancel: false, lqBase: base, lqSpan: span, lqWhat: what };
        lqCur = c;
        c.auto = autoDefaultsFor(kind, pro, info);
        q.step = `${what}: reading the sound…`; q.pct = base; lqRender();
        const kept = await loadKeptSound(c);
        let env = null;
        if (!kept) {
            const un = await listen('sound-progress', p => { q.pct = base + p * span * (pro ? .1 : .8); q.step = `${what}: reading the sound… ${Math.round(p * 100)} %`; });
            try { env = await invoke('read_sound', { path: q.path }); }
            catch (e) {
                const m = String(e?.message || e);
                if (m === 'no-audio' && pro && q.dur) { const n = Math.ceil(q.dur * 100), z = () => new Array(n).fill(0); env = { full: z(), low: z(), bands: BANDS.map(z) }; }
                else if (/^unsupported/.test(m)) { env = await decodeInWindow(q.path, () => {}); }
                else throw e;
            } finally { un?.(); }
            c.bandDb = env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); });
        }
        if (c.makeCancel) return;
        if (pro) {
            c.lqStep = 'look'; q.step = `${what}: the AI is watching…`;
            const hid = () => { if (document.hidden) c.hid = true; };
            document.addEventListener('visibilitychange', hid);
            try { await scanCuts(c, true); } finally { document.removeEventListener('visibilitychange', hid); }
            c.lqStep = '';
            if (c.makeCancel) return;
            if (c.hid) { q.why = ''; return 'again'; }   // minimised meanwhile: the picture pass didn't run – this video again
        }
        q.step = `${what}: building the script…`; q.pct = base + span * .92; lqRender();
        const r = kept ? await invoke('autogen_tune', { key: q.key, params: c.auto })
                       : await invoke('autogen_build', { key: q.key, env, params: c.auto, videoPath: q.path });
        if (r.silent) { skipped.push(`${what}: the sound is silent`); continue; }
        if (!r.actions) { skipped.push(`${what}: no clear beats`); continue; }
        // what steamygen's applyAuto does with the settings: a recipe picked by itself goes into them
        if (r.map?.recipe && c.auto.auto_recipe === 'auto') { const [id] = r.map.recipe; Object.assign(c.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: c.auto.cut_accent ?? .6 }); }
        else if (c.auto.auto_recipe === 'auto') c.auto.auto_recipe = '';
        q.step = `${what}: saving…`;
        await invoke('autogen_save', { key: q.key, videoPath: q.path, name: q.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: null, videoLen: q.dur || null, label: defaultStyleFor(kind)?.name || null });
        q.made.push(slot); q.slots = [...new Set([...(q.slots || []), slot])];
        q.pct = base + span;
    }
    q.why = skipped.join(' · ');
}
function bindLq() {
    $('#lib-batch').onclick = () => lqToggle();
    $('#lq-x').onclick = () => lqToggle(false);
    $$('#lq-kinds [data-lk]').forEach(l => l.onclick = e => { e.preventDefault(); const k = l.dataset.lk; lqSet.kinds = lqSet.kinds.includes(k) ? lqSet.kinds.filter(x => x !== k) : [...lqSet.kinds, k]; if (lqSet.kinds.length) { S.library.make_kinds = [...lqSet.kinds]; save(); } lqSave(); lqRender(); });
    $$('#lq-eng [data-le]').forEach(l => l.onclick = e => { e.preventDefault(); const k = l.dataset.le; lqSet.eng = lqSet.eng.includes(k) ? lqSet.eng.filter(x => x !== k) : [...lqSet.eng, k]; if (lqSet.eng.length) { S.library.make_engines = [...lqSet.eng]; save(); } lqSave(); lqRender(); });
    $('#lq-view').onclick = () => lqAddMany(batchTargets());
    $('#lq-clear').onclick = () => { lqQ = lqQ.filter(q => q.state === 'waiting' || q.state === 'running'); lqSave(); lqRender(); };
    $('#lq-go').onclick = lqStart;
    $('#lq-stop').onclick = lqStop;
    $('#lq-shut').onclick = e => { e.preventDefault(); const on = !e.currentTarget.classList.contains('s-on'); e.currentTarget.classList.toggle('s-on', on); if (!on) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    lqRender();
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
    if (next == null || gapLen < min || next - ms < 4000 || prev === gapDismissed) { box.classList.add('hidden'); gapSkip = null; return; }
    if (!gapSkip || gapSkip.prev !== prev) gapSkip = { prev, next, at: Date.now() + 3000 };
    const left = Math.ceil((gapSkip.at - Date.now()) / 1000);
    box.classList.remove('hidden');
    $('#stage-skip-t').textContent = `Nothing happens for ${Math.round((next - ms) / 1000)} s – skipping in ${Math.max(0, left)}…`;
    if (Date.now() >= gapSkip.at) skipGapNow();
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
// Vibrators: what the toy really does along the script – the same steps as tick_script_vibe in engine.rs
// ------------------------------------------------------------------ steamyhelper (on-screen dots that move like the toy)
// Stroker: a line you place over the spot on screen – its round ends are the bottom (white) and the top (pink) of the
// stroke; a circle or dot travels along it with the script (range and invert included), a glow sits at the white end
// and changes colour and shape. Vibrator: it sits at the white end and pulses with the strength. The look is set in
// the steamyhelper panel (saved in the settings, so it's in the backup); the placement is kept per video, relative
// to the picture (so it stays put in fullscreen).
const TM_DEFAULT = { ax: .5, ay: .78, bx: .5, by: .32, r: .055 };
const HELPER_DEFAULT = { style: 'ring', low: '#7b2cff', high: '#ff3df2', follow: true, size: 1, opacity: .9, thick: 3,
    soft: .5, stretch: 1, trail: 'off', flashMode: 'ring', line: true, handles: 'hover', blend: 'screen', edgeFlash: true,
    pulse: 1, boost: 1, outline: 'none', spot: 0, edge: 0, beatLayout: 'rail', beatGlow: 0, beatParts: true,
    glitch: .6, glitchStyle: 'lens', edges: .8 };
const HELPER_STYLES = ['ring', 'glow', 'dot', 'edge', 'glitch', 'beat'];
const POINT_HELPERS = ['ring', 'glow', 'dot'];   // the ones that sit on a spot you place (line, handles)
let tmOn = localStorage.getItem('st-tmark-on') === '1', tmRaf = 0, tmPrevHeat = 0, tmHist = [];
function helper() {
    const saved = S?.helper && typeof S.helper === 'object' ? S.helper : {};
    const h = { ...HELPER_DEFAULT, ...saved };
    if (!HELPER_STYLES.includes(h.style)) h.style = 'ring';
    // which helpers are on – several at once (before 0.16.0 there was one: `style`)
    const list = Array.isArray(saved.styles) ? saved.styles.filter(s => HELPER_STYLES.includes(s)) : [];
    h.styles = list.length ? [...new Set(list)] : [h.style];
    h.style = h.styles[0];
    if (saved.flashMode === undefined && saved.flash === false) h.flashMode = 'off';   // 0.12.0 had an on/off switch
    return h;
}
function setHelper(k, v) { S.helper = { ...helper(), [k]: v }; save(); renderHelperPanel(); if (cur?.auto) renderDefBox(); }
/** A helper's own colours: spot (Circle / Glow / Dot), edge or beat. Looks saved before 0.17.1 had one pair for all. */
function hcol(H, g) {
    const c = H.cols?.[g] || {};
    return { low: c.low || H.low, high: c.high || H.high, follow: c.follow ?? H.follow };
}
function setHelperCol(g, k, v) {
    const H = helper(), cols = { ...(H.cols || {}) };
    cols[g] = { ...hcol(H, g), ...(cols[g] || {}), [k]: v };
    setHelper('cols', cols);
}
const hexRgb = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0xff3df2; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixRgb = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * clamp(t, 0, 1)));
const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${(+a).toFixed(2)})`;
function tmStore() { try { return JSON.parse(localStorage.getItem('st-tmark') || '{}'); } catch (_) { return {}; } }
function tmPlace() { const st = tmStore(); return { ...TM_DEFAULT, ...(st._last || {}), ...(cur?.info?.key && st[cur.info.key] || {}) }; }
function tmSave(pl) {
    const st = tmStore(); st._last = pl; if (cur?.info?.key) st[cur.info.key] = pl;
    const keys = Object.keys(st).filter(k => k !== '_last'); if (keys.length > 300) delete st[keys[0]];   // keep it small
    try { localStorage.setItem('st-tmark', JSON.stringify(st)); } catch (_) {}
}
/** Where the picture really is inside the stage (letterboxed by object-fit: contain). */
function tmRect() {
    const v = video(), s = $('#stage').getBoundingClientRect();
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = Math.min(s.width / vw, s.height / vh);
    const w = vw * k, h = vh * k;
    return { x: (s.width - w) / 2, y: (s.height - h) / 2, w, h, left: s.left, top: s.top };
}
function scriptPos(pts, t) {   // 0..1 at time t (ms), linear between points
    if (!pts?.length) return 0;
    if (t <= pts[0][0]) return pts[0][1] / 100;
    let a = 0, b = pts.length - 1;
    if (t >= pts[b][0]) return pts[b][1] / 100;
    while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][0] <= t) a = m; else b = m; }
    const [t0, p0] = pts[a], [t1, p1] = pts[b];
    return (p0 + (p1 - p0) * (t - t0) / Math.max(1, t1 - t0)) / 100;
}
function tmDraw() {
    tmRaf = 0;
    const box = $('#tmark'), v = video();
    const show = tmOn && !!cur && !v.classList.contains('hidden');
    box.classList.toggle('hidden', !show);
    $('#tm-fx').classList.toggle('hidden', !show);
    if (!show) { glitchReset(); return; }
    const H = helper(), on = s => H.styles.includes(s), pointOn = POINT_HELPERS.some(on);
    const pl = tmPlace(), R = tmRect(), kind = toyKind() || (cur.autoKind === 'vibrate' ? 'vibrate' : 'stroke');
    const A = [R.x + pl.ax * R.w, R.y + pl.ay * R.h], B = [R.x + pl.bx * R.w, R.y + pl.by * R.h];
    const rad = Math.max(6, pl.r * R.h * H.size), pts = cur.script?.points;
    const ts = v.currentTime * 1000 - (cur.settings?.offset_ms || 0);
    for (const st of HELPER_STYLES) box.classList.toggle('s-' + st, on(st));
    box.classList.toggle('nopoint', !pointOn);
    box.classList.toggle('vibe', kind === 'vibrate');
    box.classList.toggle('noline', !H.line);
    box.classList.toggle('h-always', H.handles === 'always'); box.classList.toggle('h-hidden', H.handles === 'hidden');
    box.style.mixBlendMode = H.blend === 'normal' ? 'normal' : H.blend === 'bright' ? 'plus-lighter' : 'screen';
    box.style.opacity = H.opacity;
    box.classList.toggle('o-dark', H.outline === 'dark'); box.classList.toggle('o-light', H.outline === 'light');
    const boost = clamp(H.boost, .5, 3), pulse = clamp(H.pulse, 0, 3);
    // heat 0..1: a vibrator's strength, or how deep a stroke is (towards the white handle)
    let c = A, scale = 1, alpha = 1, heat = 0;
    if (pts?.length) {
        if (kind === 'vibrate') {
            const lv = vibeLevels(pts, ts, ts, 1); const level = lv.length ? lv[lv.length - 1][1] : 0;   // [time, level] pairs
            scale = 1 + .9 * pulse * level; alpha = .4 + .6 * level; heat = level;
        } else {
            const p = cur.settings || {}, t = tset();
            let pos = scriptPos(pts, ts); if (p.invert) pos = 1 - pos;
            const lo = (p.stroke_min ?? t.stroke_min ?? 0) / 100, hi = (p.stroke_max ?? t.stroke_max ?? 100) / 100;
            const f = lo + (hi - lo) * pos;
            c = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
            heat = 1 - f;
            scale = 1 + .4 * pulse * heat;   // a stroker's circle / dot grows towards the bottom of the stroke
        }
    }
    const sc = hcol(H, 'spot'), bc = hcol(H, 'beat'), ec = hcol(H, 'edge');
    const low = hexRgb(sc.low), high = hexRgb(sc.high);
    const col = sc.follow ? mixRgb(low, high, heat) : high;
    if (on('ring')) {
        const ring = $('#tm-ring');
        ring.style.width = ring.style.height = `${rad * 2}px`;
        ring.style.borderWidth = `${clamp(H.thick, 1, 10)}px`;
        ring.style.borderColor = rgba(col, .95);
        ring.style.background = rgba(col, Math.min(1, .16 * boost));
        ring.style.boxShadow = `0 0 ${Math.round(rad * .5 * boost)}px ${rgba(col, Math.min(1, .45 * boost))}`;
        ring.style.transform = `translate(${c[0] - rad}px, ${c[1] - rad}px) scale(${scale.toFixed(3)})`;
        ring.style.opacity = alpha.toFixed(2);
    }
    if (on('dot')) {
        const d = $('#tm-dot'), dr = rad * .55;
        d.style.width = d.style.height = `${dr * 2}px`;
        const lite = mixRgb(col, [255, 255, 255], .45);
        d.style.background = `radial-gradient(circle at 40% 38%, ${rgba(lite, 1)} 0%, ${rgba(col, 1)} 55%, ${rgba(col, .85)} 100%)`;
        d.style.boxShadow = `0 0 ${Math.round(dr * (1.2 + heat) * boost)}px ${rgba(col, Math.min(1, .75 * boost))}`;
        d.style.transform = `translate(${c[0] - dr}px, ${c[1] - dr}px) scale(${scale.toFixed(3)})`;
        d.style.opacity = alpha.toFixed(2);
    }
    if (on('glow')) tmGlow(A, B, rad, heat, kind, H, low, high, boost, pulse);
    // trail: after-images of the last positions (circle and dot – the glow stays at its spot)
    const dotOnly = on('dot') && !on('ring'), glowOnly = on('glow') && !on('ring') && !on('dot');
    const screenKind = on('edge') || on('beat') || on('glitch');     // helpers that work on the whole picture
    tmBeatBar(on('beat'), R, ts, { ...H, follow: bc.follow }, hexRgb(bc.low), hexRgb(bc.high), kind);
    const n = !(on('ring') || on('dot')) ? 0 : H.trail === 'long' ? 14 : H.trail === 'short' ? 6 : 0;
    tmHist.unshift({ x: c[0], y: c[1], s: scale, col });
    tmHist.length = Math.min(tmHist.length, 30);
    const gh = $('#tm-ghosts');
    while (gh.children.length < n) gh.appendChild(document.createElement('b'));
    [...gh.children].forEach((g, i) => {
        if (i >= n) { g.style.display = 'none'; return; }
        const hst = tmHist[Math.min(tmHist.length - 1, (i + 1) * 2)];
        if (!hst) { g.style.display = 'none'; return; }
        const gr = (dotOnly ? rad * .55 : rad) * (1 - i / (n + 1) * .35);
        g.style.display = '';
        g.style.width = g.style.height = `${gr * 2}px`;
        g.className = dotOnly ? 'g-dot' : 'g-ring';
        g.style.borderColor = rgba(hst.col, .8); g.style.borderWidth = `${clamp(H.thick, 1, 10)}px`;
        g.style.background = dotOnly ? rgba(hst.col, .9) : 'transparent';
        g.style.transform = `translate(${hst.x - gr}px, ${hst.y - gr}px) scale(${hst.s.toFixed(3)})`;
        g.style.opacity = ((1 - (i + 1) / (n + 1)) * .45).toFixed(2);
    });
    // flash on hits: the stroke reaches the bottom, or the vibration jumps to a peak
    const hit = heat >= .85 && tmPrevHeat < .7, at = glowOnly ? A : c;
    tmGlitch(on('glitch'), R, ts, heat, H, low, high, kind);
    if (hit && pointOn && (H.flashMode === 'ring' || H.flashMode === 'big')) {
        const fl = $('#tm-flash'), fr = rad * (dotOnly ? .7 : 1) * (H.flashMode === 'big' ? 1.8 : 1);
        fl.style.width = fl.style.height = `${fr * 2}px`;
        fl.style.borderWidth = H.flashMode === 'big' ? '6px' : '3px';
        fl.style.borderColor = rgba(mixRgb(high, [255, 255, 255], .5), 1);
        fl.style.setProperty('--tf', `translate(${at[0] - fr}px, ${at[1] - fr}px)`);
        fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    }
    if (hit && (screenKind && H.edgeFlash || pointOn && H.flashMode === 'screen')) {
        const sc = $('#tm-screen');
        const fh = on('edge') ? hexRgb(ec.high) : on('beat') ? hexRgb(bc.high) : high;   // the screen flash in the colour of the helper it belongs to
        sc.style.boxShadow = `inset 0 0 ${Math.round(R.h * .18)}px ${Math.round(R.h * .05)}px ${rgba(fh, .85)}`;
        sc.classList.remove('go'); void sc.offsetWidth; sc.classList.add('go');
    }
    // spotlight: the video around the helper gets darker
    const spot = $('#tm-spot'), dim = pointOn ? clamp(H.spot, 0, .8) : 0;
    spot.style.background = dim > 0 ? `radial-gradient(circle at ${at[0].toFixed(0)}px ${at[1].toFixed(0)}px, rgba(0,0,0,0) ${Math.round(rad * 2.2)}px, rgba(0,0,0,${dim.toFixed(2)}) ${Math.round(rad * 5)}px)` : 'none';
    // edge glow: the screen edges light up with the toy (Edges: that's all there is – in the colour that
    // follows the toy, a touch of it even when it's soft)
    const edge = $('#tm-edge');
    // Edges has its own strength (Edges – how strong); the extra edge glow is for the helpers on a spot
    // (Glitch and the beat bar bring their own edges)
    const ea = Math.max(on('edge') ? clamp(H.edges ?? .8, 0, 1) * (.12 + .88 * heat) : 0, pointOn ? clamp(H.edge, 0, 1) * heat : 0);
    const eLow = hexRgb(ec.low), eHigh = hexRgb(ec.high);
    const ecol = on('edge') ? (ec.follow ? mixRgb(eLow, eHigh, heat) : eHigh) : high;
    edge.style.boxShadow = ea > .01 ? `inset 0 0 ${Math.round(R.h * .12)}px ${Math.round(R.h * .02)}px ${rgba(ecol, Math.min(1, ea))}` : 'none';
    tmPrevHeat = heat;
    const l = $('#tm-l'); l.setAttribute('x1', A[0]); l.setAttribute('y1', A[1]); l.setAttribute('x2', B[0]); l.setAttribute('y2', B[1]);
    $('#tm-a').style.transform = `translate(${A[0]}px, ${A[1]}px)`;
    $('#tm-b').style.transform = `translate(${B[0]}px, ${B[1]}px)`;
    tmRaf = requestAnimationFrame(tmDraw);
}
// the beat bar: the script's hits (a vibrator's peaks, a stroker's bottoms), found once per script
let beatCache = { pts: null, hits: [] };
function scriptHits(pts, kind) {
    if (beatCache.pts === pts && beatCache.kind === kind) return beatCache.hits;
    // A hit is the top of a bump (a vibrator) or the bottom of a stroke (a stroker) – judged on the whole bump, not
    // on single points: a smooth line ("Follow the sound", fine detail) builds every bump from many small steps.
    // Zig-zag with a threshold: a top counts once the line has risen at least `thr` to it and falls `thr` from it.
    const vib = kind === 'vibrate', thr = vib ? 12 : 15;
    const val = p => vib ? p[1] : 100 - p[1];
    const hits = [];
    if (pts.length > 2) {
        let up = true, ext = pts[0], low = val(pts[0]);
        for (let i = 1; i < pts.length; i++) {
            const p = pts[i], v = val(p);
            if (up) {
                if (v > val(ext)) ext = p;
                else if (val(ext) - v >= thr) {
                    const top = val(ext), prom = top - low;
                    if (prom >= thr && (!vib || top >= 25) && (!hits.length || ext[0] - hits[hits.length - 1][0] >= 90)) {
                        hits.push([ext[0], vib ? top / 100 : Math.min(1, prom / 100), prom / 100]);
                    }
                    up = false; ext = p;
                }
            } else {
                if (v < val(ext)) ext = p;
                else if (v - val(ext) >= thr) { low = val(ext); up = true; ext = p; }
            }
        }
    }
    // holds (vibrators): the line stays up AND (almost) level – at least 35 %, within 15 % for at least 0.7 s. Drawn as a
    // ribbon, not as hits. (Before 0.18.2 "up" was enough: a line that follows the sound bounces between 40 and 90 % all
    // the time, so the whole song turned into one ribbon and its hits were lost.)
    const holds = [];
    if (vib && pts.length > 1) {
        let s = 0, lo = pts[0][1], hi = pts[0][1];
        const close = e => {
            const t0 = pts[s][0], t1 = pts[e][0];
            if (t1 - t0 >= 700 && lo >= 35) holds.push([t0, t1]);
        };
        for (let i = 1; i < pts.length; i++) {
            const v = pts[i][1], nlo = Math.min(lo, v), nhi = Math.max(hi, v);
            if (nhi - nlo > 15) { close(i - 1); s = i; lo = hi = v; }
            else { lo = nlo; hi = nhi; }
        }
        close(pts.length - 1);
    }
    beatCache = { pts, kind, hits, holds };
    return hits;
}
/** The line's value (0..100) at time t – straight between its points. */
function scriptVal(pts, t) {
    if (!pts.length) return 0;
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) lo = m; else hi = m; }
    const [t0, v0] = pts[lo], [t1, v1] = pts[hi];
    return v0 + (v1 - v0) * ((t - t0) / Math.max(1, t1 - t0));
}
const PART_COL = { drop: [255, 61, 242], groove: [123, 44, 255], pump: [200, 120, 255], calm: [140, 140, 160], break: [80, 80, 90] };
function tmBeatBar(on, R, ts, H, low, high, kind) {
    const cv = $('#tm-beat');
    cv.classList.toggle('hidden', !on);
    if (!on) return;
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    const pts = cur?.script?.points; if (!pts?.length) return;
    const layout = ['rail', 'lane', 'converge'].includes(H.beatLayout) ? H.beatLayout : 'rail';
    const size = clamp(H.size, .4, 3), alpha = clamp(H.opacity, .15, 1), glow = clamp(H.beatGlow ?? 0, 0, 1);
    const showParts = H.beatParts !== false;
    const secs = showParts ? (scriptParts(cur).length ? scriptParts(cur) : null) : null;   // (1.4.3: a funscript's chapters too)
    const partAt = t => secs?.find(s => s[1] * 1000 <= t && t < s[2] * 1000)?.[0];
    const PART_LBL = { drop: 'DROP', 'build-up': 'BUILD-UP', groove: 'GROOVE', pump: 'PUMP', break: 'BREAK', calm: 'CALM' };
    // colours: the song's parts (drop = high colour, build-up / groove = low colour) – else low → high by how hard it hits
    const hitCol = (k, s) => secs && k ? (k === 'drop' ? high : k === 'build-up' ? mixRgb(low, high, .5) : k === 'groove' || k === 'pump' ? low : [255, 255, 255])
        : H.follow ? mixRgb(low, high, s) : high;
    const partCol = k => k === 'drop' ? high : k === 'build-up' ? mixRgb(low, high, .5) : k === 'groove' || k === 'pump' ? low : [143, 139, 153];
    const glowOn = (c, r) => { if (glow > 0) { g.shadowColor = rgba(c, .9); g.shadowBlur = r * glow * 2.2; } else g.shadowBlur = 0; };
    const label = (txt, x, y, c) => { g.shadowBlur = 0; g.fillStyle = rgba(c, 1); g.font = '700 10px system-ui, "Segoe UI", sans-serif'; g.letterSpacing = '1.2px'; g.fillText(txt, x, y); g.letterSpacing = '0px'; };
    const hits = scriptHits(pts, kind);
    const span = 3000, past = 350;
    let lo = 0, hi = hits.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] < ts - past) lo = m + 1; else hi = m; }
    const visible = []; let flash = 0, flashK = null;
    for (let i = lo; i < hits.length && hits[i][0] < ts + span; i++) {
        visible.push(hits[i]);
        if (Math.abs(hits[i][0] - ts) < 60 && hits[i][1] > flash) { flash = hits[i][1]; flashK = partAt(hits[i][0]); }
    }
    const sq = s => Math.round((5 + 9 * s) * size);
    // holds: where the vibration stays up – a ribbon whose thickness follows the strength
    const holds = (beatCache.holds || []).filter(h => h[1] > ts - past && h[0] < ts + span);
    const inHold = t => holds.some(h => h[0] <= t && t <= h[1]);
    const holding = holds.some(h => h[0] <= ts && ts <= h[1]);
    const nowLevel = holding ? scriptVal(pts, ts) / 100 : 0;
    // a hold's ribbon: `at(t)` → [x, y] on the line, (nx, ny) the direction across it
    const ribbon = (h, at, nx, ny) => {
        const maxHalf = 7 * size, step = span / 160;
        for (const [a, b, op] of [[Math.max(h[0], ts - past), Math.min(h[1], ts), .35], [Math.max(h[0], ts), Math.min(h[1], ts + span), 1]]) {
            if (b <= a) continue;
            const top = [], bot = [];
            let sum = 0, n = 0;
            for (let t = a; ; t = Math.min(b, t + step)) {
                const v = scriptVal(pts, t) / 100, [x, y] = at(t), w = Math.max(1, maxHalf * v);
                top.push([x + nx * w, y + ny * w]); bot.push([x - nx * w, y - ny * w]);
                sum += v; n++;
                if (t >= b) break;
            }
            const avg = sum / Math.max(1, n), k = partAt((a + b) / 2);
            const c = secs && k ? hitCol(k, avg) : H.follow ? mixRgb(low, high, avg) : high;
            g.globalAlpha = alpha * op * .9; glowOn(c, maxHalf);
            g.fillStyle = rgba(c, 1);
            g.beginPath(); top.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); [...bot].reverse().forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill();
        }
        g.shadowBlur = 0; g.globalAlpha = alpha;
    };
    // inside a hold only real accents get a square (the small wiggles are the ribbon's shape)
    const shown = visible.filter(([t, , prom]) => !inHold(t) || (prom ?? 1) >= .22);
    const fade = t => t < ts ? Math.max(0, 1 - (ts - t) / past) * .4 : 1;
    const frame = (cx, cy) => {
        const f = Math.round(11 * size);
        glowOn(high, f); g.strokeStyle = rgba(high, 1); g.lineWidth = 2; g.strokeRect(cx - f, cy - f, f * 2, f * 2);
        if (holding && !flash) {
            // a hold runs: the frame fills as strongly as the toy is running
            const i = Math.round(f * .85 * nowLevel), c = H.follow ? mixRgb(low, high, nowLevel) : high;
            glowOn(c, i); g.fillStyle = rgba(c, 1); g.fillRect(cx - i, cy - i, i * 2, i * 2);
        }
        if (flash) { const i = Math.round(7 * size); glowOn([255, 255, 255], i); g.fillStyle = '#fff'; g.fillRect(cx - i, cy - i, i * 2, i * 2); }
        g.shadowBlur = 0;
    };
    g.globalAlpha = alpha;
    if (layout === 'lane') {
        // B · Lane: a thin line near the right edge, the hits fall down into the frame at the bottom
        const x = Math.round(R.x + R.w - Math.max(46, R.w * .05) * size), top = Math.round(R.y + R.h * .1), ty = Math.round(R.y + R.h - Math.max(46, R.h * .09));
        const py = t => ty - (t - ts) / span * (ty - top);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, top, 1, ty - top + 14);
        if (secs) for (const [k, a] of secs) { const y = py(a * 1000); if (y > top + 8 && y < ty - 16) { const c = partCol(k); g.fillStyle = rgba(c, 1); g.fillRect(x - 14, Math.round(y), 14, 1); g.textAlign = 'right'; label(PART_LBL[k] || k, x - 18, Math.round(y) + 4, c); g.textAlign = 'left'; } }
        for (const h of holds) ribbon(h, t => [x + 1, Math.max(top, Math.min(ty + 30, py(t)))], 1, 0);
        for (const [t, s] of shown) {
            const y = py(t); if (y < top || y > ty + 30) continue;
            const z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(Math.round(x - z / 2) + 1, Math.round(y - z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(x + 1, ty);
    } else if (layout === 'converge') {
        // C · Converge: one line along the bottom, the hits come from both sides into the frame in the middle
        const cx = Math.round(R.x + R.w / 2), y = Math.round(R.y + R.h - Math.max(46, R.h * .09)), half = Math.round(Math.min(R.w * .36, 420 * size));
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(cx - half, y, half * 2, 1);
        const offAt = t => Math.round(16 * size + Math.max(-.12, Math.min(1, (t - ts) / span)) * (half - 16 * size));
        for (const h of holds) { ribbon(h, t => [cx - offAt(t), y], 0, 1); ribbon(h, t => [cx + offAt(t), y], 0, 1); }
        for (const [t, s] of shown) {
            const d = (t - ts) / span; if (d > 1 || d < -.12) continue;
            const off = Math.round(16 * size + d * (half - 16 * size)), z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(cx - off - Math.round(z / 2), y - Math.round(z / 2), z, z);
            g.fillRect(cx + off - Math.round(z / 2), y - Math.round(z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(cx, y);
        if (secs) {
            const k = partAt(ts); if (k) label(PART_LBL[k] || k, cx - half, y - 14, partCol(k));
            const nd = secs.find(s => s[0] === 'drop' && s[1] * 1000 > ts);
            if (nd && nd[1] * 1000 - ts < 10000) { g.textAlign = 'right'; label(`DROP IN ${((nd[1] * 1000 - ts) / 1000).toFixed(1)} S`, cx + half, y - 14, high); g.textAlign = 'left'; }
        }
    } else {
        // A · Rail: a thin line along the bottom, the hits slide along it into the frame; the parts ride along as labels
        const x0 = Math.round(R.x + R.w * .04), x1 = Math.round(R.x + R.w * .96), y = Math.round(R.y + R.h - Math.max(46, R.h * .09));
        const tx = Math.round(x0 + Math.max(70, (x1 - x0) * .08));
        const px = t => tx + (t - ts) / span * (x1 - tx);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x0, y, x1 - x0, 1);
        if (secs) for (const [k, a] of secs) { const x = px(a * 1000); if (x > tx + 14 && x < x1 - 50) { const c = partCol(k); g.fillStyle = rgba(c, 1); g.fillRect(Math.round(x), y - 14, 1, 14); label(PART_LBL[k] || k, Math.round(x) + 5, y - 6, c); } }
        for (const h of holds) ribbon(h, t => [Math.max(x0, Math.min(x1, px(t))), y], 0, 1);
        for (const [t, s] of shown) {
            const x = px(t); if (x < x0 || x > x1) continue;
            const z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(Math.round(x - z / 2), y - Math.round(z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(tx, y);
    }
    g.shadowBlur = 0; g.globalAlpha = 1;
}
// Glitch: chromatic aberration on the video itself – towards the edges of the picture its red, green and blue (or
// cyan and magenta) drift apart like through a lens; the middle stays the untouched video. How far follows the toy,
// every hit of the script gives a short push. Drawn from the video's own frames on a canvas over the picture: the
// split picture is cut out in the middle, so the real video shows there at full sharpness. Looks: Lens · Side (only
// sideways, in a band along the edges) · steamy (cyan + magenta like the logo) · Wave (each hit runs in from the
// edges) · Shaky (Lens that jitters on hard hits). Censored mode: the canvas gets the video's blur too.
const glitchSt = { from: -1e9, str: 0, lastTs: -1, next: 0 };
const GLITCH_LOOKS = ['lens', 'side', 'steamy', 'wave', 'shaky'];
const CA_TINT = { r: '#ff0000', g: '#00ff00', b: '#0000ff', cy: '#00e6ff', mg: '#ff00e6' };
const caBuf = { w: 0, h: 0, src: null, out: null, ch: {} };
function glitchReset() { const cv = $('#tm-glitch'); if (cv) cv.style.filter = ''; }
function caSize(w, h) {
    if (caBuf.w === w && caBuf.h === h) return;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    caBuf.w = w; caBuf.h = h; caBuf.src = mk(); caBuf.out = mk();
    for (const k of Object.keys(CA_TINT)) caBuf.ch[k] = mk();
}
const caRnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function tmGlitch(on, R, ts, heat, H, low, high, kind) {
    const cv = $('#tm-glitch'), st = glitchSt, v = video();
    cv.classList.toggle('hidden', !on);
    if (!on) { st.lastTs = -1; return; }
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    if (!(v.readyState >= 2 && v.videoWidth) || R.w < 20 || R.h < 20) return;
    // a push on every hit of the script (crossed since the last frame – not when jumping around)
    const pts = cur?.script?.points, now = performance.now();
    let kick = 0;
    if (pts?.length && st.lastTs >= 0 && ts > st.lastTs && ts - st.lastTs < 250) {
        const hits = scriptHits(pts, kind);
        let lo = 0, hi = hits.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= st.lastTs) lo = m + 1; else hi = m; }
        for (let i = lo; i < hits.length && hits[i][0] <= ts; i++) kick = Math.max(kick, hits[i][1]);
    }
    st.lastTs = ts;
    if (kick >= .3 && !v.paused) { st.str = clamp(kick, .35, 1); st.from = now; }
    const look = GLITCH_LOOKS.includes(H.glitchStyle) ? H.glitchStyle : 'lens';
    const wild = .35 + 1.3 * clamp(H.glitch ?? .6, 0, 1), age = now - st.from, push = st.str * Math.exp(-age / 170);
    let k = (.003 + .011 * heat + .02 * push) * wild, inner = 1 - .3 * heat;
    if (look === 'side') { k = (.003 + .008 * heat + .016 * push) * wild; inner = 1 - .5 * heat - .4 * push; }
    if (look === 'wave') {
        const wv = age < 600 ? st.str * (1 - age / 600) : 0;
        k = (.003 + .006 * heat + .022 * wv) * wild; inner = age < 600 ? Math.max(.2, 1 - .8 * (age / 600) * st.str) : 1;
    }
    // the split picture, at most 1280 px wide (the edges are soft anyway; the middle is the real video)
    const iw = Math.max(64, Math.round(Math.min(R.w * dpr, 1280))), ih = Math.max(36, Math.round(iw * R.h / R.w)), u = iw / 960;
    caSize(iw, ih);
    caBuf.src.getContext('2d').drawImage(v, 0, 0, iw, ih);
    const keys = look === 'steamy' ? ['cy', 'mg'] : ['r', 'g', 'b'];
    for (const key of keys) {
        const c = caBuf.ch[key].getContext('2d');
        c.globalCompositeOperation = 'source-over'; c.drawImage(caBuf.src, 0, 0);
        c.globalCompositeOperation = 'multiply'; c.fillStyle = CA_TINT[key]; c.fillRect(0, 0, iw, ih);
        c.globalCompositeOperation = 'source-over';
    }
    const o = caBuf.out.getContext('2d');
    o.globalCompositeOperation = 'source-over'; o.filter = 'none'; o.fillStyle = '#000'; o.fillRect(0, 0, iw, ih);
    o.globalCompositeOperation = 'lighter';
    const lay = (c, scale, dx = 0, dy = 0) => { const w = iw * scale, h = ih * scale; o.drawImage(c, (iw - w) / 2 + dx, (ih - h) / 2 + dy, w, h); };
    let jx = 0, jy = 0;
    if (look === 'shaky' && st.str > .75 && age < 250) { const sl = Math.floor(now / 45); jx = (caRnd(sl) - .5) * 14 * push * u; jy = (caRnd(sl + 9) - .5) * 14 * push * u; }
    if (look === 'steamy') {
        o.globalAlpha = .92;
        lay(caBuf.ch.cy, 1 + 1.6 * k, -iw * k * .3 + jx, jy); lay(caBuf.ch.mg, 1 + .7 * k, iw * k * .3 - jx, -jy);
        o.globalAlpha = 1;
    } else if (look === 'side') {
        lay(caBuf.ch.r, 1 + 1.9 * k, -iw * k * .9, 0); lay(caBuf.ch.g, 1); lay(caBuf.ch.b, 1 + 1.9 * k, iw * k * .9, 0);
    } else {
        // every channel at least as big as the frame (a smaller one would leave a coloured rim at the edge)
        const pad = Math.abs(jx) * 2 / iw + Math.abs(jy) * 2 / ih;
        lay(caBuf.ch.r, 1 + 2 * k + pad, jx, jy); lay(caBuf.ch.g, 1 + k + pad); lay(caBuf.ch.b, 1 + pad, -jx, -jy);
    }
    // the middle stays the real video: cut it out of the split picture
    o.globalCompositeOperation = 'destination-out';
    if (look === 'side') {
        o.filter = `blur(${Math.round((30 + 40 * (1 - inner)) * u)}px)`; o.fillStyle = '#000';
        const m = (40 + 140 * (1 - inner)) * u; o.fillRect(m, m * .6, iw - 2 * m, ih - 1.2 * m); o.filter = 'none';
    } else {
        const r = Math.hypot(iw, ih) / 2, gr = o.createRadialGradient(iw / 2, ih / 2, r * .35 * inner, iw / 2, ih / 2, r * (.55 + .4 * inner));
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); o.fillStyle = gr; o.fillRect(0, 0, iw, ih);
    }
    o.globalCompositeOperation = 'source-over';
    g.drawImage(caBuf.out, R.x, R.y, R.w, R.h);
    // censored mode: the same blur as the video
    cv.style.filter = czHas('player') ? getComputedStyle(v).filter : '';
}
/** The glow: a soft circular gradient at the contact point – the low colour, small and faint when low; the high colour
 *  with a bright core and bigger when high; a stroker's glow also stretches along the line you placed when it's deep. */
function tmGlow(A, B, rad, heat, kind, H, low, high, boost = 1, pulse = 1) {
    const g = $('#tm-glow'), h = clamp(heat, 0, 1);
    const size = rad * 3.2;
    const ang = kind === 'vibrate' ? 0 : Math.atan2(B[1] - A[1], B[0] - A[0]);
    const st = clamp(H.stretch, 0, 2);
    const along = 1 + (kind === 'vibrate' ? .9 : 1.4 * st) * h * pulse, across = 1 + (kind === 'vibrate' ? .9 : .35) * h * pulse;
    const mid = mixRgb(low, high, h), core = mixRgb(mid, [255, 255, 255], .5 + .4 * h);
    const soft = clamp(H.soft, 0, 1);
    const midStop = Math.round((22 + 12 * h) * (1.25 - .5 * soft)), outer = Math.round(45 + 40 * soft);
    g.style.width = g.style.height = `${size}px`;
    g.style.background = `radial-gradient(circle, ${rgba(core, Math.min(1, (.3 + .65 * h) * boost))} 0%, ${rgba(mid, Math.min(1, (.25 + .55 * h) * boost))} ${midStop}%, ${rgba(mid, 0)} ${outer}%)`;
    g.style.transform = `translate(${A[0] - size / 2}px, ${A[1] - size / 2}px) rotate(${ang}rad) scale(${along.toFixed(3)}, ${across.toFixed(3)})`;
}
/** A helper button: switches that helper on or off – several can be on at once. While steamyhelper is hidden,
 *  a click shows it again with that helper added. Switching off the last one hides steamyhelper. */
function setMarkerStyle(st) {
    const H = helper();
    let list = H.styles.slice();
    // steamyhelper off: a click shows just that helper (the On switch / M bring back everything you had picked) –
    // before, the helpers picked earlier came back with it (Glitch switched the beat bar on too)
    if (!tmOn) list = [st];
    else if (list.includes(st)) {
        if (list.length === 1) { toggleMarker(false); return; }
        list = list.filter(s => s !== st);
    } else list.push(st);
    setHelper('styles', HELPER_STYLES.filter(s => list.includes(s)));
    if (!tmOn) toggleMarker(true);
    renderHelperPanel();
}
const helperPointOn = () => POINT_HELPERS.some(s => helper().styles.includes(s));
/** The steamyhelper panel: every control shows the current value; the style decides which ones matter. */
function renderHelperPanel() {
    const H = helper(), panel = $('#tm-menu');
    if (!panel) return;
    for (const st of HELPER_STYLES) panel.classList.toggle('for-' + st, H.styles.includes(st));
    $$('#hp-style [data-v]').forEach(b => b.classList.toggle('on', tmOn && H.styles.includes(b.dataset.v)));
    $('#hp-on').classList.toggle('s-on', tmOn);
    // only the settings of the helpers that are on
    $$('#tm-menu [data-for]').forEach(el => el.classList.toggle('hp-off', !el.dataset.for.split(' ').some(s => H.styles.includes(s))));
    // the tabs: Show, then one per helper that's on (Circle / Glow / Dot share one – the helpers on a spot)
    const NAMES = { ring: 'Circle', glow: 'Glow', dot: 'Dot' };
    const spots = POINT_HELPERS.filter(s => H.styles.includes(s));
    const have = { show: true, spot: tmOn && spots.length > 0, beat: tmOn && H.styles.includes('beat'), glitch: tmOn && H.styles.includes('glitch'), edges: tmOn && H.styles.includes('edge') };
    $$('#tm-menu .ptabs [data-tab]').forEach(b => b.classList.toggle('hidden', !have[b.dataset.tab]));
    $('#tab-hp-spot-t').textContent = spots.length === 1 ? NAMES[spots[0]] : spots.length === 2 ? spots.map(s => NAMES[s]).join(' · ') : 'Circle · Glow · Dot';
    const pct = v => `${Math.round(v * 100)} %`;
    $('#tab-hp-show-s').textContent = tmOn ? `${H.styles.length} on` : 'off';
    $('#tab-hp-spot-s').textContent = pct(H.size);
    $('#tab-hp-beat-s').textContent = { rail: 'Rail', lane: 'Lane', converge: 'Converge' }[H.beatLayout] || 'Rail';
    $('#tab-hp-glitch-s').textContent = `${H.glitchStyle || 'lens'} · ${pct(H.glitch ?? .6)}`;
    $('#tab-hp-edges-s').textContent = pct(H.edges ?? .8);
    let tab = paneTab('helper'); if (!have[tab]) tab = 'show';
    setPaneTab('helper', tab, false);
    $$('#tm-menu [data-hcol]').forEach(inp => { const [g, k] = inp.dataset.hcol.split('.'); inp.value = hcol(H, g)[k]; });
    $$('#tm-menu [data-hcolsw]').forEach(sw => sw.classList.toggle('s-on', !!hcol(H, sw.dataset.hcolsw).follow));
    $('#hp-offnote').classList.toggle('hidden', tmOn);
    $$('#tm-menu [data-hk]').forEach(inp => {
        const k = inp.dataset.hk, f = +inp.dataset.f || 1;
        setRange(inp, Math.round(H[k] * f));
        const out = inp.closest('.field')?.querySelector('b');
        if (out) out.textContent = k === 'thick' ? `${H[k]} px` : `${Math.round(H[k] * 100)} %`;
    });
    $$('#tm-menu [data-hseg]').forEach(seg => seg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === String(H[seg.dataset.hseg]))));
    $$('#tm-menu [data-hsw]').forEach(sw => sw.classList.toggle('s-on', !!H[sw.dataset.hsw]));
}
function toggleMarker(on = !tmOn) {
    tmOn = on; localStorage.setItem('st-tmark-on', on ? '1' : '0');
    $('#pl-mark').classList.toggle('on', on);
    if (on && !tmRaf) tmRaf = requestAnimationFrame(tmDraw);
    if (!on) { $('#tmark').classList.add('hidden'); $('#tm-fx').classList.add('hidden'); }
    renderHelperPanel();
    msg(!on ? 'steamyhelper off' : !helperPointOn() ? 'steamyhelper on – it plays on the picture · M hides it' : 'steamyhelper on – drag its round handles onto the spot · M hides it');
    if (cur?.auto) renderDefBox();
}
function bindMarker() {
    // the look used to be one setting in the window's storage – carry it over once
    const oldStyle = localStorage.getItem('st-tmark-style');
    if (oldStyle && !(S.helper && typeof S.helper === 'object')) { S.helper = { ...HELPER_DEFAULT, style: oldStyle === 'glow' ? 'glow' : 'ring' }; save(); }
    localStorage.removeItem('st-tmark-style');
    $('#pl-mark').onclick = e => { e.stopPropagation(); renderHelperPanel(); $('#tm-menu').classList.toggle('hidden'); };
    $('#tm-menu').addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => $('#tm-menu').classList.add('hidden'));
    $$('#hp-style [data-v]').forEach(b => b.onclick = () => setMarkerStyle(b.dataset.v));
    $('#hp-on').onclick = e => { e.preventDefault(); toggleMarker(); };
    $$('#tm-menu [data-hcol]').forEach(inp => inp.addEventListener('input', () => { const [g, k] = inp.dataset.hcol.split('.'); setHelperCol(g, k, inp.value); }));
    $$('#tm-menu [data-hcolsw]').forEach(sw => sw.onclick = e => { e.preventDefault(); const g = sw.dataset.hcolsw; setHelperCol(g, 'follow', !hcol(helper(), g).follow); });
    $$('#tm-menu [data-hk]').forEach(inp => inp.addEventListener('input', () => setHelper(inp.dataset.hk, +inp.value / (+inp.dataset.f || 1))));
    $$('#tm-menu [data-hseg]').forEach(seg => seg.querySelectorAll('[data-v]').forEach(b => b.onclick = () => setHelper(seg.dataset.hseg, b.dataset.v)));
    $$('#tm-menu [data-hsw]').forEach(sw => sw.onclick = e => { e.preventDefault(); setHelper(sw.dataset.hsw, !helper()[sw.dataset.hsw]); });
    $('#hp-reset').onclick = () => { const h = helper(); S.helper = { ...HELPER_DEFAULT, styles: h.styles, style: h.style }; save(); renderHelperPanel(); if (cur?.auto) renderDefBox(); toast('steamyhelper back to its default look'); };
    $('#pl-mark').classList.toggle('on', tmOn);
    let drag = null;
    for (const [id, kx, ky] of [['#tm-a', 'ax', 'ay'], ['#tm-b', 'bx', 'by']]) {
        const h = $(id);
        h.addEventListener('pointerdown', e => {
            e.preventDefault(); e.stopPropagation();
            drag = { kx, ky }; h.setPointerCapture(e.pointerId); $('#tmark').classList.add('dragging');
        });
        h.addEventListener('pointermove', e => {
            if (!drag) return;
            const R = tmRect(), pl = tmPlace();
            pl[drag.kx] = clamp((e.clientX - R.left - R.x) / R.w, -0.05, 1.05);
            pl[drag.ky] = clamp((e.clientY - R.top - R.y) / R.h, -0.05, 1.05);
            tmSave(pl);
        });
        const end = () => { drag = null; $('#tmark').classList.remove('dragging'); };
        h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
        h.addEventListener('click', e => e.stopPropagation());       // never play/pause through a handle
        h.addEventListener('wheel', e => {
            e.preventDefault(); e.stopPropagation();
            const pl = tmPlace(); pl.r = clamp(pl.r * (e.deltaY < 0 ? 1.1 : 1 / 1.1), .015, .3); tmSave(pl);
        }, { passive: false });
    }
    if (tmOn) tmRaf = requestAnimationFrame(tmDraw);
}

// (line height or speed → curve → strength → smoothing per 10 ms, quiet in long holds, capped by the toy's maximum).
const FULL_VIBE_SPEED = 350;
/** pos_range / fill in engine.rs: the script's own lowest … highest point (5th … 95th percentile), stretched to 0 … 100. */
function posRange(pts) {
    if (pts._range) return pts._range;
    if (pts.length < 4) return (pts._range = [0, 100]);
    const v = pts.map(p => p[1]).sort((a, b) => a - b), q = f => v[Math.round((v.length - 1) * f)];
    return (pts._range = [q(.05), q(.95)]);
}
function fillPos(p, [lo, hi]) { return hi - lo < 10 || (lo <= 2 && hi >= 98) ? p : clamp((p - lo) / (hi - lo) * 100, 0, 100); }
/** top_speed in engine.rs: the speed of the script's fast moves (90th percentile) – full strength with speed_fit. */
function topSpeed(pts) {
    if (pts._top) return pts._top;
    const v = [];
    for (let i = 1; i < pts.length; i++) { const dt = pts[i][0] - pts[i - 1][0], d = Math.abs(pts[i][1] - pts[i - 1][1]); if (dt > 0 && dt <= 4000 && d >= 3) v.push(d / Math.max(1, dt) * 1000); }
    if (!v.length) return (pts._top = FULL_VIBE_SPEED);
    v.sort((a, b) => a - b);
    return (pts._top = Math.max(60, v[Math.round((v.length - 1) * .9)]));
}
function scriptHolds(pts) {
    // a hold = consecutive points within ±3 of where the stretch started, lasting at least 1 s (Funscript::from_actions)
    if (pts._holds) return pts._holds;
    const holds = [];
    let i = 0;
    while (i < pts.length) {
        const [t0, p0] = pts[i];
        let j = i;
        while (j + 1 < pts.length && Math.abs(pts[j + 1][1] - p0) <= 3) j++;
        if (pts[j][0] - t0 >= 1000) holds.push([t0, pts[j][0]]);
        i = j > i ? j : i + 1;
    }
    return (pts._holds = holds);
}
/** Contrast (1.3.0) – the same S-curve as `contrast` in engine.rs: around 40 %, low lower, high higher, timing as is */
function contrastOf(x, c) {
    c = clamp(c, 0, 1); if (c <= 0) return x;
    const p = .4, g = 1 + 3 * c; x = clamp(x, 0, 1);
    return x < p ? p * Math.pow(x / p, g) : 1 - (1 - p) * Math.pow((1 - x) / (1 - p), g);
}
/** 1.3.2 – the same half time as engine.rs half_time: hits closer than 0.85 / max_rate s after the last kept one are
 *  taken out (flat at the lower dip); every kept hit stays where it was */
let thinMemo = { pts: null, rate: 0, out: null };
function thinForRate(a, rate) {
    if (!(rate > 0) || a.length < 5) return a;
    if (thinMemo.pts === a && thinMemo.rate === rate) return thinMemo.out;
    const minGap = 850 / rate, peaks = [];
    for (let i = 1; i < a.length - 1; i++) if (a[i][1] > a[i - 1][1] && a[i][1] >= a[i + 1][1] && a[i][1] >= 15) peaks.push(i);
    let out = a;
    if (peaks.length >= 3) {
        out = a.map(x => [x[0], x[1]]);
        const low = (f, t) => { let m = f; for (let i = f; i <= t; i++) if (a[i][1] < a[m][1]) m = i; return m; };
        let last = null;
        peaks.forEach((pk, k) => {
            const before = low(k === 0 ? 0 : peaks[k - 1], pk), after = low(pk, k + 1 < peaks.length ? peaks[k + 1] : a.length - 1);
            if (a[pk][1] - Math.max(a[before][1], a[after][1]) < 12) return;
            if (last != null && a[pk][0] - last < minGap) { const fl = Math.min(a[before][1], a[after][1]); for (let i = before + 1; i < after; i++) out[i][1] = fl; }
            else last = a[pk][0];
        });
    }
    thinMemo = { pts: a, rate, out };
    return out;
}
function vibeLevels(pts, from, to, step) {
    if (toyKind() === 'vibrate' && (tset().max_rate || 0) > 0) pts = thinForRate(pts, tset().max_rate);   // (1.3.2)
    // exactly what the engine gets (0.28.20): a funscript played as made has Strength, Curve, Smoothing, Quiet below …
    // off – the view drew it with the feel settings (60 % Strength → hits at 60 %, while the toy played 100 %)
    const p = engineParams() || {}, t = tset();
    const last = pts.length ? pts[pts.length - 1][0] : 0, first = pts.length ? pts[0][0] : 0;
    const holds = scriptHolds(pts), holdMin = Math.max(0.5, p.hold_secs ?? 3) * 1000;
    const exp = p.curve === 'soft' ? 1.6 : p.curve === 'punchy' ? 0.55 : 1;
    const a = Math.max(0.02, Math.pow(1 - clamp(p.smoothing ?? .25, 0, .97), 1.5));
    const cap = t.max_vibe ?? 1, strength = p.strength ?? .8;
    let k = 0;
    const seg = tt => { while (k + 1 < pts.length && pts[k + 1][0] <= tt) k++; while (k > 0 && pts[k][0] > tt) k--; return k; };
    const out = [];
    let sm = 0;
    // warm up the smoothing for 3 s before the visible part, so the picture doesn't start at 0.
    // The 10 ms steps sit on the video's own clock (not on the moving view): narrow parts land on the same
    // samples every frame and keep their height while the timeline moves – no flicker.
    const st = Math.max(1, step | 0) * 10, end = Math.ceil(to / st) * st;
    for (let tt = Math.floor((from - 3000) / 10) * 10; tt <= end; tt += 10) {
        let raw = 0, moving = false;
        if (tt >= first && tt <= last && !(p.skip_holds !== false && holds.some(h => tt >= h[0] && tt < h[1] && h[1] - h[0] >= holdMin))) {
            const i = seg(tt), [t0, p0] = pts[i], [t1, p1] = pts[Math.min(i + 1, pts.length - 1)];
            const dt = Math.max(1, t1 - t0), full = p.speed_fit !== false ? topSpeed(pts) : FULL_VIBE_SPEED;
            const speed = dt > 4000 || i + 1 >= pts.length ? 0 : Math.min(1, Math.abs(p1 - p0) / dt * 1000 / full);
            let pos = i + 1 < pts.length ? p0 + (p1 - p0) * ((tt - t0) / Math.max(1, t1 - t0)) : p0;
            if (p.fill_range) pos = fillPos(pos, posRange(pts));
            const line = p.invert ? 1 - pos / 100 : pos / 100;
            raw = p.follow === 'speed' ? speed : p.follow === 'both' ? Math.max(line, speed) : line;
            moving = true;
        }
        if ((p.quiet_below || 0) > 0 && raw < Math.min(.5, p.quiet_below)) raw = 0;   // quiet_cut in engine.rs
        let tgt = contrastOf(Math.pow(raw, exp), p.contrast || 0) * strength;
        if ((p.pulse || 0) > 0 && tgt > .55) tgt *= 1 - Math.min(1, p.pulse) * .45 * (.5 + .5 * Math.sin(tt / 1000 * Math.PI * 2 * 4));
        if (moving && (p.base_level || 0) > 0) tgt = Math.max(tgt, Math.min(.3, p.base_level));
        sm += (tgt - sm) * (p.follow === 'speed' && tgt > sm ? Math.min(1, a * 6) : a);   // speed: rise at once, fade smoothly
        if (tt > from - st && Math.round(tt / 10) % (st / 10) === 0) out.push([tt, Math.max(0, Math.min(cap, sm))]);
    }
    return out;
}
// same curves as shape_ease in engine.rs
function shapeEase(shape, up, f) {
    if (shape === 'round') return (1 - Math.cos(Math.PI * f)) / 2;
    if (shape === 'peak') return up ? f * f : 1 - (1 - f) * (1 - f);
    return f;
}
/** The video repeats: the script drawn as a ring – the round before and the next round beside this one, so its end runs
 *  into its start, as the engine plays it (0.28.23, user: "it is still not a clean loop … look where it starts and
 *  where it ends"). A script longer than the video (or no repeat) stays as it is. */
function ringPoints(pts, from, to) {
    const v = video(), L = v.loop && isFinite(v.duration) ? v.duration * 1000 : 0;
    if (L < 1000 || !pts.length || pts[0][0] < 0 || pts[pts.length - 1][0] > L + 50) return pts;
    const out = [];
    for (let k = Math.floor((from - 3000) / L) - 1; k * L <= to + L; k++) for (const [t, p] of pts) out.push([t + k * L, p]);
    return out;
}
/** steamygen's waveform: on / off (remembered) and the sound of the open video (read once, kept like for a steamyscript) */
let svWave = (() => { try { return localStorage.getItem('st-sv-wave') === '1'; } catch (_) { return false; } })();
let svWaveData = { key: null, low: null, full: null, busy: false };
function svWaveBtn() { const b = $('#sv-wave'); if (b) { b.classList.toggle('on', svWave); } }
async function svWaveLoad() {
    const c = cur; if (!c?.info?.key || !c.info.video_path || svWaveData.busy || (svWaveData.key === c.info.key && svWaveData.full)) return;
    svWaveData = { key: c.info.key, low: null, full: null, busy: true };
    const params = { ...(c.auto || AUTO_DEFAULTS), shape: 'rhythm', toy: c.auto?.toy || toyKind() || 'vibrate' };
    try {
        let r;
        try { r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params }); }
        catch (e) {
            if (String(e) !== 'need-audio') throw e;
            const env = await decodeEnvelope(c.info.video_path, () => {});
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params });
        }
        if (svWaveData.key === c.info.key) { svWaveData.low = r?.wave_low || null; svWaveData.full = r?.wave_full || null; }
    } catch (_) {}
    svWaveData.busy = false;
}
// ---- 1.3.22 – the script view's layers (user: "Let's also be able to toggle all the things in the wave viewer. And change
// transparency of them and the background"): each one on / off and how strong, the background's strength, and the
// script view over the picture (then the background's strength shows the video through)
const SV_LAYERS = [['area', 'The vibration'], ['line', 'The script line'], ['sound', 'The sound'], ['bodies', "The bodies' movement"], ['lanes', 'The AI lane on top'], ['guides', 'Guides – 100 %, quiet below, start / end']];
const SV_DEF = () => ({ ...Object.fromEntries(SV_LAYERS.map(([k]) => [k, { on: true, a: 1 }])), bg: 1, over: false });
let svL = (() => { try { const s = JSON.parse(localStorage.getItem('st-sv-layers') || 'null'); const d = SV_DEF(); return s ? { ...d, ...s, ...Object.fromEntries(SV_LAYERS.map(([k]) => [k, { ...d[k], ...(s[k] || {}) }])) } : d; } catch (_) { return SV_DEF(); } })();
function svLSave() { try { localStorage.setItem('st-sv-layers', JSON.stringify(svL)); } catch (_) {} svLApply(); drawScriptView(); }
function svLApply() {
    const el = $('#scriptview'); if (!el) return;
    el.style.background = `rgba(5,4,7,${svL.bg})`;
    const st = $('#stage'), ctl = $('#player .controls');
    if (svL.over && st && el.parentNode !== st) { st.appendChild(el); el.classList.add('sv-over'); }
    if (!svL.over && el.classList.contains('sv-over') && ctl) { ctl.parentNode.insertBefore(el, ctl); el.classList.remove('sv-over'); }
}
function svLMenu(m = $('#sv-menu'), withShow = false) {
    if (!m) return;
    const row = (k, label) => { const L = k === 'sound' ? { on: svWave, a: svL.sound.a } : svL[k]; return `<div class="svm-r${L.on ? '' : ' off'}" data-k="${k}"><i class="sw${L.on ? ' on' : ''}"></i><span>${esc(label)}</span><input type="range" min="10" max="100" value="${Math.round(L.a * 100)}"><em>${Math.round(L.a * 100)} %</em></div>`; };
    m.innerHTML = `<div class="svm-h"><span>Script view</span><button class="svm-reset">Back to the default</button></div>${withShow ? pbSw('show', 'Show the script', !!S.playback.show_script) + '<i class="svm-sep"></i>' : ''}${SV_LAYERS.map(([k, l]) => row(k, l)).join('')}
        <i class="svm-sep"></i><div class="svm-r" data-k="bg"><i></i><span>Background</span><input type="range" min="0" max="100" value="${Math.round(svL.bg * 100)}"><em>${Math.round(svL.bg * 100)} %</em></div>
        <div class="svm-r${svL.over ? '' : ' off'}" data-k="over"><i class="sw${svL.over ? ' on' : ''}"></i><span>Over the picture</span><span></span><span></span></div>`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => { if (k === 'show') { setReveal(!S.playback.show_script, true); svLMenu(m, withShow); return; } if (k === 'over') svL.over = !svL.over; else if (k === 'sound') $('#sv-wave')?.click(); else svL[k].on = !svL[k].on; svLSave(); svLMenu(m, withShow); };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'bg') svL.bg = v; else svL[k].a = v; r.querySelector('em').textContent = rg.value + ' %'; svLSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { const o = svL.over; svL = SV_DEF(); svL.over = o; svLSave(); svLMenu(m, withShow); };
    if (m.id === 'pb-menu') pbMenuPlace();
}
function drawScriptView() {
    const c = $('#sview');
    if (!c.offsetParent) return;
    const dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    if (!cur?.script) return;
    // (1.2.0: without the toy timing – with −150 ms everything was drawn 150 ms ahead of the picture: the line, the
    // dots; user: "Is the wave line displaced because of the -150ms sex toy setting?")
    const now = video().currentTime * 1000 - (cur.settings?.offset_ms || 0);
    // steamygrind: the story (scenes, reveals, turns) on top – the vibration under it
    const grindV = actK(), genV = $('#v-fun').dataset.kind === 'gen';
    const story = grindV && !genV && cur.auto?.ai_seen?.length ? grindStory(cur.auto) : null;
    const leads = genV ? cur.autoMap?.leads || null : null;
    // steamytoy Pro, steamybeat: the clips the AI described (their strength) on top
    const clipLane = !grindV && isPro() && cur.auto?.ai_clips?.length ? true : false;
    const topH = story || clipLane || leads?.length ? 30 * dpr : 0;
    const from = now - svSpan * .3, to = now + svSpan * .7, X = t => (t - from) / (to - from) * w, Y = p => h - 4 * dpr - p / 100 * (h - 8 * dpr - topH);
    const pts = ringPoints(cur.script.points, from, to);
    // the sound behind the script (1.0.0, user: "an option to also have the waveform visible in steamygen – but it needs
    // to look good"): the bass (violet) and everything (soft pink), mirrored around the middle, under the script – on
    // repeat it goes round with the video
    if (svWave && svWaveData.key === cur.info?.key && svWaveData.full?.length) {
        g.globalAlpha = svL.sound.a;
        const vv = video(), L = vv.loop && isFinite(vv.duration) && vv.duration >= 1 ? vv.duration * 1000 : 0;
        const mid = Y(50), half = (Y(0) - Y(100)) / 2 * .92 * (svL.sound.h ?? 1), step = Math.max(1, Math.round(dpr));
        for (const [arr, col, k] of [[svWaveData.full, 'rgba(255,61,242,.11)', 'all'], [svWaveData.low, 'rgba(123,44,255,.30)', 'bass']]) {
            if (!arr?.length || svL.sound[k] === false) continue;
            g.fillStyle = col;
            for (let x = 0; x < w; x += step) {
                let ta = from + x / w * (to - from); const span = Math.max(1, Math.floor((to - from) / w * step / 20));
                if (L) ta = ((ta % L) + L) % L; else if (ta < 0) continue;
                const a = Math.floor(ta / 20); let m = 0;
                for (let i = a; i < a + span; i++) { const k = L ? i % arr.length : i; if (k >= arr.length) break; if (arr[k] > m) m = arr[k]; }
                if (m) { const hh = m / 255 * half; g.fillRect(x, mid - hh, step, Math.max(1, hh * 2)); }
            }
        }
        g.globalAlpha = 1;
    }
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m][0] < from) lo = m + 1; else hi = m; }
    // a vibrator: its real vibration as a pink area under the line (Curve, Strength, Smoothing … all show here)
    if (toyKind() === 'vibrate') {
        const lv = vibeLevels(pts, from, to, Math.max(2, Math.round(svSpan / 5000)));
        if (lv.length && svL.area.on) {
            g.globalAlpha = svL.area.a;
            g.beginPath(); g.moveTo(X(lv[0][0]), h);
            lv.forEach(([tt, l]) => g.lineTo(X(tt), Y(l * 100)));
            g.lineTo(X(lv[lv.length - 1][0]), h); g.closePath();
            // "The line": pink fading to violet · "The speed": cyan fading to blue – you see at a glance which one plays
            const spd = cur.settings?.follow === 'speed', both = cur.settings?.follow === 'both';
            const grad = g.createLinearGradient(0, 0, 0, h);
            if (both) { grad.addColorStop(0, 'rgba(181,140,255,.6)'); grad.addColorStop(1, 'rgba(57,243,255,.2)'); }
            else if (spd) { grad.addColorStop(0, 'rgba(57,243,255,.55)'); grad.addColorStop(1, 'rgba(40,90,255,.25)'); }
            else if (leads?.length) { g.fillStyle = leadGrad(g, leads, X, w, .5); g.fill(); g.fillStyle = 'rgba(0,0,0,0)'; }   // steamygen: the leader's colour
            else if ($('#v-fun').dataset.kind === 'grind') { grad.addColorStop(0, 'rgba(255,181,71,.62)'); grad.addColorStop(1, 'rgba(255,106,61,.26)'); }   // steamygrind: amber
            else { grad.addColorStop(0, 'rgba(255,61,242,.62)'); grad.addColorStop(1, 'rgba(155,59,255,.28)'); }
            g.fillStyle = grad; g.fill();
            // the outline only where it vibrates (no flat line along the bottom)
            g.beginPath(); let pen = false;
            lv.forEach(([tt, l]) => { if (l < .005) { pen = false; return; } pen ? g.lineTo(X(tt), Y(l * 100)) : g.moveTo(X(tt), Y(l * 100)); pen = true; });
            g.strokeStyle = both ? '#b58cff' : spd ? '#39f3ff' : leads?.length ? leadGrad(g, leads, X, w, 1) : $('#v-fun').dataset.kind === 'grind' ? '#ffb547' : '#ff3df2'; g.lineWidth = 1.8 * dpr; g.stroke();
            g.globalAlpha = 1;
        }
        // 100 % and the most it really plays here (Strength × the toy's max vibration) – the area can't go higher, and a
        // script hit at 100 % looked like 60 % without saying why (0.28.17)
        if (svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const ep = engineParams() || {}, real = Math.min(tset().max_vibe ?? 1, ep.strength ?? .8);
            g.font = `${9.5 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
            const y100 = Math.round(Y(100)) + .5;
            g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(0, y100); g.lineTo(w, y100); g.stroke();
            g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText('100 %', w - 6 * dpr, y100 + 11 * dpr);
            if (real < .995) {
                const y = Math.round(Y(real * 100)) + .5, st = ep.strength ?? .8, mx = tset().max_vibe ?? 1;
                g.save(); g.setLineDash([2 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
                g.fillStyle = 'rgba(255,255,255,.6)';
                g.fillText(`your max ${Math.round(real * 100)} % · ${st <= mx ? `Strength ${Math.round(st * 100)} %` : `toy max ${Math.round(mx * 100)} %`}`, w - 6 * dpr, y - 4 * dpr);
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
        // (1.4.4) the funscript's bookmarks – a thin amber line with its name
        const bms = cur.script?.bookmarks;
        if (bms?.length) {
            g.font = `600 ${9.5 * dpr}px Segoe UI, sans-serif`;
            for (const [nm, s] of bms) { const x = Math.round(X(s * 1000)) + .5; if (x < 0 || x > w) continue;
                g.strokeStyle = 'rgba(255,181,71,.7)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(x, topH); g.lineTo(x, h); g.stroke();
                g.fillStyle = 'rgba(255,181,71,.95)'; g.fillText('⚑ ' + (nm || 'bookmark'), x + 4 * dpr, topH + 11 * dpr); }
        }
        // Quiet below: a dashed line where the toy switches off
        const qb = engineParams()?.quiet_below || 0;
        if (qb > 0 && svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const y = Math.round(Y(qb * 100)) + .5;
            g.save(); g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1 * dpr;
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
            g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `${10 * dpr}px Inter, Segoe UI, sans-serif`;
            g.fillText(`quiet below ${Math.round(qb * 100)} %`, 6 * dpr, y - 4 * dpr);
            g.globalAlpha = 1;
        }
    }
    // with a stroker and Stroke shape round / peak, longer strokes are drawn on the same curve the toy follows
    const shape = toyKind() === 'stroke' ? (engineParams()?.stroke_shape || 'straight') : 'straight';
    // steamygrind on a vibrator: the area is the script – its line only while hovering
    const showLine = !grindV || svHover || toyKind() !== 'vibrate';
    g.strokeStyle = grindV && toyKind() !== 'vibrate' ? '#ffb547' : grindV ? 'rgba(180,178,189,.7)' : '#b4b2bd'; g.lineWidth = 1.5 * dpr; g.lineJoin = 'round'; g.beginPath();
    const first = Math.max(0, lo - 1);
    for (let i = first; i < pts.length && pts[i][0] <= to + 1000; i++) {
        const x = X(pts[i][0]), y = Y(pts[i][1]);
        if (i === first) { g.moveTo(x, y); continue; }
        const [t0, p0] = pts[i - 1], [t1, p1] = pts[i];
        if (shape !== 'straight' && t1 - t0 >= 400 && Math.abs(p1 - p0) >= 5) {
            for (let k = 1; k < 16; k++) { const f = k / 16; g.lineTo(X(t0 + (t1 - t0) * f), Y(p0 + (p1 - p0) * shapeEase(shape, p1 > p0, f))); }
        }
        g.lineTo(x, y);
    }
    if (showLine && svL.line.on) { g.globalAlpha = svL.line.a; g.stroke(); g.globalAlpha = 1; }
    if (svL.lanes.on) {
        g.globalAlpha = svL.lanes.a;
        if (story) drawStoryLane(g, story, X, w, dpr, from, to);
        else if (leads?.length) drawLeadLane(g, cur.auto, leads, X, w, dpr, from, to);
        else if (clipLane) drawClipLane(g, cur.auto, X, w, dpr, from, to);
        g.globalAlpha = 1;
    }
    // steamytoy Pro: where the AI saw nudity – a pink strip along the top (older scripts without the story only)
    const nu = grindV ? cur.auto?.nudity : null, seenA = grindV ? cur.auto?.ai_seen : null;
    if (!story && !leads?.length && (seenA?.length || nu?.length) && svL.lanes.on) {
        const sh = 6 * dpr, s0 = Math.max(0, Math.floor(from / 1000)), s1 = Math.ceil(to / 1000);
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, w, sh);
        g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
        let lastTxt = '', lastX = -1e9;
        for (let s = s0; s <= s1; s++) {
            const parts = seenA?.[s] ? seenA[s].split('+') : [];
            const x = X(s * 1000), xw = Math.max(1, X((s + 1) * 1000) - x);
            if (parts.length) {
                // one colour lane per body part it saw that second
                parts.forEach((pt, k) => { g.fillStyle = AI_COL[pt] || '#fff'; g.fillRect(x, k * sh / parts.length, xw, sh / parts.length); });
                const txt = parts.join(' + ');
                if (txt !== lastTxt && x - lastX > 70 * dpr && svSpan <= 30000) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(txt, x + 2 * dpr, sh + 11 * dpr); lastX = x; }
                lastTxt = txt;
            } else {
                lastTxt = '';
                if (!seenA?.length && nu?.[s] >= .05) { g.fillStyle = `rgba(255,61,140,${(.25 + .75 * Math.min(1, nu[s])).toFixed(2)})`; g.fillRect(x, 0, xw, sh); }
            }
        }
    }
    // the bodies' movement the AI tracked (cyan) – user: "The blue line is bodies? why is it so weird?". It was scaled to
    // the biggest swing in view (a still moment's jitter filled the height) and ran on across every cut (each clip is
    // tracked on its own). Now: one scale for the whole video, broken at cuts, and in steamygen only where the bodies
    // play – as strong as their share (none in the music's parts)
    const thr = grindV && (svHover || !story) ? cur.auto?.thrust : null;
    if (thr?.length > 1 && svL.bodies.on) {
        g.globalAlpha = svL.bodies.a;
        if (!thr._ref) { const v = thr.map(Math.abs).filter(x => x > 1e-4).sort((x, y) => x - y); thr._ref = Math.max(.02, v[Math.floor(v.length * .95)] || .02); }
        const k0 = Math.max(0, Math.floor(from / 50)), k1 = Math.min(thr.length - 1, Math.ceil(to / 50));
        const cuts = cur.auto?.cuts || [], share = t => { if (!leads?.length) return 1; const l = leads.find(x => t >= x[0] && t < x[1]) || leads[leads.length - 1]; return leadMix(l).w; };
        const midY = topH + (h - topH) / 2, amp = (h - topH) * .4;
        let open = false, alpha = -1, ci = cuts.findIndex(c => c > k0 * 50);
        const flush = () => { if (open) { g.strokeStyle = `rgba(57,243,255,${(.65 * alpha).toFixed(2)})`; g.lineWidth = 1.2 * dpr; g.stroke(); } open = false; };
        for (let k = k0; k <= k1; k++) {
            const t = k * 50, a = Math.round(share(t) * 10) / 10;
            const cut = ci >= 0 && ci < cuts.length && cuts[ci] <= t;
            if (cut) { while (ci < cuts.length && cuts[ci] <= t) ci++; flush(); }
            if (a <= 0) { flush(); continue; }
            if (a !== alpha) { flush(); alpha = a; }
            const x = X(t), y = midY - clamp(thr[k] / thr._ref, -1.2, 1.2) * amp;
            if (!open) { g.beginPath(); g.moveTo(x, y); open = true; } else g.lineTo(x, y);
        }
        flush();
        g.fillStyle = 'rgba(57,243,255,.75)'; g.font = `600 ${9 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
        g.fillText(`bodies' movement${moveLabel(cur.auto?.thrust_src) ? ' · ' + moveLabel(cur.auto?.thrust_src) : ''}`, w - 6 * dpr, h - 6 * dpr); g.textAlign = 'left';
        g.globalAlpha = 1;
    }
    // where the video starts and ends (0.29.1, user: "it's not clear where a video actually starts, i tried to drag it
    // to the left"): outside this round it's dimmed – on repeat the rounds before / after (the script goes on there),
    // else the time before the start and after the end – and the start has a line with "▶ start" (on repeat "↺ start")
    {
        const v = video(), D = isFinite(v.duration) ? v.duration * 1000 : 0;
        if (D > 0 && svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const loop = v.loop && D >= 1000, k = loop ? Math.floor(Math.max(0, now) / D) : 0, a = k * D, e = a + D;
            g.fillStyle = 'rgba(5,4,7,.62)';
            if (X(a) > 0) g.fillRect(0, 0, X(a), h);
            if (X(e) < w) g.fillRect(X(e), 0, w - X(e), h);
            g.font = `600 ${10 * dpr}px Inter, Segoe UI, sans-serif`;
            for (const [t, label] of [[a, loop ? '↺ start' : '▶ start'], [e, loop ? '↺ start' : '■ end']]) {
                const x = Math.round(X(t)) + .5; if (x < -40 * dpr || x > w + 40 * dpr) continue;
                g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x - .5 * dpr, 0, 1.5 * dpr, h);
                g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = t === a ? 'left' : 'right';
                g.fillText(label, x + (t === a ? 5 : -5) * dpr, h - 6 * dpr);
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
    }
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(Math.round(X(now)), 0, Math.max(1, dpr), h);
}
// Drag the script view sideways to move through the video – like pulling the line itself:
// drag left = further into the video. The view shows 10 s, so its full width = 10 s.
// While dragging, the video pauses (the toy rests) and plays on afterwards if it was playing.
// ---- 0.25.0: zoom (mouse wheel, − / +) and height (drag the top edge), both remembered
let svSpan = clamp(+localStorage.getItem('st-sview-span') || 10000, 3000, 60000);
let svHover = false;   // steamygrind: the script line and the bodies' movement only while the mouse is on the view
function applyKeyHints() { $('.app')?.classList.toggle('show-keys', !!S?.playback?.show_keys); }
function svSetSpan(ms) {
    svSpan = clamp(Math.round(ms / 500) * 500, 3000, 60000);
    try { localStorage.setItem('st-sview-span', svSpan); } catch (_) {}
    const sp = $('#sv-span'); if (sp) sp.textContent = (svSpan / 1000) + ' s';
    drawScriptView();
}
function svApplySize() {
    const h = clamp(+localStorage.getItem('st-sview-h') || 64, 40, 300);
    $('#scriptview').style.height = h + 'px';
    svSetSpan(svSpan);
}
function bindScriptZoom() {
    const el = $('#scriptview'), grip = $('#sv-grip');
    el.addEventListener('mouseenter', () => { svHover = true; drawScriptView(); });
    el.addEventListener('mouseleave', () => { svHover = false; drawScriptView(); });
    el.addEventListener('wheel', e => { e.preventDefault(); svSetSpan(svSpan * (e.deltaY > 0 ? 1.2 : 1 / 1.2)); }, { passive: false });
    $('#sv-zin').onclick = e => { e.stopPropagation(); svSetSpan(svSpan / 1.5); };
    // (1.3.22) the layers menu
    $('#sv-layers-b').onclick = e => { e.stopPropagation(); const m = $('#sv-menu'); const open = m.classList.contains('hidden'); m.classList.toggle('hidden', !open); if (open) svLMenu(); };
    $('#sv-layers-b').addEventListener('pointerdown', e => e.stopPropagation());
    $('#sv-menu').addEventListener('pointerdown', e => e.stopPropagation());
    $('#sv-menu').addEventListener('wheel', e => e.stopPropagation());
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#sv-menu, #sv-layers-b')) $('#sv-menu')?.classList.add('hidden'); });
    svLApply();
    $('#sv-zout').onclick = e => { e.stopPropagation(); svSetSpan(svSpan * 1.5); };
    for (const b of [$('#sv-zin'), $('#sv-zout')]) b.addEventListener('pointerdown', e => e.stopPropagation());
    let rs = null;
    grip.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation(); try { grip.setPointerCapture(e.pointerId); } catch (_) {} grip.classList.add('on');
        rs = { y: e.clientY, h: el.getBoundingClientRect().height };
    });
    grip.addEventListener('pointermove', e => {
        if (!rs) return;
        const h = clamp(Math.round(rs.h - (e.clientY - rs.y)), 40, 300);   // up = taller
        el.style.height = h + 'px'; drawScriptView();
    });
    const done = () => { if (!rs) return; rs = null; grip.classList.remove('on'); try { localStorage.setItem('st-sview-h', Math.round(el.getBoundingClientRect().height)); } catch (_) {} drawScriptView(); };
    grip.addEventListener('pointerup', done); grip.addEventListener('pointercancel', done);
    grip.addEventListener('dblclick', e => { e.stopPropagation(); el.style.height = '64px'; try { localStorage.setItem('st-sview-h', 64); } catch (_) {} drawScriptView(); });
}
function bindScriptScrub() {
    const el = $('#scriptview');
    bindScriptZoom();
    let drag = null, raf = 0;
    el.addEventListener('pointerdown', e => {
        const v = video();
        if (e.button !== 0 || !cur || !v.duration) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, t: v.currentTime, playing: !v.paused && !v.ended, target: v.currentTime };
        if (drag.playing) v.pause();
        el.classList.add('dragging');
    });
    el.addEventListener('pointermove', e => {
        if (!drag) return;
        const v = video();
        drag.target = clamp(drag.t - (e.clientX - drag.x) / el.clientWidth * svSpan / 1000, 0, v.duration || 0);
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (drag) v.currentTime = drag.target; });
    });
    const end = e => {
        if (!drag) return;
        const v = video(), d = drag;
        drag = null;
        el.classList.remove('dragging');
        try { el.releasePointerCapture(e.pointerId); } catch (x) {}
        v.currentTime = d.target;
        msg(`${fmt(d.target)}`);
        if (d.playing) v.play().catch(() => {});
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
}
async function onDropped(paths) {
    if (!paths?.length) return;
    if (await libDropped(paths)) return;   // (1.5.0: onto a folder, a folder itself, the queue)
    const p = paths[0];
    if (/\.steamystyle$/i.test(p)) { importStyle(p); return; }
    if (/\.funscript$/i.test(p)) {
        if (!cur) { toast('Open a video first, then drop its funscript onto the player.'); return; }
        try {
            const o = await invoke('attach_script', { path: p, key: cur.info.key });
            cur.script = o.script; cur.settings = o.settings; cur.error = o.error; cur.info.script_source = 'dropped';
            renderScriptInfo(); renderFine(); sync();
            toast(o.error || 'Funscript loaded for this video');
        } catch (e) { fail(e); }
        return;
    }
    if (!isVideo(p)) { toast('steamytoy plays mp4, m4v, webm and mov videos.'); return; }
    openVideo({ path: p });
}

// ------------------------------------------------------------------ settings window
// ---- 1.3.15: the interface size (user on the 4K TV: steamyedit was tiny to read) – the window zooms as a whole.
// 1.3.17 (user: "Keep the app ui size how it was before, but have an option to increase the size if people want"):
// 100 % unless you pick more – no Auto any more (an old "auto" counts as 100 %)
let uiZoomNow = 1;
function uiZoomApply() {
    const st = localStorage.getItem('st-ui-zoom'), v = st && st !== 'auto' ? st : '1', z = +v || 1;
    if (Math.abs(z - uiZoomNow) > .001) { uiZoomNow = z; invoke('ui_zoom', { scale: z }).catch(() => {}); }
    $$('#set-zoom button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
function bindSettings() {
    $('#gear').onclick = openSettings;
    $$('#set-zoom button').forEach(b => b.onclick = () => { localStorage.setItem('st-ui-zoom', b.dataset.v); uiZoomApply(); });
    uiZoomApply();
    $('#closeset').onclick = closeSettings;
    $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeSettings(); });
    $$('#snav button').forEach(b => b.onclick = () => {
        $$('#snav button').forEach(x => x.classList.toggle('on', x === b));
        $$('.spage').forEach(p => p.classList.toggle('on', p.dataset.p === b.dataset.p));
    });
    $('#set-addf').onclick = addFolder;
    $('#ss-skip').onclick = () => closeSSetup();
    $('#ss-done').onclick = () => closeSSetup();
    $('#ssren-x').onclick = () => $('#ssren').classList.remove('on');
    $('#ssren-go').onclick = ssRenameGo;
    $('#set-eagle-script').addEventListener('change', e => { S.library.eagle_script_folder = e.target.value; save(); });
    $('#set-eagle-auto').addEventListener('change', e => { S.library.eagle_auto_folder = e.target.value; save(); });
    $('#set-resync').onclick = () => resync();
    const hk = (id, key) => $(id).onclick = e => {
        e.preventDefault();
        S.stop_keys = S.stop_keys.includes(key) ? S.stop_keys.filter(k => k !== key) : [...S.stop_keys, key];
        save(); renderSettings();
    };
    hk('#hk-pause', 'Pause'); hk('#hk-esc', 'Esc Esc');
    $('#exp-video').onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); };
    $('#exp').onclick = async () => {
        try {
            const p = await invoke('export_settings', { includeVideo: $('#exp-video').classList.contains('s-on') });
            if (p) $('#exp-note').textContent = 'Saved: ' + p;
        } catch (e) { fail(e); }
    };
    $('#imp').onclick = async () => {
        try {
            const s = await invoke('import_settings');
            if (s) { S = s; $('#imp-note').textContent = 'Imported'; renderAllAfterImport(); }
        } catch (e) { fail(e); }
    };
    $('#dev-sim').onchange = e => { S.dev_sim = e.target.value; save(); };
}
function renderAllAfterImport() { renderSwitches(); renderToy(); renderVibe(); renderPatterns(); renderEditor(); renderTriggers(); renderSettings(); setReveal(S.playback.show_script, false); }
function openSettings() { renderSettings(); $('#modal').classList.add('on'); }

// ------------------------------------------------------------------ the first-time setup for a toy (0.21.0)
// The limits it never goes past (whatever plays), a try with the real toy for each, then the toy timing.
let tsu = null;
function openToySetup(name) {
    const t = S.toys[name]; if (!t) return;
    tsu = { name, kind: t.kind === 'stroke' ? 'stroke' : 'vibrate', i: 0 };
    tsu.steps = tsu.kind === 'stroke' ? ['intro', 'range', 'speed', 'timing', 'done'] : ['intro', 'vmax', 'timing', 'done'];
    if (vibeRunning) invoke('vibe_stop').catch(() => {});
    const v = $('#video'); if (v && !v.paused) v.pause();
    $('#modal').classList.remove('on');
    $('#toysetup').classList.add('on');
    renderToySetup();
}
async function tsFlush() { clearTimeout(saveT); await invoke('save_settings', { settings: S }).catch(() => {}); }
function tsFinish(note) {
    const t = S.toys[tsu?.name]; if (t) { t.setup_done = true; save(); }
    $('#toysetup').classList.remove('on'); tsu = null;
    renderToy(); renderFine();
    if (note) toast(note, 5000);
}
function renderToySetup() {
    if (!tsu) return;
    const t = S.toys[tsu.name], step = tsu.steps[tsu.i], nm = shortName(tsu.name), connected = toyName() === tsu.name;
    $('#ts-steps').innerHTML = tsu.steps.map((s, k) => `<i class="${k < tsu.i ? 'done' : k === tsu.i ? 'on' : ''}"></i>`).join('');
    const pc = v => Math.round(v * 100);
    const fld = (id, label, val, min, max, unit = '') => `<div class="field"><div class="top">${label}<b id="${id}-v">${val}${unit}</b></div><input type="range" class="rng acc" id="${id}" min="${min}" max="${max}" value="${val}"></div>`;
    const offline = connected ? '' : `<div class="hint warn-t">${esc(nm)} isn't connected right now – the tries need it. The limits can be set anyway.</div>`;
    let h = '';
    if (step === 'intro') h = `<span class="s-title-sm">Set up ${esc(nm)}</span>
        <span>First a few <b>limits</b> – ${esc(nm)} never goes past them, whatever plays: patterns, videos, steamyscripts, steamyedit. You can try each one with the real toy. Then the <b>toy timing</b>.</span>
        <span>Takes about a minute. Everything can be changed later in <b>Settings → Toys</b>.</span>`;
    if (step === 'vmax') h = `<span class="s-title-sm">How strong at most?</span>
        <span>The strongest ${esc(nm)} ever vibrates. Everything else scales below it. Start lower if you're not sure.</span>
        ${fld('ts-vmax', 'Max vibration', pc(t.max_vibe), 5, 100, ' %')}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-try-v" ${connected ? '' : 'disabled'}>Feel it (1.5 s)</button></div>`;
    if (step === 'range') h = `<span class="s-title-sm">How far can it move?</span>
        <span>The lowest and the highest point ${esc(nm)} may go to. Move each end until it's comfortable – every stroke stays inside.</span>
        ${fld('ts-lo', 'Lowest point', Math.round(t.stroke_min), 0, 100)}${fld('ts-hi', 'Highest point', Math.round(t.stroke_max), 0, 100)}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-go-lo" ${connected ? '' : 'disabled'}>Go to the lowest</button><button class="s-btn" id="ts-go-hi" ${connected ? '' : 'disabled'}>Go to the highest</button><button class="s-btn" id="ts-try-r" ${connected ? '' : 'disabled'}>Try the range (slow)</button></div>`;
    if (step === 'speed') h = `<span class="s-title-sm">How fast at most?</span>
        <span>No move is ever faster – also when a script asks for more (it's checked right before every move). 80 % is a good start; lower it if it's too much.</span>
        ${fld('ts-spd', 'Speed limit', pc(t.speed_limit), 5, 100, ' %')}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-try-s" ${connected ? '' : 'disabled'}>Try it (3 strokes)</button></div>`;
    if (step === 'timing') h = `<span class="s-title-sm">Toy timing</span>
        <span>Bluetooth and the toy's motor make it a little late. The <b>sync test</b> finds the exact value in about 30 seconds: you tap along to a beat while the toy plays it. You can also do it later – Settings → Toys or the Timing card in steamygen.</span>
        <div class="ts-try"><button class="s-btn s-btn-primary" id="ts-sync" ${connected ? '' : 'disabled'}>Do the sync test now</button></div>`;
    if (step === 'done') h = `<span class="s-title-sm">${esc(nm)} is set up</span>
        <div class="ts-sum">${tsu.kind === 'stroke'
            ? `<span>Range</span><span>${Math.round(t.stroke_min)} – ${Math.round(t.stroke_max)}</span><span>Speed limit</span><span>${pc(t.speed_limit)} %</span>`
            : `<span>Max vibration</span><span>${pc(t.max_vibe)} %</span>`}<span>Toy timing</span><span>${fmtMs(t.latency_ms ?? 0)}</span></div>
        <span>Change any of it in <b>Settings → Toys</b> – <i>Set up again</i> there runs this once more. Parts of a bar that these limits lock are marked in amber.</span>`;
    $('#ts-body').innerHTML = h;
    $$('#ts-body input[type=range]').forEach(el => setRange(el, el.value));
    const last = tsu.i === tsu.steps.length - 1;
    $('#ts-next').textContent = step === 'intro' ? 'Start' : last ? 'Finish' : step === 'timing' ? 'Later – next' : 'Next';
    $('#ts-back').classList.toggle('hidden', tsu.i === 0 || last);
    $('#ts-skip').classList.toggle('hidden', step !== 'intro');
    // the bars
    const bind = (id, apply, label = v => v) => { const el = $('#' + id); if (!el) return; el.addEventListener('input', () => { apply(+el.value); setRange(el, el.value); $('#' + id + '-v').textContent = label(+el.value); save(); }); };
    bind('ts-vmax', v => t.max_vibe = v / 100, v => v + ' %');
    bind('ts-spd', v => t.speed_limit = v / 100, v => v + ' %');
    bind('ts-lo', v => { t.stroke_min = Math.min(v, t.stroke_max - 5); $('#ts-lo').value = t.stroke_min; }, () => Math.round(t.stroke_min));
    bind('ts-hi', v => { t.stroke_max = Math.max(v, t.stroke_min + 5); $('#ts-hi').value = t.stroke_max; }, () => Math.round(t.stroke_max));
    // the tries
    const tryIt = async (cmd, args) => { await tsFlush(); invoke(cmd, args).catch(e => toast(String(e))); };
    $('#ts-try-v') && ($('#ts-try-v').onclick = () => tryIt('toy_try_vibe', { level: t.max_vibe }));
    $('#ts-go-lo') && ($('#ts-go-lo').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_min, strokes: 0 }));
    $('#ts-go-hi') && ($('#ts-go-hi').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_max, hi: t.stroke_max, strokes: 0 }));
    $('#ts-try-r') && ($('#ts-try-r').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 2 }));
    $('#ts-try-s') && ($('#ts-try-s').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 3 }));
    $('#ts-sync') && ($('#ts-sync').onclick = async () => { await tsFlush(); tsFinish(); openCalib(); });
}
function bindToySetup() {
    $('#ts-next').onclick = () => { if (!tsu) return; if (tsu.i >= tsu.steps.length - 1) { tsFinish(`${shortName(tsu.name)} is set up – change it any time in Settings → Toys`); return; } tsu.i++; renderToySetup(); };
    $('#ts-back').onclick = () => { if (!tsu || !tsu.i) return; tsu.i--; renderToySetup(); };
    $('#ts-skip').onclick = () => tsFinish('Kept the defaults – set it up any time in Settings → Toys');
}
function closeSettings() { $('#modal').classList.remove('on'); renderToy(); renderVibe(); }
function renderSettings() {
    renderSwitches();
    // toys
    const entries = Object.entries(S.toys);
    $('#set-toys').innerHTML = entries.length ? entries.map(([n, t], i) => `
        <div class="sgroup" style="padding-top:10px">
            <div class="mytoy" style="padding:0"><div class="ic">${icon(t.kind === 'stroke' ? 'i-stroke' : 'i-wave')}</div>
                <div class="what">${esc(n)}<small>${t.kind === 'stroke' ? 'Stroke' : 'Vibrate'} · ${/gush 2|handy 2 pro/i.test(n) ? 'tested' : 'untested'} · last connected ${esc(when(t.last_connected))}</small></div>
                <button class="s-btn s-btn-ghost" data-setup="${esc(n)}">Set up again</button>
                <button class="s-btn s-btn-ghost" data-forget="${esc(n)}">Forget</button></div>
            <div class="field"><div class="top">Toy timing<b>${fmtMs(t.latency_ms ?? 0)}</b></div><input type="range" class="rng" min="-400" max="200" step="5" data-toy="${i}" data-k="latency_ms" value="${t.latency_ms ?? 0}"></div>
            ${t.kind === 'stroke' ? `
                <div class="field"><div class="top">Lowest point<b>${Math.round(t.stroke_min)}</b></div><input type="range" class="rng" min="0" max="100" data-toy="${i}" data-k="stroke_min" value="${t.stroke_min}"></div>
                <div class="field"><div class="top">Highest point<b>${Math.round(t.stroke_max)}</b></div><input type="range" class="rng" min="0" max="100" data-toy="${i}" data-k="stroke_max" value="${t.stroke_max}"></div>
                <div class="field"><div class="top">Speed limit<b>${Math.round(t.speed_limit * 100)} %</b></div><input type="range" class="rng" min="5" max="100" data-toy="${i}" data-k="speed_limit" value="${t.speed_limit * 100}"></div>`
            : `<div class="field"><div class="top">Max vibration<b>${Math.round(t.max_vibe * 100)} %</b></div><input type="range" class="rng" min="5" max="100" data-toy="${i}" data-k="max_vibe" value="${t.max_vibe * 100}"></div>`}
            ${t.has_air ? airBox(n, t) : ''}
        </div>`).join('') : '<div class="hint">No toys yet. Toys you connect show up here with their safety caps.</div>';
    bindAirBoxes();
    $$('#set-toys input[data-toy]').forEach(el => {
        setRange(el, el.value);
        el.addEventListener('input', () => {
            const [n, t] = entries[+el.dataset.toy], k = el.dataset.k, v = +el.value;
            if (k === 'latency_ms') t[k] = v;
            else if (k === 'speed_limit' || k === 'max_vibe') t[k] = v / 100;
            else if (k === 'stroke_min') t[k] = Math.min(v, t.stroke_max - 5);
            else t[k] = Math.max(v, t.stroke_min + 5);
            setRange(el, el.value);
            el.previousElementSibling.querySelector('b').textContent = k === 'latency_ms' ? fmtMs(v) : k === 'speed_limit' || k === 'max_vibe' ? v + ' %' : Math.round(t[k]);
            save();
        });
    });
    $$('#set-toys [data-setup]').forEach(b => b.onclick = () => openToySetup(b.dataset.setup));
    $$('#set-toys [data-forget]').forEach(b => b.onclick = () => {
        const n = b.dataset.forget; delete S.toys[n]; invoke('toy_forget', { name: n }); renderSettings(); renderToy();
    });
    renderSettingsLibrary();
    $('#hk-pause').classList.toggle('s-on', S.stop_keys.includes('Pause'));
    $('#hk-esc').classList.toggle('s-on', S.stop_keys.includes('Esc Esc'));
    $('#set-paths').innerHTML = `${esc(dataDir)}\\settings.json<br>${esc(dataDir)}\\library.db`;
    $('#about-ver').textContent = `Version ${version} alpha${portable ? ' · Portable (no installation)' : ''}`;
    renderPrivacy();
    $('#dev-sim').value = S.dev_sim || '';
}
// ------------------------------------------------------------------ 1.4.2 – the air pump (Lovense Max / Max 2)
// (user: "Does the Lovense max 2 work well with our setup?" → "Yes, plan it" → "I have ordered it now"). The toy's card in
// Settings → Toys: a switch (off), the top level 1–3, what it follows, Try it. Every second while a video plays the page
// asks for the level the music wants – the rules (top level, a change at most every 2.5 s, 30 s squeezed then 10 s let
// go, let go when the page goes quiet, every stop lets go) are in Rust, right before Bluetooth (toy.rs AirGate).
let airLast = -1, airNow = 0, airTryUntil = 0;
function airBox(n, t) {
    const seg = (k, opts, cur) => `<div class="seg" data-air-seg="${esc(n)}" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<div class="air-box${t.air_on ? ' on' : ''}">
        <div class="air-h"><b>Air pump</b><em>new · not tried with a real toy yet</em></div>
        <label class="s-switch${t.air_on ? ' s-on' : ''}" data-air-on="${esc(n)}"><i></i>Let steamytoy use the air pump</label>
        ${t.air_on ? `<div class="air-row"><span>At most</span>${seg('air_top', [[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 3']], t.air_top || 1)}</div>
        <div class="air-row"><span>It follows</span>${seg('air_mode', [['', 'Big moments'], ['intensity', 'The intensity']], t.air_mode || '')}</div>
        <div class="hint">${(t.air_mode || '') === 'intensity' ? 'Squeezes more where the script is busy – works with every script.' : 'Build-ups tighten it, drops squeeze it, calm parts let go (steamyscripts – a funscript follows its intensity).'}
          A video with a suction script (<i>Clip.suck.funscript</i>) is followed instead.
          It changes at most every few seconds, lets go after 30 s squeezed, and <b>Stop</b> (Pause · Esc Esc) lets go at once.</div>
        <div class="air-row"><button class="s-btn" data-air-try="${esc(n)}">Try it – 3 s at level 1</button><span class="air-now" id="air-now"></span></div>` : ''}
    </div>`;
}
function bindAirBoxes() {
    $$('[data-air-on]').forEach(l => l.onclick = e => {
        e.preventDefault(); const t = S.toys[l.dataset.airOn]; if (!t) return;
        t.air_on = !t.air_on; if (!t.air_top) t.air_top = 1; save(); renderSettings();
        if (t.air_on) toast('Air pump on – the sleeve tightens around you. Start at level 1; Stop lets go at once.', 7000);
        else invoke('toy_air', { level: 0 }).catch(() => {});
    });
    $$('[data-air-seg] button').forEach(b => b.onclick = () => {
        const g = b.parentElement, t = S.toys[g.dataset.airSeg]; if (!t) return;
        t[g.dataset.k] = g.dataset.k === 'air_top' ? +b.dataset.v : b.dataset.v; save(); renderSettings();
    });
    $$('[data-air-try]').forEach(b => b.onclick = async () => {
        if (toyName() !== b.dataset.airTry) { toast('Connect it first – the try needs the toy'); return; }
        await invoke('save_settings', { settings: S }).catch(() => {});
        airTryUntil = Date.now() + 3000; airTick();
    });
}
/** the level the music wants now: song parts (Big moments) or the script's intensity around now */
function airWant(t, ms) {
    // (1.4.4) the video has a suction script (Clip.suck.funscript – A1): the air pump follows it, whatever is picked below
    const sk = cur?.suck;
    if (sk?.length) {
        let i = sk.findIndex(q => q[0] > ms); if (i < 0) i = sk.length; const a = sk[Math.max(0, i - 1)], b = sk[Math.min(sk.length - 1, i)];
        const pos = !a ? 0 : b === a ? a[1] : a[1] + (b[1] - a[1]) * clamp((ms - a[0]) / Math.max(1, b[0] - a[0]), 0, 1);
        return Math.min(t.air_top || 1, Math.round(pos / 100 * 3));
    }
    const top = t.air_top || 1, all = scriptParts(cur), KNOWN = ['drop', 'build-up', 'pump', 'groove', 'break', 'calm'];
    const secs = all.some(s => KNOWN.includes(s[0])) ? all : null;   // a funscript's chapters count when they're named like song parts
    if ((t.air_mode || '') !== 'intensity' && secs?.length) {
        const s = ms / 1000, sec = secs.find(x => s >= x[1] && s < x[2]);
        if (!sec) return 0;
        const p = (s - sec[1]) / Math.max(.1, sec[2] - sec[1]);
        return Math.min(top, sec[0] === 'drop' ? 3 : sec[0] === 'build-up' ? (p > .6 ? 2 : 1) : sec[0] === 'pump' ? 1 : 0);
    }
    const pts = cur?.script?.points; if (!pts?.length) return 0;
    const a = ms - 4000, b = ms + 4000, win = pts.filter(q => q[0] >= a && q[0] <= b);
    if (win.length < 2) return 0;
    let lvl;
    if (cur?.auto?.toy === 'vibrate') {   // a vibration steamyscript: its points are levels
        const m = win.reduce((x, q) => x + q[1], 0) / win.length;
        lvl = m < 30 ? 0 : m < 50 ? 1 : m < 70 ? 2 : 3;
    } else {                              // a stroke script: how fast it moves (pos units a second)
        let d = 0; for (let i = 1; i < win.length; i++) d += Math.abs(win[i][1] - win[i - 1][1]);
        const sp = d / Math.max(.5, (win[win.length - 1][0] - win[0][0]) / 1000);
        lvl = sp < 60 ? 0 : sp < 150 ? 1 : sp < 260 ? 2 : 3;
    }
    return Math.min(top, lvl);
}
function airTick() {
    const n = toyName(), t = n && S.toys[n];
    if (!t?.has_air || !t.air_on || toy?.state !== 'connected') { if (airLast > 0 && T) invoke('toy_air', { level: 0 }).catch(() => {}); airLast = 0; return; }
    if (cur && cur.suckKey !== cur.info?.key) { const c = cur; c.suckKey = c.info?.key; c.suck = null; if (c.info?.video_path) invoke('funscript_axis', { videoPath: c.info.video_path, axis: 'suck' }).then(p => { c.suck = p || null; }).catch(() => {}); }
    const v = video(), testing = calibOn || $('#toysetup')?.classList.contains('on');
    const playing = cur && v && !v.paused && !v.ended && !testing && ['fun', 'edit', 'k4'].some(x => $('#v-' + x)?.classList.contains('on'));
    const level = Date.now() < airTryUntil ? 1 : playing ? airWant(t, v.currentTime * 1000 + 1500)   /* the pump needs a moment to fill: it looks 1.5 s ahead, so a squeeze lands on the drop */ : 0;
    airLast = level;
    invoke('toy_air', { level }).then(now => { airNow = now; const el = $('#air-now'); if (el) el.textContent = now ? `now: level ${now}` : 'now: off'; }).catch(() => {});
}
setInterval(airTick, 1000);
// ---- Privacy & data, About links, licenses, first start
const WELCOME_VERSION = 1;
const fmtBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const PV_FOLDER = { settings: 'data', library: 'data', history: 'data', thumbs: 'data', autogen: 'data', soundcache: 'data', logs: 'logs', webview: 'webview' };
async function renderPrivacy() {
    const list = $('#pv-list');
    if (!list) return;
    let items;
    try { items = await invoke('data_info'); } catch (e) { list.innerHTML = `<div class="pv-row"><span class="hint">${esc(String(e))}</span></div>`; return; }
    invoke('library_folders').then(fs => $('#pv-eagle').classList.toggle('hidden', !fs.some(f => f.eagle))).catch(() => {});
    const total = items.reduce((s, i) => s + i.bytes, 0);
    $('#pv-total').textContent = 'in total ' + fmtBytes(total);
    list.innerHTML = items.map(i => {
        const empty = !i.bytes && !/[1-9]/.test(i.count);
        const amt = [i.count, i.bytes ? fmtBytes(i.bytes) : (i.id === 'history' ? '' : 'empty')].filter(Boolean).join(' · ');
        return `<div class="pv-row${empty ? ' pv-empty' : ''}">
            <div class="pv-info"><b>${esc(i.name)}</b><span>${esc(i.what)}</span><span class="path" title="${esc(i.path)}">${esc(i.path)}</span></div>
            <div class="pv-amt">${esc(amt)}</div>
            <div class="pv-act"><button class="s-btn s-btn-ghost" data-pv-open="${i.id}">Open</button><button class="s-btn s-btn-danger" data-pv-del="${i.id}" data-note="${esc(i.delete_note)}" ${empty ? 'disabled' : ''}>Delete</button></div>
        </div>`;
    }).join('');
    $$('#pv-list [data-pv-open]').forEach(b => b.onclick = () => invoke('open_link', { target: PV_FOLDER[b.dataset.pvOpen] }).catch(fail));
    $$('#pv-list [data-pv-del]').forEach(b => b.onclick = () => askThenDelete(b, b.dataset.pvDel, b.dataset.note));
}
// two-step delete: the first click turns the button into "Sure?" (with what it does), the second deletes
function askThenDelete(btn, id, note) {
    if (!btn.classList.contains('sure')) {
        $$('.s-btn.sure').forEach(x => { x.classList.remove('sure'); x.textContent = x.dataset.label; });
        btn.dataset.label = btn.textContent;
        btn.classList.add('sure'); btn.textContent = id === 'all' ? 'Click again to delete everything' : 'Sure? Click again';
        toast(note, 5000);
        clearTimeout(btn._t); btn._t = setTimeout(() => { btn.classList.remove('sure'); btn.textContent = btn.dataset.label; }, 5000);
        return;
    }
    clearTimeout(btn._t);
    invoke('data_clear', { id }).then(async () => {
        if (id === 'settings' || id === 'all') { toast('Deleted. steamytoy starts fresh.'); setTimeout(() => location.reload(), 900); return; }
        toast('Deleted.');
        if (id === 'library' || id === 'thumbs' || id === 'history') await loadLibrary();
        renderPrivacy();
    }).catch(fail);
}
function bindPrivacy() {
    $('#pv-folder').onclick = () => invoke('open_link', { target: 'data' }).catch(fail);
    $('#pv-backup').onclick = () => $('#exp').click();
    $('#pv-all').onclick = e => askThenDelete(e.currentTarget, 'all', 'Deletes everything listed here – settings, library, play history, thumbnails, sound analysis, logs, the window cache and, where there, Pro’s results and models, deleted steamyscripts and steamyedit backups. Your videos and scripts stay.');
    $$('[data-link]').forEach(b => b.onclick = () => invoke('open_link', { target: b.dataset.link }).catch(fail));
    invoke('links').then(l => { if (l.github) $$('[data-link="github"]').forEach(b => b.classList.remove('hidden')); }).catch(() => {});
    $('#ab-lic').onclick = openLicenses;
    $('#lic-close').onclick = () => $('#licwin').classList.remove('on');
    $('#licwin').addEventListener('mousedown', e => { if (e.target.id === 'licwin') $('#licwin').classList.remove('on'); });
    $('#ab-welcome').onclick = () => { closeSettings(); showWelcome(); };
    // the guides again (0.23.3): the toy setup for the connected toy (or the one used last), steamyedit's start window
    $('#ab-toysetup').onclick = () => {
        const name = toy?.state === 'connected' && toy?.toy?.name ? toy.toy.name
            : Object.entries(S.toys || {}).sort((a, b) => (b[1].last_connected || 0) - (a[1].last_connected || 0))[0]?.[0];
        if (!name) { toast('Connect a toy first – the setup is made for it'); return; }
        if (toy?.state !== 'connected') toast(`${name} isn't connected – the setup works, but the tries need the toy`, 5000);
        openToySetup(name);
    };
    $('#ab-new').onclick = () => { closeSettings(); openWhatsNew(); };
    $('#upd-now').onclick = checkUpdateNow;
    $('#upd-pill').onclick = $('#upd-get').onclick = () => invoke('open_link', { target: 'releases' }).catch(fail);
    $('#wn-ok').onclick = closeWhatsNew;
    $('#wel-ok').onclick = () => { S.welcome = WELCOME_VERSION; save(); $('#welcome').classList.remove('on'); };
    $$('#snav button[data-p="privacy"]').forEach(b => b.addEventListener('click', renderPrivacy));
}
async function openLicenses() {
    $('#licwin').classList.add('on');
    const pre = $('#lic-text');
    if (pre.dataset.loaded) return;
    try { pre.textContent = await (await fetch('licenses.txt')).text(); pre.dataset.loaded = '1'; }
    catch (e) { pre.textContent = 'The license list could not be loaded: ' + e; }
}
function showWelcome() { $('#welcome').classList.add('on'); }
/** One window at a time (0.23.4): windows that open by themselves (the toy setup, What's new) wait until the window
 *  in front (the welcome, Settings, another question) is closed – they never stack on top of each other. */
function afterModals(fn) {
    const busy = () => !!document.querySelector('.modal.on');
    if (!busy()) { fn(); return; }
    const t = setInterval(() => { if (!busy()) { clearInterval(t); setTimeout(() => busy() ? afterModals(fn) : fn(), 250); } }, 300);
}

// ------------------------------------------------------------------ optional update check (update.rs)
let updInfo = null;
function renderUpdate() {
    const i = updInfo, on = !!S?.updates?.check;
    const newer = on && !!i?.newer;
    $('#upd-pill').classList.toggle('hidden', !newer);
    if (newer) $('#upd-pill-t').textContent = `Update ${i.latest}`;
    $('#upd-get').classList.toggle('hidden', !i?.newer);
    const when = i?.checked ? `checked ${ago(i.checked)}` : 'not checked yet';
    $('#upd-status').innerHTML = !i ? '' : i.error ? `<span class="warn-t">⚠ Warning:</span> ${esc(i.error)} · ${when}`
        : i.newer ? `<span class="ok-t">●</span> steamytoy ${esc(i.latest)} is out · ${when}`
        : i.latest ? `You have the newest version (${esc(i.latest)}) · ${when}` : (on ? when : 'Off – steamytoy doesn\'t go online');
    // (1.4.12) a new version: a notice at each start until you update – or tick "Don't show again" (for that version; the
    // Update button at the top stays). It was one short toast, once – easy to miss.
    if (newer && S.updates.notified !== i.latest && updNoteFor !== i.latest) {
        updNoteFor = i.latest;
        setTimeout(() => afterModals(() => showUpdNote(i.latest)), 1200);
    }
}
let updNoteFor = '';
function showUpdNote(v) {
    const el = $('#upd-note'); if (!el || S.updates.notified === v) return;
    $('#un-t').textContent = `steamytoy ${v} is out`;
    $('#un-never').checked = false;
    $('#un-never-t').textContent = `Don't show again for ${v}`;
    el.classList.remove('hidden');
    const close = () => {
        if ($('#un-never').checked) { S.updates.notified = v; save(); }
        el.classList.add('hidden');
    };
    $('#un-x').onclick = $('#un-later').onclick = close;
    $('#un-get').onclick = () => { close(); invoke('open_link', { target: 'releases' }).catch(fail); };
}
async function checkUpdateNow() {
    $('#upd-status').textContent = 'Asking GitHub…';
    try { updInfo = await invoke('check_update'); } catch (e) { fail(e); }
    renderUpdate();
}

// ------------------------------------------------------------------ what's new (whatsnew.js)
const cmpVer = (a, b) => {
    const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0), pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
    return 0;
};
// the list from whatsnew.js – empty if that file is missing or broken (it must never stop steamytoy from starting)
const wnList = () => (typeof WHATS_NEW !== 'undefined' && Array.isArray(WHATS_NEW) ? WHATS_NEW : []);
const appVersion = () => version || wnList()[0]?.v || '';   // the browser demo has no real version
/** Once after updating: a big update opens the window, a small one only says so. A first start shows the welcome instead. */
function maybeWhatsNew() {
    const cur = appVersion();
    if ((S.welcome || 0) < WELCOME_VERSION) { S.whats_new_seen = cur; save(); return; }   // brand new: nothing is "new"
    const since = S.whats_new_seen || '0.5.2';                                            // used steamytoy before this window existed
    if (cmpVer(cur, since) <= 0) return;
    const unseen = wnList().filter(e => cmpVer(e.v, since) > 0);
    // the window opens only for lines you haven't seen yet – during the alpha one entry is renamed with every build,
    // so a new version number alone (same lines) only gets the short note
    let seen = null; try { seen = JSON.parse(localStorage.getItem('st-wn-items') || 'null'); } catch (e) {}
    const all = wnList().flatMap(e => e.items);
    if (!Array.isArray(seen)) seen = cmpVer(since, '0.21.0') >= 0 ? all : [];   // (from before this check: a recent build has shown this list already)
    const fresh = unseen.some(e => e.notify && e.items.some(t => !seen.includes(t)));
    try { localStorage.setItem('st-wn-items', JSON.stringify([...new Set([...seen, ...all])].slice(-200))); } catch (e) {}
    if (fresh) afterModals(() => openWhatsNew(since));
    else { S.whats_new_seen = cur; save(); setTimeout(() => toast(`steamytoy updated to ${cur} – Settings → About → What's new`, 6000), 1200); }
}
function openWhatsNew(since = null) {
    const entry = e => {
        const isNew = since && cmpVer(e.v, since) > 0;
        const date = new Date(e.date + 'T12:00:00').toLocaleDateString();
        return `<div class="wn-entry${isNew ? ' new' : ''}"><div class="wn-head"><b>${esc(e.v)}</b><span>${esc(date)}</span>${isNew ? '<em>NEW</em>' : ''}</div>
            <ul>${e.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
    };
    // what's new for you plus the latest few; older ones folded away
    const recent = Math.max(3, wnList().filter(e => since && cmpVer(e.v, since) > 0).length);
    $('#wn-ver').textContent = `Version ${appVersion()} alpha`;
    $('#wn-list').innerHTML = wnList().slice(0, recent).map(entry).join('');
    const older = wnList().slice(recent), more = $('#wn-more'), box = $('#wn-older');
    box.innerHTML = older.map(entry).join(''); box.classList.add('hidden');
    more.classList.toggle('hidden', !older.length);
    const label = () => more.textContent = `${box.classList.contains('hidden') ? '▸' : '▾'} Earlier versions (${older.length})`;
    label(); more.onclick = () => { box.classList.toggle('hidden'); label(); };
    $('#whatsnew').classList.add('on');
    $('#whatsnew .wnbox').scrollTop = 0;
}
function closeWhatsNew() {
    $('#whatsnew').classList.remove('on');
    if (cmpVer(appVersion(), S.whats_new_seen || '0') > 0) { S.whats_new_seen = appVersion(); save(); }
}

// ---- steamyscript file name
const autoSuffix = () => { const s = (S?.library?.auto_suffix || '').trim(); return !s || s.toLowerCase() === 'steamytoy-auto-script' ? scriptWord() : s; };
const cleanSuffix = v => v.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().replace(/\.+$/, '').trim();
// ------------------------------------------------------------------ steamyedit: where new scripts go (0.23.0)
function renderEditDir() {
    const d = S?.library?.edit_save_dir || '';
    $$('[data-edir] [data-d]').forEach(b => b.classList.toggle('on', (b.dataset.d === 'pick') === !!d));
    $$('.ed-dir-path').forEach(p => p.innerHTML = d ? `Save as… starts in <b style="color:#fff">${esc(d)}</b>` : 'Save as… starts in the video\'s folder, with the video\'s name.');
}
document.addEventListener('click', async e => {
    const b = e.target.closest?.('[data-edir] [data-d]'); if (!b || !S?.library) return;
    if (b.dataset.d === 'video') S.library.edit_save_dir = '';
    else { const f = await invoke('pick_folder', { title: 'Choose the folder for new scripts from steamyedit' }); if (!f) return; S.library.edit_save_dir = f; }
    save(); renderEditDir();
});
// ------------------------------------------------------------------ Eagle: where new scripts go (0.25.2)
async function renderEagleDest() {
    const box = $('#set-eagle-dest'); if (!box || !S?.library) return;
    let trees = []; try { trees = await invoke('library_eagle_trees') || []; } catch (_) {}
    box.classList.toggle('hidden', !trees.length);
    if (!trees.length) return;
    const flat = []; const walk = (fs, d) => fs.forEach(f => { flat.push({ id: f.id, name: f.name, d }); walk(f.children || [], d + 1); }); trees.forEach(t => walk(t.folders || [], 0));
    const opts = (auto, sel) => auto.map(([v, l]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('')
        + '<option disabled>──────────</option>' + flat.map(f => `<option value="${esc(f.id)}"${f.id === sel ? ' selected' : ''}>${'  '.repeat(f.d)}${esc(f.name)}</option>`).join('');
    const hasFun = flat.find(f => /^funscripts?$/i.test(f.name.trim())), hasAuto = flat.find(f => /^steamyscripts?$/i.test(f.name.trim()));
    $('#set-eagle-script').innerHTML = opts([['', hasFun ? `${hasFun.name} (found)` : 'A folder called “Funscripts” (none yet: the video\'s folder)'], ['video', "The video's own folder"]], S.library.eagle_script_folder || '');
    $('#set-eagle-auto').innerHTML = opts([['', hasAuto ? `${hasAuto.name} (found)` : 'A new folder “steamyscripts”'], ['video', "The video's own folder"]], S.library.eagle_auto_folder || '');
}
// ------------------------------------------------------------------ 1.3.26 – steamyscripts: where, how named, again, what's made
// (user: "We have to have a robust naming system and maybe a setup with options for people" → the mock-up → "build it").
// One form, drawn twice: the first-start setup (with an example folder) and Settings → Library. Eagle isn't offered
// here (user: "Eagle should be only got me and me only") – Eagle videos keep theirs in Eagle, its box stays as it was.
const SS_TAKEN = ['vibe', 'stroke', 'pro', 'gen', 'beat', 'grind', 'funscript', 'steamyproscript'];
const ssL = () => S.library;
const ssKinds = () => (ssL().make_kinds?.length ? ssL().make_kinds : [wantedKind()]);
const ssEngs = () => (ssL().make_engines?.length ? ssL().make_engines : [isPro() ? 'pro' : 'classic']).filter(e => e !== 'pro' || (proOk() && !proHidden()));
function ssWord(pro) {
    const own = ssL().auto_names === 'own' && (ssL().auto_suffix || '').trim() && !SS_TAKEN.includes(ssL().auto_suffix.trim().toLowerCase()) ? ssL().auto_suffix.trim() : '';
    return own ? (pro ? own + ' pro' : own) : (pro ? 'steamyproscript' : 'steamyscript');
}
const SS_KW = { vibrate: 'vibe', stroke: 'stroke' };
/** the files `video` would get – like the Rust side names them */
function ssFiles(video, hasReal) {
    const L = ssL(), kinds = ssKinds(), engs = ssEngs(), out = [];
    const mainK = kinds.includes(L.auto_main_kind || 'vibrate') ? (L.auto_main_kind || 'vibrate') : kinds[0];
    const mainE = engs.includes(L.auto_main || 'pro') ? (L.auto_main || 'pro') : engs[0];
    for (const k of kinds) for (const e of engs) {
        const pro = e === 'pro'; let nm = `${video} ${ssWord(pro)} ${SS_KW[k]}.funscript`, all = false;
        if (L.auto_names === 'players' && L.auto_place !== 'folder' && !hasReal && k === mainK && e === mainE) { nm = `${video}.funscript`; all = true; }
        // (1.4.4) a vibrator version that doesn't get the video's name: Clip.vib.funscript – what players use for vibrators
        else if (L.auto_names === 'players' && L.auto_place !== 'folder' && k === 'vibrate' && !out.some(f => f.vib)) { nm = `${video}.vib.funscript`; all = true; out.push({ nm, pro, all, vib: true }); continue; }
        out.push({ nm, pro, all });
    }
    return out;
}
function ssForm(el) {
    // (1.4.1, user: "The popup design is really bad") – one row per question: the question on the left, its choices on
    // the right; the three names as full rows with their file name, not three squeezed cards
    const L = ssL(), proOn = proOk() && !proHidden();
    const kinds = ssKinds(), engs = ssEngs(), ow = (L.auto_suffix || '').trim();
    const owTaken = SS_TAKEN.includes(ow.toLowerCase());
    const seg = (q, opts, cur) => `<div class="seg" data-ssq="${q}">${opts.map(([v, t]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const tog = (k, on, t, sub) => `<button class="ss-tog${on ? ' on' : ''}" data-ssw="${k}"><i></i><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
    const opt = (v, t, sub, file, tag) => `<div class="ss-opt${(L.auto_names || '') === v ? ' on' : ''}" data-ssn="${v}" role="button" tabindex="-1"><i class="rad"></i>
        <span class="t"><b>${t}${tag ? ` <em class="${tag[0]}">${tag[1]}</em>` : ''}</b><small>${sub}</small></span><code>${file}</code></div>`;
    const both = (kinds.length > 1 || engs.length > 1) && L.auto_names === 'players';
    const row = (q, sub, body) => `<div class="ss-row"><div class="ss-l"><b>${q}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="ss-r">${body}</div></div>`;
    el.innerHTML =
      row('Where they go', '', `${seg('auto_place', [['', 'Next to the video'], ['folder', 'One folder of mine']], L.auto_place === 'folder' ? 'folder' : '')}
        ${L.auto_place === 'folder' ? `<div class="ss-path"><code>${esc(L.auto_dir || 'no folder picked yet')}</code><button class="s-btn" data-ssdir>Change…</button></div>` : ''}
        <span class="hint">${L.auto_place === 'folder' ? 'All in one folder – your video folders stay as they are. Other players won\'t find them there.' : 'Beside each video, like a funscript.'}</span>`)
    + row('How they\'re named', 'after the video\'s name', `<div class="ss-opts">
        ${opt('', 'steamytoy style', 'Clear at a glance which is which.', 'Clip steamyscript vibe.funscript', ['rec', 'recommended'])}
        ${opt('players', 'Works in other players', 'A video without a funscript gets yours under its own name – every player loads it.', 'Clip.funscript')}
        ${opt('own', 'Your own word', 'Instead of “steamyscript”.', `Clip <input data-ssword maxlength="30" spellcheck="false" value="${esc(ow && ow.toLowerCase() !== 'steamyscript' ? ow : '')}" placeholder="myscript"> vibe.funscript`)}</div>
        ${L.auto_names === 'own' && owTaken ? `<span class="bad">“${esc(ow)}” is taken – steamytoy uses it itself. Pick another word.</span>` : ''}
        ${L.auto_names === 'players' && L.auto_place === 'folder' ? '<span class="bad">This needs <b>Next to the video</b> – other players look there.</span>' : ''}
        ${both ? `<div class="ss-main"><span>Gets the video's name:</span>${engs.length > 1 ? seg('auto_main', [['pro', 'steamyproscript'], ['classic', 'steamyscript']], L.auto_main || 'pro') : ''}${kinds.length > 1 ? seg('auto_main_kind', [['vibrate', 'vibrator'], ['stroke', 'stroker']], L.auto_main_kind || 'vibrate') : ''}</div>` : ''}`)
    + row('Making one again', 'same video, same toy', `${seg('auto_again', [['', 'Replace it'], ['keep', 'Keep both']], L.auto_again === 'keep' ? 'keep' : '')}
        <span class="hint">${L.auto_again === 'keep' ? 'The new one gets its style\'s name: <code>Clip steamyscript vibe – Wild</code>. The newest plays.' : 'The old one goes to <b>deleted steamyscripts</b> – you can get it back.'}</span>`)
    + (el.dataset.ssf === 'setup' ? row('Every new video', 'how it feels in the sidebar', `${seg('reset_feel', [['1', 'Starts with the default feel'], ['0', 'Keeps my last changes']], resetFeel() ? '1' : '0')}
        <span class="hint">${resetFeel() ? 'What you change in the sidebar is for that video – the next one starts fresh.' : 'What you change in the sidebar is kept for your toy, for every video.'} Also in Settings → Playback.</span>`) : '')
    + row('What\'s made', 'the queue starts with this', `<div class="ss-togs">${tog('k:vibrate', kinds.includes('vibrate'), 'For vibrators')}${tog('k:stroke', kinds.includes('stroke'), 'For strokers')}
        ${tog('e:classic', engs.includes('classic'), 'steamyscript', 'Classic · from the music')}${proOn ? tog('e:pro', engs.includes('pro'), 'steamyproscript', 'Pro · the AI watches') : ''}</div>`);
    const redraw = () => { save(); lqSet = null; ssRenderAll(); };
    $$('[data-ssq] button', el).forEach(b => b.onclick = () => { const q = b.parentElement.dataset.ssq; if (q === 'reset_feel') { S.playback.reset_feel = b.dataset.v === '1'; save(); renderSwitches?.(); ssRenderAll(); return; } L[q] = b.dataset.v; redraw(); });
    $$('[data-ssn]', el).forEach(b => b.onclick = e => {
        if (e.target.matches('input')) return;
        L.auto_names = b.dataset.ssn; if (L.auto_names === 'own' && !(L.auto_suffix || '').trim()) L.auto_suffix = 'myscript';
        redraw(); if (L.auto_names === 'own') setTimeout(() => $(`[data-ssf="${el.dataset.ssf}"] [data-ssword]`)?.focus(), 0);
    });
    const wi = el.querySelector('[data-ssword]');
    if (wi) {
        wi.onfocus = () => { if (L.auto_names !== 'own') { L.auto_names = 'own'; save(); el.querySelectorAll('.ss-opt').forEach(o => o.classList.toggle('on', o.dataset.ssn === 'own')); ssRenderPrev(); } };
        wi.oninput = () => {
            L.auto_suffix = cleanSuffix(wi.value) || 'myscript'; save(); ssRenderPrev();
            const bad = SS_TAKEN.includes(wi.value.trim().toLowerCase()), box = el.querySelector('.ss-opts');
            box.parentElement.querySelector('.bad')?.remove();
            if (bad) box.insertAdjacentHTML('afterend', `<span class="bad">“${esc(wi.value.trim())}” is taken – steamytoy uses it itself. Pick another word.</span>`);
        };
        wi.onblur = () => ssRenderAll();
    }
    $$('[data-ssw]', el).forEach(l => l.onclick = e => {
        e.preventDefault(); const [t, v] = l.dataset.ssw.split(':'), key = t === 'k' ? 'make_kinds' : 'make_engines';
        const cur = t === 'k' ? ssKinds() : ssEngs(), next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
        if (!next.length) { toast('At least one – otherwise there\'s nothing to make'); return; }
        L[key] = next; redraw();
    });
    const db = el.querySelector('[data-ssdir]');
    if (db) db.onclick = async () => { const f = await invoke('pick_folder', { title: 'Choose the folder for your steamyscripts' }); if (f) { L.auto_dir = f; redraw(); } };
}
function ssRenderPrev() {
    const fl = (ic, nm, k, cls = '', note = '', nc = '') => `<div class="ss-fl ${cls}"><i>${ic}</i><span class="nm">${esc(nm)}</span>${k}${note ? `<span class="note ${nc}">${note}</span>` : ''}</div>`;
    const tag = f => f.all ? '<b class="k all">ALL PLAYERS</b>' : f.pro ? '<b class="k pro">PRO</b>' : '<b class="k cl">STEAMY</b>';
    const vids = [['Neon city ride', false], ['Beach sunset loop', true]], folder = ssL().auto_place === 'folder';
    let a = '', b = '';
    for (const [v, real] of vids) {
        a += fl('▶', v + '.mp4', '', 'vid');
        if (real) a += fl('≋', v + '.funscript', '<b class="k fun">FUNSCRIPT</b>');
        const files = ssFiles(v, real).map(f => fl('≋', f.nm, tag(f), 'new', f.vib ? 'players load this one for vibrators' : f.all ? 'other players load this one' : '', 'ok')).join('')
            + (real && ssL().auto_names === 'players' && !folder ? fl('', '', '', '', 'its own funscript keeps its name – yours get the steamytoy name', 'w') : '');
        if (folder) b += files; else a += files;
    }
    const box = $('#ss-prev');
    if (box) box.innerHTML = `<div class="ss-fold"><div class="fh">📁 D:\\Videos</div>${a}</div>` + (folder ? `<div class="ss-fold"><div class="fh">📁 ${esc(ssL().auto_dir || 'your steamyscript folder')}</div>${b}</div>` : '');
    const line = $('#ss-prevline');
    if (line) line.innerHTML = ssFiles('My video', false).map(f => `<span>${esc(f.nm)}</span>`).join('');
}
function ssRenderAll() { $$('[data-ssf]').forEach(ssForm); ssRenderPrev(); }
function openSSetup() { if (!S?.library) return; ssRenderAll(); $('#ssetup').classList.add('on'); }
function closeSSetup() { S.library.script_setup = 1; save(); $('#ssetup').classList.remove('on'); renderSettingsLibrary?.(); }
// older names: the box in Settings → Library, the list before anything is renamed, and Undo
let ssRen = [];
async function ssOldBox() {
    const box = $('#ss-old'); if (!box) return;
    let list = [], undo = false;
    try { [list, undo] = await Promise.all([invoke('names_check'), invoke('names_can_undo')]); } catch (_) {}
    ssRen = list || [];
    const n = ssRen.filter(r => !r[2]).length;
    box.classList.toggle('hidden', !n && !undo);
    box.innerHTML = (n ? `<span>⚠</span><span><b>${n} steamyscript${n === 1 ? '' : 's'}</b> still ${n === 1 ? 'has an older name' : 'have older names'}. They keep working.</span><span class="grow"></span><button class="s-btn" id="ss-ren">Rename them…</button>` : '<span>All your steamyscripts have the new names.</span><span class="grow"></span>')
        + (undo ? '<button class="s-btn s-btn-ghost" id="ss-undo">Undo the last renaming</button>' : '');
    $('#ss-ren') && ($('#ss-ren').onclick = ssRenameOpen);
    $('#ss-undo') && ($('#ss-undo').onclick = async () => { try { const [b, all] = await invoke('names_undo'); toast(`${b} of ${all} name${all === 1 ? '' : 's'} put back`); resync(true); ssOldBox(); } catch (e) { fail(e); } });
}
function ssRenameOpen() {
    const cens = S.censor?.on && S.censor?.names !== false, fn = p => cens ? '…' + p.split(/[\\/]/).pop().replace(/^.*?( steamy| AUTO| [a-z]+ pro)/i, '$1') : p.split(/[\\/]/).pop();
    const go = ssRen.filter(r => !r[2]).length;
    $('#ssren-h').textContent = `Rename ${go} steamyscript${go === 1 ? '' : 's'} to the new names?`;
    $('#ssren-list').innerHTML = ssRen.map(([o, n, why]) => `<div class="ssren-r${why ? ' skip' : ''}"><span class="o">${esc(fn(o))}</span><span class="a">→</span><span class="n">${why ? 'stays – ' + esc(why) : esc(fn(n))}</span></div>`).join('');
    $('#ssren-go').textContent = `Rename ${go}`; $('#ssren-go').disabled = !go;
    $('#ssren').classList.add('on');
}
async function ssRenameGo() {
    try {
        const n = await invoke('names_rename', { items: ssRen.filter(r => !r[2]).map(r => [r[0], r[1]]) });
        $('#ssren').classList.remove('on');
        toast(`${n} steamyscript${n === 1 ? '' : 's'} renamed – Undo is in Settings → Library`, 6000);
        await loadLibrary(); ssOldBox();
    } catch (e) { fail(e); }
}

// ---- Eagle folders whose videos are all shown (picker)
let eagleFolderList = null, resyncT = null;
function scheduleResync() { clearTimeout(resyncT); resyncT = setTimeout(() => resync(), 1200); }
function renderEagleFolderSum() {
    if (!$('#ef-sum')) return;
    const sel = S.library.eagle_video_folders || [];
    const names = eagleFolderList ? sel.map(id => eagleFolderList.find(f => f.id === id)?.name).filter(Boolean) : [];
    $('#ef-sum').textContent = !sel.length ? 'Whole library' : names.length ? names.join(', ') : `${sel.length} Eagle folders`;
}
async function toggleEagleTree() {
    const tree = $('#ef-tree');
    if (!tree.classList.contains('hidden')) { tree.classList.add('hidden'); return; }
    try { eagleFolderList = await invoke('eagle_folders'); }
    catch (e) { toast(String(e?.message || e), 5000); return; }
    renderEagleTree(); renderEagleFolderSum(); tree.classList.remove('hidden');
}
function renderEagleTree() {
    const sel = new Set(S.library.eagle_video_folders || []);
    // a folder inside a chosen folder is included anyway
    let inheritDepth = null;
    $('#ef-tree').innerHTML = eagleFolderList.length ? eagleFolderList.map(f => {
        if (inheritDepth != null && f.depth <= inheritDepth) inheritDepth = null;
        const inherited = inheritDepth != null;
        if (!inherited && sel.has(f.id)) inheritDepth = f.depth;
        return `<label style="padding-left:${10 + f.depth * 18}px"><input type="checkbox" data-id="${esc(f.id)}" ${sel.has(f.id) || inherited ? 'checked' : ''} ${inherited ? 'disabled' : ''}>
            ${esc(f.name)}${inherited ? ' <span class="inherit">(included)</span>' : ''}</label>`;
    }).join('') : '<div class="hint" style="padding:6px 10px">This Eagle library has no folders.</div>';
    $$('#ef-tree input[data-id]').forEach(cb => cb.onchange = () => {
        const el = S.library.folders.find(f => folderKinds[f]?.eagle);
        if (el && !S.library.all_video_folders.includes(el)) S.library.all_video_folders.push(el);
        const s = new Set(S.library.eagle_video_folders || []);
        cb.checked ? s.add(cb.dataset.id) : s.delete(cb.dataset.id);
        S.library.eagle_video_folders = [...s];
        save(); renderEagleTree(); renderSettingsLibrary(); scheduleResync();
    });
}
// Script filter with counts: "Funscript (12)", "steamyscript (3)", "No script (40)"
function renderKindCounts() {
    const vis = lib.filter(r => !r.hidden), hid = lib.length - vis.length;
    const n = { real: vis.filter(r => r.script_path && !r.auto).length, auto: vis.filter(hasSteamy).length, none: vis.filter(r => !r.script_path).length, new: vis.filter(r => !r.plays).length };
    const names = { '': `Everything (${vis.length})`, real: `With a funscript (${n.real})`, auto: `${PRO_APP() ? 'steamyscripts & steamyproscripts' : 'steamyscripts'} (${n.auto})`, none: `No script yet (${n.none})`, new: `Not played yet (${n.new})`, hidden: `Hidden (${hid})` };
    $$('#lib-kind option').forEach(o => { if (names[o.value] != null) o.textContent = names[o.value]; });
}
// Library filter: one entry per folder (only shown with two or more folders)
function renderFolderFilter() {
    const sel = $('#lib-src'), folders = S.library.folders || [];
    const want = folders.join('|');
    if (sel.dataset.f !== want) {
        const keep = sel.value || libSrc;   // (the remembered one when the list is first filled)
        sel.innerHTML = '<option value="">All folders</option>' + folders.map(f => `<option value="${esc(f)}">${esc(f.split(/[\\/]/).filter(Boolean).pop() || f)}</option>`).join('');
        sel.value = folders.includes(keep) ? keep : '';
        sel.dataset.f = want;
    }
    sel.classList.toggle('hidden', folders.length < 2);
}

let folderKinds = {}; // path → { eagle, exists } (from the backend)
async function renderSettingsLibrary() {
    if (!S) return;
    S.library.all_video_folders = S.library.all_video_folders || [];
    try { (await invoke('library_folders')).forEach(f => folderKinds[f.path] = f); } catch (e) {}
    const eagleLib = S.library.folders.find(f => folderKinds[f]?.eagle);
    $('#set-folders').innerHTML = S.library.folders.length ? S.library.folders.map((f, i) => {
        const k = folderKinds[f] || {};
        const all = S.library.all_video_folders.includes(f);
        // an Eagle library: its files sit in Eagle's own folders – "all videos" means picking Eagle folders
        const efSel = (S.library.eagle_video_folders || []).length;
        const on = all || (k.eagle && efSel);
        const opt = `<button class="s-btn allv ${on ? 'on' : ''}" data-all="${i}" data-tip="${on ? 'Every video shows, with or without a funscript. Click: only the ones with one.' : 'Only videos with a funscript show. Click: all of them.'}">${on ? 'All videos' : 'Scripted only'}</button>`
            + (k.eagle && on ? `<button class="s-btn s-btn-ghost" id="ef-open" title="Only show all videos of some Eagle folders">${efSel ? '<span id="ef-sum"></span>' : 'Whole library'} ▾</button>` : '');
        return `<div class="folder${k.exists === false ? ' missing' : ''}">${icon('i-folder')}<span title="${esc(f)}">${esc(f)}${k.eagle ? ' <span class="s-pill">Eagle library</span>' : ''}${k.exists === false ? ' <span class="s-pill" data-tip="steamytoy can’t find this folder right now. Is its drive connected?">not found</span>' : ''}</span>
            ${opt}
            <button class="s-btn s-btn-ghost s-btn-icon" data-rm="${i}" aria-label="Remove folder">${icon('i-x')}</button></div>`;
    }).join('') : '<div class="hint">No folders yet. Add the folders with your videos – every video shows up, the ones with a funscript are marked. Switch a folder to "Scripted only" to hide the rest.</div>';
    if (!eagleLib) $('#ef-tree').classList.add('hidden');
    $('#ef-open') && ($('#ef-open').onclick = toggleEagleTree);
    $$('#set-folders [data-rm]').forEach(b => b.onclick = () => {
        const f = S.library.folders.splice(+b.dataset.rm, 1)[0];
        S.library.all_video_folders = S.library.all_video_folders.filter(x => x !== f);
        save(); renderSettingsLibrary(); setTimeout(() => resync(), 300);
    });
    $$('#set-folders [data-all]').forEach(b => b.onclick = () => {
        const f = S.library.folders[+b.dataset.all], l = S.library.all_video_folders;
        const wasOn = b.classList.contains('on');
        S.library.all_video_folders = wasOn ? l.filter(x => x !== f) : [...l, f];
        if (wasOn && folderKinds[f]?.eagle) { S.library.eagle_video_folders = []; $('#ef-tree').classList.add('hidden'); }
        save(); renderSettingsLibrary(); scheduleResync();
    });
    renderEagleFolderSum();
    ssRenderAll(); ssOldBox(); renderEditDir(); renderEagleDest();
    if (!$('#modal').classList.contains('on')) return;
    const orph = await invoke('library_orphans').catch(() => []);
    $('#set-orph-t').textContent = `Scripts without a video · ${orph.length}`;
    $('#set-orph').innerHTML = orph.length ? orph.map(([p, n]) => `<div title="${esc(p)}">${esc(n)}</div>`).join('') : '<span class="hint">None.</span>';
}

// ------------------------------------------------------------------ demo data for the browser preview
const Mock = {
    listeners: {},
    on(e, f) { this.listeners[e] = f; },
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
        library: { use_eagle: false, eagle_library: '', folders: ['D:\\Videos\\Scripted', 'D:\\Videos\\Music', 'D:\\Eagle\\Clips.library'], last_sync: Date.now() / 1000 - 120 },
        playback: { stop_on_pause: true, show_script: true, show_keys: false, tooltips: true, default_offset: 0, volume: .7 },
        window: {}, dev_sim: '', updates: { check: false, last_check: 0, latest: '', error: '', notified: '' }
    },
    toy: { state: 'connected', toy: { name: 'Lovense Gush 2', kind: 'vibrate', tested: true, battery: 78, since: Date.now() / 1000 - 600, sim: false }, lost: null, lost_at: 0, pending: null, paused: false, search_ends: 0,
        log: [['', 'Scanning Bluetooth… switch your toy on'], ['ok', 'Found Lovense Gush 2 (known toy)'], ['ok', 'Connected · max vibration 85 %']].map(([level, msg], i) => ({ t: Date.now() / 1000 - 600 + i * 2, level, msg })) },
    lib() {
        if (this._lib) return this._lib;
        const names = ['Beach sunset loop', 'Neon city ride', 'Slow rhythm study', 'Rainy window', 'Bass test 120 bpm', 'Forest walk', 'Night drive', 'Ocean waves'];
        const speeds = [90, 210, 140, 260, 380, 160, -1, 300], tags = ['slow', 'favourite mix', '', 'rain', 'bass,fast', '', '', 'slow'];
        const strip = i => Array.from({ length: 48 }, (_, k) => Math.max(0, Math.min(15, Math.round(7 + 6 * Math.sin(k / (3 + i) + i) + (k % 7 === 0 ? 3 : 0))))).map(v => v.toString(16)).join('');
        return this._lib = names.map((name, i) => ({ id: i + 1, key: 'k' + i, source: 'folder', eagle_id: '', name, video_path: [`D:\\Videos\\Scripted\\Beach\\`, 'D:\\Videos\\Scripted\\', 'D:\\Videos\\Music\\Slow\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`, 'D:\\Videos\\Scripted\\City\\Night\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`, 'D:\\Videos\\Music\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`][i] + name + '.mp4', folders: ['', '', '', 'F1', '', 'F1a', '', ''][i], script_path: i === 6 ? '' : 'x' + i + '.funscript', thumb_path: '', duration: 100 + i * 137, size: 0, added: 1e9 - i, auto: i === 3 || i === 5, autos: i === 3 ? 'vibrate' : i === 5 ? 'vibrate,stroke' : '', auto_paths: i === 3 ? `D:/Eagle/Clips.library/images/K3.info/${name} steamyscript vibe.funscript` : i === 5 ? `D:/Eagle/Clips.library/images/K5.info/${name} steamyscript vibe.funscript|D:/Eagle/Clips.library/images/K5.info/${name} steamyscript stroke.funscript` : '', plays: i % 3, last_played: Date.now() / 1000 - i * 5000, last_pos: i % 3 ? 40 : 0, fav: false, tags: tags[i], hidden: false, speed: i === 6 ? -1 : speeds[i], strip: i === 6 ? '' : strip(i), script_meta: i === 1 ? '{"edited":true}' : '' }));
    },
    async invoke(c, a) {
        switch (c) {
            case 'get_state': return { version: '', settings: this.settings, toy: this.toy, data_dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy', vibe: null };
            case 'library_list': return this.lib().map(r => ({ ...r }));
            case 'library_fill_stats': return 0;
            case 'library_dirs': return this.settings.library.folders.map(root => ({ root, there: true, eagle: /\.library$/i.test(root), more: false, dirs: { 'D:\\Videos\\Scripted': ['Beach', 'City', 'City\\Night', 'New ones', ...(this.newDirs || [])], 'D:\\Videos\\Music': ['Slow'] }[root] || [] }));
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
            case 'library_eagle_trees': return [{ path: 'D:\\Eagle\\Clips.library', folders: [{ id: 'F1', name: 'Favourite clips', children: [{ id: 'F1a', name: 'Slow ones', children: [] }] }, { id: 'F2', name: 'Empty folder', children: [] }] }];
            case 'set_tags': { const t = [...new Set(a.tags.map(x => x.trim()).filter(Boolean))].join(','); this.lib().filter(r => r.key === a.key).forEach(r => r.tags = t); return t; }
            case 'set_hidden': this.lib().filter(r => r.key === a.key).forEach(r => r.hidden = a.on); return null;
            case 'set_fav': this.lib().filter(r => r.key === a.key).forEach(r => r.fav = a.on); return null;
            case 'data_info': return [
                { id: 'settings', name: 'Settings', what: 'Your toys and their limits, patterns, triggers and hotkeys, library folders and every switch.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\settings.json', bytes: 14200, count: '2 toys · 9 patterns · 3 triggers', delete_note: 'All settings go back to how they were on the first start.' },
                { id: 'library', name: 'Library', what: 'The list of videos and scripts found in your folders (names and file paths), favorites and per-video settings.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\library.db', bytes: 98304, count: '8 videos · 2 favorites · 3 video settings', delete_note: 'The library is emptied.' },
                { id: 'history', name: 'Play history', what: 'How often and when you played each video, and where you stopped.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\library.db', bytes: 0, count: '5 videos', delete_note: 'Play counts are forgotten.' },
                { id: 'thumbs', name: 'Thumbnails', what: 'Small preview pictures of your videos for the library.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\thumbs', bytes: 412000, count: '8 pictures', delete_note: 'The preview pictures are deleted.' },
                { id: 'autogen', name: 'Spare steamyscripts', what: 'steamyscripts that could not be saved next to their video.', path: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\auto-gen', bytes: 0, count: '0 scripts', delete_note: '' },
                { id: 'logs', name: 'Log files', what: 'A technical diary for bug hunting: toy connects and disconnects, Bluetooth and errors. No video names.', path: 'C:\\Users\\you\\AppData\\Local\\com.steamycorner.steamytoy\\logs', bytes: 23100, count: '2 files', delete_note: 'Old log files are deleted.' },
                { id: 'webview', name: 'Window cache', what: 'The built-in browser engine (Microsoft WebView2) that draws the window keeps its own cache here.', path: 'C:\\Users\\you\\AppData\\Local\\com.steamycorner.steamytoy\\EBWebView', bytes: 31457280, count: '', delete_note: 'The window cache is cleared.' }];
            case 'data_clear': case 'open_link': return null;
            case 'links': return { discord: 'https://discord.gg/x', steamy34: 'https://sleazyfork.org', github: '' };
            case 'library_resync': return { videos: 8, eagle: 'api', eagle_pairs: 7, folder_pairs: 1, orphans: 5, errors: [] };
            case 'library_orphans': return [['x', 'some script without video']];
            case 'eagle_status': return '4.0.0';
            case 'library_folders': return this.settings.library.folders.map(p => ({ path: p, eagle: /\.library$/i.test(p), exists: true }));
            case 'eagle_folders': return [{ id: 'A', name: 'My videos', depth: 0 }, { id: 'A1', name: 'Music', depth: 1 }, { id: 'A1a', name: 'Slow', depth: 2 }, { id: 'A2', name: 'Games', depth: 1 }, { id: 'B', name: 'Audio', depth: 0 }];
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
            case 'sound_check': return { beat_share: .82, bpm: 128, seconds: 240, silent: false };
            case 'names_check': return [['C:/Videos/Neon city ride steamyscript pro vibe.funscript', 'C:/Videos/Neon city ride steamyproscript vibe.funscript', ''], ['C:/Videos/Beach sunset loop steamytoy-auto-script.funscript', 'C:/Videos/Beach sunset loop steamyscript.funscript', ''], ['C:/Videos/Slow rhythm study steamyscript beat vibe.funscript', 'C:/Videos/Slow rhythm study steamyscript vibe.funscript', 'a file with the new name is there already']];
            case 'names_can_undo': return false;
            case 'names_rename': return a.items.length;
            case 'names_undo': return [0, 0];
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
            case 'pro_check': {
                await new Promise(r => setTimeout(r, 300));
                const R = (id, what, sub, maker, host, license, size, here, need = 'extra') => ({ id, what, sub, maker, host, page: 'https://example.org', license, license_url: 'https://example.org', url: '', size, need, here });
                const weak = this.weakPc, none = !!this.noModels;
                const rows = [R('pose', 'Body pose', 'where the people are and their hips', 'OpenMMLab (RTMO-L, MMPose)', 'download.openmmlab.com', 'Apache-2.0', 163241029, !none, 'core'),
                    R('nude', "What's shown", 'uncovered body parts', 'notAI-tech (NudeNet 640m)', 'github.com', 'AGPL-3.0', 103538690, !none, 'core'),
                    R('nude-small', "What's shown (live view)", "the AI view's boxes on the video", 'notAI-tech (NudeNet 320n)', 'github.com', 'AGPL-3.0', 12150158, !none, 'core'),
                    R('cotracker', "Bodies' movement", 'follows 64 points on the bodies', 'Meta AI (CoTracker3) – exported for steamytoy by steamycorner', 'github.com/steamycorner', 'CC-BY-NC 4.0', 109181645, !none),
                    R('beat', 'The beat', 'beats and bars in the music', 'JKU Linz (Beat This!) – ONNX by musetric', 'huggingface.co', 'MIT', 190649026, !none),
                    R('depth', 'Distance (POV)', 'how near the bodies come', 'Depth Anything V2 Small – ONNX by onnx-community', 'huggingface.co', 'Apache-2.0', 99060839, false),
                    R('caption', 'Scene words', 'oral, sex, dancing, what she wears', 'fancyfeast (JoyCaption Beta One, Llama 3.1 based) – GGUF by mradermacher', 'huggingface.co', 'Llama 3.1 Community License', 8540773024, !none),
                    R('llama', 'Runs the scene model', 'llama.cpp, on your graphics card (Vulkan)', 'ggml.org (llama.cpp b12859)', 'github.com', 'MIT', 39436629, !none)];
                const missing = rows.filter(r => !r.here).reduce((a, r) => a + r.size, 0) + (none ? 9e7 : 0);
                return { gpu_name: weak ? 'Intel(R) UHD Graphics 770' : 'NVIDIA GeForce RTX 4090', nvidia: !weak, vram_total: weak ? 128 : 24564, vram_free: weak ? 0 : 21000,
                    models: { pose: !none, nude_small: !none, cotracker: !none, beatthis: !none, depth: false, joycaption: !none }, ffmpeg: !none, goblin: false, downloading: false,
                    list: { rows, ffmpeg_here: !none, dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\models', free_bytes: 214e9, missing_bytes: missing },
                    models_dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy\\models' };
            }
            case 'pro_models_download': return null;
            case 'pro_models_stop': return null;
            case 'pro_speedtest': await new Promise(r => setTimeout(r, 600)); return 92;
            case 'pro_engines': return { pose: true, depth: true, joycaption: true, goblin: false, cotracker: true, beatthis: true, ffmpeg: true, gpu: [21000, 24564, 50] };
            case 'pro_ready': return !this.noModels;
            case 'goblin_status': return { exe: '', ffmpeg: this.noModels ? '' : 'C:/steamytoy/models/ffmpeg/ffmpeg.exe', ok: false };
            case 'toy_try_vibe': case 'toy_try_stroke': case 'edit_live': return null;
            case 'library_check': return [{ id: 2, name: this.lib()[1].name, kind: 'long', detail: 'The script runs to 6:12 – the video is only 4:03 long. Probably a script for another version of the video.' }, { id: 4, name: this.lib()[3].name, kind: 'short', detail: 'The script ends at 1:20 – the video runs 5:10. Maybe only part of it is scripted, or it belongs to a shorter cut.' }, { id: 5, name: this.lib()[4].name, kind: 'copy', detail: 'Exactly the same moves as the script of: ' + this.lib()[6].name + ' – a copy under another name?' }];
            case 'edit_save': return { path: a.path, backup: 'C:/Users/you/AppData/Roaming/steamytoy/edit-backups/2026-11-29 – video.funscript' };
            case 'edit_save_as': return 'C:/Videos/video.funscript';
            case 'edit_save_to': return null;
            case 'autogen_save': return { path: `C:/Videos/Neon city ride ${a.params?.engine === 'gen' ? 'steamyproscript' : 'steamyscript'} vibe.funscript`, place: 'next to the video' };
            case 'script_choose': {
                const pro = a.choice === 'pro', pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                return { script: { path: `C:/Videos/Neon city ride ${pro ? 'steamyproscript' : 'steamyscript'} vibe.funscript`, actions: pts.length, duration_ms: 168000, points: pts },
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
                return { info: { id: 2, key: 'k1', name: this.lib()[1].name, video_path: '', script_path: 'x', script_source: 'auto' }, script: { path: 'x', actions: pts.length, duration_ms: 168000, points: pts },
                    auto, auto_kind: 'vibrate', auto_versions: ['vibrate'], settings: { ...FACTORY_FINE }, fav: false, playing: 'classic', alts: ['classic'] };   // (the real app always sends settings)
            } {
                const pts = []; for (let t = 0; t < 240000; t += 300 + Math.random() * 400) pts.push([t, pts.length % 2 ? 10 + Math.random() * 20 : 70 + Math.random() * 30]);
                return { info: { id: a.id, key: 'k', name: this.lib()[0].name, video_path: '', script_path: 'x', script_source: 'library' }, script: { path: 'x', actions: pts.length, duration_ms: 240000, points: pts }, settings: { offset_ms: -40, stroke_min: null, stroke_max: null, speed_limit: null, strength: .6, curve: 'linear', smoothing: .25, invert: false }, error: null };
            }
            default: return null;
        }
    }
};

boot().catch(e => { console.error(e); toast('steamytoy failed to start: ' + e, 10000); });
