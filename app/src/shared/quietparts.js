'use strict';
/* 1.137.0 (research 3·8, the user's pick 1 "Four choices under the toy"): what your toy does in a long part without script,
   in vibe's column: Rest · The music · A pattern · Skip ahead. The music = Settings' "fill silent parts from the music"
   (S.playback.fill_gaps, a funscript only), Skip ahead = "skip parts without action" (S.playback.skip_gaps), A pattern = a soft
   Wave on a vibrator (the engine's player_gap). Such parts are hatched on the line under the video. */
const QP = [['rest', 'Rest', 'Your toy rests there.'], ['music', 'The music', 'Filled from the music, softer (a funscript).'], ['pattern', 'A pattern', 'A soft wave plays there (a vibrator).'], ['skip', 'Skip ahead', 'The video jumps to where the script goes on.']];
let qpSig = '', qpOn = false;
const qpMode = () => S?.playback?.skip_gaps ? 'skip' : S?.playback?.fill_gaps ? 'music' : (() => { try { return localStorage.getItem('st-quiet') === 'pattern' ? 'pattern' : 'rest'; } catch (_) { return 'rest'; } })();
/** the long parts without script (ms): nothing for gap_secs (a vibrator's script: resting at the bottom) */
function qpGaps(c = cur) {
    const pts = (c?.realPoints || c?.script?.points), min = (S?.playback?.gap_secs ?? 12) * 1000, end = (video().duration || 0) * 1000, out = [];
    if (!pts?.length) return out;
    const vib = typeof vibScript === 'function' && vibScript();
    if (pts[0][0] >= min) out.push([0, pts[0][0]]);
    for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] >= min && (!vib || pts[i - 1][1] <= 3)) out.push([pts[i - 1][0], pts[i][0]]);
    if (end && end - pts[pts.length - 1][0] >= min) out.push([pts[pts.length - 1][0], end]);
    return out;
}
function qpRender() {
    const box = $('#vc-qp'); if (!box) return;
    const g = cur?.script?.points?.length ? qpGaps() : [], m = qpMode();
    box.classList.toggle('hidden', !g.length);
    if (g.length) {
        const long = g.reduce((a, x) => a + x[1] - x[0], 0) / 1000;
        $('#vc-qp-n').textContent = `${g.length} in this video · ${fmt(long)}`;
        // (1.168.0) the soft wave is a vibrator's: with a stroker that button isn't there, and it rests
        const st = toyKind() === 'stroke', now = st && m === 'pattern' ? 'rest' : m;
        box.classList.toggle('three', st);
        box.querySelectorAll('[data-q]').forEach(b => { b.classList.toggle('on', b.dataset.q === now); b.classList.toggle('hidden', st && b.dataset.q === 'pattern'); });
        $('#vc-qp-say').textContent = QP.find(q => q[0] === now)[2];
    }
    const tl = $('#timeline'); if (!tl) return;
    const sig = `${cur?.info?.key}|${g.map(x => x.join('-')).join()}|${video().duration}`;
    if (sig === qpSig) return; qpSig = sig;
    tl.querySelectorAll('.qp-gap').forEach(x => x.remove());
    const d = (video().duration || 0) * 1000; if (!d) return;
    for (const [a, b] of g) { const i = document.createElement('i'); i.className = 'qp-gap'; i.style.left = (a / d * 100) + '%'; i.style.width = ((b - a) / d * 100) + '%'; tl.appendChild(i); }
}
function qpPick(m) {
    const was = qpMode(); if (m === was) return;
    S.playback.skip_gaps = m === 'skip'; S.playback.fill_gaps = m === 'music';
    try { m === 'pattern' ? localStorage.setItem('st-quiet', 'pattern') : localStorage.removeItem('st-quiet'); } catch (_) {}
    save();
    const c = cur;
    if (was === 'music' && c?.realPoints && c.filled) {   // (the funscript as it is again)
        c.script = { ...c.script, points: c.realPoints }; c.filled = null;
        invoke('edit_preview', { actions: c.realPoints, key: c.info?.key }).catch(() => {}); renderScriptInfo?.();
    }
    if (m === 'music' && c?.realPath && !c.auto && c.script && !c.filled) fillGaps(c);
    qpRender(); qpTick();
}
function qpTick() {
    const g = qpGaps(), ms = video().currentTime * 1000, playing = !video().paused && !video().ended;
    const want = qpMode() === 'pattern' && playing && typeof toyKind === 'function' && toyKind() === 'vibrate' && g.some(([a, b]) => ms > a + 800 && ms < b - 1500);
    // (while it's wanted it's asked every tick until the engine says it plays: right after Play it may not know yet)
    if (want ? !qpOn : qpOn) invoke('player_gap', { mode: want ? 'pattern' : '' }).then(on => { qpOn = !!on; }).catch(() => {});
}
function bindQuiet() {
    const box = $('#vc-qp'); if (!box) return;
    box.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) qpPick(b.dataset.q); });
    listen('stopped', () => { qpOn = false; });
    setInterval(() => { if (!cur) return; qpRender(); qpTick(); }, 250);
}
bindQuiet();
