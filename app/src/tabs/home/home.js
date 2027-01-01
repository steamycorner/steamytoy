'use strict';
/* 00 steamyhome (1.30.0). The user: "We need a home page tab in steamytoy ... mainly there to explain the new features to the public.
   To people arent as techy as I am. There should be very good visuals" → mockup "home tab (2026-12-05)" → "steamyhome, A".
   1.31.0, the user: "on larger screens it looks very empty. and cramped", "looks more like AI slop", "the picture are pretty bad. it looks
   very corporal and ms word like" → mockup "steamyhome C v2" ("now that is indeed so much better"). Three columns that fill any window:
   What's new + handy keys + known issues | one story with a moving picture made of steamytoy's own pieces | get going, your toy, the queue,
   pick up again, a few numbers. Never a picture from a video, so it's safe in censored mode. "Show me" opens the tab and lights up the button. */

// ---- ADDING A STORY: with a version's texts, for a feature worth showing to everyone (not every fix). Plain words, what it does for
// you. ai: only with the small AIs here and not hidden. pic: a live picture in HM_LIVE. steps: three short steps (optional).
// go: [the tab, a button to light up (or null), what to do there]. The newest come first by themselves.
const HM_STORIES = [
    { id: 'ownshape', v: '1.198.0', pic: 'ownshape', title: 'Draw your own hit',
      line: 'A quick tap, a slow wave or something nobody has a name for: draw how one hit feels, try it on your vibrator and keep it for every script.',
      steps: ['Open a Beat or a Hero in gen', 'Each hit: Draw your own', 'Press and drag from left to right'], go: ['fun', '#ol .ol-g[data-g="hit"]', 'The tile stands under the ten shapes.'] },
    { id: 'onestyle', v: '1.190.0', pic: 'onestyle', title: 'One style for everything',
      line: 'How the script feels, and the helper on the video: save them together under one name, and every new video starts like that. Beat, Hero and Fix each have their own.',
      steps: ['Open a script in gen', 'Style: Save as new, tick what goes in', 'Click the star: new videos start with it'], go: ['fun', '#sty', 'Click the name to see all your styles.'] },
    { id: 'try5', v: '1.174.0', pic: 'try5', title: 'Try 5 seconds before you wait',
      line: 'upscale makes just five seconds of your video, from the spot you pick, and plays them in a loop: left as it is, right as it gets. So you see it moving before the whole video is made.',
      steps: ['Pick a video in upscale', 'Put the time bar where you want to look', 'Try 5 seconds, then drag the line'], go: ['k4', '#k4-try', 'It starts where the time bar stands.'] },
    { id: 'newedit', v: '1.166.0', pic: 'grab', title: 'Edit a whole hit at once',
      line: 'edit is new: a hit or a stroke is one thing you click, drag and pull. Paint patterns over the beats, or tap along while the video plays. The old edit is one click away.',
      steps: ['Play a clip with a script and open edit', 'Click a hit and pull its top', 'Say if all the same ones change too'], go: ['edit', null, 'Click a hit on the timeline. Old edit in the bar brings the old one back.'] },
    { id: 'looks', v: '1.164.0', pic: 'looks', title: 'The video moves with your toy',
      line: 'steamyhelper has ten looks now: rings that close in on every hit, lights that run around the picture, sparks in a drop. Point at one to try it on your video, click to keep it.',
      steps: ['Play a clip with a script', 'Click the arrow beside Helper', 'Point at a look, click the one you like'], go: ['play', '.pb-more[data-for="pl-mark"]', 'The arrow opens the looks.'] },
    { id: 'blind', v: '1.146.0', pic: 'blind', title: 'A blind test for your scripts',
      line: 'Two scripts of one clip play as A and B, without their names. Swap as often as you like, say which felt better, and only then steamytoy tells you which was which.',
      steps: ['Play a clip with more than one script', 'Click the script’s name, like “Beat v41”', 'Blind test at the end of the list: Start'], go: ['play', '#np-kind', 'Click this name: the blind test is at the end of its list.'] },
    { id: 'pins', v: '1.197.0', pic: 'pins', title: 'Your favourite sliders always in view',
      line: 'Always reaching for the same three sliders? Pin them. They stay in view in their group, also when it’s closed, and each kind of script keeps its own.',
      steps: ['Open a clip in gen', 'Click the small pin beside a slider’s name', 'Click the pin again to send it back'], go: ['fun', null, 'Open a group in the sidebar: every name has a small pin beside it.'] },
    { id: 'swap', v: '1.82.0', pic: 'swap', title: 'Swap scripts while you watch',
      line: 'A clip with a handmade script and two Beats? The script’s name says which one plays. Click it and another one takes over at the same second, to compare. Go back to an old one whenever you like.',
      steps: ['Play a clip with more than one script', 'Click the script’s name, like “Beat v41”', 'Play another one, or just press V'], go: ['play', '#np-kind', 'This name says what plays. Click it to see the clip’s other scripts.'] },
    { id: 'libbar', v: '1.60.0', pic: 'libbar', title: 'steamylib finds things faster',
      line: 'Click a kind to see only those videos, type to search (it suggests kinds, tags and folders), and open the filters beside your videos, each with how many it leaves.',
      steps: ['Open the library', 'Click a kind under the bar, or press Ctrl + F', 'Filters opens them all beside your videos'], go: ['lib', '#lib-q', 'Type here, or click a kind under the bar.'] },
    { id: 'minilib', v: '1.78.0', pic: 'minilib', title: 'The vibe tab: just watch',
      line: 'Your videos big, with or without a script, and the library as a narrow list beside them: the next one is one click away. Making and changing scripts stays in gen.',
      steps: ['Click a video in the library or on home', 'Pick the next one on the right', 'Want a script? Make a script, beside its name'], go: ['play', '#fun-lib', 'This button folds the column away and brings it back.'] },
    { id: 'hearts', v: '1.35.0', ai: true, pic: 'hearts', title: 'Hearts on a reveal',
      line: 'When the AI sees the pussy revealed and it stays in view, small neon hearts come in from the edges of the picture and beat twice. Right on the frame, never on a blip.',
      steps: ['Play a video with a steamybeatscript', 'Click the arrow beside Helper', 'Effects, At the sides: Hearts'], go: ['play', '.pb-more[data-for="pl-mark"]', 'The arrow opens the window: Effects, At the sides, Hearts.'] },
    { id: 'hits', v: '1.30.2', pic: 'hits', title: 'Quick hits reach full strength',
      line: 'A vibrator needs a moment to spin up. Each quick hit of a script now stays up long enough that you feel it at its height. The beat stays.',
      steps: ['Play a video with a script in gen', 'Your toy feels the strong parts strongly', 'Turn it off in the toy settings next to the video'], go: ['fun', '#ft-full', 'Open a video first: the switch is in the toy settings next to it.'] },
    { id: 'clean', v: '1.28.0', pic: 'clean', title: 'Clean up a script in one click',
      line: 'Tiny wiggles and strokes off the beat go, the rhythm and the big moves stay. The old line waits as a ghost until you say Keep it.',
      steps: ['Open a video in edit', 'Drag over a part of the script', 'Press ✦ Clean this part'], go: ['edit', '#ed-clean-btn', 'Drag over a part of the script first, then press this.'] },
    { id: 'twin', v: '1.28.0', pic: 'twin', title: 'Sharper copies on one tile',
      line: 'A copy made in upscale sits on its original’s tile. The player switches between them at the same moment.',
      steps: ['Make a sharper copy in upscale', 'Find it on the original’s tile', 'Switch while it plays'], go: ['k4', '#k4-addcur', 'Add a video here and press Start.'] },
    { id: 'seen', v: '1.27.0', ai: true, pic: 'seen', title: 'Find what’s in your videos',
      line: 'The library can look through all your videos once, on your PC. Then filter by what’s shown, and right-click a video to play from there.',
      steps: ['Open the library', 'Open the filters', 'Press Look through my library'], go: ['lib', null, 'Open the filters in the library: What’s shown is at the bottom.'] },
    { id: 'fix', v: '1.25.0', pic: 'fix', title: 'Stroker scripts, on your vibrator',
      line: 'Found a great script, but it was made for strokers? Fix turns every stroke into vibration. Your file stays as it is.',
      steps: ['Open a video with a funscript', 'In gen pick Fix', 'Press Play and feel Before / After'], go: ['fix', '#fx-way', 'A stroker script, as vibration. Press Play.'] },
    { id: 'next', v: '1.129.0', pic: 'next', title: 'Playlists',
      line: 'vibe plays them one after the other, without a gap. In the library drag a clip onto a playlist, or right click it: Add to playlist.', go: ['play', '#pl-tabs', 'Playlist and All videos are the two tabs in vibe’s column.'] },
    { id: 'safe', v: '1.19.0', pic: 'safe', title: 'Your toy waits for you',
      line: 'A toy that connects while a video plays doesn’t start by itself. It waits until you press Play.', go: null },
];
// ---- KNOWN ISSUES: the most useful three from the release text's "Known issues", with every version (no private words)
const HM_ISSUES = [
    ['The Handy', 'isn’t found again after its connection ended. Hold its Action button to bring Bluetooth back.'],
    ['Hero', 'loses a beat bar that jumps to another place, because it looks like a break. Press The beats moved and show it the new spot.'],
    ['Some videos', 'play without sound: the ones with AC-3, DTS or TrueHD sound. Beat still hears them.'],
];

// ---- the live pictures: made of steamytoy's own pieces (the script strip from steamygen, the toy's level, censored tiles), moving.
// A made-up script that looks like Pro's: 8 hits a bar, strong in the drop, calm in the break.
const HM_BEAT = 230;
const hmRnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
const HM_SCRIPT = (() => { const o = []; for (let i = 0, t = 0; i < 400; i++, t += HM_BEAT) { const part = Math.floor(i / 32) % 3, top = part === 1 ? 92 + hmRnd() * 8 : part === 0 ? 55 + hmRnd() * 30 : 25 + hmRnd() * 20; o.push([t, 8 + hmRnd() * 10], [t + 70, top], [t + 140, 12 + hmRnd() * 14]); } return o; })();
const hmAt = (a, t) => { let lo = 0, hi = a.length - 1; if (t <= a[0][0]) return a[0][1]; if (t >= a[hi][0]) return a[hi][1]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m][0] <= t) lo = m; else hi = m; } const [t0, p0] = a[lo], [t1, p1] = a[hi]; return p0 + (p1 - p0) * (t - t0) / (t1 - t0); };
const hmHeld = a => { const o = []; let pk = 0, pt = 0; for (let t = 0; t < a[a.length - 1][0]; t += 10) { const r = hmAt(a, t); if (r >= pk) { pk = r; pt = t; } else if (t - pt > 150) pk = Math.max(r, pk - 5); o.push([t, pk]); } return o; };
const HM_HELD = hmHeld(HM_SCRIPT);
const hmMotor = (a, t) => { let m = 0; for (let x = t - 600; x <= t; x += 10) { const v = hmAt(a, x); m += (v - m) * (1 - Math.exp(-10 / (v > m ? 120 : 200))); } return m; };
const HM_WIG = (() => { const o = []; for (let t = 0; t < 400 * HM_BEAT; t += 60) o.push([t, 50 + 34 * Math.sin(t / 900) + (hmRnd() - .5) * 30]); return o; })();
const HM_SMOOTH = HM_WIG.map(([t]) => [t, 50 + 34 * Math.sin(t / 900)]);
const HM_STROKE = (() => { const o = []; for (let t = 0; t < 400 * HM_BEAT; t += HM_BEAT * 2) o.push([t, 10 + hmRnd() * 8], [t + HM_BEAT, 85 + hmRnd() * 12]); return o; })();
const HM_FIXED = hmHeld(HM_STROKE.map(([t, p], i) => [t, i % 2 ? Math.min(100, p) : 10]));
// (1.95.0) the four kinds of HM_LIVE.tag: deep and calm · the hand's quick, uneven strokes · the whole length · side to side
const HM_TAGS = [[700, 8, 92, 14], [290, 42, 96, 16], [430, 4, 98, 4], [900, 22, 74, 6]].map(([half, lo, hi, j], n) => { const o = []; for (let t = 0, i = 0; t < 400 * HM_BEAT; t += half, i++) o.push([t, i % 2 ? hi - Math.abs(Math.sin(i * 1.7 + n)) * j : lo + Math.abs(Math.sin(i * 2.3 + n)) * j]); return o; });
const HM_JOI = (() => { const o = []; let t = 0; const parts = [[600, 4000], [380, 4000], [0, 1800], [250, 4400]]; while (t < 400 * HM_BEAT) for (const [half, len] of parts) { const end = t + len; if (!half) { o.push([t, 10], [end, 10]); t = end; continue; } while (t < end) { o.push([t, 12], [t + half, 90]); t += half * 2; } } return o; })();
const HM_CLAP = HM_SCRIPT.map(([t, p]) => [t, p * .55]).concat([]).map(([t, p]) => [t, (Math.floor(t / 1840) % 2 === 1 && t % 1840 > 900 && t % 1840 < 980) ? 100 : p]);
/** one strip like steamygen's: the script around `now`, filled (vibrator), or a white line (stroker); a dotted ghost behind */
function hmStrip(el, data, now, span, kind = 'area', ghost) {
    if (!el) return;
    const W = 1000, x = t => (t - now + span / 2) / span * W, y = p => 10 + (100 - p) * .9;
    const pick = a => { const o = []; for (let t = now - span / 2 - 200; t <= now + span / 2 + 200; t += span / 250) o.push(`${x(t).toFixed(1)},${y(hmAt(a, t)).toFixed(1)}`); return o; };
    const pts = pick(data);
    let s = '';
    if (ghost) s += `<polyline class="hm-gh" points="${pick(ghost).join(' ')}"/>`;
    s += kind === 'area' ? `<polygon class="hm-ar" points="-10,100 ${pts.join(' ')} 1010,100"/><polyline class="hm-ed" points="${pts.join(' ')}"/>` : `<polyline class="hm-ps" points="${pts.join(' ')}"/>`;
    el.querySelector('svg').innerHTML = s;
}
const hmStripHTML = (extra = '') => `<div class="hm-strip"><svg viewBox="0 0 1000 100" preserveAspectRatio="none"></svg><div class="hm-top"><i>100 %</i></div><div class="hm-ph"></div>${extra}</div>`;
const hmMeterHTML = id => `<div class="hm-meter" data-m="${id}"><div class="hm-cells">${'<i></i>'.repeat(20)}</div><div><b>0 %</b> <span>felt</span></div></div>`;
function hmMeter(st, id, v) { const m = st.querySelector(`[data-m="${id}"]`); if (!m) return; m.querySelectorAll('i').forEach((c, i) => c.classList.toggle('on', i < Math.round(v / 5))); m.querySelector('b').textContent = Math.round(v) + ' %'; }
const hmTileBg = i => `linear-gradient(${40 + i * 37}deg, hsl(${(i * 47) % 360} 18% 32%), hsl(${(i * 47 + 40) % 360} 12% 14%))`;
const HM_LIVE = {
    // (1.198.0) three drawn hits: each line is drawn from left to right, then its points show
    ownshape: { html: () => `<div class="hm-looks hm-shapes">${[['My wave', 'M4 92 C30 88 44 20 70 14 S120 60 156 92'], ['Two taps', 'M4 92 L46 92 L50 12 L66 12 L70 70 L84 70 L88 30 L104 30 L110 92 L156 92'], ['Late one', 'M4 92 L30 80 L74 72 L84 12 L112 26 L156 92']].map(([n, d]) => `<div><svg viewBox="0 0 160 100"><path class="bt" d="M56 4 V96"/><path class="ln" pathLength="100" d="${d}"/></svg><b>${n}</b></div>`).join('')}</div>`,
        tick: (now, st) => st.querySelectorAll('.hm-shapes .ln').forEach((p, i) => { const t = Math.max(0, Math.min(1, (now % 6000 - i * 700) / 1500)); p.style.strokeDasharray = (t * 100).toFixed(1) + ' 101'; }) },
    // (1.190.0) three made-up styles, each with its helper playing and the two parts it can have
    onestyle: { html: () => `<div class="hm-looks hm-styles">${[['game', 'Hard drops', 'i-wave i-mark'], ['club', 'Slow burn', 'i-wave i-mark'], ['party', 'My Hero', 'i-wave i-mark']].map(([k, n, p]) => `<div><canvas data-l="${k}"></canvas><b>${n}</b><span>${['i-wave', 'i-mark'].map(i => `<i class="${p.includes(i) ? 'in' : ''}">${icon(i)}</i>`).join('')}</span></div>`).join('')}</div>`,
        tick: (now, st) => HFX.some([...st.querySelectorAll('.hm-styles canvas')].map(c => [c, HFX.LOOK[c.dataset.l].mix, [26, 40]]), now) },
    // (1.174.0) five seconds in a loop: the line wanders, left soft, right sharp, the mark's own line runs through it
    try5: { html: () => '<div class="hm-try"><div class="hm-tp"><b>steamytoy</b><b class="a">steamytoy</b><i></i><em>before</em><em class="r">after</em></div><div class="hm-tb"><u><span>5 s · 0:42</span><i></i></u></div></div>',
        tick: (now, st) => { const b = st.querySelector('.hm-try'); if (!b) return; b.style.setProperty('--x', (50 + 34 * Math.sin(now / 1500)).toFixed(1) + '%'); b.style.setProperty('--t', (now % 5000 / 50).toFixed(1) + '%'); } },
    // (1.166.0) one hit is picked, pulled up, then all the same ones follow
    grab: { html: () => '<div class="hm-lane hm-one"><span class="s-label">edit</span><div class="hm-strip hm-grab"><svg viewBox="0 0 1000 100" preserveAspectRatio="none"></svg><span class="hm-chip" style="left:30%;top:8px"></span></div></div>',
        tick: (now, st) => { const el = st.querySelector('.hm-grab'); if (!el) return; const t = now % 7000 / 1000, up = x => Math.max(0, Math.min(1, x)), one = up(t - 1), all = up((t - 3.4) * 2) * up((6.8 - t) * 5), me = one * up((6.8 - t) * 5), pts = [], dots = [];
            for (let i = 0; i < 8; i++) { const x = 20 + i * 122, h = 42 + 44 * (i === 3 ? me : i % 2 ? all : 0) + (i % 2 ? 0 : 18); [[x, 6], [x + 14, h], [x + 52, h * .45], [x + 88, 6]].forEach(([a, b]) => { pts.push(`${a},${(100 - b).toFixed(1)}`); dots.push(`<path d="M${a},${(100 - b).toFixed(1)}h.01" stroke="${i === 3 && t > .5 ? 'var(--acc)' : '#fff'}" stroke-width="8" stroke-linecap="square" vector-effect="non-scaling-stroke"/>`); }); }
            el.querySelector('svg').innerHTML = `<polyline class="hm-ps" points="${pts.join(' ')}"/>${dots.join('')}`; const c = el.querySelector('.hm-chip'), say = t < 2.2 ? 'pull it up' : t < 3.4 ? 'Change them too?' : '✓ all 4 changed'; if (c.textContent !== say) c.textContent = say; } },
    // (1.164.0) four of steamyhelper's looks, drawn by its own code on its own made-up picture
    looks: { html: () => `<div class="hm-looks">${['game', 'runway', 'club', 'party'].map(k => `<div><canvas data-l="${k}"></canvas><b>${HFX.LOOK[k].name}</b></div>`).join('')}</div>`,
        tick: (now, st) => HFX.some([...st.querySelectorAll('.hm-looks canvas')].map(c => [c, HFX.LOOK[c.dataset.l].mix, c.dataset.l === 'party' ? [60, 74] : [26, 40]]), now) },
    // (1.146.0) A and B take turns, then the answer
    blind: { html: () => `<div class="hm-blind"><div class="bl-split"><span class="bl-tag">blind</span><span class="bl-ab"><button class="reveal-btn" tabindex="-1">A</button><button class="reveal-btn" tabindex="-1">B</button></span><kbd class="bl-kbd">V</kbd></div><div class="hm-bl-say"></div></div>`,
        tick: (now, st) => { const k = Math.floor(now / 2000) % 5, b = st.querySelector('.hm-blind'); if (!b) return;
            b.querySelectorAll('.bl-ab .reveal-btn').forEach((x, i) => x.classList.toggle('on', k < 4 && i === k % 2));
            const say = k < 2 ? 'Which one feels better?' : k < 4 ? 'Swap as often as you like' : 'You picked B · it was the Beat'; const s = b.querySelector('.hm-bl-say'); if (s.textContent !== say) s.textContent = say; } },
    // (1.82.0) the list of a clip's scripts as under the video: another one plays every few seconds, the line above is its own
    pins: { html: () => `<div class="hm-pins"><div class="hm-pinh">${PIN_SVG}<b>How strong</b><em>0</em></div>${['Range', 'Dynamics', 'Toy strength', 'Peaks'].map(n => `<div class="hm-pinr"><span>${n}</span>${PIN_SVG}<b></b><i><u></u></i></div>`).join('')}</div>`,
        tick: (now, st) => { const b = st.querySelector('.hm-pins'); if (!b) return; const k = Math.floor(now / 1600) % 4; b.querySelector('em').textContent = k;
            b.querySelectorAll('.hm-pinr').forEach((r, i) => { const on = [2, 0, 3].indexOf(i), up = on >= 0 && on < k, v = Math.round(50 + 45 * Math.sin(now / 1300 + i * 1.7)); r.classList.toggle('up', up); r.style.order = up ? on + 1 : i + 10; r.querySelector('b').textContent = v + ' %'; r.querySelector('u').style.width = v + '%'; }); b.style.setProperty('--n', k); } },
    swap: { html: () => `<div class="hm-swap">${hmStripHTML()}${[['classic', 'Beat · 3 Dec · slow one', 'for vibrators · exported'], ['classic', 'Beat · 1 Dec', 'for vibrators · exported'], ['fun', 'Funscript', 'handmade']].map(([k, t, s]) => vrRow(k, t, s, '▶ play', { still: true })).join('')}</div>`,
        tick: (now, st) => { const k = Math.floor(now / 3200) % 3, b = st.querySelector('.hm-swap'); if (!b) return; b.style.setProperty('--acc', vrCol(['classic', 'classic', 'fun'][k])); b.querySelectorAll('.vr-r').forEach((r, i) => { r.classList.toggle('on', i === k); r.querySelector('em').textContent = i === k ? '▶ playing' : '▶ play'; }); hmStrip(b.querySelector('.hm-strip'), [HM_SCRIPT, HM_HELD, HM_CLAP][k], now, 4000); } },
    minilib: { html: () => `<div class="hm-ml mlib">${lib.filter(r => !r.hidden).slice(0, 5).map(r => mlRow(r)).join('') || '<p class="ml-none">Your videos show here once the library has some.</p>'}</div>`, tick: () => {} },
    hearts: { html: () => '<div class="hm-hearts"><div class="hm-tbox"><canvas></canvas></div></div>', tick: (now, st) => { const c = st.querySelector('.hm-tbox canvas'); if (c) HFX.some([[c, { hearts: 1 }, [12, 24]]], now); } },
    hits: { html: () => `<div class="hm-lane"><span class="s-label">before</span>${hmStripHTML()}${hmMeterHTML('a')}</div><div class="hm-lane"><span class="s-label">now</span>${hmStripHTML()}${hmMeterHTML('b')}</div>`,
        tick: (now, st) => { const [a, b] = st.querySelectorAll('.hm-strip'); hmStrip(a, HM_SCRIPT, now, 4000); hmStrip(b, HM_HELD, now, 4000); hmMeter(st, 'a', hmMotor(HM_SCRIPT, now)); hmMeter(st, 'b', hmMotor(HM_HELD, now)); } },
    clean: { html: () => `<div class="hm-lane hm-one"><span class="s-label">steamyedit</span>${hmStripHTML('<div class="hm-sel"></div><span class="hm-chip" style="left:30%;top:8px">✦ Clean this part</span>')}</div>`,
        tick: (now, st) => { const k = Math.sin(now / 1400) > 0; hmStrip(st.querySelector('.hm-strip'), k ? HM_SMOOTH : HM_WIG, 30000, 9000, 'area', k ? HM_WIG : null); st.querySelector('.hm-chip').textContent = k ? '✓ Keep it' : '✦ Clean this part'; } },
    fix: { html: () => `<div class="hm-lane"><span class="s-label">stroker</span>${hmStripHTML()}<span class="dim">the file you found</span></div><div class="hm-lane"><span class="s-label">vibrator</span>${hmStripHTML()}<span class="dim">made by Fix</span></div>`,
        tick: (now, st) => { const [a, b] = st.querySelectorAll('.hm-strip'); hmStrip(a, HM_STROKE, now, 5000, 'pos'); hmStrip(b, HM_FIXED, now, 5000); } },
    twin: { html: () => `<div class="hm-4k"><div class="hm-tile hm-tile-big"><i style="background:${hmTileBg(3)}"></i><span class="hm-res">1080p</span></div><div class="hm-4k-r"><div class="s-seg hm-sw"><button class="on">Original</button><button>Sharper</button></div><span class="dim">one tile, two versions – the script works for both</span></div></div>`,
        tick: (now, st) => { const on = Math.floor(now / 1800) % 2; st.querySelector('.hm-res').textContent = on ? '2160p' : '1080p'; st.querySelector('.hm-tile-big i').style.filter = on ? 'blur(6px)' : 'blur(16px)'; st.querySelectorAll('.hm-sw button').forEach((b, i) => b.classList.toggle('on', i === on)); } },
    libbar: { html: () => `<div class="hm-fchips"><span class="hm-sq">⌕ <b></b></span><span class="on">Funscript 214</span><span>steamybeatscript 96</span><span>No script yet 58</span></div><div class="hm-tiles">${Array.from({ length: 12 }, (_, i) => `<div class="hm-tile" data-i="${i}"><i style="background:${hmTileBg(i + 2)}"></i><small>${['0:12', '1:03', '0:47', '2:10', '0:31', '1:22'][i % 6]}</small></div>`).join('')}</div>`,
        tick: (now, st) => { const k = Math.floor(now / 1800) % 3, w = 'dance'; st.querySelector('.hm-sq b').textContent = w.slice(0, Math.floor((now % 5400) / 450)); st.querySelectorAll('.hm-fchips span:not(.hm-sq)').forEach((c, i) => c.classList.toggle('on', i === k)); st.querySelectorAll('.hm-tiles .hm-tile').forEach(t => t.classList.toggle('out', ((+t.dataset.i * 5 + k * 4) % 6) < 2)); } },
    seen: { html: () => `<div class="hm-fchips"><span class="s-label">What’s shown</span><span class="on">breasts</span><span>ass</span><span>oral</span></div><div class="hm-tiles">${Array.from({ length: 12 }, (_, i) => `<div class="hm-tile" data-i="${i}"><i style="background:${hmTileBg(i)}"></i><small>${['0:12', '1:03', '0:47', '2:10', '0:31', '1:22'][i % 6]}</small></div>`).join('')}</div>`,
        tick: (now, st) => { const k = Math.floor(now / 1600) % 3; st.querySelectorAll('.hm-fchips span:not(.s-label)').forEach((c, i) => c.classList.toggle('on', i === k)); st.querySelectorAll('.hm-tiles .hm-tile').forEach(t => t.classList.toggle('out', ((+t.dataset.i * 7 + k * 3) % 5) < 2)); } },
    next: { html: () => `<div class="hm-next"><span class="hm-pill">≡ up next <b>3</b></span>${[0, 1, 2, 3].map(i => `<div class="hm-nx" data-i="${i}"><span class="hm-th"><i style="background:${hmTileBg(i + 5)}"></i></span><span class="hm-nl"><span class="hm-bar2"><i></i></span></span></div>`).join('')}</div>`,
        tick: (now, st) => { const f = (now / 5000) % 1, k = Math.floor(now / 5000); st.querySelectorAll('.hm-nx').forEach((r, i) => { r.style.order = (i - k % 4 + 4) % 4; r.classList.toggle('on', (i - k % 4 + 4) % 4 === 0); r.querySelector('.hm-bar2 i').style.width = (i - k % 4 + 4) % 4 === 0 ? (f * 100) + '%' : '0'; }); } },
    safe: { html: () => `<div class="hm-lane hm-one"><span class="s-label">your toy</span>${hmStripHTML('<span class="hm-chip hm-wait" style="right:12px;top:10px">connected · waits for Play</span>')}${hmMeterHTML('c')}</div>`,
        tick: (now, st) => { const cyc = now % 7000, on = cyc > 3500; hmStrip(st.querySelector('.hm-strip'), on ? HM_HELD : HM_SCRIPT.map(([t]) => [t, 0]), now, 4000); const c = st.querySelector('.hm-wait'); c.textContent = on ? '▶ playing' : 'connected · waits for Play'; hmMeter(st, 'c', on ? hmMotor(HM_HELD, now) : 0); } },
};

let hmCur = 0, hmBuilt = false, hmShown = [], hmT0 = performance.now(), hmRaf = 0, hmSideT = 0;
const hmSeenIds = () => { try { return JSON.parse(localStorage.getItem('st-home-seen') || 'null'); } catch (_) { return null; } };
const hmSeenSave = ids => { try { localStorage.setItem('st-home-seen', JSON.stringify([...new Set(ids)])); } catch (_) {} };
// the tabs' dots have their own list: a story's dot stays until you open its tab, also after steamyhome showed it
const hmTabSeen = () => { try { return JSON.parse(localStorage.getItem('st-home-tabseen') || '[]'); } catch (_) { return []; } };
const hmTabSeenSave = ids => { try { localStorage.setItem('st-home-tabseen', JSON.stringify([...new Set(ids)])); } catch (_) {} };
/** the stories this steamytoy shows: the AI's only when it's here and not hidden; newest first */
const hmList = () => HM_STORIES.filter(s => !s.ai || (aiOk() && !aiHidden())).sort((a, b) => cmpVer(b.v, a.v));
/** NEW: a story you haven't seen on steamyhome yet. A brand-new user has seen them all: for them nothing is "new" */
function hmIsNew(s) { const seen = hmSeenIds(); return Array.isArray(seen) && !seen.includes(s.id); }
const hmShort = v => String(v).split('.').slice(0, 2).join('.');
const hmTab = { fun: 'gen', edit: 'edit', k4: 'upscale', lib: 'library', fix: 'gen', vibe: 'home', play: 'vibe', export: 'export' };

// 1.49.0 "Tonight" (Fable's mockup steamyhome-tonight.html, the user: "now that is sexy" · shapes: "Keep the shape"): a wall of your
// favourites with Tonight's pick, a row of the most played, the right column, and What's new as one slim line at the bottom. The
// stories, the keys and the known issues open from that line (#hm-pop). Every tile keeps its video's shape (2 : 1 to 1 : 2).
let hmNone = null, hmPick = null, hmPop = '', hmAr = new Map(), hmLayT = 0, hmRO = null, hmPrev = { t: 0, el: null };
const hmMostWhen = () => { try { return localStorage.getItem('st-home-most') === 'month' ? 'month' : 'all'; } catch (_) { return 'all'; } };
const hmVids = () => lib.filter(r => !r.hidden && !(typeof upPairs === 'function' && upPairs().hide.has(r.id)));
/** a video's shape from its picture (loaded once; 16 : 9 until then), held between 1 : 2 and 2 : 1 */
function hmArOf(r) {
    const p = r.thumb_path; if (!p) return 16 / 9;
    if (!hmAr.has(p)) {
        hmAr.set(p, 0); const im = new Image();
        im.onload = () => { hmAr.set(p, im.naturalWidth / im.naturalHeight || 16 / 9); clearTimeout(hmLayT); hmLayT = setTimeout(hmLay, 60); };
        im.onerror = () => hmAr.set(p, 16 / 9); im.src = fileSrc(p);
    }
    return Math.max(.5, Math.min(2, hmAr.get(p) || 16 / 9));
}
const hmKindOf = r => r.script_path || r.auto ? heatKind(r) : '';
const hmLen = r => r.duration > 0 ? fmt(r.duration) : '';
/** one tile: its picture (covered in censored mode with the look you picked, 1.199.0), the kind's colour line at the bottom */
function hmTile(r, w, h, cls, inner) {
    // (1.76.2) a picture that nearly fits fills its tile; one that would lose more than a quarter shows whole, on its own blur
    const ar = r.thumb_path && hmAr.get(r.thumb_path) || w / h, fit = Math.max(ar / (w / h), w / h / ar) > 1.34;
    const src = fileSrc(r.thumb_path), k = hmKindOf(r), cz = czHas('pictures') ? ';--czf:' + czFor(w, h).replace(/"/g, '') : '', pic = r.thumb_path ? `${fit ? `<img class="hm-bg" src="${src}" alt="" draggable="false">` : ''}<img src="${src}" alt="" draggable="false">` : '';
    return `<div class="hm-t${fit ? ' hm-fit' : ''} ${cls}" tabindex="0" role="button" data-hm-v="${r.id}" style="width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;--r:${(r.id * 67) % 360}deg${cz}">${pic}${inner}${k ? `<i class="hm-heat" style="background:rgb(${HEAT[k].join()})"></i>` : ''}</div>`;
}
/** justified rows: every row one height, the tiles as wide as their shape; 1–3 rows, whichever shows the most picture */
function hmJustify(items, W, H, gap = 12) {
    let best = null;
    for (let k = 1; k <= Math.min(3, items.length); k++) {
        const ars = items.map(hmArOf), tot = ars.reduce((a, b) => a + b, 0), rows = []; let i = 0;
        for (let r = 0; r < k; r++) { const row = [], want = tot / k; let s = 0; while (i < items.length && (row.length === 0 || r === k - 1 || s + ars[i] / 2 <= want)) { row.push(i); s += ars[i]; i++; } rows.push(row); }
        let hs = rows.map(row => (W - gap * (row.length - 1)) / row.reduce((a, j) => a + ars[j], 0));
        const sum = hs.reduce((a, b) => a + b, 0), room = H - gap * (k - 1); if (sum > room) hs = hs.map(h => h * room / sum);
        const score = rows.reduce((a, row, r) => a + hs[r] * hs[r] * row.reduce((b, j) => b + ars[j], 0), 0);
        if (!best || score > best.score) best = { score, rows: rows.map((row, r) => ({ h: hs[r], items: row.map(j => [items[j], ars[j]]) })) };
    }
    return best ? best.rows : [];
}
function hmWall() {
    const el = $('#hm-wall'); if (!el || !el.clientWidth) return;
    const all = hmVids(), favs = all.filter(r => r.fav), fresh = [...all].sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, 13), list = favs.length ? favs : fresh;
    // 1.72.0 (A2 as drawn): the headline is "tonight" and says where the path starts; the wall is your favourites (the newest
    // while there are none) – the pick and a 2 × 2 beside it, in a narrow window the pick with three under it
    const hd = `<b class="hm-shout">tonight</b><span>pick a clip and enjoy it</span><button class="s-btn hm-path" data-hm-act="lib">Pick a clip in the library →</button>`;
    // 1.93.0 (the user: "it should just be a normal static background with a text in the middle and link to library")
    hmNone = !all.length;
    if (hmNone && !libLoaded) { hmSet('#hm-wall', '<div class="hm-none"><b>Reading your library</b><p>Tonight’s pick shows here in a moment.</p></div>'); return; }   // (1.179.0)
    if (hmNone) { hmSet('#hm-wall', `<div class="hm-none"><b>${lib.length ? 'No videos to show' : 'No videos yet'}</b><p>${lib.length ? 'All of them are hidden. A filter in the library shows them.' : 'Add a folder in the library, and tonight’s pick shows here.'}</p><button class="s-btn s-btn-primary" data-hm-act="lib">Open the library</button></div>`); return; }
    if (!list.some(r => r.id === hmPick)) hmPick = list[Math.floor(Math.random() * list.length)].id;
    const W = el.clientWidth, H = el.clientHeight - 54, gap = 12, narrow = W < 760;
    const pick = list.find(r => r.id === hmPick), rest0 = list.filter(r => r !== pick).sort((a, b) => (b.last_played || 0) - (a.last_played || 0) || (b.plays || 0) - (a.plays || 0)).slice(0, narrow ? 3 : 12);
    // (1.76.2) only a few favourites: the newest clips fill the rest of the wall
    const rest = narrow ? rest0 : [...rest0, ...fresh.filter(r => r !== pick && !rest0.includes(r))].slice(0, 12);
    if (narrow) {
        // the pick as wide as the page, three tiles in one row under it
        const rowH = rest.length ? Math.max(90, Math.min(160, H * .28)) : 0, ph = H - (rest.length ? rowH + gap : 0), tw = (W - gap * (rest.length - 1)) / Math.max(1, rest.length);
        const k = hmKindOf(pick), meta = [k ? ML_WORD[k] : 'no script yet', hmLen(pick), pick.plays ? `played ${pick.plays}×` : 'not played yet'].filter(Boolean).join(' · ');
        const pickH = hmTile(pick, W, ph, 'hm-pick', `<span class="hm-tag">${favs.length ? '♥ ' : ''}Tonight’s pick</span>${pick.fav ? '<span class="hm-hrt">♥</span>' : ''}
            <div class="hm-nm"><span class="cz">${esc(pick.name)}</span><small>${esc(meta)}</small></div>
            <div class="hm-play"><button class="hm-btn" data-hm-play="${pick.id}">▶ Play</button>${list.length > 1 ? '<button class="hm-btn g" data-hm-act="another">Another one</button>' : ''}</div>`);
        const restH = rest.map(r => hmTile(r, tw, rowH, '', `${r.fav ? '<span class="hm-hrt">♥</span>' : ''}<div class="hm-nm"><span class="cz">${esc(r.name)}</span><small>${hmLen(r)}</small></div>`)).join('');
        hmSet('#hm-wall', `<div class="hm-whd">${hd}</div><div class="hm-wb col" style="height:${H}px">${pickH}${rest.length ? `<div class="hm-wr">${restH}</div>` : ''}</div>`);
        return;
    }
    // the pick as tall as the wall, in its own shape (28 to 62 % of the width); the others beside it in two rows as wide as the
    // room. (1.76.2) a row takes as many clips as fill it in their own shapes: two wide ones, or four upright ones
    const par = hmArOf(pick);
    const pw = rest.length ? Math.max(W * .28, Math.min(W * .62, H * par)) : Math.min(W, H * par);
    const left = [...rest];
    /** the next clips that fill a row of this shape, in their own shapes; one that doesn't fit waits for the next row */
    const fill = want => {
        const its = []; let s = 0;
        while (left.length) {
            const off = r => Math.abs(Math.log((s + hmArOf(r)) / want));
            const i = its.length ? left.reduce((b, r, j) => off(r) < off(left[b]) - .001 ? j : b, 0) : 0;
            if (its.length && off(left[i]) >= Math.abs(Math.log(s / want))) break;
            s += hmArOf(left[i]); its.push(...left.splice(i, 1));
        }
        return its;
    };
    /** a row's width shared by its clips' shapes */
    const share = (its, width, h) => { const ars = its.map(hmArOf), sum = ars.reduce((a, b) => a + b, 0), room = width - gap * (its.length - 1); return { h, items: its.map((r, j) => [r, room * ars[j] / sum / h]) }; };
    // a wide pick isn't as tall as the wall: a row of clips fills the room under it
    const low = rest.length > 3 && H - pw / par - gap >= 110, ph = low ? pw / par : H, underH = H - ph - gap;
    const under = low ? fill(pw / underH) : [];
    const k = hmKindOf(pick), meta = [k ? ML_WORD[k] : 'no script yet', hmLen(pick), pick.plays ? `played ${pick.plays}×` : 'not played yet'].filter(Boolean).join(' · ');
    const pickH = hmTile(pick, pw, ph, 'hm-pick' + (pw < 260 ? ' slim' : ''), `<span class="hm-tag">${favs.length ? '♥ ' : ''}Tonight’s pick</span>${pick.fav ? '<span class="hm-hrt">♥</span>' : ''}
        <div class="hm-nm"><span class="cz">${esc(pick.name)}</span><small>${esc(meta)}</small></div>
        <div class="hm-play"><button class="hm-btn" data-hm-play="${pick.id}">▶ Play</button>${list.length > 1 ? '<button class="hm-btn g" data-hm-act="another">Another one</button>' : ''}</div>`);
    const more = left.length, nr = more > 2 ? 2 : more, rh = nr ? (H - gap * (nr - 1)) / nr : 0, rows = [];
    for (let i = 0; i < nr && left.length; i++) {
        rows.push(share(fill((W - pw - gap) / rh), W - pw - gap, rh));
    }
    const rowH = row => `<div class="hm-wr">${row.items.map(([r, ar]) => hmTile(r, row.h * ar, row.h, '', `${r.fav ? '<span class="hm-hrt">♥</span>' : ''}<div class="hm-nm"><span class="cz">${esc(r.name)}</span><small>${hmLen(r)}</small></div>`)).join('')}</div>`, restH = rows.map(rowH).join('');
    hmSet('#hm-wall', `<div class="hm-whd">${hd}</div><div class="hm-wb" style="height:${H}px"><div class="hm-pickw" style="width:${pw.toFixed(1)}px">${pickH}${under.length ? rowH(share(under, pw, underH)) : ''}</div>${rows.length ? `<div class="hm-wrs">${restH}</div>` : ''}</div>`);
    hmSharp(pick);
}
/** (1.76.2) the pick is as tall as the page, its saved picture isn't: a sharper one from the video itself takes its place */
let hmBig = { key: '', url: '', busy: false };
async function hmSharp(r) {
    if (!r?.video_path || !r.thumb_path) return;
    const put = () => { const e = $('#hm-wall .hm-pick'); if (hmBig.url && e && +e.dataset.hmV === r.id) e.querySelectorAll('img:not(.hm-bg)').forEach(i => { if (i.src !== hmBig.url) i.src = hmBig.url; }); };
    if (hmBig.key === r.key) { put(); return; }
    if (hmBig.busy || !video().paused) return;
    hmBig.busy = true;
    const url = await grabFrame(r.video_path, r, 1920).catch(() => null);
    hmBig = { key: r.key, url: url || '', busy: false };
    put();
    const now = lib.find(x => x.id === hmPick); if (now && now.key !== r.key && $('#v-home')?.classList.contains('on')) hmSharp(now);
}
/** a picture was made again: the wall lays itself out with its real shape */
function hmThumbNew(r) { if ($(`#v-home [data-hm-v="${r.id}"]`)) { clearTimeout(hmLayT); hmLayT = setTimeout(hmLay, 60); } }
/** most played: one row of six with big rank numbers; this month = played in the last 30 days (by how often all time) */
function hmMost() {
    const el = $('#hm-most'); if (!el) return;
    const when = hmMostWhen(), since = Date.now() / 1000 - 30 * 86400;
    let top = hmVids().filter(r => r.plays > 0 && (when === 'all' || (r.last_played || 0) >= since)).sort((a, b) => b.plays - a.plays || (b.last_played || 0) - (a.last_played || 0)).slice(0, 6);
    const hd = `<div class="hm-hd"><span class="s-label">Most played</span><span class="hm-sw">${[['month', 'this month'], ['all', 'all time']].map(([v, t]) => `<button class="${when === v ? 'on' : ''}" data-hm-most="${v}">${t}</button>`).join('<i>·</i>')}</span></div>`;
    const W = el.clientWidth - 36, H = 120;   // (the row is as tall as its tiles: they keep their shape, so six wide videos make a low row)
    let html = '', tileH = 60;
    if (!top.length) html = `<div class="hm-empty dim">${when === 'month' ? 'Nothing played in the last 30 days.' : 'The videos you play most come here.'}</div>`;
    else {
        // 1.72.0 (the bug at 1100 wide: the tiles lay on top of their rank numbers): only as many ranks as fit at a height you
        // can still see – a narrow row shows 4, 3 or 2 instead of squeezing six
        const num = 40, gap = 12, fitH = n => { const a = top.slice(0, n).map(r => Math.max(.75, hmArOf(r))); return (W - n * num - gap * (n - 1)) / a.reduce((x, y) => x + y, 0); };
        let n = top.length; while (n > 1 && fitH(n) < 64) n--;
        top = top.slice(0, n);
        const ars = top.map(r => Math.max(.75, hmArOf(r)));
        const h = Math.max(40, Math.min(H, fitH(n))); tileH = h;
        html = top.map((r, i) => `<div class="hm-rki${i === 0 ? ' one' : ''}"><span class="hm-n">${i + 1}</span>${hmTile(r, h * ars[i], h, '', `<span class="hm-cnt">${r.plays}×</span>`)}</div>`).join('');
    }
    el.style.height = Math.round(tileH + 60) + 'px';
    hmSet('#hm-most', hd + `<div class="hm-rk" id="hm-rk">${html}</div>`);
}
function hmLay() { if (!$('#v-home')?.classList.contains('on')) return; hmWall(); hmMost(); }
/** the slim line at the bottom: the newest story (the first one you haven't seen), Show me, and the three popups */
function hmNews() {
    const all = hmList(), s = all.find(hmIsNew) || all[0];
    // (1.56.2) the newest news comes from What's new (its headline, or its first line), with its tab; the picture stories
    // (Everything new) only fill in when whatsnew.js is missing. Before, it showed 1.36's story long after newer updates.
    const w = typeof wnList === 'function' ? (wnList().find(e => e.head) || wnList()[0]) : null;   // the newest big news (a small fix doesn't push it away)
    const wt = w && (w.head ? [w.head.title, w.head.hi].filter(Boolean).join(' ') : w.items[0]), wtab = w && (w.head?.tab ?? w.tab ?? w.tabs?.[0]);
    const line = w ? `<span class="s-label">New in ${esc(hmShort(w.v))}</span><b class="hm-nt" data-hm-wn="1">${esc(wt)}</b><span class="dim">${wtab ? esc(wnTabName(wtab)) : ''}</span>${wtab ? `<button class="s-btn" data-hm-tab="${esc(wtab)}">Show me</button>` : ''}`
        : s ? `<span class="s-label">New in ${esc(hmShort(s.v))}</span><b class="hm-nt" data-hm-story="${s.id}">${esc(s.title)}</b><span class="dim">${hmTab[s.go?.[0]] || ''}</span>${s.go ? `<button class="s-btn" data-hm-go="${s.id}">Show me</button>` : ''}` : '';
    // (1.71.0, A2) the drafts that wait in steamyexport, on the same line
    const nd = typeof exAll !== 'undefined' ? exAll.filter(d => d.video && !d.exported).length : 0;
    hmSet('#hm-news', `${line}
        <span class="grow"></span>${nd ? `<span class="hm-drafts">${nd} draft${nd === 1 ? '' : 's'} wait${nd === 1 ? 's' : ''} in export</span><button class="s-btn" data-hm-tab="export"><span class="hm-dn">${nd} draft${nd === 1 ? '' : 's'} · </span>export →</button>` : ''}<span class="hm-more"><button class="hm-link" data-hm-pop="new">everything new</button><i>·</i><button class="hm-link" data-hm-pop="keys">keys</button><i>·</i><button class="hm-link" data-hm-pop="issues">known issues · ${HM_ISSUES.length}</button><i>·</i><button class="hm-link" data-link="discord" data-tip="Questions, ideas, bugs: talk to steamycorner on the Discord">discord</button></span>`);
    if (s && !w) hmShown = [...new Set([...hmShown, s.id])];
}
/** the popup over the page: the stories with their live pictures, the keys, or the known issues */
function hmOpen(which) {
    hmPop = hmPop === which ? '' : which;
    const box = $('#hm-pop'); if (!box) return;
    box.classList.toggle('hidden', !hmPop); box.dataset.p = hmPop;
    $$('#hm-news [data-hm-pop]').forEach(b => b.classList.toggle('on', b.dataset.hmPop === hmPop));
    if (hmPop === 'new') hmStories();
    if (hmPop === 'keys') $('#hm-keys').innerHTML = `<div class="hm-hd"><span class="s-label">Handy keys</span><span class="dim">in the player</span></div>` + hmKeys().map(([t, k]) => `<div class="hm-kr"><span>${t}</span><span>${k}</span></div>`).join('');
    if (hmPop === 'issues') $('#hm-issues').innerHTML = `<div class="hm-hd"><span class="s-label">Known issues</span><span class="dim">${esc(hmShort(appVersion()))}</span></div>` + HM_ISSUES.map(([b, t]) => `<div class="hm-is"><b>${esc(b)}</b> ${esc(t)}</div>`).join('');
}
function hmStories() {
    const all = hmList(); if (hmCur >= all.length) hmCur = 0;
    let lastV = '';
    $('#hm-list').innerHTML = `<div class="hm-hd"><span class="s-label">What’s new</span><span class="dim">newest first</span></div>` + all.map((s, i) => {
        const v = hmShort(s.v), h = v !== lastV ? `<span class="hm-v">${lastV = v}</span>` : '';
        return h + `<button class="hm-li${i === hmCur ? ' on' : ''}" data-hm-i="${i}"><span>${esc(s.title)}${hmIsNew(s) ? '<span class="hm-new">NEW</span>' : ''}</span><span class="dim">${hmTab[s.go?.[0]] || ''}</span></button>`;
    }).join('');
    $$('#hm-list [data-hm-i]').forEach(b => b.onclick = () => { hmCur = +b.dataset.hmI; hmStories(); });
    hmStory(all[hmCur], all.length);
    hmShown = [...new Set([...hmShown, all[hmCur]?.id].filter(Boolean))];
}
/** (1.121.0, feedback 005 point 01, the user: "When steamytoy is starting, the window looks like this for a second. This needs to be cleaner.")
 *  home's page waits, unseen, until the library is here, then fades in already filled (at the latest after 2.5 s) */
function hmShowIn() {
    const h = document.documentElement; if (h.classList.contains('hm-in')) return;
    try { if ($('#v-home')?.classList.contains('on')) renderHome(); } catch (e) { console.warn('home', e); }
    requestAnimationFrame(() => h.classList.add('hm-in'));
}
setTimeout(hmShowIn, 2500);
function renderHome() {
    const box = $('#v-home'); if (!box) return;
    if (!Array.isArray(hmSeenIds())) { const first = (S.welcome || 0) < WELCOME_VERSION; hmSeenSave(first ? HM_STORIES.map(s => s.id) : []); if (first) hmTabSeenSave(HM_STORIES.map(s => s.id)); }   // (first start: nothing is new)
    if (!box.dataset.bound) {
        box.dataset.bound = 1;
        if (typeof bindHmToy === 'function') bindHmToy();
        box.addEventListener('click', e => {
            const t = e.target.closest('[data-hm-play],[data-hm-act],[data-hm-most],[data-hm-pop],[data-hm-go],[data-hm-story],[data-hm-wn],[data-hm-tab],[data-hm-v],.hm-pop-x'); if (!t) { if (hmPop && !e.target.closest('#hm-pop')) hmOpen(hmPop); return; }
            if (t.dataset.hmPlay) openVideo({ id: +t.dataset.hmPlay, autoplay: true });
            else if (t.dataset.hmAct === 'another') { const l = hmVids().filter(r => r.fav), list = l.length ? l : hmVids(); const o = list.filter(r => r.id !== hmPick); if (o.length) hmPick = o[Math.floor(Math.random() * o.length)].id; hmWall(); }
            else if (t.dataset.hmAct) hmAct(t.dataset.hmAct);
            else if (t.dataset.hmMost) { try { localStorage.setItem('st-home-most', t.dataset.hmMost); } catch (_) {} hmMost(); }
            else if (t.dataset.hmPop) hmOpen(t.dataset.hmPop);
            else if (t.classList.contains('hm-pop-x')) hmOpen(hmPop);
            else if (t.dataset.hmWn) openWhatsNew();   // (1.56.2) the news line's title opens What's new
            else if (t.dataset.hmTab) t.dataset.hmTab === 'settings' ? openSettings() : show(t.dataset.hmTab);
            else if (t.dataset.hmGo) hmGo(HM_STORIES.find(x => x.id === t.dataset.hmGo));
            else if (t.dataset.hmStory) { const i = hmList().findIndex(s => s.id === t.dataset.hmStory); if (i >= 0) hmCur = i; hmPop = ''; hmOpen('new'); }
            else if (t.dataset.hmV) openVideo({ id: +t.dataset.hmV });
        });
        // (1.185.0: Esc from anywhere, like every other popup; before only with something in it clicked)
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && hmPop && $('#hm-pop')?.getClientRects().length && !document.querySelector('.modal.on, #ask-pop.on')) { e.stopPropagation(); hmOpen(hmPop); } }, true);
        box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.hm-t')) { e.preventDefault(); openVideo({ id: +e.target.dataset.hmV }); } else if (e.key === 'Escape' && hmPop) { e.stopPropagation(); hmOpen(hmPop); } });
        // pointing at a tile plays it silently after a moment (not in censored mode)
        box.addEventListener('mouseover', e => {
            const t = e.target.closest?.('.hm-t'); if (t === hmPrev.el) return;
            hmPrevEnd(); if (!t || czHas('pictures')) return;
            hmPrev.el = t; hmPrev.t = setTimeout(() => {
                const r = lib.find(x => x.id === +t.dataset.hmV); if (!r?.video_path || hmPrev.el !== t) return;
                const v = document.createElement('video'); v.className = 'hm-prev'; v.muted = true; v.loop = true; v.playsInline = true; v.src = fileSrc(r.video_path);
                v.addEventListener('loadedmetadata', () => { v.currentTime = (v.duration || 0) * .3; v.play().catch(() => {}); }, { once: true });
                t.append(v);
            }, 450);
        });
        box.addEventListener('mouseleave', hmPrevEnd);
        hmRO = new ResizeObserver(() => { clearTimeout(hmLayT); hmLayT = setTimeout(hmLay, 80); }); hmRO.observe($('#hm-wall')); hmRO.observe($('#hm-most'));
    }
    hmLay(); hmNews(); if (hmPop === 'new') hmStories();
    renderHomeSide();
    hmBuilt = true; hmDots(); hmLoop();
}
function hmPrevEnd() { clearTimeout(hmPrev.t); hmPrev.el?.querySelector('.hm-prev')?.remove(); hmPrev.el = null; }
const hmKbd = k => k.split(/\+(?=.)/).map(x => `<span class="s-kbd">${esc(x)}</span>`).join('');
function hmKeys() {
    const stop = (S.stop_keys || []).map(k => k === 'Esc Esc' ? '<span class="s-kbd">Esc</span><span class="s-kbd">Esc</span>' : hmKbd(k)).join(' <span class="dim">or</span> ');
    return [['Stop everything', stop || '<span class="s-kbd">Esc</span><span class="s-kbd">Esc</span>'], ['Play · pause', hmKbd('Space')], ['5 s back · on', '<span class="s-kbd">←</span><span class="s-kbd">→</span>'],
        ['Next part of the song', hmKbd('N')], ['Timing −10 · +10 ms', '<span class="s-kbd">,</span><span class="s-kbd">.</span>'], ['Censored mode', hmKbd('Ctrl+D')], ["Rest (hold) · I'm close · Finish (hold)", `${hmKbd('Z')} ${hmKbd('E')} ${hmKbd('X')}`], ['Intensity −10 · +10 %', `${hmKbd('-')}${hmKbd('=')}`],
        ...(localStorage.getItem('st-fb-desk') ? [['Feedback picture', `${fbKey() ? hmKbd(fbKey()) + ' <span class="dim">or</span> ' : ''} ${hmKbd('Ctrl+Shift+F')}`]] : [])];   // (1.40.1, only where the feedback desk answered)
}
/** the one story in the middle: the live picture, the words, three steps, Show me, ‹ › */
function hmStory(s, n) {
    if (!s) { $('#hm-stage').innerHTML = ''; $('#hm-tx').innerHTML = ''; return; }
    const live = HM_LIVE[s.pic];
    $('#hm-stage').innerHTML = (live ? live.html() : '');
    $('#hm-stage').dataset.pic = s.pic;
    $('#hm-tx').innerHTML = `<span class="s-label hm-meta">${hmIsNew(s) ? '<span class="hm-new">NEW</span>' : ''}New in ${esc(hmShort(s.v))}${hmTab[s.go?.[0]] ? ' · ' + hmTab[s.go[0]] : ''}</span>
        <h2>${esc(s.title)}</h2><p>${esc(s.line)}</p>
        ${s.steps ? `<div class="hm-steps">${s.steps.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>` : ''}
        <div class="hm-btns">${s.go ? `<button class="s-btn s-btn-primary" data-hm-go="${s.id}">Show me</button>` : ''}${n > 1 ? `<button class="s-btn s-btn-ghost hm-flip" data-hm-flip="-1" aria-label="The story before">‹</button><button class="s-btn s-btn-ghost hm-flip" data-hm-flip="1" aria-label="The next story">›</button>` : ''}
        <span class="grow"></span><button class="s-btn s-btn-ghost" id="hm-all">Everything new in ${esc(hmShort(appVersion()))}</button></div>`;
    $$('#hm-tx [data-hm-go]').forEach(b => b.onclick = () => hmGo(HM_STORIES.find(x => x.id === b.dataset.hmGo)));
    $$('#hm-tx [data-hm-flip]').forEach(b => b.onclick = () => { hmCur = (hmCur + +b.dataset.hmFlip + n) % n; hmStories(); });
    const allBtn = $('#hm-all'); if (allBtn) allBtn.onclick = () => openWhatsNew();
}
/** the moving picture: only while steamyhome is on the screen */
function hmLoop() {
    if (hmRaf) return;
    const step = () => {
        hmRaf = 0;
        const box = $('#v-home'); if (!box?.classList.contains('on')) return;
        if (document.hidden) { hmRaf = setTimeout(step, 1000); return; }
        const st = hmPop === 'new' ? $('#hm-stage') : null, live = HM_LIVE[st?.dataset.pic];
        if (live && !matchMedia('(prefers-reduced-motion: reduce)').matches) try { live.tick(performance.now() - hmT0 + 12000, st); } catch (e) { console.error(e); }
        if (performance.now() - hmSideT > 1000) renderHomeSide();
        hmRaf = live ? requestAnimationFrame(step) : setTimeout(step, 250);   // (1.183.2, TODO 231)
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { const st = $('#hm-stage'), live = HM_LIVE[st?.dataset.pic]; if (live) try { live.tick(20000, st); } catch (_) {} }
    hmRaf = requestAnimationFrame(step);
}
/** the right column, from your own steamytoy: get going, your toy, making scripts, pick up again, numbers (every second while it's shown) */
function renderHomeSide() {
    hmSideT = performance.now();
    if (hmNone !== null && hmNone !== !hmVids().length) hmLay();   // (the first folder came in, or the last one went, while home is open)
    const conn = toy?.state === 'connected', t = toy?.toy, everToy = Object.keys(S.toys || {}).length > 0;
    const none = lib.filter(r => !r.hidden && !r.script_path && !r.auto).length, withScript = lib.filter(r => !r.hidden && (r.script_path || r.auto)).length;
    const steps = [[conn || everToy, 'Connect your toy', conn ? esc(shortName(t.name)) : everToy ? 'it connects again when it’s on' : 'Turn it on, steamytoy finds it', 'toy', 'Connect'],
        [lib.length > 0, 'Add your videos', lib.length ? `${lib.length.toLocaleString()} video${lib.length === 1 ? '' : 's'}` : 'Pick a folder, nothing is moved', 'add', 'Add'],
        !lib.length ? [false, 'Make scripts', 'when your videos are in', '', ''] : [!none, none ? `Make scripts for ${none.toLocaleString()} video${none === 1 ? '' : 's'}` : 'Every video has a script', none ? 'the queue in the library, also overnight' : 'new ones get theirs in the queue', 'make', 'Open the queue']];
    const done = steps.filter(s => s[0]).length;
    // 1.72.0 (A2 as drawn: no third column): Get going shows where most played is, until its steps are done or you have played
    // something – then most played takes its place for good
    const going = done < steps.length && !lib.some(r => r.plays > 0);
    $('#hm-going')?.classList.toggle('hidden', !going); $('#hm-most')?.classList.toggle('hidden', going);
    hmSet('#hm-going', !going ? '' : `<div class="hm-hd"><span class="s-label">Get going</span><span class="dim">${done} of ${steps.length}</span></div><div class="hm-gos">` + steps.map(([ok, b, s, act, btn], i) =>
        `<div class="hm-go${ok ? ' done' : ''}"><span class="hm-mark">${ok ? '✓' : i + 1}</span><span class="hm-gt"><b>${b}</b><small>${s}</small></span>${ok || !btn ? '' : `<button class="s-btn" data-hm-act="${act}">${btn}</button>`}</div>`).join('') + '</div>');
    if (typeof hmToyCol === 'function') hmToyCol();   // (1.70.0 A2: the toy is the left column)
    // pick up again: one card – the picture, the time left, Play on
    const half = lib.filter(r => typeof halfWatched === 'function' && halfWatched(r)).sort((a, b) => b.last_played - a.last_played).slice(0, 1);
    hmSet('#hm-recent', `<div class="hm-hd"><span class="s-label">Pick up again</span><span class="dim">where you stopped</span></div>` + (half.length ? half.map(r =>
        `<button class="hm-rc" data-hm-act="last:${r.id}"><span class="hm-th" style="--r:${(r.id * 67) % 360}deg">${r.thumb_path ? `<img src="${fileSrc(r.thumb_path)}" alt="">` : ''}<span class="hm-bar2"><i style="width:${Math.round(r.last_pos / r.duration * 100)}%"></i></span></span><span class="hm-rl"><span class="cz">${esc(r.name)}</span><small class="dim">${fmt(Math.max(0, r.duration - r.last_pos))} left</small><span class="hm-rp">▶ Play on</span></span></button>`).join('')
        : '<div class="hm-empty dim">A video you stop halfway waits here.</div>'));
    // (1.49.0: the clicks are one listener on the page, in renderHome)
}
/** only touch the page when something changed (so a hover or a click isn't lost every second) */
function hmSet(sel, html) { const el = $(sel); if (el && el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; } }
function hmAct(a) {
    if (a === 'toy') show('connect');
    else if (a === 'vibe') show('vibe');   // (1.70.0 A2: play without a video)
    else if (a === 'buzz') $('#a-test')?.click();
    else if (a === 'add') openSettings('lib', '#set-addf', 'Add the folder with your videos.');
    else if (a.startsWith('last:')) openVideo({ id: +a.slice(5), autoplay: true });
    else if (a === 'make') { show('lib'); if (typeof lqToggle === 'function') lqToggle(true); }
    else show('lib');
}
/** "Show me": the tab, then the button glows for a few seconds with a line under it */
async function hmGo(s) {
    if (!s?.go) return;
    const [tab, sel, tip] = s.go;
    if (hmPop) hmOpen(hmPop);
    // (1.49.0, known issue "Show me can only light up a button that's on the screen"): steamygen's buttons need a video – open the last one
    // you played (paused, nothing starts) so the button is there
    if ((tab === 'fun' && sel || tab === 'edit') && !cur) {   // (1.166.0: edit needs one too)
        const r = hmVids().filter(x => x.script_path || x.auto).sort((a, b) => (b.last_played || 0) - (a.last_played || 0))[0];
        if (r) { await openVideo({ id: r.id, stay: true }); for (let i = 0; i < 20 && !cur; i++) await new Promise(f => setTimeout(f, 150)); }
    }
    if (tab) show(tab);
    setTimeout(() => hmSpot(sel, tip), 160);
}
function hmSpot(sel, tip) {
    $$('.hm-spot').forEach(e => e.classList.remove('hm-spot')); $('#hm-tip')?.remove();
    const el = sel && $(sel);
    if (el && typeof ftReveal === 'function') ftReveal(el);   // (1.32.0: steamygen's sidebar has tabs – go there first)
    if (!el || !el.offsetParent) { if (tip) toast(tip, 6000); return; }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    el.classList.add('hm-spot');
    if (tip) {
        const r = el.getBoundingClientRect(), t = document.createElement('div');
        t.id = 'hm-tip'; t.className = 'hm-tip'; t.textContent = tip;
        t.style.left = Math.max(8, Math.min(innerWidth - 300, r.left)) + 'px'; t.style.top = (r.bottom + 12 > innerHeight - 60 ? r.top - 52 : r.bottom + 12) + 'px';
        document.body.append(t);
    }
    setTimeout(() => { el.classList.remove('hm-spot'); $('#hm-tip')?.remove(); }, 5000);
}
/** a pink dot on tabs with a new story you haven't opened yet, at most two */
function hmDots() {
    const seen = hmTabSeen(), tabs = [...new Set(hmList().filter(s => s.go?.[0] && !seen.includes(s.id)).map(s => s.go[0]))].slice(0, 2);
    $$('.tab').forEach(b => b.classList.toggle('hm-dot', tabs.includes(b.dataset.view)));
}
/** a tab was opened: its new stories count as seen; leaving steamyhome marks what it showed as seen */
function hmLeft(from, to) {
    if (from === 'home' && to !== 'home' && typeof htLend === 'function') htLend('');   // (1.72.0: Sound and Keys go back to steamyvibe's page)
    if (!hmBuilt || from === to) return;
    if (from === 'home') { hmPrevEnd(); hmSeenSave([...(hmSeenIds() || []), ...hmShown]); hmShown = []; }
    hmTabSeenSave([...hmTabSeen(), ...HM_STORIES.filter(s => s.go?.[0] === to).map(s => s.id)]);
    hmDots();
}
/** which tab steamytoy opens on (Settings → Look → steamytoy opens on): 'home' (also '', never chosen), 'lib', 'last'
 *  (1.36.0, the user: "steamyvibe should become the starting page again" – before, '' was steamyhome) */
function homeStartView() {
    const w = S.playback?.start_on || '';
    if (w === 'last') { try { const v = localStorage.getItem('st-last-tab'); if (v && $(`.tab[data-view="${v}"]`)) return v; } catch (_) {} return 'home'; }
    return ['lib', 'home'].includes(w) ? w : 'home';   // (1.70.0: steamyvibe is no tab any more – it's on steamyhome)
}
const HOME_STARTS = [['home', 'home'], ['lib', 'library'], ['last', 'The last tab']];
function homeStartSet() {
    const el = $('#set-start'); if (!el) return;
    el.innerHTML = HOME_STARTS.map(([v, n]) => `<button data-v="${v}" class="${(S.playback.start_on || 'home') === v ? 'on' : ''}">${n}</button>`).join('');
    el.querySelectorAll('button').forEach(b => b.onclick = () => { S.playback.start_on = b.dataset.v; save(); homeStartSet(); });
}
