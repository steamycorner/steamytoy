'use strict';
/* the script view under the video – the wave, its layers, zoom, dragging through it */
// Vibrators: what the toy really does along the script – the same steps as tick_script_vibe in engine.rs
// (line height or speed → curve → strength → smoothing per 10 ms, quiet in long holds, capped by the toy's maximum).
const FULL_VIBE_SPEED = 350;
/** pos_range / fill in engine.rs: the script's own lowest … highest point (5th … 95th percentile), stretched to 0 … 100. */
function posRange(pts) {
    if (pts._range) return pts._range;
    if (pts.length < 4) return (pts._range = [0, 100]);
    const v = pts.map(p => p[1]).sort((a, b) => a - b), q = f => v[Math.round((v.length - 1) * f)];
    return (pts._range = [q(.05), q(.95)]);
}
function fillPos(p, [lo, hi]) { return hi - lo < 10 || (lo <= 2 && hi >= 98) ? p : clamp((p - lo) / (hi - lo) * 100, 0, 100); }
/** top_speed in engine.rs: the speed of the script's fast moves (90th percentile) – full strength with speed_fit. */
function topSpeed(pts) {
    if (pts._top) return pts._top;
    const v = [];
    for (let i = 1; i < pts.length; i++) { const dt = pts[i][0] - pts[i - 1][0], d = Math.abs(pts[i][1] - pts[i - 1][1]); if (dt > 0 && dt <= 4000 && d >= 3) v.push(d / Math.max(1, dt) * 1000); }
    if (!v.length) return (pts._top = FULL_VIBE_SPEED);
    v.sort((a, b) => a - b);
    return (pts._top = Math.max(60, v[Math.round((v.length - 1) * .9)]));
}
function scriptHolds(pts) {
    // a hold = consecutive points within ±3 of where the stretch started, lasting at least 1 s (Funscript::from_actions)
    if (pts._holds) return pts._holds;
    const holds = [];
    let i = 0;
    while (i < pts.length) {
        const [t0, p0] = pts[i];
        let j = i;
        while (j + 1 < pts.length && Math.abs(pts[j + 1][1] - p0) <= 3) j++;
        if (pts[j][0] - t0 >= 1000) holds.push([t0, pts[j][0]]);
        i = j > i ? j : i + 1;
    }
    return (pts._holds = holds);
}
/** Contrast (1.3.0) – the same S-curve as `contrast` in engine.rs: around 40 %, low lower, high higher, timing as is */
function contrastOf(x, c) {
    c = clamp(c, 0, 1); if (c <= 0) return x;
    const p = .4, g = 1 + 3 * c; x = clamp(x, 0, 1);
    return x < p ? p * Math.pow(x / p, g) : 1 - (1 - p) * Math.pow((1 - x) / (1 - p), g);
}
/** 1.66.0 Contrast split – `contrast_split` in engine.rs: Lows works below 40 %, Peaks above */
const contrastSplit = (x, lo, hi) => { x = clamp(x, 0, 1); const low = x < .4, c = low ? lo : hi;   // (1.210.0, TODO 328: below 0 the other way round)
    return c >= 0 ? contrastOf(x, c) : low ? .4 * Math.pow(x / .4, 1 / (1 + 3 * Math.min(1, -c))) : .4 + (x - .4) * (1 + Math.max(-1, c)); };
const withOld = (v, c) => c > 0 ? Math.max(v || 0, c) : v || 0, feelLows = p => withOld(p.lows, p.contrast), feelPeaks = p => withOld(p.peaks, p.contrast);
/** 1.63.1 Bump width – the same as `find_bumps` / `bump_low` in engine.rs: real bumps only (a dip or top counts when the line moves
 *  15 away from it), so Pro's dents don't make new bumps. In a bump's cut-off tail the height of the next dip, else null */
let bumpMemo = { pts: null, out: null };
function findBumps(a) {
    if (bumpMemo.pts === a) return bumpMemo.out;
    const D = 15, piv = [], out = [];
    let rising = false, lo = 0, hi = 0;
    for (let k = 1; k < a.length; k++) {
        if (!rising) { if (a[k][1] <= a[lo][1]) lo = k; else if (a[k][1] >= a[lo][1] + D) { piv.push(lo); rising = true; hi = k; } }
        else if (a[k][1] > a[hi][1]) hi = k;
        else if (a[k][1] <= a[hi][1] - D) { piv.push(hi); rising = false; lo = k; }
    }
    if (rising && a.length >= 3) piv.push(hi);
    for (let j = 0; j + 1 < piv.length; j += 2) {
        const s = piv[j], h = piv[j + 1], n = piv[j + 2], top = a[h][1];
        let tk = h; for (let k = s; k <= h; k++) if (a[k][1] >= top - 5) { tk = k; break; }
        let end, low;
        if (n != null) { let e = n; while (e > h + 1 && a[e - 1][1] <= a[n][1] + 2) e--; end = a[e][0]; low = a[n][1]; }
        else { let e = a.length - 1; low = a[e][1]; while (e > h + 1 && a[e - 1][1] <= low + 2) e--; end = a[e][0]; }
        out.push([a[s][0], a[tk][0], end, low]);
    }
    bumpMemo = { pts: a, out };
    return out;
}
/** 1.121.0 – the same as `bump_high` in engine.rs (feedback 005 point 19: "you can increase the width and if they touch then they merge"):
 *  since 1.149.1 each bump's top and fall are stretched up to 500 ms × w longer, its shape kept; the stretched line's height, else null */
function bumpHigh(a, t, w) {
    if (!(w > 0)) return null;
    const bs = findBumps(a), hold = 500 * Math.min(1, w);
    const at = x => { let k = 0, h = a.length; while (k < h) { const m = (k + h) >> 1; if (a[m][0] <= x) k = m + 1; else h = m; } const i = Math.max(0, k - 1), j = Math.min(a.length - 1, i + 1); return j === i || a[j][0] === a[i][0] ? a[i][1] : a[i][1] + (a[j][1] - a[i][1]) * (x - a[i][0]) / (a[j][0] - a[i][0]); };
    let k = 0, hi2 = bs.length; while (k < hi2) { const m = (k + hi2) >> 1; if (bs[m][0] <= t) k = m + 1; else hi2 = m; }
    // 1.149.1 (the user: "Bump width just adds a big straight block"): the top and the fall are stretched in time, never held flat
    let best = null;
    for (const j of [k - 1, k - 2]) {
        const b = bs[j]; if (!b) continue;
        const len = Math.max(0, b[2] - b[1]), long = len + hold;
        if (t < b[1] || t >= b[1] + long) continue;
        const v = at(b[1] + (t - b[1]) * (long > 0 ? len / long : 0));
        best = best == null ? v : Math.max(best, v);
    }
    return best;
}
/** 1.211.0 – the same as `bump_low` in engine.rs: below the middle a hit is over sooner, its top stays; the most the line may be, else null */
function bumpLow(a, t, w) {
    if (!(w < 0)) return null;
    const bs = findBumps(a); let k = 0, h = bs.length; while (k < h) { const m = (k + h) >> 1; if (bs[m][0] <= t) k = m + 1; else h = m; }
    const b = bs[k - 1]; if (!b || t < b[1]) return null;
    const len = Math.max(0, b[2] - b[1]), short = Math.min(len, Math.max(60, len * (1 - .75 * Math.min(1, -w)))); if (t >= b[1] + short) return b[3];
    const x = b[1] + (t - b[1]) * len / short; let i = 0, j = a.length; while (i < j) { const m = (i + j) >> 1; if (a[m][0] <= x) i = m + 1; else j = m; }
    const p = a[Math.max(0, i - 1)], q = a[Math.min(a.length - 1, i)]; return q[0] === p[0] ? p[1] : p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]);
}
/** 1.3.2 – the same half time as engine.rs half_time: hits closer than 0.85 / max_rate s after the last kept one are
 *  taken out (flat at the lower dip), a clearly stronger one takes its place; every kept hit stays where it was */
const THIN_MORE = 8;
let thinMemo = { pts: null, rate: 0, out: null };
function thinForRate(a, rate) {
    if (!(rate > 0) || a.length < 5) return a;
    if (thinMemo.pts === a && thinMemo.rate === rate) return thinMemo.out;
    const minGap = 850 / rate, peaks = [];
    for (let i = 1; i < a.length - 1; i++) if (a[i][1] > a[i - 1][1] && a[i][1] >= a[i + 1][1] && a[i][1] >= 15) peaks.push(i);
    let out = a;
    if (peaks.length >= 3) {
        out = a.map(x => [x[0], x[1]]);
        const low = (f, t) => { let m = f; for (let i = f; i <= t; i++) if (a[i][1] < a[m][1]) m = i; return m; };
        const hits = [], kept = [];   // a hit: [its time, how high, the dip before, the dip after]
        peaks.forEach((pk, k) => {
            const before = low(k === 0 ? 0 : peaks[k - 1], pk), after = low(pk, k + 1 < peaks.length ? peaks[k + 1] : a.length - 1);
            if (a[pk][1] - Math.max(a[before][1], a[after][1]) >= 12) hits.push([a[pk][0], a[pk][1], before, after]);
        });
        hits.forEach((h, k) => {   // (1.216.0: of two that are too close the stronger one stays; between it and the one before there may be room for one again)
            const l = kept.length ? hits[kept[kept.length - 1]] : null; if (!l || h[0] - l[0] >= minGap) { kept.push(k); return; }
            if (h[1] < l[1] + THIN_MORE) return;
            kept.pop(); const from = kept.length ? kept[kept.length - 1] : -1; let best = -1;
            for (let i = from + 1; i < k; i++) if ((from < 0 || hits[i][0] - hits[from][0] >= minGap) && h[0] - hits[i][0] >= minGap && (best < 0 || hits[i][1] > hits[best][1])) best = i;
            if (best >= 0) kept.push(best); kept.push(k);
        });
        const stay = new Set(kept); hits.forEach(([, , b, z], k) => { if (!stay.has(k)) { const fl = Math.min(a[b][1], a[z][1]); for (let i = b + 1; i < z; i++) out[i][1] = fl; } });
    }
    thinMemo = { pts: a, rate, out };
    return out;
}
/** (1.151.2, "Play every dot") Hero's line as a vibrator gets it, the same as engine.rs hero_dots: dots nearer than 170 ms are on for half
 *  the way to the next one, then off; nearer than 98 ms every second one goes */
let dotsMemo = { pts: null, out: null };
function heroDots(pts) {
    if (dotsMemo.pts === pts) return dotsMemo.out;
    const a = thinForRate(pts, 850 / 98), tops = [], near = [];
    for (let i = 1; i < a.length; i++) if (a[i][1] > a[i - 1][1] && a[i][1] >= 15 && (i + 1 >= a.length || a[i + 1][1] <= a[i][1])) tops.push(a[i]);
    for (let i = 1; i < tops.length; i++) if (tops[i][0] - tops[i - 1][0] < 170) near.push([tops[i - 1][0], tops[i][0], tops[i - 1][1]]);
    let out = a, k = 0;
    if (near.length) {
        out = [];
        for (const x of a) {
            while (k < near.length && near[k][1] <= x[0]) k++;
            const n = near[k];
            if (!n || x[0] < n[0]) out.push(x);
            else if (x[0] === n[0]) { const off = n[0] + (n[1] - n[0]) / 2; out.push(x, [off, n[2]], [off + 1, 0], [n[1] - 1, 0]); }
        }
    }
    dotsMemo = { pts, out };
    return out;
}
/** own (1.8.0): these settings instead of the ones that play, without the toy's own limits – for a version that's saved */
function vibeLevels(pts, from, to, step, own) {
    if (!own && toyKind() === 'vibrate' && engineParams()?.every_hit) pts = heroDots(pts);
    else if (!own && toyKind() === 'vibrate' && (tset().max_rate || 0) > 0) pts = thinForRate(pts, tset().max_rate);   // (1.3.2)
    // exactly what the engine gets (0.28.20): a funscript played as made has Strength, Curve, Smoothing, Quiet below …
    // off – the view drew it with the feel settings (60 % Strength → hits at 60 %, while the toy played 100 %)
    const p = own || engineParams() || {}, t = own ? {} : tset();
    const last = pts.length ? pts[pts.length - 1][0] : 0, first = pts.length ? pts[0][0] : 0;
    const holds = scriptHolds(pts), holdMin = Math.max(0.5, p.hold_secs ?? 3) * 1000;
    const exp = p.curve === 'soft' ? 1.6 : p.curve === 'punchy' ? 0.55 : 1;
    const a = Math.max(0.02, Math.pow(1 - clamp(p.smoothing ?? .25, 0, .97), 1.5));
    const cap = t.max_vibe ?? 1, strength = p.strength ?? .8;
    let k = 0;
    const seg = tt => { while (k + 1 < pts.length && pts[k + 1][0] <= tt) k++; while (k > 0 && pts[k][0] > tt) k--; return k; };
    const out = [];
    let sm = 0, hk = 0, hkT = 0, hkLast = -Infinity;
    const fullHits = p.full_hits !== false && p.follow !== 'speed', hitFall = p.hit_style === 'smooth' ? HIT_FALL : HIT_FALL_PUNCHY;
    // warm up the smoothing for 3 s before the visible part, so the picture doesn't start at 0.
    // The 10 ms steps sit on the video's own clock (not on the moving view): narrow parts land on the same
    // samples every frame and keep their height while the timeline moves – no flicker.
    const st = Math.max(1, step | 0) * 10, end = Math.ceil(to / st) * st;
    for (let tt = Math.floor((from - 3000) / 10) * 10; tt <= end; tt += 10) {
        let raw = 0, moving = false, bLow = null, bCut = null;
        if (tt >= first && tt <= last && !(p.skip_holds !== false && holds.some(h => tt >= h[0] && tt < h[1] && h[1] - h[0] >= holdMin))) {
            const i = seg(tt), [t0, p0] = pts[i], [t1, p1] = pts[Math.min(i + 1, pts.length - 1)];
            const dt = Math.max(1, t1 - t0), full = p.speed_fit !== false ? topSpeed(pts) : FULL_VIBE_SPEED;
            const speed = dt > 4000 || i + 1 >= pts.length ? 0 : Math.min(1, Math.abs(p1 - p0) / dt * 1000 / full);
            let pos = i + 1 < pts.length ? p0 + (p1 - p0) * ((tt - t0) / Math.max(1, t1 - t0)) : p0;
            if (p.fill_range) pos = fillPos(pos, posRange(pts));
            const line = p.invert ? 1 - pos / 100 : pos / 100;
            raw = p.follow === 'speed' ? speed : p.follow === 'both' ? Math.max(line, speed) : line;
            moving = true;
            if ((p.follow || 'line') === 'line' && !p.invert && i + 1 < pts.length && tt < last) { const b = bumpHigh(pts, tt, p.bump_width || 0); if (b != null) bLow = (p.fill_range ? fillPos(b, posRange(pts)) : b) / 100; const c = bumpLow(pts, tt, p.bump_width || 0); if (c != null) bCut = (p.fill_range ? fillPos(c, posRange(pts)) : c) / 100; }
        }
        if (fullHits) {   // hit_hold in engine.rs: a peak stays HIT_KEEP ms, then falls
            if (tt < hkLast || tt - hkLast > 300) { hk = raw; hkT = tt; }
            if (raw >= hk) { hk = raw; hkT = tt; } else if (tt - hkT > HIT_KEEP) hk = Math.max(raw, hk - hitFall * Math.max(0, tt - Math.max(hkLast, hkT + HIT_KEEP)));
            hkLast = tt; raw = hk;
        }
        if (bLow != null) raw = Math.max(raw, bLow);   // (1.121.0 Bump width: held up to the bump's top, after the kept hit as in engine.rs)
        if (bCut != null) raw = Math.min(raw, bCut);   // (1.211.0: shorter)
        if ((p.quiet_below || 0) > 0 && raw < Math.min(.5, p.quiet_below)) raw = 0; else if (p.quiet_below < 0) raw = Math.min(raw, 1 + Math.max(-.5, p.quiet_below));   // quiet_cut in engine.rs
        let tgt = contrastSplit(Math.pow(raw, exp), feelLows(p), feelPeaks(p)) * strength;
        if ((p.pulse || 0) > 0 && tgt > .55) tgt *= 1 - Math.min(1, p.pulse) * .45 * (.5 + .5 * Math.sin(tt / 1000 * Math.PI * 2 * 4));
        if (moving && (p.base_level || 0) > 0) tgt = Math.max(tgt, Math.min(.3, p.base_level));
        sm += (tgt - sm) * (p.follow === 'speed' && tgt > sm ? Math.min(1, a * 6) : a);   // speed: rise at once, fade smoothly
        if (tt > from - st && Math.round(tt / 10) % (st / 10) === 0) out.push([tt, Math.max(0, Math.min(cap, sm))]);
    }
    return out;
}
const HIT_KEEP = 150, HIT_FALL = .005, HIT_FALL_PUNCHY = .01;   // HIT_KEEP_MS, HIT_FALL_PER_MS (Smooth), HIT_FALL_PUNCHY in engine.rs
// same curves as shape_ease in engine.rs
function shapeEase(shape, up, f) {
    if (shape === 'round') return (1 - Math.cos(Math.PI * f)) / 2;
    if (shape === 'peak') return up ? f * f : 1 - (1 - f) * (1 - f);
    return f;
}
/** The video repeats: the script drawn as a ring – the round before and the next round beside this one, so its end runs
 *  into its start, as the engine plays it (0.28.23, user: "it is still not a clean loop … look where it starts and
 *  where it ends"). A script longer than the video (or no repeat) stays as it is.
 *  1.216.3 (the user: "very laggy when i started playing a fix script", 62 min, 107,000 points): the ring is kept until the script, the length or the
 *  rounds change. Made new for every picture, all that's remembered per script (its holds, top speed, thinned line) was worked out again too: 167 ms a picture */
const ringMemo = new WeakMap();
function ringPoints(pts, from, to) {
    const v = video(), L = v.loop && isFinite(v.duration) ? v.duration * 1000 : 0;
    if (L < 1000 || !pts.length || pts[0][0] < 0 || pts[0][0] >= L || pts[pts.length - 1][0] > L + 500) return pts;
    const k0 = Math.floor((from - 3000) / L) - 1, k1 = Math.floor((to + L) / L), src = pts, m = ringMemo.get(src);
    if (m && m.L === L && m.k0 === k0 && m.k1 === k1 && m.n === src.length) return m.out;
    if (pts[pts.length - 1][0] > L) pts = pts.filter(x => x[0] <= L);   // (as ring_of in engine.rs)
    const out = [];
    for (let k = k0; k <= k1; k++) for (const [t, p] of pts) out.push([t + k * L, p]);
    ringMemo.set(src, { L, k0, k1, n: src.length, out });
    return out;
}
/** steamygen's waveform: on / off (remembered) and the sound of the open video (read once, kept like for a steamyscript) */
let svWave = (() => { try { return localStorage.getItem('st-sv-wave') === '1'; } catch (_) { return false; } })();
let svWaveData = { key: null, low: null, full: null, busy: false };
function svWaveBtn() { const b = $('#sv-wave'); if (b) { b.classList.toggle('on', svWave); } }
async function svWaveLoad() {
    const c = cur; if (!c?.info?.key || !c.info.video_path || svWaveData.busy || (svWaveData.key === c.info.key && svWaveData.full)) return;
    svWaveData = { key: c.info.key, low: null, full: null, busy: true };
    const params = { ...(c.auto || AUTO_DEFAULTS), shape: 'rhythm', toy: c.auto?.toy || toyKind() || 'vibrate' };
    try {
        let r;
        try { r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params }); }
        catch (e) {
            if (String(e) !== 'need-audio') throw e;
            const env = await decodeEnvelope(c.info.video_path, () => {});
            if (cur !== c) return;   // (bug hunt F52)
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params });
        }
        if (svWaveData.key === c.info.key) { svWaveData.low = r?.wave_low || null; svWaveData.full = r?.wave_full || null; }
    } catch (_) {}
    svWaveData.busy = false;
    if (svWave && cur?.info?.key && cur.info.key !== c.info.key) svWaveLoad();   // another video was opened meanwhile
}
// ---- 1.3.22 – the script view's layers (user: "Let's also be able to toggle all the things in the wave viewer. And change
// transparency of them and the background"): each one on / off and how strong, the background's strength, and the
// script view over the picture (then the background's strength shows the video through)
const SV_LAYERS = [['area', 'The vibration'], ['line', 'The script line'], ['sound', 'The sound'], ['guides', 'Help lines: full strength, where it rests, start and end']];
const SV_DEF = () => ({ ...Object.fromEntries(SV_LAYERS.map(([k]) => [k, { on: true, a: 1 }])), bg: 1, over: false });
let svL = (() => { try { const s = JSON.parse(localStorage.getItem('st-sv-layers') || 'null'); const d = SV_DEF(); return s ? { ...d, ...s, ...Object.fromEntries(SV_LAYERS.map(([k]) => [k, { ...d[k], ...(s[k] || {}) }])) } : d; } catch (_) { return SV_DEF(); } })();
function svLSave() { try { localStorage.setItem('st-sv-layers', JSON.stringify(svL)); } catch (_) {} svLApply(); drawScriptView(); }
function svLApply() {
    const el = $('#scriptview'); if (!el) return;
    el.style.background = `rgba(5,4,7,${svL.bg})`;
    const st = $('#stage'), ctl = $('#player .controls');
    if (svL.over && st && el.parentNode !== st) { st.appendChild(el); el.classList.add('sv-over'); }
    if (!svL.over && el.classList.contains('sv-over') && ctl) { ctl.parentNode.insertBefore(el, ctl); el.classList.remove('sv-over'); }
}
function svLMenu(m = $('#sv-menu'), withShow = false) {
    if (!m) return;
    const row = (k, label) => { const L = k === 'sound' ? { on: svWave, a: svL.sound.a } : svL[k]; return `<div class="svm-r${L.on ? '' : ' off'}" data-k="${k}"><i class="sw${L.on ? ' on' : ''}"></i><span>${esc(label)}</span><input type="range" min="10" max="100" value="${Math.round(L.a * 100)}"><em>${Math.round(L.a * 100)} %</em></div>`; };
    m.innerHTML = `<div class="svm-h"><span>Script view</span><button class="svm-reset">Back to the default</button></div>${withShow ? pbSw('show', 'Show the script', revealOn()) + '<i class="svm-sep"></i>' : ''}${SV_LAYERS.map(([k, l]) => row(k, k === 'area' && toyKind() !== 'vibrate' ? 'What the toy does (its line)' : l)).join('')}
        <i class="svm-sep"></i><div class="svm-r" data-k="bg"><i></i><span>Background</span><input type="range" min="0" max="100" value="${Math.round(svL.bg * 100)}"><em>${Math.round(svL.bg * 100)} %</em></div>
        <div class="svm-r${svL.over ? '' : ' off'}" data-k="over"><i class="sw${svL.over ? ' on' : ''}"></i><span>Over the picture</span><span></span><span></span></div>`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => { if (k === 'show') { setReveal(!revealOn(), true); svLMenu(m, withShow); return; } if (k === 'over') svL.over = !svL.over; else if (k === 'sound') $('#sv-wave')?.click(); else svL[k].on = !svL[k].on; svLSave(); svLMenu(m, withShow); };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'bg') svL.bg = v; else svL[k].a = v; r.querySelector('em').textContent = rg.value + ' %'; svLSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { const o = svL.over; svL = SV_DEF(); svL.over = o; svLSave(); svLMenu(m, withShow); };
    if (m.id === 'pb-menu') pbMenuPlace();
}
/** (1.178.0, the user: "why do the waves of a beatscript for a stroker look exactly the same like for a vibrator?") the picture goes by what the
 *  script is made for, not by the toy that's connected: a vibrator's = the filled waves (how strong), a stroker's = its strokes, a line. Only a
 *  handmade one shows what your toy makes of it, as before */
const svKind = () => { const p = npPlays(); return !p || p.q === 'fun' ? toyKind() : p.kind; };
/** with the next picture, however many ask for it (1.187.0, TODO 231: right away the browser had to lay out the half-made page for it) */
let svAsk = 0;
function svSoon() { if (!svAsk) svAsk = requestAnimationFrame(() => { svAsk = 0; drawScriptView(); }); }
function drawScriptView() {
    const c = $('#sview');
    if (!c.offsetParent) return;
    const dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    if (!cur?.script) return;
    // (1.2.0: without the toy timing – with −150 ms everything was drawn 150 ms ahead of the picture: the line, the
    // dots; user: "Is the wave line displaced because of the -150ms sex toy setting?")
    const now = video().currentTime * 1000 - (cur.settings?.offset_ms || 0);
    const wh = h, topH = svL.guides.on && wh > 44 * dpr ? 7 * dpr : 0;
    const from = now - svSpan * .3, to = now + svSpan * .7, X = t => (t - from) / (to - from) * w, Y = p => wh - 4 * dpr - p / 100 * (wh - 8 * dpr - topH);
    // 100 % is a dotted line, half is a thin one, 0 is the floor
    const level = (pc, col, dots) => { const y = Math.round(Y(pc)) + .5; g.save(); if (dots) g.setLineDash([2 * dpr, 5 * dpr]); g.strokeStyle = col; g.lineWidth = dpr; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore(); };
    if (svL.guides.on) { g.globalAlpha = svL.guides.a; level(100, 'rgba(255,255,255,.55)', true); if (wh > 60 * dpr) level(50, 'rgba(255,255,255,.1)'); g.globalAlpha = 1; }
    // (1.121.0, feedback 005 point 18, the user: "If I create a beatscript and the script already has another script or a funscript, then it
    // should not show the other script wave in this window while it is generating something else"): while a script is made, no line
    if (typeof auFlow !== 'undefined' && auFlow) return;
    const pts = ringPoints(cur.script.points, from, to);
    // the sound behind the script (1.0.0, user: "an option to also have the waveform visible in steamygen – but it needs
    // to look good"): the bass (violet) and everything (soft pink), mirrored around the middle, under the script – on
    // repeat it goes round with the video
    if (svWave && svWaveData.key === cur.info?.key && svWaveData.full?.length) {
        g.globalAlpha = svL.sound.a;
        const vv = video(), L = vv.loop && isFinite(vv.duration) && vv.duration >= 1 ? vv.duration * 1000 : 0;
        const mid = Y(50), half = (Y(0) - Y(100)) / 2 * .92 * (svL.sound.h ?? 1), step = Math.max(1, Math.round(dpr));
        for (const [arr, col, k] of [[svWaveData.full, `rgba(${accRgb()},.11)`, 'all'], [svWaveData.low, 'rgba(123,44,255,.30)', 'bass']]) {
            if (!arr?.length || svL.sound[k] === false) continue;
            g.fillStyle = col;
            for (let x = 0; x < w; x += step) {
                let ta = from + x / w * (to - from); const span = Math.max(1, Math.floor((to - from) / w * step / 20));
                if (L) ta = ((ta % L) + L) % L; else if (ta < 0) continue;
                const a = Math.floor(ta / 20); let m = 0;
                for (let i = a; i < a + span; i++) { const k = L ? i % arr.length : i; if (k >= arr.length) break; if (arr[k] > m) m = arr[k]; }
                if (m) { const hh = m / 255 * half; g.fillRect(x, mid - hh, step, Math.max(1, hh * 2)); }
            }
        }
        g.globalAlpha = 1;
    }
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m][0] < from) lo = m + 1; else hi = m; }
    // a vibrator: its real vibration as a pink area under the line (Curve, Strength, Smoothing … all show here)
    const sk = svKind(), still = toyKind() === 'stroke';   // (still: a vibrator's script on a stroker, it doesn't move)
    if (sk === 'vibrate') {
        const lv = vibeLevels(pts, from, to, Math.max(2, Math.round(svSpan / 5000)));
        if (lv.length && svL.area.on) {
            g.globalAlpha = svL.area.a;
            g.beginPath(); g.moveTo(X(lv[0][0]), wh);
            lv.forEach(([tt, l]) => g.lineTo(X(tt), Y(l * 100)));
            g.lineTo(X(lv[lv.length - 1][0]), wh); g.closePath();
            // "The line": pink fading to violet · "The speed": cyan fading to blue – you see at a glance which one plays
            const spd = cur.settings?.follow === 'speed', both = cur.settings?.follow === 'both';
            const grad = g.createLinearGradient(0, 0, 0, wh);
            if (both) { grad.addColorStop(0, 'rgba(181,140,255,.6)'); grad.addColorStop(1, 'rgba(57,243,255,.2)'); }
            else if (spd) { grad.addColorStop(0, 'rgba(57,243,255,.55)'); grad.addColorStop(1, 'rgba(40,90,255,.25)'); }
            else { grad.addColorStop(0, `rgba(${accRgb()},.62)`); grad.addColorStop(1, `rgba(${accRgb(1)},.28)`); }   // 1.40.0 the accent
            g.fillStyle = grad; g.fill();
            // the outline only where it vibrates (no flat line along the bottom)
            g.beginPath(); let pen = false;
            lv.forEach(([tt, l]) => { if (l < .005) { pen = false; return; } pen ? g.lineTo(X(tt), Y(l * 100)) : g.moveTo(X(tt), Y(l * 100)); pen = true; });
            g.strokeStyle = both ? '#b58cff' : spd ? '#39f3ff' : `rgb(${accRgb()})`; g.lineWidth = 1.8 * dpr; g.stroke();
            g.globalAlpha = 1;
        }
        // 100 % and the most it really plays here (Strength × the toy's max vibration) – the area can't go higher, and a
        // script hit at 100 % looked like 60 % without saying why (0.28.17)
        if (svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const ep = engineParams() || {}, real = Math.min(tset().max_vibe ?? 1, ep.strength ?? .8);
            g.font = `${9.5 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
            if (real < .995 && !still) {
                const y = Math.round(Y(real * 100)) + .5, st = ep.strength ?? .8, mx = tset().max_vibe ?? 1;
                g.save(); g.setLineDash([2 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
                const say = `your max ${Math.round(real * 100)} % · ${st <= mx ? 'set by Strength' : 'the toy’s limit'}`, ty = Math.max(12 * dpr, y - 5 * dpr); svPlate(g, say, w - 8 * dpr, ty, dpr);
                g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(say, w - 8 * dpr, ty);
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
        // (1.4.4) the funscript's bookmarks – a thin amber line with its name
        const bms = cur.script?.bookmarks;
        if (bms?.length) {
            g.font = `600 ${9.5 * dpr}px Segoe UI, sans-serif`;
            for (const [nm, s] of bms) { const x = Math.round(X(s * 1000)) + .5; if (x < 0 || x > w) continue;
                g.strokeStyle = 'rgba(255,181,71,.7)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(x, topH); g.lineTo(x, wh); g.stroke();
                g.fillStyle = 'rgba(255,181,71,.95)'; g.fillText('⚑ ' + (nm || 'bookmark'), x + 4 * dpr, topH + 11 * dpr); }
        }
        // Quiet below: a dashed line where the toy switches off
        const qb = engineParams()?.quiet_below || 0;
        if (qb && svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const y = Math.round(Y(qb > 0 ? qb * 100 : 100 + qb * 100)) + .5;
            g.save(); g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1 * dpr;
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
            g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `${10 * dpr}px Inter, Segoe UI, sans-serif`;
            g.fillText(qb > 0 ? `quiet below ${Math.round(qb * 100)} %` : `cut above ${Math.round(100 + qb * 100)} %`, 6 * dpr, y + (qb > 0 ? -4 : 12) * dpr);
            g.globalAlpha = 1;
        }
    }
    // with a stroker and Stroke shape round / peak, longer strokes are drawn on the same curve the toy follows
    const own = sk === 'stroke' && npPlays()?.q !== 'fun';   // a stroker's script from steamytoy: strong, in its colour, a dot at every turn
    const shape = still ? (engineParams()?.stroke_shape || 'straight') : 'straight';
    g.strokeStyle = own ? `rgb(${accRgb()})` : '#b4b2bd'; g.lineWidth = (own ? 2.4 : 1.5) * dpr; g.lineJoin = 'round'; g.beginPath();
    const first = Math.max(0, lo - 1);
    for (let i = first; i < pts.length && pts[i][0] <= to + 1000; i++) {
        const x = X(pts[i][0]), y = Y(pts[i][1]);
        if (i === first) { g.moveTo(x, y); continue; }
        const [t0, p0] = pts[i - 1], [t1, p1] = pts[i];
        if (shape !== 'straight' && t1 - t0 >= 400 && Math.abs(p1 - p0) >= 5) {
            for (let k = 1; k < 16; k++) { const f = k / 16; g.lineTo(X(t0 + (t1 - t0) * f), Y(p0 + (p1 - p0) * shapeEase(shape, p1 > p0, f))); }
        }
        g.lineTo(x, y);
    }
    // 1.66.23 (the user, testing the stroker: "cant see the wave" – their "The script line" was off, fine on a vibrator where the
    // area shows): a stroker has no area, its line IS what the toy does – so it shows whenever the area would
    const lineOn = svL.line.on || (sk !== 'vibrate' && svL.area.on);
    if (lineOn) { g.globalAlpha = own ? 1 : svL.line.a; g.stroke();
        if (own && wh > 34 * dpr) { g.fillStyle = '#fff'; let lx = -99; for (let i = lo; i < pts.length && pts[i][0] <= to; i++) { const x = X(pts[i][0]); if (x - lx < 9 * dpr) continue; lx = x; g.beginPath(); g.arc(x, Y(pts[i][1]), 2.4 * dpr, 0, 7); g.fill(); } }
        g.globalAlpha = 1; }
    // 1.66.1 (the user: "I think it needs to be visible what the toy is at", Fable-style pick B "needs to be a bit more visible tho"):
    // a vibrator's "too weak to feel" band at the bottom (Settings → Toys, per toy) – what's inside it is on, but feels like off
    svFloorLbl = null;
    // 1.66.2 (the user: "i can actually feel 15%? … i still feel something at 3%", then "Only true off"): only what really goes out as
    // off – a vibrator gets its level in 20 steps (VIBE_STEPS in engine.rs), so under half a step it's 0; no guess about feeling
    const floor = sk !== 'stroke' && !still ? .025 : 0;
    if (floor > 0 && wh > 30 * dpr) {
        const yf = Math.round(Y(floor * 100)) + .5, nm = toyName(), who = nm ? (S.toys[nm]?.nickname || nm.replace(/^(Lovense|We-Vibe|Kiiroo|Satisfyer|Svakom|Magic Motion)\s+/i, '')) : 'your toy';
        g.save();
        g.fillStyle = 'rgba(8,6,12,.62)'; g.fillRect(0, yf, w, wh - yf);                 // what's in it goes dim
        g.fillStyle = 'rgba(255,255,255,.11)'; g.fillRect(0, yf, w, wh - yf);
        g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1 * dpr; g.beginPath();   // fine stripes, so it reads as "no-go" at a glance
        for (let x = -(wh - yf); x < w; x += 9 * dpr) { g.moveTo(x, wh); g.lineTo(x + (wh - yf), yf); }
        g.save(); g.rect(0, yf, w, wh - yf); g.clip(); g.stroke(); g.restore();
        g.setLineDash([5 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.4 * dpr;
        g.beginPath(); g.moveTo(0, yf); g.lineTo(w, yf); g.stroke(); g.setLineDash([]);
        svFloorLbl = [yf, `${who} is off below 2.5 %`];
        g.restore();
    }
    if (typeof olnGhost === 'function') olnGhost(g, X, Y, from, to, dpr);   // (1.214.1: the other toy's script)
    if (typeof fxGhost === 'function') fxGhost(g, X, Y, from, to, dpr);
    if (typeof pcGhost === 'function') pcGhost(g, X, Y, from, to, dpr);   // (1.137.0: the pinned line, dashed)   // (1.45.0 Fix: the other version, thin)
    // "100 %" stands on its line, with its own ground, so no wave covers it
    if (svL.guides.on && wh > 34 * dpr) {
        g.save(); g.globalAlpha = svL.guides.a; g.font = `700 ${10 * dpr}px Inter, Segoe UI, sans-serif`; g.textAlign = 'right'; g.textBaseline = 'middle';
        const say = (pc, t, c) => { const y = clamp(Y(pc), 6.5 * dpr, wh), tw = g.measureText(t).width; g.fillStyle = 'rgba(5,4,7,.85)'; g.fillRect(w - tw - 10 * dpr, y - 6.5 * dpr, tw + 10 * dpr, 13 * dpr); g.fillStyle = c; g.fillText(t, w - 5 * dpr, y + .5 * dpr); };
        say(100, '100 %', '#fff'); if (wh > 96 * dpr) say(50, '50', 'rgba(255,255,255,.55)');
        g.restore();
    }
    // where the video starts and ends (0.29.1, user: "it's not clear where a video actually starts, i tried to drag it
    // to the left"): outside this round it's dimmed – on repeat the rounds before / after (the script goes on there),
    // else the time before the start and after the end – and the start has a line with "▶ start" (on repeat "↺ start")
    {
        const v = video(), D = isFinite(v.duration) ? v.duration * 1000 : 0;
        if (D > 0 && svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const loop = v.loop && D >= 1000, k = loop ? Math.floor(Math.max(0, now) / D) : 0, a = k * D, e = a + D;
            g.fillStyle = 'rgba(5,4,7,.62)';
            if (X(a) > 0) g.fillRect(0, 0, X(a), h);
            if (X(e) < w) g.fillRect(X(e), 0, w - X(e), h);
            g.font = `600 ${10 * dpr}px Inter, Segoe UI, sans-serif`;
            for (const [t, label] of [[a, loop ? '↺ start' : '▶ start'], [e, loop ? '↺ start' : '■ end']]) {
                const x = Math.round(X(t)) + .5; if (x < -40 * dpr || x > w + 40 * dpr) continue;
                g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x - .5 * dpr, 0, 1.5 * dpr, h);
                g.textAlign = t === a ? 'left' : 'right'; const lx = x + (t === a ? 8 : -8) * dpr, ly = svFloorLbl ? Math.min(wh - 6 * dpr, svFloorLbl[0] - 5 * dpr) : wh - 6 * dpr;
                svPlate(g, label, lx, ly, dpr); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(label, lx, ly);
                if (t === a && svFloorLbl) svFloorLbl[2] = x + 20 * dpr + g.measureText(label).width;   // (1.76.3: the floor's label goes after it, not over it)
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
    }
    // (1.66.1) the too-weak band's label last, so nothing dims it: just above its line, at the left where the video is
    if (svFloorLbl && (wh - svFloorLbl[0] > 10 * dpr || svFloorLbl[0] > 40 * dpr)) {
        const [yf, t] = svFloorLbl, v = video(), x0 = Math.max(6 * dpr, isFinite(v.duration) ? X(0) + 6 * dpr : 0, svFloorLbl[2] || 0);
        g.font = `600 ${10 * dpr}px Inter, Segoe UI, sans-serif`; g.textBaseline = 'bottom';
        // (with Quiet below on, its own label is at the left: this one goes right, before the video's end)
        const tw = g.measureText(t).width, ty = yf - 3 * dpr, D = isFinite(v.duration) ? v.duration * 1000 : 0;
        const x = (engineParams()?.quiet_below || 0) > 0 ? Math.max(6 * dpr, Math.min(w, D ? X(D) : w) - tw - 10 * dpr) : Math.min(x0, w - tw - 10 * dpr);
        g.fillStyle = 'rgba(5,4,7,.85)'; g.fillRect(x - 4 * dpr, ty - 12 * dpr, tw + 8 * dpr, 13 * dpr);
        g.fillStyle = '#fff'; g.fillText(t, x, ty); g.textBaseline = 'alphabetic';
    }
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(Math.round(X(now)), 0, Math.max(1, dpr), h);
}
/** (1.170.0, TODO 212) a small dark plate behind words that stand on the script line, so nothing runs through them */
function svPlate(g, text, x, y, dpr) { const w = g.measureText(text).width; g.fillStyle = 'rgba(5,4,7,.85)'; g.fillRect((g.textAlign === 'right' ? x - w : x) - 4 * dpr, y - 10 * dpr, w + 8 * dpr, 13 * dpr); }
let svFloorLbl = null;
// Drag the script view sideways to move through the video – like pulling the line itself:
// drag left = further into the video. The view shows 10 s, so its full width = 10 s.
// While dragging, the video pauses (the toy rests) and plays on afterwards if it was playing.
// ---- 0.25.0: zoom (mouse wheel, − / +) and height (drag the top edge), both remembered
let svSpan = clamp(+localStorage.getItem('st-sview-span') || 10000, 3000, 60000);
let svMouse = null;   // where the mouse is on it
let svHover = false;   // is the mouse on the view?
function applyKeyHints() { $('.app')?.classList.toggle('show-keys', !!S?.playback?.show_keys); }
function svSetSpan(ms) {
    svSpan = clamp(Math.round(ms / 500) * 500, 3000, 60000);
    try { localStorage.setItem('st-sview-span', svSpan); } catch (_) {}
    const sp = $('#sv-span'); if (sp) sp.textContent = `shows ${svSpan / 1000} s`;   // (1.210.0, the user: "what does this 5.5 s text mean?")
    drawScriptView();
}
function svApplySize() {
    const h = clamp(+localStorage.getItem('st-sview-h') || 84, 40, 300);
    $('#scriptview').style.height = h + 'px';
    svSetSpan(svSpan);
}
function bindScriptZoom() {
    const el = $('#scriptview'), grip = $('#sv-grip');
    el.addEventListener('mouseenter', () => { svHover = true; drawScriptView(); });
    el.addEventListener('mouseleave', () => { svHover = false; svMouse = null; drawScriptView(); });
    el.addEventListener('mousemove', e => { const r = $('#sview').getBoundingClientRect(); svMouse = [e.clientX - r.left, e.clientY - r.top]; });
    el.addEventListener('wheel', e => { e.preventDefault(); svSetSpan(svSpan * (e.deltaY > 0 ? 1.2 : 1 / 1.2)); }, { passive: false });
    $('#sv-zin').onclick = e => { e.stopPropagation(); svSetSpan(svSpan / 1.5); };
    // (1.3.22) the layers menu
    $('#sv-layers-b').onclick = e => { e.stopPropagation(); const m = $('#sv-menu'); const open = m.classList.contains('hidden'); m.classList.toggle('hidden', !open); if (open) svLMenu(); };
    $('#sv-layers-b').addEventListener('pointerdown', e => e.stopPropagation());
    $('#sv-menu').addEventListener('pointerdown', e => e.stopPropagation());
    $('#sv-menu').addEventListener('wheel', e => e.stopPropagation());
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#sv-menu, #sv-layers-b')) $('#sv-menu')?.classList.add('hidden'); });
    svLApply();
    $('#sv-zout').onclick = e => { e.stopPropagation(); svSetSpan(svSpan * 1.5); };
    for (const b of [$('#sv-zin'), $('#sv-zout')]) b.addEventListener('pointerdown', e => e.stopPropagation());
    let rs = null;
    grip.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation(); try { grip.setPointerCapture(e.pointerId); } catch (_) {} grip.classList.add('on');
        rs = { y: e.clientY, h: el.getBoundingClientRect().height };
    });
    grip.addEventListener('pointermove', e => {
        if (!rs) return;
        const h = clamp(Math.round(rs.h - (e.clientY - rs.y)), 40, 300);   // up = taller
        el.style.height = h + 'px'; drawScriptView();
    });
    const done = () => { if (!rs) return; rs = null; grip.classList.remove('on'); try { localStorage.setItem('st-sview-h', Math.round(el.getBoundingClientRect().height)); } catch (_) {} drawScriptView(); };
    grip.addEventListener('pointerup', done); grip.addEventListener('pointercancel', done);
    grip.addEventListener('dblclick', e => { e.stopPropagation(); el.style.height = '84px'; try { localStorage.setItem('st-sview-h', 84); } catch (_) {} drawScriptView(); });
}
function bindScriptScrub() {
    const el = $('#scriptview');
    bindScriptZoom();
    let drag = null, raf = 0;
    el.addEventListener('pointerdown', e => {
        const v = video();
        if (e.button !== 0 || !cur || !v.duration) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, t: v.currentTime, playing: !v.paused && !v.ended, target: v.currentTime, at: Date.now() };
        if (drag.playing) v.pause();
        el.classList.add('dragging');
    });
    el.addEventListener('pointermove', e => {
        if (!drag) return;
        const v = video();
        drag.target = clamp(drag.t - (e.clientX - drag.x) / el.clientWidth * svSpan / 1000, 0, v.duration || 0);
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (drag) v.currentTime = drag.target; });
    });
    const end = e => {
        if (!drag) return;
        const v = video(), d = drag;
        drag = null;
        el.classList.remove('dragging');
        try { el.releasePointerCapture(e.pointerId); } catch (x) {}
        v.currentTime = d.target;
        msg(`${fmt(d.target)}`);
        if (d.playing && mayResume(d.at)) v.play().catch(() => {});   // (bug hunt F30: not when Stop was pressed during the drag)
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
}
