'use strict';
/* steamyhelper – the dots, the beat bar and the light on the video that move like the toy */
// ------------------------------------------------------------------ steamyhelper (on-screen dots that move like the toy)
// Stroker: a line you place over the spot on screen – its round ends are the bottom (white) and the top (pink) of the
// stroke; a circle or dot travels along it with the script (range and invert included), a glow sits at the white end
// and changes colour and shape. Vibrator: it sits at the white end and pulses with the strength. The look is set in
// the steamyhelper popup (saved in the settings, so it's in the backup); the placement is kept per video, relative
// to the picture (so it stays put in fullscreen).
const TM_DEFAULT = { ax: .5, ay: .78, bx: .5, by: .32, r: .055 };
const HELPER_DEFAULT = { style: 'ring', low: '#7b2cff', high: '#ff3df2', follow: true, size: 1, opacity: .9, thick: 3,
    soft: .5, stretch: 1, trail: 'off', flashMode: 'ring', line: true, handles: 'hover', blend: 'screen', edgeFlash: true,
    pulse: 1, boost: 1, outline: 'none', spot: 0, edge: 0, beatLayout: 'rail', beatGlow: 0, beatParts: true,
    glitch: .6, glitchStyle: 'lens', edges: .8 };
const HELPER_STYLES = ['ring', 'glow', 'dot', 'edge', 'glitch', 'beat'];
const POINT_HELPERS = ['ring', 'glow', 'dot'];   // the ones that sit on a spot you place (line, handles)
let tmOn = localStorage.getItem('st-tmark-on') === '1', tmRaf = 0, tmPrevHeat = 0, tmHist = [];
function helper() {
    const saved = S?.helper && typeof S.helper === 'object' ? S.helper : {};
    const h = { ...HELPER_DEFAULT, ...saved };
    if (!HELPER_STYLES.includes(h.style)) h.style = 'ring';
    // which helpers are on – several at once (before 0.16.0 there was one: `style`)
    const list = Array.isArray(saved.styles) ? saved.styles.filter(s => HELPER_STYLES.includes(s)) : [];
    h.styles = list.length ? [...new Set(list)] : [h.style];
    h.style = h.styles[0];
    if (saved.flashMode === undefined && saved.flash === false) h.flashMode = 'off';   // 0.12.0 had an on/off switch
    return h;
}
/** `quiet`: while a slider is dragged – the popup isn't drawn again under the mouse. */
function setHelper(k, v, quiet) { S.helper = { ...helper(), [k]: v }; save(); if (!quiet) renderHelperPanel(); if (cur?.auto) renderDefBox(); }
// 1.10.2: size, strength and so on are each helper's own (`own`); a look saved before has one value for all, it counts until you change it
const HOWN = { ring: ['size', 'opacity', 'thick', 'pulse', 'boost', 'trail'], glow: ['size', 'opacity', 'soft', 'stretch', 'pulse', 'boost'], dot: ['size', 'opacity', 'pulse', 'boost', 'trail'], beat: ['size', 'opacity'] };
const hown = (H, g) => H.own?.[g] ? { ...H, ...H.own[g] } : H;
function setHelperOwn(g, k, v, quiet) {
    if (!HOWN[g]?.includes(k)) return setHelper(k, v, quiet);
    const H = helper(); setHelper('own', { ...(H.own || {}), [g]: { ...(H.own?.[g] || {}), [k]: v } }, quiet);
}
const HCOL_GROUPS = ['ring', 'glow', 'dot', 'beat', 'edge'];
/** A helper's own colours. Looks saved before 1.10.2 had one pair for Circle, Glow and Dot (`spot`), before 0.17.1 one for all. */
function hcol(H, g) {
    const c = H.cols?.[g] || (POINT_HELPERS.includes(g) && H.cols?.spot) || {};
    return { low: c.low || H.low, high: c.high || H.high, follow: c.follow ?? H.follow };
}
function setHelperCol(g, k, v, quiet) {
    const H = helper(), cols = { ...(H.cols || {}) };
    cols[g] = { ...hcol(H, g), ...(cols[g] || {}), [k]: v };
    setHelper('cols', cols, quiet);
}
const hexRgb = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0xff3df2; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixRgb = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * clamp(t, 0, 1)));
const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${(+a).toFixed(2)})`;
function tmStore() { try { return JSON.parse(localStorage.getItem('st-tmark') || '{}'); } catch (_) { return {}; } }
function tmPlace() { const st = tmStore(); return { ...TM_DEFAULT, ...(st._last || {}), ...(cur?.info?.key && st[cur.info.key] || {}) }; }
function tmSave(pl) {
    const st = tmStore(); st._last = pl; if (cur?.info?.key) st[cur.info.key] = pl;
    const keys = Object.keys(st).filter(k => k !== '_last'); if (keys.length > 300) delete st[keys[0]];   // keep it small
    try { localStorage.setItem('st-tmark', JSON.stringify(st)); } catch (_) {}
}
/** Where the picture really is inside the stage (letterboxed by object-fit: contain). */
function tmRect() {
    const v = video(), s = $('#stage').getBoundingClientRect();
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = Math.min(s.width / vw, s.height / vh);
    const w = vw * k, h = vh * k;
    return { x: (s.width - w) / 2, y: (s.height - h) / 2, w, h, left: s.left, top: s.top };
}
function scriptPos(pts, t) {   // 0..1 at time t (ms), linear between points
    if (!pts?.length) return 0;
    if (t <= pts[0][0]) return pts[0][1] / 100;
    let a = 0, b = pts.length - 1;
    if (t >= pts[b][0]) return pts[b][1] / 100;
    while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][0] <= t) a = m; else b = m; }
    const [t0, p0] = pts[a], [t1, p1] = pts[b];
    return (p0 + (p1 - p0) * (t - t0) / Math.max(1, t1 - t0)) / 100;
}
function tmDraw() {
    tmRaf = 0;
    const box = $('#tmark'), v = video();
    const show = tmOn && !!cur && !v.classList.contains('hidden');
    box.classList.toggle('hidden', !show);
    $('#tm-fx').classList.toggle('hidden', !show);
    if (!show) { glitchReset(); return; }
    const H = helper(), on = s => H.styles.includes(s), pointOn = POINT_HELPERS.some(on);
    const pl = tmPlace(), R = tmRect(), kind = toyKind() || (cur.autoKind === 'vibrate' ? 'vibrate' : 'stroke');
    const A = [R.x + pl.ax * R.w, R.y + pl.ay * R.h], B = [R.x + pl.bx * R.w, R.y + pl.by * R.h];
    const radOf = s => Math.max(6, pl.r * R.h * hown(H, s).size), main = POINT_HELPERS.find(on) || 'ring', rad = radOf(main), pts = cur.script?.points;
    const ts = v.currentTime * 1000 - (cur.settings?.offset_ms || 0);
    for (const st of HELPER_STYLES) box.classList.toggle('s-' + st, on(st));
    box.classList.toggle('nopoint', !pointOn);
    box.classList.toggle('vibe', kind === 'vibrate');
    box.classList.toggle('noline', !H.line);
    box.classList.toggle('h-always', H.handles === 'always'); box.classList.toggle('h-hidden', H.handles === 'hidden');
    box.style.mixBlendMode = H.blend === 'normal' ? 'normal' : H.blend === 'bright' ? 'plus-lighter' : 'screen';
    box.classList.toggle('o-dark', H.outline === 'dark'); box.classList.toggle('o-light', H.outline === 'light');
    const boostOf = s => clamp(hown(H, s).boost, .5, 3), scaleOf = s => 1 + grow * clamp(hown(H, s).pulse, 0, 3);
    // heat 0..1: a vibrator's strength, or how deep a stroke is (towards the white handle)
    let c = A, grow = 0, alpha = 1, heat = 0;
    if (pts?.length) {
        if (kind === 'vibrate') {
            const lv = vibeLevels(pts, ts, ts, 1); const level = lv.length ? lv[lv.length - 1][1] : 0;   // [time, level] pairs
            grow = .9 * level; alpha = .4 + .6 * level; heat = level;
        } else {
            const p = cur.settings || {}, t = tset();
            let pos = scriptPos(pts, ts); if (p.invert) pos = 1 - pos;
            const lo = (p.stroke_min ?? t.stroke_min ?? 0) / 100, hi = (p.stroke_max ?? t.stroke_max ?? 100) / 100;
            const f = lo + (hi - lo) * pos;
            c = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
            heat = 1 - f;
            grow = .4 * heat;   // a stroker's circle / dot grows towards the bottom of the stroke
        }
    }
    const sc = hcol(H, main), bc = hcol(H, 'beat'), ec = hcol(H, 'edge');
    const low = hexRgb(sc.low), high = hexRgb(sc.high);
    const colOf = s => { const x = hcol(H, s); return x.follow ? mixRgb(hexRgb(x.low), hexRgb(x.high), heat) : hexRgb(x.high); };
    if (on('ring')) {
        const ring = $('#tm-ring'), O = hown(H, 'ring'), rad = radOf('ring'), boost = boostOf('ring'), col = colOf('ring');
        ring.style.width = ring.style.height = `${rad * 2}px`;
        ring.style.borderWidth = `${clamp(O.thick, 1, 10)}px`;
        ring.style.borderColor = rgba(col, .95);
        ring.style.background = rgba(col, Math.min(1, .16 * boost));
        ring.style.boxShadow = `0 0 ${Math.round(rad * .5 * boost)}px ${rgba(col, Math.min(1, .45 * boost))}`;
        ring.style.transform = `translate(${c[0] - rad}px, ${c[1] - rad}px) scale(${scaleOf('ring').toFixed(3)})`;
        ring.style.opacity = (alpha * O.opacity).toFixed(2);
    }
    if (on('dot')) {
        const d = $('#tm-dot'), dr = radOf('dot') * .55, boost = boostOf('dot'), col = colOf('dot');
        d.style.width = d.style.height = `${dr * 2}px`;
        const lite = mixRgb(col, [255, 255, 255], .45);
        d.style.background = `radial-gradient(circle at 40% 38%, ${rgba(lite, 1)} 0%, ${rgba(col, 1)} 55%, ${rgba(col, .85)} 100%)`;
        d.style.boxShadow = `0 0 ${Math.round(dr * (1.2 + heat) * boost)}px ${rgba(col, Math.min(1, .75 * boost))}`;
        d.style.transform = `translate(${c[0] - dr}px, ${c[1] - dr}px) scale(${scaleOf('dot').toFixed(3)})`;
        d.style.opacity = (alpha * hown(H, 'dot').opacity).toFixed(2);
    }
    if (on('glow')) {
        const O = hown(H, 'glow'), x = hcol(H, 'glow');
        tmGlow(A, B, radOf('glow'), heat, kind, O, hexRgb(x.low), hexRgb(x.high), boostOf('glow'), clamp(O.pulse, 0, 3));
        $('#tm-glow').style.opacity = O.opacity;
    }
    // trail: after-images of the last positions (circle and dot – the glow stays at its spot)
    const dotOnly = on('dot') && !on('ring'), glowOnly = on('glow') && !on('ring') && !on('dot');
    const screenKind = on('edge') || on('beat') || on('glitch');     // helpers that work on the whole picture
    tmBeatBar(on('beat'), R, ts, { ...hown(H, 'beat'), follow: bc.follow }, hexRgb(bc.low), hexRgb(bc.high), kind);
    tmHist.unshift({ x: c[0], y: c[1], grow, heat });
    tmHist.length = Math.min(tmHist.length, 30);
    const gh = $('#tm-ghosts'), ghosts = [];
    for (const s of ['ring', 'dot']) {
        if (!on(s)) continue;
        const O = hown(H, s), n = O.trail === 'long' ? 14 : O.trail === 'short' ? 6 : 0, x = hcol(H, s), lo = hexRgb(x.low), hi = hexRgb(x.high);
        for (let i = 0; i < n; i++) ghosts.push({ s, O, i, n, lo, hi, follow: x.follow });
    }
    while (gh.children.length < ghosts.length) gh.appendChild(document.createElement('b'));
    [...gh.children].forEach((g, k) => {
        const G = ghosts[k], hst = G && tmHist[Math.min(tmHist.length - 1, (G.i + 1) * 2)];
        if (!hst) { g.style.display = 'none'; return; }
        const dot = G.s === 'dot', gr = radOf(G.s) * (dot ? .55 : 1) * (1 - G.i / (G.n + 1) * .35), gc = G.follow ? mixRgb(G.lo, G.hi, hst.heat) : G.hi;
        g.style.display = '';
        g.style.width = g.style.height = `${gr * 2}px`;
        g.className = dot ? 'g-dot' : 'g-ring';
        g.style.borderColor = rgba(gc, .8); g.style.borderWidth = `${clamp(G.O.thick, 1, 10)}px`;
        g.style.background = dot ? rgba(gc, .9) : 'transparent';
        g.style.transform = `translate(${hst.x - gr}px, ${hst.y - gr}px) scale(${(1 + hst.grow * clamp(G.O.pulse, 0, 3)).toFixed(3)})`;
        g.style.opacity = ((1 - (G.i + 1) / (G.n + 1)) * .45 * G.O.opacity).toFixed(2);
    });
    // flash on hits: the stroke reaches the bottom, or the vibration jumps to a peak
    const hit = heat >= .85 && tmPrevHeat < .7, at = glowOnly ? A : c;
    tmGlitch(on('glitch'), R, ts, heat, H, low, high, kind);
    if (hit && pointOn && (H.flashMode === 'ring' || H.flashMode === 'big')) {
        const fl = $('#tm-flash'), fr = rad * (dotOnly ? .7 : 1) * (H.flashMode === 'big' ? 1.8 : 1);
        fl.style.width = fl.style.height = `${fr * 2}px`;
        fl.style.borderWidth = H.flashMode === 'big' ? '6px' : '3px';
        fl.style.borderColor = rgba(mixRgb(high, [255, 255, 255], .5), 1);
        fl.style.setProperty('--tf', `translate(${at[0] - fr}px, ${at[1] - fr}px)`);
        fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    }
    if (hit && (screenKind && H.edgeFlash || pointOn && H.flashMode === 'screen')) {
        const sc = $('#tm-screen');
        const fh = on('edge') ? hexRgb(ec.high) : on('beat') ? hexRgb(bc.high) : high;   // the screen flash in the colour of the helper it belongs to
        sc.style.boxShadow = `inset 0 0 ${Math.round(R.h * .18)}px ${Math.round(R.h * .05)}px ${rgba(fh, .85)}`;
        sc.classList.remove('go'); void sc.offsetWidth; sc.classList.add('go');
    }
    // spotlight: the video around the helper gets darker
    const spot = $('#tm-spot'), dim = pointOn ? clamp(H.spot, 0, .8) : 0;
    spot.style.background = dim > 0 ? `radial-gradient(circle at ${at[0].toFixed(0)}px ${at[1].toFixed(0)}px, rgba(0,0,0,0) ${Math.round(rad * 2.2)}px, rgba(0,0,0,${dim.toFixed(2)}) ${Math.round(rad * 5)}px)` : 'none';
    // edge glow: the screen edges light up with the toy (Edges: that's all there is – in the colour that
    // follows the toy, a touch of it even when it's soft)
    const edge = $('#tm-edge');
    // Edges has its own strength (Edges – how strong); the extra edge glow is for the helpers on a spot
    // (Glitch and the beat bar bring their own edges)
    const ea = Math.max(on('edge') ? clamp(H.edges ?? .8, 0, 1) * (.12 + .88 * heat) : 0, pointOn ? clamp(H.edge, 0, 1) * heat : 0);
    const eLow = hexRgb(ec.low), eHigh = hexRgb(ec.high);
    const ecol = on('edge') ? (ec.follow ? mixRgb(eLow, eHigh, heat) : eHigh) : high;
    edge.style.boxShadow = ea > .01 ? `inset 0 0 ${Math.round(R.h * .12)}px ${Math.round(R.h * .02)}px ${rgba(ecol, Math.min(1, ea))}` : 'none';
    tmPrevHeat = heat;
    const l = $('#tm-l'); l.setAttribute('x1', A[0]); l.setAttribute('y1', A[1]); l.setAttribute('x2', B[0]); l.setAttribute('y2', B[1]);
    $('#tm-a').style.transform = `translate(${A[0]}px, ${A[1]}px)`;
    $('#tm-b').style.transform = `translate(${B[0]}px, ${B[1]}px)`;
    tmRaf = requestAnimationFrame(tmDraw);
}
// the beat bar: the script's hits (a vibrator's peaks, a stroker's bottoms), found once per script
let beatCache = { pts: null, hits: [] };
function scriptHits(pts, kind) {
    if (beatCache.pts === pts && beatCache.kind === kind) return beatCache.hits;
    // A hit is the top of a bump (a vibrator) or the bottom of a stroke (a stroker) – judged on the whole bump, not
    // on single points: a smooth line ("Follow the sound", fine detail) builds every bump from many small steps.
    // Zig-zag with a threshold: a top counts once the line has risen at least `thr` to it and falls `thr` from it.
    const vib = kind === 'vibrate', thr = vib ? 12 : 15;
    const val = p => vib ? p[1] : 100 - p[1];
    const hits = [];
    if (pts.length > 2) {
        let up = true, ext = pts[0], low = val(pts[0]);
        for (let i = 1; i < pts.length; i++) {
            const p = pts[i], v = val(p);
            if (up) {
                if (v > val(ext)) ext = p;
                else if (val(ext) - v >= thr) {
                    const top = val(ext), prom = top - low;
                    if (prom >= thr && (!vib || top >= 25) && (!hits.length || ext[0] - hits[hits.length - 1][0] >= 90)) {
                        hits.push([ext[0], vib ? top / 100 : Math.min(1, prom / 100), prom / 100]);
                    }
                    up = false; ext = p;
                }
            } else {
                if (v < val(ext)) ext = p;
                else if (v - val(ext) >= thr) { low = val(ext); up = true; ext = p; }
            }
        }
    }
    // holds (vibrators): the line stays up AND (almost) level – at least 35 %, within 15 % for at least 0.7 s. Drawn as a
    // ribbon, not as hits. (Before 0.18.2 "up" was enough: a line that follows the sound bounces between 40 and 90 % all
    // the time, so the whole song turned into one ribbon and its hits were lost.)
    const holds = [];
    if (vib && pts.length > 1) {
        let s = 0, lo = pts[0][1], hi = pts[0][1];
        const close = e => {
            const t0 = pts[s][0], t1 = pts[e][0];
            if (t1 - t0 >= 700 && lo >= 35) holds.push([t0, t1]);
        };
        for (let i = 1; i < pts.length; i++) {
            const v = pts[i][1], nlo = Math.min(lo, v), nhi = Math.max(hi, v);
            if (nhi - nlo > 15) { close(i - 1); s = i; lo = hi = v; }
            else { lo = nlo; hi = nhi; }
        }
        close(pts.length - 1);
    }
    beatCache = { pts, kind, hits, holds };
    return hits;
}
/** The line's value (0..100) at time t – straight between its points. */
function scriptVal(pts, t) {
    if (!pts.length) return 0;
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) lo = m; else hi = m; }
    const [t0, v0] = pts[lo], [t1, v1] = pts[hi];
    return v0 + (v1 - v0) * ((t - t0) / Math.max(1, t1 - t0));
}
const PART_COL = { drop: [255, 61, 242], groove: [123, 44, 255], pump: [200, 120, 255], calm: [140, 140, 160], break: [80, 80, 90] };
function tmBeatBar(on, R, ts, H, low, high, kind) {
    const cv = $('#tm-beat');
    cv.classList.toggle('hidden', !on);
    if (!on) return;
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    const pts = cur?.script?.points; if (!pts?.length) return;
    const layout = ['rail', 'lane', 'converge'].includes(H.beatLayout) ? H.beatLayout : 'rail';
    const size = clamp(H.size, .4, 3), alpha = clamp(H.opacity, .15, 1), glow = clamp(H.beatGlow ?? 0, 0, 1);
    const showParts = H.beatParts !== false;
    const secs = showParts ? (scriptParts(cur).length ? scriptParts(cur) : null) : null;   // (1.4.3: a funscript's chapters too)
    const partAt = t => secs?.find(s => s[1] * 1000 <= t && t < s[2] * 1000)?.[0];
    const PART_LBL = { drop: 'DROP', 'build-up': 'BUILD-UP', groove: 'GROOVE', pump: 'PUMP', break: 'BREAK', calm: 'CALM' };
    // colours: the song's parts (drop = high colour, build-up / groove = low colour) – else low → high by how hard it hits
    const hitCol = (k, s) => secs && k ? (k === 'drop' ? high : k === 'build-up' ? mixRgb(low, high, .5) : k === 'groove' || k === 'pump' ? low : [255, 255, 255])
        : H.follow ? mixRgb(low, high, s) : high;
    const partCol = k => k === 'drop' ? high : k === 'build-up' ? mixRgb(low, high, .5) : k === 'groove' || k === 'pump' ? low : [143, 139, 153];
    const glowOn = (c, r) => { if (glow > 0) { g.shadowColor = rgba(c, .9); g.shadowBlur = r * glow * 2.2; } else g.shadowBlur = 0; };
    const label = (txt, x, y, c) => { g.shadowBlur = 0; g.fillStyle = rgba(c, 1); g.font = '700 10px system-ui, "Segoe UI", sans-serif'; g.letterSpacing = '1.2px'; g.fillText(txt, x, y); g.letterSpacing = '0px'; };
    const hits = scriptHits(pts, kind);
    const span = 3000, past = 350;
    let lo = 0, hi = hits.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] < ts - past) lo = m + 1; else hi = m; }
    const visible = []; let flash = 0, flashK = null;
    for (let i = lo; i < hits.length && hits[i][0] < ts + span; i++) {
        visible.push(hits[i]);
        if (Math.abs(hits[i][0] - ts) < 60 && hits[i][1] > flash) { flash = hits[i][1]; flashK = partAt(hits[i][0]); }
    }
    const sq = s => Math.round((5 + 9 * s) * size);
    // holds: where the vibration stays up – a ribbon whose thickness follows the strength
    const holds = (beatCache.holds || []).filter(h => h[1] > ts - past && h[0] < ts + span);
    const inHold = t => holds.some(h => h[0] <= t && t <= h[1]);
    const holding = holds.some(h => h[0] <= ts && ts <= h[1]);
    const nowLevel = holding ? scriptVal(pts, ts) / 100 : 0;
    // a hold's ribbon: `at(t)` → [x, y] on the line, (nx, ny) the direction across it
    const ribbon = (h, at, nx, ny) => {
        const maxHalf = 7 * size, step = span / 160;
        for (const [a, b, op] of [[Math.max(h[0], ts - past), Math.min(h[1], ts), .35], [Math.max(h[0], ts), Math.min(h[1], ts + span), 1]]) {
            if (b <= a) continue;
            const top = [], bot = [];
            let sum = 0, n = 0;
            for (let t = a; ; t = Math.min(b, t + step)) {
                const v = scriptVal(pts, t) / 100, [x, y] = at(t), w = Math.max(1, maxHalf * v);
                top.push([x + nx * w, y + ny * w]); bot.push([x - nx * w, y - ny * w]);
                sum += v; n++;
                if (t >= b) break;
            }
            const avg = sum / Math.max(1, n), k = partAt((a + b) / 2);
            const c = secs && k ? hitCol(k, avg) : H.follow ? mixRgb(low, high, avg) : high;
            g.globalAlpha = alpha * op * .9; glowOn(c, maxHalf);
            g.fillStyle = rgba(c, 1);
            g.beginPath(); top.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); [...bot].reverse().forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill();
        }
        g.shadowBlur = 0; g.globalAlpha = alpha;
    };
    // inside a hold only real accents get a square (the small wiggles are the ribbon's shape)
    const shown = visible.filter(([t, , prom]) => !inHold(t) || (prom ?? 1) >= .22);
    const fade = t => t < ts ? Math.max(0, 1 - (ts - t) / past) * .4 : 1;
    const frame = (cx, cy) => {
        const f = Math.round(11 * size);
        glowOn(high, f); g.strokeStyle = rgba(high, 1); g.lineWidth = 2; g.strokeRect(cx - f, cy - f, f * 2, f * 2);
        if (holding && !flash) {
            // a hold runs: the frame fills as strongly as the toy is running
            const i = Math.round(f * .85 * nowLevel), c = H.follow ? mixRgb(low, high, nowLevel) : high;
            glowOn(c, i); g.fillStyle = rgba(c, 1); g.fillRect(cx - i, cy - i, i * 2, i * 2);
        }
        if (flash) { const i = Math.round(7 * size); glowOn([255, 255, 255], i); g.fillStyle = '#fff'; g.fillRect(cx - i, cy - i, i * 2, i * 2); }
        g.shadowBlur = 0;
    };
    g.globalAlpha = alpha;
    if (layout === 'lane') {
        // B · Lane: a thin line near the right edge, the hits fall down into the frame at the bottom
        const x = Math.round(R.x + R.w - Math.max(46, R.w * .05) * size), top = Math.round(R.y + R.h * .1), ty = Math.round(R.y + R.h - Math.max(46, R.h * .09));
        const py = t => ty - (t - ts) / span * (ty - top);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, top, 1, ty - top + 14);
        if (secs) for (const [k, a] of secs) { const y = py(a * 1000); if (y > top + 8 && y < ty - 16) { const c = partCol(k); g.fillStyle = rgba(c, 1); g.fillRect(x - 14, Math.round(y), 14, 1); g.textAlign = 'right'; label(PART_LBL[k] || k, x - 18, Math.round(y) + 4, c); g.textAlign = 'left'; } }
        for (const h of holds) ribbon(h, t => [x + 1, Math.max(top, Math.min(ty + 30, py(t)))], 1, 0);
        for (const [t, s] of shown) {
            const y = py(t); if (y < top || y > ty + 30) continue;
            const z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(Math.round(x - z / 2) + 1, Math.round(y - z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(x + 1, ty);
    } else if (layout === 'converge') {
        // C · Converge: one line along the bottom, the hits come from both sides into the frame in the middle
        const cx = Math.round(R.x + R.w / 2), y = Math.round(R.y + R.h - Math.max(46, R.h * .09)), half = Math.round(Math.min(R.w * .36, 420 * size));
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(cx - half, y, half * 2, 1);
        const offAt = t => Math.round(16 * size + Math.max(-.12, Math.min(1, (t - ts) / span)) * (half - 16 * size));
        for (const h of holds) { ribbon(h, t => [cx - offAt(t), y], 0, 1); ribbon(h, t => [cx + offAt(t), y], 0, 1); }
        for (const [t, s] of shown) {
            const d = (t - ts) / span; if (d > 1 || d < -.12) continue;
            const off = Math.round(16 * size + d * (half - 16 * size)), z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(cx - off - Math.round(z / 2), y - Math.round(z / 2), z, z);
            g.fillRect(cx + off - Math.round(z / 2), y - Math.round(z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(cx, y);
        if (secs) {
            const k = partAt(ts); if (k) label(PART_LBL[k] || k, cx - half, y - 14, partCol(k));
            const nd = secs.find(s => s[0] === 'drop' && s[1] * 1000 > ts);
            if (nd && nd[1] * 1000 - ts < 10000) { g.textAlign = 'right'; label(`DROP IN ${((nd[1] * 1000 - ts) / 1000).toFixed(1)} S`, cx + half, y - 14, high); g.textAlign = 'left'; }
        }
    } else {
        // A · Rail: a thin line along the bottom, the hits slide along it into the frame; the parts ride along as labels
        const x0 = Math.round(R.x + R.w * .04), x1 = Math.round(R.x + R.w * .96), y = Math.round(R.y + R.h - Math.max(46, R.h * .09));
        const tx = Math.round(x0 + Math.max(70, (x1 - x0) * .08));
        const px = t => tx + (t - ts) / span * (x1 - tx);
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x0, y, x1 - x0, 1);
        if (secs) for (const [k, a] of secs) { const x = px(a * 1000); if (x > tx + 14 && x < x1 - 50) { const c = partCol(k); g.fillStyle = rgba(c, 1); g.fillRect(Math.round(x), y - 14, 1, 14); label(PART_LBL[k] || k, Math.round(x) + 5, y - 6, c); } }
        for (const h of holds) ribbon(h, t => [Math.max(x0, Math.min(x1, px(t))), y], 0, 1);
        for (const [t, s] of shown) {
            const x = px(t); if (x < x0 || x > x1) continue;
            const z = sq(s), c = hitCol(partAt(t), s);
            g.globalAlpha = alpha * fade(t); glowOn(c, z); g.fillStyle = rgba(c, 1);
            g.fillRect(Math.round(x - z / 2), y - Math.round(z / 2), z, z);
        }
        g.globalAlpha = alpha; frame(tx, y);
    }
    g.shadowBlur = 0; g.globalAlpha = 1;
}
// Glitch: chromatic aberration on the video itself – towards the edges of the picture its red, green and blue (or
// cyan and magenta) drift apart like through a lens; the middle stays the untouched video. How far follows the toy,
// every hit of the script gives a short push. Drawn from the video's own frames on a canvas over the picture: the
// split picture is cut out in the middle, so the real video shows there at full sharpness. Looks: Lens · Side (only
// sideways, in a band along the edges) · steamy (cyan + magenta like the logo) · Wave (each hit runs in from the
// edges) · Shaky (Lens that jitters on hard hits). Censored mode: the canvas gets the video's blur too.
const glitchSt = { from: -1e9, str: 0, lastTs: -1, next: 0 };
const GLITCH_LOOKS = ['lens', 'side', 'steamy', 'wave', 'shaky'];
const CA_TINT = { r: '#ff0000', g: '#00ff00', b: '#0000ff', cy: '#00e6ff', mg: '#ff00e6' };
const caBuf = { w: 0, h: 0, src: null, out: null, ch: {} };
function glitchReset() { const cv = $('#tm-glitch'); if (cv) cv.style.filter = ''; }
function caSize(w, h) {
    if (caBuf.w === w && caBuf.h === h) return;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    caBuf.w = w; caBuf.h = h; caBuf.src = mk(); caBuf.out = mk();
    for (const k of Object.keys(CA_TINT)) caBuf.ch[k] = mk();
}
const caRnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function tmGlitch(on, R, ts, heat, H, low, high, kind) {
    const cv = $('#tm-glitch'), st = glitchSt, v = video();
    cv.classList.toggle('hidden', !on);
    if (!on) { st.lastTs = -1; return; }
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    if (!(v.readyState >= 2 && v.videoWidth) || R.w < 20 || R.h < 20) return;
    // a push on every hit of the script (crossed since the last frame – not when jumping around)
    const pts = cur?.script?.points, now = performance.now();
    let kick = 0;
    if (pts?.length && st.lastTs >= 0 && ts > st.lastTs && ts - st.lastTs < 250) {
        const hits = scriptHits(pts, kind);
        let lo = 0, hi = hits.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= st.lastTs) lo = m + 1; else hi = m; }
        for (let i = lo; i < hits.length && hits[i][0] <= ts; i++) kick = Math.max(kick, hits[i][1]);
    }
    st.lastTs = ts;
    if (kick >= .3 && !v.paused) { st.str = clamp(kick, .35, 1); st.from = now; }
    const look = GLITCH_LOOKS.includes(H.glitchStyle) ? H.glitchStyle : 'lens';
    const wild = .35 + 1.3 * clamp(H.glitch ?? .6, 0, 1), age = now - st.from, push = st.str * Math.exp(-age / 170);
    let k = (.003 + .011 * heat + .02 * push) * wild, inner = 1 - .3 * heat;
    if (look === 'side') { k = (.003 + .008 * heat + .016 * push) * wild; inner = 1 - .5 * heat - .4 * push; }
    if (look === 'wave') {
        const wv = age < 600 ? st.str * (1 - age / 600) : 0;
        k = (.003 + .006 * heat + .022 * wv) * wild; inner = age < 600 ? Math.max(.2, 1 - .8 * (age / 600) * st.str) : 1;
    }
    // the split picture, at most 1280 px wide (the edges are soft anyway; the middle is the real video)
    const iw = Math.max(64, Math.round(Math.min(R.w * dpr, 1280))), ih = Math.max(36, Math.round(iw * R.h / R.w)), u = iw / 960;
    caSize(iw, ih);
    caBuf.src.getContext('2d').drawImage(v, 0, 0, iw, ih);
    const keys = look === 'steamy' ? ['cy', 'mg'] : ['r', 'g', 'b'];
    for (const key of keys) {
        const c = caBuf.ch[key].getContext('2d');
        c.globalCompositeOperation = 'source-over'; c.drawImage(caBuf.src, 0, 0);
        c.globalCompositeOperation = 'multiply'; c.fillStyle = CA_TINT[key]; c.fillRect(0, 0, iw, ih);
        c.globalCompositeOperation = 'source-over';
    }
    const o = caBuf.out.getContext('2d');
    o.globalCompositeOperation = 'source-over'; o.filter = 'none'; o.fillStyle = '#000'; o.fillRect(0, 0, iw, ih);
    o.globalCompositeOperation = 'lighter';
    const lay = (c, scale, dx = 0, dy = 0) => { const w = iw * scale, h = ih * scale; o.drawImage(c, (iw - w) / 2 + dx, (ih - h) / 2 + dy, w, h); };
    let jx = 0, jy = 0;
    if (look === 'shaky' && st.str > .75 && age < 250) { const sl = Math.floor(now / 45); jx = (caRnd(sl) - .5) * 14 * push * u; jy = (caRnd(sl + 9) - .5) * 14 * push * u; }
    if (look === 'steamy') {
        o.globalAlpha = .92;
        lay(caBuf.ch.cy, 1 + 1.6 * k, -iw * k * .3 + jx, jy); lay(caBuf.ch.mg, 1 + .7 * k, iw * k * .3 - jx, -jy);
        o.globalAlpha = 1;
    } else if (look === 'side') {
        lay(caBuf.ch.r, 1 + 1.9 * k, -iw * k * .9, 0); lay(caBuf.ch.g, 1); lay(caBuf.ch.b, 1 + 1.9 * k, iw * k * .9, 0);
    } else {
        // every channel at least as big as the frame (a smaller one would leave a coloured rim at the edge)
        const pad = Math.abs(jx) * 2 / iw + Math.abs(jy) * 2 / ih;
        lay(caBuf.ch.r, 1 + 2 * k + pad, jx, jy); lay(caBuf.ch.g, 1 + k + pad); lay(caBuf.ch.b, 1 + pad, -jx, -jy);
    }
    // the middle stays the real video: cut it out of the split picture
    o.globalCompositeOperation = 'destination-out';
    if (look === 'side') {
        o.filter = `blur(${Math.round((30 + 40 * (1 - inner)) * u)}px)`; o.fillStyle = '#000';
        const m = (40 + 140 * (1 - inner)) * u; o.fillRect(m, m * .6, iw - 2 * m, ih - 1.2 * m); o.filter = 'none';
    } else {
        const r = Math.hypot(iw, ih) / 2, gr = o.createRadialGradient(iw / 2, ih / 2, r * .35 * inner, iw / 2, ih / 2, r * (.55 + .4 * inner));
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); o.fillStyle = gr; o.fillRect(0, 0, iw, ih);
    }
    o.globalCompositeOperation = 'source-over';
    g.drawImage(caBuf.out, R.x, R.y, R.w, R.h);
    // censored mode: the same blur as the video
    cv.style.filter = czHas('player') ? getComputedStyle(v).filter : '';
}
/** The glow: a soft circular gradient at the contact point – the low colour, small and faint when low; the high colour
 *  with a bright core and bigger when high; a stroker's glow also stretches along the line you placed when it's deep. */
function tmGlow(A, B, rad, heat, kind, H, low, high, boost = 1, pulse = 1) {
    const g = $('#tm-glow'), h = clamp(heat, 0, 1);
    const size = rad * 3.2;
    const ang = kind === 'vibrate' ? 0 : Math.atan2(B[1] - A[1], B[0] - A[0]);
    const st = clamp(H.stretch, 0, 2);
    const along = 1 + (kind === 'vibrate' ? .9 : 1.4 * st) * h * pulse, across = 1 + (kind === 'vibrate' ? .9 : .35) * h * pulse;
    const mid = mixRgb(low, high, h), core = mixRgb(mid, [255, 255, 255], .5 + .4 * h);
    const soft = clamp(H.soft, 0, 1);
    const midStop = Math.round((22 + 12 * h) * (1.25 - .5 * soft)), outer = Math.round(45 + 40 * soft);
    g.style.width = g.style.height = `${size}px`;
    g.style.background = `radial-gradient(circle, ${rgba(core, Math.min(1, (.3 + .65 * h) * boost))} 0%, ${rgba(mid, Math.min(1, (.25 + .55 * h) * boost))} ${midStop}%, ${rgba(mid, 0)} ${outer}%)`;
    g.style.transform = `translate(${A[0] - size / 2}px, ${A[1] - size / 2}px) rotate(${ang}rad) scale(${along.toFixed(3)}, ${across.toFixed(3)})`;
}
/** A helper button: switches that helper on or off – several can be on at once. While steamyhelper is hidden,
 *  a click shows it again with that helper added. Switching off the last one hides steamyhelper. */
function setMarkerStyle(st) {
    const H = helper();
    let list = H.styles.slice();
    // steamyhelper off: a click shows just that helper (the On switch / M bring back everything you had picked) –
    // before, the helpers picked earlier came back with it (Glitch switched the beat bar on too)
    if (!tmOn) list = [st];
    else if (list.includes(st)) {
        if (list.length === 1) { toggleMarker(false); return; }
        list = list.filter(s => s !== st);
    } else list.push(st);
    setHelper('styles', HELPER_STYLES.filter(s => list.includes(s)));
    if (!tmOn) toggleMarker(true);
    renderHelperPanel();
}
const helperPointOn = () => POINT_HELPERS.some(s => helper().styles.includes(s));
// ---- 1.10.2 – the popup in the player bar (user: "the design of the popup is bad. And it should be on the right, where the
// other screen overlays are, in a similar style"): the ▾ beside "Helper" – one line per helper, its own ▾ opens its settings
let hpOpen;      // the helper whose settings are open ('spot' = the ones Circle, Glow and Dot share)
const HP_ROWS = [['ring', 'Circle', 'opacity'], ['glow', 'Glow', 'opacity'], ['dot', 'Dot', 'opacity'], ['beat', 'Beat bar', 'opacity'], ['edge', 'Edges', 'edges'], ['glitch', 'Glitch', 'glitch']];
const HP_MIN = { opacity: 15, edges: 5, glitch: 0 };
const HP_SIZE = ['size', 'Size', 40, 500], HP_PULSE = ['pulse', 'Pulse', 0, 300], HP_BOOST = ['boost', 'Boost', 50, 300];
const HP_TRAIL = ['trail', 'Trail', { off: 'Off', short: 'Short', long: 'Long' }];
const HP_SET = {      // [key, name, from, to] a slider · [key, name, {value: word}] buttons · [key, name] a switch
    ring: [HP_SIZE, ['thick', 'Thickness', 1, 10], HP_PULSE, HP_BOOST, HP_TRAIL],
    glow: [HP_SIZE, ['soft', 'Softness', 0, 100], ['stretch', 'Stretch', 0, 200], HP_PULSE, HP_BOOST],
    dot: [HP_SIZE, HP_PULSE, HP_BOOST, HP_TRAIL],
    beat: [['beatLayout', 'Layout', { rail: 'Rail', lane: 'Lane', converge: 'Converge' }], HP_SIZE, ['beatGlow', 'Glow', 0, 100], ['beatParts', 'Names of the song parts']],
    edge: [],
    glitch: [['glitchStyle', 'Look', { lens: 'Lens', side: 'Side', steamy: 'steamy', wave: 'Wave', shaky: 'Shaky' }]],
    spot: [['flashMode', 'Flash', { off: 'Off', ring: 'Ring', big: 'Big', screen: 'Screen' }], ['outline', 'Outline', { none: 'None', dark: 'Dark', light: 'Light' }],
        ['blend', 'Blend', { normal: 'Normal', screen: 'Glow', bright: 'Bright' }], ['handles', 'Handles', { hover: 'On hover', always: 'Always', hidden: 'Hidden' }],
        ['spot', 'Dim the rest', 0, 80], ['edge', 'Edge glow', 0, 100], ['line', 'Guide line']],
};
const hpUnit = (k, v) => k === 'thick' ? `${v} px` : `${v} %`, hpF = k => k === 'thick' ? 1 : 100;
/** Does the colour follow the toy? (asked of the helpers that are on) */
const hpFollows = H => { const on = HCOL_GROUPS.filter(g => H.styles.includes(g)); return (on.length ? on : HCOL_GROUPS).every(g => hcol(H, g).follow); };
function helperMenu(m) {
    const H = helper(), isOn = s => tmOn && H.styles.includes(s), top = m.scrollTop, spots = POINT_HELPERS.some(isOn);
    if (hpOpen === undefined) hpOpen = HP_ROWS.find(r => isOn(r[0]))?.[0] || null;
    if (hpOpen === 'spot' && !spots) hpOpen = null;
    const arrow = (g, name) => `<button class="hp-f${hpOpen === g ? ' open' : ''}" data-open="${g}" aria-label="${name}: settings"><svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>`;
    const details = g => {
        if (hpOpen !== g) return '';
        const O = hown(H, g), C = g === 'glitch' || g === 'spot' ? null : hcol(H, g);
        return `<div class="hp-d" data-g="${g}">${C ? `<div class="hp-x"><span>Colours</span><div class="hp-c"><input type="hidden" class="cpick" data-c="low" value="${esc(C.low)}"><small>low</small><input type="hidden" class="cpick" data-c="high" value="${esc(C.high)}"><small>high</small></div></div>` : ''}${
            HP_SET[g].map(([k, name, a, b]) => a === undefined ? `<div class="hp-x hp-sw1" data-k="${k}"><i class="sw${O[k] ? ' on' : ''}"></i><span>${name}</span></div>`
                : typeof a === 'object' ? `<div class="hp-x" data-k="${k}"><span>${name}</span><div class="seg">${Object.entries(a).map(([v, t]) => `<button data-v="${v}" class="${O[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
                : `<div class="hp-x" data-k="${k}"><span>${name}</span><input type="range" min="${a}" max="${b}" value="${Math.round(O[k] * hpF(k))}" aria-label="${name}"><em>${hpUnit(k, Math.round(O[k] * hpF(k)))}</em></div>`).join('')}${
            g === 'spot' ? '<p class="tm-p">Drag the two round handles on the video onto the spot. The mouse wheel over a handle changes the size for this video.</p>' : ''}</div>`;
    };
    m.innerHTML = `<div class="svm-h"><span class="s-brand">steamyhelper</span><button class="svm-reset">Reset look</button></div><div class="hp-list">${
        HP_ROWS.map(([g, name, k]) => { const v = Math.round((hown(H, g)[k] ?? 1) * 100);
            return `<div class="svm-r hp-r${isOn(g) ? '' : ' off'}" data-g="${g}" data-k="${k}"><i class="sw${isOn(g) ? ' on' : ''}" role="switch" aria-checked="${isOn(g)}" aria-label="${name}"></i><span>${name}</span><input type="range" min="${HP_MIN[k]}" max="100" value="${v}" aria-label="${name}: how strong"><em>${v} %</em>${arrow(g, name)}</div>${details(g)}`; }).join('')}
        ${spots ? `<div class="svm-r hp-r hp-more" data-open="spot"><i></i><span>More for Circle, Glow and Dot</span>${arrow('spot', 'Circle, Glow and Dot')}</div>${details('spot')}` : ''}</div>
        <i class="svm-sep"></i>
        ${pbSw('follow', 'Colour follows the toy', hpFollows(H))}
        ${['beat', 'edge', 'glitch'].some(isOn) ? pbSw('edgeFlash', 'Flash the screen on hits', !!H.edgeFlash) : ''}`;
    m.querySelectorAll('input.cpick').forEach(inp => { enhanceColour(inp); inp.addEventListener('input', () => setHelperCol(inp.closest('[data-g]').dataset.g, inp.dataset.c, inp.value, true)); });
    m.querySelectorAll('.hp-r > .sw').forEach(sw => sw.onclick = () => { const g = sw.parentNode.dataset.g; if (!isOn(g)) hpOpen = g; setMarkerStyle(g); });
    m.querySelectorAll('[data-open]').forEach(b => b.onclick = e => { e.stopPropagation(); hpOpen = hpOpen === b.dataset.open ? null : b.dataset.open; pbMenuRender(); });
    m.querySelectorAll('input[type=range]').forEach(inp => inp.oninput = () => {
        const r = inp.closest('[data-k]'), k = r.dataset.k; r.querySelector('em').textContent = hpUnit(k, +inp.value);
        setHelperOwn(inp.closest('[data-g]').dataset.g, k, +inp.value / hpF(k), true);
    });
    m.querySelectorAll('.hp-d .seg button').forEach(b => b.onclick = () => setHelperOwn(b.closest('[data-g]').dataset.g, b.closest('[data-k]').dataset.k, b.dataset.v));
    m.querySelectorAll('.hp-sw1').forEach(x => x.onclick = () => { const g = x.closest('[data-g]').dataset.g; setHelperOwn(g, x.dataset.k, !hown(helper(), g)[x.dataset.k]); });
    m.querySelector('[data-k="follow"]').onclick = () => {
        const h = helper(), v = !hpFollows(h), cols = { ...(h.cols || {}) };
        for (const g of HCOL_GROUPS) cols[g] = { ...hcol(h, g), follow: v };
        S.helper = { ...h, follow: v, cols }; save(); renderHelperPanel(); if (cur?.auto) renderDefBox();
    };
    const fl = m.querySelector('[data-k="edgeFlash"]'); if (fl) fl.onclick = () => setHelper('edgeFlash', !helper().edgeFlash);
    m.querySelector('.svm-reset').onclick = () => { const h = helper(); S.helper = { ...HELPER_DEFAULT, styles: h.styles, style: h.style }; save(); renderHelperPanel(); if (cur?.auto) renderDefBox(); toast('steamyhelper back to its default look'); };
    m.scrollTop = top;
}
/** The look changed: the popup shows it, if it's open. */
function renderHelperPanel() { if (pbMenuFor === 'pl-mark') pbMenuRender(); }
function toggleMarker(on = !tmOn) {
    tmOn = on; localStorage.setItem('st-tmark-on', on ? '1' : '0');
    $('#pl-mark').classList.toggle('on', on);
    if (on && !tmRaf) tmRaf = requestAnimationFrame(tmDraw);
    if (!on) { $('#tmark').classList.add('hidden'); $('#tm-fx').classList.add('hidden'); }
    renderHelperPanel();
    msg(!on ? 'steamyhelper off' : !helperPointOn() ? 'steamyhelper on – it plays on the picture · M hides it' : 'steamyhelper on – drag its round handles onto the spot · M hides it');
    if (cur?.auto) renderDefBox();
}
function bindMarker() {
    // the look used to be one setting in the window's storage – carry it over once
    const oldStyle = localStorage.getItem('st-tmark-style');
    if (oldStyle && !(S.helper && typeof S.helper === 'object')) { S.helper = { ...HELPER_DEFAULT, style: oldStyle === 'glow' ? 'glow' : 'ring' }; save(); }
    localStorage.removeItem('st-tmark-style');
    $('#pl-mark').onclick = () => toggleMarker();      // its popup: ▾ beside it (setupPbMenus)
    $('#pl-mark').classList.toggle('on', tmOn);
    let drag = null;
    for (const [id, kx, ky] of [['#tm-a', 'ax', 'ay'], ['#tm-b', 'bx', 'by']]) {
        const h = $(id);
        h.addEventListener('pointerdown', e => {
            e.preventDefault(); e.stopPropagation();
            drag = { kx, ky }; h.setPointerCapture(e.pointerId); $('#tmark').classList.add('dragging');
        });
        h.addEventListener('pointermove', e => {
            if (!drag) return;
            const R = tmRect(), pl = tmPlace();
            pl[drag.kx] = clamp((e.clientX - R.left - R.x) / R.w, -0.05, 1.05);
            pl[drag.ky] = clamp((e.clientY - R.top - R.y) / R.h, -0.05, 1.05);
            tmSave(pl);
        });
        const end = () => { drag = null; $('#tmark').classList.remove('dragging'); };
        h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
        h.addEventListener('click', e => e.stopPropagation());       // never play/pause through a handle
        h.addEventListener('wheel', e => {
            e.preventDefault(); e.stopPropagation();
            const pl = tmPlace(); pl.r = clamp(pl.r * (e.deltaY < 0 ? 1.1 : 1 / 1.1), .015, .3); tmSave(pl);
        }, { passive: false });
    }
    if (tmOn) tmRaf = requestAnimationFrame(tmDraw);
}
