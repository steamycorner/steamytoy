'use strict';
// When steamyhelper's effect Hearts comes (helperfx.js draws it). 1.35.0 as steamytreats, a button of its own; an effect of the helper since 1.216.0.
// The user, 2026-12-05: "each time there is a clear pussy reveal without sex or a penis then small hearts jump out of the edges of
// the screen" · "the pussy should be visible, and not just a blip" · "I like H, but smaller. The timing needs to be perfect"
// When: she's in view after at least 8 seconds without, and then really stays (HEART_NEED seconds, short gaps allowed – she may turn),
// with no penis. Beat's eyes have looked at the whole video before it plays, so the hearts come exactly on that picture, not seconds
// later. Without a Beat that watched the video nothing happens.
const HEART_NEED = 2;
let heartMem = { src: null, looks: null, list: [] };

/** the moments (s) the hearts come. `b` = Beat's looks (eyes.js: a list of [part, how sure in %, …] per look, fps looks a second) */
const HEART_HER = 4, HEART_HIM = 14;   // (NudeNet's parts: hers uncovered, his)
function heartMoments(b) {
    const L = b?.looks, f = b?.fps; if (!L?.length || !(f > 0)) return [];
    const has = (i, part, sure) => (L[i] || []).some(x => x[0] === part && x[1] >= sure), out = [];
    const gap = Math.round(f), need = Math.round(HEART_NEED * f), rest = Math.round(8 * f);
    let last = -1e9;   // the last look she was in
    for (let i = 0; i < L.length; i++) {
        if (!has(i, HEART_HER, 40)) continue;
        const fresh = i - last >= rest && i >= f; last = i;
        if (!fresh) continue;
        let seen = 0, miss = 0, ok = false;
        for (let k = i; k < Math.min(L.length, i + need + gap * 2); k++) {
            if (has(k, HEART_HIM, 35)) break;
            if (has(k, HEART_HER, 30)) { miss = 0; if (++seen >= need * .6 && k - i >= need) { ok = true; break; } } else if (++miss > gap) break;
        }
        if (ok) out.push(i / f);
    }
    return out;
}

/** how long ago (ms) the last moment was, at time `ms` of the open video */
function heartAge(ms) {
    if (!cur?.auto?.look) return 1e9; beatLook();   // (asked once per clip)
    const b = bt?.key === cur.info.key ? bt : null; if (heartMem.src !== b || heartMem.looks !== (b?.looks || null)) heartMem = { src: b, looks: b?.looks || null, list: heartMoments(b) };
    let at = -1e9; for (const m of heartMem.list) { if (m * 1000 > ms) break; at = m * 1000; } return ms - at;
}
