// 1.67.0 (Idea 3 Step 0, the user: "Every tab should have its own file. No massive one file anymore."): index.html is only the frame –
// each tab's page (and Settings, and the popups) is its own file. This reads one in at the very spot of its <script> tag, while the
// page is still being read, so everything stays in the same order and every script finds it exactly as before.
// Use: <script src="parts.js" data-part="tabs/home/home.html"></script>
(() => {
    const at = document.currentScript, url = at.dataset.part, x = new XMLHttpRequest();
    x.open('GET', url, false);   // (on purpose: the next scripts need this part in the page)
    // (bug hunt F96) a part that can't be read: one plain line instead of a half-built window that says nothing
    let bad = false; try { x.send(); } catch (_) { bad = true; }
    if (bad || (x.status && (x.status < 200 || x.status >= 300)) || !x.responseText) {
        if (!window.stPartMissing) { window.stPartMissing = true; document.write('<p style="position:fixed;inset:0;z-index:99999;margin:0;padding:40px;background:#0b0a0d;color:#fff;font:15px/1.5 system-ui">A part of steamytoy is missing or blocked, so it can’t start. Download steamytoy again, and check that an antivirus didn’t take a file away.</p>'); }
        throw new Error(`steamytoy: the part ${url} is missing (${x.status})`);
    }
    document.write(x.responseText);
})();
