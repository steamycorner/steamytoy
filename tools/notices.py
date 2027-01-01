"""Builds THIRD-PARTY-NOTICES.txt: every library compiled into steamytoy.exe, its license
and the full license texts. Run by build.ps1 before each build (needs only cargo and the
crate sources cargo has already downloaded – nothing is fetched).

    python -I tools\\notices.py          -> writes THIRD-PARTY-NOTICES.txt + app\\src\\licenses.txt
    python -I tools\\notices.py --check  -> exit 1 if a library has a license we haven't allowed
"""
import collections, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TAURI = os.path.join(HERE, "app", "src-tauri")

# Licenses that let us ship an Apache-2.0-licensed, open-source app (all permissive or file-level).
# Anything else (GPL, AGPL, LGPL, SSPL, "unknown", ...) stops the build until a human looks.
ALLOWED = {"MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "0BSD",
           "Unlicense", "CC0-1.0", "BSL-1.0", "Unicode-3.0", "Unicode-DFS-2016",
           "CDLA-Permissive-2.0", "MPL-2.0"}

LICENSE_FILE = re.compile(r"(?i)^(licen[cs]e|copying|copyright|notice|unlicense)")

MIT = """Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE."""

# Linked into the exe by webview2-com-sys (WebView2LoaderStatic.lib). Text from
# https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3485.44/License
WEBVIEW2 = """Microsoft WebView2 SDK (WebView2Loader, linked statically)

Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are
permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of
  conditions and the following disclaimer.
* Redistributions in binary form must reproduce the above copyright notice, this list of
  conditions and the following disclaimer in the documentation and/or other materials
  provided with the distribution.
* The name of Microsoft Corporation, or the names of its contributors may not be used to
  endorse or promote products derived from this software without specific prior written
  permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS
OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE
GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED
AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED
OF THE POSSIBILITY OF SUCH DAMAGE."""

# Linked into the exe by ort (ONNX Runtime, it runs the AI models). The version stands in ort-sys' own list (build/download/dist.tsv).
# License text: https://github.com/microsoft/onnxruntime/blob/v1.31.0/LICENSE
ONNX = "ONNX Runtime 1.31.0, with the DirectML provider\n\nMIT License\n\nCopyright (c) Microsoft Corporation\n\n" + MIT


def spdx_ids(expr):
    return set(re.findall(r"[A-Za-z0-9.\-]+", (expr or "").replace("/", " OR "))) - {"OR", "AND", "WITH"}


def ok(expr):
    """True if at least one choice of an OR expression is fully allowed (AND = all parts)."""
    if not expr:
        return False
    for choice in re.split(r"\s+OR\s+|/", expr.replace("(", "").replace(")", "")):
        parts = [p.strip() for p in choice.split(" AND ")]
        if all(p in ALLOWED for p in parts):
            return True
    return False


def shipped_crates():
    meta = json.loads(subprocess.run(
        ["cargo", "metadata", "--format-version", "1", "--locked",
         "--filter-platform", "x86_64-pc-windows-msvc"],
        cwd=TAURI, capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    pk = {p["id"]: p for p in meta["packages"]}
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    root = meta["resolve"]["root"]
    seen, stack = set(), [root]
    while stack:  # follow normal (shipped) dependencies only, not build/dev tools
        i = stack.pop()
        if i in seen:
            continue
        seen.add(i)
        stack += [d["pkg"] for d in nodes[i]["deps"] if any(k["kind"] is None for k in d["dep_kinds"])]
    seen.discard(root)
    return sorted((pk[i] for i in seen), key=lambda p: (p["name"], p["version"]))


def crate_dir(p):
    return os.path.dirname(p["manifest_path"])


def license_texts(p, by_name):
    """[(title, text)] for one crate: its own files, else a sibling crate of the same project,
    else the standard text with the copyright line from its own sources."""
    d = crate_dir(p)
    files = sorted(f for f in os.listdir(d) if LICENSE_FILE.match(f) and os.path.isfile(os.path.join(d, f)))
    lic = p.get("license") or ""
    if len(files) > 1 and "MIT" in spdx_ids(lic) and re.search(r"\bOR\b|/", lic):
        # dual-licensed "MIT OR …": we take the MIT option, so its text (+ any NOTICE) is enough
        mit = [f for f in files if re.search(r"(?i)mit|notice|copyright", f)]
        if any(re.search(r"(?i)mit", f) for f in mit):
            files = mit
    if files:
        return [(f, open(os.path.join(d, f), encoding="utf8", errors="replace").read().strip()) for f in files]

    name = p["name"]
    if name.startswith("buttplug"):  # the full BSD-3 text sits in each Buttplug crate's README
        rd = open(os.path.join(d, "README.md"), encoding="utf8").read()
        m = re.search(r"Copyright \(c\) 2016.*?SUCH DAMAGE\.", rd, re.S)
        if m:
            return [("BSD-3-Clause (from the crate's README)", m.group(0).strip())]
    sibling = {"jsonschema-value": "jsonschema", "jsonschema-regex": "jsonschema",
               "alloc-stdlib": "alloc-no-stdlib", "selectors": "cssparser"}.get(name)
    if sibling and sibling in by_name:
        return [(f"{t} (same project: {sibling})", x) for t, x in license_texts(by_name[sibling], by_name)]
    if "MIT" in spdx_ids(p.get("license")):
        who = ", ".join(a.split("<")[0].strip() for a in p.get("authors") or []) or \
            f"the {p.get('repository') or name} contributors"
        return [("MIT (standard text; the published crate has no license file)", f"Copyright (c) {who}\n\n{MIT}")]
    return []


def main():
    crates = shipped_crates()
    by_name = {p["name"]: p for p in crates}
    bad = [p for p in crates if not ok(p.get("license"))]
    if bad:
        for p in bad:
            print(f"NOT ALLOWED  {p['name']} {p['version']}: {p.get('license') or p.get('license_file')}")
        sys.exit(1)
    if "--check" in sys.argv:
        print(f"licenses ok ({len(crates)} libraries)")
        return

    groups = collections.OrderedDict()  # identical license text -> crates using it
    missing = []
    for p in crates:
        texts = license_texts(p, by_name)
        if not texts:
            missing.append(p)
        for title, text in texts:
            key = re.sub(r"\s+", " ", text)
            groups.setdefault(key, {"text": text, "title": title, "crates": []})["crates"].append(p)
    if missing:
        for p in missing:
            print(f"NO LICENSE TEXT  {p['name']} {p['version']} ({p.get('license')})")
        sys.exit(1)

    out = []
    w = out.append
    w("steamytoy – third-party notices")
    w("=" * 31)
    w("")
    w("steamytoy is made by steamycorner and released under the Apache License 2.0; its text stands at")
    w("the start of the license texts below. steamytoy is built with open-source libraries. Each one keeps its own")
    w("license and copyright; the full license texts follow the list. None of their")
    w("authors made, endorse or are connected to steamytoy.")
    w("")
    w("Libraries under the MPL-2.0 (Symphonia, cssparser, selectors, dtoa-short, option-ext) are")
    w("used unchanged; their source code is available from the repository linked next to")
    w("each of them.")
    w("")
    w("buttplug_server and buttplug_server_hwmgr_btleplug (BSD-3-Clause) are changed by steamytoy: Stop always")
    w("reaches the toy, commands go out quicker, a toy is let go cleanly, the Handy uses its full stroke, and more.")
    w("The changed source and the list of every change (STEAMYTOY-CHANGES.md) are in app/src-tauri/vendor.")
    w("")
    # 1.3.19 – the AI model files steamytoy downloads on demand (Beat's two small AIs, upscale): not in the exe, each
    # with its maker and license (the same as the download windows show)
    w("AI model files – not part of the exe; downloaded only when you ask for them (Beat's two small AIs,")
    w("upscale), each checked against its SHA-256 fingerprint, each under its own license:")
    w("")
    for line in [
        "NudeNet 640m / 320n (notAI-tech)  –  AGPL-3.0  –  https://github.com/notAI-tech/NudeNet",
        "Beat This! (JKU Linz), ONNX by musetric  –  MIT  –  https://github.com/CPJKU/beat_this",
        "FFmpeg, build by BtbN (a program of its own, steamytoy only starts it)  –  LGPL-3.0  –  https://github.com/FFmpeg-Builds/FFmpeg-Builds",
        "Real-ESRGAN x2plus, general-x4v3 and general-wdn-x4v3 (Xintao Wang), half-precision ONNX by steamycorner  –  BSD-3-Clause  –  https://github.com/xinntao/Real-ESRGAN",
        "2xNomosUni SPAN multijpg (Philip Hofmann, Helaman)  –  CC-BY-4.0  –  https://github.com/Phhofm/models",
        "RIFE 4.25 (Zhewei Huang, hzwer), ONNX file from AmusementClub/vs-mlrt  –  MIT  –  https://github.com/hzwer/Practical-RIFE",
    ]:
        w("  " + line)
    w("")
    w("Real-ESRGAN – BSD 3-Clause License")
    w("Copyright (c) 2021, Xintao Wang. All rights reserved.")
    w("Redistribution and use in source and binary forms, with or without modification, are permitted")
    w("provided that the following conditions are met: 1. Redistributions of source code must retain the")
    w("above copyright notice, this list of conditions and the following disclaimer. 2. Redistributions in")
    w("binary form must reproduce the above copyright notice, this list of conditions and the following")
    w("disclaimer in the documentation and/or other materials provided with the distribution. 3. Neither")
    w("the name of the copyright holder nor the names of its contributors may be used to endorse or")
    w("promote products derived from this software without specific prior written permission.")
    w("THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS \"AS IS\" AND ANY EXPRESS OR")
    w("IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND")
    w("FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR")
    w("CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL")
    w("DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,")
    w("DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER")
    w("IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT")
    w("OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.")
    w("")
    # 1.79.0 – the steam in steamygen's player (app/src/tabs/gen/steam.js): the fluid's steps and shaders
    w("WebGL Fluid Simulation (Pavel Dobryakov)  –  MIT  –  https://github.com/PavelDoGreat/WebGL-Fluid-Simulation")
    w("(parts of it, changed, make the steam in steamygen's player)")
    w("")
    w("MIT License")
    w("")
    w("Copyright (c) 2017 Pavel Dobryakov")
    w("")
    w("Permission is hereby granted, free of charge, to any person obtaining a copy of this software and")
    w("associated documentation files (the \"Software\"), to deal in the Software without restriction, including")
    w("without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell")
    w("copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the")
    w("following conditions:")
    w("")
    w("The above copyright notice and this permission notice shall be included in all copies or substantial")
    w("portions of the Software.")
    w("")
    w("THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT")
    w("LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO")
    w("EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER")
    w("IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR")
    w("THE USE OR OTHER DEALINGS IN THE SOFTWARE.")
    w("")
    w(f"{len(crates)} libraries compiled into steamytoy.exe:")
    w("")
    for p in crates:
        repo = p.get("repository") or ""
        w(f"  {p['name']} {p['version']}  –  {p.get('license')}" + (f"  –  {repo}" if repo else ""))
    w("")
    w("Also inside the exe:")
    w("")
    w("  ONNX Runtime 1.31.0 (Microsoft), runs the AI models  –  MIT  –  https://github.com/microsoft/onnxruntime")
    w("    what it is built from: https://github.com/microsoft/onnxruntime/blob/v1.31.0/ThirdPartyNotices.txt")
    w("  WebView2 loader (Microsoft)  –  BSD-3-Clause  –  https://www.nuget.org/packages/Microsoft.Web.WebView2")
    w("  SQLite, inside libsqlite3-sys  –  public domain  –  https://sqlite.org/copyright.html")
    w("  The Rust standard library  –  MIT OR Apache-2.0  –  https://github.com/rust-lang/rust")
    w("")
    w("Not part of the exe, but needed to run it: Microsoft Edge WebView2 Runtime (built into")
    w("Windows 11) and the video codecs of Windows.")
    w("")
    w("")
    w("License texts")
    w("=" * 13)
    w("")
    w("-" * 78)
    w("steamytoy itself")
    w("")
    w(open(os.path.join(HERE, "NOTICE"), encoding="utf8").read().strip())
    w("")
    w(open(os.path.join(HERE, "LICENSE"), encoding="utf8").read().strip("\n"))
    w("")
    w("-" * 78)
    w(ONNX)
    w("")
    w("-" * 78)
    w(WEBVIEW2)
    w("")
    for g in groups.values():
        w("-" * 78)
        names = ", ".join(f"{p['name']} {p['version']}" for p in g["crates"])
        w(f"Used by: {names}")
        w(f"[{g['title']}]")
        w("")
        w(g["text"])
        w("")
    text = "\n".join(out) + "\n"
    for path in (os.path.join(HERE, "THIRD-PARTY-NOTICES.txt"), os.path.join(HERE, "app", "src", "licenses.txt")):
        with open(path, "w", encoding="utf8", newline="\n") as f:
            f.write(text)
    print(f"notices: {len(crates)} libraries, {len(groups) + 3} license texts")


if __name__ == "__main__":
    main()
