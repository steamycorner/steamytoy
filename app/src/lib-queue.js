'use strict';
/* 03 steamylib – the queue that makes steamyscripts for many videos (Make steamyscripts) */
// ------------------------------------------------------------------ steamylib's queue (1.3.25)
// (user: "Can we have a similiar thing like the left sidebar in steamy4k but for steamylib? So i can just drag clips in and
// let them generate while i sleep") – replaces the old "Make steamyscripts" box. A column on steamylib's right: drag tiles
// (or files from Explorer) in, pick what to make (vibrator / stroker, Classic / Pro), start. One video after the other in
// the background – the same making as steamygen's (scanCuts runs with c.bg: no video has to be open), the PC stays awake,
// optionally Windows shuts down at the end. Versions a video has already are skipped.
const batchTargets = () => libFiltered().filter(r => !r.script_path);
let lqQ = (() => { try { return JSON.parse(localStorage.getItem('st-lq') || '[]'); } catch (_) { return []; } })();
lqQ.forEach(q => { if (q.state === 'running') q.state = 'waiting'; q.pct = 0; q.step = ''; });
let lqSet = (() => { try { return JSON.parse(localStorage.getItem('st-lq-set') || 'null'); } catch (_) { return null; } })();
if (lqSet) { lqSet.auto = false; lqSet.longOk = false; }
let lqRun = false, lqStopping = false, lqCur = null, lqTickT = 0;
const lqSave = () => { try { localStorage.setItem('st-lq', JSON.stringify(lqQ.map(q => ({ ...q, pct: 0, step: '', wait: '' })))); localStorage.setItem('st-lq-set', JSON.stringify(lqSet)); } catch (_) {} };
const lqOpen = () => $('#v-lib')?.classList.contains('lq-open');
const lqProOk = () => proOk() && !proHidden();
const LQ_WORD = { vibrate: 'vibe', stroke: 'stroke', 'vibrate+pro': 'pro vibe', 'stroke+pro': 'pro stroke' };
/** seconds of making per second of video (measured here, per Classic / Pro) – the time guess learns */
const lqRate = () => { try { return { classic: .03, pro: 2.5, ...JSON.parse(localStorage.getItem('st-lq-rate') || '{}') }; } catch (_) { return { classic: .03, pro: 2.5 }; } };
function lqJobs(q) {
    const eng = lqSet.eng.filter(e => e !== 'pro' || !proHidden()), out = [];
    for (const k of lqSet.kinds) for (const e of eng) { const s = k + (e === 'pro' ? '+pro' : ''); if (!(q.slots || []).includes(s)) out.push([k, e === 'pro', s]); }
    return out;
}
const lqSecs = q => lqJobs(q).reduce((a, [, pro]) => a + (q.dur || 0) * lqRate()[pro ? 'pro' : 'classic'], 0);
const lqFromSettings = () => ({ kinds: [...ssKinds()], eng: S.library.make_engines?.length ? [...S.library.make_engines] : [isPro() ? 'pro' : 'classic'] });
/** 1.17.0 – Pro is picked, but it isn't set up yet: nothing starts before that */
const lqWant = () => !!lqSet?.eng.includes('pro') && !proHidden() && !proOk();
let lqAdding = 0;
const lqEngSet = eng => { lqSet.eng = eng; S.library.make_engines = [...eng]; save(); lqSave(); lqRender(); };
const lqWaiting = () => lqQ.filter(q => q.state === 'waiting');
/** the first time (user: "it should ask you right away what version"): Classic or Pro. Classic starts; Pro asks who turns you on,
 *  opens its window with the download, and then the videos start by themselves (lqGoOn). Not asked when Pro is set up: both switches are there */
let lqAsking = false;
async function lqAsk() {
    let asked = '1'; try { asked = localStorage.getItem('st-lq-asked'); } catch (_) {}
    if (asked === '1' || lqAsking || lqRun || proHidden() || proOk()) return;
    lqAsking = true;
    try {
        const v = await askPop({ title: 'Which scripts do you want?',
            cards: [['classic', 'Classic', 'Made from the music. Best for music videos (PMVs).', 'Takes seconds · works right away'],
                    ['pro', 'Pro', 'An AI on your PC watches the video. For every video.', 'Takes minutes · about 10 GB to download, once', 'pro']],
            note: 'You can change this any time in the queue.' });
        if (!v) return;
        try { localStorage.setItem('st-lq-asked', '1'); } catch (_) {}
        if (v === 'classic') { lqEngSet(['classic']); while (lqAdding) await lqSleep(100); if (lqWaiting().length) lqStart(); return; }
        lqEngSet(['pro']); await lqPro();
    } finally { lqAsking = false; }
}
/** set Pro up, then go on with the queue */
async function lqPro() {
    while (lqAdding) await lqSleep(100);
    if (!(await lqLong())) return;
    lqSet.auto = lqWaiting().length > 0; lqSave(); lqRender();
    if (!S.turn_on) await new Promise(res => openTurnOn(res));
    if (proOk()) { lqGoOn(); return; }
    openProPop();
}
/** the warning for a long first one; false = "Pick a shorter one" (they're taken out) or no answer */
async function lqLong() {
    if (lqSet.longOk || !lqSet.eng.includes('pro')) return true;
    const w = lqWaiting().filter(q => lqJobs(q).some(j => j[1]));
    const v = await longFirst(w.map(q => q.dur));
    if (v === true) { if (w.length) { lqSet.longOk = true; lqSave(); } return true; }
    if (v === 'short') {
        lqQ = lqQ.filter(q => !w.includes(q)); lqSave(); lqRender(); show('lib');
        toast('Taken out of the queue. Now pick a video of 1 to 3 minutes', 6000);
    }
    return false;
}
/** Pro is ready: the videos that waited for it start */
function lqGoOn() {
    if (!lqSet?.auto) return;
    lqSet.auto = false; lqSave();
    if (!lqWaiting().length) return;
    toast('Pro is ready. Your steamyproscripts are being made now', 6000); lqStart();
}
/** "Stay with Classic" while videos waited for Pro: they're made with Classic */
function lqClassic() {
    if (!lqSet?.eng.includes('pro') || proOk() && !proHidden()) return;
    const go = lqSet.auto; lqSet.auto = false; lqEngSet(['classic']);
    if (go && lqWaiting().length) lqStart();
}
/** steamygen shows it too (user: "if the user switches to gen. it also shows the progress and so on"): Pro's download, then the queue */
let lqFresh = '';
const lqMine = () => { const k = cur?.info?.key; return k ? lqQ.find(q => q.key === k && (q.state === 'running' || q.state === 'waiting'))?.state || '' : ''; };
function lqGen() {
    const el = $('#gq'); if (!el) return;
    const dl = proDl?.state === 'running', test = !dl && proSpeedBusy && !!lqSet?.auto, run = lqQ.find(q => q.state === 'running'), n = lqWaiting().length;
    el.classList.toggle('hidden', !dl && !test && !lqRun);
    let t = '', s = '', pc = 0, go = 'Show the queue';
    if (dl || test) {
        pc = dl && proDl.all_size ? proDl.all_got / proDl.all_size * 100 : 100;
        t = dl ? `Pro is downloading · ${Math.round(pc)} %` : 'Testing how fast your PC is…';
        s = lqSet?.auto && n ? `Then your ${n === 1 ? 'video starts' : n + ' videos start'} by ${n === 1 ? 'itself' : 'themselves'}` : 'You can go on with Classic'; go = 'Show';
    } else if (lqRun) {
        const all = lqQ.filter(q => q.state !== 'skip' && q.state !== 'error'), done = all.filter(q => q.state === 'done').length; pc = run?.pct || 0;
        const mine = lqMine();
        t = mine === 'running' ? `Making this video’s script · ${Math.round(pc)} %` : `Making your scripts · ${Math.round(pc)} %`;
        s = `${Math.min(done + 1, all.length)} of ${all.length}${mine === 'waiting' ? ' · this video comes later' : ''}${run?.wait ? ' · ' + run.wait : run?.step ? ' · ' + run.step.replace(/ \d+ %$/, '') : ''}`;
    }
    // the open video is in the queue: no Make button for it, and its script plays as soon as it's made
    $('#v-fun').classList.toggle('lq-mine', !!lqMine() && (lqRun || dl || test));
    if (lqFresh && lqFresh !== cur?.info?.key) lqFresh = '';
    if (lqFresh && $('#v-fun').classList.contains('on')) { lqFresh = ''; if (!cur.script && !cur.auto && !auFlow) openVideo(cur.info.id != null ? { id: cur.info.id } : { path: cur.info.video_path }); }
    $('#gq-t').textContent = t; $('#gq-s').textContent = s; $('#gq-p').style.width = pc + '%'; $('#gq-go').textContent = go;
    // steamygen's tab at the top: the download (a script that's being made there has its own number)
    const tab = $('#tab-gen-prog'); if (!tab || auFlow) return;
    if (dl) { tab.textContent = `↓ ${Math.round(pc)} %`; tab.classList.remove('hidden', 'done'); tab.dataset.dl = '1'; }
    else if (tab.dataset.dl) { delete tab.dataset.dl; tab.classList.add('hidden'); }
}
function lqToggle(on = !lqOpen(), ask = true) {
    if (!lqSet) lqSet = lqFromSettings();
    if (on && ask) lqAsk();
    $('#v-lib').classList.toggle('lq-open', on);
    $('#lib-batch').classList.toggle('on', on);
    if (on) lqRender();
}
/** a video into the queue: a steamylib row or a path (Explorer) – its versions are asked for */
async function lqAdd(src, quiet = false) {
    const path = src.video_path || src;
    if (!path || !isVideo(path)) return false;
    if (lqQ.some(q => q.path === path && (q.state === 'waiting' || q.state === 'running'))) return false;
    const q = { path, key: src.key || '', id: src.id ?? null, name: src.name || path.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), dur: src.duration || 0, slots: [], state: 'waiting', made: [], why: '' };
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
async function lqAddMany(list) {
    let n = 0; for (const x of list) if (await lqAdd(x, true)) n++;
    toast(n ? `${n} video${n === 1 ? '' : 's'} in the queue` : 'Those are in the queue already');
}
function lqRender() {
    if (!lqSet) lqSet = lqFromSettings();
    playLock();   // (the queue may be on the open video)
    const badge = $('#lib-batch-n'), waiting = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').length;
    if (badge) { badge.textContent = waiting || ''; badge.classList.toggle('hidden', !waiting); }
    lqTab(); lqGen();
    const list = $('#lq-list'); if (!list || !lqOpen()) return;
    $('#lq-n').textContent = lqQ.length ? `${lqQ.length} video${lqQ.length > 1 ? 's' : ''}` : '';
    $$('#lq-kinds [data-lk]').forEach(l => l.classList.toggle('s-on', lqSet.kinds.includes(l.dataset.lk)));
    $$('#lq-eng [data-le]').forEach(l => { l.classList.toggle('s-on', lqSet.eng.includes(l.dataset.le)); l.classList.toggle('hidden', l.dataset.le === 'pro' && proHidden()); });
    const want = lqWant(), dl = proDl?.state === 'running';
    const st = k => esc(defaultStyleFor(k)?.name || 'Balanced');
    $('#lq-hint').innerHTML = (want ? dl ? `<b>Pro is downloading · ${proDl.all_size ? Math.round(proDl.all_got / proDl.all_size * 100) : 0} %.</b> ${lqSet.auto ? 'Your videos start by themselves after it. ' : ''}` : '<b>Pro isn’t set up yet.</b> The button below does that. ' : '')
        + (lqSet.eng.includes('pro') && lqProOk() ? '<b>steamyproscripts</b>: the AI watches each whole video, about 2 to 3 minutes for a minute of video on a strong graphics card. Made for overnight. ' : '')
        + `Start style: ${lqSet.kinds.map(k => `${KIND_WORD[k]}s <b>${st(k)}</b>`).join(' · ') || '–'}. A version a video has already is skipped.`;
    const cens = S.censor?.on && S.censor?.names !== false;
    list.innerHTML = lqQ.map((q, i) => {
        const jobs = lqJobs(q), nm = cens ? `video ${i + 1}` : q.name;
        const stx = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="op" data-op="${i}">▶ Open</button></span>`
            : q.state === 'running' ? `<span class="st run">${q.wait ? 'waiting' : Math.round(q.pct || 0) + ' %'}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>`
            : `<span class="st">waiting${lqSecs(q) > 20 ? `<br>~${k4Dur(lqSecs(q))}` : ''}</span>`;
        const meta = q.state === 'running' ? `<b>${esc(q.wait || q.step || '…')}</b>`
            : q.state === 'done' ? `<span class="ok">made: ${q.made.map(s => LQ_WORD[s] || s).join(' · ') || '–'}</span>${q.why ? ` · <span class="w">${esc(q.why)}</span>` : ''}`
            : q.state === 'skip' || q.state === 'error' ? `<span class="w">${esc(q.why || '')}</span>`
            : `${q.dur ? fmt(q.dur) + ' · ' : ''}${jobs.length ? 'makes ' + jobs.map(j => LQ_WORD[j[2]]).join(' · ') : '<span class="w">has these versions already</span>'}`;
        const x = q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : '';
        return `<div class="k4-r${q.wait ? ' wait-x' : ''}" data-i="${i}"><span class="nm">${esc(nm)}</span>${stx.replace(/<\/span>$/, x + '</span>')}<span class="mt">${meta}</span>${q.state === 'running' ? `<span class="bar"><i style="width:${Math.round(q.pct || 0)}%"></i></span>` : ''}</div>`;
    }).join('');
    $$('#lq-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); lqQ.splice(+b.dataset.x, 1); lqSave(); lqRender(); });
    $$('#lq-list [data-op]').forEach(b => b.onclick = e => { e.stopPropagation(); const q = lqQ[+b.dataset.op]; openVideo(q.id != null ? { id: q.id } : { path: q.path }); });
    const n = batchTargets().filter(r => !lqQ.some(q => q.path === r.video_path && q.state === 'waiting')).length;
    $('#lq-view').textContent = n ? `+ This view's ${n} video${n === 1 ? '' : 's'} without a script` : '';
    const left = lqQ.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + lqSecs(q) * (q.state === 'running' ? 1 - (q.pct || 0) / 100 : 1), 0);
    $('#lq-tot').innerHTML = left > 20 ? `All together <b>~${k4Dur(left)}</b>` : waiting ? `${waiting} waiting` : lqQ.length ? 'Nothing waiting' : '';
    $('#lq-clear').disabled = !lqQ.some(q => q.state === 'done' || q.state === 'skip' || q.state === 'error');
    $('#lq-go').disabled = lqRun || !lqQ.some(q => q.state === 'waiting') || !lqSet.kinds.length || !lqSet.eng.filter(e => e !== 'pro' || !proHidden()).length || (want && dl && !!lqSet.auto);
    $('#lq-go').textContent = lqRun ? (lqStopping ? 'Stopping…' : '● Running…') : want ? (dl ? (lqSet.auto ? 'Starts after the download' : 'Start after the download') : 'Set up Pro and start') : '▶ Start the queue';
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
function lqTick() {
    const c = lqCur, q = lqQ.find(x => x.state === 'running');
    if (c && q && c.lqStep === 'look') {
        const sp = c.scanPct ?? 0, ap = c.watchPct ?? (c.pro ? 0 : 100);
        q.pct = c.lqBase + Math.min(sp, ap, 99) * c.lqSpan / 100;
        q.step = `${c.lqWhat}: the AI is watching… ${Math.min(sp, ap, 99)} %`;
    }
    lqRender();
}
const lqSleep = ms => new Promise(r => setTimeout(r, ms));
async function lqStart() {
    if (lqRun) return;
    if (lqWant()) { lqPro(); return; }   // (1.17.0) Pro first, then it starts by itself
    if (!(await lqLong()) || lqRun) return;
    lqRun = true; lqStopping = false; lqSave(); lqRender();
    invoke('keep_awake', { on: true }).catch(() => {});
    lqTickT = setInterval(lqTick, 1000);
    try {
        while (!lqStopping) {
            const q = lqQ.find(x => x.state === 'waiting'); if (!q) break;
            q.state = 'running'; q.pct = 0; q.made = q.made || []; q.why = '';
            // steamygen is making a script by hand, or steamytoy is minimised (its picture pass doesn't run then): wait
            while ((auFlow || document.hidden) && !lqStopping) { q.wait = auFlow ? 'waits – steamygen is making a script' : 'waits – steamytoy is minimised, bring it back'; lqRender(); await lqSleep(1000); }
            q.wait = '';
            if (lqStopping) { q.state = 'waiting'; break; }
            const t0 = Date.now();
            let r;
            try { r = await lqItem(q); } catch (e) { q.state = 'error'; q.why = String(e?.message || e) === 'no-audio' ? 'No sound steamytoy can read' : String(e?.message || e); }
            if (r === 'again' || (lqStopping && q.state === 'running')) { q.state = 'waiting'; q.pct = 0; }
            else if (q.state === 'running') {
                q.state = q.made.length ? 'done' : 'skip';
                if (q.made.length && q.dur > 20) {   // the time guess learns
                    const rate = lqRate(), k = q.made.some(s => s.endsWith('+pro')) ? 'pro' : 'classic';
                    rate[k] = rate[k] * .6 + (Date.now() - t0) / 1000 / q.dur / q.made.length * .4;
                    try { localStorage.setItem('st-lq-rate', JSON.stringify(rate)); } catch (_) {}
                }
            }
            if (q.made.length && q.key === cur?.info?.key) lqFresh = q.key;
            lqCur = null; lqSave(); lqRender();
            if (q.made.length) { clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, 1500); }
        }
    } finally {
        clearInterval(lqTickT);
        invoke('keep_awake', { on: false }).catch(() => {});
        const all = !lqStopping && !lqQ.some(q => q.state === 'waiting');
        const made = lqQ.reduce((a, q) => a + (q.state === 'done' ? q.made.length : 0), 0);
        lqRun = false; lqStopping = false; lqCur = null; lqSave(); lqRender();
        loadLibrary();
        if (all) toast(`The steamyscript queue is done – ${made} made`, 8000);
        if (all && made && $('#lq-shut').classList.contains('s-on')) {
            invoke('upscale_shutdown', { cancel: false, what: 'steamylib' }).catch(fail);
            toast('The queue is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
        }
    }
}
function lqStop() {
    if (!lqRun) return;
    lqStopping = true;
    if (lqCur) { lqCur.makeCancel = true; if (lqCur.pro) invoke('pro_cancel').catch(() => {}); }
    lqRender();
}
/** one video: every version that's picked and not there yet – the same steps as steamygen's "Make a steamyscript" */
async function lqItem(q) {
    const jobs = lqJobs(q);
    if (!jobs.length) { q.why = 'Has these versions already'; return; }
    if (jobs.some(j => j[1]) && (!GOBLIN?.ffmpeg || WATCH_NA)) throw new Error("Pro's AI isn't complete – steamygen → Pro gets the missing files");
    const info = { id: q.id, key: q.key, name: q.name, video_path: q.path, duration: q.dur || 0 };
    await invoke('allow_file', { path: q.path }).catch(() => {});
    const skipped = [];
    for (let j = 0; j < jobs.length; j++) {
        const [kind, pro, slot] = jobs[j], what = LQ_WORD[slot], base = j / jobs.length * 100, span = 100 / jobs.length;
        if (lqStopping) return;
        const c = { bg: true, pro, info, makeCancel: false, lqBase: base, lqSpan: span, lqWhat: what };
        lqCur = c;
        c.auto = autoDefaultsFor(kind, pro, info);
        q.step = `${what}: reading the sound…`; q.pct = base; lqRender();
        const kept = await loadKeptSound(c);
        let env = null, mute = false;
        if (!kept) {
            const un = await listen('sound-progress', p => { q.pct = base + p * span * (pro ? .1 : .8); q.step = `${what}: reading the sound… ${Math.round(p * 100)} %`; });
            try { env = await invoke('read_sound', { path: q.path }); }
            catch (e) {
                const m = String(e?.message || e);
                if (m === 'no-audio' && pro && q.dur) { mute = true; const n = Math.ceil(q.dur * 100), z = () => new Array(n).fill(0); env = { full: z(), low: z(), bands: BANDS.map(z) }; }
                else if (/^unsupported/.test(m)) { env = await decodeInWindow(q.path, () => {}); }
                else throw e;
            } finally { un?.(); }
            c.bandDb = env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); });
        }
        if (c.makeCancel) return;
        if (pro) {
            // (1.9.0) the sound check, as when the video is opened in steamygen: little steady music = the bodies lead. Only ever
            // towards the bodies: a real video with music on all the way followed its music and not the movement
            if (env && !mute) await invoke('autogen_keep', { key: q.key, env, videoPath: q.path });
            const sc = mute ? { beat_share: 0, silent: true } : await invoke('sound_check', { key: q.key, videoPath: q.path }).catch(() => null);
            if (sc) c.auto.gen_balance = Math.max(c.auto.gen_balance, sndBalance(sc, info).bal);
            c.lqStep = 'look'; q.step = `${what}: the AI is watching…`;
            const hid = () => { if (document.hidden) c.hid = true; };
            document.addEventListener('visibilitychange', hid);
            try { await scanCuts(c, true); } finally { document.removeEventListener('visibilitychange', hid); }
            c.lqStep = '';
            if (c.makeCancel) return;
            if (c.hid && !c.picRead) { q.why = ''; return 'again'; }   // minimised meanwhile: the window's picture pass didn't run – this video again
        }
        q.step = `${what}: building the script…`; q.pct = base + span * .92; lqRender();
        // (1.17.0) another video opened in steamygen meanwhile: its sound is the loaded one, so this one's comes back first ("need-audio")
        const tune = async () => { for (let n = 0; ; n++) try { return await invoke('autogen_tune', { key: q.key, params: c.auto }); } catch (e) { if (String(e?.message || e) !== 'need-audio' || n > 2 || !(await loadKeptSound(c))) throw e; } };
        const r = kept ? await tune()
                       : await invoke('autogen_build', { key: q.key, env, params: c.auto, videoPath: q.path });
        if (r.silent) { skipped.push(`${what}: the sound is silent`); continue; }
        if (!r.actions) { skipped.push(`${what}: no clear beats`); continue; }
        // what steamygen's applyAuto does with the settings: a recipe picked by itself goes into them
        if (r.map?.recipe && c.auto.auto_recipe === 'auto') { const [id] = r.map.recipe; Object.assign(c.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: c.auto.cut_accent ?? .6 }); }
        else if (c.auto.auto_recipe === 'auto') c.auto.auto_recipe = '';
        q.step = `${what}: saving…`;
        await invoke('autogen_save', { key: q.key, videoPath: q.path, name: q.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: null, videoLen: q.dur || null, label: defaultStyleFor(kind)?.name || null });
        if (pro) proMadeNow();
        q.made.push(slot); q.slots = [...new Set([...(q.slots || []), slot])];
        q.pct = base + span;
    }
    q.why = skipped.join(' · ');
}
function bindLq() {
    $('#lib-batch').onclick = () => lqToggle();
    $('#lq-x').onclick = () => lqToggle(false);
    $$('#lq-kinds [data-lk]').forEach(l => l.onclick = e => { e.preventDefault(); const k = l.dataset.lk; lqSet.kinds = lqSet.kinds.includes(k) ? lqSet.kinds.filter(x => x !== k) : [...lqSet.kinds, k]; if (lqSet.kinds.length) { S.library.make_kinds = [...lqSet.kinds]; save(); } lqSave(); lqRender(); });
    $$('#lq-eng [data-le]').forEach(l => l.onclick = e => { e.preventDefault(); const k = l.dataset.le; lqSet.eng = lqSet.eng.includes(k) ? lqSet.eng.filter(x => x !== k) : [...lqSet.eng, k]; if (lqSet.eng.length) { S.library.make_engines = [...lqSet.eng]; save(); } lqSave(); lqRender(); if (k === 'pro' && lqSet.eng.includes('pro') && proOk() && !S.turn_on) openTurnOn(); });
    $('#lq-view').onclick = () => lqAddMany(batchTargets());
    $('#lq-clear').onclick = () => { lqQ = lqQ.filter(q => q.state === 'waiting' || q.state === 'running'); lqSave(); lqRender(); };
    $('#lq-go').onclick = lqStart;
    $('#lq-stop').onclick = lqStop;
    $('#lq-shut').onclick = e => { e.preventDefault(); const on = !e.currentTarget.classList.contains('s-on'); e.currentTarget.classList.toggle('s-on', on); if (!on) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    lqRender();
}
