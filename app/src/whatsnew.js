// "What's new" – the short, friendly list shown in the app (the full list is CHANGELOG.md).
// Newest first. notify: true = a big update: the window opens once after updating to it.
// Small updates (notify: false) only get a short note and are listed here quietly.
// ADDING A VERSION: put it on top – same version number as tauri.conf.json.
// Texts with an apostrophe (it's) go in "double quotes". build.ps1 checks this file and stops if it's broken.
const WHATS_NEW = [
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
        "Your library with Eagle support, steamyvibe patterns and Sound mode, limits and timing per toy.",
        "New: steamyedit (experimental) – write and fix funscripts yourself: fill a picked part with a pattern or a steamyscript, or record live with the mouse. Back up your scripts first.",
        "A timing check puts a funscript on the music's beat; steamylib can check your scripts; a gamepad works as a remote (Start stops everything).",
        "Settings → Privacy & data shows everything steamytoy keeps.",
    ] },
];
