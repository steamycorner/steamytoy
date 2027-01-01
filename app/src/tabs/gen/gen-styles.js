'use strict';
/* 04 steamygen – styles and recipes: the finer settings, your own styles, defaults (how they look: stylemenu.js) */
// ------------------------------------------------------------------ steamyscript (built from the audio)
// new steamyscripts follow the music's beat and its drops ("On the beat", rhythm.rs); without a steady beat
// steamytoy falls back to following the sound by itself
// (1.2.0, the user's first-time defaults: Dynamics 100 %, Detail "every kick, fast rolls", Quiet sounds "all count")
const AUTO_DEFAULTS = { sensitivity: 1, density: 1, depth: 1, floor: 0, evenness: 0, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
/** (1.25.1) Beat takes the beat from the beat AI when its files are here (user: "Yes, use it"). Its switch counts for the next ones too */
const clBeatCan = () => aiOk() && !aiHidden();
const clBeatWant = () => { try { return clBeatCan() && localStorage.getItem('st-classic-beat') !== '0'; } catch (_) { return clBeatCan(); } };
/** a style never decides about it: this video's stays */
const clBeatStays = p => ({ beat_ai: !!p?.beat_ai });
/** the beat AI listens for the beat (about a second, kept per video). Beat never waits long for it: with the graphics card busy
 *  or no beat found it uses its own. True: the beats are in c.auto */
async function clBeats(c) {
    const a = c.auto; if (!a || !clBeatCan()) return false;
    if (a.ext_beats?.length >= 8) return true;
    let t; const end = Date.now() + 1000 * Math.max(20, (c.info.duration || 0) / 60);
    const r = await Promise.race([
        invoke('ai_beats', { key: c.info.key, videoPath: c.info.video_path }).catch(() => null),
        new Promise(ok => { t = setInterval(() => { if (c.makeCancel || Date.now() > end) ok(null); }, 200); }),
    ]);
    clearInterval(t);
    if (c.auto !== a || !(r?.[0]?.length >= 8)) return false;
    a.ext_beats = r[0]; return true;
}
/** 1.105.0 – Beat's eyes: the small part finder looks at the video 20 times a second (seen.rs), on your PC and kept per video. Over an hour nobody wants to wait for it. Without it Beat goes by the song alone */
const eyFor = c => !!c?.auto && !oldScript(c) && (c.auto.shape || 'rhythm') === 'rhythm' && clBeatCan();
const eyWant = () => { try { return localStorage.getItem('st-beat-eyes') !== '0'; } catch (_) { return true; } };
/** (1.112.0) what Beat leaves out for the next scripts too (`AutoParams.plain`) */
const plWant = () => { try { const v = JSON.parse(localStorage.getItem('st-beat-plain') || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
/** (1.173.0, new bug 2) every look at a video has its own number (`c.eyesN` while it runs): a Cancel in gen ends only its own look, not the
 *  queue's, and each one hears only its own percent. Never the same number twice, also not after the window loaded again */
let eyesLast = Date.now();
async function eyLook(c, f) {
    const a = c.auto, n = c.eyesN = ++eyesLast;
    const t = setInterval(() => { if (c.makeCancel || c.auto !== a) { clearInterval(t); eyStop(n); } }, 200);
    try { return await f(n); } finally { clearInterval(t); if (c.eyesN === n) c.eyesN = 0; }
}
const eyStop = n => { if (n) invoke('beat_eyes_stop', { look: n }).catch(() => {}); };
async function clEyes(c, tell) {
    const a = c.auto; if (!eyFor(c) || a.eyes === false || a.look?.steps && a.look?.pace && a.look?.fast) return !!a?.look;   // (1.207.0: and the fast cuts; 1.108.0: a look from before doesn't know the ladder yet; 1.112.0: nor the pace. Both come from the kept looks, no watching again)
    if ((c.info.duration || 0) > 3600) return false;
    let un = () => {};
    try {
        const r = await eyLook(c, async n => {
            un = await listen('eyes-progress', p => { if (p?.[0] === n) tell?.(+p[1] || 0); });
            return invoke('beat_eyes', { look: n, key: c.info.key, videoPath: c.info.video_path });
        });
        if (c.auto !== a || !Array.isArray(r?.show)) return false;
        a.look = r; delete a.show;
        // (1.106.0) the cuts came along: nothing has to look for them afterwards, and the script doesn't change a minute later
        a.cuts = r.cuts || []; a.cuts_done = true; a.cuts_fast = !!r.fast;
        return true;
    } catch (_) { return false; } finally { un(); }
}
/** what a new Beat starts with: your own default style if you set one, else Balanced. For the toy picked on the card (1.125.0) */
/** (1.149.0, the user: "Reset should also reset every option and deselect my own style") the factory settings: no style of yours, every
 *  switch as it comes, every finer setting at its default */
function autoFactory(kind = 'vibrate') {
    return { ...AUTO_DEFAULTS, auto_recipe: 'auto', toy: kind, engine: '', beat_ai: clBeatCan(), eyes: true, plain: [], ...(kind === 'stroke' ? { stroke2: true } : {}) };
}
/** 1.150.0 Back to the default: every setting as steamytoy comes, but what Beat heard and saw (the looks, the cuts, the beats,
 *  Hero's bar …) stays – 1.149.0 threw that away too, and the extras that need the video (the more you see, spikes, the speed of
 *  the action, cuts) had nothing left to work with (found by knobs1500). A Hero script gets Hero's own starting values. */
function autoReset(p) {
    const kind = p?.toy === 'stroke' ? 'stroke' : 'vibrate', keep = { ...(p || {}) };
    for (const k of [...STYLE_KEYS, ...Object.keys(AUTO_DEFAULTS), 'plain', 'eyes', 'beat_ai', 'auto_recipe', 'engine', 'edge', 'hero_shift', 'hero_more', 'hero_shape', 'hero_add', 'hero_drop', 'hero_plain', 'hero_grow', 'hero_own', 'hero_cuts', 'hero_joins', 'beat_mine', 'stroke2', 'style', 'style_at']) delete keep[k];
    const f = autoFactory(kind);
    if (!p?.bar) return { ...keep, ...f, style: 'built:balanced' };   // (1.161.0: that's Balanced, its values are kept once the recipe is in)
    delete f.hero_width; delete f.beat_shape; const h = { ...keep, ...f, beat_ai: false, hero_shift: 0, hero_shape: HERO_SHAPE, plain: [...HERO_PLAIN, 'song'], eyes: false, hero_more: true, edge: false, auto_recipe: '' };
    heroOnto(h, heroStart()); h.style = 'built:hero';   // (1.190.0: that's Plain Hero)
    return h;
}
/** `way` 'hero' (1.190.0): Hero starts with its own ★ style, never with anything of Beat's */
function autoDefaults(kind = 'vibrate', way = '') {
    const stroke = kind === 'stroke';
    const mine = way === 'hero' ? null : styleFeel(defaultStyleFor(kind), kind), more = { toy: kind, engine: '', beat_ai: clBeatWant(), eyes: eyWant(), plain: plWant(), ...(stroke ? { stroke2: true } : {}) };
    return styleFresh(mine ? { ...mine, ...more } : { ...AUTO_DEFAULTS, auto_recipe: 'auto', ...more }, kind, way);
}
// ---- your own styles (S.auto_styles) – saved settings under a name, shareable as one .steamystyle file
// ---- the steamyscript's finer settings (0.24.0): song parts, groove, hit shape, layers – defaults play as before
const AP_DEF = { mix_groove: 1, mix_build: 1, mix_drop: 1, mix_break: 1, spd_groove: 1, spd_build: 1, spd_drop: 1, build_ramp: .5, drop_impact: 'hit', breaks: 'auto',
    progression: 0, rest_min: 0, accent: 0, push_ms: 0, fills: 0, variety: 0, cut_accent: 0, hit_soft: 0, tail: .5, hero_width: 80, beat_shape: 'fade', stroke_tilt: 0, short_fast: 0, layers: false, layer_kick: 1, layer_snare: .5, layer_voice: 0 };
const AP_RANGE = { mix_groove: [0, 1.5], mix_build: [0, 1.5], mix_drop: [0, 1.5], mix_break: [0, 1.5], build_ramp: [0, 1], progression: [-1, 1], accent: [-1, 1], push_ms: [-40, 40],
    variety: [0, 1], cut_accent: [0, 1], hit_soft: [0, 1], tail: [0, 1], hero_width: [20, 300], stroke_tilt: [-1, 1], layer_kick: [0, 1], layer_snare: [0, 1], layer_voice: [0, 1] };
const apGet = (p, k) => p?.[k] ?? AP_DEF[k];
const AP_FMT = {
    build_ramp: v => v < .35 ? 'late' : v < .65 ? 'even' : 'early',
    push_ms: v => Math.abs(v) < 1 ? 'on the beat' : `${v > 0 ? '+' : ''}${Math.round(v)} ms`,
    progression: v => Math.abs(v) < .03 ? 'off' : `${v < 0 ? 'calmer' : 'stronger'} ${Math.round(Math.abs(v) * 100)} %`, accent: v => Math.abs(v) < .03 ? 'off' : `${v < 0 ? 'between' : 'beat 1'} ${Math.round(Math.abs(v) * 100)} %`, variety: v => v < .03 ? 'off' : Math.round(v * 100) + ' %',
    hit_soft: v => v < .1 ? 'sharp' : v < .6 ? 'softer' : 'swelling', tail: v => v < .35 ? 'short' : v < .65 ? 'medium' : 'long', hero_width: v => Math.round(v) + ' ms', beat_shape: v => ({ fade: 'Fade', block: 'Block', spike: 'Spike', peak: 'Peak', step: 'Step', swell: 'Swell', bell: 'Bell', kick: 'Kick', double: 'Double', throb: 'Throb', own: cur?.auto?.shape_own?.name })[v] || 'Fade',
    stroke_tilt: v => v < -.3 ? 'slow down' : v > .3 ? 'fast down' : 'even',
};
const apFmt = (k, v) => AP_FMT[k] ? AP_FMT[k](v) : Math.round(v * 100) + ' %';
/** How many of a card's settings differ from the default – the card header's summary. */
function apChanged(p, keys) { const n = keys.filter(k => { const a = apGet(p, k), d = AP_DEF[k]; return typeof d === 'number' ? Math.abs(a - d) > .005 : a !== d; }).length; return n ? `${n} changed` : 'as is'; }
const AP_CARDS = { parts: ['mix_groove', 'mix_build', 'mix_drop', 'mix_break', 'spd_groove', 'spd_build', 'spd_drop', 'build_ramp', 'drop_impact', 'breaks', 'progression', 'rest_min'],
    groove: ['accent', 'push_ms', 'fills', 'variety', 'cut_accent'], hitshape: ['beat_shape', 'hero_width', 'hit_soft', 'stroke_tilt', 'short_fast'] };
function renderAP(p) {
    if (!p) return;
    const rhythm = (p.shape || 'sound') === 'rhythm', sound = !['rhythm', 'beats'].includes(p.shape), str = p.toy === 'stroke';
    $$('.ap-rhythm').forEach(el => el.classList.toggle('hidden', !rhythm));
    $$('.ap-sound').forEach(el => el.classList.toggle('hidden', !sound));
    $$('.ap-vib').forEach(el => el.classList.toggle('hidden', str)); $$('.ap-str').forEach(el => el.classList.toggle('hidden', !str));
    $$('[data-ap]').forEach(el => { const k = el.dataset.ap, [lo, hi] = AP_RANGE[k], v = apGet(p, k); setRange(el, Math.round((v - lo) / (hi - lo) * 100)); });
    $$('[data-apv]').forEach(el => { el.textContent = apFmt(el.dataset.apv, apGet(p, el.dataset.apv)); });
    $$('[data-ap-seg]').forEach(sg => { const k = sg.dataset.apSeg, v = apGet(p, k); sg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', sg.hasAttribute('data-num') ? Math.abs(+b.dataset.v - v) < .01 : b.dataset.v === v)); });
    const lay = !!apGet(p, 'layers');
    $('#ap-layers').classList.toggle('s-on', lay); $('.ap-layers').classList.toggle('on', lay);
    $$('.pcard[data-card="listens"], .ol-r[data-k="listens"]').forEach(el => el.classList.toggle('layers-on', lay && sound));
    if (lay && sound) $('#au-freq-v').textContent = [['kick', 'layer_kick'], ['snare', 'layer_snare'], ['voices', 'layer_voice']].filter(([, k]) => apGet(p, k) > .02).map(([n, k]) => `${n} ${Math.round(apGet(p, k) * 100)}`).join(' · ') || 'nothing';
    // (1.73.0) Song parts says the song's speed when it's known; a part whose speed isn't 1× keeps its ½× 1× 2× on a stroker too
    const bpmS = /(\d+(?:\s*→\s*\d+)?)\s*BPM/.exec($('#au-note')?.textContent || '');
    for (const [card, keys] of Object.entries(AP_CARDS)) { const el = document.getElementById(`tab-${card}-s`); if (el) el.textContent = card === 'parts' && bpmS ? `${bpmS[1]} BPM` : apChanged(p, keys); }
    $$('.ap-mix-row').forEach(r => { const sg = r.querySelector('.ap-spd'); r.classList.toggle('spd-set', !!sg && Math.abs(apGet(p, sg.dataset.apSeg) - 1) > .01); });
    const rc = apRecipeOf(p);
    $$('[data-recipe]').forEach(b => b.classList.toggle('on', b.dataset.recipe === rc));
    const rs = document.getElementById('tab-recipe-s'); if (rs) rs.textContent = rc ? AP_RECIPES[rc].name : 'your own';
    $$('[data-ap-set]').forEach(b => { const o = JSON.parse(b.dataset.apSet); b.classList.toggle('on', Object.keys(o).every(k => Math.abs(apGet(p, k) - o[k]) < .02)); });
    drawOver(p); osDraw();
    const why = $('#ap-recipe-why'); if (why) why.textContent = cur?.autoWhy || 'A recipe sets the sliders of this card – fine-tune them here.';
    renderCuts(p);
}
// recipes: a whole feel in one click – each is only a set of the finer settings (the rest goes back to the start)
const AP_RECIPES = {
    heard: { name: 'As heard', set: {} },
    burn: { name: 'Slow burn', set: { progression: .7, build_ramp: .25, mix_groove: .8, drop_impact: 'slam' } },
    drops: { name: 'Big drops', set: { mix_groove: .6, mix_drop: 1.3, drop_impact: 'slam', accent: .3 } },
    steady: { name: 'Steady', set: { mix_build: .85, mix_drop: .85, drop_impact: 'soft', breaks: 'hold' } },
    coaster: { name: 'Rollercoaster', set: { accent: .6, fills: 4, variety: .5, drop_impact: 'burst', build_ramp: .75 } },
    edging: { name: 'Edging', set: { rest_min: 5, progression: .3 }, edge: true },
};
const apRecipeOf = p => Object.keys(AP_RECIPES).find(k => { const r = AP_RECIPES[k]; return !!p.edge === !!r.edge && Object.keys(AP_DEF).every(key => { const want = key in r.set ? r.set[key] : AP_DEF[key], v = apGet(p, key); return typeof want === 'number' ? Math.abs(v - want) < .005 : v === want; }); });
function bindAP(P) {
    $$('[data-recipe]').forEach(b => b.onclick = () => {
        if (!P()) return; const r = AP_RECIPES[b.dataset.recipe];
        Object.assign(P(), AP_DEF, r.set); P().layers = false; P().edge = !!r.edge;
        toast(`${r.name} – the cards below show what it set`); autoTune();
    });
    $$('[data-ap-set]').forEach(b => b.onclick = () => { if (!P()) return; Object.assign(P(), JSON.parse(b.dataset.apSet)); autoTune(); });
    $$('[data-ap]').forEach(el => el.addEventListener('input', () => {
        if (!P()) return; const k = el.dataset.ap, [lo, hi] = AP_RANGE[k];
        let v = lo + (hi - lo) * +el.value / 100; v = k === 'push_ms' ? Math.round(v) : k === 'hero_width' ? Math.round(v / 10) * 10 : Math.round(v * 100) / 100;
        P()[k] = v; autoTune();
    }));
    $$('[data-ap-seg]').forEach(sg => sg.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
        if (!P()) return; P()[sg.dataset.apSeg] = sg.hasAttribute('data-num') ? +b.dataset.v : b.dataset.v; autoTune();
    }));
    $('#ap-layers').onclick = e => { e.preventDefault(); if (!P()) return; P().layers = !apGet(P(), 'layers'); autoTune(); };
}
const AI_STYLE = { beat_ai: true };
const STYLE_KEYS = ['shape', 'sensitivity', 'density', 'depth', 'floor', 'evenness', 'freq_lo', 'freq_hi', ...Object.keys(AP_DEF), 'shape_own', ...Object.keys(AI_STYLE)];
/** what a video's steamyscript knows besides its settings (the cuts it found …) – kept when a style is put on it
 *  (0.28.18: a style replaced everything, and the cuts had to be looked for again) */
const analysisOf = p => Object.fromEntries(Object.entries(p || {}).filter(([k]) => !STYLE_KEYS.includes(k) && k !== 'handmade' && k !== 'auto_recipe' && k !== 'style' && k !== 'style_at'));
const myStyles = () => (Array.isArray(S?.auto_styles) ? S.auto_styles : (S.auto_styles = []));
const styleOf = p => Object.fromEntries(STYLE_KEYS.map(k => [k, p[k]]));
// ---- 1.190.0 (TODO 270 + 271, the user: "why does hero not have a style setting like beat where i can save my own presets?" · "They can become one thing";
// the pick: A "one style, two doors"): a style belongs to Beat or to Hero (`way`: '' | 'hero'), each with its own list and ★, and holds up to two parts:
// feel · helper (1.216.0: treats was the third, its hearts are one of the helper's effects now). A part that isn't in it is left alone. Every style is a file of its own (styles.rs).
const STYLE_PARTS = [['feel', 'feel', 'i-wave'], ['see', 'helper', 'i-mark']], partWord = p => STYLE_PARTS.find(x => x[0] === p)[1];
/** what the script is, or is being made as */
const styleWay = (c = cur) => c && c === cur && typeof fixOn === 'function' && fixOn() && fx.src && fxHere() ? 'fix' : c?.auto?.bar || c && (c.wantHero || c.heroNow) ? 'hero' : '';
// 1.204.0 (the user: "why cant i select and save my own styles for fix?"): Fix has its own list and ★, too (`way` = 'fix'). Its feel is Fix's switches and
// sliders (fix.js fixFeel); a Fix has no `auto`, so its mark is kept in fx.style
const wayOf = s => s?.way === 'hero' || s?.way === 'fix' ? s.way : '', wayName = way => way === 'hero' ? 'Hero' : way === 'fix' ? 'Fix' : 'Beat', starKey = way => way || 'vibrate';
const styleP = (c = cur) => styleWay(c) === 'fix' ? fxStyP : c?.auto, styleTune = () => styleWay() === 'fix' ? fxTuned() : autoTune(), styleShow = () => styleWay() === 'fix' ? fxRender() : renderAuto();
const hasPart = (s, p) => !s ? false : p === 'see' ? !!s.helper && typeof s.helper === 'object' : !s.no_feel && (wayOf(s) ? !!s[wayOf(s)] : !!styleVer(s, 'vibrate'));
const partsSay = l => l.map(partWord).join(', ');
/** the ★ one of Beat or Hero (null: Balanced, Plain Hero). One ★ for both toys (before 1.190.0 a stroker's Beat never took it) */
const defaultStyleFor = (toy, way = '') => { const n = S?.auto_style_default?.[starKey(way)]; return !n ? null : n.startsWith('built:') ? builtStyle(n.slice(6)) : myStyles().find(s => wayOf(s) === way && s.name === n) || null; };
/** A style can have a version per toy kind (until 1.108.0; only the vibrator's counts now, the other one stays in the file).
 *  This one's settings for `kind`, or null when it has none. Older styles have one version: `settings` (`made_for`; "" = for both). */
const styleVer = (s, kind) => !s || s.no_feel || wayOf(s) ? null : s.versions?.[kind] || (!s.made_for || s.made_for === kind ? s.settings : null);
const styleFeel = (s, kind) => styleVer(s, kind) || styleVer(s, 'vibrate');
const KIND_WORD = { vibrate: 'vibrator', stroke: 'stroker' };
/** A style with the settings you have now saved as its version for `kind` (the other version stays as it is). */
function withVersion(s, kind, settings) {
    const versions = { ...(s.made_for ? { [s.made_for]: s.settings } : {}), ...(s.versions || {}), [kind]: settings };
    const { no_feel, ...rest } = s;
    return { ...rest, steamytoy_style: 1, made_for: s.made_for || kind, settings: (s.made_for || kind) === kind ? settings : s.settings, versions };
}
/** only what a style decides (1.25.1: with the cuts found, or opened again, no style showed as the used one any more) */
const styleView = p => p && { ...Object.fromEntries(STYLE_KEYS.filter(k => k in p).map(k => [k, p[k]])), beat_ai: null };
/** Which steamyscript version fits: the connected (or lost) toy, else the toy used last, else a vibrator. */
function wantedKind() {
    const k = toyKind();
    if (k) return k;
    const last = Object.values(S?.toys || {}).sort((a, b) => (b.last_connected || 0) - (a.last_connected || 0))[0];
    return last?.kind === 'stroke' ? 'stroke' : 'vibrate';
}
// which version plays: your toy's kind, or the one you picked for this video (a click on the toy in gen's head, when the clip has both)
let pickKind = null;
const genKind = () => pickKind || wantedKind();
/** is there a version for this kind? way: 'classic' / 'pro' / 'joi' = made that way (undefined = any). Older ones fit both kinds. */
const hasKind = (c, kind, way) => (c?.autoVersions || []).some(s => { const [k, w = 'classic'] = s.split('+'); return (k === kind || k === 'any') && (way === undefined || w === way); });
const altsFor = (c, kind) => [...(c?.realPath ? ['fun'] : []), ...['classic', 'pro', 'joi'].filter(w => hasKind(c, kind, w))];
/** what plays is the other kind's version (the picked one isn't made yet) */
const otherKind = (c = cur) => !auFlow && !!c?.auto && !!c.autoKind && c.autoKind !== 'any' && c.autoKind !== genKind();
/** a vibrator's version with a stroker connected: the engine doesn't play it (see vib_only in engine.rs) */
const kindBlocked = (c = cur) => toyKind() === 'stroke' && (c?.auto ? c.auto.toy !== 'stroke' && c.autoKind === 'vibrate' : !!c?.script?.vib);   // (1.168.0: a handmade one for vibrators too, it stayed still without a word)
async function setPickKind(kind) {
    if (auFlow || kind === genKind()) return;
    pickKind = kind;
    document.getElementById('app').dataset.toy = toyKind() || genKind();
    await loadKind(kind);
}
/** The sound levels saved in a steamyscript (7 bands), or null for older ones. */
const savedBands = a => Array.isArray(a?.bands) && a.bands.length === BANDS.length && a.bands.every(Number.isFinite) ? [...a.bands] : null;
const KIND_FOR = { vibrate: 'for vibrators', stroke: 'for strokers', any: 'older, without a toy kind' };
const KIND_ICON = { vibrate: 'i-vib', stroke: 'i-stroke' };
/** The toy changed (vibrator ↔ stroker): steamygen goes back to the toy's kind, the steamyscript to the version for it. */
function autoFollowToy() {
    const c = cur, kind = toyKind(); pickKind = null; gpFor = '';
    // (1.168.0, TODO 205) handmade ones follow the toy too: the clip's own file for it, or the parts filled from the music made again
    if (c?.info && c.opened && !c.auto && c.script && !c.dirty && !auFlow && !genFix && !(typeof ed !== 'undefined' && ed.dirty)) {
        if ((c.funVars || []).some(v => v.vib !== !!c.script.vib) && !!c.script.vib !== (kind === 'vibrate') || (c.autoVersions || []).length && kindBlocked(c))
            return openVideo({ ...(c.info.id != null ? { id: c.info.id } : { path: c.info.video_path }), stay: true, at: video().currentTime || 0 });
        if (c.filled && c.fillFor !== kind) unfillGaps(c).then(() => { if (cur === c && !c.filled) fillGaps(c); });
    }
    return loadKind(wantedKind(), true);
}
/** Open the version for this kind, made the way the open tab makes them if there is one. Not made yet: what plays stays. */
async function loadKind(kind, byToy = false) {
    const c = cur, redraw = () => { renderAuto(); renderScriptInfo(); if (byToy && kindBlocked(c)) blockedToast(); };
    if (!c?.info || !c.autoKind || auFlow) { redraw(); return; }
    if (c.dirty && c.autoPath) await autoSave(false, true);   // (a change still waiting is saved first)
    if (cur !== c || c.dirty) { redraw(); return; }
    c.alts = altsFor(c, kind);
    if (!hasKind(c, kind)) { redraw(); return; }
    try {
        const r = await invoke('auto_switch', { key: c.info.key, videoPath: c.info.video_path, kind, current: c.script?.path || '', pro: null });
        if (cur !== c) return;
        if (r) {
            c.script = r.script; c.autoPath = r.script.path; c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
            c.autoKind = r.auto_kind; c.autoVersions = r.auto_versions; c.dirty = false;
            if (r.alts) { c.playing = beatWay(r.playing); c.alts = r.alts; }
            c.bandDb = savedBands(r.auto) || c.bandDb;
            c.autoMap = null; c.autoNote = ''; loadSongMap(c); auStatus('');
            if (byToy) toast(`Switched to the version ${KIND_FOR[r.auto_kind] || ''}`);
            sync();
        }
    } catch (e) { /* keep playing what plays */ }
    redraw();
}
const blockedToast = () => vcIn || inVibe && !fs && $('#v-fun').classList.contains('mlib-on') || toast(`Your stroker stays still: this script is for vibrators, far too fast for it. Make one for your stroker in gen.`, 6000);
// one-click styles for the steamyscript (all values of AutoParams)
const AUTO_STYLES = {
    gentle:   { sensitivity: .5, density: .2, depth: .6, floor: 0, evenness: .7, freq_lo: 20, freq_hi: 200, shape: 'rhythm' },
    balanced: { ...AUTO_DEFAULTS },
    intense:  { sensitivity: .5, density: .85, depth: 1, floor: .05, evenness: .6, freq_lo: 20, freq_hi: 250, shape: 'rhythm' },
    bass:     { sensitivity: .5, density: .5, depth: 1, floor: .05, evenness: .4, freq_lo: 20, freq_hi: 90, shape: 'rhythm' },
    // (1.163.1, the user: "can we have my own Steamy Mode to be a built-in preset?") their own values; BUILT_MORE has the rest of it
    // (1.208.0, the user: "we should make my own test style for beat the new steamy mode. But we just call it 'steamy'") their style as it was that day
    // (1.216.0, the user: "i want my edited style "test" in beat be the new steamy style": thinner hits, softer edges with Glitch instead of the flash, the hearts)
    steamy:   { ...AUTO_DEFAULTS, accent: 1, variety: 1, cut_accent: 1, hero_width: 150, mix_break: 0, spd_groove: 2, spd_build: 2, spd_drop: 2 },
    voice:    { sensitivity: .65, density: .6, depth: .85, floor: 0, evenness: .2, freq_lo: 300, freq_hi: 3000, shape: 'sound' },
};
const sameAuto = (a, b) => !!a && !!b && ['sensitivity', 'density', 'depth', 'floor', 'evenness'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < .005)
    && Object.keys(AP_DEF).every(k => { const x = apGet(a, k), y = apGet(b, k); return typeof AP_DEF[k] === 'number' ? Math.abs(x - y) < .005 : x === y; })
    && (a.beat_ai == null || b.beat_ai == null || !!a.beat_ai === !!b.beat_ai) && (a.eyes === false) === (b.eyes === false) && [...(a.plain || [])].sort().join() === [...(b.plain || [])].sort().join()
    && !!a.cuts_done === !!b.cuts_done && String(a.beat_mine || '') === String(b.beat_mine || '') && (a.hero_shift || 0) === (b.hero_shift || 0) && (!(a.bar || b.bar) || (a.hero_width || 0) === (b.hero_width || 0)) && (a.hero_shape || 0) === (b.hero_shape || 0) && osSame(osOf(a), osOf(b)) && hdEdits(a) === hdEdits(b) && hgWord(a) === hgWord(b) && hgOwn(a) === hgOwn(b)   // (1.116.0: Hero's line moved · 1.123.0: your + and −)
    && Math.abs((a.freq_lo ?? 30) - (b.freq_lo ?? 30)) < 1 && Math.abs((a.freq_hi ?? 250) - (b.freq_hi ?? 250)) < 1 && (a.shape || 'sound') === (b.shape || 'sound');
/** The steamyhelper look as a style keeps it: which helpers are on and shown, and everything from its panel
 *  (the place on the video stays per video). */
function helperLook() { const l = lookOf(); if (!l) return null; const { place, ...h } = helper(); return { ...h, shown: tmOn }; }   // (1.169.0: null = this script has none)
/** a look in three pieces, everything it doesn't say as it comes: how much · its colours · the effects and their settings */
const LOOK_COL = ['low', 'high', 'follow', 'edgeCol', 'fxCol', 'cols'];
function lookBits(h) {
    const n = hlpFlat({ ...HELPER_DEFAULT, ...h }), out = { much: n.much ?? 1, col: {}, fx: {} };
    if (!Array.isArray(h?.styles)) n.styles = h?.fx ? [] : [h?.style || 'ring']; n.styles = [...n.styles].sort();
    for (const k of Object.keys(n)) { if (k === 'style' || k === 'much' || n[k] == null || typeof n[k] === 'object' && !Object.keys(n[k]).length) continue; out[LOOK_COL.includes(k) ? 'col' : 'fx'][k] = n[k]; }
    return { much: out.much, col: JSON.stringify(out.col), fx: JSON.stringify(out.fx) };
}
/** Is the look on the video the one a style kept? Whether it's shown right now doesn't count: M hides it for a moment. */
function sameLook(now, kept) { if (!kept || typeof kept !== 'object') return true; const a = lookBits(now), b = lookBits(kept); return a.much === b.much && a.col === b.col && a.fx === b.fx; }
/** A style with a steamyhelper look: use that look (styles saved before 0.15.1 have none – the look stays). */
function applyStyleHelper(s, id) {
    if (!s?.helper || typeof s.helper !== 'object') return;
    const { shown, ...look } = s.helper;
    if (!Array.isArray(look.styles)) look.styles = [HELPER_STYLES.includes(look.style) ? look.style : 'ring'];
    helperPut({ ...HELPER_DEFAULT, ...look, ...(id ? { look: id } : {}) }, shown !== false);   // (1.169.0: the script it's put on gets it, no other one)
    renderHelperPanel();
}
/** (1.169.0) a script made without being opened (the queue, the other toy's of a pair): your ★ style's look, if it has one */
async function lookOfStyle(q, path, toy, way = '') {
    const s = defaultStyleFor(toy, way); if (!path || !s?.helper) return;
    const look = { ...HELPER_DEFAULT, ...s.helper, shown: s.helper.shown !== false };
    await invoke('script_look_set', { key: q.key, videoPath: q.path || q.video_path, path, look, draft: false, quiet: true }).catch(() => {});
}
/** 1.150.1 (the user: "the saved style does not work well, it doenst save most of the things i set") a style keeps more than the song's
 *  settings: What Beat adds (the switches you turned off), whether Beat watches, and how your toy plays it (Your toy's feel; not the
 *  toy's limits or timing, those stay the toy's). Styles saved before have none: they change only what they kept. */
const STYLE_FEEL = ['strength', 'curve', 'smoothing', 'quiet_below', 'contrast', 'peaks', 'lows', 'bump_width', 'base_level', 'pulse', 'skip_holds', 'hold_secs', 'full_hits', 'hit_style', 'fill_range', 'follow', 'speed_fit', 'min_move'];
function styleExtra(c = cur) {
    const s = c?.settings || {}, a = c?.auto || {};
    return { plain: [...(a.plain || [])].sort(), eyes: a.eyes !== false, feel: Object.fromEntries(STYLE_FEEL.filter(k => k in s).map(k => [k, s[k]])) };
}
/** put the style's extras on a script (a Hero keeps its own extras, only the feel goes on) */
function applyStyleExtra(st, c = cur) {
    const e = st?.extra; if (!e || !styleP(c)) return;
    if (c.auto && !c.auto.bar) { if (Array.isArray(e.plain)) c.auto.plain = [...e.plain]; if (typeof e.eyes === 'boolean') c.auto.eyes = e.eyes; }
    const f = Object.fromEntries(Object.entries(e.feel || {}).filter(([k, v]) => STYLE_FEEL.includes(k) && (!(k in (c.settings || {})) || typeof v === typeof c.settings[k])));
    if (c.settings && Object.keys(f).length) { Object.assign(c.settings, f); if (c === cur) { pushParams(); if (typeof renderFine === 'function') renderFine(); } }
}

// ------------------------------------------------------------------ 1.161.0 – which style a script is in, and what changed since
// (the user: "We need to rework the whole saved style section"; the pick: A "the name is the menu" + C's list of changes,
// `mockup/saved styles (2026-12-22)`; the window's side is stylemenu.js)
// Before, a script never said: the section guessed by comparing values, no built-in one was ever found (`hero_width`), a click on Gentle read as
// "You changed My PMVs", and a script opened another day had forgotten its style. Now it's kept with the script: `auto.style` =
// 'own:<id>' or 'built:<key>'. A built-in one also keeps what it had set (`style_at`): a new Beat picks a recipe by itself on top of
// Balanced, and that's no change of yours.
const BUILT_STYLES = [['gentle', 'Gentle', 'soft, every other beat'], ['balanced', 'Balanced', 'the default'], ['intense', 'Intense', 'every beat, hard'], ['steamy', 'steamy', 'all of it, edges and glitch'], ['bass', 'Bass hits', 'kick & boom only'], ['voice', 'Voice', 'moans, talking']];
/** (1.163.1) a built-in style that brings more than its values: everything What Beat adds, it watches the video, and a steamyhelper look */
// (1.190.0) Hero's own: how a new Hero script always started
const BUILT_HERO = ['hero', 'Plain Hero', 'as Hero makes it'];
const BUILT_FIX = ['fix', 'Plain Fix', 'as Fix suggests'];
const HERO_SHAPE_NAMES = ['Block', 'Spike', 'Peak', 'Step', 'Fade', 'Swell', 'Bell', 'Kick', 'Double', 'Throb'];
/** (1.191.0, the user: "keep those switches off by default when the person first time uses the app") every hit full until you switch something on */
const heroStart = () => ({ w: 40, s: HERO_SHAPE, plain: [...HERO_PLAIN, 'song'], edge: false, lo: AUTO_DEFAULTS.floor, hi: AUTO_DEFAULTS.depth, g: '' });
/** Hero's feel out of a script, and into one */
const heroFeel = a => ({ w: Math.round(a.hero_width || 40), s: a.hero_shape || 0, own: osOf(a) || undefined, plain: [...(a.plain || [])].sort(), edge: !!a.edge, lo: a.floor ?? AUTO_DEFAULTS.floor, hi: a.depth ?? AUTO_DEFAULTS.depth, g: hgWord(a) });   // (1.192.0: g = harder every section, '' = off)
function heroOnto(a, h) { for (const [k, to] of [['w', 'hero_width'], ['s', 'hero_shape'], ['edge', 'edge'], ['lo', 'floor'], ['hi', 'depth']]) if (h?.[k] != null) a[to] = h[k]; if (h?.s != null) { if (h.s === 10 && h.own) a.shape_own = osCopy(h.own); else delete a.shape_own; } if (typeof h?.g === 'string') hgPut(a, h.g); if (Array.isArray(h?.plain)) a.plain = [...h.plain]; return a; }
const builtList = way => way === 'fix' ? [BUILT_FIX] : way ? [BUILT_HERO] : BUILT_STYLES;
const BUILT_MORE = { steamy: { extra: { plain: [], eyes: true }, helper: { style: 'edge', styles: ['edge', 'glitch'], edges: .4, edgeFlash: false, flashMode: 'off', glitch: .9, fx: { hearts: 1 }, fxo: { flash: { from: .9 }, glitch: { from: .9 }, lines: { from: .4 }, punch: { from: .65 }, shake: { from: .9 } }, shown: true } } };
/** a built-in style in the shape of one of yours (the ★ can sit on it too: kept as 'built:<key>', no name of yours can have a colon) */
function builtStyle(key) {
    if (key === 'hero') return { built: 'hero', way: 'hero', name: BUILT_HERO[1], hero: heroStart() };
    if (key === 'fix') return { built: 'fix', way: 'fix', name: BUILT_FIX[1], fix: {} };
    const b = BUILT_STYLES.find(x => x[0] === key); if (!b) return null;
    const m = BUILT_MORE[key] || {}, set = { ...AP_DEF, ...AI_STYLE, ...AUTO_STYLES[key] };
    return { built: key, name: b[1], made_for: 'vibrate', settings: set, ...(m.extra ? { extra: m.extra } : {}), ...(m.helper ? { helper: { ...HELPER_DEFAULT, ...m.helper } } : {}) };
}
/** a style's own id: it stays when it's renamed (a style from before gets one the first time it's needed) */
function styleId(s) { if (!s.id) { s.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); save(); } return s.id; }
const styleById = id => typeof id === 'string' && id.startsWith('own:') ? myStyles().find(s => s.id && 'own:' + s.id === id) || null : null;
const vibStyles = (way = '') => myStyles().filter(s => wayOf(s) === way && (way || s.no_feel || styleVer(s, 'vibrate')));   // (one for the old stroker scripts only isn't shown)
/** the feel is the video's own only while new videos start fresh; otherwise it's the toy's, for all of them */
function styleSnap(c) { const e = styleExtra(c); if (!resetFeel()) delete e.feel; if (c.auto.bar) return { extra: e.feel ? { feel: e.feel } : {} }; const set = styleOf(c.auto); delete set.beat_ai; for (const k of Object.keys(AP_DEF)) set[k] = apGet(c.auto, k); return { set, extra: e }; }
/** this script is in that style now, just as it is */
function styleMark(c, id) { const a = styleP(c); a.style = id; if (a.fix) return; if (id.startsWith('built:')) c.auto.style_at = styleSnap(c); else delete c.auto.style_at; }
/** a new Beat has its settings (the recipe it picked is in): that's where its built-in style starts from */
function styleSettle(c) { const a = c?.auto; if (a && !a.bar && a.style?.startsWith('built:') && !a.style_at) styleMark(c, a.style); }
/** what a new script is in: your ★ one, or Balanced (its values are kept once the recipe is picked, `styleSettle`) */
function styleFresh(a, kind, way = '') { const d = defaultStyleFor(kind, way); a.style = d ? d.built ? 'built:' + d.built : 'own:' + styleId(d) : way ? 'built:hero' : 'built:balanced'; delete a.style_at; return a; }
/** (1.190.0) the bar is read: a new Hero gets the feel of the style it starts in */
function heroBegin(c) { const d = defaultStyleFor('', 'hero'); heroOnto(c.auto, { ...heroStart(), ...(d && hasPart(d, 'feel') ? d.hero : {}) }); styleMark(c, d && !d.built ? 'own:' + styleId(d) : 'built:hero'); }
const builtInfo = key => { const b = key === 'hero' ? BUILT_HERO : key === 'fix' ? BUILT_FIX : BUILT_STYLES.find(x => x[0] === key); return b && { id: 'built:' + b[0], key: b[0], name: b[1], say: b[2], s: null }; };
const ownInfo = s => ({ id: 'own:' + styleId(s), name: s.name, say: '', s });
/** The style this script is in: { id, name, say, s (yours, or null) }, or null = none. A script from before 1.161.0 has none
 *  written down: the one its values match, else none (it used to say you had changed your ★ one). */
function styleNow(c = cur) {
    const p = styleP(c); if (!p) return null;
    const way = styleWay(c), own = styleById(p.style); if (own && wayOf(own) === way) return ownInfo(own);
    if (way === 'fix') { const f = fixFeel(), m = p.style || !fixDiffs(f, {}).length ? null : vibStyles(way).find(s => hasPart(s, 'feel') && !fixDiffs(f, s.fix).length); return m ? ownInfo(m) : builtInfo('fix'); }   // (Plain Fix is what all of them start from)
    if (p.style?.startsWith('built:') && (p.style === 'built:hero') === !!way) { const b = builtInfo(p.style.slice(6)); if (b) return b; }
    if (way) { if (!p.bar) return null; const f = heroFeel(p), m = vibStyles(way).find(s => hasPart(s, 'feel') && !heroDiffs(f, s.hero).length); return m ? ownInfo(m) : heroDiffs(f, heroStart()).length ? null : builtInfo('hero'); }
    const v = styleView(p), m = myStyles().find(s => sameAuto(v, styleVer(s, 'vibrate'))); if (m) return ownInfo(m);
    const b = Object.keys(AUTO_STYLES).find(k => sameAuto(v, AUTO_STYLES[k])); if (b) return builtInfo(b);
    // (an untouched Beat from before: Balanced and the recipe it picked itself)
    return Object.values(AP_RECIPES).some(r => sameAuto(v, { ...AUTO_DEFAULTS, ...AP_DEF, ...r.set, cut_accent: .6 })) ? builtInfo('balanced') : null;
}
/** what the style stands for: { set (Beat's settings) or hero, extra, helper }; a part it doesn't have is null */
function styleBase(n = styleNow()) {
    if (!n) return null;
    if (n.s) return { set: styleVer(n.s, 'vibrate'), hero: hasPart(n.s, 'feel') && n.s.hero || null, fix: hasPart(n.s, 'feel') && n.s.fix || null, extra: hasPart(n.s, 'feel') ? n.s.extra || null : null, helper: n.s.helper || null };
    if (n.key === 'fix') return { fix: {}, extra: null, helper: null };
    const at = cur?.auto?.style === n.id && cur.auto.style_at, more = builtStyle(n.key) || {}, b = { extra: at?.extra || null, helper: more.helper || null };
    // (a script from before: what fits is what it had)
    return n.key === 'hero' ? { ...b, hero: heroStart() } : { ...b, set: at?.set || (cur?.auto ? styleOf(cur.auto) : AUTO_STYLES[n.key]) };
}
/** the parts the style on this script has */
const styleHas = n => { const b = styleBase(n); return { feel: !!(b?.set || b?.hero || b?.fix), see: !!b?.helper }; };
// what a change is called: [settings, name, how it reads]
const stPc = v => Math.round((+v || 0) * 100) + ' %', stPct2 = (a, b) => `${Math.round((+a || 0) * 100)} – ${Math.round((+b || 0) * 100)}`;
const STYLE_ROWS = [
    [['floor', 'depth'], 'Range', p => stPct2(p.floor, p.depth)], [['evenness'], 'Dynamics', p => 100 - Math.round((p.evenness || 0) * 100) + ' %'],
    [['shape'], 'Pattern', p => ({ rhythm: 'On the beat', sound: 'Follow the sound', beats: 'One per beat' })[p.shape] || '–'],
    [['density'], 'Detail', p => stPc(p.density)], [['sensitivity'], 'Quiet sounds', p => stPc(p.sensitivity)], [['freq_lo', 'freq_hi'], 'It listens to', p => `${Math.round(p.freq_lo)} – ${Math.round(p.freq_hi)} Hz`],
    ...[['groove', 'Groove'], ['build', 'Build-up'], ['drop', 'Drop']].flatMap(([k, t]) => [[['mix_' + k], t], [['spd_' + k], t + ' speed', p => ({ .5: '½×', 1: '1×', 2: '2×' })[apGet(p, 'spd_' + k)] || apGet(p, 'spd_' + k) + '×']]),
    [['mix_break'], 'Break'], [['build_ramp'], 'Build-ups wind up'], [['drop_impact'], 'The drop comes in', p => stWord(apGet(p, 'drop_impact'))], [['breaks'], 'Breaks', p => stWord(apGet(p, 'breaks'))],
    [['progression'], 'Stronger over the video'], [['rest_min'], 'A calm moment', p => +apGet(p, 'rest_min') ? `every ${apGet(p, 'rest_min')} min` : 'never'], [['accent'], 'Accents'], [['push_ms'], 'Timing feel'],
    [['fills'], 'Fills', p => +apGet(p, 'fills') ? `every ${apGet(p, 'fills')} bars` : 'off'], [['variety'], 'Variety'], [['cut_accent'], 'Feel the cuts'], [['beat_shape', 'shape_own'], 'Hit shape', p => apGet(p, 'beat_shape') === 'own' ? p.shape_own?.name || 'Your own' : apFmt('beat_shape', apGet(p, 'beat_shape'))], [['hero_width'], 'How thick each hit is'],
    [['hit_soft'], 'Hit edges'], [['tail'], 'How long hits ring'], [['stroke_tilt'], 'Stroke tilt'], [['short_fast'], 'Fast songs', p => +apGet(p, 'short_fast') ? 'every beat' : 'every other beat'],
    [['layers'], 'Layers', p => apGet(p, 'layers') ? 'on' : 'off'], [['layer_kick'], 'Kick'], [['layer_snare'], 'Snare'], [['layer_voice'], 'Voices'],
];
const stWord = v => { const t = String(v ?? ''); return t.charAt(0).toUpperCase() + t.slice(1); };
const PLAIN_NAMES = { ladder: 'The more you see, the harder', spikes: 'A spike when it shows', every: 'Every beat between the drops', between: 'Faster where the music is', wild: 'Big and small hits', cuts: 'Cuts on the beat', pace: 'The speed of the action' };
const FEEL_NAMES = { strength: 'Toy strength', curve: 'Curve', smoothing: 'Smoothing', quiet_below: 'Cut off', contrast: 'Contrast', peaks: 'Peaks', lows: 'Lows', bump_width: 'Bump width', base_level: 'Always a little', pulse: 'Pulse when strong', skip_holds: 'Skip long holds', hold_secs: 'A hold is long after', full_hits: 'Quick hits reach full strength', hit_style: 'After a hit', fill_range: 'Use the full range', follow: 'Vibration follows', speed_fit: 'Fastest moves = full strength', min_move: 'Ignore small moves' };
const stSame = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < .005 : a?.points || b?.points ? osSame(a, b) : (a ?? null) === (b ?? null);
const stFeelSay = (k, v) => typeof v === 'boolean' ? (v ? 'on' : 'off') : typeof v !== 'number' ? stWord(v ?? '–') : k === 'quiet_below' ? cutSay(v) : k === 'hold_secs' ? v + ' s' : k === 'min_move' ? Math.round(v) + ' %' : stPc(v);
/** the script's own settings that differ between p and what a style has (`set`); back() puts one back into p */
function styleRowDiffs(p, set) {
    const out = [], one = (keys, x) => keys.map(k => k in AP_DEF ? apGet(x, k) : x[k] ?? AUTO_DEFAULTS[k]);
    for (const [keys, name, say] of STYLE_ROWS) {
        const was = one(keys, set), now = one(keys, p); if (keys.every((k, i) => k.startsWith('freq_') ? Math.abs(was[i] - now[i]) < 1 : stSame(was[i], now[i]))) continue;
        const f = say || (x => apFmt(keys[0], apGet(x, keys[0])));
        out.push({ key: keys[0], name, was: f({ ...set, ...Object.fromEntries(keys.map((k, i) => [k, was[i]])) }), now: f(p), back: () => keys.forEach((k, i) => { p[k] = was[i]; }) });
    }
    return out;
}
/** Hero's: what differs between how it is now (f) and what a style has (h) */
const HERO_ROWS = [['w', 'How thick each hit is', f => Math.round(f.w) + ' ms'], ['s', 'Hit shape', f => f.s === 10 ? f.own?.name || 'Your own' : HERO_SHAPE_NAMES[f.s] || 'Block'], ['hi', 'Range', f => stPct2(f.lo, f.hi)], ['edge', 'Edge mode', f => f.edge ? 'on' : 'off'], ['g', 'Stronger hits', f => hgSay(f.g)]];
const HERO_MORE = { song: 'Stronger in the drops', finale: 'Save it for the end' };
function heroDiffs(f, h) {
    const out = []; if (!h) return out; h = { g: '', ...h }; const put = o => out.push({ part: 'feel', ...o });
    for (const [k, name, say] of HERO_ROWS) { const ks = k === 'hi' ? ['lo', 'hi'] : k === 's' && (h.s === 10 && f.s === 10) ? ['s', 'own'] : [k]; if (ks.every(x => h[x] == null || stSame(h[x], f[x]))) continue; const was = { ...f, ...h };
        put({ key: 'hero-' + k, name, was: say(was), now: say(f), back: () => heroOnto(cur.auto, { ...Object.fromEntries(ks.map(x => [x, was[x]])), own: h.own }) }); }
    if (Array.isArray(h.plain)) for (const [w, name] of Object.entries(HERO_MORE)) { const a = h.plain.includes(w), z = f.plain.includes(w); if (a !== z) put({ key: 'hero-' + w, name, was: a ? 'off' : 'on', now: z ? 'off' : 'on', back: () => { const p = cur.auto; p.plain = a ? [...(p.plain || []), w] : (p.plain || []).filter(q => q !== w); } }); }
    return out;
}
/** the helper's: what differs from the look a style keeps, in up to three lines */
function lookDiffs(kept) {
    if (!kept || !lookOf()) return []; const H = helper(), a = lookBits(kept), z = lookBits(H), full = { ...HELPER_DEFAULT, ...kept }, out = [], pc = v => Math.round(v * 100) + ' %';
    const put = (key, name, was, now, h) => out.push({ part: 'see', key, name, was, now, back: () => helperPut({ ...helper(), ...h() }) }), keys = (yes, src) => { const o = {}; for (const k of new Set([...Object.keys(src), ...Object.keys(helper())])) if (k !== 'shown' && k !== 'place' && k !== 'much' && LOOK_COL.includes(k) === yes) o[k] = src[k]; return o; };
    if (kept.shown === false && tmOn) out.push({ part: 'see', key: 'see-on', name: 'Helper', was: 'off', now: 'on', back: () => toggleMarker(false) });
    if (a.fx !== z.fx) put('see-look', 'Look', hlpName(full), hlpName(H, true), () => { const o = keys(false, full); if (!Array.isArray(o.styles)) o.styles = [HELPER_STYLES.includes(o.style) ? o.style : 'ring'];
        if (!styleFull() && /^s-/.test(helper().look || '')) o.look = helper().look; return o; });   // (on a script that isn't ours the look says which style it wears)
    if (a.much !== z.much) put('see-much', 'How much', pc(a.much), pc(z.much), () => ({ much: a.much }));
    if (a.col !== z.col) put('see-col', 'Colours', hlpColName(full), hlpColName(H) === hlpColName(full) ? 'changed' : hlpColName(H), () => keys(true, full));
    return out;
}
/** every setting that differs from the style the script is in: [{ part, key, name, was, now, back() }]. A part the style doesn't have never counts */
function styleDiffs(n = styleNow()) {
    const p = styleP(), b = p && styleBase(n); if (!b) return [];
    const out = p.fix ? b.fix ? fixDiffs(fixFeel(), b.fix) : [] : b.set ? styleRowDiffs(p, b.set) : b.hero && p.bar ? heroDiffs(heroFeel(p), b.hero).filter(d => p.hero_more || !/edge|song|finale/.test(d.key)) : []; out.forEach(d => { d.part = 'feel'; });
    const e = b.extra; if (e) {
        const x = styleExtra();
        if (!p.bar) {
            if (Array.isArray(e.plain)) for (const w of new Set([...e.plain, ...x.plain])) { const a = e.plain.includes(w), z = x.plain.includes(w);
                if (a !== z && PLAIN_NAMES[w]) out.push({ part: 'feel', key: 'plain-' + w, name: PLAIN_NAMES[w], was: a ? 'off' : 'on', now: z ? 'off' : 'on', back: () => { p.plain = a ? [...(p.plain || []), w] : (p.plain || []).filter(q => q !== w); } }); }
            if (typeof e.eyes === 'boolean' && e.eyes !== x.eyes) out.push({ part: 'feel', key: 'eyes', name: 'Watch the video', was: e.eyes ? 'on' : 'off', now: x.eyes ? 'on' : 'off', back: () => { p.eyes = e.eyes; } });
        }
        for (const [k, v] of Object.entries(e.feel || {})) if (STYLE_FEEL.includes(k) && !stSame(v, x.feel[k])) out.push({ part: 'feel', key: 'feel-' + k, name: `Your toy: ${FEEL_NAMES[k] || k}`, was: stFeelSay(k, v), now: stFeelSay(k, x.feel[k]), back: () => applyStyleExtra({ extra: { feel: { [k]: v } } }) });
    }
    out.push(...lookDiffs(b.helper));
    return out;
}
const styleChanged = () => styleDiffs().length > 0;

// ------------------------------------------------------------------ what you can do with them
/** can a style go on what's open? (never the other maker's, an old or a hand-edited script) */
const styleCan = () => styleWay() === 'fix' || !!cur?.auto && !otherMaker() && !oldScript(cur) && !handEdited(cur);
/** the mark is new, or a name: written into the script's file without touching its line */
function styleKeep() { if (styleWay() === 'fix') fxRender(); else if (styleCan() && !cur.auto.handmade) autoTune(); else renderAuto(); }
/** gen, on a script a style can go on as a whole. Everywhere else (vibe, edit, a funscript, a Fix) a style brings its helper */
const styleFull = () => !inVibe && !!$('#v-fun')?.classList.contains('on') && styleCan();
/** a script's settings with that style on, and all it knows of the video kept (1.162.0: edit's Fill a part takes it from here too) */
function styleOnto(a, id, kind = 'vibrate') {
    const s = styleById(id) || (id === 'built:hero' ? builtStyle('hero') : null), e = s?.extra;
    if (s && wayOf(s)) { const h = { ...a }; delete h.style; delete h.style_at; return heroOnto(h, { g: '', ...s.hero }); }
    if (!s) return { ...analysisOf(a), ...AP_DEF, ...AUTO_STYLES[id.slice(6)], gen_balance: a.gen_balance, beat_ai: a.beat_ai, beat_lock: a.beat_lock, claps: a.claps, toy: a.toy || '', edge: !!a.edge, hero_shift: a.hero_shift };
    return { ...analysisOf(a), ...AP_DEF, ...AI_STYLE, ...styleFeel(s, kind), ...clBeatStays(a), toy: a.toy, bands: a.bands, edge: !!a.edge, hero_shift: a.hero_shift, ...(!a.bar && Array.isArray(e?.plain) ? { plain: [...e.plain] } : {}), ...(!a.bar && typeof e?.eyes === 'boolean' ? { eyes: e.eyes } : {}) };
}
/** a message with Undo in it */
function undoToast(text, ms, back) {
    toast(text, ms); const b = document.createElement('button'); b.className = 's-btn t-undo'; b.textContent = 'Undo';
    b.onclick = () => { $('#toast').classList.add('hidden'); back(); }; $('#toast').append(' ', b);
}
/** the script as it is now; the answer puts it back (while the same one is open) */
function styleHold() {
    const c = cur, auto = c?.auto && JSON.stringify(c.auto), set = JSON.stringify(c?.settings || {}), look = c && lookOf(c), fix = styleWay() === 'fix' && JSON.stringify([fixFeel(), fx.style]);
    return () => { if (cur !== c) return; if (fix) { if (styleWay() !== 'fix') return; const [f, id] = JSON.parse(fix); fixOnto(f); fx.style = id; Object.assign(c.settings, JSON.parse(set)); pushParams(); if (typeof renderFine === 'function') renderFine(); fxTuned(); } if (auto) { c.auto = JSON.parse(auto); Object.assign(c.settings, JSON.parse(set)); pushParams(); if (typeof renderFine === 'function') renderFine(); autoTune(); } lookSet(look, { fresh: true }); renderHelperPanel(); ssDraw(); };
}
/** 1.216.0 (the user: "When i select another style the helper isnt changing, it is still stuck an my own style even when i have picked "balanced""): a helper that
 *  came with a style goes with it when the next one has none. One you put on yourself, on a script whose style has none, stays */
function styleLook(n) {
    if (!lookOf()) return false; const H = helper();
    return !!styleBase(n)?.helper || /^s-/.test(hlpLookId(H.look) || '') || [...myStyles().map(s => s.helper), ...BUILT_STYLES.map(b => builtStyle(b[0]).helper)].some(h => h && sameLook(H, h));
}
/** a click on a style: all of it (its helper alone where that's all it can do). `only` = just that part, the script stays in its own style */
function stylePick(id, only = '') {
    const c = cur, s = styleById(id) || builtStyle(id.replace(/^built:/, '')); if (!c || !s) return;
    const full = styleFull() && wayOf(s) === styleWay(c), n = styleNow(), take = p => hasPart(s, p) && (!only || only === p); if (full && !only && n?.id === id && styleP(c).style === id) { styleBack(); return; }
    const off = !only && !hasPart(s, 'see') && styleLook(n);
    if (only ? !hasPart(s, only) || only === 'feel' && !full : !full && !hasPart(s, 'see') && !off) { toast(full ? `“${s.name}” has no ${partWord(only)}` : c.auto && inVibe ? `The feel of “${s.name}” goes on in gen` : `“${s.name}” has no helper to put on here`, 5000); return; }
    const back = styleHold(), had = full && !only && n ? styleDiffs(n) : [], a = c.auto, fix = styleWay(c) === 'fix';
    if (full && (take('feel') || !only)) {
        if (take('feel')) { if (fix) fixOnto(s.fix); else c.auto = styleOnto(a, id); applyStyleExtra(s, c); }
        if (only && fix) { if (!fx.style && n) fx.style = n.id; } else if (only) { if (a.style) c.auto.style = a.style; if (a.style_at) c.auto.style_at = a.style_at; } else styleMark(c, id);
        styleTune();
    }
    if (take('see')) { applyStyleHelper(s, full && !only ? undefined : 's-' + (s.built ? 'b-' + s.built : styleId(s))); hlpBased(); }
    if (off) { lookSet(null, { fresh: true }); renderHelperPanel(); }
    if (hlpOpen()) hlpBuild();
    if (only) toast(`Only the ${partWord(only)} of “${s.name}”, on this video${n && full ? `. “${n.name}” stays as saved` : ''}`, 4500);
    else if (!full) toast(off ? `${s.name} has no helper, so it’s off on this video` : `${s.name}: its helper, on this video`, 4500);
    else if (had.length && (n.s || had.length > 2)) undoToast(`Your changes to “${n.name}” weren’t saved`, 7000, back);
}
/** Back: every change since the style was put on is gone (or only one part's) */
function styleBack(part = '') {
    const id = styleNow()?.id, d = styleDiffs().filter(x => !part || x.part === part), feel = d.some(x => x.part === 'feel') || !part; if (feel && !styleCan()) return;
    d.forEach(x => x.back()); if (feel) { if (id && styleP().style !== id) styleMark(cur, id); styleTune(); } if (hlpOpen()) hlpBuild();
}
function styleBackOne(key) {
    const d = styleDiffs().find(x => x.key === key); if (!d || d.part === 'feel' && !styleCan()) return; const n = styleNow(); d.back();
    if (d.part === 'feel') { if (n?.s && styleP().style !== n.id) styleMark(cur, n.id); styleTune(); } else if (hlpOpen()) hlpBuild();
}
/** these parts of what's on now, put into a style */
function styleFill(s, parts) {
    let n = { ...s, steamytoy_style: 1 };
    if (parts.includes('feel') && styleP()) {
        if (wayOf(s) === 'fix') { delete n.no_feel; n.fix = fixFeel(); n.extra = { feel: styleExtra().feel }; }
        else if (wayOf(s)) { delete n.no_feel; n.hero = heroFeel(cur.auto); n.extra = { feel: styleExtra().feel }; }
        else { n = withVersion(n, 'vibrate', styleOf(cur.auto)); n.extra = styleExtra(); }
    }
    if (parts.includes('see')) { const l = helperLook() || { ...HELPER_DEFAULT, styles: [], edgeFlash: false, flashMode: 'off', shown: false }; if (/^s-/.test(l.look || '')) delete l.look; l.shown = !!lookOf() && (tmOn || !!s.helper && s.helper.shown !== false); n.helper = l; }
    return n;
}
/** the script is in this style now, just as it is (elsewhere than in gen only its helper is named after it) */
function styleWear(s) {
    if (styleFull() && wayOf(s) === styleWay()) { const id = 'own:' + styleId(s), was = styleP().style; styleMark(cur, id); if (was !== id) styleKeep(); else styleShow(); }
    else if (hasPart(s, 'see') && lookOf()) helperPut({ ...helper(), look: 's-' + styleId(s) });
    hlpBased(); hlpT.saved = performance.now(); if (hlpOpen()) hlpBuild();
}
/** Save what's here into one of your styles (same name, same place in the list, the same ★): the parts it has, or `parts` */
function styleSaveInto(s, said = '', parts = STYLE_PARTS.map(p => p[0]).filter(p => hasPart(s, p))) {
    const i = myStyles().indexOf(s); if (i < 0 || !cur || parts.includes('feel') && !styleCan()) return;
    const ch = styleDiffs().map(d => d.part), n = styleFill(s, parts); myStyles()[i] = n; save(); styleWear(n);
    const which = said ? parts : parts.filter(p => ch.includes(p));
    toast(`“${s.name}” is ${said || 'saved'}${which.length ? `: ${partsSay(which)}` : ''}${S.auto_style_default?.[starKey(wayOf(s))] === s.name ? `. New ${wayName(wayOf(s))} videos start with it` : ''}`, 4000);
}
/** (1.190.0) one more part goes into it, or one comes out */
function stylePartIn(s, p) {
    const i = myStyles().indexOf(s); if (i < 0 || p === 'feel' && !styleFull()) return; const n = myStyles()[i] = styleFill(s, [p]); save(); hlpBased();
    toast(`The ${partWord(p)} is in “${s.name}” now`, 4000); if (p === 'feel') styleTune(); else ssDraw(); if (hlpOpen()) hlpBuild(); return n;
}
function stylePartOut(s, p) {
    const i = myStyles().indexOf(s); if (i < 0 || !STYLE_PARTS.some(([q]) => q !== p && hasPart(s, q))) return; const n = { ...s };
    if (p === 'feel') { n.no_feel = true; delete n.versions; delete n.extra; delete n.hero; delete n.fix; n.settings = {}; } else delete n.helper;
    myStyles()[i] = n; save(); ssDraw(); if (hlpOpen()) hlpBuild();
    undoToast(`“${s.name}” leaves your ${partWord(p)} alone now`, 7000, () => { const k = myStyles().indexOf(n); if (k >= 0) { myStyles()[k] = s; save(); ssDraw(); if (hlpOpen()) hlpBuild(); } });
}
const styleClean = raw => String(raw || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60);
const styleNamed = (name, but = null, way = but ? wayOf(but) : styleWay()) => myStyles().find(s => s !== but && wayOf(s) === way && s.name.toLowerCase() === name.toLowerCase()) || null;   // (Beat and Hero may both have a "Late night")
function uniqueStyleName(name, but = null, way = undefined) { let n = name, k = 2; while (styleNamed(n, but, way)) n = `${name} (${k++})`; return n; }
/** Save as new, with the parts that are ticked. The name of one you have saves over that one (the button says so) */
function styleSaveNew(raw, ticks = null) {
    const name = styleClean(raw); if (!name || !cur) return;
    const can = styleCan(), parts = STYLE_PARTS.map(p => p[0]).filter(p => ticks ? ticks[p] : p !== 'see' || !!helperLook()).filter(p => p !== 'feel' || can), way = styleWay(); if (!parts.length) { toast('Tick at least one part: feel or helper', 4000); return; }
    const blank = { steamytoy_style: 1, name, ...(way ? { way } : {}), made_for: 'vibrate', settings: {}, no_feel: true }, hit = styleNamed(name);
    if (hit) { const i = myStyles().indexOf(hit), keep = { ...blank, name: hit.name, id: styleId(hit) }; myStyles()[i] = keep; styleSaveInto(keep, 'saved over', parts); return; }
    const st = styleFill(blank, parts); styleId(st); myStyles().push(st); save(); styleWear(st);
    toast(`Saved as “${name}”: ${partsSay(parts)}. A file of its own, for any ${wayName(way)} video`, 4500);
}
const starKeys = s => wayOf(s) ? [wayOf(s)] : ['vibrate', 'stroke'];
function styleRename(s, raw) {
    const name = styleClean(raw); if (!name || name === s.name) return;
    const n = uniqueStyleName(name, s), d = S.auto_style_default || {};
    for (const k of starKeys(s)) if (d[k] === s.name) d[k] = n;
    s.name = n; save(); toast(`Renamed to “${n}”`);
}
/** ★ = new videos of its kind start with it. It only marks: what the style keeps stays as it is (before 1.161.0 it saved your changes into it) */
function styleStar(s) {
    if (!s) return;
    const way = wayOf(s), k = starKey(way), W = `New ${wayName(way)} videos start with`, plain = way ? builtList(way)[0][1] : 'Balanced';
    if (way === 'fix' && fxMine()) { fxMineKeep(false); fxRender(); }   // (one start only: this one, not *Start every funscript like this*)
    const d = S.auto_style_default = S.auto_style_default || {}, id = s.built ? 'built:' + s.built : s.name, on = d[k] === id; if (!way) delete d.stroke;
    if (s.built === 'balanced' || s.built === 'hero' || s.built === 'fix') { delete d[k]; save(); toast(`${W} ${plain}`, 4000); return; }   // (that's how it is without a ★)
    if (on) delete d[k]; else d[k] = id;
    save(); toast(on ? `${W} ${plain} again` : `${W} “${s.name}”`, 4000);
}
/** gone at once, with Undo in the message */
function styleDelete(s) {
    const l = myStyles(), i = l.indexOf(s); if (i < 0) return;
    const d = S.auto_style_default || {}, was = starKeys(s).filter(k => d[k] === s.name);
    styleId(s); l.splice(i, 1); was.forEach(k => delete d[k]); save(); if (hlpOpen()) hlpBuild();
    undoToast(`“${s.name}” is deleted`, 8000, () => {
        if (myStyles().some(x => x.id === s.id)) return;
        s.name = uniqueStyleName(s.name, null, wayOf(s)); myStyles().splice(Math.min(i, myStyles().length), 0, s);
        const e = S.auto_style_default = S.auto_style_default || {}; was.forEach(k => { if (!e[k]) e[k] = s.name; }); save(); ssDraw(); if (hlpOpen()) hlpBuild();
    });
}
/** one place up or down among the ones you see (−1 / 1), or to another one's place */
function styleMove(s, to) {
    const l = myStyles(), seen = vibStyles(wayOf(s)), i = l.indexOf(s), t = typeof to === 'number' ? seen[seen.indexOf(s) + to] : to, j = l.indexOf(t); if (i < 0 || j < 0 || i === j) return;
    l.splice(i, 1); l.splice(j, 0, s); save();
}
async function styleShare(s) {
    try {
        const path = await invoke('style_export', { style: { ...s, steamytoy_style: 1, id: '', made_for: s.made_for || '' } });
        if (path) toast(`Saved. Give this file to someone: ${path.split(/[\\/]/).pop()}`, 6000);
    } catch (e) { fail(e); }
}
/** A style someone shared: from Import…, or a .steamystyle file dropped onto steamytoy. Used at once, exactly like a click on one of yours (bug hunt F76) */
async function importStyle(path = null) {
    try {
        const st = await invoke('style_import', { path });
        if (!st) return;
        const way = wayOf(st); styHearts(st); st.name = uniqueStyleName(st.name, null, way); delete st.id; styleId(st);
        myStyles().push(st); save();
        if (!way && !st.no_feel && !styleVer(st, 'vibrate')) { toast(`“${st.name}” was saved for the old stroker scripts. Those settings don’t exist any more, so it isn’t used.`, 7000); return; }
        if (styleFull() && way === styleWay()) { stylePick('own:' + st.id); toast(`Imported “${st.name}” and used it for this video`); }
        else { renderAuto(); if (hlpOpen()) hlpBuild(); toast(`Imported “${st.name}”. It’s in your ${wayName(way)} styles: Style, in gen’s sidebar`, 5000); }
    } catch (e) { fail(e); }
}

// ------------------------------------------------------------------ 1.190.0 – once: what you had moves into the styles
/** your own helper looks become styles (one a style has already stays that one), and *Use these for every Hero
 *  script* becomes *My Hero*. The window's old memory stays where it was, and the settings from before are kept beside the new ones (store.rs) */
function styMove() {
    if (S.styles_setup >= 2) return; if (!(S.styles_setup >= 1)) styMoveIn();
    myStyles().forEach(styHearts); S.styles_setup = 2; save();
}
/** 1.216.0: a style with treats on has the hearts in its helper now */
function styHearts(s) {
    if (s.treats === true) { const h = s.helper || { ...HELPER_DEFAULT, styles: [], edgeFlash: false, flashMode: 'off', shown: true }; s.helper = { ...h, fx: { ...(h.fx || {}), hearts: 1 } }; }
    delete s.treats;
}
function styMoveIn() {
    const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
    if (S.style_keep_helper === false) for (const s of myStyles()) delete s.helper;   // (they were told to leave the helper alone)
    S.style_keep_helper = true;
    let mine = get('st-helper-looks', []); mine = Array.isArray(mine) ? mine.filter(l => l?.h && l.id !== 'draft') : []; const moved = {};
    if (!mine.length && S.helper && typeof S.helper === 'object' && !S.helper.look && !sameLook(S.helper, HELPER_DEFAULT) && !HFX.LOOKS.some(l => hlpKey(l.mix) === hlpKey(hlpMix(hlpFull(S.helper))))) mine = [{ id: 'mine0', name: 'My helper', h: S.helper }];
    for (const l of [...mine].reverse()) {
        const { look, place, ...h } = l.h, same = myStyles().find(s => s.helper && sameLook(h, s.helper));
        if (same) { moved[l.id] = 's-' + styleId(same); continue; }
        const st = { steamytoy_style: 1, name: uniqueStyleName(styleClean(l.name === 'Yours so far' ? 'My helper' : l.name) || 'My helper', null, ''), made_for: 'vibrate', settings: {}, no_feel: true, helper: { ...h, shown: true } }; moved[l.id] = 's-' + styleId(st); myStyles().push(st);
    }
    if (Object.keys(moved).length) try { localStorage.setItem('st-helper-moved', JSON.stringify(moved)); } catch (_) {}
    const k = get('st-hero-keep', null), d = S.auto_style_default = S.auto_style_default || {}; delete d.stroke;
    if (k && Number.isFinite(k.w) && !d.hero) { const st = { steamytoy_style: 1, name: uniqueStyleName('My Hero', null, 'hero'), way: 'hero', made_for: 'vibrate', settings: {}, hero: { ...heroStart(), w: clamp(k.w, 20, 300), s: k.s || 0 } }; styleId(st); myStyles().push(st); d.hero = st.name; }
}
