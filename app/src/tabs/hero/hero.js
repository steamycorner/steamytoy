// 06 steamyhero (1.53.0, Road No52, experimental): Cock Hero projects.
// Step 1 = songs as rounds, their beats (Classic, Pro's beat finder, tapped, by hand), breaks and words.
// The project is saved as one file in steamytoy's folder (hero.rs), a moment after every change. Climb, Cut, Look and Make come later.
// Names here start with hr / HR_ / hero (every name is shared by all window scripts).

const HR_START = { length_min: 45, rounds: 10, break_s: 45, half_above: 150 };   // the user's starting values (2026-12-06), all changeable
const HR_SRC = { classic: 'Beat listened', pro: "Pro's beat finder", script: 'its script', tap: 'tapped', hand: 'by hand' };
// (1.55.0, the flow 01 → 06) a round takes the kind and colour of the script its song has in steamylib (the user's answer 2)
const HR_KIND = { classic: '--c-heat-classic', hero: '--c-heat-hero', pro: '--c-heat-pro', fix: '--c-heat-fix', joi: '--c-heat-joi', fun: '--c-heat-fun' };
const hrKindWord = k => (typeof ML_WORD === 'object' && ML_WORD[k]) || 'no script';
const hrKindVar = k => `var(${HR_KIND[k] || '--s-line'})`;
let hrLF = '', hrLDir = '', hrLoading = null, hrLDrag = null;
let hrP = null;               // the open project
let hrSel = 0;                // the round shown
let hrUndo = [], hrRedo = [];
let hrSaveT = 0, hrRaf = 0, hrPick = -1, hrDrag = null, hrTap = null, hrBusy = false, hrWired = false;
let hrView = { t0: 0, span: 20000 };
const hrSongs = new Map();    // song path → { wave } (not saved: read again from the sound cache)
let hrAc = null, hrClickAt = 0;

const hrRound = () => hrP?.rounds?.[hrSel] || null;
const hrAud = () => $('#hr-audio');
const hrId = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function hrFmt(ms, dec = true) {
    ms = Math.max(0, ms || 0);
    const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000;
    return m + ':' + (dec ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0'));
}
function hrParseTime(txt) {
    const m = String(txt).trim().match(/^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
    return m ? Math.round(((+m[1] || 0) * 60 + parseFloat(m[2].replace(',', '.'))) * 1000) : null;
}
function hrBpm(b) {
    const g = [];
    for (let i = 1; i < b.length; i++) if (b[i] - b[i - 1] > 1) g.push(b[i] - b[i - 1]);
    if (g.length < 2) return 0;
    g.sort((x, y) => x - y);
    return Math.round(600000 / g[g.length >> 1]) / 10;
}
const hrIsDown = (r, i) => ((i - (r.bar_off || 0)) % (r.bar || 4) + (r.bar || 4)) % (r.bar || 4) === 0;
function hrNew() {
    return { v: 1, id: hrId(), name: 'My Cock Hero', created: Date.now(), changed: Date.now(), shape: 'h', start: { ...HR_START }, click: { on: false, vol: 60 }, rounds: [] };
}

// ---------------------------------------------------------------- open, save, undo
async function hrList() {
    let list = [];
    try { list = await invoke('hero_list') || []; } catch (_) {}
    if (hrP && !list.some(p => p.id === hrP.id)) list.unshift({ id: hrP.id, name: hrP.name });
    $('#hr-proj').innerHTML = list.map(p => `<option value="${esc(p.id)}">${esc(p.name || 'Untitled')}</option>`).join('') + '<option value="">+ New Cock Hero</option>';
    if (hrP) $('#hr-proj').value = hrP.id;
    return list;
}
async function hrOpen(id) {
    let p = null;
    try { p = await invoke('hero_load', { id }); } catch (_) {}
    if (!p || !Array.isArray(p.rounds)) { toast("Couldn't open that Cock Hero"); return; }
    p.start = { ...HR_START, ...(p.start || {}) }; p.click = { on: false, vol: 60, ...(p.click || {}) };
    hrP = p; hrSel = 0; hrUndo = []; hrRedo = []; hrPick = -1;
    try { localStorage.setItem('st-hero-last', id); } catch (_) {}
    hrShowRound();
    hrRender();
    for (const r of p.rounds) hrReadSong(r.song.path);
}
/** the waveform of a song of an opened project (from the sound cache, so it's quick) */
async function hrReadSong(path) {
    if (hrSongs.has(path)) return;
    try { const s = await invoke('hero_song', { path }); hrSongs.set(path, { wave: s.wave }); }
    catch (_) { hrSongs.set(path, { wave: null, gone: true }); }
    hrRender();
}
function hrSaveSoon() {
    if (!hrP) return;
    clearTimeout(hrSaveT);
    $('#hr-saved').textContent = 'saving…';
    // (bug hunt F81) the project that was changed is the one that's saved: before, the timer saved whichever project was open
    // when it fired, so a change made just before switching projects was never written
    const p = hrP;
    hrSaveT = setTimeout(async () => {
        try { await invoke('hero_save', { id: p.id, project: p }); if (hrP === p) { $('#hr-saved').textContent = 'autosaved'; try { localStorage.setItem('st-hero-last', p.id); } catch (_) {} } }
        catch (e) { if (hrP === p) $('#hr-saved').textContent = 'not saved'; toast("Couldn't save: " + e); }
    }, 500);
}
const hrSnap = () => JSON.stringify(hrP);
function hrKeep(snap = hrSnap()) { hrUndo.push(snap); if (hrUndo.length > 100) hrUndo.shift(); hrRedo = []; }
/** every change goes through here: one undo step, autosave, draw again */
function hrChange(fn) {
    if (!hrP) return;
    hrKeep();
    fn(hrRound());
    hrP.changed = Date.now();
    hrSaveSoon();
    hrRender();
}
function hrUndoRedo(back) {
    const from = back ? hrUndo : hrRedo, to = back ? hrRedo : hrUndo;
    if (!from.length) return;
    to.push(hrSnap());
    const id = hrRound()?.id;
    hrP = JSON.parse(from.pop());
    const i = hrP.rounds.findIndex(r => r.id === id);
    hrSel = i >= 0 ? i : Math.min(hrSel, Math.max(0, hrP.rounds.length - 1));
    hrPick = -1;
    if (hrRound() && hrRound().song.path !== hrAud().dataset.path) hrShowRound();
    hrSaveSoon(); hrRender();
}

// ---------------------------------------------------------------- songs → rounds (from steamylib: the flow 01 → 06)
const hrRowOf = key => (key && typeof lib !== 'undefined') ? libByKey(key) || null : null;
/** a song's beats: from its own script (made in 03 steamygen) – Pro's beat finder for a steamyproscript, the strokes of a
 *  steamyfixscript, funscript or steamyjoiscript – else what Classic hears (a steamybeatscript is made from exactly that) */
async function hrBeatsOf(row, song) {
    const kind = row?.script_path ? heatKind(row) : '';
    if (kind === 'pro') { try { const [b] = await invoke('ai_beats', { key: row.key, videoPath: row.video_path }); if (b?.length >= 8) return { beats: b.map(Math.round), src: 'pro', kind }; } catch (_) {} }
    if (kind === 'fix' || kind === 'fun' || kind === 'joi') { try { const x = await invoke('hero_script_beats', { path: row.script_path }); if (x?.beats?.length >= 8) return { beats: x.beats, src: 'script', kind }; } catch (_) {} }
    return { beats: song.beats || [], src: 'classic', kind };
}
/** steamylib's videos → rounds (also from steamylib's menu and from dragging onto the 06 tab) */
async function hrAddRows(rows) {
    await hrReady();
    if (hrBusy || !rows?.length) return;
    hrBusy = true; hrRender();
    // (bug hunt F82) the songs go into the project that was open when they were added: before, an answer that came after
    // another project was opened wrote its round into that one
    let i = 0; const proj = hrP;
    for (const row of rows) {
        if (hrP !== proj) break;
        i++;
        $('#hr-saved').textContent = rows.length > 1 ? `listening to song ${i} of ${rows.length}…` : 'listening…';
        let s;
        try { s = await invoke('hero_song', { path: row.video_path }); }
        catch (e) { toast(String(e) === 'no-audio' ? `${czName(row.name)} has no sound` : "Couldn't read that song (" + e + ')'); continue; }
        hrSongs.set(row.video_path, { wave: s.wave });
        const b = await hrBeatsOf(row, s), up = typeof upPairs === 'function' ? upPairs().up.get(row.id) : null;
        if (hrP !== proj) break;   // (F82)
        hrChange(() => {
            hrP.rounds.push({ id: hrId(), song: { path: row.video_path, name: row.name, dur_ms: s.dur_ms, key: row.key, copy: up?.row?.video_path || '', copy_res: up?.res || '' },
                kind: b.kind, beats: b.beats, bar: 4, bar_off: 0, src: b.src, parts: s.parts || [], words: [], brk_s: hrP.start.break_s });
            hrSel = hrP.rounds.length - 1;
        });
        hrShowRound();
        if (!b.beats.length) toast('No steady beat found in this song. Tap it, or add beats by hand.', 5000);
    }
    hrBusy = false;
    hrSaveSoon(); hrRender(); hrLibRender();
}
/** from steamylib (its menu, or dragged onto the 06 tab): open steamyhero and add them */
async function heroAddRows(rows) { show('hero'); await hrAddRows(rows); }

// ---------------------------------------------------------------- the mini steamylib on the left
function hrLibRows() {
    if (typeof lib === 'undefined' || !libLoaded) return [];
    const q = $('#hr-lq').value.trim().toLowerCase(), m = hrLDir ? libTree.members.get(hrLDir) : null, hide = upPairs().hide;
    return lib.filter(r => !r.hidden && !hide.has(r.id) && (!m || m.has(r.id)) && (!hrLF || !!r.script_path)
        && (!q || r.name.toLowerCase().includes(q) || tagsOf(r).some(t => t.toLowerCase().includes(q)))).sort((a, b) => a.name.localeCompare(b.name));
}
function hrLibRender() {
    if (!$('#v-hero').classList.contains('on')) return;
    if (typeof lib === 'undefined' || !libLoaded) { $('#hr-lsc').innerHTML = '<p class="hr-lnone">The library is still loading…</p>'; return; }
    const sel = $('#hr-ldir'), opt = (k, name, n, pad) => `<option value="${esc(k)}"${k === hrLDir ? ' selected' : ''}>${pad}${esc(name)} · ${n}</option>`;
    if (hrLDir && !libTree.nodes.has(hrLDir)) hrLDir = '';
    sel.innerHTML = opt('', 'All videos', lib.filter(r => !r.hidden).length, '') + libTree.roots.map(n => opt(n.key, n.name, libTree.members.get(n.key)?.size || 0, '')
        + n.children.map(c => opt(c.key, c.name, libTree.members.get(c.key)?.size || 0, '   ')).join('')).join('');
    $$('#hr-lf button').forEach(b => b.classList.toggle('on', b.dataset.f === hrLF));
    const rows = hrLibRows(), used = new Map((hrP?.rounds || []).map((x, i) => [x.song.key, i + 1]));
    $('#hr-ln').textContent = rows.length + (rows.length === 1 ? ' video' : ' videos');
    $('#hr-lsc').innerHTML = rows.slice(0, 300).map(r => {
        const k = r.script_path ? heatKind(r) : '', u = used.get(r.key);
        return `<button class="hr-lv${u ? ' used' : ''}" data-id="${r.id}"><span class="thumb hr-th">${r.thumb_path ? `<img loading="lazy" src="${fileSrc(r.thumb_path)}" alt="">` : ''}${r.duration ? `<i>${fmt(r.duration)}</i>` : ''}</span>`
            + `<span class="hr-lt"><span class="hr-lname cz">${esc(r.name)}</span><small>${k ? `<b style="background:${hrKindVar(k)}"></b>${hrKindWord(k)}` : 'No script'}${u ? ` · round ${u}` : ''}</small></span></button>`;
    }).join('') + (rows.length > 300 ? `<p class="hr-lnone">${rows.length - 300} more: search to find them</p>` : '') + (rows.length ? '' : '<p class="hr-lnone">Nothing here. Another folder, or a shorter search?</p>');
}
const hrLibRowById = id => lib.find(r => String(r.id) === String(id));
/** a song from the list: a click adds it, dragging it onto the middle too */
function hrLibDown(e) {
    const b = e.target.closest('.hr-lv'); if (!b || e.button !== 0) return;
    hrLDrag = { id: b.dataset.id, x: e.clientX, y: e.clientY, on: false };
}
function hrLibMove(e) {
    if (!hrLDrag) return;
    if (!hrLDrag.on && Math.hypot(e.clientX - hrLDrag.x, e.clientY - hrLDrag.y) > 6) {
        hrLDrag.on = true;
        const r = hrLibRowById(hrLDrag.id), g = document.createElement('div');
        g.className = 'hr-ghost'; g.innerHTML = `<span class="cz">${esc(r?.name || '')}</span>`; document.body.append(g); hrLDrag.ghost = g;
    }
    if (!hrLDrag.on) return;
    hrLDrag.ghost.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 10}px)`;
    const over = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('#hr-centre, #hr-strip');
    $('#hr-centre').classList.toggle('drop-on', over);
}
function hrLibUp(e) {
    const d = hrLDrag; if (!d) return;
    hrLDrag = null; d.ghost?.remove(); $('#hr-centre').classList.remove('drop-on');
    const r = hrLibRowById(d.id); if (!r) return;
    if (!d.on) { if (e.target.closest('.hr-lv')) hrAddRows([r]); return; }
    if (document.elementFromPoint(e.clientX, e.clientY)?.closest('#hr-centre, #hr-strip')) hrAddRows([r]);
}
/** the round you picked: its song in the player, its start in view */
function hrShowRound() {
    const r = hrRound(), a = hrAud();
    hrTapEnd(false); a.pause(); hrPick = -1;
    if (!r) { a.removeAttribute('src'); hrVidSet(null); return; }
    const src = fileSrc(r.song.path);
    if (src && a.dataset.path !== r.song.path) { a.src = src; a.dataset.path = r.song.path; }
    a.currentTime = 0;
    hrView = { t0: 0, span: Math.min(20000, r.song.dur_ms || 20000) };
    hrVidSet(r);
}

// ---------------------------------------------------------------- 1.56.0 the small video next to the beats
// (the user: "a small video should be displayed in steamyhero beats"): the round's video, muted, in step with the song (the
// sound stays in hr-audio). Its sharper steamy4k copy if there is one. Censored mode covers it like every picture (.thumb).
const hrVid = () => $('#hr-vid');
function hrVidSet(r) {
    const v = hrVid(), box = $('#hr-vbox'), path = r ? (r.song.copy || r.song.path) : '';
    if (!path || !/\.(mp4|m4v|webm|mov|mkv)$/i.test(path)) { v.pause(); v.removeAttribute('src'); v.dataset.path = ''; box.classList.add('hidden'); return; }
    if (v.dataset.path !== path) { v.src = fileSrc(path); v.dataset.path = path; }
    box.classList.remove('hidden');
    v.currentTime = 0; v.pause();
}
/** keeps the picture on the song: follows play, pause and jumps; corrects when it drifts more than 0.15 s */
function hrVidSync() {
    const v = hrVid(), a = hrAud();
    if (!v.dataset.path || v.readyState < 1) return;
    if (Math.abs(v.currentTime - a.currentTime) > .15) v.currentTime = a.currentTime;
    if (a.paused && !v.paused) v.pause();
    else if (!a.paused && v.paused) v.play().catch(() => {});
}
function hrSelect(i) { if (!hrP || i === hrSel || !hrP.rounds[i]) return; hrSel = i; hrShowRound(); hrRender(); }

// ---------------------------------------------------------------- beat tools
const hrHalf = () => hrChange(r => { if (r) r.beats = r.beats.filter((_, i) => i % 2 === 0); });
const hrDouble = () => hrChange(r => {
    if (!r || r.beats.length < 2) return;
    const out = [];
    r.beats.forEach((b, i) => { out.push(b); if (i + 1 < r.beats.length) out.push(Math.round((b + r.beats[i + 1]) / 2)); });
    r.beats = out; r.bar_off = (r.bar_off || 0) * 2;
});
const hrNudge = d => hrChange(r => { if (r) r.beats = r.beats.map(b => b + d).filter(b => b >= 0); });
async function hrAgain() {
    const r = hrRound(); if (!r || hrBusy) return;
    hrBusy = true;
    try {
        const proj = hrP, s = await invoke('hero_song', { path: r.song.path }), row = hrRowOf(r.song.key), b = await hrBeatsOf(row, s);
        // (F82) into the round it was asked for, if that one is still there – not into whichever is open by now
        if (hrP !== proj || !proj.rounds.includes(r)) { hrBusy = false; hrRender(); return; }
        hrChange(() => { const x = r; x.beats = b.beats; x.parts = s.parts || []; x.src = b.src; if (row) x.kind = b.kind; x.bar_off = 0; });
        if (!b.beats.length) toast('No steady beat found in this song');
    }
    catch (e) { toast("Couldn't read that song (" + e + ')'); }
    hrBusy = false; hrRender();
}
async function hrPro() {
    const r = hrRound(); if (!r || hrBusy) return;
    hrBusy = true; $('#hr-pro').classList.add('spin');
    try {
        const proj = hrP, [beats, downs] = await invoke('hero_ai_beats', { path: r.song.path });
        if (hrP !== proj || !proj.rounds.includes(r)) { hrBusy = false; $('#hr-pro').classList.remove('spin'); hrRender(); return; }   // (F82)
        hrChange(() => { const x = r;
            x.beats = beats.map(Math.round); x.src = 'pro';
            if (downs?.length) { const d = downs[0]; let k = 0; x.beats.forEach((b, i) => { if (Math.abs(b - d) < Math.abs(x.beats[k] - d)) k = i; }); x.bar_off = k % (x.bar || 4); }
        });
    } catch (e) { toast(String(e) === 'unavailable' ? "The beat finder isn't here yet (Settings → Scripts)" : "Pro's beat finder didn't work: " + e, 5000); }
    hrBusy = false; $('#hr-pro').classList.remove('spin'); hrRender();
}

// ---------------------------------------------------------------- tap the beat
function hrTapStart() {
    const r = hrRound(); if (!r) return;
    if (hrTap) { hrTapEnd(true); return; }
    hrTap = { taps: [] };
    hrAud().play().catch(() => {});
    hrRender();
}
function hrTapEnd(keep) {
    if (!hrTap) return;
    const taps = hrTap.taps; hrTap = null;
    hrAud().pause();
    if (keep) {
        const f = hrFit(taps);
        if (!f) toast(taps.length < 4 ? 'Tap at least 4 beats' : "Those taps weren't steady enough. Try again");
        else hrChange(r => {
            const grid = [];
            for (let j = 0; j <= f.n; j++) grid.push(Math.round(f.a + f.p * j));
            const lo = grid[0] - f.p / 2, hi = grid[grid.length - 1] + f.p / 2;
            r.beats = [...r.beats.filter(b => b < lo), ...grid, ...r.beats.filter(b => b > hi)].sort((x, y) => x - y);
            r.src = 'tap';
        });
    }
    hrRender();
}
/** taps → an even beat (a straight line through them): start a, step p, n steps; null if too few or too uneven */
function hrFit(taps) {
    if (taps.length < 4) return null;
    const g = taps.slice(1).map((t, i) => t - taps[i]).sort((x, y) => x - y);
    let p = g[g.length >> 1];
    if (!(p >= 200 && p <= 2000)) return null;
    const k = taps.map(t => Math.round((t - taps[0]) / p));
    const n = taps.length, mk = k.reduce((s, x) => s + x, 0) / n, mt = taps.reduce((s, x) => s + x, 0) / n;
    let cv = 0, vr = 0;
    taps.forEach((t, i) => { cv += (k[i] - mk) * (t - mt); vr += (k[i] - mk) ** 2; });
    if (!vr) return null;
    p = cv / vr;
    const a = mt - p * mk;
    const off = taps.map((t, i) => Math.abs(t - (a + p * k[i])));
    if (off.reduce((s, x) => s + x, 0) / n > p * 0.25) return null;
    return { a, p, n: k[k.length - 1] };
}

// ---------------------------------------------------------------- clicks on the beats (only here, while the song plays)
function hrClicks() {
    const r = hrRound(), a = hrAud();
    if (!r || a.paused || !hrP.click?.on || hrTap) return;
    try { hrAc = hrAc || new AudioContext(); } catch (_) { return; }
    const now = a.currentTime * 1000;
    for (const [i, b] of r.beats.entries()) {
        if (b <= hrClickAt || b < now - 5) continue;
        if (b > now + 150) break;
        const at = hrAc.currentTime + Math.max(0, (b - now) / 1000), o = hrAc.createOscillator(), gn = hrAc.createGain();
        o.frequency.value = hrIsDown(r, i) ? 2000 : 1400;
        gn.gain.setValueAtTime((hrP.click.vol ?? 60) / 100 * 0.5, at);
        gn.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
        o.connect(gn).connect(hrAc.destination); o.start(at); o.stop(at + 0.05);
        hrClickAt = b;
    }
}

// ---------------------------------------------------------------- the beat map
function hrDraw() {
    const c = $('#hr-map');
    if (!c || !c.offsetParent) return;
    const W = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const r = hrRound(); if (!r) return;
    const acc = getComputedStyle($('#v-hero')).getPropertyValue('--acc').trim() || '#ff3df2';
    const { t0, span } = hrView, x = t => (t - t0) / span * W;
    const top = 14, bot = H - 20, mid = (top + bot) / 2;
    // the song's parts (Classic's song map), a thin strip on top
    for (const [k, s, e] of r.parts || []) { g.fillStyle = (typeof ED_PART_COL === 'object' && ED_PART_COL[k]) || '#444'; g.globalAlpha = .7; g.fillRect(x(s * 1000), 2, Math.max(1, x(e * 1000) - x(s * 1000)), 6); }
    g.globalAlpha = 1;
    // the waveform
    const wave = hrSongs.get(r.song.path)?.wave;
    if (wave?.length) {
        g.fillStyle = 'rgba(255,255,255,.16)';
        for (let px = 0; px < W; px++) {
            const a = Math.floor((t0 + px / W * span) / 50), b = Math.max(a + 1, Math.floor((t0 + (px + 1) / W * span) / 50));
            let v = 0; for (let j = a; j < b && j < wave.length; j++) if (j >= 0 && wave[j] > v) v = wave[j];
            const h = v * (bot - top) / 2; if (h > .3) g.fillRect(px, mid - h, 1, h * 2);
        }
    } else if (hrSongs.get(r.song.path)?.gone) { g.fillStyle = '#888'; g.font = '13px sans-serif'; g.fillText('The song file is gone', 12, mid); }
    // the beats: the strong one of each bar brighter, the picked one in the script's colour
    r.beats.forEach((b, i) => {
        const bx = x(b); if (bx < -2 || bx > W + 2) return;
        const down = hrIsDown(r, i);
        g.fillStyle = i === hrPick ? acc : down ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.42)';
        g.fillRect(Math.round(bx) - (i === hrPick || down ? 1 : 0), top, i === hrPick ? 3 : down ? 2 : 1, bot - top);
    });
    // the taps while you tap
    if (hrTap) { g.fillStyle = acc; for (const t of hrTap.taps) g.fillRect(Math.round(x(t)) - 1, top, 3, 10); }
    // the words
    g.font = '11px sans-serif';
    for (const w of r.words || []) { const wx = x(w.t); if (wx < -80 || wx > W) continue; g.fillStyle = acc; g.fillRect(wx, bot - 12, 2, 12); g.fillStyle = '#ddd'; g.fillText(w.text || '', wx + 5, bot - 2); }
    // the time ruler
    const step = [500, 1000, 2000, 5000, 10000, 30000, 60000].find(s => s / span * W > 70) || 60000;
    g.fillStyle = '#777'; g.font = '10px sans-serif';
    for (let t = Math.ceil(t0 / step) * step; t < t0 + span; t += step) { g.fillRect(x(t), bot, 1, 4); g.fillText(hrFmt(t, step < 1000), x(t) + 3, H - 5); }
    // the playhead
    const ph = hrAud().currentTime * 1000;
    g.fillStyle = acc; g.fillRect(Math.round(x(ph)), 0, 2, H);
}
function hrLoop() {
    hrRaf = 0;
    const a = hrAud(), r = hrRound();
    if (r && !a.paused) {
        const ph = a.currentTime * 1000;
        if (ph > hrView.t0 + hrView.span * .9 || ph < hrView.t0) hrView.t0 = Math.max(0, ph - hrView.span * .1);
        hrClicks();
        hrRaf = requestAnimationFrame(hrLoop);
    }
    $('#hr-time').textContent = hrFmt(a.currentTime * 1000);
    hrDraw();
}
const hrKick = () => { if (!hrRaf) hrRaf = requestAnimationFrame(hrLoop); };
function hrTimeAt(e) { const c = $('#hr-map'), b = c.getBoundingClientRect(); return hrView.t0 + (e.clientX - b.left) / b.width * hrView.span; }
function hrBeatAt(e) {
    const r = hrRound(); if (!r) return -1;
    const c = $('#hr-map'), px = hrView.span / c.getBoundingClientRect().width, t = hrTimeAt(e);
    let k = -1, d = 6 * px;
    r.beats.forEach((b, i) => { if (Math.abs(b - t) <= d) { d = Math.abs(b - t); k = i; } });
    return k;
}
function hrClampView() {
    const r = hrRound(), dur = r?.song?.dur_ms || 20000;
    hrView.span = Math.min(Math.max(hrView.span, 1500), Math.max(1500, dur));
    hrView.t0 = Math.min(Math.max(0, hrView.t0), Math.max(0, dur - hrView.span));
}

// ---------------------------------------------------------------- the panels
function hrRender() {
    if (!hrP) return;
    const r = hrRound(), st = hrP.start;
    $('#hr-name').value = hrP.name || '';
    $('#hr-undo').disabled = !hrUndo.length; $('#hr-redo').disabled = !hrRedo.length;
    $$('#hr-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === hrP.shape));
    $('#hr-len').value = st.length_min; $('#hr-nr').value = st.rounds; $('#hr-brk').value = st.break_s; $('#hr-half').value = st.half_above;
    $('#hr-click').checked = !!hrP.click.on; $('#hr-vol').value = hrP.click.vol ?? 60; $('#hr-vol').disabled = !hrP.click.on;
    // the rounds and the whole length
    const total = hrP.rounds.reduce((s, x, i) => s + (x.song.dur_ms || 0) + (i < hrP.rounds.length - 1 ? (x.brk_s ?? st.break_s) * 1000 : 0), 0);
    $('#hr-total').textContent = hrP.rounds.length ? `${hrP.rounds.length} of ${st.rounds} · ${hrFmt(total, false)} of ${st.length_min} min` : '';
    $('#hr-strip').innerHTML = total ? hrP.rounds.map((x, i) => {
        const w = (x.song.dur_ms || 0) / total * 100, bw = i < hrP.rounds.length - 1 ? (x.brk_s ?? st.break_s) * 1000 / total * 100 : 0;
        return `<button class="hr-sr${i === hrSel ? ' on' : ''}" data-i="${i}" style="width:${w}%;--k:${hrKindVar(x.kind)}">${String(i + 1).padStart(2, '0')}</button>` + (bw ? `<span class="hr-sb" style="width:${bw}%"></span>` : '');
    }).join('') : '';
    // the middle
    $('#hr-empty').classList.toggle('hidden', !!hrP.rounds.length);
    $('#hr-map').classList.toggle('hidden', !hrP.rounds.length);
    $$('.hr-tools button').forEach(b => b.disabled = !r || (hrBusy && b.id !== 'hr-tap'));
    $('#hr-play').textContent = hrAud().paused || hrTap ? '▶ Play' : '❚❚ Pause';
    $('#hr-play').disabled = !r || !!hrTap;
    $('#hr-tap').textContent = hrTap ? `Tapping… ${hrTap.taps.length} · Enter keeps` : 'Tap the beat';
    $('#hr-tap').classList.toggle('on', !!hrTap);
    $('#hr-help').textContent = hrTap ? 'Press Space on every beat · Enter keeps your taps · Esc throws them away'
        : 'Click a beat to pick it · drag to move · double-click adds one · Delete removes · Space plays · wheel zooms · Shift + wheel scrolls';
    // the round card
    $('#hr-rno').textContent = r ? `${hrSel + 1} of ${hrP.rounds.length}` : '';
    if (r) {
        const bpm = hrBpm(r.beats), fast = bpm > st.half_above, row = hrRowOf(r.song.key);
        // where the beats came from, in the words of the flow: its own script, or Classic / Pro listening
        const from = r.src === 'script' ? 'its ' + hrKindWord(r.kind) : r.src === 'pro' ? (r.kind === 'pro' ? "its steamyproscript (Pro's beat finder)" : "Pro's beat finder")
            : r.src === 'classic' ? (r.kind === 'classic' ? 'its steamybeatscript' : 'Beat listened') : (HR_SRC[r.src] || r.src);
        $('#hr-card').innerHTML = `<b class="cz">${esc(r.song.name)}</b>
            <span class="hr-tag" style="--k:${hrKindVar(r.kind)}">${r.kind ? hrKindWord(r.kind) : 'No script yet'}</span>
            <div class="hr-kv"><span>Length</span><i>${hrFmt(r.song.dur_ms, false)}</i><span>Tempo</span><i>${bpm ? bpm + ' BPM' : '–'}</i><span>Beats</span><i>${r.beats.length}</i><span>From</span><i>${from}</i>${r.song.copy ? `<span>upscale</span><i>${esc(r.song.copy_res)} copy – the video will use it</i>` : ''}</div>
            ${!r.kind && row ? `<div class="hr-fast">No script yet: steamyhero listened itself. Make its steamybeatscript in the queue, then press <b>Beats again</b>. <button class="s-btn s-btn-ghost" id="hr-mk">Make it</button></div>` : ''}
            ${!row && r.song.key !== undefined ? '<div class="hr-fast">This song isn\'t in the library any more.</div>' : ''}
            ${fast ?`<div class="hr-fast">Fast song: ${bpm} BPM. Every other beat is easier to follow. <button class="s-btn s-btn-ghost" id="hr-fast-b">Half time</button></div>` : ''}
            ${hrSongs.get(r.song.path)?.gone ? '<div class="hr-fast">The song file is gone. Add it again.</div>' : ''}
            <div class="hr-row"><button class="s-btn s-btn-ghost" id="hr-up"${hrSel ? '' : ' disabled'}>↑ Earlier</button><button class="s-btn s-btn-ghost" id="hr-down"${hrSel < hrP.rounds.length - 1 ? '' : ' disabled'}>↓ Later</button><button class="s-btn s-btn-ghost" id="hr-rdel">Remove round</button></div>`;
        $('#hr-fast-b')?.addEventListener('click', hrHalf);
        $('#hr-mk')?.addEventListener('click', () => { if (row) { show('lib'); tileAction([row], 'lq'); } });
        $('#hr-up')?.addEventListener('click', () => hrMove(-1)); $('#hr-down')?.addEventListener('click', () => hrMove(1));
        $('#hr-rdel').addEventListener('click', hrRemoveRound);
    } else $('#hr-card').innerHTML = '<span class="note">No round yet</span>';
    $$('#hr-bar button').forEach(b => { b.classList.toggle('on', +b.dataset.v === (r?.bar || 4)); b.disabled = !r; });
    $('#hr-shift').disabled = !r;
    const last = !r || hrSel === hrP.rounds.length - 1;
    $('#hr-rbrk').value = r ? (r.brk_s ?? st.break_s) : ''; $('#hr-rbrk').disabled = last;
    $('#hr-wadd').disabled = !r;
    $('#hr-words').innerHTML = (r?.words || []).map((w, i) => `<div class="hr-w" data-i="${i}"><input class="s-input hr-wt" value="${hrFmt(w.t)}" aria-label="Time"><input class="s-input hr-wx" value="${esc(w.text)}" maxlength="40" aria-label="Word"><button class="s-btn s-btn-ghost hr-wdel" aria-label="Remove word">×</button></div>`).join('')
        || (r ? '<span class="note">Words show up in the video, like "Faster" or "Stop". Put them where they belong with + Word while the song plays.</span>' : '');
    hrDraw();
}
function hrMove(d) {
    const j = hrSel + d; if (!hrP.rounds[j]) return;
    hrChange(() => { const a = hrP.rounds; [a[hrSel], a[j]] = [a[j], a[hrSel]]; hrSel = j; });
}
async function hrRemoveRound() {
    const r = hrRound(); if (!r) return;
    hrChange(() => { hrP.rounds.splice(hrSel, 1); hrSel = Math.max(0, Math.min(hrSel, hrP.rounds.length - 1)); });
    hrShowRound(); hrRender();
    toast('Round removed – Undo (Ctrl + Z) brings it back');
}
async function hrNewProject() {
    hrTapEnd(false); hrAud().pause();
    hrP = hrNew(); hrSel = 0; hrUndo = []; hrRedo = [];
    hrShowRound();
    try { await invoke('hero_save', { id: hrP.id, project: hrP }); } catch (_) {}
    await hrList(); hrRender();
    $('#hr-name').focus(); $('#hr-name').select();
}
async function hrRemoveProject() {
    if (!hrP) return;
    const v = await askPop({ title: 'Remove this Cock Hero?', body: `<p>“${esc(hrP.name)}” goes into the folder <b>hero\\removed</b> in steamytoy's folder, so it can come back. Your songs stay where they are.</p>`, btns: [['', 'Keep it'], ['rm', 'Remove', true]] });
    if (v !== 'rm') return;
    hrTapEnd(false); hrAud().pause();
    clearTimeout(hrSaveT);   // (F81: a save still waiting would write the removed one back)
    try { await invoke('hero_remove', { id: hrP.id }); } catch (_) {}
    hrP = null;
    const list = await hrList();
    if (list.length) await hrOpen(list[0].id); else await hrNewProject();
}

// ---------------------------------------------------------------- wiring, keys, enter / leave
function hrWire() {
    if (hrWired) return; hrWired = true;
    const c = $('#hr-map'), a = hrAud();
    // the mini steamylib: click a song = a new round, or drag it onto the middle
    $('#hr-lsc').addEventListener('mousedown', hrLibDown);
    window.addEventListener('mousemove', hrLibMove); window.addEventListener('mouseup', hrLibUp);
    for (const ev of ['play', 'pause', 'seeked', 'timeupdate']) a.addEventListener(ev, hrVidSync);
    hrVid().addEventListener('error', () => $('#hr-vbox').classList.add('hidden'));   // (a song of an older project may be an MP3)
    $('#hr-vbox').onclick = () => $('#hr-vbox').classList.toggle('big');
    $('#hr-lq').oninput = hrLibRender;
    $('#hr-ldir').onchange = e => { hrLDir = e.target.value; hrLibRender(); };
    $$('#hr-lf button').forEach(b => b.onclick = () => { hrLF = b.dataset.f; $$('#hr-lf button').forEach(x => x.classList.toggle('on', x === b)); hrLibRender(); });
    $('#hr-new').onclick = hrNewProject; $('#hr-del').onclick = hrRemoveProject;
    $('#hr-undo').onclick = () => hrUndoRedo(true); $('#hr-redo').onclick = () => hrUndoRedo(false);
    $('#hr-proj').onchange = e => { const id = e.target.value; if (!id) hrNewProject(); else if (id !== hrP?.id) hrOpen(id); };
    $('#hr-name').onchange = e => { const n = e.target.value.trim() || 'My Cock Hero'; hrChange(() => { hrP.name = n; }); hrList(); };
    $$('#hr-shape button').forEach(b => b.onclick = () => hrChange(() => { hrP.shape = b.dataset.v; }));
    const num = (id, key, lo, hi) => $(id).onchange = e => { const v = Math.min(hi, Math.max(lo, Math.round(+e.target.value || 0))); hrChange(() => { hrP.start[key] = v; }); };
    num('#hr-len', 'length_min', 5, 240); num('#hr-nr', 'rounds', 1, 40); num('#hr-brk', 'break_s', 0, 300); num('#hr-half', 'half_above', 80, 240);
    $('#hr-click').onchange = e => hrChange(() => { hrP.click.on = e.target.checked; });
    $('#hr-vol').onchange = e => hrChange(() => { hrP.click.vol = +e.target.value; });
    $('#hr-rbrk').onchange = e => hrChange(r => { if (r) r.brk_s = Math.min(300, Math.max(0, Math.round(+e.target.value || 0))); });
    $$('#hr-bar button').forEach(b => b.onclick = () => hrChange(r => { if (r) { r.bar = +b.dataset.v; r.bar_off = (r.bar_off || 0) % r.bar; } }));
    $('#hr-shift').onclick = () => hrChange(r => { if (r) r.bar_off = ((r.bar_off || 0) + 1) % (r.bar || 4); });
    $('#hr-strip').onclick = e => { const b = e.target.closest('[data-i]'); if (b) hrSelect(+b.dataset.i); };
    $('#hr-play').onclick = () => { a.paused ? a.play().catch(() => {}) : a.pause(); };
    $('#hr-tap').onclick = hrTapStart;
    $('#hr-half-b').onclick = hrHalf; $('#hr-dbl-b').onclick = hrDouble;
    $('#hr-early').onclick = () => hrNudge(-10); $('#hr-late').onclick = () => hrNudge(10);
    $('#hr-again').onclick = hrAgain; $('#hr-pro').onclick = hrPro;
    $('#hr-wadd').onclick = () => hrChange(r => { if (!r) return; r.words.push({ t: Math.round(a.currentTime * 1000), text: 'Faster', kind: 'word' }); r.words.sort((x, y) => x.t - y.t); });
    $('#hr-words').onchange = e => {
        const row = e.target.closest('.hr-w'); if (!row) return; const i = +row.dataset.i;
        if (e.target.matches('.hr-wt')) { const t = hrParseTime(e.target.value); if (t == null) { toast('Write the time like 1:23.4'); hrRender(); return; } hrChange(r => { r.words[i].t = t; r.words.sort((x, y) => x.t - y.t); }); }
        if (e.target.matches('.hr-wx')) hrChange(r => { r.words[i].text = e.target.value.trim(); });
    };
    $('#hr-words').onclick = e => { const b = e.target.closest('.hr-wdel'); if (b) { const i = +b.closest('.hr-w').dataset.i; hrChange(r => { r.words.splice(i, 1); }); } };
    a.addEventListener('play', () => { hrClickAt = a.currentTime * 1000 - 1; hrRender(); hrKick(); });
    a.addEventListener('pause', () => { hrRender(); hrKick(); });
    a.addEventListener('seeked', () => { hrClickAt = a.currentTime * 1000 - 1; hrKick(); });
    // the beat map: pick, drag, add, seek, zoom
    c.addEventListener('mousedown', e => {
        if (e.button !== 0 || !hrRound()) return;
        const k = hrBeatAt(e);
        if (k >= 0) { hrPick = k; hrDrag = { k, snap: hrSnap(), moved: false }; }
        else { hrPick = -1; a.currentTime = Math.max(0, hrTimeAt(e) / 1000); }
        hrKick();
    });
    window.addEventListener('mousemove', e => {
        if (!hrDrag) return;
        const r = hrRound(), k = hrDrag.k;
        if (!hrDrag.moved) { hrKeep(hrDrag.snap); hrDrag.moved = true; }
        const lo = (r.beats[k - 1] ?? -1e9) + 20, hi = (r.beats[k + 1] ?? 1e12) - 20;
        r.beats[k] = Math.round(Math.min(hi, Math.max(lo, Math.max(0, hrTimeAt(e)))));
        hrDraw();
    });
    window.addEventListener('mouseup', () => {
        if (!hrDrag) return;
        const moved = hrDrag.moved; hrDrag = null;
        if (moved) { const r = hrRound(); r.src = r.src === 'classic' || r.src === 'pro' || r.src === 'tap' ? r.src : 'hand'; hrP.changed = Date.now(); hrSaveSoon(); hrRender(); }
    });
    c.addEventListener('dblclick', e => {
        if (!hrRound() || hrBeatAt(e) >= 0) return;
        const t = Math.round(hrTimeAt(e));
        hrChange(r => { r.beats.push(t); r.beats.sort((x, y) => x - y); hrPick = r.beats.indexOf(t); });
    });
    c.addEventListener('wheel', e => {
        if (!hrRound()) return;
        e.preventDefault();
        if (e.shiftKey) hrView.t0 += (e.deltaY || e.deltaX) / c.clientWidth * hrView.span * 2;
        else { const tm = hrTimeAt(e), f = Math.exp(e.deltaY * 0.0015); hrView.t0 = tm - (tm - hrView.t0) * f; hrView.span *= f; }
        hrClampView(); hrDraw();
    }, { passive: false });
    new ResizeObserver(() => hrDraw()).observe(c);
}
function heroKey(e) {
    if (e.target?.matches?.('input, select, textarea, [contenteditable]') && !e.target.matches('input[type=range], input[type=checkbox]')) return;
    const a = hrAud(), r = hrRound(), k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (hrTap) {
        if (k === ' ') { e.preventDefault(); if (!e.repeat) { hrTap.taps.push(a.currentTime * 1000); hrRender(); } }
        else if (k === 'Enter') { e.preventDefault(); hrTapEnd(true); }
        else if (k === 'Escape') { e.preventDefault(); hrTapEnd(false); }
        return;
    }
    if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); hrUndoRedo(!e.shiftKey); return; }
    if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); hrUndoRedo(false); return; }
    if (!r) return;
    if (k === ' ') { e.preventDefault(); a.paused ? a.play().catch(() => {}) : a.pause(); }
    else if ((k === 'Delete' || k === 'Backspace') && hrPick >= 0) { e.preventDefault(); const i = hrPick; hrPick = -1; hrChange(x => { x.beats.splice(i, 1); x.src = 'hand'; }); }
    else if ((k === 'ArrowLeft' || k === 'ArrowRight') && hrPick >= 0) { e.preventDefault(); const d = (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 5), i = hrPick; hrChange(x => { const lo = (x.beats[i - 1] ?? -1e9) + 20, hi = (x.beats[i + 1] ?? 1e12) - 20; x.beats[i] = Math.min(hi, Math.max(lo, x.beats[i] + d)); }); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); a.currentTime = Math.max(0, a.currentTime + (k === 'ArrowLeft' ? -2 : 2)); }
    else if (k === 'Home') { e.preventDefault(); a.currentTime = 0; hrView.t0 = 0; hrDraw(); }
    else if (k === 'Escape' && hrPick >= 0) { hrPick = -1; hrDraw(); }
}
/** the last project open (or a new one) – once; steamylib's "Add to steamyhero" waits for it too */
function hrReady() {
    hrWire();
    if (hrP) return Promise.resolve();
    return hrLoading || (hrLoading = (async () => {
        const list = await hrList();
        let id = null; try { id = localStorage.getItem('st-hero-last'); } catch (_) {}
        if (!list.some(p => p.id === id)) id = list[0]?.id;
        if (id) await hrOpen(id);
        if (!hrP) { hrP = hrNew(); hrShowRound(); await hrList(); }
        hrLoading = null;
    })());
}
async function heroEnter() {
    hrWire();
    if (typeof video === 'function') video()?.pause();   // the player's video (and the toy with it) waits while you work here
    await hrReady();
    hrRender(); hrLibRender();
}
function heroLeave() {
    if (!hrWired) return;
    hrTapEnd(false);
    hrAud().pause();
}
