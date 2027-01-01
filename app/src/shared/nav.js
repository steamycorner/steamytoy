'use strict';
/* getting around: the tabs and what they lock, one question over everything, sizes in words */

// ---- 1.17.0: one question over everything. cards = [[answer, name, text, small line, class]], btns = [[answer, words, big]].
// Esc or a click next to it = '' (no answer). 1.184.0: a button with 'far' as its fourth word stands on the left in quiet red, away from the others
let askOk = null;
function askPop({ title, body = '', cards = [], btns = [], note = '', warn = false }) {
    askDone('');
    $('#ask-title').textContent = title; $('#ask-body').innerHTML = body; $('#ask-note').textContent = note; $('#ask-pop').classList.toggle('warn', warn);
    $('#ask-pick').innerHTML = cards.map(([v, n, t, s, c]) => `<button data-v="${v}" class="${c || ''}"><b>${n}</b><span>${t}</span><em>${s}</em></button>`).join('');
    const b1 = ([v, n, big, far]) => `<button class="s-btn ${far ? 'ask-bin' : big ? 's-btn-primary' : 's-btn-ghost'}" data-v="${v}">${n}</button>`, far = btns.filter(b => b[3]);
    $('#ask-btns').innerHTML = btns.filter(b => !b[3]).map(b1).join(''); $('#ask-far').innerHTML = far.map(b1).join(''); $('#ask-pop').classList.toggle('has-far', !!far.length);
    $('#ask-pop').classList.add('on');
    $$('#ask-pop [data-v]').forEach(b => b.onclick = () => askDone(b.dataset.v));
    $('#ask-pop').onclick = e => { if (e.target.id === 'ask-pop') askDone(''); };
    // (bug hunt F43) the focus goes to the answer that changes nothing ("Cancel", "Keep it"), when there is one: before, it sat
    // on the filled button, which in a delete question is Delete, so Enter or Space (the play key) deleted
    ($('#ask-btns [data-v=""]') || $('#ask-btns .s-btn-primary, #ask-pick button'))?.focus();
    return new Promise(res => { askOk = res; });
}
/** (bug hunt F58, U2) one question before drafts go for good from a single click. true = delete them */
async function askDrafts(n, what = 'draft', away = false) {
    if (away) return await askPop({ title: n > 1 ? `Throw both ${what}s away?` : `Throw this ${what} away?`, body: `<p>${n > 1 ? 'One for each toy, made together, never exported.' : 'It was never exported.'} ${cur?.realPath ? 'Your own funscript and the video stay.' : 'The video stays.'}</p>`, btns: [['', n > 1 ? 'Keep them' : 'Keep it', 1], ['yes', n > 1 ? 'Throw both away' : 'Throw it away', 0, 'far']] }) === 'yes';   // (1.184.0: in gen, with an Undo after it)
    const v = await askPop({ title: n > 1 ? `Delete ${n} drafts?` : `Delete this ${what}?`, warn: true,
        body: `<p>${n > 1 ? 'They were' : 'It was'} never exported, so ${n > 1 ? 'they are' : 'it is'} <b>gone for good</b>. The video${n > 1 ? 's stay' : ' stays'}.</p>`,
        btns: [['', n > 1 ? 'Keep them' : 'Keep it'], ['yes', n > 1 ? `Delete ${n} drafts` : 'Delete it']] });
    return v === 'yes';
}
function askDone(v) { $('#ask-pop').classList.remove('on'); const f = askOk; askOk = null; f?.(v); }

/** a download's time left: minutes, over 1 ½ hours in hours */
const dlLeft = s => s < 90 * 60 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0).replace('.0', '')} hours`;
const gb = b => b >= 1e9 ? `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;

/** 1.82.0 the path in the top bar (the user's pick A): the small square in the script's colour sits at the step where your clip
 *  stands – the tab you're on, gen while a script is made or ready there, edit while a change isn't saved; none = it's only watched.
 *  It lies in the tab's own padding, so nothing beside it moves. (Before, since 1.4.1: a chip that stayed on gen) */
function tbAt() {
    const on = v => $(`.tab[data-view="${v}"]`)?.classList.contains('on');
    if (!cur) return '';
    return ['fun', 'edit'].find(on) || (auFlow || (typeof gpOpen === 'function' && gpOpen()) || $('#tab-gen-prog')?.classList.contains('done') ? 'fun'
        : typeof ed !== 'undefined' && ed.dirty ? 'edit' : '');
}
/** a tab with a lock says why */
function tbLock(v, cls, on, why) {
    const t = $(`.tab[data-view="${v}"]`); if (!t || t.classList.contains(cls) === on) return;
    t.classList.toggle(cls, on); t.dataset.say ??= t.dataset.tip || ''; t.dataset.tip = on ? why : t.dataset.say;
    t.classList.toggle('has-lock', on); t.classList.toggle('lk-off', !on); t.classList.toggle('lk-new', on);   // (1.83.0 the padlock drops in; unlocked, it springs open and falls off)
    clearTimeout(t.lkT); t.lkT = setTimeout(() => t.classList.remove('lk-off', 'lk-new'), 540);
}
/** 1.83.0 a click on a locked tab: its padlock rattles (what the click says or asks stays as it is) */
function tbRattle(e) {
    const k = e.target.closest?.('.tab.has-lock')?.querySelector('.lk'); if (!k || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    k.animate([0, -20, 20, -16, 14, -8, 5, 0].map(d => ({ transform: `rotate(${d}deg)` })), { duration: 420 });
}
function gmChip() {
    let c = $('#gm-chip'); if (!c) { c = document.createElement('i'); c.id = 'gm-chip'; c.className = 'gm-chip'; }
    const at = tbAt(), tab = at && $(`.tab[data-view="${at}"]`);
    if (!tab) c.remove(); else if (c.parentElement !== tab) tab.prepend(c);
}

/** 1.66.3: steamyhero's tab is hidden for now (its button has .hidden in index.html; its code and projects stay) */
const heroHidden = () => !!$('.tab[data-view="hero"]')?.classList.contains('hidden');
/** 1.78.0 the new vibe tab (the user, 2026-12-12: "just be the player and mini lib part of gen … you can just enjoy the videos with or
 *  without a script"): the same page and player as steamygen ('fun'), without its sidebar and cards, with the mini steamylib. Switching
 *  between the two never interrupts the clip. ('vibe' is still the old steamyvibe page, reached from steamyhome.) */
let inVibe = false;
/** 1.83.0 the plate jolts once on the tab you arrive in. The class goes when the mouse isn't on it any more, else the hover's own jolt would follow */
function tbArrive(was) {
    const t = $('.tab.on'); if (!t || t === was) return;
    was?.classList.remove('arr'); t.classList.add('arr');
    const off = () => t.classList.remove('arr');
    setTimeout(() => { if (t.matches(':hover')) t.addEventListener('pointerleave', off, { once: true }); else off(); }, 400);
}
function show(v) {
    if (v === 'export') { exPopOpen(); return; }   // (1.122.0, TODO 136: export is a button with a popup; 1.210.0: only that)
    if (typeof gpHolds === 'function' && gpHolds(v)) return;   // (1.80.1: a script made here waits for Export or Cancel first)
    if (typeof enHolds === 'function' && enHolds(v)) return;   // (1.166.0: changes in edit are saved or thrown away first)
    if (vrOld && v !== 'fun') { vrBack().then(() => { vrOff(); show(v); }); return; }   // (1.81.0: the new one plays again first)
    if (v === 'hero' && heroHidden()) v = 'home';   // (1.66.3, the user: "Let us hide steamyhero in the tabs for now": "The last tab" or an old link lands on steamyvibe)
    const more = v === 'connect'; if (more) v = 'vibe';
    const toFix = v === 'fix'; if (toFix) v = 'fun';   // (1.45.0: steamyfix is steamygen's third way now, Fix)   // ('connect': Toys & connection, inside steamyvibe)
    const watch = v === 'play'; if (watch) v = 'fun';
    const from = inVibe ? 'play' : document.querySelector('.view.on')?.id?.slice(2), tabV = watch ? 'play' : v;
    if (from === 'lib' && v !== 'lib') ltLeave();   // (1.177.0: the library stays where you left it)
    if (v === 'vibe') toyMore(more);
    if (v === 'fun') setTimeout(lqGen, 0);
    const tabWas = $('.tab.on');
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.view === tabV || (v === 'vibe' && b.dataset.view === 'home')));   // (1.70.0: steamyvibe is part of home)
    tbArrive(tabWas); tabsRoom(true);
    $$('.view').forEach(m => m.classList.toggle('on', m.id === 'v-' + v));
    $('#v-fun').classList.toggle('is-vibe', watch);
    if (inVibe !== watch) { inVibe = watch; if (!watch) vcPlace(); setReveal(revealOn(), false); setMiniLib(mlWant(), false); }
    if (typeof plPill === 'function') plPill();   // (1.129.0: outside vibe the pill says the playlist waits there)
    if (watch) gpHide();   // (no cards in vibe)
    steamSync();   // (1.79.0: only in steamygen's player)
    aiViewSync();   // (the AI view is gen's)
    // 1.30.0 steamyhome: its NEW marks and the tabs' dots; the last tab, for Settings → Look → steamytoy opens on → The last tab
    if (typeof hmLeft === 'function') hmLeft(from, tabV);
    if (v === 'home') renderHome(); else { try { localStorage.setItem('st-last-tab', tabV); } catch (_) {} }
    { const tp = $('#tab-gen-prog'), tb = $('.tab[data-view="fun"]');   // (1.3.7) the making badge: only away from steamygen
      if (tp && tb && !tp.classList.contains('done')) { const making = !!auFlow; tp.classList.toggle('hidden', !making || !tp.textContent); tb.classList.toggle('making', making); } }   // (1.3.22: also on the tab itself)
    if (v === 'fun' && typeof renderKind === 'function') renderKind();
    if (v === 'lib') { renderLibrary(); video().pause(); }   // (1.6.0: the video, and the toy with it, stops while you look through steamylib)
    esSync();   // (1.200.0: the empty screen says what helps on this tab)
    if (v === 'fun') requestAnimationFrame(drawHeat);
    if (v === 'vibe') requestAnimationFrame(drawSed);
    if (v !== 'fun' && genFix) fxRestore();   // (1.45.0: away from steamygen, what played before Fix comes back)
    // 05 steamyedit borrows the video (and the steamyhelper) while it's open
    if (typeof edEnter === 'function') { if (v === 'edit') edEnter(); else edLeave(); }
    // 06 steamy4k borrows the whole player (the picture, the script view, the controls) – after steamyedit gave it back
    if (typeof k4Enter === 'function') { if (v === 'k4') k4Enter(); else k4Leave(); }
    // 06 steamyhero (1.53.0): its song stops when you leave
    if (typeof heroEnter === 'function') { if (v === 'hero') heroEnter(); else heroLeave(); }
    // (1.66.6: Fix stays on only for the video it was on; another video opens without it)
    if (v === 'fun' && (toFix || genFix && typeof fx !== 'undefined' && fx.key === cur?.info.key)) setGenFix(true, toFix);
    else if (v === 'fun' && genFix) setGenFix(false);
    if (v === 'fun' && !watch && from !== 'fun' && cur?.opened && !gpStep && !(typeof hdEl !== 'undefined' && hdEl) && gpNeeded()) gpShow();   // (coming into gen: the four cards ask here. Not when gen shows itself again, as the making does)
    vcPlace();   // (1.88.0: vibe's column takes its buttons, after edit and 4k gave them back)
    if (v === 'fun') slTick();
    frWake(); hlpWake();   // (1.183.2: what is drawn with every picture rests while nobody sees it)
    if (typeof exTabSync === 'function') exTabSync();
}
