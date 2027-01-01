'use strict';
// 1.124.0 – the tab's own buttons, grown out of the tab you're in (TODO 137, idea 002; the user's pick 2 in `mockup/ideas (2026-12-18)`, tab 2:
// "but the things that are placed there need to be logical, for example in the mockup it says two times "edit" and Export and that doesnt
// make much sense"). Undo and redo for that tab first, then only what that tab does itself (never a step of the path: edit and export have
// their own tabs). Every button is always there, greyed when it can't do anything, so nothing jumps. When the bar has no room the strip
// becomes ≡ with the same list and its keys. Only library, gen and edit have one; vibe, home, export and upscale have nothing to undo.
const TBM_TABS = {
    lib: () => ({
        u: tbmLibCan, r: false, uk: 'Ctrl+Z',
        b: [['＋ Add a folder', true, '', () => addFolder()],
            [lqOpen() ? 'Close the queue' : 'Make scripts…', true, '', () => lqToggle()]],
    }),
    // (1.132.0, TODO 185, the user's picks in `mockup/top bar and export (2026-12-19)`: the sidebar's foot moves up here – Cancel and ⋯;
    //  "why is there two times edit? And set it for me should also not be there": the edit tab is the way to edit, (Set it for me was in Style, out since 1.168.1);
    //  Export is the one button left of the toy. '|' starts the next plate)
    fun: () => {
        const H = tbmGen(), np = $('#np-another'), gf = $('#gen-foot'), work = !$('#gl-work')?.classList.contains('hidden') && !!$('#gl-foot') && !$('#gl-foot').classList.contains('hidden');
        const draft = !!gf && !gf.classList.contains('hidden') && !work, dots = $('#gl-dots');
        return {
            u: H.pos > 0 && !tbmGenHeld(), r: H.pos < H.list.length - 1 && !tbmGenHeld(), uk: 'Ctrl+Z', rk: 'Ctrl+Y',
            b: [['＋ New script', !!np && !np.classList.contains('hidden') && !np.disabled, 'N', () => np?.click()], '|',
                // (1.186.0, TODO 252, the user: "all important buttons should be there, and cancel is of course hugely important")
                hdEl ? ['Cancel', true, '', () => hdEl?._cancel?.(), 'tm-can'] : [work ? 'Cancel' : 'Throw away', draft || (work && !$('#gl-cancel')?.disabled), '', () => (work ? $('#gl-cancel') : $('#gf-cancel'))?.click(), work ? '' : 'tm-away'],   /* (1.184.0, the user's pick 4: the plain word) */
                ['⋯', !!dots && !dots.classList.contains('hidden') && !dots.inert, '', b => glMenuAt(b), 'tm-i tm-gm', 'File name, start over, delete']],
        };
    },
    edit: () => ({
        u: !!ed?.undo?.length, r: !!ed?.redo?.length, uk: 'Ctrl+Z', rk: 'Ctrl+Y',
        b: [['Copy', !!ed?.sel?.size, 'Ctrl+C', () => edTool('copy')],   /* (1.132.0: one plate) */
            ['Paste', !!ed?.clip?.length, 'Ctrl+V', () => edTool('paste')],
            ['Delete', !!ed?.sel?.size, 'Del', () => edTool('delete')],
            ...(aiHidden() ? [] : [['Clean this part', (ed?.sel?.size || 0) > 1, '', () => edTool('clean')]])],   // (moved here from edit's tool row; Save stays beside Save as…)
    }),
};
let tbmAt = '', tbmLibOk = false, tbmBurger = false, tbmT = 0;
const tbmView = () => { const t = $('.bar .tab.on'); const v = t?.dataset.view; return v === 'fun' && typeof inVibe !== 'undefined' && inVibe ? '' : v || ''; };
function tbmLibCan() { return tbmLibOk; }
let tbmAsks = false, tbmAskAt = -1e9;   // (1.180.0: one question at a time; on a slow PC they waited in a row)
function tbmLibAsk() {
    if (tbmAsks) return; tbmAsks = true; tbmAskAt = performance.now();
    invoke('library_can_undo').then(ok => { if (ok !== tbmLibOk) { tbmLibOk = !!ok; tbmSync(); } }).catch(() => {}).finally(() => { tbmAsks = false; });
}
/** gen's own history: every state of the script's settings since it was opened (autoTune adds one, tbmGenStep walks it) */
let tbmGenH = { c: null, o: null, list: [], pos: 0, walk: false };
function tbmGen() {   // (a new clip or a new script starts a new history)
    if (tbmGenH.c !== cur || tbmGenH.o !== cur?.openAuto || !cur?.auto) tbmGenH = { c: cur, o: cur?.openAuto, list: cur?.auto ? [JSON.stringify(cur.openAuto || cur.auto)] : [], pos: 0, walk: false };
    return tbmGenH;
}
/** from autoTune, after every change */
function tbmGenPush() {
    const H = tbmGen(); if (!cur?.auto) return;
    if (H.walk) { H.walk = false; return; }
    const s = JSON.stringify(cur.auto); if (s === H.list[H.pos]) return;
    H.list.splice(H.pos + 1); H.list.push(s); if (H.list.length > 100) H.list.shift(); H.pos = H.list.length - 1; tbmSync();
}
const tbmGenHeld = () => !!(typeof auFlow !== 'undefined' && auFlow) || !!(typeof vrOld !== 'undefined' && vrOld);
function tbmGenStep(back) {
    // (bug hunt B31) not while a script is being made, and not while the one from before plays: it rewrote the new one behind both
    if (tbmGenHeld()) return;
    const H = tbmGen(), to = H.pos + (back ? -1 : 1); if (to < 0 || to >= H.list.length) return;
    H.pos = to; H.walk = true; cur.auto = JSON.parse(H.list[to]); cur.hdHist = [];
    toast(back ? 'Undone' : 'Done again'); autoTune(); tbmSync();
}
function tbmUndo(back = true) {
    const v = tbmView();
    if (v === 'lib') { if (back) libUndo(); }
    else if (v === 'fun') tbmGenStep(back);
    else if (v === 'edit') edUndo(back);
    setTimeout(tbmSync, 60);
}
/** draws (or only refreshes) the strip beside the tab you're in */
function tbmSync() {
    const v = tbmView(), T = TBM_TABS[v]?.(), tab = $('.bar .tab.on');
    let el = $('#tm');
    if (!T || !tab) { $('.bar')?.classList.remove('tm-fold'); el?.remove(); $$('.bar .tab.tm-joined').forEach(t => t.classList.remove('tm-joined')); tbmAt = ''; return; }
    const sig = v + '|' + T.b.map(b => b === '|' ? '/' : b[0]).join('|') + (v === 'fun' ? '|' + [$('#tab-gen-prog')?.classList.contains('hidden'), $('#hdr-toy')?.dataset.st, $('#xb')?.classList.contains('ex-lit')] : '');   // (1.184.0: what changes the bar's room: look again if the words fit)
    if (!el || tbmAt !== sig || el.previousElementSibling !== tab) {
        el?.remove(); $$('.bar .tab.tm-joined').forEach(t => t.classList.remove('tm-joined'));
        el = document.createElement('span'); el.id = 'tm'; el.className = 'tm';
        tab.after(el); tab.classList.add('tm-joined'); tbmAt = sig; tbmBurger = false; $('.bar').classList.remove('tm-fold'); tbmDraw(el, T, v);
        requestAnimationFrame(() => tbmFit(el, T, v));
    } else tbmState(el, T);
}
function tbmDraw(el, T, v) {
    // (1.132.0, the user's pick c "little plates": each group on its own dark tile, instead of the two little dots between them)
    const ur = `<span class="tm-g"><button class="tm-b tm-i" data-tm="u" aria-label="Undo">↶</button><button class="tm-b tm-i" data-tm="r" aria-label="Redo">↷</button></span>`;
    const plates = [[]]; T.b.forEach((b, i) => { if (b === '|') plates.push([]); else plates.at(-1).push(`<button class="tm-b${b[4] ? ' ' + b[4] : ''}" data-tm="${i}"${b[5] ? ` aria-label="${esc(b[5])}"` : ''}>${esc(b[0])}</button>`); });
    el.innerHTML = tbmBurger
        ? `${ur}<span class="tm-g"><button class="tm-b tm-i tm-bg" data-tm="menu" aria-label="More">≡</button></span>`
        : ur + plates.filter(x => x.length).map(x => `<span class="tm-g">${x.join('')}</span>`).join('');
    el.classList.toggle('burger', tbmBurger); el.dataset.v = v;
    tbmState(el, T);
}
function tbmState(el, T) {
    const u = typeof T.u === 'function' ? T.u() : T.u;
    el.querySelector('[data-tm="u"]').disabled = !u; el.querySelector('[data-tm="r"]').disabled = !T.r;
    T.b.forEach((b, i) => { if (b === '|') return; const x = el.querySelector(`[data-tm="${i}"]`); if (x) { x.disabled = !b[1]; if (x.textContent !== b[0]) x.textContent = b[0]; } });
    const m = $('#tm-pop'); if (m && !m.classList.contains('hidden')) tbmMenuFill(m, T);
}
/** (1.184.1) the box beside the toy (what drives it) stands there whole or not at all: the bigger Stop squeezed it in middle-sized windows */
function dvRoom() {
    const h = $('#hdr-drv'), t = $('#hdr-toy'); if (!h || !t?.clientWidth) return;
    h.classList.remove('dv-tight'); if (t.scrollWidth > t.clientWidth + 1) h.classList.add('dv-tight');
}
whenRead(() => { const t = $('#hdr-toy'); if (t) new ResizeObserver(() => requestAnimationFrame(dvRoom)).observe(t); });
/** no room in the bar: the buttons fold into ≡ (undo and redo stay) */
function tbmFit(el, T, v) {
    if (!el.isConnected) return;
    $('#hdr-drv')?.classList.remove('dv-tight');   // (measured with the box in its place, dvRoom puts it right again below)
    const full = (min = 24) => { const drag = $('#dragzone')?.getBoundingClientRect().width ?? 99, tabs = $('.bar .tabs'); return drag < min || !!tabs && tabs.scrollWidth > tabs.clientWidth + 1 || min < 24 && (t => !!t && t.scrollWidth > t.clientWidth + 1)($('#hdr-toy')); };   // (folded: what the toy plays may not be squeezed either)
    // (1.184.0, the user's pick 4: in gen "＋ New script" and "Throw away" stay readable; the toy's name folds to its green dot first, and Export says "Beat" for "this steamybeatscript")
    let tight = full(); const bar = $('.bar');
    if (tight && v === 'fun' && !tbmBurger) { bar.classList.add('tm-fold'); tight = full(12); if (tight) bar.classList.remove('tm-fold'); }
    if (tight !== tbmBurger) { tbmBurger = tight; tbmDraw(el, T, v); }
    dvRoom();
}
function tbmMenuFill(m, T) {
    const u = typeof T.u === 'function' ? T.u() : T.u;
    m.innerHTML = `<button data-tm="u"${u ? '' : ' disabled'}><span>Undo</span>${T.uk ? `<kbd>${T.uk}</kbd>` : ''}</button>`
        + `<button data-tm="r"${T.r ? '' : ' disabled'}><span>Redo</span>${T.rk ? `<kbd>${T.rk}</kbd>` : ''}</button><hr>`
        + T.b.map((b, i) => b === '|' ? '<hr>' : `<button data-tm="${i}"${b[1] ? '' : ' disabled'}><span>${esc(b[5] || b[0])}</span>${b[2] ? `<kbd>${b[2]}</kbd>` : ''}</button>`).join('');
}
function tbmMenu(btn) {
    let m = $('#tm-pop'); if (!m) { m = document.createElement('div'); m.id = 'tm-pop'; m.className = 'pop tm-pop hidden'; document.body.append(m); m.addEventListener('click', tbmClick); }
    if (!m.classList.contains('hidden')) { m.classList.add('hidden'); return; }
    const T = TBM_TABS[tbmView()]?.(); if (!T) return;
    closePops(); tbmMenuFill(m, T);
    const r = btn.getBoundingClientRect(); m.style.left = Math.min(r.left, innerWidth - 250) + 'px'; m.style.top = (r.bottom + 6) + 'px';
    m.classList.remove('hidden');
}
function tbmClick(e) {
    const b = e.target.closest('button[data-tm]'); if (!b || b.disabled) return;
    e.stopPropagation();
    const k = b.dataset.tm;
    if (k === 'menu') { tbmMenu(b); return; }
    $('#tm-pop')?.classList.add('hidden');
    if (k === 'u' || k === 'r') { tbmUndo(k === 'u'); return; }
    const T = TBM_TABS[tbmView()]?.(); T?.b[+k]?.[3]?.(b.closest('#tm') ? b : $('#tm [data-tm="menu"]') || b); setTimeout(tbmSync, 80);
}
/** 1.132.0 gen's ⋯ in the strip: the sidebar's old menu (file name, back to the default, start over, delete), under the button */
function glMenuAt(btn) {
    const m = $('#gl-menu'); if (!m) return;
    if (!m.classList.contains('hidden')) { glMenu(false); return; }
    glMenu(true); const r = btn.getBoundingClientRect();
    m.style.top = Math.round(r.bottom + 8) + 'px'; m.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))) + 'px';
}
/** 1.132.0 (the user: "What if we do a menu called "tools" for all kind of video tools. And then we a dropdown where we can select upscale and
 *  more things in the future?"): the tab "tools" drops this menu; upscale is its first tool */
const TOOLS = [['k4', 'upscale', 'sharper and bigger, up to 4K · the scripts come along']];
function toolsMenu(btn) {
    let m = $('#tools-pop');
    if (!m) {
        m = document.createElement('div'); m.id = 'tools-pop'; m.className = 'pop tools-pop hidden'; m.setAttribute('role', 'menu'); document.body.append(m);
        m.addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (!b) return; m.classList.add('hidden'); btn.classList.remove('menu-on'); show(b.dataset.tool); });
        document.addEventListener('pointerdown', e => { if (!m.classList.contains('hidden') && !e.target.closest('#tools-pop, .tb-tools')) { m.classList.add('hidden'); btn.classList.remove('menu-on'); } }, true);
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && !m.classList.contains('hidden')) { e.stopPropagation(); m.classList.add('hidden'); btn.classList.remove('menu-on'); } }, true);
    }
    if (!m.classList.contains('hidden')) { m.classList.add('hidden'); btn.classList.remove('menu-on'); return; }
    m.innerHTML = TOOLS.map(([v, n, t]) => `<button role="menuitem" data-tool="${v}"${$('.view.on')?.id === 'v-' + v ? ' class="on"' : ''}><b>${n}</b><span>${t}</span></button>`).join('') + '<p>more video tools later</p>';
    closePops?.(m); m.classList.remove('hidden'); btn.classList.add('menu-on');
    const r = btn.getBoundingClientRect(); m.style.top = Math.round(r.bottom + 8) + 'px'; m.style.left = Math.round(Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))) + 'px';
}
function bindTabMenu() {
    $('.bar .tb-tools')?.addEventListener('click', e => {   // (before the tabs' own click: the menu instead of the page)
        if (document.querySelector('.modal.on .s-window')) return;
        e.stopImmediatePropagation(); e.preventDefault(); toolsMenu(e.currentTarget);
    }, true);
    $('.bar .tabs')?.addEventListener('click', e => { if (e.target.closest('#tm')) { e.stopPropagation(); tbmClick(e); } }, true);
    document.addEventListener('pointerdown', e => { const m = $('#tm-pop'); if (m && !m.classList.contains('hidden') && !e.target.closest('#tm-pop, .tm-bg')) m.classList.add('hidden'); });
    addEventListener('resize', () => { clearTimeout(tbmT); tbmT = setTimeout(() => { tbmAt = ''; tbmSync(); }, 150); });
    // gen's Ctrl + Z / Ctrl + Y (lib and edit have theirs; in gen a bare Z is Rest, so this comes first)
    addEventListener('keydown', e => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || !/^[zy]$/i.test(e.key) || tbmView() !== 'fun') return;
        if (e.target?.matches?.('input:not([type=range]):not([type=checkbox]), select, textarea, [contenteditable]') || document.querySelector('.modal.on') || (typeof lkUp !== 'undefined' && lkUp)) return;
        e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) tbmGenStep(e.key.toLowerCase() === 'z' && !e.shiftKey);
    }, true);
    let was = '';
    setInterval(() => {
        const v = tbmView(); if (v === 'lib' && (was !== 'lib' || performance.now() - tbmAskAt > 3000)) tbmLibAsk();   // (1.183.2: every 3 s, and at once after a change)
        was = v;
        tbmSync();
    }, 700);
    tbmSync();
}
