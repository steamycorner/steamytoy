'use strict';
/* 04 steamygen Pro – the tab and its setup window, the AI view, what the AI saw, reading the whole video */

// ---- 0.30.0: one steamytoy again. steamygen (04) has two tabs: Classic (steamybeat as it always was – from the music,
// in seconds) and Pro (the local AI watches the video). Classic always comes first; a video whose steamyscript Pro made
// opens in Pro. Pro can be hidden completely (user: "some people are VERY ALLERGIC when it comes to the word AI").
let genMode = 'classic';
const proHidden = () => { try { return localStorage.getItem('st-pro-hidden') === '1'; } catch (_) { return false; } };
// (1.4.11) Pro counts as set up when its files are here – not only when this window remembers saying yes (user, after a
// fresh start that emptied the window's memory: "it keeps asking me this, I ALREADY HAVE IT")
let PRO_READY = false;
const proOk = () => { if (PRO_READY) return true; try { return localStorage.getItem('st-pro-ok') === '1'; } catch (_) { return false; } };
async function proReadyCheck() {
    try { PRO_READY = !!(await invoke('pro_ready')); } catch (_) {}
    if (PRO_READY) { try { localStorage.setItem('st-pro-ok', '1'); } catch (_) {} }
    return PRO_READY;
}
const isPro = () => genMode === 'pro' && !proHidden();
function bindGenMode() {
    $$('#gen-for [data-for-k]').forEach(b => b.onclick = () => setPickKind(b.dataset.forK));
    $$('#gen-mode [data-gm]').forEach(b => b.onclick = e => { if (e.target.closest('#gm-info')) return; setGenMode(b.dataset.gm); });
    $('#gm-info').onclick = e => { e.stopPropagation(); openProPop(); };
    $('#pp-stay').onclick = () => proGo('stay');
    $('#gq-go').onclick = () => { if (proDl?.state === 'running' || lqWant()) { openProPop(); return; } show('lib'); lqToggle(true); };
    $('#pp-hide').onclick = () => {
        try { localStorage.setItem('st-pro-hidden', '1'); } catch (_) {}
        closeProPop(); setGenMode('classic'); applyProHidden(); lqClassic();
        toast('Pro is hidden – no AI anywhere. Settings → Playback brings it back.', 6000);
    };
    $('#pp-go').onclick = () => proGo($('#pp-go').dataset.act);
    $('#pp-anyway').onclick = () => proGo('download');
    $('#pp-stop').onclick = () => invoke('pro_models_stop').catch(() => {});
    listen('pro-models', p => { proDl = p; if (p.state !== 'running') { proAfterDownload(p); const t = aiTracksFn?.(); if (t && !t.hands) t.asked = false; } renderProPop(); proTabNote(); });
    listen('pro-speed', x => { proSpeedPct = Math.round(x * 100); renderProPop(); });
    $('#pro-pop').addEventListener('click', e => { if (e.target.id === 'pro-pop') closeProPop(); });
    const sw = $('#set-pro-show');
    if (sw) sw.onclick = e => {
        e.preventDefault();
        const hide = !proHidden();
        try { localStorage.setItem('st-pro-hidden', hide ? '1' : '0'); } catch (_) {}
        if (hide) setGenMode('classic');
        applyProHidden();
    };
    bindTurnOn();
    applyProHidden();
    // the tab you picked last time (Classic for everyone who never picked Pro)
    let last = 'classic'; try { last = localStorage.getItem('st-gen-mode') || 'classic'; } catch (_) {}
    if (last === 'pro' && proOk() && !proHidden()) setGenMode('pro', true);
    else { setupGenFlow('classic'); gmChip(); }   // (1.4.1: Classic in its own column too)
    proReadyCheck().then(ok => { if (ok && last === 'pro' && !proHidden() && genMode !== 'pro') setGenMode('pro', true); });
    // the sound behind the script (steamygen's script view)
    $('#sv-wave').onclick = () => { svWave = !svWave; try { localStorage.setItem('st-sv-wave', svWave ? '1' : '0'); } catch (_) {} svWaveBtn(); if (svWave) svWaveLoad(); };
    svWaveBtn();
}
/** Pro hidden: no tab, no AI view, no AI words – steamytoy as it was before Pro */
function applyProHidden() {
    const hid = proHidden();
    document.getElementById('app')?.classList.toggle('pro-hidden', hid);
    aiViewSync();
    $('#set-pro-show')?.classList.toggle('s-on', !hid);
    $('#set-turn')?.classList.toggle('hidden', hid);
}
/** Classic ↔ Pro. Pro asks first (the pop-up) until it's set up; `quiet`: no pop-up (a video Pro made, "Use Pro") */
function setGenMode(m, quiet = false) {
    if (m === 'pro' && !quiet && !proHidden() && S && !S.turn_on) { openTurnOn(() => setGenMode(m)); return; }   // (1.16.0) asked once, before the download
    if (m === 'pro' && (proHidden() || (!quiet && !proOk()))) { if (!proHidden()) openProPop(); return; }
    genMode = m === 'pro' ? 'pro' : 'classic';
    try { localStorage.setItem('st-gen-mode', genMode); } catch (_) {}   // (1.0.0: the choice sticks – the next video, the next start)
    if (genMode === 'pro') { setupGenFlow('pro'); const sm = $('#gn-sum'); if (sm) sm.textContent = genSummary(); } else { leaveGenFlow(); setupGenFlow('classic'); }
    aiViewSync(); gmChip();
    $$('#gen-mode [data-gm]').forEach(b => b.classList.toggle('on', b.dataset.gm === genMode));
    if ($('#v-fun').classList.contains('on')) show('fun'); else { $('#v-fun').dataset.kind = isPro() ? 'gen' : 'beat'; renderKind?.(); }
    b2Tab(localStorage.getItem('st-b2-tab') || 'feel', false);
    if (cur) { renderAuto?.(); renderGen?.(cur.auto); }
    // (1.4.10) the video has this tab's kind too: it plays now (the tab and what plays always match)
    const want = genMode === 'pro' ? 'pro' : 'classic';
    if (cur && !auFlow && cur.playing && cur.playing !== 'fun' && cur.playing !== want && (cur.alts || []).includes(want)) chooseScript(want);
}
/** 1.4.1 – which script maker is picked, seen from everywhere (user: "It needs to be clear what script creator is selected
 *  at all times, even when you are not in the tab"): a chip on steamygen's tab at the top and a word on the folded rail */
function gmChip() {
    const tab = $('.tab[data-view="fun"]'); if (!tab) return;
    let c = $('#gm-chip'); if (!c) { c = document.createElement('span'); c.id = 'gm-chip'; c.className = 'gm-chip'; tab.querySelector('.i.lock') ? tab.querySelector('.i.lock').before(c) : tab.append(c); }
    const pro = genMode === 'pro' && !proHidden();
    c.className = 'gm-chip ' + (pro ? 'pro' : 'classic'); c.textContent = pro ? 'PRO' : 'Classic';
    c.title = pro ? 'steamygen makes steamyproscripts – a local AI watches the video' : 'steamygen makes steamyscripts from the music – no AI';
    let r = $('#gm-rail'); if (!r) { r = document.createElement('span'); r.id = 'gm-rail'; $('#b2-rail')?.prepend(r); }
    if (r) { r.className = 'gm-rail ' + (pro ? 'pro' : 'classic'); r.textContent = pro ? 'PRO' : 'CLASSIC'; }
}
/** A video Pro made a steamyscript for opens in Pro; otherwise the tab you picked stays (user: "if someone has selected
 *  pro, it should also stick with pro when they open a new video") */
function syncGenMode(o) {
    if (o?.auto?.engine === 'gen' && proOk() && !proHidden() && genMode !== 'pro') setGenMode('pro', true);
    if (svWave) svWaveLoad();
}
// ---- 1.16.0: who turns you on (Road No114, mockup/turn-on.html). The AI sees everything and every movement is followed; this only
// says which body parts may make a script stronger. The rules are in taste.rs, it's in the settings (`turn_on`: the list of
// parts, none = everyone) and never in a script
const TURN = { women: ['vagina', 'breasts', 'ass'], men: ['penis', 'chest', 'ass'], everyone: ['vagina', 'breasts', 'penis', 'ass'] };
const TURN_WHO = [['women', 'Women', 'A woman’s body makes your toy stronger', '<circle cx="23" cy="10" r="7"/><path d="M23 17v11M18 23h10"/>'], ['men', 'Men', 'A man’s body makes your toy stronger', '<circle cx="20" cy="18" r="7"/><path d="M25 13l8-8M26 5h7v7"/>'], ['everyone', 'Everyone', 'Every body makes your toy stronger', '<circle cx="13" cy="10" r="7"/><path d="M13 17v11M8 23h10"/><circle cx="31" cy="18" r="7"/><path d="M36 13l7-7M37 6h6v6"/>']];
const TURN_PARTS = ['vagina', 'breasts', 'penis', 'chest', 'ass'];
const TURN_SAY = {
    women: '<b>A penis won’t make your toy stronger.</b> Your toy still follows the movement, so blowjobs and handjobs work as always.',
    men: '<b>Breasts and a vagina won’t make your toy stronger.</b> Your toy still follows the movement, so sex scenes work as always.',
    everyone: '<b>It doesn’t matter who it is.</b> Your toy gets stronger with every naked body.',
    '': '<b>Only the parts you picked make your toy stronger.</b> It still follows every movement.',
};
const turnList = () => S?.turn_on || TURN.everyone;
/** 'women' | 'men' | 'everyone' | '' (your own mix) */
const turnWho = (l = turnList()) => Object.keys(TURN).find(k => TURN[k].length === l.length && TURN[k].every(x => l.includes(x))) || '';
const turnName = () => TURN_WHO.find(w => w[0] === turnWho())?.[1] || 'Your own mix';
let turnPick = null, turnThen = null;
function setTurnOn(l) {
    const was = turnList(), now = TURN_PARTS.filter(x => l.includes(x));
    const on = (li, q) => li.includes(q === 'anus' ? 'ass' : q);
    S.turn_on = now; save();
    // the AI view's boxes follow (its menu still has them all)
    for (const q of ['vagina', 'breasts', 'penis', 'chest', 'ass', 'anus']) if (on(was, q) !== on(now, q)) aiO.parts[q] = on(now, q);
    storyCache = null; aiOSave(); renderTurnOn(); renderProPop(); if ($('#b2-ai')?.classList.contains('on')) renderAiTab();
}
function openTurnOn(then = null) {
    turnThen = then; turnPick = [...turnList()];
    $('#turn-fine').open = !turnWho();
    $('#turn-pop').classList.add('on'); renderTurnPop();
    $('#turn-pick .on, #turn-pick button')?.focus();
}
/** closed without Continue: the first time it's everyone (as it was before there was a question), later nothing changes */
function closeTurnOn(ok) {
    if (!$('#turn-pop').classList.contains('on')) return;
    $('#turn-pop').classList.remove('on');
    if (ok) setTurnOn(turnPick); else if (!S.turn_on) setTurnOn(TURN.everyone);
    const f = turnThen; turnThen = null; f?.();
}
function renderTurnPop() {
    const who = turnWho(turnPick);
    $('#turn-pick').innerHTML = TURN_WHO.map(([k, n, t, i]) => `<button data-k="${k}" class="${who === k ? 'on' : ''}" aria-pressed="${who === k}"><svg viewBox="0 0 46 30">${i}</svg><b>${n}</b><span>${t}</span></button>`).join('');
    $('#turn-say').innerHTML = TURN_SAY[who];
    $('#turn-own').textContent = who ? '' : 'your own mix';
    $('#turn-rows').innerHTML = TURN_PARTS.map(q => { const on = turnPick.includes(q); return `<div class="tn-row" style="--c:${AI_COL[q] || AI_MORE[q][1]}"><span>${q === 'ass' ? 'Ass and anus' : PART_NAME[q]}</span><div class="seg"><button data-q="${q}" data-v="1" class="${on ? 'on' : ''}" aria-pressed="${on}">Makes it stronger</button><button data-q="${q}" class="${on ? '' : 'on'}" aria-pressed="${!on}">Doesn’t matter</button></div></div>`; }).join('');
    $$('#turn-pick button').forEach(b => b.onclick = () => { turnPick = [...TURN[b.dataset.k]]; renderTurnPop(); $(`#turn-pick [data-k="${b.dataset.k}"]`).focus(); });
    $$('#turn-rows button').forEach(b => b.onclick = () => { const q = b.dataset.q; turnPick = b.dataset.v ? [...new Set([...turnPick, q])] : turnPick.filter(x => x !== q); renderTurnPop(); $(`#turn-rows [data-q="${q}"].on`).focus(); });
}
/** the row in Settings */
function renderTurnOn() {
    const el = $('#set-turn-seg'); if (!el || !S) return;
    const who = turnWho();
    el.innerHTML = TURN_WHO.map(([k, n]) => `<button data-k="${k}" class="${who === k ? 'on' : ''}">${n}</button>`).join('') + `<button data-k="" class="${who ? '' : 'on'}">${who ? 'Choose each part…' : 'Your own mix…'}</button>`;
    $$('button', el).forEach(b => b.onclick = () => b.dataset.k ? setTurnOn(TURN[b.dataset.k]) : (openTurnOn(), $('#turn-fine').open = true));
}
function bindTurnOn() {
    $('#turn-go').onclick = () => closeTurnOn(true);
    $('#turn-pop').addEventListener('click', e => { if (e.target.id === 'turn-pop') closeTurnOn(false); });
    renderTurnOn();
}
/** what the AI saw from a to b (ms) with only what counts for you: the same rules as `View::see` in taste.rs */
function turnSee(tok, p = null, a = 0, b = 0) {
    const l = turnList(), t = (tok || '').split('+').filter(Boolean), every = turnWho(l) === 'everyone';
    if (every) return t.filter(q => q !== 'chest');
    const has = q => t.includes(q), men = (l.includes('penis') || l.includes('chest')) && !l.includes('vagina') && !l.includes('breasts'), women = (l.includes('vagina') || l.includes('breasts')) && !l.includes('penis') && !l.includes('chest');
    const act = t.find(q => q[0] === '#')?.slice(1) || '', pair = /^(sex|oral|hand|ride|doggy|missionary|finish)$/.test(act), her = has('vagina') || has('breasts'), him = has('penis') || has('chest');
    const noAss = (men && her && !him) || (women && him && !her && !pair);
    let kept = false, gone = false, chest = false;
    let out = t.filter(q => {
        if (PART_W[q]) { const on = l.includes(q === 'anus' ? 'ass' : q) && !(noAss && (q === 'ass' || q === 'anus')); if (on) kept = true; else if (q === 'chest') chest = true; else gone = true; return on; }
        return !(q === '~lingerie' && men);
    });
    if ((gone || chest) && !kept) out = out.filter(q => q !== '~nude' && q !== '~topless');
    // (a steady movement with a penis in the picture and no scene word: a handjob the AI had no name for)
    const th = !act && him && p?.thrust?.length >= 40 ? p.thrust.slice(Math.max(0, Math.floor(a / 50) - 20), Math.ceil(b / 50) + 20) : [];
    const atIt = th.length && has('penis') && th.filter((x, i) => i && x > 0 && th[i - 1] <= 0).length >= 3 && Math.max(...th) > .02;
    if (gone && (pair || atIt)) out.push('!act'); else if (gone && !kept) out.push('!calm');
    return out;
}
// ---- 1.17.0: one question over everything. cards = [[answer, name, text, small line, class]], btns = [[answer, words, big]].
// Esc or a click next to it = '' (no answer)
let askOk = null;
function askPop({ title, body = '', cards = [], btns = [], note = '', warn = false }) {
    askDone('');
    $('#ask-title').textContent = title; $('#ask-body').innerHTML = body; $('#ask-note').textContent = note; $('#ask-pop').classList.toggle('warn', warn);
    $('#ask-pick').innerHTML = cards.map(([v, n, t, s, c]) => `<button data-v="${v}" class="${c || ''}"><b>${n}</b><span>${t}</span><em>${s}</em></button>`).join('');
    $('#ask-btns').innerHTML = btns.map(([v, n, big]) => `<button class="s-btn ${big ? 's-btn-primary' : 's-btn-ghost'}" data-v="${v}">${n}</button>`).join('');
    $('#ask-pop').classList.add('on');
    $$('#ask-pop [data-v]').forEach(b => b.onclick = () => askDone(b.dataset.v));
    $('#ask-pop').onclick = e => { if (e.target.id === 'ask-pop') askDone(''); };
    $('#ask-btns .s-btn-primary, #ask-pick button')?.focus();
    return new Promise(res => { askOk = res; });
}
function askDone(v) { $('#ask-pop').classList.remove('on'); const f = askOk; askOk = null; f?.(v); }
/** was a steamyproscript ever made here? */
const proMade = () => { try { if (localStorage.getItem('st-pro-made') === '1') return true; } catch (_) {} return lib.some(r => /pro/.test(r.autos || '') || /steamyproscript/i.test(r.auto_paths || '')); };
const proMadeNow = () => { try { localStorage.setItem('st-pro-made', '1'); } catch (_) {} };
const LONG_FIRST = 15 * 60;
/** (user: "add big warning if they try to generate a 15min+ video as their first time … really hint them to use an around 1-3 minute
 *  video, especially a pmv") – durs: the videos' lengths in seconds. true = go on */
async function longFirst(durs, kinds = 1) {
    const all = durs.reduce((a, d) => a + (d || 0), 0), n = durs.length;
    if (proMade() || all < LONG_FIRST) return true;
    const m = Math.round(all * lookRate() / 60), t = m < 90 ? `${m} minutes` : `${(m / 60).toFixed(1).replace('.0', '')} hours`;
    const v = await askPop({ warn: true, title: 'This takes very long for a first try',
        body: `<p class="big">${n > 1 ? `These ${n} videos are ${Math.round(all / 60)} minutes together.` : `This video is ${Math.round(all / 60)} minutes long.`} The AI would need <b>about ${t}</b>${proSpeed() ? ' on your PC' : ', even on a very strong graphics card'}.</p><p>It watches every single frame, so a long video takes a long time on any PC.</p><p class="tip"><b>Start with a video of 1 to 3 minutes, best a PMV.</b> You see in a few minutes what Pro can do. Make the long ones later, for example overnight.</p>`,
        btns: [['go', 'Make it anyway'], ['short', 'Pick a shorter one', 1]] });
    return v === 'go' ? true : v;
}
// ---- the pop-up: what Pro is, in plain words, what this PC can do, where every file comes from, the download, the
// speed test (1.0.1, user: "No shady thoughts should come over the user when they see the pro popup")
let proC = null, proDl = null, proSpeedPct = null, proSpeedBusy = false;
const proSpeed = () => { try { return JSON.parse(localStorage.getItem('st-pro-speed') || 'null'); } catch (_) { return null; } };
const gb = b => b >= 1e9 ? `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
function closeProPop() { $('#pro-pop').classList.remove('on'); }
async function openProPop() {
    $('#pro-pop').classList.add('on');
    $('#pp-pc').innerHTML = '<div class="r"><span>Your graphics card</span><b class="dim">looking…</b></div>';
    proC = null; renderProPop();
    try { proC = await invoke('pro_check'); } catch (_) {}
    renderProPop();
}
/** (1.8.0: measured on an RTX 4090 and an RX 7900 XTX: 2 to 3 minutes for a minute of video. Smaller cards are still guessed.)
 *  The first guess from the graphics card's own memory (every brand, from Windows) – before anything is downloaded */
function proGuess(c) {
    const mb = c?.vram_total || 0, name = c?.gpu_name || '';
    if (!name && !mb) return { cls: 'bad', short: '✗ No graphics card found', mins: 'many hours', why: 'steamytoy found no graphics card of its own – the AI would run on the processor.' };
    if (mb && mb < 6000) return { cls: 'bad', short: '✗ Not strong enough', mins: 'several hours', why: (mb < 1024 ? 'It has no memory of its own (it shares the PC’s), so the AI would run on the processor.' : `It has ${Math.round(mb / 1024)} GB of its own memory.`) + ' Pro needs a graphics card with at least 6 GB of its own – 8 GB or more recommended (an NVIDIA RTX 3060 or better, or a similar AMD card).' };
    if (mb && mb < 14000) return { cls: 'w', short: '✓ Works – slower, without scene words', mins: mb < 10000 ? 'about 10 minutes' : 'about 7 minutes', why: '' };
    return { cls: '', short: '✓ Strong enough', mins: mb >= 20000 ? 'about 3 minutes' : 'about 5 minutes', why: '' };
}
function renderProPop() {
    if (!$('#pro-pop').classList.contains('on')) return;
    const c = proC, L = c?.list, rows = L?.rows || [], dl = proDl, running = !!(dl && dl.state === 'running') || !!c?.downloading;
    const missing = rows.filter(r => !r.here), needCore = rows.some(r => !r.here && r.need === 'core') || (L && !L.ffmpeg_here);
    const g = c ? proGuess(c) : null, sp = proSpeed(), measured = sp && c && sp.gpu === c.gpu_name ? sp : null;
    // your PC
    if (c) {
        const mins = measured ? `<b class="v ${measured.cls}">${measured.text}</b> <span class="hint">(measured on this PC)</span>` : `<b>${g.mins}</b> <span class="hint">(a first guess – the speed test after the download measures it)</span>`;
        $('#pp-pc').innerHTML = `<div class="r"><span>Your graphics card</span><b>${esc(c.gpu_name || 'none found')}${c.vram_total >= 1024 ? ` · ${Math.round(c.vram_total / 1024)} GB of its own` : c.vram_total ? ' · shares the PC’s memory' : ''}</b></div>`
            + `<div class="r"><span>Free disk space</span><b>${L?.free_bytes ? gb(L.free_bytes) : '–'}</b>${L?.missing_bytes ? ` <span class="hint">(Pro needs about ${gb(L.missing_bytes)} more)</span>` : ''}</div>`
            + `<div class="r"><span>A 1-minute clip</span>${mins}</div>`
            + `<div class="r"><span>Who turns you on</span><b>${esc(turnName())}</b> <button class="pp-turn" id="pp-turn">Change</button></div>`
            + `<div class="r"><span>Verdict</span><b class="v ${measured ? measured.cls : g.cls === 'bad' ? 'w' : g.cls}" style="${g.cls === 'bad' && !measured ? 'color:#ff8a95!important' : ''}">${measured ? measured.short : g.short}</b></div>`;
    }
    const tn = $('#pp-turn'); if (tn) tn.onclick = () => openTurnOn();
    // not strong enough – said plainly, before anything is downloaded
    const bad = g?.cls === 'bad' && !measured;
    $('#pp-bad').classList.toggle('hidden', !bad);
    if (bad) $('#pp-bad').innerHTML = `<b>Pro would take ${g.mins} for a 1-minute clip on this PC.</b> ${esc(g.why)} <b style="color:#fff">Classic</b> works perfectly on this PC – best with music videos. You can still download Pro and run the speed test – then you know for sure.`;
    // where every file comes from
    const hostCls = h => /steamycorner/.test(h) ? 'sc' : /github/.test(h) ? 'gh' : /hugging/.test(h) ? 'hf' : /openmmlab/.test(h) ? 'mm' : '';
    const total = rows.reduce((a, r) => a + r.size, 0);
    $('#pp-src-sum').textContent = missing.length ? `${missing.length} file${missing.length > 1 ? 's' : ''} · ${gb(L.missing_bytes)}` : 'all here ✓';
    $('#pp-src').innerHTML = !rows.length ? '' : `<table><tr><th>For</th><th>Made by</th><th>From</th><th>License</th><th style="text-align:right">Size</th></tr>`
        + rows.map(r => `<tr><td><b>${esc(r.what)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</td><td><a data-link="model-page:${esc(r.id)}" title="${esc(r.page)}">${esc(r.maker)}</a></td><td><span class="pp-host ${hostCls(r.host)}">${esc(r.host)}</span></td><td><a data-link="model-license:${esc(r.id)}" title="${esc(r.license_url)}">${esc(r.license)}</a></td>${r.here ? '<td class="ok">✓ here</td>' : `<td class="sz">${gb(r.size)}</td>`}</tr>`).join('')
        + `<tr><td><b>Reads the video</b><small>FFmpeg – the newest build, looked up when it's fetched</small></td><td><a data-link="ffmpeg-page" title="https://github.com/BtbN/FFmpeg-Builds">BtbN (FFmpeg builds)</a></td><td><span class="pp-host gh">github.com</span></td><td><a data-link="ffmpeg-license" title="https://ffmpeg.org/legal.html">LGPL-2.1</a></td>${L?.ffmpeg_here ? '<td class="ok">✓ here</td>' : '<td class="sz">≈ 90 MB</td>'}</tr>`
        + `</table><div class="note">Every file comes from its maker (CoTracker3 as steamycorner's conversion for steamytoy, weights unchanged) and is checked against its fingerprint (SHA-256) before steamytoy uses it – a file that doesn't match is thrown away. Click a maker or a license to read it. The files go into <a data-link="models"><b>${esc(L?.dir || '')}</b></a> – delete them there any time. Total ≈ ${gb(total + (L?.ffmpeg_here ? 0 : 9e7))}.</div>`;
    $$('#pp-src [data-link]').forEach(a => a.onclick = () => invoke('open_link', { target: a.dataset.link }).catch(fail));
    // (1.3.10, user: "this thing should start minimized") – the list stays closed until you open it
    // the download – in the same pop-up
    $('#pp-dl').classList.toggle('hidden', !dl);
    if (dl) {
        const pct = dl.all_size ? Math.min(100, dl.all_got / dl.all_size * 100) : 0, left = dl.speed > 1 ? (dl.all_size - dl.all_got) / dl.speed : 0;
        const nm = id => rows.find(r => r.id === id)?.what || (id === 'ffmpeg' ? 'Reads the video (FFmpeg)' : id);
        $('#pp-dl').innerHTML = `<div class="tot"><span>${dl.state === 'running' ? 'Downloading' : dl.state === 'done' ? '✓ Downloaded and checked' : dl.state === 'stopped' ? 'Stopped – it goes on where it stopped' : 'Some files didn\u2019t come'} · <b>${gb(dl.all_got)}</b> of ${gb(dl.all_size)}${dl.state === 'running' && dl.speed > 1 ? ` · ${gb(dl.speed)}/s · about ${Math.max(1, Math.round(left / 60))} min left` : ''}</span></div>`
            + `<div class="pp-bar"><i style="width:${pct.toFixed(1)}%"></i></div>`
            + (dl.id && dl.state === 'running' ? `<div class="row"><span>${esc(nm(dl.id))}</span><span class="st">${gb(dl.got)} / ${gb(dl.size)}</span><div class="pp-bar"><i style="width:${dl.size ? (dl.got / dl.size * 100).toFixed(1) : 0}%"></i></div></div>` : '')
            + (dl.done || []).map(id => `<div class="row done"><span>${esc(nm(id))}</span><span class="st">✓ checked</span></div>`).join('')
            + (dl.errors || []).map(([id, e]) => `<div class="row err"><span>${esc(nm(id))}<small> – ${esc(e)}${rows.find(r => r.id === id)?.need === 'extra' ? ' · optional – Pro works without it, and it’s fetched next time' : ''}</small></span><span class="st">✗</span></div>`).join('')
            + (dl.state === 'running' ? '<span class="hint">You can close this window – the download goes on (the Pro tab shows how far), and Classic works as usual meanwhile.</span>' : '');
    }
    // the speed test
    const sbox = $('#pp-speed'); sbox.classList.toggle('hidden', !proSpeedBusy && !measured);
    if (proSpeedBusy) sbox.innerHTML = `<b>Testing your PC…</b> the AI looks at a 10-second test picture and is timed. The picture is made on your PC right now (moving colour bars, no real video, nothing downloaded) and deleted afterwards ${proSpeedPct != null ? `· ${proSpeedPct} %` : ''}<div class="pp-bar"><i style="width:${proSpeedPct || 0}%"></i></div>`;
    else if (measured) sbox.innerHTML = `<span class="big ${measured.cls}">${measured.text}</span><span>for a <b>1-minute clip</b> on this PC – measured once with a 10-second test picture made on your PC (moving colour bars, no real video) and kept. It's tested again when the graphics card changes.</span>`;
    // the buttons
    const ready = rows.length && !needCore;
    let act = 'use', label = proOk() ? 'Open Pro' : 'Use Pro';
    // (1.3.14) only optional files missing and they just failed (CoTracker not on GitHub yet): Pro goes on without them
    const extrasFailed = ready && missing.length && missing.every(r => r.need !== 'core') && dl?.state === 'error';
    if (running) { act = 'bg'; label = 'Close – keep downloading'; }
    else if (!ready || (missing.length && !extrasFailed)) { act = 'download'; label = `Download ${gb(L?.missing_bytes || 0)} and test`; }
    else if (!measured && !proSpeedBusy) { act = 'test'; label = 'Test the speed'; }
    if (bad && act === 'download') { act = 'stay'; label = 'Stay with Classic'; }
    $('#pp-go').dataset.act = act; $('#pp-go').textContent = label; $('#pp-go').disabled = proSpeedBusy || !c;
    $('#pp-anyway').classList.toggle('hidden', !(bad && (!ready || missing.length) && !running));
    $('#pp-stop').classList.toggle('hidden', !running);
    $('#pp-stay').classList.toggle('hidden', act === 'stay');
}
function proGo(act) {
    if (act === 'stay') { closeProPop(); setGenMode('classic'); lqClassic(); return; }
    if (act === 'bg') { closeProPop(); return; }
    if (act === 'download') {
        proDl = { state: 'running', all_got: 0, all_size: proC?.list?.missing_bytes || 0, done: [], errors: [] }; renderProPop(); proTabNote();
        invoke('pro_models_download').catch(e => { proDl = { ...(proDl || {}), state: 'error', errors: [['', String(e?.message || e)]] }; renderProPop(); });
        return;
    }
    if (act === 'test') { proSpeedTest(); return; }
    try { localStorage.setItem('st-pro-ok', '1'); } catch (_) {}
    closeProPop(); setGenMode('pro', true); lqGoOn();
}
/** After the download: check again what's here, then the speed test right away */
async function proAfterDownload(p) {
    try { proC = await invoke('pro_check'); } catch (_) {}
    if (p.state === 'done') await proReadyCheck();
    await proRecheck();   // (1.4.10) FFmpeg and the models are here now – Make in Pro asked for them again until a restart
    if (p.state === 'done' && !proSpeedBusy) await proSpeedTest();
    renderProPop();
    // (1.17.0) steamylib's videos are waiting for it: they start by themselves, unless this PC is too slow for Pro (then its window says so)
    if (p.state === 'done' && PRO_READY && lqSet?.auto && proSpeed()?.cls !== 'bad') { closeProPop(); setGenMode('pro', true); lqGoOn(); }
    else if (lqSet?.auto && p.state !== 'stopped' && !$('#pro-pop').classList.contains('on')) openProPop();   // something needs an answer
}
async function proSpeedTest() {
    if (proSpeedBusy) return;
    proSpeedBusy = true; proSpeedPct = 0; renderProPop();
    try {
        const secs = await invoke('pro_speedtest'), perMin = secs * 6, m = Math.round(perMin / 60);
        const cls = perMin <= 25 * 60 ? '' : perMin <= 90 * 60 ? 'w' : 'bad';
        const text = perMin < 3600 ? `≈ ${Math.max(1, m)} min` : `≈ ${(perMin / 3600).toFixed(1)} hours`;
        const short = cls === '' ? '✓ Everything runs' : cls === 'w' ? '✓ Runs – slowly' : '✗ Too slow for Pro – Classic works best on this PC';
        localStorage.setItem('st-pro-speed', JSON.stringify({ gpu: proC?.gpu_name || '', perMin, text, cls, short, at: Date.now() }));
    } catch (e) { toast(`The speed test didn't run: ${String(e?.message || e)}`, 6000); }
    proSpeedBusy = false; proSpeedPct = null; renderProPop();
}
/** The Pro tab shows how far the download is while the window is closed */
let proPcWas = '';
function proTabNote() {
    lqGen();
    const pc = proDl ? proDl.state + Math.floor((proDl.all_got || 0) / (proDl.all_size || 1) * 100) : ''; if (pc !== proPcWas) { proPcWas = pc; if (lqOpen()) lqRender(); }
    const b = $('#gen-mode [data-gm="pro"]'); if (!b) return;
    let n = b.querySelector('.gm-dl');
    const on = proDl?.state === 'running';
    if (!on) { n?.remove(); return; }
    if (!n) { n = document.createElement('span'); n.className = 'gm-dl'; (b.querySelector('.nm') || b).append(n); }
    n.textContent = `${proDl.all_size ? Math.round(proDl.all_got / proDl.all_size * 100) : 0} %`;
}

function show(v) {
    const more = v === 'connect'; if (more) v = 'vibe';   // ('connect': Toys & connection, inside steamyvibe)
    if (v === 'vibe') toyMore(more);
    if (v === 'fun') setTimeout(lqGen, 0);
    const kind = v === 'fun' ? (isPro() ? 'gen' : 'beat') : null;   // steamytoy Pro: 04 is steamygen
    // (steamygen's video card lives in its AI chapter)
    if (kind === 'gen' && $('#v-fun').dataset.kind !== 'gen') { const vc = document.querySelector('#fun-studio [data-card="video"]'); if (vc) $('#b2-ai')?.append(vc); }
    if (kind === 'beat') { const vc = document.querySelector('#fun-studio [data-card="video"]'); if (vc && vc.parentNode !== $('#b2-video')) $('#b2-video')?.append(vc); }
    if (kind) { $('#v-fun').dataset.kind = kind; if (cur?.info?.key) { try { localStorage.setItem('st-tab-' + cur.info.key, kind); } catch (_) {} } }
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    $$('.view').forEach(m => m.classList.toggle('on', m.id === 'v-' + v));
    { const tp = $('#tab-gen-prog'), tb = $('.tab[data-view="fun"]');   // (1.3.7) the making badge: only away from steamygen
      if (tp && tb && !tp.classList.contains('done')) { const making = !!auFlow; tp.classList.toggle('hidden', !making || !tp.textContent); tb.classList.toggle('making', making); } }   // (1.3.22: also on the tab itself)
    if (kind && typeof renderKind === 'function') renderKind();
    if (v === 'lib') { renderLibrary(); video().pause(); }   // (1.6.0: the video, and the toy with it, stops while you look through steamylib)
    if (v === 'fun') requestAnimationFrame(drawHeat);
    if (v === 'vibe') requestAnimationFrame(drawSed);
    // 05 steamyedit borrows the video (and the steamyhelper) while it's open
    if (typeof edEnter === 'function') { if (v === 'edit') edEnter(); else edLeave(); }
    // 06 steamy4k borrows the whole player (the picture, the script view, the controls) – after steamyedit gave it back
    if (typeof k4Enter === 'function') { if (v === 'k4') k4Enter(); else k4Leave(); }
}
// ---------------------------------------------------------------- steamytoy Pro: steamygen (one tab)
const LEAD_COL = { m: [255, 61, 242], a: [255, 181, 71] };
/** a part of the who-leads lane as it plays: [from, to, AI's pick, bodies' share 0…1] → its share, the kind it shows
 *  (m / a / g, or x = both mixed by the Balance slider), its colour and its label */
function leadMix(l) {
    const w = l[3] ?? (l[2] === 'm' ? 0 : 1);
    const k = w <= .001 ? 'm' : w >= .999 ? (l[2] === 'm' ? 'a' : l[2]) : 'x';
    const col = LEAD_COL.m.map((c, i) => Math.round(c + (LEAD_COL.a[i] - c) * w));
    const pc = Math.round(w * 100);
    const label = k === 'x' ? `♪ ${100 - pc} % · 〰 ${pc} %` : k === 'm' ? '♪ music' : k === 'a' ? '〰 bodies' : '⟲ both';
    return { w, k, col, label, ic: k === 'm' ? '♪' : k === 'a' ? '〰' : k === 'g' ? '⟲' : '♪〰' };
}
/** a horizontal gradient: each part in its leader's colour (both = pink → amber across the part) */
function leadGrad(g, leads, X, w, alpha) {
    const gr = g.createLinearGradient(0, 0, w, 0), rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    let any = false;
    for (const l of leads) {
        const [a, b] = l, mx = leadMix(l);
        const x0 = X(a) / w, x1 = X(b) / w;
        if (x1 < 0 || x0 > 1) continue;
        const f0 = Math.min(1, Math.max(0, x0)), f1 = Math.min(1, Math.max(0, x1));
        gr.addColorStop(f0, rgba(mx.k === 'g' ? LEAD_COL.m : mx.col, alpha));
        gr.addColorStop(Math.max(f0, f1 - .0001), rgba(mx.k === 'g' ? LEAD_COL.a : mx.col, alpha));
        any = true;
    }
    return any ? gr : rgba(LEAD_COL.m, alpha);
}
/** the parts' names: the scene the AI saw most in it (JoyCaption), else what leads */
function leadName(p, a, b, k) {
    const act = partInfo(p, a, b).act;
    return act ? (ACT_NAME[act] || act) : k === 'm' ? 'the music' : 'the bodies';
}
/** what the AI saw in a part (from … to ms): its scene and clothing (the longest-running), the body parts on screen for
 *  a quarter of it or more – from the per-clip looks (each clip counts by how long it runs in the part), else per second */
function partInfo(p, a, b) {
    const act = {}, wear = {}, parts = {};
    const add = (tok, d) => (tok || '').split('+').forEach(q => {
        if (q[0] === '#') act[q.slice(1)] = (act[q.slice(1)] || 0) + d;
        else if (q[0] === '~') wear[q.slice(1)] = (wear[q.slice(1)] || 0) + d;
        else if (PART_W[q]) parts[q] = (parts[q] || 0) + d;
    });
    const clips = (p?.ai_clips || []).filter(c => Math.min(c[1], b) - Math.max(c[0], a) > 0);
    if (clips.length) clips.forEach(c => add(c[2], Math.min(c[1], b) - Math.max(c[0], a)));
    else for (let s = Math.floor(a / 1000); s < Math.ceil(b / 1000); s++) add(p?.ai_seen?.[s], 1000);
    const top = o => Object.entries(o).sort((x, y) => y[1] - x[1])[0]?.[0];
    return { act: top(act), wear: top(wear), parts: Object.entries(parts).filter(([, d]) => d >= (b - a) * .25).map(([k]) => k).sort((x, y) => PART_W[y] - PART_W[x]) };
}
/** who leads, on top of the script view: pink = the music, amber = the bodies, both = locked onto the beat */
/** writes the first of these words that fits between x0 and x1, or none (1.13.0: they ran into each other) */
function laneWord(g, words, x0, x1, dpr) { const t = words.find(t => g.measureText(t).width <= x1 - x0 - 9 * dpr); if (t) g.fillText(t, x0 + 5 * dpr, 12 * dpr); }
function drawLeadLane(g, p, leads, X, w, dpr, from, to) {
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const l of leads) {
        const [a, b, k] = l, mx = leadMix(l);
        const x0 = Math.max(0, X(a)), x1 = Math.min(w, X(b));
        if (x1 <= 0 || x0 >= w) continue;
        g.fillStyle = mx.k === 'g' ? (() => { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, 'rgba(255,61,242,.32)'); gr.addColorStop(1, 'rgba(255,181,71,.32)'); return gr; })() : `rgba(${mx.col.join(',')},.28)`;
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        const nm = czHas('ai') ? (k === 'm' ? 'the music' : 'the bodies') : leadName(p, a, b, k);
        g.fillStyle = 'rgba(255,255,255,.85)'; laneWord(g, [`${mx.k === 'x' ? mx.label : mx.ic} ${nm}`, nm], x0, x1, dpr);
    }
    drawAiDots(g, p, X, w, dpr);
}
/** the badge on the video: who leads right now */
let genBadgeTxt = '';
function genBadge() {
    const el = $('#gen-badge'); if (!el) return;
    const leads = $('#v-fun').dataset.kind === 'gen' && cur?.auto?.engine === 'gen' ? cur.autoMap?.leads : null;
    let html = '';
    if (leads?.length) {
        const t = video().currentTime * 1000, l = leads.find(x => t >= x[0] && t < x[1]) || leads[leads.length - 1];
        const bpm = (cur.autoMap?.tempos || []).find(x => t / 1000 >= x[0] && t / 1000 < x[1])?.[2];
        const beat = bpm ? ` · ${Math.round(bpm)} BPM` : '';
        const mx = leadMix(l);
        html = mx.k === 'x' ? `now: <b class="g">${mx.label}</b>${beat}` : mx.k === 'm' ? `now: <b class="m">♪ the music</b>${beat}` : mx.k === 'g' ? `now: <b class="g">⟲ the bodies</b> · on the beat${beat}` : `now: <b class="a">〰 the bodies</b>`;
    }
    // (1.0.5: never on the video – user: "where is there stuff on the screen again on the right?"; the lane over the script view says it)
    html = '';
    if (html !== genBadgeTxt) { genBadgeTxt = html; el.innerHTML = html; el.classList.toggle('hidden', !html); }
}
/** steamygen's cards: the balance, the lock, the parts of this video */
function renderGen(p) {
    if (!$('#gn-bal')) return;
    const bal = p?.gen_balance ?? .5;
    setRange($('#gn-bal'), Math.round(bal * 100));
    $('#gn-bal-v').textContent = bal <= .02 ? 'all the music' : bal >= .98 ? 'all the bodies' : Math.abs(bal - .5) <= .02 ? 'as the AI picked' : bal < .5 ? `music fades in · ${Math.round((.5 - bal) * 200)} %` : `bodies fade in · ${Math.round((bal - .5) * 200)} %`;
    $('#gn-lock').classList.toggle('s-on', p?.beat_lock !== false);
    $('#gn-beatai').classList.toggle('s-on', !!p?.beat_ai);
    const nb = p?.ext_beats?.length || 0;
    $('#gn-how-h').textContent = (p?.beat_ai ? (nb ? `Beat This! found ${nb} beats – they set the music's beat. ` : 'Beat This! listens next time it\'s made. ') : '')
        + 'In the middle every part plays what the AI picked (action → the bodies, dancing, teasing and fast cuts → the beat). Slide left and the music fades in over the bodies\' parts, right and the bodies over the music\'s – a crossfade, both play in between.';
    const leads = cur?.autoMap?.leads || [];
    $('#fun-studio')?.classList.toggle('no-music', !!cur?.auto && leads.length > 0 && !leads.some(l => leadMix(l).w < 1));
    // how much of the video each plays (a crossfaded part counts by its share)
    const mus = leads.reduce((s, l) => s + (1 - leadMix(l).w) * (l[1] - l[0]) / 1000, 0), bod = leads.reduce((s, l) => s + leadMix(l).w * (l[1] - l[0]) / 1000, 0);
    $('#tab-gnhow-s').textContent = leads.length ? `♪ ${fmt(mus)} · 〰 ${fmt(bod)}` : '';
    $('#tab-gnparts-s').textContent = leads.length ? `${leads.length} part${leads.length === 1 ? '' : 's'}` : '';
    const t = video().currentTime * 1000;
    $('#gn-list').innerHTML = leads.length ? leads.map(l => { const [a, b, k] = l, mx = leadMix(l); return `<button data-t="${a}" class="${t >= a && t < b ? 'cur' : ''}"><span class="tm">${fmt(a / 1000)}</span><span class="ic">${mx.ic}</span><span>${esc(leadName(p, a, b, k))}</span><span class="gn-src ${mx.k}">${mx.label}</span></button>`; }).join('')
        : `<span class="hint">${p ? 'Make it again – the parts show here.' : 'Make a steamyproscript – its parts show here: which follow the music, which the bodies.'}</span>`;
    $$('#gn-list [data-t]').forEach(x => x.onclick = () => { video().currentTime = +x.dataset.t / 1000 + .05; renderGen(cur?.auto); });
}
setInterval(() => { if ($('#v-fun')?.dataset.kind === 'gen' && cur?.auto?.engine === 'gen' && !$('#gn-list')?.closest('.pcard')?.classList.contains('folded')) { const on = $('#gn-list .cur'), t = video().currentTime * 1000, l = (cur.autoMap?.leads || []).findIndex(x => t >= x[0] && t < x[1]); if (l >= 0 && $$('#gn-list [data-t]')[l] !== on) renderGen(cur.auto); } }, 700);
function bindGrind(P) {
    $('#gn-bal').addEventListener('input', e => { if (!P()) return; P().gen_balance = Math.round(+e.target.value) / 100; renderGen(P()); autoTune(); });
    $('#gn-lock').onclick = e => { e.preventDefault(); if (!P()) return; P().beat_lock = P().beat_lock === false; renderGen(P()); autoTune(); };
    $('#gn-beatai').onclick = e => { e.preventDefault(); if (!P()) return; P().beat_ai = !P().beat_ai; renderGen(P()); autoTune(); };
}
// ---------------------------------------------------------------- steamytoy Pro: the AI's eyes
const AI_COL = { penis: '#39f3ff', vagina: '#ff3d8c', ass: '#ffb547', anus: '#ff6a3d', breasts: '#b58cff', hand: '#5b9dff' };
/** (1.9.0) what the same model sees besides: off until you switch them on (the menu next to AI view). Scripts don't use them yet */
const AI_MORE = { chest: ['Male chest', '#3fd0b0'], face: ['Face', '#7dff9a'], feet: ['Feet', '#ffe27a'], belly: ['Belly', '#ff9cc4'], 'c-breasts': ['Breasts, covered', '#8f7bd0'], 'c-ass': ['Ass, covered', '#c99a5a'], 'c-crotch': ['Crotch, covered', '#c4527f'] };
const aiMoreOn = () => Object.keys(AI_MORE).some(p => aiO.parts[p]);
/** the video's current frame, letterboxed to 320×320 RGB, as base64 – what the model wants */
function aiFrame(v, ng) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), w = vw * k, h = vh * k;
    ng.fillStyle = '#727272'; ng.fillRect(0, 0, 320, 320);
    ng.drawImage(v, (320 - w) / 2, (320 - h) / 2, w, h);
    const d = ng.getImageData(0, 0, 320, 320).data, rgb = new Uint8Array(320 * 320 * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
    let bin = ''; for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
    return btoa(bin);
}
/** boxes from the model (0 … 1 of the 320 square) → one box around them all, in video pixels */
function aiToVideo(found, v) {
    const vw = v.videoWidth || 16, vh = v.videoHeight || 9, k = 320 / Math.max(vw, vh), ox = (320 - vw * k) / 2, oy = (320 - vh * k) / 2;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const f of found) {
        x0 = Math.min(x0, (f.x0 * 320 - ox) / k); y0 = Math.min(y0, (f.y0 * 320 - oy) / k);
        x1 = Math.max(x1, (f.x1 * 320 - ox) / k); y1 = Math.max(y1, (f.y1 * 320 - oy) / k);
    }
    x0 = clamp(x0, 0, vw); x1 = clamp(x1, 0, vw); y0 = clamp(y0, 0, vh); y1 = clamp(y1, 0, vh);
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}
const boxOverlap = (a, b) => {
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return w * h / Math.max(1, a.w * a.h + b.w * b.h - w * h);
};
/** brightness per row and per column of a small picture (mean taken away) */
function rowColProfiles(d, n) {
    const rows = new Float32Array(n), cols = new Float32Array(n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; rows[y] += l; cols[x] += l; }
    for (const a of [rows, cols]) { let m = 0; for (const x of a) m += x; m /= n; for (let i = 0; i < n; i++) a[i] -= m; }
    return { rows, cols };
}
/** how far profile b moved against a (in samples, with a part of a sample) */
function profShift(a, b) {
    const R = 10, n = a.length, err = [];
    for (let s = -R; s <= R; s++) { let e = 0, c = 0; for (let i = Math.max(0, s); i < Math.min(n, n + s); i++) { e += Math.abs(b[i] - a[i - s]); c++; } err.push(e / c); }
    let k = 0; for (let i = 1; i < err.length; i++) if (err[i] < err[k]) k = i;
    let off = 0; if (k > 0 && k < err.length - 1) { const dd = err[k - 1] - 2 * err[k] + err[k + 1]; if (dd > 0) off = .5 * (err[k - 1] - err[k + 1]) / dd; }
    return k - R + off;
}
/** the tracked moves → the bodies' back-and-forth, 20 per second, + = in (the quicker way – a thrust in is faster than the pull out) */
function thrustFrom(moves, durMs, cuts) {
    if (moves.length < 40 || !durMs) return [0];
    const nb = Math.ceil(durMs / 50), vx = new Float64Array(nb), vy = new Float64Array(nb);
    const cutBins = new Set(); for (const t of cuts || []) { const b = Math.floor(t / 50); cutBins.add(b - 1); cutBins.add(b); cutBins.add(b + 1); }
    for (const [t, dx, dy] of moves) { const b = Math.min(nb - 1, Math.floor(t / 50)); if (!cutBins.has(b)) { vx[b] += dx; vy[b] += dy; } }
    // position = the moves added up; minus its 1.2 s average = only the back-and-forth (no pans, no drift)
    const hp = vel => {
        const pos = new Float64Array(nb); let s = 0; for (let i = 0; i < nb; i++) { s += vel[i]; pos[i] = s; }
        const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + pos[i];
        return pos.map((p, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return p - (pre[b] - pre[a]) / (b - a); });
    };
    const hx = hp(vx), hy = hp(vy), th = new Float64Array(nb);
    // every 3 s: the main direction of the back-and-forth (kept pointing the same way as before)
    let ux = 0, uy = 1;
    for (let a = 0; a < nb; a += 60) {
        const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
        for (let i = a; i < b; i++) { sxx += hx[i] * hx[i]; syy += hy[i] * hy[i]; sxy += hx[i] * hy[i]; }
        const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
        if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
        ux = nx; uy = ny;
        for (let i = a; i < b; i++) th[i] = hx[i] * ux + hy[i] * uy;
    }
    let fwd = 0, back = 0;
    for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
    const sgn = back > fwd ? -1 : 1;
    return Array.from(th, x => Math.round(sgn * x * 1000) / 1000);
}
// ---------------------------------------------------------------- steamytoy Pro: steamygrind's story
const ACT_NAME = { undress: 'Undressing', dance: 'Dancing', kiss: 'Kissing', oral: 'Blowjob', ride: 'Riding', doggy: 'Doggy', missionary: 'Missionary', hand: 'Handjob', solo: 'Masturbating', sex: 'Sex', finish: 'Finish' };
/** how much a part counts – the same list as in taste.rs (what counts for you: `turnSee`) */
const PART_W = { vagina: 1, penis: 1, anus: .9, ass: .75, breasts: .65, chest: .65 };
const PART_NAME = { vagina: 'Vagina', penis: 'Penis', anus: 'Anus', ass: 'Ass', breasts: 'Breasts', chest: 'Male chest', hand: 'Hand' };
let storyCache = null;
/** what the AI found, as a story: scenes (blocks), reveals (pins – the same rule as grind.rs), turns, what she wears */
function grindStory(p) {
    const seen = p.ai_seen || [];
    if (storyCache?.src === seen) return storyCache.v;   // (emptied when you choose who turns you on)
    const tok = s => (seen[s] || '').split('+').filter(Boolean);
    const parts = s => turnSee(seen[s]).filter(x => PART_W[x]);
    const scenes = [];
    for (let s = 0; s < seen.length; s++) {
        const a = tok(s).find(x => x[0] === '#')?.slice(1);
        if (!a) continue;
        const last = scenes[scenes.length - 1];
        if (last && last.act === a && s - last.b <= 2) last.b = s + 1; else scenes.push({ act: a, a: s, b: s + 1 });
    }
    const counts = r => { const s = Math.floor(r[0] / 1000), q = r[1]; return tok(s).includes(q) ? parts(s).includes(q) : turnList().includes(q === 'anus' ? 'ass' : q); };
    const reveals = (p.ai_reveals || []).filter(counts).map(r => ({ t: r[0] / 1000, part: r[1], k: r[3] }));   // (1.10.0; scripts from before: the older rule)
    const onsetOf = (s, pt) => { const m = (p.ai_onset?.[s] || '').split(',').find(x => x.startsWith(pt + ':')); return m ? +m.split(':')[1] / 1000 : 0; };
    for (let s = 2; s < (p.ai_reveals ? 0 : seen.length); s++) {   // (1.2.0: from 2 s on, as the script – what's there from the start wasn't revealed)
        const fresh = parts(s).filter(pt => PART_W[pt] >= .65 && ![...Array(Math.min(8, s)).keys()].some(k => parts(s - 1 - k).includes(pt)));
        if (!fresh.length) continue;
        const pt = fresh.sort((a, b) => PART_W[b] - PART_W[a])[0], last = reveals[reveals.length - 1];
        // (right at a cut it's not a reveal – the same rule as the script)
        const at = (s + onsetOf(s, pt)) * 1000;
        if ((p.cuts || []).some(c => at >= c - 80 && at < c + 400)) continue;
        if (last && s - last.t < 3) { if (PART_W[pt] > PART_W[last.part]) { last.part = pt; last.t = s + onsetOf(s, pt); } } else reveals.push({ t: s + onsetOf(s, pt), part: pt });
    }
    const turns = []; let view = 0, since = 0;
    for (let s = 0; s < seen.length; s++) {
        const v = tok(s).includes('@front') ? 1 : tok(s).includes('@back') ? 2 : 0;
        if (!v || v === view) continue;
        if (view && s - since >= 2) turns.push({ t: s, to: v === 1 ? 'Faces you again' : 'Turns around' });
        view = v; since = s;
    }
    const wear = []; let wl = '';
    for (let s = 0; s < seen.length; s++) { const x = tok(s).find(q => q[0] === '~')?.slice(1) || ''; if (x && x !== wl && (x === 'topless' || x === 'nude')) wear.push({ t: s, x }); if (x) wl = x; }
    const moments = [
        ...scenes.map(x => ({ t: x.a, ic: x.act === 'finish' ? '💦' : x.act === 'dance' ? '〰' : x.act === 'undress' ? '👗' : '🔥', text: ACT_NAME[x.act] || x.act, sub: x.b - x.a > 2 ? `${x.b - x.a} s` : '', kind: 'scene' })),
        ...reveals.map(x => ({ t: x.t, ic: '💗', text: `${PART_NAME[x.part]} revealed`, sub: x.k < 1 ? `${Math.round(x.k * 100)} %` : x.part === 'vagina' || x.part === 'penis' ? '100 % · 2.5 s' : '100 %', kind: 'reveal', strong: true })),
        ...turns.map(x => ({ t: x.t, ic: '↻', text: x.to, sub: 'accent', kind: 'turn' })),
        ...wear.map(x => ({ t: x.t, ic: '·', text: x.x === 'nude' ? 'Naked' : 'Topless', sub: '', kind: 'wear' })),
    ].sort((a, b) => a.t - b.t || (a.kind === 'reveal' ? -1 : 1));
    const v = { scenes, reveals, turns, moments };
    storyCache = { src: seen, v };
    return v;
}
/** steamytoy Pro, steamybeat (PMVs): how strong a clip plays from what the AI saw in it – the same rule as picture.rs:
 *  nothing uncovered 0.6 · lingerie 0.75 · topless / nude 0.9 · a part 0.8 + 0.2 × its weight */
function clipLevel(tok, p, a, b) {
    const t = turnSee(tok, p, a, b);
    const w = Math.max(0, ...t.map(q => PART_W[q] || 0)), act = t.includes('!act') ? .9 : 0;
    if (w || act) return Math.max(w ? .8 + .2 * w : 0, act);
    if (t.includes('~nude') || t.includes('~topless')) return .9;
    return t.includes('~lingerie') ? .75 : .6;
}
/** the clips on top of the script view: grey = nothing uncovered (plays softer), soft pink = lingerie, pink = shown;
 *  the scene's name where it fits – then the reveal pins (they hit on the beat) */
function drawClipLane(g, p, X, w, dpr, from, to) {
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const [a, b, tok] of p.ai_clips) {
        const x0 = Math.max(0, X(a)), x1 = Math.min(w, X(b));
        if (x1 <= 0 || x0 >= w) continue;
        const lv = clipLevel(tok, p, a, b);
        g.fillStyle = lv <= .6 ? 'rgba(255,255,255,.07)' : lv <= .75 ? 'rgba(255,61,242,.16)' : `rgba(255,61,242,${(.24 + (lv - .8) * 1.2).toFixed(2)})`;
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        const act = (tok || '').split('+').find(q => q[0] === '#')?.slice(1);
        if (act) { g.fillStyle = 'rgba(255,255,255,.82)'; laneWord(g, [ACT_NAME[act] || act], x0, x1, dpr); }
    }
    drawAiDots(g, p, X, w, dpr);
}
/** 1.13.0 – the dots under the scenes (mockup/ai-line.html, A): what AI view has boxes for and is switched on there, each
 *  time it comes into the picture after 4 s without it; a ring = the script plays a reveal there. [{ t, part, ring }] */
let aiDotsCache = { key: '', v: [] };
function aiDots(p) {
    const tr = aiTracksFn?.(), revs = p?.ai_seen?.length ? grindStory(p).reveals : [];
    const on = q => AI_MORE[q] ? !!aiO.parts[q] : aiO.parts[q] !== false;
    const key = [cur?.info?.key, tr?.frames, tr?.tracks?.length, revs.length, revs[0]?.t, JSON.stringify(aiO.parts)].join();
    if (aiDotsCache.key === key) return aiDotsCache.v;
    const out = revs.filter(r => on(r.part)).map(r => ({ t: r.t * 1000, part: r.part, ring: true })), by = {};
    if (tr?.fps) for (const k of tr.tracks) if (on(k.part)) (by[k.part] ||= []).push([k.from * 1000 / tr.fps, (k.from + k.b.length) * 1000 / tr.fps]);
    for (const [part, runs] of Object.entries(by)) {
        // (short flickers in between count as one; what's there for under 0.4 s gets no dot)
        const one = []; for (const r of runs.sort((x, y) => x[0] - y[0])) { const l = one[one.length - 1]; if (l && r[0] - l[1] < 300) l[1] = Math.max(l[1], r[1]); else one.push([...r]); }
        let end = -1e9;
        for (const [x, y] of one) {
            if (y - x < 400) continue;
            if (x - end >= 4000 && !out.some(d => d.ring && d.part === part && Math.abs(d.t - x) < 1500)) out.push({ t: x, part });
            end = Math.max(end, y);
        }
    }
    aiDotsCache = { key, v: out.sort((x, y) => x.t - y.t) };
    return aiDotsCache.v;
}
function drawAiDots(g, p, X, w, dpr) {
    if (czHas('ai')) return;
    const y = 23 * dpr, name = q => PART_NAME[q] || AI_MORE[q]?.[0] || q, col = q => AI_COL[q] || AI_MORE[q]?.[1] || '#fff';
    const ds = aiDots(p).map(d => ({ ...d, x: X(d.t) })).filter(d => d.x > -120 * dpr && d.x < w + 20 * dpr);
    // two at the same place stand side by side
    ds.forEach((d, i) => { if (i && d.x - ds[i - 1].x < 13 * dpr) d.x = ds[i - 1].x + 13 * dpr; });
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    let hov = null;
    ds.forEach((d, i) => {
        const c = col(d.part), n = name(d.part), tw = g.measureText(n).width;
        g.fillStyle = c; g.beginPath(); g.arc(d.x, y, 3.8 * dpr, 0, Math.PI * 2); g.fill();
        if (d.ring) { g.strokeStyle = c; g.lineWidth = dpr; g.beginPath(); g.arc(d.x, y, 6 * dpr, 0, Math.PI * 2); g.stroke(); }
        if ((ds[i + 1]?.x ?? Infinity) - d.x > tw + 22 * dpr) g.fillText(n, d.x + 9.5 * dpr, y + 3.4 * dpr);
        else if (svMouse && Math.abs(svMouse[0] * dpr - d.x) < 7 * dpr && Math.abs(svMouse[1] * dpr - y) < 10 * dpr) hov = d;
    });
    if (hov) {   // no room for its word: it shows when you point at it
        const n = name(hov.part) + (hov.ring ? ' · reveal' : ''), tw = g.measureText(n).width, x = Math.min(hov.x + 10 * dpr, w - tw - 14 * dpr);
        g.fillStyle = '#17131f'; g.fillRect(x, y - 8 * dpr, tw + 12 * dpr, 16 * dpr); g.fillStyle = '#fff'; g.fillText(n, x + 6 * dpr, y + 3.4 * dpr);
    }
}
/** the story lane on top of the script view: scene blocks, reveal pins, turn marks */
function drawStoryLane(g, st, X, w, dpr, from, to) {
    if (czHas('ai')) return;   // (its icons say what's shown)
    g.font = `600 ${9.5 * dpr}px Inter, Segoe UI, sans-serif`;
    for (const sc of st.scenes) {
        const x0 = Math.max(0, X(sc.a * 1000)), x1 = Math.min(w, X(sc.b * 1000));
        if (x1 <= 0 || x0 >= w) continue;
        g.fillStyle = sc.act === 'undress' || sc.act === 'kiss' ? 'rgba(255,255,255,.07)' : 'rgba(255,181,71,.13)';
        g.fillRect(x0, 2 * dpr, x1 - x0 - dpr, 13 * dpr);
        g.fillStyle = sc.act === 'undress' ? 'rgba(200,197,210,.8)' : '#ffd9a0'; laneWord(g, [ACT_NAME[sc.act] || sc.act], x0, x1, dpr);
    }
    drawAiDots(g, cur.auto, X, w, dpr);
    for (const tn of st.turns) {
        const x = X(tn.t * 1000); if (x < -10 || x > w + 10) continue;
        g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(x - 4 * dpr, 18 * dpr); g.lineTo(x + 4 * dpr, 18 * dpr); g.lineTo(x, 24 * dpr); g.closePath(); g.fill();
    }
}
/** the Story tab: every scene, reveal and turn – click one to jump there */
const WEAR_NAME = { nude: 'naked', topless: 'topless', lingerie: 'lingerie', dressed: 'dressed' };
/** steamygen's Story: the parts of the who-leads lane – per part its scene, what she wears, what's on screen and the
 *  reveals the script plays there (uncovered within a shot – not a cut). Click a part to jump there. */
function renderGenStory(el, p, leads) {
    const st = grindStory(p), t = video().currentTime, tm = t * 1000;
    const key = 'gen:' + leads.length + ':' + leads.map(l => leadMix(l).w.toFixed(2)).join(',') + ':' + leads.findIndex(l => tm >= l[0] && tm < l[1]) + ':' + st.reveals.length;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const rows = leads.map(l => { const [a, b, k] = l, mx = leadMix(l);
        const inf = partInfo(p, a, b), rv = st.reveals.filter(r => r.t * 1000 >= a && r.t * 1000 < b);
        const name = inf.act ? (ACT_NAME[inf.act] || inf.act) : k === 'm' ? 'The music' : 'The bodies';
        const what = [inf.wear && WEAR_NAME[inf.wear], inf.parts.length ? inf.parts.map(x => PART_NAME[x].toLowerCase()).join(', ') : (inf.wear ? '' : 'nothing uncovered')].filter(Boolean).join(' · ');
        const reveals = rv.length ? `<span class="st-rv">💗 ${rv.map(r => `<a data-t="${r.t}">${PART_NAME[r.part].toLowerCase()} ${fmt(r.t)}</a>`).join(' · ')}</span>` : '';
        return `<div class="st-part${tm >= a && tm < b ? ' cur' : tm >= b ? ' past' : ''}" data-t="${a / 1000}">
            <div class="st-p1"><span class="tm">${fmt(a / 1000)}</span><span class="gn-src ${mx.k}">${mx.label}</span><b>${esc(name)}</b><span class="sm">${Math.round((b - a) / 1000)} s</span></div>
            <div class="st-p2">${esc(what)}${reveals}</div></div>`;
    }).join('');
    el.innerHTML = `<div class="st-card"><h4>The video's parts<em>click to jump</em></h4><div class="b"><div class="st-parts">${rows}</div></div></div>
        <div class="st-card"><h4>How it plays</h4><div class="b"><span class="st-hint">♪ music parts: the beat, stronger the more is shown · 〰 bodies parts: a pulse with every thrust · ⟲ both: the thrusts on the beat · 💗 a reveal (uncovered within a shot – a cut to a naked clip isn't one) → a full hit.</span></div></div>`;
    el.querySelectorAll('[data-t]').forEach(x => x.onclick = e => { e.stopPropagation(); video().currentTime = Math.max(0, +x.dataset.t - (x.tagName === 'A' ? .5 : 0) + .05); });
    $('#b2-s-story').textContent = `${leads.length} part${leads.length === 1 ? '' : 's'}${st.reveals.length ? ` · ${st.reveals.length} reveal${st.reveals.length === 1 ? '' : 's'}` : ''}`;
}
function renderStory() {
    const el = $('#b2-story'); if (!el) return;
    const p = cur?.auto;
    const leads = $('#v-fun')?.dataset.kind === 'gen' && p?.engine === 'gen' ? cur.autoMap?.leads : null;
    if (leads?.length && p?.ai_seen?.length) { renderGenStory(el, p, leads); return; }
    if (!p?.ai_seen?.length) {
        el.innerHTML = `<div class="st-card"><h4>The video's story</h4><div class="b"><span class="st-hint">${cur?.script ? 'This steamyscript was made without the AI. Make it again and the story shows here.' : 'Make a steamyproscript – the AI watches the whole video and its story shows here: the scenes, every reveal, when she turns.'}</span></div></div>`;
        $('#b2-s-story').textContent = ''; return;
    }
    const st = grindStory(p), t = video().currentTime;
    const key = st.moments.length + ':' + Math.floor(t);
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const curIdx = st.moments.reduce((k, m, i) => (m.t <= t + .2 ? i : k), -1);
    el.innerHTML = `<div class="st-card"><h4>The video's story<em>click to jump</em></h4><div class="b"><div class="st-list">${st.moments.map((m, i) =>
        `<button class="st-li${i === curIdx ? ' cur' : i < curIdx ? ' past' : ''}" data-t="${m.t}"><span class="tm">${fmt(m.t)}</span><span class="ic">${m.ic}</span><span>${m.strong ? `<b>${esc(m.text)}</b>` : esc(m.text)}</span><span class="sm">${esc(m.sub)}</span></button>`).join('')}</div></div></div>
        <div class="st-card"><h4>How it plays</h4><div class="b"><span class="st-hint">Nothing uncovered → only a faint buzz · something shown → stronger the more explicit it is · a reveal → a burst · each swing or thrust → a pulse · she turns → a small accent.</span></div></div>`;
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const v = video(); v.currentTime = Math.max(0, +b.dataset.t - .5); });
    const n = st.reveals.length; $('#b2-s-story').textContent = n ? `${n} reveal${n === 1 ? '' : 's'}` : `${st.moments.length} moments`;
}
/** the AI tab: what the movement follows, the engines and the graphics card, the AI view switch, the video card */
let ENGINES = null;
async function renderAiTab() {
    const el = $('#b2-ai'); if (!el) return;
    let box = $('#ai-tab-info');
    if (!box) { box = document.createElement('div'); box.id = 'ai-tab-info'; $('#ai-view') ? $('#ai-view').after(box) : el.prepend(box); }
    try { ENGINES = await invoke('pro_engines'); } catch (_) {}
    const p = cur?.auto, src = moveLabel(p?.thrust_src, true) || '–';
    const kd = $('#v-fun')?.dataset.kind, beat = kd !== 'grind', follows = kd !== 'beat';
    const caps = (p?.ai_seen || []).filter(s => s.includes('#') || s.includes('~')).length;
    const e = ENGINES || {}, ok = v => v ? '<span class="ok">✓</span>' : '<span class="off">–</span>';
    const gpu = e.gpu ? `${e.gpu[3] ? '' : ''}${Math.round((e.gpu[1] - e.gpu[0]) / 1024)} / ${Math.round(e.gpu[1] / 1024)} GB · ${e.gpu[2]} °C` : '';
    // steamybeat: the music keeps the timing, the AI sets each clip's strength
    const clips = p?.ai_clips || [], lv = clips.map(c => clipLevel(c[2], p, c[0], c[1]));
    const reveals = p?.ai_seen?.length ? grindStory(p).reveals.length : 0;
    const beatCard = !beat ? '' : clips.length
        ? `<div class="st-card"><h4>What the AI does here</h4><div class="b">
            <span>The beat comes from the music – <b style="color:#fff">the strength from the picture</b>.</span>
            <span>${clips.length} clip${clips.length === 1 ? '' : 's'} described · ${lv.filter(x => x <= .6).length} softer (nothing uncovered) · ${lv.filter(x => x > .6 && x <= .75).length} lingerie · ${lv.filter(x => x > .75).length} shown</span>
            <span>${reveals} reveal${reveals === 1 ? '' : 's'} on the beat${clips.some(c => /#(oral|hand)/.test(c[2])) ? ' · oral / hand clips stroke short at the top (strokers)' : ''}</span>
            <span class="st-hint">The lane over the script shows every clip – grey plays softer, pink stronger.</span></div></div>`
        : `<div class="st-card"><h4>What the AI does here</h4><div class="b"><span class="st-hint">${p?.ai_seen?.length ? 'Made before the AI looked per clip – make it again and every clip gets its own strength.' : cur?.auto ? 'Made from the music only – make it again and the AI sets each clip’s strength.' : 'Make a steamyproscript – the beat comes from the music, the AI sets each clip’s strength from what’s shown.'}</span></div></div>`;
    const followCard = !follows ? '' : `<div class="st-card"><h4>What it follows</h4><div class="b">
            <span>The movement: <b style="color:#fff">${src}</b></span>
            <span class="st-hint">${p?.ai_fps >= 5 ? 'Watched with the big models' : p?.ai_fps ? 'Watched with the small model – make it again for the big ones' : 'Not watched yet'}${caps ? ` · JoyCaption named ${caps} s` : ''}</span></div></div>`;
    box.innerHTML = beatCard + followCard + `<div class="st-card"><h4>AI engines<em>${esc(gpu)}</em></h4><div class="b"><div class="st-eng">
            <span>Pose · hips, which way she faces</span>${ok(e.pose)}<span>Nudity · 640m + full-res tiles</span>${ok(e.pose)}
            <span>Depth · POV, toward the camera</span>${ok(e.depth)}
            <span>JoyCaption · scenes, what she wears</span>${ok(e.joycaption)}<span>GoblinScript · the bodies' strokes</span>${ok(e.goblin)}
            <span>CoTracker · the bodies' movement</span>${ok(e.cotracker)}<span>Beat This! · the beat</span>${ok(e.beatthis)}
        </div>${e.gpu ? `<div class="st-meter"><i style="width:${Math.round((e.gpu[1] - e.gpu[0]) / e.gpu[1] * 100)}%"></i></div>` : ''}<span class="st-hint">One job on the graphics card at a time · a pause when it runs hot · a model that fails is switched off, nothing crashes.</span></div></div>`;
    const ai = $('#b2-s-ai'); if (ai) ai.textContent = beat ? (clips.length ? `${clips.length} clips` : '') : moveLabel(p?.thrust_src);
}
setInterval(() => { if ($('#b2-story')?.classList.contains('on')) renderStory(); }, 600);

/** steamytoy Pro: the big models (pro_watch) aren't there – don't ask again this session */
let WATCH_NA = false;
/** steamytoy Pro: the big models' look at the whole video → per second what's shown (+ "@front" / "@back": which way
 *  she faces), the nudity, whether one person is alone on screen, and her hips' back-and-forth (20 per second) */
/** steamytoy Pro, PMVs: what the AI saw in each clip (cut to cut) – the parts seen in it and the clip's own JoyCaption
 *  look (one per clip since 0.28.11). A PMV has 1–2 clips a second: per second a dressed clip next to a nude one got
 *  the nude strength. → [[from ms, to ms, 'breasts+#solo+~nude'], …] */
function clipsFromWatch(w, sight, cuts, durMs) {
    const caps = (w.looks || []).filter(l => l.tags);
    // from cut to cut – without cuts 4 s pieces (as picture.rs cuts it), else one block would carry the whole video's parts
    const inner = (cuts || []).filter(t => t > 0 && t < durMs);
    if (!inner.length) for (let t = 4000; t < durMs; t += 4000) inner.push(t);
    const b = [0, ...inner, durMs].sort((x, y) => x - y);
    const out = [];
    for (let k = 0; k + 1 < b.length; k++) {
        const a = b[k], e = b[k + 1];
        if (e - a < 100) continue;
        // a part seen in this clip (past its first 0.1 s – the cut itself), and the clip's own description
        const tok = Object.entries(sight || {}).filter(([, rs]) => rs.some(([x, y]) => y >= a + 100 && x < e)).map(([pt]) => pt);
        const cap = caps.find(l => l.t >= a && l.t < e);
        if (cap?.act) tok.push('#' + cap.act);
        if (cap?.wear) tok.push('~' + cap.wear);
        out.push([Math.round(a), Math.round(e), tok.sort().join('+')]);
    }
    return out;
}
/** (1.10.0) The reveals, from the AI's boxes on every frame: something uncovered that wasn't there for 8 s, or that was covered
 *  in between. What was covered at the same place just before tells a real reveal from a new picture: so one right at a cut counts
 *  too, when it's the same person at the same place (dressed – cut – undressed) and no other cut is near (1.10.1: a PMV's cuts), and the tease before it is as long as the covered
 *  part was shown (4 s at most). → [[ms, part, the tease from ms, 'bare' | 'cut' | 'seen', how strong], …]
 *  sight: part → [[from ms, to ms], …] (fromWatch); bx: the boxes (ai_boxes), null = none */
const COVERED = { breasts: ['c-breasts'], ass: ['c-ass'], anus: ['c-ass'], vagina: ['c-crotch', 'c-ass'], penis: ['c-crotch'] };
function revealsFrom(sight, bx, cuts, chest = false) {
    if (!chest && sight?.chest) { const { chest: c, ...rest } = sight; return [...revealsFrom(rest, bx, cuts), ...revealsFrom({ chest: c }, bx, cuts, true)].sort((a, b) => a[0] - b[0]); }
    const fps = bx?.fps || 30, by = {}; for (const t of bx?.tracks || []) if (chest || t.part !== 'chest') (by[t.part] ||= []).push(t);
    const at = (part, ms) => { const f = Math.round(ms * fps / 1000); return (by[part] || []).map(t => t.b[f - t.from]).filter(Boolean); };
    const iou = (a, b) => { const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), i = w * h; return i / Math.max(1, (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i); };
    const like = (A, B, min) => A.some(a => B.some(b => iou(a, b) >= min));
    const frame = 1000 / fps;
    // the same person at the same place on both sides of a cut
    const same = (c, pt) => (COVERED[pt] || []).some(q => like(at(q, c - 2.5 * frame), at(pt, c + 2.5 * frame), .12)) && ['face', 'belly'].some(q => like(at(q, c - 2.5 * frame), at(q, c + 2.5 * frame), .35));
    // a cut the picture check missed (fast PMVs): most of what had a box just before isn't at its place any more, dressed or not
    const near = (A, B) => A.some(a => B.some(b => Math.hypot(a[0] + a[2] - b[0] - b[2], a[1] + a[3] - b[1] - b[3]) < 1600 || iou(a, b) >= .12));
    const goes = (part, ms) => { const f = Math.round((ms - 1.5 * frame) * fps / 1000); return (by[part] || []).some(t => t.b[f - t.from] && t.b[f + 3 - t.from]); };   // one box that goes on (they end at a cut)
    const jump = ms => { const q = Object.keys(by), was = q.filter(x => at(x, ms - 1.5 * frame).length); return was.length > 0 && was.filter(x => goes(x, ms) || near(at(x, ms - 1.5 * frame), q.filter(y => y === x || (COVERED[y] || []).includes(x)).flatMap(y => at(y, ms + 1.5 * frame)))).length < was.length / 2; };
    const found = [];
    for (const [pt, runs] of Object.entries(sight || {})) {
        if (!(PART_W[pt] >= .65)) continue;
        let end = -1e9;
        for (const [a0, b0] of runs) {
            let a = a0; const was = end; end = Math.max(end, b0);
            // the first moment: where the box begins, up to 0.3 s before it was sure
            const t = (by[pt] || []).map(t => t.from * 1000 / fps).filter(x => x <= a + 1 && x > a - 300).sort((x, y) => x - y)[0]; if (t != null) a = Math.max(t, was + 1);
            // covered before? how long, up to 1.2 s before it shows
            const cover = (COVERED[pt] || []).flatMap(q => by[q] || []).map(t => [t.from * 1000 / fps, (t.from + t.b.length) * 1000 / fps]).filter(([x, y]) => x < a - 500 && y > a - 1200);
            const hidden = cover.length ? Math.min(...cover.map(x => x[0])) : null;
            if (a - was < 8000 && !(hidden != null && a - was >= 1000 && a - Math.max(hidden, was) >= 700)) continue;
            if (a < 400 || (a < 2000 && hidden == null)) continue;   // there from the start: nothing was revealed
            const cut = (cuts || []).filter(c => a >= c - 80 && a < c + 400).pop();
            if (cut != null ? !same(cut, pt) || cuts.some(c => c !== cut && Math.abs(c - cut) < 2500) : jump(a)) continue;     // a new picture, not a reveal
            let from = hidden == null ? a : Math.max(hidden, a - 4000, was);
            // the tease begins after the last cut to another picture (a cut of the same scene keeps its covered part's box)
            for (const c of cuts || []) if (c > from && c < a - 100 && c !== cut && !(COVERED[pt] || []).some(q => like(at(q, c - 2.5 * frame), at(q, c + 2.5 * frame), .3))) from = c;
            // undressed already and only turning around: a smaller one
            const soft = cut == null && hidden == null && Object.entries(sight).some(([q, rs]) => q !== pt && PART_W[q] >= .65 && rs.some(([x, y]) => x < a - 500 && y > a - 3000) && (PART_W[q] >= PART_W[pt] || q === 'breasts'));
            found.push([cut != null ? cut : a, pt, from, cut != null ? 'cut' : hidden != null ? 'bare' : 'seen', soft && PART_W[pt] < 1 ? .6 : 1]);
        }
    }
    found.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const r of found) {
        const last = out[out.length - 1];
        if (last && r[0] - last[0] < 1200) { if (PART_W[r[1]] > PART_W[last[1]]) last[1] = r[1]; last[2] = Math.min(last[2], r[2]); last[4] = Math.max(last[4], r[4]); }   // one moment: the most explicit names it
        else out.push(last ? [r[0], r[1], Math.max(r[2], Math.min(r[0], last[0] + 1500)), r[3], r[4]] : [...r]);
    }
    return out.map(r => [Math.round(r[0]), r[1], Math.round(r[2]), r[3], r[4]]);
}
function fromWatch(w, durMs, gobThrust = null) {
    const L = w.looks || [], secs = Math.ceil(durMs / 1000), nudity = [], seen = [], onset = [], actOf = [];
    // NudeNet looks at every frame (0.28.11): a part counts where it's seen in a row – at least ~0.1 s (2+ looks at
    // ≥ 0.5) with one clear look (≥ 0.6), or once very clearly (≥ 0.8). A one-frame blip is noise (with 30 looks a
    // second "seen twice" let a 0.55 "penis" through in a solo video).
    const LK = L.filter(l => l.looked);
    const rate = LK.length > 1 ? 1000 * (LK.length - 1) / Math.max(1, LK[LK.length - 1].t - LK[0].t) : 5;
    const minRun = Math.max(2, Math.round(rate * .1));
    const sight = {};   // part → [[from ms, to ms], …]
    for (const pt of new Set(LK.flatMap(l => l.parts.map(p => p[0])))) {
        const out = sight[pt] = []; let run = null;
        const close = () => { if (run && ((run.n >= minRun && run.best >= .6) || run.best >= .8)) out.push([run.a, run.b]); run = null; };
        for (const l of LK) {
            const sc = l.parts.reduce((m, [q, v]) => q === pt ? Math.max(m, v) : m, 0);
            if (sc >= .5) { if (!run) run = { a: l.t, b: l.t, n: 0, best: 0 }; run.b = l.t; run.n++; run.best = Math.max(run.best, sc); } else close();
        }
        close();
    }
    // 1.2.0: a penis in a video whose scene descriptions never mention a man, a toy or sex is the AI misreading the
    // picture (ro0Xi0Xb: a woman dancing alone – "penis" for 3 s, and a full reveal burst there)
    const capsAll = L.filter(l => l.tags);
    if (sight.penis && capsAll.length >= 3 && !capsAll.some(l => /(^|[^a-z])(man|men|male|boy|guy|penis|cock|dick|dildo|toy|strap|futa|futanari|blowjob|handjob|sex|vibrator|couple)([^a-z]|$)/i.test(l.tags))) delete sight.penis;
    let li = 0;
    for (let s = 0; s < secs; s++) {
        const ls = [];
        while (li < L.length && L[li].t < (s + 1) * 1000) { if (L[li].t >= s * 1000) ls.push(L[li]); li++; }
        if (!ls.length) { seen[s] = ''; nudity[s] = 0; onset[s] = ''; continue; }
        const looked = ls.filter(l => l.looked);
        const ns = looked.map(l => l.nude).sort((a, b) => b - a);
        nudity[s] = Math.round(((ns[0] || 0) + (ns[1] ?? ns[0] ?? 0)) / 2 * 100) / 100;
        // the parts seen in this second – and where each was first seen in it (a reveal starts there)
        const a0 = s * 1000, a1 = a0 + 1000, first = {};
        for (const [pt, rs] of Object.entries(sight)) { const r = rs.find(([a, b]) => b >= a0 && a < a1); if (r) first[pt] = Math.max(0, Math.round(r[0] - a0)); }
        const parts = Object.keys(first);
        // the exact moment each part was first seen clearly in this second – a reveal starts there, not at the second's start
        onset[s] = parts.map(pt => `${pt}:${first[pt]}`).join(',');
        // JoyCaption (every 2 s): the scene and how much she wears hold until its next look
        const capL = L.filter(l => l.tags && l.t <= (s + 1) * 1000 - 1).pop();
        if (capL && s * 1000 - capL.t < 4500) { if (capL.act) parts.push('#' + capL.act); if (capL.wear) parts.push('~' + capL.wear); actOf[s] = capL.act || ''; }
        const face = ls.reduce((a, l) => a + l.facing, 0), need = Math.max(3, ls.length * .4);
        if (face >= need) parts.push('@front'); else if (face <= -need) parts.push('@back');
        seen[s] = parts.sort().join('+');
    }
    const solo = L.filter(l => l.people <= 1).length >= L.length * .7;
    const caps = L.filter(l => l.tags), pov = caps.length >= 3 && caps.filter(l => /(^|[ ,])pov([ ,]|$)|first-person|first person/.test(l.tags)).length >= caps.length * .3;
    // a series (ms, value) → 20 per second, minus its 1.2 s average (no drift)
    const series = (pts, durMs) => {
        if (pts.length < 10) return null;
        const nb = Math.ceil(durMs / 50), v = new Float64Array(nb); let j = 0;
        for (let i = 0; i < nb; i++) {
            const t = i * 50; while (j < pts.length - 2 && pts[j + 1][0] < t) j++;
            const [t0, a] = pts[j], [t1, b] = pts[Math.min(j + 1, pts.length - 1)];
            v[i] = t1 > t0 && t1 - t0 <= 800 ? a + (b - a) * clamp((t - t0) / (t1 - t0), 0, 1) : (t >= t1 ? b : a);
        }
        const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + v[i];
        return v.map((x, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return x - (pre[b] - pre[a]) / (b - a); });
    };
    // POV: how near the hips come (Depth Anything) – nearer = in
    let depthThrust = null;
    if (pov) {
        const s = series(L.filter(l => l.depth != null).map(l => [l.t, l.depth]), durMs);
        if (s) { let mx = 1e-6; for (const x of s) mx = Math.max(mx, Math.abs(x)); depthThrust = Array.from(s, x => Math.round(x / mx * .25 * 1000) / 1000); }
    }
    // the hips, in torso lengths (near and far count the same); a look without hips holds the last place
    const tors = L.map(l => l.torso).filter(x => x > 0).sort((a, b) => a - b), T = tors[tors.length >> 1] || 0;
    const hipL = L.filter(l => l.hip[0] > 0);
    let thrust = null, side = null;   // side: per 50 ms how sideways the hips swing (1 = left–right)
    if (T > 0 && hipL.length > L.length * .3) {
        const nb = Math.ceil(durMs / 50), hx = new Float64Array(nb), hy = new Float64Array(nb);
        let j = 0;
        for (let i = 0; i < nb; i++) {
            const t = i * 50;
            while (j < hipL.length - 2 && hipL[j + 1].t < t) j++;
            const a = hipL[j], b = hipL[Math.min(j + 1, hipL.length - 1)];
            const f = b.t > a.t && b.t - a.t <= 600 ? clamp((t - a.t) / (b.t - a.t), 0, 1) : (t >= b.t ? 1 : 0);
            hx[i] = (a.hip[0] + (b.hip[0] - a.hip[0]) * f) / T; hy[i] = (a.hip[1] + (b.hip[1] - a.hip[1]) * f) / T;
        }
        // minus the 1.2 s average (no drift), the main direction every 3 s, + = the quicker way
        const hp = v => { const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + v[i]; return v.map((x, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return x - (pre[b] - pre[a]) / (b - a); }); };
        const px = hp(hx), py = hp(hy), th = new Float64Array(nb); side = new Float64Array(nb);
        let ux = 1, uy = 0;
        for (let a = 0; a < nb; a += 60) {
            const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
            for (let i = a; i < b; i++) { sxx += px[i] * px[i]; syy += py[i] * py[i]; sxy += px[i] * py[i]; }
            const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
            if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
            ux = nx; uy = ny;
            for (let i = a; i < b; i++) { th[i] = px[i] * ux + py[i] * uy; side[i] = Math.abs(ux); }
        }
        let fwd = 0, back = 0;
        for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
        const sg = back > fwd ? -1 : 1;
        thrust = Array.from(th, x => Math.round(sg * x * 1000) / 1000);
    }
    // CoTracker3 (Pro, every frame): 64 points on the bodies, their swing along the main direction – the most exact
    // back-and-forth there is. Only where it covered most of the video; + = the quicker way (the thrust in)
    let ctThrust = null;
    const ctp = L.filter(l => l.ct != null).map(l => [l.t, l.ct]);
    if (ctp.length >= L.length * .6) {
        const s = series(ctp, durMs);
        if (s) {
            let fwd = 0, back = 0;
            for (let i = 1; i < s.length; i++) { const d = s[i] - s[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            // pixels → about the pose's size (its typical swing ~0.1)
            const ab = Array.from(s, Math.abs).sort((a, b) => a - b), ref = Math.max(.5, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            ctThrust = Array.from(s, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    // 1.3.0, CoTracker3's fastest spot: what moves against the body – a dildo, a hand, bouncing breasts (user: "Sadly no
    // dildo thrust are there. only the body movement" / "the breast jiggle is not noticable")
    // 1.3.1, the fast shaking: the picture's mass from frame to frame (Rust: profiles / shift) – a twerk or a quick
    // bounce under motion blur that the pose AI and CoTracker see only as the slow sway under it (ro0Xi0Xb's twerk:
    // 2.1 a second here, 1.1 there). Its main direction every 3 s, + = the quicker way, at the others' size.
    let shakeT = null;
    const shp = L.filter(l => Array.isArray(l.shk)).map(l => [l.t, l.shk]);
    if (shp.length >= L.length * .6) {
        const sx = series(shp.map(([t, v]) => [t, v[0]]), durMs), sy = series(shp.map(([t, v]) => [t, v[1]]), durMs);
        if (sx && sy) {
            const nb = Math.min(sx.length, sy.length), th = new Float64Array(nb);
            let ux = 0, uy = 1;
            for (let a = 0; a < nb; a += 60) {
                const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
                for (let i = a; i < b; i++) { sxx += sx[i] * sx[i]; syy += sy[i] * sy[i]; sxy += sx[i] * sy[i]; }
                const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
                if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
                ux = nx; uy = ny;
                for (let i = a; i < b; i++) th[i] = sx[i] * ux + sy[i] * uy;
            }
            let fwd = 0, back = 0;
            for (let i = 1; i < nb; i++) { const d = th[i] - th[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            const ab = Array.from(th, Math.abs).sort((a, b) => a - b), ref = Math.max(.3, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            shakeT = Array.from(th, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    let ctFast = null;
    const cfp = L.filter(l => l.ctf != null).map(l => [l.t, l.ctf]);
    if (cfp.length >= L.length * .6) {
        const s = series(cfp, durMs);
        if (s) {
            let fwd = 0, back = 0;
            for (let i = 1; i < s.length; i++) { const d = s[i] - s[i - 1]; if (d > 0) fwd += d * d * d; else back -= d * d * d; }
            const ab = Array.from(s, Math.abs).sort((a, b) => a - b), ref = Math.max(.3, ab[Math.floor(ab.length * .75)] || 0);
            const sg = back > fwd ? -1 : 1;
            ctFast = Array.from(s, x => Math.round(sg * x / ref * .1 * 1000) / 1000);
        }
    }
    // 1.3.18 – the hand at the crotch (user: "how do we handle female masturbation with hands?" → "Build it"): the wrist
    // finds the hand, a box at the fingers gives its own move frame to frame (Rust: hand_moves). Added up in torso
    // lengths, its main direction every 3 s, at the others' size – plus how near the hand is to the hips (50 ms steps)
    let handT = null, handNear = null, handRef = 1;
    // 1.15.0 – where the hand itself is followed (hands.rs: 21 points on it), that's its move, and it counts where it's at work at a
    // shown part, or where the scene is a handjob / masturbating; else the wrist's guess as before. A hand is about a third of a torso
    const real = L.some(l => Array.isArray(l.hw)), HAND_ACT = new Set(['hand', 'solo']);
    const hnp = L.map(l => {
        const w = l.hw, at = w && (w[0] >= .5 || HAND_ACT.has(actOf[Math.floor(l.t / 1000)]));
        if (w && (at || !l.hnd)) return { t: l.t, torso: 100, hnd: [at ? .3 : 9, w[1] * 33, w[2] * 33] };
        return l.hnd ? l : null;
    }).filter(Boolean);
    if (hnp.length >= L.length * (real ? .1 : .3)) {
        let hx = 0, hy = 0; const px = [], py = [];
        for (const l of hnp) { const tor = Math.max(20, l.torso || 0); hx += l.hnd[1] / tor; hy += l.hnd[2] / tor; px.push([l.t, hx]); py.push([l.t, hy]); }
        const sx = series(px, durMs), sy = series(py, durMs);
        if (sx && sy) {
            const nb = Math.min(sx.length, sy.length), th = new Float64Array(nb);
            let ux = 0, uy = 1;
            for (let a = 0; a < nb; a += 60) {
                const b = Math.min(nb, a + 60); let sxx = 0, syy = 0, sxy = 0;
                for (let i = a; i < b; i++) { sxx += sx[i] * sx[i]; syy += sy[i] * sy[i]; sxy += sx[i] * sy[i]; }
                const ang = .5 * Math.atan2(2 * sxy, sxx - syy); let nx = Math.cos(ang), ny = Math.sin(ang);
                if (nx * ux + ny * uy < 0) { nx = -nx; ny = -ny; }
                ux = nx; uy = ny;
                for (let i = a; i < b; i++) th[i] = sx[i] * ux + sy[i] * uy;
            }
            const ab = Array.from(th, Math.abs).sort((a, b) => a - b), ref = Math.max(.004, ab[Math.floor(ab.length * .75)] || 0);
            handRef = ref / .1 / .33;   // (back to hand sizes)
            handT = Array.from(th, x => Math.round(x / ref * .1 * 1000) / 1000);
            handNear = new Float64Array(nb).fill(9); let j = 0;
            if (real) for (const l of hnp) { const i = Math.floor(l.t / 50); if (i < nb) handNear[i] = l.hnd[0]; }
            else for (let i = 0; i < nb; i++) { const t = i * 50; while (j < hnp.length - 1 && hnp[j + 1].t <= t) j++; if (Math.abs(hnp[j].t - t) < 400) handNear[i] = hnp[j].hnd[0]; }
        }
    }
    // per stretch the most regular of them – her hips (pose), CoTracker, GoblinScript (user: "with dances it is quite
    // difficult to see a pattern, even when the lady is clearly swinging her hips"). CoTracker finds each window's
    // direction in 0.53 s – shorter than a dance swing, so on dances her hips are clearer; on a ride CoTracker is. And
    // GoblinScript (trained on people's scripts) was by far the clearest on the 3-minute dildo video (0.35 vs 0.08),
    // but was never used while CoTracker was there (0.28.21). One clearly more regular over the whole video (+0.15):
    // that one all through (a fade between swings that aren't in step makes extra turns); else every 1 s the 4 s
    // around it – another one takes over where it swings clearly more regularly (+0.08); 0.5 s fades between.
    const reg = (x, a, b) => {   // autocorrelation peak, lags 0.3 … 2.5 s
        let m = 0; for (let i = a; i < b; i++) m += x[i]; m /= Math.max(1, b - a);
        let e0 = 0; for (let i = a; i < b; i++) e0 += (x[i] - m) ** 2;
        if (e0 <= 1e-9) return 0;
        let best = 0;
        for (let L = 4; L <= 50 && L < (b - a) / 2; L++) { let c = 0; for (let i = a + L; i < b; i++) c += (x[i] - m) * (x[i - L] - m); best = Math.max(best, c / e0 * (b - a) / (b - a - L)); }
        return best;
    };
    const cands = [];
    if (ctThrust) cands.push(['cotracker', ctThrust]);
    if (ctFast) cands.push(['ctfast', ctFast]);
    if (shakeT) cands.push(['shake', shakeT]);
    if (thrust) cands.push(['pose', thrust]);
    if (handT) cands.push(['hand', handT]);   // (1.3.18 – only where a hand is at the crotch, see below)
    if (gobThrust?.length) {   // GoblinScript's strokes, at the others' size (its typical swing ~0.1)
        const ab = Array.from(gobThrust, Math.abs).sort((a, b) => a - b), ref = Math.max(1e-3, ab[Math.floor(ab.length * .75)] || 0);
        cands.push(['goblin', Array.from(gobThrust, x => Math.round(x / ref * .1 * 1000) / 1000)]);
    }
    let move = null, moveSrc = '', moveLead = null;
    // 1.3.18 – the scene decides what may lead (user: "how does the software know what to track then? hand, dildo, body,
    // hips???" → "Build it"): where a hand is at the crotch and the bodies swing without a clear rhythm, the hand leads
    // (fingering, rubbing); where they ride / have sex / dance, the quickest spot (often a bouncing breast) counts less;
    // on a dance her hips a bit more. Regularity then picks among what fits.
    const BODY = new Set(['pose', 'cotracker', 'shake', 'goblin']), BOUNCY = new Set(['ride', 'doggy', 'missionary', 'sex', 'dance']);
    // how much her hips move, second by second (the spread of the hip point in torso lengths) – the other trackers see a
    // moving hand as "the bodies swing" too; the hips don't (Indigo, fingering: 0.006–0.043; a dildo ride: 0.039–0.11)
    const hipSwing = Array.from({ length: secs }, (_, sec) => {
        const ls = L.filter(l => l.t >= sec * 1000 && l.t < (sec + 1) * 1000 && l.hip?.[0] > 0);
        if (ls.length < 5) return 1;
        const mx = ls.reduce((a, l) => a + l.hip[0], 0) / ls.length, my = ls.reduce((a, l) => a + l.hip[1], 0) / ls.length;
        const sd = Math.sqrt(ls.reduce((a, l) => a + (l.hip[0] - mx) ** 2 + (l.hip[1] - my) ** 2, 0) / ls.length);
        const tor = ls.map(l => l.torso || 0).sort((a, b) => a - b)[ls.length >> 1] || 1;
        return sd / Math.max(20, tor);
    });
    const sceneOf = (a, b) => {
        let near = 0, cnt = 0, hs = 0, hn = 0; const acts = {};
        for (let i = a; i < b; i++) { if (handNear) { cnt++; if (handNear[Math.min(handNear.length - 1, i)] < .8) near++; } const k = actOf[Math.floor(i / 20)] || ''; acts[k] = (acts[k] || 0) + 1; }
        for (let sec = Math.floor(a / 20); sec < Math.ceil(b / 20) && sec < secs; sec++) { hs += hipSwing[sec]; hn++; }
        const act = Object.entries(acts).filter(x => x[0]).sort((x, y) => y[1] - x[1])[0]?.[0] || '';
        return { near: cnt ? near / cnt : 0, act, hips: hn ? hs / hn : 1 };
    };
    const mult = (src, sc) => src === 'hand' ? (sc.near >= .6 ? 1 : 0) : src === 'ctfast' && BOUNCY.has(sc.act) ? .6 : src === 'pose' && sc.act === 'dance' ? 1.15 : 1;
    if (cands.length === 1 && cands[0][0] !== 'hand') [moveSrc, move] = cands[0];
    else if (cands.length > 1) {
        const n = Math.min(...cands.map(c => c[1].length));
        const all = sceneOf(0, n), hi = cands.findIndex(c => c[0] === 'hand');
        const g = cands.map((c, j) => reg(c[1], 0, n) * mult(c[0], all)), order = g.map((_, k) => k).sort((x, y) => g[y] - g[x]), top = order[0];
        const pick = new Int8Array(n).fill(top);
        // a hand at the crotch somewhere: always stretch by stretch (the hand may lead there)
        let handSome = false;
        if (hi >= 0) for (let c = 0; c < n && !handSome; c += 20) handSome = sceneOf(Math.max(0, c - 40), Math.min(n, c + 40)).near >= .6;
        if (handSome || !(g[top] > g[order[1]] + .15)) {
            let prev = top;
            for (let c = 0; c < n; c += 20) {
                const a = Math.max(0, c - 40), b = Math.min(n, c + 40), sc = sceneOf(a, b), r = cands.map(cd => reg(cd[1], a, b));
                const s2 = r.map((v, j) => v * mult(cands[j][0], sc));
                let k = s2.indexOf(Math.max(...s2));
                if (prev !== k && s2[k] < s2[prev] + .08 && mult(cands[prev][0], sc) > 0) k = prev;   // no flicker
                // the hand leads where it's at the crotch, it moves, and the bodies don't swing clearly
                if (hi >= 0 && sc.near >= .6) {
                    const bodyBest = Math.max(0, ...r.filter((_, j) => BODY.has(cands[j][0])));
                    let e = 0; for (let i = a; i < b; i++) e += Math.abs(cands[hi][1][i]);
                    // (1.15.0) … and where the picture's own shaking is much more regular, the fingers are too fast to follow: that one
                    let here = 0; for (let i = c; i < Math.min(n, c + 20); i++) if (handNear[i] < .8) here++;   // (and it's there right now)
                    // a hand that's followed leads where it really moves – but not where something else swings much more regularly
                    // and as fast: then the fingers are too quick to follow, or the hand only goes along with the bodies
                    const turns = x => { let m = 0; for (let i = a; i < b; i++) m += x[i]; m /= b - a; let z = 0; for (let i = a + 1; i < b; i++) z += (x[i] - m) * (x[i - 1] - m) < 0; return z; };
                    const a1 = Math.max(0, c - 20), b1 = Math.min(n, c + 40); let sq = 0; for (let i = a1; i < b1; i++) sq += cands[hi][1][i] ** 2;
                    const amp = Math.sqrt(sq / Math.max(1, b1 - a1)) * handRef, th = real ? turns(cands[hi][1]) : 0;
                    const rival = real && cands.some((cd, j) => { if (j === hi) return false; const q = turns(cd[1]); return (r[j] >= (r[j] >= .8 ? r[hi] : r[hi] + .25) && q >= .85 * th) || (cd[0] !== 'pose' && r[j] >= Math.max(.45, r[hi] - .05) && q >= 1.6 * th); });
                    const lead = !real ? bodyBest < .35 || sc.hips < .035 : here >= 8 && amp >= .06 && !rival && !(sc.hips >= .1 && r[hi] < bodyBest - .15) && !(BOUNCY.has(sc.act) && r[hi] < bodyBest + .1);
                    if (lead && e / Math.max(1, b - a) > .008) k = hi;
                    else if (real && k === hi) { const s3 = s2.map((v, j) => j === hi ? -1 : v); k = s3.indexOf(Math.max(...s3)); }
                }
                if (mult(cands[k][0], sc) === 0) k = order.find(j => mult(cands[j][0], sc) > 0) ?? top;
                pick.fill(k, c, Math.min(n, c + 20)); prev = k;
            }
        }
        const wts = cands.map((_, k) => Array.from({ length: n }, (_, i) => { let t = 0, m = 0; for (let j = Math.max(0, i - 5); j <= Math.min(n - 1, i + 5); j++) { t += pick[j] === k ? 1 : 0; m++; } return t / m; }));
        move = Array.from({ length: n }, (_, i) => Math.round(cands.reduce((acc, c, k) => acc + wts[k][i] * c[1][i], 0) * 1000) / 1000);
        const share = wts.map(w => w.reduce((x, y) => x + y, 0) / Math.max(1, n));
        // (1.3.18) which one leads, second by second – for the AI tab and the log
        moveLead = Array.from({ length: Math.ceil(n / 20) }, (_, sec) => cands[pick[Math.min(n - 1, sec * 20 + 10)]][0]);
        moveSrc = cands.map((c, k) => [c[0], share[k]]).filter(x => x[1] >= .1).sort((x, y) => y[1] - x[1]).map(x => x[0]).join('+');
    }
    // a dance without JoyCaption's word (it said "dance" 0 times on 10 real videos – and a smaller card has no
    // JoyCaption): her hips swing left–right, regularly, alone in the picture, no penis around and no other scene word.
    // Such seconds get "#dance" – both turns of the swing are a hit then (grind.rs).
    if (thrust && side) {
        const nb = thrust.length, penis = sight.penis || [];
        for (let s = 0; s < secs; s++) {
            if (actOf[s] || (seen[s] || '').includes('#')) continue;
            const ls = L.filter(l => l.t >= s * 1000 && l.t < (s + 1) * 1000);
            if (ls.length < 3 || ls.filter(l => l.people <= 1).length < ls.length * .7 || ls.filter(l => l.hip[0] > 0).length < ls.length * .6) continue;
            if (penis.some(([a, b]) => b >= s * 1000 - 2000 && a < (s + 1) * 1000 + 2000)) continue;
            const c = s * 20 + 10, a = Math.max(0, c - 40), b = Math.min(nb, c + 40);
            if (b - a < 40) continue;
            let sd = 0, sw = 0; for (let i = a; i < b; i++) { sd += thrust[i] * thrust[i]; sw += side[i]; }
            sd = Math.sqrt(sd / (b - a)); sw /= b - a;
            if (sw >= .8 && sd >= .04 && reg(thrust, a, b) >= .45) seen[s] = (seen[s] ? seen[s].split('+') : []).concat('#dance').sort().join('+');
        }
    }
    return { nudity, seen, onset, solo, thrust, pov, depthThrust, ctThrust, move, moveSrc, moveLead, sight };
}
/** what the movement followed ("cotracker+goblin" …; after a | what else was looked at) → words */
const MOVE_NAMES = { hand: ['the hand', 'the hand (its own move)'], cotracker: ['CoTracker', 'CoTracker (64 points on the bodies)'], ctfast: ['the quickest spot', 'the quickest spot (a toy, a hand, a bounce – CoTracker)'], shake: ['the shaking', 'the fast shaking (how the picture moves from frame to frame)'], pose: ['her hips', 'her hips (pose AI)'], goblin: ['GoblinScript', 'GoblinScript (trained on people\'s scripts)'], depth: ['POV depth', 'toward the camera (depth AI, POV)'], track: ['tracking', "steamytoy's own tracking"] };
function moveLabel(src, long = false) {
    const parts = String(src || '').split('|')[0].split('+').filter(Boolean);
    if (!parts.length) return '';
    return parts.map(x => (MOVE_NAMES[x] || [x, x])[long ? 1 : 0]).join(' + ') + (long && parts.length > 1 ? ' – per stretch whichever swings more regularly' : '');
}
/** steamytoy Pro: GoblinScript set up? ({ exe, ffmpeg, ok } – null = couldn't ask) */
let GOBLIN = null;
async function goblinCheck() { try { GOBLIN = await invoke('goblin_status'); } catch (_) { GOBLIN = null; } }
/** 1.4.10 – is Pro's AI complete now? FFmpeg and the models were only looked at when steamytoy started (and once the AI
 *  found them missing, never again): after the download in Pro's window, Make kept opening that window – until a restart
 *  (user: "it keeps showing me the download popup!!! It is fixed after a restart, but still") */
async function proRecheck() {
    await goblinCheck(); await proReadyCheck();
    try {
        const L = (await invoke('pro_check'))?.list;
        if (L) WATCH_NA = !L.ffmpeg_here || (L.rows || []).some(r => !r.here && r.need === 'core');
    } catch (_) {}
}
/** GoblinScript's points (ms, position; 0 = deep) → the bodies' back-and-forth, 20 per second, + = in */
function thrustFromGoblin(acts, durMs) {
    const nb = Math.ceil(durMs / 50), pos = new Float64Array(nb); let j = 0;
    for (let i = 0; i < nb; i++) {
        const t = i * 50;
        while (j < acts.length - 2 && acts[j + 1][0] < t) j++;
        const [t0, p0] = acts[j], [t1, p1] = acts[Math.min(j + 1, acts.length - 1)];
        pos[i] = t <= t0 ? p0 : t >= t1 ? p1 : p0 + (p1 - p0) * (t - t0) / (t1 - t0);
    }
    const pre = new Float64Array(nb + 1); for (let i = 0; i < nb; i++) pre[i + 1] = pre[i] + pos[i];
    return Array.from(pos, (p, i) => { const a = Math.max(0, i - 12), b = Math.min(nb, i + 12); return Math.round(-(p - (pre[b] - pre[a]) / (b - a)) * 10) / 1000; });
}
/** the AI view: boxes with names over the video. (1.5.10, user: "can we make it so the AI view boxes get tracked for every
 *  frame?") The boxes are found once per video, on every frame, and drawn for exactly the frame on the screen. Where that
 *  isn't done yet (or can't be: no FFmpeg), the small model looks live, about 4 times a second, as before. */
/** (1.15.0) a hand's 21 points in frame j of its track → [[x, y], …] (0 … 1 of the picture), see hands.rs */
function handPts(k, j) {
    const s = k.p?.[j], b = k.b[j]; if (!s || !b) return null;
    const n = i => parseInt(s.substr(i * 2, 2), 36) / 1295;
    return Array.from({ length: 21 }, (_, i) => [(b[0] + (b[2] - b[0]) * n(i * 2)) / 10000, (b[1] + (b[3] - b[1]) * n(i * 2 + 1)) / 10000]);
}
const HAND_LINES = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]];
/** the fingers in the AI view: thin lines in the hand's colour with a dark edge, the tips as dots */
function drawHand(g, pts, col, lw, dpr) {
    g.save(); g.lineJoin = g.lineCap = 'round';
    const path = () => { g.beginPath(); for (const l of HAND_LINES) l.forEach((i, n) => n ? g.lineTo(...pts[i]) : g.moveTo(...pts[i])); g.stroke(); };
    const size = Math.hypot(pts[9][0] - pts[0][0], pts[9][1] - pts[0][1]), w = Math.min(lw, Math.max(dpr, size / 14));
    const a = g.globalAlpha; g.globalAlpha = a * .45; g.strokeStyle = '#0a0a0e'; g.lineWidth = w + 2 * dpr; path();
    g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w; path();
    for (const i of [4, 8, 12, 16, 20]) { g.fillStyle = col; g.beginPath(); g.arc(...pts[i], w * 1.5 + .5 * dpr, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(...pts[i], w * .7, 0, Math.PI * 2); g.fill(); }
    g.restore();
}
let aiView = false, aiBusy = false, aiTimer = 0;
function setupAiView() {
    const stage = $('#stage'); if (!stage || $('#ai-view')) return;
    const cv = document.createElement('canvas'); cv.id = 'ai-boxes'; cv.className = 'ai-boxes hidden'; stage.append(cv);
    const b = document.createElement('button'); b.id = 'ai-view'; b.className = 'ai-view-btn s-btn';
    b.title = 'Show what the AI sees – boxes around the body parts it finds'; b.textContent = '🧠 AI view on the video';
    ($('#b2-ai') || stage).prepend(b);   // in the AI tab – nothing on the video's corners
    const ng = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); ng.canvas.width = ng.canvas.height = 320;
    const draw = found => {
        const v = video(); const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
        if (!v.videoWidth) return;
        // where the picture sits in the stage (object-fit: contain)
        const s = Math.min(cv.width / v.videoWidth, cv.height / v.videoHeight), ox = (cv.width - v.videoWidth * s) / 2, oy = (cv.height - v.videoHeight * s) / 2;
        g.font = `600 ${12 * dpr}px Inter, Segoe UI, sans-serif`; g.lineWidth = aiO.thick * dpr;
        // (1.3.24) the AI view's options (▾ next to 🧠 AI view): how strong, labels, the score, which body parts, filled
        found = found.filter(f => AI_MORE[f.part] ? aiO.parts[f.part] : aiO.parts[f.part] !== false);
        g.globalAlpha = aiO.a;
        for (const f of found) {
            const bx = f.b ? { x: f.b[0] * v.videoWidth, y: f.b[1] * v.videoHeight, w: (f.b[2] - f.b[0]) * v.videoWidth, h: (f.b[3] - f.b[1]) * v.videoHeight } : aiToVideo([f], v), col = AI_COL[f.part] || AI_MORE[f.part]?.[1] || '#fff';
            const x = ox + bx.x * s, y = oy + bx.y * s, w = bx.w * s, h = bx.h * s;
            if (aiO.fill) { g.fillStyle = col + '2e'; g.fillRect(x, y, w, h); }
            if (f.pts && aiO.fingers) drawHand(g, f.pts.map(q => [ox + q[0] * v.videoWidth * s, oy + q[1] * v.videoHeight * s]), col, aiO.thick * dpr, dpr);
            g.strokeStyle = col; g.lineWidth = aiO.thick * dpr; g.strokeRect(x, y, w, h);
            if (!aiO.labels) continue;
            const label = (PART_NAME[f.part] || AI_MORE[f.part]?.[0] || f.part) + (aiO.score ? ` ${Math.round(f.score * 100)} %` : ''), tw = g.measureText(label).width + 8 * dpr;
            g.fillStyle = col; g.fillRect(x, Math.max(0, y - 17 * dpr), tw, 17 * dpr);
            g.fillStyle = '#0a0a0e'; g.fillText(label, x + 4 * dpr, Math.max(0, y - 17 * dpr) + 12.5 * dpr);
        }
        g.globalAlpha = 1;
        if (!found.length && aiO.labels && !aiMoreOn()) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('AI: nothing uncovered here', ox + 10 * dpr, oy + 22 * dpr); }
    };
    // ---- the boxes of every frame: aiTr = { key, fps, frames (looked at so far), tracks, done, bad, at (when it stopped), all (the hands too), hands }
    let aiTr = null, shownT = -1, unBoxes = null, frameCb = 0;
    aiTracksFn = () => aiTr && aiTr.key === cur?.info?.key ? aiTr : null;
    const say = () => { if (video().paused) drawScriptView(); const s = bar.querySelector('span'), dur = video().duration, pc = aiTr && !aiTr.all && !aiTr.bad && dur > 0 ? Math.min(99, Math.round((aiTr.done ? aiTr.hands_at || 0 : aiTr.frames) / (aiTr.fps || 30) / dur * 100)) : null; if (s) s.textContent = '🧠 AI view' + (pc != null ? (aiTr.done ? ` · hands ${pc} %` : ` · ${pc} %`) : ''); };
    const follow = async () => {
        const key = cur?.info?.key, path = cur?.info?.video_path;
        if (!key || !path || !GOBLIN?.ffmpeg || WATCH_NA) return;
        // (1.9.0) faces and so on are wanted, but these boxes are from before: the video is looked at once more
        const hands = aiO.parts.hand !== false, old = aiTr?.key === key && aiTr.all && (((aiTr.v || 1) < 2 && aiMoreOn()) || (hands && !aiTr.asked));
        if (aiTr?.key === key && !old && !(aiTr.at && performance.now() - aiTr.at > 4000)) return;
        const tr = aiTr = { key, fps: 0, frames: 0, tracks: [], done: false, all: false, asked: hands, bad: false, at: 0, t0: performance.now(), last: 0 }; say();
        try {
            if (!unBoxes) unBoxes = await listen('ai-boxes', x => { if (aiTr?.key === x?.[0] && !aiTr.all) { Object.assign(aiTr, x[1], { at: 0, last: performance.now() }); say(); } });
            const r = await invoke('ai_boxes', { key, videoPath: path, all: aiMoreOn(), hands });
            if (!r?.tracks) tr.bad = true; else if (aiTr === tr) Object.assign(tr, r, { all: true });
        } catch (e) { if (String(e?.message || e) === 'stopped') tr.at = performance.now(); else { tr.bad = true; console.warn('ai_boxes', e); } }
        if (aiTr === tr) say();
    };
    /** the boxes at t (seconds) – null where nobody has looked yet */
    const boxesAt = t => {
        const tr = aiTr; if (!tr || tr.key !== cur?.info?.key || !tr.fps) return null;
        let f = t * tr.fps; if (tr.done) f = Math.min(f, tr.frames - 1);
        const i = Math.floor(f + .02), u = clamp(f - i, 0, 1); if (i >= tr.frames) return null;
        const out = [];
        for (const k of tr.tracks) {
            const a = k.b[i - k.from]; if (!a) continue; const b = k.b[i - k.from + 1] || a;
            const f1 = { part: k.part, score: a[4] / 100, b: [0, 1, 2, 3].map(q => (a[q] + (b[q] - a[q]) * u) / 10000) };
            if (k.p) { const A = handPts(k, i - k.from), B = u > 0 && handPts(k, i - k.from + 1); f1.pts = A && B ? A.map((q, n) => [q[0] + (B[n][0] - q[0]) * u, q[1] + (B[n][1] - q[1]) * u]) : A; }
            out.push(f1);
        }
        return out;
    };
    const onFrame = (now, meta) => {
        if (!aiView) return;
        shownT = roundTime(meta.mediaTime); const bs = boxesAt(shownT); if (bs) draw(bs); else if (canFollow()) wipe();
        frameCb = video().requestVideoFrameCallback(onFrame);
    };
    const wipe = () => cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    /** can the boxes of every frame come at all? (they need FFmpeg) */
    const canFollow = () => !!GOBLIN?.ffmpeg && !WATCH_NA && !(aiTr?.bad && aiTr.key === cur?.info?.key);
    // ---- 1.6.0 – it looks first, then the video starts (user: "the ai view boxes do lag again sometimes, right at the start for
    // a second. Maybe wait for them to finish then load video? Maybe with a buffering thing on the video"). 1.9.0: it waits until
    // the AI view is done, before 4 s at most (user: "the video should Pause when this is still loading"), also when you switch
    // it on while a video plays. A click, or Play, starts it at once – then it doesn't wait for that video again.
    // Nothing plays before, so the toy waits too. Pause, Stop, another tab or another video end the waiting: nothing starts by itself
    // 1.16.1 (user: "when the video isnt played yet and the ai view is finished, it starts playing by itself"): after more than 8 s it
    // only says it's ready. It goes on alone if it was already playing, or comes from the queue. Play or the space bar while it waits stops it
    const ring = document.createElement('div'); ring.className = 'ai-wait hidden'; ring.innerHTML = '<i></i><span></span><small>Click to start now</small>'; stage.append(ring);
    const vid = video(), P0 = HTMLMediaElement.prototype; let held = null, skipped = '', goesOn = false;
    const done = () => { if (held.on || performance.now() - held.t0 < 8000) { letGo(true); return; } letGo(false); toast('The AI view is ready. Press Play'); };
    waitCancel = () => { if (!held) return false; letGo(false); msg('Not started'); return true; };
    playOn = () => { goesOn = true; return vid.play(); };
    const letGo = play => { if (!held) return; clearInterval(held.iv); held = null; ring.classList.add('hidden'); if (play) P0.play.call(vid).catch(() => {}); };
    const ready = () => !!aiTr && aiTr.key === cur?.info?.key && (aiTr.done || aiTr.bad);
    const inGen = () => $('#v-fun').classList.contains('on') && !vid.classList.contains('hidden');
    vid.play = function () {
        const key = cur?.info?.key, on = goesOn; goesOn = false;
        if (held) { skipped = key; letGo(false); return P0.play.call(vid); }
        if (!aiView || !key || skipped === key || auFlow || !canFollow() || !inGen() || vid.readyState < 1) return P0.play.call(vid);
        follow();
        if (ready()) return P0.play.call(vid);
        const t0 = performance.now(); let n = -1, moved = t0; held = { on, t0 };
        held.iv = setInterval(() => {
            const now = performance.now(), tr = aiTr, part = tr?.fps && vid.duration ? Math.min(1, tr.frames / tr.fps / vid.duration) : 0;
            if (cur?.info?.key !== key || !inGen()) { letGo(false); return; }
            if (ready()) { done(); return; }
            if ((tr?.frames || 0) !== n) { n = tr?.frames || 0; moved = now; }
            if (now - moved > 20000) { skipped = key; done(); return; }   // (it doesn't get on, e.g. the graphics card is busy with a script)
            if (now - t0 < 150) return;   // (kept boxes are here at once)
            const left = part > .02 && tr.last > tr.t0 ? (tr.last - tr.t0) / 1000 * (1 - part) / part : 0;
            ring.classList.remove('hidden'); ring.querySelector('i').style.setProperty('--p', part * 100 + '%');
            ring.querySelector('span').textContent = `AI is looking · ${Math.min(99, Math.round(part * 100))} %` + (left >= 90 ? ` · about ${Math.round(left / 60)} min` : left >= 3 ? ` · about ${Math.round(left)} s` : '');
        }, 60);
        return Promise.resolve();
    };
    vid.pause = function () { letGo(false); return P0.pause.call(vid); };
    vid.addEventListener('emptied', () => letGo(false));
    ring.onclick = e => { e.stopPropagation(); skipped = cur?.info?.key || ''; letGo(true); };
    const look = async () => {
        clearTimeout(aiTimer);
        if (!aiView) return;
        const v = video(), t = v.paused && Math.abs(shownT - v.currentTime) < .05 ? shownT : v.currentTime;
        if (v.videoWidth && !v.classList.contains('hidden')) follow();
        const bs = v.videoWidth ? boxesAt(t) : null;
        if (bs) { if (v.paused || !v.requestVideoFrameCallback) draw(bs); }
        else if (canFollow()) wipe();   // (1.6.0: the boxes of every frame are on their way – no late ones meanwhile)
        else if (!aiBusy && v.videoWidth && !v.classList.contains('hidden')) {
            aiBusy = true;
            try { const r = await invoke('pro_detect', { frames: [aiFrame(v, ng)] }); if (aiView && !boxesAt(v.currentTime)) draw(r[0][1]); }
            catch (e) { aiView = false; toast(`⚠ Warning: the AI couldn't look: ${e?.message || e}`); }
            aiBusy = false;
        }
        aiTimer = setTimeout(look, 250);
    };
    // a switch in the player bar, next to "Script shown" – always at hand (the AI tab's button does the same)
    const bar = document.createElement('button'); bar.id = 'ai-view-bar'; bar.className = 'reveal-btn ai-bar-btn';
    bar.title = 'AI view: boxes around what the AI sees (Pro)'; bar.innerHTML = '<span>🧠 AI view</span>';
    $('#reveal')?.before(bar);
    const set = (on, persist) => {
        on = on && isPro() && !proHidden();   // (1.0.3: never in Classic or with Pro hidden)
        if (aiMenuOpen()) setTimeout(() => pbMenuRender(), 0);
        aiView = on;
        b.classList.toggle('on', on); bar.classList.toggle('on', on); cv.classList.toggle('hidden', !on);
        b.textContent = on ? '🧠 AI view on the video · on' : '🧠 AI view on the video';
        clearTimeout(aiTimer); if (frameCb) { video().cancelVideoFrameCallback?.(frameCb); frameCb = 0; }
        if (on) {
            look(); frameCb = video().requestVideoFrameCallback?.(onFrame) || 0;
            if (persist) skipped = '';
            if (!vid.paused && inGen()) { P0.pause.call(vid); playOn().catch(() => {}); }   // it goes on by itself when the boxes are there
        } else {
            cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
            if (aiTr && !aiTr.all) { aiTr = null; invoke('ai_boxes_stop').catch(() => {}); } say(); if (held) done();
        }
        aiRedraw = on ? () => { clearTimeout(aiTimer); look(); } : null;
        if (persist) try { localStorage.setItem('st-aiview', on ? '1' : '0'); } catch (_) {}
        drawScriptView();   // (1.13.0: the line above the script comes and goes with it)
    };
    b.onclick = e => { e.stopPropagation(); set(!aiView, true); };
    bar.onclick = e => { e.stopPropagation(); set(!aiView, true); };
    // off by default (1.1.1, user: "Why is AI view enabled by default?" – it was the old Pro app's check tool); the 🧠 AI view
    // switch turns it on and it's remembered. Classic: the switch isn't there at all
    aiViewSyncFn = () => {
        const pro = isPro() && !proHidden(); bar.classList.toggle('hidden', !pro); bar.closest('.pb-split')?.classList.toggle('hidden', !pro);
        let was = '0'; try { was = localStorage.getItem('st-aiview') ?? '0'; } catch (_) {}
        if ((pro && was === '1') !== aiView) set(pro && was === '1', false);
    };
    aiViewSyncFn();
}
/** hoisted on purpose – applyProHidden / setGenMode can run before the AI view exists */
var aiViewSyncFn = null, aiRedraw = null, aiTracksFn = null;
/** the AI view's waiting: stop it (true = it was waiting), and a play that goes on by itself however long it takes */
var waitCancel = () => false, playOn = () => video().play();
// ---- the AI view's own options (the menu at the player bar's 🧠 switch)
const AI_O_DEF = () => ({ a: 1, thick: 2, labels: true, score: true, fill: false, fingers: true, parts: Object.fromEntries([...Object.keys(AI_COL), 'chest'].map(k => [k, k === 'hand' || turnList().includes(k === 'anus' ? 'ass' : k)])) });
var aiO = (() => { try { const s = JSON.parse(localStorage.getItem('st-aiview-opts') || 'null'); const d = AI_O_DEF(); return s ? { ...d, ...s, parts: { ...d.parts, ...(s.parts || {}) } } : d; } catch (_) { return AI_O_DEF(); } })();
function aiOSave() { try { localStorage.setItem('st-aiview-opts', JSON.stringify(aiO)); } catch (_) {} aiRedraw?.(); drawScriptView(); }
function aiMenuOpen() { return pbMenuFor === 'ai-view-bar' && !$('#pb-menu')?.classList.contains('hidden'); }
/** (1.15.0) the AI view looked, but the two hand models aren't here (Pro was set up before they came) */
const aiNoHands = () => { const t = aiTracksFn?.(); return !!t?.all && t.asked && !t.hands; };
function aiMenu(m) {
    const parts = Object.keys(AI_COL);
    m.innerHTML = `<div class="svm-h"><span>AI view</span><button class="svm-reset">Back to the default</button></div>
        ${pbSw('on', 'Show the boxes on the video', aiView)}
        ${pbRg('a', 'How strong', Math.round(aiO.a * 100))}
        ${pbRg('thick', 'Line width', Math.round(aiO.thick / 4 * 100), 25, 100)}
        ${pbSw('fill', 'Fill the boxes', aiO.fill)}
        ${pbSw('labels', 'Names on the boxes', aiO.labels)}
        ${pbSw('score', 'How sure the AI is (%)', aiO.score && aiO.labels)}
        ${pbSw('fingers', 'Fingers on the hands', aiO.fingers)}
        <i class="svm-sep"></i>
        ${parts.map(p => pbSw('p:' + p, `<b class="pb-dot" style="background:${AI_COL[p]}"></b>${esc(PART_NAME[p] || p)}`, aiO.parts[p] !== false)).join('')}
        ${aiNoHands() ? '<button class="svm-get" id="ai-get-hands">Get the two hand files (8 MB)</button>' : ''}
        <i class="svm-sep"></i>
        ${Object.entries(AI_MORE).map(([p, [n, c]]) => pbSw('p:' + p, `<b class="pb-dot" style="background:${c}"></b>${n}`, !!aiO.parts[p])).join('')}`;
    $$('.svm-r', m).forEach(r => {
        const k = r.dataset.k, sw = r.querySelector('.sw'), rg = r.querySelector('input');
        if (sw) sw.onclick = () => {
            if (k === 'on') { $('#ai-view-bar')?.click(); return; }
            if (k.startsWith('p:')) { const p = k.slice(2); aiO.parts[p] = AI_MORE[p] ? !aiO.parts[p] : aiO.parts[p] === false; }
            else if (k === 'score') { aiO.score = !(aiO.score && aiO.labels); if (aiO.score) aiO.labels = true; }
            else aiO[k] = !aiO[k];
            aiOSave(); aiMenu(m);
        };
        if (rg) rg.oninput = () => { const v = +rg.value / 100; if (k === 'thick') aiO.thick = Math.round(v * 4 * 2) / 2; else aiO[k] = v; r.querySelector('em').textContent = rg.value + ' %'; aiOSave(); };
    });
    const gh = m.querySelector('#ai-get-hands'); if (gh) gh.onclick = () => { $('#pb-menu')?.classList.add('hidden'); openProPop(); };
    m.querySelector('.svm-reset').onclick = () => { aiO = AI_O_DEF(); aiOSave(); aiMenu(m); };
}
function aiViewSync() { if (aiViewSyncFn) aiViewSyncFn(); }
function renderCuts(p) {
    const el = $('#au-cuts'); if (!el) return;
    const busy = cur?.cutScan === 'busy', grind = actE(p);
    el.classList.toggle('hidden', !(busy || p?.cuts_done));
    const cutTxt = p?.cuts?.length ? `✂ <b>${p.cuts.length} cuts</b> in the picture` + (grind ? '' : ' – the beats on them hit harder') : p?.cuts_done ? '✂ No hard cuts in the picture' : '';
    // steamytoy Pro: what the local AI model saw
    let aiTxt = '';
    if (grind) {
        if (busy) aiTxt = `🧠 <b>The AI is looking at the video…</b> ${cur.scanPct || 0} %<span class="au-ai-bar"><i style="width:${cur.scanPct || 0}%"></i></span>`;
        else if (cur?.aiErr) aiTxt = `<span class="warn-t">⚠ Warning:</span> the AI couldn't look: ${esc(cur.aiErr)}`;
        else if (p?.nudity?.length) {
            const from = p.nudity.findIndex(x => x >= .4);
            const th = p.thrust?.length > 1;
            aiTxt = (from >= 0 ? `🧠 AI: <b>nudity from ${fmt(from)}</b> – the coloured strip in the script view shows what it saw` : '🧠 AI: no nudity seen')
                + (th ? ` · it follows <b>${esc(moveLabel(p.thrust_src) || 'the bodies')}</b> (the cyan line in the script view)` : ' · no bodies to follow – it goes by movement and sound')
                + (cur?.scanRate ? ` · looked at ${Math.round(cur.scanRate)} frames a second` : '');
        }
    }
    // steamytoy Pro: GoblinScript – set up or not, and why it didn't help
    let gobTxt = '';
    if (grind && !busy && GOBLIN) {
        if (!GOBLIN.exe) gobTxt = '👺 GoblinScript follows the bodies far better – <a data-gob="exe">choose goblinscript.exe</a>';
        else if (!GOBLIN.ffmpeg) gobTxt = '👺 GoblinScript needs ffmpeg – <a data-gob="ffmpeg">choose ffmpeg.exe</a>';
        else if (cur?.goblinErr) gobTxt = `<span class="warn-t">⚠ Warning:</span> GoblinScript: ${esc(cur.goblinErr)}`;
    }
    el.innerHTML = busy ? (grind ? aiTxt + (cur.gobLine ? `<br>👺 GoblinScript: ${esc(cur.gobLine)}` : '') : '✂ Looking at the picture for cuts…') : [aiTxt, gobTxt, cutTxt].filter(Boolean).join('<br>');
    el.querySelectorAll('[data-gob]').forEach(a => a.onclick = async () => {
        try { GOBLIN = await invoke('goblin_pick', { what: a.dataset.gob }); } catch (e) { fail(e); }
        if (GOBLIN?.ok && cur?.auto) cur.cutScan = null;   // set up now: look again, with GoblinScript
        renderCuts(cur?.auto);
    });
    const maxLen = grind ? 5400 : 1200;
    // steamygrind needs its own look (movement + the AI), even when steamybeat already looked for cuts
    const needs = !p?.cuts_done || (grind && (!p.motion?.length || !p.nudity?.length || !p.thrust?.length || (GOBLIN?.ok && !/goblin/.test(p.thrust_src || '') && !cur?.goblinErr) || (p.ai_fps || 1) < 4 || (GOBLIN?.ffmpeg && !WATCH_NA && ((p.ai_fps || 1) < 5 || !p.ai_onset?.length))))
        // steamytoy Pro: a steamybeat script (PMV) gets the picture too – watched once, then rebuilt with it
        || (!grind && isPro() && GOBLIN?.ffmpeg && !WATCH_NA && ((p?.ai_fps || 0) < 5 || !p?.ai_onset?.length));
    if (cur?.auto && cur.autoPath && needs && !p?.handmade && !cur.cutScan && (cur.info?.duration || 0) <= maxLen) {
        const c = cur; c.cutScan = 'wait';
        setTimeout(() => { if (cur === c) scanCuts(c); }, 2500);
    }
}
/** The picture pass: cuts (and for steamygrind the movement). `first` = a step of making the script: the whole video is
 *  watched before the script is built – progress in the card, no rebuild afterwards (the build comes next). */
async function scanCuts(c, first = false) {
    if (!c?.info?.video_path) { if (c) c.cutScan = 'done'; return; }
    if (!first && (c.cutScan === 'busy' || c.cutScan === 'done')) return;
    // (1.3.25) steamylib's queue: c.bg – no video is open for it; it goes on while it isn't stopped
    const here = () => c.bg ? !c.makeCancel : cur === c, proC = c.bg ? !!c.pro : isPro();
    c.cutScan = 'busy'; c.scanPct = 0; c.aiErr = null; if (!first) renderCuts(c.auto);
    // (as a step of making the script the card shows the progress; afterwards, in the background, a toast says so)
    if (!first && actE(c.auto)) toast('🧠 The AI is looking at the video – a script that follows the action is on its way');
    const v = document.createElement('video');
    // crossOrigin before src: without it the picture can't be read ("tainted canvas") and no cuts / movement are found
    v.crossOrigin = 'anonymous';
    Object.assign(v, { muted: true, preload: 'auto', playsInline: true });
    Object.assign(v.style, { position: 'fixed', left: '0', top: '0', width: '8px', height: '8px', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18;
    const g = cv.getContext('2d', { willReadFrequently: true });
    let diffs = [], prev = null, prevT = 0, vdur = c.info?.duration || 0;   // vdur: the video's length in seconds
    // steamytoy Pro: one frame per second of video (letterboxed to 320×320) → the local AI model, in batches
    const pro = actE(c.auto) && typeof invoke === 'function';
    c.goblinErr = null; c.gobLine = '';
    let gobDone = false;
    c.watchPct = null;
    const watchP = (pro || (proC && c.auto?.engine !== 'grind')) && GOBLIN?.ffmpeg && !WATCH_NA ? (async () => {
        const un = await listen('watch-progress', x => { c.watchPct = Math.round(x * 100); lookStatus(); });
        try { return await invoke('pro_watch', { key: c.info.key, videoPath: c.info.video_path }); }
        catch (e) { if (String(e) === 'unavailable') WATCH_NA = true; else c.aiErr = String(e?.message || e); return null; }
        finally { un?.(); }
    })() : null;
    // making the script: the bar shows the slower of the two – the picture pass (4×) and the AI (pose, nudity, JoyCaption …)
    function lookStatus() {
        if (!first || cur !== c) return;
        const sp = c.scanPct ?? 0, ap = watchP ? (c.watchPct ?? 0) : 100, pc = Math.min(sp, ap, 99);
        auStatus(`Watching the whole video… ${pc} %` + (sp >= 100 && watchP && ap < 100 ? ' · the AI is still watching' : ''), pc / 100);
    }
    const gob = pro && GOBLIN?.ok ? (async () => {
        const un = await listen('goblin-progress', l => {
            c.gobLine = l;
            if (cur !== c) return;
            if (first) auStatus(`Watching the whole video… ${c.scanPct || 0} % · GoblinScript: ${l}`, (c.scanPct || 0) / 100); else renderCuts(c.auto);
        });
        try { return await invoke('goblin_run', { key: c.info.key, videoPath: c.info.video_path }); }
        catch (e) { c.goblinErr = String(e?.message || e); return null; }
        finally { gobDone = true; un?.(); }
    })() : null;
    // steamytoy Pro: Beat This! listens alongside – the beat grid for the music (kept per video, ~1 s)
    const beatsP = proC && c.auto?.engine !== 'grind' && typeof invoke === 'function'
        ? invoke('pro_beats', { key: c.info.key, videoPath: c.info.video_path }).catch(() => null) : null;
    const nudeCv = document.createElement('canvas'); nudeCv.width = nudeCv.height = 320;
    const ng = nudeCv.getContext('2d', { willReadFrequently: true });
    // 4 looks a second (a reveal can be short – one a second missed the vagina in ro0Xi0Xb); per look: nudity and
    // each part's best score
    const nudity = [], seen = [], qN = [], qParts = []; let nextQ = 0, pending = [];
    const flush = () => {};
    // where the bodies are (from the AI): the tracking area, in video pixels
    let roi = null, roiAt = -1e9, roiGen = 0, prevProf = null, prevGen = -1;
    let moves = [];   // [ms, dx, dy] – how far the picture in the area moved since the frame before (share of the area)
    const onFound = (q, n, found) => {
        qN[q] = n;
        const m = {}; for (const f of found) if (f.score >= .3) m[f.part] = Math.max(m[f.part] || 0, f.score);
        qParts[q] = m;
        let core = found.filter(f => f.score >= .35 && f.part !== 'breasts');
        if (!core.length) core = found.filter(f => f.score >= .4);
        if (!core.length) return;
        const r = aiToVideo(core, v);
        const vw = v.videoWidth, vh = v.videoHeight;
        const w = Math.min(vw, Math.max(r.w * 1.8, vw * .18)), h = Math.min(vh, Math.max(r.h * 1.8, vh * .18));
        const nr = { x: clamp(r.x + r.w / 2 - w / 2, 0, vw - w), y: clamp(r.y + r.h / 2 - h / 2, 0, vh - h), w, h };
        if (!roi || boxOverlap(roi, nr) < .5) { roi = nr; roiGen++; }
        roiAt = q * 250;
    };
    const grabNude = q => {
        const b64 = aiFrame(v, ng);
        pending.push(invoke('pro_detect', { frames: [b64] }).then(r => { const [n, found] = r[0]; onFound(q, n, found); }).catch(e => { c.aiErr = String(e?.message || e); }));
    };
    const TR = 48, trCv = document.createElement('canvas'); trCv.width = trCv.height = TR;
    const tg = trCv.getContext('2d', { willReadFrequently: true });
    const track = t => {
        if (!roi || t - roiAt > 3500) { prevProf = null; return; }
        tg.drawImage(v, roi.x, roi.y, roi.w, roi.h, 0, 0, TR, TR);
        const prof = rowColProfiles(tg.getImageData(0, 0, TR, TR).data, TR);
        if (prevProf && prevGen === roiGen) moves.push([t, profShift(prevProf.cols, prof.cols) / TR, profShift(prevProf.rows, prof.rows) / TR]);
        prevProf = prof; prevGen = roiGen;
    };
    const maxS = actE(c.auto) ? 5400 : 1200, setPct = pc => { if (pc !== c.scanPct) { c.scanPct = pc; if (cur === c) { if (first) lookStatus(); else renderCuts(c.auto); } } };
    // (1.5.9) FFmpeg reads every frame – the same result on every PC, also with steamytoy in the background. The window's
    // own player only looks when FFmpeg isn't there (and for the small AI model, which needs the picture itself)
    c.picRead = false;
    if (GOBLIN?.ffmpeg && (!pro || watchP) && vdur <= maxS) {
        const un = await listen('changes-progress', x => setPct(Math.min(99, Math.round(x * 100))));
        try {
            const r = await invoke('pro_changes', { key: c.info.key, videoPath: c.info.video_path });
            if (r?.diffs?.length >= 10) { diffs = r.diffs; vdur = r.dur_ms / 1000; c.picRead = true; }
        } catch (_) { /* the player looks instead */ } finally { un?.(); }
    }
    if (!c.picRead && here() && !c.makeCancel) try {
        v.src = fileSrc(c.info.video_path); document.body.append(v);
        await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('video')); setTimeout(() => rej(new Error('timeout')), 15000); });
        vdur = v.duration || vdur;
        if (!v.requestVideoFrameCallback || v.duration > maxS) throw new Error('skip');
        v.playbackRate = v.duration > 1200 && !pro ? 8 : 4;
        // (1.5.9) too few frames came through (a slow screen, a busy PC): once more from the start at half the speed
        let fromT = 0, fromN = 0, before = 0, lastAt = performance.now();
        const tooFew = t => {
            if (t - fromT < 2000) return false;
            const per = (diffs.length - fromN) / (t - fromT) * 1000; fromT = t; fromN = diffs.length;
            if (per >= 13 || v.playbackRate <= 1 || per < before * 1.25) return false;   // enough, or slower doesn't help: the video has no more
            before = per; v.playbackRate /= 2; v.currentTime = 0;
            diffs = []; prev = prevProf = null; moves = []; nextQ = 0; fromT = fromN = 0;
            return true;
        };
        const step = (now, meta) => {
            if (!here()) return;
            lastAt = performance.now();
            if (prev && meta.mediaTime * 1000 < prevT) { prev = null; diffs = []; fromT = fromN = 0; }   // it starts over
            g.drawImage(v, 0, 0, 32, 18);
            const d = g.getImageData(0, 0, 32, 18).data, t = meta.mediaTime * 1000;
            if (prev) {
                let s = 0, w = 0;
                for (let i = 0; i < d.length; i += 4) {
                    const px = (i >> 2) % 32, py = (i >> 2) >> 5, k = px >= 8 && px < 24 && py >= 4 && py < 14 ? 2 : 1;   // the middle counts double
                    s += k * (Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2])); w += k * 3;
                }
                diffs.push([(t + prevT) / 2, s / w]);
            }
            prev = d.slice(); prevT = t;
            if (pro && !watchP && t / 250 >= nextQ) { grabNude(Math.floor(t / 250)); nextQ = Math.floor(t / 250) + 1; }
            if (pro && !watchP) track(t);
            setPct(v.duration ? Math.min(99, Math.round(t / 10 / v.duration)) : 0);
            tooFew(t);
            if (!v.ended) v.requestVideoFrameCallback(step);
        };
        v.requestVideoFrameCallback(step);
        await v.play();
        // done at the end, with Cancel, or when no frame came for 20 s
        await new Promise(res => { v.onended = res; const iv = setInterval(() => { if (c.makeCancel || !here() || v.ended || performance.now() - lastAt > 20000) { clearInterval(iv); res(); } }, 200); });
    } catch (e) { /* no picture to look at: nothing changes */ }
    flush(); await Promise.all(pending);
    v.pause(); v.removeAttribute('src'); v.load(); v.remove();
    c.scanPct = 100; lookStatus();   // the picture pass is through – the bar goes on with the AI
    if (!here() || !c.auto) { c.cutScan = null; return; }
    // a cut: a jump in the picture far bigger than usual, and bigger than the frames around it
    const vals = diffs.map(x => x[1]).sort((a, b) => a - b);
    const med = vals[vals.length >> 1] || 0, p90 = vals[Math.floor(vals.length * .9)] || 0;
    const thr = Math.max(28, med * 4, p90 * 1.5);
    const cuts = [];
    for (let i = 1; i < diffs.length - 1; i++) {
        const [t, d] = diffs[i];
        if (d > thr && d >= diffs[i - 1][1] && d >= diffs[i + 1][1] && (!cuts.length || t - cuts[cuts.length - 1] > 350)) cuts.push(Math.round(t));
    }
    c.cutScan = 'done';
    if (diffs.length < 10) { if (!c.bg) renderCuts(c.auto); return; }    // couldn't look at it (an unusual format): try again next time
    c.auto.cuts = cuts; c.auto.cuts_done = true;
    // steamygrind: how much moves, every 200 ms (a cut isn't movement – those frames take their neighbours' value)
    if (actE(c.auto)) {
        // (1.5.9: the video's own length – the player's was gone by now, and a script could end before the video did)
        const dur = Math.max((vdur || 0) * 1000, diffs[diffs.length - 1][0]), nb = Math.ceil(dur / 200);
        const sum = new Float64Array(nb), cnt = new Uint32Array(nb);
        const cutSet = new Set(cuts.map(t => Math.floor(t / 200)));
        for (const [t, d] of diffs) { const b = Math.min(nb - 1, Math.floor(t / 200)); if (!cutSet.has(b)) { sum[b] += d; cnt[b]++; } }
        const mot = []; let last = 0;
        for (let b = 0; b < nb; b++) { last = cnt[b] ? sum[b] / cnt[b] : last; mot.push(Math.round(last * 10) / 10); }
        c.auto.motion = mot;
        // steamytoy Pro: the nudity per second (gaps take the value before)
        // the big models' look (people, joints, NudeNet 640m): what's shown per second, which way she faces, the hips
        if (watchP && cur === c && first) lookStatus();
        const wres = watchP ? await watchP : null;
        // GoblinScript's strokes (when it's set up) – one of the movements to choose from
        if (gob && !gobDone && cur === c) { if (first) auStatus('Watching the whole video… GoblinScript is finishing', .99); else renderCuts(c.auto); }
        const gact = gob ? await gob : null, gobThrust = gact?.length > 4 ? thrustFromGoblin(gact, dur) : null;
        let depthThrust = null, onsetW = null, sightW = null, move = null, moveSrc = '';
        if (wres?.looks?.length) {
            const r = fromWatch(wres, dur, gobThrust); sightW = r.sight;
            r.nudity.forEach((x, i) => { nudity[i] = x; }); r.seen.forEach((x, i) => { seen[i] = x; });
            depthThrust = r.depthThrust; onsetW = r.onset; move = r.move; moveSrc = r.moveSrc;
        }
        // per second: a part counts when the AI saw it in 2 of its 4 looks (or once, very sure) – one-off mistakes drop out
        for (let s = 0; s * 4 < qN.length; s++) {
            const qs = [0, 1, 2, 3].map(k => s * 4 + k).filter(q => qN[q] != null);
            if (!qs.length) continue;
            const ns = qs.map(q => qN[q]).sort((a, b) => b - a);
            nudity[s] = Math.round((ns[0] + (ns[1] ?? ns[0])) / 2 * 100) / 100;
            const cnt = {}, best = {};
            for (const q of qs) for (const [pt, sc] of Object.entries(qParts[q] || {})) { if (sc >= .4) cnt[pt] = (cnt[pt] || 0) + 1; best[pt] = Math.max(best[pt] || 0, sc); }
            seen[s] = Object.keys(best).filter(pt => (cnt[pt] || 0) >= 2 || best[pt] >= .65).sort().join('+');
        }
        if (nudity.length) { const nu = []; let lastN = 0; for (let s = 0; s < nudity.length; s++) { lastN = nudity[s] ?? lastN; nu.push(lastN); } c.auto.nudity = nu; }
        if (pro) {
            c.auto.ai_seen = Array.from({ length: nudity.length }, (_, s) => seen[s] || '');
            c.auto.ai_onset = onsetW ? Array.from({ length: nudity.length }, (_, s) => onsetW[s] || '') : [];
            c.auto.ai_fps = wres?.looks?.length ? 5 : 4;
            // steamygen: what the AI saw per clip too (the music's parts take their strength from it)
            if (c.auto.engine === 'gen' && sightW) c.auto.ai_clips = clipsFromWatch(wres, sightW, cuts, dur);
            // (1.10.0) the reveals – the boxes are there already (the look found them); over 10 minutes there are none, the rule works without
            if (c.auto.engine === 'gen' && sightW) {
                const bx = dur <= 600000 ? await invoke('ai_boxes', { key: c.info.key, videoPath: c.info.video_path, all: true }).catch(() => null) : null;
                c.auto.ai_reveals = revealsFrom(sightW, bx, cuts).map(r => [r[0], r[1], r[2], r[4]]);
            }
            // POV: toward the camera (depth); else the most regular of her hips, CoTracker and GoblinScript (per
            // stretch); else steamytoy's own tracking. "|goblin": GoblinScript was looked at (no new look for it)
            const tried = gob ? '|goblin' : '';
            if (depthThrust) { c.auto.thrust = depthThrust; c.auto.thrust_src = 'depth' + tried; }
            else if (move) { c.auto.thrust = move; c.auto.thrust_src = moveSrc + tried; }
            else if (gobThrust) { c.auto.thrust = gobThrust; c.auto.thrust_src = 'goblin'; }
            else { c.auto.thrust = thrustFrom(moves, dur, cuts); c.auto.thrust_src = 'track' + tried; }   // [0] = looked, no bodies to follow
        }
        const nf = c.auto.nudity?.findIndex(x => x >= .4) ?? -1;
        if (!c.bg) toast(c.aiErr ? `⚠ Warning: the AI couldn't look: ${c.aiErr}` : !nudity.length ? '🧠 The AI got no frames from this video' : nf >= 0 ? `🧠 AI done – nudity from ${fmt(nf)}, the script follows it` : '🧠 AI done – no nudity seen');
    }
    c.scanRate = diffs.length / Math.max(1, (diffs[diffs.length - 1][0] || 1) / 1000);   // frames looked at per second of video
    // steamytoy Pro: a PMV – what the AI saw per second (the music keeps the timing, the picture the strength)
    if (!actE(c.auto) && watchP) {
        if (cur === c && first) lookStatus();
        const wres = await watchP;
        if (wres?.looks?.length && here() && c.auto) {
            const durMs = (c.info?.duration || 0) * 1000 || wres.looks[wres.looks.length - 1].t + 1000;
            const r = fromWatch(wres, durMs);
            c.auto.ai_seen = r.seen; c.auto.nudity = r.nudity; c.auto.ai_onset = r.onset; c.auto.ai_fps = 5;
            c.auto.ai_clips = clipsFromWatch(wres, r.sight, cuts, durMs);
            // the bodies' back-and-forth – for "Follow the bodies in action clips" (POV: toward the camera)
            c.auto.thrust = r.depthThrust || r.move || []; c.auto.thrust_src = r.depthThrust ? 'depth' : r.moveSrc || '';
        }
    }
    if (beatsP) {
        const bt = await beatsP;
        if (bt?.[0]?.length && c.auto) { c.auto.ext_beats = bt[0]; if (c.auto.beat_ai == null) c.auto.beat_ai = true; }
    }
    if (c.openAuto) { c.openAuto.cuts = cuts; c.openAuto.cuts_done = true; }
    if (!first) autoTune();   // the accents go in, and it saves itself (the cuts make it differ from the saved one)
}
