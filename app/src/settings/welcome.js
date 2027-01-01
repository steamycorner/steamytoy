'use strict';
// 1.93.0 (TODO 94, the user's pick "1 · One page": "1 that's sexy.", mockup/welcome (2026-12-13)) – the first-start screen in the look of
// What's new: the big headline over steamytoy's steam on the left, what you decide on the right, the legal words behind *The fine print*.
// The steam has the same limits as in What's new (wnxSteamOk in news.js) and is gone when the popup closes.

const wel = { on: false, no: false, fl: null, cv: null, s: null, timer: 0 };

// (2026-12-22, the user's pick A in mockup/onboarding) the first start is one big popup with its steps: onboard.js builds its page in here
// every time it opens (the first start, and Settings → About), this file keeps the frame and the steam
function showWelcome() {
    welSteamEnd(); wel.on = true;
    obOpen(); $('#wel-pic').addEventListener('pointermove', welStir);
    $('#welcome').classList.add('on'); obGo(0);
    welSteam();
}
function closeWelcome() { wel.on = false; welSteamEnd(); $('#welcome').classList.remove('on'); obCan.wake(); }   // (the bar's lit tab goes dark)
function welStir(e) {   // a mouse through the steam moves it
    const s = wel.s, b = wel.cv?.getBoundingClientRect(); if (!s || !b?.width) return;
    s.x = clamp((e.clientX - b.left) / b.width, 0, 1); s.y = clamp(1 - (e.clientY - b.top) / b.height, 0, 1);
    s.dx += clamp(e.movementX / b.width, -.06, .06); s.dy -= clamp(e.movementY / b.height, -.06, .06);
}
const welSteamOk = () => wel.on && !wel.no && wnxSteamOk();
function welSteam() {
    if (!welSteamOk() || wel.fl) return;
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 620;
    try { wel.fl = steamFluid(cv, cv.width / cv.height); } catch (e) { wel.no = true; console.info('welcome: no steam –', e?.message || e); return; }
    cv.addEventListener('webglcontextlost', () => { if (wel.cv === cv) { wel.no = true; welSteamEnd(); } });
    wel.cv = cv; wel.s = { t: Math.random() * 60, pc: .5, end: 0, x: .5, y: .1, dx: 0, dy: 0, tint: [1, .24, .95], amt: 0 };
    $('#wel-pic').prepend(cv);
    wel.timer = setTimeout(welTick, 45);
}
function welSteamEnd() {
    clearTimeout(wel.timer); wel.timer = 0; const f = wel.fl, cv = wel.cv; wel.fl = wel.cv = wel.s = null;
    cv?.remove(); try { f?.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}
}
function welTick() {
    wel.timer = 0; if (!wel.fl) return;
    if (!welSteamOk()) { welSteamEnd(); return; }
    if (!document.hidden) {
        const s = wel.s; s.amt = Math.min(1.1, s.amt + .06); s.t += .035;
        try { if (!s.warm) { s.warm = 1; for (let i = 0; i < 30; i++) { s.t += .05; wel.fl.step(.05, s); } } wel.fl.step(.035, s); wel.fl.draw(s); } catch (_) { wel.no = true; welSteamEnd(); return; }
    }
    wel.timer = setTimeout(welTick, 1000 / STEAM.fps - 4);
}
