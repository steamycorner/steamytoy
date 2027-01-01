'use strict';
/* 1.162.0 – What Beat adds (the user's pick A "one line that opens a list", `mockup/beat settings (2026-12-22)`): the card is one line that says
   how many are on; a click drops the list open with what each one does and why some wait. The switches themselves (`#au-adds [data-plain]`)
   stay in the page, unseen: a pinned one stands in the list as a row of its own. What a switch does: `addsRow`, `addsTurn`,
   `eyesTurn` in gen.js; the names are `PLAIN_NAMES` in gen-styles.js. */
const BA_ROWS = [['every', 'song', 'more hits: every beat, not every other'], ['between', 'song', 'speeds up when the song does'], ['wild', 'song', 'beat 1 of a bar hits biggest'],
    ['cuts', 'video', 'a hit on every cut, fast cuts go wild'],
    ['ladder', 'video', 'stronger hits the more is shown'], ['spikes', 'video', 'a full hit when something comes into view'], ['pace', 'video', 'fast action snappier, slow motion calmer']];
const ba = { open: false, key: null, html: '' };
const baSees = p => p?.eyes !== false && !!(p?.look || p?.show);
const baCan = (k, p = cur?.auto) => !PL_EYES.includes(k) || baSees(p), baOn = (k, p = cur?.auto) => baCan(k, p) && !(p?.plain || []).includes(k);
const baLayer = () => { let l = $('#ba-layer'); if (!l) { l = document.createElement('div'); l.id = 'ba-layer'; document.body.append(l); } return l; };
/** why three of them wait, and the button that ends it */
function baWhy() {
    const can = eyFor(cur), busy = cur.eyesBusy;
    return `<div class="ba-why"><span>${busy ? esc($('#au-eyes span')?.textContent || 'Watching…') : aiHidden() ? 'Three need <b>Use AI</b>. It’s off in Settings.' : !can ? 'Three need two small AIs that watch and listen.' : 'Three need <b>Watch the video</b>. It’s off.'}</span>${busy || aiHidden() ? '' : `<button class="s-btn" data-ba="${can ? 'eyes' : 'get'}">${can ? 'Switch it on' : 'Get them'}</button>`}</div>`;
}
function baMenu(p) {
    const group = (g, t) => { const l = BA_ROWS.filter(r => r[1] === g);
        return `<div class="sty-lab">${t}<em>${l.filter(r => baOn(r[0], p)).length} of ${l.length}</em></div>${g === 'video' && !baSees(p) ? baWhy() : ''}` + l.map(([k, , does]) => { const can = baCan(k, p), on = baOn(k, p), up = olPinned('plain-' + k);
            return `<div class="ba-row${can ? '' : ' off'}" data-ba="turn" data-id="${k}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(PLAIN_NAMES[k])}"><span class="ba-t"><b>${esc(PLAIN_NAMES[k])}</b><small>${can ? esc(does) : 'waits for Watch the video'}</small></span><button type="button" class="pin-b${up ? ' on' : ''}" data-ba="pin" data-id="${k}" aria-pressed="${up}" aria-label="${up ? 'Unpin' : 'Pin'} ${esc(PLAIN_NAMES[k])}">${PIN_SVG}</button><span class="s-switch${on ? ' s-on' : ''}" aria-hidden="true"><i></i></span></div>`; }).join(''); };
    return `<div class="ba-bar"><span class="sty-pop-h">On top of the song’s own hits</span><span class="grow"></span><button class="sty-link" data-ba="all">All on</button><button class="sty-link" data-ba="none">All off</button></div><div class="sty-scroll">${group('song', 'From the song')}${group('video', 'From the video')}</div>`;
}
/** the line, and the list while it's open; called with every change of the script (addsRow) */
function baDraw() {
    const box = $('#ba-now'), layer = baLayer(), p = cur?.auto; if (!box) return;
    if (ba.key !== (cur?.info?.key || null)) { ba.open = false; ba.key = cur?.info?.key || null; }
    if (!p || p.bar || $('#au-adds-card').classList.contains('hidden')) { ba.open = false; layer.innerHTML = ''; box.innerHTML = ba.html = ''; return; }
    const n = BA_ROWS.filter(r => baOn(r[0], p)).length, wait = baSees(p) ? 0 : PL_EYES.length;
    const html = `<button class="sty-now ba-now${ba.open ? ' open' : ''}" data-ba="menu" aria-expanded="${ba.open}" aria-label="What Beat adds: ${n} of ${BA_ROWS.length} on"><i class="sty-dot${n ? '' : ' ch'}"></i><b>${n ? `${n} of ${BA_ROWS.length} on` : 'All off'}</b><span class="ba-sum">${!n ? 'the song alone' : wait ? `${wait} wait for Watch the video` : n === BA_ROWS.length ? 'everything' : ''}</span><span class="sty-chev">${ssCh('down')}</span></button>`;
    if (html !== ba.html) { const f = box.contains(document.activeElement); box.innerHTML = ba.html = html; if (f) box.firstChild.focus({ preventScroll: true }); }
    if (ba.open && !box.offsetParent) { ba.open = false; return baDraw(); }
    const top = layer.querySelector('.sty-scroll')?.scrollTop || 0, at = layer.contains(document.activeElement) ? document.activeElement : null, was = at && [at.dataset.ba, at.dataset.id];
    layer.innerHTML = ''; if (!ba.open) return;
    layer.innerHTML = `<div class="sty-menu sty-float ba-menu">${baMenu(p)}</div>`; baPlace(layer.firstChild, box);
    layer.querySelector('.sty-scroll').scrollTop = top;
    if (was) layer.querySelector(`[data-ba="${was[0]}"]${was[1] ? `[data-id="${was[1]}"]` : ''}`)?.focus({ preventScroll: true });
}
/** over or under its line; without the room for all nine it opens beside the sidebar */
function baPlace(m, box) {
    ssPlace(m, box.firstChild, 0, box); const sc = m.querySelector('.sty-scroll');
    if (m.scrollHeight <= m.clientHeight + 2 && sc.scrollHeight <= sc.clientHeight + 2) return;
    const side = $('#fun-studio').getBoundingClientRect(), W = Math.min(360, side.left - 16); if (W < 260) return;
    Object.assign(m.style, { maxHeight: innerHeight - 72 + 'px', width: W + 'px', left: side.left - W - 6 + 'px' });
    m.style.top = clamp(box.getBoundingClientRect().top - 40, 60, Math.max(60, innerHeight - m.offsetHeight - 12)) + 'px';
}
function baAct(a, k) {
    const p = cur?.auto; if (!p || auFlow && a !== 'menu') return;
    switch (a) {
        case 'menu': ba.open = !ba.open; break;
        case 'turn': addsTurn(k); return;
        case 'pin': olPin('plain-' + k); break;
        case 'eyes': { const t = setInterval(() => { if (ba.open) baDraw(); }, 400); eyesTurn().finally(() => { clearInterval(t); baDraw(); }); break; }
        case 'get': ba.open = false; openAiPop(); break;
        case 'all': addsAll([]); return;
        case 'none': addsAll(BA_ROWS.map(r => r[0])); toast('All off: Beat writes from the song alone', 4000); return;
    }
    baDraw();
}
function bindAdds() {
    const box = document.createElement('div'); box.id = 'ba-now'; $('#au-adds').before(box);
    const click = e => { const b = e.target.closest('[data-ba]'); if (!b) return; e.preventDefault(); e.stopPropagation(); baAct(b.dataset.ba, b.dataset.id); };
    const key = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ba-row')) { e.preventDefault(); e.stopPropagation(); baAct('turn', e.target.dataset.id); } };
    const shut = () => { ba.open = false; baDraw(); };
    box.addEventListener('click', click); baLayer().addEventListener('click', click); baLayer().addEventListener('keydown', key);
    document.addEventListener('pointerdown', e => { if (ba.open && !e.target.closest('#ba-layer, #ba-now, #toast')) shut(); }, true);
    addEventListener('keydown', e => { if (e.key === 'Escape' && ba.open) { e.preventDefault(); e.stopPropagation(); shut(); } }, true);
    addEventListener('resize', () => { if (ba.open) baDraw(); });
    document.addEventListener('scroll', e => { if (ba.open && e.target.nodeType === 1 && !e.target.closest('#ba-layer') && e.target.contains(box)) shut(); }, true);
}
