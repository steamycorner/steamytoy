// 1.187.0 (TODO 231): the long table of contents of a repeating clip (loop.js) is worked out here, beside the window: the page stood still for it at every opening.
// In: { id, blob } · out: { id, m: { head, L, rounds, lo, hi } } or { id, m: null, why }, or { id, err }
importScripts('loop.js');
onmessage = async e => {
    const { id, blob } = e.data;
    try { const m = loopMp4(await blob.arrayBuffer()); if (!m) { postMessage({ id, m: null, why: loopMp4.why }); return; } const { head, L, rounds, lo, hi } = m; postMessage({ id, m: { head, L, rounds, lo, hi } }, [head.buffer]); }
    catch (x) { postMessage({ id, err: String(x) }); }
};
