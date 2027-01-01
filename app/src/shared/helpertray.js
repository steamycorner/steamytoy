'use strict';
/* steamyhelper's tray and what feeds its effects (1.164.0, the user's pick A of mockup/helper popup (2026-12-23)): ready-made looks as
   small moving pictures, since 1.196.0 in a window on the column right of the video (hlpPlace), pointing at one plays it in a popup (helperpop.js), *Effects* has every effect.
   The effects are in helperfx.js, the six helpers from before in helper.js. A look is kept in S.helper as before (styles, own, edges …)
   plus fx = the new effects {id: how strong}, fxo = their sizes, much = How much, fxCol = own · pic · one of HFX.PAIRS.
   Easy on the eyes is about the person, not the look: it has its own place (st-helper-calm) and no look or style changes it. */
const HLP_OLD = { ring: 'opacity', glow: 'opacity', dot: 'opacity', beat: 'opacity', edge: 'edges', glitch: 'glitch' };
const hlpGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
let hlpCalm = hlpGet('st-helper-calm', 0) === 1;   // (1.190.0: your own looks are styles now, gen-styles.js; styMove brought them over)

// ------------------------------------------------------------------ a look
const hlpFlashOn = H => !!H.edgeFlash || H.flashMode !== 'off';
/** how strong an effect is in this look (0 = off) */
function hlpAmt(H, id) {
    if (id === 'flash') return hlpFlashOn(H) ? H.flashAmt ?? 1 : 0;
    if (!HLP_OLD[id]) return H.fx?.[id] || 0;
    return H.styles.includes(id) ? hown(H, id)[HLP_OLD[id]] ?? .8 : 0;
}
const hlpMix = H => Object.fromEntries(HFX.FX.map(e => [e.id, hlpAmt(H, e.id)]).filter(x => x[1] > 0));
/** this look with one effect at v */
function hlpWith(H, id, v) {
    const on = v > 0;
    if (id === 'flash') return { ...H, edgeFlash: on, flashMode: on ? (H.flashMode === 'off' ? 'ring' : H.flashMode) : 'off', flashAmt: on ? v : H.flashAmt };
    if (!HLP_OLD[id]) { const fx = { ...(H.fx || {}) }; if (on) fx[id] = v; else delete fx[id]; return { ...H, fx }; }
    const n = { ...H, styles: HELPER_STYLES.filter(s => s === id ? on : H.styles.includes(s)) };
    if (on) { const a = Math.min(1, v); if (HLP_OLD[id] === 'opacity') n.own = { ...(H.own || {}), [id]: { ...(H.own?.[id] || {}), opacity: a } }; else n[HLP_OLD[id]] = a; }
    return n;
}
/** this look with exactly these effects; colours and the fine settings stay */
const hlpOf = (H, mix) => HFX.FX.reduce((h, e) => hlpWith(h, e.id, mix[e.id] || 0), H);
const hlpKey = m => Object.keys(m).sort().map(k => k + Math.round(Math.min(HLP_OLD[k] ? 1 : 1.5, m[k]) * 100)).join();
const hlpLookMix = l => l.mix || hlpMix(hlpFull(l.h));
/** a kept look, whole */
const hlpFull = h => { const n = { ...HELPER_DEFAULT, ...h }; if (!Array.isArray(n.styles)) n.styles = []; return n; };
/** what the video shows this frame: your look, How much on top. (1.186.0: pointing at a tile never touches the video any more) */
function hlpShown() {
    const H = helper(), m = clamp(H.much ?? 1, 0, 1.5); if (m === 1) return H;
    if (m < .01) return { ...H, styles: [], fx: {}, edgeFlash: false, flashMode: 'off' };
    const own = { ...(H.own || {}) }; for (const g of ['ring', 'glow', 'dot', 'beat']) own[g] = { ...(own[g] || {}), opacity: Math.min(1, hown(H, g).opacity * m) };
    return { ...H, own, edges: Math.min(1, (H.edges ?? .8) * m), glitch: Math.min(1, (H.glitch ?? .6) * m), flashAmt: Math.min(1, (H.flashAmt ?? 1) * m) };
}

// ------------------------------------------------------------------ colours
/** the new effects' colours: Edges in the picture's colours counts for all of them */
const hlpColMode = H => (H.fxCol || 'own') === 'own' && H.edgeCol === 'picture' ? 'pic' : H.fxCol || 'own';
/** the picture's four sides and all of it together (read by Edges' edgePic), or null while nothing is known */
function hlpPic() { const p = edgePic; if (!p.ready || !p.now.t) return null; const n = p.now; return { ...n, all: [0, 1, 2].map(i => (n.t[i] + n.r[i] + n.b[i] + n.l[i]) / 4) }; }
/** the colours of the six from before when a swatch is picked (called by hcol) */
function hlpCol(H) {
    const m = H.fxCol; if (!m || m === 'own') return null; const pic = m === 'pic' ? hlpPic() : null; if (m === 'pic' && !pic) return null;
    const P = HFX.palette(m, true, pic), hx = c => '#' + c.map(x => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join(''); return { low: hx(P.lo), high: hx(P.hi) };
}

// ------------------------------------------------------------------ the real script, as the effects ask for it
let hlpSrcNow = null, hlpSrcAt = 0;
function hlpSource(kind) {
    const pts = cur?.script?.points, now = performance.now(); if (!pts?.length) return null;
    let s = hlpSrcNow; if (s && s.pts === pts && s.kind === kind && s.c === cur && now - hlpSrcAt < 250) return s;
    hlpSrcAt = now; const t = tset(), p = kind === 'vibrate' ? engineParams() || {} : cur.settings || {}, secs = scriptParts(cur), key = JSON.stringify([p, t.max_vibe, t.max_rate, t.invert, t.stroke_min, t.stroke_max, toyKind(), secs.length, Math.round(video().duration || 0)]);
    if (s && s.pts === pts && s.kind === kind && s.c === cur && s.key === key) return s;
    const hits = scriptHits(pts, kind), end = pts[pts.length - 1][0], C = 8000, grid = new Map();
    const parts = secs.filter(x => Number.isFinite(x[1]) && x[2] > x[1]).map(x => [x[0], x[1], x[2]]).sort((a, b) => a[1] - b[1]), strip = []; let at = 0;
    for (const x of parts) { if (x[1] > at + .05) strip.push(['', at, x[1]]); strip.push(x); at = Math.max(at, x[2]); } if (at * 1000 < end) strip.push(['', at, end / 1000]);
    const before = (L, x, get) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (get(L[m]) <= x) lo = m + 1; else hi = m; } return lo - 1; };
    const lo = (p.stroke_min ?? t.stroke_min ?? 0) / 100, hi = (p.stroke_max ?? t.stroke_max ?? 100) / 100, inv = !!p.invert !== !!t.invert;
    // a vibrator's level comes in pieces of 8 seconds, each worked out once (every sample runs 3 s ahead for the smoothing)
    const piece = n => { let a = grid.get(n); if (!a) { a = vibeLevels(pts, n * C, (n + 1) * C, 2).filter(x => x[0] >= n * C); if (grid.size > 40) grid.clear(); grid.set(n, a); } return a; };
    const level = kind === 'vibrate' ? x => { if (x < 0 || x > end + 3000) return 0; const n = Math.floor(x / C), a = piece(n); if (!a.length) return 0; const i = clamp((x - a[0][0]) / 20, 0, a.length - 1), k = Math.floor(i), q = a[Math.min(k + 1, a.length - 1)][1]; return a[k][1] + (q - a[k][1]) * (i - k); }
        : x => { let v = scriptPos(pts, x); if (inv) v = 1 - v; return 1 - (lo + (hi - lo) * v); };
    const over = Math.min(hits.length ? hits[hits.length - 1][0] : 0, (video().duration || 1e6) * 1000 - 700);   // the last hit, or the video's end when the script runs on
    const snd = hlpSnd, off = cur.settings?.offset_ms || 0, mine = () => snd.key === cur?.info?.key, rests = new Map();
    s = { c: cur, pts, kind, key, rise: kind === 'vibrate' ? 70 : 250, hits, parts, strip, level, len: end, fin: over > 60000 ? [over - 10000, over + 700] : null,
        sound: x => { const w = mine() && snd.wave; return w ? (w[Math.floor((x + off) / 20)] || 0) / 255 : level(x); },
        beat: x => {   // the song's beat when it's known, else the script's own hits count as beats
            const B = mine() ? snd.beats : null; if (B?.length) { const i = before(B, x + off, b => b); if (i >= 0 && i + 1 < B.length && B[i + 1] - B[i] < 2000) return [B[i] - off, B[i + 1] - B[i], snd.no[i]]; }
            const i = before(hits, x, h => h[0]); if (i < 0) return [0, 500, 0]; return [hits[i][0], clamp((hits[i + 1]?.[0] ?? hits[i][0] + 500) - hits[i][0], 200, 1500), i % 4]; },
        heart: x => heartAge(x + off),
        rest: x => { const b = parts.find(q => q[0] === 'break' && q[1] * 1000 <= x && x < q[2] * 1000); if (b) return [b[1] * 1000, b[2] * 1000];
            const i = before(hits, x, h => h[0]); if (i < 0 || i + 1 >= hits.length) return null; if (!rests.has(i)) { const a = hits[i][0] + 700, z = hits[i + 1][0] - 300; rests.set(i, z - a >= 3300 && [.2, .5, .8].every(k => level(a + (z - a) * k) < .12) ? [a, z] : null); }
            const r = rests.get(i); return r && x >= r[0] && x < r[1] ? r : null; } };
    hlpSrcNow = s; return s;
}
/** the beat and the sound of the video that's open, for the effects that follow the song. What steamytoy knows already comes at once; the sound
 *  itself is only read for a look you picked, never for one you just point at */
const hlpSnd = { key: null, beats: null, no: null, wave: null, busy: false, asked: 0 };
async function hlpSound(read) {
    const c = cur, S2 = hlpSnd, k = c?.info?.key; if (!k || !c.info.video_path || S2.busy) return;
    if (S2.key !== k) Object.assign(S2, { key: k, beats: null, no: null, wave: null, asked: 0 });
    if (S2.asked >= (read ? 2 : 1)) return; S2.asked = read ? 2 : 1; S2.busy = true;
    const mine = () => hlpSnd.key === k && cur === c, put = (b, downs) => { b = (b || []).filter(Number.isFinite).sort((x, y) => x - y).filter((t, i, a) => i === 0 || t - a[i - 1] > 50); if (b.length < 8 || !mine()) return;
        let d = 0, n = 0; const D = (downs || []).filter(Number.isFinite).sort((x, y) => x - y); S2.no = b.map((t, i) => { if (!D.length) return i % 4; while (d < D.length && D[d] <= t + 40) { d++; n = i; } return (i - n) % 4; }); S2.beats = b; };
    try {
        const fp = [c.autoPath, c.script?.path].find(p => /\.steamyscript$/i.test(p || '')), fb = fp ? await invoke('script_steamy', { path: fp }).then(s => s?.beat).catch(() => null) : null;
        if (fb) put(fb.beats, fb.downs);
        const params = { ...(c.auto || AUTO_DEFAULTS), shape: 'rhythm', toy: c.auto?.toy || toyKind() || 'vibrate' }, ask = () => invoke('edit_grid', { key: k, videoPath: c.info.video_path, params }); let r;
        try { r = await ask(); } catch (e) { if (String(e) !== 'need-audio' || !read || !mine()) throw e; const env = await decodeEnvelope(c.info.video_path, () => {}); if (!mine()) throw e; await invoke('autogen_keep', { key: k, env, videoPath: c.info.video_path }); r = await ask(); }
        if (mine()) { if (r?.wave_full?.length) S2.wave = r.wave_full; if (!S2.beats) put(r?.beats); }
    } catch (_) {}   // (no sound, no beat: the script's own hits do it)
    S2.busy = false;
}

// ------------------------------------------------------------------ on the video (called by tmDraw, every frame)
let hlpLast = '';
function hlpVideo(v, o) {   // what the picture itself does: zoom, move, turn, colours. Covered pictures keep their cover: no filter there, and no moving where only a part is covered
    // (1.165.0, the user: "it creates a ghost over the actual video and doesnt actually move the video itself") everything that lies on the picture and
    // belongs to it moves along: Glitch's copy stood still over the moving video, and a video with a window or boxes over a part didn't move at all
    const b = document.body.classList, cz = b.contains('cz-player') || czHas('player'), part = ['cz-edit', 'cz-wedit'].some(x => b.contains(x)) || !!$('#hd-place') || !!$('#ai-view-bar.on');
    const tr = !o || part || Math.abs(o.scale - 1) < .0004 && Math.abs(o.dx) + Math.abs(o.dy) < .05 && Math.abs(o.rot) < .0001 ? '' : `translate(${o.dx.toFixed(1)}px, ${o.dy.toFixed(1)}px) rotate(${o.rot.toFixed(4)}rad) scale(${o.scale.toFixed(4)})`;
    const fi = !o || cz || Math.abs(o.sat - 1) < .01 && Math.abs(o.bri - 1) < .01 ? '' : `saturate(${clamp(o.sat, 0, 3).toFixed(2)}) brightness(${clamp(o.bri, .5, 1.5).toFixed(2)})`;
    if (tr) { const w = v.offsetWidth / 2, h = v.offsetHeight / 2; for (const id of ['tm-glitch', 'cz-boxes', 'cz-wind']) { const e = document.getElementById(id); if (!e) continue; if (e._t !== tr) e.style.transform = e._t = tr; if (e.classList.contains('hidden')) continue; const at = `${w - e.offsetLeft}px ${h - e.offsetTop}px`; if (e._at !== at) e.style.transformOrigin = e._at = at; } }
    else if (v._hlpT) for (const id of ['tm-glitch', 'cz-boxes', 'cz-wind']) { const e = document.getElementById(id); if (e?._t) e.style.transform = e._t = ''; }
    if (v._hlpT !== tr) v.style.transform = v._hlpT = tr; if (v._hlpF !== fi) v.style.filter = v._hlpF = fi;
}
/** 1.170.0 *Only from*: how much of an effect of the older seven shows right now (1 = all of it, no limit set) */
const hlpFrom = (H, id) => HFX.NO_FROM.includes(id) ? 0 : +H.fxo?.[id]?.from || 0;
function hlpGate(H, id, kind, ts) { const f = hlpFrom(H, id); if (!f) return 1; const s = hlpSource(kind); return s ? HFX.gate(s, f, ts) : 1; }
/** one effect's own settings (its size, from which strength), the others stay */
const hlpOpt = (H, id, o) => { const n = { ...(H.fxo?.[id] || {}), ...o }; for (const k in n) if (n[k] == null) delete n[k]; const x = { ...(H.fxo || {}), [id]: n }; if (!Object.keys(n).length) delete x[id]; return x; };
/** the words under the slider: how many hits are left with it */
function hlpFromSay(H, id) {
    const f = hlpFrom(H, id), kind = toyKind() || (cur?.autoKind === 'vibrate' ? 'vibrate' : 'stroke'), pts = cur?.script?.points, L = pts?.length ? scriptHits(pts, kind) : [], one = kind === 'stroke' ? 'stroke' : 'hit'; if (!f) return `It follows every ${one}. Slide it up to keep it for the ${kind === 'stroke' ? 'long' : 'hard'} ones.`;
    if (!L.length) return `Only ${one}s from ${hlpPct(f)} on.`;
    const n = L.filter(h => h[1] >= f - .004).length; return n ? `Goes off on ${n} of ${L.length} ${one}s in this script.` : `No ${one} in this script is that ${kind === 'stroke' ? 'long' : 'strong'}, so it stays off.`;
}
function hlpHide() { const v = video(), cv = $('#tm-more'); if (v._hlpT || v._hlpF) hlpVideo(v, null); if (cv && !cv.classList.contains('hidden')) cv.classList.add('hidden'); hlpLast = ''; }
function hlpDraw(H, v, R, ts, kind, spot, rad) {
    const fx = H.fx || {}, ids = Object.keys(fx).filter(k => HFX.BY[k] && !HFX.BY[k].old && fx[k] > 0), src = ids.length && R.w > 20 && R.h > 20 ? hlpSource(kind) : null;
    if (!src) return hlpHide();
    if (ids.some(k => HFX.BY[k].song)) hlpSound(tmOn && !v.paused && !makingNow());
    const cv = $('#tm-more'), mode = hlpColMode(H); if (mode === 'pic') edgePicLook(v);
    cv.classList.remove('hidden');
    const W = cv.clientWidth, Hh = cv.clientHeight, k = Math.min(devicePixelRatio || 1, 2560 / Math.max(1, W)), w = Math.round(W * k), h = Math.round(Hh * k); if (!w || !h) return;
    // paused and nothing new: the picture stays as it is
    const sig = v.paused ? [document.body.className, $('#cz-wind').className, $('#cz-boxes').className, $('#cz-wind').style.width, ts, w, h, R.x, R.y, R.w, R.h, spot, rad, hlpCalm, H.much, mode, H.follow, JSON.stringify([fx, H.fxo]), src.key, mode === 'pic' ? edgePic.now.t?.map(Math.round) : '', hlpSnd.beats?.length].join('|') : '';
    if (sig && sig === hlpLast) return; hlpLast = sig;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(k, 0, 0, k, 0, 0);
    const own = hcol(H, HCOL_GROUPS.find(q => H.styles.includes(q)) || 'ring');
    hlpVideo(v, HFX.paint(g, W, Hh, ts, fx, { src, rect: R, master: H.much ?? 1, calm: hlpCalm, colour: mode, follow: H.follow, opts: H.fxo, pic: mode === 'pic' ? hlpPic() : null, mine: [hexRgb(own.low), hexRgb(own.high)], spot, spotR: rad }));
}
/** did a hit of the script land since the last frame? How hard (0 = no). By the script's own hits: the drawn level is smoothed and hid the fast ones */
const hlpHitAt = { pts: null, i: -1, ts: 0 };
function hlpHit(pts, kind, ts, paused) {
    if (!pts?.length) return 0; const L = scriptHits(pts, kind), q = hlpHitAt; let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] <= ts) lo = m + 1; else hi = m; }
    const i = lo - 1, fresh = q.pts === pts && (i !== q.i || ts < q.ts - 50); q.pts = pts; q.i = i; q.ts = ts;
    return fresh && !paused && i >= 0 && ts - L[i][0] < 200 ? L[i][1] : 0;
}

// ------------------------------------------------------------------ the tray
/* 1.165.0 (TODO 198, the user: "there should be a clear "save" button … since it covers the video, many of the things are kinda not great to
   be tested … why do i have disable and then reenable a helper when i want to edit it?"): the tray sits UNDER the video, which makes room for it;
   two pages, Looks and Effects; a click on an effect that's on only picks it, its switch turns it off; Save, Save as new, Undo changes. */
const hlpT = { el: null, page: 'looks', drawn: '', top: {}, over: false, group: 'spot', sel: null, spot: false, fine: '', last: {}, show: 0 };
const hlpOpen = () => !!hlpT.el && !hlpT.el.classList.contains('hidden');
const HLP_PAGES = [['looks', 'Looks'], ['fx', 'Effects'], ['back', 'Backdrop']];
const hlpPct = v => Math.round(v * 100) + ' %', HLP_V = '<svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const hlpWake = () => { if (!tmRaf && cur) tmRaf = requestAnimationFrame(tmDraw); };
/** the ▾ beside Helper opens the window on the page you left */
function hlpToggle(keep) { if (hlpOpen()) { if (!keep) hlpClose(); return; } if (cur) hlpShow(); }
const hlpArrows = () => { const on = hlpOpen(); $$('.pb-more[data-for="pl-mark"]').forEach(b => b.classList.toggle('open', on)); };
function hlpClose() {
    if (!hlpOpen()) return; hpHide(); hlpT.drag = false; hlpKeep(); hlpT.drawn = ''; HFX.dropTiles(); hlpT.el.classList.remove('hw-away', 'hw-clear'); $('#v-col')?.classList.remove('hw-tight'); hlpT.el.classList.add('hidden'); hlpT.el.innerHTML = ''; ssDraw(); hlpT.fine = ''; hlpArrows();
}
function hlpShow() {
    if (!hlpT.el) hlpMake();
    pbMenuClose();
    hlpT.el.classList.remove('hidden'); hlpBuild(); hlpT.el.querySelector('.h2-look.on')?.scrollIntoView({ block: 'nearest' });
}
/** a look from before 1.190.0 that became a style is found under its new name */
const hlpLookId = id => /^(mine\d+|draft)$/.test(id || '') ? hlpGet('st-helper-moved', {})[id] || id : id;
/** the tiles: this style's helper as saved, your other styles' helpers (Hero's too: a helper fits anything), then the ready-made ones */
function hlpLooks() {
    const on = styleNow()?.s, l = myStyles().filter(s => s.helper).map(s => ({ id: 's-' + styleId(s), s, name: s.name, h: s.helper, tag: s === on ? 'as saved' : 'yours' }));
    return [...l.filter(x => x.s === on), ...l.filter(x => x.s !== on), ...HFX.LOOKS];
}
/** what a look is called: a ready-made one, a style's, or its own. `now` = on the video, so one that was changed says so */
function hlpName(H, now = false) {
    const id = hlpLookId(H.look), l = id && hlpLooks().find(x => x.id === id), m = hlpKey(hlpMix(hlpFull(H))); if (!m) return 'nothing on';
    if (l && (l.h ? sameLook({ ...H, much: 1 }, { ...l.h, much: 1 }) : hlpKey(l.mix) === m)) return l.name;
    const r = HFX.LOOKS.find(x => hlpKey(x.mix) === m); return r ? r.name : l && now ? l.name + ', changed' : m === hlpKey(hlpMix(hlpFull({}))) ? 'Circle' : 'its own';
}
const hlpColName = H => { const m = hlpColMode(H), c = hlpOwnCol(H); return HFX.PAIR_NAME[m === 'own' && !c ? 'steamy' : m] || 'My own'; };

// ---- saved or not: the look as it was when you picked or saved it
const hlpFlat = x => Array.isArray(x) ? x.map(hlpFlat) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { if (k !== 'look' && k !== 'shown' && k !== 'place' && x[k] !== undefined) o[k] = hlpFlat(x[k]); return o; }, {}) : typeof x === 'number' ? +x.toFixed(3) : x;
const hlpSame = (a, b) => JSON.stringify(hlpFlat(a)) === JSON.stringify(hlpFlat(b));
function hlpBased(H = helper()) { try { localStorage.setItem('st-helper-base', JSON.stringify({ look: H.look || null, at: lookKey(lookPath()), h: hlpFlat(H) })); } catch (_) {} }
/** what *Undo changes* goes back to */
function hlpBase() {
    const H = helper(), b = hlpGet('st-helper-base', null), l = hlpLooks().find(x => x.id === hlpLookId(H.look)); if (b?.h && b.look === (H.look || null) && b.at === lookKey(lookPath())) return { ...hlpFull(b.h), look: H.look };
    return l?.h ? { ...hlpFull(l.h), look: l.id } : l ? { ...hlpOf({ ...H, fxo: {}, much: 1 }, l.mix), look: l.id } : { ...H };
}
/** the look (or null), and is it changed since it was picked? */
function hlpState() { const H = helper(); return { l: hlpLooks().find(x => x.id === hlpLookId(H.look)) || null, changed: !hlpSame(H, hlpBase()) }; }
/** the tile that's lit: what's on the video, as it is */
function hlpLit() {
    if (!tmOn) return 'none'; const H = helper(), n = styleNow()?.s, all = hlpLooks();
    if (n?.helper && sameLook(H, n.helper)) return 's-' + styleId(n);
    const id = hlpLookId(H.look), l = all.find(x => x.id === id); if (l) return id;
    const m = hlpKey(hlpMix(H)); return HFX.LOOKS.find(x => hlpKey(x.mix) === m)?.id || '';
}

// ---- trying things: pointing at a look or an effect plays it in the popup (helperpop.js), *Show me* too
const hlpWaits = e => !e.old && (!!e.parts || !!e.eyes || e.group === 'moments' || e.id === 'lines');
/** when it shows, in two or three words */
const hlpWhen = e => ({ finale: 'the last 10 seconds', rest: 'while the toy rests', leak: 'in a drop', charge: 'before a drop', count: 'before a drop', words: 'when a part starts', lines: 'when it’s wild', beat: 'hits that come next', strip: 'hits that come next', streak: 'counts the hits', hearts: 'on a reveal' })[e.id]
    || (/come next/.test(e.by) ? 'hits that come next' : /every hit|each hit/.test(e.by) ? 'on every hit' : /beat/.test(e.by) ? 'on the beat' : 'all the time');
const hlpLoop = l => l.id === 'party' ? [60, 74] : l.id === 'slow' ? [44, 58] : l.id === 'tell' ? [22, 36] : [27, 39];

function hlpBuild() {
    if (!hlpOpen()) return;
    // (a look that's in no style and not a ready-made one: how it is now is what *Back* goes back to)
    { const H = helper(), b = hlpGet('st-helper-base', null); if (!(b?.h && b.look === (H.look || null) && b.at === lookKey(lookPath())) && !hlpLooks().some(x => x.id === hlpLookId(H.look))) hlpBased(H); }
    const r = hlpT.el, H = helper(), page = hlpT.page, fx = page === 'fx', back = page === 'back'; hlpKeep(); HFX.dropTiles(); hlpT.fine = ''; hpHide();
    const look = l => `<div class="h2-look" role="button" tabindex="0" data-look="${esc(l.id)}"><canvas></canvas>${l.tag ? `<i class="tag">${l.tag}</i>` : ''}<b>${esc(l.name)}</b></div>`, tiles = () => { const l = hlpLooks(), own = l.filter(x => x.h); return own.map(look).join('') + (own.length ? '<div class="h2-sep"><b>ready-made</b></div>' : '') + l.filter(x => !x.h).map(look).join('') + '<div class="h2-look h2-none" role="button" tabindex="0" data-look="none"><canvas></canvas><b>No helper</b></div>'; };
    const card = e => `<div class="h2-look h2-fx" role="button" tabindex="0" data-fx="${e.id}"><canvas></canvas><b>${esc(e.name)}</b><small>${hlpWhen(e)}</small><i class="sw" role="switch" data-sw="${e.id}" aria-label="${esc(e.name)} on or off"></i></div>`;
    r.innerHTML = `<div class="hw-head"><b>Helper</b><span class="grow"></span><button class="hw-peek" aria-label="Hold to look under the window">${icon('i-eye')}<span>Hold to look</span></button><button class="h2-x" data-act="close" aria-label="Close">${icon('i-x')}</button></div>
        <div class="seg h2-pages">${HLP_PAGES.map(([p, n]) => `<button data-page="${p}">${n}</button>`).join('')}</div><div class="hw-body">
        ${back ? bdPage() : `<div class="h2a-row${fx ? ' fx' : ''}">${fx ? `<div class="h2-groups">${HFX.GROUPS.map(([g, n]) => `<button data-group="${g}"><span>${n}</span><em></em></button>`).join('')}</div>` : ''}<div class="h2a-looks">${fx ? HFX.FX.filter(e => e.group === hlpT.group).map(card).join('') : tiles()}</div>
            <div class="h2a-side">${fx ? '<div class="h2a-fine"></div>' : `<div class="hp-x" data-k="much"><span>How much</span><input type="range" class="rng acc" min="0" max="150" aria-label="How much"><em></em></div>
                <div class="hp-x h2-colrow"><span>Colours</span><div class="h2-cols">${['pic', ...Object.keys(HFX.PAIRS), 'own'].map(k => `<button class="h2-col${k === 'pic' ? ' pic' : ''}" data-col="${k}" aria-label="${HFX.PAIR_NAME[k] || 'My own'}" style="${HFX.PAIRS[k] ? `--a:${HFX.PAIRS[k][0]};--b:${HFX.PAIRS[k][1]}` : ''}"></button>`).join('')}<em class="h2-coln"></em></div></div>
                <div class="hp-x hp-sw1" data-act="follow" role="switch"><i class="sw"></i><span>Colours follow the toy</span></div>
                <div class="hp-x hp-sw1" data-act="calm" role="switch"><i class="sw"></i><span>Easy on the eyes <small>no shake, zoom or flash</small></span></div>`}</div></div>`}</div><div class="hw-foot"><span class="h2-now"></span><span class="h2-save"></span></div>`;
    r.classList.toggle('pg-back', back); hlpT.drawn = page; hlpArrows(); const done = () => { hlpSync(); hlpPlace(); r.querySelector('.hw-body').scrollTop = hlpT.top[page] || 0; };
    if (back) { bdTiles(r); return done(); }   // (1.195.0: backdrop.js)
    const opts = hlpOpts;
    const Ls = hlpLooks(); r.querySelectorAll('[data-look]').forEach(b => { const l = Ls.find(x => x.id === b.dataset.look); if (!l) return; const full = l.h && hlpFull(l.h); HFX.tile(b.querySelector('canvas'), hlpLookMix(l), hlpLoop(l), opts(() => full || helper())); });
    r.querySelectorAll('[data-fx]').forEach(b => { const e = HFX.BY[b.dataset.fx]; HFX.tile(b.querySelector('canvas'), { [e.id]: 1 }, e.demo, opts(helper)); });
    done();
}
/** the page keeps its place when it's drawn again (a pick, a save) and when you come back to it */
function hlpKeep() { const b = hlpT.el?.querySelector('.hw-body'); if (b && hlpT.drawn) hlpT.top[hlpT.drawn] = b.scrollTop; }
/** how a small picture draws a look: its colours, Easy on the eyes */
const hlpOpts = h => () => { const m = hlpColMode(h()), c = hlpOwnCol(h()); return { colour: m === 'own' && !c ? 'steamy' : m, calm: hlpCalm, follow: h().follow, mine: c && [hexRgb(c.low), hexRgb(c.high)] }; };
/** colours somebody set themselves (null: still steamytoy's own two) */
function hlpOwnCol(H) { const g = HCOL_GROUPS.find(x => H.styles.includes(x)) || 'ring', c = hcol({ ...H, fxCol: 'own' }, g); return c.low === HELPER_DEFAULT.low && c.high === HELPER_DEFAULT.high ? null : c; }
/** everything in the tray as the look is now; nothing is drawn again under the mouse while a slider moves */
function hlpSync(drag) {
    drag = drag || hlpT.drag;   // (1.186.0, TODO 250: saving the look redrew the settings after every step, the slider under the mouse too, and the drag was over)
    const r = hlpT.el; if (!hlpOpen()) return; const H = helper(), mode = hlpColMode(H), mineC = hlpOwnCol(H), col = mode === 'own' && !mineC ? 'steamy' : mode, set = (e, h) => { if (e._h !== h) e.innerHTML = e._h = h; };
    r.classList.toggle('h2-off', !tmOn); r.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === hlpT.page));
    ssTrayDraw(); const lit = hlpT.page === 'looks' ? hlpLit() : '';
    r.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === lit));
    const noParts = !!cur && !scriptParts(cur).length;
    if (hlpT.page === 'fx') {
        r.querySelectorAll('[data-group]').forEach(b => { const n = HFX.FX.filter(e => e.group === b.dataset.group && hlpAmt(H, e.id) > 0).length; b.classList.toggle('on', b.dataset.group === hlpT.group); b.querySelector('em').textContent = n ? n + ' on' : ''; });
        r.querySelectorAll('[data-fx]').forEach(c => { const e = HFX.BY[c.dataset.fx], on = hlpAmt(H, e.id) > 0; c.classList.toggle('on', on); c.classList.toggle('sel', hlpT.sel === e.id); c.classList.toggle('wait', !!e.parts && noParts); const w = c.querySelector('.sw'); w.classList.toggle('on', on); w.setAttribute('aria-checked', on); });
        if (!drag) hlpFine(H, noParts); return;
    }
    if (hlpT.page === 'back') return bdSync(drag);
    const m = r.querySelector('[data-k="much"]'), mv = H.much ?? 1; m.querySelector('em').textContent = hlpPct(mv); if (!drag) setRange(m.querySelector('input'), Math.round(mv * 100));
    for (const [k, on] of [['calm', hlpCalm], ['follow', hpFollows(H)]]) { const b = r.querySelector(`[data-act="${k}"]`); b.querySelector('.sw').classList.toggle('on', on); b.setAttribute('aria-checked', on); }
    r.querySelectorAll('.h2-col').forEach(b => { b.classList.toggle('on', b.dataset.col === col); if (b.dataset.col === 'own') { b.classList.toggle('hidden', !mineC); if (mineC) { b.style.setProperty('--a', mineC.low); b.style.setProperty('--b', mineC.high); } } });
    r.querySelector('.h2-coln').textContent = HFX.PAIR_NAME[col] || 'My own';
}
/** one effect's own settings: what you see, how strong, size, and for the six from before everything they always had */
function hlpFine(H, noParts) {
    const f = hlpT.el.querySelector('.h2a-fine'), e = HFX.BY[hlpT.sel]; if (!f) return;
    const row = (g, [k, name, a, b]) => { const O = hown(H, g); return a === undefined ? `<div class="hp-x hp-sw1" data-g="${g}" data-k="${k}"><i class="sw${O[k] ? ' on' : ''}"></i><span>${name}</span></div>`
        : typeof a === 'object' ? `<div class="hp-x" data-g="${g}" data-k="${k}"><span>${name}</span><div class="seg">${Object.entries(a).map(([v, t]) => `<button data-v="${v}" class="${O[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
        : `<div class="hp-x" data-g="${g}" data-k="${k}"><span>${name}</span><input type="range" min="${a}" max="${b}" value="${Math.round(O[k] * hpF(k))}" aria-label="${name}"><em>${hpUnit(k, Math.round(O[k] * hpF(k)))}</em></div>`; };
    let h = '';
    if (!e || e.group !== hlpT.group) h = `<p>Point at an effect to see what it does. Click it to put it on and set it.</p><p class="h2-hint">Its little switch takes it off again.</p>`;
    else {
        const v = hlpAmt(H, e.id), C = HCOL_GROUPS.includes(e.id) ? hcol({ ...H, fxCol: 'own' }, e.id) : null, sets = e.id === 'flash' ? [['flashMode', 'On the spot', { off: 'Off', ring: 'Ring', big: 'Big', screen: 'Screen' }]] : e.old ? HP_SET[e.id] : [], calm = hlpCalm && ['punch', 'shake', 'sway', 'glitch', 'flash'].includes(e.id);
        h = `<div class="h2-fh"><b>${esc(e.name)}</b>${hlpWaits(e) ? `<button class="h2-lnk" data-act="show">▶ Show me</button>` : ''}<span class="grow"></span><i class="sw${v ? ' on' : ''}" data-sw="${e.id}" role="switch" aria-checked="${!!v}" aria-label="On or off"></i></div><p>${esc(e.see)}</p>
            ${e.parts && noParts ? '<p class="h2-wait">This script has no song parts, so it waits. Beat makes scripts that have them.</p>' : ''}${e.eyes && !cur?.auto?.look ? '<p class="h2-wait">They need a Beat that watched this video.</p>' : ''}${calm ? '<p class="h2-wait">Easy on the eyes is on (under Looks), so this holds still.</p>' : ''}
            ${v ? `<div class="hp-x" data-k="amt"><span>How strong</span><input type="range" min="5" max="${e.old ? 100 : 150}" value="${Math.round(v * 100)}" aria-label="${esc(e.name)}: how strong"><em>${hlpPct(v)}</em></div>
            ${HFX.NO_FROM.includes(e.id) ? '' : `<div class="hp-x" data-k="from"><span>Only from</span><input type="range" min="0" max="95" value="${Math.round(hlpFrom(H, e.id) * 100)}" aria-label="${esc(e.name)}: only on hits from this strength"><em>${hlpFrom(H, e.id) ? hlpPct(hlpFrom(H, e.id)) : 'all'}</em></div><p class="h2-hint h2-from">${hlpFromSay(H, e.id)}</p>`}
            ${!e.old && e.size ? `<div class="hp-x" data-k="fxsize"><span>Size</span><input type="range" min="50" max="200" value="${Math.round((H.fxo?.[e.id]?.size ?? 1) * 100)}" aria-label="${esc(e.name)}: size"><em>${hlpPct(H.fxo?.[e.id]?.size ?? 1)}</em></div>` : ''}
            ${C ? `<div class="hp-x"><span>Colours</span><div class="hp-c${e.id === 'edge' && H.edgeCol === 'picture' ? ' dim' : ''}" data-g="${e.id}"><input type="hidden" class="cpick" data-c="low" value="${esc(C.low)}"><small>low</small><input type="hidden" class="cpick" data-c="high" value="${esc(C.high)}"><small>high</small></div></div>` : ''}
            ${sets.map(x => row(e.id === 'flash' ? 'spot' : e.id, x)).join('')}
            ${POINT_HELPERS.includes(e.id) || e.id === 'rings' ? `<p class="h2-hint">Drag the round handles on the video onto the spot. The mouse wheel over one changes the size for this video.</p><button class="h2-lnk" data-act="spot">${hlpT.spot ? 'Less' : 'More for circles on the spot'}</button>${hlpT.spot ? HP_SET.spot.filter(x => x[0] !== 'flashMode').map(x => row('spot', x)).join('') : ''}` : ''}` : ''}`;
    }
    if (hlpT.fine === h) return; hlpT.fine = h; f.innerHTML = h;
    f.querySelectorAll('input[type=range]').forEach(i => { i.classList.add('rng', 'acc'); setRange(i, i.value); });
    f.querySelectorAll('input.cpick').forEach(inp => { enhanceColour(inp); inp.addEventListener('input', () => { hlpDrag(); helperPut({ ...helper(), fxCol: 'own' }); setHelperCol(inp.closest('[data-g]').dataset.g, inp.dataset.c, inp.value, true); hlpSync(true); }); });
}
/** the look changes: on the video at once, and kept over a restart; *Save* makes it a look of yours */
function hlpSet(H, look) { hpHide(); if (!tmOn) tmSwitch(true); helperPut(look === undefined ? H : { ...H, look }, true); hlpWake(); ssDraw(); hlpSync(); hlpPlace(); }
function hlpPick(id) {
    if (id === 'none') { if (tmOn) toggleMarker(false); return; }
    const l = hlpLooks().find(x => x.id === id), n = styleNow()?.s; if (!l) return; if (hlpLit() === id && !hlpState().changed) return;
    hlpT.saved = 0;   // ("Saved" is about the look before)
    // (what you changed yourself and didn't save isn't lost with a click: Undo)
    const H = helper(), mixed = tmOn && !!lookOf() && !hlpLooks().some(x => x.h ? sameLook(H, x.h) : hlpKey(x.mix) === hlpKey(hlpMix(H))), back = mixed && styleHold();
    if (l.s && l.s === n) { applyStyleHelper(n); if (!tmOn) toggleMarker(true); ssDraw(); }
    else hlpSet(l.h ? hlpFull({ ...l.h, shown: undefined }) : { ...hlpOf(helper(), l.mix), fxo: {}, much: 1 }, id);
    hlpBased(); hlpBuild(); if (back) undoToast('Your changes to the helper weren’t saved', 7000, () => { back(); if (hlpOpen()) hlpBuild(); }); }
/** one effect on or off; on again = as strong as it was */
function hlpOnOff(id) { const H = helper(), v = hlpAmt(H, id); if (v) hlpT.last[id] = v; hlpT.sel = id; hlpSet(hlpWith(H, id, v ? 0 : hlpT.last[id] || hlpAmt(hlpBase(), id) || .9)); }
function hlpAct(a) {
    const H = helper();
    if (a === 'close') hlpClose();
    else if (a === 'on') toggleMarker(true);
    else if (a === 'calm') { hlpCalm = !hlpCalm; try { localStorage.setItem('st-helper-calm', hlpCalm ? '1' : '0'); } catch (_) {} hlpSync(); }
    else if (a === 'spot') { hlpT.spot = !hlpT.spot; hlpSync(); }
    else if (a === 'show') { const e = HFX.BY[hlpT.sel], b = e && hlpT.el.querySelector(`[data-fx="${e.id}"]`); if (b) { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); hpShow(b, 8000); } }
    else if (a === 'undo') hlpSet(hlpBase());
    else if (a === 'follow') { const v = !hpFollows(H), cols = { ...(H.cols || {}) }; for (const g of HCOL_GROUPS) cols[g] = { ...hcol({ ...H, fxCol: 'own' }, g), follow: v }; hlpSet({ ...H, follow: v, cols }); }
}
/** a slider moves: nothing in the tray is drawn again until you let go */
function hlpDrag() { hlpT.drag = true; hpHide(); clearTimeout(hlpT.dropT); hlpT.dropT = setTimeout(() => { if (!hlpT.down) hlpDrop(); }, 700); }   // (the arrow keys: a moment after the last one)
function hlpPutNow() { cancelAnimationFrame(hlpT.putR); hlpT.putR = 0; const f = hlpT.put; hlpT.put = null; f?.(); }
function hlpDrop() { if (!hlpT.drag) return; hlpPutNow(); hlpT.drag = false; clearTimeout(hlpT.dropT); ssDraw(); if (hlpOpen()) hlpSync(); }
function hlpMake() {
    const r = hlpT.el = document.createElement('div'); r.id = 'hlp'; r.className = 'sv-menu hidden'; document.body.append(r);
    for (const ev of ['pointerdown', 'wheel']) r.addEventListener(ev, e => e.stopPropagation());
    r.addEventListener('input', e => {
        const row = e.target.closest('[data-k]'); if (!row || e.target.type !== 'range') return; const k = row.dataset.k, v = +e.target.value, em = row.querySelector('em'); e.target.style.setProperty('--p', (v - e.target.min) / (e.target.max - e.target.min) * 100 + '%'); if (k === 'bd') { bdSet({ strong: v }); return; } hlpDrag();
        // (1.186.0: the words at once, the look once a picture, everything else when you let go)
        const id = hlpT.sel, g = row.dataset.g, put = f => { hlpT.put = f; if (!hlpT.putR) hlpT.putR = requestAnimationFrame(hlpPutNow); };
        if (k === 'much') { em.textContent = v + ' %'; put(() => helperPut({ ...helper(), much: v / 100 })); }
        else if (k === 'amt') { em.textContent = v + ' %'; put(() => helperPut(hlpWith(helper(), id, v / 100))); }
        else if (k === 'from') { em.textContent = v ? v + ' %' : 'all'; put(() => { helperPut({ ...helper(), fxo: hlpOpt(helper(), id, { from: v ? v / 100 : null }) }); const say = r.querySelector('.h2-from'); if (say) say.textContent = hlpFromSay(helper(), id); }); }
        else if (k === 'fxsize') { em.textContent = v + ' %'; put(() => helperPut({ ...helper(), fxo: hlpOpt(helper(), id, { size: v / 100 }) })); }
        else { em.textContent = hpUnit(k, v); put(() => { const H = helper(), n = v / hpF(k); helperPut(HOWN[g]?.includes(k) ? { ...H, own: { ...(H.own || {}), [g]: { ...(H.own?.[g] || {}), [k]: n } } } : { ...H, [k]: n }); }); }
    });
    r.addEventListener('pointerdown', e => { if (e.target.type === 'range') hlpT.down = true; }, true);
    r.addEventListener('change', e => { if (e.target.type === 'range') hlpDrop(); });
    for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, e => { if (ev === 'blur' && e.target !== window) return; hlpT.down = false; hlpDrop(); }, true);   // (blur: the window's, not the tile's that had the focus)
    r.addEventListener('click', e => {
        e.stopPropagation(); const b = e.target.closest('[data-sw], [data-act], [data-page], [data-group], [data-col], [data-look], [data-fx], [data-bd], [data-v], .hp-sw1'); if (!b) return; const d = b.dataset, H = helper();
        if (d.sw) return hlpOnOff(d.sw);
        if (d.bd !== undefined) return bdSet({ on: !!d.bd });
        if (d.act === 'bdhits') return bdSet({ hits: !bd.hits });
        if (d.act) return hlpAct(d.act);
        if (d.page) { hlpT.page = d.page; if (d.page === 'fx' && !HFX.BY[hlpT.sel]) hlpT.sel = null; return hlpBuild(); }
        if (d.group) { hlpT.group = d.group; return hlpBuild(); }
        if (d.col) return hlpSet({ ...H, fxCol: d.col, edgeCol: d.col === 'pic' ? 'picture' : 'mine' });
        if (d.look) return hlpPick(d.look);
        if (d.fx) { if (!hlpAmt(H, d.fx)) hlpOnOff(d.fx); else { hlpT.sel = d.fx; hlpSync(); } return r.querySelector('.h2a-side')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }   // (one that's on is only picked: its settings open)
        const row = b.closest('[data-g][data-k]'); if (!row) return; const g = row.dataset.g, k = row.dataset.k;
        if (k === 'edgeCol') return hlpSet({ ...H, edgeCol: d.v, fxCol: 'own' });
        setHelperOwn(g, k, d.v !== undefined ? d.v : !hown(H, g)[k]); hlpSync();
    });
    r.addEventListener('keydown', e => {
        if (e.target.matches('.sty-name')) { if (e.key !== 'Escape') e.stopPropagation(); return; }
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.h2-look')) { e.preventDefault(); e.stopPropagation(); e.target.click(); } });
    ssSt.bind?.(r);   // (the name, Save and Back: stylemenu.js)
    hpBind(r);   // pointing at a look or an effect: helperpop.js
    document.addEventListener('pointerdown', e => { if (hlpOpen() && !e.target.closest('#hlp, #stage, #tmark, .ctrlrow, .subbar, #panic, .vc-toy, .pb-split, .pb-more, #pb-menu, .cpop, #timeline, #scriptview, .ctxmenu, #sty-layer, #sty, #toast')) hlpClose(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && hlpOpen() && !$('.cpop') && !e.target.classList?.contains('sty-name')) { hlpClose(); e.stopPropagation(); } }, true);
    addEventListener('resize', () => hlpPlace()); new ResizeObserver(() => hlpPlace()).observe($('#stage'));
    // where the window lies on the video it steps aside: a slider you hold stays alone, a round handle you drag has the video to itself. Only classes: drawing it again would take the slider from the mouse
    document.addEventListener('pointerdown', e => {
        if (!hlpOpen() || !hlpT.over || !e.target.closest) return; const t = e.target;
        if (t.closest('#tm-a, #tm-b')) r.classList.add('hw-away');
        else if (r.contains(t) && (t.type === 'range' || t.closest('.hw-peek'))) { r.classList.add('hw-clear'); (t.closest('.hw-peek') || t.closest('.hp-x'))?.classList.add('hw-hold'); }
    }, true);
    for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, e => { if (ev === 'blur' && e.target !== window) return; r.classList.remove('hw-away', 'hw-clear'); r.querySelectorAll('.hw-hold').forEach(x => x.classList.remove('hw-hold')); }, true);
}
/** the column right of the video: gen's sidebar, vibe's column, edit's. null: none (fullscreen, folded, upscale) */
function hlpColumn() {
    if (fs || $('#v-k4').classList.contains('on')) return null;
    const el = $('#v-edit').classList.contains('on') ? $('.ed-main > .ed-panel') : inVibe ? (vcIn ? $('#v-col') : null) : $('#fun-studio'); return el?.offsetWidth > 200 ? el : null;
}
/** 1.196.0 (TODO 288, the user: "those horizontal bar is very clunky and it makes the video smaller", "Build A"): the window lies exactly on the column right of
 *  the video, which keeps its size and stays free. No column there: at the video's right edge, never over the player's bar, and it steps aside (hw-over) */
function hlpPlace() {
    if (!hlpOpen()) return; const r = hlpT.el, g = $('#stage').getBoundingClientRect(); if (g.width < 40 || g.height < 40) return hlpClose();
    const el = hlpColumn(), v = $('#v-col'); v.classList.remove('hw-tight'); let c = el?.getBoundingClientRect(), x, y, w, h;
    if (c) {
        x = c.left; w = c.width; y = c.top;
        if (el === v) {   // vibe: Rest, I'm close and Finish stay in view above it. A low window: Watching makes room
            const under = () => $('#vc-live').getBoundingClientRect().bottom; if ($('#vc-live').offsetHeight) { if (c.bottom - under() < 420) { v.classList.add('hw-tight'); c = el.getBoundingClientRect(); } y = under() + 12; }
        }
        const ft = [...el.children].find(x => x.matches('.ol-foot') && x.offsetHeight); h = (ft ? ft.getBoundingClientRect().top : c.bottom) - y;   // (1.197.0: the foot with Helper stays free)
    } else { w = Math.min(340, Math.round(g.width * .46)); x = g.right - w; y = g.top; h = g.height; }
    hlpT.over = !c; Object.assign(r.style, { left: Math.round(x) + 'px', top: Math.round(y) + 'px', width: Math.round(w) + 'px', height: Math.round(h) + 'px' });
    r.classList.toggle('hw-over', !c); r.classList.toggle('hw-slim', w < 380); r.classList.toggle('hw-tiny', w < 335);
}
/** Helper lives in one place at a time: the foot of the column beside the video ("on the video"; gen's sidebar, vibe's column, edit's), and in the player's bar where there
 *  is no column (fullscreen, a folded one, upscale). Safe to call as often as you like */
function htPlace() {
    const p = $('#pl-ht'); if (!p) return;
    const to = $('#stage').closest('#v-edit') ? $('#ed-helper-slot') : vcIn ? $('#vc-extra') : !fs && !inVibe && $('#player').closest('#v-fun') && !$('#v-fun').classList.contains('noside') ? $('#np-ht') : null;
    if (to) { if (p.parentNode !== to) to.append(p); } else if (!p.closest('.ctrlrow')) { const w = $('#sv-wave'); (w.closest('.pb-split') || w).after(p); }
    hlpPlace();
}
