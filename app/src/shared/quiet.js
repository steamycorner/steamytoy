'use strict';
// 1.81.0 lights out while a video plays (the user: "i want the accent colors that we have for the different script types to turn
// waaaaaaaaay down when video is playing, so the colors dont interfear with the content and/or the helper", their pick C): every fill,
// line and box round the picture goes, only grey words stay. The look is in gen.css (html.quiet). Here is only when: 1.5 s after
// play it fades down, pause · Stop · the end bring it back; the next clip stays quiet; where the mouse rests, that part comes back.
// (1.121.0, feedback 005 point 14, the user: "The fade in and out timing for the UI colors need to be much faster when you use your mouse and
// hover"): pointing lights a part after 60 ms in 120 ms; leaving darkens it after 700 ms in 350 ms (was 300 + 250, 2000 + 1200). At Play still 1.2 s
const QT_WAIT = 1500, QT_OUT = 1200, QT_IN = 120, QT_REST = 60, QT_LEAVE = 700, QT_HOUT = 350;
const QT_ZONES = [['.subbar'], ['#v-col', '#mlib'], ['#fun-studio'], ['#scriptview', '.controls']];   // each wakes up as one part
let qtOn = false, qtSince = 0, qtHold = 0, qtDown = false;
const qtZone = z => z.map(s => $(`#v-fun ${s}`)).filter(Boolean);
const qtLess = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** the fade belongs to the change, not to the parts: their own hovers stay as quick as always */
function qtFade(els, ms) {
    for (const e of els) {
        clearTimeout(e.qtT); if (qtLess()) { e.classList.remove('qt-f'); continue; }
        e.style.setProperty('--qt', `${ms}ms`); e.classList.add('qt-f'); void e.offsetWidth;
        e.qtT = setTimeout(() => e.classList.remove('qt-f'), ms + 80);
    }
}
/** 1.210.0 (TODO 325, the user: "it only lags the script timeline … during the transition to the cinema mode where stuff gets darker"): every word and
 *  line faded by itself, 2170 fades at once, and the script line stuttered behind them (84 pictures a second, 120 now). A part dims as one piece:
 *  down, it changes while it's dim, up again. Only the bar, the picture and the script line (few things) still fade by themselves */
function qtSwap(els, ms, change) {
    const list = els.filter(Boolean), id = Symbol(); for (const e of list) { e.qtA?.cancel(); e.qtId = id; }
    const flip = () => { for (const e of list) e.classList.add('qt-s'); change(); requestAnimationFrame(() => requestAnimationFrame(() => list.forEach(e => e.classList.remove('qt-s')))); };
    if (qtLess()) return flip();
    const up = () => { flip(); for (const e of list) if (e.qtId === id) e.qtA = e.animate([{ opacity: .3 }, { opacity: 1 }], { duration: ms * .6, easing: 'ease-out' }); };
    if (ms <= QT_IN) return up();
    for (const e of list) e.qtA = e.animate([{ opacity: 1 }, { opacity: .3 }], { duration: ms * .4, easing: 'ease-in', fill: 'forwards' });
    return setTimeout(() => { for (const e of list) if (e.qtId === id) e.qtA?.cancel(); up(); }, ms * .4);
}
const qtOwn = e => e?.id === 'scriptview';   // it fades by itself
let qtT = 0;
function qtSet(on) {
    if (on === qtOn) return; qtOn = on;
    const all = QT_ZONES.flatMap(qtZone), ms = on ? QT_OUT : QT_IN; clearTimeout(qtT);
    qtT = qtSwap(all.filter(e => !qtOwn(e)), ms, () => { qtFade([...all.filter(qtOwn), $('#bar'), $('#stage')].filter(Boolean), on ? ms * .6 : ms); document.documentElement.classList.toggle('quiet', qtOn); });
}
// (2026-12-30, the user: "durring the "hero reads" phase, the cinematic dark mode turns on and off constantly": behind the haze the video jumps ahead with the
// reading, and each jump counted as a pause. While Hero asks and reads it stays lit: there's something to press all the time)
function qtTick() {
    const v = video(), now = Date.now(), here = !!cur && $('#v-fun').classList.contains('on') && !auFlow && !hdSteps() && $('#gpick').classList.contains('hidden');
    const plays = !v.paused && !v.ended && v.readyState >= 2;
    if (!here) { qtSince = qtHold = 0; return qtSet(false); }
    if (plays) { qtHold = 0; qtSince ||= now; if (now - qtSince >= QT_WAIT) qtSet(true); return; }
    qtSince = 0;
    if (qtOn && !(nextOn || now < qtHold)) qtSet(false);
}
/** another clip is being opened: no flash of its colour in between; it comes back if the clip doesn't start */
function qtNext(auto) { if (qtOn) qtHold = Date.now() + (auto ? 6000 : 0); }
/** the sidebar stays lit while the mouse is on it, dark like the rest when it leaves */
function qtSheet() { const e = $('#fun-studio'); if (!e) return; const up = e.matches(':hover'); if (up !== !!e.qtUp) qtUp([e], up); }
/** a part lights up, or goes dark again */
function qtUp(els, up) {
    for (const e of els) e.qtUp = up;
    const put = l => l.forEach(e => e.classList.toggle('qt-up', !!e.qtUp)), own = els.filter(qtOwn), rest = els.filter(e => !qtOwn(e)), ms = up ? QT_IN : QT_HOUT;
    if (!qtOn) return put(els);
    qtFade(own, ms); put(own); if (rest.length) qtSwap(rest, ms, () => put(rest));
}
/** the mouse rests on a part */
function qtMouse() {
    for (const z of QT_ZONES) {
        let t = null; const els = qtZone(z), on = () => els.some(e => e.qtUp), over = () => els.some(e => e.matches(':hover'));
        const set = up => { if (up === on()) return; qtUp(els, up); };
        const go = () => { clearTimeout(t); t = setTimeout(() => { if (over() || qtDown) { if (!on()) set(true); if (!over()) go(); } else set(false); }, over() ? QT_REST : QT_LEAVE); };
        els.forEach(e => { e.addEventListener('pointerenter', go); e.addEventListener('pointerleave', go); });
    }
    addEventListener('pointerdown', () => { qtDown = true; }, true); for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { qtDown = false; }, true);
}
function setupQuiet() {
    qtMouse(); const v = video();
    ['playing', 'pause', 'ended'].forEach(ev => v.addEventListener(ev, () => requestAnimationFrame(qtTick)));
    setInterval(qtTick, 200);
    ['play', 'pause'].forEach(ev => v.addEventListener(ev, () => requestAnimationFrame(steamSync))); setInterval(steamSync, 500);   // (1.81.1 the pause screen's steam)
}
