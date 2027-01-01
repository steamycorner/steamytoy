'use strict';
// 1.211.0 (TODO 336, the user on ScriptPlayer's idea 2: "yes, 2.0, go"): move along the line under the video and a small picture shows that moment.
// A second, silent copy of the video that only ever stands still: made when the mouse rests on the line, gone 20 s after or with the video. One
// jump at a time, always to where the mouse is now, so a big file is never asked for more than it can. Covered as soon as censored mode is on.
const PEEK = { v: null, box: null, of: '', want: -1, busy: false, drag: false, t: 0, off: 0 };
function peekDrop() { clearTimeout(PEEK.t); clearTimeout(PEEK.off); const v = PEEK.v; PEEK.v = null; PEEK.of = ''; PEEK.busy = false; PEEK.want = -1; if (v) { v.removeAttribute('src'); v.load(); } PEEK.box?.remove(); PEEK.box = null; }
function peekGo() { const v = PEEK.v; if (!v || PEEK.busy || PEEK.want < 0 || !v.videoWidth) return; const t = Math.min(PEEK.want, Math.max(0, v.duration - .05)); PEEK.want = -1; if (Math.abs(v.currentTime - t) < .04) { PEEK.box.classList.add('on'); return; } PEEK.busy = true; v.currentTime = t; }
function peekMake() {
    const file = cur?.info?.video_path; if (!file) return;
    const box = document.createElement('span'), v = document.createElement('video'); box.className = 'tl-pic'; box.append(v); $('#tl-tip').prepend(box);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
    PEEK.box = box; PEEK.v = v; PEEK.of = file;
    v.onloadedmetadata = () => { if (PEEK.v !== v) return; const k = Math.min(200 / v.videoWidth, 130 / v.videoHeight); if (!v.videoWidth) { box.remove(); return; } box.style.width = Math.round(v.videoWidth * k) + 'px'; box.style.height = Math.round(v.videoHeight * k) + 'px'; peekGo(); };
    v.onseeked = () => { if (PEEK.v !== v) return; PEEK.busy = false; box.classList.toggle('on', !PEEK.drag); if (!PEEK.drag) peekGo(); peekSide(); };
    v.onerror = () => { if (PEEK.v === v) { box.remove(); PEEK.busy = true; } };   // (a file it can't show: only the time, as before)
    v.src = fileSrc(file); peekBar();
}
/** a hidden beat bar is hidden here too */
function peekBar() { const b = hbGet(), box = PEEK.box; if (!box) return; box.querySelector('i')?.remove(); if (!b || hdSteps()) return; const i = document.createElement('i'); Object.assign(i.style, { left: b.r[0] * 100 + '%', top: b.r[1] * 100 + '%', width: b.r[2] * 100 + '%', height: b.r[3] * 100 + '%' }); i.classList.toggle('black', b.look === 'black'); box.append(i); }
/** never over the window's edge */
function peekSide() { const el = $('#timeline'), tip = $('#tl-tip'), h = tip.offsetWidth / 2, w = el.clientWidth, x = +tip.dataset.x || 0; if (w) tip.style.left = clamp(x, Math.min(h, w / 2), Math.max(w - h, w / 2)) + 'px'; }
(() => {
    const el = $('#timeline'), v = video();
    el.addEventListener('pointermove', e => {
        PEEK.drag = e.buttons > 0; if (!v.duration || !cur || PEEK.drag) { PEEK.box?.classList.remove('on'); return; }   // (while you drag, the big picture shows it)
        const r = el.getBoundingClientRect(), p = clamp((e.clientX - r.left) / r.width, 0, 1); $('#tl-tip').dataset.x = p * r.width;
        clearTimeout(PEEK.off); PEEK.want = p * v.duration; if (PEEK.v && PEEK.of !== cur.info.video_path) peekDrop();
        if (PEEK.v) { peekSide(); peekGo(); if (!PEEK.busy) PEEK.box.classList.add('on'); }
        else { PEEK.want = p * v.duration; clearTimeout(PEEK.t); PEEK.t = setTimeout(() => { if (!PEEK.v && !PEEK.drag && el.matches(':hover')) peekMake(); }, 120); }
    });
    el.addEventListener('pointerdown', () => { PEEK.drag = true; clearTimeout(PEEK.t); PEEK.box?.classList.remove('on'); });
    el.addEventListener('pointerenter', () => peekBar());
    el.addEventListener('pointerleave', () => { clearTimeout(PEEK.t); clearTimeout(PEEK.off); PEEK.off = setTimeout(peekDrop, 20000); });
    for (const ev of ['emptied', 'loadstart']) v.addEventListener(ev, peekDrop);
})();
