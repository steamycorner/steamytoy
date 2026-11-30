<p align="center"><img src="docs/brand/steamytoy.svg" width="96" alt="steamytoy logo"></p>

<h1 align="center">steamytoy</h1>

<p align="center"><b>One Windows app for your toy: connect it, vibe with patterns, hotkeys or the music you play,<br>and watch videos with their funscript.</b></p>

<p align="center">By <b>steamycorner</b> · written with AI · MIT License · Alpha</p>

<p align="center">Free and open source · No ads, no tracking, no account · Everything stays on your PC · Works offline</p>

<p align="center"><img src="docs/screenshots/connect.png" width="820" alt="steamytoy – Connect your Toy"></p>

> **18+ only.** steamytoy controls adult toys. It's a free hobby project in **alpha** – early and still changing – provided as is, without warranty.

> **About the code.** steamytoy is designed by steamycorner, a designer (web design, corporate identity, 3D) rather than a
> programmer. The code is written with AI (Claude), and bug fixes are made the same way, so mistakes are possible. Each
> version is tested with real toys before release. Problems can be reported on the [Discord](https://discord.gg/Udg9sNTBHb)
> or here on GitHub.

---

## What it does

**01 · Connect your Toy** – switch your toy on and steamytoy finds it over Bluetooth. No pairing in Windows,
no extra programs (the [Buttplug](https://buttplug.io) engine is built in). If the toy turns off, its output stops at
once and it reconnects by itself when it's back. A search runs for one minute with a countdown, then pauses (no
endless "Searching…"), shows **why the toy may not have been found** – six checks, with the likely ones highlighted from
what Bluetooth saw – and **Search again** starts a new one. Safety caps and timing are remembered per toy.

**02 · steamyvibe** – play without a video.
- **Patterns** for vibrators (bar editor) and **stroke patterns** for strokers (draw the movement as a line).
- **Sound mode:** the toy follows what your PC plays – music, a browser video, a game – or a microphone. Pick
  which speakers, headset or microphone it listens to.
  Vibrators follow the loudness of the frequencies you pick (e.g. just the bass); strokers make one stroke per beat.
- **Triggers:** keyboard keys and mouse buttons 4/5 that hold, toggle or pulse a pattern – also while steamytoy is minimised.

**03 · steamylib** – your video library.
- Every video in the folders you add. Each tile shows at a glance what drives the toy: its own
  **Funscript**, a **steamyscript** (made by steamytoy), or **No script** yet. Favorites, search, hover previews. Using [Eagle](https://eagle.cool)? Add your Eagle library folder like any other – steamytoy recognises it
  and pairs videos and scripts inside it.
- A **folder list** with all your subfolders – and for an Eagle library, Eagle's own folder structure, taken over by itself.
- **Intensity** from calm to wild, worked out from each script's speed – as little bars on the tile, to sort and to filter by.
- A thin **script strip** under every picture shows where the calm and the wild parts are before you open it.
- **Your own tags**, **filters** for length, intensity and tags, and **hide** videos you don't want to see.
- **Tiles or a list** with columns, and a slider for the tile size.
- A **queue**: line up videos (or everything a filter shows), shuffle it, and the next one starts when a video ends.
  **Surprise me** plays a random video – from steamylib or right inside the player.
- **Continue watching** (switch it on in Settings → Library): a row with the videos you stopped half way.

**04 · steamybeat** – videos with funscripts. steamyscripts work best with **PMVs** and other music videos.
- A clean **player** with nothing on top of the picture, per-toy timing, a sync test and fine-tuning per toy –
  for strokers also the **stroke shape**: straight, round (soft at both ends) or peak (a sharp top). The
  sidebar hides for a bigger picture. Drag the script line sideways to move through the video. With a vibrator, a
  pink area under the line shows how strong it will really vibrate, and *Quiet below* turns low parts fully off.
- **steamyhelper:** something on the video that moves like the toy – place it over the spot on screen to see if the
  script fits. A **circle**, a **glow** that changes colour and shape, a **dot**, just **glowing screen edges**, a **glitch** effect (the video splits into colour fringes towards its edges, like through a lens) or a **beat bar** like a rhythm game (Rail, Lane or Converge) – several at once if you like, with your own colours, size,
  opacity, a trail, a flash on every hit, a spotlight and screen-edge glow for maximum visibility – all set in its panel.
- **steamyscripts:** a video without a script gets one written from its music – in seconds, and you can tune it
  while it plays. **No AI**, nothing uploaded: plain sound analysis on your PC. It finds the **tempo** (also when a PMV
  switches songs), lays the beat on the **kick drum**, and recognises the song's parts – **build-ups** (the
  vibration gets stronger and faster with the drum roll), breaks, pumps, grooves and **drops** (the biggest hits
  hardest; trap and half-time drops follow their own kick pattern). A **song map** shows what it heard – click a
  part to jump there. The stroker version is tuned against PMV scripts made by people. Make them for **a whole folder**
  in the background, keep a video's own funscript **and** a steamyscript and switch between them, or let the music
  **fill a funscript's silent parts**.
- **One click, like a person scripted it:** phrases, a quiet beat before every drop, real silence between the hits
  (vibrators), a recipe picked by itself – and the video's cuts in the picture are felt too.
- **Shape it your way:** six recipes (*Slow burn*, *Big drops*, *Rollercoaster*, *Edging* …) or the details: a **mixer** for the song's parts (strength and ½× / 1× / 2× speed for groove, build-ups,
  drops and breaks), how build-ups wind up and drops come in (hit, burst, slam), a big finale, calm moments,
  accents, fills, timing feel, variety, the shape of each hit or stroke – and layers (kick, snare, voices) for
  *Follow the sound*.
- **Close call:** press `C` when you're close – the toy calms down, then comes back in. An **edge mode** for
  steamyscripts holds back every other drop. `N` jumps to the next drop; long parts without action can be skipped.
  Made a new steamyscript? The old one goes to the trash by itself – and any steamyscript can be **deleted** in its card or with a right-click on the video in steamylib (to the trash, never for good).
  Save your favourite settings as a **style** and use them for all new steamyscripts with one button, and **share it as one small
  file** (`.steamystyle`) – others import it with a click or by dropping it onto steamytoy.
  There are **two versions** – one for vibrators (follows the sound) and one for strokers (one clear stroke per beat) –
  and steamytoy plays the one that fits the toy you have connected. The library tiles show which versions exist.
- **What's new:** after a big update a short window lists what changed (small updates only get a note).
  Settings → About → *What's new* shows it any time.

**05 · steamyedit** *(experimental)* – write and fix funscripts yourself. The video (with the steamyhelper) and the
tools on top, a wide timeline below: the song's parts and the **beat as a grid** (from the music), the script with its
points, a mini map of the whole video. Start from the video's funscript, its steamyscript (as a draft) or an empty
script; keys **0–9** put a point at the playhead (snapped to the beat), click and drag points, pick a range and copy,
paste, repeat, mirror, make it softer or stronger, snap it to the beat, smooth or simplify it; undo and redo. Click a
part of the song and fill it with a pattern (every beat, double time, speeding up …) or a **steamyscript** made from
the music with the same settings as in steamybeat (only that part changes), or **record live**: play the
video and move the mouse – the toy follows, and the take is cleaned and snapped to the beat. The toy
plays the edited script while you work, and parts that are too fast for a stroker are marked red (one click slows them
down to your limit). **Back up your scripts first** – steamyedit also puts a copy of a funscript in steamytoy's folder
before it saves over it, and never saves over a steamyscript.

**Always:** a big **Stop** button, plus the **Pause** key or **Esc twice** – everywhere, at once.
A **censored mode** blurs every video and name for safe-for-work screenshots.

| steamyvibe – sound mode | steamylib – library |
|---|---|
| <img src="docs/screenshots/sound.png" alt="steamyvibe in sound mode"> | <img src="docs/screenshots/fun.png" alt="steamylib library (demo names)"> |
| **Privacy & data** | **First start** |
| <img src="docs/screenshots/privacy.png" alt="Settings – Privacy & data"> | <img src="docs/screenshots/welcome.png" alt="Welcome screen with the promise and safety note"> |

The full manual, tab by tab, is in the **[user guide](docs/GUIDE.md)**.

## steamytoy Pro – free, on request

steamyscripts follow the music, so they shine on PMVs. For porn videos **without music** there is **steamytoy Pro**.
**It is not a paid version** – it costs nothing. It just isn't part of the public download: to get it, send
**steamycorner** a message on the **[Discord](https://discord.gg/Udg9sNTBHb)**.

What Pro adds:
- **04 · steamygen** – one tab for every video, with or without music. It decides per part: **the music** where the
  picture has no rhythm of its own (dancing, teasing, fast PMV cuts), **the bodies** where they clearly move – and
  where she moves to the song, her swings land on its beat. A lane over the script shows who leads, a badge on the
  video says it right now, one slider shifts the balance between the music and the bodies.
- **A local AI model** that looks at the video **on your PC** (nothing is uploaded, it works offline): it finds the
  uncovered body parts and follows the bodies' back-and-forth, so the toy moves **with each thrust**.
- **AI view** – boxes over the video show what the AI sees, live; a coloured strip in the script view shows where in
  the video it saw what.

Pro's scripts are called **steamyproscripts** (files `Video steamyproscript vibe.funscript`). Pro runs next to steamytoy with its own settings and library, so you can keep both. Everything else in this README
is the same in Pro.

## Download

Get the newest version from the **[Releases](../../releases)** page. There are two files – the same app, packed two ways:

| | **Installer** · `steamytoy-<version>-setup.exe` | **Portable** · `steamytoy-<version>-portable.exe` |
|---|---|---|
| Best for | most people | trying it out, or PCs where you'd rather not install anything |
| Installing | a short setup – for everyone (Program Files) or only for you | none – double-click and it runs |
| Shortcuts | Start menu, plus a desktop one if you tick it | none – keep the file where you like |
| Uninstall | Windows Settings → Apps, can also delete steamytoy's data | delete the file (and `%APPDATA%\steamytoy` if you want the data gone) |
| Microsoft WebView2 (draws the window) | set up for you if it's missing | must already be there – always the case on Windows 11 |
| Download size | small (≈ 7 MB, packed) | ≈ 26 MB |
| You can tell by | just the version, top left | “Portable” next to the version, top left |
| Updating | run the new setup over the old one | replace the file with the new one |

Both keep your settings, toys and library in the same place (`%APPDATA%\steamytoy`), so you can switch between them
and nothing is lost when you update. "Portable" means *no installation* – your data doesn't travel along with the file.

Windows will probably say *"Windows protected your PC – unknown publisher"*, because the app isn't signed with a paid
certificate. Click **More info → Run anyway**. The source code is all here if you'd like to check it first.

**You need:** Windows 11 (64-bit; Windows 10 should work but isn't tested) and Bluetooth LE.

## Toys

| Toy | Type | Status |
|---|---|---|
| **Lovense Gush 2** | vibrator | tested |
| **The Handy 2 Pro** (Bluetooth) | stroker | tested – leaves Bluetooth mode whenever a connection ends: hold its Action button to connect again |
| ~170 other vibrators, ~12 strokers that Buttplug knows | | should work, untested – marked "untested" in the app |

One toy is active at a time – *Look for another toy* finds a second one and asks whether to switch. Have a toy that works (or doesn't)? Tell us on the [Discord](https://discord.gg/Udg9sNTBHb).

**Toys with more functions.** steamytoy drives two things: a vibration level and a stroke position. When a toy
connects, it decides once which of the toy's functions get them – and leaves everything else alone:

- **Vibrators:** every vibration motor. A toy without a vibration motor uses its thrusting, or else its rotation, as the level.
- **Strokers:** only the main up-and-down axis. Extra axes (twist, roll, pitch …) stay where they are.
- **Never driven:** air pumps, heating, lights, spray.

The toy card shows what it uses and what it leaves alone (e.g. *Uses vibration · leaves alone: rotation*).
**Stop** always stops *everything* on the toy. A toy with nothing steamytoy can drive isn't touched at all – the log
says what it has. When a toy connects, anything it still had running from another app is stopped first.

## Safety

- Start with **low limits** (Settings → Toys: maximum vibration, stroke range, speed limit). They apply to everything.
- **Stop** in the title bar, the **Pause** key or **Esc twice** stop everything at once, also while minimised.
- If Bluetooth drops, steamytoy stops and pauses the video. Switch the toy off on the toy itself if needed.
- For adults, in private, with people who agreed. Follow your toy maker's safety guide.

## Privacy – the promise

steamytoy has **no tracking, no analytics, no account and no server**. It only talks to your toy (Bluetooth) – and, if
you added an Eagle library, to Eagle on the same PC. It works without internet.

**Optional update check** – off until you switch it on (on the first-start screen or in Settings → About). When it's
on, steamytoy asks GitHub once a day for the public list of steamytoy releases and shows a small *Update* button when
a newer version is out. Nothing about you, your toys or your videos is sent – it's a plain request for a public page.
Updating stays your choice: the button only opens the download page.

**Settings → Privacy & data** shows everything it keeps on your PC – settings, library, play history, thumbnails,
sound analysis for steamyscripts, logs, window cache – with size and folder, and deletes each item or all of it with one click. Your videos and
scripts are never touched. Uninstalling with *"Delete the application data"* ticked removes everything.

## Is steamytoy safe?

Here's what you can check yourself, without having to trust anyone:

- **It doesn't go online on its own.** There are two network requests in the code: Eagle on your own PC
  (`localhost:41595`, only if you added an Eagle library), and the optional update check (GitHub's public release
  list, once a day, only if you switched it on – `update.rs`). Everything else is Bluetooth to your toy.
  It works with the internet switched off.
- **The code is readable and public** – all of it is here on GitHub, and you can build the app yourself (see below).
- **Nothing is collected.** There's no server behind steamytoy; everything it remembers stays on your PC
  (Settings → Privacy & data shows all of it).
- **Your limits always win.** Maximum vibration, stroke range and speed limit apply to everything, and Stop works
  at any time.
- **It's written with AI help** by a designer, not a programmer – said openly, and every version is tested with
  real toys before release.

Unsure about something? Ask in the [Discord](https://discord.gg/Udg9sNTBHb).

## Questions, bugs, ideas

Join the **[Discord](https://discord.gg/Udg9sNTBHb)** – that's where steamycorner answers. Bug reports and pull
requests are welcome here on GitHub too.

## Building it yourself

Needs Rust (MSVC toolchain), Visual Studio Build Tools 2022 (C++ workload), Node.js and Python 3.

```powershell
cd app; npm install; cd ..
.\build.ps1 -Test              # tests + build  → release\steamytoy-<version>-portable.exe
.\build.ps1 -Test -Installer   # also the installer → release\steamytoy-<version>-setup.exe
```

Built with [Tauri 2](https://tauri.app) (Rust backend in `app/src-tauri/src`, plain HTML/CSS/JS frontend in
`app/src`) and [Buttplug](https://github.com/buttplugio/buttplug). Opening `app/src/index.html` through a local web
server shows the interface with demo data, for layout work. `build.ps1` also checks the license of every library
before each build (see below).

## License and credits

steamytoy is open source under the **[MIT License](LICENSE)** © steamycorner.

It stands on the shoulders of [Buttplug](https://github.com/buttplugio/buttplug) (BSD-3-Clause, Nonpolynomial),
[Tauri](https://tauri.app) (MIT / Apache-2.0), [cpal](https://github.com/RustAudio/cpal) (Apache-2.0) and about 360
other open-source libraries. All of them, with their full license texts, are in
**[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)** and inside the app (Settings → About → Licenses and credits).
`tools/notices.py` regenerates that file on every build and stops the build if a library with an unsuitable license
(e.g. GPL) ever shows up.

steamytoy isn't made by, endorsed by or connected to Lovense, The Handy, Buttplug / Intiface, Eagle or any toy maker.
Product names are only used to say what works with it.
