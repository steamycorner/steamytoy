'use strict';
// 1.71.0 – steamygen's four slim sidebars (Idea 3, the user's pick B1, brief B: "one column, no sub-tabs"; the user,
// 2026-12-12: "why was this not redesigned?"). The five sub-tabs (1 Script · 2 Shape · 3 Toy · 4 Timing · Video) and the
// list of scripts go: one column per kind, the head (the kind as a filled chip, the script's name, draft or not, vibrator /
// stroker), the cards that shape the waves open first, the rest folded to one line with its value. Every card folds by
// itself (no "one open at a time"); what you open or close is remembered per kind. Fun gets its own two cards.
// The cards themselves are the old ones (gen.js, gen-styles.js, fix.js): only where they sit and fold changed.
// (pro and joi: only the names and colours of old scripts, steamytoy doesn't make them any more since 1.109.0)
const SL_K = { fun: ['Fun', '#39f3ff', 'funscript'], fix: ['Fix', '#5ee6a0', 'steamyfixscript'], classic: ['Beat', '#9b6bff', 'steamybeatscript'], hero: ['Hero', '#ff2d5e', 'steamyheroscript'],
    pro: ['Pro', '#ffb547', 'steamyproscript'], joi: ['JOI', '#ff2d5e', 'steamyjoiscript'] };
// the cards open by default, per kind (data-card names; toy = Your toy, timing = Timing)
// (1.73.0, as drawn in B1) Beat: Style · Waves · Song parts
// (1.88.0: Fix and Fun have sections like the rest)
const SL_OPEN = { classic: ['feels'], fix: ['feels', 'fx-fits', 'fx-found', 'fx-plays'], fun: ['fun-made', 'fun-fix'], hero: ['feels'] };
const slOn = () => !!$('#fun-studio')?.classList.contains('slim');
const slKind = () => { if (vrOld) return gpDraft()?.way || 'classic';   // (1.81.0: the old one is only to feel, the cards stay the new one's)
    const p = typeof npPlays === 'function' ? npPlays() : null; return beatWay(p?.q) || (genFix ? 'fix' : 'classic'); };   // (1.115.0: Hero's sidebar is Beat's)
// ('st-slim2-': the cards changed in 1.73.0, so what was open before starts as drawn once)
const slMemKey = k => (k === 'fix' || k === 'fun' ? 'st-slim3-' : 'st-slim2-') + k;
function slMem(k) { try { return JSON.parse(localStorage.getItem(slMemKey(k)) || 'null'); } catch (_) { return null; } }
/** the cards that are more than settings and fold by themselves; everything else is the one list (onelist.js) */
const slCards = () => [$('#pc-feels'), $('#hd-places'), ...$$('#gen-fix > .gl-sec, #gs-fun > .gl-sec')].filter(Boolean);
const slKey = c => c.dataset.card;
/** 1.196.1 (TODO 289, the user: "things minimize themself and idk why"): only what you fold or open yourself is remembered, section by
 *  section ('st-slim4-<kind>' = { waves: false, … }), Hero apart from Beat. Before, every fold wrote down the whole column, also while All
 *  settings held its sections unfolded – the next clip then folded by that wrong list – and Hero's sections never kept yours at all */
const slFoldKind = () => slKind() === 'classic' && cur?.auto && typeof isHero === 'function' && isHero(cur) ? 'hero' : slKind();
function slFolds(k) {
    try { const v = JSON.parse(localStorage.getItem('st-slim4-' + k) || 'null'); if (v && typeof v === 'object') return v; } catch (_) {}
    // (from before: of the old list only what was surely folded by hand counts)
    const was = slMem(k), v = {}; if (Array.isArray(was)) for (const x of SL_OPEN[k] || []) if (!was.includes(x) && x !== 'adds') v[x] = false;
    return v;
}
/** every section as you left it, or as it starts (Where Hero looks folded, the user: "takes up waaaaaaay too much space") */
function slDefaults(force) {
    if (!slOn()) return;
    const k = slFoldKind(), at = k + '|' + (cur?.info?.key || ''); if (!force && slDefaults.k === at) return; slDefaults.k = at;
    const own = slFolds(k), open = SL_OPEN[k] || [];
    for (const c of slCards()) { const x = slKey(c); c.classList.toggle('ft-shut', !(own[x] ?? open.includes(x))); }
}
function slToggle(c) {
    const shut = c.classList.toggle('ft-shut');
    { const k = slFoldKind(); try { localStorage.setItem('st-slim4-' + k, JSON.stringify({ ...slFolds(k), [slKey(c)]: !shut })); } catch (_) {} }
    requestAnimationFrame(() => { try { drawAutoLine(); renderSpectrum(); } catch (_) {} });
}
/** the head: the kind as a filled chip · the script's name · a draft or where it is · vibrator / stroker */
function slHead() {
    const h = $('#gs-head'); if (!h) return;
    const p = typeof npPlays === 'function' ? npPlays() : null;
    vrSwitch();
    if (!cur || !p) { h.classList.add('hidden'); return; }
    const [n, col, word] = SL_K[p.q] || SL_K.fun, d = typeof gpDraft === 'function' ? gpDraft() : null;
    const any = typeof exAll !== 'undefined' && exAll.find(x => x.key === cur.info.key && !x.exported && x.way === (p.q === 'classic' ? 'classic' : p.q));
    const where = vrOld ? `${vrState(vrOld)} · to compare` : p.q === 'fun' ? `beside the video${swWhich()}` : p.q === 'fix' && gpInFix() && !fx.saved ? (fxDraft() ? 'a draft · changed' : 'not saved yet') : d && p.q !== 'fix' ? `a draft · made ${vrWhen(d)}` : !gpOpen() && gpWentTo() ? `exported · ${gpWentTo()}` : d || any ? 'a draft · not in your folders yet' : 'in your folders';
    // (1.109.0) a script with a version for the other kind of toy: a click on the toy shows that one
    const other = p.kind === 'stroke' ? 'vibrate' : 'stroke', two = !vrOld && !!cur.auto && cur.autoKind !== 'any' && hasKind(cur, other);
    const html = `<span class="gs-k" data-w="${p.q}" style="--k:${col}">${n}</span><span class="gs-n"><b>${p.q === 'fun' ? word : VR_W[p.q] || word}${vrNowV()}</b><small>${where}</small></span>`
        + `<button class="gs-toy" data-k="${other}"${two ? ` title="Made for a ${p.kind === 'stroke' ? 'stroker' : 'vibrator'}. Click for the ${other === 'stroke' ? 'stroker' : 'vibrator'}'s version"` : ' disabled'}>${p.kind === 'stroke' ? 'stroker' : 'vibrator'}</button>`;
    if (h.dataset.h !== html) { h.dataset.h = html; h.innerHTML = html; }
    h.classList.remove('hidden');
    $('#fun-studio').dataset.slk = slKind();
    const say = vrSay(); if (say !== slHead.say) { slHead.say = say; npKind(); }
}
/** Fun: plays as made, nothing to make or export · and a way to Fix */
function slFun() {
    const el = $('#gs-fun'); if (!el) return;
    const p = typeof npPlays === 'function' ? npPlays() : null, on = slOn() && p?.q === 'fun' && !vrOld;
    el.classList.toggle('hidden', !on);
    $('#fun-studio').classList.toggle('sl-fun', on);
    if (!on) return;
    const fixWhy = typeof gpCan === 'function' ? gpCan('fix') : '';
    el.querySelector('.gs-fix').classList.toggle('hidden', !!fixWhy);
    if (!fixWhy && typeof fxPeek === 'function') fxPeek();
    // (1.73.0) Strength: the live intensity (the same as the − / + next to the video) – the funscript itself stays as made
    const g = typeof liveGainNow === 'number' ? liveGainNow : 1, r = $('#gs-str');
    if (r && document.activeElement !== r) { setRange(r, Math.round(g * 100)); }
    const v = $('#gs-str-v'); if (v) v.textContent = Math.round((document.activeElement === r ? +r.value / 100 : g) * 100) + ' %';
}
/** 1.73.0 (B1) the sidebar before there's a script: empty while you pick, a head while Fix asks or a Beat is made */
/** (1.208.0, the user: "I need to know what version of a script it is always") " v36": the one that's being made. A funscript has none */
const slV = w => ['classic', 'hero', 'fix'].includes(w) ? ` v${svNew(w)} · newest` : '';
function slStage() {
    const st = $('#fun-studio'), el = $('#gs-empty'); if (!st || !el) return;
    // (1.117.10, the user: "there is still something from beat" · "the media player window jumps when the steaming starts") while
    // Hero's dot is placed: Hero's head, and the place for the script under the video is kept from the start
    const hd = typeof hdEl !== 'undefined' && !!hdEl && !!cur && !hdEl.classList.contains('hq-gap');
    const going = typeof nvGo !== 'undefined' && nvGo, pick = !going && !!cur && !$('#gpick').classList.contains('hidden'), step = pick ? gpStep : '';   // (1.199.1: picked in the library, never the cards' words)
    const k = step === 'fix' ? SL_K.fix : null;
    let html = !pick ? '' : k ? `<div class="gs-head"><span class="gs-k" style="--k:${k[1]}">${k[0]}</span><span class="gs-n"><b>${k[2]}${slV('fix')}</b><small>not made yet</small></span></div><p>Answer on the video, then shape it here.</p>`
        : '<p class="gs-e">Pick a kind on the video.<br>Its controls show up here.</p>' + [['fun', 'plays as made · Strength'], ['fix', 'what it found, each with a switch'], ['classic', 'Style · Waves · Song parts']].map(([w, t]) => (`<div class="gs-prev"><span class="gs-k" data-w="${w}" style="--k:${SL_K[w][1]}">${SL_K[w][0]}</span><span>${t}</span></div>`)).join('');
    if (hd) html = `<div class="gs-head"><span class="gs-k" data-w="hero" style="--k:${SL_K.hero[1]}">${SL_K.hero[0]}</span><span class="gs-n"><b>${SL_K.hero[2]}${slV('hero')}</b><small>not made yet</small></span></div><div class="gs-path hq-slot"></div>`;   // (1.175.0: Hero's steps, heroask.js puts them in)
    if (going && !hd) { const [n, col, full] = SL_K[going.k], b = going.toy === 'both'; html = `<div class="gs-head"><span class="gs-k" data-w="${going.k}" style="--k:${col}">${n}</span><span class="gs-n"><b>${full}${slV(going.k)}</b><small>for your ${b ? 'vibrator and your stroker' : lqFor(going.toy || gpHere())}</small></span></div>`; }
    st.classList.toggle('sl-empty', pick || hd || !!going);
    const work = !going && !pick && !!auFlow && !!cur, wk = (typeof makingKind === 'function' && makingKind() === 'hero') ? SL_K.hero : SL_K.classic;   // (1.116.0: Hero while Hero is made)
    // (1.88.0: while it's made the head is there already)
    if (work) html = `<div class="gs-head"><span class="gs-k" data-w="${wk === SL_K.hero ? 'hero' : 'classic'}" style="--k:${wk[1]}">${wk[0]}</span><span class="gs-n"><b>${wk[2]}${slV(wk === SL_K.hero ? 'hero' : 'classic')}</b><small>${mkFor()}</small></span></div>`;
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
    st.classList.toggle('sl-work', work);
    vrStill(work && !mkOn()); mkDraw();
    // under the video: no script yet / the script shows up here
    const none = $('#sv-none'), has = !!cur?.script?.points?.length, txt = !cur || has ? '' : pick ? 'no script yet' : work || hd ? 'the script shows up here' : '';   // (a handmade funscript's line stays: it is a script)
    if (none && none.textContent !== txt) none.textContent = txt;
    $('#player')?.classList.toggle('sv-wait', !!txt);
    $('#np-kind')?.classList.toggle('gp-hide', pick); $('#np-ftype')?.classList.toggle('gp-hide', pick);   // (nothing is picked yet: no "with …" chip)
}
/** 1.77.0 (the user's pick 8): Rest, I'm close and Finish come with the script. They're away while the cards or a question ask, or
 *  there's no script yet – but never while your toy has something to do: a script that plays, a pattern, sound mode, or one of them is on.
 *  Their keys always work, and Stop is never touched */
function slQuiet() {
    const pick = !!cur && !$('#gpick').classList.contains('hidden'), has = !!cur?.script?.points?.length;
    const acts = (has && !video().paused) || !!vibeRunning || (typeof audioOn !== 'undefined' && !!audioOn) || liveRestOn || liveFinOn || Date.now() < liveCalmEnd;
    $('#player')?.classList.toggle('pl-quiet', !!cur && (pick || !has) && !acts);
    $('#player')?.classList.toggle('pl-none', !!cur && !has);
    $('#pl-ht')?.classList.toggle('quiet', !!$('#player')?.classList.contains('pl-quiet'));
}
/** steamygen's bar: ＋ new script (1.81.0, was "another kind"; after Export or Cancel inside a draft – it asks the same question as another clip) */
async function slAnother() {
    if (!cur) return;
    if (typeof gpLeaveOk === 'function' && !(await gpLeaveOk())) return;
    const c = cur; await vrLoad(); if (!cur || cur !== c) return;
    vrAll.clear(); vrOpen = true; gpAsk(); if (typeof slQuiet === 'function') slQuiet();
}
/** the small label on the script view: what its line means */
function slSvLabel() {
    const el = $('#sv-osd'); if (!el) return;
    const p = typeof npPlays === 'function' ? npPlays() : null;
    el.textContent = !p ? '' : (svKind() || p.kind) === 'stroke' ? 'strokes · the line = where the stroker is' : 'the height = how strong';
}
/** the mini steamylib: 🔒 to look while a draft made here waits */
function slMini() {
    const d = typeof gpOpen === 'function' ? gpOpen() : null;
    $('#v-col')?.classList.toggle('sl-lock', !!d);
}
/** gen and edit: a lock while no clip is picked (a click goes to steamylib) */
function slTabLocks() {
    const none = !cur;
    for (const v of ['fun', 'edit']) tbLock(v, 'locked-clip', none, 'Pick a clip in the library first');
}
/** 1.78.0 vibe's one way to gen, beside the clip's name (the user's pick 2 A): make a script, change it, or back to the draft */
function slVibe() {
    const b = $('#np-gen'); if (!b) return;
    const draft = !!gpOpen();
    $('#v-fun').classList.toggle('has-draft', draft);
    b.classList.toggle('hidden', !inVibe || !cur);
    const t = !cur ? '' : auFlow ? '<span>making a script</span>Back to gen →' : draft ? '<span>a draft</span>Back to gen →' : cur.script?.points?.length ? 'change it in gen →' : '<span>no script</span>Make a script →';
    if (b.dataset.h !== t) { b.dataset.h = t; b.innerHTML = t; b.classList.toggle('np-make', t.includes('<')); }
}
function slTick() {
    const say = $('#nowplaying .np-do'), w = npDo(); if (say && say.textContent !== w) say.textContent = w;   // (1.83.0: Watching · Making a script for)
    slVibe(); slTabLocks(); gmChip(); swSync(); slMini(); slQuiet();
    if (!slOn()) return;
    slStage(); slHead(); slFun(); slSvLabel(); slDefaults(); glFoot(); htPlace(); olTick();
    const b = $('#np-another'); if (b) b.classList.toggle('hidden', !cur || !npPlays?.() || !$('#gpick').classList.contains('hidden'));
}
function bindSlim() {
    const st = $('#fun-studio'); if (!st) return;
    st.classList.add('slim');
    // the head and Fun's cards, on top of the column
    const head = document.createElement('div'); head.className = 'gs-head hidden'; head.id = 'gs-head';
    const fun = document.createElement('div'); fun.className = 'gs-fun hidden'; fun.id = 'gs-fun';
    fun.innerHTML = `<section class="pcard gl-sec" data-card="fun-made">${glHead('Plays as made', '', 'handmade')}<p>Nothing to make, nothing to export. The library stays open.</p>
        <div class="au-sl gs-str"><div class="top"><span data-help="How strong your toy plays it, right now: the same as − and + next to the video. The funscript itself stays as it was made.">Strength now</span><b id="gs-str-v">100 %</b></div><input type="range" class="rng acc" id="gs-str" min="10" max="150" step="10" value="100" aria-label="Strength now"></div></section>
        <section class="pcard gl-sec gs-fix" data-card="fun-fix">${glHead('Doesn’t fit your vibrator?')}<div id="gs-fx-what"></div><p>Fix makes one for a vibrator from it. The handmade script stays.</p><button class="s-btn" id="gs-fixit">Fix it →</button></section>`;
    const empty = document.createElement('div'); empty.className = 'gs-empty'; empty.id = 'gs-empty';
    st.prepend(empty, head, fun);
    $('#gs-str').addEventListener('input', e => { const v = $('#gs-str-v'); if (v) v.textContent = e.target.value + ' %'; invoke('live_gain', { step: 0, set: +e.target.value / 100 }).then(g => { liveGainNow = g; liveDraw(); }).catch(() => {}); });
    $('#gs-str').addEventListener('change', e => e.target.blur());
    head.addEventListener('click', e => {
        const b = e.target.closest('.gs-toy'); if (b && !b.disabled) setPickKind(b.dataset.k);
    });
    $('#gs-fixit').onclick = () => { if (typeof gpPick === 'function') gpPick('fix'); };   // (1.185.0: straight to Fix, like its card since 1.121.0)
    // every card folds by itself: a click on its header line
    st.addEventListener('click', e => {
        if (!slOn()) return;
        const h = e.target.closest('.pcard-h'); if (!h || e.target.closest('input, select, .s-switch')) return;
        const c = h.parentElement; if (!c || e.target.closest('.pin-b') || !slCards().includes(c)) return;
        e.stopPropagation(); e.preventDefault(); slToggle(c);
    }, true);
    // the bar under the tabs: another kind
    const nb = document.createElement('button'); nb.className = 's-btn s-btn-ghost np-another hidden'; nb.id = 'np-another';
    nb.innerHTML = '＋ new script'; nb.title = 'A new script for this clip. What you have stays';
    $('#np-copy')?.after(nb); nb.onclick = slAnother;
    // the script view's label
    const sv = $('#scriptview'); if (sv && !$('#sv-osd')) { const o = document.createElement('span'); o.className = 'sv-osd'; o.id = 'sv-osd'; sv.append(o); }
    if (sv && !$('#sv-none')) { const o = document.createElement('span'); o.className = 'sv-none'; o.id = 'sv-none'; sv.append(o); }
    $('#np-gen').onclick = () => show('fun'); $('#to-vibe').onclick = () => show('play');
    $('#bar')?.addEventListener('click', tbRattle, true);
    // gen and edit locked without a clip: the click goes to steamylib
    for (const v of ['fun', 'edit']) $(`.tab[data-view="${v}"]`)?.addEventListener('click', async e => {
        if (cur && v === 'edit' && typeof gpInFix === 'function' && gpInFix() && gpOpen()?.fresh) {   // (1.132.0: the foot's Edit it went into the edit tab)
            e.stopImmediatePropagation(); e.preventDefault(); if (await fxKeep()) { await vrBack(); enDirect(); } return;
        }
        if (cur) return;
        e.stopImmediatePropagation(); e.preventDefault(); show('lib'); toast('Pick a clip in the library first.');
    }, true);
    for (const ev of ['play', 'pause']) document.addEventListener(ev, e => { if (e.target === video()) slQuiet(); }, true);
    setInterval(slTick, 500); slTick();
}
