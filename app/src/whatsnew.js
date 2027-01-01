// "What's new" – the short, friendly list shown in the app (the full list is CHANGELOG.md).
// Newest first. notify: true = a big update: the window opens once after updating to it.
// Small updates (notify: false) only get a short note and are listed here quietly.
// ADDING A VERSION: put it on top – same version number as tauri.conf.json.
// Texts with an apostrophe (it's) go in "double quotes". build.ps1 checks this file and stops if it's broken.
// (1.56.0, the popup "One headline") optional per version: tab = the tab its lines belong to ('home' 'vibe' 'lib' 'fun' 'edit'
// 'k4' 'hero'), tabs = one per line instead, links = { line number: [words, tab] } in place of the version on the right, and
// head = { title, hi (the pink end of the title), text, tag ('NEW TAB'), tab, hide (the line numbers it tells; all if not given) } for the big news: the newest one you haven't
// seen with a head becomes the headline with "Show me <tab>". Change a line's words only when it's really new (seen lines are
// remembered by their words).
// (1.88.0, the popup "See it") every head you haven't seen is one of the big news on the left. head.pic = its moving picture
// (wnxPic in settings/news.js: settings stars rest smooth cards fix vibe control export home gentle); without one it gets steam.
// WHATS_NEW_20 is what people see who come from a version below `below` (the public 1.17): ten big ones, a few small ones and
// the new names, instead of hundreds of lines. Tabs are the tabs' own names in the code: home lib play (vibe) fun (gen) edit
// export k4 settings. sym = the big sign in front of the steam, go: false = no "Show me".
const WHATS_NEW_20 = { below: '1.18.0', big: [
    { tab: 'home', title: 'steamytoy', hi: '2.0', text: 'One video, one way, one export. Nearly everything you see and feel is new. Your videos, scripts and settings are still here.', sym: '2.0', go: false },
    { tab: 'fun', title: 'four ways', hi: 'to a script', text: 'Fun plays a funscript as it is. Fix turns a stroker script into vibration. Beat writes one from the music, Hero from a Cock Hero’s beat bar.', pic: 'cards' },
    { tab: 'fun', title: 'fix feels', hi: 'the stroke', text: 'Made for a stroker, felt on a vibrator: every stroke in is a hit, hard thrusts the strongest, slow ones swell.', pic: 'fix' },
    { tab: 'fun', title: 'quiet,', hi: 'then boom', text: 'On a vibrator every beat is a hit of its own. Your toy goes quiet right before a drop, then the big one lands.', sym: '♪' },
    { tab: 'play', title: 'vibe:', hi: 'just watch', text: 'Your video big, your library beside it, and everything around goes dark. V swaps the scripts while it plays.', pic: 'vibe' },
    { tab: 'play', title: 'take', hi: 'control', text: 'Hold Z to rest. Press E when you’re close. Hold X to finish.', pic: 'control' },
    { tab: 'export', title: 'nothing', hi: 'gets lost', text: 'A new script is a draft until you export it. It never replaces an old one.', pic: 'export' },
    { tab: 'home', title: 'a new', hi: 'home', text: 'Your toy on the left, your favorites on the right. Playing without a video lives here now too.', pic: 'home' },
    { tab: 'lib', title: 'find it', hi: 'faster', text: 'Search, filters, stars and a watch later list. The plus on every video makes a script right there.', pic: 'stars' },
    { tab: 'fun', title: 'gentler', hi: 'strokers', text: 'No stroke is faster than a gentle top speed, and nothing jolts when it turns.', pic: 'gentle' } ],
  small: [ ['fun', 'Pin your favorite sliders to the top.'], ['k4', 'Smoother makes 60 pictures a second out of 30.'], ['edit', 'Lay a second script over yours and compare.'],
    ['settings', 'New Settings with short pages, a search and moving pictures.'], ['lib', 'The queue plays in order, at random, newest or oldest first.'], ['play', 'Censored mode can follow body parts while a video plays.'] ],
  gone: [ 'Classic is called Beat now.', 'steamyvibe isn’t a tab any more. It’s on home, under your toy.', 'The tab lib is called library. 4k is called upscale and sits under video tools.', 'Pro and the scripts that follow a voice are out. The ones you have still play.' ] };
const WHATS_NEW = [
    { v: '2.0.0', date: '2027-01-01', tab: 'home', notify: true, items: [
        "steamytoy 2.0 is out: everything since 1.17 in one version. Thank you for testing!",
        "steamytoy is under the Apache License 2.0 now: still free, still open source" ] },
    { v: '1.216.4', date: '2026-12-31', tab: 'fun', items: [
        "Hide the beat bar is a button beside Script shown now, for Hero scripts and for each video by itself" ] },
    { v: '1.216.3', date: '2026-12-31', tab: 'play', items: [
        "Long scripts on repeat run smoothly now: the script line made everything lag, more with every minute of script" ] },
    { v: '1.216.2', date: '2026-12-31', tab: 'fun', items: [
        "The small picture over the time line always lies on top: Hero’s red strip and the section blocks don’t cover it any more" ] },
    { v: '1.216.1', date: '2026-12-31', tab: 'lib', items: [
        "The app lock and the censored mode’s eye work on every start: now and then they did nothing",
        "Take a folder out of the library and its videos always go with it" ] },
    { v: '1.216.0', date: '2026-12-31', tab: 'fun', items: [
        "Treats are gone, the hearts stay: they’re one of the helper’s effects now, at Effects › At the sides",
        "The built-in style steamy is new: thinner hits, soft edges, Glitch on the hardest hits, and the hearts",
        "Pick another style and the helper changes with it, even when the new one has none",
        "Two hits too close together? The stronger one plays now, not just the first",
        "STEAMING glitches in and out" ] },
    { v: '1.215.1', date: '2026-12-30', tab: 'fun', items: [
        "Hero has its own heatmap: the closer the dots hit together, the higher and brighter the line" ] },
    { v: '1.215.0', date: '2026-12-30', tab: 'fun', notify: true, head: { title: 'right before', hi: 'it gets crazy', text: "The line under the video finds the craziest parts of a script. The brightest one is the worst, so click right before it. Good luck.", tab: 'fun' }, items: [
        "The heatmap finds the parts where a script suddenly gets much harder; the brightest is the craziest",
        "More than 2 seconds of nothing is a break, and the line is empty there",
        "No more white: hills in the script’s own colour, the brighter the harder" ] },
    { v: '1.214.2', date: '2026-12-30', tab: 'fun', items: [
        "The other toy’s line is in vibe too, not only in gen",
        "Script shown and Sound stand beside the volume now, and nothing jumps when Rest comes" ] },
    { v: '1.214.1', date: '2026-12-30', tab: 'fun', items: [
        "Made a script for both toys? The button Stroker line (or Vibrator line) under the video lays the other one over it" ] },
    { v: '1.214.0', date: '2026-12-30', tab: 'fun', notify: true, head: { title: 'easy, hard,', hi: 'brutal', text: "The line under the video has three steps now, and white means the same in every video. One look at the library and you know which one wrecks you.", tab: 'fun' }, items: [
        "New heatmap: easy is dim, hard is in the script’s colour, brutal is white and full height",
        "The same limits for every script, so you can compare videos by their tiles",
        "Point at the line under the video and it says which step it is",
        "Setting up Hero: the steps stand big in the sidebar, the next one glows, nothing follows the ring" ] },
    { v: '1.213.1', date: '2026-12-30', tab: 'fun', notify: false, items: [
        "Hero v14 keeps following the dots where the picture moves a lot behind the bar",
        "Setting up Hero: every step says more about what to do",
        "Fixed: the window no longer flickers dark and bright while Hero reads" ] },
    { v: '1.213.0', date: '2026-12-30', tab: 'fun', notify: true, head: { title: 'the name', hi: 'says it', text: "Every script says which version made it and for which toy, in the window and in the file. Click the name to see all of them.", tab: 'fun' }, items: [
        "Click a script’s name for every version of this clip: compare, go back, rename",
        "Script files are called “Clip - Beat v41 - vibrator” now, no more (2)",
        "Update and the sliders keep the old version, the new one lies beside it",
        "The scripts you have can get the new names too, with Undo",
    ] },
    { v: '1.212.1', date: '2026-12-30', tab: 'lib', notify: false, items: [
        "Fixed: Update made only one script new when a video had one for each toy. Press Update once more on those" ] },
    { v: '1.212.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'slow, faster,', hi: 'drop', text: "Beat has new ears just for rolls. They get faster with the song, right up to the drop. Update a Beat to feel it.", tab: 'fun' }, items: [
        "Beat finds far more rolls, and plays them at the speed you hear",
        "A roll climbs towards the drop, and the clap stands out over the hats",
    ] },
    { v: '1.211.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'real', hi: 'rolls', text: "When the drums roll, your toy rolls: hit by hit, exactly as long as you hear it. Update a Beat to get it.", tab: 'fun' }, items: [
        "Beat: a roll is as long as the one in the music",
        "The heat line is white where it gets wildest, measured apart for vibrators and strokers",
        "Move along the time line and see a small picture of that moment",
        "Hide the beat bar of a Cock Hero: drag a box over it",
        "Bump width, Stronger over the video and Accents go both ways",
    ] },
    { v: '1.210.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'one window,', hi: 'every script', text: "Export has your drafts as a list now. Tick what you want, and both scripts of a video go out together.", tab: 'fun' }, items: [
        "All your drafts are in the Export popup, the big page is gone",
        "Both scripts of a video are exported right away, none stays behind",
        "Beat: a hit lets go when its sound does, so you feel the pause after it",
        "Peaks, Lows and Cut off go both ways: softer peaks, or cut the top off",
        "The script line stays smooth when the lights go out",
        "The ＋ list opens at once, with versions, and says which one is the newest",
        "The first start reminds you to charge your toy",
    ] },
    { v: '1.209.1', date: '2026-12-29', tab: 'fun', items: [
        "Beat keeps the beat when a song changes its tempo",
        "You feel a bass that plays beside the beat",
    ] },
    { v: '1.209.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'faster and', hi: 'faster', text: "When a sound speeds up before a drop, your toy speeds up with it. A short breath, and then it slams. Update a Beat to get it.", tab: 'fun' }, items: [
        "Beat follows sounds that get faster and faster, right up to the drop",
        "Drops and build-ups stay strong when the video shows little",
        "Busy drops get a smaller hit between two beats",
    ] },
    { v: '1.208.1', date: '2026-12-29', tab: 'fun', notify: false, items: [
        "The heat line is back in each script's own colour, with the new bars",
    ] },
    { v: '1.208.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'see where', hi: 'it gets wild', text: "The line under every video has real bars now: the higher and brighter, the wilder. White-hot means it's the same kind of wild in every video.", tab: 'fun' }, items: [
        "New heat line under the video and in the library: one scale for every script",
        "New built-in style for Beat: steamy. Everything on, with edges, flash and treats",
        "The sidebar says which version a script is, also while it's being made",
        "Fixed: a new Beat stood at 0 % for a video steamytoy already knew",
        "Fixed: the sound seemed doubled during the sync test and Click on the beat",
    ] },
    { v: '1.207.0', date: '2026-12-29', tab: 'fun', notify: true, head: { title: 'feel', hi: 'every cut', text: "When the picture cuts, your toy hits. Fast cuts turn into a storm of hits, up to 8 a second. Update a Beat to get it.", tab: 'fun' }, items: [
        "Beat hits on every cut, and no beat of the song goes missing for it.",
        "Beat sees very fast cuts now. Before, it missed about half of them.",
        "The end of a Beat follows the song. It no longer goes wild just because the video is nearly over.",
    ] },
    { v: '1.206.2', date: '2026-12-29', tab: 'gen', items: [
        "While Hero reads, the video behind the dark red is blurred.",
        "Fixed: in a narrow window the × could stick out at the top right.",
    ] },
    { v: '1.206.1', date: '2026-12-29', tab: 'lib', items: [
        "The ＋ stands at the bottom left on every video, beside Play.",
        "The new pictures for vibrator and stroker are on every button now.",
    ] },
    { v: '1.206.0', date: '2026-12-29', tab: 'lib', head: { title: 'icons that', hi: 'say it', text: "Every script on a video shows two pictures now: where it comes from, and which toy it's for. The filled one with ▶ plays.", tab: 'lib' }, items: [
        "New script icons: points for a Funscript, notes for Beat, a ring with dots for Hero, a wrench for Fix, and a second picture for the toy.",
        "On small videos a ☰ holds all the scripts that don't fit.",
        "Fixed: the 4K mark lay on a script's mark.",
    ] },
    { v: '1.205.1', date: '2026-12-28', tab: 'home', items: [
        "Fixed: in a small window or at a bigger size, a few words on the first-start tour were cut off, and the app lock's password window hid its buttons.",
    ] },
    { v: '1.205.0', date: '2026-12-28', tab: 'home', items: [
        "The first-start tour shows what you can do with steamytoy: twelve things, each with a little moving picture. Settings → About opens the tour again.",
    ] },
    { v: '1.204.2', date: '2026-12-28', tab: 'play', items: [
        "vibe tells you when a clip only has a script for strokers and your toy is a vibrator, with a button to make one for it.",
    ] },
    { v: '1.204.1', date: '2026-12-28', tab: 'play', items: [
        "Fixed: moving The mix in vibe locked the library and vibe and asked for a new export.",
    ] },
    { v: '1.204.0', date: '2026-12-28', tab: 'fun', items: [
        "Save your own styles for Fix, and start every new one with your favourite.",
    ] },
    { v: '1.203.0', date: '2026-12-28', tab: 'fun', items: [
        "Fix has Beat's sliders now: range, hit shape, thickness, dynamics and more, saved with each script.",
    ] },
    { v: '1.202.0', date: '2026-12-28', tab: 'fun', items: [
        "Fix hits again: every stroke in is one strong hit, and your toy lets go in between.",
    ] },
    { v: '1.201.0', date: '2026-12-28', tab: 'fun', items: [
        "Fix does one thing now: it turns a stroker’s funscript into vibration. It only reads the script, not the music.",
    ] },
    { v: '1.200.1', date: '2026-12-28', tab: 'home', items: [
        "When your toy is there but doesn’t connect, steamytoy tries again by itself, and it says so.",
    ] },
    { v: '1.200.0', date: '2026-12-28', tab: 'play', items: [
        "A new look for the screens without a video, in vibe, gen, edit, upscale and export: dots drifting far back in the dark. The old neon grid is gone.",
        "They help you on, too: play on where you stopped, make a script for the clip you watched last, or open your newest draft.",
    ] },
    { v: '1.199.1', date: '2026-12-28', tab: 'fun', items: [
        "The bar under the video: white means it really gets wilder now, with faster or clearly stronger hits.",
        "Pick Beat, Hero or Fix on a clip in the library and gen starts right away, without asking again.",
    ] },
    { v: '1.199.0', date: '2026-12-28', tab: 'fun', items: [
        "Beat’s strong hits land right on the cuts you see, on the softer cuts too. For vibrators and strokers.",
        "Censored mode has a new look: Silk. Light drifts through a field of dots, in the colour of your script, and nothing shows through.",
        "Home’s pictures get the same censoring as everywhere.",
        "A draft you throw away leaves its picture in the library at once.",
    ] },
    { v: '1.198.2', date: '2026-12-27', tab: 'fun', items: [
        "Beat for a stroker is new: every hit is one stroke all the way in, on the same hits as a vibrator’s. A strong hit goes further out first.",
        "Your older stroker Beats show “Update to the newest Beat” in gen. Start slow with the new ones: they go deeper.",
        "Fix turns a vibrator’s funscript into the same clean strokes.",
    ] },
    { v: '1.198.1', date: '2026-12-27', tab: 'fun', items: [
        "Beat’s strong hit for a reveal waits until it really shows, then takes the nearest beat. Make a Beat again to get it.",
        "Made for both toys? “Throw away” takes both drafts now, and Undo brings both back.",
        "Glow, the light beside the video, is on from the start. Who picked Black keeps Black.",
    ] },
    { v: '1.198.0', date: '2026-12-27', tab: 'fun', head: { title: 'draw your', hi: 'own hit', text: "Draw how one hit feels, try it on your toy and keep it. It stands beside the ten built-in shapes, in Beat and in Hero.", tab: 'fun', sym: '∿', hide: [0] }, items: [
        "“Draw your own” under the hit shapes: press, drag from left to right, done. Move the points until it’s right.",
        "You see what your toy is really told, and whether it still lands on the beat.",
        "“Try it on the toy” plays it, slow or close together, until you press Stop.",
        "Your shapes can be changed, copied, renamed and deleted, and a style takes its shape along.",
        "For vibrators. With a stroker the tiles are grey and say why.",
    ] },
    { v: '1.197.0', date: '2026-12-27', tab: 'fun', head: { title: 'one list,', hi: 'no mess', text: "Every setting of gen has one place now, right in the sidebar. Pin what you use, the rest waits one click away.", tab: 'fun', sym: '≡', hide: [0] }, items: [
        "gen’s sidebar is one list in six groups. The window “All settings” is gone.",
        "Groups open and close only when you click them, and a pin moves its setting at once.",
        "Drag a group by its head: the others make room.",
        "Search and “Changed” work in the list itself, with a way back for everything you changed.",
        "Helper and Treats stand at the foot of the column now, the same in gen, vibe and edit.",
    ] },
    { v: '1.196.1', date: '2026-12-27', tab: 'fun', items: [
        "The glow beside the video keeps up with it now. Only a flashing picture is followed slowly.",
        "Sections in gen’s sidebar stay open or folded the way you left them, and a pin moves its section at once.",
    ] },
    { v: '1.196.0', date: '2026-12-27', tab: 'fun', items: [
        "Helper and Treats open in a window beside the video now. The video keeps its full size while you try things.",
        "In gen the two buttons moved up, right above the sidebar. Treats has a page of its own there.",
    ] },
    { v: '1.195.0', date: '2026-12-27', tab: 'play', items: [
        "No more black beside the video: “Glow” lights up the empty sides in the video’s own colors.",
        "It’s on the new page “Backdrop”: the little arrow beside Helper. How strong, and if it moves with the hits, is up to you.",
    ] },
    { v: '1.194.0', date: '2026-12-27', tab: 'lib', items: [
        "A video without a picture says why: still being made, packed wrong, or damaged.",
        "“Repair it” makes a wrongly packed video play. The old file goes to the recycle bin, and Undo brings it back.",
        "New pictures show up one by one, not only when all of them are done.",
    ] },
    { v: '1.193.0', date: '2026-12-26', tab: 'fun', items: [
        "Hero: close hits are the strongest. Fast bunches hit full, slow parts stay soft.",
        "Point at a section above the time bar and drag its handle. Only that one changes.",
        "Drag the sidebar's sections by their header into your own order.",
        "The last hit before a pause is as full as all the others.",
        "“How strong” waits in All settings now. Its pin puts it in the sidebar.",
    ] },
    { v: '1.192.1', date: '2026-12-26', tab: 'fun', items: [
        "Hero sees its sections like you do: a new one starts wherever the rhythm changes, not only after a break.",
        "Hero on a stroker: every hit ends all the way down. Fast hits get shorter strokes, none is skipped.",
    ] },
    { v: '1.192.0', date: '2026-12-26', tab: 'fun', items: [
        "Hero: harder every section. Each one can get stronger, its hits longer, or both.",
        "Drag a section in the picture for a strength of its own, or fine-tune how it climbs.",
        "The climb goes into your style and fits any video, however many sections it has.",
        "Switch on the sections above the time bar and click your way through them.",
    ] },
    { v: '1.191.1', date: '2026-12-26', tab: 'fun', items: [
        "Hero follows beats that switch sides, first from the right, then from the left. One arrow is enough.",
        "Much thicker steam while Hero reads, and it rolls in smoothly before the reading starts.",
    ] },
    { v: '1.191.0', date: '2026-12-26', tab: 'fun', items: [
        "The first hit after a break lands as hard as the rest. A switch in the sidebar turns that off.",
        "A new Hero hits full every time. Softer breaks and the big ending wait for your click.",
        "While Hero reads, the video moves behind a dark red haze.",
        "“Where Hero looks” is folded, and All settings really shows all of them.",
    ] },
    { v: '1.190.0', date: '2026-12-26', tab: 'fun', notify: true, head: { title: 'one style', hi: 'for everything', text: 'How it feels, the helper on the video and the treats: saved together, under one name. And Hero has its own styles now.', sym: '★', tab: 'fun', hide: [0, 1] }, items: [
        "A style keeps the feel, the helper and the treats together, or only the parts you tick.",
        "Hero has its own styles, on top of its sidebar. They never mix with Beat’s.",
        "The same styles in steamyhelper’s tray: pick one or save right there.",
        "The small marks beside a style put on only its feel, its helper or its treats.",
        "Your own helper looks are styles now. “Yours so far” is called “My helper”.",
    ] },
    { v: '1.189.1', date: '2026-12-25', tab: 'lib', tabs: ['lib', 'fun', 'fun'], items: [
        "Delete a handmade funscript too: right-click the video. It goes to the recycle bin.",
        "Hero reads without spoilers: thick steam covers the video until it’s done.",
        "Hold Shift while you drag Hero’s line, and it stays straight.",
    ] },
    { v: '1.189.0', date: '2026-12-25', tab: 'home', items: [
        "More than 30 small mistakes are gone. Everything looks and works as before.",
        "Stop is final, and your settings, playlists and unsaved edits can’t get lost.",
        "The app lock stays locked when someone closes steamytoy and starts it again.",
    ] },
    { v: '1.188.0', date: '2026-12-25', tab: 'fun', items: [
        "Is your PC busy with something else? steamytoy tells you before it starts a script.",
        "The popup names the programs and says when your PC is free again.",
    ] },
    { v: '1.187.3', date: '2026-12-25', tab: 'fun', items: [
        "Fixed: Hero reads the whole video again. Stop anywhere you see beats, the earlier ones count too.",
        "A Hero script without its beginning? “Read it again” brings the missing beats back.",
    ] },
    { v: '1.187.2', date: '2026-12-25', tab: 'fun', items: [
        "Hero knows when a video just ends: no question, the script gets made.",
        "Hero's ring can hang over the edge of the picture, so it fits on every bar.",
    ] },
    { v: '1.187.1', date: '2026-12-25', tab: 'fun', items: [
        "A break in a Cock Hero can be as long as it likes: Hero reads on until the beats are back.",
        "The beats are somewhere else? Press “The beats moved” while Hero reads.",
        "The ring hangs on your mouse again when you draw Hero's arrow.",
    ] },
    { v: '1.187.0', date: '2026-12-25', tab: 'lib', items: [
        "The library stays smooth while it syncs and makes pictures.",
        "Smoother scrolling and typing in the search, also with a thousand clips.",
        "The AI leaves the memory when it isn't needed any more.",
    ] },
    { v: '1.186.0', date: '2026-12-25', tab: 'play', tabs: ['play', 'play', 'fun', 'fun', 'fun'], items: [
        "Point at one of steamyhelper's effects: a popup plays it on your video's picture. The video stays still.",
        "steamyhelper's sliders glide, and you can drag its row with the mouse.",
        "Hero knows a pause: the beats come back, it reads on without asking.",
        "While Hero asks, Cancel stands in the top bar and nothing of the old script is in the way.",
        "What it saw shows every moment with a picture. A click goes there.",
    ] },
    { v: '1.185.0', date: '2026-12-24', tab: 'fun', tabs: ['fun', 'fun', 'edit', 'export', 'play'], items: [
        "Fixed: ＋ and then Fix really opens Fix.",
        "Hero tells you when censored mode hides the beats, and can show the video until it's done.",
        "Both looks of the editor say the same about your script.",
        "Export says which file it writes and where, before you press it.",
        "On a stroker, vibe says “slowing down…” while it glides to rest after Pause.",
    ] },
    { v: '1.184.1', date: '2026-12-24', tab: 'lib', items: [
        "In a small window the end of the library's bar folds into a ⋯ menu. No button slides out any more.",
    ] },
    { v: '1.184.0', date: '2026-12-24', tab: 'fun', tabs: ['play', 'play', 'fun', 'fun', 'fun', 'fun'], items: [
        "Stop is bigger and tells you that your toy is off.",
        "Esc keeps you in your video. Esc twice still stops everything.",
        "One Export, and the library and vibe are open again.",
        "Threw a script away by mistake? Undo brings it back for ten seconds.",
        "The four ways to a script fit in small windows too.",
        "Fixed: Export always sends the version that plays, also after an edit.",
    ] },
    { v: '1.183.3', date: '2026-12-24', tab: 'lib', items: [
        "The mouse moves smoothly over the library's clips, also with a thousand of them on a slow PC.",
    ] },
    { v: '1.183.2', date: '2026-12-24', tab: 'lib', items: [
        "steamytoy rests while nothing happens. Before, it did a little more needless work the longer it was open.",
    ] },
    { v: '1.183.1', date: '2026-12-24', tab: 'home', items: [
        "The news and home's stories no longer talk about things that are gone.",
    ] },
    { v: '1.183.0', date: '2026-12-24', tab: 'settings', items: [
        "One thrust per peak: an option for toys that thrust, in Settings, Toys. Tap along once and it's on.",
        "The menu tools in the top bar is called video tools now.",
    ] },
    { v: '1.182.0', date: '2026-12-24', tab: 'settings', items: [
        "Toys that thrust: find the speed where yours really starts, in Settings, Toys. Slow parts thrust then too.",
        "Below that speed the motor rests now. It used to just hum.",
    ] },
    { v: '1.181.0', date: '2026-12-24', tab: 'fun', head: 'Hero in three steps', items: [
        "Hero in three steps: find the first beats, draw one arrow along them, and Hero reads.",
        "Where no beats land any more, Hero stops and asks. Drag the arrow onto them and read on.",
        "Nothing plays by itself while you show Hero the beats.",
    ] },
    { v: '1.180.0', date: '2026-12-24', tab: 'lib', items: [
        "The library is much smoother: scrolling and searching don't get stuck while it reads your folders.",
        "steamytoy starts in about half the time with a big library.",
    ] },
    { v: '1.179.0', date: '2026-12-24', tab: 'settings', items: [
        "Toys that vibrate and thrust can do both: switch on Thrusting in Settings, on your toy.",
        "Thrusting starts slowly, has its own limit, and only moves while a script plays. Stop ends it at once.",
        "Fixed: steamytoy could freeze at the start while it read a big library.",
    ] },
    { v: '1.178.0', date: '2026-12-24', tab: 'fun', items: [
        "A stroker's script looks like strokes now, a vibrator's stays the filled waves.",
        "Fixed: a click on a video's stroker script opened the one for the vibrator while a vibrator was connected.",
        "Every script says its version, always: Beat v32, Hero v11, Fix v4.",
    ] },
    { v: '1.177.0', date: '2026-12-24', tab: 'export', items: [
        "A video with a script for each toy: export both at once, or only the one you pick.",
        "The library shows beside every script if it's a draft or done.",
        "Fixed: the library stays where you left it when you come back from another tab.",
    ] },
    { v: '1.176.1', date: '2026-12-24', tab: 'lib', items: [
        "The library's buttons for Funscript, Beat, Hero and Fix are always there, even with 0 videos.",
    ] },
    { v: '1.176.0', date: '2026-12-23', tab: 'fun', items: [
        "Hero's first step stands big on the video: play it until you see the beat bar.",
        "Hero's little test plays without sound and says so. Your sound comes back right after.",
        "Fixed: making a Hero script looked stuck at 23 %. It's quicker now, too.",
        "Fixed: after Cancel the four cards are back, not only Beat.",
        "All settings only takes the room it needs, and stays readable while the video plays.",
        "A script that's being deleted shows it, and Delete both… takes a video's two scripts at once.",
    ] },
    { v: '1.175.0', date: '2026-12-23', tab: 'fun', head: 'Hero in five steps', items: [
        "Show Hero the beat bar step by step, in the sidebar: a ring where the dots land, a triangle where they come from.",
        "Hero doesn't search by itself any more, so there's no waiting and no wrong guess.",
        "Fixed: dragging Hero's ring no longer starts the video.",
        "New Hero scripts start with the hit shape Fade: straight up, then a long soft fall.",
    ] },
    { v: '1.174.2', date: '2026-12-23', tab: 'k4', items: ["Pick the look for me in upscale fills its bars look by look, not all at the end."] },
    { v: '1.174.1', date: '2026-12-23', tab: 'k4', items: [
        "Copies made in upscale keep the original's colours: red and skin no longer come out warmer.",
        "HDR videos stay HDR in the copy.",
    ] },
    { v: '1.174.0', date: '2026-12-23', tab: 'k4', head: 'Try 5 seconds in upscale', items: [
        "upscale makes five seconds from where the time bar stands and loops them, before and after side by side.",
        "The queue in upscale sits on top now, over the picture.",
    ] },
    { v: '1.173.1', date: '2026-12-23', tab: 'k4', items: ["A message no longer covers the tools menu, so upscale can always be clicked."] },
    { v: '1.173.0', date: '2026-12-23', tab: 'edit', head: 'A round of repairs', items: [
        "Tap in edit: a pad you hold keeps going, the old script stays out of it. Record too.",
        "A renamed video keeps its censored window and Hero's places, and the backup knows them now.",
        "Cancel in gen no longer disturbs the queue, and quick helper changes make one draft, not two.",
    ] },
    { v: '1.172.0', date: '2026-12-23', tab: 'play', head: 'Stop got stricter', items: [
        "The Handy halts in the middle of a stroke now. Before, a slow stroke went on to its end.",
        "A Stop that got lost on the way is noticed and sent again, and you're told when the toy didn't confirm it.",
        "Stop also works after a crash or a bad moment on Bluetooth, when before nothing got through to the toy any more.",
    ] },
    { v: '1.171.0', date: '2026-12-23', tab: 'gen', head: 'See how your script is made', items: [
        "While a script is made, the sidebar shows every step and what it found: the tempo, the cuts, the hot moments, the hits.",
        "Making one for both toys? Yours plays as soon as it's ready, and one line says how far the other one is.",
        "Fixed: after making one for both toys, the toy could follow the other toy's script.",
    ] },
    { v: '1.170.0', date: '2026-12-23', tab: 'gen', head: 'Effects that wait for the hard hits', items: [
        "Only from: choose from which strength of a hit a helper effect shows. At 90 %, Edges stays dark until it gets that strong.",
        "Cancel stops at once while a script is made, and a draft you throw away is gone in a moment.",
        "Making a script for both toys? The steps say that the second one comes right after.",
    ] },
    { v: '1.169.0', date: '2026-12-23', tab: 'gen', head: { title: 'every script', hi: 'its own helper', text: 'Give a script a look and only that script has it. It comes along when you export.', tab: 'fun', sym: '◎', hide: [0] }, items: [
        "The steamyhelper look belongs to the script now: only the scripts you gave one show it, and it comes along when you export.",
        "Scripts from before start without one. Press Helper once and the look you used last is back, for that script.",
        "both: a third button beside vibrator and stroker makes a script for each toy, on the ＋, in gen, while dragging and in the queue.",
    ] },
    { v: '1.168.1', date: '2026-12-23', tab: 'gen', items: [
        "Set it for me is gone: the styles do that job. All of them stay.",
    ] },
    { v: '1.168.0', date: '2026-12-23', tab: 'gen', tabs: ['gen', 'vibe', 'gen', 'vibe', 'edit', 'gen'], items: [
        "<b>Fix works both ways:</b> a funscript for vibrators becomes real strokes for your stroker.",
        "Your stroker stays still? The column beside the video says why, with the button that solves it.",
        "A script only for the other toy: gen says so and makes one for yours beside it.",
        "Parts without a script: the music fills them for a stroker too.",
        "A new script in edit starts for the toy you use.",
        "The small AIs come with setup now, so Beat just starts.",
    ] },
    { v: '1.167.0', date: '2026-12-23', tab: 'lib', tabs: ['lib', 'lib', 'lib', 'edit', 'edit'], items: [
        "<b>Vibrator or stroker?</b> The ＋ on a video asks now, with two buttons for every kind of script.",
        "Drag a video to the right: there's a field for each toy, for Beat, Fix and Hero.",
        "Fix works in the queue again.",
        "The new edit has the old one's tools: compare, place points by number, smooth, half tempo, fill a part and more.",
        "Paint can write a part from the music, in the style you pick.",
    ] },
    { v: '1.166.0', date: '2026-12-23', tab: 'edit', head: 'A new edit, the old one kept', items: [
        "<b>edit</b> is new: grab a whole hit or stroke, paint patterns over the beats, or tap along while the video plays.",
        "A video with several scripts asks first which one you want to edit.",
        "Changes that aren't saved can't get lost: gen, the library and vibe ask first.",
        "The old edit is one click away: <b>Old edit</b> in the bar, with the same script and the same undo.",
    ] },
    { v: '1.165.1', date: '2026-12-23', tab: 'play', items: [
        "Choosing another script works for every clip again.",
    ] },
    { v: '1.165.0', date: '2026-12-23', tab: 'play', tabs: ['lib', 'play', 'play', 'play'], items: [
        "The library no longer lags, however many videos you have.",
        "<b>steamyhelper</b>'s tray sits under the video now, with <b>Save</b>, <b>Undo changes</b> and a name for your look.",
        "Click an effect to change it, its small switch takes it off. <b>Show me</b> plays the ones that only come at certain moments.",
        "<b>Zoom punch</b>, <b>Shake</b> and <b>Sway</b> really move the video, without a second picture on top.",
    ] },
    { v: '1.164.0', date: '2026-12-23', notify: true, tab: 'play',
      head: 'Ten looks for your video', items: [
        "<b>steamyhelper</b> has ten looks and 27 new effects. Click the arrow beside <b>Helper</b>, point at a look to try it.",
        "<b>Change this look</b>: switch effects on and off, set how strong, and keep it as your own.",
        "<b>Easy on the eyes</b> takes out shake, zoom and flashes in every look.",
    ] },
    { v: '1.163.3', date: '2026-12-23', tab: 'play', items: [
        "<b>steamyhelper</b> flashes on the hits again, without a limit.",
    ] },
    { v: '1.163.2', date: '2026-12-23', tab: 'play', items: [
        "<b>steamyhelper</b> flashes about twice a second at most, also in a fast drop.",
    ] },
    { v: '1.163.1', date: '2026-12-23', tab: 'fun', items: [
        "<b>Export</b> stays where it is when you pause.",
        "<b>Steamy Mode</b> is a new built-in style: full range, strongest accents, glowing edges.",
        "<b>★</b> works on the built-in styles too: new videos start with it.",
    ] },
    { v: '1.163.0', date: '2026-12-22', notify: true, tab: 'fun',
      head: 'Hero asks, you answer', items: [
        "<b>Hero</b> finds the beat bar and asks: is this it? A yes or two and your script gets made.",
        "<b>The bar moves?</b> Hero asks about each place, and tells you when a stretch has no beats.",
        "<b>Where Hero looks</b>: every place with its picture in the sidebar, to change or remove.",
    ] },
    { v: '1.162.0', date: '2026-12-22', tab: 'fun', items: [
        "<b>All settings</b> is one line each now. What you changed stands on top, with a way back for each.",
        "<b>What Beat adds</b> is one line that opens a list, with what each one does and why some wait.",
        "<b>Fill a part</b> in edit starts like the video's own script.",
    ] },
    { v: '1.161.0', date: '2026-12-22', tab: 'fun', items: [
        "<b>Style in gen is new:</b> click the style's name to pick, star, rename, sort, share or delete. Every script remembers its style.",
        "Moved a slider? <b>3 changes</b> shows what's different from the style, and puts back just one.",
    ] },
    { v: '1.160.2', date: '2026-12-22', tab: 'fun', items: [
        "Censored mode covers home at once when you switch it on, and the glitch's coloured edges stay covered with boxes, body parts or a window.",
    ] },
    { v: '1.160.1', date: '2026-12-22', tab: 'fun', items: [
        "<b>Hero</b> no longer misses slow dots between fast ones. Make the script again to get them.",
        "Censored mode → A window: outside the window you see your censored look now, not black.",
    ] },
    { v: '1.160.0', date: '2026-12-22', tab: 'fun', items: [
        "<b>Censored mode → A window:</b> everything black except one rectangle you draw, for example a Cock Hero's beat bar. Great for screen recordings.",
    ] },
    { v: '1.159.1', date: '2026-12-22', tab: 'vibe', items: [
        "FFmpeg is now one fixed, tested build, checked against fingerprints written into steamytoy.",
    ] },
    { v: '1.159.0', date: '2026-12-22', tab: 'vibe', items: [
        "<b>A new first start:</b> one tour with ten steps instead of many small popups. Settings → About opens it again.",
        "If a part of steamytoy ever crashes, the toy is stopped first.",
    ] },
    { v: '1.158.1', date: '2026-12-22', tab: 'vibe', items: [
        "Old code nobody used is gone. Nothing you can see changes.",
    ] },
    { v: '1.158.0', date: '2026-12-22', tab: 'vibe', items: [
        "<b>The toy stops sooner:</b> I'm close and a pause also end the soft wave in quiet parts, and Feel it stays under your toy's maximum.",
        "Many small fixes in export, upscale, playlists and the player.",
    ] },
    { v: '1.157.0', date: '2026-12-22', tab: 'vibe', items: [
        "The app lock is tighter, and many small words and window slips are fixed.",
    ] },
    { v: '1.156.0', date: '2026-12-22', tab: 'fun', items: [
        "Exported steamyscripts carry no folder paths, and censored mode covers upscale's folder and export's still picture.",
    ] },
    { v: '1.155.0', date: '2026-12-22', tab: 'vibe', items: [
        "<b>The app lock stops the trigger keys too.</b> Behind the lock only the stop keys work.",
        "Tap along sets your toy's timing to what it measured. Try it once again in Settings → Toys.",
        "A damaged library file no longer stops steamytoy, and many small things work again.",
    ] },
    { v: '1.154.0', date: '2026-12-22', tab: 'fun', items: [
        "<b>Every script stays with its own clip.</b> Late answers, drops and sliders can't land on the clip you switched to.",
        "Beat keeps time on videos with lower-quality sound. Normal videos get exactly the same scripts as before.",
    ] },
    { v: '1.153.0', date: '2026-12-22', tab: 'fun', items: [
        "<b>Nothing gets lost by accident.</b> Drafts ask once before they go for good, and Enter or a double-click can't delete any more.",
        "Delete all leaves your upscaled videos and the app lock. A failed save says so and tries again.",
    ] },
    { v: '1.152.0', date: '2026-12-22', tab: 'vibe', items: [
        "<b>Safer all round.</b> The whole code was checked line by line: the toy can't start, run on or get stronger by itself any more.",
        "Stop is always clickable, also over the toy setup. A held trigger key stops when the PC locks.",
        "After Stop nothing starts again by itself, and one video's script can't reach another one.",
    ] },
    { v: '1.151.6', date: '2026-12-21', tab: 'fun', items: [
        "Hero hits dots in several colours, not only the usual one. Make a Hero script again to get it.",
    ] },
    { v: '1.151.5', date: '2026-12-21', tab: 'lib', items: [
        "Deleting a clip's last script clears everything kept for it: the player's settings, its timing and its sound too.",
        "What earlier deletes left behind goes by itself when steamytoy starts.",
    ] },
    { v: '1.151.4', date: '2026-12-21', tab: 'fun', items: [
        "Beat waits for the real drop: when the bass runs up to it, the big hit no longer comes a beat too early.",
        "Make a Beat script again to get it. Most songs stay exactly the same.",
    ] },
    { v: '1.151.3', date: '2026-12-21', tab: 'fun', items: [
        "The export popup stays open while you pick something in it.",
        "The chip beside the script's name says what you exported: funscript, steamyscript, both, or not yet.",
    ] },
    { v: '1.151.2', date: '2026-12-21', tab: 'gen', items: [
        "Hero plays every dot on a vibrator, also faster than the top speed you saved in the speed test.",
        "Fast dots stay apart: about eight a second reach the toy as hits of their own (with Fast sending).",
    ] },
    { v: '1.151.1', date: '2026-12-21', tab: 'home', items: [
        "steamytoy never drops your toy by itself any more: on a slow Bluetooth link it stays connected and keeps playing.",
    ] },
    { v: '1.151.0', date: '2026-12-21', tab: 'fun', head: 'Hero follows every dot', items: [
        "Hero learns what the dots of a video look like and hits every one it finds, whatever their shape.",
        "Hero has Beat's ten hit shapes now, from Fade to Throb.",
        "Beat looks at every frame of the video and catches quick cuts it missed.",
        "Hero's dot and its line stay on the picture, and each moves on its own.",
        "Make a script again to get the new reading.",
    ] },
    { v: '1.150.5', date: '2026-12-21', tab: 'fun', items: [
        "Hero catches the beats it missed on bars that move in small jumps, and slow beats stay.",
        "Hero reads each video at its own exact frame rate.",
        "Make a Hero script again to get the new reading.",
    ] },
    { v: '1.150.4', date: '2026-12-21', tab: 'fun', items: [
        "What it saw folds, and waits in All settings until you pin it.",
        "The player and the script line stay in view while All settings is open.",
        "The All settings button stands out more.",
    ] },
    { v: '1.150.3', date: '2026-12-21', tab: 'fun', items: [
        "All settings only splits a section when a column is really full.",
        "A split section says so on both sides: continues → and CONTINUED.",
    ] },
    { v: '1.150.2', date: '2026-12-21', tab: 'fun', items: [
        "Style keeps all of its settings together again.",
        "The pins for whole sections are always visible in All settings.",
        "All settings covers the whole video area, no empty sections.",
        "The All settings button stays in view while you scroll.",
        "A long section goes on in the next column, with its name on top.",
        "Nothing hides behind More any more.",
    ] },
    { v: '1.150.1', date: '2026-12-21', tab: 'fun', items: [
        "Your own styles keep What Beat adds and how your toy plays it too.",
        "Saving a style is in the Style section again.",
        "Calmer · Like this · Wilder only pick, nothing plays by itself.",
    ] },
    { v: '1.150.0', date: '2026-12-21', tab: 'fun', head: { title: 'every slider,', hi: 'checked', text: 'Each control in Beat and Hero was moved through all its positions. The ones that did nothing work now.', tab: 'fun' }, items: [
        "Break strength, Cut accents, Every beat between the drops and Skip long holds work now.",
        "Back to the default keeps what Beat saw in the video.",
        "Every section can go on your short list and off it again, also Style and What Beat adds.",
        "Settings that can't change anything for a script are hidden.",
    ] },
    { v: '1.149.1', date: '2026-12-21', tab: 'fun', items: [
        "Bump width stretches each hit and keeps its shape, instead of turning it into a flat block.",
    ] },
    { v: '1.149.0', date: '2026-12-20', tab: 'fun', items: [
        "Ten hit shapes for Beat: Fade, Block, Spike, Peak, Step, Swell, Bell, Kick, Double and Throb, in Hit shape.",
        "Back to the default resets every setting and lets go of your own style.",
    ] },
    { v: '1.148.0', date: '2026-12-20', tab: 'fun', items: [
        "Beat's hits are crisp now, like Hero's: thin, clean blocks that stay clearly apart.",
        "How thick each hit is: Hero's slider is in Beat's Hit shape card too, for thicker hits when you want them.",
    ] },
    { v: '1.147.1', date: '2026-12-20', tab: 'fun', items: [
        "Drops follow the bass: twice a beat only where the bass plays twice, every hit with its full length. No more rattle.",
        "Big and small hits are gentler: the first of each bar is the strongest and longest.",
    ] },
    { v: '1.147.0', date: '2026-12-20', tab: 'fun', head: { title: 'drops', hi: 'speed up', text: "When a drop gets busier, Beat adds small hits between the beats, and each bar has one big hit with smaller ones after it.", tab: 'fun' }, items: [
        "Faster where the music is: when a drop gets busier, a new Beat adds small hits between the beats.",
        "Big and small hits: each bar of a drop has one big, long hit and smaller ones after it, instead of all hits the same.",
        "Both are switches in What Beat adds, on by default.",
    ] },
    { v: '1.146.3', date: '2026-12-20', tab: 'play', items: [
        "Hits start where they did again: 1.146.2's head start for drops is back out.",
    ] },
    { v: '1.146.2', date: '2026-12-20', tab: 'play', items: [
        "Drops land on time: a big hit out of quiet gives the motor a 50 ms head start.",
    ] },
    { v: '1.146.1', date: '2026-12-19', tab: 'home', items: [
        "Tidier notes inside the code; nothing in the app changes.",
    ] },
    { v: '1.146.0', date: '2026-12-19', tab: 'play', items: [
        "A blind test for your scripts: two of a clip's scripts play as A and B without their names. Say which felt better, then see which was which.",
    ] },
    { v: '1.145.0', date: '2026-12-19', tab: 'fun', items: [
        "Hero looks for the beat bar by itself and places the dot and its line for you: check them, then Make it.",
    ] },
    { v: '1.144.0', date: '2026-12-19', tab: 'fun', items: [
        "Hero learns what each video's dots look like from the hits it's sure of: fewer made-up hits, fewer missed beats.",
    ] },
    { v: '1.143.0', date: '2026-12-19', tab: 'fun', items: [
        "Beat's eyes soften a hit when little shows, but never below half of what the music gives: no more hits too weak to feel.",
    ] },
    { v: '1.142.0', date: '2026-12-19', tab: 'fun', items: [
        "Another cut of a video with a Beat (a longer intro, a shorter cut): gen says which one it sounds like and moves that Beat over with one click.",
    ] },
    { v: '1.141.0', date: '2026-12-19', tab: 'fun', items: [
        "Beat hits on every beat between the drops too, like handmade PMV scripts.",
        "Its own switch under What Beat adds: Every beat between the drops.",
    ] },
    { v: '1.140.1', date: '2026-12-19', tab: 'lib', items: [
        "Buttons and links say the top bar's word: library, gen, edit, upscale.",
    ] },
    { v: '1.140.0', date: '2026-12-19', tab: 'home', items: [
        "Sound mode follows quiet and loud songs alike, each part of the range on its own level.",
        "Steady hum or a mic's room noise no longer runs the toy.",
        "A short bass punch on every sharp kick.",
    ] },
    { v: '1.139.0', date: '2026-12-19', tab: 'edit', items: [
        "Each kind of script has a shape and a letter beside its colour: F, B, H, X.",
        "Edit's suggestions are dashed until you press Keep it; the check list comes in groups.",
        "− / ＋ beside Strength's grips and a picked point in edit: no drag needed.",
        "What it saw: Beat says what it saw in the video and how sure it is.",
        "Clearer empty and offline screens in the library.",
    ] },
    { v: '1.138.0', date: '2026-12-19', tab: 'lib', items: [
        "Move the mouse across a tile's picture to run through the clip; the preview starts at its hottest moment.",
        "Calmer tiles: the extras show when you point at one.",
        "Arrow keys move the white outline, Space selects; the open clip says playing.",
        "Export → Share card: a picture of the script's heat to copy and share.",
    ] },
    { v: '1.137.0', date: '2026-12-19', tab: 'fun', items: [
        "gen's new card The beat: tap the tempo (T), ½× or 2×, mark beat one, and click along to check it.",
        "Pin to compare beside the script button: change a setting, press C to feel the pinned line and the new one at the same second.",
        "Settings → your toy → Tap along: a timing test by feel, 8 taps and it sets Timing for you.",
        "vibe's column: choose what your toy does in parts without a script (rest, the music, a pattern, skip ahead).",
    ] },
    { v: '1.136.0', date: '2026-12-19', tab: 'play', items: [
        "The line under the video shows five clear steps, in the script's colour up to white-hot.",
        "The top bar says who drives your toy right now: the video, a pattern, the PC's sound, the sync test, or that it's stopped.",
        "steamytoy closed by itself while you edited? The next start offers to recover your edit.",
    ] },
    { v: '1.135.0', date: '2026-12-19', tab: 'lib', items: [
        "Filters → Your toy: see which videos play on your toy as they are, which need Fix first, and which are made for the other toy.",
        "Pick up again only shows videos you really started (30 % in, or 5 minutes of a long one), not the ones you nearly finished, and forgets them after 30 days.",
        "Numbers that change while you watch (time, %, a slider's value) don't wiggle any more.",
    ] },
    { v: '1.134.0', date: '2026-12-19', tab: 'play', items: [
        "After Stop, the next Play on a vibrator comes in softly too, whatever your soft start says.",
    ] },
    { v: '1.133.0', date: '2026-12-19', tab: 'fun', items: [
        "Pin a whole section: the pin beside a section's name in All settings puts all of it on your short list, under its own heading.",
    ] },
    { v: '1.132.0', date: '2026-12-19', tab: 'fun', head: 'The top bar is your command center', items: [
        "Each tab has its own buttons right beside it: gen has Undo, Redo, New script, Cancel and ⋯ there, and its sidebar ends at All settings.",
        "One Export button left of your toy says what it would export and lights up when there is something new. It opens the same popup as before.",
        "upscale is in the new tools menu. gen and edit lost their numbers and arrows.",
    ] },
    { v: '1.131.0', date: '2026-12-19', tab: 'gen', head: 'Hero listens to the song', items: [
        "Hero's hits follow the song: full in the drops, softer in the breaks, a finale at the end, and Edge mode. Each one is a switch under How strong.",
        "On the beat? for Beat: move a whole Beat earlier or later.",
        "Fun lists what Fix would change before you fix a funscript.",
        "Every section in gen's sidebar and in All settings has its own thin frame.",
    ] },
    { v: '1.130.6', date: '2026-12-19', tab: 'gen', items: [
        "AI view stays off unless you switch it on; Fix's Timing is in All settings again, and All settings is only as wide as what's in it.",
    ] },
    { v: '1.130.5', date: '2026-12-19', tab: 'settings', items: [
        "A shortcut can start steamytoy with its own data folder (--data=\"<folder>\"): two separate steamytoys side by side.",
    ] },
    { v: '1.130.4', date: '2026-12-19', tab: 'gen', items: [
        "Dragging Hero's dot always moves it; a new dot for a bar that jumps comes from ＋ A new dot from here.",
    ] },
    { v: '1.130.3', date: '2026-12-19', tab: 'gen', items: [
        "Hero's dot and line turn green when placed, their words go away, and the loupe is gone.",
        "Make it works as soon as one line is set: a dot without its own line takes the nearest one's.",
    ] },
    { v: '1.130.2', date: '2026-12-19', tab: 'gen', items: [
        "The first click on Hero or Beat downloads what it needs first, in one small window.",
        "Hero's loupe zooms out as you scroll the dot bigger, so the whole ring always shows.",
    ] },
    { v: '1.130.1', date: '2026-12-19', tab: 'settings', items: [
        "The password switch on the first-start screen opens its window again.",
    ] },
    { v: '1.130.0', date: '2026-12-19', tabs: ['play', 'edit', 'lib'], head: { title: 'the mix', hi: 'is yours', text: "Two sliders in vibe's column while a Beat steamyscript plays: more music or more action. Pull one to 0 and only the other one plays.", tab: 'play', pic: 'vibe' }, items: [
        "The mix: Music and Action sliders in vibe's column. Pull one to 0 to switch it off; an export is exactly what you hear.",
        "The beat lives in the file: edit snaps to it right away and shows the downbeats.",
        "Rename or move a video: its steamyscripts still find it.",
    ] },
    { v: '1.129.0', date: '2026-12-19', tabs: ['play', 'lib', 'fun', 'play', 'export'], head: { title: 'playlists', hi: 'in vibe', text: "Two tabs in vibe's column: Playlist and All videos. Name them, drag the order, shuffle, repeat. Watch later is always there.", tab: 'play', pic: 'vibe' }, items: [
        "Playlists in vibe: name them, drag the order, shuffle and repeat. Watch later is always there.",
        "From the library: drag a video onto a playlist, or right click → Add to playlist.",
        "Hero: drag the dot onto the ring and pull the line to where the beats come from, right on the video.",
        "After Stop a script stays stopped until the video has really paused.",
        "Vibrator scripts export as .vib.funscript.",
    ] },
    { v: '1.128.0', date: '2026-12-18', tab: 'fun', items: [
        "A jump in the video or a script swap comes in softly on a vibrator. A stroker after Stop always starts gently.",
        "The toy goes quiet by itself if steamytoy ever freezes.",
        "Hero: a loupe beside the mouse while you place the dot, and rests where there's no rhythm.",
        "Sliders answer faster, and every script is read back before it replaces the old one.",
    ] },
    { v: '1.127.1', date: '2026-12-18', tab: 'fun', items: [
        "A small chip after the clip's name says which file plays: steamyscript or funscript.",
    ] },
    { v: '1.127.0', date: '2026-12-18', tab: 'export', head: { title: 'the steamyscript', hi: 'our own file', text: "New scripts are .steamyscripts: a funscript inside, plus what steamytoy knows. Export a funscript, a steamyscript or both.", tab: 'export' }, items: [
        "New scripts are .steamyscripts: a normal funscript inside, plus the toy, the hits, the song's parts and how it was made.",
        "Export asks: Funscript, steamyscript or Both. A funscript from a steamyscript is always plain and safe to upload.",
        "steamyedit: give every hit one shape, make every drop stronger or softer, go back to the version steamytoy made.",
        "A stroker script that's faster than your stroker is set to says so once before it plays.",
    ] },
    { v: '1.126.1', date: '2026-12-18', tab: 'fun', items: [
        "The buttons beside the tab you're in: plain words on a line in the script's colour, and a split-colour blink when you point at one.",
    ] },
    { v: '1.126.0', date: '2026-12-18', tab: 'fun', head: { title: 'a short list', hi: 'in gen', text: "gen's sidebar only holds what you use. Everything else is in All settings, with a search.", tab: 'fun' }, items: [
        "gen's sidebar is a short list: your pinned settings and the cards the script is about.",
        "All settings opens beside it, in columns, with a search. A pin there puts a setting on your list.",
        "One Export in gen's foot: it opens the export popup.",
    ] },
    { v: '1.125.0', date: '2026-12-18', tab: 'fun', head: { title: 'strokers', hi: 'are back', text: "Fix, Beat and Hero make scripts for strokers again: every card has a vibrator and a stroker button.", tab: 'fun' }, items: [
        "Fix, Beat and Hero make scripts for strokers again: two buttons on every card.",
        "Beat for a stroker: every stroke lands on the beat, every other beat on a fast song.",
        "Hero for a stroker: one stroke on every beat of the bar, never half strokes.",
        "Every new stroker script stays inside the guard, with the soft pause.",
    ] },
    { v: '1.124.0', date: '2026-12-18', tabs: ['lib', 'fun', 'settings'], head: { title: 'undo,', hi: 'right there', text: "Beside the tab you're in: undo, redo and that tab's own buttons, greyed when they can't do anything.", tab: 'fun' }, items: [
        "Undo, redo and the tab's own buttons sit right beside the tab you're in; ≡ when the window is narrow.",
        "gen has real undo: Ctrl + Z and Ctrl + Y walk through every change, step by step.",
        "Ctrl + L locks steamytoy, and the recovery code has a Copy button.",
    ] },
    { v: '1.123.0', date: '2026-12-18', tab: 'settings', head: { title: 'lock it,', hi: 'your way', text: "A password keeps steamytoy closed: a plain grey screen that says nothing about what app it is, and the toy stops.", tab: 'settings' }, items: [
        "Lock steamytoy with a password: at the first start or in Settings → Privacy & backup.",
        "It locks at every start, after Windows restarts, or only when you press the lock beside the gear.",
        "Three wrong tries and it waits; the recovery code you wrote down opens it without internet.",
    ] },
    { v: '1.122.0', date: '2026-12-18', tabs: ['lib', 'lib', 'lib', 'fun', 'fun'], head: { title: 'every script,', hi: 'one mark', text: "Every video shows its scripts as small marks under the ＋. Drag a video and the queue comes to you, with Beat, Fix and Hero to drop it on.", tab: 'lib' }, items: [
        "Every script a video has is a small mark under its ＋; a click plays the video with it.",
        "Dragging a video brings Make steamyscripts in over the tiles.",
        "Drop videos on Beat, Fix or Hero, or pick the kind for all of them on top.",
        "Hero: a small ＋ and − on the script line fix a hit while it plays; how Hero made it stays kept.",
        "Export is a button with a popup that only wakes up when there is something new.",
    ] },
    { v: '1.121.0', date: '2026-12-18', tabs: ['fun', 'fun', 'lib', 'lib', 'fun', 'lib'], head: { title: 'thick hits,', hi: 'that melt', text: "Hero's hits keep their thickness, and hits that would touch melt into one. Bump width works the same way.", tab: 'fun' }, items: [
        "Hero's hits keep their thickness, and only hits that would touch melt into one.",
        "Bump width works: wider bumps stay at their top and melt where they meet.",
        "The library says script version 23 under the title, Hero's too.",
        "Resync and Check scripts are real buttons, the sync note no longer moves the tiles, and saved searches have an ×.",
        "Fix asks nothing and opens in gen, also from a tile.",
        "steamyhome fades in when it's ready, and the battery notes are gone.",
    ] },
    { v: '1.120.1', date: '2026-12-15', tab: 'fun', items: [
        "Hero's hit shapes stay in order where hits come very close.",
    ] },
    { v: '1.120.0', date: '2026-12-15', tab: 'fun', head: 'Hit shapes for Hero', items: [
        "Pick how each Hero hit feels: Block, Spike, Peak or Step.",
        "Use these for every Hero script: new ones start with your thickness and shape.",
        "Hero keeps close hits, makes none up during a title, and its progress no longer hangs at 92 %.",
        "While you place the dot, a clear line runs from the ring to the arrow and the old script is hidden.",
    ] },
    { v: '1.119.2', date: '2026-12-15', tab: 'fun', items: [
        "Hero's line works on faint rings too, and where it sees no dots, no hits are made up.",
        "The second click is an arrow that points at your ring.",
    ] },
    { v: '1.119.1', date: '2026-12-15', tab: 'fun', items: [
        "Hero's line can't make a mess: it only counts where the hits come steadily, and it tries the straight ways itself.",
    ] },
    { v: '1.119.0', date: '2026-12-15', tab: 'fun', head: 'Hero follows the dots', items: [
        "Hero follows the dots along their way into the ring: one more click shows where they come from, and cuts or flashes can't fool it any more.",
        "The toy gets a quick Bluetooth link: steamytoy keeps asking for it and reconnects once if it stays slow. The toy line says when it's slow.",
    ] },
    { v: '1.118.3', date: '2026-12-15', tab: 'fun', items: [
        "A Lovense toy keeps up with fast hits: no more hits running together or going missing on a dense script.",
        "Hero's hits end at once, one command on and one off.",
    ] },
    { v: '1.118.2', date: '2026-12-15', tab: 'fun', items: [
        "Hero's hits are steady where the ring stays filled for a moment: each lands on the first frame it fills.",
    ] },
    { v: '1.118.1', date: '2026-12-15', tab: 'fun', items: [
        "Hero misses fewer beats: none lost at the edge of a stretch, and clear ones over a changing scene are found too.",
        "An exported steamyheroscript says steamyheroscript in steamylib, not steamybeatscript.",
    ] },
    { v: '1.118.0', date: '2026-12-15', tab: 'lib', head: 'Folders from a list file', items: [
        "A folder with a .folders.json list shows that list's folders in steamylib, with their colours; your files stay where they are.",
    ] },
    { v: '1.117.11', date: '2026-12-15', tab: 'lib', items: [
        "Scripts kept beside a clip for testing can be left out of its scripts (skip tails.txt in the data folder).",
    ] },
    { v: '1.117.10', date: '2026-12-15', tab: 'fun', items: [
        "Hero finds more of the bar's beats and never counts one twice.",
        "Hero: no Beat things while you place the dot, no jump when it starts, and the script starts from 0:00.",
        "Closing with a draft open can cancel the script too.",
    ] },
    { v: '1.117.9', date: '2026-12-15', tab: 'fun', items: [
        "Hero plays only the bar's beats: no more hits of Beat's own in its gaps.",
    ] },
    { v: '1.117.8', date: '2026-12-15', tab: 'fun', items: [
        "Hero: the bar jumps somewhere else? Go there and click it there: a new dot starts from that moment. No ＋ button any more.",
    ] },
    { v: '1.117.7', date: '2026-12-15', tab: 'fun', items: [
        "A video whose sound steamytoy can't play (AC-3, DTS …) says so, instead of just playing silent.",
    ] },
    { v: '1.117.6', date: '2026-12-15', tab: 'fun', items: [
        "A deleted script leaves nothing behind: Hero forgets its dots, and what Beat noted about the clip goes with the last script.",
        "At every start steamytoy cleans up what older deleted scripts left behind.",
    ] },
    { v: '1.117.5', date: '2026-12-15', tab: 'export', items: [
        "Deleting a script now takes the copies you exported into a folder along, into the recycle bin.",
        "Exporting into a folder again replaces steamytoy's own copy there, no more (2), (3) …",
    ] },
    { v: '1.117.4', date: '2026-12-15', tab: 'fun', items: [
        "Hero: a new dot starts from the moment you click its ring, so you can press ＋ first and then go to where the bar jumps.",
    ] },
    { v: '1.117.3', date: '2026-12-15', tab: 'fun', items: [
        "Hero: a second dot on a bar that hardly stands out works now, and the first part keeps all its beats.",
    ] },
    { v: '1.117.2', date: '2026-12-15', tab: 'home', items: [
        "steamytoy stays free. If you love it and want to help: Settings → About has a link to steamycorner on Fansly.",
    ] },
    { v: '1.117.1', date: '2026-12-15', tab: 'lib', items: [
        "steamylib has a steamyheroscript chip, and a clip's second Hero script counts there too.",
    ] },
    { v: '1.117.0', date: '2026-12-15', tab: 'fun', items: [
        "Hero: the bar moves during the video? Place a dot for every spot it goes, each from its time on, then Make it.",
        "Hero stays quiet where your dot sees no bar, instead of finding beats that only look a little alike.",
    ] },
    { v: '1.116.4', date: '2026-12-15', tab: 'fun', items: [
        "Hero is red everywhere: steamylib's tile and the colour bar say steamyheroscript.",
        "Making a Hero script shows its own steps and skips watching the whole video. One press on Cancel stops it.",
    ] },
    { v: '1.116.3', date: '2026-12-15', tab: 'fun', items: [
        "Hero reads your dot far more exactly: it learns what the ring looks like on a beat and finds every frame like it, fast stretches too.",
        "How thick each hit is: a slider for Hero, from a short tap to a long buzz.",
    ] },
    { v: '1.116.2', date: '2026-12-15', tab: 'fun', items: [
        "Hero's beats stay apart: short spikes the toy plays as they are, so fast stretches are no longer one long buzz.",
        "Hero is in steamylib's ＋ script menu too.",
    ] },
    { v: '1.116.1', date: '2026-12-15', tab: 'fun', items: [
        "Hero follows the bar strictly: one hit on every beat of your dot, all alike. Beat's extras start off for Hero; switch one on to add it.",
    ] },
    { v: '1.116.0', date: '2026-12-15', tab: 'fun', head: 'Hero: you place the dot', items: [
        "Hero asks you to click the beat bar's ring, then reads only what bursts inside your dot: any cockhero bar works.",
        "On the beat?: your dot blinks on every beat. Move the whole line with the slider, or drag the red beats above the script line.",
        "Hero's hits sit exactly on the beats, the window is red from the first click, and Beat's update offer stays away from Hero.",
    ] },
    { v: '1.115.0', date: '2026-12-15', tab: 'fun', head: 'steamyheroscript', items: [
        "Hero: a fourth card in gen for cockheroes. It finds the beat bar by itself, and every dot reaching the ring is one hit. No dots, the toy rests. Everything else is Beat.",
        "With the AI view on, a red ring on the video's own ring blinks on every beat Hero read.",
        "Beat's card no longer says no AI by mistake.",
    ] },
    { v: '1.114.0', date: '2026-12-15', tab: 'k4', head: 'upscale, even better', items: [
        "Clean it first: blocks and grain out before the AI makes them bigger. Auto does it only where a clip needs it.",
        "Pick the look for me: it tries every look on the paused picture and shows you how each one does, sharper and true to the original.",
        "A video you stopped goes on where it stopped next time, instead of starting over.",
    ] },
    { v: '1.113.2', date: '2026-12-15', tab: 'k4', items: [
        "Before and after on a finished copy: pause the original in upscale and drag the line. The right side is your real copy at the same second.",
    ] },
    { v: '1.113.1', date: '2026-12-15', tab: 'fun', items: [
        "Fix's list is tidy again: each thing it found has its name, its number and its switch in one row.",
    ] },
    { v: '1.113.0', date: '2026-12-15', tab: 'fun', items: [
        "Set it for me watches the video too: strong where something is shown, on the cuts and at the end, instead of pushing that back toward the music.",
        "Three to feel: after Set it for me, pick calmer · like this · wilder. Each plays 15 seconds of the hottest part.",
        "It learns you: your picks, the scripts you export, I'm close and Rest. On your PC only, with Forget what it learned.",
        "Each of the three has its own switch under Set it for me.",
        "An older Beat script: Update to the newest Beat on top of gen's sidebar, with Never show again. steamylib doesn't ask any more.",
    ] },
    { v: '1.112.0', date: '2026-12-15', tab: 'fun', items: [
        "Cuts on the beat: a cut that lands on the beat is an accent, and where the cuts come faster than usual every hit is a step stronger.",
        "The speed of the action: hard, fast action hits stronger and snappier, slow motion gets fewer hits that ring out longer.",
        "What Beat adds: a card on top of gen's sidebar with one switch for everything Beat adds to the song. Switch them all off and Beat goes by the song alone.",
    ] },
    { v: '1.111.1', date: '2026-12-15', tab: 'fun', items: [
        "The hit for bare boobs, an ass or a pussy lands on the beat where it shows, no quiet beat before it any more.",
    ] },
    { v: '1.111.0', date: '2026-12-15', tab: 'fun', items: [
        "Every time bare boobs, an ass or a pussy come into view, Beat gives them a full hit. The first time still four.",
        "Beat in a tile's ＋ list opens the clip in gen and starts right there, with its wait on the video. Fix still stays in steamylib.",
    ] },
    { v: '1.110.0', date: '2026-12-15', notify: true, tab: 'fun', head: { title: 'save it for', hi: 'the end', text: "On a vibrator the end of a video is the strongest part now, and the first bare boobs hit hard." }, items: [
        "The last fifth of a video climbs, holds back for two bars, and the last 10 seconds are the strongest of all. Even when the song gets softer.",
        "The first time the video shows more than ever before (bare boobs, an ass, a pussy), four beats at full power.",
        "Every hit is about 20 % stronger. Update a Beat script you have to get it.",
        "The steam while a script is made has the script's colour now, not Pro's old gold.",
    ] },
    { v: '1.109.2', date: '2026-12-15', tab: 'fun', items: [
        "The steam is back while Beat makes a script, and STEAMING is smaller and in Beat's colour.",
    ] },
    { v: '1.109.1', date: '2026-12-15', tab: 'settings', items: [
        "Privacy & backup's deletes leave a JoyCaption folder in steamytoy's AI models alone, in case another program of yours uses it.",
    ] },
    { v: '1.109.0', date: '2026-12-14', notify: true, tab: 'fun', head: { title: 'one thing,', hi: 'done well', text: "steamytoy makes scripts for vibrators now, from the music. Pro is out, and so are new scripts for strokers.", pic: 'cards' }, items: [
        "Every script you have still plays, also the ones from Pro and the ones for a stroker. You can edit, export and delete them like before.",
        "Got a stroker? It plays every stroker script as safely as before. Beat and Fix are for vibrators only.",
        "The two small AIs that help Beat have their own page: Settings, Scripts, What they are. It's a much smaller download than Pro was.",
    ] },
    { v: '1.108.0', date: '2026-12-14', tab: 'fun', head: { title: 'the more you see,', hi: 'the harder it hits', text: "The beat stays the song's. Only its strength goes with the picture: light for clothed tits, full power for a pussy." }, items: [
        "Beat keeps the song's rhythm on a vibrator and changes only how strong each hit is, in big steps. The long blocks are gone. Update a script you have to get it.",
        "AI view's boxes sit on the right picture now, also right at a cut, and never twice.",
    ] },
    { v: '1.107.0', date: '2026-12-14', tab: 'fun', head: { title: 'every picture', hi: 'its own feel', text: "Soft waves, a smack that jiggles back, or long deep hits: your vibrator changes with what you see, on the song's own beat." }, items: [
        "Beat feels different for tits, an ass, sex and a pussy, and only as long as they're in view. Update a script you have to get it.",
        "AI view works for Beat too: boxes on the video show what Beat saw. The button is under the player in gen.",
    ] },
    { v: '1.106.0', date: '2026-12-14', tab: 'fun', head: { title: 'Beat', hi: 'bounces along', text: "Hard down, light back up, as often as it bounces in the video. Close-ups hit harder, and the hottest moment gets two long ones." }, items: [
        "Beat sees more on a vibrator: what bounces, how near the camera is, how much it teases, and the hottest moment of the video. Update a script you have to get it.",
        "Beat's eyes are a small AI on your PC, and steamytoy says so now. The switch is Watch the video, under What it heard.",
    ] },
    { v: '1.105.0', date: '2026-12-14', notify: true, tab: 'fun', head: { title: 'Beat', hi: 'has eyes', text: "It watches the video now, not only the song. It teases while everything is covered, holds its breath, and hits when something shows." }, items: [
        "With Pro's files a small AI watches the whole video first, and Beat plays its story on your vibrator. About 20 seconds for 3 minutes of video, only the first time, and it stays on your PC.",
        "Six moves instead of one: soft waves, a climb, a reveal, the straight beat, an almost, and a finale. Update a script you have to get it.",
    ] },
    { v: '1.104.0', date: '2026-12-14', tab: 'fun', head: { title: 'hit, hit,', hi: 'looong', text: "Long drops change their pattern now, and the chorus comes back bigger." }, items: [
        "On a vibrator long drops take turns: the straight beat, then hit, hit, looong. The last time a drop comes back there's more of it.",
        "Calm parts are slower and ring out. Where a song has its own rhythm, the hits follow its kicks. Update a script you have to get it.",
    ] },
    { v: '1.103.3', date: '2026-12-14', tab: 'fun', items: [
        "On a vibrator the hits go down with the bass where a song lets one long note slide down, then it hits big. Update a script you have to get it.",
    ] },
    { v: '1.103.2', date: '2026-12-14', tab: 'fun', items: [
        "On a vibrator a drop hits at full strength from its first beat, and a pause right after it is a real pause.",
        "Even kicks feel even, and a steady song keeps its beat in the build-ups too. Update a script you have to get it.",
    ] },
    { v: '1.103.1', date: '2026-12-14', tab: 'fun', items: [
        "On a vibrator build-ups climb until the drop, also where only the bass goes away. Update a script you have to get it.",
    ] },
    { v: '1.103.0', date: '2026-12-14', tab: 'fun', head: { title: 'Beat tells', hi: 'the story', text: "A tease, the real action, a cool down and a grand finale: your vibrator goes up and down with the whole song now." }, items: [
        "On a vibrator Beat goes up and down with the whole song, not only with its drops.",
        "Where a song gets clearly bigger, it goes quiet for a moment, then it hits.",
        "Calmer parts keep their strength, and long videos start at full strength. Update a script you have to get it.",
    ] },
    { v: '1.102.0', date: '2026-12-14', tab: 'fun', head: { title: 'Beat plays', hi: 'the tune', text: "When a song has a clear melody, your vibrator goes along with it. The chorus feels the same when it comes back, and the last drop is the biggest." }, items: [
        "On a vibrator Beat follows a melody that repeats, also between the beats. The strong kicks stay.",
        "A chorus that comes back gets the same pattern, and the last time it's a bit bigger.",
        "Parts without a beat are single hits now, not one long buzz. Update a script you have to get it.",
    ] },
    { v: '1.101.0', date: '2026-12-14', tab: 'home', head: { title: 'the timing', hi: 'follows your toy', text: "steamytoy times how fast your Lovense vibrator answers. When Bluetooth gets slower or faster, the timing follows by itself. The sync test shows it live, with a little clip that loops." }, items: [
        "steamytoy times how fast your Lovense vibrator answers over Bluetooth, and the timing follows by itself.",
        "The sync test has a little looping clip, and shows whether your toy answers evenly.",
    ] },
    { v: '1.100.2', date: '2026-12-14', tab: 'fun', items: [
        "Every vibration is as long as it should be. The same short one was sometimes a fifth shorter or longer, in the sync test and in every script.",
        "A quicker Bluetooth link for vibrators. Do the sync test once more.",
    ] },
    { v: '1.100.1', date: '2026-12-14', tab: 'fun', items: [
        "Every hit is on time again: on a vibrator they came about a tenth of a second after the music. Update your Beat scripts to get all of it.",
        "Fast export brings you back to the library when it's done.",
    ] },
    { v: '1.100.0', date: '2026-12-14', tab: 'fun', head: { title: 'Beat plays', hi: 'the song', text: "On a vibrator the drop starts where the music really jumps, and what comes before it builds up to it. A clap on a kick lands hardest, a soft beat stays soft. Update a script you have, or make a new one, to feel it." }, items: [
        "On a vibrator the drop starts where the music really jumps, and what comes before it builds up to it.",
        "Each hit is as strong as the song's own beat: a clap on a kick lands hardest, a soft beat stays soft.",
    ] },
    { v: '1.99.2', date: '2026-12-14', tab: 'fun', items: [
        "An exported Fix keeps playing when you open the clip again, also beside a handmade script.",
    ] },
    { v: '1.99.1', date: '2026-12-14', tab: 'fun', items: [
        "Fast export sits right under gen's sidebar: one click, the way you exported last time, and you stay with your clip.",
        "No more draft out of nowhere after you export a fresh Beat script.",
    ] },
    { v: '1.99.0', date: '2026-12-14', tab: 'fun', items: [
        "New Pro scripts take a break: a better version is in the works and comes back in the next public release. The ones you have still play.",
        "The queue makes Beat scripts where it made Pro ones.",
    ] },
    { v: '1.98.0', date: '2026-12-14', tab: 'vibe', items: [
        "Fast hits reach your vibrator: up to 6 a second arrive one by one, and it stops sooner between two hits. Your sync test still counts.",
        "“Set it for me” picks settings where you feel single hits on a vibrator, not a buzz.",
    ] },
    { v: '1.97.4', date: '2026-12-14', tab: 'export', items: [
        "export keeps the way you clicked, also when you close its folder question. It asks again when you export.",
    ] },
    { v: '1.97.3', date: '2026-12-14', tab: 'fun', items: [
        "A clip's first script plays exactly as its line shows, and starts without the feel settings of a script you deleted.",
        "Closing steamytoy asks first when a script isn't exported yet. It stays as a draft either way.",
    ] },
    { v: '1.97.2', date: '2026-12-14', tab: 'fun', items: [
        "Beat on a vibrator: the big hit lands where the music really comes in. A lone boom before it doesn't fool it any more.",
        "When the music drops out for a moment, your toy rests too, and then it hits again.",
    ] },
    { v: '1.97.1', date: '2026-12-14', tab: 'play', items: [
        "Every script in a clip's list has a name of its own: handmade ones say vib2 or vib3, ours say when and with which version.",
    ] },
    { v: '1.97.0', date: '2026-12-14', tab: 'fun', tabs: ['fun', 'fun', 'play', 'play', 'fun'],
        head: { title: 'quiet,', hi: 'then boom', text: "Every beat is a hit of its own on your vibrator now. Right before the drop it goes quiet, and then it lands on the kick you hear. Make a new Beat script and wait for it.", tab: 'fun', hide: [0] }, items: [
        "Beat on a vibrator: every beat is a hit of its own with a pause after it, and it goes quiet before the drop lands.",
        "Hits never come faster than your toy can keep them apart, whatever Detail says.",
        "Your PC rests while a video is paused. Before, it kept working hard for nothing.",
        "No more stutter in the first seconds after Play.",
        "Scripts you already have stay as they are. Update a steamybeatscript or a steamyproscript to get the new hits.",
    ] },
    { v: '1.96.0', date: '2026-12-13', tab: 'fun', tabs: ['fun', 'export', 'fun'],
        head: { title: 'feel', hi: 'the drop', text: "On a vibrator the steady part is a light tap now, and the drop hits stronger and longer. Make a new Beat script for a music video and wait for it.", tab: 'fun', hide: [0] }, items: [
        "Beat on a vibrator: when the drop comes you feel it at once. The part before it is lighter, the drop is stronger and its hits are longer.",
        "Export says exactly what it writes: only the script, or the video with it, and how big that copy is.",
        "Scripts you already have stay as they are. Update a steamybeatscript or a steamyproscript to get the new drops.",
    ] },
    { v: '1.95.2', date: '2026-12-13', tab: 'lib', items: [
        "The line under every picture in the library is calmer: the same colors, still bright where it gets wild, without the blurry glow.",
    ] },
    { v: '1.95.1', date: '2026-12-13', tab: 'fun', tabs: ['fun', 'edit'], items: [
        "A video without sound brings the four cards back, with Beat in grey and one line that says why.",
        "The long list of keys in edit waits behind a ? button now, so your video has more room. Press ? to open it.",
    ] },
    { v: '1.95.0', date: '2026-12-13', tab: 'fun',
        head: { title: 'tell pro', hi: 'what it is', text: "Say blowjob and your toy follows the head. Say handjob and it follows the hand. A dance follows her body when she moves in a rhythm.", tab: 'fun', hide: [0] }, items: [
        "The kind of clip you pick for Pro now decides what your toy follows: the head, the hand, the hips, the toy or the music.",
        "Pick nothing and Pro finds out itself. It now knows a toy, a titjob, licking and teasing apart from sex.",
        "When she dances or strips, her body leads where she moves in a rhythm, also when she's dressed. Everywhere else the music leads.",
        "Blowjobs use the whole stroke now, as deep as the head goes. Licking stays light.",
        "In a music video the thrusts only lead where they go on for 3 seconds or more, so short shots don't break the beat.",
        "Scripts you already have stay as they are. Update a steamyproscript to get all of this.",
    ] },
    { v: '1.94.0', date: '2026-12-13', tab: 'fun',
        head: { title: 'down is', hi: 'always down', text: "When the body comes down, the stroke goes down. Pro got that the wrong way round in many videos. Make a script again and feel the difference.", tab: 'fun', hide: [0] }, items: [
        "Pro's strokes go down when the body or the hand comes down. Before, they ran upside down in many videos.",
        "The same video always gives the same Pro script now.",
        "A clip that changes its tempo keeps its own strokes. Pro only fills in where it really lost them.",
        "Scripts you already have stay as they are. Update a steamyproscript to get the new strokes.",
    ] },
    { v: '1.93.1', date: '2026-12-13', tab: 'home', tabs: ['settings', 'home'], items: [
        "Stop and the window's buttons are always in view at the top right, also in a small window at 200 %. If the tabs don't all fit, slide them with the mouse wheel.",
        "Home no longer says every video has a script while there are no videos.",
    ] },
    { v: '1.93.0', date: '2026-12-13', tab: 'home', tabs: ['settings', 'home', 'home'],
        head: { title: 'a calm', hi: 'start', text: "Home without videos is a quiet page now: one short text and one button that opens your library. The first-start screen has a new look too, all on one page.", tab: 'home', hide: [0, 1] }, items: [
        "The first-start screen has a new look: everything on one page, with a Stop button that really stops. See it again in Settings, then About.",
        "Home without videos is a quiet page now: one short text and one button that opens the library.",
        "Home notices right away when your first folder comes in or your last one goes.",
    ] },
    { v: '1.92.1', date: '2026-12-13', tab: 'lib', tabs: ['lib', 'settings', 'settings'], items: [
        "The library shows a new video's length right away, also when it can't show a picture of it.",
        "What's new is easy to read again: the last versions have their headlines, and no more titles and sentences run together.",
        "The welcome window names the right place to change the size: Settings, then Look.",
    ] },
    { v: '1.92.0', date: '2026-12-13', tab: 'play',
        head: { pic: 'gentle', title: 'strokers', hi: 'pause softly', text: 'Pause, and the stroke slows down, glides to the middle and rests there. Play, and it grows again over about 3 seconds.', tab: 'play', hide: [0] }, items: [
        "Strokers pause softly: the stroke slows down, glides to the middle and rests there. Press play, and the strokes grow again over about 3 seconds.",
        "Stop is still Stop: the Stop button, the Pause key and Esc twice stop your toy at once, also in the middle of a glide.",
    ] },
    { v: '1.91.0', date: '2026-12-13', tab: 'lib',
        head: { title: 'filters', hi: 'beside your videos', text: 'Filters opens next to the folders, not over your videos: they change while you pick.', tab: 'lib', hide: [0] }, items: [
        "Filters opens next to the folders now, not over your videos: they change while you pick. What has nothing in it steps back into one quiet line.",
        "A script tag no longer lies over the stars. On a small tile you see one star with its number; point at it and all five open.",
    ] },
    { v: '1.90.0', date: '2026-12-13', tab: 'lib', tabs: ['lib', 'lib', 'home'],
        head: { title: 'one clip,', hi: 'one tile', text: 'The same video in two folders shows once in the library. Its scripts, plays, stars and tags are together.', tab: 'lib', hide: [0] }, items: [
        "The same video in two folders, like after an export into a folder, shows once in the library now. Its scripts, plays, stars and tags are together, and both folders still show it.",
        "Right-click such a clip: the menu lists every folder it lies in, and a click opens that one in Explorer.",
        "The speed test shows how long your toy really took to answer. And when it stops answering, its battery number turns grey and says how old it is.",
    ] },
    { v: '1.89.1', date: '2026-12-13', tab: 'play', tabs: ['play', 'export'], items: [
        "Edges can glow in the picture's own colors: Helper, then Edges, then Colour from: The picture.",
        "export remembers how you export and the folder, also after a restart. If the folder isn't there, it asks.",
    ] },
    { v: '1.89.0', date: '2026-12-13', tab: 'k4', tabs: ['k4', 'fun', 'settings', 'k4'], items: [
        "A look that's missing in upscale has its own button, like Get Clean · 2 MB. Then before and after comes by itself.",
        "Pro asks what kind of clip it is with tags that fit: blowjob, handjob, titjob, licking and more.",
        "The feedback key can let you draw an arrow, a box or a line first (only where a feedback helper runs).",
        "gen's four cards don't lie over the picture in upscale any more.",
    ] },
    { v: '1.88.1', date: '2026-12-13', tab: 'fun', tabs: ['fun', 'fun', 'export', 'export', 'lib', 'play', 'fun'], items: [
        "Beat's settings are back: gen's sidebar always belongs to the script that plays.",
        "The sidebar doesn't offer you another kind of script any more.",
        "export has a normal player: click the picture, or use the bar, Space, the arrows and F.",
        "A draft in export has an ×: point at it to delete it. It asks first.",
        "The library calls an exported Pro script a steamyproscript again, not a beat one.",
        "The script line keeps its color while a video plays, calm and fading down.",
        "No more text on text at the bottom of the sidebar.",
    ] },
    { v: '1.88.0', date: '2026-12-13', tab: 'play', notify: true, tabs: ['play', 'fun', 'k4', 'lib', 'settings', 'fun', 'k4'],
        head: { pic: 'vibe', title: 'now', hi: 'and next', text: 'vibe has one column: your toy with its live level and big buttons, and the next videos right under it.', tag: 'NEW', tab: 'play', hide: [0] }, items: [
        "vibe has one column on the right: what plays, your toy with big buttons, and what's next.",
        "gen's sidebar is one calm list, the same for Beat, Pro, Fix and Fun. File name, start over and delete are behind ⋯.",
        "upscale shows before and after right on the picture, with the queue under it.",
        "Two tabs have new names: lib is library, and 4k is upscale.",
        "What's new looks like the new Settings: moving pictures, and every version with a search.",
        "What the AI saw in a video is back in gen. It opened empty before.",
        "The play button works in upscale now.",
    ] },
    { v: '1.87.0', date: '2026-12-13', tab: 'settings', items: [
        "Every setting was tried out, also after a restart. What didn't do its job is fixed.",
        "Skip quiet parts skips them every time now, not only the first time.",
        "A folder you take out of the library takes its videos along.",
        "With Pro hidden, gen shows no Pro card any more.",
        "Pause always stops your toy. The switch for it had no effect any more and is gone.",
    ] },
    { v: '1.86.0', date: '2026-12-13', tab: 'settings', notify: true,
        head: { pic: 'settings', title: 'settings you', hi: 'can see', text: 'Open the gear at the top. Eight short pages, a search, and on the right a small moving picture of what a setting does.', tag: 'NEW', tab: 'settings', hide: [0, 1] }, items: [
        "New Settings: eight short pages, one line per setting. Everything you set is still set.",
        "Rest the mouse on a setting and the right side shows what it does, with your own value.",
        "Find a setting: type a word and every row that fits is there. Older names work too.",
        "A backup takes stars, favorites, tags, pinned sliders and saved searches along now.",
        "Delete all in Settings really deletes all: drafts, scripts from Fix and steamyhero's projects go too.",
    ] },
    { v: '1.85.0', date: '2026-12-13', tab: 'lib', tabs: ['lib', 'lib', 'lib', 'fun', 'k4', 'k4'], notify: true,
        head: { pic: 'stars', title: 'stars, later,', hi: 'your own searches', text: 'The star in a video’s corner grows to five. A clock keeps a video for later, and a search you like becomes a chip of your own.', tag: 'NEW', tab: 'lib', hide: [0, 1, 2] }, items: [
        "Stars in steamylib: point at the star in a video's corner and click how many. Keys 1 to 5 work too.",
        "Watch later: the small clock under the star. A dot before the name means you haven't seen it yet.",
        "Save a search as a chip of your own under the bar. It fills itself when a new video fits.",
        "Pro rests where nothing happens yet, like chatting or undressing to background music. The switch is under Reactions.",
        "steamy4k goes through the AI once, so big sizes are done much sooner. Quick is a new, faster look.",
        "Smoother in steamy4k: twice the pictures a second, 30 become 60.",
    ] },
    { v: '1.84.0', date: '2026-12-13', tab: 'fun', tabs: ['fun', 'fun', 'lib', 'k4', 'play', 'play'], notify: true,
        head: { pic: 'rest', title: 'a break', hi: 'while they talk', text: 'Pro listens now. Somebody only talks and nothing happens: your toy rests, then goes on with them.', tag: 'NEW', tab: 'fun', hide: [0] }, items: [
        "Pro rests while somebody only talks: the switch is under Reactions in gen. Talking during sex doesn't stop your toy.",
        "Pro has two small new AI files for hearing music and talking (8 MB). Gen tells you when they're missing.",
        "The Funscript tag shows what a handmade script is made for: the vibrator or the stroker icon is lit, or both.",
        "steamy4k's player has no Treats, I'm close and Finish any more. Stop and Rest stay.",
        "A big video says it's opening: a thin line at the bottom of the picture, with its length and size.",
        "Stop has a soft red fill, so you find it without aiming.",
    ] },
    { v: '1.83.0', date: '2026-12-12', tab: 'fun', tabs: ['fun', 'fun', 'export', 'play', 'home'], notify: true,
        head: { title: 'your sliders', hi: 'on top', text: 'Pin the sliders you use most. They move to the top of the sidebar, and each kind of script keeps its own.', tag: 'NEW', tab: 'fun', hide: [0] }, items: [
        "Pin a slider in gen's sidebar and it moves to the very top. Click the pin again and it goes back.",
        "Pro on a stroker: the music and the action take turns now, no more small double strokes.",
        "steamyexport has a new choice: Only the script. It goes into a folder you pick, and the draft stays with you.",
        "The tab you're in is a small white label now. vibe says Watching, gen says Making a script for.",
        "A locked tab has a little padlock hanging from it. It rattles when you click it and drops off when the tab is free.",
    ] },
    { v: '1.82.1', date: '2026-12-12', tab: 'home', items: [
        "The arrows in the top bar are short now, right beside the words.",
    ] },
    { v: '1.82.0', date: '2026-12-12', tab: 'play', tabs: ['home', 'play', 'play', 'fun', 'play'], notify: true,
        head: { pic: 'vibe', title: 'swap scripts', hi: 'while you watch', text: 'One button under the video says which script plays. Click it, pick another one, and it goes on at the same second.', tag: 'NEW', tab: 'play', hide: [1] }, items: [
        "A new top bar: home, lib and vibe are the places, 1 gen, 2 edit and 3 export are the path of a script, 4k stands on its own.",
        "One button in the player's bar says which script plays. Click it to swap to another one at the same second, V plays the next one.",
        "Give a script its own name in that list, or delete it there.",
        "Opening a finished script no longer writes a new draft by itself.",
        "The player's bar stays where it is when Rest and Finish show up.",
    ] },
    { v: '1.81.1', date: '2026-12-12', tab: 'play', items: [
        "Pause a video and soft steam slowly rises, in the colour of the script that plays.",
    ] },
    { v: '1.81.0', date: '2026-12-12', tab: 'fun', tabs: ['fun', 'fun', 'lib', 'export', 'play'], notify: true, items: [
        "A new script never replaces the old one. New script, above the video, shows what the clip has and makes another one beside it.",
        "What plays, in gen's sidebar, swaps between the new script and the old one at the same second.",
        "Every video in steamylib has a small plus: make a Beat or a Fix right there, or send it to Pro.",
        "steamyexport keeps both files now. Replacing the old one is a choice you make.",
        "Lights out: the colours around the video go dark while it plays. Move the mouse and they're back.",
    ] },
    { v: '1.80.1', date: '2026-12-12', tab: 'fun', items: [
        "A new script, also a Fix, waits for Export or Cancel before another clip, steamylib or vibe opens.",
        "Pro leaves a real pause calm, it no longer makes up strokes there.",
        "Pro finds more of the fast strokes in videos over 10 minutes. It takes longer for them.",
        "The AI view shows only in gen, once the script is finished.",
        "A folder in steamyexport asks where to put the clip and its script, and remembers it.",
    ] },
    { v: '1.80.0', date: '2026-12-12', tab: 'lib', items: [
        "A safeguard for deleting: steamytoy looks again after every delete and tells you if something is still in use.",
        "Deleted scripts stay deleted, also after a restart, and steamylib no longer lists scripts whose files are gone.",
    ] },
    { v: '1.79.0', date: '2026-12-12', tab: 'fun', items: [
        "Steam rises in gen's player while Pro makes a script, thicker the further it is.",
        "The whole window takes the colour of what's being made: gold for Pro, violet for Beat.",
    ] },
    { v: '1.78.0', date: '2026-12-12', tab: 'play', notify: true,
      head: { pic: 'vibe', title: 'vibe: ', hi: 'just watch', text: "Your videos big, steamylib right beside them, with or without a script. Making scripts stays in gen.", tag: 'NEW TAB', tab: 'play', hide: [0] }, items: [
        "The vibe tab: your video and steamylib side by side, with or without a script.",
        "Make a script, or change it in gen, sits beside the clip's name. Back to vibe is one click: same clip, same second.",
        "A draft plays in vibe too, so you can feel it before you export.",
        "The script line starts hidden in vibe. Script hidden or H shows it at any moment, and vibe remembers it.",
        "In a small window steamylib folds away by itself; its button or B brings it back.",
        "The tabs: home · lib · vibe · gen · edit · export · 4k.",
    ] },
    { v: '1.77.0', date: '2026-12-12', tab: 'fun', items: [
        "Fix ends like Beat and Pro now: Cancel, Edit it and Export sit under its sidebar.",
        "Fix folds everything it has nothing to fix for into one row. A click opens it.",
        "Calmer: only Export is filled, the long text about Balance opens on a click, and Rest, I'm close, Finish and Treats show up with the script.",
        "steamyhome: only Play shines, and the patterns moved up right under your toys.",
        "Classic is called Beat everywhere, and steamytoy opens on steamyhome if you never picked a start tab.",
    ] },
    { v: '1.76.4', date: '2026-12-12', tab: 'fun', items: [
        "Delete and Cancel really delete now: the script is gone for good, and what the AI saw in the video too.",
        "A deleted script doesn't come back when the video opens again, and Delete both deletes both.",
    ] },
    { v: '1.76.3', date: '2026-12-12', tab: 'fun', items: [
        "Censored mode keeps the video covered while a script is made. It only got darker then.",
        "Your very first Pro script starts by itself after Who turns you on?",
        "Fix and steamyedit's Save as… carry on the name, licence and links of the original scripter.",
        "With a stroker, the line under your toy's name glides along instead of jumping.",
    ] },
    { v: '1.76.2', date: '2026-12-12', tab: 'home', items: [
        "The pictures of your videos are sharp now and have each clip's own shape, no more black bars. The old ones are made again in the background while no video plays.",
        "steamyhome's wall lays itself out by those shapes, so hardly anything is cut off.",
    ] },
    { v: '1.76.1', date: '2026-12-12', tab: 'fun', items: [
        "Making a steamyscript again always replaces the old one now (Keep both is gone). The old one is in deleted steamyscripts, you can get it back.",
    ] },
    { v: '1.76.0', date: '2026-12-12', tab: 'fun', notify: true,
      head: { pic: 'fix', title: 'Fix feels ', hi: 'the stroke', text: "Stroker funscripts on your vibrator: a hard thrust hits, a slow one swells, short ones at the tip are light taps.", tag: 'FIX', tab: 'fun' }, items: [
        "Fix: each kind of stroke gets its own feel on your vibrator, instead of one hit per stroke.",
        "Held inside it hums and fades out, outside it's off, and in again after a pause you feel the tip going in.",
        "Gentle scripts stay gentle, and normal strokes leave the top free for the hard ones.",
        "Versions you saved keep their old feel. Open one in Fix and Save as a copy to compare both.",
    ] },
    { v: '1.75.0', date: '2026-12-12', tab: 'fun', notify: true,
      head: { pic: 'gentle', title: 'Deeper strokes, ', hi: 'right on the beat', text: "A stroker's strokes start down earlier now, so they go all the way and still turn on the beat. Just as gentle as before.", tag: 'STROKERS', tab: 'fun' }, items: [
        "Strokers: strokes go all the way down and still turn on the beat. No move is faster than before.",
        "It counts for Beat, Pro, Fix and funscripts played as made. Where there's no time, a stroke keeps its tip and gets shorter from the bottom.",
        "Older stroker steamyscripts offer the update. Vibrator scripts stay as they are.",
    ] },
    { v: '1.74.0', date: '2026-12-12', tab: 'export', notify: true,
      head: { title: 'Export to ', hi: 'any folder', text: "steamyexport's folder row has Change… now. And a clip with é or # in its name can get a plain one right there, with all its scripts.", tag: 'STEAMYEXPORT', tab: 'export' }, tabs: ['export', 'export', 'export', 'lib'], items: [
        "steamyexport: Change… on the folder row. Export writes wherever you pick.",
        "Rename clip + script… in the name notice: a plain name for the clip and everything that belongs to it. Undo takes it back.",
        "An exported draft stays in the list, greyed, with exported just now.",
        "steamylib: a small white 4k mark in the tile's top right corner. Point at the tile to switch between original and 4k.",
    ] },
    { v: '1.73.0', date: '2026-12-12', tab: 'fun', notify: true,
      head: { title: 'Click a part to ', hi: 'flip it', text: "Pro's sidebar shows your video as a strip: every part led by the music or the action. A click turns a part around. And Fix now fits a stroker funscript to your stroker.", tag: 'STEAMYGEN', tab: 'fun' }, items: [
        "Pro: This video is a strip of its parts. Click a part to flip it between the music and the action.",
        "Fix for a stroker: a stroker funscript fitted to your stroker. Gentle top speed and No sudden turns are always on.",
        "Fix's sidebar says what it follows, the music or the sex, with change next to it.",
        "Beat: Style as chips, a new Waves card, and Song parts as one card with the song's speed.",
        "While the four cards ask, the sidebar waits: Pick a kind. Its controls show up here.",
        "The 4k switch sits in the bar under the video now, in steamyedit too. Fun has a Strength slider.",
    ] },
    { v: '1.72.0', date: '2026-12-12', tab: 'home', notify: true,
      head: { pic: 'home', title: 'Watch your toy on ', hi: 'steamyhome', text: 'A ring with a live number for a vibrator, a tall track for a stroker. Sound and Keys play right in the column, and a click on a toy shows its profile.', tag: 'STEAMYHOME', tab: 'home' }, items: [
        "steamyhome shows your toy moving: a ring with its strength as a live number, or a stroker's track with its ring.",
        "New in this toy's profile: Ramp-up for a vibrator, Invert the stroke for a stroker. A stroker's range is one track with two handles.",
        "Click a toy in my toys and its profile shows above, also when it's off.",
        "Sound and Keys play right on steamyhome, next to Patterns.",
        "While steamytoy looks for toys: a turning ring and stop looking.",
    ] },
    { v: '1.71.0', date: '2026-12-12', tab: 'fun', notify: true,
      head: { title: 'One slim column in ', hi: 'steamygen', text: 'No more sub-tabs: the kind on top, the cards that shape the waves open, the rest folded to one line. And Play to check plays right in steamyexport.', tag: 'STEAMYGEN', tab: 'fun' },
      tabs: ['fun', 'fun', 'export', 'home', 'lib'], items: [
        "steamygen's sidebar is one slim column: the kind on top, the cards that shape the waves open, everything else folded to one line.",
        "Another kind, above the video, brings the four cards back. Pro's first step also asks what happens in the clip.",
        "Play to check plays the draft right in steamyexport, with your toy.",
        "Change your toy's profile and play patterns right on steamyhome.",
        "Point at a 4k mark in steamylib to switch that clip between original and 4k.",
    ] },
    { v: '1.70.0', date: '2026-12-11', tab: 'home', notify: true,
      head: { pic: 'home', title: 'Your toy lives on ', hi: 'steamyhome', text: 'steamyhome’s left column is your toy now: its profile, all your toys and play without a video. The tabs are short: home · lib · 4k · gen · edit · export.', tag: 'NEW HOME', tab: 'home' }, items: [
        "steamyvibe moved into steamyhome: your toy, this toy's profile, my toys and play without a video sit in its left column.",
        "Short tab labels in the order you'd go: 00 home · 01 lib · 02 4k · 03 gen · 04 edit · 05 export.",
        "The 4k switch under the video is remembered for each clip.",
    ] },
    { v: '1.69.0', date: '2026-12-11', tab: 'fun', notify: true,
      head: { pic: 'cards', title: 'Four ways to a script, ', hi: 'right on the video', text: 'A clip without a script shows four cards: Fun plays its funscript, Fix fits it to your toy, Beat writes one from the music, Pro lets the AI watch.', tag: 'STEAMYGEN', tab: 'fun' }, items: [
        "A clip without a script shows four cards on the video: Fun, Fix, Beat and Pro, each with what it does and how long it takes.",
        "Fix asks whether the script follows the music or the sex; Pro asks what kind of clip it is and starts from there.",
        "A draft you just made has Cancel · Edit it · Export → under the sidebar, and steamylib waits until it's exported or cancelled.",
        "New steamyjoiscripts aren't made any more – the ones you have still play.",
    ] },
    { v: '1.68.0', date: '2026-12-11', tab: 'export', notify: true,
      head: { pic: 'export', title: 'Your scripts wait in ', hi: 'steamyexport', text: 'A script you make is a draft first: it plays, you shape it, and when it feels right Export puts it beside the video under the name every player finds.', tag: 'NEW TAB', tab: 'export' }, items: [
        "A new tab, 06 steamyexport: every script you make waits there as a draft until you export it – nothing lands in your video folders by itself any more.",
        "Export writes the names every player finds: Clip.funscript for strokers, Clip.vib.funscript for vibrators. Or a folder with the clip, or a zip to pass on.",
        "A file already there is never written over without asking: keep both, replace it (the old one goes to the recycle bin) or skip.",
        "steamytoy's mark always stays inside an exported script, with a short hint for sharing on EroScripts.",
    ] },
    { v: '1.66.23', date: '2026-12-11', tab: 'fun', items: [
        "A stroker's line shows under the video again, also with the script line switched off.",
    ] },
    { v: '1.66.22', date: '2026-12-11', tab: 'vibe', items: [
        "Strokers move more gently: a safe top speed, no sudden turns, and a little room at both ends.",
    ] },
    { v: '1.66.21', date: '2026-12-11', tab: 'fun', items: [
        "A video keeps the feel you gave it when you come back to it.",
    ] },
    { v: '1.66.20', date: '2026-12-08', tab: 'edit', items: [
        "steamyedit saves a steamyfixscript again.",
    ] },
    { v: '1.66.19', date: '2026-12-08', tab: 'lib', items: [
        "Videos you fixed show steamyfixscript in steamylib again.",
    ] },
    { v: '1.66.18', date: '2026-12-08', tab: 'fun', items: [
        "A video with several handmade scripts (.vib, .vib2 …) shows each as its own row, saying what it's made for. Your pick is remembered.",
    ] },
    { v: '1.66.17', date: '2026-12-08', tab: 'fun', items: [
        "Fix goes one way for now: stroker funscripts, made to fit your vibrator. Fixes for strokers come later.",
        "The Funscript row after Fix plays the funscript again.",
    ] },
    { v: '1.66.16', date: '2026-12-08', tab: 'fun', items: [
        "A hand-edited copy shows Edit it in steamyedit right where the sliders were.",
    ] },
    { v: '1.66.15', date: '2026-12-08', tab: 'fun', items: [
        "A copy you edited by hand isn't changed by steamygen's settings. Tune the original plays the one it came from.",
    ] },
    { v: '1.66.14', date: '2026-12-08', tab: 'fun', items: [
        "A kept copy that plays is updated in place, no more new copies with every change.",
        "steamygen's script list says which copy plays.",
    ] },
    { v: '1.66.13', date: '2026-12-08', tab: 'edit', items: [
        "steamyedit's bar shows Not saved or Saved, and the logo lights up once when your edit is saved.",
    ] },
    { v: '1.66.12', date: '2026-12-08', tab: 'edit', items: [
        "An edited steamyscript is saved as a copy next to it and plays from then on. The video's funscript stays as it is.",
    ] },
    { v: '1.66.11', date: '2026-12-08', tab: 'edit', items: [
        "steamyedit starts from the script steamygen plays.",
    ] },
    { v: '1.66.10', date: '2026-12-08', tab: 'fun', items: [
        "Make in steamygen's script list works on a video that plays its funscript.",
    ] },
    { v: '1.66.9', date: '2026-12-08', tab: 'edit', items: [
        "A steamyscript you edit and save into the video's funscript is what steamygen plays from then on.",
        "Picking a script after Fix sticks.",
    ] },
    { v: '1.66.8', date: '2026-12-08', tab: 'lib', items: [
        "The bar under a tile takes the colour of the script that opens, like its tag.",
    ] },
    { v: '1.66.7', date: '2026-12-08', tab: 'fun', items: [
        "A video with several scripts opens with the best one: steamyproscript, steamybeatscript, steamyfixscript, funscript. Pick another in steamygen's script list and it's kept; steamylib's tag shows it.",
    ] },
    { v: '1.66.6', date: '2026-12-08', tab: 'fun', items: [
        "A video with a funscript opens as itself, not in Fix: Fix stays with the video you used it on.",
    ] },
    { v: '1.66.5', date: '2026-12-08', tab: 'fun', items: [
        "Ctrl + D and the feedback key's picture show the mouse pointer, so you can point at what you mean.",
    ] },
    { v: '1.66.4', date: '2026-12-07', tab: 'fun', items: [
        "Handmade funscripts made for vibrators are known without .vib in their name: by what the maker wrote, or by hits that go up to half and back to 0.",
    ] },
    { v: '1.66.3', date: '2026-12-07', tab: 'fun', items: [
        "A long video whose sound steamytoy reads the slower way no longer closes steamytoy (it checks the size first, and uses FFmpeg when it's there).",
        "steamyhero is hidden for now; your projects stay.",
    ] },
    { v: '1.66.2', date: '2026-12-07', tab: 'fun', items: [
        "The timeline's bottom band now marks only real off (below 2.5 %); the guess of 15 % was wrong.",
    ] },
    { v: '1.66.1', date: '2026-12-07', tab: 'fun', items: [
        "steamygen's timeline shows where your vibrator is too weak to feel: a striped band at the bottom (Settings → Toys).",
    ] },
    { v: '1.66.0', date: '2026-12-07', tab: 'fun', items: [
        "Peaks and Lows instead of Contrast: push the strong parts up and the weak parts down, each on its own (steamygen → Toy).",
        "Fix: Slips off the beat moves parts of a funscript that land between the beats back onto the beat.",
        "Fix's timeline shows only what your toy plays; point at it to see the other version.",
    ] },
    { v: '1.65.4', date: '2026-12-07', tab: 'fun', items: [
        "Edges glows on the player's edge again; Edges' settings can put it on the picture instead.",
    ] },
    { v: '1.65.3', date: '2026-12-07', tab: 'home', items: [
        "steamytoy never opens on a screen that's switched off: then it starts in the middle of your main screen.",
    ] },
    { v: '1.65.2', date: '2026-12-07', tab: 'lib', items: [
        "No browser extras left: no picture pop-up menu, no dragging pictures out, no blue highlight, no picture-in-picture.",
    ] },
    { v: '1.65.1', date: '2026-12-07', tab: 'vibe', items: [
        "The feedback picture key can be changed, next to the censored keys (only where a feedback helper runs).",
    ] },
    { v: '1.65.0', date: '2026-12-07', tab: 'fun', items: [
        "Fix can save over its version or keep a copy: the copies are small rows under steamyfixscript in the script list, with Play and ×.",
    ] },
    { v: '1.64.0', date: '2026-12-07', tab: 'fun', items: [
        "Keep both now lets you pick: every kept copy of a script is a small row under it in steamygen's script list, with Play and ×.",
    ] },
    { v: '1.63.3', date: '2026-12-07', tab: 'fun', items: [
        "No more test switches: Song speed sets the strokes and The faster tracker are gone, so every setting you see is a finished one.",
    ] },
    { v: '1.63.2', date: '2026-12-07', tab: 'fun', items: [
        "steamytoy's log says which settings changed when a steamyscript saves itself again.",
    ] },
    { v: '1.63.1', date: '2026-12-07', tab: 'fun', items: [
        "Bump width keeps each bump one bump: small dents in steamyproscripts no longer chop it into many little ones.",
    ] },
    { v: '1.63.0', date: '2026-12-07', tab: 'fun', items: [
        "Bump width, a sideways Contrast for vibrator scripts (steamygen → Toy): every bump ends sooner and drops straight down, on the beat and as strong.",
    ] },
    { v: '1.62.2', date: '2026-12-07', tab: 'fun', items: [
        "Making a steamyproscript again uses the pose backup: the AI looks at the video again once, instead of reusing its old look.",
        "A delete really deletes: Delete all steamyscripts also deletes everything steamytoy noted about them, and checks afterwards that it's all gone.",
    ] },
    { v: '1.62.1', date: '2026-12-07', tab: 'fun', items: [
        "Settings → Playback → steamygen Pro → AI models… shows which models are here and gets the new ones.",
    ] },
    { v: '1.62.0', date: '2026-12-07', tab: 'fun', items: [
        "Pro keeps seeing the body where it used to lose it, often in 3D and animated clips: a second pose AI helps out (an optional 335 MB download in Settings → Playback → steamygen Pro → AI models…).",
    ] },
    { v: '1.61.1', date: '2026-12-07', tab: 'vibe',
      items: [
        "Easier to read: dark writing on the main buttons, clearer greys, and second buttons with a visible border.",
        "Buttons you can't press yet are plain dark, and say why where it matters.",
        "Empty pages with filled words and one word in pink; links are calm grey-white.",
    ] },
    { v: '1.60.0', date: '2026-12-07', notify: true, tab: 'lib',
      head: { title: 'steamylib', hi: 'finds things faster', text: "A new bar: search that also finds folders and offers kinds and tags while you type (Ctrl + F), the kinds as chips with their counts, all filters in one sheet with how many videos each leaves, and Sort in plain words.", tab: 'lib' },
      items: [
        "steamylib's new bar: search (Ctrl + F) with suggestions, the kinds as chips with counts, and what's switched on with ✕.",
        "All filters in one wide sheet, each choice with how many videos it leaves. Not played yet and Hidden are in there now.",
        "Sort says what it does, and the line you're on turns the order round.",
    ] },
    { v: '1.59.0', date: '2026-12-07', items: [
        "Settings → Library → steamyscripts: Delete all steamyscripts, for good. Funscripts and the ones you changed by hand stay.",
    ] },
    { v: '1.58.0', date: '2026-12-07', tab: 'fun', items: [
        "steamyjoiscript: a pussy or butthole in view hits harder and stays up while it's there; the stroker goes the whole way, faster.",
        "steamyjoiscript: many more naughty words count, and the stroker answers them too.",
    ] },
    { v: '1.57.0', date: '2026-12-07', tabs: ['fun', 'fun', 'home', 'vibe'], items: [
        "steamyjoiscript: a hand holding a toy is followed too.",
        "A JOI with only a few spoken orders still gets a steamyjoiscript: Pro leads, the hand and the naughty words go over it.",
        "steamyhome has a small box with a button to the Discord.",
        "The air pump isn't marked untested any more: it was tried with a real Lovense Max 2.",
    ] },
    { v: '1.56.4', date: '2026-12-07', tab: 'fun', items: [
        "Pro keeps a hand's strokes when the camera moves along with it, as in a POV handjob.",
    ] },
    { v: '1.56.3', date: '2026-12-06', tab: 'fun', items: [
        "Body parts the AI sees coming in together share one tag above the script, the most important first.",
        "Pro: a video with few cuts is no PMV, so Balance starts at all the action. Slaps and moans no longer count as music.",
    ] },
    { v: '1.56.2', date: '2026-12-06', tab: 'home', items: [
        "steamyhome's wall reaches the right column again, Most played is one even row, and its bottom line shows the newest news.",
    ] },
    { v: '1.56.1', date: '2026-12-06', tab: 'lib', items: [
        "The Funscript and steamyfixscript tags in steamylib have the same dark look as the steamyscripts, in their own colour.",
    ] },
    { v: '1.56.0', date: '2026-12-06', notify: true, tab: 'hero',
      head: { title: 'See the video', hi: 'while you fix the beat', text: "steamyhero shows a small picture of the round's video next to its beats, playing along with the song, so you see where each beat lands while you fix or tap it.", hide: [0] },
      tabs: ['hero', null], items: [
        "A small video next to the beats in steamyhero, in step with the song. Click it to make it bigger or smaller.",
        "What's new looks like this now: the biggest news on top, one line per change with its tab.",
    ] },
    { v: '1.55.0', date: '2026-12-06', notify: true, tab: 'hero',
      head: { title: 'Pick your songs', hi: 'from steamylib', text: "steamyhero takes its songs from steamylib now: click or drag one in the small list on the left. Each round takes its beats and its colour from the song's own script." },
      items: [
        "steamyhero takes its songs from steamylib: click or drag a song in the small list on the left, or right-click in steamylib → Add to steamyhero.",
        "Each round gets its beats and its colour from the song's own script made in steamygen.",
    ] },
    { v: '1.54.0', date: '2026-12-06', notify: true, tab: 'fun', links: { 1: ['Update them →', 'fun'] }, items: [
        "Classic hears soft beats: songs without a hard kick get a beat now, and tempo changes in PMVs are followed better.",
        "Older steamybeatscripts can be updated in seconds to get it.",
    ] },
    { v: '1.53.0', date: '2026-12-06', notify: true, tab: 'hero',
      head: { title: 'Make your own', hi: 'Cock Hero', tag: 'NEW TAB', text: 'Your songs become rounds and steamyhero finds their beat. Fix the beat by hand or tap it with Space, add breaks and words. It saves by itself.' },
      items: [
        "New tab 06 steamyhero (experimental): make your own Cock Hero. Step 1: your songs become rounds and steamyhero finds their beat.",
        "Fix the beat by hand, tap it with Space while the song plays, add breaks and words. Everything saves by itself.",
    ] },
    { v: '1.52.1', date: '2026-12-06', items: [
        "Soften the colours also calms the lines under the videos and the other script marks.",
    ] },
    { v: '1.52.0', date: '2026-12-06', items: [
        "Classic's steamybeatscripts are Ultraviolet now.",
        "Settings → Playback: keep steamytoy's own colours whatever plays, and soften the colours with a slider.",
    ] },
    { v: '1.51.1', date: '2026-12-06', items: [
        "Your toy connects: steamyvibe's heart says ON for a second.",
    ] },
    { v: '1.51.0', date: '2026-12-06', items: [
        "New colours: steamytoy's own pink and cyan when nothing plays, and Classic's steamybeatscripts are Acid, a bright yellow-green.",
    ] },
    { v: '1.50.3', date: '2026-12-06', items: [
        "Fullscreen fills the screen again while a steamyfixscript plays.",
    ] },
    { v: '1.50.2', date: '2026-12-06', items: [
        "steamyvibe's circle leaves a soft afterglow when the strength drops, like the stroker's trail.",
    ] },
    { v: '1.50.1', date: '2026-12-06', items: [
        "steamyvibe for strokers looks like the design: a glowing track with a bright ring. Sound mode keeps the glow, and Searching… is readable again.",
    ] },
    { v: '1.50.0', date: '2026-12-06', items: [
        "steamyvibe is new: a glowing circle in the middle pulses as strong as your vibrator runs; a stroker gets a track with a ring that moves with it.",
        "Limits, triggers and the session timer open from three small buttons, the patterns are one row at the bottom, and the editor opens above them.",
    ] },
    { v: '1.49.0', date: '2026-12-06', items: [
        "steamyhome is new: a wall of your favourites with Tonight's pick, and your most played videos in a row. Every picture keeps its shape.",
        "What's new is one line at the bottom of steamyhome now; Everything new, Keys and Known issues open from there.",
        "Show me opens your last video when a button needs one, and an upscaled copy stays with its renamed original.",
    ] },
    { v: '1.48.0', date: '2026-12-06', items: [
        "Fix shows the same list for every video: every check in three groups, the ones it didn't find in grey. Click a line to read what it does.",
    ] },
    { v: '1.47.2', date: '2026-12-06', items: [
        "Fix's early / late switch says plainly what on and off do, and the check no longer calls a script a whole beat late.",
    ] },
    { v: '1.47.1', date: '2026-12-06', items: [
        "Fix fills skipped beats: where a funscript leaves out a beat or two in the middle of the music, a hit like its neighbours goes in (with a switch).",
    ] },
    { v: '1.47.0', date: '2026-12-06', items: [
        "steamygen's sidebar starts with one list of this video's scripts: what's there, what plays, and Make for the ones that aren't made yet. Click a row to play it and see its settings.",
    ] },
    { v: '1.46.3', date: '2026-12-06', items: [
        "Every steamyfixscript shows mint in steamylib and while it plays, also the ones kept in steamytoy's own folder.",
    ] },
    { v: '1.46.2', date: '2026-12-06', items: [
        "A steamyfixscript takes your Toy feel settings, and in Fix the Toy feel card sits right in the sidebar. A fitted funscript shows mint in steamylib and steamygen.",
    ] },
    { v: '1.46.1', date: '2026-12-06', items: [
        "The window's buttons sit flat in the top bar.",
    ] },
    { v: '1.46.0', date: '2026-12-06', items: [
        "New names: Classic's scripts are steamybeatscripts now, and a funscript fitted by Fix is a steamyfixscript (in mint). steamytoy offers to rename your old files once, with Undo.",
    ] },
    { v: '1.45.0', date: '2026-12-06', items: [
        "steamyfix moved into steamygen: pick Fix next to Classic and Pro. It checks by itself if the funscript is early or late, and shows Before as a thin line on the script timeline.",
    ] },
    { v: '1.44.0', date: '2026-12-06', items: [
        "A calmer top bar: only the tab you're in is white, with one thin line under it. The script's kind is a small square on steamygen's tab.",
    ] },
    { v: '1.43.1', date: '2026-12-06', items: [
        "steamyfix: Check if it's early or late listens with Pro's beat AI, so soft beats count too.",
        "steamyfix: Start every funscript like this – keeps your switches and Thrust strength for the next ones.",
    ] },
    { v: '1.43.0', date: '2026-12-06', notify: true, items: [
        "steamyfix: stroker scripts on a vibrator – a new Thrust strength slider (how deep it drops between thrusts), calm scripts reach full strength, and long even stretches drift slowly so they don't numb.",
        "The window's × works with every popup open, also What's new.",
    ] },
    { v: '1.42.0', date: '2026-12-06', notify: true, items: [
        "Quick hits: a new choice, After a hit – Punchy (new, the default) keeps the short pauses between hits, Smooth fades slowly like before. In the toy settings next to the video.",
        "The script timeline keeps its height with AI view on: who leads is the wave's floor now, and what the AI saw stands on the wave.",
    ] },
    { v: '1.41.0', date: '2026-12-06', notify: true, items: [
        "Live controls while you watch: hold Z to rest, E when you're close, hold X to finish, − / = for intensity, ↑ / ↓ for a stroker's strokes. Buttons next to Treats.",
        "Stop now checks itself and tells you if the toy didn't confirm it.",
    ] },
    { v: '1.40.1', date: '2026-12-06', items: [
        "The feedback key is now F19 (Ctrl + Shift + F still works). Its pictures cover only the video and video pictures, so the words stay readable.",
    ] },
    { v: '1.40.0', date: '2026-12-06', notify: true, items: [
        "The whole app takes the colour of the script that plays: cyan a funscript, pink a steamyscript, amber Pro, red JOI. White without a script.",
    ] },
    { v: '1.39.1', date: '2026-12-06', items: [
        "Ctrl + Shift + F sends a covered picture of the window to a feedback helper on the same PC, if one is running (for testing).",
    ] },
    { v: '1.39.0', date: '2026-12-06', notify: true, items: [
        "A calmer, darker look inside the tabs: neutral blocks with plain lines, pink only on buttons and the things you pick, and the bold display font only on the wordmark.",
    ] },
    { v: '1.38.2', date: '2026-12-05', items: [
        "Fixed: switching on the air pump of a Lovense Max froze steamytoy.",
    ] },
    { v: '1.38.1', date: '2026-12-05', items: [
        "Pro has a test switch in How it's made: Song speed sets the strokes. In the music's parts, slower songs get two strokes per beat and faster ones one.",
    ] },
    { v: '1.38.0', date: '2026-12-05', notify: true, items: [
        "You always see which script plays: a coloured plate after the video's name (Funscript, steamyscript, steamyproscript, steamyjoiscript, or one fitted by steamyfix), and the pill next to steamygen's tab in the same colour.",
        "A calm empty stage without a video: a violet floor under a magenta horizon, in steamygen, steamyedit and steamy4k.",
    ] },
    { v: '1.37.0', date: '2026-12-05', notify: true, items: [
        "steamygen's sidebar shows what you can click: each card is a row with a boxed arrow, it lights up in the tab's colour, and the tabs are buttons.",
        "The mini steamylib has its own sort. On the first start you can pick how big steamytoy is.",
        "When a video's own funscript plays, the sidebar has Edit it in steamyedit.",
        "Fixed: Classic stood at 99 % for a while when the sound was read already.",
    ] },
    { v: '1.36.1', date: '2026-12-05', notify: false, items: [
        "steamyfix without a video shows its real screen dimmed, with labels, and your last videos with a funscript in the middle.",
    ] },
    { v: '1.36.0', date: '2026-12-05', notify: true, items: [
        "A mini steamylib on the left of steamygen: your videos one click away. The button at the left end of the bar folds it, the one at the right end folds the sidebar.",
        "steamytoy starts on steamyvibe again (steamyhome can be picked in Settings). steamyfix comes after steamygen.",
        "steamytreats catch more reveals, and steamygen's sidebar lost its coloured left bar.",
        "Fixed: holding play, pressing Esc and letting go started the video and the toy in steamylib.",
    ] },
    { v: '1.35.0', date: '2026-12-05', notify: true, items: [
        "steamytreats: when Pro sees the pussy revealed and it stays in view, small neon hearts come in from the picture's edges. Treats, next to Helper, turns them off.",
        "Ctrl + D switches censored mode on and off, and it stays. The censored picture moved to Ctrl + Shift + D.",
        "The AI view doesn't hold the video any more: it plays at once, the boxes come in while the AI looks.",
        "The speed test tells you when Bluetooth can't keep up and hits merge into one burst.",
        "steamyfix explains itself when no video is open, the edge glow stays on the picture, and the corner labels are gone.",
    ] },
    { v: '1.34.1', date: '2026-12-05', notify: false, items: [
        "The neon frame around the video stands still now, and can be switched off in Settings → Playback.",
        "No moving line under the tabs any more.",
    ] },
    { v: '1.34.0', date: '2026-12-05', notify: false, items: [
        "Small corner labels on every live picture: what it does, ● LIVE, and the tab's number and name.",
        "A short jolt when a script is saved after it was made.",
        "The song map, the Heat lines and the AI view take their colours from one list now; they look the same.",
    ] },
    { v: '1.33.0', date: '2026-12-05', notify: true, items: [
        "A fresher look, the layout stays: numbered tabs, a neon frame around the playing video, glowing magenta lines between the panels.",
        "The top bar keeps time: a thin line under it steps on at 110 beats a minute.",
        "Popups, Settings, Stop and warnings stay plain.",
    ] },
    { v: '1.32.0', date: '2026-12-05', notify: true, items: [
        "steamygen's sidebar is short now: five tabs (Script, Shape, Toy, Timing, Video) instead of one long column.",
        "One card open at a time. steamytoy remembers your tab and your open cards.",
        "Every setting is still there, with the same name. A steamyjoiscript has four tabs.",
        "Fixed: saving your style as a preset ignored the name you typed.",
    ] },
    { v: '1.31.0', date: '2026-12-05', notify: true, items: [
        "steamyhome fills any window: what's new and the handy keys on the left, one story in the middle, your toy, the queue and the videos you stopped halfway on the right.",
        "Its pictures are real pieces of steamytoy now, moving – no more drawings.",
        "steamyvibe shows what your toy really does: the last 8 seconds, the next 4 of a pattern, your max and a level in 20 steps.",
        "steamyvibe: This session, and every way to stop the toy in one list.",
    ] },
    { v: '1.30.3', date: '2026-12-05', notify: false, items: [
        "Closing: the last zap is about twice as fast.",
    ] },
    { v: '1.30.2', date: '2026-12-05', notify: true, items: [
        "Scripts play stronger on a vibrator: quick hits stay up a moment longer, so the motor gets to full strength.",
        "New switch next to the video: Quick hits reach full strength (on). Off plays exactly as fast as the line.",
    ] },
    { v: '1.30.1', date: '2026-12-05', notify: false, items: [
        "Fixed: steamytoy didn't start when videos were waiting in What plays next.",
        "Closing glows dark now, no bright flash.",
    ] },
    { v: '1.30.0', date: '2026-12-05', notify: true, items: [
        "New first tab: steamyhome. What steamytoy can do and what's new, with moving pictures and simple steps.",
        "Show me opens the right tab and lights up the button you need.",
        "Settings → Playback → When steamytoy starts: pick steamyhome, steamylib, steamyvibe or the last tab.",
    ] },
    { v: '1.29.1', date: '2026-12-05', notify: false, items: [
        "steamygen Pro looks at several pictures at once, so it's a bit faster again. Your scripts stay the same.",
    ] },
    { v: '1.29.0', date: '2026-12-05', notify: false, items: [
        "steamygen Pro is a bit faster, and its scene words are the same every time.",
        "Settings → steamygen Pro: The faster tracker (test). Make the same video with it on and off, and feel which one is better.",
    ] },
    { v: '1.28.2', date: '2026-12-05', notify: false, items: [
        "steamyedit: Start from has the make boxes. A version that's missing goes into the queue and opens in edit when it's done.",
    ] },
    { v: '1.28.1', date: '2026-12-05', notify: false, items: [
        "Pro: slow songs with a busy picture get double time.",
        "Pro: split screens follow the music, and fast cuts don't make the script jump back and forth.",
        "Pro: a hand that strokes slowly and only a little is followed in handjobs.",
    ] },
    { v: '1.28.0', date: '2026-12-05', notify: true, items: [
        "steamyedit: Compare with puts a second script over yours, with a small table and the spots where they differ.",
        "steamyedit: ✦ Clean this part takes out tiny wiggles and strokes off the beat. The old line stays as a ghost until you keep it.",
        "steamylib: an upscaled copy from steamy4k is on its original's tile now, with a badge. The player switches between them at the same moment.",
        "Pro follows very fast action in music videos in double time.",
    ] },
    { v: '1.27.0', date: '2026-12-05', notify: true, items: [
        "steamylib can look through your videos once (with Pro set up), then filter by what's shown and jump right there: Filters → What's shown.",
        "Pro follows a hand that strokes fast much better.",
        "Pro's speed test says what slows your PC down, and how much memory was left.",
    ] },
    { v: '1.26.0', date: '2026-12-05', notify: true, items: [
        "Pro goes on where it was stopped. Close steamytoy in the middle of a long video, and the next try doesn't start from the beginning.",
        "× asks what you want: keep steamytoy running next to the clock, or close it. The – button goes to the taskbar now, like in other programs.",
        "Censored mode can follow body parts while a video plays (with Pro), so you can record the screen. Pick “Body parts” in its menu.",
    ] },
    { v: '1.25.1', date: '2026-12-05', notify: false, items: [
        "Classic finds the beat better if you have Pro set up: it uses Pro's beat finder. The switch is under “What it heard”. Scripts you have stay as they are.",
        "steamygen shows again which style a script uses.",
    ] },
    { v: '1.25.0', date: '2026-12-05', notify: true, items: [
        "New tab: steamyfix. It looks through a funscript somebody else made, shows what doesn't work on your toy, and makes a version that does.",
        "From strokers to vibrators, and from vibrators to strokers. Each fix has a switch, and you feel and see before and after.",
        "Your funscript stays as it is. The new version is a second file, and “Play the original again” is one click.",
        "Classic: “Set it for me” tries many settings in a second or two and takes the ones that fit the song best.",
        "Classic stays on the beat when a song slowly speeds up or slows down.",
        "The queue at the top: drag a video up or down to change the order.",
    ] },
    { v: '1.24.0', date: '2026-12-05', notify: true, items: [
        "Scripts have their own version now: Classic, Pro and JOI each have a number, and you see it on the tile. Old scripts can be updated with one click, also all at once.",
        "If you open a script from a very early version, steamytoy tells you what got better and offers to update it. You can always play the old one.",
        "Pro 7: scripts follow the movement more closely, and a very fast reveal gets its big moment too.",
        "New in Pro: claps and spanks. When one is heard, your toy gives a short, hard hit right there.",
        "The queue plays in order, at random, or newest or oldest script first, and the next video starts without a gap.",
        "Ctrl + D copies a censored picture of steamytoy, ready to paste.",
        "Safer: the toy has its own part of the program now, so nothing else can make it stutter or get stuck.",
        "Closing: the whole window folds up like an old TV, after a few glitches.",
    ] },
    { v: '1.23.0', date: '2026-12-04', notify: true, items: [
        "steamyvibe: your toy is in the middle now. It shakes and glows as strong as the real one, a stroker's ring moves with it, and the number says how much.",
        "The pattern editor is out of the way. “Edit this pattern” or a double-click opens it.",
        "What plays next is a small pill at the top, on every tab. Drag videos onto it, click it for the list. It's gone while nothing is queued.",
        "Make steamyscripts: one box for each kind of script, each with a switch for vibrators and strokers.",
        "The queue makes steamyjoiscripts too. Videos without orders are skipped.",
        "Play all finished videos of the queue, one after another.",
    ] },
    { v: '1.22.0', date: '2026-12-04', notify: true, items: [
        "While a script is being made, light runs around the player, with a big number and the time that's left. In steamygen, steamyedit and steamy4k.",
        "The script under the video: 100 % is a clear line now. Who leads and what the AI sees stand under the wave, so nothing covers it.",
        "A steamyjoiscript shows the strokes as you should do them, with the order as a word under them: slowly, faster, only the tip, stop.",
        "The small lines glow where it gets wild and are dark where it's calm. The colour says what it is: pink steamyscript, amber steamyproscript, red steamyjoiscript, cyan funscript.",
        "\"The bodies\" are called \"the action\" now.",
        "steamytoy closes like an old TV. If it's still making something, it asks first.",
    ] },
    { v: '1.21.0', date: '2026-12-04', notify: false, items: [
        "steamygen Pro watches a video in about a third less time. What it sees stays the same.",
        "Safer for strokers: right after a stop, a second move could be faster than your speed limit. Now the limit always counts.",
        "Calm moments end before a drop. Before, one could take most of a drop's strength.",
    ] },
    { v: '1.20.0', date: '2026-12-04', notify: true, items: [
        "Better steamyproscripts, most of all for music videos with animated clips. Pro finds each clip's own rhythm and follows it, also where it lost the bodies before.",
        "Pro knows when somebody cums: the toy goes all the way up there, in pulses that get slower.",
        "It no longer takes a face that just looks horny for cumming. That gave hits in the wrong places.",
        "Where a scene goes on for long, the bodies keep leading. Before, the music took over for moments.",
        "steamyjoiscripts: a question like \"you wanna come now?\" is only a question now. After a stop it goes on about as fast as before.",
        "Scripts you have stay as they are. Make them again to get this. That's quick: Pro has already watched the video.",
    ] },
    { v: '1.19.0', date: '2026-12-04', notify: true, items: [
        "Safer: if your toy connects while a video is playing, it waits until you press Play.",
        "Fixed: making scripts for other videos could change what your toy was playing. Now only the open video moves it.",
        "Your keys and the stop keys work while steamytoy is in front too, not only when you clicked somewhere else.",
        "The battery: a small picture next to your toy, and a note at 50, 25, 10 and 5 %.",
        "While a script is made, steamytoy's icon in the taskbar and next to the clock shows how far it is.",
        "steamylib: delete the scripts of several videos at once, see each script's version on its tile, and look for a folder by its videos.",
        "Pro's AI view calls things by their names now. You pick which tags show above the script.",
        "steamy4k asks before it adds the open video.",
        "Many small things that could go wrong are fixed, most of them found by two AIs that read all of steamytoy's code.",
    ] },
    { v: '1.18.0', date: '2026-12-03', notify: true, items: [
        "New: the steamyjoiscript, for videos where someone tells you what to do. You're not in charge.",
        "steamygen Pro listens to every word. Your toy follows the orders, the stops and when you may finish.",
        "Where a hand shows you how to stroke, your toy copies it, stroke by stroke.",
        "Four sliders: copy the hand, naughty words, teasing and finish. For vibrators and strokers.",
        "It has its own colour. Press Make a steamyjoiscript in the Pro tab. It needs one more download (1.6 GB), and English words.",
        "Fixed: making a second script right after moving a slider could stop.",
    ] },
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
