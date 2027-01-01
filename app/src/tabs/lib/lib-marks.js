// steamylib's marks (1.85.0, Road No135, the user's picks "A, A, A" in mockup/stars, watch later, saved searches (2026-12-13)):
// stars – the favourite's star grows to five (1 or more = a favourite; the ones from before have 3) · watch later (a clock in the
// corner) and not seen yet (a dot before the name; played once = seen, or marked by hand) · saved searches as your own chips under
// the bar. Stars, later and seen live in library.db by the video's key; the saved searches are this PC's (localStorage, like the view).

const isSeen = r => r.seen_mark === 1 || (r.seen_mark !== 2 && r.plays > 0);
const LM_STARS = [['3', '3 and more'], ['4', '4 and more'], ['5', '5 stars']];

/** the tile's corner: five stars (one shows until you point at it, or as many as it has) and the clock */
function lmCorner(r) {
    const n = r.stars || (r.fav ? 3 : 0);
    return `<span class="fav${n ? ' on' : ''}" role="button" aria-label="Stars" data-n="${n}" title="${n ? `${n} of 5 stars – click a star to change it, the same one again takes them off` : 'How much do you like it? One star or more makes it a favorite'}">${[1, 2, 3, 4, 5].map(s => `<i data-s="${s}"${s <= n ? ' class="y"' : ''}>${icon('i-star')}</i>`).join('')}</span>
            <span class="later${r.later ? ' on' : ''}" role="button" aria-label="Watch later" title="${r.later ? 'Marked for later – click to take it off' : 'Watch later'}">${icon('i-clock')}</span>`;
}
/** a click on the stars: the star you hit; the same number again takes them off. In the list there is one star: on / off */
function lmStarClick(e, row) {
    if (!row) return;
    const s = +(e.target.closest('[data-s]')?.dataset.s || 0), has = row.stars || (row.fav ? 3 : 0);
    const one = $('#grid').classList.contains('list');
    lmStars([row], one ? (has ? 0 : 3) : s === has ? 0 : s || (has ? 0 : 3));
}
async function lmStars(rows, n) {
    try {
        for (const x of rows) {
            await invoke('set_stars', { key: x.key, n });
            lib.filter(l => l.key === x.key).forEach(l => { l.stars = n; l.fav = n > 0; });
            if (cur?.info?.key === x.key) { cur.fav = n > 0; $('#np-fav').classList.toggle('on', n > 0); }
        }
        libResortAt = performance.now();
        renderLibrary();
    } catch (e) { fail(e); }
}
async function lmLater(rows, on = !rows.every(r => r.later)) {
    try {
        for (const x of rows) if (!!x.later !== on) { await invoke('set_later', { key: x.key, on }); lib.filter(l => l.key === x.key).forEach(l => l.later = on); }
        renderLibrary();
    } catch (e) { fail(e); }
}
async function lmSeen(rows, seen = !rows.every(isSeen)) {
    try {
        for (const x of rows) if (isSeen(x) !== seen) { const mark = seen ? 1 : 2; await invoke('set_seen', { key: x.key, mark }); lib.filter(l => l.key === x.key).forEach(l => l.seen_mark = mark); }
        renderLibrary();
    } catch (e) { fail(e); }
}
/** the tile menu's rows */
function lmMenu(rows) {
    const later = rows.every(r => r.later), seen = rows.every(isSeen);
    return [['i-clock', later ? 'Not for later any more' : 'Watch later', () => lmLater(rows, !later)],
            [seen ? 'i-eyeoff' : 'i-eye', seen ? 'Mark as not seen' : 'Mark as seen', () => lmSeen(rows, !seen)]];
}
/** a video played to its end isn't "for later" any more */
function lmEnded() {
    const r = cur?.info && lib.find(x => x.id === cur.info.id);
    if (r?.later) lmLater([r], false);
}

// ---- saved searches: the kinds, the sheet's filters and the search word under a name of your own
let lmSaved = (() => { try { const v = JSON.parse(localStorage.getItem('st-lib-saved') || '[]'); return Array.isArray(v) ? v.filter(s => s && s.name && s.f) : []; } catch (e) { return []; } })();
let lmNaming = null;   // -1 = a new one is being named, i = that one gets a new name
const lmKeep = () => { try { localStorage.setItem('st-lib-saved', JSON.stringify(lmSaved)); } catch (e) {} };
const lmF = s => ({ ...LIB_F0, ...s.f, dirs: [...(s.f.dirs || [])], kinds: [...(s.f.kinds || [])] });
const lmSame = (a, b) => Object.keys(LIB_F0).every(k => Array.isArray(LIB_F0[k]) ? [...(a[k] || [])].sort().join('|') === [...(b[k] || [])].sort().join('|') : (a[k] || '') === (b[k] || ''));
const lmIsOn = s => lmSame(lmF(s), libF) && (s.q || '') === libQ();
function lmSetQ(q) { $('#lib-q').value = q; $('#lib-q-x').classList.toggle('hidden', !q); $('.libsearch').classList.toggle('has', !!q); }
/** a name from what's set: "PMV, Not seen yet, under 10 min" */
function lmWords() {
    const w = [];
    if (libQ()) w.push(libQ());
    for (const k of libF.kinds) w.push((LIB_KINDS.find(x => x[0] === k) || [0, k])[1]);
    if (libF.played) w.push(PLAYED.find(p => p[0] === libF.played)?.[1] || '');
    if (libF.stars) w.push(LM_STARS.find(p => p[0] === libF.stars)?.[1] + (libF.stars === '5' ? '' : ' stars'));
    if (libF.len) w.push(LENGTHS.find(l => l[0] === libF.len)?.[1] || '');
    if (libF.int) w.push(INT_LEVELS.find(l => l[0] === libF.int)?.[1] || '');
    if (libF.tag) w.push(libF.tag);
    for (const k of libF.dirs) w.push(libTree.nodes.get(k)?.name || '');
    return w.filter(Boolean).join(', ').toLowerCase().slice(0, 40) || 'my search';
}
function lmSavedRender() {
    const el = $('#lib-saved'); if (!el) return;
    const later = lib.filter(r => r.later && (libF.hidden || !r.hidden)).length, any = libAnyOn(), onI = lmSaved.findIndex(lmIsOn);
    const show = lmSaved.length || later || libF.played === 'later' || any;
    el.classList.toggle('hidden', !show);
    if (!show) { el.innerHTML = ''; return; }
    // (bug hunt F86) a redraw while a name is being typed (every 4 s during a sync) keeps what was typed and where the caret stood
    const old = lmNaming != null ? $('#ls-name') : null, typed = old ? { v: old.value, a: old.selectionStart, b: old.selectionEnd } : null;
    if (old) old.onblur = null;
    const input = v => `<input class="s-input ls-name" id="ls-name" maxlength="40" value="${esc(typed ? typed.v : v)}" placeholder="A name for it" spellcheck="false">`;
    el.innerHTML = `<span class="ls-l">Yours</span>`
        + (later || libF.played === 'later' ? `<button class="lk ls-later${libF.played === 'later' ? ' on' : ''}" id="ls-later" title="The videos you marked for later">${icon('i-clock')}Watch later <i>${later}</i></button>` : '')
        + lmSaved.map((s, i) => lmNaming === i ? input(s.name) : `<button class="lk ls-s${i === onI ? ' on' : ''}" data-i="${i}" ><span class="cz-f">${esc(s.name)}</span> <i>${libFiltered(lmF(s), s.q || '').length}</i><span class="ls-del" data-i="${i}" role="button" aria-label="Delete this saved search">×</span></button>`).join('')
        + (lmNaming === -1 ? input(lmWords()) : any && onI < 0 ? `<button class="lk ls-add" id="ls-add" title="Keep what's set now (kinds, filters, search word) under a name. It fills itself: a new video that fits shows up there.">＋ Save this search</button>` : '');
    $('#ls-later') && ($('#ls-later').onclick = () => { libF = { ...libF, played: libF.played === 'later' ? '' : 'later' }; saveLibView(); renderLibrary(); });
    $('#ls-add') && ($('#ls-add').onclick = () => { lmNaming = -1; lmSavedRender(); });
    $$('#lib-saved .ls-s').forEach(b => {
        const i = +b.dataset.i, s = lmSaved[i];
        b.onclick = e => {
            // (1.121.0, feedback 005 point 24, the user: "how can i delete a saved search?") the × on the chip
            if (e.target.closest('.ls-del')) { const gone = lmSaved.splice(i, 1)[0]; if (lmIsOn(gone)) { libF = { ...LIB_F0 }; lmSetQ(''); saveLibView(); } lmKeep(); renderLibrary();
                toast(`Saved search “${gone.name}” deleted.`); return; }
            if (lmIsOn(s)) { libF = { ...LIB_F0 }; lmSetQ(''); } else { libF = lmF(s); lmSetQ(s.q || ''); }
            saveLibView(); renderLibrary(); $('#f-lib').scrollTop = 0;
        };
        b.oncontextmenu = e => {
            e.preventDefault();
            libMenu([['i-tag', 'Rename…', () => { lmNaming = i; lmSavedRender(); }],
                any && !lmIsOn(s) && ['i-refresh', 'Update to what’s shown now', () => { lmSaved[i] = { ...s, f: { ...libF }, q: libQ() }; lmKeep(); renderLibrary(); }],
                '-', ['i-trash', 'Delete this saved search', () => { lmSaved.splice(i, 1); lmKeep(); renderLibrary(); }, '', 'tm-del']], e.clientX, e.clientY);
        };
    });
    const inp = $('#ls-name');
    if (inp) {
        const done = keep => {
            if (lmNaming == null) return;
            const name = inp.value.trim(), at = lmNaming; lmNaming = null;
            if (keep && name) { if (at === -1) lmSaved.push({ name, f: { ...libF }, q: libQ() }); else if (lmSaved[at]) lmSaved[at].name = name; lmKeep(); }
            lmSavedRender();
        };
        inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
        inp.onblur = () => done(true);
        inp.focus(); if (typed) inp.setSelectionRange(typed.a, typed.b); else inp.select();
    }
}
