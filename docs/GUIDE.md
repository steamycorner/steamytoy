# steamytoy – user guide

Everything steamytoy can do, tab by tab. New here? Start with the [README](../README.md).

- [Connect your toy](#connect-your-toy)
- [1 · steamyvibe](#1--steamyvibe)
- [2 · steamylib](#2--steamylib)
- [3 · steamygen – Classic and Pro](#3--steamygen--classic-and-pro)
- [4 · steamyedit](#4--steamyedit-experimental)
- [steamygen Pro](#steamygen-pro-optional-free)
- [5 · steamy4k](#5--steamy4k)
- [Safety and stopping](#safety-and-stopping)
- [What happens when something fails](#what-happens-when-something-fails)
- [Bluetooth tips](#bluetooth-tips)
- [Censored mode](#censored-mode-sfw-screenshots)
- [Settings, backup and your data](#settings-backup-and-your-data)

---

## Connect your toy

The toy sits on top of the first tab, steamyvibe. *Toys & connection* on its right holds the rest: your toys, the settings for the
connection, the help when nothing was found, and the log.

- Switch your toy on – any Bluetooth toy that vibrates or strokes and that Buttplug knows (tested: the **Gush 2** and the **Handy 2 Pro**). steamytoy finds it by itself (don't pair it in Windows' Bluetooth settings).
- **The first time a toy connects, a short setup** walks you through its limits – the Gush: *Max vibration* (with
  *Feel it*); the Handy: the *range* (*Go to the lowest / highest*, *Try the range*) and the *speed limit* (*Try it*) –
  and then the **toy timing** (the sync test, or later). The toy never goes past these limits, whatever plays. *Skip*
  keeps the defaults; **Settings → Toys → Set up again** runs it once more.
- **Locked parts of a bar are marked:** where a limit stops a slider – the speed limit above your toy's cap, the
  range outside its safety range, the feel settings of a funscript that plays as made – that part of the bar is amber,
  and a line under it says why (with a link to Settings → Toys).
- **Only one toy is active.** While one is connected, steamytoy doesn't scan Bluetooth (steadier connection). To use
  a second toy, press **Look for another toy** (*Toys & connection*) and switch it on: within a minute a notice asks
  whether to switch to it. **Switch** makes it the active toy; **Not now** lets go of it completely.
- **Toys with more functions:** steamytoy decides once, when the toy connects, what it drives – every vibration motor
  (or, without one, thrusting, else rotation), or on a stroker only the main up-and-down axis. Twist/roll/pitch axes,
  air pumps, heating, lights and spray are never driven. *Toys & connection* says *Uses … · leaves alone: …*, and the log
  says the same. Stop always stops everything on the toy. A toy with nothing steamytoy can drive is left alone (the
  log names its functions). On connect, anything the toy still had running is stopped first.
- **Disconnect** really lets go of the toy (its Bluetooth link is closed) and doesn't reconnect by itself – the card
  says *Disconnected*; **Connect my toy** connects it again. Closing steamytoy lets go of every toy the same way.
- **Auto-reconnect:** if the toy turns off, its output stops right away. Turn it back on and it reconnects within
  seconds, with your settings, without restarting steamytoy.
- **One-minute search:** steamytoy looks for a toy for one minute (at start, and after a toy is lost), with a
  countdown beside the toy. If nothing turns up, the search pauses and Bluetooth rests. Switch your toy on and press
  **Connect my toy** for another minute. The same button is in the title bar and under *Preview*.
- **If your PC's Bluetooth is stuck** (a toy connects, doesn't answer and drops again, or Windows says the adapter has failed), steamytoy doesn't
  search by itself. Switch the toy off and on, then Bluetooth in Windows, then press *Connect my toy*. If that doesn't help, shut the PC down and
  unplug it for a minute.
- **Why wasn't it found?** This button comes when a search ends without a toy. It lists six checks: Bluetooth on, the
  toy on and ready (Lovense light blinking; the Handy in Bluetooth mode), no other app or phone holding it, not paired
  in Windows, close enough, and the Bluetooth adapter and its driver. Steps that fit what steamytoy saw are
  highlighted: no adapter or no devices at all → Bluetooth and driver; a toy signal that didn't connect → another app
  or Windows pairing; other devices but no toy → the toy itself, other apps, distance. Plus two toy tips: a renamed
  Lovense toy (its original name starts with `LVS-`) and the Handy's Legacy Bluetooth mode on firmware 4.
- The line under the log shows how many Bluetooth devices are nearby and names toy signals (other people's devices
  stay unnamed).
- **My toys** remembers every toy with its safety caps and its **toy timing**.
- **An air pump** (Lovense Max / Max 2 – *new, not tried with a real toy yet*): off unless you switch it on in Settings
  → Toys, on that toy's card. **At most** level 1–3 (starts at 1); it **follows** *Big moments* (build-ups tighten it,
  drops squeeze it, calm parts let go – a funscript follows its intensity) or *The intensity*. *Try it* gives 3 s at
  level 1. Always: never past your level, a change at most every 2.5 s, squeezed at most 30 s then 10 s let go, and
  Stop, a pause, the tests, a lost connection or closing steamytoy let go at once.
- **Sync & speed test** (button on the toy card, or in steamygen's *Toy feel*), everything saved for that toy right away:
  - **Timing** – a square flashes and clicks on a steady beat while the toy pulses (Gush) or reaches top / bottom
    (Handy). Shift the timing (−50 / −10 / +10 / +50 or the slider) until both land together. Starting values:
    vibrators −150 ms, strokers −50 ms. (A heads-up in the window: the test keeps the toy going for a while – it can
    make you cum.)
  - **Speed** (vibrators) – click a speed (1 … 10 hits a second) and the toy plays it; the square and a strip show the
    hits. **Save … as my top speed** saves the fastest that still feels like separate hits (★ in the row) – faster parts
    of a script then play every second hit, still on the beat. **Sending: Fast | Safe** – Fast sends quicker changes;
    if the toy keeps buzzing after you stop a video, choose Safe.
  - **Speed** (strokers) – **with the toy empty only**: a red card asks you to take it off and to tick *The toy is
    empty and nobody is using it*, every time the tab opens. Then click a speed (1 … 4 full strokes a second) and watch
    whether the toy still reaches the top and the bottom; save the fastest where it does. Faster parts of a script
    then play every second stroke at full length. Speeds your speed limit doesn't allow over your range are greyed out.
  - The **timing** test on a stroker stays inside your range and never goes past your speed limit (a stroke that
    wouldn't fit gets shorter) – fine with the toy on.
- **Everything works without a toy,** only steamygen's sidebar (this video, steamyscript, toy feel) waits for one.

## 1 · steamyvibe

steamyvibe switches to the connected toy type.

**Without a toy** you pick *Vibrator* or *Stroker* yourself. *Preview* plays the pattern on the screen only (the live output on the
right), so you can build patterns and try triggers and sound mode first. When a toy connects, whatever runs stops: a toy never starts
by itself.

**Vibrator** (e.g. Gush 2)
- **Start / Stop** plays the chosen pattern at your **intensity**; **Max vibration** is a hard cap for everything.
- **Patterns:** Steady, Wave, Pulse, Heartbeat, Tease, Edge, Random, plus your own. The **bar editor**: bar height =
  strength; pick step length and step count. Changes are saved automatically and a running pattern picks them up live.

**Stroker** (e.g. Handy 2 Pro)
- **Stroke patterns** are movement paths: Steady, Slow tease, Wave, Flicks, Edging, Bounce, Random, plus your own.
- **Line editor:** click to add a point, drag to move, double-click to remove. The line is exactly the path the toy
  travels. The editor always shows one whole round; set its duration in **Length** (stretches or squeezes the
  whole pattern, up to 20 s). The first and last points stay at the start and end and only move up and down. A **preview rail** and a playhead show the movement live.
- **Tempo** (100 % = as drawn, 0 % = 4× slower), **stroke range** (one slider, two handles), **smoothness** (sharp turns …
  eased ends), **speed limit**. Moves are never cut off: the next one starts when the current one is done.

**Sound mode** (switch *Patterns | Sound* at the top left)
- The toy follows **what the PC plays** – music, a browser video, a game (Windows loopback, nothing to set up) – or the
  **microphone**. The volume doesn't matter: steamytoy adapts to it.
- **Which device:** the list under the two buttons. For *What the PC plays* it lists your speakers and headsets –
  only what plays on the chosen one drives the toy. For *Microphone* it lists every microphone and input. *Windows
  default* follows whatever Windows uses. If the chosen device is unplugged, steamytoy uses the default meanwhile.
- **What moves the toy:** a frequency range (Bass · Bass+kick · Voice · All, or From / To) with a **live spectrum**;
  pink bars count, they flash on every beat.
- **Vibrator:** strength follows how loud the range is (*Sensitivity*, *Strength*, *Calm down* = how quickly it fades).
- **Stroker:** one stroke per beat, alternating up and down, as long as the time between beats; louder beats make
  longer strokes (*Beats*: only clear ones … every little one). Stroke range and speed limit apply.
- Stop, the Stop hotkey and losing the toy end listening too.

**Both**
- Ramp-up, session timer, live output, Stop.
- **Triggers** work everywhere, also while steamytoy is minimised: keys and **mouse buttons 4/5**. Actions: *Hold*,
  *Toggle*, *Pulse*, *Intensity ±10*. Each trigger has **one pattern for vibrators and one for strokers**.

## 2 · steamylib

- **Your library:** every video in the **folders** you add (subfolders included): **+ Add a folder…** under the
  folder list, or Settings → Library. A funscript
  with the same name next to a video is found automatically. Each tile is marked in its top right corner:
  **FUNSCRIPT** (white – its own script), **STEAMYSCRIPT** (pink outline – made by steamytoy from the sound) or
  **NO SCRIPT** (grey, picture dimmed – open it and steamytoy offers to make a steamyscript). The script filter shows how many of each
  you have. steamyscript tiles carry two small icons, **vibrator** and **stroker**: lit = that version is made, dim = not
  yet (pink = only an older steamyscript from before there were two versions, used for both).
  New folders show **All videos**; switch a folder to *Scripted only* to hide the videos without a script.
  Search, sort, filter, **Resync library**. **Hover** over a tile for a muted preview that jumps through the video;
  the **star** marks favorites, which get their own **Favorites** section at the top of the Library. Favorites are kept in `library.db` and survive resyncs and restarts. The library is checked in the background on every start – a pulsing dot on the
  steamylib tab shows while it syncs.
- **Folders:** the list on the left works like the one in the Windows Explorer. It shows your folders with all their
  subfolders, also empty ones. Click one to see only what's in it (subfolders included), Ctrl + click adds another one.
  The small arrows fold a folder open or shut; the arrow keys work too.
  - **+ Add a folder…** at the bottom adds a folder, or drag one in from Explorer. Its files stay where they are.
  - **Right-click** a folder (or its **⋯**): *New folder in here…*, *Rename…* (`F2`), *Show in Explorer*, *Remove* (only an
    empty one), or take it out of steamylib (its files stay).
  - Drag the list's edge to make it wider, double-click the edge to go back. The folder button at the top left hides it.
- **Opening a video:** **double-click** it, or press the small **play button** in its picture's bottom left corner, and it opens in **steamygen**. You'd
  rather open it with one click? Settings → Library → *Open a video with one click*.
- **Selecting:** one click selects a video. Ctrl + click adds one or takes it out, Shift + click takes everything in
  between, or draw a frame with the mouse from an empty spot. `Ctrl + A` selects everything shown, `Esc` nothing, the arrow
  keys move and `Enter` opens. The bar at the bottom says how many are picked: **Play** (one after another), **Move to…**,
  **Make steamyscripts**, **More**.
- **Right-click** a video (or its **⋯** button) for: *Play*, *Continue at …*, *Play next*, *Add to the queue*, *Tags…*, *Hide
  from the library*, *Move to a folder…* and *Add to steamy4k*. With several picked, it's for all of them.
- **Dragging and moving files:** drag the picked videos onto a folder in the list. **The real files move there**, with their
  scripts, subtitles, stars, tags, settings and where you stopped. A closed folder opens when you wait over it. You can
  drag a whole folder into another one too. Also good targets: the steamyscript queue and the steamy4k tab.
  - **Ctrl + Z**, or *Undo* in the message, takes it back (as long as steamytoy stays open).
  - **Nothing is ever written over.** If a name is taken there already, the file stays where it is and steamytoy tells you.
  - **From Explorer:** drop files onto a folder. From the same drive they're moved, from another drive they're copied. A
    folder dropped in is added to steamylib.
  - **Out to Explorer:** drag videos out of the window. They're copied there with their scripts, yours stay.
- **Intensity:** steamytoy measures how fast each script moves on average (pauses longer than 4 s don't count) and
  shows it as five little bars: **Calm · Easy · Medium · Fast · Wild**. Sort by *Intensity* or filter by it.
- **Script strip:** the thin line under each picture is the script along the video – brighter means faster.
  (The white bar inside the picture is how far you watched.)
- **Tags:** your own words for a video (*Tags…* in the menu). Click a tag on a tile to show only those videos; search
  finds tags too.
- **Filters** (button next to the script filter): length (under 5 min · 5–20 min · over 20 min), intensity, tags, and
  which steamytoy version made the steamyscript. *Older than …* shows all that weren't made with the version you have now, so you
  can make them again in the steamyscript queue. The tooltip on a tile's script mark says the version too, and steamygen shows it
  under the script's name.
  The number on the button says how many are on.
- **Hide** a video to keep it out of the library without deleting it. The script filter's last entry, **Hidden**,
  shows them again (menu → *Show in the library again*).
- **Tiles or list:** the two buttons at the top right switch the view; the slider next to them sets the tile size.
  steamylib remembers the view, the tile size, the folder you were in, the filters and the sort for next time.
  In the list, click a column title to sort by it (again to reverse).
- **Surprise me** – the last button on the right, in steamylib and in steamygen at the same spot – plays a random
  video from what steamylib shows (its search and filters count).
- **Queue:** *Play next* / *Add to the queue* in the menu, or steamygen's **Queue** button → *Add everything steamylib
  shows*. When a video ends, the next one in the queue starts. *Shuffle* mixes the order, *Clear* empties it.
- **Continue watching:** switch it on in Settings → Library. A row on top shows the videos you stopped halfway
  (after the first 10 s, before the last 15 s); clicking one goes on where you stopped.
- **Check scripts** (button at the top): looks through your funscripts and lists what's off – a script that runs much
  **longer than its video** (probably made for another cut), one that **ends far too early**, a script file that's
  **gone** or **can't be read**, **one file used by several videos**, and **the same moves twice** under different
  names. It only reads – **Open** takes you to the video (fix it in steamyedit or with the timing check), or ignore
  what's fine.

## 3 · steamygen – Classic and Pro

Tab 03 has two tabs on top of its panel: **Classic** – everything below in this chapter (from the
music, no AI) – and the optional **Pro** (see *steamygen Pro* further down). Classic always comes first; a
video whose steamyscript Pro made opens in Pro, and the tab you picked stays for the next video. **Which one?**
Classic works best with **music videos** (PMVs); Pro works with **normal porn videos** and with music videos too,
because it combines both. **〰 Sound** in the player bar shows the sound (the bass and everything) behind the script.


- **Works best with PMVs:** steamyscripts follow the music, so they shine on PMVs, HMVs, Cock Hero and other music
  videos. A video without music has no beat to follow.
- **steamyscript:** a script steamytoy writes from a video's music. Open a video without a funscript and the left
  sidebar offers **Make a steamyscript** – nothing starts by itself. Above it, a quick **sound check** says how much steady
  music the video has: in Classic whether Classic fits or Pro would fit better; in Pro where the balance should sit
  (towards the music for a PMV, towards the bodies for a regular or a dance video – steamygen starts there). **It's not AI:** no machine learning, nothing
  uploaded – plain sound analysis on your PC (tempo, beat grid, the song's parts, see *On the beat*). steamytoy reads
  the audio and saves **`Video name steamyscript vibe.funscript`** or **`… stroke.funscript`** next to the video –
  *steamyscript* (who made it; Pro's are *steamyproscript*), *vibe* / *stroke* (for which toy). In steamylib every
  steamyscript shows its label. If that folder can't be written to, it goes to `%APPDATA%\steamytoy\auto-gen\`.
- **Where they go and how they're named** – a short setup at the start, the same in Settings → Library →
  *steamyscripts*: **next to the video** or **one folder** of yours; named **steamytoy style**, **Works in other
  players** (a video without a funscript gets yours under its own name – `Clip.funscript` – so every player loads it;
  when several are made you pick which one; a real funscript is never touched) or **your own word** (not *vibe,
  stroke, pro* – those are taken); **when you make one again**: replace it (the old one goes to *deleted
  steamyscripts*) or keep both (the style's name is added – `… vibe – Wild`; steamytoy plays the newest). A live
  example shows the files you'd get.
- **steamytoy knows its steamyscripts by what's inside:** each new one carries an ID card in the file (what it is, for
  which toy, the video's name, length and size – no folder; other players ignore it). It never writes over a file that
  isn't its own (yours gets the steamytoy name instead, numbered if needed); a **renamed video** gets its steamyscripts
  back on the next sync (renamed along – *✓ found their video again*); a very long name is shortened (…) to fit
  Windows' limit. **Older names** (`… steamyscript pro vibe`, `… steamyscript beat vibe`, `steamytoy-auto-script`,
  `AUTO-GEN`) stay recognised – *Rename them…* in Settings → Library shows each old name and its new one first, and
  **Undo** puts them back.
- **While it's made** you can't miss it: the steamyscript card opens with a big panel – the percentage, a thick bar and
  the steps ticked off (*Reading the sound* → *Finding the beat and the parts* → *Saving it next to the video*) – and a
  badge on the video shows the progress too. When it's done, both say **✓ steamyscript ready – it plays now** (green);
  a problem shows in orange or red. The video can't be played until then: the play button is grey, and a press says why.
- **Read once:** to make or tune a steamyscript, steamytoy reads the video's sound once and keeps the result – small
  curves, no audio, no video names – in `%APPDATA%\steamytoy\sound-cache\` (at most 500 MB, oldest first out). Tuning
  that video later starts instantly, even for big 4K videos. A changed video file is read again. Settings → Privacy &
  data → *Sound analysis* shows the size and deletes it.
- **Two versions – for vibrators and for strokers:** a vibrator feels the sound best as a smooth line (*Follow the
  sound*), a stroker wants one clear up-and-down per beat (*One per beat*, full range). So each video can have both, made
  and tuned separately. The switch **Script for Vibrator | Stroker** under *Classic* and *Pro* picks which one you make, see
  and change, also without a toy. It starts with the kind of the toy that's connected (or used last), says *fits your toy*
  or *not made*, and goes back to your toy's kind with the next video. Switch toys while a video plays and it changes to the
  matching version on the spot. If only the other version exists, that one stays and **Make it for strokers** (or vibrators)
  makes the missing one. Older steamyscripts without a kind keep working for both.
  **A stroker never moves with a steamyscript made for vibrators**, because that can be far too fast: the toy stands still
  and a red line says why. A vibrator does play the stroker version while you look at it.
  Real funscripts always win.
  **How it moves:**
  - **On the beat** (the default) – the steamyscript engine:
    - **Tempo map:** it measures the tempo every 2 s (70–180 BPM, checking half / double / ⅔ so a trap or half-time
      beat isn't taken at the wrong speed) and follows the most likely path – so a **PMV that switches songs** gets
      the right tempo for each song (*128 → 150 BPM*).
    - **Beat grid:** per song one even grid, its tempo measured exactly from all the kicks (a tempo off by 0.1 %
      drifts by a third of a second over a song), placed on the **kick drum** – loud hi-hats or snares between the
      kicks don't pull it onto the off-beat. Where an edit jumps to another spot of the song, a new grid starts.
    - **The song's parts:** **drop** (the bass close to the loudest the video gets), **groove** (a steady beat, less
      drive), **build-up** (found backwards from each drop: the stretch where the highs and the drums keep rising –
      snare rolls going from quarters to 16ths, risers), **pump** (only the bass drops out, the rest keeps going),
      **break** (the music stops) and **calm** (no steady beat: an intro, talking). Drops start exactly on their beat.
    - **Vibrators:** in a drop a hard hit on every beat with a deep gap after it (the drop's first beat extra long;
      the **biggest drop hits hardest**); a drop whose kick isn't on every beat (trap, dubstep, half time) follows
      **its own kick pattern**; medium hits in a groove; in a build-up the hits get stronger **and faster** – as
      fast as the drum roll (quarters, 8ths, 16ths); softer pulses in a pump; silence in a break; stretches without a
      beat follow the sound softly.
    - **Strokers** (tuned against PMV scripts made by people – their strokes land within a few milliseconds of steamytoy's beat):
      a fast stroke that lands on every beat in a drop, plus a shorter one on the half beat where the music has a hit
      there (a hi-hat, a snare – people script PMVs like that; *Detail* high: on every beat); above ~150 BPM every
      other beat, so the stroke stays clean; steady medium-deep strokes in a groove and in calm parts with a beat,
      deeper and double-time strokes in a build-up, slow strokes every other beat in a break, shorter strokes near
      the top in a pump.
    - **Edge mode** (Fine-tune → How it moves): every other drop is held back – it goes quiet where it should hit,
      then only the groove plays; the next build-up winds up again, and the last drop always hits.
    - **One click, like a person scripted it:** a new steamyscript follows the song's **8-bar phrases** (a big hit at
      the start of each, a quick roll before it), finds where a drop **really** starts (a riser bar often counts as the
      drop), goes **quiet for the two beats right before every drop**, plays a **breather** where the highs and the
      voice drop out, and makes the **last drop a little stronger**. For vibrators there's **real silence between the
      hits** – a motor needs time to spin down, a low hum in between makes a drop feel like one long buzz. It **picks a
      recipe by itself** from what it heard and says why (*Picked by itself: Big drops – 2 drops after build-ups*),
      unless you starred a start style. And it **looks at the picture**: once, in the background, it finds the hard
      cuts of the video (PMVs cut on the beat) and the beats on them hit harder (*Groove → Feel the cuts*).
    - **How the song plays** – six **recipes** set a whole feel at once: *As heard* (everything as the music has
      it), *Slow burn*, *Big drops*, *Steady*, *Rollercoaster* and *Edging*. They only set the cards below (folded to
      start with) – change anything there and the header says *your own*.
    - **Song parts** (a card of its own, *On the beat* only; each part in its colour from the song map; the drop and
      breaks as small pictures of what they do, *Over the video* as a curve over the whole video): a small **mixer** – Groove, Build-up, Drop and Break each
      get their own **strength** (0–150 %) and **speed** (½× every other beat · 1× · 2× double time); **Build-ups wind
      up** late (calm for long) … early (racing to the drop); **The drop comes in** with a *Hit* (as before), *Soft*,
      a *Burst* or a *Slam* (the beat before goes quiet, then everything at once); **Breaks** *Auto* / *Silent* /
      *Waves* / *Hold*; **Over the video** – from the same all through to a calm start and a big finale; **A calm
      moment** of 20 s every 3, 5 or 10 minutes (never in a drop or a build-up).
    - **Groove:** **Accents** (beat 1 of every bar stands out), **Timing feel** (every hit up to 40 ms earlier –
      eager – or later – laid back), **Fills** (a quick roll at the end of every 4 or 8 bars) and **Variety** (a
      little different every beat, so long parts don't feel mechanical).
    - **Hit shape:** vibrators – **Hits** sharp … swelling into the beat, **Ring-out** short … long; strokers –
      **Strokes** fast down / slow up … slow down / fast up, and **Fast songs**: every other beat (long strokes) or
      every beat with shorter strokes (they stay within your speed).
    - Each card's header says how many of its settings you changed; everything at its start position plays exactly
      like before. These settings are part of a style too.
    - **Layers** (*Follow the sound*, in *What it listens to*): instead of one frequency range, the **kick**, the
      **snare** and **voices** each with their own weight.
    - **What it heard:** the top of the panel shows it – e.g. *128 → 150 BPM · 6 drops, the first at 0:26 · 2
      build-ups* – and the **song map**: a strip with the parts in colour (height = how much is going on, a dashed line
      where the tempo changes, a white line for the playhead). **Click a part to jump there.** The colours are
      explained below the strip (rest the mouse on a word for more).
    - *Detail*: low = half time, the middle = every beat, high = every kick (16ths in a drop's own pattern) and fast
      rolls. *Strength* / *Stroke range* and *Dynamics* (how much harder the stronger kicks hit) work as usual;
      *What it listens to* picks the drum it follows. Without a steady beat anywhere (talking, ambient sound) it
      follows the sound instead and says so.
  - **Follow the sound:** the line traces the loudness of the chosen frequencies (a boom with a soft tail rises fast
    and falls slowly).
  - **One per beat:** one up-and-down per detected sound hit.
- **The same settings for every new steamyscript:** tune one until it feels right, then at the end of *2 How it
  feels* press **★ Use these settings for all new ones** – give it a name, **Save & use**, done. The box above the
  button always says what new steamyscripts start with (one start for vibrators, one for strokers); *New ones:
  Balanced again* goes back.
- **The steamyscript queue – for many videos, also overnight:** steamylib → **Make steamyscripts** opens a column on
  the right. **Drag videos in** (tiles from steamylib, or files from Explorer – onto the button, and the column opens after a moment), right-click a video → *Make
  steamyscripts – into the queue*, or add every video in the view that has no script yet with one button. Pick what's
  made – for vibrators / strokers, *steamyscript* (Classic, from the music: seconds a video) and / or *steamyproscript*
  (Pro: the AI watches each whole video, about 2 to 3 minutes for a minute of video on a strong card) – and press **Start the queue**. Your start style
  for that toy is used; a version a video has already is skipped. It works through them one after the other in the
  background – keep browsing and watching meanwhile. **The PC stays awake** while it runs (the screen can still turn
  off); **Shut down when done** turns Windows off at the end (60 s to cancel). Leave steamytoy open, not minimised –
  minimised, the queue waits until you bring it back. *▶ Open* plays a finished one in steamygen.
- **This video saves itself:** a moment after you change something, the video's steamyscript is saved next to it (the
  header says *✓ saved for this video*). **↶ Undo** at the bottom brings back how it was when you opened the video.
  Opening another video while a change is still waiting saves it right away – nothing to ask.
- **Your own styles** – settings you keep for other videos. In *How it feels*: pick a style, tune it, and when you
  changed it a line names the style and its version (*You changed steamymode · stroker version*, with ✓ for the
  versions it has) with exactly **Update it** or **Save as new preset**; **☆ / ★ start for strokers** next to the picker makes
  it the start for new videos. Styles keep your **steamyhelper** look too (which helpers are on, their colours, size …; the place
  on the video stays per video) unless you switch that off in the Styles window.
  **Two versions per style:** a vibrator and a stroker want very different settings, so every style can have a
  **vibrator version** and a **stroker version** – clicking a style uses the one for your toy. Using a style with a
  stroker when it only has a vibrator version shows a big warning first – a vibrator style follows every little change
  in the sound, a stroker turns that into fast, hard moves. Three choices: **Make a stroker version** (it starts like
  Balanced, you tune it and keep it in the style; the vibrator version stays), **Use the vibrator version** anyway, or
  **Cancel**. With a stroker on, such styles say *⚠ no stroker version*.
- **The Styles window** (*Styles…* next to *1 Pick a style*): all your styles in one list – which versions each has
  (vibrator / stroker), the **★** that new videos start with (one for vibrators, one for strokers – click a ★ to move
  it; without one they start with Balanced), whether it keeps a steamyhelper look, and per style **Use · Rename ·
  Share… · Delete** (click twice). At the top **+ New from what you have now** and **Import…**.
- **A version for vibrators from a funscript:** most funscripts are made for strokers. With one open, *Save a version for
  vibrators…* in the Video card turns its strokes into vibration: strong where they're fast, or where they're fast or high up.
  You see both before you save. It becomes `Name.vib.funscript` next to the video, which steamytoy and other players load for
  vibrators. The funscript stays as it is, and a version that's there already is never written over.
- **Sharing a style:** *Share…* (in the Styles window) saves it as **one small file** (`My hard drops.steamystyle`) to give to anyone. They use
  **Import…** – or just **drop the file onto steamytoy**. The file holds only the settings, no video names or
  paths; everything read from a file is checked and kept in range. Styles are part of the settings backup too.
  **The steamyscript card, top to bottom** (in the order you need it): **1 What it heard** (the tempo and parts, the
  song map, and a small line with the script 10 s around the playhead), **2 How it feels** (Gentle · Balanced ·
  Intense · Bass hits · Voice – one click sets everything, touching a slider makes it *Custom*; your own styles;
  *Strength* / *Stroke range* with two handles and *Dynamics*), then folded away: **Fine-tune** – *How it moves*
  (*On the beat* / *Follow the sound* / *One per beat*, *Detail*, *Quiet sounds*) and *What it listens to* (Bass ·
  Bass+kick · Voice · All, or pick on the bars, 20 Hz – 4 kHz: **click a bar**, **drag across bars**, **drag a white
  edge** to fine-tune, **drag the pink middle** to shift the range; ← → shift it, Shift + ← → widen it – the bar height
  is how loud the video is there) – and *More* (the file name, *Back to the default*). At the bottom only **↶ Undo** –
  the video saves itself. Everything plays live while you change it.
  Only beats inside the range count, so "Bass" follows just the bass line / kick.
  Real scripts always win over steamyscripts. Silent videos (common with animations) can't get one.
- **Player:** double-click a video in steamylib, or **drag one in** from Explorer. Its funscript is found automatically. Drop a
  `.funscript` onto the player to use a different one.
- **Funscript and steamyscript for the same video:** a video with its own funscript can get a steamyscript too
  (*This video → + Make a steamyscript too*). Then *This video* has a switch **Funscript | steamyscript** – steamytoy
  keeps your choice per video. The library tile shows both (*Funscript + steamyscript*), and the script filter
  counts the video under both.
- **Soft start and timer** (the clock in the player bar, also Settings → Playback): *Soft start* – when a video starts, the toy fades in
  over this time (1 s; 0 to 10 s, 0 = off), so a script you don't know can't start at full strength. Not after a pause, unless it was
  longer than 10 minutes. After you change the time, the next Play uses it, so you can try it. *Stop after* – a timer, 5 min to
  2 hours, off until you set it. It counts while a script plays, also over several videos, and the time left stands next to the
  clock. In the last 30 seconds a note on the video offers *5 min more*; then the toy fades out and the video pauses. Neither
  works in steamyedit, where you want to feel the script as it is.
- **The bar under the video** shows the calm and wild parts and where you are: click or drag it to jump, the time shows at the mouse.
- **The copy button** next to the video's name copies the name. **Going to steamylib pauses** the video and the toy.
- **The script view's layers** (☰ on the script view, or the ▾ beside *Script shown*): the vibration, the script line, the sound, the bodies' movement,
  the AI line on top (only with *AI view* on), the guides – each on or off and how strong; the background's strength; and *Over the picture* (the
  script view sits on the video's bottom edge – with a lower background the picture shows through).
- **The ▾ beside the player bar's switches** (or a right-click on them): *Script shown* opens the layers above; *Sound*
  – how strong, the bass and everything each on or off, how tall; *🧠 AI view* – how strong, line width, filled boxes,
  names and how sure the AI is, and which body parts it marks. Faces, feet, bellies and covered parts are there too, off at first.
  For a video it has looked at with an older version it looks once more.
- **Jump to the next drop** (`N`, `Shift+N` back, or the ⏭ button): with a song map it jumps between drops and
  build-ups; with any other script to where the script starts again after a pause.
- **Parts without action** (Settings → Playback): *Fill a funscript's long silent parts with the music* – where a
  funscript does nothing for a while, the steamyscript engine plays along (a bit softer) and hands back when the
  script starts again; nothing is saved, and *This video* has a button to fill (or un-fill) one video by hand.
  *Skip long parts without action* – a countdown on the video, then it jumps to just before the script starts again
  (*Don't skip* / *Skip now*). What counts as long: 5–60 s.
- **Hide the sidebar** with the button at the top left (or `S`) for a bigger video; steamytoy remembers it.
- **Tooltips:** rest the mouse on a button that's only an icon, and it says its name and its key (*Play* `Space`, *Loop*
  `R` …). **A name with a dotted line under it has help:** rest the mouse on it and it says what the setting does.
  Settings → Playback → *Tooltips* switches them off. After you click a button, the keys stay hotkeys: Space plays /
  pauses, the arrows jump.
- **Nothing sits on top of the picture.** The heatmap and the script view (what's coming) sit **below** it – shown
  from the start; **Script shown** (or `H`) hides them. The row of key hints under the player is off – switch it on in
  Settings → Playback.
- **steamyhelper** (*Helper* on the right of the player bar, or `M`): something on the video that moves like the toy – to see
  whether the script fits what happens on screen. **Placing it:** drag its two round handles onto the spot – the
  white one is where the stroke goes down to (a vibrator's helper sits there), the pink one where it goes up to. The
  mouse wheel over a handle changes the size for this video. Clicks on the handles never pause the video; steamytoy
  remembers the place per video (relative to the picture, so it stays put in fullscreen).
  **Setting it up:** the ▾ beside *Helper* opens its popup (everything previews live, and it's kept in your settings and
  the backup). Every helper is one line with a switch and how strong it is; its own ▾ opens its settings:
  - **Pick one or more:** several helpers can run at once (say Edges + Glitch + Beat bar). A click on *Helper* (or `M`)
    shows or hides everything you picked; switching off the last one hides steamyhelper. The helpers: *Circle* (travels along the line with the script – your range, invert and the timing for this
    video included; a vibrator's pulses) · *Glow* (a soft gradient at the white handle that changes colour and shape,
    and stretches along the line when a stroke is deep) · *Dot* (a solid glowing dot that travels like the circle) · **Edges** (nothing on the picture at all – only the screen
    edges light up as strong as the toy runs, in your colours (following the toy if you like); *Edges – how strong*
    sets how bright; optionally the whole screen flashes on hits) · **Glitch** (chromatic aberration on the video itself: towards the edges of the picture its colours drift
    apart like through a lens, the middle stays sharp – stronger the harder the toy runs, with a push on every hit of
    the script. *Glitch – how strong*, and the *Look*: **Lens** (red, green and blue from the middle outwards),
    **Side** (only sideways, in a band along the edges), **steamy** (cyan and magenta like the steamy logo), **Wave**
    (calm, every hit runs in from the edges) or **Shaky** (Lens that jitters on hard hits). Censored mode blurs it
    like the video) · **Beat bar** (like a rhythm game: every hit of the script
    slides towards a frame as a small square – bigger the harder it hits – and the toy hits when it gets there.
    *Layout*: **Rail** (a thin line along the bottom), **Lane** (a thin line at the right edge, the hits fall down) or
    **Converge** (from both sides into a frame in the middle, with the part you're in and *DROP IN …*). Where a vibrator script **holds** the vibration up (at least 35 % and almost level – within 15 % – for
    0.7 s or longer), the hold comes as a **ribbon** along the line, as thick as the vibration is strong, and the frame
    fills while it runs; small wiggles inside a hold don't make squares, real accents still do. *Song parts*
    on: with a steamyscript the parts ride along as labels and colour the hits (drops in the high colour). Colours,
    size, opacity and *Glow* (off by default) work as for the other styles).
  - **Every helper has its own settings:** strength, size and colours, one colour for *low* (soft vibration, top of the
    stroke) and one for *high* (strong vibration, bottom of the stroke). *Colour follows the toy* blends between them (the
    glow always does). With steamyhelper off, a switch in the popup shows just that helper; *Helper* (or `M`) brings back
    everything you had picked.
  - **Size**, **Thickness** (circle), **Softness** and **Stretch** along the line (glow).
  - **Trail:** off / short / long – after-images of the last positions (circle and dot).
  - **More for Circle, Glow and Dot** (shared by the three): *Flash*, *Outline*, *Blend*, *Handles*, *Dim the rest*, *Edge glow*, *Guide line*.
  - **Flash on hits:** off / ring / big / screen – a burst when a stroke hits the bottom or the vibration jumps to a
    peak (*screen* lights up the whole picture's edges).
  - **Visibility:** *Pulse* (how much it grows with the toy – a stroker's circle and dot grow towards the bottom),
    *Boost* (stronger glow, fill and halo), *Outline* (none / dark / light – a contrast edge for bright or dark
    scenes), *Dim the rest* (dims the rest of the picture around it) and *Edge glow* (the screen edges light up in the
    high colour with the toy – you see the rhythm without looking at the spot; with Edges and the helpers on a spot).
    Size goes up to 500 %.
  - **Guide line** on or off; **Handles** on hover / always / hidden (hidden: nothing to grab – show them again to
    move it); **Blend:** normal, glow (lightens the picture) or bright.
  - **Reset look** brings back the default look (the helpers you picked stay). `M` turns your choice on and off.
- **Vibrators:** the script view also shows what the toy really does – a pink area under the line is the vibration
  strength after *Curve*, *Strength*, *Smoothing* and *Skip long holds*. **Curve** changes how strong each height of the
  line feels: *Soft* keeps low parts gentle, *Punchy* makes even low parts strong (half height → about 68 %).
  With *Quiet below* on, a dashed line marks where the toy switches off.
- **Drag the script view** sideways to move through the video – like pulling the line: drag left to go further in,
  right to go back. The video pauses while you drag and plays on when you let go. **Zoom** with the mouse wheel (or
  the − / + that show on hover): 3 s to 60 s across, 10 s to start. **Drag its top edge** to make it taller or lower
  (double-click the edge: back to normal). Both are remembered.
- **Classic** makes the script from the music, **Pro** from the video; both names say so.
- **One panel on the right, three chapters** (the same look as Pro, in Classic's colours): **1 steamyscript** – from
  the music, no AI (its script, *Make a steamyscript* if it has none, the video's script versions) · **2 Toy** (how it
  feels, the toy timing with the sync test, *Timing for this video*) · **3 Sound tools** (they shape the steamyscript).
  Nothing is folded away. Which maker is picked – **Classic** or **PRO** – shows on steamygen's tab at the top, from
  every screen, and on the folded panel. The panel **minimizes**
  to a slim rail on the right (› in its corner, the button top left, or `S`; the rail's tabs or ‹ open it again). A video
  without a script starts with it minimized – the rail then has a pink button that makes a steamyscript; a video with
  a script opens it, unless you minimized it yourself.
- **How it feels** holds everything that changes what you feel: **Your toy** on top (the Toy feel – **every new video
  starts with the default feel** and a change is for that video; switch *Every new video starts with the default feel* off
  in Settings → Playback (or the first-start setup) to keep your changes for the toy, for every video – strength and smoothing side by side, the rarer settings behind *More* and *Playback*), and right
  under it **the steamyscript** (recipes, What it heard, Style, How it moves, What it listens to, Song parts, Groove, Hit
  shape), with Undo at the bottom. A funscript that plays as made shows *Make it your own* there instead: make a
  steamyscript for it, or change how the funscript plays.
- **Deleting a steamyscript:** in its card, *More · file name, reset, delete* → *Delete this steamyscript* – or right-click
  the video in steamylib → *Delete steamyscript …* (one entry per steamyscript it has). It asks
  (with one for vibrators and one for strokers, *Delete both* takes them in one click; a steamyproscript takes along what the AI
  saw in the video, so making it again starts from the beginning, unless you take away the tick) and never deletes for good: it goes to steamytoy's **deleted steamyscripts** folder. The video and its real funscript are never touched.
- **Funscripts of every kind:** 1.0, and the newer 1.1 / 2.0 files with several axes – steamytoy plays their up-and-down
  stroke. A funscript's own **chapters** (OFS writes them) are its parts: in the script view, in steamyedit, and *Next
  drop* jumps from chapter to chapter. steamyscripts write their song's parts as chapters, so OFS shows them too.
  **Bookmarks** a scripter set show as amber ⚑ lines in the script view and in steamyedit.
- **A script made for vibrators** – `Clip.vib.funscript`, the name players use for it – plays on a vibrator instead of the
  up-and-down script turned into vibration (a stroker keeps the stroke script). With *Works in other players*, the
  vibrator version of a steamyscript is saved under that name too, so other players load it for vibrators.
- **What a funscript says about itself** – who made it, its title, tags and performers – shows in its card, and
  steamylib's search finds it (type a creator's name or a tag like *pov*).
- **Making one again** replaces the older one of the same version (same toy, Classic or Pro – the old one goes to
  *deleted steamyscripts*), or keeps both if you picked *Keep both*. A steamyproscript never replaces a Classic
  steamyscript – both stay, and the player swaps between them.
- **"Made with an older steamytoy":** when a newer steamytoy makes clearly better steamyscripts, older ones show this
  in their card with a *Rebuild it* button – nothing changes by itself, and **Undo** brings the old one back.
- **Hand-made steamyscripts:** a steamyscript written by hand (its file says so) shows *✍ Hand-made* at the top of the
  card – the settings are only where it started from. Changing one would rebuild it from the music, so steamytoy asks
  first (*Keep the hand-made one* / *Rebuild it from the music*); if you rebuild, a copy goes to steamytoy's folder
  (`hand-made-backups`) and **Undo** puts the hand-made moves back.
- **Style** (the steamyscript's style card) is quiet: one **style picker** (the built-in styles, then yours), **☆ / ★ start for vibrators**
  (or strokers – new videos for that toy start with this style) and **Styles…**; a box below always says where it stands (*✓ steamymode is up to date*, or when
  you changed a style (*You changed steamymode · vibrator version* → **Update it** / **Save as new preset**); then the sliders. The small labels at the ends of a slider show
  while the mouse is on it.
- **Timing:** the toy timing (per toy) plus a small correction per video (*Timing for this video*, starts at 0) – both in the *Timing* tab.
  For a funscript, **Check the timing with the music** finds the beat in the sound and the timing that puts most of the
  script's hits on it, and suggests it (*Use +120 ms* / *Keep*) – handy for a script made for a cut that starts a bit
  earlier or later. Nothing changes until you say so; scripts that follow the action rather than the music say so too.
- **Funscripts play exactly as they were made:** for a video's own funscript (made by a person) *Strength*, *Curve*,
  *Smoothing*, *Quiet below* and *Stroke shape* stay off (100 %, linear, off, off, straight) – the card says so and its
  header shows *as made*. Your range, speed limit, invert and *Skip long holds* still apply. Change one of the feel
  settings and steamytoy asks first: it makes a steamyscript for this video (or switches to the one it has), your change
  applies there and the right side opens like for any steamyscript – the funscript stays untouched; switch back to it
  in the Video card any time. That's the recommended way. Or **Change how the funscript plays**: your feel settings then
  apply to this video's funscript (remembered per video) – the file itself is never changed, and **Play it as made** in
  Toy feel brings the original back.
- **Toy feel, saved per toy and used for every video:** lowest / highest point, speed limit, invert and **Stroke shape**
  (Handy – see below); for the Gush:
  vibration follows **the line** (strength = height of the script line, default; pink in the script view) or **the
  speed** (how fast the line moves; cyan in the script view – with **Fastest moves = full strength**, on by default,
  the script's fast moves vibrate at full strength, whatever the script; each move comes in at once and fades out
  with the smoothing), strength, curve, **Contrast** (low parts lower, high parts higher – how strong only, the
  timing stays exactly the same), smoothing, invert, **Quiet below** (parts of the line under 5–50 % turn the toy off instead of a low hum – low steps
  already feel strong, so dents only feel like pauses this way) and **Skip long holds** (stays quiet when the line
  stays level longer than 1–15 s; a script made for vibrators, `Name.vib.funscript`, never gets quiet there). **Both** follows whichever is stronger – the height or the speed (violet in the
  script view). **Always a little** keeps a low hum (up to 30 %) while the script moves; **Pulse when strong** makes
  strong parts throb about 4 times a second instead of a steady buzz.
- **Use the full range** (Playback, vibrators and strokers): the script's own lowest and highest point become your
  whole range – for scripts that only use part of it. **Ignore small moves** (strokers): moves smaller than this
  (2–20 %, 6 by default) are left out, so busy scripts don't shake the toy.
- **Stroke shape** (strokers): **Straight** – every move exactly as the script has it; **Round** – soft at both ends,
  like a wave; **Peak** – builds up to a sharp top and eases out at the bottom. Only strokes of half a second or longer
  get a shape (the toy follows it in a few pieces); faster strokes stay straight – shorter pieces over Bluetooth would
  make them bumpy. With the script shown, the line above the timeline is drawn in the same shape.
- Keys: `Space` play · `←` `→` 5 s · `Home` back to the start (also the button next to Play) · `[` `]` speed ·
  `,` `.` offset ±10 ms · `H` script view · `F` fullscreen · `L` A–B loop (repeat one part) · `R` loop the whole video (seamless: an MP4 or MOV of up to a minute goes round without a stop in picture or sound, and the toy goes straight from the end into the start) ·
  `S` sidebar · `N` next drop (`Shift+N` the one before) · `Esc` back to steamylib.
- **Gamepad** (any controller Windows knows, e.g. Xbox): **A** play / pause · **X** next drop ·
  **Y** the drop before · **LB** / **RB** 5 s back / on · **LT** / **RT** slower / faster · D-pad **↑ ↓** timing ±10 ms,
  **← →** 1 s · **Back** steamyhelper on / off · **Start** stops everything (also from any other tab).



## 4 · steamyedit *(experimental)*

**Back up your funscripts and steamyscripts before you edit them.** steamyedit is new; the first time it opens it
says so and asks you to confirm. It also keeps a copy itself: before it saves over a funscript, the old one goes to
`%APPDATA%\steamytoy\edit-backups`. A steamyscript is never saved over – an edited one is saved as a new funscript.

- **The video that's open** is the one you edit (open one in steamylib or steamygen first). The video and the
  **steamyhelper** move into steamyedit while it's open (its button sits in the timeline bar) and back afterwards.
- **Start from** the video's **Funscript**, its **steamyscript** (a draft to fix by hand) or **Empty**.
- **The timeline** (it works like OpenFunscripter): the song's parts on top, **the sound as a waveform** behind the
  script – the bass in violet, the whole sound in pink, so you see where the kicks are (**〰 Sound** in the bar switches
  it off and on) – and the **beat as a grid** from the music. Both are simply there: the sound is read when the editor
  opens. The script's line is **coloured by speed** (calm green → fast red), the **playhead stays in the middle** and the
  script runs past it; below a **mini map** of the whole video (click it to jump there). **Snap** to the beat, half or
  quarter beats, or off. Zoomed in, a **cyan line marks every frame** of the video (every 5th a bit stronger) and the
  frame the playhead is on is lit up – *Frame lines* next to 〰 Sound sets how strong they are (50 % to start).
- **Moving around:** `←` `→` one **frame** of the video – its real frame rate, read from the file and shown in the bar
  (e.g. *23.98 fps*) – (`Ctrl` 6 frames), `↑` `↓` from **point to point**, `Alt` + `←` `→` a beat,
  `Space` plays, **Speed** − / + (numpad `−` / `+`, `*` = 1×) plays it slower or faster. The **mouse wheel** zooms,
  `Shift` + wheel steps frames, **dragging with the middle button** scrubs the video; a click on an empty spot moves the
  playhead there; `F` fits the picked points (nothing picked: the whole video); `Ctrl+Home` / `Ctrl+End` go to the
  start / end.
- **Points:** numpad **0–9** put a point at the playhead, exactly on its frame (0 … 90), numpad **/** (or the key right
  of 0) **100** – or click the numbers in the **Place points** card. **⚡ Hit** (`H`) puts a whole vibrator hit there:
  a quick rise, 100 on the spot, a fall-off (`Shift+H` a softer one). **Alternate** mode: every key press alternates
  bottom and top (set them with the two sliders). **Shift + click** puts a point exactly where you click; double-click
  too. Click a point to pick it, **Ctrl + click** for more, **Shift + click** on a point for everything up to it,
  **drag** across the timeline to pick a range, `Ctrl+A` all, `Ctrl+D` lets go, `Ctrl+Alt` + `←` `→` everything left /
  right of the playhead. `Shift` + `↑` `↓` move picked points up / down (1, with Ctrl 10), `Shift` + `←` `→` a frame in
  time (`Ctrl+Shift` onto the next beat line); drag picked points to move them (a point can't pass its neighbours).
  `Home` repeats the last stroke, `End` moves a point to the playhead, `E` spaces picked points evenly, `I` inverts,
  `R` isolates a point (its neighbours go), `Delete` removes the picked points – or the one at the playhead. `L` loops
  the picked part, `Esc` lets go.
- **Selection** (a bar right above the timeline, with what's picked – and how high: *at 80*, or *10 … 90* for several): **Copy** / **Paste** (Ctrl+C / Ctrl+V – at the playhead; Ctrl+X cuts), **Repeat →** (Ctrl+D – the picked part once more right
  after it, in step with the beat), **Mirror ⇅** (`M`), **Softer − / Stronger +**, **Snap to beat**, **Smooth**,
  **Simplify** (tiny wiggles out, real turns stay), **From loudness** (deeper where the music under the picked points is loud,
  shallower where it's quiet), **Delete**. **Undo / Redo** (Ctrl+Z / Ctrl+Y).
- **Half tempo, Double, Even out** (in the same bar): every stroke takes the time of two, or plays twice in the same time, and the hits
  stay on the beat. *Even out* gives all strokes the same height. They need whole strokes: pick from hit to hit.
- **To steamyvibe** saves the picked part (up to 20 seconds) as a steamyvibe pattern for your kind of toy. It plays in a loop there,
  without a video, and its end meets its start.
- **Fill a part:** click a part of the song in the strip on top of the timeline (build-up, drop, break …) and pick a
  **pattern** – every beat, every other beat, double time, speeding up, waves, hold, tease – with its lowest and highest
  point; **Fill** writes it on that part's beats (a drop starts with *every beat*, a build-up with *speeding up*). For a
  picked range, **Fill…** in the selection bar does the same. Undo takes it back. For strokers the fastest patterns stay
  at half beats.
- **Auto-script a part:** pick a range (or click a part on top) and press **Auto-script…** in the selection bar – or
  switch the *Fill a part* card to its **steamyscript** tab. The same settings as in steamygen: a **style** (the
  built-in ones and yours, in their version for your toy), **how it moves** (On the beat · The sound · Per beat),
  **Detail**, **Dynamics**, **Quiet sounds** (not for *On the beat*) and **what it listens to** (Bass · Bass+kick ·
  Voice · All), with the lowest / highest point below. **Make it for this part** writes a steamyscript from the music
  into just that part (the sound is read once if it hasn't been yet); the rest of the script stays as it is. Undo
  takes it back.
- **Record live** (`Q` or the **Record** button): the video plays (at ¾ speed by default – ½×, ¾× or 1×) and you
  move the mouse up and down (or press 0–9) – the toy follows at once. Stop, and steamyedit cleans the take (wiggles
  out, turns close to a beat snap onto it) and puts it in place of what was there in that stretch. Undo takes it back.
- **Check:** with a stroker, parts that are faster than your speed limit are red on the timeline and listed –
  **Slow them down to your limit** makes those strokes shorter; long stretches without a move are listed too.
- **The toy plays along:** while you edit, the toy plays the edited script (and steamygen shows it).
- **Saving:** **Save** saves over the video's own funscript (after the copy) – only when you started from it.
  **Save as…** saves a new funscript wherever you pick – it starts with the video's name (as steamylib shows it) in
  **your folder for new scripts**, or next to the video when you haven't set one (asked the first time steamyedit
  opens; change it in Settings → Library → *steamyedit*); after that
  **Save** / Ctrl+S save to that file again without asking. steamylib finds it after the next resync.
  Leaving the video with an unsaved edit asks first (Save / Don't keep / Cancel);
  a dot on the tab shows an unsaved edit.
- **Deleting a script you saved here:** right-click the video in steamylib → *Delete funscript…*. It asks first and goes to
  steamytoy's **deleted steamyscripts** folder, never for good. If the video has a steamyscript, that one plays then.

## steamygen Pro *(optional, free)*

steamyscripts follow the music – they work best with PMVs and other music videos. For **normal porn videos** (and
music videos too – it combines both), steamygen has a second tab: **Pro**. **It is not a paid version:** it's free – it's called Pro because it wants
pro-level hardware (about 2 to 3 minutes for a 1-minute clip on an RTX 4090 or RX 7900 XTX, smaller cards take longer; once per video, then it's kept).

- **The first click on Pro** opens a window that says what it is in plain words – it runs on your PC, nothing is
  uploaded, it's free – and checks **your graphics card**: which AI parts run on it and how long a 1-minute clip
  takes. **Use Pro** switches over; **Stay with Classic** keeps everything as it is.
- **Who turns you on?** (1.16.0) Asked once, on the first click on Pro: **Women**, **Men** or **Everyone**. The AI always sees everything and your
  toy always follows the movement. Your choice only says whose body makes it stronger:
  - *Something you picked* – full strength, and its reveals get the pause and the full hit.
  - *A sex act* – always strong (at least 90 %), whoever you see in it.
  - *Only someone you didn't pick* – it plays on calmly, never silent.
  - Ass and anus look alike on everybody, so they count unless only someone you didn't pick is in the picture.

  *Choose each part yourself* lets you make your own mix. Change it in Settings → Playback → *steamygen Pro* or behind the ⓘ next to *Pro*; it's used for
  new scripts, and *Start over – make it again* changes an older one in seconds. It stays in steamytoy's settings on your PC and is never written into a
  script or the problem report. *Everyone* is how steamytoy worked before. Classic only hears the music, so nothing changes there.
- **From steamylib:** (1.17.0) the first *Make steamyscripts* asks **Classic or Pro**. Classic starts right away. Pro asks who turns you on, downloads its
  files, tests your PC, and then the videos you picked start by themselves. You can close its window: the queue and steamygen show how far it is.
- **The first one should be short:** as long as you never made a steamyproscript, steamytoy warns you when you pick 15 minutes of video or more. Start
  with a video of 1 to 3 minutes, best a PMV.
- **Hide everything about Pro:** one click in that window – no Pro tab, no AI view, no AI anywhere. Settings →
  Playback → *steamygen Pro* brings it back. Nothing is deleted.
- **What Pro does:** it decides per part (from cut to cut): **the music** where the picture has no rhythm of its own –
  dancing, teasing, fast PMV cuts, dressed parts – and **the bodies** where they clearly move and something is shown
  (sex, a blowjob, riding). Where she moves to the song, her swings land on its beat (*Lock the bodies onto the
  beat*). A lane over the script shows who leads (pink = the music, amber = the bodies), and the **Balance** slider
  shifts how readily the bodies take over. Where the bodies lead, a vibrator **follows their movement** – strong as
  they push in, low as they pull out, as strong as the move is big (a dance: strong at each side); *Hit shape* sets
  how pointed the way up is and how slowly it falls.
- **Reveals build up.** While something is still covered, a vibrator starts low and rises and a stroker makes short strokes at
  the top that get deeper. Then a short pause, and the full hit on the frame it's uncovered. The tease is as long as the covered part
  was shown, 4 seconds at most (videos up to 10 minutes; longer ones get only the pause and the hit). Where the music leads,
  the hits stay on the beat and grow instead. *Dressed – cut – undressed* counts too, other cuts don't. With *AI view* on, a dot with a ring in the line above the script shows where they are.
- **The panel:** three chapters – *AI* (the steamyproscript and, behind one summary line, **What the AI saw** – the
  story and the AI's list open on a click), *Toy* (how it feels, timing) and *Sound tools*.
- **Local AI models** look at the video on your PC – offline, nothing is uploaded: the bodies' movement (CoTracker,
  the pose model, optionally GoblinScript – per stretch whichever swings most regularly), what's shown, the kind of
  scene (JoyCaption), the beat (Beat This!). **AI view** (in Pro's player bar, off until you switch it on) draws boxes around what the AI sees
  and follows it on every frame. It looks at the video once (the switch shows how far it is) and remembers it;
  a new video waits until that's done and then starts. If that takes longer than 8 seconds it only says it's ready, and you press Play. The ring shows how far it is; a click on it starts at once, Play or Space stops the waiting. Its ▾ sets how strong, the labels, which body parts and the lines on the fingers. Hands come last: the switch shows *hands* and how far they are.
  Right after a steamyproscript was made the boxes are there at once (videos up to 10 minutes; longer ones are looked at first).
- **The models** are not part of the download. Pro's window fetches them in one click (about 10 GB, once, into
  `%APPDATA%\steamytoy\models`). Before that it lists **every file** – what it's for, who made it, where it comes from
  (GitHub, Hugging Face, OpenMMLab), its license and size – with links to the maker's page and the license. The
  download runs inside the window (you can close it – the Pro tab shows how far), continues after a broken connection,
  and checks every file against its fingerprint (SHA-256).
- **Is my PC strong enough?** Before the download Pro reads your graphics card (NVIDIA, AMD, Intel) and says plainly
  when it isn't (then Classic stays the main choice – you can still try). After the download a **speed test** (a
  10-second test picture made on your PC – moving colour bars, no real video – through the AI, timed) says how long a
  1-minute clip takes on your PC.
- **The quickest spot:** besides the bodies' main movement Pro also follows what moves against the body – a toy, a
  hand, bouncing breasts – and takes whichever swings more clearly in each stretch.
- **The hand:** Pro finds every hand and follows 21 points on it, frame by frame. Where a hand does the work – a handjob,
  fingering, rubbing – the script follows its palm or its fingertips, whichever moves more clearly. A hand that only rests
  or waves doesn't count, and very fast fingers are followed by the picture's shaking instead. Up to 30 minutes of video.
  This needs two small files (8 MB): if Pro was set up before 1.15.0, open the ⓘ next to *Pro* and press *Download*.
- **The scene decides what may lead:** while they ride, have sex or dance, the quickest spot (often a bouncing breast)
  counts less; on a dance her hips a bit more. Among what fits, the clearest rhythm leads.
- **Quick swap:** a video with a steamyscript shows *Funscript · steamyscript · steamy**pro**script* above the
  sidebar – one click plays the other one, and steamytoy keeps the choice for that video. A kind that isn't made yet
  says *· make* and opens its tab. Each tab shows its own script: with only a Classic steamyscript, Pro offers
  **Make a steamyproscript** (the Classic one plays until then); with both, switching the tab plays that tab's script. A steamyproscript and a
  steamyscript stay side by side (Pro's is saved as *… steamyproscript vibe*).
- **Fast shaking** (a twerk, a quick bounce – too fast and too blurred for the trackers) is measured from how the picture
  moves from frame to frame, and followed where it's the clearest rhythm.
- **Cancel** in the "Making the …" note on the video stops it; nothing of it is kept.
- **Videos without sound** work too – Pro then follows the picture alone. A clear bounce or sway is felt also while
  she's dressed, softer than once something is shown.
- **Start over – make it again** (in the steamyscript's card, click twice) makes it again like the first time, with
  the default settings; the old one is put aside, never deleted for good. Classic has it too.
- Pro's scripts show as **steamy*pro*scripts**.

## Safety and stopping

- **Stop** (title bar, tray icon, or the global keys **Pause** / **Esc twice**) stops the toy at once – also while
  steamytoy is minimised. Many laptops have no Pause key: use **Esc twice** there. One single Esc in the player only
  goes back to steamylib.
- Pausing a video stops the vibration (setting *Stop on pause*). Closing steamytoy stops the toy.
- Set **safety caps** per toy (Settings → Toys): maximum vibration, stroke range, speed limit. They apply to
  everything – patterns, triggers, sound mode and scripts. The speed limit is checked once more right before every
  move goes out over Bluetooth, from where the stroker really is – so no move is ever faster, also when Bluetooth is
  slow. Busy lines (tiny wiggles, lines that follow a sound) are calmed for strokers: only real turns (at least 6 %)
  are played, so the toy doesn't shake back and forth. Every move ends exactly at its target – the stroker never
  runs on past it.
- A playing script always drives the toy. Sound mode (steamyvibe) switches off when a video with a script starts.
- If the Bluetooth connection drops, steamytoy stops sending and pauses the video. Some toys keep their last
  command for a moment – switch the toy off on the toy itself if needed.
- If steamytoy's window hangs or crashes while a script (or the sync & speed test) runs, the toy stops after 5 seconds
  and the video pauses. It starts again only when you press play. Patterns and sound mode don't need the window and go
  on – **Pause** or **Esc twice** stop them.
- After the PC slept, or when all of steamytoy stood still for 2 seconds or more, whatever was running stays off.
- All of this needs a running PC and a working Bluetooth connection. The button on the toy itself always comes first.

## What happens when something fails

steamytoy does what it can, but it's a program on a PC that talks to your toy over Bluetooth. **Only the button on the toy itself
is a real emergency stop.** Know where it is before you start, and keep it in reach.

| What fails | What steamytoy does | What it can't promise |
|---|---|---|
| **The window freezes or crashes** while a video plays | The toy stops after 5 seconds and the video pauses. It starts again only when you press play. | Patterns and sound mode don't need the window and go on. **Pause** or **Esc twice** stop them. |
| **All of steamytoy stands still** (a very busy PC) | After 2 seconds or more everything that ran is stopped as soon as it's back. | While it stands still it can't send anything, not even Stop. |
| **steamytoy crashes completely**, or is ended in Task Manager | Nothing, it's gone. | Whether the toy stops. Many do when their connection ends, some keep their last command. |
| **Bluetooth drops** (too far away, battery, interference) | It stops sending, pauses the video and looks for the toy for a minute. Back again, nothing starts by itself. | Whether the toy stops when it hears nothing more. That's up to the toy. |
| **The PC goes to sleep** | After waking up, what ran stays off until you start it. | What the toy does in the moment the PC falls asleep. |
| **The PC crashes or loses power** | Nothing. | The same as with a crash. |
| **You close steamytoy** or press *Disconnect* | The toy is turned off first, then let go. | |
| **Stop doesn't seem to work** | Stop goes out at once, also while steamytoy is minimised. | It needs a working connection. Use the toy's button. |

Something else went wrong? *Settings → About → **Problem report…*** (also in *Toys & connection*, at the *Log*) writes down your
version, Windows, graphics card, Bluetooth adapter, toy and the last log lines. You see all of it, can take lines out and add what
happened, and copy it for the [Discord](https://discord.gg/Udg9sNTBHb) or GitHub. Nothing is sent. Video names, folders and other
Bluetooth devices around you aren't in it.

## Bluetooth tips

- **Don't pair the toy in Windows' Bluetooth settings** – steamytoy finds it on its own.
- steamytoy only scans while it is looking for a toy, and never starts or stops the scan more often than every
  few seconds. That keeps Bluetooth adapters calm.
- **Close steamytoy normally** (×, tray → Quit, or shutting down Windows) so the scan ends cleanly. Please don't end
  it in Task Manager unless it's frozen.
- **The Handy leaves Bluetooth mode whenever a connection ends** – when you disconnect it, when steamytoy closes,
  or when the connection drops. To connect it again, **hold its Action button** (Bluetooth mode). steamytoy reminds
  you in the toy card while it searches, if you have a Handy among your toys.
- Only one steamytoy runs at a time; starting it again brings the open window to the front.
- If Bluetooth ever disappears from Windows: hold **Shift** while clicking **Shut down**, switch the PC's power off
  for 30 seconds, then start again.

## 5 · steamy4k

Videos bigger and sharper, made on your graphics card – **up to 4K** (above that it would take far too long and look
no better on a normal screen). The original always stays as it is.

- **Queue** (left): right-click a video in steamylib → *Add to steamy4k*, or *+ The open video* – a video open in
  steamygen or steamyedit is added by itself when you open steamy4k (Settings → Playback switches that off). *Start the queue*
  makes them one after another in the background – each row shows its size, its look and the time (the guesses learn
  your PC's speed after the first one). *Stop* ends the one that's running without keeping anything. *Shut down when
  done* switches the PC off 60 s after the last one (switch it off again to cancel).
- **The player** (middle): the picked video plays here with its script view and the controls, as in steamygen.
  **⇆ Before / after:** pause anywhere – one frame is upscaled in a second or two; drag across the picture to compare.
  It goes away when the video plays again.
- **Settings** (right, for the picked video): **Size** ×2 · 1080p · 1440p · 4K. **Look** – *Natural* (Real-ESRGAN
  x2plus: skin and texture stay real), *Sharp* (crisper edges, a bit painted) or *Clean* (for blocky, compressed
  videos; both Real-ESRGAN general). **Where it goes** – next to the original or a folder of your own. **File size** – smaller ↔ better. **The scripts come along** – the funscript
  and the steamyscripts are copied next to the copy with a name that pairs with it (the timing doesn't change).
  *Hide the original in steamylib* once the copy is there.
- **The models** (Real-ESRGAN by Xintao Wang, BSD-3-Clause – 34 MB for Natural, 2.4 MB each for Sharp and Clean)
  are downloaded once, when the queue first needs them (and FFmpeg, if it isn't there), from steamytoy's GitHub and
  checked against their fingerprints. The copy is encoded on your graphics card (NVIDIA, AMD, Intel – else SVT-AV1),
  with the original's sound. It doesn't invent detail: a blurry shot stays blurry.

## Censored mode (SFW screenshots)

The eye button in the title bar switches it on and off. The small arrow next to it (or a right-click on the eye, or
Settings → Privacy & data) opens the options:

- **Look** – *Blur*, *Pixels* (a mosaic) or *Cover* (one flat colour, nothing shines through).
- **Strength** – 30 to 250 %. The bigger something is on screen, the stronger it's covered: a full-screen video far more
  than a small tile. Very low strengths can leave shapes readable.
- **Colours** – *Real*, *Grey* or *steamy* (violet, magenta and amber).
- **What it covers** – one switch each: the video (steamygen, steamyedit, steamy4k) · the pictures in steamylib · video
  names · folders, tags and file paths · what the AI saw (Pro). Everything is on to begin with.
- **On the video: the whole picture, or only boxes.** For *Only boxes*, pause the video and press **Draw boxes**: drag over
  each spot, drag a box to move it, its corner to resize it, the × removes it, **Done** or `Esc` finishes. With Pro's files
  on your PC, **Find them (Pro)** lets the AI put the boxes there. The boxes belong to that one picture: when the video
  plays, you jump, or another video opens, the whole picture is covered again. Without a box the whole picture stays
  covered. A click outside the menu only closes it, the next one plays.

Look at every screenshot before you share it – the AI can miss something, and so can a box.

## Settings, backup and your data

- Everything is saved the moment you change it, in `%APPDATA%\steamytoy\` (`settings.json`, `library.db`,
  `thumbs\`), so it's still there after a restart.
- **Interface size** (Settings → Playback → *Screen*): 100 – 200 %. The whole window gets bigger and the layout stays
  the same – handy on a big or 4K screen. It's 100 % (the normal size) unless you pick more.
- **Installer or portable – same app:** the installer (`…-setup.exe`) adds shortcuts and an uninstaller and sets up
  WebView2 if it's missing; the portable one (`…-portable.exe`) just runs, no installation. Both use the same data
  folder above, so you can switch between them and updating never loses anything. The portable one says
  *Portable* next to the version, top left (and in Settings → About).
- **What's new:** after a big update, a short window lists what changed (once); after a small one, a short note
  says steamytoy was updated. *Settings → About → What's new* shows the list any time.
- **Updates (optional, off by default):** *Settings → About → Check for new versions* – or the switch on the
  first-start screen. When on, steamytoy asks GitHub when it starts and once a day which version is the newest; nothing
  about you, your toys or videos is sent. A newer one shows an **Update x.y.z** button at the top and a notice at each
  start – tick *Don't show again* and it's quiet until the next version. Both open the download page – installing the new setup over the old one keeps all your settings and your library.
  *Check now* asks right away.
- **The guides again:** *Settings → About* – *Show the first-start screen again*, *Toy setup again* (the limits and
  timing for the connected toy, step by step). Where steamyedit saves new scripts: Settings → Library.
- **Settings → Backup:** export everything to one file and import it again (also on another PC).
- **Settings → Privacy & data** lists everything steamytoy keeps, with size and folder – also steamygen Pro's
  results and AI models, deleted steamyscripts and steamyedit's backups once there are any – and deletes each item or
  all of it. Nothing is ever uploaded.
- **Online only when you ask:** the update check (if on), steamygen Pro's model download (when you start it),
  steamy4k's upscaling model (once, the first time its queue needs it) and links you click. Everything else stays on
  your PC.
- steamytoy starts at 1600 × 960, or smaller when your screen is. Window size, position and "maximised" are remembered.
  Minimum size 1024 × 680. The `–` button minimises to the tray; the tray icon brings steamytoy back.
- *Settings → About → Developer → Simulated toy* adds a fake vibrator or stroker, for trying steamytoy without a toy.
