'use strict';
/* the toy – finding it, what it says about itself (the bar on top of steamyvibe, Toys & connection), its first-time setup, the sync test, the air pump */

// ------------------------------------------------------------------ the toy
function toyName() { return toy?.toy?.name || toy?.lost || ''; }
function toyKind() {
    if (toy?.toy) return toy.toy.kind;
    if (toy?.lost && S.toys[toy.lost]) return S.toys[toy.lost].kind;
    return '';
}
function tset() {
    const n = toyName();
    if (!n) return { kind: 'vibrate', max_vibe: 1, stroke_min: 5, stroke_max: 95, speed_limit: .8 };
    if (!S.toys[n]) S.toys[n] = { kind: toyKind() || 'vibrate', nickname: '', max_vibe: 1, stroke_min: 5, stroke_max: 95, speed_limit: .8, last_connected: 0 };
    return S.toys[n];
}
/** A Handy among the remembered toys (or the one just lost)? It needs its Action button after every disconnect. */
const handyKnown = () => /handy/i.test(toy?.lost || '') || Object.keys(S?.toys || {}).some(n => /handy/i.test(n));
const shortName = n => (n || '').replace(/^Lovense\s+/i, '').replace(/^The\s+/i, '');

// The state line of the toy card, with the search countdown (searches stop after a minute).
function renderSearchState() {
    const st = toy.state, t = toy.toy;
    const left = toy.search_ends ? Math.max(0, Math.round(toy.search_ends - Date.now() / 1000)) : 0;
    // (the Handy leaves Bluetooth mode whenever a connection ends: said when it's the toy you used last)
    const last = toy.lost || Object.entries(S.toys).sort((a, b) => b[1].last_connected - a[1].last_connected)[0]?.[0];
    const handy = /handy/i.test(last || '') ? ' Hold the Handy’s Action button first.' : '';
    const bad = st !== 'connected' && toy.trouble;
    $('#a-again-t').textContent = left ? `Searching… ${left} s` : 'Connect my toy';
    $('#a-state').textContent = bad ? (bad === 'failed' ? 'Windows says your PC’s Bluetooth has failed.' : bad === 'silent' ? 'Your PC’s Bluetooth is stuck: it hears nothing at all.' : 'Your PC’s Bluetooth doesn’t answer properly.') + ' Press What to do.'
        : st === 'connected' ? (t.sim ? 'Connected (simulated)' : 'Connected')
        : toy.seen ? (toy.paused ? 'Your toy is there, but it didn’t connect. Switch it off and on, then press Connect my toy.' : 'Your toy is there, but it didn’t connect. Trying again…')   // (1.200.1)
        : st === 'lost' && toy.by_you ? 'Disconnected. Connect my toy brings it back.' + handy
        : st === 'lost' ? (toy.paused ? 'Switched off? Switch it on, then press Connect my toy.' : `Switched off? Waiting for it${handy ? ' ·' + handy.replace(' first.', '') : ''}`)
        : st === 'starting' ? 'Starting the toy engine…'
        : toy.paused ? 'Switch your toy on, then press Connect my toy. The patterns also work without one.'
        : `Switch your toy on, steamytoy finds it by itself${handy ? ' ·' + handy.replace(' first.', '') : ''}`;
}

/** 1.16.1 (user: "i fear that users might not spot the connect button and give up in steamyvibe") – the pink button in the toy bar, the
 *  same words in the title bar and under Start. While it already searches nothing is started twice (the radio likes that) */
function connectToy() {
    if (toy?.state === 'connected') { show('vibe'); return; }
    show('vibe'); toyMore(false);
    const c = $('#active'); c.classList.remove('look'); void c.offsetWidth; c.classList.add('look');
    if (toy?.search_ends) { toast('It’s searching already. Switch your toy on now and keep it close', 4000); return; }
    if (toy && toy.state !== 'starting') invoke('toy_rescan').catch(e => toast(String(e)));   // (F53)
}

/** Toys & connection: takes the place of steamyvibe's three columns, the toy stays on top */
function toyMore(on) {
    $('#v-vibe').classList.toggle('more', on); $('#a-more').classList.toggle('on', on); $('#a-more').setAttribute('aria-expanded', on);
    if (on) { const ol = $('#log'); ol.scrollTop = ol.scrollHeight; } else requestAnimationFrame(drawSed);
}
function renderToy() {
    if (!toy) return;
    ftRender();   // (1.28.0) Try it now
    const st = toy.state, t = toy.toy, kind = toyKind();
    document.getElementById('app').dataset.toy = kind || genKind();   // (1.7.0: without a toy the picked kind's settings show)
    if (kind !== lastKind) {
        // vibrator ↔ stroker: steamyvibe switches its editor, triggers show the other pattern
        lastKind = kind;
        renderTriggers(); pvStart = performance.now();
        if (kind) autoFollowToy();
        if (typeof renderLibrary === 'function' && document.getElementById('v-lib')?.classList.contains('on')) renderLibrary();
        requestAnimationFrame(drawSed);
    }
    // title bar
    batDraw($('#hdr-bat'), st === 'connected' ? t.battery : null, batOld(t));
    const hdot = $('#hdr-dot'), htxt = $('#hdr-txt');
    if (st === 'connected') {
        hdot.className = 'dot ok';
        htxt.textContent = shortName(t.name);
        if (t.slow_link) htxt.insertAdjacentHTML('beforeend', '<u> · slow link</u>');   // (1.118.4)
        batSay(t);
    } else if (st === 'lost') { hdot.className = 'dot lost'; htxt.innerHTML = toy.by_you ? `${esc(shortName(toy.lost))}<u> · disconnected</u>` : 'toy gone<u> · look again</u>'; }
    else if (toy.paused) { hdot.className = 'dot'; htxt.textContent = 'Connect my toy'; }
    else { hdot.className = 'dot scan'; htxt.textContent = st === 'starting' ? 'starting…' : 'looking for your toy…'; }
    { const p = $('#hdr-pct'), b = st === 'connected' ? t.battery : null; p.textContent = b != null ? `${b} %` : ''; p.classList.toggle('hidden', b == null); p.classList.toggle('bat-old', !!batOld(t)); }
    $('#hdr-toy').dataset.st = st === 'connected' ? 'on' : st === 'lost' ? (toy.by_you ? 'off' : 'gone') : toy.paused ? 'ask' : 'look';

    $('#hdr-toy').classList.toggle('ask', st !== 'connected' && st !== 'starting' && !!toy.paused);
    $('#hdr-toy').dataset.tip = st === 'connected' ? (t.slow_link ? 'Bluetooth is slow right now, so fast hits can run together. steamytoy keeps asking for a quicker link. If it stays like this, switch Bluetooth off and on in Windows while nothing plays.' : batOld(t) ? `The battery was ${t.battery} % ${batOld(t)}. The toy hasn’t answered since.` : 'Your toy, on home') : st === 'lost' && !toy.by_you ? 'Click to look for it again' : 'Connect your toy on home';

    // active card
    const card = $('#active');
    card.classList.toggle('on', st === 'connected');
    card.classList.toggle('lost', st === 'lost');
    const name = t?.name || toy.lost;
    const first = !name && !Object.keys(S.toys).length;   // (nothing was ever connected: the three steps)
    $('#a-name').textContent = name || (toy.paused ? 'No toy found' : first ? 'Connect your toy' : 'No toy connected');
    $('#a-steps').classList.toggle('hidden', !first || !!toy.paused);
    const stopped = st !== 'connected' && (!!toy.paused || !!toy.by_you);
    const off = st !== 'connected' && st !== 'starting';
    card.classList.toggle('ask', off);
    $('#a-again').classList.toggle('hidden', !off); $('#a-again').classList.toggle('wait', off && !stopped);
    $('#a-why').classList.toggle('hidden', !stopped || !!toy.by_you); $('#a-why').textContent = toy.trouble ? 'What to do' : 'Why wasn’t it found?';
    $('#a-pic').innerHTML = icon(kind === 'stroke' ? 'i-stroke' : kind === 'vibrate' ? 'i-vib' : 'i-bt');
    $('#a-dot').className = 'dot ' + (st === 'connected' ? 'ok' : st === 'lost' ? 'lost' : toy.paused ? '' : 'scan');
    renderSearchState();
    renderFindHelp();
    const tested = name && /gush 2|handy 2 pro/i.test(name);
    $('#a-tested').classList.toggle('hidden', !name || !tested);
    $('#a-untested').classList.toggle('hidden', !name || tested || t?.sim);
    $('#a-actions').classList.toggle('hidden', st !== 'connected');
    // what steamytoy drives on this toy – and what it leaves alone (toys with more functions);
    // while searching, for Handy owners: how to get it back into Bluetooth mode
    const thr = !!S?.toys?.[name]?.thrust_on && !!t?.unused?.includes('thrusting');   // (1.179.0)
    const uses = st === 'connected' && t?.uses ? t.uses + (thr ? ' + thrusting' : '') : '', idle = (t?.unused || []).filter(x => !thr || x !== 'thrusting');
    const handyTip = st !== 'connected' && st !== 'starting' && handyKnown();
    $('#a-uses').classList.toggle('hidden', !uses && !handyTip);
    $('#a-uses').innerHTML = uses ? `Uses <b>${esc(uses)}</b>${idle.length ? ` · <span data-help="steamytoy only drives what it was made for. The other functions stay off.${idle.includes('thrusting') ? ' Thrusting has a switch in Settings, on this toy.' : ''} Stop still stops everything on the toy.">leaves alone</span>: ${esc(idle.join(', '))}` : ''}`
        : handyTip ? '<b>The Handy:</b> hold its Action button to switch it back to Bluetooth mode – it leaves Bluetooth mode whenever a connection ends.' : '';
    
    $('#a-meta').classList.toggle('hidden', !name);
    $('#a-indet').classList.toggle('hidden', st === 'connected' || stopped);
    $('#a-test').innerHTML = kind === 'stroke' ? `${icon('i-stroke')}Test stroke` : `${icon('i-zap')}Test buzz`;
    const ts = name ? tset() : {};
    $('#m1').textContent = st === 'connected' && t.battery != null ? `${t.battery} %${batOld(t) ? ` · ${batOld(t)}` : ''}` : st === 'connected' ? 'not reported' : '–';
    $('#m1').classList.toggle('bat-old', st === 'connected' && !!batOld(t));
    tipHelp($('#m1'), st === 'connected' && t.battery == null ? "This toy doesn't send its battery level over Bluetooth." : '');
    $('#hello-l').textContent = kind === 'stroke' ? 'Short move on connect' : 'Short buzz on connect';
    $('#m3').textContent = name ? fmtMs(ts.latency_ms ?? 0) : '–';
    $('#m4').textContent = st === 'connected' ? `since ${clock(t.since)}` : st === 'lost' ? `lost at ${clock(toy.lost_at)}` : '–';

    // in Toys & connection: with a toy connected, look for a second one (Search again is in the bar)
    const rs = $('#rescan'), left = toy.search_ends ? Math.max(0, Math.round(toy.search_ends - Date.now() / 1000)) : 0;
    rs.classList.toggle('hidden', st !== 'connected');
    rs.innerHTML = `${icon('i-refresh')}${toy.looking ? `Looking for another toy… ${left} s` : 'Look for another toy'}`;
    rs.dataset.tip = 'Scans for a minute. A second toy you switch on then asks whether to switch to it.';
    rs.disabled = !!toy.looking;
    // second toy
    $('#notice').classList.toggle('hidden', !toy.pending);
    $('#notice-txt').innerHTML = toy.pending ? `<b>${esc(toy.pending)}</b> is on too. Switch to it?` : '';

    // my toys
    const entries = Object.entries(S.toys).sort((a, b) => b[1].last_connected - a[1].last_connected);
    $('#mytoys').innerHTML = entries.length ? entries.map(([n, x]) => {
        const status = (t && t.name === n) ? '<i class="dot ok"></i>Active'
            : (toy.lost === n) ? '<i class="dot lost"></i>Lost'
            : (toy.pending === n) ? '<i class="dot scan"></i>On, not used' : esc(when(x.last_connected));
        return `<div class="mytoy"><div class="ic">${icon(x.kind === 'stroke' ? 'i-stroke' : 'i-vib')}</div>
            <div class="what">${esc(n)}<small>${x.kind === 'stroke' ? 'Stroke' : 'Vibrate'} · ${/gush 2|handy 2 pro/i.test(n) ? 'tested' : 'untested'}</small></div>
            <span class="st">${status}</span></div>`;
    }).join('') : '<div class="hint">Toys you connect are remembered here, with their settings.</div>';

    // log
    const ol = $('#log');
    const atBottom = ol.scrollTop + ol.clientHeight >= ol.scrollHeight - 4;
    const lines = toy.log.concat(diagLog).sort((a, b) => a.t - b.t);
    ol.innerHTML = lines.map(l => `<li><time>${new Date(l.t * 1000).toTimeString().slice(0, 8)}</time><span class="${esc(l.level)}">${esc(l.msg)}</span></li>`).join('');
    if (atBottom) ol.scrollTop = ol.scrollHeight;

    // steamygen's sidebar
    if (st === 'lost' && !lostSince) {
        lostSince = Date.now();
        clearTimeout(lockTimer); lockTimer = setTimeout(renderToy, 3100);
    }
    if (st !== 'lost') lostSince = 0;
    const lk = locked();
    $('#v-fun').classList.toggle('notoy', lk);
    renderVibe();
    renderFunToy();
}

// Bluetooth diagnostics from Buttplug's own log: which devices are nearby, and its warnings
const btSeen = new Map();   // peripheral id → name
const diagLog = [];
let btAdapterMissing = false, diagRaf = 0;
function onEngineLog(p) {
    const raw = String(p?.message || ''), msg = raw.replace(/^(\[[^\]]*\])+\s*/, '');
    const m = msg.match(/Device (.*) \(PeripheralId\(([^)]*)\)\) found/);
    if (m) {
        const name = m[1].trim(), id = m[2];
        if (!btSeen.has(id) || (name && !btSeen.get(id))) { btSeen.set(id, name); renderBtSeen(); }
        return;
    }
    if (/adapter not found/i.test(msg)) { btAdapterMissing = true; renderBtSeen(); }
    if (/adapter found/i.test(msg) && !/not found/i.test(msg)) { btAdapterMissing = false; renderBtSeen(); }
    // Buttplug warnings / errors (level 4 = warn, 5 = error) go into the visible log
    // (1.186.0, TODO 256: only the toy engine's. The sound reader's "skipped 4 bytes of junk" stood here as Bluetooth, once for every opened video)
    if (p?.level >= 4 && /^(\[[^\]]*\])*\[(buttplug|btleplug)/.test(raw) && !/DeviceListReceived dropped|errored while trying to connect/.test(msg)) {   // (1.200.1: a failed connection has a plain line of its own)
        diagLog.push({ t: Date.now() / 1000, level: 'warn', msg: 'Bluetooth: ' + msg.slice(0, 220) });
        if (diagLog.length > 30) diagLog.shift();
        if (!diagRaf) diagRaf = requestAnimationFrame(() => { diagRaf = 0; renderToy(); });
    }
}
/** 1.24.0: a whole minute of searching without a single device nearby, where there were some before: Bluetooth itself is stuck (it
 *  happened on 2026-12-03 and 04, steamytoy said "switch your toy on"). Each search counts what it hears from zero. */
let btQuiet = false;
/** 1.51.1 CI 2.0 (the user's pick "A4, C12", CI-2-jolt.html): when the toy connects, ON in steamyvibe's heart for about 1 s and the
 *  toy's name in the toy line tears once (f-jolt, 160 ms). Only from not connected to connected: not on toy lost, warnings or Stop;
 *  Reduce motion turns it off. */
let onJoltT;
function toyOnJolt() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const n = $('#a-name'), g = $('#vglow');
    if (n) { n.classList.remove('jolt'); void n.offsetWidth; n.classList.add('jolt'); setTimeout(() => n.classList.remove('jolt'), 400); }
    if (g) { clearTimeout(onJoltT); g.classList.add('is-on'); onJoltT = setTimeout(() => g.classList.remove('is-on'), 1000); }
}
function btHeard(st, was) {
    if (st.search_ends && !was?.search_ends) { btSeen.clear(); btQuiet = false; }
    if (!st.search_ends && was?.search_ends && st.paused && st.state !== 'connected') {
        if (btSeen.size) localStorage.setItem('st-bt-worked', '1');
        else btQuiet = !btAdapterMissing && !!localStorage.getItem('st-bt-worked');
    }
    if (st.state === 'connected') { btQuiet = false; if (!st.toy?.sim) localStorage.setItem('st-bt-worked', '1'); }
    if (btQuiet && st.paused && !st.by_you && !st.trouble) st.trouble = 'silent';
    return st;
}
let btT;
function renderBtSeen() {
    clearTimeout(btT);
    btT = setTimeout(() => {
        const el = $('#bt-seen'); if (!el) return;
        if (btAdapterMissing) { el.innerHTML = '<span class="warn-t">Bluetooth adapter not found. Is Bluetooth switched on?</span>'; return; }
        // other people's device names stay hidden – only toy names are shown
        const toyish = btToySignals();
        el.innerHTML = `Bluetooth sees <b>${btSeen.size}</b> device${btSeen.size === 1 ? '' : 's'} nearby`
            + (toyish.length ? ` · <span class="toyhit">toy signals: ${toyish.map(esc).join(', ')}</span>` : ' · no toy signal yet');
        renderFindHelp();
    }, 150);
}
const btToySignals = () => [...new Set([...btSeen.values()].filter(n => n && /^(LVS|OHD|Lovense|The Handy|Handy)/i.test(n.trim())))].sort();

// After a search found nothing: what steamytoy saw decides which help step comes first.
function renderFindHelp() {
    const box = $('#findhelp'); if (!box || !toy) return;
    const on = !!toy.paused && toy.state !== 'connected' && !toy.by_you;
    box.classList.toggle('hidden', !on);
    if (!on) return;
    const toys = btToySignals(), n = btSeen.size;
    let lead, hot;
    $('#findhelp .s-label').textContent = toy.trouble ? 'Your PC’s Bluetooth needs a fresh start' : "Why wasn't my toy found?";
    if (toy.trouble) { lead = (toy.trouble === 'failed' ? 'Windows says the Bluetooth adapter has failed.' : toy.trouble === 'silent' ? 'In a whole minute Bluetooth didn’t hear a single device, not even the ones it heard before. That’s the PC’s Bluetooth, not your toy.' : 'Your toy connected, but didn’t answer and was gone again. Mostly the PC’s Bluetooth is stuck then, not the toy, so steamytoy doesn’t search by itself.') + ' 1. Switch the toy off and on. 2. Switch Bluetooth off and on in Windows. 3. Press Connect my toy. Still the same? Shut the PC down, unplug it for a minute, then start it again (a restart isn’t enough).'; hot = ['bt', 'driver']; }
    else if (btAdapterMissing) { lead = 'Windows reports no Bluetooth adapter – Bluetooth is probably switched off, or its driver is missing.'; hot = ['bt', 'driver']; }
    else if (toys.length) { lead = `steamytoy saw a toy signal (${toys.join(', ')}), but it didn't connect – usually something else is holding the toy, or it's paired in Windows.`; hot = ['held', 'paired']; }
    else if (!n) { lead = "Bluetooth didn't see a single device nearby – that points to Bluetooth itself (switched off, or a driver problem) rather than the toy."; hot = ['bt', 'driver']; }
    else { lead = `Bluetooth works (it sees ${n} device${n === 1 ? '' : 's'} nearby), but none of them was a toy – it's probably off, busy with another app or phone, or out of reach.`; hot = ['toy', 'held', 'near']; }
    if (handyKnown() && !toy.trouble && !hot.includes('toy')) hot = ['toy', ...hot];
    $('#fh-lead').textContent = lead;
    $$('#findhelp .fh-steps li').forEach(li => li.classList.toggle('hot', hot.includes(li.dataset.k)));
}

// ------------------------------------------------------------------ sync test (toy timing calibration)
let calibOn = false, calibBpm = 0, audioCtx = null;
/** 1.101.0 (the user: "a very short looping funscript thats always there for the small sync test"): the test clip's hits, from and length in ms;
 *  the toy plays the same list (CLIP in engine.rs). calibBpm 0 = the clip */
const CLIP_HITS = [[0, 130], [500, 130], [1000, 130], [1500, 130], [2000, 900]], CLIP_MS = 4000;
const clipOn = () => calibBpm === 0 && toyKind() !== 'stroke';
let clipT0 = 0, clipRaf = 0, echoIv = 0, echoAt = 0;
function clipDraw() {
    cancelAnimationFrame(clipRaf);
    const c = $('#cb-clip canvas'), g = c.getContext('2d'), W = c.width, H = c.height, P = stCol('--s-magenta', '#ff3df2');
    const t = calibOn && clipT0 ? (performance.now() - clipT0 + CLIP_MS) % CLIP_MS : -1, hit = t >= 0 && CLIP_HITS.some(h => t >= h[0] && t < h[0] + h[1]);
    g.clearRect(0, 0, W, H);
    if (hit) { g.globalAlpha = .2; g.fillStyle = P; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    const s = hit ? 220 : 190; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.25)'; g.strokeRect(W / 2 - s / 2, 150 - s / 2, s, s); if (hit) { g.fillStyle = P; g.fillRect(W / 2 - s / 2, 150 - s / 2, s, s); }
    const X = ms => 40 + ms / CLIP_MS * (W - 80), y = H - 40, h = 90;
    g.beginPath(); g.moveTo(X(0), y); for (const [a, l] of CLIP_HITS) { g.lineTo(X(a), y); g.lineTo(X(a), y - h); g.lineTo(X(a + l), y - h); g.lineTo(X(a + l), y); } g.lineTo(X(CLIP_MS), y);
    g.lineWidth = 4; g.strokeStyle = P; g.stroke();
    if (t >= 0) { g.fillStyle = '#fff'; g.fillRect(X(t) - 2, y - h - 14, 4, h + 28); }
    if (calibOn && clipOn()) clipRaf = requestAnimationFrame(clipDraw);
}
/** 1.101.0: a Lovense toy says OK to every command: how long that takes, the last ones as bars, and what steamytoy does about it */
async function echoLook() {
    const box = $('#cb-echo'); if (!calibOn || toyKind() === 'stroke') return;
    let a; try { a = await invoke('toy_echo'); } catch { return; }
    if (!calibOn || !a) return;
    const v = a.last || [], s = [...v].sort((x, y) => x - y), k = Math.floor(s.length / 10), lo = s[k], hi = s[s.length - 1 - k];
    box.classList.remove('hidden');
    if (v.length < 6) { box.classList.remove('bad'); $('#ec-ms').textContent = ''; $('#ec-bars').innerHTML = ''; $('#ec-say').textContent = performance.now() - echoAt > 8000 ? 'This toy doesn’t answer. Set the timing by feel.' : 'Listening to your toy …'; return; }
    const bad = hi - lo > 40;
    box.classList.toggle('bad', bad);
    $('#ec-ms').textContent = `${Math.round(s[s.length >> 1])} ms · ${bad ? 'uneven' : 'even'}`;
    $('#ec-bars').innerHTML = v.map(x => `<i style="height:${clamp(x / 160 * 100, 6, 100).toFixed(0)}%"></i>`).join('');
    $('#ec-say').innerHTML = bad ? 'Switch Windows Bluetooth <b>off and on</b>, or bring the toy closer.' : 'When Bluetooth gets slower or faster, the timing follows by itself.';
}
/** 1.3.2 – the speed test: the toy plays hits at 1 … 5 a second (half on, half off, through the same send limits as a
 *  script); you pick the fastest you still feel as separate hits – faster parts then play in half time (engine.rs
 *  half_time). User: "I think it's an issue with the toy and not the script." */
// ---- 1.19.0 – the battery (user: "good indicators when the battery hits 50,25,10,5,NEARLY EMPTYY AAAHH"): a small one in the title
// bar, and once per step a note. After charging the steps count again
const BAT = [[2, 'bad', 'Nearly empty!! AAAHH', 'Charge it right now, it can stop any second.'], [5, 'bad', '5 % left', 'It won’t last much longer. Time to finish, or to charge.'], [10, 'bad', '10 % left', 'Enough for one more short one.'], [25, 'low', '25 % left', 'A good moment to plan the charging.'], [50, 'half', 'Half full', 'Still plenty of fun left.']];
let batAt = { name: '', step: 101 };
/** 1.90.0: the toy didn't answer its last battery question – how old the number is ("4 min ago"), '' = it's fresh */
function batOld(t) {
    if (!t?.battery_old || t.battery == null) return '';
    const m = Math.max(1, Math.round((Date.now() / 1000 - t.battery_at) / 60));
    return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
function batDraw(el, v, old = '') { el.classList.toggle('hidden', v == null); if (v == null) return; el.className = 'bat ' + (old ? 'old' : BAT.find(b => v <= b[0])?.[1] || 'ok'); el.style.setProperty('--l', clamp(v, 4, 100) / 100); }
// (1.121.0, feedback 005 point 04, the user: "Remove the battery notifications."): no more notes; the battery in the top bar stays
function batSay(t) {
    return;
    const v = t.battery; if (v == null || t.battery_old) return;
    const s = BAT.find(b => v <= b[0]);
    if (batAt.name !== t.name) batAt = { name: t.name, step: s && s[0] === 50 ? 50 : 101, t: batAt.t };   // (just connected and half full: nobody needs to hear that)
    if (!s) { if (v > 55) batAt.step = 101; return; }
    if (s[0] >= batAt.step) { if (v > batAt.step + 8) batAt.step = s[0]; return; }
    batAt.step = s[0];
    batDraw($('#bat-big'), v); $('#bat-t').textContent = `${shortName(t.name)}: ${s[2].charAt(0).toLowerCase() + s[2].slice(1)}`; $('#bat-s').textContent = s[3];
    const el = $('#bat-say'); el.classList.remove('hidden'); clearTimeout(batAt.t);
    batAt.t = setTimeout(() => el.classList.add('hidden'), s[0] <= 5 ? 20000 : 8000);
}

let ratePlaying = 0, rateT0 = 0, rateAnim = 0, rateLast = -1, rtGateOk = false;
const RT_VIB = [1, 2, 3, 4, 5, 6], RT_STR = [1, 1.5, 2, 2.5, 3, 4];
/** a stroker's fastest full strokes a second under its speed limit, over its range (engine FULL_STROKE_SPEED = 650) */
function strokeCapRate() { const t = tset(); return Math.min((t.speed_limit ?? .8) * 650, 300) / (2 * Math.max(5, ((t.stroke_max ?? 95) - (t.stroke_min ?? 5)) * .9)); }   // (1.66.22: the stroker guard's 300 %/s and its ends)
/** play a speed (0 = stop): the toy, and the square and strip (vibrator) or the rail (stroker) */
function rateStart(v) {
    const stroke = toyKind() === 'stroke';
    if (v && stroke && !rtGateOk) return;   // (1.3.12) never past the gate
    ratePlaying = v; rateT0 = performance.now(); rateLast = -1;
    (v ? invoke('rate_test_start', { perS: v }) : invoke('calib_stop')).catch(e => toast(String(e)));   // (F53)
    if (stroke) {
        cancelAnimationFrame(rateAnim);
        const knob = $('#rt-knob');
        if (v) { const step = () => {
                if (!ratePlaying) return;
                const ph = ((performance.now() - rateT0) / 1000 * ratePlaying) % 1, up = ph < .5 ? ph * 2 : 2 - ph * 2;   // 0 bottom … 1 top
                knob.style.top = `calc(${(1 - up).toFixed(4)} * (100% - 34px) + 6px)`;
                rateAnim = requestAnimationFrame(step);
            }; rateAnim = requestAnimationFrame(step); }
        renderRate(); return;
    }
    $('#rt-strip').innerHTML = v ? Array.from({ length: v }, (_, i) => `<s style="left:${(i + .5) / v * 100}%"></s>`).join('') + '<i class="head"></i>' : '';
    cancelAnimationFrame(rateAnim);
    if (v) { const beat = $('#rt-beat'), head = $('#rt-strip .head'), hits = [...$$('#rt-strip s')];
        const step = () => {
            if (!ratePlaying) return;
            const t = (performance.now() - rateT0) / 1000, ph = t % 1, k = Math.floor(t * ratePlaying);
            if (k !== rateLast) { rateLast = k; beat.classList.add('hit'); setTimeout(() => beat.classList.remove('hit'), 25); }
            head.style.left = ph * 100 + '%'; hits.forEach((h, i) => h.classList.toggle('lit', (i + .5) / ratePlaying <= ph));
            rateAnim = requestAnimationFrame(step);
        };
        rateAnim = requestAnimationFrame(step); }
    renderRate();
}
/** the sync & speed test's tabs (1.3.6) – switching stops whatever plays */
function calibTab(t) {
    calibStop(); if (ratePlaying) rateStart(0);
    const speed = t === 'speed', stroke = toyKind() === 'stroke';
    rtGateOk = false;   // (1.3.12) the gate asks again every time
    if (speed) {
        $$('#cb-speed .rt-vib').forEach(e => e.classList.toggle('hidden', stroke));
        $$('#cb-speed .rt-str').forEach(e => e.classList.toggle('hidden', !stroke));
        $('#rt-warn').classList.add('hidden');
        const cap = stroke ? strokeCapRate() : 99;
        $('#rt-play').innerHTML = (stroke ? RT_STR : RT_VIB).map(r => `<button data-v="${r}"${r > cap + 1e-6 ? ' disabled title="Faster than your speed limit allows over your range (Settings → Toys)"' : ''}>${r}</button>`).join('');
        $('#rt-play-n').textContent = stroke ? 'full strokes a second' : 'click one – the toy plays it';
        $('#rt-check').classList.remove('on'); $('#rt-go').disabled = true;
        $('#rt-gate').classList.toggle('hidden', !stroke);
    }
    $$('#cb-tabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === (speed ? 'speed' : 'timing')));
    $('#cb-timing').classList.toggle('hidden', speed); $('#cb-speed').classList.toggle('hidden', !speed);
    if (speed) renderRate();
}
function openRate() { openCalib(); calibTab('speed'); }
/** closing the window: the faster-sending try goes back to what's saved */
function closeRate() { if (ratePlaying) rateStart(0); invoke('toy_fast_test', { on: null }).catch(() => {}); }
/** 1.35.0 (feedback 1.34.1-03), 1.90.0: while a speed plays, how the Bluetooth link is. Only what was measured: how long the toy took to
 *  answer its last question (the battery one, once a minute). Whether the hits stay apart only the user can feel. A vibrator only */
let rtBt = { iv: 0, v: 0 };
function rtBtWatch() {
    clearInterval(rtBt.iv); const el = $('#rt-bt'); el.classList.add('hidden');
    if (!ratePlaying || toyKind() === 'stroke') return;
    const look = async () => {
        if (!ratePlaying || rtBt.v !== ratePlaying || !$('#rt-bt').isConnected) { clearInterval(rtBt.iv); return; }
        let ms, open; try { [ms, open] = await invoke('toy_answer'); } catch { return; }
        el.classList.toggle('hidden', ms == null && !open);
        el.innerHTML = open ? '<b style="color:var(--s-amber)">Bluetooth: the toy didn’t answer just now.</b> Hits can get lost. Bring it closer to the PC, or charge it.'
            : ms == null ? '' : `Bluetooth: the toy last answered in <b>${Math.round(ms)} ms</b>. Do you still feel single hits? If they melt together, take a slower speed as your top.`;
    };
    rtBt = { iv: setInterval(look, 1000), v: ratePlaying }; look();
}
function renderRate() {
    if (rtBt.v !== ratePlaying) rtBtWatch();
    const m = tset().max_rate || 0;
    $$('#rt-play button').forEach(b => { const v = +b.dataset.v; b.classList.toggle('on', v === ratePlaying); b.classList.toggle('top', v === m); });
    $('#rt-big').firstChild.textContent = ratePlaying || '–';
    const stroke = toyKind() === 'stroke';
    $('#rt-big-s').textContent = ratePlaying ? `${stroke ? 'stroke' : 'hit'}${ratePlaying === 1 ? '' : 's'} a second · playing` : 'click a speed';
    $('#rt-warn').classList.toggle('hidden', !(stroke && ratePlaying));
    $('#rt-save').disabled = !ratePlaying;
    $('#rt-save').textContent = ratePlaying ? `Save ${ratePlaying} as my top speed` : 'Save as my top speed';
    $('#rt-top').textContent = m ? `${m} a second` : 'not set';
    $('#rt-clear').classList.toggle('hidden', !m);
    $$('#rt-send button').forEach(b => b.classList.toggle('on', (b.dataset.v === '1') === !!tset().fast_send));
    $('#rt-stop').disabled = !ratePlaying;
}
function openCalib() {
    if (toy?.state !== 'connected') { toast('Connect a toy first.'); return; }
    if (!video().paused) video().pause();   // (1.208.0, the user: "the audio bugs out and it sounds doubled": the test ticks, so the song waits)
    const stroke = toyKind() === 'stroke';
    $('#cb-title').textContent = `Sync & speed test · ${shortName(toyName())}`;   // (1.3.12: strokers get the speed tab too)
    $('#cb-rail').classList.toggle('hidden', !stroke);
    $('#cb-how').innerHTML = stroke
        ? `The marker reaches the <b>top or bottom</b> exactly on every beat (with a click). ${esc(shortName(toyName()))} should arrive at the same moment.<br>Toy late → move the timing to the left (more −). Toy early → to the right.<br><b>Fine with the toy on</b> – it stays inside your range and never goes past your speed limit.`
        : `${esc(shortName(toyName()))} should buzz exactly when the square lights up and clicks.<br>Too late → more −. Too early → more +.`;
    if (stroke && !calibBpm) calibBpm = 90; else if (!stroke) calibBpm = 0;
    $('#cb-bpm [data-v="0"]').classList.toggle('hidden', stroke); $('#cb-echo').classList.add('hidden');
    renderCalib();
    calibTab('timing');   // (1.3.6) always opens on Timing
    $('#calib').classList.add('on');
}
function renderCalib() {
    const v = tset().latency_ms ?? 0;
    $('#cb-val').textContent = fmtMs(v);
    setRange($('#cb-rng'), v);
    $$('#cb-bpm button').forEach(b => b.classList.toggle('on', +b.dataset.v === calibBpm));
    const clip = clipOn(); $('#cb-clip').classList.toggle('hidden', !clip); $('#cb-beat').classList.toggle('hidden', clip || toyKind() === 'stroke');
    clipDraw();
    if (calibOn !== !!echoIv) { clearInterval(echoIv); echoIv = calibOn ? setInterval(echoLook, 500) : 0; if (calibOn) echoAt = performance.now(); }
    $('#cb-start').classList.toggle('is-stop', !!calibOn); $('#cb-start').innerHTML = calibOn ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start`;
}
function setLatency(v) {
    tset().latency_ms = clamp(Math.round(v / 5) * 5, -400, 200);
    save(); renderCalib(); renderToy();
}
function calibStop() { if (calibOn) { calibOn = false; invoke('calib_stop').catch(() => {}); } renderCalib(); }
function bindCalib() {
    $('#cb-close').onclick = () => { calibStop(); closeRate(); $('#calib').classList.remove('on'); };
    $('#calib').addEventListener('mousedown', e => { if (e.target.id === 'calib') $('#cb-close').click(); });
    $$('#cb-steps button, .cb-steps button').forEach(b => b.onclick = () => setLatency((tset().latency_ms ?? 0) + +b.dataset.d));
    $('#cb-rng').addEventListener('input', e => setLatency(+e.target.value));
    $$('#cb-bpm button').forEach(b => b.onclick = () => { calibBpm = +b.dataset.v; clipT0 = 0; if (calibOn) invoke('calib_start', { bpm: calibBpm }).catch(e => toast(String(e))); renderCalib(); });
    $('#cb-sound').onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); };
    $('#cb-start').onclick = () => {
        if (calibOn) { calibStop(); return; }
        audioCtx = audioCtx || new AudioContext();
        clipT0 = 0; calibOn = true; invoke('calib_start', { bpm: calibBpm }).catch(e => { calibOn = false; renderCalib(); toast(String(e)); }); renderCalib();
    };
    listen('calib-beat', k => {
        if (!calibOn) return;
        if (toyKind() === 'stroke') {
            // beat k: the toy is at the top (even) or bottom (odd); the marker moves on and arrives at the next beat
            const rail = $('#cb-rail'), knob = $('#cb-knob'), period = 60000 / calibBpm;
            const atTop = k % 2 === 0;
            rail.classList.remove('hit-top', 'hit-bottom'); void rail.offsetWidth;
            rail.classList.add(atTop ? 'hit-top' : 'hit-bottom');
            setTimeout(() => rail.classList.remove('hit-top', 'hit-bottom'), 120);
            knob.style.transitionDuration = '0ms'; knob.style.top = atTop ? '6px' : 'calc(100% - 28px)';
            void knob.offsetWidth;
            knob.style.transitionDuration = period + 'ms'; knob.style.top = atTop ? 'calc(100% - 28px)' : '6px';
        } else if (clipOn()) {
            clipT0 = performance.now() - CLIP_HITS[k % 5][0]; clipDraw();
        } else {
            const b = $('#cb-beat'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90);
        }
        if ($('#cb-sound').classList.contains('s-on') && audioCtx) {
            const o = audioCtx.createOscillator(), g = audioCtx.createGain();
            o.frequency.value = 1400; g.gain.setValueAtTime(.35, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .05);
            o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .06);
        }
    });
    listen('stopped', () => { calibOn = false; renderCalib(); if (ratePlaying) { ratePlaying = 0; renderRate(); } });
    listen('toy-lost', () => { calibOn = false; renderCalib(); if (ratePlaying) { ratePlaying = 0; renderRate(); } $('#calib').classList.remove('on'); });
}

// ------------------------------------------------------------------ the first-time setup for a toy (0.21.0)
// The limits it never goes past (whatever plays), a try with the real toy for each, then the toy timing.
let tsu = null;
function openToySetup(name) {
    const t = S.toys[name]; if (!t) return;
    tsu = { name, kind: t.kind === 'stroke' ? 'stroke' : 'vibrate', i: 0 };
    tsu.steps = tsu.kind === 'stroke' ? ['intro', 'range', 'speed', 'timing', 'done'] : ['intro', 'vmax', 'timing', 'done'];
    if (vibeRunning) invoke('vibe_stop').catch(() => {});
    if (typeof audioOn !== 'undefined' && audioOn) invoke('audio_stop').catch(() => {});   // (F51: sound mode pauses for the set-up too)
    const v = $('#video'); if (v && !v.paused) v.pause();
    if ($('#modal').classList.contains('on')) closeSettings();
    $('#toysetup').classList.add('on');
    renderToySetup();
}
async function tsFlush() { clearTimeout(saveT); await invoke('save_settings', { settings: S }).catch(() => {}); }
function tsFinish(note) {
    const t = S.toys[tsu?.name]; if (t) { t.setup_done = true; save(); }
    $('#toysetup').classList.remove('on'); tsu = null;
    // (1.28.0, Road No44) the first toy set up: try it once (people who had a toy before never see it)
    try { if (!localStorage.getItem('st-first-try')) localStorage.setItem('st-first-try', 'due'); } catch (_) {}
    renderToy(); renderFine(); ftRender();
    if (note) toast(note, 5000);
}

// ---------------------------------------------------------------- 1.28.0 (Road No44, you picked A): Try it now – one card
// Right after the first toy setup: a 20-second test clip (made-up shapes, nothing explicit) plays with its script, the toy
// follows it gently (its limits apply, it's steamyvibe's Wave), then Stop or Esc once. Then it goes away for good.
const ft = { on: false, t0: 0, raf: 0, stopped: false, end: 0 };
const ftDue = () => { try { return localStorage.getItem('st-first-try') === 'due'; } catch (_) { return false; } };
function ftRender() {
    const box = $('#first-try'); if (!box || !S) return;
    const show = !$('#v-vibe')?.classList.contains('glow') && ftDue() && (toy?.state === 'connected' || ft.on || ft.stopped);   // (1.50.1, the user: "this needs to be gone")
    box.classList.toggle('hidden', !show); $('#v-vibe')?.classList.toggle('ft', show);
    if (!show) return;
    const nm = shortName(toyName()) || 'Your toy';
    $('#ft-title').textContent = ft.stopped ? "That's it" : `${nm} is ready – try it once`;
    $('#ft-text').innerHTML = ft.stopped ? 'Stop always works at once: the button, Esc, or the stop keys in Settings. Now open your videos in the library.'
        : ft.on && performance.now() > ft.end ? '<b>Now press Stop or Esc</b>, so you know it always works.'
        : 'A 20-second test clip plays with its script. Your toy follows it, gently (your limits apply). Then press <b>Stop</b> or <b>Esc</b> once, so you know it always works.';
    $('#ft-play').classList.toggle('hidden', ft.on || ft.stopped);
    $('#ft-stop').classList.toggle('hidden', !ft.on);
    $('#ft-lib').classList.toggle('hidden', !ft.stopped);
    $('#ft-skip').textContent = ft.stopped ? 'Close' : 'Skip';
    if (!ft.on) requestAnimationFrame(() => ftPaint(0));
}
/** the test clip's script: steamyvibe's Wave for this kind of toy, 0 … 100 at a time t (ms) */
function ftValue(t) {
    const stroke = toyKind() === 'stroke', pat = (S.patterns || []).find(q => q.name === 'Wave' && (q.kind === 'stroke') === stroke);
    if (!pat) return 50 + 50 * Math.sin(t / 2000 * Math.PI * 2);
    if (!stroke) { const n = pat.steps.length, k = Math.floor(t / pat.step_ms) % n, f = (t % pat.step_ms) / pat.step_ms; return pat.steps[k] + (pat.steps[(k + 1) % n] - pat.steps[k]) * f; }
    const pts = pat.points, len = pts[pts.length - 1][0], x = t % len; let i = 0; while (i < pts.length - 2 && pts[i + 1][0] <= x) i++;
    const [a, b] = [pts[i], pts[i + 1]]; return a[1] + (b[1] - a[1]) * Math.min(1, (x - a[0]) / Math.max(1, b[0] - a[0]));
}
/** 1.31.0: the clip's picture is its script, like steamygen's strip (the glowing shapes went: the design guide has no glow) –
    20 s filled, the part played magenta, the rest grey, a white playhead */
function ftPaint(t) {
    const cv = $('#ft-clip'); if (!cv?.offsetParent) return;
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#08070b'; g.fillRect(0, 0, W, H);
    const stroke = toyKind() === 'stroke', top = 18, bot = H - 6, X = ms => ms / 20000 * W, Y = v => bot - v / 100 * (bot - top), px = X(Math.min(20000, t));
    g.strokeStyle = '#3a3642'; g.setLineDash([1, 3]); g.beginPath(); g.moveTo(0, top); g.lineTo(W, top); g.stroke(); g.setLineDash([]);
    const line = (from, to) => { g.beginPath(); for (let x = from; x <= to; x += 1) { const y = Y(ftValue(x / W * 20000)); x === from ? g.moveTo(x, y) : g.lineTo(x, y); } };
    const part = (from, to, fill, edge) => { if (to <= from) return; if (!stroke) { line(from, to); g.lineTo(to, bot); g.lineTo(from, bot); g.closePath(); g.fillStyle = fill; g.fill(); }
        line(from, to); g.strokeStyle = edge; g.lineWidth = 1.5; g.stroke(); };
    part(0, px, stroke ? 'transparent' : 'rgba(255,61,242,.22)', stroke ? '#fff' : '#ff3df2');
    part(px, W, 'rgba(255,255,255,.05)', '#6d6878');
    if (t > 0) { g.fillStyle = '#fff'; g.fillRect(Math.round(px), 0, 1, H); }
    const left = Math.max(0, Math.ceil((ft.end - performance.now()) / 1000));
    g.fillStyle = '#8f8b99'; g.font = '700 10px system-ui, Segoe UI, sans-serif'; g.fillText(!ft.on ? 'TEST CLIP · 20 S' : left ? `TEST CLIP · ${left} S` : 'PRESS STOP', 8, 12);
}
function ftDraw() {
    ft.raf = 0;
    const cv = $('#ft-clip'); if (!cv || !ft.on) return;
    const t = performance.now() - ft.t0;
    ftPaint(t);
    if (performance.now() > ft.end && !ft.asked) { ft.asked = true; ftRender(); }
    if (performance.now() > ft.end + 15000) { ftStop(false); return; }   // (nobody pressed Stop: it ends by itself after 35 s)
    ft.raf = requestAnimationFrame(ftDraw);
}
async function ftPlay() {
    if (toy?.state !== 'connected') { toast('Connect your toy first'); return; }
    try { await invoke('vibe_start', { pattern: 'Wave' }); } catch (e) { fail(e); return; }
    Object.assign(ft, { on: true, t0: performance.now(), end: performance.now() + 20000, asked: false, stopped: false });
    // (bug hunt F50) its own end doesn't hang on the picture timer, which stands still while the window is minimised
    clearTimeout(ft.endT); ft.endT = setTimeout(() => { if (ft.on) ftStop(false); }, 35000);
    ftRender(); if (!ft.raf) ft.raf = requestAnimationFrame(ftDraw);
}
/** `byYou`: the toy was stopped with Stop, Esc or the stop keys – the card says that's it */
function ftStop(byYou = true) {
    if (!ft.on) return;
    ft.on = false; cancelAnimationFrame(ft.raf); ft.raf = 0; clearTimeout(ft.endT);
    invoke('vibe_stop').catch(() => {});
    if (byYou) { ft.stopped = true; ftRender(); }
    else toast('The test clip ended. Stop is the big button at the top, or Esc.', 6000), ftRender();
}
function ftClose() {
    if (ft.on) { ft.on = false; cancelAnimationFrame(ft.raf); ft.raf = 0; invoke('vibe_stop').catch(() => {}); }
    try { localStorage.setItem('st-first-try', 'done'); } catch (_) {}
    ft.stopped = false; ftRender();
}
function bindFirstTry() {
    if (!$('#first-try')) return;
    $('#ft-play').onclick = ftPlay;
    $('#ft-stop').onclick = () => { invoke('stop_all').catch(() => {}); ftStop(true); };
    $('#ft-skip').onclick = ftClose;
    $('#ft-lib').onclick = () => { ftClose(); show('lib'); };
    // Esc (and anything else that stops the toy: the big Stop, the stop keys, the tray) counts
    document.addEventListener('keydown', e => { if (ft.on && e.key === 'Escape') { e.preventDefault(); invoke('stop_all').catch(() => {}); ftStop(true); } }, true);
    listen('vibe', v => { if (ft.on && !v && performance.now() - ft.t0 > 400) ftStop(true); });
}
function renderToySetup() {
    if (!tsu) return;
    const t = S.toys[tsu.name], step = tsu.steps[tsu.i], nm = shortName(tsu.name), connected = toyName() === tsu.name && toy?.state === 'connected';   // (bug hunt F51: a toy that was lost still has its name here)
    $('#ts-steps').innerHTML = tsu.steps.map((s, k) => `<i class="${k < tsu.i ? 'done' : k === tsu.i ? 'on' : ''}"></i>`).join('');
    const pc = v => Math.round(v * 100);
    const fld = (id, label, val, min, max, unit = '') => `<div class="field"><div class="top">${label}<b id="${id}-v">${val}${unit}</b></div><input type="range" class="rng acc" id="${id}" min="${min}" max="${max}" value="${val}"></div>`;
    const offline = connected ? '' : `<div class="hint warn-t">${esc(nm)} isn't connected right now – the tries need it. The limits can be set anyway.</div>`;
    let h = '';
    if (step === 'intro') h = `<span class="s-title-sm">Set up ${esc(nm)}</span>
        <span>First a few <b>limits</b> – ${esc(nm)} never goes past them, whatever plays: patterns, videos, steamyscripts, edit. You can try each one with the real toy. Then the <b>toy timing</b>.</span>
        <span>Takes about a minute. Everything can be changed later in <b>Settings → Toys</b>.</span>`;
    if (step === 'vmax') h = `<span class="s-title-sm">How strong at most?</span>
        <span>The strongest ${esc(nm)} ever vibrates. Everything else scales below it. Start lower if you're not sure.</span>
        ${fld('ts-vmax', 'Max vibration', pc(t.max_vibe), 5, 100, ' %')}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-try-v" ${connected ? '' : 'disabled'}>Feel it (1.5 s)</button></div>`;
    if (step === 'range') h = `<span class="s-title-sm">How far can it move?</span>
        <span>The lowest and the highest point ${esc(nm)} may go to. Move each end until it's comfortable – every stroke stays inside.</span>
        ${fld('ts-lo', 'Lowest point', Math.round(t.stroke_min), 0, 100)}${fld('ts-hi', 'Highest point', Math.round(t.stroke_max), 0, 100)}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-go-lo" ${connected ? '' : 'disabled'}>Go to the lowest</button><button class="s-btn" id="ts-go-hi" ${connected ? '' : 'disabled'}>Go to the highest</button><button class="s-btn" id="ts-try-r" ${connected ? '' : 'disabled'}>Try the range (slow)</button></div>`;
    if (step === 'speed') h = `<span class="s-title-sm">How fast at most?</span>
        <span>No move is ever faster – also when a script asks for more (it's checked right before every move). 80 % is a good start; lower it if it's too much.</span>
        ${fld('ts-spd', 'Speed limit', pc(t.speed_limit), 5, 100, ' %')}${offline}
        <div class="ts-try"><button class="s-btn" id="ts-try-s" ${connected ? '' : 'disabled'}>Try it (3 strokes)</button></div>`;
    if (step === 'timing') h = `<span class="s-title-sm">Toy timing</span>
        <span>Bluetooth and the toy's motor make it a little late. The <b>sync test</b> finds the exact value in about 30 seconds: you tap along to a beat while the toy plays it. You can also do it later – Settings → Toys or the Timing card in gen.</span>
        <div class="ts-try"><button class="s-btn s-btn-primary" id="ts-sync" ${connected ? '' : 'disabled'}>Do the sync test now</button></div>`;
    if (step === 'done') h = `<span class="s-title-sm">${esc(nm)} is set up</span>
        <div class="ts-sum">${tsu.kind === 'stroke'
            ? `<span>Range</span><span>${Math.round(t.stroke_min)} – ${Math.round(t.stroke_max)}</span><span>Speed limit</span><span>${pc(t.speed_limit)} %</span>`
            : `<span>Max vibration</span><span>${pc(t.max_vibe)} %</span>`}<span>Toy timing</span><span>${fmtMs(t.latency_ms ?? 0)}</span></div>
        <span>Change any of it in <b>Settings → Toys</b> – <i>Set up again</i> there runs this once more. Parts of a bar that these limits lock are marked in amber.</span>`;
    $('#ts-body').innerHTML = h;
    $$('#ts-body input[type=range]').forEach(el => setRange(el, el.value));
    const last = tsu.i === tsu.steps.length - 1;
    $('#ts-next').textContent = step === 'intro' ? 'Start' : last ? 'Finish' : step === 'timing' ? 'Later – next' : 'Next';
    $('#ts-back').classList.toggle('hidden', tsu.i === 0 || last);
    $('#ts-skip').classList.toggle('hidden', step !== 'intro');
    // the bars
    const bind = (id, apply, label = v => v) => { const el = $('#' + id); if (!el) return; el.addEventListener('input', () => { apply(+el.value); setRange(el, el.value); $('#' + id + '-v').textContent = label(+el.value); save(); }); };
    bind('ts-vmax', v => t.max_vibe = v / 100, v => v + ' %');
    bind('ts-spd', v => t.speed_limit = v / 100, v => v + ' %');
    bind('ts-lo', v => { t.stroke_min = clamp(Math.min(v, t.stroke_max - 5), 0, 100); $('#ts-lo').value = t.stroke_min; }, () => Math.round(t.stroke_min));
    bind('ts-hi', v => { t.stroke_max = clamp(Math.max(v, t.stroke_min + 5), 0, 100); $('#ts-hi').value = t.stroke_max; }, () => Math.round(t.stroke_max));
    // the tries
    const tryIt = async (cmd, args) => { await tsFlush(); invoke(cmd, args).catch(e => toast(String(e))); };
    $('#ts-try-v') && ($('#ts-try-v').onclick = () => tryIt('toy_try_vibe', { level: t.max_vibe }));
    $('#ts-go-lo') && ($('#ts-go-lo').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_min, strokes: 0 }));
    $('#ts-go-hi') && ($('#ts-go-hi').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_max, hi: t.stroke_max, strokes: 0 }));
    $('#ts-try-r') && ($('#ts-try-r').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 2 }));
    $('#ts-try-s') && ($('#ts-try-s').onclick = () => tryIt('toy_try_stroke', { lo: t.stroke_min, hi: t.stroke_max, strokes: 3 }));
    $('#ts-sync') && ($('#ts-sync').onclick = async () => { await tsFlush(); tsFinish(); openCalib(); });
}
function bindToySetup() {
    $('#ts-next').onclick = () => { if (!tsu) return; if (tsu.i >= tsu.steps.length - 1) { tsFinish(`${shortName(tsu.name)} is set up – change it any time in Settings → Toys`); return; } tsu.i++; renderToySetup(); };
    $('#ts-back').onclick = () => { if (!tsu || !tsu.i) return; tsu.i--; renderToySetup(); };
    $('#ts-skip').onclick = () => tsFinish('Kept the defaults – set it up any time in Settings → Toys');
}
// ------------------------------------------------------------------ 1.4.2 – the air pump (Lovense Max / Max 2)
// (user: "Does the Lovense max 2 work well with our setup?" → "Yes, plan it" → "I have ordered it now"). The toy's card in
// Settings → Toys: a switch (off), the top level 1–3, what it follows, Try it. Every second while a video plays the page
// asks for the level the music wants – the rules (top level, a change at most every 2.5 s, 30 s squeezed then 10 s let
// go, let go when the page goes quiet, every stop lets go) are in Rust, right before Bluetooth (toy.rs AirGate).
let airLast = -1, airNow = 0, airTryUntil = 0;
function airBox(n, t) {
    const seg = (k, opts, cur) => `<div class="seg" data-air-seg="${esc(n)}" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<div class="air-box${t.air_on ? ' on' : ''}">
        <div class="air-h"><b>Air pump</b></div>
        <label class="s-switch${t.air_on ? ' s-on' : ''}" data-air-on="${esc(n)}"><i></i>Let steamytoy use the air pump</label>
        ${t.air_on ? `<div class="air-row"><span>At most</span>${seg('air_top', [[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 3']], t.air_top || 1)}</div>
        <div class="air-row"><span>It follows</span>${seg('air_mode', [['', 'Big moments'], ['intensity', 'The intensity']], t.air_mode || '')}</div>
        <div class="hint">${(t.air_mode || '') === 'intensity' ? 'Squeezes more where the script is busy – works with every script.' : 'Build-ups tighten it, drops squeeze it, calm parts let go (steamyscripts – a funscript follows its intensity).'}
          A video with a suction script (<i>Clip.suck.funscript</i>) is followed instead.
          It changes at most every few seconds, lets go after 30 s squeezed, and <b>Stop</b> (Pause · Esc Esc) lets go at once.</div>
        <div class="air-row"><button class="s-btn" data-air-try="${esc(n)}">Try it – 3 s at level 1</button><span class="air-now" id="air-now"></span></div>` : ''}
    </div>`;
}
function bindAirBoxes() {
    $$('[data-air-on]').forEach(l => l.onclick = e => {
        e.preventDefault(); const t = S.toys[l.dataset.airOn]; if (!t) return;
        t.air_on = !t.air_on; if (!t.air_top) t.air_top = 1; save(); renderSettings();
        if (t.air_on) toast('Air pump on – the sleeve tightens around you. Start at level 1; Stop lets go at once.', 7000);
        else invoke('toy_air', { level: 0 }).catch(() => {});
    });
    $$('[data-air-seg] button').forEach(b => b.onclick = () => {
        const g = b.parentElement, t = S.toys[g.dataset.airSeg]; if (!t) return;
        t[g.dataset.k] = g.dataset.k === 'air_top' ? +b.dataset.v : b.dataset.v; save(); renderSettings();
    });
    $$('[data-air-try]').forEach(b => b.onclick = async () => {
        if (toyName() !== b.dataset.airTry) { toast('Connect it first – the try needs the toy'); return; }
        await invoke('save_settings', { settings: S }).catch(() => {});
        airTryUntil = Date.now() + 3000; airTick();
    });
}
/** the level the music wants now: song parts (Big moments) or the script's intensity around now */
function airWant(t, ms) {
    // (1.4.4) the video has a suction script (Clip.suck.funscript – A1): the air pump follows it, whatever is picked below
    const sk = cur?.suck;
    if (sk?.length) {
        let i = sk.findIndex(q => q[0] > ms); if (i < 0) i = sk.length; const a = sk[Math.max(0, i - 1)], b = sk[Math.min(sk.length - 1, i)];
        const pos = !a ? 0 : b === a ? a[1] : a[1] + (b[1] - a[1]) * clamp((ms - a[0]) / Math.max(1, b[0] - a[0]), 0, 1);
        return Math.min(t.air_top || 1, Math.round(pos / 100 * 3));
    }
    const top = t.air_top || 1, all = scriptParts(cur), KNOWN = ['drop', 'build-up', 'pump', 'groove', 'break', 'calm'];
    const secs = all.some(s => KNOWN.includes(s[0])) ? all : null;   // a funscript's chapters count when they're named like song parts
    if ((t.air_mode || '') !== 'intensity' && secs?.length) {
        const s = ms / 1000, sec = secs.find(x => s >= x[1] && s < x[2]);
        if (!sec) return 0;
        const p = (s - sec[1]) / Math.max(.1, sec[2] - sec[1]);
        return Math.min(top, sec[0] === 'drop' ? 3 : sec[0] === 'build-up' ? (p > .6 ? 2 : 1) : sec[0] === 'pump' ? 1 : 0);
    }
    const pts = cur?.script?.points; if (!pts?.length) return 0;
    const a = ms - 4000, b = ms + 4000, win = pts.filter(q => q[0] >= a && q[0] <= b);
    if (win.length < 2) return 0;
    let lvl;
    if (cur?.auto?.toy === 'vibrate') {   // a vibration steamyscript: its points are levels
        const m = win.reduce((x, q) => x + q[1], 0) / win.length;
        lvl = m < 30 ? 0 : m < 50 ? 1 : m < 70 ? 2 : 3;
    } else {                              // a stroke script: how fast it moves (pos units a second)
        let d = 0; for (let i = 1; i < win.length; i++) d += Math.abs(win[i][1] - win[i - 1][1]);
        const sp = d / Math.max(.5, (win[win.length - 1][0] - win[0][0]) / 1000);
        lvl = sp < 60 ? 0 : sp < 150 ? 1 : sp < 260 ? 2 : 3;
    }
    return Math.min(top, lvl);
}
function airTick() {
    const n = toyName(), t = n && S.toys[n];
    if (!t?.has_air || !t.air_on || toy?.state !== 'connected') { if (airLast > 0 && T) invoke('toy_air', { level: 0 }).catch(() => {}); airLast = 0; return; }
    // (1.127.0, TODO 140 idea 6) a steamyscript that plays carries its own air line (motors.suck / motors.pump): the pump follows it
    const ssAir = cur?.script?.steamy?.motors && (cur.script.steamy.motors.suck || cur.script.steamy.motors.pump);
    if (cur && ssAir && cur.suckFrom !== cur.script.path) { cur.suckFrom = cur.script.path; cur.suckKey = cur.info?.key; cur.suck = ssAir.map(q => [+q[0], +q[1]]); }
    else if (cur && !ssAir && cur.suckFrom) { cur.suckFrom = null; cur.suckKey = null; }
    if (cur && cur.suckKey !== cur.info?.key) { const c = cur; c.suckKey = c.info?.key; c.suck = null; if (c.info?.video_path) invoke('funscript_axis', { videoPath: c.info.video_path, axis: 'suck' }).then(p => { c.suck = p || null; }).catch(() => {}); }
    const v = video(), testing = calibOn || $('#toysetup')?.classList.contains('on');
    const playing = cur && v && !v.paused && !v.ended && !testing && ['fun', 'edit', 'k4', 'fix'].some(x => $('#v-' + x)?.classList.contains('on'));
    const level = Date.now() < airTryUntil ? 1 : playing ? airWant(t, v.currentTime * 1000 + 1500)   /* the pump needs a moment to fill: it looks 1.5 s ahead, so a squeeze lands on the drop */ : 0;
    airLast = level;
    invoke('toy_air', { level }).then(now => { airNow = now; const el = $('#air-now'); if (el) el.textContent = now ? `now: level ${now}` : 'now: off'; }).catch(() => {});
}
setInterval(airTick, 1000);

// ------------------------------------------------------------------ 1.179.0 (TODO 232) – a vibrator with a second motor that thrusts
// (a tester's BuCUE and Firedragon). Its rows in Settings › Toys: the switch (off), its own limit, Try it. When and how fast is decided in
// Rust, in the round that plays the script (engine.rs `thrust_want`, toy.rs `ThrustGate`): no script playing = off
// 1.182.0 (TODO 238, two real toys: "it also only seems to thrust above a certain speed"): *Starts at* = the lowest speed at which it really
// thrusts (`thrust_from`, 0 = not set). *Find it*: short pushes, each a little stronger, the toy in the hand, until *It thrusts now*
let thF = null;   // { n, step: ask | run | none, level }
function thrustRow(n, t, sl, pct) {
    const f = thF?.n === n ? thF : null, from = t.thrust_from || 0, B = (a, w, c = '') => `<button class="s-btn ${c}" data-thf="${a}" data-n="${esc(n)}">${w}</button>`;
    if (f?.step === 'ask') return sxRow('Starts at', '<b>Take the toy in your hand.</b> It gives short pushes, each a little stronger. Press the button as soon as it really thrusts, not when it only hums.', B('no', 'Cancel') + B('go', 'Start', 's-btn-primary'), 'data-thr="ask"');
    if (f?.step === 'run') return sxRow('Starts at', `It pushes with <b class="thf-v">${pct(f.level)} %</b>. Does it really thrust?`, B('no', 'Stop') + B('hit', 'It thrusts now', 's-btn-primary'), 'data-thr="run"');
    if (f?.step === 'none') return sxRow('Starts at', 'Nothing up to 70 %. Is it charged, and is nothing blocking it? Then try again.', B('no', 'Close') + B('ask', 'Try again', 's-btn-primary'), 'data-thr="none"');
    return from ? sxRow('Starts at', 'The lowest speed at which it really thrusts. Quiet parts rest.', B('ask', 'Find it again') + sl('thrust_from', 5, 100, 5, pct(from), pct(from) + ' %', 'Starts at'), 'data-find="thrust start lowest"')
        : sxRow('Starts at', 'Not set yet. Many toys only thrust above a certain speed and just hum below it.', B('ask', 'Find it', 's-btn-primary'), 'data-find="thrust start lowest"');
}
function thrustFind(a, n) {
    const draw = f => { thF = f; renderSettings(); }, t = S.toys[n];
    if (a === 'ask') { if (toyName() !== n) { toast(`Switch ${shortName(n)} on first.`, 4000); return; } thP = null; invoke('toy_thrust_quit').catch(() => {}); draw({ n, step: 'ask' }); return; }
    if (a === 'no') { draw(null); invoke('toy_thrust_quit').catch(() => {}); return; }
    if (a === 'go') { invoke('save_settings', { settings: S }).catch(() => {}).then(() => invoke('toy_thrust_find')).then(ok => { if (ok) draw({ n, step: 'run', level: .1 }); else { draw(null); toast('Pause what plays first, then try it.', 4000); } }).catch(() => draw(null)); return; }
    if (a === 'hit') invoke('toy_thrust_felt').then(v => {
        if (!(v > 0) || !t) return draw(null);
        const was = t.thrust_top ?? .3; t.thrust_from = v; if (was < v + .1) t.thrust_top = Math.min(1, Math.round((v + .1) * 100) / 100);
        save(); draw(null); toast(`It starts at ${Math.round(v * 100)} % from now on.${t.thrust_top !== was ? ` Max thrusting went up to ${Math.round(t.thrust_top * 100)} %, or it could only rest.` : ''}`, 7000);
    }).catch(() => draw(null));
}
/** everything that moves the motor from Settings ends (its window closes, the switch goes off) */
function thrustEnd() { if (!thF && !thP) return false; thF = thP = null; invoke('toy_thrust_quit').catch(() => {}); return true; }

// 1.183.0 (TODO 239, a tester: "one full thrust per peak. thatd be awesome"; the user: "it cannot break the whole engine. Only make it an option"):
// off = nothing changes. These toys only know faster and slower, so it's measured once: tap along at the start value and at the limit (`thrust_cal`)
let thP = null;   // { n, step: ask | slow | mid | fast | bad, taps, t0, s1, r1, say }
const THP_N = 7;
function peakRow(n, t) {
    const p = thP?.n === n ? thP : null, B = (a, w, c = '') => `<button class="s-btn ${c}" data-thp="${a}" data-n="${esc(n)}">${w}</button>`, row = (line, ctl) => sxRow('One thrust per peak', line, ctl, 'data-find="thrust peaks measure tap"'), P = 's-btn-primary';
    if (!(t.thrust_from > 0)) return row('Optional: as many thrusts as the script has peaks. Set <b>Starts at</b> first.', '');
    if (p?.step === 'ask') return row('<b>Take the toy in your hand.</b> It thrusts evenly, first slowly, then faster. Press <b>Tap</b> each time it’s all the way out.', B('no', 'Cancel') + B('slow', 'Start', P));
    if (p?.step === 'slow' || p?.step === 'fast') return row(`${p.step === 'slow' ? 'Slowly' : 'Faster'}: tap each time it’s all the way out. <b class="thp-n">${p.taps.length} of ${THP_N}</b>`, B('no', 'Stop') + B('tap', 'Tap', P));
    if (p?.step === 'mid') return row('Got it. Now the same a bit faster.', B('no', 'Cancel') + B('fast', 'Go on', P));
    if (p?.step === 'bad') return row(p.say, B('no', 'Close') + B('ask', 'Try again', P));
    return t.thrust_cal?.[1] > 0 ? row('As many thrusts as the script has peaks, not always right on them. Too many peaks: every second one.', `${B('ask', 'Measure again')}<label class="s-switch${t.thrust_peaks ? ' s-on' : ''}" data-peaks="${esc(n)}"><i></i></label>`)
        : row('Optional: as many thrusts as the script has peaks. Measure your toy once, by tapping along.', B('ask', 'Measure it'));
}
/** thrusts a second from the taps, 0 = too uneven to tell (the middle of the gaps; one missed or doubled tap doesn't matter) */
function peakRate(taps) {
    const g = taps.slice(1).map((x, i) => x - taps[i]).sort((a, b) => a - b), m = (g[(g.length - 1) >> 1] + g[g.length >> 1]) / 2;
    return g.filter(x => Math.abs(x - m) <= m * .3).length >= g.length - 2 && m >= 120 && m <= 5000 ? 1000 / m : 0;
}
function thrustPeaks(a, n) {
    const t = S.toys[n], draw = p => { thP = p; renderSettings(); }, quit = () => invoke('toy_thrust_quit').catch(() => {}), bad = say => { draw({ n, step: 'bad', say }); quit(); };
    if (a === 'no') { draw(null); quit(); return; }
    if (a === 'ask') {
        if (toyName() !== n) { toast(`Switch ${shortName(n)} on first.`, 4000); return; }
        if ((t.thrust_top ?? .3) < t.thrust_from + .095) { toast('Max thrusting has to be at least 10 % above Starts at, or there’s only one speed.', 6000); return; }
        thF = null; draw({ n, step: 'ask' }); quit(); return;
    }
    if (a === 'slow' || a === 'fast') {
        const p = thP; if (!p) return;
        invoke('save_settings', { settings: S }).catch(() => {}).then(() => invoke('toy_thrust_even', { fast: a === 'fast' })).then(v => {
            if (thP !== p) { quit(); return; }
            if (!(v > 0)) { draw(null); toast('Pause what plays first, then try it.', 4000); return; }
            draw({ ...p, step: a, taps: [], t0: performance.now(), [a === 'slow' ? 's1' : 's2']: v });
        }).catch(() => draw(null));
        return;
    }
    if (a === 'tap') {
        const p = thP, now = performance.now();
        if (!p?.taps || now - p.t0 < 1500 || now - (p.taps.at(-1) || 0) < 80) return;   // (the motor gets going first)
        p.taps.push(now); const e = $('#set-toys .thp-n'); if (e) e.textContent = `${p.taps.length} of ${THP_N}`;
        if (p.taps.length < THP_N) return;
        const r = peakRate(p.taps); if (!r) return bad('Your taps were too uneven to tell how fast it is. Try again, one tap for each thrust.');
        if (p.step === 'slow') { draw({ ...p, step: 'mid', r1: r }); quit(); return; }
        if (r < p.r1 * 1.08 || r - p.r1 < .06) return bad('Both speeds felt the same. Set <b>Max thrusting</b> higher, then try again.');
        t.thrust_cal = [p.s1, p.r1, p.s2, r]; t.thrust_peaks = true; save(); draw(null); quit();
        toast(`Measured: ${p.r1.toFixed(1)} to ${r.toFixed(1)} thrusts a second. One thrust per peak is on.`, 6000);
    }
}
listen('thrust-find', p => {
    if (p.stopped && (thP?.step === 'slow' || thP?.step === 'fast')) { thP = null; renderSettings(); }
    if (!thF) return;
    if (p.level) { thF.level = p.level; const e = $('#set-toys .thf-v'); if (e) e.textContent = Math.round(p.level * 100) + ' %'; return; }
    if (thF.step !== 'run') return;
    thF = p.over ? { n: thF.n, step: 'none' } : null; renderSettings();
});
function bindThrust() {
    $$('#set-toys [data-thf]').forEach(b => b.onclick = () => thrustFind(b.dataset.thf, b.dataset.n));
    $$('#set-toys [data-thp]').forEach(b => {
        const go = () => thrustPeaks(b.dataset.thp, b.dataset.n);
        if (b.dataset.thp !== 'tap') { b.onclick = go; return; }
        b.onpointerdown = e => { if (e.button === 0) go(); };   // (the press counts, not the letting go)
        b.onkeydown = e => { if (e.code !== 'Space' && e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) go(); };
        b.focus({ preventScroll: true });
    });
    $$('#set-toys [data-peaks]').forEach(l => l.onclick = e => { e.preventDefault(); const t = S.toys[l.dataset.peaks]; if (!t) return; t.thrust_peaks = !t.thrust_peaks; l.classList.toggle('s-on', t.thrust_peaks); save(); });
    $$('#set-toys [data-thrust]').forEach(l => l.onclick = e => {
        e.preventDefault(); const t = S.toys[l.dataset.thrust]; if (!t) return;
        t.thrust_on = !t.thrust_on; save(); renderSettings(); renderToy();
        if (!t.thrust_on && thrustEnd()) renderSettings();
        if (t.thrust_on) toast(t.thrust_from ? 'Thrusting is on. It moves with your scripts. Stop ends it at once.' : 'Thrusting is on. Find where it starts first, or slow parts may only hum. Stop ends it at once.', 6000);
    });
    $$('#set-toys [data-thrust-try]').forEach(b => b.onclick = async () => {
        if (toyName() !== b.dataset.thrustTry) { toast(`Switch ${shortName(b.dataset.thrustTry)} on first.`, 4000); return; }
        await invoke('save_settings', { settings: S }).catch(() => {});
        const ok = await invoke('toy_thrust_try').catch(() => false);
        toast(ok ? 'It thrusts for 6 seconds, slowly up to your limit. Stop ends it.' : 'Pause what plays first, then try it.', 5000);
    });
}

// ------------------------------------------------------------------ 1.136.0 (research B10, the user's pick 1 "In the toy's own field"):
// who drives the toy right now, in words and that thing's colour, right after the toy's name. From the engine's own output events
// (their `source`) and its Stop. Since 1.163.1 its place is always there and always as wide while a toy is connected (the user: "i pause and then
// try to click the export botton, but it jumps"): it came and went with every pause and pushed Export along
const DRV_WAY = { fun: ['Funscript', '--c-heat-fun'], fix: ['Fix', '--c-heat-fix'], classic: ['Beat', '--c-heat-classic'], hero: ['Hero', '--c-heat-hero'], pro: ['Pro', '--c-heat-pro'], joi: ['JOI', '--c-heat-joi'] };
let drvSrc = '', drvAt = 0, drvStop = false, drvHtml = null;
listen('output', o => { if (!o.source) return; drvSrc = o.source; drvAt = performance.now(); drvStop = false; });
listen('stopped', () => { drvStop = true; drvSrc = ''; drvPaint(); });
/** [words, the small word after it, colour] or null */
function drvNow() {
    if (typeof toy === 'undefined' || toy?.state !== 'connected') return null;
    if (drvStop) return ['stopped', 'soft start', '--s-error'];
    // (1.163.1) a calm part of the script is still the video: only a pause ends it
    const v = drvSrc === 'script' && typeof video === 'function' && video(), runs = !!v && !v.paused && !v.ended;
    if (!drvSrc || !runs && performance.now() - drvAt > 1500) return ['nothing plays', '', ''];
    if (drvSrc === 'script') { const w = DRV_WAY[(typeof npPlays === 'function' && npPlays()?.q) || 'fun'] || DRV_WAY.fun; return ['the video', w[0], w[1]]; }
    if (drvSrc === 'sound') return ['the PC’s sound', '', '--s-magenta'];
    if (drvSrc === 'calib') return ['the sync test', '', '--s-amber'];
    if (drvSrc === 'live') return ['you', 'recording', '--s-magenta'];
    return ['a pattern', '', '--s-magenta'];
}
function drvPaint() {
    const el = document.getElementById('hdr-drv'); if (!el) return;
    const d = drvNow(), html = d ? `<i class="dv-by">←</i><span class="dv-w${d[2] ? '' : ' dv-none'}" style="--drv:${d[2] ? `var(${d[2]})` : 'transparent'}"><b>${d[0]}</b>${d[1] ? `<small>${d[1]}</small>` : ''}</span>` : '';
    if (html === drvHtml) return;
    drvHtml = html; el.innerHTML = html; el.classList.toggle('hidden', !d);
}
setInterval(drvPaint, 400);
