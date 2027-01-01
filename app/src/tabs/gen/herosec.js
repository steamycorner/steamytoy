'use strict';
// 1.192.0 – Hero, harder every section (TODO 276, the user: "We know that most heros are split into sections … select if we want each new
// section be increasengly stronger in power or in width or both"; the pick: `mockup/hero sections (2026-12-26)`, built as drawn, with the
// word "section"). The card *How strong* (#hs-sec) in Hero's sidebar and the blocks above the time bar (#hs-strip, a switch, off by default:
// "let the sections above the timeline be only optionally enabled"). The sums are Rust's (`hero_sections`, `hero_climb` in autoscript.rs);
// (1.192.1, the user: "it should only look at the script") a section starts after a break or where the hits change their rhythm.
// (1.193.0) Two ways: *Close hits* (the user: "why is there not a mode that automatically makes close sitting hits way stronger, because those
// are usually the exciting and most sexy parts"; `hero_close`) or *Every section*. One section alone: drag its block above the time bar.
// hgClimb / hgAt say the same for the picture (sections1920.mjs compares the two).
// Saved with the script: `hero_grow` (the rule, it goes with a style too) · `hero_own` (your heights), `hero_cuts`, `hero_joins` (this video's only).
const HG_CURVES = [['even', 'Even', 'M2 24 H13 V19 H24 V14 H35 V9 H46 V4 H58'], ['slow', 'Slow start', 'M2 24 H13 V22 H24 V19 H35 V13 H46 V4 H58'],
    ['fast', 'Fast start', 'M2 22 H13 V12 H24 V8 H35 V5 H46 V4 H58'], ['waves', 'Waves', 'M2 24 H11 V15 H20 V20 H29 V9 H38 V14 H47 V4 H58']];
const HG_FN = { slow: x => x * x, fast: x => 1 - (1 - x) * (1 - x) };
const hg = { key: null, sig: '', list: [], sel: 0, open: false, fix: false, drag: null, live: false, x: [] };
const HG_TALL = 60;   // (how high the blocks are while you point at them, as in gen.css)
const hg10 = v => Math.round(v / 10) * 10, hgStrip = () => localStorage.getItem('st-hs-strip') === '1';
const hgW1 = a => Math.round(a.hero_width || 40), hgLast = w => Math.min(300, hg10(Math.max(w * 2.5, w + 80)));
/** the rule as it is, with what it starts from */
function hgRule(a) { const g = a?.hero_grow || {}; return { what: '', from: 40, to: 100, curve: 'even', inside: false, by: '', ...g, last: g.last || hgLast(hgW1(a || {})) }; }
/** what really grows (a stroker has no width) */
function hgWhat(a) { const w = a?.hero_grow?.what || ''; return a?.toy === 'stroke' ? w === 'power' || w === 'both' ? 'power' : '' : w; }
const hgBy = a => hgRule(a).by === 'close' && !!hgWhat(a);   // (1.193.0) by how close the hits sit
const hgP = a => /power|both/.test(hgWhat(a)), hgW = a => /width|both/.test(hgWhat(a));
/** the rule as one word for a style ('' = off): only what counts, so a slider behind an unpicked choice is no change */
function hgWord(a) { const g = hgRule(a), w = g.what; return !w ? '' : [w, w === 'width' ? '' : `${g.from}-${g.to}`, w === 'power' ? '' : g.last, g.curve, g.inside ? 1 : 0, ...(g.by === 'close' ? ['close'] : [])].join('|'); }
function hgPut(a, word) {
    if (!word) { delete a.hero_grow; return; }
    const [what, p, last, curve, inside, by] = String(word).split('|'), g = hgRule(a), [from, to] = p ? p.split('-').map(Number) : [g.from, g.to];
    if (!/^(power|width|both)$/.test(what)) return;
    a.hero_grow = { what, from: clamp(from || 40, 10, 100), to: clamp(to || 100, 10, 100), last: +last || g.last, curve: HG_CURVES.some(c => c[0] === curve) ? curve : 'even', inside: inside === '1', by: by === 'close' ? 'close' : '' };
}
function hgSay(word) {
    if (!word) return 'off'; const [w, p, last, curve, inside, by] = word.split('|');
    return [by === 'close' && 'close hits', p && p.replace('-', ' → ') + ' %', last && `up to ${last} ms`, (HG_CURVES.find(c => c[0] === curve) || HG_CURVES[0])[1].toLowerCase(), inside === '1' && 'inside too'].filter(Boolean).join(', ');
}
/** the video's own part of it, for "is this another script now?" */
const hgOwn = a => JSON.stringify([a?.hero_own || [], a?.hero_cuts || [], a?.hero_joins || []]);

// ------------------------------------------------------------------ the sums, as in Rust
function hgClimb(i, x, a, N = hg.list.length) {
    const g = hgRule(a), f = HG_FN[g.curve] || (v => v); if (N < 2) return f(x);
    const step = 1 / (N - 1); let c = f(i * step);
    if (N > 2 && g.curve === 'waves' && (N - 1 - i) % 2 === 1) c = Math.max(0, c - 1.5 * step);
    return Math.max(0, c - (g.inside ? (1 - x) * .6 * step : 0));
}
const hgMine = (i, a) => { const s = hg.list[i]; return s ? (a.hero_own || []).find(o => o[0] >= s.lo && o[0] < s.hi)?.[1] : undefined; };
/** (1.193.0) close hits: every hit of section i by itself; your height is the strongest one's, the others keep their distance to it */
function hgHits(i, a) {
    const s = hg.list[i], g = hgRule(a), f = HG_FN[g.curve] || (v => v), w1 = hgW1(a), last = Math.max(g.last, w1), o = hgMine(i, a), rule = h => hgP(a) ? g.from + (g.to - g.from) * f(h[1]) : 100;
    const top = Math.max(1, ...s.hits.map(rule));
    return s.hits.map(h => ({ P: clamp(o == null ? rule(h) : rule(h) * o / top, 5, 100), W: hgW(a) ? clamp(Math.min(hg10(w1 + (last - w1) * f(h[1])), Math.max(h[2], w1)), 20, Math.max(300, w1)) : w1 }));
}
/** a section's strongest hit */
function hgTop(i, a = cur.auto) { if (!hgBy(a)) return hgAt(i, 1, a); const l = hgHits(i, a); return { P: Math.max(...l.map(h => h.P)), W: Math.max(...l.map(h => h.W)) }; }
/** tick k of n in the picture: the strongest hit of its piece */
function hgTick(i, k, n, a, l) {
    if (!l) return hgAt(i, n > 1 ? k / (n - 1) : 1, a);
    const from = Math.min(l.length - 1, Math.floor(k * l.length / n)); return l.slice(from, Math.max(from + 1, Math.floor((k + 1) * l.length / n))).reduce((m, h) => h.P > m.P ? h : m);
}
/** section i, x (0 … 1) into it: how strong (%) and how thick (ms) */
function hgAt(i, x, a = cur.auto) {
    if (hgBy(a)) { const l = hgHits(i, a); return l[Math.round(x * (l.length - 1))]; }
    const g = hgRule(a), N = hg.list.length, c = hgClimb(i, x, a), w1 = hgW1(a), last = Math.max(g.last, w1), o = hgMine(i, a);
    let P = hgP(a) ? g.from + (g.to - g.from) * c : 100; if (o != null) P = o - (g.inside && N > 1 ? (1 - x) * .6 / (N - 1) * Math.max(0, g.to - g.from) * +hgP(a) : 0);
    return { P: clamp(P, 5, 100), W: hgW(a) ? clamp(hg10(w1 + (last - w1) * c), 20, Math.max(300, w1)) : w1 };
}
/** which section a moment (s) is in; in a break the one before it */
function hgNow(t = video().currentTime) { const ms = t * 1000 - (cur?.auto?.hero_shift || 0) + 60; let k = 0; hg.list.forEach((s, i) => { if (s.a <= ms) k = i; }); return k; }
/** how thick the hit at this moment is (ms on the bar's own time), for ＋ and − on the line */
function hgThick(t, a) { const i = hg.list.findIndex(s => t >= s.lo && t < s.hi), s = hg.list[i]; if (s && hgBy(a) && hgW(a)) { let k = 0; s.hits.forEach((h, q) => { if (Math.abs(h[0] - t) < Math.abs(s.hits[k][0] - t)) k = q; }); return hgHits(i, a)[k].W; } return !s || !hgW(a) ? 0 : hgAt(i, s.b > s.a ? clamp((t - s.a) / (s.b - s.a), 0, 1) : 1, a).W; }

/** Rust says where the sections are; asked again when a beat, a join or a split changed */
function hgLoad() {
    const a = cur?.auto, b = a?.bar, key = cur?.info?.key; if (!b) return;
    if (hg.key !== key) Object.assign(hg, { key, sig: '', list: [], sel: 0, fix: false, drag: null });
    const sig = JSON.stringify([b.beats.length, b.beats[0], b.beats.at(-1), a.hero_add, a.hero_drop, a.hero_plain, a.hero_cuts, a.hero_joins]);
    if (sig === hg.sig || typeof invoke !== 'function') return; hg.sig = sig;
    const params = { bar: b, hero_add: a.hero_add || [], hero_drop: a.hero_drop || [], hero_plain: !!a.hero_plain, hero_cuts: a.hero_cuts || [], hero_joins: a.hero_joins || [] };
    Promise.resolve(invoke('hero_sections', { params })).then(l => { if (hg.sig !== sig || hg.key !== cur?.info?.key || !Array.isArray(l)) return; hg.list = l; hg.sel = hgNow(); hgDraw(); }).catch(() => { if (hg.sig === sig) hg.sig = ''; });
}

// ------------------------------------------------------------------ drawing
const hgOn = () => !!cur?.auto?.bar && !oldScript() && !hdSteps();
/** (from hdSide, after every change) */
function hgSide() { const on = hgOn(); $('#hs-sec')?.classList.toggle('hidden', !on); if (!on) { hg.fix = false; hgStripDraw(); return; } hgLoad(); hgDraw(); }
function hgDraw() { if (!hgOn() || !$('#hs-in')) return; hg.sel = clamp(hg.sel, 0, Math.max(0, hg.list.length - 1)); hgCard(); hgPic(); hgStripDraw(); }
/** every block's width: as long as its section, never under 13 px */
function hgWidths(W, gap) {
    const d = hg.list.map(s => Math.max(1, s.b - s.a)), N = d.length, room = W - gap * (N - 1), min = Math.min(13, room / N), w = Array(N).fill(min), free = new Set(d.keys());
    for (let go = true; go;) { go = false; const sum = [...free].reduce((s, i) => s + d[i], 0), k = (room - (N - free.size) * min) / (sum || 1);
        for (const i of [...free]) if (d[i] * k < min) { free.delete(i); w[i] = min; go = true; } else w[i] = d[i] * k; }
    return w;
}
/** what the switches under the ceiling make of section i, in n steps: out of the script itself (it's a moment behind while you drag) */
function hgStory(i, n) {
    const a = cur.auto, off = w => (a.plain || []).includes(w), pts = cur.script?.points;
    if (hg.live || !a.hero_more || a.toy === 'stroke' || !pts?.length || off('song') && off('finale') && !a.edge) return null;
    const s = hg.list[i], sh = a.hero_shift || 0, from = s.a + sh - 30, len = (s.b - s.a) / n + 1e-6, lo = (a.floor ?? 0) * 100, hi = Math.max(lo + 5, (a.depth ?? 1) * 100), out = Array(n).fill(0);
    let k = 0, z = pts.length; while (k < z) { const m = (k + z) >> 1; if (pts[m][0] < from) k = m + 1; else z = m; }
    for (; k < pts.length && pts[k][0] <= s.b + sh + 30; k++) { const q = clamp(Math.floor((pts[k][0] - from) / len), 0, n - 1); out[q] = Math.max(out[q], (pts[k][1] - lo) / (hi - lo) * 100); }
    return out;
}
function hgPic() {
    const el = $('#hs-pic'), W = el.clientWidth - 2, N = hg.list.length, a = cur.auto; if (W < 40) return; if (!N) { el.innerHTML = ''; hg.x = []; return; }
    const top = 20, bot = 88, Y = v => bot - v / 100 * (bot - top), gap = N > 24 ? 1 : N > 10 ? 2 : N > 1 ? 4 : 0, ws = hgWidths(W - 12, gap), stroke = a.toy === 'stroke', what = hgWhat(a), f1 = v => v.toFixed(1);
    let x = 6, s = `<line class="gd" x1="0" x2="${W}" y1="${Y(100) + .5}" y2="${Y(100) + .5}"/>`; hg.x = [];
    hg.list.forEach((_, i) => {
        const w = ws[i], hits = hgBy(a) && hgHits(i, a), q1 = hgTop(i, a), q0 = hits ? q1 : hgAt(i, 0), thick = v => clamp(1 + v / 42, 1.5, 8), tw = thick(q1.W), pitch = stroke ? 7 : Math.max(tw + 2.2, 4.6), n = Math.max(1, Math.floor((w + (stroke ? 0 : 2)) / pitch)), pad = (w - (n * pitch - (stroke ? 0 : pitch - tw))) / 2;
        s += `<g class="${i === hg.sel ? 'on' : ''}"><rect class="bg" x="${f1(x)}" y="${top - 6}" width="${f1(w)}" height="${bot - top + 6}"/>`;
        if (stroke) { let d = ''; const lo = f1(Y(8)); for (let k = 0; k <= n; k++) { const xx = x + pad + k * pitch; d += `${k ? 'L' : 'M'}${f1(xx)} ${lo}` + (k < n ? `L${f1(xx + pitch / 2)} ${f1(Y((hits ? hgTick(i, k, n, a, hits) : hgAt(i, (k + 1) / n)).P))}` : ''); } s += `<path class="zz" d="${d}"/>`; }
        else { const st = hgStory(i, n); for (let k = 0; k < n; k++) { const q = hgTick(i, k, n, a, hits), v = Math.max(3, st ? Math.min(100, st[k]) : q.P); s += `<rect class="tk" x="${f1(x + pad + k * pitch)}" y="${f1(Y(v))}" width="${f1(thick(q.W))}" height="${f1(bot - Y(v))}"/>`; } }
        s += `<line class="cl" x1="${f1(x)}" x2="${f1(x + w)}" y1="${f1(Y(q0.P))}" y2="${f1(Y(q1.P))}"/>`;
        if (hgMine(i, a) != null) s += `<circle class="own" cx="${f1(x + w / 2)}" cy="${f1(Y(q1.P))}" r="3.2"/>`;
        if (i === hg.sel) { const hw = clamp(w - 4, 6, 18); s += `<rect class="hd" x="${f1(x + w / 2 - hw / 2)}" y="${f1(Y(q1.P) - 2.5)}" width="${f1(hw)}" height="5"/>`; }   // (1.193.0: the handle)
        const say = N === 1 && what && !hits ? hgP(a) ? `${Math.round(q0.P)} → ${Math.round(q1.P)} %` : `${q0.W} → ${q1.W} ms` : hgP(a) || !what || hgMine(i, a) != null ? Math.round(q1.P) + ' %' : q1.W + ' ms';
        if ((N <= 6 || !i || i === N - 1 || i === hg.sel) && (what || i === hg.sel || hgMine(i, a) != null) && !(N > 6 && i !== hg.sel && hg.x.length && Math.abs(i - hg.sel) * (w + gap) < 34)) s += `<text class="lb" x="${f1(clamp(x + w / 2, N === 1 ? 40 : 18, W - (N === 1 ? 40 : 18)))}" y="${f1(Y(Math.max(q0.P, q1.P)) - 5)}">${say}</text>`;
        if (w >= 11) s += `<text class="no" x="${f1(x + w / 2)}" y="${bot + 13}">${i + 1}</text>`;
        s += '</g>'; hg.x.push([x, w]); x += w + gap;
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} 108" preserveAspectRatio="none">${s}</svg>`;
}
const hgLong = s => { const t = Math.round((s.b - s.a) / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function hgCard() {
    const a = cur.auto, N = hg.list.length, g = hgRule(a), what = hgWhat(a), stroke = a.toy === 'stroke', close = hgBy(a), own1 = !!a.hero_own?.length, set = (id, t) => { const e = $('#' + id); if (e.textContent !== t) e.textContent = t; };
    $$('#hs-mode button').forEach(b => { b.classList.toggle('on', b.dataset.v === what); b.disabled = stroke && /width|both/.test(b.dataset.v); });
    set('hs-n', !N ? '' : N === 1 ? '1 section found' : N + ' sections found'); set('hs-sum', !what ? own1 ? 'your heights' : 'every hit alike' : close ? 'close hits' : what === 'both' ? 'power + width' : what);
    $('#hs-by').hidden = !what; $$('#hs-by button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'close') === close));
    { const t = stroke ? close ? 'Close strokes go as far as the speed limit lets them, loose ones stay short.' : 'A stroker has no width. <b>Power</b> = how far the stroke goes.' : close ? 'The closer the hits sit, the stronger.' : N === 1 && what ? 'Only one section here, so it climbs <b>through</b> it.' : !what ? own1 ? 'Only the sections you dragged are different.' : 'Every hit the same. Pick what should grow, or drag one section up or down.' : ''; $('#hs-say').innerHTML = t; $('#hs-say').hidden = !t; }
    const s = hg.list[hg.sel], q = s && hgTop(hg.sel, a);
    set('hs-at', !s ? '' : N === 1 ? `the section · ${hgLong(s)} long` : `section ${hg.sel + 1} of ${N}${hgMine(hg.sel, a) != null ? '' : ` · ${hgLong(s)} long`}`); set('hs-val', !s ? '' : stroke ? `strokes ${Math.round(q.P)} % far` : `${Math.round(q.P)} % · ${q.W} ms`);
    const own = !!s && hgMine(hg.sel, a) != null; $('#hs-own').hidden = !own; $('#hs-back').hidden = !own;
    $('#hs-open').setAttribute('aria-expanded', hg.open); $('#hs-fine').hidden = !hg.open;
    const w1 = hgW1(a), last = Math.max(g.last, w1);
    const ends = close ? 'loose to close hits' : 'first to last section'; set('hs-pl', (stroke ? 'How far it strokes, ' : 'Power, ') + ends); set('hs-wl', 'Width, ' + ends); set('hs-pv', `${g.from} → ${g.to} %`); set('hs-wv', `${w1} → ${last} ms`);
    $('#hs-pr').classList.toggle('hs-dim', !hgP(a)); $('#hs-wr').classList.toggle('hs-dim', !hgW(a)); $('#hs-wr').hidden = stroke; $('#hs-cr').classList.toggle('hs-dim', !what);
    $('#hs-inside').hidden = close; $('#hs-curve [data-v="waves"]').hidden = close; $('#hs-inside').classList.toggle('hs-dim', !what || N < 2); $('#hs-inside').classList.toggle('s-on', !!g.inside); $('#hs-show').classList.toggle('s-on', hgStrip());
    for (const [f, t, d, v1, v2, lo, hi] of [['pf', 'pt', 'pd', g.from, g.to, 10, 100], ['wf', 'wt', 'wd', w1, last, 20, 300]]) {
        for (const [id, v] of [[f, v1], [t, v2]]) { const e = $('#hs-' + id); if (+e.value !== v) e.value = v; }
        const e = $('#hs-' + d), p = v => clamp((v - lo) / (hi - lo) * 100, 0, 100); e.style.left = p(Math.min(v1, v2)) + '%'; e.style.right = 100 - p(Math.max(v1, v2)) + '%'; }
    $$('#hs-curve button').forEach(b => b.classList.toggle('on', b.dataset.v === g.curve)); set('hs-cv', HG_CURVES.find(c => c[0] === g.curve)[1].toLowerCase());
    const rule = [close && 'close hits', hgP(a) && `${g.from} → ${g.to} %`, hgW(a) && `${w1} → ${last} ms`, (close || N !== 1) && HG_CURVES.find(c => c[0] === g.curve)[1].toLowerCase(), !close && g.inside && 'inside too'].filter(Boolean).join(', ');
    $('#hs-rule').innerHTML = what ? `Saves with the style as a rule: <b>${rule}</b>. It fits any video${close ? '' : ', however many sections'}.${own1 ? ' A section you dragged stays with this video.' : ''}` : own1 ? 'A section you dragged stays with this video.' : `Off: every hit ${stroke ? 'goes all the way' : 'is as strong as the next'}, as Hero made it.`;
    { const v = $('#hd-w-v'); if (v) v.textContent = w1 + ' ms' + (hgW(a) ? close ? ' · loose hits' : ' · section 1' : ''); }
}
/** the blocks above the time bar, on its own scale: a switch, and always while you join or split */
function hgStripDraw() {
    let el = $('#hs-strip'); const T = (cur?.info?.duration || video().duration || 0) * 1000, on = hgOn() && !inVibe && !!hg.list.length && T > 0 && (hgStrip() || hg.fix);
    if (!on) { if (el) { el.classList.add('hidden'); el._h = ''; } return; }
    if (!el) { el = document.createElement('div'); el.id = 'hs-strip'; $('#timeline').before(el); hgStripBind(el); }
    const sh = cur.auto.hero_shift || 0, px = v => clamp((v + sh) / T * 100, 0, 100); let r = '', b = '';
    // (1.193.0, the user: "There should be like a dragable handle on hover") in % of the strip's height: it grows while you point at it
    hg.list.forEach((s, i) => { const x = px(s.a), w = Math.max(.15, px(s.b) - x), P = hgTop(i).P, y = (100 - Math.max(12, P)).toFixed(1), c = i === hg.sel ? ' on' : '', mine = hgMine(i, cur.auto) != null;
        r += `<rect class="r${c}" x="${x.toFixed(3)}%" width="${w.toFixed(3)}%" y="${y}%" height="${(100 - y).toFixed(1)}%"/>${c ? `<rect class="t" x="${x.toFixed(3)}%" width="${w.toFixed(3)}%" y="${y}%" height="2"/>` : ''}`;
        b += `<button class="r${c}${mine ? ' mine' : ''}${hg.drag?.strip && hg.drag.moved && hg.drag.i === i ? ' pull' : ''}" data-i="${i}" aria-label="Section ${i + 1}, ${Math.round(P)} %" style="left:${x.toFixed(3)}%;width:${w.toFixed(3)}%;--y:${y}%">${w / 100 * el.clientWidth > 20 || !el.clientWidth ? `<span>${i + 1}</span>` : ''}${hg.fix ? '' : `<i class="h"></i><em>${Math.round(P)} %</em>`}</button>`;
        const n = hg.list[i + 1]; if (hg.fix && n) b += `<button class="g" data-g="${i}" aria-label="Join section ${i + 1} and ${i + 2}" style="left:calc(${((px(s.b) + px(n.a)) / 2).toFixed(3)}% - 7px)">+</button>`; });
    const h = `<div class="in"><svg aria-hidden="true">${r}</svg>${b}</div>` + (hg.fix ? '<i class="cut"></i><div class="bar"><span><b>+</b> joins two sections · a click inside a section <b>splits</b> it there</span><button class="s-btn s-btn-ghost" data-f="orig">Back to what Hero found</button><button class="s-btn s-btn-primary" data-f="done">Done</button></div>' : '');
    el.classList.remove('hidden'); el.classList.toggle('fix', hg.fix); if (el._h !== h) { el._h = h; el.innerHTML = h; }
}

// ------------------------------------------------------------------ clicks
/** a change of the script: live = still dragging, the script comes when you let go */
function hgSet(fn, live = false) { const a = cur?.auto; if (!a?.bar || auFlow || oldScript()) return; fn(a); hg.live = live; hdSide(); if (!live) autoTune(); }
const hgGrow = (p, live) => hgSet(a => { a.hero_grow = { ...hgRule(a), ...p }; }, live);
function hgGo(i) { const s = hg.list[i]; if (!s) return; hg.sel = i; video().currentTime = Math.max(0, (s.a + (cur.auto.hero_shift || 0)) / 1000); hgDraw(); }
function hgOwnPut(i, v) { hgSet(a => { const s = hg.list[i], l = (a.hero_own || []).filter(o => !(o[0] >= s.lo && o[0] < s.hi)); if (v != null) l.push([s.a, v]); if (l.length) a.hero_own = l; else delete a.hero_own; }, !!hg.drag); }
function hgFix(on) { hg.fix = on; hgDraw(); }
function hgJoin(i) { const t = hg.list[i]?.hi; if (t == null) return; hgSet(a => { const c = (a.hero_cuts || []).filter(x => Math.abs(x - t) > 1); if (c.length === (a.hero_cuts || []).length) a.hero_joins = [...(a.hero_joins || []), t]; else if (c.length) a.hero_cuts = c; else delete a.hero_cuts; }); }
function hgSplit(i, ms) {
    const s = hg.list[i], b = hdYours(cur.auto.bar, cur.auto).filter(t => t >= s.a - .5 && t <= s.b + .5), k = b.findIndex(t => t > ms);
    if (k < 2 || b.length - k < 2) return toast('Too close to the end of the section to split it there.');
    hgSet(a => { a.hero_cuts = [...(a.hero_cuts || []), (b[k - 1] + b[k]) / 2]; });
}
function hgStripBind(el) {
    const at = e => { const r = el.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
    el.addEventListener('click', e => {
        const f = e.target.closest('[data-f]'), g = e.target.closest('.g'), r = e.target.closest('.r'); e.stopPropagation();
        if (f) { if (f.dataset.f === 'done') hgFix(false); else if (cur?.auto?.hero_cuts || cur?.auto?.hero_joins) hgSet(a => { delete a.hero_cuts; delete a.hero_joins; }); }
        else if (g) hgJoin(+g.dataset.g); else if (r && hg.fix) hgSplit(+r.dataset.i, at(e) * (cur.info.duration || video().duration) * 1000 - (cur.auto.hero_shift || 0)); else if (r) hgGo(+r.dataset.i);
    });
    // (1.193.0) up or down on a block: this one section, the others stay; a click still goes there, a double click takes your height back
    el.addEventListener('pointerdown', e => { const b = e.target.closest('button.r'); if (e.button || hg.fix || !b || auFlow || !cur?.auto) return; const i = +b.dataset.i; hg.drag = { i, y: e.clientY, P: hgTop(i).P, moved: false, strip: true }; });
    el.addEventListener('pointermove', e => { const d = hg.drag; if (!d?.strip) return; const y = d.y - e.clientY; if (!d.moved) { if (Math.abs(y) < 4) return; d.moved = true; hg.sel = d.i; el.setPointerCapture(e.pointerId); el.classList.add('drag'); }
        hgOwnPut(d.i, clamp(Math.round((d.P + y / HG_TALL * 100) / 5) * 5, 10, 100)); });
    const up = () => { const d = hg.drag; if (!d?.strip) return; hg.drag = null; el.classList.remove('drag'); if (d.moved) hgSet(() => {}); };
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, e => { if (ev !== 'pointerleave' || !hg.drag?.moved) up(); });
    el.addEventListener('dblclick', e => { const b = e.target.closest('button.r'); if (b && !hg.fix && hgMine(+b.dataset.i, cur.auto) != null) hgOwnPut(+b.dataset.i, null); });
    el.addEventListener('pointermove', e => { const c = el.querySelector('.cut'); if (!c) return; const on = !!e.target.closest('.r'); c.style.display = on ? 'block' : 'none'; c.style.left = at(e) * 100 + '%'; });
    el.addEventListener('pointerleave', () => { const c = el.querySelector('.cut'); if (c) c.style.display = 'none'; });
}
whenRead(function hgWire() {
    const pic = $('#hs-pic'); if (!pic) return setTimeout(hgWire, 500);
    $('#hs-curve').innerHTML = HG_CURVES.map(c => `<button data-v="${c[0]}"><svg viewBox="0 0 60 26" preserveAspectRatio="none"><path d="${c[2]}"/></svg><span>${c[1]}</span></button>`).join('');
    $('#hs-mode').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; // (1.193.0: the first time it's switched on it goes by close hits; Off is really off, your heights too, Ctrl + Z brings them back)
        if (b.dataset.v) hgGrow({ what: b.dataset.v, ...(cur.auto.hero_grow ? {} : { by: 'close' }) }); else hgSet(a => { if (a.hero_grow) a.hero_grow = { ...a.hero_grow, what: '' }; delete a.hero_own; }); };
    $('#hs-by').onclick = e => { const b = e.target.closest('button'); if (b) hgGrow({ by: b.dataset.v }); };
    $('#hs-open').onclick = () => { hg.open = !hg.open; hgDraw(); if (hg.open) $('#hs-fine').scrollIntoView({ block: 'nearest' }); };
    for (const [id, put] of [['pf', v => ({ from: Math.min(v, hgRule(cur.auto).to) })], ['pt', v => ({ to: Math.max(v, hgRule(cur.auto).from) })], ['wt', v => ({ last: Math.max(v, hgW1(cur.auto)) })]]) {
        $('#hs-' + id).oninput = e => hgGrow(put(+e.target.value), true); $('#hs-' + id).onchange = e => hgGrow(put(+e.target.value)); }
    const w1 = live => e => hgSet(a => { a.hero_width = Math.min(+e.target.value, Math.max(hgRule(a).last, 20)); }, live); $('#hs-wf').oninput = w1(true); $('#hs-wf').onchange = w1(false);
    $('#hs-curve').onclick = e => { const b = e.target.closest('button'); if (b) hgGrow({ curve: b.dataset.v }); };
    $('#hs-inside').onclick = e => { e.preventDefault(); if (!e.currentTarget.classList.contains('hs-dim')) hgGrow({ inside: !hgRule(cur.auto).inside }); };
    $('#hs-show').onclick = e => { e.preventDefault(); localStorage.setItem('st-hs-strip', hgStrip() ? '0' : '1'); hgDraw(); };
    $('#hs-back').onclick = () => hgOwnPut(hg.sel, null); $('#hs-fix').onclick = () => hgFix(!hg.fix);
    // the picture: a click picks a section and goes there, up or down gives it your own height
    const hit = e => { const b = pic.getBoundingClientRect(), x = e.clientX - b.left; let best = 0, far = 1e9; hg.x.forEach(([p, w], i) => { const d = x < p ? p - x : x > p + w ? x - p - w : 0; if (d < far) { far = d; best = i; } }); return [best, e.clientY - b.top]; };
    pic.addEventListener('pointerdown', e => { if (e.button || !hg.list.length || auFlow) return; const [i, y] = hit(e); pic.setPointerCapture(e.pointerId); hg.drag = { i, y, moved: false }; hg.sel = i; hgDraw(); });   // (1.193.0: it only goes there when you didn't drag)
    pic.addEventListener('pointermove', e => { const d = hg.drag; if (!d || d.strip || !cur?.auto) return; const y = hit(e)[1]; if (!d.moved && Math.abs(y - d.y) < 4) return; d.moved = true; pic.classList.add('drag');
        hgOwnPut(d.i, clamp(Math.round((88 - y) / 68 * 20) * 5, 10, 100)); });
    const up = e => { const d = hg.drag; if (!d || d.strip) return; hg.drag = null; pic.classList.remove('drag'); if (d.moved) hgSet(() => {}); else if (e.type === 'pointerup') hgGo(d.i); }; pic.addEventListener('pointerup', up); pic.addEventListener('pointercancel', up);
    pic.addEventListener('dblclick', e => { if (cur?.auto && hg.list.length) hgOwnPut(hit(e)[0], null); });
    new ResizeObserver(() => { if (hg._w !== pic.clientWidth) { hg._w = pic.clientWidth; if (hgOn()) hgPic(); } }).observe(pic);
    // the section you're in lights up while it plays
    video().addEventListener('timeupdate', () => { if (hg.drag || !hg.list.length || !hgOn() || inVibe) return; const k = hgNow(); if (k !== hg.sel) { hg.sel = k; hgDraw(); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && hg.fix && !$('.s-modal.on, #ask-pop.on')) { e.preventDefault(); e.stopPropagation(); hgFix(false); } }, true);
}, 0);
