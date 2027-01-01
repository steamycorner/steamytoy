// ================================================================== 05 steamyedit (0.19.0, experimental)
// The classic editor: the video (with the steamyhelper) and the tools on top, a wide timeline below – the song's
// parts, the beat as a grid, the script with its points, a mini map of the whole video. The toy plays the edited
// script while you work. Saving: over the video's own funscript (a copy of the old one goes to
// %APPDATA%\steamytoy\edit-backups first) or "Save as…" a new file; a steamyscript is never saved over.
'use strict';

const ed = {
    key: null,          // the video it works on (cur.info.key)
    src: '',            // 'fun' | 'steamy' | 'empty'
    pts: [],            // [[ms, 0..100], …] sorted
    sel: new Set(),     // the picked points (the arrays themselves)
    undo: [], redo: [],
    dirty: false,
    t0: 0, span: 10000, // the view: start (ms) and width (ms)
    snap: 1,            // 1 = beat, 2 = half, 4 = quarter, 0 = off
    beats: null,        // beat times (ms) from the song – null = none (yet)
    sections: [],       // [[kind, start s, end s]]
    clip: null,         // copied points, times from 0
    drag: null,         // what the mouse does right now
    loop: null,         // [a, b] ms – the selection plays in a loop
    hover: null,
    saveTo: null,       // the file picked with "Save as…" – Save / Ctrl+S write there again without asking
    part: null,         // [label, a ms, b ms] – the part to fill with a pattern
    pat: 'every',
    rec: null,          // recording live: { take: [[ms, pos]], pos, t0, rate } – the mouse (or 0–9) plays, the toy follows
    // 0.29.0 – the OFS way of working (user: "Start building the edit … many of the things in OFS are looking and
    // working outdated. Like … why do i have to update the thing when i already clicked on displaying the waveform")
    fps: 30,            // the video's frame rate – ←/→ step one frame (1.3.15: read from the file; else measured while it plays)
    fpsFile: false,     // (1.3.15) the frame rate came from the file – playing doesn't change it
    wave: null,         // { low, full }: the sound every 20 ms, 0 … 255 – drawn behind the script, no extra step
    showWave: localStorage.getItem('st-ed-wave') !== '0',
    mode: 'normal',     // 'alt': every key press alternates bottom and top (OFS' Alternating mode)
    altLo: 10, altHi: 90,
    clipAt: 0,          // where the copied points were (Ctrl+Shift+V pastes them there again)
    // 1.28.0 (Road No27, you picked A): a second script of this video over the one being edited, thinner, and a strip for where they differ
    cmp: null,          // { path, label, pts, stats, spots }
    cmpList: [],        // [[slot, path]] – what can be laid over it
    // 1.28.0 (Road No132, you picked A): Clean this part – the old line stays as a ghost until Keep it or Undo
    ghost: null,        // { pts: [[ms, v]], note }
};
const ED_MIN_SPAN = 1500, ED_MAX_SPAN = 120000;
const ED_PART_COL = { drop: stCol('--c-part-drop', '#ff3df2'), 'build-up': stCol('--c-part-build', '#b35cff'), groove: stCol('--c-part-groove', '#7b2cff'), pump: stCol('--c-part-groove', '#7b2cff'), break: stCol('--c-ed-break', '#555555'), calm: stCol('--c-ed-calm', '#444444') };
let edStageHome = null, edRaf = 0, edPreviewT = 0;

// ---------------------------------------------------------------- entering and leaving the tab
function edEnter() {
    // (1.4.6, user: "remove the warning popup in edit") – no pop-up any more; the line above the editor still says it's experimental
    edPlaceStage(true);
    $('#ed-none').classList.toggle('hidden', !!cur);
    if (cur && ed.key !== cur.info?.key) edLoad(edDefaultSrc());
    edRender();
    edWatchFps(); enEnter();   // (1.166.0, edcards.js)
    if (!edRaf) edRaf = requestAnimationFrame(edFrame);
}
/** The video's frame rate, from the frames the player shows (the median gap) – ←/→ step exactly one frame. */
let edFpsCb = 0;
function edWatchFps() {
    const v = video(); if (!v.requestVideoFrameCallback || edFpsCb) return;
    let last = null; const gaps = [];
    const cb = (now, m) => {
        edFpsCb = 0;
        if (!$('#v-edit').classList.contains('on')) return;
        if (last != null && !v.paused) {
            const dt = m.mediaTime - last;
            if (dt > .004 && dt < .1) { gaps.push(dt); if (gaps.length > 40) gaps.shift(); }
            if (gaps.length >= 8 && !ed.fpsFile) { const s = [...gaps].sort((a, b) => a - b); ed.fps = clamp(Math.round(1 / s[s.length >> 1]), 10, 120); }
        }
        last = m.mediaTime;
        edFpsCb = v.requestVideoFrameCallback(cb);
    };
    edFpsCb = v.requestVideoFrameCallback(cb);
}
function edLeave() {
    edRecEnd();   // (F54)
    enLeave();   // (1.166.0)
    edPlaceStage(false);
    ed.loop = null;
}
/** The video (and the steamyhelper button) move into the editor while it's open – and back afterwards. */
function edPlaceStage(into) {
    const stage = $('#stage');
    if (!stage) return;
    if (!edStageHome) edStageHome = { parent: stage.parentNode, next: stage.nextSibling };
    const v = video(), playing = !v.paused;
    if (into && cur) {
        if (stage.parentNode !== $('#ed-video')) { $('#ed-video').appendChild(stage); }
    } else if (stage.parentNode !== edStageHome.parent) {
        edStageHome.parent.insertBefore(stage, edStageHome.next);
    }
    htPlace();
    if (playing && v.paused) v.play().catch(() => {});   // moving a video pauses it – it goes on
    if (tmOn && !tmRaf && cur) tmRaf = requestAnimationFrame(tmDraw);
}
function edIntro() {
    const box = $('#ed-intro'), ok = $('#ed-intro-ok'), go = $('#ed-intro-go');
    ok.classList.remove('s-on'); go.disabled = true;
    box.classList.add('on');
    ok.onclick = e => { e.preventDefault(); ok.classList.toggle('s-on'); go.disabled = !ok.classList.contains('s-on'); };
    go.onclick = () => { localStorage.setItem('st-ed-intro', '1'); box.classList.remove('on'); };
    renderEditDir();
    $('#ed-intro-back').onclick = () => { box.classList.remove('on'); show('fun'); };
}

// ---------------------------------------------------------------- what it starts from
const edHasFun = () => !!(cur && (cur.realPath || (cur.script && !cur.auto)));
const edHasSteamy = () => !!(cur && (cur.auto || (cur.autoVersions || []).length));
// (1.66.11, the user: "why is edit not showing me the newly made beat script and still the funscript?") it starts from what
// steamygen plays: a steamyscript (beat, pro, joi) when one plays, else the funscript
function edDefaultSrc() {
    if (cur?.auto && ['classic', 'pro', 'joi'].includes(cur.playing) && edHasSteamy()) return 'steamy';
    return edHasFun() ? 'fun' : edHasSteamy() ? 'steamy' : 'empty';
}
/** The path Save writes to: the video's own funscript (never a steamyscript). */
const edCanSave = () => !!ed.saveTo || (ed.src === 'fun' && !!edFunPath()) || (ed.src === 'steamy' && !!cur?.auto && !!cur?.autoPath);
const edFunPath = () => cur?.realPath || (cur?.script && !cur.auto ? cur.script.path : null);
let edLoadN = 0;
async function edLoad(src, way = '') {
    if (!cur) return;
    // (bug hunt F60) the newest load wins: two started at once (the crash recovery does that) or another clip opened meanwhile
    // could put one video's points under another
    const c = cur, n = ++edLoadN;
    ed.key = cur.info.key; ed.src = src; ed.sel.clear(); ed.undo = []; ed.redo = []; ed.reAs = false; ed.ssLoaded = null; if (typeof edSsShape !== 'undefined') { edSsShape = ''; ed.ss = null; } ed.dirty = false; ed.loop = null; ed.saveTo = null; ed.savedTo = null; ed.ap = null;
    // the right script has to be the one playing – and read from its file again (1.4.13, user: "in edit, if i click on empty
    // and back the steamyscript is not comming back": Empty had emptied the points in memory, and those were taken back)
    try {
        if (src === 'fun' && cur.realPath) await chooseScript('', { force: true, quiet: true });
        if (src === 'steamy' && edHasSteamy()) await chooseScript(way || (cur.auto && ['classic', 'pro', 'joi'].includes(cur.playing) ? cur.playing : 'steamy'), { force: true, quiet: true });
    } catch (_) {}
    if (n !== edLoadN || cur !== c) return;   // (F60)
    // (bug hunt F62) the funscript couldn't be read and another script still plays: its points are not the funscript's. Before,
    // they were shown as the funscript and Save wrote them over it
    if (src === 'fun' && cur.realPath && String(cur.script?.path || '').toLowerCase() !== String(cur.realPath).toLowerCase()) { src = ed.src = 'empty'; toast('The funscript could not be read, so edit starts empty. Nothing was changed.', 6000); }
    // (bug hunt F59) the steamyscript card is read now, from the script that was just chosen: before, it was read from the one
    // that played before, so it showed on a funscript (and "every hit's shape" then replaced the funscript's line) or was missing
    if (typeof edSsLoad === 'function') edSsLoad();
    ed.pts = src === 'empty' ? [] : (cur.script?.points || []).map(p => [p[0], p[1]]);
    const dur = (video().duration || 0) * 1000 || (ed.pts.length ? ed.pts[ed.pts.length - 1][0] : 60000);
    ed.t0 = Math.max(0, video().currentTime * 1000 - 3000); ed.span = Math.min(10000, Math.max(ED_MIN_SPAN, dur));
    if (src === 'empty') edPreview();
    ed.fps = 30; ed.fpsFile = false; ed.wave = null;
    // (1.3.15, user: "Yes, fix them" – a 23.98 fps video was stepped in 1/30 s) the real frame rate from the file
    { const c = cur; invoke('video_fps', { path: c.info.video_path }).then(f => { if (f && cur === c) { ed.fps = f; ed.fpsFile = true; } }).catch(() => {}); }
    edLoadGrid(true);   // (0.29.0: the sound is read right away – the waveform and the beat grid just appear)
    ed.ghost = null; ed.prop = null; ed.ckOpen = ''; edCmpLoad();
    edRender(); enLoaded();   // (1.166.0)
}
// 1.28.2 (Road No134, user's list 29: "combine the make steamyscript sidebar in edit with the new queue stuff"; picked A in the mockup):
// "Start from" shows the queue's three boxes. A version this video has opens here; a missing one goes into the queue (only that one)
// and opens here when it's done.
let edWait = null;   // { key, slot }: made in the queue, opens when it's there
/** the version that's open here: "stroke+pro" … ('' = the funscript or empty) */
const edSlotNow = () => ed.src === 'steamy' && cur?.auto && cur.autoKind ? mkSlot(cur.autoKind === 'any' ? genKind() : cur.autoKind, ['pro', 'joi'].includes(cur.playing) ? cur.playing : 'classic') : '';
const edHasSlot = s => (cur?.autoVersions || []).some(v => v === s || (v.split('+')[0] === 'any' && mkWay(v) === mkWay(s)));
async function edLoadSlot(slot) {
    if (!cur) return;
    if (!(await edConfirmLeave())) return;
    await setPickKind(mkKind(slot));
    await edLoad('steamy', mkWay(slot));
}
async function edMakeSlot(slot) {
    if (!cur) return;
    if (slot !== MK_BEAT) return;   // (1.109.0: the only one steamytoy makes)
    const name = edCmpName(slot), q = lqQ.find(x => x.key === cur.info.key && x.only?.includes(slot) && (x.state === 'waiting' || x.state === 'running'));
    if (q) { toast(`${name} is in the queue already – it opens here when it's done`); return; }
    if (!(await lqAdd({ ...cur.info }, true, null, [slot]))) { toast('This video is in the queue already'); return; }
    edWait = { key: cur.info.key, slot };
    toast(`${name} goes into the queue – it opens here when it's done`, 5000);
    edRender(); lqStart();
}
/** the queue finished one of steamyedit's: open it, if this video is still the one here */
async function edMadeIt(q) {
    if (!cur || q.key !== cur.info.key) return;
    try { const r = await invoke('queue_resolve', { path: q.path }); if (cur?.info?.key === q.key && r.slots) cur.autoVersions = r.slots; } catch (_) {}
    const w = edWait; if (w?.key === q.key && q.made.includes(w.slot)) { edWait = null; if ($('#v-edit').classList.contains('on') && !ed.dirty) { await edLoadSlot(w.slot); toast(`${edCmpName(w.slot)} is done and open`); return; } }
    edRender();
}
function edMkRender() {
    const el = $('#ed-mk'); if (!el) return;
    if (!cur) { if (el._h !== '') el.innerHTML = el._h = ''; return; }
    const now = edSlotNow();
    // (1.109.0) the scripts this video has, and a Beat when there's none yet
    const have = (cur.autoVersions || []).map(v => v.startsWith('any') ? mkSlot(genKind(), mkWay(v)) : v).filter((v, i, a) => a.indexOf(v) === i);
    const q = lqQ.find(x => x.key === cur.info.key && x.only?.includes(MK_BEAT) && (x.state === 'waiting' || x.state === 'running'));
    const h = have.map(s => `<button data-mk="${s}" class="${s === now ? 'on' : ''}">${esc(edCmpName(s))}</button>`).join('')
        + (have.includes(MK_BEAT) ? '' : `<button data-mk="${MK_BEAT}"${q ? ' disabled' : ''}>${!q ? 'Make a Beat' : q.state === 'running' ? `Beat: ${Math.round(q.pct || 0)} %` : 'Beat: in the queue'}</button>`);
    if (el._h !== h) el.innerHTML = el._h = h;
}
/** The beat grid and the song's parts from the video's sound (read once – then it's kept like for a steamyscript). */
async function edLoadGrid(read) {
    const c = cur; if (!c) return;
    ed.beats = null; ed.sections = [];
    $('#ed-grid-note').textContent = read ? 'Reading the sound…' : '';
    $('#ed-findbeats').classList.add('hidden');
    const params = { ...(c.auto || AUTO_DEFAULTS), shape: 'rhythm', toy: c.auto?.toy || toyKind() || 'vibrate' };
    // (TODO 180) a steamyscript that carries its beat: the grid comes from the file, at once and the same everywhere
    const fp = (ed.src === 'steamy' ? c.autoPath : '') || c.script?.path || '';
    const fb = /\.steamyscript$/i.test(fp) ? await invoke('script_steamy', { path: fp }).then(s => s?.beat).catch(() => null) : null;
    const fileBeat = () => {
        if (!fb?.beats?.length || cur !== c) return false;
        ed.beats = fb.beats.filter(Number.isFinite).sort((x, y) => x - y).filter((t, i, a) => i === 0 || t - a[i - 1] > 50);
        ed.downs = fb.downs || []; if (!ed.snap) ed.snap = 1;
        const mine = ed.src === 'steamy' && Array.isArray(c.auto?.beat_mine) ? c.auto.beat_mine[0] : 0;   // (1.137.0: gen's "The beat")
        $('#ed-grid-note').textContent = mine ? `${Math.round(mine)} BPM · set by you` : `${Math.round(fb.bpm || 0) ? `about ${Math.round(fb.bpm)} BPM · ` : ''}beat from the file`;
        return true;
    };
    ed.downs = [];
    if (fileBeat()) edRender();
    try {
        let r;
        try { r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params }); }
        catch (e) {
            if (String(e) !== 'need-audio') throw e;
            if (!read) { if (fileBeat()) { edRender(); return; } $('#ed-findbeats').classList.remove('hidden'); $('#ed-grid-note').textContent = 'no beat grid yet'; return; }
            const env = await decodeEnvelope(c.info.video_path, p => { if (cur === c) $('#ed-grid-note').textContent = `Reading the sound… ${Math.round(p * 100)} %`; });
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            r = await invoke('edit_grid', { key: c.info.key, videoPath: c.info.video_path, params });
        }
        if (cur !== c) return;
        ed.wave = r?.wave_full?.length ? { low: r.wave_low || [], full: r.wave_full } : null;
        if (fileBeat()) { ed.sections = r?.sections || []; }
        else if (r && r.beats?.length) {
            // sorted and strictly rising – a beat list out of order made snapping pick a line far away
            const b = r.beats.filter(Number.isFinite).sort((x, y) => x - y).filter((t, i, a) => i === 0 || t - a[i - 1] > 50);
            ed.beats = b; ed.sections = r.sections || [];
            // (1.4.3) a funscript with chapters (OFS writes them): the scripter's parts instead of the ones heard in the song
            if (!c.autoMap && c.script?.chapters?.length) ed.sections = c.script.chapters.map(([n, a, e]) => [String(n || 'part').trim().toLowerCase() || 'part', a, e]);
            const bpm = ed.beats.length > 2 ? Math.round(60000 / ((ed.beats[ed.beats.length - 1] - ed.beats[0]) / (ed.beats.length - 1))) : 0;
            $('#ed-grid-note').textContent = bpm ? `about ${bpm} BPM · grid from the song` : 'grid from the song';
        } else { $('#ed-grid-note').textContent = 'no steady beat – snapping is off'; ed.snap = 0; }
    } catch (e) { if (!fileBeat()) $('#ed-grid-note').textContent = String(e?.message || e) === 'no-audio' ? 'no sound in this video' : 'no beat grid'; }
    edRender();
}

// ---------------------------------------------------------------- changes (with undo) and the toy playing along
function edChange(fn, keepGhost = false) {
    if (!keepGhost) ed.ghost = null;
    ed.prop = null;
    ed.undo.push(JSON.stringify(ed.pts)); if (ed.undo.length > 200) ed.undo.shift();
    ed.redo = [];
    fn();
    ed.pts.sort((a, b) => a[0] - b[0]);
    for (let i = ed.pts.length - 1; i > 0; i--) if (Math.abs(ed.pts[i][0] - ed.pts[i - 1][0]) < 1) { ed.sel.delete(ed.pts[i - 1]); ed.pts.splice(i - 1, 1); }
    ed.dirty = true;
    edPreview(); edRender();
}
function edUndo(back = true) {
    const from = back ? ed.undo : ed.redo, to = back ? ed.redo : ed.undo;
    if (!from.length) return;
    to.push(JSON.stringify(ed.pts));
    ed.pts = JSON.parse(from.pop()); ed.sel.clear(); ed.dirty = true; ed.ghost = null; ed.prop = null;
    edPreview(); edRender();
}
/** The toy plays the edited script (and steamybeat shows it) – a moment after the last change. */
function edPreview() {
    clearTimeout(edPreviewT);
    const key = cur?.info?.key;   // (bug hunt F12) the clip these points belong to: 150 ms later another one may be open
    edPreviewT = setTimeout(() => {
        if (cur?.info?.key !== key) return;
        const acts = ed.pts.length >= 2 ? ed.pts : [[0, 0], [1, 0]];
        if (cur?.script) { cur.script.points = ed.pts.map(p => [p[0], p[1]]); beatCache = { pts: null, hits: [] }; }
        invoke('edit_preview', { actions: acts, key: cur?.info?.key, vib: ed.src === 'empty' ? edForVib() : null }).catch(() => {});
    }, 150);
}

// ---------------------------------------------------------------- the grid and snapping
function edGridLines(from, to) {
    const out = [];
    if (ed.beats?.length) {
        const sub = Math.max(1, ed.snap || 1);
        let i = Math.max(0, edBeatIndex(from) - 1);
        for (; i < ed.beats.length - 1 && ed.beats[i] <= to; i++) {
            const a = ed.beats[i], b = ed.beats[i + 1];
            for (let k = 0; k < sub; k++) { const t = a + (b - a) * k / sub; if (t >= from && t <= to) out.push([t, k === 0 ? ((ed.downs?.length ? ed.downs.includes(Math.round(a)) : i % 4 === 0) ? 2 : 1) : 0]); }
        }
    }
    return out;
}
function edBeatIndex(t) { let lo = 0, hi = ed.beats.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ed.beats[m] < t) lo = m + 1; else hi = m; } return lo; }
function edSnapT(t) {
    if (!ed.snap || !ed.beats?.length) return Math.round(t);
    const i = Math.min(ed.beats.length - 2, Math.max(0, edBeatIndex(t) - 1));
    let best = t, d = Infinity;
    for (let j = Math.max(0, i - 1); j <= Math.min(ed.beats.length - 2, i + 1); j++) {
        const a = ed.beats[j], b = ed.beats[j + 1];
        if (b - a > 2000) continue;                 // a gap in the beat (a part without one): no lines in it
        for (let k = 0; k <= ed.snap; k++) { const x = a + (b - a) * k / ed.snap; if (Math.abs(x - t) < d) { d = Math.abs(x - t); best = x; } }
    }
    // only a line close by – never a jump (half a beat at most, and never more than 400 ms)
    return Math.round(d <= 400 ? best : t);
}
function edStepBeat(dir) {
    const v = video(), t = v.currentTime * 1000;
    if (ed.beats?.length) {
        const lines = edGridLines(t - 5000, t + 5000).map(l => l[0]);
        const next = dir > 0 ? lines.find(x => x > t + 5) : [...lines].reverse().find(x => x < t - 5);
        if (next != null) { v.currentTime = next / 1000; return; }
    }
    v.currentTime = Math.max(0, (t + dir * 100) / 1000);
}

// ---------------------------------------------------------------- tools
const edSelSorted = () => ed.pts.filter(p => ed.sel.has(p));
function edTool(name) {
    if (name === 'delete' && enDelete()) return;   // (1.166.0: the new edit deletes whole hits)
    const sel = edSelSorted(), v = video();
    const needSel = ['clean', 'copy', 'repeat', 'mirror', 'softer', 'stronger', 'snap', 'smooth', 'simplify', 'delete', 'fillsel', 'autosel', 'loud', 'half', 'double', 'even', 'pattern'];
    if (needSel.includes(name) && !sel.length) { toast('Pick some points first – click them, or Shift + drag across the timeline'); return; }
    if (name === 'fillsel' || name === 'autosel') { edPickPart('picked', sel[0][0], sel[sel.length - 1][0] + 1); edPartTab(name === 'autosel' ? 'auto' : 'pat'); return; }
    if (name === 'copy') { const t = sel[0][0]; ed.clip = sel.map(p => [p[0] - t, p[1]]); ed.clipAt = t; toast(`${sel.length} points copied`); return; }
    if (name === 'loud') { edLoudness(sel); return; }
    if (name === 'clean') { edClean(sel); return; }
    if (name === 'half' || name === 'double') { edTempo(sel, name); return; }
    if (name === 'even') { edEven(sel); return; }
    if (name === 'pattern') { edToPattern(sel); return; }
    if (name === 'paste') {
        if (!ed.clip?.length) { toast('Copy something first'); return; }
        const at = ed.pasteExact ? ed.clipAt : edSnapT(v.currentTime * 1000), end = at + ed.clip[ed.clip.length - 1][0];
        edChange(() => {
            ed.pts = ed.pts.filter(p => p[0] < at - 1 || p[0] > end + 1);
            ed.sel.clear();
            for (const [dt, p] of ed.clip) { const q = [Math.round(at + dt), p]; ed.pts.push(q); ed.sel.add(q); }
        });
        return;
    }
    if (name === 'repeat') {
        const a = sel[0][0], b = sel[sel.length - 1][0];
        // one beat after the last point (or the same gap the selection has) – so the pattern goes on in step
        const len = (b - a) + (ed.beats?.length ? edBeatLen(b) : Math.max(100, (b - a) / Math.max(1, sel.length - 1)));
        edChange(() => {
            ed.pts = ed.pts.filter(p => p[0] <= b || p[0] > b + len + 1);
            const add = sel.map(p => [Math.round(p[0] + len), p[1]]);
            ed.pts.push(...add); ed.sel = new Set(add);
        });
        return;
    }
    edChange(() => {
        if (name === 'mirror') sel.forEach(p => p[1] = 100 - p[1]);
        if (name === 'softer' || name === 'stronger') { const f = name === 'softer' ? .85 : 1.15; sel.forEach(p => p[1] = Math.round(clamp(50 + (p[1] - 50) * f, 0, 100))); }
        if (name === 'snap') sel.forEach(p => p[0] = edSnapT(p[0]));
        if (name === 'smooth') { const v0 = sel.map(p => p[1]); for (let i = 1; i < sel.length - 1; i++) sel[i][1] = Math.round((v0[i - 1] + 2 * v0[i] + v0[i + 1]) / 4); }
        if (name === 'simplify') { const keep = new Set(edSimplify(sel)); ed.pts = ed.pts.filter(p => !ed.sel.has(p) || keep.has(p)); ed.sel = new Set([...ed.sel].filter(p => keep.has(p))); }
        if (name === 'delete') { ed.pts = ed.pts.filter(p => !ed.sel.has(p)); ed.sel.clear(); }
    });
}
/** 1.8.0 (Road No50, No51): where the line really turns (it goes back at least 6 %): [index, is it a top?] */
function edTurns(pts) {
    const out = []; let dir = 0, ext = 0, lo = 0, hi = 0;
    for (let i = 1; i < pts.length; i++) {
        const v = pts[i][1];
        if (!dir) {
            if (v > pts[hi][1]) hi = i; if (v < pts[lo][1]) lo = i;
            if (v - pts[lo][1] >= 6) { out.push([lo, false]); dir = 1; ext = i; } else if (pts[hi][1] - v >= 6) { out.push([hi, true]); dir = -1; ext = i; }
        } else if (dir > 0) { if (v >= pts[ext][1]) ext = i; else if (pts[ext][1] - v >= 6) { out.push([ext, true]); dir = -1; ext = i; } }
        else { if (v <= pts[ext][1]) ext = i; else if (v - pts[ext][1] >= 6) { out.push([ext, false]); dir = 1; ext = i; } }
    }
    if (dir) out.push([ext, dir > 0]);
    return out;
}
/** A script for vibrators hits at the top, one for strokers at the bottom. */
/** (1.168.0) a script that starts empty is for the toy you picked on edit's card, else for the one you use */
const edNewKind = () => (typeof EN !== 'undefined' && EN.built ? EN.kind : wantedKind()) === 'stroke' ? 'stroke' : 'vibrate';
const edForVib = () => ed.src === 'empty' ? edNewKind() === 'vibrate' : cur?.auto ? cur.auto.toy === 'vibrate' : !!cur?.script?.vib;
/** (bug hunt F70) the kind a tool writes: the script's own (a steamyscript says it, a funscript shows it), the connected toy only for
 *  a script that is still empty. Before, some tools asked the toy and wrote stroker moves into a vibrator script, or the other way */
const edWrites = () => ed.src === 'empty' ? edNewKind() : cur?.auto?.toy === 'stroke' || cur?.auto?.toy === 'vibrate' ? cur.auto.toy : ed.pts?.length > 1 ? (edForVib() ? 'vibrate' : 'stroke') : toyKind() === 'stroke' ? 'stroke' : 'vibrate';
/** Half tempo: one stroke takes the time of two. Double: every stroke twice in the same time. From hit to hit, so the hits stay on the beat. */
function edTempo(sel, how) {
    const turns = edTurns(sel), hits = turns.filter(t => t[1] === edForVib()).map(t => t[0]);
    const n = how === 'half' ? 2 : 1;
    if (hits.length < n + 1) { toast(how === 'half' ? 'Pick at least two whole strokes' : 'Pick at least one whole stroke'); return; }
    const out = []; let few = 0, k = 0;
    const part = (a, b, at, f) => { for (let i = a; i < b; i++) out.push([Math.round(at + (sel[i][0] - sel[a][0]) * f), sel[i][1]]); };
    while (k + n < hits.length) {
        const a = hits[k], b = hits[k + 1], c = hits[k + n], t0 = sel[a][0], len = sel[b][0] - t0;
        if (how === 'half') part(a, b, t0, (sel[c][0] - t0) / len);
        else if (len < 160) { part(a, b, t0, 1); few++; }   // (a stroke in under 80 ms is nothing a toy can play)
        else { part(a, b, t0, .5); part(a, b, t0 + len / 2, .5); }
        k += n;
    }
    const first = hits[0], last = hits[k];
    edChange(() => {
        const add = [...sel.slice(0, first), ...out, ...sel.slice(last)];
        ed.pts = ed.pts.filter(q => !ed.sel.has(q)).concat(add); ed.sel = new Set(add);
    });
    toast(`${how === 'half' ? 'Half' : 'Double'} tempo${few ? `, ${few} stroke${few > 1 ? 's' : ''} too short to double` : ''}${how === 'half' && k + 1 < hits.length ? ', the last stroke was left over and stays' : ''}. Ctrl+Z puts it back.`, 5000);
}
/** The tops get one height (their middle one), and in a script for strokers the bottoms too; what lies between moves along. */
function edEven(sel) {
    const turns = edTurns(sel), mid = top => { const v = turns.filter(t => t[1] === top).map(t => sel[t[0]][1]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
    if (turns.length < 4) { toast('Pick at least two whole strokes'); return; }
    const hi = mid(true), lo = edForVib() ? null : mid(false);
    const to = turns.map(([i, top]) => [i, sel[i][1], top ? hi : lo ?? sel[i][1]]);
    edChange(() => {
        for (let k = 0; k + 1 < to.length; k++) {
            const [i, a, na] = to[k], [j, b, nb] = to[k + 1], v = sel.slice(i, j + 1).map(q => q[1]);
            for (let m = i; m < j; m++) sel[m][1] = Math.round(clamp(na + (b === a ? 0 : (v[m - i] - a) / (b - a)) * (nb - na), 0, 100));
        }
        const z = to[to.length - 1]; sel[z[0]][1] = Math.round(z[2]);
    });
    toast(lo == null ? `All tops are at ${Math.round(hi)} now` : `All strokes go from ${Math.round(lo)} to ${Math.round(hi)} now`);
}
/** The picked part as a steamyvibe pattern, for the kind of toy that's connected (else what the script is made for). Its end
 *  meets its start, so it goes round without a jump. */
function edToPattern(sel) {
    if (sel.length < 2) { toast('Pick at least two points'); return; }
    const vib = edWrites() === 'vibrate', t0 = sel[0][0], p0 = sel[0][1];   // (F70)
    let pts = sel.map(q => [q[0] - t0, q[1]]);
    const end = pts[pts.length - 1];
    if (Math.abs(end[1] - p0) <= 8) end[1] = p0;
    else {   // the way back takes as long as the part's moves usually do
        const tr = edTurns(sel), gaps = tr.slice(1).map((t, i) => sel[t[0]][0] - sel[tr[i][0]][0]).sort((a, b) => a - b);
        pts.push([end[0] + clamp(gaps[gaps.length >> 1] || 400, 150, 2000), p0]);
    }
    const len = pts[pts.length - 1][0];
    if (len > SED_MAX_MS) { toast(`A pattern can be ${SED_MAX_MS / 1000} seconds long, this part is ${Math.round(len / 1000)}. Pick a shorter one.`, 5000); return; }
    if (len < 300) { toast('That part is too short for a pattern'); return; }
    const list = vib ? S.patterns.filter(isVibePat) : strokePats();
    let i = 1; while (list.some(q => q.name === `Script ${i}`)) i++;
    const np = { name: `Script ${i}`, step_ms: 0, looped: true, steps: [], builtin: false, kind: vib ? 'vibe' : 'stroke', points: [] };
    if (vib) {
        const n = [4, 6, 8, 12, 16, 24, 32].find(k => len / k <= 110) || 48, at = t => { let k = 0; while (k + 2 < pts.length && pts[k + 1][0] <= t) k++; const [a, b] = [pts[k], pts[k + 1]]; return a[1] + (b[1] - a[1]) * clamp((t - a[0]) / Math.max(1, b[0] - a[0]), 0, 1); };
        np.step_ms = Math.round(len / n);
        // a bar is as high as the strongest moment in it (short hits would get lost otherwise)
        np.steps = Array.from({ length: n }, (_, k) => { let m = 0; for (let t = 0; t < 1; t += .1) m = Math.max(m, at((k + t) * len / n)); return Math.round(clamp(m, 0, 100)); });
        if (Math.max(...np.steps) < 5) { toast('That part is almost still, so there’s nothing to play'); return; }
    } else {
        // at least 50 ms from point to point, like in its editor; the real turns stay
        const keep = new Set(edTurns(pts).map(t => pts[t[0]])); keep.add(pts[0]); keep.add(pts[pts.length - 1]);
        const out = []; for (const q of pts) { const l = out[out.length - 1]; if (l && q[0] - l[0] < 50) { if (keep.has(q) && !keep.has(l)) out[out.length - 1] = q; continue; } out.push(q); }
        if (out[out.length - 1][0] !== len) out[out.length - 1] = pts[pts.length - 1];
        np.points = out;
    }
    S.patterns.push(np);
    if (!vibeRunning) S.vibe[vib ? 'pattern' : 'stroke_pattern'] = np.name;   // (it's picked when you go there; what runs goes on)
    save(); renderPatterns(); renderStrokePatterns(); if (!vibeRunning) { if (vib) renderEditor(); else renderStrokeEditor(); }
    toast(`Saved as the pattern “${np.name}” for ${vib ? 'vibrators' : 'strokers'}. It’s on home; + New there opens the page where you can rename it.`, 5000);
}
/** 1.4.3 – depth from loudness (an idea from OFS-SE's "Depth from loudness", our own code): the picked points get deeper
 *  where the music under them is loud and shallower where it's quiet. Loudness = the mean of the sound's envelope around
 *  each point – a 2 s window for a long stretch (it follows the song's parts), the points' own spacing for a short one (it
 *  follows single hits). Scaled between the 5th and 95th percent of the picked points (one crash doesn't flatten the
 *  rest; a quiet recording isn't shallow throughout); the quietest keep 30 % of their depth. A stroker's moves shrink
 *  towards their top, a vibration script's levels towards 0. */
function edLoudness(sel) {
    if (sel.length < 3) { toast('Pick at least three points – the loudness is compared between them'); return; }
    const env = ed.wave?.full; if (!env?.length) { toast('The sound isn\'t read yet – once the waveform shows, try again'); return; }
    const span = sel[sel.length - 1][0] - sel[0][0], win = span > 20000 ? 2000 : clamp(span / sel.length, 50, 1000);
    const lvl = sel.map(p => { const a = Math.max(0, Math.floor((p[0] - win / 2) / 20)), b = Math.min(env.length - 1, Math.ceil((p[0] + win / 2) / 20)); let s = 0, n = 0; for (let i = a; i <= b; i++) { s += env[i]; n++; } return n ? s / n : 0; });
    const srt = [...lvl].sort((x, y) => x - y), q = srt[Math.floor(srt.length * .05)], L = srt[Math.min(srt.length - 1, Math.floor(srt.length * .95))];
    if (L - q < .5) { toast('The music is equally loud under all of them – nothing to follow'); return; }
    const vib = edWrites() !== 'stroke', anchor = vib ? 0 : Math.max(...sel.map(p => p[1]));
    edChange(() => sel.forEach((p, i) => { const f = .3 + .7 * clamp((lvl[i] - q) / (L - q), 0, 1); p[1] = Math.round(clamp(anchor + (p[1] - anchor) * f, 0, 100)); }));
    toast(`${sel.length} points follow the loudness – deeper where it's loud (Ctrl+Z puts them back)`, 5000);
}
/** 1.28.0 (Road No132, you picked A) – Clean this part: keeps the rhythm and the big moves, takes out what doesn't belong.
 *  Tiny wiggles: a back-and-forth much smaller than the part's usual stroke (under 30 % of it, or under 8) goes, the smallest
 *  first. Strokes off the beat: where most hits sit on the beat grid (on the beat or half way), a hit far between the lines
 *  goes with its way back. What's left are the real turns; the old line stays as a ghost until Keep it or Undo. */
function edClean(sel) {
    if (sel.length < 4) { toast('Pick a part with a few strokes first'); return; }
    const vib = edForVib(), a = sel[0][0], b = sel[sel.length - 1][0];
    let turns = edTurns(sel).map(([i, top]) => ({ p: sel[i], top }));
    if (turns.length < 3) { toast('There are no strokes to clean in this part'); return; }
    // tiny wiggles
    const amps = () => turns.slice(1).map((t, i) => Math.abs(t.p[1] - turns[i].p[1]));
    const med = (() => { const s = amps().sort((x, y) => x - y); return s[s.length >> 1] || 0; })(), small = Math.max(8, med * .3);
    let wig = 0;
    for (;;) {
        const am = amps(); let k = -1, m = Infinity;
        for (let i = 1; i < am.length - 1; i++) if (am[i] < small && am[i] < m) { m = am[i]; k = i; }   // (not the first or last way)
        if (k < 0) break;
        turns.splice(k, 2); wig++;   // the turn pair goes, the stroke around it stays
        // two tops (or bottoms) in a row now: the further one stays
        for (let i = turns.length - 1; i > 0; i--) if (turns[i].top === turns[i - 1].top) { const keepI = (turns[i].top ? turns[i].p[1] >= turns[i - 1].p[1] : turns[i].p[1] <= turns[i - 1].p[1]) ? i : i - 1; turns.splice(keepI === i ? i - 1 : i, 1); }
    }
    // strokes off the beat (the lines are on the beat and half way, so a hit is at most a quarter beat from one: .16 is far)
    let off = 0; const offGone = [];
    if (ed.beats?.length > 4) {
        const lines = edGridLines(a - 2000, b + 2000).map(l => l[0]).concat(ed.beats.filter(t => t >= a - 2000 && t <= b + 2000)).sort((x, y) => x - y);
        const half = [];   // the beat and half way between
        for (let i = 0; i < ed.beats.length - 1; i++) { const x = ed.beats[i], y = ed.beats[i + 1]; if (y < a - 2000 || x > b + 2000 || y - x > 2000) continue; half.push(x, (x + y) / 2); }
        const dist = t => { let d = Infinity; for (const x of half.length ? half : lines) d = Math.min(d, Math.abs(x - t)); return d / Math.max(150, edBeatLen(t)); };
        const hits = turns.filter(t => t.top === vib);
        if (hits.length >= 4 && hits.filter(t => dist(t.p[0]) < .08).length >= hits.length * .6) {
            for (let i = turns.length - 2; i > 0; i--) if (turns[i].top === vib && dist(turns[i].p[0]) > .16) { offGone.push(...turns.splice(i, 2).map(t => t.p)); off++; }
        }
    }
    if (!wig && !off) { toast('Nothing to clean here: the strokes are clean and on the beat'); return; }
    const keep = new Set(turns.map(t => t.p)); keep.add(sel[0]); keep.add(sel[sel.length - 1]);
    const kept = turns.filter(t => t.top === vib).length;
    // the wiggles that went, counted as people see them: a small dip near the top, a small bump near the bottom (also the ones too small to be a turn)
    const mid = (Math.max(...sel.map(q => q[1])) + Math.min(...sel.map(q => q[1]))) / 2, gone = new Set(offGone);
    wig = sel.filter((q, i) => i > 0 && i < sel.length - 1 && !keep.has(q) && !gone.has(q) && ((q[1] < sel[i - 1][1] && q[1] < sel[i + 1][1] && q[1] > mid) || (q[1] > sel[i - 1][1] && q[1] > sel[i + 1][1] && q[1] < mid))).length;
    const n = (k, one, more) => `${k} ${k === 1 ? one : more}`;
    // (1.139.0, research 11) proposed first: the dashed line is what you'd get, nothing changes until Keep it
    edPropose(ed.pts.filter(q => !ed.sel.has(q) || keep.has(q)), `clean this part · ${[wig && n(wig, 'tiny wiggle goes', 'tiny wiggles go'), off && n(off, 'stroke off the beat goes', 'strokes off the beat go')].filter(Boolean).join(', ')} · ${n(kept, 'stroke stays', 'strokes stay')}`, q => keep.has(q));
}
/** (1.139.0, research 11, the user's pick 1 "Dashed until you keep it") one look for every suggestion in edit: `next` is drawn as a thin
 *  dashed line over the script, the bar above the line says what it is, Keep it (Enter) makes it so (Ctrl + Z takes it back), Undo (Esc) drops it */
function edPropose(next, what, after = null) { ed.ghost = null; ed.prop = { pts: next, what, after }; edRender(); }
function edPropKeep() {
    const p = ed.prop; if (!p) return;
    edChange(() => { ed.pts = p.pts; ed.sel = new Set(p.after ? p.pts.filter(p.after) : []); });
    edPropFlash();
}
function edPropDrop() { if (!ed.prop) return; ed.prop = null; edRender(); }
function edPropFlash() { const b = $('#ed-cleanbar'); b.classList.remove('hidden'); b.classList.add('kept'); $('#ed-clean-note').innerHTML = '<b>✓ Kept</b> · Ctrl + Z takes it back'; clearTimeout(edPropFlash.t); edPropFlash.t = setTimeout(() => { b.classList.remove('kept'); edCmpRender(); }, 1600); }
/** 1.28.0 (Road No27) – the other scripts of this video, for Compare */
async function edCmpLoad() {
    const c = cur; ed.cmp = null; ed.cmpList = [];
    if (!c) return;
    try { ed.cmpList = await invoke('compare_list', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null }); } catch (_) {}
    if (cur === c) edRender();
}
const edCmpName = slot => { if (slot === 'fun') return 'Funscript'; if (slot === 'fun-vib') return 'Funscript (vibrator)';
    const [k, w] = slot.split('+'); return `${{ pro: 'steamyproscript', joi: 'steamyjoiscript' }[w] || 'steamybeatscript'}${k === 'vibrate' ? ' vibe' : k === 'stroke' ? ' stroke' : ''}`; };
async function edCmpPick(path) {
    const c = cur; if (!c) return;
    if (!path) { ed.cmp = null; edRender(); return; }
    const row = ed.cmpList.find(x => x[1] === path);
    try {
        const pts = await invoke('compare_points', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null, path });
        if (cur !== c) return;
        ed.cmp = { path, label: edCmpName(row?.[0] || 'fun'), pts: pts.map(q => [q[0], q[1]]) }; edCmpCalc(); edRender();
    } catch (e) { fail(e); }
}
/** what differs: strokes, range, timing, too fast – and the places, 2 s at a time */
function edCmpStats(pts, lim, stroke) {
    const tr = edTurns(pts), vib = edForVib(), hits = tr.filter(t => t[1] === vib).map(t => pts[t[0]][0]);
    const v = pts.map(q => q[1]).sort((x, y) => x - y), pc = f => v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(v.length * f))]) : 0;
    let fast = 0, run = -1e9;
    if (stroke) for (let i = 1; i < pts.length; i++) { const sp = Math.abs(pts[i][1] - pts[i - 1][1]) / Math.max(1, pts[i][0] - pts[i - 1][0]) * 1000; if (sp > lim) { if (pts[i - 1][0] - run > 600) fast++; run = pts[i][0]; } }
    return { hits, lo: pc(.05), hi: pc(.95), fast };
}
function edCmpCalc() {
    const o = ed.cmp; if (!o) return;
    const { lim } = edProblems(), stroke = (toyKind() || cur?.auto?.toy) === 'stroke';
    const A = edCmpStats(ed.pts, lim, stroke), B = edCmpStats(o.pts, lim, stroke);
    // timing: each hit of this one against the other's nearest hit (within 250 ms)
    const near = (list, t) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < t) lo = m + 1; else hi = m; } let best = null; for (const j of [lo - 1, lo]) if (list[j] != null && (best == null || Math.abs(list[j] - t) < Math.abs(best - t))) best = list[j]; return best != null && Math.abs(best - t) <= 250 ? best - t : null; };
    const offs = A.hits.map(t => [t, near(B.hits, t)]).filter(x => x[1] != null);
    const md = arr => { const s = [...arr].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
    o.stats = { A, B, timing: offs.length >= 3 ? Math.round(md(offs.map(x => x[1]))) : null, stroke };
    // the places: 2 s windows – too fast (either one) before timing before range
    const end = Math.max(ed.pts.length ? ed.pts[ed.pts.length - 1][0] : 0, o.pts.length ? o.pts[o.pts.length - 1][0] : 0), W = 2000, spots = [];
    const rng = (pts, a, b) => { let lo = 101, hi = -1; for (const q of pts) { if (q[0] < a) continue; if (q[0] > b) break; lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } return hi < 0 ? null : hi - lo; };
    const fastIn = (pts, a, b) => { if (!stroke) return false; for (let i = 1; i < pts.length; i++) { if (pts[i][0] < a) continue; if (pts[i - 1][0] > b) break; if (Math.abs(pts[i][1] - pts[i - 1][1]) / Math.max(1, pts[i][0] - pts[i - 1][0]) * 1000 > lim) return true; } return false; };
    for (let a = 0; a < end; a += W) {
        const b = a + W, ow = offs.filter(x => x[0] >= a && x[0] < b).map(x => x[1]), ra = rng(ed.pts, a, b), rb = rng(o.pts, a, b);
        const kind = fastIn(ed.pts, a, b) || fastIn(o.pts, a, b) ? 'fast' : ow.length >= 2 && Math.abs(md(ow)) > 90 ? 'timing' : ra != null && rb != null && Math.abs(ra - rb) >= 25 ? 'range' : (ra == null) !== (rb == null) ? 'range' : '';
        if (!kind) continue;
        const l = spots[spots.length - 1]; if (l && l.kind === kind && l.b === a) l.b = b; else spots.push({ a, b, kind });
    }
    o.spots = spots;
}
const ED_CMP_COL = { timing: stCol('--c-cmp-timing', '#ffb547'), range: stCol('--c-cmp-range', '#b35cff'), fast: stCol('--c-cmp-fast', '#ff2d55') };

function edBeatLen(t) { const i = Math.min(ed.beats.length - 2, Math.max(0, edBeatIndex(t) - 1)); return ed.beats[i + 1] - ed.beats[i]; }
/** Only real turns (the line goes back at least 6 %) and corners (bends of more than 5 %) – like steamytoy does for strokers. */
function edSimplify(pts) {
    const n = pts.length; if (n < 3) return pts;
    const keep = new Array(n).fill(false); keep[0] = keep[n - 1] = true;
    let ext = 0, dir = 0;
    for (let i = 1; i < n; i++) {
        const v = pts[i][1];
        if (!dir) { if (Math.abs(v - pts[0][1]) >= 6) { dir = Math.sign(v - pts[0][1]); ext = i; } }
        else if (dir > 0) { if (v >= pts[ext][1]) ext = i; else if (pts[ext][1] - v >= 6) { keep[ext] = true; dir = -1; ext = i; } }
        else { if (v <= pts[ext][1]) ext = i; else if (v - pts[ext][1] >= 6) { keep[ext] = true; dir = 1; ext = i; } }
    }
    if (dir) keep[ext] = true;
    const rdp = (a, b) => {
        let best = 0, idx = -1;
        for (let i = a + 1; i < b; i++) { const ly = pts[a][1] + (pts[b][1] - pts[a][1]) * (pts[i][0] - pts[a][0]) / Math.max(1, pts[b][0] - pts[a][0]); const d = Math.abs(pts[i][1] - ly); if (d > best) { best = d; idx = i; } }
        if (best > 5) { keep[idx] = true; rdp(a, idx); rdp(idx, b); }
    };
    const k = []; keep.forEach((x, i) => x && k.push(i));
    for (let i = 1; i < k.length; i++) rdp(k[i - 1], k[i]);
    return pts.filter((_, i) => keep[i]);
}
function edAddPoint(t, p) {
    edChange(() => {
        const q = [Math.round(t), Math.round(clamp(p, 0, 100))];
        ed.pts = ed.pts.filter(x => Math.abs(x[0] - q[0]) >= 1);
        ed.pts.push(q); ed.sel = new Set([q]);
    });
}

// ---------------------------------------------------------------- check: too fast for a stroker, long gaps
/** the fastest line (units a second) the stroker guard lets this toy do over its range (strokes.rs guard_speed; 300 = the guard, .9 = its ends) */
function edTopSpeed() { const t = tset(); return Math.min((t.speed_limit ?? .8) * 650, 300) / .9 / (Math.max(5, (t.stroke_max ?? 95) - (t.stroke_min ?? 5)) / 100); }
function edProblems() {
    const out = [];
    const kind = toyKind() || cur?.auto?.toy || 'vibrate';
    const lim = edTopSpeed();
    if (kind === 'stroke') {
        let run = null;
        for (let i = 1; i < ed.pts.length; i++) {
            const a = ed.pts[i - 1], b = ed.pts[i], sp = Math.abs(b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000;
            if (sp > lim) { if (run && a[0] - run.b < 600) { run.b = b[0]; run.max = Math.max(run.max, sp); } else { run && out.push(run); run = { kind: 'err', a: a[0], b: b[0], max: sp }; } }
        }
        run && out.push(run);
    }
    for (let i = 1; i < ed.pts.length; i++) { const g = ed.pts[i][0] - ed.pts[i - 1][0]; if (g >= 3000 && Math.abs(ed.pts[i][1] - ed.pts[i - 1][1]) > 0) {} if (g >= 5000) out.push({ kind: 'warn', a: ed.pts[i - 1][0], b: ed.pts[i][0], gap: g }); }
    // (1.4.3, from OFS-SE's script check) two points closer than 50 ms – a toy can't tell them apart, the second gets lost –
    // and points after the video's end
    // (1.185.0: only in a stroker's script. A vibrator's hit starts within 50 ms, that's how it should be: one editor said "961", the other "all good")
    if (enDeep()) for (let i = 1; i < ed.pts.length; i++) { const g = ed.pts[i][0] - ed.pts[i - 1][0]; if (g > 0 && g < ED_CLOSE) out.push({ kind: 'close', a: ed.pts[i - 1][0], b: ed.pts[i][0], gap: g }); }
    const end = (video()?.duration || 0) * 1000, late = end > 1000 ? ed.pts.filter(p => p[0] > end + 1) : [];   // the video's own length (edDur counts the points too)
    if (late.length) out.push({ kind: 'end', a: late[0][0], b: late[late.length - 1][0], n: late.length });
    out.sort((x, y) => x.a - y.a);
    return { list: out, lim };
}
const ED_CLOSE = 50;
/** (1.139.0, research 16, the user's pick 1 "Groups with a count") the check list as groups: what · how many, a click steps through them,
 *  Fix all proposes the result as a dashed line (research 11) */
const ED_CK = { err: ['too fast', 'faster than your stroker’s top speed here'], close: ['too close', 'two points closer than 50 ms: the toy loses the second'],
    end: ['after the end', 'points after the video ends'], warn: ['long gap', '5 s or more without a point: the toy rests'] };
const edCkN = (list, k) => list.filter(x => x.kind === k).reduce((n, x) => n + (k === 'end' ? x.n : 1), 0);
/** the script with one group fixed (copies: nothing changes until Keep it) */
function edCkFixed(k, only = null) {
    const end = (video()?.duration || 0) * 1000;
    if (k === 'end') return ed.pts.filter(p => !(end > 1000 && p[0] > end + 1));
    if (k === 'close') { const keep = []; for (const p of ed.pts) { const prev = keep[keep.length - 1]; if (prev && p[0] - prev[0] < ED_CLOSE && (!only || only.b === p[0])) continue; keep.push(p); } return keep; }
    if (k === 'err') {
        const { lim } = edProblems(), p = ed.pts.map(q => [q[0], q[1]]), most = i => lim * Math.max(1, p[i][0] - p[i - 1][0]) / 1000;
        for (let i = 1; i < p.length; i++) p[i][1] = Math.max(p[i][1], Math.ceil(p[i - 1][1] - most(i)));
        for (let i = p.length - 1; i > 0; i--) p[i - 1][1] = Math.max(p[i - 1][1], Math.ceil(p[i][1] - most(i)));
        return p;
    }
    return ed.pts;
}
function edCkFix(k) {
    const n = edCkN(edProblems().list, k);
    edPropose(edCkFixed(k), `${ED_CK[k][0]} · all ${n} fixed${k === 'err' ? ' · cut from the bottom, the tips stay' : ''}`);
}
function edCkGo(x) { ed.t0 = Math.max(0, x.a - ed.span * .2); video().currentTime = x.a / 1000; }

// ---------------------------------------------------------------- saving
// (1.66.13, the user: "an indicator ... that the edits are saved to the current thing i have open"; picked A + B)
// A: the chip in the bar – "● Not saved" while there are edits, "✓ Saved · <which one>" after a save, nothing before
function edSavedChip() {
    const el = $('#ed-saved'); if (!el) return;
    const on = cur && ed.key === cur.info?.key;
    if (!on || (!ed.dirty && !ed.savedTo)) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('dirty', !!ed.dirty);
    if (ed.dirty) { el.innerHTML = '<i></i>Not saved'; el.removeAttribute('data-tip'); return; }
    const file = ed.savedTo.split(/[\\/]/).pop().replace(/\.(funscript|steamyscript)$/i, '');
    const stem = (cur.info.video_path.split(/[\\/]/).pop() || '').replace(/\.[^.]+$/, '');
    // two words, so the bar never gets squeezed (the sidebar's "saving to" and the tip have the whole file name)
    const name = / – edited( \d+)?$/i.test(file) ? 'edited copy' : file.toLowerCase() === stem.toLowerCase() ? 'funscript' : 'your file';
    el.innerHTML = `<b>✓</b>Saved · <span></span>`; el.querySelector('span').textContent = name;
    el.dataset.tip = `Your edits are in ${ed.savedTo.split(/[\\/]/).pop()}`;
}
// B: steamytoy's logo winks once in the script's colour
function edWink() {
    const b = $('.brand'); if (!b) return;
    b.classList.remove('wink'); void b.offsetWidth; b.classList.add('wink');
    clearTimeout(edWink.t); edWink.t = setTimeout(() => b.classList.remove('wink'), 1100);
}
let edSaving = false;
async function edSave(asNew = false) {
    if (!cur || edSaving) return false;
    edSaving = true;
    try { return await edSave2(asNew); } finally { edSaving = false; enRender(); }   // (1.166.0: the new edit says it's saved)
}
const edSnap = () => JSON.stringify(ed.pts);
async function edSave2(asNew) {
    if (ed.pts.length < 2) { toast('A script needs at least two points'); return false; }
    const path = edFunPath();
    // (bug hunt F61) what was written is what counts as saved: a point changed while the file was written (Save as…'s window can
    // stay open for minutes) keeps the edit "not saved". Before, it was marked saved and could be left without a question
    const snap = edSnap();
    if (ed.reAs && !ed.saveTo) asNew = true;   // (F63)
    try {
        if (!asNew && ed.saveTo) {
            await invoke('edit_save_to', { path: ed.saveTo, actions: ed.pts });
            ed.dirty = edSnap() !== snap; edRender();
            toast(`Saved to ${ed.saveTo.split(/[\\/]/).pop()}`);
        } else if (!asNew && ed.src === 'steamy' && cur.auto && cur.autoPath) {
            // (1.66.12) an edited steamyscript: kept as a copy next to it ("– edited"), which plays from now on
            const way = cur.playing;
            const p = await invoke('edit_save_steamy', { key: cur.info.key, path: cur.autoPath, actions: ed.pts });
            ed.saveTo = p; ed.dirty = edSnap() !== snap;
            await chooseScript(way, { force: true, quiet: true });
            edRender();
            toast(`Saved as ${p.split(/[\\/]/).pop()} – it plays now; the one it came from is kept under it in gen's list`, 6000);
        } else if (!asNew && ed.src === 'fun' && path) {
            const r = await invoke('edit_save', { videoPath: cur.info.video_path, path, actions: ed.pts, openKey: cur.info.key });
            ed.dirty = edSnap() !== snap; edRender();
            toast(`Saved. The old file is kept in steamytoy's folder: ${(r.backup || '').split(/[\\/]/).pop()}`, 6000);
        } else {
            const r = await invoke('edit_save_as', { videoPath: cur.info.video_path, name: cur.info.name || null, actions: ed.pts, from: ed.src === 'fun' ? path || cur.script?.path || null : null, kind: edWrites() });
            if (!r) return false;
            const p = r;
            ed.saveTo = p; ed.reAs = false;   // from now on Save / Ctrl+S write here
            ed.dirty = edSnap() !== snap; edRender();
            toast(`Saved as ${p.split(/[\\/]/).pop()} – the library finds it after the next resync`, 6000);
        }
        // (1.66.9) saved into the video's own funscript (an edited steamyscript too): it becomes this video's pick,
        // so steamygen plays your edit and not the steamyscript it came from
        ed.savedTo = ed.saveTo || path || ''; edWink(); edSavedChip();
        const saved = (ed.saveTo || (ed.src === 'fun' ? path : '') || '').toLowerCase(), c = cur;
        if (saved && c?.realPath && saved === c.realPath.toLowerCase()) {
            if (typeof fx !== 'undefined' && fx.was?.c === c) fx.was = null;
            await chooseScript('', { force: true, quiet: true });
        } else if (saved && c && !c.realPath && saved === c.info.video_path.replace(/\.[^.\\/]+$/, '.funscript').toLowerCase()) {
            // (the video had only steamyscripts: the new file next to it is its funscript from the next opening on)
            invoke('script_choice_set', { key: c.info.key, choice: 'fun' }).catch(() => {});
        }
        loadLibrary().catch(() => {});   // (steamylib shows it right away)
        return true;
    } catch (e) { toast(String(e?.message || e), 6000); return false; }
}
/** Leaving the video (or another start) with unsaved edits: keep it? Resolves true = go ahead. */
function edConfirmLeave() {
    if (!ed.dirty || !ed.pts.length) return Promise.resolve(true);
    return new Promise(resolve => {
        const box = $('#ed-leave');
        $('#ed-leave-save').textContent = edCanSave() ? 'Save' : 'Save as…';
        box.classList.add('on');
        const done = v => { box.classList.remove('on'); resolve(v); };
        $('#ed-leave-drop').onclick = () => { ed.dirty = false; done(true); };
        $('#ed-leave-cancel').onclick = () => done(false);
        $('#ed-leave-save').onclick = async () => { box.classList.remove('on'); resolve(await edSave()); };
    });
}

// ---------------------------------------------------------------- drawing
const edGridA = () => { const v = parseFloat(localStorage.getItem('st-ed-grid-a')); return Number.isFinite(v) ? clamp(v, 0, 1) : .5; };
function edCanvas(cv) {
    const dpr = devicePixelRatio || 1, w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, W: cv.clientWidth, H: cv.clientHeight };
}
const ED_TOP = 16;
const edX = (t, W) => (t - ed.t0) / ed.span * W;
const edT = (x, W) => ed.t0 + x / W * ed.span;
const edY = (p, H) => ED_TOP + 8 + (H - ED_TOP - 16) * (1 - p / 100);
const edP = (y, H) => clamp((1 - (y - ED_TOP - 8) / (H - ED_TOP - 16)) * 100, 0, 100);
function edDraw() {
    const cv = $('#ed-canvas'); if (!cv || !cv.clientWidth) return;
    const { g, W, H } = edCanvas(cv);
    g.fillStyle = '#07060a'; g.fillRect(0, 0, W, H);
    const t1 = ed.t0 + ed.span;
    // the song's parts
    for (const [k, a, b] of ed.sections) {
        const x0 = edX(a * 1000, W), x1 = edX(b * 1000, W); if (x1 < 0 || x0 > W) continue;
        g.fillStyle = ED_PART_COL[k] || '#444'; g.globalAlpha = .8; g.fillRect(Math.max(0, x0), 0, Math.min(W, x1) - Math.max(0, x0) - 1, 13); g.globalAlpha = 1;
        g.fillStyle = '#fff'; g.font = '700 9.5px system-ui, Segoe UI, sans-serif'; g.fillText(k.toUpperCase(), Math.max(4, x0 + 4), 10);
    }
    // (1.4.4) the funscript's bookmarks (OFS writes them) – amber lines with their names
    for (const [nm, s] of (cur?.script?.bookmarks || [])) {
        const x = Math.round(edX(s * 1000, W)) + .5; if (x < 0 || x > W) continue;
        g.strokeStyle = 'rgba(255,181,71,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 14); g.lineTo(x, H); g.stroke();
        g.fillStyle = '#ffb547'; g.font = '600 9.5px system-ui, Segoe UI, sans-serif'; g.fillText('⚑ ' + (nm || 'bookmark'), x + 3, 25);
    }
    // the sound behind everything: the whole sound (pink) and the bass (violet), mirrored around the middle – OFS has
    // to be told to "update" it; here it's simply there
    if (ed.showWave && ed.wave) {
        const mid = edY(50, H), half = (H - ED_TOP - 16) / 2;
        for (const [arr, col] of [[ed.wave.full, 'rgba(255,61,242,.13)'], [ed.wave.low, 'rgba(123,44,255,.32)']]) {
            if (!arr?.length) continue;
            g.fillStyle = col;
            for (let x = 0; x < W; x++) {
                const ta = edT(x, W), tb = edT(x + 1, W); if (tb < 0) continue;   // (nothing before the video starts)
                const a = Math.max(0, Math.floor(ta / 20)), b = Math.min(arr.length, Math.max(a + 1, Math.floor(tb / 20)));
                let m = 0; for (let i = a; i < b; i++) if (arr[i] > m) m = arr[i];
                if (m) { const hh = m / 255 * half; g.fillRect(x, mid - hh, 1, Math.max(1, hh * 2)); }
            }
        }
    }
    // (1.3.15, user: "we need better visible vertical lines in editor. to spot the frames") – a line on every frame of the
    // video once they're at least 3 px apart (zoom in with the wheel), every 5th a bit stronger, and the frame the
    // playhead is on lit up – in cyan, so they don't mix with the white beat lines
    {
        // (1.4.7, user: "We need a transparency slider for the grid lines when you zoom far into the timeline in Edit. Let
        // them 50% as the start") – edGridA scales them (the slider next to 〰 Sound, remembered)
        const f = edFrameMs(), px = W * f / ed.span, ga = edGridA();
        if (px >= 3 && ga > 0) {
            const k0 = Math.floor(Math.max(0, ed.t0) / f), k1 = Math.ceil(t1 / f), a = Math.min(1, (px - 3) / 9);
            for (let k = k0; k <= k1; k++) {
                g.fillStyle = k % 5 ? `rgba(57,243,255,${((.16 + .16 * a) * ga).toFixed(3)})` : `rgba(57,243,255,${((.32 + .22 * a) * ga).toFixed(3)})`;
                g.fillRect(Math.round(edX(k * f, W)), ED_TOP, 1, H - ED_TOP);
            }
            const kp = Math.floor(video().currentTime * 1000 / f + 1e-6);
            g.fillStyle = 'rgba(57,243,255,.09)'; g.fillRect(edX(kp * f, W), ED_TOP, Math.max(1, px), H - ED_TOP);
        }
    }
    // the beat grid
    for (const [t, w] of edGridLines(ed.t0, t1)) { g.fillStyle = w === 2 ? 'rgba(255,255,255,.16)' : w === 1 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.03)'; g.fillRect(Math.round(edX(t, W)), ED_TOP, 1, H - ED_TOP); }
    // the part being filled
    if (ed.part) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.strokeRect(edX(ed.part[1], W) + .5, .5, edX(ed.part[2], W) - edX(ed.part[1], W) - 1, H - 1); }
    // what's being recorded right now
    if (ed.rec?.take.length > 1) {
        g.strokeStyle = '#39f3ff'; g.lineWidth = 2; g.beginPath();
        ed.rec.take.forEach(([t, p], i) => { const x = edX(t, W), y = edY(p, H); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
    }
    // the loop
    if (ed.loop) { g.fillStyle = 'rgba(255,181,71,.07)'; g.fillRect(edX(ed.loop[0], W), ED_TOP, edX(ed.loop[1], W) - edX(ed.loop[0], W), H - ED_TOP); }
    // (1.28.0) the line before Clean this part, faint behind the new one – and the script it's compared with, thinner
    const thin = (pts, col, w) => {
        let j = 0; while (j < pts.length - 1 && pts[j + 1][0] < ed.t0) j++;
        g.strokeStyle = col; g.lineWidth = w; g.beginPath(); let on = false;
        for (let i = j; i < pts.length; i++) { const x = edX(pts[i][0], W), y = edY(pts[i][1], H); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; if (pts[i][0] > t1) break; }
        g.stroke();
    };
    if (ed.ghost) thin(ed.ghost.pts, 'rgba(255,255,255,.24)', 2);
    if (ed.prop) { g.setLineDash([6, 5]); thin(ed.prop.pts, 'rgba(255,255,255,.9)', 1.75); g.setLineDash([]); }   // (1.139.0, research 11: proposed = dashed)
    if (ed.cmp) {
        thin(ed.cmp.pts, 'rgba(57,243,255,.75)', 1.25);
        for (const s of ed.cmp.spots || []) { const x0 = edX(s.a, W), x1 = edX(s.b, W); if (x1 < 0 || x0 > W) continue; g.fillStyle = ED_CMP_COL[s.kind]; g.globalAlpha = .85; g.fillRect(Math.max(0, x0), H - 6, Math.min(W, x1) - Math.max(0, x0) - 1, 5); g.globalAlpha = 1; }
    }
    // the script, coloured by speed (calm green → yellow → fast red); thicker red where it's too fast for a stroker
    const { lim } = edProblems.cache || { lim: Infinity };
    const stroke = (toyKind() || cur?.auto?.toy) === 'stroke';
    let i0 = 0; while (i0 < ed.pts.length - 1 && ed.pts[i0 + 1][0] < ed.t0) i0++;
    for (let i = Math.max(1, i0); i < ed.pts.length; i++) {
        const a = ed.pts[i - 1], b = ed.pts[i]; if (a[0] > t1) break;
        const sp = Math.abs(b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000, fast = stroke && sp > lim;
        g.strokeStyle = fast ? '#ff2d55' : edSpeedCol(sp); g.lineWidth = fast ? 3.5 : 2;
        g.beginPath(); g.moveTo(edX(a[0], W), edY(a[1], H)); g.lineTo(edX(b[0], W), edY(b[1], H)); g.stroke();
    }
    // the points (only when they're not too dense to see)
    let seen = 0; for (let i = i0; i < ed.pts.length && ed.pts[i][0] <= t1; i++) if (ed.pts[i][0] >= ed.t0) seen++;   // (1.216.3: only what's on screen, not the whole script for every picture)
    const dense = ed.pts.length && ed.span / Math.max(1, seen) < 25;
    for (let i = i0; i < ed.pts.length; i++) {
        const p = ed.pts[i]; if (p[0] > t1) break; if (p[0] < ed.t0) continue;
        const s = ed.sel.has(p), x = edX(p[0], W), y = edY(p[1], H);
        if (dense && !s && p !== ed.hover) continue;
        g.fillStyle = s ? '#39f3ff' : p === ed.hover ? '#ffd36b' : '#fff';
        g.fillRect(x - 3, y - 3, 6, 6);
    }
    // a box being dragged
    if (ed.drag?.kind === 'box' && ed.drag.moved) {
        const x0 = Math.min(ed.drag.x0, ed.drag.x), x1 = Math.max(ed.drag.x0, ed.drag.x);
        g.fillStyle = 'rgba(57,243,255,.08)'; g.fillRect(x0, ED_TOP, x1 - x0, H - ED_TOP);
        g.strokeStyle = 'rgba(57,243,255,.6)'; g.lineWidth = 1; g.strokeRect(x0 + .5, ED_TOP + .5, x1 - x0, H - ED_TOP - 1);
    }
    // the playhead (it stays in the middle – the script runs past it) and where the video starts and ends
    const ph = edX(video().currentTime * 1000, W); g.fillStyle = '#fff'; g.fillRect(Math.round(ph), 0, 2, H);
    g.fillStyle = 'rgba(0,0,0,.45)';
    if (ed.t0 < 0) g.fillRect(0, ED_TOP, edX(0, W), H - ED_TOP);
    const vEnd = (video().duration || 0) * 1000; if (vEnd && vEnd < t1) g.fillRect(edX(vEnd, W), ED_TOP, W - edX(vEnd, W), H - ED_TOP);
    // how much is visible
    g.fillStyle = 'rgba(255,255,255,.38)'; g.font = '10px system-ui, Segoe UI, sans-serif'; g.fillText(`${(ed.span / 1000).toFixed(ed.span < 10000 ? 1 : 0)} s`, 6, H - 5);
}
/** Speed (units per second) → colour: calm green, yellow, orange, fast red (like OFS – you see the hard parts) */
const ED_SPD = [[0, [61, 220, 132]], [150, [198, 233, 74]], [300, [255, 211, 107]], [450, [255, 138, 61]], [600, [255, 61, 92]]];
function edSpeedCol(sp) {
    for (let i = 1; i < ED_SPD.length; i++) if (sp <= ED_SPD[i][0]) {
        const [a, ca] = ED_SPD[i - 1], [b, cb] = ED_SPD[i], f = (sp - a) / (b - a);
        return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * f)).join(',')})`;
    }
    return 'rgb(255,61,92)';
}
/** 1.216.3 (the user: "laggy … not only fix, everywhere"): the whole script is drawn once and kept, and drawn anew only when something in it changed (the sum
 *  over the points that are drawn says so, also while one is dragged). For every picture only the frame and the playhead */
let edMiniPic = null, edMiniKey = '';
function edDrawMini() {
    const cv = $('#ed-mini'); if (!cv || !cv.clientWidth) return;
    const { g, W, H } = edCanvas(cv);
    const dur = edDur(), X = t => t / dur * W, step = Math.max(1, Math.floor(ed.pts.length / (W * 2)));
    let sum = 0; for (let i = 0; i < ed.pts.length; i += step) sum = (Math.imul(sum, 31) + Math.round(ed.pts[i][0] * 8) * 1009 + Math.round(ed.pts[i][1] * 8)) | 0;
    const key = [sum, ed.pts.length, dur, cv.width, cv.height, W, H, JSON.stringify(ed.sections)].join('|');
    if (key !== edMiniKey) {
        edMiniPic ||= document.createElement('canvas'); edMiniPic.width = cv.width; edMiniPic.height = cv.height;
        const m = edMiniPic.getContext('2d'); m.setTransform(g.getTransform()); edMiniWhole(m, W, H, X, step); edMiniKey = key;
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(edMiniPic, 0, 0); g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(X(ed.t0) + .5, 1, Math.max(2, X(ed.span)), H - 2);
    g.fillStyle = '#fff'; g.fillRect(Math.round(X(video().currentTime * 1000)), 0, 1, H);
}
function edMiniWhole(g, W, H, X, step) {
    g.fillStyle = '#07060a'; g.fillRect(0, 0, W, H);
    for (const [k, a, b] of ed.sections) { g.fillStyle = ED_PART_COL[k] || '#444'; g.globalAlpha = .35; g.fillRect(X(a * 1000), 0, X(b * 1000) - X(a * 1000), H); g.globalAlpha = 1; }
    g.lineWidth = 1;
    for (let i = step; i < ed.pts.length; i += step) {
        const a = ed.pts[i - step], b = ed.pts[i], sp = Math.abs(b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000 * Math.min(step, 3);
        g.strokeStyle = edSpeedCol(sp); g.beginPath(); g.moveTo(X(a[0]), 3 + (H - 6) * (1 - a[1] / 100)); g.lineTo(X(b[0]), 3 + (H - 6) * (1 - b[1] / 100)); g.stroke();
    }
}
function edDur() { return Math.max(1000, (video().duration || 0) * 1000, ed.pts.length ? ed.pts[ed.pts.length - 1][0] + 1000 : 0); }

// the panel
function edRender() {
    const has = !!cur;
    $('#ed-none').classList.toggle('hidden', has);
    $$('#ed-src [data-src]').forEach(b => {
        b.classList.toggle('on', b.dataset.src === ed.src);
        b.disabled = !has || (b.dataset.src === 'fun' && !edHasFun()) || (b.dataset.src === 'steamy' && !edHasSteamy());
    });
    $('#ed-src-note').textContent = !has ? '' : ed.src === 'fun' ? 'the video\'s funscript' : ed.src === 'steamy' ? `${edCmpName(edSlotNow() || 'vibrate')} · saved as an edited copy of it` : 'empty';
    edMkRender();
    edSavedChip();
    const sel = edSelSorted();
    $('#ed-selbar').classList.toggle('none', !sel.length);
    $('#ed-part').classList.toggle('hidden', !ed.part);
    if (ed.part) $('#ed-part-t').textContent = `${ed.part[0] === 'picked' ? 'the picked range' : ed.part[0]} · ${edFmt(ed.part[1])} – ${edFmt(ed.part[2])}`;
    // (1.3.15) with the height: one point "at 80", several "10 … 90" (user: couldn't tell a point at 0 from one at 100)
    const lo = sel.length ? Math.min(...sel.map(p => p[1])) : 0, hi = sel.length ? Math.max(...sel.map(p => p[1])) : 0;
    $('#ed-sel-note').textContent = sel.length ? `${sel.length} point${sel.length > 1 ? 's' : ''} · ${edFmt(sel[0][0])}${sel.length > 1 ? ' – ' + edFmt(sel[sel.length - 1][0]) : ''} · ${sel.length > 1 ? (lo === hi ? `all at ${Math.round(lo)}` : `${Math.round(lo)} … ${Math.round(hi)}`) : `at ${Math.round(sel[0][1])}`}` : 'nothing picked';
    const pr = edProblems(); edProblems.cache = pr;
    edCmpRender();
    if (typeof edSsRender === 'function') { edSsWire(); edSsRender(); }   // (1.127.0) the steamyscript card
    edCkRender(pr);
    edPtRender(sel);
    $('#ed-undo').disabled = !ed.undo.length; $('#ed-redo').disabled = !ed.redo.length;
    const fun = edCanSave();
    $('#ed-save').classList.toggle('hidden', !fun);
    $('#ed-save').dataset.tip = ed.saveTo ? `Saves to ${ed.saveTo.split(/[\\/]/).pop()} (Ctrl+S)` : ed.src === 'steamy' ? "Saves as an edited copy of this steamyscript, which plays from then on. The one it came from is kept. (Ctrl+S)" : "Saves over the video's funscript. A copy of the old one is kept. (Ctrl+S)";
    if (ed.saveTo) $('#ed-src-note').textContent = `saving to ${ed.saveTo.split(/[\\/]/).pop()}`;
    $('#ed-save').disabled = !ed.dirty;
    $('#ed-saveas').classList.toggle('s-btn-primary', !fun);
    $$('#ed-snap [data-snap]').forEach(b => b.classList.toggle('on', +b.dataset.snap === ed.snap));
    $$('#ed-mode [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === ed.mode));
    $('#ed-alt').classList.toggle('hidden', ed.mode !== 'alt');
    $('#ed-place-note').textContent = ed.mode === 'alt' ? `alternating ${ed.altLo} ↔ ${ed.altHi}` : 'at the playhead';
    $('#ed-wave').classList.toggle('on', ed.showWave);
    $('#ed-toy').textContent = toyName() ? `${toyName()} plays along` : 'no toy – just the picture';
    $('.tab[data-view="edit"]').classList.toggle('ed-dirty', ed.dirty);
    enRender();   // (1.166.0, ednew.js)
}
/** (1.139.0, research 16) the check card: one row per group, one open at a time to step through */
function edCkRender(pr) {
    const L = pr.list, ks = Object.keys(ED_CK).filter(k => L.some(x => x.kind === k)), all = ks.reduce((n, k) => n + edCkN(L, k), 0);
    $('#ed-check-note').textContent = all ? `${all} found` : '✓ nothing found';
    if (ed.ckOpen && !ks.includes(ed.ckOpen)) ed.ckOpen = '';
    const box = $('#ed-check');
    if (!ks.length) { box.innerHTML = `<span class="hint">${(toyKind() || cur?.auto?.toy) === 'stroke' ? 'No part is too fast for your stroker.' : 'Checks for strokers show here when a stroker is connected.'}</span>`; return; }
    box.innerHTML = `<div class="ed-ck">${ks.map(k => {
        const items = L.filter(x => x.kind === k), open = ed.ckOpen === k, at = Math.min(ed.ckAt || 0, items.length - 1), x = items[at];
        const fixable = k !== 'warn', prop = ed.prop?.what?.startsWith(ED_CK[k][0] + ' ·');
        return `<div class="ed-ck-row ${k}${open ? ' open' : ''}"><button class="ed-ck-h" data-ck="${k}"><b class="${k === 'err' ? 'r-err' : k === 'warn' ? 'r-warn' : ''}">${ED_CK[k][0]}</b><em>${edCkN(L, k)}</em></button>`
            + (fixable ? `<button class="s-btn" data-ckfix="${k}"${prop ? ' disabled' : ''}>${prop ? 'proposed…' : 'Fix all'}</button>` : '')
            + (open ? `<div class="ed-ck-step"><span>${ED_CK[k][1]}</span><div><button class="s-btn s-btn-icon" data-ckstep="-1" aria-label="The one before">‹</button><b>${at + 1} of ${items.length}</b><small>${edFmt(x.a)}${x.kind === 'err' ? ` · ${Math.round(x.max)} %/s` : x.kind === 'close' ? ` · ${Math.round(x.gap)} ms` : x.kind === 'warn' ? ` · ${(x.gap / 1000).toFixed(1)} s` : ''}</small><button class="s-btn s-btn-icon" data-ckstep="1" aria-label="The next one">›</button>${k === 'close' ? '<button class="s-btn" data-ckone="1">Fix this one</button>' : ''}</div></div>` : '')
            + '</div>';
    }).join('')}</div>`;
    box.querySelectorAll('[data-ck]').forEach(b => b.onclick = () => { const k = b.dataset.ck; ed.ckOpen = ed.ckOpen === k ? '' : k; ed.ckAt = 0; const x = L.find(y => y.kind === k); if (ed.ckOpen && x) edCkGo(x); edRender(); });
    box.querySelectorAll('[data-ckfix]').forEach(b => b.onclick = () => edCkFix(b.dataset.ckfix));
    box.querySelectorAll('[data-ckstep]').forEach(b => b.onclick = () => { const items = L.filter(x => x.kind === ed.ckOpen); ed.ckAt = (Math.min(ed.ckAt || 0, items.length - 1) + +b.dataset.ckstep + items.length) % items.length; edCkGo(items[ed.ckAt]); edRender(); });
    box.querySelector('[data-ckone]')?.addEventListener('click', () => { const items = L.filter(x => x.kind === 'close'), x = items[Math.min(ed.ckAt || 0, items.length - 1)]; const next = edCkFixed('close', x); edChange(() => { ed.pts = next; }); });
}
/** (1.139.0, research 13, the user's pick 1 "− / ＋ and a number") one picked point: its time and height as fields with − and ＋ beside them,
 *  so a point moves without dragging (a frame and 1 a click; Shift: 10) */
const edFmt2 = ms => { const s = ms / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`; };
function edPtRender(sel) {
    const box = $('#ed-pt'); if (!box) return;
    box.classList.toggle('hidden', sel.length !== 1);
    if (sel.length !== 1) return;
    const t = $('#ed-pt-t'), h = $('#ed-pt-h');
    if (document.activeElement !== t) t.value = edFmt2(sel[0][0]);
    if (document.activeElement !== h) h.value = Math.round(sel[0][1]);
}
function edPtWire() {
    const box = $('#ed-pt'); if (!box || box._w) return; box._w = 1;
    box.addEventListener('click', e => {
        const b = e.target.closest('[data-pt]'); if (!b) return;
        const [w, d] = [b.dataset.pt[0], b.dataset.pt[1] === '+' ? 1 : -1], m = e.shiftKey ? 10 : 1;
        w === 't' ? edNudge(d * m * edFrameMs(), 0) : edNudge(0, d * m);
    });
    const put = () => {
        const sel = edSelSorted(); if (sel.length !== 1) return;
        const p = sel[0], i = ed.pts.indexOf(p), tv = $('#ed-pt-t').value.trim(), hv = +$('#ed-pt-h').value;
        const mm = /^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/.exec(tv); let t = mm ? ((+mm[1] || 0) * 60 + +mm[2].replace(',', '.')) * 1000 : p[0];
        t = clamp(t, i > 0 ? ed.pts[i - 1][0] + 1 : 0, i < ed.pts.length - 1 ? ed.pts[i + 1][0] - 1 : Infinity);
        const h = Number.isFinite(hv) ? clamp(Math.round(hv), 0, 100) : p[1];
        if (Math.round(t) === p[0] && h === p[1]) { edRender(); return; }
        edChange(() => { p[0] = Math.round(t); p[1] = h; });
    };
    ['#ed-pt-t', '#ed-pt-h'].forEach(s => { const el = $(s); el.addEventListener('change', put); el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } if (e.key === 'Escape') { el.blur(); edRender(); } }); });
}
/** (1.28.0) Compare's card and Clean's bar */
let edCmpT = 0;
function edCmpRender() {
    const s = $('#ed-cmp-sel'); if (!s) return;
    const mine = (cur?.script?.path || '').toLowerCase(), list = ed.cmpList.filter(x => x[1].toLowerCase() !== mine || ed.src === 'empty');
    const want = `<option value="">Pick a script…</option>` + list.map(x => `<option value="${esc(x[1])}">${esc(edCmpName(x[0]))}</option>`).join('');
    if (s._html !== want) { s.innerHTML = want; s._html = want; }
    s.value = ed.cmp?.path || ''; s.disabled = !list.length;
    $('#ed-cmp-note').textContent = !cur ? '' : list.length ? (ed.cmp ? '' : `${list.length} to compare with`) : 'no other script for this video';
    $('#ed-cmp-x').classList.toggle('hidden', !ed.cmp);
    const box = $('#ed-cmp-stats'); box.classList.toggle('hidden', !ed.cmp?.stats);
    if (ed.cmp) { clearTimeout(edCmpT); edCmpT = setTimeout(() => { if (ed.cmp) { const before = JSON.stringify(ed.cmp.stats); edCmpCalc(); if (JSON.stringify(ed.cmp.stats) !== before) edCmpRender(); } }, 400); }
    if (ed.cmp?.stats) {
        const { A, B, timing, stroke } = ed.cmp.stats, me = ed.src === 'fun' ? 'Funscript' : ed.src === 'steamy' ? 'steamybeatscript' : 'yours';
        const tm = timing == null ? 'too few strokes' : Math.abs(timing) < 15 ? 'the same' : `${Math.abs(timing)} ms ${timing > 0 ? 'later' : 'earlier'} on average`;
        box.innerHTML = `<table><tr><th></th><th><i class="ed-cmp-k me"></i>${esc(me)}</th><th><i class="ed-cmp-k other"></i>${esc(ed.cmp.label)}</th></tr>
            <tr><td>Strokes</td><td>${A.hits.length}</td><td>${B.hits.length}</td></tr>
            <tr><td>Range</td><td>${A.lo} – ${A.hi}</td><td>${B.lo} – ${B.hi}</td></tr>
            <tr><td>Timing</td><td>–</td><td>${tm}</td></tr>
            <tr><td>Too fast</td><td>${stroke ? (A.fast ? `${A.fast} spot${A.fast > 1 ? 's' : ''}` : 'none') : '–'}</td><td>${stroke ? (B.fast ? `${B.fast} spot${B.fast > 1 ? 's' : ''}` : 'none') : '–'}</td></tr></table>
            <div class="ed-cmp-leg"><span><i style="background:${ED_CMP_COL.timing}"></i>timing differs</span><span><i style="background:${ED_CMP_COL.range}"></i>range differs</span>${stroke ? `<span><i style="background:${ED_CMP_COL.fast}"></i>too fast</span>` : ''}</div>
            <span class="hint">The strip under the lines shows where they differ. Click it to jump there.</span>`;
    }
    // Clean this part: hidden with the AI (one click hides every AI tool), and its bar while the ghost is there
    $('#ed-clean-btn')?.classList.toggle('hidden', aiHidden());
    if ($('#ed-cleanbar').classList.contains('kept')) return;
    $('#ed-cleanbar').classList.toggle('hidden', !ed.prop);   // (1.139.0: the bar is for a proposal)
    if (ed.prop) $('#ed-clean-note').innerHTML = `<b>Proposed:</b> ${esc(ed.prop.what)} · the dashed line is what you’d get`;
}
const edFmt = ms => { const s = ms / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };

function edFrame() {
    edRaf = 0;
    if (!$('#v-edit').classList.contains('on')) return;
    const v = video(), t = v.currentTime * 1000;
    // the playhead stays in the middle, the script runs past it (like OFS) – you always see what's coming
    ed.t0 = t - ed.span / 2;
    if (ed.loop && !v.paused && t >= ed.loop[1]) v.currentTime = ed.loop[0] / 1000;
    $('#ed-time').textContent = edFmt(t) + ` · ${+ed.fps.toFixed(2)} fps`;
    const rt = $('#ed-rate'); if (rt) rt.textContent = `${v.playbackRate.toFixed(v.playbackRate % 1 ? 1 : 1)}×`;
    $('#ed-play').textContent = v.paused ? '▶' : '❚❚';
    edDraw(); edDrawMini(); enFrame();
    edRaf = requestAnimationFrame(edFrame);
}

// ---------------------------------------------------------------- the mouse on the timeline
function edHit(x, y, W, H) {
    let best = null, d = 8;
    for (const p of ed.pts) { const px = edX(p[0], W); if (px < -10) continue; if (px > W + 10) break; const dd = Math.hypot(px - x, edY(p[1], H) - y); if (dd < d) { d = dd; best = p; } }
    return best;
}
function bindEdit() {
    const cv = $('#ed-canvas'), mini = $('#ed-mini');
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width, H: r.height }; };
    cv.addEventListener('pointerdown', e => {
        if (!cur || (e.button !== 0 && e.button !== 1)) return;
        const { x, y, W, H } = pos(e); cv.setPointerCapture(e.pointerId);
        // the middle button drags the view, anywhere (also while recording)
        if (e.button === 1) { e.preventDefault(); ed.drag = { kind: 'scrub', x0: x, t: video().currentTime * 1000, moved: true }; cv.style.cursor = 'grabbing'; return; }
        if (ed.rec) return;
        // (1.28.0) Compare's strip at the bottom: a click jumps to that place
        if (ed.cmp && y > H - 9) { const t = edT(x, W), s = (ed.cmp.spots || []).find(q => q.a <= t && t < q.b); if (s) { video().currentTime = s.a / 1000; return; } }
        // the strip on top: pick that song part to fill it with a pattern
        if (y < ED_TOP && ed.sections.length) {
            const t = edT(x, W) / 1000, s = ed.sections.find(q => q[1] <= t && t < q[2]);
            if (s) { edPickPart(s[0], s[1] * 1000, s[2] * 1000); return; }
        }
        const p = edHit(x, y, W, H);
        if (p) {
            if (e.ctrlKey || e.metaKey) { ed.sel.has(p) ? ed.sel.delete(p) : ed.sel.add(p); ed.anchor = p; edRender(); return; }
            if (e.shiftKey && ed.anchor && ed.pts.includes(ed.anchor)) {      // Shift+click: everything from the last picked point to this one
                const a = Math.min(ed.anchor[0], p[0]), b = Math.max(ed.anchor[0], p[0]);
                ed.sel = new Set(ed.pts.filter(q => q[0] >= a && q[0] <= b)); edRender(); return;
            }
            ed.anchor = p;
            if (!ed.sel.has(p)) { ed.sel = new Set([p]); }
            const picked = edSelSorted(), first = ed.pts.indexOf(picked[0]), last = ed.pts.indexOf(picked[picked.length - 1]);
            const prevT = first > 0 ? ed.pts[first - 1][0] : 0, nextT = last < ed.pts.length - 1 ? ed.pts[last + 1][0] : Infinity;
            const bounds = { lo: prevT + 1 - picked[0][0], hi: nextT - 1 - picked[picked.length - 1][0] };
            ed.drag = { kind: 'move', p, x0: x, y0: y, t: p[0], v: p[1], start: picked.map(q => [q, q[0], q[1]]), bounds, moved: false };
        } else if (e.shiftKey) {
            // Shift+click on empty space: a point exactly there – time and height (like OFS)
            edAddPoint(edSnapT(edT(x, W)), edP(y, H)); return;
        } else {
            // empty space: drag = pick a range (Ctrl adds to the picked ones), a click = the playhead goes there
            ed.drag = { kind: 'box', x0: x, x, add: e.ctrlKey || e.metaKey, moved: false };
        }
        edRender();
    });
    cv.addEventListener('pointermove', e => {
        const { x, y, W, H } = pos(e);
        if (!ed.drag) {
            const h = edHit(x, y, W, H); ed.hover = h;
            cv.style.cursor = ed.rec ? 'ns-resize' : h ? 'move' : y < ED_TOP && ed.sections.length ? 'pointer' : e.shiftKey ? 'copy' : 'crosshair';
            return;
        }
        if (ed.drag.kind === 'scrub') {   // the middle button: the video runs back and forth under the fixed playhead
            video().currentTime = clamp(ed.drag.t - (x - ed.drag.x0) / W * ed.span, 0, edDur()) / 1000;
            return;
        }
        if (ed.drag.kind === 'box') { ed.drag.x = x; ed.drag.moved = ed.drag.moved || Math.abs(x - ed.drag.x0) > 4; return; }
        if (ed.drag.kind === 'move') {
            if (!ed.drag.moved && Math.hypot(x - ed.drag.x0, y - ed.drag.y0) < 3) return;
            // (bug hunt F67) a drag gets what every other change gets: the undo list is capped, a waiting proposal is dropped
            if (!ed.drag.moved) { ed.undo.push(JSON.stringify(ed.pts)); if (ed.undo.length > 200) ed.undo.shift(); ed.redo = []; ed.prop = null; ed.drag.moved = true; }
            let dt = edSnapT(ed.drag.t + (x - ed.drag.x0) / W * ed.span) - ed.drag.t;
            // the picked points stay between their neighbours – a point can't jump over another one
            const { lo, hi } = ed.drag.bounds;
            dt = clamp(dt, lo, hi);
            const dv = edP(y, H) - ed.drag.v;
            for (const [q, t, v] of ed.drag.start) { q[0] = Math.max(0, Math.round(t + dt)); q[1] = Math.round(clamp(v + dv, 0, 100)); }
        }
    });
    const up = e => {
        const d = ed.drag; ed.drag = null; if (!d) return;
        const { x, W } = pos(e);
        if (d.kind === 'scrub') cv.style.cursor = 'crosshair';
        if (d.kind === 'box') {
            if (!d.moved) { video().currentTime = Math.max(0, edT(x, W)) / 1000; if (!d.add) ed.sel.clear(); }
            else {
                const a = edT(Math.min(d.x0, d.x), W), b = edT(Math.max(d.x0, d.x), W);
                if (!d.add) ed.sel.clear();
                ed.pts.forEach(p => { if (p[0] >= a && p[0] <= b) ed.sel.add(p); });
            }
        }
        if (d.kind === 'move' && d.moved) {
            ed.pts.sort((p, q) => p[0] - q[0]);
            // (F67) two points on the same millisecond: the dragged one stays, as in `edChange`
            for (let i = ed.pts.length - 1; i > 0; i--) if (Math.abs(ed.pts[i][0] - ed.pts[i - 1][0]) < 1) { const out = ed.sel.has(ed.pts[i - 1]) && !ed.sel.has(ed.pts[i]) ? i : i - 1; ed.sel.delete(ed.pts[out]); ed.pts.splice(out, 1); }
            ed.dirty = true; ed.ghost = null; edPreview();
        }
        edRender();
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // no auto-scroll circle
    cv.addEventListener('dblclick', e => { if (!cur) return; const { x, y, W, H } = pos(e); if (!edHit(x, y, W, H)) edAddPoint(edSnapT(edT(x, W)), edP(y, H)); });
    cv.addEventListener('wheel', e => {
        e.preventDefault();
        const { x, W } = pos(e);
        ed.navAt = performance.now();
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        // Shift+wheel: frame by frame · wheel: zoom (around the playhead in the middle)
        if (e.shiftKey) { edStep(d > 0 ? 1 : -1); return; }
        const f = Math.exp(clamp(d, -120, 120) * (e.ctrlKey && Math.abs(d) < 30 ? .01 : .0019));
        ed.span = clamp(ed.span * f, ED_MIN_SPAN, ED_MAX_SPAN);
    }, { passive: false });
    // the mini map: click / drag moves the view (and the playhead)
    let mdrag = false;
    const mgo = e => { const r = mini.getBoundingClientRect(); video().currentTime = clamp((e.clientX - r.left) / r.width, 0, 1) * edDur() / 1000; };
    mini.addEventListener('pointerdown', e => { mdrag = true; mini.setPointerCapture(e.pointerId); mgo(e); });
    mini.addEventListener('pointermove', e => { if (mdrag) mgo(e); });
    mini.addEventListener('pointerup', () => mdrag = false);
    // buttons
    $('#ed-mk').onclick = e => { const sw = e.target.closest('[data-mk]'); if (!sw || !cur) return; e.preventDefault(); const s = sw.dataset.mk;
        if (s === edSlotNow() && ed.key === cur.info.key) return; if (edHasSlot(s)) edLoadSlot(s); else edMakeSlot(s); };
    $$('#ed-src [data-src]').forEach(b => b.onclick = async () => { if (b.dataset.src === ed.src && ed.key === cur?.info?.key) return; if (!(await edConfirmLeave())) return; edLoad(b.dataset.src); });
    $$('#v-edit [data-ed]').forEach(b => b.onclick = () => edTool(b.dataset.ed));
    $$('#ed-snap [data-snap]').forEach(b => b.onclick = () => { ed.snap = +b.dataset.snap; edRender(); });
    $('#ed-zin').onclick = () => edZoom(.7); $('#ed-zout').onclick = () => edZoom(1.4);
    { const r = $('#ed-grid-a'); if (r) { r.value = Math.round(edGridA() * 100); setRange?.(r, r.value);
        r.oninput = () => { try { localStorage.setItem('st-ed-grid-a', String(+r.value / 100)); } catch (_) {} setRange?.(r, r.value); edRender(); }; } }
    $('#ed-play').onclick = () => togglePlay();
    $('#ed-undo').onclick = () => edUndo(true); $('#ed-redo').onclick = () => edUndo(false);
    $('#ed-save').onclick = () => edSave(false); $('#ed-saveas').onclick = () => edSave(true);
    $('#ed-findbeats').onclick = () => edLoadGrid(true);
    // (1.28.0) Compare and Clean this part
    $('#ed-cmp-sel').onchange = e => edCmpPick(e.target.value);
    $('#ed-cmp-x').onclick = () => edCmpPick('');
    $('#ed-clean-undo').onclick = edPropDrop;
    $('#ed-clean-keep').onclick = edPropKeep;
    edPtWire();
    // 0.29.0: the numpad, hits, the modes, the speed, the waveform
    $$('#ed-numpad [data-v]').forEach(b => b.onclick = () => { if (cur) edPlace(+b.dataset.v); });
    $('#ed-hit').onclick = () => cur && edHitAt(100); $('#ed-hitsoft').onclick = () => cur && edHitAt(70);
    $$('#ed-mode [data-m]').forEach(b => b.onclick = () => { ed.mode = b.dataset.m; edRender(); });
    const ar = (id, set) => { const el = $(id); el.addEventListener('input', () => { set(+el.value); if (ed.altLo > ed.altHi - 10) { if (id === '#ed-alo') ed.altLo = ed.altHi - 10; else ed.altHi = ed.altLo + 10; } $('#ed-alo').value = ed.altLo; $('#ed-ahi').value = ed.altHi; setRange($('#ed-alo'), ed.altLo); setRange($('#ed-ahi'), ed.altHi); $('#ed-alo-v').textContent = ed.altLo; $('#ed-ahi-v').textContent = ed.altHi; }); setRange(el, el.value); };
    ar('#ed-alo', v => ed.altLo = v); ar('#ed-ahi', v => ed.altHi = v);
    $('#ed-slower').onclick = () => edRate(-.1); $('#ed-faster').onclick = () => edRate(.1);
    $('#ed-wave').onclick = () => { ed.showWave = !ed.showWave; localStorage.setItem('st-ed-wave', ed.showWave ? '1' : '0'); edRender(); };
    $('#ed-keys-btn').onclick = () => edKeys(); $('#ed-keys-x').onclick = () => { edKeys(false); $('#ed-keys-btn').focus(); };
    // fill a part
    $$('#ed-pat [data-pat]').forEach(b => b.onclick = () => { ed.pat = b.dataset.pat; $$('#ed-pat [data-pat]').forEach(x => x.classList.toggle('on', x === b)); });
    const pr = (id, other, cmp) => { const el = $(id); el.addEventListener('input', () => { let v = +el.value; const o = +$(other).value; v = cmp(v, o); setRange(el, v); $(id + '-v').textContent = v; }); setRange(el, el.value); };
    pr('#ed-plo', '#ed-phi', (v, o) => Math.min(v, o - 5)); pr('#ed-phi', '#ed-plo', (v, o) => Math.max(v, o + 5));
    $('#ed-fill').onclick = () => ed.ptab === 'auto' ? edAutoPart() : edFillPart();
    $$('#ed-ptab [data-tab]').forEach(b => b.onclick = () => edPartTab(b.dataset.tab));
    bindEdStyle();   // (1.162.0, edstyle.js)
    $$('#ed-ashape [data-v]').forEach(b => b.onclick = () => { edAP().shape = b.dataset.v; edAutoShow(); });
    $$('#ed-afreq [data-lo]').forEach(b => b.onclick = () => { edAP().freq_lo = +b.dataset.lo; edAP().freq_hi = +b.dataset.hi; edAutoShow(); });
    const asl = (id, set) => $(id).addEventListener('input', e => { set(+e.target.value / 100); edAutoShow(); });
    asl('#ed-adens', v => edAP().density = v); asl('#ed-adyn', v => edAP().evenness = 1 - v); asl('#ed-asens', v => edAP().sensitivity = v);
    $('#ed-part-x').onclick = () => { ed.part = null; edRender(); };
    // record live
    $('#ed-rec').onclick = edRecToggle;
    $$('#ed-recspeed [data-r]').forEach(b => b.onclick = () => $$('#ed-recspeed [data-r]').forEach(x => x.classList.toggle('on', x === b)));
    document.addEventListener('mousemove', e => {
        if (!ed.rec) return;
        const r = $('#ed-canvas').getBoundingClientRect();
        if (r.height < 10 || !$('#v-edit').classList.contains('on')) return;   // (bug hunt F54: the timeline isn't on screen – on another tab its height is 0 and every spot counted as 100)
        ed.rec.pos = edP(e.clientY - r.top, r.height); edLivePos();
    });
    document.addEventListener('keydown', edKey);
}
// ---------------------------------------------------------------- fill a part with a pattern (on the beat)
function edPickPart(label, a, b) {
    ed.part = [label, Math.round(a), Math.round(b)];
    ed.sel = new Set(ed.pts.filter(p => p[0] >= a && p[0] < b));
    const kind = edWrites() === 'stroke';
    if (label === 'drop') { ed.pat = 'every'; } else if (label === 'build-up') ed.pat = 'speedup'; else if (label === 'break' || label === 'calm') ed.pat = 'waves';
    $$('#ed-pat [data-pat]').forEach(x => x.classList.toggle('on', x.dataset.pat === ed.pat));
    edRender();
}
/** The beats inside [a, b) – from the song's grid, or 120 BPM from a when there's none. */
function edBeatsIn(a, b) {
    if (ed.beats?.length) return ed.beats.filter(t => t >= a - 1 && t < b);
    const out = []; for (let t = a; t < b; t += 500) out.push(t); return out;
}
function edPatternPoints(pat, a, b, lo, hi, stroke) {
    const beats = edBeatsIn(a, b); if (!beats.length) return [];
    const per = i => (beats[i + 1] ?? (beats[i] + (beats[1] - beats[0] || 500))) - beats[i];
    const hit = stroke ? lo : hi, rest = stroke ? hi : lo;   // a stroker hits at the bottom, a vibrator at the top
    const mix = (x, y, f) => Math.round(x + (y - x) * f);
    const out = [];
    const stroke1 = (t, len, h = hit, r = rest) => { out.push([t, h]); out.push([t + len / 2, r]); };
    beats.forEach((t, i) => {
        const p = per(i), f = (t - a) / Math.max(1, b - a);
        if (pat === 'every') stroke1(t, p);
        if (pat === 'other' && i % 2 === 0) stroke1(t, p * 2);
        if (pat === 'double') { stroke1(t, p / 2); stroke1(t + p / 2, p / 2); }   // (the speed check marks it red if it's too fast for your stroker)
        if (pat === 'speedup') {
            const n = Math.min(f < .35 ? .5 : f < .7 ? 1 : f < .88 ? 2 : 4, stroke ? 2 : 4), amp = .5 + .5 * f;   // (a stroker: half beats at most)
            if (n === .5) { if (i % 2 === 0) stroke1(t, p * 2, mix(rest, hit, amp)); }
            else for (let k = 0; k < n; k++) stroke1(t + p * k / n, p / n, mix(rest, hit, amp));
        }
        if (pat === 'waves' && i % 4 === 0) { out.push([t, rest]); out.push([t + p * 2, hit]); }
        if (pat === 'tease') { const lastBar = t >= b - p * 4; if (!lastBar) stroke1(t, p, mix(rest, hit, .35 + .6 * f)); else if (i % 4 === 0) out.push([t, rest]); }
    });
    if (pat === 'hold') { out.push([a, hit]); out.push([Math.max(a + 1, b - 1), hit]); }
    return out.filter(p => p[0] >= a && p[0] < b).map(p => [Math.round(p[0]), Math.round(clamp(p[1], 0, 100))]);
}
// ---------------------------------------------------------------- Fill a part: Pattern | steamyscript (0.23.0)
// The steamyscript tab makes a steamyscript with the same settings as steamybeat's (a style, how it moves, detail,
// dynamics, quiet sounds, what it listens to) – only for the picked part. The range (lowest / highest) is shared.
function edPartTab(tab) {
    ed.ptab = tab;
    $$('#ed-ptab [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    $('#ed-auto').classList.toggle('hidden', tab !== 'auto'); $('#ed-pat').classList.toggle('hidden', tab === 'auto');
    $('#ed-fill').textContent = tab === 'auto' ? 'Make it for this part' : 'Fill this part';
    $('#ed-part-hint').textContent = tab === 'auto' ? 'A steamyscript made from the music, only for this part – the points there are replaced (Undo brings them back). Then fine-tune by hand.'
        : 'Replaces the points in this part, on the beat – Undo brings them back. Then fine-tune by hand.';
    if (tab === 'auto') edAutoShow(); else esDraw();
}
const edKind = () => edWrites();   // (F70)
/** The settings the steamyscript tab uses – it starts from the video's steamyscript (or your start style for this toy); edstyle.js. */
function edAP() { if (!ed.ap) esStart(); return ed.ap; }
function edAutoShow() {
    const p = edAP(), pc = x => Math.round((x ?? 0) * 100);
    $$('#ed-ashape [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === (p.shape || 'rhythm')));
    $$('#ed-afreq [data-lo]').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - p.freq_lo) < 1 && Math.abs(+b.dataset.hi - p.freq_hi) < 1));
    const sl = (id, v) => { setRange($(id), v); $(id + '-v').textContent = v + ' %'; };
    sl('#ed-adens', pc(p.density)); sl('#ed-adyn', 100 - pc(p.evenness)); sl('#ed-asens', pc(p.sensitivity));
    $('#ed-asens').closest('.ed-asl').classList.toggle('hidden', (p.shape || 'rhythm') === 'rhythm');   // (as in steamybeat: "On the beat" doesn't use it)
    esDraw();
}
async function edAutoPart() {
    if (!ed.part || !cur?.info) return;
    const c = cur, [, a, b] = ed.part, k = edKind(), btn = $('#ed-fill');
    // the range below the tabs is the steamyscript's lowest / highest point
    const params = { ...AUTO_DEFAULTS, ...edAP(), toy: k, ...(k === 'stroke' ? { stroke2: true } : {}), floor: +$('#ed-plo').value / 100, depth: +$('#ed-phi').value / 100 };
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Listening…';
    try {
        let all;
        try { all = await invoke('edit_auto', { key: c.info.key, videoPath: c.info.video_path, params }); }
        catch (e) {
            if (String(e) !== 'need-audio') throw e;
            const env = await decodeEnvelope(c.info.video_path, p => { btn.textContent = `Reading the sound… ${Math.round(p * 100)} %`; });
            await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            all = await invoke('edit_auto', { key: c.info.key, videoPath: c.info.video_path, params });
        }
        if (cur !== c) return;
        const gen = (all || []).filter(p => p[0] >= a && p[0] < b).map(p => [Math.round(p[0]), Math.round(clamp(p[1], 0, 100))]);
        if (!gen.length) { toast('The music is quiet here – nothing to make for this part'); return; }
        edChange(() => {
            ed.pts = ed.pts.filter(p => p[0] < a || p[0] >= b);
            ed.pts.push(...gen); ed.sel = new Set(gen);
        });
        toast(`steamybeatscript for this part (${ed.apOn === 'video' ? 'like the rest of the video' : esNow()?.name || 'your settings'}${esDiffs().length ? ', changed' : ''}) – ${gen.length} points`);
    } catch (e) { toast(String(e?.message || e) === 'no-audio' ? 'This video has no sound to make a steamyscript from' : String(e?.message || e)); }
    finally { btn.disabled = false; btn.textContent = label; }
}

function edFillPart() {
    if (!ed.part || !cur) return;
    const [, a, b] = ed.part, stroke = edWrites() === 'stroke';
    const gen = edPatternPoints(ed.pat, a, b, +$('#ed-plo').value, +$('#ed-phi').value, stroke);
    if (!gen.length) { toast('No beats in this part to fill'); return; }
    edChange(() => {
        ed.pts = ed.pts.filter(p => p[0] < a || p[0] >= b);
        ed.pts.push(...gen); ed.sel = new Set(gen);
    });
    toast(`Filled with “${$('#ed-pat .on')?.textContent || ed.pat}” – ${gen.length} points`);
}

// ---------------------------------------------------------------- record live
let edLiveT = 0, edRecRaf = 0;
function edLivePos() {
    const now = performance.now();
    if (now - edLiveT < 45) return;          // about 20 a second to the toy
    edLiveT = now;
    invoke('edit_live', { pos: ed.rec.pos, start: !ed.rec.sent }).catch(() => {}); ed.rec.sent = true;   // (F54: `start` lifts the engine's block after a Stop, once per recording)
}
/** (1.173.0) The engine gives the toy back to the old script 0.4 s after the last live message. So as long as a take runs, its last
 *  value goes out again every 150 ms (`f`; null = the take is over): a pad that's held, a mouse that stands still. Never with `start` */
let edHoldT = 0;
const edHold = f => { clearInterval(edHoldT); edHoldT = f ? setInterval(f, 150) : 0; };
/** the window is hidden or in the background: Windows slows its timers down, so the take ends (nothing of it is lost) */
const edAway = () => { if (ed.rec) edRecEnd(); enTapEnd(); };
addEventListener('blur', edAway); document.addEventListener('visibilitychange', () => { if (document.hidden) edAway(); });
/** (bug hunt F54) A recording never ended by itself: after Stop, or on another tab, every mouse move drove the toy again.
 *  It ends with Stop, with the video, when you leave edit and when another clip opens (then its take is dropped). */
function edRecEnd() {
    if (!ed.rec) return;
    if (ed.rec.c === cur) { edRecToggle(); return; }
    edHold(null); const rec = ed.rec; ed.rec = null; cancelAnimationFrame(edRecRaf);
    try { video().playbackRate = rec.oldRate || 1; } catch (_) {}
    $('#ed-rec').classList.remove('on'); $('#ed-rec').textContent = '● Record';
}
listen('stopped', edRecEnd);
function edRecToggle() {
    if (!cur) return;
    const v = video();
    if (!ed.rec && playNo()) return;
    if (!ed.rec) {
        enTapEnd();
        const rate = +($('#ed-recspeed .on')?.dataset.r || .75);
        ed.rec = { take: [], pos: 50, t0: v.currentTime * 1000, rate, oldRate: v.playbackRate, c: cur, sent: false };
        ed.sel.clear(); ed.loop = null;
        v.playbackRate = rate; v.play().catch(() => {});
        $('#ed-rec').classList.add('on'); $('#ed-rec').textContent = '■ Stop';
        const tick = () => {
            if (!ed.rec) return;
            if (ed.rec.c !== cur || v.ended || !$('#v-edit').classList.contains('on')) { edRecEnd(); return; }   // (F54)
            const t = Math.round(v.currentTime * 1000), last = ed.rec.take[ed.rec.take.length - 1];
            if (!last || t > last[0]) ed.rec.take.push([t, Math.round(ed.rec.pos)]);
            edRecRaf = requestAnimationFrame(tick);
        };
        edRecRaf = requestAnimationFrame(tick);
        // (only while the video plays: paused, the toy rests; and not before the mouse has said something)
        edHold(() => { if (ed.rec?.sent && !v.paused) invoke('edit_live', { pos: ed.rec.pos, start: false }).catch(() => {}); });
        toast('Recording – move the mouse up and down (or press 0–9). Q or ■ Stop ends it.', 5000);
        return;
    }
    // stop: clean the take up and put it into the script
    edHold(null); const rec = ed.rec; ed.rec = null; cancelAnimationFrame(edRecRaf);
    v.pause(); v.playbackRate = rec.oldRate || 1;
    $('#ed-rec').classList.remove('on'); $('#ed-rec').textContent = '● Record';
    if (rec.take.length < 4) { toast('Nothing recorded'); edRender(); return; }
    let take = edSimplify(rec.take);                                       // only real turns and corners
    take = take.map(p => [edSnapNear(p[0]), p[1]]);                          // turns onto a beat line close by
    take = take.filter((p, i) => i === 0 || p[0] - take[i - 1][0] >= 40);   // never two points closer than 40 ms
    const a = rec.take[0][0], b = rec.take[rec.take.length - 1][0];
    edChange(() => {
        ed.pts = ed.pts.filter(p => p[0] < a || p[0] > b);
        ed.pts.push(...take); ed.sel = new Set(take);
    });
    toast(`Recorded ${(b - a) / 1000 | 0} s – ${rec.take.length} samples became ${take.length} points (snapped to the beat). Undo takes it back.`, 6000);
}
/** A recorded turn onto the beat line next to it – only when one is close (120 ms). */
function edSnapNear(t) {
    if (!ed.beats?.length) return t;
    const s = edSnapT(t);
    return Math.abs(s - t) <= 120 ? s : t;
}

/** Arrow keys: move the picked points in time (ms) and height – they stay between their neighbours. One undo step per press. */
function edNudge(dt, dv) {
    if (enNudge(dt, dv)) return;   // (1.166.0)
    const sel = edSelSorted(); if (!sel.length) return;
    const first = ed.pts.indexOf(sel[0]), last = ed.pts.indexOf(sel[sel.length - 1]);
    const lo = (first > 0 ? ed.pts[first - 1][0] + 1 : 0) - sel[0][0], hi = (last < ed.pts.length - 1 ? ed.pts[last + 1][0] - 1 : Infinity) - sel[sel.length - 1][0];
    dt = clamp(dt, lo, hi);
    edChange(() => { for (const p of sel) { p[0] = Math.max(0, Math.round(p[0] + dt)); p[1] = Math.round(clamp(p[1] + dv, 0, 100)); } });
}
/** F: the view takes the picked points (or the whole video) – the playhead goes to their middle (it stays centred). */
function edFrame2() {
    const sel = edSelSorted();
    const [a, b] = sel.length > 1 ? [sel[0][0], sel[sel.length - 1][0]] : [0, edDur()];
    ed.span = clamp((b - a) * 1.15 || ED_MIN_SPAN, ED_MIN_SPAN, ED_MAX_SPAN); video().currentTime = Math.max(0, (a + b) / 2) / 1000;
}
function edZoom(f) { ed.span = clamp(ed.span * f, ED_MIN_SPAN, ED_MAX_SPAN); }

// ---------------------------------------------------------------- 0.29.0: the OFS way of working
const edFrameMs = () => 1000 / (ed.fps || 30);
/** ←/→: one frame (Ctrl: 6) – the video pauses, the point lands exactly on the frame */
function edStep(n) {
    const v = video(), f = edFrameMs(); v.pause();
    const k = Math.round(v.currentTime * 1000 / f) + n;
    v.currentTime = clamp(k * f + .5, 0, edDur()) / 1000;
}
/** ↑/↓: to the next / previous point (it's picked – Shift+arrows move it, Delete removes it) */
function edJump(dir) {
    const t = video().currentTime * 1000;
    const p = dir > 0 ? ed.pts.find(q => q[0] > t + 1) : [...ed.pts].reverse().find(q => q[0] < t - 1);
    if (!p) return;
    video().pause(); video().currentTime = p[0] / 1000; ed.sel = new Set([p]); ed.anchor = p; edRender();
}
/** The script's height at t (between its points) */
function edPosAt(t) {
    const P = ed.pts; if (!P.length) return null;
    if (t <= P[0][0]) return P[0][1]; if (t >= P[P.length - 1][0]) return P[P.length - 1][1];
    let i = 0; while (P[i + 1][0] < t) i++;
    const [t0, p0] = P[i], [t1, p1] = P[i + 1]; return p0 + (p1 - p0) * (t - t0) / Math.max(1, t1 - t0);
}
/** A number key / the numpad: a point at the playhead, exactly on its frame. Alternate mode: bottom and top in turn */
function edPlace(val) {
    const t = Math.round(video().currentTime * 1000);
    if (ed.mode === 'alt') {
        const prev = [...ed.pts].reverse().find(p => p[0] < t - 1);
        val = !prev || prev[1] > (ed.altLo + ed.altHi) / 2 ? ed.altLo : ed.altHi;
    }
    edAddPoint(t, val);
}
/** H: a vibrator hit on the playhead – a quick rise (2 frames before), the peak on the spot, a fall-off (3 frames after).
 *  What I placed by hand 16 times for the PMV ("MUCH BETTER" on the Gush) – now one key. Shift+H: a softer one. */
function edHitAt(peak) {
    const t = Math.round(video().currentTime * 1000), f = edFrameMs(), a = Math.round(t - 2 * f), b = Math.round(t + 3 * f);
    const before = edPosAt(a), base = Math.min(before == null ? 10 : before, 20), fall = peak >= 90 ? 40 : 30;
    edChange(() => {
        ed.pts = ed.pts.filter(p => p[0] < a - 1 || p[0] > b + 1);
        const add = [[Math.max(0, a), Math.round(base)], [t, peak], [b, fall]];
        ed.pts.push(...add); ed.sel = new Set(add);
    });
}
/** Delete with nothing picked: the point at the playhead (within half a frame – or the nearest within 100 ms) */
function edDeleteHere() {
    const t = video().currentTime * 1000;
    let best = null, d = Math.max(100, edFrameMs() / 2);
    for (const p of ed.pts) { const dd = Math.abs(p[0] - t); if (dd <= d) { d = dd; best = p; } }
    if (!best) { toast('No point here – pick some, or step onto one with ↑ / ↓'); return; }
    edChange(() => { ed.pts = ed.pts.filter(p => p !== best); ed.sel.delete(best); });
}
/** The one picked point – or the nearest to the playhead (within 1 s) */
function edTarget() {
    const sel = edSelSorted(); if (sel.length === 1) return sel[0];
    const t = video().currentTime * 1000; let best = null, d = 1000;
    for (const p of ed.pts) { const dd = Math.abs(p[0] - t); if (dd < d) { d = dd; best = p; } }
    return best;
}
/** End: that point to the playhead */
function edMoveHere() {
    const p = edTarget(); if (!p) return;
    const t = Math.round(video().currentTime * 1000);
    edChange(() => { ed.pts = ed.pts.filter(q => q === p || Math.abs(q[0] - t) >= 1); p[0] = t; ed.sel = new Set([p]); });
}
/** Home: the last stroke again, from the playhead on (the two points before it, same distance and heights) */
function edRepeatStroke() {
    const t = Math.round(video().currentTime * 1000), before = ed.pts.filter(p => p[0] < t - 1);
    if (before.length < 2) { toast('Place a stroke first – then Home repeats it here'); return; }
    const [a, b] = before.slice(-2), add = [[t, a[1]], [Math.round(t + (b[0] - a[0])), b[1]]];
    edChange(() => { ed.pts = ed.pts.filter(p => p[0] < t - 1 || p[0] > add[1][0] + 1); ed.pts.push(...add); ed.sel = new Set(add); });
    video().currentTime = (add[1][0] + (b[0] - a[0])) / 1000;   // ready for the next one
}
/** E: the picked points evenly in time between the first and the last */
function edEqualize() {
    const sel = edSelSorted(); if (sel.length < 3) { toast('Pick three points or more to space them evenly'); return; }
    const a = sel[0][0], b = sel[sel.length - 1][0];
    edChange(() => sel.forEach((p, i) => p[0] = Math.round(a + (b - a) * i / (sel.length - 1))));
}
/** R: isolate – the points right before and after that one go */
function edIsolate() {
    const p = edTarget(); if (!p) return;
    const i = ed.pts.indexOf(p), drop = new Set([ed.pts[i - 1], ed.pts[i + 1]].filter(Boolean));
    if (!drop.size) return;
    edChange(() => { ed.pts = ed.pts.filter(q => !drop.has(q)); ed.sel = new Set([p]); });
}
/** Ctrl+Alt+←/→: everything left / right of the playhead */
function edSelectSide(dir) {
    const t = video().currentTime * 1000;
    ed.sel = new Set(ed.pts.filter(p => dir < 0 ? p[0] <= t : p[0] >= t)); edRender();
    toast(`${ed.sel.size} points ${dir < 0 ? 'before' : 'after'} the playhead picked`);
}
/** Ctrl+Shift+←/→: the picked points onto the next / previous beat line (one frame when there's no grid) */
function edNudgeGrid(dir) {
    const sel = edSelSorted(); if (!sel.length) return;
    const t = sel[0][0], lines = edGridLines(t - 5000, t + 5000).map(l => l[0]);
    const to = dir > 0 ? lines.find(x => x > t + 1) : [...lines].reverse().find(x => x < t - 1);
    edNudge(to != null ? Math.round(to - t) : dir * edFrameMs(), 0);
}
/** Numpad + / −: the video 10 % faster / slower (0.1 … 2×) · Numpad *: back to 1× */
function edRate(d) {
    const v = video(); v.playbackRate = d === 0 ? 1 : clamp(Math.round((v.playbackRate + d) * 10) / 10, .1, 2);
    if (typeof sync === 'function') sync();
}
/** 1.95.1 (TODO 64) – the list of keys, behind the ? (it isn't in the way: every key works while it's open) */
const edKeysOn = () => !$('#ed-keys').classList.contains('hidden');
function edKeys(on = !edKeysOn()) {
    $('#ed-keys').classList.toggle('hidden', !on);
    const b = $('#ed-keys-btn'); b.classList.toggle('on', on); b.setAttribute('aria-expanded', String(on));
    if (on) edKeysFit();
}
/** over the video, as high as it needs; in a small window it also takes the two bars, never the timeline itself */
function edKeysFit() {
    const R = e => e.getBoundingClientRect(), tl = R($('.ed-tl')), top = R($('.ed-main')).top + 8;
    const till = tl.top - top < 320 ? R($('#ed-canvas')).top : tl.top, z = R($('#ed-keys')).width / $('#ed-keys').offsetWidth || 1;
    $('#ed-keys').style.bottom = (tl.bottom - till) / z + 6 + 'px'; $('#ed-keys').style.maxHeight = (till - top) / z - 6 + 'px';
}
addEventListener('resize', () => { if (edKeysOn()) edKeysFit(); });
function edKey(e) {
    if (!$('#v-edit').classList.contains('on') || !cur) return;
    if (e.target?.matches?.('input, select, textarea, [contenteditable]')) return;
    if (document.querySelector('.modal.on')) return;
    if (enKey(e)) return;   // (1.166.0)
    const v = video(), k = e.key, c = e.code, ctrl = e.ctrlKey || e.metaKey, sh = e.shiftKey, alt = e.altKey;
    if (k === '?' && !ctrl && !alt) { e.preventDefault(); if (!e.repeat) edKeys(); return; }   // (before the heights: on a German keyboard it's on the key for 100)
    if (k === 'Escape' && edKeysOn()) { edKeys(false); return; }   // (Esc twice still stops the toy: it goes on to the stop keys)
    if (ed.prop && k === 'Enter') { e.preventDefault(); edPropKeep(); return; }   // (1.139.0, research 11)
    if (ed.prop && k === 'Escape') { edPropDrop(); return; }
    // heights like OFS: Numpad (and the top row) 0–9 = 0 … 90 · Numpad / (or the key right of 0) = 100
    const dig = /^(?:Digit|Numpad)([0-9])$/.exec(c), hundred = c === 'NumpadDivide' || (c === 'Minus' && k !== '-' && k !== '_');
    if ((dig || hundred) && !ctrl && !alt) {
        e.preventDefault();
        const val = hundred ? 100 : +dig[1] * 10;
        if (ed.rec) { ed.rec.pos = val; edLivePos(); return; }
        edPlace(val); return;
    }
    if (c === 'NumpadAdd') { e.preventDefault(); edRate(.1); return; }
    if (c === 'NumpadSubtract') { e.preventDefault(); edRate(-.1); return; }
    if (c === 'NumpadMultiply') { e.preventDefault(); edRate(0); return; }
    if (k === ' ') { e.preventDefault(); togglePlay(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault(); const dir = k === 'ArrowRight' ? 1 : -1;
        if (ctrl && alt) { edSelectSide(dir); return; }
        if (sh && ed.sel.size) { ctrl ? edNudgeGrid(dir) : edNudge(dir * edFrameMs(), 0); return; }
        if (alt) { edStepBeat(dir); return; }                       // a beat (steamyedit's own)
        edStep(dir * (ctrl ? 6 : 1)); return;                       // a frame (Ctrl: 6)
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault(); const dir = k === 'ArrowUp' ? 1 : -1;
        if (sh && ed.sel.size) { edNudge(0, dir * (ctrl ? 10 : 1)); return; }
        edJump(dir); return;                                        // point to point
    }
    if (k === 'Home' || k === 'End') {
        e.preventDefault();
        if (ctrl) { v.currentTime = k === 'Home' ? 0 : Math.max(0, edDur() / 1000 - .05); return; }   // the video's start / end
        k === 'Home' ? edRepeatStroke() : edMoveHere(); return;
    }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); ed.sel.size ? edTool('delete') : edDeleteHere(); return; }
    if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); edUndo(!sh); return; }
    if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); edUndo(false); return; }
    if (ctrl && (k === 'c' || k === 'C')) { e.preventDefault(); edTool('copy'); return; }
    if (ctrl && (k === 'x' || k === 'X')) { e.preventDefault(); if (ed.sel.size) { edTool('copy'); edTool('delete'); } return; }
    if (ctrl && (k === 'v' || k === 'V')) { e.preventDefault(); ed.pasteExact = sh; edTool('paste'); ed.pasteExact = false; return; }
    if (ctrl && (k === 'd' || k === 'D')) { e.preventDefault(); if (sh) edTool('repeat'); else { ed.sel.clear(); edRender(); } return; }   // (Ctrl + D alone only when the censored picture has another key)
    if (ctrl && (k === 'a' || k === 'A')) { e.preventDefault(); ed.sel = new Set(ed.pts); edRender(); toast(`All ${ed.pts.length} points picked`); return; }
    if (ctrl && (k === 's' || k === 'S')) { e.preventDefault(); if (e.repeat) return; edSave(!edCanSave()); return; }
    if (ctrl || alt) return;
    const K = k.toLowerCase();
    if (K === 'h') { edHitAt(sh ? 70 : 100); return; }
    if (K === 'e') { edEqualize(); return; }
    if (K === 'i' || K === 'm') { edTool('mirror'); return; }
    if (K === 'r') { edIsolate(); return; }
    if (K === 'q') { edRecToggle(); return; }
    if (K === 'f') { edFrame2(); return; }
    if (K === 'l') { const s = edSelSorted(); ed.loop = ed.loop || s.length < 2 ? null : [s[0][0], s[s.length - 1][0]]; if (ed.loop) { v.currentTime = ed.loop[0] / 1000; v.play().catch(() => {}); } toast(ed.loop ? 'The selection plays in a loop – L again to stop' : 'Loop off'); edRender(); return; }
    if (k === '+' || k === '=') { edZoom(.7); return; }
    if (k === '-' || k === '_') { edZoom(1.4); return; }
    if (k === 'Escape') { ed.sel.clear(); ed.loop = null; edRender(); }
}
bindEdit();
// ------------------------------------------------------------------ 1.136.0 (research 2·10, the user's pick 1 "One line under the top bar"):
// recover after a crash. While edit has changes that aren't saved, they're kept every 5 s as `st-recover` (the clip, where they'd be
// saved, the dots); a normal close takes it away (closeTv). Found at the next start = steamytoy closed by itself: one line under the
// top bar, on every tab, until it's answered. Recover opens the clip in edit with the work back, not saved yet
const RC_KEY = 'st-recover';
function rcKeep() {
    try {
        // (bug hunt B28: while the one from before still waits for its answer, a new one is kept beside it)
        const k = rcOffered ? RC_KEY + '-2' : RC_KEY;
        if (ed.dirty && ed.pts.length && cur?.info && ed.key === cur.info.key) {
            if (rcOffered) rcSecond = true;
            localStorage.setItem(k, JSON.stringify({ key: cur.info.key, name: cur.info.name || '', src: ed.src, way: cur.playing || '', saveTo: ed.saveTo || null, n: ed.undo.length, at: Date.now(), pts: ed.pts }));
        } else if (!rcOffered || rcSecond) localStorage.removeItem(k);
    } catch (_) {}
}
/** (bug hunt B28) a normal close: the note of this session's edit goes, one that was only put off (*Not now*) stays for the next start */
function rcClosed() { if (!rcOffered) localStorage.removeItem(RC_KEY); if (rcSecond) localStorage.removeItem(RC_KEY + '-2'); }
let rcSecond = false;
let rcOffered = null;   // (the note found at the start: kept until it's answered, whatever edit does meanwhile)
const rcTime = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function rcLine(html, ok) {
    $('#rc-line')?.remove();
    if (!html) return;
    $('#bar').insertAdjacentHTML('afterend', `<div id="rc-line" class="${ok ? 'ok' : ''}"><i class="rc-dot"></i><span>${html}</span><span class="grow"></span></div>`);
    return $('#rc-line');
}
function rcAsk() {
    if (typeof libLoaded === 'undefined' || !libLoaded) { setTimeout(rcAsk, 700); return; }
    try { const two = localStorage.getItem(RC_KEY + '-2'); if (two && !localStorage.getItem(RC_KEY)) { localStorage.setItem(RC_KEY, two); localStorage.removeItem(RC_KEY + '-2'); } } catch (_) {}   // (B28)
    let r = null; try { r = JSON.parse(localStorage.getItem(RC_KEY) || 'null'); } catch (_) {}
    if (!r?.pts?.length || !r.key) return;
    rcOffered = r;
    const nm = `<b class="cz">${esc(r.name || 'a video')}</b>`, at = rcTime(r.at);
    const l = rcLine(`steamytoy closed by itself · your edit of ${nm} wasn’t saved`);
    l.insertAdjacentHTML('beforeend', `<button class="s-btn s-btn-ghost" id="rc-no">Not now</button><button class="s-btn rc-go" id="rc-go">Recover from ${at}</button>`);
    $('#rc-no').onclick = () => rcLine('');   // (kept: asked again at the next start)
    $('#rc-go').onclick = () => rcGo(r);
}
async function rcGo(r) {
    const row = (lib || []).find(x => x.key === r.key);
    if (!row) { toast('That video isn’t in your library any more.'); return; }
    if ((await openVideo({ id: row.id })) === false) return;
    for (let i = 0; i < 40 && cur?.info?.key !== r.key; i++) await new Promise(z => setTimeout(z, 200));
    if (cur?.info?.key !== r.key) { toast('The video didn’t open. Try Recover once more.'); return; }
    if (typeof EN !== 'undefined') EN.direct = true;   // (bug hunt B29: the question which script lay over the recovered work)
    show('edit'); await edLoad(r.src === 'steamy' ? 'steamy' : r.src === 'empty' ? 'empty' : 'fun', r.src === 'steamy' ? r.way : '');
    ed.pts = r.pts.map(p => [p[0], p[1]]); ed.dirty = true; ed.saveTo = null; ed.reAs = !!r.saveTo;   // (bug hunt F63) the place picked with Save as… is only allowed until steamytoy closes: Save asks for it again instead of failing every time
    edPreview(); edRender(); edSavedChip();
    rcOffered = null; rcKeep();
    const l = rcLine(`Back from <b>${rcTime(r.at)}</b> · ${r.n || 1} change${(r.n || 1) === 1 ? '' : 's'} · not saved yet`, true);
    l.insertAdjacentHTML('beforeend', `<button class="s-btn s-btn-ghost" id="rc-drop">Throw it away</button><button class="s-btn" id="rc-save">Save</button>`);
    $('#rc-drop').onclick = async () => { ed.dirty = false; rcLine(''); try { localStorage.removeItem(RC_KEY); } catch (_) {} await edLoad(ed.src); };
    $('#rc-save').onclick = async () => { if (await edSave()) rcLine(''); };
    const gone = setInterval(() => { if (!ed.dirty || !$('#rc-line.ok')) { clearInterval(gone); if ($('#rc-line.ok')) rcLine(''); } }, 800);
}
setInterval(rcKeep, 5000);
setTimeout(rcAsk, 1200);
