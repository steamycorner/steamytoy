'use strict';
// 1.129.0 (Road R135, the user's pick 1 in mockup/ideas (2026-12-18) tab 11: "this is way better. I pick 1."): playlists instead of
// "What plays next". Only vibe plays them (the user: "Playlist should only be a thing in vibe"): vibe's column has two tabs, *Playlist*
// (what plays, in its order) and *All videos* (the library's short list, where you add from). From a playlist into gen "it should not
// continue with the next clip": there a clip plays alone, and back in vibe the playlist goes on. The library adds by dragging a clip
// onto a playlist in the sidebar that slides over, or right click → Add to playlist → its name.
// A library video is its id, one from Explorer its path. *Watch later* is always the first list: a video leaves it once it played.
// Kept in localStorage `st-pl` = { lists: [{ n, sys, ids }], cur (the list shown), plays: { k, x, at } | null, shuffle, repeat }.
const qRow = x => typeof x === 'string' ? libByPath(x) || { id: x, video_path: x, name: lastPart(x).replace(/\.[^.]+$/, '') } : libById(x);
const qArg = x => typeof x === 'string' ? { path: x } : { id: x };
const PL_NOTE = '<svg class="i pl-note" viewBox="0 0 16 16"><path d="M6 12.5V3.5l7-1.5v9"/><circle cx="4.2" cy="12.5" r="1.8"/><circle cx="11.2" cy="11" r="1.8"/></svg>';
let pl = { lists: [{ n: 'Watch later', sys: 1, ids: [] }], cur: 0, plays: null, shuffle: false, repeat: false };
let plTab = 'pl', plMenu = false, plNaming = -1, plReady = false;
const plOk = x => Number.isFinite(x) || typeof x === 'string';
const plPic = l => l.sys ? icon('i-clock') : PL_NOTE;
function plLoad() {
    try {
        const s = JSON.parse(localStorage.getItem('st-pl') || 'null');
        if (s?.lists?.length && s.lists[0]?.sys) pl = { ...pl, ...s };
        else pl.lists[0].ids = JSON.parse(localStorage.getItem('st-queue') || '[]').filter(plOk);   // (what waited in What plays next goes into Watch later)
    } catch (_) {}
    pl.lists.forEach(l => { l.ids = [...new Set((l.ids || []).filter(plOk))]; l.n = String(l.n || 'Playlist'); });
    if (!pl.lists[pl.cur]) pl.cur = 0;
    // (bug hunt F48) no list "plays" at the start: before, a list from days ago went on, with the toy, after any clip that ended in vibe
    pl.plays = null;
    plTab = localStorage.getItem('st-pl-tab') === 'all' ? 'all' : 'pl';
    plReady = true;
}
/** where the playing one stands in its list (it may have left Watch later already: then where it stood) */
function plIdx() { const p = pl.plays; if (!p) return -1; const i = pl.lists[p.k]?.ids.indexOf(p.x) ?? -1; if (i >= 0) p.at = i; return p.at; }
function plSave() {
    if (!plReady) return;   // (nothing read yet: saving now would forget every list)
    if (libLoaded && lib.length) for (const l of pl.lists) l.ids = l.ids.filter(qRow);   // (a video that's gone leaves every list; before the library is loaded, or when it couldn't be read, all of them look gone: bug hunt B26)
    plIdx();
    try { localStorage.setItem('st-pl', JSON.stringify(pl)); localStorage.setItem('st-pl-tab', plTab); localStorage.removeItem('st-queue'); } catch (_) {}
    nextCheck(); plRender();
}
/** what plays after this one, or null. Shuffle picks once and keeps it until it plays */
function plNextX() {
    const p = pl.plays, l = p && pl.lists[p.k]; if (!l?.ids.length) return null;
    const at = plIdx(), here = l.ids[at] === p.x;
    if (pl.shuffle) {
        if (p.nx != null && l.ids.includes(p.nx) && p.nx !== p.x) return p.nx;
        const rest = l.ids.filter(x => x !== p.x && qRow(x)); if (!rest.length) return null;
        return p.nx = rest[Math.floor(Math.random() * rest.length)];
    }
    let i = here ? at + 1 : at;
    if (i >= l.ids.length) { if (!pl.repeat) return null; i = 0; }
    const x = l.ids[i]; return x === p.x && !pl.repeat ? null : x ?? null;
}
/** a playlist goes on only in vibe */
const plOn = () => inVibe && plNextX() != null;
/** play one of a list; the one before leaves Watch later */
async function plPlay(k, x) {
    const was = pl.plays, L = was && pl.lists[was.k];
    if (L?.sys && was.x !== x) { const i = L.ids.indexOf(was.x); if (i >= 0) L.ids.splice(i, 1); }
    pl.plays = { k, x, at: pl.lists[k].ids.indexOf(x), nx: null }; plSave();
    return queueOpen(x).finally(nextDrop);
}
function playNextInQueue() {
    const x = plNextX();
    if (x == null) {
        // (bug hunt F48) Watch later's last video has no "next" that would take it out: it leaves the list when it has played to its end
        const p = pl.plays, L = p && pl.lists[p.k];
        if (L?.sys && video().ended) { const i = L.ids.indexOf(p.x); if (i >= 0) L.ids.splice(i, 1); pl.plays = null; if (typeof plRender === 'function') plRender(); }
        plSave(); return Promise.resolve(false);
    }
    if (gpOpen()) { msg('Export the draft or throw it away first'); return Promise.resolve(false); }   // (1.80.1: the playlist waits too)
    return plPlay(pl.plays.k, x);
}
/** play it now: in steamyedit and steamy4k you stay where you are */
async function queueOpen(x) {
    const at = ['edit', 'k4', 'fix'].find(v => $('#v-' + v).classList.contains('on'));
    const ok = await openVideo({ ...qArg(x), autoplay: true, stay: !!at });
    if (ok && at) show(at);
    return ok;
}
/** into a list (k = its number, or 'new'): at the end, or `first` = right after the one that plays. How many were new */
function plAddTo(k, list, first = false) {
    list = [...new Set(list.filter(plOk))]; if (!list.length) return 0;
    if (k === 'new') { pl.lists.push({ n: 'New playlist', ids: list }); pl.cur = pl.lists.length - 1; plNaming = pl.cur; plSave();
        toast(`A new playlist with ${list.length === 1 ? 'this video' : `these ${list.length} videos`}. Name it in vibe.`, 4000); return list.length; }
    const l = pl.lists[+k]; if (!l) return 0;
    const add = list.filter(x => first || !l.ids.includes(x));
    if (first) { l.ids = l.ids.filter(x => !add.includes(x)); const at = pl.plays?.k === +k ? plIdx() + 1 : 0; l.ids.splice(Math.max(0, at), 0, ...add); }
    else l.ids.push(...add);
    plSave();
    const one = list.length === 1 ? czName(qRow(list[0])?.name || 'This video') : `${list.length} videos`;
    toast(add.length ? `Added to ${l.n}. It plays in vibe.` : `${one} ${list.length === 1 ? 'is' : 'are'} already in ${l.n}`, 3000);   // (bug hunt F46: both are set as plain text, so esc() showed &amp; for &)
    if (add.length) { const p = $('#qpill'); p.classList.remove('new'); void p.offsetWidth; p.classList.add('new'); }
    return add.length;
}
/** the old door (dragging onto the pill, Play these one after another): Watch later */
const queueAdd = (list, first = false) => plAddTo(0, list, first);
/** several at once from the library: they go first into Watch later, and it plays from the first */
function plPlayMany(ids) { const l = pl.lists[0]; l.ids = [...ids, ...l.ids.filter(x => !ids.includes(x))]; pl.cur = 0; pl.plays = null; return plPlay(0, ids[0]); }
/** censored mode covers the names you gave, never *Watch later* (1.185.0) */
const plCz = l => l.sys ? '' : 'cz';
const plSecs = l => l.ids.reduce((a, x) => a + (qRow(x)?.duration || 0), 0);

// ------------------------------------------------------------------ the pill: outside vibe it only says that a playlist waits there
function plPill() {
    const pill = $('#qpill'), box = $('#queuebox'); if (!pill) return;
    const p = pl.plays, l = p && pl.lists[p.k], nx = l ? plNextX() : null, wait = !inVibe && nx != null;
    pill.classList.toggle('empty', !wait); pill.classList.toggle('pl-wait', wait);
    $('#np-queue').innerHTML = wait ? `${PL_NOTE}<span id="np-queue-t"><span class="${plCz(l)}">${esc(l.n)}</span> · waits in vibe</span>` : `${icon('i-queue')}<span id="np-queue-t">Watch later</span>`;
    if (!wait) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const r = qRow(nx), i = l.ids.indexOf(nx), gen = $('#v-fun').classList.contains('on');
    box.innerHTML = `<b><span class="${plCz(l)}">${esc(l.n)}</span> waits in vibe</b><p>${gen ? 'You took this video into gen. Here it plays alone: when it ends, nothing else starts.' : 'Here a video plays alone: when it ends, nothing else starts.'}</p>
        <p>Back in vibe the playlist goes on${r ? ` with <i class="cz">${i + 1} · ${esc(r.name)}</i>` : ''}.</p><div class="row"><button class="s-btn s-btn-primary" id="pl-back">← back to vibe</button><button class="s-btn s-btn-ghost" id="pl-forget">Forget the playlist</button></div>`;
    $('#pl-back').onclick = () => { closePops(); show('play'); };
    $('#pl-forget').onclick = () => { closePops(); pl.plays = null; plSave(); };
}

// ------------------------------------------------------------------ vibe's column: Playlist | All videos
function plRender() {
    plPill();
    const box = $('#pl-box'); if (!box) return;
    if (!pl.lists[pl.cur]) pl.cur = 0;
    const k = pl.cur, l = pl.lists[k], all = plTab === 'all', p = pl.plays, at = p?.k === k ? plIdx() : -1;
    $('#v-col')?.classList.toggle('pl-all', all);
    $('#pl-tabs').innerHTML = `<button data-t="pl" class="${all ? '' : 'on'}">Playlist<b>${l.ids.length}</b></button><button data-t="all" class="${all ? 'on' : ''}">All videos</button>`;
    const tg = `<button class="s-btn s-btn-icon pl-tg${pl.shuffle ? ' on' : ''}" data-a="shuffle" aria-label="Shuffle">${icon('i-shuffle')}</button><button class="s-btn s-btn-icon pl-tg${pl.repeat ? ' on' : ''}" data-a="repeat" aria-label="Repeat">${icon('i-loop')}</button>`;
    const name = plNaming === k ? `<input class="s-input pl-name" id="pl-name" value="${esc(l.n)}" maxlength="40" aria-label="The playlist's name">`
        : `<button class="s-btn pl-sw" data-a="menu">${plPic(l)}<span class="${plCz(l)}">${esc(l.n)}</span><em>▾</em></button>`;
    const secs = plSecs(l);
    const sel = `<div class="pl-sel${plMenu ? '' : ' hidden'}">${pl.lists.map((q, i) => `<div class="pl-o${i === k ? ' on' : ''}"><button data-p="${i}">${plPic(q)}<span class="${plCz(q)}">${esc(q.n)}</span><em>${q.ids.length}</em></button>${q.sys ? '' : `<button class="pl-ed" data-ren="${i}" aria-label="Rename">✎</button><button class="pl-ed" data-del="${i}" aria-label="Delete the playlist">×</button>`}</div>`).join('')}<button class="new" data-p="new"><b>＋</b><span>New playlist</span></button></div>`;
    const rows = !l.ids.length ? `<p class="pl-empty">Nothing in it yet. ${all ? '' : 'Add videos from All videos, or drag a clip onto it in the library.'}</p>`
        : `<div class="pl-ll">${l.ids.map((x, n) => { const r = qRow(x), on = n === at && p.x === x;
            return `<div class="pl-v${on ? ' on' : n < at ? ' was' : ''}" data-n="${n}"><i class="pl-grip">⋮⋮</i><b>${on ? '▶' : n + 1}</b><span class="thumb pl-th">${r?.thumb_path ? `<img loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}</span><span class="nm"><span class="cz">${esc(r?.name || '?')}</span><small>${on ? 'playing now' : r?.duration ? fmt(r.duration) : ''}</small></span><button class="pl-x" aria-label="Take it out">×</button></div>`; }).join('')}</div>`;
    const end = `<p class="pl-end">${pl.repeat ? 'After the last one it starts again.' : 'After the last one it stops.'}${l.sys ? ' A video leaves this list once it played.' : ''}</p>`;
    box.innerHTML = `<div class="pl-head">${name}<small>${all ? 'gets what you add' : `${l.ids.length} video${l.ids.length === 1 ? '' : 's'}${secs ? ' · ' + fmt(secs) : ''}`}</small><span class="grow"></span>${all ? '' : tg}${sel}</div>`
        + (all ? '' : rows + (l.ids.length ? end : '') + `<button class="s-btn pl-add" data-t="all">＋ Add videos</button>`);
    const inp = $('#pl-name');
    if (inp) { inp.focus(); inp.select();
        const done = keep => { if (plNaming < 0) return; const v = inp.value.trim(); if (keep && v) pl.lists[plNaming].n = v; plNaming = -1; plSave(); };
        inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
        inp.onblur = () => done(true); }
    if (all) renderMiniLib();
}
/** the ＋ add / ✓ in it on a row of All videos */
const plChip = r => plTab !== 'all' ? '' : (x => `<span class="pl-plus${x ? ' in' : ''}">${x ? '✓ in it' : '＋ add'}</span>`)(pl.lists[pl.cur]?.ids.some(x => x === r.id || x === r.video_path));
function plToggleIn(id) {
    const l = pl.lists[pl.cur], i = l.ids.indexOf(id);
    if (i < 0) l.ids.push(id);
    else if (pl.plays?.k === pl.cur && pl.plays.x === id) { toast('It plays right now. It can leave once another one plays.'); return; }
    else l.ids.splice(i, 1);
    plSave();
}
function bindPlaylist() {
    plLoad();
    const box = $('#pl-box');
    $('#pl-tabs').onclick = e => { const t = e.target.closest('[data-t]'); if (!t) return; plTab = t.dataset.t; plMenu = false; plSave(); };
    box.onclick = async e => {
        const a = e.target.closest('[data-a]')?.dataset.a, t = e.target.closest('[data-t]'), s = e.target.closest('.pl-sel [data-p]'), ren = e.target.closest('[data-ren]'), del = e.target.closest('[data-del]'), x = e.target.closest('.pl-x'), v = e.target.closest('.pl-v');
        if (a === 'shuffle') { pl.shuffle = !pl.shuffle; if (pl.plays) pl.plays.nx = null; }
        else if (a === 'repeat') pl.repeat = !pl.repeat;
        else if (a === 'menu') { plMenu = !plMenu; plRender(); return; }
        else if (ren) { plMenu = false; pl.cur = +ren.dataset.ren; plNaming = pl.cur; }
        else if (del) {
            const i = +del.dataset.del, l = pl.lists[i]; plMenu = false;
            const ok = await askPop({ title: `Delete the playlist ${l.n}?`, body: '<p>The videos stay in your library.</p>', btns: [['', 'Cancel'], ['yes', 'Delete it', true]] });
            if (ok !== 'yes') { plRender(); return; }
            pl.lists.splice(i, 1);
            if (pl.plays?.k === i) pl.plays = null; else if (pl.plays?.k > i) pl.plays.k--;
            if (pl.cur >= i) pl.cur = Math.max(0, pl.cur - 1);
            // (bug hunt F53) a name field that was open follows its list, or closes with it
            if (plNaming === i) plNaming = -1; else if (plNaming > i) plNaming--;
        }
        else if (s) { plMenu = false; if (s.dataset.p === 'new') { pl.lists.push({ n: 'New playlist', ids: [] }); pl.cur = pl.lists.length - 1; plNaming = pl.cur; plTab = 'all'; } else pl.cur = +s.dataset.p; }
        else if (t) { plTab = t.dataset.t; }
        else if (x && v) { const n = +v.dataset.n, l = pl.lists[pl.cur]; if (pl.plays?.k === pl.cur && l.ids[n] === pl.plays.x) return; l.ids.splice(n, 1); }
        else if (v) { if (plMoved) { plMoved = false; return; } if (typeof gpLeaveOk === 'function' && !(await gpLeaveOk())) return; plPlay(pl.cur, pl.lists[pl.cur].ids[+v.dataset.n]); return; }
        else { if (plMenu && !e.target.closest('.pl-sel')) { plMenu = false; plRender(); } return; }
        plSave();
    };
    // drag a row up or down: then that's the order
    let d = null, plMoved = false;
    box.addEventListener('pointerdown', e => { const v = e.target.closest('.pl-v'); if (v && !e.target.closest('.pl-x') && e.button === 0) d = { n: +v.dataset.n, y: e.clientY, on: false }; });
    addEventListener('pointermove', e => {
        if (!d) return; if (!d.on && Math.abs(e.clientY - d.y) < 6) return; d.on = plMoved = true;
        const list = $('#pl-box .pl-ll'); if (!list) return;
        const rs = [...list.children]; let to = rs.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; }); if (to < 0) to = rs.length; if (to > d.n) to--;
        if (to !== d.n) { const l = pl.lists[pl.cur], [id] = l.ids.splice(d.n, 1); l.ids.splice(to, 0, id); d.n = to; plRender(); }
        $('#pl-box .pl-ll')?.children[d.n]?.classList.add('lift');
    });
    addEventListener('pointerup', () => { if (d?.on) { plSave(); setTimeout(() => { plMoved = false; }, 0); } d = null; });
    document.addEventListener('pointerdown', e => { if (plMenu && !e.target.closest('.pl-sel, .pl-sw')) { plMenu = false; plRender(); } });
    $('#np-queue').onclick = () => { const p = $('#queuebox'); if ($('#qpill').classList.contains('empty')) return; closePops(p); plPill(); p.classList.toggle('hidden'); };
    plRender();
}

// ------------------------------------------------------------------ the library: the sidebar that slides over while a clip is dragged, and the right click
function plDz() {
    const z = $('#pl-dz'); if (!z) return;
    z.innerHTML = `<p class="sx-gl">Add to a playlist</p><div class="pl-zs">${pl.lists.map((l, i) => `<div class="pl-dzr${l.sys ? ' sys' : ''}" data-p="${i}">${plPic(l)}<span class="nm ${plCz(l)}">${esc(l.n)}</span><span class="ct">${l.ids.length}</span></div>`).join('')}
        <div class="pl-dzr new" data-p="new"><b>＋</b><span class="nm">New playlist</span></div></div><p class="pl-hint">Playlists play in vibe.</p>`;
}
/** the items of the right click's Add to playlist */
function plSubItems(rows) {
    const ids = rows.map(r => r.id);
    return [...pl.lists.map((l, i) => { const has = ids.every(id => l.ids.includes(id));
        return [l.sys ? 'i-clock' : 'i-queue', `<span class="${plCz(l)}">${esc(l.n)}</span>`, () => plAddTo(i, ids), has ? '✓ in it' : String(l.ids.length), has ? 'pl-has' : '']; }),
        '-', ['i-plus', 'New playlist…', () => plAddTo('new', ids)]];
}
