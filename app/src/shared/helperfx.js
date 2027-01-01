'use strict';
/* steamyhelper's effects (1.164.0, the user: "Steamyhelper A is great. We are going to add every idea and the ones that work.").
   Everything here is drawn from the time alone (no memory between frames), so a jump in the video never leaves anything behind.
   Where the numbers come from is `src`: the real script (helpertray.js hlpSource) or the made-up one of the small moving pictures in the
   tray (DEMO). The six helpers from before (Circle, Glow, Dot, Beat bar, Edges, Glitch) and Flash on hits are drawn by helper.js on the
   video; here they are only for the tray's pictures. A new effect = one line in FX. Nothing ever skips a hit; *Easy on the eyes* is the
   user's own switch. */
const HFX = (() => {
    const clamp = (x, a, b) => x < a ? a : x > b ? b : x, TAU = Math.PI * 2;
    const rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
    const mixc = (a, b, k) => { k = clamp(k, 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
    const WHITE = [255, 255, 255];

    // ------------------------------------------------------------------ the made-up script
    const BEAT = 500, LEN = 74000;
    const PARTS = [['calm', 0, 12], ['groove', 12, 24], ['build-up', 24, 32], ['drop', 32, 48], ['break', 48, 56], ['groove', 56, 64], ['finale', 64, 74]];
    const PART_NAME = { pump: 'Pump', calm: 'Calm', groove: 'Groove', 'build-up': 'Build-up', drop: 'Drop', break: 'Rest', finale: 'Finale' };
    const PART_COL = { pump: [200, 120, 255], calm: [140, 140, 160], groove: [123, 44, 255], 'build-up': [179, 92, 255], drop: [255, 61, 242], break: [80, 80, 90], finale: [255, 181, 71] };
    const HITS = [];   // [ms, strength 0..1, why: beat · drop · action]
    (() => {
        const add = (t, s, why) => HITS.push([Math.round(t), clamp(s, .1, 1), why]);
        for (let b = 0; b < 24; b += 2) add(b * BEAT, .3 + .1 * rnd(b), 'beat');                                   // calm: every second beat
        for (let b = 24; b < 48; b++) { add(b * BEAT, b % 4 === 0 ? .66 : .5 + .1 * rnd(b), 'beat'); if (b % 8 === 5) add(b * BEAT + 250, .72, 'action'); }
        for (let b = 48; b < 56; b++) add(b * BEAT, .4 + (b - 48) * .035, 'beat');                                 // build-up: beats …
        for (let h = 112; h < 126; h++) add(h * 250, .68 + (h - 112) * .02, 'beat');                               // … then twice as fast, then a breath
        for (let h = 128; h < 192; h++) add(h * 250, h % 8 === 0 ? 1 : h % 2 === 0 ? .86 : .64, 'drop');           // the drop
        for (let b = 112; b < 128; b++) { add(b * BEAT, b % 4 === 0 ? .7 : .52 + .1 * rnd(b), 'beat'); if (b % 4 === 2) add(b * BEAT + 250, .78, 'action'); }
        for (let h = 256; h < 288; h++) add(h * 250, h % 4 === 0 ? 1 : .88, 'drop');                               // the finale, then it holds
        HITS.sort((a, b) => a[0] - b[0]);
    })();
    // a new effect asks `src`, never HITS or PARTS
    const idxBefore = (list, t) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m][0] <= t) lo = m + 1; else hi = m; } return lo - 1; };
    function demoLevel(t) {
        const i = idxBefore(HITS, t); let v = 0;
        for (let k = i; k >= 0 && k > i - 3; k--) { const th = HITS[k][0], gap = (HITS[k + 1] ? HITS[k + 1][0] : th + 600) - th; v = Math.max(v, HITS[k][1] * Math.exp(-(t - th) / Math.min(420, gap * .9))); }
        const nx = HITS[i + 1]; if (nx && nx[0] - t < 40) v = Math.max(v, nx[1] * (1 - (nx[0] - t) / 40));
        if (t >= 72000 && t < 73500) v = Math.max(v, .96 - (t - 72000) / 1500 * .1);   // the finale holds
        return clamp(v, 0, 1);
    }
    const DEMO = { hits: HITS, parts: PARTS, strip: PARTS, len: LEN, level: demoLevel, sound: demoLevel, beat: t => [t - t % BEAT, BEAT, Math.floor(t / BEAT) % 4], heart: t => t % 3000,
        fin: [64000, 74000], rest: t => t >= 48000 && t < 56000 ? [48000, 56000] : null };
    /* 1.186.0 (TODO 255) for the popup over a tile: clear, hard hits, the same eight again and again, for an hour, so its loop has no seam */
    const SHOW = (() => {
        const eight = [1, .62, .86, .62, 1, .62, .86, 1], N = 7200, hits = Array.from({ length: N }, (_, i) => [i * BEAT, eight[i % 8], 'drop']), parts = [['drop', 0, N * BEAT / 1000]];
        const level = t => { const i = Math.floor(t / BEAT), d = t - i * BEAT, a = eight[((i % 8) + 8) % 8] * Math.exp(-d / 300), up = d > BEAT - 40 ? eight[(((i + 1) % 8) + 8) % 8] * (1 - (BEAT - d) / 40) : 0; return clamp(Math.max(a, up), 0, 1); };
        return { hits, parts, strip: parts, len: N * BEAT, level, sound: level, beat: DEMO.beat, heart: DEMO.heart, fin: null, rest: () => null };
    })();
    let src = DEMO;
    const level = t => src.level(t), partAt = t => src.parts.find(p => p[1] * 1000 <= t && t < p[2] * 1000) || null;
    /** Everything an effect may know at time t (ms). */
    function data(t) {
        if (src === DEMO) t = ((t % LEN) + LEN) % LEN;
        const H = src.hits, i = idxBefore(H, t), last = H[i], part = partAt(t), pi = part ? src.parts.indexOf(part) : -1, bt = src.beat(t), fin = src.fin && t >= src.fin[0] && t < src.fin[1] ? src.fin : null;
        const big = last || null, nd =   // zoom, shake and flash: every hit, as strong as it is
            src.parts.find(p => (p[0] === 'drop' || p[0] === 'finale') && p[1] * 1000 > t);
        return { t, level: level(t), last, kick: last ? last[1] * Math.exp(-(t - last[0]) / 170) : 0, kickAge: last ? t - last[0] : 1e9,
            big, bigAge: big ? t - big[0] : 1e9, bigKick: big ? big[1] * Math.exp(-(t - big[0]) / 200) : 0,
            beatLen: bt[1], beat: clamp((t - bt[0]) / bt[1], 0, 1), beatNo: bt[2], bar: clamp((bt[2] + (t - bt[0]) / bt[1]) / 4, 0, 1), swing: bt[2] % 2 + (t - bt[0]) / bt[1],
            part: part ? part[0] : '', partFrom: part ? part[1] * 1000 : 0, partTo: part ? part[2] * 1000 : 1e12, partAge: part ? t - part[1] * 1000 : 1e9, partP: part ? (t - part[1] * 1000) / ((part[2] - part[1]) * 1000) : 0,
            fin, rest: src.rest(t), heart: src.heart ? src.heart(t) : 1e9, n: i + 1 - (part ? idxBefore(H, part[1] * 1000 - 1) + 1 : 0), toDrop: nd ? nd[1] * 1000 - t : 1e9, wasDrop: pi > 0 && src.parts[pi - 1][0] === 'drop' };
    }
    /** the hits between t + from and t + to */
    const hitsIn = (t, from, to) => { const H = src.hits, out = []; for (let k = idxBefore(H, t + from) + 1; k < H.length && H[k][0] <= t + to; k++) out.push(H[k]); return out; };
    /* 1.170.0 (TODO 213, the user: "i want the edge effects to only go off when the hits are above 90%"): *Only from* of an effect. It then gets a
       source of its own with only the hits that are strong enough, and a level that is there only while one of them is (`gate`, 0..1). How strong
       a hit is = its top in the script, a stroker's = how long the stroke is. 0 = every hit, as always. */
    const FADES = ['beat', 'flash', 'rings', 'runway', 'ripples', 'brackets', 'punch', 'shake', 'streak', 'bokeh', 'embers', 'posts', 'pulse', 'lift'];   // (they come from the hits or the level, so they fade by themselves)
    const NO_FROM = ['charge', 'leak', 'words', 'count', 'wash', 'finale', 'rest', 'aurora', 'strip', 'hearts'];   // (about the song's parts and the rests, not about hits)
    function gate(s, from, t) {
        if (!(from > 0)) return 1; const H = s.hits, i = idxBefore(H, t), a = H[i], b = H[i + 1], ok = h => !!h && h[1] >= from - .004, gap = a && b ? b[0] - a[0] : 600; let v = 0;
        if (ok(b)) { const rise = Math.min(s.rise || 70, gap * .5); v = clamp(1 - (b[0] - t) / rise, 0, 1); }   // on its way up
        if (ok(a)) { let k = clamp(s.level(t) / Math.max(.04, s.level(a[0])) * 2, 0, 1); if (b && !ok(b)) k *= clamp((b[0] - t) / Math.min(120, gap * .3), 0, 1); v = Math.max(v, k); }   // while it lasts, gone before a weaker one
        return v;
    }
    const only = new WeakMap();
    function strongOnly(s, from) {
        let m = only.get(s); if (!m) only.set(s, m = new Map()); let g = m.get(from);
        if (!g) { g = Object.create(s, { hits: { value: s.hits.filter(h => h[1] >= from - .004) }, level: { value: t => s.level(t) * gate(s, from, t) } }); if (m.size > 40) m.clear(); m.set(from, g); }
        return g;
    }
    const isTop = k => k === 'drop' || k === 'finale' || k === 'pump', isLow = k => k === 'calm' || k === 'break';

    // ------------------------------------------------------------------ the stand-in video: drifting colour clouds, a new scene every 8 s
    const VID = { cv: document.createElement('canvas'), n: 0, pic: null, small: document.createElement('canvas'), tint: {} };
    let PIC = VID.cv;   // what lies under the effects: the made-up video, or a frame of yours (o.base, the popup)
    VID.cv.width = 384; VID.cv.height = 216; VID.small.width = 32; VID.small.height = 18;
    const SCENES = [[[255, 92, 160], [255, 170, 80], [120, 60, 220]], [[60, 200, 230], [240, 80, 200], [40, 60, 160]], [[255, 190, 120], [230, 70, 90], [90, 40, 120]], [[150, 90, 255], [70, 220, 190], [255, 110, 190]]];
    function vidRender(t) {
        const g = VID.cv.getContext('2d'), W = 384, H = 216, s = t / 1000, sc = Math.floor(s / 8), pal = SCENES[((sc % 4) + 4) % 4];
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, rgba(mixc(pal[2], [0, 0, 0], .72), 1)); bg.addColorStop(1, '#07050b'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 6; k++) {
            const a = sc * 7.3 + k * 2.1, x = W * (.5 + .46 * Math.sin(s * (.11 + k * .023) + a)), y = H * (.5 + .42 * Math.cos(s * (.09 + k * .031) + a * 1.7));
            const r = H * (.34 + .16 * Math.sin(s * .2 + k)), c = pal[k % 3], gr = g.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, rgba(c, .5)); gr.addColorStop(.55, rgba(c, .16)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        // one soft bar of light that wanders across, so the sides differ
        const bx = W * (((s * .07 + sc * .37) % 1.4) - .2), lg = g.createLinearGradient(bx - 50, 0, bx + 50, 0);
        lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, rgba(pal[1], .16)); lg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = lg; g.fillRect(bx - 50, 0, 100, H);
        g.globalCompositeOperation = 'source-over';
        VID.n++; VID.tintN = -1;
        if (VID.n % 4 === 1 || !VID.pic) {   // the picture's own colours at its four sides (what Edges' "The picture" reads in the app)
            const sg = VID.small.getContext('2d', { willReadFrequently: true }); sg.drawImage(VID.cv, 0, 0, 32, 18); const d = sg.getImageData(0, 0, 32, 18).data;
            const avg = (x0, y0, x1, y1) => { let r = 0, gg = 0, b = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const q = (y * 32 + x) * 4; r += d[q]; gg += d[q + 1]; b += d[q + 2]; n++; } return [r / n, gg / n, b / n]; };
            const lit = c => { const mx = Math.max(c[0], c[1], c[2], 1), cut = Math.min(c[0], c[1], c[2]) * .35, k = 235 / (mx - cut); return c.map(x => clamp((x - cut) * k, 0, 255)); };
            const to = { t: lit(avg(0, 0, 32, 3)), r: lit(avg(28, 0, 32, 18)), b: lit(avg(0, 15, 32, 18)), l: lit(avg(0, 0, 4, 18)), all: lit(avg(0, 0, 32, 18)) };
            if (!VID.pic) VID.pic = to; else for (const k in to) VID.pic[k] = mixc(VID.pic[k], to[k], .25);
        }
    }
    /** the frame split into a red and a cyan copy (for Glitch), once per frame */
    function vidTints() {
        if (VID.tintN === VID.n && VID.tintOf === PIC) return VID.tint; VID.tintN = VID.n; VID.tintOf = PIC;
        for (const [k, col] of [['r', '#ff0000'], ['c', '#00ffff']]) {
            const c = VID.tint[k] || (VID.tint[k] = Object.assign(document.createElement('canvas'), { width: 384, height: 216 })), x = c.getContext('2d');
            x.globalCompositeOperation = 'source-over'; x.drawImage(PIC, 0, 0, 384, 216); x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, 384, 216);
        }
        VID.tint.out = VID.tint.out || Object.assign(document.createElement('canvas'), { width: 384, height: 216 });
        return VID.tint;
    }

    // ------------------------------------------------------------------ colours
    const PAIRS = { steamy: ['#7b2cff', '#ff3df2', '#39f3ff'], cyan: ['#2c6bff', '#39f3ff', '#ff3df2'], warm: ['#ff5a3d', '#ffb547', '#ffffff'], mint: ['#1fae8a', '#5ee6a0', '#39f3ff'], white: ['#8c8ca0', '#ffffff', '#ffffff'] };
    const PAIR_NAME = { pic: 'The picture', steamy: 'Pink + violet', cyan: 'Cyan + blue', warm: 'Amber + red', mint: 'Mint', white: 'White' };
    const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    function palette(mode, follow, real, mine) {
        const pic = real || VID.pic || { t: [255, 61, 242], r: [255, 61, 242], b: [255, 61, 242], l: [255, 61, 242], all: [255, 61, 242] };
        const p = mode === 'pic' ? [mixc(pic.all, [40, 20, 80], .45), mixc(pic.all, WHITE, .12), mixc(pic.all, WHITE, .55)] : mode === 'own' && mine ? [mine[0], mine[1], PAIRS.steamy.map(hex)[2]] : (PAIRS[mode] || PAIRS.steamy).map(hex);
        return { lo: p[0], hi: p[1], ac: p[2], pic, byPic: mode === 'pic', s: k => follow === false ? p[1] : mixc(p[0], p[1], k), side: (k, lv) => mode === 'pic' ? pic[k] : follow === false ? p[1] : mixc(p[0], p[1], lv) };
    }

    // ------------------------------------------------------------------ the effects
    // draw(g, D, a, V): g = the canvas over the video · D = data(t) · a = how strong (0..1.5) · V = where the picture is and what colours to use
    // V: x y w h (the picture) · u (a size unit) · P (palette) · calm · o (this effect's own settings) · out (what the video itself should do) · spot
    const glowLine = (g, col, a, lw, path) => { g.lineCap = 'round'; g.strokeStyle = rgba(col, a * .28); g.lineWidth = lw * 3.2; path(); g.stroke(); g.strokeStyle = rgba(mixc(col, WHITE, .35), a); g.lineWidth = lw; path(); g.stroke(); };
    const HEART = new Path2D('M12 21s-9-5.6-9-12A5 5 0 0 1 12 5a5 5 0 0 1 9 4c0 6.4-9 12-9 12z');
    const sz = V => clamp(V.o.size ?? 1, .4, 2.5);
    const FX = [
        // ---- today's
        { id: 'ring', name: 'Circle', group: 'spot', old: true, size: true, demo: [12, 24], see: 'A ring on the spot that grows with the toy.', by: 'how strong the toy is right now', cost: 'light', hides: 'a little, where it sits',
            draw(g, D, a, V) { const r = 40 * V.u * sz(V) * (1 + .9 * D.level * (V.o.pulse ?? 1)), c = V.P.s(D.level), [x, y] = V.spot; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = rgba(c, .16 * a); g.fill(); glowLine(g, c, a * (.4 + .6 * D.level), (V.o.thick ?? 3) * V.u, () => { g.beginPath(); g.arc(x, y, r, 0, TAU); }); } },
        { id: 'glow', name: 'Glow', group: 'spot', old: true, size: true, demo: [12, 24], see: 'A soft light on the spot, brighter and bigger with the toy.', by: 'how strong the toy is right now', cost: 'light', hides: 'a little, where it sits',
            draw(g, D, a, V) { const r = 130 * V.u * sz(V) * (1 + .9 * D.level), [x, y] = V.spot, c = V.P.s(D.level), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(mixc(c, WHITE, .5 + .4 * D.level), (.3 + .6 * D.level) * a)); gr.addColorStop(.3, rgba(c, (.25 + .5 * D.level) * a)); gr.addColorStop(.75, rgba(c, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } },
        { id: 'dot', name: 'Dot', group: 'spot', old: true, size: true, demo: [12, 24], see: 'A small ball on the spot.', by: 'how strong the toy is right now', cost: 'light', hides: 'a little, where it sits',
            draw(g, D, a, V) { const r = 20 * V.u * sz(V) * (1 + .7 * D.level), [x, y] = V.spot, c = V.P.s(D.level), gr = g.createRadialGradient(x - r * .2, y - r * .25, 0, x, y, r); gr.addColorStop(0, rgba(mixc(c, WHITE, .5), a)); gr.addColorStop(.6, rgba(c, a)); gr.addColorStop(1, rgba(c, .85 * a)); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = gr; g.fill(); g.beginPath(); g.arc(x, y, r * (1.5 + D.level), 0, TAU); g.fillStyle = rgba(c, .14 * a); g.fill(); } },
        { id: 'beat', name: 'Beat bar', group: 'ahead', old: true, size: true, demo: [26, 40], see: 'The hits slide along a line into a frame, like in a Cock Hero video.', by: 'the hits that come next, and the song’s parts', cost: 'light', hides: 'a thin line at the bottom',
            draw(g, D, a, V) { const s = sz(V), x0 = V.x + V.w * .04, x1 = V.x + V.w * .96, y = Math.round(V.y + V.h - Math.max(40 * V.u, V.h * .09)), tx = x0 + Math.max(60 * V.u, (x1 - x0) * .08), span = 3000;
                g.fillStyle = `rgba(255,255,255,${.28 * a})`; g.fillRect(x0, y, x1 - x0, 1);
                for (const [th, st] of hitsIn(D.t, -350, span)) { const x = tx + (th - D.t) / span * (x1 - tx); if (x < x0) continue; const z = (5 + 9 * st) * s * V.u, k = partAt(th)?.[0], c = k === 'drop' || k === 'finale' ? V.P.hi : k === 'build-up' ? mixc(V.P.lo, V.P.hi, .5) : k === 'calm' ? WHITE : V.P.lo;
                    g.fillStyle = rgba(c, a * (th < D.t ? Math.max(0, 1 - (D.t - th) / 350) * .4 : 1)); g.fillRect(x - z / 2, y - z / 2, z, z); }
                const f = 11 * s * V.u; g.strokeStyle = rgba(V.P.hi, a); g.lineWidth = 2; g.strokeRect(tx - f, y - f, f * 2, f * 2);
                if (D.kickAge < 70) { const q = 7 * s * V.u; g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(tx - q, y - q, q * 2, q * 2); } } },
        { id: 'edge', name: 'Edges', group: 'sides', old: true, demo: [30, 44], see: 'The picture’s sides glow with the toy, in the picture’s own colours.', by: 'how strong the toy is right now, and the colours at the picture’s sides', cost: 'light', hides: 'a little at the sides',
            draw(g, D, a, V) { const d = V.h * .13, al = a * (.12 + .88 * D.level) * .85, side = (k, x0, y0, x1, y1, rx, ry, rw, rh) => { const gr = g.createLinearGradient(x0, y0, x1, y1), c = V.P.side(k, D.level); gr.addColorStop(0, rgba(c, al)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(rx, ry, rw, rh); };
                g.globalCompositeOperation = 'screen';
                side('t', 0, V.y, 0, V.y + d, V.x, V.y, V.w, d); side('b', 0, V.y + V.h, 0, V.y + V.h - d, V.x, V.y + V.h - d, V.w, d); side('l', V.x, 0, V.x + d, 0, V.x, V.y, d, V.h); side('r', V.x + V.w, 0, V.x + V.w - d, 0, V.x + V.w - d, V.y, d, V.h); } },
        { id: 'glitch', name: 'Glitch', group: 'pic', old: true, demo: [32, 44], see: 'Towards the sides the picture’s colours drift apart; every hit pushes them.', by: 'how strong the toy is right now, and each hit', cost: 'heavy (it copies the video’s picture)', hides: 'changes the picture at its sides',
            draw(g, D, a, V) { const T = vidTints(), o = T.out.getContext('2d'), iw = 384, ih = 216, k = (.004 + .012 * D.level + (V.calm ? 0 : .022 * D.kick)) * (.4 + a);
                o.globalCompositeOperation = 'source-over'; o.fillStyle = '#000'; o.fillRect(0, 0, iw, ih); o.globalCompositeOperation = 'lighter';
                const lay = (c, s, dx) => { const w = iw * s, h = ih * s; o.drawImage(c, (iw - w) / 2 + dx, (ih - h) / 2, w, h); };
                lay(T.r, 1 + 2 * k, -iw * k * .5); lay(T.c, 1 + .4 * k, iw * k * .5);
                o.globalCompositeOperation = 'destination-out'; const r = Math.hypot(iw, ih) / 2, inner = 1 - .3 * D.level, gr = o.createRadialGradient(iw / 2, ih / 2, r * .35 * inner, iw / 2, ih / 2, r * (.55 + .4 * inner)); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); o.fillStyle = gr; o.fillRect(0, 0, iw, ih);
                g.globalAlpha = clamp(a, 0, 1); g.drawImage(T.out, V.x, V.y, V.w, V.h); } },
        { id: 'flash', name: 'Flash on hits', group: 'sides', old: true, demo: [32, 44], see: 'A short flash on every hit: a ring on the spot, or the sides of the screen. Harder hits flash brighter.', by: 'every hit and how hard it is', cost: 'light', hides: 'a little at the sides, briefly',
            draw(g, D, a, V) { if (V.calm || D.bigAge > 420) return; const al = a * .8 * D.big[1] * Math.pow(1 - D.bigAge / 420, 1.6), d = V.h * .2; g.globalCompositeOperation = 'screen';
                for (const [k, x0, y0, x1, y1] of [['t', 0, V.y, 0, V.y + d], ['b', 0, V.y + V.h, 0, V.y + V.h - d], ['l', V.x, 0, V.x + d, 0], ['r', V.x + V.w, 0, V.x + V.w - d, 0]]) { const gr = g.createLinearGradient(x0, y0, x1, y1), c = V.P.side(k, 1); gr.addColorStop(0, rgba(c, al)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(V.x, V.y, V.w, V.h); } } },

        // ---- new: what is coming
        { id: 'rings', spot: true, name: 'Closing rings', group: 'spot', size: true, demo: [26, 40], see: 'A thin ring shrinks onto the spot and closes exactly on the hit. Thicker = harder.', by: 'the hits that come next (1.2 s ahead)', cost: 'light', hides: 'almost nothing (thin lines)',
            draw(g, D, a, V) { const r0 = (V.spotR || 34 * V.u) * sz(V), [x, y] = V.spot, span = 1200; g.beginPath(); g.arc(x, y, r0, 0, TAU); g.strokeStyle = rgba(WHITE, .45 * a); g.lineWidth = 1.5 * V.u; g.stroke();
                for (const [th, s] of hitsIn(D.t, 0, span)) { const p = (th - D.t) / span; g.beginPath(); g.arc(x, y, r0 * (1 + 2.4 * p), 0, TAU); g.strokeStyle = rgba(mixc(V.P.ac, V.P.s(s), 1 - p), a * Math.pow(1 - p, 1.3)); g.lineWidth = (1.2 + 3.2 * s) * V.u; g.stroke(); }
                if (D.kickAge < 220) { const q = D.kickAge / 220; g.beginPath(); g.arc(x, y, r0 * (1 + .5 * q), 0, TAU); g.strokeStyle = rgba(WHITE, a * (1 - q) * D.last[1]); g.lineWidth = (5 - 4 * q) * V.u; g.stroke(); } } },
        { id: 'runway', name: 'Runway', group: 'ahead', demo: [26, 40], see: 'Little lights run down both sides of the picture and meet at the bottom on the hit. A beat bar bent around the frame.', by: 'the hits that come next (2.5 s ahead)', cost: 'light', hides: 'nothing (only the rim)',
            draw(g, D, a, V) { const m = 7 * V.u, x0 = V.x + m, x1 = V.x + V.w - m, yb = V.y + V.h - m, yt = V.y + m, cx = V.x + V.w / 2, L = V.w / 2 - m + (yb - yt), span = 2500;
                const at = (d, side) => { const hx = V.w / 2 - m; return d <= hx ? [cx + side * d, yb] : [side < 0 ? x0 : x1, yb - (d - hx)]; };
                g.strokeStyle = `rgba(255,255,255,${.1 * a})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yt); g.lineTo(x0, yb); g.lineTo(x1, yb); g.lineTo(x1, yt); g.stroke();
                for (const [th, s] of hitsIn(D.t, 0, span)) { const d = (th - D.t) / span * L, len = (10 + 22 * s) * V.u, c = V.P.byPic ? V.P.pic.b : V.P.s(s);
                    for (const side of [-1, 1]) { const p = at(d, side), q = at(d + len, side); glowLine(g, c, a * (1 - .75 * d / L), (1.5 + 2.5 * s) * V.u, () => { g.beginPath(); g.moveTo(p[0], p[1]); if (d <= V.w / 2 - m && d + len > V.w / 2 - m) g.lineTo(side < 0 ? x0 : x1, yb); g.lineTo(q[0], q[1]); }); } }
                const k = D.kickAge < 160 ? D.last[1] * (1 - D.kickAge / 160) : 0; g.fillStyle = rgba(mixc(V.P.hi, WHITE, .3 + .7 * k), a); g.fillRect(cx - (2 + 5 * k) * V.u, yb - (9 + 9 * k) * V.u, (4 + 10 * k) * V.u, (12 + 12 * k) * V.u); } },
        { id: 'strip', name: 'What’s coming', group: 'ahead', size: true, demo: [18, 36], see: 'A slim strip: the next 14 seconds as hills that roll towards “now”. You see a drop long before it lands.', by: 'the whole line of the script ahead, and the song’s parts', cost: 'light', hides: 'a slim strip at the bottom',
            draw(g, D, a, V) { const h = 24 * V.u * sz(V), x0 = V.x + V.w * .04, x1 = V.x + V.w * .96, yb = V.y + V.h - V.h * .03, nx = x0 + (x1 - x0) * .1, back = 1500, span = 14000, px = t => nx + (t - D.t) / span * (x1 - nx);
                g.fillStyle = `rgba(8,6,12,${.55 * a})`; g.fillRect(x0, yb - h - 3, x1 - x0, h + 6);
                for (const p of src.strip) { const a0 = Math.max(p[1] * 1000, D.t - back), b0 = Math.min(p[2] * 1000, D.t + span); if (b0 <= a0) continue; g.beginPath(); g.moveTo(px(a0), yb); for (let t = a0; t <= b0; t += 70) g.lineTo(px(t), yb - 1 - level(t) * h); g.lineTo(px(b0), yb); g.closePath();
                    const c = V.P.byPic && PART_COL[p[0]] || isLow(p[0]) ? PART_COL[p[0]] : p[0] === 'finale' ? [255, 181, 71] : mixc(V.P.lo, V.P.hi, isTop(p[0]) ? 1 : p[0] === 'build-up' ? .5 : p[0] ? 0 : .6); g.fillStyle = rgba(c, .85 * a); g.fill();
                    const lx = px(p[1] * 1000); if (p[0] && V.u >= .6 && lx > nx + 30 && lx < x1 - 60) { g.fillStyle = rgba(WHITE, .7 * a); g.fillRect(lx, yb - h - 3, 1, h + 6); g.font = `700 ${Math.round(10 * Math.max(1, V.u))}px system-ui, "Segoe UI", sans-serif`; g.fillText(PART_NAME[p[0]].toUpperCase(), lx + 5, yb - h + 7 * Math.max(1, V.u)); } }
                g.fillStyle = `rgba(8,6,12,${.5 * a})`; g.fillRect(x0, yb - h - 3, nx - x0, h + 6); g.fillStyle = rgba(WHITE, a); g.fillRect(nx - 1, yb - h - 6, 2, h + 12); } },
        { id: 'charge', parts: true, name: 'Charge', group: 'ahead', demo: [24, 35], see: 'During a build-up a thin line grows around the picture. When the drop lands, it lets go. Once, no blinking.', by: 'the song’s parts (build-up → drop)', cost: 'light', hides: 'nothing (only the rim)',
            draw(g, D, a, V) { const m = 4 * V.u, x0 = V.x + m, y0 = V.y + m, w = V.w - 2 * m, h = V.h - 2 * m, per = 2 * (w + h), cx = x0 + w / 2;
                const path = (len, dir) => { g.beginPath(); g.moveTo(cx, y0 + h); const legs = dir > 0 ? [[x0 + w, y0 + h, w / 2], [x0 + w, y0, h], [cx, y0, w / 2]] : [[x0, y0 + h, w / 2], [x0, y0, h], [cx, y0, w / 2]]; let px = cx, py = y0 + h;
                    for (const [lx, ly, ll] of legs) { if (len <= 0) break; const k = Math.min(1, len / ll); g.lineTo(px + (lx - px) * k, py + (ly - py) * k); px = lx; py = ly; len -= ll; } };
                if (D.part === 'build-up') { const p = clamp(D.partP * 1.06, 0, 1), c = V.P.s(p); for (const d of [-1, 1]) glowLine(g, c, a * (.5 + .5 * p), (1.5 + 2 * p) * V.u, () => path(per / 2 * p, d)); }
                else if ((D.part === 'drop' || D.part === 'finale' && !D.wasDrop) && D.partAge < 1100) { const q = D.partAge / 1100, e = 1 - Math.pow(1 - q, 3), k = e * 46 * V.u; g.strokeStyle = rgba(mixc(V.P.hi, WHITE, .4 * (1 - q)), a * (1 - q)); g.lineWidth = (4 - 3 * q) * V.u; g.strokeRect(x0 + k, y0 + k, w - 2 * k, h - 2 * k); } } },

        // ---- new: the sides
        { id: 'ripples', name: 'Ripples', group: 'sides', demo: [30, 44], see: 'Each hit sends a soft wave in from the left or the right, as big as the hit is hard.', by: 'each hit and how hard it is; the picture’s side colours', cost: 'light', hides: 'a little at the sides',
            draw(g, D, a, V) { const life = 750; for (const h of hitsIn(D.t, -life, 0)) { const [th, s] = h, q = (D.t - th) / life, n = Math.round(th / 250), sides = s > .8 ? ['l', 'r'] : [n % 2 ? 'l' : 'r'];
                for (const k of sides) { const x = k === 'l' ? V.x : V.x + V.w, y = V.y + V.h * (.28 + .44 * rnd(n + (k === 'l' ? 0 : 5))), r = (1 - Math.pow(1 - q, 2)) * V.h * (.1 + .2 * s); g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); glowLine(g, V.P.side(k, s), a * s * (1 - q), (1 + 2.4 * (1 - q)) * V.u, () => { g.beginPath(); g.arc(x, y, r, 0, TAU); }); g.restore(); } } } },
        { id: 'posts', name: 'Level posts', group: 'sides', size: true, demo: [26, 40], see: 'Two slim posts at the sides fill with the toy’s strength. A small mark stays at the top for a moment, then sinks.', by: 'how strong the toy is right now', cost: 'light', hides: 'nothing (two thin lines)',
            draw(g, D, a, V) { const w = 4 * V.u * sz(V), h = V.h * .46, yb = V.y + V.h * .5 + h / 2; let pk = 0; for (let k = 0; k <= 16; k++) { const tau = k * 90; pk = Math.max(pk, level(D.t - tau) - Math.pow(tau / 1200, 2)); }
                for (const k of ['l', 'r']) { const x = k === 'l' ? V.x + 12 * V.u : V.x + V.w - 12 * V.u - w, c = V.P.side(k, D.level); g.fillStyle = `rgba(255,255,255,${.12 * a})`; g.fillRect(x, yb - h, w, h); g.fillStyle = rgba(c, a); g.fillRect(x, yb - h * D.level, w, h * D.level); g.fillStyle = rgba(WHITE, a); g.fillRect(x - 3 * V.u, yb - h * clamp(pk, 0, 1) - 1.5 * V.u, w + 6 * V.u, 2.5 * V.u); } } },
        { id: 'embers', name: 'Embers', group: 'sides', demo: [30, 44], see: 'Sparks rise from the bottom. A calm part has a few, a drop has many.', by: 'how strong the toy is right now', cost: 'medium (about 40 small sparks)', hides: 'a little, low in the picture',
            draw(g, D, a, V) { const life = 2600, step = 55, i0 = Math.floor(D.t / step); g.globalCompositeOperation = 'lighter';
                for (let k = 0; k < life / step; k++) { const i = i0 - k, b = i * step, lv = level(b); if (rnd(i) > lv * 1.15 + .06) continue; const q = (D.t - b) / life, x = V.x + V.w * rnd(i + .3) + Math.sin(q * 5 + i) * 14 * V.u, y = V.y + V.h - q * V.h * (.22 + .38 * lv), r = (1 + 2.6 * rnd(i + .7)) * V.u, c = mixc(V.P.byPic ? V.P.pic.b : V.P.hi, [255, 230, 190], rnd(i + .9) * .6);
                    g.fillStyle = rgba(c, a * (1 - q) * .9); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = rgba(c, a * (1 - q) * .07); g.beginPath(); g.arc(x, y, r * 2.6, 0, TAU); g.fill(); } } },
        { id: 'corners', name: 'Dark corners', group: 'sides', demo: [26, 40], see: 'The corners get darker as the toy gets stronger, so the middle seems to glow. It only dims, it never flashes.', by: 'how strong the toy is right now', cost: 'light', hides: 'the corners get darker',
            draw(g, D, a, V) { const cx = V.x + V.w / 2, cy = V.y + V.h / 2, r = Math.hypot(V.w, V.h) / 2, gr = g.createRadialGradient(cx, cy, r * (.62 - .2 * D.level), cx, cy, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${clamp(a * (.2 + .6 * D.level), 0, .9)})`); g.fillStyle = gr; g.fillRect(V.x, V.y, V.w, V.h); } },
        { id: 'sweep', song: true, name: 'Bar sweep', group: 'sides', demo: [12, 24], see: 'Once every four beats a soft band of light glides across the picture. It marks the bar, not every hit.', by: 'the beat (the first beat of each bar)', cost: 'light', hides: 'a faint band, briefly',
            draw(g, D, a, V) { if (D.rest || D.bar > .5) return; const q = D.bar / .5, e = q * q * (3 - 2 * q), bw = V.w * .2, x = V.x - bw + (V.w + bw * 2) * e, gr = g.createLinearGradient(x - bw, 0, x + bw, 0), c = mixc(V.P.hi, WHITE, .5); gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(.5, rgba(c, .2 * a * Math.sin(q * Math.PI))); gr.addColorStop(1, rgba(c, 0));
                g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'screen'; g.fillStyle = gr; g.transform(1, 0, -.25, 1, V.h * .12, 0); g.fillRect(x - bw, V.y - 10, bw * 2, V.h + 20); g.restore(); } },
        { id: 'brackets', name: 'Corner marks', group: 'sides', size: true, demo: [26, 40], see: 'Four small corner marks, like a camera’s. Every hit knocks them outwards for a moment.', by: 'each hit and how hard it is', cost: 'light', hides: 'nothing (four small marks)',
            draw(g, D, a, V) { const s = sz(V), k = D.kick, inset = V.h * .07 - k * 13 * V.u, len = (22 + 10 * k) * V.u * s, c = mixc(WHITE, V.P.hi, clamp(k * 1.3, 0, 1)); g.lineCap = 'square';
                for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = V.x + (sx ? V.w - inset : inset), y = V.y + (sy ? V.h - inset : inset), dx = sx ? -1 : 1, dy = sy ? -1 : 1; glowLine(g, c, a * (.55 + .45 * k), (1.6 + 2 * k) * V.u * s, () => { g.beginPath(); g.moveTo(x + dx * len, y); g.lineTo(x, y); g.lineTo(x, y + dy * len); }); } } },

        // ---- new: the picture itself
        { id: 'punch', pre: true, name: 'Zoom punch', group: 'pic', demo: [32, 44], see: 'On every hit the picture comes a tiny bit closer and eases back, harder hits more. Like the cut-on-the-beat in a music video.', by: 'every hit and how hard it is', cost: 'almost free (the video is only scaled)', hides: 'moves the picture a little',
            draw(g, D, a, V) { if (!V.calm) V.out.scale += .05 * a * D.bigKick; } },
        { id: 'shake', pre: true, name: 'Shake', group: 'pic', demo: [32, 44], see: 'Hits rattle the picture for a blink. Soft ones barely, hard ones properly.', by: 'every hit and how hard it is', cost: 'almost free (the video is only moved)', hides: 'moves the picture a little',
            draw(g, D, a, V) { if (V.calm || !D.big || D.bigAge > 230) return; const w = D.big[1] * D.big[1]; const sl = Math.floor(D.t / 40), k = D.bigKick * w * a * 13 * V.u; V.out.dx += (rnd(sl) - .5) * k; V.out.dy += (rnd(sl + 9) - .5) * k; V.out.scale += .02 * a * w; } },
        { id: 'lift', pre: true, name: 'Colour lift', group: 'pic', demo: [22, 40], see: 'The picture’s colours get richer as the toy gets stronger, and a little paler when it rests.', by: 'how strong the toy is, smoothed', cost: 'light (one filter on the video)', hides: 'changes the picture’s colours',
            draw(g, D, a, V) { let lv = 0; for (let k = 0; k < 6; k++) lv += level(D.t - k * 120) / 6; V.out.sat += a * (.75 * lv - .2); V.out.bri += a * .1 * lv; } },
        { id: 'leak', parts: true, name: 'Light leak', group: 'pic', demo: [31, 46], see: 'In a drop a warm light drifts in from a corner, like old film.', by: 'the song’s parts (drop and finale)', cost: 'light', hides: 'a soft glow over one corner',
            draw(g, D, a, V) { if (!isTop(D.part)) return; const f = clamp(D.partAge / 1500, 0, 1) * clamp((D.partTo - D.t) / 1200, 0, 1), s = D.t / 1000, x = V.x + V.w * (.86 + .1 * Math.sin(s * .7)), y = V.y + V.h * (.1 + .08 * Math.cos(s * .5)), r = V.h * (.7 + .1 * Math.sin(s * .9)), c = V.P.byPic ? V.P.pic.r : mixc(V.P.hi, [255, 181, 71], .55), gr = g.createRadialGradient(x, y, 0, x, y, r);
                gr.addColorStop(0, rgba(mixc(c, WHITE, .4), .5 * a * f)); gr.addColorStop(.4, rgba(c, .22 * a * f)); gr.addColorStop(1, rgba(c, 0)); g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'screen'; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); } },
        { id: 'lines', name: 'Speed lines', group: 'pic', demo: [32, 44], see: 'When it gets wild, fine lines shoot outwards at the rim, like in a comic.', by: 'how strong the toy is right now (only above 60 %)', cost: 'light', hides: 'fine lines at the rim',
            draw(g, D, a, V) { const lv = clamp((D.level - .55) / .45, 0, 1); if (lv <= 0) return; const cx = V.x + V.w / 2, cy = V.y + V.h / 2, R = Math.hypot(V.w, V.h) / 2, sl = Math.floor(D.t / (V.calm ? 260 : 90)); g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.lineCap = 'round';
                for (let i = 0; i < 44; i++) { if (rnd(i + sl * 3.1) > .45 + .4 * lv) continue; const an = i / 44 * TAU + rnd(i + sl) * .1, r1 = R * (.62 + .2 * rnd(i * 2 + sl)), r2 = r1 + R * (.08 + .2 * lv); g.strokeStyle = rgba(mixc(WHITE, V.P.hi, .3), a * lv * (.2 + .4 * rnd(i + sl * 7))); g.lineWidth = (1 + 1.5 * rnd(i)) * V.u; g.beginPath(); g.moveTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * .62); g.lineTo(cx + Math.cos(an) * r2, cy + Math.sin(an) * r2 * .62); g.stroke(); } g.restore(); } },

        // ---- new: words and counting
        { id: 'words', parts: true, name: 'Part names', group: 'words', size: true, demo: [22.5, 34.5], see: 'When the song changes, one small word slides in: build-up, drop, rest. Then it’s gone again.', by: 'the song’s parts', cost: 'light', hides: 'one small word, for two seconds',
            draw(g, D, a, V) { const fin = D.fin && D.part !== 'finale' && D.t - D.fin[0] < 2400, age = fin ? D.t - D.fin[0] : D.partAge, kind = fin ? 'finale' : D.part; if (age > 2400 || !PART_NAME[kind]) return; const q = age / 2400, al = a * Math.min(1, q * 8) * Math.min(1, (1 - q) * 3.5), fs = Math.round(20 * V.u * sz(V)), x = V.x + V.w * .05 - (1 - Math.min(1, q * 6)) * 18 * V.u, y = V.y + V.h * .76, c = isLow(kind) ? WHITE : V.P.s(kind === 'groove' ? .2 : 1);
                g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; try { g.letterSpacing = `${(fs * .22).toFixed(1)}px`; } catch (_) {} g.textBaseline = 'alphabetic'; g.fillStyle = rgba(c, al); g.fillRect(x, y - fs * 1.05, 3 * V.u, fs * 1.2); g.fillStyle = `rgba(0,0,0,${.5 * al})`; g.fillText(PART_NAME[kind].toUpperCase(), x + 11 * V.u + 1, y + 1); g.fillStyle = rgba(WHITE, al); g.fillText(PART_NAME[kind].toUpperCase(), x + 11 * V.u, y); try { g.letterSpacing = '0px'; } catch (_) {} } },
        { id: 'count', song: true, parts: true, name: 'Drop countdown', group: 'words', size: true, demo: [26, 34], see: 'Four dots at the top go out one by one on the last four beats before a drop.', by: 'the song’s parts and the beat', cost: 'light', hides: 'four small dots, for two seconds',
            draw(g, D, a, V) { const BL = D.beatLen; if (D.toDrop > 4 * BL || D.toDrop <= 0) return; const left = Math.ceil(D.toDrop / BL), s = sz(V), r = 5 * V.u * s, gap = 20 * V.u * s, cx = V.x + V.w / 2, y = V.y + V.h * .08, fade = Math.min(1, (4 * BL - D.toDrop) / 200);
                for (let i = 0; i < 4; i++) { const x = cx + (i - 1.5) * gap, on = i < left, now = i === left - 1, pulse = now ? 1 + .5 * (1 - (D.toDrop % BL) / BL) : 1; g.beginPath(); g.arc(x, y, r * pulse, 0, TAU); if (on) { g.fillStyle = rgba(now ? WHITE : V.P.hi, a * fade); g.fill(); } else { g.strokeStyle = rgba(WHITE, .4 * a * fade); g.lineWidth = 1.5 * V.u; g.stroke(); } } } },
        { id: 'pips', song: true, name: 'Four pips', group: 'words', size: true, demo: [12, 24], see: 'Four tiny squares count the beat: one, two, three, four.', by: 'the beat', cost: 'light', hides: 'four tiny squares',
            draw(g, D, a, V) { if (D.rest) return; const s = sz(V), z = 7 * V.u * s, gap = 13 * V.u * s, x0 = V.x + V.w * .95 - gap * 3 - z, y = V.y + V.h * .84;
                for (let i = 0; i < 4; i++) { const on = i === D.beatNo, k = on ? 1 - D.beat : 0, q = z * (1 + .5 * k * (i === 0 ? 1.4 : 1)); g.fillStyle = on ? rgba(mixc(i === 0 ? V.P.hi : V.P.ac, WHITE, k * .6), a) : `rgba(255,255,255,${.22 * a})`; g.fillRect(x0 + i * gap + (z - q) / 2, y + (z - q) / 2, q, q); } } },
        { id: 'pulse', name: 'Pulse line', group: 'words', size: true, demo: [26, 40], see: 'A fine line like a heart monitor’s: the last three seconds of the toy, with a bright point at “now”.', by: 'how strong the toy was just now', cost: 'light', hides: 'one fine line',
            draw(g, D, a, V) { const w = V.w * .3, h = 34 * V.u * sz(V), x1 = V.x + V.w / 2 + w / 2, yb = V.y + V.h * .9, back = 3000; g.lineJoin = 'round';
                const gr = g.createLinearGradient(x1 - w, 0, x1, 0), c = V.P.s(D.level); gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(1, rgba(mixc(c, WHITE, .3), a)); g.strokeStyle = gr; g.lineWidth = 2 * V.u; g.beginPath(); for (let k = 0; k <= 100; k++) { const t = D.t - back + back * k / 100, x = x1 - w + w * k / 100, y = yb - level(t) * h; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
                const y = yb - D.level * h; g.fillStyle = rgba(WHITE, a); g.beginPath(); g.arc(x1, y, 3.5 * V.u, 0, TAU); g.fill(); g.fillStyle = rgba(c, .3 * a); g.beginPath(); g.arc(x1, y, 9 * V.u, 0, TAU); g.fill(); } },

        // ---- new: moments
        { id: 'finale', name: 'Finale', group: 'moments', demo: [63, 74], see: 'For the last seconds: fountains of sparks from both lower corners, and a warm light from below while it holds.', by: 'the last ten seconds', cost: 'medium (about 110 sparks, only at the end)', hides: 'sparks at the lower corners',
            draw(g, D, a, V) { if (!D.fin) return; const life = 1500, step = 14, i0 = Math.floor(D.t / step), age = D.t - D.fin[0], left0 = D.fin[1] - D.t, f = clamp(age / 600, 0, 1) * clamp(left0 / 900, 0, 1); g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'lighter';
                for (let k = 0; k < life / step; k++) { const i = i0 - k, q = (D.t - i * step) / life, left = i % 2 === 0, an = (.35 + .95 * rnd(i)) * (Math.PI / 2), sp = V.h * (.75 + .6 * rnd(i + .5)), tt = q * 1.5, x = (left ? V.x : V.x + V.w) + (left ? 1 : -1) * Math.cos(an) * sp * tt * .7, y = V.y + V.h - Math.sin(an) * sp * tt + .5 * V.h * 1.1 * tt * tt;
                    const c = [[255, 181, 71], [255, 61, 242], [255, 240, 210]][i % 3]; g.fillStyle = rgba(c, a * f * (1 - q)); g.beginPath(); g.arc(x, y, (2.2 + 4.2 * rnd(i + .2)) * V.u, 0, TAU); g.fill(); }
                if (left0 < 2500) { const hk = clamp((2500 - left0) / 600, 0, 1) * f, gr = g.createLinearGradient(0, V.y + V.h, 0, V.y + V.h * .45); gr.addColorStop(0, rgba([255, 181, 71], .45 * a * hk)); gr.addColorStop(1, 'rgba(255,181,71,0)'); g.fillStyle = gr; g.fillRect(V.x, V.y, V.w, V.h); } g.restore(); } },
        { id: 'rest', name: 'Rest steam', group: 'moments', demo: [47, 57], see: 'When the toy rests, slow steam drifts up from the bottom. Everything else goes quiet.', by: 'the song’s rests, and long gaps in the script', cost: 'light (seven soft clouds)', hides: 'a light haze, low in the picture',
            draw(g, D, a, V) { if (!D.rest) return; const f = clamp((D.t - D.rest[0]) / 1400, 0, 1) * clamp((D.rest[1] - D.t) / 1400, 0, 1), s = D.t / 1000; g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'screen';
                for (let k = 0; k < 7; k++) { const q = ((s * .07 + k / 7 + rnd(k)) % 1), x = V.x + V.w * (.08 + .84 * rnd(k + .4)) + Math.sin(s * .4 + k * 2) * 40 * V.u, y = V.y + V.h * (1.05 - q * .7), r = V.h * (.16 + .16 * q), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba([230, 215, 255], .2 * a * f * Math.sin(q * Math.PI))); gr.addColorStop(1, 'rgba(230,215,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } g.restore(); } },

        // ---- the six ideas
        { id: 'aurora', name: 'Northern lights', group: 'sides', demo: [0, 12], see: 'Slow ribbons of light along the top, for calm parts.', by: 'the picture’s colours; how calm it is', cost: 'medium', hides: 'a soft ribbon at the top',
            draw(g, D, a, V) { const s = D.t / 1000; g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'screen'; for (let k = 0; k < 3; k++) { const c = [V.P.side('t', .3), V.P.ac, V.P.side('r', .8)][k]; g.beginPath(); g.moveTo(V.x, V.y); for (let i = 0; i <= 24; i++) g.lineTo(V.x + V.w * i / 24, V.y + V.h * (.08 + .05 * k + .05 * Math.sin(i * .5 + s * (.5 + k * .2) + k * 2))); g.lineTo(V.x + V.w, V.y); g.closePath(); g.fillStyle = rgba(c, .16 * a * (1.2 - D.level)); g.fill(); } g.restore(); } },
        { id: 'sway', song: true, pre: true, name: 'Sway', group: 'pic', demo: [12, 24], see: 'The picture rocks a hair to the left and right with the beat.', by: 'the beat', cost: 'almost free', hides: 'moves the picture a little',
            draw(g, D, a, V) { if (!V.calm) V.out.rot += Math.sin(D.swing * Math.PI) * .02 * a; if (!V.calm) V.out.scale += .036 * a; } },
        { id: 'streak', name: 'Hit counter', group: 'words', demo: [32, 44], see: 'A small number counts the hits of this part, like a combo in a game.', by: 'each hit (a new count with every part of the song)', cost: 'light', hides: 'one small number',
            draw(g, D, a, V) { const n = D.n; if (!n) return; const fs = Math.round(18 * V.u * (1 + .35 * D.kick)); g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; g.textAlign = 'right'; g.fillStyle = `rgba(0,0,0,${.5 * a})`; g.fillText('×' + n, V.x + V.w * .95 + 1, V.y + V.h * .14 + 1); g.fillStyle = rgba(mixc(WHITE, V.P.hi, D.kick), a); g.fillText('×' + n, V.x + V.w * .95, V.y + V.h * .14); g.textAlign = 'left'; } },
        { id: 'bokeh', name: 'Soft lights', group: 'sides', demo: [12, 24], see: 'Blurry round lights drift at the sides and swell on every hit.', by: 'each hit; the picture’s colours', cost: 'medium', hides: 'a little at the sides',
            draw(g, D, a, V) { const s = D.t / 1000; g.save(); g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.globalCompositeOperation = 'screen'; for (let k = 0; k < 10; k++) { const left = k % 2 === 0, x = V.x + V.w * (left ? .02 + .12 * rnd(k) : .98 - .12 * rnd(k)), y = V.y + V.h * ((rnd(k + .5) + s * (.015 + .01 * rnd(k + 2))) % 1), r = V.h * (.03 + .04 * rnd(k + 1)) * (1 + .5 * D.kick), c = V.P.side(left ? 'l' : 'r', rnd(k)), gr = g.createRadialGradient(x, y, r * .6, x, y, r); gr.addColorStop(0, rgba(c, .3 * a)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } g.restore(); } },
        { id: 'wash', parts: true, name: 'Colour wash', group: 'pic', demo: [22, 36], see: 'Each part of the song tints the whole picture a little: cool when calm, pink in a drop.', by: 'the song’s parts', cost: 'light', hides: 'tints the whole picture',
            draw(g, D, a, V) { if (!PART_COL[D.part]) return; if (!V.real) g.globalCompositeOperation = 'soft-light'; g.fillStyle = rgba(PART_COL[D.part], (V.real ? .17 : .5) * a * clamp(D.partAge / 800, 0, 1)); g.fillRect(V.x, V.y, V.w, V.h); } },
        { id: 'sky', song: true, name: 'Skyline', group: 'ahead', demo: [30, 44], see: 'Small bars along the bottom dance with the sound: it starts in the middle and runs to both sides.', by: 'how loud the video’s sound is', cost: 'light', hides: 'a low row of bars',
            draw(g, D, a, V) { const n = 48, bw = V.w * .92 / n; for (let i = 0; i < n; i++) { const off = Math.abs(i - (n - 1) / 2), lv = src.sound(D.t - off * 28) * (.55 + .45 * rnd(i + 11)) * (1 - off / n), h = V.h * .12 * lv; g.fillStyle = rgba(V.P.s(lv * 1.5), .8 * a); g.fillRect(V.x + V.w * .04 + i * bw + 1, V.y + V.h * .97 - h, bw - 2, h); } } },
        // (1.216.0, the user: "remove the "treats" from everywhere and just have the one treat be a helper under effects") the hearts of 1.35.0, drawn from the time alone like the rest
        { id: 'hearts', eyes: true, name: 'Hearts', group: 'sides', size: true, demo: [12, 24], see: 'Neon hearts come in from the edges of the picture and beat twice, on a reveal.', by: 'what Beat saw when it watched the video', cost: 'light', hides: 'a little at the sides, for two seconds',
            draw(g, D, a, V) { const q = D.heart / 2000; if (!(q >= 0 && q < 1)) return; const at = Math.round((D.t - D.heart) / 10), n = 14, per = 2 * (V.w + V.h), m = Math.min(V.w, V.h), c = V.P.hi;
                const key = (...k) => { let i = 1; while (i < k.length - 1 && q > k[i][0]) i++; const [x, y] = k[i - 1], [z, w] = k[i], p = clamp((q - x) / (z - x), 0, 1); return y + (w - y) * (1 - (1 - p) * (1 - p)); };
                const go = key([0, 0], [.3, 1], [1, 1]), big = key([0, .4], [.3, 1], [.42, 1.3], [.52, 1], [.62, 1.3], [.75, 1], [1, .9]), al = key([0, 0], [.3, 1], [.75, 1], [1, 0]) * Math.min(1, a);
                g.beginPath(); g.rect(V.x, V.y, V.w, V.h); g.clip(); g.lineJoin = 'round';
                for (let i = 0; i < n; i++) { let s = (i + .25 + rnd(at + i * 3.7) * .5) / n * per, x, y, dx = 0, dy = 0; if (s < V.w) { x = s; y = 0; dy = 1; } else if ((s -= V.w) < V.h) { x = V.w; y = s; dx = -1; } else if ((s -= V.h) < V.w) { x = V.w - s; y = V.h; dy = -1; } else { x = 0; y = V.h - (s - V.w); dx = 1; }
                    const z = Math.max(12, m * (.035 + rnd(at + i * 5.3) * .015)) * sz(V), k = z / 24 * big, off = m * .1 * go - z * .6;
                    g.save(); g.translate(V.x + x + dx * off, V.y + y + dy * off); g.scale(k, k); g.translate(-12, -11); g.fillStyle = rgba(c, .12 * al); g.fill(HEART); g.strokeStyle = rgba(c, .3 * al); g.lineWidth = 6; g.stroke(HEART); g.strokeStyle = rgba(mixc(c, WHITE, .2), al); g.lineWidth = 1.8; g.stroke(HEART); g.restore(); } } },
    ];
    const BY = Object.fromEntries(FX.map(e => [e.id, e]));
    const GROUPS = [['spot', 'Circles'], ['ahead', 'What’s coming'], ['sides', 'At the sides'], ['pic', 'Moves the picture'], ['words', 'Words and counting'], ['moments', 'Rests and the end']];

    // ------------------------------------------------------------------ ready-made looks
    const LOOKS = [
        { id: 'today', name: 'Circle + Edges', say: 'the classic', mix: { ring: .9, edge: .8, flash: .6 } },
        { id: 'sides', name: 'Just the sides', say: 'the middle stays free', mix: { edge: .8, ripples: .9, corners: .5 } },
        { id: 'game', name: 'Rhythm game', say: 'you see every hit coming', mix: { rings: 1, beat: .9, brackets: .8, pips: .8 } },
        { id: 'runway', name: 'Runway', say: 'hits run around the frame', mix: { runway: 1, charge: 1, count: .9, edge: .35 } },
        { id: 'club', name: 'Club', say: 'the picture moves along', mix: { embers: .8, sweep: .8, punch: .8, lift: .7, edge: .6, leak: .7 } },
        { id: 'quiet', name: 'Barely there', say: 'two thin lines, one strip', mix: { strip: .9, posts: .8 } },
        { id: 'hard', name: 'Hard hits', say: 'for the wild ones', mix: { punch: 1, shake: .9, glitch: .6, brackets: 1, lines: .8, flash: .5 } },
        { id: 'slow', name: 'Slow burn', say: 'soft, warm, no rush', mix: { glow: .7, corners: .7, rest: 1, leak: .8, pulse: .8, lift: .5 } },
        { id: 'tell', name: 'Tell me', say: 'names and a countdown', mix: { words: 1, count: 1, strip: .9, pips: .7, charge: .8 } },
        { id: 'party', name: 'Fireworks', say: 'for the big moments', mix: { finale: 1, embers: .9, charge: 1, lines: .7, ripples: .8, edge: .7, rest: .8, punch: .6 } },
    ];
    const LOOK = Object.fromEntries(LOOKS.map(l => [l.id, l]));

    // ------------------------------------------------------------------ painting
    /** One picture: the effects in `mix` (id → how strong) at script time t, into g. o.rect = where the video's picture is (without it: the
     *  whole canvas with the made-up video, for the tray). Returns what the video itself should do (zoom, move, turn, colours). */
    function paint(g, W, H, t, mix, o = {}) {
        src = o.src || DEMO; PIC = o.base || VID.cv;
        try {
            const D = data(t), R = o.rect || { x: 0, y: 0, w: W, h: H }, P = palette(o.colour || 'steamy', o.follow, o.pic, o.mine), out = { scale: 1, dx: 0, dy: 0, sat: 1, bri: 1, rot: 0 };
            const V = { x: R.x, y: R.y, w: R.w, h: R.h - (o.inset || 0), W, H, u: Math.max(.34, R.h / 720), P, calm: !!o.calm, real: !!o.rect, out, spot: o.spot || [R.x + R.w * .5, R.y + R.h * .6], spotR: o.spotR, o: {} };
            const amt = e => clamp((mix[e.id] || 0) * (o.master ?? 1), 0, 1.6);
            const all = src, put = (e, a) => { V.o = o.opts?.[e.id] || {}; const f = NO_FROM.includes(e.id) ? 0 : V.o.from || 0; if (!(f > 0)) return e.draw(g, D, a, V);
                const k = FADES.includes(e.id) ? 1 : gate(all, f, D.t); if (k <= .004) return; src = strongOnly(all, f); try { e.draw(g, data(t), a * k, V); } finally { src = all; } };
            for (const e of FX) if (e.pre && amt(e) > .004) put(e, amt(e));
            if (!o.rect) { g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.translate(W / 2 + out.dx, H / 2 + out.dy); g.rotate(out.rot); g.scale(out.scale, out.scale); if (out.sat !== 1 || out.bri !== 1) g.filter = `saturate(${clamp(out.sat, 0, 3).toFixed(2)}) brightness(${clamp(out.bri, .5, 1.5).toFixed(2)})`; g.drawImage(PIC, -W / 2, -H / 2, W, H); g.restore(); }
            for (const e of FX) { const a = amt(e); if (a <= .004 || e.pre || o.rect && e.old) continue; g.save(); put(e, a); g.restore(); }
            return out;
        } finally { src = DEMO; PIC = VID.cv; }
    }

    // ------------------------------------------------------------------ the tray's small moving pictures: about 30 a second, only while they show
    const tiles = []; let raf = 0, clock = 0, lastNow = 0;
    function frame(now) {
        raf = 0; if (!tiles.length) return; raf = requestAnimationFrame(frame);
        const dt = now - (lastNow || now - 34); if (dt < 30) return; lastNow = now; clock += Math.min(100, dt); vidRender(clock);
        for (const v of tiles) {
            if (v.seen === false || !v.cv.isConnected) continue;
            const W = v.cv.clientWidth, H = v.cv.clientHeight; if (!W || !H) continue; if (v.cv.width !== W || v.cv.height !== H) { v.cv.width = W; v.cv.height = H; }
            const g = v.cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
            paint(g, W, H, v.loop[0] * 1000 + clock % ((v.loop[1] - v.loop[0]) * 1000), v.mix, v.opts());
        }
    }
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) { const v = tiles.find(x => x.cv === e.target); if (v) v.seen = e.isIntersecting; } }) : null;
    function tile(cv, mix, loop, opts) { tiles.push({ cv, mix, loop, opts }); io?.observe(cv); if (!raf) raf = requestAnimationFrame(frame); }
    /** some small pictures at once, for a page that has its own clock (steamyhome's story) */
    function some(list, now) { vidRender(now); for (const [cv, mix, loop] of list) { const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) continue; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); paint(g, W, H, loop[0] * 1000 + now % ((loop[1] - loop[0]) * 1000), mix); } }
    function dropTiles() { for (const v of tiles.splice(0)) io?.unobserve(v.cv); }

    /** the made-up video's next picture, for a page with a clock of its own */
    const clouds = t => vidRender(t);
    return { SHOW, clouds, gate, NO_FROM, FX, BY, GROUPS, palette, hex, LOOKS, LOOK, PART_NAME, PAIRS, PAIR_NAME, paint, tile, some, dropTiles };
})();
