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
function closeSettings() { $('#modal').classList.remove('on'); renderToy(); renderVibe(); }
function renderSettings() {
    renderSwitches();
    renderTurnOn();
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
    $('#ab-report').onclick = $('#log-report').onclick = openReport;
    { const w = $('#repwin'), shut = () => w.classList.remove('on'); $('#rep-close').onclick = shut;
      w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') shut(); });   // (what you type there is no shortcut)
      $('#rep-copy').onclick = async () => { try { await navigator.clipboard.writeText($('#rep-text').value); toast('Copied. Paste it on Discord or GitHub.'); } catch (_) { toast("⚠ Warning: Windows didn't let steamytoy copy it. Try again."); } }; }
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
