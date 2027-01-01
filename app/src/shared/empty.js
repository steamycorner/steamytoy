'use strict';
/* the screens without a video: vibe, gen, edit, upscale (1.200.0, TODO 305) */
// The user, 2026-12-28: "why do those backgrounds still have a veeeeery old design when no video is selected?", then their pick on Fable's page: "A · Silk"
// (mockup/empty screens (2026-12-28)). The dots behind it are silk.js's (silkScan asks esHost): the same rest, the same stillness with Fewer animations.
// Here is only what stands in the middle: what helps next. A clip that can't be played writes its own words into #stage-msg (player.js, nopic.js): never touched.
const ES_AT = { fun: '#stage-msg', edit: '#ed-none', k4: '#k4-none' };
/** the empty screen you're looking at, or null (cheap: no sizes) */
function esHost() { const v = document.querySelector('.view.on')?.id.slice(2), h = ES_AT[v] && $(ES_AT[v]); return h && !h.classList.contains('hidden') ? h : null; }
const ES_SAY = {
    vibe: { h: ['Pick', 'a clip'], say: 'It plays here, with its script if it has one.', drop: 1 },
    fun: { h: ['Make', 'a script'], say: 'Pick the clip it is for. Beat, Hero and Fix come next.', drop: 1 },
    edit: { h: ['Open', 'a script'], say: 'edit works on the script of the clip that’s open.' },
    k4: { h: ['Add', 'a clip'], say: 'It plays here, before and after side by side.' },
    first: { h: ['Add', 'your videos'], say: 'Show steamytoy the folder they’re in. Nothing is moved, nothing is uploaded.', btn: ['add', 'Add a folder'] },
};
/** the one clip that helps next: [row, label, line under the name, button, what a click does, how far it was watched]; null = no card */
function esNext(at) {
    const all = lib.filter(r => !r.hidden), last = l => l.sort((a, b) => b.last_played - a.last_played)[0];
    if (at === 'vibe') { const r = last(all.filter(halfWatched)); return r && [r, 'Pick up again', `${fmt(Math.max(0, r.duration - r.last_pos))} left`, '▶ Play on', 'play', r.last_pos / r.duration * 100]; }
    if (at === 'fun') { const r = last(all.filter(r => r.last_played > 0 && !r.auto && !nvD.has(r.key))); return r && [r, 'You watched it last', 'no script made yet', 'Make one', 'make']; }
    if (at === 'edit') {
        const d = exAll.filter(d => d.video && !d.exported && !d.just && all.some(r => r.key === d.key)).sort((a, b) => b.made - a.made)[0]; if (!d) return null;
        const [nm, col] = exK(d); return [all.find(r => r.key === d.key), 'Your newest draft', `<b class="es-kind" style="--k:${col}">${nm}</b>${exMade(d.made)}`, 'Open it', 'edit'];
    }
    return null;
}
/** fills the empty screen that's shown; touches the page only when something changed */
function esSync() {
    const host = esHost(); if (!host) return;
    if (libLoaded && !(host.id === 'stage-msg' && cur)) {
        const v = document.querySelector('.view.on').id.slice(2), at = v === 'fun' && inVibe ? 'vibe' : v, own = ES_SAY[at], d = !lib.length ? { ...ES_SAY.first, drop: own.drop } : own, n = lib.length ? esNext(at) : null, b = d.btn || ['lib', 'Open the library'];
        const card = !n ? '' : `<button class="es-card" data-es="${n[4]}" data-id="${n[0].id}"><span class="hm-th es-th" style="--czf:${czHas('pictures') ? czFor(112, 70).replace(/"/g, '') : 'none'}">${n[0].thumb_path ? `<img src="${fileSrc(n[0].thumb_path)}" alt="" draggable="false">` : ''}${n[5] ? `<span class="es-bar"><b style="width:${Math.round(n[5])}%"></b></span>` : ''}</span>`
            + `<span class="es-tx"><small class="s-label">${n[1]}</small><span class="es-n cz">${esc(n[0].name)}</span><small class="es-sub">${n[2]}</small></span><span class="es-go">${n[3]}</span></button>`;
        const html = `<div class="es-in"><h2 class="es-h"><em>${d.h[0]}</em> ${d.h[1]}</h2><p class="es-say">${d.say}</p>${card}<div class="es-btns"><button class="s-btn${n ? '' : ' s-btn-primary'}" data-es="${b[0]}">${b[1]}</button></div>${d.drop ? `<div class="es-hint">${icon('i-film')}or drop a video here</div>` : ''}</div>`
            + (d.drop ? '<div class="es-drop"><h2 class="es-h"><em>Drop</em> it</h2><p class="es-say">It opens here. A funscript with the same name comes along.</p></div>' : '');
        if (host._es !== html || !host.querySelector('.es-in')) { host._es = html; host.innerHTML = html; host.onclick = esClick; }
    }
    if (!SILK.scanT) silkScan();
}
async function esClick(e) {
    const b = e.target.closest('[data-es]'); if (!b) return; e.stopPropagation();
    const a = b.dataset.es, id = +b.dataset.id;
    if (a === 'play') openVideo({ id, autoplay: true });
    else if (a === 'make') openVideo({ id, to: 'fun' });
    else if (a === 'edit') { if (await openVideo({ id, stay: true })) show('edit'); }
    else if (a === 'add') addFolder();
    else if (a === 'gen') show(cur ? 'fun' : 'lib');   // (gen is locked until a clip is picked)
    else show('lib');
}
setInterval(() => { if (!document.hidden) esSync(); }, 500);
