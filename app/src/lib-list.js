'use strict';
/* 03 steamylib – the videos: loading, filters, sorting, tiles, pictures, the play queue, the script check.
   (The folder list on the left, selecting, dragging and the menus are in lib.js.) */
// ------------------------------------------------------------------ loading the library
let libLoaded = false;   // until the library is here, a remembered folder / tag can't be checked – it stays
async function loadLibrary() {
    try { lib = await invoke('library_list'); } catch (e) { lib = []; fail(e); }
    try { eagleTrees = await invoke('library_eagle_trees') || []; } catch (e) { eagleTrees = []; }
    libLoaded = true;
    if (!busy) invoke('library_dirs').then(d => { if (d && JSON.stringify(d) !== JSON.stringify(libDirs)) { libDirs = d; renderLibrary(); } }).catch(() => {});
    renderLibrary(); queueThumbs(); fillStatsSoon();
    if (lqOpen()) lqRender();   // (1.17.0: its "videos without a script" counted the old list)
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
    if (!isPro()) { $('.tab[data-view="grind"]')?.remove(); }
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
let libView = 'grid', libSize = 196, libF = { len: '', int: '', tag: '', ver: '', dirs: [] }, lastRows = [], libTreeOn = true;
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
/** 1.12.0 – which steamytoy made a steamyscript: 'old' = before 1.3.26 (they didn't say it yet) */
const verWord = v => v === 'old' ? 'before 1.3.26' : v;
const verNum = v => v === 'old' ? 0 : v.split(/[.-]/).slice(0, 3).reduce((n, x) => n * 1000 + (+x || 0), 0);
const versOf = r => [...new Set((r.auto_vers || '').split('|').filter(Boolean))].sort((a, b) => verNum(b) - verNum(a));
const verHit = (r, f) => f === 'older' ? versOf(r).some(v => verNum(v) < verNum(version)) : versOf(r).includes(f);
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
        && (!libF.tag || tagsOf(r).includes(libF.tag)) && (!libF.ver || verHit(r, libF.ver)));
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
    const plain = !$('#lib-q').value.trim() && !$('#lib-kind').value && !libF.len && !libF.int && !libF.tag && !libF.ver && !libF.dirs.length;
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
    const by = versOf(r).length ? `Made with steamytoy ${versOf(r).map(verWord).join(' and ')}. ` : '';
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
        return `<span class="mark auto${lk.pro ? ' pro' : ''}" title="${lk.pro ? 'steamyproscript' : 'steamyscript'}. ${by || 'Made by steamytoy. '}${says}${fits}">${scriptBadge(lk)}<span class="ak">${ic('vibrate')}${ic('stroke')}</span></span>`;
    }
    const word = `${icon('i-wave')}Funscript`;
    if (hasSteamy(r)) { const lk = scriptLook((r.auto_paths || '').split('|')[0]); return `<span class="mark real"${by ? ` title="steamyscript: ${by.trim()}"` : ''}>${word}<span class="also${lk.pro ? ' pro' : ''}">+ <span class="sk-ic">${CAPSULE_SVG}</span></span></span>`; }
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
function renderLibFilters() {
    const tags = allTags();
    if (libLoaded && lib.length && libF.tag && !tags.includes(libF.tag)) libF.tag = '';
    const seen = {}, count = f => lib.filter(r => !r.hidden && verHit(r, f)).length;
    for (const r of lib) if (!r.hidden) for (const v of versOf(r)) seen[v] = (seen[v] || 0) + 1;
    const vers = Object.keys(seen).sort((a, b) => verNum(b) - verNum(a)), older = vers.some(v => verNum(v) < verNum(version));
    if (libLoaded && lib.length && libF.ver && !(libF.ver === 'older' ? older : seen[libF.ver])) libF.ver = '';
    const n = (libF.len ? 1 : 0) + (libF.int ? 1 : 0) + (libF.tag ? 1 : 0) + (libF.ver ? 1 : 0);
    $('#lib-more-n').textContent = n; $('#lib-more-n').classList.toggle('hidden', !n);
    $('#lib-more').classList.toggle('on', !!n);
    const chips = (key, items) => `<div class="chips">${[['', 'Any'], ...items].map(([v, w]) => `<button data-k="${key}" data-v="${esc(v)}" class="${libF[key] === v ? 'on' : ''}">${esc(w)}</button>`).join('')}</div>`;
    $('#lib-filters').innerHTML = `<span class="s-label">Length</span>${chips('len', LENGTHS.map(l => [l[0], l[1]]))}
        <span class="s-label">Intensity <small>from the script's speed</small></span>${chips('int', INT_LEVELS.map(l => [l[0], l[1]]))}
        <span class="s-label">Your tags</span>${tags.length ? chips('tag', tags.map(t => [t, t])) : '<div class="hint">No tags yet – right-click a video (or its ⋯ button) → Tags.</div>'}
        ${vers.length ? `<span class="s-label">steamyscript made with</span>${chips('ver', [...(older ? [['older', `Older than ${version} · ${count('older')}`]] : []), ...vers.map(v => [v, `${verWord(v)} · ${seen[v]}`])])}` : ''}
        ${n ? '<button class="s-btn s-btn-ghost" id="lf-clear">Clear these filters</button>' : ''}`;
    $$('#lib-filters .chips button').forEach(b => b.onclick = () => { libF[b.dataset.k] = b.dataset.v; saveLibView(); renderLibrary(); });
    $('#lf-clear') && ($('#lf-clear').onclick = () => { libF = { ...libF, len: '', int: '', tag: '', ver: '' }; saveLibView(); renderLibrary(); });
}
/** "Delete this steamyscript?" – from its card or the library's right-click menu. t = { key, id, path } */
let delTarget = null;
function askDeleteAuto(t) {
    delTarget = t;
    $('#del-ask-h').textContent = `Delete this ${t.edited ? 'funscript' : scriptLook(t.path).pro ? 'steamyproscript' : 'steamyscript'}?`;
    $('#del-ask-k').textContent = t.edited ? `Only the script goes, the video stays.${t.auto ? ' Its steamyscript plays then.' : ''}` : 'The video and its own funscript stay. You can make a new steamyscript any time.';
    t.pro = !t.edited && !!scriptLook(t.path).pro;   // (1.15.1) what the AI saw goes too, unless the tick is taken away
    $('#del-ai').classList.toggle('hidden', !t.pro); $('#del-ai-c').checked = true;
    // the one for the other kind of toy, made the same way: both in one click
    const isStroke = p => /(^| )stroke(r)?( |\.)/i.test(p.split(/[\\/]/).pop()), row = lib.find(r => r.key === t.key);
    t.other = t.edited ? null : (row?.auto_paths || '').split('|').find(p => p && p.toLowerCase() !== t.path.toLowerCase() && isStroke(p) !== isStroke(t.path) && scriptLook(p).pro === scriptLook(t.path).pro) || null;
    $('#del-both').classList.toggle('hidden', !t.other);
    $('#del-yes').textContent = t.other ? `Only the ${isStroke(t.path) ? 'stroker' : 'vibrator'} one` : 'Delete';
    const inEagle = /\.info[\\/][^\\/]+$/i.test(t.path);
    $('#del-ask-t').innerHTML = `<b>${czHas('names') ? 'The script' : esc(t.path.split(/[\\/]/).pop())}</b> will be removed. ` + (inEagle
        ? 'It goes to <b>Eagle’s trash</b> – restore it there if you change your mind (Eagle has to be open).'
        : 'It moves to steamytoy’s <b>deleted steamyscripts</b> folder – you can get it back from there.');
    $('#del-ask').classList.add('on');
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
        if (v.f) libF = { len: v.f.len || '', int: v.f.int || '', tag: v.f.tag || '', ver: v.f.ver || '', dirs: Array.isArray(v.f.dirs) ? v.f.dirs : v.f.folder ? [v.f.folder] : [] };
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
