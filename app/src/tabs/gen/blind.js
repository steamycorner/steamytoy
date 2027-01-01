'use strict';
// 1.146.0 (roadmap No26, the user's pick 1 "script button", `mockup/blind test (2026-12-19)`): a blind test for scripts. Two of a clip's
// scripts play as A and B in a fresh order each round, without their names, colours or line; V swaps at the same second, the toy
// goes on. Only after the answer (A · B · the same) steamytoy says which was which. Kept per clip in `st-blind-<key>` (by path:
// a deleted script's results go with it, `blPrune`; a clip that leaves the library forgets them, `hdSweep`). No AI: your body says it.
let blOn = null;          // the round: { key, a, b, now, felt: {a, b}, was, say: '' | 'ask' | 'a' | 'b' | 'same' }
let blForm = false, blPick = [];   // the door's form is open · the two it will test (paths)
const blKey = k => 'st-blind-' + k;
const blAll = k => { try { return JSON.parse(localStorage.getItem(blKey(k)) || '[]'); } catch (_) { return []; } };
const blKeep = (k, l) => { try { l.length ? localStorage.setItem(blKey(k), JSON.stringify(l.slice(-60))) : localStorage.removeItem(blKey(k)); } catch (_) {} };
/** the clip's scripts that can be tested here: finished ones that fit the toy */
const blCan = () => swCan().filter(s => !s.draft);
const blDoor = () => !swLoose() && !(!inVibe && gpDraft()) && blCan().length > 1;
const blS = p => swL.find(s => vrSame(s.path, p));
const blNm = s => s ? vrName(s, swL) + (swOwn(s) ? ` · ${swOwn(s)}` : '') : 'a script that’s gone';   // (in a sentence: no toy marks)
/** a script's results in this clip: [felt better, tests] */
function blTally(path, key = cur?.info?.key) {
    let w = 0, n = 0; for (const r of blAll(key)) if (vrSame(r.a, path) || vrSame(r.b, path)) { n++; if (vrSame(r.w, path)) w++; }
    return [w, n];
}
const blTallySay = s => { const [w, n] = blTally(s.path); return n ? ` · <u class="bl-tally">felt better in ${w} of ${n} blind test${n > 1 ? 's' : ''}</u>` : ''; };
/** results of scripts that are gone go with them */
function blPrune(key, list) {
    if (list?.failed) return;   // (bug hunt F83) the look-up failed: before, that emptied every tally of the clip
    const l = blAll(key); if (!l.length) return;
    const has = p => list.some(s => vrSame(s.path, p)), k = l.filter(r => has(r.a) && has(r.b));
    if (k.length !== l.length) blKeep(key, k);
}
const blWhen = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? 'today' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };

/** the door at the end of the script list, or its form */
function blDoorHtml() {
    if (!blDoor()) return '';
    const l = blCan();
    if (!blForm) {
        const last = blAll(cur.info.key).at(-1), w = last && blS(last.w);
        const say = !last ? 'feel two of them without their names' : `last one ${blWhen(last.t)}: ${last.w ? (w ? `you picked the ${blNm(w)}` : 'you picked one') : 'they felt the same'}`;
        return `<div class="bl-door"><span><b>Blind test</b><small>${say}</small></span><button class="s-btn s-btn-ghost" data-bl="form">${last ? 'Test again' : 'Start'}</button></div>`;
    }
    blPick = blPick.filter(p => l.some(s => vrSame(s.path, p)));
    for (const s of [l.find(swIs), ...l]) if (s && blPick.length < 2 && !blPick.some(p => vrSame(p, s.path))) blPick.push(s.path);
    return `<div class="bl-form"><b>Blind test</b><small>Two of them play as A and B, without their names. Swap as often as you like, say which felt better, then steamytoy tells you which was which.</small>`
        + (l.length > 2 ? `<span class="bl-chips">${l.map(s => `<button class="bl-chip${blPick.some(p => vrSame(p, s.path)) ? ' on' : ''}" data-bl-chip="${esc(s.path)}" style="--k:${vrCol(s.way)}"><i></i>${swFull(s, swL)}</button>`).join('')}</span>` : '')
        + `<span class="bl-btns"><button class="s-btn${blPick.length === 2 ? '' : ' bl-no'}" data-bl="start">Start the blind test</button><button class="s-btn s-btn-ghost" data-bl="shut">Not now</button></span></div>`;
}
/** while the test asks or answers, the script button's menu is this */
function blMenu(m) {
    const o = blOn, l = swL, row = k => { const s = blS(o[k]), won = o.say === k;
        return `<div class="sw-w">${vrRow(s?.way || 'fun', `<i class="bl-l">${k.toUpperCase()}</i>${s ? swFull(s, l) : blNm(s)}`, (s ? vrSub(s) : '') + (s ? blTallySay(s) : ''), won ? '<b class="bl-win">felt better</b>' : '', { still: true, on: won })}</div>`; };
    let html;
    if (o.say === 'ask') html = `<div class="sw-h">The clip is over. Which felt better?<em>${o.felt.a && o.felt.b ? 'A and B both felt' : 'feel both first'}</em></div><div class="bl-askrow">${blAns(true)}</div><p>Not sure yet? <kbd>V</kbd> swaps, and the clip starts again when you press play.</p>`;
    else {
        const w = o.say === 'same' ? null : blS(o[o.say]);
        html = `<div class="sw-h">${o.say === 'same' ? 'They felt the same to you' : `You picked ${o.say.toUpperCase()} · it was the ${blNm(w)}`}</div>${row('a')}${row('b')}`
            + `<div class="bl-after"><small>Kept for this clip.</small><span class="bl-btns">${w ? `<button class="s-btn" data-bl="use">Play the ${blNm(w)} from now on</button>` : ''}<button class="s-btn s-btn-ghost" data-bl="again">Test again</button><button class="s-btn s-btn-ghost" data-bl="done">Done</button></span></div>`;
    }
    m.classList.add('sw-menu'); if (m.dataset.h === html) return; m.dataset.h = html; m.innerHTML = html;
}
const blAns = big => `<span class="bl-ans${blOn.felt.a && blOn.felt.b ? '' : ' off'}${big ? ' big' : ''}"><button class="reveal-btn" data-bl-ans="a">A</button><button class="reveal-btn" data-bl-ans="b">B</button><button class="reveal-btn" data-bl-ans="same">the same</button></span>`;

/** A | B beside the time, and the question beside it. Nothing of either script shows while it runs */
function blDraw() {
    const w = $('#sw-spot'); if (!w) return;
    const run = !!blOn && !blOn.say;
    document.documentElement.classList.toggle('bl-run', !!blOn && blOn.say !== 'a' && blOn.say !== 'b' && blOn.say !== 'same');
    w.classList.toggle('bl-on', run || blOn?.say === 'ask');
    let ab = $('#bl-ab'), q = $('#bl-q');
    if (!blOn || blOn.say && blOn.say !== 'ask') { ab?.remove(); q?.remove(); return; }
    if (!ab) { ab = document.createElement('span'); ab.id = 'bl-ab'; ab.className = 'bl-split'; w.append(ab); }
    if (!q) { q = document.createElement('span'); q.id = 'bl-q'; q.className = 'bl-bar'; w.after(q); }
    const n = blOn.now, h = `<span class="bl-tag">blind</span><span class="bl-ab">${['a', 'b'].map(k => `<button class="reveal-btn${n === k && blOn.say !== 'ask' ? ' on' : ''}" data-bl-play="${k}">${k.toUpperCase()}</button>`).join('')}</span><kbd class="bl-kbd">V</kbd>`;
    if (ab.dataset.h !== h) { ab.dataset.h = h; ab.innerHTML = h; }
    const both = blOn.felt.a && blOn.felt.b;
    const h2 = `<span class="bl-qt">${both ? 'felt better?' : `feel ${blOn.felt.a ? 'B' : 'A'} too, then say which felt better`}</span>${blAns(false)}<button class="bl-x" data-bl="end">end the test</button>`;
    if (q.dataset.h !== h2) { q.dataset.h = h2; q.innerHTML = h2; }
}
/** the name beside the clip while it runs (npKind asks) */
function blNp(el) { el.style.setProperty('--c', '#d9d2df'); el.innerHTML = `<i>with</i><b>script ${blOn.say === 'ask' ? 'A or B' : blOn.now.toUpperCase()}</b><span>its name is hidden while the test runs</span>`; }
const blHides = () => !!blOn && !['a', 'b', 'same'].includes(blOn.say);

async function blStart(again) {
    const c = cur; if (!c) return;
    const [x, y] = again && blOn ? [blOn.a, blOn.b] : blPick; if (!x || !y) return;
    const was = again && blOn ? blOn.was : swPath();
    const [a, b] = Math.random() < .5 ? [x, y] : [y, x];   // (a fresh order each round)
    blForm = false; pbMenuClose();
    blOn = { key: c.info.key, a, b, now: 'a', felt: { a: true, b: false }, was, say: '' };
    blRedraw(); await swUse(a); blRedraw();
}
async function blPlay(k) {
    if (!blOn || blOn.say && blOn.say !== 'ask') return;
    if (blOn.say === 'ask') { blOn.say = ''; pbMenuClose(); }
    blOn.now = k; blOn.felt[k] = true; blRedraw();
    await swUse(blOn[k]); blRedraw();
}
function blAnswer(x) {
    const o = blOn; if (!o || !(o.felt.a && o.felt.b)) return;
    const l = blAll(o.key); l.push({ a: o.a, b: o.b, w: x === 'same' ? '' : o[x], t: Date.now() }); blKeep(o.key, l);
    o.say = x; blRedraw(); blOpen();
}
/** the menu above the button (also while the button itself is hidden behind A | B) */
function blOpen() { const m = $('#pb-menu'); if (!m) return; pbMenuFor = 'np-kind'; m.classList.remove('hidden'); delete m.dataset.h; pbMenuRender(); $('#np-kind')?.classList.add('open'); }
async function blEnd(how) {
    const o = blOn; if (!o) return;
    blOn = null; pbMenuClose(); blRedraw();
    if (cur?.info?.key !== o.key) return;
    if (how === 'use' && o.say !== 'same') await swBack(o[o.say]);
    else if (how !== 'keep' && o.was) await swUse(o.was);
    blRedraw();
}
function blRedraw() { blDraw(); try { npKind(); } catch (_) {} swDraw(); }
/** the clip ended while it runs: ask */
function blEnded() { if (blOn && !blOn.say) { blOn.say = 'ask'; blRedraw(); blOpen(); } }
/** another clip, or the clip has no scripts to compare any more: the test is over, nothing kept */
function blCheck() { if (blOn && (cur?.info?.key !== blOn.key || !swHere())) { if (cur?.info?.key !== blOn.key) { blOn = null; pbMenuClose(); blRedraw(); } } }
function blBind() {
    document.addEventListener('click', e => {
        const t = e.target.closest('[data-bl],[data-bl-play],[data-bl-ans],[data-bl-chip]'); if (!t) return;
        e.stopPropagation(); e.preventDefault();
        if (t.dataset.blChip !== undefined) {   // (two go in: a third one ticked takes the place of the first)
            const p = t.dataset.blChip, i = blPick.findIndex(x => vrSame(x, p));
            if (i >= 0) blPick.splice(i, 1); else { if (blPick.length > 1) blPick.shift(); blPick.push(p); }
            delete $('#pb-menu').dataset.h; pbMenuRender(); return;
        }
        if (t.dataset.blPlay) return blPlay(t.dataset.blPlay);
        if (t.dataset.blAns) return t.closest('.off') ? 0 : blAnswer(t.dataset.blAns);
        const g = t.dataset.bl;
        if (g === 'form') { blForm = true; blPick = []; delete $('#pb-menu').dataset.h; pbMenuRender(); }
        else if (g === 'shut') { blForm = false; delete $('#pb-menu').dataset.h; pbMenuRender(); }
        else if (g === 'start') { if (!t.classList.contains('bl-no')) blStart(false); }
        else if (g === 'again') blStart(true);
        else if (g === 'end') blEnd('back');
        else if (g === 'use') blEnd('use');
        else if (g === 'done') blEnd('back');
    }, true);
    video().addEventListener('ended', blEnded);
}
