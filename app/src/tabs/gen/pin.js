'use strict';
/* 1.137.0 (research 3·9, the user's pick 1 "Beside the script button"): pin the line you have, change a slider, then press C to hear
   the pinned one at the same second, and C again for the new one. The pinned line lies dashed on the script line. Only in gen, only
   while a script is being shaped (Beat, Hero, Fix); nothing is saved: the pin is gone with the clip. */
const pcHere = () => !!cur?.auto && !inVibe && $('#v-fun').classList.contains('on') && !!cur.script?.points?.length && !auFlow && !oldScript(cur);
function pcDraw() {
    const box = $('#pc-ctl'); if (!box) return;
    const on = pcHere(); box.classList.toggle('hidden', !on); if (!on) return;
    const p = cur.pc, h = !p ? '<button class="pc-pin" data-pc="pin"><svg class="i"><use href="#i-mark"/></svg>Pin to compare</button>'
        : `<button class="pc-sw${p.swap ? ' on' : ''}" data-pc="swap"><span>${p.swap ? `pinned · ${p.when}` : 'now'}</span><kbd class="s-kbd">C</kbd></button><button class="pc-x" data-pc="un" aria-label="Unpin">×</button>`;
    if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; }
}
function pcPin() {
    if (!pcHere()) return;
    cur.pc = { key: cur.info.key, pts: cur.script.points.map(p => [p[0], p[1]]), when: new Date().toTimeString().slice(0, 5), swap: false };
    pcDraw(); drawScriptView(); toast('Pinned. Change a setting, then press C to hear the pinned one at the same second.', 5000);
}
async function pcSwap() {
    const p = cur?.pc; if (!p || !pcHere()) return;
    p.swap = !p.swap;
    try { await invoke('edit_preview', { actions: p.swap ? p.pts : cur.script.points, key: cur.info?.key }); } catch (_) {}
    pcDraw(); msg(p.swap ? `You hear the pinned one (${p.when})` : 'You hear now');
}
function pcUn() {
    const p = cur?.pc; if (!p) return;
    if (p.swap) invoke('edit_preview', { actions: cur.script.points, key: cur.info?.key }).catch(() => {});
    cur.pc = null; pcDraw(); drawScriptView();
}
/** a new line came (a slider): that one plays now */
function pcNew() { if (cur?.pc?.swap) { cur.pc.swap = false; pcDraw(); } }
/** the pinned line, dashed, on the script line (scriptview.js) */
function pcGhost(g, X, Y, from, to, dpr) {
    const p = cur?.pc; if (!p || !pcHere()) return;
    const a = p.pts; let i = 0, j = a.length; while (i < j) { const m = i + j >> 1; a[m][0] < from - 2000 ? i = m + 1 : j = m; }
    g.save(); g.setLineDash([5 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.3 * dpr; g.lineJoin = 'round'; g.beginPath();
    let first = true;
    for (let k = Math.max(0, i - 1); k < a.length && a[k][0] <= to + 2000; k++) { const x = X(a[k][0]), y = Y(a[k][1]); first ? g.moveTo(x, y) : g.lineTo(x, y); first = false; }
    g.stroke(); g.restore();
}
function bindPin() {
    const t = $('#sw-spot'); if (!t) { setTimeout(bindPin, 300); return; }
    const w = document.createElement('span'); w.className = 'pc-ctl hidden'; w.id = 'pc-ctl'; t.after(w);
    w.addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (!b) return; e.stopPropagation(); const d = b.dataset.pc; d === 'pin' ? pcPin() : d === 'swap' ? pcSwap() : pcUn(); });
    addEventListener('keydown', e => {
        if (e.key.toLowerCase() !== 'c' || e.ctrlKey || e.altKey || e.metaKey || e.repeat || !cur?.pc) return;
        if (e.target.closest?.('input, textarea, [contenteditable]') || !pcHere()) return;
        e.preventDefault(); pcSwap();
    });
    setInterval(() => { if (cur?.pc && cur.pc.key !== cur.info?.key) cur.pc = null; pcDraw(); }, 500);
}
bindPin();
