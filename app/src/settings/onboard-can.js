'use strict';
// "What you can do" in the first-start tour (1.205.0, TODO 314; the user: "I want just a collection of things you can do", their pick B, little
// pictures; mockup/what you can do 2 (2026-12-28)). Twelve things, no order. The pictures are made of steamytoy's own pieces, never of a video:
// at most one moves at a time, four seconds each in turn, and the one you point at plays instead. Pointing lights up its place in the top bar.
const obCan = (() => {
    const $ = (s, r = document) => r.querySelector(s), ic = obIc, still = matchMedia('(prefers-reduced-motion: reduce)');
    const KIND = { beat: 'var(--c-heat-classic)', hero: 'var(--c-heat-hero)', fix: 'var(--c-heat-fix)' };
    const TAB = v => `.tab[data-view="${v}"]`;

    const THINGS = [
        { id: 'watch', t: 'Watch with your toy', l: 'It moves with the video.', at: [['vibe', TAB('play')]] },
        { id: 'beat', k: 'beat', t: 'Make a script from the music', l: 'Beat, for vibrators and strokers.', at: [['gen', TAB('fun')]] },
        { id: 'hero', k: 'hero', t: 'Make one from a beat bar', l: 'Hero, for Cock Hero videos.', at: [['gen', TAB('fun')]] },
        { id: 'fix', k: 'fix', t: 'Turn a stroker script into vibration', l: 'That’s Fix.', at: [['gen', TAB('fun')]] },
        { id: 'feel', t: 'Change how it feels', l: 'And save it as your own style.', at: [['gen', TAB('fun')]] },
        { id: 'edit', t: 'Edit every single hit', l: 'Drag, paint or tap along.', at: [['edit', TAB('edit')]] },
        { id: 'rest', t: 'Rest, or finish', l: 'Rest, I’m close and Finish while you watch.', at: [['vibe', TAB('play')]] },
        { id: 'free', t: 'Play without a video', l: 'Patterns, or your toy follows the sound.', at: [['home', TAB('home')]] },
        { id: 'line', t: 'Line things up', l: 'Playlists. A queue makes many scripts in a row.', at: [['library', TAB('lib')], ['vibe', TAB('play')]] },
        { id: 'help', t: 'Add a helper', l: 'Extras on the video while you watch.', at: [['vibe', TAB('play')]] },
        { id: 'sharp', t: 'Make a video sharper', l: 'Upscale, and try 5 seconds first.', at: [['video tools', TAB('k4')]] },
        { id: 'out', t: 'Take your scripts with you', l: 'Export them for other players.', at: [['Export', '#xb']] },
    ];
    const BEAT = 230, rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
    const SCRIPT = (() => { const o = []; for (let i = 0, t = 0; i < 400; i++, t += BEAT) { const part = Math.floor(i / 32) % 3, top = part === 1 ? 92 + rnd() * 8 : part === 0 ? 55 + rnd() * 30 : 25 + rnd() * 20; o.push([t, 8 + rnd() * 10], [t + 70, top], [t + 140, 12 + rnd() * 14]); } return o; })();
    const at = (a, t) => { let lo = 0, hi = a.length - 1; if (t <= a[0][0]) return a[0][1]; if (t >= a[hi][0]) return a[hi][1]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m][0] <= t) lo = m; else hi = m; } const [t0, p0] = a[lo], [t1, p1] = a[hi]; return p0 + (p1 - p0) * (t - t0) / (t1 - t0); };
    const HELD = (a => { const o = []; let pk = 0, pt = 0; for (let t = 0; t < a[a.length - 1][0]; t += 10) { const r = at(a, t); if (r >= pk) { pk = r; pt = t; } else if (t - pt > 150) pk = Math.max(r, pk - 5); o.push([t, pk]); } return o; })(SCRIPT);
    const motor = (a, t) => { let m = 0; for (let x = t - 600; x <= t; x += 10) { const v = at(a, x); m += (v - m) * (1 - Math.exp(-10 / (v > m ? 120 : 200))); } return m; };
    const STRIP = (extra = '') => `<div class="hm-strip"><svg viewBox="0 0 1000 100" preserveAspectRatio="none"></svg>${extra}</div>`;
    const CELLS = n => `<div class="hm-cells">${'<i></i>'.repeat(n)}</div>`;
    const cells = (el, v) => { const c = $$('.hm-cells i', el); c.forEach((x, i) => x.classList.toggle('on', i < Math.round(v / 100 * c.length))); };
    const tileBg = i => `linear-gradient(${40 + i * 37}deg, hsl(${(i * 47) % 360} 18% 32%), hsl(${(i * 47 + 40) % 360} 12% 14%))`;
    const up = x => Math.max(0, Math.min(1, x));
    const dot = (x, y, col, w = 7, cap = 'round') => `<path d="M${(+x).toFixed(1)},${y}h.01" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" fill="none" vector-effect="non-scaling-stroke"/>`;
    const area = (pts, base = 100) => `<polygon class="hm-ar" points="-10,${base} ${pts.join(' ')} 1010,${base}"/><polyline class="hm-ed" points="${pts.join(' ')}"/>`;
    // what a way reads (top) and the script it writes (bottom): n 0 the music · 1 a beat bar · 2 a stroker's script
    const reads = n => (now, el) => { const B = 460, span = 3000, x = t => (t - now + span / 2) / span * 1000, b0 = Math.floor((now - span / 2) / B) - 1, pts = [`-10,96`], zig = []; let top = '';
        for (let i = b0; i < b0 + 10; i++) { const t = i * B, h = [78, 52, 66, 40][((i % 4) + 4) % 4];
            if (n === 0) for (let j = 0; j < 8; j++) { const tt = t + j * B / 8, e = Math.exp(-j / 2.2) * (.55 + .45 * Math.abs(Math.sin(i * 3.1 + j * 1.7))), hh = 3 + 13 * e; top += `<path d="M${x(tt).toFixed(1)},${(19 - hh).toFixed(1)}V${(19 + hh).toFixed(1)}" stroke="#8a8496" stroke-width="2" vector-effect="non-scaling-stroke"/>`; }
            if (n === 1) top += dot(x(t), 19, x(t) < 500 ? '#6d6878' : '#fff', 7);
            if (n === 2) zig.push(`${x(t).toFixed(1)},${i % 2 ? 5 : 33}`);
            const tp = n === 1 ? 82 : n === 2 ? (i % 2 ? h + 14 : 0) : h, y = p => 96 - p * .54;
            if (tp) pts.push(`${x(t - 30).toFixed(1)},96`, `${x(t + 30).toFixed(1)},${y(tp).toFixed(1)}`, `${x(t + (n === 1 ? 190 : 120)).toFixed(1)},${y(tp * (n === 1 ? .9 : .45)).toFixed(1)}`, `${x(t + 250).toFixed(1)},96`); }
        pts.push('1010,96');
        if (n === 1) top = `<path d="M0,19H1000" stroke="#3a3642" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="M500,4V34" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/>` + top;
        if (n === 2) top = `<polyline class="hm-ps" points="${zig.join(' ')}"/>`;
        $('svg', el).innerHTML = top + area(pts); };

    // one clear idea each, made of steamytoy's own pieces; never a picture from a video
    const LIVE = {
        // the video (a blurred, made-up tile) and its script under the playhead
        watch: { html: () => `<div class="obp-row"><div class="hm-tile obp-vid"><i style="background:${tileBg(3)}"></i>${ic('play')}</div>${STRIP('<div class="hm-ph"></div>')}</div>`,
            tick: (now, el) => { const span = 3200, x = t => (t - now + span / 2) / span * 1000, pts = []; for (let t = now - span / 2 - 200; t <= now + span / 2 + 200; t += span / 160) pts.push(`${x(t).toFixed(1)},${(10 + (100 - at(HELD, t)) * .9).toFixed(1)}`);
                $('.hm-strip svg', el).innerHTML = area(pts); $('.obp-vid i', el).style.filter = `blur(10px) brightness(${(.75 + motor(HELD, now) / 110).toFixed(2)})`; } },
        beat: { html: () => STRIP(), tick: reads(0) }, hero: { html: () => STRIP(), tick: reads(1) }, fix: { html: () => STRIP(), tick: reads(2) },
        // one slider goes up, the hits grow with it; then it is saved as a style
        feel: { html: () => `${STRIP('<span class="hm-chip obp-style">★ my style</span>')}<div class="obp-sl"><i><u></u></i></div>`,
            tick: (now, el) => { const t = now % 6000 / 1000, a = .3 + .62 * up(t / 2.6) - .62 * up((t - 5.2) / .8), pts = [], y = p => 96 - p * .84;
                for (let i = 0; i < 6; i++) { const x0 = 30 + i * 162, h = 100 * a * (i % 2 ? .8 : 1); pts.push(`${x0},96`, `${x0 + 22},${y(h).toFixed(1)}`, `${x0 + 84},${y(h * .7).toFixed(1)}`, `${x0 + 104},96`); }
                $('svg', el).innerHTML = area(pts); $('.obp-sl u', el).style.width = (a * 100).toFixed(0) + '%'; $('.obp-style', el).classList.toggle('on', still.matches || t > 3 && t < 5.2); } },
        // the script's points as squares: one is picked and pulled up
        edit: { html: () => STRIP(),
            tick: (now, el) => { const t = now % 4600 / 1000, pull = up((t - .8) / 1.2) - up((t - 3.6) / .8), pts = [], y = p => 94 - p * .82; let dots = '';
                for (let i = 0; i < 5; i++) { const x0 = 60 + i * 190, me = i === 2, h = (i % 2 ? 40 : 56) + (me ? 40 * pull : 0); [[x0, 6], [x0 + 40, h], [x0 + 120, 6]].forEach(([a, b], j) => { pts.push(`${a},${y(b).toFixed(1)}`); dots += dot(a, y(b).toFixed(1), me && j === 1 && t > .5 && t < 4.2 ? 'var(--acc)' : '#fff', me && j === 1 ? 9 : 6, 'square'); }); }
                $('svg', el).innerHTML = `<polyline class="hm-ps" points="${pts.join(' ')}"/>${dots}`; } },
        // the toy's level while Rest, I'm close and Finish take their turns
        rest: { html: () => `${CELLS(18)}<div class="pl-live obp-live">${['Rest', 'I’m close', 'Finish'].map(w => `<span class="reveal-btn">${w}</span>`).join('')}</div>`,
            tick: (now, el) => { const t = (now - 19500) % 9000 / 1000, base = 30 + motor(HELD, now) * .5; let v = base, on = -1;
                if (t > 1 && t < 2.6) { on = 0; v = base * up(1 - (t - 1) / .25); } else if (t >= 2.6 && t < 3.4) v = base * up((t - 2.6) / .8);
                else if (t > 4 && t < 5.4) { on = 1; v = 0; } else if (t >= 5.4 && t < 6.4) v = base * up((t - 5.4) / 1); else if (t > 6.8 && t < 8.4) { on = 2; v = 100; }
                cells(el, v); $$('.reveal-btn', el).forEach((b, i) => b.classList.toggle('on', i === on)); } },
        // no video: a pattern (the playhead runs over it), then the sound's bars
        free: { html: () => `<div class="hm-fchips obp-chips"><span>Patterns</span><span>Sound</span></div>${STRIP()}`,
            tick: (now, el) => { const n = still.matches ? 0 : Math.floor(now / 4000) % 2, f = now % 4000 / 4000; $$('.obp-chips span', el).forEach((c, i) => c.classList.toggle('on', i === n)); let s = '';
                if (!n) { const P = [[0, 20], [140, 20], [140, 55], [300, 55], [300, 30], [460, 30], [460, 80], [640, 80], [640, 45], [800, 45], [800, 92], [1000, 92]].map(([a, b]) => `${a},${(96 - b * .84).toFixed(1)}`); s = area(P) + `<path d="M${(f * 1000).toFixed(1)},0V100" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`; }
                else for (let i = 0; i < 28; i++) { const h = 8 + 80 * Math.abs(Math.sin(i * .9 + now / 260)) * (.45 + .55 * Math.abs(Math.sin(i * 2.3 + now / 700))); s += `<path d="M${18 + i * 36},96V${(96 - h).toFixed(1)}" stroke="var(--acc)" stroke-width="3" vector-effect="non-scaling-stroke"/>`; }
                $('svg', el).innerHTML = s; } },
        // six tiles: two came with a script, the queue writes the others one after the other
        line: { html: () => `<div class="hm-tiles obp-tiles">${Array.from({ length: 6 }, (_, i) => `<div class="hm-tile"><i style="background:${tileBg(i + 2)}"></i><u${i === 1 || i === 4 ? ' class="fun"' : ''}></u></div>`).join('')}</div>`,
            tick: (now, el) => { const todo = [0, 2, 3, 5], q = still.matches ? 2 : Math.floor(now / 1000) % 6, f = now % 1000 / 1000;
                $$('.hm-tile', el).forEach((t, i) => { const n = todo.indexOf(i), u = $('u', t); if (n < 0) return; t.classList.toggle('now', n === q); u.style.width = n < q ? '100%' : n === q ? (f * 100).toFixed(0) + '%' : '0'; }); } },
        // on the video: the helper's beat bar glows with every hit, a few hearts drift up
        help: { html: () => `<div class="obp-sc obp-help"><i style="background:${tileBg(5)}"></i>${ic('heart').repeat(4)}<svg class="bar" viewBox="0 0 1000 100" preserveAspectRatio="none"></svg></div>`,
            tick: (now, el) => { const B = 460, span = 2600, x = t => 160 + (t - now) / span * 840, b0 = Math.floor(now / B); let s = `<path d="M160,8V92" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
                for (let i = b0; i < b0 + 7; i++) s += dot(x(i * B), 50, 'var(--acc)', 8);
                $('.bar', el).innerHTML = s; $('.obp-help', el).style.setProperty('--hit', Math.exp(-(now % B) / 130).toFixed(2));
                $$('.obp-help > svg.i', el).forEach((h, i) => { const p = (now / 3600 + i * .29) % 1; h.style.left = (14 + i * 22) + '%'; h.style.bottom = (10 + p * 80) + '%'; h.style.opacity = (Math.sin(p * Math.PI) * .9).toFixed(2); }); } },
        // before and after: the line wanders, left soft, right sharp
        sharp: { html: () => `<div class="obp-sc hm-tp obp-up"><b>steamytoy</b><b class="a">steamytoy</b><i></i></div>`,
            tick: (now, el) => $('.obp-up', el).style.setProperty('--x', (50 + 34 * Math.sin((now - 20600) / 900)).toFixed(1) + '%') },
        // a draft becomes a file other players read
        out: { html: () => `<div class="obp-ex"><span class="hm-chip">draft</span><u></u><span class="hm-chip obp-file">${ic('file')}funscript</span></div>`,
            tick: (now, el) => $('.obp-ex', el).style.setProperty('--f', still.matches ? '1' : up(now % 3400 / 3400 * 1.5).toFixed(2)) },
    };


    const tile = p => `<div class="obc-t" data-pt="${p.id}"${p.k ? ` style="--k:${KIND[p.k]}"` : ''}><div class="obp obp-${p.id}" data-can="${p.id}">${LIVE[p.id].html()}</div><b><span class="obc-at">${p.at.map(([w]) => `<i>${w}</i>`).join('')}</span>${p.t}</b><p>${p.l}</p></div>`;
    const draw = () => `<div class="obc">${THINGS.map(tile).join('')}</div>`;
    const here = () => wel.on && !!OB_STEPS[ob.at].can;

    let raf = 0, last = 0, turn = 0, turnT = 0, point = null;
    const T = {};   // how far each picture is (the page is drawn again when a toy comes or goes: they go on where they were)
    function light(id) { $$('.obc-lit').forEach(x => x.classList.remove('obc-lit')); if (id) THINGS.find(x => x.id === id)?.at.forEach(([, sel]) => $(sel)?.classList.add('obc-lit')); }
    function step(once) {
        raf = 0; if (!here()) { point = null; light(null); return; }
        const t = performance.now(), dt = once === true || still.matches ? 0 : Math.min(100, t - last), all = $$('#ob-body [data-can]'); last = t;
        turnT += dt; if (turnT > 4000) { turnT = 0; turn = (turn + 1) % THINGS.length; }
        const on = point || THINGS[turn].id;
        all.forEach(el => { const id = el.dataset.can, play = id === on && !still.matches; T[id] ??= 20600; if (play) T[id] += dt; el.closest('.obc-t').classList.toggle('on', play);
            if (play || !el._drawn) { el._drawn = true; try { LIVE[id].tick(T[id], el); } catch (e) { console.error(e); } } });
        if (!still.matches && !document.hidden) raf = requestAnimationFrame(step);
    }
    /** after every draw of the tour: this step's pictures start, any other step leaves them and the bar alone */
    function wake() { cancelAnimationFrame(raf); raf = 0; last = performance.now(); $('#ob-body')?.classList.toggle('obc-on', here()); step(true); }
    function bind(el) {
        el.onpointerover = e => { const p = here() ? e.target.closest('[data-pt]')?.dataset.pt || null : null; if (p !== point) { point = p; light(p); } };
        el.onpointerleave = () => { point = null; light(null); };
    }
    document.addEventListener('visibilitychange', () => { if (here()) wake(); }); still.addEventListener('change', () => { if (here()) wake(); });
    return { draw, wake, bind };
})();
