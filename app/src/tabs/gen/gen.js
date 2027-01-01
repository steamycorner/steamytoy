'use strict';
/* 04 steamygen – the steps, making a steamyscript, its settings, tuning and saving */

// ------------------------------------------------------------------ steamybeat B2 (0.26.0): one panel – Video · How it feels · Timing
function setupB2() {
    const left = document.querySelector('.fun-left'); if (!left || $('#b2-video').children.length) return;
    $('#b2-lockslot').append($('#side-lock'));
    $('#b2-video').append(left.querySelector('[data-card="video"]'));
    $('#b2-feel').prepend($('#fsec-feel'));          // your toy on top …
    $('#b2-feel').append($('#fsec-auto'));           // … the steamyscript under it
    $('#b2-timing').append($('#fsec-timing'));
    // your toy, compact: strength and smoothing side by side, the rarer settings behind "More" (open state remembered)
    const fld = id => $(id)?.closest('.field');
    const two = document.createElement('div'); two.className = 'b2-two';
    const curveF = fld('#ft-curve');
    if (curveF && fld('#ft-str') && fld('#ft-smo')) { curveF.before(two); two.append(fld('#ft-str'), fld('#ft-smo')); }
    const more = (key, title, nodes) => {
        const d = document.createElement('details'); d.className = 'b2-more'; d.id = 'b2-more-' + key;
        d.innerHTML = `<summary><span>${title}</span><em></em></summary><div class="b2-more-b"></div>`;
        nodes.filter(Boolean).forEach(n => d.lastElementChild.append(n));
        d.open = localStorage.getItem('st-b2-more-' + key) === '1';
        d.addEventListener('toggle', () => { try { localStorage.setItem('st-b2-more-' + key, d.open ? '1' : '0'); } catch (_) {} });
        return d;
    };
    const vib = $('#ft-follow')?.closest('.fgroup');
    if (vib) vib.append(more('vib', 'More', [fld('#ft-base'), fld('#ft-pulse'), fld('#ft-quiet'), $('#ft-skiph'), $('#ft-hold-f')]));
    $$('#ft-tabs [data-ft]').forEach(b => b.onclick = () => ftTab(b.dataset.ft));
    $$('#b2-rail [data-ftr]').forEach(b => b.onclick = () => { setFunSide(true); ftTab(b.dataset.ftr); });
    $('#b2-open').onclick = () => setFunSide(true);
    $('#b2-rail-make').onclick = () => { setFunSide(true); ftTab('script'); $('#au-make')?.click(); };
    $('#fsec-feel')?.addEventListener('click', e => { const t = e.target.closest('.fg-t'); if (t && t.closest('#gen-flow')) ftToggle(t.closest('.fgroup')); });
    $('#b2-make').onclick = () => { if ($('#sc-also') && !$('#sc-also').classList.contains('hidden')) $('#sc-also').click(); else aiNeed('classic', autogenFirst); };
    $('#b2-change').onclick = () => { if (!cur) return; setFunShaped(cur.info.key, true); renderFine(); sendParams(true); toast('Your feel settings now change how this funscript plays – the file stays as it was made', 5000); };
    setupGenFlow(); gmChip(); bindEyes();
    b2Tab();
    setInterval(b2Sums, 700);
}
/** steamygen's sidebar: one column in three chapters, 1 steamybeatscript → 2 Toy → 3 Sound tools (since 1.71.0 shown as one slim list, slim.js) */
function setupGenFlow() {
    const st = $('#fun-studio'); if (!st || $('#gen-flow')) return;
    const ch = (k, n, t, s) => `<div class="gch gch-${k}" id="gch-${k}"><div class="gch-hd"><span class="n">${n}</span><span class="t">${t}</span><span class="s">${s}</span></div><div class="gch-in b2-pane on"></div></div>`;
    const flow = document.createElement('div'); flow.id = 'gen-flow';
    flow.innerHTML = ch('ai', 1, 'steamybeatscript', 'from the music') + '<div class="gch-div"></div>' + ch('toy', 2, 'Toy', 'how your toy plays it') + '<div class="gch-div"></div>' + ch('snd', 3, 'Sound tools', 'shape the steamybeatscript');
    $('#ft-tabs').after(flow);
    const into = (k, ...n) => $(`#gch-${k} .gch-in`).append(...n.filter(Boolean));
    into('ai', $('#b2-own'), $('#fsec-auto'));
    into('toy', $('#fsec-feel'), $('#b2-timing'));
    const none = document.createElement('div'); none.className = 'gch-none hint';
    none.innerHTML = '<span class="gch-edit hidden">This funscript itself: <button class="s-btn" id="gch-edit">Edit it →</button></span>';   // 1.37.0 (feedback 003-06: "where is the ability for me to edit the handmade funscript?")
    none.querySelector('#gch-edit').onclick = () => enDirect(); setTimeout(npKind);
    into('snd', $('#au-ctrl'), none);
    $('#gch-snd .gch-in').classList.add('studio-card');
    st.classList.add('gen-flow', 'gf-classic'); st.dataset.gf = 'classic';
    flow.querySelectorAll('details.au-adv').forEach(d => { d.open = true; });
    flow.querySelectorAll('.pcard.folded').forEach(c => c.classList.remove('folded'));
    ftSetup();
}
function b2Tab() {   // (1.32.0: the old tab row is gone – the panes all show, the five tabs below pick what's seen)
    $$('#fun-studio .b2-pane').forEach(p => p.classList.add('on'));
    $('#fun-studio')?.classList.add('b2-feel');
    requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
}
// ------------------------------------------------------------------ 1.32.0 – steamygen's sidebar in five tabs (Road app review idea 1,
// spec: the design guide's steamygen-sidebar-spec.html). One column of 5 500 px became 1 Script · 2 Shape · 3 Toy ·
// 4 Timing · Video, one card open at a time in each. Nothing moved out of its chapter: #fun-studio[data-ft] + CSS pick what's seen. Remembered per user (localStorage st-ft), not per video.
const FT_TABS = ['script', 'shape', 'toy', 'timing', 'video'];
let ftMaking = false;
function ftMem() { try { return JSON.parse(localStorage.getItem('st-ft') || '{}'); } catch (_) { return {}; } }
function ftSave(k, v) { const m = ftMem(); m[k] = v; try { localStorage.setItem('st-ft', JSON.stringify(m)); } catch (_) {} }
const ftShown = el => !!el && getComputedStyle(el).display !== 'none';
/** the cards that share one "open" with this one: tab 1's cards, the six shape cards, the toy's groups */
function ftFam(c) {
    if (!c?.closest('#gen-flow')) return null;
    if (c.matches('.fgroup')) return $$('#fsec-feel .fgroup');
    if (!c.matches('.au-step')) return null;
    if (c.closest('#au-fine')) return $$('#au-fine > .au-step');
    if (c.closest('#gch-ai') || c.parentElement?.id === 'au-ctrl') return [...$$('#gch-ai .au-step'), ...$$('#au-ctrl > .au-step')];
    return null;
}
const ftFamKey = c => c.matches('.fgroup') ? 'toy' : c.closest('#au-fine') ? 'shape' : 'script';
const ftCardKey = c => c.dataset.card || c.querySelector('.fg-t')?.textContent.trim();
function ftShut(x, shut) {
    x.classList.toggle('ft-shut', shut);
    const d = x.matches('.fgroup') && !x.querySelector(':scope > .fg-t') && x.querySelector(':scope > details');   // Playback is one "More" list
    if (d && d.open === shut) d.open = !shut;
}
/** open this one, close the others of its kind (remembered) */
function ftOpen(c, persist = true) {
    const fam = ftFam(c); if (!fam) return;
    fam.forEach(x => ftShut(x, x !== c));
    if (persist) ftSave(ftFamKey(c), ftCardKey(c));
    requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
}
/** a click on the open one closes it */
function ftToggle(c) { if (!ftFam(c)) return; if (c.classList.contains('ft-shut')) ftOpen(c); else { ftShut(c, true); ftSave(ftFamKey(c), ''); } }
/** each kind: the remembered card, else the first one (Style · Shape: How it moves) */
function ftDefaults() {
    if (typeof slOn === 'function' && slOn()) { slDefaults(true); return; }   // (1.71.0: the slim column folds each card by itself)
    const m = ftMem(), pick = (fam, key, dflt) => {
        const seen = fam.filter(ftShown); if (!seen.length) return;
        if (key === '') { fam.forEach(x => ftShut(x, true)); return; }   // you closed them all
        const c = seen.find(x => ftCardKey(x) === key) || seen.find(x => ftCardKey(x) === dflt) || seen[0];
        ftOpen(c, false);
    };
    const s = $$('#gch-ai .au-step, #au-ctrl > .au-step');
    if (s.length) pick([...$$('#gch-ai .au-step'), ...$$('#au-ctrl > .au-step')], m.script, 'feels');
    pick($$('#au-fine > .au-step'), m.shape, 'moves');
    pick($$('#fsec-feel .fgroup'), m.toy, '');
}
function ftTab(k, persist = true) {
    const st = $('#fun-studio'); if (!st) return;
    if (!FT_TABS.includes(k) || (typeof slOn === 'function' && slOn())) k = 'script';   // (1.71.0: no sub-tabs in the slim column)
    const was = st.dataset.ft; st.dataset.ft = k;
    $$('#ft-tabs [data-ft]').forEach(b => { const on = b.dataset.ft === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $$('#b2-rail [data-ftr]').forEach(b => b.classList.toggle('on', b.dataset.ftr === k));
    if (was !== k) st.scrollTop = 0;
    if (persist) ftSave('tab', k);
    requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
}
/** after the column is (re)built: the remembered tab and cards */
function ftSetup() { ftTab(ftMem().tab || 'script', false); requestAnimationFrame(ftDefaults); }
/** every renderAuto: a script being made jumps to tab 1 */
function ftSync() {
    const st = $('#fun-studio'); if (!st || !$('#gen-flow')) return;
    const mk = makingNow(); if (mk && !ftMaking) ftTab('script', false); ftMaking = mk;
    if (typeof slOn === 'function' && slOn()) return;
    for (const fam of [[...$$('#gch-ai .au-step'), ...$$('#au-ctrl > .au-step')], $$('#au-fine > .au-step')]) if (fam.some(x => !x.classList.contains('ft-shut') && ftShown(x)) === false && fam.some(x => !x.classList.contains('ft-shut'))) { ftDefaults(); break; }
}
/** "Show me" and anything else that points at something in the sidebar: its tab first, then its card opens */
function ftReveal(el) {
    if (!el?.closest?.('#fun-studio')) return;
    if (typeof slOn === 'function' && slOn()) {   // (1.71.0) no tabs: its card opens, the column scrolls to it
        const c = el.closest('.pcard'); if (!olReveal(el) && c?.classList.contains('ft-shut')) slToggle(c);
        if ($('#v-fun')?.classList.contains('noside')) setFunSide(true);
        requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' })); return;
    }
    const k = el.closest('#au-fine') ? 'shape' : el.closest('#b2-timing') ? 'timing' : el.closest('#gch-toy') ? 'toy'
        : el.closest('#b2-video') ? 'video' : 'script';
    if (k !== 'video') { const c = el.closest('.au-step, .fgroup'); if (c && c.classList.contains('ft-shut')) ftOpen(c); }
    if ($('#v-fun')?.classList.contains('noside')) setFunSide(true);
    ftTab(k);
}
/** The tabs' small second line: what's set there (read from the cards' own summaries). */
function b2Sums() {
    const t = id => ($(id)?.textContent || '').trim();
    const put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
    // a funscript as made: offer to make it your own, where the steamyscript would be
    // (1.3.16, user: "now it plays your generated funscript, but i cant generate another steamyproscript" – the card hid as
    // soon as a feel setting was changed (Invert); now it stays while the video has no steamyscript yet, and only "Change
    // how the funscript plays" needs the file to play as made)
    const pure = typeof funPure === 'function' && funPure();
    const own = !!cur?.script && !cur?.auto && !(cur?.autoVersions || []).length;
    $('#b2-own')?.classList.toggle('hidden', !own);
    $('#b2-change')?.classList.toggle('hidden', !pure);
    // "More": how many of its settings are on
    const on = (sel, test) => { const el = $(sel); return el ? test(el) : false; };
    const nv = [on('#ft-base', e => +e.value > 0), on('#ft-pulse', e => +e.value > 0), on('#ft-quiet', e => +e.value !== 0), on('#ft-skiph', e => e.classList.contains('s-on'))].filter(Boolean).length;
    const np = ['#ft-inv', '#ft-fill'].filter(s => $(s)?.classList.contains('s-on')).length;
    put('#b2-more-vib > summary em', nv ? `${nv} on` : 'all off'); put('#b2-more-play > summary em', np ? `${np} on` : 'all off');
    const h = $('#fsec-feel .pcard-h span'); const name = typeof toyName === 'function' && toyName() ? shortName(toyName()) : '';
    if (h) { const v = name ? `Your toy · ${name}` : 'Your toy'; if (h.textContent !== v) h.textContent = v; }
}

// ------------------------------------------------------------------ 1.4.9 – the sound check before a script is made
// How much of the video has a steady beat (the beat analysis's tempo map): does Beat fit?
let sndBusy = '';
async function sndCheckSoon(c) {
    if (!c?.info?.key || !c.info.video_path || c.sndCheck || sndBusy === c.info.key || auFlow) { sndTip(c); if (c?.sndCheck && typeof gpCutLook === 'function') gpCutLook(c); return; }
    sndBusy = c.info.key;
    try {
        let r = await invoke('sound_check', { key: c.info.key, videoPath: c.info.video_path });
        if (!r && cur === c && !auFlow) {   // the sound isn't read yet: read it now (it's kept – making the script later is quicker)
            const tip = $('#snd-tip'); if (tip) { tip.classList.remove('hidden'); tip.innerHTML = '<span class="st-ic">🎧</span><span>Listening to the sound first…</span>'; }
            try {
                const env = await decodeEnvelope(c.info.video_path, () => {});
                await invoke('autogen_keep', { key: c.info.key, env, videoPath: c.info.video_path });
            } catch (e) { if (String(e?.message || e) === 'no-audio') c.sndCheck = { beat_share: 0, bpm: 0, seconds: 0, silent: true }; }
            if (!c.sndCheck) r = await invoke('sound_check', { key: c.info.key, videoPath: c.info.video_path });
        }
        if (r) c.sndCheck = r;
    } catch (_) {}
    if (sndBusy === c.info.key) sndBusy = '';
    if (cur === c) sndTip(c);
    if (typeof gpHeard === 'function') gpHeard(c);
}
function sndTip(c) {
    const el = $('#snd-tip'); if (!el) return;
    const sc = c?.sndCheck; if (!sc || cur !== c) { if (!sndBusy || sndBusy !== c?.info?.key) el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const pc = Math.round(sc.beat_share * 100), bpm = sc.bpm ? ` · about ${Math.round(sc.bpm)} BPM` : '';
    let ic, txt;
    if (sc.silent) { ic = '🔇'; txt = `No sound to follow – Beat makes its scripts from the music.`; }
    else if (sc.beat_share >= .65) { ic = '🎵'; txt = `Steady music in ${pc} % of the video${bpm} – <b>Beat fits</b>: made in seconds.`; }
    else if (sc.beat_share >= .3) { ic = '🎵'; txt = `Music in parts (${pc} %${bpm}) – Beat follows those parts and stays calm in between.`; }
    else { ic = '🎙'; txt = `Little steady music (${pc} %) – a Beat script would be calm and sparse here.`; }
    el.innerHTML = `<span class="st-ic">${ic}</span><span>${txt}</span>`;
}
// Library and player are their own tabs now (03 steamylib, 04 steamybeat)
function sub(x) { show(x === 'library' ? 'lib' : 'fun'); }
/** "Over the video" as a picture: the strength over the whole video, with the calm moments. */
function drawOver(p) {
    const el = $('#ap-over'); if (!el) return;
    const prog = apGet(p, 'progression'), rest = apGet(p, 'rest_min'), dur = (video()?.duration || 600) * 1000;
    const pts = [];
    for (let i = 0; i <= 120; i++) {
        const x = i / 120, t = x * dur;
        let m = 1 - Math.abs(prog) * .5 * (prog > 0 ? 1 - x : x);
        if (rest >= 1) { const every = rest * 60000; for (let s = every; s < dur - 30000; s += every) if (t >= s && t <= s + 20000) m *= .3 + .7 * (1 - Math.min(1, Math.min(t - s, s + 20000 - t) / 2000)); }
        pts.push(`${(x * 300).toFixed(1)} ${(48 - m * 42).toFixed(1)}`);
    }
    el.innerHTML = `<defs><linearGradient id="apog" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff3df2" stop-opacity=".5"/><stop offset="1" stop-color="#7b2cff" stop-opacity=".12"/></linearGradient></defs>
        <path d="M0 50 L${pts.join(' L')} L300 50 Z" fill="url(#apog)"/><path d="M${pts.join(' L')}" fill="none" stroke="#ff3df2" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
}
function renderKind() {
    const st = $('#fun-studio'); if (!st) return;
    // the first time on a video: what a steamyscript is
    const ask = (!cur?.auto && !cur?.script) || otherKind();
    if (ask) askWords();
    const why = $('#gr-why');
    if (why) {
        const fromTab = cur?.info && !cur.auto && !cur.script;
        why.classList.toggle('hidden', !fromTab);
        if (fromTab) why.innerHTML = '♪ steamyscripts work best with <b>PMVs</b> and other music videos – the script follows the beat.';
    }
}
// ---- 1.109.0 a script steamytoy doesn't make any more: from Pro, from the spoken words, or for a stroker. It plays, it can be edited, exported
// and deleted, but it's never made again from its settings (the engine says no too: autoscript.rs `retired`)
const oldAuto = a => !!a && (!!a.engine || !!a.joi || (a.toy === 'stroke' && !a.stroke2));   // (1.125.0: a stroker script made since then is made again from its settings)
const oldScript = (c = cur) => oldAuto(c?.auto);
/** this sidebar's settings aren't the ones of what plays: the other toy kind's version, or an old script */
function otherMaker(c = cur) { return otherKind(c) || oldScript(c); }
const makeWords = () => 'Make a steamybeatscript';
/** the words of the "make one" box */
function askWords() {
    const me = typeof genKind === 'function' && genKind() === 'stroke' ? 'stroker' : 'vibrator', other = !!cur?.auto && otherKind(), b = $('#au-ask > b'), t = $('#au-ask > span');
    // (1.168.0) a script for the other toy is there: before, this said "This video has no script yet" while that one played
    if (!askWords.t) askWords.t = [b.innerHTML, t.innerHTML];
    b.innerHTML = other ? `Only for ${me === 'stroker' ? 'vibrators' : 'strokers'} so far` : askWords.t[0];
    t.innerHTML = !other ? askWords.t[1] : kindBlocked() ? 'Your stroker stays still with this one: it can be far too fast for it. Make a second one for your stroker, this one stays.' : me === 'vibrator' ? 'It plays on your vibrator too, high is strong. One made for a vibrator feels better. This one stays.' : 'Make a second one for your stroker. This one stays.';
    $('#au-make-t').textContent = other ? `Make one for my ${me}` : makeWords();
    const noai = $('#au-ask .au-noai'); if (noai) noai.textContent = clBeatCan() && (clBeatWant() || eyWant()) ? 'The hits come from the music, without AI. Small AIs help: they find the beat and watch the video. All on your PC, nothing is uploaded.' : 'No AI: plain sound analysis, done on your PC. Nothing is uploaded.';
}
// the frequency bands measured while reading the audio (same as BANDS in autoscript.rs)
const BANDS = [[20, 60], [60, 120], [120, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 4000]];
const hzFromSlider = v => 20 * Math.pow(200, v / 100);           // 0..100 → 20 Hz … 4 kHz (log scale)
const sliderFromHz = hz => 100 * Math.log(hz / 20) / Math.log(200);
const fmtHz = hz => hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 2000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`;

/** Decode a video's audio with the window's own video engine (handles every format the player
 *  plays) at 8 kHz and boil it down to two curves, one value per 10 ms. */
async function decodeEnvelope(path, progress) {
    // 0.28.6: read here (piece by piece, any size); only files it can't read go the old way through the window
    if (typeof invoke === 'function' && T) {
        const un = await listen('sound-progress', p => progress(p * .95));
        try { const env = await invoke('read_sound', { path, seconds: lib.find(r => r.video_path === path)?.duration || null }); progress(1); return env; }   // (1.66.3: the length, for FFmpeg's progress)
        catch (e) {
            const m = String(e?.message || e);
            if (m === 'no-audio') throw new Error('no-audio');
            if (!/^unsupported/.test(m)) throw e;
        } finally { un?.(); }
    }
    return decodeInWindow(path, progress);
}
/** The old way: the whole file into the window, decoded there. Only for files the app can't read itself – and not
 *  for huge ones (a 1 GB file in one piece closed the app). */
async function decodeInWindow(path, progress) {
    // 1.66.3: the size FIRST, from a 2-byte piece. A plain fetch makes steamytoy read the whole file into memory before its
    // first answer, so the size check below came too late: a 1.4 GB video opened in Fix closed steamytoy (out of memory)
    const big = n => new Error(`This video's sound can't be read – the file is too big (${Math.round(n / 1048576)} MB) for its format.`);
    let size = 0;
    try { size = +((await fetch(fileSrc(path), { headers: { Range: 'bytes=0-1' } })).headers.get('content-range') || '').split('/')[1] || 0; } catch (_) {}
    if (!(size > 0)) throw new Error("Couldn't read the video file.");
    if (size > 600 * 1048576) throw big(size);
    const res = await fetch(fileSrc(path));
    if (!res.ok) throw new Error("Couldn't read the video file.");
    const total = +res.headers.get('content-length') || 0;
    if (total > 600 * 1048576) { res.body?.cancel?.(); throw new Error(`This video's sound can't be read – the file is too big (${Math.round(total / 1048576)} MB) for its format.`); }
    const reader = res.body.getReader();
    // straight into ONE buffer of the file's size – not pieces plus a copy (that held a big video twice in
    // memory, next to the playing video, and a 4K video could then stop with an error)
    let bytes = total ? new Uint8Array(total) : null, got = 0;
    const chunks = [];
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (bytes && got + value.length <= bytes.length) bytes.set(value, got); else chunks.push(value);
        got += value.length;
        if (total) progress(got / total * .75);
    }
    if (!bytes || chunks.length || got !== bytes.length) {
        // size unknown or different than announced: put it together once
        const all = new Uint8Array(got); let o = 0;
        if (bytes) { const head = Math.min(bytes.length, got); all.set(bytes.subarray(0, head), 0); o = head; }
        for (const c of chunks) { all.set(c, o); o += c.length; }
        bytes = all; chunks.length = 0;
    }
    progress(.8);
    let audio;
    try { audio = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(bytes.buffer); }
    catch { throw new Error('no-audio'); }
    progress(.95);
    const ch = audio.numberOfChannels, n = audio.length, rate = audio.sampleRate;
    const data = Array.from({ length: ch }, (_, c) => audio.getChannelData(c));
    const per = Math.max(1, Math.round(rate / 100)), a = 1 - Math.exp(-2 * Math.PI * 150 / rate);
    // one band-pass filter per band (RBJ biquad, 0 dB peak)
    const stage = (lo, hi) => {
        const f0 = Math.sqrt(lo * hi), q = f0 / (hi - lo), w0 = 2 * Math.PI * Math.min(f0, rate * .45) / rate;
        const al = Math.sin(w0) / (2 * q), a0 = 1 + al;
        return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
    };
    // two stages per band = 4th order: far less leakage from neighbouring frequencies
    const fl = BANDS.map(([lo, hi]) => ({ s1: stage(lo, hi), s2: stage(lo, hi), acc: 0 }));
    const run = (f, x) => { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; };
    const full = [], low = [], bands = BANDS.map(() => []); let lp = 0, af = 0, al = 0, k = 0;
    for (let i = 0; i < n; i++) {
        let x = 0; for (let c = 0; c < ch; c++) x += data[c][i]; x /= ch;
        lp += a * (x - lp); af += x * x; al += lp * lp;
        for (const f of fl) { const y = run(f.s2, run(f.s1, x)); f.acc += y * y; }
        if (++k >= per) {
            full.push(af / k); low.push(al / k);
            fl.forEach((f, j) => { bands[j].push(f.acc / k); f.acc = 0; });
            af = al = 0; k = 0;
        }
    }
    progress(1);
    return { full, low, bands };
}
// what steamytoy is doing for the steamyscript: with a progress (prog 0…1) the big "busy" panel shows – with
// the steps of the whole job (auFlow) ticked off – and a badge on the video; without, the result line
let auFlow = null, stageBusyT = null;
/** (bug hunt F72) the making of clip `c` is over: the "being made" lock only goes off when `c` is still the open clip. Before, a
 *  making that ended for the clip before switched the open clip's lock off: Play worked on a half-made clip, a second Make could start */
function flowEnd(c) { c.lookNew = false; if (cur === c) setFlow(null); }
function setFlow(f) {
    const was = auFlow; if (f && !was) makeT0 = Date.now();
    auFlow = f; if (!f && was) stageBusy(null); playLock();   // (1.216.0: the lock first, so the number on the video knows it's over and glitches out)
    if (!f) { slStage(); mkDraw(); }   // (1.171.0: the path goes in the same moment)
    if (!f !== !was) { npKind(); if (!f) setTimeout(npKind); }   // (1.79.0: the colour of what's being made, then of what plays – again once the old script is back)
}
let lqKind = '';
/** 1.79.0 (the user: "it also doenst turn gold when the pro script is rendering") – what's being made for the open clip right now, by
 *  steamygen or by the queue: 'classic' ('' = nothing). The whole window takes its colour until it's done (npKind) */
// (1.115.0, the user: "Dont forget the correct color pallette durring steaming loading screen etc": a steamyheroscript steams red)
const makingKind = () => auFlow || lqLight ? (auFlow && (cur?.wantHero || cur?.heroNow || isHero(cur)) ? 'hero' : 'classic') : '';
/** 1.22.0 (user: "the mini tiny popup … you can miss it very easily. And of course it should be the case on all tabs where you can play a
 *  video") – a light runs around the player, with a big number in the middle (steamygen, steamyedit and steamy4k share the player) */
let makeT0 = 0, lqLight = false;
function makeLeft(pc, q) {
    const s = q ? lqSecs(q) * (1 - pc / 100) : pc >= 8 && auFlow ? (Date.now() - makeT0) / 1000 / pc * (100 - pc) : (cur?.info?.duration || video().duration || 0) * lqRate().classic;
    return !s ? '' : s < 50 ? 'less than a minute left' : `about ${s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' hours'} left`;
}
/** the queue makes the open video's script: the same light */
function lqStage() {
    const q = !auFlow && lqRun && cur ? lqQ.find(x => x.state === 'running' && !x.also && x.key === cur.info?.key) : null;
    if (q) { lqLight = true; stageBusy(q.wait || `The queue is making this video’s script`, false, Math.round(q.pct || 0), q); }
    else if (lqLight) { lqLight = false; if (!auFlow) stageBusy(null); }
    const k = makingKind(); if (k !== lqKind) { lqKind = k; npKind(); }   // (1.79.0: the window's colour)
    steamSync();
}
/** 1.5.5 (user: "Why can i already press play when the script is still being created?") – while it's made there's nothing
 *  that looks like play: no mark in the middle, the play buttons are grey, and a press only says why */
const PLAY_NO = 'The script is still being made. The video plays once it’s ready.';
let playNoT = 0;
function playNo() { if (!makingNow()) return false; if (Date.now() - playNoT > 1500) { playNoT = Date.now(); toast(PLAY_NO); } return true; }
function playLock() {
    const on = makingNow();
    document.body.classList.toggle('play-no', on); lqStage();
    for (const id of ['#pl-play', '#ed-play']) { const b = $(id); if (!b) continue; b.setAttribute('aria-disabled', on); if (on) b.dataset.tip = PLAY_NO; else delete b.dataset.tip; }
    auSaved();
}
/** the card's corner: being made… / saving… / ✓ saved for this video */
function auSaved() {
    if (!cur?.auto) return;
    const dirty = !!cur.dirty || !cur.autoPath;
    $('#au-state').classList.toggle('dirty', dirty);
    const t = $('#au-state-t'), was = t.textContent, now = auFlow ? 'being made…' : dirty ? 'saving…' : '✓ saved for this video';
    t.textContent = now;
    // the fresh look's split jolt (1.34.0): once, when a script that was being made or saved is saved
    if (now !== was && !auFlow && !dirty && /being made|saving/.test(was)) { const st = $('#au-state'); st.classList.remove('just'); void st.offsetWidth; st.classList.add('just'); setTimeout(() => st.classList.remove('just'), 400); }
}
/** 1.4.6 – this video's script is being made right now (steamygen's Make, or the queue on this very video) */
function makingNow() { return !!auFlow || (typeof lqRun !== 'undefined' && lqRun && !!cur && lqQ.some(q => q.state === 'running' && !q.also && q.key === cur.info?.key)); }   // (1.171.0: the other toy's one is made beside it, yours plays)
/** a steamyscript is being made for the open video and another one is about to open: ask – it stops the making
 *  (0.28.17; the same window as "Save the changes?", with its own words) */
function askStopMaking(why = 'open') {
    return new Promise(resolve => {
        const box = $('#unsaved'), c = cur, h = box.querySelector('.s-title-sm');
        const old = [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent];
        // (1.3.18, user: "why does it say 'stop it and open' if I want to close steamytoy, lmao") – the words fit what you do
        const say = { open: ['Opening another video stops it', 'Stop it and open'], close: ['Closing steamytoy stops it', 'Stop it and close'],
                      switch: ['Switching to another script stops it', 'Stop it and switch'] }[why] || ['This stops it', 'Stop it'];
        h.textContent = 'Stop making the steamybeatscript?';
        $('#uns-t').textContent = `steamytoy is still making the steamybeatscript for “${c.info?.name || 'this video'}”. ${say[0]} – you can make it again later.`;
        $('#uns-discard').textContent = say[1]; $('#uns-cancel').textContent = 'Keep making it';
        $('#uns-save').classList.add('hidden');
        box.classList.add('on');
        const done = async v => {
            clearInterval(over);
            box.classList.remove('on'); document.removeEventListener('keydown', keys, true);
            [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent] = old; $('#uns-save').classList.remove('hidden');
            // (1.19.0: the AI really stops – it worked on in the background and held up the next video)
            if (v) { cancelMake(); for (let n = 0; n < 60 && auFlow; n++) await new Promise(r => setTimeout(r, 50)); }
            resolve(v);
        };
        const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
        // (bug hunt U5) the script got finished while the question stood there: it closes, as "Keep making it". Before, it went on
        // saying "still making" and its buttons answered a question that was over
        const over = setInterval(() => { if (!makingNow()) done(false); }, 400);
        document.addEventListener('keydown', keys, true);
        $('#uns-discard').onclick = () => done(true);
        $('#uns-cancel').onclick = () => done(false);
        $('#uns-cancel').focus();
    });
}
const AU_STEPS = { dot: 'Reading the beat bar', read: 'Reading the sound', look: 'Watching the whole video', beat: 'Finding the beat and the parts', save: 'Saving it as a draft' };
function auStatus(html, prog = null) {
    if (prog != null && auFlow && cur?.makeCancel) return;   // (1.116.4, the user: "stopping doesnt stop it instantly, i have to press it 1000000000 times")
    const busy = prog != null;
    $('#au-busy').classList.toggle('hidden', !busy);
    $('#au-status').classList.toggle('hidden', busy);
    if (busy) {
        const st0 = $('#au-status'); st0.innerHTML = ''; st0.classList.remove('ok', 'warn', 'err');
        const text = html.replace(/<[^>]+>/g, '');
        const step = /^Reading the beat bar/.test(text) ? 'dot'   /* (1.176.0, the user: "The loading is stuck": it still looked for the old words, so all of Hero's reading counted as the sound's, and that ends at 23 %) */
             : /^Reading/.test(text) ? 'read' : /^Watching/.test(text) ? 'look'  : /^(Listening|Building)/.test(text) ? 'beat' : /^Saving/.test(text) ? 'save' : '';
        const flow = auFlow || (step ? [step] : []);
        const k = flow.indexOf(step);
        const exact = ['dot', 'read', 'look'].includes(step);   // reading and watching have a real percentage
        $('#au-busy-t').textContent = auFlow ? makingLabel() + '…' : (step ? AU_STEPS[step] + '…' : text);
        const pc = auFlow ? jobPc(flow, step, exact ? prog : .5) : exact ? Math.round(prog * 100) : null;   // (1.5.5) the whole job, the same number as on the tab
        $('#au-busy-pc').textContent = pc != null ? pc + ' %' : '';
        $('#au-bar').classList.toggle('indet', pc == null);
        $('#au-prog').style.width = pc != null ? pc + '%' : '';
        $('#au-busy-steps').innerHTML = flow.length > 1 ? flow.map((s, i) => `<li class="${i < k ? 'done' : i === k ? 'now' : ''}">${AU_STEPS[s]}</li>`).join('') + (auFlow && cur?.also ? `<li>Then the one for your ${lqFor(cur.also)}, quickly</li>` : '') : '';   // (1.170.0: both toys, one after the other)
        $('#au-busy-note').textContent = step === 'dot' ? 'Hero reads every frame of the beat bar once. Changes after that are quick.' : step === 'read' ? 'Only the first time for this video – afterwards changes play instantly.'
            : step === 'look' ? 'A small AI on your PC watches the whole video once, for its story. The next script for it is quick.' : '';
        if (auFlow) mkNow(step === 'beat' ? 'write' : step, exact ? prog : null, pc);
        stageBusy(auFlow ? mkDoing() || makingLabel() : AU_STEPS[step] || text, false, pc);
        if (auFlow) tabProg(flow, step, exact ? prog : .5);
        return;
    }
    tabProg(null);
    const st = $('#au-status');
    st.innerHTML = html;
    st.classList.toggle('ok', /class="ok-t"/.test(html));
    st.classList.toggle('warn', /class="warn-t"/.test(html));
    st.classList.toggle('err', /class="err-t"/.test(html));
    if (!auFlow) stageBusy(null);   // (1.22.0: another tab drew the cards new, and the number on the video was gone)
}
/** 1.3.7 – the steamygen tab while a steamyscript is made: the whole job's % (reading the sound ~15 %, the look ~80 %,
 *  the rest quick), a flowing badge and a glowing line under the tab; "✓ ready" for a moment at the end. Shown from the
 *  other tabs – on steamygen itself the card and the video say it already. null = away, 'done' = finished. */
let tabProgT = 0;
function jobPc(flow, step, prog) {
    const W = { dot: .6, read: .15, look: .8, beat: .03, save: .02 }, w = s => W[s] || .05;
    const tot = flow.reduce((a, s) => a + w(s), 0) || 1, k = Math.max(0, flow.indexOf(step));
    return Math.min(99, Math.round((flow.slice(0, k).reduce((a, s) => a + w(s), 0) + w(step) * clamp(prog, 0, 1)) / tot * 100));
}
function tabProg(flow, step, prog) {
    const el = $('#tab-gen-prog'), tab = $('.tab[data-view="fun"]'); if (!el || !tab) return;
    if (flow === 'done') {
        clearTimeout(tabProgT); tab.classList.remove('making'); tab.style.removeProperty('--p');
        el.textContent = '✓ ready'; el.classList.add('done'); el.classList.remove('hidden');
        tabProgT = setTimeout(() => { el.classList.add('hidden'); el.classList.remove('done'); }, 6000);
        return;
    }
    if (!flow) { if (!el.classList.contains('done')) { el.classList.add('hidden'); tab.classList.remove('making'); tab.style.removeProperty('--p'); } return; }
    const pc = jobPc(flow, step, prog);
    clearTimeout(tabProgT); el.classList.remove('done');   // (1.3.22: shown also while you're on steamygen – user: "the timer inside the tab too")
    el.textContent = pc + ' %'; el.classList.remove('hidden');
    tab.classList.add('making'); tab.style.setProperty('--p', pc / 100);
}
/** The badge on the video while a steamyscript is being made (null = away; ok = a short green "done"). */
const makingLabel = () => makingKind() === 'hero' ? 'Making the steamyheroscript' : 'Making the steamybeatscript';   // (1.116.4)
/** 1.3.0: Cancel while it's made – the AI stops, nothing of it is kept (nothing is saved before the end anyway) */
function cancelMake() {
    const c = cur;
    if (!c || !auFlow) return;
    if (c.makeCancel) return;
    c.makeCancel = true;
    eyStop(c.eyesN); invoke('hero_bar_stop').catch(() => {}); invoke('sound_stop', { path: c.info.video_path }).catch(() => {});
    // 1.170.0 (TODO 214, the user: "canceling a script in gen takes a while and there is no indicator of what is happening"): nothing waits for the
    // step that runs any more (it ends by itself in the background). Only a script that's being written right now is finished first, then thrown away
    if (c.halt && !c.makeSaving) return c.halt();
    mkDraw();
    stageBusy('Stopping…'); $('#au-busy-t').textContent = 'Stopping…'; $('#au-busy-note').textContent = 'The script is being saved this second. It’s thrown away right after.';
}
const MAKE_STOP = 'steamytoy-stopped';
/** 1.216.0 (the user: "We need the glitch animation for this middle part when it arrives and then when it is done"): STEAMING, the number and Cancel come in
 *  and go out with a glitch. Going out it's a copy, so the green ✓ note can come at once. None with fewer animations */
let sbKey = null; const SB_MS = 460;
function sbGlitch(b, out) {
    if (!b || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!out) { b.classList.remove('sb-in'); void b.offsetWidth; b.classList.add('sb-in'); clearTimeout(b._in); b._in = setTimeout(() => b.classList.remove('sb-in'), SB_MS + 60); return; }
    out.className = 'stage-busy big sb-out'; out.removeAttribute('role'); out.setAttribute('aria-hidden', 'true'); out.inert = true; out.removeAttribute('id'); out.querySelectorAll('[id]').forEach(e => { if (e.id === 'stage-busy-pc') e.className = 'sb-pc'; e.removeAttribute('id'); });
    b.after(out); setTimeout(() => out.remove(), SB_MS);
}
function stageBusy(text, ok = false, pc = null, q = null) {
    const b = $('#stage-busy'), key = cur?.info?.key || null, had = b.classList.contains('big') && !b.classList.contains('hidden'), will = !ok && text != null && makingNow(); if (stm && pc != null) stm.pc = pc;   // (1.79.0: the steam gets thicker with it)
    if (had && !will && !makingNow() && key === sbKey && b.offsetWidth) sbGlitch(b, b.cloneNode(true));
    if (will && (!had || key !== sbKey) && !(sbKey === key && performance.now() - (b._gone || -9e9) < 400)) sbGlitch(b);   // (drawn anew in the same moment: it never left)
    if (will) sbKey = key; else if (had) b._gone = performance.now();
    b.classList.toggle('big', !ok && text != null && makingNow());
    $('#stage-busy-pc').textContent = pc != null && !ok ? pc + ' %' : ''; b.style.setProperty('--pc', pc != null && !ok ? Math.max(0, Math.min(100, +pc || 0)) + '%' : '0%'); $('#stage-busy-left').textContent = pc != null && !ok && makingNow() ? makeLeft(pc, q) : '';
    $('#stage-busy-x')?.classList.toggle('hidden', !auFlow || ok || text == null || text === 'Stopping…');
    if (text == null) { if (!b.classList.contains('ok')) { clearTimeout(stageBusyT); b.classList.add('hidden'); } return; }   // (1.0.5: the ✓ note keeps its timer)
    clearTimeout(stageBusyT);
    b.classList.remove('hidden'); b.classList.toggle('ok', ok);
    $('#stage-busy-t').textContent = text;
    if (ok) stageBusyT = setTimeout(() => { b.classList.add('hidden'); b.classList.remove('ok'); }, 3500);
}
// (1.66.15, the user: "do it" – protect edited copies) a copy edited by hand in steamyedit ("… – edited") keeps its edits:
// steamygen's settings don't remake it; "Tune the original" plays the one it came from, where they work as before
// (1.127.0) an edited steamyscript says so inside (its name is plain: CLIP (2).steamyscript)
const handEdited = (c = cur) => !!(c?.auto && (/ – edited( \d+)?\.funscript$/i.test(c.autoPath || '') || (/\.steamyscript$/i.test(c.autoPath || '') && !!c.script?.meta?.edited)));
function renderLocked() {
    const old = oldScript(), lock = handEdited() || old, box = $('#au-top');
    let el = $('#au-locked');
    if (!el && box) { el = document.createElement('div'); el.className = 'au-locked hidden'; el.id = 'au-locked'; box.prepend(el); }
    { const x = $('#au-ctrl'); x.classList.toggle('locked', lock); x.inert = lock; }
    $('#v-fun')?.classList.toggle('hand-ed', lock);   // (its Update and "saves itself" don't apply: they'd remake it)
    if (!el) return;
    el.classList.toggle('hidden', !lock);
    if (!lock) return;
    if (old && !handEdited()) {   // (1.109.0)
        const a = cur.auto;
        el.innerHTML = `<b>Plays as it is</b><span>${a.joi || a.engine ? 'steamytoy doesn’t make this kind of script any more.' : 'It was made for strokers before 1.125.0, so its settings don’t work any more.'} This one still plays, and you can edit, export or delete it.</span>`
            + `<div class="au-locked-btns"><button class="s-btn s-btn-primary" id="au-locked-edit">Edit it →</button><button class="s-btn" id="au-locked-go">Make a Beat too</button></div>`;
        $('#au-locked-edit').onclick = () => enDirect();
        const go = $('#au-locked-go'); if (go) go.onclick = slAnother;
        return;
    }
    const orig = lockedOriginal();
    // (1.66.16, the user: "i have the edited selected but i cant edit it???????") say where it's edited, with that as the main button
    el.innerHTML = `<b>✍ Your hand-edited copy</b><span>You change it in edit. The sliders here would make it new from the music and undo your edits, so they're only for the original.</span>`
        + `<div class="au-locked-btns"><button class="s-btn s-btn-primary" id="au-locked-edit">Edit it →</button>${orig ? '<button class="s-btn" id="au-locked-go">Use the sliders on the original</button>' : ''}</div>`;
    $('#au-locked-edit').onclick = () => enDirect();
    const go = $('#au-locked-go'); if (go) go.onclick = tuneOriginal;
}
/** the copy it came from: the plain one, else the newest copy that isn't edited by hand */
function lockedOriginal() {
    const l = (cur?.copies || []).filter(x => x.way === cur.playing && x.kind === genKind() && !x.main && !/^edited( \d+)?$/i.test(x.label || ''));
    return l.find(x => !x.label) || l.sort((a, b) => b.secs - a.secs)[0] || null;
}
async function tuneOriginal() {
    const c = cur, o = lockedOriginal(); if (!c || !o) return;
    try { await invoke('script_copy_use', { key: c.info.key, path: o.path }); } catch (e) { fail(e); return; }
    if (cur !== c) return;
    await chooseScript(c.playing, { force: true, quiet: true });
    toast('Plays the original now – the sliders work on it. Your hand-edited copy is kept in the list above.', 5000);
    sclCopies(true);
}
function renderAuto() {
    setTimeout(hdSide, 0);   // (1.116.0: Hero's dot and its line)
    setTimeout(renderLocked, 0);
    setTimeout(tabSums, 0);
    setTimeout(sawRender, 0);   // (1.139.0, research 15: What it saw)
    setTimeout(renderFine, 0);   // funscript ↔ steamyscript: Toy feel shows (and the engine gets) the right thing
    const other = otherMaker(), on = !!cur?.auto && !other;
    $('#fun-studio')?.classList.toggle('mk-other', other);
    $('#au-ctrl').classList.toggle('hidden', !on);
    $('#au-state').classList.toggle('hidden', !on);
    const ask = !!cur && ((!cur.auto && !cur.script && !cur.error) || otherKind());
    $('#au-ask').classList.toggle('hidden', !ask);
    if (ask) { askWords(); $('#au-name').innerHTML = scriptBadge({}); }
    if (ask && !cur.auto) sndCheckSoon(cur); else $('#snd-tip')?.classList.add('hidden');
    $('#au-status').classList.toggle('hidden', ask);
    // the steamyscript section: only for videos that don't have their own funscript
    const noStudio = !cur || (!!cur.script && !cur.auto);
    $('#fsec-auto').classList.toggle('hidden', noStudio);
    $('#f-play').classList.toggle('no-studio', noStudio);   // the right sidebar only when there's a steamyscript (or none yet)
    ftSync();
    if (!cur) { auStatus(''); return; }
    if (!on) return;
    const p = cur.auto, pc = x => Math.round(x * 100);
    // this video's steamyscript saves itself (0.17.1) – the header only says where it stands
    auSaved();
    $('#au-undo').disabled = !cur.openAuto || (sameAuto(cur.auto, cur.openAuto) && !!cur.auto.edge === !!cur.openAuto.edge);
    ssDraw(); beatAiRow(p); eyesRow(p); addsRow(p); if (typeof tpRender === 'function') tpRender(); updRow();
    // 2 – frequencies
    const lo = p.freq_lo ?? 30, hi = p.freq_hi ?? 250;
    $('#au-freq-v').textContent = `${fmtHz(lo)} – ${fmtHz(hi)}`;
    $$('#au-pre button').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - lo) < 1 && Math.abs(+b.dataset.hi - hi) < 1));
    renderSpectrum();
    // 3 – movement
    const shape = ['rhythm', 'beats'].includes(p.shape) ? p.shape : 'sound', sound = shape === 'sound', rhythm = shape === 'rhythm';
    $$('#au-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === shape));
    setRange($('#au-dens'), pc(p.density));
    $('#au-dens-v').textContent = rhythm ? (p.density < .35 ? 'every other beat' : p.density < .7 ? 'every beat in the drops' : 'every beat')   // (1.198.2: a stroker has the vibrator's hits)
        : sound ? (p.density < .25 ? 'smooth' : p.density < .6 ? 'medium' : p.density < .85 ? 'fine' : 'very fine')
        : (p.density < .25 ? 'few, slow' : p.density < .6 ? 'medium' : p.density < .85 ? 'many' : 'very many');
    $('#au-dens-l').textContent = rhythm ? 'every other beat' : sound ? 'smooth outline' : 'few, slow moves';
    $('#au-dens-r').textContent = rhythm ? 'every beat' : sound ? 'every wiggle' : 'many, fast moves';
    $('#au-sens-f').classList.toggle('hidden', rhythm);   // "On the beat" doesn't use it
    $('#au-edge').classList.toggle('hidden', !rhythm); $('#au-edge').classList.toggle('s-on', !!p.edge);
    setRange($('#au-sens'), pc(p.sensitivity));
    $('#au-sens-v').textContent = p.sensitivity < .25 ? 'ignored' : p.sensitivity < .6 ? 'some count' : p.sensitivity < .85 ? 'most count' : 'all count';
    // 4 – range + dynamics (dynamics = the opposite of evenness)
    const f = pc(p.floor), d = pc(p.depth);
    $('#au-floor').value = f; $('#au-depth').value = d;
    $('#au-dsel').style.left = f + '%'; $('#au-dsel').style.right = (100 - d) + '%';
    $('#au-range-v').textContent = `${f} – ${d}`;
    $$('#au-nud2 input').forEach(i => { if (document.activeElement !== i) i.value = i.dataset.rn === 'floor' ? f : d; });   // (1.139.0, research 13)
    setRange($('#au-dyn'), 100 - pc(p.evenness)); $('#au-dyn-v').textContent = (100 - pc(p.evenness)) + ' %';
    $('#au-dyn').closest('.au-sl')?.classList.toggle('hidden', !!p.bar);   // (1.150.0, knobs1500: Hero's hits follow the bar, Dynamics changed nothing there)
    renderAP(p);
    renderHand(p);
    renderOlder(p);
    const nm = $('#au-name');
    if (nm) { const lk = cur?.autoPath ? scriptLook(cur.autoPath, p?.engine) : {}; const h = scriptBadge(lk); if (nm.innerHTML !== h) nm.innerHTML = h; }
    renderKind();
    $('#au-fname').textContent = '“video name steamybeatscript vibe”';
    renderSongMap();
    drawAutoLine();
}
// ------------------------------------------------------------------ the song map (what "On the beat" heard)
const MAP_KINDS = {
    'drop': ['Drop', 'the bass comes in hard – the strongest hits'],
    'build-up': ['Build-up', 'the music winds up to a drop – stronger and faster towards it'],
    'groove': ['Groove', 'a steady beat, not as hard as a drop – medium hits'],
    'pump': ['Pump', 'only the bass drops out for a moment – softer pulses on the beat'],
    'break': ['Break', 'the music stops for a moment – the toy too'],
    'calm': ['Calm', 'no steady beat (intro, talking) – it follows the sound softly'],
};
function renderSongMap() {
    const el = $('#au-map'), lg = $('#au-legend'), note = $('#au-note');
    const map = cur?.autoMap, rhythm = (cur?.auto?.shape || 'rhythm') === 'rhythm';
    note.innerHTML = rhythm ? (cur?.autoNote || '') : '<span class="dim">The song map is for “On the beat” (pick that in How it moves).</span>';
    const dur = map?.sections?.length ? map.sections[map.sections.length - 1][2] : 0;
    const show = rhythm && dur > 0;
    el.classList.toggle('hidden', !show); lg.classList.toggle('hidden', !show);
    $('#au-map-q').classList.toggle('hidden', !show);
    if (!show) { el.innerHTML = ''; lg.innerHTML = ''; return; }
    if (el.dataset.for === cur.info.key + '|' + JSON.stringify(map.sections.slice(0, 3)) + map.sections.length) return;
    el.dataset.for = cur.info.key + '|' + JSON.stringify(map.sections.slice(0, 3)) + map.sections.length;
    const pc = t => (t / dur * 100).toFixed(3) + '%';
    const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    let html = map.sections.map(([k, a, b]) => `<i class="k-${k}" style="left:${pc(a)};width:${pc(Math.max(b - a, dur / 400))}" data-t="${a}" title="${MAP_KINDS[k]?.[0] || k} · ${mmss(a)}–${mmss(b)}"></i>`).join('');
    // a dashed line where the tempo changes (a PMV switching songs)
    const tempos = (map.tempos || []).filter(t => t[2] > 0);
    tempos.slice(1).forEach(t => { html += `<b class="tc" style="left:${pc(t[0])}" title="${Math.round(t[2])} BPM from ${mmss(t[0])}"></b>`; });
    el.innerHTML = html + '<b class="ph" id="au-map-ph"></b>';
    const kinds = Object.keys(MAP_KINDS).filter(k => map.sections.some(s => s[0] === k));
    lg.innerHTML = kinds.map(k => `<span class="k-${k}" data-help="${esc(MAP_KINDS[k][1])}">${MAP_KINDS[k][0]}</span>`).join('')
        + (tempos.length > 1 ? '<span class="k-tempo" data-help="The tempo changes here. Usually the video switches to the next song.">new tempo</span>' : '');
}
function songMapPlayhead() {
    const ph = document.getElementById('au-map-ph'), map = cur?.autoMap;
    if (!ph || !map?.sections?.length) return;
    const dur = map.sections[map.sections.length - 1][2];
    ph.style.left = Math.min(100, ($('#video').currentTime || 0) / dur * 100).toFixed(3) + '%';
}
/** The song map of a steamyscript saved earlier – from its kept sound analysis (never changes what plays). */
async function loadSongMap(c) {
    if (!c?.auto || (c.auto.shape || 'rhythm') !== 'rhythm') return;
    try {
        let r = await invoke('autogen_map', { key: c.info.key, videoPath: c.info.video_path, params: c.auto });
        if (cur !== c) return;
        if (cur !== c || !r) return;
        if (!c.autoNote) c.autoNote = autoNote(r);
        c.autoMap = r.map || null;
        renderSongMap();
    } catch (_) { /* no map – nothing to show */ }
}
/** The little line at the top: the script 10 s before and after the playhead. */
function drawAutoLine() {
    const cv = $('#au-line');
    if (!cv || !cur?.auto || !cv.getClientRects().length) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const pts = cur.script?.points; if (!pts?.length) return;
    const now = ($('#video').currentTime || 0) * 1000, span = 10000;
    const x = t => (t - now + span) / (2 * span) * w, y = v => h - 4 - v / 100 * (h - 8);
    // first point just left of the window
    let i = 0, a = 0, b = pts.length - 1;
    while (a <= b) { const m = (a + b) >> 1; if (pts[m][0] < now - span) { i = m; a = m + 1; } else b = m - 1; }
    g.beginPath();
    for (let k = i, first = true; k < pts.length; k++) {
        const [t, v] = pts[k];
        if (first) { g.moveTo(x(t), y(v)); first = false; } else g.lineTo(x(t), y(v));
        if (t > now + span) break;
    }
    g.strokeStyle = '#ff3df2'; g.lineWidth = 1.5; g.stroke();
}
everyFrame(() => !!cur?.auto && document.getElementById('v-fun')?.classList.contains('on'), () => { if (cur?.auto) { drawAutoLine(); songMapPlayhead(); } });
/** Shows a new steamyscript (from build or tune) in the player. */
/** "130 BPM · drops at 0:30 and 1:44" – or why "On the beat" followed the sound instead. */
const autoNote = r => !r?.note ? '' : (/^No steady beat/.test(r.note) ? `<span class="warn-t">⚠ Warning:</span> ${esc(r.note)}` : `♪ ${esc(r.note)}`);
function applyAuto(r) {
    if (cur) { cur.autoNote = autoNote(r); cur.autoMap = r.map || null; }
    if (cur?.auto && r.map?.recipe && cur.auto.auto_recipe === 'auto') {
        const [id, why] = r.map.recipe;
        Object.assign(cur.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: cur.auto.cut_accent ?? .6 });
        cur.autoWhy = `Picked by itself: ${AP_RECIPES[id]?.name || id} – ${why}.`;
    } else if (cur?.auto?.auto_recipe === 'auto') { cur.auto.auto_recipe = ''; cur.auto.cut_accent ??= .6; }   // (what it plays with without one)
    styleSettle(cur);
    cur.script = { path: cur.autoPath || '', actions: r.actions, duration_ms: r.duration_ms, points: r.points, meta: cur.script?.meta, form: /\.steamyscript$/i.test(cur.autoPath || '') ? 'steamyscript' : 'funscript', steamy: cur.script?.steamy };   // (1.127.0: the steamy part comes from the file, `script_steamy`)
    cur.error = null; if (typeof pcNew === 'function') pcNew();
    renderScriptInfo(); renderSongMap(); sync();   // the map that came with this script, right away
}
/** The video's sound analysis kept from an earlier read – no need to read the (maybe huge) video again. */
async function loadKeptSound(c) {
    try {
        const db = await invoke('autogen_cached', { key: c.info.key, videoPath: c.info.video_path });
        if (!Array.isArray(db)) return false;
        if (db.length === BANDS.length) c.bandDb = db;
        if (cur === c) renderAuto();
        return true;
    } catch (_) { return false; }
}
async function readAudio(c, live = () => true) {
    auStatus('Reading the audio… 0 %', 0);
    const env = await decodeEnvelope(c.info.video_path, p => { if (cur === c && live()) auStatus(`Reading the audio… ${Math.round(p * 100)} %`, p); });   // (throws 'no-audio')
    // average level per band (dB) for the little spectrum
    c.bandDb = env.bands.map(b => { let s = 0; for (const x of b) s += x; return 10 * Math.log10(s / Math.max(1, b.length) + 1e-12); });
    if (cur === c) renderAuto();
    return env;
}
const SPEC_L = Math.log(20), SPEC_R = Math.log(4000);
// The picker shows one column per band. Position 0..1 across it: whole columns per band, log scale inside a
// column – so the pink selection lines up exactly with the bars.
function specPos(hz) {
    const h = clamp(hz, BANDS[0][0], BANDS[BANDS.length - 1][1]);
    const j = Math.max(0, BANDS.findIndex(([a, b]) => h <= b));
    const [a, b] = BANDS[j];
    return (j + Math.log(h / a) / Math.log(b / a)) / BANDS.length;
}
function specHz(f) {
    const x = clamp(f, 0, 1) * BANDS.length, j = Math.min(BANDS.length - 1, Math.floor(x));
    const [a, b] = BANDS[j];
    return a * Math.pow(b / a, x - j);
}
function renderSpectrum() {
    const el = $('#au-spec'), p = cur?.auto;
    if (!p) return;
    const lo = p.freq_lo ?? 30, hi = p.freq_hi ?? 250;
    const used = ([a, b]) => Math.min(Math.log(b), Math.log(hi)) - Math.max(Math.log(a), Math.log(lo)) > 0;
    const at = f => `calc(6px + (100% - 12px) * ${f.toFixed(4)})`;
    const fl = specPos(lo), fh = specPos(hi);
    const sel = `<div class="sel" style="left:${at(fl)};right:calc(6px + (100% - 12px) * ${(1 - fh).toFixed(4)})"></div>`
        + `<b class="hd lo" style="left:${at(fl)}"></b><b class="hd hi" style="left:${at(fh)}"></b>`;
    if (!cur.bandDb) {
        // an older steamyscript: its sound levels aren't saved – they're measured on the first change
        el.innerHTML = BANDS.map(b => `<i class="${used(b) ? 'on' : ''}" style="height:6%"><span>${fmtHz(b[0])}</span></i>`).join('') + sel
            + '<em class="nolv">Sound levels show after your first change</em>';
        return;
    }
    const max = Math.max(...cur.bandDb), floor = max - 40;
    el.innerHTML = BANDS.map((b, j) => {
        const h = Math.max(4, Math.min(100, (cur.bandDb[j] - floor) / 40 * 100));
        return `<i class="${used(b) ? 'on' : ''}" style="height:${h}%"><span>${fmtHz(b[0])}</span></i>`;
    }).join('') + sel;
}
/** (1.4.10) the script that played before making another one – back (true), or there was none */
function putBefore(c) { const b = c.before; c.before = null; if (!b) return false; Object.assign(c, b); return true; }
/** (1.173.0, new bug 7) Hero made again with other places, and nothing came of it: with the old Hero script its old places come back too.
 *  Without one the new places stay, so Hero doesn't ask twice */
function hdPlacesBack(c, old) {
    const was = c.hdWas; c.hdWas = null; if (was == null || !old) return;
    try { localStorage.setItem('st-hero-spot-' + c.info.key, was); } catch (_) {}
    if (cur?.info?.key === c.info.key && isHero(cur)) hdSide();
}
/** Cancel took effect: back to how the video was – no script, nothing saved */
function makeCancelled(c) {
    flowEnd(c); c.makeCancel = false; c.halt = null; c.also = '';
    c.hdStay = c.wantHero || c.heroNow || isHero(c);   // (1.176.0: stopped, not deleted: the places you just showed Hero stay while the clip is open)
    c.wantHero = false; c.heroNow = false;   // (bug hunt F71: a Hero cancelled early made the next "Start over" a Hero too)
    if (!putBefore(c)) { c.auto = null; c.autoPath = null; c.savedAuto = null; }
    hdPlacesBack(c, isHero(c));
    stageBusy(null); $('#stage-busy').classList.add('hidden');
    if (cur === c) { renderAuto(); renderScriptInfo?.(); auStatus(''); if (!c.script && !c.auto) gpShow(); }   // (1.176.0, the user: "if i press cancel i only have the option to create a beatscript? that aint right": the four cards again)
    toast('Stopped – nothing of it was kept.');
}
/** Beat (and Hero): for the toy picked on the card (1.125.0, TODO 139: a stroker again; 1.109.0 – 1.124.0 vibrators only) */
async function autogenFirst() {
    const c = cur; if (!c?.info) return;
    const kind = (typeof gpFor !== 'undefined' && gpFor) || genKind(); pickKind = kind;
    c.makeCancel = false; c.makeSaving = false;
    $('#au-status').classList.remove('hidden');
    // (1.18.0) a change still being saved is finished first – its end came into the making and stopped it
    if (c.dirty && c.autoPath) await autoSave(false, true); else await c.saving?.catch(() => {});
    if (cur !== c || auFlow) return;
    clearTimeout(autoT); clearTimeout(autoSaveT); c.makeN = (c.makeN || 0) + 1;
    // (1.4.10) making the other maker's script (or the other toy's version): what plays now comes back if it's stopped
    feelFresh(c);
    c.before = c.auto ? { auto: c.auto, autoPath: c.autoPath, savedAuto: c.savedAuto, openAuto: c.openAuto, autoKind: c.autoKind } : null;
    const way = c.wantHero ? 'hero' : '', again = way && c.heroWas ? lookOf(c) : null;   // (1.190.0: a Hero made again for a moved arrow keeps its style and its helper)
    c.auto = autoDefaults(kind, way);
    const ds = again !== null || way && c.heroWas ? styleById(c.heroWas.style) || defaultStyleFor(kind, way) : defaultStyleFor(kind, way);
    (c.looks ||= new Map()).set('', again); c.lookNew = true; lookHere();   // (1.169.0: a new script starts without a helper, or with its style's)
    if (ds) { if (!(way && c.heroWas)) applyStyleHelper(ds); applyStyleExtra(ds, c); }   // (1.150.1: with what it adds and the feel)
    c.autoPath = null; c.savedAuto = null; c.autoKind = kind;   // a new file for this version
    renderAuto();
    // (1.116.4) Hero: no watching the whole video (its extras start off), reading the dot instead
    const steps = c.wantHero ? ['dot', 'beat', 'save'] : [...(eyFor(c) && c.auto.eyes !== false ? ['look'] : []), 'beat', 'save'];
    mkStart(c, kind, steps);
    setFlow(['read', ...steps]); slStage();
    video().pause();   // (1.4.6) it plays once the script is ready
    renderScriptInfo();      // (a video with a funscript: "Make a steamyscript too" goes away while it's made)
    // the card opens and comes into view, so the progress can't be missed
    const card = $('#fsec-auto');
    if (card && !card.open) { card._quiet = true; card.open = true; }
    auStatus('Reading the audio… 0 %', 0);
    requestAnimationFrame(() => $('#au-busy').scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    // (1.170.0) W: what's waited for, or Cancel, whichever comes first; `live`: this making still runs
    const run = c.makeN, live = () => c.makeN === run && !!auFlow && !c.makeCancel; let halt; const gone = new Promise((_, no) => { halt = no; }); gone.catch(() => {});
    c.halt = () => halt(new Error(MAKE_STOP)); const W = p => Promise.race([p, gone]);
    try {
        let r, env = null;
        const kept = await W(loadKeptSound(c));
        let had = kept;   // (had: the program holds the sound, so the script is written from it)
        if (kept) setFlow(steps);
        else { env = await W(readAudio(c, live)); if (cur !== c) return; }
        if (c.makeCancel) return makeCancelled(c);
        // 1.171.0 (TODO 215) the tempo and the song's parts come first, so the path can say them while the video is watched
        if (c.auto.beat_ai && !c.wantHero) { mkNow('read', 1); c.auto.beat_ai = await W(clBeats(c)); if (cur !== c) return; }
        try {
            const h = await W(invoke('autogen_hear', { key: c.info.key, env: kept ? null : env, params: c.auto, videoPath: c.info.video_path })); if (cur !== c) return;
            if (h?.silent) { gpNoSound(c); return; }
            if (h) { had = true; mkFound({ map: h.map || null, heard: true }); }
        } catch (e) { if (e?.message === MAKE_STOP) throw e; }
        if (c.makeCancel) return makeCancelled(c);
        if (eyFor(c) && c.auto.eyes !== false && !c.wantHero) {
            auStatus('Watching the video… 0 %', 0);
            let un = () => {}; try { un = await listen('eyes-found', f => { if (cur === c && live() && f[0] === c.eyesN) mkFound({ cuts: f[1], hot: f[2] }); }); } catch (_) {}
            try { await W(clEyes(c, p => { if (cur === c && live()) auStatus(`Watching the video… ${Math.round(p * 100)} %`, p); })); } finally { un(); }
            if (cur !== c) return;
            mkFound(c.auto.look ? { cuts: c.auto.look.cuts?.length || 0, hot: c.auto.look.show?.length || 0, saw: true } : { saw: false });
            if (c.makeCancel) return makeCancelled(c);
        }
        const cutsBy = scanCuts(c); if (!c.wantHero) await W(cutsBy); if (cur !== c) return;   // (1.176.0: for Hero beside the bar's reading, not a silent wait before it)
        if (c.makeCancel) return makeCancelled(c);   // (1.116.4: a Cancel during the cuts didn't stop it before the dot was read)
        if (c.wantHero) {   // (1.115.0) a steamyheroscript: the beat bar's dots are the beats
            c.wantHero = false; c.heroNow = true;   // (1.116.0: still Hero while the dot is read: red, the head says Hero)
            auStatus('Reading the beat bar…', 0);
            const dur = c.info.duration || video().duration || 0; let un = () => {};   // (1.176.0: a clip that's open for the first time has no length in the library yet)
            try { un = await listen('bar-progress', p => { const s = (c.heroFrom || 0) + +p; if (cur === c && live()) auStatus(`Reading the beat bar… ${dur ? Math.min(99, Math.round(s / dur * 100)) + ' %' : ''}`, dur ? Math.min(.99, s / dur) : 1); }); } catch (_) {}
            // (1.116.0: only inside the dot the user placed; 1.117.0: one dot per part of the video, each read from its time to the next)
            const parts = hdAll(c.info.key).filter(p => p.x != null).sort((a, b) => a.from - b.from);
            let bar = null, noFf = false;
            try { for (let i = 0; i < parts.length; i++) {
                const p = parts[i], to = parts[i + 1]?.from;
                c.heroFrom = p.from / 1000;
                // (1.130.2, the user as a fresh user: "hero does not work" – no FFmpeg yet, and that came out as "Nothing bursts inside your dot")
                const b = await W(invoke('hero_bar', { key: c.info.key, videoPath: c.info.video_path, spot: { x: p.x, y: p.y, size: p.size, ...(p.lx != null ? { lane: [p.lx, p.ly] } : {}) }, from: p.from, len: to != null ? to - p.from : null })
                    .catch(e => { if (/FFmpeg/.test(String(e?.message || e))) noFf = true; return null; }));
                if (noFf) { bar = null; break; }
                if (cur !== c || c.makeCancel) { bar = null; break; }
                if (!b) continue;
                bar = bar || { beats: [], rests: parts[0].from > 1000 ? [[0, parts[0].from]] : [], x: p.x, y: p.y, rgb: [0, 0, 0] };
                bar.beats.push(...b.beats); bar.rests.push(...b.rests);
            } } finally { un(); }
            if (bar && parts.length > 1) bar.parts = parts.map(p => ({ from: p.from, x: p.x, y: p.y, size: p.size }));
            c.heroNow = false; c.heroFrom = 0;   // (cancelled or not: from here the bar says it)
            if (cur !== c) return;
            if (c.makeCancel) return makeCancelled(c);
            if (noFf) { setFlow(null); if (!putBefore(c)) c.auto = null; renderAuto(); auStatus(''); hdPlace(); openAiPop('hero', () => {}); return; }   // (the dots stay; once it's here, Make it)
            if (!bar) { setFlow(null); if (!putBefore(c)) c.auto = null; renderAuto(); auStatus(''); c.heroNow = false; toast('No beats landed at your arrow. Check that its ring sits where they land.', 7000); hdPlace(); return; }
            hqSaidNone(c.info.key, bar, parts[0].from, dur * 1000);
            mkFound({ dots: bar.beats.length }); c.auto.bar = bar; c.auto.beat_ai = false; c.auto.hero_shift = 0; delete c.auto.hero_add; delete c.auto.hero_drop; delete c.auto.hero_plain; c.hdHist = []; c.heroCheck = true; c.heroNow = false;
            // (1.116.1, the user: "it should strictly follow the cock hero" · "Have nearly every beat feature that modifies the script disabled at first")
            c.auto.eyes = false;
            // (1.131.0, TODO 187 picks 1, 2, 3) how strong can follow the song, with a finale and Edge mode; since 1.191.0 all of it waits for a click
            c.auto.hero_more = true; heroBegin(c);   // (1.190.0: with the feel of Hero's ★ style, or Plain Hero. One made again gets its own back below)
            // (1.163.0) made again after a place changed: the thickness, the shape, the line's shift and your own hits stay
            if (c.heroWas) for (const [k, v] of Object.entries(c.heroWas)) { if (v == null) delete c.auto[k]; else c.auto[k] = v; }
            c.heroWas = null; await W(cutsBy); if (cur !== c) return;
        }
        if (c.auto.beat_ai) {
            auStatus('Listening for the beat…', 1);
            const ok = await W(clBeats(c)); if (cur !== c) return;
            if (c.makeCancel) return makeCancelled(c);
            c.auto.beat_ai = ok;
        }
        auStatus('Building the script…', 1);
        r = await W(had ? invoke('autogen_tune', { key: c.info.key, params: c.auto })
                 .catch(async e => { if (String(e?.message || e) !== 'need-audio' || !(await loadKeptSound(c))) throw e; return invoke('autogen_tune', { key: c.info.key, params: c.auto }); })   // (the queue had another clip's sound in hand)
                 : invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path }));
        if (cur !== c) return;
        if (r.silent) { gpNoSound(c); return; }
        if (!r.actions) { setFlow(null); if (!putBefore(c)) c.dirty = true; hdPlacesBack(c, !c.dirty && isHero(c)); renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> No clear beats found. Try a higher sensitivity or more movements.'); return; }
        if (c.makeCancel) return makeCancelled(c);
        c.before = null; c.makeSaving = true;
        applyAuto(r); mkFound({ hits: scriptHits(r.points, kind).length }); mkNow('save', null, 99);
        try { await autoSave(true); } finally { c.makeSaving = false; }
        flowEnd(c);   // (F72)
        if (c.makeCancel) { c.makeCancel = false; c.also = ''; c.heroCheck = false; if (cur === c) { await exLoad(); await gpCancel(); } hdPlacesBack(c, cur?.info?.key === c.info.key && isHero(cur)); return; }   // (Cancel in the second it was written)
        c.hdWas = null;   // (new bug 7: made, so the new places count)
        if (c.also && c.autoPath && !c.saveFailed) gpAlso(c); else c.also = '';   // (1.169.0: both toys)
        // (1.116.0) a fresh steamyheroscript: the AI view on, so the dot blinks on every beat and the user sees if it's right
        if (c.heroCheck) { c.heroCheck = false; if (cur === c) { try { video().currentTime = 0; } catch (_) {} if (!aiView) setTimeout(aiViewOnce, 300); } }   // (1.117.10, the user: "It should start from the beginning after it has finished steaming")
    } catch (e) {
        if (e?.message === MAKE_STOP) return makeCancelled(c);
        if (String(e?.message || e) === 'no-audio') { gpNoSound(c); return; }   // (1.95.1: the cards again, Beat greyed)
        flowEnd(c);   // (F72)
        c.wantHero = false; c.heroNow = false;   // (F71)
        if (cur !== c) return;
        const old = putBefore(c); if (!old) c.auto = null; hdPlacesBack(c, isHero(c)); renderAuto();
        auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`); if (!old && !c.script) { gpShow(); toast(`That didn’t work: ${e?.message || e}`, 7000); }
    }
}
let autoT = null;
// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)
// A steamyscript can carry "handmade" (who wrote it): its points weren't made from its settings. The card says so, and
// anything that would rebuild it from the music asks first; a copy is kept, and Undo puts the hand-made points back.
// ---- 0.28.9: an older steamyscript says so and offers to make it again (never by itself). 1.24.0: by the script's own version, through the queue
function renderOlder(p) {   // (1.116.0: never for a steamyheroscript: Beat's update would remake it without its dot)
    let el = $('#au-older');
    if (!el) { el = document.createElement('div'); el.className = 'au-older hidden'; el.id = 'au-older'; }
    const home = $('#au-top') || $('#au-ctrl');
    if (home && el.parentElement !== home) home.prepend(el);
    const x = p && !oldAuto(p) && !p.bar && cur?.autoPath && !p.handmade && !cur?.savedAuto?.handmade ? svParse(cur.script?.meta?.sv, cur.autoPath) : null, row = x?.old && lib.find(r => r.key === cur.info?.key);
    el.classList.toggle('hidden', !row);
    if (!row) return;
    const busy = lqQ.some(q => q.key === row.key && q.redo && (q.state === 'waiting' || q.state === 'running'));
    el.innerHTML = `<span><b>${SV_WORD[x.way]} ${svNew(x.way)} is here.</b> ${svSteps(x).slice(-2).reverse().map(s => esc(s.what)).join(' · ')}</span><button class="s-btn" id="au-older-go"${busy ? ' disabled' : ''}>${busy ? 'In the queue' : 'Update'}</button>`;
    $('#au-older-go').onclick = () => lqUpdate([row], x.slot);
}
function renderHand(p) {
    let el = $('#au-hand');
    if (!el) { el = document.createElement('div'); el.className = 'au-hand hidden'; el.id = 'au-hand'; ($('#au-top') || $('#au-ctrl'))?.prepend(el); }
    const who = (cur?.handOk ? '' : (p?.handmade || cur?.savedAuto?.handmade)) || '';
    el.classList.toggle('hidden', !who);
    if (who) el.innerHTML = `<b>✍ Hand-made${who && who !== 'yes' ? ' by ' + esc(who) : ''}</b><span>Written by hand on this song's beat – not from a style. The settings below are only where it started from; changing one rebuilds it from the music (it asks first, and Undo brings this one back).</span>`;
    if (who) { const s = $('#tab-feels-s'); if (s) s.textContent = 'hand-made'; const r = $('#tab-recipe-s'); if (r) r.textContent = 'hand-made'; }
}
let handCb = null;
/** true = wait: a hand-made steamyscript asks first (then runs `go` again, or puts the settings back). */
function handGate(go) {
    if (!(cur?.auto?.handmade || cur?.savedAuto?.handmade) || cur.handOk) return false;
    handCb = go;
    $('#hand-ask').classList.add('on');
    return true;
}
async function handAnswer(yes) {
    $('#hand-ask').classList.remove('on');
    const c = cur, go = handCb; handCb = null;
    if (!c?.auto) return;
    if (!yes) { c.auto = { ...(c.handAuto || c.savedAuto || c.auto) }; renderAuto(); toast('Kept the hand-made one'); return; }
    // (1.16.1) the points come from its own file – with the funscript playing, Undo wrote the funscript into it
    if (c.autoPath) {
        try {
            const [copy, points] = await invoke('hand_backup', { path: c.autoPath });
            c.handPoints = points; toast(`A copy of the hand-made one is kept: ${copy.split(/[\\/]/).pop()}`, 5000);
        } catch (e) { c.auto = { ...(c.handAuto || c.savedAuto || c.auto) }; if (cur === c) renderAuto(); fail(e); return; }   // no copy: it stays as it is
        if (cur !== c) return;
    }
    c.handAuto = { ...(c.savedAuto || c.auto), handmade: c.savedAuto?.handmade || c.auto.handmade };
    c.handOk = true; c.auto.handmade = '';
    go?.();
}
async function handUndo() {
    const c = cur;
    if (!c?.handPoints || !c.handAuto || !c.autoPath) return false;
    try {
        await invoke('hand_restore', { path: c.autoPath, points: c.handPoints, params: c.handAuto, key: c.info?.key });
        c.auto = { ...c.handAuto }; c.savedAuto = { ...c.handAuto }; c.openAuto = { ...c.handAuto }; c.dirty = false; c.handOk = false;
        c.script = { ...(c.script || {}), points: c.handPoints.map(x => [x[0], x[1]]) };
        renderAuto(); renderScriptInfo(); sync();
        toast('The hand-made steamyscript is back');
    } catch (e) { fail(e); }
    return true;
}
function autoTune() {
    if (!cur?.auto) return;
    if (handEdited() || oldScript()) { if (cur.savedAuto) cur.auto = { ...cur.savedAuto }; renderAuto(); return; }   // (1.66.15) never over hand edits, (1.109.0) never an old script
    if (handGate(autoTune)) return;
    if (typeof tbmGenPush === 'function') tbmGenPush();   // (1.124.0, TODO 137: gen's own undo / redo)
    cur.dirty = !cur.autoPath || !sameAuto(cur.auto, cur.savedAuto) || (cur.auto.style || '') !== (cur.savedAuto?.style || '') || !!cur.auto.edge !== !!cur.savedAuto?.edge; renderAuto();
    clearTimeout(autoT); const tn = cur.tuning = {}, tc = cur;   // (1.99.1: Fast export waits for the line of a change)
    // (1.128.0, TODO 178, research 9: sliders answer in milliseconds) the analysis is kept, only the line is made again – so a short
    // wait is enough, and an answer that comes back after a newer change was asked for is thrown away (never an older line over a newer one)
    const seq = ++autoTuneSeq;
    autoT = setTimeout(async () => {
        const c = cur, n = c.makeN;
        try {
            let r;
            try { r = await invoke('autogen_tune', { key: c.info.key, params: c.auto }); }
            catch (e) {
                if (String(e) !== 'need-audio') throw e;
                if (await loadKeptSound(c)) {               // read before: the kept analysis, instantly
                    if (cur !== c) return;
                    r = await invoke('autogen_tune', { key: c.info.key, params: c.auto });
                } else {
                    const env = await readAudio(c);         // first time: read the video's sound once
                    if (cur !== c) return;
                    r = await invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path });
                }
            }
            if (cur !== c || c.makeN !== n || c.gone || seq !== autoTuneSeq) return;   // (another one is being made by now, it was deleted, or a newer change is on its way)
            if (!r.actions) { auStatus('<span class="warn-t">⚠ Warning:</span> With these settings no beats are left. Try more sensitivity.'); return; }
            applyAuto(r);
            // no line of its own while tuning (it came and went with every change and moved the sidebar) – the header
            // says saving… / ✓ saved for this video; a warning or an error still shows here
            auStatus('');   // (worked – an older warning no longer applies)
            // (bug hunt F75) … or its first save failed: before, a script without a file was never tried again, the header said
            // "saving…" for good and the script was gone when the clip was left
            if (cur.dirty && (cur.autoPath || cur.saveFailed)) { clearTimeout(autoSaveT); autoSaveT = setTimeout(() => { if (cur === c && c.dirty) autoSave(false, true); }, 1200); }
        } catch (e) { auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`); }
        finally { if (tc.tuning === tn) tc.tuning = null; }
    }, 70);
}
let autoTuneSeq = 0;
/** (1.25.1) the switch under What it heard */
function beatAiRow(p) {
    const el = $('#au-beatai'); if (!el) return;
    const has = p?.ext_beats?.length >= 8;
    el.classList.toggle('hidden', !p || (p.shape || 'rhythm') !== 'rhythm' || aiHidden() || !(clBeatCan() || has));
    el.classList.toggle('s-on', !!p?.beat_ai && has);
}
/** (1.105.0) the switch beside it: Beat plays the video's story */
function eyesRow(p) {
    const el = $('#au-eyes'); if (!el) return;
    el.classList.toggle('hidden', !p || aiHidden() || !eyFor({ auto: p }));
    el.classList.toggle('s-on', p?.eyes !== false && !!(p?.look || p?.show));
}
/** (1.112.0, the user: "switches that turn all of of those extra things off so I can get to a point like it was before") what Beat adds,
 *  one switch each. The ones that need the eyes are greyed while it doesn't watch */
const PL_EYES = ['ladder', 'spikes', 'pace'];
/** (1.116.1) a new steamyheroscript starts with all of What Beat adds off: one hit per beat, nothing else (autoscript::hero_pure) */
const HERO_PLAIN = ['ladder', 'spikes', 'cuts', 'pace', 'finale', 'every', 'between', 'wild'];
function addsRow(p) {
    const box = $('#au-adds'); if (!box) return;
    $('#au-adds-card').classList.toggle('hidden', !p || oldScript(cur) || (p.shape || 'rhythm') !== 'rhythm' || !!p.bar);   // (1.117.9: Hero is its dot's beats alone)
    const sees = p?.eyes !== false && !!(p?.look || p?.show);
    for (const el of $$('#fun-studio [data-plain]')) {   // (1.150.0: also a pinned one)
        const w = el.dataset.plain, needs = PL_EYES.includes(w) && !sees;
        el.classList.toggle('s-on', !needs && !(p?.plain || []).includes(w)); el.classList.toggle('off', needs);
    }
    baDraw();   // (1.162.0, addsmenu.js)
    btSide(p);
}
/** (1.131.0, TODO 187 pick 6, Hero's "On the beat?" for Beat) the whole line earlier or later, kept in the script (hero_shift) */
function btSide(p = cur?.auto) {
    const sec = $('#bt-sec'); if (!sec) return;
    const on = !!p && !p.bar && !oldScript(cur) && (p.shape || 'rhythm') === 'rhythm';
    sec.classList.toggle('hidden', !on); if (!on) return;
    const sh = Math.round(p.hero_shift || 0), s = (sh > 0 ? '+' : '') + sh + ' ms', r = $('#bt-sh');
    if (+r.value !== sh) r.value = sh; r.style.setProperty('--p', (sh + 300) / 6 + '%');
    $('#bt-sh-v').textContent = s; $('#bt-sh-e').textContent = s;
}
function btShift(v) {
    const p = cur?.auto; if (!p || p.bar || auFlow) return;
    p.hero_shift = clamp(Math.round(v / 10) * 10, -300, 300); if (!p.hero_shift) delete p.hero_shift;
    btSide(p); autoTune();
}
/** all of them on (none left out) or off */
function addsAll(l) { const p = cur?.auto; if (!p || auFlow) return; p.plain = l; try { localStorage.setItem('st-beat-plain', JSON.stringify(l)); } catch (_) {} addsRow(p); autoTune(); sendParams(); }
function addsTurn(w) {
    const p = cur?.auto; if (!p || auFlow) return;
    if (PL_EYES.includes(w) && !(p.eyes !== false && (p.look || p.show))) { toast('Switch on “Watch the video” first.', 4000); return; }
    const l = new Set(p.plain || []); if (l.has(w)) l.delete(w); else l.add(w);
    p.plain = [...l]; if (!p.bar) try { localStorage.setItem('st-beat-plain', JSON.stringify(p.plain)); } catch (_) {}   // (Hero's switches are its own)
    addsRow(p); autoTune(); sendParams();   // (1.116.2: a switch on = Beat's full hits again, all off = Hero's spikes)
}
async function eyesTurn() {
    const c = cur, p = c?.auto; if (!p || c.eyesBusy) return;
    const on = !(p.eyes !== false && (p.look || p.show)), el = $('#au-eyes');
    if (on) {
        p.eyes = true; c.eyesBusy = true; el.classList.add('busy');
        const say = el.querySelector('span'), was = say.textContent;
        const ok = await clEyes(c, x => { say.textContent = `Watching… ${Math.round(x * 100)} %`; });
        say.textContent = was; c.eyesBusy = false; el.classList.remove('busy');
        if (cur !== c || c.auto !== p) return;
        if (!ok) { p.eyes = false; eyesRow(p); toast('Beat couldn’t watch this video. The script goes by the song.', 6000); return; }
    }
    if (!p.bar) try { localStorage.setItem('st-beat-eyes', on ? '1' : '0'); } catch (_) {}
    p.eyes = on; autoTune();
}
async function beatAiTurn() {
    const c = cur, p = c?.auto; if (!p || c.beatBusy) return;
    const on = !(p.beat_ai && p.ext_beats?.length >= 8);
    if (on) {
        c.beatBusy = true; $('#au-beatai').classList.add('busy');
        const ok = await clBeats(c); c.beatBusy = false; $('#au-beatai').classList.remove('busy');
        if (cur !== c || !c.auto) return;
        if (!ok) { toast('The beat finder found no beat here, or the graphics card is busy. The script keeps its own beat.', 6000); return; }
    }
    try { localStorage.setItem('st-classic-beat', on ? '1' : '0'); } catch (_) {}
    c.auto.beat_ai = on; autoTune();
}
/** (1.113.0, the user: "it shouldnt be asking to update my scripts in lib … just be a button … And also the ability to remove that button by never show again") */
function updRow() {   // (1.116.0: not for a steamyheroscript, Beat's update would remake it without its dot)
    const el = $('#au-upd'); if (!el) return;
    let never = false; try { never = localStorage.getItem('st-upd-never') === '1'; } catch (_) {}
    const x = !never && cur?.autoPath && !cur.auto?.handmade && !oldScript(cur) && !cur.auto?.bar ? svParse(cur.script?.meta?.sv, cur.autoPath) : null;
    const row = x?.old && lib.find(r => r.key === cur.info?.key);
    el.classList.toggle('hidden', !row);
    if (row) $('#au-upd-go').title = `Made by Beat ${x.n}, the newest is Beat ${svNew('classic')}: ${svSteps(x).reverse().slice(0, 3).map(s => s.what).join(' · ')}`;
}
const readyWords = c => `✓ ${isHero(c) ? 'steamyheroscript' : 'steamybeatscript'} ready${kindBlocked(c) ? '' : video().paused ? ' – press Play' : ' – it plays now'}`;
let autoSaveT = null, libReloadT = null;
/** (1.76.4) before a script of the open video is deleted: no waiting save may write it again (a change not saved yet came back as
 * soon as the video was opened again). A save that runs right now is waited for. Returns "go on as before": call it last, for a version that stays */
async function autoLetGo(keys) {
    const c = cur; if (!c || ![keys].flat().includes(c.info?.key)) return () => {};
    clearTimeout(autoT); clearTimeout(autoSaveT); c.gone = true;
    await c.saving?.catch(() => {}); const was = c.dirty; c.dirty = false;
    return () => { c.gone = false; c.dirty ||= was; };
}
/** Write this video's steamyscript (first = just made; quiet = saved by itself after a change). */
async function autoSave(first, quiet = false) {
    const c = cur;
    if (!c?.auto || c.gone) return;   // (1.76.4: deleted)
    if (handEdited(c) || oldScript(c)) return;   // (1.66.15) an edited copy is only saved from steamyedit, (1.109.0) an old script never from here
    clearTimeout(autoSaveT);
    try {
        if (!quiet) auStatus(first ? 'Saving the steamyscript…' : 'Saving…', 1);
        const verWas = c.script?.meta?.sv || '', pathWas = c.autoPath || '';
        const r = await (c.saving = invoke('autogen_save', { key: c.info.key, videoPath: c.info.video_path, name: c.info.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: c.autoPath, videoLen: (cur === c && video().duration) || c.info.duration || null }));
        const look = c.looks?.get(lookKey(c.autoPath || '')) ?? (c.autoPath ? c.script?.meta?.helper : null) ?? null, moved = lookKey(r.path) !== lookKey(c.autoPath || ''), late = lookQ.get(lookKey(c.autoPath || '')); c.lookNew = false; if (moved && late) { clearTimeout(late.t); lookQ.delete(lookKey(c.autoPath || '')); }   // (1.169.0: its look goes along into a new file)
        c.saveFailed = false; c.autoPath = r.path; if (c.script) { c.script.path = r.path; c.script.form = /\.steamyscript$/i.test(r.path) ? 'steamyscript' : 'funscript'; } c.dirty = false; c.info.script_source = 'auto'; c.savedAuto = { ...c.auto }; if (cur === c) npOutAgain();
        if (quiet && moved && cur === c && verWas && r.meta?.sv && verWas !== r.meta.sv) toast(`${VR_W[isHero(c) ? 'hero' : 'classic']}${svV(verWas)} stays as it was. Your change is a new one, ${svV(r.meta.sv).trim()}.`, 6000), vrRemember(c.info.key, pathWas);   // (1.213.0)
        const k = c.auto.toy === 'vibrate' ? 'vibrate' : 'any';
        c.autoKind = k; c.autoVersions = [...new Set([...(c.autoVersions || []), k])];
        { c.playing = 'classic'; c.alts = altsFor(c, k === 'any' ? genKind() : k); }
        // the one just made plays from now on, also after a restart (1.4.10: this ran before `playing` was set and kept the
        // one before – a Classic steamyscript came back over the new steamyproscript; user: "if you create a classic script
        // first and then a pro script, only the classic get played")
        if (first && (c.realPath || c.alts.length > 1)) { c.choice = c.playing; invoke('script_choice_set', { key: c.info.key, choice: c.playing }).catch(() => {}); }
        if (c.script) { c.script.path = r.path; c.script.meta = r.meta || {}; }
        if (moved && (look || r.meta?.helper)) lookSet(look, { c, path: r.path, wait: 0 }); else if (moved) c.looks?.set(lookKey(r.path), null);
        if (cur === c) {
            // (the making is over before the redraw – the "Playing the version for …" box stayed hidden and popped up
            // with the next change, pushing everything down: 0.28.19)
            setFlow(null);
            renderAuto(); renderScriptInfo();
            if (quiet) auStatus('');   // (the header already says ✓ saved for this video)
            else auStatus(`<span class="ok-t">●</span> <b class="big">${first ? readyWords(c) : '✓ Saved'}</b><span class="cz">${esc(r.path.split(/[\\/]/).pop())}</span> · <span class="cz-f">${esc(r.place)}</span>`);
            if (first) { stageBusy(readyWords(c), true); tabProg('done'); }
            if (first) c.openAuto = { ...c.auto };
        }
        // the library learns about it – not after every little change
        clearTimeout(libReloadT); libReloadT = setTimeout(loadLibrary, quiet ? 4000 : 0);
        if (typeof exLoad === 'function') exLoad();   // (1.68.0) steamyexport's number
    } catch (e) {
        if (String(e) === 'need-audio') { autoTune(); return; }
        flowEnd(c);   // (F72)
        // (F75) the script is still only in the window: it stays "not saved", the next change tries again, and it says so
        c.saveFailed = true; c.dirty = true;
        auStatus(`<span class="err-t">●</span> Not saved: ${esc(e?.message || e)}. Change any setting to try again.`);
        renderAuto();
    }
}
// ---- steamybeat's tabs (0.17.0): each sidebar and the steamyhelper panel show one part at a time; the tab you
// picked is remembered per place, and a short summary under each tab says what's set there
const PANE_TABS_DEFAULT = { left: 'video', studio: 'feels' };
function paneTab(key) { try { return JSON.parse(localStorage.getItem('st-tabs') || '{}')[key] || PANE_TABS_DEFAULT[key]; } catch (_) { return PANE_TABS_DEFAULT[key]; } }
function setPaneTab(key, tab) { openCard(tab); }      // the sidebars are cards (0.18.1): open that one
// the sidebars' cards: open from the start, a click on the header folds one (remembered per card)
function cardState() { try { return JSON.parse(localStorage.getItem('st-cards') || '{}'); } catch (_) { return {}; } }
function foldCard(card, folded, persist = true) {
    if (card.closest('#gen-flow') && ftFam(card)) { ftToggle(card); return; }   // (1.150.4: a card of no family – What it saw – folds like any other; before it did nothing)   // (1.32.0: one card open at a time per tab – it never folded here before)
    card.classList.toggle('folded', folded);
    if (persist) { const st = cardState(); st[card.dataset.card] = !folded; try { localStorage.setItem('st-cards', JSON.stringify(st)); } catch (_) {} }
    if (!folded) requestAnimationFrame(() => { drawAutoLine(); renderSpectrum(); });
}
function openCard(key) {
    const card = document.querySelector(`.pcard[data-card="${key}"]`); if (!card) return;
    if (card.classList.contains('folded')) foldCard(card, false);
    card.scrollIntoView({ block: 'nearest' });
}
function bindCards() {
    const st = cardState();
    $$('.pcard').forEach(card => {
        if (!card.closest('#gen-flow') && (st[card.dataset.card] === false || (st[card.dataset.card] === undefined && card.hasAttribute('data-folded')))) card.classList.add('folded');
        card.querySelector('.pcard-h').onclick = () => foldCard(card, !card.classList.contains('folded'));
    });
}
function bindPaneTabs() {
    bindCards();
    $$('.ptabs[data-tabs]').forEach(bar => {
        const key = bar.dataset.tabs;
        bar.querySelectorAll('[data-tab]').forEach(b => b.onclick = e => { e.stopPropagation(); setPaneTab(key, b.dataset.tab); });
        setPaneTab(key, paneTab(key));
    });
    // the summaries follow whatever the sidebars show (read from them, so they never disagree)
    let tid = 0;
    const mo = new MutationObserver(() => { if (!tid) tid = setTimeout(() => { tid = 0; tabSums(); }, 30); });
    for (const el of [document.querySelector('.fun-left'), $('#fun-studio')]) if (el) mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    tabSums();
}
function tabSums() {
    const txt = sel => ($(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
    const put = (id, v) => { const el = document.getElementById(id); if (el && el.textContent !== v) el.textContent = v; };
    put('tab-video-s', !cur ? '' : cur.auto ? 'steamybeatscript' : cur.script ? 'funscript' : 'no script');
    const stroke = toyKind() === 'stroke';
    put('tab-feel-s', funPure() ? 'as made' : stroke ? [txt('#ft-lo-v'), txt('#ft-hi-v')].filter(Boolean).join(' – ') : [txt('#ft-str-v'), txt('#ft-curve .on')].filter(Boolean).join(' · ').toLowerCase());
    const off = txt('#off-v');
    put('tab-timing-s', [txt('#tt-v'), off && off !== '0 ms' ? `video ${off}` : ''].filter(Boolean).join(' · '));
    const bpm = /(\d+(?:\s*→\s*\d+)?)\s*BPM/.exec(txt('#au-note'));
    put('tab-heard-s', bpm ? `${bpm[1]} BPM` : '');
    put('tab-feels-s', (cur?.auto?.handmade || cur?.savedAuto?.handmade) && !cur?.handOk ? 'hand-made' : styleNow()?.name || '');
    put('tab-moves-s', txt('#au-dens-v').toLowerCase());
    put('tab-waves-s', [txt('#au-range-v'), txt('#au-dyn-v')].filter(Boolean).join(' · '));   // (1.73.0: Waves and Song parts as drawn)
    put('tab-listens-s', txt('#au-freq-v'));
}
// the sidebar's foldable sections remember whether they're open
function bindFoldSections() {
    let st = {};
    try { st = JSON.parse(localStorage.getItem('st-fsec') || '{}'); } catch (_) {}
    $$('details.fsec').forEach(d => {
        if (st[d.id] === false) d.open = false;
        d.addEventListener('toggle', () => {
            if (d._quiet) { d._quiet = false; return; }   // opened / closed by steamytoy, not by you: not remembered
            st[d.id] = d.open;
            try { localStorage.setItem('st-fsec', JSON.stringify(st)); } catch (_) {}
            if (d.open) requestAnimationFrame(() => { drawAutoLine(); renderSpectrum(); });
        });
    });
}
/** A video without a steamyscript (yet): the steamyscript section starts closed. Otherwise as you left it. */
function foldAutoFor(c) {
    const d = $('#fsec-auto'); if (!d || d.tagName !== 'DETAILS') return;   // (in the right sidebar it doesn't fold)
    let st = {}; try { st = JSON.parse(localStorage.getItem('st-fsec') || '{}'); } catch (_) {}
    const want = c && !c.auto && !c.script ? false : st['fsec-auto'] !== false;
    if (d.open !== want) { d._quiet = true; d.open = want; }
}
function bindAuto() {
    bindFoldSections();
    const P = () => otherMaker() ? null : cur?.auto;   // (1.4.10: never the other maker's script)
    $$('#au-pre button').forEach(b => b.onclick = () => { if (!P()) return; P().freq_lo = +b.dataset.lo; P().freq_hi = +b.dataset.hi; autoTune(); });
    $$('#au-shape button').forEach(b => b.onclick = () => { if (!P()) return; P().shape = b.dataset.v; autoTune(); });
    $('#au-dens').addEventListener('input', e => { if (!P()) return; P().density = +e.target.value / 100; autoTune(); });
    $('#au-sens').addEventListener('input', e => { if (!P()) return; P().sensitivity = +e.target.value / 100; autoTune(); });
    $('#au-dyn').addEventListener('input', e => { if (!P()) return; P().evenness = 1 - +e.target.value / 100; autoTune(); });
    $('#au-floor').addEventListener('input', e => { if (!P()) return; P().floor = Math.min(+e.target.value, Math.round(P().depth * 100) - 5) / 100; autoTune(); });
    $('#au-depth').addEventListener('input', e => { if (!P()) return; P().depth = Math.max(+e.target.value, Math.round(P().floor * 100) + 5, 5) / 100; autoTune(); });
    // (1.139.0, research 13, the user's pick 1) Strength's two grips without dragging: − / ＋ (Shift: 10) and a number to type
    const rnSet = (w, v) => { const p = P(); if (!p) return; v = clamp(Math.round(v), 0, 100);
        if (w === 'floor') p.floor = Math.min(v, Math.round(p.depth * 100) - 5) / 100; else p.depth = Math.max(v, Math.round(p.floor * 100) + 5, 5) / 100; autoTune(); };
    $('#au-nud2').addEventListener('click', e => { const b = e.target.closest('button[data-rn]'); if (!b || !P()) return; const w = b.dataset.rn.slice(0, -1);
        rnSet(w, P()[w] * 100 + (b.dataset.rn.endsWith('+') ? 1 : -1) * (e.shiftKey ? 10 : 1)); });
    $$('#au-nud2 input').forEach(i => { i.addEventListener('change', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) rnSet(i.dataset.rn, v); else renderAuto(); });
        i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } }); });
    // range track: the handle nearer to the click moves
    $('#au-range').addEventListener('pointerdown', e => {
        if (e.target.tagName === 'INPUT' || !P()) return;
        const r = e.currentTarget.getBoundingClientRect(), v = Math.round((e.clientX - r.left) / r.width * 100), p = P();
        if (Math.abs(v - p.floor * 100) < Math.abs(v - p.depth * 100)) p.floor = Math.min(v, p.depth * 100 - 5) / 100;
        else p.depth = Math.max(v, p.floor * 100 + 5, 5) / 100;
        autoTune();
    });
    // the frequency picker: click a bar · drag across bars · drag a white edge · drag the pink middle
    const spec = $('#au-spec'); let drag = null;
    const fAt = e => { const r = spec.getBoundingClientRect(); return clamp((e.clientX - r.left - 6) / (r.width - 12), 0, 1); };
    const pxPer = () => spec.getBoundingClientRect().width - 12;
    const bandAt = f => Math.min(BANDS.length - 1, Math.floor(f * BANDS.length));
    // what a press at f would do: 'lo' / 'hi' (an edge, 12 px either side), 'move' (inside), 'bands' (outside)
    const zone = f => {
        const p = P(); if (!p) return null;
        const fl = specPos(p.freq_lo ?? 30), fh = specPos(p.freq_hi ?? 250), px = pxPer();
        const dl = Math.abs(f - fl) * px, dh = Math.abs(f - fh) * px;
        if (Math.min(dl, dh) <= 12) return dl <= dh ? 'lo' : 'hi';
        return f > fl && f < fh ? 'move' : 'bands';
    };
    const setFreq = (lo, hi) => {
        const p = P();
        p.freq_lo = Math.round(clamp(lo, 20, 3200)); p.freq_hi = Math.round(clamp(hi, p.freq_lo * 1.25, 4000));
        autoTune();
    };
    const hover = e => {
        const f = fAt(e), z = drag ? drag.kind : zone(f);
        spec.style.cursor = z === 'lo' || z === 'hi' ? 'ew-resize' : z === 'move' ? (drag ? 'grabbing' : 'grab') : 'pointer';
        const j = bandAt(f);
        spec.querySelectorAll('i').forEach((el, k) => el.classList.toggle('hov', (z === 'bands' || drag?.kind === 'bands') && k === j));
        spec.querySelectorAll('.hd').forEach(h => h.classList.toggle('near', !drag && h.classList.contains(z || '-')));
    };
    spec.addEventListener('pointerdown', e => {
        const p = P(); if (!p) return;
        const f = fAt(e), kind = zone(f);
        drag = { kind, f0: f, fl: specPos(p.freq_lo ?? 30), fh: specPos(p.freq_hi ?? 250), j0: bandAt(f) };
        spec.setPointerCapture(e.pointerId);
        spec.classList.toggle('drag-lo', kind === 'lo'); spec.classList.toggle('drag-hi', kind === 'hi');
        if (kind === 'bands') setFreq(BANDS[drag.j0][0], BANDS[drag.j0][1]);
        hover(e);
    });
    spec.addEventListener('pointermove', e => {
        hover(e);
        if (!drag || !P()) return;
        const f = fAt(e), p = P();
        if (drag.kind === 'lo') setFreq(Math.min(specHz(f), (p.freq_hi ?? 250) / 1.25), p.freq_hi ?? 250);
        else if (drag.kind === 'hi') setFreq(p.freq_lo ?? 30, Math.max(specHz(f), (p.freq_lo ?? 30) * 1.25));
        else if (drag.kind === 'move') {
            const w = drag.fh - drag.fl, nl = clamp(drag.fl + f - drag.f0, 0, 1 - w);
            setFreq(specHz(nl), specHz(nl + w));
        } else {
            const j = bandAt(f);
            setFreq(BANDS[Math.min(drag.j0, j)][0], BANDS[Math.max(drag.j0, j)][1]);
        }
    });
    const endDrag = () => { drag = null; spec.classList.remove('drag-lo', 'drag-hi'); };
    spec.addEventListener('pointerup', endDrag);
    spec.addEventListener('pointercancel', endDrag);
    spec.addEventListener('pointerleave', () => { if (!drag) spec.querySelectorAll('i.hov, .hd.near').forEach(x => x.classList.remove('hov', 'near')); });
    // keyboard: ← → shift the range, Shift + ← → widen / narrow it
    spec.addEventListener('keydown', e => {
        const p = P(); if (!p || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const d = (e.key === 'ArrowRight' ? 1 : -1) * 0.02, fl = specPos(p.freq_lo ?? 30), fh = specPos(p.freq_hi ?? 250);
        if (e.shiftKey) setFreq(p.freq_lo ?? 30, specHz(clamp(fh + d, fl + 0.03, 1)));
        else { const w = fh - fl, nl = clamp(fl + d, 0, 1 - w); setFreq(specHz(nl), specHz(nl + w)); }
    });
    // the song map: click a part to jump there
    $('#au-map').onclick = e => {
        const map = cur?.autoMap; if (!map?.sections?.length) return;
        const r = $('#au-map').getBoundingClientRect(), dur = map.sections[map.sections.length - 1][2];
        const t = e.target.dataset?.t != null ? +e.target.dataset.t : (e.clientX - r.left) / r.width * dur;
        const v = $('#video'); if (v && isFinite(t)) { v.currentTime = Math.max(0, t); songMapPlayhead(); }
    };
    $('#au-beatai').onclick = e => { e.preventDefault(); beatAiTurn(); }; $('#au-eyes').onclick = e => { e.preventDefault(); eyesTurn(); };
    $('#au-upd-go').onclick = () => { const x = svParse(cur?.script?.meta?.sv, cur?.autoPath), row = lib.find(r => r.key === cur?.info?.key); if (x?.old && row) { lqUpdate([row], x.slot); toast('Updating it to the newest Beat. It plays the new one when it’s done.', 6000); $('#au-upd').classList.add('hidden'); } };
    $('#au-upd-no').onclick = () => { try { localStorage.setItem('st-upd-never', '1'); } catch (_) {} updRow(); toast('Hidden for good. Old scripts: the library → Filters → Can be updated', 6000); };
    { const r = $('#bt-sh');
      r.oninput = () => { const p = cur?.auto; if (p && !p.bar) { p.hero_shift = +r.value; btSide(p); } };
      r.onchange = () => btShift(+r.value);
      $('#bt-m').onclick = () => btShift((cur?.auto?.hero_shift || 0) - 10);
      $('#bt-p').onclick = () => btShift((cur?.auto?.hero_shift || 0) + 10);
      $('#bt-0').onclick = () => btShift(0); }
    $('#fun-studio').addEventListener('click', e => { const el = e.target.closest('[data-plain]'); if (!el || e.target.closest('.pin-b')) return; e.preventDefault(); addsTurn(el.dataset.plain); });   // (1.150.0: a pinned one sits outside #au-adds)
    $('#au-undo').onclick = async () => { if (!P() || !cur.openAuto) return; if (await handUndo()) return; cur.auto = { ...cur.openAuto }; autoTune(); toast('Back to how this video was when you opened it'); };
    // delete the video's steamyscript (asks first; for good since 1.76.4)
    $('#au-del').onclick = () => {
        if (!cur?.autoPath) { toast("This steamyscript isn't saved yet – nothing to delete"); return; }
        askDeleteAuto({ key: cur.info.key, id: cur.info.id, path: cur.autoPath });
    };
    $('#del-no').onclick = () => { $('#del-ask').classList.remove('on'); delTarget = null; };
    const delGo = async both => {
        $('#del-ask').classList.remove('on');
        const t = delTarget; delTarget = null; if (!t) return;
        const all = both ? [t.path, t.other] : [t.path], forget = true; let done = 0;   // (1.62.2: always – a delete deletes)
        const bye = byeSay([t.key], all.length);
        const back = t.edited ? () => {} : await autoLetGo(t.key);
        try {
            for (const path of all) { await invoke(t.edited ? 'edit_delete' : 'autogen_delete', { key: t.key, path, ...(forget ? { forget } : {}) }); done++; }
            // the video is open with this steamyscript: open it again without it
            // (from steamylib's right-click menu: in the background, where it was – the page stays on steamylib)
            const low = all.map(p => p.toLowerCase()); if (low.includes(ed.saveTo?.toLowerCase())) ed.saveTo = null;
            if (cur?.info?.id === t.id && [cur.autoPath, cur.realPath].some(p => low.includes(p?.toLowerCase()))) await openVideo({ id: t.id, at: video().currentTime || 0, stay: !$('#v-fun').classList.contains('on') });
            await loadLibrary().catch(() => {});
            bye((all.length > 1 ? 'Both scripts are' : 'The script is') + ' gone for good' + (t.edited ? '' : ', and what the AI saw too'));
        } catch (e) { fail(e); if (done) await loadLibrary().catch(() => {}); bye(); }
        back();
    };
    $('#del-yes').onclick = () => delGo(false);
    $('#del-both').onclick = () => delGo(true);
    $('#hand-yes').onclick = () => handAnswer(true);
    $('#hand-no').onclick = () => handAnswer(false);
    $('#au-reset').onclick = () => { if (!P()) return; cur.auto = autoReset(cur.auto); autoTune(); toast('Back to the default – every setting, the style is Balanced'); };
    // 1.2.0: "start from scratch again and regenerate it" – the script is made again like the first time, default
    // settings, saved as a new file (the old one is put aside, never deleted for good)
    $('#au-again').onclick = e => {
        const b = e.currentTarget;
        if (!cur?.auto || oldScript()) return;
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Sure? Your changes to it are replaced – click again'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Start over – make it again'; }, 4000); return; }
        b.classList.remove('sure'); b.textContent = 'Start over – make it again';
        const c = cur; busyThen('classic', () => { c.auto = null; renderAuto(); autogenFirst(); }, () => cur === c && !auFlow);   // (1.188.0)
    };
    bindAP(P);
    bindStyles(P); bindAdds();
}
