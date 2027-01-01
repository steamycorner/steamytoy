'use strict';
// 1.86.0, Road No163 (the user: "3, see it. But one thing to add, if there is no example video to play, it should be just something else,
// maybe something cool, idk") – the right side of Settings: what the row under the mouse does, as a small moving picture. A row without one
// gets steamytoy's own steam in the page's colour, with the page's sign or the row's keys in front; a flipped switch blows a puff.
// Nothing of it runs while Settings is closed or the window is too small for it. No steam while Pro, the queue or steamy4k works (they need
// the graphics card), with Windows' fewer animations or without WebGL2: then only the sign.

const SEE_TINT = { toys: [1, .24, .95], watch: [.22, .95, 1], lib: [.61, .42, 1], scripts: [1, .71, .28], look: [.37, .9, .63], keys: [1, .24, .95], priv: [.22, .95, 1], about: [1, .36, .55] };
const see = { on: false, row: null, page: 'toys', raf: 0, t0: 0, last: 0, fl: null, cv: null, s: null, timer: 0, puff: 0, no: false };
const seeCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const seeRoom = () => $('#modal')?.classList.contains('on') && getComputedStyle($('#set-side')).display !== 'none';
const seeSteamOk = () => STEAM.on && !see.no && !stmNo && !seeCalm() && !auFlow && !lqRun && !k4Run;

/** Settings opened */
function seeOpen() { see.on = true; see.t0 = performance.now(); seeRow(null); }
/** … or closed: nothing moves any more and the graphics memory goes back */
function seeClose() { see.on = false; see.row = null; cancelAnimationFrame(see.raf); see.raf = 0; seeSteamEnd(); }
/** the row under the mouse (null: the page itself) */
function seeRow(r) {
    see.row = r; $$('#modal .sx-row.look').forEach(x => x !== r && x.classList.remove('look')); r?.classList.add('look');
    const pg = r?.closest('.spage')?.dataset.p || $('#snav .on')?.dataset.p || see.page; see.page = pg;
    const nm = r?.querySelector('.t > b')?.textContent || $(`.spage[data-p="${pg}"] h2`)?.textContent || '';
    const d = r ? [...r.querySelectorAll('.t > span')].map(x => x.textContent.trim()).filter(Boolean).join(' ') : 'Point at a row and see what it does.';
    const say = r?.dataset.say || '';
    $('#see-n').textContent = nm; $('#see-d').textContent = d || say; $('#see-s').textContent = d ? say : '';
    $('#see-n').classList.toggle('cz-f', !!r?.querySelector('.t > b.cz-f')); $('#see-d').classList.toggle('cz-f', !!r?.querySelector('.t > span .cz-f'));   // (censored mode: a folder stays covered here too)
    const free = !r?.dataset.pic; $('#set-side .pic').classList.toggle('free', free);
    if (free) {
        const ks = r ? [...r.querySelectorAll('.t > kbd, .c > kbd')].map(k => k.textContent) : [], cz = r?.querySelector('.cz-key:not(.rec)')?.textContent;
        const keys = ks.length ? ks : cz && cz !== 'no key' ? cz.split(' + ') : [];
        $('#see-sym').innerHTML = keys.length ? `<div class="${keys.join('').length > 6 ? 'sm' : ''}">${keys.map(k => `<kbd>${esc(k)}</kbd>`).join('')}</div>` : ($(`#snav [data-p="${pg}"] svg`)?.outerHTML || '');
    }
    if (see.on && !see.raf) see.raf = requestAnimationFrame(seeTick);
    seeSteam();
}
/** the row's own value, read from its control – so the picture shows exactly what is set */
function seeVal(r) {
    const sw = r.querySelector('.s-switch'), n = [...r.querySelectorAll('input[type=range]')], g = [...r.querySelectorAll('.seg button')].findIndex(b => b.classList.contains('on'));
    return { on: sw ? sw.classList.contains('s-on') : true, v: n[0] ? +n[0].value : 0, b: n[1] ? +n[1].value : 0, max: n[0] ? +n[0].max : 1, i: Math.max(0, g) };
}

// ---- the steam
function seeSteam() {
    const want = see.on && seeRoom() && !see.row?.dataset.pic && seeSteamOk();
    if (!want) { if (!see.on || !seeSteamOk()) seeSteamEnd(); return; }   // (a row with a picture: it only rests, so it's there again at once)
    if (!see.fl) {
        const cv = document.createElement('canvas'); cv.className = 'stm'; cv.width = 386; cv.height = 285;
        try { see.fl = steamFluid(cv, 386 / 285); } catch (e) { see.no = true; console.info('settings: no steam –', e?.message || e); return; }
        cv.addEventListener('webglcontextlost', () => { if (see.cv === cv) { see.no = true; seeSteamEnd(); } });
        $('#see-cv').after(cv); see.cv = cv;
        see.s = { t: Math.random() * 60, pc: .5, end: 0, x: .5, y: .1, dx: 0, dy: 0, tint: [...SEE_TINT[see.page]], amt: 0 };
    }
    if (!see.timer) see.timer = setTimeout(seeSteamTick, 45);
}
function seeSteamEnd() {
    clearTimeout(see.timer); see.timer = 0; const f = see.fl, cv = see.cv; see.fl = see.cv = see.s = null;
    cv?.remove(); try { f?.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}
}
function seeSteamTick() {
    see.timer = 0; if (!see.fl) return;
    if (!see.on || !seeRoom() || !seeSteamOk()) { seeSteamEnd(); return; }
    if (see.row?.dataset.pic) return;   // (seeRow wakes it again)
    if (!document.hidden) {
        const s = see.s, to = SEE_TINT[see.page];
        s.tint = s.tint.map((v, i) => v + (to[i] - v) * .12); s.amt = Math.min(1.15, s.amt + .06);
        see.puff = Math.max(0, see.puff - .07); s.pc = .5 + see.puff * .5;
        if (see.puff) { s.x = .5; s.y = .12; s.dy += .09 * see.puff; }
        s.t += .035;
        try { if (s.warm === undefined) { s.warm = 1; for (let i = 0; i < 30; i++) { s.t += .05; see.fl.step(.05, s); } } see.fl.step(.035, s); see.fl.draw(s); } catch (_) { see.no = true; seeSteamEnd(); return; }
    }
    see.timer = setTimeout(seeSteamTick, 1000 / STEAM.fps - 4);
}

// ---- the pictures: small drawings, made of what steamytoy shows
function seeTick(now) {
    see.raf = 0; if (!see.on) return;
    if (!seeRoom() || !see.row?.dataset.pic || !see.row.isConnected) return;
    see.raf = requestAnimationFrame(seeTick);
    if (now - see.last < 32 || document.hidden) return; see.last = now;   // (30 pictures a second are plenty)
    try { seeDraw($('#see-cv').getContext('2d'), see.row.dataset.pic, seeVal(see.row), seeCalm() ? 1.2 : (now - see.t0) / 1000); } catch (e) { console.warn('settings picture', e); cancelAnimationFrame(see.raf); see.raf = 0; }
}
function seeDraw(g, k, { on, v, b, max, i }, t) {
    const W = 520, H = 380, M = stCol('--s-magenta', '#ff3df2'), CY = stCol('--s-cyan', '#39f3ff'), BEAT = stCol('--c-heat-classic', '#9b6bff'), PRO = stCol('--c-heat-pro', '#ffb547'), FIX = stCol('--c-heat-fix', '#5ee6a0');
    g.clearRect(0, 0, W, H);
    const y = f => H - 40 - f * (H - 90), pu = x => Math.pow(Math.abs(Math.sin((x * 4 + t * .5) * Math.PI)), 1.6), tri = x => 1 - Math.abs(((x * 4 + t * .6) % 1) * 2 - 1);
    const line = (f, c, w = 5, a = 0, e = W) => { g.beginPath(); for (let x = a; x <= e; x += 3) x === a ? g.moveTo(x, y(f(x / W))) : g.lineTo(x, y(f(x / W))); g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.stroke(); };
    const dash = at => { g.setLineDash([12, 10]); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, at); g.lineTo(W, at); g.stroke(); g.setLineDash([]); };
    const head = () => { g.fillStyle = '#fff'; g.fillRect((t * .22) % 1 * W, 0, 2, H); };
    const vid = glow => { const q = g.createLinearGradient(50, 50, W - 50, H); q.addColorStop(0, '#41175a'); q.addColorStop(1, '#0c2a44'); g.fillStyle = q; g.fillRect(50, 50, W - 100, H - 130);
        if (glow) { g.strokeStyle = glow; g.lineWidth = 5; g.shadowColor = glow; g.shadowBlur = 22; g.strokeRect(50, 50, W - 100, H - 130); g.shadowBlur = 0; } };
    if (k === 'limit') { const L = v / 100; line(pu, '#3a3444', 4); line(x => Math.min(pu(x), L), M); dash(y(L)); }
    else if (k === 'speed') { const L = .35 + v / 100 * .65, p = x => 1 - Math.abs(((x * 4 * L + t * .6 * L) % 1) * 2 - 1); line(tri, '#3a3444', 4); line(p, M); }
    else if (k === 'ramp') { const L = Math.max(.02, v / max * .8); line(x => pu(x) * Math.min(1, x / L), M); head(); }
    else if (k === 'timing') { const d = v / 1400; for (let n = 0; n < 6; n++) { const x = ((n / 5 - t * .08) % 1 + 1) % 1 * W; g.fillStyle = '#fff'; g.fillRect(x, 40, 3, H - 80); g.fillStyle = M; g.fillRect(x + d * W, 90, 10, H - 180); } }
    else if (k === 'range') { const a = v / 100, e = b / 100; line(x => a + (e - a) * tri(x), M); dash(y(a)); dash(y(e)); }
    else if (k === 'invert') { line(tri, '#4a4456', 4); line(x => on ? 1 - tri(x) : tri(x), M); }
    else if (k === 'fade') { line(x => pu(x) * (v ? Math.min(1, Math.max(0, (.8 - x) / .25)) : 1), M); if (v) { g.fillStyle = '#fff'; g.fillRect(.8 * W, 20, 3, H - 50); g.font = '600 26px "Segoe UI"'; g.textAlign = 'center'; g.fillText(v + ' min', .8 * W, H - 4); g.textAlign = 'left'; } }
    else if (k === 'rest') { line(x => pu(x) * (x < .25 ? 1 : x < .5 ? .02 : Math.min(1, (x - .5) / .35)), M); head(); g.fillStyle = '#b4b2bd'; g.font = '600 24px "Segoe UI"'; g.fillText('rest', .335 * W, H - 60); }
    else if (k === 'skip' || k === 'fill') { const s = x => x < .33 || x > .67; line(x => s(x) ? pu(x) : 0, M);
        if (k === 'fill' && on) line(x => s(x) ? 0 : pu(x) * .6, BEAT, 5, .34 * W, .66 * W);
        if (k === 'skip') { g.strokeStyle = on ? '#fff' : '#4a4456'; g.lineWidth = 4; g.beginPath(); g.arc(.5 * W, H - 60, .17 * W, Math.PI, 0); g.stroke(); g.beginPath(); g.moveTo(.67 * W - 14, H - 78); g.lineTo(.67 * W, H - 56); g.lineTo(.67 * W + 14, H - 78); g.stroke(); } }
    else if (k === 'line' || k === 'line2') { vid(); const l = (f, c, w) => { g.beginPath(); for (let x = 50; x <= W - 50; x += 3) g.lineTo(x, H - 18 - f(x / W) * 46); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
        if (k === 'line2' || on) l(pu, k === 'line2' ? PRO : M, 5); if (k === 'line2' && on) l(x => .5 + .45 * Math.sin(x * 14 + t * 2), CY, 2.5); }
    else if (k === 'size') { const z = [1, 1.25, 1.5, 1.75, 2][i] * .5; g.save(); g.beginPath(); g.rect(20, 20, W - 40, H - 40); g.clip(); g.translate(20, 20); g.scale(z, z); g.fillStyle = '#fff'; g.font = '700 40px "Segoe UI"'; g.fillText('home   library   vibe', 34, 62); g.fillStyle = '#41175a'; for (let n = 0; n < 4; n++) for (let q = 0; q < 3; q++) g.fillRect(34 + n * 210, 100 + q * 150, 190, 130); g.restore(); g.strokeStyle = '#454050'; g.lineWidth = 2; g.strokeRect(20, 20, W - 40, H - 40); }
    else if (k === 'tip') { g.fillStyle = '#1a1720'; g.fillRect(120, 90, 80, 70); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(160, 125, 15, 0, 7); g.stroke();
        if (on) { g.fillStyle = '#f4f2f8'; g.fillRect(120, 190, 290, 56); g.fillStyle = '#14061a'; g.font = '600 26px "Segoe UI"'; g.fillText('Play this one again', 146, 227); }
        g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(180, 140); g.lineTo(180, 182); g.lineTo(191, 172); g.lineTo(208, 170); g.closePath(); g.fill(); g.stroke(); }
    else if (k === 'neon') vid(on ? M : '');
    else if (k === 'cols' || k === 'soft') { const cs = on || k === 'soft' ? [BEAT, CY, FIX] : [M, M, M]; ['Beat', 'Fun', 'Fix'].forEach((n, q) => { g.filter = k === 'soft' ? `saturate(${100 - v}%)` : 'none'; g.fillStyle = cs[q]; g.fillRect(50, 50 + q * 98, 420, 74); g.filter = 'none'; g.fillStyle = '#14061a'; g.font = '800 32px "Segoe UI"'; g.fillText(n, 72, 98 + q * 98); }); }
}

function bindSee() {
    const m = $('#set-main');
    m.addEventListener('pointerover', e => { const r = e.target.closest?.('.sx-row'); if (r && r !== see.row) seeRow(r); });
    m.addEventListener('focusin', e => { const r = e.target.closest?.('.sx-row'); if (r && r !== see.row) seeRow(r); });   // (the keyboard too)
    // a flipped switch blows a puff
    m.addEventListener('click', e => { if (e.target.closest('.s-switch, .seg button')) { see.puff = 1; setTimeout(() => see.on && see.row && !see.row.isConnected && seeRow(null), 0); } });
    $('#set-side').addEventListener('pointermove', e => {   // a mouse through the steam moves it
        const s = see.s, b = see.cv?.getBoundingClientRect(); if (!s || !b?.width) return;
        s.x = clamp((e.clientX - b.left) / b.width, 0, 1); s.y = clamp(1 - (e.clientY - b.top) / b.height, 0, 1);
        s.dx += clamp(e.movementX / b.width, -.06, .06); s.dy -= clamp(e.movementY / b.height, -.06, .06);
    });
    addEventListener('resize', () => { if (see.on) seeRow(see.row?.isConnected ? see.row : null); });
}
