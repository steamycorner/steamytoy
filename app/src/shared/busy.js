'use strict';
/* 1.188.0 – is the PC busy with something else? (the user, 2026-12-25: "It's an issue of steamytoy ignoring the fact that the PC is currently doing
   a heavy task with its resources being used for that. There should be a popup telling people that before a script starts generating.")
   Everything that makes a script for longer than a few seconds goes through busyThen / busyOk first: Beat, Hero's reading, the queue. Fix takes
   seconds and doesn't ask. steamytoy's own window and helpers don't count (busy.rs), only a video it upscales does. */
const BUSY_CPU = 50, BUSY_GPU = 60;   // percent that others use. Beat watches the video on the graphics card, Hero doesn't
// (the user: "what about the ram? and vram ?") too little is left: under 1.5 GB, on a small PC under an eighth, on a small card under a quarter
const BUSY_RAM = all => Math.min(1.5, all / 8), BUSY_VRAM = all => Math.min(1.5, all / 4);
let busyAsking = null, busyTill = 0;   // (busyTill: a yes counts for a while, so one start never asks twice)
const busyOwn = () => typeof k4Run !== 'undefined' && !!k4Run;
let busyLook = () => invoke('pc_busy', { own: busyOwn() }).catch(() => null);
/** what there is too little of: cpu gpu ram vram. less = how much better it has to get before it counts as free again */
const busyOf = (b, way, less = 0) => !b ? [] : [b.cpu >= BUSY_CPU - less && 'cpu', way !== 'hero' && b.gpu >= BUSY_GPU - less && 'gpu',
    b.ram?.[1] > 0 && b.ram[0] < BUSY_RAM(b.ram[1]) * (1 + less / 50) && 'ram', way !== 'hero' && b.vram?.[1] > 0 && b.vram[0] < BUSY_VRAM(b.vram[1]) * (1 + less / 50) && 'vram'].filter(Boolean);
const busyIs = (b, way, less = 0) => busyOf(b, way, less).length > 0;
const busyPass = (ms = 15000) => { busyTill = Math.max(busyTill, Date.now() + ms); };

/** true = go. A short peak is no reason to ask: busy means busy twice in a row */
function busyOk(way = 'classic') {
    if (Date.now() < busyTill) return Promise.resolve(true);
    return busyAsking ||= (async () => {
        let b = await busyLook(); if (busyIs(b, way)) b = await busyLook();
        if (!busyIs(b, way)) { busyPass(); return true; }
        const ok = await busyAsk(b, way); if (ok) busyPass(600000); return ok;
    })().finally(() => { busyAsking = null; });
}
/** go, once it's all right; a second click meanwhile does nothing. same = is this still what was meant? */
async function busyThen(way, go, same = () => true) { if (busyAsking) return; if (await busyOk(way) && same()) return go(); }

function busyBody(b, way, free) {
    const low = busyOf(b, way, free ? 0 : 10), full = ([left, all]) => all ? (all - left) / all * 100 : 0, gb = x => x >= 10 ? Math.round(x) : x.toFixed(1);
    const bar = (k, n, v) => `<div class="busy-r${low.includes(k) ? ' low' : ''}"><span>${n}</span><i><u style="width:${Math.round(v)}%"></u></i><b>${Math.round(v)} %</b></div>`;
    const who = b.top.filter(t => low.includes(t[3])).slice(0, 4).map(([n, by, v, what]) => `<li><b>${esc(n)}</b>${by ? ` started by ${esc(by)}` : ''}<span>${what === 'ram' ? `${gb(v)} GB of memory` : what === 'vram' ? `${gb(v)} GB on the card` : `${Math.round(Math.min(v, b[what]))} % of the ${what === 'gpu' ? 'graphics card' : 'processor'}`}</span></li>`).join('');
    return `<p>${free ? 'Nothing big is running any more. Now is a good moment.' : busyOwn() ? 'steamytoy is upscaling a video, so this script will take <b>much longer</b> than usual.' : low.some(k => k === 'cpu' || k === 'gpu') ? 'Other programs need a lot of it, so your script will take <b>much longer</b> than usual.' : `The ${low.includes('ram') ? 'memory' : 'graphics card’s memory'} is almost full, so your script can take <b>much longer</b> than usual. Closing something big helps.`}</p>
        <div class="busy">${bar('cpu', 'Processor', b.cpu)}${b.ram?.[1] ? bar('ram', 'Memory', full(b.ram)) : ''}${way === 'hero' ? '' : bar('gpu', 'Graphics card', b.gpu) + (b.vram?.[1] ? bar('vram', 'Its memory', full(b.vram)) : '')}${who && !free ? `<ul>${who}</ul>` : ''}</div>`;
}
/** the question. While it's open it keeps looking, and says so when the PC is free again */
async function busyAsk(b, way) {
    let open = true, calm = 0, last = b;
    const said = askPop({ title: 'Your PC is busy right now', body: busyBody(b, way, false), btns: [['', 'Not now'], ['go', 'Start anyway', 1]] }).then(v => { open = false; return v === 'go'; });
    (async () => {
        while (open) {
            await new Promise(r => setTimeout(r, 900)); if (!open) break;
            const n = await busyLook(); if (!open) break; if (!n) continue;
            last = n; calm = busyIs(n, way, 10) ? 0 : calm + 1; const free = calm >= 2;
            $('#ask-title').textContent = free ? 'Your PC is free again' : 'Your PC is busy right now'; $('#ask-body').innerHTML = busyBody(n, way, free);
            const go = $('#ask-btns [data-v="go"]'); if (go) go.textContent = free ? 'Start' : 'Start anyway';
        }
    })();
    const ok = await said; invoke('pc_busy_said', { cpu: last.cpu, gpu: last.gpu, ram: last.ram?.[0] ?? 0, vram: last.vram?.[0] ?? 0, go: ok }).catch(() => {}); return ok;
}
