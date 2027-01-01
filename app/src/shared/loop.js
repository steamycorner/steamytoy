// 1.14.0 – a repeating clip without a gap (user: "we need to fix the loops. They do not really work, not in the player …").
// The browser repeats a video by jumping back to its start: the decoder starts again, picture and sound stall for a
// moment, and where the sound is a little longer than the picture, the last picture stands still until it's over.
// Here the clip is never repeated at all: its MP4 gets a new table of contents that lists the same pictures and sounds
// again and again, for about an hour. The data is in memory once: the blob just names it once per round. For the decoder it's one long video without a seam.
// One round is exactly as long as the picture. The sound's packets are picked by time in every round, so it never drifts.
// 1.14.1: every round has its own place in the blob, the places only go forward – Chromium throws away sound that comes
// from further back than the sound before (from the second round on it was silent).
// player.js makes currentTime and duration those of one round, so nobody else has to know.

const LOOP_HOUR = 3600, LOOP_MAX = 260000;   // how long it gets (s), and at most this many pictures

/** the MP4 in `buf` (ArrayBuffer) as rounds: { head: Uint8Array, L: one round in s, rounds, blob(file) } –
 *  blob() puts it together: the head, then the file's picture and sound once per round –
 *  or null, with loopMp4.why, when it isn't a plain MP4 / MOV */
function loopMp4(buf) {
    loopMp4.why = '';
    const no = w => { loopMp4.why = w; return null; };
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    const kind = p => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
    const boxes = (a, e) => {
        const out = [];
        while (a + 8 <= e) {
            let size = dv.getUint32(a), h = 8; if (size === 1) { size = Number(dv.getBigUint64(a + 8)); h = 16; } else if (size === 0) size = e - a;
            if (size < h || a + size > e) break;
            out.push({ t: kind(a + 4), a, b: a + h, e: a + size }); a += size;
        }
        return out;
    };
    const one = (x, t) => x && boxes(x.b, x.e).find(y => y.t === t), raw = x => u8.subarray(x.a, x.e);
    const top = boxes(0, buf.byteLength), moov = top.find(x => x.t === 'moov'), ftyp = top.find(x => x.t === 'ftyp');
    if (!moov) return no('no MP4'); if (top.some(x => x.t === 'moof')) return no('in fragments');
    const u32 = dv.getUint32.bind(dv), mvhd = one(moov, 'mvhd'); if (!mvhd) return no('no header');
    const track = want => {
        for (const trak of boxes(moov.b, moov.e).filter(x => x.t === 'trak')) {
            const mdia = one(trak, 'mdia'), hdlr = one(mdia, 'hdlr'); if (!hdlr || kind(hdlr.b + 8) !== want) continue;
            const minf = one(mdia, 'minf'), stbl = one(minf, 'stbl'), mdhd = one(mdia, 'mdhd'); if (!stbl || !mdhd) continue;
            const g = t => one(stbl, t), stsz = g('stsz'), stsc = g('stsc'), stts = g('stts'), co = g('stco') || g('co64'), big = !g('stco'); if (!stsz || !stsc || !stts || !co) continue;
            const ts = u32(mdhd.b + (u8[mdhd.b] === 1 ? 20 : 12)), fix = u32(stsz.b + 4), n = u32(stsz.b + 8); if (!n || !ts) continue;
            const size = new Uint32Array(n); for (let i = 0; i < n; i++) size[i] = fix || u32(stsz.b + 12 + i * 4);
            const off = new Float64Array(n), chunks = u32(co.b + 4), m = u32(stsc.b + 4); let i = 0;
            for (let c = 0, k = 0; c < chunks && i < n; c++) {
                while (k + 1 < m && u32(stsc.b + 8 + (k + 1) * 12) <= c + 1) k++;
                let o = big ? Number(dv.getBigUint64(co.b + 8 + c * 8)) : u32(co.b + 8 + c * 4);
                for (let q = u32(stsc.b + 12 + k * 12); q > 0 && i < n; q--) { off[i] = o; o += size[i++]; }
            }
            if (i < n) continue;
            const runs = (x, sign) => { const v = []; if (x) for (let k = 0, c = u32(x.b + 4); k < c; k++) v.push([u32(x.b + 8 + k * 8), sign ? dv.getInt32(x.b + 12 + k * 8) : u32(x.b + 12 + k * 8)]); return v; };
            const stss = g('stss'), keys = stss && Array.from({ length: u32(stss.b + 4) }, (_, k) => u32(stss.b + 8 + k * 4));
            // the edit list: where in the track it starts (the sound's run-in, the pictures' order)
            const elst = one(one(trak, 'edts'), 'elst'), ed = [];
            if (elst) for (let k = 0, c = u32(elst.b + 4), v1 = u8[elst.b] === 1, p = elst.b + 8; k < c; k++, p += v1 ? 20 : 12)
                ed.push(v1 ? [Number(dv.getBigUint64(p)), Number(dv.getBigInt64(p + 8))] : [u32(p), dv.getInt32(p + 4)]);
            const real = ed.filter(x => x[1] >= 0);
            return { trak, mdia, hdlr, minf, stbl, mdhd, ts, n, size, off, stts: runs(stts), ctts: runs(g('ctts'), true), cv: g('ctts') ? u8[g('ctts').b] : 0, keys, start: real[0]?.[1] || 0, cut: real.length > 1, seg: real[0]?.[0] || 0 };
        }
        return null;
    };
    const V = track('vide'), A = track('soun'); if (!V) return no('no picture');
    const mts = u32(mvhd.b + (u8[mvhd.b] === 1 ? 20 : 12)), D = V.stts.reduce((s, x) => s + x[0] * x[1], 0), L = D / V.ts;
    if (V.cut || A?.cut) return no('cut together with an edit list'); if (V.keys && V.keys[0] !== 1) return no('starts without a full picture');
    if (V.seg && V.seg / mts < L - V.start / V.ts - .1) return no('only a part of it is shown');
    if (!(L >= .4)) return no('too short');
    const rounds = Math.max(2, Math.min(Math.ceil(LOOP_HOUR / L), Math.floor(LOOP_MAX / V.n))), total = rounds * L;

    // ---- the sound: which packet plays when
    let as = null, ar = null, ad = 0;
    if (A) {
        // (a packet's length: the most common one. Some files write it a little uneven – that's rounding, the packets are all alike)
        const by = new Map(); let sum = 0; for (const [c, d] of A.stts) { by.set(d, (by.get(d) || 0) + c); sum += c * d; }
        ad = A.ts < 8000 ? sum / A.n : [...by].sort((x, y) => y[1] - x[1])[0][0];
        if (!(ad > 0) || Math.abs(sum - A.n * ad) / A.ts > .06) return no('the sound is uneven');
        const have = (A.n * ad - A.start) / A.ts; if (have < L - .08) return no(`the sound is ${(L - have).toFixed(2)} s shorter`);
        const m = Math.ceil((total * A.ts + A.start) / ad); as = new Uint32Array(m); ar = new Uint32Array(m);
        for (let i = 0; i < m; i++) { const T = (i * ad - A.start) / A.ts, r = Math.min(rounds - 1, Math.max(0, Math.floor(T / L))), u = T - r * L; ar[i] = r; as[i] = Math.min(A.n - 1, Math.max(0, Math.round((u * A.ts + A.start) / ad))); }
    }

    // the part of the file that has picture and sound: only that comes again every round, so it's read in one go
    let lo = Infinity, hi = 0; for (const T of A ? [V, A] : [V]) for (let i = 0; i < T.n; i++) { lo = Math.min(lo, T.off[i]); hi = Math.max(hi, T.off[i] + T.size[i]); }
    if (hi > buf.byteLength) return no('it ends too early'); const part = hi - lo;

    // ---- write it
    const bytes = (...p) => { const n = p.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let k = 0; for (const x of p) { o.set(x, k); k += x.length; } return o; };
    const words = (n, f) => { const o = new Uint8Array(n * 4), d = new DataView(o.buffer); f((k, v) => d.setUint32(k * 4, v >>> 0)); return o; };
    const box = (t, ...p) => { const b = bytes(...p), h = words(2, w => w(0, b.length + 8)); for (let k = 0; k < 4; k++) h[4 + k] = t.charCodeAt(k); return bytes(h, b); };
    const list = rows => words(2 + rows.length * 2, w => { w(1, rows.length); rows.forEach((r, k) => { w(2 + k * 2, r[0]); w(3 + k * 2, r[1]); }); });
    const times = r => { const a = r.reduce((s, x) => { const l = s[s.length - 1]; if (l && l[1] === x[1]) l[0] += x[0]; else s.push([...x]); return s; }, []); if (a.length === 1) return list([[a[0][0] * rounds, a[0][1]]]); const o = []; for (let k = 0; k < rounds; k++) o.push(...a); return list(o); };
    // lengths always in 64 bits: some files count in such small steps that an hour doesn't fit into 32 (they ended after a second)
    const wide = v => [Math.floor(v / 4294967296), v % 4294967296];
    const timed = (x, mid, dur) => {   // mvhd, tkhd, mdhd with a new length. mid: how many words stand between the dates and the length
        const o = raw(x), h = x.b - x.a, v1 = o[h] === 1, d = v1 ? 8 : 4, q = h + 4 + 2 * d, e = q + mid * 4;
        const flags = o.slice(h, h + 4); flags[0] = 1;
        return box(x.t, flags, v1 ? o.subarray(h + 4, q) : words(4, w => { w(1, u32(x.b + 4)); w(3, u32(x.b + 8)); }), o.subarray(q, e), words(2, w => wide(Math.round(dur)).forEach((v, k) => w(k, v))), o.subarray(e + d));
    };
    // (1.187.0: the sizes, by far the longest list together with the places, are written once and not once per make(); shift null = only how long it gets)
    const szs = new Map(), sizes = (T, count, pick) => { if (!szs.has(T)) szs.set(T, box('stsz', words(3 + count, w => { w(2, count); for (let i = 0; i < count; i++) w(3 + i, T.size[pick(i)]); }))); return szs.get(T); };
    const trak = (T, count, pick, round, stts, more, shift) => box('trak',
        timed(one(T.trak, 'tkhd'), 2, total * mts),
        box('edts', box('elst', words(7, w => { w(0, 0x1000000); w(1, 1); [...wide(Math.round(total * mts)), ...wide(T.start), 0x10000].forEach((v, k) => w(2 + k, v)); }))),
        box('mdia', timed(T.mdhd, 1, total * T.ts + T.start), raw(T.hdlr),
            box('minf', ...boxes(T.minf.b, T.minf.e).filter(x => x.t !== 'stbl').map(raw),
                box('stbl', raw(one(T.stbl, 'stsd')), box('stts', stts), ...more,
                    box('stsc', words(5, w => { w(1, 1); w(2, 1); w(3, 1); w(4, 1); })),
                    sizes(T, count, pick),
                    box('co64', words(2 + count * 2, w => { if (shift == null) return; w(1, count); for (let i = 0; i < count; i++) { const o = T.off[pick(i)] - lo + shift + round(i) * part; w(2 + i * 2, Math.floor(o / 4294967296)); w(3 + i * 2, o % 4294967296); } }))))));
    const nv = V.n * rounds, more = [];
    if (V.ctts.length) { const c = times(V.ctts); c[0] = V.cv; more.push(box('ctts', c)); }
    if (V.keys) more.push(box('stss', words(2 + V.keys.length * rounds, w => { w(1, V.keys.length * rounds); let q = 2; for (let k = 0; k < rounds; k++) for (const x of V.keys) w(q++, x + k * V.n); })));
    const vt = times(V.stts), at = A && (Number.isInteger(ad) ? list([[as.length, ad]]) : list(Array.from(as, (_, i) => [1, Math.round((i + 1) * ad) - Math.round(i * ad)])));
    const make = shift => bytes(ftyp ? raw(ftyp) : box('ftyp', new TextEncoder().encode('isom\0\0\0\0isom')),
        box('moov', timed(mvhd, 1, total * mts),
            trak(V, nv, i => i % V.n, i => Math.floor(i / V.n), vt, more, shift), ...(A ? [trak(A, as.length, i => as[i], i => ar[i], at, [], shift)] : [])));
    // (that part goes behind it once per round, as one block of data)
    const len = make(null).length + 16, all = part * rounds + 16;
    const head = bytes(make(len), words(4, w => { w(0, 1); w(1, 0x6d646174); w(2, Math.floor(all / 4294967296)); w(3, all % 4294967296); }));
    return { head, L, rounds, lo, hi, blob: loopBlob({ head, rounds, lo, hi }) };
}
function loopBlob({ head, rounds, lo, hi }) { return file => new Blob([head, ...Array(rounds).fill(file.slice(lo, hi))], { type: 'video/mp4' }); }
