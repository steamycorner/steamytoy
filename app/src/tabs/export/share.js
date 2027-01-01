'use strict';
/* 1.138.0 (research 3·10, the user's pick 1 "A wide strip"): a share card from Export: the script's heat as hills (breaks empty,
   the crazy parts bright), the clip's name (can be left out), length, kind, toy and "made with steamytoy". No video, no file: one button copies the
   picture. In censored mode the name starts left out. */
let scOn = null;   // { d, name: bool }
/** the script's hills, from points (the script that plays) or from the library's strip */
function scHeat(d) {
    const c = cur, row = typeof exLibRow === 'function' ? exLibRow(d) : null;
    const mine = c?.script?.points?.length && (vrSame(c.script.path || '', d.path) || (typeof gpDraft === 'function' && vrSame(gpDraft()?.path || '', d.path)));
    if (mine) {
        const total = Math.max((video().duration || 0) * 1000, c.script.duration_ms || 0, 1);
        return { v: (c.auto?.bar ? dotMap : heatMap)(c.script.points, total, d.kind === 'vibrate'), len: total / 1000 };
    }
    // (bug hunt F66) the library's strip belongs to the script the clip plays: only when that is this draft
    if (row?.strip && (!row.script_path || vrSame(row.script_path, d.path) || String(row.auto_paths || '').split('|').length < 2)) return { v: stripMap(row.strip), len: row.duration || 0 };
    return { v: { h: [], breaks: [], parts: [], len: 1, unit: 1 }, len: row?.duration || 0 };
}
function scDraw() {
    const cv = $('#sh-cv'); if (!cv || !scOn) return;
    const d = scOn.d, W = 1200, H = 300, g = cv.getContext('2d'); cv.width = W; cv.height = H;
    const k = exK(d), col = k[1].match(/\w\w/g).map(x => parseInt(x, 16)), { v, len } = scHeat(d);
    g.fillStyle = '#08070b'; g.fillRect(0, 0, W, H);
    g.fillStyle = k[1]; g.fillRect(0, 0, 6, H);
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    g.fillStyle = '#fff'; g.font = `700 40px ${font}`; g.textBaseline = 'alphabetic';
    const name = scOn.name ? (d.clip || 'a clip') : 'a steamytoy script';
    let nm = name; while (g.measureText(nm).width > W - 120 && nm.length > 4) nm = nm.slice(0, -2); if (nm !== name) nm += '…';
    g.fillText(nm, 48, 78);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.font = `500 22px ${font}`;
    g.fillText([len ? fmt(len) : '', k[2], `for ${exKind(d)}`].filter(Boolean).join('  ·  '), 48, 116);
    // the heat line, like the one under the video
    heatDraw(g, 48, 150, W - 96, 74, v, col, 2);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `500 18px ${font}`; g.fillText('the brighter, the harder', 48, 266);
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `600 20px ${font}`; g.fillText('made with steamytoy', W - 48, 266); g.textAlign = 'left';
    $('#sh-name').classList.toggle('s-on', scOn.name);
}
function scOpen(d) {
    if (!d) return;
    scOn = { d, name: !czHas('names') };
    let box = $('#sh-pop');
    if (!box) {
        box = document.createElement('div'); box.id = 'sh-pop'; box.className = 'sh-pop';
        box.innerHTML = `<div class="sh-card s-card"><div class="sh-h"><b>Share card</b><span>a picture of the script’s heat · no video, no file</span><button class="sh-x" data-sh="x" aria-label="Close">×</button></div>
            <canvas id="sh-cv" width="1200" height="300"></canvas>
            <div class="sh-row"><label class="s-switch" id="sh-name" data-sh="name"><i></i><span>Show the clip’s name</span></label><span class="grow"></span><button class="s-btn s-btn-primary" data-sh="copy">Copy the picture</button></div></div>`;
        document.body.append(box);
        box.addEventListener('click', e => {
            const w = e.target.closest('[data-sh]')?.dataset.sh; if (!w) { if (e.target === box) scClose(); return; }
            e.preventDefault();
            if (w === 'x') scClose(); else if (w === 'name') { scOn.name = !scOn.name; scDraw(); } else if (w === 'copy') scCopy(e.target.closest('button'));
        });
        // (bug hunt F68) the card is a popup: no key reaches the player behind it (Space started the video and the toy, digits placed points)
        addEventListener('keydown', e => { if (!scOn) return; e.stopPropagation(); if (e.key === 'Escape') scClose(); }, true);
    }
    box.classList.add('on'); scDraw();
}
function scClose() { scOn = null; $('#sh-pop')?.classList.remove('on'); }
async function scCopy(b) {
    try {
        const blob = await new Promise(r => $('#sh-cv').toBlob(r, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        b.textContent = '✓ Copied'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy the picture'; }, 1600);
    } catch (e) { toast('The picture couldn’t go to the clipboard. Try once more.', 5000); }
}
