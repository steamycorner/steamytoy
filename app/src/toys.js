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
    $('#a-state').textContent = bad ? (bad === 'failed' ? 'Windows says your PC’s Bluetooth has failed.' : 'Your PC’s Bluetooth doesn’t answer properly.') + ' Press What to do.'
        : st === 'connected' ? (t.sim ? 'Connected (simulated)' : 'Connected')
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
    if (toy && toy.state !== 'starting') invoke('toy_rescan');
}

/** Toys & connection: takes the place of steamyvibe's three columns, the toy stays on top */
function toyMore(on) {
    $('#v-vibe').classList.toggle('more', on); $('#a-more').classList.toggle('on', on); $('#a-more').setAttribute('aria-expanded', on);
    if (on) { const ol = $('#log'); ol.scrollTop = ol.scrollHeight; } else requestAnimationFrame(drawSed);
}
function renderToy() {
    if (!toy) return;
    const st = toy.state, t = toy.toy, kind = toyKind();
    document.getElementById('app').dataset.toy = kind || genKind();   // (1.7.0: without a toy the picked kind's settings show)
    if (kind !== lastKind) {
        // vibrator ↔ stroker: steamyvibe switches its editor, triggers show the other pattern
        lastKind = kind;
        renderTriggers(); pvStart = performance.now();
        if (kind) autoFollowToy(); else renderAutoKind();
        if (typeof renderLibrary === 'function' && document.getElementById('v-lib')?.classList.contains('on')) renderLibrary();
        requestAnimationFrame(drawSed);
    }
    // title bar
    const hdot = $('#hdr-dot'), htxt = $('#hdr-txt');
    if (st === 'connected') {
        hdot.className = 'dot ok';
        htxt.textContent = `${shortName(t.name)}${t.battery != null ? ` · ${t.battery} %` : ''}`;
    } else if (st === 'lost') { hdot.className = 'dot lost'; htxt.textContent = `${shortName(toy.lost)} · ${toy.by_you ? 'disconnected' : 'lost'}`; }
    else if (toy.paused) { hdot.className = 'dot'; htxt.textContent = 'Connect my toy'; }
    else { hdot.className = 'dot scan'; htxt.textContent = st === 'starting' ? 'Starting…' : 'Searching…'; }

    $('#hdr-toy').classList.toggle('ask', st !== 'connected' && st !== 'starting' && !!toy.paused);
    $('#hdr-toy').dataset.tip = st === 'connected' ? 'Your toy, in steamyvibe' : 'Connect your toy in steamyvibe';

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
    $('#a-pic').innerHTML = icon(kind === 'stroke' ? 'i-stroke' : kind === 'vibrate' ? 'i-wave' : 'i-bt');
    $('#a-dot').className = 'dot ' + (st === 'connected' ? 'ok' : st === 'lost' ? 'lost' : toy.paused ? '' : 'scan');
    renderSearchState();
    renderFindHelp();
    const tested = name && /gush 2|handy 2 pro/i.test(name);
    $('#a-tested').classList.toggle('hidden', !name || !tested);
    $('#a-untested').classList.toggle('hidden', !name || tested || t?.sim);
    $('#a-actions').classList.toggle('hidden', st !== 'connected');
    // what steamytoy drives on this toy – and what it leaves alone (toys with more functions);
    // while searching, for Handy owners: how to get it back into Bluetooth mode
    const uses = st === 'connected' && t?.uses ? t.uses : '';
    const handyTip = st !== 'connected' && st !== 'starting' && handyKnown();
    $('#a-uses').classList.toggle('hidden', !uses && !handyTip);
    $('#a-uses').innerHTML = uses ? `Uses <b>${esc(uses)}</b>${t.unused?.length ? ` · <span data-help="steamytoy only drives what it was made for. The other functions stay off. Stop still stops everything on the toy.">leaves alone</span>: ${esc(t.unused.join(', '))}` : ''}`
        : handyTip ? '<b>The Handy:</b> hold its Action button to switch it back to Bluetooth mode – it leaves Bluetooth mode whenever a connection ends.' : '';
    
    $('#a-meta').classList.toggle('hidden', !name);
    $('#a-indet').classList.toggle('hidden', st === 'connected' || stopped);
    $('#a-test').innerHTML = kind === 'stroke' ? `${icon('i-stroke')}Test stroke` : `${icon('i-zap')}Test buzz`;
    const ts = name ? tset() : {};
    $('#m1').textContent = st === 'connected' && t.battery != null ? `${t.battery} %` : st === 'connected' ? 'not reported' : '–';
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
        return `<div class="mytoy"><div class="ic">${icon(x.kind === 'stroke' ? 'i-stroke' : 'i-wave')}</div>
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
    const msg = String(p?.message || '').replace(/^(\[[^\]]*\])+\s*/, '');
    const m = msg.match(/Device (.*) \(PeripheralId\(([^)]*)\)\) found/);
    if (m) {
        const name = m[1].trim(), id = m[2];
        if (!btSeen.has(id) || (name && !btSeen.get(id))) { btSeen.set(id, name); renderBtSeen(); }
        return;
    }
    if (/adapter not found/i.test(msg)) { btAdapterMissing = true; renderBtSeen(); }
    if (/adapter found/i.test(msg) && !/not found/i.test(msg)) { btAdapterMissing = false; renderBtSeen(); }
    // Buttplug warnings / errors (level 4 = warn, 5 = error) go into the visible log
    if (p?.level >= 4 && !/DeviceListReceived dropped/.test(msg)) {
        diagLog.push({ t: Date.now() / 1000, level: 'warn', msg: 'Bluetooth: ' + msg.slice(0, 220) });
        if (diagLog.length > 30) diagLog.shift();
        if (!diagRaf) diagRaf = requestAnimationFrame(() => { diagRaf = 0; renderToy(); });
    }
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
    if (toy.trouble) { lead = (toy.trouble === 'failed' ? 'Windows says the Bluetooth adapter has failed.' : 'Your toy connected, but didn’t answer and was gone again. Mostly the PC’s Bluetooth is stuck then, not the toy, so steamytoy doesn’t search by itself.') + ' 1. Switch the toy off and on. 2. Switch Bluetooth off and on in Windows. 3. Press Connect my toy. Still the same? Shut the PC down, unplug it for a minute, then start it again (a restart isn’t enough).'; hot = ['bt', 'driver']; }
    else if (btAdapterMissing) { lead = 'Windows reports no Bluetooth adapter – Bluetooth is probably switched off, or its driver is missing.'; hot = ['bt', 'driver']; }
    else if (toys.length) { lead = `steamytoy saw a toy signal (${toys.join(', ')}), but it didn't connect – usually something else is holding the toy, or it's paired in Windows.`; hot = ['held', 'paired']; }
    else if (!n) { lead = "Bluetooth didn't see a single device nearby – that points to Bluetooth itself (switched off, or a driver problem) rather than the toy."; hot = ['bt', 'driver']; }
    else { lead = `Bluetooth works (it sees ${n} device${n === 1 ? '' : 's'} nearby), but none of them was a toy – it's probably off, busy with another app or phone, or out of reach.`; hot = ['toy', 'held', 'near']; }
    if (handyKnown() && !toy.trouble && !hot.includes('toy')) hot = ['toy', ...hot];
    $('#fh-lead').textContent = lead;
    $$('#findhelp .fh-steps li').forEach(li => li.classList.toggle('hot', hot.includes(li.dataset.k)));
}

// ------------------------------------------------------------------ sync test (toy timing calibration)
let calibOn = false, calibBpm = 90, audioCtx = null;
/** 1.3.2 – the speed test: the toy plays hits at 1 … 5 a second (half on, half off, through the same send limits as a
 *  script); you pick the fastest you still feel as separate hits – faster parts then play in half time (engine.rs
 *  half_time). User: "I think it's an issue with the toy and not the script." */
let ratePlaying = 0, rateT0 = 0, rateAnim = 0, rateLast = -1, rtGateOk = false;
const RT_VIB = [1, 2, 3, 4, 5, 6, 8, 10], RT_STR = [1, 1.5, 2, 2.5, 3, 4];
/** a stroker's fastest full strokes a second under its speed limit, over its range (engine FULL_STROKE_SPEED = 650) */
function strokeCapRate() { const t = tset(); return (t.speed_limit ?? .8) * 650 / (2 * Math.max(5, (t.stroke_max ?? 95) - (t.stroke_min ?? 5))); }
/** play a speed (0 = stop): the toy, and the square and strip (vibrator) or the rail (stroker) */
function rateStart(v) {
    const stroke = toyKind() === 'stroke';
    if (v && stroke && !rtGateOk) return;   // (1.3.12) never past the gate
    ratePlaying = v; rateT0 = performance.now(); rateLast = -1;
    if (v) invoke('rate_test_start', { perS: v }); else invoke('calib_stop');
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
function closeRate() { if (ratePlaying) rateStart(0); invoke('toy_fast_test', { on: null }); }
function renderRate() {
    const m = tset().max_rate || 0;
    $$('#rt-play button').forEach(b => { const v = +b.dataset.v; b.classList.toggle('on', v === ratePlaying); b.classList.toggle('top', v === m); });
    $('#rt-big').firstChild.textContent = ratePlaying || '–';
    const stroke = toyKind() === 'stroke';
    $('#rt-big-s').textContent = ratePlaying ? `${stroke ? 'strokes' : 'hits'} a second · playing` : 'click a speed';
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
    const stroke = toyKind() === 'stroke';
    $('#cb-title').textContent = `Sync & speed test · ${shortName(toyName())}`;   // (1.3.12: strokers get the speed tab too)
    $('#cb-beat').classList.toggle('hidden', stroke);
    $('#cb-rail').classList.toggle('hidden', !stroke);
    $('#cb-how').innerHTML = stroke
        ? `The marker reaches the <b>top or bottom</b> exactly on every beat (with a click). ${esc(shortName(toyName()))} should arrive at the same moment.<br>Toy late → move the timing to the left (more −). Toy early → to the right.<br><b>Fine with the toy on</b> – it stays inside your range and never goes past your speed limit.`
        : `The square flashes and clicks on every beat. ${esc(shortName(toyName()))} gives a <b>short pulse</b> – it should land exactly then.<br>Pulse late → move the timing to the left (more −). Pulse early → to the right.`;
    renderCalib();
    calibTab('timing');   // (1.3.6) always opens on Timing
    $('#calib').classList.add('on');
}
function renderCalib() {
    const v = tset().latency_ms ?? 0;
    $('#cb-val').textContent = fmtMs(v);
    setRange($('#cb-rng'), v);
    $$('#cb-bpm button').forEach(b => b.classList.toggle('on', +b.dataset.v === calibBpm));
    $('#cb-start').innerHTML = calibOn ? `${icon('i-stop')}Stop` : `${icon('i-play')}Start`;
}
function setLatency(v) {
    tset().latency_ms = clamp(Math.round(v / 5) * 5, -400, 200);
    save(); renderCalib(); renderToy();
}
function calibStop() { if (calibOn) { calibOn = false; invoke('calib_stop'); } renderCalib(); }
function bindCalib() {
    $('#cb-close').onclick = () => { calibStop(); closeRate(); $('#calib').classList.remove('on'); };
    $('#calib').addEventListener('mousedown', e => { if (e.target.id === 'calib') $('#cb-close').click(); });
    $$('#cb-steps button, .cb-steps button').forEach(b => b.onclick = () => setLatency((tset().latency_ms ?? 0) + +b.dataset.d));
    $('#cb-rng').addEventListener('input', e => setLatency(+e.target.value));
    $$('#cb-bpm button').forEach(b => b.onclick = () => { calibBpm = +b.dataset.v; if (calibOn) invoke('calib_start', { bpm: calibBpm }); renderCalib(); });
    $('#cb-sound').onclick = e => { e.preventDefault(); e.currentTarget.classList.toggle('s-on'); };
    $('#cb-start').onclick = () => {
        if (calibOn) { calibStop(); return; }
        audioCtx = audioCtx || new AudioContext();
        calibOn = true; invoke('calib_start', { bpm: calibBpm }); renderCalib();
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
        } else {
            const b = $('#cb-beat'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90);
        }
        if ($('#cb-sound').classList.contains('s-on') && audioCtx) {
            const o = audioCtx.createOscillator(), g = audioCtx.createGain();
            o.frequency.value = 1400; g.gain.setValueAtTime(.35, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .05);
            o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .06);
        }
    });
    listen('stopped', () => { calibOn = false; renderCalib(); });
    listen('toy-lost', () => { calibOn = false; renderCalib(); $('#calib').classList.remove('on'); });
}

// ------------------------------------------------------------------ the first-time setup for a toy (0.21.0)
// The limits it never goes past (whatever plays), a try with the real toy for each, then the toy timing.
let tsu = null;
function openToySetup(name) {
    const t = S.toys[name]; if (!t) return;
    tsu = { name, kind: t.kind === 'stroke' ? 'stroke' : 'vibrate', i: 0 };
    tsu.steps = tsu.kind === 'stroke' ? ['intro', 'range', 'speed', 'timing', 'done'] : ['intro', 'vmax', 'timing', 'done'];
    if (vibeRunning) invoke('vibe_stop').catch(() => {});
    const v = $('#video'); if (v && !v.paused) v.pause();
    $('#modal').classList.remove('on');
    $('#toysetup').classList.add('on');
    renderToySetup();
}
async function tsFlush() { clearTimeout(saveT); await invoke('save_settings', { settings: S }).catch(() => {}); }
function tsFinish(note) {
    const t = S.toys[tsu?.name]; if (t) { t.setup_done = true; save(); }
    $('#toysetup').classList.remove('on'); tsu = null;
    renderToy(); renderFine();
    if (note) toast(note, 5000);
}
function renderToySetup() {
    if (!tsu) return;
    const t = S.toys[tsu.name], step = tsu.steps[tsu.i], nm = shortName(tsu.name), connected = toyName() === tsu.name;
    $('#ts-steps').innerHTML = tsu.steps.map((s, k) => `<i class="${k < tsu.i ? 'done' : k === tsu.i ? 'on' : ''}"></i>`).join('');
    const pc = v => Math.round(v * 100);
    const fld = (id, label, val, min, max, unit = '') => `<div class="field"><div class="top">${label}<b id="${id}-v">${val}${unit}</b></div><input type="range" class="rng acc" id="${id}" min="${min}" max="${max}" value="${val}"></div>`;
    const offline = connected ? '' : `<div class="hint warn-t">${esc(nm)} isn't connected right now – the tries need it. The limits can be set anyway.</div>`;
    let h = '';
    if (step === 'intro') h = `<span class="s-title-sm">Set up ${esc(nm)}</span>
        <span>First a few <b>limits</b> – ${esc(nm)} never goes past them, whatever plays: patterns, videos, steamyscripts, steamyedit. You can try each one with the real toy. Then the <b>toy timing</b>.</span>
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
        <span>Bluetooth and the toy's motor make it a little late. The <b>sync test</b> finds the exact value in about 30 seconds: you tap along to a beat while the toy plays it. You can also do it later – Settings → Toys or the Timing card in steamygen.</span>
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
    bind('ts-lo', v => { t.stroke_min = Math.min(v, t.stroke_max - 5); $('#ts-lo').value = t.stroke_min; }, () => Math.round(t.stroke_min));
    bind('ts-hi', v => { t.stroke_max = Math.max(v, t.stroke_min + 5); $('#ts-hi').value = t.stroke_max; }, () => Math.round(t.stroke_max));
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
        <div class="air-h"><b>Air pump</b><em>new · not tried with a real toy yet</em></div>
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
    if (cur && cur.suckKey !== cur.info?.key) { const c = cur; c.suckKey = c.info?.key; c.suck = null; if (c.info?.video_path) invoke('funscript_axis', { videoPath: c.info.video_path, axis: 'suck' }).then(p => { c.suck = p || null; }).catch(() => {}); }
    const v = video(), testing = calibOn || $('#toysetup')?.classList.contains('on');
    const playing = cur && v && !v.paused && !v.ended && !testing && ['fun', 'edit', 'k4'].some(x => $('#v-' + x)?.classList.contains('on'));
    const level = Date.now() < airTryUntil ? 1 : playing ? airWant(t, v.currentTime * 1000 + 1500)   /* the pump needs a moment to fill: it looks 1.5 s ahead, so a squeeze lands on the drop */ : 0;
    airLast = level;
    invoke('toy_air', { level }).then(now => { airNow = now; const el = $('#air-now'); if (el) el.textContent = now ? `now: level ${now}` : 'now: off'; }).catch(() => {});
}
setInterval(airTick, 1000);
