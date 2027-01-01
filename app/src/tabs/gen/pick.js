'use strict';
// 1.69.0 – steamygen, the user's pick B1 (Idea 3, 2026-12-11: "four big cards on the video"). A clip with no steamyscript yet
// shows the pick on the video: Fun · Fix · Beat, each in its kind's colour, with what it does and how long it takes (Pro went in 1.109.0).
// While a script made here waits as a draft, the sidebar's foot has
// Cancel · Edit → · Export → · Fast export,
// and steamylib is locked until it's exported or cancelled (another clip asks first). Fun plays at once: no draft, no lock.
// Fable's answers to the open questions (the user: "Go, all yes"): Fix is greyed without a handmade funscript, like Fun.
const GP_K = [
    ['fun', 'Fun', 'plays the handmade script as it is', 'plays at once', '#39f3ff'],
    ['fix', 'Fix', 'turns a stroker script into vibration', 'seconds', '#5ee6a0'],
    ['classic', 'Beat', 'writes a script from the music', 'about a minute · no AI', '#9b6bff'],   // (1.121.0, feedback 005 point 25: "Why does it say \"seconds\"?")
    // (1.115.0, TODO 132, the user: "hero is just a skin for beat. with the extra tracking") Beat, with a cockhero's beat bar as its beats
    ['hero', 'Hero', 'follows the cockhero’s beat bar', 'cockheroes · a minute', '#ff2d5e']];
// (1.73.0, as drawn) a little wave on each card: a hand's uneven line · the same line made even · hits on the beat
const GP_WAVE = { fun: 'M0 18 L8 6 L15 16 L22 3 L31 19 L38 9 L46 17 L55 2 L63 15 L70 7 L80 19 L88 5 L96 14 L104 4 L112 18 L120 8',
    fix: 'M0 18 L10 5 L20 18 L30 5 L40 18 L50 5 L60 18 L70 5 L80 18 L90 5 L100 18 L110 5 L120 18',
    classic: 'M0 19 H8 V4 L14 19 H24 V4 L30 19 H40 V4 L46 19 H56 V4 L62 19 H72 V4 L78 19 H88 V4 L94 19 H104 V4 L110 19 H120',
    hero: 'M0 19 H10 V4 L16 19 H34 V4 L40 19 H46 V4 L52 19 H84 V4 L90 19 H96 V4 L102 19 H108 V4 L114 19 H120' };
// (1.125.0, TODO 139, the user's pick 2 in `mockup/ideas (2026-12-18)` tab 4: two buttons on every card) Fix, Beat and Hero make a script
// for a vibrator or for a stroker: one button each, the toy that's connected is marked. A click on the card itself = the toy that's connected
let gpFor = '';
const GP_TOYS = [['vibrate', toyPic('vibrate') + 'vibrator'], ['stroke', toyPic('stroke') + 'stroker']];
let gpAsked = '';   // (1.167.0: the toy edit's ＋ New script was pressed for, until the cards go)
const gpHere = () => gpAsked || (toyKind() === 'stroke' ? 'stroke' : 'vibrate');
/** the two buttons; why(toy) = why not ('' = it can). (1.167.0, the user: "where can i select which script do i want to create, vib or stroke?": the ＋ list in the library and the cards of a clip that has scripts use them too) */
// 1.201.0 (the user: "we are not going to do vib to stroker, only stroker to vib"): Fix has the one button, vibrator
const gpForB = (why, fix) => fix ? `<span class="gp-for"><u data-for="vibrate" class="${gpMark('vibrate')}">${GP_TOYS[0][1]}</u></span>` : `<span class="gp-for">${GP_TOYS.map(([v, t]) => `<u data-for="${v}" class="${gpMark(v)}${why(v) ? ' off' : ''}">${t}</u>`).join('')}<u data-for="both" class="both${GP_TOYS.some(([v]) => why(v)) ? ' off' : ''}">${GP_BOTH}</u></span>`;
// 1.169.0 (TODO 209, the user on the two buttons: "how do i select both?" · "Add both!"): a third one. The one for your toy opens in gen like
// always, the other one is made right after it and waits beside it as a draft
const GP_BOTH = toyPic('both') + 'both', gpOther = v => v === 'stroke' ? 'vibrate' : 'stroke';
/** the toy that's connected: a small dot (before, its button looked picked already) */
const gpMine = v => toyKind() === v;
/** what the button of a toy looks like: a dot for yours, filled when you came for that one (edit's ＋ New script for a stroker) */
const gpMark = v => (gpMine(v) ? ' here' : '') + (gpAsked === v ? ' asked' : '');
const gpTwo = k => k === 'fun' || k === 'fix' && gpCan(k) ? '' : gpForB(v => gpCan(k, v), k === 'fix');
const gpCard = ([k, n, t, s, col], why, extra = '') => `<button class="gp-card${why ? ' off' : ''}${extra}" data-k="${k}" style="--k:${col}"><i></i><b>${n}</b><span>${t}</span><svg class="gp-w" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="${GP_WAVE[k]}"/></svg><em>${why || s}</em>${extra ? '' : gpTwo(k)}</button>`;
const GP_T0 = Date.now() / 1000 - 5;   // drafts made from now on lock steamylib (an older one, overnight, doesn't)
let gpStep = '', gpForAsked = false;
/** the kind's colour while the pick asks (Fix mint); back to what plays after */
function gpAcc(k) { if (typeof setAccent !== 'function') return; if (k) setAccent(k); else if (typeof npKind === 'function') npKind(); }
const gpGet = (k, d = '') => { try { return localStorage.getItem(k) || d; } catch (_) { return d; } };
const gpSet = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) {} };
/** does this clip get the pick? No steamyscript, no fix, nothing being made – and not a funscript you chose Fun for before */
function gpNeeded() {
    if (!cur?.info || auFlow || inVibe) return false;
    if ((cur.autoVersions || []).length || cur.autoPath) return false;
    const r = lib.find(x => x.id === cur.info.id);
    if (r && (r.fixed || '').split(',').some(Boolean)) return false;
    if (typeof genFix !== 'undefined' && genFix) return false;
    if (cur.realPath && gpGet('st-pick-' + cur.info.key) === 'fun') return false;
    return true;
}
function gpShow() {
    const el = $('#gpick'); if (!el) return;
    if (!gpNeeded()) { gpHide(); return; }
    vrOpen = false; gpStep = 'pick'; gpRender();
    el.classList.remove('hidden'); $('#stage')?.classList.add('gp-on');
    try { video().pause(); } catch (_) {}
    if (typeof slQuiet === 'function') slQuiet();
}
/** the cards by hand (＋ new script) */
function gpAsk() { gpStep = 'pick'; gpRender(); $('#gpick').classList.remove('hidden'); $('#stage')?.classList.add('gp-on'); try { video().pause(); } catch (_) {} }
let gpHidAt = 0;
function gpHide() { const was = gpStep; gpAsked = ''; if (was) gpHidAt = Date.now(); $('#gpick')?.classList.add('hidden'); $('#stage')?.classList.remove('gp-on'); gpStep = ''; if (typeof slQuiet === 'function') slQuiet(); if (was === 'fix') gpAcc(null); }
/** (1.87.0) the ways a clip can get its script; with AI hidden no word about AI (Settings: "no AI anywhere") */
const gpKinds = () => GP_K.map(x => x[0] !== 'classic' ? x : [x[0], x[1], x[2], aiHidden() ? 'about a minute'
    : clBeatCan() && (clBeatWant() || eyWant()) ? 'about a minute · small AIs help' : x[3], x[4]]);   // (1.106.0, the user: "thats not AI right?")
function gpCan(k, kind) {
    if (k === 'fun') return cur?.realPath ? '' : 'needs a funscript';
    // (1.125.0) a card can't when neither toy can; `kind` asks for one of its two buttons
    if (!kind) { const a = gpCan(k, 'vibrate'), b = gpCan(k, 'stroke'); return a && b ? a : ''; }
    if (k === 'fix') return !cur?.realPath ? 'needs a funscript' : cur.funVib === true ? 'already for vibrators' : kind === 'stroke' ? 'only makes scripts for vibrators' : '';
    if (k === 'classic' || k === 'hero') return gpMute() ? 'needs sound' : '';   // (1.95.1)
    return '';
}
/** 1.95.1 – nothing to hear in this clip (the sound check says so, or Beat found out): Beat has nothing to follow */
const gpMute = () => !!(cur?.mute || cur?.sndCheck?.silent);
const gpMuteLine = () => !gpMute() ? '' : `<span class="gp-cnote gp-mute">This video has no sound, so Beat has nothing to follow.</span>`;
/** the sound check is back while the cards ask: Beat's card says it before you click it */
function gpHeard(c) { if (cur === c && gpStep === 'pick' && gpMute()) gpRender(); gpCutLook(c); }
/** (1.142.0, TODO 183) another cut of a video that has a Beat (a longer intro, a re-encode, cut shorter): found by its sound
 * once the sound check has read it, offered under the cards. One look per clip and session. */
const gpCuts = new Map();
async function gpCutLook(c) {
    const k = c?.info?.key; if (!k || gpCuts.has(k) || cur !== c || !gpNeeded() || gpMute() || !c.info.video_path) return;
    gpCuts.set(k, null);
    let r = null; try { r = await invoke('other_cut', { videoPath: c.info.video_path, kind: genKind() }); } catch (_) {}
    gpCuts.set(k, r);
    if (r && cur === c && gpStep === 'pick' && !vrOpen) gpRender();
}
function gpCutLine() {
    const r = gpCuts.get(cur?.info?.key); if (!r || vrOpen) return '';
    const s = Math.abs(r.off / 1000), when = s < 0.05 ? 'at the same time' : `${s < 10 ? s.toFixed(1) : Math.round(s)} s ${r.off > 0 ? 'later' : 'earlier'} here`;
    const part = r.covers < 0.97 ? ` · covers ${Math.round(r.covers * 100)} % of this clip` : '';
    return `<div class="gp-cut"><span>Same song as <b class="cz">${esc(r.clip)}</b>, ${when}${part}.</span><button class="s-btn s-btn-ghost" data-cut>Use its Beat here →</button></div>`;
}
async function gpCutUse(b) {
    const c = cur, r = gpCuts.get(c?.info?.key); if (!r) return;
    b.disabled = true; b.textContent = 'Moving it…';
    try {
        const path = await invoke('other_cut_use', { script: r.script, videoPath: c.info.video_path, off: r.off, videoLen: lib.find(x => x.id === c.info.id)?.duration || null });
        gpCuts.delete(c.info.key);
        if (cur !== c) return;
        gpHide(); await vrPut(c, path);
        toast('✓ Its Beat is a draft for this clip now. The other one stays as it is.', 6000);
    } catch (e) { toast(String(e?.message || e), 6000); b.disabled = false; b.textContent = 'Use its Beat here →'; }
}
/** 1.95.1 (TODO 99) – Beat found no sound: what played before plays again, or the cards ask again, with Beat greyed */
function gpNoSound(c) {
    flowEnd(c); c.mute = true;   // (bug hunt F72)
    const had = putBefore(c); if (!had) c.auto = null;
    if (cur !== c) return;
    renderAuto(); renderScriptInfo?.(); auStatus('');
    toast(`No sound in this video, so Beat can’t make a script.${had ? ' The one you have is still here.' : ''}`, 5000);
    if (!had) gpShow();
}
function gpRender() { gpDraw(); gpFit(); }
/** 1.184.0 (the user's pick 3) do the cards fit into the picture? If not, each way becomes a row (.low, gen.css). Measured, because a clip that has
 *  scripts already needs far more room than a new one. Nobody sees the try in between: it's put back before the picture is drawn */
function gpFit() {
    const el = $('#gpick'); if (!el || !el.clientHeight) return;
    el.classList.remove('low'); if (gpStep !== 'fix' && el.scrollHeight > el.clientHeight + 1) el.classList.add('low');
}
function gpDraw() {
    const el = $('#gpick'); if (!el || !cur) return;
    el.classList.remove('gp-row');
    gpAcc(null);
    if (vrOpen && vrHave.length) { el.innerHTML = vrCards(); return; }   // (1.81.0: the cards know what the clip has)
    el.innerHTML = `<span class="gp-q">How should this clip get its script?</span><div class="gp-cards">${gpKinds().map(c => gpCard(c, gpCan(c[0]))).join('')}</div>${gpMuteLine()}${gpCutLine()}`;
}
/* 1.198.1 (TODO 294, the user: "it doesnt remove the draft for stroker when you throw out the draft"): a script made for both toys is two drafts, and
   they are thrown away together. [the first one's file ('' = a Fix that wasn't kept yet), the other toy's, the clip, the way]; kept over a restart,
   and forgotten as soon as one of the two files is gone (exLoad asks here) */
let gpPairs = (() => { try { const l = JSON.parse(localStorage.getItem('st-made-both')); return Array.isArray(l) ? l.filter(Array.isArray) : []; } catch (_) { return []; } })();
function gpPairsKeep() { try { if (gpPairs.length) localStorage.setItem('st-made-both', JSON.stringify(gpPairs)); else localStorage.removeItem('st-made-both'); } catch (_) {} }
function gpPair(a, b, key, way) { if (!b || vrSame(a, b)) return; gpPairs = gpPairs.filter(p => !vrSame(p[1], b)); gpPairs.push([a || '', b, key, way]); gpPairsKeep(); }
function gpPairsTidy() {
    const here = p => exAll.some(d => vrSame(d.path, p)), l = gpPairs.filter(p => here(p[1]) && (!p[0] || here(p[0])));
    if (l.length !== gpPairs.length) { gpPairs = l; gpPairsKeep(); }
}
/** the other toy's draft that was made with this one and still waits; null: none, or it's exported. d.path '' = a Fix that isn't kept yet */
function gpTwin(d) {
    if (!d) return null;
    const waits = x => x && x.key === d.key && x.kind !== d.kind && !x.exported ? x : null, at = p => waits(exAll.find(x => vrSame(x.path, p)));
    for (const [a, b, key, way] of gpPairs) {
        if (key !== d.key || way !== d.way) continue;
        if (d.path && vrSame(b, d.path)) { const x = a ? at(a) : waits(exAll.find(x => x.key === key && x.way === way && x.kind !== d.kind && x.made >= GP_T0)); if (x) return x; }
        else if (a ? vrSame(a, d.path) : !d.path || d.made >= GP_T0) { const x = at(b); if (x) return x; }
    }
    return null;
}
/** …and if it's only being made right now: it isn't made any more. true = there was one */
function gpAlsoStop(key) {
    let was = false;
    if (cur?.info?.key === key && cur.alsoNow) cur.alsoGone = was = true;
    if (cur?.info?.key === key && cur.also) { cur.also = ''; was = true; }
    for (const q of lqQ.filter(q => q.also && q.key === key && (q.state === 'waiting' || q.state === 'running'))) { q.gone = was = true; if (q.state === 'waiting') lqQ = lqQ.filter(x => x !== q); else if (lqCur?.info?.key === key) lqCur.makeCancel = true; }
    if (was) { lqSave(); lqRender(); }
    return was;
}
/** the first one is there: now the other toy's, from the same video. Nothing is opened, what plays goes on */
async function gpAlso(c) {
    const toy = c.also; c.also = ''; if (!toy) return;
    const k = c.info.key, had = c.autoPath || '', row = { ...(lib.find(r => r.key === k) || {}), key: k, id: c.info.id, name: c.info.name, video_path: c.info.video_path, duration: c.info.duration || 0 };
    await exLoad();
    const more = { tile: true, also: true, had, knew: exAll.map(d => d.path), ...(toy === 'stroke' ? { toy } : {}) };
    if (!c.auto?.bar) { if (await lqAdd(row, true, null, null, more)) lqStart(true); return; }
    // (Hero: the beats it read count for both, so you're asked once)
    const params = { ...c.auto, toy, bands: c.bandDb || c.auto.bands || [] }; if (toy === 'stroke') params.stroke2 = true; else delete params.stroke2;
    c.alsoNow = toy; mkAlso();
    try {
        const r = await invoke('autogen_save', { key: k, videoPath: c.info.video_path, name: c.info.name, params, existing: null, videoLen: c.info.duration || null });
        if (c.alsoGone) { await invoke('draft_cancel', { paths: [r.path] }).catch(() => {}); await exLoad(); return; }   // (thrown away meanwhile)
        await lookOfStyle(row, r.path, toy, styleWay(c));
        if (had) await invoke('script_use', { key: k, videoPath: c.info.video_path, path: had });
        vrTile.add(r.path); await exLoad(); gpPair(had, r.path, k, exAll.find(d => vrSame(d.path, r.path))?.way || 'classic'); gpAlsoSay(toy); loadLibrary();
    } catch (e) { toast(`The one for a ${lqFor(toy)} wasn’t made: ${e?.message || e}`, 7000); } finally { c.alsoNow = ''; mkAlso(); }
}
const gpAlsoSay = toy => toast(`The one for a ${lqFor(toy)} is ready too. It waits in export.`, 7000);
function gpPick(k, kind, knew) {
    if (typeof fxKnowN === 'number') fxKnowN++;   // (another pick meanwhile: the one that waits is over)
    if (k === 'fix' && !knew && cur?.realPath && cur.funVib === undefined) { const asked = gpForAsked; fxKnow(() => { gpForAsked = asked; gpPick(k, kind, true); }); return; }
    if (k === 'fix') kind = 'vibrate';   // (1.201.0: Fix only makes scripts for a vibrator)
    if (cur && k !== 'fun') {
        cur.also = '';
        if (kind === 'both') { kind = gpHere(); const o = gpOther(kind); if (!gpCan(k, kind) && !gpCan(k, o)) { cur.also = o; gpForAsked = true; } }
    }
    if (k !== 'fun') { kind = kind || gpHere(); if (gpCan(k, kind) && !gpCan(k, kind === 'stroke' ? 'vibrate' : 'stroke') && !gpForAsked) kind = kind === 'stroke' ? 'vibrate' : 'stroke'; }
    gpForAsked = false;
    const why = gpCan(k, kind);
    if (why) { if (k === 'fix') toast(fxWhyNot() || why, 5000); else toast(`${GP_K.find(x => x[0] === k)[1]} ${why}.`); if (typeof nvGoOff === 'function') nvGoOff(); return false; }
    if (k !== 'fun') { gpFor = kind; pickKind = kind; }   // (1.125.0: what it's made for; autogenFirst and Fix read it)
    if (k === 'fun') { gpSet('st-pick-' + cur.info.key, 'fun'); gpHide(); sclGo('fun'); video().play().catch(() => {}); return; }
    // (1.121.0, feedback 005 point 17, the user: "How would fix script know what the bodies are doing?" / "why is that even a window? A fix
    // script is just converting a script for a stroker into a vibrator script"): no question any more, Fix starts at once and looks itself
    if (k === 'fix') {
        gpGo('fix');
        return;
    }
    // (1.130.2) the first time a kind is picked, what it needs is downloaded first (aiNeed in eyes.js); the cards stay while it asks
    const c = cur;
    if (k === 'hero') { aiNeed('hero', () => { if (cur !== c) return; gpHide(); hdFresh().then(hdPlace); }); return; }   // (1.116.0: first the dot on the ring)
    aiNeed('classic', () => {
        if (cur !== c) return;
        if (vrOpen && vrHave.length) { vrMake(); return; }
        cur.wantHero = false;   // (1.115.0: Beat reads the beat bar first, autogenFirst)
        vrRemember(cur.info.key, cur.script?.path || ''); gpHide(); sclGo('classic', true);
    });
}
function gpGo(k) {
    if (k === 'fix') {
        const open = typeof genFix !== 'undefined' && genFix && fx.key === cur.info.key && fx.src;
        gpHide(); fx.fresh = vrOpen && vrHave.length > 0;   // (1.81.0: a new one beside the one it has)
        fx.freshKey = fx.fresh ? cur.info.key : '';   // (bug hunt F73: … for this clip, this time)
        if (fx.fresh && !open) { fx.key = null; fx.out = null; }   // (1.99.2: a new one starts fresh, it showed the saved one from before and had nothing to export)
        if (open) gpAcc('fix'); else sclGo('fix');
        return;
    }
}

// ---- the draft made here: the foot, and the lock on steamylib
/** 1.184.0 (the user's pick 1, Fable's review: "Exported, and still locked in") one Export ends the lock: every draft the clip had when one of
 *  them went out (path|made) doesn't lock any more. A change makes it a new one, and opening one from its tile (vrDoor) locks again.
 *  gpWent = what plays and where it went, for the line above the video */
const gpFree = new Set(), gpWent = new Map();
function gpOut(d, r) {
    for (const x of exAll) if (x.key === d.key) gpFree.add(exSentKey(x));
    gpFree.add(exSentKey(d)); if (cur?.info?.key === d.key) vrDoor = '';
    const beside = r.how === 'beside', at = exDir ? 'in the folder you picked' : 'next to the clip';
    gpWent.set((beside ? r.out : d.path).toLowerCase(), { w: beside ? 'beside the video' : exHow === 'zip' ? 'as one zip' : at, k: beside ? '' : exSentKey(d) });
}
/** "beside the video", '' = it didn't go out since the start, or it was changed since */
function gpWentTo() {
    const p = cur?.script?.path, w = p && gpWent.get(p.toLowerCase()); if (!w) return '';
    const d = w.k && exAll.find(x => vrSame(x.path, p)); return d && exSentKey(d) !== w.k ? '' : w.w;
}
/** the draft of the clip that plays, made in this session (null: none, or one from before – nothing locks then) */
function gpDraft() {
    if (!cur?.info || typeof exAll === 'undefined') return null;
    const l = exAll.filter(d => d.key === cur.info.key && !d.exported && (d.path === vrDoor || d.made >= GP_T0 && !vrTile.has(d.path) && !gpFree.has(exSentKey(d)))), now = vrOld ? vrKeep?.path : cur.script?.path;
    return l.find(d => vrSame(d.path, now)) || l[0] || null;   // (1.178.0: of two, one per toy, the one that plays)
}
function gpFoot() {
    const f = $('#gen-foot'); if (!f) return;
    const d = gpDraft(), fix = gpInFix(), fd = fix && fxDraft(), open = fix && !fx.saved && fxDone(), held = !!gpOpen();
    f.classList.toggle('hidden', fix ? !(fd || open) : !d);
    for (const v of ['lib', 'play']) tbLock(v, 'locked-draft', held, 'Export the new script or throw it away first');
    // (1.77.0, the user's pick 7: the head says it already, so the foot only speaks in Fix, which has no head)
    // (1.99.1: the line above the buttons says where Fast export puts it, before the click)
    // (1.126.0, the user: "and why do i still see this?" – export has its popup since 1.122.0: one filled Export opens it, Fast export and its line are gone)
}
/** Fix's sidebar shows a finished Fix of this clip */
const gpInFix = () => typeof genFix !== 'undefined' && genFix && !!fx.out && !!cur && fx.key === cur.info.key;
async function gpExport(d) {
    if ((!d || d.way === 'fix') && gpInFix()) { d = await fxKeep(); if (!d) return; }   // (1.77.0: a Fix is kept as a draft first)
    await vrBack(); d = d || gpDraft(); if (!d) return;
    exPopOpen(d);   // (1.122.0, TODO 136: the popup under the export button, this script picked)
}
/** 1.99.1 Fast export: out it goes, the way export remembers, then back to the library */
let gpFasting = false;
async function gpFast() {
    if (gpFasting || auFlow || !cur) return;
    const c = cur, b = $('#gf-fast'), was = b.textContent; gpFasting = true; b.textContent = 'Exporting…'; $('#gen-foot').inert = true;
    try {
        let d = null;
        if (gpInFix()) { d = await fxKeep(); if (!d) return; }
        else {
            // (a change from a moment ago is drawn and saved first, or the file would miss it)
            await vrBack(); for (let i = 0; c.tuning && i < 100; i++) await new Promise(r => setTimeout(r, 80));
            clearTimeout(autoSaveT); await c.saving?.catch(() => {});
            if (c.dirty && c.autoPath) await autoSave(false, true);
            await exLoad(); d = gpDraft();
        }
        if (!d || cur !== c) return;
        const r = await exFast(d.path); if (!r) return;
        toast('✓ Exported, ' + $('#gf-what').textContent.replace(/^.*Fast export: /, '') + ' ', 8000);
        const o = document.createElement('button'); o.className = 's-btn t-undo'; o.textContent = 'Open folder'; o.onclick = () => { $('#toast').classList.add('hidden'); invoke('export_reveal', { path: r.out }).catch(fail); };
        $('#toast').append(o);
        gpFasting = false; $('#gen-foot').inert = false; gpFoot(); show('lib');   // (1.100.1, the user: "it should go back directly to lib once i press the fast export button")
    } finally { gpFasting = false; b.textContent = was; $('#gen-foot').inert = false; gpFoot(); glFoot(); }
}
let gpGoing = false;
/** 1.170.0 (TODO 214): it says so at once, and it no longer reads the whole library again before the clip comes back (that was the 5 seconds) */
async function gpCancel(d) {
    if (gpGoing) return; gpGoing = true; stageBusy('Throwing the draft away…');
    try { await gpCancelNow(d); } finally { gpGoing = false; if ($('#stage-busy-t').textContent === 'Throwing the draft away…') stageBusy(null); }
}
async function gpCancelNow(d) {
    await vrBack(); d = d || gpDraft(); if (!d) return;
    if (cur?.dirty && vrSame(cur.autoPath, d.path)) await autoSave(false, true).catch(() => {});   // (1.184.0: Undo brings back what you saw, the last change too)
    const back = await autoLetGo(d.key);   // (1.73.0: a change still waiting to be saved would write the draft again)
    gpAlsoStop(d.key); const twin = gpTwin(d), paths = [d, twin].filter(Boolean).map(x => x.path), pair = twin && gpPairs.find(p => paths.some(x => vrSame(x, p[1])));   // (1.198.1: the other toy's goes along)
    const kept = await gpKeep(d, paths); if (kept) kept.pair = pair;
    const n = await invoke('draft_cancel', { paths }).catch(e => { toast(String(e)); return 0; });
    if (!n) { back(); return; }
    loadLibrary();   // (1.199.0, TODO 298, the user: "it takes like 5 seconds for it to disappear from the thumbnail") the list as it is now; the long look through the folders comes after
    const had = d.way !== 'fix' && await vrRestore(d.key, d.video);   // (1.81.0: the one from before plays again)
    await exLoad();
    const id = cur?.info?.id; if (id != null) { await openVideo({ id }); }
    gpFoot(); resync(true);   // (1.71.0: steamylib's tile forgets the cancelled draft)
    gpThrown(kept, had ? 'The one from before plays again.' : '');
}
/** 1.184.0 (the user's pick 4, with the Undo) what goes with this draft is remembered for 12 seconds, in memory only (keeper.rs `keep`), with what
 *  the window kept for the clip (Hero's places, what played before). null = no Undo then, throwing away still works */
async function gpKeep(d, paths = [d.path]) {
    const id = await invoke('draft_keep', { key: d.key, paths }).catch(() => 0); if (!id) return null;
    const mem = {}; try { for (const p of HD_PER) { const v = localStorage.getItem(p + d.key); if (v != null) mem[p + d.key] = v; } } catch (_) {}
    return { id, d, mem, feel: feelKept()[d.key] || null };
}
function gpThrown(k, more = '') {
    const say = `<b>${k?.pair ? 'Both drafts' : 'Draft'} thrown away.</b> ${more || (cur?.realPath ? 'Your handmade script and the video are untouched.' : 'The video is untouched.')}`;
    if (k) toastDo(say, 'Undo', () => gpBack(k), 10000); else { toastDo(say, '', () => {}, 5000); $('#toast .t-undo')?.remove(); }
}
async function gpBack(k) {
    if (gpGoing) return; gpGoing = true; const { d } = k;
    try {
        await invoke('draft_back', { id: k.id });
        try { for (const [n, v] of Object.entries(k.mem)) localStorage.setItem(n, v); } catch (_) {} if (k.feel) feelKeep(d.key, k.feel);
        if (k.pair) { gpPairs.push(k.pair); gpPairsKeep(); }
        await exLoad(); await loadLibrary();
        const r = lib.find(x => x.key === d.key) || lib.find(x => x.video_path === d.video), here = cur?.info?.key === d.key && $('#v-fun')?.classList.contains('on') && !inVibe;
        if (r && here) { await nvDraft(r, d.path); toast(k.pair ? 'Both drafts are back' : 'Your draft is back', 3000); } else toast(k.pair ? 'Both drafts are back. They wait on their clip in the library' : 'Your draft is back. It waits on its clip in the library', 4000);
        gpFoot();
    } catch (e) { fail(e); } finally { gpGoing = false; }
}
/** 1.80.1 (the user: "i should not be able to go back when i generated a fix script for a handmade clip"): the script that still waits
 *  for Export or Cancel – a draft made here, or a Fix that isn't kept yet. Every lock asks this one place; null = free to go */
function gpOpen() {
    if (!cur?.info) return null;
    const fresh = gpInFix() && !fx.saved && !!fxDone(), d = gpDraft();
    return fresh || d ? { d, fresh } : null;
}
/** what goes when this one is thrown away: the other toy's too? (d null = a Fix that isn't kept yet) */
const gpBothGo = d => !!gpTwin(d || (gpInFix() && !fx.saved ? { path: '', key: cur.info.key, way: 'fix', kind: fx.to, made: 0 } : null));
/** the one question before you leave it. true = go on (nothing waits, or it was cancelled) */
let gpAsking = null;
async function gpLeaveOk() {
    const o = gpOpen(); if (!o) return true;
    if (gpAsking) return false;
    // (1.184.0, the user's pick 4: what it is, what each answer does, and throwing it away far from the other two)
    gpAsking = askPop({ title: 'This script is still a draft', body: `<p><b>Export</b> puts it ${exHow === 'beside' ? 'beside your video' : exHow === 'zip' ? 'into a zip' : 'into your folder'}. ${o.fresh ? 'Throwing it away closes this Fix, your own funscript stays.' : 'Throwing it away deletes it for good.'}${gpBothGo(o.fresh ? null : o.d) ? ' The one for your other toy, made with it, goes too.' : ''}</p>`,
        btns: [['cancel', 'Throw it away', 0, 'far'], ['keep', 'Keep working'], ['export', 'Export →', 1]] });
    let v; try { v = await gpAsking; } finally { gpAsking = null; }
    if (v === 'export') { gpExport(o.fresh ? null : o.d); return false; }
    if (v === 'cancel') { await (gpInFix() ? fxCancel() : gpCancel(o.d)); return !gpOpen(); }
    return false;
}
/** steamylib and vibe stay shut until then, whichever button leads there (`show` asks here). true = it asks, don't go yet */
function gpHolds(v) {
    if (v !== 'lib' && v !== 'play' || inVibe || !gpOpen()) return false;
    gpLeaveOk().then(ok => { if (ok) show(v); });
    return true;
}
function bindPick() {
    const el = $('#gpick'); if (!el) return;
    new ResizeObserver(gpFit).observe(el);
    el.addEventListener('dblclick', e => e.stopPropagation());   // (bug hunt U4, with the look at `gpHidAt` in the player)
    el.addEventListener('click', e => {
        const cu = e.target.closest('[data-cut]'); if (cu) { gpCutUse(cu); return; }
        const v = e.target.closest('[data-v]'); if (v) { vrUse(v.dataset.v); return; }
        const ol = e.target.closest('[data-older]'); if (ol) { vrAll.add(ol.dataset.older); gpRender(); return; }
        const nw = e.target.closest('[data-new]'); if (nw) { gpForAsked = true; gpPick(nw.dataset.new, nw.dataset.for); return; }
        const has = e.target.closest('.gp-has'); if (has) { if (has.classList.contains('off')) gpPick(has.dataset.c); return; }
        const fr = e.target.closest('.gp-for [data-for]'); const c = e.target.closest('.gp-card');
        if (c && fr) { if (!c.classList.contains('picked')) { gpForAsked = true; gpPick(c.dataset.k, fr.dataset.for); } return; }
        if (c) { if (!c.classList.contains('picked')) gpPick(c.dataset.k); return; }
        if (e.target.closest('[data-back]')) { if (typeof genFix !== 'undefined' && genFix && gpStep === 'fix') { gpHide(); gpAcc('fix'); return; } gpStep = 'pick'; gpRender(); return; }
        const g = e.target.closest('[data-go]'); if (g) gpGo(g.dataset.go);
    });
    // (bug hunt U2) asked first when a draft goes for good with it (Fix with nothing made just now only closes: no question)
    $('#gf-cancel').onclick = async () => {
        const fixNew = gpInFix() && (() => { const d = fxDraft(); return d && d.made >= GP_T0; })();
        const both = gpBothGo(gpInFix() ? (fixNew ? fxDraft() : null) : gpDraft());
        if ((gpInFix() ? fixNew || both : !!gpDraft()) && !await askDrafts(both ? 2 : 1, gpInFix() ? 'fixed version' : 'draft', true)) return;
        return gpInFix() ? fxCancel() : gpCancel();
    };
    $('#gf-edit').onclick = async () => { if (gpInFix() && !(await fxKeep())) return; await vrBack(); enDirect(); };
    $('#gf-export').onclick = () => gpExport(); $('#gf-fast').onclick = gpFast;
    setInterval(gpFoot, 1500);
}

// ---- (1.116.0, TODO 133) Hero: the user places a dot on the beat bar's ring, Hero reads only inside it
// The user, 2026-12-15: "Have the user place the dot, and then we can see for ourself if it is correct, maybe even be able
// to shift the whole script time line to match the cockhero" → picked A + B: a slider in the sidebar and the beats under
// the video to drag. The dot is kept per clip (`st-hero-spot-<key>`: x, y, size as parts of the picture, px = its size here)
/** (1.175.0, the user: "let 'fade' be the standard hit shape") `HERO_SHAPES` in autoscript.rs, 4 = fade. In a script without the word it's still a Block, as before */
const HERO_SHAPE = 4;
// (1.190.0: *Use these for every Hero script* is Hero's ★ style now, gen-styles.js; the old switch moved over in styMove)
const hdGet = key => { try { return JSON.parse(localStorage.getItem('st-hero-spot-' + key) || 'null'); } catch (_) { return null; } };
const hdSet = (key, s) => { try { localStorage.setItem('st-hero-spot-' + key, JSON.stringify(s)); } catch (_) {} };
/** (1.117.6, the user: "i have the script deleteed, why is the dot placement and timing saved?") the dots live only as long as
 *  a Hero script of this clip does: none left (deleted, cancelled), Hero starts with an empty picture */
async function hdFresh() {
    const c = cur; if (!c || c.hdStay) return;   // (1.176.0: a Hero you stopped halfway)
    const l = await vrGet(c.info, null);
    if (cur === c && !l.some(s => s.way === 'hero')) try { for (const w of ['spot', 'ok']) localStorage.removeItem(`st-hero-${w}-` + c.info.key); } catch (_) {}
}
/** …and right away when the library hears of it: a clip in the list without a Hero script forgets its dots (not the open clip
 *  while Hero is being made or plays) */
const HD_PER = ['st-hero-spot-', 'st-hero-ok-', 'st-before-', 'st-pick-', 'st-follows-', 'st-blind-', 'st-bar-'];
function hdSweep() {
    try {
        if (!lib.length) return;   // (nothing scanned yet: nothing is "gone")
        const rows = new Map(lib.map(r => [r.key, r])), open = cur?.info?.key;
        for (const s of Object.keys(localStorage)) {
            const pre = [...HD_PER, 'st-tab-'].find(p => s.startsWith(p)); if (!pre) continue;
            if (pre === 'st-tab-') { localStorage.removeItem(s); continue; }   // (1.151.5: nothing read it any more)
            const key = s.slice(pre.length), r = rows.get(key);
            if (key === open && (!r || !pre.startsWith('st-hero-') || auFlow || cur.wantHero || cur.hdStay || hdEl)) continue;   // (the open clip: only while Hero is placed or made)
            // (1.117.6, the user: "remove the things it saved with my billion saves") a clip that isn't in the library any more forgets
            // everything; one without a Hero script its dots, one without any steamyscript what played before
            const ks = r ? kindsOfRow(r) : null;
            if (!r || pre.startsWith('st-hero-') && !ks.has('hero') || pre === 'st-before-' && !['beat', 'hero', 'fix', 'pro', 'joi'].some(k => ks.has(k))) localStorage.removeItem(s);
        }
        // (1.173.0, new bug 11) the censored windows of clips that are gone (without one the whole picture stays covered)
        const wins = S?.censor?.wins, lost = wins ? Object.keys(wins).filter(k => k !== open && k !== cur?.info?.video_path && !rows.has(k) && !lib.some(r => r.video_path === k)) : [];
        if (lost.length) { S.censor.wins = Object.fromEntries(Object.entries(wins).filter(([k]) => !lost.includes(k))); save(); }
    } catch (_) {}
}
let hdEl = null;
function hdOff() { document.body.classList.remove('hd-placing', 'hd-aim'); const was = !!hdEl; hdEl?._bye?.(); hdEl?.remove(); hdEl = null; if (was) { npKind(); slStage(); drawHeat(); tbmSync(); exTabSync(); } }
/** Hero's steps, from its card on until the script is made: only Hero counts (not a look at a finished one) */
const hdSteps = () => !!hdEl && document.body.classList.contains('hd-placing');
/** where on the video's own picture a point of the window is (the picture sits inside the player with bars around it) */
function hdPic(cx, cy) {
    const v = video(), r = v.getBoundingClientRect(), vw = v.videoWidth || 16, vh = v.videoHeight || 9;
    const s = Math.min(r.width / vw, r.height / vh), ox = r.left + (r.width - vw * s) / 2, oy = r.top + (r.height - vh * s) / 2;
    return { x: (cx - ox) / (vw * s), y: (cy - oy) / (vh * s), ph: vh * s };
}
/** (1.117.0, the user: "The complete bar changes position at 1:14" · "something can happen quite often" · "a thing to be done
 *  before the script plays") one dot per part of the video, each from its time on: `[{from, x, y, size, px}]`, the first from 0.
 *  An older clip kept one dot without a time */
const hdAll = key => { const v = hdGet(key); return !v ? [] : Array.isArray(v) ? v : [{ ...v, from: 0 }]; };
const hdAt = (parts, ms) => { let k = 0; parts.forEach((p, i) => { if (p.from <= ms + 1) k = i; }); return k; };
// (1.163.0: hdPlace, Hero's questions on the video, and the list of places live in heroask.js)
/** the sidebar's Hero part: shown for a steamyheroscript */
function hdSide() {
    const sec = $('#hd-sec'); if (!sec) return;
    const on = !!cur?.auto?.bar && !oldScript();
    sec.classList.toggle('hidden', !on); $('#fun-studio')?.classList.toggle('is-hero', on);   // (1.116.1: Beat's own cards hide, Hero is only the beats)
    hdPlaces();   // (1.163.0: where Hero looks, above it)
    { const sty = $('#pc-feels'), pl = $('#hd-places'); if (pl && sty && !sty.closest('#gen-fix') && sty.nextElementSibling !== pl) sty.after(pl); }   // (1.197.0: the style, then where Hero looks, then the one list)
    hgSide();   // (1.192.0: How strong, herosec.js)
    if (!on) return;
    const sh = Math.round(cur.auto.hero_shift || 0), r = $('#hd-sh'), s = (sh > 0 ? '+' : '') + sh + ' ms';
    if (r && +r.value !== sh) r.value = sh;
    if (r) r.style.setProperty('--p', (sh + 300) / 6 + '%');
    $('#hd-sh-v').textContent = s; $('#hd-sh-e').textContent = s;
    const w = Math.round(cur.auto.hero_width || 40), wr = $('#hd-w');   // (1.116.3: how thick each hit is)
    if (wr && +wr.value !== w) wr.value = w;
    if (wr) wr.style.setProperty('--p', (w - 20) / 2.8 + '%');
    $('#hd-w-v').textContent = w + ' ms' + (hgW(cur.auto) ? ' · section 1' : '');
    $$('#hd-shape [data-v]').forEach(b => b.classList.toggle('on', +b.dataset.v === (cur.auto.hero_shape || 0))); osDraw();
    firstMark();
    { const a = cur.auto, m = $('#hd-more'); m.classList.toggle('hidden', !a.hero_more || a.toy === 'stroke');   // (1.131.0: a Hero made since then)
      for (const el of $$('#fun-studio [data-hm]')) { const w = el.dataset.hm; el.classList.toggle('s-on', w === 'edge' ? !!a.edge : !(a.plain || []).includes(w)); } }
    { const a = cur.auto, n1 = (a.hero_add || []).length, n2 = (a.hero_drop || []).length;
      $('#hd-mine-n').textContent = n1 || n2 ? `＋ ${n1} · − ${n2}` : 'nothing yet';
      $$('#hd-plays button').forEach(x => x.classList.toggle('on', +x.dataset.v === (a.hero_plain ? 1 : 0)));
      $('#hd-undo').disabled = !cur.hdHist?.length; $('#hd-orig').disabled = !n1 && !n2; }
}
function hdShift(v) {
    if (!cur?.auto?.bar) return;
    cur.auto.hero_shift = clamp(Math.round(v / 10) * 10, -300, 300);
    hdSide(); autoTune();
}
// ------------------------------------------------------------------ 1.123.0 – + and − on Hero's line (TODO 141, idea 006, the user: "While you hover
// over the script timeline there will be a "+" symbol over the vertical line ... the plus turns into a minus when the vertical line is currently
// inside a spike"; picked way 1, one line with ghosts, "but the massive ass round plus is ugly as fuck, it needs to be cleaner. Maybe a square
// and a similiar color pallette as the script waves?"). Your hits and the beats you took out are kept in the script's settings
// (hero_add / hero_drop, bar time before hero_shift), so how Hero made it stays with it and goes when the script goes.
const hdEdits = a => JSON.stringify([a?.hero_add || [], a?.hero_drop || [], !!a?.hero_plain]);
/** (bug hunt F80) the bar's beats that really play. A bar read before 1.151.0 (not `strong`) loses its lone beats when the script
 *  is written (autoscript.rs `no_lone_beats`); the window counted and drew them all, so ＋/− and the ticks showed beats the
 *  script doesn't play. Rust is asked which ones it keeps (once per bar), so the two can't drift apart */
const hdKeptOf = new WeakMap();
function hdKept(b) {
    if (b.strong || b.beats.length < 8 || typeof invoke !== 'function') return b.beats;
    const k = hdKeptOf.get(b); if (k && k.n === b.beats.length) return k.list || b.beats;
    hdKeptOf.set(b, { n: b.beats.length, list: null });
    invoke('hero_kept', { beats: b.beats, strong: false }).then(list => {
        if (!Array.isArray(list)) return;
        hdKeptOf.set(b, { n: b.beats.length, list }); if (cur?.auto?.bar === b && list.length !== b.beats.length) hdSide();
    }).catch(() => {});
    return b.beats;
}
/** the beats that play: the bar's, without what you took out, with what you added (autoscript.rs hero_beats) */
function hdYours(b, a, plain = a.hero_plain) {
    const add = a.hero_add || [], drop = a.hero_drop || [], beats = hdKept(b);
    if (plain || (!add.length && !drop.length)) return beats;
    return beats.filter(t => !drop.some(d => Math.abs(t - d) < 1)).concat(add.filter(t => t >= 0)).sort((x, y) => x - y);
}
const hdCore = (a, t) => { const w = Math.min(400, Math.max(20, t != null && hgThick(t, a) || a.hero_width || 40)); return a.hero_shape === 2 ? Math.max(60, w * 2) : w; };
/** where the white line stands: a hit there (−) or not (＋) */
function hdUnder() {
    const a = cur?.auto, b = a?.bar; if (!b) return null;
    const x = video().currentTime * 1000 - (a.hero_shift || 0), near = t => x >= t - 40 && x <= t + (Math.abs(x - t) < 900 ? hdCore(a, t) : 0) + 40;
    const y = hdYours(b, a, false).filter(near).sort((p, q) => Math.abs(p - x) - Math.abs(q - x))[0];
    return { x, y, ghost: y == null ? (a.hero_drop || []).find(near) : undefined };
}
function hdToggle() {
    const a = cur?.auto, u = hdUnder(); if (!u || auFlow || oldScript()) return;
    (cur.hdHist ||= []).push(hdEdits(a));
    if (a.hero_plain) a.hero_plain = false;   // (a change always plays yours)
    if (u.y != null) { if ((a.hero_add || []).some(t => Math.abs(t - u.y) < 1)) a.hero_add = a.hero_add.filter(t => Math.abs(t - u.y) >= 1); else a.hero_drop = [...(a.hero_drop || []), u.y]; }
    else if (u.ghost != null) a.hero_drop = a.hero_drop.filter(t => t !== u.ghost);
    else a.hero_add = [...(a.hero_add || []), Math.round(u.x)];
    if (!a.hero_add?.length) delete a.hero_add; if (!a.hero_drop?.length) delete a.hero_drop;
    hdSide(); autoTune();
}
function hdSetEdits(s) { const [add, drop, plain] = JSON.parse(s), a = cur.auto; delete a.hero_add; delete a.hero_drop; delete a.hero_plain; if (add.length) a.hero_add = add; if (drop.length) a.hero_drop = drop; if (plain) a.hero_plain = true; hdSide(); autoTune(); }
// B: the beats Hero read, under the video on the script line; drag them sideways to move the whole line
let hdDrag = null;
function hdTicks() {
    const host = $('#sv-osd')?.parentElement; if (!host) return;
    let el = $('#hd-ticks');
    const b = cur?.auto?.bar, on = !!b && !oldScript() && $('#v-fun')?.classList.contains('on') && !inVibe;
    if (!on) { el?.classList.add('hidden'); $('#hd-pm')?.classList.add('hidden'); return; }
    if (!el) {
        el = document.createElement('div'); el.id = 'hd-ticks'; el.title = 'Drag to move the whole line earlier or later'; host.appendChild(el);
        el.addEventListener('pointerdown', e => { hdDrag = { x: e.clientX, s: cur?.auto?.hero_shift || 0 }; el.setPointerCapture(e.pointerId); e.stopPropagation(); });
        el.addEventListener('pointermove', e => { if (!hdDrag || !cur?.auto?.bar) return; cur.auto.hero_shift = clamp(Math.round((hdDrag.s + (e.clientX - hdDrag.x) / el.clientWidth * svSpan) / 10) * 10, -300, 300); hdSide(); });
        el.addEventListener('pointerup', () => { if (hdDrag) { hdDrag = null; hdShift(cur?.auto?.hero_shift || 0); } });
        const pm = document.createElement('button'); pm.id = 'hd-pm'; pm.className = 'hd-pm'; pm.setAttribute('aria-label', 'Add a hit here'); host.appendChild(pm);
        for (const ev of ['pointerdown', 'mousedown']) pm.addEventListener(ev, e => e.stopPropagation());
        pm.addEventListener('click', e => { e.stopPropagation(); hdToggle(); });
    }
    { const pm = $('#hd-pm'), u = hdUnder(), minus = u?.y != null, w = el.clientWidth;
      if (pm) { pm.textContent = minus ? '−' : '＋'; pm.classList.toggle('minus', minus); pm.setAttribute('aria-label', minus ? 'Take this hit out' : 'Add a hit here'); pm.style.left = Math.round(w * .3) + 'px'; pm.classList.remove('hidden'); } }
    el.classList.remove('hidden');
    const now = video().currentTime * 1000, from = now - svSpan * .3, to = now + svSpan * .7, W = el.clientWidth, sh = cur.auto.hero_shift || 0;
    const a = cur.auto, plays = hdYours(b, a), add = a.hero_add || [], drop = a.hero_drop || [];
    const ghosts = a.hero_plain ? add : drop, isAdd = t => !a.hero_plain && add.some(x => Math.abs(x - t) < 1);
    const at = t => ((t + sh - from) / (to - from) * W).toFixed(1);
    let lo = 0, hi = plays.length; while (lo < hi) { const m = (lo + hi) >> 1; if (plays[m] + sh < from) lo = m + 1; else hi = m; }
    let s = '';
    for (let i = lo; i < plays.length && plays[i] + sh <= to; i++) s += `<i${isAdd(plays[i]) ? ' class="a"' : ''} style="left:${at(plays[i])}px"></i>`;
    for (const g of ghosts) if (g + sh >= from && g + sh <= to) s += `<i class="g" style="left:${at(g)}px"></i>`;
    s += `<em>${sh > 0 ? '+' : ''}${Math.round(sh)} ms · drag to line up</em>`;
    if (el._s !== s) { el.innerHTML = s; el._s = s; }
}
everyFrame(() => !!cur?.auto?.bar && !inVibe && $('#v-fun').classList.contains('on'), hdTicks);
// (1.183.2, TODO 231: since 1.116.0 this stood inside hdTicks by mistake. The buttons were connected again with every picture, on every tab, and Hero's
// list got one more listener each time: after an hour a click there was heard 216,000 times, 0.1 s, and adding them cost 3 % of a thread)
// the sidebar's buttons (the page is read in before this file runs; parts.js)
whenRead(function hdWire() {
    const r = $('#hd-sh'); if (!r) return setTimeout(hdWire, 500);
    r.oninput = () => { if (cur?.auto?.bar) { cur.auto.hero_shift = +r.value; hdSide(); } };
    r.onchange = () => hdShift(+r.value);
    $('#hd-m').onclick = () => hdShift((cur?.auto?.hero_shift || 0) - 10);
    $('#hd-p').onclick = () => hdShift((cur?.auto?.hero_shift || 0) + 10);
    $('#hd-0').onclick = () => hdShift(0);
    const w = $('#hd-w');
    w.oninput = () => { if (cur?.auto?.bar) { cur.auto.hero_width = +w.value; hdSide(); } };
    w.onchange = () => { if (cur?.auto?.bar) { cur.auto.hero_width = +w.value; hdSide(); autoTune(); } };
    hqBind();
    $$('#fun-studio [data-hm]').forEach(x => x.onclick = e => {   // (1.131.0, TODO 187 picks 1, 2, 3)
        const el = e.currentTarget, a = cur?.auto; e.preventDefault(); if (!a?.bar || auFlow) return;
        const w = el.dataset.hm;
        if (w === 'edge') a.edge = !a.edge; else { const l = new Set(a.plain || []); if (l.has(w)) l.delete(w); else l.add(w); a.plain = [...l]; }
        hdSide(); autoTune();
    });
    $$('#hd-plays button').forEach(x => x.onclick = () => { if (!cur?.auto?.bar) return; if (+x.dataset.v) cur.auto.hero_plain = true; else delete cur.auto.hero_plain; hdSide(); autoTune(); });
    $('#hd-undo').onclick = () => { const h = cur?.hdHist; if (cur?.auto?.bar && h?.length) hdSetEdits(h.pop()); };
    $('#hd-orig').onclick = () => { if (!cur?.auto?.bar) return; (cur.hdHist ||= []).push(hdEdits(cur.auto)); hdSetEdits('[[],[],false]'); };
    // (1.120.0, the user: "Is it possible to have more option for the script peaks?" + their drawing of three shapes)
    $$('#hd-shape [data-v]').forEach(b => b.onclick = () => { if (cur?.auto?.bar) { cur.auto.hero_shape = +b.dataset.v; hdSide(); autoTune(); } });
}, 0);
