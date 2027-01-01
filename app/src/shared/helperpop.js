'use strict';
/* 1.186.0 (TODO 255, the user: "on hover the thing isnt really playing on the video well … and also the video itself is hopping … What if we have a
   popup come up on hover that has the same frame from the video in it but it plays in a reasonable loop?"): pointing at a look or an effect in
   steamyhelper's tray plays it in a small popup beside the window, on the frame that's on the screen now. The video itself is never touched.
   The effects are helperfx.js's own (HFX.paint on a frame of ours). Most play on SHOW, clear hits without an end; the ones about a moment of the song play
   just that moment (HP_AT) and fade out and in where it starts again. Censored mode: the frame is only a few big squares, or none (cover). */
const HP_AT = { charge: [29, 33.6], count: [29.8, 32.6], words: [31.8, 34.8], leak: [32.6, 38], wash: [30, 35], finale: [66, 71.5], rest: [48.6, 55.4], aurora: [0, 8] };
const hp = { el: null, tile: null, on: false, mix: null, at: null, src: null, opts: null, base: null, from: 0, wait: 0, hold: 0, mute: null };

/** the frame on the screen now, on a canvas of its own. null: nothing to show, the made-up clouds play instead */
function hpFrame(w, h) {
    const v = video(); if (!cur || !v || v.readyState < 2 || !v.videoWidth || v.classList.contains('hidden')) return null;
    const hid = czHas('player'), look = S?.censor?.look; if (hid && (look === 'cover' || look === 'silk')) return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    try {
        if (!hid) { g.drawImage(v, 0, 0, w, h); return c; }
        const s = document.createElement('canvas'), k = 12 / Math.max(w, h); s.width = Math.max(2, Math.round(w * k)); s.height = Math.max(2, Math.round(h * k)); s.getContext('2d').drawImage(v, 0, 0, s.width, s.height);
        g.imageSmoothingEnabled = look === 'blur'; g.drawImage(s, 0, 0, w, h); return c;
    } catch (_) { return null; }
}
function hpShow(b, hold = 0) {
    const l = b.dataset.look && hlpLooks().find(x => x.id === b.dataset.look), e = HFX.BY[b.dataset.fx]; if (!l && !e) return hpHide();   // (*No helper*: nothing to play)
    clearTimeout(hp.wait); clearTimeout(hp.hold); if (hold) hp.hold = setTimeout(hpHide, hold);
    if (!hp.el) { hp.el = document.createElement('div'); hp.el.id = 'hlp-pop'; hp.el.className = 'hlp-pop'; hp.el.setAttribute('aria-hidden', 'true'); hp.el.innerHTML = '<canvas></canvas><div><b></b><em></em><p></p></div>'; document.body.append(hp.el); }
    const p = hp.el, cv = p.firstChild, v = video(), a = v?.videoWidth ? clamp(v.videoWidth / v.videoHeight, .5, 2.4) : 16 / 9, r = b.getBoundingClientRect(), win = (hlpT.el || b).getBoundingClientRect(), most = Math.max(90, innerHeight - 170);
    let W = a >= 1 ? 400 : 400 * a * 1.15, H = W / a; const k = Math.min(1, 320 / H, most / H, (innerWidth - 16) / W); W = Math.round(W * k); H = Math.round(H * k);
    const full = l?.h && hlpFull(l.h), calm = hlpCalm && (e ? ['punch', 'shake', 'sway', 'flash'].includes(e.id) : false);
    hp.mix = l ? hlpLookMix(l) : { [e.id]: e.old ? 1 : Math.max(1.25, hlpAmt(helper(), e.id)) };
    hp.at = l ? hlpLoop(l) : HP_AT[e.id] || null; hp.src = hp.at ? null : HFX.SHOW; hp.opts = hlpOpts(() => full || helper()); hp.tile = b; hp.from = performance.now();
    p.querySelector('b').textContent = l ? l.name : e.name; p.querySelector('em').textContent = l ? '' : hlpWhen(e); p.querySelector('p').textContent = calm ? 'Easy on the eyes is on (under Looks), so this one holds still.' : l ? l.say ? l.say[0].toUpperCase() + l.say.slice(1) + '.' : 'The helper of this style.' : e.see;
    p.style.width = Math.max(W, 236) + 'px'; cv.style.width = W + 'px'; cv.style.height = H + 'px'; const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); hp.base = hpFrame(cv.width, cv.height);
    const x = win.left - p.offsetWidth - 12 >= 8 ? win.left - p.offsetWidth - 12 : Math.min(win.right + 12, innerWidth - p.offsetWidth - 8), y = clamp(r.top + r.height / 2 - p.offsetHeight / 2, 56, Math.max(56, innerHeight - p.offsetHeight - 8));   // (1.196.0: beside the window, on the video)
    if (!hp.on) { p.style.transition = 'none'; } p.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; if (!hp.on) { p.offsetWidth; p.style.transition = ''; }
    p.classList.add('on'); hp.on = true; hpDraw(); frWake();
}
function hpHide() { clearTimeout(hp.wait); clearTimeout(hp.hold); hp.wait = hp.hold = 0; if (!hp.on) return; hp.on = false; hp.tile = hp.base = null; hp.el.classList.remove('on'); }
/** (bug hunt B23) a covered picture is taken, or censored mode switches: the popup shows a frame of the video, so it goes at once */
function hpGone() { hpHide(); const c = hp.el?.firstChild; if (c) c.width = c.width; }
function hpDraw() {
    if (!hp.on) return; if (!hp.tile?.isConnected) return hpHide();
    const cv = hp.el.firstChild, g = cv.getContext('2d'), d = cv.width / Math.max(1, cv.clientWidth), W = cv.width / d, H = cv.height / d, t = performance.now() - hp.from, o = hp.opts(); let ts = 4000 + t, mix = hp.mix, k = 1;
    if (hp.at) { const len = (hp.at[1] - hp.at[0]) * 1000, q = t % len; ts = hp.at[0] * 1000 + q; k = Math.min(1, (len - q) / 260, t < len ? 1 : q / 260); }   // (a moment of the song: it fades out and in where it starts again)
    if (!hp.base) HFX.clouds(t);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    HFX.paint(g, W, H, ts, mix, { ...o, src: hp.src, base: hp.base, master: Math.max(0, k), pic: o.colour === 'pic' ? hlpPic() : null });
}
everyFrame(() => hp.on, hpDraw);
/** the tray's tiles: rest on one a moment, then it plays; the next one comes at once. A click, a drag or a slider ends it */
function hpBind(r) {
    r.addEventListener('pointerover', e => {
        const b = e.target.closest('[data-look], [data-fx]'); if (e.pointerType === 'touch' || !b || b === hp.tile || e.buttons) return;
        if (e.target.closest('.sw')) { clearTimeout(hp.wait); return; } if (hp.mute && hp.mute !== b) hp.mute = null; if (hp.mute === b) return;
        clearTimeout(hp.wait); if (hp.on) hpShow(b); else hp.wait = setTimeout(() => { if (b.isConnected && b.matches(':hover')) hpShow(b); }, 140);
    });
    r.addEventListener('pointerout', e => { const b = e.target.closest('[data-look], [data-fx]'); if (!b || b.contains(e.relatedTarget)) return; if (hp.mute === b) hp.mute = null; if (hp.hold || e.relatedTarget?.closest?.('[data-look], [data-fx]')) return;
        clearTimeout(hp.wait); if (hp.on && r.contains(e.relatedTarget)) hp.wait = setTimeout(hpHide, 90); else hpHide(); });   // (the thin gap between two tiles: no blink)
    r.addEventListener('pointerdown', e => { hp.mute = e.target.closest('[data-look], [data-fx]'); hpHide(); }, true);
    // the row moves: away, and where the mouse rests afterwards it plays again
    r.addEventListener('scroll', e => { if (hp.hold || !e.target.matches?.('.hw-body')) return; hpHide(); hp.wait = setTimeout(() => { const b = r.querySelector('.h2-look:hover'); if (b && b !== hp.mute && !rowD.on && !rowD.b && !hlpT.drag) hpShow(b); }, 180); }, true);
}

/* 1.186.0 (TODO 254, the user: "why cant i drag with the mouse here?"): a row that runs sideways follows the mouse: press and pull, also on a tile. From 5 px
   on it's a drag, so letting go picks nothing; it glides out softly. A new row like that goes into ROWS. */
const ROWS = '.patterns';
const rowD = { b: null, on: false, x: 0, at: 0, v: 0, lx: 0, lt: 0, ate: 0, fly: null };
const rowCan = b => b.scrollWidth > b.clientWidth + 2;
document.addEventListener('pointerdown', e => {
    rowD.fly = rowD.b = null; rowD.on = false; rowD.ate = 0; if (e.button || e.pointerType === 'touch' || !e.target.closest) return;
    const b = e.target.closest(ROWS); if (!b || e.target.closest('input, textarea') || !rowCan(b)) return;
    Object.assign(rowD, { b, x: e.clientX, at: b.scrollLeft, v: 0, lx: e.clientX, lt: performance.now() });
}, true);
document.addEventListener('pointermove', e => {
    const d = rowD; if (!d.b) return; if (!(e.buttons & 1) || !d.b.isConnected) return rowEnd();
    if (!d.on) { if (Math.abs(e.clientX - d.x) < 5) return; d.on = true; d.x = e.clientX; d.at = d.b.scrollLeft; try { d.b.setPointerCapture(e.pointerId); } catch (_) {} d.b.classList.add('row-drag'); hpHide(); tipHide(); }
    e.preventDefault(); d.b.scrollLeft = d.at - (e.clientX - d.x);
    const t = performance.now(), dt = Math.max(1, t - d.lt); d.v = d.v * .6 + (d.lx - e.clientX) / dt * .4; d.lx = e.clientX; d.lt = t;
}, true);
function rowEnd() {
    const d = rowD, b = d.b; d.b = null; if (!b || !d.on) return; d.on = false; b.classList.remove('row-drag'); d.ate = performance.now();
    if (performance.now() - d.lt < 80 && Math.abs(d.v) > .08) { d.fly = { b, v: clamp(d.v, -3, 3), at: b.scrollLeft, t: performance.now() }; frWake(); }
}
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, rowEnd, true);
document.addEventListener('wheel', () => { rowD.fly = null; }, { capture: true, passive: true });
document.addEventListener('click', e => { if (rowD.ate && performance.now() - rowD.ate < 300) { rowD.ate = 0; e.stopPropagation(); e.preventDefault(); } }, true);
everyFrame(() => !!rowD.fly, () => {
    const f = rowD.fly; if (!f) return; const t = performance.now(), dt = Math.min(50, t - f.t); f.t = t; f.at += f.v * dt; f.v *= Math.exp(-dt / 220); f.b.scrollLeft = f.at;
    if (Math.abs(f.v) < .02 || !f.b.isConnected || f.at < 0 || f.at > f.b.scrollWidth - f.b.clientWidth) rowD.fly = null;
});
