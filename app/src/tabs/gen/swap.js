'use strict';
// 1.82.0 – which script plays, and swapping it at the same second. 1.213.0 (TODO 341, the user's pick B, `mockup/versions button (2026-12-30)`:
// "the name is the button", "says Beat v41"): the plate with the script's name opens the list, there is no button beside the time any more. Under the
// clip's name in vibe, in the line above the video in gen, top left in fullscreen while the mouse moves. ▶ play only compares, at the same second;
// "Go back to this one" makes it the one that plays when the clip is opened, and exports. While a new draft waits in gen: vers.js vrSwap.
let swL = [], swSig = '', swKey = '', swBusy = false, swAct = '', swName = false;   // the clip's scripts · whose · a row with its ⋯ open · naming it
const swHere = () => !!cur?.script?.points?.length && !auFlow && $('#v-fun').classList.contains('on');
/** a new Fix waits for Export or Cancel: it has its own Before and After, so nothing is swapped here until then */
const swLoose = () => gpInFix() && (!!gpDraft() || !fx.saved && !!fxDone());
const swPath = () => vrOld ? vrOld.path : gpInFix() && fxDraft() ? fxDraft().path : cur?.script?.path || '';
const swIs = s => vrSame(s.path, swPath());
/** the number of its version, 0 = not known */
const swV = s => parseInt(/:(\d+)/.exec(s.sv || '')?.[1] || 0, 10);
/** every script of the clip: your toy's first, Beats beside Beats, the newest version on top. (1.213.0: old versions stay, so vibe lists them too) */
function swRows() {
    const last = new Map(); for (const s of swL) last.set(s.way, Math.max(last.get(s.way) || 0, s.made));
    const mine = s => s.way === 'fun' || s.kind === (inVibe ? toyKind() : genKind()) ? 0 : 1;
    return [...swL].sort((a, b) => mine(a) - mine(b) || last.get(b.way) - last.get(a.way) || (a.way < b.way ? -1 : a.way > b.way ? 1 : 0) || swV(b) - swV(a) || b.made - a.made);
}
/** the newest one of its kind and toy (only said when there are several) */
const swTop = s => s.way !== 'fun' && swRows().find(x => x.way === s.way && x.kind === s.kind) === s;
const swSibs = s => swL.filter(x => x.way === s.way && x.kind === s.kind).length;
/** the one that plays when the clip is opened */
const swYours = () => swL.find(s => s.on);
/** (1.178.0) in gen every row opens, also the other toy's: you look at it there. In vibe only what your toy plays */
const swFits = s => vrFits(s, genKind()) || !inVibe || s.kind === toyKind();
const swCan = () => swRows().filter(s => vrFits(s, genKind()));
const swOwn = s => s.name && !czHas('names') ? esc(s.name) : '';
const swFull = (s, l) => vrName(s, l) + vrAk(s) + (swOwn(s) ? ` · ${swOwn(s)}` : '');
const swSay = s => vrName(s, swL) + (s.name && !czHas('names') ? ` · ${s.name}` : '');   // (as text)
/** (1.97.1) the handmade one that plays, when the clip has several: " · vib3" */
const swWhich = () => { const s = swL.find(swIs), w = s && (swOwn(s) || vrWhich(s, swL)); return w ? ` · ${w}` : ''; };
function swSync(force) {
    blCheck();
    const here = swHere(), sig = cur ? [cur.info.key, cur.info.video_path, cur.script?.path, genKind(), exAll.length, cur.autoPath || ''].join('|') : '';
    if (here && (sig !== swSig || force)) {
        if (swKey !== cur.info.key) { swKey = cur.info.key; swL = []; swAct = ''; }
        swSig = sig; const c = cur; vrGet(c.info).then(l => { if (cur === c) { swL = l; blPrune(c.info.key, l); swDraw(); if (!inVibe) slHead(); } });
    }
    swDraw();
}
/** the plate's second half: "newest · for vibrator" */
function swWord(p) {
    const s = swL.find(swIs), toy = `for ${p.kind === 'stroke' ? 'stroker' : 'vibrator'}`, d = !inVibe && !gpInFix() && gpDraft();
    const w = swLoose() && !fx.saved ? 'not saved yet' : d && !vrOld ? 'new draft' : vrOld || s && !s.on && swYours() ? 'to compare' : !s ? '' : swOwn(s) || (s.way === 'fun' ? vrWhich(s, swL) || 'handmade' : swSibs(s) < 2 ? (svIsNew(s.sv) ? 'newest' : '') : swTop(s) ? 'newest' : 'older');
    return [w, toy].filter(Boolean).join(' · ');
}
const swMany = () => !swLoose() && !auFlow && swL.length > 1;
/** the plate you can click right now: fullscreen has its own */
const swPlate = () => fs ? $('#sw-fs .np-kind') : $('#np-kind');
const SW_CHEV = '<u class="np-more"><svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></u>';
/** the plate as a button (npKind draws its words) */
function swDraw() {
    const many = swMany() && !blHides(), el = $('#np-kind'); if (!many && pbMenuFor === 'np-kind' && !blOn) pbMenuClose();
    if (el) {
        el.classList.toggle('many', many); el.classList.toggle('open', pbMenuFor === 'np-kind'); el.classList.toggle('lock', !!auFlow);
        const c = el.querySelector('.np-more'); if (many && !c) el.insertAdjacentHTML('beforeend', SW_CHEV); else if (!many && c) c.remove();
        if (many) { el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'The clip’s scripts'); } else { el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('aria-label'); }
    }
    swFsDraw();
    if (pbMenuFor === 'np-kind' && !swName) pbMenuRender();
    if (typeof olnSync === 'function') olnSync();   // (1.214.1: the other toy's line)
}
/** fullscreen: the clip's name and the same plate, top left, while the mouse moves */
let swFsT = 0;
function swFsDraw() {
    let l = $('#sw-fs'); const el = $('#np-kind'), on = fs && !!cur && !!el && !el.classList.contains('hidden') && !!npPlays();
    if (!l) { if (!on) return; l = document.createElement('div'); l.id = 'sw-fs'; l.className = 'sw-fs'; $('#app').append(l); }
    const h = on ? `<span class="np-n cz">${esc(cur.info.name)}</span><span class="${el.className}" style="${el.getAttribute('style') || ''}"${swMany() ? ' tabindex="0" role="button" aria-label="The clip’s scripts"' : ''}>${el.innerHTML}</span>` : '';
    if (l.dataset.h !== h) { l.dataset.h = h; l.innerHTML = h; }
    if (!on) l.classList.remove('on');
}
function swFsShow() {
    if (!fs) return; const l = $('#sw-fs'); if (!l || !l.dataset.h) return;
    l.classList.add('on'); clearTimeout(swFsT);
    swFsT = setTimeout(function off() { if (fs && (pbMenuFor === 'np-kind' || l.matches(':hover, :focus-within'))) { swFsT = setTimeout(off, 1200); return; } l.classList.remove('on'); }, 2500);
}
/** the list, drawn into the bar's own menu (player.js pbMenuRender), below the plate */
function swMenu(m) {
    if (blOn?.say) return blMenu(m);   // (1.146.0: the blind test asks or answers here)
    const l = swRows(), nm = czHas('names') ? 'this clip' : esc(cur.info.name), wait = !inVibe && gpDraft(), n = l.filter(s => !wait || !vrSame(s.path, wait.path)).length, yours = swYours();
    const head = `${nm}<em>${plural(n, 'script')}${wait ? ' + a new draft' : ''}</em>`; let cut = false;
    const html = `<div class="sw-h">${head}</div>` + l.map(s => {
        const on = swIs(s), no = !swFits(s), open = swAct === s.path, own = swOwn(s) || vrWhich(s, l), nu = wait && vrSame(wait.path, s.path);
        const name = `${VR_W[s.way]}${svV(s.sv)}${own ? ` · ${own}` : ''}${vrAk(s)}` + (nu ? '<u class="sw-tag new">new draft</u>' : swSibs(s) > 1 && swTop(s) ? '<u class="sw-tag">newest</u>' : '') + (yours === s && !nu && l.length > 1 ? '<u class="sw-tag use">yours now</u>' : '');
        const sub = s.way === 'fun' ? vrSub(s) : [vrWhen(s, l), vrToy(s), nu ? 'not exported' : s.draft ? 'not exported yet' : 'exported'].filter(Boolean).join(' · ') + vrIn(s);
        const back = nu || wait ? '' : yours === s ? '<span>this one plays and exports</span>' : no ? '' : `<button data-back>${yours && s.made < yours.made ? 'Go back to this one' : 'Use this one'}</button>`;
        const line = !cut && s.way !== 'fun' && s.kind !== (inVibe ? toyKind() : genKind()) && l[0] !== s ? (cut = true, ' other') : '';
        return `<div class="sw-w${open ? ' open' : ''}${line}" data-p="${esc(s.path)}">${vrRow(s.way, name, sub + blTallySay(s), on ? '▶ playing' : no ? `needs a ${vrToy(s)}` : '▶ play', { attr: 'data-go', on, off: no && !on })}`
            + `<button class="sw-dots" data-dots aria-label="More">⋯</button>`
            + (!open ? '' : swName ? `<div class="sw-acts"><input id="sw-in" type="text" maxlength="40" value="${esc(s.name || '')}" placeholder="a name, like “slow one”" aria-label="Its own name"><button data-keep>Save</button></div>`
                : `<div class="sw-acts">${back}<button data-name>Rename…</button><button class="del" data-del>Delete…</button></div>`) + '</div>';
    }).join('') + blDoorHtml() + `<p>${wait ? 'Only to compare. The new one stays a draft until you export it.' : '<b>▶ play</b> only compares, at the same second. <b>Go back</b> (under ⋯) makes it the one that plays and exports.'} <kbd>V</kbd> plays the next one.</p>`;
    m.classList.add('sw-menu'); if (m.dataset.h === html && m.querySelector('.sw-h')) return; m.dataset.h = html; m.innerHTML = html;
    const i = $('#sw-in'); if (i) { i.focus(); i.select(); }
}
/** this one plays when the clip is opened, and it's the one Export takes */
async function swBack(path) {
    const c = cur, s = swL.find(x => vrSame(x.path, path)); if (!c || !s || swBusy || gpDraft() && !inVibe) return;
    if (!swIs(s)) { if (!(await swUse(s.path, true))) return; }
    else {
        try { await invoke('script_use', { key: c.info.key, videoPath: c.info.video_path, path: s.path }); } catch (e) { toast(String(e?.message || e)); return; }
        if (s.way === 'fun' || s.way === 'fix') funPickKeep(c.info.key, s.path);
        const row = lib.find(x => x.key === c.info.key); if (row) { row.choice = c.choice || row.choice; libKindRedraw([row.key]); }
    }
    swAct = ''; toast(`${swSay(s)} plays and exports from now on`); await loadLibrary().catch(() => {}); swSync(true);
}
/** play this one, at the same second. The toy goes on. keep = from now on, else it's only to compare and the clip keeps the one it has */
async function swUse(path, keep = false) {
    const c = cur, s = swL.find(x => vrSame(x.path, path)); if (!c || !s || swBusy || auFlow || swIs(s) || swLoose() || !swFits(s)) return false;
    swBusy = true;
    const yours = keep ? null : swYours(), fun = funPickOf(c.info.key);
    try {
        const d = !inVibe && gpDraft(), other = !vrFits(s, genKind());   // (the other toy's: it opens itself, it's not one to compare)
        if (other) { await vrBack(); if (cur !== c) return false; pickKind = s.kind; }
        if (d && !other) { if (vrSame(d.path, s.path)) await vrSwap(null); else { vrPickP = s.path; await vrSwap(s); vrSwitch(); } }
        else {
            clearTimeout(autoT); if (c.dirty && c.autoPath) await autoSave(false, true); else await c.saving?.catch(() => {});   // (a change that still waits belongs to the old one)
            if (cur !== c) return false;
            if (s.way === 'fix' && s.draft && s.kind !== 'stroke') { vrDoor = s.path; sclGo('fix'); gpFoot(); return true; }
            await invoke('script_use', { key: c.info.key, videoPath: c.info.video_path, path: s.path });
            if (cur !== c) return false;
            if (typeof fx !== 'undefined' && fx.was) fx.was = null;
            if (typeof genFix !== 'undefined' && genFix) setGenFix(false);
            const hand = s.way === 'fun' || s.way === 'fix';
            if (hand) { c.realPath = s.path; funPickKeep(c.info.key, s.path); }
            await chooseScript(hand ? '' : s.way, { force: true, quiet: true });
            renderSwap(); renderScriptInfo(); gpFoot();
            // (1.213.0) only to compare: the clip keeps the one it has. A change made to the one that plays now is saved, and then that's the one
            if (yours && !vrSame(yours.path, s.path)) {
                await invoke('script_use', { key: c.info.key, videoPath: c.info.video_path, path: yours.path }).catch(() => {});
                funPickKeep(c.info.key, fun || '');
                const row = lib.find(x => x.key === c.info.key); if (row) { row.choice = yours.way === 'fun' || yours.way === 'fix' ? 'fun' : yours.way; libKindRedraw([row.key]); }
            }
        }
        return true;
    } catch (e) { toast(String(e?.message || e)); return false; } finally { swBusy = false; swSync(true); }
}
/** V / Shift + V: the next one in the list, the one before */
function swStep(by) {
    if (!swHere() || swLoose()) return;
    if (blOn && (!blOn.say || blOn.say === 'ask')) { blPlay(blOn.now === 'a' ? 'b' : 'a'); return; }   // (1.146.0: V swaps A and B)
    const l = swCan(), i = l.findIndex(swIs); if (l.length < 2) { msg('This clip has one script'); return; }
    swUse(l[((i < 0 ? 0 : i + by) + l.length) % l.length].path);
}
async function swKeepName() {
    const s = swL.find(x => x.path === swAct), i = $('#sw-in'); if (!s || !i) return;
    try { const r = await invoke('clip_script_name', { path: s.path, name: i.value }), was = s.path; s.name = r.name; if (!vrSame(r.path, was)) { s.path = r.path; pathsMoved([[was, r.path]]); await exLoad(); clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, 300); } } catch (e) { toast(String(e)); }
    swName = false; swAct = ''; swSync(true);
}
async function swDelete(path) {
    const c = cur, s = swL.find(x => x.path === path); if (!c || !s) return;
    pbMenuClose();
    if (s.way === 'fun') return delHand(c.info, s.path);   // (1.189.1, TODO 267: into the recycle bin)
    if (lqQ.some(q => q.state === 'running' && q.key === c.info.key)) { toast('The queue is working on this clip right now. Try again when it’s done.', 5000); return; }
    const n = swL.length - 1, by = placesOf(libByKey(c.info.key) || c.info).some(p => dirOfP(p.video_path) === dirOfP(s.path)), nm = czHas('names') ? 'this clip' : esc(c.info.name);
    const v = await askPop({ title: `Delete “${swSay(s)}”?`, warn: true, body: `<p>It is gone for good${by ? ', also its file beside the video' : ''}. ${n ? `Your other ${n === 1 ? 'script' : `${n} scripts`} of ${nm} ${n === 1 ? 'stays' : 'stay'}.` : 'The video stays.'}</p>`,
        btns: [['', 'Keep it'], ['yes', 'Delete for good']] });
    if (v !== 'yes' || cur !== c) return;
    // (bug hunt F84) asked again after the question: the queue may have started on this clip while it was open
    if (lqQ.some(q => q.state === 'running' && q.key === c.info.key)) { toast('The queue is working on this clip right now. Try again when it’s done.', 5000); return; }
    const d = gpDraft();
    if (d && vrSame(d.path, s.path)) { await (gpInFix() ? fxCancel() : gpCancel(d)); swSync(true); return; }   // (the new draft: the same as Cancel)
    if (vrOld && vrSame(vrOld.path, s.path)) await vrBack();
    // it plays right now: another one takes over first, at the same second
    if (swIs(s)) { const o = swRows().find(x => x !== s && vrFits(x, genKind())); if (o) await swUse(o.path, true); }
    const alone = swIs(s), back = alone ? await autoLetGo(c.info.key) : null, bye = byeSay([c.info.key], 1); let gone = '';
    try {
        await invoke('clip_script_delete', { key: c.info.key, videoPath: c.info.video_path, path: s.path });
        gone = 'The script is gone for good';
    } catch (e) { toast(String(e?.message || e), 6000); }
    await exLoad(); await loadLibrary().catch(() => {});
    if (alone && cur === c) await openVideo({ ...(c.info.id != null ? { id: c.info.id } : { path: c.info.video_path }), stay: true });
    back?.(); swSync(true); bye(gone);
}
function swBind() {
    const t = $('#pl-time'); if (!t) return; setupPbMenus();
    const w = document.createElement('span'); w.className = 'sw-spot'; w.id = 'sw-spot'; t.after(w);   // (the blind test's A | B stands here)
    const open = () => { if (blOn?.say && blOn.say !== 'ask') blOn = null; swAct = ''; swName = false; pbMenuToggle('np-kind'); swSync(true); };
    const hit = e => { const k = e.target.closest?.('.np-kind.many'); return k && (k.id === 'np-kind' || k.closest('#sw-fs')) ? k : null; };
    document.addEventListener('click', e => { if (hit(e)) { e.stopPropagation(); open(); } });
    document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && hit(e)) { e.preventDefault(); e.stopPropagation(); open(); } }, true);
    document.addEventListener('pointermove', swFsShow, { passive: true });
    $('#pb-menu').addEventListener('click', e => {
        const r = e.target.closest('.sw-w'); if (!r) return; const p = r.dataset.p;
        if (e.target.closest('[data-dots]')) { swName = false; swAct = swAct === p ? '' : p; pbMenuRender(); }
        else if (e.target.closest('[data-back]')) swBack(p);
        else if (e.target.closest('[data-name]')) { swName = true; pbMenuRender(); }
        else if (e.target.closest('[data-keep]')) swKeepName();
        else if (e.target.closest('[data-del]')) swDelete(p);
        else if (e.target.closest('[data-go]') && !e.target.closest('.off')) swUse(p);
    });
    $('#pb-menu').addEventListener('keydown', e => { if (e.target.id === 'sw-in' && e.key === 'Enter') { e.preventDefault(); swKeepName(); } });
    blBind(); swSync();
}
