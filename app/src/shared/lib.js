// steamylib works like the Windows Explorer (1.5.0, user: "We need lib to be like a windows explorer in terms of dragging
// things, selecting them, and using the left sidebar", then: "we have to do that now even. because i cant select folders in
// the left or add more folders"). Loaded before app.js and uses its helpers ($, invoke, lib, S …) once the window runs.
//
//   1 the folder list     2 selecting videos     3 dragging     4 menus     5 what moves files (files.rs does it)
'use strict';

// ------------------------------------------------------------------ 1 the folder list
// your folders with all their subfolders, also empty ones (another program's library among them: shown, but read only and empty)
let libDirs = [];
let libTree = { roots: [], members: new Map(), nodes: new Map() };   // members: node key → Set of video ids (itself and below)
let treeClosed = new Set((() => { try { return JSON.parse(localStorage.getItem('st-libtree-closed') || '[]'); } catch (_) { return []; } })());
let treeEdit = null;    // { key, make } – a folder's name is being typed (make = a new one inside it)
let treeHtml = '', treeAt = '';   // what's drawn · the folder the arrow keys stand on
const normP = p => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
/** 1.90.0 – the same video in two folders is one clip (twins.rs): the clip itself and its other files */
const placesOf = r => r ? [r, ...(r.also || [])] : [];
const libById = id => lib.find(r => r.id === id) || lib.find(r => r.also?.some(p => p.id === id));
const libByKey = key => lib.find(r => r.key === key) || lib.find(r => r.also?.some(p => p.key === key));
const libByPath = path => { const n = normP(path); return n ? lib.find(r => placesOf(r).some(p => normP(p.video_path) === n)) : undefined; };
const dirOfP = p => normP(p).slice(0, normP(p).lastIndexOf('\\'));
/** where one of its files lies, in short: "Videos › Beach" */
function placeWord(p) {
    const n = normP(p.video_path), f = (S.library.folders || []).find(f => n.startsWith(normP(f) + '\\'));
    const d = p.video_path.replace(/\//g, '\\').split('\\').slice(0, -1);
    return f ? [lastPart(f), ...d.slice(normP(f).split('\\').length)].join(' › ') : d.join('\\');
}
/** the file that's meant when a clip is moved or dragged: the one in the folder that's open, else the one that stands for it */
function placeHere(r) {
    if (!r.also?.length) return r;
    const at = libF.dirs.map(k => libTree.nodes.get(k)).filter(Boolean), folder = placesOf(r).filter(p => p.source === 'folder');
    return folder.find(p => at.some(n => n.path && !n.other && normP(p.video_path).startsWith(normP(n.path) + '\\'))) || folder[0] || r;
}
const lastPart = p => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const dirWord = n => czHas('folders') ? 'the folder' : `“${n}”`;
const saveClosed = () => { try { localStorage.setItem('st-libtree-closed', JSON.stringify([...treeClosed])); } catch (_) {} };
async function loadLibDirs() {
    try { libDirs = await invoke('library_dirs') || []; renderLibrary(); } catch (e) { console.warn(e); }
}
function buildLibTree() {
    const members = new Map(), nodes = new Map();
    const add = (k, id) => { let s = members.get(k); if (!s) members.set(k, s = new Set()); s.add(id); };
    const node = (n, up) => { n.children = []; n.up = up || null; nodes.set(n.key, n); return n; };
    const roots = [];
    const vis = lib.filter(r => !r.hidden || libF.hidden);
    for (const root of S.library.folders || []) {
        const nr = normP(root), info = libDirs.find(d => normP(d.root) === nr);
        const top = node({ key: 'r:' + nr, name: lastPart(root), other: !!info?.other, root: true, path: root, gone: info?.there === false });
        roots.push(top);
        // (1.90.0: a clip with two files is in both folders)
        const inRoot = vis.flatMap(r => placesOf(r).filter(p => normP(p.video_path).startsWith(nr + '\\')).map(p => ({ id: r.id, video_path: p.video_path })));
        inRoot.forEach(r => add(top.key, r.id));
        {
            // normal folders: the ones on the disk, and where the videos are
            const base = root.replace(/[\\/]+$/, '');
            const at = parts => {
                let rel = '', into = top;
                for (const part of parts) {
                    rel = rel ? rel + '\\' + part : part;
                    const k = `d:${nr}|${rel.toLowerCase()}`;
                    let n = nodes.get(k);
                    if (!n) { n = node({ key: k, name: part, path: base + '\\' + rel }, into); into.children.push(n); }
                    into = n;
                }
                return into;
            };
            (info?.dirs || []).forEach(d => at(d.split('\\')));
            for (const r of inRoot) for (let n = at(r.video_path.replace(/\//g, '\\').slice(base.length + 1).split('\\').slice(0, -1)); n && !n.root; n = n.up) add(n.key, r.id);
            const sortRec = ns => { ns.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); ns.forEach(n => sortRec(n.children)); };
            sortRec(top.children);
            // (1.118.0, TODO 135, the user: "how can we make steamytoy read this structure without destroying it for a user that only
            // has a normal folder structure?") a folder list file in the folder: its folders first, as it has them (names, colours,
            // nesting; a clip in two folders is in both), the videos it names that lie right in this folder; read only
            const L = info?.list;
            if (L?.folders?.length) {
                const lk = id => `l:${nr}|${id}`, byId = new Map(L.folders.map(f => [f.id, f])), made = [];
                for (const f of L.folders) {
                    const up = f.parent && byId.has(f.parent) ? nodes.get(lk(f.parent)) : null;
                    const n = node({ key: lk(f.id), name: f.name, color: /^#[0-9a-f]{3,8}$/i.test(f.color || '') ? f.color : '', listed: true }, up || top);
                    (up ? up.children : made).push(n);
                }
                const clips = new Map(Object.entries(L.clips || {}).map(([k, v]) => [k.toLowerCase(), v]));
                let loose = false;
                for (const r of inRoot) {
                    const rest = r.video_path.replace(/\//g, '\\').slice(base.length + 1); if (rest.includes('\\')) continue;   // (only the videos right in this folder)
                    const ids = (clips.get(rest.toLowerCase())?.folders || []).filter(id => byId.has(id));
                    if (!ids.length) { loose = true; add(lk('-'), r.id); continue; }
                    for (let id of ids) { const went = new Set(); while (id && !went.has(id)) { went.add(id); add(lk(id), r.id); id = byId.get(id)?.parent || ''; if (!byId.has(id)) break; } }   // (bug hunt F44: `went` – folders whose parents point at each other froze the window here)
                }
                if (loose) made.push(node({ key: lk('-'), name: 'In no folder', loose: true, listed: true }, top));
                top.children = [...made, ...top.children];
            }
        }
    }
    libTree = { roots, members, nodes };
    if (libLoaded && libF.dirs.some(k => !nodes.has(k))) libF.dirs = libF.dirs.filter(k => nodes.has(k));
}
function renderLibTree() {
    const el = $('#lib-tree');
    $('#v-lib').classList.toggle('notree', !libTreeOn);
    $('#lib-treebtn').classList.toggle('on', libTreeOn && libSide === 'folders');
    if (!libTreeOn) return;
    if (treeEdit && $('#tree-in')) return;   // a name is being typed
    const all = lib.filter(r => !r.hidden || libF.hidden).length;
    const input = v => `<input class="s-input" id="tree-in" value="${esc(v)}" maxlength="150" spellcheck="false">`;
    const row = (n, depth) => {
        const cnt = libTree.members.get(n.key)?.size || 0, make = treeEdit?.make && treeEdit.key === n.key, kids = n.children.length || make, open = kids && (make || !treeClosed.has(n.key));
        const name = treeEdit && !treeEdit.make && treeEdit.key === n.key;
        return `<li><div class="tn${libF.dirs.includes(n.key) ? ' on' : ''}${n.loose ? ' loose' : ''}${n.gone ? ' gone' : ''}${cnt ? '' : ' none'}" role="treeitem" aria-selected="${libF.dirs.includes(n.key)}" data-k="${esc(n.key)}" style="--d:${depth}">
            <span class="car${kids ? (open ? ' open' : '') : ' none'}" data-t="1"></span>
            ${n.color ? `<span class="lt-c" style="--c:${n.color}">${icon('i-folder')}</span>` : icon('i-folder')}
            ${name ? input(n.name) : `<span class="nm"${n.gone ? ` data-tip="steamytoy can’t find this folder right now. Is its drive connected?"` : ''}>${esc(n.name)}</span>`}
            <span class="ct">${cnt || ''}</span><span class="tm" data-m="1" role="button" aria-label="More">${icon('i-more')}</span></div>
            ${open ? `<ul>${make ? `<li><div class="tn" style="--d:${depth + 1}"><span class="car none"></span>${icon('i-folder')}${input('New folder')}</div></li>` : ''}${n.children.map(c => row(c, depth + 1)).join('')}</ul>` : ''}</li>`;
    };
    const html = `<div class="lt-list"><div class="tn all${!libF.dirs.length ? ' on' : ''}" role="treeitem" data-k="" style="--d:0"><span class="car none"></span><span class="nm">All videos</span><span class="ct">${all}</span></div>
        <ul>${libTree.roots.map(n => row(n, 0)).join('')}</ul>
        ${libTree.roots.length ? '' : '<div class="hint">No folders yet. Add one with your videos, or drag it here from Explorer.</div>'}</div>
        <button class="lt-add" id="lt-add">${icon('i-plus')}Add a folder…</button>`;
    if (html !== treeHtml || !el.firstChild) {   // only when something changed: a click must not lose the row under it
        const top = $('.lt-list', el)?.scrollTop || 0;
        el.innerHTML = treeHtml = html;
        $('.lt-list', el).scrollTop = top;
    }
    const inp = $('#tree-in');
    if (inp && document.activeElement !== inp) {
        inp.focus(); inp.select(); inp.scrollIntoView({ block: 'nearest' });
        let done = false;
        const end = (ok, keys) => { if (done) return; done = true; const v = inp.value.trim(), e = treeEdit; treeEdit = null; treeHtml = ''; inp.remove(); renderLibTree(); if (keys) el.focus({ preventScroll: true }); if (ok && v) treeNamed(e, v); };
        inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') end(true, true); if (e.key === 'Escape') end(false, true); };
        inp.onblur = () => end(true);
        inp.onpointerdown = e => e.stopPropagation();
    }
}
const $q = (sel, el) => el.querySelector(sel);
function treePick(key, add) {
    if (add && key) libF.dirs = libF.dirs.includes(key) ? libF.dirs.filter(k => k !== key) : [...libF.dirs, key];
    else libF.dirs = key ? [key] : [];
    treeAt = key; libSel.clear();
    saveLibView(); renderLibrary(); $('#f-lib').scrollTop = 0;
}
function treeToggle(key, open = treeClosed.has(key)) { if (open) treeClosed.delete(key); else treeClosed.add(key); saveClosed(); renderLibTree(); }
/** the name was typed: a new folder, or a new name */
async function treeNamed(e, name) {
    const n = libTree.nodes.get(e.key); if (!n) return;
    if (e.make) {
        try {
            const p = await invoke('library_new_dir', { parent: n.path, name });
            treeClosed.delete(n.key); saveClosed(); await loadLibDirs();
            const k = treeKeyOf(p); if (k) treePick(k);
            libSay(`${dirWord(lastPart(p))} is there. Drag videos onto it.`, true);
        } catch (x) { fail(x); }
    } else if (name !== n.name) {
        await libFileOp(() => invoke('library_rename_dir', { path: n.path, name }), p => normP(p).startsWith(normP(n.path) + '\\'), () => `It's called ${dirWord(name)} now`);
    }
}
function treeKeyOf(path) { const p = normP(path); for (const n of libTree.nodes.values()) if (n.path && !n.other && normP(n.path) === p) return n.key; return ''; }
function treeRename(n) { if (!n?.path || n.other || n.root) return; treeEdit = { key: n.key }; treeHtml = ''; renderLibTree(); }
function treeNew(n) { if (!n?.path || n.other) return; treeEdit = { key: n.key, make: true }; treeHtml = ''; renderLibTree(); }
async function treeRemove(n) {
    if (!n?.path || n.other || n.root) return;
    try { await invoke('library_remove_dir', { path: n.path }); if (libF.dirs.includes(n.key)) libF.dirs = n.up ? [n.up.key] : []; await loadLibDirs(); toast(`${dirWord(n.name)} is gone. It was empty.`); } catch (e) { fail(e); }
}
/** one of steamylib's own folders out of the list (the files stay) */
function treeTakeOut(n) {
    const f = S.library.folders.find(x => normP(x) === normP(n.path)); if (!f) return;
    S.library.folders = S.library.folders.filter(x => x !== f);
    S.library.all_video_folders = (S.library.all_video_folders || []).filter(x => x !== f);
    save(); renderSettings(); renderLibrary(); setTimeout(() => resync(true), 300);
    toast(`${dirWord(n.name)} is out of the library. The files stay where they are.`, 5000);
}
function treeMenu(n, x, y) {
    if (!n) { libMenu([['i-plus', 'Add a folder…', addFolder]], x, y); return; }
    const all = n.root && !n.other && (S.library.all_video_folders || []).some(f => normP(f) === normP(n.path));
    libMenu([
        n.path && !n.other && !n.gone && ['i-plus', 'New folder in here…', () => treeNew(n)],
        n.path && !n.other && !n.root && ['i-tag', 'Rename…', () => treeRename(n), 'F2'],
        n.path && !n.gone && ['i-folder', 'Show in Explorer', () => invoke('library_reveal', { path: n.path }).catch(fail)],
        n.path && !n.other && !n.root && !(libTree.members.get(n.key)?.size) && ['i-trash', 'Remove (only when it’s empty)', () => treeRemove(n)],
        n.root && '-',
        n.root && !n.other && [all ? 'i-eyeoff' : 'i-eye', all ? 'Only show videos with a script' : 'Show all its videos', () => {
            const l = S.library.all_video_folders || [], f = S.library.folders.find(x => normP(x) === normP(n.path));
            S.library.all_video_folders = all ? l.filter(x => normP(x) !== normP(n.path)) : [...l, f]; save(); renderSettings(); setTimeout(() => resync(true), 300);
        }],
        n.root && ['i-plus', 'Add another folder…', addFolder],
        n.root && ['i-x', 'Take it out of the library', () => treeTakeOut(n), 'files stay'],
    ], x, y);
}
async function addFolder() {
    const v = await askPop({ title: 'Which folder?', cards: [['video', 'Show me the videos', 'You see the videos while you look for the folder. Click any of them.', 'Adds the whole folder'], ['dir', 'Pick the folder', 'Windows shows only folders, no videos.', 'For a folder with folders in it']] });
    if (!v) return;
    const f = await invoke(v === 'video' ? 'pick_folder_by_video' : 'pick_folder').catch(() => null);   // (bug hunt U7: the picker closed without a pick)
    if (f) addFolders([f]);
}
function addFolders(list) {
    const fresh = [], here = [];
    for (const f of list) {
        // inside a folder steamylib shows completely: it's there already
        const r = S.library.folders.find(x => normP(f) === normP(x) || (normP(f).startsWith(normP(x) + '\\') && (S.library.all_video_folders || []).includes(x)));
        if (r) { here.push(f); continue; }
        S.library.folders.push(f); fresh.push(f);
        // every video it finds, scripted or not – the marks on the tiles tell them apart
        S.library.all_video_folders = [...(S.library.all_video_folders || []), f];
    }
    if (!fresh.length) { const k = here.length && treeKeyOf(here[0]); if (k) treePick(k); toast(here.length ? `${dirWord(lastPart(here[0]))} is in the library already` : 'Nothing to add'); return; }
    save(); renderSettings();
    libF.dirs = []; renderLibrary();
    toast(fresh.length === 1 ? `${dirWord(lastPart(fresh[0]))} is in the library. Its videos show up as they're found.` : `${fresh.length} folders added. Their videos show up as they're found.`, 5000);
    setTimeout(() => resync(true), 300);
}
/** arrow keys in the folder list */
function treeKeyDown(e) {
    const rows = $$('#lib-tree .tn[data-k]'), i = Math.max(0, rows.findIndex(t => t.dataset.k === treeAt)), n = libTree.nodes.get(treeAt);
    const go = j => { const t = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (t) { treePick(t.dataset.k); $$('#lib-tree .tn[data-k]').find(x => x.dataset.k === treeAt)?.scrollIntoView({ block: 'nearest' }); } };
    switch (e.key) {
        case 'ArrowDown': go(i + 1); break;
        case 'ArrowUp': go(i - 1); break;
        case 'Home': go(0); break;
        case 'End': go(rows.length - 1); break;
        case 'ArrowRight': if (n?.children.length) { if (treeClosed.has(n.key)) treeToggle(n.key, true); else go(i + 1); } break;
        case 'ArrowLeft': if (n?.children.length && !treeClosed.has(n.key)) treeToggle(n.key, false); else if (n) treePick(n.up?.key || ''); break;
        case 'F2': treeRename(n); break;
        case 'Delete': treeRemove(n); break;
        default: return false;
    }
    e.preventDefault(); return true;
}
function bindLibTree() {
    const el = $('#lib-tree');
    const nodeOf = e => { const t = e.target.closest?.('.tn[data-k]'); return t ? libTree.nodes.get(t.dataset.k) || null : undefined; };
    el.addEventListener('pointerdown', e => { const n = nodeOf(e); if (n && !e.target.dataset.t && !e.target.closest('.tm')) libDragBegin(e, { dir: n }); });
    el.addEventListener('click', e => {
        if (e.target.closest('#lt-add')) { addFolder(); return; }
        if (performance.now() - libDragEnd < 300 || e.target.closest('#tree-in')) return;
        const n = nodeOf(e); if (n === undefined) return;
        el.focus({ preventScroll: true });
        if (n && e.target.dataset.t && n.children.length) { treeToggle(n.key); return; }
        if (n && e.target.closest('.tm')) { const b = e.target.closest('.tm').getBoundingClientRect(); treeMenu(n, b.left, b.bottom + 2); return; }
        treePick(n?.key || '', e.ctrlKey);
    });
    el.addEventListener('dblclick', e => { const n = nodeOf(e); if (n?.children.length && !e.target.dataset.t && !e.target.closest('.tm, #tree-in')) treeToggle(n.key); });
    el.addEventListener('contextmenu', e => { if (e.target.closest('#tree-in')) return; e.preventDefault(); treeMenu(nodeOf(e) || null, e.clientX, e.clientY); });
    // its width: drag the edge, double-click puts it back
    const grip = $('#lib-grip'), width = w => $('#v-lib').style.setProperty('--tree', w + 'px');
    const kept = +localStorage.getItem('st-libtree-w'); if (kept >= 170) width(Math.min(kept, 560));
    grip.addEventListener('pointerdown', e => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('on');
        const x0 = e.clientX, w0 = $('#lib-side').offsetWidth; let w = w0;
        grip.onpointermove = ev => width(w = Math.round(clamp(w0 + ev.clientX - x0, 170, 560)));
        grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; grip.classList.remove('on'); if (w !== w0) localStorage.setItem('st-libtree-w', w); };
    });
    grip.addEventListener('dblclick', () => { localStorage.removeItem('st-libtree-w'); $('#v-lib').style.removeProperty('--tree'); });
}

// ------------------------------------------------------------------ 2 selecting videos
let libSel = new Set(), libAnchor = null, libFocus = null;   // row ids
const tileId = t => +t.dataset.id;
const libTiles = () => $$('#grid .tile');
/** the selected videos, in the order steamylib shows them */
function libSelRows() { const m = new Map(lib.map(r => [r.id, r])); const ids = [...new Set(libTiles().map(tileId))]; return ids.filter(id => libSel.has(id)).map(id => m.get(id)).filter(Boolean); }
const oneClick = () => !!S?.library?.one_click;
function libSelect(ids, how) {
    if (how === 'toggle') ids.forEach(id => libSel.has(id) ? libSel.delete(id) : libSel.add(id));
    else { if (how !== 'add') libSel.clear(); ids.forEach(id => libSel.add(id)); }
    libSelPaint();
}
function libRange(to, add) {
    const ids = [...new Set(libTiles().map(tileId))], a = Math.max(0, ids.indexOf(libAnchor ?? to)), b = ids.indexOf(to);
    if (b >= 0) libSelect(ids.slice(Math.min(a, b), Math.max(a, b) + 1), add ? 'add' : '');
}
function libSelPaint() {
    // (1.187.0: only the ones that are picked now or were: most of the time none, and it went through every clip)
    const g = $('#grid'); for (const t of new Set([...g.getElementsByClassName('sel'), ...(libSel.size ? libTiles().filter(t => libSel.has(tileId(t))) : [])])) { const on = libSel.has(tileId(t)); if (t.classList.contains('sel') !== on) { t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); }
        const ck = t.querySelector('.thumb > .sel-ck'); if (on && !ck) t.querySelector('.thumb')?.insertAdjacentHTML('beforeend', '<i class="sel-ck">✓</i>'); else if (!on && ck) ck.remove(); }
    const rows = libSel.size ? libSelRows() : [], bar = $('#lib-selbar');
    bar.classList.toggle('hidden', !rows.length); $('#f-lib').classList.toggle('has-sel', !!rows.length);
    if (!rows.length) return;
    const secs = rows.reduce((a, r) => a + (r.duration || 0), 0);
    $('#ls-t').innerHTML = `<b>${rows.length}</b> video${rows.length === 1 ? '' : 's'}${secs ? ` · ${fmt(secs)}` : ''}`;
    $('#ls-move').classList.toggle('hidden', !libCanMove(rows));
    { const n = svOldOf(rows).length; $('#ls-upd').classList.toggle('hidden', !n); $('#ls-upd span').textContent = `Update ${plural(n, 'script')}`; }
}
/** after the tiles are drawn again: what isn't shown any more isn't selected any more */
function libSelKeep() {
    if (!libSel.size && libAnchor == null) { libSelPaint(); return; }
    const there = new Set(libTiles().map(tileId));
    for (const id of libSel) if (!there.has(id)) libSel.delete(id);
    if (!there.has(libAnchor)) libAnchor = null;
    libSelPaint();
}
const libOpen = t => openVideo({ id: tileId(t), resume: t.dataset.resume === '1', sharp: true });   // (1.28.0: an upscaled version plays when there is one)
function bindTile(t) {
    const id = tileId(t), row = () => lib.find(r => r.id === id);
    t.onclick = e => {
        if (performance.now() - libResortAt < 600 || performance.now() - libDragEnd < 300) return;
        if (e.target.closest('.np-go')) { npRepair(row()?.key); return; }   // (1.194.0)
        if (e.target.closest('.go')) { libOpen(t); return; }
        if (e.shiftKey) { libRange(id, e.ctrlKey); libFocus = id; return; }
        if (!e.ctrlKey && oneClick()) { libOpen(t); return; }
        libSelect([id], e.ctrlKey ? 'toggle' : ''); libAnchor = libFocus = id;
    };
    t.ondblclick = e => { if (!oneClick() && !e.ctrlKey && !e.shiftKey && !e.target.closest('.fav, .later, .more, .tg, .go, .np-go')) libOpen(t); };
    $q('.fav', t).onclick = e => { e.stopPropagation(); lmStarClick(e, row()); };
    $q('.later', t) && ($q('.later', t).onclick = e => { e.stopPropagation(); const r = row(); if (r) lmLater([r]); });
    $q('.more', t).onclick = e => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); openTileMenu(menuRows(id), b.left, b.bottom + 4); };
    t.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openTileMenu(menuRows(id), e.clientX, e.clientY); });
    $$('.tg b', t).forEach(b => b.onclick = e => { e.stopPropagation(); libF.tag = b.textContent; saveLibView(); renderLibrary(); });
    t.onfocus = () => { libFocus = id; };
    t.addEventListener('mouseenter', () => { if (!document.body.classList.contains('lib-drag')) startPreview(t); });
    t.addEventListener('mouseleave', () => stopPreview(t));
    t.addEventListener('pointerdown', e => { if (!e.target.closest('.fav, .later, .more, .tg, .go, .np-go')) libDragBegin(e, { tile: t }); });
}
/** a menu on a selected video is for all selected ones; on another one, that one gets selected */
function menuRows(id) { if (!libSel.has(id)) { libSelect([id]); libAnchor = libFocus = id; } return libSelRows(); }
/** the frame drawn with the mouse from an empty spot */
function libBandBegin(e) {
    const box = $('#f-lib');
    if (e.button !== 0 || e.target.closest('.tile, button, input, select, a, .listhead') || e.clientX >= box.getBoundingClientRect().left + box.clientWidth) return;
    const band = $('#lib-band'), x0 = e.clientX, y0 = e.clientY + box.scrollTop;
    const base = e.ctrlKey || e.shiftKey ? new Set(libSel) : new Set(), spots = libTiles().map(t => { const r = t.getBoundingClientRect(); return [tileId(t), r.left, r.top + box.scrollTop, r.right, r.bottom + box.scrollTop]; });
    let on = false, x = x0, y = e.clientY, raf = 0;
    const draw = () => {
        raf = requestAnimationFrame(draw);
        if (!on) return;
        const r = box.getBoundingClientRect(), push = y < r.top + 30 ? y - r.top - 30 : y > r.bottom - 30 ? y - r.bottom + 30 : 0;
        if (push) box.scrollTop += clamp(push / 3, -22, 22);
        const [l, rt] = [Math.min(x0, x), Math.max(x0, x)], yy = clamp(y, r.top, r.bottom) + box.scrollTop, [tp, bt] = [Math.min(y0, yy), Math.max(y0, yy)];
        const a = Math.max(r.top, tp - box.scrollTop), b = Math.min(r.bottom, bt - box.scrollTop), l2 = Math.max(r.left, l), r2 = Math.min(r.right, rt);
        Object.assign(band.style, { left: l2 + 'px', top: a + 'px', width: Math.max(0, r2 - l2) + 'px', height: Math.max(0, b - a) + 'px' });
        const next = new Set(base);
        for (const [id, sl, st, sr, sb] of spots) if (sl < rt && sr > l && st < bt && sb > tp) { if (e.ctrlKey && base.has(id)) next.delete(id); else next.add(id); }
        if (next.size !== libSel.size || [...next].some(id => !libSel.has(id))) { libSel = next; libSelPaint(); }
    };
    const move = ev => { x = ev.clientX; y = ev.clientY; if (!on && Math.hypot(x - x0, y + box.scrollTop - y0) > 5) { on = true; band.classList.remove('hidden'); document.body.classList.add('lib-drag'); } };
    const up = () => {
        cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        band.classList.add('hidden'); document.body.classList.remove('lib-drag');
        if (on) libDragEnd = performance.now(); else if (!e.ctrlKey && !e.shiftKey) { libSelect([]); libAnchor = null; }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); draw();
}
/** the keys in steamylib (from onKey: no popup is open, nothing is being typed) */
function libKey(e) {
    const pop = $$('#v-lib .pop, #tilemenu').some(p => !p.classList.contains('hidden'));
    if (pop) { if (e.key === 'Escape') closePops(); return; }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); libUndo(); return; }
    const inTree = document.activeElement?.closest?.('#lib-tree');
    if (inTree && !e.ctrlKey && treeKeyDown(e)) return;
    if (document.activeElement?.matches?.('button:not(.tile), [role=tab]') && ['Enter', ' '].includes(e.key)) return;   // that button's own key
    const tiles = libTiles(); if (!tiles.length) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'a') { e.preventDefault(); libSelect(tiles.map(tileId)); return; }
    if (e.key === 'Escape') { if (libSel.size) libSelect([]); return; }
    const at = tiles.findIndex(t => tileId(t) === libFocus), t = tiles[at];
    const go = j => {
        const n = tiles[j]; if (!n) return;
        libFocus = tileId(n);
        if (e.shiftKey) libRange(libFocus);   // (1.138.0, research B4, the user's pick 1: the arrows only move the focus; Space selects)
        n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' });
    };
    const row = dir => {   // the tile above / below: the nearest one in the next row
        const r = t.getBoundingClientRect(), cx = r.left + r.width / 2; let best = -1, bd = Infinity;
        tiles.forEach((o, j) => { const q = o.getBoundingClientRect(), dy = (q.top - r.top) * dir; if (dy > 4) { const d = dy * 8 + Math.abs(q.left + q.width / 2 - cx); if (d < bd) { bd = d; best = j; } } });
        return best;
    };
    switch (e.key) {
        case 'ArrowRight': go(at < 0 ? 0 : at + 1); break;
        case 'ArrowLeft': go(at < 0 ? 0 : at - 1); break;
        case 'ArrowDown': go(at < 0 ? 0 : row(1)); break;
        case 'ArrowUp': go(at < 0 ? 0 : row(-1)); break;
        case 'Home': go(0); break;
        case 'End': go(tiles.length - 1); break;
        case 'Enter': if (t && libSel.size <= 1) libOpen(t); else if (libSel.size) tileAction(libSelRows(), 'play'); break;
        case '0': case '1': case '2': case '3': case '4': case '5':   // (1.85.0) stars for what's selected
            if (e.ctrlKey || e.altKey || e.metaKey || !libSelRows().length) return;
            lmStars(libSelRows(), +e.key); break;
        case ' ': if (libFocus != null) { libSelect([libFocus], 'toggle'); libAnchor = libFocus; } break;
        default: return;
    }
    e.preventDefault();
}

// ------------------------------------------------------------------ 3 dragging
// inside the window with pointer events; out of the window Windows takes over (library_drag_out), and files from Explorer come
// in as Tauri's drag events. What's under the mouse is found the same way for all three.
let libDragOp = null, libDragEnd = 0, libOut = null, libOver = null, libSpring = null;
const libCanMove = rows => rows.some(r => placesOf(r).some(p => p.source === 'folder')) && [...libTree.nodes.values()].some(n => n.path && !n.other && !n.gone);
const driveOf = p => (String(p).replace(/\//g, '\\').match(/^([a-z]:|\\\\[^\\]+\\[^\\]+)/i) || [''])[0].toLowerCase();
/** where a drop at this spot would go. what = { rows } | { dir } | { paths } */
function libTarget(x, y, what) {
    const el = document.elementFromPoint(x, y); if (!el) return null;
    if (el.closest('#qpill')) return what.dir ? null : { kind: 'next', el: $('#qpill') };
    const tn = el.closest('#lib-tree .tn[data-k]');
    if (tn) {
        const n = libTree.nodes.get(tn.dataset.k); if (!n) return null;
        if (!n.path || n.other || n.gone) return { el: tn, node: n, no: n.other ? 'That folder belongs to another program’s library' : 'This folder isn’t there right now' };
        if (what.dir) { const a = normP(what.dir.path), b = normP(n.path); if (b === a || b.startsWith(a + '\\') || what.dir.up?.key === n.key) return { el: tn, node: n, no: '' }; }
        if (what.rows && !what.rows.some(r => r.source === 'folder')) return { el: tn, node: n, no: 'These videos aren’t in one of your folders' };
        return { kind: 'dir', el: tn, node: n };
    }
    if (what.dir) return null;
    if (el.closest('#lib-tree') && what.paths) return { kind: 'tree', el: $('#lib-tree') };
    { const z = (lqOpen() || lqOver()) && el.closest('#pl-dz .pl-dzr[data-p]'); if (z) return { kind: 'pl', el: z, p: z.dataset.p }; }   // (1.129.0: a playlist)
    { const z = (lqOpen() || lqOver()) && el.closest('#lq .lq-zone[data-w]'); if (z) return { kind: 'lq', el: z, way: z.dataset.w, toy: z.dataset.t }; }   // (1.122.0, TODO 154: Beat · Fix · Hero)
    if (((lqOpen() || lqOver()) && el.closest('#lq')) || el.closest('#lib-batch')) return { kind: 'lq', el: lqOpen() || lqOver() ? $('#lq') : $('#lib-batch') };
    if (what.rows) {
        const tab = el.closest('.tab');
        if (tab?.dataset.view === 'k4' || tab?.dataset.view === 'fun' || tab?.dataset.view === 'play' || tab?.dataset.view === 'hero') return { kind: tab.dataset.view, el: tab };
        return null;
    }
    // files from Explorer onto the videos, while one folder is open: into that folder
    if (el.closest('#f-lib')) { const n = libF.dirs.length === 1 && libTree.nodes.get(libF.dirs[0]); if (n?.path && !n.other && !n.gone) return { kind: 'dir', el: $('#f-lib'), node: n }; }
    return null;
}
function libSay1(what, t) {   // the words at the mouse
    const n = what.dir ? (czHas('folders') ? 'a folder' : what.dir.name) : what.rows ? (what.rows.length === 1 ? czName(what.rows[0].name) : `${what.rows.length} videos`) : what.paths.length === 1 ? czName(lastPart(what.paths[0])) : `${what.paths.length} files`;
    if (t?.kind === 'dir') return `${what.paths && driveOf(what.paths[0]) !== driveOf(t.node.path) ? 'Copy' : 'Move'} to ${czHas('folders') ? 'this folder' : t.node.name}`;
    if (t?.kind === 'lq') return t.way ? `${n} – let go: makes ${t.toy === 'both' ? `two, a ${VR_W[t.way] || 'Beat'} for a vibrator and one for a stroker` : `a ${VR_W[t.way] || 'Beat'} for a ${lqFor(t.toy)}`}` : `${n} – let go: into the queue`;
    if (t?.kind === 'next') return `${n} – let go: into Watch later`;
    if (t?.kind === 'pl') return `${n} – let go: into ${t.p === 'new' ? 'a new playlist' : czHas('names') ? 'this playlist' : pl.lists[+t.p]?.n || 'the playlist'}`;
    if (t?.kind === 'k4') return `${n} → upscale`;
    if (t?.kind === 'play') return `▶ ${n}`;
    if (t?.kind === 'fun') return `${n} – make its script`;
    if (t?.kind === 'tree') return 'Add to the library';
    return t?.no || n;
}
function libHover(x, y, what) {
    const t = libTarget(x, y, what), key = t && t.kind ? t.kind + (t.node?.key || '') : '';
    if (libOver?.el && libOver.el !== t?.el) libOver.el.classList.remove('drop-here', 'drop-on');
    if (t?.kind) t.el.classList.add(t.kind === 'lq' && (lqOpen() || lqOver()) ? 'drop-on' : 'drop-here');
    // a closed folder opens when you wait over it, like in Explorer
    if (key !== libOver?.key) {
        clearTimeout(libSpring);
        if (t?.node?.children.length && treeClosed.has(t.node.key)) libSpring = setTimeout(() => { treeToggle(t.node.key, true); libHover(x, y, what); }, 700);
        // 1.6.0 – the queue opens the same way (user: "how do i drag clips into a queue quickly?")
        else if (t?.kind === 'lq' && !lqOpen()) libSpring = setTimeout(() => { if (!libOver) return; lqToggle(true); libHover(x, y, what); }, 450);
    }
    const list = $('#lib-tree .lt-list');
    if (list && libTreeOn) { const r = list.getBoundingClientRect(); if (x < r.right && x > r.left) { if (y < r.top + 26) list.scrollTop -= 9; else if (y > r.bottom - 26) list.scrollTop += 9; } }
    libOver = t ? { ...t, key } : null;
    return t;
}
function libHoverEnd() { clearTimeout(libSpring); libOver?.el?.classList.remove('drop-here', 'drop-on'); libOver = null; $('#lib-tree .tn.drop-here')?.classList.remove('drop-here'); $('#lq-ghost').classList.add('hidden'); document.body.classList.remove('lib-drag', 'q-drag', 'tree-drop'); }
function libDragBegin(e, src) {
    if (e.button !== 0 || e.pointerType === 'touch' || (src.dir && (src.dir.root || src.dir.other || !src.dir.path))) return;
    const g = $('#lq-ghost'), x0 = e.clientX, y0 = e.clientY; let what = null, x = x0, y = y0, raf = 0;
    const tick = () => { raf = requestAnimationFrame(tick); if (what) { const t = libHover(x, y, what); g.textContent = libSay1(what, t); g.classList.toggle('no', !!t && !t.kind); } };
    const move = ev => {
        x = ev.clientX; y = ev.clientY;
        if (!what) {
            if (Math.hypot(x - x0, y - y0) < 6) return;
            if (src.tile) {
                const id = tileId(src.tile);
                if (!libSel.has(id)) { libSelect([id]); libAnchor = libFocus = id; }
                what = { rows: libSelRows() }; libTiles().forEach(t => $q('video', t) && stopPreview(t)); stopPreview(src.tile);
            } else what = { dir: src.dir };
            libDragOp = what; document.body.classList.add('lib-drag', 'tree-drop'); document.body.classList.toggle('q-drag', !!what.rows); g.classList.remove('hidden'); tick();
            // (1.122.0, TODO 152, the user: "when i drag a clip in lib, I want the make steamyscript sidebar to automatically appear. But it should
            // appear on top of the thumbnails and not re-order or move them"; picked way 1 "but it shouldnt become transparent when you hover over
            // it with a clip. And when you drag a clip inside it should move the others under it and become a true open sidebar")
            if (what.rows) plDz();
            if (what.rows && !lqOpen() && $('#v-lib')?.classList.contains('on')) { $('#v-lib').classList.add('lq-over'); lqRender(true); }
        }
        g.style.left = Math.min(x + 14, innerWidth - g.offsetWidth - 6) + 'px'; g.style.top = Math.min(y + 10, innerHeight - g.offsetHeight - 6) + 'px';
        if (what.rows && T && (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight)) { const rows = what.rows; end(); libDragOut(rows); }
    };
    const end = () => {
        cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true);
        if (what) libDragEnd = performance.now();
        libDragOp = null; libHoverEnd(); $('#v-lib')?.classList.remove('lq-over');
    };
    const up = ev => { const w = what, t = w && libTarget(ev.clientX, ev.clientY, w); end(); if (w) libDrop(w, t); };
    const esc = ev => { if (ev.key === 'Escape' && what) { ev.stopPropagation(); end(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
}
/** out of the window: Windows drags the files (they're copied where they're dropped) – and may bring them back in */
async function libDragOut(rows) {
    libOut = rows;
    try { if (await invoke('library_drag_out', { keys: rows.map(r => placeHere(r).key) }) && libOut) toast(`${rows.length === 1 ? czName(rows[0].name) : rows.length + ' videos'}: copied there, with ${rows.length === 1 ? 'its' : 'their'} scripts`); } catch (e) { fail(e); }
    libDragEnd = performance.now();
    setTimeout(() => { if (libOut === rows) libOut = null; }, 900);
}
async function libDrop(what, t) {
    if (!t) return;
    if (!t.kind) { if (t.no) toast(t.no); return; }
    if (t.kind === 'dir') { if (what.dir) libMoveDir(what.dir, t.node); else if (what.rows) libMoveTo(what.rows, t.node); else libBring(what.paths, t.node); return; }
    if (t.kind === 'next' || t.kind === 'pl') { const v = what.rows ? what.rows.map(r => r.id) : what.paths.filter(isVideo); if (v.length) plAddTo(t.kind === 'pl' ? t.p : 0, v); else toast('A playlist takes mp4, m4v, webm and mov videos.'); return; }
    if (t.kind === 'lq') { lqToggle(true); const v = what.rows || what.paths.filter(isVideo); if (v.length) lqAddMany(v, t.way, t.toy); else toast('This queue takes mp4, m4v, webm and mov videos.'); return; }
    if (t.kind === 'k4') tileAction(what.rows, 'upscale');
    if (t.kind === 'play') tileAction(what.rows, 'play');
    if (t.kind === 'fun') openVideo({ id: what.rows[0].id, to: 'fun' });
    if (t.kind === 'hero' && typeof heroAddRows === 'function') heroAddRows(what.rows);
}
// files from Explorer: where they are over the window, then the drop (the paths come with "dropped")
let extPaths = [], extAt = null;
function libExtDrag(p) {
    if (p?.paths) extPaths = p.paths;
    if (!p?.position) { libHoverEnd(); return; }
    const k = devicePixelRatio || 1; extAt = [p.position.x / k, p.position.y / k];
    if (document.querySelector('.modal.on')) return;
    if (libOut || extPaths.some(isVideo)) document.body.classList.add('q-drag');
    const pill = document.elementFromPoint(...extAt)?.closest('#qpill');
    if (!$('#v-lib').classList.contains('on') && !pill) { $('#lq-ghost').classList.add('hidden'); libOver?.el?.classList.remove('drop-here'); libOver = null; return; }
    document.body.classList.add('tree-drop');   // (1.91.0: the folders show while something is dragged, also when Filters is open)
    const what = libOut ? { rows: libOut } : { paths: extPaths }, g = $('#lq-ghost'), t = extPaths.length || libOut ? libHover(...extAt, what) : null;
    g.classList.toggle('hidden', !t);
    if (t) { g.textContent = libSay1(what, t); g.classList.toggle('no', !t.kind); g.style.left = Math.min(extAt[0] + 18, innerWidth - 250) + 'px'; g.style.top = Math.min(extAt[1] + 22, innerHeight - 40) + 'px'; }
}
/** true = steamylib took the drop */
async function libDropped(paths) {
    const at = extAt, out = libOut, pill = at && document.elementFromPoint(...at)?.closest('#qpill'); libHoverEnd(); extPaths = []; libOut = null;
    if (pill && !document.querySelector('.modal.on')) { libDrop(out ? { rows: out } : { paths }, { kind: 'next' }); return true; }
    if (!$('#v-lib').classList.contains('on') || document.querySelector('.modal.on')) return false;
    if (out) { const w = { rows: out }; libDrop(w, at && libTarget(...at, w)); return true; }
    const isDir = await invoke('paths_are_dirs', { paths }).catch(() => []) || [], dirs = paths.filter((_, i) => isDir[i]), files = paths.filter((_, i) => !isDir[i]);
    if (dirs.length) addFolders(dirs);
    if (!files.length) return true;
    const w = { paths: files }, t = at && libTarget(...at, w);
    if (t?.kind && t.kind !== 'tree') { libDrop(w, t); return true; }
    if (lqOpen()) { libDrop(w, { kind: 'lq' }); return true; }   // (1.3.25: with the queue open, videos go into it)
    return dirs.length > 0;
}

// ------------------------------------------------------------------ 4 menus
/** items: [icon, words, what it does, small words on the right] · '-' = a line · false = not here */
function libMenu(items, x, y) {
    const m = $('#tilemenu'), list = items.filter(Boolean).filter((it, i, a) => it !== '-' || (i && i < a.length - 1 && a[i + 1] !== '-'));
    m.innerHTML = list.map((it, i) => it === '-' ? '<i class="tm-sep"></i>' : it[0] === 'head' ? `<span class="tm-where">${it[1]}</span>` : `<button data-i="${i}"${it[4] ? ` class="${it[4]}"` : ''}>${icon(it[0])}<span>${it[1]}</span>${it[3] ? `<span class="tm-k">${it[3]}</span>` : ''}</button>`).join('');
    const sub = $('#tm-sub') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'tm-sub', className: 'pop tilemenu hidden' }));
    sub.classList.add('hidden');
    // (1.129.0) an item with a sixth part opens its own small menu beside this one (Add to playlist ▸ its names)
    const open = b => { const it = list[+b.dataset.i], items = it[5]().filter(Boolean);
        $$('button', m).forEach(x => x.classList.toggle('tm-hov', x === b));
        sub.innerHTML = items.map((s, i) => s === '-' ? '<i class="tm-sep"></i>' : `<button data-i="${i}"${s[4] ? ` class="${s[4]}"` : ''}>${icon(s[0])}<span>${s[1]}</span>${s[3] ? `<span class="tm-k">${s[3]}</span>` : ''}</button>`).join('');
        $$('button', sub).forEach(x => x.onclick = () => { m.classList.add('hidden'); sub.classList.add('hidden'); items[+x.dataset.i][2](); });
        sub.classList.remove('hidden'); const r = m.getBoundingClientRect(), br = b.getBoundingClientRect(), right = r.right + sub.offsetWidth + 4 < innerWidth;
        sub.style.left = (right ? r.right - 2 : r.left - sub.offsetWidth + 2) + 'px'; sub.style.top = Math.max(8, Math.min(br.top - 5, innerHeight - sub.offsetHeight - 8)) + 'px'; };
    $$('button', m).forEach(b => {
        const it = list[+b.dataset.i];
        if (it[5]) { b.onclick = e => { e.stopPropagation(); open(b); }; b.onmouseenter = () => open(b); return; }
        b.onmouseenter = () => { sub.classList.add('hidden'); m.querySelector('.tm-hov')?.classList.remove('tm-hov'); };
        b.onclick = () => { m.classList.add('hidden'); sub.classList.add('hidden'); it[2](); };
    });
    libMenuAt(x, y);
}
function libMenuAt(x, y) {
    const m = $('#tilemenu'); closePops(m); m.classList.remove('hidden');
    // (bug hunt U3) a menu taller than the window (Size 200 %, a small window) scrolls: before, its top or bottom rows couldn't be reached
    m.style.maxHeight = ''; m.style.overflowY = '';
    if (m.offsetHeight > innerHeight - 16) { m.style.maxHeight = (innerHeight - 16) + 'px'; m.style.overflowY = 'auto'; }
    m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y?.up != null ? y.up - m.offsetHeight - 6 : y, innerHeight - m.offsetHeight - 8)) + 'px';
}
function openTileMenu(rows, x, y) {
    if (!rows.length) return;
    const r = rows[0], one = rows.length === 1, n = rows.length, go = a => () => tileAction(rows, a, undefined, x, y);
    const fav = rows.every(r => r.fav), hid = rows.every(r => r.hidden);
    // its steamyscripts: delete one right here (asks first, like in its card)
    const autos = one ? (r.auto_paths || '').split('|').filter(Boolean) : [];
    libMenu([
        ['i-play', one ? 'Play' : `Play these ${n}, one after another`, go('play'), one && !oneClick() ? 'double-click' : ''],
        one && canResume(r) && ['i-play', `Continue at ${fmt(r.last_pos)}`, go('resume')],
        ...(one ? seenMenu(r) : []),
        ['i-plus', 'Add to playlist', () => {}, '▸', 'tm-sub', () => plSubItems(rows)],   // (1.129.0, the user: "right click > add to playlist > playlistname")
        '-',
        ['i-star', fav ? 'Remove from favourites' : 'Add to favourites', go('fav')],
        ...lmMenu(rows),
        ['i-tag', 'Tags…', go('tags')],
        [hid ? 'i-eye' : 'i-eyeoff', hid ? 'Show in the library again' : 'Hide from the library', go('hide')],
        libCanMove(rows) && ['i-folder', 'Move to a folder…', go('move')],
        ...(!one ? [] : !r.also?.length ? [['i-search', 'Show in Explorer', () => invoke('library_reveal', { path: r.video_path }).catch(fail)]]
            : ['-', ['head', `This video is in ${r.also.length + 1} folders`],   // (1.90.0)
                ...placesOf(r).map(p => ['i-search', `<span class="cz-f" title="${esc(p.video_path)}">${esc(placeWord(p))}</span>`, () => invoke('library_reveal', { path: p.video_path }).catch(fail), 'Explorer', 'tm-place'])]),
        '-',
        ['i-up', 'Add to upscale', go('upscale')],
        !heroHidden() && ['i-plus', 'Add to steamyhero', () => heroAddRows(rows)],
        one && r.script_path && !r.auto && funForStroker(r) && ['i-vib', 'Fix its funscript for a vibrator', async () => { if (await openVideo({ id: r.id, stay: true })) show('fix'); }],
        one && ['i-plus', 'New script…', () => nvOpen(r, x, y?.up ?? y)],   // (1.81.0: the same list as the + on the tile)
        ['i-wave', 'Make steamyscripts – into the queue', go('lq')],
        svOldOf(rows).length > 0 && ['i-refresh', `Update ${svOldOf(rows).length === 1 ? 'the script' : svOldOf(rows).length + ' scripts'}`, () => lqUpdate(rows), svTime(svOldOf(rows)).replace('about ', '~')],
        !one && rows.some(r => r.auto_paths) && '-',
        !one && rows.some(r => r.auto_paths) && ['i-trash', `Delete steamyscripts (${rows.flatMap(r => (r.auto_paths || '').split('|').filter(Boolean)).length})…`, () => delScripts(rows), '', 'tm-del'],
        (autos.length || one && (isEdited(r) || isHand(r))) && '-',
        one && isEdited(r) && ['i-trash', 'Delete funscript…', () => askDeleteAuto({ key: r.key, id: r.id, path: r.script_path, edited: true, auto: autos.length }), '', 'tm-del'],
        one && !isEdited(r) && isHand(r) && ['i-trash', 'Delete funscript…', () => delHand(r), '', 'tm-del'],   // (1.189.1, TODO 267)
        ...autos.map((pth, i) => {
            const lk = scriptLook(pth), nm = pth.split(/[\\/]/).pop().toLowerCase();
            const sk = (r.autos || '').split(',')[i] || '', toy = /(^| )stroke( |\.)/.test(nm) || sk.startsWith('stroke') ? 'stroke' : /(^| )vibe( |\.)/.test(nm) || sk.startsWith('vibrate') ? 'vibe' : '';   // (1.88.1: an exported one says it in no name)
            return ['i-trash', `Delete ${lookWord(lk)}…`, () => tileAction(rows, 'del', autos[i]), autos.length > 1 ? toy : '', 'tm-del'];
        }),
        // (1.176.0, the user: "i need another delete option so i can delete both at the same time")
        autos.length > 1 && ['i-trash', autos.length === 2 ? 'Delete both…' : `Delete all ${autos.length}…`, () => delScripts(rows), '', 'tm-del'],
    ], x, y);
}
/** 1.176.0 (the user: "when I delete a draft, it takes like 5 seconds for it be gone. The user needs to know what is happening. Maybe a loading
 *  icon? or an animated trash?") from the click on: a trash can that swallows the script, small beside the tile's script marks and in a line on top.
 *  Never over the picture (the user: "this looks like it is deleting the whole clip ....."), and it always says the video stays. It turns into the
 *  ✓ once the library has forgotten it too. Every delete of a script goes through it. Returns what ends it: bye('It’s gone …'), or bye() */
const byeNow = new Map(), BYE_SVG = '<svg class="bye-tr" viewBox="0 0 24 24" aria-hidden="true"><rect class="pp" x="9" y="-1" width="6" height="7" rx=".6"/><path d="M6 8l1 13h10l1-13M10 12v5M14 12v5"/><path class="ld" d="M4 8h16M9.5 8V5.5h5V8"/></svg>';
const byeTile = r => byeNow.has(r.key) ? `<span class="bye-t">${BYE_SVG}<b>Deleting ${byeNow.get(r.key) > 1 ? byeNow.get(r.key) + ' scripts' : 'the script'}…</b></span>` : '';   // (in tileMarks)
let byeT = 0;
function byeSay(keys, n = 1) {
    const mine = [...new Set(keys)].filter(Boolean), t0 = Date.now(); let el = $('#bye');
    if (!el) { el = document.createElement('div'); el.id = 'bye'; el.setAttribute('role', 'status'); document.body.append(el); }
    const tiles = f => { const ids = new Set(lib.filter(r => mine.includes(r.key)).map(r => String(r.id))); $$('#grid .tile').forEach(t => { if (ids.has(t.dataset.id)) t.querySelectorAll('.mks').forEach(m => f(m, libById(+t.dataset.id))); }); };
    const of = k => mine.length === 1 ? n : keys.filter(x => x === k).length, stays = `<small>Your video${mine.length > 1 ? 's stay' : ' stays'}</small>`;
    mine.forEach(k => byeNow.set(k, (byeNow.get(k) || 0) + of(k)));
    tiles((m, r) => { m.querySelector('.bye-t')?.remove(); m.insertAdjacentHTML('beforeend', byeTile(r)); });
    clearTimeout(byeT); $('#toast').classList.add('hidden'); el.className = 'on'; el.innerHTML = `${BYE_SVG}<b>${n > 1 ? `Deleting ${n} scripts…` : 'Deleting the script…'}${stays}</b>`;
    let over = false; const end = text => {
        if (over) return; over = true;
        setTimeout(() => {   // (never just a flicker)
            for (const k of mine) { const c = byeNow.get(k) - of(k); if (c > 0) byeNow.set(k, c); else byeNow.delete(k); }
            tiles((m, r) => { if (!byeNow.has(r?.key)) m.querySelector('.bye-t')?.remove(); });
            if (!text) { el.className = ''; return; }
            el.className = 'on ok'; el.innerHTML = `<i>✓</i><b>${text}${stays}</b>`; clearTimeout(byeT); byeT = setTimeout(() => { el.className = ''; }, 3600);
        }, Math.max(0, 700 - (Date.now() - t0)));
    };
    setTimeout(() => end(''), 90000); return end;   // (whatever goes wrong, it never spins on forever)
}
/** 1.189.1 (TODO 267, the user: "why cant we delete funscripts? what if the handmade funscript is broken or bad? i should be able to") a handmade one goes
 *  too, from the library's menu and the player's list. Nobody can make it again, so it's never gone for good: the recycle bin, or on a drive without
 *  one steamytoy's own folder. Everything else of the clip stays. `r` = a library row or the open clip, `path` = this one (none: asked when there are several) */
async function delHand(r, path = '') {
    const busy = () => lqQ.some(q => q.state === 'running' && q.key === r.key), here = () => cur?.info?.key === r.key, name = p => czHas('names') ? 'The funscript' : esc(p.split(/[\\/]/).pop());
    const no = () => busy() ? 'The queue is working on this clip right now. Try again when it’s done.'
        : here() && typeof enDirty === 'function' && enDirty() ? 'edit still has changes for this clip. Save them there or throw them away first.'
        : here() && gpInFix() && !fx.saved && fxDone() ? 'A new Fix of this clip is still open in gen. Export it or throw it away first.' : '';
    if (no()) { toast(no(), 5000); return; }
    if (!path) {
        const l = (await invoke('clip_scripts', { key: r.key, videoPath: r.video_path, kind: null }).catch(() => [])).filter(s => s.way === 'fun');
        if (l.length > 1) { const k = await askPop({ title: 'Which funscript?', cards: l.map((s, i) => [String(i), vrName(s, l), `for ${vrToy(s)}s`, name(s.path)]), btns: [['', 'Cancel']] }); if (k === '' || !l[+k]) return; path = l[+k].path; }
        else path = l[0]?.path || r.script_path;
    }
    const to = await invoke('script_goes_to', { path }).catch(() => 'aside');
    const v = await askPop({ title: 'Delete this funscript?', warn: true, body: `<p><b>${name(path)}</b> is handmade, steamytoy can’t make it again. ${to === 'bin' ? 'It goes to the <b>recycle bin</b>, so you can get it back.' : 'Its drive has no recycle bin, so steamytoy keeps it in its own folder: Settings → Privacy &amp; data → <b>Deleted funscripts</b>.'}</p><p>Your video and its other scripts stay.</p>`,
        btns: [['', 'Keep it'], ['yes', 'Delete']] });
    if (v !== 'yes') return; if (no()) { toast(no(), 5000); return; }
    const on = here() && vrSame(cur.script?.path || '', path), again = here() && (on || vrSame(cur.realPath || '', path)), c = cur, at = video().currentTime || 0;
    if (on) { try { video().pause(); } catch (_) {} }
    const bye = byeSay([r.key], 1); let gone = '';
    try {
        const how = await invoke('clip_script_delete', { key: r.key, videoPath: r.video_path, path });
        gone = how === 'bin' ? 'The funscript is in the recycle bin' : 'The funscript is in steamytoy’s own folder';
        if (vrSame(funPickOf(r.key), path)) funPickKeep(r.key, '');
        if (vrSame(ed.saveTo || '', path)) ed.saveTo = null; if (ed.key === r.key && !ed.dirty) ed.key = null;   // (edit reads the clip's scripts again)
    } catch (e) { toast(String(e?.message || e), 6000); }
    await loadLibrary().catch(() => {});
    if (gone && again && cur === c) await openVideo({ ...(c.info.id != null ? { id: c.info.id } : { path: c.info.video_path }), at, stay: true });
    else if (here()) { cur.funVarsFor = null; sclCopies(true); }
    swSync(true); bye(gone);
}
/** 1.19.0 (user: "I also cant mass delete a script") – only steamytoy's own ones, deleted like a single one */
async function delScripts(rows) {
    const all = rows.flatMap(r => (r.auto_paths || '').split('|').filter(Boolean).map(path => ({ key: r.key, path }))), n = all.length, vids = rows.filter(r => r.auto_paths).length;
    if (lqQ.some(q => q.state === 'running' && rows.some(r => r.key === q.key))) { toast('The queue is working on one of these right now. Try again when it’s done.', 5000); return; }
    const v = await askPop({ title: vids === 1 && n === 2 ? 'Delete both scripts?' : `Delete ${plural(n, 'steamyscript')}?`, warn: true, body: `<p>${vids === 1 ? 'The video and its own funscript stay.' : `From ${plural(vids, 'video')}. The videos and their own funscripts stay.`}</p><p>They’re <b>gone for good</b>, and what the AI saw in the video${vids === 1 ? '' : 's'} too.</p>`, btns: [['', 'Cancel'], ['yes', vids === 1 && n === 2 ? 'Delete both' : `Delete ${n}`, true]] });
    if (v !== 'yes') return;
    let done = 0, why = ''; const bye = byeSay(all.map(a => a.key), n), back = await autoLetGo(all.map(a => a.key));
    for (const a of all) try { await invoke('autogen_delete', a); done++; } catch (e) { why = String(e?.message || e); }
    const open = rows.some(r => r.key === cur?.info?.key) ? cur.info.id : null;
    await loadLibrary();
    if (open != null && lib.some(r => r.id === open)) await openVideo({ id: open, stay: true });
    back(); bye(done === n ? (n === 1 ? 'The script is gone for good' : n === 2 ? 'Both scripts are gone for good' : `All ${n} scripts are gone for good`) : '');
    if (done !== n) toast(`${done} of ${n} deleted. ${why}`, 6000);
}
async function tileAction(rows, a, path, x = innerWidth / 2 - 130, y = innerHeight / 2 - 120) {
    const r = rows[0], n = rows.length, what = n === 1 ? czName(r?.name) : `${n} videos`; if (!r) return;
    const ids = rows.map(r => r.id);
    if (a === 'tags') return tagEditor(rows, x, y);
    if (a === 'move') return openMoveMenu(rows, x, y);
    if (a === 'del' && path) askDeleteAuto({ key: r.key, id: r.id, path });
    if (a === 'play') { if (n > 1) { show('play'); plPlayMany(ids); } else openVideo({ id: r.id }); }   // (1.129.0: several play one after another as Watch later, in vibe)
    if (a === 'upscale') { rows.forEach(k4Add); show('k4'); if (n > 1) toast(`upscale: ${n} videos are in the queue`); }
    if (a === 'lq') { lqToggle(true); lqAddMany(rows); }
    if (a === 'resume') openVideo({ id: r.id, resume: true });
    if (a === 'fav') {
        const on = !rows.every(r => r.fav);
        try {
            for (const x of rows) if (x.fav !== on) { await invoke('set_fav', { key: x.key, on }); lib.filter(l => l.key === x.key).forEach(l => { l.fav = on; l.stars = on ? (l.stars || 3) : 0; }); if (cur?.info?.key === x.key) { cur.fav = on; $('#np-fav').classList.toggle('on', on); } }
            renderLibrary();
        } catch (e) { fail(e); }
    }
    if (a === 'hide') {
        const on = !rows.every(r => r.hidden);
        try {
            for (const x of rows) if (x.hidden !== on) { await invoke('set_hidden', { key: x.key, on }); lib.filter(l => l.key === x.key).forEach(l => l.hidden = on); }
            toast(on ? `Hidden: ${what} – the filter “Hidden” shows ${n === 1 ? 'it' : 'them'} again` : `${what} ${n === 1 ? 'is' : 'are'} back in the library`, 4000);
            renderLibrary();
        } catch (e) { fail(e); }
    }
}
/** the same as dragging onto a folder, without dragging */
function openMoveMenu(rows, x, y) {
    const m = $('#tilemenu'), out = [];
    const walk = (n, d) => { if (n.other || n.gone) return; out.push([n, d]); n.children.forEach(c => walk(c, d + 1)); };
    libTree.roots.forEach(n => walk(n, 0));
    const at = rows.map(r => dirOfP(placeHere(r).video_path)), two = rows.length === 1 && rows[0].also?.length;
    const here = two ? placesOf(rows[0]).map(p => dirOfP(p.video_path)) : at.every(d => d === at[0]) ? [at[0]] : [];
    m.innerHTML = `<div class="movebox"><span class="s-label">Move ${rows.length === 1 ? 'this video' : rows.length + ' videos'} to</span>
        <div class="mv-list">${out.map(([n, d], i) => `<button data-i="${i}" style="--d:${d}"${here.includes(normP(n.path)) ? ' disabled' : ''}>${icon('i-folder')}<span class="cz-f">${esc(n.name)}</span>${here.includes(normP(n.path)) ? '<span class="tm-k">here now</span>' : ''}</button>`).join('')}</div>
        ${two ? `<div class="hint">The file in <span class="cz-f">${esc(placeWord(placeHere(rows[0])))}</span> moves, the other one stays.</div>` : ''}<div class="hint">Scripts, stars and tags come along. <b>Ctrl + Z</b> takes it back.</div></div>`;
    $$('.mv-list button', m).forEach(b => b.onclick = () => { m.classList.add('hidden'); libMoveTo(rows, out[+b.dataset.i][0]); });
    libMenuAt(x, y);
}
/** tags for one video or many: what all of them have is on; the rest can be added to all */
function tagEditor(rows, x, y) {
    const m = $('#tilemenu'), common = tagsOf(rows[0]).filter(t => rows.every(r => tagsOf(r).includes(t)));
    let tags = [...common];
    const draw = () => {
        const some = [...new Set(rows.flatMap(tagsOf))].filter(t => !common.includes(t) && !tags.includes(t)), other = allTags().filter(t => !tags.includes(t) && !some.includes(t));
        m.innerHTML = `<div class="tagedit"><span class="s-label">Tags for ${rows.length === 1 ? 'this video' : `these ${rows.length} videos`}</span>
            <div class="chips">${tags.map(t => `<button class="on" data-t="${esc(t)}">${esc(t)} ✕</button>`).join('') || `<span class="hint">${rows.length === 1 ? 'No tags yet' : 'No tag they all have'}</span>`}</div>
            <input class="s-input" id="tag-in" placeholder="New tag – Enter adds it" maxlength="40" spellcheck="false">
            ${some.length ? `<span class="s-label">Some of them have</span><div class="chips">${some.map(t => `<button data-add="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>` : ''}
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
            const gone = common.filter(t => !tags.includes(t));
            try {
                for (const r of rows) {
                    const next = [...new Set([...tagsOf(r).filter(t => !gone.includes(t)), ...tags])];
                    const saved = await invoke('set_tags', { key: r.key, tags: next });
                    lib.filter(x => x.key === r.key).forEach(x => x.tags = saved ?? next.join(','));
                }
                m.classList.add('hidden');
                renderLibrary();
            } catch (e) { fail(e); }
        };
        inp.focus();
    };
    draw();
    libMenuAt(x ?? m.offsetLeft, y ?? m.offsetTop);
    $('#tag-in').focus();   // (hidden until now: the first focus didn't take)
}

// ------------------------------------------------------------------ 5 what moves files
let libOp = false;
/** a message with an Undo button */
function libSay(text, undo, ms = 8000) {
    toast(text, ms);
    if (!undo) return;
    const b = document.createElement('button'); b.className = 's-btn t-undo'; b.textContent = 'Undo'; b.title = 'Ctrl + Z in the library';
    b.onclick = () => { $('#toast').classList.add('hidden'); libUndo(); };
    $('#toast').append(' ', b);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Runs one change to files: not while a queue works on them, the open video is let go and opened again at its new place, and
 *  everything in this window that knows a path follows. hit(path) = is this file touched? */
async function libFileOp(run, hit, words) {
    if (libOp) { toast('One moment, the library is still moving files.'); return null; }
    if (lqQ.some(q => q.state === 'running' && hit(q.path)) || k4Q.some(q => q.state === 'running' && hit(q.path))) { toast('A queue is working on one of these right now. Try again when it’s done.', 5000); return null; }
    let back = null;
    if (cur?.info?.video_path && hit(cur.info.video_path)) {
        if (!(await confirmLeaveAuto('move'))) return null;
        const v = video(); v.pause(); back = { id: cur.info.id, at: v.currentTime || 0, path: normP(cur.info.video_path) };
    }
    libOp = true; document.body.classList.add('lib-moving');
    let d = null;
    try { d = await run(); } catch (e) { fail(e); }
    libOp = false; document.body.classList.remove('lib-moving'); $('#lib-files').classList.add('hidden');
    if (!d) return null;
    libFollow(d);
    await loadLibDirs(); await loadLibrary();
    if (back && (d.changed || []).some(c => normP(c.old_path) === back.path) && back.id != null && libById(back.id)) await openVideo({ id: libById(back.id).id, at: back.at, stay: true });
    const left = d.left || [], n = left.length, nm = x => czName(x.replace(/\.[^.]+$/, '')), did = d.moved || d.copied || d.dir;
    const why = n === 1 ? `${nm(left[0][0])} stayed where it is: ${left[0][1]}.` : n ? `${n} stayed where they are: ${[...new Set(left.map(x => x[1]))].slice(0, 2).join(' · ')}.` : '';
    if (did) libSay(`${words(d)}.${why ? ' ' + why : ''}`, !!(d.moved || d.dir) && !d.what, n ? 11000 : 8000); else if (why) toast(why, 7000);
    return d;
}
/** a path or a key changed: the queues, the marker's places, the folders in the settings */
function libFollow(d) {
    const by = new Map((d.changed || []).map(c => [c.old_key, c]));
    const tm = tmStore(); let tmNew = false;
    for (const c of by.values()) {
        if (tm[c.old_key]) { tm[c.key] = tm[c.old_key]; if (c.key !== c.old_key) delete tm[c.old_key]; tmNew = true; }
    }
    if (tmNew) try { localStorage.setItem('st-tmark', JSON.stringify(tm)); } catch (_) {}
    // (1.173.0, new bug 11) what the window keeps per clip goes along: the censored window, Hero's places and the small choices (hdSweep
    // forgets the ones of clips that are gone, so this comes before the library is read again). Taken out first, then put in: two clips can swap names
    { const moved = [...by.values()].filter(c => c.key !== c.old_key), put = [], wins = { ...(S.censor?.wins || {}) }; let w = false;
      try {
          for (const c of moved) for (const p of HD_PER) { const v = localStorage.getItem(p + c.old_key); if (v != null) { put.push([p + c.key, v]); localStorage.removeItem(p + c.old_key); } }
          for (const [k, v] of put) localStorage.setItem(k, v);
      } catch (_) {}
      const at = []; for (const c of moved) for (const [a, b] of [[c.old_key, c.key], [c.old_path, c.path]]) if (a && b && wins[a]) { at.push([b, wins[a]]); delete wins[a]; w = true; }
      if (w) { for (const [k, v] of at) wins[k] = v; S.censor.wins = wins; save(); } }
    const gone = p => normP(p).slice(0, normP(p).lastIndexOf('\\'));
    for (const q of [...lqQ, ...k4Q]) {
        const c = by.get('file:' + String(q.path).toLowerCase()); if (!c) continue;
        if (q.scripts) q.scripts = q.scripts.map(s => gone(s) === gone(c.old_path) ? c.path.slice(0, c.path.lastIndexOf('\\') + 1) + lastPart(s) : s);
        q.path = c.path; q.key = c.key;
    }
    if (by.size) { lqSave(); k4Save(); lqRender(); k4Render(); }
    if (d.dir) {
        const [a, b] = d.dir, na = normP(a), over = p => normP(p) === na ? b : normP(p).startsWith(na + '\\') ? b + '\\' + p.slice(a.length + 1) : p;
        for (const k of ['auto_dir', 'edit_save_dir']) if (S.library[k] && over(S.library[k]) !== S.library[k]) { S.library[k] = over(S.library[k]); save(); }
        // the folder list: what's picked and what's closed
        const key = k => { const m = /^d:([^|]*)\|(.*)$/.exec(k); if (!m) return k; const p = over(m[1] + '\\' + m[2]); const r = S.library.folders.map(normP).find(f => normP(p).startsWith(f + '\\')); return r ? `d:${r}|${normP(p).slice(r.length + 1)}` : k; };
        libF.dirs = libF.dirs.map(key); treeClosed = new Set([...treeClosed].map(key)); treeAt = key(treeAt); saveClosed(); saveLibView();
    }
}
function libMoveTo(rows, n) {
    const go = rows.map(placeHere), paths = new Set(go.map(p => normP(p.video_path)));   // (1.90.0: one file of the clip)
    return libFileOp(() => invoke('library_move', { keys: go.map(p => p.key), dest: n.path }), p => paths.has(normP(p)), d => `${plural(d.moved, 'video')} moved to ${dirWord(n.name)}`);
}
function libMoveDir(dir, n) {
    return libFileOp(() => invoke('library_move_dir', { path: dir.path, dest: n.path }), p => normP(p).startsWith(normP(dir.path) + '\\'), () => `${dirWord(dir.name)} is in ${dirWord(n.name)} now`);
}
async function libBring(paths, n) {
    const d = await libFileOp(() => invoke('library_bring', { paths, dest: n.path }), p => paths.some(x => normP(p) === normP(x) || normP(p).startsWith(normP(x) + '\\')),
        d => [d.moved && `${plural(d.moved, 'file')} moved`, d.copied && `${plural(d.copied, 'file')} copied`].filter(Boolean).join(', ') + ` to ${dirWord(n.name)}`);
    if (!d || !(d.moved + d.copied)) return;
    const names = new Set(paths.map(p => normP(n.path + '\\' + lastPart(p))));
    await resync(true);
    libSelect(lib.filter(r => placesOf(r).some(p => names.has(normP(p.video_path)))).map(r => r.id)); libTiles().find(t => libSel.has(tileId(t)))?.scrollIntoView({ block: 'nearest' });
}
async function libUndo() {
    if (!(await invoke('library_can_undo').catch(() => false))) { toast('Nothing to undo in the library.'); return; }
    const open = normP(cur?.info?.video_path);   // (which files it is, only Rust knows: the open video is let go in any case)
    const d = await libFileOp(() => invoke('library_undo'), p => !!open && normP(p) === open, d => d.moved && !d.dir ? `${plural(d.moved, 'video')} moved back` : d.what[0].toUpperCase() + d.what.slice(1));
    // (bug hunt F46) Rust's sentence names the folder or the file: in censored mode a plain one stands in
    if (d && !d.dir && !d.moved && d.what) toast(czHas('folders') || czHas('names') ? 'The last change in the library is undone.' : d.what);
    if (d && (d.changed || []).length < d.moved) resync(true);
}
function bindLibX() {
    bindLibTree();
    $('#f-lib').addEventListener('pointerdown', libBandBegin);
    $('#f-lib').addEventListener('contextmenu', e => { if (e.target.closest('.tile, button, input')) return; e.preventDefault(); const n = libF.dirs.length === 1 ? libTree.nodes.get(libF.dirs[0]) : null; treeMenu(n, e.clientX, e.clientY); });
    $('#ls-play').onclick = () => tileAction(libSelRows(), 'play');
    $('#ls-upd').onclick = () => lqUpdate(libSelRows());
    $('#ls-lq').onclick = () => tileAction(libSelRows(), 'lq');
    $('#ls-move').onclick = e => { const b = e.currentTarget.getBoundingClientRect(); openMoveMenu(libSelRows(), b.left, { up: b.top }); };
    $('#ls-more').onclick = e => { const b = e.currentTarget.getBoundingClientRect(); openTileMenu(libSelRows(), b.left, { up: b.top }); };
    $('#ls-x').onclick = () => libSelect([]);
    $('#lf-stop').onclick = () => { invoke('library_files_stop').catch(() => {}); $('#lf-t').textContent = 'Stopping…'; };
    listen('library-files', p => {
        if (!libOp) return;
        $('#lib-files').classList.remove('hidden');
        const pct = p.all ? Math.round(p.done / p.all * 100) : 0;
        $('#lf-t').innerHTML = `${p.n > 1 ? `${p.i + 1} of ${p.n} · ` : ''}<span class="cz">${esc(p.name)}</span> · ${pct} %`;
        $('#lf-b').style.width = (p.n ? (p.i + pct / 100) / p.n * 100 : 0) + '%';
    });
    if (T) {
        T.event.listen('tauri://drag-enter', e => libExtDrag(e.payload));
        T.event.listen('tauri://drag-over', e => libExtDrag(e.payload));
        T.event.listen('tauri://drag-leave', () => { extPaths = []; libHoverEnd(); });
    }
}
