'use strict';
/* 1.198.0 (TODO 292, the user: "I want to be able to draw my own hit shape and save it."; their picture: `mockup/own hit shape (2026-12-27)`): your own
   hit shapes, beside the ten. A shape = { id, name, points: [[ms from the beat, % of the hit]] }, drawn at 80 ms thickness; the list is S.own_shapes (each a
   file, shapes.rs), one for Beat and Hero. A script keeps its own copy (auto.shape_own with beat_shape 'own' / hero_shape 10), a style too: a shape
   that's changed or deleted never changes other scripts. For vibrators only: a stroker sees the same tiles grey, with one line why.
   What the toy is told, the meter and the two rows come from the engine's own sums (`shape_look`), never from here. */
const OS_T = [-200, 400], OS_DRAWN = 80, OS_MIN = 40, OS_KEYS = ['fade', 'block', 'spike', 'peak', 'step', 'swell', 'bell', 'kick', 'double', 'throb'];
const OS_PACE = [['slow · a hit every 600 ms', false], ['close together · every 250 ms', true]];
const os = { win: null, ed: null, gone: null, goneT: 0, naming: false, play: false, real: false, t0: 0, close: false, drag: null, G: null, busy: false, sig: '' };
const osAll = () => (Array.isArray(S?.own_shapes) ? S.own_shapes : (S.own_shapes = [])), osById = id => osAll().find(s => s.id === id) || null;
/** the script's own shape, or null while one of the ten is picked */
const osOf = a => !a ? null : (a.bar ? a.hero_shape === 10 : a.beat_shape === 'own') ? a.shape_own || null : null;
const osCopy = s => ({ id: s.id, name: s.name, points: s.points.map(p => [...p]) }), osSame = (a, b) => JSON.stringify(a?.points || null) === JSON.stringify(b?.points || null);
const osUid = () => 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function osFree(base, but = null) { base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 24) || 'My shape'; let n = base, i = 2; while (osAll().some(s => s !== but && s.name.toLowerCase() === n.toLowerCase())) n = base.slice(0, 20).trim() + ' ' + i++; return n; }
/** the script you're in: Beat's or Hero's own settings, or Fix's (1.203.0) */
const osA = () => typeof fixOn === 'function' && fixOn() ? (fx.src && fxHere() ? fxShapeHost : null) : cur?.auto || null;
const osTuned = a => a.fix ? fxTune({ shape: fx.feel.shape, own: fx.feel.own, width: fxFeel('width') }) : autoTune();
/** puts a shape on the script you're in */
function osWear(s) { const a = osA(); if (!a || a.toy === 'stroke') return; a.shape_own = osCopy(s); if (a.bar) { a.hero_shape = 10; hdSide(); } else a.beat_shape = 'own'; osTuned(a); osDraw(); }

// ---- the points
const osClamp = (v, a, b) => Math.max(a, Math.min(b, v));
function osTidy(p) {   // in order, whole numbers, never two at one moment, silent at both ends
    p = p.map(q => [Math.round(osClamp(q[0], ...OS_T)), Math.round(osClamp(q[1], 0, 100))]).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < p.length; i++) if (p[i][0] <= p[i - 1][0]) p[i][0] = p[i - 1][0] + 1;
    for (let i = p.length - 1, hi = OS_T[1]; i >= 0; i--, hi--) if (p[i][0] > hi) p[i][0] = hi;
    if (p.length) p[0][1] = p.at(-1)[1] = 0; return p;
}
/** the ten, as points (rhythm.rs `shape_of` at 80 ms) */
function osBuilt(k) {
    const w = OS_DRAWN, s = x => Math.sin(Math.PI / 2 * x) ** 2, top = 30; let v;
    if (k === 'block') v = [[-1, 0], [0, 1], [w, 1], [w + 1, 0]];
    else if (k === 'spike') v = [[-120, 0], [-80, .25], [-1, .25], [0, 1], [w, 1], [w + 1, .35], [w + 40, .12], [w + 80, 0]];
    else if (k === 'peak') v = [[-48, 0], [0, 1], [48, .45], [96, 0]];
    else if (k === 'step') v = [[-81, 0], [-80, .4], [-1, .4], [0, 1], [w, 1], [w + 1, .4], [w + 40, 0]];
    else if (k === 'swell') v = [...[0, 1, 2, 3, 4, 5, 6].map(i => [-96 * (1 - i / 6), s(i / 6)]), [top, 1], [top + 1, 0]];
    else if (k === 'bell') { v = [...Array(13).keys()].map(i => { const x = i / 12; return x <= .4 ? [-48 + 120 * x, s(x / .4)] : [120 * (x - .4), s((1 - x) / .6)]; }); v.splice(5, 0, [0, 1]); }
    else if (k === 'kick') v = [[-1, 0], [0, 1], [top, 1], [top + 5, .45], [90, .4], [130, 0]];
    else if (k === 'double') v = [[-1, 0], [0, 1], [56, 1], [57, .1], [96, .1], [97, .7], [160, .7], [161, 0]];
    else if (k === 'throb') { v = [[-1, 0]]; for (let i = 0; i < 4; i++) v.push([i * 80, 1], [i * 80 + 40, 1], [i * 80 + 60, .5]); v.push([320, 0]); }
    else v = [[-1, 0], [0, 1], [top, 1], ...[1, 2, 3, 4, 5, 6].map(i => [top + 112 * i / 6, (1 - i / 6) ** 1.6])];
    return osTidy(v.map(q => [q[0], q[1] * 100]));
}
const osWord = k => k.charAt(0).toUpperCase() + k.slice(1);
const osAt = (p, t) => { if (!p.length || t <= p[0][0] || t >= p.at(-1)[0]) return 0; for (let i = 1; i < p.length; i++) if (t <= p[i][0]) { const a = p[i - 1], b = p[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0] || 1); } return 0; };
/** at your thickness: only what comes after the beat gets longer or shorter (`OwnShape::at`) */
const osThick = (p, w) => { const end = Math.max(1, p.at(-1)?.[0] || 1), k = Math.max(w / OS_DRAWN, Math.min(1, 120 / end), 70 / end); return p.map(q => [q[0] > 0 ? q[0] * k : q[0], q[1]]); };
const osW = () => Math.round(osA()?.hero_width || (osA()?.bar ? 40 : 80));

// ---- the tiles in the sidebar, and the line about the one that's picked
function osThumb(p) {
    const a = Math.min(-110, p[0][0] - 12), b = Math.max(270, p.at(-1)[0] + 12), x = t => (2 + (t - a) / (b - a) * 56).toFixed(1), y = v => (24 - v * .21).toFixed(1);
    return 'M2 24 ' + p.map(q => `L${x(q[0])} ${y(q[1])}`).join(' ') + ' L58 24';
}
const osSvg = (d, x = '') => `<svg viewBox="0 0 60 26" preserveAspectRatio="none"><path d="${d}"${x}/></svg>`;
const osTile = (s, cls = '', at = 'data-os-pick', off = false) => `<button type="button" ${at}="${esc(s.id)}" class="os-t os-own ${cls}"${off ? ' disabled' : ''}>${osSvg(osThumb(s.points))}<span>${esc(s.name)}</span></button>`;
const osAct = (k, t) => `<button type="button" class="os-a" data-os="${k}">${t}</button>`;
function osUsed(id) {   // the styles that carry it
    return (S?.auto_styles || []).filter(s => [s.settings, ...Object.values(s.versions || {})].some(v => v?.beat_shape === 'own' && v.shape_own?.id === id) || s.hero?.s === 10 && s.hero.own?.id === id || s.fix?.shape === 'own' && s.fix.own?.id === id).map(s => s.name);
}
function osLine(a) {
    const s = osOf(a), mine = s && osById(s.id); let h = '';
    if (os.gone) h += `<p class="os-gone"><span>Deleted <b>${esc(os.gone.s.name)}</b>.${s?.id === os.gone.s.id ? ' This script keeps it.' : ''}</span>${osAct('back', 'Undo')}</p>`;
    if (os.naming && mine) return h + `<p class="os-ren"><input class="s-input" id="os-ren" maxlength="24" value="${esc(mine.name)}" autocomplete="off" spellcheck="false" aria-label="The shape's name">${osAct('named', 'OK')}${osAct('unnamed', 'Cancel')}</p>`;
    if (mine) { const u = osUsed(s.id); return h + `<p><span><b>${esc(mine.name)}</b> · yours${u.length ? ` · in the ${u.length > 1 ? 'styles' : 'style'} ${u.map(esc).join(', ')}` : ''}</span></p><p class="os-acts">${osAct('edit', 'Change')}${osAct('copy', 'Copy')}${osAct('name', 'Rename')}${osAct('del', 'Delete')}</p>`; }
    if (s) return h + `<p><span><b>${esc(s.name)}</b> · only in this script</span></p><p class="os-acts">${osAct('keep', 'Keep it in your shapes')}</p>`;
    if (a.fix && a.beat_shape === 'stroke') return h + '<p><span>A slow stroke swells, a quick one hits.</span></p>';
    const k = a.bar ? HERO_SHAPE_NAMES[a.hero_shape || 0] || 'Block' : osWord(a.fix ? a.beat_shape : apGet(a, 'beat_shape')); return h + `<p><span><b>${k}</b> · built in</span>${osAct('from', 'Draw from this')}</p>`;
}
function osDraw(force = false) {
    const a = osA(); if (!a) return;
    if (!a.fix && a.shape_own && !osOf(a)) delete a.shape_own;   // (one of the ten again)
    const str = a.toy === 'stroke', s = osOf(a), sig = JSON.stringify([!!a.fix, !!a.bar, str, a.bar ? a.hero_shape || 0 : a.beat_shape, s, osAll(), os.gone?.s.id, os.naming, (S?.auto_styles || []).length]); if (sig === os.sig && !force) return; os.sig = sig;
    $$('#fun-studio .os-new-in').forEach(x => x.remove());
    const grid = str && !a.bar ? $('#fun-studio .ap-mpick') : $(a.fix ? '#fx-shape' : a.bar ? '#hd-shape' : '#fun-studio [data-ap-seg="beat_shape"]'); if (!grid) return;
    const head = '<div class="os-sub os-new-in"><span>your shapes</span><i class="os-only">vibrator only</i></div>', pen = `<button type="button" class="os-t os-new os-new-in" data-os="new"${str ? ' disabled' : ''}>${osSvg('M2 24 C12 24 14 6 22 6 S30 20 38 14 S50 22 58 24', ' stroke-dasharray="3 3"')}<span>Draw your own</span></button>`;
    const tiles = [...osAll(), ...(s && !osById(s.id) ? [{ ...s, lost: true }] : [])].map(x => osTile(x, 'os-new-in' + (x.lost ? ' os-lost' : '') + (!str && s?.id === x.id ? ' on' : ''), 'data-os-pick', str)).join('');
    if (str) {   // (the user, 2026-12-27: "it needs to be visible what feature is available for one type of toy") there, grey, and one line why
        const why = `<div class="ap-pick ap-shapes os-locked os-new-in">${head}${tiles}${pen}</div><p class="os-line os-new-in">Drawing a shape of your own works in a script for a vibrator. A stroker keeps ${a.bar ? 'the ten built-in ones' : 'its three strokes'}.</p>`;
        (a.bar ? grid : grid.closest('.au-sl')).insertAdjacentHTML(a.bar ? 'afterend' : 'beforeend', why); return;
    }
    grid.insertAdjacentHTML('beforeend', head + tiles + pen); grid.insertAdjacentHTML('afterend', `<div class="os-line os-new-in">${osLine(a)}</div>`);
    if (a.bar) grid.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', !s && +b.dataset.v === (a.hero_shape || 0)));
    const i = $('#os-ren'); if (i) { i.focus(); i.select(); }
}
function osGoneEnd() { clearTimeout(os.goneT); os.gone = null; }
function osDo(k) {
    const a = osA(), s = osOf(a), mine = s && osById(s.id); if (!a || a.toy === 'stroke') return;
    if (k === 'new') osOpen([], 'empty');
    else if (k === 'from') { const w = a.bar ? HERO_SHAPE_NAMES[a.hero_shape || 0].toLowerCase() : a.fix ? a.beat_shape : apGet(a, 'beat_shape'); osOpen(osBuilt(w), osWord(w)); }
    else if (k === 'edit' && mine) osOpen(mine.points, mine.name, mine);
    else if (k === 'copy' && mine) { const c = { id: osUid(), name: osFree(mine.name.slice(0, 19) + ' copy'), points: mine.points.map(p => [...p]) }; osAll().push(c); save(); osWear(c); }
    else if (k === 'name') { os.naming = true; osDraw(); }
    else if (k === 'unnamed') { os.naming = false; osDraw(); }
    else if (k === 'named') { const n = $('#os-ren')?.value.trim(); os.naming = false; if (mine && n && n !== mine.name) { mine.name = osFree(n, mine); save(); osWear(mine); } else osDraw(); }
    else if (k === 'del' && mine) { osGoneEnd(); const i = osAll().indexOf(mine); osAll().splice(i, 1); save(); os.gone = { s: mine, i }; os.goneT = setTimeout(() => { os.gone = null; osDraw(); }, 12000); osDraw(); }
    else if (k === 'back' && os.gone) { const { s: g, i } = os.gone; osGoneEnd(); g.name = osFree(g.name); osAll().splice(i, 0, g); save(); osDraw(); }
    else if (k === 'keep' && s) { if (os.gone?.s.id === s.id) osGoneEnd(); const c = osCopy(s); c.name = osFree(c.name); osAll().push(c); save(); osWear(c); }
}

// ---- the window
const osOn = () => !!os.ed;
function osBuild() {
    const w = document.createElement('div'); w.id = 'os-win'; w.className = 'os-win hidden'; os.win = w;
    w.innerHTML = `<div class="os-h"><b>Draw a hit shape</b><i class="os-only">vibrator only</i><span class="grow"></span><button type="button" class="s-btn s-btn-ghost" data-osw="x" aria-label="Close">×</button></div>
      <div class="os-r1"><input class="s-input" id="os-name" maxlength="24" autocomplete="off" spellcheck="false" aria-label="The shape's name" placeholder="Name it">
        <div class="os-from"><button type="button" class="s-btn s-btn-ghost" data-osw="menu"><span>Start from</span><b id="os-fromn"></b><svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button><div class="os-menu ap-pick ap-shapes hidden"></div></div>
        <button type="button" class="s-btn s-btn-ghost" data-osw="step">Step back</button></div>
      <div class="os-cv"><svg id="os-svg" role="img" aria-label="The hit, drawn"></svg></div>
      <div class="os-key"><span class="k-line">your line</span><span class="k-thick">at your thickness</span><span class="k-toy">what the toy is told</span><em id="os-hint"></em></div>
      <div class="os-r2"><div class="au-sl"><div class="top"><span>How thick each hit is</span><b id="os-wv"></b></div><input type="range" class="rng" id="os-w" min="20" max="300" step="10" aria-label="How thick each hit is"><div class="au-ends"><span>a tap</span><span>a long buzz</span></div></div>
        <div class="os-beat"><div class="top"><span>On the beat</span><b id="os-bv"></b></div><div class="os-meter"><i id="os-bm"></i></div><p id="os-bt"></p></div></div>
      <div class="os-pv">${OS_PACE.map(([t], i) => `<button type="button" class="os-p" data-osw="pace${i}"><span>${t}</span><svg preserveAspectRatio="none"></svg></button>`).join('')}</div>
      <div class="os-f"><button type="button" class="s-btn os-try" data-osw="try"></button><span class="os-toy" aria-hidden="true"><i></i></span><span class="os-toyn"></span><span class="grow"></span>
        <button type="button" class="s-btn s-btn-ghost" data-osw="x">Cancel</button><button type="button" class="s-btn s-btn-ghost" data-osw="copy">Save as a copy</button><button type="button" class="s-btn" data-osw="save">Save</button></div>`;
    $('#f-play').append(w);
    const v = $('#os-svg'); v.addEventListener('pointerdown', osDown); v.addEventListener('pointermove', osMove); v.addEventListener('pointerup', osUp); v.addEventListener('pointercancel', osUp);
    $('#os-w').addEventListener('input', e => { const a = osA(); if (!a) return; a.hero_width = +e.target.value; if (a.bar) hdSide(); osTuned(a); osPaint(); osAgain(); });
    w.addEventListener('click', e => { const f = e.target.closest('[data-os-from]'), b = e.target.closest('[data-osw]'); if (f) osStart(f.dataset.osFrom); else if (b) osBtn(b.dataset.osw); else if (!e.target.closest('.os-menu')) w.querySelector('.os-menu').classList.add('hidden'); });
    new ResizeObserver(() => osOn() && osPaint()).observe(w.querySelector('.os-cv'));
}
function osOpen(points, from, shape = null) {
    if (!os.win) osBuild(); if (hlpOpen()) hlpClose();
    os.ed = { id: shape?.id || null, c: cur, a: osA(), points: points.map(p => [...p]), from, hist: [], look: null, key: '' };
    $('#os-name').value = shape ? shape.name : osFree(points.length ? 'My ' + from.toLowerCase() : 'My shape');
    os.win.querySelector('[data-osw="save"]').textContent = shape ? 'Save the change' : 'Save'; os.win.querySelector('[data-osw="copy"]').classList.toggle('hidden', !shape); os.win.querySelector('.os-menu').classList.add('hidden');
    os.win.classList.remove('hidden'); $('#f-play').classList.add('os-on'); osPaint();
}
function osClose() { osStop(); os.ed = null; os.drag = null; os.win?.classList.add('hidden'); $('#f-play').classList.remove('os-on'); }
const osPush = () => { os.ed.hist.push(JSON.stringify(os.ed.points)); if (os.ed.hist.length > 40) os.ed.hist.shift(); };
const osBack = () => { if (os.ed.hist.length) { os.ed.points = JSON.parse(os.ed.hist.pop()); osPaint(); osAgain(); } };
function osBtn(k) {
    if (k !== 'menu') os.win.querySelector('.os-menu').classList.add('hidden');
    if (k === 'x') osClose(); else if (k === 'step') osBack(); else if (k === 'try') os.play ? osStop() : osTry(); else if (k === 'save' || k === 'copy') osSave(k === 'copy');
    else if (k === 'top') { const p = os.ed.points, top = Math.max(...p.map(q => q[1])) || 1, tp = p.find(q => q[1] >= top - .5)[0]; osPush(); os.ed.points = osTidy(p.map(q => [q[0] - tp, q[1] * 100 / top])); osPaint(); osAgain(); }
    else if (k.startsWith('pace')) { os.close = k === 'pace1'; osRows(); if (os.play) osTry(); }
    else if (k === 'menu') { const m = os.win.querySelector('.os-menu'); if (!m.classList.toggle('hidden')) m.innerHTML = `<button type="button" data-os-from="">${osSvg('M2 24 H58', ' stroke-dasharray="3 3"')}<span>Empty</span></button>` + OS_KEYS.map(n => osTile({ id: n, name: osWord(n), points: osBuilt(n) }, '', 'data-os-from').replace('os-own', '')).join('') + osAll().map(s => osTile(s, '', 'data-os-from')).join(''); }
}
function osStart(v) { const s = osById(v); osPush(); os.ed.points = !v ? [] : s ? s.points.map(p => [...p]) : osBuilt(v); os.ed.from = !v ? 'empty' : s ? s.name : osWord(v); os.win.querySelector('.os-menu').classList.add('hidden'); if (!v) osStop(); osPaint(); osAgain(); }
const osShape = () => ({ id: 'u-draw', name: 'x', points: os.ed.points });
const osKey = () => JSON.stringify([os.ed.points, osW()]);
/** asks the engine what this one feels like; one question at a time, the newest counts */
async function osLook() {
    const ed = os.ed; if (os.busy || !ed || ed.points.length < 3 || ed.key === osKey()) return; os.busy = true; const key = osKey(); let r = null;
    try { r = await invoke('shape_look', { shape: osShape(), width: osW() }); } catch (e) { reportError(e); }
    os.busy = false; if (os.ed !== ed) return osLook(); ed.look = r; ed.key = key; osPaint();
}
function osSave(copy) {
    const ed = os.ed; if (!osGood()) return; let s = !copy && ed.id && osById(ed.id); const name = $('#os-name').value;
    if (s) { s.name = osFree(name || s.name, s); s.points = ed.points; } else { s = { id: osUid(), name: osFree(name), points: ed.points }; osAll().push(s); }
    save(); osClose(); osWear(s);
}
/** is it a hit on the beat? From the newest answer only */
const osGood = () => os.ed.points.length >= 3 && os.ed.key === osKey() && (os.ed.look?.beat || 0) >= OS_MIN;

// the picture
function osGeo() { const b = os.win.querySelector('.os-cv'), W = Math.max(260, b.clientWidth), H = Math.max(110, b.clientHeight), L = 40, R = 14, T = 24, B = 30; return os.G = { W, H, L, R, T, B, x: t => L + (t - OS_T[0]) / (OS_T[1] - OS_T[0]) * (W - L - R), y: v => T + (1 - v / 100) * (H - T - B), t: x => OS_T[0] + (x - L) / (W - L - R) * (OS_T[1] - OS_T[0]), v: y => (1 - (y - T) / (H - T - B)) * 100 }; }
const osPath = (p, g) => p.map((q, i) => (i ? 'L' : 'M') + g.x(q[0]).toFixed(1) + ' ' + g.y(q[1]).toFixed(1)).join(' ');
function osPaint() {
    const ed = os.ed; if (!ed) return; osLook();
    const g = osGeo(), p = ed.points, w = osW(), d = os.drag, free = d?.free, base = g.y(0), look = p.length >= 3 ? ed.look : null, W = os.win, txt = (x, y, t, c = '', a = 'middle') => `<text class="os-ax ${c}" x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
    let h = `<clipPath id="os-clip"><rect x="${g.L}" y="0" width="${g.W - g.L - g.R}" height="${g.H}"/></clipPath><rect class="os-soft" x="${g.L}" y="${g.T}" width="${g.x(0) - g.L}" height="${base - g.T}"/>`;
    for (const v of [0, 50, 100]) h += `<line class="os-grid" x1="${g.L}" x2="${g.W - g.R}" y1="${g.y(v)}" y2="${g.y(v)}"/>` + txt(g.L - 6, g.y(v) + 4, v === 100 ? 'full' : v + ' %', '', 'end');
    for (let t = -200; t <= 400; t += 100) if (t) h += `<line class="os-grid" x1="${g.x(t)}" x2="${g.x(t)}" y1="${g.T}" y2="${base}"/>` + txt(g.x(t), base + 16, `${t > 0 ? '+' : '−'}${Math.abs(t)} ms`, '', t === 400 ? 'end' : t === -200 ? 'start' : 'middle');
    h += txt(g.L + 6, g.T - 8, 'soft start', 'os-cap', 'start') + txt(g.W - g.R, g.T - 8, 'tail', 'os-cap', 'end');
    if (look && !free) h += `<path class="os-felt" clip-path="url(#os-clip)" d="M${g.x(-200)} ${base} ${look.told.map(q => `L${g.x(q[0]).toFixed(1)} ${g.y(q[1]).toFixed(1)} H${g.x(q[0] + 10).toFixed(1)}`).join(' ')} V${base} Z"/>`;
    if (p.length > 1 && w !== OS_DRAWN && !free) h += `<path class="os-thick" clip-path="url(#os-clip)" d="${osPath(osThick(p, w), g)}"/>`;
    h += `<line class="os-beatline${d?.snap ? ' on' : ''}" x1="${g.x(0)}" x2="${g.x(0)}" y1="${g.T - 4}" y2="${base}"/>` + txt(g.x(0), base + 16, 'the beat', 'os-beatcap');
    if (p.length > 1) h += `<path class="os-l${free ? ' dim' : ''}" d="${osPath(p, g)}"/>`;
    if (free) h += `<path class="os-l" d="${osPath(d.raw, g)}"/>`;
    else h += p.map((q, i) => `<circle class="os-pt${!i || i === p.length - 1 ? ' end' : ''}${d?.i === i ? (d.out ? ' out' : ' on') : ''}" cx="${g.x(q[0]).toFixed(1)}" cy="${g.y(q[1]).toFixed(1)}" r="5"/>`).join('');
    if (p.length < 2 && !free) h += `<text class="os-empty" x="${(g.L + g.W - g.R) / 2}" y="${(g.T + base) / 2}" text-anchor="middle">Press and drag from left to right: that is one hit.</text>`;
    const v = $('#os-svg'); v.setAttribute('viewBox', `0 0 ${g.W} ${g.H}`); v.innerHTML = h;
    const j = look?.beat || 0, lvl = p.length < 3 ? 'none' : j >= 60 ? 'clear' : j >= OS_MIN ? 'soft' : 'missing', top = '<button type="button" class="os-a" data-osw="top">Put the top on the beat</button>';
    putText($('#os-hint'), p.length < 2 ? '' : 'Drag a point · click the line for a new one · pull one out to remove it · or draw again');
    W.querySelector('.k-thick').classList.toggle('hidden', w === OS_DRAWN); const r = $('#os-w'); r.value = w; r.style.setProperty('--p', (w - 20) / 2.8 + '%'); putText($('#os-wv'), w + ' ms');
    putText($('#os-bv'), { none: '', clear: 'a clear hit', soft: 'a soft hit', missing: 'not yet' }[lvl]); $('#os-bm').style.width = j + '%'; W.querySelector('.os-beat').dataset.lvl = lvl;
    const say = lvl === 'missing' ? 'A script needs something to happen on the beat. ' + top : lvl === 'soft' ? 'It will feel more like a wave than a hit. ' + top : lvl === 'clear' ? 'The toy marks every beat.' : 'Draw first: this shows how well it marks the beat.'; if (os.win._say !== say) $('#os-bt').innerHTML = os.win._say = say;
    const no = !osGood(); W.querySelector('[data-osw="save"]').disabled = no; W.querySelector('[data-osw="copy"]').disabled = no; W.querySelector('[data-osw="try"]').disabled = p.length < 3 || !look; W.querySelector('[data-osw="step"]').disabled = !ed.hist.length; putText($('#os-fromn'), ed.from);
    osRows(); osTryBtn();
}
function osRows() {
    [...os.win.querySelectorAll('.os-p')].forEach((b, i) => {
        const r = os.ed.points.length >= 3 && os.ed.look?.rows[i], svg = b.querySelector('svg'); b.classList.toggle('on', os.close === !!i); b._r = r || null; svg.setAttribute('viewBox', '0 0 300 46');
        const g = { x: t => t / (r?.len || 1) * 300, y: v => 41 - v * .34 }; if (!r) { svg.innerHTML = ''; return; }
        const n = Math.round((r.len - 200) / r.gap); svg.innerHTML = [...Array(n).keys()].map(k => `<line class="os-ptick" x1="${g.x(200 + k * r.gap)}" x2="${g.x(200 + k * r.gap)}" y1="42" y2="46"/>`).join('') + `<path class="os-pline" d="${osPath(r.line, g)}"/><line class="os-now hidden" y1="0" y2="46"/>`;
    });
}

// drawing, and moving points
const osPos = e => { const r = $('#os-svg').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function osDown(e) {
    if (e.button || os.drag) return; e.preventDefault(); if (document.activeElement?.id === 'os-name') document.activeElement.blur(); const [x, y] = osPos(e), g = os.G, p = os.ed.points; e.currentTarget.setPointerCapture(e.pointerId);
    let i = -1, near = 12; p.forEach((q, k) => { const d = Math.hypot(g.x(q[0]) - x, g.y(q[1]) - y); if (d < near) { near = d; i = k; } });
    if (i < 0 && p.length > 1 && p.length < 16 && x > g.x(p[0][0]) && x < g.x(p.at(-1)[0]) && Math.abs(g.y(osAt(p, g.t(x))) - y) < 9) {   // on the line: a new point, already in your hand
        const t = Math.round(g.t(x)), k = p.findIndex(q => q[0] >= t); if (p[k][0] === t) i = k; else { osPush(); p.splice(k, 0, [t, Math.round(osAt(p, t))]); os.drag = { i: k }; osPaint(); return; }
    }
    if (i >= 0) { osPush(); os.drag = { i }; } else os.drag = { free: true, raw: [[osClamp(g.t(x), ...OS_T), osClamp(g.v(y), 0, 100)]] };
    osPaint();
}
function osMove(e) {
    const d = os.drag; if (!d) return; const [x, y] = osPos(e), g = os.G, p = os.ed.points, t = osClamp(g.t(x), ...OS_T), v = osClamp(g.v(y), 0, 100);
    if (d.free) { if (t > d.raw.at(-1)[0] + .5) d.raw.push([t, v]); osPaint(); return; }
    const i = d.i, end = !i || i === p.length - 1, lo = i ? p[i - 1][0] + 1 : OS_T[0], hi = i < p.length - 1 ? p[i + 1][0] - 1 : OS_T[1];
    d.out = !end && p.length > 3 && (y < -26 || y > g.H + 26 || x < -26 || x > g.W + 26);
    let nt = Math.round(osClamp(t, lo, hi)); d.snap = !end && Math.abs(g.x(nt) - g.x(0)) < 7 && lo <= 0 && hi >= 0; if (d.snap) nt = 0;   // (the beat pulls a point onto it)
    p[i] = [nt, end ? 0 : Math.round(v)]; osPaint();
}
function osUp() {
    const d = os.drag; if (!d || !os.ed) return; os.drag = null;
    if (d.free) { const r = d.raw; if (r.length > 3 && r.at(-1)[0] - r[0][0] >= 60) { osPush(); os.ed.points = osHand(r); os.ed.from = 'drawn'; } } else if (d.out) os.ed.points.splice(d.i, 1);
    osPaint(); osAgain();
}
/** a line drawn by hand becomes a few points: silent at both ends, its top at full strength, and a top close to the beat lands on it */
function osHand(r) {
    const g = os.G, px = r.map(q => [g.x(q[0]), g.y(q[1])]);
    const thin = (a, b, eps, keep) => { let m = 0, k = -1; const [x1, y1] = px[a], [x2, y2] = px[b], L = Math.hypot(x2 - x1, y2 - y1) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((y2 - y1) * px[i][0] - (x2 - x1) * px[i][1] + x2 * y1 - y2 * x1) / L; if (d > m) { m = d; k = i; } } if (m > eps) { keep.add(k); thin(a, k, eps, keep); thin(k, b, eps, keep); } };
    let p, eps = 3; do { const keep = new Set([0, r.length - 1]); thin(0, r.length - 1, eps, keep); p = [...keep].sort((a, b) => a - b).map(i => [...r[i]]); eps *= 1.4; } while (p.length > 12);
    const top = Math.max(...p.map(q => q[1])) || 1; p = p.map(q => [q[0], q[1] / top * 100]); if (p[0][1] > 4) p.unshift([p[0][0] - 1, 0]); if (p.at(-1)[1] > 4) p.push([p.at(-1)[0] + 1, 0]);
    if (p.length < 3) p.splice(1, 0, [(p[0][0] + p.at(-1)[0]) / 2, 100]);
    const tp = p.find(q => q[1] >= 99.5)[0]; if (Math.abs(tp) <= 60) p = p.map(q => [q[0] - tp, q[1]]); return osTidy(p);
}

// ---- Try it: only a click starts it; Stop, Esc, closing, another tab or clip, a video that plays and a toy that's gone end it. The engine ends it after a minute
async function osTry() {
    const ed = os.ed; if (!ed || ed.points.length < 3) return; video().pause(); const n = os.tn = (os.tn || 0) + 1; let real = false;
    try { real = await invoke('shape_try', { shape: osShape(), width: osW(), close: os.close, on: false }); } catch (e) { reportError(e); }
    if (os.ed !== ed || n !== os.tn) { if (real && !os.play) invoke('vibe_stop').catch(() => {}); return; }
    os.play = true; os.real = real; os.t0 = performance.now(); osTryBtn();
}
/** the line changed while it plays: the toy goes on with the new one */
function osAgain() { if (!os.play || !os.real) return; if (os.ed.points.length < 3) return osStop(); invoke('shape_try', { shape: osShape(), width: osW(), close: os.close, on: true }).catch(reportError); }
function osStop(ended = false) {
    os.tn = (os.tn || 0) + 1; if (!os.play) return; os.play = false; if (os.real && !ended) invoke('vibe_stop').catch(() => {}); os.real = false;
    if (os.win) { [...os.win.querySelectorAll('.os-now')].forEach(l => l.classList.add('hidden')); os.win.querySelector('.os-toy i').style.height = '0%'; osTryBtn(); }
}
function osTryBtn() {
    const b = os.win.querySelector('[data-osw="try"]'), h = os.play ? '<i class="os-sq"></i>Stop' : '<i class="os-tri"></i>Try it on the toy'; if (b._h !== h) b.innerHTML = b._h = h; b.classList.toggle('os-stop', os.play);
    putText(os.win.querySelector('.os-toyn'), !os.play ? 'nothing plays' : os.real ? 'plays on your toy' : 'only shown: no vibrator is connected');
}
function osFrame() {
    if (!osOn()) return; const c = os.ed.c;
    if (cur !== c || !osA() || !!osA().fix !== !!os.ed.a?.fix || osA().toy === 'stroke' || fs || inVibe || !$('#v-fun').classList.contains('on') || !$('#fun-studio').offsetWidth) return osClose();
    if (!os.play) return; if ($('#ask-pop.on') || !video().paused || !os.real && performance.now() - os.t0 > 6e4) return osStop();
    const b = [...os.win.querySelectorAll('.os-p')][+os.close], r = b._r; if (!r) return; const t = (performance.now() - os.t0) % (Math.floor(r.len / 20) * 20), l = b.querySelector('.os-now'); [...os.win.querySelectorAll('.os-now')].forEach(x => x.classList.toggle('hidden', x !== l));
    l.setAttribute('x1', t / r.len * 300); l.setAttribute('x2', t / r.len * 300); os.win.querySelector('.os-toy i').style.height = Math.round(osAt(r.line, t)) + '%';
}
whenRead(() => {
    everyFrame(osOn, osFrame);
    listen('vibe', v => { if (os.play && os.real && v !== 'shape' && performance.now() - os.t0 > 200) osStop(true); }); listen('stopped', () => osStop(true));
    $('#fun-studio').addEventListener('click', e => { const p = e.target.closest('[data-os-pick]'), b = e.target.closest('[data-os]'); if (p && !p.disabled) { const id = p.dataset.osPick, s = osById(id) || (osOf(osA())?.id === id ? osOf(osA()) : null); if (s) osWear(s); } else if (b && !b.disabled) osDo(b.dataset.os); });
    addEventListener('keydown', e => {
        if (e.target.id === 'os-ren') { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); osDo(e.key === 'Enter' ? 'named' : 'unnamed'); } return; }
        if (!osOn() || $('.s-modal.on, #ask-pop.on, .cpop')) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (os.play) osStop(); else if (!os.win.querySelector('.os-menu').classList.contains('hidden')) os.win.querySelector('.os-menu').classList.add('hidden'); else osClose(); }
        else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z' && e.target.id !== 'os-name') { e.preventDefault(); e.stopPropagation(); osBack(); }
    }, true);
}, 0);
