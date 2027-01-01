'use strict';
/* the settings window, what's new, updates, privacy, where steamyscripts go */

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
    $$('#set-zoom button').forEach(b => b.onclick = () => { localStorage.setItem('st-ui-zoom', b.dataset.v); uiZoomApply(); });   // (1.37.0: also on the first-start screen, feedback 003-02)
    uiZoomApply();
    $('#closeset').onclick = closeSettings;
    $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeSettings(); });
    $$('#snav button').forEach(b => b.onclick = () => {
        if (setQ()) { const p = $(`.spage[data-p="${b.dataset.p}"]`); if (!p.classList.contains('sx-miss')) $('#set-main').scrollTop = p.offsetTop - 18; return; }
        setPage(b.dataset.p);
    });
    const q = $('#set-q'); q.oninput = setFind;
    q.onkeydown = e => { if (e.key !== 'Escape') return; e.stopPropagation(); if (q.value) { q.value = ''; setFind(); } else closeSettings(); };
    bindSee();
    $('#set-gokeys').onclick = () => { closeSettings(); show('home'); setTimeout(() => $('#ht-seg [data-ht-mode="keys"]')?.click(), 200); };
    $('#set-orph-b').onclick = () => { const l = $('#set-orph'), open = l.classList.toggle('hidden'); $('#set-orph-b').textContent = open ? 'Show them' : 'Hide them'; };
    $('#set-keys').innerHTML = SET_KEYS.map(([n, k, d]) => `<div class="sx-row"><div class="t"><b>${n}</b>${d ? `<span>${d}</span>` : ''}</div><div class="c">${k.map(x => `<kbd>${x}</kbd>`).join('')}</div></div>`).join('');
    $('#set-addf').onclick = addFolder;
    $('#ss-skip').onclick = () => closeSSetup();
    $('#ss-done').onclick = () => closeSSetup();
    $('#ssren-x').onclick = () => $('#ssren').classList.remove('on');
    $('#ssren-go').onclick = ssRenameGo;
    $('#ss-wipe-btn').onclick = wipeOpen; $('#wipe-x').onclick = () => { if (!wipeBusy) $('#wipe').classList.remove('on'); }; $('#wipe-go').onclick = wipeGo;
    $('#ssren-later').onclick = () => { $('#ssren').classList.remove('on'); toast('Kept the old names. Rename them any time in Settings → Scripts.', 6000); };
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
            const p = await invoke('export_settings', { includeVideo: $('#exp-video').classList.contains('s-on'), window: winChoices() });
            if (p) $('#exp-note').innerHTML = `Saved: <span class="cz-f">${esc(p)}</span>`;
        } catch (e) { fail(e); }
    };
    $('#imp').onclick = async () => {
        try {
            const r = await invoke('import_settings');
            if (r) { S = r[0]; $('#imp-note').textContent = 'Loaded.'; renderAllAfterImport(); winChoicesBack(r[1]); }
        } catch (e) { fail(e); }
    };
    $$('#dev-sim button').forEach(b => b.onclick = () => { S.dev_sim = b.dataset.v; save(); renderSettings(); });
}
function renderAllAfterImport() { renderSwitches(); renderToy(); renderVibe(); renderPatterns(); renderEditor(); renderTriggers(); renderSettings(); setReveal(S.playback.show_script, false); }
function openSettings(page = '', spot = '', tip = '') {
    $('#set-q').value = ''; renderSettings(); $('#modal').classList.add('on'); setPage(typeof page === 'string' && page || $('#snav .on')?.dataset.p || 'toys'); seeOpen();
    if (spot) setTimeout(() => hmSpot(spot, tip), 60);
}
function closeSettings() { thrustEnd();   // (1.182.0: the search for the start value ends with its window)
    seeClose(); $('#modal').classList.remove('on'); renderToy(); renderVibe(); }
// ---- 1.86.0 (Road No163, the user's pick "3, see it"): eight short pages, one search over all of them; the right side is in see.js
const SET_PAGES = { library: 'lib', playback: 'watch', hotkeys: 'keys', backup: 'priv', privacy: 'priv' };   // (the pages' old names)
function setPage(p) {
    p = SET_PAGES[p] || p;
    $$('#snav button').forEach(x => x.classList.toggle('on', x.dataset.p === p));
    $$('.spage').forEach(x => x.classList.toggle('on', x.dataset.p === p));
    if ($('#set-q').value) $('#set-q').value = '';
    setFind(); $('#set-main').scrollTop = 0;
    if (p === 'priv') renderPrivacy();
    if (see.on) seeRow(null);
}
const setQ = () => $('#set-q').value.trim().toLowerCase();
/** every row of every page that has all the words, in its name, its line, its choices or its older name */
function setFind() {
    const q = setQ(), words = q.split(/\s+/).filter(Boolean), was = $('#modal').classList.contains('finding'); let all = 0;
    $('#modal').classList.toggle('finding', !!q);
    for (const p of $$('.spage')) {
        let n = 0;
        for (const g of p.querySelectorAll('.sx-gr')) {
            let m = 0;
            const gl = g.querySelector('.sx-gl, .sx-toyh')?.textContent || '';
            for (const r of g.querySelectorAll('.sx-row')) {
                const t = (gl + ' ' + r.textContent + ' ' + (r.dataset.find || '') + ' ' + (r.dataset.say || '')).toLowerCase().replace(/’/g, "'"), hit = words.every(w => t.includes(w.replace(/’/g, "'")));
                r.classList.toggle('sx-miss', !hit); if (hit && !r.classList.contains('hidden')) m++;
            }
            g.classList.toggle('sx-miss', !!q && !m); if (!g.classList.contains('hidden')) n += m;
        }
        p.classList.toggle('sx-miss', !!q && !n); all += n;
        const b = $(`#snav [data-p="${p.dataset.p}"]`); b.classList.toggle('none', !!q && !n); b.querySelector(':scope > i').textContent = q && n ? n : '';
    }
    $('#set-none').classList.toggle('hidden', !q || all > 0); $('#set-none').textContent = `Nothing called “${$('#set-q').value.trim()}”.`;
    if (!!q !== was) $('#set-main').scrollTop = 0;
}
/** the keys in the player (onKey in app.js): only shown here. A new key there gets its line here */
const SET_KEYS = [['Play or pause', ['Space']], ['5 seconds back or on', ['←', '→']], ['Back to the start', ['Home']], ['Slower or faster', ['[', ']']],
    ['Rest, while you hold it', ['Z']], ["I'm close", ['E']], ['Finish, while you hold it', ['X']], ['Weaker or stronger', ['−', '=']],
    ['Shorter or longer strokes', ['↓', '↑'], 'With Shift the strokes move down or up.'], ['The clip’s next script', ['V'], 'With Shift the one before.'], ['Next part', ['N'], 'With Shift the one before.'], ['Timing 10 ms', [',', '.']],
    ['Script line', ['H']], ['steamyhelper', ['M']], ['Fullscreen', ['F']], ['Loop a part', ['L']], ['Repeat the video', ['R']], ['gen’s sidebar', ['S']], ['vibe’s column', ['B']],
    ['Undo or redo in the tab you’re in', ['Ctrl + Z', 'Ctrl + Y'], 'library, gen and edit. The same as ↶ ↷ beside the tab.'], ['Lock steamytoy', ['Ctrl + L'], 'When the app lock is on.']];
// ---- the choices the window keeps itself (not in settings.json): they go into the backup file and come back with it
const WIN_KEEP = /^st-(blind-.+|beat-plain|need-classic|upd-never|ui-zoom|pro-hidden|pins-.+|slim2-.+|slim4-.+|follows-.+|aiview|aiview-opts|sv|sv-layers|sv-wave|sview-.+|libsort|libview|lib-saved|libtree-w|vibe-script|cards|classic-beat|beat-eyes|fix-mine|k4-opts|lq-set|lq-way|minilib|ml-.+|ex-only|ex-pack|ex-how|ex-form|edbig|ed-grid-a|ed-wave|ed-look|ed-pats|ed-h|funside.*|tmark-on|tmark-style|helper-looks|helper-moved|helper-calm|vkind|gen-mode|home-most|fsec|fb-draw|draw-tool|draw-ink|hero-keep|hs-strip|pl|pl-tab|quiet|ol-pins-.+|ol-open-.+|ol-order-.+|sh-off-.+|sh-saw-.+|sh-hs-.+|sb-order-.+|slim3-.+|lq-toy|hero-spot-.+|hero-ok-.+|bar-.+|backdrop)$/;
// (1.173.0, new bug 6) the names that came later, and what a file says that knows them. A file from before says nothing about them, so loading
// it leaves them as they are (else an old backup would wipe the places you showed Hero). A name that comes later still: a new number and list
const WIN_LATE = /^st-(sh-off-.+|sh-saw-.+|sh-hs-.+|sb-order-.+|slim3-.+|lq-toy|hero-spot-.+|hero-ok-.+)$/, WIN_LATE3 = /^st-(helper-moved)$/, WIN_KNOWS = 'names';
function winChoices() { const o = { [WIN_KNOWS]: '3' }; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (WIN_KEEP.test(k)) o[k] = localStorage.getItem(k); } } catch (_) {} return o; }
function winChoicesBack(w) {
    if (!w || !Object.keys(w).length) return;   // (a file from before 1.86.0)
    const n = +w[WIN_KNOWS] || 0, stays = k => n < 2 && WIN_LATE.test(k) || n < 3 && WIN_LATE3.test(k);
    const put = () => { for (const k of Object.keys(winChoices())) if (!stays(k)) localStorage.removeItem(k); for (const [k, v] of Object.entries(w)) if (WIN_KEEP.test(k)) localStorage.setItem(k, v); };
    if (auFlow || lqRun || k4Run) { put(); toast('Loaded. Close steamytoy and start it again to see all of it.', 6000); return; }
    toast('Loaded. steamytoy opens again with it.'); invoke('stop_all').catch(() => {});
    setTimeout(() => { put(); location.reload(); }, 900);
}
/** (1.139.0, research 12, the user's pick 1) when a setting applies: one small grey line under its name */
const SX_WHEN = { 'Max vibration': 'this toy · at once', 'Ramp-up': 'all your vibrators · from the next pattern', 'Timing': 'this toy · at once', 'Set up again': 'this toy · asks first',
    'Range': 'this toy · at once', 'Speed limit': 'this toy · at once', 'Invert the stroke': 'this toy · at once',
    'Thrusting': 'this toy · at once', 'Max thrusting': 'this toy · at once', 'Starts at': 'this toy · at once', 'One thrust per peak': 'this toy · at once' };
const sxRow = (name, line, ctl, attr = '') => `<div class="sx-row" ${attr}><div class="t"><b>${name}</b>${line ? `<span>${line}</span>` : ''}${SX_WHEN[name] && /data-(toy|inv|setup|sync|rg|thrust|peaks)=/.test(ctl) ? `<small class="sx-when">${SX_WHEN[name]}</small>` : ''}</div><div class="c">${ctl}</div></div>`;
/** one toy: its limits, its timing, the setup again */
function setToy(n, t, i) {
    const st = t.kind === 'stroke', on = toy?.state === 'connected' && toy?.toy?.name === n, bat = on ? toy.toy.battery : null;
    const sl = (k, min, max, step, v, lab, name) => `<input type="range" class="rng" min="${min}" max="${max}" step="${step}" data-toy="${i}" data-k="${k}" value="${v}" aria-label="${name}"><b class="v">${lab}</b>`;
    const pct = v => Math.round(v * 100), lo = Math.round(t.stroke_min), hi = Math.round(t.stroke_max);
    return `<div class="sx-gr"><div class="sx-box"><div class="sx-toyh">${icon(st ? 'i-stroke' : 'i-vib')}<div><b>${esc(n)}</b><span>${st ? 'stroker' : 'vibrator'}${/gush 2|handy 2 pro/i.test(n) ? '' : ' · untested'} · ${on ? 'connected' : `last on ${esc(when(t.last_connected))}`}${bat != null ? ` · ${bat} %${batOld(toy.toy) ? ` ${batOld(toy.toy)}` : ''}` : ''}</span></div><em class="${on ? 'on' : ''}"></em></div>`
        + (st ? sxRow('Range', 'The lowest and the highest point it goes to.', `<div class="sx-rg" data-rg="${i}" style="--a:${lo}%;--b:${hi}%"><input type="range" min="0" max="100" value="${lo}" aria-label="Lowest point"><input type="range" min="0" max="100" value="${hi}" aria-label="Highest point"></div><b class="v">${lo} – ${hi}</b>`, 'data-pic="range" data-say="The strokes stay between the two lines." data-find="lowest highest point"')
            + sxRow('Speed limit', 'It never moves faster than this.', sl('speed_limit', 5, 100, 1, pct(t.speed_limit), pct(t.speed_limit) + ' %', 'Speed limit'), 'data-pic="speed" data-say="Grey is what the script wants, pink is your toy."')
            + sxRow('Invert the stroke', 'Up becomes down.', `<label class="s-switch${t.invert ? ' s-on' : ''}" data-inv="${esc(n)}"><i></i></label>`, 'data-pic="invert" data-say="Pink is turned round."')
        : sxRow('Max vibration', 'It never goes above this, whatever plays.', sl('max_vibe', 5, 100, 1, pct(t.max_vibe), pct(t.max_vibe) + ' %', 'Max vibration'), 'data-pic="limit" data-say="The dashed line is your limit."')
            + sxRow('Ramp-up', 'How softly a pattern starts, when you play without a video.', sl('ramp', 0, 3000, 100, S.vibe.ramp_ms ?? 800, htRamp(S.vibe.ramp_ms ?? 800), 'Ramp-up'), 'data-pic="ramp" data-say="The same for all your vibrators."'))
        + sxRow('Timing', `Earlier or later, until ${st ? 'it turns' : 'you feel it'} exactly on the beat.`, `<button class="s-btn" data-sync="${esc(n)}">Sync test</button><button class="s-btn" data-tapalong="${esc(n)}">Tap along</button>` + sl('latency_ms', -400, 200, 5, t.latency_ms ?? 0, fmtMs(t.latency_ms ?? 0), 'Timing'), 'data-pic="timing" data-say="White is the beat, pink is your toy."')
        + (t.has_thrust && !st ? sxRow('Thrusting', 'Its second motor moves with the script: faster in wild parts, still in calm ones.', `<label class="s-switch${t.thrust_on ? ' s-on' : ''}" data-thrust="${esc(n)}"><i></i></label>`, 'data-find="thrust oscillate second motor"')
            + (t.thrust_on ? thrustRow(n, t, sl, pct) + sxRow('Max thrusting', 'It never moves faster than this. Start low.', `<button class="s-btn" data-thrust-try="${esc(n)}">Try it</button>` + sl('thrust_top', 5, 100, 5, pct(t.thrust_top ?? .3), pct(t.thrust_top ?? .3) + ' %', 'Max thrusting')) + peakRow(n, t) : '') : '')
        + (t.has_air ? `<div class="sx-row sx-air"><div class="t">${airBox(n, t)}</div></div>` : '')
        + sxRow('Set up again', 'Step by step, like the first time.', `<button class="s-btn" data-setup="${esc(n)}">Set up</button><button class="s-btn" data-forget="${esc(n)}">Forget</button>`)
        + '</div></div>';
}
function renderSettings() {
    renderSwitches(); fbRow?.(); czKeyDraw?.();
   
    const on = toy?.state === 'connected' ? toy?.toy?.name : '', toys = Object.entries(S.toys).sort((a, b) => (b[0] === on) - (a[0] === on) || (b[1].last_connected || 0) - (a[1].last_connected || 0));
    $('#set-toys').innerHTML = toys.length ? toys.map(([n, t], i) => setToy(n, t, i)).join('')
        : `<div class="sx-gr"><div class="sx-box">${sxRow('No toy yet', 'Toys you connect show up here with their limits.', '<button class="s-btn" data-findtoy>Find my toy</button>')}</div></div>`;
    bindAirBoxes(); bindThrust();
    $$('#set-toys input[data-toy]').forEach(el => {
        setRange(el, el.value);
        el.addEventListener('input', () => {
            const t = toys[+el.dataset.toy][1], k = el.dataset.k; let v = +el.value;
            if (k === 'ramp') { S.vibe.ramp_ms = v; $$('#set-toys input[data-k="ramp"]').forEach(x => { setRange(x, v); x.nextElementSibling.textContent = htRamp(v); }); save(); return; }
            if (k === 'thrust_top' && v / 100 < (t.thrust_from || 0)) v = Math.round(t.thrust_from * 100);   // (1.182.0: below its start value it would only rest)
            if (k === 'thrust_from' && v / 100 > (t.thrust_top ?? .3)) v = Math.round((t.thrust_top ?? .3) * 100);
            if (+el.value !== v) el.value = v;
            t[k] = k === 'latency_ms' ? v : v / 100;
            setRange(el, v); el.nextElementSibling.textContent = k === 'latency_ms' ? fmtMs(v) : v + ' %'; save();
        });
    });
    $$('#set-toys .sx-rg').forEach(g => { const t = toys[+g.dataset.rg][1], [lo, hi] = g.querySelectorAll('input'); g.oninput = e => {   // two handles, never closer than 5
        if (e.target === lo) lo.value = Math.min(+lo.value, +hi.value - 5); else hi.value = Math.max(+hi.value, +lo.value + 5);
        t.stroke_min = +lo.value; t.stroke_max = +hi.value; g.style.cssText = `--a:${lo.value}%;--b:${hi.value}%`; g.nextElementSibling.textContent = `${lo.value} – ${hi.value}`; save(); }; });
    $$('#set-toys [data-inv]').forEach(l => l.onclick = e => { e.preventDefault(); const t = S.toys[l.dataset.inv]; t.invert = !t.invert; l.classList.toggle('s-on', t.invert); save(); });
    $$('#set-toys [data-sync]').forEach(b => b.onclick = () => { if (toy?.state !== 'connected' || toy?.toy?.name !== b.dataset.sync) { toast(`Switch ${shortName(b.dataset.sync)} on first, the test needs it.`, 4000); return; } closeSettings(); openCalib(); });
    $$('#set-toys [data-tapalong]').forEach(b => b.onclick = () => taOpen(b.dataset.tapalong));   // (1.137.0, tapalong.js)
    $$('#set-toys [data-setup]').forEach(b => b.onclick = () => openToySetup(b.dataset.setup));
    $$('#set-toys [data-findtoy]').forEach(b => b.onclick = () => { closeSettings(); show('connect'); connectToy(); });
    $$('#set-toys [data-forget]').forEach(b => b.onclick = () => {
        const n = b.dataset.forget;
        if (b.classList.contains('sure') && tooSoon(b._armed)) return;   // (F91)
        if (!b.classList.contains('sure')) { b._armed = Date.now(); b.classList.add('sure'); b.textContent = 'Sure?'; toast(`Click again: ${shortName(n)}'s limits and timing are forgotten.`, 4000); setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Forget'; }, 4000); return; }
        invoke('toy_forget', { name: n }).then(() => { if (toy?.lost === n) toy.lost = ''; if (toy?.toy?.name === n) toy.toy = null; delete S.toys[n]; renderSettings(); renderToy(); }).catch(fail);
    });
    renderSettingsLibrary();
    $('#hk-pause').classList.toggle('s-on', S.stop_keys.includes('Pause'));
    $('#hk-esc').classList.toggle('s-on', S.stop_keys.includes('Esc Esc'));
    $('#about-ver').textContent = `Version ${version} alpha${portable ? ' · Portable (no installation)' : ''} · free and open source · everything stays on your PC`;
    if ($('#modal').classList.contains('on') || !setStored.length) renderPrivacy();
    $$('#dev-sim button').forEach(b => b.classList.toggle('on', b.dataset.v === (S.dev_sim || '')));
    setFind();
}
// ---- Privacy & data, About links, licenses, first start
const WELCOME_VERSION = 1;
const fmtBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
let setStored = [];   // what data_info said last
async function renderPrivacy() {
    const list = $('#pv-list');
    if (!list) return;
    let items;
    try { items = await invoke('data_info'); } catch (e) { list.innerHTML = `<div class="sx-row"><span class="hint">${esc(String(e))}</span></div>`; return; }
    setStored = items;
    $('#pv-total').textContent = ' · ' + fmtBytes(items.reduce((s, i) => s + i.bytes, 0));
    list.innerHTML = items.map(i => {
        const empty = !i.bytes && !/[1-9]/.test(i.count);
        return `<div class="sx-row pv${empty ? ' pv-empty' : ''}" data-say="${esc(i.what)}" data-id="${i.id}"><div class="t"><b>${esc(i.name)}</b></div><span class="n">${esc(empty ? 'empty' : i.count)}</span><span class="z">${i.bytes ? fmtBytes(i.bytes) : ''}</span><div class="c"><button class="s-btn" data-pv-del="${i.id}" data-note="${esc(i.delete_note)}" ${empty ? 'disabled' : ''}>Delete</button></div></div>`;
    }).join('');
    $$('#pv-list [data-pv-del]').forEach(b => b.onclick = () => askThenDelete(b, b.dataset.pvDel, b.dataset.note));
    if (setQ()) setFind();
}
/** (bug hunt F91) the second click of a two-step delete only counts after a moment: before, a double-click did both steps
 *  at once, and "Delete all…" is for good */
const tooSoon = armed => Date.now() - (armed || 0) < 700;
// two-step delete: the first click turns the button into "Sure?" (with what it does), the second deletes
function askThenDelete(btn, id, note) {
    if (!btn.classList.contains('sure')) {
        $$('.s-btn.sure').forEach(x => { x.classList.remove('sure'); x.textContent = x.dataset.label; });
        btn.dataset.label = btn.textContent;
        btn.classList.add('sure'); btn.textContent = id === 'all' ? 'Click again to delete everything' : 'Sure?'; btn._armed = Date.now();
        toast(note, 5000);
        clearTimeout(btn._t); btn._t = setTimeout(() => { btn.classList.remove('sure'); btn.textContent = btn.dataset.label; }, 5000);
        return;
    }
    if (tooSoon(btn._armed)) return;
    clearTimeout(btn._t);
    invoke('data_clear', { id }).then(async () => {
        if (id === 'library' && S.censor?.wins) { S.censor.wins = {}; save(); }   // (1.173.0, new bug 11: the windows you drew are kept per video)
        if (id === 'settings' || id === 'all') { toast('Deleted. steamytoy starts fresh.'); setTimeout(() => location.reload(), 900); return; }
        if (id === 'styles') { S.auto_styles = []; S.auto_style_default = {}; S.own_shapes = []; renderAuto(); if (hlpOpen()) hlpBuild(); }   // (1.190.0: or the next save would write them all again)
        // (bug hunt U8) the library's list is gone, the folders are still set: say how the videos come back (nothing is read by itself)
        toast(id === 'library' && S.library?.folders?.length ? 'Deleted. Your folders are still set: Settings → Library → Resync reads them again.' : 'Deleted.', id === 'library' ? 9000 : undefined);
        if (['library', 'thumbs', 'history', 'drafts', 'fixed', 'names', 'autogen'].includes(id)) await loadLibrary();
        renderPrivacy();
    }).catch(fail);
}
function bindPrivacy() {
    $('#pv-folder').onclick = () => invoke('open_link', { target: 'data' }).catch(fail);
    $('#pv-all').onclick = e => {
        const d = setStored.find(i => i.id === 'drafts');
        askThenDelete(e.currentTarget, 'all', `Deletes everything in this list for good.${d ? ` The ${d.count} in export were never saved anywhere else.` : ''} Your videos and the scripts beside them stay. A backup first? That’s further up.`);
    };
    $$('[data-link]').forEach(b => b.onclick = () => invoke('open_link', { target: b.dataset.link }).catch(fail));
    invoke('links').then(l => { if (l.github) $$('[data-link="github"]').forEach(b => b.classList.remove('hidden')); }).catch(() => {});
    $('#ab-lic').onclick = openLicenses;
    $('#ab-report').onclick = $('#log-report').onclick = openReport;
    { const w = $('#repwin'), shut = () => w.classList.remove('on'); $('#rep-close').onclick = shut;
      w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') shut(); });   // (what you type there is no shortcut)
      $('#rep-copy').onclick = async () => { try { await navigator.clipboard.writeText($('#rep-text').value); toast('Copied. Paste it on Discord or GitHub.'); } catch (_) { toast("⚠ Warning: Windows didn't let steamytoy copy it. Try again."); } }; }
    $('#lic-close').onclick = () => $('#licwin').classList.remove('on');
    $('#licwin').addEventListener('mousedown', e => { if (e.target.id === 'licwin') $('#licwin').classList.remove('on'); });
    $('#ab-welcome').onclick = () => { closeSettings(); showWelcome(); };
    $('#ab-new').onclick = () => { closeSettings(); openWhatsNew(); };
    $('#upd-now').onclick = checkUpdateNow;
    $('#upd-pill').onclick = $('#upd-get').onclick = () => invoke('open_link', { target: 'releases' }).catch(fail);
    bindWhatsNew();
}
/** 1.8.0 (Road No21) – everything a helper needs to know, as text you see and change first. It only goes to the clipboard. */
async function openReport() {
    $('#repwin').classList.add('on');
    const t = $('#rep-text'); t.value = 'Putting it together…';
    try { t.value = `What happened:\n\n\n${await invoke('problem_report')}`; t.scrollTop = 0; t.focus(); t.setSelectionRange(16, 16); } catch (e) { t.value = String(e?.message || e); }
}
async function openLicenses() {
    $('#licwin').classList.add('on');
    const pre = $('#lic-text');
    if (pre.dataset.loaded) return;
    try { pre.textContent = await (await fetch('licenses.txt')).text(); pre.dataset.loaded = '1'; }
    catch (e) { pre.textContent = 'The license list could not be loaded: ' + e; }
}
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
    $('#upd-get').classList.toggle('hidden', !i?.newer); $('#upd-now').classList.toggle('hidden', !!i?.newer);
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
// (bug hunt F92) a headline written as plain text is a headline too: before, What's new was half-drawn or empty for it and
// steamyhome's news line had no words. Made into { title } once, here, where everyone reads the list
let wnListed = null;
const wnList = () => wnListed || (wnListed = (typeof WHATS_NEW !== 'undefined' && Array.isArray(WHATS_NEW) ? WHATS_NEW : []).map(e => typeof e.head === 'string' ? { ...e, head: { title: e.head } } : e)
    .map(e => e.tab === 'gen' ? { ...e, tab: 'fun' } : e));   // (F97: six entries say `gen`, the tab is `fun` in the code: their headline never showed)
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
    if (!Array.isArray(seen)) seen = wnList().filter(e => cmpVer(e.v, since) <= 0).flatMap(e => e.items);   // (1.87.0: nothing written down yet, like on a fresh 1.17.0. All of it counted as seen, so the update said nothing)
    const fresh = unseen.some(e => e.notify && e.items.some(t => !seen.includes(t)));
    try { localStorage.setItem('st-wn-items', JSON.stringify([...new Set([...all, ...seen])].slice(0, 900))); } catch (e) {}
    // (1.88.0) a big update opens the window once, wherever steamytoy starts. Before, on home (where it starts since 1.77.0) only a note came
    if (fresh) afterModals(() => openWhatsNew(since));
    else { S.whats_new_seen = cur; save(); setTimeout(() => toast(`steamytoy updated to ${cur} – Settings → About → What's new`, 6000), 1200); }
}
/** the tab a line belongs to, as its chip: "06 steamyhero" (read from the tab itself, so it never goes stale) */
function wnChip(view) {
    const t = view && document.querySelector(`:is(.tab, .xb)[data-view="${view}"]`);
    if (!t) return '';
    return `<span class="wn-chip">${t.querySelector('small') ? `<u>${esc(t.querySelector('small').textContent)}</u>` : ''}${esc(wnTabName(view))}</span>`;
}
const wnTabName = view => { if (view === 'export') return 'Export'; if (view === 'k4') return 'upscale'; const t = document.querySelector(`.tab[data-view="${view}"]`); return t ? [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : view === 'settings' ? 'Settings' : view; };   // ('settings' = the popup, 1.86.0)
// ---- steamyscript file name
// ------------------------------------------------------------------ steamyedit: where new scripts go (0.23.0)
function renderEditDir() {
    const d = S?.library?.edit_save_dir || '';
    $$('[data-edir] [data-d]').forEach(b => b.classList.toggle('on', (b.dataset.d === 'pick') === !!d));
    $$('.ed-dir-path').forEach(p => p.innerHTML = d ? `In <span class="cz-f">${esc(d)}</span>. You can still pick any place.` : 'You can still pick any place when you save.');
}
document.addEventListener('click', async e => {
    const b = e.target.closest?.('[data-edir] [data-d]'); if (!b || !S?.library) return;
    if (b.dataset.d === 'video') S.library.edit_save_dir = '';
    else { const f = await invoke('pick_folder', { title: 'Choose the folder for new scripts from edit' }); if (!f) return; S.library.edit_save_dir = f; }
    save(); renderEditDir();
});
// ------------------------------------------------------------------ 1.3.26 – steamyscripts: where, how named, again, what's made
// (user: "We have to have a robust naming system and maybe a setup with options for people" → the mock-up → "build it").
// One form, drawn twice: the first-start setup (with an example folder); Settings → Scripts has only what's made.
function ssForm(el) {
    // (1.4.1, user: "The popup design is really bad") – one row per question: the question on the left, its choices on the right
    const row = (q, sub, body) => `<div class="ss-row"><div class="ss-l"><b>${q}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="ss-r">${body}</div></div>`;
    el.innerHTML =
      row('Where they go', '', `<span class="hint">Every new script waits in <b>export</b> as a draft – it plays from there. When you export it, it goes beside the video under the name every player finds (<code>Clip.vib.funscript</code>), or as a folder or a zip. Scripts already beside your videos stay where they are.</span>`)
    + row('Every new video', 'how it feels in the sidebar', `<div class="seg">${[['1', 'Starts with the default feel'], ['0', 'Keeps my last changes']].map(([v, t]) => `<button data-v="${v}" class="${v === (resetFeel() ? '1' : '0') ? 'on' : ''}">${t}</button>`).join('')}</div>
        <span class="hint">${resetFeel() ? 'What you change in the sidebar is for that video – the next one starts fresh.' : 'What you change in the sidebar is kept for your toy, for every video.'} Also in Settings → Scripts.</span>`);
    $$('.seg button', el).forEach(b => b.onclick = () => { S.playback.reset_feel = b.dataset.v === '1'; save(); renderSwitches?.(); ssRenderAll(); });
}
function ssRenderPrev() {
    const fl = (ic, nm, k, cls = '', note = '', nc = '') => `<div class="ss-fl ${cls}"><i>${ic}</i><span class="nm">${esc(nm)}</span>${k}${note ? `<span class="note ${nc}">${note}</span>` : ''}</div>`;
    const box = $('#ss-prev'); if (!box) return;
    box.innerHTML = '<div class="ss-fold"><div class="fh">📁 D:\\Videos</div>' + [['Neon city ride', false], ['Beach sunset loop', true]].map(([v, real]) => fl('▶', v + '.mp4', '', 'vid')
        + (real ? fl('≋', v + '.funscript', '<b class="k fun">FUNSCRIPT</b>') : '')
        + fl('≋', v + '.vib.funscript', '<b class="k all">ALL PLAYERS</b>', 'new', 'players load this one for vibrators', 'ok')).join('') + '</div>';
}
function ssRenderAll() { $$('[data-ssf]').forEach(ssForm); ssRenderPrev(); }
function openSSetup() { if (!S?.library) return; ssRenderAll(); $('#ssetup').classList.add('on'); }
function closeSSetup() { S.library.script_setup = 1; save(); $('#ssetup').classList.remove('on'); renderSettingsLibrary?.(); }
// older names: the row in Settings → Scripts, the list before anything is renamed, and Undo
let ssRen = [];
async function ssOldBox() {
    const box = $('#ss-old'); if (!box) return;
    let list = [], undo = false;
    try { [list, undo] = await Promise.all([invoke('names_check'), invoke('names_can_undo')]); } catch (_) {}
    ssRen = list || [];
    const n = ssRen.filter(r => !r[2]).length;
    box.classList.toggle('hidden', !n && !undo);
    box.innerHTML = `<div class="t"><b>${n ? `${n} script${n === 1 ? ' still has its old name' : 's still have their old names'}` : 'All your scripts have the new names'}</b>${n ? '<span>They keep working.</span>' : ''}</div><div class="c">${undo ? '<button class="s-btn" id="ss-undo">Undo the last renaming</button>' : ''}${n ? '<button class="s-btn" id="ss-ren">Rename them…</button>' : ''}</div>`;
    if (setQ()) setFind();
    $('#ss-ren') && ($('#ss-ren').onclick = ssRenameOpen);
    $('#ss-undo') && ($('#ss-undo').onclick = async () => { try { const [b, all, back] = await invoke('names_undo'); pathsMoved(back || []); if (cur && b) openVideo({ ...(cur.info.id != null ? { id: cur.info.id } : { path: cur.info.video_path }), stay: true }); toast(`${b} of ${all} name${all === 1 ? '' : 's'} put back`); resync(true); ssOldBox(); } catch (e) { fail(e); } });
}
/** 1.46.0 – once after the update to the new names (1.213.0: “CLIP (2)” → “CLIP - Beat v41 - vibrator”): the same list, Rename as the big button,
 *  skipping a small link with what you miss. Shown once (st-names-2130); a new user has nothing to rename and never sees it. */
async function ssNamesOnce() {
    if (localStorage.getItem('st-names-2130')) return;
    let list = [];
    try { list = await invoke('names_check'); } catch (_) { return; }
    const go = (list || []).filter(r => !r[2]).length;
    if (!go) { if (!list.some(r => r[2])) localStorage.setItem('st-names-2130', 'none'); return; }
    if (document.querySelector('.modal.on')) { setTimeout(ssNamesOnce, 4000); return; }   // (after the welcome / What's new, never on top of one)
    ssRen = list; localStorage.setItem('st-names-2130', 'shown');
    ssRenameOpen(true);
}
function ssRenameOpen(once = false) {
    const cens = S.censor?.on && S.censor?.names !== false, fn = p => cens ? '…' + p.split(/[\\/]/).pop().replace(/^.*?( steamy| AUTO| [a-z]+ pro| - (?:Beat|Hero|Fix|Pro|JOI|Funscript)( v\d+)? - |(?: \(\d+\))?\.steamyscript$)/i, '$1') : p.split(/[\\/]/).pop();
    const go = ssRen.filter(r => !r[2]).length;
    $('#ssren-h').textContent = `Rename ${go} steamyscript${go === 1 ? '' : 's'} to the new names?`;
    $('#ssren-list').innerHTML = ssRen.map(([o, n, why]) => `<div class="ssren-r${why ? ' skip' : ''}"><span class="o">${esc(fn(o))}</span><span class="a">→</span><span class="n">${why ? 'stays – ' + esc(why) : esc(fn(n))}</span></div>`).join('');
    $('#ssren-go').textContent = `Rename ${go}`; $('#ssren-go').disabled = !go;
    // (1.46.0 once after the update: why, the big button, skipping small)
    $('#ssren').classList.toggle('once', once); $('#ssren-skip').classList.toggle('hidden', !once); $('#ssren-x').classList.toggle('hidden', once);
    if (once) { $('#ssren-h').textContent = `Scripts say what they are now: rename your ${go}?`;
        $('#ssren-sub').innerHTML = '“Clip (2)” tells you nothing. The new name says the clip, which version made it and the toy it’s for. Nothing is written over, a copy of every file is kept, and Undo puts the old names back.'; }
    else $('#ssren-sub').textContent = 'Every old name and its new one – nothing happens before you press Rename.';
    $('#ssren').classList.add('on');
}
async function ssRenameGo() {
    const b = $('#ssren-go'), items = ssRen.filter(r => !r[2]).map(r => [r[0], r[1]]);
    b.disabled = true; $('#ssren-later').disabled = true; b.textContent = `Renaming 0 of ${items.length}…`;
    const off = await listen('names-progress', ([i, all]) => { b.textContent = `Renaming ${i + 1} of ${all}…`; });
    try {
        const n = await invoke('names_rename', { items }); pathsMoved(items);
        off?.(); $('#ssren-later').disabled = false;
        $('#ssren').classList.remove('on');
        toast(`${n} steamyscript${n === 1 ? '' : 's'} renamed – Undo is in Settings → Scripts`, 6000);
        await loadLibrary(); ssOldBox();
    } catch (e) { off?.(); b.disabled = false; $('#ssren-later').disabled = false; fail(e); }
}

// ---- 1.59.0 Delete all steamyscripts (the user: "delete all scripts (but the handmade ones). it needs to be robust" ·
// "No it should be 100% delete"). Rust makes the list again and checks every file before it goes; here only the counts.
const WIPE_WAYS = [['classic', 'steamybeatscripts', 'Beat'], ['pro', 'steamyproscripts', 'Pro'], ['joi', 'steamyjoiscripts', 'JOI'], ['fix', 'steamyfixscripts', 'Fix']];
let wipeList = null, wipeBusy = false, wipeSureT = 0;
const wipeMB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
function wipeIdle() {
    if (typeof lqRun !== 'undefined' && lqRun) return 'The steamyscript queue is making scripts – stop it first, then delete.';
    if (typeof auFlow !== 'undefined' && auFlow) return 'gen is making a script – let it finish or stop it first.';
    return '';
}
async function wipeOpen() {
    const why = wipeIdle(); if (why) { toast(why, 5000); return; }
    const btn = $('#ss-wipe-btn'); btn.disabled = true;
    try { wipeList = await invoke('wipe_list'); } catch (e) { fail(e); return; } finally { btn.disabled = false; }
    const L = wipeList, by = w => L.items.filter(i => i.way === w);
    $('#wipe-kinds').innerHTML = WIPE_WAYS.map(([w, word, from]) => {
        const it = by(w), n = it.length, sz = it.reduce((a, i) => a + i.size, 0);
        return `<label class="wipe-k${n ? '' : ' none'}"><input type="checkbox" data-w="${w}" ${n ? 'checked' : 'disabled'}><span><b>${word}</b> <span class="n">· made by ${from}</span></span><span class="grow"></span><span class="n">${n ? `${n}${sz ? ' · ' + wipeMB(sz) : ''}` : 'none'}</span></label>`;
    }).join('') + (L.bin ? `<label class="wipe-k"><input type="checkbox" data-w="bin" checked><span><b>Put aside earlier</b> <span class="n">· steamytoy's “deleted steamyscripts” folder</span></span><span class="grow"></span><span class="n">${L.bin} · ${wipeMB(L.bin_size)}</span></label>` : '');
    const stay = [];
    if (L.handmade) stay.push(`<b>${L.handmade}</b> written by hand`);
    if (L.edited) stay.push(`<b>${L.edited}</b> changed in edit`);
    $('#wipe-stay').innerHTML = `Stay: every funscript${stay.length ? ', and steamyscripts you made your own: ' + stay.join(', ') : ''}. `;
    $('#wipe-notes').innerHTML = L.notes ? `<b>Always gone too:</b> everything steamytoy noted about them – what the AI saw${L.looks ? ` in ${L.looks} video${L.looks === 1 ? '' : 's'}` : ''}, its beats, the notes on its sound (${wipeMB(L.notes_size)}). Making a Beat again starts from the beginning.` : '';
    $('#wipe-kinds').onchange = wipeCount;
    $('#wipe-go').classList.remove('sure');
    wipeCount();
    $('#wipe').classList.add('on');
}
function wipePicked() { return $$('#wipe-kinds input:checked').map(c => c.dataset.w); }
function wipeCount() {
    const L = wipeList; if (!L) return;
    const ways = wipePicked(), it = L.items.filter(i => ways.includes(i.way)), bin = ways.includes('bin') ? L.bin : 0, looks = !!L.notes;
    const n = it.length + bin;
    const warn = $('#wipe-warn');
    warn.classList.remove('bad'); warn.classList.add('hidden'); warn.innerHTML = '';
    $('#wipe-h').textContent = n ? `Delete ${n} steamyscript${n === 1 ? '' : 's'} and all notes about them?` : looks ? 'Delete steamytoy’s notes about scripts?' : 'Nothing to delete';
    $('#wipe-hint').textContent = n || looks ? 'This can’t be undone.' : '';
    const go = $('#wipe-go');
    go.disabled = !(n || looks) || wipeBusy;
    if (!go.classList.contains('sure')) go.textContent = n ? `Delete ${n}` : 'Delete';
}
async function wipeGo() {
    const go = $('#wipe-go'), ways = wipePicked();
    const why = wipeIdle(); if (why) { toast(why, 5000); return; }
    if (!go.classList.contains('sure')) {   // the second click deletes – a stray click never does
        go.classList.add('sure'); go.textContent = 'Sure? Click again – gone for good'; go._armed = Date.now();
        clearTimeout(wipeSureT); wipeSureT = setTimeout(() => { go.classList.remove('sure'); wipeCount(); }, 5000);
        return;
    }
    if (tooSoon(go._armed)) return;   // (F91)
    clearTimeout(wipeSureT); go.classList.remove('sure');
    wipeBusy = true; go.disabled = true; $('#wipe-x').disabled = true; $$('#wipe-kinds input').forEach(c => c.disabled = true);
    go.textContent = 'Deleting…';
    const off = await listen('wipe-progress', ([i, all]) => { go.textContent = `Deleting ${Math.min(i + 1, all)} of ${all}…`; });
    const was = cur?.info?.id ? { id: cur.info.id, paths: [cur.autoPath, cur.realPath].filter(Boolean) } : null;
    const back = await autoLetGo(cur?.info?.key);
    try {
        const r = await invoke('wipe_go', { ways: ways.filter(w => w !== 'bin'), bin: ways.includes('bin') });
        const n = r.done + r.bin;
        let msg = `${n} steamyscript${n === 1 ? '' : 's'} deleted${r.notes ? ` · all notes about them (what the AI saw in ${r.looks} video${r.looks === 1 ? '' : 's'})` : ''}${r.bytes ? ' · ' + wipeMB(r.bytes) + ' free again' : ''}`;
        // (1.62.2) the safeguard: steamytoy looked again afterwards
        const left = r.left_scripts + r.left_notes;
        if (!left && !r.failed.length) msg += ' · checked: everything is gone ✓';
        if (left && !r.failed.length) {
            const warn = $('#wipe-warn'); warn.classList.remove('hidden'); warn.classList.add('bad');
            warn.innerHTML = `${esc(msg)}. <b>Not everything is gone:</b> ${r.left_scripts ? `${r.left_scripts} steamyscript${r.left_scripts === 1 ? '' : 's'}` : ''}${r.left_scripts && r.left_notes ? ' and ' : ''}${r.left_notes ? `${r.left_notes} note file${r.left_notes === 1 ? '' : 's'}` : ''} are still there (maybe in use right now). Close what plays, then open this window again and delete once more.`;
            $('#wipe-h').textContent = 'Not all of it went';
        } else if (r.failed.length) {
            const cens = S.censor?.on && S.censor?.names !== false, fn = p => cens ? '…' : p.split(/[\\/]/).pop();
            const warn = $('#wipe-warn'); warn.classList.remove('hidden'); warn.classList.add('bad');
            warn.innerHTML = `${esc(msg)}. <b>${r.failed.length} couldn't be deleted</b> and are still there:<br>` + r.failed.slice(0, 6).map(([p, e]) => `${esc(fn(p))} – ${esc(e)}`).join('<br>') + (r.failed.length > 6 ? `<br>… and ${r.failed.length - 6} more` : '');
            $('#wipe-h').textContent = 'Not all of them went';
        } else { $('#wipe').classList.remove('on'); toast(msg, 6000); }
        // the open video played one of them: open it again without it
        const gone = new Set((wipeList?.items || []).filter(i => ways.includes(i.way)).map(i => i.path.toLowerCase())); r.failed.forEach(([f]) => gone.delete(f.toLowerCase()));
        if (was && cur?.info?.id === was.id && was.paths.some(p => gone.has(p.toLowerCase()))) {
            await openVideo({ id: was.id, at: video().currentTime || 0, stay: !$('#v-fun').classList.contains('on') }).catch(() => {});
        }
        await loadLibrary().catch(() => {}); ssOldBox();
    } catch (e) { fail(e); }
    finally { back(); off?.(); wipeBusy = false; $('#wipe-x').disabled = false; go.textContent = 'Delete'; go.disabled = true; }
}

let resyncT = null;
function scheduleResync() { clearTimeout(resyncT); resyncT = setTimeout(() => resync(), 1200); }
// Script filter with counts: "Funscript (12)", "steamyscript (3)", "No script (40)"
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

let folderKinds = {}; // path → { other, exists } (from the backend)
async function renderSettingsLibrary() {
    if (!S) return;
    S.library.all_video_folders = S.library.all_video_folders || [];
    try { (await invoke('library_folders')).forEach(f => folderKinds[f.path] = f); } catch (e) {}
    const under = f => { const p = f.replace(/[\\/]+$/, '').toLowerCase() + '\\'; return lib.filter(r => placesOf(r).some(x => (x.video_path || '').replace(/\//g, '\\').toLowerCase().startsWith(p))).length; };
    $('#set-folders').innerHTML = S.library.folders.map((f, i) => {
        const k = folderKinds[f] || {}, all = S.library.all_video_folders.includes(f);
        const on = all;
        const opt = `<div class="seg"><button data-all="${i}" data-on="1" class="${on ? 'on' : ''}">All videos</button><button data-all="${i}" class="${on ? '' : 'on'}" data-tip="Hides the videos of this folder that have no script yet.">With a script</button></div>`
;
        return `<div class="sx-row fold"><div class="t mono"><b class="cz-f" title="${esc(f)}">${esc(f)}</b><span>${k.exists === false ? '<em class="warn-t">Not found. Is its drive connected?</em>' : k.other ? '<em class="warn-t">Another program’s library, not a video folder: left out</em>' : plural(under(f), 'video')}</span></div>
            <div class="c">${opt}<button class="s-btn s-btn-icon" data-rm="${i}" aria-label="Remove this folder from the library">${icon('i-x')}</button></div></div>`;
    }).join('');
    $$('#set-folders [data-rm]').forEach(b => b.onclick = () => {
        const f = S.library.folders.splice(+b.dataset.rm, 1)[0];
        S.library.all_video_folders = S.library.all_video_folders.filter(x => x !== f);
        save(); renderSettingsLibrary(); setTimeout(() => resync(), 300);
    });
    $$('#set-folders [data-all]').forEach(b => b.onclick = () => {
        if (b.classList.contains('on')) return;
        const f = S.library.folders[+b.dataset.all], l = S.library.all_video_folders, all = !!b.dataset.on;
        S.library.all_video_folders = all ? [...l.filter(x => x !== f), f] : l.filter(x => x !== f);
        save(); renderSettingsLibrary(); scheduleResync();
    });
    ssRenderAll(); ssOldBox(); renderEditDir();
    if (!$('#modal').classList.contains('on')) return;
    const orph = await invoke('library_orphans').catch(() => []);
    const n = orph.length, open = !$('#set-orph').classList.contains('hidden') && n;
    $('#set-orph-t').textContent = n ? `${plural(n, 'script')} ${n === 1 ? 'has' : 'have'} no video beside ${n === 1 ? 'it' : 'them'}` : 'Every script has its video';
    $('#set-orph-d').classList.toggle('hidden', !n); $('#set-orph-b').classList.toggle('hidden', !n); $('#set-orph').classList.toggle('hidden', !open);
    $('#set-orph').innerHTML = orph.map(([p, n]) => `<div title="${esc(p)}">${esc(n)}</div>`).join('');
    setFind();
}
