'use strict';
/* 1.137.0 (research 3·5, the user's pick 1 "A card of its own"): "The beat" in gen's sidebar, for when the ear is wrong.
   Tap along (button or T), ½× / 2×, "Beat one is here" at the playhead, a click on every beat to check it by ear.
   What you set becomes Beat's beat grid (`ext_beats` + `beat_ai`, the same door as the beat finder), kept in the script as
   `beat_mine` = [bpm, beat one in ms]; "back to what it heard" puts the heard grid back. edit's grid note says "set by you". */
let tpTaps = [], tpWas = null, tpClickOn = false, tpAc = null, tpNext = 0, tpFor = null;
const tpOk = p => !!p && !p.bar && !oldScript(cur) && (p.shape || 'rhythm') === 'rhythm';
/** the tempo Beat heard: the beat finder's grid, else the sound check's */
function tpHeard(c = cur) {
    const was = c?.tpWas || null, b = was ? was.ext_beats : (c?.auto?.beat_mine ? null : c?.auto?.ext_beats);
    if (b?.length >= 8) { const g = b.slice(1).map((t, i) => t - b[i]).sort((x, y) => x - y); return Math.round(60000 / g[g.length >> 1]); }
    return c?.sndCheck?.bpm ? Math.round(c.sndCheck.bpm) : 0;
}
const tpMine = (p = cur?.auto) => Array.isArray(p?.beat_mine) && p.beat_mine[0] > 0 ? p.beat_mine : null;
function tpRender() {
    const sec = $('#tp-sec'); if (!sec) return;
    const p = cur?.auto, on = tpOk(p); sec.classList.toggle('hidden', !on); if (!on) return;
    const m = tpMine(p), heard = tpHeard(), bpm = m ? Math.round(m[0]) : heard;
    $('#tp-bpm').textContent = bpm || '–';
    const say = $('#tp-say'); say.textContent = m ? 'set by you' : bpm ? 'heard in the song' : 'tap along…'; say.classList.toggle('me', !!m);
    $('#tp-e').textContent = bpm ? `${bpm} BPM` : '';
    $('#tp-dots').innerHTML = [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i < tpTaps.length ? 'on' : ''}"></i>`).join('');
    const one = $('#tp-one'); one.classList.toggle('on', !!m); one.textContent = m ? `Beat one · ${fmt(m[1] / 1000)}` : 'Beat one is here';
    const back = $('#tp-back'); back.classList.toggle('hidden', !m || !cur.tpWas); back.textContent = heard ? `back to what it heard · ${heard}` : 'back to what it heard';
    $('#tp-click').classList.toggle('s-on', tpClickOn);
}
/** a grid from a tempo and one beat, over the whole clip */
function tpGrid(bpm, one) {
    const gap = 60000 / bpm, dur = Math.max((video().duration || 0) * 1000, cur?.script?.duration_ms || 0, 1000);
    const out = []; for (let t = one - Math.floor(one / gap) * gap; t < dur; t += gap) out.push(Math.round(t));
    return out;
}
function tpSet(bpm, one) {
    const c = cur, p = c?.auto; if (!tpOk(p) || auFlow || inVibe) return;   // (bug hunt B32: in vibe you only watch)
    // (bug hunt F79) not while the script from before plays "to compare": the sidebar is switched off then, but the T key wasn't.
    // It rewrote the new draft behind the switch and the toy got the new line although the switch said the old one plays
    if (typeof vrOld !== 'undefined' && vrOld) { toast('The script from before plays. Switch “what plays” back to new, then tap the tempo.', 4000); return; }
    bpm = clamp(Math.round(bpm * 10) / 10, 40, 240);
    if (!c.tpWas && !tpMine(p)) c.tpWas = { ext_beats: p.ext_beats || [], beat_ai: !!p.beat_ai };
    if (one == null) one = tpMine(p)?.[1] ?? (p.ext_beats?.[0] || 0);
    p.beat_mine = [bpm, Math.round(one)]; p.ext_beats = tpGrid(bpm, one); p.beat_ai = true;
    tpRender(); autoTune();
}
function tpTap() {
    const now = performance.now(), at = video().currentTime * 1000;
    if (tpTaps.length && now - tpTaps[tpTaps.length - 1].t > 2500) tpTaps = [];
    tpTaps.push({ t: now, at }); if (tpTaps.length > 8) tpTaps.shift();
    if (tpTaps.length >= 3) {
        const g = tpTaps.slice(1).map((x, i) => x.t - tpTaps[i].t).sort((a, b) => a - b), bpm = 60000 / g[g.length >> 1];
        // beat one: the last tap on the video's clock (when it plays), else where it was
        tpSet(bpm, video().paused ? tpMine()?.[1] : at);
    } else tpRender();
}
function tpBack() {
    const c = cur, p = c?.auto; if (!p || !c.tpWas) return;
    p.ext_beats = c.tpWas.ext_beats; p.beat_ai = c.tpWas.beat_ai; delete p.beat_mine; c.tpWas = null; tpTaps = [];
    tpRender(); autoTune();
}
/** the click: one short tick on each beat of the grid while the clip plays (off by default). (1.208.0, the user: "the audio bugs out and it sounds
 *  doubled") it belongs to this clip in gen: another one, or another tab, and it's off. Each tick is ordered a moment before on the sound's own
 *  clock, so it lands on the beat (before it came up to 30 ms early or a picture late, which sounded like an echo) */
function tpTick() {
    if (cur !== tpFor || inVibe || !$('#v-fun')?.classList.contains('on')) { tpClickOn = false; tpNext = 0; tpRender(); return; }
    const v = video(), b = cur?.auto?.ext_beats; if (!b?.length || v.paused || v.seeking) { tpNext = 0; return; }
    const now = v.currentTime * 1000, rate = v.playbackRate || 1; if (!tpNext || now < tpNext - 1000 || now > tpNext + 1000) tpNext = now;   // (just started, or it jumped)
    let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m] < tpNext) lo = m + 1; else hi = m; }
    for (; lo < b.length && b[lo] < now + 150 * rate; lo++) {
        tpNext = b[lo] + 1; if (b[lo] < now) continue;
        try {
            tpAc = tpAc || new AudioContext(); const o = tpAc.createOscillator(), g = tpAc.createGain(), n = Math.max(tpAc.currentTime, tpAc.currentTime + (b[lo] - now) / 1000 / rate - (tpAc.outputLatency || 0));
            o.frequency.value = 1600; g.gain.setValueAtTime(.25, n); g.gain.exponentialRampToValueAtTime(.001, n + .05);
            o.connect(g).connect(tpAc.destination); o.start(n); o.stop(n + .06);
        } catch (_) {}
    }
    tpNext = Math.max(tpNext, now);
}
function bindTempo() {
    const sec = $('#fun-studio'); if (!sec) return;   // (its parts are rows of the one list)
    sec.addEventListener('click', e => {
        const b = e.target.closest('[data-tp]'); if (!b) return; e.preventDefault();
        const w = b.dataset.tp, m = tpMine(), bpm = m?.[0] || tpHeard();
        if (w === 'tap') tpTap();
        else if (w === 'half' && bpm) tpSet(bpm / 2);
        else if (w === 'dbl' && bpm) tpSet(bpm * 2);
        else if (w === 'one') { if (bpm) tpSet(bpm, video().currentTime * 1000); else toast('Tap along first, so steamytoy knows the tempo.', 4000); }
        else if (w === 'back') tpBack();
        else if (w === 'click') { tpClickOn = !tpClickOn; tpFor = cur; tpNext = 0; tpRender(); }
    });
    addEventListener('keydown', e => {
        if (e.key.toLowerCase() !== 't' || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
        if (e.target.closest?.('input, textarea, [contenteditable]') || !$('#v-fun')?.classList.contains('on') || $('#tp-sec')?.classList.contains('hidden')) return;
        if (inVibe) return;   // (bug hunt B32: gen's page is vibe's too, and three T's there rewrote the script)
        e.preventDefault(); tpTap();
    });
    everyFrame(() => tpClickOn, tpTick);
}
bindTempo();
