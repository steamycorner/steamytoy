'use strict';
// 1.79.0 (the user: "the steam. holy shit is that cool" · "only durring an AI gen. And in steamy CI style") – soft steam in steamygen's player
// while Pro makes a script, behind the number. It gets steamier the further Pro is. Light on purpose, Pro needs the graphics card: small
// grids, 20 pictures a second, nothing at all while the window is away or another tab is open, and it gives way by itself when the card is
// too busy. No WebGL2, a lost context or Windows' fewer animations: the running light as before, never an error.
// 1.81.1 (the user: "Let the steam also appear sloooooooooooooowly on pause screens. Make sure the steam respects the currently active accent
// color."): the same steam in slow motion while a video is paused (gen and vibe, also in fullscreen), in the colour of the script that plays.
// The fluid's steps and shaders come from WebGL Fluid Simulation, Copyright (c) 2017 Pavel Dobryakov, MIT License (see licenses.txt).
const STEAM = { fps: 20, sh: 96, dh: 256, h: 480, iters: 12, on: true, frames: 0, slow: 0,
    blur: 26,   // (1.206.2, the user: "make it also blur a background") how soft the video behind Hero's dark red gets, px
    fill: 2.4, thick: .8, smooth: 60, calm: 30,   // before Hero reads: the picture is gone after about (s) · its slow motion · pictures a second while it rolls in · and after
    wait: 2000, rise: 22, speed: .5, most: 600 };   // paused: starts after (ms) · full after (s) · slow motion · rests after (s), nobody's there
let stm = null, stmNo = false;   // the running one · not on this PC (no WebGL2, or the context got lost)

const STEAM_VS = `#version 300 es
in vec2 a; out vec2 v; void main(){ v = a*.5+.5; gl_Position = vec4(a,0.,1.); }`;
const STEAM_HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 v; out vec4 o; uniform vec2 px; uniform float asp;
vec4 at(sampler2D s, float x, float y){ return texture(s, v + vec2(x,y)*px); }
`;
const STEAM_FS = {
    adv: `uniform sampler2D V, S; uniform float dt, dis, cool; uniform vec2 vp; void main(){ vec2 c = v - dt*texture(V,v).xy*vp; o = texture(S,c)/(1.+vec4(dis,dis+cool,dis,dis)*dt); }`,
    curl: `uniform sampler2D V; void main(){ o = vec4(.5*(at(V,1.,0.).y-at(V,-1.,0.).y-at(V,0.,1.).x+at(V,0.,-1.).x)); }`,
    vort: `uniform sampler2D V, C, D; uniform float dt, k, lift; void main(){
        vec2 f = .5*vec2(abs(at(C,0.,1.).x)-abs(at(C,0.,-1.).x), abs(at(C,1.,0.).x)-abs(at(C,-1.,0.).x));
        f /= length(f)+1e-4; f *= k*texture(C,v).x; f.y *= -1.; f.y += lift*min(texture(D,v).r,1.5);
        o = vec4(clamp(texture(V,v).xy + f*dt, -300., 300.), 0., 1.); }`,
    div: `uniform sampler2D V; void main(){ vec2 c = texture(V,v).xy; float L=at(V,-1.,0.).x,R=at(V,1.,0.).x,T=at(V,0.,1.).y,B=at(V,0.,-1.).y;
        if(v.x-px.x<0.)L=-c.x; if(v.x+px.x>1.)R=-c.x; if(v.y-px.y<0.)B=-c.y; o = vec4(.5*(R-L+T-B)); }`,
    prs: `uniform sampler2D Q, D; void main(){ o = vec4((at(Q,-1.,0.).x+at(Q,1.,0.).x+at(Q,0.,1.).x+at(Q,0.,-1.).x-texture(D,v).x)*.25); }`,
    grad: `uniform sampler2D Q, V; void main(){ o = vec4(texture(V,v).xy-vec2(at(Q,1.,0.).x-at(Q,-1.,0.).x, at(Q,0.,1.).x-at(Q,0.,-1.).x),0.,1.); }`,
    splat: `uniform sampler2D S; uniform vec2 c; uniform vec4 col; uniform float r; void main(){ vec2 p = v-c; p.x *= asp; o = texture(S,v)+exp(-dot(p,p)/r)*col; }`,
    // amber and warm at the bottom, violet-pink on top; thinner around the number
    show: `uniform sampler2D D; uniform float amt, heat, rest, veil, time; uniform vec3 tint;
        float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y); }
        void main(){
        vec4 q = texture(D,v); float d = q.r, w = clamp(q.g/max(d,.02),0.,1.);
        float b = 0.; for(int i=0;i<12;i++){ float n = float(i)*2.4, r = 2.+float(i)*1.15; b += at(D,cos(n)*r,sin(n)*r).r; } d = mix(d, b/12., .72);
        float g = at(D,0.,-9.).r+at(D,4.,-6.).r+at(D,-4.,-6.).r - at(D,0.,9.).r-at(D,4.,6.).r-at(D,-4.,6.).r; g /= 3.;
        float lit = clamp(.55 + g*.42 + pow(1.-v.y, 1.5)*.22, .2, 1.25);
        vec3 cold = mix(vec3(.23,.09,.36), vec3(.93,.46,.91), clamp(lit*.62,0.,1.));
        vec3 warm = mix(vec3(.50,.14,.22), vec3(1.,.74,.36), clamp(lit*.8,0.,1.));
        cold = mix(cold, tint*mix(.20, .80, clamp(lit*.62,0.,1.)), rest); warm = mix(warm, mix(tint*.5, mix(tint, vec3(1.), .30), clamp(lit*.8,0.,1.)), rest);   // paused: only the accent, dark to light
        vec3 c = mix(cold, warm, smoothstep(.22,.95, w)*.85);
        float a = 1.-exp(-d*.85);
        vec2 m = (v-vec2(.5,.515))*vec2(asp,1.); a *= mix(.42,1.,smoothstep(.10,.36,length(m*vec2(.72,1.15))));
        a *= amt; vec3 glow = mix(vec3(1.,.5,.22), tint, rest)*exp(-v.y*7.)*.22*heat*amt;
        o = vec4(c*a*lit*.85 + glow, a*.72);
        // 1.189.2: a dark red matte over the video while Hero reads. 1.191.0 (the user: "have a animated noise gradient when it comes up"): it eats its way in as a
        // drifting noise gradient with soft edges, a little brighter there (its grain nearly gone, the user: "noise is very ... noisy?"); the video behind it stays a hint of moving shadows
        if (veil > 0.) { vec2 q = v*vec2(asp,1.)*2.4; float grain = hash(gl_FragCoord.xy + fract(time)*61.) - .5;
            q += .55*vec2(noise(q*1.3 + time*.12) - .5, noise(q*1.3 + 7.7 - time*.10) - .5); mat2 R = mat2(.80,.60,-.60,.80); vec2 q2 = R*q*2.03 + 3.1, q3 = R*q2*2.01 + 5.7;   // (bent and turned, or the noise shows its squares)
            float n = .54*noise(R*q + vec2(time*.16, -time*.24)) + .30*noise(q2 + vec2(-time*.30, time*.12)) + .16*noise(q3 + time*.4);
            float e = veil*2.25 - .3 - v.y*.80 - n*.70 + grain*.025, up = smoothstep(0., .45, e), rim = up*(1.-up)*4.;
            float k = 1.-exp(-d*1.15), done = smoothstep(.55, 1., veil);
            // (1.193.0, the user: "The background dark red needs to get much darker") the steam covered the dark ground nearly everywhere: it's a dark one now, nearly black between its clouds
            float c = clamp(mix(n*1.25 - .2, .10 + k*(.22 + lit*.62) + (n-.5)*.62, done*.85), 0., 1.);
            vec3 fog = mix(tint*.025, tint*.40, pow(c, 2.6)) + tint*rim*.22 + grain*.016*tint + glow*.25*done;
            o = mix(o, vec4(clamp(fog, 0., .92), .97 + (n-.5)*.04), up); } }`   // (1.191.1: .90 let bright pictures through),
};
/** the fluid on a canvas: warm air rises from five vents below. Throws if the card can't */
function steamFluid(cv, asp) {
    const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('no WebGL2');
    gl.getExtension('OES_texture_float_linear'); gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const P = {};
    for (const k in STEAM_FS) {
        const p = gl.createProgram(), u = {};
        for (const [t, s] of [[gl.VERTEX_SHADER, STEAM_VS], [gl.FRAGMENT_SHADER, STEAM_HEAD + STEAM_FS[k]]]) {
            const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
            if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) || 'shader');
            gl.attachShader(p, h);
        }
        gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
        P[k] = { p, u };
    }
    const tex = (w, h) => {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no float textures');
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        return { t, f, w, h };
    };
    const two = (w, h) => ({ a: tex(w, h), b: tex(w, h), swap() { [this.a, this.b] = [this.b, this.a]; } });
    const SH = STEAM.sh, SW = Math.round(SH * asp), DH = STEAM.dh, DW = Math.round(DH * asp);
    const vel = two(SW, SH), prs = two(SW, SH), dye = two(DW, DH), div = tex(SW, SH), curl = tex(SW, SH);
    // the mockup's numbers are for its own grids (128 and 331 high): speeds and the blur's reach scale with them
    const g = SH / 128, sp = [1 / SW, 1 / SH], dp = [1 / 331 / asp, 1 / 331];
    const run = (k, t, set) => {
        gl.useProgram(P[k].p); const u = P[k].u; let n = 0; set.asp = asp;
        for (const q in set) {
            const x = set[q]; if (!u[q]) continue;
            if (x && x.t) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, x.t); gl.uniform1i(u[q], n++); }
            else if (Array.isArray(x)) gl['uniform' + x.length + 'fv'](u[q], x); else gl.uniform1f(u[q], x);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : cv.width, t ? t.h : cv.height); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const put = (d, c, col, r) => { run('splat', d.b, { S: d.a, c, col, r }); d.swap(); };
    const vents = [.10, .27, .5, .73, .90].map((x, i) => ({ x, f: .23 + i * .07, p: i * 2.1 }));
    return {
        gl,
        step(dt, s) {
            const on = s.end ? 0 : .30 + .70 * s.pc;
            for (const q of vents) {
                const puff = Math.pow(.5 + .5 * Math.sin(s.t * q.f * 6.28 + q.p), 2), x = q.x + .05 * Math.sin(s.t * .31 + q.p * 3);
                put(dye, [x, -.015], [on * dt * (.9 + 2 * puff), on * dt * (.9 + 2 * puff), 0, 0], .007 + .008 * puff);
                put(vel, [x, 0], [Math.sin(s.t * .7 + q.p * 5) * 60 * g * dt, on * 130 * g * puff * dt, 0, 0], .006);
            }
            // (1.191.1, the user: "it doesnt nearrrllyy enough, probably just needs more smoke") before Hero reads it steams everywhere, not only from below
            if (s.veil) for (let i = 0; i < 7; i++) {
                const x = .5 + .62 * Math.sin(s.t * (.10 + i * .013) + i * 2.4) * Math.cos(s.t * .07 + i * 1.1), y = .16 + .13 * i + .07 * Math.sin(s.t * .17 + i * 1.7), b = .55 + .45 * Math.sin(s.t * (.5 + i * .07) + i * 1.3);
                put(dye, [x, y], [1.5 * b * dt, .5 * b * dt, 0, 0], .045 + .03 * b); put(vel, [x, y], [Math.cos(s.t * .23 + i * 2) * 34 * g * dt, 22 * g * b * dt, 0, 0], .016);
            }
            if (s.end) put(vel, [.5, .25], [0, 260 * g * dt, 0, 0], .12);
            if (s.dx || s.dy) { put(vel, [s.x, s.y], [s.dx * 2600 * g, s.dy * 2600 * g, 0, 0], .004); put(dye, [s.x, s.y], [.02, .004, 0, 0], .002); s.dx = s.dy = 0; }
            run('curl', curl, { V: vel.a, px: sp });
            run('vort', vel.b, { V: vel.a, C: curl, D: dye.a, px: sp, dt, k: 5, lift: 26 * g }); vel.swap();
            run('div', div, { V: vel.a, px: sp });
            for (let i = 0; i < STEAM.iters; i++) { run('prs', prs.b, { Q: prs.a, D: div, px: sp }); prs.swap(); }
            run('grad', vel.b, { Q: prs.a, V: vel.a, px: sp }); vel.swap();
            run('adv', vel.b, { V: vel.a, S: vel.a, vp: sp, dt, dis: .35, cool: 0 }); vel.swap();
            run('adv', dye.b, { V: vel.a, S: dye.a, vp: sp, dt, dis: s.end ? 1.1 : .15, cool: .55 }); dye.swap();
        },
        draw(s) { run('show', null, { D: dye.a, px: dp, amt: .78 * (s.amt ?? 1), heat: s.end ? 0 : .4 + .6 * s.pc, rest: s.tint ? 1 : 0, veil: s.veil ? s.amt : 0, time: s.t % 600, tint: s.tint || [1, 1, 1] }); },
    };
}

/** is a script being made for the clip in steamygen's player right now (its Make, or the queue on this very clip)?
 *  (1.109.2, the user: "where did the steam go?" – it was Pro's only; Beat takes a minute since it watches the video) */
const steamWant = () => STEAM.on && !stmNo && !inVibe && $('#v-fun')?.classList.contains('on') && !!makingKind()
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
/** is this the pause screen of a clip you were watching? (not while the cards ask, a script is made or the card works on something) */
let stmSince = 0, stmRested = false;   // paused since · it was there long enough, until the next play
const steamPaused = () => STEAM.on && !stmNo && !!cur && $('#v-fun')?.classList.contains('on') && !!video()?.paused && !$('#bigpause').classList.contains('hidden')
    && $('#bigpause').getClientRects().length > 0 && $('#gpick').classList.contains('hidden') && !auFlow && !lqRun && !k4Run && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function steamRest() {
    if (!steamPaused()) { stmSince = 0; if (!video()?.paused) stmRested = false; return false; }
    stmSince ||= Date.now();
    return !stmRested && Date.now() - stmSince >= STEAM.wait;
}
/** 1.189.2 (TODO 272, the user: "the pause steam where it steams so much that you cant see 99% of the video"): Hero reads, and nothing of the video is given away */
const steamVeil = () => STEAM.on && !stmNo && !!cur && !inVibe && $('#v-fun')?.classList.contains('on') && !!hdEl?._reads?.() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
/** the matte is all the way up: now the video may move behind it */
const steamCovers = () => !!stm?.veil && !stm.bye && stm.s.amt > .97;
/** waits until the matte is up (or there is none: no WebGL2, fewer animations, a hidden window), 6 s at the most; `off` = never mind */
async function steamClosed(off) { const t = Date.now(); while (!off() && steamVeil() && stm?.veil && !steamCovers() && !document.hidden && Date.now() - t < 6000) await new Promise(r => setTimeout(r, 50)); }
/** the accent that's on right now, as three numbers for the card */
function steamTint() {
    const p = steamTint.el ||= Object.assign(document.createElement('i'), { style: 'display:none;color:var(--acc)' }); if (!p.isConnected) $('#stage').append(p);
    const g = steamTint.g ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    g.fillStyle = getComputedStyle(p).color; g.fillRect(0, 0, 1, 1);   // (the accent is a mix, only a canvas says it as red, green, blue)
    return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x / 255);
}
/** on, off or fading out, after everything that could change it (playLock, the number, the tabs) */
function steamSync() {
    const want = steamWant(), veil = steamVeil();
    if (veil) { if (stm && (!stm.veil || stm.bye)) steamStop(); if (!stm) steamStart(true, true); return; }
    if (stm?.rest) {   // the pause screen's: gone in a blink when it plays again, at once when Pro starts
        if (want) steamStop(); else { if ((stm.veil || !steamRest()) && !stm.bye) { const x = stm; x.bye = true; x.cv.classList.add('bye'); setTimeout(() => { if (stm === x) steamStop(); }, 650); } return; }
    }
    if (!want && !stm) { if (steamRest()) steamStart(true); return; }
    if (want && !stm) steamStart();
    else if (want && stm.s.end) { stm.s.end = 0; $('#stage').classList.add('steamy'); }   // (another one right after)
    else if (!want && stm && !stm.s.end) {
        // done: it fades out over the clip. Cancelled, failed, another tab: away at once
        if (stm.pc >= 90 && !cur?.makeCancel && !inVibe && $('#v-fun').classList.contains('on') && cur?.script) { stm.s.end = .001; $('#stage').classList.remove('steamy'); stm.cv.classList.add('bye'); }
        else steamStop();
    }
}
function steamStart(rest = false, veil = false) {
    const st = $('#stage'), r = st?.getBoundingClientRect(); if (!r?.width || !r.height) return;
    const asp = clamp(r.width / r.height, .5, 3), cv = document.createElement('canvas');
    cv.className = 'stage-steam' + (rest ? ' rest' : ''); cv.setAttribute('aria-hidden', 'true'); cv.height = STEAM.h; cv.width = Math.round(STEAM.h * asp);
    let f;
    try { f = steamFluid(cv, asp); } catch (e) { stmNo = true; console.info('steam: not on this PC –', e?.message || e); return; }
    cv.addEventListener('webglcontextlost', () => { if (stm?.cv === cv) { stmNo = true; steamStop(); } });
    st.querySelector('.stage-run').after(cv); if (!rest) st.classList.add('steamy');
    const pc = veil ? 100 : rest ? 45 : parseInt($('#stage-busy-pc').textContent) || 0;   // (back from another tab: as thick as it was)
    stm = { cv, f, pc, rest, veil, late: 0, at: 0, timer: 0, s: { t: Math.random() * 60, pc: veil ? 1 : rest ? 0 : pc / 100, veil, on: 0, ...(rest ? { amt: 0 } : {}), tint: steamTint(), end: 0, x: 0, y: 0, dx: 0, dy: 0 }, move: null };
    let mx = null, my = null;   // (a mouse through the steam moves it)
    stm.move = e => {
        const b = st.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = 1 - (e.clientY - b.top) / b.height, s = stm?.s; if (!s) return;
        if (mx != null) { s.dx += clamp(x - mx, -.06, .06); s.dy += clamp(y - my, -.06, .06); }
        s.x = mx = x; s.y = my = y;
    };
    st.addEventListener('pointermove', stm.move, { passive: true });
    STEAM.frames = STEAM.slow = 0;
    steamNext();
}
function steamStop() {
    const x = stm; if (!x) return; stm = null;
    clearTimeout(x.timer); $('#stage').classList.remove('steamy'); $('#stage').removeEventListener('pointermove', x.move);
    x.cv.remove(); try { x.f.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {}   // (its graphics memory, given back now)
}
// a timer and then one picture: nothing wakes up in between, and a hidden window gets none (requestAnimationFrame rests there)
function steamNext() { const x = stm; if (x) x.timer = setTimeout(() => requestAnimationFrame(now => { if (stm === x) steamTick(now); }), 1000 / (!x.veil ? STEAM.fps : x.s.amt < 1 ? STEAM.smooth : STEAM.calm) - (x.veil && x.s.amt < 1 ? 9 : 4)); }
function steamTick(now) {
    const x = stm, s = x.s, gap = x.at ? (now - x.at) / 1000 : 1 / STEAM.fps; x.at = now;
    if (document.hidden) { steamNext(); return; }
    // the card has no room: under 8 pictures a second for a while – leave it to Pro (the running light comes back)
    if (gap < 2) { x.late = clamp(x.late + (gap > .125 ? 1 : -.5), 0, 40); if (gap > .125) STEAM.slow++; if (x.late >= 40 && !x.veil) { STEAM.gaveUp = true; stmNo = true; steamStop(); return; } }
    const real = Math.min(gap, .066), dt = x.rest ? real * (x.veil ? STEAM.thick : STEAM.speed) : real; s.t += dt; s.pc += (x.pc / 100 - s.pc) * Math.min(1, dt * (x.rest ? .12 : .8));
    // slowly over to another colour (1.110.0, the user: "the steam glow is still a bit yellow, but thats not the color for beat": it was Pro's
    // amber while a script is made, now always the colour that's on)
    if (STEAM.frames % 10 === 0) x.to = steamTint(); if (x.to) s.tint = s.tint.map((v, i) => v + (x.to[i] - v) * Math.min(1, real * 1.5));
    if (x.rest) {   // slowly in
        s.on += real; const k = clamp(s.on / STEAM.rise, 0, 1);
        // (1.191.1, the user: "it is very laggy at the start … cause the AI is taking over the pc, so let it run before the Ai takes over": it rolls in at once and
        // smoothly, and Hero starts reading when it has covered everything (`steamClosed`). 1.191.0 went by the first 30 % of the clip)
        if (x.veil) s.amt = Math.min(1, s.amt + Math.min(real / STEAM.fill, Math.max(1 - s.amt, .08) * real * 3));
        else s.amt = k * k * (3 - 2 * k);
        if (x.veil) { const b = Math.round(Math.min(1, s.amt * 1.6) * STEAM.blur); if (b !== x.blur) { x.blur = b; x.cv.style.backdropFilter = b ? `blur(${b}px)` : ''; } }   // (soft before it's covered: it comes up faster than the red)
        if (!x.veil && s.on > STEAM.most) { stmRested = true; steamSync(); }
    }
    if (s.end && (s.end += dt) > 2.6) { steamStop(); return; }
    try { if (x.veil && s.amt < .3) { s.t += .05; x.f.step(.05, s); } x.f.step(dt, s); x.f.draw(s); STEAM.frames++; } catch (e) { stmNo = true; steamStop(); return; }
    steamNext();
}
