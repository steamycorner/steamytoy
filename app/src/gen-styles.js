'use strict';
/* 04 steamygen – styles and recipes: the finer settings, your own styles, defaults, the styles window */
// ------------------------------------------------------------------ steamyscript (built from the audio)
// new steamyscripts follow the music's beat and its drops ("On the beat", rhythm.rs); without a steady beat
// steamytoy falls back to following the sound by itself
// (1.2.0, the user's first-time defaults: Dynamics 100 %, Detail "every kick, fast rolls", Quiet sounds "all count")
const AUTO_DEFAULTS = { sensitivity: 1, density: 1, depth: 1, floor: 0, evenness: 0, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
// a stroker wants clear up-and-down moves: one stroke per beat, full height, steadier heights
// (1.3.4, learned from the user's 71 handmade funscripts – analysis\learning-stage1.md: Detail 0.75 brought the stroker
// version closer to what people script – Classic's music scripts strong/calm 0.38 → 0.46, Pro's clips timing 0.84 → 0.80
// of chance, the clips that were already close unchanged)
const AUTO_DEFAULTS_STROKE = { sensitivity: .5, density: .75, depth: 1, floor: 0, evenness: .55, freq_lo: 20, freq_hi: 200, shape: 'rhythm' };
const autoDefaults = kind => autoDefaultsFor(kind, $('#v-fun')?.dataset.kind === 'gen', cur?.info);   // steamytoy Pro: steamygen
/** (1.3.25) the start settings for any video – steamylib's queue makes Classic or Pro for videos that aren't open */
const autoDefaultsFor = (kind, pro, info) => {
    const toy = kind === 'stroke' || kind === 'vibrate' ? kind : '';
    const mine = defaultStyleFor(toy);          // your own default style for this kind of toy, if you set one
    const mv = styleVer(mine, toy);
    const engine = pro ? 'gen' : '';
    // steamygen: the bodies lock onto the beat, the balance from the video's folder / tags
    const genSet = engine === 'gen' ? { beat_lock: true, beat_ai: true, gen_balance: genBalanceFor(info) } : {};
    if (mv) return { ...mv, toy, engine, ...genSet };
    return { ...(kind === 'stroke' ? AUTO_DEFAULTS_STROKE : AUTO_DEFAULTS), toy, auto_recipe: engine === '' ? 'auto' : '', engine, ...genSet };
};
// ---- your own styles (S.auto_styles) – saved settings under a name, shareable as one .steamystyle file
// ---- the steamyscript's finer settings (0.24.0): song parts, groove, hit shape, layers – defaults play as before
const AP_DEF = { mix_groove: 1, mix_build: 1, mix_drop: 1, mix_break: 1, spd_groove: 1, spd_build: 1, spd_drop: 1, build_ramp: .5, drop_impact: 'hit', breaks: 'auto',
    progression: 0, rest_min: 0, accent: 0, push_ms: 0, fills: 0, variety: 0, cut_accent: 0, hit_soft: 0, tail: .5, stroke_tilt: 0, short_fast: 0, layers: false, layer_kick: 1, layer_snare: .5, layer_voice: 0 };
const AP_RANGE = { mix_groove: [0, 1.5], mix_build: [0, 1.5], mix_drop: [0, 1.5], mix_break: [0, 1.5], build_ramp: [0, 1], progression: [0, 1], accent: [0, 1], push_ms: [-40, 40],
    variety: [0, 1], cut_accent: [0, 1], hit_soft: [0, 1], tail: [0, 1], stroke_tilt: [-1, 1], layer_kick: [0, 1], layer_snare: [0, 1], layer_voice: [0, 1] };
const apGet = (p, k) => p?.[k] ?? AP_DEF[k];
const AP_FMT = {
    build_ramp: v => v < .35 ? 'late' : v < .65 ? 'even' : 'early',
    push_ms: v => Math.abs(v) < 1 ? 'on the beat' : `${v > 0 ? '+' : ''}${Math.round(v)} ms`,
    progression: v => v < .03 ? 'off' : Math.round(v * 100) + ' %', accent: v => v < .03 ? 'off' : Math.round(v * 100) + ' %', variety: v => v < .03 ? 'off' : Math.round(v * 100) + ' %',
    hit_soft: v => v < .1 ? 'sharp' : v < .6 ? 'softer' : 'swelling', tail: v => v < .35 ? 'short' : v < .65 ? 'medium' : 'long',
    stroke_tilt: v => v < -.3 ? 'slow down' : v > .3 ? 'fast down' : 'even',
};
const apFmt = (k, v) => AP_FMT[k] ? AP_FMT[k](v) : Math.round(v * 100) + ' %';
/** How many of a card's settings differ from the default – the card header's summary. */
function apChanged(p, keys) { const n = keys.filter(k => { const a = apGet(p, k), d = AP_DEF[k]; return typeof d === 'number' ? Math.abs(a - d) > .005 : a !== d; }).length; return n ? `${n} changed` : 'as is'; }
const AP_CARDS = { parts: ['mix_groove', 'mix_build', 'mix_drop', 'mix_break', 'spd_groove', 'spd_build', 'spd_drop', 'build_ramp', 'drop_impact', 'breaks', 'progression', 'rest_min'],
    groove: ['accent', 'push_ms', 'fills', 'variety', 'cut_accent'], hitshape: ['hit_soft', 'tail', 'stroke_tilt', 'short_fast'] };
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
    document.querySelector('.pcard[data-card="listens"]')?.classList.toggle('layers-on', lay && sound);
    if (lay && sound) $('#au-freq-v').textContent = [['kick', 'layer_kick'], ['snare', 'layer_snare'], ['voices', 'layer_voice']].filter(([, k]) => apGet(p, k) > .02).map(([n, k]) => `${n} ${Math.round(apGet(p, k) * 100)}`).join(' · ') || 'nothing';
    for (const [card, keys] of Object.entries(AP_CARDS)) { const el = document.getElementById(`tab-${card}-s`); if (el) el.textContent = apChanged(p, keys); }
    const rc = apRecipeOf(p);
    $$('[data-recipe]').forEach(b => b.classList.toggle('on', b.dataset.recipe === rc));
    const rs = document.getElementById('tab-recipe-s'); if (rs) rs.textContent = rc ? AP_RECIPES[rc].name : 'your own';
    $$('[data-ap-set]').forEach(b => { const o = JSON.parse(b.dataset.apSet); b.classList.toggle('on', Object.keys(o).every(k => Math.abs(apGet(p, k) - o[k]) < .02)); });
    drawOver(p);
    const why = $('#ap-recipe-why'); if (why) why.textContent = cur?.autoWhy || 'A recipe sets the cards below – fine-tune them there.';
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
        let v = lo + (hi - lo) * +el.value / 100; v = k === 'push_ms' ? Math.round(v) : Math.round(v * 100) / 100;
        P()[k] = v; autoTune();
    }));
    $$('[data-ap-seg]').forEach(sg => sg.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
        if (!P()) return; P()[sg.dataset.apSeg] = sg.hasAttribute('data-num') ? +b.dataset.v : b.dataset.v; autoTune();
    }));
    $('#ap-layers').onclick = e => { e.preventDefault(); if (!P()) return; P().layers = !apGet(P(), 'layers'); autoTune(); };
}
// steamytoy Pro: a style keeps the AI part too – Balance, Beats from the AI, Lock the bodies onto the beat (user: "The
// presets should also save the AI settings"); these are their defaults for a style made before
const AI_STYLE = { gen_balance: .5, beat_ai: true, beat_lock: true };
const STYLE_KEYS = ['shape', 'sensitivity', 'density', 'depth', 'floor', 'evenness', 'freq_lo', 'freq_hi', ...Object.keys(AP_DEF), ...Object.keys(AI_STYLE)];
/** what a video's steamyscript knows besides its settings (the cuts it found …) – kept when a style is put on it
 *  (0.28.18: a style replaced everything, and the cuts had to be looked for again) */
const analysisOf = p => Object.fromEntries(Object.entries(p || {}).filter(([k]) => !STYLE_KEYS.includes(k) && k !== 'handmade' && k !== 'auto_recipe'));
const myStyles = () => (Array.isArray(S?.auto_styles) ? S.auto_styles : (S.auto_styles = []));
const styleOf = p => Object.fromEntries(STYLE_KEYS.map(k => [k, p[k]]));
const defaultStyleFor = toy => { const n = S?.auto_style_default?.[toy]; return n ? myStyles().find(s => s.name === n) : null; };
/** A style has a version per toy kind (a vibrator and a stroker want very different settings). This one's settings for
 *  `kind`, or null when it has none yet. Older styles have one version: `settings` (`made_for`; "" = for both). */
const styleVer = (s, kind) => !s ? null : s.versions?.[kind] || (!s.made_for || s.made_for === kind ? s.settings : null);
const styleKinds = s => ['vibrate', 'stroke'].filter(k => styleVer(s, k));
const autoKindNow = () => cur?.auto?.toy === 'stroke' ? 'stroke' : 'vibrate';
const KIND_WORD = { vibrate: 'vibrator', stroke: 'stroker' };
/** A style with the settings you have now saved as its version for `kind` (the other version stays as it is). */
function withVersion(s, kind, settings) {
    const versions = { ...(s.made_for ? { [s.made_for]: s.settings } : {}), ...(s.versions || {}), [kind]: settings };
    return { ...s, steamytoy_style: 1, made_for: s.made_for || kind, settings: (s.made_for || kind) === kind ? settings : s.settings, versions };
}
const ownMatch = p => myStyles().findIndex(s => sameAuto(p, styleVer(s, p?.toy === 'stroke' ? 'stroke' : 'vibrate')));
/** Which steamyscript version fits: the connected (or lost) toy, else the toy used last, else a vibrator. */
function wantedKind() {
    const k = toyKind();
    if (k) return k;
    const last = Object.values(S?.toys || {}).sort((a, b) => (b.last_connected || 0) - (a.last_connected || 0))[0];
    return last?.kind === 'stroke' ? 'stroke' : 'vibrate';
}
// ---- 1.7.0 – the switch under Classic / Pro: "Script for  〰 Vibrator | ↕ Stroker" (user: "B, the switch"). You pick what
// you look at and make, also without a toy. It starts with your toy's kind and goes back to it with another toy or video.
let pickKind = null;
const genKind = () => pickKind || wantedKind();
/** is there a version for this kind? pro: true / false = made that way (undefined = either). Older ones fit both kinds. */
const hasKind = (c, kind, pro) => (c?.autoVersions || []).some(s => { const p = s.endsWith('+pro'), k = p ? s.slice(0, -4) : s; return (k === kind || k === 'any') && (pro === undefined || p === pro); });
const altsFor = (c, kind) => [...(c?.realPath ? ['fun'] : []), ...(hasKind(c, kind, false) ? ['classic'] : []), ...(hasKind(c, kind, true) ? ['pro'] : [])];
/** what plays is the other kind's version (the picked one isn't made yet) */
const otherKind = (c = cur) => !auFlow && !!c?.auto && !!c.autoKind && c.autoKind !== 'any' && c.autoKind !== genKind();
/** a vibrator's version with a stroker connected: the engine doesn't play it (see vib_only in engine.rs) */
const kindBlocked = (c = cur) => toyKind() === 'stroke' && !!c?.auto && c.auto.toy !== 'stroke' && c.autoKind === 'vibrate';
async function setPickKind(kind) {
    if (auFlow || kind === genKind()) return;
    pickKind = kind;
    document.getElementById('app').dataset.toy = toyKind() || genKind();
    await loadKind(kind);
}
/** The sound levels saved in a steamyscript (7 bands), or null for older ones. */
const savedBands = a => Array.isArray(a?.bands) && a.bands.length === BANDS.length && a.bands.every(Number.isFinite) ? [...a.bands] : null;
const KIND_FOR = { vibrate: 'for vibrators', stroke: 'for strokers', any: 'older, without a toy kind' };
const KIND_ICON = { vibrate: 'i-wave', stroke: 'i-stroke' };
/** The toy changed (vibrator ↔ stroker): steamygen goes back to the toy's kind, the steamyscript to the version for it. */
function autoFollowToy() { pickKind = null; return loadKind(wantedKind(), true); }
/** Open the version for this kind, made the way the open tab makes them if there is one. Not made yet: what plays stays. */
async function loadKind(kind, byToy = false) {
    const c = cur, redraw = () => { renderAuto(); renderScriptInfo(); if (byToy && kindBlocked(c)) blockedToast(); };
    if (!c?.info || !c.autoKind || auFlow) { redraw(); return; }
    if (c.dirty && c.autoPath) await autoSave(false, true);   // (a change still waiting is saved first)
    if (cur !== c || c.dirty) { redraw(); return; }
    c.alts = altsFor(c, kind);
    if (!hasKind(c, kind)) { redraw(); return; }
    try {
        const r = await invoke('auto_switch', { key: c.info.key, videoPath: c.info.video_path, kind, current: c.script?.path || '', pro: proHidden() ? null : isPro() });
        if (cur !== c) return;
        if (r) {
            c.script = r.script; c.autoPath = r.script.path; c.auto = r.auto ? { ...r.auto } : null; c.savedAuto = r.auto ? { ...r.auto } : null; c.openAuto = c.savedAuto ? { ...c.savedAuto } : null;
            c.autoKind = r.auto_kind; c.autoVersions = r.auto_versions; c.dirty = false;
            if (r.alts) { c.playing = r.playing; c.alts = r.alts; }
            c.bandDb = savedBands(r.auto) || c.bandDb;
            c.autoMap = null; c.autoNote = ''; loadSongMap(c); auStatus('');
            if (byToy) toast(`steamyscript switched to the version ${KIND_FOR[r.auto_kind] || ''}`);
            sync();
        }
    } catch (e) { /* keep playing what plays */ }
    redraw();
}
const blockedToast = () => toast('Your stroker doesn’t move: this video only has a script for vibrators, and that can be far too fast for it. steamygen makes one for strokers.', 7000);
// one-click styles for the steamyscript (all values of AutoParams)
const AUTO_STYLES = {
    gentle:   { sensitivity: .5, density: .2, depth: .6, floor: 0, evenness: .7, freq_lo: 20, freq_hi: 200, shape: 'rhythm' },
    balanced: { ...AUTO_DEFAULTS },
    intense:  { sensitivity: .5, density: .85, depth: 1, floor: .05, evenness: .6, freq_lo: 20, freq_hi: 250, shape: 'rhythm' },
    bass:     { sensitivity: .5, density: .5, depth: 1, floor: .05, evenness: .4, freq_lo: 20, freq_hi: 90, shape: 'rhythm' },
    voice:    { sensitivity: .65, density: .6, depth: .85, floor: 0, evenness: .2, freq_lo: 300, freq_hi: 3000, shape: 'sound' },
};
const sameAuto = (a, b) => !!a && !!b && ['sensitivity', 'density', 'depth', 'floor', 'evenness'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < .005)
    && Object.keys(AP_DEF).every(k => { const x = apGet(a, k), y = apGet(b, k); return typeof AP_DEF[k] === 'number' ? Math.abs(x - y) < .005 : x === y; })
    // (the AI part only where both have it – the built-in styles don't carry it)
    && (a.gen_balance == null || b.gen_balance == null || Math.abs(a.gen_balance - b.gen_balance) < .005)
    && (a.beat_ai == null || b.beat_ai == null || !!a.beat_ai === !!b.beat_ai) && (a.beat_lock == null || b.beat_lock == null || !!a.beat_lock === !!b.beat_lock)
    && ['engine', 'grind_recipe'].every(k => (a[k] || '') === (b[k] || '')) && ['grind_mix', 'slaps'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < .005)
    && !!a.cuts_done === !!b.cuts_done && ['motion', 'nudity', 'thrust', 'ai_reveals'].every(k => (a[k]?.length || 0) === (b[k]?.length || 0)) && (a.engine_gen || 0) === (b.engine_gen || 0)
    && Math.abs((a.freq_lo ?? 30) - (b.freq_lo ?? 30)) < 1 && Math.abs((a.freq_hi ?? 250) - (b.freq_hi ?? 250)) < 1 && (a.shape || 'sound') === (b.shape || 'sound');
const autoStyle = p => Object.keys(AUTO_STYLES).find(k => sameAuto(p, AUTO_STYLES[k])) || (ownMatch(p) >= 0 ? 'own' : 'custom');
/** Your own styles: a button each, and – for the one in use – default / share / rename / delete. */
let styleDelArm = -1;
/** The steamyhelper look as a style keeps it: which helpers are on and shown, and everything from its panel
 *  (the place on the video stays per video). */
function helperLook() { return { ...helper(), shown: tmOn }; }
const keepHelper = () => S.style_keep_helper !== false;
/** Same look? (keys sorted; whether it's shown right now doesn't count – M hides it for a moment) */
function sameLook(a, b) {
    const canon = o => o && typeof o === 'object' ? JSON.stringify(Object.keys(o).filter(k => k !== 'shown').sort().map(k => [k, o[k]])) : '';
    return canon(a) === canon(b);
}
/** A style with a steamyhelper look: use that look (styles saved before 0.15.1 have none – the look stays). */
function applyStyleHelper(s) {
    if (!s?.helper || typeof s.helper !== 'object') return;
    const { shown, ...look } = s.helper;
    if (!Array.isArray(look.styles)) look.styles = [HELPER_STYLES.includes(look.style) ? look.style : 'ring'];
    S.helper = { ...HELPER_DEFAULT, ...look }; save();
    if (typeof shown === 'boolean' && shown !== tmOn) toggleMarker(shown);
    renderHelperPanel();
    if (tmOn && !tmRaf && cur) tmRaf = requestAnimationFrame(tmDraw);
}
/** The style these settings came from: the one they match, the one picked last, or the default for new ones. */
function styleBase() {
    const p = cur?.auto; if (!p) return null;
    const m = ownMatch(p); if (m >= 0) return myStyles()[m];
    const b = cur.autoBase && myStyles().find(s => s.name === cur.autoBase);
    return b || defaultStyleFor(p.toy === 'stroke' ? 'stroke' : 'vibrate');
}
/** Changed against that style? Its settings – and the steamyhelper look when styles keep it. */
const styleChanged = s => !sameAuto(cur.auto, styleVer(s, autoKindNow())) || (keepHelper() && !sameLook(helperLook(), s.helper));
/** Save the settings you have now into an existing style (same name, same place in the list). */
function overwriteStyle(s, quiet = false) {
    const i = myStyles().indexOf(s); if (i < 0 || !cur?.auto) return;
    const kind = autoKindNow(), had = !!styleVer(s, kind) && !!(s.versions?.[kind] || s.made_for === kind);
    const n = withVersion(s, kind, styleOf(cur.auto));
    if (keepHelper()) n.helper = helperLook();
    myStyles()[i] = n;
    cur.autoBase = s.name;
    save(); renderAuto();
    if (quiet) return;
    const isDef = Object.values(S.auto_style_default || {}).includes(s.name);
    toast(`${had ? `The ${KIND_WORD[kind]} version of “${s.name}” is saved` : `“${s.name}” now has a ${KIND_WORD[kind]} version`}${keepHelper() ? ' (with the steamyhelper look)' : ''}${isDef ? ' – new steamyscripts start with it' : ''}`, 5000);
}
/** "New steamyscripts for vibrators start with …" and the button that makes these settings the start. */
function renderDefBox() {
    const p = cur?.auto; if (!p) return;
    const kind = autoKindNow(), word = KIND_WORD[kind];
    const base = styleBase(), changed = !!base && styleChanged(base), hasVer = !!base && !!styleVer(base, kind);
    // 3 – keep for other videos: which style, which version, where it stands
    const vk = k => `<span class="vk${k === kind ? ' on' : ''}${base && styleVer(base, k) ? ' have' : ''}">${k === 'vibrate' ? 'Vibrator' : 'Stroker'}</span>`;
    // the box always stays (same place, same height) and just says where it stands – it used to appear and vanish as
    // the settings matched the preset or not; a slider dragged to its end made it come and go and the panel jumped
    const custom = !base && autoStyle(p) === 'custom';
    const builtIn = { gentle: 'Gentle', balanced: 'Balanced', intense: 'Intense', bass: 'Bass hits', voice: 'Voice' }[autoStyle(p)];
    $('#au-ver').innerHTML = (base
        ? (!hasVer ? `<span class="t"><b>${esc(base.name)}</b> has no ${word} version yet</span>` : changed ? `<span class="t">You changed <b>${esc(base.name)}</b> · ${word} version</span>` : `<span class="t"><span class="ok-t">✓</span> <b>${esc(base.name)}</b> is up to date</span>`)
        : custom ? `<span class="t">Your own settings – not saved as a preset</span>` : `<span class="t"><b>${builtIn || 'Built in'}</b> – built in. Change something to make it yours.</span>`)
        + (base ? `<span class="grow"></span>${vk('vibrate')}${vk('stroke')}` : '');
    $('#au-keep').classList.remove('hidden');
    const over = $('#au-style-over');
    over.classList.toggle('hidden', !base);
    if (base) {
        over.disabled = !changed;
        over.textContent = !hasVer ? `Add it` : changed ? `Update it` : `✓ up to date`;
        over.title = changed ? `Save what you have now into the ${word} version of “${base.name}”${keepHelper() ? ' – with the steamyhelper look' : ''}` : '';
        over.onclick = () => overwriteStyle(base);
    }
    $('#au-style-save').classList.toggle('s-btn-primary', !base);
    // the ★ next to the picker: new videos for this toy start with it
    const isDef = !!base && S.auto_style_default?.[kind] === base.name;
    $('#au-star').onclick = e => {
        e.preventDefault(); if (!base) return;
        S.auto_style_default = S.auto_style_default || {};
        if (isDef) { delete S.auto_style_default[kind]; save(); renderAuto(); toast(`New ${word} videos start with Balanced again`); return; }
        if (changed) overwriteStyle(base, true);      // the start gets what you have now
        S.auto_style_default[kind] = base.name; save(); renderAuto();
        toast(`New ${word} videos start with “${base.name}”`, 4000);
    };
    nameBoxLabel();
    if (!$('#styleslib').classList.contains('hidden-x') && $('#styleslib').classList.contains('on')) renderStylesLib();
}
/** The style picker (built-in styles, then yours) and the ★ (new videos for this toy start with it). */
function renderPicker(style) {
    const p = cur?.auto; if (!p) return;
    const kind = autoKindNow(), sel = $('#au-pick'), mine = myStyles(), on = ownMatch(p);
    const BUILT = [['gentle', 'Gentle – soft, every other beat'], ['balanced', 'Balanced – the default'], ['intense', 'Intense – every kick, hard'], ['bass', 'Bass hits – kick & boom only'], ['voice', 'Voice – moans, talking']];
    const base = styleBase();
    const html = BUILT.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')
        + mine.map((s, i) => `<option value="own:${i}">${esc(s.name)}${!styleVer(s, kind) ? (kind === 'stroke' ? ' – ⚠ no stroker version' : ' – stroker version') : ' – yours'}${S.auto_style_default?.[kind] === s.name ? ' ★' : ''}</option>`).join('')
        + (style === 'custom' ? `<option value="custom">${base ? `${esc(base.name)} – changed` : 'Custom – you changed it'}</option>` : '');
    if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; }
    // the style you picked wins over a built-in one with the same settings
    const bi = base ? mine.indexOf(base) : -1;
    sel.value = bi >= 0 && sameAuto(p, styleVer(base, kind)) ? `own:${bi}` : style === 'own' && on >= 0 ? `own:${on}` : style;
    const star = $('#au-star'), isDef = !!base && S.auto_style_default?.[kind] === base.name;
    star.classList.toggle('on', isDef); star.disabled = !base;
    star.textContent = isDef ? `★ start for ${KIND_WORD[kind]}s` : `☆ start for ${KIND_WORD[kind]}s`;
    star.dataset.tip = !base ? 'Save it as a style first. Then new videos can start with it.' : isDef ? `New ${KIND_WORD[kind]} videos start with “${base.name}”. Click: with Balanced again.` : `New ${KIND_WORD[kind]} videos start with “${base.name}”.`;
}
/** The Styles window: every style with its versions, the ★ per toy kind, use · rename · share · delete, new, import. */
let slDelArm = -1, slRename = -1;
function openStylesLib() { slDelArm = -1; slRename = -1; renderStylesLib(); $('#styleslib').classList.add('on'); }
function closeStylesLib() { $('#styleslib').classList.remove('on'); }
function renderStylesLib() {
    const list = myStyles(), kind = cur?.auto ? autoKindNow() : genKind(), on = cur?.auto ? ownMatch(cur.auto) : -1;
    const cell = (s, i, k) => {
        if (!styleVer(s, k)) return `<span class="no">—</span>`;
        const def = S.auto_style_default?.[k] === s.name;
        return `✓<button class="star${def ? ' on' : ''}" data-star="${i}" data-k="${k}" data-tip="${def ? `New ${KIND_WORD[k]} videos start with it. Click: with Balanced again.` : `New ${KIND_WORD[k]} videos start with it.`}">★${def ? ' start' : ''}</button>`;
    };
    $('#sl-list').innerHTML = !list.length ? `<div class="sl-empty">No styles yet. Tune a steamyscript the way you like it, then <b>+ New from what you have now</b> – or import one someone shared.</div>`
        : `<div class="sl-row head"><span>Style</span><span>Vibrator</span><span>Stroker</span><span>steamyhelper</span><span></span></div>` + list.map((s, i) => `
        <div class="sl-row${i === on ? ' on' : ''}">
            ${slRename === i ? `<input class="s-input" id="sl-name" maxlength="60" value="${esc(s.name)}">` : `<b title="${esc(s.name)}">${esc(s.name)}</b>`}
            <span>${cell(s, i, 'vibrate')}</span><span>${cell(s, i, 'stroke')}</span>
            <span>${s.helper ? '✓' : '<span class="no">—</span>'}</span>
            <span class="acts">${slRename === i ? `<button data-a="ren-ok" data-i="${i}">OK</button><button data-a="ren-x" data-i="${i}">Cancel</button>`
                : `${cur?.auto ? `<button data-a="use" data-i="${i}">Use</button>` : ''}<button data-a="ren" data-i="${i}">Rename</button><button data-a="share" data-i="${i}">Share…</button><button data-a="del" data-i="${i}" class="danger">${slDelArm === i ? 'Really delete?' : 'Delete'}</button>`}</span>
        </div>`).join('');
    $('#au-keep-helper').classList.toggle('s-on', keepHelper());
    $$('#sl-list [data-star]').forEach(b => b.onclick = () => {
        const s = myStyles()[+b.dataset.star], k = b.dataset.k; if (!s) return;
        S.auto_style_default = S.auto_style_default || {};
        if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k]; else S.auto_style_default[k] = s.name;
        save(); renderStylesLib(); if (cur?.auto) renderAuto();
    });
    $$('#sl-list [data-a]').forEach(b => b.onclick = async () => {
        const i = +b.dataset.i, s = myStyles()[i]; if (!s) return;
        const a = b.dataset.a;
        if (a === 'use') { closeStylesLib(); const chip = document.querySelector(`#au-own [data-own="${i}"]`); if (chip) { setPaneTab('studio', 'feels'); chip.click(); } }
        else if (a === 'ren') { slRename = i; slDelArm = -1; renderStylesLib(); const inp = $('#sl-name'); inp.focus(); inp.select(); inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') b.closest('.sl-row') && doRename(i); else if (e.key === 'Escape') { slRename = -1; renderStylesLib(); } }; }
        else if (a === 'ren-ok') doRename(i);
        else if (a === 'ren-x') { slRename = -1; renderStylesLib(); }
        else if (a === 'share') styleAction('share', i);
        else if (a === 'del') {
            if (slDelArm !== i) { slDelArm = i; renderStylesLib(); setTimeout(() => { if (slDelArm === i) { slDelArm = -1; renderStylesLib(); } }, 3000); return; }
            slDelArm = -1;
            for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k];
            if (cur?.autoBase === s.name) cur.autoBase = null;
            myStyles().splice(i, 1); save(); renderStylesLib(); if (cur?.auto) renderAuto(); toast(`Style “${s.name}” deleted`);
        }
    });
}
function doRename(i) {
    const s = myStyles()[i], inp = $('#sl-name'); if (!s || !inp) return;
    const raw = inp.value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60);
    if (raw) {
        const n = uniqueStyleName(raw, i);
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) S.auto_style_default[k] = n;
        if (cur?.autoBase === s.name) cur.autoBase = n;
        s.name = n; save(); toast(`Renamed to “${n}”`);
    }
    slRename = -1; renderStylesLib(); if (cur?.auto) renderAuto();
}
function useAsDefault() {
    const p = cur?.auto; if (!p) return;
    const kind = p.toy === 'stroke' ? 'stroke' : 'vibrate';
    const base = styleBase();
    if (base) {
        // the style you're in (saved into it first if you changed something) becomes the start
        if (styleChanged(base)) overwriteStyle(base, true);
        S.auto_style_default = S.auto_style_default || {};
        S.auto_style_default[kind] = base.name;
        save(); renderAuto();
        toast(`All new steamyscripts for ${kind === 'stroke' ? 'strokers' : 'vibrators'} start with “${base.name}”`, 5000);
        return;
    }
    // not saved yet: a name, then saved and used in one go
    openNameBox('default', -1, uniqueStyleName(kind === 'stroke' ? 'My stroke style' : 'My style'));
}
function renderOwnStyles() {
    renderDefBox();
    const list = myStyles(), p = cur?.auto, kind = p?.toy === 'stroke' ? 'stroke' : 'vibrate';
    const on = p ? ownMatch(p) : -1;
    const forTxt = s => { const k = styleKinds(s); return (!s.made_for && !s.versions ? 'for both' : k.length === 2 ? 'vibrator + stroker' : k[0] === 'stroke' ? 'for strokers' : 'for vibrators') + (s.helper ? ' · + steamyhelper' : ''); };
    $('#au-own').classList.toggle('hidden', !list.length);
    const warnKind = s => kind === 'stroke' && !styleVer(s, 'stroke');
    $('#au-own').innerHTML = list.map((s, i) => `<button data-own="${i}" class="${i === on ? 'on' : ''}${warnKind(s) ? ' kw' : ''}" ${warnKind(s) ? 'data-tip="Only made for vibrators so far. Click to make the stroker version, or to use this one."' : ''}><b>${esc(s.name)}</b><small>${warnKind(s) ? '⚠ no stroker version · ' : ''}${forTxt(s)}${Object.entries(S.auto_style_default || {}).filter(([, n]) => n === s.name).map(([k]) => ` · ★ default ${k === 'stroke' ? 'stroke' : 'vibe'}`).join('')}</small></button>`).join('');
    $$('#au-own [data-own]').forEach(b => b.onclick = async () => {
        let s = myStyles()[+b.dataset.own]; if (!s || !cur?.auto) return;
        const got = await pickVersion(s, autoKindNow()); if (!got) return;
        s = got.style;
        cur.autoBase = s.name;
        cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AI_STYLE, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands, edge: !!cur.auto.edge }; autoTune();
        applyStyleHelper(s);
    });
}
async function styleAction(a, i) {
    const s = myStyles()[i]; if (!s) return;
    const kind = cur?.auto?.toy === 'stroke' ? 'stroke' : 'vibrate';
    if (a === 'def') {
        S.auto_style_default = S.auto_style_default || {};
        if (S.auto_style_default[kind] === s.name) delete S.auto_style_default[kind]; else S.auto_style_default[kind] = s.name;
        save(); renderOwnStyles();
        toast(S.auto_style_default[kind] ? `New ${kind === 'stroke' ? 'stroke' : 'vibe'} steamyscripts start with “${s.name}”` : 'New steamyscripts start with Balanced again');
    } else if (a === 'share') {
        try {
            const path = await invoke('style_export', { style: { steamytoy_style: 1, name: s.name, made_for: s.made_for || '', settings: s.settings, ...(s.versions ? { versions: s.versions } : {}), ...(s.helper ? { helper: s.helper } : {}) } });
            if (path) toast(`Saved – give this file to someone: ${path.split(/[\\/]/).pop()}`, 6000);
        } catch (e) { fail(e); }
    } else if (a === 'rename') {
        openNameBox('rename', i, s.name);
    } else if (a === 'del') {
        if (styleDelArm !== i) { styleDelArm = i; renderOwnStyles(); setTimeout(() => { if (styleDelArm === i) { styleDelArm = -1; renderOwnStyles(); } }, 3000); return; }
        styleDelArm = -1;
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) delete S.auto_style_default[k];
        myStyles().splice(i, 1); save(); renderAuto(); toast(`Style “${s.name}” deleted`);
    }
}
let nameMode = null;
function openNameBox(mode, i = -1, value = '') {
    nameMode = { mode, i };
    $('#au-keep')?.classList.remove('hidden');
    $('#au-namebox').classList.remove('hidden');
    const inp = $('#au-name'); inp.value = value;
    nameBoxLabel(); inp.focus(); inp.select();
}
/** Save / Overwrite: a name that's already one of your styles overwrites it. */
function nameBoxLabel() {
    if (!nameMode) return;
    const raw = $('#au-name').value.trim().toLowerCase();
    const taken = nameMode.mode !== 'rename' && raw && myStyles().some(s => s.name.toLowerCase() === raw);
    $('#au-name-ok').textContent = taken ? 'Overwrite' : nameMode.mode === 'rename' ? 'Rename' : 'Save as new preset';
    // … next to it: save into the style you're in instead
    const base = nameMode.mode !== 'rename' && cur?.auto ? styleBase() : null, ob = $('#au-name-over');
    ob.classList.toggle('hidden', !base);
    if (base) {
        ob.textContent = `Save as “${base.name}”`;
        ob.onclick = () => { const mode = nameMode?.mode; closeNameBox(); if (mode === 'default') useAsDefault(); else overwriteStyle(base); };
    }
}
function closeNameBox() { nameMode = null; $('#au-namebox').classList.add('hidden'); }
function uniqueStyleName(name, skip = -1) {
    let n = name, k = 2;
    while (myStyles().some((s, j) => j !== skip && s.name.toLowerCase() === n.toLowerCase())) n = `${name} (${k++})`;
    return n;
}
function commitName() {
    const raw = $('#au-name').value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60);
    if (!raw || !nameMode) { closeNameBox(); return; }
    if (nameMode.mode === 'rename') {
        const s = myStyles()[nameMode.i]; if (!s) { closeNameBox(); return; }
        const n = uniqueStyleName(raw, nameMode.i);
        for (const k of Object.keys(S.auto_style_default || {})) if (S.auto_style_default[k] === s.name) S.auto_style_default[k] = n;
        s.name = n; toast(`Renamed to “${n}”`);
    } else if (cur?.auto) {
        // the same name again = update that style
        const same = myStyles().findIndex(s => s.name.toLowerCase() === raw.toLowerCase());
        const kind = autoKindNow();
        const st = same >= 0 ? withVersion(myStyles()[same], kind, styleOf(cur.auto))
            : { steamytoy_style: 1, name: raw, made_for: kind, settings: styleOf(cur.auto), versions: { [kind]: styleOf(cur.auto) } };
        if (keepHelper()) st.helper = helperLook();
        if (same >= 0) myStyles()[same] = st; else myStyles().push(st);
        cur.autoBase = st.name;
        if (nameMode.mode === 'default') {
            const kind = cur.auto.toy === 'stroke' ? 'stroke' : 'vibrate';
            S.auto_style_default = S.auto_style_default || {};
            S.auto_style_default[kind] = st.name;
            toast(`Saved as “${st.name}” – all new steamyscripts for ${kind === 'stroke' ? 'strokers' : 'vibrators'} start with it`, 5000);
        } else {
            toast(same >= 0 ? `Style “${st.name}” updated` : `Saved as style “${st.name}” – use it on any video, or share it`);
        }
    }
    save(); closeNameBox(); renderAuto();
}
/** A style someone shared: from Import style, or a .steamystyle file dropped onto steamytoy. */
async function importStyle(path = null) {
    try {
        const st = await invoke('style_import', { path });
        if (!st) return;
        st.name = uniqueStyleName(st.name);
        myStyles().push(st); save();
        if (cur) cur.autoBase = st.name;
        if (cur?.auto) {
            const got = await pickVersion(st, autoKindNow());
            if (!got) { renderAuto(); toast(`Imported “${st.name}” – it's in your styles, not used for this video`, 5000); return; }
            applyStyleHelper(got.style); cur.autoBase = got.style.name;
            cur.auto = { ...analysisOf(cur.auto), ...AP_DEF, ...AI_STYLE, ...got.settings, toy: cur.auto.toy, bands: cur.auto.bands }; autoTune(); toast(`Imported “${st.name}” and used its ${KIND_WORD[autoKindNow()]} version for this video`);
        } else { applyStyleHelper(st); }
        if (!cur?.auto) {
            renderAuto(); toast(`Imported “${st.name}” – it's in your styles (steamyscript panel)`, 5000);
        }
    } catch (e) { fail(e); }
}
