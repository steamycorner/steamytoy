'use strict';
/* 03 steamylib – the queue that makes steamyscripts for many videos (Make steamyscripts) */
// ------------------------------------------------------------------ steamylib's queue (1.3.25)
// (user: "Can we have a similiar thing like the left sidebar in steamy4k but for steamylib? So i can just drag clips in and
// let them generate while i sleep") – replaces the old "Make steamyscripts" box. A column on steamylib's right: drag tiles
// (or files from Explorer) in, start. Every video gets a steamybeatscript for vibrators (1.109.0; before: Beat or Pro, for both kinds of toys). One video after the other in
// the background – the same making as steamygen's, no video has to be open, the PC stays awake,
// optionally Windows shuts down at the end. Versions a video has already are skipped.
const batchTargets = () => libFiltered().filter(r => !r.script_path);
let lqQ = (() => { try { return JSON.parse(localStorage.getItem('st-lq') || '[]'); } catch (_) { return []; } })();
lqQ.forEach(q => { if (q.state === 'running') q.state = 'waiting'; q.pct = 0; q.step = ''; });
let lqRun = false, lqStopping = false, lqCur = null, lqTickT = 0;
const lqSave = () => { try { localStorage.setItem('st-lq', JSON.stringify(lqQ.map(q => ({ ...q, pct: 0, step: '', wait: '' })))); } catch (_) {} };
const lqOpen = () => $('#v-lib')?.classList.contains('lq-open');
const lqOver = () => $('#v-lib')?.classList.contains('lq-over');   // (1.122.0) over the tiles while a clip is dragged
/** seconds of making per second of video (measured here) – the time guess learns */
const lqRate = () => { try { return +JSON.parse(localStorage.getItem('st-lq-rate') || '{}').classic || .03; } catch (_) { return .03; } };
// a version's name, the same everywhere: "vibrate", "stroke+pro", "vibrate+joi" … The queue only makes the first one
const MK_BEAT = 'vibrate';
const mkWay = s => s.split('+')[1] || 'classic', mkKind = s => s.split('+')[0], mkSlot = (k, w) => k + (w === 'classic' ? '' : '+' + w);
/** what's still to make for this video: [version, the old script it updates] */
// (1.122.0, TODO 154, the user: "I have selected two clips, but i cant select what type of script i want? / And what happens if i want to
// generate more than one hero script?"; picked way 1, one choice on top, "but when you drag a clip in, three fields should appear (more later,
// when body comes back)"): q.way = classic | fix | hero. Fix is made right here; a Hero waits for its dot, which is placed in gen
let lqWay = (() => { try { return localStorage.getItem('st-lq-way') || 'classic'; } catch (_) { return 'classic'; } })();
const LQ_WAYS = ['classic', 'fix', 'hero'];
// (1.167.0, the user: "where can i select which script do i want to create, vib or stroke?" · "it's also not available in the sidebar when you
// start draging") the toy each one is for: q.toy = 'stroke' (none = vibrator); what you chose last, else the toy you use
let lqToyPick = (() => { try { return localStorage.getItem('st-lq-toy') || ''; } catch (_) { return ''; } })();
const lqToyNow = () => lqToyPick || wantedKind(), lqToy = q => q.toy === 'stroke' && q.way !== 'fix' ? 'stroke' : 'vibrate';   // (a Fix is always for a vibrator)
const lqToyKeep = t => { lqToyPick = t; try { localStorage.setItem('st-lq-toy', t); } catch (_) {} };
const LQ_TOY = { vibrate: toyPic('vibrate') + 'vibrator', stroke: toyPic('stroke') + 'stroker' }, lqFor = t => t === 'stroke' ? 'stroker' : 'vibrator', LQ_TOYS = { ...LQ_TOY, both: toyPic('both') + 'both' };   // (1.169.0, TODO 209: one of each)
const lqRow = q => lib.find(r => r.key === q.key || r.video_path === q.path);
/** Fix needs a funscript made by a person for strokers */
const lqCanFix = q => { const r = lqRow(q); return !!r && !!r.script_path && !r.auto && !isFixed(r) && funForStroker(r); };   // (1.201.0: only stroker → vibrator)
const lqW = q => q.way || 'classic';
const lqJobs = q => lqW(q) === 'hero' ? [] : lqW(q) === 'fix' ? (q.made?.includes('fix') ? [] : [['fix']]) : q.redo ? q.redo.filter(x => (x.slot === MK_BEAT || x.slot === 'stroke') && !q.made?.includes(x.slot)).map(x => [x.slot, x])
    : q.made?.includes(lqToy(q)) || !q.tile && (q.slots || []).includes(lqToy(q)) ? [] : [[lqToy(q)]];
/** "vibrator + stroker": which scripts an update is about */
const lqFors = l => ['vibrate', 'stroke'].filter(k => l?.includes(k)).map(lqFor).join(' + ');
const lqSecs = q => lqJobs(q).reduce((a, [s, x]) => a + (s === 'fix' ? 3 : x ? 4 : (q.dur || 0) * lqRate()), 0);
/** 1.24.0 – older scripts of these videos again, with the newest version and the settings they have (only: one slot) */
async function lqUpdate(rows, only = '') {
    const list = svOldOf([...new Set(rows)]).filter(x => !only || x.slot === only); if (!list.length) { toast('These scripts are the newest already'); return; }
    let n = 0;
    for (const r of new Set(list.map(x => x.row))) if (await lqAdd(r, true, list.filter(x => x.row === r).map(({ row, ...x }) => x))) n++;
    if (!n) { toast('They are in the queue already'); return; }
    toast(`${plural(list.length, 'script')} ${list.length === 1 ? 'is' : 'are'} being updated, ${svTime(list)}`, 5000);
    if (!only) lqToggle(true);
    if (cur) renderOlder(cur.auto);
    lqStart();
}
let lqAdding = 0;
/** the finished ones, as what plays next (user: "This should also be a watch queue, so i can just have finished videos in a Q") */
const lqDone = () => lqQ.filter(q => q.state === 'done').map(q => lqRow(q)?.id ?? q.path);   // (F87: the row the clip has now)
let lqJoin = false;   // what gets done meanwhile joins the end by itself
async function lqWatch() { const all = lqDone(); if (!all.length) return; lqJoin = true; show('play'); plPlayMany(all); }   // (1.129.0: into Watch later, and vibe plays it)
const lqWaiting = () => lqQ.filter(q => q.state === 'waiting');
/** steamygen shows it too (user: "if the user switches to gen. it also shows the progress and so on") */
let lqFresh = '';
const lqMine = () => { const k = cur?.info?.key; return k ? lqQ.find(q => q.key === k && (q.state === 'running' || q.state === 'waiting'))?.state || '' : ''; };
function lqGen() {
    const el = $('#gq'); if (!el) return;
    const run = lqQ.find(q => q.state === 'running');
    el.classList.toggle('hidden', !lqRun);
    let t = '', s = '', pc = 0;
    if (lqRun) {
        const all = lqQ.filter(q => q.state !== 'skip' && q.state !== 'error'), done = all.filter(q => q.state === 'done').length; pc = run?.pct || 0;
        const mine = lqMine();
        t = mine === 'running' ? `Making this video’s script · ${Math.round(pc)} %` : `Making your scripts · ${Math.round(pc)} %`;
        s = `${Math.min(done + 1, all.length)} of ${all.length}${mine === 'waiting' ? ' · this video comes later' : ''}${run?.wait ? ' · ' + run.wait : run?.step ? ' · ' + run.step.replace(/ \d+ %$/, '') : ''}`;
    }
    // the open video is in the queue: no Make button for it, and its script plays as soon as it's made
    $('#v-fun').classList.toggle('lq-mine', !!lqMine() && lqRun);
    if (lqFresh && lqFresh !== cur?.info?.key) lqFresh = '';
    if (lqFresh && $('#v-fun').classList.contains('on')) { lqFresh = ''; if (!cur.script && !cur.auto && !auFlow) openVideo(cur.info.id != null ? { id: cur.info.id } : { path: cur.info.video_path }); }
    $('#gq-t').textContent = t; $('#gq-s').textContent = s; $('#gq-p').style.width = pc + '%';
}
function lqToggle(on = !lqOpen()) {
    $('#v-lib').classList.toggle('lq-open', on);
    $('#lib-batch').classList.toggle('on', on);
    if (on) lqRender();
}
/** a video into the queue: a steamylib row or a path (Explorer) – its versions are asked for */
/** only: asked for from steamyedit (1.28.2), it opens there when it's done
 *  more (1.81.0): { tile, had } made from its tile – a new one beside what it has, and `had` keeps playing */
async function lqAdd(src, quiet = false, redo = null, only = null, more = null) {
    const path = src.video_path || src;
    if (!path || !isVideo(path)) return false;
    if (lqQ.some(q => q.path === path && (q.state === 'waiting' || q.state === 'running') && (only ? only.some(s => q.only?.includes(s)) : !q.only && !!q.redo === !!redo && (redo || lqW(q) === (more?.way || 'classic') && lqToy(q) === (more?.toy || 'vibrate'))))) return false;
    const q = { path, key: src.key || '', id: src.id ?? null, name: src.name || path.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), dur: src.duration || 0, slots: [], state: 'waiting', made: [], why: '', ...(redo ? { redo } : {}), ...(only ? { only } : {}), ...(more || {}) };
    lqQ.push(q); lqAdding++; lqRender();
    try {
        const r = await invoke('queue_resolve', { path });
        Object.assign(q, { key: r.info.key, id: r.info.id ?? q.id, name: r.info.name || q.name, slots: r.slots || [] });
        if (!q.dur) q.dur = await lqDur(path);
    } catch (e) { q.state = 'error'; q.why = String(e?.message || e); } finally { lqAdding--; }
    lqSave(); lqRender();
    if (!quiet) toast(`In the queue: ${czName(q.name)}`);
    return true;
}
function lqDur(path) {
    return new Promise(res => {
        const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
        const done = d => { v.removeAttribute('src'); v.load(); res(d || 0); };
        v.onloadedmetadata = () => done(isFinite(v.duration) ? v.duration : 0); v.onerror = () => done(0); setTimeout(() => done(0), 8000);
        v.src = fileSrc(path);
    });
}
async function lqAddMany(list, way = null, toy = '') {
    const w = way || lqWay, t = toy || lqToyNow(); let n = 0, nofix = 0;
    for (const x of list) {
        const at = { key: x.key || '', path: x.video_path || x }, both = t === 'both', no = w === 'fix' && !lqCanFix(at), ww = no ? 'classic' : w; if (no) nofix++;
        let some = false;
        for (const y of ww === 'fix' ? ['vibrate'] : both ? ['vibrate', 'stroke'] : [t]) some = await lqAdd(x, true, null, null, { ...(ww === 'classic' ? {} : { way: ww }), ...(y === 'stroke' ? { toy: y } : {}) }) || some;
        if (some) n++;
    }
    if (toy && w !== 'fix') lqToyKeep(toy);
    if (way) { lqWay = way; try { localStorage.setItem('st-lq-way', way); } catch (_) {} } if (way || toy) lqRender();
    toast(n ? `${n} video${n === 1 ? '' : 's'} in the queue${nofix ? ` · ${nofix} without a stroker’s funscript get${nofix === 1 ? 's' : ''} a Beat instead of a Fix` : ''}` : 'Those are in the queue already', nofix ? 6000 : 3000);
}
/** this video gets this kind. A Fix is for a vibrator, one is enough: the same video's other one (it was there for both toys) goes out */
function lqTo(q, w) {
    if (lqW(q) === 'fix' && w !== 'fix') q.toy = lqToyNow() === 'stroke' ? 'stroke' : undefined;
    q.way = w === 'classic' ? undefined : w; if (w !== 'fix') return;
    q.toy = undefined; lqQ = lqQ.filter(x => x === q || x.state !== 'waiting' || x.redo || x.only || x.path !== q.path || lqW(x) !== 'fix');
}
/** the one choice on top: every waiting video gets this kind (Fix only where it can) */
function lqSetAll(w) {
    lqWay = w; try { localStorage.setItem('st-lq-way', w); } catch (_) {}
    for (const q of lqQ) if (q.state === 'waiting' && !q.redo && !q.only && lqQ.includes(q) && (w !== 'fix' || lqCanFix(q))) lqTo(q, w);
    lqSave(); lqRender();
}
/** … and this toy */
const lqTwin = q => lqQ.find(x => x !== q && x.state === 'waiting' && !x.redo && !x.only && x.path === q.path && lqW(x) === lqW(q) && lqToy(x) !== lqToy(q));
async function lqSetToy(t) {
    lqToyKeep(t);
    if (t === 'both') {
        for (const q of lqQ.filter(x => x.state === 'waiting' && !x.redo && !x.only)) {
            const o = lqToy(q) === 'stroke' ? 'vibrate' : 'stroke'; if (lqTwin(q) || q.way === 'fix') continue;
            await lqAdd(lqRow(q) || q.path, true, null, null, { ...(q.way ? { way: q.way } : {}), ...(o === 'stroke' ? { toy: o } : {}) });
        }
        lqSave(); lqRender(); return;
    }
    // (from both back to one: the other one of each pair goes out again)
    for (const q of [...lqQ]) if (q.state === 'waiting' && !q.redo && !q.only && lqToy(q) !== t && lqTwin(q)) lqQ = lqQ.filter(x => x !== q);
    for (const q of lqQ) if (q.state === 'waiting' && !q.redo && !q.only && q.way !== 'fix') q.toy = t === 'stroke' ? t : undefined;
    lqSave(); lqRender();
}
function lqRender(force = false) {
    playLock();   // (the queue may be on the open video)
    if (typeof mkAlso === 'function') mkAlso();   // (1.171.0: the other toy's script, one line in gen's sidebar)
    const badge = $('#lib-batch-n'), waiting = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').length;
    if (badge) { badge.textContent = waiting || ''; badge.classList.toggle('hidden', !waiting); }
    lqTab(); lqGen();
    { const q = lqQ.find(x => x.tile && x.state === 'running'), s = q ? q.key + Math.round(q.pct || 0) : ''; if (q && s !== lqRender.tile) libKindRedraw([q.key]); lqRender.tile = s; }   // (1.81.0: its tile)
    if (typeof edMkRender === 'function' && $('#v-edit')?.classList.contains('on')) edMkRender();   // (steamyedit's boxes show the queue's progress)
    const list = $('#lq-list'); if (!list || !(lqOpen() || lqOver() || force)) return;
    $('#lq-n').textContent = lqQ.length ? `${lqQ.length} video${lqQ.length > 1 ? 's' : ''}` : '';
    const wait = lqQ.filter(q => q.state === 'waiting' && !q.redo && !q.only), all = wait.length && wait.every(q => lqW(q) === lqW(wait[0])) ? lqW(wait[0]) : wait.length ? '' : lqWay;
    const toy = all === 'fix' ? 'vibrate' : wait.length ? wait.every(q => lqToy(q) === lqToy(wait[0])) ? lqToy(wait[0]) : wait.every(q => lqTwin(q) || lqW(q) === 'fix') ? 'both' : '' : lqToyNow();
    $('#lq-mk').innerHTML = `<span>Make</span><div class="seg">${LQ_WAYS.map(w => `<button data-all="${w}" class="${all === w ? 'on' : ''}" style="--k:${vrCol(w)}">${nvSvg(w)}${VR_W[w]}</button>`).join('')}</div><span>for a</span><div class="seg lq-toys">${Object.entries(LQ_TOYS).filter(([k]) => all !== 'fix' || k === 'vibrate').map(([k, n]) => `<button data-toy="${k}" class="${toy === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const heroes = lqQ.filter(q => q.state === 'waiting' && lqW(q) === 'hero').length;
    $('#lq-hint').innerHTML = (all === 'classic' ? `Every video gets a <b>steamybeatscript</b>${toy === 'both' ? ' for vibrators and one for strokers' : toy ? ` for ${lqFor(toy)}s, in the style <b>${esc(defaultStyleFor(toy)?.name || 'Balanced')}</b>` : ''}. Videos that have one already are skipped.`
        : all === 'fix' ? 'Every video with a stroker’s funscript gets a <b>steamyfixscript</b> for a vibrator.'
        : all === 'hero' ? 'Every video gets a <b>steamyheroscript</b>. You show Hero the beat bar of each video, in gen.'
        : 'Mixed: each video gets what its mark says.') + ' Click a video’s mark to give it another kind' + (all === 'fix' ? '.' : ', or its toy to change that.')
        + (heroes ? `<span class="lq-need">${nvSvg('hero')}<span><b>${heroes} Hero video${heroes > 1 ? 's' : ''} need${heroes > 1 ? '' : 's'} you.</b> Use the button on the row: the video opens in gen and you show Hero the beat bar.</span></span>` : '');
    const cens = S.censor?.on && S.censor?.names !== false;
    const shown = [...lqQ];   // (bug hunt F87) the rows as drawn: a click that lands just after the list changed still means its own row
    list.innerHTML = lqQ.map((q, i) => {
        const jobs = lqJobs(q), nm = cens ? `video ${i + 1}` : q.name, w = q.redo || q.only ? 'classic' : lqW(q);
        const mk = `<button class="lq-k${q.state === 'waiting' && !q.redo && !q.only ? '' : ' off'}" data-k="${i}" style="--k:${vrCol(w)}">${ksMark(w)}</button>`;
        const stx = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="op" data-op="${i}">▶ Open</button></span>`
            : q.state === 'running' ? `<span class="st run">${q.wait ? 'waiting' : Math.round(q.pct || 0) + ' %'}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>`
            : `<span class="st">waiting${lqSecs(q) > 20 ? `<br>~${k4Dur(lqSecs(q))}` : ''}</span>`;
        const meta = q.state === 'running' ? `<b>${esc(q.wait || q.step || '…')}</b>`
            : q.state === 'done' ? `<span class="ok">${q.redo ? 'updated · ' + lqFors(q.made) : 'made'}</span>${q.why ? ` · <span class="w">${esc(q.why)}</span>` : ''}`
            : q.state === 'skip' || q.state === 'error' ? `<span class="w">${esc(q.why || '')}</span>`
            : w === 'hero' ? `${q.dur ? fmt(q.dur) + ' · ' : ''}<button class="op lq-dot" data-hd="${i}">Show Hero the bar in gen →</button>`
            : `${q.dur ? fmt(q.dur) + ' · ' : ''}${jobs.length ? jobs[0][1] ? `updates Beat ${Math.min(...jobs.map(x => x[1].n))} → ${svNew('classic')} · ${lqFors(jobs.map(x => x[0]))}` : w === 'fix' ? 'makes a Fix' : 'makes a Beat' : '<span class="w">has a Beat already</span>'}`;
        const ty = q.state === 'waiting' && !q.redo && !q.only ? w === 'fix' ? ` · ${LQ_TOY.vibrate}` : ` · <button class="op lq-ty" data-ty="${i}">${LQ_TOY[lqToy(q)]}</button>` : '';
        const x = q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : '';
        return `<div class="k4-r${q.wait ? ' wait-x' : ''}" data-i="${i}">${mk}<span class="nm">${esc(nm)}</span>${stx.replace(/<\/span>$/, x + '</span>')}<span class="mt">${meta}${ty}</span>${q.state === 'running' ? `<span class="bar"><i style="width:${Math.round(q.pct || 0)}%"></i></span>` : ''}</div>`;
    }).join('');
    $$('#lq-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); const q = shown[+b.dataset.x]; lqQ = lqQ.filter(x => x !== q || x.state === 'running'); lqSave(); lqRender(); });
    $$('#lq-list [data-k]').forEach(b => b.onclick = e => {
        e.stopPropagation(); const q = shown[+b.dataset.k]; if (!q || q.state !== 'waiting' || b.classList.contains('off')) return;
        const o = LQ_WAYS.filter(x => x !== 'fix' || lqCanFix(q)), n = o[(o.indexOf(lqW(q)) + 1) % o.length]; lqTo(q, n); lqSave(); lqRender();
    });
    $$('#lq-list [data-ty]').forEach(b => b.onclick = e => { e.stopPropagation(); const q = shown[+b.dataset.ty]; if (!q || q.state !== 'waiting') return; q.toy = lqToy(q) === 'stroke' ? undefined : 'stroke'; lqSave(); lqRender(); });
    $$('#lq-list [data-hd]').forEach(b => b.onclick = async e => {   // a Hero: its dot is placed in gen, and it's made there
        e.stopPropagation(); const q = shown[+b.dataset.hd], r = q && lqRow(q); if (!r) { toast('That video isn’t in the library any more.'); return; }
        lqQ = lqQ.filter(x => x !== q); lqSave(); lqRender(); nvBeatInGen(r, 'hero', lqToy(q));
    });
    $$('#lq-list [data-op]').forEach(b => b.onclick = e => { e.stopPropagation(); const q = shown[+b.dataset.op], r = q && lqRow(q); if (!q) return; openVideo(r ? { id: r.id } : { path: q.path }); });
    const n = batchTargets().filter(r => !lqQ.some(q => q.path === r.video_path && q.state === 'waiting')).length;
    $('#lq-view').textContent = n ? `+ This view's ${n} video${n === 1 ? '' : 's'} without a script` : '';
    const left = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + lqSecs(q) * (q.state === 'running' ? 1 - (q.pct || 0) / 100 : 1), 0);
    $('#lq-tot').innerHTML = left > 20 ? `All together <b>~${k4Dur(left)}</b>` : waiting ? `${waiting} waiting` : lqQ.length ? 'Nothing waiting' : '';
    $('#lq-clear').disabled = !lqQ.some(q => q.state === 'done' || q.state === 'skip' || q.state === 'error');
    const make = lqWaiting().reduce((a, q) => a + lqJobs(q).length, 0), seen = lqDone();
    $('#lq-watch-r').classList.toggle('hidden', !seen.length); $('#lq-watch').textContent = seen.length === 1 ? '▶ Play the finished one' : `▶ Play the ${seen.length} finished ones`;
    $('#lq-go').disabled = lqRun || !make;
    $('#lq-go').textContent = lqRun ? (lqStopping ? 'Stopping…' : '● Running…') : make ? `▶ Make ${plural(make, 'script')}` : waiting ? 'Nothing to make' : '▶ Make scripts';
    $('#lq-stop').disabled = !lqRun;
    $('.lq-awake')?.classList.toggle('on', lqRun);
}
function lqTab() {
    const el = $('#tab-lib-prog'); if (!el) return;
    const all = lqQ.filter(q => q.state !== 'skip' && q.state !== 'error'), done = all.filter(q => q.state === 'done').length;
    el.classList.toggle('hidden', !lqRun); el.textContent = lqRun ? `${done}/${all.length}` : '';
    const tab = $('.tab[data-view="lib"]'), run = all.find(q => q.state === 'running');
    if (tab) { tab.classList.toggle('making', lqRun); tab.style.setProperty('--p', all.length ? (done + (run?.pct || 0) / 100) / all.length : 0); }
}
const lqSleep = ms => new Promise(r => setTimeout(r, ms));
/** tile (1.81.0): only what was started on a tile – the videos that wait in the queue stay there until you press Make */
let lqTileOnly = false;
async function lqStart(tile = false) {
    tile = tile === true;
    if (lqRun) { if (!tile) lqTileOnly = false; return; }
    // (1.188.0) is the PC busy? Not for the other toy's script: that start was asked already. Not now = they wait in the queue
    if (lqQ.some(x => x.state === 'waiting' && lqW(x) === 'classic' && !x.also && (x.tile || !tile))) { if (!(await busyOk()) || lqRun) return; }
    // (1.168.0) a Beat needs its files here too: before, the queue quietly made it without them
    if (!lqStart.has && lqQ.some(x => x.state === 'waiting' && lqW(x) === 'classic' && (x.tile || !tile))) return aiNeed('classic', () => { lqStart.has = true; return lqStart(tile); });
    lqRun = true; lqStopping = false; lqTileOnly = tile; lqSave(); lqRender();
    invoke('keep_awake', { on: true }).catch(() => {});
    lqTickT = setInterval(lqRender, 1000);
    try {
        while (!lqStopping) {
            const q = lqQ.find(x => x.state === 'waiting' && x.tile) || (lqTileOnly ? null : lqQ.find(x => x.state === 'waiting' && lqW(x) !== 'hero')); if (!q) break;   // (a Hero waits for its dot)
            q.state = 'running'; q.pct = 0; q.made = q.made || []; q.why = ''; lqRender();   // (1.173.0, new bug 10: its ✕ goes right away)
            // steamygen is making a script by hand, or steamytoy is minimised (its picture pass doesn't run then): wait
            while ((auFlow || document.hidden) && !lqStopping) { q.wait = auFlow ? 'waits – gen is making a script' : 'waits – steamytoy is minimised, bring it back'; lqRender(); await lqSleep(1000); }
            q.wait = '';
            if (lqStopping) { q.state = 'waiting'; break; }
            const t0 = Date.now();
            let r;
            // (1.212.1, the user: "it only updated the stroker script?") an update makes every script on its list, not just the first one
            try { for (const job of q.redo ? lqJobs(q) : [null]) { r = await lqItem(q, job); if (lqStopping) break; } } catch (e) { q.state = 'error'; q.why = String(e?.message || e) === 'no-audio' ? 'No sound steamytoy can read' : String(e?.message || e); }
            if (r === 'again' || (lqStopping && q.state === 'running' && (!q.made.length || q.redo && lqJobs(q).length))) { q.state = 'waiting'; q.pct = 0; }   // (F88: one that was saved before Stop is done, not waiting)
            else if (q.state === 'running') {
                q.state = q.made.length ? 'done' : 'skip';
                if (q.made.length && q.dur > 20 && !q.redo) {   // the time guess learns
                    try { localStorage.setItem('st-lq-rate', JSON.stringify({ classic: lqRate() * .6 + (Date.now() - t0) / 1000 / q.dur * .4 })); } catch (_) {}
                }
            }
            if (q.made.length && q.key === cur?.info?.key) {
                if (!q.redo) lqFresh = q.key;
                else if (!auFlow && q.redo.some(x => x.path === cur.autoPath)) await openVideo({ id: cur.info.id, stay: true });   // (the old file is gone)
            }
            if (q.only && typeof edMadeIt === 'function') edMadeIt(q);   // (steamyedit waits for it)
            if (lqJoin && q.state === 'done') { queueAdd([lqRow(q)?.id ?? q.path]); }
            lqCur = null; lqSave(); lqRender();
            if (q.tile && q.state !== 'waiting') {   // (1.81.0: its tile says it, the queue's list stays yours)
                lqQ = lqQ.filter(x => x !== q); if (q.gone) { } else if (!q.made.length) toast(`${czName(q.name)}: ${q.why || 'nothing was made'}`, 6000); else if (q.also) gpAlsoSay(lqToy(q));
                lqSave(); await exLoad(); for (const d of exAll.filter(d => d.key === q.key && !q.knew?.includes(d.path))) {
                    // (1.198.1, TODO 294: made for both toys = they belong together; thrown away while this one was being written = it goes too)
                    if (q.also && (d.kind !== lqToy(q) || d.way !== lqW(q))) continue;
                    if (q.gone) { await invoke('draft_cancel', { paths: [d.path] }).catch(() => {}); continue; }
                    vrTile.add(d.path); if (q.also) gpPair(q.had, d.path, q.key, d.way);
                } if (q.gone) await exLoad();
                lqRender(); libKindRedraw([q.key]);
            }
            if (q.made.length) { clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, 1500); }
        }
    } finally {
        clearInterval(lqTickT);
        invoke('keep_awake', { on: false }).catch(() => {});
        const all = !lqTileOnly && !lqStopping && !lqQ.some(q => q.state === 'waiting' && lqW(q) !== 'hero');
        const made = lqQ.reduce((a, q) => a + (q.state === 'done' ? q.made.length : 0), 0);
        lqRun = false; lqStopping = false; lqJoin = false; lqCur = null; lqSave(); lqRender();
        loadLibrary();
        if (all) toast(`The steamyscript queue is done – ${made} made`, 8000);
        if (all && made && $('#lq-shut').classList.contains('s-on')) {
            invoke('upscale_shutdown', { cancel: false, what: 'library' }).catch(fail);
            toast('The queue is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
        }
    }
}
function lqStop() {
    if (!lqRun) return;
    lqStopping = true;
    if (lqCur) lqCur.makeCancel = true;
    lqRender();
}
/** one video – the same steps as steamygen's "Make a steamyscript" */
async function lqItem(q, only = null) {
    // (1.19.0: what it has by now – a version made and tuned while the video waited was made again)
    await invoke('queue_resolve', { path: q.path }).then(r => { q.slots = r.slots || q.slots; }).catch(() => {});
    const job = only || lqJobs(q)[0];
    if (!job) { q.why = q.redo ? '' : 'Has a Beat already'; return; }
    if (job[0] === 'fix') return lqFix(q);
    const [slot, redo] = job, toy = redo ? (slot === 'stroke' ? 'stroke' : 'vibrate') : lqToy(q), info = { id: q.id, key: q.key, name: q.name, video_path: q.path, duration: q.dur || 0 };
    const say = (t, pct) => { q.step = t; if (pct != null) q.pct = pct; lqRender(); };
    await invoke('allow_file', { path: q.path }).catch(() => {});
    if (lqStopping) return;
    const c = { bg: true, info, makeCancel: false };
    lqCur = c;
    c.auto = autoDefaults(toy);
    if (redo) {   // (1.24.0) an update: its own settings, only what was heard and seen is read again
        let old; try { old = await invoke('script_params', { path: redo.path }); }
        catch (e) { const m = String(e?.message || e); q.why = m === 'gone' ? 'The old script isn’t there any more' : m === 'handmade' ? 'Written by hand, it stays' : m; return; }
        if (!old.ext_beats?.length) delete old.beat_ai;   // (no beats in it: nobody switched them off)
        c.auto = { ...c.auto, ...old, toy };   // (1.198.2: a stroker's too)
    }
    say('reading the sound…', 0);
    const kept = await loadKeptSound(c);
    let env = null;
    if (!kept) {
        const un = await listen('sound-progress', p => { q.pct = p * 40; q.step = `reading the sound… ${Math.round(p * 100)} %`; });
        try { env = await invoke('read_sound', { path: q.path }); }
        catch (e) { if (/^unsupported/.test(String(e?.message || e))) env = await decodeInWindow(q.path, () => {}); else throw e; }
        finally { un?.(); }
        c.bandDb = env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); });
    }
    if (c.makeCancel) return;
    if (c.auto.beat_ai) { say('listening for the beat…', 40); c.auto.beat_ai = await clBeats(c); if (c.makeCancel) return; }
    if (eyFor(c) && c.auto.eyes !== false) { await clEyes(c, p => say(`watching the video… ${Math.round(p * 100)} %`, 45 + p * 45)); if (c.makeCancel) return;
        if (!c.auto.look && (q.dur || 0) <= 3600) q.why = 'without the AI, it couldn’t watch the video'; }   // (1.173.0: said on its row; before, nobody knew)
    await scanCuts(c, p => say(`looking for the cuts… ${Math.round(p * 100)} %`, 45 + p * 45)); if (c.makeCancel) return;
    say('building the script…', 92);
    // (1.17.0) another video opened in steamygen meanwhile: its sound is the loaded one, so this one's comes back first ("need-audio")
    const tune = async () => { for (let n = 0; ; n++) try { return await invoke('autogen_tune', { key: q.key, params: c.auto, quiet: true }); } catch (e) { if (String(e?.message || e) !== 'need-audio' || n > 2 || !(await loadKeptSound(c))) throw e; } };
    const r = kept ? await tune() : await invoke('autogen_build', { key: q.key, env, params: c.auto, videoPath: q.path, quiet: true });
    if (r.silent) { q.why = 'The sound is silent'; return; }
    if (!r.actions) { q.why = 'No clear beats'; return; }
    if (c.makeCancel || lqStopping) return;   // (bug hunt F88: Stop while it was built: it isn't saved any more)
    // what steamygen's applyAuto does with the settings: a recipe picked by itself goes into them
    if (r.map?.recipe && c.auto.auto_recipe === 'auto') { const [id] = r.map.recipe; Object.assign(c.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: c.auto.cut_accent ?? .6 }); }
    else if (c.auto.auto_recipe === 'auto') { c.auto.auto_recipe = ''; c.auto.cut_accent ??= .6; }
    styleSettle(c);   // (1.161.0: a queue's Beat knows its style too)
    say('saving…');
    const made = await invoke('autogen_save', { key: q.key, videoPath: q.path, name: q.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: null, videoLen: q.dur || null, label: defaultStyleFor(toy)?.name || null, update: redo?.path || null });
    if (!redo) await lookOfStyle(q, made?.path, toy);   // (1.169.0: a queue's Beat has its style's helper)
    if (q.tile && q.had) await invoke('script_use', { key: q.key, videoPath: q.path, path: q.had }).catch(() => {});   // (1.81.0: the finished one keeps playing)
    q.made.push(slot); q.slots = [...new Set([...(q.slots || []), slot])]; q.pct = 100;
}
/** (1.122.0) a Fix in the queue: the same steps as Fix from a tile, your own start for Fix */
async function lqFix(q) {
    const to = 'vibrate', say = (t, pct) => { q.step = t; q.pct = pct; lqRender(); };
    say('reading the funscript…', 20);
    const o = await invoke('fix_open', { key: q.key, videoPath: q.path, playing: null, from: null, to });
    if (!o || o.vib) { q.why = o ? 'its funscript is for vibrators already' : 'Fix needs a handmade funscript'; return; }
    const from = 'stroke';
    if (lqStopping) return;   // (bug hunt F88: a Fix couldn't be stopped at all)
    const st = defaultStyleFor('', 'fix'), own = st && !st.built ? st : null, mine = fxMineAll()[`${from}>${to}`] || (own?.fix && !own.no_feel ? (({ set, thrust, ...feel }) => ({ set, thrust, feel }))(own.fix) : null), set = { ...mine?.set }, thrust = mine?.thrust ?? .5, feel = { ...mine?.feel };   // (1.204.0: or your ★ style)
    say('turning it into vibration…', 50);
    const out = await invoke('fix_run', { points: o.points, set, thrust, feel, endMs: (q.dur || 0) * 1000 });
    if (lqStopping) return;   // (F88)
    say('saving…', 80);
    const card = { from: o.path, kind: from, to, set, thrust, feel, ...(own ? { style: 'own:' + styleId(own) } : {}), ver: version, made: Math.round(Date.now() / 1000), held: true };
    const [path] = await invoke('fix_save', { key: q.key, videoPath: q.path, to, card, points: out.points, copy: true }); await lookOfStyle(q, path, to, 'fix');   // (1.169.0: the one it had stays beside it, before it was written over)
    q.made.push('fix'); q.pct = 100;
    await exLoad(); for (const d of exAll) if (d.key === q.key && d.way === 'fix' && d.path !== vrDoor) vrTile.add(d.path);   // (the clip still opens with its funscript: this one waits and locks nothing until you play it)
}
function bindLq() {
    $('#lq-mk').addEventListener('click', e => { const b = e.target.closest('[data-all]'); if (b) lqSetAll(b.dataset.all); const t = e.target.closest('[data-toy]'); if (t) lqSetToy(t.dataset.toy); });
    $('#lq-zones').innerHTML = LQ_WAYS.map(w => `<div class="lq-zr" style="--k:${vrCol(w)}">${ksMark(w, 20)}<b>${VR_W[w]}</b><small>${w === 'fix' ? 'a stroker’s script, as vibration' : w === 'hero' ? 'it asks you first' : 'from the music'}</small>
            ${Object.entries(LQ_TOYS).filter(([t]) => w !== 'fix' || t === 'vibrate').map(([t, n]) => `<div class="lq-zone" data-w="${w}" data-t="${t}">${n}</div>`).join('')}</div>`).join('');
    $('#lib-batch').onclick = () => lqToggle();
    $('#lq-x').onclick = () => lqToggle(false);
    $('#lq-watch').onclick = lqWatch;
    $('#lq-view').onclick = () => lqAddMany(batchTargets());
    $('#lq-clear').onclick = () => { lqQ = lqQ.filter(q => q.state === 'waiting' || q.state === 'running'); lqSave(); lqRender(); };
    $('#lq-go').onclick = lqStart;
    $('#lq-stop').onclick = lqStop;
    $('#lq-shut').onclick = e => { e.preventDefault(); const on = !e.currentTarget.classList.contains('s-on'); e.currentTarget.classList.toggle('s-on', on); if (!on) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    lqRender();
}
