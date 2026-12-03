// steamylib works like the Windows Explorer (1.5.0, user: "We need lib to be like a windows explorer in terms of dragging
// things, selecting them, and using the left sidebar", then: "we have to do that now even. because i cant select folders in
// the left or add more folders"). Loaded before app.js and uses its helpers ($, invoke, lib, S …) once the window runs.
//
//   1 the folder list     2 selecting videos     3 dragging     4 menus     5 what moves files (files.rs does it)
'use strict';

// ------------------------------------------------------------------ 1 the folder list
// your folders with all their subfolders, also empty ones; an Eagle library shows Eagle's own folders (read only)
let eagleTrees = [], libDirs = [];
let libTree = { roots: [], members: new Map(), nodes: new Map() };   // members: node key → Set of video ids (itself and below)
let treeClosed = new Set((() => { try { return JSON.parse(localStorage.getItem('st-libtree-closed') || '[]'); } catch (_) { return []; } })());
let treeEdit = null;    // { key, make } – a folder's name is being typed (make = a new one inside it)
let treeHtml = '', treeAt = '';   // what's drawn · the folder the arrow keys stand on
const normP = p => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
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
    const vis = lib.filter(r => !r.hidden || $('#lib-kind').value === 'hidden');
    for (const root of S.library.folders || []) {
        const nr = normP(root), eagle = /\.library$/i.test(root), info = libDirs.find(d => normP(d.root) === nr);
        const top = node({ key: 'r:' + nr, name: eagle ? lastPart(root).replace(/\.library$/i, '') : lastPart(root), eagle, root: true, path: root, gone: info?.there === false });
        roots.push(top);
        const inRoot = vis.filter(r => normP(r.video_path).startsWith(nr + '\\'));
        inRoot.forEach(r => add(top.key, r.id));
        if (eagle) {
            // Eagle's folders: names and nesting from the library's index, membership from each video's folder ids
            const tree = eagleTrees.find(t => normP(t.path) === nr)?.folders || [], parent = new Map();
            const walk = (fs, into, up) => fs.forEach(f => {
                const n = node({ key: `e:${nr}|${f.id}`, name: f.name, eagle: true }, into);
                into.children.push(n); parent.set(f.id, up);
                walk(f.children || [], n, f.id);
            });
            walk(tree, top, null);
            let loose = false;
            for (const r of inRoot) {
                const ids = (r.folders || '').split(',').filter(id => parent.has(id));
                if (!ids.length) { loose = true; add(`e:${nr}|-`, r.id); continue; }
                for (let id of ids) while (id) { add(`e:${nr}|${id}`, r.id); id = parent.get(id); }
            }
            if (loose) top.children.push(node({ key: `e:${nr}|-`, name: 'Not in an Eagle folder', loose: true, eagle: true }, top));
            // an Eagle folder without a video would only show 0
            const prune = ns => ns.filter(n => { n.children = prune(n.children); const k = (members.get(n.key)?.size || 0) > 0; if (!k) nodes.delete(n.key); return k; });
            top.children = prune(top.children);
        } else {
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
        }
    }
    libTree = { roots, members, nodes };
    if (libLoaded && libF.dirs.some(k => !nodes.has(k))) libF.dirs = libF.dirs.filter(k => nodes.has(k));
}
function renderLibTree() {
    const el = $('#lib-tree');
    $('#v-lib').classList.toggle('notree', !libTreeOn);
    $('#lib-treebtn').classList.toggle('on', libTreeOn);
    if (!libTreeOn) return;
    if (treeEdit && $('#tree-in')) return;   // a name is being typed
    const all = lib.filter(r => !r.hidden || $('#lib-kind').value === 'hidden').length;
    const input = v => `<input class="s-input" id="tree-in" value="${esc(v)}" maxlength="150" spellcheck="false">`;
    const row = (n, depth) => {
        const cnt = libTree.members.get(n.key)?.size || 0, make = treeEdit?.make && treeEdit.key === n.key, kids = n.children.length || make, open = kids && (make || !treeClosed.has(n.key));
        const name = treeEdit && !treeEdit.make && treeEdit.key === n.key;
        return `<li><div class="tn${libF.dirs.includes(n.key) ? ' on' : ''}${n.loose ? ' loose' : ''}${n.gone ? ' gone' : ''}${cnt ? '' : ' none'}" role="treeitem" aria-selected="${libF.dirs.includes(n.key)}" data-k="${esc(n.key)}" style="--d:${depth}">
            <span class="car${kids ? (open ? ' open' : '') : ' none'}" data-t="1"></span>
            ${n.root && n.eagle ? '<span class="eg" title="Eagle library – shows Eagle\'s own folders">E</span>' : icon('i-folder')}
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
function treeKeyOf(path) { const p = normP(path); for (const n of libTree.nodes.values()) if (n.path && !n.eagle && normP(n.path) === p) return n.key; return ''; }
function treeRename(n) { if (!n?.path || n.eagle || n.root) return; treeEdit = { key: n.key }; treeHtml = ''; renderLibTree(); }
function treeNew(n) { if (!n?.path || n.eagle) return; treeEdit = { key: n.key, make: true }; treeHtml = ''; renderLibTree(); }
async function treeRemove(n) {
    if (!n?.path || n.eagle || n.root) return;
    try { await invoke('library_remove_dir', { path: n.path }); if (libF.dirs.includes(n.key)) libF.dirs = n.up ? [n.up.key] : []; await loadLibDirs(); toast(`${dirWord(n.name)} is gone. It was empty.`); } catch (e) { fail(e); }
}
/** one of steamylib's own folders out of the list (the files stay) */
function treeTakeOut(n) {
    const f = S.library.folders.find(x => normP(x) === normP(n.path)); if (!f) return;
    S.library.folders = S.library.folders.filter(x => x !== f);
    S.library.all_video_folders = (S.library.all_video_folders || []).filter(x => x !== f);
    save(); renderSettings(); renderLibrary(); setTimeout(() => resync(true), 300);
    toast(`${dirWord(n.name)} is out of steamylib. The files stay where they are.`, 5000);
}
function treeMenu(n, x, y) {
    if (!n) { libMenu([['i-plus', 'Add a folder…', addFolder]], x, y); return; }
    const all = n.root && !n.eagle && (S.library.all_video_folders || []).some(f => normP(f) === normP(n.path));
    libMenu([
        n.path && !n.eagle && !n.gone && ['i-plus', 'New folder in here…', () => treeNew(n)],
        n.path && !n.eagle && !n.root && ['i-tag', 'Rename…', () => treeRename(n), 'F2'],
        n.path && !n.gone && ['i-folder', 'Show in Explorer', () => invoke('library_reveal', { path: n.path }).catch(fail)],
        n.path && !n.eagle && !n.root && !(libTree.members.get(n.key)?.size) && ['i-trash', 'Remove (only when it’s empty)', () => treeRemove(n)],
        n.root && '-',
        n.root && !n.eagle && [all ? 'i-eyeoff' : 'i-eye', all ? 'Only show videos with a script' : 'Show all its videos', () => {
            const l = S.library.all_video_folders || [], f = S.library.folders.find(x => normP(x) === normP(n.path));
            S.library.all_video_folders = all ? l.filter(x => normP(x) !== normP(n.path)) : [...l, f]; save(); renderSettings(); setTimeout(() => resync(true), 300);
        }],
        n.root && ['i-plus', 'Add another folder…', addFolder],
        n.root && ['i-x', 'Take it out of steamylib', () => treeTakeOut(n), 'files stay'],
    ], x, y);
}
async function addFolder() {
    const f = await invoke('pick_folder');
    if (f) addFolders([f]);
}
function addFolders(list) {
    const fresh = [], here = [];
    for (const f of list) {
        // inside a folder steamylib shows completely: it's there already
        const r = S.library.folders.find(x => normP(f) === normP(x) || (normP(f).startsWith(normP(x) + '\\') && !/\.library$/i.test(x) && (S.library.all_video_folders || []).includes(x)));
        if (r) { here.push(f); continue; }
        S.library.folders.push(f); fresh.push(f);
        // every video it finds, scripted or not – the marks on the tiles tell them apart
        S.library.all_video_folders = [...(S.library.all_video_folders || []), f];
    }
    if (!fresh.length) { const k = here.length && treeKeyOf(here[0]); if (k) treePick(k); toast(here.length ? `${dirWord(lastPart(here[0]))} is in steamylib already` : 'Nothing to add'); return; }
    save(); renderSettings();
    libF.dirs = []; renderLibrary();
    toast(fresh.length === 1 ? `${dirWord(lastPart(fresh[0]))} is in steamylib. Its videos show up as they're found.` : `${fresh.length} folders added. Their videos show up as they're found.`, 5000);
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
        const x0 = e.clientX, w0 = el.offsetWidth; let w = w0;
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
    for (const t of libTiles()) { const on = libSel.has(tileId(t)); if (t.classList.contains('sel') !== on) { t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); } }
    const rows = libSel.size ? libSelRows() : [], bar = $('#lib-selbar');
    bar.classList.toggle('hidden', !rows.length); $('#f-lib').classList.toggle('has-sel', !!rows.length);
    if (!rows.length) return;
    const secs = rows.reduce((a, r) => a + (r.duration || 0), 0);
    $('#ls-t').innerHTML = `<b>${rows.length}</b> video${rows.length === 1 ? '' : 's'}${secs ? ` · ${fmt(secs)}` : ''}`;
    $('#ls-move').classList.toggle('hidden', !libCanMove(rows));
}
/** after the tiles are drawn again: what isn't shown any more isn't selected any more */
function libSelKeep() {
    const there = new Set(libTiles().map(tileId));
    for (const id of libSel) if (!there.has(id)) libSel.delete(id);
    if (!there.has(libAnchor)) libAnchor = null;
    libSelPaint();
}
const libOpen = t => openVideo({ id: tileId(t), resume: t.dataset.resume === '1' });
function bindTile(t) {
    const id = tileId(t), row = () => lib.find(r => r.id === id);
    t.onclick = e => {
        if (performance.now() - libResortAt < 600 || performance.now() - libDragEnd < 300) return;
        if (e.target.closest('.go')) { libOpen(t); return; }
        if (e.shiftKey) { libRange(id, e.ctrlKey); libFocus = id; return; }
        if (!e.ctrlKey && oneClick()) { libOpen(t); return; }
        libSelect([id], e.ctrlKey ? 'toggle' : ''); libAnchor = libFocus = id;
    };
    t.ondblclick = e => { if (!oneClick() && !e.ctrlKey && !e.shiftKey && !e.target.closest('.fav, .more, .tg, .go')) libOpen(t); };
    $q('.fav', t).onclick = e => { e.stopPropagation(); toggleFav(row()); };
    $q('.more', t).onclick = e => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); openTileMenu(menuRows(id), b.left, b.bottom + 4); };
    t.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openTileMenu(menuRows(id), e.clientX, e.clientY); });
    $$('.tg b', t).forEach(b => b.onclick = e => { e.stopPropagation(); libF.tag = b.textContent; saveLibView(); renderLibrary(); });
    t.onfocus = () => { libFocus = id; };
    t.addEventListener('mouseenter', () => { if (!document.body.classList.contains('lib-drag')) startPreview(t); });
    t.addEventListener('mouseleave', () => stopPreview(t));
    t.addEventListener('pointerdown', e => { if (!e.target.closest('.fav, .more, .tg, .go')) libDragBegin(e, { tile: t }); });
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
        if (e.shiftKey) libRange(libFocus); else { libSelect([libFocus]); libAnchor = libFocus; }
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
        case ' ': if (libFocus != null) { libSelect([libFocus], 'toggle'); libAnchor = libFocus; } break;
        default: return;
    }
    e.preventDefault();
}

// ------------------------------------------------------------------ 3 dragging
// inside the window with pointer events; out of the window Windows takes over (library_drag_out), and files from Explorer come
// in as Tauri's drag events. What's under the mouse is found the same way for all three.
let libDragOp = null, libDragEnd = 0, libOut = null, libOver = null, libSpring = null;
const libCanMove = rows => rows.some(r => r.source === 'folder') && [...libTree.nodes.values()].some(n => n.path && !n.eagle && !n.gone);
const driveOf = p => (String(p).replace(/\//g, '\\').match(/^([a-z]:|\\\\[^\\]+\\[^\\]+)/i) || [''])[0].toLowerCase();
/** where a drop at this spot would go. what = { rows } | { dir } | { paths } */
function libTarget(x, y, what) {
    const el = document.elementFromPoint(x, y); if (!el) return null;
    const tn = el.closest('#lib-tree .tn[data-k]');
    if (tn) {
        const n = libTree.nodes.get(tn.dataset.k); if (!n) return null;
        if (!n.path || n.eagle || n.gone) return { el: tn, node: n, no: n.eagle ? 'Eagle’s folders are changed in Eagle' : 'This folder isn’t there right now' };
        if (what.dir) { const a = normP(what.dir.path), b = normP(n.path); if (b === a || b.startsWith(a + '\\') || what.dir.up?.key === n.key) return { el: tn, node: n, no: '' }; }
        if (what.rows && !what.rows.some(r => r.source === 'folder')) return { el: tn, node: n, no: 'Videos from Eagle stay in Eagle' };
        return { kind: 'dir', el: tn, node: n };
    }
    if (what.dir) return null;
    if (el.closest('#lib-tree') && what.paths) return { kind: 'tree', el: $('#lib-tree') };
    if ((lqOpen() && el.closest('#lq')) || el.closest('#lib-batch')) return { kind: 'lq', el: lqOpen() ? $('#lq') : $('#lib-batch') };
    if (what.rows) {
        const tab = el.closest('.tab');
        if (tab?.dataset.view === 'k4' || tab?.dataset.view === 'fun') return { kind: tab.dataset.view, el: tab };
        return null;
    }
    // files from Explorer onto the videos, while one folder is open: into that folder
    if (el.closest('#f-lib')) { const n = libF.dirs.length === 1 && libTree.nodes.get(libF.dirs[0]); if (n?.path && !n.eagle && !n.gone) return { kind: 'dir', el: $('#f-lib'), node: n }; }
    return null;
}
function libSay1(what, t) {   // the words at the mouse
    const n = what.dir ? (czHas('folders') ? 'a folder' : what.dir.name) : what.rows ? (what.rows.length === 1 ? czName(what.rows[0].name) : `${what.rows.length} videos`) : what.paths.length === 1 ? czName(lastPart(what.paths[0])) : `${what.paths.length} files`;
    if (t?.kind === 'dir') return `${what.paths && driveOf(what.paths[0]) !== driveOf(t.node.path) ? 'Copy' : 'Move'} to ${czHas('folders') ? 'this folder' : t.node.name}`;
    if (t?.kind === 'lq') return `${n} – let go: into the queue`;
    if (t?.kind === 'k4') return `${n} → steamy4k`;
    if (t?.kind === 'fun') return `▶ ${n}`;
    if (t?.kind === 'tree') return 'Add to steamylib';
    return t?.no || n;
}
function libHover(x, y, what) {
    const t = libTarget(x, y, what), key = t && t.kind ? t.kind + (t.node?.key || '') : '';
    if (libOver?.el && libOver.el !== t?.el) libOver.el.classList.remove('drop-here', 'drop-on');
    if (t?.kind) t.el.classList.add(t.kind === 'lq' && lqOpen() ? 'drop-on' : 'drop-here');
    // a closed folder opens when you wait over it, like in Explorer
    if (key !== libOver?.key) {
        clearTimeout(libSpring);
        if (t?.node?.children.length && treeClosed.has(t.node.key)) libSpring = setTimeout(() => { treeToggle(t.node.key, true); libHover(x, y, what); }, 700);
        // 1.6.0 – the queue opens the same way (user: "how do i drag clips into a queue quickly?")
        else if (t?.kind === 'lq' && !lqOpen()) libSpring = setTimeout(() => { if (!libOver) return; lqToggle(true, false); libHover(x, y, what); }, 450);
    }
    const list = $('#lib-tree .lt-list');
    if (list && libTreeOn) { const r = list.getBoundingClientRect(); if (x < r.right && x > r.left) { if (y < r.top + 26) list.scrollTop -= 9; else if (y > r.bottom - 26) list.scrollTop += 9; } }
    libOver = t ? { ...t, key } : null;
    return t;
}
function libHoverEnd() { clearTimeout(libSpring); libOver?.el?.classList.remove('drop-here', 'drop-on'); libOver = null; $('#lib-tree .tn.drop-here')?.classList.remove('drop-here'); $('#lq-ghost').classList.add('hidden'); document.body.classList.remove('lib-drag'); }
function libDragBegin(e, src) {
    if (e.button !== 0 || e.pointerType === 'touch' || (src.dir && (src.dir.root || src.dir.eagle || !src.dir.path))) return;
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
            libDragOp = what; document.body.classList.add('lib-drag'); g.classList.remove('hidden'); tick();
        }
        g.style.left = Math.min(x + 14, innerWidth - g.offsetWidth - 6) + 'px'; g.style.top = Math.min(y + 10, innerHeight - g.offsetHeight - 6) + 'px';
        if (what.rows && T && (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight)) { const rows = what.rows; end(); libDragOut(rows); }
    };
    const end = () => {
        cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true);
        if (what) libDragEnd = performance.now();
        libDragOp = null; libHoverEnd();
    };
    const up = ev => { const w = what, t = w && libTarget(ev.clientX, ev.clientY, w); end(); if (w) libDrop(w, t); };
    const esc = ev => { if (ev.key === 'Escape' && what) { ev.stopPropagation(); end(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
}
/** out of the window: Windows drags the files (they're copied where they're dropped) – and may bring them back in */
async function libDragOut(rows) {
    libOut = rows;
    try { if (await invoke('library_drag_out', { keys: rows.map(r => r.key) }) && libOut) toast(`${rows.length === 1 ? czName(rows[0].name) : rows.length + ' videos'}: copied there, with ${rows.length === 1 ? 'its' : 'their'} scripts`); } catch (e) { fail(e); }
    libDragEnd = performance.now();
    setTimeout(() => { if (libOut === rows) libOut = null; }, 900);
}
async function libDrop(what, t) {
    if (!t) return;
    if (!t.kind) { if (t.no) toast(t.no); return; }
    if (t.kind === 'dir') { if (what.dir) libMoveDir(what.dir, t.node); else if (what.rows) libMoveTo(what.rows, t.node); else libBring(what.paths, t.node); return; }
    if (t.kind === 'lq') { lqToggle(true); const v = what.rows || what.paths.filter(isVideo); if (v.length) lqAddMany(v); else toast('This queue takes mp4, m4v, webm and mov videos.'); return; }
    if (t.kind === 'k4') tileAction(what.rows, 'upscale');
    if (t.kind === 'fun') tileAction(what.rows, 'play');
}
// files from Explorer: where they are over the window, then the drop (the paths come with "dropped")
let extPaths = [], extAt = null;
function libExtDrag(p) {
    if (p?.paths) extPaths = p.paths;
    if (!p?.position) { libHoverEnd(); return; }
    const k = devicePixelRatio || 1; extAt = [p.position.x / k, p.position.y / k];
    if (!$('#v-lib').classList.contains('on') || document.querySelector('.modal.on')) return;
    const what = libOut ? { rows: libOut } : { paths: extPaths }, g = $('#lq-ghost'), t = extPaths.length || libOut ? libHover(...extAt, what) : null;
    g.classList.toggle('hidden', !t);
    if (t) { g.textContent = libSay1(what, t); g.classList.toggle('no', !t.kind); g.style.left = Math.min(extAt[0] + 18, innerWidth - 250) + 'px'; g.style.top = Math.min(extAt[1] + 22, innerHeight - 40) + 'px'; }
}
/** true = steamylib took the drop */
async function libDropped(paths) {
    const at = extAt, out = libOut; libHoverEnd(); extPaths = []; libOut = null;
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
    m.innerHTML = list.map((it, i) => it === '-' ? '<i class="tm-sep"></i>' : `<button data-i="${i}"${it[4] ? ` class="${it[4]}"` : ''}>${icon(it[0])}<span>${it[1]}</span>${it[3] ? `<span class="tm-k">${it[3]}</span>` : ''}</button>`).join('');
    $$('button', m).forEach(b => b.onclick = () => { m.classList.add('hidden'); list[+b.dataset.i][2](); });
    libMenuAt(x, y);
}
function libMenuAt(x, y) {
    const m = $('#tilemenu'); closePops(m); m.classList.remove('hidden');
    m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y?.up != null ? y.up - m.offsetHeight - 6 : y, innerHeight - m.offsetHeight - 8)) + 'px';
}
function openTileMenu(rows, x, y) {
    if (!rows.length) return;
    const r = rows[0], one = rows.length === 1, n = rows.length, go = a => () => tileAction(rows, a, undefined, x, y);
    const inQ = rows.every(r => queue.includes(r.id)), fav = rows.every(r => r.fav), hid = rows.every(r => r.hidden);
    // its steamyscripts: delete one right here (asks first, like in its card)
    const autos = one ? (r.auto_paths || '').split('|').filter(Boolean) : [];
    libMenu([
        ['i-play', one ? 'Play' : `Play these ${n}, one after another`, go('play'), one && !oneClick() ? 'double-click' : ''],
        one && halfWatched(r) && ['i-play', `Continue at ${fmt(r.last_pos)}`, go('resume')],
        ['i-queue', 'Play next', go('next')],
        ['i-plus', inQ ? 'Already in the queue' : 'Add to the queue', go('queue')],
        '-',
        ['i-star', fav ? 'Remove from favorites' : 'Add to favorites', go('fav')],
        ['i-tag', 'Tags…', go('tags')],
        [hid ? 'i-eye' : 'i-eyeoff', hid ? 'Show in the library again' : 'Hide from the library', go('hide')],
        libCanMove(rows) && ['i-folder', 'Move to a folder…', go('move')],
        one && ['i-search', 'Show in Explorer', () => invoke('library_reveal', { path: r.video_path }).catch(fail)],
        '-',
        ['i-up', 'Add to steamy4k', go('upscale')],
        ['i-wave', 'Make steamyscripts – into the queue', go('lq')],
        (autos.length || one && isEdited(r)) && '-',
        one && isEdited(r) && ['i-trash', 'Delete funscript…', () => askDeleteAuto({ key: r.key, id: r.id, path: r.script_path, edited: true, auto: autos.length }), '', 'tm-del'],
        ...autos.map((pth, i) => {
            const lk = scriptLook(pth), nm = pth.split(/[\\/]/).pop().toLowerCase();
            const toy = /(^| )stroke( |\.)/.test(nm) ? 'stroke' : /(^| )vibe( |\.)/.test(nm) ? 'vibe' : '';
            return ['i-trash', `Delete ${lk.pro ? 'steamyproscript' : 'steamyscript'}…`, () => tileAction(rows, 'del', autos[i]), autos.length > 1 ? toy : '', 'tm-del'];
        }),
    ], x, y);
}
async function tileAction(rows, a, path, x = innerWidth / 2 - 130, y = innerHeight / 2 - 120) {
    const r = rows[0], n = rows.length, what = n === 1 ? czName(r?.name) : `${n} videos`; if (!r) return;
    const ids = rows.map(r => r.id);
    if (a === 'tags') return tagEditor(rows, x, y);
    if (a === 'move') return openMoveMenu(rows, x, y);
    if (a === 'del' && path) askDeleteAuto({ key: r.key, id: r.id, path });
    if (a === 'play') { if (n > 1) { queue = [...ids.slice(1), ...queue.filter(q => !ids.includes(q))]; saveQueue(); } openVideo({ id: r.id, autoplay: n > 1 }); }
    if (a === 'upscale') { rows.forEach(k4Add); show('k4'); if (n > 1) toast(`steamy4k: ${n} videos are in the queue`); }
    if (a === 'lq') { lqToggle(true); if (n === 1) lqAdd(r); else lqAddMany(rows); }
    if (a === 'resume') openVideo({ id: r.id, resume: true });
    if (a === 'next') { queue = [...ids, ...queue.filter(q => !ids.includes(q))]; saveQueue(); toast(`Plays next: ${what}`); }
    if (a === 'queue') { const add = ids.filter(id => !queue.includes(id)); queue.push(...add); saveQueue(); if (add.length) toast(`Added to the queue (${queue.length})`); }
    if (a === 'fav') {
        const on = !rows.every(r => r.fav);
        try {
            for (const x of rows) if (x.fav !== on) { await invoke('set_fav', { key: x.key, on }); lib.filter(l => l.key === x.key).forEach(l => l.fav = on); if (cur?.info?.key === x.key) { cur.fav = on; $('#np-fav').classList.toggle('on', on); } }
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
    const walk = (n, d) => { if (n.eagle || n.gone) return; out.push([n, d]); n.children.forEach(c => walk(c, d + 1)); };
    libTree.roots.forEach(n => walk(n, 0));
    const here = rows.every(r => normP(r.video_path).slice(0, normP(r.video_path).lastIndexOf('\\')) === normP(rows[0].video_path).slice(0, normP(rows[0].video_path).lastIndexOf('\\'))) ? normP(rows[0].video_path).slice(0, normP(rows[0].video_path).lastIndexOf('\\')) : '';
    m.innerHTML = `<div class="movebox"><span class="s-label">Move ${rows.length === 1 ? 'this video' : rows.length + ' videos'} to</span>
        <div class="mv-list">${out.map(([n, d], i) => `<button data-i="${i}" style="--d:${d}"${normP(n.path) === here ? ' disabled' : ''}>${icon('i-folder')}<span class="cz-f">${esc(n.name)}</span>${normP(n.path) === here ? '<span class="tm-k">here now</span>' : ''}</button>`).join('')}</div>
        <div class="hint">Scripts, stars and tags come along. <b>Ctrl + Z</b> takes it back.</div></div>`;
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
    const b = document.createElement('button'); b.className = 's-btn t-undo'; b.textContent = 'Undo'; b.title = 'Ctrl + Z in steamylib';
    b.onclick = () => { $('#toast').classList.add('hidden'); libUndo(); };
    $('#toast').append(' ', b);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Runs one change to files: not while a queue works on them, the open video is let go and opened again at its new place, and
 *  everything in this window that knows a path follows. hit(path) = is this file touched? */
async function libFileOp(run, hit, words) {
    if (libOp) { toast('One moment, steamylib is still moving files.'); return null; }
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
    if (back && (d.changed || []).some(c => normP(c.old_path) === back.path) && back.id != null && lib.some(r => r.id === back.id)) await openVideo({ id: back.id, at: back.at, stay: true });
    const left = d.left || [], n = left.length, nm = x => czName(x.replace(/\.[^.]+$/, '')), did = d.moved || d.copied || d.dir;
    const why = n === 1 ? `${nm(left[0][0])} stayed where it is: ${left[0][1]}.` : n ? `${n} stayed where they are: ${[...new Set(left.map(x => x[1]))].slice(0, 2).join(' · ')}.` : '';
    if (did) libSay(`${words(d)}.${why ? ' ' + why : ''}`, !!(d.moved || d.dir) && !d.what, n ? 11000 : 8000); else if (why) toast(why, 7000);
    return d;
}
/** a path or a key changed: the queues, the marker's places, the remembered tabs, the folders in the settings */
function libFollow(d) {
    const by = new Map((d.changed || []).map(c => [c.old_key, c]));
    const tm = tmStore(); let tmNew = false;
    for (const c of by.values()) {
        const t = localStorage.getItem('st-tab-' + c.old_key); if (t) { localStorage.removeItem('st-tab-' + c.old_key); localStorage.setItem('st-tab-' + c.key, t); }
        if (tm[c.old_key]) { tm[c.key] = tm[c.old_key]; if (c.key !== c.old_key) delete tm[c.old_key]; tmNew = true; }
    }
    if (tmNew) try { localStorage.setItem('st-tmark', JSON.stringify(tm)); } catch (_) {}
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
    const paths = new Set(rows.map(r => normP(r.video_path)));
    return libFileOp(() => invoke('library_move', { keys: rows.map(r => r.key), dest: n.path }), p => paths.has(normP(p)), d => `${plural(d.moved, 'video')} moved to ${dirWord(n.name)}`);
}
function libMoveDir(dir, n) {
    return libFileOp(() => invoke('library_move_dir', { path: dir.path, dest: n.path }), p => normP(p).startsWith(normP(dir.path) + '\\'), () => `${dirWord(dir.name)} is in ${dirWord(n.name)} now`);
}
async function libBring(paths, n) {
    const d = await libFileOp(() => invoke('library_bring', { paths, dest: n.path }), () => false,
        d => [d.moved && `${plural(d.moved, 'file')} moved`, d.copied && `${plural(d.copied, 'file')} copied`].filter(Boolean).join(', ') + ` to ${dirWord(n.name)}`);
    if (!d || !(d.moved + d.copied)) return;
    const names = new Set(paths.map(p => normP(n.path + '\\' + lastPart(p))));
    await resync(true);
    libSelect(lib.filter(r => names.has(normP(r.video_path))).map(r => r.id)); libTiles().find(t => libSel.has(tileId(t)))?.scrollIntoView({ block: 'nearest' });
}
async function libUndo() {
    if (!(await invoke('library_can_undo').catch(() => false))) { toast('Nothing to undo in steamylib.'); return; }
    const open = normP(cur?.info?.video_path);   // (which files it is, only Rust knows: the open video is let go in any case)
    const d = await libFileOp(() => invoke('library_undo'), p => !!open && normP(p) === open, d => d.moved && !d.dir ? `${plural(d.moved, 'video')} moved back` : d.what[0].toUpperCase() + d.what.slice(1));
    if (d && !d.dir && !d.moved && d.what) toast(d.what);
    if (d && (d.changed || []).length < d.moved) resync(true);
}
function bindLibX() {
    bindLibTree();
    $('#f-lib').addEventListener('pointerdown', libBandBegin);
    $('#f-lib').addEventListener('contextmenu', e => { if (e.target.closest('.tile, button, input')) return; e.preventDefault(); const n = libF.dirs.length === 1 ? libTree.nodes.get(libF.dirs[0]) : null; treeMenu(n, e.clientX, e.clientY); });
    $('#ls-play').onclick = () => tileAction(libSelRows(), 'play');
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
