'use strict';
/* 1.195.0 (TODO 287, the user: "i think it's time to maybe have the option to get rid of the black background on vertical or horizontal videos …
   the colors need to match the video" · "Have it be a helper with few options" · of Fable's three: "we are only going to do glow"): the video lights
   the wall beside it, bright at the picture, dark at the window's edge. Its page *Backdrop* is in steamyhelper's tray (helpertray.js), but it isn't
   part of a look: the black comes from the video's shape, not from the script, so one choice counts for every clip (st-backdrop).
   1.198.1 (TODO 295, the user: "Let the glow backdrop be standard. it's really good."): Glow from the start; whoever picked Black keeps Black.
   It is made of nothing but twelve soft colours per side (edgePic in helper.js reads them), never a copy of the picture: nothing to cover.
   A tiny canvas the browser blows up, 30 times a second at most; paused, hidden or no black there: nothing is worked out. */
const BD_N = 12, BD_H = 48, BD_ALL = 4 * BD_N * 3;   // colours per side · the small canvas's height · where the whole picture's colour stands
const bd = { on: true, strong: 70, hits: true, ...(() => { try { return JSON.parse(localStorage.getItem('st-backdrop')) || {}; } catch (_) { return {}; } })() };
const bdK = { cv: null, g: null, img: null, W: 0, H: 0, vis: false, wake: 0, last: 0, cuts: [], n: -1, src: '', hit: 0, up: 0, hi: -1, pts: null, draws: 0,
    to: new Float32Array(BD_ALL + 3), mid: new Float32Array(BD_ALL + 3), now: new Float32Array(BD_ALL + 3) };

/** a video is there to light the wall: not on the upscale page (its colours are what's looked at there), not while Hero asks for the beats */
function bdHere() {
    const v = video(); if (!bd.on || !cur || !v || v.classList.contains('hidden') || !v.videoWidth || hdSteps()) return false;
    const w = v.closest('.view'); return !!w && w.classList.contains('on') && w.id !== 'v-k4';
}
function bdWant() {
    if (!bdHere()) return bdK.vis;   // (one last time, to tidy up)
    const t = performance.now(); if (!video().paused) bdK.wake = t + 1800;   // (after a pause the colours still arrive)
    return !bdK.vis || t < bdK.wake;
}
const bdWake = () => { bdK.wake = performance.now() + 1800; };
function bdShow(on) { if (bdK.vis === on) return; bdK.vis = on; $('#stage').classList.toggle('bd-on', on); }

/** where the picture sits, which sides are empty and how wide they are */
function bdGeo(v) {
    const { W, H } = bdK, a = v.videoWidth / v.videoHeight, lr = W / H > a, vw = lr ? H * a : W, vh = lr ? H : W / a;
    return { W, H, lr, x0: (W - vw) / 2, x1: (W + vw) / 2, y0: (H - vh) / 2, y1: (H + vh) / 2, bar: lr ? (W - vw) / 2 : (H - vh) / 2 };
}
/** the small picture's colours: left, right, top, bottom, twelve each, then all of it together */
function bdRead(px, w, h, to) {
    const sx = Math.round(w / 16), sy = Math.round(h / 12);
    const avg = (x0, y0, x1, y1, at) => { let r = 0, g = 0, b = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; } to[at] = r / n; to[at + 1] = g / n; to[at + 2] = b / n; };
    for (let i = 0; i < BD_N; i++) {
        const y0 = Math.floor(i * h / BD_N), y1 = Math.floor((i + 1) * h / BD_N), x0 = Math.floor(i * w / BD_N), x1 = Math.floor((i + 1) * w / BD_N);
        avg(0, y0, sx, y1, i * 3); avg(w - sx, y0, w, y1, (BD_N + i) * 3); avg(x0, 0, x1, sy, (2 * BD_N + i) * 3); avg(x0, h - sy, x1, h, (3 * BD_N + i) * 3);
    }
    avg(0, 0, w, h, BD_ALL);
}
/** one side's twelve colours as they are shown: a little of the whole picture in them, richer, never as bright as the picture, neighbours run together */
function bdSide(now, side) {
    const o = side * BD_N, blur = cs => cs.map((c, i) => [0, 1, 2].map(j => (cs[Math.max(0, i - 1)][j] + c[j] * 2 + cs[Math.min(BD_N - 1, i + 1)][j]) / 4));
    return blur(blur(Array.from({ length: BD_N }, (_, i) => {
        const c = [0, 1, 2].map(j => (now[(o + i) * 3 + j] * .78 + now[BD_ALL + j] * .22) / 255), g = (c[0] + c[1] + c[2]) / 3, s = c.map(x => Math.max(0, g + (x - g) * 1.45)), m = Math.max(...s, .001);
        return s.map(x => x * Math.min(1, .8 / m));
    })));
}
/** how far the script's hits push the light right now, 0 to 1. A new hit only ever lifts it, so fast ones don't blink */
function bdHit(v, dt) {
    const k = bdK, pts = cur?.script?.points; k.up *= Math.exp(-dt / .22);
    if (!bd.hits || hlpCalm || bdCalm.matches || v.paused || !pts?.length) k.up = v.paused || !bd.hits ? k.up : 0;
    else {
        const L = scriptHits(pts, toyKind() || (cur.autoKind === 'vibrate' ? 'vibrate' : 'stroke')), ts = v.currentTime * 1000 - (cur.settings?.offset_ms || 0);
        let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] <= ts) lo = m + 1; else hi = m; }
        if ((lo - 1 !== k.hi || k.pts !== pts) && lo && ts - L[lo - 1][0] < 200) k.up = Math.max(k.up, clamp(L[lo - 1][1], 0, 1));
        k.hi = lo - 1; k.pts = pts;
    }
    return k.hit += (k.up - k.hit) * (1 - Math.exp(-dt / .05));
}
/** the glow itself, into a small picture (RGBA). `lit` = [the first side's colours, the second's] */
function bdPaint(d, w, h, G, lit, S, hit) {
    const pow = 1.7 - .25 * hit, top = .74 + .14 * hit;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const px = (x + .5) / w * G.W, py = (y + .5) / h * G.H, one = G.lr ? px < G.W / 2 : py < G.H / 2, i = (y * w + x) * 4;
        // (under the picture it goes on as bright as at its edge: black there would bleed out beside it when the browser blows this up)
        const far = Math.max(0, G.lr ? (one ? G.x0 - px : px - G.x1) : (one ? G.y0 - py : py - G.y1)), I = S * (.05 + top * Math.pow(1 - Math.min(1, far / G.bar), pow)) * 255;
        const u = clamp(G.lr ? py / G.H : px / G.W, 0, 1) * (BD_N - 1), a = Math.floor(u), f = u - a, cs = lit[one ? 0 : 1], c = cs[a], e = cs[Math.min(BD_N - 1, a + 1)];
        d[i] = (c[0] + (e[0] - c[0]) * f) * I; d[i + 1] = (c[1] + (e[1] - c[1]) * f) * I; d[i + 2] = (c[2] + (e[2] - c[2]) * f) * I; d[i + 3] = 255;
    }
}
const bdCalm = matchMedia('(prefers-reduced-motion: reduce)');
function bdTick() {
    const k = bdK, v = video(); if (!bdHere()) return bdShow(false);
    if (!k.cv) {
        k.cv = document.createElement('canvas'); k.cv.id = 'bd-glow'; k.cv.setAttribute('aria-hidden', 'true'); v.before(k.cv); k.g = k.cv.getContext('2d', { alpha: false });
        new ResizeObserver(() => { const s = $('#stage'); k.W = s.clientWidth; k.H = s.clientHeight; bdWake(); }).observe($('#stage')); k.W = $('#stage').clientWidth; k.H = $('#stage').clientHeight;
    }
    if (!k.vis) bdWake();
    const src = v.currentSrc; if (k.src !== src) { k.src = src; k.n = -1; k.cuts = []; for (const a of [k.to, k.mid, k.now]) a.fill(0); }   // another clip comes up from the dark, never in the last one's colours
    edgePicLook(v); const P = edgePic; if (P.px && P.src === src && P.n !== k.n) { const was = k.n < 0 ? null : k.to.slice(); k.n = P.n; bdRead(P.px, EP_W, EP_H, k.to);
        if (was) { let d = 0; for (let i = 0; i < was.length; i++) d += Math.abs(was[i] - k.to[i]); if (d / was.length > 25) k.cuts.push(performance.now()); } }
    const t = performance.now(); while (k.cuts[0] < t - 1000) k.cuts.shift(); if (t - k.last < 30 && k.vis) return; const dt = Math.min(.1, (t - k.last) / 1000); k.last = t;
    const G = bdGeo(v); if (!(G.W > 20 && G.H > 20)) return; bdShow(true); k.cv.classList.toggle('none', G.bar < 3); if (G.bar < 3) return;
    const cut = `${Math.floor(Math.max(0, G.y0))}px ${Math.floor(Math.max(0, G.x0))}px`; if (k.cut !== cut) $('#stage').style.setProperty('--bd-cut', k.cut = cut);   // (for the covers, see the .css)
    // (1.196.1, the user: "the new background glow is not updating fast enough") two soft steps of 0.05 s, there after a fifth of a second (before: about
    // one). Only where the picture itself flashes, more than three hard changes in a second, it takes its time: the wall never strobes
    const q = 1 - Math.exp(-dt / (bdCalm.matches || hlpCalm ? .6 : k.cuts.length > 3 ? .3 : .05)); for (let i = 0; i < k.to.length; i++) { k.mid[i] += (k.to[i] - k.mid[i]) * q; k.now[i] += (k.mid[i] - k.now[i]) * q; }
    const h = BD_H, w = clamp(Math.round(h * G.W / G.H), 8, 200); if (!k.img || k.cv.width !== w) { k.cv.width = w; k.cv.height = h; k.img = k.g.createImageData(w, h); }
    bdPaint(k.img.data, w, h, G, G.lr ? [bdSide(k.now, 0), bdSide(k.now, 1)] : [bdSide(k.now, 2), bdSide(k.now, 3)], bd.strong / 100, bdHit(v, dt));
    k.g.putImageData(k.img, 0, 0); k.draws++;
}

// ------------------------------------------------------------------ its page in steamyhelper's tray
function bdSet(o) { Object.assign(bd, o); try { localStorage.setItem('st-backdrop', JSON.stringify({ on: bd.on, strong: bd.strong, hits: bd.hits })); } catch (_) {} bdWake(); bdSync(); }
const bdPage = () => `<div class="h2a-row bd-row"><div class="h2a-looks">${[['', 'Black', 'nothing beside the video'], ['1', 'Glow', 'the video lights the wall']].map(([id, n, say]) => `<div class="h2-look h2-fx" role="button" tabindex="0" data-bd="${id}"><canvas width="150" height="84"></canvas><b>${n}</b><small>${say}</small></div>`).join('')}</div>
    <div class="h2a-side"><div class="hp-x" data-k="bd"><span>How strong</span><input type="range" class="rng acc" min="20" max="100" aria-label="How strong"><em></em></div>
        <div class="hp-x hp-sw1" data-act="bdhits" role="switch"><i class="sw"></i><span>Moves with the hits <small>a little, never a flash</small></span></div>
        <p class="bd-say">One choice for every video.</p></div></div>`;
/** the two small pictures: a made-up upright video in a wide player */
function bdTiles(r) {
    const A = [[122, 31, 255], [255, 61, 242], [255, 181, 71]], B = [[57, 243, 255], [43, 107, 255], [123, 44, 255]];
    const side = L => Array.from({ length: BD_N }, (_, i) => { const x = i / (BD_N - 1) * 2, a = Math.min(1, Math.floor(x)); return [0, 1, 2].map(j => (L[a][j] + (L[a + 1][j] - L[a][j]) * (x - a)) / 255); });
    r.querySelectorAll('[data-bd] canvas').forEach(cv => {
        const g = cv.getContext('2d'), W = cv.width, H = cv.height, vw = Math.round(H * 9 / 16), x0 = Math.round((W - vw) / 2); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        if (cv.parentElement.dataset.bd) { const m = g.createImageData(W, H); bdPaint(m.data, W, H, { W, H, lr: true, x0, x1: x0 + vw, bar: x0 }, [side(A), side(B)], .8, 0); g.putImageData(m, 0, 0); }
        const l = g.createLinearGradient(x0, 0, x0 + vw, H); l.addColorStop(0, '#7a1fff'); l.addColorStop(.5, '#ff3df2'); l.addColorStop(1, '#39f3ff'); g.fillStyle = l; g.fillRect(x0, 0, vw, H);
    });
}
function bdSync(drag) {
    const r = hlpT.el?.querySelector('.bd-row'); if (!r) return; const i = r.querySelector('[data-k="bd"] input'), w = r.querySelector('[data-act="bdhits"]');
    r.querySelectorAll('[data-bd]').forEach(b => { const on = !!b.dataset.bd === bd.on; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    if (!drag) setRange(i, bd.strong); i.nextElementSibling.textContent = bd.strong + ' %'; i.disabled = !bd.on;
    w.querySelector('.sw').classList.toggle('on', bd.hits); w.setAttribute('aria-checked', bd.hits); r.querySelector('.h2a-side').classList.toggle('bd-dim', !bd.on);
}
document.addEventListener('DOMContentLoaded', () => everyFrame(bdWant, bdTick));   // (it asks things that later files bring)
for (const e of ['seeked', 'loadeddata', 'resize']) document.addEventListener(e, x => { if (x.target?.id === 'video') bdWake(); }, true);
