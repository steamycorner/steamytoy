'use strict';
// 1.88.0 (No167, the user's pick "side A", One list): gen's sidebar as one flat list – the head stays on top, the sections fold with one
// arrow on the right, the foot stays at the bottom. The controls are the same ones as before and stay where their code looks for them;
// this file only adds the fixed foot, what's behind its ⋯, and Fix's four sections. The look is list.css.
/** a section's header line: the name, its value, the arrow (drawn by list.css) */
const glHead = (t, id = '', sum = '') => `<button class="pcard-h"><span>${t}</span><em${id ? ` id="${id}"` : ''}>${sum}</em></button>`;
function glSec(key, title, sumId, ...nodes) {
    const s = document.createElement('section'); s.className = 'pcard gl-sec'; s.dataset.card = key; s.innerHTML = glHead(title, sumId);
    s.append(...nodes.filter(Boolean)); return s;
}
/** Fix: what it fits · what it found · what has nothing to fix · what your toy plays (then Your toy, which fix.js puts here) */
function glFix() {
    const gf = $('#gen-fix'); if (!gf || gf.querySelector('.gl-sec')) return;
    const none = document.createElement('div'); none.className = 'fx-list'; none.id = 'fx-list0';
    const bar = gf.querySelector('.fx-bar'), foot = gf.querySelector('.fx-foot'), top = gf.querySelector('.fx-top');
    gf.querySelectorAll(':scope > .fx-h').forEach(x => x.remove());
    const fits = glSec('fx-fits', 'Fits a stroker funscript', 'fx-way-sum', $('#fx-thrust-f'));
    gf.prepend(fits, glSec('fx-found', 'Fix checked this script', 'fx-found-s', $('#fx-list')), glSec('fx-clean', 'Nothing to fix', 'fx-clean-s', none), glSec('fx-plays', 'Your toy plays', 'fx-plays-s', bar, foot));
    top?.classList.add('hidden');
}
/** the foot: a draft = Cancel · Edit it · Export →, a saved script = ↶ Undo · this video saves itself; ⋯ = its file, the default, start over, delete */
function glFoot() {
    const f = $('#gl-foot'), st = $('#fun-studio'); if (!f || !st) return;
    const work = st.classList.contains('sl-work'), off = st.classList.contains('sl-empty') || !cur;
    const fix = st.classList.contains('fix-on'), ctrl = $('#au-ctrl'), draft = !$('#gen-foot').classList.contains('hidden') && !work;
    const made = !off && !work && !fix && !st.classList.contains('sl-fun') && !ctrl.classList.contains('hidden');
    const undo = $('#au-undo'), home = draft ? $('#gl-menu') : $('#gl-auto');
    if (undo.parentNode !== home) home.prepend(undo);
    f.classList.toggle('hidden', off || !(draft || made || work)); f.classList.toggle('work', work);   // (1.88.1: while one is made the draft's buttons wait, they lay over Cancel)
    $('#gl-auto').classList.toggle('hidden', draft || !made); $('#gl-dots').classList.toggle('hidden', !made); $('#gl-work').classList.toggle('hidden', !work);
    $('#gl-cancel').disabled = !!$('#stage-busy-x')?.classList.contains('hidden');
    // (an edited copy, or the one from before plays: what changes the script rests, like the settings)
    const rest = !!ctrl.inert || !!vrOld; for (const x of [undo, $('#gl-more')]) if (x.inert !== rest) x.inert = rest;
    if (!made) glMenu(false);
}
function glMenu(on) { const m = $('#gl-menu'); if (!m || m.classList.contains('hidden') === !on) return; m.classList.toggle('hidden', !on); $('#gl-dots').setAttribute('aria-expanded', on); $('#gl-dots').classList.toggle('on', on); }
/** (1.150.2, the user: "please dont hide anything with more") every fold in gen's sidebar stays open, without its More line */
function glMore() { for (const d of $$('#fun-studio details')) { if (!d.open) d.open = true; d.classList.add('no-fold'); } }
function bindList() {
    const st = $('#fun-studio'), gen = $('#gen-foot'); if (!st || !gen || $('#gl-foot')) return;
    const f = document.createElement('div'); f.className = 'gl-foot hidden'; f.id = 'gl-foot';
    f.innerHTML = `<div class="gl-auto" id="gl-auto"></div><div class="gl-auto hidden" id="gl-work"><small>being made</small><span class="grow"></span><button class="s-btn s-btn-ghost" id="gl-cancel">Cancel</button></div>
        <button class="s-btn s-btn-ghost gl-dots" id="gl-dots" aria-expanded="false" aria-label="File name, start over, delete" title="File name, start over, delete"><svg class="i"><use href="#i-more"/></svg></button>
        <div class="gl-menu hidden" id="gl-menu"></div>`;
    st.append(f); f.prepend(gen);
    document.body.append($('#gl-menu'));   // (1.132.0, TODO 185: the foot's buttons live in the bar's strip now, its ⋯ opens this menu under the strip's ⋯)
    $('#gl-auto').append($('#au-undo'), st.querySelector('.note-saves'));
    const more = st.querySelector('.au-adv > .stack'); more.id = 'gl-more'; $('#gl-menu').append(more);
    st.querySelector('.au-adv')?.remove(); st.querySelector('.au-foot')?.remove();
    $('#gl-dots').onclick = () => glMenu($('#gl-menu').classList.contains('hidden'));
    $('#gl-cancel').onclick = () => $('#stage-busy-x')?.click();
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#gl-menu, #gl-dots, .tm-gm, .modal')) glMenu(false); }, true);
    $('#gl-menu').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); glMenu(false); } });
    f.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#gl-menu').classList.contains('hidden')) { e.stopPropagation(); glMenu(false); $('#gl-dots').focus(); } });
    $('#gl-menu').addEventListener('click', e => { if (e.target.closest('button')) glMenu(false); });
    glMore();
}
