'use strict';
// 1.166.0 – the new edit, part 2: which script (the cards), its name on top of the sidebar, and the locks (TODO 196, the user: "there has to
// be a system in place where you have to select which script version you want to edit before being able to edit it. And we need probably also
// lock gen tab once you are inside edit and have made changes, so that you have to save the scripts first before being able to go back to
// gen"). The list is the clip's own (vers.js), so the names are the same everywhere.
const EN_PLACE = { fun: 'gen', lib: 'the library', play: 'vibe', k4: 'upscale' };
const enDirty = () => !!cur && ed.dirty && ed.key === cur.info?.key;
const enSame = () => EN.list.find(s => vrSame(s.path, cur?.script?.path)) || null;

// ---------------------------------------------------------------- coming in
/** edit opens (edEnter): with several scripts it asks once which one; from gen's Edit → it knows already */
async function enEnter(look = false) {
    enBuild(); $('#v-edit').classList.toggle('en', enOn()); if (!enOn()) return;
    if (!cur) { enCards(false); return; }
    const c = cur, direct = EN.direct || look; EN.direct = false;
    // (another script was picked in gen or vibe since: that one is meant)
    if (!ed.dirty && ed.key === c.info.key && ed.src !== 'empty' && EN.path && c.script?.path && !vrSame(EN.path, c.script.path)) edLoad(edDefaultSrc());
    const id = `${c.info.key}|${c.script?.path || ''}`, ask = !direct && !ed.dirty && EN.askKey !== id && ed.src !== 'empty';
    if (ask) { $('#en-cards').innerHTML = ''; enCards(true, false); }
    EN.list = await vrGet(c.info); if (cur !== c || !enOn()) return; EN.me = enSame();
    if (ask && !gpOpen() && EN.list.length !== 1 && !EN.list.failed) enCards(true); else { EN.askKey = id; enCards(false); }
    enRender();
}
/** edLoad has read a script */
async function enLoaded() {
    if (!EN.built) return; ed.part = null; if (ed.src === 'empty' && (EN.newFor || EN.kindOf !== ed.key)) { EN.kind = EN.newFor || wantedKind(); EN.kindOf = ed.key; EN.newFor = ''; }   // (1.168.0: a new one starts for the toy you use, not always a vibrator)
    EN.path = ed.src === 'empty' ? '' : cur?.script?.path || ''; EN.saved = ''; EN.takes = []; EN.names = new Map(); EN.same = null; EN.before = false; EN.savedJ = enSnap(); enTh = {}; EN.me = enSame(); enRender();
    if (!EN.me && cur && enOn()) { const c = cur, l = await vrGet(c.info); if (cur === c) { EN.list = l; EN.me = enSame(); enRender(); } }
}
/** saved: an edited steamyscript is a file of its own from now on, and that one is what's open here */
async function enSaved() {
    EN.saved = ed.savedTo; const c = cur, l = await vrGet(c.info); if (cur !== c || !ed.savedTo) return;
    EN.list = l; if (vrSame(c.script?.path, ed.savedTo)) { EN.path = c.script.path; EN.askKey = `${c.info.key}|${EN.path}`; } EN.me = enSame() || EN.me; enRender();
}
/** edit closes. An empty start nobody drew in is forgotten, the clip's own script plays again */
function enLeave() { enTapEnd(); enBefore(false); if (ed.src === 'empty' && !ed.dirty && ed.key) enReload(); }
async function enReload() { ed.key = null; const c = cur; if (c?.script) await chooseScript(c.auto ? c.playing : '', { force: true, quiet: true }); }

// ---------------------------------------------------------------- the cards
function enCards(on, draw = true) {
    EN.cards = on; const el = $('#en-cards'); if (!el) return; el.hidden = !on; $('#v-edit').classList.toggle('en-ask', on);
    if (on) { if (!video().paused) video().pause(); if (draw) enCardsDraw(); }
}
const enWhat = s => s.way === 'fun' ? 'Funscript' : (VR_W[s.way] || 'Script') + svVN(s.sv);
const enWhen = s => swOwn(s) || (s.way === 'fun' ? vrWhich(s, EN.list) || 'handmade' : vrWhen(s, EN.list));
function enCardsDraw() {
    const el = $('#en-cards'), held = !!gpOpen(), here = ed.key === cur.info.key && ed.src !== 'empty';
    const card = s => { const me = vrSame(s.path, cur.script?.path), old = s.way === 'pro' || s.way === 'joi'; return `<button class="en-card${me ? ' was' : ''}" data-open="${esc(s.path)}" style="--k:${vrCol(s.way)}"${held && !me ? ' disabled' : ''}><i></i><span class="en-h">${ksMark(s.way, 20)}<b>${enWhat(s)}</b>${me ? '<em>plays now</em>' : ''}</span><canvas data-pic="${esc(s.path)}"></canvas><span class="en-f"><span>${enWhen(s)}</span><span>${s.way === 'fun' ? 'your own file' : old ? 'from before' : vrState(s)}</span></span></button>`; };
    const col = (toy, name, ic) => { const l = EN.list.filter(s => (s.kind || 'vibrate') === toy); return `<section><h3>${icon(ic)}For a ${name}<small>${l.length ? plural(l.length, 'script') : 'no script yet'}</small></h3>${l.map(card).join('')}
        ${EN.more === toy ? `<div class="en-newrow"><button class="s-btn" data-new="gen" data-toy="${toy}">Make one in gen</button><button class="s-btn" data-new="empty" data-toy="${toy}">Start empty</button></div>` : `<button class="en-newb" data-more="${toy}"${held ? ' disabled' : ''}>＋ New script</button>`}</section>`; };
    el.innerHTML = `<div class="en-in"><header><h2>Which script do you want to edit?</h2>${here ? '<button class="s-btn s-btn-ghost" data-back>← Back</button>' : ''}</header>${held ? '<p>The new script from gen waits for Export or Cancel. Until then only that one can be edited.</p>' : ''}<div class="en-two">${wantedKind() === 'stroke' ? col('stroke', 'stroker', KIND_ICON.stroke) + col('vibrate', 'vibrator', KIND_ICON.vibrate) : col('vibrate', 'vibrator', KIND_ICON.vibrate) + col('stroke', 'stroker', KIND_ICON.stroke)}</div></div>`;
    el.querySelectorAll('[data-pic]').forEach(enPic);
}
/** a card's picture is the whole script, drawn like the strip at the bottom of edit */
async function enPic(cv) {
    const c = cur, path = cv.dataset.pic; let P; try { P = vrSame(path, c.script?.path) && !ed.dirty ? c.script.points : await invoke('compare_points', { key: c.info.key, videoPath: c.info.video_path, realPath: c.realPath || null, path }); } catch (_) { return; }
    if (!cv.isConnected || !P?.length) return; const { g, W, H } = edCanvas(cv), end = Math.max(1000, (video().duration || 0) * 1000, P[P.length - 1][0]), n = Math.ceil(W), top = new Float32Array(n), low = new Float32Array(n).fill(101), sp = new Float32Array(n);
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], x0 = clamp(Math.floor(a[0] / end * n), 0, n - 1), x1 = clamp(Math.floor(b[0] / end * n), 0, n - 1), s = Math.abs(b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000; for (let x = x0; x <= x1; x++) { const k = x1 - x0 + 1, v0 = a[1] + (b[1] - a[1]) * (x - x0) / k, v1 = a[1] + (b[1] - a[1]) * (x - x0 + 1) / k; top[x] = Math.max(top[x], v0, v1); low[x] = Math.min(low[x], v0, v1); sp[x] = Math.max(sp[x], s); } }
    for (let x = 0; x < n; x++) if (low[x] <= 100) { g.fillStyle = edSpeedCol(sp[x]); const y = 2 + (H - 4) * (1 - top[x] / 100); g.fillRect(x, y, 1, Math.max(1.5, (H - 4) * (top[x] - low[x]) / 100)); }
}
/** this one is edited: it plays from now on, like a pick in the player's own list */
async function enUse(path) {
    const c = cur, s = EN.list.find(x => vrSame(x.path, path)); if (!c || !s || EN.busy) return; EN.busy = true;
    try {
        if (!(await enLeaveOk('the other script')) || cur !== c) return;
        if (!vrSame(s.path, c.script?.path)) {
            if (vrOld) await vrBack(); clearTimeout(autoT); if (c.dirty && c.autoPath) await autoSave(false, true); else await c.saving?.catch(() => {}); if (cur !== c) return;
            if (s.way !== 'fun' && s.kind && s.kind !== genKind()) { await setPickKind(s.kind); if (cur !== c) return; }
            await invoke('script_use', { key: c.info.key, videoPath: c.info.video_path, path: s.path }); if (cur !== c) return;
            if (typeof fx !== 'undefined' && fx.was) fx.was = null; if (typeof genFix !== 'undefined' && genFix) setGenFix(false);
            const hand = s.way === 'fun' || s.way === 'fix'; if (hand) { c.realPath = s.path; funPickKeep(c.info.key, s.path); }
            await chooseScript(hand ? '' : s.way, { force: true, quiet: true }); if (cur !== c) return;
        }
        EN.askKey = `${c.info.key}|${c.script?.path || ''}`; EN.me = s; enCards(false);
        if (ed.key !== c.info.key || ed.src === 'empty' || !vrSame(EN.path, c.script?.path)) await edLoad(edDefaultSrc()); else edRender();
        renderSwap(); renderScriptInfo(); gpFoot(); swSync(true);
    } catch (e) { toast(String(e?.message || e)); } finally { EN.busy = false; }
}
async function enNewOne(how, toy) {
    if (!(await enLeaveOk('a new script'))) return; EN.more = '';
    if (how === 'empty') { EN.kind = EN.newFor = toy; EN.me = null; enCards(false); await edLoad('empty'); return; }
    if (toy !== genKind()) await setPickKind(toy); show('fun'); setTimeout(() => { const b = $('#np-another'); if (b && !b.classList.contains('hidden') && !b.disabled) b.click(); }, 350);
    const c = cur; for (let i = 0; i < 20 && cur === c && gpStep !== 'pick'; i++) await new Promise(f => setTimeout(f, 100)); if (cur === c && gpStep === 'pick') { gpAsked = toy; gpRender(); }   // (1.167.0: the toy you pressed it for is marked on the cards)
}
function enCardsWire() {
    $('#en-src').onclick = async () => { const c = cur; if (!c) return; if (!(await enLeaveOk('the other scripts'))) return; EN.list = await vrGet(c.info); if (cur === c) enCards(true); };
    $('#en-cards').onclick = e => { const q = s => e.target.closest(s); let b; if (b = q('[data-open]')) enUse(b.dataset.open); else if (q('[data-back]')) enCards(false); else if (b = q('[data-more]')) { EN.more = b.dataset.more; enCardsDraw(); } else if (b = q('[data-new]')) enNewOne(b.dataset.new, b.dataset.toy); };
    setInterval(enLocks, 700);
}
/** the script's name on top of the sidebar; a click = the cards */
function enHead() {
    const el = $('#en-src'); if (!el || !cur) return; const s = EN.me, d = enDeep(), empty = ed.src === 'empty', nm = empty ? 'New script' : s ? enWhat(s) : 'Script', w = empty ? 'fun' : s?.way || 'fun';
    const file = ed.saveTo ? 'saves as your copy' : '', say = ed.dirty ? 'not saved' : ed.savedTo ? 'saved' : '';
    const h = `${ksMark(w, 22)}<span><b>${nm}</b><small>${ed.dirty ? say : [!empty && s ? enWhen(s) : '', say || file].filter(Boolean).join(' · ')}</small></span><span class="en-toy">${icon(KIND_ICON[d ? 'stroke' : 'vibrate'])}${d ? 'stroker' : 'vibrator'}</span><u>${EN.list.length > 1 ? 'Change' : 'Scripts'}</u>`;
    if (el._h !== h) { el._h = h; el.innerHTML = h; } el.style.setProperty('--k', vrCol(w)); el.classList.toggle('dirty', !!ed.dirty);
}

// ---------------------------------------------------------------- the locks
/** gen, the library and vibe while something isn't saved; edit while gen makes a script */
function enLocks() {
    const d = enOn() && enDirty(), others = ['locked-draft', 'locked-clip', 'locked-edit', 'locked-make'];
    const lock = (v, cls, on, why) => { const t = $(`.tab[data-view="${v}"]`), was = t?.classList.contains(cls); tbLock(v, cls, on, why); if (was && !on && others.some(o => t.classList.contains(o))) { t.classList.add('has-lock'); t.classList.remove('lk-off'); } };
    for (const v of ['fun', 'lib', 'play']) lock(v, 'locked-edit', d, 'Save your changes in edit first');
    lock('edit', 'locked-make', enOn() && !!auFlow, 'gen is making a script');
}
/** the one question. true = go on */
async function enLeaveOk(to) {
    if (!enDirty()) return true; if (EN.asking) return false; EN.asking = true; const n = ed.undo.length;
    let v; try { v = await askPop({ title: 'Save your changes first?', body: `<p>You changed this script in ${n === 1 ? 'one step' : `${n} steps`}. After that, ${to} opens.</p>`, btns: [['', 'Keep editing'], ['drop', 'Throw them away'], ['save', edCanSave() ? 'Save' : 'Save as…', 1]] }); } finally { EN.asking = false; }
    if (v === 'save') return !!(await edSave(!edCanSave())) && !ed.dirty;
    if (v !== 'drop') return false;
    clearTimeout(edPreviewT); ed.dirty = false; ed.undo = []; ed.redo = []; rcKeep(); await enReload(); enLocks(); return true;
}
/** every way out goes through `show`, so it asks here. true = it asks, don't go yet */
function enHolds(v) {
    if (!enOn()) return false;
    if (v === 'edit' && auFlow) { toast('edit opens when the new script is done'); return true; }
    if (!EN_PLACE[v] || !enDirty()) return false;
    enLeaveOk(EN_PLACE[v]).then(ok => { if (ok) show(v); }); return true;
}
/** gen's Edit →: straight into the script that plays there */
function enDirect() { EN.direct = true; show('edit'); }
