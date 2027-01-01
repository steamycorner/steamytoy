'use strict';
/* censored mode's look "Silk": two bands of light drift through a field of dots (1.199.0, TODO 301) */
// The user, 2026-12-28: "can we have a fancy moving cover?", then "The A animation is much cooler, but without the slider up or down" and "it needs to be the
// right color. matching to the currently picked mode". The dots come from Fable's veil A (mockup/hero veil (2026-12-25)).
// It never reads the picture. What hides it is the filter (`czFilter`: one flat dark colour, whatever is under it), the dots only lie on top: no canvas, a
// new tile, a slow moment = the plain dark cover, never the picture. One pixel per dot, about 16 pictures a second for the video, 8 for the tiles, only what's
// on the screen, nothing while the window is away. Fewer animations: the dots stand still.
const silkIs = () => !!S?.censor?.on && S.censor.look === 'silk';
const SILK = { t: Math.random() * 40, at: 0, n: 0, timer: 0, scanT: 0, on: new Map(), ms: 0 };   // on: the canvas → what it shows
const silkG = (x, w) => Math.exp(-(x / w) * (x / w));
const silkN = (x, y) => { let n = x * 374761393 + y * 668265263; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; };
/** one picture of W × H dots in the colour c: the band in it, its edge a lighter one */
function silkPic(W, H, c, t) {
    const im = new ImageData(W, H), d = im.data, l = c.map(x => x + (255 - x) * .55); let i = 0;
    for (let y = 0; y < H; y++) {
        const v = y / H, wob = .09 * Math.sin(v * 3.1 + t * .5) + .04 * Math.sin(v * 7 - t * .8), wd = .15 + .05 * Math.sin(v * 2 + t * .3);
        const at = [0, 1].map(k => (((t * .045 + k * .95) % 1.9) - .45) + .35 * v + wob);
        for (let x = 0; x < W; x++, i += 4) {
            let p = 0, q = 0;
            for (const a of at) { const e = x / W - a; if (e > .65 || e < -.65) continue; const f = .72 + .28 * Math.sin(e * 34 + v * 6 + t * .9); p += silkG(e + .04, wd) * f; q += silkG(e - .04, wd) * f; }
            const b = .085 + .05 * silkN(x, y);
            for (let k = 0; k < 3; k++) d[i + k] = c[k] * (b + p * .8) + l[k] * q * .35;
            d[i + 3] = 255;
        }
    }
    return im;
}
/** the colour: on the video the kind that's picked (as the steam), on a tile its own script's */
const silkRow = el => { const id = +(el.closest('[data-id]')?.dataset.id || el.closest('[data-hm-v]')?.dataset.hmV || el.closest('[data-hm-act^="last:"]')?.dataset.hmAct.slice(5) || 0); return id ? lib.find(r => r.id === id) : null; };
const silkOf = r => r && (r.script_path || r.auto) ? HEAT[heatKind(r)] || HEAT.classic : [255, 61, 242];
function silkPut(host, r, c, stage) {
    let cv = host.querySelector(':scope > canvas.silk');
    const last = [...host.children].filter(x => x.matches('img, video')).pop();
    if (!cv) { cv = document.createElement('canvas'); cv.className = 'silk'; }
    if (last ? last.nextElementSibling !== cv : !cv.isConnected) { if (last) last.after(cv); else host.prepend(cv); }
    const cell = stage ? Math.max(9, Math.ceil(r.w / 150)) : Math.max(5, Math.ceil(r.w / 64)), W = Math.max(2, Math.ceil(r.w / cell)), H = Math.max(2, Math.ceil(r.h / cell));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const css = `left:${r.l}px;top:${r.t}px;width:${W * cell}px;height:${H * cell}px;--cell:${cell}px;clip-path:inset(0 ${Math.max(0, W * cell - r.w)}px ${Math.max(0, H * cell - r.h)}px 0)`;
    if (cv._css !== css) cv.style.cssText = cv._css = css;
    return { cv, W, H, c, stage, ph: stage ? 0 : (silkRow(host)?.id || 0) % 4 * 11 };
}
/** what's covered and on the screen right now */
function silkScan() {
    clearTimeout(SILK.scanT); SILK.scanT = 0;
    const now = new Map(), put = (h, r, c, s) => { const o = silkPut(h, r, c, s); now.set(o.cv, o); };
    const es = esHost(), ew = es?.clientWidth, eh = es?.clientHeight;   // (1.200.0, TODO 305: the screens without a video, whatever censored mode does)
    if (ew && eh) { put(es, { l: 0, t: 0, w: ew, h: eh }, steamTint().map(x => x * 255), 'es'); es.querySelector(':scope > canvas.silk').classList.add('es-silk'); }
    if (silkIs()) {
        const v = video(), st = $('#stage'), r = czHas('player') && v && !v.classList.contains('hidden') && st?.clientWidth ? k4VideoRect() : null;
        if (r && getComputedStyle(v).filter !== 'none') put(st, r, steamTint().map(x => x * 255), true);
        const seen = e => { const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth ? b : null; };
        const hosts = czHas('pictures') ? [...document.querySelectorAll('.ltc')].filter(seen).flatMap(g => [...g.querySelectorAll('.thumb')]).concat([...document.querySelectorAll('.thumb, .hm-t, .hm-th')].filter(e => !e.closest('.ltc'))) : [];
        for (const h of hosts) { if (!h.querySelector(':scope > img, :scope > video')) continue; const b = seen(h); if (b) put(h, { l: 0, t: 0, w: h.clientWidth, h: h.clientHeight }, silkOf(silkRow(h)), false); }
    }
    if (silkIs() || es) SILK.scanT = setTimeout(silkScan, 400);
    for (const cv of SILK.on.keys()) if (!now.has(cv)) cv.remove();
    const fresh = [...now].filter(([cv, o]) => { const w = SILK.on.get(cv); return !w || w.W !== o.W || w.H !== o.H || w.c.join() !== o.c.join(); }).map(x => x[1]);
    SILK.on = now;
    if (fresh.length) silkDraw(fresh);
    if (now.size && !SILK.timer && !bdCalm.matches) silkNext();
}
function silkDraw(list) {
    const t0 = performance.now(), had = new Map();
    for (const o of list) {
        const k = [o.W, o.H, o.ph, o.c].join(); let im = had.get(k); if (!im) had.set(k, im = silkPic(o.W, o.H, o.c, SILK.t + o.ph));
        (o.cv._g ||= o.cv.getContext('2d', { alpha: false })).putImageData(im, 0, 0);
    }
    SILK.ms = performance.now() - t0;
}
function silkNext() { SILK.timer = setTimeout(() => requestAnimationFrame(silkTick), [...SILK.on.values()].some(o => o.stage !== 'es') ? 46 : 92); }   // (an empty screen alone: 10 pictures a second)
function silkTick(now) {
    SILK.timer = 0; if (!SILK.on.size || bdCalm.matches) { SILK.at = 0; return; }
    SILK.t += SILK.at ? Math.min(.2, (now - SILK.at) / 1000) : .05; SILK.at = now; SILK.n++;
    silkDraw([...SILK.on.values()].filter(o => o.stage || SILK.n % 2));
    silkNext();
}
/** scrolling brings new tiles: not only at the next look */
addEventListener('scroll', () => { if (silkIs() && !SILK.soon) SILK.soon = setTimeout(() => { SILK.soon = 0; silkScan(); }, 90); }, { capture: true, passive: true });
