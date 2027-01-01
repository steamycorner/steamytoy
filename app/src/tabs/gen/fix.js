'use strict';
/* steamyfix (1.25.0) – looks at a funscript, says what's wrong with it for your toy, and makes a new version */
// User: "The vibrator just reads this part of the script as 'vibration goes down to 0 and then up again', which does not make sense
// and if i invert the whole script then other parts become bad. We need to plan a new Tab called 'steamyfix' … a good UI that helps the
// user to understand what is being fixed, what the differences are" – picked: "steamyfix A", the check-up. The converting is in fix.rs.
// The video, its controls and the script view are borrowed from steamygen while the tab is open, like steamy4k does.
const fx = { key: '', src: null, card: null, from: '', to: '', set: {}, thrust: .5, feel: {}, style: '', out: null, play: 'new', look: '', busy: false, saved: false, was: null };
const FX_W = 12000;
const FX_TOY = { vibrate: 'vibrator', stroke: 'stroker' };
let fxRaf = 0, fxN = 0;
// 1.45.0 (Fable's pick C, the user: "Yes, let steamytoy build it. and fixing the beats should also run automatically when you select fix."):
// steamyfix is steamygen's third way, Fix. Its things sit in steamygen's sidebar, the video and the script timeline are steamygen's own.
let genFix = false;
const fixOn = () => genFix && $('#v-fun').classList.contains('on');
/** Fix needs a funscript somebody else made (a steamyscript was made for your toy already).
 *  1.66.17 (the user: "Fixscript should only go one way for now. from stroke to vib … in the future we gonna add vise versa"):
 *  only a funscript made for strokers, fitted to a vibrator. cur.funVib comes from fix_from_vib (sclCopies in player.js). */
// 1.201.0 (the user: "it should only look at the funscript and then transform it into a vibrator script. funscripts can be also for normal sex
// videos. it makes zero sense to use the beat ai" · "we are not going to do vib to stroker, only stroker to vib"): one way only, also with a
// stroker connected, and never the music. (1.73.0 to 1.200.1 it also made scripts for strokers; the ones there are still play and export.)
const fxCan = () => !!cur && (cur.alts || []).includes('fun') && cur.funVib === false;
const fxTo = () => 'vibrate';
// 1.203.0 (TODO 310, the user: "we have so many great settings in beat, why cant we use those in fix that arent beat specific?" · "what about all the
// sliders?"): fx.feel holds only what was changed; what each one does is fix.rs `Feel`. With nothing in it the script is exactly the one from before
const FX_FEEL = { lo: 0, hi: 1, dynamics: .5, shape: 'stroke', width: 80, soft: 0, busy: 1, grow: 0, rest: 0, vary: 0, shift: 0 };
const fxFeel = k => fx.feel[k] ?? FX_FEEL[k];
/** the sliders: setting, how the slider's number becomes it and back, what it says */
const fxPct = v => Math.round(v * 100) + ' %';
const FX_SL = { 'fx-dyn': ['dynamics', .01, v => Math.abs(v - .5) < .005 ? 'as the strokes' : fxPct(v)], 'fx-grow': ['grow', .01, v => v ? `${v < 0 ? 'calmer' : 'stronger'} ${fxPct(Math.abs(v))}` : 'off'], 'fx-w': ['width', 1, v => v + ' ms'], 'fx-soft': ['soft', .01, v => v ? fxPct(v) : 'off'],
    'fx-busy': ['busy', .01, v => v > .995 ? 'every stroke' : fxPct(v)], 'fx-vary': ['vary', .01, v => v ? fxPct(v) : 'off'], 'fx-shift': ['shift', 1, v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} ms`] };
let fxFeelT = 0;
/** a setting moved: shown at once, heard and felt a moment later */
function fxTune(o) {
    if (!fx.src || !fxHere()) return;
    for (const [k, v] of Object.entries(o)) if (v === undefined || v === FX_FEEL[k]) delete fx.feel[k]; else fx.feel[k] = v;
    fxTuned();
}
function fxTuned() { fx.saved = false; fxFeelDraw(); fxRender(); clearTimeout(fxFeelT); fxFeelT = setTimeout(fxRun, 150); }
// ---- 1.204.0 (the user: "why cant i select and save my own styles for fix?"): Fix's part of a style (gen-styles.js does the rest)
const fxStyP = { fix: true, get style() { return fx.style; }, set style(v) { fx.style = v; } };
/** what a style keeps of Fix: the switches, Thrust strength and the sliders; Move the whole line is this one script's */
const fixFeel = () => { const { shift, ...f } = fx.feel; return JSON.parse(JSON.stringify({ set: fx.set, thrust: fx.thrust, ...f })); };
function fixOnto(h) { const { set, thrust, ...f } = JSON.parse(JSON.stringify(h || {})), sh = fx.feel.shift; fx.set = { ...set }; fx.thrust = thrust ?? .5; fx.feel = {}; for (const [k, v] of Object.entries(sh ? { ...f, shift: sh } : f)) if (v != null && v !== FX_FEEL[k]) fx.feel[k] = v; }
const fixFull = f => ({ ...FX_FEEL, thrust: .5, ...f, set: f?.set || {} });
/** [settings, name, how it reads, is it in the style's short window] */
const FIX_ROWS = [[['lo', 'hi'], 'Range', f => stPct2(f.lo, f.hi), 1], [['dynamics'], 'Dynamics', f => FX_SL['fx-dyn'][2](f.dynamics), 1], [['shape', 'own'], 'Hit shape', f => f.shape === 'own' ? f.own?.name || 'Your own' : f.shape === 'stroke' ? 'As the stroke' : osWord(f.shape), 1],
    [['width'], 'How thick each hit is', f => f.width + ' ms', 1], [['thrust'], 'Thrust strength', f => fxPct(f.thrust), 1], [['soft'], 'Soft start', f => FX_SL['fx-soft'][2](f.soft)], [['busy'], 'How busy', f => FX_SL['fx-busy'][2](f.busy)],
    [['vary'], 'Variety', f => FX_SL['fx-vary'][2](f.vary)], [['grow'], 'Stronger over the video', f => FX_SL['fx-grow'][2](f.grow)], [['rest'], 'A calm moment', f => f.rest ? `every ${f.rest} min` : 'never']];
/** what differs between how Fix stands (f) and what a style has (h) */
function fixDiffs(f, h) {
    const now = fixFull(f), was = fixFull(h), out = [], put = o => out.push({ part: 'feel', ...o });
    for (const [ks, name, say] of FIX_ROWS) { if (ks.every(k => k === 'own' ? osSame(was.own, now.own) : stSame(was[k], now[k]))) continue;
        put({ key: 'fix-' + ks[0], name, was: say(was), now: say(now), back: () => ks.forEach(k => { if (k === 'thrust') fx.thrust = was.thrust; else if (was[k] == null || was[k] === FX_FEEL[k]) delete fx.feel[k]; else fx.feel[k] = k === 'own' ? osCopy(was.own) : was[k]; }) }); }
    for (const k of fxIds()) { const a = was.set[k] !== false, z = now.set[k] !== false; if (a !== z) put({ key: 'fix-set-' + k, name: fxWords(k)[0], was: a ? 'on' : 'off', now: z ? 'on' : 'off', back: () => { if (a) delete fx.set[k]; else fx.set[k] = false; } }); }
    return out;
}
/** a new Fix that starts in your ★ style: also with its toy settings and, on a script without one, its helper. Left without saving, the toy settings go back */
function fxStyleStart(s) {
    const c = cur, was = { ...c.settings }; applyStyleExtra(s, c); fx.lent = { c, was, now: { ...c.settings } };
    if (!lookOf(c)) applyStyleHelper(s);
}
function fxStyleLeave() {
    const l = fx.lent; fx.lent = null; if (!l || fx.saved) return; let any = false;
    for (const k of STYLE_FEEL) if (l.was[k] !== l.now[k] && l.c.settings[k] === l.now[k]) { l.c.settings[k] = l.was[k]; any = true; }
    if (any && cur === l.c) { pushParams(); if (typeof renderFine === 'function') renderFine(); } else if (any && resetFeel()) feelKeep(l.c.info?.key, l.c.settings);
}
/** gen's Style section stands on top of Fix's own cards while Fix is on */
let fxStyHome = null;
function fxStyleHere(on) {
    const card = $('#pc-feels'), slot = $('#gen-fix'); if (!card || !slot) return;
    if (on && card.parentNode !== slot) { fxStyHome = { parent: card.parentNode, next: card.nextSibling }; slot.prepend(card); }
    else if (!on && fxStyHome) { const { parent, next } = fxStyHome; parent.insertBefore(card, next?.parentNode === parent ? next : null); fxStyHome = null; }
}
const fxRange = (w, v) => { v = Math.round(clamp(v, 0, 100)); const lo = Math.round(fxFeel('lo') * 100), hi = Math.round(fxFeel('hi') * 100); fxTune(w === 'lo' ? { lo: Math.min(v, hi - 5) / 100 } : { hi: Math.max(v, lo + 5) / 100 }); };
/** what stands on "Changed" and has a way back in the list: the keys onelist.js knows them by */
const fxFeelDiffs = () => [...styleDiffs().map(d => d.key), ...(fx.feel.shift ? ['fix-shift'] : [])];   // (1.204.0: against the style it's in; Move the whole line is in none)
function fxFeelBack(key) { if (key === 'fix-shift') fxTune({ shift: undefined }); else if (styleDiffs().some(x => x.key === key)) styleBackOne(key); }
function fxFeelDraw() {
    if (!$('#fx-lo')) return;
    const lo = Math.round(fxFeel('lo') * 100), hi = Math.round(fxFeel('hi') * 100);
    $('#fx-lo').value = lo; $('#fx-hi').value = hi; $('#fx-dsel').style.left = lo + '%'; $('#fx-dsel').style.right = (100 - hi) + '%';
    $$('#fx-nud input').forEach(i => { if (document.activeElement !== i) i.value = i.dataset.fn === 'lo' ? lo : hi; });
    for (const [id, [k, by, say]] of Object.entries(FX_SL)) { setRange($('#' + id), Math.round(fxFeel(k) / by)); putText($(`#${id}-v`), say(fxFeel(k))); }
    $$('#fx-rest [data-v]').forEach(b => b.classList.toggle('on', +b.dataset.v === fxFeel('rest')));
    const s = fxFeel('shape'); $$('#fx-shape > [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === s));
    putText($('#fx-shape-v'), s === 'own' ? fx.feel.own?.name || '' : s === 'stroke' ? 'As the stroke' : osWord(s)); osDraw();
}
/** the script as the drawing window and its tiles know one (ownshape.js), so drawing your own works in Fix as in Beat */
const fxShapeHost = { fix: true, toy: 'vibrate', bar: null,
    get hero_width() { return fxFeel('width'); }, set hero_width(v) { fx.feel.width = v; }, get beat_shape() { return fxFeel('shape'); }, set beat_shape(v) { fx.feel.shape = v; },
    get shape_own() { return fx.feel.own; }, set shape_own(v) { fx.feel.own = v; } };
function bindFixFeel() {
    for (const [id, [k, by]] of Object.entries(FX_SL)) $('#' + id).addEventListener('input', e => fxTune({ [k]: Math.round(+e.target.value * by * 100) / 100 }));
    $('#fx-lo').addEventListener('input', e => fxRange('lo', +e.target.value)); $('#fx-hi').addEventListener('input', e => fxRange('hi', +e.target.value));
    $('#fx-range').addEventListener('pointerdown', e => { if (e.target.tagName === 'INPUT') return; const r = e.currentTarget.getBoundingClientRect(), v = (e.clientX - r.left) / r.width * 100; fxRange(Math.abs(v - fxFeel('lo') * 100) < Math.abs(v - fxFeel('hi') * 100) ? 'lo' : 'hi', v); });
    $('#fx-nud').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { const w = b.dataset.fn.slice(0, -1); fxRange(w, fxFeel(w) * 100 + (b.dataset.fn.endsWith('+') ? 1 : -1) * (e.shiftKey ? 10 : 1)); } });
    $$('#fx-nud input').forEach(i => { i.addEventListener('change', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) fxRange(i.dataset.fn, v); fxFeelDraw(); }); i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } }); });
    $('#fx-rest').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) fxTune({ rest: +b.dataset.v }); });
    $('#fx-shape').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) fxTune({ shape: b.dataset.v, own: undefined }); });
}
/** why Fix can't, in one sentence ('' = it can) */
function fxWhyNot() {
    if (!cur) return 'Open a video with a funscript first.';
    if (!(cur.alts || []).includes('fun')) return 'Fix works on funscripts somebody else made – this video has none.';
    if (cur.funVib === true) return 'This funscript is made for vibrators already. Fix turns stroker funscripts into vibration.';
    if (cur.funVib === undefined) return 'Fix is looking at this funscript …';
    return '';
}
function fxCanWhy() { const b = $('#gen-mode [data-gm="fix"]'); if (!b) return; const ok = fxCan(); b.classList.toggle('dim', !ok);
    b.dataset.tip = ok ? 'Turns this stroker funscript into vibration: each fix with a switch, before and after. Your funscript stays, the new version is a second file.' : fxWhyNot(); }
/** 1.185.0 (＋ → Fix right after opening a clip: it was still looking which toy the funscript is for, said so and never tried again) */
let fxKnowN = 0;
async function fxKnow(then) {
    const c = cur, n = ++fxKnowN; sclCopies();
    for (let i = 0; i < 60 && cur === c && n === fxKnowN && c.funVib === undefined; i++) await new Promise(f => setTimeout(f, 100));
    if (cur === c && n === fxKnowN) then();
}
/** Fix on or off. `asked`: the user picked it (when it can't, it says why instead) */
function setGenFix(on, asked = false) {
    if (on && !fxCan()) { if (asked) toast(fxWhyNot(), 6000); on = false; }
    const was = genFix; if (was && !on) fxStyleLeave(); genFix = on;
    $('#fun-studio')?.classList.toggle('fix-on', on); $('#gen-fix')?.classList.toggle('hidden', !on);
    fxFeelHere(on); fxStyleHere(on);
    $$('#gen-mode [data-gm]').forEach(b => b.classList.toggle('on', on ? b.dataset.gm === 'fix' : b.dataset.gm === genMode));
    if (on) { fxEnterGen(); } else if (was) fxRestore();
    fxCanWhy(); ssDraw(); requestAnimationFrame(drawHeat); try { renderScl(); } catch (_) {}
}
/** 1.46.2 (the user: "and they should be in the fix [tab] of course"): Toy feel (strength, curve, smoothing …) sits under Fix's
 *  switches while Fix is on, and goes back to steamygen's Toy tab after. With Fix it shapes After; Before plays as made. */
let fxFeelHome = null;
function fxFeelHere(on) {
    const card = $('#fsec-feel'), slot = $('#gen-fix'); if (!card || !slot) return;
    if (on && card.parentNode !== slot) { fxFeelHome = { parent: card.parentNode, next: card.nextSibling }; slot.append(card); card.classList.add('fx-feel'); }
    else if (!on && fxFeelHome && card.parentNode === slot) { fxFeelHome.parent.insertBefore(card, fxFeelHome.next); card.classList.remove('fx-feel'); fxFeelHome = null; }
    if (typeof renderFine === 'function') renderFine();
    try { npKind(); } catch (_) {}   // (in or out of Fix: the colour of what plays now)
}
function fxEnterGen() {
    if (!cur) return;
    if (fx.key !== cur.info.key || !fx.out) fxLoad(); else fxBack();
    fxRender();
    if (!fxRaf) fxRaf = requestAnimationFrame(fxFrame);
}

/** 1.48.0 Fix's list (Fable's pick A): always these rows, in this order, in groups. The ids are fix.rs's */
const FX_GROUPS = [['Feel', ['low', 'tiny', 'fast', 'calm', 'numb']], ['Timing', ['end']]];
const fxIds = () => FX_GROUPS.flatMap(g => g[1]);
/** what Fix looked for, on a grey row */
const FX_LOOK = {
    end: 'Fix looked for points after the end of the video. There are none.',
    low: 'Fix looked for strokes in that would come at the wrong moment on a vibrator. There are none.',
    tiny: 'Fix looked for very small, quick moves a vibrator would hardly show. There are none.',
    fast: 'Fix looked for parts that are too fast. There are none.',
    calm: 'Fix looked if even its fastest strokes stay slow. They don\'t.',
    numb: 'Fix looked for 10 seconds or more of the same thrusts. There are none.',
};
/** (1.131.0, TODO 187 pick 9, the user: Fun shows what Fix would change) the funscript that plays, run through Fix with its starting
 *  switches, without opening Fix: the rows it would change, as Fix names them. Once per clip, script and toy kind */
const fxPeekMem = new Map();
async function fxPeek() {
    const c = cur, box = $('#gs-fx-what'); if (!c || !box) return;
    const to = fxTo(), k = `${c.info.key}|${to}|${c.realPath || ''}`;
    const draw = () => {
        const m = fxPeekMem.get(k); if (cur !== c) return;
        const card = box.closest('.gs-fix'), head = card?.querySelector('.gl-h span, .pcard-h span');
        if (!m) { box.innerHTML = ''; return; }
        if (head) head.textContent = toyKind() === 'stroke' ? 'For a vibrator too?' : m.list.length ? `Fix would change ${m.list.length} thing${m.list.length === 1 ? '' : 's'}` : 'Doesn’t fit your vibrator?';
        box.innerHTML = m.list.map(x => `<div class="gs-fx-l"><span>${esc(x.t)}</span><em>${esc(x.v)}</em></div>`).join('');
    };
    if (fxPeekMem.has(k)) return draw();
    fxPeekMem.set(k, null);
    try {
        const r = await invoke('fix_open', { key: c.info.key, videoPath: c.info.video_path, playing: c.realPath || null, from: null, to });
        if (!r || r.vib) { fxPeekMem.set(k, { list: [] }); return draw(); }
        const out = await invoke('fix_run', { points: r.points, set: {}, thrust: .5, feel: {}, endMs: (video().duration || 0) * 1000 });
        fxPeekMem.set(k, { list: (out?.fixes || []).filter(f => f.id !== 'kind').map(f => ({ t: fxWords(f.id)[0], v: f.id === 'calm' || !f.n ? '' : f.n === 1 ? '1 spot' : `${f.n.toLocaleString('en-US')} spots` })) }); draw();
    } catch (_) { fxPeekMem.delete(k); }
}
/** title, and what it does when it's on */
function fxWords(id) {
    return {
        kind: ['Made for a stroker', 'Every stroke in becomes a hit. The further and faster it goes, the stronger the hit. Between two it lets go.'],
        low: ['Goes quiet when it\'s in', 'In is down on a stroker, and down is off on a vibrator. Now the hit comes exactly there. Off: it comes when it\'s out.'],
        tiny: ['Tiny quick moves', 'A vibrator would hardly show them. They become a soft flutter. Off: they\'re left out.'],
        fast: ['Faster than you can feel', 'More than 5 hits a second blur into one. The stronger one stays.'],
        calm: ['A calm script', 'Its fastest strokes are slower than full speed. Now they reach full strength. Off: it stays as gentle as it moves.'],
        numb: ['Long even stretches', '10 seconds or more of the same thrusts. It drifts a little stronger and weaker, slowly, so it doesn\'t numb you.'],
        end: ['Goes on after the video', 'What comes after the end is taken out.'],
    }[id] || [id, ''];
}
// ---------------------------------------------------------------- entering and leaving
/** what played before comes back: the saved script, or the steamyscript that was picked */
async function fxRestore() {
    const was = fx.was; fx.was = null;
    if (!was || cur !== was.c) return;
    try { await chooseScript(was.choice, { force: true, quiet: true }); } catch (_) {}
}
/** back in the tab with the same video */
async function fxBack() { if (await fxTake(cur)) fxPlay(); }
/** the video's funscript has to be the one that plays */
async function fxTake(c) {
    if (c.auto && c.dirty && !(await confirmLeaveAuto('switch'))) { show('fun'); return false; }
    if (!fx.was) fx.was = { c, choice: c.auto ? (c.playing || 'steamy') : '' };
    if (c.auto && c.realPath) await chooseScript('', { force: true, quiet: true });
    return cur === c;
}
// (1.43.1, the user: "make it save the settings as an option") your own start for every funscript, per way (stroker → vibrator …)
const fxPair = () => `${fx.from}>${fx.to}`;
const fxMineAll = () => { try { return JSON.parse(localStorage.getItem('st-fix-mine') || '{}') || {}; } catch (_) { return {}; } };
const fxMine = () => fxMineAll()[fxPair()] || null;
function fxMineKeep(on) {
    const all = fxMineAll();
    if (on) { const { shift, ...feel } = fx.feel; all[fxPair()] = { set: { ...fx.set }, thrust: fx.thrust, feel }; } else delete all[fxPair()];   // (early or late is this one script's)
    try { localStorage.setItem('st-fix-mine', JSON.stringify(all)); } catch (_) {}
}
/** a new start for this way: your own settings, if you keep some */
function fxStart() { const m = fxMine(); fx.set = m ? { ...m.set } : {}; fx.thrust = m?.thrust ?? .5; fx.feel = { ...m?.feel }; fx.style = '';
    const s = !m && defaultStyleFor('', 'fix'); if (s && !s.built) { if (hasPart(s, 'feel')) fixOnto(s.fix); fx.style = 'own:' + styleId(s); fxStyleStart(s); } }
/** the saved one was made before the strong hits came back (1.202.0): this one feels different, so it can be saved */
const fxOlder = () => fx.card?.to === 'vibrate' && cmpVer(String(fx.card.ver || '0'), '1.202.0') < 0;
async function fxLoad(from) {
    const c = cur, n = ++fxN;
    // (bug hunt F73) "＋ a new one" was for the clip it was pressed on: before, it stayed on for the next Fix, a saved fix
    // showed as unsaved and "You fixed this one before" was skipped
    if (fx.freshKey !== c.info.key) { fx.fresh = false; fx.freshKey = ''; }
    if (!from) fx.was = null;
    c.looks?.delete('fix');
    Object.assign(fx, { key: c.info.key, src: null, card: null, set: {}, thrust: .5, feel: {}, style: '', lent: null, out: null, play: 'new', look: '', saved: false });
    fxRender();
    try {
        const r = await invoke('fix_open', { key: c.info.key, videoPath: c.info.video_path, playing: c.realPath || null, from: from || null, to: fxTo() });
        if (cur !== c || n !== fxN) return;
        fx.src = r; if (!r) { fxRender(); return; }
        if (!c.realPath) c.realPath = r.path;   // (a stroker, and only Clip.vib.funscript is there: it isn't played, but it can be fixed)
        if (!(await fxTake(c)) || n !== fxN) return;
        const k = r.card; fx.card = k?.to ? k : null;
        c.funVib = !!r.vib;
        if (r.vib) { fx.src = null; fx.out = null; fxRender(); setGenFix(false, true); return; }
        fx.from = 'stroke'; fx.to = fxTo();
        if (fx.card?.to === fx.to) { fx.set = { ...k.set }; fx.thrust = k.thrust ?? .5; fx.feel = { ...k.feel }; fx.style = typeof k.style === 'string' ? k.style : ''; fx.saved = !fxOlder() && !fx.fresh; }
        else fxStart();
        for (const x of ['late', 'sync', 'beats']) delete fx.set[x];   // (1.201.0: the music's switches are gone)
        await fxRun();
    } catch (e) { fx.src = null; fxRender(); fail(e); }
}
/** (bug hunt F74) is what Fix holds the open clip's? Its late answers and slider timers ask this first: before, with the window
 *  hidden, a timer could put the clip before's fixed points on the new clip and send them to the toy */
const fxHere = () => !!cur && fx.key === cur.info?.key;
async function fxRun() {
    if (!fx.src || !fxHere()) return;
    const n = ++fxN, c = cur, t = (video().duration || 0) * 1000;
    try {
        const out = await invoke('fix_run', { points: fx.src.points, set: fx.set, thrust: fx.thrust, feel: fx.feel, endMs: Number.isFinite(t) ? t : 0 });
        if (n !== fxN || cur !== c) return;
        fx.out = out; if (fxMine()) fxMineKeep(true);
        if (fx.look && !fxIds().includes(fx.look)) fx.look = '';   // (1.48.0: no row open until you click one)
        fxPlay(); fxRender();
    } catch (e) { fail(e); }
}
/** the toy and the script view get the fixed one, or the old one for comparing */
function fxPlay() {
    if (!cur?.script || !fx.out || !fixOn() || !fxHere()) return;
    const now = fx.play === 'new' ? fx.out.points : fx.src.points, vib = (fx.play === 'new' ? fx.to : fx.from) === 'vibrate';
    cur.script.points = now.map(p => [p[0], p[1]]); cur.script.vib = vib; cur.script.actions = now.length; beatCache = { pts: null, hits: [] };
    invoke('fix_preview', { points: now, vib, key: cur?.info?.key }).catch(() => {});
    lookHere(); npKind(); sendParams(true); drawHeat(); if (typeof renderFine === 'function') renderFine();   // (1.46.2: After takes your feel, Before plays as made)
}
/** 1.76.0: the copies kept with "Save as a copy", right under Save (their rows in the script list went with the slim sidebar, 1.71.0) */
function fxCopies() {
    const el = $('#fx-copies'); if (!el) return;
    const h = fx.card?.to === fx.to ? sclCopyRows({ q: 'fix', have: true }) : '';
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
    el.classList.toggle('hidden', !h);
}
/** 1.77.0 (the user's pick: "Fix ends like Beat and Pro"): the draft of this clip's fixed version, for this kind of toy */
const fxDraft = () => typeof exAll === 'undefined' || !cur ? null : exAll.find(d => d.key === cur.info.key && d.way === 'fix' && d.kind === fx.to && !d.exported) || null;
/** Export and Edit it: what you see is kept as a draft first. A version saved before asks what happens to it. Gives the draft, or null */
async function fxKeep() {
    const c = cur;
    if (!fx.saved) {
        let copy = false;
        if (fx.card?.to === fx.to && fx.fresh) copy = !!fxDraft();   // (1.81.0 ＋ a new one: the one it has stays, nothing to ask)
        else if (fx.card?.to === fx.to) {
            const v = await askPop({ title: 'You fixed this one before', body: '<p>The version from before can stay as a copy, under Save in Fix.</p>', btns: [['', 'Back'], ['copy', 'Keep both'], ['over', 'Save over it', 1]] });
            if (v !== 'copy' && v !== 'over') return null;
            copy = v === 'copy';
        }
        if (cur !== c) return null;
        await fxSave(copy);
        if (!fx.saved || cur !== c) return null;
    }
    await exLoad(); gpFoot();
    const d = fxDraft();
    if (!d) toast('This one is in your folders already.');
    return d;
}
/** Cancel: a draft made just now is deleted; nothing kept yet, or one from before: Fix closes and nothing is lost */
async function fxCancel() {
    const c = cur, to = fx.to, d = fxDraft(), now = d && d.made >= GP_T0, twin = !now && fx.out && !fx.saved && gpTwin({ path: '', key: c.info.key, way: 'fix', kind: to, made: 0 }); if (c && (now || fx.out && !fx.saved)) gpAlsoStop(c.info.key);
    setGenFix(false); fx.key = null; fx.out = null;   // (the next Fix starts fresh)
    fx.fresh = false; fx.freshKey = '';   // (F73)
    if (now) {
        // a version from before was kept beside it: that one comes back, only the new one goes
        const old = (await invoke('fix_copies', { key: c.info.key, videoPath: c.info.video_path, to }).catch(() => [])).filter(x => !x.main).sort((a, b) => b.secs - a.secs)[0];
        if (!old) return gpCancel(d);
        const also = gpTwin(d), pair = also && gpPairs.find(p => vrSame(p[1], also.path) || vrSame(p[1], d.path)), kept = await gpKeep(d, [d.path, old.path, ...(also ? [also.path] : [])]); if (kept) kept.pair = pair; let went = false;   // (1.184.0: Undo)
        try {
            await invoke('fix_copy_use', { key: c.info.key, videoPath: c.info.video_path, to, path: old.path });   // (the two change places …)
            await invoke('fix_copy_delete', { key: c.info.key, to, path: old.path });   // (… so the new one lies there now)
            went = true; if (also) await invoke('draft_cancel', { paths: [also.path] });
        } catch (e) { fail(e); }
        loadLibrary(); await exLoad();   // (1.199.0, TODO 298)
        if (cur === c) await openVideo({ id: c.info.id });
        gpFoot(); resync(true); if (went) gpThrown(kept, 'The version from before plays again.'); return;
    }
    if (twin) return gpCancel(twin);   // (1.198.1, TODO 294: this one was never kept, but the one for the other toy lies there already)
    gpFoot(); gpShow();
}
const fxDone = () => fx.out?.fixes.some(f => f.on);

// ---------------------------------------------------------------- the list
function fxRender() {
    const box = $('#v-fix'); if (!box) return;
    const ready = !!cur && !!fx.src && fx.key === cur.info.key;
    box.classList.toggle('fx-empty', !ready);
    $('#fx-why').innerHTML = !cur ? '' : fx.src === null && fx.key === cur?.info.key && !fx.out ? `<b>No funscript here</b><span>Fix works on funscripts other people made. ${cur.auto ? 'This steamyscript was made for your toy already. In gen you can make one for the other kind.' : 'gen can make a script for this video.'}</span><button class="s-btn" id="fx-gen">Open gen</button>` : '';
    if ($('#fx-gen')) $('#fx-gen').onclick = () => show('fun');
    if (!ready) return;
    { const wb = $('#fx-way-sum') || $('#fx-way b'), ws = $('#gen-fix [data-card="fx-fits"] > .pcard-h span') || $('#fx-way span');
        if (wb) wb.textContent = 'Stroker → Vibrator';
        if (ws) { if (ws.textContent !== 'Fits a stroker funscript') ws.textContent = 'Fits a stroker funscript'; ws.dataset.help = 'Fix takes a funscript made for strokers and turns it into vibration. It only reads the script, not the music.'; } }
    $$('#fx-play [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === fx.play));
    // 1.48.0 (Fable's pick A, the user: "A"): always the same rows for a direction, in three groups; what wasn't found is grey
    const L = fx.out?.fixes || [];
    const rows = fxIds().map(id => {
        const f = L.find(x => x.id === id), found = !!f, on = !!f?.on, [t, words] = fxWords(id);
        let v = '';
        if (id === 'end' && found) { const last = fx.src.points.reduce((m, p) => Math.max(m, p[0]), 0), dur = (video().duration || 0) * 1000; v = dur && last > dur ? `${Math.max(1, Math.round((last - dur) / 1000))} s` : ''; }
        else if (found && id !== 'calm' && f.n) v = f.n === 1 ? '1 spot' : `${f.n.toLocaleString('en-US')} spots`;
        return { id, t, d: found ? words : FX_LOOK[id] || '', v, st: found ? (on ? 'on' : 'off') : 'no', found, on, spots: found && f.at?.length && id !== 'calm' };
    });
    const nFound = rows.filter(r => r.found).length, nFixed = rows.filter(r => r.found && r.on).length;
    const put = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
    put('#gen-fix [data-card="fx-found"] > .pcard-h span', nFound ? `Fix found ${nFound} thing${nFound === 1 ? '' : 's'}` : 'Fix found nothing'); put('#fx-found-s', nFound ? `${nFixed} fixed` : '');
    const one = r => `<div class="fx-r st-${r.st}${fx.look === r.id ? ' sel' : ''}" data-id="${r.id}" tabindex="0">`
        + (r.found ? `<label class="s-switch${r.on ? ' s-on' : ''}" role="switch" tabindex="0" aria-checked="${r.on}" aria-label="${esc(r.t)}"><i></i></label>` : '<i class="fx-dash">–</i>')
        + `<b>${r.t}</b><span class="fx-v">${r.found ? (r.spots ? `<button class="fx-n" data-tip="Jump to the next spot">${r.v}</button>` : r.v) + (r.on ? '' : ' · off')
            : 'not found'}</span>`
        + (fx.look === r.id && r.d ? `<p class="fx-d">${r.d}</p>` : '') + '</div>';
    // 1.77.0 (the user's pick): what has nothing to fix is one row, a click opens it
    const none = rows.filter(r => !r.found);
    put('#fx-clean-s', `${none.length} check${none.length === 1 ? '' : 's'}`);
    $('#gen-fix [data-card="fx-clean"]')?.classList.toggle('hidden', !none.length);
    $('#fx-list').innerHTML = `<div class="fx-kind"><i>✓</i>Made for a ${FX_TOY[fx.from]}<small>→ for your ${FX_TOY[fx.to]}</small></div>`
        + FX_GROUPS.map(([name, ids]) => { const g = rows.filter(r => ids.includes(r.id) && !none.includes(r)); if (!g.length) return '';
            return `<div class="fx-g">${name}</div>` + g.map(one).join(''); }).join('');
    $('#fx-list0').innerHTML = none.map(one).join('');
    put('#fx-plays-s', fx.play === 'old' ? 'Before' : 'After');
    $('#fx-thrust-f').classList.remove('hidden'); ssDraw();
    setRange($('#fx-thrust'), Math.round(fx.thrust * 100)); $('#fx-thrust-v').textContent = fx.thrust < .3 ? 'low' : fx.thrust > .7 ? 'high' : 'medium';
    const my = $('#fx-mine'), myOn = !!fxMine(); my.classList.toggle('s-on', myOn); my.setAttribute('aria-checked', myOn);
    const mine = fx.saved && fx.card?.to === fx.to, go = $('#fx-save');
    // (1.65.0, the user: "when you have saved for vibrators once you can either overwrite the current one or make a copy")
    const had = fx.card?.to === fx.to && !mine, cp = $('#fx-copy');
    go.textContent = mine ? '✓ Saved' : had ? 'Save over it' : 'Save for vibrators';
    go.disabled = fx.busy || mine || !fxDone() || !fx.out;
    cp.classList.toggle('hidden', !had); cp.disabled = go.disabled;
    $('#fx-orig').classList.toggle('hidden', !fx.card || fx.card.to !== fx.to);
    $('#fx-foot').textContent = mine ? 'Vibrators play this version now. The funscript is still there.'
        : had && fxOlder() ? 'Your saved version was made before 1.202.0. This one has the strong hits. Save as a copy keeps both, under Save in Fix.'
        : had ? 'Save over it replaces the version that plays. Save as a copy keeps it too, under Save in Fix.' : 'Your funscript stays as it is. The new version is a second file.';
    $('#fx-l1').innerHTML = `<b>Before</b> made for a ${FX_TOY[fx.from]}`; $('#fx-l2').innerHTML = `<b>After</b> for your ${FX_TOY[fx.to]}`;
    fxCopies(); if (typeof gpFoot === 'function') gpFoot();
    $('#fx-other').classList.toggle('hidden', !fx.src.others.length);
    fxFeelDraw();
    $$('#gen-fix .fx-list .fx-r[data-id]').forEach(el => {
        const id = el.dataset.id, f = L.find(x => x.id === id);
        const sw = el.querySelector('.s-switch'), flip = () => { fx.set[id] = !f?.on; fx.saved = false; fx.look = id; fxRun(); };
        if (sw) { sw.onclick = e => { e.preventDefault(); e.stopPropagation(); flip(); }; sw.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); flip(); } }; }
        el.onclick = () => { fx.look = fx.look === id ? '' : id; fxRender(); };   // (1.48.0: one explanation open at a time, grey rows too)
        el.onkeydown = e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.onclick(); } };
        const n = el.querySelector('.fx-n'); if (n) n.onclick = e => { e.stopPropagation(); fx.look = id; fxJump(f); fxRender(); };
    });
}
/** 1.45.0 Fix on steamygen's script timeline: the version your toy plays is the filled wave, the other one a thin line over it (since 1.66.0 only while the mouse is on it),
 *  and a small legend top left (the wave in the script's accent, the other one a white line) */
function fxGhost(g, X, Y, from, to, dpr) {
    const here = fixOn() && !!fx.out && !!fx.src && fx.key === cur?.info.key;
    $('#sv-osd')?.classList.toggle('hidden', here);   // (1.76.3: Fix has its own label there, the two lay on each other)
    if (!here) return;
    const isNew = fx.play === 'new', other = isNew ? fx.src.points : fx.out.points;
    const acc = (getComputedStyle(document.documentElement).getPropertyValue('--acc') || '#39f3ff').trim();   // (the filled wave is in the script's accent; the other version a white line over it)
    // 1.66.0 (the user, with a screenshot: "This is so confusing, lines go in and out of each other"): the other version only while the
    // mouse is on the timeline (like steamygrind's line), then over the wave as before; the rest of the time only the wave your toy plays
    const peek = typeof svHover !== 'undefined' && svHover;
    g.save();
    if (peek) {
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.3 * dpr; g.lineJoin = 'round'; g.beginPath();
        let i = 0, j = other.length; while (i < j) { const m = i + j >> 1; other[m][0] < from - 2000 ? i = m + 1 : j = m; }
        for (let k = Math.max(0, i - 1), first = true; k < other.length && other[k][0] <= to + 2000; k++, first = false) { const x = X(other[k][0]), y = Y(other[k][1]); first ? g.moveTo(x, y) : g.lineTo(x, y); }
        g.stroke();
    }
    g.font = `600 ${11 * dpr}px Inter, Segoe UI, sans-serif`; g.textBaseline = 'middle';
    const rows = [[isNew ? 'After' : 'Before', isNew ? `for your ${FX_TOY[fx.to]}` : `made for a ${FX_TOY[fx.from]}`, acc, true],
                  [isNew ? 'Before' : 'After', (isNew ? `made for a ${FX_TOY[fx.from]}` : `for your ${FX_TOY[fx.to]}`) + (peek ? '' : ' · point here to see it'), '#fff', false]];
    let y = 12 * dpr;
    for (const [a, b, c, fill] of rows) {
        const aw = g.measureText(a).width, bw = g.measureText(' · ' + b).width;
        g.fillStyle = 'rgba(5,4,7,.8)'; g.fillRect(5 * dpr, y - 8 * dpr, aw + bw + 30 * dpr, 16 * dpr);
        g.fillStyle = fill ? c : peek ? '#fff' : 'rgba(255,255,255,.45)'; fill ? g.fillRect(10 * dpr, y - 3 * dpr, 11 * dpr, 6 * dpr) : g.fillRect(10 * dpr, y - .75 * dpr, 11 * dpr, 1.5 * dpr);
        g.fillStyle = '#fff'; g.fillText(a, 26 * dpr, y); g.fillStyle = 'rgba(255,255,255,.62)'; g.fillText(' · ' + b, 26 * dpr + aw, y);
        y += 18 * dpr;
    }
    g.restore();
}
/** to the next spot this fix changes, a moment before it */
function fxJump(f) {
    const v = video(), t = v.currentTime * 1000 + 1200, at = f.at.find(x => x > t) ?? f.at[0];
    if (at != null) v.currentTime = Math.max(0, at / 1000 - 1);
}
// ---------------------------------------------------------------- saving
async function fxSave(copy = false) {
    const c = cur; if (!c || !fx.out || fx.busy || !fxHere()) return;
    fx.busy = true; fxRender();
    try {
        const card = { from: fx.src.path, kind: fx.from, to: fx.to, set: fx.set, thrust: fx.thrust, feel: { ...fx.feel }, style: styleNow()?.id || '', ver: version, made: Math.round(Date.now() / 1000) };
        const [path, beside] = await invoke('fix_save', { key: c.info.key, videoPath: c.info.video_path, to: fx.to, card, points: fx.out.points, copy: copy === true });
        if (typeof exLoad === 'function') exLoad().then(() => { if (typeof gpFoot === 'function') gpFoot(); });   // (1.68.0: a draft now)
        const look = lookOf(c);   // (1.169.0: the look it was fitted with goes into its file)
        fx.card = card; fx.saved = true; fx.fresh = false; if (fx.src) fx.src.fixed = path;
        lookSet(look, { c, path, wait: 0 }); c.looks.delete('fix'); await lookFlush();
        const here = wantedKind() === fx.to;
        if (cur === c && here) { c.realPath = path; fx.was = { c, choice: '' }; await chooseScript('', { force: true, quiet: true }); fxPlay(); }
        toast(copy === true ? 'Saved. The one before is kept as a copy under Save in Fix.' : `Saved. Vibrators play this version from now on${beside ? ', in other players too' : ''}.`, 6000);
        loadLibrary().catch(() => {}); if (typeof sclCopies === 'function') sclCopies(true);
    } catch (e) { toast(String(e?.message || e), 6000); }
    fx.busy = false; fxRender();
}
/** the funscript as it was: the version steamyfix made goes away */
async function fxOrig() {
    const c = cur; if (!c || fx.busy || !fxHere()) return;
    const v = await askPop({ title: 'Play the original again?', body: '<p>The version Fix made is deleted for good. You can make it again here any time.</p>', btns: [['', 'Keep it'], ['go', 'Play the original', true]] });
    if (v !== 'go' || cur !== c) return;
    fx.busy = true;
    try {
        await invoke('fix_drop', { path: fx.src.fixed || c.realPath }); fx.src.fixed = null;
        c.realPath = fx.src.path; fx.card = null; fx.saved = false; fx.was = { c, choice: '' };
        await chooseScript('', { force: true, quiet: true }); fxPlay();
        toast('The funscript plays as it was made again'); loadLibrary().catch(() => {});
    } catch (e) { toast(String(e?.message || e), 6000); }
    fx.busy = false; fxRender();
}

// ---------------------------------------------------------------- before and after, moving with the video
function fxFrame() {
    if (!fixOn()) { fxRaf = 0; return; }
    fxRaf = requestAnimationFrame(fxFrame);
    // 1.66.6 (the user: "when i click it, it switches to fix which it should not do since it is a normal handmade funscript"): another
    // video opens as itself – its funscript plays; Fix only when you pick it (its row, the tab's Fix, the menu's "Fix its funscript")
    if (cur && fx.key !== cur.info.key && !fx.busyLoad) { setGenFix(false); return; }
    const cv = $('#fx-cv'); if (!cv?.clientWidth || !fx.out || fx.key !== cur?.info.key) return;
    const dpr = devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'), now = video().currentTime * 1000, a = now - FX_W * .3, X = t => (t - a) / FX_W * W, half = H / 2;
    g.clearRect(0, 0, W, H);
    const spots = fx.out.fixes.find(f => f.id === fx.look && f.id !== 'kind'); 
    if (spots?.on) { g.fillStyle = 'rgba(255,181,71,.16)'; for (const t of spots.at) if (t > a - 200 && t < a + FX_W + 200) g.fillRect(X(t) - 5 * dpr, 0, 10 * dpr, H); }
    const line = (p, y0, kind, on) => {
        const h = half - 28 * dpr, Y = v => y0 + h - v / 100 * h, col = kind === 'vibrate' ? '255,61,242' : '57,243,255';
        let i = 0, j = p.length; while (i < j) { const m = i + j >> 1; p[m][0] < a ? i = m + 1 : j = m; }
        i = Math.max(0, i - 1);
        g.beginPath(); let first = null, last = null;
        for (; i < p.length; i++) { const x = X(p[i][0]); if (first == null) { first = x; g.moveTo(x, Y(p[i][1])); } else g.lineTo(x, Y(p[i][1])); last = x; if (p[i][0] > a + FX_W) break; }
        if (first == null) return;
        g.globalAlpha = on ? 1 : .55; g.strokeStyle = `rgb(${col})`; g.lineWidth = 2 * dpr; g.lineJoin = 'round'; g.stroke();
        if (kind === 'vibrate') { g.lineTo(last, y0 + h); g.lineTo(first, y0 + h); g.closePath(); const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, `rgba(${col},.5)`); gr.addColorStop(1, `rgba(${col},.05)`); g.fillStyle = gr; g.fill(); }
        g.globalAlpha = 1;
    };
    line(fx.src.points, 22 * dpr, fx.from, fx.play === 'old'); line(fx.out.points, half + 22 * dpr, fx.to, fx.play === 'new');
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, Math.round(half), W, 1);
    g.fillStyle = '#fff'; g.fillRect(Math.round(X(now)), 0, Math.max(1, Math.round(1.5 * dpr)), H);
}
function bindFix() {
    const gf = $('#gen-fix');
    if (gf) { for (const sel of ['.fx-top', '.fx-h', '#fx-list', '.fx-bar', '.fx-foot', '#fx-why']) { const el = $(sel); if (el) gf.append(el); } }
    $('#fx-golib').onclick = () => show('lib');
    let thT = 0;
    $('#fx-thrust').oninput = e => { fx.thrust = e.target.value / 100; fx.saved = false; fxRender(); clearTimeout(thT); thT = setTimeout(fxRun, 150); };
    bindFixFeel();
    const myFlip = () => { fxMineKeep(!fxMine()); if (fxMine() && S.auto_style_default?.fix) { delete S.auto_style_default.fix; save(); } fxRender(); toast(fxMine() ? 'Every funscript starts like this now.' : 'Each funscript starts as Fix suggests again.'); };
    $('#fx-mine').onclick = e => { e.preventDefault(); myFlip(); };
    $('#fx-mine').onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); myFlip(); } };
    $$('#fx-play [data-v]').forEach(b => b.onclick = () => { fx.play = b.dataset.v; fxPlay(); fxRender(); });
    $('#fx-copies').addEventListener('click', e => { const k = e.target.closest('.scl-copy'); if (k) sclFixCopyGo(k, !!e.target.closest('.scl-cdel')); });
    $('#fx-copies').addEventListener('keydown', e => { const k = e.target.closest('.scl-copy'); if (k && e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sclFixCopyGo(k, false); } });
    $('#fx-save').onclick = () => fxSave(false); $('#fx-copy').onclick = () => fxSave(true); $('#fx-orig').onclick = fxOrig;
    $('#fx-other').onclick = () => fxLoad(fx.src.others[0]);
    $('#fx-cv').onclick = e => { const r = e.currentTarget.getBoundingClientRect(), v = video(); v.currentTime = clamp(v.currentTime + ((e.clientX - r.left) / r.width - .3) * FX_W / 1000, 0, v.duration || 0); };
}
