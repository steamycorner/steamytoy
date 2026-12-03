<p align="center"><img src="docs/brand/steamytoy.svg" width="96" alt="steamytoy logo"></p>

<h1 align="center">steamytoy</h1>

<p align="center"><b>A free Windows app for Bluetooth adult toys – vibrators and strokers.<br>Play videos with their funscript, let the toy follow your music, or get a script for videos that have none.</b></p>

<p align="center">Free and open source · No ads, no tracking, no account · Everything stays on your PC · Works offline</p>

<p align="center"><b><a href="../../releases">⬇ Download for Windows</a></b> · <a href="docs/GUIDE.md">User guide</a> · <a href="https://discord.gg/Udg9sNTBHb">Discord</a></p>

<p align="center"><img src="docs/screenshots/connect.png" width="820" alt="steamytoy – your toy on top, steamyvibe below"></p>

> **18+ only.** steamytoy controls adult toys and is for adults of legal age where they live – in private, with the
> consent of everyone involved. It's a free hobby project by **steamycorner**, in **alpha** (early, still changing),
> provided as is, without warranty. Read **[Safety](#safety)** before the first use: start low – Stop is always one key away.

---

## What it does

- **Connect your toy** – switch it on and steamytoy finds it over Bluetooth. No pairing in Windows, no extra programs
  (the [Buttplug](https://buttplug.io) engine is built in). A short **sync & speed test** sets its timing and how fast
  it can really go; limits and timing are remembered per toy.
- **steamyvibe – play without a video,** and try it without a toy first: patterns you draw, the toy following what your PC plays (music, a browser
  video, a game) or a microphone, and keys or mouse buttons that hold, toggle or pulse a pattern – also while
  steamytoy is minimised.
- **steamylib – your video library:** every video in your folders. Each tile shows whether it has a script and how calm
  or wild it is, with a strip of its calm and wild parts. Search, tags, filters, favourites and a play queue. It works
  like the Windows Explorer: pick many videos, drag them into folders (their scripts come along), undo with Ctrl + Z.
- **steamygen – the player:** plays a video together with its **funscript** (a file that tells the toy what to do, and
  when). A video without one gets a **steamyscript**, made by steamytoy:
  - **Classic** – from the music, in seconds, **no AI**. Best for PMVs and other music videos. Tune it while it plays,
    or save your settings as a style and share it as one small file.
  - **Pro** *(optional, free)* – a local AI watches the video on your PC. For regular videos too; needs a strong
    graphics card. [More below](#steamygen-pro--optional-free-on-your-pc).
- **Many at once:** drag videos into steamylib's **steamyscript queue** and let them be made one after the other – also
  overnight (the PC stays awake, and can shut down when done).
- **steamyedit** *(experimental)* – write and fix funscripts yourself on a timeline with the music's beat and its
  waveform, much like OpenFunscripter.
- **steamy4k** – makes videos bigger and sharper on your graphics card, up to 4K. The original stays as it is, and its
  scripts come along.
- **Gentle start, clear end:** after Play the toy fades in, and a timer can stop toy and video after the time you set.
- **Short clips loop without a gap,** in the picture, the sound and the script.
- **Always:** a big **Stop** button, the **Pause** key or **Esc twice** – everywhere, at once.
- **Little helpers:** hover any button for what it does and its key · a gamepad works as a remote · the interface
  can be made bigger for large screens · a censored mode for safe-for-work screenshots covers
  videos, pictures and names – you choose how it looks, how strong it is and where.

| steamyvibe – sound mode | steamylib – library |
|---|---|
| <img src="docs/screenshots/sound.png" alt="steamyvibe in sound mode"> | <img src="docs/screenshots/lib.png" alt="steamylib library (demo names)"> |
| **Privacy & data** | **First start** |
| <img src="docs/screenshots/privacy.png" alt="Settings – Privacy & data"> | <img src="docs/screenshots/welcome.png" alt="Welcome screen with the promise and safety note"> |

Every tab in detail: **[user guide](docs/GUIDE.md)**.

## Download

Get the newest version from the **[Releases](../../releases)** page. **Not sure which file? Take the installer**
(`…-setup.exe`). The portable file is the same app without installing:

| | **Installer** · `steamytoy-<version>-setup.exe` | **Portable** · `steamytoy-<version>-portable.exe` |
|---|---|---|
| Best for | most people | trying it out, or PCs where you'd rather not install anything |
| Installing | a short setup – for everyone (Program Files) or only for you | none – double-click and it runs |
| Shortcuts | Start menu, plus a desktop one if you tick it | none – keep the file where you like |
| Uninstall | Windows Settings → Apps, can also delete steamytoy's data | delete the file (and `%APPDATA%\steamytoy` if you want the data gone) |
| Microsoft WebView2 (draws the window) | set up for you if it's missing | must already be there – always the case on Windows 11 |
| Updating | run the new setup over the old one | replace the file with the new one |

Both keep your settings, toys and library in the same place (`%APPDATA%\steamytoy`), so you can switch between them
and nothing is lost when you update.

Windows will probably say *"Windows protected your PC – unknown publisher"*, because the app isn't signed with a paid
certificate. Click **More info → Run anyway**. The source code is all here if you'd like to check it first.

**You need:** Windows 11 (64-bit; Windows 10 should work but isn't tested) and Bluetooth LE. For **steamygen Pro** also
a graphics card with at least 6 GB of its own memory (8 GB or more recommended – an NVIDIA RTX 3060 or better, or a
similar AMD card) and about 10 GB of free disk space for its AI models.

## steamygen Pro – optional, free, on your PC

Classic follows the music, so it fits PMVs. For **regular videos** – where the people on screen, not the music, set the
rhythm – steamygen has a second tab: **Pro**. **It is not a paid version – it costs nothing.** It's called Pro because
it needs a **strong graphics card**: on an RTX 4090 a 1-minute clip takes about 2 to 3 minutes, once per video. The first
click on Pro explains it and checks your graphics card. **Not into AI?** One click hides everything about Pro
(Settings → Playback brings it back).

- **It decides per part:** the music where the picture has no rhythm of its own (dancing, teasing, fast cuts), the
  movement on screen where people clearly move. A lane over the script shows which one leads; one slider shifts the
  balance.
- **Reveals build up:** it starts low while something is still covered, pauses for a moment and hits on the exact frame.
- **It follows hands:** where a hand does the work, the script follows its palm or fingertips. **AI view** shows what the
  AI sees, down to every finger.
- **Who turns you on?** Women, men or everyone: only a body you picked makes your toy stronger, every movement is still
  followed. Your choice stays on your PC and is never in a script.
- **Local AI models** look at the video **on your PC** – nothing is uploaded, it works offline. Videos without sound
  work too.
- **The models aren't part of the download.** Pro's window fetches them in one click (about 10 GB, once) and first lists
  **every file with its maker, where it comes from and its license**. Every file is checked against its fingerprint.
  A short speed test then tells you how long a 1-minute clip takes on your PC.

## Toys

| Toy | Type | Status |
|---|---|---|
| **Lovense Gush 2** | vibrator | tested |
| **The Handy 2 Pro** (Bluetooth) | stroker | tested – leaves Bluetooth mode whenever a connection ends: hold its Action button to connect again |
| ~170 other vibrators and ~12 other strokers that Buttplug knows | vibrator / stroker | should work, untested – marked "untested" in the app |

steamytoy uses a toy's vibration or its up-and-down stroke and leaves its other functions (heating, lights, extra
axes) alone – the toy card shows what it uses. One exception you switch on yourself: the **Lovense Max / Max 2's air
pump** *(new, not tried with a real toy yet)*. Have a toy that works (or doesn't)? Tell us in the
[Discord](https://discord.gg/Udg9sNTBHb). More in the [list of toys](docs/TOYS.md).

**Funscripts of every kind:** 1.0, 1.1 and 2.0 files, their chapters and bookmarks, and scripts made for vibrators
(`Clip.vib.funscript`). One made for strokers can get a version for vibrators. steamyscripts are saved next to the video (or in one folder), and you pick how they're named –
also so other players load them (`Clip.funscript`, and `Clip.vib.funscript` for the vibrator version).

## Safety

- Start with **low limits** (Settings → Toys: maximum vibration, stroke range, speed limit). They apply to everything.
- **Stop** in the title bar, the **Pause** key or **Esc twice** stop everything at once, also while minimised. No Pause
  key on your laptop? Use Esc twice.
- Test a stroker **empty first**, with a low speed limit. A steamyscript made for vibrators never moves a stroker, because it
  can be far too fast; steamygen makes a version for each.
- Stop if anything hurts, feels numb or uncomfortable. Don't fall asleep with a toy running or leave it running
  unattended – the overnight queue only makes scripts, it doesn't play them.
- If Bluetooth drops, steamytoy stops and pauses the video. Switch the toy off on the toy itself if needed.
- If steamytoy's window hangs while a video plays, the toy stops after 5 seconds. After the PC slept, it stays off.
- **Only the button on the toy itself is a real emergency stop.** [What happens when something fails](docs/GUIDE.md#what-happens-when-something-fails)
- Follow your toy maker's safety guide. Use at your own risk (see the [MIT License](LICENSE)).

## Privacy and trust

steamytoy has **no tracking, no analytics, no account and no server**. It talks to your toy over Bluetooth, works
without internet, and only goes online when you ask it to: the optional update check (off until you switch it on –
at the start and once a day it asks GitHub for the public list of steamytoy releases; nothing about you is sent), steamygen Pro's model
download (when you start it), steamy4k's upscaling model (once, the first time its queue needs it), and links you click
(they open in your browser).

**Settings → Privacy & data** lists everything steamytoy keeps on your PC, with size and folder, and deletes each item
or all of it with one click. Your videos and the scripts next to them are never touched. Uninstalling with *"Delete
the application data"* ticked removes everything.

### Check it yourself

- **These are all the network requests in the code:**
  - the optional update check – GitHub's public release list, at the start and once a day, only if you switched it on (`update.rs`);
  - steamygen Pro's model download, only when you start it: each file from where its maker or converter publishes it
    (GitHub, Hugging Face, OpenMMLab); for FFmpeg, GitHub is first asked which build is the newest (`models.rs`);
  - steamy4k's Real-ESRGAN model (34 MB for *Natural*, 2.4 MB for *Sharp* or *Clean*), once, the first time its queue
    needs it – from this repository's releases, plus FFmpeg if it isn't there yet (`models.rs`). Every downloaded file
    is checked against its SHA-256 fingerprint;
  - Pro's scene model runs as a small server on your own PC (`localhost`), so nothing leaves it (`caption.rs`);
  - Eagle on your own PC (`localhost:41595`), only if you added an Eagle library (`library.rs`).
- **The code is public and readable** – all of it is here, and you can build the app yourself (below).
- **About the code:** steamytoy is designed by steamycorner, a designer (web design, corporate identity, 3D) rather than
  a programmer. The code is written with AI (Claude), so mistakes are possible. steamytoy is tested with a
  Lovense Gush 2 and The Handy 2 Pro; what wasn't tried with a real toy yet says so. Report problems in the
  [Discord](https://discord.gg/Udg9sNTBHb) or here on GitHub.

## Questions, bugs, ideas

Join the **[Discord](https://discord.gg/Udg9sNTBHb)** – that's where steamycorner answers. Bug reports and pull requests
are welcome here on GitHub too.

## Building it yourself

Needs Rust (MSVC toolchain), Visual Studio Build Tools 2022 (C++ workload), Node.js and Python 3.

```powershell
cd app; npm install; cd ..
.\build.ps1 -Test              # tests + build  → release\steamytoy-<version>-portable.exe
.\build.ps1 -Test -Installer   # also the installer → release\steamytoy-<version>-setup.exe
```

Built with [Tauri 2](https://tauri.app) (Rust backend in `app/src-tauri/src`, plain HTML/CSS/JS frontend in `app/src`)
and [Buttplug](https://github.com/buttplugio/buttplug). Opening `app/src/index.html` through a local web server shows
the interface with demo data, for layout work. `build.ps1` checks the license of every library before each build.

## License and credits

steamytoy is open source under the **[MIT License](LICENSE)** © steamycorner.

It is built on [Buttplug](https://github.com/buttplugio/buttplug) (BSD-3-Clause, Nonpolynomial),
[Tauri](https://tauri.app) (MIT / Apache-2.0), [cpal](https://github.com/RustAudio/cpal) (Apache-2.0) – about 400
open-source libraries in all. All of them, with their full license texts, are in
**[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)** and inside the app (Settings → About → Licenses and credits).
`tools/notices.py` regenerates that file on every build and stops the build if a library with an unsuitable license
(e.g. GPL) ever shows up.

**steamygen Pro's and steamy4k's AI models are not part of steamytoy** and not covered by its MIT license. Each one is
downloaded from its maker or the converter that publishes it (CoTracker3 and the Real-ESRGAN upscalers as our
conversions, from this repository's releases) and keeps its own license – the app lists them all with links (among
them NudeNet under AGPL-3.0, Meta's CoTracker3 under CC BY-NC 4.0 – non-commercial only – JoyCaption, built with
Llama 3.1, under the Llama 3.1 Community License, and Real-ESRGAN under BSD-3-Clause).

steamytoy isn't made by, endorsed by or connected to Lovense, The Handy, Buttplug / Intiface, Eagle or any toy maker.
Product names are only used to say what works with it; all product names and trademarks belong to their owners.
