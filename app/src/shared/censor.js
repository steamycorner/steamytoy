'use strict';
/* censored mode – for pictures you can show anyone */

// ------------------------------------------------------------------ censored mode (SFW screenshots)
// How strong: grows with the covered area – √(width × height) × 0.06, at least 10 px – times the strength you picked.
// 1.4.15 (user: "a more costumizable censore mode, where you can choose how strong, where and so on"): the look (blur,
// pixels, cover), strength and colours are one CSS filter per covered element (--czf), what's covered are classes on #app.
// "Only boxes": boxes drawn on a paused picture – they belong to that one frame; as soon as it plays or jumps, or another
// video opens, the whole picture is covered again (nothing uncovered slips through while you don't look).
const CZ_DEF = { on: false, names: true, look: 'pixel', strength: 100, color: 'real', player: true, pictures: true, folders: true, ai: true, area: 'all', faces: false, key: 'Ctrl+Shift+D', toggle_key: 'Ctrl+D', key_moved: false, fb_key: 'F19', wins: {}, win_dark: 0 };
const czHas = k => !!S?.censor?.on && S.censor[k] !== false;
const czName = n => czHas('names') ? 'a video' : n;   // (for messages: they can't be blurred in the middle)
/** the SVG filters: one mosaic per block size, and the steamy colours (dark violet → violet → magenta → amber) */
function czSvg() {
    let s = $('#cz-svg');
    if (!s) {
        s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'cz-svg'; s.setAttribute('width', 0); s.setAttribute('height', 0); s.style.position = 'absolute';
        s.innerHTML = `<filter id="cz-steamy" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="table" tableValues=".03 .3 .8 1 1"/><feFuncG type="table" tableValues=".02 .1 .2 .55 .85"/><feFuncB type="table" tableValues=".06 .7 .85 .45 .6"/></feComponentTransfer></filter>`;
        document.body.appendChild(s);
    }
    return s;
}
function czMosaic(n) {
    const id = 'cz-px' + n, s = czSvg();
    if (!document.getElementById(id)) {
        const h = Math.floor(n / 2);
        // soften (so a block shows the average of what's under it), take one pixel per block, spread it over the block; under it the softened picture, so a cut-off block at the edge is covered too
        s.insertAdjacentHTML('beforeend', `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="${(n / 2.5).toFixed(1)}"/><feComponentTransfer result="soft"><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer><feFlood x="${h}" y="${h}" width="1" height="1"/><feComposite width="${n}" height="${n}"/><feTile result="grid"/><feComposite in="soft" in2="grid" operator="in"/><feMorphology operator="dilate" radius="${h}" result="blocks"/><feMerge><feMergeNode in="soft"/><feMergeNode in="blocks"/></feMerge></filter>`);
    }
    return `url(#${id})`;
}
/** w, h: the size it's for (a box is covered by its own size, a bit stronger – it's drawn around one spot) */
function czFilter(el, w, h) {
    const c = S?.censor || CZ_DEF, r = w ? { width: w, height: h } : el.getBoundingClientRect();
    const px = Math.max(4, Math.round(Math.max(10, Math.sqrt(r.width * r.height) * (w ? .1 : .06)) * (c.strength || 100) / 100));
    const tone = c.color === 'grey' ? ' grayscale(1) brightness(.9)' : c.color === 'steamy' ? ' url(#cz-steamy)' : ' saturate(.7) brightness(.9)';
    if (c.look === 'cover') return c.color === 'steamy' ? 'contrast(0) brightness(.45) url(#cz-steamy)' : 'contrast(0) brightness(.25)';
    if (c.look === 'silk') return 'contrast(0) brightness(.07)';   // (1.199.0: flat and dark by itself, silk.js lays its dots on it)
    if (c.look === 'pixel') {
        // the block size next to the wanted one whose last column and row are whole, or at least half a block
        const n0 = Math.max(3, Math.round(px * .9)) * 2 + 1, fits = (v, n) => { const m = Math.floor(v) % n; return m === 0 || m > n / 2 + 1; };
        let n = n0;
        for (let d = 0; d <= n0 * .4; d += 2) { const k = [n0 + d, n0 - d].find(q => q > 4 && fits(r.width, q) && fits(r.height, q)); if (k) { n = k; break; } }
        return czMosaic(n) + tone;
    }
    return `blur(${px}px)` + tone;
}
/** (1.199.0, TODO 297) the filter for a picture of this size that isn't on the page yet */
const czFor = (w, h) => czFilter({ getBoundingClientRect: () => ({ width: w, height: h }) });
const czSet = el => el.style.setProperty('--czf', czFilter(el));
/** (1.76.3) the small pictures in lists (the mini steamylib, drafts, Fix's videos, steamyhero, What plays next): one filter for all, app.css gives it to them */
const czSmall = () => document.body.style.setProperty('--czf-s', czFilter(null, 64, 36));
/** the library's tiles are all one size, so they share one filter (1.165.0, TODO 199; before: one for each of 500 tiles) */
/** soon: the size is told by the browser itself before the next picture (1.187.0, TODO 246: asking for it here cost a slow PC 220 ms while typing) */
function czGrid(soon) { const g = $('#grid'), t = S?.censor?.on && g?.querySelector('.thumb'); if (!t) return; if (soon && g.style.getPropertyValue('--czf')) { censorRO.unobserve(t); censorRO.observe(t); return; } g.style.setProperty('--czf', czFilter(t)); censorRO.observe(t); }
const censorRO = new ResizeObserver(entries => { for (const e of entries) { if (e.target.matches('#grid .thumb')) { if (S?.censor?.on && e.contentRect.width) $('#grid').style.setProperty('--czf', czFilter(e.target)); continue; } czSet(e.target); if (e.target.id === 'stage') czDraw(); } });
function applyCensor() {
    if (!S) return;
    if (typeof hpGone === 'function') hpGone();   // (bug hunt B23)
    $('#stage')?.classList.remove('hq-see');   // (1.185.0: switched, changed: covered as set. Hero offers it again)
    S.censor = { ...CZ_DEF, ...(S.censor || {}) };
    // 1.35.0: Ctrl + D switches censored mode now (it stays), the covered picture moved to Ctrl + Shift + D – once, for old settings
    if (!S.censor.key_moved) { if (S.censor.key === 'Ctrl+D') S.censor.key = 'Ctrl+Shift+D'; if (S.censor.toggle_key == null) S.censor.toggle_key = 'Ctrl+D'; S.censor.key_moved = true; save(); }
    const on = !!S.censor.on, c = S.censor;
    const app = document.body;   // (the dialogs and Settings are outside #app)
    czSvg();
    app.classList.toggle('censor', on);
    for (const [k, cl] of [['names', 'names'], ['player', 'cz-player'], ['pictures', 'cz-pics'], ['folders', 'cz-folders'], ['ai', 'cz-ai']]) app.classList.toggle(cl, on && c[k]);
    app.classList.toggle('cz-blur', c.look === 'blur'); app.classList.toggle('cz-silk', on && c.look === 'silk');
    if (typeof sawAgain === 'function') sawAgain();   // (1.186.0: What it saw's pictures, once they may show)
    $$('#cz-pop [data-cz]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === c[g.dataset.cz])));
    $('#cz-str').classList.toggle('off', ['cover', 'silk'].includes(c.look)); $('#cz-col').classList.toggle('hidden', c.look === 'silk');   // (its colour is the script's)
    $('#cz-area').classList.toggle('hidden', !c.player);
    $('#cz-boxrow').classList.toggle('hidden', c.area !== 'boxes');
    $('#cz-find').classList.toggle('hidden', aiHidden());
    $('#cz-area [data-v=move]').classList.toggle('hidden', aiHidden()); $('#cz-moverow').classList.toggle('hidden', c.area !== 'move' || aiHidden());
    if (!on || !c.player || c.area !== 'boxes') czEditEnd();
    $('#cz-winrow').classList.toggle('hidden', c.area !== 'window'); if (!on || !c.player || c.area !== 'window') czWinEdit(false);
    renderSwitches();
    // (1.76.3) Cover is the same for every size: set for the whole window, so no picture falls back to a blur
    if (on && ['cover', 'silk'].includes(c.look)) czSet(app); else app.style.removeProperty('--czf');
    [$('#stage'), $('#hr-vbox')].forEach(e => e && czSet(e)); czSmall();
    czSync();
    $('#censor-btn').classList.toggle('on', on);
    $('#censor-btn').innerHTML = icon(on ? 'i-eyeoff' : 'i-eye');
    $('#censor-btn').title = on ? 'Censored mode is on' : 'Censored mode: covers everything private, for screenshots';
    censorRO.observe($('#stage')); if ($('#hr-vbox')) censorRO.observe($('#hr-vbox'));
    czGrid();
    renderLibrary(); lqRender(); k4Render();   // (1.24.0: names written before it was switched on stayed readable there)
    // (1.160.2) home's tiles are drawn with or without their picture: draw them again, stop a hover preview
    if (typeof hmLay === 'function') { if (czHas('pictures')) hmPrevEnd?.(); hmLay(); }
    silkScan();
}
// ---- 1.26.0, censored while it plays (Road No102): the cover moves with the body parts, on every frame. The boxes are the AI view's
// (boxes.rs, kept per video). The rule: no boxes for exactly this picture yet = the whole picture stays covered.
const CZ_PARTS = ['breasts', 'ass', 'vagina', 'penis', 'anus', 'chest'];
const czM = { key: '', src: '', tr: null, bad: '', asking: false, seen: '', t: -1, cb: 0, again: 0, pc: 0 };
const czMoveOn = () => czHas('player') && S.censor.area === 'move' && !aiHidden();
const czMoveHas = () => { const v = video(); return !!czM.tr && czM.key === cur?.info?.key && czM.src === v.currentSrc && v.readyState >= 2 && !v.seeking; };
/** everything that covers the picture at t (s): where a part was from 0.3 s before to 0.35 s after it, a bit bigger. It stays 1 s longer
 *  than the part is seen and comes 0.5 s earlier, so a part the AI loses for a moment doesn't show */
function czMoveAt(tr, t, faces = false) {
    const fps = tr.fps || 30, f = t * fps, out = [];
    for (const k of tr.tracks) {
        if (!CZ_PARTS.includes(k.part) && !(faces && k.part === 'face')) continue;
        const n = k.b.length, a = k.from, e = a + n - 1; if (!n || f < a - .5 * fps || f > e + fps) continue;
        const i0 = clamp(Math.floor(f - .3 * fps) - a, 0, n - 1), i1 = clamp(Math.ceil(f + .35 * fps) - a, 0, n - 1);
        let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (let i = i0; i <= i1; i++) { const b = k.b[i]; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
        const px = Math.max(150, (x1 - x0) * .22), py = Math.max(150, (y1 - y0) * .22);
        x0 = clamp(x0 - px, 0, 1e4); y0 = clamp(y0 - py, 0, 1e4); x1 = clamp(x1 + px, 0, 1e4); y1 = clamp(y1 + py, 0, 1e4);
        out.push([x0 / 1e4, y0 / 1e4, (x1 - x0) / 1e4, (y1 - y0) / 1e4]);
    }
    return out;
}
function czMoveDraw() {
    const el = $('#cz-boxes'), r = k4VideoRect(), v = video(), ok = !!r && czMoveHas() && czM.t >= 0, last = czM.tr ? czM.tr.frames / (czM.tr.fps || 30) : 0;
    const on = ok && czM.t <= last + .1;
    if (on) {
        Object.assign(el.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' });
        const bs = czMoveAt(czM.tr, czM.t, S.censor.faces);
        if (el.querySelector('i[data-i]')) el.innerHTML = '';
        while (el.children.length < bs.length) el.append(document.createElement('i'));
        while (el.children.length > bs.length) el.lastChild.remove();
        bs.forEach((b, i) => {
            const s = el.children[i].style, st = x => Math.max(40, Math.ceil(x / 40) * 40), w = st(b[2] * r.w), h = st(b[3] * r.h), c = S.censor, k = [w, h, c.look, c.strength, c.color].join();
            s.left = b[0] * 100 + '%'; s.top = b[1] * 100 + '%'; s.width = b[2] * 100 + '%'; s.height = b[3] * 100 + '%';
            if (el.children[i]._k !== k) { el.children[i]._k = k; s.setProperty('--czf', czFilter(null, w, h)); }
        });
    }
    el.classList.toggle('hidden', !on); document.body.classList.toggle('cz-move', on);
}
function czMoveFrame(now, meta) {
    czM.cb = 0; if (!czMoveOn()) return;
    czM.t = roundTime(meta.mediaTime); czMoveDraw();
    czM.cb = video().requestVideoFrameCallback(czMoveFrame);
}
function czMoveSay() {
    const el = $('#cz-move-s'); if (!el) return;
    el.textContent = !cur ? 'Open a video.' : czM.bad && czM.key === cur.info?.key ? czM.bad : czMoveHas() ? 'Ready. The cover follows the body parts.' : lqRun || auFlow ? 'Waits until the script is made. Until then the whole picture is covered.' : `The AI looks at the video first${czM.pc ? ` · ${czM.pc} %` : ''}. Until then the whole picture is covered.`;
}
/** gets this video's boxes (only when nothing else needs the graphics card for it) */
async function czMoveGo() {
    const b = document.body;
    if (!czMoveOn()) { if (b.classList.contains('cz-move')) { b.classList.remove('cz-move'); $('#cz-boxes').innerHTML = ''; } return; }
    const v = video(), key = cur?.info?.key, src = v.currentSrc, sig = key + '|' + src;
    if (!czMoveHas()) b.classList.remove('cz-move');
    if (!czM.cb) { czM.cb = v.requestVideoFrameCallback(czMoveFrame); czM.t = v.paused && !v.seeking && v.readyState >= 2 ? roundTime(v.currentTime) : -1; }   // (just switched on: never with an older picture's boxes)
    czMoveSay();
    const same = czM.seen === sig; czM.seen = sig;
    if (!same || !key || !src || v.readyState < 2 || czM.asking || (czM.key === key && czM.src === src && (czM.tr || czM.bad)) || performance.now() < czM.again || lqRun || auFlow) return;
    Object.assign(czM, { key, src, tr: null, bad: '', asking: true, pc: 0 });
    const un = await listen('ai-boxes', x => { if (x?.[0] === key && v.duration > 0) czM.pc = Math.min(99, Math.round((x[1].frames || 0) / (x[1].fps || 30) / v.duration * 100)); });
    try {
        const tr = await invoke('ai_boxes', { key, videoPath: cur.info.video_path, all: true });
        if (czM.key === key && czM.src === src) { if (tr?.done && tr.tracks) { czM.tr = tr; czM.t = roundTime(v.currentTime); } else czM.bad = 'The AI couldn’t look at this video. The whole picture stays covered.'; }
    } catch (e) {
        if (String(e?.message || e) === 'stopped') czM.again = performance.now() + 4000; else { czM.bad = 'This needs the small AI (Settings → Scripts). The whole picture stays covered.'; console.warn('czMove', e); }
    } finally { czM.asking = false; un?.(); }
    czSync();
}
setInterval(() => { if (S?.censor && czMoveOn()) czMoveGo(); }, 400);
/** the boxes: in parts of the picture (0 … 1), for one frame of one video */
const czB = { key: null, t: -1, list: [], edit: false };
const czHere = () => { const v = video(); return v.paused && !v.seeking && czB.key === (cur?.info?.video_path || v.src) && Math.abs(v.currentTime - czB.t) < .001; };
function czSync() {
    const part = czHas('player') && S.censor.area === 'boxes' && czHere() && czB.list.length > 0;
    document.body.classList.toggle('cz-part', part);
    czMoveGo(); czDraw();
    if (silkIs()) silkScan();
}
function czDraw() {
    czWinDraw();
    if (czMoveOn()) { czMoveDraw(); return; }
    const el = $('#cz-boxes'), r = k4VideoRect(), show = !!r && (czB.edit || document.body.classList.contains('cz-part'));
    el.classList.toggle('hidden', !show);
    if (!show) return;
    Object.assign(el.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' });
    el.innerHTML = czB.list.map((b, i) => `<i data-i="${i}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%;--czf:${esc(czFilter(null, Math.max(40, b[2] * r.w), Math.max(40, b[3] * r.h)))}">${czB.edit ? '<b></b><u title="Remove this box">×</u>' : ''}</i>`).join('');
}
// ---- 1.160.0 (the user: "hides the whole thing but i can then draw a rectangle of my choosing" – for GIFs of Hero with only the beat
// bar showing): "A window" = the whole picture is black except one rectangle you drew. It's kept per video and stays while it plays
// or jumps. No window for this video = the whole picture stays covered as before. Darken: what's behind a see-through bar gets darker.
const czW = { edit: false };
const czWinKey = () => cur?.info?.key || cur?.info?.video_path || '';
const czWinOn = () => czHas('player') && S.censor.area === 'window';
const czWinRect = () => { const k = czWinKey(), w = k && S.censor.wins?.[k]; return Array.isArray(w) && w.length === 4 && w[2] > .008 && w[3] > .008 ? w : null; };
function czWinDark() { const d = clamp((S.censor.win_dark || 0) / 100, 0, 1); return d ? `grayscale(${d}) contrast(${(1 + 2 * d).toFixed(2)}) brightness(${(1 - .5 * d).toFixed(2)})` : 'none'; }
function czWinDraw() {
    const el = $('#cz-wind'); if (!el || !S?.censor) return;
    const on = czWinOn(), r = on ? k4VideoRect() : null, w = r ? czWinRect() : null, show = !!r && (czW.edit || !!w);
    document.body.classList.toggle('cz-win', !!r && !!w && !czW.edit);
    el.classList.toggle('hidden', !show); el.classList.toggle('empty', !w);
    if (!show || !w) { el.innerHTML = ''; if (!show) return; }
    Object.assign(el.style, { left: Math.floor(r.l) + 'px', top: Math.floor(r.t) + 'px', width: Math.ceil(r.w) + 1 + 'px', height: Math.ceil(r.h) + 1 + 'px' });
    if (!w) return;
    // (1.160.1, the user: "the top part should still have the correct censor mode") outside the window = the look picked above, not black
    let s = el.querySelector('s'); if (!s) { s = document.createElement('s'); el.append(s); }
    const [x0, y0, x1, y1] = [w[0], w[1], w[0] + w[2], w[1] + w[3]].map(v => (v * 100).toFixed(3) + '%');
    s.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0} ${y0}, ${x1} ${y0}, ${x1} ${y1}, ${x0} ${y1}, ${x0} ${y0})`;
    const fk = [Math.round(r.w), Math.round(r.h), S.censor.look, S.censor.strength, S.censor.color].join();
    if (s._k !== fk) { s._k = fk; s.style.setProperty('--czf', czFilter(null, r.w * .6, r.h * .6)); }
    let i = el.querySelector('i'); if (!i) { i = document.createElement('i'); el.append(i); }
    i.innerHTML = czW.edit ? '<b></b>' : '';
    Object.assign(i.style, { left: w[0] * 100 + '%', top: w[1] * 100 + '%', width: w[2] * 100 + '%', height: w[3] * 100 + '%' });
    i.style.setProperty('--czd', czWinDark());
}
function czWinEdit(on) {
    if (on) {
        if (!cur || !video().videoWidth) { toast('Open a video first.'); return; }
        S.censor.on = true; S.censor.area = 'window'; save();
        czW.edit = true; document.body.classList.add('cz-wedit');
        if (!$('#cz-bar')) {
            const b = document.createElement('div'); b.id = 'cz-bar'; b.className = 'cz-bar';
            b.innerHTML = '<span>Drag over the part that may show</span><button class="s-btn s-btn-primary">Done</button>';
            b.querySelector('button').onclick = e => { e.stopPropagation(); czWinEdit(false); };
            for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown']) b.addEventListener(ev, e => e.stopPropagation());
            $('#stage').appendChild(b);
        }
        applyCensor(); return;
    }
    if (!czW.edit) return;
    czW.edit = false; document.body.classList.remove('cz-wedit'); $('#cz-bar')?.remove();
    czSync();
    if (czWinOn() && !czWinRect()) toast('No window – the whole picture stays covered.');
}
function czWinSet(w) { const k = czWinKey(); if (!k) return; const all = { ...(S.censor.wins || {}) }; if (w) all[k] = w.map(x => Math.round(x * 1e4) / 1e4); else delete all[k]; S.censor.wins = all; save(); czWinDraw(); }
/** this frame gets its own boxes (the ones of another frame are gone) */
function czFrame() {
    const v = video();
    if (!cur || !v.videoWidth) { toast('Open a video first.'); return false; }
    if (!v.paused) v.pause();
    const here = czB.key === (cur.info?.video_path || v.src) && Math.abs(v.currentTime - czB.t) < .001;
    if (!here) czB.list = [];
    czB.key = cur.info?.video_path || v.src; czB.t = v.currentTime;
    return true;
}
function czEditStart() {
    if (!czFrame()) return;
    if (!S.censor.on) { S.censor.on = true; save(); applyCensor(); }
    czB.edit = true; document.body.classList.add('cz-edit');
    if (!$('#cz-bar')) {
        const b = document.createElement('div'); b.id = 'cz-bar'; b.className = 'cz-bar';
        b.innerHTML = '<span>Drag over each spot to cover it</span><button class="s-btn s-btn-primary">Done</button>';
        b.querySelector('button').onclick = e => { e.stopPropagation(); czEditEnd(); };
        for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown']) b.addEventListener(ev, e => e.stopPropagation());
        $('#stage').appendChild(b);
    }
    czSync();
}
function czEditEnd() {
    if (!czB.edit) return;
    czB.edit = false; document.body.classList.remove('cz-edit'); $('#cz-bar')?.remove();
    czB.list = czB.list.filter(b => b[2] > .008 && b[3] > .008);
    czSync();
    if (!czB.list.length && czHas('player') && S.censor.area === 'boxes') toast('No boxes – the whole picture stays covered.');
}
async function czFind() {
    if (!czFrame()) return;
    const v = video(), b = $('#cz-find'); b.disabled = true; b.textContent = 'Looking…';
    try {
        const g = Object.assign(document.createElement('canvas'), { width: 320, height: 320 }).getContext('2d', { willReadFrequently: true });
        const t = v.currentTime, found = (await invoke('ai_parts', { frames: [aiFrame(v, g)] }))?.[0]?.[1] || [];
        if (v.currentTime !== t || !v.paused) return;
        let n = 0;
        for (const f of found) {
            const q = aiToVideo([f], v), px = q.w * .2, py = q.h * .2;   // a bit bigger than what it found
            const x = clamp((q.x - px) / v.videoWidth, 0, 1), y = clamp((q.y - py) / v.videoHeight, 0, 1);
            const nb = [x, y, clamp((q.x + q.w + px) / v.videoWidth, 0, 1) - x, clamp((q.y + q.h + py) / v.videoHeight, 0, 1) - y];
            const o = a => ({ x: a[0], y: a[1], w: a[2], h: a[3] });
            if (!czB.list.some(a => { const A = o(a), B = o(nb), w = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), h = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y); return w > 0 && h > 0 && w * h > .8 * B.w * B.h; })) { czB.list.push(nb); n++; }
        }
        toast(n ? `${n} box${n === 1 ? '' : 'es'} added. Check the picture – the AI can miss something.` : 'The AI found nothing new here. Check the picture yourself – it can miss something.', 6000);
        czEditStart();
    } catch (e) { toast("⚠ The small AI isn't here yet (Settings → Scripts). Or draw the boxes yourself.", 7000); console.warn('czFind', e); }
    finally { b.disabled = false; b.textContent = 'Find them'; }
}
/** 1.24.0 (user: "yes do a keybind. maybe ctrl D ?") – a covered picture of the window on the clipboard, then everything is as it
 *  was. Only taken when the cover is really on the screen; with censored mode on it's taken as it looks */
let czShooting = false, czKeyRec = '';   // '' or which key is being set: 'key' (the picture) / 'toggle_key' (on / off)
const czKeyText = w => { const v = w === 'fb_key' ? fbKey() : S.censor[w]; return v ? v.split(/\+(?=.)/).join(' + ') : 'no key'; };
/** 1.35.0: censored mode on / off from the keyboard – it stays like that, the same as the eye button */
function czToggle() { S.censor = { ...CZ_DEF, ...(S.censor || {}), on: !S.censor?.on }; save(); renderSwitches(); applyCensor(); if (cur) drawScriptView(); toast(S.censor.on ? 'Censored mode on' : 'Censored mode off', 1600); }
async function czShot(fb) {
    if (czShooting || closing) return; czShooting = true;
    $('#stage')?.classList.remove('hq-see');   // (never a picture of what Hero showed for a moment)
    const raw = fb && localStorage.getItem('st-fb-raw') === '1';   // (1.39.1) the feedback key: covered unless the user switched that off
    // (1.40.1, the user: "only cover the video. Because the text can be equaly important") a feedback picture covers the video and
    // every picture from it (thumbnails, the AI view), names, folders and all other text stay readable
    const pics = { player: true, pictures: true, ai: true, area: 'all' }, all = fb ? pics : { ...pics, names: true, folders: true };
    const need = fb ? ['censor', 'cz-player', 'cz-pics', 'cz-ai'] : ['censor', 'names', 'cz-player', 'cz-pics', 'cz-folders', 'cz-ai'];
    const was = S.censor, next = () => new Promise(r => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
    const tab = TAB_NAME[$('.tab.on')?.dataset.view] || $('.tab.on')?.dataset.view || '', first = fb && localStorage.getItem('st-fb-draw') === '1';   // (1.89.0: draw on it first)
    let ok = false, why = '', pic = '';
    document.body.classList.add('cz-shot'); hpGone();   // (B23)
    try {
        if (!was.on && !raw) { S.censor = { ...was, on: true, names: false, folders: false, ...all }; applyCensor(); if (cur) drawScriptView(); }
        for (let i = 0; i < 3; i++) await next();
        const seen = () => $$('#grid .thumb img').filter(i => { const r = i.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; });
        for (let i = 0; i < 12 && seen().some(i => !i.complete); i++) await new Promise(r => setTimeout(r, 50));
        for (let i = 0; i < 2; i++) await next();
        await new Promise(r => setTimeout(r, 60));
        const b = document.body.classList, bare = e => getComputedStyle(e).filter === 'none';
        // (1.160.2) every other picture from a video that's on screen: home's tiles and preview, Hero's small video
        const open = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && s.visibility !== 'hidden' && s.filter === 'none'; };
        if (!was.on && !raw && (!need.every(c => b.contains(c)) || bare(video()) || seen().some(bare) || $$('.hm-t > img, .hm-prev, #hr-vid').some(open))) throw 'not everything was covered';
        if (first) { pic = await invoke('feedback_picture'); ok = true; }
        else if (fb) { why = await invoke('feedback_send', { tab }); ok = true; }
        else { await invoke('window_picture'); ok = true; }
    } catch (e) { why = String(e); console.warn('czShot', e); }
    finally {
        if (S.censor !== was) { S.censor = was; applyCensor(); if (cur) drawScriptView(); save(); }
        document.body.classList.remove('cz-shot'); czShooting = false;
    }
    if (pic) { drawOn(pic, data => invoke('feedback_send', { tab, data }).then(w => { fbSaid(true, w); return true; }, e => { fbSaid(false, String(e)); return false; })).catch(e => fbSaid(false, String(e))); return; }
    if (fb) { fbSaid(ok, why); return; }
    toast(ok ? 'Censored picture copied. Look at it before you share it.' : `No picture: ${why}`, ok ? 3500 : 6000);
}
let fbOut = false;   // (bug hunt D11) this build has no feedback key (a public build): the key does nothing from then on, without a word
function fbSaid(ok, why) {
    if (!ok && why === 'not-built') { fbOut = true; localStorage.removeItem('st-fb-desk'); fbRow(); return; }
    if (ok) { localStorage.setItem('st-fb-desk', '1'); fbRow(); }
    toast(ok ? `📸 ${why}` : why === 'not-open' ? 'The feedback desk isn\'t open' : `No feedback picture: ${why}`, ok ? 3500 : 5000);
}
/** (1.39.1) the tabs' names for the feedback desk */
const TAB_NAME = { home: 'steamyhome', vibe: 'steamyvibe', play: 'vibe', lib: 'steamylib', fun: 'steamygen', fix: 'steamyfix', edit: 'steamyedit', k4: 'steamy4k', export: 'steamyexport' };
/** (1.39.1) a picture of the window as a new point for the feedback desk (a helper on this PC; nothing leaves it).
 *  1.40.1: F19 (the user's own key), Ctrl + Shift + F stays for keyboards without it. F19 is skipped when the user gave it to a
 *  trigger, a stop key or censored mode's keys. */
// 1.65.0 (the user: "Make it changeable"): the feedback key is set like the censored keys (Settings and the eye's ▾ menu, where the
// desk has answered); F19 by default. Ctrl + Shift + F stays as a spare while no other key of yours is it.
const fbKey = () => S?.censor?.fb_key ?? 'F19';
const fbTaken = k => [...(S.triggers || []).map(t => t.key), ...(S.stop_keys || []), S.censor?.key, S.censor?.toggle_key].some(x => String(x || '') === k);
document.addEventListener('keydown', e => {
    if (fbOut || capturing || czKeyRec || e.repeat || !S?.censor) return;   // (1.65.0: while a key waits to be set, any key can be that key – the user: "i cant change this keybind")
    const main = domKeyName(e.code); if (!main) return;
    const k = domCombo(e, main), mine = fbKey();
    if (!(mine && k === mine && !fbTaken(k)) && !(k === 'Ctrl+Shift+F' && !fbTaken(k))) return;
    e.preventDefault(); e.stopImmediatePropagation(); czShot(true);
}, true);
/** the switch for it in Settings → Look: only there once the desk has answered on this PC (this PC's own choice) */
function fbRow() { $$('.fb-only').forEach(x => x.classList.toggle('hidden', !localStorage.getItem('st-fb-desk'))); $$('.fb-how button').forEach(b => b.classList.toggle('on', b.dataset.v === (localStorage.getItem('st-fb-draw') || ''))); const r = $('#set-fb-row'); if (!r) return; r.classList.toggle('s-on', localStorage.getItem('st-fb-raw') === '1'); }
$$('.fb-how button').forEach(b => b.addEventListener('click', () => { if (b.dataset.v) localStorage.setItem('st-fb-draw', '1'); else localStorage.removeItem('st-fb-draw'); fbRow(); }));   // (1.89.0)
$('#set-fb-row')?.addEventListener('click', e => { e.preventDefault(); localStorage.setItem('st-fb-raw', localStorage.getItem('st-fb-raw') === '1' ? '0' : '1'); fbRow(); });
function czKeyDraw() { $$('.cz-key').forEach(b => { const w = b.dataset.w || 'key', rec = czKeyRec === w; b.textContent = rec ? 'Press a key…' : czKeyText(w); b.classList.toggle('rec', rec); }); }
document.addEventListener('keydown', e => {
    if (!S?.censor || capturing) return;
    const main = domKeyName(e.code); if (!main) return;
    const k = domCombo(e, main);
    if (czKeyRec) {
        e.preventDefault(); e.stopImmediatePropagation();
        const w = czKeyRec, others = ['key', 'toggle_key', 'fb_key'].filter(x => x !== w);
        if (k === 'Esc') { czKeyRec = ''; czKeyDraw(); return; }
        if (k === 'Backspace' || k === 'Delete') S.censor[w] = '';
        else if (others.some(x => (x === 'fb_key' ? fbKey() : S.censor[x]) === k)) { toast(`${k.replace(/\+/g, ' + ')} is already one of your picture keys.`, 4000); return; }
        else if (!/^(Ctrl|Alt)/.test(k) && !/^F[0-9]/.test(k)) { toast('Take one with Ctrl or Alt, or an F key. Single keys play the video.', 5000); return; }
        else if (/^Ctrl[+][ACSVXYZ]$/.test(k) || k === 'Alt+F4') { toast(`${k.replace('+', ' + ')} does something else already.`, 4000); return; }
        else S.censor[w] = k;
        czKeyRec = ''; save(); czKeyDraw(); return;
    }
    if (k === S.censor.toggle_key) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) czToggle(); return; }
    if (k !== S.censor.key) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) czShot();
}, true);
function bindCensor() {
    $$('.cz-key').forEach(b => b.onclick = e => { e.stopPropagation(); const w = b.dataset.w || 'key'; czKeyRec = czKeyRec === w ? '' : w; czKeyDraw(); b.blur(); }); czKeyDraw();
    const pop = $('#cz-pop'), open = on => { if (on) fbRow(); pop.classList.toggle('hidden', !on); $('#cz-more').classList.toggle('open', on); };
    const toggle = e => { e.preventDefault(); e.stopPropagation(); open(pop.classList.contains('hidden')); };
    $('#cz-more').onclick = toggle; $('#censor-btn').oncontextmenu = toggle;
    $('#cz-open').onclick = () => { closeSettings(); setTimeout(() => open(true), 0); };
    // (1.8.0, user: "when leave the menu it blurs the whole screen again") – a click on the video or the black beside it closed
    // the menu and also started the video, and a playing video drops the boxes. The first click outside only closes the menu
    // now, and while you draw a click beside the picture does nothing. The boxes stay until it really plays or jumps.
    let eat = 0;
    document.addEventListener('pointerdown', e => {
        eat = 0;
        const on = !pop.classList.contains('hidden'), stage = e.target.closest('#stage');
        if (e.target.closest('.cz-wrap, .s-toast, .toast')) return;
        if (czB.edit && stage) { if (!e.target.closest('#cz-boxes, #cz-bar')) eat = 1; return; }
        if (czW.edit && stage) { if (!e.target.closest('#cz-wind, #cz-bar')) eat = 1; return; }
        if (!on) return;
        open(false);
        if (stage && e.button === 0) eat = 1;
    }, true);
    for (const ev of ['click', 'dblclick']) document.addEventListener(ev, e => { if (eat && e.target.closest('#stage')) { e.stopPropagation(); e.preventDefault(); } }, true);
    $$('#cz-pop [data-cz] button').forEach(b => b.onclick = () => { S.censor[b.parentNode.dataset.cz] = b.dataset.v; save(); applyCensor(); });
    $('#cz-pop [data-setn]').addEventListener('input', () => { czSet($('#stage')); czGrid(); czSmall(); czDraw(); });
    $('#cz-draw').onclick = czEditStart; $('#cz-find').onclick = czFind;
    $('#cz-clear').onclick = () => { czB.list = []; czSync(); };
    $('#cz-wdraw').onclick = () => czWinEdit(true); $('#cz-wclear').onclick = () => { czWinSet(null); if (czWinOn() && !czW.edit) toast('The whole picture is covered again.'); };
    $('#cz-pop [data-setn="censor.win_dark"]').addEventListener('input', () => requestAnimationFrame(czWinDraw));
    for (const ev of ['emptied', 'loadstart']) video().addEventListener(ev, () => { document.body.classList.remove('cz-win'); $('#cz-wind')?.classList.add('hidden'); });
    // the window: drag on the picture = a new window, inside it = move it, its corner = resize
    const wd = $('#cz-wind');
    for (const ev of ['click', 'dblclick', 'mousedown', 'contextmenu']) wd.addEventListener(ev, e => { if (czW.edit) { e.stopPropagation(); e.preventDefault(); } });
    wd.addEventListener('pointerdown', e => {
        if (!czW.edit || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const r = wd.getBoundingClientRect(), at = ev => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)];
        const [x0, y0] = at(e), from = czWinRect(), size = e.target.tagName === 'B', inside = !!e.target.closest('i');
        let w = from;
        const move = ev => {
            const [x, y] = at(ev);
            w = size && from ? [from[0], from[1], clamp(from[2] + x - x0, .02, 1 - from[0]), clamp(from[3] + y - y0, .02, 1 - from[1])]
                : inside && from ? [clamp(from[0] + x - x0, 0, 1 - from[2]), clamp(from[1] + y - y0, 0, 1 - from[3]), from[2], from[3]]
                : [Math.min(x0, x), Math.min(y0, y), Math.abs(x - x0), Math.abs(y - y0)];
            const k = czWinKey(); if (k) { S.censor.wins = { ...(S.censor.wins || {}), [k]: w }; czWinDraw(); }
        };
        const up = () => {
            removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
            czWinSet(w && w[2] > .008 && w[3] > .008 ? w : from);
        };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    for (const ev of ['play', 'seeking', 'emptied', 'loadedmetadata']) video().addEventListener(ev, () => { if (czB.edit) { czB.edit = false; document.body.classList.remove('cz-edit'); $('#cz-bar')?.remove(); } czSync(); });
    for (const ev of ['pause', 'seeked']) video().addEventListener(ev, czSync);
    for (const ev of ['seeking', 'emptied', 'loadstart']) video().addEventListener(ev, () => { czM.t = -1; document.body.classList.remove('cz-move'); });
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (czB.edit) { e.stopPropagation(); e.preventDefault(); czEditEnd(); } else if (czW.edit) { e.stopPropagation(); e.preventDefault(); czWinEdit(false); } else if (!pop.classList.contains('hidden')) { e.stopPropagation(); open(false); }
    }, true);
    // drawing: on the picture = a new box, on a box = move it, its corner = resize, × = remove
    const el = $('#cz-boxes');
    for (const ev of ['click', 'dblclick', 'mousedown', 'contextmenu']) el.addEventListener(ev, e => { if (czB.edit) { e.stopPropagation(); e.preventDefault(); } });
    el.addEventListener('pointerdown', e => {
        if (!czB.edit || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const r = el.getBoundingClientRect(), at = ev => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)];
        const box = e.target.closest('i'), [x0, y0] = at(e); let i = box ? +box.dataset.i : -1;
        if (e.target.tagName === 'U') { czB.list.splice(i, 1); czSync(); return; }
        const size = e.target.tagName === 'B', from = i >= 0 ? [...czB.list[i]] : null;
        if (i < 0) { czB.list.push([x0, y0, 0, 0]); i = czB.list.length - 1; }
        const move = ev => {
            const [x, y] = at(ev);
            czB.list[i] = !from ? [Math.min(x0, x), Math.min(y0, y), Math.abs(x - x0), Math.abs(y - y0)]
                : size ? [from[0], from[1], clamp(from[2] + x - x0, .02, 1 - from[0]), clamp(from[3] + y - y0, .02, 1 - from[1])]
                : [clamp(from[0] + x - x0, 0, 1 - from[2]), clamp(from[1] + y - y0, 0, 1 - from[3]), from[2], from[3]];
            czDraw();
        };
        const up = () => {
            removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
            czB.list = czB.list.filter(b => b[2] > .008 && b[3] > .008); czSync();
        };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
}
