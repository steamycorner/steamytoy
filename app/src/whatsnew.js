// "What's new" – the short, friendly list shown in the app (the full list is CHANGELOG.md).
// Newest first. notify: true = a big update: the window opens once after updating to it.
// Small updates (notify: false) only get a short note and are listed here quietly.
// ADDING A VERSION: put it on top – same version number as tauri.conf.json.
// Texts with an apostrophe (it's) go in "double quotes". build.ps1 checks this file and stops if it's broken.
const WHATS_NEW = [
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
