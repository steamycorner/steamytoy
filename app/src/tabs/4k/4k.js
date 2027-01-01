'use strict';
/* steamy4k – videos in a better resolution */
// ---- 1.3.20 – steamy4k (user: "converting a 720p video into much better res as part of an optional button" → tested
// three Real-ESRGAN models → "go for x2plus" → "maybe steamy4k? … everything above 4k just takes too long" → "Let's build
// steamy4k but included with the funscript viewer and the video controls"). Since 1.88.0 (No166, "See it") the picture is the page:
// the player (borrowed from steamygen like steamyedit does) with before | after on every paused frame, the queue as a strip under it,
// the settings for the picked video on the right. Up to 4K. The original stays as it is.
const K4_LOOK = { natural: 'Natural', sharp: 'Sharp', clean: 'Clean', quick: 'Quick' };
const K4_SAY = { natural: 'Skin and texture stay real.', sharp: 'Crisper edges, a bit painted.', clean: 'For blocky, compressed videos.', quick: 'Half as fast again, a touch softer.' };
let k4Q = (() => { try { return JSON.parse(localStorage.getItem('st-k4-queue') || '[]'); } catch (_) { return []; } })();
let k4Sel = -1, k4Run = false, k4Stopping = false, k4Home = null, k4Ba = null, k4BaX = 50, k4BaT = 0, k4BaWork = false, k4Dl = null;
k4Q.forEach(q => { if (q.state === 'running') q.state = 'waiting'; });
// (1.140.1) a skipped one asks again at start, so its note is in today's words
setTimeout(() => k4Q.filter(q => q.state === 'skip').forEach(q => k4Info(q).then(() => { k4Save(); k4Render(); }).catch(() => {})), 1500);
const k4Save = () => { try { localStorage.setItem('st-k4-queue', JSON.stringify(k4Q.map(q => ({ ...q, pct: q.state === 'done' ? 100 : 0 })))); } catch (_) {} };
const k4Opts = () => { try { return JSON.parse(localStorage.getItem('st-k4-opts') || 'null') || { size: 'x2', look: 'natural', quality: .65, dest: '' }; } catch (_) { return { size: 'x2', look: 'natural', quality: .65, dest: '' }; } };
/** frames a second, measured on this PC (per look, for a 720p frame, one pass) – the time guesses learn */
const k4Speed = () => { try { return { natural: 4.2, sharp: 6, clean: 6, ...JSON.parse(localStorage.getItem('st-k4-speed') || '{}') }; } catch (_) { return { natural: 4.2, sharp: 6, clean: 6 }; } };
function k4Secs(q) {
    const i = q.info; if (!i?.w || !i.dur) return 0;
    const fps = (k4Speed()[q.opts.look] || 12) * (921600   // (bug hunt F65: Quick had no number: no guess, and the sum read "Nothing waiting")
        / (i.w * i.h)) / (i.out_fps > i.fps * 1.5 ? 2 : 1);
    return i.dur * (i.fps || 30) / Math.max(.05, fps);
}
const k4Dur = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)}` : s >= 90 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`;
/** a video into the queue (from a steamylib row) */
function k4Add(r) {
    if (!r?.video_path) return;
    if (k4Q.some(q => q.path === r.video_path && q.state !== 'done')) { k4Sel = k4Q.findIndex(q => q.path === r.video_path && q.state !== 'done'); k4Render(); return; }
    const scripts = [...(r.script_path && !r.auto ? [r.script_path] : []), ...(r.auto_paths || '').split('|').filter(Boolean)];
    k4Q.push({ id: r.id, key: r.key, name: r.name, path: r.video_path, scripts, opts: { ...k4Opts() }, state: 'waiting', pct: 0, info: null });
    k4Sel = k4Q.length - 1; k4Save(); k4Info(k4Q[k4Sel]); k4Render();
    toast(`upscale: ${czName(r.name)} is in the queue`);
}
async function k4Info(q) {
    try { q.info = await invoke('upscale_info', { path: q.path, opts: q.opts }); if (q.info?.why_not && q.state === 'waiting') q.state = 'skip'; else if (q.state === 'skip') q.state = 'waiting'; }
    catch (e) { q.info = { why_not: String(e) }; }
    k4Render();
}
function k4Render() {
    const list = $('#k4-list'); if (!list) return;
    $('#k4-n').textContent = k4Q.length ? `${k4Q.length} video${k4Q.length > 1 ? 's' : ''}` : '';
    const ask = cur?.info?.video_path && cur.info.key !== k4No && !k4Q.some(q => q.path === cur.info.video_path);
    list.innerHTML = (ask ? `<div class="k4-ask"><span>Add the open video?<b>${esc(czName(cur.info.name))}</b></span><button class="s-btn s-btn-primary" id="k4-ask-y">Add</button><button class="s-btn s-btn-ghost" id="k4-ask-n">No</button></div>` : '') + k4Q.map((q, i) => {
        const inf = q.info || {}, sz = inf.w ? `<b>${Math.min(inf.w, inf.h)}p → ${Math.min(inf.out_w, inf.out_h) >= 2160 ? '4K' : Math.min(inf.out_w, inf.out_h) + 'p'}</b> · ${K4_LOOK[q.opts.look]}` : '…';
        const st = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="pl" data-play="${i}">▶ Play the copy</button></span>` : q.state === 'running' ? `<span class="st run">${Math.round(q.pct || 0)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>`
            : inf.resume > 0 ? `<span class="st">stopped at ${Math.round(inf.resume * 100)} %<br>goes on from there</span>` : `<span class="st">waiting${k4Secs(q) ? `<br>~${k4Dur(k4Secs(q))}` : ''}</span>`;
        const note = q.state === 'skip' || q.state === 'error' ? `<span class="w${q.err ? ' cz-f' : ''}">${esc(q.err || inf.why_not || '')}</span>` : `${sz}${inf.dur ? ` · ${fmt(inf.dur)}` : ''}${q.state === 'done' && q.ends ? `<br><span class="w">The picture stops at ${fmt(q.ends)} of ${fmt(inf.dur)}: this video is damaged or cut off. The copy ends there too.</span>` : ''}`;
        return `<div class="k4-r${i === k4Sel ? ' sel' : ''}" data-i="${i}"><span class="nm">${esc(q.name)}</span>${st.replace('</span>', `${q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : ''}</span>`)}<span class="mt">${note}</span><span class="bar"><i style="width:${q.state === 'done' ? 100 : q.pct || 0}%"></i></span></div>`;
    }).join('') + `<div class="k4-drop"><b>+</b><span>Right-click a video in the library → <b>Add to upscale</b></span></div>`;
    $$('#k4-list .mt').forEach(m => { if (m.querySelector('.w')) m.title = m.textContent; });   // (one line each: the whole sentence when you point at it)
    if (ask) { $('#k4-ask-y').onclick = () => k4Add(k4RowOfCur()); $('#k4-ask-n').onclick = () => { k4No = cur.info.key; k4Render(); }; }
    $$('#k4-list .k4-r').forEach(el => el.onclick = e => { if (e.target.dataset.x != null || e.target.dataset.play != null) return; k4Pick(+el.dataset.i); });
    $$('#k4-list [data-play]').forEach(b => b.onclick = e => { e.stopPropagation(); k4PlayCopy(k4Q[+b.dataset.play]); });
    $$('#k4-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); const i = +b.dataset.x; if (k4Q[i]?.info?.resume) invoke('upscale_forget', { path: k4Q[i].path, opts: k4Q[i].opts }).catch(() => {}); k4Q.splice(i, 1); if (i < k4Sel || k4Sel >= k4Q.length) k4Sel--; k4Save(); k4Render(); });
    const left = k4Q.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + (q.state === 'running' ? q.left || 0 : k4Secs(q)), 0);
    $('#k4-tot').innerHTML = left ? `All together <b>~${k4Dur(left)}</b>` : k4Q.some(q => q.state === 'waiting' || q.state === 'running') ? 'Waiting' : 'Nothing waiting';   // (F65)
    $('#k4-go').disabled = k4Run || !k4Q.some(q => q.state === 'waiting');
    $('#k4-go').textContent = k4Run ? (k4Stopping ? 'Stops after this one…' : '● Running…') : '▶ Start the queue';
    $('#k4-stop').disabled = !k4Run;
    k4RenderSet(); k4TryDraw();
}
// ---- 1.89.0 (the user: "Look > Clean does not work"): a look whose file isn't here yet is fetched by its own button, on the picture and
// beside the look; before | after comes by itself then. Several wait for each other (one download at a time), the queue waits for them too
const k4Gets = {};   // what's on its way: look or 'smooth' → what its button says
const K4_NAME = { ...K4_LOOK, smooth: 'Smoother' };
let k4GetLast = Promise.resolve(), k4GetNow = '', k4GetErr = '';
const k4GetBtn = (what, size) => `<button class="s-btn k4-get" data-k4get="${what}" data-say="Get ${K4_NAME[what]} · ${Math.max(1, Math.round(size / 1e6))} MB"${k4Gets[what] ? ' disabled' : ''}>${k4Gets[what] || `Get ${K4_NAME[what]} · ${Math.max(1, Math.round(size / 1e6))} MB`}</button>`;
function k4GetDraw() { $$('[data-k4get]').forEach(b => { const t = k4Gets[b.dataset.k4get]; b.disabled = !!t; b.textContent = t || b.dataset.say; }); }
const k4IsHere = what => invoke('upscale_model_row', { look: what === 'smooth' ? 'natural' : what }).then(m => what === 'smooth' ? m.smooth.here : m.here);
function k4Get(what) {
    if (!K4_NAME[what] || k4Gets[what]) return;
    k4Gets[what] = 'Waiting…'; k4GetDraw();
    k4GetLast = k4GetLast.then(async () => {
        k4GetNow = what; k4GetErr = ''; k4Gets[what] = `Getting ${K4_NAME[what]}…`; k4GetDraw();
        let why = '', here = false;
        try { await invoke('upscale_get_look', { what }); await new Promise(r => setTimeout(r, 150)); } catch (e) { why = String(e); }   // (its last word comes as an event)
        try { here = await k4IsHere(what); } catch (_) {}
        why = why || k4GetErr; k4GetNow = ''; delete k4Gets[what]; k4GetDraw(); k4RenderSet();
        if (!here) { toast(`${K4_NAME[what]} didn't arrive: ${/already downloading/.test(why) ? 'another download is running, try again when it’s done' : why || 'stopped'}`, 6000); return; }
        toast(`${K4_NAME[what]} is here`);
        if (k4Here() && !k4Ba && k4Q[k4Sel]?.opts.look === what) { k4BaNote(''); k4BaSoon(50); }
    });
}
function k4RenderSet() {
    const q = k4Q[k4Sel]; $('#v-k4').classList.toggle('k4-empty', !q);
    if (!q) { $('#k4-set-n').textContent = 'pick a video in the queue'; $('#k4-set-n').classList.add('own'); $('#k4-out').textContent = $('#k4-look-n').textContent = ''; $('#k4-model').innerHTML = $('#k4-look-get').innerHTML = $('#k4-smooth-get').innerHTML = ''; return; }
    const o = q.opts, inf = q.info || {};
    $('#k4-set-n').textContent = q.name; $('#k4-set-n').classList.remove('own');
    $$('#k4-size button').forEach(b => b.classList.toggle('on', b.dataset.v === o.size));
    $$('#k4-look button').forEach(b => b.classList.toggle('on', b.dataset.v === o.look));
    $('#k4-look-n').textContent = K4_SAY[o.look] || '';
    $$('#k4-dest button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'pick') === !!o.dest));
    $('#k4-dest-n').textContent = o.dest ? o.dest : 'Next to the original.'; $('#k4-dest-n').classList.toggle('cz-f', !!o.dest);   // (bug hunt F69: a folder path, covered in censored mode like every other)
    setRange($('#k4-q'), Math.round(o.quality * 100));
    $('#k4-out').innerHTML = inf.w ? `${inf.w} × ${inf.h} → ${inf.out_w} × ${inf.out_h}<small>${inf.out_fps > inf.fps * 1.5 ? `${Math.round(inf.fps)} → ${Math.round(inf.out_fps)} pictures a second` : ''}</small>` : inf.why_not ? `<small class="warn-t">${esc(inf.why_not)}</small>` : '…';
    $('#k4-smooth').classList.toggle('s-on', !!o.smooth);
    $$('#k4-clean button').forEach(b => b.classList.toggle('on', b.dataset.v === (o.clean || 'auto')));
    $('#k4-clean-n').textContent = !inf.w ? '' : inf.clean ? (inf.dirty ? 'This one looks blocky or grainy: it gets cleaned first.' : 'It gets cleaned first.') : inf.dirty ? 'This one looks blocky or grainy, but cleaning is off.' : 'This one looks clean: nothing to do.';
    if (k4PickFor !== q) $('#k4-pick').classList.add('hidden');
    $('#k4-smooth-n').textContent = !o.smooth || !inf.fps ? '' : inf.fps > 31 ? `This video already has ${Math.round(inf.fps)} pictures a second: it stays as it is.` : `${Math.round(inf.fps)} → ${Math.round(inf.fps * 2)} pictures a second. Takes about twice as long.`;
    invoke('upscale_model_row', { look: o.look }).then(m => {
        if (k4Q[k4Sel] !== q) return;
        k4Needs = !m.here ? K4_LOOK[o.look] : o.smooth && !m.smooth.here ? 'Smoother' : ''; k4TryDraw();
        $('#k4-look-get').innerHTML = m.here ? '' : k4GetBtn(o.look, m.size); $('#k4-smooth-get').innerHTML = o.smooth && !m.smooth.here ? k4GetBtn('smooth', m.smooth.size) : '';
        $('#k4-model').innerHTML = `${esc(m.maker.split(' – ')[0])} · <a data-link="model-license:${m.id}">${esc(m.license)}</a> · <a data-link="model-page:${m.id}">the maker's page</a><br>${m.here ? 'On your PC. Nothing is uploaded.' : `Downloaded once, with its button or when the queue starts (${Math.max(1, Math.round(m.size / 1e6))} MB, from ${m.host === 'github.com/steamycorner' ? "steamytoy's GitHub" : "its maker's GitHub"}, checked against its fingerprint).`}`
            + (o.smooth ? `<br>Smoother: ${esc(m.smooth.maker.split(' – ')[0])} · <a data-link="model-license:${m.smooth.id}">${esc(m.smooth.license)}</a> · <a data-link="model-page:${m.smooth.id}">the maker's page</a>${m.smooth.here ? '' : ` · downloaded once (${Math.round(m.smooth.size / 1e6)} MB)`}` : '');
        $$('#k4-model [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    }).catch(() => {});
}
/** 1.3.22 – play the finished copy in the middle (user: "After upscale … Maybe have an option to re-generate the clip in
 *  higher res?"): a copy next to the video opens from its file, else from steamylib once it's synced */
async function k4PlayCopy(q) {
    if (!q) return;
    if (q.out) { await openVideo({ path: q.out, stay: true }); k4Enter(); return; }
    const stem = (q.info?.out_name || '').replace(/\.mp4$/i, '').toLowerCase();
    const row = lib.find(r => (r.name || '').toLowerCase() === stem);
    if (row) { await openVideo({ id: row.id, stay: true }); k4Enter(); return; }
    toast('Resync the library once, then the copy plays here.', 5000);
}
/** pick a queue row: its settings show, and it plays in the middle (without leaving the tab) */
async function k4Pick(i) {
    k4TryEnd(); k4Sel = i; k4BaOff(); k4Render();
    const q = k4Q[i]; if (!q) return;
    if (!q.info) k4Info(q);
    if (cur?.info?.video_path !== q.path) { await openVideo(q.id ? { id: q.id, stay: true } : { path: q.path, stay: true }); k4Enter(); }
    k4BaSoon();
}
function k4Set(ch) {
    const q = k4Q[k4Sel]; if (!q || q.state === 'running' || q.state === 'done') return;
    k4TryEnd();   // (1.174.0: what loops was made with the settings before)
    Object.assign(q.opts, ch); localStorage.setItem('st-k4-opts', JSON.stringify({ ...q.opts, dest: q.opts.dest }));
    k4BaOff(); k4Save(); k4Info(q).then(() => k4BaSoon());
}
/** (1.114.0, TODO 131 B, the user: "b should be visible what it does, so the user can see how it works") every look on the paused
 *  picture, one after the other, each with its two bars as it's done: sharper than plain enlarging · true to the original. The best one is
 *  marked and picked; a click on another takes that one */
let k4PickFor = null, k4PickBusy = false;
const K4_PICK_WHY = r => r.sharp > .6 && r.truth > .6 ? 'sharper, and still true to the original' : r.sharp >= r.truth ? 'the sharpest that stays true' : 'the truest to the original';
async function k4PickLook() {
    const q = k4Q[k4Sel], v = video(), box = $('#k4-pick');
    if (!q || q.state === 'running' || q.state === 'done' || !k4Here() || cur?.info?.video_path !== q.path || !v?.videoWidth) { toast('Pick a video in the queue and let it show a picture first', 4000); return; }
    if (k4Run) { toast('The queue is running: it picks when it’s done', 4000); return; }
    if (k4PickBusy) { toast('Still trying the looks, a moment', 3000); return; }
    if (k4Try) { if (k4Try.state === 'make') { toast('The 5 seconds are being made: pick a look after that', 4000); return; } k4TryEnd(); }
    v.pause(); k4PickFor = q; k4PickBusy = true;
    const names = { natural: 'Natural', sharp: 'Sharp', clean: 'Clean', quick: 'Quick' };
    const rows = {}; for (const k of Object.keys(names)) rows[k] = null;
    const draw = (busy, best) => {
        box.classList.remove('hidden');
        box.innerHTML = `<div class="k4-pk-h">${busy ? `<i class="au-spin"></i>Trying each look on this picture…` : best ? `<b>${names[best.look]}</b> fits this one: ${K4_PICK_WHY(best)}` : 'No look is on your PC yet'}</div>`
            + `<div class="k4-pk-l"><span></span><span>sharper</span><span>true to the original</span></div>`
            + Object.keys(names).map(k => { const r = rows[k]; return `<button class="k4-pk-r${best?.look === k ? ' best' : ''}${q.opts.look === k ? ' on' : ''}${r ? ' has' : ''}" data-v="${k}"${r && !busy ? '' : ' disabled'}><b>${best?.look === k ? '★ ' : ''}${names[k]}</b>`
                + (r ? `<i class="bar"><i style="width:${Math.round(r.sharp * 100)}%"></i></i><i class="bar t"><i style="width:${Math.round(r.truth * 100)}%"></i></i>` : `<em>${busy ? 'waiting…' : 'not on your PC'}</em><em></em>`) + '</button>'; }).join('')
            + (busy ? '' : '<div class="k4-pk-f">One picture, the middle of it. Sharper = more clear edges than plain enlarging. True = made small again, it still looks like the original (no made-up detail, no smearing). Pause somewhere else and try again to check.</div>');
        box.querySelectorAll('.k4-pk-r[data-v]').forEach(b => b.onclick = () => { k4Set({ look: b.dataset.v }); draw(false, best); });
    };
    draw(true);
    // (1.174.2: `listen` hands over the message itself; it was opened twice, so all bars came at the very end. Only while it tries: a late one would start the wait again)
    let un = null;
    try {
        un = await listen('upscale-try', r => { if (k4PickBusy && k4PickFor === q && r && r.look in rows) { rows[r.look] = r; draw(true); } });
        const w = v.videoWidth, h = v.videoHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
        for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
        let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
        const all = await invoke('upscale_pick', { rgb: btoa(bin), w, h, opts: q.opts, clean: !!q.info?.clean });
        k4PickBusy = false;
        for (const r of all) rows[r.look] = r;
        const best = all.slice().sort((a, b) => b.score - a.score)[0];
        if (k4PickFor !== q) return;
        if (best && best.look !== q.opts.look) k4Set({ look: best.look });
        draw(false, best);
    } catch (e) { if (k4PickFor === q) { box.innerHTML = `<div class="k4-pk-h">Couldn't try the looks: ${esc(String(e))}</div>`; } }
    finally { k4PickBusy = false; un?.(); }
}
// ---- the player moves in (and back out)
function k4Enter() {
    const pl = $('#player'), slot = $('#k4-player'); if (!pl || !slot) return;
    if (!k4Home) k4Home = { parent: pl.parentNode, next: pl.nextSibling };
    $('#k4-none').classList.toggle('hidden', !!cur);
    if (cur && pl.parentNode !== slot) { const v = video(), playing = !v.paused; slot.appendChild(pl); if (playing && v.paused) v.play().catch(() => {}); setReveal(revealOn(), false); }
    // (1.19.0, user: "It shouldn't automatically put the currently watched video into the list, it should ask first": k4Ask; the switch is off by default)
    // (1.4.7, user: "If i already have a video in gen or edit, it should just be auto added into 4k when i click the tab. But
    // the auto-add option should able to be toggled off in settings.") – once per video (not again after it's done or taken out)
    if (cur?.info?.video_path && S?.playback?.k4_add_now && !k4Q.some(q => q.path === cur.info.video_path) && k4AutoFor !== cur.info.key) {
        k4AutoFor = cur.info.key;
        k4Add(k4RowOfCur());
    }
    if (k4Sel < 0 && k4Q.length) k4Sel = k4Q.findIndex(q => q.path === cur?.info?.video_path);
    k4Render(); k4BaSoon();
}
let k4AutoFor = '', k4No = '';
/** the open video as a steamylib row (for steamy4k's queue) */
function k4RowOfCur() { return lib.find(x => x.key === cur.info.key) || { id: cur.info.id, key: cur.info.key, name: cur.info.name, video_path: cur.info.video_path, source: cur.info.source, script_path: cur.realPath || '', auto: false, auto_paths: '' }; }
function k4Leave() {
    k4TryEnd(); k4BaOff();
    const pl = $('#player'); if (!pl || !k4Home || pl.parentNode === k4Home.parent) return;
    const v = video(), playing = !v.paused;
    k4Home.parent.insertBefore(pl, k4Home.next); setReveal(revealOn(), false);
    if (playing && v.paused) v.play().catch(() => {});
}
// ---- before | after, always on the picture (1.88.0): the line is there on every paused frame and can be dragged at once; the right side
// is blurred until that frame is made (one to two seconds). While the video plays it's gone. Where it can't be made, a note says why.
const k4Here = () => $('#player')?.parentNode?.id === 'k4-player' && $('#v-k4').classList.contains('on');
function k4VideoRect() {
    const st = $('#stage'), v = video(); if (!st || !v.videoWidth) return null;
    const W = st.clientWidth, H = st.clientHeight, k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    return { l: (W - w) / 2, t: (H - h) / 2, w, h };
}
function k4BaDraw() {
    if (!k4Ba) return; const r = k4VideoRect(); if (!r) return;
    const kn = k4Ba.querySelector('.kn'), x = r.w * k4BaX / 100;
    for (const el of k4Ba.querySelectorAll('img, video, .blur')) Object.assign(el.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', clipPath: el.classList.contains('k4-was') ? '' : `inset(0 0 0 ${k4BaX}%)` });
    Object.assign(kn.style, { left: r.l + x - 1 + 'px', top: r.t + 'px', height: r.h + 'px' });
    k4Ba.querySelector('.tg.l').style.cssText = `left:${r.l + 12}px;top:${r.t + 12}px`;
    k4Ba.querySelector('.tg.r').style.cssText = `right:${$('#stage').clientWidth - r.l - r.w + 12}px;top:${r.t + 12}px`;
}
function k4BaOff() { clearTimeout(k4BaT); if (k4Try?.state === 'loop') k4TryDrop(); if (k4Ba) { k4Ba.remove(); k4Ba = null; } $('#stage')?.classList.remove('k4-cmp'); k4BaNote(''); }
function k4BaNote(t, btn = '') {
    let n = $('#k4-note'); if (!t) { n?.remove(); return; }
    if (!n) { n = document.createElement('div'); n.id = 'k4-note'; n.className = 'k4-note'; $('#stage').appendChild(n); }
    n.classList.toggle('get', !!btn);
    if (n.dataset.t !== t + btn) { n.dataset.t = t + btn; n.innerHTML = `<span>${esc(t)}</span>${btn}`; }
}
/** a moment after the picture stands still */
function k4BaSoon(ms = 450) { clearTimeout(k4BaT); k4BaT = setTimeout(k4BaOn, ms); }
async function k4BaOn() {
    const q = k4Q[k4Sel], v = video();
    if (k4Ba || k4Try || !k4Here() || !cur || !v.paused || v.seeking || v.readyState < 2 || !v.videoWidth) return;
    if (!q || cur.info?.video_path !== q.path) return;
    if (!q.info) { k4BaSoon(); return; }
    // (1.113.2, TODO 62, the user: "Now let us do the card with improving the upscaler": a finished copy shows the copy itself, at the same moment)
    const done = q.state === 'done' && !!q.out;
    if (q.info.why_not || q.state === 'done' && !done) return;
    if (done) return k4BaCopy(q, v);
    // (the graphics card does one thing at a time)
    if (k4Run || auFlow || lqRun) { k4BaNote(k4Run ? 'Before and after: again when the queue is done' : 'Before and after: again when the script is done'); return; }
    const m = await invoke('upscale_model_row', { look: q.opts.look }).catch(() => null);
    if (k4Ba || !k4Here() || !v.paused || v.seeking || k4Q[k4Sel] !== q) return;
    if (!m?.here) { k4BaNote(`${K4_LOOK[q.opts.look]} isn't on your PC yet. Get it once, then before and after comes by itself.`, m ? k4GetBtn(q.opts.look, m.size) : ''); return; }
    k4BaNote('');
    const i = q.info, box = k4Ba = document.createElement('div'); box.className = 'k4-ba busy';
    box.innerHTML = `<div class="blur"></div><i class="kn"></i><span class="tg l">before${i.w ? ` · ${Math.min(i.w, i.h)}p` : ''}</span><span class="tg r"><i class="au-spin"></i>after${i.w ? ` · ${Math.min(i.out_w, i.out_h) >= 2160 ? '4K' : Math.min(i.out_w, i.out_h) + 'p'}` : ''}</span>`;
    // (1.3.23, the user: "The before and after keeps pressing play when i try to drag too early. the video should get blurry until it is done")
    for (const ev of ['click', 'dblclick']) box.addEventListener(ev, e => { e.stopPropagation(); e.preventDefault(); });
    const drag = e => { const r = k4VideoRect(), b = $('#stage').getBoundingClientRect(); if (!r) return; k4BaX = clamp((e.clientX - b.left - r.l) / r.w * 100, 0, 100); k4BaDraw(); };
    box.onpointerdown = e => { if (e.button) return; e.stopPropagation(); e.preventDefault(); box.setPointerCapture(e.pointerId); drag(e); box.onpointermove = drag; };
    box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
    $('#stage').appendChild(box); $('#stage').classList.add('k4-cmp'); k4BaDraw();
    while (k4BaWork) await new Promise(r => setTimeout(r, 100));   // (one frame at a time: you went on while the one before was made)
    if (k4Ba !== box) return;
    k4BaWork = true;
    try {
        const w = v.videoWidth, h = v.videoHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
        for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
        let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
        const png = await invoke('upscale_preview_frame', { rgb: btoa(bin), w, h, opts: q.opts, clean: !!q.info?.clean });
        if (k4Ba !== box) return;   // (you went on meanwhile)
        const img = new Image(); img.draggable = false; img.src = fileSrc(png); await img.decode().catch(() => {});
        if (k4Ba !== box) return;
        box.querySelector('.blur').replaceWith(img); box.querySelector('.au-spin').remove(); box.classList.remove('busy'); k4BaDraw();
    } catch (e) { if (k4Ba === box) { k4BaOff(); k4BaNote(`Couldn't make the after: ${e}`); } }
    finally { k4BaWork = false; }
}
/** before and after for a finished copy: the copy's own picture at the same second, no AI, no waiting */
async function k4BaCopy(q, v) {
    const i = q.info, box = k4Ba = document.createElement('div'); box.className = 'k4-ba busy';
    const p = i.out_w ? Math.min(i.out_w, i.out_h) : 0;
    box.innerHTML = `<div class="blur"></div><i class="kn"></i><span class="tg l">original${i.w ? ` · ${Math.min(i.w, i.h)}p` : ''}</span><span class="tg r"><i class="au-spin"></i>your copy${p ? ` · ${p >= 2160 ? '4K' : p + 'p'}` : ''}</span>`;
    for (const ev of ['click', 'dblclick']) box.addEventListener(ev, e => { e.stopPropagation(); e.preventDefault(); });
    const drag = e => { const r = k4VideoRect(), b = $('#stage').getBoundingClientRect(); if (!r) return; k4BaX = clamp((e.clientX - b.left - r.l) / r.w * 100, 0, 100); k4BaDraw(); };
    box.onpointerdown = e => { if (e.button) return; e.stopPropagation(); e.preventDefault(); box.setPointerCapture(e.pointerId); drag(e); box.onpointermove = drag; };
    box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
    $('#stage').appendChild(box); $('#stage').classList.add('k4-cmp'); k4BaDraw();
    const cp = document.createElement('video'); cp.muted = true; cp.preload = 'auto'; cp.disablePictureInPicture = true; cp.className = 'k4-copy';
    const at = Math.min(v.currentTime, q.ends || Infinity);
    const ok = await new Promise(res => {
        const t = setTimeout(() => res(false), 8000);
        cp.onerror = () => { clearTimeout(t); res(false); };
        cp.onloadeddata = () => { cp.onseeked = () => { clearTimeout(t); res(true); }; cp.currentTime = at; };
        cp.src = fileSrc(q.out);
    });
    if (k4Ba !== box) { cp.removeAttribute('src'); cp.load(); return; }
    if (!ok) { k4BaOff(); k4BaNote('The copy isn’t there any more, or it can’t be read.'); return; }
    box.querySelector('.blur').replaceWith(cp); box.querySelector('.au-spin').remove(); box.classList.remove('busy'); k4BaDraw();
}
// ---- 1.174.0 – Try 5 seconds (the user: "Yes add the 5 seconds, but i should be able to just select a time with the time line and those
// 5 sec start from there."): made with the settings as they are, then before | after in a loop, moving. The player itself stands still
// meanwhile, so the toy rests and there's no sound; Play and Space hold the loop. A click on the time bar, another video, a changed
// setting or leaving the tab ends it, and its file goes
let k4Try = null, k4TryJob = null, k4Needs = '';   // k4Try: { q, state: 'make' | 'loop', from, len, pct }
const K4_TRY = 5;
const k4TryFrom = () => { const v = video(), d = v.duration || k4Q[k4Sel]?.info?.dur || 0; return Math.max(0, Math.min(v.currentTime || 0, d - K4_TRY)); };
/** why it can't be tried right now ('' = it can) */
function k4TryNo() {
    const q = k4Q[k4Sel], i = q?.info; if (!q) return ' ';
    if (k4Run) return 'The queue is running. Try again when it’s done.';
    if (auFlow || lqRun) return 'A script is being made. Try again when it’s done.';
    if (q.state === 'done') return 'This one is done. Pause it to compare it with your copy.';
    if (!i) return ' ';
    if (!i.ffmpeg_here) return 'FFmpeg isn’t on your PC yet. Start the queue gets it.';
    if (i.why_not) return i.why_not;
    if (k4Needs) return `${k4Needs} isn’t on your PC yet. Get it with its button first.`;
    if (cur?.info?.video_path !== q.path) return 'Click the video in the queue first.';
    return '';
}
function k4TryDraw() {
    const b = $('#k4-try'), h = $('#k4-try-n'); if (!b || !$('#v-k4').classList.contains('on')) return;
    let t, n, off = false; const q = k4Q[k4Sel], T = k4Try;
    if (T?.state === 'make') { t = `Making 5 seconds from ${fmt(T.from)} · ${Math.round(T.pct)} %`; n = ''; off = true; }
    else if (T) { t = 'The whole clip'; n = `${fmt(T.from)} to ${fmt(T.from + T.len)} plays in a loop, made with the settings here. Click the time bar for another spot.`; }
    else {
        const no = k4TryNo(); off = !!no; t = no === ' ' ? 'Try 5 seconds' : `Try 5 seconds from ${fmt(k4TryFrom())}`;
        const s = !no && q.info.dur ? k4Secs(q) * Math.min(1, K4_TRY / q.info.dur) + 4 : 0;
        n = no.trim() || (q && s ? `Put the time bar where you want to look, then try. Takes about ${k4Dur(s < 20 ? s : Math.round(s / 5) * 5)}.` : '');
    }
    if (b.textContent !== t) b.textContent = t; if (b.disabled !== off) b.disabled = off; if (h.textContent !== n) h.textContent = n;
}
/** ends whatever there is of it; when it comes back, the graphics card is free again */
async function k4TryEnd() {
    const T = k4Try; if (!T) { await k4TryJob; return; }
    if (T.state === 'loop') { k4BaOff(); return; }
    k4Try = null; k4TryDraw(); invoke('upscale_cancel').catch(() => {}); await k4TryJob;
}
/** the loop is gone from the picture: its mark, its file, the play button's sign (k4BaOff takes the picture away) */
function k4TryDrop() {
    const T = k4Try; k4Try = null; cancelAnimationFrame(T?.raf); T?.mark?.remove();
    for (const x of T?.box?.querySelectorAll('video') || []) { x.pause(); x.removeAttribute('src'); x.load(); }   // (lets go of the file, so it can go)
    if (video().paused) $('#pl-play').innerHTML = icon('i-play');
    setTimeout(() => { if (!k4Try) invoke('upscale_sample_forget').catch(() => {}); }, 300);
    k4TryDraw();
}
/** Play, Space and the toy's button while the five seconds loop: they hold it and go on, the clip itself stays where it is */
function k4LoopPlay() {
    const T = k4Try; if (T?.state !== 'loop' || !k4Here()) return false;
    T.held = !T.held; $('#pl-play').innerHTML = icon(T.held ? 'i-play' : 'i-pause');
    if (T.held) { T.was.pause(); T.now.pause(); T.was.currentTime = T.at + T.now.currentTime; } else if (!T.wrap) { T.was.play().catch(() => {}); T.now.play().catch(() => {}); }
    return true;
}
async function k4TryGo() {
    if (k4Try) { if (k4Try.state === 'loop') { k4BaOff(); k4BaSoon(); } return; }
    if (k4TryNo()) return;
    const q = k4Q[k4Sel], v = video(), T = k4Try = { q, state: 'make', from: k4TryFrom(), len: K4_TRY, pct: 0 };
    v.pause(); k4BaOff(); k4TryDraw();
    let done; k4TryJob = new Promise(r => { done = r; });
    let s = null, why = '';
    try {
        while (k4BaWork) await new Promise(r => setTimeout(r, 100));   // (the still before | after first)
        if (k4Try === T) s = await invoke('upscale_sample', { path: q.path, from: T.from, opts: q.opts });
    } catch (e) { why = String(e); }
    done(); k4TryJob = null;
    if (k4Try !== T) { if (!k4Try) invoke('upscale_sample_forget').catch(() => {}); return; }
    if (!s) { k4Try = null; k4TryDraw(); toast(`Couldn’t make the 5 seconds: ${why}`, 6000); k4BaSoon(); return; }
    await k4TryLoop(T, s, v);
}
async function k4TryLoop(T, s, v) {
    const q = T.q, i = q.info, seek = (x, t) => new Promise(r => { const d = setTimeout(r, 4000); x.addEventListener('seeked', () => { clearTimeout(d); r(); }, { once: true }); x.currentTime = t; });
    v.pause(); if (Math.abs(v.currentTime - s.from) > .05) await seek(v, s.from + .3 / s.fps);
    if (k4Try !== T) return;
    k4BaOff();
    const mk = (cls, src) => { const x = document.createElement('video'); x.muted = true; x.preload = 'auto'; x.disablePictureInPicture = true; x.className = cls; x.src = src; return x; };
    const was = mk('k4-was', v.currentSrc), now = mk('k4-copy', fileSrc(s.path)), p = Math.min(i.out_w, i.out_h);
    const ready = x => new Promise(r => { const d = setTimeout(() => r(false), 10000); x.onerror = () => { clearTimeout(d); r(false); }; x.onloadeddata = () => { clearTimeout(d); r(true); }; if (x.readyState >= 2) x.onloadeddata(); });
    const ok = await Promise.all([ready(was), ready(now)]);
    if (k4Try !== T) { for (const x of [was, now]) { x.removeAttribute('src'); x.load(); } invoke('upscale_sample_forget').catch(() => {}); return; }
    if (!ok[0] || !ok[1]) { for (const x of [was, now]) { x.removeAttribute('src'); x.load(); } k4TryDrop(); k4BaNote('The 5 seconds are made, but they can’t be shown on this PC.'); return; }
    const box = k4Ba = document.createElement('div'); box.className = 'k4-ba k4-loop';
    box.append(was, now); box.insertAdjacentHTML('beforeend', `<i class="kn"></i><span class="tg l">before · ${Math.min(i.w, i.h)}p</span><span class="tg r">after · ${p >= 2160 ? '4K' : p + 'p'}</span>`);
    for (const ev of ['click', 'dblclick']) box.addEventListener(ev, e => { e.stopPropagation(); e.preventDefault(); });
    const drag = e => { const r = k4VideoRect(), b = $('#stage').getBoundingClientRect(); if (!r) return; k4BaX = clamp((e.clientX - b.left - r.l) / r.w * 100, 0, 100); k4BaDraw(); };
    box.onpointerdown = e => { if (e.button) return; e.stopPropagation(); e.preventDefault(); box.setPointerCapture(e.pointerId); drag(e); box.onpointermove = drag; };
    box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
    Object.assign(T, { state: 'loop', from: s.from, len: s.len, at: s.from + .3 / s.fps, box, was, now, held: false, wrap: false });
    $('#stage').appendChild(box); $('#stage').classList.add('k4-cmp'); k4BaDraw(); k4BaNote(`${fmt(T.from)} to ${fmt(T.from + T.len)}, in a loop`);
    // its mark on the time bar, with a thin line that runs through it
    const m = T.mark = document.createElement('div'), d = v.duration || i.dur, l = T.from / d * 100; m.className = 'k4-win' + (l < 8 ? ' l' : l > 90 ? ' r' : '');
    m.style.cssText = `left:${l}%;width:${Math.min(100 - l, T.len / d * 100)}%`; m.innerHTML = `<span>${Math.round(T.len)} s · ${fmt(T.from)}</span><i></i>`; $('#timeline').appendChild(m);
    // both from the start at once, every round: two videos side by side drift a little otherwise
    const round = async () => {
        if (T.wrap) return; T.wrap = true; was.pause(); now.pause();
        await Promise.all([seek(was, T.at), seek(now, 0)]);
        T.wrap = false; if (k4Try !== T || T.held) return;
        was.play().catch(() => {}); now.play().catch(() => {});
    };
    now.onended = round;
    const head = m.querySelector('i'), run = () => { if (k4Try !== T) return; head.style.left = Math.min(1, now.currentTime / (now.duration || T.len)) * 100 + '%'; T.raf = requestAnimationFrame(run); };
    run(); $('#pl-play').innerHTML = icon('i-pause'); k4TryDraw(); round();
}
// ---- the queue runs
async function k4Start() {
    if (k4Run) return;
    if (auFlow || lqRun) { toast('A script is being made right now. Both need the whole graphics card, so start this when it’s done.', 6000); return; }
    k4Run = true; k4Stopping = false; await k4TryEnd();   // (one thing at a time on the graphics card: a sample gives way)
    k4Render(); k4BaOff(); k4BaSoon();
    let made = 0;   // (bug hunt F65) how many this run really made: "Shut down when done" only after it made something
    while (!k4Stopping) {
        const q = k4Q.find(x => x.state === 'waiting'); if (!q) break;
        // (F65) the clip's scripts as they are now, not as they were when it was added to the queue
        { const r = lib.find(x => x.video_path === q.path); if (r) { q.id = r.id; q.key = r.key; q.scripts = [...(r.script_path && !r.auto ? [r.script_path] : []), ...(r.auto_paths || '').split('|').filter(Boolean)]; } }
        const resumed = q.info?.resume > 0;
        if (!q.info || q.info.why_not) { await k4Info(q); if (q.state === 'skip') continue; }
        try {
            const m = await invoke('upscale_model_row', { look: q.opts.look });
            if (!m.here || !q.info.ffmpeg_here || (q.opts.smooth && !m.smooth.here)) {
                q.state = 'running'; q.pct = 0; k4Render();
                await k4GetLast;   // (a look that's on its way by its button: one download at a time)
                // (1.19.0: listen first, then ask – the "done" came before anyone listened and the queue hung)
                const got = new Promise((res, rej) => { k4Dl = { res, rej }; }); got.catch(() => {});
                await invoke('upscale_get_model', { look: q.opts.look, smooth: !!q.opts.smooth });
                await Promise.race([got, new Promise(r => setTimeout(r, 2000))]);
                if (k4Stopping) { q.state = 'waiting'; q.pct = 0; break; }
                await k4Info(q); if (q.state === 'skip') continue;
            }
            q.state = 'running'; q.pct = 0; q.left = k4Secs(q); q.t0 = Date.now(); k4Render();
            // (bug hunt F64) listen first, then start: a job that ended at once said "done" before anyone waited, and the queue
            // stood on "Running…" until a restart
            const ended = new Promise(res => { q.wait = res; });
            await invoke('upscale_start', { path: q.path, opts: q.opts, scripts: q.opts.scripts === false ? [] : (k4ScriptsOn() ? q.scripts : []) });
            const r = await ended;
            if (r.state === 'done') {
                q.state = 'done'; q.pct = 100; q.out = r.out; q.ends = r.ends || 0; made++;
                // the time guesses learn this PC's speed
                const i = q.info, secs = (Date.now() - q.t0) / 1000, frames = i.dur * (i.fps || 30);
                if (secs > 5 && frames && !resumed) { const sp = k4Speed();   // (F65: a job that went on from the middle would teach a speed far too high)
                    sp[q.opts.look] = frames / secs * (i.w * i.h / 921600) * (i.out_fps > i.fps * 1.5 ? 2 : 1); localStorage.setItem('st-k4-speed', JSON.stringify(sp)); }
                if ($('#k4-hide').classList.contains('s-on') && q.key) { invoke('set_hidden', { key: q.key, on: true }).then(() => { lib.filter(x => x.key === q.key).forEach(x => x.hidden = true); }).catch(() => {}); }
                toast(q.ends ? `upscale: ${czName(q.name)} is done, but its picture stops at ${fmt(q.ends)} of ${fmt(q.info.dur)} (damaged or cut off)` : `upscale: ${czName(q.name)} done · the library finds it after the next resync`, q.ends ? 9000 : 5000);
            } else if (r.state === 'stopped') { q.state = 'waiting'; q.pct = 0; await k4Info(q); break; }   // (1.114.0 C: it knows how far it got)
            else { q.state = 'error'; q.err = r.error || 'unknown'; }
        } catch (e) { q.state = 'error'; q.err = String(e); }
        k4Save(); k4Render();
    }
    const all = !k4Stopping && !k4Q.some(q => q.state === 'waiting');
    k4Run = false; k4Stopping = false; k4Save(); k4Render(); k4TabProg(null); if (k4Here()) { k4BaOff(); k4BaSoon(); }
    if (all && made > 0 && $('#k4-shut').classList.contains('s-on')) {
        invoke('upscale_shutdown', { cancel: false }).catch(fail);
        toast('upscale is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
    }
}
const k4ScriptsOn = () => $('#k4-scripts').classList.contains('s-on');
function k4TabProg(pct) {
    const el = $('#tab-k4-prog'), tab = $('.tab[data-view="k4"]'); if (!el || !tab) return;
    const show = pct != null;   // (1.3.22: also while you're on steamy4k)
    el.classList.toggle('hidden', !show); el.textContent = show ? `${Math.round(pct)} %` : '';
    tab.classList.toggle('making', show); if (show) tab.style.setProperty('--p', pct / 100); else tab.style.removeProperty('--p');
}
function bindK4() {
    $('#k4-addcur').onclick = () => { if (!cur) { toast('Open a video first – or right-click one in the library → Add to upscale.'); return; } k4Add(k4RowOfCur()); };
    $('#k4-go').onclick = k4Start;
    $('#k4-stop').onclick = () => { if (!k4Run) return; k4Stopping = true; invoke('upscale_cancel'); k4Render(); };
    $$('#k4-size button').forEach(b => b.onclick = () => k4Set({ size: b.dataset.v }));
    $$('#k4-look button').forEach(b => b.onclick = () => k4Set({ look: b.dataset.v }));
    $$('#k4-clean button').forEach(b => b.onclick = () => k4Set({ clean: b.dataset.v }));
    $('#k4-pick-go').onclick = k4PickLook;
    $('#k4-try').onclick = k4TryGo;
    $('#k4-smooth').onclick = e => { e.preventDefault(); const q = k4Q[k4Sel]; if (q) k4Set({ smooth: !q.opts.smooth }); };
    $$('#k4-dest button').forEach(b => b.onclick = async () => {
        if (b.dataset.v !== 'pick') { k4Set({ dest: '' }); return; }
        const f = await invoke('pick_folder', { title: 'Where should the upscaled copies go?' }).catch(() => null); if (f) k4Set({ dest: f });
    });
    $('#k4-q').addEventListener('input', e => { setRange(e.target, e.target.value); });
    $('#k4-q').addEventListener('change', e => k4Set({ quality: +e.target.value / 100 }));
    for (const id of ['#k4-scripts', '#k4-hide', '#k4-shut']) $(id).onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); if (id === '#k4-shut' && !e.currentTarget.classList.contains('s-on')) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    $('#k4-above').onclick = e => { const c = $('#k4-cap'), on = c.classList.toggle('hidden') === false; e.currentTarget.setAttribute('aria-expanded', on); };
    const v = video();
    ['play', 'seeking', 'emptied'].forEach(ev => v.addEventListener(ev, () => { if (k4Ba || $('#k4-note')) k4BaOff(); }));
    ['pause', 'seeked', 'loadeddata'].forEach(ev => v.addEventListener(ev, () => { if (k4Here()) k4BaSoon(); }));
    ['timeupdate', 'seeking', 'seeked', 'loadedmetadata', 'emptied'].forEach(ev => v.addEventListener(ev, k4TryDraw));
    v.addEventListener('emptied', () => k4TryEnd());
    listen('upscale-sample', p => { if (k4Try?.state === 'make') { k4Try.pct = p; k4TryDraw(); } });
    addEventListener('resize', k4BaDraw);
    // (the button on the picture: its click isn't a click on the video)
    for (const ev of ['click', 'dblclick', 'pointerdown']) $('#v-k4').addEventListener(ev, e => { const b = e.target.closest?.('[data-k4get]'); if (!b) return; e.stopPropagation(); if (ev === 'click') { e.preventDefault(); b.blur(); k4Get(b.dataset.k4get); } }, true);
    listen('upscale-look', p => {
        if (!k4GetNow) return;
        if (p.errors?.length) k4GetErr = p.errors.map(e => e[1]).join(' · ');
        if (p.state === 'running' && p.all_size) { k4Gets[k4GetNow] = `Getting ${K4_NAME[k4GetNow]} · ${Math.min(100, Math.round(p.all_got / p.all_size * 100))} %`; k4GetDraw(); }
    });
    listen('upscale-models', p => {
        const q = k4Q.find(x => x.state === 'running');
        if (p.state === 'running' && q) { q.pct = p.all_size ? p.all_got / p.all_size * 100 : 0; q.left = 0; k4Render(); }
        if (p.state === 'done') k4Dl?.res();
        if (p.state === 'error' || p.state === 'stopped') k4Dl?.rej((p.errors || []).map(e => e[1]).join(' · ') || p.state);
    });
    listen('upscale', p => {
        const q = k4Q.find(x => x.state === 'running'); if (!q) return;
        if (p.state === 'running') {
            q.pct = p.total ? Math.min(100, p.done / p.total * 100) : 0; q.left = p.fps > 0 ? (p.total - p.done) / p.fps : q.left;
            k4TabProg(q.pct);
            const el = $(`#k4-list .k4-r[data-i="${k4Q.indexOf(q)}"]`);
            // (1.71.0 T2) its tile in steamylib: "4k · 42 %" and the thin bar
            if (q.id != null) for (const t of $$(`.tile[data-id="${q.id}"]`)) { const b = t.querySelector('.up4k.busy b'); if (b) b.textContent = Math.round(q.pct); const k = t.querySelector('.k4bar'); if (k) k.style.width = q.pct.toFixed(1) + '%'; }
            if (el) { el.querySelector('.bar i').style.width = q.pct.toFixed(1) + '%'; const st = el.querySelector('.st'); if (st) st.innerHTML = `${Math.round(q.pct)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}`; }
            return;
        }
        q.wait?.(p); q.wait = null;
    });
    k4Q.filter(q => !q.info).forEach(k4Info);
}
