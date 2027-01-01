'use strict';
// 1.211.0 (TODO 337, the user: "Cause our censor tool does basically the same thing already. Parts of it just need to be dublicated and then packed
// into a different feature and name"): **Hide the beat bar**. Censored mode's window the other way round: you drag a box over a Cock Hero's bar and
// only that is covered, in this video, until you take it away. Since 1.216.4 its button stands in the player's
// bar beside *Script shown*, only with a Hero (the user: "Why on earth is this hero specific feature under video tools?" · "it is VIDEO specific. not global"). The file stays as it is, so Hero still reads the
// bar; while Hero asks where the beats are, the bar shows. Kept per video in localStorage `st-bar-<key>` = { r: [x, y, w, h] in parts of the
// picture, look: 'blur' | 'black', off: 1 = the bar shows, the box is remembered }; it moves and goes with the video (HD_PER in pick.js).
const hbKey = () => cur?.info?.key ? 'st-bar-' + cur.info.key : '';
/** this video's box, also when it's switched off (hbGet: only while it covers) */
const hbBox = () => { try { const b = JSON.parse(localStorage.getItem(hbKey()) || 'null'); return Array.isArray(b?.r) && b.r.length === 4 && b.r.every(Number.isFinite) && b.r[2] > .02 && b.r[3] > .008 ? b : null; } catch (_) { return null; } };
const hbGet = () => { const b = hbBox(); return b && !b.off ? b : null; };
let hbLook = 'blur', hbOpen = false, hbWas = '';
function hbSet(b) { const k = hbKey(); if (!k) return; try { if (b) localStorage.setItem(k, JSON.stringify({ r: b.r.map(x => Math.round(x * 1e4) / 1e4), look: b.look, ...(b.off ? { off: 1 } : {}) })); else localStorage.removeItem(k); } catch (_) {} hbDraw(true); }
/** where Hero found this video's bar, as the first box: all the way across, a bit higher than its dots */
function hbGuess() {
    const l = [hdGet(cur?.info?.key)].flat().find(p => p && Number.isFinite(p.y) && Number.isFinite(p.size)); if (!l) return null;
    const h = clamp(l.size * 1.8, .08, .3), y = clamp(l.y - h / 2, 0, 1 - h); return { r: [0, y, 1, h], look: hbLook };
}
/** its button, made like Script shown: eye open = you see the bar. Here with a Hero, or while a box covers this video whatever plays */
let hbSay = '';
function hbBtn() {
    const e = $('#sv-bar'); if (!e) return;
    const hid = !!cur && !!hbGet(), here = !!cur && (hid || hbOpen || heroPlays()), say = here ? hid ? 'hidden' : 'shown' : ''; if (say === hbSay) return; hbSay = say;
    e.classList.toggle('hidden', !here); e.closest('.pb-split')?.classList.toggle('hidden', !here); if (!here) { if (pbMenuFor === 'sv-bar') pbMenuClose(); return; }
    e.classList.toggle('on', !hid); e.innerHTML = `${icon(hid ? 'i-eyeoff' : 'i-eye')}<span>${hid ? 'Beat bar hidden' : 'Beat bar shown'}</span>`; if (pbMenuFor === 'sv-bar') pbMenuRender();
}
/** a click: hide it or show it again. The first time in a video you say where it is */
function hbToggle() { if (hbOpen) return hbDone(); const b = hbBox(); if (!b) return hbEdit(); hbSet({ ...b, off: !b.off }); }
/** its ▾ */
function hbMenu(m) {
    const b = hbBox();
    m.innerHTML = `<div class="svm-h"><span>This video’s beat bar</span></div>${pbSw('hide', 'Hide it in this video', !!hbGet())}<div class="hb-row"><div class="seg">${[['blur', 'Blur'], ['black', 'Black']].map(([v, n]) => `<button data-l="${v}"${(b?.look || hbLook) === v ? ' class="on"' : ''}>${n}</button>`).join('')}</div><button class="s-btn s-btn-ghost" id="hb-place">${b ? 'Move the box' : 'Draw the box'}</button></div>`;
    m.querySelector('.sw').onclick = () => { hbToggle(); if (hbOpen) pbMenuClose(); else hbMenu(m); };
    m.querySelectorAll('[data-l]').forEach(x => x.onclick = () => { hbLook = x.dataset.l; const o = hbBox(); if (o) hbSet({ ...o, look: hbLook }); hbMenu(m); });
    m.querySelector('#hb-place').onclick = () => { pbMenuClose(); hbEdit(); };
}
function hbDraw(now) {
    hbBtn();
    const el = $('#hb-bar'); if (!el) return;
    const v = video(), b = cur && v.videoWidth ? hbGet() : null, st = $('#stage');
    const show = !!cur && !!v.videoWidth && (hbOpen || !!b && !hdSteps() && !k4Ba && !document.body.classList.contains('cz-win') && !document.body.classList.contains('cz-wedit'));
    const at = show ? [st.clientWidth, st.clientHeight, v.videoWidth, v.videoHeight, hbOpen, b ? b.r.join() + b.look : ''].join('|') : '';
    if (!now && at === hbWas) return; hbWas = at;
    const r = show ? k4VideoRect() : null;
    document.body.classList.toggle('hb-on', !!r && !!b); el.classList.toggle('hidden', !r); el.classList.toggle('empty', !b);
    const i = el.firstElementChild; i.classList.toggle('hidden', !b); if (!r) return;
    Object.assign(el.style, { left: Math.floor(r.l) + 'px', top: Math.floor(r.t) + 'px', width: Math.ceil(r.w) + 1 + 'px', height: Math.ceil(r.h) + 1 + 'px' });
    if (!b) return;
    Object.assign(i.style, { left: b.r[0] * 100 + '%', top: b.r[1] * 100 + '%', width: b.r[2] * 100 + '%', height: b.r[3] * 100 + '%' });
    i.classList.toggle('black', b.look === 'black'); i.style.setProperty('--hb', Math.round(clamp(b.r[3] * r.h * .55, 16, 90)) + 'px');
    $$('#hb-ask [data-l]').forEach(x => x.classList.toggle('on', x.dataset.l === b.look));
}
function hbEdit() {
    if (!cur || !video().videoWidth) { toast('Open a video first, then hide its beat bar.'); return; }
    if (hdSteps()) { toast('Finish or cancel Hero’s steps first.'); return; }
    if (!$('#stage').offsetParent) show('play');
    if (czW.edit) czWinEdit(false); if (czB.edit) czEditEnd();
    if (!hbGet()) { const g = hbBox() || hbGuess(); if (g) hbSet({ ...g, off: 0 }); }
    hbOpen = true; document.body.classList.add('hb-edit'); hbLook = hbGet()?.look || hbLook;
    if (!$('#hb-ask')) {
        const a = document.createElement('div'); a.id = 'hb-ask'; a.className = 'cz-bar';
        a.innerHTML = `<span>Drag over the beat bar</span><div class="seg"><button data-l="blur">Blur</button><button data-l="black">Black</button></div><button class="s-btn s-btn-ghost" id="hb-off">Show the bar again</button><button class="s-btn s-btn-primary" id="hb-ok">Done</button>`;
        for (const ev of ['click', 'dblclick', 'pointerdown', 'mousedown']) a.addEventListener(ev, e => e.stopPropagation());
        a.querySelectorAll('[data-l]').forEach(x => x.onclick = () => { hbLook = x.dataset.l; const b = hbGet(); if (b) hbSet({ ...b, look: hbLook }); });
        a.querySelector('#hb-off').onclick = () => { const b = hbGet(); if (b) hbSet({ ...b, off: 1 }); hbDone(); }; a.querySelector('#hb-ok').onclick = hbDone;
        $('#stage').append(a);
    }
    $$('#hb-ask [data-l]').forEach(x => x.classList.toggle('on', x.dataset.l === hbLook));
    hbDraw(true);
}
function hbDone() { if (!hbOpen) return; hbOpen = false; document.body.classList.remove('hb-edit'); $('#hb-ask')?.remove(); hbDraw(true); }
(() => {
    const el = document.createElement('div'); el.id = 'hb-bar'; el.className = 'hidden'; el.innerHTML = '<i><b></b></i>'; $('#cz-boxes').before(el);
    for (const ev of ['click', 'dblclick', 'mousedown', 'contextmenu']) el.addEventListener(ev, e => { if (hbOpen) { e.stopPropagation(); e.preventDefault(); } });
    el.addEventListener('pointerdown', e => {
        if (!hbOpen || e.button !== 0) return; e.stopPropagation(); e.preventDefault();
        const r = el.getBoundingClientRect(), at = x => [clamp((x.clientX - r.left) / r.width, 0, 1), clamp((x.clientY - r.top) / r.height, 0, 1)];
        const key = hbKey(), [x0, y0] = at(e), was = hbGet()?.r, size = e.target.tagName === 'B', inside = !!e.target.closest('i'); let w = was;
        const move = x => {
            const [a, b] = at(x); if (hbKey() !== key) return;
            w = size && was ? [was[0], was[1], clamp(was[2] + a - x0, .03, 1 - was[0]), clamp(was[3] + b - y0, .02, 1 - was[1])]
                : inside && was ? [clamp(was[0] + a - x0, 0, 1 - was[2]), clamp(was[1] + b - y0, 0, 1 - was[3]), was[2], was[3]]
                : [Math.min(x0, a), Math.min(y0, b), Math.abs(a - x0), Math.abs(b - y0)];
            if (w[2] > .02 && w[3] > .008) hbSet({ r: w, look: hbLook });
        };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    // (another video, another tab: the box is kept, the asking ends)
    for (const ev of ['emptied', 'loadstart']) video().addEventListener(ev, () => { hbDone(); hbLook = 'blur'; hbDraw(true); });
    $('#sv-bar').onclick = hbToggle;
    for (const ev of ['loadedmetadata', 'resize']) video().addEventListener(ev, () => hbDraw(true));
    new ResizeObserver(() => hbDraw()).observe($('#stage'));
    setInterval(() => { if (hbOpen && (hdSteps() || !$('#stage').offsetParent)) hbDone(); hbDraw(); }, 400);
    document.addEventListener('keydown', e => { if (hbOpen && (e.key === 'Escape' || e.key === 'Enter')) { e.stopPropagation(); e.preventDefault(); hbDone(); } }, true);
})();
