'use strict';
/* 1.162.0 – the style in edit's "Fill a part › steamybeatscript" (the user's pick B "this video's style first", `mockup/beat settings
   (2026-12-22)`): it starts like the video's own script, with everything that has (What Beat adds, what Beat saw); the name is a menu as in gen,
   only to pick. The sliders wait behind *Adjust* and count for this part only. Styles are saved and sorted in gen. Picking one before
   1.162.0 threw away what the script had besides the style. The looks are gen's own (stylemenu.css). */
const es = { menu: false, pop: false, fold: true, find: '' };
const ES_ROWS = ['shape', 'density', 'evenness', 'sensitivity', 'freq_lo'];
const ES_VIDEO = 'Like this video’s script';
/** the video's own script, when it's made for the toy edit writes for */
const esVideo = () => { const k = edKind(), a = cur?.auto; return a && (a.toy || k) === k ? a : null; };
function esList() {
    const k = edKind(), v = esVideo();
    return [...(v ? [{ id: 'video', name: ES_VIDEO, say: v.bar ? 'Hero' : styleNow()?.name || 'its own settings' }] : []), ...BUILT_STYLES.map(([key, name, say]) => ({ id: 'built:' + key, name, say })), ...myStyles().filter(s => styleVer(s, k)).map(s => ({ id: 'own:' + styleId(s), name: s.name, say: '', s }))];
}
/** the settings this part is made with, from here on: { on, at (as picked), p (as moved) } */
function esPick(id) {
    const k = edKind(), v = esVideo(), base = v || { ...autoDefaults(k), toy: k };
    ed.ap = { ...(id === 'video' ? base : styleOnto(base, id, k)), toy: k }; ed.apOn = id; ed.apAt = { ...ed.ap };
}
function esStart() {
    if (esVideo()) return esPick('video');
    const k = edKind(), d = defaultStyleFor(k); esPick(d && (d.built || styleVer(d, k)) ? d.built ? 'built:' + d.built : 'own:' + styleId(d) : 'built:balanced');
}
const esNow = () => esList().find(s => s.id === ed.apOn) || null;
const esDiffs = () => !ed.ap || !ed.apAt ? [] : styleRowDiffs(ed.ap, ed.apAt).filter(d => ES_ROWS.includes(d.key) && !(d.key === 'sensitivity' && (ed.ap.shape || 'rhythm') === 'rhythm'));
const esLayer = () => { let l = $('#es-layer'); if (!l) { l = document.createElement('div'); l.id = 'es-layer'; document.body.append(l); } return l; };
function esMenu() {
    const all = esList(), q = es.find.trim().toLowerCase(), l = all.filter(s => !q || s.name.toLowerCase().includes(q)), own = l.filter(s => s.s), mine = all.filter(s => s.s), def = S.auto_style_default?.vibrate;
    const row = s => `<div class="sty-row${ed.apOn === s.id ? ' on' : ''}" data-es="pick" data-id="${s.id}" role="button" tabindex="0"><b>${esc(s.name)}</b>${s.s ? def === s.name ? `<small class="es-def">${ssIc('i-star')} new videos</small>` : '' : `<small>${esc(s.say)}</small>`}</div>`;
    const part = (t, x, n = 0) => x.length ? `<div class="sty-lab">${t}${n ? `<em>${n}</em>` : ''}</div>` + x.map(row).join('') : '';
    return `${mine.length > 7 ? `<div class="sty-find">${ssIc('i-search')}<input class="s-input sty-q" placeholder="Find a style…" value="${esc(es.find)}" aria-label="Find a style" spellcheck="false" autocomplete="off"></div>` : ''}
        <div class="sty-scroll">${part('This video', l.filter(s => s.id === 'video'))}${part('Built in', l.filter(s => s.id.startsWith('built:')))}${part('Yours', own, mine.length)}${!l.length ? '<p class="sty-none">No style with that name.</p>' : !mine.length ? '<div class="sty-lab">Yours</div><p class="sty-none">None yet. You save styles in gen.</p>' : ''}</div>
        <p class="sty-none es-foot">Save, rename, sort and share styles in <b>gen</b>.</p>`;
}
function esDraw() {
    const box = $('#es-sty'), layer = esLayer(); if (!box) return;
    if (!ed.ap || $('#ed-auto').classList.contains('hidden')) { es.menu = es.pop = false; layer.innerHTML = ''; return; }
    const n = esNow(), d = esDiffs(), ch = d.length; if (!ch) es.pop = false;
    $('#ed-auto').classList.toggle('es-fold', es.fold);
    box.innerHTML = `<div class="sty-top"><button class="sty-now${es.menu ? ' open' : ''}${ch ? ' ch' : ''}" data-es="menu" aria-expanded="${es.menu}" aria-label="Style for this part: ${esc(n?.name || 'your own settings')}"><i class="sty-dot${ch || !n ? ' ch' : ''}"></i><b>${esc(n?.name || 'Your own settings')}</b><span class="sty-chev">${ssCh('down')}</span></button>${ch ? `<button class="sty-link sty-chg${es.pop ? ' on' : ''}" data-es="pop" aria-expanded="${es.pop}">${ch} change${ch > 1 ? 's' : ''}</button>` : ''}</div>
        <div class="sty-bar"><span class="sty-say">${ch ? 'changed, for this part only' : n?.id === 'video' ? 'as the rest of the video · ' + esc(n.say) : n?.s ? 'yours, as saved' : n ? 'built in · ' + esc(n.say) : ''}</span><span class="grow"></span>${ch ? `<button class="s-btn s-btn-ghost" data-es="back">${SS_BACK}Back</button>` : ''}<button class="sty-link es-adj" data-es="fold" aria-expanded="${!es.fold}">${es.fold ? 'Adjust' : 'Hide'}</button></div>`;
    if ((es.menu || es.pop) && !box.offsetParent) es.menu = es.pop = false;
    const q = document.activeElement?.closest?.('#es-layer .sty-q') ? document.activeElement.selectionStart : null, top = layer.querySelector('.sty-scroll')?.scrollTop || 0;
    layer.innerHTML = ''; if (!es.menu && !es.pop) return;
    layer.innerHTML = es.menu ? `<div class="sty-menu sty-float">${esMenu()}</div>` : `<div class="sty-pop sty-float"><div class="sty-pop-h">Changed since “${esc(n?.name || '')}”</div><div class="sty-scroll">${d.map(x => `<div class="sty-diff"><span>${esc(x.name)}</span><small>${esc(x.was)} → <b>${esc(x.now)}</b></small><button class="sty-more" data-es="undo" data-id="${x.key}" aria-label="Put ${esc(x.name)} back">${SS_BACK}</button></div>`).join('')}</div></div>`;
    ssPlace(layer.firstChild, box.querySelector('.sty-now'), 0, box); layer.querySelector('.sty-scroll').scrollTop = top;
    if (q != null) { const i = layer.querySelector('.sty-q'); if (i) { i.focus(); i.setSelectionRange(q, q); } }
}
function bindEdStyle() {
    const box = $('#es-sty'), layer = esLayer(), shut = () => { es.menu = es.pop = false; es.find = ''; };
    const act = (a, id) => {
        if (a === 'menu') { const on = !es.menu; shut(); es.menu = on; } else if (a === 'pop') { const on = !es.pop; shut(); es.pop = on; }
        else if (a === 'pick') { shut(); esPick(id); } else if (a === 'fold') { shut(); es.fold = !es.fold; }
        else if (a === 'back') { shut(); esDiffs().forEach(d => d.back()); } else if (a === 'undo') esDiffs().find(d => d.key === id)?.back();
        edAutoShow();
    };
    for (const el of [box, layer]) {
        el.addEventListener('click', e => { const b = e.target.closest('[data-es]'); if (b) { e.preventDefault(); act(b.dataset.es, b.dataset.id); } });
        el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.sty-row')) { e.preventDefault(); e.stopPropagation(); act('pick', e.target.dataset.id); } });
    }
    layer.addEventListener('input', e => { if (e.target.classList.contains('sty-q')) { es.find = e.target.value; esDraw(); } });
    document.addEventListener('pointerdown', e => { if ((es.menu || es.pop) && !e.target.closest('#es-layer, #es-sty')) { shut(); esDraw(); } }, true);
    addEventListener('keydown', e => { if (e.key === 'Escape' && (es.menu || es.pop)) { e.preventDefault(); e.stopPropagation(); shut(); esDraw(); } }, true);
    addEventListener('resize', () => { if (es.menu || es.pop) esDraw(); });
    document.addEventListener('scroll', e => { if ((es.menu || es.pop) && e.target.nodeType === 1 && !e.target.closest('#es-layer') && e.target.contains(box)) { shut(); esDraw(); } }, true);
}
