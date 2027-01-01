'use strict';
// 1.163.0 – Hero asks, you answer. 1.175.0 – you show Hero the bar, nothing searches any more (the user: "the automatic detection is not good a needs to go").
// 1.181.0 (TODO 236, a tester: "The steps are confusing"; the user's pick "stop and ask", mockup/hero stop and ask, final (2026-12-24)): three steps.
// 1 find the beats: the video stands still in full view, nothing plays by itself ("it should NOT play by itself. I should just have to drag the
// playhead and scrub around"), one small line on it · 2 one arrow: press where the beats land, drag to where they come from · 3 Hero reads (until 1.187.1 it stopped where
// nothing lands any more and asked). ONE arrow, never a second one ("i should just be able to drag the current on unto the new thing. cause i think having
// 100000000000 different lines is confusing"): when Hero stops it's still on the video, moved it counts from the last beat that landed. Nothing done to
// the picture ever starts the video. The window says "beats", never dots. The steps stand in the sidebar; with it folded or in fullscreen on the video.
// A place is what pick.js calls a dot: {from (ms), see (ms, where the beats show), x, y, size, px, lx, ly, yes}: one per stretch of time, kept as before (hdSet).
const HQ_ANY = '<div class="hx-demo hx-any" aria-hidden="true"><i>♥</i><i>◆</i><i>★</i><b></b></div>', HQ_PULL = '<div class="hx-demo hx-any hx-pull" aria-hidden="true"><i>♥</i><i>◆</i><i>♥</i><b></b><u></u></div>';
const hqBtn = (act, text, kind = 'ghost', more = '') => `<button class="s-btn s-btn-${kind}" data-act="${act}" ${more}>${text}</button>`;
const hqFoot = (...b) => `<div class="hp-f">${b.join('')}</div>`, HQ_GROW = '<span class="grow"></span>', HQ_X = '<button class="hq-x" data-act="cancel" aria-label="Close">×</button>';
const hqCan = (...l) => `<div class="hx-do">${l.map(([k, t]) => `<b>${k}</b><span>${t}</span>`).join('')}</div>`;
const hqSteps = n => `<div class="hx-steps">${[1, 2, 3].map(i => `<i class="${i < n ? 'ok' : i === n ? 'on' : ''}"></i>`).join('')}<span>Step ${n} of 3</span></div>`;
const hqT = ms => fmt(ms / 1000), hqLong = ms => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${hqT(ms)} min`;

// ---- the stretches where nothing lands
const HQ_GAP = 10000, HQ_TAIL = 12000, HQ_NONE = 20000;   // from 10 s without a beat on it's a stretch of its own · the last 12 s never · no beat at all yet: asked after 20 s
// 1.187.1 (TODO 258, the user: "still asks me to move the line when there is just a break", "why is it a fixed number for breaks? what if someone has a 2 minute
// break"): a break may be as long as it likes. Hero reads on until the beats are back at the same arrow. 1.187.2 (the user, a video whose beats end at 6:38 of 7:35:
// "Now hero doesnt notice that it's the end of the video"): an ending has none either, and nobody can tell it from a bar that moved. So once a beat has landed Hero never stops
// by itself: the script gets made, the list says where the beats end ("Look at it"), and "The beats moved" is there while it reads. Back = 8 in a row
// in an even beat (each gap within a tenth of the usual one, its half or its double). Measured: every real stretch has that, flashes at a wrong spot never did
const HQ_BACK = 8;
const hqEven = l => { for (let i = 0; i + HQ_BACK <= l.length; i++) { const g = l.slice(i + 1, i + HQ_BACK).map((t, k) => t - l[i + k]), m = [...g].sort((a, b) => a - b)[g.length >> 1]; if (g.every(x => [.5, 1, 2].some(k => Math.abs(x / m - k) < .1))) return true; } return false; };
/** 1.187.3 (the user, CLIP 0486: "Now the beginning isnt getting any hits"): since 1.181.0 Hero read from where you stopped on, so every beat before that was lost. It reads the
 *  whole video again, from 0:00: you stop anywhere you see beats. Where it starts to count: 0, or after flashes in an intro that stand more than 10 s before the first real beats */
function hqStart(l) {
    let e = -1; for (let i = 0; i + HQ_BACK <= l.length && e < 0; i++) if (l[i + HQ_BACK - 1] - l[i] < 3000 * HQ_BACK && hqEven(l.slice(i, i + HQ_BACK))) e = i;
    while (e > 0 && l[e] - l[e - 1] <= HQ_GAP) e--;
    return e > 0 ? Math.round(Math.max(l[e - 1] + 500, l[e] - 2500)) : 0;
}
const HQ_PIECE = 60000, HQ_LAP = 8000;   // Hero looks in pieces, so it can stop soon; the script itself reads every stretch once more in one go (gen.js)
const hqOk = key => { try { const a = JSON.parse(localStorage.getItem('st-hero-ok-' + key) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
function hqOkAdd(key, from) { try { localStorage.setItem('st-hero-ok-' + key, JSON.stringify([...hqOk(key), Math.round(from)].slice(-60))); } catch (_) {} }
/** a flash or two on their own are no beats: only runs of four and more, never more than 3 s apart (a slow bar's beats are up to 3 s apart, `slow_beat`).
 *  `open` = it's read up to here only, so a run that just begins still counts */
function hqRuns(l, open) {
    const out = []; let a = 0;
    for (let i = 1; i <= l.length; i++) if (i === l.length || l[i] - l[i - 1] > 3000) { if (i - a >= 4 || (i === l.length && open != null && open - l[i - 1] < 3000)) out.push(...l.slice(a, i)); a = i; }
    return out;
}
/** beats (ms, from hqRuns) → the stretches with none: [{a: the last beat before, b: the first one after (null: they never came back), n: flashes in between}].
 *  A few flashes are no way back: such a stretch goes on until real beats come */
function hqHoles(l) {
    const runs = [], out = []; for (const t of l) if (runs.length && t - runs.at(-1).at(-1) <= 3000) runs.at(-1).push(t); else runs.push([t]);
    for (let i = 1; i < runs.length; i++) {
        const a = runs[i - 1].at(-1); if (runs[i][0] - a <= HQ_GAP) continue; let k = i, n = 0; while (k < runs.length && !hqEven(runs[k])) n += runs[k++].length;
        out.push({ a, b: runs[k]?.[0] ?? null, n }); i = k;
    }
    return out;
}
/** 10 s and longer without a beat after the first one: [{from, to, ok: you said there are none, pause: they came back at the same place, n}] (ms). The start is no question, nor the last seconds */
function hqGaps(c) {
    const b = c?.auto?.bar, dur = (c?.info?.duration || video().duration || 0) * 1000; if (!b?.beats?.length || !dur) return [];
    const t = hqRuns(hdKept(b)), said = hqOk(c.info.key), n = t.length; if (!n) return [];
    const h = hqHoles(t), out = h.map(h => ({ from: h.a + 300, to: h.b == null ? dur : h.b - 400, pause: h.b != null, n: h.n })); if (h.at(-1)?.b !== null && dur - t[n - 1] > HQ_TAIL) out.push({ from: t[n - 1] + 300, to: dur });
    return out.map(g => ({ ...g, ok: said.some(x => Math.abs(x - g.from) < 1500) }));
}
/** you said "No beats here": then nothing plays there, not even the odd flash the reader took for a beat. Only between two real runs, so no beat that counts can go */
function hqSaidNone(key, bar, first, dur) {
    const said = hqOk(key), t = [first, ...hqRuns(bar.beats), dur], is = x => said.some(s => Math.abs(s - x - 300) < 1500), none = hqHoles(hqRuns(bar.beats)).filter(h => is(h.a)).map(h => [h.a, h.b ?? dur]);
    for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > HQ_GAP && is(t[i - 1]) && !none.some(n => t[i - 1] >= n[0] && t[i] <= n[1])) none.push([t[i - 1], t[i]]);
    if (!none.length) return; bar.beats = bar.beats.filter(x => !none.some(n => x > n[0] + 1 && x < n[1] - 1)); bar.rests.push(...none.map(n => [n[0] + 200, Math.max(n[0] + 200, n[1] - 200)]));
}
/** Hero looks at a stretch while it reads: where it has to ask, or null. `beats` as far as it's read (`at`), `ack` = what you said has none ({since, read: how far
 *  it was read then, done}). `wait` = nothing lands right now and Hero looks if they come back: no question yet, only a button for you */
function hqQuiet(parts, beats, ack, at, dur) {
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i], next = parts[i + 1]?.from ?? dur, till = Math.min(at, next); if (till <= p.from) break;
        const l = hqRuns(beats.filter(t => t >= p.from - 1 && t < till), till < dur - 500 ? till : null), runs = []; for (const t of l) if (runs.length && t - runs.at(-1).at(-1) <= 3000) runs.at(-1).push(t); else runs.push([t]);
        let last = p.from, first = true; const more = till === at && at < dur - 500;   // (more: the video goes on after what's read)
        for (const r of runs) if (r[0] - last < (first ? HQ_NONE : HQ_GAP) || hqEven(r)) { last = r.at(-1); first = false; }   // (a few flashes after a long quiet stretch: not back yet, it goes on)
        const seen = first ? Math.min(till, Math.max(last, p.see || 0)) : last, quiet = till - seen, q = { since: last, at: first ? Math.max(p.see || 0, p.from) : last + 500, first, k: i }; if (quiet < (first ? Math.min(HQ_NONE, Math.max(1, dur - seen)) : HQ_GAP) || !first && (!more || dur - last <= HQ_TAIL)) continue;   // (seen: you showed the beats there, so it counts from there)
        const said = ack.find(a => Math.abs(a.since - last) < 1500);
        if (more) { if (first && !said && !l.some(t => till - t < 3000)) return q; return { ...q, wait: true }; }
        if (said && (said.done || till - said.read < 30000)) continue;   // (you said none, and there wasn't much left to read then)
        return { ...q, at: said ? said.read : q.at, still: !!said, end: till >= dur - 500 };
    }
    return null;
}

/** how: nothing = show Hero the beats · {again: true} read again and ask · {fix: k} move the arrow of a place · {gap: g} a part where nothing landed */
function hdPlace(how = {}) {
    const st = $('#stage'), c = cur; if (!st || !c) return;
    try { video().pause(); } catch (_) {}
    hdOff(); if (!$('#gpick').classList.contains('hidden')) gpHide();   // (never behind the four cards)
    const again = isHero(c) && !vrOpen, key = c.info.key;   // (a finished Hero that's changed: its thickness, its line and your own hits stay)
    let parts = hdAll(key).filter(p => p.x != null).map(p => ({ ...p, yes: true })).sort((a, b) => a.from - b.from);
    const s = { step: '', quiet: null, arrow: null, moved: false, beats: [], ack: [], at: 0, now: 0, stop: null, w: null, k: 0, gap: null };
    let loop = null, drag = null, was = '', run = 0;   // (run: one reading at a time; a new number ends the one before)
    hdEl = document.createElement('div'); hdEl.id = 'hd-place'; hdEl.className = 'hp-one'; document.body.classList.add('hd-aim');
    hdEl.innerHTML = `<i class="hp-line"></i><i class="hp-ring"></i><i class="hp-tail"></i><i class="hp-ghost" hidden></i>
        <div class="hq-hushed" hidden><svg class="i"><use href="#i-mute"/></svg><span><b>Muted only for this test</b><small>Your sound comes back right after.</small></span></div>
        <div class="hq-big line" hidden></div><div class="hd-say hp-card" id="hq-card"></div>`;
    st.appendChild(hdEl); const me = hdEl;
    const q = x => me.querySelector(x), ringEl = q('.hp-ring'), tailEl = q('.hp-tail'), lineEl = q('.hp-line'), ghEl = q('.hp-ghost'), card = q('#hq-card'), hushEl = q('.hq-hushed'), bigEl = q('.hq-big'), v = video();
    const now = () => Math.round(v.currentTime * 1000), dur = () => (v.duration || c.info.duration || 0) * 1000;
    const box = () => { const r = v.getBoundingClientRect(), vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = Math.min(r.width / vw, r.height / vh), h = me.getBoundingClientRect();
        return { ox: r.left + (r.width - vw * k) / 2 - h.left, oy: r.top + (r.height - vh * k) / 2 - h.top, w: vw * k, h: vh * k }; };
    const toWin = (x, y) => { const b = box(); return { x: b.ox + x * b.w, y: b.oy + y * b.h }; }, toPic = w => { const b = box(); return { x: (w.x - b.ox) / b.w, y: (w.y - b.oy) / b.h }; };
    // (1.151.0) a point of the window, kept so far inside the picture that a ring `r` big around it shows whole
    const stay = (w, r) => { const b = box(), in1 = (x, a, l) => l <= 2 * r ? a + l / 2 : Math.max(a + r, Math.min(a + l - r, x)); return { x: in1(w.x, b.ox, b.w), y: in1(w.y, b.oy, b.h) }; };
    // 1.187.2 (TODO 259, the user: "i cant really fit it into the right place cause the border wont let me"): only the ring's middle has to stay in the picture, so scrolling never pushes it away
    // from the beats. The triangle shows whole, unless the ring sits closer to that edge: then it may too, or a bar right at the edge would get a slanted line
    const HQ_IN = 4, stayT = (w, r) => { const b = box(), in1 = (x, k, a, l) => Math.max(a + Math.min(16, k - a), Math.min(a + l - Math.min(16, a + l - k), x)); return { x: in1(w.x, r.x, b.ox, b.w), y: in1(w.y, r.y, b.oy, b.h) }; };
    const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    /** 1.189.1 (TODO 269, the user: "hold shift and the line rotation gets set to 90°, 45°, 0°, -45°, -90° … like in photoshop"): `w` moved so the line from `o`
     *  runs in steps of 45°. As far as the mouse is along that line, and never over the picture's edge (`m` from it): there the line gets shorter, not crooked */
    const snap = (o, w, m) => {
        const k = Math.round(Math.atan2(w.y - o.y, w.x - o.x) / (Math.PI / 4)), ux = [1, 1, 0, -1, -1, -1, 0, 1][(k + 8) % 8], uy = [0, 1, 1, 1, 0, -1, -1, -1][(k + 8) % 8], q = Math.hypot(ux, uy), b = box();
        const room = (x, u, a, l) => !u ? Infinity : u > 0 ? Math.max(a + l - m, x) - x : x - Math.min(a + m, x);
        const n = Math.max(0, Math.min(((w.x - o.x) * ux + (w.y - o.y) * uy) / (q * q), room(o.x, ux, b.ox, b.w), room(o.y, uy, b.oy, b.h))); return { x: o.x + ux * n, y: o.y + uy * n }; };
    const offLine = (p, a, b) => { const L = near(a, b) ** 2 || 1, k = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L)); return near(p, { x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y) }); };

    // ---- the arrow
    /** can it be drawn or dragged now? */
    const free = () => ['arrow', 'ask', 'part', 'gap'].includes(s.step) && !!(s.step === 'arrow' || s.step === 'ask' || s.draw);
    const A = () => free() ? s.arrow : s.step === 'reading' ? parts[hdAt(parts, now())] : null;   // (the arrow of the picture you see)
    const diam = () => { const p = A(); return p ? p.size * box().h : 46; };
    const ringW = () => { const p = A(); return stay(toWin(p.x, p.y), HQ_IN); }, tailW = () => { const p = A(); return stayT(toWin(p.lx, p.ly), ringW()); };
    /** the arrow, as a place from `from` on */
    const placeOf = from => ({ ...s.arrow, from: Math.round(from), see: Math.max(Math.round(from), now()), yes: true });
    const pickUp = p => { s.arrow = p ? { ...p } : null; s.moved = false; };

    // ---- the video, while Hero asks. (1.176.0) the test plays without sound; how loud you had it isn't touched
    const play = on => { if (on) v.play().catch(() => {}); else v.pause(); }, seek = ms => { try { v.currentTime = Math.max(0, Math.min((dur() - 50) / 1000, ms / 1000)); } catch (_) {} };
    let hush = null; const quiet = (on, say = on) => { if (on && hush == null) { hush = v.muted; v.muted = true; } else if (!on && hush != null) { v.muted = hush; hush = null; } document.body.classList.toggle('hq-hush', on); hushEl.hidden = !say; };

    // ---- Hero reads
    let noFf = false, ran = 0; const still = () => { if (ran) { ran = 0; play(false); } };   // (`ran`: since when the video runs along behind the matte)
    const read1 = async (p, from, len) => { const n = run; await stopped; if (run !== n) return null; s.busy = true;
        const b = await invoke('hero_bar', { key, videoPath: c.info.video_path, spot: { x: p.x, y: p.y, size: p.size, lane: [p.lx, p.ly] }, from: Math.max(0, Math.round(from)), len: len == null ? null : Math.round(len) }).catch(e => { if (/FFmpeg/.test(String(e?.message || e))) noFf = true; return null; });
        if (run === n) s.busy = false; return b; };
    let stopped = null; const halt = () => { run++; still(); if (s.busy) { s.busy = false; stopped = invoke('hero_bar_stop').catch(() => {}); } s.w = null; };   // (a new reading waits for `stopped`, or this Stop would end it)
    const missing = () => { if (s.step === 'arrow' && s.arrow) parts = [placeOf(0), ...parts.slice(1)]; hdSet(key, parts); hdOff(); hdPlace(); openAiPop('hero', () => {}); };
    /** 5 seconds from here, without sound: they go round until Hero has read them, then it says how many landed */
    const watch = async () => {
        halt(); const n = run, a = Math.min(now(), Math.max(0, dur() - 5200)), w = s.w = { a, beats: null, done: false }; loop = [a, a + 5000]; seek(a); play(true); draw(); requestAnimationFrame(blink);
        const from = Math.max(0, a - HQ_LAP), b = await read1(s.arrow, from, Math.min(dur() - from, 26000)); if (run !== n || s.w !== w) return;
        if (noFf) { missing(); return; }
        w.beats = (b?.beats || []).filter(t => t >= a - 60 && t <= a + 5000); if (!loop) w.done = true; draw();
    };
    const blink = () => { const w = s.w; if (hdEl !== me || !w || w.done) { ringEl.classList.remove('hit'); return; } const t = now(); ringEl.classList.toggle('hit', !!w.beats?.some(x => t >= x && t < x + 140)); requestAnimationFrame(blink); };
    /** step 3: from `s.at` on, piece by piece, until nothing lands for a while or the video is over */
    const readOn = async () => {
        halt(); const n = run; loop = null; play(false); s.step = 'reading'; s.stop = s.quiet = null; s.now = s.at; s.arrow = null; s.draw = false; s.back = parts[0]?.see ?? parts[0]?.from ?? 0; steamSync();
        { const p = parts[hdAt(parts, now())]; if (p?.see != null && now() < p.from) seek(p.see); else if (now() < 300 && parts[0]?.see) seek(parts[0].see); } draw();   // (1.189.1: the picture stands still from here on, on beats you saw yourself)
        await steamClosed(() => run !== n); if (run !== n) return;   // (1.191.1: the steam first, then the reading: together they made it stutter)
        for (;;) {
            const stop = hqQuiet(parts, s.beats, s.ack, s.at, dur()); s.quiet = stop?.wait ? stop : null; if (stop && !stop.wait) { ask(stop); return; } draw();
            if (s.at >= dur() - 500) break;
            const i = hdAt(parts, s.at), p = parts[i], till = parts[i + 1]?.from ?? dur(), end = till - s.at < HQ_PIECE + 20000 ? till : s.at + HQ_PIECE, from = Math.max(p.from, s.at - HQ_LAP);
            s.piece = [from, end]; const b = await read1(p, from, from === p.from && end === till && i === parts.length - 1 ? null : end - from); if (run !== n) return;   // (a stretch in one piece: the same call as gen.js, so the script finds it read already)
            if (noFf) { missing(); return; }
            const upto = end < till ? end - 2000 : till, at = s.at; s.beats.push(...(b?.beats || []).filter(t => t >= at - 1 && t < upto).filter(t => t !== s.beats.at(-1)));
            s.at = s.now = Math.max(at + 1, upto); draw(); drawHeat();
        }
        parts[0].from = Math.min(hqStart(s.beats), (parts[1]?.from ?? dur()) - 1000); make();
    };
    const from0 = ms => { s.beats = s.beats.filter(t => t < ms); s.at = ms; drawHeat(); readOn(); };
    const ask = stop => { s.step = 'ask'; s.stop = stop; s.now = stop.at; pickUp(parts[stop.k]); seek(stop.at); draw(); };
    // 1.189.1 (TODO 268, the user: "The hero section where it says "hero reads" is kinda spoiling the whole excitement"): until then the picture ran along with
    // the reading, the whole video in fast forward. Then only the time, the beats and the line under the video went on. 1.191.0 ("the clip is not moving behind
    // that red matte, but it should that was the whole point"): it runs along again, but only once the matte covers it. Without the matte it stands still
    // (it really plays, without sound and without the toy, and jumps ahead whenever the reading is far in front)
    let un = null; listen('bar-progress', x => { if (hdEl !== me || s.step !== 'reading' || !s.piece) return; const t = Math.min(s.piece[1], Math.max(s.at, s.piece[0] + +x * 1000)); if (t < s.now) return; s.now = t;
        if (steamCovers() && !v.seeking && me.offsetParent) { if (t - now() > 2500 && Date.now() - ran > 800) { ran = Date.now(); seek(t); } if (v.paused && !v.ended) { ran ||= 1; draw(); play(true); return; } } draw(); }).then(f => { if (hdEl === me) un = f; else f(); }).catch(() => {});

    // ---- 1.185.0 censored mode covers the video, so the beats too: said in the steps where you have to see them, with two ways out
    const hid = () => czHas('player') && getComputedStyle(v).filter !== 'none', bare = on => st.classList.toggle('hq-see', on);
    const HID = () => ['find', 'arrow', 'ask', 'gap', 'part'].includes(s.step) && hid() ? `<div class="hx-hid"><p>The cover hides the beats.</p>${hqBtn('see0', 'Show the video until Hero is done')}${hqBtn('seewin', 'Leave a window for the bar')}</div>` : '';

    // ---- the words
    const NOBAR = '<button class="hx-link" data-act="nobar">This video has no beat bar</button>';
    const SHIFT = () => side && s.step !== 'ask' ? [['Shift', 'hold it for a straight line']] : [];   // (only in the sidebar: on the video the card would grow over the arrow. Not in the question: one row more, and its buttons are below a small window's edge)
    // 1.214.0 (TODO 348, the user: "remove the text boxes that follow the dot and triangle and place them more static somewhere else", pick A of `mockup/hero help place
    // (2026-12-30)`): with the sidebar the steps stand there, big, each with why; nothing on the picture but the ring and the arrow
    const STEPS = l => `<div class="hx-st">${l.map(([k, b, t, more]) => `<div><b class="hx-k${k[0] === '<' ? ' pic' : ''}">${k}</b><span><em>${b}</em> ${t}<small>${more}</small></span></div>`).join('')}</div>`;
    const HOW = () => side ? s.arrow && !drag?.isNew ? MOVE('') : STEPS([['1', 'Point', 'at the spot where the beats land', 'A ring, a line or a shape that stands still'], ['2', 'Scroll', 'until your ring covers that whole shape', 'Up is bigger, down is smaller'], ['3', 'Press and drag', 'to where they come from', 'As far as you can see them. Shift makes it straight']]) : hqCan(['Press', 'where the beats land'], ['Drag', 'to where they come from, then let go'], ...SHIFT(), ['Scroll', 'until the ring covers the whole landing shape']);
    const MOVE = now => side && s.step !== 'ask' ? STEPS([['<i class="hx-ring"></i>', 'The ring', 'is where the beats land', 'Scroll until it covers that whole shape'], ['<i class="hx-tail"></i>', 'The triangle', 'is where they come from', 'Drag it as far as you can see them. Shift makes it straight']]) : hqCan(['Ring', `drag it onto the spot where they land${now}`], ['Triangle', `drag it to where they come from${now}`], ...SHIFT(), ['Scroll', 'until the ring covers the whole landing shape']);
    const watchLine = () => { const w = s.w; if (!w) return ''; const n = w.beats?.length || 0;
        return !w.done ? '<p class="hx-res"><i class="hq-dot"></i>Watching 5 seconds</p>' : n > 2 ? `<p class="hx-res ok">✓ ${n} beats landed in 5 seconds</p>` : `<p class="hx-res bad">${n ? `Only ${n} landed` : 'Nothing landed'}. Are there beats in these 5 seconds, and is the arrow on them?</p>`; };
    const WATCH = () => hqBtn('watch', 'Watch 5 seconds', 'ghost', s.arrow && !(s.w && !s.w.done) ? '' : 'disabled');
    const range = (a, b) => `${hqT(a)} to ${b >= dur() - 600 ? 'the end' : hqT(b)}`;
    const cardOf = () => {
        if (s.step === 'nobar') return `<b class="hq-t">No beat bar, no Hero</b><p class="hd-tx">Hero follows beats that you can see in the picture. This video has none? Then <b>Beat</b> is the one. It makes the script from the music.</p>${hqFoot(hqBtn('find', '← Back'), HQ_GROW, hqBtn('beat', 'Use Beat instead', 'primary'))}`;
        if (s.step === 'find') return `${hqSteps(1)}<b class="hq-t">Find the beats</b>${HQ_ANY}<p class="hd-tx">Drag the bar under the video until you see beats. Any spot will do: Hero reads the whole video, from the start to the end.</p>${HID()}${again ? '' : NOBAR}
            ${hqFoot(hqBtn('cancel', 'Cancel'), HQ_GROW, hqBtn('see', 'I see them →', 'primary'))}`;
        if (s.step === 'arrow') return `${hqSteps(2)}<b class="hq-t">Draw one arrow along the beats</b>${HQ_PULL}${HOW()}<p class="hd-tx">Hero reads the whole video, also everything before this spot.</p>${HID()}${watchLine()}
            ${hqFoot(hqBtn('find', '← Back'), HQ_GROW, WATCH(), hqBtn('read', 'Start reading', 'primary', s.arrow ? '' : 'disabled'))}`;
        if (s.step === 'reading') return s.quiet ? `${hqSteps(3)}<b class="hq-t">No beats since ${hqT(s.quiet.since)}</b><p class="hd-tx">A break, or the end? Both are fine. Hero looks on by itself, you don’t have to do anything.</p>${hqFoot(hqBtn('halt', 'Cancel'), HQ_GROW, hqBtn('asknow', 'The beats moved'))}`
            : `${hqSteps(3)}<b class="hq-t">Hero reads your video</b><p class="hd-tx">Breaks are fine, however long, and so is an ending without beats. You don’t have to do anything.</p>${hqFoot(hqBtn('halt', 'Cancel'), HQ_GROW)}`;
        if (s.step === 'ask') { const o = s.stop, since = hqT(o.since);
            return `${hqSteps(3)}<b class="hq-t">${o.still ? `Still nothing at ${hqT(o.at)}` : `Stopped at ${hqT(o.at)}`}</b>
            <p class="hd-tx">${o.first ? 'No beat has landed at your arrow yet.' : `No beat has landed at your arrow since ${since}.`}${s.moved ? '' : ' Look at what happens here: play it, or move the bar under the video.'}</p>${HID()}
            ${s.moved ? `<p class="hx-res ok">✓ The arrow moved. It counts from ${since} on${o.first ? '' : ', where the last beat landed. Before that it stays where it was'}.</p>${watchLine()}${hqFoot(hqBtn('unmove', '↶ Put it back'), HQ_GROW, WATCH(), hqBtn('goon', 'Read on', 'primary'))}`
            : `<div class="hx-ans">${hqBtn('nobeats', `<b>No beats here</b><small>an intro, a talk, a break${o.end ? ', the end' : ''}. Read on</small>`)}</div><b class="hx-or">Or are the beats somewhere else now, or look different?</b>${MOVE(' now')}
                ${hqFoot(hqBtn('playhere', v.paused ? '▶ Play from here' : 'Pause'), HQ_GROW, hqBtn('cancel', 'Cancel'))}`}`; }
        if (s.step === 'gap') { const g = s.gap;
            return s.draw ? `${HQ_X}<b class="hq-t">Move the arrow onto the beats</b>${MOVE('')}<p class="hd-tx">No beats in the picture? Move the bar under the video until you see them.</p>${HID()}${watchLine()}${hqFoot(hqBtn('info', '← Back'), HQ_GROW, WATCH(), hqBtn('gread', 'Read this part', 'primary', s.moved ? '' : 'disabled'))}`
                : `${HQ_X}<b class="hq-t">${range(g.from, g.to)}: nothing landed</b><p class="hd-tx">Are there beats in this part? Move the bar under the video through it and look.</p>${HID()}
                <div class="hx-ans">${hqBtn('draw', '<b>Yes, there are beats</b><small>I move the arrow onto them</small>')}${hqBtn('gno', '<b>No beats here</b><small>a talk, a break, the end</small>')}</div>`; }
        if (s.step === 'part') { const p = parts[s.k], to = parts[s.k + 1]?.from ?? dur(), n = c.auto?.bar ? hdKept(c.auto.bar).filter(t => t >= p.from && t < to).length : 0;
            return s.draw ? `${HQ_X}<b class="hq-t">Move the arrow</b>${MOVE('')}${HID()}${watchLine()}${hqFoot(hqBtn('info', '← Back'), HQ_GROW, WATCH(), hqBtn('pread', 'Read this part again', 'primary', s.moved ? '' : 'disabled'))}`
                : `${HQ_X}<b class="hq-t">${range(p.from, to)}</b><p class="hd-tx">${n} beats landed with the arrow here.</p>${hqFoot(s.k ? hqBtn('prm', 'Take this move back') : '', HQ_GROW, hqBtn('draw', 'Move the arrow', 'primary'))}`; }
        return ''; };
    /** the small line on the video. Without the sidebar it's all there is in step 1 and while Hero reads: the video stays in full view */
    const lineOf = side => s.step === 'find' ? `<div class="hq-line"><i class="hq-dot"></i><b>Stop where you see beats</b><span>Drag the bar under the video. Any spot with beats will do.</span>${hqBtn('pp', v.paused ? '▶ Play' : 'Pause')}${hqBtn('see', 'I see them →', 'primary')}${side ? '' : `${hid() ? hqBtn('see0', 'Show the video') : ''}${again ? '' : hqBtn('nobar', 'No beat bar')}${hqBtn('cancel', 'Cancel')}`}</div>`
        : s.step === 'reading' ? `<div class="hq-line"><i class="hq-dot"></i><b>Hero reads · ${hqT(s.now)}</b><span>${s.quiet ? `no beats since ${hqT(s.quiet.since)}` : `${s.beats.length} beats`}</span><span class="hq-soft">${s.quiet ? 'A break or the end? Both are fine, it looks on' : 'You don’t have to do anything'}</span>${side ? '' : (s.quiet ? hqBtn('asknow', 'The beats moved') : '') + hqBtn('halt', 'Cancel')}</div>`
        : s.step === 'ask' && side ? s.moved ? `<div class="hq-line"><i class="hq-dot"></i><b>The arrow moved</b><span>it counts from ${hqT(s.stop.since)} on</span>${hqBtn('goon', 'Read on', 'primary')}</div>`
            : `<div class="hq-line hx-warn"><i class="hq-dot"></i><b>Stopped at ${hqT(s.stop.at)}</b><span>nothing lands at your arrow. Drag the ring to where they land now, scroll to fit it</span></div>` : '';

    // ---- what lies on the video
    const slot = () => { const e = $('#gs-empty .hq-slot'); return e?.offsetWidth > 150 ? e : null; };   // (not folded, no fullscreen; with a finished script the sidebar has that)
    let side = false; const put = (e, w) => { e.style.left = w.x + 'px'; e.style.top = w.y + 'px'; };
    const draw = () => {
        if (hdEl !== me) return; ghost();
        const p = A(), W = me.clientWidth, H = me.clientHeight, d = diam(), R = p && ringW(), T = p && tailW(), ed = free(), ok = !drag;
        ringEl.style.display = tailEl.style.display = p ? '' : 'none'; lineEl.style.display = p ? 'block' : 'none';
        if (p) { const a = Math.atan2(R.y - T.y, R.x - T.x); put(ringEl, R); ringEl.style.width = ringEl.style.height = d + 'px'; ringEl.style.margin = `${-d / 2}px 0 0 ${-d / 2}px`; put(tailEl, T); tailEl.style.transform = `rotate(${a}rad)`;
            lineEl.style.cssText = `display:block;left:${T.x}px;top:${T.y}px;width:${Math.max(0, near(R, T) - d / 2)}px;transform:rotate(${a}rad)`; for (const e of [ringEl, tailEl, lineEl]) e.classList.toggle('ok', ok); }
        me.classList.toggle('aim', ed && !p); me.classList.toggle('pass', !ed); document.body.classList.toggle('hd-aim', !!ed);   // (nothing to drag: the video takes its clicks as always. Never while the arrow is there)
        const at0 = slot(); side = !!at0; if (card.parentNode !== (at0 || me)) (at0 || me).appendChild(card); card.classList.toggle('side', side); if (side) card.style.left = card.style.top = '';
        quiet(!!s.w && !s.w.done || ran > 0, !!s.w && !s.w.done);
        const f = lineOf(side); if (bigEl._h !== f) { bigEl._h = f; bigEl.innerHTML = f; } bigEl.hidden = !f; bigEl.classList.toggle('up', !!p && [R.y, T.y].some(y => y > H * .5));   // (never over the beats or their words)
        card.hidden = !side && (s.step === 'find' || s.step === 'reading');
        const html = side ? `<div class="hq-only">${cardOf()}</div>` : cardOf(); if (html !== was) { was = html; card.innerHTML = html; }
        glow();
        if (!hushEl.hidden) hushEl.classList.toggle('low', !!(p && R.y < H * .45));
        // without the sidebar the card goes where it covers neither the arrow nor the words, stays there while it can, and steps aside for a drag
        if (!side && !card.hidden) { const w = card.offsetWidth, h = card.offsetHeight, m = 16, o0 = me.getBoundingClientRect(), tg = [hushEl].filter(e => !e.hidden).map(e => e.getBoundingClientRect());
            const along = p ? Array.from({ length: 9 }, (_, i) => [{ x: R.x + (T.x - R.x) * i / 8, y: R.y + (T.y - R.y) * i / 8 }, i ? 14 : d / 2]) : [];
            const hit = (x, y) => along.filter(([o, r]) => o.x + r > x - 6 && o.x - r < x + w + 6 && o.y + r > y - 6 && o.y - r < y + h + 6).reduce((n, z) => n + (z === along[0] || z === along[8] ? 9 : 1), 0) + 9 * tg.filter(z => z.right - o0.left > x - 4 && z.left - o0.left < x + w + 4 && z.bottom - o0.top > y - 4 && z.top - o0.top < y + h + 4).length;   // (how much it would cover: the ring, the triangle and the words count most)
            const at = { cl: [m, (H - h) / 2], cr: [W - w - m, (H - h) / 2], tc: [(W - w) / 2, m], bc: [(W - w) / 2, H - h - m], bl: [m, H - h - m], tl: [m, m], br: [W - w - m, H - h - m], tr: [W - w - m, m] };
            const ways = [...(s.spot ? [s.spot] : []), 'cl', 'cr', 'bc', 'tc', 'bl', 'tl', 'br', 'tr'];   // (the middle of a side first: beat bars sit at the top or the bottom)
            s.spot = ways.find(z => !hit(...at[z])) || ways.reduce((a, b) => hit(...at[b]) < hit(...at[a]) ? b : a); const [x, y] = at[s.spot]; card.style.left = Math.max(4, x) + 'px'; card.style.top = Math.max(4, y) + 'px'; }
    };
    /** 1.214.0: the step that's next glows (point, scroll, drag; then the ring or the triangle, whichever the mouse has) */
    const glow = () => { const l = card.querySelectorAll('.hx-st > div'); if (!l.length) return; const on = s.arrow && !drag?.isNew ? (drag?.what || (gAt && onIt(gAt))) === 'tail' ? 1 : 0 : drag || s.gsize ? 2 : gAt ? 1 : 0; l.forEach((e, k) => e.classList.toggle('on', k === Math.min(on, l.length - 1))); };
    const tick = () => {
        if (cur !== c) { hdOff(); return; }   // (another clip opened: Hero doesn't ask about this one any more)
        if (!me.offsetParent) still();
        if (!me.offsetParent && loop) { halt(); loop = null; play(false); }   // (another tab)
        if (loop) { const t = now(); if (t > loop[1] + 700 || t < loop[0] - 700) { halt(); loop = null; play(false); }   // (you moved the bar under the video: the test is over)
            else if (t >= loop[1] || v.ended) { if (s.w?.beats) { s.w.done = true; loop = null; play(false); seek(s.w.a); } else { seek(loop[0]); if (v.ended) play(true); } } }
        draw(); };
    for (const e of ['timeupdate', 'seeked', 'play', 'pause', 'ended']) v.addEventListener(e, tick);
    addEventListener('resize', tick);
    let was0 = hid();
    const look = setInterval(() => { if (!me.offsetParent) bare(false); const h = hid(); if (!!slot() !== side || h !== was0) { was0 = h; draw(); } }, 250);   // (the sidebar folded or opened, fullscreen)
    me._reads = () => s.step === 'reading';   // (1.189.2: the steam covers the video that long)
    me._bye = () => { bare(false); halt(); un?.(); for (const e of ['timeupdate', 'seeked', 'play', 'pause', 'ended']) v.removeEventListener(e, tick); removeEventListener('resize', tick); clearInterval(look); for (const t of ['keydown', 'keyup']) removeEventListener(t, shifts, true); card.remove(); loop = null; if (cur === c) v.pause(); quiet(false); };

    // ---- the mouse. A press on the picture never starts the video (1.175.0)
    // 1.187.1 (the user: "Can we add the ghost circle back to the mouse"; it was there until 1.180.0): while there's no arrow yet the ring hangs on the mouse, right where a press puts it; scrolling makes it bigger
    let gAt = null; const gSize = () => s.gsize || 46 / box().h;
    const ghost = () => { const on = !!gAt && !drag && free() && !s.arrow; ghEl.hidden = !on; me.classList.toggle('ghost', on); if (!on) return; const d = gSize() * box().h; put(ghEl, stay(gAt, HQ_IN)); ghEl.style.width = ghEl.style.height = d + 'px'; ghEl.style.margin = `${-d / 2}px 0 0 ${-d / 2}px`; };
    me.onpointerleave = () => { gAt = null; ghost(); glow(); };
    const at = e => { const h = me.getBoundingClientRect(); return { x: e.clientX - h.left, y: e.clientY - h.top }; };
    const onIt = w => !free() || !s.arrow ? '' : near(w, tailW()) < 24 ? 'tail' : near(w, ringW()) < Math.max(30, diam() / 2 + 8) ? 'ring' : offLine(w, ringW(), tailW()) < 16 ? 'whole' : '';
    const set = (r, t) => { const a = toPic(r), b = toPic(t); Object.assign(s.arrow, { x: a.x, y: a.y, lx: b.x, ly: b.y }); };
    const touched = () => { if (loop || s.w) { halt(); loop = null; } play(false); };
    me.onpointerdown = e => {
        if (e.button !== 0 || !free() || e.target.closest('.hd-say, .hq-line')) return; e.preventDefault();
        const w = at(e), on = onIt(w); touched();
        if (on) drag = { what: on, keep: { ...s.arrow }, w, r: ringW(), t: tailW() };
        else if (s.arrow && s.step !== 'arrow') { toast('It’s one arrow: drag its ring onto the spot where the beats land, and its triangle to where they come from.', 5000); draw(); return; }
        else { const size = s.arrow?.size || gSize(), r = stay(w, HQ_IN), a = toPic(r); drag = { what: 'tail', keep: s.arrow, isNew: true, w, r, t: r }; s.arrow = { x: a.x, y: a.y, lx: a.x, ly: a.y, size, px: size * box().h }; }
        try { me.setPointerCapture(e.pointerId); } catch (_) {} me.classList.add('dragging'); draw();
    };
    const pull = (w, shift) => { const g = drag;
        if (g.what === 'tail') set(g.r, shift ? snap(g.r, w, 16) : stayT(w, g.r)); else if (g.what === 'ring') set(shift ? snap(g.t, w, HQ_IN) : stay(w, HQ_IN), g.t); };
    // (Shift pressed or let go while the mouse stands still counts at once)
    const shifts = e => { if (e.key === 'Shift' && !e.repeat && drag?.at && drag.what !== 'whole') { pull(drag.at, e.type === 'keydown'); draw(); } }; for (const t of ['keydown', 'keyup']) addEventListener(t, shifts, true);
    me.onpointermove = e => {
        const w = at(e); gAt = e.pointerType === 'touch' || e.target.closest?.('.hd-say, .hq-line') ? null : w; ghost(); glow(); if (!drag) { me.classList.toggle('grab', !e.target.closest?.('.hd-say, .hq-line') && !!onIt(w)); return; }
        const g = drag; g.at = w;
        if (g.what !== 'whole') pull(w, e.shiftKey);
        else { const mx = w.x - g.w.x, my = w.y - g.w.y, r = stay({ x: g.r.x + mx, y: g.r.y + my }, HQ_IN), t = stayT({ x: g.t.x + mx, y: g.t.y + my }, r), less = (a, b) => Math.abs(a) < Math.abs(b) ? a : b;   // (the whole line keeps its shape at the picture's edge)
            const x = less(r.x - g.r.x, t.x - g.t.x), y = less(r.y - g.r.y, t.y - g.t.y); set({ x: g.r.x + x, y: g.r.y + y }, { x: g.t.x + x, y: g.t.y + y }); }
        draw();
    };
    me.onpointerup = me.onpointercancel = () => {
        if (!drag) return; const g = drag; drag = null; me.classList.remove('dragging');
        if (near(ringW(), tailW()) < diam() * .6 + 14) { s.arrow = g.keep; toast(g.isNew ? 'Press, hold and drag: from where the beats land, all the way to where they come from.' : 'A bit further apart, please.'); }
        else if (g.isNew || near(g.r, ringW()) + near(g.t, tailW()) > 1) s.moved = true;
        draw();
    };
    me.addEventListener('wheel', e => { if (!free() || e.target.closest('.hd-say')) return; if (!s.arrow) { e.preventDefault(); const h = box().h; s.gsize = Math.max(14, Math.min(160, gSize() * h - Math.sign(e.deltaY) * 4)) / h; ghost(); glow(); return; } e.preventDefault(); touched(); const b = box(), d = Math.max(14, Math.min(160, diam() - Math.sign(e.deltaY) * 4)); s.arrow.size = d / b.h; s.arrow.px = d; const a = toPic(ringW()); s.arrow.x = a.x; s.arrow.y = a.y; s.moved = true; draw(); }, { passive: false });

    // ---- the buttons
    const go = (step, more) => { halt(); loop = null; s.step = step; Object.assign(s, { draw: false }, more || {}); draw(); };
    card.onclick = bigEl.onclick = e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; e.stopPropagation(); DO[b.dataset.act]?.(); };
    /** (1.188.0) before a whole reading: is the PC busy? Only if you're still where you clicked */
    const sure = fn => { const at = s.step, a = s.arrow; busyThen('hero', fn, () => hdEl === me && cur === c && s.step === at && s.arrow === a); };
    const DO = {
        cancel() { const had = isHero(c) || c.script; hdOff(); hdPlacesBack(c, isHero(c)); if (cur === c && !had) gpShow(); },
        pp() { play(v.paused); }, playhere() { play(v.paused); },
        nobar() { play(false); go('nobar'); }, beat() { hdOff(); if (cur === c) { gpShow(); gpPick('classic'); } },
        find() { play(false); go('find'); },
        see0() { bare(true); draw(); }, seewin() { play(false); bare(false); czWinEdit(true); },
        see() { play(false); go('arrow'); },
        watch,
        read() { sure(() => { const p = placeOf(0); parts = [p, ...parts.slice(1).filter(x => x.from > p.see)]; s.beats = []; s.at = 0; readOn(); }); },   // (what you showed before a Cancel stays)
        halt() { const p = parts[0]; go('arrow', { beats: [] }); s.arrow = { ...p }; seek(p.see ?? p.from); draw(); drawHeat(); },
        unmove() { touched(); pickUp(parts[s.stop.k]); draw(); },
        asknow() { const o = s.quiet; if (!o) return; halt(); s.quiet = null; ask({ ...o, wait: false }); },   // (you see it: no need to wait until the end)
        nobeats() { const o = s.stop, a = s.ack.find(x => Math.abs(x.since - o.since) < 1500); play(false); if (a) { a.done = true; a.read = s.at; } else { s.ack.push({ since: o.since, read: s.at }); hqOkAdd(key, o.since + 300); } readOn(); },
        goon() { const o = s.stop, from = Math.round(o.first ? o.since : o.since + 250), p = placeOf(from); play(false); s.ack = s.ack.filter(a => Math.abs(a.since - o.since) >= 1500);
            try { localStorage.setItem('st-hero-ok-' + key, JSON.stringify(hqOk(key).filter(x => Math.abs(x - o.since - 300) >= 1500))); } catch (_) {} parts = [...parts.filter(x => Math.abs(x.from - from) > 300), p].sort((a, b) => a.from - b.from); from0(from); },
        // after the script is made
        draw() { play(false); go(s.step, { draw: true }); const p = s.step === 'part' ? parts[s.k] : parts[hdAt(parts, s.gap.from)]; pickUp(p); if (s.step === 'part') seek(Math.max(p.from, p.see ?? p.from)); draw(); },
        info() { go(s.step); },
        gno() { hqOkAdd(key, s.gap.from); hdOff(); hdSide(); },
        gread() { sure(() => { const g = s.gap, old = parts[hdAt(parts, g.from)], p = placeOf(g.from); parts = [...parts.filter(x => Math.abs(x.from - g.from) > 500), p];
            if (g.to < dur() - 1000 && !parts.some(x => x.from > g.from + 500 && x.from <= g.to + 1500)) parts.push({ ...old, from: Math.round(g.to), see: Math.max(old.see || 0, Math.round(g.to) + 1000) });   // (the arrow before goes on after this part)
            parts.sort((a, b) => a.from - b.from); make(); }); },
        pread() { sure(() => { const p = parts[s.k], n = placeOf(s.k ? p.from : 0); parts[s.k] = { ...n, see: Math.max(n.from, Math.min(n.see, (parts[s.k + 1]?.from ?? dur()) - 500)) }; make(); }); },
        prm() { sure(() => { parts.splice(s.k, 1); make(); }); },
    };
    const make = () => {
        const went = ran; halt(); s.step = ''; for (const p of parts) if (p.lx == null) Object.assign(p, { lx: p.x + .3, ly: p.y });   // (one from before 1.130 had no arrow)
        if (c.hdWas == null) c.hdWas = localStorage.getItem('st-hero-spot-' + key);   // (1.173.0, new bug 7: for hdPlacesBack)
        if (went) seek(s.back);   // (while it's still covered: the matte never lifts on the video's end)
        hdSet(key, parts); hdOff(); if (cur !== c) return;
        const a = c.auto; c.heroWas = again && a?.bar ? { hero_shift: a.hero_shift, hero_width: a.hero_width, hero_shape: a.hero_shape, shape_own: a.shape_own, hero_add: a.hero_add, hero_drop: a.hero_drop, hero_grow: a.hero_grow, hero_own: a.hero_own, hero_cuts: a.hero_cuts, hero_joins: a.hero_joins, plain: a.plain, edge: a.edge, hero_more: a.hero_more, floor: a.floor, depth: a.depth, style: a.style, style_at: a.style_at } : null;
        // (1.187.2) made again for a moved arrow: the other toy's Hero that waits in export gets it too, or it would go out with the beats of the old place only
        if (c.heroWas) { const o = a.toy === 'stroke' ? 'vibrate' : 'stroke'; if (exAll.some(d => d.key === key && d.way === 'hero' && d.kind === o && !d.exported)) c.also = o; }
        busyPass(); c.wantHero = true; c.hdStay = false; vrRemember(key, c.script?.path || ''); sclGo('classic', true);   // (1.188.0: asked before the reading, not again now)
    };

    // 1.186.0 (TODO 252, 253): gen's top bar has the same Cancel as the card; the bar under the video shows the beats so far, nothing of the script from before
    me._cancel = () => s.step === 'reading' ? DO.halt() : DO.cancel(); me._beats = () => s.beats;
    // ---- where it starts
    for (const p of parts) if (p.lx == null) Object.assign(p, { lx: p.x + (p.x < .7 ? .25 : -.25), ly: p.y });
    document.body.classList.toggle('hd-placing', !(again && (how.gap || how.fix != null))); npKind(); slStage();   // (a look at a finished script: it stays in view)
    if (how.gap) { s.step = 'gap'; s.gap = how.gap; seek(how.gap.from + 500); }
    else if (how.fix != null && parts[how.fix]) { s.step = 'part'; s.k = how.fix; seek(Math.max(parts[s.k].from, parts[s.k].see ?? parts[s.k].from)); }
    else if (how.again && parts.length) { try { localStorage.removeItem('st-hero-ok-' + key); } catch (_) {} parts[0].from = s.at = 0; readOn(); }
    else if (parts.length) { s.step = 'arrow'; pickUp(parts[0]); seek(parts[0].see ?? parts[0].from); }
    else s.step = 'find';
    draw(); requestAnimationFrame(draw); drawHeat(); tbmSync(); exTabSync();
}

// ---- the list in the sidebar: where Hero looks
function hdPlaces() {
    const el = $('#hd-places'), c = cur; if (!el) return;
    const on = !!c?.auto?.bar && !oldScript(); el.classList.toggle('hidden', !on); if (!on) return;
    const ps = hdAll(c.info.key).filter(p => p.x != null).sort((a, b) => a.from - b.from), beats = hdKept(c.auto.bar), dur = (c.info.duration || video().duration || 0) * 1000;
    const count = i => beats.filter(t => (!i || t >= ps[i].from) && t < (ps[i + 1]?.from ?? 1e12)).length, to = t => t >= dur - 600 ? 'the end' : hqT(t);
    const rows = [...ps.map((p, i) => ({ t: p.from, h: `<div class="hx-row"><button class="hx-pic" data-act="jump" data-k="${i}" aria-label="Go there"><i class="saw-pic" data-at="${Math.round(Math.max(p.from, p.see ?? p.from + 3000))}"></i><u style="left:${p.x * 100}%;top:${p.y * 100}%"></u></button>
            <div><b>${i ? `moved at ${hqT(p.from)}` : beats[0] > 1000 ? `from ${hqT(beats[0])}, the first beats` : 'from the start'}</b><span>${count(i)} beats landed</span><button class="s-btn s-btn-ghost" data-act="chg" data-k="${i}">Change</button></div></div>` })),
        ...hqGaps(c).map(g => ({ t: g.from + .1, h: g.ok ? `<div class="hx-row gap ok"><i class="hx-pic q">–</i><div><b>${hqT(g.from)} to ${to(g.to)}</b><span>no beats, you said</span></div></div>`
            : g.pause ? `<div class="hx-row gap ok"><i class="hx-pic q">–</i><div><b>${hqT(g.from)} to ${to(g.to)}</b><span>a break of ${hqLong(g.to - g.from + 700)}, then they came back${g.n ? ` · ${g.n} hits in it` : ''}</span><button class="s-btn s-btn-ghost" data-act="gap" data-g="${Math.round(g.from)}">Look at it</button></div></div>`
            : `<div class="hx-row gap"><i class="hx-pic q">?</i><div><b>${hqT(g.from)} to ${to(g.to)}</b><span>${g.to >= dur - 600 ? 'the beats end here. Or did they move?' : 'nothing landed'}</span><button class="s-btn s-btn-ghost" data-act="gap" data-g="${Math.round(g.from)}">Look at it</button></div></div>` }))].sort((a, b) => a.t - b.t);
    { const n = hqGaps(c).filter(g => !g.ok && !g.pause).length; $('#hq-n').textContent = n ? `${n} to check` : ps.length > 1 ? `${ps.length} places` : ''; }   // (it's folded: what waits in there is said on its line)
    const box = $('#hq-list'), h = `<p class="hd-p">Your arrow, where you moved it, and the parts where nothing landed.</p>${rows.map(r => r.h).join('')}<div class="hd-row"><button class="s-btn s-btn-ghost" data-act="again">Read it again</button></div>`;
    if (box._h !== h) { box._h = h; box.innerHTML = h; box.querySelectorAll('.saw-pic').forEach(sawStill); }
}
function hqBind() {
    $('#hd-places')?.addEventListener('click', e => {
        const b = e.target.closest('[data-act]'), c = cur; if (!b || !c?.auto?.bar || auFlow) return; e.stopPropagation();
        const a = b.dataset.act, k = +b.dataset.k;
        if (a === 'jump') { const p = hdAll(c.info.key).filter(p => p.x != null).sort((x, y) => x.from - y.from)[k]; if (p) { video().currentTime = Math.max(p.from, p.see ?? p.from + 3000) / 1000; video().play().catch(() => {}); } }
        else if (a === 'chg') hdPlace({ fix: k });
        else if (a === 'again') busyThen('hero', () => hdPlace({ again: true }), () => cur === c && !auFlow && !hdEl);
        else if (a === 'gap') { const g = hqGaps(c).find(x => Math.round(x.from) === +b.dataset.g); if (g) hdPlace({ gap: g }); }
    });
}
