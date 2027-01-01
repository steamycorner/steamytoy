'use strict';
/* 01 steamyvibe – patterns, sound mode, the pattern editors, shortcuts */

// ------------------------------------------------------------------ 01 steamyvibe
// 1.9.0: it works without a toy too. Start is then a preview: the window moves the live output, nothing is sent. When a toy
// connects, the engine stops whatever runs (engine.rs tick) – a toy never starts by itself.
const noToy = () => toy?.state !== 'connected';
let vPick = null; try { vPick = localStorage.getItem('st-vkind'); } catch (_) {}
/** vibrator or stroker: the toy's kind – without one your pick, else the kind of the toy you used last */
const vKind = () => toyKind() || vPick || Object.values(S?.toys || {}).sort((a, b) => b.last_connected - a.last_connected)[0]?.kind || 'vibrate';
let pvwT0 = 0, pvwEndT0 = -1;
const pvwRand = n => { const x = Math.sin(n * 127.1 + pvwT0 % 997) * 43758.5; return x - Math.floor(x); };
/** the preview's output `el` ms after Start, 0 … 1 – null: it's over (same rules as manual_value / tick_pattern_position) */
function previewAt(el) {
    const tr = vibeRunning === 'ui' ? null : S.triggers.find(t => t.id === vibeRunning), stroke = vKind() === 'stroke';
    const name = tr ? (stroke ? tr.stroke_pattern || 'Steady' : tr.pattern) : playName(), p = S.patterns.find(q => q.name === name && isStrokePat(q) === stroke);
    if (!p || (!tr && S.vibe.session_min && el > S.vibe.session_min * 60000)) return null;
    if (stroke) {
        const t = el * (.25 + .75 * (S.vibe.stroke_tempo ?? 100) / 100), sm = S.vibe.stroke_smooth ?? .5, len = p.points.at(-1)?.[0];
        if (!len) { const k = Math.floor(t / 600); return pvwRand(k) + (pvwRand(k + 1) - pvwRand(k)) * easeF(t / 600 - k, sm); }
        return p.looped === false && t > len ? null : evalStroke(p.points, t % len, sm) / 100;
    }
    const k = Math.floor(el / Math.max(20, p.step_ms)), n = p.steps.length;
    if (!n || (p.looped === false && k >= n && name !== 'Random')) return null;
    const raw = name === 'Random' ? .15 + pvwRand(k) * .85 : p.steps[k % n] / 100;
    return raw * (tr?.level || S.vibe.intensity) / 100 * (S.vibe.ramp_ms ? Math.min(1, el / S.vibe.ramp_ms) : 1);
}
function previewTick() {
    if (!S || !noToy() || audioOn) return;
    let v = 0;
    if (vibeRunning) { v = previewAt(performance.now() - pvwT0); if (v == null) { v = 0; if (pvwEndT0 !== pvwT0) { pvwEndT0 = pvwT0; invoke('vibe_stop').catch(() => {}); } } }   // (bug hunt F85: asked once per preview, not 20 times a second)
    if (v || meterVals.some(x => x)) pushMeter(v, vKind(), vibeRunning ? vibeRunning : '', vKind() === 'stroke' ? 60 : 0);
}
function bindVibe() {
    $('#vb-start').onclick = () => {
        if (soundMode()) { audioOn ? invoke('audio_stop') : startSound(); return; }
        if (vibeRunning) invoke('vibe_stop'); else invoke('vibe_start', { pattern: playName() });
    };
    $$('#vb-mode button').forEach(b => b.onclick = () => {
        const m = b.dataset.m;
        if ((S.vibe.mode || 'patterns') === m) return;
        if (m === 'sound' && vibeRunning) invoke('vibe_stop');
        if (m !== 'sound' && audioOn) invoke('audio_stop');
        S.vibe.mode = m; save(); renderVibe();
    });
    bindSound();
    const bindR = (id, apply) => $(id).addEventListener('input', e => { apply(+e.target.value); save(); renderVibe(); renderToy(); });
    bindR('#vb-int', v => { if (vKind() === 'stroke') S.vibe.stroke_tempo = v; else S.vibe.intensity = v; });
    bindR('#vb-smooth', v => { S.vibe.stroke_smooth = v / 100; drawSed(); });
    bindR('#vb-cap', v => { const t = tset(); if (vKind() === 'stroke') t.speed_limit = v / 100; else t.max_vibe = v / 100; });
    bindR('#vb-lo', v => { const t = tset(); t.stroke_min = Math.min(v, t.stroke_max - 5); });
    bindR('#vb-hi', v => { const t = tset(); t.stroke_max = Math.max(v, t.stroke_min + 5); });
    // two handles on one track: the one nearer to the click moves (both inputs overlap)
    $('#vb-range').addEventListener('pointerdown', e => {
        if (e.target.tagName === 'INPUT') return;
        const r = e.currentTarget.getBoundingClientRect(), v = (e.clientX - r.left) / r.width * 100, t = tset();
        if (Math.abs(v - t.stroke_min) < Math.abs(v - t.stroke_max)) t.stroke_min = Math.min(Math.round(v), t.stroke_max - 5);
        else t.stroke_max = Math.max(Math.round(v), t.stroke_min + 5);
        save(); renderVibe(); renderToy();
    });
    bindR('#vb-ramp', v => S.vibe.ramp_ms = v);
    bindR('#vb-sess', v => S.vibe.session_min = v);
    $('#tr-add').onclick = () => {
        const t = { id: 't' + Date.now(), key: '', action: 'hold', pattern: S.vibe.pattern, stroke_pattern: S.vibe.stroke_pattern || 'Steady', level: 0 };
        S.triggers.push(t); openTrig = t.id; save(); renderTriggers(); startCapture(t.id);
    };
    // editor
    const steps = [50, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];
    $('#ed-step').innerHTML = steps.map(s => `<option value="${s}">${s} ms</option>`).join('');
    $('#ed-count').innerHTML = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48].map(s => `<option value="${s}">${s}</option>`).join('');
    // every change in the editor is saved right away (and a running pattern picks it up live)
    $('#ed-step').onchange = e => { edit.step_ms = +e.target.value; commitEdit(); };
    $('#ed-count').onchange = e => {
        const n = +e.target.value, old = edit.steps;
        edit.steps = Array.from({ length: n }, (_, i) => old[Math.floor(i * old.length / n)] ?? 50);
        drawBars(); commitEdit();
    };
    $('#ed-loop').onclick = e => { e.preventDefault(); edit.looped = !edit.looped; $('#ed-loop').classList.toggle('s-on', edit.looped); commitEdit(); };
    $('#ed-name').addEventListener('change', renamePattern);
    $('#ed-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#ed-new').onclick = duplicatePattern;
    $('#ed-reset').onclick = () => {
        const d = BUILTIN.find(b => b[0] === editOrig);
        if (!d) return;
        edit.step_ms = d[1]; edit.steps = [...d[2]]; edit.looped = true;
        commitEdit(); renderEditor(); toast(`${editOrig} reset to its original steps`);
    };
    $('#ed-del').onclick = () => {
        if (edit.builtin) return;
        S.patterns = S.patterns.filter(p => !(p.name === editOrig && isVibePat(p)));
        S.triggers.forEach(t => { if (t.pattern === editOrig) t.pattern = 'Steady'; });
        S.vibe.pattern = 'Steady'; save(); renderPatterns(); renderEditor(); renderTriggers();
        if (vibeRunning && vibeRunning !== 'ui') invoke('vibe_stop').catch(() => {});   // (bug hunt F85: a key's pattern that was just deleted doesn't play on)
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.pattern }).catch(() => {});
    };
    const bars = $('#bars');
    let drawing = false;
    const paint = e => {
        if (edit.name === 'Random') return;
        const r = bars.getBoundingClientRect();
        const x = clamp((e.clientX - r.left - 10) / (r.width - 20), 0, .9999);
        const y = clamp(1 - (e.clientY - r.top - 10) / (r.height - 20), 0, 1);
        edit.steps[Math.floor(x * edit.steps.length)] = Math.round(y * 20) * 5;
        drawBars();
    };
    bars.addEventListener('pointerdown', e => { drawing = true; bars.setPointerCapture(e.pointerId); paint(e); });
    bars.addEventListener('pointermove', e => { if (drawing) paint(e); });
    bars.addEventListener('pointerup', () => { if (drawing) commitEdit(); drawing = false; });
    $$('.vkind').forEach(s => s.onclick = e => {
        const k = e.target.dataset.k; if (!k || k === vKind()) return;
        vPick = k; try { localStorage.setItem('st-vkind', k); } catch (_) {}
        pvwT0 = pvStart = performance.now(); renderVibe(); renderTriggers(); requestAnimationFrame(drawSed);
    });
    $$('.ed-big').forEach(b => b.onclick = () => edBig(!edIsBig()));
    $$('#patterns, #spatterns').forEach(el => { el.addEventListener('dblclick', e => { if (e.target.closest('.pat[data-n]')) edBig(true); }); el.addEventListener('click', e => { if (e.target.closest('.add')) edBig(true); }, true); });
    if ($('#v-vibe').classList.contains('glow')) edBig(false); else edBig(edIsBig(), true);   // (1.50.0: on the glow page the editor opens only from Edit)
    setInterval(previewTick, 50);
    // meter canvas
    everyFrame(meterWant, drawMeter);
    bindGlow();
}

// ---- 1.50.0 "The glow" (Fable's pick A, steamyvibe-rework-concepts.html card A + steamyvibe-glow-stroker.html; the user: "perfect, go.").
// The heart in the middle follows the toy exactly as drawNow sees it: a vibrator's circle grows and lights up with the strength right now,
// a stroker's ring sits where the toy is on its track, a trail behind it. Limits, triggers and the session timer open as panels, one at a time.
let vgOpen = '', vgEcho = 0, vgEchoT = 0;
const vgEdLabel = () => { if (S && !$('#v-vibe').classList.contains('edbig')) $$('.ed-big').forEach(b => b.textContent = `Edit “${playName() || 'this pattern'}”`); };   // (1.50.1: it said the old pattern after a click)
const vgY = f => `calc(22px + (100% - 44px) * ${f.toFixed(3)})`;   // a place on the track (0 top … 1 bottom), the ring's half kept inside
function vgShow(n, moving) {
    const box = $('#vglow'); if (!box) return;
    box.classList.toggle('idle', !moving);
    if (n.kind === 'stroke') {
        const pos = Math.max(0, Math.min(1, n.v)), dot = $('#vg-dot'), tr = $('#vg-trail');
        dot.style.top = vgY(1 - pos);
        const ar = $('#vg-dir'); ar.textContent = moving ? (n.dir > 0 ? '↑' : '↓') : ''; ar.style.top = vgY(1 - pos);
        const len = moving ? .45 : 0, top = 1 - pos;   // the trail: where it came from
        const a = n.dir > 0 ? top : Math.max(0, top - len), h = n.dir > 0 ? Math.min(len, 1 - top) : Math.min(len, top);
        tr.style.top = vgY(a); tr.style.height = `calc((100% - 44px) * ${h.toFixed(3)})`;
        tr.classList.toggle('up', n.dir < 0);   // (the trail is brightest at the ring and fades away from it – 1.50.1, the user's arrow at its hard end)
    } else {
        // 1.50.1 (the user: "look how the stroker is moving, the ball should also have the same effect"): a trail for the circle too –
        // an afterglow that stays at the biggest size it just had and sinks back slowly, like the stroker's trail behind its ring
        const orb = $('#vg-orb'), now = performance.now(), dt = Math.min(80, now - (vgEchoT || now)), v = moving ? Math.min(1, n.v) : 0; vgEchoT = now;
        vgEcho = moving ? Math.max(v, vgEcho - dt / 900) : 0;
        orb.style.setProperty('--lv', v.toFixed(3)); orb.style.setProperty('--tr', vgEcho.toFixed(3));
    }
}
function vgText(num, say, moving) {
    const stroke = vKind() === 'stroke';
    if (!moving) { num = stroke ? '0' : String(soundMode() ? 0 : S.vibe.intensity); say = 'stopped'; }
    else num = String(num).replace(/\s*%$/, '');
    $('#vg-num').innerHTML = `${esc(num)}<small>${stroke ? ' strokes / min' : ' %'}</small>`;
    $('#vg-say').textContent = say;
}
/** the three buttons' words: what's set, so you don't have to open them */
function vgLabels() {
    if (!S || !$('#vg-lim')) return;
    const t = tset(), stroke = vKind() === 'stroke';
    $('#vg-lim').textContent = stroke ? `Limits · range ${Math.round(t.stroke_min)}–${Math.round(t.stroke_max)} %` : `Limits · max ${Math.round((t.max_vibe ?? 1) * 100)} %`;
    $('#vg-trig').textContent = `Triggers · ${(S.triggers || []).length}`;
    $('#vg-timer').textContent = `Session timer · ${S.vibe.session_min ? S.vibe.session_min + ' min' : 'off'}`;
    // the top and bottom of your range on the stroker's track
    if (stroke) { const hi = Math.round(t.stroke_max), lo = Math.round(t.stroke_min);
        $('#vg-mtop').textContent = `top of your range · ${hi} %`; $('#vg-mtop').style.top = vgY(1 - hi / 100);
        $('#vg-mbot').textContent = `bottom of your range · ${lo} %`; $('#vg-mbot').style.top = vgY(1 - lo / 100); }
    $$('#vglow [data-vg]').forEach(b => b.classList.toggle('on', b.dataset.vg === vgOpen));
}
function vgPanel(which) {
    vgOpen = vgOpen === which ? '' : which;
    const box = $('#v-vibe'); box.dataset.vg = vgOpen;
    const p = vgOpen === 'trig' ? $('#v-vibe > .vtrig') : vgOpen ? $('#v-vibe > .vleft') : null, g = $('#vglow');
    const r = $('#vglow .vg-r');   // (under the three buttons, so they stay clickable)
    if (p && g && r) { const top = g.offsetTop + r.offsetTop + r.offsetHeight + 8; p.style.top = `${top}px`; p.style.maxHeight = `${Math.max(200, g.offsetTop + g.offsetHeight + 160 - top)}px`; }
    if (vgOpen && edIsBig()) edBig(false);
    vgLabels();
}
function bindGlow() {
    $$('#vglow [data-vg]').forEach(b => b.onclick = e => { e.stopPropagation(); vgPanel(b.dataset.vg); });
    for (const p of $$('#v-vibe > .vleft, #v-vibe > .vtrig')) {
        const x = document.createElement('button'); x.className = 'vg-x'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
        x.onclick = () => vgPanel(vgOpen); p.prepend(x);
    }
    document.addEventListener('pointerdown', e => {
        if (!vgOpen || e.target.closest('#v-vibe > .vleft, #v-vibe > .vtrig, #vglow [data-vg], .pop, .modal, #ask-pop')) return;
        vgPanel(vgOpen);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && vgOpen && $('#v-vibe').classList.contains('on')) vgPanel(vgOpen); });
}

/** the pattern editor, small or big (user: "I think the Pattern editor takes way too much space … but give the ability to also make larger") */
const edIsBig = () => { try { return localStorage.getItem('st-edbig') === '1'; } catch (_) { return false; } };
function edBig(on, quiet) {
    if (!quiet) try { localStorage.setItem('st-edbig', on ? '1' : '0'); } catch (_) {}
    $('#v-vibe').classList.toggle('edbig', on);
    $$('.ed-big').forEach(b => b.textContent = on ? 'Close the editor' : $('#v-vibe').classList.contains('glow') && S ? `Edit “${playName() || 'this pattern'}”` : 'Edit this pattern');
    if (on && vgOpen) vgPanel(vgOpen);
    requestAnimationFrame(drawSed);
}
function renderVibe() {
    if (!S) return;
    const kind = vKind(), t = tset(), box = $('#v-vibe');
    box.dataset.toy = kind; box.classList.toggle('notoy', !toyName());
    $$('.vkind button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    const v = kind === 'stroke' ? (S.vibe.stroke_tempo ?? 100) : S.vibe.intensity;
    $('#vb-title').textContent = kind === 'stroke' ? 'Tempo' : 'Strength';
    $('#vb-int').setAttribute('aria-label', kind === 'stroke' ? 'Tempo' : 'Strength');
    $('#vs-name').textContent = shortName(toyName()) || 'Your toy';
    renderStopWays(); $('#v-vibe').dataset.toy = kind;
    const lo = Math.round(t.stroke_min), hi = Math.round(t.stroke_max);
    $('#vb-lo').value = lo; $('#vb-hi').value = hi;
    $('#vb-dsel').style.left = lo + '%'; $('#vb-dsel').style.right = (100 - hi) + '%';
    $('#vb-range-v').textContent = `${lo} – ${hi}`;
    const sm = Math.round((S.vibe.stroke_smooth ?? .5) * 100);
    setRange($('#vb-smooth'), sm); $('#vb-smooth-v').textContent = sm < 10 ? 'sharp' : sm < 45 ? 'light' : sm < 80 ? 'medium' : 'very smooth';
    tipHelp($('#vb-title'), kind === 'stroke' ? '100 %: the pattern plays as drawn. Lower: slower.' : '');
    $('#ed-hint').textContent = kind === 'stroke' ? 'bar height = position of the stroker · draw with the mouse' : 'bar height = strength · draw with the mouse';
    setRange($('#vb-int'), v);
    const cap = kind === 'stroke' ? Math.round(t.speed_limit * 100) : Math.round(t.max_vibe * 100);
    $('#vb-cap-l').textContent = kind === 'stroke' ? 'Speed limit' : 'Max vibration';
    setRange($('#vb-cap'), cap); $('#vb-cap-v').textContent = cap + ' %';
    setRange($('#vb-ramp'), S.vibe.ramp_ms); $('#vb-ramp-v').textContent = S.vibe.ramp_ms ? (S.vibe.ramp_ms / 1000).toFixed(1) + ' s' : 'off';
    setRange($('#vb-sess'), S.vibe.session_min); $('#vb-sess-v').textContent = S.vibe.session_min ? S.vibe.session_min + ' min' : 'off';
    const sm2 = soundMode();
    document.getElementById('app').dataset.vmode = sm2 ? 'sound' : 'patterns';
    $$('#vb-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === (sm2 ? 'sound' : 'patterns')));
    if (sm2) { $('#vb-title').textContent = 'Sound'; renderSound(); }
    else $('#g-num').textContent = v;
    renderVibeState();
    vgLabels(); if (!vNow.raf) { vgShow(vNow, false); vgText('', '', false); }
    if (!edIsBig()) $$('.ed-big').forEach(b => b.textContent = `Edit “${playName() || 'this pattern'}”`);
}

// ------------------------------------------------------------------ sound mode (audio-reactive)
const AUDIO_DEFAULTS = { source: 'system', device: '', freq_lo: 20, freq_hi: 200, sensitivity: .5, strength: .9, smoothing: .3, beats: .5 };
const soundMode = () => S?.vibe?.mode === 'sound';
const aud = () => (S.audio = { ...AUDIO_DEFAULTS, ...(S.audio || {}) });
async function startSound() {
    $('#snd-hint').textContent = 'Opening the audio device…';
    try { await invoke('audio_start', { params: aud() }); }
    catch (e) { $('#snd-hint').innerHTML = `<span class="err-t">●</span> ${esc(e?.message || e)}`; toast(String(e?.message || e)); }
}
let audioParamsT = null;
function soundChanged() {
    save(); renderSound();
    clearTimeout(audioParamsT);
    audioParamsT = setTimeout(() => invoke('audio_params', { params: aud() }).catch(e => toast(String(e))), 60);
}
function bindSound() {
    $$('#snd-src button').forEach(b => b.onclick = () => { if (aud().source === b.dataset.v) return; aud().source = b.dataset.v; aud().device = ''; soundChanged(); loadAudioDevices(); });
    // which microphone / which speaker: the list is read again whenever it's opened (headsets come and go)
    $('#snd-devsel').addEventListener('mousedown', loadAudioDevices);
    $('#snd-devsel').addEventListener('change', e => { aud().device = e.target.value; soundChanged(); });
    loadAudioDevices();
    $$('#snd-pre button').forEach(b => b.onclick = () => { const a = aud(); a.freq_lo = +b.dataset.lo; a.freq_hi = +b.dataset.hi; soundChanged(); });
    $('#snd-flo').addEventListener('input', e => {
        // (bug hunt F57) From ends at 3200 Hz, so To (at most 4000) always has room above it: before, From at the top gave a
        // band with nothing in it and the toy stood still with sound mode on
        const a = aud(); a.freq_lo = Math.min(3200, Math.round(hzFromSlider(+e.target.value)));
        if (a.freq_hi < a.freq_lo * 1.25) a.freq_hi = Math.min(4000, Math.round(a.freq_lo * 1.25));
        soundChanged();
    });
    $('#snd-fhi').addEventListener('input', e => {
        const a = aud(); a.freq_hi = Math.round(hzFromSlider(+e.target.value));
        if (a.freq_lo > a.freq_hi / 1.25) a.freq_lo = Math.max(20, Math.round(a.freq_hi / 1.25));
        soundChanged();
    });
    const map = { '#snd-sens': 'sensitivity', '#snd-str': 'strength', '#snd-smooth': 'smoothing', '#snd-beats': 'beats' };
    Object.entries(map).forEach(([id, k]) => $(id).addEventListener('input', e => { aud()[k] = +e.target.value / 100; soundChanged(); }));
}
let audioDevs = { mic: null, list: [] };
async function loadAudioDevices() {
    const mic = aud().source === 'mic';
    try { audioDevs = { mic, list: await invoke('audio_devices', { mic }) || [] }; } catch (e) { audioDevs = { mic, list: [] }; }
    renderAudioDevices();
}
function renderAudioDevices() {
    const sel = $('#snd-devsel'), a = aud(), mic = a.source === 'mic';
    if (audioDevs.mic !== mic) return;
    const def = audioDevs.list.find(d => d.default);
    const known = audioDevs.list.some(d => d.id === a.device);
    const opts = [`<option value="">Windows default${def ? ' – ' + esc(def.name) : ''}</option>`]
        .concat(audioDevs.list.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`));
    if (a.device && !known) opts.push(`<option value="${esc(a.device)}">Not connected – uses the default</option>`);
    sel.innerHTML = opts.join('');
    sel.value = a.device || '';
}
function renderSound() {
    if (!S) return;
    const a = aud();
    $$('#snd-src button').forEach(b => b.classList.toggle('on', b.dataset.v === a.source));
    setRange($('#snd-flo'), Math.round(sliderFromHz(a.freq_lo))); $('#snd-flo-v').textContent = fmtHz(a.freq_lo);
    setRange($('#snd-fhi'), Math.round(sliderFromHz(a.freq_hi))); $('#snd-fhi-v').textContent = fmtHz(a.freq_hi);
    $('#snd-freq-v').textContent = `${fmtHz(a.freq_lo)} – ${fmtHz(a.freq_hi)}`;
    $$('#snd-pre button').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - a.freq_lo) < 1 && Math.abs(+b.dataset.hi - a.freq_hi) < 1));
    const pc = x => Math.round(x * 100);
    setRange($('#snd-sens'), pc(a.sensitivity)); $('#snd-sens-v').textContent = pc(a.sensitivity) + ' %';
    setRange($('#snd-str'), pc(a.strength)); $('#snd-str-v').textContent = pc(a.strength) + ' %';
    setRange($('#snd-smooth'), pc(a.smoothing)); $('#snd-smooth-v').textContent = a.smoothing < .2 ? 'at once' : a.smoothing < .5 ? 'quick' : a.smoothing < .8 ? 'slow' : 'very slow';
    setRange($('#snd-beats'), pc(a.beats)); $('#snd-beats-v').textContent = a.beats < .25 ? 'only clear ones' : a.beats < .6 ? 'most' : a.beats < .85 ? 'many' : 'every little one';
    $('#snd-dev').textContent = audioOn ? `listening · ${audioDev}` : 'not listening';
    if (audioOn) $('#snd-hint').textContent = vKind() === 'stroke' ? 'One stroke per beat – louder beats make longer strokes.' : 'The vibration follows how loud the pink frequencies are.';
    else if (!/err-t|Opening/.test($('#snd-hint').innerHTML)) $('#snd-hint').textContent = "Press Start, then play something. The volume doesn't matter – steamytoy adapts to it.";
    const spec = $('#snd-spec');
    if (spec.children.length !== BANDS.length) {
        spec.innerHTML = BANDS.map(b => `<i><b></b><span>${fmtHz(b[0])}</span></i>`).join('');
        sndPeak = -60;
    }
    const used = ([x, y]) => Math.min(Math.log(y), Math.log(a.freq_hi)) - Math.max(Math.log(x), Math.log(a.freq_lo)) > 0;
    [...spec.children].forEach((el, j) => {
        el.classList.toggle('on', used(BANDS[j]));
        if (!audioOn) el.firstChild.style.transform = 'scaleY(.04)';
    });
}
let sndPeak = -60, sndBeat = 0, sndBeatT = null;
function onAudioLevel(e) {
    if (!soundMode() || !audioOn) return;
    // bars: dB relative to the loudest band lately (slowly fading), 45 dB tall
    const mx = Math.max(...e.bands);
    sndPeak = Math.max(mx, sndPeak - 0.15);
    const spec = $('#snd-spec');
    [...spec.children].forEach((el, j) => {
        el.firstChild.style.transform = `scaleY(${Math.max(.03, Math.min(1, (e.bands[j] - (sndPeak - 45)) / 45)).toFixed(3)})`;
    });
    if (e.beat !== sndBeat) {
        sndBeat = e.beat; spec.classList.add('beat');
        clearTimeout(sndBeatT); sndBeatT = setTimeout(() => spec.classList.remove('beat'), 90);
    }
    if (noToy()) pushMeter(e.level, 'vibrate', 'sound');
}
function renderVibeState() {
    $('#vb-note').classList.toggle('hidden', !noToy());
    if (soundMode()) {
        $('#vb-start').classList.toggle('is-stop', !!audioOn); $('#vb-start').innerHTML = audioOn ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start listening`;
        return;
    }
    const running = !!vibeRunning;
    $('#vb-start').classList.toggle('is-stop', running); $('#vb-start').innerHTML = running ? `${icon('i-stop')}Stop` : `${icon('i-play')}${noToy() ? 'Preview' : 'Start'}`;
}

// ------------------------------------------------------------------ pattern types
const isVibePat = p => p.kind !== 'stroke';
const isStrokePat = p => p.kind === 'stroke';
const strokePats = () => S.patterns.filter(isStrokePat);
const playName = () => vKind() === 'stroke' ? S.vibe.stroke_pattern : S.vibe.pattern;

// The built-in stroke patterns as shipped (for "Reset"). Same as builtin_patterns() in store.rs.
const STROKE_BUILTIN = (() => {
    const edging = [[0, 0]]; let t = 0;
    [1200, 1000, 850, 700, 600, 500, 420, 360, 320, 300].forEach((d, i) => { t += d; edging.push([t, i % 2 === 0 ? 100 : 0]); });
    edging.push([t + 3000, 0], [t + 4200, 0]);
    return {
        'Steady': [[0, 0], [550, 100], [1100, 0]],
        'Slow tease': [[0, 10], [1500, 60], [2600, 25], [4200, 100], [5800, 10]],
        'Wave': [[0, 50], [400, 65], [800, 35], [1250, 80], [1700, 20], [2200, 100], [2700, 0], [3150, 80], [3600, 20], [4000, 65], [4400, 35], [4800, 50]],
        'Flicks': [[0, 100], [160, 72], [320, 100], [480, 72], [640, 100], [800, 72], [960, 100], [1700, 30], [2400, 100]],
        'Edging': edging,
        'Bounce': [[0, 0], [220, 30], [440, 0], [660, 30], [880, 0], [1100, 30], [1320, 0], [1900, 100], [2500, 0]],
        'Random': [],
    };
})();
// smoothness: eased ends on longer moves (same curve as ease_points in engine.rs)
const easeF = (f, s) => (1 - s) * f + s * (1 - Math.cos(Math.PI * f)) / 2;
function evalStroke(pts, t, s) {
    if (!pts.length) return 50;
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 0; i + 1 < pts.length; i++) {
        const [t0, p0] = pts[i], [t1, p1] = pts[i + 1];
        if (t <= t1) {
            const f = (t - t0) / Math.max(1, t1 - t0);
            return p0 + (p1 - p0) * easeF(f, (t1 - t0) >= 240 && Math.abs(p1 - p0) >= 5 ? s : 0);
        }
    }
    return pts[pts.length - 1][1];
}
function strokePath(pts, w = 100, h = 30) {
    if (!pts.length) return 'M0 18 L12 6 L25 24 L37 10 L50 26 L62 4 L75 20 L87 8 L100 16';
    const len = pts[pts.length - 1][0] || 1;
    return 'M' + pts.map(([t, p]) => `${(t / len * w).toFixed(1)},${(h - 2 - p / 100 * (h - 4)).toFixed(1)}`).join(' L');
}
function renderStrokePatterns() {
    vgEdLabel();
    if (!S) return;
    $('#spatterns').innerHTML = strokePats().map(p => `<button class="pat ${p.name === S.vibe.stroke_pattern ? 'on' : ''}" data-n="${esc(p.name)}"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${strokePath(p.points)}"/></svg><b>${esc(p.name)}</b></button>`).join('')
        + `<button class="pat add" id="spat-new">${icon('i-plus')}<b>New</b></button>`;
    $$('#spatterns .pat[data-n]').forEach(b => b.onclick = () => {
        S.vibe.stroke_pattern = b.dataset.n; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.stroke_pattern });
    });
    $('#spat-new').onclick = () => {
        let i = 1; while (strokePats().some(p => p.name === `My strokes ${i}`)) i++;
        const np = { name: `My strokes ${i}`, step_ms: 0, looped: true, steps: [], builtin: false, kind: 'stroke', points: [[0, 0], [600, 100], [1200, 0]] };
        S.patterns.push(np); S.vibe.stroke_pattern = np.name; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: np.name });
    };
}
let sedit = null, sOrig = '', sedDrag = null, sedSpan = 0, pvStart = performance.now();
function renderStrokeEditor() {
    const p = strokePats().find(x => x.name === S.vibe.stroke_pattern) || strokePats()[0];
    if (!p) return;
    sedit = JSON.parse(JSON.stringify(p)); sOrig = p.name;
    $('#sed-title').textContent = `Stroke editor · ${p.name}`;
    $('#sed-name').value = p.name;
    $('#sed-name').disabled = p.builtin;
    $('#sed-loop').classList.toggle('s-on', p.looped !== false);
    $('#sed-del').classList.toggle('hidden', p.builtin);
    $('#sed-reset').classList.toggle('hidden', !p.builtin || p.name === 'Random');
    pvStart = performance.now();
    drawSed();
}
const sedLen = () => sedit?.points?.length ? sedit.points[sedit.points.length - 1][0] : 0;
function sedGeom() {
    const svg = $('#sed'), r = svg.getBoundingClientRect(), pad = 16;
    const span = Math.max(sedLen(), 300) * 1.06; // the whole pattern, always; the last point sits on the right edge
    return { W: r.width, H: r.height, pad, span, x: t => pad + t / span * (r.width - 2 * pad), y: p => pad + (1 - p / 100) * (r.height - 2 * pad),
             t: x => (x - pad) / (r.width - 2 * pad) * span, p: y => 100 * (1 - (y - pad) / (r.height - 2 * pad)) };
}
function drawSed() {
    const svg = $('#sed');
    if (!sedit || !svg.getClientRects().length) return; // (svg elements have no offsetParent)
    const g = sedGeom(), len = sedLen();
    const lenIn = $('#sed-len');
    lenIn.disabled = sedit.name === 'Random';
    if (document.activeElement !== lenIn) lenIn.value = sedit.name === 'Random' ? '' : (len / 1000).toFixed(2).replace(/0$/, '');
    if (sedit.name === 'Random' || !sedit.points.length) {
        svg.innerHTML = `<text class="msg" x="${g.W / 2}" y="${g.H / 2}">Random: a new position and move time every time – within your range and tempo.</text>`;
        return;
    }
    let h = '';
    for (let p = 0; p <= 100; p += 25) h += `<line class="grid" x1="${g.pad}" x2="${g.W - g.pad}" y1="${g.y(p)}" y2="${g.y(p)}"/>`;
    // grid and labels thin out on long patterns, so the seconds never pile up
    const minor = g.span > 8000 ? 1000 : 250, major = g.span > 12000 ? 5000 : g.span > 6000 ? 2000 : 1000;
    for (let t = 0; t <= g.span; t += minor) {
        h += `<line class="grid" x1="${g.x(t)}" x2="${g.x(t)}" y1="${g.pad}" y2="${g.H - g.pad}" ${t % major ? 'stroke-opacity=".5"' : ''}/>`;
        if (t % major === 0) h += `<text class="lbl" x="${g.x(t) + 3}" y="${g.H - 4}">${t / 1000}s</text>`;
    }
    h += `<text class="lbl" x="2" y="${g.y(100) + 3}">top</text><text class="lbl" x="2" y="${g.y(0) + 3}">bot</text>`;
    // the path the toy travels (with smoothness)
    const s = S.vibe.stroke_smooth ?? .5, pts = sedit.points, d = [];
    for (let t = 0; t <= len; t += Math.max(5, len / 400)) d.push(`${g.x(t).toFixed(1)},${g.y(evalStroke(pts, t, s)).toFixed(1)}`);
    d.push(`${g.x(len).toFixed(1)},${g.y(pts[pts.length - 1][1]).toFixed(1)}`);
    h += `<polyline class="path" points="${d.join(' ')}"/>`;
    if (sedit.looped !== false && pts.length) h += `<line class="loopline" x1="${g.x(len)}" y1="${g.y(pts[pts.length - 1][1])}" x2="${g.x(len) + 24}" y2="${g.y(pts[0][1])}"/>`;
    h += pts.map(([t, p], i) => `<circle class="pt ${i === 0 ? 'first' : ''} ${sedDrag?.i === i ? 'drag' : ''}" data-i="${i}" cx="${g.x(t)}" cy="${g.y(p)}" r="6"/>`).join('');
    h += `<line class="ph" id="sed-ph" x1="${g.pad}" x2="${g.pad}" y1="${g.pad}" y2="${g.H - g.pad}"/>`;
    svg.innerHTML = h;
}
function commitStroke() {
    const i = S.patterns.findIndex(p => p.name === sOrig && isStrokePat(p));
    if (i < 0) return;
    S.patterns[i] = JSON.parse(JSON.stringify({ ...sedit, name: sOrig }));
    save(); renderStrokePatterns();
}
const SED_MAX_MS = 20000;
function bindStrokeEditor() {
    const svg = $('#sed');
    const snapT = t => Math.round(t / 50) * 50;
    svg.addEventListener('pointerdown', e => {
        if (!sedit || sedit.name === 'Random' || e.button !== 0) return;
        const g = sedGeom(), r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        let i = e.target.dataset?.i != null ? +e.target.dataset.i : -1;
        if (i < 0) {
            // add a point here
            const pts = sedit.points;
            const t = snapT(g.t(x)), p = Math.round(clamp(g.p(y), 0, 100));
            if (t < 50 || t > sedLen() - 50) return; // only between the first and the last point
            i = pts.findIndex(q => q[0] > t);
            if (i < 0) i = pts.length;
            if (pts.some(q => Math.abs(q[0] - t) < 50)) return;
            pts.splice(i, 0, [t, p]);
        }
        sedSpan = g.span; sedDrag = { i };
        svg.setPointerCapture(e.pointerId);
        drawSed();
    });
    svg.addEventListener('pointermove', e => {
        if (!sedDrag) return;
        const g = sedGeom(), r = svg.getBoundingClientRect(), pts = sedit.points, i = sedDrag.i;
        // first and last point stay at the start / end (up and down only) – the length is set in its own field
        const last = i === pts.length - 1;
        const lo = i === 0 ? 0 : pts[i - 1][0] + 50, hi = last ? pts[i][0] : pts[i + 1][0] - 50;
        const t = i === 0 ? 0 : last ? pts[i][0] : clamp(snapT(g.t(e.clientX - r.left)), lo, hi);
        pts[i] = [t, Math.round(clamp(g.p(e.clientY - r.top), 0, 100))];
        drawSed();
    });
    const end = () => { if (sedDrag) { sedDrag = null; commitStroke(); drawSed(); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', e => {
        const i = e.target.dataset?.i != null ? +e.target.dataset.i : -1;
        if (i <= 0 || sedit.points.length <= 2) return;
        sedit.points.splice(i, 1); commitStroke(); drawSed();
    });
    // Length: stretch or squeeze the whole pattern – the shape stays, only the time changes
    $('#sed-len').addEventListener('change', () => {
        const pts = sedit?.points, len = sedLen();
        if (!pts || pts.length < 2 || !len) return;
        const minLen = (pts.length - 1) * 50;
        const want = clamp(Math.round(parseFloat($('#sed-len').value.replace(',', '.')) * 1000) || len, Math.max(300, minLen), SED_MAX_MS);
        const f = want / len;
        let prev = -50;
        sedit.points = pts.map(([t, p], i) => {
            let nt = i === pts.length - 1 ? want : Math.round(t * f / 10) * 10;
            nt = Math.max(nt, prev + 50); prev = nt;
            return [nt, p];
        });
        commitStroke(); drawSed();
    });
    $('#sed-len').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#sed-loop').onclick = e => { e.preventDefault(); sedit.looped = sedit.looped === false; $('#sed-loop').classList.toggle('s-on', sedit.looped); commitStroke(); drawSed(); };
    $('#sed-name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    $('#sed-name').addEventListener('change', () => {
        const name = $('#sed-name').value.trim();
        if (sedit.builtin || !name || name === sOrig) { $('#sed-name').value = sOrig; return; }
        if (strokePats().some(p => p.name === name)) { toast('A stroke pattern with that name already exists.'); $('#sed-name').value = sOrig; return; }
        const i = S.patterns.findIndex(p => p.name === sOrig && isStrokePat(p));
        S.patterns[i].name = name;
        S.triggers.forEach(t => { if (t.stroke_pattern === sOrig) t.stroke_pattern = name; });
        S.vibe.stroke_pattern = name; save(); renderStrokePatterns(); renderStrokeEditor(); renderTriggers();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: name });
    });
    $('#sed-dup').onclick = () => {
        const base = sedit.name === 'Random' ? 'My strokes' : sedit.name.replace(/ \d+$/, '');
        let n = base + ' 2', k = 3; while (strokePats().some(p => p.name === n)) n = `${base} ${k++}`;
        const pts = sedit.points.length ? JSON.parse(JSON.stringify(sedit.points)) : [[0, 0], [600, 100], [1200, 0]];
        S.patterns.push({ name: n, step_ms: 0, looped: sedit.looped !== false, steps: [], builtin: false, kind: 'stroke', points: pts });
        S.vibe.stroke_pattern = n; save(); renderStrokePatterns(); renderStrokeEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: n });
    };
    $('#sed-reset').onclick = () => {
        const d = STROKE_BUILTIN[sOrig]; if (!d) return;
        sedit.points = JSON.parse(JSON.stringify(d)); sedit.looped = true;
        commitStroke(); renderStrokeEditor(); toast(`${sOrig} reset to its original path`);
    };
    $('#sed-del').onclick = () => {
        if (sedit.builtin) return;
        S.patterns = S.patterns.filter(p => !(p.name === sOrig && isStrokePat(p)));
        S.triggers.forEach(t => { if (t.stroke_pattern === sOrig) t.stroke_pattern = 'Steady'; });
        S.vibe.stroke_pattern = 'Steady'; save(); renderStrokePatterns(); renderStrokeEditor(); renderTriggers();
        if (vibeRunning && vibeRunning !== 'ui') invoke('vibe_stop').catch(() => {});   // (F85)
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: 'Steady' }).catch(() => {});
    };
    window.addEventListener('resize', () => drawSed());
    everyFrame(() => !!sedit && $('#v-vibe').classList.contains('on') && vKind() === 'stroke', previewFrame);
}
// live preview: the knob on the rail and the playhead follow the pattern at the current tempo
function previewFrame() {
    if (!sedit || !$('#v-vibe').classList.contains('on') || vKind() !== 'stroke') return;
    const knob = $('#sed-knob'), ph = $('#sed-ph');
    const pts = sedit.points, len = sedLen();
    if (!pts.length || !len) return;
    const factor = .25 + .75 * ((S.vibe.stroke_tempo ?? 100) / 100);
    let t = (performance.now() - pvStart) * factor;
    t = sedit.looped === false ? Math.min(t, len) : t % len;
    const pos = evalStroke(pts, t, S.vibe.stroke_smooth ?? .5);
    knob.style.top = `calc(${(1 - pos / 100) * 100}% - ${(1 - pos / 100) * 14}px)`;
    if (ph && !sedDrag) { const g = sedGeom(); ph.setAttribute('x1', g.x(t)); ph.setAttribute('x2', g.x(t)); }
}

function patPath(steps) {
    if (!steps.length) return '';
    const n = steps.length, pts = [];
    steps.forEach((v, i) => { const x0 = i / n * 100, x1 = (i + 1) / n * 100, y = 28 - v / 100 * 26; pts.push(`${x0.toFixed(1)},${y.toFixed(1)}`, `${x1.toFixed(1)},${y.toFixed(1)}`); });
    return 'M' + pts.join(' L');
}
/** 1.31.0: the card's picture is a filled line (like steamygen's script), the chosen one magenta */
const patPic = d => `<svg viewBox="0 0 100 30" preserveAspectRatio="none"><path class="pa" d="${d} L100 30 L0 30 Z"/><path class="pl" d="${d}"/></svg>`;
function renderPatterns() {
    vgEdLabel();
    $('#patterns').innerHTML = S.patterns.filter(isVibePat).map(p => {
        const d = p.name === 'Random' ? 'M0 18 L10 6 L20 22 L30 12 L40 26 L50 4 L60 16 L70 10 L80 24 L90 8 L100 18' : patPath(p.steps.length === 1 ? [p.steps[0], p.steps[0]] : p.steps);
        return `<button class="pat ${p.name === S.vibe.pattern ? 'on' : ''}" data-n="${esc(p.name)}">${patPic(d)}<b>${esc(p.name)}</b></button>`;
    }).join('') + `<button class="pat add" id="pat-new">${icon('i-plus')}<b>New</b></button>`;
    $$('#patterns .pat[data-n]').forEach(b => b.onclick = () => {
        S.vibe.pattern = b.dataset.n; save(); renderPatterns(); renderEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: S.vibe.pattern });
    });
    $('#pat-new').onclick = () => {
        const base = S.patterns.find(p => p.name === S.vibe.pattern && isVibePat(p)) || S.patterns.find(isVibePat);
        let i = 1; while (S.patterns.some(p => p.name === `My pattern ${i}` && isVibePat(p))) i++;
        const np = { name: `My pattern ${i}`, step_ms: base.step_ms, looped: true, steps: base.name === 'Random' ? [50, 80, 30, 100] : [...base.steps], builtin: false };
        np.kind = 'vibe'; np.points = [];
        S.patterns.push(np); S.vibe.pattern = np.name; save(); renderPatterns(); renderEditor();
        if (vibeRunning === 'ui') invoke('vibe_start', { pattern: np.name });
    };
}

let edit = null, editOrig = '';
function renderEditor() {
    const p = S.patterns.find(x => x.name === S.vibe.pattern && isVibePat(x)) || S.patterns.find(isVibePat);
    edit = JSON.parse(JSON.stringify(p)); editOrig = p.name;
    $('#ed-title').textContent = `Pattern editor · ${p.name}`;
    $('#ed-name').value = p.name;
    $('#ed-step').value = String(p.step_ms);
    if (!$('#ed-step').value) { $('#ed-step').insertAdjacentHTML('beforeend', `<option value="${p.step_ms}">${p.step_ms} ms</option>`); $('#ed-step').value = String(p.step_ms); }   // (1.8.0: one from a script has its own step)
    const counts = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48];
    if (!counts.includes(p.steps.length)) $('#ed-count').insertAdjacentHTML('beforeend', `<option value="${p.steps.length}">${p.steps.length}</option>`);
    $('#ed-count').value = String(p.steps.length);
    $('#ed-loop').classList.toggle('s-on', p.looped);
    $('#ed-del').classList.toggle('hidden', p.builtin);
    $('#ed-reset').classList.toggle('hidden', !p.builtin || p.name === 'Random');
    $('#ed-name').disabled = p.builtin;
    
    $('#ed-count').disabled = p.name === 'Random';
    drawBars();
}
function drawBars() {
    const bars = $('#bars');
    if (edit.name === 'Random') {
        bars.className = 'bars random'; bars.style.gridTemplateColumns = '';
        bars.textContent = 'Random is generated while it plays: new strength every step, within your intensity.';
        return;
    }
    bars.className = 'bars' + (edit.steps.length <= 12 ? ' few' : '');
    bars.style.gridTemplateColumns = `repeat(${edit.steps.length}, 1fr)`;
    bars.innerHTML = edit.steps.map(v => `<i style="height:${Math.max(v, 2)}%" data-v="${Math.round(v)}"></i>`).join('');
}
// The built-in patterns as shipped (for "Reset"). Same as builtin_patterns() in store.rs.
const BUILTIN = [['Steady', 250, [100]], ['Wave', 125, [50, 69, 85, 96, 100, 96, 85, 69, 50, 31, 15, 4, 0, 4, 15, 31]], ['Pulse', 200, [100, 0]],
    ['Heartbeat', 100, [100, 20, 100, 0, 0, 0, 0, 0, 0]], ['Tease', 250, [20, 35, 20, 0, 50, 70, 50, 0, 30, 90, 30, 0]],
    ['Edge', 250, [8, 12, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82, 88, 92, 95, 0, 0, 0, 30, 45, 60, 72]], ['Random', 300, [50]]];

/** Store the edited pattern (keeps its name), save, refresh the previews. A running pattern picks it up. */
function commitEdit() {
    const i = S.patterns.findIndex(p => p.name === editOrig && isVibePat(p));
    if (i < 0) return;
    S.patterns[i] = JSON.parse(JSON.stringify({ ...edit, name: editOrig }));
    save(); renderPatterns();
}
function renamePattern() {
    if (edit.builtin) return;
    const name = $('#ed-name').value.trim();
    if (!name || name === editOrig) { $('#ed-name').value = editOrig; return; }
    if (S.patterns.some(p => p.name === name && isVibePat(p))) { toast('A pattern with that name already exists.'); $('#ed-name').value = editOrig; return; }
    const i = S.patterns.findIndex(p => p.name === editOrig && isVibePat(p));
    S.patterns[i].name = name;
    S.triggers.forEach(t => { if (t.pattern === editOrig) t.pattern = name; });
    S.vibe.pattern = name; editOrig = name; edit.name = name;
    save(); renderPatterns(); renderEditor(); renderTriggers();
    if (vibeRunning === 'ui') invoke('vibe_start', { pattern: name });
}
function duplicatePattern() {
    const baseName = edit.name === 'Random' ? 'My pattern' : edit.name.replace(/ \d+$/, '');
    let n = baseName + ' 2', i = 3;
    while (S.patterns.some(p => p.name === n && isVibePat(p))) n = `${baseName} ${i++}`;
    const steps = edit.name === 'Random' ? [50, 80, 30, 100] : [...edit.steps];
    S.patterns.push({ name: n, step_ms: edit.step_ms, looped: edit.looped, steps, builtin: false, kind: 'vibe', points: [] });
    S.vibe.pattern = n; save(); renderPatterns(); renderEditor();
    if (vibeRunning === 'ui') invoke('vibe_start', { pattern: n });
}

// triggers
let openTrig = null, capturing = null;
const ACTIONS = { hold: 'Hold', toggle: 'Toggle', pulse: 'Pulse', up: 'Intensity +10', down: 'Intensity −10' };
function renderTriggers() {
    vgLabels();
    $('#triggers').innerHTML = S.triggers.map(t => {
        const keys = t.key ? t.key.split(/\+(?=.)/).map(k => `<span class="s-kbd">${esc(k)}</span>`).join('') : '<span class="note">no key</span>';
        const pat = vKind() === 'stroke' ? (t.stroke_pattern || 'Steady') : t.pattern;
        const what = ['up', 'down'].includes(t.action) ? ACTIONS[t.action] : `${ACTIONS[t.action]} → ${esc(pat)}${t.level ? ' ' + t.level + ' %' : ''}`;
        const open = openTrig === t.id;
        let html = `<div class="trig ${open ? 'open' : ''} ${capturing === t.id ? 'capturing' : ''}" data-id="${t.id}">${icon(t.key.startsWith('Mouse') ? 'i-mouse' : 'i-key')}
            <div class="what">${what}<small>${capturing === t.id ? 'Press a key or mouse button…' : t.key.startsWith('Mouse') ? 'Mouse' : 'Keyboard'}</small></div>${keys}</div>`;
        if (open) {
            html += `<div class="trig-ed" data-id="${t.id}">
                <button class="s-btn full t-key">${capturing === t.id ? 'Press a key or mouse button…' : 'Change key'}</button>
                <select class="s-select t-act">${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${k === t.action ? 'selected' : ''}>${v}</option>`).join('')}</select>
                <select class="s-select t-pat" data-tip="The pattern when a vibrator is connected" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${S.patterns.filter(isVibePat).map(p => `<option ${p.name === t.pattern ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
                <select class="s-select t-spat full" data-tip="The pattern when a stroker is connected" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}>${strokePats().map(p => `<option value="${esc(p.name)}" ${p.name === (t.stroke_pattern || 'Steady') ? 'selected' : ''}>Stroker: ${esc(p.name)}</option>`).join('')}</select>
                <select class="s-select t-lvl" ${['up', 'down'].includes(t.action) ? 'disabled' : ''}><option value="0">Current intensity</option>${[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(l => `<option value="${l}" ${l === t.level ? 'selected' : ''}>${l} %</option>`).join('')}</select>
                <button class="s-btn s-btn-ghost t-del">${icon('i-trash')}Delete</button></div>`;
        }
        return html;
    }).join('');
    $$('#triggers .trig').forEach(r => r.onclick = () => { openTrig = openTrig === r.dataset.id ? null : r.dataset.id; renderTriggers(); });
    $$('#triggers .trig-ed').forEach(ed => {
        const t = S.triggers.find(x => x.id === ed.dataset.id);
        ed.querySelector('.t-key').onclick = () => startCapture(t.id);
        ed.querySelector('.t-act').onchange = e => { t.action = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-pat').onchange = e => { t.pattern = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-spat').onchange = e => { t.stroke_pattern = e.target.value; save(); renderTriggers(); };
        ed.querySelector('.t-lvl').onchange = e => { t.level = +e.target.value; save(); renderTriggers(); };
        // (bug hunt F85) what this key started ends with it: its off key is gone the moment it's deleted
        ed.querySelector('.t-del').onclick = () => { if (vibeRunning === t.id) invoke('vibe_stop').catch(() => {}); S.triggers = S.triggers.filter(x => x.id !== t.id); openTrig = null; save(); renderTriggers(); };
    });
}
let captureT = 0;
/** (bug hunt F55) waiting for a key ends by itself after 10 s: before, a forgotten "Press a key…" took the next key, minutes
 *  later, and that key could be the stop key */
function startCapture(id) {
    capturing = id; invoke('capture_key', { on: true }); renderTriggers();
    clearTimeout(captureT); captureT = setTimeout(() => { if (capturing !== id) return; capturing = null; invoke('capture_key', { on: false }); renderTriggers(); }, 10000);
}
// Recording also works through the steamytoy window itself (same names as the global hook).
const DOM_KEYS = { Space: 'Space', Pause: 'Pause', Escape: 'Esc', PageUp: 'PgUp', PageDown: 'PgDn', Home: 'Home', End: 'End',
    ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down', Insert: 'Insert', Delete: 'Delete', Tab: 'Tab',
    Enter: 'Enter', Backspace: 'Backspace', ScrollLock: 'ScrollLock', NumpadMultiply: 'Num*', NumpadAdd: 'Num+',
    NumpadSubtract: 'Num-', NumpadDivide: 'Num/', MediaPlayPause: 'MediaPlay', MediaTrackNext: 'MediaNext', MediaTrackPrevious: 'MediaPrev' };
function domKeyName(code) {
    if (/^F\d{1,2}$/.test(code)) return code;
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Numpad\d$/.test(code)) return 'Num' + code.slice(6);
    return DOM_KEYS[code] || null;
}
function domCombo(e, main) {
    return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', main].filter(Boolean).join('+');
}
document.addEventListener('keydown', e => {
    if (!capturing) return;
    const main = domKeyName(e.code);
    if (!main) return; // a modifier on its own, or an unsupported key
    e.preventDefault(); e.stopPropagation();
    invoke('capture_key', { on: false });
    onCaptured(domCombo(e, main));
}, true);
document.addEventListener('mousedown', e => {
    if (!capturing) return;
    const main = { 1: 'Mouse3', 3: 'Mouse4', 4: 'Mouse5' }[e.button];
    if (!main) return; // left / right click: keep using the window
    e.preventDefault();
    invoke('capture_key', { on: false });
    onCaptured(main);
}, true);
function onCaptured(combo) {
    if (!capturing) return; // the global hook and the window may both report the same press
    // (bug hunt F55) a stop key can't be a trigger's key: it stops (the hook did that already) and the waiting goes on
    if ((S.stop_keys || []).some(k => k === combo || k === combo.split('+').pop())) { invoke('capture_key', { on: true }); toast('That is a stop key – pick another key for the trigger'); return; }
    const t = S.triggers.find(x => x.id === capturing);
    capturing = null;
    if (t) { t.key = combo; save(); }
    renderTriggers();
}

// live output meter
const meterVals = new Array(120).fill(0);
let meterDirty = true;
// 1.31.0: what the toy did, with times, for the strip (8 s) and This session (5 minutes, one value a second)
const vHist = [], vSess = { drawn: 0, start: 0, last: 0, sum: 0, n: 0, max: 0, secs: [], sec: -1 };
function pushMeter(v, kind = 'vibrate', src = '', ms = 0) {
    meterVals.push(v); meterVals.shift(); meterDirty = true;
    const t = performance.now(); vHist.push([t, v, kind, ms]); while (vHist.length && vHist[0][0] < t - 9000) vHist.shift();
    vSessAdd(t, v, kind);
    const now = performance.now(), n = vNow, far = Math.abs(v - n.to);
    const rests = typeof htRests === 'function' && n.kind === kind && far <= .003 && htRests(v, kind, now - (n.moved || 0));
    if (n.kind !== kind) Object.assign(n, { v, to: v, moves: [], turns: [], moved: 0, end: 0, slow: 0, dir: 0 });   // (1.26.0: another kind of toy starts from its own place)
    if (kind === 'stroke') {
        if (Math.abs(v - n.to) > .005) {   // a new move: where to, and how long it takes
            const d = v > n.to ? 1 : -1;
            n.full = ms > 80 ? ms : 0; if (n.full) n.moves = [...n.moves.slice(-5), n.full];
            if (!n.full && d !== n.dir) n.turns = [...n.turns.slice(-8), now];   // (the preview has no moves, only the line: its turns count)
            n.dir = d; n.to = v; n.moved = n.end = now + ms;
        } else if (ms) n.end = now + ms;
    } else n.to = v;
    n.kind = kind; n.src = src; n.at = now;
    // (1.76.3, the user: "very choppy") a stroker's line glides over the move's own time, never faster than the toy may go
    // (300 %/s, the guard), and rests where the toy rests; it only empties once the toy stood still for a while
    const hl = $('#hdr-toy').style, still = kind === 'stroke' && now > n.moved + 2500;
    if (kind !== 'stroke') hl.setProperty('--lvt', '0ms'); else if (still) hl.setProperty('--lvt', '600ms'); else if (far > .005) hl.setProperty('--lvt', `${Math.round(Math.max(ms, far * 100000 / Math.min(300, (tset().speed_limit ?? .8) * 650)))}ms`);
    hl.setProperty('--lv', noToy() || still ? 0 : v.toFixed(3));
    if (!n.raf && $('#v-vibe').classList.contains('on')) n.raf = requestAnimationFrame(drawNow);
    if (typeof vcKick === 'function') vcKick();
    if (!rests && typeof htKick === 'function') htKick();   // (1.72.0: steamyhome's toy picture and its live number)
}
// ---- 1.23.0, the toy in the middle: it shakes and glows as strong as the real one, a stroker's ring moves with it
// (user: "it needs to be way more clear what a toy is currently doing something, be it vibrating or stroking and by how much or so")
const vNow = { kind: 'vibrate', to: 0, v: 0, src: '', at: 0, end: 0, dir: 0, moved: 0, moves: [], turns: [], slow: 0, raf: 0, t: 0, said: 0 };
function vSrc(s) {
    if (s === 'script') return 'from the script'; if (s === 'sound') return 'from the sound'; if (s === 'calib') return 'the speed test';
    if (!vibeRunning) return '';
    const tr = S.triggers.find(t => t.id === vibeRunning), nm = tr ? (vKind() === 'stroke' ? tr.stroke_pattern || 'Steady' : tr.pattern) : playName();
    return `${nm}${tr ? ', from a trigger' : ''}${noToy() ? ' · only on the screen' : ''}`;
}
function drawNow(now) {
    const n = vNow, dt = Math.min(60, now - (n.t || now)); n.t = now; n.raf = 0;
    const el = $('#vb-stage'); if (!S || !$('#v-vibe').classList.contains('on')) { n.t = 0; return; }
    let moving, num, say;
    if (n.kind === 'stroke') {
        const left = n.end - now; n.v += (n.to - n.v) * (left > dt ? dt / left : 1);
        moving = now < n.moved + 350;
        if (!moving) { n.moves = []; n.turns = []; }
        const half = n.moves.length ? n.moves.reduce((a, b) => a + b, 0) / n.moves.length : n.turns.length > 1 ? (n.turns.at(-1) - n.turns[0]) / (n.turns.length - 1) : 0;
        num = moving && half ? `${Math.round(30000 / half)}` : moving ? '…' : '0'; say = moving ? `strokes a minute · going ${n.dir > 0 ? 'up' : 'down'}` : 'stopped';
        $('#vs-ring').style.top = `${((1 - n.v) * 100).toFixed(1)}%`;
    } else {
        if (now - n.at > 1500) n.to = 0;
        n.v += (n.to - n.v) * Math.min(1, dt / 50); if (n.v < .004 && !n.to) n.v = 0;
        n.slow += (n.v - n.slow) * Math.min(1, dt / 350);
        moving = n.v > .004; const d = n.v - n.slow;
        num = `${Math.round(n.v * 100)} %`; say = !moving ? 'stopped' : d > .035 ? 'going up' : d < -.035 ? 'going down' : 'steady';
        vsCells(n.v);
    }
    el.classList.toggle('idle', !moving); vgShow(n, moving);
    if (now - n.said > 120 || !moving) { n.said = now; $('#vs-num').textContent = num; $('#vs-say').textContent = say; $('#vs-src').textContent = moving ? vSrc(n.src) : ''; vgText(num, moving ? [vSrc(n.src), n.kind === 'stroke' ? (n.dir > 0 ? 'going up' : 'going down') : ''].filter(Boolean).join(' · ') || say : say, moving); }
    if (moving || Math.abs(n.v - n.to) > .003) n.raf = requestAnimationFrame(drawNow); else n.t = 0;
}
// (1.180.0, TODO 231) is the strip on the screen? Asked with offsetParent in every frame, the whole page was laid out for it while the library scrolled
let vsOn = false, vsEye = null;
const meterWant = () => {
    if (!vsEye && $('#vs-strip')) (vsEye = new IntersectionObserver(l => { vsOn = l.at(-1).isIntersecting; if (vsOn) frWake(); })).observe($('#vs-strip'));
    return vsOn || !!$('#v-vibe')?.classList.contains('on');
};
function drawMeter() {
    if (vsOn) vsDraw(performance.now());
    if (!$('#v-vibe')?.classList.contains('on')) return;
    const fc = $('#ft-clip');   // (the first-start card's script: drawn once it's on the screen, and again when its size changed)
    if (fc?.offsetParent && !ft.on && fc.dataset.w !== String(fc.clientWidth)) { fc.dataset.w = String(fc.clientWidth); ftPaint(0); }
    if (meterDirty || performance.now() - vSess.drawn > 1000) { meterDirty = false; vSessShow(); }
}
// ---- 1.31.0, the middle of steamyvibe (mockup "steamyvibe live", user: "Yes, build both"): the last 8 s filled, the next 4 s dotted
// (only a pattern from Start is known ahead: previewAt, the same rules the engine uses), the max as a dashed line, 20 steps of level.
const VS_PAST = 8000, VS_AHEAD = 4000;
function vsCells(v) {
    const box = $('#vs-cells'); if (!box) return;
    if (box.children.length !== 20) box.innerHTML = '<i></i>'.repeat(20);
    const cap = vKind() === 'stroke' ? 1 : (tset().max_vibe ?? 1), on = Math.round(v * 20);
    [...box.children].forEach((c, i) => { const k = 19 - i; c.className = k < on ? 'on' : k >= Math.round(cap * 20) ? 'cap' : ''; });
}
function vsDraw(now) {
    const c = $('#vs-cv'), dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'), stroke = vKind() === 'stroke', top = 14 * dpr, bot = h - 20 * dpr;
    const X = t => (t - (now - VS_PAST)) / (VS_PAST + VS_AHEAD) * w, Y = v => bot - v * (bot - top), nowX = X(now);
    g.clearRect(0, 0, w, h);
    const dash = (y, col, d) => { g.save(); g.strokeStyle = col; g.lineWidth = dpr; g.setLineDash(d.map(x => x * dpr)); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.restore(); };
    dash(Y(1), '#3a3642', [1, 3]);
    const t = tset(), cap = stroke ? null : (t.max_vibe ?? 1);
    if (cap != null && cap < .995) dash(Y(cap), '#8f8b99', [4, 3]);
    if (stroke && toyName()) { dash(Y((t.stroke_max ?? 95) / 100), '#6d6878', [4, 3]); dash(Y((t.stroke_min ?? 5) / 100), '#6d6878', [4, 3]); }
    // the past: a step line from the values that came (a vibrator holds a value until the next one; a stroker moves between them)
    const pts = []; let last = 0;
    for (const [t0, v, , ms] of vHist) { const tt = stroke ? Math.min(now, t0 + (ms || 0)) : t0; if (tt < now - VS_PAST - 500) { last = v; continue; } if (!stroke && pts.length) pts.push([X(tt), Y(pts.at(-1)[2])]); pts.push([X(tt), Y(v), v]); last = v; }
    if (!pts.length) pts.push([0, Y(last), last]);
    const idle = now - (vHist.at(-1)?.[0] ?? 0) > 1500 && !stroke;
    pts.unshift([0, pts[0][1]]); pts.push([nowX, idle ? Y(0) : stroke ? Y(vNow.v) : pts.at(-1)[1]]);
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    if (stroke) { g.strokeStyle = '#fff'; g.lineWidth = 2 * dpr; g.stroke(); }
    else { g.lineTo(nowX, bot); g.lineTo(0, bot); g.closePath(); g.fillStyle = `rgba(${accRgb()},.22)`; g.fill();
        g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = `rgb(${accRgb()})`; g.lineWidth = 2 * dpr; g.stroke(); }
    // ahead: only a pattern you started here (no toy: the preview; with one: the same steps the engine plays)
    const src = vNow.src, known = vibeRunning && !audioOn && src !== 'script' && src !== 'sound' && src !== 'calib';
    if (known) {
        g.save(); g.setLineDash([4 * dpr, 3 * dpr]); g.strokeStyle = '#6d6878'; g.lineWidth = 1.4 * dpr; g.beginPath(); let any = false;
        for (let tt = now; tt <= now + VS_AHEAD; tt += 25) { let v = previewAt(tt - pvwT0); if (v == null) break; if (!stroke) v = Math.min(v, cap ?? 1); const x = X(tt), y = Y(v); any ? g.lineTo(x, y) : g.moveTo(x, y); any = true; }
        g.stroke(); g.restore();
    }
    $('#vs-ahead').classList.toggle('hidden', !(audioOn || src === 'sound') || idle);
    g.fillStyle = '#fff'; g.fillRect(Math.round(nowX), 0, Math.max(1, Math.round(dpr)), h);
    $('#vs-ph').style.left = `${(nowX / dpr + 6).toFixed(0)}px`;
    $('#vs-rng').style.cssText = stroke && toyName() ? `top:${100 - (t.stroke_max ?? 95)}%;bottom:${t.stroke_min ?? 5}%` : 'display:none';
}
// ---- This session: since the toy last started after a rest of 30 s or more
function vSessAdd(t, v, kind) {
    const s = vSess;
    if (v > .004) { if (!s.start || t - s.last > 30000) Object.assign(s, { start: t, sum: 0, n: 0, max: 0, secs: [], sec: -1 }); s.last = t; }
    if (!s.start) return;
    const sec = Math.floor((t - s.start) / 1000);
    if (sec !== s.sec) { s.sec = sec; s.secs.push(v); if (s.secs.length > 300) s.secs.shift(); if (v > .004 || kind !== 'stroke') { s.sum += v; s.n++; } }
    else s.secs[s.secs.length - 1] = Math.max(s.secs.at(-1), v);
    s.max = Math.max(s.max, v);
}
function vSessShow() {
    const s = vSess, now = performance.now(); s.drawn = now;
    const run = s.start && now - s.last < 1500, stroke = vKind() === 'stroke', mmss = ms => { const k = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(k / 60)}:${String(k % 60).padStart(2, '0')}`; };
    $('#vss-st').textContent = !s.start ? 'nothing yet' : run ? 'running' : 'paused';
    $('#vss-run').textContent = s.start ? mmss((run ? now : s.last) - s.start) : '–';
    const sess = S.vibe.session_min && vibeRunning && !audioOn ? S.vibe.session_min * 60000 - (now - pvwT0) : null;
    $('#vss-left').textContent = sess != null ? mmss(sess) : S.vibe.session_min ? `${S.vibe.session_min} min` : 'off';
    $('#vss-avg').textContent = s.n ? (stroke ? '–' : `${Math.round(s.sum / s.n * 100)} %`) : '–';
    $('#vss-max').textContent = s.n ? (stroke ? '–' : `${Math.round(s.max * 100)} %`) : '–';
    const c = $('#vss-cv'), dpr = devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    const a = s.secs, n = 300, x = i => (n - a.length + i) / (n - 1) * w, y = v => h - 2 * dpr - v * (h - 6 * dpr);
    if (!a.length) return;
    g.beginPath(); a.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)));
    if (stroke) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr; g.stroke(); return; }
    g.lineTo(x(a.length - 1), h); g.lineTo(x(0), h); g.closePath(); g.fillStyle = `rgba(${accRgb()},.22)`; g.fill();
    g.beginPath(); a.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))); g.strokeStyle = `rgb(${accRgb()})`; g.lineWidth = 1.5 * dpr; g.stroke();
}
/** It always stops: every way, so nobody has to look for it */
function renderStopWays() {
    const box = $('#vstop'); if (!box || !S) return;
    const keys = (S.stop_keys || []).map(k => k === 'Esc Esc' ? ['Twice, in steamytoy', '<span class="s-kbd">Esc</span><span class="s-kbd">Esc</span>'] : ['Stop key, anywhere', k.split('+').map(x => `<span class="s-kbd">${esc(x)}</span>`).join('')]);
    box.innerHTML = `<span class="s-label">It always stops</span>` + [...keys, ['Gamepad', '<span class="s-kbd">Start</span>']]
        .map(([t, k]) => `<div class="vstop-r"><span>${t}</span><span>${k}</span></div>`).join('');
}
