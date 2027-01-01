'use strict';
/* 1.161.0 – the Style section in gen's sidebar (the user: "We need to rework the whole saved style section … It is quite badly design and
   outdated"; the pick: A "the name is the menu" + C's list of changes, `mockup/saved styles (2026-12-22)`). Two rows that never change
   their height: the style that's on (a click drops the list open: pick, ★, rename, sort, share, delete, import), and what you can do with your
   changes. The list and the changes float in #sty-layer, so nothing in the sidebar moves. (1.168.1: Set it for me went out, the user: "the
   presets already are good enough"; the git tag before-set-it-for-me-goes-out has it.) What a style is and does: gen-styles.js. */
/* (1.216.0: treats are gone, a style has two parts) 1.190.0 (TODO 270 + 271, the user: "a rework of styles in combination with helper and Treats. They can become one thing"; the pick: A "one style, two
   doors", `mockup/styles, helper, treats (2026-12-25)`): a style has up to two parts, shown as two chips under its name; the same menu, the same
   Save and Back stand in steamyhelper's tray (ssTrayDraw). Hero has its own list. */
const ssSt = { key: null, menu: false, tray: false, row: null, pop: '', find: '', naming: null, html: '', drag: null };
const ssName = s => styleNamed(s, null, styleWay()), ssKind = () => wayName(styleWay());
/** the three small marks: lit = it's in the style. In the menu a click puts on only that part */
const ssMarks = s => `<span class="sty-pms">${STYLE_PARTS.map(([p, w, ic]) => { const on = hasPart(s, p), id = s.built ? 'built:' + s.built : 'own:' + styleId(s);
    return on ? `<button class="sty-pm in" data-sty="only" data-id="${id}" data-p="${p}" aria-label="Only the ${w} of ${esc(s.name)}">${ssIc(ic)}</button>` : `<span class="sty-pm" aria-hidden="true">${ssIc(ic)}</span>`; }).join('')}</span>`;
/** what counts here: in gen all of it, elsewhere the feel can't change */
const ssDiffs = () => { const d = styleDiffs(); return styleFull() ? d : d.filter(x => x.part !== 'feel'); };
const ssNaming = at => !!ssSt.naming && !ssSt.naming.s && ssSt.naming.at === at;
const ssIc = id => `<svg class="i sty-i" aria-hidden="true"><use href="#${id}"/></svg>`;
const ssCh = d => `<svg class="i sty-i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d === 'up' ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}"/></svg>`;
const SS_BACK = '<svg class="i sty-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
const SS_GRIP = '<svg class="sty-grip" viewBox="0 0 10 16" aria-hidden="true"><circle cx="3" cy="3" r="1.2"/><circle cx="7" cy="3" r="1.2"/><circle cx="3" cy="8" r="1.2"/><circle cx="7" cy="8" r="1.2"/><circle cx="3" cy="13" r="1.2"/><circle cx="7" cy="13" r="1.2"/></svg>';
function ssNameBox() {
    const n = ssSt.naming, hit = !n.s && !!ssName(styleClean(n.val));
    return `<input class="s-input sty-name" maxlength="60" value="${esc(n.val)}" placeholder="Name, e.g. Late night" aria-label="Name of the style" spellcheck="false" autocomplete="off"><button class="s-btn s-btn-primary" data-sty="nameok">${n.s ? 'Rename' : hit ? 'Save over it' : 'Save'}</button><button class="s-btn s-btn-ghost sty-x" data-sty="namex" aria-label="Cancel">${ssIc('i-x')}</button>`;
}
const ssStar = n => { const v = S.auto_style_default?.[starKey(styleWay())]; return !!n && v === (n.s ? n.s.name : n.id); };
/** the name is the menu; the same button in gen's card and in steamyhelper's tray */
const ssNow = (n, d, tray = false) => { const open = ssSt.menu && ssSt.tray === tray, name = n?.name || (tray && !styleFull() ? ssWorn()?.name || 'Styles' : 'Your own settings');
    return `<button class="${tray ? 'sty-tnow' : 'sty-now'}${open ? ' open' : ''}" data-sty="menu"${tray ? ' data-tray="1"' : ''} aria-expanded="${open}" aria-label="Style: ${esc(name)}"><i class="sty-dot${d.length || !n ? ' ch' : ''}"></i><b>${esc(name)}</b>${ssStar(n) ? `<span class="sty-def">${ssIc('i-star')}</span>` : ''}<span class="sty-chev">${ssCh('down')}</span></button>`; };
function ssBody(n, d) {
    const own = !!n?.s, ch = d.length, has = styleHas(n), naming = ssNaming('card');
    const chip = ([p, w, ic]) => { const c = d.filter(x => x.part === p).length; return `<button class="sty-chip${has[p] ? ' in' : ''}${ssSt.pop === 'part:' + p ? ' open' : ''}" data-sty="pop" data-id="part:${p}" aria-expanded="${ssSt.pop === 'part:' + p}" aria-label="${w}${has[p] ? '' : ', not in this style'}${c ? `, ${c} changed` : ''}">${ssIc(ic)}${w}${c ? `<em>${c}</em>` : ''}</button>`; };
    return `<div class="sty-top">${ssNow(n, d)}</div>
        <div class="sty-chips">${naming ? STYLE_PARTS.map(([p, w, ic]) => { const on = ssSt.naming.ticks[p]; return `<button class="sty-chip tick${on ? ' in' : ''}" data-sty="tick" data-id="${p}" aria-pressed="${on}" aria-label="Keep the ${w}">${ssIc(ic)}${w}<u>${on ? '✓' : '–'}</u></button>`; }).join('') : STYLE_PARTS.map(chip).join('')}</div>
        <div class="sty-bar">${naming ? ssNameBox()
            : ch ? `${own ? '<button class="s-btn s-btn-primary" data-sty="save">Save</button>' : ''}<button class="s-btn${own ? '' : ' s-btn-primary'}" data-sty="saveas">Save as new…</button><span class="grow"></span><button class="s-btn s-btn-ghost" data-sty="back">${SS_BACK}Back</button>`
            : !n ? `<span class="sty-say">not saved as a style</span><span class="grow"></span><button class="s-btn s-btn-primary" data-sty="saveas">Save as new…</button>`
            : `<span class="sty-say">${own ? 'yours, as saved' : 'built in · ' + esc(n.say)}</span>`}</div>`;
}
function ssMenu(n) {
    const way = styleWay(), W = wayName(way), q = ssSt.find.trim().toLowerCase(), hit = name => !q || name.toLowerCase().includes(q), all = vibStyles(way), own = all.filter(s => hit(s.name)), last = way === 'fix' && !!fxMine(), built = builtList(way).filter(b => hit(b[1])), def = defaultStyleFor('vibrate', way), first = builtList(way)[0][0], plain = way || 'balanced';
    const worn = !styleFull() && ssWorn(), lit = id => worn ? id === 'own:' + styleId(worn) : n?.id === id;
    return `${all.length > 7 ? `<div class="sty-find">${ssIc('i-search')}<input class="s-input sty-q" placeholder="Find a style…" value="${esc(ssSt.find)}" aria-label="Find a style" spellcheck="false" autocomplete="off"></div>` : ''}
        <div class="sty-scroll">${built.length ? `<div class="sty-lab">${W} · built in</div>` + built.map(([k, name, say]) => { const on = !last && (def?.built || (def ? '' : plain)) === k; return `<div class="sty-row${lit('built:' + k) ? ' on' : ''}" data-sty="pick" data-id="built:${k}" role="button" tabindex="0"><b>${name}</b><small>${esc(say)}</small>${ssMarks(builtStyle(k) || { built: k, name })}<button class="sty-star${on ? ' on' : ''}" data-sty="star" data-id="built:${k}" aria-pressed="${on}" aria-label="New ${W} videos start with ${name}">${ssIc('i-star')}</button></div>`; }).join('') : ''}
        <div class="sty-lab">${W} · yours${all.length ? `<em>${all.length}</em>` : ''}</div>
        ${!all.length ? '<p class="sty-none">None yet. Set a script the way you like it, then save it here.</p>' : !own.length ? '<p class="sty-none">No style with that name.</p>' : own.map(s => ssRow(s, lit('own:' + styleId(s)), all)).join('')}</div>
        <p class="sty-hint">A name puts on all of it. A small mark ${ssIc('i-mark')} puts on only that part, on this video.</p>
        <div class="sty-mfoot"><button class="s-btn" data-sty="saveas">${ssIc('i-plus')}Save what’s on now…</button><button class="s-btn s-btn-ghost" data-sty="import">Import…</button></div>
        <div class="sty-mfoot2"><p class="sty-start">${ssIc('i-star')} New ${W} videos start with <b>${esc(last ? 'the settings you had last' : def?.name || (way ? builtList(way)[0][1] : 'Balanced'))}</b></p></div>`;
}
/** one of yours: grip · name · its parts · ★ · more */
function ssRow(s, on, all) {
    const id = styleId(s), open = ssSt.row === id, i = all.indexOf(s), W = wayName(wayOf(s)), def = S.auto_style_default?.[starKey(wayOf(s))] === s.name;
    return `<div class="sty-row own${on ? ' on' : ''}${open ? ' open' : ''}" data-row="${id}"><span class="sty-grab" data-grab="${id}" aria-hidden="true">${SS_GRIP}</span>
        ${ssSt.naming?.s === s ? ssNameBox() : `<span class="sty-nm" data-sty="pick" data-id="own:${id}" role="button" tabindex="0"><b>${esc(s.name)}</b></span>${ssMarks(s)}<button class="sty-star${def ? ' on' : ''}" data-sty="star" data-id="${id}" aria-pressed="${def}" aria-label="New ${W} videos start with ${esc(s.name)}">${ssIc('i-star')}</button><button class="sty-more${open ? ' on' : ''}" data-sty="row" data-id="${id}" aria-label="More for ${esc(s.name)}" aria-expanded="${open}">${ssIc('i-more')}</button>`}</div>
        ${open ? `<div class="sty-acts"><button data-sty="rename" data-id="${id}">Rename</button><button data-sty="share" data-id="${id}">Share…</button><button data-sty="up" data-id="${id}" ${i ? '' : 'disabled'} aria-label="Move up">${ssCh('up')}</button><button data-sty="down" data-id="${id}" ${i < all.length - 1 ? '' : 'disabled'} aria-label="Move down">${ssCh('down')}</button><span class="grow"></span><button class="danger" data-sty="del" data-id="${id}">${ssIc('i-trash')}Delete</button></div>` : ''}`;
}
function ssDiffPop(n, d) {
    return `<div class="sty-pop-h">Changed since “${esc(n.name)}”</div><div class="sty-scroll">${d.map(x => `<div class="sty-diff"><span>${esc(x.name)}</span><small>${esc(x.was)} → <b>${esc(x.now)}</b></small><button class="sty-more" data-sty="undo" data-id="${esc(x.key)}" aria-label="Put ${esc(x.name)} back">${SS_BACK}</button></div>`).join('')}</div>`;
}
/** a chip's window: what's in that part, what changed since, the way back */
function ssPartPop(n, d, p) {
    const w = partWord(p), nm = n ? esc(n.name) : '', has = styleHas(n)[p], mine = d.filter(x => x.part === p), a = cur.auto, H = helper(), others = n?.s ? STYLE_PARTS.filter(([q]) => hasPart(n.s, q)).length : 0;
    const row = (name, val, x) => `<div class="sty-diff${x ? ' ch' : ''}"><span>${esc(name)}</span><small>${x ? esc(x.was) + ' → ' : ''}<b>${esc(val)}</b></small>${x ? `<button class="sty-more" data-sty="undo" data-id="${esc(x.key)}" aria-label="Put ${esc(name)} back">${SS_BACK}</button>` : ''}</div>`;
    const facts = p === 'feel' ? styleWay() === 'fix' ? FIX_ROWS.filter(r => r[3]).map(([ks, name, say]) => ['fix-' + ks[0], name, say(fixFull(fixFeel()))]) : a.bar ? HERO_ROWS.map(([k, name, say]) => ['hero-' + k, name, say(heroFeel(a))]) : STYLE_ROWS.slice(0, 4).map(([k, name, say]) => [k[0], name, say(a)])
        : p === 'see' ? lookOf() ? [['see-look', 'Look', hlpName(H, true)], ['see-much', 'How much', hlpPct(H.much ?? 1)], ['see-col', 'Colours', hlpColName(H)]] : [['see-look', 'Look', 'none']] : [];
    const rows = facts.map(([k, name, val]) => { const x = mine.find(y => y.key === k); return row(name, x ? x.now : val, x); }).join('') + mine.filter(x => !facts.some(f => f[0] === x.key)).map(x => row(x.name, x.now, x)).join('');
    return `<div class="sty-part-h">${ssIc(STYLE_PARTS.find(x => x[0] === p)[2])}<span class="sty-pop-h">${w}${n ? ` · ${has ? 'in' : 'not in'} “${nm}”` : ''}</span></div>
        ${n && !has ? `<p class="sty-note">This style leaves your ${w} alone.${n.s ? '' : ` Save it as a new one and it’s in.`}</p>` : ''}
        <div class="sty-scroll">${rows}</div>
        <div class="sty-pop-f">${p === 'see' ? '<button class="s-btn" data-sty="tray">Open the helper</button>' : ''}${n?.s && !has && (p !== 'feel' || styleFull()) ? `<button class="s-btn s-btn-primary" data-sty="partin" data-id="${p}">Put it in</button>` : ''}${p === 'feel' && !(n?.s && !has) ? '<span class="sty-note">Change it with the sliders here in the sidebar.</span>' : ''}<span class="grow"></span>${mine.length ? `<button class="s-btn s-btn-ghost" data-sty="backpart" data-id="${p}">${SS_BACK}Back</button>` : n?.s && has && others > 1 ? `<button class="s-btn s-btn-ghost" data-sty="partout" data-id="${p}">Take it out</button>` : ''}</div>`;
}
// ---- the same thing in steamyhelper's tray
/** the style whose helper is on the video (picked by its helper alone, or on a script a style's feel can't go on) */
const ssWorn = () => { const m = /^s-(.+)/.exec(lookOf() ? hlpLookId(helper().look) || '' : ''); return m && !/^b-/.test(m[1]) ? styleById('own:' + m[1]) : null; };
/** what the tray offers: { d: what isn't saved, into: the style Save goes to, add: the style it could go into, loose: a look no style has } */
function ssTrayState() {
    const n = styleNow(), d = ssDiffs(), full = styleFull(), has = styleHas(n), worn = !full && ssWorn();
    if (full && has.see || d.length && !worn) return { n, d, into: n?.s || null };
    if (worn) { const w = lookDiffs(worn.helper); return { n, d: w, into: worn }; }
    if (!lookOf() || !tmOn) return { n, d };
    return { n, d, add: full && n?.s || null, loose: true, moved: hlpState().changed };
}
function ssTrayDraw() {
    if (!hlpOpen() || !cur) return; const r = hlpT.el, t = ssTrayState(), H = helper(), set = (q, h) => { const e = r.querySelector(q); if (e && e._h !== h) e.innerHTML = e._h = h; };
    const naming = ssNaming('tray'), typing = naming && document.activeElement?.classList.contains('sty-name') && r.contains(document.activeElement);
    set('.h2-now', ssNow(t.n, t.d, true) + `<span class="h2-of${t.d.some(x => x.part === 'see') ? ' ch' : ''}">its helper: <b>${esc(!tmOn && !lookOf() ? 'none' : hlpName(H, true))}</b></span>${tmOn ? '' : '<em>off</em><button data-act="on">Switch on</button>'}`);
    if (typing) return; const just = !t.d.length && performance.now() - (hlpT.saved || -9e9) < 2500; if (just) setTimeout(ssTrayDraw, 2600);
    set('.h2-save', naming ? `<span class="sty-pms">${STYLE_PARTS.map(([p, w, ic]) => `<button class="sty-pm${ssSt.naming.ticks[p] ? ' in' : ''}" data-sty="tick" data-id="${p}" aria-pressed="${!!ssSt.naming.ticks[p]}" aria-label="Keep the ${w}">${ssIc(ic)}</button>`).join('')}</span>${ssNameBox()}`
        : t.d.length ? `<em>Not saved · ${partsSay(STYLE_PARTS.map(x => x[0]).filter(p => t.d.some(x => x.part === p)))}</em><button class="s-btn s-btn-ghost" data-sty="back" data-tray="1">Back</button><button class="s-btn s-btn-ghost" data-sty="saveas" data-tray="1">Save as new</button>${t.into ? '<button class="s-btn s-btn-primary" data-sty="save" data-tray="1">Save</button>' : ''}`
        : just ? '<em class="ok">Saved</em>'
        : t.loose ? `${t.moved ? '<em>Not saved · helper</em><button class="s-btn s-btn-ghost" data-act="undo">Back</button>' : ''}<button class="s-btn s-btn-ghost" data-sty="saveas" data-tray="1">Save as new</button>${t.add ? `<button class="s-btn s-btn-primary" data-sty="partin" data-id="see">Put it in “${esc(t.add.name)}”</button>` : ''}` : '');
}
const ssLayer = () => { let l = $('#sty-layer'); if (!l) { l = document.createElement('div'); l.id = 'sty-layer'; document.body.append(l); } return l; };
/** over or under what it belongs to, whichever has the room */
function ssPlace(el, a, w = 0, box = $('#sty')) {
    const r = a.getBoundingClientRect(), c = box.getBoundingClientRect(), W = w || c.width;
    el.style.width = W + 'px'; el.style.left = clamp(w ? r.right - w : c.left, 8, innerWidth - W - 8) + 'px'; el.style.maxHeight = '';
    const below = innerHeight - r.bottom - 12, above = r.top - 60, h = el.offsetHeight, down = h <= below || below >= above, mh = Math.min(h, down ? below : above);
    el.style.maxHeight = mh + 'px'; el.style.top = (down ? r.bottom + 4 : r.top - 4 - mh) + 'px';
}
function ssShut() { ssSt.at = ''; ssSt.menu = ssSt.tray = false; ssSt.row = null; ssSt.pop = ''; ssSt.find = ''; if (ssSt.naming?.s) ssSt.naming = null; }
/** the section as it stands now; called with every change of the script, so it only touches the page when something reads differently */
function ssDraw() {
    const box = $('#sty'), layer = ssLayer(); if (!box) return;
    const c = cur, on = !!styleP(c) && (styleWay(c) === 'fix' || !!c.auto.bar || !c.wantHero);
    if (ssSt.key !== (c?.info?.key || null)) { ssShut(); ssSt.naming = null; ssSt.key = c?.info?.key || null; }
    if (ssSt.tray && !hlpOpen()) ssShut(); if (ssSt.naming?.at === 'tray' && !hlpOpen()) ssSt.naming = null;
    if (!on && !(c && hlpOpen())) { ssShut(); ssSt.naming = null; layer.innerHTML = ''; box.innerHTML = ssSt.html = ''; return; }
    if (on) styleAdopt(); ssTrayDraw();
    const n = styleNow(), d = styleDiffs(); if (!d.length && ssSt.pop === 'diff') ssSt.pop = '';
    // (a name being typed stays under the cursor)
    const typing = document.activeElement?.classList.contains('sty-name') && document.activeElement.isConnected, mine = typing && box.contains(document.activeElement);
    const html = on ? ssBody(n, d) : '';
    if (html !== ssSt.html && !(mine && ssSt.naming)) { box.innerHTML = html; ssSt.html = html; }
    const em = $('#tab-feels-s'); if (em && on && !(c.auto?.handmade && !c.handOk)) em.textContent = (n?.name || 'your own') + (d.length ? ' · changed' : '');
    if ((ssSt.menu && !ssSt.tray || ssSt.pop) && !box.offsetParent && !ssSt.at) ssShut();
    if (typing && !mine && ssSt.naming) return;
    const find = document.activeElement?.classList.contains('sty-q') ? document.activeElement.selectionStart : null, top = layer.querySelector('.sty-scroll')?.scrollTop || 0;
    layer.innerHTML = '';
    if (ssSt.menu) { layer.innerHTML = `<div class="sty-menu sty-float">${ssMenu(n)}</div>`; const a = ssSt.tray ? hlpT.el.querySelector('.sty-tnow') : box.querySelector('.sty-now'); ssPlace(layer.firstChild, a, ssSt.tray ? 380 : 0); if (ssSt.tray) layer.firstChild.style.left = clamp(a.getBoundingClientRect().left, 8, innerWidth - 388) + 'px'; }
    else if (ssSt.pop) { const at = ssSt.at && $(ssSt.at), part = /^part:(.+)/.exec(ssSt.pop)?.[1], a = at || box.querySelector(part ? '.sty-chips' : '.sty-now');
        if (!a) ssSt.pop = ''; else { layer.innerHTML = `<div class="sty-pop sty-float">${part ? ssPartPop(n, d, part) : ssDiffPop(n, d)}</div>`; ssPlace(layer.firstChild, a, at ? 400 : 0); if (at) layer.firstChild.style.left = Math.min(a.getBoundingClientRect().left, innerWidth - 408) + 'px'; } }
    const sc = layer.querySelector('.sty-scroll'); if (sc) sc.scrollTop = top;
    if (find != null) { const q = layer.querySelector('.sty-q'); if (q) { q.focus(); q.setSelectionRange(find, find); } }
}
/** a script from before 1.161.0 whose style is found by its values keeps it from here on (written with its next change) */
function styleAdopt() {
    const a = cur?.auto; if (!a || a.bar || auFlow || a.auto_recipe === 'auto' || a.handmade || oldScript(cur)) return;
    if (a.style?.startsWith('own:') || a.style && a.style_at) return;   // (one that's deleted right now keeps its mark: Undo brings it back)
    const n = styleNow(); if (n) { styleMark(cur, n.id); if (cur.savedAuto && !cur.savedAuto.style) Object.assign(cur.savedAuto, { style: a.style, ...(a.style_at ? { style_at: a.style_at } : {}) }); }
}
function ssFocus() { const i = $('#sty .sty-name') || $('#sty-layer .sty-name') || $('#hlp .sty-name'); if (i) { i.focus(); i.select(); } }
function ssNameOk() {
    const n = ssSt.naming; if (!n) return; ssSt.naming = null; document.activeElement?.blur?.();
    if (n.s) styleRename(n.s, n.val); else styleSaveNew(n.val, n.ticks);
    ssDraw();
}
function ssAct(a, id, data = {}) {
    const s = id ? styleById('own:' + id) : null, tray = !!data.tray || ssSt.tray;
    ssSt.key = cur?.info?.key || null;   // (a clip without a script of ours never drew the card: else its first click would count as another clip and close the menu)
    switch (a) {
        case 'menu': { const t = !!data.tray, on = !ssSt.menu || ssSt.tray !== t; ssShut(); ssSt.menu = on; ssSt.tray = on && t; ssSt.naming = null; break; }
        case 'pop': { const on = ssSt.pop !== id; ssShut(); ssSt.pop = on ? id : ''; break; }
        case 'pick': ssShut(); ssSt.naming = null; stylePick(id); break;
        case 'only': ssShut(); ssSt.naming = null; stylePick(id, data.p); break;
        case 'save': { const w = data.tray && ssTrayState(), n = styleNow(); if (w && w.into) styleSaveInto(w.into, '', styleFull() ? undefined : STYLE_PARTS.map(x => x[0]).filter(p => p !== 'feel' && hasPart(w.into, p))); else if (n?.s) styleSaveInto(n.s); break; }
        case 'saveas': ssShut(); if (!tray && !styleCan()) return; ssSt.naming = { s: null, at: tray ? 'tray' : 'card', val: uniqueStyleName(styleWay() ? 'My ' + ssKind() : 'My style'), ticks: { feel: styleCan(), see: !!helperLook() } }; ssDraw(); ssFocus(); return;
        case 'back': { const w = data.tray && ssTrayState(); ssShut(); if (w && !styleFull()) { w.d.forEach(x => x.back()); hlpBased(); hlpBuild(); } else styleBack(); break; }
        case 'tick': if (ssSt.naming?.ticks) { ssSt.naming.val = document.querySelector('.sty-name')?.value ?? ssSt.naming.val; ssSt.naming.ticks[id] = !ssSt.naming.ticks[id]; document.activeElement?.blur?.(); ssDraw(); ssFocus(); } return;
        case 'tray': ssShut(); if (!hlpOpen()) hlpShow(); break;
        case 'backpart': styleBack(id); break;
        case 'partin': { const n = styleNow(); if (n?.s) stylePartIn(n.s, id); ssSt.pop = ''; break; }
        case 'partout': { const n = styleNow(); ssSt.pop = ''; if (n?.s) stylePartOut(n.s, id); break; }
        case 'undo': styleBackOne(id); break;
        case 'row': ssSt.row = ssSt.row === id ? null : id; ssSt.naming = null; break;
        case 'rename': ssSt.row = null; ssSt.naming = { s, val: s.name }; ssDraw(); ssFocus(); return;
        case 'nameok': ssNameOk(); return;
        case 'namex': ssSt.naming = null; break;
        case 'star': styleStar(id?.startsWith('built:') ? builtStyle(id.slice(6)) : s); break;
        case 'share': ssSt.row = null; styleShare(s); break;
        case 'up': styleMove(s, -1); break; case 'down': styleMove(s, 1); break;
        case 'del': ssSt.row = null; styleDelete(s); break;
        case 'import': ssShut(); ssDraw(); importStyle(null).then(ssDraw); return;
    }
    ssDraw();
}
function bindStyles(P) {
    try { Object.keys(localStorage).filter(k => k.startsWith('st-best-')).forEach(k => localStorage.removeItem(k)); } catch (_) {}   // (1.168.1: what Set it for me had learned goes with it)
    const layer = ssLayer(), box = $('#sty');
    const click = e => { const b = e.target.closest('[data-sty]'); if (!b || b.disabled) return; e.preventDefault(); if (ssSt.drag?.live) return; const t = ssSt.tray || !!b.closest('#hlp'); if (!P() && !styleCan() && !t && b.dataset.sty !== 'menu') return; ssAct(b.dataset.sty, b.dataset.id, { ...b.dataset, ...(b.closest('#hlp') ? { tray: 1 } : {}) }); };
    const input = e => {
        const t = e.target;
        if (t.classList.contains('sty-q')) { ssSt.find = t.value; ssDraw(); }
        else if (t.classList.contains('sty-name') && ssSt.naming) { ssSt.naming.val = t.value; const ok = t.parentElement.querySelector('[data-sty="nameok"]'); if (ok && !ssSt.naming.s) ok.textContent = ssName(styleClean(t.value)) ? 'Save over it' : 'Save'; }
    };
    const key = e => {
        if (e.target.classList.contains('sty-name')) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); ssNameOk(); } else if (e.key === 'Escape') { ssSt.naming = null; e.target.blur(); ssDraw(); } return; }
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-sty]')) { e.preventDefault(); e.stopPropagation(); ssAct(e.target.dataset.sty, e.target.dataset.id, e.target.dataset); }
    };
    ssSt.bind = el => { el.addEventListener('click', click); el.addEventListener('input', input); el.addEventListener('keydown', key); }; ssSt.bind(box); ssSt.bind(layer); if (hlpT.el) ssSt.bind(hlpT.el);
    const open = () => ssSt.menu || ssSt.pop;
    document.addEventListener('pointerdown', e => { if (open() && !e.target.closest('#sty-layer, #sty [data-sty], #hlp [data-sty], [data-sl="pop"], #toast, .s-menu')) { ssShut(); ssDraw(); } }, true);
    // (before the sheet's own Esc: one press closes one thing)
    addEventListener('keydown', e => { if (e.key !== 'Escape' || !open() || e.target.classList?.contains('sty-name')) return; e.preventDefault(); e.stopPropagation(); if (ssSt.row) ssSt.row = null; else ssShut(); ssDraw(); }, true);
    addEventListener('resize', () => { if (open()) ssDraw(); });
    document.addEventListener('scroll', e => { if (open() && e.target.nodeType === 1 && !e.target.closest('#sty-layer') && e.target.contains(box)) { ssShut(); ssDraw(); } }, true);
    // sorting: pull a row by its grip onto another one
    layer.addEventListener('pointerdown', e => { const g = e.target.closest('[data-grab]'); if (g && !e.button) { e.preventDefault(); ssSt.drag = { id: g.dataset.grab, y: e.clientY, live: false }; } });
    document.addEventListener('pointermove', e => {
        const d = ssSt.drag; if (!d) return;
        if (!d.live) { if (Math.abs(e.clientY - d.y) < 5) return; d.live = true; ssSt.row = null; document.documentElement.classList.add('sty-drag'); }
        const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('#sty-layer [data-row]')?.dataset.row;
        if (to && to !== d.id) { styleMove(styleById('own:' + d.id), styleById('own:' + to)); ssDraw(); }
        layer.querySelector(`[data-row="${d.id}"]`)?.classList.add('drag');
    });
    const drop = () => { if (!ssSt.drag) return; document.documentElement.classList.remove('sty-drag'); setTimeout(() => { ssSt.drag = null; ssDraw(); }, 0); };
    document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
}
