'use strict';
/* steamy4k – videos in a better resolution */
// ---- 1.3.20 – steamy4k (user: "converting a 720p video into much better res as part of an optional button" → tested
// three Real-ESRGAN models → "go for x2plus" → "maybe steamy4k? … everything above 4k just takes too long" → "Let's build
// steamy4k but included with the funscript viewer and the video controls"). A queue on the left; the player in the
// middle (the picture, the script view, the controls – borrowed from steamybeat like steamyedit does) with a before /
// after on the paused frame; the settings for the picked video on the right. Up to 4K. The original stays as it is.
const K4_LOOK = { natural: 'Natural', sharp: 'Sharp', clean: 'Clean' };
let k4Q = (() => { try { return JSON.parse(localStorage.getItem('st-k4-queue') || '[]'); } catch (_) { return []; } })();
let k4Sel = -1, k4Run = false, k4Stopping = false, k4Home = null, k4Ba = null, k4BaX = 50, k4Dl = null;
k4Q.forEach(q => { if (q.state === 'running') q.state = 'waiting'; });
const k4Save = () => { try { localStorage.setItem('st-k4-queue', JSON.stringify(k4Q.map(q => ({ ...q, pct: q.state === 'done' ? 100 : 0 })))); } catch (_) {} };
const k4Opts = () => { try { return JSON.parse(localStorage.getItem('st-k4-opts') || 'null') || { size: 'x2', look: 'natural', quality: .65, dest: '' }; } catch (_) { return { size: 'x2', look: 'natural', quality: .65, dest: '' }; } };
/** frames a second, measured on this PC (per look, for a 720p frame, one pass) – the time guesses learn */
const k4Speed = () => { try { return { natural: 4.2, sharp: 6, clean: 6, ...JSON.parse(localStorage.getItem('st-k4-speed') || '{}') }; } catch (_) { return { natural: 4.2, sharp: 6, clean: 6 }; } };
function k4Secs(q) {
    const i = q.info; if (!i?.w || !i.dur) return 0;
    const fps = k4Speed()[q.opts.look] * (921600 / (i.w * i.h)) / (i.passes === 2 ? 5 : 1);
    return i.dur * (i.fps || 30) / Math.max(.05, fps);
}
const k4Dur = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)}` : s >= 90 ? `${Math.round(s / 60)} min` : `${Math.max(1, Math.round(s))} s`;
/** a video into the queue (from a steamylib row) */
function k4Add(r) {
    if (!r?.video_path) return;
    if (k4Q.some(q => q.path === r.video_path && q.state !== 'done')) { k4Sel = k4Q.findIndex(q => q.path === r.video_path && q.state !== 'done'); k4Render(); return; }
    const scripts = [...(r.script_path && !r.auto ? [r.script_path] : []), ...(r.auto_paths || '').split('|').filter(Boolean)];
    k4Q.push({ id: r.id, key: r.key, name: r.name, path: r.video_path, eagle: r.source === 'eagle', scripts, opts: { ...k4Opts() }, state: 'waiting', pct: 0, info: null });
    k4Sel = k4Q.length - 1; k4Save(); k4Info(k4Q[k4Sel]); k4Render();
    toast(`steamy4k: ${czName(r.name)} is in the queue`);
}
async function k4Info(q) {
    try { q.info = await invoke('upscale_info', { path: q.path, opts: q.opts }); if (q.info?.why_not && q.state === 'waiting') q.state = 'skip'; else if (q.state === 'skip') q.state = 'waiting'; }
    catch (e) { q.info = { why_not: String(e) }; }
    k4Render();
}
function k4Render() {
    const list = $('#k4-list'); if (!list) return;
    $('#k4-n').textContent = k4Q.length ? `${k4Q.length} video${k4Q.length > 1 ? 's' : ''}` : '';
    list.innerHTML = k4Q.map((q, i) => {
        const inf = q.info || {}, sz = inf.w ? `<b>${Math.min(inf.w, inf.h)}p → ${Math.min(inf.out_w, inf.out_h) >= 2160 ? '4K' : Math.min(inf.out_w, inf.out_h) + 'p'}</b> · ${K4_LOOK[q.opts.look]}` : '…';
        const st = q.state === 'done' ? `<span class="st ok">✓ done<br><button class="pl" data-play="${i}">▶ Play the copy</button></span>` : q.state === 'running' ? `<span class="st run">${Math.round(q.pct || 0)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}</span>`
            : q.state === 'error' ? `<span class="st err">didn't work</span>` : q.state === 'skip' ? `<span class="st">skipped</span>` : `<span class="st">waiting${k4Secs(q) ? `<br>~${k4Dur(k4Secs(q))}` : ''}</span>`;
        const note = q.state === 'skip' || q.state === 'error' ? `<span class="w">${esc(q.err || inf.why_not || '')}</span>` : `${sz}${inf.dur ? ` · ${fmt(inf.dur)}` : ''}`;
        return `<div class="k4-r${i === k4Sel ? ' sel' : ''}" data-i="${i}"><span class="nm">${esc(q.name)}</span>${st.replace('</span>', `${q.state !== 'running' ? `<button class="x" data-x="${i}" title="Out of the queue">✕</button>` : ''}</span>`)}<span class="mt">${note}</span><span class="bar"><i style="width:${q.state === 'done' ? 100 : q.pct || 0}%"></i></span></div>`;
    }).join('');
    $$('#k4-list .k4-r').forEach(el => el.onclick = e => { if (e.target.dataset.x != null || e.target.dataset.play != null) return; k4Pick(+el.dataset.i); });
    $$('#k4-list [data-play]').forEach(b => b.onclick = e => { e.stopPropagation(); k4PlayCopy(k4Q[+b.dataset.play]); });
    $$('#k4-list [data-x]').forEach(b => b.onclick = e => { e.stopPropagation(); const i = +b.dataset.x; k4Q.splice(i, 1); if (k4Sel >= k4Q.length) k4Sel = k4Q.length - 1; k4Save(); k4Render(); });
    const left = k4Q.filter(q => q.state === 'waiting' || q.state === 'running').reduce((a, q) => a + (q.state === 'running' ? q.left || 0 : k4Secs(q)), 0);
    $('#k4-tot').innerHTML = left ? `All together <b>~${k4Dur(left)}</b>` : k4Q.length ? 'Nothing waiting' : '';
    $('#k4-go').disabled = k4Run || !k4Q.some(q => q.state === 'waiting');
    $('#k4-go').textContent = k4Run ? (k4Stopping ? 'Stops after this one…' : '● Running…') : '▶ Start the queue';
    $('#k4-stop').disabled = !k4Run;
    k4RenderSet();
}
function k4RenderSet() {
    const q = k4Q[k4Sel]; $('#v-k4').classList.toggle('k4-empty', !q);
    if (!q) { $('#k4-set-n').textContent = 'pick a video in the queue'; $('#k4-out').textContent = ''; $('#k4-model').innerHTML = ''; return; }
    const o = q.opts, inf = q.info || {};
    $('#k4-set-n').textContent = q.name;
    $$('#k4-size button').forEach(b => b.classList.toggle('on', b.dataset.v === o.size));
    $$('#k4-look button').forEach(b => b.classList.toggle('on', b.dataset.v === o.look));
    $$('#k4-dest button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'pick') === !!o.dest));
    $('#k4-dest-n').textContent = o.dest ? o.dest : q.eagle ? 'An Eagle video: the copy goes into Eagle, in the same folder.' : 'Next to the original.';
    setRange($('#k4-q'), Math.round(o.quality * 100));
    $('#k4-out').innerHTML = inf.w ? `${inf.w} × ${inf.h} → ${inf.out_w} × ${inf.out_h}<small>${inf.passes === 2 ? 'twice through the model' : ''}</small>` : inf.why_not ? `<small class="warn-t">${esc(inf.why_not)}</small>` : '…';
    invoke('upscale_model_row', { look: o.look }).then(m => {
        if (k4Q[k4Sel] !== q) return;
        $('#k4-model').innerHTML = `${esc(m.maker.split(' – ')[0])} · <a data-link="model-license:${m.id}">${esc(m.license)}</a> · <a data-link="model-page:${m.id}">the maker's page</a><br>${m.here ? 'On your PC – nothing is uploaded.' : `Downloaded once when the queue starts (${Math.max(1, Math.round(m.size / 1e6))} MB, from steamytoy's GitHub, checked against its fingerprint).`}`;
        $$('#k4-model [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    }).catch(() => {});
}
/** 1.3.22 – play the finished copy in the middle (user: "After upscale … Maybe have an option to re-generate the clip in
 *  higher res?"): a copy next to the video opens from its file; one in Eagle from steamylib once it's synced */
async function k4PlayCopy(q) {
    if (!q) return;
    if (q.out) { await openVideo({ path: q.out, stay: true }); k4Enter(); return; }
    const stem = (q.info?.out_name || '').replace(/\.mp4$/i, '').toLowerCase();
    const row = lib.find(r => (r.name || '').toLowerCase() === stem);
    if (row) { await openVideo({ id: row.id, stay: true }); k4Enter(); return; }
    toast('The copy is in Eagle – resync steamylib once, then it plays here.', 5000);
}
/** pick a queue row: its settings show, and it plays in the middle (without leaving the tab) */
async function k4Pick(i) {
    k4Sel = i; k4BaOff(); k4Render();
    const q = k4Q[i]; if (!q) return;
    if (!q.info) k4Info(q);
    if (cur?.info?.video_path !== q.path) { await openVideo(q.id ? { id: q.id, stay: true } : { path: q.path, stay: true }); k4Enter(); }
}
function k4Set(ch) {
    const q = k4Q[k4Sel]; if (!q || q.state === 'running' || q.state === 'done') return;
    Object.assign(q.opts, ch); localStorage.setItem('st-k4-opts', JSON.stringify({ ...q.opts, dest: q.opts.dest }));
    k4BaOff(); k4Save(); k4Info(q);
}
// ---- the player moves in (and back out)
function k4Enter() {
    const pl = $('#player'), slot = $('#k4-player'); if (!pl || !slot) return;
    if (!k4Home) k4Home = { parent: pl.parentNode, next: pl.nextSibling };
    $('#k4-none').classList.toggle('hidden', !!cur);
    if (cur && pl.parentNode !== slot) { const v = video(), playing = !v.paused; slot.appendChild(pl); if (playing && v.paused) v.play().catch(() => {}); requestAnimationFrame(drawHeat); }
    // (1.4.7, user: "If i already have a video in gen or edit, it should just be auto added into 4k when i click the tab. But
    // the auto-add option should able to be toggled off in settings.") – once per video (not again after it's done or taken out)
    if (cur?.info?.video_path && S?.playback?.k4_auto_add !== false && !k4Q.some(q => q.path === cur.info.video_path) && k4AutoFor !== cur.info.key) {
        k4AutoFor = cur.info.key;
        k4Add(k4RowOfCur());
    }
    if (k4Sel < 0 && k4Q.length) k4Sel = k4Q.findIndex(q => q.path === cur?.info?.video_path);
    k4Render();
}
let k4AutoFor = '';
/** the open video as a steamylib row (for steamy4k's queue) */
function k4RowOfCur() { return lib.find(x => x.key === cur.info.key) || { id: cur.info.id, key: cur.info.key, name: cur.info.name, video_path: cur.info.video_path, source: cur.info.source, script_path: cur.realPath || '', auto: false, auto_paths: '' }; }
function k4Leave() {
    k4BaOff();
    const pl = $('#player'); if (!pl || !k4Home || pl.parentNode === k4Home.parent) return;
    const v = video(), playing = !v.paused;
    k4Home.parent.insertBefore(pl, k4Home.next);
    if (playing && v.paused) v.play().catch(() => {});
}
// ---- before / after on the paused frame
function k4VideoRect() {
    const st = $('#stage'), v = video(); if (!st || !v.videoWidth) return null;
    const W = st.clientWidth, H = st.clientHeight, k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    return { l: (W - w) / 2, t: (H - h) / 2, w, h };
}
function k4BaDraw() {
    if (!k4Ba) return; const r = k4VideoRect(); if (!r) return;
    const img = k4Ba.querySelector('img'), kn = k4Ba.querySelector('.kn'), x = r.w * k4BaX / 100;
    Object.assign(img.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px', clipPath: `inset(0 0 0 ${k4BaX}%)` });
    Object.assign(kn.style, { left: r.l + x - 1 + 'px', top: r.t + 'px', height: r.h + 'px' });
    k4Ba.querySelector('.tg.l').style.cssText = `left:${r.l + 10}px;top:${r.t + 10}px`;
    k4Ba.querySelector('.tg.r').style.cssText = `right:${$('#stage').clientWidth - r.l - r.w + 10}px;top:${r.t + 10}px`;
}
function k4BaOff() { if (k4Ba) { k4Ba.remove(); k4Ba = null; } $('#k4-ba-b')?.classList.remove('on'); }
async function k4BaOn() {
    const q = k4Q[k4Sel], v = video();
    if (!q || !cur || cur.info?.video_path !== q.path) { toast('Pick the video in the queue first – it plays here.'); return; }
    if (q.info?.why_not) { toast(q.info.why_not); return; }
    const m = await invoke('upscale_model_row', { look: q.opts.look }).catch(() => null);
    if (!m?.here) { $('#k4-ba-st').textContent = `The ${K4_LOOK[q.opts.look]} model comes first – start the queue once, or pick a look you have.`; return; }
    v.pause(); k4BaOff(); $('#k4-ba-b').classList.add('on'); $('#k4-ba-st').textContent = 'Upscaling this frame…';
    // (1.3.23, user: "The before and after keeps pressing play when i try to drag too early. the video should get blurry
    // until it is done. and also the frames seem to me not the same") – right away: the picture blurred and the clicks
    // caught; the frame comes from the player itself (exactly the one you see), not from a seek
    k4Ba = document.createElement('div'); k4Ba.className = 'k4-ba busy';
    k4Ba.innerHTML = `<div class="blur"><span><i class="au-spin"></i>Upscaling this frame…</span></div>`;
    const stop = e => { e.stopPropagation(); e.preventDefault(); };
    for (const ev of ['pointerdown', 'mousedown', 'click', 'dblclick']) k4Ba.addEventListener(ev, stop);
    $('#stage').appendChild(k4Ba);
    { const r = k4VideoRect(), b = k4Ba.querySelector('.blur'); if (r) Object.assign(b.style, { left: r.l + 'px', top: r.t + 'px', width: r.w + 'px', height: r.h + 'px' }); }
    const busy = k4Ba;
    try {
        const w = v.videoWidth, h = v.videoHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
        for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
        let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
        const png = await invoke('upscale_preview_frame', { rgb: btoa(bin), w, h, opts: q.opts });
        if (k4Ba !== busy) return;   // closed meanwhile
        k4BaOff(); $('#k4-ba-b').classList.add('on');
        k4Ba = document.createElement('div'); k4Ba.className = 'k4-ba';
        for (const ev of ['click', 'dblclick']) k4Ba.addEventListener(ev, stop);
        const i = q.info || {};
        k4Ba.innerHTML = `<img src="${fileSrc(png)}"><i class="kn"></i><span class="tg l">${Math.min(i.w, i.h)}p as it is</span><span class="tg r">${Math.min(i.out_w, i.out_h) >= 2160 ? '4K' : Math.min(i.out_w, i.out_h) + 'p'} · ${K4_LOOK[q.opts.look]}</span>`;
        $('#stage').appendChild(k4Ba);
        const drag = e => { const r = k4VideoRect(), b = $('#stage').getBoundingClientRect(); if (!r) return; k4BaX = clamp((e.clientX - b.left - r.l) / r.w * 100, 0, 100); k4BaDraw(); };
        k4Ba.onmousedown = e => { drag(e); const mv = ev => drag(ev), up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); };
        k4Ba.querySelector('img').onload = k4BaDraw; k4BaDraw();
        $('#k4-ba-st').textContent = `${fmt(v.currentTime)} – drag across the picture · it goes away when the video plays`;
    } catch (e) { if (k4Ba === busy) k4BaOff(); $('#k4-ba-st').textContent = `Couldn't make the preview: ${e}`; }
}
// ---- the queue runs
async function k4Start() {
    if (k4Run) return;
    k4Run = true; k4Stopping = false; k4Render();
    while (!k4Stopping) {
        const q = k4Q.find(x => x.state === 'waiting'); if (!q) break;
        if (!q.info || q.info.why_not) { await k4Info(q); if (q.state === 'skip') continue; }
        try {
            const m = await invoke('upscale_model_row', { look: q.opts.look });
            if (!m.here || !q.info.ffmpeg_here) {
                q.state = 'running'; q.pct = 0; k4Render();
                await invoke('upscale_get_model', { look: q.opts.look });
                await new Promise((res, rej) => { k4Dl = { res, rej }; });
                await k4Info(q); if (q.state === 'skip') continue;
            }
            q.state = 'running'; q.pct = 0; q.left = k4Secs(q); q.t0 = Date.now(); k4Render();
            await invoke('upscale_start', { path: q.path, opts: q.opts, scripts: q.opts.scripts === false ? [] : (k4ScriptsOn() ? q.scripts : []) });
            const r = await new Promise(res => { q.wait = res; });
            if (r.state === 'done' || r.state === 'done-eagle') {
                q.state = 'done'; q.pct = 100; q.out = r.state === 'done' ? r.out : ''; q.inEagle = r.state === 'done-eagle';
                // the time guesses learn this PC's speed
                const i = q.info, secs = (Date.now() - q.t0) / 1000, frames = i.dur * (i.fps || 30);
                if (secs > 5 && frames) { const sp = k4Speed(); sp[q.opts.look] = frames / secs * (i.w * i.h / 921600) * (i.passes === 2 ? 5 : 1); localStorage.setItem('st-k4-speed', JSON.stringify(sp)); }
                if ($('#k4-hide').classList.contains('s-on') && q.key) { invoke('set_hidden', { key: q.key, on: true }).then(() => { lib.filter(x => x.key === q.key).forEach(x => x.hidden = true); }).catch(() => {}); }
                toast(`steamy4k: ${czName(q.name)} done${q.inEagle ? ' – in Eagle' : ''} · steamylib finds it after the next resync`, 5000);
            } else if (r.state === 'stopped') { q.state = 'waiting'; q.pct = 0; break; }
            else { q.state = 'error'; q.err = r.error || 'unknown'; }
        } catch (e) { q.state = 'error'; q.err = String(e); }
        k4Save(); k4Render();
    }
    const all = !k4Stopping && !k4Q.some(q => q.state === 'waiting');
    k4Run = false; k4Stopping = false; k4Save(); k4Render(); k4TabProg(null);
    if (all && k4Q.some(q => q.state === 'done') && $('#k4-shut').classList.contains('s-on')) {
        invoke('upscale_shutdown', { cancel: false }).catch(fail);
        toast('steamy4k is done – Windows shuts down in 60 s. Switch “Shut down when done” off to cancel.', 60000);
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
    $('#k4-addcur').onclick = () => { if (!cur) { toast('Open a video first – or right-click one in steamylib → Add to steamy4k.'); return; } k4Add(k4RowOfCur()); };
    $('#k4-go').onclick = k4Start;
    $('#k4-stop').onclick = () => { if (!k4Run) return; k4Stopping = true; invoke('upscale_cancel'); k4Render(); };
    $$('#k4-size button').forEach(b => b.onclick = () => k4Set({ size: b.dataset.v }));
    $$('#k4-look button').forEach(b => b.onclick = () => k4Set({ look: b.dataset.v }));
    $$('#k4-dest button').forEach(b => b.onclick = async () => {
        if (b.dataset.v !== 'pick') { k4Set({ dest: '' }); return; }
        const f = await invoke('pick_folder', { title: 'Where should the upscaled copies go?' }).catch(() => null); if (f) k4Set({ dest: f });
    });
    $('#k4-q').addEventListener('input', e => { setRange(e.target, e.target.value); });
    $('#k4-q').addEventListener('change', e => k4Set({ quality: +e.target.value / 100 }));
    for (const id of ['#k4-scripts', '#k4-hide', '#k4-shut']) $(id).onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); if (id === '#k4-shut' && !e.currentTarget.classList.contains('s-on')) invoke('upscale_shutdown', { cancel: true }).catch(() => {}); };
    $('#k4-ba-b').onclick = () => (k4Ba ? k4BaOff() : k4BaOn());
    const v = video(); ['play', 'seeking'].forEach(ev => v.addEventListener(ev, () => { if (k4Ba) { k4BaOff(); $('#k4-ba-st').textContent = 'Pause on a spot and compare – one frame takes a second or two'; } }));
    addEventListener('resize', k4BaDraw);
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
            if (el) { el.querySelector('.bar i').style.width = q.pct.toFixed(1) + '%'; const st = el.querySelector('.st'); if (st) st.innerHTML = `${Math.round(q.pct)} %${q.left ? `<br>${k4Dur(q.left)} left` : ''}`; }
            return;
        }
        q.wait?.(p); q.wait = null;
    });
    k4Q.filter(q => !q.info).forEach(k4Info);
}
