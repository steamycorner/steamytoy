'use strict';
// 1.88.0, Road No165 (the user: "we also need the same refresh for the patchnote popup in steamytoy." · the pick: "1, see it. Make sure it
// followed the steamytoy look and ci") – What's new in the frame of the Settings popup: the big news on the left, each with its moving picture
// and its headline on the right, the small things under them, and *Every version* as its own page with a search. It starts under the top
// bar, so Stop stays bright. The words come from whatsnew.js: every head you haven't seen is one of the big news; who comes from the public
// 1.17 gets WHATS_NEW_20 instead of hundreds of lines. A news without a picture gets steamytoy's steam, with the same limits as in Settings
// (none while Pro, the queue or steamy4k works, with Windows' fewer animations or without WebGL2). Nothing runs while it is closed.

const WNX_IC = { home: 'i-heart', lib: 'i-folder', play: 'i-play', fun: 'i-zap', edit: 'i-beat', export: 'i-up', k4: 'i-full', settings: 'i-gear' };
const WNX_TINT = { settings: [.22, .95, 1], k4: [.22, .95, 1], lib: [.22, .95, 1] };   // (pink and cyan only: the other colours belong to the kinds of script)
const WNX_SMALL = 8;   // small things in the list; the rest is in Every version
const wnx = { on: false, big: [], small: [], more: 0, gone: [], line: '', n: 0, every: false, raf: 0, t0: 0, last: 0, fl: null, cv: null, s: null, timer: 0, no: false };
const wnxIc = tab => `<svg class="i"><use href="#${WNX_IC[tab] || 'i-heart'}"/></svg>`;
const wnxQ = () => $('#wnx-q').value.trim().toLowerCase();
/** "settings you can see" → "Settings you can see"; steamytoy's own names stay small */
const wnxCap = x => { const s = `${x.title.trim()} ${x.hi || ''}`.trim(); return /^(steamy|vibe)/.test(s) ? s : s[0].toUpperCase() + s.slice(1); };
/** a tab that is still there (steamyhero and the old steamyvibe tab are hidden: their news stay in Every version) */
const wnxTabOk = tab => tab === 'settings' || !tab || !!document.querySelector(`:is(.tab, .xb)[data-view="${tab}"]:not(.hidden)`);

/** what the popup shows: for somebody who was last here with `since` (null: opened by hand, the newest three versions) */
function wnxData(since) {
    const all = wnList(), B = typeof WHATS_NEW_20 !== 'undefined' ? WHATS_NEW_20 : null;
    if (since && B && cmpVer(since, B.below) < 0)
        return { big: B.big, small: B.small, more: 0, gone: B.gone || [], line: `a lot happened since ${String(since).split('.').slice(0, 2).join('.')}` };
    const mine = since ? all.filter(e => cmpVer(e.v, since) > 0) : [], pool = mine.length ? mine : all.slice(0, 3);
    const big = pool.filter(e => e.head && wnxTabOk(e.head.tab ?? e.tab)).map(e => ({ ...e.head, tab: e.head.tab ?? e.tab }));
    // a headline tells its own version's lines (all of them, or head.hide: those line numbers); the others are the small things
    const told = (e, i) => !!e.head && wnxTabOk(e.head.tab ?? e.tab) && (e.head.hide ? e.head.hide.includes(i) : true);
    const small = pool.flatMap(e => e.items.map((t, i) => ({ e, t, i }))).filter(x => !told(x.e, x.i)).map(({ e, t, i }) => [(e.tabs ? e.tabs[i] : e.tab) || '', t]);
    return { big, small: small.slice(0, WNX_SMALL), more: Math.max(0, small.length - WNX_SMALL), gone: [],
        line: mine.length ? `${mine.length} ${mine.length === 1 ? 'update' : 'updates'} since you were last here` : '' };
}
function openWhatsNew(since = null) {
    Object.assign(wnx, wnxData(since), { n: 0, on: true, t0: performance.now() });
    wnx.every = !wnx.big.length;   // (nothing big: the list itself)
    $('#wnx-q').value = '';
    $('#wnx-v').textContent = `steamytoy ${appVersion()}${wnx.line ? ' · ' + wnx.line : ''}`;
    $('#whatsnew').classList.add('on');
    wnxDraw();
}
function closeWhatsNew() {
    wnx.on = false; cancelAnimationFrame(wnx.raf); wnx.raf = 0; wnxSteamEnd();
    $('#whatsnew').classList.remove('on');
    if (cmpVer(appVersion(), S.whats_new_seen || '0') > 0) { S.whats_new_seen = appVersion(); save(); }
}
function wnGo(view) { closeWhatsNew(); if (view === 'settings') return openSettings(); if (view && typeof show === 'function') show(view); }

function wnxMain() {
    const q = wnxQ();
    if (wnx.every || q) {
        const words = q.split(/\s+/).filter(Boolean), fits = t => { t = t.toLowerCase().replace(/’/g, "'"); return words.every(w => t.includes(w.replace(/’/g, "'"))); };
        const L = wnList().map(e => ({ e, s: e.items.filter(t => !q || fits(t + ' ' + e.v)) })).filter(x => x.s.length);
        return `<div class="wnx-ev">${L.map(({ e, s }) => `<div class="wn-row"><span><b>${esc(e.v)}</b><small>${esc(e.date || '')}</small></span><div>${s.map(t => `<p>${esc(t)}</p>`).join('')}</div></div>`).join('')
            || `<p class="sx-none">Nothing with “${esc($('#wnx-q').value.trim())}”.</p>`}</div>`;
    }
    const x = wnx.big[wnx.n], name = wnTabName(x.tab), chip = x.tab === 'settings' ? '<span class="wn-chip">Settings</span>' : wnChip(x.tab);
    return `<div class="wnx-m"><div class="pic">${x.pic ? `<canvas data-pic="${esc(x.pic)}"></canvas>` : `<div class="sym" data-steam="${esc(x.tab || '')}">${x.sym ? `<b>${esc(x.sym)}</b>` : wnxIc(x.tab)}</div>`}</div>
        <div class="wn-hero"><div>${chip}</div><h2>${esc(x.title.trim())}${x.hi ? ` <span>${esc(x.hi)}</span>` : ''}</h2><p>${esc(x.text || '')}</p>
        ${x.go === false || !x.tab ? '' : `<div class="wn-go"><button class="s-btn s-btn-primary" data-go="${esc(x.tab)}">Show me ${esc(name)}</button></div>`}</div></div>`;
}
function wnxDraw() {
    const nav = $('#wnx-nav'), sc = nav.querySelector('.wnx-l')?.scrollTop || 0, ev = wnx.every || !!wnxQ();
    const row = (tab, t) => `<div class="wnx-s">${wnxIc(tab)}<span>${esc(t)}</span></div>`;
    nav.innerHTML = `<div class="wnx-l">${wnx.big.map((x, i) => `<button data-n="${i}" class="${i === wnx.n && !ev ? 'on' : ''}">${wnxIc(x.tab)}<span>${esc(wnxCap(x))}</span></button>`).join('')}
        ${wnx.small.length ? `<p class="sx-gl">Small things</p>${wnx.small.map(s => row(s[0], s[1])).join('')}` : ''}
        ${wnx.more ? `<div class="wnx-s"><i class="i"></i><button class="wn-link" data-every>and ${wnx.more} more</button></div>` : ''}
        ${wnx.gone.length ? `<p class="sx-gl">New names</p>${wnx.gone.map(s => row('home', s)).join('')}` : ''}</div>
        <div class="wn-foot"><button class="wn-link ${ev ? 'on' : ''}" data-every>Every version</button><button class="wn-link" data-discord>Join the Discord</button></div>`;
    nav.querySelector('.wnx-l').scrollTop = sc;
    wnxSteamEnd();   // (its canvas lives in the picture that is drawn again)
    $('#wnx-main').innerHTML = wnxMain();
    const m = $('#wnx-main').firstElementChild; if (m) m.scrollTop = 0;
    if (!wnx.raf) wnx.raf = requestAnimationFrame(wnxTick);
    wnxSteam();
}
/** ↑ ↓ ← → walk through the big news */
function wnxKey(e) {
    const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!k || wnx.every || wnxQ() || !wnx.big.length) return;
    e.preventDefault(); wnx.n = clamp(wnx.n + k, 0, wnx.big.length - 1); wnxDraw(); $('#wnx-nav .on')?.scrollIntoView({ block: 'nearest' });
}
function bindWhatsNew() {
    const w = $('#whatsnew'), q = $('#wnx-q');
    w.addEventListener('mousedown', e => { if (e.target === w) closeWhatsNew(); });
    q.oninput = () => { wnx.every = !q.value.trim() && !wnx.big.length; wnxDraw(); };   // (bug hunt F93: emptied with Backspace and no big news = Every version, as Esc does; before it threw)
    q.onkeydown = e => { if (e.key !== 'Escape') return; e.stopPropagation(); if (q.value) { q.value = ''; wnx.every = !wnx.big.length; wnxDraw(); } else closeWhatsNew(); };
    w.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'wnx-x') closeWhatsNew();
        else if (b.dataset.go) wnGo(b.dataset.go);
        else if (b.dataset.n != null) { wnx.n = +b.dataset.n; wnx.every = false; q.value = ''; wnxDraw(); }
        else if (b.dataset.every != null) { wnx.every = true; q.value = ''; wnxDraw(); }
        else if (b.dataset.discord != null) invoke('open_link', { target: 'discord' }).catch(fail);
    });
    w.addEventListener('pointermove', e => {   // a mouse through the steam moves it
        const s = wnx.s, b = wnx.cv?.getBoundingClientRect(); if (!s || !b?.width || e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return;
        s.x = clamp((e.clientX - b.left) / b.width, 0, 1); s.y = clamp(1 - (e.clientY - b.top) / b.height, 0, 1);
        s.dx += clamp(e.movementX / b.width, -.06, .06); s.dy -= clamp(e.movementY / b.height, -.06, .06);
    });
}

// ---- the moving picture of the news that is open (30 a second are plenty; with fewer animations it stands still)
function wnxTick(now) {
    wnx.raf = 0; if (!wnx.on) return;
    const c = $('#wnx-main canvas[data-pic]'); if (!c) return;   // (wnxDraw starts it again)
    wnx.raf = requestAnimationFrame(wnxTick);
    if (now - wnx.last < 32 || document.hidden) return; wnx.last = now;
    const w = Math.round(c.parentElement.clientWidth * 1.5), h = Math.round(c.parentElement.clientHeight * 1.5); if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    try { wnxPic(c, c.dataset.pic, seeCalm() ? 1.2 : Math.max(0, now - wnx.t0) / 1000); } catch (e) { console.warn("what's new picture", e); cancelAnimationFrame(wnx.raf); wnx.raf = 0; }
}
// ---- the steam where a news has no picture
const wnxSteamOk = () => STEAM.on && !wnx.no && !stmNo && !seeCalm() && !auFlow && !lqRun && !k4Run;
function wnxSteam() {
    const at = wnx.on && $('#wnx-main [data-steam]');
    if (!at || !wnxSteamOk()) { wnxSteamEnd(); return; }
    if (!wnx.fl) {
        const cv = document.createElement('canvas'); cv.className = 'stm'; cv.width = 640; cv.height = 320;
        try { wnx.fl = steamFluid(cv, 2); } catch (e) { wnx.no = true; console.info("what's new: no steam –", e?.message || e); return; }
        cv.addEventListener('webglcontextlost', () => { if (wnx.cv === cv) { wnx.no = true; wnxSteamEnd(); } });
        wnx.cv = cv;
        wnx.s = { t: Math.random() * 60, pc: .5, end: 0, x: .5, y: .1, dx: 0, dy: 0, tint: [...(WNX_TINT[at.dataset.steam] || [1, .24, .95])], amt: 0 };
    }
    at.before(wnx.cv);
    if (!wnx.timer) wnx.timer = setTimeout(wnxSteamTick, 45);
}
function wnxSteamEnd() {
    clearTimeout(wnx.timer); wnx.timer = 0; const f = wnx.fl, cv = wnx.cv; wnx.fl = wnx.cv = wnx.s = null;
    cv?.remove(); try { f?.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}
}
function wnxSteamTick() {
    wnx.timer = 0; if (!wnx.fl) return;
    if (!wnx.on || !wnx.cv.isConnected || !wnxSteamOk()) { wnxSteamEnd(); return; }
    if (!document.hidden) {
        const s = wnx.s; s.amt = Math.min(1.1, s.amt + .06); s.t += .035;
        try { if (s.warm === undefined) { s.warm = 1; for (let i = 0; i < 30; i++) { s.t += .05; wnx.fl.step(.05, s); } } wnx.fl.step(.035, s); wnx.fl.draw(s); } catch (_) { wnx.no = true; wnxSteamEnd(); return; }
    }
    wnx.timer = setTimeout(wnxSteamTick, 1000 / STEAM.fps - 4);
}

// ---- the moving pictures: drawn in a 640 x 360 world, fitted into any box, made of what steamytoy shows
function wnxPic(cv, k, t) {
  const g = cv.getContext('2d'), s = Math.min(cv.width / 640, cv.height / 360), M = '#ff3df2', Y = '#39f3ff', A = '#ffb547', G = '#5ee6a0', V = '#9b6bff', R = '#ff5c7a', DN = '#3ddc84';
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(s, 0, 0, s, (cv.width - 640 * s) / 2, (cv.height - 360 * s) / 2);
  const ext = (cv.width / s - 640) / 2, X0 = -ext, X1 = 640 + ext;   // a wide box shows more to both sides
  const box = (x, y, w, h, f, st, lw = 1.5) => { if (f) { g.fillStyle = f; g.fillRect(x, y, w, h); } if (st) { g.strokeStyle = st; g.lineWidth = lw; g.strokeRect(x, y, w, h); } };
  const txt = (w, x, y, c = '#fff', z = 18, al = 'left', b = 700) => { g.fillStyle = c; g.font = `${b} ${z}px "Segoe UI",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(w, x, y); };
  const line = (f, c, a = X0, b = X1, w = 4) => { g.beginPath(); for (let x = a; x <= b; x += 3) x === a ? g.moveTo(x, f(x)) : g.lineTo(x, f(x)); g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.stroke(); };
  const vid = (x, y, w, h, i = 0, a = 1) => { const q = g.createLinearGradient(x, y, x + w, y + h), c = [['#41175a', '#0c2a44'], ['#0c2a44', '#41175a'], ['#35134a', '#12203f'], ['#12203f', '#4a1650']][i % 4]; q.addColorStop(0, c[0]); q.addColorStop(1, c[1]); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x, y, w, h); g.globalAlpha = 1; };
  const star = (x, y, r, f, c) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); if (f) { g.fillStyle = c; g.fill(); } else { g.strokeStyle = '#b4b2bd'; g.lineWidth = 2; g.stroke(); } };
  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, cyc = n => (t % n) / n;
  const key = (w, x, y, on, c = M) => { box(x, y, 58, 58, on ? c : '#121016', on ? c : '#6b6478', 2); txt(w, x + 29, y + 30, on ? '#14061a' : '#fff', 26, 'center'); };
  const cur = (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 24); g.lineTo(x + 6, y + 18); g.lineTo(x + 16, y + 18); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke(); };

  if (k === 'settings') {
    const c = cyc(6), on = c > .3 && c < .85;
    ['Max vibration', 'Soft start', 'Skip quiet parts', 'Ramp-up'].forEach((w, i) => {
      const y = 54 + i * 66; box(60, y, 300, 54, i === 2 ? '#1a1720' : '#0d0b11', 'rgba(255,255,255,.1)'); txt(w, 76, y + 27, '#fff', 16, 'left', 600);
      if (i === 2) { box(304, y + 15, 42, 24, on ? M : '#1a1720', on ? M : '#6b6478'); box(on ? 325 : 307, y + 18, 18, 18, on ? '#fff' : '#9c98a6'); }
      else { const v = [64, 24, 0, 40][i]; box(262, y + 25, 84, 4, '#36323f'); box(262, y + 25, v, 4, M); box(258 + v, y + 17, 8, 20, '#fff'); }
    });
    cur(328, 224 + Math.sin(t * 2) * 3); box(392, 54, 190, 252, '#000', 'rgba(255,255,255,.14)');
    g.save(); g.beginPath(); g.rect(393, 55, 188, 250); g.clip(); line(x => 200 - (x > 487 && on ? 0 : Math.abs(Math.sin(x * .045 + (on ? 0 : t * 2))) * 100), M, 392, 582, 4);
    if (on) { box(526, 222, 7, 32, '#fff'); box(540, 222, 7, 32, '#fff'); } g.restore();
  } else if (k === 'stars') {
    const c = cyc(6), n = Math.min(5, Math.floor(c * 12));
    for (let i = 0; i < 3; i++) { const x = 46 + i * 190; vid(x, 62, 172, 226, i + 1, i === 1 ? 1 : .45); if (i === 1) box(x, 62, 172, 226, null, '#fff', 2); }
    box(236, 76, 172, 44, 'rgba(0,0,0,.6)'); for (let i = 0; i < 5; i++) star(256 + i * 33, 98, 13 + (i === n - 1 && c < .45 ? (1 - (c * 12 % 1)) * 5 : 0), i < n, A);
    const l = c > .62; g.beginPath(); g.arc(388, 148, 13, 0, 7); g.strokeStyle = l ? '#fff' : '#b4b2bd'; g.lineWidth = 2.5; g.stroke(); g.beginPath(); g.moveTo(388, 140); g.lineTo(388, 148); g.lineTo(394, 151); g.stroke();
    if (l) { box(246, 246, 152, 30, 'rgba(5,4,7,.78)', 'rgba(255,255,255,.3)'); txt('watch later', 322, 261, '#fff', 15, 'center', 600); }
    cur(c < .5 ? 250 + Math.min(4, c * 12) * 33 : 390, c < .5 ? 102 : 152);
  } else if (k === 'rest') {
    const p = t * 70, q = x => { const u = ((x + p) % 900 + 900) % 900; return u < 340 ? 0 : u < 400 ? sm((u - 340) / 60) : u < 840 ? 1 : 1 - sm((u - 840) / 60); }, on = q(320);
    line(x => 262 - q(x) * Math.abs(Math.sin((x + p) * .05)) * 120, A); box(X0, 266, X1 - X0, 2, 'rgba(255,255,255,.14)');
    g.globalAlpha = 1 - on; box(228, 62, 184, 58, '#1a1720', '#8f8b99'); g.beginPath(); g.moveTo(302, 119); g.lineTo(312, 138); g.lineTo(326, 119); g.fillStyle = '#1a1720'; g.fill(); txt('bla bla bla', 320, 91, '#fff', 21, 'center', 600); txt('resting', 320, 306, '#b4b2bd', 18, 'center', 600);
    g.globalAlpha = on; txt('and go', 320, 306, A, 18, 'center'); g.globalAlpha = 1; box(319, 150, 2, 128, '#fff');
  } else if (k === 'smooth') {
    const a = u => 190 + (Math.sin(u * 2.4) + 1) * 165, j = Math.floor(t * 7) / 7; txt('30', 70, 112, '#b4b2bd', 34, 'center'); txt('60', 70, 252, Y, 34, 'center');
    for (let i = 4; i; i--) { g.globalAlpha = .12; g.beginPath(); g.arc(a(j - i / 7), 112, 38, 0, 7); g.fillStyle = '#b4b2bd'; g.fill(); } g.globalAlpha = 1; g.beginPath(); g.arc(a(j), 112, 38, 0, 7); g.fillStyle = '#8f8b99'; g.fill();
    for (let i = 14; i; i--) { g.globalAlpha = .07; g.beginPath(); g.arc(a(t - i / 40), 252, 38, 0, 7); g.fillStyle = Y; g.fill(); } g.globalAlpha = 1; g.beginPath(); g.arc(a(t), 252, 38, 0, 7); g.fillStyle = M; g.fill();
  } else if (k === 'cards') {
    const on = Math.floor(t / 1.3) % 4; vid(X0, 0, X1 - X0, 360, 0, .35);
    [['Fun', Y], ['Fix', G], ['Beat', V], ['Hero', R]].forEach(([w, c], i) => {   // (1.183.1: Hero too)
      const x = 96 + i * 114, o = i === on, y = o ? 92 : 100; if (o) { g.shadowColor = c; g.shadowBlur = 24 * s; } box(x, y, 104, 160, '#0a090c', o ? c : 'rgba(255,255,255,.16)', 1.5); g.shadowBlur = 0; box(x - 1, y - 1, 106, 4, c); txt(w, x + 14, y + 34, c, 25, 'left', 800);
      const f = [u => 88 - Math.abs((u / 26 + t) % 2 - 1) * 70, u => 88 - Math.pow(Math.abs(Math.sin(u / 17 + t * 2)), .6) * 62, u => (Math.floor(u / 12 + t * 3) % 2 ? 28 : 84), u => 86 - Math.max(0, 1 - ((u / 20 + t * 2.2) % 1) * 1.6) * 62][i];
      line(u => y + 56 + f(u - x), o ? c : '#5d5665', x + 12, x + 92, 3);
    });
  } else if (k === 'fix') {
    const m = sm(cyc(6) * 2 - .3), x = X0 + m * (X1 - X0), p = t * 60, st = u => 180 - Math.sin((u + p) * .036) * 100, vb = u => 290 - Math.pow((1 + Math.cos((u + p) * .036 + 1.2)) / 2, 2.2) * 215;
    g.save(); g.beginPath(); g.rect(x, 0, X1 - x, 360); g.clip(); line(st, '#b4b2bd'); g.restore(); g.save(); g.beginPath(); g.rect(X0, 0, x - X0, 360); g.clip(); line(st, 'rgba(255,255,255,.16)', X0, X1, 2); line(vb, G, X0, X1, 5); g.restore(); box(x - 1, 30, 2, 300, '#fff');
  } else if (k === 'vibe') {
    const c = cyc(8), d = sm(c * 5 - 1) * (1 - sm(c * 8 - 7)), a = 1 - d * .82, s2 = Math.floor(t / 2) % 2, col = s2 ? A : G;
    g.globalAlpha = a; box(34, 40, 130, 280, '#0d0b11', 'rgba(255,255,255,.16)'); for (let i = 0; i < 5; i++) vid(46, 54 + i * 52, 106, 42, i, a * .8);
    vid(184, 40, 420, 234, 1); g.globalAlpha = a; box(184, 284, 420, 36, '#0d0b11', 'rgba(255,255,255,.16)'); g.globalAlpha = 1;
    line(u => 303 - (s2 ? Math.abs(Math.sin(u * .05 + t * 3)) * 11 : Math.sin(u * .035 + t * 3) * 9), col, 196, 592, 3); key('V', 365, 128, t % 2 < .35, col);
  } else if (k === 'control') {
    const c = cyc(9), z = c > .12 && c < .3, e = c > .42 && c < .47, xx = c > .74 && c < .94, f = u => u < .12 ? .6 : u < .3 ? .05 : u < .42 ? .65 : u < .58 ? .08 : u < .74 ? .08 + (u - .58) * 3.4 : u < .94 ? 1 : .6;
    line(u => { const v = ((c + (u - 320) / 1500) % 1 + 1) % 1; return 214 - f(v) * Math.abs(Math.sin(u * .07 + t * 6)) * 150; }, xx ? R : M, X0, X1, 5); box(X0, 218, X1 - X0, 2, 'rgba(255,255,255,.14)'); box(319, 40, 2, 178, 'rgba(255,255,255,.5)');
    [['Z', 'rest', z], ['E', "I'm close", e], ['X', 'finish', xx]].forEach(([w, n, o], i) => { key(w, 141 + i * 150, 244, o, i === 2 ? R : M); txt(n, 170 + i * 150, 322, o ? '#fff' : '#b4b2bd', 16, 'center', 600); });
  } else if (k === 'export') {
    const m = sm(cyc(5) * 2.2 - .5), x = 60 + m * 375, y = 272 - Math.sin(m * Math.PI) * 110 - m * 130; vid(60, 82, 180, 112, 2); box(60, 210, 180, 34, '#0d0b11', 'rgba(255,255,255,.25)'); txt('old script', 150, 227, '#b4b2bd', 15, 'center', 600);
    const ok = m >= .95; box(420, 92, 180, 190, '#0d0b11', ok ? DN : 'rgba(255,255,255,.25)', 2); box(420, 76, 74, 16, ok ? DN : '#4a4456'); txt('your folder', 510, 256, '#fff', 16, 'center', 600);
    box(x, y, 150, 34, ok ? DN : M); txt(ok ? 'exported' : 'new script', x + 75, y + 17, '#08080c', 16, 'center');
  } else if (k === 'home') {
    const b = .5 + .5 * Math.sin(t * 3), w = Math.floor(t / 2.5) % 5, LN = 'rgba(255,255,255,.16)'; box(40, 40, 200, 280, '#0a090c', LN);
    const q = g.createRadialGradient(140, 130, 6, 140, 130, 66); q.addColorStop(0, 'rgba(255,61,242,' + (.25 + b * .4) + ')'); q.addColorStop(1, 'rgba(255,61,242,0)'); g.fillStyle = q; g.fillRect(60, 50, 160, 160);
    for (const r of [52, 62 + b * 6]) { g.beginPath(); g.arc(140, 130, r, 0, 7); g.strokeStyle = r === 52 ? M : 'rgba(255,61,242,.5)'; g.lineWidth = 2; g.stroke(); }
    txt(Math.round(30 + b * 60) + '', 140, 131, '#fff', 36, 'center', 800);
    for (let i = 0; i < 3; i++) { const x = 54 + i * 60, o = i === Math.floor(t / 2) % 3; box(x, 248, 52, 52, o ? '#210c20' : '#0e0c10', o ? M : LN); line(u => 274 - [Math.sin((u - x) / 6) * 9, ((u - x) % 17) - 8, Math.floor((u - x) / 11) % 2 ? 9 : -9][i], o ? M : '#b4b2bd', x + 8, x + 44, 2); }
    [[256, 40, 208, 134, M], [472, 40, 128, 134, Y], [256, 182, 110, 138, V], [374, 182, 110, 138, Y], [492, 182, 108, 138, A]].forEach((r, i) => { vid(r[0], r[1], r[2], r[3], i, i === w ? 1 : .6); box(r[0], r[1] + r[3] - 3, r[2], 3, r[4]); if (i === w) box(r[0], r[1], r[2], r[3], null, M, 2); });
  } else if (k === 'gentle') {
    const p = t * 80, per = 200, tri = u => Math.abs(((u % per + per) % per) / per * 2 - 1), soft = u => { let a = 0; for (let i = -4; i <= 4; i++) a += tri(u + i * 9); return a / 9; }, y = 282 - soft(320 + p) * 204;
    line(u => 290 - tri(u + p) * 220, 'rgba(255,255,255,.3)', X0, X1, 2); line(u => 282 - soft(u + p) * 204, M, X0, X1, 6); g.beginPath(); g.arc(320, y, 17, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(320, y, 9, 0, 7); g.fillStyle = M; g.fill();
  }
}
