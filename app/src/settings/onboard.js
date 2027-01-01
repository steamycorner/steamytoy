'use strict';
// The first start as one big popup (the user's pick A · the journey, mockup/onboarding (2026-12-22), 2026-12-22: "We shouldnt have many small
// popups that follow one after the other, but rather one big popup that does the whole unboarding experience"). Eleven steps down the left, one at
// a time on the right, Back / Skip for now / Next at the foot. It takes the place of the old chain: the first-start page, "Your steamyscripts",
// the toy's first set-up (for the toy that connects in here), Try it now and the download window.
// Safety: it starts under the top bar, so the bar's Stop stays bright and works; it has its own Stop in the foot; Stop and Esc twice are pressed
// once before anything can move; a toy that was never set up starts at 60 %, saved at once, also when the step is skipped; every try and test
// goes through the engine, which holds the toy's limits. Everything it changes is a setting that existed before (no new keys).
const ob = { at: 0, seen: new Set(), later: new Set(), age: false, stopBtn: false, stopEsc: false, noToy: false, scanAt: 0, slowT: 0, say: '',
    calib: false, tDone: false, tryit: 'idle', tryT0: 0, tryRaf: 0, tryEndT: 0, ai: null, aiBad: false, escAt: 0, bound: false, again: false, sizeT: 0 };
const OB_START = 0.6;   // a toy that was never set up starts here, not at full
const obConn = () => toy?.state === 'connected' && !!toy.toy;
const obShort = () => esc(shortName(toyName()) || 'Your toy');
const obStroke = () => toyKind() === 'stroke';
const obIc = id => `<svg class="i"><use href="#i-${id}"/></svg>`;
const obRow = (title, text, right = '', cls = '') => `<div class="wx ${right ? '' : 'wide'} ${cls}"><div><b>${title}</b>${text ? `<p>${text}</p>` : ''}</div>${right}</div>`;
const obSw = (act, on, label) => `<label class="s-switch${on ? ' s-on' : ''}" data-ob="${act}" aria-label="${esc(label)}"><i></i></label>`;
const obTick = on => `<i class="ob-tick${on ? ' on' : ''}">${on ? '✓' : ''}</i>`;
const obRng = (k, label, val, min, max, step, txt) => `<div class="field"><div class="top">${label}<b data-obv="${k}">${txt}</b></div><input type="range" class="rng acc" data-obr="${k}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${esc(label)}"></div>`;
const obStopBtn = () => `<button class="stp ob-stop" data-ob="stop">${obIc('stop')}<span>Stop</span></button>`;
const obAiAll = () => { const L = ob.ai?.list; return !!L && (L.rows || []).length > 0 && L.rows.every(r => r.here) && !!L.ffmpeg_here; };
const obAiRun = () => aiDl?.state === 'running' || !!ob.ai?.downloading;

/** a toy that was never set up: it starts low, and that is saved right away (also when the step is skipped). A toy set up before is never touched */
function obToyInit() {
    if (!obConn()) return; const t = S.toys[toyName()]; if (!t || t.setup_done) return;
    if ((t.max_vibe ?? 1) > OB_START) t.max_vibe = OB_START;
    if ((t.speed_limit ?? .8) > OB_START) t.speed_limit = OB_START;
    t.setup_done = true; save(); renderToy(); renderHomeSide?.();
}

const OB_STEPS = [
    { n: 'Hello', h: 'Nice to meet you', p: 'A few minutes, then you play. The brakes first, the fun right after.', need: () => ob.age, why: 'Say you’re 18 or older first', draw: () =>
        obRow('Grown-ups only', 'steamytoy is for people who are 18 or older. Use it in private, and only with people who said yes.',
            ob.age ? '<span class="ob-on"><i></i>18 or older</span>' : '<button class="s-btn s-btn-primary" data-ob="age">I’m 18 or older</button>')
        + obRow('What stays between us', 'Everything. No ads, no tracking, no account, no server. It works offline, and it’s free and open source.')
        + `<div class="wx wide"><details class="fine"><summary>The fine print</summary><p>A free, fan-made hobby project, open source (Apache License 2.0), provided as is, without warranty. Not made by or connected to Lovense, The Handy or any toy maker. Follow your toy maker’s safety guide.</p></details></div>` },
    { n: 'Stop', h: 'First, the brakes', p: 'Nothing moves before you know how to end it.', need: () => ob.stopBtn || ob.stopEsc, why: 'Try Stop once first', draw: () => {
        const keys = (S.stop_keys || []).map(k => k === 'Esc Esc' ? 'Esc twice' : `the ${k} key`), esc2 = (S.stop_keys || []).includes('Esc Esc');
        return obRow('Stop always works, at once', 'Find the brakes before anything moves. Nothing is running now, so try both:')
            + `<div class="wx"><div class="ob-do">${obTick(ob.stopBtn)}<div><b>Press Stop</b><p>The red button at the top right of the window. This one here does the same.</p></div></div>${obStopBtn()}</div>`
            + (esc2 ? `<div class="wx"><div class="ob-do">${obTick(ob.stopEsc)}<div><b>Press Esc twice, quickly</b><p>Works on every page, in every popup.</p></div></div><span class="ob-keys"><kbd>Esc</kbd><kbd>Esc</kbd></span></div>` : '')
            + obRow('Good to know', `Your stop keys: ${esc(keys.join(', ') || 'none')}. A stop key works even when another window is in front; Settings → Keys changes them. And if the connection ever drops: switch the toy off on the toy itself.`); } },
    { n: 'Privacy', h: 'Just between us', p: 'Both are off unless you want them.', opt: 1, draw: () =>
        obRow('Cover the porn', 'Censored mode blurs porn pictures and videos, for when somebody could see your screen. <b>Ctrl + D</b> or the eye at the top switches it any time.<br><span class="hint">Pictures you send to the dev as feedback are always covered, also when this is off.</span>', obSw('censor', !!S.censor?.on, 'Censored mode'))
        + obRow('Lock steamytoy with a password', lkOn ? 'The lock is on. Ctrl + L locks it; Settings → Privacy &amp; backup changes it.' : 'The window shows nothing without the password, and the toy stops when it locks. Off is fine too.', obSw('lock', lkOn, 'Lock steamytoy with a password')) },
    { n: 'Your toy', h: 'Now the toy', p: 'Connect it, set how far it may go, feel it once.', opt: 1, draw: obToyStep },
    { n: 'Timing & speed', h: 'Tune it to you', p: 'Two short tests, in this order. Both stay inside your limits, and Stop ends them at once.', opt: 1, draw: obTestStep },
    { n: 'Try it', h: 'A little taste', p: 'A short test, and you end it.', opt: 1, draw: obTryStep },
    { n: 'Your videos', h: 'Bring your videos', p: 'One folder is enough to start.', opt: 1, draw: () => { const F = S.library?.folders || [];
        return F.length ? obRow(`${lib.length.toLocaleString()} video${lib.length === 1 ? '' : 's'} in your library`, `${F.map(f => esc(f)).join('<br>')}<br>Nothing is moved or copied. ${busy ? 'steamytoy is still looking through the folder.' : lib.length ? '' : 'No videos found there: steamytoy looks for mp4, mkv, webm and the like. Try another folder?'}`,
                `<button class="s-btn" data-ob="folder">${obIc('folder')} Another folder</button>`)
            : obRow('Where are your videos?', 'Pick the folder they live in. steamytoy only reads them: nothing is moved, copied or uploaded. Scripts that sit beside a video are found by themselves.')
                + `<div class="wx wide"><div class="row ob-btns"><span class="hint">No folder now is fine too: home has an Add button whenever you like.</span><span class="grow"></span><button class="s-btn s-btn-primary" data-ob="folder">${obIc('folder')} Pick a folder</button></div></div>`; } },
    { n: 'Scripts', h: 'Scripts, in one breath', p: 'What they are, and the small files steamytoy needs to make them.', need: () => obAiAll() || ob.again, why: 'steamytoy needs these files first', draw: obAiStep },
    { n: 'Look', h: 'Make it yours', p: 'Size, and whether steamytoy may go online.', opt: 1, draw: () => { const z = (() => { const s = localStorage.getItem('st-ui-zoom'); return s && s !== 'auto' ? s : '1'; })();
        return `<div class="wx wide"><div><b>How big should it be?</b><p>You see it at once.</p></div><div class="seg">${[['1', '100 %'], ['1.25', '125 %'], ['1.5', '150 %'], ['1.75', '175 %'], ['2', '200 %']].map(([v, t]) => `<button data-ob="zoom" data-v="${v}"${v === z ? ' class="on"' : ''}>${t}</button>`).join('')}</div></div>`
            + obRow('Tell me when a new version is out', 'Asks GitHub at the start and once a day. Nothing about you, your toys or your videos is sent. Off: steamytoy never goes online by itself.', obSw('upd', !!S.updates?.check, 'Tell me when a new version is out'))
            + obRow('Say hi', 'Questions, wishes, bugs: the Discord is the place.', '<button class="wn-link" data-ob="discord">Join the Discord</button>'); } },
    { n: 'What you can do', h: 'What you can do', p: 'Point at one and its place lights up in the bar at the top.', can: 1, draw: () => obCan.draw() },   // (1.205.0, TODO 314)
    { n: 'Ready', h: 'All set', p: 'Here’s what you have.', draw: () => { const t = obConn() ? S.toys[toyName()] : null, r = (k, v, where) => `<span>${k}</span><b>${v}</b><small>${where}</small>`;
        const z = localStorage.getItem('st-ui-zoom');
        return `<div class="wx wide"><div><b>That’s you, set up</b><p>Everything here can be changed later. The whole tour again: Settings → About.</p></div></div><div class="wx wide"><div class="ob-sum">`
            + r('Stop', 'the red button · ' + esc((S.stop_keys || []).join(' · ')), 'Settings → Keys')
            + r('Toy', t ? `${obShort()}, connected` : 'none yet', 'home')
            + (t ? r('Limits', obStroke() ? `range ${Math.round(t.stroke_min)} – ${Math.round(t.stroke_max)} · speed ${Math.round(t.speed_limit * 100)} %` : `max vibration ${Math.round(t.max_vibe * 100)} % · soft start ${((S.vibe.ramp_ms ?? 800) / 1000).toFixed(1)} s`, 'Settings → Toys')
                + r('Toy timing', fmtMs(t.latency_ms ?? 0), 'Settings → Toys') + r('Top speed', t.max_rate ? `${t.max_rate} ${obStroke() ? 'stroke' : 'hit'}${t.max_rate === 1 ? '' : 's'} a second` : 'not set', 'Settings → Toys') : '')
            + r('Censored mode', S.censor?.on ? 'on' : 'off', 'Ctrl + D') + r('App lock', lkOn ? 'on' : 'off', 'Settings → Privacy &amp; backup')
            + r('Videos', (S.library?.folders || []).length ? `${lib.length.toLocaleString()} in your library` : 'no folder yet', 'library')
            + r('Files for scripts', obAiAll() ? 'here' : obAiRun() ? 'downloading' : 'not here yet', 'Settings → Scripts')
            + r('Size', Math.round((+z || 1) * 100) + ' %', 'Settings → Look') + r('New versions', S.updates?.check ? 'tell me' : 'stay offline', 'Settings → About')
            + '</div></div>'; } },
];

function obToyStep() {
    if (!obConn()) {
        const left = toy?.search_ends ? Math.max(0, Math.round(toy.search_ends - Date.now() / 1000)) : 0, bad = toy?.trouble, slow = left && ob.scanAt && performance.now() - ob.scanAt > 20000;
        if (ob.noToy && !left) return obRow('No toy, no problem', 'The library, the player and the editor work without one. The first time a toy connects, steamytoy asks for its limits first, before anything moves.', `<button class="s-btn" data-ob="scan">${obIc('bt')} Look for a toy after all</button>`);
        if (bad) return obRow('<span class="warn-t">Your PC’s Bluetooth has trouble</span>', 'Windows doesn’t let steamytoy hear any toy right now. Switching Bluetooth off and on in Windows, or restarting the PC, usually helps. Everything else works without a toy.')
            + `<div class="wx wide"><div class="row ob-btns"><button class="s-btn s-btn-ghost" data-ob="notoy">Go on without a toy</button><span class="grow"></span><button class="s-btn" data-ob="scan">Look again</button></div></div>`;
        if (left) return `<div class="wx"><div><b>${slow ? '<span class="warn-t">This takes longer than it should</span>' : 'Looking for your toy…'}</b><p>${slow ? 'Is it switched on, charged, and close? A Handy needs its Action button held first. It is also fine to go on without it.' : `Switch it on and keep it close. ${left} s left.`}${toy?.lost ? ` ${esc(shortName(toy.lost))} is gone: nothing is running, and its limits are kept.` : ''}</p></div><span class="ob-scan${slow ? ' slow' : ''}">${obIc('bt')}</span></div>`
            + `<div class="wx wide"><div class="row ob-btns"><button class="s-btn s-btn-ghost" data-ob="notoy">Go on without a toy</button><span class="grow"></span><button class="s-btn" data-ob="scanstop">Stop looking</button></div></div>`;
        return obRow(toy?.lost ? `<span class="warn-t">${esc(shortName(toy.lost))} is gone</span>` : 'Got a toy within reach?', toy?.lost ? 'Switched off, empty, or too far away? Nothing is running, and its limits are kept.' : 'Charge it full first, then switch it on and keep it close. steamytoy finds it over Bluetooth, no other program needed.')
            + `<div class="wx wide"><div class="row ob-btns"><button class="s-btn s-btn-ghost" data-ob="notoy">${toy?.lost ? 'Go on without it' : 'I have no toy yet'}</button><span class="grow"></span><button class="s-btn s-btn-primary" data-ob="scan">${obIc('bt')} ${toy?.lost ? 'Look again' : 'Look for my toy'}</button></div></div>`;
    }
    obToyInit();
    const t = tset(), nm = obShort(), bat = toy.toy.battery;
    const head = obRow(`${nm} is connected`, `A ${obStroke() ? 'stroker' : 'vibrator'}${bat != null ? `, battery ${bat} %` : ''}. It hasn’t moved: nothing moves before its limits are set.`, '<span class="ob-on"><i></i>connected</span>')
        + obRow(`${nm}’s limits`, `${nm} never goes past these, whatever plays. They start low on purpose: go up when you know how it feels.`);
    // (1.210.0, TODO 330, the user: "a session should always start with a fully charged toy, otherwise the experiencee wont be the best it can be")
    const low = bat != null && bat < 30, full = obRow(low ? `<span class="warn-t">${bat} % is not much. Charge it first</span>` : 'Always start fully charged', 'A toy that runs low gets weak, and below 20 % the fun is gone. Full battery, best session.');
    const body = obStroke()
        ? `<div class="wx wide"><div class="ob-two">${obRng('lo', 'Lowest point', Math.round(t.stroke_min), 0, 100, 1, Math.round(t.stroke_min))}${obRng('hi', 'Highest point', Math.round(t.stroke_max), 0, 100, 1, Math.round(t.stroke_max))}</div></div>
           <div class="wx wide"><div class="ob-two">${obRng('spd', 'Speed limit', Math.round(t.speed_limit * 100), 5, 100, 1, Math.round(t.speed_limit * 100) + ' %')}<div class="field"><span class="hint">No move is ever faster, also when a script asks for more.</span></div></div></div>`
        : `<div class="wx wide"><div class="ob-two">${obRng('vmax', 'Max vibration', Math.round(t.max_vibe * 100), 5, 100, 1, Math.round(t.max_vibe * 100) + ' %')}${obRng('ramp', 'Soft start', S.vibe.ramp_ms ?? 800, 0, 3000, 100, ((S.vibe.ramp_ms ?? 800) / 1000).toFixed(1) + ' s')}</div></div>`;
    return head + body + full + `<div class="wx"><div><b>Feel it</b><p class="ob-say">${ob.say || (obStroke() ? 'Two slow strokes inside your range, then it rests.' : 'One and a half seconds at your limit, then back to zero by itself.')}</p></div>
        <button class="s-btn" data-ob="feel">${obStroke() ? 'Try the range (slow)' : 'Feel it (1.5 s)'}</button></div>`;
}

function obTestStep() {
    if (!obConn()) return obRow('Timing and speed', 'No toy connected. This test waits for you in Settings → Toys → Sync &amp; speed test.');
    const t = tset(), nm = obShort(), vib = !obStroke(), does = vib ? 'buzz' : 'stroke', unit = vib ? 'hits' : 'strokes', list = vib ? RT_VIB : RT_STR.filter(v => v <= Math.max(1, strokeCapRate()));
    const timing = `<div class="wx wide"><div><b><i class="ob-num">1</i>Timing: does it land on the beat?</b><p>Bluetooth makes every toy a touch late. Nudge the number until the ${does} and the flash feel like one.</p></div></div>
        <div class="wx wide"><div class="ob-sync"><div class="ob-sq"><div class="beat" id="ob-beat"></div></div>
            <div class="stack"><div class="field"><div class="top">Toy timing<span class="note">saved for this toy</span></div><div class="cb-val" id="ob-ms">${fmtMs(t.latency_ms ?? 0)}</div>
                <div class="row cb-steps">${[-50, -10, 10, 50].map(d => `<button class="s-btn" data-ob="tadj" data-d="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`).join('')}</div>
                <div class="row note ob-ends"><span>− toy earlier</span><span>toy later +</span></div></div>
                <p class="ob-say2">${ob.calib ? `The ${does} comes <b>after</b> the flash: press <b>−</b>. It comes <b>before</b>: press <b>+</b>.` : ob.tDone ? `Saved for ${nm}: <b>${fmtMs(t.latency_ms ?? 0)}</b>.` : `Press Start: the square lights up on the beat${vib ? ' and clicks' : ''}, and ${nm} ${vib ? 'buzzes gently' : 'strokes'} along, inside your limits.`}</p>
                <div class="row ob-btns">${ob.calib ? `${obStopBtn()}<button class="s-btn s-btn-primary" data-ob="tok">That’s on the beat</button>` : `<button class="s-btn${ob.tDone ? '' : ' s-btn-primary'}" data-ob="tgo">${obIc('play')} ${ob.tDone ? 'Once more' : 'Start'}</button>${ob.tDone ? '<span class="ob-on"><i></i>done</span>' : ''}`}</div>
            </div></div></div>`;
    const head = `<div class="wx wide"><div><b><i class="ob-num">2</i>Speed: how fast is still good?</b><p>${vib ? `Click a speed and ${nm} plays it. Pick the fastest where you still feel <b>single hits</b>, not one long buzz.` : `Click a speed and ${nm} plays it. Pick the fastest where it still reaches <b>the top and the bottom</b>.`}</p></div></div>`;
    if (!vib && !rtGateOk) return timing + head + `<div class="wx"><div><b class="warn-t">⚠ Take the toy off first</b><p>This test runs ${nm} faster than you’d ever want it on you. Test it empty: on the table or in your hand.</p></div>
        <label class="rt-check ob-check" data-ob="empty"><i></i>The toy is empty and nobody is using it</label></div>`;
    return timing + head + `<div class="wx wide"><div class="ob-sync"><div class="ob-sq"><div class="rt-big">${ratePlaying || '–'}<small>${ratePlaying ? (ratePlaying === 1 ? unit.slice(0, -1) : unit) + ' a second' : 'click a speed'}</small></div></div>
        <div class="stack"><div class="field"><div class="top">Play<span class="note">${unit} a second</span></div><div class="seg ob-spd">${list.map(v => `<button data-ob="splay" data-v="${v}"${ratePlaying === v ? ' class="on"' : ''}>${v}</button>`).join('')}</div></div>
            <p class="ob-say2">${ratePlaying ? `Still ${vib ? 'single hits' : 'top and bottom'}? Try one faster. Too much? Save the one before.` : t.max_rate ? `Top speed saved: <b>${t.max_rate} ${t.max_rate === 1 ? unit.slice(0, -1) : unit} a second</b>. Faster parts of a script play every second ${vib ? 'hit' : 'stroke, full length'}.` : 'Nothing is saved until you say so.'}</p>
            <div class="row ob-btns">${ratePlaying ? obStopBtn() : ''}<button class="s-btn${ratePlaying ? ' s-btn-primary' : ''}" data-ob="ssave"${ratePlaying ? '' : ' disabled'}>${ratePlaying ? `Save ${ratePlaying} a second as my top speed` : 'Save as my top speed'}</button>${t.max_rate && !ratePlaying ? '<span class="ob-on"><i></i>done</span>' : ''}</div>
        </div></div></div>`;
}

function obTryStep() {
    if (!obConn()) return obRow('Try it once', 'No toy connected, so there is nothing to feel yet. The first time a toy connects, its limits come first.');
    const S2 = ob.tryit, nm = obShort();
    const say = S2 === 'run' ? `${nm} follows the wave. Stop it whenever you like.` : S2 === 'ask' ? '<b>Now stop it:</b> the Stop button or your stop keys.' : S2 === 'done' ? '<b>That’s it.</b> You stopped it, at once. You’re in charge.'
        : S2 === 'ended' ? 'The test ended by itself and the toy is at zero. Stop would have been quicker.' : `A short test wave. ${nm} follows it gently, inside the limits you just set. Then you end it with Stop, so your hands know the way.`;
    return `<div class="wx ob-feel"><div><b>${S2 === 'done' ? 'Felt good?' : 'Try it once'}</b><p>${say}</p><canvas class="ob-wave" id="ob-wave"></canvas></div>
        ${S2 === 'run' || S2 === 'ask' ? obStopBtn() : `<button class="s-btn ${S2 === 'idle' ? 's-btn-primary' : ''}" data-ob="trygo">${obIc('play')} ${S2 === 'idle' ? 'Play the test' : 'Once more'}</button>`}</div>`;
}
/** the wave under a playhead (the toy plays steamyvibe's Wave, ftValue in toys.js is the same line) */
function obWave() {
    const c = $('#ob-wave'); if (!c || !c.clientWidth) return; const r = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    if (c.width !== Math.round(W * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
    const g = c.getContext('2d'), t = tset(), top = obStroke() ? t.stroke_max : t.max_vibe * 100, low = obStroke() ? t.stroke_min : 0;
    const run = ob.tryit === 'run' || ob.tryit === 'ask', now = run ? performance.now() - ob.tryT0 : 0, span = 7000, headX = run ? W * .3 : 0, t0 = now - headX / W * span;
    const y = v => H - 5 - (low + (top - low) * v / 100) / 100 * (H - 10), x = ms => (ms - t0) / span * W;
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    g.strokeStyle = stCol('--s-orange', '#ffb547'); g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(0, y(100)); g.lineTo(W, y(100)); g.stroke(); g.setLineDash([]);
    const line = (a, b, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let ms = a; ms <= b; ms += 40) { const X = x(ms), Y = y(ftValue(ms)); ms === a ? g.moveTo(X, Y) : g.lineTo(X, Y); } g.stroke(); };
    line(Math.max(0, t0), t0 + span, stCol('--s-line-strong', '#3a3642'), 2);
    if (run) { line(Math.max(0, t0), now, stCol('--acc', '#ff3df2'), 2.5); g.fillStyle = '#fff'; g.fillRect(headX - 1, 0, 2, H); g.beginPath(); g.arc(headX, y(ftValue(now)), 4.5, 0, 7); g.fill(); }
}
function obTryTick() { ob.tryRaf = 0; if (ob.tryit !== 'run' && ob.tryit !== 'ask') return;
    if (ob.tryit === 'run' && performance.now() - ob.tryT0 > 6000) { ob.tryit = 'ask'; obDraw(); }
    obWave(); ob.tryRaf = requestAnimationFrame(obTryTick); }
function obTryEnd(byYou) { if (ob.tryit !== 'run' && ob.tryit !== 'ask') return; clearTimeout(ob.tryEndT); cancelAnimationFrame(ob.tryRaf); ob.tryRaf = 0;
    ob.tryit = byYou ? 'done' : 'ended'; invoke('vibe_stop').catch(() => {}); obDraw(); }

function obAiStep() {
    const what = obRow('What’s a script?', 'It tells the toy what to do with a video. Got a video without one? steamytoy writes it: <b>Beat</b> from the music, <b>Hero</b> from a Cock Hero’s beat bar, <b>Fix</b> turns somebody else’s stroker script into vibration. A fresh script is a draft until you export it.');
    const L = ob.ai?.list, dl = aiDl, run = obAiRun();
    if (!L) return what + (ob.aiBad ? obRow('Couldn’t look at what’s here', 'Try once more. If it stays like this, close steamytoy and start it again.', '<button class="s-btn s-btn-primary" data-ob="ailook">Look again</button>') : obRow('Looking at what’s here…', ''));
    const h2 = obRow('steamytoy needs a few small files', 'Two little AIs (one hears the beat, one watches the video) and FFmpeg. Without them Beat and Hero can’t make a script. They run <b>on your PC</b>, nothing is uploaded. This is the one time steamytoy goes online in this tour.');
    if (obAiAll()) return what + h2 + obRow('✓ Downloaded and checked', 'Each file matched its maker’s fingerprint. Settings → Scripts shows them.', '<span class="ob-on"><i></i>here</span>');
    const src = `<p class="ob-src">${gb(L.missing_bytes || 0)} · ${(L.rows || []).filter(r => !r.here).map(r => `${esc(r.what)}: ${esc(r.maker)}, ${esc(r.host)} (${esc(r.license)})`).concat(L.ffmpeg_here ? [] : ['FFmpeg: BtbN, github.com (LGPL-2.1)']).join(' · ')}. Each file is checked against its fingerprint.</p>`;
    if (dl && (run || dl.state === 'stopped' || dl.state === 'error' || (dl.errors || []).length)) { const bad = !run && dl.state !== 'stopped', got = dlGot(dl, L, run), pc = dl.all_size ? Math.min(100, got / dl.all_size * 100) : 0;
        return what + h2 + `<div class="wx"><div><b>${run ? 'Downloading' : bad ? '<span class="warn-t">Some files didn’t come</span>' : 'Paused. It goes on where it stopped'}</b><p>${got ? gb(got) : '0 MB'} of ${gb(dl.all_size || 0)}${run && dl.left > 0 ? ` · about ${dlLeft(dl.left)} left` : ''}</p><div class="aip-bar ob-bar"><i style="width:${pc.toFixed(1)}%"></i></div>${dlSaid(dl).map(e => `<p class="hint warn-t">${esc(e)}</p>`).join('')}</div>
            ${run ? '<button class="s-btn" data-ob="aistop">Pause</button>' : `<button class="s-btn s-btn-primary" data-ob="aigo">${bad ? 'Try again' : 'Go on'}</button>`}</div>`
            + (bad ? `<div class="wx wide"><div class="row ob-btns"><span class="hint">No internet right now? steamytoy needs these files once. Connect, then <b>Try again</b>: it goes on where it stopped.</span></div></div>` : ''); }
    return what + h2 + `<div class="wx"><div>${src}</div><button class="s-btn s-btn-primary" data-ob="aigo">Download ${gb(L.missing_bytes || 0)}</button></div>`;
}
/** (1.168.0, the user: "Make sure it is a must") no way on without the files; only the tour opened again later lets you through */
async function obAiLook() { try { ob.ai = await invoke('ai_check'); ob.aiBad = false; } catch (_) { ob.ai = null; ob.aiBad = true; } if (wel.on) obDraw(); }

// ------------------------------------------------------------------ the frame, the steps, the foot
const obOpenTo = i => OB_STEPS.slice(0, i).every(s => s.opt || !s.need || s.need());   // the needed ones come first
function obQuiet() {   // whatever a step started ends when you leave it
    if (ob.calib) { ob.calib = false; calibOn = false; invoke('calib_stop').catch(() => {}); }
    if (ratePlaying) rateStart(0);
    if (ob.tryit === 'run' || ob.tryit === 'ask') obTryEnd(false);
}
function obGo(i) {
    if (i < 0 || i >= OB_STEPS.length || !obOpenTo(i)) return;
    obQuiet(); ob.at = i; ob.seen.add(i);
    if (OB_STEPS[i].draw === obAiStep) obAiLook();
    obDraw(); $('#ob-body').scrollTop = 0;
}
function obDraw() {
    if (!wel.on || !$('#ob-body')) return;
    const s = OB_STEPS[ob.at], ok = !s.need || s.need(), last = ob.at === OB_STEPS.length - 1, body = $('#ob-body'), y = body.scrollTop;
    $('#ob-h').textContent = s.h; $('#ob-p').textContent = s.p;
    body.innerHTML = s.draw(); body.scrollTop = y;
    $$('input[data-obr]', body).forEach(r => { setRange(r, r.value); r.oninput = () => obSlide(r); });
    $('#ob-prog').innerHTML = OB_STEPS.map((_, k) => `<i class="${k < ob.at ? 'done' : k === ob.at ? 'on' : ''}"></i>`).join('');
    $('#ob-rail').innerHTML = OB_STEPS.map((x, k) => `<li><button data-ob="rail" data-i="${k}" class="${k === ob.at ? 'on' : ''}${ob.seen.has(k) && k !== ob.at && !ob.later.has(k) ? ' done' : ''}"${obOpenTo(k) ? '' : ' disabled'}><i>${String(k + 1).padStart(2, '0')}</i><span>${x.n}</span><em>${ob.later.has(k) ? 'later' : ob.seen.has(k) && k !== ob.at ? '✓' : ''}</em></button></li>`).join('');
    $('#ob-back').classList.toggle('hidden', ob.at === 0); $('#ob-skip').classList.toggle('hidden', !s.opt);
    const n = $('#ob-next'); n.disabled = !ok; n.textContent = last ? 'Open steamytoy' : ob.at === 0 ? 'Let’s go' : 'Next';
    n.closest('.wf').classList.toggle('wait', !ok); $('#ob-why').textContent = ok ? `Step ${ob.at + 1} of ${OB_STEPS.length}` : s.why;
    obWave(); obCan.wake();
}
function obSlide(r) {
    const t = tset(), k = r.dataset.obr; let v = +r.value, txt = '';
    if (k === 'vmax') { t.max_vibe = v / 100; txt = v + ' %'; }
    if (k === 'spd') { t.speed_limit = v / 100; txt = v + ' %'; }
    if (k === 'ramp') { S.vibe.ramp_ms = v; txt = (v / 1000).toFixed(1) + ' s'; }
    if (k === 'lo') { v = t.stroke_min = clamp(Math.min(v, t.stroke_max - 5), 0, 100); r.value = v; txt = Math.round(v); }
    if (k === 'hi') { v = t.stroke_max = clamp(Math.max(v, t.stroke_min + 5), 0, 100); r.value = v; txt = Math.round(v); }
    setRange(r, r.value); const out = $(`[data-obv="${k}"]`); if (out) out.textContent = txt; save();
}
/** Stop: the popup's own buttons. The bar's button and the stop keys are heard through 'stopped' (obBind) */
function obStop(how) {
    invoke('stop_all').catch(fail); obStopped(how);
    $$('#welcome .ob-stop').forEach(b => { const w = b.querySelector('span'); b.classList.add('did'); w.textContent = 'Stopped'; clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('did'); w.textContent = 'Stop'; }, 1400); });
}
function obStopped(how) {
    if (!wel.on) return;
    if (how === 'esc') ob.stopEsc = true; else ob.stopBtn = true;
    ob.calib = false; if (ob.tryit === 'run' || ob.tryit === 'ask') obTryEnd(true); else obDraw();
    setTimeout(obDraw, 60);   // (the tests' own listeners clear their state on the same event)
}
const OB_ACT = {
    age() { ob.age = true; }, rail(b) { obGo(+b.dataset.i); return true; }, stop() { obStop('btn'); return true; },
    censor() { czToggle(); },
    lock() { if (lkOn) { toast('The lock is on. Settings → Privacy & backup switches it off (it asks for the password).', 5000); return; } lkSetup().then(obDraw); return true; },
    scan() { ob.noToy = false; ob.scanAt = performance.now(); clearTimeout(ob.slowT); ob.slowT = setTimeout(obDraw, 20500); if (!toy?.search_ends && toy?.state !== 'starting') invoke('toy_rescan').catch(e => toast(String(e))); },
    scanstop() { invoke('toy_stop_search').catch(() => {}); ob.scanAt = 0; },
    notoy() { ob.noToy = true; ob.scanAt = 0; if (toy?.search_ends) invoke('toy_stop_search').catch(() => {}); },
    async feel() { const t = tset(); ob.say = 'Running…'; obDraw(); await tsFlush();
        try { await (obStroke() ? invoke('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 2 }) : invoke('toy_try_vibe', { level: t.max_vibe })); } catch (e) { toast(String(e)); }
        setTimeout(() => { ob.say = obStroke() ? `It stayed between ${Math.round(t.stroke_min)} and ${Math.round(t.stroke_max)}, and rests now.` : `Ended by itself, back at zero. It never went over ${Math.round(t.max_vibe * 100)} %.`; obDraw(); }, obStroke() ? 5000 : 1800); return true; },
    async tgo() { if (ratePlaying) rateStart(0); await tsFlush(); audioCtx = audioCtx || new AudioContext(); calibBpm = 90; calibOn = ob.calib = true;
        invoke('calib_start', { bpm: calibBpm }).catch(e => { calibOn = ob.calib = false; obDraw(); toast(String(e)); }); },
    tadj(b) { setLatency((tset().latency_ms ?? 0) + +b.dataset.d); const el = $('#ob-ms'); if (el) el.textContent = fmtMs(tset().latency_ms ?? 0); return true; },
    tok() { ob.tDone = true; ob.calib = false; calibStop(); },
    empty() { rtGateOk = true; },
    async splay(b) { if (ob.calib) { ob.calib = false; calibStop(); } await tsFlush(); rateStart(+b.dataset.v); },
    ssave() { if (!ratePlaying) return; tset().max_rate = ratePlaying; save(); rateStart(0); },
    async trygo() { await tsFlush(); try { await invoke('vibe_start', { pattern: 'Wave' }); } catch (e) { fail(e); return; }
        ob.tryit = 'run'; ob.tryT0 = performance.now(); clearTimeout(ob.tryEndT); ob.tryEndT = setTimeout(() => obTryEnd(false), 35000); obDraw(); if (!ob.tryRaf) ob.tryRaf = requestAnimationFrame(obTryTick); return true; },
    async folder() { const f = await invoke('pick_folder').catch(() => null); if (f) addFolders([f]); },   // (the Which folder? question would open behind this popup: Windows' own folder window is asked directly)
    aigo() { aiDl = { state: 'running', all_got: 0, all_size: ob.ai?.list?.missing_bytes || 0, done: [], errors: [] };
        invoke('ai_download').catch(e => { aiDl = { ...(aiDl || {}), state: 'error', errors: [['', String(e?.message || e)]] }; obDraw(); }); },
    aistop() { invoke('ai_download_stop').catch(() => {}); return true; },
    ailook() { ob.aiBad = false; obAiLook(); },
    zoom(b) { localStorage.setItem('st-ui-zoom', b.dataset.v); uiZoomApply(); },
    upd() { S.updates = S.updates || {}; S.updates.check = !S.updates.check; save(); renderSwitches(); },
    discord() { invoke('open_link', { target: 'discord' }).catch(fail); return true; },
};
function obFinish() {
    obQuiet(); obToyInit();
    S.welcome = WELCOME_VERSION; if (S.library) S.library.script_setup = Math.max(1, S.library.script_setup || 0);   // the old "Your steamyscripts" question is not asked on top
    try { localStorage.setItem('st-first-try', 'done'); } catch (_) {}   // Try it now happened in here
    save(); closeWelcome(); ftRender(); renderHomeSide?.();
    toast(ob.again ? 'Done. Everything is kept.' : (S.library?.folders || []).length ? 'Welcome in. Your videos wait in the library.' : 'Welcome in. Add your videos on home whenever you like.', 5000);
}
/** the popup's own page: built when it opens (the first start, and Settings → About → the first-start tour) */
function obOpen() {
    const el = $('#welcome .welc'); el.classList.add('ob', 'ob-a');
    ob.again = (S.welcome || 0) >= WELCOME_VERSION;
    Object.assign(ob, { at: 0, age: ob.again, stopBtn: ob.again, stopEsc: false, noToy: false, scanAt: 0, say: '', calib: false, tDone: false, tryit: 'idle', aiBad: false });
    ob.seen = new Set(); ob.later = new Set();
    el.innerHTML = `<div class="wl" id="wel-pic"><div class="logo"><img src="logo-light.svg" alt="steamytoy"></div>
            <div class="wn-hero"><h2>Let’s get you <br><span>set up.</span></h2><p>Your toy. Your videos. Your PC.</p></div>
            <ol class="ob-rail" id="ob-rail"></ol></div>
        <div class="wr">
            <div class="ob-head"><div class="ts-steps" id="ob-prog"></div><h4 id="ob-h"></h4><p id="ob-p"></p></div>
            <div class="wb" id="ob-body"></div>
            <div class="wf"><button class="panic ob-stop" data-ob="stop">${obIc('stop')}<span>Stop</span></button><span class="ob-why" id="ob-why"></span><span class="grow"></span>
                <button class="s-btn s-btn-ghost" id="ob-back">Back</button><button class="s-btn s-btn-ghost" id="ob-skip">Skip for now</button><button class="s-btn s-btn-primary" id="ob-next">Next</button></div>
        </div>`;
    $('#ob-back').onclick = () => obGo(ob.at - 1);
    $('#ob-skip').onclick = () => { ob.later.add(ob.at); obGo(ob.at + 1); };
    $('#ob-next').onclick = () => { ob.later.delete(ob.at); ob.at === OB_STEPS.length - 1 ? obFinish() : obGo(ob.at + 1); };
    el.onclick = async e => { const b = e.target.closest('[data-ob]'); if (!b || b.disabled || !el.contains(b)) return; if (b.tagName === 'LABEL') e.preventDefault();
        const own = await OB_ACT[b.dataset.ob]?.(b); if (!own) obDraw(); };
    obBind(); obCan.bind(el); obAiLook();
}
function obBind() {
    if (ob.bound) return; ob.bound = true;
    listen('toy', () => { if (!wel.on) return; if (obConn()) { ob.noToy = false; ob.scanAt = 0; } obDraw(); setTimeout(obDraw, 600); });   // (app.js takes the toy's saved entry first)
    listen('toy-lost', () => { if (!wel.on) return; ob.calib = false; if (ob.tryit === 'run' || ob.tryit === 'ask') { ob.tryit = 'idle'; cancelAnimationFrame(ob.tryRaf); ob.tryRaf = 0; } obDraw(); });
    listen('stopped', () => obStopped('key'));
    listen('vibe', v => { if (wel.on && !v && (ob.tryit === 'run' || ob.tryit === 'ask') && performance.now() - ob.tryT0 > 400) obTryEnd(true); });
    listen('calib-beat', () => { if (!wel.on || !ob.calib) return; const b = $('#ob-beat'); if (b) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90); } });
    listen('ai-models', () => { if (wel.on) setTimeout(obAiLook, 150); });
    listen('library-busy', () => { if (wel.on) setTimeout(obDraw, 300); });
    $('#panic')?.addEventListener('click', () => obStopped('top'));
    // Esc twice is Stop on every step (the stop key itself is heard by the engine; this also counts it when that key was changed)
    document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !wel.on || document.querySelector('#lk-set.on, #ask-pop.on')) return;
        if (performance.now() - ob.escAt < 700) { ob.escAt = 0; invoke('stop_all').catch(() => {}); obStopped('esc'); } else ob.escAt = performance.now(); }, true);
    setInterval(() => { if (wel.on && OB_STEPS[ob.at].draw === obToyStep && toy?.search_ends && !obConn()) obDraw(); }, 1000);   // the search's countdown
}
