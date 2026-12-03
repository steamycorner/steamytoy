'use strict';
/* censored mode – for pictures you can show anyone */

// ------------------------------------------------------------------ censored mode (SFW screenshots)
// How strong: grows with the covered area – √(width × height) × 0.06, at least 10 px – times the strength you picked.
// 1.4.15 (user: "a more costumizable censore mode, where you can choose how strong, where and so on"): the look (blur,
// pixels, cover), strength and colours are one CSS filter per covered element (--czf), what's covered are classes on #app.
// "Only boxes": boxes drawn on a paused picture – they belong to that one frame; as soon as it plays or jumps, or another
// video opens, the whole picture is covered again (nothing uncovered slips through while you don't look).
const CZ_DEF = { on: false, names: true, look: 'blur', strength: 100, color: 'real', player: true, pictures: true, folders: true, ai: true, area: 'all' };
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
    if (c.look === 'pixel') {
        // the block size next to the wanted one whose last column and row are whole, or at least half a block
        const n0 = Math.max(3, Math.round(px * .9)) * 2 + 1, fits = (v, n) => { const m = Math.floor(v) % n; return m === 0 || m > n / 2 + 1; };
        let n = n0;
        for (let d = 0; d <= n0 * .4; d += 2) { const k = [n0 + d, n0 - d].find(q => q > 4 && fits(r.width, q) && fits(r.height, q)); if (k) { n = k; break; } }
        return czMosaic(n) + tone;
    }
    return `blur(${px}px)` + tone;
}
const czSet = el => el.style.setProperty('--czf', czFilter(el));
const censorRO = new ResizeObserver(entries => { for (const e of entries) { czSet(e.target); if (e.target.id === 'stage') czDraw(); } });
function applyCensor() {
    if (!S) return;
    S.censor = { ...CZ_DEF, ...(S.censor || {}) };
    const on = !!S.censor.on, c = S.censor;
    const app = document.body;   // (the dialogs and Settings are outside #app)
    czSvg();
    app.classList.toggle('censor', on);
    for (const [k, cl] of [['names', 'names'], ['player', 'cz-player'], ['pictures', 'cz-pics'], ['folders', 'cz-folders'], ['ai', 'cz-ai']]) app.classList.toggle(cl, on && c[k]);
    app.classList.toggle('cz-blur', c.look === 'blur');
    $$('#cz-pop [data-cz]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === c[g.dataset.cz])));
    $('#cz-str').classList.toggle('off', c.look === 'cover');
    $('#cz-area').classList.toggle('hidden', !c.player);
    $('#cz-boxrow').classList.toggle('hidden', c.area !== 'boxes');
    $('#cz-find').classList.toggle('hidden', proHidden());
    if (!on || !c.player || c.area !== 'boxes') czEditEnd();
    renderSwitches();
    [$('#stage'), ...$$('#grid .thumb')].forEach(czSet);
    czSync();
    $('#censor-btn').classList.toggle('on', on);
    $('#censor-btn').innerHTML = icon(on ? 'i-eyeoff' : 'i-eye');
    $('#censor-btn').title = on ? 'Censored mode is on' : 'Censored mode: covers everything private, for screenshots';
    censorRO.observe($('#stage'));
    $$('#grid .thumb').forEach(t => censorRO.observe(t));
    renderLibrary();
}
/** the boxes: in parts of the picture (0 … 1), for one frame of one video */
const czB = { key: null, t: -1, list: [], edit: false };
const czHere = () => { const v = video(); return v.paused && !v.seeking && czB.key === (cur?.info?.video_path || v.src) && Math.abs(v.currentTime - czB.t) < .001; };
function czSync() {
    const part = czHas('player') && S.censor.area === 'boxes' && czHere() && czB.list.length > 0;
    document.body.classList.toggle('cz-part', part);
    czDraw();
}
function czDraw() {
    const el = $('#cz-boxes'), r = k4VideoRect(), show = !!r && (czB.edit || document.body.classList.contains('cz-part'));
    el.classList.toggle('hidden', !show);
    if (!show) return;
    Object.assign(el.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' });
    el.innerHTML = czB.list.map((b, i) => `<i data-i="${i}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%;--czf:${esc(czFilter(null, Math.max(40, b[2] * r.w), Math.max(40, b[3] * r.h)))}">${czB.edit ? '<b></b><u title="Remove this box">×</u>' : ''}</i>`).join('');
}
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
        const t = v.currentTime, found = (await invoke('pro_detect', { frames: [aiFrame(v, g)] }))?.[0]?.[1] || [];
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
    } catch (e) { toast("⚠ Pro's AI can't look – it needs steamygen Pro's files (steamygen → Pro). Or draw the boxes yourself.", 7000); console.warn('czFind', e); }
    finally { b.disabled = false; b.textContent = 'Find them (Pro)'; }
}
function bindCensor() {
    const pop = $('#cz-pop'), open = on => { pop.classList.toggle('hidden', !on); $('#cz-more').classList.toggle('open', on); };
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
        if (!on) return;
        open(false);
        if (stage && e.button === 0) eat = 1;
    }, true);
    for (const ev of ['click', 'dblclick']) document.addEventListener(ev, e => { if (eat && e.target.closest('#stage')) { e.stopPropagation(); e.preventDefault(); } }, true);
    $$('#cz-pop [data-cz] button').forEach(b => b.onclick = () => { S.censor[b.parentNode.dataset.cz] = b.dataset.v; save(); applyCensor(); });
    $('#cz-pop [data-setn]').addEventListener('input', () => { [$('#stage'), ...$$('#grid .thumb')].forEach(czSet); czDraw(); });
    $('#cz-draw').onclick = czEditStart; $('#cz-find').onclick = czFind;
    $('#cz-clear').onclick = () => { czB.list = []; czSync(); };
    for (const ev of ['play', 'seeking', 'emptied', 'loadedmetadata']) video().addEventListener(ev, () => { if (czB.edit) { czB.edit = false; document.body.classList.remove('cz-edit'); $('#cz-bar')?.remove(); } czSync(); });
    for (const ev of ['pause', 'seeked']) video().addEventListener(ev, czSync);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (czB.edit) { e.stopPropagation(); e.preventDefault(); czEditEnd(); } else if (!pop.classList.contains('hidden')) { e.stopPropagation(); open(false); }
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
