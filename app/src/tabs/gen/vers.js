'use strict';
// 1.81.0 – a new version of a script never touches the one you have (the user, 2026-12-12: "It should NOT OVERWRITE the already made
// script"; picks: "use A" the cards know, "Use A, The mark is the door"). Three places ask the same list (clip_scripts):
// · steamygen's four cards say what the clip has: when it was made, exported or a draft, ▶ plays it, and ＋ makes a new one beside it
// · while a new draft waits: "what plays", the new one or one from before, swapped at the same second (the old one is only to feel)
// · steamylib's tiles: the ＋ beside the mark opens a small list, Beat and Fix are made right there
const VR_W = { fun: 'Funscript', fix: 'Fix', classic: 'Beat', hero: 'Hero', pro: 'Pro', joi: 'JOI' };
const vrCol = w => (SL_K[w] || SL_K.fun)[1];
const vrSame = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
/** every script of a clip, the newest first: { path, way, kind, made, draft, on } */
const vrGet = (info, kind = genKind()) => invoke('clip_scripts', { key: info.key, videoPath: info.video_path, kind }).catch(() => Object.assign([], { failed: true }));   // (bug hunt F83: a look-up that failed is not "this clip has no scripts")
/** for this kind of toy (a handmade one always counts) */
const vrFits = (s, kind) => s.way === 'fun' || s.kind === kind;
/** "just now" · "today 14:10" · "3 Dec" (with its time when another one of this kind is from the same day, with seconds in the same minute) */
function vrWhen(s, list = []) {
    if (!s.made) return '';   // (1.210.0: not looked up yet)
    const fresh = x => Date.now() / 1000 - x.made < 600;
    if (fresh(s) && !list.some(x => x !== s && x.way === s.way && fresh(x))) return 'just now';
    const d = new Date(s.made * 1000), day = x => new Date(x.made * 1000).toDateString(), min = x => Math.floor(x.made / 60), hm = d.toTimeString().slice(0, list.some(x => x !== s && x.way === s.way && min(x) === min(s)) ? 8 : 5);
    if (new Date().toDateString() === d.toDateString()) return `today ${hm}`;
    return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}${list.some(x => x !== s && x.way === s.way && day(x) === day(s)) ? ' ' + hm : ''}`;
}
/** (1.178.0) the version of what plays, " v32" */
const vrNowV = () => svVN(vrOld ? vrOld.sv : gpInFix() && !fx.saved ? `vibrate+fix:${svNew('fix')}` : cur?.script?.meta?.sv || swL.find(swIs)?.sv);
const vrState = s => s.way === 'fun' ? 'handmade' : s.draft ? 'a draft' : 'exported';
const vrToy = s => s.kind === 'stroke' ? 'stroker' : 'vibrator';
/** (1.97.1, the user, four handmade ones of one clip: "how do i tell which one is which?") a handmade one's file ending: Clip.vib3.funscript → vib3 */
const vrEnd = s => s.way === 'fun' ? /\.(vib\d*)\.funscript$/i.exec(s.path)?.[1] || '' : '';
/** … the word that tells it from the clip's other handmade ones, '' = it's the only one */
const vrWhich = (s, list) => s.way === 'fun' && list.some(x => x.way === 'fun' && !vrSame(x.path, s.path)) ? vrEnd(s) || vrToy(s) : '';
const vrName = (s, list) => s.way === 'fun' ? `Funscript${vrWhich(s, list) ? ' · ' + vrWhich(s, list) : ''}` : [`${VR_W[s.way]}${svVN(s.sv)}`, vrWhen(s, list)].filter(Boolean).join(' · ');
/** (1.84.0, Next 57) a Funscript's two small icons, the one it's made for lit: the same pair the tags in steamylib have */
const vrAk = s => s.way !== 'fun' || !s.kind ? '' : `<span class="scl-ak">${['vibrate', 'stroke'].map(k => `<svg class="i${k === s.kind ? ' on' : ''}"><use href="#${KIND_ICON[k]}"/></svg>`).join('')}</span>`;
/** 1.90.0 – it lies beside the same video in another folder: which one */
const vrIn = s => { const d = s.draft ? '' : dirOfP(s.path), p = d && lib.filter(r => r.also?.length).flatMap(r => r.also).find(p => dirOfP(p.video_path) === d); return p ? ` · in <span class="cz-f">${esc(lastPart(d))}</span>` : ''; };
const vrSub = s => (s.way === 'fun' ? `handmade${s.kind ? ` · for ${vrToy(s)}s` : ''}` : `for ${vrToy(s)}s · ${vrState(s)}${s.by ? ` · made with ${esc(s.by)}` : ''}`) + vrIn(s);
/** the one that played before a new one was made, kept per clip: Cancel brings it back, "what plays" offers it first */
const vrBefore = key => { try { return localStorage.getItem('st-before-' + key) || ''; } catch (_) { return ''; } };
function vrRemember(key, path) { try { if (path) localStorage.setItem('st-before-' + key, path); else localStorage.removeItem('st-before-' + key); } catch (_) {} }
/** a draft went: the one that played before it plays again. true = there was one */
async function vrRestore(key, videoPath) {
    const b = vrBefore(key); vrRemember(key, ''); if (!b || !videoPath) return false;
    return invoke('script_use', { key, videoPath, path: b }).then(() => true, () => false);
}
let vrTile = new Set();   // drafts made on a tile: they wait there, nothing is locked until you open one
let vrDoor = '';   // a draft opened from its tile: it has Cancel · Edit it · Export → too, whenever it was made

// ------------------------------------------------------------------ the four cards
let vrHave = [], vrAll = new Set(), vrOpen = false;   // vrOpen: the cards came with ＋ new script (Esc closes them again)
/** does it play right now? (the cards cover a clip that's open) */
const vrPlays = s => !!cur?.script && vrSame(cur.script.path, s.path);
async function vrLoad() {
    const c = cur; if (!c) return [];
    const l = await vrGet(c.info);
    if (cur === c) { const k = genKind(); vrHave = l.filter(s => vrFits(s, k)); }
    return vrHave;
}
/** a card of a clip that has scripts: the two newest, ▶, and what a new one takes */
function vrCard([k, n, t, time, col], why) {
    const have = vrHave.filter(s => s.way === k), show = vrAll.has(k) ? have : have.slice(0, 2), more = have.length - show.length;
    const last = have[0], off = why && !have.length;
    const rows = show.map(s => {
        const on = vrPlays(s), word = s.way === 'fun' ? 'handmade' + (vrWhich(s, have) ? ' · ' + (swOwn(s) || vrWhich(s, have)) : '') : `${svVN(s.sv).trim()}${svV(s.sv) ? ' · ' : ''}${vrWhen(s, have)}<s> · ${swOwn(s) || vrState(s)}</s>`;
        return `<button class="gp-v${on ? ' on' : ''}" data-v="${esc(s.path)}"><span>✓ ${word}</span><em>${on ? '▶ playing' : '▶ play'}</em></button>`;
    }).join('');
    const stays = !last ? '' : have.length > 1 ? 'the ones you have stay' : `the one from ${vrWhen(last, have)} stays`;
    const make = k === 'fun' ? (off ? `<em>${why}</em>` : '') : why ? `<em>${have.length ? 'new ones: ' : ''}${why}</em>`
        : `<small class="gp-new">${last ? '＋ a new one' : 'make it'} · ${String(time).split(' · ')[0]}</small><div class="gp-mk2">${GP_TOYS.filter(([v]) => k !== 'fix' || v === 'vibrate').map(([v, w]) => `<button class="gp-mk${gpMark(v)}" data-new="${k}" data-for="${v}"${gpCan(k, v) ? ' disabled' : ''}>${w}</button>`).join('')}${k === 'fix' ? '' : `<button class="gp-mk both" data-new="${k}" data-for="both"${GP_TOYS.some(([v]) => gpCan(k, v)) ? ' disabled' : ''}>${GP_BOTH}</button>`}</div><small class="gp-stays">${stays}</small>`;
    return `<div class="gp-card gp-has${off ? ' off' : ''}${have.length ? ' gp-own' : ''}" data-c="${k}" style="--k:${col}"${off ? ` title="${esc(why)}"` : ''}><i></i><b>${n}</b><span>${t}</span><svg class="gp-w" viewBox="0 0 120 22" preserveAspectRatio="none" aria-hidden="true"><path d="${GP_WAVE[k]}"/></svg>`
        + (have.length ? `<div class="gp-have">${rows}${more > 0 ? `<button class="gp-v gp-older" data-older="${k}"><span>+ ${more} older ⌄</span></button>` : ''}</div>` : '') + make + '</div>';
}
const vrCards = () => `<span class="gp-q">A new script for <span class="cz">${esc(cur.info.name)}</span></span><div class="gp-cards">${gpKinds().map(c => vrCard(c, gpCan(c[0]))).join('')}</div>` + vrOldRows()
    + '<span class="gp-cnote">Nothing is ever written over. A new one is a draft, beside what you have.</span>' + gpMuteLine();
/** (1.109.0) the scripts steamytoy doesn't make any more (Pro, JOI): one row under the cards, a click plays them */
const vrOldRows = () => { const l = vrHave.filter(s => s.way === 'pro' || s.way === 'joi'); return !l.length ? '' : `<div class="gp-old"><span>from before</span>${l.slice(0, 4).map(s => `<button class="gp-v${vrPlays(s) ? ' on' : ''}" data-v="${esc(s.path)}" style="--k:${vrCol(s.way)}"><span>✓ ${VR_W[s.way]} · ${vrWhen(s, l)}</span><em>${vrPlays(s) ? '▶ playing' : '▶ play'}</em></button>`).join('')}</div>`; };
/** a click on a ✓ row: that one plays from now on */
async function vrUse(path) {
    const c = cur, s = vrHave.find(x => vrSame(x.path, path)); if (!c || !s) return;
    gpHide(); gpAcc(null);
    if (vrPlays(s)) return;
    if (s.way === 'fix' && s.draft && s.kind !== 'stroke') { sclGo('fix'); return; }   // (1.201.0: one for a stroker from before just plays)
    if (s.way === 'fun' || s.way === 'fix') { sclGo('fun', false, s.path); return; }
    await vrPut(c, s.path);
}
/** this steamyscript is the clip's one from now on, and the clip goes on where it was */
async function vrPut(c, path) {
    try { await invoke('script_use', { key: c.info.key, videoPath: c.info.video_path, path }); } catch (e) { toast(String(e)); return false; }
    if (cur !== c) return false;
    if (typeof genFix !== 'undefined' && genFix) { fx.was = null; setGenFix(false); }
    return openVideo({ ...(c.info.id != null ? { id: c.info.id } : { path: c.info.video_path }), stay: true, at: video().currentTime || 0, kind: genKind() });
}
/** ＋ a new Beat: made beside what's there */
let vrMaking = false;   // (from the pick to the making's start the sidebar is the new kind's already)
async function vrMake() {
    const c = cur; if (!c || auFlow || vrMaking) return;
    vrRemember(c.info.key, c.script?.path || '');
    gpHide();
    if (typeof fx !== 'undefined') fx.was = null;
    vrMaking = true;   // (before the switch: the sidebar's own check would turn it back)
    try {
        if (genFix) setGenFix(false);
        setFunSide(true); ftTab('script');
        await autogenFirst();
    } finally { vrMaking = false; }
    if (cur !== c || auFlow) return;
    await exLoad();
}

// ------------------------------------------------------------------ what plays: the new one or one from before
let vrSig = '', vrList = [], vrOld = null, vrKeep = null, vrBusy = false, vrPickP = '', vrMenuOn = false;
const vrOff = () => { vrOld = null; vrKeep = null; };
/** the ones a new draft can be felt against, and the one the switch's right half plays */
function vrOthers() { const d = gpDraft(), k = genKind(); return d ? vrList.filter(s => !vrSame(s.path, d.path) && vrFits(s, k)) : []; }
function vrRight() { const l = vrOthers(); return l.find(s => vrSame(s.path, vrPickP)) || l.find(s => vrSame(s.path, vrBefore(cur.info.key))) || l[0] || null; }
/** one row of a small list */
const vrRow = (k, t, s, r, o = {}) => `<button class="vr-r${o.on ? ' on' : ''}${o.off ? ' off' : ''}${o.still ? ' still' : ''}" ${o.attr || ''}${o.off || o.still ? ' tabindex="-1"' : ''} style="--k:${vrCol(k)}"><i></i><span><b>${t}</b>${s ? `<small>${s}</small>` : ''}${o.two || ''}</span><em>${r || ''}</em></button>`;
const vrInert = () => [...$$('#fun-studio > *')].filter(x => !['gs-head', 'gs-ab', 'gs-empty', 'gl-foot', 'ol-find', 'ol', 'ol-none', 'ol-foot'].includes(x.id));
function vrSwitch() {
    const el = $('#gs-ab'); if (!el) return;
    const d = cur && !auFlow && !gpInFix() ? gpDraft() : null, sig = d ? `${d.key}|${d.path}|${exAll.length}` : '';
    if (sig !== vrSig) {
        vrSig = sig; vrList = []; vrMenuOn = false; vrPickP = '';
        if (d) { const c = cur; vrGet(c.info).then(l => { if (vrSig === sig && cur === c) { vrList = l; vrSwitch(); } }); }
    }
    const r = d ? vrRight() : null, l = r ? vrOthers() : [];
    el.classList.toggle('hidden', !r);
    $('#fun-studio').classList.toggle('vr-old', !!vrOld);
    for (const x of vrInert()) if (x.inert !== !!vrOld) x.inert = !!vrOld;
    if (!r) { if (el.dataset.h) { el.dataset.h = ''; el.innerHTML = ''; } return; }
    const hand = s => 'handmade' + (vrWhich(s, vrList) ? ' · ' + (swOwn(s) || vrWhich(s, vrList)) : ''), word = s => s.way === 'fun' ? hand(s) : `${s.way === d.way ? '' : VR_W[s.way] + ' · '}${vrWhen(s, vrList)}`, many = l.length > 1;
    const html = `<span class="gs-abl">what plays</span><div class="gs-abs"><button data-ab="new" class="${vrOld ? '' : 'on'}">new · ${vrWhen(d)}</button>`
        + `<button data-ab="old" class="${vrOld ? 'on' : ''}">${many ? `before: ${word(r)}` : r.way === 'fun' ? hand(r) : `${word(r)} · ${vrState(r)}`}</button>`
        + `${many ? `<button data-ab="more" class="gs-abm${vrMenuOn ? ' on' : ''}" aria-label="Pick another one from before">⌄</button>` : ''}</div>`
        + (vrMenuOn ? `<div class="vr-menu">${l.map(s => vrRow(s.way, swFull(s, vrList), vrSub(s), vrOld && vrSame(vrOld.path, s.path) ? '▶ playing' : '▶ play', { attr: `data-old="${esc(s.path)}"`, on: vrSame(r.path, s.path) })).join('')}</div>` : '')
        + (vrOld ? '<small>The one from before, to compare. The settings below belong to the new one, so they rest.</small>' : '');
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
}
/** swap at the same second: to one from before (s), or back to the new one (null). Nothing is kept, the draft stays what it is */
async function vrSwap(s) {
    const c = cur; if (!c || vrBusy || (!s && !vrOld) || (s && !gpDraft()) || (s && vrOld && vrSame(s.path, vrOld.path))) return true;
    vrBusy = true;
    try {
        if (s && !vrOld) {   // a change that still waits is saved first
            clearTimeout(autoT); if (c.dirty && c.autoPath) await autoSave(false, true); else await c.saving?.catch(() => {});
            if (cur !== c) return false;
            vrKeep = { script: c.script, path: c.autoPath || c.script?.path };
        }
        const r = await invoke('clip_script_play', { key: c.info.key, videoPath: c.info.video_path, path: s ? s.path : vrKeep.path });
        if (cur !== c) return false;
        c.script = s ? r : vrKeep.script; vrOld = s; if (!s) vrKeep = null;
        beatCache = { pts: null, hits: [] };
        sendParams(true); sync(); drawHeat(); renderScriptInfo(); if (typeof renderFine === 'function') renderFine(); npKind();
        return true;
    } catch (e) { toast(String(e?.message || e)); return false; } finally { vrBusy = false; vrSwitch(); slHead(); }
}
/** before anything that works on the draft (Cancel, Edit it, Export, another tab): the new one plays again */
const vrBack = () => vrOld ? vrSwap(null) : Promise.resolve(true);
/** the words beside the name: "new · a draft · just now" / "3 Dec · exported · to compare" */
function vrSay() {
    if (!cur || auFlow || inVibe) return '';
    if (vrOld) return `${vrOld.way === 'fun' ? `handmade${vrWhich(vrOld, vrList) ? ' · ' + vrWhich(vrOld, vrList) : ''}` : `${vrWhen(vrOld, vrList)} · ${vrState(vrOld)}`} · to compare`;
    const d = !gpInFix() && gpDraft(); if (d) return `new · a draft · ${vrWhen(d)}`;
    const w = !gpOpen() && gpWentTo(); return w ? `exported · ${w}` : '';   // (1.184.0)
}
/** while a new one is made: what's still here, untouched */
function vrStill(work) {
    const el = $('#gs-still'); if (!el) return;
    const sig = work && cur ? cur.info.key + '|' + (makingKind() || '') : '';
    if (el.dataset.s !== sig) {
        el.dataset.s = sig; el.innerHTML = '';
        if (sig) {
            const c = cur, k = genKind();
            vrGet(c.info).then(a => {
                const l = a.filter(s => vrFits(s, k)); if (el.dataset.s !== sig || !l.length) return;
                el.innerHTML = `<span class="vr-lab">still here · untouched</span>${l.slice(0, 3).map(s => vrRow(s.way, swFull(s, l), vrSub(s), 'stays', { still: true })).join('')}`
                    + `${l.length > 3 ? `<p>+ ${l.length - 3} more</p>` : ''}<p>Nothing is written over. When it’s done you have both.</p>`;
                el.classList.remove('hidden');
            });
        }
    }
    el.classList.toggle('hidden', !el.innerHTML);
}

// ------------------------------------------------------------------ steamylib: the mark is the door
let nvAll = new Map();   // (1.177.0) every draft that waits, by clip
let nvD = new Map(), nvMk = new Map(), nvPopR = null, nvTok = 0;   // drafts by clip · being made by clip ({ k, pct }) · the clip the list is open for
const nvQ = r => lqQ.find(q => q.tile && q.key === r.key && (q.state === 'running' || q.state === 'waiting'));
const nvNow = r => { const q = nvQ(r); return nvMk.get(r.key) || (q ? { k: q.only ? mkWay(q.only[0]) : lqW(q), pct: Math.round(q.pct || 0), wait: q.state === 'waiting' } : null); };
/** the drafts changed: only those clips' tiles are drawn again */
function nvDrafts() {
    const now = new Map(), all = new Map();
    for (const d of exAll) { if (d.exported || d.just) continue; if (!now.has(d.key)) now.set(d.key, d); all.set(d.key, [...(all.get(d.key) || []), d]); }
    const sig = m => k => (m.get(k) || []).map(d => d.path).join('|'), a = sig(nvAll), b = sig(all), keys = [...new Set([...nvAll.keys(), ...all.keys()])].filter(k => a(k) !== b(k));
    nvD = now; nvAll = all; if (keys.length) libKindRedraw(keys);
}
/** a tile's marks: what the clip has, the ＋, and below them the new one (being made, or a draft) */
function tileMarks(r) {
    const mk = nvNow(r), d = !mk && nvD.get(r.key), paths = (r.auto_paths || '').split('|').filter(Boolean);
    const mark = (cls, k, t, at = '') => `<span class="mark nv ${cls}" style="--k:${vrCol(k)}"${at}><i></i>${t}</span>`;
    let main = r.script_path ? scriptMark(r) : '';
    // (the draft is all it has: one mark says both · a Fix that waits: the funscript it's made from is the one you have)
    if (d && d.way !== 'fix' && r.auto && paths.every(p => vrSame(p, d.path))) main = '';
    else if (d && d.way === 'fix' && !r.auto && rowTop(r) === 'real') main = `<span class="mark real">${icon('i-fun')}Funscript${funAk(r)}</span>`;
    // (1.177.0: on a tile each script's own mark says draft or done; the plate is for the list, and for a draft without a mark)
    const said = !!d && nvKinds(r).some(m => nvWaits(r, m)), who = d && (nvAll.get(r.key) || []).length === 1 && !r.auto ? vrToy(d) + ' ' : '';
    const second = mk ? mark('mkg', mk.k, `${main ? 'new ' : ''}${VR_W[mk.k]} · ${mk.wait ? 'waits' : mk.pct + ' %'}`)
        : d ? mark('drf' + (said ? ' said' : ''), d.way, `${d.made >= GP_T0 ? 'new ' : ''}${VR_W[d.way]} · ${who}draft →`, ' role="button" data-draft title="Opens it in gen: feel it, then Export or Cancel"') : '';
    const add = mk ? '' : `<span class="mark nv add" role="button" data-newscript title="${main || d ? 'A new script. What you have stays' : 'Make a script for this clip'}">＋${main || d ? '' : '<u>&nbsp;script</u>'}</span>`;
    return `<span class="mks${second && !said ? ' two' : ''}"><span class="mkr">${main}${add}</span>${nvIcs(r)}${second ? `<span class="mkr">${second}</span>` : ''}${byeTile(r)}</span>`;
}
// ------------------------------------------------------------------ 1.122.0 – the script marks (TODO 149, feedback 005 point 07, the user:
// "all script types in the thumbnails should be displayed as logos and be clickable in the thumbnail under the plus"; picked way 1 "but they
// maybe a tiny bit too big and make sure the hovertext stays above the thumbnail, when it is wider than the thumbnail size")
const NV_NAME = { fun: 'Funscript', fix: 'steamyfixscript', classic: 'steamybeatscript', hero: 'steamyheroscript', pro: 'steamyproscript', joi: 'steamyjoiscript' };
const NV_SAYS = { fun: 'handmade, by a person', fix: 'a stroker’s funscript, turned into vibration', classic: 'written from the music', hero: 'follows a Cock Hero’s beat bar' };
/** 1.206.0 (TODO 316, the user's pick A "pictures": "make them way more logical and recognizable"): where a script comes from, and the two toys.
 *  One line style on a 16 px grid; .f = filled */
const NV_SVG = {
    fun: '<path d="M2.2 11.2 5.6 4.6l4 6 4.2-7"/><circle class="f" cx="2.2" cy="11.2" r="1.55"/><circle class="f" cx="5.6" cy="4.6" r="1.55"/><circle class="f" cx="9.6" cy="10.6" r="1.55"/><circle class="f" cx="13.8" cy="3.6" r="1.55"/>',   // points somebody set by hand
    classic: '<path d="M5.9 11.8V4.4l7-1.7v7.6"/><ellipse class="f" cx="4.2" cy="11.9" rx="2" ry="1.6"/><ellipse class="f" cx="11.2" cy="10.4" rx="2" ry="1.6"/>',   // music
    hero: '<circle cx="4.6" cy="8" r="3.1"/><circle class="f" cx="10.4" cy="8" r="1.45"/><circle class="f" cx="14.2" cy="8" r="1.15"/>',   // the beat bar: dots fly into the ring
    fix: '<path d="M13.3 5a3.3 3.3 0 0 1-4.5 3.6l-4.4 4.4a1.35 1.35 0 0 1-1.9-1.9l4.4-4.4A3.3 3.3 0 0 1 10.5 2.2L8.7 4l.5 2.3 2.3.5z"/>',   // a wrench
    pro: '<path d="M1.6 8s2.4-4 6.4-4 6.4 4 6.4 4-2.4 4-6.4 4-6.4-4-6.4-4z"/><circle class="f" cx="8" cy="8" r="1.9"/>',   // it watched the picture
    joi: '<path d="M2.4 3.2h11.2v7.2H7.8L4.6 13v-2.6H2.4z"/>',   // somebody speaks
    vibrate: '<rect x="5.9" y="2.6" width="4.2" height="10.8" rx="2.1"/><path d="M3.3 5.6c-.9 1.5-.9 3.3 0 4.8M12.7 5.6c.9 1.5.9 3.3 0 4.8"/>',   // it buzzes on both sides
    stroke: '<rect x="5" y="4.9" width="6" height="6.2" rx="1.3"/><path d="M5.4 2.9 8 .9l2.6 2M5.4 13.1 8 15.1l2.6-2"/>',   // its sleeve goes up and down
};
const nvSvg = k => `<svg class="mk-k" viewBox="0 0 16 16">${NV_SVG[k] || NV_SVG.classic}</svg>`;
/** the kind alone, without a toy: the kind buttons, the queue, edit's cards */
const ksMark = (w, z = 0) => `<span class="ks" style="--k:${vrCol(w)}${z ? `;--z:${z}px` : ''}">${nvSvg(w)}</span>`;
/** what the clip has, one mark per kind and toy: [{ w, k, on }] (from the row, no waiting: the click asks for the files) */
function nvKinds(r) {
    const out = [], add = (w, k) => { if (!out.some(m => m.w === w && m.k === k)) out.push({ w, k }); };
    const slots = (r.autos || '').split(',').filter(Boolean), fixed = (r.fixed || '').split(',').filter(Boolean);
    if (r.script_path && !r.auto) {
        if (isFixed(r)) add('fix', 'vibrate');
        else { const ks = funKinds(r); (ks.length ? ks : ['']).forEach(k => add('fun', k)); if (fixed.length) add('fix', 'vibrate'); }
    }
    for (const s of slots) { const k = s.split('+')[0]; add(slotWay(s), k === 'any' ? '' : k); }
    if (!out.length) return out;
    const top = r.auto ? slotWay(slots[0]) : rowTop(r), want = wantedKind();
    const pool = out.filter(m => top === 'real' ? m.w === 'fun' || m.w === 'fix' : m.w === top);
    const on = pool.find(m => m.k === want) || pool[0]; if (on) on.on = true;
    return out;
}
/** one script = one tag with two pictures: where it comes from | the toy. Plays = filled with a small ▶, a draft = dashed and says so, done = nothing.
 *  m = { w, k, on, d: its draft } · at = what makes it a button (none: only a picture) */
const nvTag = (m, at = '') => `<span class="mk-ib${m.on ? ' on' : ''}${m.d ? ' dr' : ''}"${at} style="--k:${vrCol(m.w)}">${m.on ? '<svg class="mk-p" viewBox="0 0 8 10"><path d="M1 .8 7.4 5 1 9.2z"/></svg>' : ''}${m.d ? '<em>draft</em>' : ''}<i>${nvSvg(m.w)}</i>${m.k ? `<i class="mk-ty">${nvSvg(m.k)}</i>` : ''}</span>`;
const nvIc = m => nvTag(m, ` role="button" data-mk-w="${m.w}" data-mk-k="${m.k}"${m.d ? ` data-draft="${esc(m.d.path)}"` : ''}`);
/** 1.177.0 (the user: "it should be well visible which one is a draft and which one is done in lib"): the draft of this mark that waits, or null */
const nvWaits = (r, m) => (nvAll.get(r.key) || []).find(d => d.way === m.w && (!m.k || m.w === 'fix' || d.kind === m.k)) || null;
const nvAllOf = r => nvKinds(r).map(m => ({ ...m, d: nvWaits(r, m) }));
/** (1.206.0, the user: "if the thumbnails get too small to fit them vertically, make a burger menu") data-n = how many rows it needs: where they don't fit
 *  (lib.css) only the one that plays stays, and ☰ opens the list with all of them. A draft that's folded away is still said */
const nvIcs = r => { const l = nvAllOf(r); return l.length ? `<span class="mk-ics" data-n="${Math.min(8, l.length + (nvNow(r) ? 1 : 0))}">${l.map(nvIc).join('')}${l.length > 1 ? `<span class="mk-more${l.some(m => m.d && !m.on) ? ' dr' : ''}" role="button" aria-label="All ${l.length} scripts">☰ ${l.length}${l.some(m => m.d && !m.on) ? '<em>draft</em>' : ''}</span>` : ''}</span>` : ''; };
function nvMore(r, b) {
    let p = $('#mk-pop'); if (!p) { p = document.createElement('div'); p.id = 'mk-pop'; p.className = 'pop newpop hidden'; document.body.append(p); }
    if (!b || (!p.classList.contains('hidden') && p.dataset.key === r.key)) { p.classList.add('hidden'); return; }
    const l = nvAllOf(r); p.dataset.key = r.key;
    p.innerHTML = `<span class="vr-lab">${l.length} scripts</span>` + l.map((m, i) => `<button class="mk-li" data-i="${i}">${nvTag(m)}<span>${NV_NAME[m.w] || m.w}<small>${[m.k && (m.k === 'stroke' ? 'stroker' : 'vibrator'), m.on && 'plays', m.d && 'a draft, opens in gen'].filter(Boolean).join(' · ')}</small></span></button>`).join('');
    p.onclick = e => { const x = e.target.closest('.mk-li'), m = x && l[+x.dataset.i]; if (!m) return; p.classList.add('hidden'); if (m.d) nvDraft(r, m.d.path); else nvPlayMark(r, m.w, m.k, b.closest('.tile')); };
    closePops(p); p.classList.remove('hidden'); const q = b.getBoundingClientRect();
    p.style.left = Math.max(8, Math.min(q.right - p.offsetWidth, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.max(8, Math.min(q.bottom + 4, innerHeight - p.offsetHeight - 8)) + 'px';
}
const nvWord = el => { const w = el.dataset.mkW, k = el.dataset.mkK; return `${NV_NAME[w] || w}${k ? ' · ' + (k === 'stroke' ? 'stroker' : 'vibrator') : ''}${el.classList.contains('on') ? ' · plays' : ''}${el.classList.contains('dr') ? ' · a draft, opens in gen' : ''}`; };
/** the legend for the first start and Settings → Scripts */
const nvLegend = () => { const one = (pic, b, s) => `<span>${pic}<b>${b}</b><small>${s}</small></span>`, toy = k => `<span class="ks" style="--k:#fff">${nvSvg(k)}</span>`;
    return `<div class="mk-leg">${['fun', 'fix', 'classic', 'hero'].map(w => one(ksMark(w), NV_NAME[w], NV_SAYS[w])).join('')}${one(toy('vibrate'), 'for a vibrator', 'it buzzes on both sides')}${one(toy('stroke'), 'for a stroker', 'its sleeve goes up and down')}`
        + `${one(nvTag({ w: 'classic', k: 'vibrate', on: true }), 'filled, with ▶', 'this one plays when you click the video')}${one(nvTag({ w: 'classic', k: 'stroke', d: true }), 'dashed, says draft', 'waits in steamytoy until you export it')}</div>`; };
/** a click on a mark: the video plays with that script (the newest of that kind and toy; a handmade one's own file) */
async function nvPlayMark(r, w, k, tile) {
    const l = await vrGet(r, k || wantedKind()), s = l.find(x => x.way === w && (!k || !x.kind || x.kind === k) && !x.draft) || l.find(x => x.way === w);
    if (!s) { toast('That script isn’t there any more. Resync the library.'); return; }
    try { await invoke('script_use', { key: r.key, videoPath: r.video_path, path: s.path }); } catch (e) { toast(String(e?.message || e)); return; }
    r.choice = w === 'fun' || w === 'fix' ? 'fun' : w;
    openVideo({ id: r.id, sharp: true, resume: tile?.dataset.resume === '1', kind: w === 'fun' || w === 'fix' ? '' : s.kind });   // (1.178.0: the one you clicked, whichever toy is connected)
}
/** its name, as a label that floats over everything (never cut off by the tile) */
function nvNameShow(b) {
    let n = $('#mk-name'); if (!n) { n = document.createElement('div'); n.id = 'mk-name'; document.body.append(n); }
    if (!b) { n.classList.remove('on'); return; }
    n.textContent = nvWord(b); n.style.setProperty('--k', b.style.getPropertyValue('--k'));
    const m = b.getBoundingClientRect(); n.classList.add('on');
    const w = n.offsetWidth, left = m.left - w + 1 >= 4 ? m.left - w + 1 : Math.min(innerWidth - w - 4, m.right - 1);
    n.style.left = left + 'px'; n.style.top = m.top + 'px'; n.style.height = m.height + 'px';
}

const nvBar = r => { const m = nvNow(r); return m ? `<i class="nvbar" style="width:${m.pct}%;--k:${vrCol(m.k)}"></i>` : ''; };
/** the clip's newest one of this kind was made with an older version: it says so where you'd make a new one */
const nvBehind = (l, w) => { const n = Math.max(0, ...l.filter(s => s.way === w).map(s => svParse(s.sv)?.n || 0)), old = n && !l.some(s => s.way === w && svIsNew(s.sv)); return old ? `<u class="nv-up">newer than your v${n}</u>` : ''; };
/** the ＋'s list, below the mark (or where you right-clicked) */
async function nvOpen(r, x, y) {
    const pop = $('#newpop'); if (!r || !pop) return;
    // 1.210.0 (TODO 329, the user: "There is a 1 sec delay when you open this thing. And there should also be the engine versions visible, in old scripts and
    // when you want to create a new one with a new version of the engine"): it's there at once with what the tile knows, the rest fills in
    const tok = ++nvTok, kind = wantedKind(), known = nvKnows(r); nvDraw(r, known, x, y);
    const l = await vrGet(r, kind); if (tok !== nvTok || pop.classList.contains('hidden')) return;
    nvDraw(r, l.failed ? known : l, x, y);
}
/** what the library's row says about the clip's scripts, the newest first (no file is opened) */
function nvKnows(r) {
    const out = (nvAll.get(r.key) || []).map(d => ({ path: d.path, way: d.way, kind: d.kind, sv: d.sv, made: d.made, draft: true, name: '', by: '' }));
    for (const x of svsOf(r)) if (!out.some(s => vrSame(s.path, x.path))) out.push({ path: x.path, way: x.way, kind: x.kind, sv: `${x.slot}:${x.n}${x.hand ? '!' : ''}`, made: 0, draft: false, name: '', by: '' });
    if (r.script_path && !r.auto && !isFixed(r)) out.push({ path: r.script_path, way: 'fun', kind: funKinds(r)[0] || '', sv: '', made: 0, draft: false, name: '', by: '' });
    return out.sort((a, b) => b.made - a.made);
}
function nvDraw(r, l, x, y) {
    const pop = $('#newpop'); nvPopR = { r, l };
    const nm = czHas('names') ? 'this clip' : esc(r.name), hand = l.filter(s => s.way === 'fun'), busy = !!nvNow(r), has = w => l.some(s => s.way === w);
    const fixNo = !hand.length ? 'needs a funscript' : hand.some(s => s.kind === 'stroke') ? '' : 'already for vibrators', two = (no, why = () => '') => no || busy ? '' : gpForB(why);   // (1.167.0: vibrator or stroker right here)
    pop.innerHTML = (l.length ? `<span class="vr-lab">${nm} has</span>${l.slice(0, 3).map(s => vrRow(s.way, swFull(s, l), vrSub(s), 'stays', { still: true })).join('')}${l.length > 3 ? `<p>+ ${l.length - 3} more, they stay too</p>` : ''}`
            + `<hr><span class="vr-lab">a new one · ${l.length > 1 ? 'the old ones stay' : 'the old one stays'}</span>` : `<span class="vr-lab">make a script for ${nm}</span>`)
        + vrRow('classic', (has('classic') ? 'Another Beat' : 'Beat') + slV('classic'), nvBehind(l, 'classic') || (has('classic') ? 'another one, beside what you have' : 'from the music'), busy ? '' : 'about a minute', { attr: 'data-mk="classic"', off: busy, two: two() })
        + vrRow('hero', (has('hero') ? 'Another Hero' : 'Hero') + slV('hero'), nvBehind(l, 'hero') || 'cockheroes · you show it the beats', '', { attr: 'data-mk="hero"', off: busy, two: two() })   // (1.116.2: the user's screenshot, Hero was missing here)
        + vrRow('fix', (has('fix') ? 'Another Fix' : 'Fix') + slV('fix'), fixNo || nvBehind(l, 'fix') || 'turns the stroker script into vibration', fixNo || busy ? '' : 'seconds', { attr: 'data-mk="fix"', off: busy || !!fixNo, two: fixNo || busy ? '' : gpForB(null, true) })
        + `<p>${busy ? 'One is being made for this clip right now.' : l.length ? 'Nothing is ever written over.' : 'Each one opens in gen as a draft.'}${toyKind() && !busy ? ' <i class="gp-dot"></i> = your toy right now.' : ''}</p>`;
    closePops(pop); pop.classList.remove('hidden');
    pop.style.left = Math.max(8, Math.min(x, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, Math.min(y, innerHeight - pop.offsetHeight - 8)) + 'px';
}
/** made from a tile. Beat: straight into gen's wait, as if picked on the video (1.111.0, the user: "when pressing this, it should
 *  directly lead you to the gen loading screen"). Fix: you stay in steamylib, and the play button keeps playing the one it played */
async function nvMake(r, k, l, toy) {
    $('#newpop').classList.add('hidden');
    if (nvNow(r)) return;
    // (1.121.0, feedback 005 point 08, the user: "When i click the fix script, it still does not bring me instantly into gen with the fix
    // script ready to rock"): Fix opens in gen like Beat and Hero (it made its draft at the tile before)
    if (k === 'fix') toy = 'vibrate';   // (1.201.0: Fix only makes scripts for a vibrator)
    if (k === 'classic' || k === 'hero' || k === 'fix') { await nvBeatInGen(r, k, toy); return; }
    const was = l.find(s => s.on);
    vrRemember(r.key, was?.path || '');
    if (!(await lqAdd(r, true, null, [MK_BEAT], { tile: true, had: was?.path || '', knew: exAll.map(d => d.path) }))) return;
    libKindRedraw([r.key]); lqStart(true);
}
async function nvBeatInGen(r, k = 'classic', toy = '') {
    const me = nvGoOn(k, toy); let ok = false;
    try { ok = await openVideo({ id: r.id, to: 'fun' }); } finally { if (!ok) nvGoOff(me); }
    if (ok) return nvBeatHere(toy, k, me);
}
/** 1.199.1 (TODO 304, the user: "when i click this …, and it swaps to gen, i still get those 4 squares being displayed for about 1-2 seconds"): it's picked
 *  already, so gen never shows its cards on the way. Until the making starts (or Hero's steps, or Fix) the video says what comes, and the sidebar whose script
 *  it is. A question, a no, another clip: the cards are there again */
let nvGo = null;
function nvGoOn(k, toy) { clearInterval(nvGo?.t); const me = nvGo = { k, toy }; nvGoDraw(); return me; }
function nvGoOff(me = nvGo) { if (!me || nvGo !== me) return; clearInterval(me.t); nvGo = null; nvGoDraw(); }
function nvGoDraw() {
    const st = $('#stage'); if (!st) return; let e = $('#nv-go');
    if (!e) { e = document.createElement('div'); e.id = 'nv-go'; e.setAttribute('role', 'status'); e.innerHTML = '<i class="sb-w"></i><span>Getting ready</span>'; st.append(e); }
    e.className = nvGo ? 'stage-busy big' : 'hidden'; st.classList.toggle('nv-going', !!nvGo);
    if (nvGo) { e.style.setProperty('--acc', SL_K[nvGo.k][1]); e.firstElementChild.textContent = SL_K[nvGo.k][0]; }
    slStage();
}
/** the pick is made: over as soon as what comes next is on the screen (or it asks, or it can't) */
function nvGoWatch(me, c) {
    const till = Date.now() + 12000;
    const look = () => { if (nvGo !== me) return clearInterval(me.t); if (cur !== c || auFlow || hdEl || (me.k === 'fix' && genFix && !gpStep) || $('#ask-pop')?.classList.contains('on') || $('#ai-pop')?.classList.contains('on') || Date.now() > till) nvGoOff(me); };
    me.t = setInterval(look, 50); look();
}
/** … for the open clip */
async function nvBeatHere(toy = '', k = 'classic', me = nvGoOn(k, toy)) {
    const c = cur; let on = false; if (!c) return nvGoOff(me);
    try { on = await nvPickHere(c, toy, k); } finally { if (on) nvGoWatch(me, c); else nvGoOff(me); }
}
async function nvPickHere(c, toy, k) {
    // (the clip's scripts load first: without one the cards come up by themselves, with one it's "＋ new script")
    for (let i = 0; i < 60 && cur === c && gpStep !== 'pick' && !(c.script && npPlays?.()); i++) await new Promise(f => setTimeout(f, 100));
    if (cur !== c || auFlow) return false;
    if (gpStep !== 'pick') { await slAnother(); if (cur !== c || gpStep !== 'pick') return false; }
    if (toy) gpForAsked = true; return gpPick(k, toy) !== false;   // (Hero: the place-the-dot line on the video)
}
/** a draft's mark: it opens in steamygen, with Cancel · Edit it · Export → */
async function nvDraft(r, path = '') {
    const d = (nvAll.get(r.key) || []).find(x => x.path === path) || nvD.get(r.key); if (!d) return;
    const was = (await vrGet(r, wantedKind())).find(s => s.on);
    if (was && !vrSame(was.path, d.path)) vrRemember(r.key, was.path);
    try { await invoke('script_use', { key: r.key, videoPath: r.video_path, path: d.path }); } catch (e) { toast(String(e)); return; }
    vrDoor = d.path;
    if (!(await openVideo({ id: r.id, to: 'fun', kind: d.way === 'fix' ? '' : d.kind }))) return;   // (1.178.0: with a vibrator connected the stroker's draft opened the vibrator's)
    if (d.way === 'fix') {   // (Fix first reads which toy the funscript is for: right after opening it doesn't know yet)
        const c = cur; for (let i = 0; i < 40 && cur === c && c.funVib === undefined; i++) await new Promise(f => setTimeout(f, 100));
        if (cur !== c) return;
        // (1.121.0, feedback 005 point 16, the user: "When im in Lib and I click on a created fix script draft then it tries to ask me again
        // what type of script i want to create"): the cards came up because the clip has no steamyscript; the Fix draft is what opens
        gpHide(); if (d.kind === 'stroke') { sclGo('fun', false, d.path); gpFoot(); return; }   // (1.201.0: Fix makes none for strokers any more, one from before just plays)
        sclGo('fix'); gpAcc('fix');
        setTimeout(() => { if (cur === c && gpStep) { gpHide(); gpAcc('fix'); } }, 400);
    }
    gpFoot();
}
function bindVers() {
    // (1.122.0) the script marks on the tiles
    document.querySelectorAll('.mk-legbox').forEach(b => { b.innerHTML = nvLegend(); });
    const hitMk = e => e.target.closest?.('#grid .mk-ib[data-mk-w], #grid .mk-more');
    for (const ev of ['pointerdown', 'mousedown', 'dblclick']) document.addEventListener(ev, e => { if (hitMk(e)) e.stopPropagation(); }, true);
    document.addEventListener('click', e => {
        const b = hitMk(e); if (!b) return; e.stopPropagation(); e.preventDefault(); nvNameShow(null);
        const t = b.closest('.tile'), r = lib.find(x => x.id === tileId(t)); if (!r) return;
        if (b.matches('.mk-more')) { nvMore(r, b); return; }
        $('#mk-pop')?.classList.add('hidden');
        if (b.dataset.draft) { $('#newpop').classList.add('hidden'); nvDraft(r, b.dataset.draft); } else nvPlayMark(r, b.dataset.mkW, b.dataset.mkK, t);   // (1.206.0: a draft's mark is one button, it opens in gen)
    }, true);
    document.addEventListener('pointerover', e => { const b = hitMk(e); if (b?.dataset.mkW) nvNameShow(b); else if (!e.target.closest?.('#mk-name')) nvNameShow(null); });
    document.addEventListener('scroll', e => { nvNameShow(null); if (e.target.id === 'f-lib') $('#mk-pop')?.classList.add('hidden'); }, true);
    const ab = document.createElement('div'); ab.className = 'gs-ab hidden'; ab.id = 'gs-ab'; $('#gs-head')?.after(ab);
    const still = document.createElement('div'); still.className = 'gs-still hidden'; still.id = 'gs-still'; ab.after(still);
    ab.addEventListener('click', e => {
        const o = e.target.closest('[data-old]'), b = e.target.closest('[data-ab]');
        if (o) { vrPickP = o.dataset.old; vrMenuOn = false; const s = vrOthers().find(x => vrSame(x.path, vrPickP)); if (s) vrSwap(s); vrSwitch(); return; }
        if (!b) return;
        if (b.dataset.ab === 'more') { vrMenuOn = !vrMenuOn; vrSwitch(); return; }
        vrMenuOn = false; vrSwap(b.dataset.ab === 'old' ? vrRight() : null); vrSwitch();
    });
    const pop = document.createElement('div'); pop.className = 'pop newpop hidden'; pop.id = 'newpop'; document.body.append(pop);
    pop.addEventListener('click', e => { const b = e.target.closest('[data-mk]'); if (b && !b.classList.contains('off') && nvPopR) nvMake(nvPopR.r, b.dataset.mk, nvPopR.l, e.target.closest('[data-for]')?.dataset.for || gpHere()); });
    // (caught first: the tile under it doesn't open, get selected or dragged)
    const hit = e => e.target.closest?.('#grid [data-newscript], #grid [data-draft]:not(.mk-ib)');
    for (const ev of ['pointerdown', 'mousedown', 'dblclick']) document.addEventListener(ev, e => { if (hit(e)) { e.stopPropagation(); if (ev === 'mousedown') closePops(pop); } }, true);
    document.addEventListener('click', e => {
        const b = hit(e); if (!b) return; e.stopPropagation(); e.preventDefault();
        const r = lib.find(x => x.id === tileId(b.closest('.tile'))); if (!r) return;
        if (b.hasAttribute('data-draft')) { pop.classList.add('hidden'); nvDraft(r, b.dataset.draft); return; }
        if (!pop.classList.contains('hidden') && nvPopR?.r.key === r.key) { pop.classList.add('hidden'); return; }
        const t = b.closest('.thumb')?.getBoundingClientRect(), m = b.getBoundingClientRect(); nvOpen(r, t ? t.left : m.left, m.bottom + 6);
    }, true);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (!pop.classList.contains('hidden')) { pop.classList.add('hidden'); e.stopPropagation(); return; }
        if (vrOpen && !$('#gpick').classList.contains('hidden') && $('#v-fun').classList.contains('on') && !document.querySelector('.popwrap.on')) { gpHide(); gpAcc(null); e.stopPropagation(); }
    }, true);
    nvDrafts();
}
