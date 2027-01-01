'use strict';
// 1.166.0 – the new edit (TODO 196, the user, 2026-12-23: "go", with "we need to keep the legacy edit version somewhere so we dont kill it if i
// decide to go back. I really like now clear i can see the dots and lines in the old one … also i really like the bottom part where you can
// see the whole script always"). It sits on top of edit.js and changes nothing in it: the same points (`ed`), the same drawing (edDraw,
// edDrawMini), the same undo, saving and toy. New here: a hit (vibrator) or a stroke (stroker) is one thing you grab, three ways to work
// (Grab, Paint, Tap), a sidebar that shows what's picked. The cards and the locks are in edcards.js. "Old edit" in the bar = edit as it was
// (`st-ed-look`), with the same script and the same undo.
// How it's built: a clear canvas (#en-cv) lies over the old one and takes the mouse; `things()` reads the hits out of the points.
const EN = { look: localStorage.getItem('st-ed-look') === 'old' ? 'old' : 'new', way: 'grab', brush: 'hit', brushV: 90, grow: false, late: 60, onBeat: 80, rate: 1,
    takes: [], taps: null, drag: null, hover: null, same: null, paint: null, before: false, shut: { place: 1, cmp: 1, ss: 1, view: 1 }, names: new Map(), savedJ: '', sl: null, seen: 0,
    cards: false, list: [], me: null, more: '', kind: 'vibrate', path: '', askKey: '', direct: false, built: false };
const enOn = () => EN.look === 'new';
/** a script for a stroker: one thing is a stroke, from its bottom to its top and back */
const enDeep = () => ed.src === 'empty' ? EN.kind === 'stroke' : EN.me?.kind && vrSame(EN.me.path, cur?.script?.path) ? EN.me.kind === 'stroke' : edWrites() === 'stroke';
const enN = n => (enDeep() ? 'stroke' : 'hit') + (n === 1 ? '' : 's');

// ---------------------------------------------------------------- the hits in the points
// { p: its points (the arrays themselves), top }: from the last low point before it to the first low one after it
let enTh = {};
function enThings(P = ed.pts) {
    const u = ed.undo[ed.undo.length - 1], d = enDeep();
    if (P === ed.pts && enTh.p === P && enTh.n === P.length && enTh.u === u && enTh.d === d) return enTh.l;
    const out = [], tr = P.length > 1 ? edTurns(P) : [];
    for (let k = 0; k < tr.length; k++) {
        if (!tr[k][1]) continue;
        const top = tr[k][0], a = k ? tr[k - 1][0] : 0; let b = k + 1 < tr.length ? tr[k + 1][0] : P.length - 1;
        if (!d) for (let i = top + 1; i <= b; i++) if (P[i][1] <= P[b][1] + 2) { b = i; break; }   // (a hit ends where it's quiet, the rest after it isn't part of it)
        if (b > a) out.push({ p: P.slice(a, b + 1), top: P[top] });
    }
    if (P === ed.pts) enTh = { p: P, n: P.length, u, d, l: out };
    return out;
}
const enT0 = h => h.p[0][0], enT1 = h => h.p[h.p.length - 1][0], enV = h => h.top[1], enLo = h => Math.min(h.p[0][1], h.p[h.p.length - 1][1]), enLen = h => enT1(h) - enT0(h);
const enInner = h => h.p.filter((q, i) => q === h.top || i > 0 && i < h.p.length - 1);
const enPicked = () => ed.sel.size ? enThings().filter(h => enInner(h).every(q => ed.sel.has(q))) : [];
function enPick(l, add = false) { if (!add) ed.sel = new Set(); for (const h of l) for (const q of h.p) ed.sel.add(q); if (l.length) ed.anchor = l[l.length - 1].top; }
/** what was just put between a and z is picked, whole */
function enPickIn(a, z) { enTh = {}; const l = enThings().filter(h => h.top[0] >= a - 1 && h.top[0] <= z + 1); if (l.length) enPick(l); else ed.sel = new Set(ed.pts.filter(q => q[0] >= a - 1 && q[0] <= z + 1)); }
const enPart = t => ed.sections.find(s => t >= s[1] * 1000 - 5 && t < s[2] * 1000 - 5)?.[0] || '';

// ---------------------------------------------------------------- counting in beats
/** the song's beats without holes (a break without a beat goes on counting), 120 a minute when there are none */
let enGr = {};
function enGrid() {
    const end = edDur() + 4000; if (enGr.b === ed.beats && enGr.end === end) return enGr.g;
    const b = ed.beats?.length > 3 ? ed.beats : null, g = [];
    if (!b) for (let t = 0; t <= end; t += 500) g.push(t);
    else {
        const gaps = b.slice(1).map((t, i) => t - b[i]).sort((x, y) => x - y), m = gaps[gaps.length >> 1];
        for (let t = b[0] - m; t > -m; t -= m) g.unshift(t);
        b.forEach((t, i) => { if (i) { const n = Math.round((t - b[i - 1]) / m); for (let k = 1; k < n; k++) g.push(b[i - 1] + (t - b[i - 1]) * k / n); } g.push(t); });
        for (let t = b[b.length - 1] + m; t <= end; t += m) g.push(t);
    }
    enGr = { b: ed.beats, end, g }; return g;
}
function enB(t) { const g = enGrid(); let lo = 0, hi = g.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g[m] <= t) lo = m; else hi = m - 1; } lo = Math.min(lo, g.length - 2); return lo + (t - g[lo]) / (g[lo + 1] - g[lo]); }
function enAt(b) { const g = enGrid(), i = clamp(Math.floor(b), 0, g.length - 2); return g[i] + (g[i + 1] - g[i]) * (b - i); }

// ---------------------------------------------------------------- shapes and patterns
const EN_SV = { fade: 'Fade', block: 'Block', swell: 'Swell', spike: 'Spike' }, EN_SS = { even: 'Even', slam: 'Slam', pull: 'Quick up', stay: 'Stay up' };
/** one hit or stroke as points; a vibrator's shapes are the ones a steamyscript draws (sfile.rs draw_hits) */
function enShape(s, t, len, v, lo = 0) {
    const at = (f, y) => [Math.round(t + len * f), Math.round(clamp(y, 0, 100))], half = lo + (v - lo) * .45, e = (f, a, b) => clamp(len * f, a, b) / len;
    if (s === 'block') { const k = e(.12, 10, 40); return [at(0, lo), at(k, v), at(1 - k, v), at(1, lo)]; }
    if (s === 'swell') return [at(0, lo), at(.45, half), at(.8, v), at(1, lo)];
    if (s === 'fade') return [at(0, lo), at(e(.1, 10, 40), v), at(.45, half), at(1, lo)];
    if (s === 'spike') return [at(0, lo), at(e(.3, 10, 80), v), at(1, lo)];
    if (s === 'stay') return [at(0, lo), at(.27, v), at(.73, v), at(1, lo)];
    return [at(0, lo), at({ slam: .72, pull: .28 }[s] || .5, v), at(1, lo)];
}
const enLine = (P, t) => { if (t <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (t <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (t - P[i - 1][0]) / Math.max(1, P[i][0] - P[i - 1][0]); return P[P.length - 1][1]; };
/** which shape is this one most like ('' = its own) */
function enIs(h) {
    const t = enT0(h), len = enLen(h), v = enV(h), lo = enLo(h), F = [.08, .2, .32, .45, .58, .7, .82, .94]; let best = '', d = .11;
    for (const s of Object.keys(enDeep() ? EN_SS : EN_SV)) { const q = enShape(s, t, len, v, lo), e = F.reduce((n, f) => n + Math.abs(enLine(q, t + len * f) - enLine(h.p, t + len * f)), 0) / F.length / Math.max(1, v - lo); if (e < d) { d = e; best = s; } }
    return best;
}
// patterns count in beats, so they fit every song: [key, name, [[from, length, strength, shape, bottom]], beats]. Your own ones are points: { pts: [[beat, height]] }
const EN_PV = [['hit', 'Hit', [[0, .52, 1, 'fade']], 1], ['soft', 'Soft', [[0, .5, .55, 'fade']], 1], ['long', 'Long', [[0, .92, 1, 'block']], 1], ['double', 'Double', [[0, .34, 1, 'fade'], [.5, .34, .8, 'fade']], 1],
    ['gallop', 'Gallop', [[0, .3, 1, 'fade'], [.5, .2, .6, 'spike'], [.75, .2, .75, 'spike']], 1], ['swell', 'Swell', [[0, 1.9, 1, 'swell']], 2], ['heart', 'Heartbeat', [[0, .24, 1, 'spike'], [.3, .22, .65, 'spike']], 1]];
const EN_PS = [['full', 'Full', [[0, 1, 1, 'even', 0]], 1], ['tip', 'At the tip', [[0, .5, 1, 'even', .6], [.5, .5, 1, 'even', .6]], 1], ['base', 'Deep', [[0, .5, .4, 'even', 0], [.5, .5, .4, 'even', 0]], 1], ['slam', 'Slam', [[0, 2, 1, 'slam', 0]], 2],
    ['slow', 'Slow', [[0, 2, 1, 'even', 0]], 2], ['tease', 'Tease', [[0, .5, 1, 'even', .7], [.5, .5, 1, 'even', .7], [1, 1, 1, 'even', 0]], 2], ['stay', 'Stay up', [[0, 2, 1, 'stay', 0]], 2]];
const EN_REST = ['rest', 'Rest', [], 1];
const enMine = () => { try { const l = JSON.parse(localStorage.getItem('st-ed-pats') || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; } };
const enKeepMine = l => { try { localStorage.setItem('st-ed-pats', JSON.stringify(l.slice(0, 40))); } catch (_) {} };
const enPats = () => { const k = enDeep() ? 'stroke' : 'vibrate'; return [...(enDeep() ? EN_PS : EN_PV), ...enMine().filter(m => m.toy === k).map(m => [m.id, m.name, m, m.n]), EN_REST]; };
const enPat = k => enPats().find(p => p[0] === k) || enPats()[0];
/** a pattern from beat b on, this strong (a stroker: this deep) */
function enPatPts(p, b, v) {
    const d = enDeep(), out = [];
    if (p[2].pts) { const up = Math.max(...p[2].pts.map(q => q[1])); for (const [x, y] of p[2].pts) out.push([Math.round(enAt(b + x)), Math.round(clamp(d ? up - (up - y) * v / 100 : y * v / 100, 0, 100))]); }
    else for (const [a, l, k, s, lo = 0] of p[2]) { const t = enAt(b + a), len = enAt(b + a + l) - t; out.push(...(d ? enShape(s, t, len, k * 100, k * 100 - (k - lo) * v) : enShape(s, t, len, v * k))); }
    return out.filter((q, i) => !i || q[0] - out[i - 1][0] > 1);
}
/** the brush over these beats */
function enBrush(a, b) {
    const p = enPat(EN.brush), out = [];
    for (let x = a; x < b - .01; x += p[3]) out.push(...enPatPts(p, x, EN.brushV * (EN.grow && b - a > p[3] ? .3 + .7 * (x - a) / (b - a - p[3]) : 1)));
    return out;
}
/** the script with other points from a to b; the line before and after stays as it was */
function enCut(P, a, b, add) {
    a = Math.max(0, Math.round(a)); b = Math.round(b); const d = enDeep(); add = add.filter(q => q[0] >= a - 1 && q[0] <= b + 1).sort((x, y) => x[0] - y[0]);
    if (!add.length) { const y = d && P.length ? Math.round(enLine(P, a)) : 0; add = [[a, y], [b, y]]; }
    if (!P.length) return add;
    const L = P.filter(q => q[0] < a - 1), R = P.filter(q => q[0] >= b - 1), out = [...add], f = add[0], z = add[add.length - 1], mid = (p, q, t) => p[1] + (q[1] - p[1]) * (t - p[0]) / Math.max(1, q[0] - p[0]);
    if (L.length) { const l = L[L.length - 1], t = a - 20, y = enLine(P, t); if (l[0] < t - 5 && Math.abs(y - mid(l, f, t)) > 3) out.unshift([t, Math.round(y)]); }
    if (R.length) {
        const r = R[0];
        if (r[0] - z[0] < 3) out.pop();   // (the next one starts where this one ends: its own point stays)
        else { if (z[0] < b - 30 && Math.abs(r[1] - z[1]) > 3) out.push([b - 1, z[1]]); const t = b + 20, y = enLine(P, t); if (r[0] > t + 5 && Math.abs(y - mid(out[out.length - 1], r, t)) > 3) out.push([t, Math.round(y)]); }
    }
    return [...L, ...out, ...R];
}

// ---------------------------------------------------------------- changing them
/** how the points were, so every pull counts from its start */
const enWas = l => { const m = new Map(); for (const h of l) for (const q of h.p) m.set(q, [q[0], q[1]]); return m; };
function enSetV(h, W, v) {
    const a = W.get(h.p[0])[1], z = W.get(h.p[h.p.length - 1])[1], v0 = W.get(h.top)[1], k = h.p.indexOf(h.top); v = clamp(v, Math.max(a, z) + 6, 100);
    for (const q of enInner(h)) { const base = h.p.indexOf(q) <= k ? a : z; q[1] = Math.round(v0 - base < 1 ? v : base + (W.get(q)[1] - base) * (v - base) / (v0 - base)); }
}
function enSetLo(h, W, lo) {
    const v0 = W.get(h.top)[1], k = h.p.indexOf(h.top); lo = Math.round(clamp(lo, 0, v0 - 6));
    for (const q of enInner(h)) { const base = W.get(h.p[h.p.indexOf(q) <= k ? 0 : h.p.length - 1])[1]; q[1] = Math.round(v0 - (v0 - W.get(q)[1]) * (v0 - lo) / Math.max(1, v0 - base)); }
    h.p[0][1] = h.p[h.p.length - 1][1] = lo;
}
function enSetLen(h, W, len) {
    const t0 = W.get(h.p[0])[0], l0 = W.get(h.p[h.p.length - 1])[0] - t0, nx = ed.pts[ed.pts.indexOf(h.p[h.p.length - 1]) + 1];
    len = clamp(len, 50, nx ? Math.max(l0, nx[0] - (enDeep() ? 60 : 10) - t0) : 20000);
    for (const q of h.p) q[0] = Math.round(t0 + (W.get(q)[0] - t0) * len / Math.max(1, l0));
}
/** in time, never over a neighbour */
function enShift(W, dt) {
    let lo = -Infinity, hi = Infinity; const P = ed.pts;
    for (let i = 0; i < P.length; i++) { const w = W.get(P[i]); if (!w) continue; if (!i) lo = Math.max(lo, -w[0]); else if (!W.has(P[i - 1])) lo = Math.max(lo, P[i - 1][0] + 1 - w[0]); if (i < P.length - 1 && !W.has(P[i + 1])) hi = Math.min(hi, P[i + 1][0] - 1 - w[0]); }
    dt = Math.round(clamp(dt, lo, hi)); for (const [q, w] of W) q[0] = w[0] + dt; return dt;
}
const enSnap = () => JSON.stringify(ed.pts);
function enName(n) { EN.names.set(enSnap(), n); if (EN.names.size > 400) EN.names.delete(EN.names.keys().next().value); }
/** one step with a name (What you did) */
function enDo(name, fn) { enBefore(false); EN.same = null; EN.sl = null; edChange(fn); enTh = {}; enName(name); enRender(); }
/** the same after a pull with the mouse or a slider: the points are already where they should be */
function enCommit(pre, name) {
    EN.same = null; ed.undo.push(pre); if (ed.undo.length > 200) ed.undo.shift(); ed.redo = []; ed.ghost = null; ed.prop = null;
    ed.pts.sort((a, b) => a[0] - b[0]); for (let i = ed.pts.length - 1; i > 0; i--) if (ed.pts[i][0] - ed.pts[i - 1][0] < 1) { const k = ed.sel.has(ed.pts[i - 1]) && !ed.sel.has(ed.pts[i]) ? i : i - 1; ed.sel.delete(ed.pts[k]); ed.pts.splice(k, 1); }
    ed.dirty = true; enTh = {}; enName(name); edPreview(); edRender();
}
const enChange = (name, fn) => { const l = enPicked(); if (!l.length) return; const W = enWas(l); enDo(`${name}, ${l.length} ${enN(l.length)}`, () => l.forEach((h, i) => fn(h, W, i, l))); };
/** other points in the place of these (the picked stay picked) */
function enSwap(name, l, make) {
    if (!l.length) return; const out = new Set(), add = [];
    for (const h of l) { h.p.forEach((q, i) => { if (i && i < h.p.length - 1 || q === h.top) out.add(q); }); add.push(...make(h).slice(1, -1)); }
    enDo(name, () => { const keep = new Set([...ed.sel].filter(q => !out.has(q))); ed.pts = ed.pts.filter(q => !out.has(q)).concat(add); ed.sel = new Set([...keep, ...add]); });
}
/** Delete: a hit goes with its ends, a stroke leaves the line at the bottom. false = nothing whole is picked, then the dots go (edTool) */
function enDelete() {
    if (!enOn()) return false; const l = enPicked(); if (!l.length) return false;
    const all = new Set(l.flatMap(h => enInner(h))), n = l.length, solo = ed.sel.size === 1;
    if (solo && l[0].p.length > 3) return false;   // (one dot of a hit with more of them)
    enDo(`Deleted ${n} ${enN(n)}`, () => { ed.pts = ed.pts.filter(q => !all.has(q)); const end = new Set(l.flatMap(h => [h.p[0], h.p[h.p.length - 1]])); for (let i = ed.pts.length - 2; i > 0; i--) if (end.has(ed.pts[i]) && Math.abs(enLine([ed.pts[i - 1], ed.pts[i + 1]], ed.pts[i][0]) - ed.pts[i][1]) <= 1) ed.pts.splice(i, 1); ed.sel.clear(); }); return true;   // (its ends go too where the line is straight now)
}
/** Shift + arrows. A hit gets stronger or softer, its quiet ends stay quiet */
function enNudge(dt, dv) {
    if (!enOn()) return false; const l = enPicked(); if (!l.length || ed.sel.size === 1) return false;
    const W = enWas(l); enDo(dv ? `${dv > 0 ? 'Up' : 'Down'} a bit, ${l.length} ${enN(l.length)}` : `Moved ${l.length} ${enN(l.length)}`, () => { if (dv) l.forEach(h => enSetV(h, W, W.get(h.top)[1] + dv)); else enShift(W, dt); }); return true;
}
const enGo = t => { video().currentTime = clamp(t, 0, edDur()) / 1000; };
const EN_T = {
    soft: () => enChange(enDeep() ? 'Shorter' : 'Softer', (h, W) => { const v = W.get(h.top)[1]; if (enDeep()) enSetLo(h, W, v - Math.max(10, (v - Math.min(W.get(h.p[0])[1], W.get(h.p[h.p.length - 1])[1])) * .85)); else enSetV(h, W, Math.max(8, v * .88)); }),
    hard: () => enChange(enDeep() ? 'Deeper' : 'Stronger', (h, W) => { const v = W.get(h.top)[1]; if (enDeep()) enSetLo(h, W, v - (v - Math.min(W.get(h.p[0])[1], W.get(h.p[h.p.length - 1])[1])) * 1.18); else enSetV(h, W, v * 1.12); }),
    short: () => enDeep() ? edTool('double') : enChange('Shorter', (h, W) => enSetLen(h, W, enLen(h) * .8)), long: () => enDeep() ? edTool('half') : enChange('Longer', (h, W) => enSetLen(h, W, enLen(h) * 1.25)),
    again: () => {
        const l = enPicked(); if (!l.length) return; const b0 = Math.floor(enB(enT0(l[0])) + .05), n = Math.max(1, Math.ceil(enB(enT1(l[l.length - 1])) - b0 - .1)), P = [...new Set(l.flatMap(h => h.p))];
        const add = P.map(q => [Math.round(enAt(enB(q[0]) + n)), q[1]]), a = Math.min(enAt(b0 + n), add[0][0]), z = Math.max(enAt(b0 + 2 * n), add[add.length - 1][0]);
        enDo(`Again, ${l.length} ${enN(l.length)}`, () => { ed.pts = enCut(ed.pts, a, z, add); enPickIn(a, z); });
    },
    loop: () => { const l = enPicked(); if (ed.loop || !l.length) ed.loop = null; else { ed.loop = [enAt(Math.floor(enB(enT0(l[0])) + .05)), enAt(Math.ceil(enB(enT1(l[l.length - 1])) - .05))]; enGo(ed.loop[0]); video().play().catch(() => {}); } enRender(); },
    del: () => edTool('delete'),
};
/** the script as it came: its line lies on top and the toy plays it. Only to look at and to feel, nothing changes */
function enBefore(on) {
    if (EN.before === on) return; EN.before = on;
    if (on) { const p = JSON.parse(ed.undo[0] || enSnap()); ed.ghost = { pts: p, note: '' }; clearTimeout(edPreviewT); invoke('edit_preview', { actions: p.length >= 2 ? p : [[0, 0], [1, 0]], key: cur?.info?.key }).catch(() => {}); }
    else { ed.ghost = null; edPreview(); }
}
const enStates = () => [...ed.undo, enSnap(), ...[...ed.redo].reverse()];
function enGoTo(i) {
    const l = enStates(); if (!l[i]) return; EN.before = false; EN.same = null;
    ed.undo = l.slice(0, i); ed.redo = l.slice(i + 1).reverse(); ed.pts = JSON.parse(l[i]); ed.sel.clear(); ed.ghost = ed.prop = null; ed.dirty = true; enTh = {}; edPreview(); edRender();
}
/** a suggestion: dashed until it's kept (edit.js edPropose) */
function enPropose(next, what, after, name) { const j = JSON.stringify([...next].sort((a, b) => a[0] - b[0])); EN.names.set(j, name || what); enBefore(false); EN.same = null; edPropose(next, what, after); }

// ---------------------------------------------------------------- the same one in the other bars
function enSameAsk(h, was) {
    const b = enB(was.t), k = enPart(was.t), l = enThings().filter(q => q !== h && enPart(enT0(q)) === k && Math.abs(((enB(enT0(q)) - b) % 4 + 6) % 4 - 2) < .06 && Math.abs(enV(q) - was.v) < 4 && Math.abs(enLo(q) - was.lo) < 4 && Math.abs(enLen(q) - was.len) < 40);
    if (l.length < 2) return; EN.same = { l, h, was, j: enSnap() }; enRender();
}
function enSameAll() {
    const s = EN.same; EN.same = null; if (!s) return; let P = ed.pts; const pts = s.h.p.map(q => [q[0], q[1]]);
    for (const q of s.l) { const d = enT0(q) - s.was.t; P = enCut(P, Math.min(enT0(q), enT0(s.h) + d), Math.max(enT1(q), enT1(s.h) + d), pts.map(x => [x[0] + d, x[1]])); }
    enDo(`The same on ${s.l.length} more`, () => { ed.pts = P; ed.sel.clear(); });
}

// ---------------------------------------------------------------- drawing: what's picked, over the old edit's own lines and dots
function enFrame() {
    if (!enOn() || EN.cards) return;
    const cv = $('#en-cv'); if (!cv?.clientWidth) return; const { g, W, H } = edCanvas(cv), t1 = ed.t0 + ed.span, now = video().currentTime * 1000, X = t => edX(t, W), Y = v => edY(v, H), play = !video().paused;
    g.clearRect(0, 0, W, H);
    const line = (P, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); let on = false; for (let i = 0; i < P.length; i++) { if (P[i + 1]?.[0] < ed.t0) continue; on ? g.lineTo(X(P[i][0]), Y(P[i][1])) : g.moveTo(X(P[i][0]), Y(P[i][1])); on = true; if (P[i][0] > t1) break; } g.stroke(); };
    const body = (h, col) => { const lo = Y(enDeep() ? enLo(h) : 0); g.fillStyle = col; g.beginPath(); g.moveTo(X(enT0(h)), lo); for (const q of h.p) g.lineTo(X(q[0]), Y(q[1])); g.lineTo(X(enT1(h)), lo); g.closePath(); g.fill(); };
    if (EN.before && ed.ghost) { g.fillStyle = 'rgba(7,6,10,.78)'; g.fillRect(0, ED_TOP, W, H - ED_TOP); line(ed.ghost.pts, '#fff', 2); g.fillStyle = '#fff'; for (const q of ed.ghost.pts) if (q[0] >= ed.t0 && q[0] <= t1 && ed.span < 20000) g.fillRect(X(q[0]) - 3, Y(q[1]) - 3, 6, 6); }
    // which bar this is
    if (ed.beats?.length && ed.span < 30000) { const per = ed.span > 14000 ? 4 : 1; g.fillStyle = 'rgba(255,255,255,.45)'; g.font = '500 10.5px system-ui, Segoe UI, sans-serif'; const d = ed.downs?.length ? ed.downs : ed.beats.filter((_, i) => i % 4 === 0); for (let i = 0; i < d.length; i++) if (d[i] >= ed.t0 && d[i] <= t1 && i % per === 0 && X(d[i]) > 40) g.fillText(`bar ${i + 1}`, X(d[i]) + 5, ED_TOP + 12); }
    const pick = enPicked(), dr = EN.drag;
    if (dr?.W && dr.moved) for (const h of dr.l) line(h.p.map(q => dr.W.get(q)), 'rgba(255,255,255,.35)', 1);
    for (const h of pick) if (enT1(h) >= ed.t0 && enT0(h) <= t1) body(h, 'rgba(57,243,255,.2)');
    const hot = EN.way === 'grab' && !play ? pick.length === 1 ? pick[0] : EN.hover?.h : null;
    if (EN.hover?.h && !pick.includes(EN.hover.h) && !dr) body(EN.hover.h, 'rgba(255,255,255,.1)');
    if (hot && !(dr && !['v', 'lo', 'len'].includes(dr.kind))) { const G = enGrips(hot, W, H); g.fillStyle = '#fff'; g.fillRect(G.v[0] - 12, G.v[1] - 2, 24, 3); if (G.lo) g.fillRect(G.lo[0] - 12, G.lo[1] - 1, 24, 3); g.fillRect(G.len[0] - 1, G.len[1] - 11, 3, 22); }
    // the brush
    const pt = EN.paint || (EN.way === 'paint' && EN.hover && !play ? [Math.floor(enB(edT(EN.hover.x, W))), Math.floor(enB(edT(EN.hover.x, W))) + enPat(EN.brush)[3]] : null);
    if (pt && pt[0] >= 0) { const a = X(enAt(pt[0])), b = X(enAt(pt[1])); g.fillStyle = EN.paint ? 'rgba(57,243,255,.12)' : 'rgba(255,255,255,.07)'; g.fillRect(a, ED_TOP, b - a, H - ED_TOP); const add = enBrush(pt[0], pt[1]); if (add.length) line(add, EN.paint ? '#fff' : 'rgba(255,255,255,.7)', 2); }
    if (EN.taps) { g.fillStyle = 'rgba(57,243,255,.6)'; for (const h of EN.taps) { const y = enDeep() ? 100 - h.v : h.v; g.fillRect(X(h.t), Y(Math.max(y, 4)), Math.max(3, ((h.len || Math.max(40, now - h.t)) / ed.span) * W), Y(0) - Y(Math.max(y, 4))); } }
    if (dr?.kind === 'box' && dr.moved) { const x = Math.min(dr.x0, dr.x), y = Math.min(dr.y0, dr.y); g.fillStyle = 'rgba(57,243,255,.1)'; g.strokeStyle = '#39f3ff'; g.lineWidth = 1; g.fillRect(x, y, Math.abs(dr.x - dr.x0), Math.abs(dr.y - dr.y0)); g.strokeRect(x + .5, y + .5, Math.abs(dr.x - dr.x0), Math.abs(dr.y - dr.y0)); }
    enFloat(pick, W, H, play);
    const tm = $('#en-time'), s = edFmt(now), pb = $('#en-play'), pl = play ? '❚❚' : '▶'; if (tm && tm.textContent !== s) tm.textContent = s; if (pb && pb.textContent !== pl) pb.textContent = pl;
}
/** where its three handles are: above the top, under the bottom (a stroke), at its end */
function enGrips(h, W, H) {
    const x = edX((h.p.find(q => q[1] >= enV(h) - 1) || h.top)[0], W) / 2 + edX(h.top[0], W) / 2, y = edY(enV(h), H), x1 = edX(enT1(h), W), lo = edY(enLo(h), H);
    return { v: [x, Math.max(ED_TOP + 3, y - 10)], lo: enDeep() ? [x, Math.min(H - 3, lo + 7)] : null, len: [x1 + 10, enDeep() ? (y + lo) / 2 : Math.max(ED_TOP + 14, lo - Math.max(16, (lo - y) * .3))] };
}
/** the few things you do most, right above what's picked */
function enFloat(l, W, H, play) {
    const el = $('#en-float'), d = enDeep(); if (EN.way !== 'grab' || !l.length || play || EN.drag?.moved || ed.prop || EN.same || EN.before) { if (!el.hidden) el.hidden = true; return; }
    const k = `${d}|${l.length > 1}|${!!ed.loop}`; if (el.dataset.k !== k) { el.dataset.k = k; const b = (t, n) => `<button data-t="${t}">${n}</button>`; el.innerHTML = b('soft', d ? 'Shorter' : 'Softer') + b('hard', d ? 'Deeper' : 'Stronger') + (d ? l.length > 1 ? '<i></i>' + b('long', 'Half tempo') + b('short', 'Double') : '' : '<i></i>' + b('short', 'Shorter') + b('long', 'Longer')) + '<i></i>' + b('again', 'Again →') + b('loop', ed.loop ? 'Stop the loop' : 'Loop') + '<i></i>' + b('del', 'Delete'); }
    el.hidden = false; const x0 = clamp(edX(enT0(l[0]), W), 0, W), x1 = clamp(edX(enT1(l[l.length - 1]), W), 0, W), top = Math.min(...l.filter(h => enT1(h) >= ed.t0 && enT0(h) <= ed.t0 + ed.span).map(h => edY(enV(h), H)), H), r = $('#en-cv').offsetTop, w = el.offsetWidth;
    if (x1 - x0 < 1) { el.hidden = true; return; }
    const s = `translate(${Math.round(clamp((x0 + x1) / 2 - w / 2, 6, Math.max(6, W - w - 6)))}px, ${Math.round(r + top - 56)}px)`; if (el.style.transform !== s) el.style.transform = s;
}

// ---------------------------------------------------------------- the mouse
function enUnder(x, y, W, H) {
    if (y < ED_TOP) return null;
    const pick = enPicked(), one = pick.length === 1 ? pick[0] : EN.hover?.h;
    if (one && ed.pts.includes(one.top)) { const G = enGrips(one, W, H), near = (p, a, b) => p && Math.abs(x - p[0]) <= a && Math.abs(y - p[1]) <= b; if (near(G.v, 15, 5)) return { h: one, part: 'v' }; if (near(G.lo, 15, 5)) return { h: one, part: 'lo' }; if (near(G.len, 6, 14)) return { h: one, part: 'len' }; }
    const dot = edHit(x, y, W, H); if (dot) return { dot, h: enThings().find(h => h.p.includes(dot)), part: 'dot' };
    const t = edT(x, W), v = edP(y, H), px = ed.span / W, h = enThings().find(q => t >= enT0(q) - 3 * px && t <= enT1(q) + 3 * px && v <= enLine(q.p, t) + 6 && v >= (enDeep() ? enLo(q) - 6 : 0));
    return h ? { h, part: 'move' } : null;
}
const EN_CUR = { len: 'ew-resize', v: 'ns-resize', lo: 'ns-resize', move: 'grab', dot: 'move' };
function enMouse() {
    const cv = $('#en-cv'), pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width, H: r.height }; };
    let clickT = 0, last = null;   // (a click moves the playhead a moment later, so a double click still knows where it was)
    cv.addEventListener('pointerdown', e => {
        if (!cur || e.button > 1) return; const { x, y, W, H } = pos(e); cv.setPointerCapture(e.pointerId); enBefore(false); const now = performance.now();
        if (e.button === 1 || EN.way === 'tap') { e.preventDefault(); if (ed.rec || EN.taps && e.button !== 1) return; EN.drag = { kind: 'slide', x0: x, t: video().currentTime * 1000 }; cv.style.cursor = 'grabbing'; return; }
        if (ed.rec) return; if (EN.same) { EN.same = null; enRender(); }
        if (ed.cmp && y > H - 9) { const t = edT(x, W), s = (ed.cmp.spots || []).find(q => q.a <= t && t < q.b); if (s) { enGo(s.a); return; } }   // (1.167.0: Compare's strip)
        if (y < ED_TOP && ed.sections.length) { const t = edT(x, W) / 1000, s = ed.sections.find(q => q[1] <= t && t < q[2]); if (!s) return; if (EN.way === 'paint') enFill([s], `${enPat(EN.brush)[1]} on this ${s[0]}`); else { enPick(enThings().filter(h => h.top[0] >= s[1] * 1000 - 5 && h.top[0] < s[2] * 1000 - 5)); edRender(); } return; }
        if (!video().paused) video().pause();
        if (EN.way === 'paint') { const b = Math.floor(enB(edT(x, W))); if (b < 0) return; const n = enPat(EN.brush)[3]; EN.drag = { kind: 'paint', a: b, n }; EN.paint = [b, b + n]; return; }
        if (last && now - last.at < 380 && Math.hypot(x - last.x, y - last.y) < 7) { clearTimeout(clickT); const at = last.t; last = null; enNew(at, edP(y, H)); return; }
        const u = enUnder(x, y, W, H);
        if (!u && e.shiftKey) { enDo('A new dot', () => { const q = [Math.max(0, edSnapT(edT(x, W))), Math.round(edP(y, H))]; ed.pts = ed.pts.filter(p => Math.abs(p[0] - q[0]) >= 1); ed.pts.push(q); ed.sel = new Set([q]); }); return; }
        if (!u) { EN.drag = { kind: 'box', x0: x, y0: y, x, y, add: e.ctrlKey || e.metaKey }; return; }
        const on = enPicked(), inSel = u.h && on.includes(u.h);
        if (e.ctrlKey || e.metaKey) { if (u.h) { if (inSel) { const rest = on.filter(h => h !== u.h); enPick(rest); } else enPick([u.h], true); } else if (u.dot) ed.sel.has(u.dot) ? ed.sel.delete(u.dot) : ed.sel.add(u.dot); edRender(); return; }
        if (e.shiftKey && u.h && ed.anchor && ed.pts.includes(ed.anchor)) { const a = Math.min(ed.anchor[0], u.h.top[0]), b = Math.max(ed.anchor[0], u.h.top[0]), k = ed.anchor; enPick(enThings().filter(h => h.top[0] >= a && h.top[0] <= b)); ed.anchor = k; edRender(); return; }
        if (u.part === 'dot' && !(inSel && on.length > 1)) {   // (one dot by itself, like in the old edit)
            ed.sel = new Set([u.dot]); ed.anchor = u.dot; const i = ed.pts.indexOf(u.dot);
            EN.drag = { kind: 'dot', dot: u.dot, x0: x, y0: y, t: u.dot[0], v: u.dot[1], lo: i ? ed.pts[i - 1][0] + 1 : 0, hi: i < ed.pts.length - 1 ? ed.pts[i + 1][0] - 1 : Infinity, pre: enSnap(), l: [], h: u.h, was: u.h && enOf(u.h) };
        } else {
            if (!inSel) enPick([u.h]); const l = enPicked(); EN.drag = { kind: u.part === 'dot' ? 'move' : u.part, x0: x, y0: y, h: u.h, l, W: enWas(l), pre: enSnap(), was: enOf(u.h) };
        }
        edRender();
    });
    cv.addEventListener('pointermove', e => {
        const { x, y, W, H } = pos(e), d = EN.drag;
        if (!d) { if (EN.way === 'grab') { const u = enUnder(x, y, W, H); EN.hover = u; ed.hover = u?.dot || null; cv.style.cursor = u ? EN_CUR[u.part] : y < ED_TOP && ed.sections.length ? 'pointer' : 'crosshair'; } else { EN.hover = { x, y }; ed.hover = null; cv.style.cursor = ed.rec ? 'ns-resize' : EN.way === 'paint' ? y < ED_TOP ? 'pointer' : 'cell' : 'grab'; } return; }
        if (d.kind === 'slide') { enGo(d.t - (x - d.x0) / W * ed.span); return; }
        if (d.kind === 'paint') { const k = Math.floor((Math.floor(enB(edT(x, W))) - d.a) / d.n); EN.paint = k >= 0 ? [d.a, d.a + (k + 1) * d.n] : [Math.max(0, d.a + k * d.n), d.a + d.n]; return; }
        if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 4) return; d.moved = true;
        if (d.kind === 'box') { d.x = x; d.y = clamp(y, ED_TOP, H); return; }
        ed.prop = null; const dt = (x - d.x0) / W * ed.span, dv = edP(y, H) - edP(d.y0, H);
        if (d.kind === 'dot') { d.dot[0] = Math.round(clamp(edSnapT(d.t + dt), d.lo, d.hi)); d.dot[1] = Math.round(clamp(d.v + dv, 0, 100)); }
        else if (d.kind === 'move') { const w = d.W.get(d.h.p[0])[0]; enShift(d.W, edSnapT(w + dt) - w); }
        else for (const h of d.l) { if (d.kind === 'v') enSetV(h, d.W, d.W.get(h.top)[1] + dv); if (d.kind === 'lo') enSetLo(h, d.W, d.W.get(h.p[0])[1] + dv); if (d.kind === 'len') enSetLen(h, d.W, d.W.get(h.p[h.p.length - 1])[0] - d.W.get(h.p[0])[0] + dt); }
        edPreview();
    });
    const up = e => {
        const d = EN.drag; EN.drag = null; if (!d) return; const { x, y, W, H } = pos(e);
        if (d.kind === 'slide') { cv.style.cursor = 'grab'; return; }
        if (d.kind === 'paint') { const [a, b] = EN.paint; EN.paint = null; if (e.type === 'pointercancel') return; enPaint(a, b, `Painted ${enPat(EN.brush)[1]}, ${b - a} beat${b - a === 1 ? '' : 's'}`); return; }
        if (d.kind === 'box') {
            if (!d.moved) { const t = edT(x, W); if (!d.add) ed.sel.clear(); last = { at: performance.now(), x, y, t }; clearTimeout(clickT); clickT = setTimeout(() => { if (EN.way === 'grab' && !EN.drag) enGo(t); }, 260); edRender(); return; }
            const a = edT(Math.min(d.x0, d.x), W), b = edT(Math.max(d.x0, d.x), W), hi = edP(Math.min(d.y0, d.y), H), lo = edP(Math.max(d.y0, d.y), H);
            enPick(enThings().filter(h => h.top[0] >= a && h.top[0] <= b && enV(h) <= hi + 1 && enV(h) >= lo - 1), d.add);
            if (!ed.sel.size) for (const q of ed.pts) if (q[0] >= a && q[0] <= b && q[1] <= hi + 1 && q[1] >= lo - 1) ed.sel.add(q);   // (no whole one inside: the dots in it)
            edRender(); return;
        }
        if (!d.moved) { edRender(); return; }
        const n = d.l.length, w = n > 1 ? `${n} ${enN(n)}` : `a ${enN(1)}`; enCommit(d.pre, d.kind === 'dot' ? 'Moved a dot' : `${{ move: 'Moved', v: enDeep() ? 'Top of' : 'Strength of', lo: 'Bottom of', len: 'Length of' }[d.kind]} ${w}`);
        if (d.h && n < 2) { const h = enThings().find(q => q.top === d.h.top || q.p.includes(d.dot)); if (h) enSameAsk(h, d.was); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (!EN.drag) { EN.hover = null; ed.hover = null; } });
    cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    cv.addEventListener('wheel', e => { e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (e.shiftKey) { edStep(d > 0 ? 1 : -1); return; } ed.span = clamp(ed.span * Math.exp(clamp(d, -120, 120) * (e.ctrlKey && Math.abs(d) < 30 ? .01 : .0019)), ED_MIN_SPAN, ED_MAX_SPAN); }, { passive: false });
    // how high the timeline is
    const gr = $('#en-grip'), tl = $('#v-edit .ed-tl'), set = h => tl.style.setProperty('--en-h', clamp(h, 170, Math.max(170, innerHeight - 380)) + 'px'); let y0 = 0, h0 = 0;
    set(+localStorage.getItem('st-ed-h') || 290); addEventListener('resize', () => set(+localStorage.getItem('st-ed-h') || 290));
    gr.onpointerdown = e => { gr.setPointerCapture(e.pointerId); y0 = e.clientY; h0 = cv.clientHeight; }; gr.onpointermove = e => { if (h0) set(h0 + y0 - e.clientY); };
    gr.onpointerup = gr.onpointercancel = () => { if (h0) { h0 = 0; try { localStorage.setItem('st-ed-h', String(cv.clientHeight)); } catch (_) {} } };
}
const enOf = h => ({ t: enT0(h), v: enV(h), lo: enLo(h), len: enLen(h) });
function enNew(t, v) {
    t = Math.max(0, edSnapT(t)); const b = enB(t), d = enDeep(), z = enAt(b + (d ? 1 : .5)), add = d ? enShape('even', t, z - t, 100, Math.min(80, v)) : enShape('fade', t, z - t, Math.max(12, v));
    enDo(`A new ${enN(1)}`, () => { ed.pts = enCut(ed.pts, t, z, add); enPickIn(t, z); });
}
function enPaint(a, b, name) { enDo(name, () => { ed.pts = enCut(ed.pts, enAt(a), enAt(b), enBrush(a, b)); ed.sel.clear(); }); }
function enFill(parts, name) {
    enDo(name, () => { for (const s of parts) { const a = Math.max(0, Math.round(enB(s[1] * 1000))), b = Math.max(a + 1, Math.round(enB(Math.min(s[2] * 1000, edDur())))); ed.pts = enCut(ed.pts, enAt(a), enAt(b), enBrush(a, b)); } ed.sel.clear(); });
}

// ---------------------------------------------------------------- tapping along
const enPads = {};
/** what the toy hears for a pad: a vibrator is strong while it's held and off between taps, also when the script is one for a stroker
 *  (there "between taps" is the top, 100: for a vibrator that would be full strength, and it's held now) */
const enPadPos = h => enDeep() && toyKind() !== 'vibrate' ? (!h ? 100 : h.v > 60 ? 0 : 50) : h ? h.v : 0;
const enLive = pos => { if (EN.taps) EN.taps.pos = pos; invoke('edit_live', { pos, start: !EN.taps?.sent }).catch(() => {}); if (EN.taps) EN.taps.sent = true; };
function enPadDown(k) {
    if (enPads[k] || !cur || ed.rec) return; const v = video(), t = () => v.currentTime * 1000;
    if (!EN.taps) { if (playNo()) return; edPropDrop(); ed.sel.clear(); EN.taps = []; EN.taps.t0 = t(); EN.taps.c = cur; EN.taps.old = v.playbackRate; v.playbackRate = EN.rate; v.play().catch(enTapEnd); enRender();
        // (1.173.0) the pad's value again and again, or rest between taps: before, a pad held longer than 0.4 s let go and the old script jumped in
        edHold(() => { if (EN.taps?.c !== cur || !$('#v-edit').classList.contains('on')) enTapEnd(); else if (EN.taps.sent) invoke('edit_live', { pos: EN.taps.pos, start: false }).catch(() => {}); }); }
    $(`[data-pad="${k}"]`)?.classList.add('down'); const h = { t: t(), v: +k ? 95 : 50, len: 0 }; enPads[k] = h; EN.taps.push(h); enLive(enPadPos(h));
}
function enPadUp(k) { const h = enPads[k]; if (!h) return; delete enPads[k]; $(`[data-pad="${k}"]`)?.classList.remove('down'); h.len = Math.max(120, video().currentTime * 1000 - h.t); enLive(enPadPos(null)); }
/** pause, Stop, another tab or another way ends the take. It's only a suggestion until it's kept */
function enTapEnd() {
    const l = EN.taps; if (!l) return; edHold(null); for (const k of Object.keys(enPads)) enPadUp(k); EN.taps = null; const v = video(); v.playbackRate = l.old || 1; if (!v.paused) v.pause();
    edPreview(); if (l.c !== cur || !l.length) { enRender(); return; }
    const d = enDeep(), on = l.map(h => { const t = Math.max(0, h.t - EN.late * EN.rate), q = enAt(Math.max(0, Math.round(enB(t) * 2) / 2)); return { t: t + (q - t) * EN.onBeat / 100, len: h.len, v: h.v }; }).sort((a, b) => a.t - b.t).filter((h, i, a) => !i || h.t - a[i - 1].t >= 60);
    let add = []; if (d) on.forEach((h, i) => { const nx = on[i + 1], lo = h.v < 60 ? 55 : 0, z = nx ? Math.min(nx.t, h.t + 2000) : h.t + 400; add.push([Math.round(h.t), lo], [Math.round((h.t + z) / 2), 100]); if (nx && nx.t > z + 1) add.push([Math.round(z), lo]); if (!nx) add.push([Math.round(z), lo]); });
    else on.forEach((h, i) => { const nx = on[i + 1], len = Math.min(h.len, nx ? nx.t - h.t - 10 : 9999); add.push(...enShape(len > 420 ? 'block' : 'fade', h.t, Math.max(50, len), h.v)); });
    const take = { a: Math.min(l.t0, on[0].t), b: Math.max(v.currentTime * 1000, add[add.length - 1][0] + 1), add, n: on.length }; EN.takes.push(take); if (EN.takes.length > 12) EN.takes.shift(); enTake(EN.takes.length - 1);
}
function enTake(i) { const k = EN.takes[i]; if (!k) return; const add = k.add.map(q => [q[0], q[1]]); EN.take = i; enPropose(enCut(ed.pts, k.a, k.b, add), `take ${i + 1} · ${k.n} ${enN(k.n)}`, q => q[0] >= k.a && q[0] <= k.b && add.some(x => x[0] === q[0]), `Take ${i + 1}, ${k.n} ${enN(k.n)}`); enGo(k.a); }

// ---------------------------------------------------------------- the sidebar
const enEsc = s => esc(String(s)), enAvg = (l, f) => l.reduce((a, h) => a + f(h), 0) / Math.max(1, l.length);
const enBeats = n => { const q = Math.round(n * 8) / 8; return { .125: '⅛', .25: '¼', .375: '⅜', .5: '½', .625: '⅝', .75: '¾', .875: '⅞' }[q] || (q < .1 ? 'tiny' : String(q)); };
const enLenB = l => enAvg(l, h => enB(enT1(h)) - enB(enT0(h)));
const enSvg = (P, span, w = 60, h = 24) => { let d = ''; P.forEach((q, i) => { d += `${i ? 'L' : 'M'}${(1 + q[0] / span * (w - 2)).toFixed(1)} ${(h - 1 - q[1] / 100 * (h - 3)).toFixed(1)}`; }); const X = q => (1 + q[0] / span * (w - 2)).toFixed(1); return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="${d}L${X(P[P.length - 1])} ${h - 1}L${X(P[0])} ${h - 1}Z"/><path d="${d}"/></svg>`; };
function enPatSvg(p) { const P = []; if (p[2].pts) P.push(...p[2].pts.map(q => [q[0] * 1000, q[1]])); else for (const [a, l, k, s, lo = 0] of p[2]) P.push(...enShape(s, a * 1000, l * 1000, k * 100, lo * 100).filter(q => !P.length || q[0] > P[P.length - 1][0])); return enSvg(P.length ? P : [[0, 4], [1000, 4]], p[3] * 1000, 80); }
const enCard = (id, head, note, body) => `<div class="ed-card${EN.shut[id] ? ' shut' : ''}" data-card="${id}"><button class="ed-ch" aria-expanded="${!EN.shut[id]}">${head}<em>${note}</em></button><div class="ed-cb">${body}</div></div>`;
const enSlide = (id, name, v, min, max, say) => `<div class="en-row"><span>${name}</span><input type="range" class="rng acc" data-sl="${id}" min="${min}" max="${max}" value="${Math.round(v)}" style="--p:${clamp((v - min) / (max - min), 0, 1) * 100}%" aria-label="${name}"><b data-sv="${id}">${say}</b></div>`;
const EN_WAYS = { grab: ['Grab', 'drag a dot or a whole one · double-click = a new one'], paint: ['Paint', 'pick a pattern, then drag over the beats'], tap: ['Tap', 'press a pad and tap along · Space ends it'] };
function enSide() {
    const el = $('#en-side'); if (!el || EN.sl) return; const l = enPicked(), n = l.length, d = enDeep(), S1 = d ? EN_SS : EN_SV; let h = '';
    if (EN.way === 'grab') {
        const one = n === 1 ? l[0] : null, is = n && n < 60 ? l.map(enIs) : [], fast = d && n && toyKind() === 'stroke' ? Math.max(...l.map(q => Math.max(...q.p.slice(1).map((p, i) => Math.abs(p[1] - q.p[i][1]) / Math.max(1, p[0] - q.p[i][0]) * 1000)))) / edTopSpeed() : 0;
        h += enCard('pick', n ? n > 1 ? `${n} ${enN(n)}` : `This ${enN(1)}` : ed.sel.size ? plural(ed.sel.size, 'dot') : 'Nothing picked', one ? enEsc(enPart(enT0(one))) : n ? 'change together' : '', !n ? `<p>${ed.sel.size ? 'Drag it, or use Shift + the arrow keys.' : `Click a ${enN(1)}, or drag a box around some.`}</p>`
            : `${one ? `<div class="en-row en-when"><span>When</span><span class="en-nud"><button class="s-btn" data-nud="-1">− frame</button><button class="s-btn" data-nud="1">+ frame</button></span><b>${edFmt2(enT0(one))}</b></div>` : ''}
               ${enSlide('v', d ? 'Top' : 'How strong', enAvg(l, enV), 5, 100, Math.round(enAvg(l, enV)) + (d ? '' : ' %'))}${d ? enSlide('lo', 'Bottom', enAvg(l, enLo), 0, 95, Math.round(enAvg(l, enLo))) : ''}${one || !d ? enSlide('len', 'How long', enAvg(l, enLen), 50, Math.max(1500, Math.ceil(enAvg(l, enLen) * 1.5)), enBeats(enLenB(l)) + ' beat') : ''}
               <div class="en-shapes">${Object.entries(S1).map(([k, t]) => `<button class="en-t${is.length && is.every(x => x === k) ? ' on' : ''}" data-shape="${k}">${enSvg(enShape(k, 0, 1000, 100, 0), 1000)}<span>${t}</span></button>`).join('')}</div>${fast ? `<div class="en-fast${fast > 1 ? ' bad' : ''}"><i style="--f:${clamp(fast * 72, 4, 100)}%"></i><span>${fast > 1 ? 'too fast for your stroker' : fast > .7 ? 'fast' : 'an easy speed'}</span></div>` : ''}`);
        if (n > 1) h += enCard('stretch', 'Shape the whole stretch', '', `<div class="en-chips">${[['build', 'Slow build'], ['wave', 'Wave'], ['cliff', 'Cliff'], ['tdrop', 'Tease and drop']].map(([k, t]) => `<button class="en-chip" data-curve="${k}">${t}</button>`).join('')}</div><div class="en-chips">${[['tender', 'Tender'], ['tease', 'Tease'], ['rough', 'Rough'], ['finish', 'Finish']].map(([k, t]) => `<button class="en-chip" data-mood="${k}">${t}</button>`).join('')}</div>`);
        const has = k => ed.sections.some(s => s[0] === k);
        h += enCard('forme', 'Pick for me', '', `<div class="en-chips">${[['strong', d ? 'Deep ones' : 'Strong ones'], ['weak', d ? 'Short ones' : 'Weak ones'], ['other', 'Every other'], has('drop') && ['drop', 'All drops'], one && ['like', 'Ones like this'], one && ['bars', 'Same spot in every bar'], ['all', 'All']].filter(Boolean).map(([k, t]) => `<button class="en-chip" data-for="${k}">${t}</button>`).join('')}</div>`);
        const tl = n || ed.sel.size ? EN_TOOLS.filter(([k]) => (k !== 'paste' || ed.clip?.length) && (k !== 'clean' || !aiHidden()) && (k !== 'mirror' || d) && !(d && (k === 'half' || k === 'double'))) : ed.clip?.length ? EN_TOOLS.filter(([k]) => k === 'paste') : [];
        if (tl.length) h += enCard('tools', 'More tools', '', `<div class="en-chips">${tl.map(([k, t]) => `<button class="en-chip" data-tool="${k}">${t}</button>`).join('')}</div>`);
        h += enCard('pats', 'Patterns', 'at the playhead', `<div class="en-pats">${enPats().filter(q => q[0] !== 'rest').map(q => enPatB(q, 'pat')).join('')}</div><button class="s-btn" data-do="keep" ${n ? '' : 'disabled'}>＋ Keep the picked as a pattern</button>`);
    } else if (EN.way === 'paint') {
        h += enCard('brush', 'Your brush', EN.brush === 'rest' ? `wipes ${enN(2)} away` : '', `<div class="en-pats">${enPats().map(q => enPatB(q, 'brush')).join('')}</div>${enSlide('brush', d ? 'How deep' : 'How strong', EN.brushV, 10, 100, EN.brushV + ' %')}<label class="s-switch${EN.grow ? ' s-on' : ''}" data-do="grow" role="switch" aria-checked="${EN.grow}" tabindex="0"><i></i><span>Grows along the way</span></label>`);
        const kinds = [...new Set(ed.sections.map(s => s[0]))], nm = { calm: 'Calm parts', 'build-up': 'Build-ups', drop: 'Drops', break: 'Breaks', groove: 'Grooves' };
        if (kinds.length) h += enCard('fill', 'Or a whole part at once', '', `<div class="en-chips">${kinds.map(k => `<button class="en-chip" data-fill="${enEsc(k)}">${enEsc(nm[k] || 'Every ' + k)}</button>`).join('')}</div><p>Puts your brush on every one of them.</p>`);
        h += enCard('music', 'Written from the music', '', `<div class="en-chips">${ed.sections.length ? '<button class="en-chip" data-do="mpart">This song part</button>' : ''}<button class="en-chip" data-do="mview">What you see now</button></div><p>Like a Beat, only for that part. You pick its style first.</p>`);
    } else {
        h += enCard('pads', 'Tap along', EN.taps ? 'listening' : 'press a pad to start', `<div class="en-pads"><button class="en-pad" data-pad="0">${d ? 'Short' : 'Soft'}<small>key F</small></button><button class="en-pad" data-pad="1">${d ? 'Full' : 'Strong'}<small>key J</small></button></div>
            <p>${d ? 'Tap each time it should hit the bottom.' : 'Hold a pad for a longer hit.'} The toy follows your fingers.</p><div class="seg en-three">${[[.5, '½×'], [.75, '¾×'], [1, '1×']].map(([v, t]) => `<button data-rate="${v}" class="${EN.rate === v ? 'on' : ''}">${t}</button>`).join('')}</div>`);
        h += enCard('help', 'It helps you', '', `${enSlide('beat', 'To the beat', EN.onBeat, 0, 100, EN.onBeat ? EN.onBeat + ' %' : 'off')}${enSlide('late', 'I tap late', EN.late, 0, 200, EN.late + ' ms')}<p>Everybody taps a bit late. Your taps move back by that much.</p>`);
        h += enCard('takes', 'Your takes', EN.takes.length || 'none yet', EN.takes.length ? `<div class="en-hist">${EN.takes.map((x, i) => `<button data-take="${i}" class="${ed.prop && EN.take === i ? 'on' : ''}">Take ${i + 1} · ${x.n} ${enN(x.n)}</button>`).join('')}</div>` : '<p>Tap the same part a few times, then keep the best one.</p>');
        h += enCard('draw', 'Or draw it with the mouse', '', `<p>The video plays, you move the mouse up and down over the timeline.</p><button class="s-btn" data-do="rec">${ed.rec ? '■ Stop' : '● Record'}</button>`);
    }
    const L = (edProblems.cache || edProblems()).list,   // (the same list as in the old edit)
        ks = Object.keys(ED_CK).filter(k => L.some(x => x.kind === k));
    h += enCard('check', 'Check', ks.length ? '' : 'all good', ks.length ? `<div class="en-ck">${ks.map(k => { const c = edCkN(L, k); return `<button class="en-see" data-see="${k}"><b>${c}</b> ${{ err: 'too fast', close: 'too close to feel', end: 'after the end', warn: `long empty stretch${c > 1 ? 'es' : ''}` }[k]}</button><button class="s-btn" data-fix="${k}">${{ err: 'Slow down', close: 'Take out', end: 'Take out', warn: 'Fill like before' }[k]}</button>`; }).join('')}</div>` : `<p>${d ? 'Nothing too fast' : 'Nothing after the end'}, no long empty stretch.</p>`);
    const st = enStates(), at = ed.undo.length, name = (j, i) => i ? EN.names.get(j) || 'Changed' : ed.undo.length >= 200 ? 'Before' : 'As it came', from = Math.max(0, at - 40);
    h += enCard('hist', 'What you did', at ? enEsc(name(st[at], at)) : 'nothing yet', `${at ? `<div class="seg en-ba"><button data-ba="1" class="${EN.before ? 'on' : ''}">Before</button><button data-ba="0" class="${EN.before ? '' : 'on'}">Now</button></div>` : '<p>Every change lands here. A click takes you back to it.</p>'}<div class="en-hist">${st.map((x, i) => i && (i < from || i > at + 20) ? '' : `<button data-hist="${i}" class="${i === at ? 'on' : i > at ? 'later' : ''}">${enEsc(name(x, i))}</button>`).reverse().join('')}</div>`);
    if (el._h === h) return; el._h = h;
    const f = document.activeElement?.closest?.('#en-side') ? Object.entries(document.activeElement.dataset)[0] : null; el.innerHTML = h;
    if (f) el.querySelector(`[data-${f[0].replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(f[1])}"]`)?.focus();
}
const enPatB = (q, k) => `<span class="en-pw"><button class="en-t${k === 'brush' && enPat(EN.brush)[0] === q[0] ? ' on' : ''}" data-${k}="${q[0]}">${enPatSvg(q)}<span>${enEsc(q[1])}</span></button>${q[2].pts ? `<button class="en-px" data-unpat="${q[0]}" aria-label="Take ${enEsc(q[1])} out">×</button>` : ''}</span>`;
// ---------------------------------------------------------------- 1.167.0: the old edit's tools, here too
// (the user: "keep the new one, move the missing stuff over") The old edit's own cards and buttons come along: the same elements with the
// same wiring, borrowed into #en-more, and back in their place for the old edit (a small mark keeps it).
// (Mirror only for strokers: on a vibrator script every rest would become full strength, TODO 191)
const EN_TOOLS = [['copy', 'Copy'], ['paste', 'Paste'], ['mirror', 'Mirror ⇅'], ['even', 'Even out'], ['snap', 'Snap to beat'], ['smooth', 'Smooth'], ['curve', 'Smooth curves'], ['simplify', 'Simplify'], ['loud', 'From loudness'], ['half', 'Half tempo'], ['double', 'Double'], ['clean', '✦ Clean this part'], ['pattern', 'To home'], ['fillsel', 'Fill this part…']];
const EN_SAY = [['#ed-fill', () => 'Filled a part', 90000], ['#ed-ss-shape button', b => `Every hit: ${b.textContent}`, 8000], ['#ed-ss-up', () => 'A song part stronger'], ['#ed-ss-down', () => 'A song part softer'], ['#ed-ss-back', () => 'Back to the made one'], ['#ed-ss-smooth', () => 'Smooth curves'], ['#ed-numpad button', () => 'Placed a dot'], ['#ed-hit', () => 'A hit'], ['#ed-hitsoft', () => 'A soft hit'], ['#ed-pt', () => 'Moved a dot']];
/** the next change is called this in What you did (the old tools don't name theirs) */
const enSay = (n, wait = 500) => { EN.say = n; EN.sayJ = enSnap(); EN.sayEnd = performance.now() + wait; };
function enSaid(j) { if (!EN.say) return; if (performance.now() > EN.sayEnd) EN.say = ''; else if (j !== EN.sayJ) { if (!EN.names.has(j)) EN.names.set(j, EN.say); EN.say = ''; } }
let enLent = null;
function enLend(here) {
    if (!enLent) {
        if (!here) return; const card = s => $(s).closest('.ed-card');
        enLent = [[$('#ed-part'), '', 'part'], [card('#ed-numpad'), '', 'place'], [card('#ed-cmp-sel'), '', 'cmp'], [$('#ed-ss'), '', 'ss'], [$('#ed-pt'), '#en-exact .ed-cb'], [$('#ed-findbeats'), '#en-beats'],
            [$('#ed-slower'), '#en-speed'], [$('#ed-rate'), '#en-speed'], [$('#ed-faster'), '#en-speed'], [$('.ed-grida'), '#en-view'], [$('#ed-up'), '#en-view']].map(([el, to, k]) => { const mark = document.createComment(''); el.before(mark); return { el, to, k, mark, in: false }; });
    }
    for (const x of enLent) {
        if (x.in === here) continue; x.in = here; const head = x.k && x.el.querySelector('.ed-ch');
        if (here) { if (x.k) { x.el.dataset.more = x.k; $('#en-view').closest('.ed-card').before(x.el); head.tabIndex = 0; head.setAttribute('role', 'button'); } else $(x.to).append(x.el); }
        else { x.mark.after(x.el); if (x.k) { delete x.el.dataset.more; x.el.classList.remove('shut'); head.removeAttribute('tabindex'); head.removeAttribute('role'); } }
    }
}
function enMore() {
    enLend(true); const m = $('#en-more'); m.dataset.way = EN.way; m.classList.toggle('deep', enDeep()); for (const c of m.children) if (c.dataset.more) c.classList.toggle('shut', !!EN.shut[c.dataset.more]);
    $('#en-exact').hidden = EN.way !== 'grab' || ed.sel.size !== 1;
}
function enMoreWire() {
    const m = $('#en-more'), fold = e => { const h = e.target.closest('.ed-ch'), k = h?.parentElement.dataset.more; if (!k) return false; EN.shut[k] = !EN.shut[k]; enMore(); return true; };
    const say = e => { for (const [s, n, w] of EN_SAY) { const b = e.target.closest(s); if (b) { enBefore(false); enSay(n(b), w); return; } } };
    m.addEventListener('click', say, true); m.addEventListener('change', say, true); m.addEventListener('click', fold);
    m.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ed-ch')) { e.preventDefault(); e.stopPropagation(); fold(e); } });
}
/** a part to fill: the picked ones, a song part or what's on screen. Its card opens on top of the sidebar */
function enPartOpen(l, tab) { if (l) edPickPart(...l); if (tab) edPartTab(tab); EN.shut.part = false; enMore(); $('#v-edit .ed-panel').scrollTop = 0; }
function enTool(k) {
    if (k === 'copy') { edTool(k); enRender(); return; } const n = enPicked().length; enSay((EN_TOOLS.find(x => x[0] === k)?.[1] || '').replace(/[✦⇅…]/g, '').trim() + (n && k !== 'paste' ? `, ${n} ${enN(n)}` : ''));
    if (k === 'curve') { if (ed.sel.size < 2) toast('Pick two points or more'); else edSsSmooth(); } else edTool(k); if (k === 'fillsel') enPartOpen();
}
function enBar() {
    const el = $('#en-bar'); if (!el) return; const save = edCanSave();
    const h = `<div class="seg en-ways">${Object.entries(EN_WAYS).map(([k, w]) => `<button data-way="${k}" class="${EN.way === k ? 'on' : ''}">${w[0]}</button>`).join('')}</div>
      <span class="ed-sep"></span><button class="s-btn s-btn-icon" data-do="play" id="en-play" aria-label="Play or pause">▶</button><span class="ed-time" id="en-time"></span>
      <span class="ed-sep"></span><span class="muted en-wide">Snap</span><div class="seg ed-snap">${[[1, 'Beat'], [2, '½'], [3, '⅓'], [4, '¼'], [0, 'Off']].map(([v, t]) => `<button data-snap="${v}" class="${ed.snap === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      <span class="ed-sep en-wide"></span><button class="s-btn ed-wavebtn en-wide${ed.showWave ? ' on' : ''}" data-do="wave">〰 Sound</button><button class="s-btn s-btn-icon" data-do="out" aria-label="Zoom out">−</button><button class="s-btn s-btn-icon" data-do="in" aria-label="Zoom in">+</button>
      <span class="en-hint">${EN_WAYS[EN.way][1]}</span><button class="s-btn s-btn-ghost" data-do="old">Old edit</button><button class="s-btn s-btn-icon" data-do="keys" aria-label="Keys">?</button><button class="s-btn${save ? '' : ' s-btn-primary'}" data-do="saveas">Save as…</button>${save ? `<button class="s-btn s-btn-primary" data-do="save"${ed.dirty ? '' : ' disabled'}>${ed.dirty || !ed.savedTo ? 'Save' : '✓ Saved'}</button>` : ''}`;
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
    const q = $('#en-same'), s = EN.same; q.hidden = !s; if (s) q.innerHTML = `<b>This one comes ${s.l.length} more times.</b> Change them too?<button class="s-btn" data-do="justone">Only this one</button><button class="s-btn s-btn-primary" data-do="every">Change all ${s.l.length + 1}</button>`;
}
/** after everything edit.js draws again (edRender calls it) */
function enRender() {
    if (!enOn() || !EN.built) return; const j = enSnap(); enSaid(j); enMore();
    if (EN.before && !ed.ghost) EN.before = false; if (EN.same && EN.same.j !== j) EN.same = null;
    if (!ed.dirty) EN.savedJ = j; else if (j === EN.savedJ && ed.pts.length) { ed.dirty = false; edSavedChip(); $('.tab[data-view="edit"]').classList.remove('ed-dirty'); }   // (undone back to what's saved: nothing to save)
    if (!cur) return; if (ed.savedTo && !ed.dirty && EN.saved !== ed.savedTo) enSaved(); enSide(); enBar(); enHead(); enLocks();
}

// ---------------------------------------------------------------- what the buttons do
let enSw = null;   // a slider that's being pulled: how the points were
function enClick(e) {
    const b = e.target.closest('[data-ba],[data-way],[data-do],[data-tool],[data-snap],[data-t],[data-shape],[data-curve],[data-mood],[data-for],[data-pat],[data-unpat],[data-brush],[data-fill],[data-rate],[data-take],[data-see],[data-fix],[data-hist],[data-nud],#en-side .ed-ch'); if (!b || b.disabled) return; const d = b.dataset; e.preventDefault();
    if (d.ba) { enBefore(d.ba === '1'); enRender(); return; }
    enBefore(false); const l = enPicked();
    if (d.way) { enTapEnd(); if (ed.rec) edRecEnd(); if (ed.prop) edPropDrop(); EN.way = d.way; EN.same = null; EN.hover = null; ed.hover = null; $('#v-edit .ed-panel').scrollTop = 0; if (d.way !== 'grab') ed.sel.clear(); edRender(); }
    else if (d.t) EN_T[d.t]();
    else if (d.tool) enTool(d.tool);
    else if (d.snap) { ed.snap = +d.snap; edRender(); }
    else if (d.shape) { const v = d.shape; enSwap(`${(enDeep() ? EN_SS : EN_SV)[v]}, ${l.length} ${enN(l.length)}`, l, h => { const q = enShape(v, enT0(h), enLen(h), enV(h), enLo(h)); return q; }); }
    else if (d.curve || d.mood) enStretch(b.textContent, l, d);
    else if (d.nud) { const W = enWas(l); enDo('Moved a frame', () => enShift(W, d.nud * edFrameMs())); }
    else if (d.for) enForMe(d.for, l);
    else if (d.pat) { const p = enPat(d.pat), bt = Math.max(0, Math.round(enB(video().currentTime * 1000) * (ed.snap || 4)) / (ed.snap || 4)), a = enAt(bt), z = enAt(bt + p[3]); enDo(`Pattern ${p[1]}`, () => { ed.pts = enCut(ed.pts, a, z, enPatPts(p, bt, 100)); enPickIn(a, z); }); enGo(z); }
    else if (d.unpat) { enKeepMine(enMine().filter(m => m.id !== d.unpat)); enRender(); }
    else if (d.brush) { EN.brush = d.brush; enRender(); }
    else if (d.fill) enFill(ed.sections.filter(s => s[0] === d.fill), `${enPat(EN.brush)[1]} on every ${d.fill}`);
    else if (d.rate) { EN.rate = +d.rate; if (EN.taps) video().playbackRate = EN.rate; enRender(); }
    else if (d.take) enTake(+d.take);
    else if (d.see) { const x = edProblems().list.filter(q => q.kind === d.see); if (!x.length) return; EN.seen = (EN.seen + 1) % x.length; enGo(x[EN.seen].a); if (d.see === 'warn') ed.span = clamp((x[EN.seen].b - x[EN.seen].a) * 1.6, ED_MIN_SPAN, ED_MAX_SPAN); }
    else if (d.fix) { if (d.fix === 'warn') enFillHole(); else edCkFix(d.fix); }
    else if (d.hist) enGoTo(+d.hist);
    else if (d.do) ({ justone: () => { EN.same = null; enRender(); }, every: enSameAll, play: () => togglePlay(), wave: () => $('#ed-wave').click(), in: () => edZoom(.7), out: () => edZoom(1.4), old: () => enLook('old'), keys: () => edKeys(), rec: () => { if (!ed.rec) $(`#ed-recspeed [data-r="${EN.rate}"]`)?.click(); edRecToggle(); enRender(); },
        mpart: () => { const t = video().currentTime, s = ed.sections.find(q => q[1] <= t && t < q[2]) || ed.sections[0]; enPartOpen([s[0], s[1] * 1000, Math.min(s[2] * 1000, edDur())], 'auto'); }, mview: () => enPartOpen(['picked', Math.max(0, ed.t0), Math.min(edDur(), ed.t0 + ed.span)], 'auto'),
        grow: () => { EN.grow = !EN.grow; enRender(); }, save: () => edSave(false), saveas: () => edSave(true), keep: () => enKeep(l) })[d.do]?.();
    else if (b.matches('.ed-ch')) { const k = b.parentElement.dataset.card; EN.shut[k] = !EN.shut[k]; enRender(); }
}
function enKeep(l) {
    if (!l.length) return; const b0 = Math.floor(enB(enT0(l[0])) + .05), P = [...new Set(l.flatMap(h => h.p))], n = Math.max(1, Math.ceil(enB(P[P.length - 1][0]) - b0 - .1)), all = enMine(), k = all.reduce((m, x) => Math.max(m, +x.id.slice(4) || 0), 0) + 1, mx = enDeep() ? 1 : Math.max(...P.map(q => q[1])) / 100;
    enKeepMine([...all, { id: 'mine' + k, name: 'Mine ' + k, toy: enDeep() ? 'stroke' : 'vibrate', n, pts: P.map(q => [Math.round((enB(q[0]) - b0) * 1000) / 1000, Math.round(q[1] / mx)]) }]); enRender(); toast(`Kept as “Mine ${k}”. It’s in Paint too.`);
}
function enStretch(name, l, d) {
    if (l.length < 2) return; const W = enWas(l), dp = enDeep(), n = l.length - 1, big = l.map(h => enV(h) - (dp ? enLo(h) : 0)), top = Math.max(...big);
    const to = (i, f = i / n) => clamp(d.curve ? top * { build: .25 + .75 * f, wave: .6 + .4 * Math.sin(f * Math.PI * 4), cliff: f < .75 ? .4 + .8 * f : .2, tdrop: f < .7 ? .25 + .15 * Math.abs(Math.sin(f * 30)) : 1 }[d.curve] : { tender: big[i] * .6, tease: i % 4 === 3 ? 90 : big[i] * .4, rough: big[i] * 1.35, finish: 100 }[d.mood], 12, 100);
    enDo(`${name}, ${l.length} ${enN(l.length)}`, () => l.forEach((h, i) => dp ? enSetLo(h, W, W.get(h.top)[1] - to(i)) : enSetV(h, W, to(i))));
}
function enForMe(k, l) {
    const all = enThings(), dp = enDeep(), one = l[0], size = h => enV(h) - (dp ? enLo(h) : 0), s = all.map(size).sort((a, b) => a - b), q = f => s[Math.floor((s.length - 1) * f)] ?? 0;
    const f = { strong: h => size(h) >= q(.7) && (size(h) > s[0] || s[0] === s[s.length - 1]), weak: h => size(h) <= q(.3) && (size(h) < s[s.length - 1] || s[0] === s[s.length - 1]), other: (h, i) => i % 2 === 0, drop: h => enPart(h.top[0]) === 'drop', like: h => Math.abs(enV(h) - enV(one)) < 8 && Math.abs(enLo(h) - enLo(one)) < 8 && Math.abs(enLen(h) - enLen(one)) < Math.max(40, enLen(one) * .2), bars: h => enPart(enT0(h)) === enPart(enT0(one)) && Math.abs(((enB(enT0(h)) - enB(enT0(one))) % 4 + 6) % 4 - 2) < .08, all: () => true }[k];
    if ((k === 'like' || k === 'bars') && !one) return; const got = (k === 'other' && l.length > 1 ? l : all).filter(f); enPick(got); edRender(); toast(`${got.length} ${enN(got.length)} picked`);
}
/** a long empty stretch filled with the bar before it, softer */
function enFillHole() {
    const x = edProblems().list.filter(q => q.kind === 'warn'), h = x[EN.seen % x.length] || x[0]; if (!h) return; const s = Math.ceil(enB(h.a) - .05), z = Math.floor(enB(h.b) + .05), d = enDeep(); let f = s - 4, src = []; for (; f > -4; f -= 4) { src = ed.pts.filter(q => q[0] >= enAt(Math.max(0, f)) - 2 && q[0] < enAt(f + 4) - 2); if (src.length > 2 && src.some(q => q[1] !== src[0][1])) break; }   // (the last bar with something in it)
    if (src.length < 3 || f <= -4 || z - s < 2) { toast('There’s nothing right before it to repeat'); return; }
    const up = Math.max(...src.map(q => q[1])), add = []; for (let b = s; b < z; b += 4) for (const q of src) { const at = enB(q[0]) - f + b; if (at < z - .2) add.push([Math.round(enAt(at)), Math.round(d ? up - (up - q[1]) * .6 : q[1] * .6)]); }
    enGo((h.a + h.b) / 2); ed.span = clamp((h.b - h.a) * 1.6, ED_MIN_SPAN, ED_MAX_SPAN); enPropose(enCut(ed.pts, enAt(s), enAt(z), add), 'filled like the bar before, softer', null, 'Filled an empty stretch');
}
function enWire(root) {
    root.addEventListener('click', enClick);
    root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.s-switch')) { e.preventDefault(); e.stopPropagation(); e.target.click(); } });
    root.addEventListener('pointerdown', e => { const p = e.target.closest('[data-pad]'); if (p) { e.preventDefault(); enPadDown(p.dataset.pad); } });
    root.addEventListener('input', e => {
        const el = e.target, k = el.dataset?.sl; if (!k) return; const v = +el.value, say = root.querySelector(`[data-sv="${k}"]`); el.style.setProperty('--p', (v - el.min) / (el.max - el.min) * 100 + '%');
        if (k === 'brush') { EN.brushV = v; say.textContent = v + ' %'; return; } if (k === 'beat') { EN.onBeat = v; say.textContent = v ? v + ' %' : 'off'; return; } if (k === 'late') { EN.late = v; say.textContent = v + ' ms'; return; }
        if (!EN.sl) { enBefore(false); const l = enPicked(); EN.sl = k; enSw = { l, W: enWas(l), pre: enSnap(), was: l.length === 1 ? enOf(l[0]) : null, m: enAvg(l, { v: enV, lo: enLo, len: enLen }[k]) }; }
        const { l, W, m } = enSw; for (const h of l) { const t = W.get(h.top)[1], lo = Math.min(W.get(h.p[0])[1], W.get(h.p[h.p.length - 1])[1]), len = W.get(h.p[h.p.length - 1])[0] - W.get(h.p[0])[0]; if (k === 'v') enSetV(h, W, t * v / Math.max(1, m)); if (k === 'lo') enSetLo(h, W, lo + v - m); if (k === 'len') enSetLen(h, W, len * v / Math.max(1, m)); }
        say.textContent = k === 'len' ? enBeats(enLenB(l)) + ' beat' : v + (k === 'v' && !enDeep() ? ' %' : ''); edPreview();
    });
    root.addEventListener('change', e => { const k = e.target.dataset?.sl; if (!k || !EN.sl) return; const s = enSw, n = s.l.length; EN.sl = enSw = null; enCommit(s.pre, `${{ v: enDeep() ? 'Top' : 'Strength', lo: 'Bottom', len: 'Length' }[k]} of ${n} ${enN(n)}`); if (s.was) { const h = enThings().find(q => q.top === s.l[0].top); if (h) enSameAsk(h, s.was); } });
}
/** the keys of the new edit; the rest is edKey's. true = done here */
function enKey(e) {
    if (!enOn()) return false; if (EN.cards) return true; const k = e.key.toLowerCase();
    if (EN.way === 'tap' && (k === 'f' || k === 'j') && !e.ctrlKey && !e.altKey) { e.preventDefault(); if (!e.repeat) enPadDown(k === 'j' ? '1' : '0'); return true; }
    if (k === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enPick(enThings()); edRender(); return true; }
    if (k === 'escape' && EN.drag?.pre) { const d = EN.drag; EN.drag = null; ed.pts = JSON.parse(d.pre); ed.sel.clear(); enTh = {}; edPreview(); edRender(); return true; }
    { const dg = /^(?:Digit|Numpad)[0-9]$|^NumpadDivide$/.test(e.code), ctrl = e.ctrlKey || e.metaKey, w = !ctrl && !e.altKey ? dg ? 'Placed a dot' : { h: 'A hit', m: 'Mirror', i: 'Mirror', e: 'Evenly spaced', r: 'Took the dots beside it out', home: 'The last stroke again', end: 'Moved a dot here' }[k] : ctrl && k === 'v' ? 'Paste' : ctrl && e.shiftKey && k === 'd' ? 'Repeat' : ''; if (w) enSay(w); }
    if (k === 'escape' && EN.same) { EN.same = null; enRender(); return false; }
    return false;
}

// ---------------------------------------------------------------- the page
function enBuild() {
    if (EN.built) return; EN.built = true; EN.kind = EN.newFor || wantedKind(); const v = $('#v-edit'), tl = v.querySelector('.ed-tl'), panel = v.querySelector('.ed-panel');
    tl.insertAdjacentHTML('afterbegin', '<div id="en-grip" aria-hidden="true"></div><div id="en-bar" class="ed-tbar"></div>');
    $('#ed-canvas').insertAdjacentHTML('afterend', '<canvas id="en-cv"></canvas>'); tl.insertAdjacentHTML('beforeend', '<div id="en-float" hidden></div><div id="en-same" hidden></div>');
    panel.insertAdjacentHTML('afterbegin', `<button id="en-src"></button><div id="en-side"></div><div id="en-more"><div id="en-beats"></div><div class="ed-card" id="en-exact" hidden><div class="ed-ch">This dot, exactly</div><div class="ed-cb"></div></div>
        <div class="ed-card" data-more="view"><div class="ed-ch" tabindex="0" role="button">Speed and view</div><div class="ed-cb"><div class="en-vr"><span>Video speed</span><span id="en-speed"></span></div><div id="en-view"></div></div></div></div>`); v.insertAdjacentHTML('beforeend', '<div id="en-cards" hidden></div>');
    v.querySelector('.ed-warn').insertAdjacentHTML('beforeend', '<button class="s-btn" id="ed-look">New edit</button>');   // (in the line on top: the old bar stays as it was)
    $('#ed-look').onclick = () => enLook('new');
    enWire(tl.querySelector('#en-bar')); enWire($('#en-side')); enMoreWire(); enWire($('#en-float')); enWire($('#en-same')); enMouse(); enCardsWire();
    const off = () => { enPadUp('0'); enPadUp('1'); }; document.addEventListener('pointerup', off); addEventListener('blur', off); document.addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === 'f') enPadUp('0'); if (k === 'j') enPadUp('1'); });
    video().addEventListener('pause', enTapEnd); video().addEventListener('ended', enTapEnd); listen('stopped', enTapEnd);
}
/** the new edit or the old one: the same script, the same undo, nothing is lost by changing over */
function enLook(k) {
    enTapEnd(); if (ed.rec) edRecEnd(); enBefore(false); EN.look = k; EN.drag = EN.hover = EN.same = null; try { localStorage.setItem('st-ed-look', k); } catch (_) {}
    enBuild(); if (k === 'old') { enLend(false); enCards(false); if (ed.snap === 3) ed.snap = 2; } $('#v-edit').classList.toggle('en', enOn()); enTh = {}; edRender(); enLocks();
    if (enOn()) enEnter(true);
}
