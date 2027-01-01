'use strict';
// 1.70.0 – steamyhome with your toy on it (Idea 3, the user's pick A2: "A2, but the list for the toy profiles is that empty area
// on the left"). steamyvibe is no tab any more: home's left column is the toy – the toy, this toy's profile, my toys, play
// without a video.
// 1.71.0 – the profile changes right here (`change` / `done`), the pattern tiles, the strength and Start / Stop.
// 1.72.0 – the rest of the drawing (the user, 2026-12-12: "Yes, renew and build"):
//   · the big toy picture with the page's one live number (a vibrator's rings, a stroker's tall track with its ring)
//   · looking: the turning ring, a toy that's on too as a row with Connect, "stop looking"
//   · the profile as slim rows: one range track with two handles; Ramp-up for a vibrator; "Invert the stroke" for a stroker
//   · a click on a toy in *my toys* shows its profile above (a second toy that is on: `connected`, and "make it the active toy")
//   · Patterns · Sound · Keys right here: Sound and Keys are steamyvibe's own controls, lent to this column while it shows
// Two toys playing together ("plays along") is NOT built: the engine drives one toy, with that toy's own limits – see TODO.
// Safety (strokers): range and top speed are facts. The range can only be made smaller here (wider: the toy's setup, with a try),
// top speed and sudden turns have no control at all (the stroker guard). Nothing in this column offers a faster or wilder stroke.
let htOpen = false, htMine = false, htHold = false, htShow = '', htKeys = false, htLo0 = 0, htHi0 = 100, htFor = '';
const htPats = str => (S.patterns || []).filter(p => str ? p.kind === 'stroke' : p.kind !== 'stroke');
function htPatPic(p) {
    if (p.kind === 'stroke') return `<svg viewBox="0 0 100 30" preserveAspectRatio="none"><path class="pl" d="${typeof strokePath === 'function' ? strokePath(p.points || []) : ''}"/></svg>`;
    const d = p.name === 'Random' ? 'M0 18 L10 6 L20 22 L30 12 L40 26 L50 4 L60 16 L70 10 L80 24 L90 8 L100 18' : (typeof patPath === 'function' ? patPath(p.steps.length === 1 ? [p.steps[0], p.steps[0]] : p.steps) : '');
    return typeof patPic === 'function' ? patPic(d) : '';
}
/** the mode of *play without a video*: steamyvibe's own (patterns / sound), or the keys */
const htMode = () => htKeys ? 'keys' : (typeof soundMode === 'function' && soundMode() ? 'sound' : 'patterns');
/** a slim row of the profile: its name, a thin track (or anything else), its value */
const htRow = (k, mid, v, cls = '') => `<div class="ht-r ${cls}"><span>${k}</span><span class="ht-m">${mid}</span><b>${v}</b></div>`;
const htTrack = (lo, hi, knob) => `<span class="ht-trk"><i style="left:${lo}%;right:${100 - hi}%"></i>${knob ? `<u style="left:${hi}%"></u>` : ''}</span>`;
const htRamp = ms => ms ? (ms / 1000).toFixed(1) + ' s' : 'off';

function hmToyCol() {
    const el = $('#hm-toycol'); if (!el || !S) return;
    if (htHold) return;   // (a slider is being dragged: nothing is redrawn under the mouse)
    if (!$('#ht-a')) el.innerHTML = '<div id="ht-a"></div><section class="ht-play" id="ht-play"><div id="ht-ph"></div><div id="ht-slot"></div><div id="ht-pf"></div></section>';
    const conn = toy?.state === 'connected', t = toy?.toy, start = !toy || toy.state === 'starting';
    const look = !conn && (start || !!toy.search_ends), also = conn && !!toy.looking;
    const kind = toyKind(), str = kind === 'stroke', ts = tset(), saved = Object.entries(S.toys || {}).sort((a, b) => (b[1].last_connected || 0) - (a[1].last_connected || 0));
    const kw = k => k === 'stroke' ? 'stroker' : 'vibrator';
    // a toy that is on too (the second one): a row with Connect
    const pend = toy?.pending, pk = pend && S.toys?.[pend]?.kind;
    const found = pend ? `<div class="ht-found"><span><b>${esc(shortName(pend))}</b><small>${pk ? kw(pk) + ' · ' : ''}${conn ? 'on too' : 'found'}</small></span><button class="s-btn s-btn-primary" data-ht-act="connect">${conn ? 'Switch to it' : 'Connect'}</button>${conn ? '<button class="hm-link" data-ht-act="notnow">not now</button>' : ''}</div>` : '';
    let h = '';
    // ---- the toy
    if (conn) {
        const bat = t.battery;
        const pic = str ? `<span class="ht-big str" id="ht-big" aria-hidden="true"><i class="rg" style="top:${100 - Math.round(ts.stroke_max ?? 95)}%;bottom:${Math.round(ts.stroke_min ?? 5)}%"></i><i class="ring"></i></span>`
            : `<span class="ht-big vib" id="ht-big" aria-hidden="true"><i></i><i></i><i class="core"></i><b class="ht-num" id="ht-num">0<small>%</small></b></span>`;
        h += `<section class="ht-toy">${pic}<span class="ht-tx"><span class="s-label">your toy</span><b>${esc(t.name)}</b>
            <small><i class="ht-dot"></i>${kw(kind)} · connected${t.sim ? ' (simulated)' : ''}</small>
            <small>battery <em${batOld(t) ? ' class="bat-old"' : ''}>${bat != null ? bat + ' %' + (batOld(t) ? ' · ' + batOld(t) : '') : '–'}</em> · timing <em>${fmtMs(ts.latency_ms ?? 0)}</em></small></span></section>
            ${found}${also ? '<div class="ht-also"><span class="dim">looking for another toy…</span><button class="hm-link" data-ht-act="stoplook">stop looking</button></div>' : ''}`;
    } else if (look) {
        const handy = typeof handyKnown === 'function' && handyKnown();
        h += `<section class="ht-toy ht-look"><span class="ht-big look" aria-hidden="true"><b>${start ? 'starting…' : 'looking…'}</b></span>
            <span class="ht-tx"><span class="s-label">your toy</span><b>${start ? 'starting the toy engine…' : 'looking for toys…'}</b>
            <small><i class="ht-dot scan"></i>${toy?.seen ? 'it’s there, but it didn’t connect · trying again' : 'switch your toy on and hold it close'}${handy ? ' · the Handy: hold its Action button' : ''}</small></span>
            ${found}${start ? '' : '<button class="hm-link ht-stop" data-ht-act="stoplook">stop looking</button>'}</section>`;
    } else {
        const lost = toy?.lost, bad = toy?.trouble;
        h += `<section class="ht-toy ht-none"><span class="ht-big none" aria-hidden="true"><b>${saved.length ? 'not on' : 'no toy yet'}</b></span>
            <span class="ht-tx"><span class="s-label">your toy</span><b>${lost ? esc(shortName(lost)) + (toy.by_you ? ' · disconnected' : ' · lost') : saved.length ? 'not connected' : 'no toy yet'}</b>
            <small>${bad ? 'Your PC’s Bluetooth doesn’t answer properly. Press help.' : toy?.seen ? 'it’s there, but it didn’t connect · switch it off and on, then press Find my toy' : saved.length ? 'switch it on, then press Find my toy' : 'Bluetooth vibrators and strokers · the rest of steamytoy works without one'}</small></span>
            ${found}<div class="ht-btns"><button class="s-btn s-btn-primary" data-ht-act="find">Find my toy</button><button class="hm-link" data-hm-act="toy">help</button></div></section>`;
    }
    // ---- this toy's profile: the connected toy's, or the one you clicked in my toys
    const pn = htShow && S.toys?.[htShow] ? htShow : (conn ? t.name : ''), p = pn ? S.toys[pn] : null;
    if (p) {
        const mine = conn && pn === t.name, on2 = !mine && pend === pn, pstr = p.kind === 'stroke';
        const lo = Math.round(p.stroke_min ?? 5), hi = Math.round(p.stroke_max ?? 95), mx = Math.round((p.max_vibe ?? 1) * 100), rp = S.vibe.ramp_ms ?? 800;
        const lat = fmtMs(p.latency_ms ?? 0), sync = mine ? `<button class="s-btn" data-ht-act="sync">${icon('i-sync')}Sync & speed test</button>` : '';
        let body;
        if (!htOpen) {
            body = pstr ? htRow('Range', htTrack(lo, hi), `${lo} – ${hi} %`) + htRow('Top speed', '🛡 gentle, always', '') + htRow('Invert', p.invert ? 'on · up is down' : 'off', '') + htRow('Timing', '', lat)
                : htRow('Max vibration', htTrack(0, mx, 1), `${mx} %`) + htRow('Ramp-up', htTrack(0, rp / 30, 1), htRamp(rp));
        } else if (pstr) {
            body = htRow('Range', `<span class="dual2 ht-dual" id="ht-dual"><span class="dtrack"><i class="ht-room" style="left:${htLo0}%;right:${100 - htHi0}%"></i><i class="dsel" id="ht-dsel" style="left:${lo}%;right:${100 - hi}%"></i></span><input type="range" data-ht="ht-lo" min="0" max="100" value="${lo}" aria-label="Lowest point"><input type="range" data-ht="ht-hi" min="0" max="100" value="${hi}" aria-label="Highest point"></span>`, `<span id="ht-rg-v">${lo} – ${hi} %</span>`)
                + htRow('Top speed', '🛡 gentle <small>not a setting</small>', '')
                + htRow('Sudden turns', '🛡 smoothed <small>always</small>', '')
                + htRow('Invert the stroke', `<label class="s-switch${p.invert ? ' s-on' : ''}" data-ht-act="invert" role="switch" aria-checked="${!!p.invert}" tabindex="0"><i></i><small>up is down</small></label>`, '')
                + htRow('Timing', lat, sync, 'tm')
                + `<div class="ht-btns">${mine ? '<button class="s-btn" data-ht-act="range">Try the range</button>' : ''}<button class="hm-link" data-ht-act="setup">wider than this? the toy’s setup →</button></div>`;
        } else {
            body = htRow('Max vibration', `<input type="range" class="rng acc" data-ht="ht-vmax" min="5" max="100" value="${mx}">`, `<span id="ht-vmax-v">${mx} %</span>`)
                + htRow('Ramp-up', `<input type="range" class="rng acc" data-ht="ht-ramp" min="0" max="3000" step="100" value="${rp}">`, `<span id="ht-ramp-v">${htRamp(rp)}</span>`)
                + htRow('Timing', lat, sync, 'tm')
                + (mine ? `<div class="ht-btns"><button class="s-btn" data-ht-act="feel">Try it</button><button class="s-btn" data-hm-act="buzz">Test buzz</button></div>` : '');
        }
        h += `<section class="ht-box ht-prof${htOpen ? ' open' : ''}"><div class="ht-hd"><span class="s-label">this toy’s profile</span>${mine ? '' : `<em class="ht-chip">${esc(shortName(pn))} · ${on2 ? 'connected' : 'saved · off'}</em>`}<span class="grow"></span><button class="hm-link" data-ht-act="${htOpen ? 'done' : 'change'}">${htOpen ? 'done' : 'change'}</button></div>
            ${body}${on2 ? '<div class="ht-btns"><button class="s-btn" data-ht-act="connect">Make it the active toy</button></div>' : ''}</section>`;
    }
    // ---- my toys (at 1100 px it folds into one button)
    if (saved.length) {
        h += `<section class="ht-mine${htMine ? ' open' : ''}"><div class="ht-hd"><span class="s-label">my toys</span><span class="dim">click one = its profile</span><button class="hm-link ht-fold" data-ht-act="mine">my toys · ${saved.length} ${htMine ? '▴' : '▾'}</button></div>
            <div class="ht-list">${saved.map(([n, s]) => { const on = conn && n === t.name, st = s.kind === 'stroke', too = !on && pend === n;
                return `<button class="ht-t${on ? ' on' : ''}${n === pn ? ' sel' : ''}" data-ht-toy="${esc(n)}">${icon(st ? 'i-stroke' : 'i-vib')}<span><b>${esc(s.nickname || shortName(n))}</b><small>${st ? `stroker · ${Math.round(s.stroke_min ?? 5)} – ${Math.round(s.stroke_max ?? 95)} %` : `vibrator · max ${Math.round((s.max_vibe ?? 1) * 100)} %`}</small></span>${on ? '<em>active</em>' : too ? '<em class="g">connected</em>' : '<small class="dim">saved · off</small>'}</button>`; }).join('')}</div>
            <div class="ht-foot"><button class="hm-link" data-ht-act="${conn ? 'another' : 'find'}">+ add a toy</button><span class="grow"></span><button class="hm-link" data-hm-act="toy">help · log</button></div></section>`;
    }
    hmSet('#ht-a', h);
    $$('#ht-a input.rng').forEach(r => typeof setRange === 'function' && setRange(r, r.value));
    // ---- play without a video: Patterns · Sound · Keys, the strength, Start (while the profile is open it gives up its place)
    const play = $('#ht-play'); play.classList.toggle('hidden', htOpen);
    const mode = htMode(), pkind = typeof vKind === 'function' ? vKind() : (kind || 'vibrate'), pst = pkind === 'stroke';
    const v = pst ? (S.vibe.stroke_tempo ?? 50) : (S.vibe.intensity ?? 60);
    hmSet('#ht-ph', `<div class="ht-hd"><span class="s-label">play without a video</span>${conn ? '' : '<em class="ht-chip">preview · no toy</em>'}</div>
        <div class="ht-modes"><div class="seg" id="ht-seg">${[['patterns', 'Patterns'], ['sound', 'Sound'], ['keys', 'Keys']].map(([m, w]) => `<button class="${mode === m ? 'on' : ''}" data-ht-mode="${m}">${w}</button>`).join('')}</div>
        ${mode === 'patterns' ? `<label class="ht-str"><span>${pst ? 'speed' : 'strength'}</span><input type="range" class="rng acc" data-ht="ht-int" min="0" max="100" value="${Math.round(v)}"><b id="ht-int-v">${Math.round(v)}${pst ? '' : ' %'}</b></label>` : ''}</div>`);
    $$('#ht-ph input.rng').forEach(r => typeof setRange === 'function' && setRange(r, r.value));
    htLend(htOpen || !$('#v-home')?.classList.contains('on') ? '' : mode);   // (only while steamyhome shows: steamyvibe's page keeps its own otherwise)
    let foot = '';
    if (mode === 'patterns') {
        const pats = htPats(pst), pick = pst ? S.vibe.stroke_pattern : S.vibe.pattern, seven = pats.slice(0, 7), pk = pats.find(q => q.name === pick);
        if (pk && !seven.includes(pk)) seven[6] = pk;   // (1.77.0: the picked one always shows, also one you just sent here from edit)
        foot = `${pst ? '<span class="dim ht-soft">only slow, soft patterns for a stroker</span>' : ''}<div class="ht-pats">${seven.map(q => `<button class="ht-pat${q.name === pick ? ' on' : ''}" data-ht-pat="${esc(q.name)}">${htPatPic(q)}<b>${esc(q.name)}</b></button>`).join('')}<button class="ht-pat add" data-hm-act="vibe" data-tip="Draw your own, or change one"><b>+ New</b></button></div>
            <button class="hm-btn ht-start${vibeRunning ? '' : ' q'}" data-ht-act="start">${vibeRunning ? '■ Stop' : conn ? '▶ Start' : '▶ Preview'}</button>`;
    } else if (mode === 'sound') {
        foot = `<button class="hm-btn ht-start${typeof audioOn !== 'undefined' && audioOn ? '' : ' q'}" data-ht-act="listen">${typeof audioOn !== 'undefined' && audioOn ? '■ Stop' : '▶ Start listening'}</button>`;
    } else foot = `<span class="dim ht-soft">A key or mouse button starts a pattern, also while steamytoy is minimised. Stop: ${esc((S.stop_keys || []).join(' · ') || 'the Stop button')}</span>`;
    hmSet('#ht-pf', foot);
    htKick();
}
/** Sound and Keys are steamyvibe's own controls: they sit in this column while it shows them and go back to their page after */
const HT_LEND = { sound: ['#sound-mid'], keys: ['#triggers', '#tr-add'] }, htBack = new Map();
function htLend(which) {
    const slot = $('#ht-slot');
    for (const [k, sels] of Object.entries(HT_LEND)) for (const s of sels) {
        const n = $(s); if (!n) continue;
        if (slot && k === which) { if (n.parentNode !== slot) { if (!htBack.has(n)) { const ph = document.createComment('lent to steamyhome'); n.before(ph); htBack.set(n, ph); } slot.append(n); } }
        else if (htBack.has(n) && n.parentNode !== htBack.get(n).parentNode) htBack.get(n).after(n);
    }
    if (slot) slot.dataset.m = which;
    if (which === 'sound' && typeof renderSound === 'function') renderSound();
    if (which === 'keys' && typeof renderTriggers === 'function' && !$('#triggers')?.children.length) renderTriggers();
}
/** the live picture: the page's one live number. A vibrator's rings glow as strong as it buzzes right now (stopped: the
 *  strength that is set, dim); a stroker's ring sits where the toy is. Fed by what the toy really does (pushMeter → vNow). */
const htL = { v: 0, raf: 0, t: 0 };
/** (1.183.2, TODO 231) the toy says "still" 16 times a second: the picture is only drawn again when it would show something else */
function htRests(v, kind, since) {
    if (Math.abs(htL.v - v) > .004) return false;
    return kind === 'stroke' ? since > 500 : v < .004 && $('#ht-num')?.dataset.v === String(Math.round(S.vibe.intensity ?? 60));
}
function htKick() { if (!htL.raf && $('#v-home')?.classList.contains('on')) htL.raf = requestAnimationFrame(htTick); }
function htTick(now) {
    htL.raf = 0;
    const big = $('#ht-big'); if (!big || !$('#v-home')?.classList.contains('on') || typeof vNow === 'undefined') { htL.t = 0; return; }
    const dt = Math.min(60, now - (htL.t || now)); htL.t = now;
    const n = vNow, str = big.classList.contains('str');
    let moving;
    if (str) {
        const to = n.kind === 'stroke' ? n.to : htL.v, left = (n.end || 0) - now;
        htL.v += (to - htL.v) * (left > dt ? dt / left : 1);
        moving = n.kind === 'stroke' && now < (n.moved || 0) + 350;
        big.style.setProperty('--pos', Math.max(0, Math.min(1, htL.v)).toFixed(3));
    } else {
        const to = n.kind !== 'stroke' && now - (n.at || 0) < 1500 ? n.to : 0;
        htL.v += (to - htL.v) * Math.min(1, dt / 50); if (htL.v < .004 && !to) htL.v = 0;
        moving = htL.v > .004;
        big.style.setProperty('--lv', htL.v.toFixed(3));
        const num = $('#ht-num'), say = moving ? Math.round(htL.v * 100) : Math.round(S.vibe.intensity ?? 60);
        if (num && num.dataset.v !== say + (moving ? 'm' : '')) { num.dataset.v = say + (moving ? 'm' : ''); num.innerHTML = `${say}<small>%</small>`; }
    }
    big.classList.toggle('idle', !moving);
    if (moving || Math.abs(htL.v - (n.to || 0)) > .003 && now - (n.at || 0) < 2000) htL.raf = requestAnimationFrame(htTick); else htL.t = 0;
}
function htSlide(id, v) {
    const pn = htShow && S.toys?.[htShow] ? htShow : toyName(), t = S.toys?.[pn] || tset(), lab = $('#' + id + '-v');
    if (id === 'ht-vmax') { t.max_vibe = v / 100; if (lab) lab.textContent = v + ' %'; }
    if (id === 'ht-ramp') { S.vibe.ramp_ms = v; if (lab) lab.textContent = htRamp(v); }
    if (id === 'ht-lo' || id === 'ht-hi') {
        // the range can only get smaller here: never outside what it was when you pressed change
        // (bug hunt F56) … for THIS toy: when the profile shows another toy than the one change was pressed for (the active
        // toy changed meanwhile), its own range is the outer one. Before, the other toy's wider range was allowed, with no try
        if (htFor !== pn) { htFor = pn; htLo0 = Math.round(t.stroke_min ?? 5); htHi0 = Math.round(t.stroke_max ?? 95); }
        if (id === 'ht-lo') t.stroke_min = Math.max(htLo0, Math.min(v, (t.stroke_max ?? 95) - 5));
        else t.stroke_max = Math.min(htHi0, Math.max(v, (t.stroke_min ?? 5) + 5));
        const lo = Math.round(t.stroke_min), hi = Math.round(t.stroke_max), sel = $('#ht-dsel'), rv = $('#ht-rg-v');
        $$('#ht-dual input').forEach(i => i.value = i.dataset.ht === 'ht-lo' ? lo : hi);
        if (sel) { sel.style.left = lo + '%'; sel.style.right = (100 - hi) + '%'; } if (rv) rv.textContent = `${lo} – ${hi} %`;
    }
    if (id === 'ht-int') { const st = (typeof vKind === 'function' ? vKind() : toyKind()) === 'stroke'; if (st) S.vibe.stroke_tempo = v; else S.vibe.intensity = v; if (lab) lab.textContent = v + (st ? '' : ' %'); htKick(); }
    save();
}
function htAct(a) {
    const pn = htShow && S.toys?.[htShow] ? htShow : toyName(), t = S.toys?.[pn] || tset(), str = (typeof vKind === 'function' ? vKind() : toyKind()) === 'stroke';
    if (a === 'change') { htOpen = true; htFor = pn; htLo0 = Math.round(t.stroke_min ?? 5); htHi0 = Math.round(t.stroke_max ?? 95); hmToyCol(); return; }
    if (a === 'done') { htOpen = false; hmToyCol(); if (typeof renderToy === 'function') renderToy(); return; }
    if (a === 'mine') { htMine = !htMine; hmToyCol(); return; }
    if (a === 'sync') { openCalib(); return; }
    if (a === 'setup') { htOpen = false; openToySetup(pn); return; }
    if (a === 'invert') { t.invert = !t.invert; save(); hmToyCol(); return; }
    if (a === 'find' || a === 'another') { if (toy && toy.state !== 'starting' && !toy.search_ends && !toy.looking) invoke('toy_rescan').catch(e => toast(String(e))); else toast('It’s looking already. Switch your toy on now and keep it close', 4000); return; }
    if (a === 'stoplook') { invoke('toy_stop_search').catch(e => toast(String(e))); return; }
    if (a === 'connect') { htShow = ''; invoke('toy_switch', { accept: true }).catch(e => toast(String(e))); return; }
    if (a === 'notnow') { invoke('toy_switch', { accept: false }).catch(e => toast(String(e))); return; }
    if (a === 'feel') { invoke('toy_try_vibe', { level: t.max_vibe ?? 1 }).catch(e => toast(String(e))); return; }
    if (a === 'range') { invoke('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 2 }).catch(e => toast(String(e))); return; }
    if (a === 'listen') { $('#vb-start')?.click(); setTimeout(hmToyCol, 400); return; }
    if (a === 'start') {
        if (vibeRunning) invoke('vibe_stop').catch(() => {}); else { if (typeof pvwT0 !== 'undefined') pvwT0 = performance.now(); invoke('vibe_start', { pattern: str ? S.vibe.stroke_pattern : S.vibe.pattern }).catch(e => toast(String(e))); }   // (bug hunt F85)
        setTimeout(hmToyCol, 250);
    }
}
function bindHmToy() {
    const el = $('#hm-toycol'); if (!el || el.dataset.b) return; el.dataset.b = '1';
    el.addEventListener('pointerdown', e => {
        if (e.target.matches('input[type=range][data-ht]')) htHold = true;
        // two handles on one track: a click on the track moves the nearer one (both inputs lie on top of each other)
        const d = e.target.closest('#ht-dual'); if (d && e.target.tagName !== 'INPUT') { const r = d.getBoundingClientRect(), v = Math.round((e.clientX - r.left) / r.width * 100), ins = $$('#ht-dual input'); htSlide(Math.abs(v - +ins[0].value) < Math.abs(v - +ins[1].value) ? 'ht-lo' : 'ht-hi', v); }
    });
    addEventListener('pointerup', () => { if (htHold) { htHold = false; setTimeout(hmToyCol, 50); } });
    el.addEventListener('input', e => { const id = e.target.dataset?.ht; if (!id) return; if (e.target.classList.contains('rng') && typeof setRange === 'function') setRange(e.target, e.target.value); htSlide(id, +e.target.value); });
    el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-ht-act="invert"]')) { e.preventDefault(); htAct('invert'); } });
    el.addEventListener('click', e => {
        const a = e.target.closest('[data-ht-act]'); if (a) { e.preventDefault(); htAct(a.dataset.htAct); return; }
        const ty = e.target.closest('[data-ht-toy]'); if (ty) {
            // a click on a toy = its profile above (the same one again: back to the connected toy's)
            const n = ty.dataset.htToy; htShow = htShow === n || n === toy?.toy?.name ? '' : n; htOpen = false; hmToyCol(); return;
        }
        const m = e.target.closest('[data-ht-mode]'); if (m) {
            const w = m.dataset.htMode; htKeys = w === 'keys';
            if (w !== 'keys') $(`#vb-mode button[data-m="${w}"]`)?.click();   // (steamyvibe's own switch: it stops what the other mode plays)
            hmToyCol(); return;
        }
        const p = e.target.closest('[data-ht-pat]'); if (p) {
            const st = (typeof vKind === 'function' ? vKind() : toyKind()) === 'stroke'; if (st) S.vibe.stroke_pattern = p.dataset.htPat; else S.vibe.pattern = p.dataset.htPat; save();
            if (vibeRunning === 'ui') invoke('vibe_start', { pattern: p.dataset.htPat });
            hmToyCol();
        }
    });
}
