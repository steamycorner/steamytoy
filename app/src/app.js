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
    btn.title = sel.title || '';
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
        pop.innerHTML = `<div class="grid">${SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="${c.toLowerCase() === (inp.value || '').toLowerCase() ? 'on' : ''}" title="${c}"></button>`).join('')}</div>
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
    $('#brand-ver').textContent = version ? `${version} alpha${portable ? ' · Portable' : ''}` : ''; // empty in the browser demo (no real version)
    $('#brand-ver').title = portable ? 'The portable version – runs without installation. Your data is in %APPDATA%\steamytoy, like with the installer.' : '';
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
        T.event.listen('tauri://drag-enter', () => $('#player').classList.add('dropping'));
        T.event.listen('tauri://drag-leave', () => $('#player').classList.remove('dropping'));
        T.event.listen('tauri://drag-drop', () => $('#player').classList.remove('dropping'));
    }
    bindPrivacy();
    if ((S.welcome || 0) < WELCOME_VERSION) showWelcome();
    // extras: none of them may stop steamytoy from starting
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
    b2Tab(localStorage.getItem('st-b2-tab') || 'feel', false);
    setInterval(b2Sums, 700);
}
function b2Tab(t, persist = true) {
    if (!['video', 'feel', 'timing'].includes(t)) t = 'feel';
    $$('#b2-tabs [data-b2]').forEach(b => b.classList.toggle('on', b.dataset.b2 === t));
    $$('.b2-pane').forEach(p => p.classList.toggle('on', p.dataset.b2p === t));
    $('#fun-studio').classList.toggle('b2-feel', t === 'feel');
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
    const own = !!cur?.script && !cur?.auto && typeof funPure === 'function' && funPure();
    $('#b2-own')?.classList.toggle('hidden', !own);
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
    $('#w-close').onclick = async () => { if (await confirmLeaveAuto()) invoke('win_close'); };
    $('#panic').onclick = $('#panic2').onclick = () => invoke('stop_all');
    $$('.tab').forEach(t => t.onclick = () => show(t.dataset.view));
    $$('input[data-setn]').forEach(i => i.addEventListener('input', () => { setP(S, i.dataset.setn, +i.value); save(); renderSwitches(); }));
    $$('label.s-switch[data-set]').forEach(l => l.onclick = e => {
        e.preventDefault();
        setP(S, l.dataset.set, !getP(S, l.dataset.set)); save(); renderSwitches();
        if (l.dataset.set === 'playback.show_script') setReveal(S.playback.show_script, false);
        if (l.dataset.set === 'playback.show_keys') applyKeyHints();
        if (l.dataset.set.startsWith('censor.')) applyCensor();
        if (l.dataset.set === 'updates.check') { if (S.updates.check) checkUpdateNow(); else renderUpdate(); }
    });
    // connect tab
    $('#rescan').onclick = $('#fh-search').onclick = () => invoke('toy_rescan');
    // the search countdown ("… 42 s left") ticks once a second while a search runs
    setInterval(() => { if (toy?.search_ends) { renderSearchState(); if (toy.looking) renderToy(); } }, 1000);
    $('#a-test').onclick = () => invoke('toy_test');
    $('#a-sync').onclick = openCalib;
    $('#a-disc').onclick = () => invoke('toy_disconnect');
    $('#n-yes').onclick = () => invoke('toy_switch', { accept: true });
    $('#n-no').onclick = () => invoke('toy_switch', { accept: false });
    bindVibe(); bindFun(); bindSettings(); bindCalib(); bindAuto(); bindStrokeEditor(); bindMarker(); bindPaneTabs(); bindToySetup();
    $('#censor-btn').onclick = () => {
        S.censor = { names: true, ...(S.censor || {}), on: !S.censor?.on };
        save(); renderSwitches(); applyCensor();
    };
    $('#np-fav').onclick = () => toggleFav(cur?.info?.id != null ? lib.find(r => r.id === cur.info.id) : null);
}

function renderSwitches() {
    $$('label.s-switch[data-set]').forEach(l => l.classList.toggle('s-on', !!getP(S, l.dataset.set)));
    $$('input[data-setn]').forEach(i => setRange(i, getP(S, i.dataset.setn) ?? +i.min));
    $$('[data-setn-v]').forEach(b => b.textContent = `${Math.round(getP(S, b.dataset.setnV) ?? 0)}${b.dataset.unit || ''}`);
}

// steamyvibe and steamybeat's sidebar lock when no toy is connected (steamylib and the video player stay open);
// after a disconnect they stay open for 3 s, so a quick reconnect changes nothing.
let lostSince = 0, lockTimer = null, resumeView = null, lastKind = null;
function locked() {
    if (!toy) return true;
    if (toy.state === 'connected') return false;
    if (toy.state === 'lost') return Date.now() - lostSince > 3000;
    return true;
}

function show(v) {
    if (v === 'vibe' && locked()) { toast('Connect a toy first. steamyvibe unlocks as soon as one is found.'); return; }
    const kind = v === 'fun' ? 'beat' : null;
    if (kind) { $('#v-fun').dataset.kind = kind; if (cur?.info?.key) { try { localStorage.setItem('st-tab-' + cur.info.key, kind); } catch (_) {} } }
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    $$('.view').forEach(m => m.classList.toggle('on', m.id === 'v-' + v));
    if (kind && typeof renderKind === 'function') renderKind();
    if (v === 'lib') renderLibrary();
    if (v === 'fun') requestAnimationFrame(drawHeat);
    if (v === 'vibe') requestAnimationFrame(drawSed);
    // 05 steamyedit borrows the video (and the steamyhelper) while it's open
    if (typeof edEnter === 'function') { if (v === 'edit') edEnter(); else edLeave(); }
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
    $('#a-uses').innerHTML = uses ? `Uses <b>${esc(uses)}</b>${t.unused?.length ? ` · leaves alone: ${esc(t.unused.join(', '))}` : ''}`
        : handyTip ? '<b>The Handy:</b> hold its Action button to switch it back to Bluetooth mode – it leaves Bluetooth mode whenever a connection ends.' : '';
    $('#a-uses').title = t?.unused?.length ? 'steamytoy only drives what it was made for. The other functions stay off – the Stop button still stops everything on the toy.' : '';
    $('#a-meta').classList.toggle('hidden', !name);
    $('#a-indet').classList.toggle('hidden', st === 'connected' || !!toy.paused);
    $('#a-test').innerHTML = kind === 'stroke' ? `${icon('i-stroke')}Test stroke` : `${icon('i-zap')}Test buzz`;
    const ts = tset();
    $('#m1').textContent = st === 'connected' && t.battery != null ? `${t.battery} %` : st === 'connected' ? 'not reported' : '–';
    $('#m1').title = st === 'connected' && t.battery == null ? "This toy doesn't send its battery level over Bluetooth" : '';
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
    $('#vb-int').title = kind === 'stroke' ? '100 % = the pattern plays as drawn · lower = slower' : '';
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
    sel.title = mic ? 'Which microphone or input to listen to' : 'Which speakers or headset to listen to – what plays there drives the toy';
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
        el.title = `${fmtHz(BANDS[j][0])}–${fmtHz(BANDS[j][1])}: ${e.bands[j].toFixed(0)} dB`;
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
    $('#ed-name').title = p.builtin ? 'Built-in pattern: your changes are kept, Reset brings back the original' : 'Rename';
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
                <select class="s-select t-pat" title="Pattern with a vibrator" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${S.patterns.filter(isVibePat).map(p => `<option ${p.name === t.pattern ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
                <select class="s-select t-spat full" title="Pattern with a stroker" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${strokePats().map(p => `<option value="${esc(p.name)}" ${p.name === (t.stroke_pattern || 'Steady') ? 'selected' : ''}>Stroker: ${esc(p.name)}</option>`).join('')}</select>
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
// Blur radius grows with the covered area: √(width × height) × 0.06, at least 10 px.
const blurFor = el => { const r = el.getBoundingClientRect(); return Math.max(10, Math.round(Math.sqrt(r.width * r.height) * .06)); };
const censorRO = new ResizeObserver(entries => {
    for (const e of entries) e.target.style.setProperty('--blur', blurFor(e.target) + 'px');
});
function applyCensor() {
    if (!S) return;
    const on = !!S.censor?.on;
    const app = document.getElementById('app');
    app.classList.toggle('censor', on);
    app.classList.toggle('names', on && S.censor?.names !== false);
    $('#censor-btn').classList.toggle('on', on);
    $('#censor-btn').innerHTML = icon(on ? 'i-eyeoff' : 'i-eye');
    $('#censor-btn').title = on ? 'Censored mode is on – click to turn it off' : 'Censored mode (for SFW screenshots)';
    censorRO.observe($('#stage'));
    $$('#grid .thumb').forEach(t => censorRO.observe(t));
    renderLibrary();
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
    if (key !== sideFor.key) { setFunSide(has && localStorage.getItem('st-funside') !== '0', false); }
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
    renderLibrary(); queueThumbs();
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
        if (libSummary.auto_in_trash) {
            const n = libSummary.auto_in_trash;
            setTimeout(() => toast(`${n} steamyscript${n === 1 ? ' is' : 's are'} in Eagle's trash and won't be used – to get ${n === 1 ? 'it' : 'them'} back: Eagle → Trash → Restore, then Resync library`, 9000), 4200);
        }
        renderSettingsLibrary();
    } catch (e) { fail(e); }
}
function bindFun() {
    bindLibExtras();
    bindScriptScrub();
    invoke('autogen_gen').then(g => { BEAT_GEN = g || 1; }).catch(() => {});   // which steamyscript engine this is
    $('#fun-side').onclick = toggleFunSide;
    $('#side-connect').onclick = () => show('connect');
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
let libView = 'grid', libSize = 196, libF = { len: '', int: '', tag: '', folder: '' }, lastRows = [], libTreeOn = true;
// Intensity from the script: average speed while it moves (units per second)
const INT_LEVELS = [['calm', 'Calm', 100], ['easy', 'Easy', 175], ['medium', 'Medium', 250], ['fast', 'Fast', 325], ['wild', 'Wild', Infinity]];
function intLevel(r) {
    if (!r.script_path || !(r.speed > 0)) return null;
    const k = INT_LEVELS.findIndex(l => r.speed < l[2]);
    return { n: k + 1, id: INT_LEVELS[k][0], word: INT_LEVELS[k][1] };
}
const LENGTHS = [['short', 'Under 5 min', d => d < 300], ['medium', '5 – 20 min', d => d >= 300 && d <= 1200], ['long', 'Over 20 min', d => d > 1200]];
const tagsOf = r => (r.tags || '').split(',').filter(Boolean);
const allTags = () => [...new Set(lib.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b));
function libFiltered() {
    const q = $('#lib-q').value.trim().toLowerCase(), kind = $('#lib-kind').value;
    const inFolder = r => !libF.folder || (libTree.members.get(libF.folder)?.has(r.id) ?? false);
    const len = LENGTHS.find(l => l[0] === libF.len);
    return lib.filter(r => (kind === 'hidden' ? r.hidden : !r.hidden)
        && (!q || r.name.toLowerCase().includes(q) || tagsOf(r).some(t => t.toLowerCase().includes(q))) && inFolder(r)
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
    grid.classList.toggle('list', libView === 'list');
    grid.style.setProperty('--tile', libSize + 'px');
    // favorites get their own section on top; the rest follows below (nothing shows twice).
    // "Continue watching" (if switched on) is a shortcut row above them, only while nothing is filtered.
    const plain = !$('#lib-q').value.trim() && !$('#lib-kind').value && !libF.len && !libF.int && !libF.tag && !libF.folder;
    const cw = S.library.continue_watching && plain ? lib.filter(halfWatched).sort((a, b) => b.last_played - a.last_played).slice(0, libView === 'list' ? 5 : 8) : [];
    const favs = rows.filter(r => r.fav), rest = rows.filter(r => !r.fav);
    const head = libView === 'list' ? `<div class="listhead"><span></span>${[['name', 'Name'], ['', 'Script'], ['intensity', 'Intensity'], ['duration', 'Length'], ['plays', 'Played'], ['last', 'Last played']]
        .map(([k, w]) => `<span${k ? ` data-sort="${k}" class="${k === sort ? 'on' : ''}"` : ''}>${w}${k === sort ? (libReverse ? ' ↑' : ' ↓') : ''}</span>`).join('')}</div>` : '';
    const section = (title, list, cls, resume) => list.length
        ? `<section class="libsec ${cls}">${title ? `<div class="libhead">${title}<span class="s-count">${list.length}</span></div>` : ''}${head}<div class="grid">${list.map(r => tileHtml(r, resume)).join('')}</div></section>` : '';
    grid.innerHTML = section(`${icon('i-play')}Continue watching`, cw, 'cw', true)
        + section(`${icon('i-star')}Favorites`, favs, 'favs') + section(favs.length || cw.length ? 'All videos' : '', rest, 'rest');
    $$('#grid .tile').forEach(t => {
        const row = () => lib.find(r => r.id === +t.dataset.id);
        t.onclick = () => { if (performance.now() - libResortAt < 600) return; openVideo({ id: +t.dataset.id, resume: t.dataset.resume === '1' }); };
        t.querySelector('.fav').onclick = e => { e.stopPropagation(); toggleFav(row()); };
        t.querySelector('.more').onclick = e => { e.stopPropagation(); openTileMenu(row(), e.currentTarget); };
        t.addEventListener('contextmenu', e => { e.preventDefault(); openTileMenu(row(), t, e); });
        $$('.tg b', t).forEach(b => b.onclick = e => { e.stopPropagation(); libF.tag = b.textContent; saveLibView(); renderLibrary(); });
        t.addEventListener('mouseenter', () => startPreview(t));
        t.addEventListener('mouseleave', () => stopPreview(t));
    });
    $$('#grid .listhead [data-sort]').forEach(s => s.onclick = () => {
        if ($('#lib-sort').value === s.dataset.sort) libReverse = !libReverse;
        else { $('#lib-sort').value = s.dataset.sort; libReverse = false; }
        saveSort(); renderLibrary();
    });
    renderLibraryRest(rows, empty);
    if (S.censor?.on) $$('#grid .thumb').forEach(t => censorRO.observe(t));
}
// What drives the toy for this video – shown on the picture, the first thing you see
const CAPSULE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9.5" y="4" width="5" height="16" rx="2.5" fill="currentColor"/><path d="M6.5 8.5c-1.2 2.2-1.2 4.8 0 7M17.5 8.5c1.2 2.2 1.2 4.8 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
/** Has a steamyscript – as its only script, or next to its own funscript. */
const hasSteamy = r => !!r.auto || (r.autos || '').split(',').some(Boolean);
// ---- 0.28.10: what a steamyscript is, at all times – the name says which app made it, the icon how:
// bars = from the music (beat), hips = from the action (grind)
const PRO_APP = () => !!document.querySelector('.pro-mark');
/** a steamyscript file (or the one being made) → { pro, grind } */
function scriptLook(path, engine) {
    const n = (path || '').split(/[\\/]/).pop().toLowerCase();
    return { pro: PRO_APP() && /(^| )steamyproscript( |\.)/.test(n), grind: engine === 'grind' || /(^| )grind( |\.)/.test(n) };
}
/** the word for a new one, in this app */
const scriptWord = () => PRO_APP() ? 'steamyproscript' : 'steamyscript';
/** the label: icon + name (steamy<b>pro</b>script in Pro) */
function scriptBadge(look) {
    return `<span class="sk-ic">${CAPSULE_SVG}</span>${look.pro ? '<span class="sk-n">steamy<b>pro</b>script</span>' : '<span class="sk-n">steamyscript</span>'}`;
}
function scriptMark(r) {
    if (!r.script_path) return '<span class="mark none" title="No funscript yet – open it and steamytoy offers to make a steamyscript">No script</span>';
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
    if (hasSteamy(r)) { const lk = scriptLook((r.auto_paths || '').split('|')[0]); return `<span class="mark real" title="Has its own funscript and a ${lk.pro ? 'steamyproscript' : 'steamyscript'} – open it to choose which one plays">${icon('i-wave')}Funscript<span class="also">+ ${scriptBadge(lk)}</span></span>`; }
    return `<span class="mark real" title="Has its own funscript">${icon('i-wave')}Funscript</span>`;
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
    return `<div class="strip" title="The script along the video – brighter = faster" style="background:linear-gradient(90deg,${stops.join(',')})"></div>`;
}
function tileHtml(r, resume) {
        const prog = r.duration > 0 && r.last_pos > 0 ? Math.min(100, r.last_pos / r.duration * 100) : 0;
        const tags = tagsOf(r);
        const meta = resume ? `Continue at ${fmt(r.last_pos)}` : r.plays ? r.plays + '× played' : 'new';
        return `<button class="tile${r.hidden ? ' ishidden' : ''}" data-id="${r.id}"${resume ? ' data-resume="1"' : ''} ${S.censor?.on && S.censor?.names ? '' : `title="${esc(r.name)}"`}><div class="thumb">${r.thumb_path ? `<img class="th-bg" loading="lazy" src="${fileSrc(r.thumb_path)}" alt=""><img class="th" loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}
            <span class="fav ${r.fav ? 'on' : ''}" role="button" aria-label="Favorite" title="${r.fav ? 'Remove from favorites' : 'Add to favorites'}">${icon('i-star')}</span>
            <span class="more" role="button" aria-label="More" title="Play next, queue, tags, hide">${icon('i-more')}</span>
            ${scriptMark(r)}
            ${r.duration ? `<span class="dur">${fmt(r.duration)}</span>` : ''}${prog ? `<i class="bar2" style="width:${prog}%"></i>` : ''}</div>
            ${r.script_path ? stripHtml(r) : '<div class="strip none"></div>'}
            <span class="t">${esc(r.name)}</span>
            <span class="m">${meta}${intMeter(r)}</span>
            ${tags.length ? `<span class="tg">${tags.map(t => `<b title="Show only “${esc(t)}”">${esc(t)}</b>`).join('')}</span>` : ''}
            <span class="c c-script">${scriptMark(r)}</span><span class="c c-int">${intMeter(r, true)}</span>
            <span class="c c-len">${r.duration ? fmt(r.duration) : '–'}</span><span class="c c-plays">${resume ? 'at ' + fmt(r.last_pos) :r.plays ? r.plays + '×' : 'new'}</span>
            <span class="c c-last">${r.last_played ? ago(r.last_played) : '–'}</span></button>`;
}

// ---- steamylib folder tree: your folders with their subfolders; an Eagle library shows Eagle's own folders
let eagleTrees = [], libTree = { roots: [], members: new Map() };
let treeClosed = new Set(JSON.parse(localStorage.getItem('st-libtree-closed') || '[]'));
const normP = p => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const lastPart = p => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
function buildLibTree() {
    const members = new Map();            // node key → Set of video ids (the node and everything below it)
    const add = (k, id) => { let s = members.get(k); if (!s) members.set(k, s = new Set()); s.add(id); };
    const roots = [];
    const vis = lib.filter(r => !r.hidden || $('#lib-kind').value === 'hidden');
    for (const root of S.library.folders || []) {
        const nr = normP(root), eagle = /\.library$/i.test(root);
        const rk = 'r:' + nr;
        const node = { key: rk, name: eagle ? lastPart(root).replace(/\.library$/i, '') : lastPart(root), eagle, root: true, children: [] };
        roots.push(node);
        const inRoot = vis.filter(r => normP(r.video_path).startsWith(nr + '\\'));
        inRoot.forEach(r => add(rk, r.id));
        if (eagle) {
            // Eagle's folders: names and nesting from the library's index, membership from each video's folder ids
            const tree = eagleTrees.find(t => normP(t.path) === nr)?.folders || [];
            const parent = new Map(), byId = new Map();
            const walk = (fs, into, up) => fs.forEach(f => {
                const n = { key: `e:${nr}|${f.id}`, name: f.name, children: [] };
                into.push(n); byId.set(f.id, n); parent.set(f.id, up);
                walk(f.children || [], n.children, f.id);
            });
            walk(tree, node.children, null);
            let loose = false;
            for (const r of inRoot) {
                const ids = (r.folders || '').split(',').filter(id => byId.has(id));
                if (!ids.length) { loose = true; add(`e:${nr}|-`, r.id); continue; }
                for (let id of ids) { while (id) { add(`e:${nr}|${id}`, r.id); id = parent.get(id); } }
            }
            if (loose) node.children.push({ key: `e:${nr}|-`, name: 'Not in an Eagle folder', children: [], loose: true });
        } else {
            // normal folders: built from where the videos are
            const byRel = new Map();
            for (const r of inRoot) {
                const dir = r.video_path.replace(/\//g, '\\').slice(root.replace(/[\\/]+$/, '').length + 1).split('\\').slice(0, -1);
                let rel = '', into = node.children;
                for (const part of dir) {
                    rel = rel ? rel + '\\' + part : part;
                    const k = `d:${nr}|${rel.toLowerCase()}`;
                    let n = byRel.get(k);
                    if (!n) { n = { key: k, name: part, children: [] }; byRel.set(k, n); into.push(n); }
                    add(k, r.id);
                    into = n.children;
                }
            }
            const sortRec = ns => { ns.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); ns.forEach(n => sortRec(n.children)); };
            sortRec(node.children);
        }
    }
    // drop empty Eagle folders from the picture (they'd only show 0)
    const prune = ns => ns.filter(n => { n.children = prune(n.children); return n.root || (members.get(n.key)?.size || 0) > 0; });
    libTree = { roots: prune(roots), members };
    if (libLoaded && lib.length && libF.folder && !members.has(libF.folder)) libF.folder = '';
}
function renderLibTree() {
    const el = $('#lib-tree');
    $('#v-lib').classList.toggle('notree', !libTreeOn);
    $('#lib-treebtn').classList.toggle('on', libTreeOn);
    if (!libTreeOn) return;
    const all = lib.filter(r => !r.hidden || $('#lib-kind').value === 'hidden').length;
    const row = (n, depth) => {
        const cnt = libTree.members.get(n.key)?.size || 0, kids = n.children.length, open = kids && !treeClosed.has(n.key);
        return `<li><div class="tn${libF.folder === n.key ? ' on' : ''}${n.loose ? ' loose' : ''}" data-k="${esc(n.key)}" style="--d:${depth}">
            <span class="car${kids ? (open ? ' open' : '') : ' none'}" data-t="${esc(n.key)}"></span>
            ${n.root ? (n.eagle ? '<span class="eg" title="Eagle library – shows Eagle\'s own folders">E</span>' : icon('i-folder')) : ''}
            <span class="nm" title="${esc(n.name)}">${esc(n.name)}</span><span class="ct">${cnt}</span></div>
            ${open ? `<ul>${n.children.map(c => row(c, depth + 1)).join('')}</ul>` : ''}</li>`;
    };
    el.innerHTML = `<div class="tn all${!libF.folder ? ' on' : ''}" data-k="" style="--d:0"><span class="car none"></span><span class="nm">All videos</span><span class="ct">${all}</span></div>
        <ul>${libTree.roots.map(n => row(n, 0)).join('')}</ul>
        ${libTree.roots.length ? '' : '<div class="hint">Add your video folders in Settings → Library.</div>'}`;
    $$('.tn', el).forEach(t => t.onclick = e => {
        if (e.target.dataset.t) {
            const k = e.target.dataset.t;
            treeClosed.has(k) ? treeClosed.delete(k) : treeClosed.add(k);
            try { localStorage.setItem('st-libtree-closed', JSON.stringify([...treeClosed])); } catch (x) {}
            renderLibTree(); return;
        }
        libF.folder = t.dataset.k; saveLibView(); renderLibrary();
    });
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
            return `<div class="scheck-group">${title} · ${g.length}</div>` + g.map(x => `<div class="scheck-item"><b>${sc(k, esc(x.name))}</b><button class="s-btn" data-open="${x.id}">Open</button><span>${esc(x.detail)}</span></div>`).join('');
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
    $('#del-ask-h').textContent = `Delete this ${scriptLook(t.path).pro ? 'steamyproscript' : 'steamyscript'}?`;
    const inEagle = /\.info[\\/][^\\/]+$/i.test(t.path);
    $('#del-ask-t').innerHTML = `<b>${esc(t.path.split(/[\\/]/).pop())}</b> will be removed. ` + (inEagle
        ? 'It goes to <b>Eagle’s trash</b> – restore it there if you change your mind (Eagle has to be open).'
        : 'It moves to steamytoy’s <b>deleted steamyscripts</b> folder – you can get it back from there.');
    $('#del-ask').classList.add('on');
}
function openTileMenu(r, anchor, ev) {
    if (!r) return;
    const m = $('#tilemenu');
    const inQ = queue.includes(r.id);
    m.innerHTML = `<button data-a="play">${icon('i-play')}Play</button>
        ${halfWatched(r) ? `<button data-a="resume">${icon('i-play')}Continue at ${fmt(r.last_pos)}</button>` : ''}
        <button data-a="next">${icon('i-queue')}Play next</button>
        <button data-a="queue">${icon('i-plus')}${inQ ? 'Already in the queue' : 'Add to the queue'}</button>
        <button data-a="tags">${icon('i-tag')}Tags…</button>
        <button data-a="hide">${icon(r.hidden ? 'i-eye' : 'i-eyeoff')}${r.hidden ? 'Show in the library again' : 'Hide from the library'}</button>`;
    // its steamyscripts: delete one right here (asks first, like in its card)
    const autos = (r.auto_paths || '').split('|').filter(Boolean);
    if (autos.length) m.innerHTML += '<i class="tm-sep"></i>' + autos.map((pth, i) => {
        const lk = scriptLook(pth), nm = pth.split(/[\\/]/).pop().toLowerCase();
        const toy = /(^| )stroke( |\.)/.test(nm) ? 'stroke' : /(^| )vibe( |\.)/.test(nm) ? 'vibe' : '';
        const what = autos.length > 1 && toy ? ` <span class="tm-k">${toy}</span>` : '';
        return `<button class="tm-del" data-a="del" data-i="${i}">${icon('i-trash')}<span>Delete ${lk.pro ? 'steamyproscript' : 'steamyscript'}${what}…</span></button>`;
    }).join('');
    closePops(m);
    m.classList.remove('hidden');
    const b = ev ? { left: ev.clientX, bottom: ev.clientY } : anchor.getBoundingClientRect();
    m.style.left = Math.min(b.left, innerWidth - m.offsetWidth - 8) + 'px';
    m.style.top = Math.min(b.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
    $$('button', m).forEach(x => x.onclick = () => tileAction(r, x.dataset.a, autos[+x.dataset.i]));
}
async function tileAction(r, a, path) {
    const m = $('#tilemenu');
    if (a === 'tags') { tagEditor(r); return; }
    m.classList.add('hidden');
    if (a === 'del' && path) askDeleteAuto({ key: r.key, id: r.id, path });
    if (a === 'play') openVideo({ id: r.id });
    if (a === 'resume') openVideo({ id: r.id, resume: true });
    if (a === 'next') { queue = [r.id, ...queue.filter(x => x !== r.id)]; saveQueue(); toast(`Plays next: ${r.name}`); }
    if (a === 'queue' && !queue.includes(r.id)) { queue.push(r.id); saveQueue(); toast(`Added to the queue (${queue.length})`); }
    if (a === 'hide') {
        try {
            await invoke('set_hidden', { key: r.key, on: !r.hidden });
            lib.filter(x => x.key === r.key).forEach(x => x.hidden = !r.hidden);
            toast(r.hidden ? `Hidden: ${r.name} – the filter “Hidden” shows it again` : `${r.name} is back in the library`, 4000);
            renderLibrary();
        } catch (e) { fail(e); }
    }
}
function tagEditor(r) {
    const m = $('#tilemenu');
    let tags = tagsOf(r);
    const draw = () => {
        const other = allTags().filter(t => !tags.includes(t));
        m.innerHTML = `<div class="tagedit"><span class="s-label">Tags for this video</span>
            <div class="chips">${tags.map(t => `<button class="on" data-t="${esc(t)}" title="Remove">${esc(t)} ✕</button>`).join('') || '<span class="hint">No tags yet</span>'}</div>
            <input class="s-input" id="tag-in" placeholder="New tag – Enter adds it" maxlength="40" spellcheck="false">
            ${other.length ? `<span class="s-label">Your other tags</span><div class="chips">${other.map(t => `<button data-add="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>` : ''}
            <div class="row"><div class="grow"></div><button class="s-btn s-btn-primary" id="tag-ok">Done</button></div></div>`;
        $$('[data-t]', m).forEach(b => b.onclick = () => { tags = tags.filter(t => t !== b.dataset.t); draw(); });
        $$('[data-add]', m).forEach(b => b.onclick = () => { tags.push(b.dataset.add); draw(); });
        const inp = $('#tag-in');
        inp.onkeydown = e => {
            if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); tags.push(inp.value.trim()); draw(); $('#tag-in').focus(); }
            if (e.key === 'Escape') m.classList.add('hidden');
        };
        $('#tag-ok').onclick = async () => {
            if (inp.value.trim()) tags.push(inp.value.trim());
            try {
                const saved = await invoke('set_tags', { key: r.key, tags });
                lib.filter(x => x.key === r.key).forEach(x => x.tags = saved ?? tags.join(','));
                m.classList.add('hidden');
                renderLibrary();
            } catch (e) { fail(e); }
        };
        inp.focus();
    };
    draw();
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
        ${rows.length ? `<ol>${rows.map((r, i) => `<li><span>${esc(r.name)}</span><button data-i="${i}" aria-label="Remove" title="Remove">${icon('i-x')}</button></li>`).join('')}</ol>`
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
        if (v.f) libF = { len: v.f.len || '', int: v.f.int || '', tag: v.f.tag || '', folder: v.f.folder || '' };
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
        empty.innerHTML = lib.length ? '<div>Nothing matches these filters.</div>'
            : busy ? `<div class="s-title-sm">Syncing your library…</div><div>Your videos show up here as they are found.</div>`
            : `<div class="s-title-sm">No videos yet</div><div>Add the folders with your videos. steamytoy shows every video that has a funscript with the same name – and can make one for the others.</div>
               <div class="row"><button class="s-btn" id="e-resync">${icon('i-refresh')}Resync library</button><button class="s-btn" id="e-folder">${icon('i-plus')}Add folder</button></div>`;
        $('#e-resync') && ($('#e-resync').onclick = () => resync());
        $('#e-folder') && ($('#e-folder').onclick = addFolder);
    }
    const autoN = lib.filter(r => r.auto).length;
    const noneN = lib.filter(r => !r.script_path).length;
    $('#lib-foot').innerHTML = `<span>${lib.length} videos · ${lib.length - autoN - noneN} real scripts, ${autoN} auto${noneN ? `, ${noneN} without a script` : ''}</span>
        <span>${S.library.folders.length === 1 ? 'Folder: ' + esc(S.library.folders[0]) : S.library.folders.length + ' folders'}</span>
        ${libSummary && libSummary.orphans ? `<span>${libSummary.orphans} scripts without a video → Settings · Library</span>` : ''}`;
    $('#lib-synced').textContent = S.library.last_sync ? `synced ${ago(S.library.last_sync)}` : '';
}

// thumbnails for folder videos: grab a frame in the background, one at a time
let thumbBusy = false;
async function queueThumbs() {
    if (thumbBusy || !T) return;
    thumbBusy = true;
    for (const r of lib.filter(r => !r.thumb_path)) {
        try {
            const data = await grabFrame(r.video_path, r);
            if (data) { r.thumb_path = await invoke('save_thumb', { id: r.id, data }); }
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
            if (!row.duration && isFinite(v.duration)) { row.duration = v.duration; invoke('set_duration', { id: row.id, secs: v.duration }); }
            v.currentTime = Math.min(v.duration * .2 || 1, 30);
        };
        v.onseeked = () => {
            clearTimeout(to);
            const c = document.createElement('canvas'); c.width = 384; c.height = 216;
            const g = c.getContext('2d');
            const r = Math.min(c.width / v.videoWidth, c.height / v.videoHeight) || 1;
            const w = v.videoWidth * r, h = v.videoHeight * r;
            g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
            g.drawImage(v, (c.width - w) / 2, (c.height - h) / 2, w, h);
            done(c.toDataURL('image/jpeg', .78));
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
        const spots = [.15, .35, .55, .75]; let k = 0;
        v.onloadedmetadata = () => { v.currentTime = (v.duration || 0) * spots[0]; v.play().catch(() => {}); };
        clearInterval(prevJump);
        prevJump = setInterval(() => { if (v.duration) { k = (k + 1) % spots.length; v.currentTime = v.duration * spots[k]; } }, 2500);
        th.appendChild(v);
    }, 350);
}
function stopPreview(tile) {
    clearTimeout(prevT); clearInterval(prevJump);
    tile.querySelectorAll('.thumb video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); });
}

// ------------------------------------------------------------------ sync test (toy timing calibration)
let calibOn = false, calibBpm = 90, audioCtx = null;
function openCalib() {
    if (toy?.state !== 'connected') { toast('Connect a toy first.'); return; }
    const stroke = toyKind() === 'stroke';
    $('#cb-title').textContent = `Sync test · ${shortName(toyName())}`;
    $('#cb-beat').classList.toggle('hidden', stroke);
    $('#cb-rail').classList.toggle('hidden', !stroke);
    $('#cb-how').innerHTML = stroke
        ? `The marker reaches the <b>top or bottom</b> exactly on every beat (with a click). ${esc(shortName(toyName()))} should arrive at the same moment.<br>Toy late → move the timing to the left (more −). Toy early → to the right.`
        : `The square flashes and clicks on every beat. ${esc(shortName(toyName()))} gives a <b>short pulse</b> – it should land exactly then.<br>Pulse late → move the timing to the left (more −). Pulse early → to the right.`;
    renderCalib();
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
    $('#cb-close').onclick = () => { calibStop(); $('#calib').classList.remove('on'); };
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
let syncIv = null, loopA = null, loopB = null;
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const FACTORY_FINE = { offset_ms: 0, stroke_min: null, stroke_max: null, speed_limit: null, strength: .8, curve: 'linear', smoothing: .25, invert: false, follow: 'line', speed_fit: true, fill_range: false, base_level: 0, pulse: 0, min_move: 6, skip_holds: true, hold_secs: 3, stroke_shape: 'straight', quiet_below: 0 };
/** The active toy's fine-tune (saved per toy, used for every video). */
function toyFine() { return { ...FACTORY_FINE, ...(tset().fine || {}), offset_ms: 0 }; }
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
async function confirmLeaveAuto() {
    // an unsaved edit in steamyedit first
    if (typeof edConfirmLeave === 'function' && !(await edConfirmLeave())) return false;
    // the steamyscript saves itself: a change still waiting is saved right now, nothing to ask
    if (cur?.auto && cur.dirty && cur.autoPath) { await autoSave(false, true); return true; }
    if (auFlow && cur?.auto) return askStopMaking();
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

async function openVideo(arg) {
    if (!(await confirmLeaveAuto())) return;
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
        loopA = loopB = null; $('#abmark').classList.add('hidden'); $('#pl-loop').classList.remove('on');
        v.src = fileSrc(o.info.video_path);
        // Continue watching: start where it stopped · queue / surprise me: start playing right away
        const startAt = arg.resume ? (lib.find(r => r.id === o.info.id)?.last_pos || 0) : 0;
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
        if (!arg.stay) show('fun');   // (stay: reopened in the background – e.g. its steamyscript deleted in steamylib)
        if (o.error) toast(o.error, 5000);
        const row = lib.find(r => r.id === o.info.id); if (row) { row.plays++; }
        // steamyscript: an existing one can be tuned; no script at all → the sidebar asks (nothing starts by itself)
        cur.autoPath = o.auto ? o.script?.path : null;
        cur.savedAuto = o.auto ? { ...o.auto } : null; cur.openAuto = cur.savedAuto ? { ...cur.savedAuto } : null;
        cur.autoKind = o.auto_kind || ''; cur.autoVersions = o.auto_versions || [];
        cur.realPath = o.real_path || null; cur.choice = o.choice || ''; cur.filled = null; cur.realPoints = null;
        cur.bandDb = savedBands(o.auto);
        cur.dirty = false;
        auFlow = null; auStatus('');                       // nothing left over from the last video
        renderAuto(); renderScriptInfo(); foldAutoFor(cur);
        loadSongMap(cur);
        // a funscript with long silent parts, and filling them is switched on: fill them (once the length is known)
        if (S.playback.fill_gaps && cur.realPath && !cur.auto && cur.script) {
            const c = cur, go = () => { if (cur === c && silentParts(c.script.points).length) fillGaps(c); };
            if (v.duration) go(); else v.addEventListener('loadedmetadata', go, { once: true });
        }
        if (tmOn && !tmRaf) tmRaf = requestAnimationFrame(tmDraw);
    } catch (e) { fail(e); }
}
// ------------------------------------------------------------------ steamyscript (built from the audio)
// new steamyscripts follow the music's beat and its drops ("On the beat", rhythm.rs); without a steady beat
// steamytoy falls back to following the sound by itself
const AUTO_DEFAULTS = { sensitivity: .5, density: .5, depth: 1, floor: 0, evenness: .3, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
// a stroker wants clear up-and-down moves: one stroke per beat, full height, steadier heights
const AUTO_DEFAULTS_STROKE = { sensitivity: .5, density: .5, depth: 1, floor: 0, evenness: .55, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
const autoDefaults = kind => {
    const toy = kind === 'stroke' || kind === 'vibrate' ? kind : '';
    const mine = defaultStyleFor(toy);          // your own default style for this kind of toy, if you set one
    const mv = styleVer(mine, toy);
    if (mv) return { ...mv, toy };
    return { ...(kind === 'stroke' ? AUTO_DEFAULTS_STROKE : AUTO_DEFAULTS), toy, auto_recipe: 'auto' };
};
// ---- your own styles (S.auto_styles) – saved settings under a name, shareable as one .steamystyle file
// ---- the steamyscript's finer settings (0.24.0): song parts, groove, hit shape, layers – defaults play as before
const AP_DEF = { mix_groove: 1, mix_build: 1, mix_drop: 1, mix_break: 1, spd_groove: 1, spd_build: 1, spd_drop: 1, build_ramp: .5, drop_impact: 'hit', breaks: 'auto',
    progression: 0, rest_min: 0, accent: 0, push_ms: 0, fills: 0, variety: 0, cut_accent: .6, hit_soft: 0, tail: .5, stroke_tilt: 0, short_fast: 0, layers: false, layer_kick: 1, layer_snare: .5, layer_voice: 0 };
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
// ------------------------------------------------------------------ the steamyscript card's first words (0.28.0)
function renderKind() {
    const st = $('#fun-studio'); if (!st) return;
    // the first time on a video: what a steamyscript is
    const ask = !cur?.auto && !cur?.script;
    if (ask) {
        $('#au-make-t').textContent = `Make a ${scriptWord()} ${KIND_FOR[wantedKind()] || ''}`;
        const txt = $('#au-ask > span'); if (txt) txt.innerHTML = 'steamytoy can write a <em>steamyscript</em> for it from the music: it finds the tempo, the build-ups, the breaks and the drops and turns them into moves – in a few seconds, saved next to the video. You can tune it while it plays.';
        const noai = $('#au-ask .au-noai'); if (noai) noai.textContent = 'No AI: plain sound analysis, done on your PC. Nothing is uploaded.';
    }
    const why = $('#gr-why');
    if (why) {
        const fromTab = cur?.info && !cur.auto && !cur.script;
        why.classList.toggle('hidden', !fromTab);
        if (fromTab) why.innerHTML = '♪ steamyscripts work best with <b>PMVs</b> and other music videos – the script follows the beat.';
    }
}
function renderCuts(p) {
    const el = $('#au-cuts'); if (!el) return;
    const busy = cur?.cutScan === 'busy';
    el.classList.toggle('hidden', !(busy || p?.cuts_done));
    el.innerHTML = busy ? '✂ Looking at the picture for cuts…' : p?.cuts?.length ? `✂ <b>${p.cuts.length} cuts</b> in the picture – the beats on them hit harder` : p?.cuts_done ? '✂ No hard cuts in the picture' : '';
    const maxLen = 1200;
    if (cur?.auto && cur.autoPath && !p?.cuts_done && !p?.handmade && !cur.cutScan && (cur.info?.duration || 0) <= maxLen) {
        const c = cur; c.cutScan = 'wait';
        setTimeout(() => { if (cur === c) scanCuts(c); }, 2500);
    }
}
/** The picture pass: the video's cuts. `first` = a step of making the script: the whole video is
 *  watched before the script is built – progress in the card, no rebuild afterwards (the build comes next). */
async function scanCuts(c, first = false) {
    if (!c?.info?.video_path) { if (c) c.cutScan = 'done'; return; }
    if (!first && (c.cutScan === 'busy' || c.cutScan === 'done')) return;
    c.cutScan = 'busy'; if (!first) renderCuts(c.auto);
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
    try {
        await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('video')); setTimeout(() => rej(new Error('timeout')), 15000); });
        if (!v.requestVideoFrameCallback || v.duration > 1200) throw new Error('skip');
        v.playbackRate = v.duration > 1200 ? 8 : 4;
        const step = (now, meta) => {
            if (cur !== c) return;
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
            if (first && v.duration) { const pc = Math.min(99, Math.round(t / 10 / v.duration)); if (pc !== lastPct) { lastPct = pc; if (cur === c) auStatus(`Watching the whole video… ${pc} %`, pc / 100); } }
            if (!v.ended) v.requestVideoFrameCallback(step);
        };
        v.requestVideoFrameCallback(step);
        await v.play();
        await new Promise(res => { v.onended = res; setTimeout(res, v.duration * 1000 / 4 + 20000); });
    } catch (e) { /* no picture to look at: nothing changes */ }
    v.pause(); v.removeAttribute('src'); v.load(); v.remove();
    if (cur !== c || !c.auto) { c.cutScan = null; return; }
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
    if (diffs.length < 10) { renderCuts(c.auto); return; }    // couldn't look at it (an unusual format): try again next time
    c.auto.cuts = cuts; c.auto.cuts_done = true;
    c.scanRate = diffs.length / Math.max(1, (diffs[diffs.length - 1][0] || 1) / 1000);   // frames looked at per second of video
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
const STYLE_KEYS = ['shape', 'sensitivity', 'density', 'depth', 'floor', 'evenness', 'freq_lo', 'freq_hi', ...Object.keys(AP_DEF)];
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
    && !!a.cuts_done === !!b.cuts_done && (a.engine_gen || 0) === (b.engine_gen || 0)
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
/** a steamyscript is being made for the open video and another one is about to open: ask – it stops the making
 *  (0.28.17; the same window as "Save the changes?", with its own words) */
function askStopMaking() {
    return new Promise(resolve => {
        const box = $('#unsaved'), c = cur, h = box.querySelector('.s-title-sm');
        const old = [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent];
        h.textContent = 'Stop making the steamyscript?';
        $('#uns-t').textContent = `steamytoy is still making the steamyscript for “${c.info?.name || 'this video'}”. Opening another video stops it – you can make it again later.`;
        $('#uns-discard').textContent = 'Stop it and open'; $('#uns-cancel').textContent = 'Keep making it';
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
        $('#au-busy-t').textContent = auFlow ? 'Making the steamyscript…' : (step ? AU_STEPS[step] + '…' : text);
        $('#au-busy-pc').textContent = exact ? Math.round(prog * 100) + ' %' : '';
        $('#au-bar').classList.toggle('indet', !exact);
        $('#au-prog').style.width = exact ? Math.round(prog * 100) + '%' : '';
        $('#au-busy-steps').innerHTML = flow.length > 1 ? flow.map((s, i) => `<li class="${i < k ? 'done' : i === k ? 'now' : ''}">${AU_STEPS[s]}</li>`).join('') : '';
        const vd = cur?.info?.duration || 0;
        $('#au-busy-note').textContent = step === 'read' ? 'Only the first time for this video – afterwards changes play instantly. You can keep watching.'
            : step === 'look' ? `The whole video is watched once, at 4× speed${vd ? ` – about ${Math.max(1, Math.round(vd / 4 / 60))} min` : ''}. Then the script is ready. You can keep watching.` : '';
        stageBusy(`${auFlow ? 'Making the steamyscript' : AU_STEPS[step] || text}${exact ? ' · ' + Math.round(prog * 100) + ' %' : '…'}`);
        return;
    }
    const st = $('#au-status');
    st.innerHTML = html;
    st.classList.toggle('ok', /class="ok-t"/.test(html));
    st.classList.toggle('warn', /class="warn-t"/.test(html));
    st.classList.toggle('err', /class="err-t"/.test(html));
    stageBusy(null);
}
/** The badge on the video while a steamyscript is being made (null = away; ok = a short green "done"). */
function stageBusy(text, ok = false) {
    const b = $('#stage-busy');
    clearTimeout(stageBusyT);
    if (text == null) { if (!b.classList.contains('ok')) b.classList.add('hidden'); return; }
    b.classList.remove('hidden'); b.classList.toggle('ok', ok);
    $('#stage-busy-t').textContent = text;
    if (ok) stageBusyT = setTimeout(() => { b.classList.add('hidden'); b.classList.remove('ok'); }, 3500);
}
function renderAuto() {
    setTimeout(tabSums, 0);
    setTimeout(renderFine, 0);   // funscript ↔ steamyscript: Toy feel shows (and the engine gets) the right thing
    const on = !!cur?.auto;
    $('#au-ctrl').classList.toggle('hidden', !on);
    $('#au-state').classList.toggle('hidden', !on);
    const ask = !!cur && !on && !cur.script && !cur.error;
    $('#au-ask').classList.toggle('hidden', !ask);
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
    const dirty = !!cur.dirty || !cur.autoPath;
    $('#au-state').classList.toggle('dirty', dirty);
    $('#au-state-t').textContent = dirty ? 'saving…' : '✓ saved for this video';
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
    $('#au-sens-f').classList.toggle('hidden', rhythm);   // "On the beat" doesn't use it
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
    if (nm) { const lk = cur?.autoPath ? scriptLook(cur.autoPath, p?.engine) : { pro: PRO_APP(), grind: p?.engine === 'grind' || $('#v-fun')?.dataset.kind === 'grind' }; const h = scriptBadge(lk); if (nm.innerHTML !== h) nm.innerHTML = h; }
    renderKind();
    $('#au-fname').textContent = `“video name ${autoSuffix()}${p.toy === 'stroke' ? ' stroke' : p.toy === 'vibrate' ? ' vibe' : ''}”`;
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
    lg.innerHTML = kinds.map(k => `<span class="k-${k}" title="${MAP_KINDS[k][1]}">${MAP_KINDS[k][0]}</span>`).join('')
        + (tempos.length > 1 ? '<span class="k-tempo" title="The tempo changes here – usually the PMV switches to the next song">new tempo</span>' : '');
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
    } catch (_) { /* no map – nothing to show */ }
}
/** Which steamyscript version plays – and, if the toy needs the other one, a button to make it. */
function renderAutoKind() {
    const el = $('#au-kind');
    if (auFlow) { el.classList.add('hidden'); return; }   // while it's being made, the progress says it all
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
    star.title = !base ? 'Keep it as a style first – then new videos can start with it' : isDef ? `New ${KIND_WORD[kind]} videos start with “${base.name}” – click: Balanced again` : `New ${KIND_WORD[kind]} videos start with “${base.name}”`;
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
        return `✓<button class="star${def ? ' on' : ''}" data-star="${i}" data-k="${k}" title="${def ? `New ${KIND_WORD[k]} videos start with it – click: Balanced again` : `New ${KIND_WORD[k]} videos start with it`}">★${def ? ' start' : ''}</button>`;
    };
    $('#sl-list').innerHTML = !list.length ? `<div class="sl-empty">No styles yet. Tune a steamyscript the way you like it, then <b>+ New from what you have now</b> – or import one someone shared.</div>`
        : `<div class="sl-row head"><span>Style</span><span>Vibrator</span><span>Stroker</span><span>steamyhelper</span><span></span></div>` + list.map((s, i) => `
        <div class="sl-row${i === on ? ' on' : ''}">
            ${slRename === i ? `<input class="s-input" id="sl-name" maxlength="60" value="${esc(s.name)}">` : `<b title="${esc(s.name)}">${esc(s.name)}</b>`}
            <span>${cell(s, i, 'vibrate')}</span><span>${cell(s, i, 'stroke')}</span>
            <span>${s.helper ? '✓' : '<span class="no">—</span>'}</span>
            <span class="acts">${slRename === i ? `<button data-a="ren-ok" data-i="${i}">OK</button><button data-a="ren-x" data-i="${i}">Cancel</button>`
                : `${cur?.auto ? `<button data-a="use" data-i="${i}" title="Use its ${KIND_WORD[kind]} version for this video">Use</button>` : ''}<button data-a="ren" data-i="${i}">Rename</button><button data-a="share" data-i="${i}">Share…</button><button data-a="del" data-i="${i}" class="danger">${slDelArm === i ? 'Really delete?' : 'Delete'}</button>`}</span>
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
    $('#au-own').innerHTML = list.map((s, i) => `<button data-own="${i}" class="${i === on ? 'on' : ''}${warnKind(s) ? ' kw' : ''}" title="${warnKind(s) ? `Only a vibrator version so far – click to make a stroker version (or use the vibrator one)` : `Use the ${KIND_WORD[kind]} version of “${esc(s.name)}” for this video`}"><b>${esc(s.name)}</b><small>${warnKind(s) ? '⚠ no stroker version · ' : ''}${forTxt(s)}${Object.entries(S.auto_style_default || {}).filter(([, n]) => n === s.name).map(([k]) => ` · ★ default ${k === 'stroke' ? 'stroke' : 'vibe'}`).join('')}</small></button>`).join('');
    $$('#au-own [data-own]').forEach(b => b.onclick = async () => {
        let s = myStyles()[+b.dataset.own]; if (!s || !cur?.auto) return;
        const got = await pickVersion(s, autoKindNow()); if (!got) return;
        s = got.style;
        cur.autoBase = s.name;
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands, edge: !!cur.auto.edge }; autoTune();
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
            cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands }; autoTune(); toast(`Imported “${st.name}” and used its ${KIND_WORD[autoKindNow()]} version for this video`);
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
    const env = await decodeEnvelope(c.info.video_path, p => { if (cur === c) auStatus(`Reading the audio… ${Math.round(p * 100)} %`, p); });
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
        return `<i class="${used(b) ? 'on' : ''}" style="height:${h}%" title="${fmtHz(b[0])}–${fmtHz(b[1])}: ${cur.bandDb[j].toFixed(0)} dB"><span>${fmtHz(b[0])}</span></i>`;
    }).join('') + sel;
}
async function autogenFirst(kind = wantedKind()) {
    const c = cur;
    $('#au-status').classList.remove('hidden');
    c.auto = autoDefaults(kind);
    const ds = defaultStyleFor(kind);
    if (ds) { c.autoBase = ds.name; applyStyleHelper(ds); }
    c.autoPath = null; c.savedAuto = null; c.autoKind = kind;   // a new file for this version
    renderAuto();
    const look = false;   // (a kind of script that needs the whole picture first would set this)
    auFlow = ['read', 'beat', 'save'];
    renderScriptInfo();      // (a video with a funscript: "Make a steamyscript too" goes away while it's made)
    // the card opens and comes into view, so the progress can't be missed
    const card = $('#fsec-auto');
    if (card && !card.open) { card._quiet = true; card.open = true; }
    auStatus('Reading the audio… 0 %', 0);
    requestAnimationFrame(() => $('#au-busy').scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    try {
        let r, env = null;
        const kept = await loadKeptSound(c);
        if (kept) auFlow = look ? ['look', 'beat', 'save'] : ['beat', 'save'];
        else { env = await readAudio(c); if (cur !== c) return; }
        if (look) {
            auStatus('Watching the whole video… 0 %', 0);
            await scanCuts(c, true);
            if (cur !== c) return;
        }
        auStatus('Building the script…', 1);
        r = kept ? await invoke('autogen_tune', { key: c.info.key, params: c.auto })
                 : await invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path });
        if (cur !== c) return;
        if (r.silent) { auFlow = null; c.auto = null; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> This video\'s audio is silent – there\'s nothing to build a script from.'); return; }
        if (!r.actions) { auFlow = null; c.dirty = true; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> No clear beats found. Try a higher sensitivity or more movements.'); return; }
        applyAuto(r);
        await autoSave(true);
        auFlow = null;
    } catch (e) {
        auFlow = null;
        if (cur !== c) return;
        c.auto = null; renderAuto();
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
        const r = await invoke('autogen_save', { key: c.info.key, videoPath: c.info.video_path, name: c.info.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: c.autoPath });
        c.autoPath = r.path; c.dirty = false; c.info.script_source = 'auto'; c.savedAuto = { ...c.auto };
        if (first && c.realPath) { c.choice = 'steamy'; invoke('script_choice_set', { key: c.info.key, choice: 'steamy' }).catch(() => {}); }
        const k = c.auto.toy === 'stroke' || c.auto.toy === 'vibrate' ? c.auto.toy : 'any';
        c.autoKind = k; c.autoVersions = [...new Set([...(c.autoVersions || []), k])];
        if (c.script) c.script.path = r.path;
        if (cur === c) {
            renderAuto(); renderScriptInfo();
            auFlow = null;
            if (quiet) auStatus('');   // (the header already says ✓ saved for this video)
            else auStatus(`<span class="ok-t">●</span> <b class="big">${first ? `✓ ${scriptWord()} ready – it plays now` : '✓ Saved'}</b><span class="cz">${esc(r.path.split(/[\\/]/).pop())}</span> · ${esc(r.place)}`);
            if (first) stageBusy(`✓ ${scriptWord()} ready – it plays now`, true);
            if (first) c.openAuto = { ...c.auto };
        }
        // the library learns about it – not after every little change
        clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, quiet ? 4000 : 0);
    } catch (e) {
        if (String(e) === 'need-audio') { autoTune(); return; }
        auFlow = null;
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
        if (st[card.dataset.card] === false || (st[card.dataset.card] === undefined && card.hasAttribute('data-folded'))) card.classList.add('folded');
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
    const P = () => cur?.auto;
    $$('#au-styles button').forEach(b => b.onclick = () => {
        if (!P() || !AUTO_STYLES[b.dataset.s]) return;
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AUTO_STYLES[b.dataset.s], toy: cur.auto.toy || '', edge: !!cur.auto.edge }; autoTune();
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
            const where = await invoke('autogen_delete', { key: t.key, path: t.path });
            toast(where === 'eagle' ? 'Deleted – it’s in Eagle’s trash' : 'Deleted – it’s in steamytoy’s “deleted steamyscripts” folder', 4000);
            // the video is open with this steamyscript: open it again without it
            // (from steamylib's right-click menu: in the background, where it was – the page stays on steamylib)
            if (cur?.info?.id === t.id && cur.autoPath && cur.autoPath.toLowerCase() === t.path.toLowerCase()) await openVideo({ id: t.id, at: video().currentTime || 0, stay: !$('#v-fun').classList.contains('on') });
            loadLibrary().catch(() => {});
        } catch (e) { fail(e); }
    };
    $('#hand-yes').onclick = () => handAnswer(true);
    $('#hand-no').onclick = () => handAnswer(false);
    $('#au-reset').onclick = () => { if (!P()) return; cur.auto = { ...autoDefaults(cur.auto.toy) }; autoTune(); };
    bindAP(P);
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
        st.innerHTML = `<span class="ok-t">●</span> Funscript ${cur.info.script_source === 'dropped' ? 'dropped in' : 'found'} · ${cur.script.actions} moves`;
    } else if (cur.error) {
        st.innerHTML = `<span class="err-t">●</span> ${esc(cur.error)}`;
    } else {
        st.innerHTML = `<span class="warn-t">⚠ Warning:</span> No funscript found · drop one onto the player`;
    }
    const both = !!cur.realPath && (cur.autoVersions || []).length > 0;
    $('#sc-choice').classList.toggle('hidden', !both);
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
async function chooseScript(choice) {
    const c = cur;
    if (!c?.realPath || (c.choice || '') === choice) return;
    if (!(await confirmLeaveAuto())) return;
    try {
        const r = await invoke('script_choose', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath, choice, kind: wantedKind() });
        if (cur !== c) return;
        c.choice = choice; c.script = r.script; c.error = null;
        c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
        c.autoPath = choice === 'steamy' ? r.script.path : null;
        c.autoKind = r.auto_kind || ''; c.autoVersions = r.auto_versions || c.autoVersions;
        c.bandDb = savedBands(r.auto); c.dirty = false; c.autoMap = null; c.autoNote = ''; c.filled = null; c.realPoints = null;
        auStatus(''); renderAuto(); renderScriptInfo(); sync();
        if (choice === 'steamy') { loadSongMap(c); const sec = $('#fsec-auto'); if (sec && !sec.open) { sec._quiet = true; sec.open = true; } }
        toast(choice === 'steamy' ? 'Plays the steamyscript – kept for this video' : 'Plays the funscript – kept for this video');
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
    $('#ft-note').textContent = toyName() ? `saved for ${shortName(toyName())} · all videos` : 'saved per toy';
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
const NEUTRAL_FEEL = { strength: 1, curve: 'linear', smoothing: 0, quiet_below: 0, stroke_shape: 'straight', fill_range: false, base_level: 0, pulse: 0 };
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
    if (toyName()) { tset().fine = { ...cur.settings, offset_ms: 0 }; save(); }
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
// A play/pause · B close call · X next drop · Y the drop before · LB/RB 5 s back/on · LT/RT slower/faster ·
// D-pad ↑↓ timing ±10 ms, ←→ 1 s · Back: steamyhelper · Start: STOP everything.
const GP_ACTIONS = {
    0: () => togglePlay(), 1: () => closeCall(), 2: () => jumpPart(1), 3: () => jumpPart(-1),
    4: () => seekBy(-5), 5: () => seekBy(5),
    6: () => gpRate(-1), 7: () => gpRate(1),
    12: () => setOffset(10), 13: () => setOffset(-10), 14: () => seekBy(-1), 15: () => seekBy(1),
    8: () => toggleMarker(), 9: () => { invoke('stop_all'); const v = video(); if (!v.paused) v.pause(); toast('Stopped – everything off'); },
};
let gpPrev = [];
function gpRate(d) { const v = video(); v.playbackRate = RATES[clamp(RATES.indexOf(v.playbackRate) + d, 0, RATES.length - 1)] || 1; msg(`Speed ${v.playbackRate}×`); $('#pl-rate').textContent = v.playbackRate + '×'; }
function gamepadTick() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) { gpPrev = []; return; }
    const gp = pads[0], now = gp.buttons.map(b => b.pressed || b.value > .5);
    const onPlayer = $('#v-fun').classList.contains('on') || $('#v-edit')?.classList.contains('on');
    now.forEach((p, i) => {
        if (!p || gpPrev[i]) return;
        if (i === 9) { GP_ACTIONS[9](); return; }               // Stop works everywhere
        if (onPlayer && cur && GP_ACTIONS[i]) GP_ACTIONS[i]();
    });
    gpPrev = now;
}
window.addEventListener('gamepadconnected', () => toast('Gamepad connected – A play · B close call · X next drop · LB/RB ±5 s · Start = STOP', 6000));
setInterval(gamepadTick, 50);   // (also while the window shows another tab – Start always stops)

function sync() {
    const v = video();
    if (!cur || !v.src) return;
    // repeat on: the engine goes round in a circle (no gap at the end, no jump at the start)
    invoke('player_sync', { playing: !v.paused && !v.ended && v.readyState >= 3, ms: v.currentTime * 1000, rate: v.playbackRate, loopMs: v.loop && isFinite(v.duration) ? v.duration * 1000 : 0 });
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
            if (row && !row.duration) { row.duration = v.duration; invoke('set_duration', { id: row.id, secs: v.duration }); }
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
    $('#pl-calm').onclick = closeCall;
    $('#lib-batch').onclick = openBatch;
    $('#batch-x').onclick = () => $('#batch').classList.add('hidden');
    $('#pl-next').onclick = e => jumpPart(e.shiftKey ? -1 : 1);
    $('#stage-skip-go').onclick = skipGapNow;
    $('#stage-skip-no').onclick = () => { if (gapSkip) gapDismissed = gapSkip.prev; gapSkip = null; $('#stage-skip').classList.add('hidden'); };
    $('#au-edge').onclick = e => { e.preventDefault(); if (!cur?.auto) return; cur.auto = { ...cur.auto, edge: !cur.auto.edge }; autoTune(); };
    $('#sc-fill').onclick = () => { if (cur?.filled) unfillGaps(); else fillGaps(); };
    $('#sc-also').onclick = () => { if (cur && cur.realPath && !cur.auto) { autogenFirst(); } };
    $('#au-make').onclick = () => {
        if (!(cur && !cur.script && !cur.auto)) return;
        toast('♪ steamyscripts work best with PMVs and other music videos – the script follows the beat');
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
function togglePlay() { const v = video(); if (!v.src) return; v.paused || v.ended ? v.play() : v.pause(); }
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
function onKey(e) {
    if (e.target?.matches?.('input, select, textarea, [contenteditable]')) return;
    if ($('#calib').classList.contains('on')) { if (e.key === 'Escape') $('#cb-close').click(); return; }
    if ($('#modal').classList.contains('on')) { if (e.key === 'Escape') closeSettings(); return; }
    if ($('#styleslib').classList.contains('on')) { if (e.key === 'Escape') closeStylesLib(); return; }
    const inPlayer = $('#v-fun').classList.contains('on');
    if (!inPlayer) return;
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
        case 'c': case 'C': closeCall(); break;
        case 'n': case 'N': jumpPart(e.shiftKey ? -1 : 1); break;
        case 'Escape': if (fs) toggleFs(); else { v.pause(); sub('library'); } break;
    }
}
function playerFrame() {
    requestAnimationFrame(playerFrame);
    const v = video();
    if (!$('#v-fun').classList.contains('on')) return;
    const d = v.duration || 0;
    $('#pl-time').textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    $('#done').style.width = d ? (v.currentTime / d * 100) + '%' : '0';
    if (S?.playback.show_script) drawScriptView();
    gapSkipTick();
}
// ------------------------------------------------------------------ steamyscripts for many videos (a folder, the view)
const batch = { state: 'idle', list: [], kinds: [], i: 0, made: 0, skipped: 0, paused: false, stop: false, started: 0 };
function batchTargets() { return libFiltered().filter(r => !r.script_path); }
function openBatch() {
    if (batch.state === 'idle' || batch.state === 'done') {
        batch.state = 'setup';
        batch.kinds = [wantedKind()];
    }
    $('#batch').classList.remove('hidden');
    renderBatch();
}
function renderBatch() {
    const el = $('#batch-body'), kindTxt = k => k === 'stroke' ? 'strokers' : 'vibrators';
    if (batch.state === 'setup') {
        const n = batchTargets().length;
        const style = k => defaultStyleFor(k)?.name || 'Balanced';
        el.innerHTML = n ? `<span><b>${n} video${n === 1 ? '' : 's'}</b> in this view ${n === 1 ? 'has' : 'have'} no script yet. steamytoy makes a steamyscript for each – one after the other, in the background. You can keep browsing and watching.</span>
            <div class="b-row">${['vibrate', 'stroke'].map(k => `<label class="s-switch${batch.kinds.includes(k) ? ' s-on' : ''}" data-bk="${k}"><i></i>For ${kindTxt(k)} <small>(${esc(style(k))})</small></label>`).join('')}</div>
            <span class="hint">Each video's sound is read once (kept for tuning later). The style is your start style for that kind of toy. Pick a folder or filter in steamylib first to make fewer.</span>
            <div class="b-row"><button class="s-btn s-btn-primary" id="batch-go" ${batch.kinds.length ? '' : 'disabled'}>Make ${n * batch.kinds.length} steamyscript${n * batch.kinds.length === 1 ? '' : 's'}</button></div>`
            : `<span>Every video in this view already has a script. Pick another folder or filter in steamylib.</span>`;
        el.querySelectorAll('[data-bk]').forEach(l => l.onclick = e => { e.preventDefault(); const k = l.dataset.bk; batch.kinds = batch.kinds.includes(k) ? batch.kinds.filter(x => x !== k) : [...batch.kinds, k]; renderBatch(); });
        $('#batch-go') && ($('#batch-go').onclick = runBatch);
        return;
    }
    const total = batch.list.length * batch.kinds.length, done = batch.i;
    const pc = total ? done / total : 0;
    const spent = (Date.now() - batch.started) / 1000, eta = done ? spent / done * (total - done) : 0;
    if (batch.state === 'running') {
        const r = batch.list[Math.floor(batch.i / batch.kinds.length)];
        const name = S.censor?.on && S.censor?.names !== false ? `video ${Math.floor(batch.i / batch.kinds.length) + 1}` : (r?.name || '');
        el.innerHTML = `<span><b>${done} of ${total}</b> made${batch.skipped ? ` · ${batch.skipped} skipped` : ''}${done ? ` · about ${fmt(eta)} left` : ''}</span>
            <div class="au-bar"><b style="width:${Math.round(pc * 100)}%"></b></div>
            <span class="b-now">${batch.paused ? 'Paused' : `Now: ${esc(name)}`}</span>
            <div class="b-row"><button class="s-btn" id="batch-pause">${batch.paused ? 'Go on' : 'Pause'}</button><button class="s-btn s-btn-ghost" id="batch-stop">Stop</button></div>`;
        $('#batch-pause').onclick = () => { batch.paused = !batch.paused; renderBatch(); };
        $('#batch-stop').onclick = () => { batch.stop = true; batch.paused = false; renderBatch(); };
        return;
    }
    el.innerHTML = `<span><span class="ok-t">●</span> <b>${batch.made} steamyscript${batch.made === 1 ? '' : 's'} made</b>${batch.skipped ? ` · ${batch.skipped} skipped (no sound, or nothing to follow)` : ''}${batch.stop ? ' · stopped' : ''}.</span>
        <span class="hint">They show in steamylib now – open one to tune it.</span>
        <div class="b-row"><button class="s-btn" id="batch-again">Make more</button></div>`;
    $('#batch-again').onclick = () => { batch.state = 'setup'; renderBatch(); };
}
async function runBatch() {
    Object.assign(batch, { state: 'running', list: batchTargets(), i: 0, made: 0, skipped: 0, paused: false, stop: false, started: Date.now() });
    renderBatch();
    const tick = setInterval(renderBatch, 1000);
    for (const r of batch.list) {
        if (batch.stop) break;
        let env = null;
        for (const kind of batch.kinds) {
            while (batch.paused && !batch.stop) await new Promise(res => setTimeout(res, 300));
            if (batch.stop) break;
            try {
                if (!env) {
                    await invoke('allow_file', { path: r.video_path });
                    env = await decodeEnvelope(r.video_path, () => {});
                    await invoke('autogen_keep', { key: r.key, env, videoPath: r.video_path });
                }
                const params = { ...autoDefaults(kind), toy: kind, bands: env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); }) };
                await invoke('autogen_save', { key: r.key, videoPath: r.video_path, name: r.name, params, existing: null });
                batch.made++;
            } catch (e) { batch.skipped++; }
            batch.i++;
        }
        if (batch.made && batch.made % 5 === 0) loadLibrary();
    }
    clearInterval(tick);
    batch.state = 'done';
    renderBatch(); loadLibrary();
    toast(`steamyscripts done: ${batch.made} made${batch.skipped ? `, ${batch.skipped} skipped` : ''}`, 6000);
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
/** The parts to jump to: drops and build-ups from the song map, else where the script starts moving again after a pause. */
function jumpTargets() {
    const map = cur?.autoMap;
    if (map?.sections?.length) return map.sections.filter(s => s[0] === 'drop' || s[0] === 'build-up').map(s => s[1]);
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
    const kind = cur.autoMap?.sections?.find(s => Math.abs(s[1] - t) < .01)?.[0];
    msg(kind ? `${kind === 'drop' ? 'Drop' : 'Build-up'} at ${fmt(t)}` : `Action again at ${fmt(t)}`);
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
    for (let k = 0; k < cols; k++) { g.fillStyle = col(speeds[k] / 500); g.fillRect(Math.floor(k * cw), 0, Math.ceil(cw), h); }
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
    const secs = showParts ? cur.autoMap?.sections : null;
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
    cv.style.filter = S.censor?.on ? getComputedStyle(v).filter : '';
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
function vibeLevels(pts, from, to, step) {
    const p = cur.settings || {}, t = tset();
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
        let tgt = Math.pow(raw, exp) * strength;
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
function drawScriptView() {
    const c = $('#sview');
    if (!c.offsetParent) return;
    const dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    if (!cur?.script) return;
    const now = video().currentTime * 1000 - (cur.settings?.offset_ms || 0) - (tset().latency_ms || 0);
    const from = now - svSpan * .3, to = now + svSpan * .7, X = t => (t - from) / (to - from) * w, Y = p => h - 4 * dpr - p / 100 * (h - 8 * dpr);
    const pts = cur.script.points;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m][0] < from) lo = m + 1; else hi = m; }
    // a vibrator: its real vibration as a pink area under the line (Curve, Strength, Smoothing … all show here)
    if (toyKind() === 'vibrate') {
        const lv = vibeLevels(pts, from, to, Math.max(2, Math.round(svSpan / 5000)));
        if (lv.length) {
            g.beginPath(); g.moveTo(X(lv[0][0]), h);
            lv.forEach(([tt, l]) => g.lineTo(X(tt), Y(l * 100)));
            g.lineTo(X(lv[lv.length - 1][0]), h); g.closePath();
            // "The line": pink fading to violet · "The speed": cyan fading to blue – you see at a glance which one plays
            const spd = cur.settings?.follow === 'speed', both = cur.settings?.follow === 'both';
            const grad = g.createLinearGradient(0, 0, 0, h);
            if (both) { grad.addColorStop(0, 'rgba(181,140,255,.6)'); grad.addColorStop(1, 'rgba(57,243,255,.2)'); }
            else if (spd) { grad.addColorStop(0, 'rgba(57,243,255,.55)'); grad.addColorStop(1, 'rgba(40,90,255,.25)'); }
            else { grad.addColorStop(0, 'rgba(255,61,242,.62)'); grad.addColorStop(1, 'rgba(155,59,255,.28)'); }
            g.fillStyle = grad; g.fill();
            // the outline only where it vibrates (no flat line along the bottom)
            g.beginPath(); let pen = false;
            lv.forEach(([tt, l]) => { if (l < .005) { pen = false; return; } pen ? g.lineTo(X(tt), Y(l * 100)) : g.moveTo(X(tt), Y(l * 100)); pen = true; });
            g.strokeStyle = both ? '#b58cff' : spd ? '#39f3ff' : '#ff3df2'; g.lineWidth = 1.8 * dpr; g.stroke();
        }
        // 100 % and the most it really plays here (Strength × the toy's max vibration) – the area can't go higher, and a
        // script hit at 100 % looked like 60 % without saying why (0.28.17)
        {
            const real = Math.min(tset().max_vibe ?? 1, cur.settings?.strength ?? .8);
            g.font = `${9.5 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
            const y100 = Math.round(Y(100)) + .5;
            g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(0, y100); g.lineTo(w, y100); g.stroke();
            g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText('100 %', w - 6 * dpr, y100 + 11 * dpr);
            if (real < .995) {
                const y = Math.round(Y(real * 100)) + .5, st = cur.settings?.strength ?? .8, mx = tset().max_vibe ?? 1;
                g.save(); g.setLineDash([2 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
                g.fillStyle = 'rgba(255,255,255,.6)';
                g.fillText(`your max ${Math.round(real * 100)} % · ${st <= mx ? `Strength ${Math.round(st * 100)} %` : `toy max ${Math.round(mx * 100)} %`}`, w - 6 * dpr, y - 4 * dpr);
            }
            g.textAlign = 'left';
        }
        // Quiet below: a dashed line where the toy switches off
        const qb = cur.settings?.quiet_below || 0;
        if (qb > 0) {
            const y = Math.round(Y(qb * 100)) + .5;
            g.save(); g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1 * dpr;
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
            g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `${10 * dpr}px Inter, Segoe UI, sans-serif`;
            g.fillText(`quiet below ${Math.round(qb * 100)} %`, 6 * dpr, y - 4 * dpr);
        }
    }
    // with a stroker and Stroke shape round / peak, longer strokes are drawn on the same curve the toy follows
    const shape = toyKind() === 'stroke' ? (cur.settings?.stroke_shape || 'straight') : 'straight';
    g.strokeStyle = '#b4b2bd'; g.lineWidth = 1.5 * dpr; g.lineJoin = 'round'; g.beginPath();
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
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(Math.round(X(now)), 0, Math.max(1, dpr), h);
}
// Drag the script view sideways to move through the video – like pulling the line itself:
// drag left = further into the video. The view shows 10 s, so its full width = 10 s.
// While dragging, the video pauses (the toy rests) and plays on afterwards if it was playing.
// ---- 0.25.0: zoom (mouse wheel, − / +) and height (drag the top edge), both remembered
let svSpan = clamp(+localStorage.getItem('st-sview-span') || 10000, 3000, 60000);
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
    el.addEventListener('wheel', e => { e.preventDefault(); svSetSpan(svSpan * (e.deltaY > 0 ? 1.2 : 1 / 1.2)); }, { passive: false });
    $('#sv-zin').onclick = e => { e.stopPropagation(); svSetSpan(svSpan / 1.5); };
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
function bindSettings() {
    $('#gear').onclick = openSettings;
    $('#closeset').onclick = closeSettings;
    $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeSettings(); });
    $$('#snav button').forEach(b => b.onclick = () => {
        $$('#snav button').forEach(x => x.classList.toggle('on', x === b));
        $$('.spage').forEach(p => p.classList.toggle('on', p.dataset.p === b.dataset.p));
    });
    $('#set-addf').onclick = addFolder;
    $('#as-name').addEventListener('input', () => {
        S.library.auto_suffix = cleanSuffix($('#as-name').value);
        renderAutoName(); save();
    });
    $('#as-name').addEventListener('blur', () => { $('#as-name').value = autoSuffix(); renderAutoName(); });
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
        <span>The strongest the Gush ever vibrates. Everything else scales below it. Start lower if you're not sure.</span>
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
        <span>Bluetooth and the toy's motor make it a little late. The <b>sync test</b> finds the exact value in about 30 seconds: you tap along to a beat while the toy plays it. You can also do it later – Settings → Toys or the Timing card in steamybeat.</span>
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
async function addFolder() {
    const f = await invoke('pick_folder');
    if (!f) return;
    if (!S.library.folders.includes(f)) {
        S.library.folders.push(f);
        // every video it finds, scripted or not – the marks on the tiles tell them apart
        S.library.all_video_folders = [...(S.library.all_video_folders || []), f];
    }
    save(); renderSettings();
    setTimeout(() => resync(), 300);
}
function renderSettings() {
    renderSwitches();
    // toys
    const entries = Object.entries(S.toys);
    $('#set-toys').innerHTML = entries.length ? entries.map(([n, t], i) => `
        <div class="sgroup" style="padding-top:10px">
            <div class="mytoy" style="padding:0"><div class="ic">${icon(t.kind === 'stroke' ? 'i-stroke' : 'i-wave')}</div>
                <div class="what">${esc(n)}<small>${t.kind === 'stroke' ? 'Stroke' : 'Vibrate'} · ${/gush 2|handy 2 pro/i.test(n) ? 'tested' : 'untested'} · last connected ${esc(when(t.last_connected))}</small></div>
                <button class="s-btn s-btn-ghost" data-setup="${esc(n)}" title="The first-time setup once more: limits with a try, then the toy timing">Set up again</button>
                <button class="s-btn s-btn-ghost" data-forget="${esc(n)}">Forget</button></div>
            <div class="field"><div class="top">Toy timing<b>${fmtMs(t.latency_ms ?? 0)}</b></div><input type="range" class="rng" min="-400" max="200" step="5" data-toy="${i}" data-k="latency_ms" value="${t.latency_ms ?? 0}"></div>
            ${t.kind === 'stroke' ? `
                <div class="field"><div class="top">Lowest point<b>${Math.round(t.stroke_min)}</b></div><input type="range" class="rng" min="0" max="100" data-toy="${i}" data-k="stroke_min" value="${t.stroke_min}"></div>
                <div class="field"><div class="top">Highest point<b>${Math.round(t.stroke_max)}</b></div><input type="range" class="rng" min="0" max="100" data-toy="${i}" data-k="stroke_max" value="${t.stroke_max}"></div>
                <div class="field"><div class="top">Speed limit<b>${Math.round(t.speed_limit * 100)} %</b></div><input type="range" class="rng" min="5" max="100" data-toy="${i}" data-k="speed_limit" value="${t.speed_limit * 100}"></div>`
            : `<div class="field"><div class="top">Max vibration<b>${Math.round(t.max_vibe * 100)} %</b></div><input type="range" class="rng" min="5" max="100" data-toy="${i}" data-k="max_vibe" value="${t.max_vibe * 100}"></div>`}
        </div>`).join('') : '<div class="hint">No toys yet. Toys you connect show up here with their safety caps.</div>';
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
            <div class="pv-act"><button class="s-btn s-btn-ghost" data-pv-open="${i.id}" title="Open the folder">Open</button><button class="s-btn s-btn-danger" data-pv-del="${i.id}" data-note="${esc(i.delete_note)}" ${empty ? 'disabled' : ''}>Delete</button></div>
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
    $('#pv-all').onclick = e => askThenDelete(e.currentTarget, 'all', 'Deletes settings, library, play history, thumbnails, spare steamyscripts, logs and the window cache. Your videos and scripts stay.');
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
    $('#ab-edintro').onclick = () => { localStorage.removeItem('st-ed-intro'); closeSettings(); show('edit'); };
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
    // once per new version: a short note
    if (newer && S.updates.notified !== i.latest) {
        S.updates.notified = i.latest; save();
        setTimeout(() => toast(`steamytoy ${i.latest} is out – click "Update ${i.latest}" at the top`, 7000), 800);
    }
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
function renderAutoName() {
    const el = $('#as-name');
    if (document.activeElement !== el) el.value = autoSuffix();
    const v = cleanSuffix(el.value) || scriptWord();
    $('#as-prev').textContent = `My video ${v} vibe.funscript`;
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
        const opt = `<button class="s-btn allv ${on ? 'on' : ''}" data-all="${i}" title="${on ? 'Showing every video, with or without a funscript – click for scripted ones only' : 'Showing only videos with a funscript – click to show all videos'}">${on ? 'All videos' : 'Scripted only'}</button>`
            + (k.eagle && on ? `<button class="s-btn s-btn-ghost" id="ef-open" title="Only show all videos of some Eagle folders">${efSel ? '<span id="ef-sum"></span>' : 'Whole library'} ▾</button>` : '');
        return `<div class="folder${k.exists === false ? ' missing' : ''}">${icon('i-folder')}<span title="${esc(f)}">${esc(f)}${k.eagle ? ' <span class="s-pill" title="Recognised as an Eagle library">Eagle library</span>' : ''}${k.exists === false ? ' <span class="s-pill" title="This folder is not there right now">not found</span>' : ''}</span>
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
    renderAutoName(); renderEditDir(); renderEagleDest();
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
        playback: { stop_on_pause: true, show_script: true, show_keys: false, default_offset: 0, volume: .7 },
        window: {}, dev_sim: '', updates: { check: false, last_check: 0, latest: '', error: '', notified: '' }
    },
    toy: { state: 'connected', toy: { name: 'Lovense Gush 2', kind: 'vibrate', tested: true, battery: 78, since: Date.now() / 1000 - 600, sim: false }, lost: null, lost_at: 0, pending: null, paused: false, search_ends: 0,
        log: [['', 'Scanning Bluetooth… switch your toy on'], ['ok', 'Found Lovense Gush 2 (known toy)'], ['ok', 'Connected · max vibration 85 %']].map(([level, msg], i) => ({ t: Date.now() / 1000 - 600 + i * 2, level, msg })) },
    lib() {
        if (this._lib) return this._lib;
        const names = ['Beach sunset loop', 'Neon city ride', 'Slow rhythm study', 'Rainy window', 'Bass test 120 bpm', 'Forest walk', 'Night drive', 'Ocean waves'];
        const speeds = [90, 210, 140, 260, 380, 160, -1, 300], tags = ['slow', 'favourite mix', '', 'rain', 'bass,fast', '', '', 'slow'];
        const strip = i => Array.from({ length: 48 }, (_, k) => Math.max(0, Math.min(15, Math.round(7 + 6 * Math.sin(k / (3 + i) + i) + (k % 7 === 0 ? 3 : 0))))).map(v => v.toString(16)).join('');
        return this._lib = names.map((name, i) => ({ id: i + 1, key: 'k' + i, source: 'folder', eagle_id: '', name, video_path: [`D:\\Videos\\Scripted\\Beach\\`, 'D:\\Videos\\Scripted\\', 'D:\\Videos\\Music\\Slow\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`, 'D:\\Videos\\Scripted\\City\\Night\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`, 'D:\\Videos\\Music\\', `D:\\Eagle\\Clips.library\\images\\K${i}.info\\`][i] + name + '.mp4', folders: ['', '', '', 'F1', '', 'F1a', '', ''][i], script_path: i === 6 ? '' : 'x' + i + '.funscript', thumb_path: '', duration: 100 + i * 137, size: 0, added: 1e9 - i, auto: i === 3 || i === 5, autos: i === 3 ? 'vibrate' : i === 5 ? 'vibrate,stroke' : '', auto_paths: i === 3 ? `D:/Eagle/Clips.library/images/K3.info/${name} steamyscript vibe.funscript` : i === 5 ? `D:/Eagle/Clips.library/images/K5.info/${name} steamyscript vibe.funscript|D:/Eagle/Clips.library/images/K5.info/${name} steamyscript stroke.funscript` : '', plays: i % 3, last_played: Date.now() / 1000 - i * 5000, last_pos: i % 3 ? 40 : 0, fav: false, tags: tags[i], hidden: false, speed: i === 6 ? -1 : speeds[i], strip: i === 6 ? '' : strip(i) }));
    },
    async invoke(c, a) {
        switch (c) {
            case 'get_state': return { version: '', settings: this.settings, toy: this.toy, data_dir: 'C:\\Users\\you\\AppData\\Roaming\\steamytoy', vibe: null };
            case 'library_list': return this.lib().map(r => ({ ...r }));
            case 'library_fill_stats': return 0;
            case 'style_export': return 'Desktop/' + a.style.name + '.steamystyle';
            case 'style_import': return { steamytoy_style: 1, name: "Friend's hard drops", made_for: 'stroke', settings: { shape: 'rhythm', sensitivity: .5, density: .3, depth: .9, floor: .1, evenness: .6, freq_lo: 30, freq_hi: 120 } };
            case 'update_info': return { on: this.settings.updates.check, checked: 0, latest: '', newer: false, error: '' };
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
            case 'edit_auto': { const o = []; for (let t = 180, i = 0; t < 240000; t += 60000 / 145, i++) { o.push([t, a.params.toy === 'stroke' ? Math.round(a.params.floor * 100) : Math.round(a.params.depth * 100 * (.6 + .4 * Math.sin(i / 3)))]); o.push([t + 200, a.params.toy === 'stroke' ? Math.round(a.params.depth * 100) : Math.round(a.params.floor * 100)]); } return o; }
            case 'edit_grid': { const b = []; for (let t = 180; t < 240000; t += 60000 / 145) b.push(t); return { beats: b, sections: [['groove', 0, 20], ['build-up', 20, 34], ['break', 34, 38], ['drop', 38, 80]] }; }
            case 'edit_preview': return null;
            case 'toy_try_vibe': case 'toy_try_stroke': case 'edit_live': return null;
            case 'library_check': return [{ id: 2, name: this.lib()[1].name, kind: 'long', detail: 'The script runs to 6:12 – the video is only 4:03 long. Probably a script for another version of the video.' }, { id: 4, name: this.lib()[3].name, kind: 'short', detail: 'The script ends at 1:20 – the video runs 5:10. Maybe only part of it is scripted, or it belongs to a shorter cut.' }, { id: 5, name: this.lib()[4].name, kind: 'copy', detail: 'Exactly the same moves as the script of: ' + this.lib()[6].name + ' – a copy under another name?' }];
            case 'edit_save': return { path: a.path, backup: 'C:/Users/you/AppData/Roaming/steamytoy/edit-backups/2026-11-29 – video.funscript' };
            case 'edit_save_as': return 'C:/Videos/video.funscript';
            case 'edit_save_to': return null;
            case 'autogen_save': return { path: 'C:/Videos/Neon city ride steamyscript vibe.funscript', place: 'next to the video' };
            case 'autogen_tune': {
                const pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                return { silent: false, actions: pts.length, duration_ms: 168000, points: pts, note: this.songNote, map: this.songMap };
            }
            case 'open_video': if (a.id === 2) {
                // a video with a steamyscript (a song map as the engine makes it: 145 BPM, a short tempo change)
                const pts = []; for (let t = 0; t < 168000; t += 410) pts.push([t, pts.length % 2 ? 26 : 82 + Math.random() * 18]);
                const auto = { ...AUTO_DEFAULTS, toy: 'vibrate' };
                return { info: { id: 2, key: 'k1', name: this.lib()[1].name, video_path: '', script_path: 'x', script_source: 'auto' }, script: { path: 'x', actions: pts.length, duration_ms: 168000, points: pts },
                    auto, auto_kind: 'vibrate', auto_versions: ['vibrate'], settings: null, fav: false };
            } {
                const pts = []; for (let t = 0; t < 240000; t += 300 + Math.random() * 400) pts.push([t, pts.length % 2 ? 10 + Math.random() * 20 : 70 + Math.random() * 30]);
                return { info: { id: a.id, key: 'k', name: this.lib()[0].name, video_path: '', script_path: 'x', script_source: 'library' }, script: { path: 'x', actions: pts.length, duration_ms: 240000, points: pts }, settings: { offset_ms: -40, stroke_min: null, stroke_max: null, speed_limit: null, strength: .6, curve: 'linear', smoothing: .25, invert: false }, error: null };
            }
            default: return null;
        }
    }
};

boot().catch(e => { console.error(e); toast('steamytoy failed to start: ' + e, 10000); });
