// "What's new" – the short, friendly list shown in the app (the full list is CHANGELOG.md).
// Newest first. notify: true = a big update: the window opens once after updating to it.
// Small updates (notify: false) only get a short note and are listed here quietly.
// ADDING A VERSION: put it on top – same version number as tauri.conf.json.
// Texts with an apostrophe (it's) go in "double quotes". build.ps1 checks this file and stops if it's broken.
const WHATS_NEW = [
    { v: '1.17.0', date: '2026-12-03', notify: true, items: [
        "Make steamyscripts in steamylib asks the first time: Classic or Pro?",
        "If you pick Pro, it sets itself up, and then your videos start by themselves.",
        "steamygen shows Pro's download and the queue too. The open video's script appears as soon as it's made.",
        "Your first Pro script is for a very long video? steamytoy tells you how long that takes, and to start with a short one.",
        "Fixed: a video in the queue could fail when you opened another one in steamygen meanwhile.",
    ] },
    { v: '1.16.1', date: '2026-12-03', items: [
        "Connect my toy: a big pink button in steamyvibe, also in the title bar and under Preview.",
        "Fixed: a video you hadn't played could start by itself when the AI view was finished.",
        "Fixed: the time shown while Pro makes a script was far too short.",
        "Fixed: Undo of a hand-made steamyscript could bring back the funscript's points.",
        "If your PC's Bluetooth is stuck, steamytoy says so and what to do, and doesn't keep searching.",
    ] },
    { v: '1.16.0', date: '2026-12-03', notify: true, items: [
        "Who turns you on? steamygen Pro asks once: women, men or everyone. Only a body you picked makes your toy stronger.",
        "Your toy still follows every movement, so blowjobs, handjobs and sex work as always.",
        "You can also choose each part yourself. It's in Settings → Playback and behind the ⓘ next to Pro.",
        "It stays on your PC and is never saved in a script.",
        "Everyone is how it was before. After a change, make an older steamyproscript again, that takes seconds.",
    ] },
    { v: '1.15.1', date: '2026-12-03', notify: false, items: [
        "Stronger bass hits for vibrators: each hit lasts long enough to really feel it, in Classic and Pro.",
        "steamygen Pro sees far fewer hands where there are none. Feet aren't hands any more.",
        "Make an older steamyscript again to get this. Until then it stays as it is.",
        "Deleting a steamyproscript also takes away what the AI saw in the video. Make then really starts from the beginning.",
        "To make it again in seconds, take away the tick when you delete it.",
        "Fixed: after “Start over”, an old script with the same name could be taken for the new one.",
    ] },
    { v: '1.15.0', date: '2026-12-03', notify: true, items: [
        "steamygen Pro follows hands now, with every finger. Where a hand does the work, the script follows the hand.",
        "AI view shows them too: a box and fine lines on the fingers. You can switch them off in its menu.",
        "Pro needs two small files for this (8 MB). Open the ⓘ next to Pro in steamygen and press Download.",
        "Make an older steamyproscript again to get this. Until then it stays as it is.",
    ] },
    { v: '1.14.2', date: '2026-12-03', notify: false, items: [
        "Fixed: steamygen Pro's vibrator scripts had flat blocks between the waves. Now they follow the bodies' movement there too.",
        "Make an older steamyproscript again, or change anything in steamygen, to get this.",
    ] },
    { v: '1.14.1', date: '2026-12-03', notify: false, items: [
        "Fixed: with Loop on, the sound of a short clip was gone from the second round on.",
    ] },
    { v: '1.14.0', date: '2026-12-03', notify: false, items: [
        "Loops are really seamless now: with Loop on, a short clip goes round without a stop in the picture or the sound.",
        "New scripts for loops go round too: the last move runs into the first. Make or change an older one to get this.",
        "A–B loops jump back on the exact frame.",
    ] },
    { v: '1.13.0', date: '2026-12-03', notify: false, items: [
        "steamygen Pro follows a tempo change: where a scene gets faster, the script does too, and fast parts are stronger on a vibrator.",
        "Make or change an older steamyproscript to get this. Until then it stays as it is.",
        "The AI's line above the script comes and goes with AI view. Its dots have the colours of the boxes; a ring marks a reveal.",
    ] },
    { v: '1.12.0', date: '2026-12-03', notify: false, items: [
        "See which steamytoy version made a steamyscript: in steamygen under its name, and in steamylib when you point at the script mark.",
        "New filter in steamylib: steamyscript made with. It finds the ones made with an older steamytoy, so you can make them again.",
    ] },
    { v: '1.11.0', date: '2026-12-03', notify: true, items: [
        "steamyhelper has a new place: Helper, on the right of the player bar next to Sound. A click or M switches it on and off.",
        "Its popup is new too (the arrow next to it): one line per helper, and you only open the settings you need.",
        "Circle, Glow, Dot and the beat bar each have their own size and strength. Circle, Glow and Dot have their own colours too.",
        "The soft start only comes when a video starts, not after every pause. It takes 1 second now. 0 switches it off.",
    ] },
    { v: '1.10.1', date: '2026-12-03', notify: false, items: [
        "Fixed: Pro took a PMV's first cut for a reveal and covered the beat at the beginning. Make the script again to get the better one.",
        "Where the music leads, a reveal keeps the beat: the hits get stronger up to it.",
    ] },
    { v: '1.10.0', date: '2026-12-03', notify: true, items: [
        "steamygen Pro: reveals build up now. The toy starts low while it's still covered, pauses for a moment and hits on the exact frame.",
        "A dressed – cut – undressed edit counts as a reveal too. Other cuts still don't.",
        "Scripts you already have stay as they are. Make them again in Pro to get this.",
    ] },
    { v: '1.9.0', date: '2026-12-03', notify: true, items: [
        "The toy and steamyvibe are one tab now. The toy is on top, the rest is behind Toys & connection.",
        "steamyvibe works without a toy: pick Vibrator or Stroker and press Preview.",
        "Safer: a toy that connects never starts by itself. Press Start when you're ready.",
        "steamygen Pro: the video waits until the AI view is done. A click starts it at once.",
        "The AI view can show faces, feet, bellies and covered parts too. Switch them on in the menu next to AI view.",
        "Pro scripts from the steamyscript queue follow the movement better. Make old ones again to get that.",
    ] },
    { v: '1.8.0', date: '2026-12-03', notify: true, items: [
        "Funscripts for strokers can get a version for vibrators: steamygen's Video card, Save a version for vibrators.",
        "steamyedit: Half tempo, Double and Even out for a picked part, and To steamyvibe plays the part in a loop without a video.",
        "Problem report: Settings, About. Your version, PC and toy as text for someone who helps you. You read it first, nothing is sent.",
        "steamygen Pro: the AI view is ready as soon as the script is made.",
        "Fixed: scripts made for vibrators went quiet when the strength stayed the same for more than 3 seconds.",
        "Fixed: censored mode's boxes stay when you leave its menu.",
    ] },
    { v: '1.7.0', date: '2026-12-03', notify: true, items: [
        "steamygen: pick who the script is for, Vibrator or Stroker, right under Classic and Pro. You can make and look at both, also without a toy.",
        "Safety: a stroker doesn't move with a script made for vibrators any more, because it can be far too fast. steamytoy offers to make one for strokers.",
    ] },
    { v: '1.6.0', date: '2026-12-03', notify: true, items: [
        "Soft start: after Play the toy fades in over 3 seconds. The clock in the player bar sets how long, or switches it off.",
        "A timer for videos, behind the same clock: after the time you set, the toy fades out and the video pauses.",
        "The bar under the video shows clearly where you are. Drag it to jump, and rest the mouse on it to see the time.",
        "Going back to steamylib pauses the video and the toy.",
        "A copy button next to the video's name, and the steamyscript queue opens by itself when you drag a video onto its button.",
        "steamygen Pro: the AI view looks first, then the video starts, so the boxes don't jump at the beginning.",
    ] },
    { v: '1.5.10', date: '2026-12-02', notify: false, items: [
        "steamygen Pro: the AI view's boxes follow every frame now instead of jumping 4 times a second. It looks at the video once, and the switch shows how far it is.",
    ] },
    { v: '1.5.9', date: '2026-12-02', notify: false, items: [
        "Fixed: steamygen Pro looks at every frame now, so it finds all the cuts on slower screens too. Make a steamyproscript again to get the better one.",
        "Fixed: a steamyproscript could end before its video did.",
    ] },
    { v: '1.5.8', date: '2026-12-02', notify: false, items: [
        "Fixed: new scripts and copies only go into the library their video is in.",
    ] },
    { v: '1.5.7', date: '2026-12-02', notify: false, items: [
        "The EDITED mark is gone: a script you saved from steamyedit simply says FUNSCRIPT again.",
    ] },
    { v: '1.5.6', date: '2026-12-02', notify: true, items: [
        "Safety: closing steamytoy or pressing Disconnect while the toy is running always turns it off first. Before, it could keep going.",
    ] },
    { v: '1.5.5', date: '2026-12-02', notify: false, items: [
        "While a script is being made, the play buttons are grey and a press tells you why. The video plays once the script is ready.",
        "The box, the note on the video and the tab show the same number now: how far the whole script is.",
    ] },
    { v: '1.5.4', date: '2026-12-02', notify: false, items: [
        "steamylib: the play button is small now and sits in the bottom left corner, so it no longer covers the picture.",
    ] },
    { v: '1.5.3', date: '2026-12-02', notify: false, items: [
        "You can delete a script you saved from steamyedit: right-click the video in steamylib → Delete edited script… You can get it back from the “deleted steamyscripts” folder.",
    ] },
    { v: '1.5.2', date: '2026-12-02', notify: false, items: [
        "A script saved from steamyedit is marked EDITED in steamylib, so you can tell it from a normal funscript. The script filter can show only those.",
    ] },
    { v: '1.5.1', date: '2026-12-02', notify: false, items: [
        "Far fewer tooltips: they only show where the screen doesn't say it already, and only when the mouse rests.",
        "A name with a dotted line under it has help: rest the mouse on it. You can switch tooltips off in Settings → Playback.",
    ] },
    { v: '1.5.0', date: '2026-12-02', notify: true, items: [
        "steamylib works like the Windows Explorer: one click selects a video, a double click (or the play button on the picture) opens it. One click as before: Settings → Library.",
        "Pick many videos with Ctrl, Shift or a frame, then play, move, tag or hide them all at once.",
        "Drag videos onto a folder and the real files move there. Scripts, stars and tags come along, and Ctrl + Z takes it back.",
        "The folder list shows every folder. Add, make and rename folders right there, and drop files in from Explorer.",
    ] },
    { v: '1.4.16', date: '2026-12-02', notify: false, items: [
        "steamytoy starts in a bigger window (1600 × 960). If you resized it before, your size stays.",
        "Popups wait for their answer: the tabs and keys behind them no longer react. Stop always does.",
    ] },
    { v: '1.4.15', date: '2026-12-02', notify: false, items: [
        "Censored mode has options now (the arrow next to the eye): blur, pixels or cover, how strong, which colours and what it covers.",
        "For screenshots: cover only some spots of a paused video – draw the boxes, or let Pro's AI find them.",
        "Censored mode also covers folders, tags, file paths and some names it missed.",
    ] },
    { v: '1.4.14', date: '2026-12-02', notify: false, items: [
        "Safer: when steamytoy's window hangs or crashes during a video, the toy stops after 5 seconds and the video pauses.",
        "After the PC slept, the toy doesn't go on by itself.",
    ] },
    { v: '1.4.13', date: '2026-12-01', notify: false, items: [
        "steamyedit: after Start from → Empty, the steamyscript or funscript comes back when you switch to it.",
    ] },
    { v: '1.4.12', date: '2026-12-01', notify: false, items: [
        "New versions show up right away: the update check also asks at the start, and a new one opens a notice – with Don't show again.",
    ] },
    { v: '1.4.11', date: '2026-12-01', notify: false, items: [
        "Pro's window no longer asks again when Pro's files are already on your PC.",
    ] },
    { v: '1.4.10', date: '2026-12-01', notify: false, items: [
        "A steamyproscript made after a Classic steamyscript now plays (the Classic one came back).",
        "Each tab shows its own script – Pro offers to make a steamyproscript instead of showing the Classic one's settings.",
        "The quick swap shows as soon as there's a steamyscript; the one not made yet says “make”.",
        "After Pro's download, Make in Pro works right away – no restart needed.",
    ] },
    { v: '1.4.9', date: '2026-12-01', notify: true, items: [
        "steamygen listens first: it tells you whether Classic or Pro fits a video – and in Pro where the balance should sit (music ↔ bodies).",
    ] },
    { v: '1.4.8', date: '2026-12-01', notify: false, items: [
        "A keyboard or flight-sim pedals are no longer taken for a gamepad.",
    ] },
    { v: '1.4.7', date: '2026-12-01', notify: false, items: [
        "steamyedit: how strong the frame lines are. steamy4k adds the open video by itself (can be switched off).",
    ] },
    { v: '1.4.6', date: '2026-12-01', notify: true, items: [
        "Every new video starts with the default feel – or keep your changes for the toy (Settings → Playback).",
        "A video waits while its script is made; steamyedit opens without a warning window; the AI downloads are sturdier.",
    ] },
    { v: '1.4.5', date: '2026-12-01', notify: false, items: [
        "A clearer GitHub page and user guide.",
    ] },
    { v: '1.4.4', date: '2026-12-01', notify: true, items: [
        "Scripts made for vibrators (Clip.vib.funscript) play on vibrators – and “Works in other players” names steamyscripts' vibrator version that way.",
        "A funscript's creator, tags and performers show in its card and steamylib's search finds them; bookmarks show as ⚑ lines.",
    ] },
    { v: '1.4.3', date: '2026-12-01', notify: true, items: [
        "Newer funscripts (1.1 / 2.0) open, and a funscript's chapters show as its parts – steamyscripts write theirs, so OFS shows them.",
        "steamyedit: From loudness – deeper where the music is loud; the check finds points too close together or after the end.",
    ] },
    { v: '1.4.2', date: '2026-12-01', notify: true, items: [
        "New, not tried with a real toy yet: the Lovense Max's air pump – off unless you switch it on (Settings → Toys), up to the level you pick, it squeezes on the drops and lets go when you stop.",
    ] },
    { v: '1.4.1', date: '2026-12-01', notify: true, items: [
        "steamygen's Classic in Pro's look – three chapters in its own colours – and a Classic / PRO chip on the tab, so you always see which maker is picked.",
        "steamyedit: the video keeps up while you scrub the timeline.",
    ] },
    { v: '1.4.0', date: '2026-12-01', notify: true, items: [
        "steamyscripts: pick where they go and how they're named – steamytoy style, “Works in other players” (Clip.funscript) or your own word – and what happens when you make one again.",
        "steamytoy knows its steamyscripts by what's inside: it never writes over someone else's file, and a renamed video gets its steamyscripts back.",
        "Fixed: a new steamyproscript no longer throws out the Classic steamyscript; the strip under a new one's tile shows right away.",
    ] },
    { v: '1.3.25', date: '2026-12-01', notify: true, items: [
        "steamylib's steamyscript queue: drag videos in (from steamylib or Explorer), pick vibrator / stroker and Classic / Pro, start – it makes them one after the other, also overnight.",
        "While it runs the PC stays awake, and it can shut down when done.",
    ] },
    { v: '1.3.24', date: '2026-12-01', notify: true, items: [
        "A ▾ beside Script shown, Sound and AI view (or a right-click) opens their options: the layers, the bass and everything, the AI's boxes and which body parts.",
    ] },
    { v: '1.3.23', date: '2026-12-01', notify: false, items: [
        "steamy4k's before / after shows exactly the frame you paused on, and the picture blurs until it's ready.",
    ] },
    { v: '1.3.22', date: '2026-12-01', notify: true, items: [
        "The script view's layers: each one on or off and how strong, the background, and over the picture (☰ on the script view).",
        "steamy4k: the timeline moves, the keys work, and a finished copy plays with one click.",
        "The progress shows in its tab all the time. Close call is gone.",
    ] },
    { v: '1.3.21', date: '2026-12-01', notify: true, items: [
        "Tooltips in steamytoy's look – with each button's key as a key cap.",
        "Space no longer leaves a border on the button you clicked last.",
    ] },
    { v: '1.3.20', date: '2026-12-01', notify: true, items: [
        "steamy4k: a new tab – videos bigger and sharper, up to 4K, with a queue, before / after on the paused frame and the scripts coming along.",
    ] },
    { v: '1.3.19', date: '2026-12-01', notify: true, items: [
        "Upscale ×2: right-click a video in steamylib – a sharper copy at twice the size, made on your graphics card.",
    ] },
    { v: '1.3.18', date: '2026-12-01', notify: true, items: [
        "Quick swap above the sidebar: funscript · steamyscript · steamyproscript – one click.",
        "A steamyproscript no longer replaces the steamyscript – both stay.",
        "Pro follows the hand where she touches herself, and the scene decides what it may follow.",
    ] },
    { v: '1.3.17', date: '2026-12-01', notify: false, items: [
        "The interface is its normal size again – make it bigger in Settings → Playback → Screen if you like.",
    ] },
    { v: '1.3.16', date: '2026-12-01', notify: false, items: [
        "A video with a funscript can get a steamyscript also after you changed how it feels (Invert …).",
    ] },
    { v: '1.3.15', date: '2026-12-01', notify: true, items: [
        "steamyedit steps the video's real frames (23.98, 25, 60 fps …) and shows a line on every frame when you zoom in.",
        "The selection bar shows how high the picked points are.",
        "Interface size for big and 4K screens – Settings → Playback → Screen.",
    ] },
    { v: '1.3.14', date: '2026-12-01', notify: false, items: [
        "Pro isn't held up when an optional AI file can't be downloaded.",
    ] },
    { v: '1.3.13', date: '2026-12-01', notify: false, items: [
        "Pro's first download: a broken half-finished file from before no longer spoils the next try.",
        "A heads-up in the sync & speed test: it can make you cum – have a towel ready.",
    ] },
    { v: '1.3.12', date: '2026-12-01', notify: true, items: [
        "A speed test for strokers – with the toy empty: faster parts then play every second stroke at full length.",
        "The stroker timing test stays inside your range and speed limit – fine with the toy on.",
        "Save in the speed test stops the toy.",
    ] },
    { v: '1.3.11', date: '2026-12-01', notify: true, items: [
        "The sync & speed test is back – with a simpler Speed tab: click a speed, save it as your top speed, Fast or Safe sending.",
    ] },
    { v: '1.3.10', date: '2026-12-01', notify: false, items: [
        "Pro's first download works again – two AI files came back as a web page from GitHub.",
        "The list of what gets downloaded starts closed.",
    ] },
    { v: '1.3.9', date: '2026-12-01', notify: true, items: [
        "Test your toy – a guided test, one question at a time: timing, speed and stop (vibrators) or timing, range and speed (strokers).",
    ] },
    { v: '1.3.8', date: '2026-12-01', notify: false, items: [
        "Behind the scenes: steamytoy only looks for its AI models in its own places.",
    ] },
    { v: '1.3.7', date: '2026-12-01', notify: false, items: [
        "The steamygen tab shows how far a steamyscript is while it's made – from any other tab.",
    ] },
    { v: '1.3.6', date: '2026-12-01', notify: true, items: [
        "Sync & speed test in one window – and faster sending for vibrators that can take it (with a brake check).",
    ] },
    { v: '1.3.5', date: '2026-12-01', notify: false, items: [
        "The speed test goes up to 10 hits a second.",
    ] },
    { v: '1.3.4', date: '2026-12-01', notify: false, items: [
        "Stroker steamyscripts start with more detail – closer to handmade funscripts.",
    ] },
    { v: '1.3.3', date: '2026-12-01', notify: false, items: [
        "After deleting a steamyscript you can make a new one right away.",
    ] },
    { v: '1.3.2', date: '2026-12-01', notify: true, items: [
        "Speed test for vibrators (Connect your Toy): pick how fast your toy can still play separate hits – faster parts then play in half time instead of an even buzz.",
    ] },
    { v: '1.3.1', date: '2026-12-01', notify: false, items: [
        "Pro feels fast shaking – a twerk or a quick bounce – from how the picture moves frame to frame.",
        "Where the bodies lead, a quieter song takes less off the strength.",
    ] },
    { v: '1.3.0', date: '2026-12-01', notify: true, items: [
        "Contrast (Toy → Contrast): low parts lower, high parts higher – the timing stays exactly the same.",
        "Cancel while a steamyscript is made – nothing of it is kept. The note says what it makes.",
        "Pro also follows the quickest spot – a toy, a hand, bouncing breasts – where it swings more clearly than the body.",
        "Pro is better on short clips, steady bounces and swings faster than the beat.",
    ] },
    { v: '1.2.0', date: '2026-12-01', notify: true, items: [
        "steamygen Pro works on videos without sound – it follows the picture alone.",
        "Start over – make it again: one click makes a steamyscript again like the first time.",
        "New defaults for first-time use: 100 % strength, smoothing off, and livelier steamyscripts for vibrators.",
        "Pro feels a dancer's bounce while she's dressed too, ignores impossible sightings, and says it when its AI isn't complete.",
        "The script view lines up with the picture; in Pro the strip under the player shows who leads.",
    ] },
    { v: '1.1.4', date: '2026-12-01', notify: false, items: [
        "Settings → Privacy & data lists everything again – also Pro's results and models, deleted steamyscripts and steamyedit's backups.",
    ] },
    { v: '1.1.3', date: '2026-12-01', notify: false, items: [
        "steamylib: no file-name tooltip over the videos any more.",
    ] },
    { v: '1.1.2', date: '2026-12-01', notify: false, items: [
        "For testing: steamytoy can run with its own empty profile (STEAMYTOY_PROFILE) – the normal one isn't touched.",
    ] },
    { v: '1.1.1', date: '2026-12-01', notify: false, items: [
        "Pro's AI view (boxes on the video) is off by default – the 🧠 AI view switch turns it on.",
    ] },
    { v: '1.1.0', date: '2026-12-01', notify: true, items: [
        "steamygen Pro: where the bodies lead, a vibrator now follows their movement – strong as they push in, low as they pull out. No more heavy flat pulses.",
        "No slow start: a clip plays at full shape from its first frame, and a short loop has no gap.",
        "A video with its own funscript and a steamyproscript shows the switch between them on top in Pro.",
        "Small fixes: the ✓ note goes away again, nothing on the video's corners, the library badge fits, the hover preview stops jumping.",
    ] },
    { v: '1.0.4', date: '2026-12-01', notify: false, items: [
        "Pro's speed test says what it looks at – a test picture made on your PC, no real video.",
    ] },
    { v: '1.0.3', date: '2026-12-01', notify: false, items: [
        "Classic shows no AI any more – the AI view and the AI tab are Pro's only.",
        "steamygen's sidebar is open by default, for every video.",
    ] },
    { v: '1.0.2', date: '2026-12-01', notify: false, items: [
        "A small addition at the bottom of Settings → About (gone again in 1.0.4).",
    ] },
    { v: '1.0.1', date: '2026-12-01', notify: true, items: [
        "Pro's AI models in one click – the window lists every file with its maker, where it comes from and its license.",
        "The download runs in Pro's window, checked file by file – and you can close it and keep going.",
        "Not strong enough? It says so before anything is downloaded – and a real speed test follows the download.",
    ] },
    { v: '1.0.0', date: '2026-12-01', notify: true, items: [
        "steamytoy 1.0 – one app: steamygen with Classic and the optional, free Pro.",
        "Classic works best with music videos; Pro with normal porn videos and music videos (it combines both).",
        "Your choice sticks – pick Pro once and the next video opens in Pro.",
        "〰 Sound in the player bar shows the sound behind the script.",
    ] },
    { v: '0.30.0', date: '2026-12-01', notify: true, items: [
        "One steamytoy: tab 04 is steamygen – Classic (steamybeat as you know it) and Pro.",
        "Pro: a local AI watches the video and writes the script from the bodies and the scene. Free, on your PC – it just wants a strong graphics card.",
        "Not into AI? One click hides everything about Pro (Settings → Playback brings it back).",
    ] },
    { v: '0.29.1', date: '2026-12-01', notify: false, items: [
        "The script view shows where the video starts (and on repeat, where the next round begins).",
    ] },
    { v: '0.29.0', date: '2026-12-01', notify: true, items: [
        "steamyedit works like OpenFunscripter – with the sound as a waveform behind the script, always there (no update step).",
        "OFS' keys: numpad 0–9 and / put points at the playhead, ←/→ step a frame, ↑/↓ jump point to point, Shift+arrows move points.",
        "⚡ Hit (H): a vibrator hit in one key – a quick rise, 100 on the beat, a fall-off.",
        "Alternate mode, a numpad to click, Shift+click for a point anywhere, the line coloured by speed, playback speed.",
    ] },
    { v: '0.28.23', date: '2026-12-01', notify: false, items: [
        "A repeating video's script loops cleanly – its end glides into its start.",
    ] },
    { v: '0.28.22', date: '2026-12-01', notify: false, items: [
        "Short looping clips loop without a gap in picture, sound or the toy.",
    ] },
    { v: '0.28.21', date: '2026-12-01', notify: false, items: [
        "Every video shows its own thumbnail – after a rescan some showed another video's.",
        "No black thumbnails: a dark spot in the video is skipped.",
    ] },
    { v: '0.28.20', date: '2026-12-01', notify: false, items: [
        "The script view shows what a funscript really plays – it drew funscripts with your feel settings, which are off for them.",
        "Deleting a steamyscript in steamylib keeps the video at its spot.",
    ] },
    { v: '0.28.19', date: '2026-11-30', notify: false, items: [
        "Nothing pops in after a steamyscript is made – the vibrator / stroker box is there right away.",
    ] },
    { v: '0.28.18', date: '2026-11-30', notify: false, items: [
        "Your styles keep all their settings after a restart – song parts, groove, hit shape and layers too.",
    ] },
    { v: '0.28.17', date: '2026-11-30', notify: false, items: [
        "The script view shows where 100 % is, and a dashed “your max” line when Strength or the toy's max keeps it lower.",
        "Favoriting in steamylib no longer opens another video; opening one while a steamyscript is being made asks first.",
    ] },
    { v: '0.28.16', date: '2026-11-30', notify: false, items: [
        "Deleting a steamyscript in steamylib (right-click) keeps you in steamylib – it no longer jumps to the player.",
    ] },
    { v: '0.28.15', date: '2026-11-30', notify: false, items: [
        "The sidebar no longer jumps when the mouse moves over a slider – the sliders stay where they are.",
    ] },
    { v: '0.28.14', date: '2026-11-30', notify: false, items: [
        "Seamless loops: with Loop the whole video on, the toy goes straight from the end into the start.",
    ] },
    { v: '0.28.13', date: '2026-11-30', notify: false, items: [
        "Simpler steamyscript names: 'Video steamyscript vibe' – older names keep working.",
    ] },
    { v: '0.28.12', date: '2026-11-30', notify: false, items: [
        "steamyscripts with newer names are recognised in steamylib.",
    ] },
    { v: '0.28.11', date: '2026-11-30', notify: false, items: [
        "Right-click a video in steamylib to delete one of its steamyscripts (to the trash).",
    ] },
    { v: '0.28.10', date: '2026-11-30', notify: false, items: [
        "steamyscripts show clearly what they are – with an icon: bars = made from the music.",
    ] },
    { v: '0.28.9', date: '2026-11-30', notify: false, items: [
        "Delete a steamyscript – it goes to the trash, never for good.",
        "Making a new steamyscript replaces the old one – no more old versions piling up.",
    ] },
    { v: '0.28.8', date: '2026-11-30', notify: false, items: [
        "Thumbnails show the whole picture – vertical videos are no longer cut off.",
    ] },
    { v: '0.28.7', date: '2026-11-30', notify: true, items: [
        "The first public alpha – thanks for trying steamytoy.",
        "steamyscripts: a script written from a video's music – tempo, build-ups and drops, a version for vibrators and one for strokers. No AI, nothing uploaded.",
        "steamybeat's sidebars are cards you can fold, the steamyhelper has a tab per helper.",
        "steamyscripts your way: a mixer for the song's parts, how drops come in, fills, accents, a big finale and more.",
        "steamyfun is now 04 steamybeat – steamyscripts work best with PMVs and other music videos.",
        "One click, like a person scripted it: the song's phrases, a quiet beat before every drop, punchy hits, the video's cuts felt on the beat.",
        "Close call (C) calms the toy down for a while; N jumps to the next drop; Home goes back to the start.",
        "steamyhelper moves on the video like the toy – a beat bar, a glitch effect and more, several at once.",
        "A short setup for every new toy: its limits (try each one on the toy), then the timing.",
        "Your library, steamyvibe patterns and Sound mode, limits and timing per toy.",
        "New: steamyedit (experimental) – write and fix funscripts yourself: fill a picked part with a pattern or a steamyscript, or record live with the mouse. Back up your scripts first.",
        "A timing check puts a funscript on the music's beat; steamylib can check your scripts; a gamepad works as a remote (Start stops everything).",
        "Settings → Privacy & data shows everything steamytoy keeps.",
    ] },
];
