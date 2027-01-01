// 1.187.0 (TODO 245): a clip's picture is made here, beside the window and not in it: a worker of its own, so nothing on the screen waits.
// In: { id, bmp, w, h } (one frame of the video) · out: { id, lum, url } (how bright it is, 0 … 255, and the finished picture), or { id, err }
onmessage = async e => {
    const { id, bmp, w, h } = e.data;
    try {
        const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
        // how bright: read off a tiny copy, not off every point
        const t = new OffscreenCanvas(48, 27), q = t.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, 48, 27);
        const d = q.getImageData(0, 0, 48, 27).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
        const blob = await c.convertToBlob({ type: 'image/jpeg', quality: .84 });
        postMessage({ id, lum: s / 3 / (d.length / 4), url: new FileReaderSync().readAsDataURL(blob) });
    } catch (x) { postMessage({ id, err: String(x) }); }
};
