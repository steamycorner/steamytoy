'use strict';
/* 1.214.1 (TODO 349, the user: "If someone picks 'both' when generating a script then there should be the option to show the stroker script as a line
   like in edit and vice versa. Maybe just a button on the bottom"): a clip with a script for each toy gets a button beside Sound, in gen and (1.214.2, the user: "why is there no stroker script overlay
   button in vibe?") in vibe. On, the other
   toy's script lies over the script line as a thin line, in the blue of edit's Compare. Only to look at: it never plays. Remembered, off at first. */
let olnOn = (() => { try { return localStorage.getItem('st-sv-other') === '1'; } catch (_) { return false; } })(), olnRow = null, olnPts = null, olnKey = '';
/** the script that belongs to what you see, for the other toy: the same kind (Beat beside Beat) if there is one, the newest of them */
function olnFind() {
    if (!swHere() || typeof blHides === 'function' && blHides()) return null;   // (a blind test hides the line too)
    const p = npPlays(), k = svKind(), l = swL.filter(s => s.way !== 'fun' && s.kind && s.kind !== k && !swIs(s)).sort((a, b) => b.made - a.made);
    return l.find(s => s.way === p?.q) || l[0] || null;
}
async function olnSync() {
    const b = $('#sv-other'); if (!b) return;
    const s = olnFind(), key = s ? [cur.info.key, s.path, s.made].join('|') : ''; olnRow = s;
    b.classList.toggle('hidden', !s); const lit = !!s && olnOn && revealOn(); b.classList.toggle('on', lit); b.setAttribute('aria-pressed', String(lit));   // (folded away, the line isn't on)
    if (s) { const h = `${toyPic(s.kind)}<span>${s.kind === 'stroke' ? 'Stroker' : 'Vibrator'} line</span>`; if (b.dataset.k !== s.kind) { b.dataset.k = s.kind; b.innerHTML = h; } }
    if (key === olnKey || s && !olnOn) return;
    olnKey = key; olnPts = null; if (!s) { svSoon(); return; }
    const c = cur;
    try { const p = await invoke('compare_points', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null, path: s.path }); if (olnKey === key && cur === c) olnPts = p.map(q => [q[0], q[1]]); }
    catch (e) { if (olnKey === key) toast(`The other script couldn't be read: ${e?.message || e}`); }
    svSoon();
}
function olnToggle() {
    olnOn = !(olnOn && revealOn()); try { localStorage.setItem('st-sv-other', olnOn ? '1' : '0'); } catch (_) {}
    if (olnOn && !revealOn()) setReveal(true, true);   // (the line lies on the script view: folded away, there's nothing to see)
    olnSync(); drawScriptView();
}
/** the other toy's line, over the script line (scriptview.js) */
function olnGhost(g, X, Y, from, to, dpr) {
    if (!olnOn || !olnRow || !olnPts?.length) return;
    const a = ringPoints(olnPts, from, to); let i = 0, j = a.length; while (i < j) { const m = i + j >> 1; a[m][0] < from ? i = m + 1 : j = m; }
    g.save(); g.lineJoin = 'round'; g.beginPath();
    for (let k = Math.max(0, i - 1), first = true; k < a.length; k++) { const x = X(a[k][0]), y = Y(a[k][1]); first ? g.moveTo(x, y) : g.lineTo(x, y); first = false; if (a[k][0] > to) break; }
    g.strokeStyle = 'rgba(5,4,7,.7)'; g.lineWidth = 3.4 * dpr; g.stroke(); g.strokeStyle = 'rgb(57,243,255)'; g.lineWidth = 1.5 * dpr; g.stroke(); g.restore();
}
function bindOther() {
    const w = $('#sv-wave'); if (!w) { setTimeout(bindOther, 300); return; }
    const b = document.createElement('button'); b.className = 'reveal-btn hidden'; b.id = 'sv-other'; (w.closest('.pb-split') || w).after(b);
    b.onclick = olnToggle; olnSync();
}
bindOther();
