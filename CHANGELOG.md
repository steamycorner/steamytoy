# steamytoy – version history

Newest first.

## 1.17.0 — 2026-12-03

- **Classic or Pro?** *Make steamyscripts* in steamylib asks the first time. Classic starts right away. Pro asks who turns you on, shows its window with
  the download, tests your PC, and then the videos you picked start by themselves.
- **Pro can be switched on in the queue** before it's set up. The button there then sets it up first.
- **steamygen shows it too:** Pro's download and the queue, with a bar above the settings and the download on its tab. If the open video is being made,
  its script appears as soon as it's done.
- **A warning when the first Pro script is for 15 minutes of video or more:** how long that takes, and to start with a video of 1 to 3 minutes, best a PMV.
- **Fixed:** a video in the queue could fail with "need-audio" when another one was opened in steamygen meanwhile.
- **Fixed:** the queue's button counted videos that had a script already.
- **Fixed:** a download that was only half unpacked (disk full, steamytoy closed) counted as complete.

## 1.16.1 — 2026-12-03

- **Connect my toy** can't be missed any more: without a toy, the bar on top of steamyvibe is lit up and has a big pink button. It's also in the
  title bar from every tab, and under *Preview*. While it searches, the button counts down.
- **Fixed: a video could start by itself when the AI view was finished.** If it takes longer than 8 seconds it now only says it's ready, and you
  press Play. Play or Space while it waits stops the waiting. A video that was already playing, or comes from the queue, goes on as before.
- **Fixed: the time while Pro makes a script** was far too short. It now uses your PC's speed test.
- **Fixed: Undo of a hand-made steamyscript** could write the funscript's points into it when the funscript was playing.
- **Easier on Bluetooth:** nothing is asked while the search is still ending. If a toy connects, doesn't answer and drops again, steamytoy doesn't
  search by itself any more, and says what to do. It also says so when Windows reports that the adapter has failed.

## 1.16.0 — 2026-12-03

- **Who turns you on? Women, men or everyone.** steamygen Pro asks once, on the first click on *Pro*. Only a body you picked makes your toy
  stronger, and only its reveals get the pause and the full hit. *Everyone* is how it was before, and those scripts stay exactly the same.
- **The movement always counts.** Blowjobs, handjobs and sex are followed as before and stay strong. Where only someone you didn't pick is in
  the picture, it plays on calmly. It never goes silent.
- **Choose each part yourself** if the three don't fit: vagina, breasts, penis, male chest, ass and anus.
- **Change it any time** in Settings → Playback, or behind the ⓘ next to *Pro*. It's used for new scripts. Make an older one again to change it,
  that takes seconds.
- **It's private:** it stays in steamytoy's settings on your PC and is never written into a script or the problem report.
- **AI view** shows the boxes of what you picked. Its menu still has them all, and *Male chest* is new there. Videos Pro has already looked at don't
  have the male chest yet.

## 1.15.1 — 2026-12-03

- **Far fewer hands where there are none.** steamygen Pro checks each hand against the whole body now: a wrist there says hand, an ankle says
  foot. It also has to be surer, above all when a hand is only there for a moment. Videos you already looked at are checked again.
- **Stronger bass hits for vibrators** (Classic and Pro). A hit lasts long enough for the motor to get going. Before, the hardest beats were
  only short taps. The pause between two hits stays.
- **No more weak beat in the middle of a drop** when the AI can't tell what a very short clip shows.
- Scripts you already have stay as they are. Make them again, or change anything in steamygen, to get this.
- **Deleting a steamyproscript starts you from zero.** What the AI saw in the video goes too, so *Make* watches it again. Before, the new
  script was there in seconds, and it looked like nothing had been deleted. Take away the tick in the question to keep it.
- **Fixed:** after *Start over*, an old script with the same name could be taken for the new one, and the old one stayed.

## 1.15.0 — 2026-12-03

- **steamygen Pro follows hands.** A new local AI finds every hand and follows 21 points on it, frame by frame. Where a hand does the work,
  the script follows the palm or the fingertips, whichever moves more clearly. Where the bodies lead, or the fingers are too fast to see,
  everything stays as it was.
- **Hands in AI view:** a blue box with fine lines on the fingers, and a dot in the line above the script. *Hand* and *Fingers on the hands*
  are in its menu. A video you already looked at gets its hands the next time you open it with AI view on.
- **Two more files for Pro** (8 MB, Google's MediaPipe hand models, Apache 2.0). Open the ⓘ next to *Pro* and press *Download*. Without them
  Pro works as before.
- Scripts you already have stay as they are. Make them again to get this.

## 1.14.2 — 2026-12-03

- **Fixed: flat blocks in steamygen Pro's vibrator scripts.** Where the movement was a little uneven, the script jumped between full and off
  and stayed there. Now it follows the movement, and it never pushes where the bodies clearly pull out.
- Scripts you already have stay as they are. Make them again, or change anything in steamygen, to get this.

## 1.14.1 — 2026-12-03

- **Fixed: the sound was gone after a loop.** With *Loop* on, a short clip only had sound in its first round (since 1.14.0).
- **Fixed:** a few clips started over after a second or two with *Loop* on.

## 1.14.0 — 2026-12-03

- **Loops without a gap.** With *Loop* on, a clip of up to a minute now plays as one long video that repeats itself. Before, the picture and
  the sound stalled for a moment at the start of every round. For MP4 and MOV. A few files with unusual sound, and WebM, repeat as before.
- **Scripts for loops go round.** The bodies' part of a Pro script stopped at the end of a clip and jumped into the start. Now the last move
  runs into the first. Clips up to 20 seconds always count as loops, longer ones up to a minute when their last picture runs into the first.
- Scripts you already have stay as they are. Make them again, or change anything in steamygen, to get this.
- A script that's a little longer than its clip repeats cleanly too.
- **A–B loops** jump back on the exact frame, not up to a quarter of a second late.

## 1.13.0 — 2026-12-03

- **steamygen Pro follows a tempo change.** Where a scene suddenly got faster, the script could keep the slow rhythm from before it, although
  the AI saw the faster one. Now a new tempo starts its own rhythm.
- **Vibrators: fast parts are stronger,** and a reveal no longer covers a clear rhythm for 2 seconds. The rhythm goes on at full strength.
- Scripts you already have stay as they are. Make them again, or change anything in steamygen, to get this.
- **The AI's line above the script belongs to AI view now:** it's there when AI view is on, else the script has the space. Below the scenes are
  dots in the colours of AI view's boxes, for the parts you switched on there. A ring marks a reveal. Without room for the name, point at the dot.

## 1.12.0 — 2026-12-03

- **See which steamytoy version made a steamyscript.** steamygen says it under the script's name, with the date, and steamylib says it when you
  point at the script mark. A script you changed later also keeps the version it was first made with.
- **New filter in steamylib: *steamyscript made with*.** Pick a version, or *Older than …* for all that weren't made with the one you have
  now. Works for the scripts you already have. Ones from before 1.3.26 don't say their version and are grouped as *before 1.3.26*.

## 1.11.0 — 2026-12-03

- **The soft start takes 1 second now, not 3,** so a video's first beats come through. Who had 3 gets 1, once. Change it or switch it off
  (0 = off) with the clock in the player bar or in Settings → Playback.
- **steamyhelper has a new place and a new popup:** *Helper* on the right of the player bar, next to *Script* and *Sound*. A click (or `M`) switches it on and off, the ▾ opens the popup: one line per helper, its settings only when you open them.
- **Circle, Glow, Dot and the beat bar each have their own size and strength**, and Circle, Glow and Dot their own colours. Your look stays as it was until you change it.
- **The soft start comes when a video starts, not after every pause** any more (only after a break of 10 minutes). When you change its length, the next Play uses it, so you can try it.

## 1.10.1 — 2026-12-03

- **Fixed: the beginning of PMVs.** Pro could take one of a PMV's cuts for a reveal and put a build-up over the first seconds, so the
  beat got lost there. A cut with other cuts close by isn't a reveal any more.
- **Where the music leads, a reveal keeps the beat:** every hit stays where it is, smaller while it's covered and growing, full from the
  frame it shows on. Where the bodies lead it's as in 1.10.0.
- Make PMV scripts from 1.10.0 again to get this.

## 1.10.0 — 2026-12-03

- **steamygen Pro: reveals with a build-up.** When something gets uncovered (a top comes up, the trousers go down), the script now
  teases first: a vibrator starts low and rises, a stroker makes short strokes at the top that get deeper. Then a short pause, and the
  full hit on the exact frame. The tease is as long as the covered part was shown before, 4 seconds at most.
- **Dressed – cut – undressed** counts as a reveal too, when the same person is at the same place on both sides of the cut. A cut to
  something else still isn't one.
- **Turning around** when everything is off already plays softer than a real reveal.
- For videos up to 10 minutes. Longer ones get the pause and the hit, without the build-up.
- Scripts you already have stay as they are: make them again to get this.

## 1.9.0 — 2026-12-03

- **The toy and steamyvibe in one tab.** *Connect your Toy* is no tab of its own any more. The toy sits on top of steamyvibe, with the
  battery, *Test*, *Sync & speed test* and *Disconnect*. Your toys, the settings for the connection, the help when nothing was found
  and the log are behind *Toys & connection*.
- **steamyvibe works without a toy.** Pick *Vibrator* or *Stroker*, build your patterns and press *Preview*: it moves on the screen.
- **Safer: a toy that connects never starts by itself.** Whatever runs without a toy (a pattern, a trigger, sound mode) stops when one
  connects. Press Start when you're ready.
- **steamygen Pro: the video waits until the AI view is done** and then starts by itself, also when you switch the AI view on while it
  plays. The ring shows how far it is and how long it still takes. A click, or Play, starts the video at once.
- **The AI view can show more:** faces, feet, bellies and covered breasts, asses and crotches, each on its own in the menu next to
  *🧠 AI view*. They're off until you switch them on, and Pro's scripts don't use them yet.
- **Better Pro scripts from the steamyscript queue.** The queue skipped the sound check, so the strokes often followed the music instead
  of the movement. Now the bodies lead in videos with little steady music, as when you make the script in steamygen. Scripts you
  already have stay as they are: make them again to get the better one.
- **Fixed: Stop** also ends that waiting, so the video can't start by itself afterwards.

## 1.8.0 — 2026-12-03

- **A version for vibrators from any funscript.** Most funscripts are made for strokers. *Save a version for vibrators…* turns the
  strokes into vibration and saves them next to the video as `Name.vib.funscript`. Other players load that one for vibrators too.
- **Fixed: scripts made for vibrators** (`Name.vib.funscript`) went quiet when the strength stayed the same for more than 3 seconds.
- **steamyedit: Half tempo, Double and Even out** for the part you picked. The hits stay on the beat.
- **A part of a script as a steamyvibe pattern:** pick it in steamyedit, press *To steamyvibe*, and it plays in a loop without a video.
- **Problem report:** *Settings → About → Problem report…* writes down your version, PC, toy and the last log lines, to show someone
  who helps you. You read it first and take out what you like. Nothing is sent. Video names and folders aren't in it.
- **steamygen Pro: the AI view is ready as soon as the script is made.** It doesn't look at the video a second time any more.
- **Pro is faster than we said:** about 2 to 3 minutes for a minute of video on a strong graphics card, not 10.
- **Fixed: in censored mode, *Only boxes* lost its boxes** when you left its menu with a click on the video or the black beside it.
- **New in the guide:** [what happens when something fails](docs/GUIDE.md#what-happens-when-something-fails), and a
  [list of toys](docs/TOYS.md) that work.

## 1.7.0 — 2026-12-03

- **Vibrator or stroker: you pick.** Under *Classic* and *Pro* steamygen has a switch now: *Script for Vibrator | Stroker*. Make,
  look at and change both versions, also without a toy. It starts with your toy's kind.
- **Safer: a stroker doesn't move with a script made for vibrators.** It can be far too fast. Before, there was only a warning.
  steamytoy says why the toy stands still and offers to make a version for strokers.
- *Classic* says **from the music** and *Pro* **from the video**. The extra PRO mark on the tab is gone.

## 1.6.0 — 2026-12-03

- **Soft start:** after Play the toy fades in over 3 seconds, so a script you don't know can't start at full strength. The clock
  in the player bar sets how long (up to 10 seconds) or switches it off.
- **A timer for videos:** set how long a script may play, 5 minutes to 2 hours, also over several videos. The time left shows in the
  player bar. In the last 30 seconds you can add 5 minutes, then the toy fades out and the video pauses. Off until you set it.
- **See where the video is:** the bar under the video has a clear pink line now. You can drag it, and it shows the time at the mouse.
- **Going back to steamylib pauses the video and the toy.** In steamygen it waits at the same spot.
- **A copy button** next to the name of the video that's playing.
- **The steamyscript queue opens by itself** when you drag a video onto *Make steamyscripts* and wait a moment.
- **steamygen Pro's AI view looks first:** a video it doesn't know yet waits a moment (4 seconds at most) until the boxes are there.
  A click starts it at once.
- **Delete both:** a video with a steamyscript for vibrators and one for strokers can lose both in one click.
- **Fixed:** a steamyproscript made on another PC didn't show where the bodies lead.
- **Fixed:** steamygen Pro described the same picture in different words each time, so the same video could get a different script.
- In a small window the player's buttons take a second row instead of being cut off.

## 1.5.10 — 2026-12-02

- **The AI view's boxes follow every frame.** Before, steamygen Pro looked about 4 times a second and the boxes jumped after the
  bodies. Now it looks at the whole video once, and the boxes stay on the body parts, also at other speeds and when you jump.
  The switch shows how far it is; until then the boxes are the old ones. It remembers the result for the next time.

## 1.5.9 — 2026-12-02

- **Fixed: steamygen Pro looks at every frame now.** On a slower screen or a busy PC it missed frames, so it overlooked cuts, read
  the movement as too strong, and the same video could get a different script each time. Scripts you already have stay as they are;
  make a steamyproscript again to get the better one.
- **Fixed:** a steamyproscript could end before its video did.

## 1.5.8 — 2026-12-02

- **Scripts stay in their own library:** new scripts, saved scripts and bigger copies only go into the library their video is
  in, never into another one that happens to be open.

**New since 1.4.11, the last version on GitHub:**

- **Please update:** closing steamytoy or pressing *Disconnect* always turns the toy off first. In older versions it could keep running.
- **steamylib works like the Windows Explorer:** pick many videos, drag them into folders, undo with Ctrl + Z.
- **No play while a script is being made**, and one number shows how far it is.
- The toy stops when steamytoy hangs, and stays off after the PC slept.
- **Censored mode** with options, tooltips only where you need them, a bigger first window.

## 1.5.7 — 2026-12-02

- **No more EDITED mark:** a script you saved from steamyedit simply says **FUNSCRIPT** again, in steamylib and in steamygen.
  The mark was confusing. Deleting such a script still works: right-click the video → *Delete funscript…*.

## 1.5.6 — 2026-12-02

- **Closing steamytoy always turns the toy off first.** If you closed steamytoy or pressed *Disconnect* while the toy was
  running, the last "off" could get lost and the toy kept going. Now steamytoy lets go of the toy only after the "off" has
  been sent. Older versions have this problem too, so please update.

## 1.5.5 — 2026-12-02

- **No play while a script is being made:** the video already had to wait until its script was ready, but the play button
  and the mark on the picture still looked as if you could press them. Now the mark is gone, the play buttons in steamygen
  and steamyedit are grey, and a press tells you why. Once the script is ready or you cancel, everything is back.
- **One number:** the box, the note on the video and the tab all show how far the whole script is. Before, the box and the
  note counted only the step it was on.
- While a script is being made, its card says "being made…" instead of "saving…", and a steamyscript's card no longer
  says steamyproscript.

## 1.5.4 — 2026-12-02

- **The play button in steamylib** is small now and sits in the picture's bottom left corner. It no longer covers the
  middle of the picture. With *Open a video with one click* on, it's gone, because you don't need it.

## 1.5.3 — 2026-12-02

- **Delete an edited script:** right-click a video marked EDITED in steamylib → *Delete edited script…*. It asks first and
  never deletes for good: the script moves to steamytoy's **deleted steamyscripts** folder. The video stays, and if it has
  a steamyscript, that one plays from then on. Scripts that weren't saved from steamyedit are never touched.

## 1.5.2 — 2026-12-02

- **EDITED:** a script saved from steamyedit has its own mark in steamylib now, dark with a white outline. Before, it
  looked like a normal FUNSCRIPT, even when it started as a steamyscript. Scripts you saved earlier get it too.
- The script filter can show only those (*Edited in steamyedit*), and steamygen says where the script comes from.
- After saving in steamyedit, steamylib shows the change right away.

## 1.5.1 — 2026-12-02

- **Tooltips only where you need them.** Most of them are gone, because they only repeated what you can read anyway. Left are:
  - buttons that are just an icon: their name and their key,
  - buttons with a key: just the key,
  - a few buttons that do more than their word says,
  - names that don't fit: the whole name.
- **Help on settings:** a name with a **dotted line** under it explains itself when you rest the mouse on it, with every option in one list. It opens beside the column, so it's not in the way of the sliders.
- They only show when the mouse **rests**, and stay away after a click. Nothing pops up over videos, pictures or the script view any more.
- You don't want any? Settings → Playback → **Tooltips**.
- steamygen's column no longer gets a sideways scrollbar.

## 1.5.0 — 2026-12-02

**steamylib works like the Windows Explorer.**

- **The folder list:** it shows all your folders now, also empty ones. **+ Add a folder…** at the bottom adds one, or drag a folder in from Explorer. Ctrl + click shows several folders at once. Right-click a folder for *New folder*, *Rename* (`F2`), *Show in Explorer*, and to take it out of steamylib. The arrow keys work, and you can drag the list wider.
- **Selecting:** **one click selects a video, a double click opens it.** The play button on the picture opens it with one click. Ctrl + click, Shift + click, Ctrl + A, the arrow keys, or draw a frame with the mouse. A bar at the bottom says how many you picked and what you can do with them: play them one after another, move them, make steamyscripts, tags, favorites, hide, steamy4k.
- **Dragging:** drag one or many videos onto a folder, and **the real files move there**. Their scripts, subtitles, stars, tags and where you stopped come along. Whole folders can be dragged too. A closed folder opens when you wait over it.
- **Files from Explorer** can be dropped onto a folder: from the same drive they're moved, from another drive they're copied. Videos dragged out of steamytoy are always copied, with their scripts.
- **Ctrl + Z** (or *Undo* in the message) takes a move or a new name back. Nothing is ever written over: if a name is taken, the file stays where it is and steamytoy says so.
- You want one click to open a video, as before? Settings → Library → **Open a video with one click**.
- In a small window, the menus at the top of steamylib no longer get squashed.

## 1.4.16 — 2026-12-02

- **A bigger window to begin with:** 1600 × 960 instead of 1280 × 800, and smaller on a small screen. If you resized steamytoy before, your size stays.
- **Popups wait for their answer:** the tabs behind an open popup could still be clicked, so you got past the 18+ question or a new toy's limits without answering. Now the popup lights up instead, and the space bar no longer plays the video behind it. **Stop** works at any time. With Settings open, a click on a tab closes Settings and goes there.
- *Your steamyscripts* is wider, so it fits without scrolling. The setup for a new toy says that toy's name (it always said *Gush*).

## 1.4.15 — 2026-12-02

- **Censored mode, your way:** the small arrow next to the eye (or a right-click on the eye) opens its options.
  - **Look:** *Blur*, *Pixels* (a mosaic) or *Cover* (one flat colour). **Strength** from 30 to 250 %. **Colours:** *Real*, *Grey* or *steamy*.
  - **What it covers**, each with its own switch: the video · the pictures in steamylib · video names · folders, tags and file paths · what the AI saw (Pro).
  - **Only boxes:** pause the video, draw a box over each spot, and the rest of the picture stays clear. With Pro's files, **Find them** lets the AI put the boxes there – look yourself too, it can miss something. The boxes are only for that one picture: when the video plays or you jump, the whole picture is covered again.
- **Censored mode missed some things:** names in the script check, in steamy4k's queue and in short messages stayed readable, and so did steamy4k's before / after picture, folders, tags and file paths (in Settings with your Windows user name). All of it is covered now.
- The guide calls the tab *steamygen* everywhere, says what to do without a Pause key (**Esc twice**), and the README says which toys steamytoy is tested with.

## 1.4.14 — 2026-12-02

- **The toy stops when steamytoy hangs:** while a script plays, the window tells the toy's part of steamytoy every second where the video is. When the window hung or crashed, the script went on by itself until its end – with a repeating video without an end. Now steamytoy asks the window after 2 seconds of silence, and after 5 it **stops the toy and pauses the video**. The same goes for the sync & speed test. It starts again only when you press play.
- **Also when the PC slept** or steamytoy stood still for 2 seconds or more: whatever was running (script, pattern, sound mode) stays off when it's back.
- If steamytoy's process doesn't end by itself within 4 seconds after closing, it's ended – it could stay behind invisibly and keep steamytoy from starting again.

## 1.4.13 — 2026-12-01

- **steamyedit: back from *Empty*, the script comes back** – *Start from → Empty* emptied the script in memory, and switching back to *steamyscript* (or *Funscript*) took that empty copy. Both now read their file again.

## 1.4.12 — 2026-12-01

- **New versions show up right away:** with the update check on, steamytoy now also asks when it starts (it asked only once a day, so a version released today showed up tomorrow). A new version opens a small **notice** at the bottom right – *Get it*, *Later*, and **Don't show again** for that version; the **Update** button at the top stays either way. Before, it was one short note, once – easy to miss.

## 1.4.11 — 2026-12-01

- **Pro's window no longer asks again when Pro is already set up** – steamytoy only remembered that you said yes to Pro; when that memory was emptied (a fresh start, *Settings → Privacy*), it showed the window again although every file was there. Now Pro counts as set up as soon as its files are on the PC. The sound check's *Switch to Pro* button also decides on the click.

## 1.4.10 — 2026-12-01

- **A steamyproscript made after a Classic steamyscript plays** – steamytoy remembered the script from before as the one to play, so the Classic one came back. The script you just made is now the one that plays, also after a restart.
- **Each tab shows its own script:** a video with only a Classic steamyscript showed that script's settings in the **Pro** tab – as if it were Pro's – and moving Pro's balance changed the Classic file. Pro now says *This video has a Classic steamyscript – it plays now* and offers **Make a steamyproscript** (and the other way round in Classic). When the video has both, switching the tab plays that tab's script.
- **The quick swap shows as soon as there's a steamyscript** – the kind that isn't made yet appears as *steamyproscript · make* (or *steamyscript · make*) and opens its tab.
- **After Pro's download, Make in Pro works right away** – it kept opening the download window until steamytoy was restarted, because FFmpeg and the models were only looked for at the start.
- Stopping (or a failed) steamyproscript keeps the script that played before.

## 1.4.9 — 2026-12-01

- **steamygen listens first:** a video without a script gets a quick sound check above *Make* – how much of it has a steady beat. In **Classic** it says whether Classic fits (*steady music in 82 % – Classic fits*) or whether **Pro** fits this one better (little music – Pro follows the picture). In **Pro** it says where the **balance** should sit – towards the music (left) for a PMV, towards the bodies (right) for a regular or a dance video – and steamygen starts there. A dance video sounds like a PMV, so its name, folder and tags (*dance*, *twerk* …) are read too. The sound it reads is kept, so making the script afterwards is quicker.

## 1.4.8 — 2026-12-01

- **Only a real gamepad counts as one** – an analog keyboard (Hall effect) or flight-sim pedals are game controllers to Windows too: steamytoy said "Gamepad connected" for them, and their keys could play, pause or stop everything. Now only gamepads with a known layout (Xbox, PlayStation, Switch Pro …) are used, and the note says which one.

## 1.4.7 — 2026-12-01

- **steamyedit: Frame lines** – a slider next to 〰 Sound sets how strong the cyan frame lines are when you zoom in far (50 % to start, remembered).
- **steamy4k adds the open video by itself** – open steamy4k with a video open in steamygen or steamyedit and it's in the queue (nothing starts until you press Start; a video you took out doesn't come back). Settings → Playback → *steamy4k: add the open video by itself* turns it off.

## 1.4.6 — 2026-12-01

- **Every new video starts with the default feel** – what you change in steamygen's sidebar (strength, curve, smoothing …) is for that video. Prefer it kept for your toy, for every video? Switch it off in the first-start setup or Settings → Playback (*Every new video starts with the default feel*).
- **No playing while a video's script is made** – in steamygen, steamyedit and steamy4k the video waits until its steamyscript is ready (also when steamylib's queue is working on it).
- **steamyedit opens straight away** – no warning window first; the line above the editor still says it's experimental.
- **The AI downloads, checked end to end:** steamy4k's models and CoTracker3 are on GitHub now; FFmpeg comes from its builds' new home, the newest build of the version steamytoy is tested with; a failed FFmpeg lookup now says so (it ended as "done" without FFmpeg); a broken download that can't be unpacked is thrown away instead of failing again on every try.

## 1.4.5 — 2026-12-01

- **The GitHub page is cleaner:** a download link on the first screen, a short overview of what steamytoy does (the details live in the user guide), a clearer safety section, and the privacy list now also names steamy4k's one-time model download.
- The source no longer contains the developer's own folder names.

## 1.4.4 — 2026-12-01

- **Scripts made for vibrators:** a video with `Clip.vib.funscript` (the name players use for a vibrator's script) plays it on a vibrator – instead of the up-and-down script turned into vibration. A stroker keeps the stroke script. A video that only has a `.vib` script counts as scripted in steamylib.
- **"Works in other players" also names the vibrator version `Clip.vib.funscript`** (when it doesn't get the video's own name) – other players load it for vibrators, also next to a real funscript.
- **What a funscript says about itself:** its creator, title, tags and performers show in its card in steamygen, and **steamylib's search finds them** (search "pov" or a creator's name).
- **Bookmarks** a scripter set (OFS writes them) show as amber ⚑ lines in the script view and in steamyedit.
- **Air pump:** a video with a suction script (`Clip.suck.funscript`) is followed by the Max's air pump, up to your level.

## 1.4.3 — 2026-12-01

- **Newer funscripts open:** Funscript 1.1 (an `axes` list) and 2.0 (`channels`) – the stroke is found wherever it is (top level, the *stroke* channel, the L0 axis). Such a file used to fail with "no actions". steamyedit keeps a 2.0 file's stroke channel in step when it saves.
- **Chapters, both ways:** a funscript's own chapters (OFS and OFS-SE write them) are its parts – in the script view, as steamyedit's parts, and **Next drop** jumps from chapter to chapter. steamyscripts write their song's parts as chapters (and their length), so OFS / OFS-SE show them.
- **steamyedit – From loudness:** deeper where the music under the picked points is loud, shallower where it's quiet (for a long stretch it follows the song's parts, for a short one single hits; the quietest keep 30 %).
- **steamyedit's check** also finds **points closer than 50 ms** (a toy loses one) and **points after the video's end** – *Tidy up* takes them out.

## 1.4.2 — 2026-12-01

- **The air pump of the Lovense Max / Max 2 – new, not tried with a real toy yet.** Off unless you switch it on: Settings → Toys, on the toy's card (it shows only for a toy with an air pump). **At most** level 1, 2 or 3 (it starts at 1), and what it **follows**: *Big moments* (build-ups tighten it, drops squeeze it, calm parts let go – a funscript follows its intensity) or *The intensity* (busy parts squeeze more). *Try it* gives 3 s at level 1.
  - **Its rules, whatever plays:** never past your level · a change at most every 2.5 s (the pump needs a moment – it looks 1.5 s ahead so a squeeze lands on the drop) · letting go is always at once · squeezed at most 30 s in a row, then 10 s let go · **Stop** (Pause, Esc Esc), a pause, the sync & speed test, a lost connection and closing steamytoy let go.

## 1.4.1 — 2026-12-01

- **steamygen's Classic looks like Pro now:** one column in three numbered chapters – **1 steamyscript** (from the music, no AI), **2 Toy**, **3 Sound tools** – in Classic's own colours (violet, green, coral; Pro keeps cyan, magenta, amber). No tabs to click through, nothing folded away.
- **You always see which script maker is picked:** a **Classic** or **PRO** chip on steamygen's tab at the top – from every screen – and the word on the folded panel's rail. The Classic | Pro switch shows the picked one in its colour.
- **steamyedit: the video keeps up while you scrub.** Every move asked for a new position and threw away the one still loading, so the picture only came when you stopped. Now one at a time, always the newest – the frames follow the drag (also the mini map, the middle-button scrub and the player's timeline).
- **The steamyscript setup looks clean:** one row per question, the three names as full rows with their file name next to them.

## 1.4.0 — 2026-12-01

- **steamyscripts: a sturdy naming system, and you choose how.** A short setup at the start (once – also for everyone updating), the same in Settings → Library → *steamyscripts*:
  - **Where they go:** next to the video, or all in one folder of yours.
  - **How they're named:** *steamytoy style* (`Clip steamyscript vibe`, `Clip steamyproscript vibe`), **Works in other players** (a video without a funscript gets yours under its own name – `Clip.funscript` – so every player loads it; a real funscript is never touched), or *your own word*. A live example shows the files you'd get.
  - **When you make one again:** replace it (the old one goes to *deleted steamyscripts*), or **keep both** (the style's name is added: `… vibe – Wild`).
  - **What's made by default** – vibrator / stroker, Classic / Pro; steamylib's queue starts with it.
- **steamytoy knows its steamyscripts by what's inside, not by the name:** every new one carries a small ID card (what it is, for which toy, which video – its name, length and size; no folder). So:
  - **A file that isn't steamytoy's is never written over** – a real funscript under the same name stays, yours gets the steamytoy name (numbered if needed).
  - **A renamed video gets its steamyscripts back:** the sync finds them by the video's size and renames them along – *✓ 3 steamyscripts found their video again*.
  - **Long names fit:** a very long video name is shortened (…) – never the ending steamytoy needs.
- **steamyproscripts are named with their own word now** – `Clip steamyproscript vibe` (was `… steamyscript pro vibe`). **Rename them…** in Settings → Library shows every older name and its new one first, renames with one click, and **Undo** puts them back.
- **Fixed:** making a steamyproscript threw out the Classic steamyscript of the same toy – now both stay, as they should.
- **Fixed:** a new steamyscript's strip under its tile in steamylib (and its intensity) only showed after the next sync – now right away.
- No more tooltips over steamylib's thumbnails.

## 1.3.25 — 2026-12-01

- **steamylib's steamyscript queue – made for overnight:** *Make steamyscripts* opens a column on steamylib's right, like steamy4k's queue. **Drag videos in** – tiles from steamylib, or files from Explorer – or right-click a video → *Make steamyscripts – into the queue*, or add every video in the view that has no script yet with one click.
  - Pick what's made: **for vibrators / for strokers**, **steamyscript** (Classic, from the music – seconds a video) and / or **steamyproscript** (Pro: the AI watches each whole video – made for overnight). Your start style for that toy is used. A version a video has already is skipped.
  - One video after the other in the background – the same making as steamygen's, no video has to be open. Each row shows what it's doing and how far; a time guess for all of it that learns on your PC; *▶ Open* plays a finished one in steamygen.
  - **The PC stays awake** while the queue runs (the screen can still turn off), and **Shut down when done** if you like. The progress shows in steamylib's tab. The queue is remembered when you close steamytoy.
  - If steamytoy is minimised, the queue waits (the picture pass needs the window) and goes on when you bring it back; while steamygen makes a script by hand, it waits too.
- The old *steamyscripts for many videos* box in the corner is gone – the queue does it.

## 1.3.24 — 2026-12-01

- **Options right on the player bar's switches:** a **▾** beside *Script shown*, *Sound* and *🧠 AI view* (or a right-click on the switch) opens its menu above it.
  - *Script shown:* show the script, and the script view's layers – each on or off and how strong, the background, over the picture (what the ☰ on the script view has).
  - *Sound:* show it, how strong, **the bass** and **everything** each on or off, how tall.
  - *AI view:* show the boxes, how strong, line width, filled boxes, names on the boxes, how sure the AI is (%), and **which body parts** – each one on or off.

## 1.3.23 — 2026-12-01

- **steamy4k's before / after, fixed:** the frame is taken straight from the player – exactly the one you see (it was looked up by time, and a pause between two frames gave the next one). While it's made, the picture blurs with *Upscaling this frame…* and catches the clicks – a click too early used to start the video and close the preview.

## 1.3.22 — 2026-12-01

- **steamy4k: the timeline, the time and the script view move** while a video plays there (they only ran on steamygen), and the player's keys work there too. A finished row has **▶ Play the copy** – the upscaled video plays right there.
- **The progress in the tab shows all the time** – also while you're on steamygen or steamy4k – and runs along the tab's top edge, so the line under the tab you're on stays.
- **The script view's layers:** the ☰ button on the script view – the vibration, the script line, the sound, the bodies' movement, the AI lane, the guides: each on or off and how strong; the background's strength; and **over the picture** (the script view on the video's bottom edge – with a lower background the picture shows through).
- **Close call is gone** – the button, the C key, the gamepad's B and its settings.
- A button's tooltip no longer covers the menu it opened (steamyhelper).

## 1.3.21 — 2026-12-01

- **Tooltips in steamytoy's own look, with their keys:** hover a button and a dark card with the pink-to-amber line shows what it does – and its key as a key cap on the right (*Play* **Space**, *Loop the video* **R**, *Close call* **C**, *Next drop* **N · Shift+N**, *Stop the toy* **Pause · Esc Esc** …), with a short line under it where there's more to say. Windows' grey tooltip is gone.
- **No more border on a random button after Space:** a button, tab, switch or slider you clicked lets go of the keyboard right after – Space, the arrows and the other keys stay hotkeys. (After dragging a slider, Space and the arrows used to move the slider instead of the video.)

## 1.3.20 — 2026-12-01

- **steamy4k – a tab of its own (06):** make videos bigger and sharper on your graphics card, **up to 4K** (above that it would take far too long and look no better).
  - **Queue** on the left – right-click a video in steamylib → *Add to steamy4k*, or *+ The open video*. It runs one after another in the background, with the time for each and for all (the guesses learn your PC's speed). *Shut down when done* for overnight queues (60 s to cancel).
  - **The player in the middle** – the picture, the script view and the controls, as in steamybeat. **⇆ Before / after:** pause anywhere, one frame is upscaled in a second or two, drag across it to compare.
  - **Settings** per video: **size** ×2 · 1080p · 1440p · 4K, **look** *Natural* (Real-ESRGAN x2plus) · *Sharp* · *Clean* (Real-ESRGAN general, light / strong denoise), **where** next to it (an Eagle video: into Eagle) or a folder of your own, **file size**, **the scripts come along** (the funscript and steamyscripts, renamed to fit the copy – same timing), *hide the original in steamylib*.
- Replaces 1.3.19's Upscale ×2 window.

## 1.3.19 — 2026-12-01

- **Upscale ×2** (steamylib → right-click a video → *Upscale ×2…*): a sharper copy at twice the size (720p → 1440p), made on your graphics card with **Real-ESRGAN x2plus** (Xintao Wang, BSD-3-Clause). Edges and fine texture come out clearer, compression blocks go; the sound is copied over. The original stays as it is – the copy is saved next to it (*… (upscaled 1440p).mp4*) or, for an Eagle video, added to Eagle in the same folder. The model (34 MB) is downloaded once, with its maker and license shown first; videos bigger than 1080p are left alone.
- **THIRD-PARTY-NOTICES** now lists every AI model steamytoy can download, with its license (and Real-ESRGAN's full BSD notice).

## 1.3.18 — 2026-12-01

- **Quick swap above the sidebar:** *Funscript · steamyscript · steamy**pro**script* – one click plays the other one; only what the video has shows, and steamytoy keeps your choice per video. The sidebar follows (a steamyproscript opens Pro).
- **A steamyproscript no longer replaces the steamyscript:** both stay side by side – a new Pro one is saved as *… steamyscript pro vibe* (older ones are still recognised from what's inside).
- **Pro follows the hand:** where a hand is at the crotch (the pose AI finds the wrists) and the bodies don't swing in a clear rhythm – fingering, rubbing – the toy follows the hand's own moves (a box at the fingers, frame by frame).
- **The scene decides what Pro may follow:** riding, sex and dancing lean less on "the quickest spot" (often a bouncing breast), dancing a bit more on her hips; regularity picks among what fits.
- **Closing steamytoy while a script is being made** says *Stop it and close* (it said *Stop it and open*).

## 1.3.17 — 2026-12-01

- **The interface is its normal size again** – *Auto* is gone; Settings → Playback → *Screen* → *Interface size* (100 – 200 %) makes it bigger only when you pick it.

## 1.3.16 — 2026-12-01

- **A steamyscript for a video with a funscript, also after changing how it feels:** *Make a steamyscript for it* (steamygen → *Make it your own*; in Pro *Make a steamyproscript for it*) hid as soon as a feel setting was changed – Invert, for example – so there was no way to make one. It now stays while the video has no steamyscript yet; only *Change how the funscript plays* needs the file to play as made.

## 1.3.15 — 2026-12-01

- **steamyedit steps the video's real frames:** the frame rate is read from the file (MP4/MOV straight from it, other formats with FFmpeg) – a 23.98 fps video used to be stepped in 1/30 s, so `←` `→` didn't land on its frames. The bar shows the real rate (e.g. *23.98 fps*).
- **Frame lines in the timeline:** zoomed in, a cyan line marks every frame of the video (every 5th a bit stronger) and the frame the playhead is on is lit up – they don't mix with the white beat lines.
- **The selection bar shows the height:** one picked point says *at 80*, several say *10 … 90*.
- **Interface size** (Settings → Playback → *Screen*): Auto · 100 – 200 %. The whole window gets bigger, the layout stays the same. *Auto* makes it 150 % on a 4K screen Windows shows at 100 % (125 % on 1440p).

## 1.3.14 — 2026-12-01

- **Pro isn't held up by an optional file:** when only an optional file couldn't come (Bodies' movement, while it isn't on GitHub yet), the window goes on to the speed test and Pro – the file's row says it's optional and that it's fetched next time. Before, the button kept asking to download it.

## 1.3.13 — 2026-12-01

- **Pro's download, the second fix:** a half-finished file from before is now only carried on when it came from the same link and isn't a web page. 1.3.10's GitHub login page had stayed behind as a half-finished NudeNet file; the next try appended the real file to it, and it failed the fingerprint check (*didn't match its fingerprint*). It starts clean now.
- **A heads-up in the sync & speed test:** the test keeps the toy going for a while – it can make you cum. Have a towel ready.

## 1.3.12 — 2026-12-01

- **A speed test for strokers** – the sync & speed test's Speed tab now works for strokers too: full strokes at 1 … 4 a second, you watch whether the toy still reaches the top and the bottom, and save the fastest where it does. Faster parts of a script then play **every second stroke at full length** instead of short, shaky strokes. Speeds your speed limit doesn't allow over your range are greyed out.
- **Empty toy only:** before the stroker speed test runs, a red card asks you to take the toy off and to tick *The toy is empty and nobody is using it* – every time the tab opens. A red line stays on top while it runs.
- **The stroker timing test is fine with the toy on:** it now stays inside your range and never goes past your speed limit (a stroke that wouldn't fit gets shorter, around the middle).
- **Save stops the toy** in the speed test (it used to keep playing until you clicked the speed again).

## 1.3.11 — 2026-12-01

- **The sync & speed test is back** (in place of 1.3.9's guided test). **Timing** is the sync test as before: the square flashes and clicks on the beat, you move the timing (−50 / −10 / +10 / +50 or the slider) until the toy lands with it.
- **A simpler Speed tab** (vibrators): one row of speeds – click 1 … 10 and the toy plays it, the square and a strip show the hits. **Save … as my top speed** saves what plays (a ★ marks it); faster parts of a script play every second hit. **Sending: Fast | Safe** replaces the switch and the brake check – pick Safe if the toy keeps buzzing after you stop a video. New toys start on Fast.

## 1.3.10 — 2026-12-01

- **Pro's first download works again**: GitHub now sends the NudeNet models' plain download link to its login page, so a 45 KB web page came back instead of the file (*the file came out 45503 bytes …*). steamytoy now asks GitHub for the file the way that needs no account. A web page in place of a file is now named as such, and nothing of it is kept.
- The list *What gets downloaded – and from where* starts closed.

## 1.3.9 — 2026-12-01

- **Test your toy – guided, one question at a time** (Connect your Toy → *Test your toy*). Vibrators: **1 Timing** – "does the buzz land on the flash?": *late / right on it / early*, steamytoy moves it for you; **2 Speed** – it gets faster by itself, you press when it turns into a buzz (faster parts then play in half time); **3 Stop** – 3 s of fast hits, then STOP: if the toy goes quiet at once, the faster sending is kept, if not, it measures the speed once more with the safe sending. Strokers: **1 Timing**, **2 Range** (lowest and highest point, it moves there), **3 Speed** – it gets faster up to your speed limit, never past it on its own; "Too much" saves the step before. A result card at the end.
- Stop (and the test's "Too much") now also ends a stroker's try at once.

## 1.3.8 — 2026-12-01

- Behind the scenes: steamytoy only looks for AI models and FFmpeg in its own places (and next to the program) – never in the developer's folders.

## 1.3.7 — 2026-12-01

- While a steamyscript is being made, the **steamygen tab shows how far it is** – a percentage in a flowing colour badge and a glowing line under the tab – from any other tab; "✓ ready" when it's done.

## 1.3.6 — 2026-12-01

- **Sync & speed test in one window** (Connect your Toy): *Timing* and *Speed* are its two tabs.
- **Faster sending for vibrators that can take it:** steamytoy normally sends a vibrator a new level at most every 110 ms and holds each hit for 190 ms (some toys used to pile up faster commands and run on). In the Speed tab you can try faster sending (60 ms / 80 ms), feel 6–10 hits a second again, and run a **brake check** (3 s at 8 a second, then stop – the toy must go quiet at once). If it does, keep it for this toy – quick rhythms like a twerk come through much clearer.

## 1.3.5 — 2026-12-01

- The speed test goes up to 10 hits a second (6, 8 and 10 are new).

## 1.3.4 — 2026-12-01

- **New steamyscripts for strokers start with more detail** (Detail 0.75 instead of 0.5) – measured against 71 handmade funscripts, that brings them clearly closer to what people script (strong and calm parts, timing), on music videos and in steamygen Pro.

## 1.3.3 — 2026-12-01

- After deleting a video's steamyscript, the video offers to make a new one again (it tried to load the deleted file, ended in an error and had no button). Its library tile shows *No script* right away.

## 1.3.2 — 2026-12-01

- **Speed test for vibrators** (Connect your Toy → *Speed test*): the toy plays hits at 1 to 5 a second, and you pick the fastest one you still feel as separate hits. Parts of a script that are faster than that play in **half time** on this toy – every other hit, with real pauses, still on the beat – instead of blurring into an even buzz. Saved per toy; the script view shows it the way the toy plays it.

## 1.3.1 — 2026-12-01

- **steamygen Pro feels fast shaking:** a twerk or a quick bounce under motion blur – too fast for the body trackers, which only saw the slow sway under it – is now measured from how the picture moves from frame to frame, and Pro follows it where it swings more clearly (videos are looked at again once for it).
- Where the bodies lead, the music's quiet parts take at most a quarter off their strength (it was half – a twerk sat at 16–36 % because the song got quieter there).

## 1.3.0 — 2026-12-01

- **Contrast** (Toy → Contrast): low parts lower, high parts higher – the difference between them much bigger. Only how strong it is; the timing stays exactly the same. 0 = off.
- **Cancel while a steamyscript is made:** a *Cancel* button in the "Making the …" note on the video – the AI stops and nothing of it is kept. The note says what it makes ("Making the steamyproscript for vibrators").
- **steamygen Pro follows the quickest spot too:** next to the bodies' main movement it now also tracks what moves against the body – a toy, a hand, bouncing breasts – and takes whichever swings more clearly per stretch (videos are looked at again once for it). Quicker rhythms count (up to 5 a second).
- **Pro, better on short and steady clips:** clips from 2 s follow the movement (a 3-second clip played a flat line); a part that clearly moves but looked "calm" follows it; a dressed dancer's bounce is felt more (at least 65 % of a shown part); a small steady swing next to big moves later in the video isn't treated as tiny any more.
- **Lock the bodies onto the beat** leaves swings that are faster than the beat alone – it put several on one beat and dropped the rest (a twerk fell apart).
- A new video really starts with steamygen's sidebar at its top (in Pro it didn't).

## 1.2.0 — 2026-12-01

- **steamygen Pro works on videos without sound** – it follows the picture alone (it used to stop with "no audio track"). Very short clips (from 1.5 s) work too.
- **Pro never quietly works without its AI:** if FFmpeg or AI models are missing, it says so and opens its window to get them – it used to make a weaker steamyproscript from a quick look only, without a word.
- **Start over – make it again:** one click in the steamyscript's card makes it again like the first time, with the default settings (the old one is put aside, never deleted for good).
- **New first-time defaults:** the toy plays at 100 % strength with smoothing off; new steamyscripts for vibrators start with Dynamics 100 %, Detail "every kick, fast rolls", Quiet sounds "all count" and Feel the cuts 0 %.
- **Pro follows a dancer even while she's dressed:** a clear bounce or sway is felt at a softer level (it used to stay almost silent until something was uncovered); lingerie counts a little more.
- Pro ignores a "penis" the AI thinks it saw when nothing in the scene descriptions points to one (a woman dancing alone got a full burst there).
- The script view lines up with the picture: the toy's own timing isn't drawn as a shift any more, and the bodies' line is followed exactly (the toy timing takes care of the motor's lag).
- In Pro the strip under the player shows who leads – pink the music, amber the bodies.
- A new video starts with steamygen's sidebar scrolled to the top.
- The reveal marks follow the same rule as the script (nothing in the first 2 s).

## 1.1.4 — 2026-12-01

- **Settings → Privacy & data lists everything again:** steamygen Pro's results and AI models, deleted steamyscripts and steamyedit's backups show up there once they exist – each with its size and a delete button (and in *Delete everything*).
- The privacy texts say plainly when steamytoy goes online: only when you ask – the update check (if on), Pro's model download (when you start it) and links you click.

## 1.1.3 — 2026-12-01

- steamylib: no tooltip with the file name when you hover over a video – the name is under the picture.

## 1.1.2 — 2026-12-01

- For testing: with `STEAMYTOY_PROFILE=<folder>` set, steamytoy runs with its own, empty profile in that folder (settings, library, the window's storage, thumbnails, the AI's results, logs) – the normal one isn't read or changed. The title bar says NEW-USER TEST.

## 1.1.1 — 2026-12-01

- steamygen Pro: the **AI view** (boxes on the video) is off by default – the 🧠 AI view switch in the player bar turns it on, and your choice is remembered.

## 1.1.0 — 2026-12-01

- **steamygen Pro: vibrators follow the bodies' line.** Where the bodies lead, the vibration now rises and falls with their movement – strong as they push in, low as they pull out, as strong as the move is big (a dance: strong at each side). Before, every thrust was the same flat, high pulse held through the whole push, which felt heavy. *Hit shape* now sets how pointed the way up is and how slowly it falls.
- **No more slow start:** the first seconds of a clip play at full shape from the first frame – they used to climb for ~2 s like a motor starting (the first second didn't count as "shown", whatever was visible at 0:00 counted as a new reveal with a dip before it, the line started at 0). A short loop has no gap at its seam either.
- **Pro: a video with its own funscript and a steamyproscript** shows the switch between them on top (it was hidden in the folded "What the AI saw"); the log says which script plays.
- The "✓ ready – it plays now" note goes away again; nothing on the video's corners any more ("now: the bodies" is the lane over the script view).
- steamylib: the "Funscript + steamyscript" badge fits its card; the hover preview plays on instead of jumping every 2.5 s.

## 1.0.4 — 2026-12-01

- Pro's speed test says what it looks at: a 10-second test picture made on your PC (moving colour bars, no real video, nothing downloaded), deleted afterwards.
- The Buy Me a Coffee link in Settings → About is gone again.

## 1.0.3 — 2026-12-01

- **Classic shows no AI any more:** the live AI view (and its "AI: nothing uncovered here" note on the video), its switch in the player bar and the AI tab in the sidebar are Pro's only – they used to switch on in Classic too.
- **steamygen's sidebar is open by default** – for every video, with or without a script – unless you minimize it yourself.

## 1.0.2 — 2026-12-01

- Settings → About: an optional link to steamycorner's Buy Me a Coffee page, for anyone who wants to say thanks. steamytoy stays free – nothing is locked.

## 1.0.1 — 2026-12-01

- **steamygen Pro gets its AI models in one click – and says exactly where they come from.**
  - **Where from:** Pro's window lists every file – what it's for, **who made it**, **where it comes from** (GitHub, Hugging Face, OpenMMLab), its **license** and its size – with links to the maker's page and the license. Every file comes from its maker (CoTracker3 as our conversion, from steamytoy's GitHub releases).
  - **The download happens in the same window:** progress per file, speed and time left; close the window and it keeps going (the Pro tab shows how far). It picks up where it stopped, and every file is checked against its fingerprint (SHA-256) – one that doesn't match is thrown away.
  - **Not strong enough? It says so first:** before anything is downloaded, steamytoy reads your graphics card (every brand – NVIDIA, AMD, Intel) and tells you plainly when Pro would take hours – Classic stays the main choice then.
  - **A real speed test** after the download: the AI looks at a 10-second test clip and is timed – then you know how long a 1-minute clip takes on *your* PC.
  - AMD and Intel cards: Pro now knows their memory and leaves out what doesn't fit (it used to assume 16 GB).
  - Distance for POV now uses Depth Anything V2 **Small** (Apache-2.0).

## 1.0.0 — 2026-12-01

- **steamytoy 1.0** – one app, with steamygen's **Classic** and the optional, free **Pro**.
  - **Your choice sticks:** pick Pro once and the next video – and the next start – opens in Pro (a video Pro made a steamyscript for always opens there).
  - **Which tab for which video:** Classic works best with **music videos** (PMVs); Pro works with **normal porn videos** and with music videos too, because it combines both. The tabs, Pro's window and the make card say so.
  - **The sound in the script view** – the new **〰 Sound** switch in the player bar shows the bass and the whole sound behind the script, like in steamyedit.
  - **The sidebar is open** the first time you use steamygen.

## 0.30.0 — 2026-12-01

- **One steamytoy – with steamygen Pro built in, and optional.** Tab 04 is now **steamygen** with two tabs in its panel:
  - **Classic** – steamybeat exactly as you know it: a steamyscript from the music, ready in seconds, no AI. It always comes first.
  - **Pro** – a local AI watches the video and writes the script from the bodies' movement and the scene, on the beat where the music leads. The first click opens a window that says in plain words what it is: it runs **on your PC** (nothing is uploaded), it's **free** – it's called Pro only because it wants pro-level hardware (about 10 minutes for a 1-minute clip on an RTX 4090) – and what **your graphics card** can do with it.
  - **Hide everything about Pro** – one click in that window (or Settings → Playback) and there's no Pro tab, no AI view, no AI anywhere.
  - In Pro, the AI's long story and list sit behind **one summary line** – a click opens them.
  - A video whose steamyscript Pro made opens in Pro; everything else in Classic.
  - The AI models are **not part of the download** – Pro finds them in its models folder (about 11 GB; a one-click download is coming).
  - steamytoy Pro as a separate app is gone – what it had already worked out comes along once.

## 0.29.1 — 2026-12-01

- **The script view shows where the video starts** – a line marked *▶ start* (on repeat *↺ start*), and what lies outside the video (the round before and after on repeat) is dimmed. It looked like the script went on to the left.

## 0.29.0 — 2026-12-01

- **steamyedit works like OpenFunscripter – with what OFS doesn't have** (asked for on Discord):
  - **The sound behind the script** – the bass (violet) and the whole sound (pink) as a waveform under the timeline, so you see where the kicks are. It's simply there: no *Find the beats* or *update* step, the sound is read when the editor opens.
  - **Keys like OFS** – numpad **0–9** put a point at the playhead (0 … 90), **/** (or the key right of 0) 100, exactly on the frame. **← →** step one frame (**Ctrl** 6), **↑ ↓** jump from point to point, **Shift + arrows** move the picked points (**Ctrl+Shift+← →** onto the next beat line), **Alt + ← →** a beat. **Home** repeats the last stroke, **End** moves a point to the playhead, **E** spaces picked points evenly, **I** inverts, **R** isolates, **Delete** removes the point at the playhead. **Ctrl+Shift+V** pastes where it was copied, **Ctrl+D** lets go, **Ctrl+Alt+← →** picks everything left / right.
  - **⚡ Hit** (**H**) – a vibrator hit on the playhead in one go: a quick rise, 100 on the spot, a fall-off (**Shift+H** a softer one).
  - **Place points** card with a numpad to click, and **Alternate** mode – every key press alternates bottom and top (with your own range).
  - **The playhead stays in the middle**, the script runs past it. **Shift+click** puts a point exactly where you click, **drag** picks a range, **middle-drag** scrubs, the **wheel** zooms (**Shift+wheel** steps frames).
  - **The line is coloured by speed** (calm green → fast red), the mini map too. **Speed** − / + (numpad − / +, * = 1×) plays the video slower or faster.
  - **Record live** moved to **Q** (R isolates now).

## 0.28.23 — 2026-12-01

- **A repeating video's script loops cleanly** – with *Loop the whole video* on, the script's end now glides into its start, for the toy and in the script view. It used to hold its last point until the loop point and then jump to the first.

## 0.28.22 — 2026-12-01

- **Short looping clips loop without a gap** – with *Loop the whole video* on, a short clip had a short cut in picture and sound every time it started again, and the toy stopped for that moment. Clips up to a minute now play from memory, and a short wait right at the loop point no longer pauses the toy.

## 0.28.21 — 2026-12-01

- **Every video shows its own thumbnail** – after a rescan (or a library reset) a video could show another video's thumbnail: folder thumbnails were named after a library number that a new video can get again. They're named after the video now; the ones from before are made again once.
- **No black thumbnails** – when the picked spot of a video is dark (a fade, a black scene), its thumbnail is taken from a later spot.

## 0.28.20 — 2026-12-01

- **The script view shows what a funscript really plays** – a funscript plays *as made* (Strength, Curve, Smoothing, Quiet below off for it), but the script view drew it with your feel settings: with Strength at 60 % every hit looked like 60 % while the toy played 100 %. It draws exactly what the toy gets now (also the steamyhelper's glow).
- **Deleting a steamyscript in steamylib keeps the video's spot** – the video that switched to its funscript in the background started again from the beginning.

## 0.28.19 — 2026-11-30

- **Nothing pops in after a steamyscript is made** – the *Playing the version for vibrators* box stayed hidden and appeared with your first change, pushing everything below it down. It's there right away now.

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
