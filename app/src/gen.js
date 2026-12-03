'use strict';
/* 04 steamygen – the steps, making a steamyscript, its settings, tuning and saving (Classic and Pro) */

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
    if (vib) vib.append(more('vib', 'More · always a little, pulse, quiet below, long holds', [fld('#ft-base'), fld('#ft-pulse'), fld('#ft-quiet'), $('#ft-skip'), $('#ft-hold-f')]));
    const pb = $('#ft-inv')?.closest('.fgroup');
    if (pb) { const d = more('play', 'Playback · invert, full range, stop on pause', [...pb.children].filter(n => !n.classList.contains('fg-t'))); pb.replaceChildren(d); }
    $$('#b2-tabs [data-b2]').forEach(b => b.onclick = () => b2Tab(b.dataset.b2));
    $$('#b2-rail [data-b2r]').forEach(b => b.onclick = () => { setFunSide(true); b2Tab(b.dataset.b2r); });
    $('#b2-open').onclick = () => setFunSide(true);
    $('#b2-min').onclick = () => setFunSide(false);
    $('#b2-rail-make').onclick = () => { setFunSide(true); b2Tab('feel'); $('#au-make')?.click(); };
    $('#b2-make').onclick = () => { if ($('#sc-also') && !$('#sc-also').classList.contains('hidden')) $('#sc-also').click(); else autogenFirst?.(); };
    $('#b2-change').onclick = () => { if (!cur) return; setFunShaped(cur.info.key, true); renderFine(); sendParams(true); toast('Your feel settings now change how this funscript plays – the file stays as it was made', 5000); };
    bindGenMode();   // (0.30.0: one app – Classic first, Pro on its tab)
    b2Tab(localStorage.getItem('st-b2-tab') || 'feel', false);
    setInterval(b2Sums, 700);
}
/** steamytoy Pro: steamygen's sidebar (user picked mock-up 2B: "clearer separation", "no tabs", "don't close important
 *  things"). One column in three chapters: 1 AI – what it made and how (the steamyproscript, who leads, the parts with
 *  their scenes and reveals, what it follows, the engines) → 2 Toy – your toy and its timing → 3 Sound tools – they work
 *  on top of the AI script. Nothing in it folds. The minimized rail jumps to a chapter. */
let genHome = null, genTimer = 0;   // where the cards sat before Pro's chapters took them
// 1.4.1 – Classic gets the same column (user: "redesign the classic tab in gen, so it is looking like pro with different
// colors and normal non-AI script creator"): 1 steamyscript – from the music, no AI → 2 Toy → 3 Sound tools, in Classic's
// own colours (violet, green, coral – Pro's are cyan, magenta, amber). `kind` = "pro" / "classic".
function setupGenFlow(kind = 'pro') {
    const st = $('#fun-studio'); if (!st) return;
    if ($('#gen-flow')) { if (st.dataset.gf === kind) return; leaveGenFlow(); }
    const classic = kind === 'classic';
    st.dataset.gf = kind; st.classList.toggle('gf-classic', classic);
    genHome = [];
    const keep = n => { if (n && n.parentNode && !genHome.some(h => h[0] === n)) genHome.push([n, n.parentNode, n.nextSibling]); return n; };
    const ch = (k, n, t, s) => `<div class="gch gch-${k}" id="gch-${k}"><div class="gch-hd"><span class="n">${n}</span><span class="t">${t}</span><span class="s">${s}</span></div><div class="gch-in b2-pane on"></div></div>`;
    const flow = document.createElement('div'); flow.id = 'gen-flow';
    flow.innerHTML = classic
        ? ch('ai', 1, 'steamyscript', 'from the music · no AI') + '<div class="gch-div"></div>' + ch('toy', 2, 'Toy', 'how your toy plays it') + '<div class="gch-div"></div>' + ch('snd', 3, 'Sound tools', 'shape the steamyscript')
        : ch('ai', 1, 'AI', 'what it made, and how') + '<div class="gch-div"></div>' + ch('toy', 2, 'Toy', 'how your toy plays it') + '<div class="gch-div"></div>' + ch('snd', 3, 'Sound tools', 'on top of the AI script');
    $('#b2-tabs').after(flow);
    const rg = $('#b2-rail [data-gch="ai"]'); if (rg) rg.textContent = classic ? 'Script' : 'AI';
    const into = (k, ...n) => n.filter(Boolean).forEach(x => $(`#gch-${k} .gch-in`).append(keep(x)));
    if (classic) {
        into('ai', $('#sc-choice'), $('#b2-own'), $('#fsec-auto'), $('#fsec-video'));
        into('toy', $('#fsec-feel'), $('#b2-timing'));
        const none = document.createElement('div'); none.className = 'gch-none hint';
        none.textContent = 'The sound tools work on a steamyscript – make one above, then tune it here while it plays.';
        into('snd', $('#au-ctrl'), none);
        $('#gch-snd .gch-in').classList.add('studio-card');
        st.classList.add('gen-flow');
        flow.querySelectorAll('details.b2-more, details.au-adv').forEach(d => { d.open = true; });
        flow.querySelectorAll('.pcard.folded').forEach(c => c.classList.remove('folded'));
        $$('#b2-rail [data-gch]').forEach(b => b.onclick = () => { setFunSide(true); requestAnimationFrame(() => $('#gch-' + b.dataset.gch)?.scrollIntoView({ block: 'start' })); });
        clearInterval(genTimer);
        return;
    }
    // the AI's long story and its list sit behind a one-line summary – they open on a click (0.30.0, user: "the pro gen
    // tab should always minimize this long story and AI list and just have a sum up. only i open it it gets fully revealed")
    const more = document.createElement('details'); more.className = 'gn-more'; more.id = 'gn-more';
    more.innerHTML = '<summary><span class="gn-more-t">What the AI saw</span><em id="gn-sum"></em></summary>';
    keep($('#b2-story')); keep($('#b2-ai'));
    more.append(...[$('#b2-story'), $('#b2-ai')].filter(Boolean));
    into('ai', $('#sc-choice'), $('#b2-own'), $('#fsec-auto'));   // (1.0.5: the switch on top – it sat in the folded part)
    $('#gch-ai .gch-in').append(more);
    into('toy', $('#fsec-feel'), $('#b2-timing'));
    // the tools that only shape music parts (the song's parts, its recipes, the beat patterns, edge mode, fills, the
    // stroker's beat strokes) – greyed out with a note when a video has no music part (a normal clip: the bodies lead
    // all the way); everything else in the chapter shapes the bodies' pulses too (grind.rs: the sound tools)
    [$('[data-card="recipe"]'), $('#au-shape'), $('#au-edge'), $('.ap-mix'), $('[data-ap="build_ramp"]')?.closest('.au-sl'),
     $('[data-ap-seg="drop_impact"]')?.closest('.au-sl'), $('[data-ap-seg="breaks"]')?.closest('.au-sl'), $('[data-ap-seg="fills"]')?.closest('.au-sl'),
     ...$$('#fun-studio .ap-str')].filter(Boolean).forEach(x => x.classList.add('mus-only', 'mus-was'));
    const nomus = document.createElement('div'); nomus.className = 'gch-nomus';
    // (always there once a steamyproscript is: it only changes its words – it used to appear and vanish as Balance
    // reached or left "all the bodies", and the chapter below jumped)
    nomus.innerHTML = '<span class="nm-yes"><b>No music parts in this video</b> – the bodies lead all the way. The greyed tools only change music parts; everything else shapes the bodies’ pulses.</span><span class="nm-no">The song tools (recipes, song parts, beat patterns, edge mode, fills) only change the music parts; everything else shapes the bodies’ pulses too.</span>';
    const none = document.createElement('div'); none.className = 'gch-none hint';
    none.textContent = 'The sound tools work on a steamyproscript – make one above, then tune it here while it plays.';
    into('snd', nomus, $('#au-ctrl'), none);
    $('#gch-snd .gch-in').classList.add('studio-card');   // (the sound cards keep their steamyscript-card look)
    st.classList.add('gen-flow');
    // the small "More" parts start open – nothing important behind a click
    flow.querySelectorAll('details.b2-more, details.au-adv').forEach(d => { d.open = true; });
    flow.querySelectorAll('.pcard.folded').forEach(c => c.classList.remove('folded'));
    $$('#b2-rail [data-gch]').forEach(b => b.onclick = () => { setFunSide(true); requestAnimationFrame(() => $('#gch-' + b.dataset.gch)?.scrollIntoView({ block: 'start' })); });
    // the AI part (what it follows, the engines) when the video or its steamyproscript changes – not on a timer (nvidia-smi)
    let aiKey = '';
    clearInterval(genTimer);
    genTimer = setInterval(() => {
        if (!isPro()) return;
        const p = cur?.auto, k = [cur?.info?.key, p?.thrust_src, p?.ai_fps, p?.ai_clips?.length, p?.ai_seen?.length, cur?.autoMap?.leads?.length].join('|');
        if (k !== aiKey && !$('#v-fun').classList.contains('noside')) { aiKey = k; renderAiTab(); const sm = $('#gn-sum'); if (sm) sm.textContent = genSummary(); }
    }, 1000);
}
/** Back to Classic: the cards go back where they were (in reverse order – each one's neighbour is back first) */
function leaveGenFlow() {
    const flow = $('#gen-flow'); if (!flow) return;
    clearInterval(genTimer);
    for (const [n, par, next] of [...(genHome || [])].reverse()) { if (next && next.parentNode === par) par.insertBefore(n, next); else par.appendChild(n); }
    flow.remove(); genHome = null;
    $('#fun-studio').classList.remove('gen-flow', 'gf-classic'); delete $('#fun-studio').dataset.gf;
    $$('#fun-studio .mus-was').forEach(x => x.classList.remove('mus-only', 'mus-was'));
    aiViewSync();   // the live AI view stops with Pro (1.0.3: without writing "off" into its setting)
}
/** The one line on top of the AI's story: how many parts the bodies lead, what follows them, the scenes it saw */
function genSummary() {
    const p = cur?.auto;
    if (!p && cur?.realPath && cur?.autoVersions?.length) return 'The video’s own funscript plays – its steamyscript is one click away, above';
    if (!p || p.engine !== 'gen') return cur?.info ? 'Make a steamyproscript – the AI’s story shows here' : '';
    // (1.6.0: only the bodies' parts count, and nothing is said before the parts are known)
    const M = cur?.autoMap, n = (M?.leads || []).filter(l => leadMix(l).w >= .5).length, mus = (M?.leads || []).length - n;
    const bits = !M ? [] : [n ? mus ? `${n} part${n > 1 ? 's' : ''} where the bodies lead` : 'the bodies lead all the way' : 'the music leads all the way'];
    const mv = typeof moveLabel === 'function' ? moveLabel(p.thrust_src) : ''; if (mv) bits.push(mv);
    const acts = {}; (p.ai_seen || []).forEach(x => (x || '').split('+').forEach(q => { if (q.startsWith('#')) acts[q.slice(1)] = (acts[q.slice(1)] || 0) + 1; }));
    const top = Object.entries(acts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(a => a[0]);
    if (top.length) bits.push(top.join(', '));
    return bits.join(' · ');
}
/** steamytoy Pro: steamygen (one tab, 0.28.11) – the open page and a script that needs the bodies (grind or gen) */
const actK = () => ['grind', 'gen'].includes($('#v-fun')?.dataset.kind);
const actE = p => p?.engine === 'grind' || p?.engine === 'gen';
function b2Tab(t, persist = true) {
    if ($('#fun-studio')?.classList.contains('gen-flow')) {   // steamytoy Pro: one column, no tabs – everything shown
        $$('#fun-studio .b2-pane').forEach(p => p.classList.add('on'));
        $('#fun-studio').classList.add('b2-feel');
        renderStory();
        requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
        return;
    }
    if (!['video', 'feel', 'timing', 'story', 'ai'].includes(t)) t = 'feel';
    // steamygrind has Story / AI instead of Video (its video card lives in the AI tab), steamybeat the other way round
    const grindK = actK();
    if (grindK && t === 'video') t = 'story';
    if (!grindK && (t === 'story' || t === 'ai')) t = 'feel';   // (1.0.3: Classic has no AI tab – user: "AI things are still visible")
    $$('#b2-tabs [data-b2]').forEach(b => b.classList.toggle('on', b.dataset.b2 === t));
    $$('.b2-pane').forEach(p => p.classList.toggle('on', p.dataset.b2p === t));
    $('#fun-studio').classList.toggle('b2-feel', t === 'feel');
    if (t === 'story') renderStory(); if (t === 'ai') renderAiTab();
    if (persist) try { localStorage.setItem('st-b2-tab', t); } catch (_) {}
    requestAnimationFrame(() => { drawAutoLine?.(); renderSpectrum?.(); });
}
/** The tabs' small second line: what's set there (read from the cards' own summaries). */
function b2Sums() {
    const t = id => ($(id)?.textContent || '').trim();
    const put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
    put('#b2-s-video', t('#tab-video-s'));
    put('#b2-s-feel', [cur?.auto ? (t('#tab-recipe-s') !== 'your own' ? t('#tab-recipe-s') : 'steamyscript') : '', t('#tab-feel-s')].filter(Boolean).join(' · '));
    put('#b2-s-timing', t('#tab-timing-s'));
    // a funscript as made: offer to make it your own, where the steamyscript would be
    // (1.3.16, user: "now it plays your generated funscript, but i cant generate another steamyproscript" – the card hid as
    // soon as a feel setting was changed (Invert); now it stays while the video has no steamyscript yet, and only "Change
    // how the funscript plays" needs the file to play as made)
    const pure = typeof funPure === 'function' && funPure();
    const own = !!cur?.script && !cur?.auto && !(cur?.autoVersions || []).length;
    $('#b2-own')?.classList.toggle('hidden', !own);
    $('#b2-change')?.classList.toggle('hidden', !pure);
    { const mk = $('#b2-make'), w = isPro() ? 'steamyproscript' : 'steamyscript'; if (mk && !mk.textContent.includes(w)) mk.lastChild.textContent = `Make a ${w} for it`; }
    // "More": how many of its settings are on
    const on = (sel, test) => { const el = $(sel); return el ? test(el) : false; };
    const nv = [on('#ft-base', e => +e.value > 0), on('#ft-pulse', e => +e.value > 0), on('#ft-quiet', e => +e.value > 0), on('#ft-skip', e => e.classList.contains('s-on'))].filter(Boolean).length;
    const np = ['#ft-inv', '#ft-fill', '[data-set="playback.stop_on_pause"]'].filter(s => $(s)?.classList.contains('s-on')).length;
    put('#b2-more-vib > summary em', nv ? `${nv} on` : 'all off'); put('#b2-more-play > summary em', np ? `${np} on` : 'all off');
    const h = $('#fsec-feel .pcard-h span'); const name = typeof toyName === 'function' && toyName() ? shortName(toyName()) : '';
    if (h) { const v = name ? `Your toy · ${name}` : 'Your toy'; if (h.textContent !== v) h.textContent = v; }
}

// ------------------------------------------------------------------ 1.4.9 – the sound check before a script is made
// (user: "We need to have a sound analyzer that looks at the sound first and recommends classic or pro. But if people already
// got pro, it just tells them either it's better that the slider is on the left for pmvs or on the right for sex videos /
// dance videos"). How much of the video has a steady beat (the beat analysis's tempo map). Classic tab: Classic or Pro
// (Pro only when it's offered); Pro tab: where steamygen's balance should sit – and it starts there. From the sound alone a
// dance video looks like a PMV (music all the way) – its name / folder / tags tell them apart (dance, twerk …).
const DANCE_WORDS = /\b(danc\w*|twerk\w*|strip\w*|pole|tiktok|bounc\w*|jiggl\w*|booty|lapdance)\b/i;
function videoWords(info) {
    const r = lib.find(x => x.id === info?.id) || {};
    const path = (info?.video_path || r.video_path || '').split(/[\\/]/).slice(0, -1).join(' ');
    return [info?.name, r.name, path, (r.tags || '').replace(/,/g, ' '), ...eagleFolderNames(r), ...(scriptMetaOf(r).tags || [])].join(' ');
}
/** where steamygen's balance should sit (0 = the music leads … 1 = the bodies) and why */
function sndBalance(sc, info) {
    const w = videoWords(info), dance = DANCE_WORDS.test(w), music = BEAT_WORDS.test(w), sh = sc.beat_share;
    if (sc.silent) return { bal: 1, side: 'right', why: 'there is no sound – the bodies lead all the way' };
    if (dance) return { bal: .75, side: 'right', why: sh >= .5 ? 'music all the way, but the name says dance – her moves lead, on the beat' : 'a dance video – her moves lead' };
    if (music || sh >= .65) return { bal: .25, side: 'left', why: music && sh < .65 ? 'the name says music video' : 'steady music almost all the way, like a PMV' };
    if (sh < .3) return { bal: .8, side: 'right', why: 'little steady music – a regular video, the bodies set the rhythm' };
    return { bal: .5, side: 'middle', why: 'music in parts – the music where it plays, the bodies in between' };
}
let sndBusy = '';
async function sndCheckSoon(c) {
    if (!c?.info?.key || !c.info.video_path || c.sndCheck || sndBusy === c.info.key || auFlow) { sndTip(c); return; }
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
}
function sndTip(c) {
    const el = $('#snd-tip'); if (!el) return;
    const sc = c?.sndCheck; if (!sc || cur !== c) { if (!sndBusy) el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const pc = Math.round(sc.beat_share * 100), bpm = sc.bpm ? ` · about ${Math.round(sc.bpm)} BPM` : '';
    const proOn = !proHidden(), proReady = proOn && proOk();
    if (isPro()) {
        const b = sndBalance(sc, c.info);
        const where = b.side === 'left' ? 'towards <b>the music</b> (left)' : b.side === 'right' ? 'towards <b>the bodies</b> (right)' : '<b>in the middle</b>';
        el.innerHTML = `<span class="st-ic">${b.side === 'left' ? '🎵' : b.side === 'right' ? '🕺' : '⚖'}</span><span>Balance ${where} – ${esc(b.why)}${sc.silent ? '' : ` (steady beat in ${pc} %${bpm})`}. steamygen starts there; you can move it after.</span>`;
        return;
    }
    let ic, txt;
    if (sc.silent) { ic = '🔇'; txt = `No sound to follow – Classic makes its scripts from the music.${proOn ? ' <b>Pro</b> follows the picture alone.' : ''}`; }
    else if (sc.beat_share >= .65) { ic = '🎵'; txt = `Steady music in ${pc} % of the video${bpm} – <b>Classic fits</b>: made in seconds.`; }
    else if (sc.beat_share >= .3) { ic = '🎵'; txt = `Music in parts (${pc} %${bpm}) – Classic follows those parts and stays calm in between.${proOn ? ' <b>Pro</b> also follows the picture in between.' : ''}`; }
    else { ic = '🎙'; txt = `Little steady music (${pc} %) – a Classic script would be calm and sparse here.${proOn ? ' <b>Pro fits this one better</b> – it follows the picture.' : ''}`; }
    const proBtn = proOn && !sc.silent && sc.beat_share >= .65 ? '' : proOn ? `<button class="s-btn s-btn-ghost" id="snd-pro">${proReady ? 'Switch to Pro' : 'What is Pro?'}</button>` : '';
    el.innerHTML = `<span class="st-ic">${ic}</span><span>${txt}</span>${proBtn}`;
    $('#snd-pro') && ($('#snd-pro').onclick = () => { if (!proHidden() && proOk()) setGenMode('pro'); else openProPop(); });   // (1.4.11: on the click – it kept the answer from when it was drawn)
}
// ------------------------------------------------------------------ steamytoy Pro: a music video? (steamygen's balance)
// A PMV / music video, hentai or an animation (folder, tags, name) – a new steamygen script leans to the music. The long
// words also without \b: "my_hentai_clip" (_ is a word character)
const BEAT_WORDS = /\b(pmv|hmv|cock ?hero|music|musik|hentai|anime|animat\w*|sfm|mmd|blender)\b|pmv|hmv|cockhero|hentai|animat(ed|ion)/i;
function eagleFolderNames(r) {
    const ids = (r?.folders || '').split(',').filter(Boolean); if (!ids.length) return [];
    const names = []; const walk = fs => fs.forEach(f => { if (ids.includes(f.id)) names.push(f.name); walk(f.children || []); });
    eagleTrees.forEach(t => walk(t.folders || []));
    return names;
}
/** steamygen's balance for a new script: a PMV / music video / hentai / animation leans to the music (0.3), the rest 0.5 –
 *  (1.4.9) or what the sound check found */
function genBalanceFor(info) {
    if (!info) return .5;
    if (cur?.sndCheck && cur.info?.key === info.key) return sndBalance(cur.sndCheck, info).bal;
    const r = lib.find(x => x.id === info.id) || {};
    const path = (info.video_path || r.video_path || '').split(/[\\/]/).slice(0, -1).join(' ');
    const text = [info.name, r.name, path, (r.tags || '').replace(/,/g, ' '), ...eagleFolderNames(r)].join(' ');
    return BEAT_WORDS.test(text) ? .3 : .5;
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
        let m = 1 - prog * .5 * (1 - x);
        if (rest >= 1) { const every = rest * 60000; for (let s = every; s < dur - 30000; s += every) if (t >= s && t <= s + 20000) m *= .3 + .7 * (1 - Math.min(1, Math.min(t - s, s + 20000 - t) / 2000)); }
        pts.push(`${(x * 300).toFixed(1)} ${(48 - m * 42).toFixed(1)}`);
    }
    el.innerHTML = `<defs><linearGradient id="apog" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff3df2" stop-opacity=".5"/><stop offset="1" stop-color="#7b2cff" stop-opacity=".12"/></linearGradient></defs>
        <path d="M0 50 L${pts.join(' L')} L300 50 Z" fill="url(#apog)"/><path d="M${pts.join(' L')}" fill="none" stroke="#ff3df2" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
}
// ------------------------------------------------------------------ the cuts in the picture (0.27.0)
// PMVs cut on the beat. steamytoy plays the video once, hidden and fast (4×, muted), compares tiny frames and keeps the
// hard cuts; the beats on them are accented (Groove → Feel the cuts). Once per video, in the background.
function renderKind() {
    const st = $('#fun-studio'); if (!st) return;
    const gen = isPro();   // steamytoy Pro: 04 is steamygen
    st.classList.toggle('k-gen', gen);
    // the first time on a video: what a steamyscript is
    const ask = (!cur?.auto && !cur?.script) || otherMaker();
    if (ask) askWords();
    const why = $('#gr-why');
    if (why) {
        const fromTab = cur?.info && !cur.auto && !cur.script;
        why.classList.toggle('hidden', !fromTab || gen);
        if (fromTab) why.innerHTML = '♪ steamyscripts work best with <b>PMVs</b> and other music videos – the script follows the beat.';
    }
    if (gen) renderGen(cur?.auto);
}
/** 1.4.10 – this video's steamyscript is the other maker's (a Classic one in the Pro tab, or the other way round), and this
 *  tab's own isn't made yet: the tab offers to make its own – the other keeps playing until then. (It showed the Classic
 *  one's settings as if they were Pro's, and moving Pro's balance changed the Classic file.) */
function otherMaker(c = cur) { return (!!c?.auto && !proHidden() && (c.auto.engine === 'gen') !== isPro()) || otherKind(c); }   // (1.7.0: or the other toy kind's)
const makeWords = () => otherKind() ? `Make it ${KIND_FOR[genKind()]}` : `Make a ${scriptWord()} ${KIND_FOR[genKind()]}`;
/** the words of the "make one" box: no script yet, or one from the other maker */
function askWords() {
    const gen = isPro(), ok = otherKind(), other = otherMaker() && !ok, kind = genKind();
    $('#au-make-t').textContent = makeWords();
    const head = $('#au-ask > b');
    if (head) head.textContent = other ? `This video has a ${gen ? 'Classic steamyscript' : 'steamyproscript'}${kindBlocked() ? '' : ' – it plays now'}.` : 'This video has no script yet.';
    const txt = $('#au-ask > span'); if (!txt) return;
    if (ok) {   // 1.7.0: there's one, but for the other toy kind
        if (head) head.textContent = `No ${scriptWord()} ${KIND_FOR[kind]} yet.`;
        txt.textContent = 'The other one stays as it is.' + (toyKind() && !kindBlocked() ? ' It plays until this one is made.' : '');
    } else if (other) {
        txt.innerHTML = (gen ? 'Make a <em>steamyproscript</em> too: the AI watches the video – <b>the music</b> where the picture has no rhythm of its own, <b>the bodies</b> where they clearly move.'
            : 'Make a Classic <em>steamyscript</em> too: from the music alone, in a few seconds.')
            + ' Both are kept – the bar at the top switches between them.';
    } else txt.innerHTML = gen
            ? "steamygen writes a <em>steamyproscript</em> for it: <b>the music</b> where the picture has no rhythm of its own – dancing, teasing, fast cuts – and <b>the bodies</b> where they clearly move. Where she moves to the song, her swings land on its beat."
            : (proHidden() ? '' : '<b>Classic</b> works best with <b>music videos</b> (PMVs) – for normal videos, try the <b>Pro</b> tab. ') + 'steamytoy can write a <em>steamyscript</em> for it from the music: it finds the tempo, the build-ups, the breaks and the drops and turns them into moves – in a few seconds, saved next to the video. You can tune it while it plays.';
    const noai = $('#au-ask .au-noai'); if (noai) noai.textContent = gen ? 'A local AI watches the video – on your PC. Nothing is uploaded.' : 'No AI: plain sound analysis, done on your PC. Nothing is uploaded.';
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
        try { const env = await invoke('read_sound', { path }); progress(1); return env; }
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
function setFlow(f) { auFlow = f; playLock(); }
/** 1.5.5 (user: "Why can i already press play when the script is still being created?") – while it's made there's nothing
 *  that looks like play: no mark in the middle, the play buttons are grey, and a press only says why */
const PLAY_NO = 'The script is still being made. The video plays once it’s ready.';
let playNoT = 0;
function playNo() { if (!makingNow()) return false; if (Date.now() - playNoT > 1500) { playNoT = Date.now(); toast(PLAY_NO); } return true; }
function playLock() {
    const on = makingNow();
    document.body.classList.toggle('play-no', on);
    for (const id of ['#pl-play', '#ed-play']) { const b = $(id); if (!b) continue; b.setAttribute('aria-disabled', on); if (on) b.dataset.tip = PLAY_NO; else delete b.dataset.tip; }
    auSaved();
}
/** the card's corner: being made… / saving… / ✓ saved for this video */
function auSaved() {
    if (!cur?.auto) return;
    const dirty = !!cur.dirty || !cur.autoPath;
    $('#au-state').classList.toggle('dirty', dirty);
    $('#au-state-t').textContent = auFlow ? 'being made…' : dirty ? 'saving…' : '✓ saved for this video';
}
/** 1.4.6 – this video's script is being made right now (steamygen's Make, or the queue on this very video) */
function makingNow() { return !!auFlow || (typeof lqRun !== 'undefined' && lqRun && !!cur && lqQ.some(q => q.state === 'running' && q.key === cur.info?.key)); }
/** a steamyscript is being made for the open video and another one is about to open: ask – it stops the making
 *  (0.28.17; the same window as "Save the changes?", with its own words) */
function askStopMaking(why = 'open') {
    return new Promise(resolve => {
        const box = $('#unsaved'), c = cur, h = box.querySelector('.s-title-sm');
        const old = [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent];
        // (1.3.18, user: "why does it say 'stop it and open' if I want to close steamytoy, lmao") – the words fit what you do
        const w = c?.auto?.engine === 'gen' || isPro() ? 'steamyproscript' : 'steamyscript';
        const say = { open: ['Opening another video stops it', 'Stop it and open'], close: ['Closing steamytoy stops it', 'Stop it and close'],
                      switch: ['Switching to another script stops it', 'Stop it and switch'] }[why] || ['This stops it', 'Stop it'];
        h.textContent = `Stop making the ${w}?`;
        $('#uns-t').textContent = `steamytoy is still making the ${w} for “${c.info?.name || 'this video'}”. ${say[0]} – you can make it again later.`;
        $('#uns-discard').textContent = say[1]; $('#uns-cancel').textContent = 'Keep making it';
        $('#uns-save').classList.add('hidden');
        box.classList.add('on');
        const done = v => {
            box.classList.remove('on'); document.removeEventListener('keydown', keys, true);
            [h.textContent, $('#uns-discard').textContent, $('#uns-cancel').textContent] = old; $('#uns-save').classList.remove('hidden');
            resolve(v);
        };
        const keys = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
        document.addEventListener('keydown', keys, true);
        $('#uns-discard').onclick = () => done(true);
        $('#uns-cancel').onclick = () => done(false);
        $('#uns-cancel').focus();
    });
}
/** 1.16.1 – how long Pro's AI looks, in seconds per second of video: your PC's speed test, else what the queue measured, else what a
 *  strong card needs. (Before it said a quarter of the video's length; really it's 1.5 to 3.5 times) */
function lookRate() {
    const sp = proSpeed(); if (sp?.perMin) return sp.perMin / 60;
    return lqRate().pro;
}
const AU_STEPS = { read: 'Reading the sound', look: 'Watching the whole video', beat: 'Finding the beat and the parts', save: 'Saving it next to the video' };
function auStatus(html, prog = null) {
    const busy = prog != null;
    $('#au-busy').classList.toggle('hidden', !busy);
    $('#au-status').classList.toggle('hidden', busy);
    if (busy) {
        const st0 = $('#au-status'); st0.innerHTML = ''; st0.classList.remove('ok', 'warn', 'err');
        const text = html.replace(/<[^>]+>/g, '');
        const step = /^Reading/.test(text) ? 'read' : /^Watching/.test(text) ? 'look' : /^Building/.test(text) ? 'beat' : /^Saving/.test(text) ? 'save' : '';
        const flow = auFlow || (step ? [step] : []);
        const k = flow.indexOf(step);
        const exact = step === 'read' || step === 'look';   // reading and watching have a real percentage
        $('#au-busy-t').textContent = auFlow ? makingLabel() + '…' : (step ? AU_STEPS[step] + '…' : text);
        const pc = auFlow ? jobPc(flow, step, exact ? prog : .5) : exact ? Math.round(prog * 100) : null;   // (1.5.5) the whole job, the same number as on the tab
        $('#au-busy-pc').textContent = pc != null ? pc + ' %' : '';
        $('#au-bar').classList.toggle('indet', pc == null);
        $('#au-prog').style.width = pc != null ? pc + '%' : '';
        $('#au-busy-steps').innerHTML = flow.length > 1 ? flow.map((s, i) => `<li class="${i < k ? 'done' : i === k ? 'now' : ''}">${AU_STEPS[s]}</li>`).join('') : '';
        const vd = cur?.info?.duration || video().duration || 0, min = Math.round(vd * lookRate() / 60);
        $('#au-busy-note').textContent = step === 'read' ? 'Only the first time for this video – afterwards changes play instantly.'
            : step === 'look' ? `The AI watches the whole video once${vd ? `, about ${min < 1 ? 'a minute' : min < 90 ? min + ' min' : (min / 60).toFixed(1) + ' hours'} on your PC` : ''}. It's kept, so the next script for it takes seconds.` : '';
        stageBusy(`${auFlow ? makingLabel() : AU_STEPS[step] || text}${pc != null ? ' · ' + pc + ' %' : '…'}`);
        if (auFlow) tabProg(flow, step, exact ? prog : .5);
        return;
    }
    tabProg(null);
    const st = $('#au-status');
    st.innerHTML = html;
    st.classList.toggle('ok', /class="ok-t"/.test(html));
    st.classList.toggle('warn', /class="warn-t"/.test(html));
    st.classList.toggle('err', /class="err-t"/.test(html));
    stageBusy(null);
}
/** 1.3.7 – the steamygen tab while a steamyscript is made: the whole job's % (reading the sound ~15 %, the look ~80 %,
 *  the rest quick), a flowing badge and a glowing line under the tab; "✓ ready" for a moment at the end. Shown from the
 *  other tabs – on steamygen itself the card and the video say it already. null = away, 'done' = finished. */
let tabProgT = 0;
function jobPc(flow, step, prog) {
    const W = { read: .15, look: .8, beat: .03, save: .02 }, w = s => W[s] || .05;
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
/** 1.3.0: what's being made, in words – "Making the steamyproscript for vibrators" (user: "it should of course say what
 *  type of script it is making") */
function makingLabel() {
    const k = cur?.autoKind && cur.autoKind !== 'any' ? cur.autoKind : genKind();
    return `Making the ${scriptWord()}${KIND_FOR[k] ? ' ' + KIND_FOR[k] : ''}`;
}
/** 1.3.0: Cancel while it's made – the AI stops, nothing of it is kept (nothing is saved before the end anyway) */
function cancelMake() {
    const c = cur;
    if (!c || !auFlow) return;
    c.makeCancel = true;
    invoke('pro_cancel').catch(() => {});
    stageBusy('Stopping…');
}
function stageBusy(text, ok = false) {
    const b = $('#stage-busy');
    $('#stage-busy-x')?.classList.toggle('hidden', !auFlow || ok || text == null || text === 'Stopping…');
    if (text == null) { if (!b.classList.contains('ok')) { clearTimeout(stageBusyT); b.classList.add('hidden'); } return; }   // (1.0.5: the ✓ note keeps its timer)
    clearTimeout(stageBusyT);
    b.classList.remove('hidden'); b.classList.toggle('ok', ok);
    $('#stage-busy-t').textContent = text;
    if (ok) stageBusyT = setTimeout(() => { b.classList.add('hidden'); b.classList.remove('ok'); }, 3500);
}
function renderAuto() {
    setTimeout(tabSums, 0);
    setTimeout(renderFine, 0);   // funscript ↔ steamyscript: Toy feel shows (and the engine gets) the right thing
    const other = otherMaker(), on = !!cur?.auto && !other;
    $('#fun-studio')?.classList.toggle('mk-other', other);
    $('#au-ctrl').classList.toggle('hidden', !on);
    $('#au-state').classList.toggle('hidden', !on);
    const ask = !!cur && ((!cur.auto && !cur.script && !cur.error) || other);
    $('#au-ask').classList.toggle('hidden', !ask);
    if (ask) { askWords(); $('#au-name').innerHTML = scriptBadge({ pro: isPro() }); }   // (1.7.0: the card's name is the one you'd make)
    if (ask) sndCheckSoon(cur); else $('#snd-tip')?.classList.add('hidden');
    $('#au-status').classList.toggle('hidden', ask);
    $('#au-make-t').textContent = makeWords();
    // the steamyscript section: only for videos that don't have their own funscript
    const noStudio = !cur || (!!cur.script && !cur.auto);
    $('#fsec-auto').classList.toggle('hidden', noStudio);
    $('#f-play').classList.toggle('no-studio', noStudio);   // the right sidebar only when there's a steamyscript (or none yet)
    renderAutoKind();
    if (!cur) { auStatus(''); return; }
    if (!on) return;
    const p = cur.auto, pc = x => Math.round(x * 100);
    // this video's steamyscript saves itself (0.17.1) – the header only says where it stands
    auSaved();
    $('#au-undo').disabled = !cur.openAuto || (sameAuto(cur.auto, cur.openAuto) && !!cur.auto.edge === !!cur.openAuto.edge);
    const style = autoStyle(p);
    $$('#au-styles button').forEach(b => b.classList.toggle('on', b.dataset.s === style));
    renderOwnStyles();
    renderPicker(style);
    // 2 – frequencies
    const lo = p.freq_lo ?? 30, hi = p.freq_hi ?? 250;
    $('#au-freq-v').textContent = `${fmtHz(lo)} – ${fmtHz(hi)}`;
    $$('#au-pre button').forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.lo - lo) < 1 && Math.abs(+b.dataset.hi - hi) < 1));
    renderSpectrum();
    // 3 – movement
    const shape = ['rhythm', 'beats'].includes(p.shape) ? p.shape : 'sound', sound = shape === 'sound', rhythm = shape === 'rhythm';
    $$('#au-shape button').forEach(b => b.classList.toggle('on', b.dataset.v === shape));
    setRange($('#au-dens'), pc(p.density));
    $('#au-dens-v').textContent = rhythm ? (p.density < .35 ? 'half time' : p.density < .7 ? 'every beat' : 'every kick, fast rolls')
        : sound ? (p.density < .25 ? 'smooth' : p.density < .6 ? 'medium' : p.density < .85 ? 'fine' : 'very fine')
        : (p.density < .25 ? 'few, slow' : p.density < .6 ? 'medium' : p.density < .85 ? 'many' : 'very many');
    $('#au-dens-l').textContent = rhythm ? 'half time' : sound ? 'smooth outline' : 'few, slow moves';
    $('#au-dens-r').textContent = rhythm ? 'every kick' : sound ? 'every wiggle' : 'many, fast moves';
    $('#au-sens-f').classList.toggle('hidden', rhythm && $('#fun-studio')?.dataset.gf !== 'pro');   // "On the beat" doesn't use it (steamygen's bodies parts do)
    $('#au-edge').classList.toggle('hidden', !rhythm); $('#au-edge').classList.toggle('s-on', !!p.edge);
    setRange($('#au-sens'), pc(p.sensitivity));
    $('#au-sens-v').textContent = p.sensitivity < .25 ? 'ignored' : p.sensitivity < .6 ? 'some count' : p.sensitivity < .85 ? 'most count' : 'all count';
    // 4 – range + dynamics (dynamics = the opposite of evenness)
    const f = pc(p.floor), d = pc(p.depth);
    $('#au-floor').value = f; $('#au-depth').value = d;
    $('#au-dsel').style.left = f + '%'; $('#au-dsel').style.right = (100 - d) + '%';
    $('#au-range-v').textContent = `${f} – ${d}`;
    setRange($('#au-dyn'), 100 - pc(p.evenness)); $('#au-dyn-v').textContent = (100 - pc(p.evenness)) + ' %';
    renderAP(p);
    renderHand(p);
    renderOlder(p);
    const nm = $('#au-name');
    if (nm) { const lk = cur?.autoPath ? scriptLook(cur.autoPath, p?.engine) : { pro: isPro() }; const h = scriptBadge(lk); if (nm.innerHTML !== h) nm.innerHTML = h; }
    renderKind();
    $('#au-fname').textContent = `“video name ${ssWord(p.engine === 'gen')}${p.toy === 'stroke' ? ' stroke' : p.toy === 'vibrate' ? ' vibe' : ''}”`;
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
    note.innerHTML = rhythm ? (cur?.autoNote || '') : '<span class="dim">The song map is for “On the beat” (Fine-tune → How it moves).</span>';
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
        // made on another PC: the sound was never read on this one – read it quietly, then who leads shows here too
        if (!r && c.auto.engine === 'gen') {
            const v = video(); if (!v.duration) await new Promise(ok => { v.addEventListener('loadedmetadata', ok, { once: true }); setTimeout(ok, 8000); });
            if (cur !== c) return;
            r = await invoke('autogen_map', { key: c.info.key, videoPath: c.info.video_path, params: c.auto, read: v.duration || (c.script?.duration_ms || 0) / 1000 });
        }
        if (cur !== c || !r) return;
        if (!c.autoNote) c.autoNote = autoNote(r);
        c.autoMap = r.map || null;
        renderSongMap();
        if (c.auto?.engine === 'gen') { renderGen(c.auto); drawHeat(); renderStory(); }   // steamygen: who leads comes with the map
    } catch (_) { /* no map – nothing to show */ }
}
/** 1.7.0 – "Script for  〰 Vibrator | ↕ Stroker" under Classic / Pro, and one line under it when the toy and the pick differ. */
function renderAutoKind() {
    const row = $('#gen-for'), note = $('#gen-for-note'); if (!row) return;
    const show = !!cur?.info && !cur.error && !(cur.script && !cur.auto);   // (a funscript plays as it is, for both)
    row.classList.toggle('hidden', !show); note.classList.toggle('hidden', !show);
    const kind = auFlow && cur?.auto?.toy ? autoKindNow() : genKind(), mine = toyKind();
    $('#fun-studio').dataset.for = kind;
    if (!show) return;
    const pro = proHidden() ? undefined : isPro(), made = hasKind(cur, kind, pro);
    row.classList.toggle('busy', !!auFlow);
    row.querySelectorAll('[data-for-k]').forEach(b => {
        const k = b.dataset.forK, has = hasKind(cur, k, pro);
        b.classList.toggle('on', k === kind); b.setAttribute('aria-pressed', k === kind); b.disabled = !!auFlow;
        b.dataset.tip = `${k === 'stroke' ? 'For toys that move up and down.' : 'For toys that vibrate.'} ${has ? 'Made for this video.' : 'Not made for this video yet.'}`;
    });
    const tag = $('#gen-for-tag');
    tag.textContent = auFlow ? '' : !made ? 'not made' : mine === kind ? '● fits your toy' : '';
    tag.classList.toggle('ok', made && mine === kind);
    // the line under it: [look, words, where its button leads]
    const n = auFlow ? null : !mine ? ['', 'No toy connected. You can still make, look at and change both.']
        : kindBlocked() ? ['bad', kind === 'vibrate' ? "Your toy is a stroker. The vibrator version can be far too fast for it, so the toy doesn't play it." : "Your stroker doesn't play the vibrator version, it can be far too fast for it.", kind === 'vibrate' ? 'stroke' : '']
        : kind === 'stroke' && mine === 'vibrate' && made ? ['w', "Your toy is a vibrator. It plays this stroker version while you look at it; the one for vibrators fits it better.", 'vibrate'] : null;
    note.classList.toggle('hidden', !n); if (!n) return;
    note.className = `gen-for-note ${n[0]}`;
    note.innerHTML = `<span>${n[1]}</span>${n[2] ? `<button data-to="${n[2]}">To ${n[2] === 'stroke' ? 'Stroker' : 'Vibrator'}</button>` : ''}`;
    const b = note.querySelector('button'); if (b) b.onclick = () => setPickKind(b.dataset.to);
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
(function autoLineLoop() {
    if (cur?.auto && document.getElementById('v-fun')?.classList.contains('on')) { drawAutoLine(); songMapPlayhead(); }
    requestAnimationFrame(autoLineLoop);
})();
/** Shows a new steamyscript (from build or tune) in the player. */
/** "130 BPM · drops at 0:30 and 1:44" – or why "On the beat" followed the sound instead. */
const autoNote = r => !r?.note ? '' : (/^No steady beat/.test(r.note) ? `<span class="warn-t">⚠ Warning:</span> ${esc(r.note)}` : `♪ ${esc(r.note)}`);
function applyAuto(r) {
    if (cur) { cur.autoNote = autoNote(r); cur.autoMap = r.map || null; }
    if (cur?.auto && r.map?.recipe && cur.auto.auto_recipe === 'auto') {
        const [id, why] = r.map.recipe;
        Object.assign(cur.auto, AP_DEF, AP_RECIPES[id]?.set || {}, { auto_recipe: '', cut_accent: cur.auto.cut_accent ?? .6 });
        cur.autoWhy = `Picked by itself: ${AP_RECIPES[id]?.name || id} – ${why}.`;
    } else if (cur?.auto?.auto_recipe === 'auto') cur.auto.auto_recipe = '';
    cur.script = { path: cur.autoPath || '', actions: r.actions, duration_ms: r.duration_ms, points: r.points, meta: cur.script?.meta };
    cur.error = null;
    renderScriptInfo(); renderSongMap(); sync();   // the map that came with this script, right away
    if (cur?.auto?.engine === 'gen') renderGen(cur.auto);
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
async function readAudio(c) {
    auStatus('Reading the audio… 0 %', 0);
    let env;
    try { env = await decodeEnvelope(c.info.video_path, p => { if (cur === c) auStatus(`Reading the audio… ${Math.round(p * 100)} %`, p); }); }
    catch (e) {
        // 1.2.0: no sound at all – Pro follows the picture alone (user: "this video has no audio track. but why does pro
        // need one can it not only use the video?"); Classic needs the music, so it still says so
        if (String(e?.message || e) !== 'no-audio' || !isPro()) throw e;
        const secs = cur === c && video().duration ? video().duration : (c.script?.duration_ms || 0) / 1000;
        if (!secs) throw e;
        const n = Math.ceil(secs * 100), z = () => new Array(n).fill(0);
        env = { full: z(), low: z(), bands: BANDS.map(z) };
        c.noSound = true;
        toast('This video has no sound – Pro follows the picture alone.');
    }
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
/** Cancel took effect: back to how the video was – no script, nothing saved */
function makeCancelled(c) {
    setFlow(null); c.makeCancel = false;
    if (!putBefore(c)) { c.auto = null; c.autoPath = null; c.savedAuto = null; }
    stageBusy(null); $('#stage-busy').classList.add('hidden');
    if (cur === c) { renderAuto(); renderScriptInfo?.(); auStatus(''); }
    toast('Stopped – nothing of it was kept.');
}
async function autogenFirst(kind = genKind()) {
    const c = cur;
    c.makeCancel = false;
    $('#au-status').classList.remove('hidden');
    // 1.2.0: Pro without its AI (FFmpeg or the models missing) used to make a steamyproscript from the quick look only,
    // without a word – it says so now and opens Pro's window, where the missing files come in one click
    if (isPro() && (!GOBLIN?.ffmpeg || WATCH_NA)) { await proRecheck(); if (cur !== c) return; }   // (1.4.10) here by now?
    if (isPro() && (!GOBLIN?.ffmpeg || WATCH_NA)) {
        auStatus(`<span class="warn-t">⚠ Warning:</span> Pro's AI isn't complete – ${!GOBLIN?.ffmpeg ? 'FFmpeg (it reads the video for the AI)' : 'some AI models'} ${!GOBLIN?.ffmpeg ? 'is' : 'are'} missing. Pro's window gets ${!GOBLIN?.ffmpeg ? 'it' : 'them'} in one click.`);
        openProPop?.();
        return;
    }
    if (isPro() && c.info?.video_path) { const go = await longFirst([c.info.duration || video().duration || 0]); if (go !== true) { if (go === 'short') show('lib'); return; } if (cur !== c || auFlow) return; }
    // (1.4.10) making the other maker's script (or the other toy's version): what plays now comes back if it's stopped
    c.before = c.auto ? { auto: c.auto, autoPath: c.autoPath, savedAuto: c.savedAuto, openAuto: c.openAuto, autoKind: c.autoKind } : null;
    c.auto = autoDefaults(kind);
    const ds = defaultStyleFor(kind);
    if (ds) { c.autoBase = ds.name; applyStyleHelper(ds); }
    c.autoPath = null; c.savedAuto = null; c.autoKind = kind;   // a new file for this version
    renderAuto();
    // steamygrind needs the picture before it can build; in Pro a PMV gets it too (the picture decides the strength)
    const look = (actE(c.auto) || (isPro() && !!GOBLIN?.ffmpeg && !WATCH_NA)) && !!c.info?.video_path;
    setFlow(look ? ['read', 'look', 'beat', 'save'] : ['read', 'beat', 'save']);
    video().pause();   // (1.4.6) it plays once the script is ready
    renderScriptInfo();      // (a video with a funscript: "Make a steamyscript too" goes away while it's made)
    // the card opens and comes into view, so the progress can't be missed
    const card = $('#fsec-auto');
    if (card && !card.open) { card._quiet = true; card.open = true; }
    auStatus('Reading the audio… 0 %', 0);
    requestAnimationFrame(() => $('#au-busy').scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    try {
        let r, env = null;
        const kept = await loadKeptSound(c);
        if (kept) setFlow(look ? ['look', 'beat', 'save'] : ['beat', 'save']);
        else { env = await readAudio(c); if (cur !== c) return; }
        if (c.makeCancel) return makeCancelled(c);
        if (look) {
            auStatus('Watching the whole video… 0 %', 0);
            await scanCuts(c, true);
            if (cur !== c) return;
        }
        if (c.makeCancel) return makeCancelled(c);
        auStatus('Building the script…', 1);
        r = kept ? await invoke('autogen_tune', { key: c.info.key, params: c.auto })
                 : await invoke('autogen_build', { key: c.info.key, env, params: c.auto, videoPath: c.info.video_path });
        if (cur !== c) return;
        if (r.silent) { setFlow(null); if (!putBefore(c)) c.auto = null; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> This video\'s audio is silent – there\'s nothing to build a script from.'); return; }
        if (!r.actions) { setFlow(null); c.dirty = true; renderAuto(); auStatus('<span class="warn-t">⚠ Warning:</span> No clear beats found. Try a higher sensitivity or more movements.'); return; }
        c.before = null;
        applyAuto(r);
        await autoSave(true);
        setFlow(null);
        if (cur === c) renderAutoKind();
    } catch (e) {
        setFlow(null);
        if (cur !== c) return;
        if (!putBefore(c)) c.auto = null; renderAuto();
        auStatus(`<span class="err-t">●</span> ${String(e?.message || e) === 'no-audio' ? "This video has no audio track steamytoy can read." : esc(e?.message || e)}`);
    }
}
let autoT = null;
// ------------------------------------------------------------------ hand-made steamyscripts (0.26.3)
// A steamyscript can carry "handmade" (who wrote it): its points weren't made from its settings. The card says so, and
// anything that would rebuild it from the music asks first; a copy is kept, and Undo puts the hand-made points back.
// ---- 0.28.9: a steamyscript from an older steamytoy says so – and offers to rebuild it (never by itself)
let BEAT_GEN = 1;
function renderOlder(p) {
    let el = $('#au-older');
    if (!el) { el = document.createElement('div'); el.className = 'au-older hidden'; el.id = 'au-older'; $('#au-ctrl')?.prepend(el); }
    const old = !!p && !!cur?.autoPath && !p.handmade && !cur?.savedAuto?.handmade && Math.max(1, p.engine_gen || 0) < BEAT_GEN;
    el.classList.toggle('hidden', !old);
    if (!old) return;
    el.innerHTML = `<span>Made with an older steamytoy – the newest makes better steamyscripts.</span><button class="s-btn" id="au-older-go">Rebuild it</button>`;
    $('#au-older-go').onclick = () => { if (!cur?.auto) return; cur.auto.engine_gen = BEAT_GEN; autoTune(); toast('Rebuilt with the newest steamytoy – Undo brings the old one back', 4000); };
}
function renderHand(p) {
    let el = $('#au-hand');
    if (!el) { el = document.createElement('div'); el.className = 'au-hand hidden'; el.id = 'au-hand'; $('#au-ctrl')?.prepend(el); }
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
        await invoke('hand_restore', { path: c.autoPath, points: c.handPoints, params: c.handAuto });
        c.auto = { ...c.handAuto }; c.savedAuto = { ...c.handAuto }; c.openAuto = { ...c.handAuto }; c.dirty = false; c.handOk = false;
        c.script = { ...(c.script || {}), points: c.handPoints.map(x => [x[0], x[1]]) };
        renderAuto(); renderScriptInfo(); sync();
        toast('The hand-made steamyscript is back');
    } catch (e) { fail(e); }
    return true;
}
function autoTune() {
    if (!cur?.auto) return;
    if (handGate(autoTune)) return;
    cur.dirty = !cur.autoPath || !sameAuto(cur.auto, cur.savedAuto) || !!cur.auto.edge !== !!cur.savedAuto?.edge; renderAuto();
    clearTimeout(autoT);
    autoT = setTimeout(async () => {
        const c = cur;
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
            if (cur !== c) return;
            if (!r.actions) { auStatus('<span class="warn-t">⚠ Warning:</span> With these settings no beats are left. Try more sensitivity.'); return; }
            applyAuto(r);
            // no line of its own while tuning (it came and went with every change and moved the sidebar) – the header
            // says saving… / ✓ saved for this video; a warning or an error still shows here
            auStatus('');   // (worked – an older warning no longer applies)
            if (cur.dirty && cur.autoPath) { clearTimeout(autoSaveT); autoSaveT = setTimeout(() => { if (cur === c && c.dirty) autoSave(false, true); }, 1200); }
        } catch (e) { auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`); }
    }, 180);
}
const readyWords = c => `✓ ${scriptWord()} ready${kindBlocked(c) ? '' : ' – it plays now'}`;
let autoSaveT = null, libReloadT = null;
/** Write this video's steamyscript (first = just made; quiet = saved by itself after a change). */
async function autoSave(first, quiet = false) {
    const c = cur;
    if (!c?.auto) return;
    clearTimeout(autoSaveT);
    try {
        if (!quiet) auStatus(first ? 'Saving the steamyscript…' : 'Saving…', 1);
        const r = await invoke('autogen_save', { key: c.info.key, videoPath: c.info.video_path, name: c.info.name, params: { ...c.auto, bands: c.bandDb || c.auto.bands || [] }, existing: c.autoPath, videoLen: (cur === c && video().duration) || c.info.duration || null, label: c.autoBase || null });
        if (first && c.auto.engine === 'gen') proMadeNow();
        c.autoPath = r.path; c.dirty = false; c.info.script_source = 'auto'; c.savedAuto = { ...c.auto };
        const k = c.auto.toy === 'stroke' || c.auto.toy === 'vibrate' ? c.auto.toy : 'any';
        c.autoKind = k; c.autoVersions = [...new Set([...(c.autoVersions || []), k + (c.auto.engine === 'gen' ? '+pro' : '')])];
        { const w = c.auto.engine === 'gen' ? 'pro' : 'classic'; c.playing = w; c.alts = altsFor(c, k === 'any' ? genKind() : k); }
        // the one just made plays from now on, also after a restart (1.4.10: this ran before `playing` was set and kept the
        // one before – a Classic steamyscript came back over the new steamyproscript; user: "if you create a classic script
        // first and then a pro script, only the classic get played")
        if (first && (c.realPath || c.alts.length > 1)) { c.choice = c.playing; invoke('script_choice_set', { key: c.info.key, choice: c.playing }).catch(() => {}); }
        if (c.script) { c.script.path = r.path; c.script.meta = r.meta || {}; }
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
    } catch (e) {
        if (String(e) === 'need-audio') { autoTune(); return; }
        setFlow(null);
        auStatus(`<span class="err-t">●</span> ${esc(e?.message || e)}`);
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
    if (folded && card.closest('#gen-flow')) return;   // steamytoy Pro: steamygen's column keeps everything open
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
    put('tab-video-s', !cur ? '' : cur.auto ? 'steamyscript' : cur.script ? 'funscript' : 'no script');
    const stroke = toyKind() === 'stroke';
    put('tab-feel-s', funPure() ? 'as made' : stroke ? [txt('#ft-lo-v'), txt('#ft-hi-v')].filter(Boolean).join(' – ') : [txt('#ft-str-v'), txt('#ft-curve .on')].filter(Boolean).join(' · ').toLowerCase());
    const off = txt('#off-v');
    put('tab-timing-s', [txt('#tt-v'), off && off !== '0 ms' ? `video ${off}` : ''].filter(Boolean).join(' · '));
    const bpm = /(\d+(?:\s*→\s*\d+)?)\s*BPM/.exec(txt('#au-note'));
    put('tab-heard-s', bpm ? `${bpm[1]} BPM` : '');
    const style = $('#au-own button.on b')?.textContent || $('#au-styles button.on')?.firstChild?.textContent || '';
    put('tab-feels-s', (cur?.auto?.handmade || cur?.savedAuto?.handmade) && !cur?.handOk ? 'hand-made' : style.trim());
    put('tab-moves-s', txt('#au-dens-v').toLowerCase());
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
    $$('#au-styles button').forEach(b => b.onclick = () => {
        if (!P() || !AUTO_STYLES[b.dataset.s]) return;
        // (a built-in style carries no AI part – this video's stays)
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AUTO_STYLES[b.dataset.s], gen_balance: cur.auto.gen_balance, beat_ai: cur.auto.beat_ai, beat_lock: cur.auto.beat_lock, toy: cur.auto.toy || '', edge: !!cur.auto.edge }; autoTune();
    });
    $$('#au-pre button').forEach(b => b.onclick = () => { if (!P()) return; P().freq_lo = +b.dataset.lo; P().freq_hi = +b.dataset.hi; autoTune(); });
    $$('#au-shape button').forEach(b => b.onclick = () => { if (!P()) return; P().shape = b.dataset.v; autoTune(); });
    $('#au-dens').addEventListener('input', e => { if (!P()) return; P().density = +e.target.value / 100; autoTune(); });
    $('#au-sens').addEventListener('input', e => { if (!P()) return; P().sensitivity = +e.target.value / 100; autoTune(); });
    $('#au-dyn').addEventListener('input', e => { if (!P()) return; P().evenness = 1 - +e.target.value / 100; autoTune(); });
    $('#au-floor').addEventListener('input', e => { if (!P()) return; P().floor = Math.min(+e.target.value, Math.round(P().depth * 100) - 5) / 100; autoTune(); });
    $('#au-depth').addEventListener('input', e => { if (!P()) return; P().depth = Math.max(+e.target.value, Math.round(P().floor * 100) + 5, 5) / 100; autoTune(); });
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
    $('#au-undo').onclick = async () => { if (!P() || !cur.openAuto) return; if (await handUndo()) return; cur.auto = { ...cur.openAuto }; autoTune(); toast('Back to how this video was when you opened it'); };
    // delete the video's steamyscript (asks first; never for good – Eagle's trash or steamytoy's folder)
    $('#au-del').onclick = () => {
        if (!cur?.autoPath) { toast("This steamyscript isn't saved yet – nothing to delete"); return; }
        askDeleteAuto({ key: cur.info.key, id: cur.info.id, path: cur.autoPath });
    };
    $('#del-no').onclick = () => { $('#del-ask').classList.remove('on'); delTarget = null; };
    const delGo = async both => {
        $('#del-ask').classList.remove('on');
        const t = delTarget; delTarget = null; if (!t) return;
        const all = both ? [t.path, t.other] : [t.path], forget = !!t.pro && $('#del-ai-c').checked; let done = 0;
        try {
            let where = ''; for (const path of all) { where = await invoke(t.edited ? 'edit_delete' : 'autogen_delete', { key: t.key, path, ...(forget ? { forget } : {}) }); done++; }
            const it = all.length > 1 ? 'Both deleted – they’re' : 'Deleted – it’s';
            toast((where === 'eagle' ? `${it} in Eagle’s trash` : `${it} in steamytoy’s “deleted steamyscripts” folder`) + (forget ? '. What the AI saw is gone too' : ''), 4000);
            // the video is open with this steamyscript: open it again without it
            // (from steamylib's right-click menu: in the background, where it was – the page stays on steamylib)
            const low = all.map(p => p.toLowerCase()); if (low.includes(ed.saveTo?.toLowerCase())) ed.saveTo = null;
            if (cur?.info?.id === t.id && [cur.autoPath, cur.realPath].some(p => low.includes(p?.toLowerCase()))) await openVideo({ id: t.id, at: video().currentTime || 0, stay: !$('#v-fun').classList.contains('on') });
            loadLibrary().catch(() => {});
        } catch (e) { fail(e); if (done) loadLibrary().catch(() => {}); }
    };
    $('#del-yes').onclick = () => delGo(false);
    $('#del-both').onclick = () => delGo(true);
    $('#hand-yes').onclick = () => handAnswer(true);
    $('#hand-no').onclick = () => handAnswer(false);
    $('#au-reset').onclick = () => { if (!P()) return; cur.auto = { ...autoDefaults(cur.auto.toy), engine: cur.auto.engine || '' }; autoTune(); };
    // 1.2.0: "start from scratch again and regenerate it" – the script is made again like the first time, default
    // settings, saved as a new file (the old one is put aside, never deleted for good)
    $('#au-again').onclick = e => {
        const b = e.currentTarget;
        if (!cur?.auto) return;
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Sure? Your changes to it are replaced – click again'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Start over – make it again'; }, 4000); return; }
        b.classList.remove('sure'); b.textContent = 'Start over – make it again';
        const kind = cur.autoKind && cur.autoKind !== 'any' ? cur.autoKind : genKind();
        cur.auto = null; renderAuto();
        autogenFirst(kind);
    };
    bindAP(P);
    bindGrind(P);
    $('#au-style-save').onclick = () => { $('#au-keep').classList.remove('hidden'); if (!P()) { toast('Open a video with a steamyscript first'); return; } openNameBox('save', -1, uniqueStyleName(cur.auto.toy === 'stroke' ? 'My stroke style' : 'My style')); };
    $('#au-name-ok').onclick = commitName;
    // the Styles window
    $('#au-lib-open').onclick = openStylesLib;
    $('#sl-close').onclick = closeStylesLib;
    $('#sl-import').onclick = async () => { await importStyle(null); renderStylesLib(); };
    $('#sl-new').onclick = () => {
        if (!P()) { toast('Open a video with a steamyscript first – a new style is made from what you have there'); return; }
        closeStylesLib(); setPaneTab('studio', 'feels');
        openNameBox('save', -1, uniqueStyleName(cur.auto.toy === 'stroke' ? 'My stroke style' : 'My style'));
    };
    $('#styleslib').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeStylesLib(); } });
    $('#styleslib').addEventListener('mousedown', e => { if (e.target === $('#styleslib')) closeStylesLib(); });
    $('#au-name-cancel').onclick = () => { closeNameBox(); renderAuto(); };
    // the picker does what a click on a style button does
    $('#au-pick').addEventListener('change', e => {
        const v = e.target.value;
        if (v.startsWith('own:')) document.querySelector(`#au-own [data-own="${v.slice(4)}"]`)?.click();
        else document.querySelector(`#au-styles [data-s="${v}"]`)?.click();
        setTimeout(renderAuto, 50);      // (cancelled in the warning: the picker shows what's really used)
    });
    $('#au-name').addEventListener('input', nameBoxLabel);
    $('#au-keep-helper').onclick = e => { e.preventDefault(); S.style_keep_helper = !keepHelper(); save(); renderDefBox(); renderStylesLib(); toast(keepHelper() ? 'Styles keep the steamyhelper look from now on' : 'Styles keep only the steamyscript settings from now on'); };
    $('#au-name').addEventListener('keydown', e => { if (e.key === 'Enter') commitName(); else if (e.key === 'Escape') closeNameBox(); e.stopPropagation(); });
}
