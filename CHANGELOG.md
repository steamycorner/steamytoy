# steamytoy – version history

Newest first.

## 0.28.18 — 2026-11-30

- **Your styles keep all their settings** – after a restart a saved style only had its basic settings left (tempo, strength, frequencies …); song parts, groove, hit shape and layers were lost. They're kept now (styles saved before keep what they still have). Putting a style on a video also keeps the cuts steamytoy already found.

## 0.28.17 — 2026-11-30

- **The script view shows where 100 % is** – a faint line at the top, and a dashed *your max* line when your Strength or the toy's max vibration keeps it lower (a hit at 100 % used to look like 60 % without saying why).
- **Favoriting in steamylib no longer opens another video** – the tiles re-sort right after the click, and a click in that moment could open the video that slid into the place. And while a steamyscript is still being made, opening another video asks first (it stops the making).

## 0.28.16 — 2026-11-30

- **Deleting a steamyscript in steamylib keeps you in steamylib** – if that video was open in the player, it used to jump to the player page. Now the video quietly switches to its funscript (or no script) in the background, at the same spot.

## 0.28.15 — 2026-11-30

- **The sidebar no longer jumps** – moving the mouse over a slider used to unfold its labels and push everything below it down, so the next slider ran away from the mouse (very noticeable with the Kick / Snare / Voices layers). The labels keep their space now and only fade in.

## 0.28.14 — 2026-11-30

- **Seamless loops** – with *Loop the whole video* (R) on, the toy goes straight from the end back into the start. It used to hang for a moment at the loop point (a gap at the end, a glide at the start), which broke the feel of short looping PMVs.

## 0.28.13 — 2026-11-30

- **Simpler steamyscript names** – new ones are saved as `Video steamyscript vibe.funscript` (who made it · for which toy), with one icon for every steamyscript. Names from before (`… beat vibe`, `steamytoy-auto-script`, …) keep working.

## 0.28.12 — 2026-11-30

- **steamytoy Pro: steamygen** – Pro's two script tabs are one now. steamygen decides per part of the video: **the music** where the picture has no rhythm of its own (dancing, teasing, fast PMV cuts), **the bodies** where they clearly move – and where she moves to the song, her swings land on its beat. A lane over the script shows who leads, a badge on the video says it right now, one slider shifts the balance. (Pro is free – ask steamycorner on the Discord.)
- steamyscripts with the newer names (`… gen vibe`) are recognised in steamylib.

## 0.28.11 — 2026-11-30

- **Delete a steamyscript right in steamylib** – right-click a video: each of its steamyscripts has its own *Delete …* entry (with how it was made and for which toy when there are several). It asks first and goes to the trash, never for good – like in its card.

## 0.28.10 — 2026-11-30

- **Clear names for steamyscripts** – every steamyscript in steamylib, in its card and on the Make button shows what it is, with an icon: **bars** = made from the music. New ones are saved as `Video steamyscript beat vibe.funscript` (who made it · how · for which toy); older names like `steamytoy-auto-script` keep working, and a name setting that still said the old default moves to the new one.

## 0.28.9 — 2026-11-30

- **Delete a steamyscript** – in its card under *More · file name, reset, delete*. It asks first and never deletes for good: a steamyscript in an Eagle library goes to Eagle's trash, any other to steamytoy's *deleted steamyscripts* folder. Your videos and real funscripts are never touched.
- **No more old versions piling up** – making a new steamyscript for a video moves its older one (for the same kind of toy) to the trash, so only the newest stays.
- **"Made with an older steamytoy"** – when a newer steamytoy makes better steamyscripts, older ones say so in their card with a *Rebuild it* button. Nothing changes by itself (Undo brings the old one back).

## 0.28.8 — 2026-11-30

- **Thumbnails show the whole picture** – a vertical video is no longer cut to fit its tile; a soft, blurred copy of the picture fills the space beside it. The hover preview shows the whole picture too.
- The texts say it right: steamytoy works with around 180 Bluetooth toys that vibrate or stroke – tested with the Lovense Gush 2 and The Handy 2 Pro.

## 0.28.7 — 2026-11-30 · first public alpha

The first version on GitHub. steamytoy was built and tested privately before that (versions 0.1 – 0.14, with the
real Lovense Gush 2 and The Handy 2 Pro) – this is everything it does now.

**Toys**
- Toys that vibrate or stroke – around 180 Bluetooth toys the built-in engine (Buttplug) knows, tested with the Lovense Gush 2 and The Handy 2 Pro – no Intiface, no account, works offline.
- Finds a toy by itself within a one-minute search, reconnects after a drop, and has a help panel when nothing is found.
- A first-time setup for every toy: its limits (with a try on the real toy each), then the toy timing. Limits and timing per toy, with a sync test; the parts of a bar a limit locks are marked, with the reason. **Stop**, the **Pause** key or **Esc twice** stop everything at once.
- The Handy stops exactly where each move ends – it never runs on to the end of its stroke.
- Strokers never move faster than your speed limit – checked right before every move goes out, from where the toy really is. Busy lines (tiny wiggles, lines that follow a sound) are calmed for strokers: only real turns are played.
- Toys with more functions are driven carefully: only the vibration motors or a stroker's main axis.
- Two toys: when a second one is switched on, steamytoy says so and switches to it when you want.
- Tested with the Gush 2 and the Handy 2 Pro. Other Bluetooth toys that Buttplug knows may work, but aren't tested yet.

**steamyvibe** – vibration and stroke patterns, a stroke pattern editor, and **Sound mode** (the toy follows what the PC plays or a microphone).

**steamylib** – your video folders and Eagle libraries (with Eagle's own folders, remembered with your filters, sort and tile size): which videos have a script, intensity, a script strip per video, tags, filters, list view, queue, continue watching, *Surprise me*, and **Check scripts** (funscripts that don't fit their video, missing files, duplicates).

**steamybeat – the player**
- Plays videos with their funscripts; a script view under the video (zoom it, drag it taller) and a heatmap; drag the script view to move through the video; back to the start with one click (Home); A–B loop; timing per video; feel settings per toy (range, speed limit, stroke shape, vibration curve, quiet below …). A funscript made by a person plays exactly as it was made – changing its feel makes a steamyscript for the video (recommended), or changes only how the funscript plays (the file is never changed).
- One panel on the right with three tabs – Video · How it feels · Timing; *How it feels* has your toy's feel on top and the steamyscript right under it. Cards you can fold, each header shows a short summary of what's set. The steamyhelper panel has tabs, one per helper.
- **Close call** (C): the toy calms down for a while, then comes back in. **N** jumps to the next drop. Parts without action can be skipped, or a funscript's silent parts filled with the music.
- **Timing check** for funscripts: finds the music's beat and suggests the timing that puts the script on it. A **gamepad** works as a remote (A play, B close call, Start stops everything).
- **steamyhelper:** something on the video that moves like the toy – Circle, Glow, Dot, Edges (only the screen edges light up), **Glitch** (chromatic aberration: the video splits into colour fringes towards its edges – five looks) or **Beat bar** (Rail, Lane or Converge), with your colours. Several at once if you like.

**steamyscripts** – scripts written from a video's music, for videos without one
- No AI and nothing uploaded: plain sound analysis on your PC.
- Finds the tempo (also when a PMV switches songs), puts the beat on the kick drum, and recognises the song's parts – build-ups get stronger and faster, drops hit hardest, trap and half-time drops follow their own kick pattern, breaks and pumps calm down.
- A version for vibrators and one for strokers (the stroker version is tuned against PMV scripts made by people); a song map shows what it heard.
- One click, like a person scripted it: the song's phrases, a quiet moment before every drop, real silence between the hits for vibrators, a recipe picked by itself, and the video's cuts felt on the beat. Short loops find their beat too.
- Shape it your way: six recipes (Slow burn, Big drops, Rollercoaster, Edging …) or the details – a mixer for the song's parts (strength and ½× / 1× / 2× speed for groove, build-ups, drops and breaks), how build-ups wind up and drops come in (hit, soft, burst, slam), breaks, a big finale, calm moments, accents, fills, timing feel, variety, hit and stroke shape, and kick / snare / voice layers for *Follow the sound*.
- Tune it while it plays – the video's steamyscript saves itself (Undo brings back how it was); styles to keep – into the style you're in or as a new one, all in one Styles window, with your steamyhelper look (which helpers are on and how they look) unless you switch that off; share them as one file and use for every new steamyscript (each style has a vibrator and a stroker version – a big warning before a vibrator-only style goes on a stroker); edge mode; make them for a whole folder in the background; keep a video's own funscript and a steamyscript and switch between them.

**steamytoy Pro** – free, on request (not a paid version; send steamycorner a message on the [Discord](https://discord.gg/Udg9sNTBHb)): adds **steamygrind** for videos without music – it follows the action (movement, moans, slaps) – and a **local AI model** on your PC that finds uncovered body parts and makes the toy follow the bodies' thrusts, with a live AI view.

**steamyedit** *(experimental)* – write and fix funscripts: the video with the steamyhelper, a timeline with the song's beat grid and parts, keys 0–9 for points, copy / paste / repeat / mirror / snap / smooth / simplify, patterns or an automatic steamyscript per picked part (same settings as steamybeat), record live with the mouse, editor-style controls (drag to move the view, Ctrl + wheel to zoom, Shift + drag to pick, arrow keys move points), undo, the toy playing along, red marks where a stroker would be too fast. Back up your scripts first – steamyedit keeps a copy before it saves over a funscript and never saves over a steamyscript.

**Privacy and the rest**
- Settings → Privacy & data shows everything steamytoy keeps and deletes it with one click. Censored mode for SFW screenshots.
- Behaves like an app, not a web page: no browser menus, suggestion lists or browser keys.
- An optional update check (off by default) and a *What's new* window after big updates.
- Two downloads: an installer and a portable exe.
