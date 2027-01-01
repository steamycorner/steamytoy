'use strict';
// 1.68.0 – 06 steamyexport (Idea 3, the user's pick C2, 2026-12-11: "the only place a script lands in your folders"). Every script
// steamygen makes (Beat, Pro, JOI, Fix) waits here as a draft – it plays from steamytoy's own folder – until you export it:
// beside the video under the name every player finds, as a folder with the clip, or as a zip. A file already there is never
// written over without an answer (Keep both · Replace → the recycle bin · Skip). steamytoy's mark always stays inside the
// script, with one calm hint about EroScripts (the user: "Keep mark + hint"). Code: cmd/export.rs.
let exAll = [], exPick = new Set(), exHow = 'beside', exRepl = new Set(), exBusy = false;
// 1.80.1 (the user: "is there no option to export the clip inside a completely seperate folder?") – A folder asks where right away;
// exPack: that folder, remembered, for A folder and A zip · exLone: the one for Only the script, remembered too (1.83.0)
// 1.74.0 (C2 as drawn) – exDir: the folder picked for the way that's on ('' = next to the clip) · exJust: what went
// out beside its video this session – its row stays, greyed, "exported just now"
const exKept = k => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
// 1.89.1 (the user: "It doesn't remember my selection for the video export.") – the way is remembered too (st-ex-how), with its folder, for
// the next draft and after a restart · exGone: that folder isn't there right now – it says so and asks, it never goes another way by itself
let exLone = exKept('st-ex-only'), exPack = exKept('st-ex-pack'), exDir = '', exGone = false, exJust = [];
const exDirOf = how => how === 'beside' ? '' : how === 'only' ? exLone : exPack;
{ const h = exKept('st-ex-how'); if (['only', 'folder', 'zip'].includes(h)) exHow = h; exDir = exDirOf(exHow); }
const exKeepHow = () => { try { localStorage.setItem('st-ex-how', exHow); } catch (_) {} };
// (1.127.0, TODO 140, the user: "I wanted to have the option to either export a steamyscript or a funscript or both") what goes out
const EX_FORM = [['fun', 'Funscript', 'for every player and uploads'], ['steamy', 'steamyscript', 'everything steamytoy knows'], ['both', 'Both', 'side by side']];
let exForm = ['steamy', 'both'].includes(exKept('st-ex-form')) ? exKept('st-ex-form') : 'fun';
function exSetForm(f) { exForm = f; try { localStorage.setItem('st-ex-form', f); } catch (_) {} exPopDraw(); }
/** the file name(s) a draft goes out as, for the way it's exported */
const exNames = (d, beside) => { const st = d.starget || `${d.clip}.steamyscript`, f = beside ? (d.beside || d.target) : d.target, s = st;
    return exForm === 'steamy' ? s : exForm === 'both' ? `${s} + ${f}` : f; };
/** (1.185.0) what the popup writes: the file, never over one that's there unless you picked that in the popup */
function exGoes(d) {
    const p = d.pack || {}, there = (exHow === 'beside' || exHow === 'only') && !exNoDir() && d.there, over = there && (exHow === 'only' && d.there.ours || exRepl.has(d.path));
    return there && !over ? exNames(d, true) : exHow === 'zip' ? p.zip || `${d.clip}.zip` : exHow === 'folder' && exForm === 'fun' ? p.script || d.target : exNames(d);
}
// 1.97.4 – Only the script, into a folder, and no folder picked yet: the way stays picked, Export asks for the folder
const exNoDir = () => exHow === 'only' && !exLone;
const exReal = () => exAll.filter(x => !x.just);
const exOddOk = new Set();
// [short name, colour, the script's word]
const EX_K = { classic: ['Beat', '#9b6bff', 'steamybeatscript'], pro: ['Pro', '#ffb547', 'steamyproscript'], joi: ['JOI', '#ff2d5e', 'steamyjoiscript'], fix: ['Fix', '#5ee6a0', 'steamyfixscript'], hero: ['Hero', '#ff2d5e', 'steamyheroscript'] };
const exK = d => EX_K[d.way] || EX_K.classic;

async function exLoad() {
    // (bug hunt F66) a list that couldn't be read says so; before it looked like "nothing waits here"
    try { exAll = await invoke('drafts_list', { dir: exDir || null }); } catch (e) { exAll = []; toast('The drafts couldn’t be read: ' + String(e), 6000); }
    const at = exDir, gone = !!at && !(await invoke('paths_are_dirs', { paths: [at] }).catch(() => [true]))[0]; if (at === exDir) exGone = gone;
    exJust = exJust.filter(j => !exAll.some(d => d.path === j.path));   // (a new draft took that place)
    exAll.push(...exJust); gpPairsTidy();
    nvDrafts();   // (1.81.0: steamylib's tiles show the drafts)
    return exAll;
}
const exLibRow = d => d.just && d.id != null ? libById(d.id) : d.video ? libByPath(d.video) : null;
/** a name every player and the Handy can read: accents off, the odd characters out */
const exClean = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|[#%&+{}\[\];~'`]/g, ' ').replace(/\s+/g, ' ').trim();
function exMade(s) {
    const d = new Date(s * 1000), ago = Date.now() / 1000 - s, h = d.getHours();
    if (ago < 600) return 'made just now';
    if (ago < 20 * 3600 && h < 7) return 'made overnight';
    if (new Date().toDateString() === d.toDateString()) return `made today, ${d.toTimeString().slice(0, 5)}`;
    return `made ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}
const exThumb = d => { const r = exLibRow(d); return r?.thumb_path ? `<img src="${fileSrc(r.thumb_path)}" alt="" draggable="false" loading="lazy">` : ''; };
const exKind = d => d.kind === 'vibrate' ? 'vibrator' : 'stroker';

/** one draft goes out, the way that's picked (Export here, and Fast export in gen: both write the same files) */
async function exWrite(d, there = 'keep') {
    await lookFlush();   // (1.169.0: the helper goes out with it)
    const r = await invoke('draft_export', { path: d.path, how: exHow === 'only' ? 'beside' : exHow, there, dir: exDir || null, form: exForm });
    // (beside its video the draft is done and leaves the list: its row stays for this session, greyed)
    exRepl.delete(d.path); if (!r.skipped) vrRemember(d.key, '');
    if (!r.skipped && r.how === 'beside' && cur?.info?.key === d.key) {   // (the clip that's open: its script lives beside it now)
        if (vrSame(cur.autoPath, d.path)) cur.autoPath = r.out;
        if (vrSame(cur.script?.path, d.path)) cur.script.path = r.out;
        if (vrSame(cur.realPath, d.path)) cur.realPath = r.out;
        if (d.way === 'fix') funPickKeep(d.key, r.out);   // (1.99.2: it goes on playing, also after a handmade one was picked before)
        if (d.way === 'fix' && vrSame(fx.src?.fixed, d.path)) fx.src.fixed = r.out;
    }
    if (!r.skipped && r.how === 'beside') exJust.push({ ...d, just: true, id: exLibRow(d)?.id, exported: ['beside', r.out, Date.now() / 1000], there: null, odd: '' });
    if (!r.skipped && typeof gpOut === 'function') gpOut(d, r);   // (1.184.0: one Export ends the clip's lock)
    npOutAgain();   // (1.151.3: the chip beside the name)
    return r;
}
/** 1.99.1 (the user: "We should have a faster way to export without having to go to the export tab"): what Fast export writes and where */
function exFastSay() {
    const at = exDir ? `into <span class="cz">${esc(exDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || exDir)}</span>` : '';
    return exNoDir() ? 'only the script, asks for a folder' : exHow === 'only' ? `only the script, ${at}` : exHow === 'beside' ? 'only the script, beside the video' : `video + script${exHow === 'zip' ? ' as a zip' : ''}, ${at || 'next to the clip'}`;
}
/** 1.210.0 (TODO 326, the user: "there is something really wrong with exporting both scripts. And I always export both") one way out for one or many:
 *  every file is written right after the other, the lists are read once, after the last one. (Before, each script read every list twice on its way:
 *  the second of two went out 3 to 5 seconds after the first, and closing steamytoy in between left it behind.) Closing waits for it (exIdle).
 *  → { ok: [{ d, r }], skipped, failed: [{ d, e }] }, null = nothing was tried */
async function exOut(paths, say) {
    if (exBusy) return null;
    if (exNoDir()) { await exAskDir('Which folder should the script go into?'); if (exNoDir()) return null; }
    exBusy = true;
    const res = { ok: [], skipped: 0, failed: [] };
    try {
        await exLoad(); if (exDir && exGone && !await exAskGone()) return null;
        const list = paths.map(p => exReal().find(x => vrSame(x.path, p))).filter(d => d?.video);
        if (!list.length) { toast(paths.length > 1 ? 'These drafts aren’t there any more' : 'This draft isn’t there any more'); return null; }
        for (const [i, d] of list.entries()) {
            say?.(i + 1, list.length);
            try {
                const r = await exWrite(d, (exHow === 'beside' || exHow === 'only') && exRepl.has(d.path) && d.there?.ours ? 'replace' : 'keep');
                if (r.skipped) res.skipped++; else { res.ok.push({ d, r }); exSent.add(exSentKey(d)); exPick.delete(d.path); }
            } catch (e) { res.failed.push({ d, e: String(e) }); }
        }
        await exLoad(); resync(true);   // (the video now has its script beside it)
        return res;
    } catch (e) { toast(String(e), 7000); return null; }
    finally { exBusy = false; }
}
/** what was being written is written (closing steamytoy asks here first) */
let exGoing = false;   // (from the click on: a change from a moment ago is saved first)
const exWorks = () => exBusy || exGoing;
async function exIdle(ms = 60000) { for (const t0 = Date.now(); exWorks() && Date.now() - t0 < ms;) await new Promise(r => setTimeout(r, 40)); }
async function exFast(p) { const r = await exOut([p]); if (r?.failed.length) toast(r.failed[0].e, 7000); return r?.ok[0]?.r || null; }
/** The folder you picked isn't there: another one? true = a new one is picked */
async function exAskGone() {
    const was = exDir, v = await askPop({ title: 'Your folder isn’t there', warn: true, body: `<p>steamytoy can’t find <b class="cz">${esc(was)}</b>. Is it on a drive that’s off? Nothing was exported. Switch the drive on and press Export again, or pick another folder.</p>`, btns: [['', 'Not now'], ['pick', 'Pick another folder…']] });
    if (v === 'pick') await exAskDir('Where should it go?');
    return exDir !== was && !exGone;
}
/** drafts go for good (asked before): one from its ×, or the ticked ones */
async function exCancel(list) {
    if (!list.length) return;
    const mine = exReal().some(d => list.includes(d.path) && d.key === cur?.info?.key), back = mine ? await autoLetGo(cur.info.key) : () => {};
    const bye = byeSay(exReal().filter(d => list.includes(d.path)).map(d => d.key), list.length);   // (1.176.0)
    const n = await invoke('draft_cancel', { paths: list }).catch(e => { toast(String(e)); return 0; });
    if (!n) back(); else loadLibrary();   // (1.199.0, TODO 298: its tile knows at once)
    if (n) for (const d of exReal().filter(x => list.includes(x.path) && x.way !== 'fix')) await vrRestore(d.key, d.video);
    list.forEach(p => exPick.delete(p));
    await exLoad(); exPopDraw(); bye(n ? (n > 1 ? `${n} drafts are` : 'The draft is') + ' gone for good, and what the AI saw too' : '');
    if (n) resync(true);   // (1.71.0: steamylib's tile forgets the cancelled draft – it kept its script mark until the next resync)
    if (n && mine && cur?.info?.id != null) await openVideo({ id: cur.info.id, stay: true });   // (1.76.4: steamygen doesn't go on with the cancelled one)
}
/** Change…: another folder for what Export writes ('' = next to the clip again) */
async function exSetDir(p) {
    exDir = p || '';
    if (exHow === 'only') exLone = exDir; else exPack = exDir;
    try { localStorage.setItem(exHow === 'only' ? 'st-ex-only' : 'st-ex-pack', exDir); } catch (_) {}
    await exLoad(); exPopDraw();
}
const exAskDir = async title => { const f = await invoke('pick_folder', { title }).catch(() => null); if (f) await exSetDir(f); };
/** another way out: each has its own folder. A folder without one yet asks where (closing the question = next to the clip) */
async function exSetHow(how) {
    // 1.97.4 (the user: "Why is it still defaulting to this even when i have specifically clicked the other one?"): what's clicked stays picked. Only the
    // script jumped back to the way from before when its folder question was closed, and said nothing
    exHow = how; exKeepHow(); const to = exDirOf(how);
    if (to !== exDir || to) { exDir = to; if (!to) exGone = false; await exLoad(); }
    exPopDraw();
    if (exNoDir()) await exAskDir('Which folder should the script go into?');
    if (how === 'folder' && !exPack) await exAskDir('Where should the folder with the video and its script go?');
}
/** a name some players can't read (accents, #): the clip and its scripts get a plain one, asked first with a name to start from */
async function exRename(d) {
    const r = exLibRow(d); if (!r) return;
    const q = askPop({ title: 'A plain name for this clip', body: `<p>The video and all its scripts get it, nothing else changes.</p><input class="s-input" id="ex-odd-in" spellcheck="false" autocomplete="off" value="${esc(exClean(d.clip) || 'clip')}">`, btns: [['', 'Leave it'], ['yes', 'Rename', true]] });
    let name = exClean(d.clip) || 'clip'; const i = $('#ex-odd-in');
    if (i) { i.focus(); i.select(); i.oninput = () => { name = i.value.trim(); }; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#ask-btns [data-v="yes"]')?.click(); } }; }
    if (await q !== 'yes' || !name || name === d.clip) return;
    const at = placesOf(r).map(p => normP(p.video_path)), both = at.length > 1 ? ', in both of its folders' : '';
    const done = await libFileOp(() => invoke('library_rename_video', { key: r.key, name }), p => at.includes(normP(p)), d => (czHas('names') ? 'The clip has its new name, its scripts too' : `The clip is called ${name} now, its scripts too`) + (d.changed?.length > 1 ? both : ''));
    if (!done || !done.moved) return;
    await exLoad();
    const n = exReal().find(x => x.clip === name && x.way === d.way && x.kind === d.kind);
    if (n) { if (exPick.delete(d.path)) exPick.add(n.path); if (exPopD === d.path) exPopD = n.path; }
    exPopDraw();
}
function bindExport() {
    exLoad();
    setInterval(() => { if (!exBusy) exLoad(); }, 15000);   // the tab's number (a script made in steamygen or the queue)
}

// ------------------------------------------------------------------ 1.122.0 – Export as a popup that knows the tab (TODO 136, idea 001, the user: "It needs to be
// aware of what tab it is in. The Export popup is greyed out for the tabs home, library, vibe. It is available in gen, edit ... If i press the export popup
// button while viewing an unchanged handmade funscript ... it should not work. Once I edit or generate a script, the buttom becomes interactable with an
// animation signaling that. Once exported the button should become unavailable again until I change something on a script"; picked way 1, under the
// export button). The tab is a button now: it drops this popup.
// 1.210.0 (TODO 326, the user: "Why is this big export page even still in steamytoy? I thought the idea was that the popup will be the only export window?
// Add the drafts as a list inside that popup. But it needs to be tidy and clean."): the page is gone. The popup has two sides, *This clip* and
// *Drafts* (a list you tick); what goes out and where is the same below both
let exPopD = '', exPopTwo = true, exPopAll = false, exPopMore = false, exSent = new Set();   // the draft picked in the popup · both toys · the list is shown · with the ones that went out · drafts exported as they are now (path|made)
// 1.177.0 (TODO 228, the user: "After an export, the scripts still count as drafts" · "The export window also needs to have the option for either
// exporting only one of them or bothh"): a clip made for both toys has two drafts, and only one went out. exPopTwo: both go, picked at first
/** the same script for the other toy that waits too (of several: the one made at the same time) */
const exTwin = (d, l) => l.filter(x => x.way === d.way && x.kind !== d.kind).sort((a, b) => Math.abs(a.made - d.made) - Math.abs(b.made - d.made))[0] || null;
const exSentKey = d => d.path + '|' + (d.made || 0);
/** the drafts of the clip that's open in gen or edit, not exported as they are now */
function exMine() {
    const v = $('.view.on')?.id, k = cur?.info?.key;
    if (!k || (v !== 'v-fun' && v !== 'v-edit')) return [];   // (1.132.0: also in vibe, where v-fun is the page too)
    return exReal().filter(d => d.key === k && d.video && !d.exported && !exSent.has(exSentKey(d)));
}
/** 1.132.0 (TODO 185 + 186, the user: "The export button should be reactive to what tab you are in … Maybe have the button say what you are
 *  exporting"): the one Export in the bar (#xb, left of the toy) says what a click would export right now, lit only when it can go. The
 *  popup it opens is the same one as before. Not lit: drafts waiting = a click opens All drafts; nothing = it rests */
let exWaitN = 0;
function exTabSync() {
    const t = $('#xb'); if (!t) return;
    const v = $('.view.on')?.id, inGen = v === 'v-fun' && !inVibe, inEd = v === 'v-edit';
    const fresh = typeof gpOpen === 'function' && !!gpOpen()?.fresh && inGen;
    const hero = inGen && hdSteps();   // (1.186.0, TODO 253: while Hero asks, nothing of the script from before)
    const making = inGen && typeof auFlow !== 'undefined' && !!auFlow, dirty = inEd && typeof ed !== 'undefined' && !!ed.dirty;
    // (lit only for the script that plays: older drafts of the clip beside it wait in All drafts, an unchanged funscript has nothing to export)
    const l = making || dirty || hero ? [] : exMine(), one = typeof gpDraft === 'function' && l.find(d => vrSame(gpDraft()?.path, d.path)), lit = !hero && (!!one || fresh);
    exWaitN = exReal().filter(d => !d.exported && !exSent.has(exSentKey(d))).length;
    const name = one ? exK(one)[2] : 'steamyfixscript';
    const w = lit ? (inEd ? 'the edited script' : inVibe ? `this clip’s ${name}` : `this ${name}`)
        : hero ? 'nothing yet' : making ? 'being made…' : dirty ? 'save it first'
        : exWaitN ? `${exWaitN} draft${exWaitN > 1 ? 's' : ''} waiting` : 'nothing to export';
    const ww = $('#xb-w'); if (ww && ww.textContent !== w) ww.textContent = w;
    if (ww) ww.dataset.s = lit && !inEd ? VR_W[one ? one.way : 'fix'] || '' : '';   // (1.184.0: the short word when gen's bar is full)
    t.style.setProperty('--xc', one ? exK(one)[1] : fresh ? EX_K.fix[1] : 'var(--acc)');
    if (t.classList.contains('ex-lit') !== lit) { t.classList.toggle('ex-lit', lit); if (lit) { t.classList.remove('ex-wake'); void t.offsetWidth; t.classList.add('ex-wake'); } }
    t.classList.toggle('ex-off', !lit && (hero || !exWaitN));
    if (!lit && !exPopAll) exPopClose();
}
/** a click on Export: the popup when this tab has something; else All drafts, when any wait */
function exClick(wasOpen) {
    if (wasOpen) { exPopClose(); return; }   // (a second click closes it, as the old tab did)
    if ($('#v-fun')?.classList.contains('on') && !inVibe && hdSteps()) return;
    if ($('#xb')?.classList.contains('ex-lit') || (typeof gpOpen === 'function' && gpOpen()?.fresh && $('#v-fun')?.classList.contains('on') && !inVibe)) { show('export'); return; }
    if (exWaitN) exPopOpen(null, true);
}
const exPopClose = () => $('#ex-pop')?.classList.add('hidden');
const EX_HOW = [['beside', 'Only the script', 'beside the video'], ['only', 'Only the script', 'into a folder'], ['folder', 'Video + script', 'into a folder'], ['zip', 'Video + script', 'as one zip']];
/** the popup, under the button. all = the drafts first (also when this clip has nothing to export) */
async function exPopOpen(pick = null, all = false) {
    let pop = $('#ex-pop');
    if (pop && !pop.classList.contains('hidden') && !pick) { exPopClose(); return; }
    if (!all && typeof gpInFix === 'function' && gpInFix() && gpOpen()?.fresh) { const d = await fxKeep(); if (!d) return; await exLoad(); pick = d; }   // (a Fix is kept as a draft first)
    else await exLoad();
    const l = exMine(); exPopAll = all || !l.length; exPopMore = false; exPick.clear();
    if (exPopAll && !exReal().length) { exTabSync(); toast('No script waits here. Make one in gen, it lands here as a draft.', 5000); return; }
    // (1.184.0: always the one that plays. It was the one the window showed last time: opened, closed, edited, and Export sent the version from before the edit)
    const at = p => p && l.find(d => vrSame(d.path, p));
    exPopD = (at(pick?.path) || at(typeof gpDraft === 'function' && gpDraft()?.path) || at(swKey === cur?.info?.key && swYours()?.path) || at(cur?.autoPath) || at(cur?.script?.path) || at(exPopD) || l[0])?.path || '';
    exPopTwo = true;
    if (!pop) {
        pop = document.createElement('div'); pop.id = 'ex-pop'; pop.className = 'pop ex-pop hidden'; document.body.append(pop);
        pop.addEventListener('click', exPopClick); pop.addEventListener('change', e => { if (e.target.id === 'exp-sel') { exPopD = e.target.value; exPopDraw(); } });
        document.addEventListener('pointerdown', e => { if (!e.target.closest?.('#ex-pop, #xb, .askpop, #ask-pop, .modal, .cslist, #toast')) exPopClose(); }, true);
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#ex-pop').classList.contains('hidden') && !$('#ask-pop').classList.contains('on')) { e.stopPropagation(); exPopClose(); } }, true);
    }
    closePops?.(pop); pop.classList.remove('hidden'); exPopDraw(); exPopPlace();
}
function exPopPlace() {
    const pop = $('#ex-pop'), t = $('#xb'); if (!pop || !t) return;
    const r = t.getBoundingClientRect(); pop.style.top = Math.round(r.bottom + 8) + 'px'; pop.style.left = Math.round(Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8))) + 'px';   // (1.132.0: under Export's right edge)
}
/** the list: what waits, the newest first; the ones that went out already and the ones without a clip only when you ask */
const exWaits = () => exReal().filter(d => d.video && !d.exported && !exSent.has(exSentKey(d)));
const exRest = () => { const w = new Set(exWaits()); return exReal().filter(d => !w.has(d)); };
function exRowHtml(d) {
    const [nm, col] = exK(d), out = d.video && (d.exported || exSent.has(exSentKey(d)));
    const sub = !d.video ? 'its clip isn’t there any more' : `${exKind(d)} · ${out ? 'went out already' : exMade(d.made)}${d.other_pc ? ' · from another PC' : ''}`;
    return `<div class="exl${exPick.has(d.path) ? ' on' : ''}${out ? ' out' : ''}${d.video ? '' : ' gone'}" data-p="${esc(d.path)}" style="--k:${col}"><span class="ex-cb"></span><span class="thumb">${exThumb(d)}</span>`
        + `<span class="exl-t"><b class="cz">${esc(d.clip)}</b><small><i>${nm}${svVN(d.sv)}</i> ${esc(sub)}</small></span>`
        + `${d.video ? `<button class="exl-b" data-look aria-label="Open it in gen">${icon('i-play')}</button>` : ''}<button class="exl-b" data-del aria-label="Delete this draft">${icon('i-x')}</button></div>`;
}
function exListHtml() {
    const w = exWaits(), rest = exRest(), live = [...w, ...(exPopMore ? rest : [])];
    return `<div class="exl-h"><button class="exl-all" data-x="ticks"><span class="ex-cb"></span><span id="exl-n"></span></button><span class="grow"></span><button class="wn-link hidden" data-x="del" id="exl-del"></button></div>
        <div class="exl-l">${live.length ? live.map(exRowHtml).join('') : '<p class="exp-dir">Nothing waits.</p>'}</div>
        ${rest.length ? `<button class="wn-link exl-more" data-x="more">${exPopMore ? 'Show only what waits' : `Show ${rest.length} more that went out already`}</button>` : ''}`;
}
const exTicked = () => exReal().filter(d => exPick.has(d.path));
/** the drafts a click on Export writes now */
function exPopList() {
    if (exPopAll) return exTicked().filter(d => d.video);
    const l = exMine(), d = l.find(x => x.path === exPopD), t = d && exPopTwo ? exTwin(d, l) : null; return d ? [d, ...(t ? [t] : [])] : [];
}
/** what it writes, in one line, and the two things that may need an answer: a file that's there, a name some players can't read */
function exSayHtml() {
    const l = exPopList(), one = l.length <= 2 && !exPopAll, at = exHow === 'beside' ? (l.length > 1 && !one ? ' beside their videos' : ' beside the video') : '';
    const size = exHow === 'folder' || exHow === 'zip' ? l.reduce((n, d) => n + (d.size || 0), 0) : 0, big = size ? ` · about ${gb(size)} with the video${l.length > 1 ? 's' : ''}` : '';
    if (!l.length) return '<p class="exp-dir">Tick what should go out.</p>';
    let h = one ? `<p class="exp-dir exp-w">Writes <span class="cz">${l.map(x => esc(exGoes(x))).join('</span> and <span class="cz">')}</span>${at}${big}</p>` : `<p class="exp-dir">Writes ${l.length} script${l.length > 1 ? 's' : ''}${at}${big}</p>`;
    if (exHow === 'beside') {
        const old = l.filter(d => d.there?.ours), over = old.filter(d => exRepl.has(d.path));
        if (old.length) h += `<p class="exp-dir">${over.length ? `The old one${old.length > 1 ? 's go' : ' goes'} to the recycle bin` : `${old.length > 1 ? `${old.length} have an older one there. They stay` : 'There’s an older one. It stays'}`} · <button class="wn-link" data-x="repl">${over.length ? 'Keep both' : 'Replace…'}</button></p>`;
    }
    const odd = one && l.find(d => d.odd && !exOddOk.has(d.path));
    if (odd) h += `<p class="exp-dir exp-odd">Some players can’t read ${[...odd.odd].map(c => `<b>${esc(c)}</b>`).join(' and ')} in this name · ${exLibRow(odd)?.source === 'folder' ? '<button class="wn-link" data-x="rename">Rename…</button> · ' : ''}<button class="wn-link" data-x="oddok">It’s fine</button></p>`;
    return h;
}
/** only what a tick changes (the list stays where you scrolled it) */
function exPopTicks() {
    const pop = $('#ex-pop'), t = exTicked(), w = exWaits(), n = exPopList().length; if (!pop) return;
    pop.querySelectorAll('.exl').forEach(r => r.classList.toggle('on', exPick.has(r.dataset.p)));
    const c = $('#exl-n'); if (c) { c.textContent = t.length ? `${t.length} ticked` : 'Tick all'; c.parentElement.classList.toggle('on', !!w.length && w.every(d => exPick.has(d.path))); }
    const del = $('#exl-del'); if (del) { del.classList.toggle('hidden', !t.length); del.textContent = t.length > 1 ? `Delete ${t.length}` : 'Delete'; }
    const say = $('#exp-say'), go = pop.querySelector('[data-x=go]'); if (say) say.innerHTML = exSayHtml();
    if (go && !exBusy) { go.disabled = !n; go.textContent = exPopAll ? n ? `Export ${n}` : 'Export' : n > 1 ? 'Export both' : 'Export'; }
}
function exPopDraw() {
    const pop = $('#ex-pop'); if (!pop || pop.classList.contains('hidden')) return;
    const l = exMine(), d = l.find(x => x.path === exPopD) || l[0]; if (d) exPopD = d.path; else exPopAll = true;
    if (exPopAll && !exReal().length) { exPopClose(); return; }
    const keep = pop.querySelector('.exl-l')?.scrollTop || 0, waits = exWaits().length;
    const sides = `<div class="seg exp-side"><button data-side="clip" class="${exPopAll ? '' : 'on'}"${d ? '' : ' disabled'}>This clip</button><button data-side="all" class="${exPopAll ? 'on' : ''}">Drafts<em>${waits || ''}</em></button></div>`;
    let top = '';
    if (exPopAll) top = exListHtml();
    else {
        const nm = czHas('names') ? 'this clip' : esc(d.clip || ''), where = $('#v-edit')?.classList.contains('on') ? 'from edit · ' : '';
        const twin = exTwin(d, l), two = !!twin && exPopTwo, went = !twin && exReal().find(x => x.key === d.key && x.way === d.way && x.kind !== d.kind && x.exported);
        const toyB = (on, v, a, b) => `<button class="exp-way${on ? ' on' : ''}" data-toys="${v}"><b>${a}</b><span>${b}</span></button>`;
        top = `<div class="exp-h"><span class="cz">${where}${nm}</span></div>
        ${twin ? `<div class="exp-ways exp-forms exp-toys">${toyB(two, 'both', 'Both toys', 'vibrator + stroker')}${toyB(!two && d.kind === 'vibrate', 'vibrate', 'Only vibrator', 'the other stays a draft')}${toyB(!two && d.kind === 'stroke', 'stroke', 'Only stroker', 'the other stays a draft')}</div>` : ''}
        ${twin && l.length === 2 ? '' : `<select class="s-select" id="exp-sel" aria-label="Script">${l.map(x => `<option value="${esc(x.path)}"${x.path === d.path ? ' selected' : ''}>${exK(x)[2]}${svVN(x.sv)} · ${exKind(x)} · ${x.made ? 'changed ' + vrWhen(x, l) : 'new'}</option>`).join('')}</select>`}
        ${went ? `<p class="exp-dir">✓ The ${exKind(went)} one is exported already.</p>` : ''}`;
    }
    const dirName = exDir ? esc(exDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || exDir) : '';
    pop.innerHTML = `${sides}${top}
        <div class="exp-ways exp-forms">${EX_FORM.map(([f, a, b]) => `<button class="exp-way${exForm === f ? ' on' : ''}" data-form="${f}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>
        <div class="exp-ways">${EX_HOW.map(([h, a, b]) => `<button class="exp-way${exHow === h ? ' on' : ''}" data-how="${h}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>
        <div class="exp-say">${exHow !== 'beside' ? `<p class="exp-dir">${exGone ? '<b class="exp-gone">Your folder isn’t there right now</b>' : exDir ? `Into <span class="cz">${dirName}</span>` : exHow === 'only' ? 'Asks for a folder' : 'Next to the clip'} · <button class="wn-link" data-x="dir">Change…</button></p>` : ''}<div id="exp-say"></div></div>
        <div class="exp-f">${exPopAll ? '' : '<button class="wn-link" data-x="card">Share card…</button>'}<span class="grow"></span><button class="s-btn s-btn-ghost" data-x="close">Not now</button><button class="s-btn s-btn-primary" data-x="go" style="--acc:${exPopAll ? 'var(--s-magenta)' : exK(d)[1]}">Export</button></div>`;
    exPopTicks(); const ll = pop.querySelector('.exl-l'); if (ll) { ll.scrollTop = keep; if (typeof czSet === 'function' && czHas('pictures')) czSmall?.(); }
}
async function exPopClick(e) {
    const row = e.target.closest('.exl'), b = e.target.closest('button');
    if (row && !b) { const p = row.dataset.p; if (exReal().some(d => d.path === p)) { if (!exPick.delete(p)) exPick.add(p); exPopTicks(); } return; }
    if (!b || b.disabled) return;
    if (row) {
        const d = exReal().find(x => x.path === row.dataset.p); if (!d) return;
        if ('del' in b.dataset) { if (await askDrafts(1)) await exCancel([d.path]); return; }
        const r = exLibRow(d); if (!r) return; exPopClose(); await nvDraft(r, d.path); return;   // (look at it first: it opens in gen, where it plays)
    }
    if (b.dataset.side) { exPopAll = b.dataset.side === 'all'; exPick.clear(); exPopDraw(); exPopPlace(); return; }
    if (b.dataset.how) { await exSetHow(b.dataset.how); exPopDraw(); return; }
    if (b.dataset.form) { exSetForm(b.dataset.form); return; }
    if (b.dataset.toys) {
        const l = exMine(), d = l.find(y => y.path === exPopD), k = b.dataset.toys; exPopTwo = k === 'both';
        if (d && !exPopTwo && d.kind !== k) exPopD = exTwin(d, l)?.path || exPopD;
        exPopDraw(); return;
    }
    const x = b.dataset.x;
    if (x === 'close') exPopClose();
    else if (x === 'dir') { await exAskDir('Where should Export write?'); exPopDraw(); }
    else if (x === 'ticks') { const w = exWaits(), all = w.every(d => exPick.has(d.path)); exPick.clear(); if (!all) w.forEach(d => exPick.add(d.path)); exPopTicks(); }
    else if (x === 'more') { exPopMore = !exPopMore; if (!exPopMore) { const w = new Set(exWaits().map(d => d.path)); for (const p of [...exPick]) if (!w.has(p)) exPick.delete(p); } exPopDraw(); }
    else if (x === 'del') { const l = exTicked().map(d => d.path); if (l.length && await askDrafts(l.length)) await exCancel(l); }
    else if (x === 'repl') {   // (1.81.0: asked once, the old one goes to the recycle bin when you export)
        const l = exPopList().filter(d => d.there?.ours), on = l.some(d => exRepl.has(d.path));
        if (on) l.forEach(d => exRepl.delete(d.path));
        else if (await askPop({ title: l.length > 1 ? 'Replace the old ones?' : 'Replace the old one?', warn: true, body: `<p>When you export, ${l.length > 1 ? `the ${l.length} old scripts go` : 'the old script goes'} to the recycle bin and the new one${l.length > 1 ? 's take their names' : ' takes its name'}.</p>`, btns: [['', 'Keep both'], ['yes', 'Replace']] }) === 'yes') l.forEach(d => exRepl.add(d.path));
        exPopTicks();
    }
    else if (x === 'oddok') { exPopList().forEach(d => exOddOk.add(d.path)); exPopTicks(); }
    else if (x === 'rename') { const d = exPopList().find(y => y.odd); if (d) exRename(d); }
    else if (x === 'go') exPopGo(b);
    else if (x === 'card') { const d = exMine().find(y => y.path === exPopD); exPopClose(); scOpen(d); }   // (1.138.0, share.js)
}
/** out it goes: in gen a change from a moment ago is drawn and saved first (Fast export's steps), then the way and folder above */
async function exPopGo(b) {
    if (exWorks()) return;
    const list = exPopList(), d0 = list[0], many = exPopAll; if (!d0) return;
    b.textContent = 'Exporting…'; b.disabled = true; exGoing = true;
    try {
        const paths = list.map(d => d.path), left = many ? null : exTwin(d0, exMine().filter(d => !paths.includes(d.path)));   // (the other toy's, when only one goes)
        const held = typeof gpOpen === 'function' && !!gpOpen(), rest = held && !many ? exAll.filter(d => d.key === d0.key && !d.exported && !paths.includes(d.path) && d.path !== left?.path && d.made >= GP_T0 && !vrTile.has(d.path)).length : 0;
        const c = cur, inGen = $('#v-fun')?.classList.contains('on') && typeof gpDraft === 'function' && paths.some(p => vrSame(gpDraft()?.path, p));
        if (inGen && c) { await vrBack(); for (let i = 0; c.tuning && i < 100; i++) await new Promise(r => setTimeout(r, 80)); clearTimeout(autoSaveT); await c.saving?.catch(() => {}); if (c.dirty && c.autoPath) await autoSave(false, true); }
        const res = await exOut(paths, (i, n) => { if (n > 2) b.textContent = `Exporting ${i} of ${n}…`; });
        if (!res) { if (!exReal().length) exPopClose(); return; }
        const n = res.ok.length, bad = res.failed.length ? ` <b>${res.failed.map(f => many ? esc(czHas('names') ? 'One' : f.d.clip) : `The ${exKind(f.d)} one`).slice(0, 2).join(', ')}${res.failed.length > 2 ? ` and ${res.failed.length - 2} more` : ''} didn’t go out:</b> ${esc(res.failed[0].e)}` : '';
        exTabSync(); if (typeof gpFoot === 'function') gpFoot();
        if (!n) { toast((bad || 'Nothing was exported.').replace(/<[^>]*>/g, ''), 9000); return; }
        if (!res.failed.length) exPopClose();
        const t = $('#xb'); t?.classList.add('ex-done'); setTimeout(() => t?.classList.remove('ex-done'), 2600);
        const say = exFastSay(), where = say === 'only the script, beside the video' ? (many && n > 1 ? ' beside their videos' : ' beside the video') : `, ${say}`;
        toastDo((many ? `✓ <b>${n} exported</b>${where}.` : n > 1 ? `✓ <b>Both exported</b>${where}.` : left ? `✓ <b>The ${exKind(d0)} one is exported</b>${where}. The ${exKind(left)} one is still a draft.` : `✓ <b>${res.failed.length ? `The ${exKind(res.ok[0].d)} one is exported` : 'Exported'}</b>${where}.`)
            + bad + (held && !gpOpen() ? ' The library and vibe are open again.' : '') + (rest ? ` ${rest > 1 ? `The ${rest} from before stay drafts` : 'The one from before stays a draft'}.` : ''),
            'Open folder', () => invoke('export_reveal', { path: res.ok[0].r.out }).catch(fail), bad ? 14000 : 8000);   // (1.184.0: it says that nothing is locked any more)
        npKind();
    } finally { exGoing = false; exPopDraw(); }
}
setInterval(exTabSync, 1200);
