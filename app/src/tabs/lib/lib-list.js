'use strict';
/* 03 steamylib – the videos: loading, filters, sorting, tiles, pictures, the play queue, the script check.
   (The folder list on the left, selecting, dragging and the menus are in lib.js.) */
// ------------------------------------------------------------------ loading the library
let libLoaded = false;   // until the library is here, a remembered folder / tag can't be checked – it stays
// (1.118.0, TODO 135) a folder list file changed by another program: read again when steamytoy's window comes back to the front
addEventListener('focus', () => { if (libLoaded && !busy) invoke('library_dirs').then(d => { if (d && JSON.stringify(d) !== JSON.stringify(libDirs)) { libDirs = d; renderLibrary(); } }).catch(() => {}); });
// (1.179.0: the list is read beside the window now, so two can be on their way: an older answer never replaces a newer one)
let libAsked = 0, libGot = 0;
async function libRead() { const n = ++libAsked, l = await invoke('library_list'); if (n > libGot) { libGot = n; lib = l; } }
async function loadLibrary() {
    if (!libLoaded) setTimeout(() => { if (!libLoaded) renderLibraryRest([], $('#lib-empty')); }, 400);   // (a big library: say what it's doing)
    try { await libRead(); } catch (e) { fail(e); }   // (bug hunt B26: what was read before stays; an empty list here emptied every playlist)
    const firstLoad = !libLoaded;
    libLoaded = true;
    if (firstLoad) hmShowIn();
    feelSweep();   // (1.151.5)
    if (typeof hdSweep === 'function') hdSweep();   // (1.117.6: Hero's dots go with the clip's last Hero script)
    if (!busy) invoke('library_dirs').then(d => { if (d && JSON.stringify(d) !== JSON.stringify(libDirs)) { libDirs = d; renderLibrary(); } }).catch(() => {});
    renderLibrary(); queueThumbs(); fillStatsSoon(); seenLoad(); tbmLibAsk();
    plSave();   // (1.30.1: "What plays next" waited for the library – now its videos can be found)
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
        try { if (await invoke('library_fill_stats') > 0) { await libRead(); renderLibrary(); } } catch (_) {}
        statsBusy = false;
    }, 1500);
}
let busy = false;
function libBusy(b) {
    busy = b;
    $('#lib-resync').disabled = b; $('#set-resync').disabled = b;
    $('#lib-resync span').textContent = b ? 'Syncing…' : 'Resync';
    $('#set-resync').lastChild.textContent = b ? 'Syncing…' : 'Resync library';
    // a bar across the library, a spinning button and a dot on the steamylib tab – a big library takes a while
    // (1.121.0, feedback 005 point 23: "All thumbnails jump down when you resync ... place the info in that line where 'save this search' is, on the right")
    $('#lib-sync').classList.toggle('hidden', !b || lib.length > 0);
    $('#lib-synced').classList.toggle('on', b); if (b) $('#lib-synced').textContent = 'Syncing your library…';
    if (b) $('#lib-sync-t').textContent = 'looking through your folders';
    $('#lib-resync').classList.toggle('spin', b); $('#set-resync').classList.toggle('spin', b);
    $('.tab[data-view="lib"]').classList.toggle('syncing', b);
    // while it runs: footer and empty state say so, and new videos show up every few seconds
    clearTimeout(libLiveT);
    // (1.180.0: the next look waits for the last one, and longer when that took long: on a slow PC they piled up)
    if (b) { renderLibrary(); const again = async () => { const t0 = performance.now(); await loadLibrary(); if (busy) { clearTimeout(libLiveT); libLiveT = setTimeout(again, Math.max(4000, 4 * (performance.now() - t0))); } }; libLiveT = setTimeout(again, 4000); }
    else resyncNext();
}
let libLiveT = null;
let resyncAgain = false;   // (1.87.0) asked for while one was running (a folder taken out of Settings): once more after it, or its videos stayed
async function resync(quiet) {
    if (busy) { resyncAgain = true; return; }
    try {
        libSummary = await invoke('library_resync');
        S.library.last_sync = Math.floor(Date.now() / 1000);   // (1.121.0, feedback 005 point 21: "it still says 2h ago" – the window kept its old time)
        await loadLibrary();
        fillStats();
        if (!quiet || libSummary.errors.length) {
            toast(`Library synced · ${libSummary.videos} videos${libSummary.errors.length ? ' · ' + libSummary.errors[0] : ''}`, 4000);
        }
        if (libSummary.relinked) {
            const n = libSummary.relinked;
            setTimeout(() => toast(`✓ ${n} steamyscript${n === 1 ? '' : 's'} found ${n === 1 ? 'its' : 'their'} video again – it was renamed`, 6000), 1200);
        }
        renderSettingsLibrary();
    } catch (e) { fail(e); }
    resyncNext();
}
function resyncNext() { if (resyncAgain && !busy) { resyncAgain = false; setTimeout(() => resync(true), 50); } }
function bindFun() {
    bindLibExtras();
    bindLibX();   // (lib.js: folders, selecting, dragging)
    bindScriptScrub();
    setupAiView();
    setupPbMenus(); setupQuiet();
    invoke('script_versions').then(t => { if (t?.classic) { SV = t; renderLibrary(); } }).catch(() => {});
    $('#fun-side').onclick = toggleFunSide;
    $('#side-connect').onclick = () => show('connect');
    // 1.0.3: everyone starts with the panel open once (before, a remembered "open" still started minimized without a script)
    try { if (!localStorage.getItem('st-funside-103')) { localStorage.removeItem('st-funside'); localStorage.setItem('st-funside-103', '1'); } } catch (_) {}
    setFunSide(localStorage.getItem('st-funside') !== '0');
    $('#lib-q').addEventListener('input', () => $('#lib-q-x').classList.toggle('hidden', !$('#lib-q').value));
    $('#lib-q-x').onclick = () => { $('#lib-q').value = ''; $('#lib-q').dispatchEvent(new Event('input')); $('#lib-q').focus(); };
    ['#lib-sort', '#lib-src'].forEach(id => $(id).addEventListener('input', renderLibrary));
    // (1.187.0, TODO 246) the letter you typed shows first, then the list, and once for letters that come close together
    let qAsk = 0; $('#lib-q').addEventListener('input', () => { if (!qAsk) qAsk = requestAnimationFrame(() => setTimeout(() => { qAsk = 0; renderLibrary(); })); });
    // sort order + direction are remembered in this window's storage
    try { const k = JSON.parse(localStorage.getItem('st-libsort') || '{}'); if (k.sort) $('#lib-sort').value = k.sort; libReverse = !!k.reverse; } catch (e) {}
    $('#lib-sort').addEventListener('input', saveSort);
    $('#lib-resync').onclick = () => resync();
    $('#lib-check').onclick = scriptCheck;
    $('#sc-close').onclick = () => $('#scheck').classList.remove('on');
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#scheck').classList.contains('on')) $('#scheck').classList.remove('on'); });
    bindPlayer();
}
// steamylib's own state (this window's storage): view, tile size, extra filters
// (1.60.0) kinds: the chips of row 2 (several may be on), played: '' / new / played / fav, hidden: hidden videos shown too
const LIB_F0 = { len: '', int: '', tag: '', ver: '', shown: '', much: '', dirs: [], kinds: [], played: '', stars: '', toy: '', hidden: false };
// (1.135.0, research Next 1 "Plays on your toy") does a clip's script fit the toy you use: plays · fix (a stroker's funscript, Fix makes it
// a vibrator's) · not (only scripts for the other toy). From the script marks (`nvKinds`); a clip without a script is in none of them
const toyNow = () => (typeof toyKind === 'function' && toyKind()) || (typeof wantedKind === 'function' && wantedKind()) || 'vibrate';
function toyFit(r) {
    const l = typeof nvKinds === 'function' ? nvKinds(r) : []; if (!l.length) return '';
    const t = toyNow();
    if (l.some(m => m.k === t || (!m.k && m.w === 'fun'))) return 'plays';
    return t !== 'stroke' && l.some(m => m.w === 'fun') ? 'fix' : 'not';   // (1.201.0: Fix makes none for strokers)
}
const toyFits = () => { const v = toyNow() === 'stroke'; return [['plays', `Plays on your ${v ? 'stroker' : 'vibrator'}`], ...(v ? [] : [['fix', 'Needs Fix first']]), ['not', `Not for your ${v ? 'stroker' : 'vibrator'}`]]; };
let libView = 'grid', libSize = 280,   // (1.121.0, feedback 005 point 20: the first size at about three quarters of the slider)
 libF = { ...LIB_F0 }, lastRows = [], libTreeOn = true;
// Intensity from the script: average speed while it moves (units per second)
const INT_LEVELS = [['calm', 'Calm', 100], ['easy', 'Easy', 175], ['medium', 'Medium', 250], ['fast', 'Fast', 325], ['wild', 'Wild', Infinity]];
function intLevel(r) {
    if (!r.script_path || !(r.speed > 0)) return null;
    const k = INT_LEVELS.findIndex(l => r.speed < l[2]);
    return { n: k + 1, id: INT_LEVELS[k][0], word: INT_LEVELS[k][1] };
}
const LENGTHS = [['s5', 'Under 5 min', d => d < 300], ['s15', '5 – 15 min', d => d >= 300 && d < 900], ['s40', '15 – 40 min', d => d >= 900 && d <= 2400], ['s40p', 'Over 40 min', d => d > 2400]];
const tagsOf = r => (r.tags || '').split(',').filter(Boolean);
/** 1.4.4 – what a funscript says about itself (title, creator, tags, performers …) – from the library row, parsed once */
const scriptMetaOf = r => { if (r._meta === undefined) { try { r._meta = r.script_meta ? JSON.parse(r.script_meta) : {}; } catch (_) { r._meta = {}; } } return r._meta; };
/** its script was saved from steamyedit: steamytoy wrote it, so steamylib's right-click menu can delete it. (1.5.2 marked
 *  these EDITED; 1.5.7 took the mark out – user: "it just very confusing what is edited") */
const isEdited = r => !!r.script_path && !r.auto && !!scriptMetaOf(r).edited;
/** (1.189.1) its script is somebody's own funscript: no steamyscript, no steamyfixscript */
const isHand = r => !!r.script_path && !r.auto && !/steamyfix/i.test(scriptMetaOf(r).description || '');
/** 1.12.0 – which steamytoy made a steamyscript: 'old' = before 1.3.26 (they didn't say it yet) */
const verWord = v => v === 'old' ? 'before 1.3.26' : v;
const verNum = v => v === 'old' ? 0 : v.split(/[.-]/).slice(0, 3).reduce((n, x) => n * 1000 + (+x || 0), 0);
const versOf = r => [...new Set((r.auto_vers || '').split('|').filter(Boolean))].sort((a, b) => verNum(b) - verNum(a));
// ---- 1.24.0: the scripts' own version (user: "rather have a script version for classic, pro and joi"). It goes up only when scripts of
// that way get better, so a program update doesn't make them all look old. The table is versions.rs.
let SV = { classic: [{}], hero: [{}], fix: [{}], pro: [{}], joi: [{}] };
const SV_WORD = { classic: 'Beat', hero: 'Hero', fix: 'Fix', pro: 'Pro', joi: 'JOI' };
const svNew = way => (SV[way] || [{}]).length;
/** (1.198.2, TODO 296) a stroker's Beat can be made again since 1.125.0, and it's old when a step for strokers came after it → [from, to] */
const svStroke = () => { const l = SV.classic; return [l.filter(s => s.since && verNum(s.since) <= verNum('1.125.0')).length, l.findLastIndex(s => s.strokers || s.both) + 1]; };
/** "vibrate+pro:6" → its parts ("!" at the end: written by hand, never made again) */
function svParse(s, path = '') {
    const m = /^((\w+?)(?:\+(pro|joi|hero|fix))?):(\d+)(!?)$/.exec(s || ''); if (!m) return null;   // (1.121.0: Hero has its own number)
    const x = { path, slot: m[1], kind: m[2], way: m[3] || 'classic', n: +m[4], hand: !!m[5] };
    x.old = !x.hand && x.way === 'classic' && (x.kind === 'vibrate' && x.n < svNew(x.way) || x.kind === 'stroke' && x.n >= svStroke()[0] && x.n < svStroke()[1]);   // (1.109.0: the others aren't made any more, so they're never old)
    return x;
}
const svsOf = r => { const ps = (r.auto_paths || '').split('|'); return (r.auto_svs || '').split('|').map((s, i) => svParse(s, ps[i])).filter(Boolean); };
/** (1.178.0, the user: "with brand names i mean having the version always visible") " v32", '' = not known: it stands right behind Beat, Hero
 *  or Fix, everywhere a script is named. Pro and JOI aren't made any more, theirs says nothing */
const svV = s => { const x = svParse(s); return x && x.way !== 'pro' && x.way !== 'joi' ? ` v${x.n}` : ''; };
/** (1.210.0, TODO 329, the user: "When you see the engine version, it should also say newest when it is made with the newest version") a stroker's
 *  Beat is as new as it gets once no step for strokers came after it */
const svIsNew = s => { const x = svParse(s); return !!x && !x.hand && x.way !== 'pro' && x.way !== 'joi' && svNew(x.way) > 1 && (x.n >= svNew(x.way) || x.way === 'classic' && x.kind === 'stroke' && x.n >= svStroke()[1]); };
const svVN = s => svV(s) + (svIsNew(s) ? ' · newest' : '');
/** what a tile says all the time: "Beat v32 · Hero v11" (the newest of each kind) */
const svTile = r => { const m = new Map(); for (const x of [...svsOf(r), ...(r.fixed_svs || '').split(',').map(s => svParse(s)).filter(Boolean)]) if (x.way !== 'pro' && x.way !== 'joi' && !(m.get(x.way)?.n >= x.n)) m.set(x.way, x);
    return [...m].map(([w, x]) => `<b style="--k:${vrCol(w)}">${SV_WORD[w]} v${x.n}${svIsNew(`${x.slot}:${x.n}${x.hand ? '!' : ''}`) ? '<i>newest</i>' : ''}</b>`).join(''); };
const svOldOf = rows => rows.flatMap(r => svsOf(r).filter(x => x.old).map(x => ({ ...x, row: r })));
/** the steps an older one is missing (a step that's only about strokers counts only for theirs) */
const svSteps = x => SV[x.way].slice(x.n).filter(s => s.both || !!s.strokers === (x.kind === 'stroke'));
const verHit = (r, f) => svsOf(r).some(x => f === 'old' ? x.old : f === `${x.way}:${x.n}`);
const metaText = r => { const m = scriptMetaOf(r); return [m.title, m.creator, ...(m.tags || []), ...(m.performers || [])].filter(Boolean).join(' ').toLowerCase(); };
const allTags = () => [...new Set(lib.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b));
// 1.28.0 (Road No43, you picked A): steamy4k's copies, "Name (upscaled 1440p)", are one tile with their original – a badge on it,
// and a switch in the player. The files stay as they are; the original's scripts play with both (an edit reaches both).
const UP_RE = /^(.*) \(upscaled (\d{3,4}p|4K)\)(?: \d+)?$/i;
let upMemo = { lib: null, n: -1, up: new Map(), hide: new Set() };
/** 1.71.0 – the 4k mark on a tile (T2): the mark; the mouse over the tile makes it a two-part switch original · 4k (remembered for
 *  that clip, upKeep); while steamy4k still works on the clip: an outlined "4k · 42 %" and a thin bar along the picture's edge */
function upTile(r) {
    const u = upPairs().up.get(r.id);
    if (!u) {
        const q = typeof k4Q !== 'undefined' ? k4Q.find(x => x.id === r.id && x.state === 'running') : null;
        return q ? `<span class="up4k busy" title="Being upscaled – it opens as its original until it's done">4k · <b>${Math.round(q.pct || 0)}</b> %</span><i class="k4bar" style="width:${(q.pct || 0).toFixed(1)}%"></i>` : '';
    }
    const want = typeof upWant !== 'function' || upWant(r.id);
    return `<span class="up4k${want ? '' : ' off'}" title="${want ? `There's a sharper version: ${u.res}. Opening it plays that one.` : `You switched this clip to its original.`}"><b class="u-one">4k</b><span class="u-sw"><b data-up="orig" class="${want ? '' : 'on'}">original</b><b data-up="4k" class="${want ? 'on' : ''}">4k</b></span></span>`;   // (1.74.0, T2 as drawn: the mark says 4k, the real size is in its tip)
}
function upPairs() {
    if (upMemo.lib === lib && upMemo.n === lib.length) return upMemo;
    const dir = p => String(p || '').replace(/[\\/][^\\/]*$/, '').toLowerCase(), byName = new Map();
    for (const r of lib) if (!UP_RE.test(r.name)) { const k = r.name.toLowerCase(); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(r); }
    const near = (a, b) => placesOf(a).some(p => placesOf(b).some(q => dir(p.video_path) === dir(q.video_path)));
    const up = new Map(), hide = new Set();
    for (const r of lib) {
        const m = UP_RE.exec(r.name); if (!m) continue;
        const c = byName.get(m[1].toLowerCase()) || [];
        // next to it, or the only one with that name
        let o = c.find(x => near(x, r)) || (c.length === 1 ? c[0] : null);
        // 1.49.0 (known issue "paired only by name"): the original was renamed – the one video next to it just as long
        if (!o && r.duration > 0) { const same = lib.filter(x => x !== r && !UP_RE.test(x.name) && Math.abs((x.duration || 0) - r.duration) < .35 && near(x, r)); if (same.length === 1) o = same[0]; }
        if (o && !up.has(o.id)) { up.set(o.id, { row: r, res: m[2].toLowerCase() === '4k' ? '4K' : m[2] }); hide.add(r.id); }
    }
    return (upMemo = { lib, n: lib.length, up, hide });
}
// ---- 1.60.0 (the user via Fable: "We need a more up to date section here. filters, search and sorts etc.") – row 2's kinds: a
// video can be several (its funscript and a steamyproscript). [id, word, colour]
const LIB_KINDS = [['real', 'Funscript', 'fun'], ['beat', 'steamybeatscript', 'classic'], ['hero', 'steamyheroscript', 'hero'], ['pro', 'steamyproscript', 'pro'], ['fix', 'steamyfixscript', 'fix'], ['joi', 'JOI', 'joi'], ['none', 'No script yet', '']];
function kindsOfRow(r) {
    const k = new Set(), slots = (r.autos || '').split(',').filter(Boolean);
    if (r.script_path && !r.auto) k.add(/steamyfix/i.test(scriptMetaOf(r).description || '') ? 'fix' : 'real');
    if ((r.fixed || '').split(',').some(Boolean)) k.add('fix');
    for (const sl of slots) k.add(sl.endsWith('+joi') ? 'joi' : sl.endsWith('+pro') ? 'pro' : sl.endsWith('+hero') ? 'hero' : 'beat');   // (1.117.1: Hero has its own chip)
    if (!r.script_path && !slots.length) k.add('none');
    return k;
}
/** the folders whose name has the search in it → the videos in them (one query at a time) */
let qDirMemo = { q: null, ids: null, n: null };
function qDirIds(q) {
    if (qDirMemo.q === q && qDirMemo.n === libTree.nodes) return qDirMemo.ids;
    const ids = new Set();
    if (q) for (const n of libTree.nodes.values()) if ((n.name || '').toLowerCase().includes(q)) for (const id of libTree.members.get(n.key) || []) ids.add(id);
    return (qDirMemo = { q, ids, n: libTree.nodes }).ids;
}
const libQ = () => $('#lib-q').value.trim().toLowerCase();
function libMatch(r, f, q) {
    const len = f.len && LENGTHS.find(l => l[0] === f.len);
    return (f.hidden || !r.hidden)
        && (!q || r.name.toLowerCase().includes(q) || tagsOf(r).some(t => t.toLowerCase().includes(q)) || metaText(r).includes(q) || qDirIds(q).has(r.id))
        && (!f.dirs.length || f.dirs.some(k => libTree.members.get(k)?.has(r.id)))
        && (!f.kinds.length || (ks => f.kinds.some(k => ks.has(k)))(kindsOfRow(r)))
        && (!f.played || (f.played === 'new' ? !isSeen(r) : f.played === 'played' ? isSeen(r) : f.played === 'later' ? !!r.later : !!r.fav))
        && (!f.stars || (r.stars || 0) >= +f.stars)
        && (!len || (r.duration > 0 && len[2](r.duration)))
        && (!f.int || intLevel(r)?.id === f.int)
        && (!f.toy || toyFit(r) === f.toy)
        && (!f.tag || tagsOf(r).includes(f.tag)) && (!f.ver || verHit(r, f.ver)) && seenHit(r, f)
        && !upPairs().hide.has(r.id);   // (1.28.0) an upscaled copy is shown on its original's tile
}
function libFiltered(f = libF, q = libQ()) { return lib.filter(r => libMatch(r, f, q)); }
/** the filters of the sheet that are on (not the kinds, not the search) */
const libSheetOn = f => ['played', 'stars', 'len', 'int', 'toy', 'tag', 'ver'].filter(k => f[k]).length + (seenOn() && f.shown ? 1 : 0) + (f.dirs.length ? 1 : 0) + (f.hidden ? 1 : 0);
const libAnyOn = () => !!libQ() || libF.kinds.length || libSheetOn(libF);
// half-watched: stopped after the first 10 s and more than 15 s before the end
const canResume = r => !r.hidden && r.duration > 0 && r.last_pos >= 10 && r.last_pos < r.duration - 15;
// (1.135.0, research Next 3, a fair rule for *pick up again* and *Continue watching*): a real start (30 % in, or 5 minutes of a long one),
// not just the credits left (under 95 %), and not forgotten (played in the last 30 days). The right click's Continue at … stays loose
const halfWatched = r => canResume(r) && (r.last_pos >= r.duration * .3 || r.last_pos >= 300) && r.last_pos < r.duration * .95
    && (!r.last_played || Date.now() / 1000 - r.last_played < 30 * 86400);
/** 1.24.0 (user: "there has to be some kind of safeguard that brings up a pop-up to tell the user that they are using a very
 *  outdated version of the script … maybe do that when they try to open a version that is 4+ versions behind") – the script that
 *  would play now. Classic only has two versions so far: there it's one from before scripts said who made them. While the queue
 *  or Surprise me plays on by itself nothing gets in the way, it's only said. It plays as it always did when you want that */
const svAskedNow = new Set();
async function svVeryOld(o, byItself, stay) {
    return;   // (1.113.0, the user: "it shouldnt be asking to update my scripts" – gen's sidebar has the button now)
    const meta = o.script?.meta, x = o.autoPath && !o.auto?.handmade ? svParse(meta?.sv, o.autoPath) : null; if (!x?.old || svAskedNow.has(x.path)) return;
    if (svNew(x.way) - x.n < 4 && !(x.way === 'classic' && (!meta.ver || meta.ver === 'old'))) return;
    let never = []; try { never = JSON.parse(localStorage.getItem('st-sv-never') || '[]'); } catch (_) {}
    const id = `${svNew(x.way)} ${x.path}`; if (never.includes(id)) return;   // (a still newer version asks again)
    const row = lib.find(r => r.key === o.info?.key), name = SV_WORD[x.way];
    if (byItself) { svAskedNow.add(x.path); toast(`An early script: ${name} ${x.n}, the newest is ${name} ${svNew(x.way)}. The library → Filters → Can be updated`, 7000); return; }
    if (stay || document.querySelector('.modal.on, .tn-pop.on')) return;
    svAskedNow.add(x.path);
    const better = svSteps(x).reverse(), t = row ? svTime([{ ...x, row }]) : '';
    const v = await askPop({ title: 'This script is from an early version',
        body: `<p class="big">It was made by <b>${name} ${x.n}</b>. The newest is <b>${name} ${svNew(x.way)}</b>, and its scripts are much better:</p><ul class="sv-better">${better.map(s => `<li>${esc(s.what)}</li>`).join('')}</ul><p>${row ? `Updating takes ${t}. It keeps your settings, the old file goes to the trash.` : 'To update it, add its folder to the library first.'}</p>`,
        btns: [['never', "Don't ask again for this one"], ['old', 'Play the old one', !row], ...(row ? [['new', 'Update it', true]] : [])] });
    if (v === 'never') { try { localStorage.setItem('st-sv-never', JSON.stringify([...never, id].slice(-500))); } catch (_) {} }
    if (v === 'new') lqUpdate([row], x.slot);
}
/** 1.24.0 – after an update that makes better scripts: once, what got better and how many scripts can be updated. Nothing by itself */
const svAsked = () => { try { return JSON.parse(localStorage.getItem('st-sv') || '{}'); } catch (_) { return {}; } };
function svSeen() { try { localStorage.setItem('st-sv', JSON.stringify(Object.fromEntries(Object.keys(SV).map(w => [w, svNew(w)])))); } catch (_) {} svBar(); }
const svTime = list => { const s = list.length * 4; return s < 60 ? 'less than a minute' : `about ${k4Dur(s)}`; };
function svBar() {
    const el = $('#lib-upd'); if (!el) return;
    el.classList.add('hidden'); return;   // (1.113.0: no asking in steamylib, gen's sidebar has the button)
    const was = svAsked(), list = svOldOf(lib.filter(r => !r.hidden)).filter(x => (was[x.way] || 0) < svNew(x.way));
    el.classList.toggle('hidden', !list.length); if (!list.length) return;
    const ways = ['classic'];
    // (the newest first; what the oldest of them is missing)
    const news = ways.map(w => `<b>${SV_WORD[w]} ${svNew(w)}</b>: ${[...SV[w]].slice(Math.min(...list.filter(x => x.way === w).map(x => x.n))).reverse().slice(0, 3).map(s => esc(s.what)).join(' · ')}`);
    $('#lu-t').innerHTML = `<b>Your scripts can get better.</b> ${news.join('<br>')}<small>${plural(list.length, 'script')} of ${plural(new Set(list.map(x => x.row.id)).size, 'video')}, ${svTime(list)}. They keep your settings, the old ones go to the trash.</small>`;
    $('#lu-all').onclick = () => { svSeen(); lqUpdate(list.map(x => x.row)); };
    $('#lu-pick').onclick = () => { svSeen(); libF = { ...libF, ver: 'old' }; saveLibView(); renderLibrary(); toast('These can be updated. Pick some, then “Update” at the bottom', 7000); };
    $('#lu-no').onclick = () => { svSeen(); toast('You find them any time: Filters → Can be updated', 5000); };
}
function renderLibrary() {
    if (!S) return;
    svBar();
    const sort = $('#lib-sort').value;
    buildLibTree(); renderLibTree(); renderMiniLib();
    renderLibKinds();
    renderLibFilters();
    lmSavedRender();
    let rows = libFiltered();
    const by = { added: (a, b) => b.added - a.added, name: (a, b) => a.name.localeCompare(b.name), duration: (a, b) => b.duration - a.duration, plays: (a, b) => b.plays - a.plays, stars: (a, b) => (b.stars || 0) - (a.stars || 0) || b.added - a.added, last: (a, b) => b.last_played - a.last_played, intensity: (a, b) => (b.script_path ? b.speed : -2) - (a.script_path ? a.speed : -2) };
    rows.sort(by[sort] || by.added);
    if (libReverse) rows.reverse();
    lastRows = rows;
    renderSortDir(sort);
    const grid = $('#grid'), empty = $('#lib-empty');
    grid.classList.toggle('list', libView === 'list'); grid.classList.toggle('one', oneClick());
    grid.style.setProperty('--tile', libSize + 'px');
    // favorites get their own section on top; the rest follows below (nothing shows twice).
    // "Continue watching" (if switched on) is a shortcut row above them, only while nothing is filtered.
    const plain = !libAnyOn();
    const cw = S.library.continue_watching && plain ? lib.filter(halfWatched).sort((a, b) => b.last_played - a.last_played).slice(0, libView === 'list' ? 5 : 8) : [];
    const favs = rows.filter(r => r.fav), rest = rows.filter(r => !r.fav);
    const head = libView === 'list' ? `<div class="listhead"><span></span>${[['name', 'Name'], ['', 'Script'], ['intensity', 'Intensity'], ['duration', 'Length'], ['plays', 'Played'], ['last', 'Last played']]
        .map(([k, w]) => `<span${k ? ` data-sort="${k}" class="${k === sort ? 'on' : ''}"` : ''}>${w}${k === sort ? (libReverse ? ' ↑' : ' ↓') : ''}</span>`).join('')}</div>` : '';
    const section = (title, list, cls, resume) => list.length
        ? `<section class="libsec ${cls}">${title ? `<div class="libhead">${title}<span class="s-count">${list.length}</span></div>` : ''}${head}<div class="grid">${ltRows(list.map(r => tileHtml(r, resume)))}</div></section>` : '';
    const box = $('#f-lib'), back = box.clientHeight ? ltLeft : null, keep = back ? back.sig === ltSig() ? back : { top: true } : ltPlace(); if (box.clientHeight) ltLeft = null;
    // 1.180.0 (TODO 231, a tester: "libary is a lil better but its still laggy"): the same clips in the same order keep their tiles, only what's new on
    // one is drawn again. Before, every load drew the whole list twice, and every few seconds while syncing
    const all = [...cw.map(r => [r, true]), ...favs.map(r => [r, false]), ...rest.map(r => [r, false])], sig = JSON.stringify([head, libView, libSize, cw.length, favs.length, all.map(x => x[0].id)]);
    const same = sig === ltSame && grid.querySelectorAll('.tile').length === all.length && all.length > 0;
    if (same) { ltAgain(all); if (back) ltStart(keep); renderLibraryRest(rows, empty); libSelKeep(); return; }
    ltSame = sig;
    // 1.187.0 (TODO 245 + 246) another search, filter or order: the clips that were drawn keep their tile, it only moves. Before, all of them were built anew
    const had = new Map(), who = t => t.dataset.id + '|' + (t.dataset.resume || ''); for (const t of grid.getElementsByClassName('tile')) if (t.firstChild && !t.querySelector('.thumb video, .hs-pos')) had.set(who(t), t);
    grid.innerHTML = section(`${icon('i-play')}Continue watching`, cw, 'cw', true)
        + section(`${icon('i-star')}Favourites`, favs, 'favs') + section(favs.length || cw.length ? 'All videos' : '', rest, 'rest');
    if (had.size) for (const n of [...grid.getElementsByClassName('tile')]) {
        const t = had.get(who(n)); if (!t) continue;
        for (const c of ['ishidden', 'unseen']) t.classList.toggle(c, n.classList.contains(c));
        const w = n.getAttribute('aria-label'); if (w == null) t.removeAttribute('aria-label'); else t.setAttribute('aria-label', w);
        n.replaceWith(t);
    }
    if (had.size) for (const c of grid.getElementsByClassName('ltc')) c._ask = true;   // (what's in the tiles is compared once they're near the screen)
    ltStart(keep);
    $$('#grid .listhead [data-sort]').forEach(s => s.onclick = () => {
        if ($('#lib-sort').value === s.dataset.sort) libReverse = !libReverse;
        else { $('#lib-sort').value = s.dataset.sort; libReverse = false; }
        saveSort(); renderLibrary();
    });
    renderLibraryRest(rows, empty);
    libSelKeep();
    czGrid(true);
}
// What drives the toy for this video – shown on the picture, the first thing you see
const CAPSULE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9.5" y="4" width="5" height="16" rx="2.5" fill="currentColor"/><path d="M6.5 8.5c-1.2 2.2-1.2 4.8 0 7M17.5 8.5c1.2 2.2 1.2 4.8 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
/** Has a steamyscript – as its only script, or next to its own funscript. */
const hasSteamy = r => !!r.auto || (r.autos || '').split(',').some(Boolean);
// ---- 0.28.10: what a steamyscript is, at all times – the name says which app made it, the icon how:
// bars = from the music (beat), hips = from the action (grind)
const JOI_SVG = '<svg class="joi-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12h-8l-5 4v-4H4z"/><path d="M12 7v6M10 8.6 12 7l2 1.6M10 11.4l2 1.6 2-1.6"/></svg>';   // (an old steamyjoiscript's mark)
/** a steamyscript file (or the one being made) → { pro, grind } */
/** 1.88.1 what a script IS, not what its file is called: an exported one has every player's name, Clip.vib.funscript (the user: "Clip 03 was
 *  generated as pro" – the tile said beat). autos has the way of each file in auto_paths */
const slotWay = s => !s ? '' : s.endsWith('+pro') ? 'pro' : s.endsWith('+joi') ? 'joi' : s.endsWith('+hero') ? 'hero' : 'classic';   // (1.116.4: + hero)
function pathWay(path) {
    const p = (path || '').toLowerCase(); if (!p) return '';
    for (const r of lib) { const i = r.auto_paths ? r.auto_paths.toLowerCase().split('|').indexOf(p) : -1; if (i >= 0) return slotWay((r.autos || '').split(',')[i]); }
    return '';
}
function scriptLook(path, engine) {
    if (engine == null) { const w = pathWay(path); if (w === 'joi') return { pro: false, grind: false, gen: true, joi: true }; if (w === 'hero') return { pro: false, grind: false, gen: false, hero: true }; if (w === 'pro') engine = 'gen'; }
    const n = (path || '').split(/[\\/]/).pop().toLowerCase();
    if (/(^| )steamyheroscript( |\.)| hero (vibe|stroke)\./.test(n)) return { pro: false, grind: false, gen: false, hero: true };   // (1.116.4)
    if (/(^| )steamyjoiscript( |\.)| joi (vibe|stroke)\./.test(n)) return { pro: false, grind: false, gen: true, joi: true };   // (1.18.0)
    const gen = engine === 'gen' || /(^| )gen( |\.)/.test(n);
    return { pro: gen || /(^| )steamyproscript( |\.)/.test(n), grind: !gen && (engine === 'grind' || /(^| )grind( |\.)/.test(n)), gen };
}
const lookWord = lk => lk.joi ? 'steamyjoiscript' : lk.hero ? 'steamyheroscript' : lk.pro ? 'steamyproscript' : 'steamybeatscript';
/** the label: icon + name (steamy<b>pro</b>script in Pro) */
function scriptBadge(look) {
    if (look.joi) return `<span class="sk-ic joi">${JOI_SVG}</span><span class="sk-n joi">steamy<b>joi</b>script</span>`;
    if (look.hero) return `<span class="sk-ic hero">${CAPSULE_SVG}</span><span class="sk-n hero">steamy<b>hero</b>script</span>`;   // (1.116.4)
    return `<span class="sk-ic">${CAPSULE_SVG}</span>${look.pro ? '<span class="sk-n">steamy<b>pro</b>script</span>' : '<span class="sk-n">steamy<b>beat</b>script</span>'}`;
}
/** a video's steamyscript: a steamyjoiscript is named before the others */
const rowLook = r => /\+joi/.test(r.autos || '') ? { joi: true, gen: true } : slotWay((r.autos || '').split(',')[0]) === 'hero' ? { hero: true } : scriptLook((r.auto_paths || '').split('|')[0], slotWay((r.autos || '').split(',')[0]) === 'pro' ? 'gen' : '');
/** (1.19.0, user: "We should be able to see instantly what script version it is") */
// (1.121.0, feedback 005 point 05, the user: "just saying \"23\" is very confusing for the new people. maybe we should rather place it under the
// title, like this: 45x played | script version 23"): the number left the tag; `verWordOf` writes it under the title, Hero's too
const verTag = () => '';
const verWordOf = r => { if (!r.autos) return ''; const lk = rowLook(r); if (!lk || (!lk.hero && lk.pro) || lk.joi) return ''; const w = lk.hero ? 'hero' : 'classic', v = svsOf(r).filter(x => x.way === w).sort((a, b) => b.n - a.n)[0]; return v?.old ? 'can be updated' : ''; };   // (1.178.0: the number itself is `svTile`, always there)
/** 1.66.7 – a video with its own funscript and steamyscripts: which one opens. Your pick in steamygen ("fun" = the funscript), else
 *  a steamyproscript for your toy, then a steamybeatscript, then the funscript / steamyfixscript (open_video does the same) */
function rowTop(r) {
    const slots = (r.autos || '').split(',').filter(Boolean);
    if (!slots.length || r.auto) return 'real';
    if (r.choice === 'fun') return 'real';
    const want = wantedKind(), fits = s => { const k = s.split('+')[0]; return k === want || k === 'any'; };
    const has = way => slots.some(s => (way === 'pro' ? s.endsWith('+pro') : way === 'joi' ? s.endsWith('+joi') : !/\+(pro|joi)$/.test(s)));
    if (r.choice === 'pro' || r.choice === 'classic' || r.choice === 'joi') return has(r.choice) ? r.choice : 'real';
    if (r.choice === 'steamy') return slots.some(s => s.endsWith('+pro')) ? 'pro' : 'classic';
    if (slots.some(s => fits(s) && s.endsWith('+pro'))) return 'pro';
    if (slots.some(s => fits(s) && !/\+(pro|joi)$/.test(s))) return 'classic';
    return 'real';
}
function scriptMark(r) {
    const sv = svsOf(r), by = (sv.length ? `Script version ${[...new Set(sv.map(x => `${SV_WORD[x.way]} ${x.n}`))].join(' and ')}${sv.some(x => x.old) ? ' (there is a better one: right-click → Update)' : ''}. ` : '')
        + (versOf(r).length ? `Made with steamytoy ${versOf(r).map(verWord).join(' and ')}. ` : '');
    if (!r.script_path) return '<span class="mark none">No script</span>';
    if (r.auto) {
        const have = (r.autos || '').split(',').filter(Boolean).map(s => s.split('+')[0]), want = wantedKind();
        const old = have.includes('any');
        const ic = k => {
            const on = have.includes(k);
            return `<svg class="i ${on ? 'on' : old ? 'old' : ''}"><use href="#${KIND_ICON[k]}"/></svg>`;
        };
        const says = ['vibrate', 'stroke'].map(k => `${k === 'vibrate' ? 'Vibrators' : 'Strokers'}: ${have.includes(k) ? 'made' : old ? 'uses the older steamyscript' : 'not made yet'}`).join(' · ');
        const fits = have.includes(want) ? '' : ` – none for your ${want === 'stroke' ? 'stroker' : 'vibrator'} yet, open the video to make it`;
        const lk = rowLook(r);
        return `<span class="mark auto${lk.joi ? ' joi' : lk.hero ? ' hero' : lk.pro ? ' pro' : ''}" title="${lookWord(lk)}. ${by || 'Made by steamytoy. '}${says}${fits}">${scriptBadge(lk)}${verTag(r, lk)}<span class="ak">${ic('vibrate')}${ic('stroke')}</span></span>`;
    }
    // (1.56.1, the user: "we need add the updated ci to those things") the same dark tag as the steamyscripts, in its kind's colour
    const fx = isFixed(r), word = `${icon(fx ? 'i-vib' : 'i-fun')}${fx ? '<span class="sk-n">steamy<b>fix</b>script</span>' : 'Funscript'}${fx ? '' : funAk(r)}`, real = fx ? 'mark real fix' : 'mark real';
    const forWho = fx ? '' : funFor(r);
    // 1.66.7 (the user: "pro > beat > fix > fun with pro being the highest, but people can click on the top right in gen and change it and
    // it is saved"): the tag is the script that plays when the video opens – your pick, else that order; the funscript is the small "+"
    const top = rowTop(r);
    if (top !== 'real') {
        const lk = top === 'joi' ? { joi: true, gen: true } : { pro: top === 'pro' };
        return `<span class="mark auto${lk.joi ? ' joi' : lk.hero ? ' hero' : lk.pro ? ' pro' : ''} has-real" title="${lookWord(lk)} plays first${r.choice && r.choice !== 'fun' ? ' (your pick)' : ''}. ${by}This video also has a ${fx ? 'steamyfixscript' : 'funscript'} – pick it with the script button under the video.">${scriptBadge(lk)}${verTag(r, lk)}<span class="also-real${fx ? ' fix' : ''}">+ ${icon('i-fun')}</span></span>`;
    }
    if (hasSteamy(r)) { const lk = rowLook(r); return `<span class="${real}"${by || forWho ? ` title="${[forWho, by ? 'steamyscript: ' + by.trim() : ''].filter(Boolean).join(' ')}"` : ''}>${word}<span class="also${lk.joi ? ' joi' : lk.pro ? ' pro' : ''}">+ <span class="sk-ic">${lk.joi ? JOI_SVG : CAPSULE_SVG}</span></span></span>`; }
    return `<span class="${real}"${forWho ? ` title="${forWho}"` : ''}>${word}</span>`;
}
/** 1.84.0 (Next 57, the user: "how do i know which one was handmade for vibrator and which one for stroker?") – the Funscript tag's
 *  two small icons, the same ones the steamyscript tags have: lit = the video has a handmade script made for that toy */
const funKinds = r => (r?.fun_kinds || '').split(',').filter(Boolean);
/** (1.201.0) Fix only takes a funscript made for strokers (not known = it could be one) */
const funForStroker = r => { const k = funKinds(r); return !k.length || k.includes('stroke'); };
function funAk(r) {
    const have = funKinds(r); if (!have.length) return '';
    return `<span class="ak">${['vibrate', 'stroke'].map(k => `<svg class="i ${have.includes(k) ? 'on' : ''}"><use href="#${KIND_ICON[k]}"/></svg>`).join('')}</span>`;
}
const funFor = r => { const have = funKinds(r); return !have.length ? '' : have.length === 2 ? 'Handmade: one funscript for vibrators and one for strokers.' : `Handmade, made for ${have[0] === 'stroke' ? 'strokers' : 'vibrators'}.`; };
/** 1.46.2 the video that plays changed its kind (a Fix started or stopped): its tile and its mini steamylib row take the new colour */
function libKindRedraw(keys) {
    for (const key of new Set(keys.filter(Boolean))) {
        const r = lib.find(v => v.key === key), t = r && $(`#grid .tile[data-id="${r.id}"]`); if (!t?.firstChild) continue;   // (1.165.1: a tile that isn't built yet gets its marks when it is)
        t._in = null;   // (1.180.0: changed by hand here, so the next drawing makes it anew)
        const swap = (sel, html) => { const o = t.querySelector(sel); if (!o) return; const d = document.createElement('div'); d.innerHTML = html; o.replaceWith(d.firstElementChild); };
        swap('.thumb > .mks', tileMarks(r)); swap('.c-script > .mks', tileMarks(r)); t.querySelector('.nvbar')?.remove(); t.querySelector('.thumb').insertAdjacentHTML('beforeend', nvBar(r));
        if (r.script_path) swap('.strip', stripHtml(r));
    }
    if (typeof renderMiniLib === 'function') renderMiniLib();
}
// Intensity as five little bars (+ the word): calm … wild
function intMeter(r, word) {
    const l = intLevel(r);
    if (!l) return '';
    return `<span class="intm lv${l.n}" title="Intensity: ${l.word} – the script moves ${Math.round(r.speed)} units per second on average">${'<i></i>'.repeat(5)}${word ? `<em>${l.word}</em>` : ''}</span>`;
}
// 1.22.0, Heat: it glows where it gets wild and is dark where it's calm, in its kind's colour (the user, 1.208.1: "The heatmap should keep our colors and our desiign")
const HEAT = { classic: stRgb('--c-heat-classic', [255, 61, 242]), pro: stRgb('--c-heat-pro', [255, 181, 71]), joi: stRgb('--c-heat-joi', [255, 45, 94]), hero: stRgb('--c-heat-hero', [255, 45, 94]), fun: stRgb('--c-heat-fun', [57, 243, 255]), fix: stRgb('--c-heat-fix', [94, 230, 160]) };
/** 1.46.2 a steamyfixscript: its file says steamyfix, or it's the video that plays one right now (the user: "the correct colors when playing a fix, in lib and gen") */
const isFixed = r => !!r.script_path && !r.auto && (/steamyfix/i.test(scriptMetaOf(r).description || '') || (r.fixed || '').split(',').includes(wantedKind()) || (!!cur?.info && r.key === cur.info.key && typeof accNow !== 'undefined' && accNow === 'fix'));
// (1.66.8, the user: "but the bar is not changing?" – the bar takes the colour of the script that opens, like the tag)
const heatKind = r => { if (!r.auto && r.script_path) { const t = rowTop(r); if (t !== 'real') return t; } if (isFixed(r)) return 'fix'; if (!r.auto) return 'fun'; const k = rowLook(r); return k.joi ? 'joi' : k.hero ? 'hero' : k.pro ? 'pro' : 'classic'; };
/** 1.215.0 (TODO 351; the user: "The main thing with the heat bar is to also timeline peak to certain spots, like right before the most crazy part", "remove the white
 *  and only work with darker or brighter colors of the theme", "when there is no vibration or stroker movement for more than 2 seconds it counts as a break", "Hills of
 *  course"): the script as hills in its own colour, breaks as holes, and every crazy part lit up, as many as there are ("Yes no limits"), the harder the brighter.
 *  A crazy part = it gets clearly harder than the 8 s before and stays so; it starts on its first real hit. (No numbers on the line, the user: "we never agreed on that".) Research: `mockup/heat on real scripts (2026-12-30)`.
 *  The library's strips are made the same way in Rust (`Funscript::strip`): change both, and `user_version` in store.rs */
const HEAT_FULL = { vibe: 1.3, stroke: 460 }, HEAT_BREAK = 2000;
/** the hits: [when it starts to rest again, how far up, from, to] (a stroker's: every way up) */
function heatHits(pts) {
    const hits = [], n = pts.length;
    for (let i = 0; i + 1 < n; i++) {
        if (pts[i + 1][1] <= pts[i][1]) continue;
        const from = pts[i][1]; let up = i + 1; while (i + 1 < n && pts[i + 1][1] >= pts[i][1]) { i++; if (pts[i][1] > pts[up][1] + .5) up = i; }
        if (pts[up][1] - from >= 10) hits.push([pts[up][0], pts[up][1] - from, from, pts[up][1]]);
    }
    return hits;
}
/** how hard each second is (over 2 s), and how strong its hits are. A vibrator: how long and strong it's on, how strong (squared) and how many the hits are; a stroker: how
 *  fast it moves and how many strokes a second */
function heatLoad(pts, n, vibe, hits) {
    const N = pts.length, sum = new Float64Array(N), load = new Array(n).fill(0), str = new Array(n).fill(0);
    // up to each point: how far it has moved, or how long and strong it was on
    for (let i = 1; i < N; i++) {
        const dt = Math.max(0, pts[i][0] - pts[i - 1][0]), p = pts[i - 1][1] / 100, q = pts[i][1] / 100;
        sum[i] = sum[i - 1] + (vibe ? dt * (p * p + p * q + q * q) / 3 : dt > 0 && dt <= 4000 ? Math.abs(q - p) * 100 : 0);
    }
    const till = () => { let i = 0; return t => { while (i + 1 < N && pts[i + 1][0] <= t) i++; if (!N || t <= pts[0][0]) return 0; if (i + 1 >= N) return sum[N - 1]; const d = pts[i + 1][0] - pts[i][0]; return sum[i] + (d > 0 ? (sum[i + 1] - sum[i]) * (t - pts[i][0]) / d : 0); }; };
    const lo = till(), hi = till(), top = [0], sq = [0]; for (const [, r, , to] of hits) { top.push(top[top.length - 1] + (vibe ? to : r) / 100); sq.push(sq[sq.length - 1] + ((r + to) / 200) ** 2); }
    let i0 = 0, i1 = 0;
    for (let k = 0; k < n; k++) {
        const a = Math.max(0, (k - .5) * 1000), b = Math.min(n, k + 1.5) * 1000, w = b - a, on = (hi(b) - lo(a)) / w;
        while (i0 < hits.length && hits[i0][0] < a) i0++; while (i1 < hits.length && hits[i1][0] < b) i1++;
        const c = i1 - i0, r = c / w * 1000; str[k] = c ? (top[i1] - top[i0]) / c : 0;
        const f = Math.min(2, (vibe ? (c ? (sq[i1] - sq[i0]) / c * 2 * r / (r + 2) : 0) + 1.5 * on : on * 1000) / (vibe ? HEAT_FULL.vibe : HEAT_FULL.stroke));
        load[k] = vibe ? .5 * f + .5 * str[k] ** 2 * Math.min(1.8, r / 4) : Math.sqrt(f * Math.min(6, r) / 2.5);
    }
    return { load, str };
}
/** a break: the toy does nothing for more than 2 s (a vibrator is off, a stroker stands still), [from, to] in ms */
function heatBreaks(pts, total, vibe) {
    const out = []; let a = 0; const end = b => { if (a != null && b - a > HEAT_BREAK) out.push([a, b]); a = null; };
    if (!pts.length) return [[0, total]];
    if (vibe && pts[0][1] > 2) end(pts[0][0]);
    for (let i = 1; i < pts.length; i++) {
        const [t0, p0] = pts[i - 1], [t1, p1] = pts[i], far = Math.abs(p1 - p0), dt = t1 - t0;
        if (vibe ? p0 <= 2 && p1 <= 2 : far <= 1 || (dt > HEAT_BREAK && far / dt * 1000 < 4)) a ??= t0; else end(t0);
    }
    a ??= pts[pts.length - 1][0]; end(total); return out;
}
/** { h: how high each second is (0 … 1), breaks: [from, to], parts: [{ a, b, hot: 0 … 1 }] (the craziest first), len, unit }, all in ms */
function heatMap(pts, total, vibe) {
    const n = Math.max(1, Math.ceil(total / 1000)), hits = heatHits(pts), { load: L, str } = heatLoad(pts, n, vibe, hits), breaks = heatBreaks(pts, total, vibe);
    const S = [0]; for (const v of L) S.push(S[S.length - 1] + v);
    const av = (a, b) => { a = Math.max(0, a); b = Math.min(n, b); return b > a ? (S[b] - S[a]) / (b - a) : 0; }, at = (v, q) => { v.sort((a, b) => a - b); return v.length ? v[Math.round((v.length - 1) * q)] : 0; };
    const top = Math.max(.35, at(L.map((_, k) => av(k - 3, k + 4)), .97)), mid = at(L.filter(v => v > .05), .5);
    // beside a break the hill keeps its height: only the time that isn't a break counts
    const on = new Array(n).fill(1); for (const [a, b] of breaks) for (let k = Math.max(0, Math.floor(a / 1000 - 1.5)); k < Math.min(n, b / 1000 + .5); k++) on[k] -= Math.max(0, Math.min(b / 1000, k + 1.5) - Math.max(a / 1000, k - .5)) / 2;
    const near = L.map((v, k) => on[k] <= .05 ? 0 : Math.min(v / on[k], Math.max(...L.slice(Math.max(0, k - 2), k + 3))));
    const h = near.map((_, k) => { let s = 0, w = 0; for (let i = Math.max(0, k - 1); i <= Math.min(n - 1, k + 1); i++) if (on[i] > .05) { s += near[i] * on[i]; w += on[i]; } return w > .05 ? Math.min(1, s / w / top) : 0; });
    // where the next seconds are hard and much harder than the 8 s before; the later, the more it counts
    const run = Math.max(6, Math.min(20, Math.round(n * .05))), apart = 12, score = [], found = [];
    for (let k = 0; k + 6 < n; k++) { const to = av(k, k + run), be = k < 4 ? to : av(k - 8, k); score.push([(to + .8 * Math.max(0, Math.min(1, to - be))) * (.85 + .15 * Math.min(1, (k + run) / n)), k]); }
    score.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, k0] of score) {
        if (found.some(o => Math.abs(o.k - k0) < apart || (k0 >= o.k && k0 < o.end))) continue;
        let k = k0, best = -9; for (let i = Math.max(0, k0 - 4); i <= Math.min(n - 3, k0 + 4); i++) { const d = av(i, i + 3) - (i ? av(i - 3, i) : av(0, 3)); if (d > best + 1e-9) { best = d; k = i; } }
        if (k0 < 4) k = 0; if (found.some(o => Math.abs(o.k - k) < apart / 2 || (k >= o.k && k < o.end))) continue;   // (moved into one that's there)
        const to = av(k, k + run), be = k < 3 ? null : av(k - 8, k);
        if (to <= .05 || !((be != null && to / Math.max(.02, be) >= 1.35) || to >= mid * 1.3)) continue;   // (not much harder than before)
        let end = k + 4; while (end < n && av(end, end + 4) > to * .75) end++;
        // it starts on its first real hit, not on a full second
        const s = str.slice(k, k + run).reduce((a, b, _, l) => a + b / l.length, 0), hit = be == null ? null : hits.find(x => x[0] >= (k - .6) * 1000 && x[0] <= (k + 5) * 1000 && (vibe ? x[3] : x[1]) / 100 >= s * .6);
        found.push({ k, end, a: hit ? hit[0] : k * 1000, b: Math.min(total, end * 1000), to });
    }
    const hardest = Math.max(...found.map(o => o.to)), parts = found.map(({ a, b, to }) => ({ a, b, hot: Math.max(0, Math.min(1, (to / hardest - .75) / .25)) })).sort((x, y) => y.hot - x.hot); for (const p of parts) for (const q of parts) if (q.a > p.a) p.b = Math.min(p.b, q.a);
    return { h, breaks, parts, len: total, unit: 1000 };
}
/** Hero's heat (1.215.1, the user: "The closer the dots are hitting together, the more heat there is"): only how many dots a second, over 3 s, against
 *  this script's own quickest. How strong or thick a hit is doesn't count. The same as `dot_map` in engine.rs */
function dotMap(pts, total, vibe) {
    const n = Math.max(1, Math.ceil(total / 1000)), hits = heatHits(pts), breaks = heatBreaks(pts, total, vibe), dots = new Float64Array(n), ms = new Float64Array(n);
    for (let i = 1; i < hits.length; i++) {
        const a = hits[i - 1][0], b = hits[i][0], gap = b - a; if (gap <= 0 || gap > HEAT_BREAK) continue;
        for (let k = Math.floor(a / 1000); k < n && k * 1000 < b; k++) { const o = Math.min(b, k * 1000 + 1000) - Math.max(a, k * 1000); ms[k] += o; dots[k] += o * 1000 / gap; }
    }
    const v = Array.from(dots, (_, k) => { let s = 0, w = 0; for (let i = Math.max(0, k - 1); i <= Math.min(n - 1, k + 1); i++) { s += dots[i]; w += ms[i]; } return w > 50 ? s / w : 0; });
    const on = v.filter(x => x > 0).sort((a, b) => a - b), top = Math.max(2, on.length ? on[Math.round((on.length - 1) * .97)] : 0), h = v.map(x => Math.min(1, (x || .5) / top));
    // the closest dots: at least 3 s of them, the longest stretch first; none when nearly all of it is like that
    let parts = []; for (let k = 0, from = -1; k <= n; k++) { const hot = k < n && h[k] >= .9; if (hot && from < 0) from = k; if (!hot && from >= 0) { if (k - from >= 3) parts.push({ a: from * 1000, b: Math.min(total, k * 1000), hot: 1 }); from = -1; } }
    if (parts.reduce((s, p) => s + p.b - p.a, 0) > total * .6) parts = [];
    return { h, breaks, parts: parts.sort((x, y) => (y.b - y.a) - (x.b - x.a) || x.a - y.a), len: total, unit: 1000, dots: true };
}
/** one tone of a script's colour: 0 = nearly black, 1 = the colour itself, above it goes towards light */
const heatTone = ([r, g, b], v) => `rgb(${[r, g, b].map(x => Math.round(v <= 1 ? x * v : x + (255 - x) * (v - 1))).join()})`;
/** how bright: Hero's goes only by its height (dots); else a crazy part has the full colour and more the harder it is, everything else is darker (v = how high its hill is, 0 … 1) */
const heatLight = (part, v, dots) => dots ? .2 + 1.22 * v ** 3 : part ? 1 + .42 * part.hot : .2 + .45 * v * v;
/** the hills (the player's line, the share card). A break is empty, and never thinner than 2 pixels */
function heatDraw(g, x, y, w, h, { h: hill, breaks, parts, len, unit, dots }, col, d = 1) {
    const gone = new Uint8Array(w), n = hill.length;
    for (const [a, b] of breaks) { const from = Math.round(a / len * w); gone.fill(1, from, Math.max(from + Math.round(2 * d), Math.round(b / len * w))); }
    for (let i = 0; i < w; i++) {
        if (gone[i]) continue;
        const t = (i + .5) / w * len, k0 = Math.min(n - 1, Math.floor(i / w * len / unit)), k1 = Math.min(n - 1, Math.floor((i + 1) / w * len / unit)); let v = 0; for (let k = k0; k <= k1; k++) v = Math.max(v, hill[k]);
        if (!v) continue;
        const top = Math.max(Math.round(d), Math.round(h * v));
        g.fillStyle = heatTone(col, heatLight(parts.find(p => t >= p.a && t < p.b), v, dots)); g.fillRect(x + i, y + h - top, 1, top);
    }
}
/** the library's strip: 192 pieces (0 = a break, 1 … 6 = how high, c, d, e, f = a crazy part, f the hardest), then ":" and where the craziest starts, in ms. Hero's ends with ":d": 1 … f = how close its dots are */
const stripCut = s => { const [l, at, d] = String(s || '').split(':'); return { l: [...l].map(x => parseInt(x, 16) || 0), at: at ? +at : null, dots: d === 'd' }; };
/** the strip as hills, for the share card of a script that isn't playing */
function stripMap(s) {
    const { l, dots } = stripCut(s), parts = [], breaks = [];
    l.forEach((x, i) => { const o = x === 0 ? breaks : null, p = o?.[o.length - 1]; if (o) { if (p && p[1] === i) p[1] = i + 1; else o.push([i, i + 1]); } else if (x >= 12 && !dots) { const q = parts[parts.length - 1]; if (q && q.b === i && q.x === x) q.b = i + 1; else parts.push({ a: i, b: i + 1, x, hot: (x - 12) / 3 }); } });
    return { h: l.map(x => dots ? x / 15 : x >= 12 ? 1 : x / 6), dots, breaks, parts: parts.sort((a, b) => b.x - a.x || a.a - b.a), len: Math.max(1, l.length), unit: 1 };
}
/** (1.138.0, research 3·2) where the clip's craziest part starts, 0 … 1 of its length (null without a script) */
function hotAt(r) {
    if (!r?.strip || r.strip.length < 3) return null;
    const { l, at } = stripCut(r.strip); if (at != null && r.duration > 0) return Math.min(.99, at / 1000 / r.duration);
    let b = 0; l.forEach((x, i) => { if (x > l[b]) b = i; }); return (b + .5) / l.length;
}
function stripHtml(r) {
    if (!r.strip) return '<div class="strip none"></div>';
    const k = heatKind(r), { l, dots } = stripCut(r.strip), pc = x => (x / l.length * 100).toFixed(1) + '%', o = [];
    l.forEach((x, i) => { const p = o[o.length - 1]; if (p?.x === x) p.to = i + 1; else o.push({ x, from: i, to: i + 1 }); });
    return `<div class="strip" data-kind="${k}" style="--heat:linear-gradient(90deg,${o.map(p => { const c = p.x ? heatTone(HEAT[k], dots ? heatLight(null, p.x / 15, true) : heatLight(p.x >= 12 ? { hot: (p.x - 12) / 3 } : null, p.x / 6)) : 'transparent'; return `${c} ${pc(p.from)},${c} ${pc(p.to)}`; }).join()})"></div>`;
}
function tileHtml(r, resume) {
        return `<button class="tile${r.hidden ? ' ishidden' : ''}${isSeen(r) ? '' : ' unseen'}" data-id="${r.id}"${resume ? ' data-resume="1"' : ''} ${S.censor?.on && S.censor?.names ? '' : `aria-label="${esc(r.name)}"`}></button>`;
}
/** (1.165.0, TODO 199) a tile far from the screen is an empty box; this is what's in it once it comes near */
function tileIn(r, resume) {
        const prog = r.duration > 0 && r.last_pos > 0 ? Math.min(100, r.last_pos / r.duration * 100) : 0;
        const tags = tagsOf(r);
        const vw = verWordOf(r), meta = (resume ? `Continue at ${fmt(r.last_pos)}` : r.plays ? r.plays + '× played' : 'new') + (vw ? ` · ${vw}` : '');
        return `<div class="thumb">${r.thumb_path ? `<img class="th-bg" loading="lazy" src="${fileSrc(r.thumb_path)}" alt=""><img class="th" loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}${npSign(r)}
            ${lmCorner(r)}
            <span class="more" role="button" aria-label="More">${icon('i-more')}</span>
            <span class="go" role="button" aria-label="Play">${icon('i-play')}</span>
            ${tileMarks(r)}${nvBar(r)}${upTile(r)}
            ${r.duration ? `<span class="dur">${fmt(r.duration)}</span>` : ''}${prog ? `<i class="bar2" style="width:${prog}%"></i>` : ''}</div>
            ${r.script_path ? stripHtml(r) : '<div class="strip none"></div>'}
            <span class="t">${esc(r.name)}</span>${npLine(r)}
            <span class="m">${svTile(r) ? `<span class="m-v">${svTile(r)}</span>` : ''}<span class="m-r">${meta}</span>${intMeter(r)}</span>
            ${tags.length ? `<span class="tg">${tags.map(t => `<b>${esc(t)}</b>`).join('')}</span>` : ''}
            ${libView !== 'list' ? '' : `<span class="c c-script">${tileMarks(r)}${svTile(r) ? `<span class="m-v">${svTile(r)}</span>` : ''}</span><span class="c c-int">${intMeter(r, true)}</span>
            <span class="c c-len">${r.duration ? fmt(r.duration) : '–'}</span><span class="c c-plays">${resume ? 'at ' + fmt(r.last_pos) :r.plays ? r.plays + '×' : 'new'}</span>
            <span class="c c-last">${r.last_played ? ago(r.last_played) : '–'}</span>`}`;
}
const LT_NEAR = 700;   // px above and below the screen that are ready before you get there
// 1.187.0 (TODO 245) the tiles stand in groups of about two rows (.ltc), and the browser skips a group that's off the screen as a whole. Before, all of them stood
// in one grid: each tile that came into view while scrolling made the browser find the place of every clip again (20 ms a picture with 1,000 clips on a slow PC).
// Needs the number of columns: from the list's width, which the browser tells by itself
let ltWide = 0;
const ltCols = () => libView === 'list' ? 1 : Math.max(1, Math.floor((ltWide + 14 + .01) / (libSize + 14)));   // (14 = the gap, as in app.css .grid)
const ltPer = () => { const c = ltCols(); return c * Math.max(2, Math.ceil(12 / c)); };
function ltRows(tiles) { const n = ltPer(), c = ltCols(), o = []; for (let i = 0; i < tiles.length; i += n) { const l = tiles.slice(i, i + n); o.push(`<div class="ltc" style="--r:${Math.ceil(l.length / c)}">${l.join('')}</div>`); } return o.join(''); }
// where you are, noted whenever the scrolling has stopped: once the width has changed it's too late to ask, everything has moved already
let ltAt = null, ltAtT = 0;
function ltNote() { const k = ltPlace(); if (!k) { ltAt = null; return; } const [id, y] = [...k.at].sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0]; ltAt = { at: new Map([[id, y]]), st: k.st }; }
const ltNoteSoon = () => { clearTimeout(ltAtT); ltAtT = setTimeout(() => { if ($('#f-lib').clientHeight && !ltSizeT) ltNote(); }, 200); };
document.querySelector('#f-lib').addEventListener('scroll', ltNoteSoon, { passive: true });
/** another width: the same tiles in new groups, and what you were looking at stays put */
function ltRegroup() {
    const g = $('#grid'), n = ltPer(), c = ltCols(), keep = ltAt, had = g.contains(document.activeElement) ? document.activeElement : null; let any = false;
    for (const s of g.querySelectorAll('.grid')) {
        const l = [...s.getElementsByClassName('tile')], ask = new Set([...s.children].filter(x => x._ask).flatMap(x => [...x.children])), f = document.createDocumentFragment(); any = true;
        for (let i = 0; i < l.length; i += n) { const p = l.slice(i, i + n), d = document.createElement('div'); d.className = 'ltc'; d.style.setProperty('--r', Math.ceil(p.length / c)); d._ask = p.some(x => ask.has(x)); d.append(...p); f.append(d); }
        s.replaceChildren(f);
    }
    if (any) ltStart(keep); had?.focus({ preventScroll: true });
}
let ltAsk = 0, ltSizeT = 0;   // (with the next picture: changing the page while it's being measured makes the browser complain)
new ResizeObserver(e => { const w = e.at(-1).contentRect.width; if (!w) return; if (Math.abs(w - ltWide) < 1) return; const was = ltCols(); ltWide = w; if (ltCols() !== was) { cancelAnimationFrame(ltAsk); ltAsk = requestAnimationFrame(ltRegroup); }
    clearTimeout(ltSizeT); ltSizeT = setTimeout(() => { ltSizeT = 0; if ($('#f-lib').clientHeight && $('#grid .ltc')) ltStart(ltAt); }, 150);   // (as many in a row as before, only bigger or smaller: the place slips too)
    }).observe(document.querySelector('#f-lib'));
// the groups near the screen: only their tiles are filled, and compared when the library is read again. The others are when you come to them
const ltNear = new Set();
const ltSee = new IntersectionObserver(l => { let by = null; for (const { target: c, isIntersecting: on } of l) { if (!on) { ltNear.delete(c); continue; } ltNear.add(c); if (c._ask || !c.lastChild?.firstChild) ltFillAll(c, by ||= new Map(lib.map(r => [r.id, r]))); } }, { root: document.querySelector('#f-lib'), rootMargin: LT_NEAR + 'px 0px' });
function ltFillAll(c, by) { c._ask = false; for (const t of [...c.children]) ltFill(t, by); }
/** what belongs into a tile, if it isn't in it yet. A different content gets a new tile in its place: no old handlers, no old hover. true = it's a new one */
function ltFill(t, by) {
    const r = by.get(+t.dataset.id); if (!r) return false; const x = tileIn(r, t.dataset.resume === '1'), old = t;
    if (t.firstChild) { if (t._in === x) return false; const had = t === document.activeElement; t = t.cloneNode(false); old.replaceWith(t); if (had) t.focus({ preventScroll: true }); }
    t.innerHTML = t._in = x; npMark(t, r); bindTile(t);   // (lib.js)
    if (t.classList.contains('sel')) t.querySelector('.thumb').insertAdjacentHTML('beforeend', '<i class="sel-ck">✓</i>');
    return t !== old;
}
/** (1.180.0) the list as it stands, with what changed: a filled tile whose content is different is made anew in its place, the rest isn't touched */
let ltSame = '';
function ltAgain(all) {
    const by = new Map(lib.map(r => [r.id, r])), named = !(S.censor?.on && S.censor?.names); let first = false;
    $('#grid').querySelectorAll('.tile').forEach((t, i) => {
        const [r, resume] = all[i]; t.classList.toggle('ishidden', !!r.hidden); t.classList.toggle('unseen', !isSeen(r));
        if (!named) t.removeAttribute('aria-label'); else if (t.getAttribute('aria-label') !== r.name) t.setAttribute('aria-label', r.name);
        if (!t.firstChild) return;
        if (!ltNear.has(t.parentNode)) { t.parentNode._ask = true; return; }
        if (ltFill(t, by) && !i) first = true;
    });
    if (first) czGrid(true);   // (the cover is measured on the first one)
}
/** the tiles on the screen and where they sit, so the list stays put when it's drawn again (1.177.0: all of them, not only the first: the clip
 *  you opened moves to the front when the list goes by last played) */
function ltPlace() {
    const box = $('#f-lib'); if (!box.scrollTop) return null; const b = box.getBoundingClientRect(), at = new Map();
    for (const c of $('#grid').querySelectorAll('.ltc')) {
        const k = c.getBoundingClientRect(); if (k.top > b.bottom) break; if (k.bottom <= b.top) continue;
        for (const t of c.children) { const q = t.getBoundingClientRect(); if (q.top <= b.bottom && q.bottom > b.top) at.set(t.dataset.id, q.top - b.top); }
    }
    return at.size ? { at, st: box.scrollTop } : null;
}
// 1.177.0 (TODO 227, the user: "there is a big issue with the library when you come back from gen. it keeps jumping down"): while another tab was
// open the list was drawn again without a size, and its place was gone. The place is taken when you leave; another filter or order starts at the top
let ltLeft = null;
const ltSig = () => JSON.stringify([libF, libQ(), libView, libSize, $('#lib-sort').value, libReverse]);
function ltLeave() { if ($('#f-lib').clientHeight) ltLeft = { ...(ltPlace() || { top: true }), sig: ltSig() }; }
let ltHigh = '';
function ltStart(keep) {
    const g = $('#grid'), box = $('#f-lib'), rows = [...g.querySelectorAll('.ltc')], by = new Map(lib.map(r => [r.id, r])); ltSee.disconnect(); ltNear.clear(); if (!rows.length) return;
    const shown = new Set(), real = c => { ltFillAll(c, by); ltNear.add(c); c.style.contentVisibility = 'visible'; shown.add(c); };   // (measured as it really is, not as the guess for a group that isn't drawn)
    // (1.187.0: how high a tile is, is measured once for a size: each measuring makes the window work the whole page out)
    real(rows[0]); const how = libView + libSize + ' ' + box.clientWidth;
    if (how !== ltHigh) { const h = Math.round(rows[0].firstChild.getBoundingClientRect().height * 10) / 10; if (h > 20) { g.style.setProperty('--tile-h', h + 'px'); ltHigh = how; } }
    const near = () => { const b = box.getBoundingClientRect(), l = []; for (const c of rows) { const q = c.getBoundingClientRect(); if (q.top > b.bottom + LT_NEAR) break; if (q.bottom > b.top - LT_NEAR && !shown.has(c)) l.push(c); } l.forEach(real); };   // (first look, then fill: in turns the window measured everything again for each one. 1.180.0: also the ones that stayed filled, or their guessed height counts and the place is 12 px off)
    if (!box.clientHeight) { /* another tab is open: they fill when the library shows */ }
    else if (keep?.top) { box.scrollTop = 0; near(); }
    else if (keep) {
        const put = () => { const was = [...g.querySelectorAll('.tile')].filter(t => keep.at.has(t.dataset.id)); if (!was.length) return;   // (the middle one of how far each has moved: one that went elsewhere doesn't count. Asked again each time: near() may have put a new tile there)
            const y = box.getBoundingClientRect().top, off = was.map(t => t.getBoundingClientRect().top - y - keep.at.get(t.dataset.id)).sort((a, b) => a - b); box.scrollTop += off[off.length >> 1]; };
        box.scrollTop = keep.st; for (let i = 0, n = -1; i < 6 && n !== shown.size; i++) { n = shown.size; put(); near(); } put();   // (until nothing new comes near: what gets filled above can be a little higher than guessed)
    }
    else near();
    for (const c of rows) ltSee.observe(c);
    requestAnimationFrame(() => requestAnimationFrame(() => shown.forEach(c => c.style.contentVisibility = '')));
}

// ---- steamylib extras: filters popover, tile menu, view, queue, surprise me
// remembered: list or tiles, tile size, the folder (tree), filters, which scripts, which source folder
function saveLibView() { try { localStorage.setItem('st-libview', JSON.stringify({ view: libView, size: libSize, f: libF, tree: libTreeOn, side: libSide, src: libSrc })); } catch (e) {} }
let libSrc = '';
// ------------------------------------------------------------------ steamylib: the script check (0.22.0)
const SCHECK_GROUPS = [['long', 'Longer than the video'], ['short', 'Ends far too early'], ['missing', 'File is gone'], ['broken', "Can't be read"], ['shared', 'One file for several videos'], ['copy', 'The same moves twice']];
async function scriptCheck() {
    $('#scheck').classList.add('on');
    $('#scheck-t').textContent = 'Looking through your funscripts…'; $('#scheck-list').innerHTML = '';
    try {
        const items = await invoke('library_check');
        const sc = (k, s) => (S.censor?.on && S.censor?.names !== false) ? `<span class="cz">${s}</span>` : s;
        $('#scheck-t').innerHTML = items.length ? `<b>${items.length}</b> thing${items.length > 1 ? 's' : ''} to look at. Nothing is changed – open a video to fix it (edit, or the timing check), or ignore what's fine.`
            : '<span class="ok-t">✓</span> Nothing found – every funscript fits its video.';
        $('#scheck-list').innerHTML = SCHECK_GROUPS.map(([k, title]) => {
            const g = items.filter(x => x.kind === k); if (!g.length) return '';
            return `<div class="scheck-group">${title} · ${g.length}</div>` + g.map(x => `<div class="scheck-item"><b>${sc(k, esc(x.name))}</b><button class="s-btn" data-open="${x.id}">Open</button><span>${esc(x.detail).replace(/(script of: )(.*)( – a copy)/, (_, a, n, z) => a + sc(k, n) + z)}</span></div>`).join('');
        }).join('');
        $$('#scheck-list [data-open]').forEach(b => b.onclick = () => { $('#scheck').classList.remove('on'); openVideo({ id: +b.dataset.open }); });
    } catch (e) { $('#scheck-t').textContent = String(e?.message || e); }
}
// the filters (1.91.0, point 86, the user's pick 2 "Beside the clips"): the folder list's column has a second tab, Filters. The clips stay
// visible and change while you pick; a choice with nothing in it steps back into one line; the AI's quick look is one line until it's wanted
const PLAYED = [['new', 'Not seen yet'], ['played', 'Seen'], ['later', 'Watch later'], ['fav', 'Favourites']];
const NF_MAX = 5, nfAll = new Set();   // (how many choices a filter shows at first · the ones opened with "more")
let libSide = 'folders', libSideBack = false, nfAsk = false, nfHtml = '';   // (libSideBack: the column was shut before Filters opened it)
const libFiltersOpen = () => libTreeOn && libSide === 'filters';
/** the filters of the Filters tab that are on (a folder is picked in the other tab) */
const libFilterN = () => libSheetOn({ ...libF, dirs: [] });
/** how many videos each choice of one filter leaves, with everything else as it is (the library is gone through once per filter) */
function nfCounts(k, items, q) {
    const rows = lib.filter(r => libMatch(r, { ...libF, [k]: '' }, q)), n = new Map();
    if (k === 'tag') { for (const r of rows) for (const t of new Set(tagsOf(r))) n.set(t, (n.get(t) || 0) + 1); return n; }
    for (const [v] of items) { const f = { ...LIB_F0, hidden: true, ...(k === 'much' ? { shown: libF.shown } : k === 'shown' ? { much: libF.much } : {}), [k]: v }; n.set(v, rows.filter(r => libMatch(r, f, '')).length); }
    return n;
}
function nfGroup(k, label, items, q, cls = '', empty = '') {
    const n = nfCounts(k, items, q), on = v => libF[k] === v, full = items.filter(([v]) => n.get(v) || on(v)), none = items.filter(([v]) => !n.get(v) && !on(v));
    const some = nfAll.has(k) || full.length <= NF_MAX + 1 ? full : full.filter(([v], i) => i < NF_MAX || on(v));   // (the one that's on always shows; "1 more" isn't worth a row)
    const w = x => `<span class="${cls}">${esc(x)}</span>`;
    return `<div class="nf-g"><span class="s-label">${label}${libF[k] ? `<button data-k="${k}" data-v="">any</button>` : ''}</span>
        <div class="nf-l">${some.map(([v, t]) => `<button data-k="${k}" data-v="${esc(v)}" aria-pressed="${on(v)}" class="${on(v) ? 'on' : ''}">${w(t)}<i>${n.get(v) || 0}</i></button>`).join('')}${full.length > some.length ? `<button class="nf-more" data-all="${k}"><span>${full.length - some.length} more</span></button>` : ''}</div>
        ${none.length ? `<div class="nf-none">Nothing in: ${none.slice(0, 4).map(([, t]) => w(t)).join(', ')}${none.length > 4 ? ` +${none.length - 4}` : ''}</div>` : items.length ? '' : `<div class="nf-none">${empty}</div>`}</div>`;
}
function renderLibFilters() {
    const tags = allTags();
    if (libLoaded && lib.length && libF.tag && !tags.includes(libF.tag)) libF.tag = '';
    const seen = {}, older = lib.some(r => !r.hidden && verHit(r, 'old')), ways = ['joi', 'pro', 'classic'];
    for (const r of lib) if (!r.hidden) for (const v of new Set(svsOf(r).map(x => `${x.way}:${x.n}`))) seen[v] = (seen[v] || 0) + 1;
    const vers = Object.keys(seen).sort((a, b) => ways.indexOf(b.split(':')[0]) - ways.indexOf(a.split(':')[0]) || b.split(':')[1] - a.split(':')[1]);
    if (libLoaded && lib.length && libF.ver && !(libF.ver === 'old' ? older : seen[libF.ver])) libF.ver = '';
    const n = libFilterN(), open = libFiltersOpen(), box = $('#lib-filters');
    $('#lib-more-n').textContent = n; $('#lib-more-n').classList.toggle('hidden', !n);
    $('#lib-more').classList.toggle('on', open); $('#lib-more').setAttribute('aria-pressed', open);
    $('#lib-side').dataset.at = libSide;
    $$('#lib-sidetabs button').forEach(b => { const on = b.dataset.t === libSide; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const tb = $('#lib-sidetabs b'); tb.textContent = n; tb.classList.toggle('hidden', !n);
    if (!open) return;   // (the counts only while it's open)
    const q = libQ(), hid = lib.filter(r => r.hidden).length, looked = seenOn() && lib.some(r => !r.hidden && SEEN.has(r.key));
    const html = nfGroup('played', 'Seen', PLAYED, q) + nfGroup('stars', 'Stars', LM_STARS, q) + nfGroup('len', 'Length', LENGTHS, q)
        + nfGroup('int', '<span data-help="From the script’s speed.">Intensity</span>', INT_LEVELS, q)
        + nfGroup('toy', '<span data-help="Do its scripts fit the toy you use now?">Your toy</span>', toyFits(), q)
        + nfGroup('tag', 'Tags', tags.map(t => [t, t]), q, 'cz-f', 'No tags yet. Right-click a video, then Tags.')
        + (vers.length ? nfGroup('ver', 'Version', [...(older ? [['old', 'Can be updated']] : []), ...vers.map(v => [v, `${SV_WORD[v.split(':')[0]]} ${v.split(':')[1]}`])], q) : '')
        + (looked ? nfGroup('shown', '<span data-help="The AI’s quick look. It can miss something.">What’s shown</span>', SEEN_PARTS, q) + (libF.shown ? nfGroup('much', 'How much of it', SEEN_MUCH.slice(1), q) : '') : '')
        + (hid || libF.hidden ? `<div class="nf-g nf-l"><button data-hid aria-pressed="${libF.hidden}" class="${libF.hidden ? 'on' : ''}"><span>Show hidden videos</span><i>${hid}</i></button></div>` : '')
        + seenLine();
    if (html === nfHtml && box.firstChild) return;   // only when something changed: a click must not lose the row under it
    const at = box.contains(document.activeElement) ? document.activeElement.dataset : null, top = box.scrollTop;
    box.innerHTML = nfHtml = html; box.scrollTop = top;
    if (at?.k) $$('button[data-k]', box).find(b => b.dataset.k === at.k && b.dataset.v === at.v)?.focus({ preventScroll: true });
    $$('[data-k]', box).forEach(b => b.onclick = () => {
        const { k, v } = b.dataset; libF[k] = libF[k] === v ? '' : v;   // (the one that's on again: back to any)
        if (k === 'shown' && !libF.shown) libF.much = '';
        saveLibView(); renderLibrary(); $('#f-lib').scrollTop = 0;
    });
    $$('[data-all]', box).forEach(b => b.onclick = () => { nfAll.add(b.dataset.all); renderLibFilters(); });
    $$('[data-hid]', box).forEach(b => b.onclick = () => { libF.hidden = !libF.hidden; saveLibView(); renderLibrary(); });
    seenBind();
}
/** the column's tabs; the bar's Filters button opens it and goes back to how it was, the folder button does the same for the folders */
function libSideGo(to, on = true) { libTreeOn = on; libSide = to; nfAsk = false; saveLibView(); renderLibTree(); renderLibFilters(); }
function bindLibSide() {
    $$('#lib-sidetabs button').forEach(b => b.onclick = () => { libSideBack = false; libSideGo(b.dataset.t); });
    $('#lib-more').onclick = () => { if (libFiltersOpen()) { libSideGo('folders', !libSideBack); libSideBack = false; } else { libSideBack = !libTreeOn; libSideGo('filters'); } };
    $('#lib-treebtn').onclick = () => { libSideBack = false; if (libFiltersOpen()) libSideGo('folders'); else libSideGo('folders', !libTreeOn); };
}
// row 2: the kinds as chips with their counts and colours, the filters that are on, how many show
function renderLibKinds() {
    const el = $('#lib-kinds'); if (!el) return;
    const base = lib.filter(r => (libF.hidden || !r.hidden) && !upPairs().hide.has(r.id)), n = {};
    for (const r of base) for (const k of kindsOfRow(r)) n[k] = (n[k] || 0) + 1;
    if (libF.kinds.some(k => !LIB_KINDS.some(x => x[0] === k))) libF.kinds = libF.kinds.filter(k => LIB_KINDS.some(x => x[0] === k));
    // (1.176.1, the user: "where did the steamyheroscript filter button go?") Funscript, Beat, Hero and Fix always stand here, with a 0 too.
    // Only what steamytoy can't make any more (Pro, JOI) hides without videos, and never while it's picked: its filter would stay on unseen
    const showK = ([k]) => !['pro', 'joi'].includes(k) || !!n[k] || libF.kinds.includes(k);
    const kinds = LIB_KINDS.filter(showK).map(([k, w, c]) => `<button class="lk${libF.kinds.includes(k) ? ' on' : ''}" data-kind="${k}"${c ? ` style="--k:var(--c-heat-${c})"` : ''}>${c ? ksMark({ real: 'fun', beat: 'classic' }[k] || k) : ''}${esc(w)} <i>${n[k] || 0}</i></button>`).join('');
    const on = [];
    if (libF.played) on.push(['played', PLAYED.find(p => p[0] === libF.played)?.[1] || libF.played]);
    if (libF.stars) on.push(['stars', LM_STARS.find(p => p[0] === libF.stars)?.[1] + (libF.stars === '5' ? '' : ' stars')]);
    if (libF.len) on.push(['len', LENGTHS.find(l => l[0] === libF.len)?.[1] || '']);
    if (libF.int) on.push(['int', 'Intensity: ' + (INT_LEVELS.find(l => l[0] === libF.int)?.[1] || '')]);
    if (libF.tag) on.push(['tag', libF.tag, 'cz-f']);
    if (libF.ver) on.push(['ver', libF.ver === 'old' ? 'Can be updated' : `${SV_WORD[libF.ver.split(':')[0]]} ${libF.ver.split(':')[1]}`]);
    if (libF.shown && seenOn()) on.push(['shown', 'Shows: ' + ((typeof SEEN_PARTS !== 'undefined' && SEEN_PARTS.find(p => p[0] === libF.shown)?.[1]) || libF.shown)]);
    for (const k of libF.dirs) on.push(['dir:' + k, libTree.nodes.get(k)?.name || 'a folder', 'cz-f']);
    if (libF.hidden) on.push(['hidden', 'With hidden videos']);
    const shown = libFiltered().length, all = base.length;
    el.innerHTML = `<button class="lk all${libF.kinds.length ? '' : ' on'}" data-kind="">All <i>${all}</i></button>${kinds}`
        + (on.length ? `<span class="lk-div"></span>${on.map(([k, w, c]) => `<button class="lf" data-off="${esc(k)}" title="Switch this filter off"><span class="${c || ''}">${esc(w)}</span><span class="x">✕</span></button>`).join('')}` : '')
        + (libAnyOn() ? `<span class="lk-n"><b>${shown}</b> of ${all}</span><button class="lk-clear" id="lk-clear">Clear all</button>` : `<span class="lk-n"><b>${all}</b> video${all === 1 ? '' : 's'}</span>`);
    $$('#lib-kinds .lk').forEach(b => b.onclick = () => {
        const k = b.dataset.kind;
        libF.kinds = !k ? [] : libF.kinds.includes(k) ? libF.kinds.filter(x => x !== k) : [...libF.kinds, k];
        saveLibView(); renderLibrary();
    });
    $$('#lib-kinds .lf').forEach(b => b.onclick = () => {
        const k = b.dataset.off;
        if (k.startsWith('dir:')) libF.dirs = libF.dirs.filter(d => d !== k.slice(4));
        else if (k === 'hidden') libF.hidden = false;
        else { libF[k] = ''; if (k === 'shown') libF.much = ''; }
        saveLibView(); renderLibrary();
    });
    $('#lk-clear') && ($('#lk-clear').onclick = libClearAll);
}
// search: what it finds while you type – a kind, a tag, a folder, the names (1.60.0)
let suggAt = -1;
function renderLibSugg() {
    const box = $('#lib-sugg'), q = libQ();
    if (!q || document.activeElement !== $('#lib-q')) { box.classList.add('hidden'); return; }
    const out = [];
    for (const [k, w] of LIB_KINDS) if (k !== 'none' && w.toLowerCase().includes(q) && (!['pro', 'joi'].includes(k) || lib.some(r => kindsOfRow(r).has(k)))) out.push(['Kind', esc(w), 'kind', k]);
    const tags = allTags().filter(t => t.toLowerCase().includes(q)).sort((a, b) => b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q)).slice(0, 3);
    for (const t of tags) out.push(['Tag', `<span class="cz-f">${esc(t)}</span>`, 'tag', t]);
    const dirs = [...libTree.nodes.values()].filter(nd => nd.key && (nd.name || '').toLowerCase().includes(q)).slice(0, 3);
    for (const d of dirs) out.push(['Folder', `<span class="cz-f">${esc(d.name)}</span>`, 'dir', d.key]);
    const names = lib.filter(r => (libF.hidden || !r.hidden) && r.name.toLowerCase().includes(q)).length;
    if (names) out.push(['Name', `${plural(names, 'video')} with “${esc(q)}” in the name`, 'name', '']);
    box.classList.toggle('hidden', !out.length);
    suggAt = Math.min(suggAt, out.length - 1);
    box.innerHTML = out.map(([g, w, t, v], i) => `<button data-t="${t}" data-v="${esc(v)}" class="${i === suggAt ? 'sel' : ''}"><span>${g}</span><span>${w}</span></button>`).join('');
    $$('#lib-sugg button').forEach(b => b.onmousedown = e => { e.preventDefault(); suggPick(b); });
}
function suggPick(b) {
    const t = b.dataset.t, v = b.dataset.v, clearQ = () => { $('#lib-q').value = ''; $('#lib-q-x').classList.add('hidden'); $('.libsearch').classList.remove('has'); };
    if (t === 'kind') { libF.kinds = [v]; clearQ(); }
    else if (t === 'tag') { libF.tag = v; clearQ(); }
    else if (t === 'dir') { libF.dirs = [v]; clearQ(); }
    $('#lib-sugg').classList.add('hidden'); suggAt = -1;
    saveLibView(); renderLibrary();
}
/** "Delete this steamyscript?" – from its card or the library's right-click menu. t = { key, id, path } */
let delTarget = null;
function askDeleteAuto(t) {
    delTarget = t;
    $('#del-ask-h').textContent = `Delete this ${t.edited ? 'funscript' : lookWord(scriptLook(t.path))}?`;
    $('#del-ask-k').textContent = t.edited ? `Only the script goes, the video stays.${t.auto ? ' Its steamyscript plays then.' : ''}` : 'The video and its own funscript stay. You can make a new steamyscript any time.';
    t.pro = !t.edited && (!!scriptLook(t.path).pro || !!scriptLook(t.path).joi);   // (1.15.1) what the AI saw goes too, unless the tick is taken away

    // the one for the other kind of toy, made the same way: both in one click
    const isStroke = p => /(^| )stroke(r)?( |\.)/i.test(p.split(/[\\/]/).pop()), row = lib.find(r => r.key === t.key);
    t.other = t.edited ? null : (row?.auto_paths || '').split('|').find(p => p && p.toLowerCase() !== t.path.toLowerCase() && isStroke(p) !== isStroke(t.path) && lookWord(scriptLook(p)) === lookWord(scriptLook(t.path))) || null;
    $('#del-both').classList.toggle('hidden', !t.other);
    $('#del-yes').textContent = t.other ? `Only the ${isStroke(t.path) ? 'stroker' : 'vibrator'} one` : 'Delete';
    $('#del-ask-t').innerHTML = `<b>${czHas('names') ? 'The script' : esc(t.path.split(/[\\/]/).pop())}</b> will be removed. `
        + 'It’s gone for good' + (t.edited ? '.' : ', and what the AI saw in this video too.');
    $('#del-ask').classList.add('on');
}

// (1.129.0) "What plays next" became the playlists: shared/playlist.js
function surpriseMe() {
    const pool = lastRows.filter(r => r.id !== cur?.info?.id);
    if (!pool.length) { toast('Nothing to pick from – change the filters in the library.'); return; }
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
        if (v.f) libF = { ...LIB_F0, len: LENGTHS.some(l => l[0] === v.f.len) ? v.f.len : '', int: v.f.int || '', tag: v.f.tag || '', ver: v.f.ver || '', shown: v.f.shown || '', much: v.f.much || '', toy: typeof v.f.toy === 'string' ? v.f.toy : '', dirs: Array.isArray(v.f.dirs) ? v.f.dirs : v.f.folder ? [v.f.folder] : [],
            kinds: Array.isArray(v.f.kinds) ? v.f.kinds : [], played: v.f.played || '', stars: LM_STARS.some(l => l[0] === v.f.stars) ? v.f.stars : '', hidden: !!v.f.hidden };   // (1.91.0: the stars were forgotten at every start)
        // (1.60.0) the old dropdown "Everything / With a funscript / steamyscripts / No script yet / Not played yet / Hidden"
        if (v.kind && !(v.f && Array.isArray(v.f.kinds))) ({ real: () => libF.kinds = ['real'], auto: () => libF.kinds = ['beat', 'pro', 'joi'], none: () => libF.kinds = ['none'], new: () => libF.played = 'new', hidden: () => libF.hidden = true })[v.kind]?.();
        if (v.tree === false) libTreeOn = false; else if (v.side === 'filters') libSide = 'filters';
        if (typeof v.src === 'string') libSrc = v.src;
    } catch (e) {}
    setRange($('#lib-size'), libSize);
    $('#grid').style.setProperty('--tile', libSize + 'px');
    $('#lib-src').addEventListener('input', () => { libSrc = $('#lib-src').value; saveLibView(); });
    $('#lib-size').oninput = () => { const was = ltCols(); libSize = +$('#lib-size').value; setRange($('#lib-size'), libSize);$('#grid').style.setProperty('--tile', libSize + 'px'); if (ltCols() !== was) ltRegroup(); saveLibView(); };
    const setView = v => { libView = v; $$('#lib-view button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('#lib-size').classList.toggle('hidden', v === 'list'); saveLibView(); };
    setView(libView);
    $$('#lib-view button').forEach(b => b.onclick = () => { setView(b.dataset.v); renderLibrary(); });
    bindLibSide();
    // (1.60.0) sort as one button with its menu; ⋯ holds Check scripts and Resync library; search offers matches; Ctrl + F jumps in
    $('#lib-sortbtn').onclick = () => { const p = $('#lib-sortmenu'); closePops(p); renderSortDir($('#lib-sort').value); p.classList.toggle('hidden'); };
    const qi = $('#lib-q');
    qi.addEventListener('input', () => { $('.libsearch').classList.toggle('has', !!qi.value); suggAt = -1; renderLibSugg(); });
    qi.addEventListener('focus', renderLibSugg);
    qi.addEventListener('blur', () => setTimeout(() => $('#lib-sugg').classList.add('hidden'), 120));
    qi.addEventListener('keydown', e => {
        const items = $$('#lib-sugg button'), open = !$('#lib-sugg').classList.contains('hidden');
        if (e.key === 'ArrowDown' && open) { e.preventDefault(); suggAt = Math.min(items.length - 1, suggAt + 1); items.forEach((b, i) => b.classList.toggle('sel', i === suggAt)); }
        else if (e.key === 'ArrowUp' && open) { e.preventDefault(); suggAt = Math.max(-1, suggAt - 1); items.forEach((b, i) => b.classList.toggle('sel', i === suggAt)); }
        else if (e.key === 'Enter') { e.preventDefault(); if (open && items[suggAt]) suggPick(items[suggAt]); else $('#lib-sugg').classList.add('hidden'); }
        else if (e.key === 'Escape' && open) { e.stopPropagation(); $('#lib-sugg').classList.add('hidden'); }
    });
    document.addEventListener('keydown', e => {
        if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f' && $('#v-lib').classList.contains('on') && !document.querySelector('.modal.on')) { e.preventDefault(); qi.focus(); qi.select(); }
    });
    $('#lib-random').onclick = $('#np-random').onclick = surpriseMe;
    ltFitBind();
    $('#set-cw').addEventListener('click', () => setTimeout(renderLibrary));
    bindPlaylist();
}
// Sort direction: each sort has a natural order (newest, A–Z, longest, most played, last played first); the button flips it
let libReverse = false;
const SORT_NAMES = { added: 'Recently added', name: 'Name', duration: 'Length', plays: 'Most played', last: 'Last played', intensity: 'Intensity', stars: 'How much you like it' };
const SORT_WORDS = { added: ['newest first', 'oldest first'], name: ['A → Z', 'Z → A'], duration: ['longest first', 'shortest first'],
                     plays: ['most first', 'least first'], last: ['latest first', 'longest ago first'], intensity: ['wildest first', 'calmest first'], stars: ['most stars first', 'fewest first'] };
/** (1.60.0) the sort button says what it does; its menu names each order in words, the one you're on turns round */
function renderSortDir(sort) {
    const w = SORT_WORDS[sort] ? sort : 'added';
    $('#lib-sort-t').textContent = `${SORT_NAMES[w]} · ${SORT_WORDS[w][libReverse ? 1 : 0]}`;
    const m = $('#lib-sortmenu'); if (!m) return;
    m.innerHTML = Object.keys(SORT_NAMES).map(k => `<button data-s="${k}" class="${k === w ? 'on' : ''}">${SORT_NAMES[k]}<span>${SORT_WORDS[k][k === w && libReverse ? 1 : 0]}${k === w ? ' ⇅' : ''}</span></button>`).join('');
    $$('#lib-sortmenu button').forEach(b => b.onclick = () => {
        if (b.dataset.s === w) libReverse = !libReverse; else { $('#lib-sort').value = b.dataset.s; libReverse = false; }
        m.classList.add('hidden'); saveSort(); renderLibrary();
    });
}
function libClearAll() { libF = { ...LIB_F0 }; $('#lib-q').value = ''; $('#lib-q-x').classList.add('hidden'); $('.libsearch').classList.remove('has'); saveLibView(); renderLibrary(); }
/** (1.139.0, research 12) the fourth look: a library folder that can't be reached right now (a drive that's off, the NAS asleep). Its videos are kept;
 *  the strip says so above the grid, Look again asks once more and syncs */
let libOff = [], libOffAt = 0;
function libOffCheck(now = false) {
    if (!now && Date.now() - libOffAt < 5000) return; libOffAt = Date.now();
    invoke('library_folders').then(l => { const off = (l || []).filter(f => f.exists === false).map(f => f.path); if (off.join('|') !== libOff.join('|')) { libOff = off; libOffPaint(); } }).catch(() => {});
}
function libOffPaint() {
    const b = $('#lib-off'); if (!b) return;
    b.classList.toggle('hidden', !libOff.length); if (!libOff.length) { b.innerHTML = ''; return; }
    const low = p => p.toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '') + '\\';
    const n = libOff.reduce((s, p) => s + lib.filter(r => (r.video_path || '').toLowerCase().startsWith(low(p))).length, 0);
    const name = libOff[0].split(/[\\/]/).filter(Boolean).pop() || libOff[0];
    b.innerHTML = `<b>${libOff.length > 1 ? `${libOff.length} folders are offline` : 'This folder is offline'}</b><span><span class="cz-f">${esc(name)}</span>${libOff.length > 1 ? ' and more' : ''} can’t be reached${n ? ` · ${n === 1 ? 'its video is' : `its ${n} videos are`} kept` : ''}</span><div class="row"><button class="s-btn" id="lib-off-go">Look again</button></div>`;
    $('#lib-off-go').onclick = () => { libOffCheck(true); resync(); };
}
function saveSort() { try { localStorage.setItem('st-libsort', JSON.stringify({ sort: $('#lib-sort').value, reverse: libReverse })); } catch (e) {} }
function renderLibraryRest(rows, empty) {
    empty.classList.toggle('hidden', rows.length > 0);
    // (1.139.0, research 12, the user's pick 1) the four looks: empty · still reading · nothing found · offline. Each says what's going on and offers one button
    empty.classList.add('look4');
    if (!rows.length) {
        empty.innerHTML = libF.dirs.length && libF.dirs.every(k => !libTree.members.get(k)?.size) ? `<b>This folder is empty</b><span>Drag videos onto it: from another folder here, or from Explorer.</span>`
            : lib.length ? `<b>Nothing matches</b><span>No video fits ${libAnyOn() ? 'these filters' : 'this search'}.</span><div class="row"><button class="s-btn" id="e-clear">Clear filters</button></div>`
            : !libLoaded ? `<b>Reading your library</b><span>Your videos show up here in a moment.</span>`
            : busy ? `<b>Still reading</b><span>Your videos show up here as they are found.</span>`
            : `<b>No videos yet</b><span>Add a folder and its videos show up here. steamytoy shows every video that has a funscript with the same name – and can make one for the others.</span>
               <div class="row"><button class="s-btn s-btn-primary" id="e-folder">${icon('i-plus')}Add a folder…</button></div>`;
        $('#e-folder') && ($('#e-folder').onclick = addFolder);
        $('#e-clear') && ($('#e-clear').onclick = libClearAll);
    }
    libOffCheck();
    // (1.28.0) an upscaled copy shares its original's tile and script: it isn't counted as a video of its own
    const upH = upPairs().hide, own = lib.filter(r => !upH.has(r.id)), autoN = own.filter(r => r.auto).length;
    const noneN = own.filter(r => !r.script_path).length;
    $('#lib-foot').innerHTML = `<span>${own.length} videos${upH.size ? ` (+ ${upH.size} upscaled)` : ''} · ${own.length - autoN - noneN} with a funscript, ${autoN} with one by steamytoy${noneN ? `, ${noneN} without a script` : ''}</span>
        <span>${S.library.folders.length === 1 ? `Folder: <span class="cz-f">${esc(S.library.folders[0])}</span>` : S.library.folders.length + ' folders'}</span>
        ${libSummary && libSummary.orphans ? `<span>${libSummary.orphans} scripts without a video → Settings · Library</span>` : ''}`;
    $('#lib-synced').textContent = busy ? 'syncing…' : S.library.last_sync ? `synced ${ago(S.library.last_sync)}` : '';
}

// thumbnails for folder videos: grab a frame in the background, one at a time
let thumbBusy = false;
// (0.28.21: saved by the video's key – the library can be loaded again while this runs, e.g. a rescan, and a row id can
// belong to another video then; it went round until none is missing, so the rows of a new load get theirs too)
const thumbNo = new Set();
async function queueThumbs() {
    if (thumbBusy || !T) return;
    thumbBusy = true;
    const tried = new Set();
    for (let r; (r = lib.find(x => !x.thumb_path && !tried.has(x.key) && !thumbNo.has(x.key))); ) {
        tried.add(r.key);
        npNow = r.key; npPaint(r.key);   // (1.194.0: its tile says so)
        const got = await makeThumb(r); npNow = '';
        if (got === true) npWhy.delete(r.key); else if (!npWhy.has(r.key)) await npAsk(r, got === 'bad');   // (…and why there's none)
        npPaint(r.key);   // (each picture shows at once, not when all of them are done)
        // (bug hunt F86) a video that gives no picture isn't tried again at every library load (up to 8 s each); the next start tries once more
        if (!lib.find(x => x.key === r.key)?.thumb_path) thumbNo.add(r.key);
    }
    // (1.27.1) a picture but no length: a resync can write the row again after its picture was made (seen with a funscript next to a
    // new video), and then the length was never read. Only the file's head is read for it, no new picture
    // (1.92.1: also a video whose picture can't be shown, e.g. MPEG-4 Part 2: it never gets a picture, so it never got its length here)
    for (let r; (r = lib.find(x => !x.duration && x.video_path && !tried.has(x.key + '#len') && !npOff(npWhy.get(x.key)?.state))); ) {
        tried.add(r.key + '#len');
        const d = await new Promise(res => { const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; const end = x => { clearTimeout(to); v.removeAttribute('src'); v.load(); res(x); }; const to = setTimeout(() => end(0), 6000); v.onloadedmetadata = () => end(v.duration); v.onerror = () => end(0); v.src = fileSrc(r.video_path); });
        if (isFinite(d) && d > 0) { lib.filter(x => x.key === r.key).forEach(x => x.duration = d); invoke('set_duration', { key: r.key, secs: d }).catch(() => {}); }
    }
    thumbBusy = false;
    if (tried.size) renderLibrary();   // (1.180.0: only when there was something to make)
    remakeThumbs();
}
let thumbRemake = false;
const thumbTried = new Set();
/** its own loop, so a new video's first picture never waits for it */
async function remakeThumbs() {
    if (thumbRemake || !T) return;
    thumbRemake = true;
    // 1.76.2 (the user: "The thumbnails are blurry and do not fit the frame"): the old pictures were 384 x 216 with black bars in
    // them. They're made again one by one, home's first, only while no video plays and no script is made; until then the old one shows
    for (let r; (r = thumbOld(thumbTried)); ) {
        while (thumbBusy || !video().paused || (typeof auFlow !== 'undefined' && auFlow)) await new Promise(x => setTimeout(x, 2000));
        thumbTried.add(r.key);
        await makeThumb(r);
        await new Promise(x => setTimeout(x, 120));
    }
    thumbRemake = false;
}
const THUMB_OLD = /[\\/]thumbs[\\/][0-9a-f]{16}-\d+\.jpg$/i;
function thumbOld(tried) {
    const l = lib.filter(x => THUMB_OLD.test(x.thumb_path || '') && !tried.has(x.key));
    if (!l.length) return null;
    const home = new Set($$('#v-home [data-hm-v]').map(e => +e.dataset.hmV)), rank = r => (home.has(r.id) ? 1e12 : 0) + (r.fav ? 1e11 : 0) + (r.last_played || 0);
    return l.reduce((a, b) => rank(b) > rank(a) ? b : a);
}
/** a video's picture, made and saved; pictures of it on screen change to the new file (the old one is gone). true = made · false = none came · 'bad' = it can't be opened */
async function makeThumb(r) {
    try {
        const data = await grabFrame(r.video_path, r); if (!data) return false;
        const old = r.thumb_path, p = await invoke('save_thumb', { key: r.key, data });
        lib.filter(x => x.key === r.key).forEach(x => x.thumb_path = p);
        if (old) { const a = fileSrc(old), b = fileSrc(p); $$('img').forEach(i => { if (i.getAttribute('src') === a) i.src = b; }); if (typeof hmThumbNew === 'function') hmThumbNew(r); }
        return true;
    } catch (e) { return e?.bad ? 'bad' : false; /* unreadable video: keep what's there */ }
}
/** 1.187.0 (TODO 245) the frame `v` stands on → { lum, url }, made in a worker (shared/thumbwork.js). Before, the window itself read every point and packed the
 *  picture, and stood still up to 200 ms for each clip on a slow PC. A worker that can't start or doesn't answer: the window does it as before */
const picAside = asideOf('shared/thumbwork.js', 6000);
async function framePic(v, w, h) {
    try { const bmp = await createImageBitmap(v), x = await picAside({ bmp, w, h }, [bmp]); if (x) return x; } catch (_) {}
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.drawImage(v, 0, 0, w, h);
    let lum = 255;
    try { const d = g.getImageData(0, 0, w, h).data; let s = 0; for (let i = 0; i < d.length; i += 64) s += d[i] + d[i + 1] + d[i + 2]; lum = s / 3 / (d.length / 64); } catch (_) {}
    return { lum, url: c.toDataURL('image/jpeg', .84) };
}
/** one frame in the video's own shape, its long side at most `max` (never larger than the video) */
function grabFrame(path, row, max = 960) {
    return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = fileSrc(path);   // crossOrigin: so the frame can be read (the asset server allows it)
        const done = (x) => { v.removeAttribute('src'); v.load(); resolve(x); };
        const to = setTimeout(() => done(best?.url || null), 8000);
        v.onloadedmetadata = () => {
            if (!row.duration && isFinite(v.duration)) { row.duration = v.duration; lib.filter(x => x.key === row.key).forEach(x => x.duration = v.duration); invoke('set_duration', { key: row.key, secs: v.duration }).catch(() => {}); }   // (1.92.1: also on the rows of a library that was loaded again meanwhile)
            v.currentTime = spot(0);
        };
        // a dark frame (a fade, a black scene) makes a black tile: then a later spot – the brightest one if all are dark
        const hot = hotAt(row), spot = k => !k && hot != null ? (v.duration || 5) * hot : Math.min((v.duration || 5) * [.2, .45, .7][k], k ? 1e9 : 30);   // (1.138.0: the hottest moment first)
        let k = 0, best = null;
        v.onseeked = async () => {
            if (!v.videoWidth) { clearTimeout(to); done(null); return; }
            const r = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight)), w = Math.max(1, Math.round(v.videoWidth * r)), h = Math.max(1, Math.round(v.videoHeight * r));
            let x; try { x = await framePic(v, w, h); } catch (e) { clearTimeout(to); reject(e); return; }
            if (!best || x.lum > best.lum) best = x;
            const lum = x.lum;
            if (lum < 24 && k < 2 && v.duration > 2) { k++; v.currentTime = spot(k); return; }
            clearTimeout(to); done(best.url);
        };
        v.onerror = () => { clearTimeout(to); reject(Object.assign(new Error('cannot read video'), { bad: v.error?.code >= 3 })); };   // (bad = the file itself, not a slow or missing drive)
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
        lib.filter(r => r.key === key).forEach(r => { r.fav = on; r.stars = on ? (r.stars || 3) : 0; });
        if (cur?.info?.key === key) { cur.fav = on; $('#np-fav').classList.toggle('on', on); }
        libResortAt = performance.now();
        renderLibrary();
    } catch (e) { fail(e); }
}

// (1.138.0, research 3·2, the user's pick 1 "Run through it"): moving across a tile's picture runs through the clip: a white line and
// the time where the mouse is; leaving brings the picture back. The preview below starts at the hottest moment
// (1.165.0, TODO 199: once per picture, not once per mouse report, and only one jump in the video at a time)
let hsAsk = null;
function hsMove(e) { if (!hsAsk) requestAnimationFrame(() => { const q = hsAsk; hsAsk = null; if (q.target.isConnected) hsRun(q); }); hsAsk = { target: e.target, clientX: e.clientX }; }
function hsRun(e) {
    const th = e.target.closest?.('#grid:not(.list) .tile .thumb'); if (!th || !th.matches(':hover') || document.body.classList.contains('lib-drag') || e.target.closest('.more, .go, .fav, .later, .mks, .up4k')) return;
    const r = th.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1), row = lib.find(q => q.id === +th.closest('.tile').dataset.id); if (!row?.duration) return;
    let pos = th.querySelector('.hs-pos'), tm = th.querySelector('.hs-t');
    if (!pos) { pos = document.createElement('i'); pos.className = 'hs-pos'; tm = document.createElement('span'); tm.className = 'hs-t'; th.append(pos, tm); }
    th.classList.add('hs-on'); th.dataset.hs = x;
    pos.style.left = x * 100 + '%'; tm.textContent = fmt(x * row.duration); tm.style.left = clamp(x * 100, 12, 88) + '%';
    hsSeek(th);
}
function hsSeek(th) {
    const v = th.querySelector('video'), x = +th.dataset.hs; if (!v || !isFinite(x) || !v.duration) return;
    if (!v.paused) v.pause();
    if (v.seeking) { v.onseeked = () => { v.onseeked = null; if (th.classList.contains('hs-on')) hsSeek(th); }; return; }
    if (Math.abs(v.currentTime - x * v.duration) > .4) v.currentTime = x * v.duration;
    v.style.opacity = '1';
}
document.addEventListener('mousemove', hsMove);
/** (1.138.0, research B4) the clip that plays: a white "playing" label and its name in bold */
function libNowPaint() {
    if (!$('#v-lib').classList.contains('on')) return;
    const k = cur?.info?.key || '', word = video().paused ? 'paused' : 'playing', ids = new Set(k ? lib.filter(q => q.key === k).map(q => q.id) : []), g = $('#grid');   // (the clip that's open: the library pauses it, so it says so)
    // (1.183.2, TODO 231: before it went through all of them, 1,000 tiles every 0.7 s)
    for (const t of new Set([...g.querySelectorAll('.tile.now'), ...[...ids].flatMap(i => [...g.querySelectorAll(`.tile[data-id="${i}"]`)])])) {
        const now = ids.has(+t.dataset.id), l = t.querySelector('.thumb > .now-l');
        if (now !== t.classList.contains('now')) t.classList.toggle('now', now);
        if (!now) { l?.remove(); continue; }
        if (l?.dataset.w === word) continue;
        l?.remove(); t.querySelector('.thumb')?.insertAdjacentHTML('beforeend', `<span class="now-l" data-w="${word}">${word === 'playing' ? icon('i-play') : ''}${word}</span>`);
    }
}
setInterval(libNowPaint, 700);
// (1.165.0, TODO 199) a picture that fills its tile needs no soft copy behind it: half the pictures to draw while scrolling
document.addEventListener('load', e => { const i = e.target; if (i.matches?.('#grid img.th') && Math.abs(i.naturalWidth / i.naturalHeight - 16 / 9) < .03) i.previousElementSibling?.classList.add('full'); }, true);
// hover preview: the video plays muted inside the tile and jumps ahead every 2.5 s
let prevT = null, prevJump = null;
function startPreview(tile) {
    clearTimeout(prevT);
    prevT = setTimeout(() => {
        const row = lib.find(r => r.id === +tile.dataset.id);
        if (!row || !T || !tile.matches(':hover') || npOff(npWhy.get(row.key)?.state)) return;
        const th = tile.querySelector('.thumb');
        const v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = fileSrc(row.video_path);
        // (1.0.5: it used to jump to 15 / 35 / 55 / 75 % every 2.5 s – user: "jumping around when i hover over it")
        v.loop = true; v.style.opacity = '0';
        v.onloadedmetadata = () => { v.currentTime = (v.duration || 0) * (hotAt(row) ?? .25); if (!th.classList.contains('hs-on')) v.play().catch(() => {}); else hsSeek(th); };   // (1.138.0: from the hottest moment)
        v.addEventListener('playing', () => { v.style.opacity = '1'; }, { once: true });
        clearInterval(prevJump);
        th.appendChild(v);
    }, 350);
}
function stopPreview(tile) {
    clearTimeout(prevT); clearInterval(prevJump);
    const th = tile.querySelector('.thumb'); th?.classList.remove('hs-on'); th?.querySelectorAll('.hs-pos, .hs-t').forEach(x => x.remove());
    tile.querySelectorAll('.thumb video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); });
}
async function onDropped(paths) {
    if (!paths?.length) return;
    if (await libDropped(paths)) return;   // (1.5.0: onto a folder, a folder itself, the queue)
    const p = paths[0];
    if (/\.steamystyle$/i.test(p)) { importStyle(p); return; }
    if (/\.(funscript|steamyscript)$/i.test(p)) {
        if (!cur) { toast('Open a video first, then drop its script onto the player.'); return; }
        try {
            const c = cur, o = await invoke('attach_script', { path: p, key: cur.info.key });
            if (cur !== c) return;   // (bug hunt F13: another video was opened meanwhile – the script is not its script)
            cur.script = o.script; cur.settings = o.settings; cur.error = o.error; cur.info.script_source = 'dropped';
            renderScriptInfo(); renderFine(); sync();
            toast(o.error || 'Funscript loaded for this video');
        } catch (e) { fail(e); }
        return;
    }
    if (!isVideo(p)) { toast('steamytoy plays mp4, m4v, webm and mov videos.'); return; }
    openVideo({ path: p });
}
// 1.71.0 T2: the tile's original · 4k switch – a click flips it for that clip (remembered), and never opens the clip
for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick']) document.addEventListener(ev, e => {
    const b = e.target.closest?.('.tile .up4k [data-up]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    if (ev !== 'click') return;
    const t = b.closest('.tile'), id = +t.dataset.id, sharp = b.dataset.up === '4k';
    upKeep(id, sharp);
    const m = b.closest('.up4k'); m.classList.toggle('off', !sharp); m.querySelectorAll('[data-up]').forEach(x => x.classList.toggle('on', x === b));
    toast(sharp ? 'This clip opens in 4k.' : 'This clip opens as its original.');
}, true);

// ---- 1.184.1 (the review's last one, the user: "Yes, fold it") the library's bar in a small window: what has no room moves into ⋯, from the bar's end
// on. The controls themselves move (their clicks, states and words go with them) and come back to their place. Make steamyscripts always stays
const LT_FOLD = [['look', ['#lib-size', '#lib-view']], ['random', ['#lib-random']], ['check', ['#lib-check']], ['resync', ['#lib-resync']]];
const ltHome = new Map();   // control → the mark that keeps its place in the bar
function ltFit() {
    const bar = $('#v-lib .libtools'), dots = $('#lib-dots'), menu = $('#lib-dotmenu'); if (!bar?.clientWidth || !menu) return;
    if (!menu.classList.contains('hidden')) { if (bar.clientWidth === ltFit.w) return; menu.classList.add('hidden'); }   // (open: nothing jumps under the mouse)
    ltFit.w = bar.clientWidth;
    for (const [el, at] of ltHome) if (el.parentNode !== at.parentNode) at.after(el);
    dots.classList.add('hidden'); bar.classList.remove('lt-tight');
    for (const [slot, sel] of LT_FOLD) {
        if (bar.scrollWidth <= bar.clientWidth + 1) break;
        dots.classList.remove('hidden'); menu.querySelector(`[data-in="${slot}"]`).append(...sel.map(x => $(x)));
    }
    if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add('lt-tight');   // (the smallest window at 150 %: the search and the sort word get shorter)
}
function ltFitBind() {
    const bar = $('#v-lib .libtools'), menu = $('#lib-dotmenu'), ro = new ResizeObserver(ltFit);
    for (const [, sel] of LT_FOLD) for (const x of sel) { const el = $(x), at = document.createComment(x); el.before(at); ltHome.set(el, at); }
    $('#lib-dotb').onclick = () => { closePops(menu); menu.classList.toggle('hidden'); };
    menu.addEventListener('click', e => { if (e.target.closest('button') && !e.target.closest('#lib-view')) menu.classList.add('hidden'); });
    for (const el of [bar, ...bar.querySelectorAll('.s-btn')]) ro.observe(el);   // (a longer word or a number on a button needs room too)
}
