'use strict';
// 1.123.0 – the app lock (TODO 138, idea 003; the user's pick 1, a password; mockup `mockup/ideas (2026-12-18)`, tab 3). lock.rs keeps a salted hash
// and says yes or no; this draws the lock screen: plain grey, one field, no name, no logo, no steamy colours, the task bar says "Locked".
// Locking stops the toy and pauses the video. Three wrong tries: it waits 30 s, then 1, 5 and 15 minutes. Forgot it: the recovery code you
// wrote down at the setup opens it, offline. Settings → Privacy & backup, the first start, and the quick lock button beside the gear.
let lkOn = false, lkWhen = 'start', lkUp = false, lkTick = 0, lkLeft = 0, lkWas = '';
const LK_WHEN = [['start', 'Every start'], ['boot', 'After a Windows Restart'], ['self', 'Only when I lock it']];
const lkWait = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `0:${String(s).padStart(2, '0')}`;
/** at the start, before anything shows */
async function lkBoot() {
    const s = await invoke('lock_state', { start: true }).catch(() => null); if (!s) return;
    lkOn = s.on; lkWhen = s.when || 'start'; lkSync();
    if (s.locked) lkShow(s.wait);
}
function lkSync() {
    $('#lk-quick')?.classList.toggle('hidden', !lkOn);
    $('#lk-sw')?.classList.toggle('s-on', lkOn);
    $$('.lk-only').forEach(r => r.classList.toggle('hidden', !lkOn));
    $$('#lk-when button').forEach(b => b.classList.toggle('on', b.dataset.v === lkWhen));
}
function lkEl() {
    let el = $('#lock'); if (el) return el;
    el = document.createElement('div'); el.id = 'lock'; el.className = 'hidden';
    el.innerHTML = `<form class="lk-box" autocomplete="off"><div class="lk-i"></div><p class="lk-t">Locked</p>
        <input type="password" id="lk-pw" placeholder="Password" spellcheck="false" autocomplete="off">
        <div class="lk-more hidden"><input type="text" id="lk-code" placeholder="Recovery code" spellcheck="false" autocomplete="off"><input type="password" id="lk-new" placeholder="New password" spellcheck="false" autocomplete="off"></div>
        <p class="lk-say" id="lk-say"></p><button type="submit" id="lk-go">Open</button><button type="button" class="lk-link" id="lk-forgot">Forgot it?</button></form>`;
    document.body.append(el);
    const f = el.querySelector('form');
    f.onsubmit = e => { e.preventDefault(); lkGo(); };
    el.querySelector('#lk-forgot').onclick = () => { const m = el.querySelector('.lk-more'), on = m.classList.toggle('hidden'); el.querySelector('#lk-pw').classList.toggle('hidden', !on); el.querySelector('#lk-forgot').textContent = on ? 'Forgot it?' : 'Back'; $('#lk-say').textContent = on ? '' : 'The recovery code you wrote down when you set the password.'; el.querySelector('#lk-go').disabled = on && lkLeft > 0; (on ? el.querySelector('#lk-pw') : el.querySelector('#lk-code')).focus(); };
    return el;
}
/** locks now: the toy stops, the video pauses, every key stays inside the lock */
function lkShow(wait = 0) {
    if (lkUp) return; lkUp = true;
    // (bug hunt F40) a trigger that waits for its key stops waiting: the first letter of the password became its key
    try { if (typeof capturing !== 'undefined' && capturing) { capturing = null; invoke('capture_key', { on: false }).catch(() => {}); renderTriggers(); } } catch (_) {}
    // (F42) the feedback drawing closes: it stayed on top of the lock
    try { if (typeof drShut === 'function') drShut(); } catch (_) {}
    invoke('stop_all').catch(() => {}); try { video().pause(); } catch (_) {}
    closePops?.(); $$('.modal.on').forEach(m => m.classList.remove('on'));
    const el = lkEl(); el.classList.remove('hidden'); document.documentElement.classList.add('locked');
    el.querySelector('.lk-more').classList.add('hidden'); el.querySelector('#lk-pw').classList.remove('hidden'); el.querySelector('#lk-forgot').textContent = 'Forgot it?';
    for (const i of el.querySelectorAll('input')) i.value = '';
    $('#lk-say').textContent = ''; lkWas = document.title; document.title = 'Locked'; invoke('lock_title', { locked: true }).catch(() => {});
    if (wait) lkCount(wait); else setTimeout(() => el.querySelector('#lk-pw').focus(), 50);
}
function lkHide() {
    lkUp = false; clearInterval(lkTick); lkLeft = 0;
    $('#lock')?.classList.add('hidden'); document.documentElement.classList.remove('locked');
    document.title = lkWas || 'steamytoy'; invoke('lock_title', { locked: false }).catch(() => {});
}
function lkCount(s) {
    const go = $('#lk-go'), say = $('#lk-say'), forgot = () => !$('#lock .lk-more').classList.contains('hidden'); clearInterval(lkTick);
    const t = () => {   // the recovery code isn't held up by the wait
        lkLeft = s;
        if (s <= 0) { clearInterval(lkTick); go.disabled = false; if (!forgot()) { say.textContent = ''; $('#lk-pw').focus(); } return; }
        if (!forgot()) { go.disabled = true; say.textContent = `Too many wrong tries. Wait ${lkWait(s)}.`; } s--;
    };
    t(); lkTick = setInterval(t, 1000);
}
async function lkGo() {
    const el = $('#lock'), forgot = !el.querySelector('.lk-more').classList.contains('hidden'), say = $('#lk-say');
    try {
        if (forgot) {
            const code = await invoke('lock_recover', { code: $('#lk-code').value, password: $('#lk-new').value });
            lkHide(); lkCodeShow(code, 'Your new recovery code', 'The old code is used up. Write this one down and keep it away from the PC.');
        } else { await invoke('lock_try', { password: $('#lk-pw').value }); lkHide(); }
    } catch (e) {
        const m = String(e?.message || e);
        if (m.startsWith('wait:')) lkCount(+m.slice(5));
        else if (m.startsWith('left:')) { say.textContent = `Not right. ${m.slice(5)} ${m.slice(5) === '1' ? 'try' : 'tries'} left, then it waits.`; $('#lk-pw').select(); }
        else say.textContent = m;
    }
}
/** keys and clicks never reach steamytoy behind the lock (the toy already stopped when it locked) */
for (const ev of ['keydown', 'keyup', 'wheel', 'contextmenu'])
    addEventListener(ev, e => { if (lkUp && !e.target.closest?.('#lock')) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
addEventListener('keydown', e => { if (lkUp && e.target.closest?.('#lock') && e.key !== 'Enter' && e.key !== 'Tab' && (e.ctrlKey || e.altKey || /^F\d/.test(e.key))) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

// ------------------------------------------------------------------ setting it up (Settings and the first start)
function lkModal(html) {
    let m = $('#lk-set'); if (!m) { m = document.createElement('div'); m.id = 'lk-set'; m.className = 'modal'; document.body.append(m); popWatch(m); }
    m.innerHTML = `<div class="settings askbox s-window lk-setw"><div class="wel-body">${html}</div></div>`; m.classList.add('on');
    return m;
}
const lkClose = () => $('#lk-set')?.classList.remove('on');
// (bug hunt U6) Esc closes the set-up popup like every other popup
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#lk-set')?.classList.contains('on') && !lkUp) { e.stopPropagation(); lkClose(); } }, true);
/** a new password (first, or a change): twice, and when it locks by itself */
function lkSetup(change = false) {
    return new Promise(done => {
        const m = lkModal(`<span class="s-title-sm">${change ? 'A new password' : 'Lock steamytoy with a password'}</span>
            <p class="hint">${change ? 'Type the old one first.' : 'Nobody sees or does anything in steamytoy without it. The lock screen says nothing about what app it is, and the toy stops when it locks.'}</p>
            ${change ? '<input type="password" class="s-input lk-in" id="lks-old" placeholder="The old password" autocomplete="off" spellcheck="false">' : ''}
            <input type="password" class="s-input lk-in" id="lks-a" placeholder="Password (at least 4 characters)" autocomplete="off" spellcheck="false">
            <input type="password" class="s-input lk-in" id="lks-b" placeholder="The same once more" autocomplete="off" spellcheck="false">
            ${change ? '' : `<div class="field"><div class="top"><span>It locks by itself</span></div><div class="seg" id="lks-when">${LK_WHEN.map(([v, t]) => `<button data-v="${v}"${v === 'start' ? ' class="on"' : ''}>${t}</button>`).join('')}</div></div>`}
            <p class="lk-err" id="lks-err"></p>
            <div class="row wel-foot"><button class="s-btn s-btn-ghost" id="lks-no">Cancel</button><span class="grow"></span><button class="s-btn s-btn-primary" id="lks-ok">${change ? 'Change it' : 'Lock it with this'}</button></div>`);
        let when = 'start';
        m.querySelectorAll('#lks-when button').forEach(b => b.onclick = () => { when = b.dataset.v; m.querySelectorAll('#lks-when button').forEach(x => x.classList.toggle('on', x === b)); });
        m.querySelector('#lks-no').onclick = () => { lkClose(); done(false); };
        m.querySelector('#lks-ok').onclick = async () => {
            const a = $('#lks-a').value, b = $('#lks-b').value, err = $('#lks-err');
            if (a.length < 4) { err.textContent = 'At least 4 characters.'; return; } if (a !== b) { err.textContent = 'The two aren’t the same.'; return; }
            try {
                const code = await invoke('lock_set', { password: a, when: change ? lkWhen : when, old: change ? $('#lks-old').value : null });
                if (!change) lkWhen = when; lkOn = true; lkSync(); lkClose();
                await lkCodeShow(code, 'Your recovery code', 'If you ever forget the password, this code opens steamytoy. It is shown only now: write it down on paper and keep it away from the PC. No internet is needed.');
                done(true);
            } catch (e) { err.textContent = String(e?.message || e); }
        };
        setTimeout(() => m.querySelector('.lk-in')?.focus(), 50);
    });
}
function lkCodeShow(code, title, say) {
    return new Promise(done => {
        const m = lkModal(`<span class="s-title-sm">${title}</span><p class="hint">${say}</p><p class="lk-code">${esc(code)}</p>
            <div class="row wel-foot"><button class="s-btn" id="lkc-copy">Copy</button><span class="grow"></span><button class="s-btn s-btn-primary" id="lkc-ok">I wrote it down</button></div>`);
        m.querySelector('#lkc-copy').onclick = () => navigator.clipboard.writeText(code).then(() => toast('Copied – paste it somewhere safe, away from this PC'), () => {});   // (1.124.0, as in the mockup)
        m.querySelector('#lkc-ok').onclick = () => { lkClose(); done(); };
    });
}
async function lkOffAsk() {
    return new Promise(done => {
        const m = lkModal(`<span class="s-title-sm">Switch the lock off?</span><p class="hint">Type your password once more.</p>
            <input type="password" class="s-input lk-in" id="lko-pw" placeholder="Password" autocomplete="off" spellcheck="false"><p class="lk-err" id="lko-err"></p>
            <div class="row wel-foot"><button class="s-btn s-btn-ghost" id="lko-no">Keep it on</button><span class="grow"></span><button class="s-btn s-btn-primary" id="lko-ok">Switch it off</button></div>`);
        m.querySelector('#lko-no').onclick = () => { lkClose(); done(false); };
        m.querySelector('#lko-ok').onclick = async () => { try { await invoke('lock_off', { password: $('#lko-pw').value }); lkOn = false; lkSync(); lkClose(); done(true); } catch (e) { $('#lko-err').textContent = String(e?.message || e); } };
        setTimeout(() => m.querySelector('#lko-pw')?.focus(), 50);
    });
}
function bindLock() {
    // (1.124.0, as in the mockup) Ctrl + L locks it, when the lock is on
    addEventListener('keydown', e => { if (lkOn && !lkUp && e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); e.stopImmediatePropagation(); lkShow(); } }, true);
    $('#lk-quick')?.addEventListener('click', () => { if (lkOn) lkShow(); });
    $('#lk-sw')?.addEventListener('click', e => { e.preventDefault(); lkOn ? lkOffAsk() : lkSetup(); });
    $('#lk-change')?.addEventListener('click', () => lkSetup(true));
    $('#lk-now')?.addEventListener('click', () => { closeSettings?.(); lkShow(); });
    $$('#lk-when button').forEach(b => b.onclick = async () => { try { await invoke('lock_when', { when: b.dataset.v }); lkWhen = b.dataset.v; lkSync(); } catch (e) { toast(String(e?.message || e)); } });
    lkSync();
}
