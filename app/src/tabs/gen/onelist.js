'use strict';
/* 1.197.0 (TODO 289, the user's pick "A it is": `mockup/sidebar and all settings (2026-12-27)`) – one list. Every setting of gen has one place, in the
   sidebar itself: six groups by what they answer, no second window any more (before: "Your short list" + All settings, pins.js, shortlist.js,
   sheetlines.js, sideorder.js, gone since then). A closed group shows what you pinned in it, a click on its head shows the rest under a line.
   Nothing opens, folds or moves by itself: only the head's click writes 'st-ol-open-<kind>', only a pin 'st-ol-pins-<kind>', only a drag 'st-ol-order-<kind>'.

   A new setting = its control in gen.html (in any card there) and one line in OL_ROWS. At the start every control moves into its row once; a bookmark
   (.ol-at) stays in its old card, and that card (.ol-src, there but unseen) still says whether the setting is there for this toy and this script. */
const PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4v2H6v-2l4-4z"/><path d="M12 15v6" fill="none"/></svg>';
/** the groups: id, name, its question, the same for a stroker */
const OL_GROUPS = [['strong', 'How strong', 'How strong does it get?'], ['song', 'The song', 'What happens in each part of the song?'],
    ['hit', 'Each hit', 'What does one hit feel like?', 'Each stroke', 'What does one stroke look like?'], ['extras', 'On top', 'What comes on top of the beat?'],
    ['beat', 'On the beat', 'Does it land on the beat?'], ['clip', 'This clip', 'What did steamytoy hear and see?']];
const OL_OWN = { clip: 'this clip', toy: 'your toy · every script' };
/* key: { s: the control (its whole row moves) | els: several, name: a head of its own, val: what stands on its right, help: whose help it takes,
   own: clip · toy, back: what differs from a style (styleDiffs' keys), find: older words for the search, late: only when pinned, note: no setting } */
const olAp = (k, x = {}) => ({ s: `[data-ap="${k}"], [data-ap-seg="${k}"]`, back: [k], ...x });
const olFt = (k, back, x = {}) => ({ s: '#ft-' + k, own: 'toy', back: back ? ['feel-' + back] : [], ...x });
const olMix = (k, x = {}) => ({ s: `.ap-mix-row[data-part="${k}"]`, back: ['mix_' + k, 'spd_' + k], find: 'song parts strength speed', ...x });
const olFx = (id, k, x = {}) => ({ s: '#' + id, back: ['fix-' + k], ...x });   // (1.203.0: Fix's own, beside Beat's of the same name)
const OL_ROWS = {
    strong: {
        'fx-range': olFx('fx-range', 'lo', { find: 'strength weakest strongest' }), 'fx-dyn': olFx('fx-dyn', 'dynamics'), 'fx-grow': olFx('fx-grow', 'grow', { find: 'finale progression' }), 'fx-rest': olFx('fx-rest', 'rest', { find: 'break pause' }),
        'au-range': { s: '#au-range', back: ['floor', 'hero-hi'], find: 'strength weakest strongest waves' }, 'au-dyn': { s: '#au-dyn', back: ['evenness'] },
        'hs': { els: ['#hs-in'], back: ['hero-g'], find: 'harder every section sections climb close hits' },
        'ft-note': { els: ['#ft-shaped', '#ft-pure'], own: 'toy', note: true },
        'ft-str': olFt('str', 'strength'), 'ft-curve': olFt('curve', 'curve'), 'ft-pk': olFt('pk', 'peaks', { find: 'stronger softer peaks' }), 'ft-lw': olFt('lw', 'lows', { find: 'weak parts' }), 'ft-base': olFt('base', 'base_level'), 'ft-quiet': olFt('quiet', 'quiet_below', { find: 'quiet below top above limit' }),
        'ft-follow': olFt('follow', 'follow'), 'ft-fit': olFt('fit', 'speed_fit'), 'ft-lo': olFt('lo'), 'ft-hi': olFt('hi'), 'ft-spd': olFt('spd'), 'ft-fill': olFt('fill', 'fill_range'), 'ft-inv': olFt('inv'),
        'ft-reset': { els: ['#ft-reset'], name: 'Your toy, as it came', own: 'toy', find: 'reset to defaults' },
    },
    song: {
        'recipe': { els: ['#ap-recipes'], name: 'How the song plays', val: '#tab-recipe-s', find: 'recipe as heard slow burn big drops steady rollercoaster edging' },
        'mix-drop': olMix('drop'), 'mix-groove': olMix('groove'), 'mix-build': olMix('build'), 'mix-break': olMix('break'),
        'drop_impact': olAp('drop_impact'), 'build_ramp': olAp('build_ramp'), 'breaks': olAp('breaks'),
        'hd-song': { s: '[data-hm="song"]', back: ['hero-song'] }, 'au-edge': { s: '#au-edge' }, 'hd-edge': { s: '[data-hm="edge"]', back: ['hero-edge'] },
        'rest_min': olAp('rest_min'), 'progression': olAp('progression'), 'hd-finale': { s: '[data-hm="finale"]', back: ['hero-finale'] },
    },
    hit: {
        'fx-shape': olFx('fx-shape', 'shape', { find: 'form fade block spike' }), 'fx-w': olFx('fx-w', 'width', { find: 'width' }), 'fx-soft': olFx('fx-soft', 'soft', { find: 'swell' }), 'fx-busy': olFx('fx-busy', 'busy', { find: 'detail density' }), 'fx-vary': olFx('fx-vary', 'vary'),
        'pattern': { els: ['#au-shape'], name: 'Pattern', back: ['shape'], find: 'how it moves on the beat follow the sound one per beat' },
        'au-dens': { s: '#au-dens', back: ['density'] },
        'beat_shape': olAp('beat_shape', { find: 'shape form' }), 'hd-shape': { s: '#hd-shape', back: ['hero-s'], find: 'form' },
        'hit_soft': olAp('hit_soft', { find: 'hits soft' }), 'hero_width': olAp('hero_width', { find: 'width' }), 'hd-w': { s: '#hd-w', back: ['hero-w'], find: 'width' },
        'stroke_tilt': olAp('stroke_tilt', { find: 'strokes fast down slow down even' }), 'short_fast': olAp('short_fast'),
        'ft-full': olFt('full', 'full_hits'), 'ft-hits': olFt('hits', 'hit_style'), 'ft-first': olFt('first'), 'ft-smo': olFt('smo', 'smoothing'), 'ft-bump': olFt('bump', 'bump_width'), 'ft-pulse': olFt('pulse', 'pulse'),
        'ft-skiph': olFt('skiph', 'skip_holds', { find: 'stay quiet' }), 'ft-hold': olFt('hold', 'hold_secs', { find: 'skip long holds' }), 'ft-shape': olFt('shape'), 'ft-minmove': olFt('minmove', 'min_move'),
    },
    extras: {
        'adds': { els: ['#ba-now'], name: 'What Beat adds', help: '#au-adds-card .pcard-h [data-help]' },
        ...Object.fromEntries(['every', 'between', 'wild', 'cuts', 'ladder', 'spikes', 'pace'].map(k => ['plain-' + k, { s: `#au-adds [data-plain="${k}"]`, back: ['plain-' + k], find: 'what beat adds', late: true }])),
        'cut_accent': olAp('cut_accent'), 'accent': olAp('accent', { find: 'groove' }), 'fills': olAp('fills'), 'variety': olAp('variety'),
    },
    beat: {
        'fx-shift': olFx('fx-shift', 'shift', { find: 'earlier later early late' }),
        'bt-sh': { s: '#bt-sh', els: ['#bt-sec .hd-row'], find: 'earlier later early late shift' }, 'hd-sh': { s: '#hd-sh', els: ['#hd-sec > .hd-row'], find: 'earlier later early late shift' },
        'hd-plays': { s: '#hd-plays' }, 'hd-mine': { els: ['#hd-mine > .hd-p', '#hd-mine > .hd-row'], name: 'Your changes to the beats', val: '#hd-mine-n', find: 'undo' },
        'push_ms': olAp('push_ms'),
        'tempo': { els: ['.tp-in'], name: 'Tempo', help: '#tp-sec .pcard-h [data-help]', find: 'the beat bpm tap half double beat one click' },
        'au-beatai': { s: '#au-beatai', own: 'clip', find: 'beat this' },
        'video-timing': { s: '.stepper #off-m', els: ['#fsec-timing > .field + .hint'], own: 'clip', find: 'offset sync early late' }, 'tcheck': { els: ['#tcheck'], name: 'Is it on the music?', own: 'clip', find: 'check the timing' },
        'toy-timing': { els: ['#tt-name', '#fsec-timing .toytime + .hint', '#tt-cal'], name: 'Toy timing', val: '#tt-v', own: 'toy', find: 'sync test delay' },
    },
    clip: {
        'heard': { els: ['#au-note', '#au-cuts', '#au-map', '#au-legend', '.au-line'], name: 'What it heard', own: 'clip', find: 'song map parts' },
        'saw': { els: ['#saw'], name: 'What it saw', val: '#saw-n', own: 'clip' }, 'au-eyes': { s: '#au-eyes', own: 'clip', back: ['eyes'] },
        'listens': { els: ['#au-pre', '#au-spec', '#au-spec + .au-ends'], name: 'It listens to', val: '#au-freq-v', own: 'clip', back: ['freq_lo'], find: 'what it listens to bass kick voice all sounds it follows' },
        'au-sens': { s: '#au-sens', own: 'clip', back: ['sensitivity'] }, 'ap-layers': { s: '#ap-layers', own: 'clip', back: ['layers'] },
        'layer_kick': olAp('layer_kick', { own: 'clip', find: 'layers' }), 'layer_snare': olAp('layer_snare', { own: 'clip', find: 'layers' }), 'layer_voice': olAp('layer_voice', { own: 'clip', find: 'layers' }),
    },
};
/** what a kind starts with, until you pin something yourself */
const OL_START = { classic: ['au-range', 'au-dyn', 'mix-drop'], hero: ['hd-sh', 'hd-shape', 'hd-w'], fix: ['fx-range', 'fx-dyn', 'fx-shape', 'fx-w', 'ft-str'], fun: [] };
/** (1.203.0, the user, twice: "why are there so little?" · "what about all the sliders?") what stands open until you close or open one yourself */
const OL_OPEN = { fix: ['strong', 'hit'] };
const olOpened = () => olGet('open') || OL_OPEN[ol.kind] || [];
const ol = { rows: new Map(), groups: new Map(), kind: '', sig: '', q: '', only: false, show: '', mark: '', drag: null };

// ---- what's kept
const olGet = (w, k = ol.kind) => { try { const a = JSON.parse(localStorage.getItem(`st-ol-${w}-${k}`) || 'null'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : null; } catch (_) { return null; } };
const olPut = (w, a) => { try { if (a) localStorage.setItem(`st-ol-${w}-${ol.kind}`, JSON.stringify(a)); else localStorage.removeItem(`st-ol-${w}-${ol.kind}`); } catch (_) {} };
/** your pins; from before 1.197.0 the plain ones come along (whole sections can't be pinned any more, there's a group for each) */
function olPins(k = ol.kind) {
    const v = olGet('pins', k); if (v) return v;   // (Fix's new ones too: its two big groups stand open)
    let was = null; try { was = JSON.parse(localStorage.getItem('st-pins-' + k) || 'null'); } catch (_) {}
    const start = OL_START[k] || []; if (!Array.isArray(was)) return [...start];
    const old = was.filter(x => ol.rows.has(x)); return k === 'hero' ? [...new Set([...start, ...old])] : old;   // (Hero's own three stood in a card of their own, beside the pins)
}
const olPinned = k => olPins().includes(k);
const olIsOpen = g => ol.show === g || olOpened().includes(g);

// ---- once, at the start: every control into its row
function olBuild() {
    const st = $('#fun-studio'), box = document.createElement('div'); box.id = 'ol'; box.className = 'ol';
    const ov = $('#ap-over'), tilt = $('.ap-mpick'), sl = q => $(q)?.closest('.au-sl');   // (the curve over its slider, a stroker's three drawings over theirs)
    if (ov) sl('[data-ap="progression"]').querySelector('.rng').before(ov); if (tilt) sl('[data-ap="stroke_tilt"]').querySelector('.rng').before(tilt);
    for (const [g, name, ask] of OL_GROUPS) {
        const s = document.createElement('section'); s.className = 'pcard gl-sec ol-g'; s.dataset.g = g;
        s.innerHTML = `<button type="button" class="pcard-h ol-h" aria-expanded="false"><span>${name}</span><em></em></button><p class="ol-ask">${ask}</p><div class="ol-pin"></div><div class="ol-line"></div><button type="button" class="ol-more"></button><div class="ol-rest"></div>`;
        const G = { id: g, el: s, h: s.firstChild, pin: s.querySelector('.ol-pin'), rest: s.querySelector('.ol-rest'), more: s.querySelector('.ol-more'), seq: [], rows: [] }; let own = '';
        for (const [k, d] of Object.entries(OL_ROWS[g])) {
            const r = olRow(k, d); if (!r) { console.warn('one list: nothing for ' + k); continue; }
            if ((d.own || '') !== own) { own = d.own || ''; if (own) { const l = document.createElement('div'); l.className = 'ol-shelf'; l.dataset.own = own; l.textContent = OL_OWN[own]; G.seq.push(l); G.rest.append(l); } }
            r.g = G; G.seq.push(r.box); G.rows.push(r); G.rest.append(r.box); ol.rows.set(k, r);
        }
        ol.groups.set(g, G); box.append(s);
    }
    for (const c of $$('#fsec-feel, #fsec-timing, #fsec-fxfeel, #au-fine, #au-ctrl > .pcard:not(#pc-feels):not(#hd-places)')) { c.classList.add('ol-src'); c.classList.remove('ft-shut', 'folded'); c.querySelectorAll('.ft-shut').forEach(x => x.classList.remove('ft-shut')); }
    return box;
}
function olRow(k, d) {
    const main = d.s && $(d.s)?.closest('.au-sl, .field, .s-switch, .ap-mix-row'); if (d.s && !main) return null;
    const more = (d.els || []).flatMap(q => $$('#fun-studio ' + q)), els = [...(main ? [main] : []), ...more]; if (!els.length) return null;
    const at = document.createElement('i'); at.className = 'ol-at'; at.hidden = true; (els[0].closest('#au-adds') || els[0]).before(at);
    const box = document.createElement('div'); box.className = 'ol-r'; box.dataset.k = k; if (d.own) box.dataset.own = d.own;
    let into = box, head;
    if (d.name) {   // a head of its own
        const f = document.createElement('div'), help = d.help && $(d.help)?.dataset.help, v = d.val && $(d.val); f.className = 'field ol-made'; f.innerHTML = '<div class="top"><span></span></div>';
        head = f.firstChild; head.firstChild.textContent = d.name; if (help) head.firstChild.dataset.help = help; if (v) { v.classList.add('ol-v'); head.append(v); } box.append(f); into = f;
    }
    into.append(...els);
    const r = { k, d, box, els, at, name: d.name || '', back: d.back || [], has: null };
    if (d.note) { box.classList.add('ol-note'); return r; }
    // the pin, the way back and whose it is, beside the name
    const sw = !head && main?.matches('.s-switch'), mix = !head && main?.matches('.ap-mix-row'); head = head || (sw ? main : mix ? main.querySelector('.ap-mix-l') : box.querySelector('.top')); if (!head) return null;
    const before = sw || mix ? null : [...head.children].find(x => x.matches('b, .note, .au-nud2, .ol-v')) || null;
    if (!r.name) { const c = head.cloneNode(true); c.querySelectorAll('b, .note, .au-nud2, small, input').forEach(x => x.remove()); r.name = c.textContent.replace(/\s+/g, ' ').trim(); }
    const put = h => { const t = document.createElement('template'); t.innerHTML = h; const n = t.content.firstChild; head.insertBefore(n, before); return n; };
    if (d.own) put(`<i class="ol-own">${d.own}</i>`);
    r.b = put(`<button type="button" class="pin-b">${PIN_SVG}</button>`); r.b.onclick = e => { e.preventDefault(); e.stopPropagation(); olPin(k); };
    if (r.back.length) put(`<button type="button" class="sl-back sty-more" data-ol-back="${k}" aria-label="Put ${esc(r.name)} back">${SS_BACK}</button>`);
    return r;
}

// ---- which are there, and where
/** is a setting there for this toy and this script? Its old card and everything around it says so; a folded card doesn't count as hidden */
function olThere(at) {
    for (let a = at.parentElement; a && a.id !== 'fun-studio'; a = a.parentElement) {
        if (a.id === 'fsec-timing' && slKind() === 'fix') return true;   // (Fix takes only Your toy along, the timing's old place is hidden then)
        if (getComputedStyle(a).display !== 'none') continue;
        const p = a.parentElement; if (!p?.classList.contains('ft-shut')) return false;
        p.classList.remove('ft-shut'); const no = getComputedStyle(a).display === 'none'; p.classList.add('ft-shut'); if (no) return false;
    }
    return true;
}
/** another kind of script: its own order, pins and open groups. A control only changes places inside its own group */
function olLay(fresh = '') {
    const box = $('#ol'), order = olGet('order') || [], pins = olPins(), str = olToy() === 'stroke';
    const at = g => { const i = order.indexOf(g); return i < 0 ? 99 : i; }, want = [...ol.groups.keys()].map((g, i) => [g, at(g), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => ol.groups.get(x[0]).el);
    want.forEach((e, i) => { if (box.children[i] !== e) box.insertBefore(e, box.children[i] || null); });
    for (const G of ol.groups.values()) {
        const [, name, ask, nameS, askS] = OL_GROUPS.find(x => x[0] === G.id), fix = ol.kind === 'fix' && G.id === 'beat', t = fix ? 'Timing' : str && nameS || name, q = fix ? 'Does it hit at the right moment?' : str && askS || ask, a = G.el.querySelector('.ol-ask');
        if (G.h.firstChild.textContent !== t) G.h.firstChild.textContent = t; if (a.textContent !== q) a.textContent = q;
        for (const r of G.rows) {
            const up = !r.d.note && pins.includes(r.k), to = up ? G.pin : G.rest;
            if (r.box.parentNode !== to) { const i = G.seq.indexOf(r.box); to.insertBefore(r.box, G.seq.slice(i + 1).find(x => x.parentNode === to) || null); }
            if (r.b) { r.b.classList.toggle('on', up); r.b.setAttribute('aria-pressed', up); r.b.setAttribute('aria-label', `${up ? 'Unpin' : 'Pin'} ${r.name}`); }
            r.box.classList.toggle('ol-new', r.k === fresh);
        }
    }
    olShow();
}
const olToy = () => { const p = typeof npPlays === 'function' ? npPlays() : null; return p?.kind === 'stroke' ? 'stroke' : 'vibrate'; };
const olOff = () => { const st = $('#fun-studio'); return $('#gs-head').classList.contains('hidden') || st.classList.contains('sl-empty') || st.classList.contains('sl-work'); };
/** looks again which settings are there (only when something around them changed) */
function olFits() {
    const st = $('#fun-studio'), ups = new Set(), off = olOff(); let sig = [ol.kind, off, olToy(), $('#app')?.dataset.toy, st.className, st.dataset.for, st.dataset.gf].join('|');
    for (const r of ol.rows.values()) { for (const e of r.els) sig += '|' + e.className + (e.hidden ? 'h' : ''); for (let a = r.at.parentElement; a && a !== st && !ups.has(a); a = a.parentElement) { ups.add(a); sig += '|' + a.className + (a.inert ? '!' : ''); } }
    if (sig === ol.sig) return false; ol.sig = sig;
    for (const r of ol.rows.values()) {
        r.has = !off && olThere(r.at) && r.els.some(e => !e.hidden && getComputedStyle(e).display !== 'none');
        const no = !!r.at.parentElement.closest('[inert]'); if (r.box.inert !== no) r.box.inert = no;
    }
    return true;
}
/** the groups as they stand now: what's found, what's open, how many more */
function olShow() {
    const q = ol.q, on = !!q || ol.only, box = $('#ol'); let any = false;
    box.classList.toggle('ol-on', on); box.classList.toggle('pure', !!$('#fsec-feel')?.classList.contains('pure'));
    for (const G of ol.groups.values()) {
        const name = G.h.firstChild.textContent.toLowerCase(), all = q && name.includes(q); let up = 0, more = 0, ch = 0;
        for (const r of G.rows) {
            const pinned = r.box.parentNode === G.pin, there = r.has && (!r.d.late || pinned || on);
            const hit = there && (!q || !r.d.note && (all || `${r.name} ${r.d.find || ''}`.toLowerCase().includes(q))) && (!ol.only || r.ch && r.k !== 'adds');
            r.box.classList.toggle('ol-no', !hit); if (there && r.ch && r.k !== 'adds') ch++; if (hit) { if (pinned) up++; else if (!r.d.note) more++; }
        }
        for (const l of G.seq) if (l.matches('.ol-shelf')) l.classList.toggle('ol-no', !G.rows.some(r => r.d.own === l.dataset.own && r.box.parentNode === G.rest && !r.box.classList.contains('ol-no')));
        const open = olIsOpen(G.id), some = up + more > 0; if (some) any = true;
        G.el.classList.toggle('hidden', !some); G.el.classList.toggle('ol-open', open); G.el.classList.toggle('ol-none', !up); G.el.classList.toggle('ol-all', !more);
        G.h.setAttribute('aria-expanded', open || on); const w = `${more} more`; if (G.more.textContent !== w) G.more.textContent = w;
        const em = G.h.querySelector('em'), t = ch ? `● ${ch}` : ''; if (em.textContent !== t) em.textContent = t;
    }
    const none = $('#ol-none'), off = olOff(); none.classList.toggle('hidden', any || off || !on); if (!any) none.textContent = q ? 'Nothing is called that.' : `Everything is as in ${styleNow()?.name || 'the style'}. What you move shows up here, with a way back.`;
    $('#ol-find').classList.toggle('hidden', off); $('#ol-x').classList.toggle('hidden', !on); $('#fun-studio').classList.toggle('ol-seek', on && !off);
}
/** what differs from the style: a dot, a way back, the number on Changed */
const olFixed = () => slKind() === 'fix' && fixOn() && !!fx.src;
const olStyled = () => slKind() === 'classic' && !!cur?.auto && !oldScript(cur) && !!styleNow();
function olMarks() {
    const fix = olFixed(), on = fix || olStyled(), ch = new Set(fix ? fxFeelDiffs() : on ? styleDiffs().map(d => d.key) : []), sig = on + [...ch].join(); if (sig === ol.mark) return false; ol.mark = sig; if (fix) ssDraw();   // (a toy setting moved: the Style section says so too)
    for (const r of ol.rows.values()) { r.ch = r.back.some(k => ch.has(k)); r.box.classList.toggle('sl-ch', r.ch); }
    const a = ol.rows.get('adds'); if (a) { a.ch = [...ch].some(k => k.startsWith('plain-')); a.box.classList.toggle('sl-ch', a.ch); }
    if (!on) ol.only = false; $('#ol-chg').classList.toggle('hidden', !on); return true;
}
function olCount() { let n = 0; for (const r of ol.rows.values()) if (r.has && r.ch && r.k !== 'adds') n++; const b = $('#ol-chg'), e = b.querySelector('em'); if (e.textContent !== '' + n) e.textContent = n; b.classList.toggle('some', !!n); b.classList.toggle('on', ol.only); b.setAttribute('aria-pressed', ol.only); }
/** with the sidebar's own beat (slTick), and right after every touch */
function olTick() {
    if (!$('#ol') || ol.drag?.on) return;
    const k = slFoldKind() + '|' + olToy(), h = $('#gs-head').offsetHeight; if (h) $('#fun-studio').style.setProperty('--ol-top', h + 'px');
    const turn = k !== ol.was; if (turn) { ol.was = k; const kind = slFoldKind(); if (kind !== ol.kind) { ol.kind = kind; ol.show = ''; } ol.sig = ol.mark = ''; }
    const f = olFits(), m = olMarks(); if (turn) olLay(); else if (f || m) { if (!(ol.only && document.querySelector('#ol input:active'))) olShow(); else ol.mark = ''; }
    $('#ol').classList.toggle('pure', !!$('#fsec-feel')?.classList.contains('pure')); olCount();
    $('#ol-foot').classList.toggle('hidden', !cur || !$('#np-ht').firstChild);
}
const olDraw = () => requestAnimationFrame(() => { try { drawAutoLine(); renderSpectrum(); hgSide(); } catch (_) {} });   // (what's drawn to its width, once it has one)

// ---- what you do with it
function olPin(k) {
    const r = ol.rows.get(k); if (!r || r.d.note) return;
    const st = $('#fun-studio'), a = olPins(), on = !a.includes(k), y = r.b.getBoundingClientRect().top, in0 = r.b.offsetWidth > 0;
    olPut('pins', on ? [...a, k] : a.filter(x => x !== k)); olLay(on ? k : '');
    // (unpinned in a closed group it goes under "n more": the list stays where it is; else the row stays under the mouse as far as it can)
    if (in0 && r.b.offsetWidth) { st.scrollTop += r.b.getBoundingClientRect().top - y; r.b.focus({ preventScroll: true }); } olDraw();
}
function olTurn(g) {
    const open = !olIsOpen(g), a = olOpened().filter(x => x !== g); const st = $('#fun-studio'), h = ol.groups.get(g).h, y = h.getBoundingClientRect().top;
    ol.show = ''; olPut('open', open ? [...a, g] : a); olShow(); st.scrollTop += h.getBoundingClientRect().top - y; olDraw();   // (the head you click stays under the mouse)
}
function olSeek(q, only) { ol.q = q.trim().toLowerCase(); ol.only = only && (olFixed() || olStyled()); const f = $('#ol-q'); if (f.value.trim().toLowerCase() !== ol.q) f.value = q; olShow(); olCount(); $('#fun-studio').scrollTop = 0; olDraw(); }
/** "Show me" and the like point at a setting: its group opens for now, nothing is written down */
function olReveal(el) { const r = [...ol.rows.values()].find(r => r.box.contains(el)); if (!r) return false; if (ol.q || ol.only) olSeek('', false); if (!olIsOpen(r.g.id) && r.box.parentNode === r.g.rest) { ol.show = r.g.id; olShow(); olDraw(); } return true; }
/** a group dragged by its head: all of them shrink to their heads, the one you hold follows the mouse, the others make room */
function olDrag(e) {
    const h = e.target.closest('.ol-h'), G = h && ol.groups.get(h.parentElement.dataset.g); if (!G || e.button || ol.drag || ol.q || ol.only) return;
    const box = $('#ol'), it = G.el, was = [...box.children], d = ol.drag = { on: false, base: 0, y: 0 }, y0 = e.clientY;
    const put = () => { it.style.transform = `translateY(${d.y - d.base}px)`; }, sibs = () => [...box.children].filter(x => x !== it && !x.classList.contains('hidden'));
    const move = ev => {
        if (!(ev.buttons & 1)) { end(false); return; } d.y = ev.clientY - y0;
        if (!d.on) { if (Math.abs(d.y) < 5) return; d.on = true; const t = it.getBoundingClientRect().top; box.classList.add('ol-lift'); it.classList.add('ol-drag'); document.body.classList.add('ol-dragging'); d.base = it.getBoundingClientRect().top - t; }
        put(); const y = it.offsetTop + d.y - d.base, y1 = y + it.offsetHeight;
        for (const s of sibs()) {
            const mid = s.offsetTop + s.offsetHeight / 2, after = !!(it.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING); if (after ? y1 <= mid : y >= mid) continue;
            const all = sibs(), top = new Map(all.map(x => [x, x.offsetTop])), old = it.offsetTop; if (after) s.after(it); else s.before(it); d.base += it.offsetTop - old; put();
            for (const x of all) { const dy = top.get(x) - x.offsetTop; if (!dy) continue; x.style.transition = 'none'; x.style.transform = `translateY(${dy}px)`; x.getBoundingClientRect(); x.style.transition = 'transform .16s ease'; x.style.transform = ''; }
            break;
        }
    };
    const end = ok => {
        for (const [t, f] of evs) removeEventListener(t, f, true); if (!d.on) { ol.drag = null; return; }
        const eat = x => { x.preventDefault(); x.stopPropagation(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60);
        if (!ok) was.forEach(x => box.append(x)); it.style.transition = 'transform .14s ease'; it.style.transform = '';
        setTimeout(() => { it.style.transition = ''; it.classList.remove('ol-drag'); box.classList.remove('ol-lift'); document.body.classList.remove('ol-dragging'); for (const x of box.children) { x.style.transition = ''; x.style.transform = ''; }
            ol.drag = null; if (ok && was.some((x, i) => box.children[i] !== x)) olPut('order', [...box.children].map(x => x.dataset.g)); it.scrollIntoView({ block: 'nearest' }); olDraw(); }, 150);
    };
    const evs = [['pointermove', move], ['pointerup', () => end(true)], ['pointercancel', () => end(false)], ['blur', x => { if (x.target === window) end(false); }], ['keydown', x => { if (x.key === 'Escape') end(false); }]];
    for (const [t, f] of evs) addEventListener(t, f, true);
}
/** (from app.js, once every control is in the page) */
function bindOneList() {
    const st = $('#fun-studio'); if (!st || $('#ol')) return;
    const find = document.createElement('div'); find.id = 'ol-find'; find.className = 'ol-find hidden';
    find.innerHTML = '<div class="ol-in"><input class="s-input" id="ol-q" placeholder="Search a setting…" aria-label="Search a setting" autocomplete="off" spellcheck="false"><button type="button" class="hidden" id="ol-x" aria-label="Back to the list">×</button></div><button type="button" class="ol-chg hidden" id="ol-chg"><i class="sty-dot"></i>Changed<em>0</em></button>';
    const none = document.createElement('p'); none.id = 'ol-none'; none.className = 'ol-none-t hidden';
    const foot = document.createElement('div'); foot.id = 'ol-foot'; foot.className = 'ol-foot hidden'; foot.innerHTML = '<span>on the video</span><div class="np-ht" id="np-ht"></div>';
    $('#gs-head').after(find); st.append(olBuild(), none, foot);
    const f = $('#ol-q'); f.oninput = () => olSeek(f.value, ol.only);
    f.onkeydown = e => { if (e.key === 'Escape' && (f.value || ol.only)) { e.preventDefault(); e.stopPropagation(); olSeek('', false); } };
    $('#ol-x').onclick = () => { olSeek('', false); f.focus({ preventScroll: true }); }; $('#ol-chg').onclick = () => olSeek(ol.q, !ol.only);
    $('#ol').addEventListener('pointerdown', olDrag);
    $('#ol').addEventListener('click', e => {
        const b = e.target.closest('[data-ol-back]');
        if (b) { e.preventDefault(); e.stopPropagation(); if (olFixed()) { for (const k of ol.rows.get(b.dataset.olBack).back) fxFeelBack(k); olTick(); return; } if (!styleCan()) return; for (const k of ol.rows.get(b.dataset.olBack).back) if (styleDiffs().some(x => x.key === k)) styleBackOne(k); olTick(); return; }
        const h = e.target.closest('.ol-h, .ol-more'); if (h && !ol.q && !ol.only) olTurn(h.parentElement.dataset.g);
    }, true);
    const soon = () => { requestAnimationFrame(olTick); setTimeout(olTick, 160); }; st.addEventListener('input', soon); st.addEventListener('click', soon);
    // the ⋯ menu: the groups as they came
    const menu = $('#gl-menu'); if (menu) { const r = document.createElement('div'); r.className = 'row'; r.innerHTML = '<button class="s-btn s-btn-ghost hidden" id="ol-reset">Groups in the usual order</button>'; menu.append(r); r.firstChild.onclick = () => { olPut('order', null); olLay(); glMenu(false); };
        new MutationObserver(() => r.firstChild.classList.toggle('hidden', !olGet('order'))).observe(menu, { attributes: true, attributeFilter: ['class'] }); }
    htPlace(); olTick();
}
