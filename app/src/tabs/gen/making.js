'use strict';
/* 03 gen – the path (1.171.0, TODO 215, the user's pick A in mockup/while a script is made (2026-12-23): "the user needs to know what is
   happening. we have so much space on the sidebar while it does the script"). While a script is made the sidebar says what happens now and why,
   how long it still takes, every step with what it found, what goes into the script and what stays as it is. Everything here is real: a number
   that isn't known isn't shown. A new way to make a script (Body) = its steps in MK_STEP and its line in mkStart. */
let mkC = null;   // { c, toy, also, hero, items, now, p, pc, f: what was found }
const MK_KIND = { drop: 1, 'build-up': .75, groove: .55, pump: .42, calm: .28, break: .12 };
const mkT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, mkN = (n, w) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;
const mkPart = p => { const d = mkC.dur || (mkC.c === cur && video().duration) || 0; return mkC.p != null && d ? `${mkT(p * d)} of ${mkT(d)}` : ''; };
/** what the sound says: the tempo and how many drops */
function mkHeard() {
    const m = mkC.f.map, t = (m?.tempos || []).map(x => Math.round(x[2])).filter(x => x > 0), lo = Math.min(...t), hi = Math.max(...t), d = (m?.sections || []).filter(s => s[0] === 'drop').length;
    if (!mkC.f.heard) return 'done'; if (!t.length) return 'no steady beat, so it follows the sound';
    return (hi - lo > 3 ? `${lo} to ${hi} BPM` : `${t[0]} BPM`) + (d ? ` · ${mkN(d, 'drop')}` : '');
}
const mkSaw = () => { const { cuts, hot } = mkC.f; return cuts == null ? '' : `${mkN(cuts, 'cut')} · ${hot ? mkN(hot, 'hot moment') : 'no hot moments yet'}`; };
// each step: its name · while it runs · why · what it says while it waits, runs and when it's done
const MK_STEP = {
    read: ['Read the sound', 'Reading the sound', 'for the beat and the song’s parts', () => '', p => p < 1 ? mkPart(p) : 'finding the beat', mkHeard],
    look: ['Watch the video', 'Watching the video', 'so the hot moments hit harder', () => 'so the hot moments hit harder', p => [mkPart(p), mkSaw()].filter(Boolean).join(' · '), () => mkC.f.saw === false ? 'it couldn’t be watched, so the song leads' : mkSaw().replace(' yet', '')],
    dot: ['Read the beat bar', 'Reading the beat bar', 'every frame, at your arrow', () => 'every frame, at your arrow', mkPart, () => mkC.f.dots == null ? 'done' : mkN(mkC.f.dots, 'beat')],
    write: [t => `Write it for your ${t}`, t => `Writing it for your ${t}`, 'every hit where it belongs', () => mkC.hero ? 'one hit for every beat in the bar' : `in ${mkC.style}, ${mkC.range}`, () => 'putting every hit in its place', () => mkC.f.hits == null ? 'done' : mkN(mkC.f.hits, mkC.toy === 'stroke' ? 'stroke' : 'hit')],
    also: [t => `Then the one for your ${t}`, '', '', () => 'right after, quickly: nothing is read twice', () => '', () => ''],
    save: ['Save it as a draft', 'Saving it as a draft', 'nothing beside your video changes', () => 'then it’s ready to play', () => 'one moment', () => 'done'],
};
const mkW = (k, i, a) => typeof MK_STEP[k][i] === 'function' ? MK_STEP[k][i](a) : MK_STEP[k][i];
const mkOn = () => !!mkC && !!auFlow && mkC.c === cur;
const mkToy = k => lqFor(k === 'also' ? mkC.also : mkC.toy);
const mkDoing = () => mkOn() && mkC.now ? mkW(mkC.now, 1, mkToy(mkC.now)) : '';
const mkFor = () => mkOn() ? `for your ${lqFor(mkC.toy)}${mkC.also ? ` and your ${lqFor(mkC.also)}` : ''}` : 'being made';
/** a script is started: which steps, and what goes in */
function mkStart(c, toy, steps) {
    const p = c.auto, hero = !!c.wantHero, H = (() => { try { return c.looks?.get('') || null; } catch (_) { return null; } })();
    const fx = H ? Object.keys(hlpMix(hlpFull(H))).map(k => HFX.BY[k]?.name).filter(Boolean) : [], n = BA_ROWS.filter(r => baOn(r[0], p)).length;
    mkC = { c, toy, also: c.also || '', hero, dur: c.info.duration || 0, now: 'read', p: 0, pc: 0, f: {}, style: styleNow(c)?.name || 'your settings', range: `${Math.round((p.floor || 0) * 100)} to ${Math.round((p.depth ?? 1) * 100)} %` };
    if (steps.includes('look') && mkC.dur > 3600) steps = steps.filter(s => s !== 'look');   // (over an hour nobody waits for the watching: clEyes)
    mkC.items = ['read', ...steps.map(s => s === 'beat' ? 'write' : s)]; if (mkC.also) mkC.items.push('also');   // (last: it's made once yours is there, mkAlso says how far)
    mkC.goes = [...(hero ? [['Follows', 'the beat bar, strictly']] : [['Style', mkC.style]]), ['Strength', mkC.range], ...(hero ? [] : [['Beat adds', !n ? 'nothing, the song alone' : n === BA_ROWS.length ? `everything, ${n} of ${n}` : `${n} of ${BA_ROWS.length}`]]),
        ['Helper', !fx.length ? 'none yet' : fx.slice(0, 2).join(' + ') + (fx.length > 2 ? ` + ${fx.length - 2} more` : '')]];
    const me = mkC; vrGet(c.info, toy).then(l => { if (mkC !== me || !l?.length) return; me.stays = l.length === 1 ? `Your <b>${esc(vrName(l[0], l))}</b> stays as it is.` : `Your <b>${l.length} scripts</b> stay as they are.`; mkDraw(); }).catch(() => {});
    mkDraw();
}
function mkNow(step, p = null, pc = null) { if (!mkC || !MK_STEP[step]) return; mkC.now = step; mkC.p = p; if (pc != null) mkC.pc = pc; mkDraw(); }
function mkFound(o) { if (!mkC) return; Object.assign(mkC.f, o); mkDraw(); }
const mkPut = (e, h) => { if (e && e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } };
/** the song's parts, small: as high as they're strong */
function mkMap() {
    const s = mkC.f.map?.sections; if (!s?.length || s.every(x => x[0] === s[0][0])) return ''; const end = s[s.length - 1][2] || 1;
    return `<div class="mk-map">${s.map(([k, a, b]) => `<i class="mk-${k}" style="left:${(a / end * 100).toFixed(2)}%;width:${(Math.max(b - a, end / 300) / end * 100).toFixed(2)}%;height:${(MK_KIND[k] || .3) * 100}%"></i>`).join('')}</div>`;
}
function mkDraw() {
    const st = $('#fun-studio'); if (!st) return; let el = $('#gs-path');
    if (!el) { el = document.createElement('div'); el.id = 'gs-path'; el.className = 'gs-path hidden'; el.setAttribute('role', 'status'); el.innerHTML = '<div class="mk-now"><h3></h3><p></p><div class="mk-pc"><b></b><span></span></div><div class="mk-bar"><i></i></div></div><ol class="mk-path"></ol><div class="mk-goes"></div><div class="mk-foot"><i></i><span></span></div>'; $('#gs-empty')?.after(el); }
    const on = mkOn(); el.classList.toggle('hidden', !on); st.classList.toggle('mk-on', on); mkAlso(); if (!on) return;
    const m = mkC, q = s => el.querySelector(s), at = m.items.indexOf(m.now), stop = !!m.c.makeCancel;
    mkPut(q('h3'), stop ? 'Stopping…' : mkW(m.now, 1, mkToy(m.now))); mkPut(q('.mk-now p'), stop ? 'It’s being saved this second. It’s thrown away right after.' : mkW(m.now, 2));
    mkPut(q('.mk-pc b'), `${m.pc || 0} %`); mkPut(q('.mk-pc span'), stop ? '' : makeLeft(m.pc || 0)); q('.mk-bar i').style.width = (m.pc || 0) + '%';
    const ol = q('.mk-path'), sig = m.items.join() + m.toy; if (ol.dataset.k !== sig) { ol.dataset.k = sig; ol.innerHTML = m.items.map(k => `<li data-k="${k}"><u></u><b></b><small></small><div class="mk-mp"></div></li>`).join(''); }
    m.items.forEach((k, i) => {
        const li = ol.children[i], s = i < at ? 'done' : i === at ? 'now' : ''; if (li.className !== s) li.className = s;
        mkPut(li.querySelector('b'), mkW(k, 0, mkToy(k))); mkPut(li.querySelector('small'), i < at ? MK_STEP[k][5]() : i === at ? MK_STEP[k][4](m.p ?? 1) || '&nbsp;' : MK_STEP[k][3]());
        if (k === 'read') mkPut(li.lastChild, m.f.map ? mkMap() : '');
    });
    mkPut(q('.mk-goes'), `<h4>What goes in</h4>${m.goes.map(([a, b]) => `<span>${a}</span><em>${esc(b)}</em>`).join('')}`);
    q('.mk-foot').classList.toggle('hidden', !m.stays); mkPut(q('.mk-foot span'), m.stays || '');
}
/** the first one is there: one slim line says how far the other toy's is, while yours plays */
function mkAlso() {
    const st = $('#fun-studio'); if (!st) return; let el = $('#gs-also');
    const q = !auFlow && cur ? lqQ.find(x => x.also && x.key === cur.info?.key && (x.state === 'running' || x.state === 'waiting')) : null, toy = q ? lqToy(q) : !auFlow && cur?.alsoNow || '';
    if (!el) { if (!toy) return; el = document.createElement('div'); el.id = 'gs-also'; el.className = 'gs-also hidden'; el.setAttribute('role', 'status'); el.innerHTML = '<span></span><em></em><i><u></u></i>'; $('#gs-head')?.after(el); }
    el.classList.toggle('hidden', !toy); if (!toy) return;
    mkPut(el.querySelector('span'), `Now the one for your <b>${lqFor(toy)}</b>. Yours plays already.`); const pc = Math.round(q?.pct || 0); mkPut(el.querySelector('em'), q?.state === 'running' ? pc + ' %' : ''); el.querySelector('u').style.width = pc + '%';
}
