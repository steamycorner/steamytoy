// 1.127.0 (TODO 140, the user picked all nine ideas of .steamyscript): what a steamyscript knows, in steamyedit's card
// "steamyscript" (#ed-ss) – only while a steamyscript is open: every hit's shape at once (idea 2), a song part stronger or
// softer (3), the made one beside your edit (4), smooth curves between picked points (5), its motors (6) and safety facts (8).
const ED_SS_SHAPES = [['', 'As made'], ['spike', 'Spike'], ['block', 'Block'], ['swell', 'Swell'], ['fade', 'Fade']];
let edSsShape = '';
/** the steamy part of the script that's open in steamyedit (null: a funscript, or Empty) */
const edSs = () => (ed.src !== 'empty' && ed.ss && typeof ed.ss === 'object') ? ed.ss : null;
/** read it from the file that's open (a fresh draft's too: gen only has its dots) */
let edSsN = 0;
async function edSsLoad() {
    const c = cur, n = ++edSsN;   // (F59: a late answer for another clip or an older load is dropped)
    ed.ss = null; const p = (ed.src === 'steamy' ? cur?.autoPath : '') || cur?.script?.path || '';
    if (!/\.steamyscript$/i.test(p)) { edSsRender(); return; }
    try { const s = await invoke('script_steamy', { path: p }); if (n !== edSsN || cur !== c) return; if (cur?.script) { cur.script.form = 'steamyscript'; cur.script.steamy = s; } ed.ss = s; } catch (_) {}
    edSsRender();
}
/** the song's parts: the steamyscript's, else the file's chapters */
function edSsParts() {
    const s = edSs(); if (s?.parts?.length) return s.parts.map(p => ({ kind: p.kind || 'part', from: +p.from, to: +p.to }));
    return (cur?.script?.chapters || []).map(c => ({ kind: String(c[0] || 'part').toLowerCase(), from: c[1] * 1000, to: c[2] * 1000 }));
}
function edSsRender() {
    const card = $('#ed-ss'); if (!card) return;
    const s = edSs(); card.classList.toggle('hidden', !s); if (!s) return;
    const hits = s.hits || [], made = Array.isArray(s.made) && s.made.length > 1, motors = Object.keys(s.motors || {});
    const toy = s.toy === 'stroke' ? 'for a stroker' : 'for a vibrator';
    const sf = s.safety || {};
    $('#ed-ss-note').textContent = `${toy}${s.toy_guessed ? ' (guessed)' : ''}`;
    $('#ed-ss-facts').textContent = [s.toy === 'stroke' ? `fastest move ${Math.round(sf.fastest || 0)} a second · ${Math.round(sf.low || 0)}–${Math.round(sf.high || 0)}` : `${hits.length} hits`,
        motors.length ? `+ ${motors.join(', ')}` : '', s.edited ? 'edited' : ''].filter(Boolean).join(' · ');
    const shp = $('#ed-ss-shape'); shp.classList.toggle('hidden', !hits.length);
    if (shp._n !== hits.length) { shp._n = hits.length; shp.innerHTML = ED_SS_SHAPES.map(([k, t]) => `<button data-sh="${k}">${t}</button>`).join(''); }
    $$('#ed-ss-shape button').forEach(b => b.classList.toggle('on', b.dataset.sh === edSsShape));
    const parts = edSsParts(), kinds = [...new Set(parts.map(p => p.kind))];
    const sel = $('#ed-ss-part'), want = kinds.map(k => `<option value="${esc(k)}">${esc(k[0].toUpperCase() + k.slice(1))}</option>`).join('');
    if (sel._h !== want) { sel.innerHTML = want; sel._h = want; }
    $('#ed-ss-parts').classList.toggle('hidden', !kinds.length);
    $('#ed-ss-made').classList.toggle('hidden', !made);
    $('#ed-ss-smooth').disabled = ed.sel.size < 2;
}
/** idea 2: every hit gets one shape (drawn by the same drawer the export uses); "As made" puts the line back as it came */
async function edSsSetShape(sh) {
    const s = edSs(); if (!s) return;
    if (!sh) { const back = ed.ssLoaded; if (back) edChange(() => { ed.pts = back.map(p => [p[0], p[1]]); }); edSsShape = ''; edSsRender(); return; }
    if (!ed.ssLoaded) ed.ssLoaded = ed.pts.map(p => [p[0], p[1]]);
    try {
        const pts = await invoke('steamy_draw', { hits: s.hits || [], shape: sh });
        if (pts.length < 2) return;
        edChange(() => { ed.pts = pts.map(p => [p[0], p[1]]); });
        edSsShape = sh; edSsRender();
    } catch (e) { fail(e); }
}
/** idea 3: every part of one kind (every drop …) stronger or softer, 10 % a click, never over 100 */
function edSsPart(up) {
    const kind = $('#ed-ss-part').value, parts = edSsParts().filter(p => p.kind === kind); if (!parts.length) return;
    const f = up ? 1.1 : 0.9;
    edChange(() => { for (const p of ed.pts) if (parts.some(r => p[0] >= r.from && p[0] < r.to)) p[1] = Math.max(0, Math.min(100, Math.round(p[1] * f))); });
    toast(`Every ${kind}: ${up ? 'stronger' : 'softer'} by 10 %`);
}
/** idea 4: the made one, as a line to compare with, or back to it */
function edSsMade(back) {
    const m = edSs()?.made; if (!Array.isArray(m) || m.length < 2) return;
    const pts = m.map(q => [+q[0], +q[1]]);
    if (back) { edChange(() => { ed.pts = pts; }); toast('Back to the made one – Undo brings your edit back'); return; }
    ed.cmp = { path: '', label: 'the made one', pts }; edCmpCalc(); edRender();
}
/** idea 5: between the picked points the line eases in and out (three steps each) instead of going straight */
function edSsSmooth() {
    const picked = ed.pts.filter(p => ed.sel.has(p)).sort((a, b) => a[0] - b[0]); if (picked.length < 2) return;
    edChange(() => {
        const add = [];
        for (let i = 1; i < picked.length; i++) {
            const [a, b] = [picked[i - 1], picked[i]], dt = b[0] - a[0]; if (dt < 60) continue;
            for (const f of [0.25, 0.5, 0.75]) { const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; add.push([Math.round(a[0] + dt * f), Math.round((a[1] + (b[1] - a[1]) * e) * 10) / 10]); }
        }
        ed.pts.push(...add);
    });
}
function edSsWire() {
    if (!$('#ed-ss') || $('#ed-ss')._wired) return; $('#ed-ss')._wired = true;
    $('#ed-ss-shape').onclick = e => { const b = e.target.closest('button'); if (b) edSsSetShape(b.dataset.sh); };
    $('#ed-ss-up').onclick = () => edSsPart(true); $('#ed-ss-down').onclick = () => edSsPart(false);
    $('#ed-ss-cmp').onclick = () => edSsMade(false); $('#ed-ss-back').onclick = () => edSsMade(true);
    $('#ed-ss-smooth').onclick = edSsSmooth;
}
