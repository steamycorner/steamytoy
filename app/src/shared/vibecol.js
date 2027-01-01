'use strict';
// 1.88.0 vibe's column (No166, the user's pick C "Now & next"): everything you reach for while watching, right of the video.
// Watching (the clip and its script) · Your toy (how strong right now, Rest, I'm close, Finish, Helper) · Up next (the mini
// steamylib). Nothing is built twice: the buttons gen shows in its line and its player bar are the same ones. They move in here while
// vibe shows the column, and go back to their own place in gen, in fullscreen, and when the column is folded (B).
const VC_LEND = [['#np-fav', '#vc-nm'], ['#nowplaying', '#vc-nm'], ['#np-copy', '#vc-nm'], ['#np-gen', '#vc-go'],
    ['#pl-live', '#vc-live']];   // (Helper: htPlace, helpertray.js)
let vcIn = false;
const vcHome = new Map();   // a moved part → the mark that keeps its place
/** in the column, or back where it belongs. Safe to call as often as you like */
function vcPlace() {
    const want = inVibe && !fs && $('#v-fun').classList.contains('mlib-on');
    if (want !== vcIn) {
        vcIn = want;
        if (want) for (const [from, to] of VC_LEND) {
            const el = $('#v-fun ' + from), box = $(to); if (!el || !box) continue;
            const mark = document.createComment('vc'); el.before(mark); vcHome.set(el, mark); box.append(el);
        } else { for (const [el, mark] of vcHome) { mark.before(el); mark.remove(); } vcHome.clear(); }
        $('#v-fun').classList.toggle('vc-on', want);
        if (typeof pbMenuClose === 'function') pbMenuClose();
    }
    if (want) { vcToy(); vcKick(); }
    htPlace();
}
/** whose level it is; no toy: the way to one */
function vcToy() {
    const t = $('#vc-toy-t'); if (!t || !vcIn) return;
    const none = noToy(), say = none ? 'Your toy' : `Your toy · ${toyName()}`;
    if (t.textContent !== say) t.textContent = say;
    $('#vc-connect').classList.toggle('hidden', !none);
}
/** a vibrator, and the clip has only steamytoy's script for a stroker */
const vcStrokes = (c = cur) => toyKind() === 'vibrate' && !!c?.auto && (c.auto.toy === 'stroke' || c.autoKind === 'stroke');   // (just made, autoKind can still be 'any')
/** (1.168.0, TODO 205) a script for vibrators and a stroker: the engine keeps it still, for safety. Say so where you watch, with the way out */
function vcStill() {
    // (1.204.2, the user's screenshot "whaaat": their Gush on a clip with only a stroker script left, without a word) the other way round it plays, but says so too
    const el = $('#vc-still'); if (!el) return; const still = kindBlocked(), on = (still || vcStrokes()) && !auFlow; el.classList.toggle('hidden', !on); if (!on) return;
    const say = still ? ['Your stroker stays still.', 'This script is for vibrators.', 'Make one for my stroker →'] : ['This script is for strokers.', 'It plays on your vibrator too, but one made for it feels better.', 'Make one for my vibrator →'];
    putText($('#vc-still-t'), say[0]); putText($('#vc-still-s'), say[1]); putText($('#vc-still-go'), say[2]);
}
/** the level, as the toy really does it (pushMeter → vNow). A stroker: where it is, without a number */
const vcL = { v: 0, t: 0, raf: 0, said: 0 };
function vcKick() { if (!vcL.raf && vcIn) vcL.raf = requestAnimationFrame(vcTick); }
function vcTick(now) {
    vcL.raf = 0; if (!vcIn || typeof vNow === 'undefined') { vcL.t = 0; return; }
    const dt = Math.min(60, now - (vcL.t || now)), n = vNow, str = n.kind === 'stroke'; vcL.t = now;
    const to = str ? n.to : now - (n.at || 0) < 1500 ? n.to : 0, left = (n.end || 0) - now;
    vcL.v += (to - vcL.v) * (str && left > dt ? dt / left : Math.min(1, dt / 50)); if (vcL.v < .004 && !to) vcL.v = 0;
    $('#vc-lv').style.transform = `scaleX(${Math.max(0, Math.min(1, vcL.v)).toFixed(3)})`;
    const slow = str && left > 0 && (!n.src || n.src === 'script') && !vibeRunning && !!cur?.script && video().paused && !$('#panic')?.classList.contains('did');   // (1.185.0: Pause, and the stroker glides to rest: said. The engine names no source on that way)
    const say = slow ? 'slowing down…' : str || !vcL.v ? '' : `${Math.round(vcL.v * 100)} %`, num = $('#vc-num'), go = vcL.v > .004 && !str || Math.abs(vcL.v - to) > .003 || slow;
    if (!go || !say || now - vcL.said > 100) { vcL.said = now; putText(num, say); }   // (1.97.0: 10 times a second, nobody reads faster)
    if (go) vcL.raf = requestAnimationFrame(vcTick); else vcL.t = 0;
}
/** (1.130.0, TODO 181) why each hit is there: while a steamyscript that knows it plays, two sliders – the music's hits and
 *  what's shown – 0 = off, 100 % = as made. Kept in the file itself, so it plays and exports the same everywhere */
const vm = { path: '', s: null, t: 0 };
async function vmLoad() {
    const p = vcIn && cur?.script?.path || '';
    if (p === vm.path) return;
    vm.path = p; vm.s = null;
    let s = null;
    if (/\.steamyscript$/i.test(p)) s = await invoke('script_mix_get', { path: p }).catch(() => null);
    if (vm.path !== p) return;
    vm.s = s; $('#vc-mix').classList.toggle('hidden', !s); if (!s) return;
    $('#vm-music').value = Math.round(s.music * 100); $('#vm-action').value = Math.round(s.action * 100);
    $('#vm-action').disabled = !s.act;
    vmSay();
}
function vmSay() {
    const s = vm.s; if (!s) return;
    const m = +$('#vm-music').value, a = +$('#vm-action').value, w = v => v ? `${v} %` : 'off';
    putText($('#vm-music-n'), w(m)); putText($('#vm-action-n'), s.act ? w(a) : '–');
    putText($('#vm-say'), [`${s.beat + s.drop} hits from the music`, s.act ? `${s.act} from what's shown` : 'none from what\'s shown', s.hand ? `${s.hand} by hand` : ''].filter(Boolean).join(' · '));
    $('#vm-back').classList.toggle('hidden', m === 100 && (a === 100 || !s.act));
}
function vmSend() {
    vmSay(); clearTimeout(vm.t);
    // (bug hunt F31) the script and the clip the slider was moved for: `vm.path` is only refreshed once a second, so in the
    // second a new clip starts it still names the old one. Before, the old clip's mixed line went to the toy under the new clip
    const p = vm.path, key = cur?.info?.key, mine = cur?.script?.path === p;
    vm.t = setTimeout(async () => {
        if (!p || !mine || cur?.script?.path !== p || cur?.info?.key !== key) return;
        try {
            const pts = await invoke('script_mix', { path: p, music: +$('#vm-music').value / 100, action: +$('#vm-action').value / 100, key });
            if (cur?.script?.path === p && pts.length > 1) { cur.script.points = pts; if (typeof drawScriptView === 'function') drawScriptView(); }
        } catch (e) { fail(e); }
    }, 120);
}
/** a small window has room for the toy or the list: this button swaps them */
function vcList(on) {
    $('#v-col').classList.toggle('list', on);
    const b = $('#vc-lib'), n = lib.filter(r => !r.hidden).length, say = on ? '← your toy' : `library · ${n}`;
    if (b.textContent !== say) b.textContent = say;
}
function bindVibeCol() {
    $('#vc-lib').onclick = () => { vcList(!$('#v-col').classList.contains('list')); if ($('#v-col').classList.contains('list')) renderMiniLib(); };
    $('#vc-connect').onclick = connectToy;
    $('#vc-still-go').onclick = () => { show('fun'); nvBeatHere(vcStrokes() ? 'vibrate' : 'stroke', 'classic'); };
    $('#vm-music').oninput = vmSend; $('#vm-action').oninput = vmSend;
    $('#vm-back').onclick = () => { $('#vm-music').value = 100; $('#vm-action').value = 100; vmSend(); };
    setInterval(() => { vcToy(); vmLoad(); }, 1000);
}
