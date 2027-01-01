# steamytoy – user guide

Everything steamytoy can do, tab by tab. New here? Start with the [README](../README.md).

- [0 · steamyhome](#0--steamyhome)
- [Connect your toy](#connect-your-toy)
- [1 · Play without a video (steamyvibe)](#1--steamyvibe)
- [2 · steamylib](#2--steamylib)
- [vibe: just watch](#vibe-just-watch)
- [3 · Fix (steamyfix, in steamygen)](#3--fix-steamyfix-in-steamygen)
- [4 · steamygen and Beat](#4--steamygen-and-beat)
- [5 · steamyedit](#5--steamyedit-experimental)
- [The two small AIs](#the-two-small-ais)
- [Scripts from before](#scripts-from-before)
- [6 · steamy4k (video tools ▾ → upscale)](#6--steamy4k)
- [7 · Export (steamyexport)](#7--steamyexport)
- [Safety and stopping](#safety-and-stopping)
- [What happens when something fails](#what-happens-when-something-fails)
- [Bluetooth tips](#bluetooth-tips)
- [Censored mode](#censored-mode-sfw-screenshots)
- [Settings, backup and your data](#settings-backup-and-your-data)

---

## 0 · steamyhome

The first tab. Left your toy (see steamyvibe below), right your videos: tonight's pick, pick up again, most played and what's new.
- **Your favourites:** the videos you gave a heart (♥ in steamylib or in the player). One big *Tonight's pick* with *Play* and *Another one* (another favourite), more of them around it: every clip in its own shape, as many as fit, and your newest videos where you have only a few favourites. Each tile has the colour of its script at the bottom. *Pick a clip in the library →* sits top right. Without hearts yet you see your newest videos. Without any videos there is one short text and *Open the library*.
- **Most played:** your top videos with big rank numbers and how often you played them, *this month* (played in the last 30 days) or *all time*.
- Point at a tile and it plays silently for a moment; a click opens the video. In censored mode the tiles are covered and the names hidden.
- **Pick up again:** the video you stopped halfway, with how much is left and *Play on*. Until you've played something, *Get going* stands in most played's place (connect your toy, add your videos, make a script).
- **The line at the bottom:** the newest story and *Show me*, which opens the right tab and lights up the button you need for a few seconds (with no video open it opens the one you played last, paused). *Everything new* shows every story with its moving picture made of steamytoy's own pieces; *Keys* the handy keys in the player; *Known issues* what doesn't work well yet; *discord* opens the Discord.
- **NEW** marks a story you haven't seen yet. A tab with something new gets a small pink dot until you open it.
- **Where steamytoy opens:** *Settings → Look → steamytoy opens on*: home (the start), library or the last tab you had open.
- After a big update the What's new window opens once. The full list is in *Settings → About → What's new*.
- The story pictures are made up, never from your videos. *Pick up again* shows your videos' pictures and names; censored mode covers them.

## Connect your toy

The toy is on the left of *home*. *Toys & connection* holds the rest: your toys, the settings for the
connection, the help when nothing was found, and the log.

- **The first start is one tour**: eleven steps – hello (18+), *Stop* (press it once, and Esc twice), privacy and censored mode, your toy and its limits (a new toy starts at 60 %), the toy timing and top speed, a short try, your videos folder, the small AIs' download (needed: the tour goes on once it's done), the look, what you can do (twelve things steamytoy can do, each with a little moving picture; point at one and its place lights up in the top bar), and ready. Every step has its own *Stop*, and the top bar's *Stop* is never covered. *Settings → About* opens it again.
- Switch your toy on – any Bluetooth toy that vibrates or strokes and that Buttplug knows (tested: the **Gush 2** and the **Handy 2 Pro**). steamytoy finds it by itself (don't pair it in Windows' Bluetooth settings).
- **A toy that first connects after the tour** gets a short setup for its limits. A vibrator: *Max vibration* (with
  *Feel it*). A stroker: the *range* (*Go to the lowest / highest*, *Try the range*) and the *speed limit* (*Try it*).
  Then comes the **toy timing** (the sync test, or later). The toy never goes past these limits, whatever plays. *Skip*
  keeps the defaults; **Settings → Toys → Set up again** runs it once more.
- **Try it now:** after your very first toy setup, a card plays a 20-second test clip, and your
  toy follows it gently (your limits apply). Then press **Stop** or **Esc** once, so you know it always works. *Skip*
  closes it; it never comes back.
- **Locked parts of a bar are marked:** where a limit stops a slider – the speed limit above your toy's cap, the
  range outside its safety range, the feel settings of a funscript that plays as made – that part of the bar is amber,
  and a line under it says why (with a link to Settings → Toys).
- **Only one toy is active.** While one is connected, steamytoy doesn't scan Bluetooth (steadier connection). To use
  a second toy, press **Look for another toy** (*Toys & connection*) and switch it on: within a minute a notice asks
  whether to switch to it. **Switch** makes it the active toy; **Not now** lets go of it completely.
- **Toys with more functions:** steamytoy decides once, when the toy connects, what it drives – every vibration motor
  (or, without one, thrusting, else rotation), or on a stroker only the main up-and-down axis. Twist/roll/pitch axes,
  heating, lights and spray are never driven; an air pump and a second motor that thrusts only with their switch on. *Toys & connection* says *Uses … · leaves alone: …*, and the log
  says the same. Stop always stops everything on the toy. A toy with nothing steamytoy can drive is left alone (the
  log names its functions). On connect, anything the toy still had running is stopped first.
- **Disconnect** really lets go of the toy (its Bluetooth link is closed) and doesn't reconnect by itself – the card
  says *Disconnected*; **Connect my toy** connects it again. Closing steamytoy lets go of every toy the same way.
- **Auto-reconnect:** if the toy turns off, its output stops right away. Turn it back on and it reconnects within
  seconds, with your settings, without restarting steamytoy.
- **One-minute search:** steamytoy looks for a toy for one minute (at start, and after a toy is lost), with a
  countdown beside the toy. If nothing turns up, the search pauses and Bluetooth rests. Switch your toy on and press
  **Connect my toy** for another minute. The same button is in the title bar.
- **Your toy is there, but it didn't connect**: steamytoy tries again by itself, up to three times in one search, and says so
  beside the toy. If it still doesn't connect, close other apps that use the toy, switch it off and on, then press *Connect my toy*.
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
- **Thrusting** (toys that vibrate *and* thrust, like the JoyHub Firedragon or the Sexverse BuCUE, *tried by a tester
  with the BuCUE; Starts at and One thrust per peak not with a real toy yet*): off unless you switch it on in Settings → Toys, on that toy. It follows the parts of the script, not every beat: faster in wild
  parts, slow in slow ones, still in quiet ones. **Starts at** is the lowest speed at which your toy really thrusts; below it many motors only
  hum. *Find it*: take the toy in your hand, it gives short pushes from 10 to 70 %, each a little stronger. Press *It thrusts now* as soon as it does. From then
  on it gets that speed or more, or nothing. **Max thrusting** is its own limit (starts at 30 %), and *Try it* moves it for 6 seconds. Always: from its start on it
  gets faster by at most 10 % a second, never past your limit, and only while a script plays. A pause, *Rest*, *I'm close*, Stop, a lost connection
  or closing steamytoy end it at once. Patterns, sound mode and the sync test only vibrate.
  **One thrust per peak** (optional, off until you switch it on): the toy thrusts as often as the script has peaks. Set *Starts at* first,
  then *Measure it*: the toy thrusts evenly, first slowly, then faster, and you press *Tap* (or Space) each time it's all the way out, seven times each. These
  toys only know faster and slower, so the number fits but a thrust doesn't always land right on a peak. More peaks than your toy can do: every second one.
  Changed *Max thrusting* a lot? *Measure again*.
- **An air pump** (Lovense Max / Max 2 – *tried with a real Max 2*): off unless you switch it on in Settings
  → Toys, on that toy's card. **At most** level 1–3 (starts at 1); it **follows** *Big moments* (build-ups tighten it,
  drops squeeze it, calm parts let go – a funscript follows its intensity) or *The intensity*. *Try it* gives 3 s at
  level 1. Always: never past your level, a change at most every 2.5 s, squeezed at most 30 s then 10 s let go, and
  Stop, a pause, the tests, a lost connection or closing steamytoy let go at once.
- **Sync & speed test** (button on the toy card, or *Sync test* in gen, in the group *On the beat*), everything saved for that toy right away:
  - **Timing** – vibrators get a little looping clip: four short buzzes, a long one, a rest. A square lights up and clicks
    with each one (60, 90 and 120 play a steady beat instead). Strokers reach top / bottom on a steady beat. Shift the timing (−50 / −10 / +10 / +50 or the slider) until both land together. Starting values:
    vibrators −150 ms, strokers −50 ms. (A heads-up in the window: the test keeps the toy going for a while – it can
    make you cum.) While it plays, **Your toy answers** shows how long a Lovense vibrator takes to answer over Bluetooth, and
    whether it's even. When Bluetooth gets slower or faster, the timing follows by itself, also in scripts. If it
    says *uneven*, switch Windows Bluetooth off and on. A toy that doesn't answer keeps the timing you set.
  - **Speed** (vibrators) – click a speed (1 … 6 hits a second) and the toy plays it; the square and a strip show the
    hits. **Save … as my top speed** saves the fastest that still feels like separate hits (★ in the row) – faster parts
    of a script then play every second hit, still on the beat. A Hero script plays every dot anyway
    (with Fast sending). **Sending: Fast | Safe** – Fast sends quicker changes;
    if the toy keeps buzzing after you stop a video, choose Safe. Fast keeps hits apart up to 6 a second, Safe up to 3. While a speed plays, a line says how fast your toy answers over Bluetooth, and warns when hits
    merge into one burst – then that speed is too fast for your toy and Bluetooth.
  - **Speed** (strokers) – **with the toy empty only**: a red card asks you to take it off and to tick *The toy is
    empty and nobody is using it*, every time the tab opens. Then click a speed (1 … 4 full strokes a second) and watch
    whether the toy still reaches the top and the bottom; save the fastest where it does. Faster parts of a script
    then play every second stroke at full length. Speeds your speed limit doesn't allow over your range are greyed out.
  - The **timing** test on a stroker stays inside your range and never goes past your speed limit (a stroke that
    wouldn't fit gets shorter) – fine with the toy on.
- **No toy yet?** You can watch videos, sort your library and make scripts for either kind of toy. Only gen's sidebar opens fully once a toy is there.

## 1 · steamyvibe

Playing without a video is part of **home**. Its left column shows your toy, this toy's profile, *my toys* and *play without a video*.

- **The toy moves on the screen as it does for real:** a vibrator's ring with its strength as a number, a stroker's track with its ring. While
  steamytoy looks for toys you see a turning ring and *stop looking*.
- ***change*** opens the profile: a vibrator's max vibration and *Ramp-up* (how softly it comes up, 0 to 3 s), a stroker's lowest and highest point and *Invert the
  stroke*, the sync & speed test and a short try. A stroker's range only gets narrower here; wider goes through *the toy's setup*. Top speed and sudden turns always stay gentle.
- ***my toys:*** a click shows that toy's profile, also when it's off. A second toy that's on shows as *connected* with *Make it the active toy*
  (two toys can't play along together yet). In a small window the list folds into one button.
- **Play without a video:** pattern tiles, the strength and Start / Stop right there. *Sound* and *Keys* play in the column too.

**The top bar** has the places `home · library · vibe`, then `gen · edit`, then **video tools ▾** (*upscale*). The tab you're in grows its own
buttons beside it. Left of your toy sits the one **Export** button: it says what a click would export right now and lights up in the script's colour when there's something new. *Stop* never
moves. A tab that has to wait has a golden padlock: point at it and it says why (*Pick a clip in the library first*, *Export the new script or throw it away first*).
The *vibe* tab is something else, see [vibe: just watch](#vibe-just-watch).

**The big page** has all of it with more room, and the editors. It fits the toy that's connected. **Your toy is one line on top:** its name, connected, battery and timing, and *Test buzz* (*Test stroke*),
*Sync & speed test* and *Toys & connection* (*Disconnect* is in there).

**The glow in the middle is your toy right now.** For a vibrator it's a circle that grows and lights up as strong as the toy runs, with the strength in it and
what plays under it (the pattern, a trigger, the sound, a script). For a stroker it's an upright track: the ring is where the toy is, a short trail shows where
it came from, the dashed lines are your stroke range, and next to it stand the strokes a minute. Stopped, it's dim and shows the strength you set.
One big **Start** is under it. On the other tabs, the thin line under the toy's name at the top shows it.

Top left: **Strength** (*Tempo* for a stroker) and *Patterns · Sound*. Top right, three small buttons say what's set and open it over the page, one at a time
(× or Esc closes it): **Limits** (max vibration or speed limit, ramp-up, a stroker's range and smoothness), **Triggers** and **Session timer** (with
*This session*: how long it runs, the time left, the average and the highest, the last 5 minutes).

The patterns are the row at the bottom: click one to choose it. **Edit "…"** (or a double-click) opens the editor above them, *Close the editor* puts it away.

**Without a toy** you pick *Vibrator* or *Stroker* yourself. *Preview* plays the pattern on the screen only,
so you can build patterns and try triggers and sound mode first. When a toy connects, whatever runs stops: a toy never starts
by itself.

**Vibrator** (e.g. Gush 2)
- **Start / Stop** plays the chosen pattern at your **strength**; **Max vibration** is a hard cap for everything.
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
- **Vibrator:** strength follows how loud the range is (*Sensitivity*, *Strength*, *Calm down* = how quickly it fades, 25 ms … 0.75 s).
  Each part of the range has its own auto level, so quiet and loud songs move it alike; steady hum or a
  microphone's room noise stays still, and a sharp kick gives a short punch on top.
- **Stroker:** one stroke per beat, alternating up and down, as long as the time between beats; louder beats make
  longer strokes (*Beats*: only clear ones … every little one). Stroke range and speed limit apply.
- Stop, the Stop hotkey and losing the toy end listening too.

**Both**
- Ramp-up, session timer, live output, Stop.
- **Triggers** work everywhere, also while steamytoy is minimised (a held one lets go when the PC locks): keys and **mouse buttons 4/5**. Actions: *Hold*,
  *Toggle*, *Pulse*, *Intensity ±10*. They also work while steamytoy is in front. Each trigger has **one pattern for vibrators and one for strokers**.

## 2 · steamylib

- **Your library:** every video in the **folders** you add (subfolders included): **+ Add a folder…** under the
  folder list, or Settings → Library. *Show me the videos* lets you click a video in the folder (Windows' folder window only shows
  folders). A funscript
  with the same name next to a video is found automatically. Each tile is marked in its top right corner:
  a small tag with two pictures for every script it has (see [the script marks](#a-new-script-right-at-the-video)), or only the **＋** when it has none yet. The kinds under the search show how many of each you have.
  New folders show **All videos**; switch a folder to *With a script* to hide the videos without a script.
  Search, sort, filter, **Resync library**. **Hover** over a tile for a muted preview that jumps through the video;
  the **star** marks favourites, which get their own **Favourites** section at the top of the library. Favourites are kept in `library.db` and survive resyncs and restarts. The library is checked in the background on every start – a pulsing dot on the
  steamylib tab shows while it syncs.
- **Folders:** the list on the left works like the one in the Windows Explorer. It shows your folders with all their
  subfolders, also empty ones. Click one to see only what's in it (subfolders included), Ctrl + click adds another one.
  The small arrows fold a folder open or shut; the arrow keys work too.
  - **+ Add a folder…** at the bottom adds a folder, or drag one in from Explorer. Its files stay where they are.
  - **Right-click** a folder (or its **⋯**): *New folder in here…*, *Rename…* (`F2`), *Show in Explorer*, *Remove* (only an
    empty one), or take it out of steamylib (its files stay).
  - Drag the list's edge to make it wider, double-click the edge to go back. The folder button at the top left hides it.
- **Running through a clip:** move the mouse across a tile's picture: it shows that moment, with a white line and the time.
  The preview starts at the clip's craziest part. At rest a tile shows its picture, name, its scripts with their version (*Beat v41 · Hero v14*),
  length, script marks and stars; played, version and tags show when you point at it.
- **Opening a video:** **double-click** it, or press the small **play button** in its picture's bottom left corner, and it opens in **steamygen**. You'd
  rather open it with one click? Settings → Library → *Open a video with one click*.
- **Selecting:** one click selects a video. Ctrl + click adds one or takes it out, Shift + click takes everything in
  between, or draw a frame with the mouse from an empty spot. `Ctrl + A` selects everything shown, `Esc` nothing, the arrow
  keys move the white outline, **Space** selects (a ✓), Shift + arrows selects a row and `Enter` opens. The clip that's open says *playing*. The bar at the bottom says how many are picked: **Play** (one after another), **Move to…**,
  **Make steamyscripts**, **More**.
- **Right-click** a video (or its **⋯** button) for: *Play*, *Continue at …*, *Add to playlist*, *Tags…*, *Hide
  from the library*, *Move to a folder…*, *Add to upscale* and *New script…*. With several picked, it's for all of them.
- **The same video in two folders**: one tile, for example after you exported *Video + script* into a folder of your library. The
  same means the same name, size and length. The scripts of both places, the plays, stars and tags are together, it counts as one
  video, and in the folder list both folders show it. The right-click menu lists every folder it lies in; a click opens that one in
  Explorer. Moving takes the file from the folder you have open and leaves the other one; renaming renames all of them.
- **Dragging and moving files:** drag the picked videos onto a folder in the list. **The real files move there**, with their
  scripts, subtitles, stars, tags, settings and where you stopped. A closed folder opens when you wait over it. You can
  drag a whole folder into another one too. Also good targets: the steamyscript queue and *video tools* in the top bar (upscale).
  - **Ctrl + Z**, or *Undo* in the message, takes it back (as long as steamytoy stays open).
  - **Nothing is ever written over.** If a name is taken there already, the file stays where it is and steamytoy tells you.
  - **From Explorer:** drop files onto a folder. From the same drive they're moved, from another drive they're copied. A
    folder dropped in is added to steamylib.
  - **Out to Explorer:** drag videos out of the window. They're copied there with their scripts, yours stay.
- **Intensity:** steamytoy measures how fast each script moves on average (pauses longer than 4 s don't count) and
  shows it as five little bars: **Calm · Easy · Medium · Fast · Wild**. Sort by *Intensity* or filter by it.
- **Script line:** the thin colored line under each picture is the script along the video – dark is calm, bright is wild. Its colour says
  what it is: violet steamybeatscript, red steamyheroscript, mint steamyfixscript, cyan funscript (older ones: amber steamyproscript,
  red steamyjoiscript).
  (The white bar inside the picture is how far you watched.)
- **Tags:** your own words for a video (*Tags…* in the menu). Click a tag on a tile to show only those videos; search
  finds tags too.
- **The bar** : on top **search** (names, tags, what a funscript says about itself and folder names; while you type it offers a kind,
  a tag or a folder – **Ctrl + F** jumps in), **Filters**, **Sort**, the tile size, Tiles / List, *Surprise me* and *Make steamyscripts*; *Resync* and
  *Check scripts* stand on the left. In a small window the end of the bar folds into **⋯**. Below it the kinds as chips with their counts: *Funscript, steamybeatscript, steamyheroscript,
  steamyfixscript, No script yet*, always there, also with a 0 (steamyproscript and JOI only while you have old ones) – one or several at once, *All* for everything. The filters that are on show next to them
  (✕ switches one off), and *58 of 1110* with *Clear all*.
- **Stars, watch later, saved searches**: the star in a tile's corner grows to five when you point at it; a small tile
  with a script shows one star with its number; one or more makes
  a favourite, the same star again takes them off, keys **1**–**5** and **0** work for what's picked. The clock under it marks *Watch later*
  (gone when the video played to its end). A dot before the name = not seen yet (right click → *Mark as seen / not seen*). With kinds,
  filters or a search word set, **＋ Save this search** keeps them as a chip of your own under the bar; right click it to rename, update or delete.
- **Filters** (beside your videos: the second tab of the folder list, the videos change while you pick): Seen (not seen yet · seen · watch later ·
  favourites), Stars (3 and more · 4 and more · 5), Length (under 5 · 5–15 · 15–40 · over 40 min), Intensity, Your toy (*Plays on your vibrator* or stroker · *Needs Fix first*, a stroker's funscript while you use a vibrator · *Not for your …*, only scripts for the other toy), Tags, the script Version (*Can be updated* shows
  the steamyscripts for which there is something better now) and What's shown. Every choice says how many videos it leaves; choices with nothing in them stand
  together in one line, *Nothing in: …*; a long list shows five and *more*. Click a choice again, or *any*, to take it off. *Show hidden videos* is at the bottom.
  The number on the button and on the tab says how many are on; a second click on *Filters* brings the column back as it was. To filter by folder, use the tab *Folders*.
  While you drag a video the folders show, so you can drop it there.
- **Sort** says what it does (*Recently added · newest first*); in its menu, clicking the line you're on turns the order round.
- **What's shown** (with [the small AIs](#the-two-small-ais), in *Filters*): click *Filter by what's shown…* at the end, then *Look through my library* once. The AI looks at one picture every 2 seconds
  of each video, on your processor – about 45 times as fast as the videos play, so an hour of videos takes a minute or two. It waits while a video
  plays or a script is made, and *Stop* stops it at once; next time it goes on with the rest. Then pick a part (and *A while*, *A lot* or
  *Most of it*) to see only those videos, or right-click a video → *Play from the …* to start where it's shown. *New videos too* looks at new
  videos by itself. It's a quick look and can miss something. What it found stays on your PC (Settings → Privacy & backup deletes it).
- **Script versions:** Beat's scripts have their own number. It goes up only when
  the scripts themselves get better, and stands on the tile and in steamygen under the script's name. Old scripts keep playing as they always did.
  **Update them** with the bar at the bottom of steamylib (*Update all* / *Let me pick*), with a right-click on a video, or in steamygen. They go
  through the steamyscript queue, keep your settings, and the new one plays and exports from then on. The old one stays: go back to it in the list under the script's name. A script you changed by hand is never updated, and neither
  is one [from before](#scripts-from-before).
  If you open a script from a very early version, steamytoy says what got better: *Update it*, *Play the old one*, or *Don't ask again for this one*.
- **Hide** a video to keep it out of the library without deleting it. *Show hidden videos*, at the bottom of *Filters*,
  shows them again (right-click → *Show in the library again*).
- **Tiles or list:** the two buttons at the top right switch the view; the slider next to them sets the tile size.
  steamylib remembers the view, the tile size, the folder you were in, the filters and the sort for next time.
  In the list, click a column title to sort by it (again to reverse).
- **Surprise me** – the last button on the right, in steamylib and in vibe at the same spot – plays a random
  video from what steamylib shows (its search and filters count).
- **Playlists** (in vibe): vibe's column has two tabs, *Playlist* and *All videos*. Make as many playlists as you like
  (the name sits on top, ✎ renames, × deletes), drag a video up or down to change the order, × takes it out, and shuffle and repeat sit
  beside the name. *Watch later* is always there; a video leaves it once it has played. In *All videos*, ＋ add puts a video into the
  playlist you're looking at. From the library: drag a video and pick a playlist in the sidebar that slides in (or *New playlist*), or right
  click → *Add to playlist* → its name. When a video ends, the next one starts. Playlists play only in vibe: a video you take into gen
  plays alone, and the playlist goes on when you're back.
- **Continue watching:** switch it on in Settings → Library. A row on top shows the videos you stopped halfway
  (30 % in or 5 minutes of a long one, not past 95 %, played in the last 30 days; home's *Pick up again* the same); clicking one goes on where you stopped.
- **Check scripts** (button at the top): looks through your funscripts and lists what's off – a script that runs much
  **longer than its video** (probably made for another cut), one that **ends far too early**, a script file that's
  **gone** or **can't be read**, **one file used by several videos**, and **the same moves twice** under different
  names. It only reads – **Open** takes you to the video (fix it in steamyedit or with the timing check), or ignore
  what's fine.

### A new script right at the video

Point at a video and a small **＋** stands at its bottom left, beside Play and ⋯ (*＋ script* if it has none yet). It opens a short list: what the video has
(it stays) and what you can make, with a button for a **vibrator** and one for a **stroker** (the connected toy is marked; Fix has only *vibrator*). **Beat**, **Hero** and **Fix** open in gen. The video shows how far it is, then the script's mark is dashed and says *draft* until it's exported: click it to feel the draft in steamygen, with
*Throw away* in the bar beside gen and **Export** left of your toy. Until then the play button plays the script you already had. The same list is in the right-click
menu (*New script…*) and in the list view's *Script* column.

**Undo and the tab's buttons**: in library, gen and edit a small strip grows out of the tab you're in, at the top. First ↶ and ↷
(Ctrl + Z, Ctrl + Y), then only what that tab does itself: library *＋ Add a folder* and *Make scripts…*; gen *＋ New script*, *Throw away* (*Cancel* while a script is made)
and *⋯*; edit Copy, Paste, Delete and *Clean this part* (they moved up
from the tool row; Save stays beside *Save as…*). A button that can't do anything right now is greyed, never hidden. When the window is
too narrow the buttons fold into ≡, a list with their keys. In gen, undo walks back through every change to the script you are making.

**The script marks**: in the top right corner every script the video has is one small tag with two pictures. The first
says where it comes from: points on a line = Funscript (cyan, handmade), notes = steamybeatscript (violet), a ring with dots =
steamyheroscript (red), a wrench = steamyfixscript (mint). The second says which toy it's for: a vibrator that buzzes on both sides, or a
stroker that goes up and down. The filled one with ▶ is the one that plays. A dashed one that says *draft* waits in steamytoy until you
export it. Point at a mark for its name; click it and the video plays with that script, a draft opens in gen. When they don't fit under
each other, you see the one that plays and **☰** with the number: it opens the list with all of them. The first start and *Settings → Scripts* explain the marks too.

## vibe: just watch

- **Without a video** vibe, gen, edit, upscale and export show dots drifting in the dark, and what helps next: *Play on* where you stopped, *Make one* for the clip you watched last, *Open it* for your newest draft, or the library. In vibe and gen you can drop a video right there.

**Lights out** (in steamygen too): a moment after the video starts, the colours and buttons around it go dark, so
nothing pulls your eyes away from the video and the helper. Move the mouse and everything is back. *Stop* always stays visible.

**Which script plays:** the plate beside the clip's name says it, *Beat v41* for example, whether it's the newest and for which toy. **The name is the button:** in vibe it's under the clip's name in the column, in gen in the line above the video, in fullscreen at the top left when you move the mouse. Click it for
all scripts of the clip, newest first. **▶ play** only compares: it plays on at the same second, and the clip keeps the one it had. **⋯ → Go back to this one** makes it the one that plays and exports from now on. A script made
for the other kind of toy is greyed in vibe and says which toy it needs; in gen it opens too. Handmade scripts of the same clip say
their file ending, *Funscript · vib3* for `Clip.vib3.funscript`, and one made by steamytoy says when and with which version.
**Blind test**: at the end of that list, *Start* plays two of the clip's scripts as **A** and **B**, in a fresh order each time; with more than two you tick which two. Their names, colours and the script line stay hidden. Click A or B, or press V, as often as you like; once you've felt both, say which felt better (or *the same*). Only then steamytoy shows which was which; the list then says how often each one felt better. *Play the … from now on* keeps the winner, *Done* goes back to what played before, *end the test* stops without an answer. When the clip ends during a round, it asks.
**⋯** beside a script: *Rename…* gives it a name of its own (it's
in the file's name too), *Delete…* removes it for good after asking; a handmade funscript goes to the recycle bin instead. vibe lists
finished scripts, steamygen the draft too. Keys: `V` the next one, `Shift+V` the one before.

The player and your library side by side, to enjoy your videos **with or without a script**. A click on a video in the library or on home opens it here.
- **The column on the right** has three parts. *Watching*: the clip, its script and *change it in gen →*. *Your toy*: its live
  level and big buttons for *Rest*, *I'm close* and *Finish* with their keys, Helper under them; without a toy it says *connect it →*,
  without a script your toy rests. Under it the list, with *Surprise me* beside its name.
- **The list** has two tabs: *Playlist* (see [steamylib](#2--steamylib)) and *All videos*, a narrow library with the folder, a search and *All · With script · No script* on top and the playing video marked.
  One click plays a video, right-click opens the same menu as in the library. It has its own sort (↓ turns it round).
  The button at the left end of the bar folds the column (key **B**).
- **Small windows:** the column has room for your toy or the list. The button *library · 12* shows the list, *← your toy* goes back.
- **The script line** is hidden at first, so the video gets the room. *Script hidden* under the video, or **H**, shows it at any moment;
  vibe remembers it for itself.
- **A clip without a script** just plays. *Make a script →* beside its name takes you to gen. With a script it says *change it in gen →*.
  In gen, *← back to vibe* does just that: the same clip, the same second.
- **Where you are**: the line above the video says *Watching* in vibe; in gen *Making a script for* while one is made, *Script for* once it’s there.
- **A new script is saved first:** vibe, steamylib, another clip and *＋ new script* open after *Export* or *Throw it away* (also for a Fix). One export is enough: an older version of the script may stay a draft. Until then you play and feel it right in gen.

## 3 · Fix (steamyfix, in steamygen)

Turns a funscript somebody else made for **strokers** into vibration for your **vibrator**. It only reads the funscript, never the music or the video. Open a video with a funscript and pick **Fix** on the cards (with a script already: *＋ New script*),
or right-click the video in the library → *Fix its funscript for a vibrator*. Fix is dimmed when the video has no funscript somebody else made, or when it's made for vibrators already; the card says why.
gen's sidebar then shows what's below.

*Fix checked this script* lists every check, always the same ones in the same order, in two groups (Feel · Timing), with how many it found and fixed at the top. A check it found has a switch and says what it found (spots, seconds). Everything else sits in one folded part (*nothing to fix*); open it to see them (*not found*). Click a line to read what it does, or for a grey one what Fix looked for.

**Throw away** beside the gen tab and **Export** in the top bar, like for Beat; the *edit* tab edits it. *edit* and *Export* keep what you see as a draft first; with a version from before they ask: keep both, or save over it. *Throw away* asks first, then it deletes the Fix you made just now (*Undo* for ten seconds); your own funscript always stays.

- **At the top:** *Stroker → Vibrator*.
- **Found in this script:** what doesn't work on your toy. Each line has a switch, and *… spots* jumps to the next one, a moment before it.
  - **Made for a stroker:** every stroke in becomes a hit, stronger the further and faster it goes. Between two your toy lets go, a slow stroke swells, and a pause stays quiet.
  - **Goes quiet when it's in:** in is down on a stroker, and down is off on a vibrator. Now the hit comes exactly there.
  - **Tiny quick moves** become a soft flutter, or are left out. **Faster than you can feel:** more than 5 hits a second blur into one, the stronger one stays.
  - **A calm script:** its fastest strokes are slower than full speed – they reach full strength. Off: it stays as gentle as it moves.
  - **Long even stretches:** 10 seconds or more of the same thrusts drift slowly a little stronger and weaker, so they don't numb you.
  - **Thrust strength** (the slider under *Stroker → Vibrator*): how far it drops between two thrusts – low is an even buzz that follows the
    speed, medium lets go between slower ones, high drops deep after every thrust. It's saved with the new version.
  - **Goes on after the video:** what comes after its end is taken out.
- **Style**, on top: save Fix's switches, *Thrust strength* and sliders as your own style and put it on any other funscript. It works like Beat's styles, with its own list. *Plain Fix* is how Fix suggests it.
- **The sliders**, under *How strong*, *Each hit* and *Timing*, saved with this script. Untouched they change nothing:
  - **Range:** the weakest and the strongest point. **Dynamics:** left makes all hits the same, right lets hard strokes stand out.
  - **Stronger over the video:** a calm start and a big finale. **A calm moment:** 20 calmer seconds every 3, 5 or 10 minutes.
  - **Hit shape:** *As the stroke* (a slow one swells, a quick one hits), one of Beat's ten, or your own drawing. **How thick each hit is** and **Soft start** work with all of them.
  - **How busy:** to the left strokes that come close together become one hit, the stronger one. **Variety:** no two hits alike.
  - **Move the whole line:** up to 300 ms earlier or later.
  - The settings under *Your toy · every script* below them count for everything you play and aren't in the exported file.
- **Start every funscript like this** (the switch under *Save*): your switches, *Thrust strength* and sliders (not *Move the whole line*) become the start for every
  stroker funscript you fix. Changes while it's on are kept too. Off: each one starts as steamyfix suggests.
- **Before / After** is what your toy plays right now. On the script timeline under the video, the one your toy plays is the filled wave and the other one a thin white line over it; a small legend says which is which.
- **Save:** the new version is a second file, your funscript stays as it is. It's `Name.vib.funscript` beside the video, which other players load too. When a file
  with that name is there already, it goes into steamytoy's own folder and only steamytoy plays it. It moves along when you move the video.
- **Save over it / Save as a copy**: once there's a fixed version and you change a switch, the button splits. *Save over it* replaces it; *Save as a copy* keeps the one before as a small row right under *Save*, with **Play** (switches to it; the file names stay, so other players still find the one that plays) and **×** (deletes it for good).
- **Play the original again** puts the new version with the deleted scripts. You can make it again any time.
- **Your toy's own settings** (*Your toy · every script*) change After, the way they change a Beat script. Before plays as made. While a saved Fix plays, its lines are mint in the library and in gen.

Fix can't see the video or hear the music. It only knows what's in the funscript. Is a script early or late all through? Use the timing in gen's sidebar.

## 4 · steamygen and Beat

**A clip without a script** shows four cards on the video first: **Fun** plays its handmade funscript as it is, **Fix**
fits that funscript to your toy (see chapter 3), **Beat** writes one
from the music (below) and **Hero** follows a Cock Hero video's beat bar (below Beat).
Each card says how long it takes; a greyed card says why (a video without sound: Beat has nothing to
follow). Beat and Hero have a *vibrator* and a *stroker* button each, Fix has *vibrator*. **Another cut**: when the
video is another cut of one you made a Beat for – a longer intro, a shorter cut, a copy encoded again – a line under the cards says
which video it sounds like and how many seconds later (or earlier) the song starts here; *Use its Beat here* moves that Beat onto this
video as a new draft, to a few milliseconds. The other video's script stays as it is. It goes by the sound alone, never the name. After Fun the clip plays and doesn't ask again. A script you
make is a draft (see *steamyexport*): the bar beside the gen tab has **Throw away** (with an *Undo* for ten seconds; a script made for both toys goes with both its drafts, one you exported stays), and the **Export** button left of your toy lights up (a file that's there already stays), and steamylib waits
until you export it or throw it away. The kinds of script steamytoy made before have their own chapter: [Scripts from before](#scripts-from-before).

**Is your PC busy?** Before Beat, Hero or the queue starts, steamytoy looks at what other programs are using. When it's half of the processor or more, or most of the graphics card, or when less than about 1.5 GB of memory is left, a popup says so and names the programs: *Not now* or *Start anyway*. It keeps looking and tells you when your PC is free again. The graphics card and its memory only count for Beat, Hero doesn't use them. After *Start anyway* it doesn't ask for ten minutes. Fix takes seconds, so it never asks. Nothing about your programs is saved.

**Hero** (the red card) is Beat for cockheroes: videos with a beat bar, a row of beats (dots, hearts, icons, any shape) that slide to one spot.
It's **three steps** in the sidebar, while the video stays free:

1. **Find the beats.** Drag the bar under the video until you see beats, then *I see them*. Any spot will do: Hero reads the whole video, from the start to the end. In censored mode the cover hides the beats: *Show the video until Hero is done* or *Leave a window for the bar*. Nothing plays by itself.
   A video without a beat bar is one for Beat: *This video has no beat bar*, then *Use Beat instead*.
2. **Draw one arrow along the beats.** The ring hangs on your mouse (scroll makes it bigger): press where they land, drag to where they come from, let go. Drag the ring, the triangle or the whole line to put it right, hold Shift for a straight line in steps of 45°,
   scroll until the ring covers the whole shape the beats land on. It may hang over the picture's edge, only its middle stays inside. *Watch 5 seconds* plays a piece (without sound, only for this test) and says how many beats landed.
3. **Hero reads your video.** Thick dark red steam covers and blurs the picture first, then the reading starts, so nothing is spoiled (with fewer animations in Windows the picture just stands still). Beats that come from the right for a while and then from the left are fine too, with the same one arrow. Breaks are fine, however long: when the beats come back at your arrow, Hero reads on. While nothing lands it says *No beats since …*; can you see that they're somewhere else, press *The beats moved*. Do they never come back, that's the end of the beats: Hero makes the script. It only stops when nothing lands at all, or when you press the button:
   - An intro, a talk, a break? *No beats here*, and Hero reads on.
   - The beats are somewhere else now, or look different? Drag the arrow onto them, then *Read on*. It counts from the last beat that landed; before that it stays where it was. *Put it back* undoes it.

It's always the same one arrow. *Cancel* stands in the steps and in the top bar. While Hero asks, nothing of the clip's other script shows, and the bar under the video has the beats found so far. *Cancel* while Hero reads goes back to it; *Cancel* while the script is made brings the four cards back, and Hero remembers your arrow while
the video is open. Dragging never starts the video, and the toy stays quiet until the script is made. With the sidebar folded or in fullscreen the steps stand on the video.
Hero reads the video twice: once to look, once more in one go to write the script.

**Where Hero looks** (one folded line, it says how many parts there are to check; a click opens it) lists your arrow, where you moved it, the breaks and how long they were, and the parts of 10 seconds and more where nothing landed. The picture jumps there. *Change* moves the
arrow of that part or takes the move back, *Look at it* shows a part without beats: did the bar move there, drag the arrow onto it and Hero reads that part. *Read it again* goes through the whole video once more. Your thickness, shape, shift and own hits stay.

**What Hero writes:** one hit for every beat, and nothing in between; where none lands for a while, the toy rests. Hero learns what this video's beats look
like, whatever their shape, also in several colours, so the ring can sit a little off. Each place counts from its time to the next one's; where there's no
bar, Hero stays quiet. The hits are short and the toy plays them as they are, so fast stretches stay apart; *How thick each hit is* makes them anything from a
tap (20 ms) to a long buzz (300 ms), and there are ten hit shapes (new scripts start with *Fade*: straight up, then a long soft fall) and your own (*Draw your own*, below). *Strength* sets how strong they are. *What Beat adds* isn't shown for Hero. Hero's own **styles** stand on top of its sidebar and keep thickness, shape and strength, with the helper.
Closing steamytoy with a draft open asks: throw it away, keep working, keep the draft, or export. steamylib's ＋ script menu has Hero too. The places
are kept with the script until you delete the clip's last Hero script.

When it's made, the **AI view** turns on and Hero's ring blinks on every beat it read. **On the beat?** is for when the blinks come too early or too late:
*Move the whole line* (−300 to +300 ms, or − 10 ms / + 10 ms, *Back to 0*), or drag the red beats above the script line sideways.

**For a stroker** Hero makes one stroke on every beat of the bar, all the way down on the beat. Beats too close for a whole stroke get a shorter one.

**Stronger hits** (in the group *How strong*) has two ways. **Close hits**: the closer the hits sit, the stronger,
measured against the slowest and the fastest part of this script; *Fine-tune the climb* sets how strong the loose and the close ones are. A script with one steady rhythm stays full everywhere. **Every section**: a new section starts after a break and wherever the hits in the script change their rhythm (a pattern that repeats is one section). *Power* makes every section stronger than
the one before, *Width* makes its hits longer, *Both* does both; *Off* is how it starts. Where the hits are never changes. The picture shows the sections: click one
to go there, drag it up or down for a strength of your own (a white dot; double-click or *back to the rule* takes it back). That works with *Off* too: then only this section changes. *Fine-tune the climb* has the first and the last
section, four ways to climb and *It also climbs inside a section*. With only one section it climbs through it. The rule is saved with your style and fits every video; sections you
dragged, joined or split stay with this one. *Show the sections above the time bar* is a switch, off at first; point at a block there and drag its handle, a click goes there, a double click takes your height back. While a video plays they are thin outlines. *Sections wrong? Join or split*: **+** joins two, a click
inside one splits it there, *Back to what Hero found* undoes all of it. For a stroker, power is how far the stroke goes (100 % = as far as there's time between two hits), and there is no width.

**Draw your own hit shape** (for vibrators, in Beat and Hero): *Draw your own* stands under the ten shapes. Press in the picture and drag from left to right: left of *the beat* is the soft start, right of it the tail. Drag a point, click the line for a new one, pull one out to remove it, or draw again; *Start from* takes one of the ten. The dashed line is your shape at the script's thickness, the grey steps are what the toy is told. *On the beat* says how clear the hit is; if it's *not yet*, *Put the top on the beat* helps. *Try it on the toy* plays it until you press *Stop* or Esc, a minute at most. Saved shapes stand under *your shapes*, with *Change · Copy · Rename · Delete*. Every script keeps its own copy, so a changed or deleted shape never changes an older script, and a style takes its shape along. A script for a stroker shows the tiles in grey: a stroker keeps the built-in ones.

**The sidebar in your order**: drag a group by its head. All groups shrink to one line, the others make room, Esc puts it back. Beat, Hero, Fix and a funscript each keep their own order; *Groups in the usual order* in the ⋯ menu brings the old one back.

**Under that ceiling** (the switches stand under *On the beat?*): Hero's hits stay exactly on the bar, but how hard can follow the song. *Stronger in the drops, softer in the
breaks* (the drops full, a build-up climbs, the calm parts and the breaks softer), *Edge mode* (every other drop held back, the last one
always hits) and *Save it for the end* (the last fifth climbs, holds back two bars, the last 10 s the strongest). All of them
start off: every hit is full until you switch something on.

**Full first hit after a break** (for vibrators, on): after 1.5 seconds of silence the motor stands still, and a short hit is over
before it's up to speed. steamytoy starts it a tenth of a second earlier, never higher than the hit itself. It's kept with your toy and counts for every
script; Beat has the switch in *Each hit*, under *Your toy*.

**Fix it while it plays**: point at the script line and a small square **＋** sits on the white line. Click it and a
hit lands right there; while the white line is inside a hit it is a **−** and takes that hit out (click a faint ghost to bring a hit back).
Your own hits have a white dot, the ones you took out stay as dashed ghosts. *Your changes* in the sidebar counts them, **What plays**
switches between *Yours* and *As Hero made it* to compare, with *Undo* and *Back to how Hero made it*. How Hero made it is kept with the
script and goes with it when you delete it.

**＋ new script**, in the bar above the video, brings the cards back for a clip that has
a script. Each card shows what's there (*✓ 3 Dec · exported*): **▶ play** picks that one, **＋ a new one** makes another beside
it, for a vibrator or a stroker. Nothing is ever written over: the new one is a draft. While it waits, **what plays** at the top of the sidebar swaps between
the new one and the one from before, at the same second; with several, the small arrow lets you pick which. The old one is only
there to compare, so the settings rest while it plays. *Throw away* takes the draft away and the old one plays again.

**While it's made** the sidebar shows the path: what happens now and why, how far it is, and every step with what it found
(the tempo, the drops, the cuts, the hot moments, the hits). *What goes in* names the style, the strength, what Beat adds and the helper.
Making one for both toys: yours plays first, one line on top says how far the other one is. When both are there, *Stroker line* (or *Vibrator line*) under the video, in gen and in vibe,
lays the other toy's script over the one you see, as a thin blue line. It's only to look at.

**The sidebar is one list**, the same for Beat, Hero, Fix and Fun: the name on the left, its value or switch on the right. The script's name stays at the top while you scroll. What you can do
with the script is in the top bar: *↶ ↷ · ＋ New script · Throw away · ⋯* beside the gen tab. **⋯** has the rare things: the file name, start over, delete, *Groups in the usual order*.

- **Pins:** click the small pin beside a setting's name. It stays in its own group and is always in view there, also while the group is closed; another click sends it back. Beat, Hero,
  Fix and a funscript each keep their own pins.
- **While the cards ask,** the sidebar waits and says what the kinds are.
- **Fun:** *Plays as made* with a **Strength** slider (how strong it is right now) and *Doesn't fit your vibrator? Fix it →*, which lists what Fix would change.
- **Move the whole line** (in *On the beat*): −300 to +300 ms when a whole script feels early or late. Only that script moves.
- **The 4k switch** (*original · 4k upscaled*) sits in the bar under the video for a clip with an upscaled copy; edit has it too.

**〰 Sound** in the player bar shows the sound (the bass and everything) behind the script.

- **Works best with PMVs:** steamyscripts follow the music, so they shine on PMVs, HMVs, Cock Hero and other music
  videos. A video without music has no beat to follow.
- **Beat:** pick it on the cards, nothing starts by itself. A quick **sound check** says how much steady
  music the video has, and whether Beat fits. **The hits aren't written by AI:** they come from plain sound analysis on your PC
  (tempo, beat grid, the song's parts, see *On the beat*). Two [small AIs](#the-two-small-ais) help: one (Beat This!)
  finds the beat and one watches the video; both have a switch in the group *This clip*. steamytoy reads
  the audio and saves **`Video name - Beat v41 - vibrator.steamyscript`** as a draft in steamytoy's own folder. How it was made and which toy it's for stand inside the file, and the library shows both on the tile.
  If that folder can't be written to, it goes to `%APPDATA%\steamytoy\auto-gen\`.
- **Where they go** – every new script is a draft in steamytoy's own folder; the **Export** button puts it in your
  folders under the names other players load. *＋ New script* makes another one beside it.
- **Delete every script steamytoy made** – Settings → Scripts → *Tidy up*: deletes every script steamytoy made, for good
  (tick which kinds: steamybeatscripts, steamyfixscripts, older steamyproscripts and steamyjoiscripts, and the ones put aside earlier).
  Funscripts and steamyscripts you changed by hand or in steamyedit stay. It counts them first and only deletes on a second click.
  Everything steamytoy noted about them always goes too (what the AI saw, the beats, the sound notes), so a
  script made again starts from the beginning. Afterwards it looks again: *checked: everything is gone ✓*, or what's still there.
- **steamytoy knows its steamyscripts by what's inside:** each new one carries an ID card in the file (what it is, for
  which toy, the video's name, length and size – no folder; other players ignore it). It never writes over a file that
  isn't its own (yours gets the steamytoy name instead, numbered if needed); a **renamed video** gets its steamyscripts
  back on the next sync (renamed along – *✓ found their video again*); a very long name is shortened (…) to fit
  Windows' limit. **Older names** (`… steamyscript pro vibe`, `… steamyscript beat vibe`, `steamytoy-auto-script`,
  `AUTO-GEN`, `Video name (2).steamyscript`) stay recognised – *Rename them…* in Settings → Scripts shows each old name and its new one first, and
  **Undo** puts them back.
- **When it's done**, the video and the sidebar say so, and it plays when you press Play. A problem shows in orange or red. The video can't be played until then: the play button is grey, and a press says why.
- **Read once:** to make or tune a steamyscript, steamytoy reads the video's sound once and keeps the result – small
  curves, no audio, no video names – in `%APPDATA%\steamytoy\sound-cache\` (at most 500 MB, oldest first out). Tuning
  that video later starts instantly, even for big 4K videos. A changed video file is read again. Settings → Privacy &
  backup → *Sound analysis* shows the size and deletes it.
- **Six groups** by what they answer: *How strong* · *The song* · *Each hit* (a stroker: *Each stroke*) · *On top* · *On the beat* (Fix: *Timing*) · *This clip*. Only what
  fits your toy and this kind of script is there. Over them stand *Style*, and for Hero *Where Hero looks*, for Fix its own cards.
  A closed group shows the settings you pinned in it, and *n more*. Click its head and the rest opens under a line. Nothing opens or folds by
  itself (in Fix, *How strong* and *Each hit* stand open until you close them); each kind of script remembers its own. Settings under *Your toy · every script* count for everything you play, those under
  *This clip* only for this video.
  **Search a setting** on top looks in all groups, also by a setting's older name. **Changed** shows only what differs from your style, each with
  a way back ↶. × brings the list back.
  *Helper* stands at the foot of the column, in gen, vibe and edit.
- **For vibrators and strokers:** Beat and Hero each have three buttons on their card, *vibrator*, *stroker* and *both* (the one for your toy opens, the other one is made right after it and waits in export; Hero asks only once).
  The toy that's connected has a green dot, a click on the card itself makes it for that toy. Beat for a
  stroker has the same hits as for a vibrator, each one a stroke that ends all the way in; Hero strokes once on every beat of the bar, all the way down on the beat, shorter where they come fast, and waits in the middle where the bar
  stops. Every new stroker script is written inside the stroker guard. The queue in the library makes both. A stroker plays every script made for strokers, handmade ones and the ones steamytoy made before.
  **A stroker never moves with a steamyscript made for vibrators**, because that can be far too fast: the toy stands still
  and vibe's column says why, with a button to make one for your stroker. A vibrator does play a stroker script; vibe's column says so, with a button to make one for your vibrator.
  Real funscripts always win.
  **The pattern** (in *Each hit*):
  - **On the beat** (the default):
    - **Tempo map:** it measures the tempo every 2 s (70–180 BPM, checking half / double / ⅔ so a trap or half-time
      beat isn't taken at the wrong speed) and follows the most likely path – so a **PMV that switches songs** gets
      the right tempo for each song (*128 → 150 BPM*).
    - **Beat grid:** per song one even grid, its tempo measured exactly from all the kicks (a tempo off by 0.1 %
      drifts by a third of a second over a song), placed on the **kick drum** – loud hi-hats or snares between the
      kicks don't pull it onto the off-beat. Where an edit jumps to another spot of the song, a new grid starts.
      The tempo is also heard from the hi-hats and snares, so soft songs without a hard kick get a grid too.
    - **The song's parts:** **drop** (the bass close to the loudest the video gets), **groove** (a steady beat, less
      drive), **build-up** (found backwards from each drop: the stretch where the highs and the drums keep rising –
      snare rolls going from quarters to 16ths, risers), **pump** (only the bass drops out, the rest keeps going),
      **break** (the music stops) and **calm** (no steady beat: an intro, talking). Drops start exactly on their beat.
    - **Vibrators:** every beat is a hit of its own: straight up, a short top, then it rings out, and a real
      pause before the next one. Each hit is **as strong as the song's own beat** there: a clap
      on top of a kick lands hardest, a soft beat is a soft hit. Where all beats are alike, the accents come in fours, the strongest on beat 1. Right **before a drop it goes quiet**, and
      the first hit lands where the music really comes in and stays (a lone boom before it doesn't count);
      the **biggest drop hits hardest**. A groove gets lighter taps, a build-up
      starts low and gets stronger, a pump is softer, a break is silent, and stretches without a beat
      are single, softer hits on their loudest moments. **How strong each part is comes
      from the song's story**: how much is going on there, against the loudest the song gets. A tease is
      lighter, the real action hits, a cool down with a beat keeps a good share of its strength, and the last big part is the
      biggest. A build-up climbs until the drop, also where only the bass goes away before it. When the bass
      slams in, stops for a moment and is back, so does your toy. Where the song clearly gets bigger it goes quiet for a moment, then comes a big hit, also without a drop. Hits a motor can't keep apart are never written: in very fast songs it plays every other beat.
    - **Strokers** get the same hits as a vibrator, with everything Beat hears and sees below. Every hit is one stroke that
      **ends all the way in**, right on its moment. How strong it is = how far out the stroke goes before, and how fast it is: only the strongest go
      as fast as the stroker guard allows. Hits closer than about 0.3 s have no time for a real stroke, so the stronger one stays; in a fast stretch it's
      every other one. After a long gap it waits in the middle.
    - **Vibrators: every part has its own pattern**: the script is as strong as the song is at each moment, and
      build-ups climb. Calm parts are slower and ring out. Where the kicks leave beats out, the hits are the kicks.
    - **Vibrators: Beat watches the video** (with [the small AIs](#the-two-small-ais)): a small AI (NudeNet) looks at the
      whole video first, every frame (every second or third one in a long video), about 45 seconds for 3 minutes of a 60 fps video, only the first time. While everything is
      covered Beat teases: soft waves, sometimes one doesn't come, or it climbs and stops right before it. Right before
      something shows it climbs and goes quiet, then one big hit, and it stays strong as long as it shows. A quick flash is one
      hard hit. It also sees what bounces (hard down, light back up, as often as it bounces), how near the camera is
      (a close-up hits harder and rings out longer) and how much there is to look at while it's covered. **The more you see, the
      harder it hits**, only as long as it's in view: the hits stay where the song has them, and their strength
      goes up in big steps, from clothed tits over a clothed crotch, bare tits, a naked ass and an ass that shows everything to
      a pussy at full power. **The first time counts**: the first time the video shows more than ever before (the first
      bare boobs, the first ass, the first pussy), it hits at full power for four beats, right on the beat where it shows. Every time one of
      them comes back into view it gets one full hit. *AI view* under the player shows boxes around what Beat saw. The hits stay on the song's beat. Everything stays on
      your PC. Off: *This clip → Watch the video*; then, or without the small AIs, it goes by the song alone.
    - **The end follows the song:** no part gets stronger only because the video is nearly over.
    - **Cuts on the beat**: you feel every cut. A cut close to a beat shares one hit with it, a cut between two
      beats gets a hit of its own, and the hits beside a cut step back a little. Three or more fast cuts in a row are a run of fast hits, the
      faster the harder, up to 8 a second (on a vibrator with *Fast* sending; *Safe* sending leaves some out). A stroker gets only the ones it has room for.
    - **Faster and faster**: Beat listens for rolls with ears of their own. A drum or a clap that comes faster and
      faster becomes hits that speed up with it, up to about 10 a second, climbing right into the drop. A roll that's too quick for a toy runs at the
      toy's top speed. Its switch: *Faster where the music is*. In a busy drop there's also a smaller hit between two beats.
      In drops and build-ups the picture only makes hits stronger, never weaker.
      A bass that comes every three quarters of a beat gets its own hits, with the same switch.
    - **The speed of the action**: where the picture moves a lot, each hit is stronger and snappier. In slow motion or
      a still shot every other hit leaves and the rest ring out longer.
    - **What Beat adds**: the card on top of gen's sidebar, above *Style*. It's one line (*6 of 7 on*): click it for the list, with *All on*, *All off* and why some wait. One switch each for *The more you see,
      the harder* (it softens a hit at most to half of what the music gives, never mutes it), *A spike when it shows*, *Every beat between the drops* (grooves and build-ups hit on every beat,
      like handmade PMV scripts; off = every other beat there), *Faster where the music is* and *Big and small hits* (twice a beat where the bass plays twice in a drop, and the first hit of each bar the strongest and longest), *Cuts on the beat* and *The speed of the action*.
      All on by default. Switch them all off and the hits come from the song alone. Your choice counts for the next scripts too. The
      first three and the action need *Watch the video*.
    - **Update to the newest Beat**: an older Beat script shows this button on top of gen's sidebar. *Never show
      again* hides it for good; steamylib → Filters → *Can be updated* still finds them.
    - **Edge mode** (in *The song*): every other drop is held back – it goes quiet where it should hit,
      then only the groove plays; the next build-up winds up again, and the last drop always hits.
    - **One click, like a person scripted it:** a new steamyscript follows the song's **8-bar phrases** (a big hit at
      the start of each), finds where a drop **really** starts (a riser bar often counts as the
      drop), goes **quiet for the two beats right before every drop**, plays a **breather** where the highs and the
      voice drop out, and makes the **last drop a little stronger**. For vibrators there's **real silence between the
      hits** – a motor needs time to spin down, a low hum in between makes a drop feel like one long buzz. It **picks a
      recipe by itself** from what it heard and says why (for example *Picked by itself: Slow burn*),
      unless you starred a start style. And it **looks at the picture**: once, in the background, it finds the hard
      cuts of the video (PMVs cut on the beat) and every one of them is a hit (*On top → Feel the cuts*). The first hit of a drop goes right onto a cut
      up to 0.3 s beside it. Softer cuts and very fast ones count too. *Feel the cuts* at 0 leaves every hit on the music.
    - **How the song plays** – six **recipes** set a whole feel at once: *As heard* (everything as the music has
      it), *Slow burn*, *Big drops*, *Steady*, *Rollercoaster* and *Edging*. They only set the settings below
      – change anything there and it says *your own*.
    - **The song's parts** (in *The song*, *On the beat* only): a small **mixer** – Groove, Build-up, Drop and Break each
      get their own **strength** (0–150 %) and **speed** (½× every other beat · 1× · 2× double time, on a vibrator only where it can keep the hits apart); **Build-ups wind
      up** late (calm for long) … early (racing to the drop); **The drop comes in** with a *Hit*, *Soft*,
      a *Burst* (full power from the first moment) or a *Slam* (a longer quiet, then everything at once); **Breaks** *Auto* / *Silent* /
      *Waves* / *Hold*; **Over the video** – from the same all through to a calm start and a big finale; **A calm
      moment** of 20 s every 3, 5 or 10 minutes (never in a drop or a build-up).
    - **On top:** **Accents** (to the right beat 1 of every bar stands out, to the left the beats between), **Timing feel** (in *On the beat*: every hit up to 40 ms earlier –
      eager – or later – laid back), **Fills** (at the end of every 4 or 8 bars: a short breath and then a big hit) and **Variety** (a
      little different every beat, so long parts don't feel mechanical).
    - **Hit shape:** vibrators – **Shape** (Fade, Block, Spike, Peak, Step, Swell, Bell, Kick, Double, Throb, and your own ones, see *Draw your own hit shape*), **Hits** sharp … swelling into the beat, **How thick each hit is** (20–300 ms, as in Hero: every hit a crisp block, played without the long hold); strokers –
      **Strokes** fast down / slow up … slow down / fast up, and **Fast songs**: every other beat (long strokes) or
      every beat with shorter strokes (they stay within your speed).
    - Everything at its start position plays exactly as Beat made it. These settings are part of a style too.
    - **Layers** (*Follow the sound*, in *It listens to*): instead of one frequency range, the **kick**, the
      **snare** and **voices** each with their own weight.
    - **What it heard** (in *This clip*) – e.g. *128 → 150 BPM · 6 drops, the first at 0:26 · 2
      build-ups* – and the **song map**: a strip with the parts in colour (height = how much is going on, a dashed line
      where the tempo changes, a white line for the playhead). **Click a part to jump there.**
    - *Detail*: low = every other beat, the middle = every beat in the drops, high = every beat. *Strength* / *Stroke range* and *Dynamics* (how much harder the stronger kicks hit) work as usual;
      *It listens to* picks the drum it follows. Without a steady beat anywhere (talking, ambient sound) it
      plays single hits on the loudest moments.
  - **Follow the sound:** the line traces the loudness of the chosen frequencies (a boom with a soft tail rises fast
    and falls slowly).
  - **One per beat:** one up-and-down per detected sound hit.
- **The same settings for every new script:** save them as a style and give it the ★ (see *Styles* below).
- **The steamyscript queue – for many videos, also overnight:** steamylib → **Make steamyscripts** opens a column on
  the right. **Drag videos in** (tiles from steamylib, or files from Explorer – onto the button, and the column opens after a moment), right-click a video → *Make
  steamyscripts – into the queue*, or add every video in the view that has no script yet with one button. The column
  **slides in over the tiles by itself as soon as you drag a video** (nothing moves; drop the video in and it becomes the open column), and
  while you drag it shows **Beat · Fix · Hero** with three fields each, *vibrator*, *stroker* and *both* (Fix only *vibrator*): drop a video on one and it gets that. **Make** on top sets the kind for
  every waiting video and *for a* the toy; a click on a video's mark or its toy changes just that one. Fix is made right in the queue (it needs a handmade funscript for
  strokers). You show Hero the beats first: its row has *Show Hero the bar in gen →*, which opens the video in gen.
  A Beat video gets a
  **steamybeatscript** for the toy you chose, in seconds (the first time a little longer when the AI watches it). Your start style is used; a version a video has already is skipped. It works through them one after the other in the
  background – keep browsing and watching meanwhile. **The PC stays awake** while it runs (the screen can still turn
  off); **Shut down when done** turns Windows off at the end (60 s to cancel). Leave steamytoy open, not minimised –
  minimised, the queue waits until you bring it back. *▶ Open* plays a finished one in steamygen,
  *Play the finished ones* plays them all, one after another. What gets done meanwhile joins the end.
- **It saves itself:** a moment after you change something, the draft is saved. **↶** in the top bar goes back step by step.
  Opening another video while a change is still waiting saves it right away.
- **Styles:** settings you keep for other videos. The *Style* section in gen's sidebar shows the style this script is in;
  **click its name** for the list: the built-in ones and **yours**. Beat, Hero and Fix each have their own list and their own ★; they never mix.
  - **Three parts**: the **feel** (every setting of the script and how your toy plays it, not the toy's limits or timing), the **helper**
    (your steamyhelper look). A style can have both or only one of them. A helper that came with a style goes when you pick one without a helper; one you put on yourself stays.
  - **Click a name** and all of it goes on. The three **small marks** beside a name put on only that part, for this video.
  - **feel · helper** under the name: a number says how many things you changed there. Click one to see each change, before and now, put back
    just one, or put the part into your style or take it out.
  - **Save** (into your style), **Save as new…** (tick which parts go in) and **Back** (all as saved).
  - **★** beside a style, built in or yours: new videos start with it. Without a ★ they start with *Balanced*, a Hero with *Plain Hero*, a Fix with *Plain Fix*. In Fix, ★ and *Start every funscript like this* switch each other off.
  - **Beat's built-in ones:** Gentle · Balanced · Intense · steamy · Bass hits · Voice. **steamy** goes all in: full range, the strongest accents, twice the hits, everything *What Beat adds*, real breaks, and on the video soft edges, *Glitch* on the hardest hits and the hearts.
  - **⋯** beside one of yours: *Rename · Share… · up / down · Delete*. You can also drag a row by its dots. Deleting has **Undo** in the message.
  - **Save what's on now…** and **Import…** at the bottom. With more than seven styles there's a search on top.
  - A script remembers its style, also when you rename the style or open the video another day.
  - **The same list stands in the window *Helper*.** On a handmade script a style puts on its helper; the script itself is never touched.
  - Each style is a file of its own in steamytoy's folder, under `styles\beat`, `styles\hero` and `styles\fix`. *Settings → Privacy & backup → Your styles* shows and deletes them.
- **A stroker funscript on your vibrator?** That's [Fix](#3--fix-steamyfix-in-steamygen).
- **Sharing a style:** *Share…* (behind the ⋯ beside it) saves it as **one small file** (`My hard drops.steamystyle`) to give to anyone. They use
  **Import…** – or just **drop the file onto steamytoy**. The file holds only the settings, no video names or
  paths; everything read from a file is checked and kept in range. Styles are part of the settings backup too.
- **It listens to** (in *This clip*, for *Follow the sound* and *One per beat*): Bass · Bass+kick · Voice · All, or pick on the bars, 20 Hz – 4 kHz: **click a bar**, **drag across bars**, **drag a white
  edge** to fine-tune, **drag the pink middle** to shift the range; ← → shift it, Shift + ← → widen it. The bar height
  is how loud the video is there. Only what's inside the range counts, so "Bass" follows just the bass line and the kick.
- A video without sound can't get a Beat.
- **Player:** double-click a video in steamylib, or **drag one in** from Explorer. Its funscript is found automatically. Drop a
  `.funscript` onto the player to use a different one.
- **A funscript and a script from steamytoy for the same video:** both stay, and the list under the script's name swaps between them. steamytoy
  remembers your pick for that video, and the library shows both on the tile.
- **The beat** (gen, Beat's card): when the tempo is wrong, tap along with *Tap* or **T** (3 taps or more), use ½× / 2×, and press
  *Beat one is here* on a downbeat. The script follows your beat; *back to what it heard* undoes it. *Click on the beat* ticks along, for this video only.
- **Share card** (Export → *Share card…*): a wide picture of the script's heat in the colours of the line under the video, its length, kind and toy. *Copy the picture* puts it
  on the clipboard; the switch leaves the clip's name out. No video and no file go with it.
- **What it saw** (in *This clip*): when Beat watched the video, it lists what it saw, each with a small
  picture, from when, and how sure: **■ measured** (counted, like the cuts), **~ guessed** (the small AI) or **✎ set by you**.
  A click opens it with every moment it found, each with picture and time; click one and the video goes there. **No, it isn't** takes it out of what Beat sees and the script is made again. Censored mode shows no pictures.
- **Strength without dragging:** the two numbers beside Strength's grips have − and ＋ (Shift: 10), or type a number.
- **The kinds' signs:** beside its colour every kind has a shape and a letter: Funscript a square F, Beat a round B, Hero a
  triangle H, Fix a diamond X.
- **Pin to compare** (beside the script button in gen): pins the line you have. Change a setting, press **C** to feel the pinned one
  at the same second, **C** again for the new one. The pinned line is dashed on the script line; × unpins.
- **Tap along** (Settings → your toy → Timing): the toy pulses once a second; press **Space** each time you feel it. After 8 taps
  *Set Timing* moves your toy's timing by what you felt.
- **Parts without a script** (vibe's column): what the toy does where the script has nothing for a while: *Rest*, *The music*
  (a funscript, on a vibrator), *A pattern* (a soft wave, on a vibrator) or *Skip ahead*. Such parts are empty on the line under the video.
- **Who drives your toy:** right after your toy's name in the top bar: *the video* (with the script's name: Funscript, Beat, Fix, Hero),
  *a pattern*, *the PC's sound*, *the sync test*, or *stopped · the next start is soft*. Nothing shown = nothing drives it.
- **The line under the video** shows how hard each part is, as hills in the script's own colour: the higher and brighter, the harder.
  When the toy does nothing for more than 2 seconds, that's a break, and the line is empty there.
  Every crazy part shines brighter: there the script suddenly gets much harder and stays there. The brightest is the craziest. It has a sharp edge where it starts, so you
  can click right before it. If a script is equally hard all the way, there are none. Each script is measured against its own hardest parts.
  A Hero script has a simpler rule: the closer its dots hit together, the higher and brighter. How strong each hit is doesn't count there.
  Point at the line and it says the time, a break or a crazy part. The thin line on a tile in the library shows the same.
- **Recover after a crash:** if steamytoy closes by itself while edit has changes that aren't saved, the next start shows a line under the
  top bar: *Recover from …* opens the clip in edit with your work back (not saved yet: Save or Throw it away); *Not now* asks again next time.
- **Soft start and timer** (the clock in the player bar, also Settings → Watching): *Soft start* – when a video starts, the toy fades in
  over this time (1 s; 0 to 10 s, 0 = off), so a script you don't know can't start at full strength. Not after a pause, unless it was
  longer than 10 minutes. A stroker starts small after every Play, for 3 s at least, also with 0 (see *Safety*). The first Play after Stop comes in over 6 s at least, on every toy. After you change the time, the next Play uses it, so you can try it. *Stop after* – a timer, 5 min to
  2 hours, off until you set it. It counts while a script plays, also over several videos, and the time left stands next to the
  clock. In the last 30 seconds a note on the video offers *5 min more*; then the toy fades out and the video pauses. Neither
  works in steamyedit, where you want to feel the script as it is (only a stroker starts small there too).
- **The bar under the video** shows the calm and wild parts and where you are: click or drag it to jump. Move along it and a small picture shows that moment with its time (covered in censored mode).
- **Hide the beat bar** (with a Hero script: *Beat bar shown* under the video, beside *Script shown*): the first time you drag a box over a Cock Hero's beat bar and it's blurred, or black. Drag inside the box to move it, its corner to resize it, *Done* or Esc to finish. From then on one click hides or shows it, for this video only. The ▾ beside it has *Blur*, *Black* and *Move the box*. The file isn't changed, and Hero still reads the bar: while it asks where the beats are, the bar shows.
- **The copy button** next to the video's name copies the name. **Going to steamylib pauses** the video and the toy.
- **The script view's layers** (☰ on the script view, or the ▾ beside *Script shown*): the vibration, the script line, the sound, the action,
  the AI line (only with *AI view* on: who leads as the wave's floor – pink the music, amber the action, the playing part brighter,
  its name just above – and what the AI saw as thin lines with their word at the top; the wave keeps its height), the guides – each on or off and how strong; the background's strength; and *Over the picture* (the
  script view sits on the video's bottom edge – with a lower background the picture shows through).
- **The ▾ beside the player bar's switches** (or a right-click on them): *Script shown* opens the layers above; *Sound*
  – how strong, the bass and everything each on or off, how tall; *🧠 AI view* – how strong, line width, filled boxes,
  names and how sure the AI is, and which body parts it marks. Faces, feet, bellies and covered parts are there too, off at first.
  For a video it has looked at with an older version it looks once more.
- **Jump to the next drop** (`N`, `Shift+N` back, or the ⏭ button): with a song map it jumps between drops and
  build-ups; with any other script to where the script starts again after a pause.
- **Quiet parts of a script** (Settings → Watching): *Fill them with the music* – where a
  funscript does nothing for a while, the steamyscript engine plays along (a bit softer) and hands back when the
  script starts again; nothing is saved, and *This video* has a button to fill (or un-fill) one video by hand.
  *Skip them* – a countdown on the video, then it jumps to just before the script starts again
  (*Don't skip* / *Skip now*). *Quiet means longer than*: 5–60 s.
- **Hide the sidebar** with the button at the top left (or `S`) for a bigger video; steamytoy remembers it.
- **Tooltips:** rest the mouse on a button that's only an icon, and it says its name and its key (*Play* `Space`, *Loop*
  `R` …). **A name with a dotted line under it has help:** rest the mouse on it and it says what the setting does.
  Settings → Look → *Help when the mouse rests* switches them off. **Colours:** the window takes the colour of the script that plays (cyan a funscript, violet Beat, red Hero, mint Fix; pink and cyan with nothing). Settings → Look → *Colour follows the script*, switched off, keeps pink and cyan whatever plays (only the script's name shows its kind), and *Soften the colours* makes them calmer. After you click a button, the keys stay hotkeys: Space plays /
  pauses, the arrows jump.
- **Nothing sits on top of the picture.** The heatmap and the script view (what's coming) sit **below** it – shown
  from the start; **Script shown** (or `H`) hides them. The row of key hints under the player is off – switch it on in
  Settings → Watching.
- **steamylib beside the player** is in the [vibe tab](#vibe-just-watch). In steamygen the button at the right end of the bar folds the sidebar (key **S**), *← back to vibe* at the left end goes back to watching.
- **steamyhelper** (*Helper* on the right of the player bar, or `M`): something on the video that moves like the toy – to see
  whether the script fits what happens on screen. **Placing it:** drag its two round handles onto the spot – the
  white one is where the stroke goes down to (a vibrator's helper sits there), the pink one where it goes up to. The
  mouse wheel over a handle changes the size for this video. Clicks on the handles never pause the video; steamytoy
  remembers the place per script (relative to the picture, so it stays put in fullscreen).
  **Every script has its own:** a new script has no helper until you press *Helper* or your style brings one, and a look you give it is only for that script.
  It's saved with the script, *Export* writes it into the file, and steamytoy shows it wherever you open that script. Changing the look of an exported script in gen makes a draft; the exported file
  stays until you export again. In vibe the change is only remembered. A handmade script's file is never touched. Scripts from before start without one: press *Helper* once and the look you used last is back.
  ***Only from*:** open *Effects*, pick one and set from which strength of a hit it shows. At 90 % it waits for the hard ones; the line under the slider says how many hits that is.
  On a stroker it goes by how long the stroke is. *all* = every hit.
  **The window *Helper*:** the ▾ beside *Helper* opens it. In gen the button stands below the sidebar, in vibe in the column on the right, in fullscreen in the player's bar. The window lies on the sidebar, so the video keeps its size and you see all of what you try. With no sidebar there (fullscreen, folded away) it lies at the video's right edge and steps aside while you hold a slider; *Hold to look* clears the view. It has three pages, *Looks*, *Effects* and *Backdrop*. The look you used last is what the next script starts with when you press *Helper*.
  - **Ten looks:** *Circle + Edges*, *Just the sides*, *Rhythm game*, *Runway*, *Club*, *Barely there*, *Hard hits*, *Slow burn*, *Tell me*, *Fireworks*. Point at one and a
    popup beside the window plays it on the picture your video shows (the video itself stays as it is), click and it stays.
  - **Your styles** stand first, each with its helper; then the ready-made looks, and *No helper*. The name at the foot of the window is the style that's on. Change something and *Save* puts it into that style; *Save as new* makes another one. A look you had from an older version is a style called *My helper* now.
  - **How much** turns the whole look up or down. **Colours:** the picture's own, one of six pairs, or your own; it counts for every effect.
  - **Easy on the eyes** takes out everything that shakes, zooms or flashes, in every look, until you switch it off. **Without it steamyhelper follows every hit, however fast:** if
    flashing lights are a problem for you, switch it on before you play.
  - **Backdrop** (*Glow* from the start) is about the black beside an upright video, or above and below a wide one. *Black* leaves it as it is, *Glow* lights it up in the video's own colours, bright at the picture and
    dark at the window's edge. *How strong* sets the light, *Moves with the hits* lets it reach a little further on every hit, never as a flash. It's one choice for every video, not part of a look, and works without the helper too.
    A video with black bars in the file itself stays nearly dark there.
  - **Effects** shows every effect as a small moving picture that says when it shows, in six groups. Point at one to see it alone in the popup. A click puts it on and opens its settings under the pictures; one that's
    already on stays on. The small switch takes it off. *Show me* plays an effect that only comes at certain moments. In censored mode the popup's picture is covered too.
  - **Hearts** (*Effects › At the sides*): with a steamybeatscript whose AI watched the video, small neon hearts come in from the edges of the picture and beat twice when it saw the pussy
    revealed and it stays in view for 2 seconds – right on the frame of the reveal, not on a blip, and not while there's a penis in the picture or sex going on.
  - **Saving:** when something changed, *Not saved* stands at the foot of the window with *Back*, *Save as new* and *Save*. A ready-made look you changed becomes a look of your own, and you can type its name right
    there. Pick another look without saving and the change waits as *Not saved yet*. The × on a look of yours asks once and removes it.
  - **Circles:** Circle · Glow · Dot · Closing rings. **What's coming:** Beat bar · Runway · What's coming · Charge · Skyline. **At the sides:** Edges · Flash on hits · Ripples · Level posts · Embers · Dark corners · Bar sweep · Corner
    marks · Northern lights · Soft lights. **Moves the picture:** Glitch · Zoom punch · Shake · Colour lift · Light leak · Speed lines · Sway · Colour wash. **Words and counting:** Part names · Drop
    countdown · Four pips · Pulse line · Hit counter. **Rests and the end:** Finale (the last ten seconds) · Rest steam (while the toy rests).
  - Effects that go by the song's parts are dashed until the video has a Beat script. While a part of the picture is covered (censored mode's boxes, body parts or a window), the cover moves with the picture.

  **Some effects in detail** (click one under *Effects* for its settings):
  - **Pick one or more:** several helpers can run at once (say Edges + Glitch + Beat bar). A click on *Helper* (or `M`)
    shows or hides everything you picked. The helpers: *Circle* (travels along the line with the script – your range, invert and the timing for this
    video included; a vibrator's pulses) · *Glow* (a soft gradient at the white handle that changes colour and shape,
    and stretches along the line when a stroke is deep) · *Dot* (a solid glowing dot that travels like the circle) · **Edges** (nothing on the picture at all – only the screen
    edges light up as strong as the toy runs, in your colours; optionally the whole screen flashes on hits; *Sits on* puts the glow on the player's edge, black bars included, or on the picture itself; *Colour from: The picture* gives each side the colour of that side of the video, frame by frame, instead of your two colours. A nearly black side takes the whole picture's colour. In censored mode the picture stays covered, only its soft colours show at the edge) · **Glitch** (chromatic aberration on the video itself: towards the edges of the picture its colours drift
    apart like through a lens, the middle stays sharp – stronger the harder the toy runs, with a push on every hit of
    the script. Its *Look*: **Lens** (red, green and blue from the middle outwards),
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
  - **Two colours:** one for *low* (soft vibration, top of the stroke) and one for *high* (strong vibration, bottom of the
    stroke). *Colours* sets them for the whole look.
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
  - `M` turns your look on and off.
- **What the script view draws** goes by what the script is made for: filled waves = how strong a vibrator gets, a strong line
  with dots = where a stroker goes. Only a handmade script shows what your connected toy makes of it.
- **Vibrators:** the script view also shows what the toy really does – a pink area under the line is the vibration
  strength after *Curve*, *Strength*, *Smoothing* and *Skip long holds*. **Curve** changes how strong each height of the
  line feels: *Soft* keeps low parts gentle, *Punchy* makes even low parts strong (half height → about 68 %).
  With *Cut off* on, a dashed line marks where the toy switches off, or where the top is cut. *− shows 5.5 s ＋* at its top right is the zoom: how many seconds of the script you see at once.
- **Drag the script view** sideways to move through the video – like pulling the line: drag left to go further in,
  right to go back. The video pauses while you drag and plays on when you let go. **Zoom** with the mouse wheel (or
  the − / + that show on hover): 3 s to 60 s across, 10 s to start. **Drag its top edge** to make it taller or lower
  (double-click the edge: back to normal). Both are remembered.
- **Which script plays:** the line above the video (*Watching …* in vibe, *Script for …* in gen) names it after the video's name, in its colour – *Funscript* (handmade), *steamybeatscript*
  (Beat, from the music), *steamyheroscript* (Hero, from a Cock Hero's beat bar, in red), a *steamyfixscript* (a funscript fitted by Fix, in mint) or an older
  *steamyproscript* (Pro, from the video) or *steamyjoiscript* (from the voice) – and
  whether it's for a vibrator or a stroker. The small square beside gen shows the same kind.
  The sidebar **folds** to a slim rail on the right (the button at the right end of the bar, or `S`).
- **Your toy · every script:** the settings with this line under their name change how your toy plays everything. **Every new video
  starts with the default feel** and a change is for that video. Switch *Every new video starts fresh* off
  in Settings → Scripts to keep your changes for the toy, for every video.
- **Deleting a script:** ⋯ in the top bar or beside it in the list under the script's name, or right-click
  the video in the library. With several videos picked: right-click → *Delete steamyscripts (8)…* takes all of theirs. A video with two has *Delete both…*. Your video always stays. It asks
  first, then it's **gone for good**. steamytoy looks
  again after every delete: if a file is still in use, it says so and removes it at the next start. It remembers what you
  deleted in `deleted.json` (fingerprints only, no names), so old AI notes or a late save can't bring a script back.
  A clip's **last** script also takes along how you set the player for that clip, its timing and the sound kept of it. The video and its real funscript are never touched.
- **Funscripts of every kind:** 1.0, and the newer 1.1 / 2.0 files with several axes – steamytoy plays their up-and-down
  stroke. A funscript's own **chapters** (OFS writes them) are its parts: in the script view, in steamyedit, and *Next
  drop* jumps from chapter to chapter. steamyscripts write their song's parts as chapters, so OFS shows them too.
  **Bookmarks** a scripter set show as amber ⚑ lines in the script view and in steamyedit.
- **A script made for vibrators** – `Clip.vib.funscript`, the name players use for it – plays on a vibrator instead of the
  up-and-down script turned into vibration (a stroker keeps the stroke script). A plain `Clip.funscript` counts as one too
  when its maker says so inside (for example "Made for Lovense Gush"), or when every hit goes up to at most half and back
  to 0: then the line is the strength.
- **Several handmade scripts for one video:** `Clip.funscript`, `Clip.vib.funscript`, `Clip.vib2.funscript` … each stand in the list under the script's name and
  say what they're made for (`.vib`, `.vib2` … are for vibrators). Click one to play it;
  steamytoy remembers your pick for that video. Fix starts from the one made for strokers.
- **What a funscript says about itself** – who made it, its title, tags and performers – is read too:
  steamylib's search finds it (type a creator's name or a tag like *pov*).
- **Making one again** (*＋ New script*) never replaces a script you have – both stay, and the player swaps between them.
- **Steamyscripts written by hand** (the file says so): changing a setting would rebuild one from the music, so steamytoy asks
  first (*Keep the hand-made one* / *Rebuild it from the music*). If you rebuild, a copy goes to steamytoy's folder
  (`hand-made-backups`) and **Undo** puts the hand-made moves back.
- **Timing:** the toy timing (per toy) plus a small correction per video (*Timing for this video*, starts at 0) – both in the group *On the beat*.
  For a funscript, **Check the timing with the music** finds the beat in the sound and the timing that puts most of the
  script's hits on it, and suggests it (*Use +120 ms* / *Keep*) – handy for a script made for a cut that starts a bit
  earlier or later. Nothing changes until you say so; scripts that follow the action rather than the music say so too.
- **Funscripts play exactly as they were made:** for a video's own funscript (made by a person) *Toy strength*, *Curve*,
  *Smoothing*, *Cut off* and *Stroke shape* stay off, and the sidebar says so. Your range, speed limit, invert and *Skip long holds* still apply. Change one of the feel
  settings and steamytoy asks first: make a script for this video, where your change applies, or change how the funscript plays (remembered per video).
  The file itself is never changed, and **Play it as made** brings the original back.
- **How your toy plays it, saved per toy:** lowest / highest point, speed limit, invert and **Stroke shape**
  (Handy – see below); for the Gush:
  vibration follows **the line** (strength = height of the script line, default; pink in the script view) or **the
  speed** (how fast the line moves; cyan in the script view – with **Fastest moves = full strength**, on by default,
  the script's fast moves vibrate at full strength, whatever the script; each move comes in at once and fades out
  with the smoothing), strength, curve, **Peaks** and **Lows** (Peaks pushes the strong parts up towards full, Lows the weak parts down towards off,
  each on its own – how strong only, the timing stays exactly the same; together they're the old Contrast. Both start in the middle: Peaks to the left makes the strong parts softer, Lows to the left lifts the weak ones), **Bump width** (a sideways contrast: each bump ends sooner – up to 70 % shorter – and drops
  straight down, so every bump feels like its own; its start stays on the beat and its top as strong), smoothing, invert, **Cut off** (to the right: parts of the line under 2–50 % turn the toy off instead of a low hum – low steps
  already feel strong, so dents only feel like pauses this way. To the left: the top is cut, down to 50 %, and everything below stays as it is) and **Skip long holds** (stays quiet when the line
  stays level longer than 1–15 s; a script made for vibrators, `Name.vib.funscript`, never gets quiet there). **Both** follows whichever is stronger – the height or the speed (violet in the
  script view). **Always a little** keeps a low hum (up to 30 %) while the script moves; **Pulse when strong** makes
  strong parts throb about 4 times a second instead of a steady buzz. **Quick hits reach full strength** (on by default): a vibrator
  needs a moment to spin up, so every quick hit stays up a little longer (0.15 s) – the strong parts really feel strong. **After a hit** says how it ends:
  **Punchy** (the default) drops fast, so the short pauses between hits stay; **Smooth** fades slowly and the hits melt into one
  strong stretch. Off plays exactly as fast as the line.
- **Use the full range** (Playback, vibrators and strokers): the script's own lowest and highest point become your
  whole range – for scripts that only use part of it. **Ignore small moves** (strokers): moves smaller than this
  (2–20 %, 6 by default) are left out, so busy scripts don't shake the toy.
- **Stroke shape** (strokers): **Straight** – every move exactly as the script has it; **Round** – soft at both ends,
  like a wave; **Peak** – builds up to a sharp top and eases out at the bottom. Only strokes of half a second or longer
  get a shape (the toy follows it in a few pieces); faster strokes stay straight – shorter pieces over Bluetooth would
  make them bumpy. With the script shown, the line above the timeline is drawn in the same shape.
- Keys: `Space` play · `←` `→` 5 s · `Home` back to the start (also the button next to Play) · `[` `]` speed ·
  `,` `.` offset ±10 ms · `H` script view · `F` fullscreen · `L` A–B loop (repeat one part) · `R` loop the whole video (seamless: an MP4 or MOV of up to a minute goes round without a stop in picture or sound, and the toy goes straight from the end into the start) ·
  `V` the clip's next script (`Shift+V` the one before) · `S` sidebar · `N` next drop (`Shift+N` the one before) · `Esc` leaves fullscreen.
- **Gamepad** (any controller Windows knows, e.g. Xbox): **A** play / pause · **X** next drop ·
  **Y** the drop before · **LB** / **RB** 5 s back / on · **LT** / **RT** slower / faster · D-pad **↑ ↓** timing ±10 ms,
  **← →** 1 s · **Back** steamyhelper on / off · **Start** stops everything (also from any other tab).



## 5 · steamyedit *(experimental)*

**Back up your funscripts and steamyscripts before you edit them.** steamyedit is new; the first time it opens it
says so and asks you to confirm. It also keeps a copy itself: before it saves over a funscript, the old one goes to
`%APPDATA%\steamytoy\edit-backups`. A small chip in the bar says *Not saved* while you edit and *Saved · edited copy* (or *funscript*) after Save; steamytoy's logo lights up once when it saves. A steamyscript is never saved over – an edited one is kept as a copy next to it ("… steamybeatscript vibe – edited"), which plays from then on; the one it came from stays as a small row under it in steamygen's script list. While the edited copy plays, steamygen shows *Edit it in steamyedit* where its sliders were (they would make it new from the music); *Use the sliders on the original* plays the one it came from.

**Two edits, one script.** *Old edit* in the bar switches to edit as it was, *New edit* switches back; your changes and the undo stay. The old edit's tools are in the new one too, folded in the sidebar. What's written further down about *Start from* and the selection bar belongs to the old edit.

**The new edit in short**

- **Which script?** A video with several scripts shows them as cards first. The name on top of the sidebar brings the cards back.
- **Grab** – click a hit or a stroke and drag it. The white handles pull its top, its end and (a stroke) its bottom. Drag a single dot to move only that one, `Shift` + click adds one. Drag a box to pick many, `Ctrl` + click adds one more, double-click on an empty spot makes a new one.
- **Paint** – pick a pattern and drag over the beats. A click on a song part on top fills that part. *Rest* wipes.
- **Tap** – press a pad, or `F` and `J`, while the video plays. Hold a pad and the toy stays there, let go and it rests (also with *Record* and a still mouse). `Space` ends the take, and so does leaving the window; then *Keep it* or tap again. *I tap late* moves your taps back a little.
- **More tools** – with something picked, the sidebar has Copy, Paste, Even out, Snap to beat, Smooth, Smooth curves, Simplify, From loudness, Half tempo, Double, *Clean this part*, *To home* and *Fill this part…*; Mirror for strokers.
- **Written from the music** (in Paint) – *This song part* or *What you see now*: pick a style, then *Make it for this part*.
- **Place points**, **Compare with** and **Speed and view** – click the name to open one. The number keys work too: `5` puts a dot at 50.
- **The whole script** is always at the bottom, the timeline's top edge makes it higher or lower.
- **Not saved yet?** gen, the library and vibe ask before they open.

- **The video that's open** is the one you edit (open one in steamylib or steamygen first). The video and the
  **steamyhelper** move into steamyedit while it's open (its button sits in the timeline bar) and back afterwards.
- **Start from** the video's **Funscript**, one of its scripts (a draft to fix by hand) or **Empty**. There's one button for each
  script the video has. No Beat yet? *Make a Beat* makes it in the queue and it opens here by itself.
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
- **Every key in one list:** the **?** at the right end of the timeline's bar, or the `?` key. The keys work while it's open.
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
- **To steamyhome** saves the picked part (up to 20 seconds) as a pattern for your kind of toy. It plays in a loop there,
  without a video, and its end meets its start.
- **Fill a part:** click a part of the song in the strip on top of the timeline (build-up, drop, break …) and pick a
  **pattern** – every beat, every other beat, double time, speeding up, waves, hold, tease – with its lowest and highest
  point; **Fill** writes it on that part's beats (a drop starts with *every beat*, a build-up with *speeding up*). For a
  picked range, **Fill…** in the selection bar does the same. Undo takes it back. For strokers the fastest patterns stay
  at half beats.
- **Auto-script a part:** pick a range (or click a part on top) and press **Auto-script…** in the selection bar – or
  switch the *Fill a part* card to its **steamybeatscript** tab. It starts **like this video's script**, with everything that has;
  click the name for a built-in style or one of yours. *Adjust* opens the sliders, they count for this part only: **how it moves** (On the beat · The sound · Per beat),
  **Detail**, **Dynamics**, **Quiet sounds** (not for *On the beat*) and **what it listens to** (Bass · Bass+kick ·
  Voice · All), with the lowest / highest point below. **Make it for this part** writes a steamyscript from the music
  into just that part (the sound is read once if it hasn't been yet); the rest of the script stays as it is. Undo
  takes it back.
- **Record live** (`Q` or the **Record** button): the video plays (at ¾ speed by default – ½×, ¾× or 1×) and you
  move the mouse up and down (or press 0–9) – the toy follows at once. Stop, and steamyedit cleans the take (wiggles
  out, turns close to a beat snap onto it) and puts it in place of what was there in that stretch. Undo takes it back.
- **Compare with** (the card under *Start from*): pick another script of the same video – its funscript or
  one of its steamyscripts. It lies over yours as a thin cyan line. A small table says how many strokes each has, their range, how far
  apart their timing is (*… ms earlier / later*) and how much is too fast for your toy. The strip at the bottom of the timeline
  marks where they differ most – click it to jump there. **×** ends it.
- **✦ Clean this part:** pick a part and press **✦ Clean this part** in the selection bar. Tiny wiggles go, and where the music
  has a steady beat, strokes far off the beat go too. It's a proposal first: what you'd get is a thin dashed line over
  the script and the bar above says what goes. **Keep it** (Enter) makes it so (Ctrl + Z takes it back), **Undo** (Esc) drops it.
  Hidden when the AI is hidden.
- **One picked point:** its time and height show in the selection bar with − and ＋: ＋ moves it a frame later or one higher
  (Shift: 10), or type the number.
- **Check:** with a stroker, parts that are too fast for your stroker (the stroker guard, your speed limit and range) are red on
  the timeline and listed – **Fit them to its top speed** cuts those strokes from the bottom, the tips stay; long stretches without a move are listed too.
  The list comes in groups with a count (*too fast*, *too close*, *after the end*, *long gap*): a click on a group steps
  through them, **Fix all** proposes the whole group as a dashed line (Keep it / Undo, as above).
- **The toy plays along:** while you edit, the toy plays the edited script (and steamygen shows it).
- **Saving:** **Save** saves over the video's own funscript (after the copy) – only when you started from it.
  **Save as…** saves a new funscript wherever you pick – it starts with the video's name (as steamylib shows it) in
  **your folder for new scripts**, or next to the video when you haven't set one (asked the first time steamyedit
  opens; change it in Settings → Scripts → *Save as… in edit starts*); after that
  **Save** / Ctrl+S save to that file again without asking. steamylib finds it after the next resync.
  Leaving the video with an unsaved edit asks first (Save / Don't keep / Cancel);
  a dot on the tab shows an unsaved edit.
- **Deleting a script you saved here:** right-click the video in steamylib → *Delete funscript…*. It asks first, then
  it's gone for good. If the video has a steamyscript, that one plays then.
- **Deleting a handmade funscript**: the same right-click, or ⋯ → *Delete…* in the list under the script's name. Nobody can make it again, so it goes to
  the recycle bin. A network drive or a stick has none: there steamytoy keeps the file in its own folder, see *Settings → Privacy & backup → Deleted funscripts*. Has the video several
  funscripts, it asks which one. The video and its other scripts stay.

## The two small AIs

Beat writes its hits without AI, from the song. Two small local AIs help it:

- **One hears the beat** (Beat This!): also soft beats, and songs that change their tempo.
- **One watches the video** (NudeNet, a quick one and a bigger one): what's shown, what bounces, how near the camera is. It makes Beat hit
  harder the more you see. The library's *What's shown*, the effect *Hearts*, *AI view* and the censored mode's *Body parts* use it as well.
- **On your PC only.** Nothing is uploaded, and it works offline.
- **The download** isn't part of steamytoy: the first start fetches them in one click (about 0.3 GB, plus FFmpeg, which reads the
  video), and steamytoy needs them once before you can go on. *Settings → Scripts → What they are* lists **every file with its maker, where it comes from and its license**. Every file is checked against its fingerprint.
- **Off:** *Settings → Scripts → Use AI*. Then there's no AI anywhere, and nothing is deleted. For one script: the two switches in the group *This clip*.
- **AI view** (under the player in gen, for a Beat the AI watched) draws boxes around what it saw. Its ▾ sets how strong they are, the labels and which body parts.

## Scripts from before

Version 1.17 had a big AI called **Pro** (*steamyproscripts*, in amber) and scripts that followed a spoken voice
(*steamyjoiscripts*, in red). steamytoy doesn't make either of them any more.

- **The ones you have still work.** They play on the toy they were made for, stand in the library under their names, and you can rename, edit, export and
  delete them.
- **In gen** such a script has one card, *Plays as it is*, with *Edit it in steamyedit*. Its sliders are gone; your toy's own settings count as always.
- **Strokers stay safe:** the gentle top speed, the soft pause and *Stop* work as before, with every script.
- **Pro's big AI files** aren't needed any more. *Settings → Privacy & backup* shows them as *Old AI models from Pro* and deletes them.

## Safety and stopping

- **Live controls in the player** (buttons in the player or the column beside it, times in Settings → Watching → Live controls):
  - **Rest** – hold **Z** or the button: the toy is quiet, the video goes on. Let go and it comes back in over half the
    *Coming back in* time. If steamytoy loses the keyboard while you hold it, it stays resting – press Z once to come back.
  - **I'm close** – **E**: the toy stops at once, rests (*Rest after "I'm close"*, a little shorter or longer each time), then
    comes back in. Again while it rests or comes back: it rests again from now.
  - **Finish** – hold **X** or the button: full, inside your toy's limits. Let go and the script comes back in softly. It ends
    by itself after 90 seconds and when steamytoy loses the keyboard.
  - **Intensity** – **−** / **=** in 10 % steps, 10 – 150 %. Vibrators are finer at the low end; a stroker's strokes get
    shorter or longer around their own middle, never outside its range. Shown next to the buttons when it isn't 100 %.
  - **Strokes** (strokers) – **↑** / **↓** longer or shorter, with Shift they move up or down, inside the range.
  - **Stop** clears all of them (a raised intensity goes back to 100 %). It goes out again three times in the first second;
    if the toy didn't confirm it, or didn't answer at all, a message says so – then switch the toy off on the toy itself.
- **Stop** (title bar, tray icon, or the global keys **Pause** / **Esc twice**) stops the toy at once – also while
  steamytoy is minimised. Many laptops have no Pause key: use **Esc twice** there. One single Esc only closes
  what's open or leaves fullscreen. The button turns red for a moment and a line on the video says *Stopped*; you stay in
  your clip, and Play goes on from there.
- Pausing a video always stops the toy. Closing steamytoy stops the toy.
- **A stroker pauses softly:** the stroke that's running slows down (about a second at most, never past where it was going anyway),
  glides to the middle of your stroke range and rests there. With Play it goes to the middle first, if it isn't there, and the strokes
  grow to their full length over about 3 seconds. The same at the end of a video and when you open another one. Jumps in a video that
  plays and repeating videos aren't pauses. **Stop** is different: it doesn't glide anywhere. The Handy (firmware 4 and newer) halts in
  the middle of its stroke; many other strokers have no command to halt, so the one stroke that's running ends where it was going and
  nothing comes after it. The first Play after
  Stop always starts gently, the strokes growing over at least 6 seconds.
- **Jumps come in softly**. When you jump in a playing video or swap its script, a vibrator climbs to the new
  strength over a moment and a stroker glides to the new spot at no more than half its top speed.
- **The toy stops by itself if steamytoy freezes**. steamytoy renews every vibration several times a second; if it
  stops renewing for 0.6 s, the toy goes quiet on its own.
- **A toy that connects while a video is playing waits.** It starts when you press Play (or *Start my toy* in the note on the video).
- **The battery** stands next to the toy's name, with a note at 50, 25, 10, 5 and 1 %. Grey = the toy didn't answer the last
  time it was asked, so the number is an old one (rest the mouse on it to see how old).
- **The off band** (steamygen's timeline, vibrators): a thin striped band at the bottom marks what really goes out as off – below 2.5 %,
  because vibrators get their strength in 5 % steps. Everything above it is sent to your toy.
- Set **safety caps** per toy (Settings → Toys): maximum vibration, stroke range, speed limit. They apply to
  everything – patterns, triggers, sound mode and scripts. The speed limit is checked once more right before every
  move goes out over Bluetooth, from where the stroker really is – so no move is ever faster, also when Bluetooth is
  slow. Busy lines (tiny wiggles, lines that follow a sound) are calmed for strokers: only real turns (at least 6 %)
  are played, so the toy doesn't shake back and forth. Strokes are also planned inside that top speed: the way down starts
  earlier, so a stroke goes all the way and still turns on the beat; with too little time it gets shorter from the bottom and keeps its tip. Every move ends exactly at its target – the stroker never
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
| **The part that talks to your toy crashes** | The toy is stopped directly, the video pauses, and the part starts again. After the fourth time in a minute it stays off and a message asks you to open steamytoy again. | Stopping a toy that isn't connected any more. |
| **steamytoy's engine crashes** | The toy is stopped, the video pauses, and a message asks you to open steamytoy again. | Anything that plays, until steamytoy starts again. |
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
- **Close steamytoy normally** (× and *Close steamytoy*, a right-click on the icon next to the clock → Quit, or shutting down Windows) so the scan ends cleanly. Please don't end
  it in Task Manager unless it's frozen.
- **The Handy leaves Bluetooth mode whenever a connection ends** – when you disconnect it, when steamytoy closes,
  or when the connection drops. To connect it again, **hold its Action button** (Bluetooth mode). steamytoy reminds
  you in the toy card while it searches, if you have a Handy among your toys.
- Only one steamytoy runs at a time; starting it again brings the open window to the front.
- If Bluetooth ever disappears from Windows: hold **Shift** while clicking **Shut down**, switch the PC's power off
  for 30 seconds, then start again.

## 6 · steamy4k

Videos bigger and sharper, made on your graphics card – **up to 4K** (above that it would take far too long and look
no better on a normal screen). The original always stays as it is.

- **Queue** (over the picture): right-click a video in the library → *Add to upscale*, or *+ The open video* – when you open
  steamy4k with a video open in steamygen or steamyedit, it asks if it should add it. *Start the queue*
  makes them one after another in the background – each row shows its size, its look and the time (the guesses learn
  your PC's speed after the first one). *Stop upscaling* ends the one that's running; it goes on from there the next time (with the same settings), and the queue says how far it got. *Shut down when
  done* switches the PC off 60 s after the last one (switch it off again to cancel).
- **The picture**: the picked video plays here with the controls, as in steamygen; its script line starts folded.
  **Before and after:** pause anywhere – one frame is upscaled in a second or two, then drag the line across the picture: left is how it is,
  right is how it gets. It goes away when the video plays again. A look that isn't on your PC yet has a button there and beside the look, like
  *Get Clean · 2 MB*: it's fetched once, then before and after comes by itself. A video that's done:
  pause its original and the right side of the line is your real copy at the same second.
  **Pick the look for me**: pause on a picture and press it. Every look you have tries the middle of that picture, one after
  the other, and each gets two bars: *sharper* (clearer edges than plain enlarging) and *true to the original* (made small again, it still
  looks like the original: no made-up detail, no smearing). The best one gets a ★ and is picked; a click on another takes that one.
  **Try 5 seconds**: put the time bar where you want to look and press it. Those five seconds are made with the settings as they
  are (near the end the last five), then they play in a loop with before and after on the picture. Drag the line while it moves; *Play* or `Space`
  holds it. There's no sound and your toy rests. A click on the time bar ends the loop and stands there for the next try; a changed setting,
  another video or another tab ends it too. The piece is kept in steamytoy's own folder only while it plays. Not while the queue runs or a
  script is made: the graphics card does one thing at a time.
- **The colours** stay the original's. The AI itself may make very bright white a
  touch brighter, most with *Natural* and *Clean*, hardly with *Sharp*.
- **Clean it first**: small, often shared clips are full of blocks and grain, and the AI makes those bigger too. *Auto*
  cleans only a clip that needs it (few bits for its size, or 400p and less), *On* always, *Off* never. The line under it says what it
  thinks of the picked video. Before and after shows it cleaned too.
- **Settings** (right, for the picked video): **Size** ×2 · 1080p · 1440p · 4K. **Look** – *Natural* (Real-ESRGAN
  x2plus: skin and texture stay real), *Sharp* (crisper edges, a bit painted), *Clean* (for blocky, compressed
  videos; both Real-ESRGAN general) or *Quick* (2xNomosUni SPAN: half as fast again, a touch softer). A
  video goes through the AI once, never twice. **Smoother**: twice the pictures a second, 24 or 30 become 48 or 60;
  a new picture is made between every two, never across a cut. It takes about twice as long and needs RIFE 4.25 (22 MB, fetched once). **Where it goes** – next to the original or a folder of your own. **File size** – smaller ↔ better. **The scripts come along** – the funscript
  and the steamyscripts are copied next to the copy with a name that pairs with it (the timing doesn't change).
  *Hide the original in the library* once the copy is there.
- **The copy and its original on one tile:** in steamylib, a copy named "Name (upscaled 1440p)" sits on its original's tile,
  with a small white *4k* mark in the top right corner (point at it for the real size). Opening the tile plays the sharper
  one. Point at the tile and the mark becomes the switch *original · 4k* for that clip. The switch in the bar under the
  video (*original · 4k upscaled*) changes between them at the same moment, and the toy goes on. Both play the original's scripts.
- **The models** (Real-ESRGAN by Xintao Wang, BSD-3-Clause – 34 MB for Natural, 2.4 MB each for Sharp and Clean)
  are downloaded once, with their button or when the queue first needs them (then also FFmpeg, if it isn't there), from steamytoy's GitHub and
  checked against their fingerprints. The copy is encoded on your graphics card (NVIDIA, AMD, Intel – else SVT-AV1),
  with the original's sound. It doesn't invent detail: a blurry shot stays blurry.
- **A video that is cut off or damaged:** if its picture ends before its sound, the copy ends there too, and the queue says where.

## 7 · steamyexport

**A funscript, a steamyscript or both.** New scripts are **.steamyscript** files: inside is a normal funscript, plus
what steamytoy knows – the toy it's for, how it was made (Beat, Hero, Fix, edited), every hit with its shape, the song's parts, the
version steamytoy made before you changed it, extra motors and the fastest move. The name says what it is: `Clip - Beat v41 - vibrator.steamyscript`,
a second one of the same kind ends with *take 2* or the name you gave it. An older version you exported stays in the folder. The popup asks what goes out:

- **Funscript** – for every player and for uploading (`Clip.vib.funscript` for a vibrator, `Clip.funscript` for a stroker). It is always
  plain: whole numbers from 0 to 100, times in order, never two points at once, no folder paths from your PC. Before it's written steamytoy
  checks that it feels the same as the steamyscript; extra motors go out as their own funscripts (`Clip.vib2.funscript` …).
- **steamyscript** – everything steamytoy knows, for steamytoy (yours or a friend's).
- **Both** – the two side by side. In the clip's list they count as one script.
- The small chip beside the script's name (vibe and gen) says what went out: *not exported yet*, *exported: funscript*, *exported: steamyscript* or
  both, and *changed since* when the script is newer than the exported file.

**A Beat steamyscript knows more:**

- **Why each hit is there** – the beat, a drop, what's shown in the video, or your own hand in steamyedit. While it plays, vibe's
  column has **The mix** under *Your toy*: *Music* makes the hits from the music stronger or softer, *Action* the ones from what's
  shown, from 0 (off) to 150 %. *as made* puts both back. Moving them never asks for a new export; a file you exported before keeps the mix it went out with. The mix is kept in the script, so it plays the same in gen, vibe and
  export, and an exported funscript is exactly the mix you hear. Only Beat scripts have it, and none from 1.17 or older.
- **The song's beat** – the tempo, every beat and the downbeats. steamyedit snaps its dots to it straight from the file and shows
  the downbeats. A funscript you export stays plain; the beat stays behind.
- **Its video's fingerprint** – the length, the size and the shape of the sound, no names. Rename a video or move it to another
  folder, and its scripts in steamytoy's own folder still find it (Resync the library if it doesn't show at once). Another cut of it
  is found by its sound (see [steamygen and Beat](#4--steamygen-and-beat)).

A steamyscript beside a clip plays like a funscript, also one somebody gave you. **In steamyedit** a steamyscript gets its own card:
*Every hit's shape* (As made, Spike, Block, Swell, Fade), a song part with *Stronger* / *Softer* (every drop at once), *Compare with the
made one* / *Back to it*, and *Smooth curves between the picked points*. steamyscripts keep half steps; the funscript gets whole numbers.

**Export is a button with a popup** (left of your toy, saying what it would export). It is grey on home, library and vibe, and in gen or edit while the open clip
has nothing new. As soon as you make or change a script it wakes up with a small jolt and says *new*. Click it: right under it a popup
has the **script** (when the clip has more than one new one), for **which toy** (when there's one for each), the **four ways** and the folder, then **Export** (or *Not now*). After the
export the button is grey again until you change something. The popup is the only place for it: *This clip* on its left side, *Drafts* on its right one, with every script that waits.

A video with a script for a **vibrator** and one for a **stroker** exports both in one go: *Both toys* is picked at first, *Only vibrator* and *Only stroker* send one, the other stays a draft.
As steamyscripts each says its toy in its name.

Every script steamytoy makes with Beat, Hero or Fix is a **draft** first.
It plays and you can shape it as always, but it waits in steamytoy's own folder: nothing lands in your video folders by
itself. The Export button says how many drafts wait. Closing steamytoy with a script that isn't exported yet asks first; the draft
stays either way, and the clip opens with it next time.

- **Drafts**: every script that waits, newest first, each with its clip, its toy and its version. Tick the ones
  to export (or *all*); *Export* sends them right after each other. **Delete** throws the ticked ones away, the **×** just that one; it asks first. *Look at it* opens
  the clip in gen with that draft.
- **How it goes out:** every choice says what it writes:
  - **Only the script, beside the video** – where steamytoy and other players find it.
  - **Only the script, into a folder** – into a folder you pick. No video is copied.
  - **Video + script, into a folder** – copies the video too, with its size shown before you click.
  - **Video + script, as one zip** – both in one file, to pass on.

  *It writes* lists every file: the script's name (`Clip.funscript` for strokers, `Clip.vib.funscript` for vibrators, the names every
  player finds) and the copy of the video with its size.
- **Change…** under *where* picks another folder, for all but the first one. steamytoy remembers the place
  and the way you picked, for the next draft and after a restart. If the folder isn't there, the row says so and Export asks for another one. The two folder ways ask for it the first time; if you close the question for *Only the script*, the way stays picked and Export asks again. With *Only the script, into a folder* the draft stays in the list, greyed, and the
  clip keeps playing it, because steamytoy finds a script only next to its clip.
- **A script is already there:** Export keeps both. You see the new file (it gets “ (2)”) and the one that stays as
  it is. **Replace the old one instead…** asks once more, then the old one goes to the Windows recycle bin; a handmade funscript
  is never offered for that. **Into a folder** a copy steamytoy made there before is simply replaced (*Export ·
  replaces it*, the old one into the recycle bin); a handmade one of that name still stays.
- **A video without a picture** says why. Three small squares: its picture is on its way. An orange edge: the file is packed wrong
  inside (it's only called .mp4), and **Repair it** packs the same picture into a real mp4. The result is checked, the old file goes to
  the recycle bin (on a drive without one it stays beside it, its name ends with *.old*), and *Undo* in the message brings it back. A dashed
  frame: the file is damaged, isn't there right now, or is a kind of video steamytoy can't show. The opened clip says the same.
- **Folders from a list file**: a library folder with a `.folders.json` file (format `folders`, version 1:
  `folders` with id, name, colour and parent; `clips` naming each video's folders) shows those folders in the folder list,
  coloured and nested. A video in two folders shows in both, the others under *In no folder*; real subfolders show beside them.
  steamytoy only reads the file, and reads it again when the library reloads or its window comes back to the front. Nothing can
  be dropped onto such a folder: it isn't on the disk.
- **Sound steamytoy can't play**: a video whose sound is AC-3, E-AC-3, DTS or TrueHD plays silent in the player
  (its window is built on Chromium, which has no decoder for them). A note on the video says so; Beat still hears the sound and
  makes its script. To hear it, convert the sound to AAC with another program.
- **A deleted script leaves nothing behind**: the last Hero script of a clip takes its places and Hero's readings
  of the bar along, the last script of a clip what Beat's eyes and ears noted about it. At every start steamytoy also cleans up
  what older deleted scripts left behind, and what a clip remembered once it has left your library.
- **Deleting a script takes its exported copies along**: what *Only the script, into a folder* wrote goes into
  the recycle bin with it, unless you changed that file since.
- **Odd characters** in a clip's name (é, #, …) get a note, because some players and the Handy can't read them. Nothing is
  renamed by itself: **Keep the name** closes the note, **Rename clip + script…** shows a plain name you can
  change, and only *Rename* does it. The clip, its funscripts, subtitles and drafts take the new name, favourites, tags and
  play counts stay, and *Undo* (or Ctrl + Z in steamylib) takes it back. It's for clips in your own folders.
- **steamytoy's mark stays inside every exported script**, always. If you share one: EroScripts doesn't allow unedited AI
  scripts – edit and check it first, and say how you made it.
- **Cancel the draft** deletes it for good, together with what the AI saw in the video.

After exporting beside the video, the clip plays the exported file. Change it again in steamygen and the change is a new
draft – the file in your folder stays as it is until you export again. Its row stays in the list until you close
steamytoy, greyed, with *exported just now*; a click shows where it went. A draft exported as a folder, a zip or a copy
stays in the list, greyed, and can go out again. Scripts that were beside your videos before this version stay there and keep playing.

## Censored mode (SFW screenshots)

The eye button in the title bar switches it on and off. The small arrow next to it (or a right-click on the eye, or
Settings → Privacy & backup) opens the options:

- **Look** – *Blur*, *Pixels* (a mosaic), *Cover* (one flat colour, nothing shines through) or *Silk*: two bands of light
  drift through a field of dots, as tight as *Cover*. On the video it has the colour of the kind of script you're on, on a tile the colour of that clip's script.
- **Strength** – 30 to 250 %. The bigger something is on screen, the stronger it's covered: a full-screen video far more
  than a small tile. Very low strengths can leave shapes readable.
- **Colours** – *Real*, *Grey* or *steamy* (violet, magenta and amber).
- **What it covers** – one switch each: the video (steamygen, steamyedit, steamy4k) · the pictures in steamylib · video
  names · folders, tags and file paths · what the AI saw. Everything is on to begin with.
- **On the video: the whole picture, only boxes, body parts or a window.** For *Only boxes*, pause the video and press **Draw boxes**: drag over
  each spot, drag a box to move it, its corner to resize it, the × removes it, **Done** or `Esc` finishes. With [the small AIs](#the-two-small-ais)
  on your PC, **Find them** lets the AI put the boxes there. The boxes belong to that one picture: when the video
  plays, you jump, or another video opens, the whole picture is covered again. Without a box the whole picture stays
  covered. A click outside the menu only closes it, the next one plays.
- **A window**: the whole picture is covered with your look (blur, pixels or cover) except one rectangle you draw, for example over a Cock Hero's beat bar, so a
  screen recording shows how it plays and nothing else. Press **Draw the window**, drag over the part that may show (drag inside it to move it,
  its corner to resize it), **Done** or `Esc`. It's kept for that video, also while it plays, after a jump and in fullscreen; another video
  without a window stays fully covered. **Darken** makes what's behind a see-through bar darker. **Remove it** covers everything again.
  While you draw, the video shows dimmed.
- **Body parts** also works while the video plays: the covers move with the body parts on every frame, so you can record the screen. *Faces too* covers the
  faces. It needs the small AIs, and the AI has to look at the video once. Until then the whole picture stays covered. The covers are bigger than what
  the AI found and stay a moment longer.

**Ctrl + D** switches censored mode on and off, and it stays that way. **Ctrl + Shift + D** copies a censored picture of the whole window, ready to paste, also while censored mode is off: everything is covered just for the picture. Both keys can be changed in *Settings* and in the eye's ▾ menu (any key with Ctrl or Alt, or an F key, F19 too).
It works while steamytoy is in front. The key is in censored mode's menu and in Settings → Keys, click it to pick another one.

Look at every screenshot, and through every recording, before you share it – the AI can miss something, and so can a box.

## Settings, backup and your data

- Everything is saved the moment you change it, in `%APPDATA%\steamytoy\` (`settings.json`, `library.db`,
  `thumbs\`), so it's still there after a restart.
- **Settings** (the gear at the top) has eight short pages. Type into *Find a setting* and every row that fits is there, from all pages; older names work too. Rest the mouse on a row
  and the right side shows what it does, with the value you picked. In a small window the right side goes away.
- **Size of everything** (Settings → Look): 100 – 200 %. The whole window gets bigger and the layout stays
  the same – handy on a big or 4K screen. It's 100 % (the normal size) unless you pick more, here or on the first-start screen. *Stop* always stays in view; when the tabs at the top don't all fit, slide them with the mouse wheel.
- **Installer or portable – same app:** the installer (`…-setup.exe`) adds shortcuts and an uninstaller and sets up
  WebView2 if it's missing; the portable one (`…-portable.exe`) just runs, no installation. Both use the same data
  folder above, so you can switch between them and updating never loses anything. The portable one says
  *Portable* next to the version, top left (and in Settings → About).
- **What's new:** after a big update, a window shows what changed (once): the big news on the left, each with a moving picture on the right and a button that
  takes you there, the small things under them. *Every version* is a page with a search. After a small update, a short note says steamytoy was updated. *Settings → About → What's new* shows it any time.
- **Updates (optional, off by default):** *Settings → About → Look for new versions* – or the switch on the
  first-start screen. When on, steamytoy asks GitHub when it starts and once a day which version is the newest; nothing
  about you, your toys or videos is sent. A newer one shows an **Update x.y.z** button at the top and a notice at each
  start – tick *Don't show again* and it's quiet until the next version. Both open the download page – installing the new setup over the old one keeps all your settings and your library.
  *Check now* asks right away.
- **The first-start screen** (a tour in eleven steps): how to stop, your toy with its limits and timing, a first try, your videos, the files Beat needs, the look, and what you can do with steamytoy. Its *Stop* is a real one.
- **Support:** steamytoy stays free and without ads. *Settings → About* has a link to steamycorner on Fansly, for anyone who wants
  to help .
- **The guides again:** *Settings → About → The first-start screen*, and *Settings → Toys → Set up again* (the limits and
  timing, step by step).
- **The app lock** (Settings → Privacy & backup → *App lock*, also on the first start): a password keeps steamytoy closed. The lock
  screen is plain grey with one field, no name and no logo, and the task bar says *Locked*; locking stops the toy and pauses the video. *It locks by
  itself* at every start, only after Windows restarts, or only when you press the lock button beside the gear (or Ctrl + L). Locked by hand, it stays locked when somebody closes steamytoy and starts it again; a normal shutdown and signing out count as a Windows restart. Three wrong tries and it waits 30 seconds,
  then 1, 5 and 15 minutes. At the setup you get a recovery code, shown once: write it down. *Forgot it?* on the lock screen takes the code and a new
  password, without internet, and gives you a new code. steamytoy keeps only a salted fingerprint of the password, never the password itself.
- **A backup** (Settings → Privacy & backup): *Save my settings as a file* keeps toys, limits, patterns, keys, folders and every switch, also pinned sliders and
  saved searches. With *With what belongs to each video* also each video's settings, stars, favourites, tags and marks. *Load a file* brings it back, also on another PC; steamytoy's window opens again with it.
- **Settings → Privacy & backup** lists everything steamytoy keeps, with size and folder – also drafts that wait in export, what the
  AI saw, the AI models, deleted scripts and funscripts, and edit's backups – and deletes each item or
  all of it. Nothing is ever uploaded.
- **Online only when you ask:** the update check (if on), the small AIs' download (when you start it),
  steamy4k's models (once each, when you first use them) and links you click. Everything else stays on
  your PC.
- steamytoy starts at 1600 × 960, or smaller when your screen is. Window size, position and "maximised" are remembered.
  Minimum size 1024 × 680. The `–` button minimises to the taskbar.
- **The × asks what you want:** *Keep it running* (only the icon next to the clock is left, your keys and patterns go on, a video pauses; a click on the icon
  brings it back) or *Close steamytoy* (your toy is turned off first). *Don't ask again* remembers it, Settings → Look → *The × button* changes it.
  The window's buttons (×, minimise, maximise) always work, also while What's new or another popup is open.
  While the queue or steamy4k works, it asks if you really want to stop that.
- While a script or a bigger video is being made, steamytoy's icon in the taskbar and next to the clock shows how far it is.
- *Settings → About → A made-up toy* adds a fake vibrator or stroker, for trying steamytoy without a toy.
