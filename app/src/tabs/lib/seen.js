'use strict';
/* 1.27.0 – a quick look at the whole library (Road No104 / No116, user: "let the AI run small parts of the calculation for the whole
   library … optional … a small part"). With the small AIs here, steamylib can look through every video once: one picture every 2 seconds
   through the small part finder (seen.rs, on the processor). Then the filters know what's shown, and a right-click jumps there.
   It only starts when you press the button, waits while a video plays or a script is made, and goes on after a restart. */
const SEEN = new Map();   // key → { n, p: { part: [picture …] } } (a picture is 2 s)
const SEEN_PARTS = [['breasts', 'Breasts'], ['ass', 'Ass'], ['vagina', 'Vagina'], ['penis', 'Penis'], ['anus', 'Anus']];
const SEEN_MUCH = [['', 'A moment'], ['10', 'A while'], ['30', 'A lot'], ['60', 'Most of it']];
let seenRunning = false, seenNow = null, seenHalt = false, seenWhy = '';
const seenOn = () => !aiHidden() && (AI_READY || aiOk());
const seenWant = () => { try { return localStorage.getItem('st-seen-run') === '1'; } catch (_) { return false; } };
const seenNew = () => { try { return localStorage.getItem('st-seen-new') === '1'; } catch (_) { return false; } };
const seenTodo = () => lib.filter(r => !r.hidden && r.video_path && !SEEN.has(r.key));
/** how much of it shows that part (0 … 100), or -1 when it wasn't looked at */
function seenPct(r, part) { const s = SEEN.get(r.key); if (!s) return -1; return s.n ? 100 * (s.p[part]?.length || 0) / s.n : 0; }
function seenHit(r, f = libF) {
    if (!f.shown || !seenOn()) return true;
    const v = seenPct(r, f.shown); if (v < 0) return false;
    return f.much ? v >= +f.much : (SEEN.get(r.key).p[f.shown]?.length || 0) >= 1;
}
async function seenLoad() {
    if (!seenOn() || !T) return;
    const keys = lib.filter(r => !SEEN.has(r.key)).map(r => r.key); if (!keys.length) { seenGo(); return; }
    try { (await invoke('seen_all', { keys })).forEach((s, i) => { if (s) SEEN.set(keys[i], s); }); } catch (_) { return; }
    if (libF.shown) renderLibrary(); else if (libFiltersOpen()) renderLibFilters();
    seenGo();
}
/** 1.91.0 – the quick look's one line at the end of the filters: what it's for, then (a click) the question, then how far it is */
function seenLine() {
    if (!seenOn()) return '';
    const left = seenTodo(), todo = left.length, done = lib.filter(r => !r.hidden && SEEN.has(r.key)).length;
    if (seenRunning) return `<div class="nf-ai"><span class="grow">${seenWhy ? esc(seenWhy) : `AI looks: ${done} of ${done + todo}`}</span><button id="seen-stop">Stop</button></div><div class="seen-bar nf-bar"><i style="width:${Math.round(100 * done / Math.max(1, done + todo))}%"></i></div>`;
    if (!todo) return '';
    const mins = Math.max(1, Math.round(left.reduce((a, r) => a + (r.duration || 60), 0) / 45 / 60));
    return `<div class="nf-ai"><button id="seen-ask" aria-expanded="${nfAsk}">${done ? `${plural(todo, 'video')} not looked at yet…` : 'Filter by what’s shown…'}</button></div>`
        + (nfAsk ? `<div class="nf-ask"><span>The AI looks through ${done ? 'the rest' : 'your library once'}, on your PC. About ${mins < 60 ? mins + ' min' : (mins / 60).toFixed(1) + ' h'}. It waits while you watch.</span><button class="s-btn" id="seen-go">Look through ${done ? 'the rest' : 'my library'}</button><label class="s-switch${seenNew() ? ' s-on' : ''}" id="seen-new"><i></i>New videos too</label></div>` : '');
}
function seenBind() {
    $('#seen-ask') && ($('#seen-ask').onclick = () => { nfAsk = !nfAsk; renderLibFilters(); if (nfAsk) $('#seen-go')?.scrollIntoView({ block: 'nearest' }); });
    $('#seen-go') && ($('#seen-go').onclick = () => { nfAsk = false; try { localStorage.setItem('st-seen-run', '1'); } catch (_) {} seenGo(true); });
    $('#seen-stop') && ($('#seen-stop').onclick = () => { seenHalt = true; try { localStorage.removeItem('st-seen-run'); } catch (_) {} invoke('seen_stop').catch(() => {}); });
    $('#seen-new') && ($('#seen-new').onclick = e => { e.preventDefault(); const on = !seenNew(); try { localStorage.setItem('st-seen-new', on ? '1' : '0'); } catch (_) {} renderLibFilters(); if (on) seenGo(); });
}
/** what has to wait for it: a video playing, a script being made, the queues, steamy4k */
function seenBusy() {
    if (cur && !video().paused) return 'Waits while a video plays';
    if (typeof auFlow !== 'undefined' && auFlow) return 'Waits while a script is made';
    if (lqRun) return 'Waits for the steamyscript queue';
    if (typeof k4Run !== 'undefined' && k4Run) return 'Waits for upscale';
    return '';
}
async function seenGo(asked = false) {
    if (asked) seenHalt = false;
    if (seenRunning || seenHalt || !seenOn() || !T) return;
    if (!asked && !seenWant() && !seenNew()) return;
    if (!seenTodo().length) { if (asked) toast('Every video is looked at.'); return; }
    seenRunning = true; seenWhy = ''; renderLibFilters();
    let n = 0;
    try {
        while (!seenHalt && seenOn() && (seenWant() || seenNew())) {
            const why = seenBusy();
            if (why) { if (why !== seenWhy) { seenWhy = why; renderLibFilters(); } await new Promise(r => setTimeout(r, 2000)); continue; }
            if (seenWhy) { seenWhy = ''; renderLibFilters(); }
            const r = seenTodo()[0]; if (!r) break;
            seenNow = r.key;
            try { SEEN.set(r.key, await invoke('seen_look', { key: r.key, videoPath: r.video_path })); n++; }
            catch (e) {
                const m = String(e?.message || e);
                if (m === 'unavailable') { toast('The quick look needs the small AIs: Settings → Scripts → What they are.'); break; }
                if (m === 'stopped') { if (seenHalt) break; continue; }   // (stopped for a video: it starts this one again)
                SEEN.set(r.key, { n: 0, p: {} });   // (one it can't read: not again this time)
            }
            seenNow = null;
            if (n % 5 === 0 && libFiltersOpen()) renderLibFilters();
        }
    } finally {
        seenRunning = false; seenNow = null; seenWhy = '';
        if (!seenTodo().length) { try { localStorage.removeItem('st-seen-run'); } catch (_) {} if (n) toast('The quick look is done. Filters → What’s shown', 6000); }
        renderLibFilters(); if (libF.shown) renderLibrary();
    }
}
/** a video starts playing or the AI starts working: the quick look lets go at once (it starts that video again later) */
function seenPause() { if (seenNow) invoke('seen_stop').catch(() => {}); }
/** right-click on a tile: jump to where something is shown */
function seenMenu(r) {
    const s = SEEN.get(r.key); if (!seenOn() || !s?.n) return [];
    return SEEN_PARTS.filter(([k]) => s.p[k]?.length).map(([k, w]) => {
        // the first stretch that shows it for at least 4 seconds, else the first picture
        const v = s.p[k], i = v.findIndex((x, j) => v[j + 1] === x + 1) ; const at = Math.max(0, (v[i >= 0 ? i : 0]) * 2 - 1);
        return ['i-play', `Play from the ${w.toLowerCase()}`, () => openVideo({ id: r.id, at }), fmt(at)];
    });
}
// a video starts or a script gets made: it lets go of the video it's looking at within a second or two
setInterval(() => { if (seenNow && seenBusy()) seenPause(); }, 1500);
