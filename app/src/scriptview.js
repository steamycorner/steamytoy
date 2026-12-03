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
/** 1.3.2 – the same half time as engine.rs half_time: hits closer than 0.85 / max_rate s after the last kept one are
 *  taken out (flat at the lower dip); every kept hit stays where it was */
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
        let last = null;
        peaks.forEach((pk, k) => {
            const before = low(k === 0 ? 0 : peaks[k - 1], pk), after = low(pk, k + 1 < peaks.length ? peaks[k + 1] : a.length - 1);
            if (a[pk][1] - Math.max(a[before][1], a[after][1]) < 12) return;
            if (last != null && a[pk][0] - last < minGap) { const fl = Math.min(a[before][1], a[after][1]); for (let i = before + 1; i < after; i++) out[i][1] = fl; }
            else last = a[pk][0];
        });
    }
    thinMemo = { pts: a, rate, out };
    return out;
}
/** own (1.8.0): these settings instead of the ones that play, without the toy's own limits – for a version that's saved */
function vibeLevels(pts, from, to, step, own) {
    if (!own && toyKind() === 'vibrate' && (tset().max_rate || 0) > 0) pts = thinForRate(pts, tset().max_rate);   // (1.3.2)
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
    let sm = 0;
    // warm up the smoothing for 3 s before the visible part, so the picture doesn't start at 0.
    // The 10 ms steps sit on the video's own clock (not on the moving view): narrow parts land on the same
    // samples every frame and keep their height while the timeline moves – no flicker.
    const st = Math.max(1, step | 0) * 10, end = Math.ceil(to / st) * st;
    for (let tt = Math.floor((from - 3000) / 10) * 10; tt <= end; tt += 10) {
        let raw = 0, moving = false;
        if (tt >= first && tt <= last && !(p.skip_holds !== false && holds.some(h => tt >= h[0] && tt < h[1] && h[1] - h[0] >= holdMin))) {
            const i = seg(tt), [t0, p0] = pts[i], [t1, p1] = pts[Math.min(i + 1, pts.length - 1)];
            const dt = Math.max(1, t1 - t0), full = p.speed_fit !== false ? topSpeed(pts) : FULL_VIBE_SPEED;
            const speed = dt > 4000 || i + 1 >= pts.length ? 0 : Math.min(1, Math.abs(p1 - p0) / dt * 1000 / full);
            let pos = i + 1 < pts.length ? p0 + (p1 - p0) * ((tt - t0) / Math.max(1, t1 - t0)) : p0;
            if (p.fill_range) pos = fillPos(pos, posRange(pts));
            const line = p.invert ? 1 - pos / 100 : pos / 100;
            raw = p.follow === 'speed' ? speed : p.follow === 'both' ? Math.max(line, speed) : line;
            moving = true;
        }
        if ((p.quiet_below || 0) > 0 && raw < Math.min(.5, p.quiet_below)) raw = 0;   // quiet_cut in engine.rs
        let tgt = contrastOf(Math.pow(raw, exp), p.contrast || 0) * strength;
        if ((p.pulse || 0) > 0 && tgt > .55) tgt *= 1 - Math.min(1, p.pulse) * .45 * (.5 + .5 * Math.sin(tt / 1000 * Math.PI * 2 * 4));
        if (moving && (p.base_level || 0) > 0) tgt = Math.max(tgt, Math.min(.3, p.base_level));
        sm += (tgt - sm) * (p.follow === 'speed' && tgt > sm ? Math.min(1, a * 6) : a);   // speed: rise at once, fade smoothly
        if (tt > from - st && Math.round(tt / 10) % (st / 10) === 0) out.push([tt, Math.max(0, Math.min(cap, sm))]);
    }
    return out;
}
// same curves as shape_ease in engine.rs
function shapeEase(shape, up, f) {
    if (shape === 'round') return (1 - Math.cos(Math.PI * f)) / 2;
    if (shape === 'peak') return up ? f * f : 1 - (1 - f) * (1 - f);
    return f;
}
/** The video repeats: the script drawn as a ring – the round before and the next round beside this one, so its end runs
 *  into its start, as the engine plays it (0.28.23, user: "it is still not a clean loop … look where it starts and
 *  where it ends"). A script longer than the video (or no repeat) stays as it is. */
function ringPoints(pts, from, to) {
    const v = video(), L = v.loop && isFinite(v.duration) ? v.duration * 1000 : 0;
    if (L < 1000 || !pts.length || pts[0][0] < 0 || pts[0][0] >= L || pts[pts.length - 1][0] > L + 500) return pts;
    if (pts[pts.length - 1][0] > L) pts = pts.filter(x => x[0] <= L);   // (as ring_of in engine.rs)
    const out = [];
    for (let k = Math.floor((from - 3000) / L) - 1; k * L <= to + L; k++) for (const [t, p] of pts) out.push([t + k * L, p]);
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
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params });
        }
        if (svWaveData.key === c.info.key) { svWaveData.low = r?.wave_low || null; svWaveData.full = r?.wave_full || null; }
    } catch (_) {}
    svWaveData.busy = false;
}
// ---- 1.3.22 – the script view's layers (user: "Let's also be able to toggle all the things in the wave viewer. And change
// transparency of them and the background"): each one on / off and how strong, the background's strength, and the
// script view over the picture (then the background's strength shows the video through)
const SV_LAYERS = [['area', 'The vibration'], ['line', 'The script line'], ['sound', 'The sound'], ['bodies', "The bodies' movement"], ['lanes', 'The AI line on top (with AI view)'], ['guides', 'Guides – 100 %, quiet below, start / end']];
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
    m.innerHTML = `<div class="svm-h"><span>Script view</span><button class="svm-reset">Back to the default</button></div>${withShow ? pbSw('show', 'Show the script', !!S.playback.show_script) + '<i class="svm-sep"></i>' : ''}${SV_LAYERS.map(([k, l]) => row(k, l)).join('')}
        <i class="svm-sep"></i><div class="svm-r" data-k="bg"><i></i><span>Background</span><input type="range" min="0" max="100" value="${Math.round(svL.bg * 100)}"><em>${Math.round(svL.bg * 100)} %</em></div>
        <div class="svm-r${svL.over ? '' : ' off'}" data-k="over"><i class="sw${svL.over ? ' on' : ''}"></i><span>Over the picture</span><span></span><span></span></div>`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => { if (k === 'show') { setReveal(!S.playback.show_script, true); svLMenu(m, withShow); return; } if (k === 'over') svL.over = !svL.over; else if (k === 'sound') $('#sv-wave')?.click(); else svL[k].on = !svL[k].on; svLSave(); svLMenu(m, withShow); };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'bg') svL.bg = v; else svL[k].a = v; r.querySelector('em').textContent = rg.value + ' %'; svLSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { const o = svL.over; svL = SV_DEF(); svL.over = o; svLSave(); svLMenu(m, withShow); };
    if (m.id === 'pb-menu') pbMenuPlace();
}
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
    // steamygrind: the story (scenes, reveals, turns) on top – the vibration under it
    const grindV = actK(), genV = $('#v-fun').dataset.kind === 'gen';
    const story = grindV && !genV && cur.auto?.ai_seen?.length ? grindStory(cur.auto) : null;
    const leads = genV ? cur.autoMap?.leads || null : null;
    // steamytoy Pro, steamybeat: the clips the AI described (their strength) on top
    const clipLane = !grindV && isPro() && cur.auto?.ai_clips?.length ? true : false;
    // (1.13.0, user: "the above the script belongs with ai view") only with AI view on – else the script has the space
    const aiLine = aiView && svL.lanes.on;
    const topH = aiLine && (story || clipLane || leads?.length) ? (czHas('ai') ? 17 : 32) * dpr : 0;   // (censored: no dots, so no second line)
    const from = now - svSpan * .3, to = now + svSpan * .7, X = t => (t - from) / (to - from) * w, Y = p => h - 4 * dpr - p / 100 * (h - 8 * dpr - topH);
    const pts = ringPoints(cur.script.points, from, to);
    // the sound behind the script (1.0.0, user: "an option to also have the waveform visible in steamygen – but it needs
    // to look good"): the bass (violet) and everything (soft pink), mirrored around the middle, under the script – on
    // repeat it goes round with the video
    if (svWave && svWaveData.key === cur.info?.key && svWaveData.full?.length) {
        g.globalAlpha = svL.sound.a;
        const vv = video(), L = vv.loop && isFinite(vv.duration) && vv.duration >= 1 ? vv.duration * 1000 : 0;
        const mid = Y(50), half = (Y(0) - Y(100)) / 2 * .92 * (svL.sound.h ?? 1), step = Math.max(1, Math.round(dpr));
        for (const [arr, col, k] of [[svWaveData.full, 'rgba(255,61,242,.11)', 'all'], [svWaveData.low, 'rgba(123,44,255,.30)', 'bass']]) {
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
    if (toyKind() === 'vibrate') {
        const lv = vibeLevels(pts, from, to, Math.max(2, Math.round(svSpan / 5000)));
        if (lv.length && svL.area.on) {
            g.globalAlpha = svL.area.a;
            g.beginPath(); g.moveTo(X(lv[0][0]), h);
            lv.forEach(([tt, l]) => g.lineTo(X(tt), Y(l * 100)));
            g.lineTo(X(lv[lv.length - 1][0]), h); g.closePath();
            // "The line": pink fading to violet · "The speed": cyan fading to blue – you see at a glance which one plays
            const spd = cur.settings?.follow === 'speed', both = cur.settings?.follow === 'both';
            const grad = g.createLinearGradient(0, 0, 0, h);
            if (both) { grad.addColorStop(0, 'rgba(181,140,255,.6)'); grad.addColorStop(1, 'rgba(57,243,255,.2)'); }
            else if (spd) { grad.addColorStop(0, 'rgba(57,243,255,.55)'); grad.addColorStop(1, 'rgba(40,90,255,.25)'); }
            else if (leads?.length) { g.fillStyle = leadGrad(g, leads, X, w, .5); g.fill(); g.fillStyle = 'rgba(0,0,0,0)'; }   // steamygen: the leader's colour
            else if ($('#v-fun').dataset.kind === 'grind') { grad.addColorStop(0, 'rgba(255,181,71,.62)'); grad.addColorStop(1, 'rgba(255,106,61,.26)'); }   // steamygrind: amber
            else { grad.addColorStop(0, 'rgba(255,61,242,.62)'); grad.addColorStop(1, 'rgba(155,59,255,.28)'); }
            g.fillStyle = grad; g.fill();
            // the outline only where it vibrates (no flat line along the bottom)
            g.beginPath(); let pen = false;
            lv.forEach(([tt, l]) => { if (l < .005) { pen = false; return; } pen ? g.lineTo(X(tt), Y(l * 100)) : g.moveTo(X(tt), Y(l * 100)); pen = true; });
            g.strokeStyle = both ? '#b58cff' : spd ? '#39f3ff' : leads?.length ? leadGrad(g, leads, X, w, 1) : $('#v-fun').dataset.kind === 'grind' ? '#ffb547' : '#ff3df2'; g.lineWidth = 1.8 * dpr; g.stroke();
            g.globalAlpha = 1;
        }
        // 100 % and the most it really plays here (Strength × the toy's max vibration) – the area can't go higher, and a
        // script hit at 100 % looked like 60 % without saying why (0.28.17)
        if (svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const ep = engineParams() || {}, real = Math.min(tset().max_vibe ?? 1, ep.strength ?? .8);
            g.font = `${9.5 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
            const y100 = Math.round(Y(100)) + .5;
            g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(0, y100); g.lineTo(w, y100); g.stroke();
            g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText('100 %', w - 6 * dpr, y100 + 11 * dpr);
            if (real < .995) {
                const y = Math.round(Y(real * 100)) + .5, st = ep.strength ?? .8, mx = tset().max_vibe ?? 1;
                g.save(); g.setLineDash([2 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
                g.fillStyle = 'rgba(255,255,255,.6)';
                g.fillText(`your max ${Math.round(real * 100)} % · ${st <= mx ? `Strength ${Math.round(st * 100)} %` : `toy max ${Math.round(mx * 100)} %`}`, w - 6 * dpr, y - 4 * dpr);
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
        // (1.4.4) the funscript's bookmarks – a thin amber line with its name
        const bms = cur.script?.bookmarks;
        if (bms?.length) {
            g.font = `600 ${9.5 * dpr}px Segoe UI, sans-serif`;
            for (const [nm, s] of bms) { const x = Math.round(X(s * 1000)) + .5; if (x < 0 || x > w) continue;
                g.strokeStyle = 'rgba(255,181,71,.7)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(x, topH); g.lineTo(x, h); g.stroke();
                g.fillStyle = 'rgba(255,181,71,.95)'; g.fillText('⚑ ' + (nm || 'bookmark'), x + 4 * dpr, topH + 11 * dpr); }
        }
        // Quiet below: a dashed line where the toy switches off
        const qb = engineParams()?.quiet_below || 0;
        if (qb > 0 && svL.guides.on) {
            g.globalAlpha = svL.guides.a;
            const y = Math.round(Y(qb * 100)) + .5;
            g.save(); g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1 * dpr;
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore();
            g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `${10 * dpr}px Inter, Segoe UI, sans-serif`;
            g.fillText(`quiet below ${Math.round(qb * 100)} %`, 6 * dpr, y - 4 * dpr);
            g.globalAlpha = 1;
        }
    }
    // with a stroker and Stroke shape round / peak, longer strokes are drawn on the same curve the toy follows
    const shape = toyKind() === 'stroke' ? (engineParams()?.stroke_shape || 'straight') : 'straight';
    // steamygrind on a vibrator: the area is the script – its line only while hovering
    const showLine = !grindV || svHover || toyKind() !== 'vibrate';
    g.strokeStyle = grindV && toyKind() !== 'vibrate' ? '#ffb547' : grindV ? 'rgba(180,178,189,.7)' : '#b4b2bd'; g.lineWidth = 1.5 * dpr; g.lineJoin = 'round'; g.beginPath();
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
    if (showLine && svL.line.on) { g.globalAlpha = svL.line.a; g.stroke(); g.globalAlpha = 1; }
    if (aiLine) {
        g.globalAlpha = svL.lanes.a;
        if (story) drawStoryLane(g, story, X, w, dpr, from, to);
        else if (leads?.length) drawLeadLane(g, cur.auto, leads, X, w, dpr, from, to);
        else if (clipLane) drawClipLane(g, cur.auto, X, w, dpr, from, to);
        g.globalAlpha = 1;
    }
    // steamytoy Pro: where the AI saw nudity – a pink strip along the top (older scripts without the story only)
    const nu = grindV ? cur.auto?.nudity : null, seenA = grindV ? cur.auto?.ai_seen : null;
    if (!story && !leads?.length && (seenA?.length || nu?.length) && aiLine) {
        const sh = 6 * dpr, s0 = Math.max(0, Math.floor(from / 1000)), s1 = Math.ceil(to / 1000);
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, w, sh);
        g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
        let lastTxt = '', lastX = -1e9;
        for (let s = s0; s <= s1; s++) {
            const parts = seenA?.[s] ? seenA[s].split('+') : [];
            const x = X(s * 1000), xw = Math.max(1, X((s + 1) * 1000) - x);
            if (parts.length) {
                // one colour lane per body part it saw that second
                parts.forEach((pt, k) => { g.fillStyle = AI_COL[pt] || '#fff'; g.fillRect(x, k * sh / parts.length, xw, sh / parts.length); });
                const txt = parts.join(' + ');
                if (txt !== lastTxt && x - lastX > 70 * dpr && svSpan <= 30000) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(txt, x + 2 * dpr, sh + 11 * dpr); lastX = x; }
                lastTxt = txt;
            } else {
                lastTxt = '';
                if (!seenA?.length && nu?.[s] >= .05) { g.fillStyle = `rgba(255,61,140,${(.25 + .75 * Math.min(1, nu[s])).toFixed(2)})`; g.fillRect(x, 0, xw, sh); }
            }
        }
    }
    // the bodies' movement the AI tracked (cyan) – user: "The blue line is bodies? why is it so weird?". It was scaled to
    // the biggest swing in view (a still moment's jitter filled the height) and ran on across every cut (each clip is
    // tracked on its own). Now: one scale for the whole video, broken at cuts, and in steamygen only where the bodies
    // play – as strong as their share (none in the music's parts)
    const thr = grindV && (svHover || !story) ? cur.auto?.thrust : null;
    if (thr?.length > 1 && svL.bodies.on) {
        g.globalAlpha = svL.bodies.a;
        if (!thr._ref) { const v = thr.map(Math.abs).filter(x => x > 1e-4).sort((x, y) => x - y); thr._ref = Math.max(.02, v[Math.floor(v.length * .95)] || .02); }
        const k0 = Math.max(0, Math.floor(from / 50)), k1 = Math.min(thr.length - 1, Math.ceil(to / 50));
        const cuts = cur.auto?.cuts || [], share = t => { if (!leads?.length) return 1; const l = leads.find(x => t >= x[0] && t < x[1]) || leads[leads.length - 1]; return leadMix(l).w; };
        const midY = topH + (h - topH) / 2, amp = (h - topH) * .4;
        let open = false, alpha = -1, ci = cuts.findIndex(c => c > k0 * 50);
        const flush = () => { if (open) { g.strokeStyle = `rgba(57,243,255,${(.65 * alpha).toFixed(2)})`; g.lineWidth = 1.2 * dpr; g.stroke(); } open = false; };
        for (let k = k0; k <= k1; k++) {
            const t = k * 50, a = Math.round(share(t) * 10) / 10;
            const cut = ci >= 0 && ci < cuts.length && cuts[ci] <= t;
            if (cut) { while (ci < cuts.length && cuts[ci] <= t) ci++; flush(); }
            if (a <= 0) { flush(); continue; }
            if (a !== alpha) { flush(); alpha = a; }
            const x = X(t), y = midY - clamp(thr[k] / thr._ref, -1.2, 1.2) * amp;
            if (!open) { g.beginPath(); g.moveTo(x, y); open = true; } else g.lineTo(x, y);
        }
        flush();
        g.fillStyle = 'rgba(57,243,255,.75)'; g.font = `600 ${9 * dpr}px Segoe UI, sans-serif`; g.textAlign = 'right';
        if (aiView && h - topH > 70 * dpr) g.fillText(`bodies' movement${moveLabel(cur.auto?.thrust_src) ? ' · ' + moveLabel(cur.auto?.thrust_src) : ''}`, w - 6 * dpr, h - 6 * dpr); g.textAlign = 'left';
        g.globalAlpha = 1;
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
                g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = t === a ? 'left' : 'right';
                g.fillText(label, x + (t === a ? 5 : -5) * dpr, h - 6 * dpr);
            }
            g.textAlign = 'left'; g.globalAlpha = 1;
        }
    }
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(Math.round(X(now)), 0, Math.max(1, dpr), h);
}
// Drag the script view sideways to move through the video – like pulling the line itself:
// drag left = further into the video. The view shows 10 s, so its full width = 10 s.
// While dragging, the video pauses (the toy rests) and plays on afterwards if it was playing.
// ---- 0.25.0: zoom (mouse wheel, − / +) and height (drag the top edge), both remembered
let svSpan = clamp(+localStorage.getItem('st-sview-span') || 10000, 3000, 60000);
let svMouse = null;   // where the mouse is on it (the AI line's dots say their name)
let svHover = false;   // steamygrind: the script line and the bodies' movement only while the mouse is on the view
function applyKeyHints() { $('.app')?.classList.toggle('show-keys', !!S?.playback?.show_keys); }
function svSetSpan(ms) {
    svSpan = clamp(Math.round(ms / 500) * 500, 3000, 60000);
    try { localStorage.setItem('st-sview-span', svSpan); } catch (_) {}
    const sp = $('#sv-span'); if (sp) sp.textContent = (svSpan / 1000) + ' s';
    drawScriptView();
}
function svApplySize() {
    const h = clamp(+localStorage.getItem('st-sview-h') || 64, 40, 300);
    $('#scriptview').style.height = h + 'px';
    svSetSpan(svSpan);
}
function bindScriptZoom() {
    const el = $('#scriptview'), grip = $('#sv-grip');
    el.addEventListener('mouseenter', () => { svHover = true; drawScriptView(); });
    el.addEventListener('mouseleave', () => { svHover = false; svMouse = null; drawScriptView(); });
    el.addEventListener('mousemove', e => { const r = $('#sview').getBoundingClientRect(); svMouse = [e.clientX - r.left, e.clientY - r.top]; if (aiView && video().paused && svMouse[1] < 40) drawScriptView(); });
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
    grip.addEventListener('dblclick', e => { e.stopPropagation(); el.style.height = '64px'; try { localStorage.setItem('st-sview-h', 64); } catch (_) {} drawScriptView(); });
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
        drag = { x: e.clientX, t: v.currentTime, playing: !v.paused && !v.ended, target: v.currentTime };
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
        if (d.playing) v.play().catch(() => {});
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
}
