// 1.139.0 (research 15, the user's pick 1 "A card in gen's sidebar"): say what the AI saw. Beat's eyes (cur.auto.look) become a short list:
// each finding one small still and three words (what · from when · how sure), and every number says where it comes from:
// ■ measured, ~ guessed or ✎ set by you. A click opens it bigger with That's right / No, it isn't; No takes that thing out of what Beat
// sees in this script (the steps become 0), so Beat stops hitting harder for it, and the script is made again.
// 1.186.0 (TODO 248, the user: "if there is 23x a pussy, then how can see ther 23 pussies ?"): open, a finding shows every moment, a click goes there.
// The stills are clear; in censored mode there are none at all (gen.css .cz-pics .saw-pic).
const SAW_STEP = { 1: 'boobs, covered', 2: 'covered between the legs', 3: 'bare boobs', 4: 'an ass', 5: 'sex', 6: 'an ass, all of it', 7: 'a pussy' };
let sawOpen = '', sawOk = new Set();
const sawStills = new Map();
const sawT = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const sawHow = k => k === 'm' ? '<span class="saw-how m">measured</span>' : k === 'y' ? '<span class="saw-how y">set by you</span>' : '<span class="saw-how g">guessed</span>';
/** what Beat saw in this script: [{ id, what, when, at, how, all: every moment [from, to] in ms }] */
function sawList(a) {
    const L = a?.look; if (!L) return [];
    const out = [], steps = (L.steps || []).filter(s => s[2] > 0);
    for (const k of [7, 6, 5, 4, 3, 2, 1]) {
        const mine = steps.filter(s => s[2] === k); if (!mine.length) continue;
        const f = mine[0];
        out.push({ id: 's' + k, what: SAW_STEP[k], when: `from ${sawT(f[0])}${mine.length > 1 ? ` · ${mine.length}×` : ''}`, at: (f[0] + f[1]) / 2, how: 'g', k, all: mine.map(s => [s[0], s[1]]) });
    }
    out.sort((x, y) => x.at - y.at);
    if ((L.bounce || []).length) { const b = L.bounce[0]; out.push({ id: 'b', what: 'something bounces', when: `from ${sawT(b[0])}`, at: (b[0] + b[1]) / 2, how: 'g', all: L.bounce.map(s => [s[0], s[1]]) }); }
    if ((L.cuts || []).length) out.push({ id: 'c', what: 'cuts in the video', when: `${L.cuts.length} times`, at: L.cuts[Math.floor(L.cuts.length / 2)], how: 'm', all: L.cuts.map(t => [t, t]) });
    return out;
}
function sawRender() {
    const card = $('#saw-card'); if (!card) return;
    const a = typeof otherMaker === 'function' && otherMaker() ? null : cur?.auto;
    const on = !!a && !aiHidden() && !oldScript(cur) && a.eyes !== false && !!a.look && !makingKind?.();
    card.classList.toggle('hidden', !on); if (!on) { sawOpen = ''; return; }
    const list = sawList(a), key = cur.info?.key;
    const bpm = /(\d+(?:\s*→\s*\d+)?)\s*BPM/.exec($('#au-note')?.textContent || '');
    const facts = `<div class="saw-facts">${bpm ? `<span><b>${bpm[1]}</b> BPM ${sawHow('m')}</span>` : ''}${(a.look.cuts || []).length ? `<span><b>${a.look.cuts.length}</b> cuts ${sawHow('m')}</span>` : ''}<span>what’s shown ${sawHow('g')}</span><span><b>${Math.round((a.floor ?? 0) * 100)} – ${Math.round((a.depth ?? 1) * 100)}</b> strength ${sawHow('y')}</span></div>`;
    $('#saw-n').textContent = list.length ? `${list.length} thing${list.length === 1 ? '' : 's'} · click one` : 'nothing shown';
    const row = x => {
        const open = sawOpen === x.id;
        return `<button class="saw-row${open ? ' open' : ''}${sawOk.has(key + x.id) ? ' ok' : ''}" data-saw="${x.id}"><i class="saw-pic" data-at="${Math.round(x.at)}"></i><b>${esc(x.what)}</b><span>${x.when}</span>${sawHow(x.how)}</button>`
            + (open ? `<div class="saw-open"><div class="saw-all" aria-label="Every moment">${x.all.map(m => `<button class="saw-m" data-sawgo="${Math.round(m[0])}" aria-label="Go to ${sawT(m[0])}"><i class="saw-pic" data-at="${Math.round((m[0] + m[1]) / 2)}"></i><span>${sawT(m[0])}</span></button>`).join('')}</div><em>${x.how === 'm' ? 'Counted in the picture: Beat makes a hit on a cut that lands on the beat a clear accent.' : 'The small AI’s guess from the picture, on your PC. Wrong? Tell it once and Beat stops hitting harder for it in this script.'}</em>
                <span class="saw-b"><button class="s-btn" data-sawok="${x.id}">That’s right</button>${x.how === 'g' ? `<button class="s-btn" data-sawno="${x.id}">No, it isn’t</button>` : ''}</span></div>` : '');
    };
    const h = facts + `<div class="saw-list">${list.map(row).join('')}</div>`;
    const box = $('#saw'); if (!box._w) { box._w = 1; box.addEventListener('click', sawClick); }
    if (box._h !== h) { box._h = h; box.innerHTML = h; }
    box.querySelectorAll('.saw-pic').forEach(sawStill);
}
/** a still of the video at that moment, small, made once per clip and time. In a long list only the ones you scroll to are made */
const sawHid = () => czHas('pictures') || czHas('player');
const sawEye = 'IntersectionObserver' in window ? new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { sawEye.unobserve(e.target); sawMake(e.target); } }, { rootMargin: '60px' }) : null;
function sawStill(el) {
    if (sawHid()) return;   // (nothing to see then: not even made. Switched off: drawn again, sawAgain)
    const u = sawStills.get(sawId(el)); if (u) el.style.backgroundImage = `url(${u})`; else if (sawEye) sawEye.observe(el); else sawMake(el);
}
const sawId = el => `${cur?.info?.key}@${el.dataset.at}`;
function sawMake(el) {
    const src = video()?.currentSrc, id = sawId(el), u = sawStills.get(id); if (u) { el.style.backgroundImage = `url(${u})`; return; }
    if (!src || !el.isConnected || sawHid() || sawQ.some(q => q[0] === id)) return;
    sawQ.push([id, src, +el.dataset.at]); sawNext();
}
/** censored mode went off: the pictures that wait */
const sawAgain = () => document.querySelectorAll('#saw .saw-pic, #hd-places .saw-pic').forEach(sawStill);
const sawQ = []; let sawBusy = false, sawV = null, sawVT = 0;
/** one small video of its own makes them all, one after the other, and goes when nothing waits. (1.186.0: crossOrigin, or the frame can't be read: every still stayed empty) */
function sawNext() {
    if (sawBusy) return;
    if (!sawQ.length) { clearTimeout(sawVT); sawVT = setTimeout(() => { if (sawV && !sawBusy) { sawV.removeAttribute('src'); sawV.load(); sawV = null; } }, 4000); return; }
    sawBusy = true; clearTimeout(sawVT);
    const [id, src, at] = sawQ.shift(); let over = false;
    if (sawV?._src !== src) { if (sawV) { sawV.removeAttribute('src'); sawV.load(); } const n = sawV = document.createElement('video'); n.muted = true; n.preload = 'auto'; n.crossOrigin = 'anonymous'; n._src = src; n.src = src; }
    const v = sawV, done = u => { if (over) return; over = true; clearTimeout(t); v.onloadedmetadata = v.onseeked = v.onerror = null; sawBusy = false;
        if (u) { sawStills.set(id, u); if (sawStills.size > 600) sawStills.delete(sawStills.keys().next().value); if (!sawHid()) document.querySelectorAll(`.saw-pic[data-at="${id.slice(id.lastIndexOf('@') + 1)}"]`).forEach(e => { if (sawId(e) === id) e.style.backgroundImage = `url(${u})`; }); }
        else sawV = null;   // (couldn't be read: a fresh video for the next one, and this still is tried again the next time it's drawn)
        sawNext(); };
    const t = setTimeout(() => done(''), 6000);
    const go = () => { v.onseeked = () => { try { const k = Math.min(1, 240 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k)); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', .75)); } catch (e) { done(''); } };
        v.currentTime = Math.max(.001, Math.min(at / 1000, (v.duration || 1) - .1)); };
    v.onerror = () => done('');
    if (v.readyState >= 1) go(); else v.onloadedmetadata = go;
}
function sawClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    const a = cur?.auto, key = cur?.info?.key;
    if (b.dataset.saw) { sawOpen = sawOpen === b.dataset.saw ? '' : b.dataset.saw; sawRender(); return; }
    if (b.dataset.sawok) { sawOk.add(key + b.dataset.sawok); sawOpen = ''; sawRender(); return; }
    if (b.dataset.sawgo) { video().currentTime = +b.dataset.sawgo / 1000; return; }
    if (b.dataset.sawno && a?.look) {
        const id = b.dataset.sawno, L = a.look;
        if (id[0] === 's') { const k = +id.slice(1); L.steps = (L.steps || []).map(s => s[2] === k ? [s[0], s[1], 0] : s); }
        if (id === 'b') L.bounce = [];
        sawOpen = ''; toast('Beat leaves it out now: the script is made again without it.', 4000);
        autoTune(); sawRender();
    }
}
