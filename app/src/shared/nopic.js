'use strict';
/* 1.194.0 (TODO 279) a clip without a picture says why (the user: "we should give clips that still load their thumbnails a loading sign that fits our
   design", then "actually, i dont think it's loading at all"; the mockup `tiles without a picture (2026-12-26)`: yes).
   wait · work = its picture is on its way · fix · fixing = can't be opened, FFmpeg can repack it (cmd/repair.rs) · dead · format · gone = no way here ·
   none = no picture, but nothing says it's broken. The looks: nopic.css. Asked and filled by queueThumbs in lib-list.js. */
const npWhy = new Map();      // the video's key → { state, why }: what came out, in this session
let npNow = '';               // the one whose picture is being made
const NP_DOTS = '<i class="np-dots"><b></b><b></b><b></b></i>', NP_GO = '<span class="s-btn np-go" role="button">Repair it</span>';
const NP_WORD = { fix: 'Can’t be played', dead: 'This file is damaged', format: 'Can’t be played', gone: 'Not there right now', none: 'No picture' };
const npOff = s => s === 'fix' || s === 'fixing' || s === 'dead' || s === 'format' || s === 'gone';
/** what a row without a picture is, or null */
function npOf(r) { return !T || !r?.video_path || r.thumb_path && !npOff(npWhy.get(r.key)?.state) ? null : npWhy.get(r.key) || { state: npNow === r.key ? 'work' : 'wait', why: '' }; }
/** the sign in the picture's place */
function npSign(r) {
    const n = npOf(r); if (!n) return ''; const s = n.state;
    return `<span class="np">${s === 'wait' ? NP_DOTS : s === 'work' || s === 'fixing' ? `${NP_DOTS}<em class="np-w">${s === 'work' ? 'making its picture' : 'repairing…'}</em>`
        : `<span class="np-sign"><svg class="i np-ic"><use href="#i-film"/></svg></span><b class="np-t">${NP_WORD[s]}</b>${s === 'fix' ? NP_GO : ''}`}</span>`;
}
/** the line under the name */
function npLine(r) { const n = npOf(r); return n && npOff(n.state) ? `<span class="np-why"><span>${esc(n.why)}</span>${n.state === 'fix' ? NP_GO : ''}</span>` : ''; }
/** the tile says it too, for the looks around the picture */
function npMark(t, r) { const n = npOf(r); if (n) t.dataset.np = n.state; else delete t.dataset.np; }
/** this clip's tile is drawn again, nothing else */
function npPaint(key) {
    const rows = lib.filter(r => r.key === key); if (!rows.length) return; const by = new Map(rows.map(r => [r.id, r]));
    for (const r of rows) for (const t of $$(`#grid .tile[data-id="${r.id}"]`)) if (t.firstChild) ltFill(t, by);
}
/** the window got no picture out of it: why? `failed` = it couldn't even open it */
async function npAsk(r, failed) {
    let x; try { x = await invoke('video_why', { path: r.video_path, failed }); } catch (_) { x = { state: 'none', why: '' }; }
    if (npWhy.get(r.key)?.state !== 'fixing') npWhy.set(r.key, x); return x;
}

/** "Repair it": the same picture and sound in a real mp4; the old file goes into the recycle bin */
async function npRepair(key) {
    const was = npWhy.get(key), r = lib.find(x => x.key === key); if (!r || was?.state !== 'fix') return;
    npWhy.set(key, { ...was, state: 'fixing' }); npPaint(key); npStage();
    let d; try { d = await invoke('video_repair', { key }); }
    catch (e) { npWhy.set(key, was); npPaint(key); npStage(); toast(`Not repaired, the file is as it was. ${e}`, 7000); return; }
    lib.filter(x => x.key === key).forEach(x => x.duration = 0);
    const ok = await makeThumb(lib.find(x => x.key === key) || r);
    if (ok === 'bad') {   // (repacked fine, but this PC's window still can't show it: then the old file comes back)
        try { await invoke('video_repair_undo', { key }); npWhy.set(key, { state: 'format', why: 'Repairing it didn’t help' }); } catch (e) { npWhy.delete(key); fail(e); }
        npPaint(key); npStage(); return;
    }
    if (ok) npWhy.delete(key); else npWhy.set(key, { state: 'none', why: '' });
    npPaint(key); npReopen(key);
    toastDo(`<b>Repaired.</b>&nbsp;${d.aside ? 'The old file is beside it, its name ends with .old.' : 'The old file is in the recycle bin.'}`, 'Undo', () => npUndo(key, was));
}
async function npUndo(key, was) {
    if (cur?.info?.key === key) { const v = video(); v.pause(); }
    try { await invoke('video_repair_undo', { key }); } catch (e) { toast(String(e), 6000); return; }
    lib.filter(x => x.key === key).forEach(x => { x.thumb_path = ''; x.duration = 0; });
    npWhy.set(key, was); npPaint(key); npReopen(key); toast('Undone. The file is as it was.', 3000);
}

// ------------------------------------------------------------------ the opened clip says the same
const npOpen = key => cur?.info?.key === key;
/** the clip on the stage, opened again where you are: it plays now (or again not) */
function npReopen(key) { if (npOpen(key) && cur.info.id != null) openVideo({ id: cur.info.id, stay: true }).catch(() => {}); }
/** the words on the dark picture, for the clip that couldn't be opened (player.js). false = nothing better to say than before */
async function npStage(fresh) {
    const key = cur?.info?.key, r = lib.find(x => x.key === key), box = $('#stage-msg'); if (!r || !fresh && !box.querySelector('.np-stage')) return;
    let n = npWhy.get(key); if (!n || n.state === 'none') { n = await npAsk(r, true); npPaint(key); }
    if (!npOpen(key) || box.classList.contains('hidden') || !npOff(n.state)) return;
    $('#v-fun').classList.add('np-bad');   // (gen's cards lay over it: a script has to wait until the clip plays)
    box.innerHTML = `<div class="drop np-stage" data-np="${n.state}"><div class="s-title-sm">${n.state === 'fixing' ? NP_WORD.fix : NP_WORD[n.state]}</div><div class="muted">${esc(n.why)}</div>${
        n.state === 'fix' ? '<div class="np-stage-go"><button class="s-btn np-go">Repair it</button></div>' : n.state === 'fixing' ? `<div class="np-stage-go">${NP_DOTS}<em class="np-w">repairing…</em></div>` : ''}</div>`;
    const b = box.querySelector('button.np-go'); if (b) b.onclick = e => { e.stopPropagation(); npRepair(key); };
}
