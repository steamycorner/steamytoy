'use strict';
// 1.36.0 – the mini steamylib (No 39, the user picked "B · List"): steamylib as a narrow list beside the player, so the next
// video is one click away without leaving the player. The user, 2026-12-05: "Just have two button on each side that closes one or
// the other" – the button at the left end of the bar under the video folds this list, the one at the right end the sidebar.
// Open by default, remembered (st-minilib). Its own folder, search and filter (steamylib's own filters stay as they are).
// A click opens the video; while a script is being made openVideo asks first (confirmLeaveAuto), as everywhere.
let mlF = localStorage.getItem('st-ml-f') || '', mlDir = localStorage.getItem('st-ml-dir') || '';
// 1.37.0 (feedback 003-07: "mini lib: i need to be able to have the same sort functions"): its own sort, the same choices as steamylib
let mlSort = localStorage.getItem('st-ml-sort') || '', mlRev = localStorage.getItem('st-ml-rev') === '1';
const ML_MAX = 300;
const ML_WORD = { classic: 'steamybeatscript', pro: 'steamyproscript', joi: 'steamyjoiscript', fun: 'Funscript', fix: 'steamyfixscript', hero: 'steamyheroscript' };   // (bug hunt F46: a Hero script said "undefined")

// 1.78.0 (the user, 2026-12-12: "we only need the mini lib in vibe and not in gen"): the list lives in the vibe tab. Since 1.88.0 it's the
// lower part of vibe's column (vibecol.js): B or the button at the end of the player's bar folds the whole column (st-minilib). A small
// window shows the toy, and a button there swaps in the list.
const mlNarrow = matchMedia('(max-width: 1249px)');
const mlWant = () => localStorage.getItem('st-minilib') !== '0';
function setMiniLib(on, persist = true) {
    if (persist) try { localStorage.setItem('st-minilib', on ? '1' : '0'); } catch (e) {}
    $('#v-fun').classList.toggle('mlib-on', on && inVibe);
    const b = $('#fun-lib');
    b.classList.toggle('on', !on);
    b.title = on ? 'Hide the column (B)' : 'Show the column (B)';
    b.setAttribute('aria-label', on ? 'Hide the column' : 'Show the column');
    if (persist) vcPlace();
    if (on) renderMiniLib();
    requestAnimationFrame(drawHeat);
}
function toggleMiniLib() { if (!inVibe) { if ($('#v-fun').classList.contains('on')) msg('The list of videos is in vibe'); return; } setMiniLib(!mlWant()); }

/** what the list shows: not hidden, in the folder, the search, the filter; in steamylib's order */
function mlRows() {
    const q = $('#ml-q').value.trim().toLowerCase(), m = mlDir ? libTree.members.get(mlDir) : null, hide = upPairs().hide;
    const rows = lib.filter(r => !r.hidden && !hide.has(r.id) && (!m || m.has(r.id))
        && (!q || r.name.toLowerCase().includes(q) || tagsOf(r).some(t => t.toLowerCase().includes(q)))
        && (!mlF || (mlF === 's' ? !!r.script_path : !r.script_path)));
    const by = { name: (a, b) => a.name.localeCompare(b.name), duration: (a, b) => b.duration - a.duration, plays: (a, b) => b.plays - a.plays, last: (a, b) => b.last_played - a.last_played,
        intensity: (a, b) => (b.script_path ? b.speed : -2) - (a.script_path ? a.speed : -2) };
    rows.sort(by[mlSort || $('#lib-sort')?.value] || ((a, b) => b.added - a.added));
    if (mlRev) rows.reverse();
    return rows;
}
const mlCur = r => !!cur?.info && r.key === cur.info.key;
function mlRow(r) {
    const k = r.script_path ? heatKind(r) : '';
    return `<button class="ml-v${mlCur(r) ? ' cur' : ''}" data-id="${r.id}"><span class="thumb ml-th">${r.thumb_path ? `<img loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}${r.duration ? `<i>${fmt(r.duration)}</i>` : ''}</span>`
        + `<span class="ml-tx"><span class="ml-n cz">${esc(r.name)}</span><small>${k ? `<b data-k="${k}"></b>${ML_WORD[k]}` : 'No script'} · ${r.plays ? r.plays + '× played' : 'new'}</small>${k ? stripHtml(r) : ''}</span>${plChip(r)}</button>`;
}
/** the folders: each source folder and the folders right inside it */
function mlDirs() {
    const sel = $('#ml-dir'), all = lib.filter(r => !r.hidden).length, opt = (k, name, n, pad) => `<option value="${esc(k)}"${k === mlDir ? ' selected' : ''}>${pad}${esc(name)} · ${n}</option>`;
    if (mlDir && !libTree.nodes.has(mlDir)) mlDir = '';
    sel.innerHTML = opt('', 'All videos', all, '') + libTree.roots.map(n => opt(n.key, n.name, libTree.members.get(n.key)?.size || 0, '')
        + n.children.map(c => opt(c.key, c.name, libTree.members.get(c.key)?.size || 0, '   ')).join('')).join('');
}
function renderMiniLib() {
    vcList($('#v-col').classList.contains('list'));
    if (!$('#v-fun').classList.contains('mlib-on') || !libLoaded) return;
    mlDirs();
    $$('#ml-fl button').forEach(b => b.classList.toggle('on', b.dataset.f === mlF));
    $('#ml-sort').value = mlSort || $('#lib-sort')?.value || 'added'; $('#ml-rev span').textContent = mlRev ? '↑' : '↓';
    const rows = mlRows();   // (1.129.0: Play later became the playlist Watch later, in the column's own tab)
    $('#ml-sc').innerHTML = (rows.length ? rows.slice(0, ML_MAX).map(r => mlRow(r)).join('') : '<p class="ml-none">Nothing here. Another folder, or a shorter search?</p>')
        + (rows.length > ML_MAX ? `<p class="ml-none">${rows.length - ML_MAX} more: search to find them</p>` : '');
    $('#ml-n').innerHTML = `<b>${rows.length}</b> video${rows.length === 1 ? '' : 's'}`;
    $('#ml-sc .cur')?.scrollIntoView({ block: 'nearest' });
}
/** only the "playing" mark moves (a new video opened) */
function mlMark() {
    if (!$('#v-fun').classList.contains('mlib-on')) return;
    $$('#ml-sc .ml-v').forEach(b => { const r = lib.find(x => x.id === +b.dataset.id); b.classList.toggle('cur', !!r && mlCur(r)); });
    $('#ml-sc .ml-v.cur')?.scrollIntoView({ block: 'nearest' });
}
function bindMiniLib() {
    $('#fun-lib').onclick = toggleMiniLib;
    let t = 0; $('#ml-q').oninput = () => { clearTimeout(t); t = setTimeout(renderMiniLib, 150); };
    $('#ml-dir').onchange = e => { mlDir = e.target.value; try { localStorage.setItem('st-ml-dir', mlDir); } catch (_) {} renderMiniLib(); };
    $('#ml-sort').oninput = e => { mlSort = e.target.value; try { localStorage.setItem('st-ml-sort', mlSort); } catch (_) {} renderMiniLib(); };
    $('#ml-rev').onclick = () => { mlRev = !mlRev; try { localStorage.setItem('st-ml-rev', mlRev ? '1' : '0'); } catch (_) {} renderMiniLib(); };
    $('#ml-fl').onclick = e => { const b = e.target.closest('button'); if (!b) return; mlF = b.dataset.f; try { localStorage.setItem('st-ml-f', mlF); } catch (_) {} renderMiniLib(); };
    $('#ml-open').onclick = () => show('lib');
    const sc = $('#ml-sc');
    sc.onclick = async e => {
        const b = e.target.closest('.ml-v'); if (!b) return;
        if (e.target.closest('.pl-plus')) { plToggleIn(+b.dataset.id); return; }   // (1.129.0: All videos adds to the playlist shown)
        if (typeof gpLeaveOk === 'function' && !mlCur(lib.find(r => r.id === +b.dataset.id) || {}) && !(await gpLeaveOk())) return;   // (1.69.0 B1: a draft first)
        openVideo({ id: +b.dataset.id });
    };
    sc.oncontextmenu = e => { const b = e.target.closest('.ml-v'); if (!b) return; e.preventDefault(); const r = lib.find(x => x.id === +b.dataset.id); if (r) openTileMenu([r], e.clientX, e.clientY); };
    mlNarrow.addEventListener('change', () => vcList(false));
    setMiniLib(mlWant(), false);
}
