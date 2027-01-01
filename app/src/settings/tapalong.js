'use strict';
/* 1.137.0 (research 3·6, the user's pick 1 "Beside the Sync test"): a timing test by feel. The toy buzzes (a vibrator) or strokes up
   (a stroker) once a second; you press Space each time you feel it. The middle of 8 taps is how late you feel it, and one button sets
   Timing to that. Works on the toy that's connected; Stop and Esc end it. */
let ta = null;   // { name, t0, taps: [ms early/late], tm, run }
const TA_N = 8;
function taOpen(name) {
    if (toy?.state !== 'connected' || toy?.toy?.name !== name) { toast(`Switch ${shortName(name)} on first, the test needs it.`, 4000); return; }
    taClose();
    ta = { name, taps: [], run: false, t0: 0, tm: 0, stroke: S.toys[name]?.kind === 'stroke' };
    const box = document.createElement('div'); box.id = 'ta'; box.className = 'ta';
    box.innerHTML = '<div class="ta-card s-card"><div class="ta-h"><b>Tap along</b><button class="ta-x" data-ta="x" aria-label="Close">×</button></div><div class="ta-body"></div></div>';
    $('#modal').appendChild(box);
    box.addEventListener('click', e => { const a = e.target.closest('[data-ta]')?.dataset.ta; if (!a) return; e.stopPropagation(); taAct(a); });
    taDraw();
}
function taDraw() {
    const b = $('#ta .ta-body'); if (!b || !ta) return;
    const done = ta.taps.length >= TA_N, med = done ? Math.round(taMed()) : 0, now = S.toys[ta.name]?.latency_ms ?? 0, want = taWant(med);
    b.innerHTML = `<p class="ta-say">${ta.stroke ? 'Your toy strokes up' : 'Your toy buzzes'} once a second. Press <kbd class="s-kbd">Space</kbd> each time you feel it.</p>
        <div class="ta-pulse${ta.run && !done ? ' run' : ''}"><i></i><span>${done ? 'done' : ta.run ? `${ta.taps.length} of ${TA_N}` : 'ready'}</span></div>
        <div class="ta-dots">${Array.from({ length: TA_N }, (_, i) => `<i class="${i < ta.taps.length ? 'on' : ''}">${i < ta.taps.length ? (ta.taps[i] > 0 ? '+' : '') + Math.round(ta.taps[i]) : ''}</i>`).join('')}</div>
        ${done ? `<div class="ta-res"><b>You feel it ${Math.abs(med)} ms ${med < 0 ? 'early' : 'late'}</b><span>the middle of your ${TA_N} taps · Timing is ${fmtMs(now)} now</span></div>
            <div class="ta-btns"><button class="s-btn s-btn-primary" data-ta="use">Set Timing to ${fmtMs(want)}</button><button class="s-btn" data-ta="again">Again</button><button class="s-btn s-btn-ghost" data-ta="x">Keep ${fmtMs(now)}</button></div>`
        : `<div class="ta-btns">${ta.run ? '<button class="s-btn" data-ta="tap">Tap</button>' : '<button class="s-btn s-btn-primary" data-ta="go">Start</button>'}<button class="s-btn s-btn-ghost" data-ta="x">Cancel</button></div>`}`;
}
/** (bug hunt F94) the Timing a measured delay asks for. The test pulse goes to the toy at once, without the Timing that is set,
 *  so the delay is the whole answer: before, it was taken off the Timing again and every run moved it further (−150, felt
 *  120 ms late → −270) */
const taWant = med => clamp(Math.round(-med / 5) * 5, -400, 200);
const taMed = () => { const s = [...ta.taps].sort((a, b) => a - b); return s[s.length >> 1]; };
function taBeat() {
    if (!ta?.run) return;
    // one short pulse, sent at once (the engine's live door: inside the toy's limits, quiet again after 0.4 s)
    invoke('edit_live', { pos: ta.stroke ? 100 : 80, start: true }).catch(() => {});   // (bug hunt F54: only runs while `ta.run`, which Stop ends)
    setTimeout(() => { if (ta?.run) invoke('edit_live', { pos: ta.stroke ? 0 : 0 }).catch(() => {}); }, ta.stroke ? 450 : 140);
}
function taStart() {
    try { video().pause(); } catch (_) {}   // (F94: the test never runs over a playing video's script)
    ta.taps = []; ta.run = true; ta.t0 = performance.now() + 600; clearInterval(ta.tm);
    setTimeout(() => { if (!ta?.run) return; taBeat(); ta.tm = setInterval(taBeat, 1000); }, 600);
    taDraw();
}
function taTap() {
    if (!ta?.run || ta.taps.length >= TA_N) return;
    const ph = (performance.now() - ta.t0) % 1000; if (performance.now() < ta.t0) return;
    ta.taps.push(ph > 500 ? ph - 1000 : ph);
    if (ta.taps.length >= TA_N) { ta.run = false; clearInterval(ta.tm); }
    taDraw();
}
function taAct(a) {
    if (a === 'go' || a === 'again') taStart();
    else if (a === 'tap') taTap();
    else if (a === 'use') {
        const t = S.toys[ta.name]; if (t) { t.latency_ms = taWant(taMed()); save(); }
        toast(`Timing is ${fmtMs(t?.latency_ms ?? 0)} now.`); taClose(); renderSettings();
    } else if (a === 'x') taClose();
}
function taClose() { if (ta) { ta.run = false; clearInterval(ta.tm); } ta = null; $('#ta')?.remove(); }
addEventListener('keydown', e => {
    if (!ta) return;
    if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) taTap(); }   // (F94: a held Space counted as many taps)
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); taClose(); }
}, true);
listen('stopped', () => { if (ta?.run) { ta.run = false; clearInterval(ta.tm); taDraw(); } });
