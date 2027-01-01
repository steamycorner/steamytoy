'use strict';
/* Draw first (1.89.0): an arrow, a box or a line on the feedback picture before it's sent. The user: "have the option to either just
 * make a screenshot or first let me draw an arrow". It only ever shows the picture the key takes anyway (covered, unless that's off).
 * The toy: the stop keys are Windows' own hook in Rust (input.rs), so nothing in this window can hold them back, also Esc Esc while the
 * first Esc closes the drawing. The Stop button of the top bar is under the drawing, so the drawing's bar has its own. */
const DR_INKS = [['#ff2b2b', 'Red'], ['#ffe11a', 'Yellow'], ['#19e66b', 'Green'], ['#ffffff', 'White']];
const DR_TOOLS = { arrow: ['↗ Arrow', 'A'], box: ['▢ Box', 'B'], pen: ['✎ Pen', 'P'] };
let drShut = null;   // closes the drawing without sending (null: none open)
/** `src` = the picture (a data address), `send(picture)` = true when it arrived; otherwise the drawing stays open for another try */
async function drawOn(src, send) {
    if (drShut) return;
    const pic = new Image(); pic.src = src; await pic.decode();
    if (drShut || closing) return;
    const W = pic.naturalWidth, H = pic.naturalHeight, marks = [], mem = (k, list, d) => { const v = localStorage.getItem(k); return list.includes(v) ? v : d; };
    let tool = mem('st-draw-tool', Object.keys(DR_TOOLS), 'arrow'), ink = mem('st-draw-ink', DR_INKS.map(x => x[0]), DR_INKS[0][0]), now = null, busy = false;
    const box = document.createElement('div'); box.id = 'fb-draw'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Draw on the feedback picture');
    box.innerHTML = `<div class="dr-bar"><div class="seg">${Object.entries(DR_TOOLS).map(([k, [t, key]]) => `<button data-tool="${k}" title="Key ${key}">${t}</button>`).join('')}</div>
        <span class="dr-inks">${DR_INKS.map(([c, n]) => `<button data-ink="${c}" style="--ink:${c}" aria-label="${n}" title="${n}"></button>`).join('')}</span>
        <button class="s-btn s-btn-ghost" data-undo title="Ctrl + Z">Undo</button><span class="dr-gap"></span>
        <button class="s-btn s-btn-ghost" data-no title="Esc">Don't send</button><button class="s-btn s-btn-primary" data-send title="Enter">Send</button>
        <button class="panic" data-stop title="Stop the toy"><svg class="i"><use href="#i-stop"/></svg>Stop</button></div>
        <div class="dr-room"><canvas width="${W}" height="${H}"></canvas></div>`;
    document.activeElement?.blur?.(); document.body.appendChild(box); document.body.classList.add('fb-drawing');
    const $b = q => box.querySelector(q), cv = $b('canvas'), g = cv.getContext('2d'), room = $b('.dr-room');
    const fit = () => { const k = Math.min((room.clientWidth - 28) / W, (room.clientHeight - 28) / H, 1); cv.style.width = W * k + 'px'; cv.style.height = H * k + 'px'; };
    const bar = () => {
        box.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool)); box.querySelectorAll('[data-ink]').forEach(b => b.classList.toggle('on', b.dataset.ink === ink));
        $b('[data-undo]').disabled = busy || !marks.length; $b('[data-send]').disabled = busy; $b('[data-send]').textContent = busy ? 'Sending…' : 'Send';
    };
    const shape = m => {
        const a = m.pts[0], b = m.pts[m.pts.length - 1], w = m.w; g.beginPath();
        if (m.tool === 'box') g.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        else if (m.tool === 'pen') m.pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y));
        else {   // thin at the start, a head at the end
            const t = Math.atan2(b.y - a.y, b.x - a.x), len = Math.hypot(b.x - a.x, b.y - a.y), h = Math.min(w * 5, len * .6), at = (d, o) => [b.x - Math.cos(t) * d - Math.sin(t) * o, b.y - Math.sin(t) * d + Math.cos(t) * o];
            g.moveTo(...at(len, -w / 4)); for (const p of [at(len, w / 4), at(h * .8, w / 2), at(h, h * .5), [b.x, b.y], at(h, -h * .5), at(h * .8, -w / 2)]) g.lineTo(...p); g.closePath();
        }
    };
    const draw = () => {
        g.drawImage(pic, 0, 0); g.lineJoin = g.lineCap = 'round';
        for (const m of now ? [...marks, now] : marks) {   // a dark edge first, so it shows on any picture
            shape(m); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = m.tool === 'arrow' ? m.w * .7 : m.w * 1.6; g.stroke();
            if (m.tool === 'arrow') { g.fillStyle = m.ink; g.fill(); } else { g.strokeStyle = m.ink; g.lineWidth = m.w; g.stroke(); }
        }
    };
    const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    cv.onpointerdown = e => { if (e.button || busy) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); now = { tool, ink, w: (tool === 'arrow' ? 8 : 4) * W / cv.getBoundingClientRect().width, pts: [at(e)] }; };
    cv.onpointermove = e => { if (now) { now.pts.push(at(e)); draw(); } };
    cv.onpointerup = () => {
        if (!now) return;
        const a = now.pts[0]; if (Math.max(...now.pts.map(q => Math.hypot(q.x - a.x, q.y - a.y))) > now.w) marks.push(now);   // (a mere click draws nothing)
        now = null; draw(); bar();
    };
    cv.onpointercancel = () => { now = null; draw(); };
    const end = () => { removeEventListener('keydown', key, true); removeEventListener('resize', fit); box.remove(); document.body.classList.remove('fb-drawing'); drShut = null; };
    const undo = () => { if (now || busy) return; marks.pop(); draw(); bar(); };
    const pick = t => { tool = t; localStorage.setItem('st-draw-tool', t); bar(); };
    const go = async () => {
        if (now || busy) return;
        busy = true; bar();
        const ok = await send(marks.length ? cv.toDataURL('image/png') : src).catch(() => false);
        busy = false; if (ok) end(); else if (box.isConnected) bar();
    };
    // no other shortcut of the window works meanwhile (the player's keys, the tabs'); Alt + F4 and letting a key go do
    const key = e => {
        if (e.altKey) return;
        e.stopImmediatePropagation();
        const k = e.key.toLowerCase(), btns = [...box.querySelectorAll('button:not(:disabled)')];
        if (k === 'tab') { e.preventDefault(); btns[(btns.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus(); return; }
        if ((k === 'enter' || k === ' ') && box.contains(document.activeElement) && document.activeElement.matches('button')) return;   // reached with Tab: that button
        e.preventDefault(); if (e.repeat) return;
        if (k === 'escape') { if (ft.on) { invoke('stop_all').catch(() => {}); ftStop(true); } if (!busy) end(); }   // (the toy setup's try-out: its Esc stops)
        else if (k === 'enter') go(); else if (e.ctrlKey && k === 'z') undo();
        else if (!e.ctrlKey) { const t = Object.keys(DR_TOOLS).find(x => DR_TOOLS[x][1].toLowerCase() === k); if (t) pick(t); }
    };
    box.onclick = e => {
        e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; b.blur();
        if ('stop' in b.dataset) invoke('stop_all').catch(() => {});
        else if (b.dataset.tool) pick(b.dataset.tool); else if (b.dataset.ink) { ink = b.dataset.ink; localStorage.setItem('st-draw-ink', ink); bar(); }
        else if ('undo' in b.dataset) undo(); else if ('no' in b.dataset) { if (!busy) end(); } else if ('send' in b.dataset) go();
    };
    drShut = end; addEventListener('keydown', key, true); addEventListener('resize', fit); fit(); draw(); bar();
}
