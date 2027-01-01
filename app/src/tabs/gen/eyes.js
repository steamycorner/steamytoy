'use strict';
/* the small AIs that help Beat: their switch, their download, and the AI view (what Beat saw, as boxes on the video) */

// ---- 1.109.0: Pro is gone. Two small AIs stay: one hears the beat, one watches the video for Beat. "AI models" in Settings gets them
const aiHidden = () => { try { return localStorage.getItem('st-pro-hidden') === '1'; } catch (_) { return false; } };   // (the name from before 1.109.0, so the choice stays)
let AI_READY = false;
const aiOk = () => { if (AI_READY) return true; try { return localStorage.getItem('st-pro-ok') === '1'; } catch (_) { return false; } };
async function aiReadyCheck() {
    try { AI_READY = !!(await invoke('ai_ready')); localStorage.setItem('st-pro-ok', AI_READY ? '1' : '0'); } catch (_) {}
    if (cur) renderAuto();
    // (1.115.0, the user: "why does it say no ai": the cards were drawn before this answer came and kept saying "no AI")
    if (typeof gpStep !== 'undefined' && gpStep === 'pick') gpRender();
    return AI_READY;
}
/** AI hidden: no AI view, no AI words, Beat goes by the music alone */
function applyAiHidden() {
    const hid = aiHidden();
    document.getElementById('app')?.classList.toggle('ai-off', hid);
    document.getElementById('set-ai-models')?.classList.toggle('hidden', hid);   // (Settings is outside #app)
    $('#set-ai-show')?.classList.toggle('s-on', !hid);
    aiViewSync();
    if (gpStep === 'pick') gpRender();   // (the cards on the video follow at once)
    if (cur) renderAuto();
}
function bindEyes() {
    setupAiView();
    $('#set-ai-models-b').onclick = () => { closeSettings(); openAiPop(); };
    $('#set-ai-show').onclick = e => { e.preventDefault(); try { localStorage.setItem('st-pro-hidden', aiHidden() ? '0' : '1'); } catch (_) {} applyAiHidden(); };
    $('#ai-pop').addEventListener('click', e => { if (e.target.id === 'ai-pop') closeAiPop(); });
    $('#aip-close').onclick = () => closeAiPop();
    $('#aip-stop').onclick = () => invoke('ai_download_stop').catch(() => {});
    $('#aip-go').onclick = () => {
        aiDl = { state: 'running', all_got: 0, all_size: aiC?.list?.missing_bytes || 0, done: [], errors: [] }; renderAiPop();
        invoke('ai_download').catch(e => { aiDl = { ...(aiDl || {}), state: 'error', errors: [['', String(e?.message || e)]] }; renderAiPop(); });
    };
    listen('ai-models', async p => {
        aiDl = p;
        if (p.state !== 'running') { try { aiC = await invoke('ai_check'); } catch (_) {} await aiReadyCheck(); }
        // (1.130.2) downloaded what the kind waited for: it goes on by itself
        if (p.state === 'done' && aiFor && aiHas(aiFor.k, aiC)) { const f = aiFor; closeAiPop(); f.go(); return; }
        renderAiPop();
    });
    applyAiHidden(); aiReadyCheck();
    // the sound behind the script (the script view)
    $('#sv-wave').onclick = () => { svWave = !svWave; try { localStorage.setItem('st-sv-wave', svWave ? '1' : '0'); } catch (_) {} svWaveBtn(); if (svWave) svWaveLoad(); };
    svWaveBtn();
}

// ---- the download: what it is, from where, how far
let aiC = null, aiDl = null, aiFor = null;
const AIP_SAY = { '': ['Two small AIs help Beat', 'One hears the beat, one watches the video. Both run <b>on your PC</b>, nothing is uploaded.', 'Close'],
    hero: ['Hero needs one thing first', 'Hero reads the video’s pictures with <b>FFmpeg</b>. It comes with the two small AIs that help Beat. Everything runs <b>on your PC</b>, nothing is uploaded. Once it’s here, Hero starts by itself.', 'Not now'],
    classic: ['Beat needs these first', 'One small AI hears the beat, one watches the video, FFmpeg reads the cuts. All run <b>on your PC</b>, nothing is uploaded. Once they’re here, Beat starts by itself.', 'Not now'] };
const closeAiPop = () => { $('#ai-pop').classList.remove('on'); aiFor = null; };
/** (1.130.2, the user as a fresh user: "It needs to download the things it needs when i press the script type for the first time. there should be
 *  a window like with pro we had") what a kind needs is here: Hero FFmpeg, Beat FFmpeg + the small AIs.
 *  (1.168.0, the user: "do we need this window if the download of the Ai model is a must anyways?") the first start doesn't end without them, so a
 *  new user never sees this window: only somebody from an older version, or whose files are gone. No Beat without them (Use AI off = by the music) */
const aiHas = (k, ch) => !ch ? true : k === 'hero' ? !!ch.ffmpeg : k === 'classic' ? !!ch.ffmpeg && (ch.list?.rows || []).every(r => r.here) : true;
/** before a kind starts: all there → go now; missing → the download window, and go once it's here */
async function aiNeed(k, start) {
    if (k !== 'hero' && k !== 'classic') return start();
    // (1.188.0) then: is the PC busy? Hero only opens its steps here, it asks before it reads (heroask.js)
    const c = cur, go = k === 'hero' ? start : () => busyThen(k, start, () => start !== autogenFirst || cur === c);
    if (k === 'classic' && aiHidden()) return go();
    let ch = null; try { ch = await invoke('ai_check'); } catch (_) { return go(); }
    if (aiHas(k, ch)) return go();
    await openAiPop(k, go, ch);
}
async function openAiPop(k = '', go = null, ch = null) {
    aiFor = k ? { k, go } : null;
    const [t, p, no] = AIP_SAY[k] || AIP_SAY['']; $('#aip-title').textContent = t; $('#ai-pop .aip-box > p').innerHTML = p; $('#aip-close').dataset.no = no;
    $('#ai-pop').classList.add('on'); aiC = ch; renderAiPop(); if (ch) return;
    try { aiC = await invoke('ai_check'); } catch (_) {}
    renderAiPop();
}
/** (1.168.0) what really is here: a file that didn't come was counted as come, so the bar said 307 of 307 MB with nothing there */
const dlGot = (dl, L, run) => run || dl.state === 'stopped' || !L ? dl.all_got || 0 : Math.max(0, (dl.all_size || 0) - (L.missing_bytes || 0));
/** what went wrong in plain words: which place didn't answer, not the address of every file */
function dlSaid(dl) {
    const errs = (dl.errors || []).map(([, e]) => String(e)), no = e => /^couldn't reach ([\w.-]+)|^([\w.-]+) doesn't answer/.exec(e), far = [...new Set(errs.map(no).filter(Boolean).map(m => m[1] || m[2]))];
    return [...(far.length ? [`Couldn’t reach ${far.join(' and ')}. Is this PC online?`] : []), ...errs.filter(e => !no(e))];
}
function renderAiPop() {
    if (!$('#ai-pop').classList.contains('on')) return;
    const L = aiC?.list, rows = L?.rows || [], dl = aiDl, running = dl?.state === 'running' || !!aiC?.downloading, all = rows.length > 0 && rows.every(r => r.here) && !!L.ffmpeg_here;
    const row = (name, sub, page, maker, host, licLink, lic, here, size) => `<tr><td><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</td><td><a data-link="${esc(page)}">${esc(maker)}</a><small>${esc(host)}</small></td><td><a data-link="${esc(licLink)}">${esc(lic)}</a></td>${here ? '<td class="ok">✓ here</td>' : `<td class="sz">${size}</td>`}</tr>`;
    $('#aip-list').innerHTML = !rows.length ? '<p class="hint">Looking at what’s here…</p>' : '<table><tr><th>For</th><th>Made by</th><th>License</th><th>Size</th></tr>'
        + rows.map(r => row(r.what, r.sub, 'model-page:' + r.id, r.maker, r.host, 'model-license:' + r.id, r.license, r.here, gb(r.size))).join('')
        + row('Reads the video', 'FFmpeg, one fixed build', 'ffmpeg-page', 'BtbN (FFmpeg builds)', 'github.com', 'ffmpeg-license', 'LGPL-3.0', L.ffmpeg_here, 'about 200 MB') + '</table>'
        + `<p class="hint">Each file comes from its maker and is checked against its fingerprint. They go into <a data-link="models">${esc(L.dir || '')}</a>.</p>`;
    $$('#aip-list [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    const d = $('#aip-dl'); d.classList.toggle('hidden', !dl);
    if (dl) {
        const got = dlGot(dl, L, running), pc = dl.all_size ? Math.min(100, got / dl.all_size * 100) : 0;
        d.innerHTML = `<b>${running ? 'Downloading' : dl.state === 'done' ? '✓ Downloaded and checked' : dl.state === 'stopped' ? 'Stopped. It goes on where it stopped' : 'Some files didn’t come'}</b> <span>${got ? gb(got) : '0 MB'} of ${gb(dl.all_size || 0)}${running && dl.left > 0 ? ` · about ${dlLeft(dl.left)} left` : ''}</span><div class="aip-bar"><i style="width:${pc.toFixed(1)}%"></i></div>`
            + dlSaid(dl).map(e => `<small class="err-t">${esc(e)}</small>`).join('');
    }
    $('#aip-go').classList.toggle('hidden', running || all || !L); $('#aip-go').textContent = `Download ${gb(L?.missing_bytes || 0)}`;
    $('#aip-stop').classList.toggle('hidden', !running);
    $('#aip-close').textContent = running ? 'Close, it goes on' : ($('#aip-close').dataset.no || 'Close');
}

// ---- the AI view: what Beat saw, as boxes on the video
const AI_COL = { penis: stCol('--c-ai-penis', '#39f3ff'), vagina: stCol('--c-ai-vagina', '#ff3d8c'), ass: stCol('--c-ai-ass', '#ffb547'), anus: stCol('--c-ai-anus', '#ff6a3d'), breasts: stCol('--c-ai-breasts', '#b58cff') };
/** (1.9.0) what the same model sees besides: off until you switch them on (the menu next to AI view) */
const AI_MORE = { chest: ['Male chest', '#3fd0b0'], face: ['Face', '#7dff9a'], feet: ['Feet', '#ffe27a'], belly: ['Belly', '#ff9cc4'], 'c-breasts': ['Boobs, covered', '#8f7bd0'], 'c-ass': ['Ass, covered', '#c99a5a'], 'c-crotch': ['Crotch, covered', '#c4527f'] };
const aiMoreOn = () => Object.keys(AI_MORE).some(p => aiO.parts[p]);
const PART_NAME = { vagina: 'Pussy', penis: 'Cock', anus: 'Anus', ass: 'Ass', breasts: 'Boobs', chest: 'Male chest' };
/** the video's current frame, letterboxed to 320×320 RGB, as base64 – what the model wants */
function aiFrame(v, ng) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), w = vw * k, h = vh * k;
    ng.fillStyle = '#727272'; ng.fillRect(0, 0, 320, 320);
    ng.drawImage(v, (320 - w) / 2, (320 - h) / 2, w, h);
    const d = ng.getImageData(0, 0, 320, 320).data, rgb = new Uint8Array(320 * 320 * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
    let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
    return btoa(bin);
}
/** boxes from the model (0 … 1 of the 320 square) → one box around them all, in video pixels */
function aiToVideo(found, v) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), ox = (320 - vw * k) / 2, oy = (320 - vh * k) / 2;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const f of found) {
        x0 = Math.min(x0, (f.x0 * 320 - ox) / k); y0 = Math.min(y0, (f.y0 * 320 - oy) / k);
        x1 = Math.max(x1, (f.x1 * 320 - ox) / k); y1 = Math.max(y1, (f.y1 * 320 - oy) / k);
    }
    x0 = clamp(x0, 0, vw); x1 = clamp(x1, 0, vw); y0 = clamp(y0, 0, vh); y1 = clamp(y1, 0, vh);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

let aiView = false;
/** 1.107.0 (the user: "maybe ai view can help?") only on a Beat that watched the video, and only in gen. Nothing looks again, the looks were
 *  kept when the script was made. (1.80.1: never in vibe, never while a script is made) */
const aiBeat = () => !inVibe && !!$('#v-fun')?.classList.contains('on') && !makingKind() && !aiHidden() && ['classic', 'hero'].includes(npPlays()?.q) && !!(cur?.auto?.look || cur?.auto?.bar);
const BEAT_PART = ['c-crotch', 'face', 'ass', 'breasts', 'vagina', 'chest', 'anus', 'feet', 'belly', 'feet', '', '', 'face', 'belly', 'penis', '', 'c-breasts', 'c-ass'];
/** Beat's looks of the open clip: { key, look, fps, looks, cuts }, looks null = nothing kept. The effect Hearts reads them too */
let bt = null;
async function beatLook() {
    const c = cur, key = c?.info?.key; if (!key || bt?.key === key && bt.look === c.auto?.look) return;
    const b = bt = { key, look: c.auto?.look, fps: 0, looks: null, cuts: [] };
    try { const r = await invoke('beat_seen', { key }); if (bt === b && r) { b.fps = r[0]; b.looks = r[1]; b.cuts = r[2] || []; } } catch (e) { console.warn('beat_seen', e); }
}
function setupAiView() {
    const stage = $('#stage'); if (!stage || $('#ai-boxes')) return;
    const cv = document.createElement('canvas'); cv.id = 'ai-boxes'; cv.className = 'ai-boxes hidden'; stage.append(cv);
    let shownT = -1, frameCb = 0, timer = 0;
    const draw = (found, t) => {
        const v = video(), r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
        if (!v.videoWidth) return;
        // where the picture sits in the stage (object-fit: contain)
        const s = Math.min(cv.width / v.videoWidth, cv.height / v.videoHeight), ox = (cv.width - v.videoWidth * s) / 2, oy = (cv.height - v.videoHeight * s) / 2;
        g.font = `600 ${12 * dpr}px Inter, Segoe UI, sans-serif`; g.globalAlpha = aiO.a;
        for (const f of found) {
            if (AI_MORE[f.part] ? !aiO.parts[f.part] : aiO.parts[f.part] === false) continue;
            const bx = aiToVideo([f], v), col = AI_COL[f.part] || AI_MORE[f.part]?.[1] || '#fff', x = ox + bx.x * s, y = oy + bx.y * s, w = bx.w * s, h = bx.h * s;
            if (aiO.fill) { g.fillStyle = col + '2e'; g.fillRect(x, y, w, h); }
            g.strokeStyle = col; g.lineWidth = aiO.thick * dpr; g.strokeRect(x, y, w, h);
            if (!aiO.labels) continue;
            const label = (PART_NAME[f.part] || AI_MORE[f.part]?.[0] || f.part) + (aiO.score ? ` ${Math.round(f.score * 100)} %` : ''), tw = g.measureText(label).width + 8 * dpr;
            g.fillStyle = col; g.fillRect(x, Math.max(0, y - 17 * dpr), tw, 17 * dpr);
            g.fillStyle = '#0a0a0e'; g.fillText(label, x + 4 * dpr, Math.max(0, y - 17 * dpr) + 12.5 * dpr);
        }
        g.globalAlpha = 1;
        // (1.115.0 D, the user: "i really like the idea of being able to play a thing and then it just looks at the blinks") a steamyheroscript:
        // a ring on the video's own ring, filled for a moment on every beat Hero read from the bar
        const b = cur?.auto?.bar;
        if (b?.beats?.length && t != null) {
            // (1.116.0) on the user's own dot, its size, and moved with the line (hero_shift)
            const sh = cur.auto.hero_shift || 0, pp = b.parts?.length ? b.parts[hdAt(b.parts, t * 1000)] : null, sp = pp || hdAll(cur.info.key)[0];   // (1.117.0: the dot of the part that plays)
            const cx = ox + (pp ? pp.x : b.x) * v.videoWidth * s, cy = oy + (pp ? pp.y : b.y) * v.videoHeight * s, rr = sp?.size ? Math.max(6 * dpr, sp.size * v.videoHeight * s / 2) : Math.max(9 * dpr, v.videoWidth * s * .032) * 1.35;
            const ms = t * 1000 - sh; let lo = 0, hi = b.beats.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b.beats[m] <= ms) lo = m + 1; else hi = m; }
            const age = lo ? ms - b.beats[lo - 1] : 1e9, on = age < 120 ? 1 - age / 120 : 0;
            g.lineWidth = 2.5 * dpr; g.strokeStyle = '#ff2d5e'; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.stroke();
            if (on) { g.globalAlpha = .85 * on; g.fillStyle = '#ff2d5e'; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.fill(); g.globalAlpha = 1; }
        }
    };
    /** the boxes at t (seconds) */
    const boxesAt = t => {
        const l = bt?.key === cur?.info?.key ? bt?.looks : null; if (!l) return [];
        // (1.108.0: the last look before this moment. A cut between it and the next one: nobody knows on which side this picture is, so no boxes)
        const i = Math.floor(t * bt.fps + .02), u = t * bt.fps - i, k = 1000 / bt.fps;
        if (u > .02 && bt.cuts.some(c => c > i * k && c < (i + 1) * k)) return [];
        return (l[Math.min(l.length - 1, u > .5 ? i + 1 : i)] || []).filter(b => BEAT_PART[b[0]]).map(([p, s, x, y, w, h]) => ({ part: BEAT_PART[p], score: s / 100, x0: (x - w / 2) / 1000, y0: (y - h / 2) / 1000, x1: (x + w / 2) / 1000, y1: (y + h / 2) / 1000 }));
    };
    const onFrame = (now, meta) => {
        if (!aiView) return;
        shownT = roundTime(meta.mediaTime); draw(boxesAt(shownT), shownT);
        frameCb = video().requestVideoFrameCallback(onFrame);
    };
    const look = () => {
        clearTimeout(timer); if (!aiView) return;
        const v = video(); beatLook();
        if (v.videoWidth && (v.paused || !v.requestVideoFrameCallback)) { const t = Math.abs(shownT - v.currentTime) < .05 ? shownT : v.currentTime; draw(boxesAt(t), t); }
        timer = setTimeout(look, 250);
    };
    const bar = document.createElement('button'); bar.id = 'ai-view-bar'; bar.className = 'reveal-btn ai-bar-btn';
    bar.title = 'AI view: boxes around what Beat saw in the video'; bar.innerHTML = '<span>🧠 AI view</span>';
    $('#reveal')?.before(bar);
    // (1.130.6, the user: "why is AI view enabled by default in beat?" / "i didnt choose AI view in hero": a fresh Hero script switched it
    // on by pressing the switch, and that was kept as the user's choice for every script; now it's on for that moment only, aiViewOnce)
    const key = () => 'st-aiview';
    const set = (on, persist) => {
        on = on && aiBeat();
        if (aiMenuOpen()) setTimeout(() => pbMenuRender(), 0);
        aiView = on; bar.classList.toggle('on', on); cv.classList.toggle('hidden', !on);
        clearTimeout(timer); if (frameCb) { video().cancelVideoFrameCallback?.(frameCb); frameCb = 0; }
        if (on) { look(); frameCb = video().requestVideoFrameCallback?.(onFrame) || 0; } else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
        aiRedraw = on ? look : null;
        if (persist) try { localStorage.setItem(key(), on ? '1' : '0'); } catch (_) {}
        drawScriptView();
    };
    bar.onclick = e => { e.stopPropagation(); set(!aiView, true); };
    aiViewOnceFn = () => set(true, false);   // (1.130.6, the user: "i didnt choose AI view": on for a moment, never kept as their choice)
    aiViewSyncFn = () => {
        const can = aiBeat(); bar.classList.toggle('hidden', !can); bar.closest('.pb-split')?.classList.toggle('hidden', !can);
        let was = '0'; try { was = localStorage.getItem(key()) ?? '0'; } catch (_) {}
        if ((can && was === '1') !== aiView) set(can && was === '1', false);
    };
}
/** var on purpose: the tabs may ask before the AI view exists */
var aiViewSyncFn = null, aiRedraw = null, aiViewOnceFn = null;
const aiViewOnce = () => aiViewOnceFn?.();
function aiViewSync() { aiViewSyncFn?.(); }
// ---- its options (the menu at the player bar's 🧠 switch)
const AI_O_DEF = () => ({ a: 1, thick: 2, labels: true, score: true, fill: false, parts: Object.fromEntries(Object.keys(AI_COL).map(k => [k, true])) });
var aiO = (() => { const d = AI_O_DEF(); try { const s = JSON.parse(localStorage.getItem('st-aiview-opts') || 'null'); return s ? { ...d, ...s, parts: { ...d.parts, ...(s.parts || {}) } } : d; } catch (_) { return d; } })();
function aiOSave() { try { localStorage.setItem('st-aiview-opts', JSON.stringify(aiO)); } catch (_) {} aiRedraw?.(); }
function aiMenuOpen() { return pbMenuFor === 'ai-view-bar' && !$('#pb-menu')?.classList.contains('hidden'); }
function aiMenu(m) {
    m.innerHTML = `<div class="svm-h"><span>AI view</span><button class="svm-reset">Back to the default</button></div>
        ${pbSw('on', 'Show the boxes on the video', aiView)}
        ${pbRg('a', 'How strong', Math.round(aiO.a * 100))}
        ${pbRg('thick', 'Line width', Math.round(aiO.thick / 4 * 100), 25, 100)}
        ${pbSw('fill', 'Fill the boxes', aiO.fill)}
        ${pbSw('labels', 'Names on the boxes', aiO.labels)}
        ${pbSw('score', 'How sure the AI is (%)', aiO.score && aiO.labels)}
        <i class="svm-sep"></i>
        ${Object.keys(AI_COL).map(p => pbSw('p:' + p, `<b class="pb-dot" style="background:${AI_COL[p]}"></b>${esc(PART_NAME[p] || p)}`, aiO.parts[p] !== false)).join('')}
        <i class="svm-sep"></i>
        ${Object.entries(AI_MORE).map(([p, [n, c]]) => pbSw('p:' + p, `<b class="pb-dot" style="background:${c}"></b>${n}`, !!aiO.parts[p])).join('')}`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => {
            if (k === 'on') { $('#ai-view-bar')?.click(); return; }
            if (k.startsWith('p:')) { const p = k.slice(2); aiO.parts[p] = AI_MORE[p] ? !aiO.parts[p] : aiO.parts[p] === false; }
            else if (k === 'score') { aiO.score = !(aiO.score && aiO.labels); if (aiO.score) aiO.labels = true; }
            else aiO[k] = !aiO[k];
            aiOSave(); aiMenu(m);
        };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'thick') aiO.thick = Math.round(v * 4 * 2) / 2; else aiO[k] = v; r.querySelector('em').textContent = rg.value + ' %'; aiOSave(); };
    });
    m.querySelector('.svm-reset').onclick = () => { aiO = AI_O_DEF(); aiOSave(); aiMenu(m); };
}
/** what Beat found in the picture */
function renderCuts(p) {
    const el = $('#au-cuts'); if (!el) return;
    el.classList.toggle('hidden', !p?.cuts_done);
    el.innerHTML = p?.cuts?.length ? `✂ <b>${p.cuts.length} cuts</b> in the picture – you feel every one` : p?.cuts_done ? '✂ No hard cuts in the picture' : '';
}
/** the cuts, for a Beat that doesn't watch the video (FFmpeg finds them, else the script goes without) */
async function scanCuts(c, tell) {
    const a = c.auto; if (!a || a.cuts_done && a.cuts_fast || !c.info?.video_path) return;   // (1.207.0: a script from before gets the fast ones too)
    let l = null, un = () => {};
    try { l = await eyLook(c, async n => { if (tell) un = await listen('eyes-progress', p => { if (p?.[0] === n) tell(+p[1] || 0); }); return invoke('beat_cuts', { look: n, videoPath: c.info.video_path }); }) || []; } catch (_) {} finally { un(); }
    if (c.auto !== a) return;
    if (l) { a.cuts = l; a.cuts_fast = true; if (a.look && !a.look.fast) Object.assign(a.look, { cuts: l, fast: true }); } else if (!a.cuts_done) a.cuts = [];
    a.cuts_done = true;
}
