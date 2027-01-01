# steamytoy – version history

Newest first.

## 2.0.0 — 2027-01-01

- **The first public version since 1.17.0.** What changed on the way is in the entries below, the short version is in the release text.
- **New license: Apache License 2.0** (before: MIT). Still free and open source. There's a `NOTICE` file now: keep it and the license with the code when you pass it on, and say what you changed. What came out before stays under MIT.
- The list of licenses names ONNX Runtime and the other parts inside the exe, and what steamytoy changed in Buttplug.
- README and guide are written new against this version.

## 1.216.4 — 2026-12-31

- ***Hide the beat bar* moved to where Hero is.** It's a button in the player's bar now, beside *Script shown*: *Beat bar shown* or *Beat bar hidden*. One click hides the bar or shows it again, and its box is remembered. It only appears with a Hero script, and only ever counts for the video you're watching. Its ▾ has blur or black, and moves the box. It's gone from *video tools*.

## 1.216.3 — 2026-12-31

- Fixed: with *repeat* on, a long script made steamytoy very laggy whenever the script line was shown. The longer the script, the worse it got. It runs smoothly now, however long the script is, for every kind of script and on every tab.
- *edit* has much less to do while a long script plays.

## 1.216.2 — 2026-12-31

- Fixed: Hero's red strip and the section blocks lay over the small picture above the time line. Nothing covers it any more, on any tab and in fullscreen.

## 1.216.1 — 2026-12-31

- Fixed: take a folder out of the library right after another change, and its videos could stay until the next *Look again*.
- Fixed: on some starts the app lock, the censored mode's eye and a few other buttons did nothing until you started steamytoy again.

## 1.216.0 — 2026-12-31

- **Treats are gone, the hearts stay.** *Hearts* is one of steamyhelper's effects now (*Effects › At the sides*), with its own strength and size. The button *Treats*, its page and its place in the styles are gone. A style that had treats on has the hearts in its helper.
- **A new *steamy* style for Beat:** thinner hits, soft edges, *Glitch* on the hardest hits, and the hearts.
- **Pick another style and the helper changes too.** The helper of the style before stayed on, even with *Balanced*, which has none. One you put on yourself still stays.
- **The stronger hit wins.** When two hits are too close together for a motor, the clearly stronger one plays now. Before it was always the first, so a full hit right after a weak one got lost.
- **STEAMING glitches in and out.** The number in the middle arrives with a glitch while a script is made, and leaves with one.
- Fixed: an empty spot beside *Helper* while a script is made.

## 1.215.1 — 2026-12-30

- **Hero has its own heatmap.** Only one thing counts there: the closer the dots hit together, the higher and brighter the line. How strong each hit is doesn't matter. The library's tiles and the share card show the same.

## 1.215.0 — 2026-12-30

- **The heatmap shows you where the crazy parts are.** The line under the video looks for the moments where a script suddenly gets much harder and stays there, and lights up every one of them. The craziest one is the brightest, with a sharp edge where it starts, so you can click right before it.
- **Breaks are empty.** When the toy does nothing for more than 2 seconds, the line has a hole there. The white stripes over long pauses are gone.
- What you've already watched stays readable on the line: only a little darker, not nearly black.
- **No more white.** Hills in the script's own colour, from dark to bright: the higher and brighter, the harder. The library's tiles and the share card show the same, and a tile's preview starts at the craziest part.

## 1.214.2 — 2026-12-30

- **The other toy's line in vibe too.** *Stroker line* / *Vibrator line* is there while you watch, not only in gen. If the script is hidden, one press opens it.
- On a wide window, *Script shown* and *Sound* no longer float in the middle: they stand beside the volume, and nothing jumps when *Rest*, *I'm close* and *Finish* come.

## 1.214.1 — 2026-12-30

- **Made a script for both toys? See them together.** A new button under the video in gen, *Stroker line* or *Vibrator line*, lays the other toy's script over the one you see, as a thin blue line. It's only to look at: what plays stays the same.

## 1.214.0 — 2026-12-30

- **A new heatmap: easy, hard, brutal.** The line under the video has three steps now. Easy is low and dim, hard is in the script's colour, brutal is full height and white. A rest is just a thin line.
- **White means the same in every video.** Until now every script had its own white, even a soft one. Now the limits are the same for all of them, so you see on the library's tiles which video is the wild one. A soft script can have no white at all.
- Point at the line and it says which step it is. The share card shows the same three steps.
- **Setting up Hero: the help stands still.** Nothing follows the ring and the triangle any more. The steps stand big in the sidebar, and the one that's next glows.

## 1.213.1 — 2026-12-30

- **Hero no longer loses dots where the picture moves a lot behind a see-through beat bar.** For a few seconds it could follow the picture instead of the dots, and that part stayed empty. Hero is v14 now: press *Update* on a Hero with such a hole.
- **More help on the video while you set up Hero.** Point, scroll until the ring covers the whole shape, drag: each step says what to do and what it's for.
- **Fixed: the window went dark and bright again and again while Hero reads.** It stays as it is now.

## 1.213.0 — 2026-12-30

- **A script's file says what it is.** `Clip - Beat v41 - vibrator.steamyscript`: the clip, which version made it, and the toy it's for. No more *(2)*. A second one of the same kind is *take 2*, or gets a name you give it. The first line inside the file says the same in plain words.
- **The scripts you have can get the new names too.** steamytoy shows you every old and new name first and asks once. A copy of each file is kept, and *Undo* in *Settings → Scripts* puts the old names back.
- **Old versions stay.** *Update* and a moved slider used to write over the version before. Now a change to an older script is a new file beside it, and the old one stays as it was.
- **The name is the button.** Beside the clip's name it says *Beat v41*. Click it for every script of this clip, newest first. *▶ play* only compares, at the same second. *Go back to this one* makes it the one that plays and exports. In fullscreen it's at the top left when you move the mouse. The button beside the time is gone, `V` still plays the next one.
- *Rename…* in that list puts your name into the file name as well.
- **Funscripts keep their names**, `Clip.funscript` and `Clip.vib.funscript`, because other players look for exactly those.

## 1.212.1 — 2026-12-30

- **Fixed: updating a video with two scripts made only one of them new.** With a Beat for a vibrator and one for a stroker, only the stroker's was updated, and the queue said *done*. Now both are, and the row says for which toys. If you updated several videos at once in the library, press *Update* on them once more.
- Stopping the queue between the two keeps the video waiting for the other one.

## 1.212.0 — 2026-12-29

- **Beat: rolls, built from scratch.** A new part of Beat listens for rolls and nothing else. It hears every drum on its own, finds where the hits get faster and faster, and follows them to the drop at the speed you hear. Before, many rolls were missing or only half as fast.
- **A roll keeps its shape.** It climbs towards the drop, a clap stands out over the hats beside it, and a roll that's too quick for a toy runs at the toy's top speed instead of far below it.
- When in doubt it rolls: here and there a wild part gets a few extra hits. *Faster where the music is* in *What Beat adds* switches all of them off.
- The rest of Beat is as it was. Beats you have stay as they are until you press *Update to the newest Beat*. The sound of a video is read once more for it.

## 1.211.0 — 2026-12-29

- **Beat: a roll on the toy is the roll you hear.** Beat used to lay an even row of hits over the place where it heard one, often too long. Now it follows the sound from hit to hit, starts with the first one and ends with the last. Short or long, slow or fast. Beats you have stay as they are until you press *Update to the newest Beat*.
- **The heat line: white is where it gets wildest.** Before, white only said *many hits a second*. For a vibrator it goes by how strong and how often now, for a stroker by how fast it moves, and each video has its own white, so you see its best parts at a glance. The colours are the same.
- **A small picture over the time line.** Move the mouse along the bar under the video and see that moment before you jump. It is covered in censored mode.
- **Hide the beat bar** (*video tools* in the top bar): drag a box over a Cock Hero's bar and it's blurred or black, in this video only. Hero still reads it, your file stays as it is. *Show the bar again* takes it away.
- **More sliders go both ways.** *Bump width* makes hits shorter too. *Stronger over the video* can start strong and end calm, in Beat and in Fix. *Accents* can lift the beats between instead of beat 1. Your scripts and styles stay as they were.

## 1.210.0 — 2026-12-29

- **One window for every export.** The big export page is gone. The popup under *Export* has two sides: *This clip*, and *Drafts* with every script that waits. Tick some and export them together, look at one, or throw some away.
- **Fixed: exporting both scripts could leave one behind.** The second one was written seconds after the first, and closing steamytoy in between lost its turn. Now both go out right after each other, and closing waits until they're written.
- **Beat: a hit lets go when its sound does.** Every hit used to fade out equally slowly. Now Beat measures how long each bass hit rings: a short kick ends short, a long bass stays. You feel the pause after it. Beats you have stay as they are until you press *Update to the newest Beat*.
- **Sliders that go both ways.** *Peaks* and *Lows* have their start in the middle: to the left the strong parts get softer and the weak ones stronger. *Quiet below* is called *Cut off* now: to the right it silences what's weak, as before, to the left it cuts off the top. Your settings and styles stay as they were.
- **Fixed: the script line stuttered when the lights went out** a moment after Play.
- **The ＋ list opens at once** and shows each script's version, and the version a new one would get. The newest version says *newest*, everywhere.
- **The first start tells you to charge your toy first.** A nearly empty toy is a weak one.
- The script line's zoom says what it means: *shows 5.5 s*.

## 1.209.1 — 2026-12-29

- **Beat keeps the beat when a song changes its tempo.** Beats that went missing around the change are back.
- **You feel a bass that plays beside the beat.** Where it comes every three quarters of a beat, the toy hits with the bass, and the beats in between are a light pulse.
- Beats you have stay as they are until you press *Update to the newest Beat*.

## 1.209.0 — 2026-12-29

- **Beat hears sounds that get faster and faster.** When a sound speeds up before a drop, the toy speeds up with it, up to 8 hits a second, each one stronger than the last. Then a short breath, and the drop. An ordinary hi-hat doesn't count.
- **A drop stays strong when the video shows little.** In drops and build-ups the picture only makes hits stronger now, never weaker. In calm parts it still softens them.
- **More hits in busy drops:** where a melody or a voice plays twice a beat, Beat adds a smaller hit in between.
- Beats you have stay as they are until you press *Update to the newest Beat*. The faster hits have their switch in *What Beat adds*: *Faster where the music is*.

## 1.208.1 — 2026-12-29

- **The heat line has steamytoy's own colours again.** Every script is drawn in its own colour, from dark to white-hot, under the video, in the library and on the share card. What stays from 1.208.0: one scale for every script, exact edges, and bars as high as the script goes.

## 1.208.0 — 2026-12-29

- **A new heat line, in colour.** Under the video and on every tile in the library: blue is slow, green easy, yellow is a good beat, red is fast and violet is wild. It is one scale for every script, so the same beat has the same colour in every video, and you see where the wild spots begin and end. Under the video the line is also as high as the script goes. The share card uses the same colours.
- **A new built-in style for Beat: steamy.** All of it: full range, twice the hits, fat hits, real breaks, with edges, flash and treats on the video. It takes the place of *Steamy Mode*.
- **The version is always there.** While a script is made, gen's sidebar says which version it will be, like *steamybeatscript v36*.
- **Fixed: making a new Beat stood at 0 %** and then jumped, when steamytoy had already watched the video before 1.207.0. Now it counts up from the start.
- **Fixed: the sound seemed doubled.** The sync test pauses the video before it ticks. *Click on the beat* lands exactly on the beat and switches itself off with another video or another tab.
- The first-start tour no longer asks about the neon frame. The switch is still in *Settings*.

## 1.207.0 — 2026-12-29

- **Beat: you feel the cuts.** Every cut in the picture is a hit now. A cut close to a beat shares one hit with it, a cut between two beats gets its own, and no beat of the song goes missing for it.
- **Fast cuts go wild.** Beat overlooked about half of the cuts that come faster than five a second. Now it sees them all and hits along, up to 8 separate hits a second on toys that can follow (*Fast* sending). A stroker only gets the ones it has room for; its top speed is the same as before.
- **The end follows the song.** Beat no longer climbs to full power in the last seconds because the video is nearly over. *Save it for the end* is gone from *What Beat adds*; Hero keeps it.
- Beats you have stay as they are until you press *Update to the newest Beat*. It looks at the video once more for the fast cuts.

## 1.206.2 — 2026-12-29

- **Hero's dark red screen blurs the video behind it** while it covers the picture and while Hero reads.
- **Fixed: the × could stick out of the window.** In narrower windows, with a script playing, an update, a playlist and a lost toy all in the top bar at once, *Export*'s long words pushed the window's buttons out. Now those words get shorter instead.

## 1.206.1 — 2026-12-29

- **The ＋ stands at the bottom left on every video**, beside Play and ⋯. Before, only the smallest videos had it there. The script icons start in the top corner now, so more of them fit.
- **The new vibrator and stroker pictures are everywhere:** on the buttons in gen, in the ＋'s list, in *Make steamyscripts*, in edit, on home, and in *Settings → Toys*.
- The *4K* mark stands beside the stars.

## 1.206.0 — 2026-12-29

- **Script icons that say what they are.** Every script on a video is one small tag with two pictures now. The first says where it comes from: points on a line are a Funscript, notes are Beat, a ring with dots is Hero, a wrench is Fix. The second says which toy it's for: a vibrator that buzzes, or a stroker that goes up and down.
- **The one that plays** is filled and has a small ▶. A **draft** is dashed and says *draft*; one click opens it in gen. A finished script says nothing any more.
- **☰ on small videos.** When the scripts don't fit under each other, you see the one that plays and a ☰ with the number. It opens a list with all of them.
- On the smallest videos the **＋** stands at the bottom left, beside Play.
- **The same pictures everywhere:** the buttons over the library, the script button in the player, edit's cards and *Make steamyscripts*. *Settings → Scripts* explains them.
- **Fixed:** the *4K* mark lay on a script's mark. It has its own place now.

## 1.205.1 — 2026-12-28

- **Fixed: the first-start tour in small windows and at 125 to 200 %.** On *What you can do* the last line of some words was cut off, the last step slipped out of the list, and *Timing & speed* scrolled sideways.
- **Fixed: the app lock's password window at 175 and 200 %.** In a small window its buttons lay under the edge. Now it scrolls, and they stay in view.

## 1.205.0 — 2026-12-28

- **What you can do, in the first-start tour.** A new page before *Ready* shows twelve things steamytoy can do, each with a little moving picture and one line. Point at one and its place lights up in the bar at the top. *Settings → About* opens the tour again.

## 1.204.2 — 2026-12-28

- **vibe says when a script is for the other toy.** A clip that only has a stroker script plays on your vibrator too, but nothing told you. Now a line under *Your toy* says so, with *Make one for my vibrator →*.

## 1.204.1 — 2026-12-28

- **Fixed: *The mix* locked library and vibe.** Moving *Music* or *Action* in vibe made an exported script count as a new one: both tabs were locked, and it wanted to be exported again. Now it stays exported, and the mix is still kept in the script.

## 1.204.0 — 2026-12-28

- **Your own styles for Fix.** The *Style* section stands on top of Fix's sidebar now, with its own list, like Beat's and Hero's. Set a script the way you like it, *Save as new…*, and put it on any other funscript with one click.
- **What a Fix style keeps:** Fix's switches, *Thrust strength*, all its sliders and how your toy plays it. The helper and the treats too, if you tick them. *Move the whole line* stays with its script.
- **★** on a style: new Fix videos start with it, also in the queue. It takes over from *Start every funscript like this*, and the other way round.
- **Changed** and ↶ compare with the style you're in.

## 1.203.0 — 2026-12-28

- **Fix has real sliders now.** Beat's settings that don't need the music work in Fix too: *Range*, *Dynamics*, *Hit shape* (all ten and the ones you drew), *How thick each hit is*, *Stronger over the video*, *A calm moment*, *Variety* and *Move the whole line*.
- **Two more:** *Soft start*, and *How busy*, from every stroke to only the big ones.
- They're saved with the script. If you touch none of them, Fix feels exactly as before.
- **You see them right away:** *How strong* and *Each hit* stand open in Fix until you close them.
- **Changed** and the way back ↶ work in Fix, too.

## 1.202.0 — 2026-12-28

- **Fix hits again.** Every stroke in is one strong hit, the further and faster the stronger, and your toy lets go between two. That's how Fix felt before 1.76.0. Since then it hardly dropped between the strokes, so slower scenes felt like one long wobble.
- **A calm script reaches full strength again.** *A calm script* in Fix turns that off.
- **Fixed: a script that never goes all the way in** gets its hits on the stroke in, not on the stroke out.
- A Fix you made before stays as it is. Open it in Fix to get the strong hits, and keep both if you like.
- **Export is readable:** dark words on the bright button.

## 1.201.0 — 2026-12-28

- **Fix does one thing: a stroker's funscript becomes vibration.** It makes nothing for strokers any more, and a funscript made for vibrators isn't offered Fix. That goes for gen's cards, the ＋ on a video, the right-click menu, the drag fields, the queue, the library's filter and vibe.
- **Fix only reads the funscript.** It no longer listens to the music or moves hits onto its beat, so *A bit early or late*, *Slips off the beat* and *Skipped beats* are gone. That works for every video, also one without music.
- How the strokes feel hasn't changed. Scripts Fix made before stay, also the ones for strokers: they play, edit and export.
- Your stroker stays still because a script is for vibrators? The button beside the video makes a Beat for your stroker.

## 1.200.1 — 2026-12-28

- **steamytoy tries your toy again.** When a toy was found but its connection failed, steamytoy left it alone for the rest of the search and then said *No toy found*. Now it tries up to three more times by itself, and tells you that your toy is there but didn't connect.

## 1.200.0 — 2026-12-28

- **A new look without a video.** vibe, gen, edit, upscale and export had an old neon grid while no video was open. Now dots of light drift far back in the dark. They stand still with Windows' *Animation effects* off.
- **They help you on.** vibe offers the clip you stopped halfway, gen the clip you watched last that has no script yet, edit your newest draft. With an empty library the button adds your folder.

## 1.199.1 — 2026-12-28

- **White in the bar means wild.** The bar under the video used to paint the strongest bits of every script white, even when the beat stayed the same. Now it compares each moment with what's usual in that script, by how strong the hits are and how fast they come. White is only where it really gets wilder, and an even script stays even. The lines on the library's tiles and on the share card go the same way.
- **Picked is picked.** Choose Beat, Hero or Fix on a clip in the library and gen goes straight to it. Before, the four cards came up again for a second or two.

## 1.199.0 — 2026-12-28

- **Beat's strong hits land on the cuts.** Hits sit on the music, but many videos aren't cut exactly on it, so a drop could hit a moment before or after the picture changed. Now a hit close to a cut goes right onto it, the first hit of a drop first of all. The hits between stay on the music. For vibrators and strokers.
- **Softer cuts count too.** Beat looks at what's normal around each moment, so it also finds cuts between two similar pictures.
- *Update to the newest Beat* brings both to your older scripts. *Feel the cuts* at 0 leaves every hit on the music.
- **A new look for censored mode: *Silk*.** Two bands of light drift through a field of dots, over the video, the library and home. It takes the colour of the script, and nothing of the picture shows through. With fewer animations it stands still.
- **Home is censored like the rest:** its pictures get the look you picked, not coloured boxes.
- **A draft you throw away leaves its picture in the library at once,** not after a few seconds.

## 1.198.2 — 2026-12-27

- **Beat for a stroker, made new.** Before, it often shook near the top and stopped halfway on the strong hits. Now every hit is one stroke that ends all the way in, right on its moment, on the same hits a vibrator gets: drops, reveals, build-ups and the big finish. A strong hit goes further out first, a soft one stays small and slower.
- **No rush.** Hits with no time for a real stroke between them are left out, the stronger one stays. Only the strongest go as fast as the stroker guard allows. *Fast songs* › *Every beat, shorter* keeps the close ones as short strokes.
- **Your settings do the same on both toys:** *2×*, *Fills*, *Detail*, *What Beat adds* and the three patterns.
- **Older stroker Beats can be updated.** *Update to the newest Beat* on top of gen's sidebar, or *Filters* › *Can be updated* in the library. They keep their settings. The new ones go deeper than the old, so start slow.
- **Fix:** a vibrator's funscript for your stroker gets the same clean strokes. A funscript made for strokers stays as its maker drew it.

## 1.198.1 — 2026-12-27

- **Beat: the strong hit for a reveal comes on time.** Now and then it came before there was anything to see, once in a while by seconds. It waits until it really shows, then takes the nearest beat. Make a Beat again to get it; your older ones stay as they are.
- **Throw away takes both drafts.** A script made for both toys is two drafts, and only the one that played was thrown away. Now both go together, and *Undo* brings both back. One you exported already stays, and if the second is still being made, it stops.
- **Glow is on from the start.** The light in the video's own colours beside an upright or a very wide video. If you picked *Black*, it stays black: *Helper* › *Backdrop*.

## 1.198.0 — 2026-12-27

- **Draw your own hit shape.** Under the ten shapes stands *Draw your own*: press and drag from left to right, and that line is one hit. Move its points, add some, pull one out, or start from one of the ten. It works in Beat and in Hero.
- **You see what the toy gets.** Grey steps show what your toy is really told, and *On the beat* says whether it's still a clear hit. A shape that never lands on the beat can't be saved; one click puts its top there.
- **Try it on the toy**, slow or close together. *Stop*, Esc, closing the window or another tab ends it, and after a minute it ends by itself.
- **Yours to keep:** change, copy, rename or delete a shape, with *Undo*. Each one is a small file in steamytoy's own folder and goes into the backup.
- **Scripts keep their own copy.** Changing or deleting a shape never changes a script you made before. A style takes its shape along, also when you share it.
- For vibrators. In a script for a stroker the same tiles are there in grey, with the reason.
- Also right in the new sidebar: a setting you jump to stops under the search line, not behind it.

## 1.197.0 — 2026-12-27

- **gen's sidebar is one list.** Every setting has one place, right there: *How strong*, *The song*, *Each hit*, *On top*, *On the beat* and *This clip*. The separate window *All settings* is gone.
- **Nothing folds or moves by itself.** A closed group shows what you pinned in it and how many more there are. Click its head and the rest opens underneath. It stays the way you leave it, for each kind of script.
- **A pin works at once**, and the setting stays in its own group. Your pins from before come along.
- **Drag a group by its head.** All of them shrink to one line, the others make room, and Esc puts it back.
- **Search and *Changed*** work in the list itself. *Changed* shows only what differs from your style, each with a way back. Old names still find their setting.
- **Your toy or this clip?** Settings for every script and settings for this clip only stand under their own small line.
- ***Helper* and *Treats*** stand at the foot of the column, at the same place in gen, vibe and edit.
- Clearer names: *Strength* on the toy is *Toy strength*, *Strength* of a Beat is *Range*, *Stay quiet* is *Skip long holds*, *Reset to defaults* is *Reset your toy*.

## 1.196.1 — 2026-12-27

- **Glow keeps up with the video.** After a cut the new colours are there in about a tenth of a second (before: about a whole one). Only where the picture itself flashes, more than three hard changes in a second, the light stays calm.
- **Sections stop folding by themselves.** gen's sidebar keeps every section open or folded the way you left it, also on the next clip and after *All settings* was open. Hero remembers its own.
- **Pins work at once while *All settings* is open.** A pinned section moves over right away, and a setting you take off your short list shows up there again. Before, it could be gone until you closed the window.
- In *All settings* a click on a section's header folds it, and it stays folded there until steamytoy closes. A search still looks inside.

## 1.196.0 — 2026-12-27

- **Helper and treats open in a window beside the video**, not as a bar under it any more. The window lies on the sidebar, so the video keeps its full size and you see all of what you try. Four pages: *Looks*, *Effects*, *Backdrop* and, new, *Treats*.
- **In gen, *Helper* and *Treats* stand above the sidebar now**, each with its own ▾. In vibe they stay in the column on the right, in fullscreen in the player's bar.
- With no sidebar beside the video (fullscreen, or folded away) the window lies at the video's right edge and steps aside: hold a slider and only that slider stays. *Hold to look* clears the view for as long as you hold it.
- The popup that plays a look or an effect shows up on the video, beside the window.

## 1.195.0 — 2026-12-27

- **Glow: no more black beside the video.** An upright video in a wide window (or a wide one in a tall window) lights up its empty sides: bright at the picture, dark at the window's edge, in the colours the video has right there. It follows the video softly, so fast cuts don't flicker.
- **Backdrop**, a third page in steamyhelper's tray (the ▾ beside *Helper*): *Black* as before, or *Glow*, with *How strong* and *Moves with the hits*. Off until you pick it, then it stays on for every video, also when the helper itself is off.
- It rests while a video is paused, and the upscale page stays black, so you can compare pictures in peace.

## 1.194.0 — 2026-12-27

- **A video without a picture says why.** Three small squares: its picture is on its way, and the one being made right now moves. An orange edge: it can't be played, but it can be repaired. A dashed frame: the file is damaged, isn't there, or is a kind of video steamytoy can't show.
- **Repair it.** Some files are only called .mp4 and are packed as something else inside, so no picture came and nothing played. One click packs the same picture into a real mp4 (a sound that couldn't be played is converted). The result is checked first, the old file goes to the recycle bin, and *Undo* brings it back. Name, scripts and favourite stay. On a drive without a recycle bin the old file stays beside it.
- **The opened clip says the same**, in vibe and in gen, with the same button.
- **New pictures show up one by one.** Until now they all came at once, when the last one was done.

## 1.193.0 — 2026-12-26

- **Hero: close hits are the strongest.** *How strong* has a second way now: *Close hits* goes by how close the hits sit. Slow parts stay soft, fast bunches hit full, all by itself. *Every section* is the climb from before, and your scripts and styles keep it.
- **Grab a section right above the time bar.** Point at a block and it grows a handle: drag it up or down, and only that section changes. A click still goes there, a double click takes your height back.
- **Your sidebar, your order.** Drag a section by its header to where you want it, *Your short list* too. Beat, Hero and Fix each remember their own order. *Sections in the usual order* in ⋯ puts it back.
- **The last hit before a pause is whole.** Thick hits in a fast part were cut into a triangle there. For a Hero you already have, make it again or move any slider.
- **Calmer while it plays.** The sections above the time bar are only thin outlines then.
- **Much darker red while Hero reads**, nearly black between the clouds. The video stays hidden.
- **How strong waits in All settings.** It's for trying out, so a new sidebar doesn't show it. Its pin puts it there. *Stronger in the drops*, *Edge mode* and *Save it for the end* are back under *On the beat?*.

## 1.192.1 — 2026-12-26

- **Hero sees its sections like you do.** A new section now starts wherever the hits in your script change their rhythm, not only after a break. A pattern that repeats, like fast, fast, slow, stays one section. Only the script counts, so sections also follow the hits you add or take out.
- **Hero on a stroker: every hit ends all the way down.** Until now fast hits were skipped to keep every stroke long, so every other hit came at the top. Now the toy is fully down on each one. Where hits come fast the strokes get shorter, never faster than before. For a Hero you already have, make it again.
- **Power on a stroker** is now a section's part of what fits between two hits, so you feel the climb in fast sections too.

## 1.192.0 — 2026-12-26

- **Hero: harder every section.** Most Cock Heroes come in sections with a break between them. Now each one can be stronger than the one before: in *Power*, in *Width* (longer hits) or in *Both*. The new card *How strong* shows every section as Hero found it.
- **Every section your way.** Drag a section up or down in the picture for a strength of its own. *Fine-tune the climb* sets the first and the last section, how it climbs (even, slow start, fast start, waves) and whether it also climbs inside a section.
- **It fits any video.** The climb goes into your style as a rule, however many sections the next video has. Off is how Hero was before, and your scripts stay as they are.
- **The sections above the time bar**, as blocks you can click: a switch, off at first. *Join or split* shows them too, for when Hero got a section wrong.
- **For strokers too:** there, power is how far the stroke goes.

## 1.191.1 — 2026-12-26

- **Hero follows beats that switch sides.** Some bars send the beats in from the right for a while, then from the left, often in another colour. Hero reads both sides now. One arrow is still enough: draw it along either side.
- **Much thicker steam while Hero reads.** It fills the whole picture and rolls in smoothly, and Hero only starts reading once everything is covered.

## 1.191.0 — 2026-12-26

- **The first hit after a break lands.** A vibrator's motor stands still in a break, and a short hit was over before it was up to speed. Now it starts a tenth of a second earlier, so the hit is there when it should be. For every script; if you don't like it, *Full first hit after a break* in the sidebar switches it off for that toy.
- **A new Hero hits full, every time.** *Stronger in the drops, softer in the breaks* and *Save it for the end* start off now, so nothing gets softer unless you want it to. Scripts and styles you have stay as they are.
- **The video moves behind the red.** While Hero reads, a soft red haze rolls up over the picture. It has covered everything by the time Hero has read 30 % of the clip, and from then on the video runs along behind it as moving shadows, without sound.
- **Less in the way.** *Where Hero looks* is one folded line and says how much there is to check. *All settings* shows all of them, without *+ 1 more in this section*.
- **20 % stronger is gone** as a switch. Beat hits as hard as it always did.

## 1.190.0 — 2026-12-26

- **One style for everything.** A style now has up to three parts: the *feel* of the script, the *steamyhelper* on the video and *steamytreats*. Save them together under one name, or tick only what you want in it. What a style doesn't have, it leaves alone.
- **Hero has its own styles.** The *Style* section stands on top of Hero's sidebar: thickness, hit shape and strength, with helper and treats. Hero's list, Beat's list and their ★ never mix. *Plain Hero* is how Hero makes it.
- **The same list in steamyhelper's tray.** It says which style is on, what isn't saved yet, and saves right there. On a handmade script a style puts on its helper and treats, and never touches the script.
- **Only one part, please.** The small marks beside a style's name put on just its feel, its helper or its treats, for this video.
- **See what you changed.** *feel*, *helper* and *treats* each count their own changes. Click one to see them and put them back one by one.
- **Every style is a file of its own**, in steamytoy's folder under *styles*. Deleting one has Undo.
- **Your things move over by themselves.** Your own helper looks become styles with their names (*Yours so far* is called *My helper* now), and the thickness you kept for every Hero becomes *My Hero*.

## 1.189.1 — 2026-12-25

- **Delete a handmade funscript too.** Broken, bad or simply not yours to love: right-click the video in the library → *Delete funscript…*, or *Delete…* in the player's list of scripts. It asks first and goes to the recycle bin, so you can get it back. A drive without a recycle bin, like a network drive? Then steamytoy keeps the file in its own folder (*Settings → Privacy & backup → Deleted funscripts*). Has the clip several funscripts, you choose which one goes. The video and its other scripts stay.
- **Hero reads without spoilers.** Thick steam covers the video while Hero reads, and clears when your script is ready. Before, the whole video ran past you in fast forward.
- **Shift keeps Hero's line straight.** Hold it while you drag, and the line snaps to 0°, 45°, 90° and so on.

## 1.189.0 — 2026-12-25

Every part of steamytoy's code was read again, line by line, and more than 30 mistakes are gone. Nothing looks or works differently.

- **Stop is final.** A command that was on its way in the same moment can't reach your toy any more. A thrusting motor gets its pause after Stop too, a second toy waits quietly until you press Play, and the stop keys stay awake.
- **Nothing gets lost.** Your settings and your toy's limits survive a power cut. If the library can't be read once, your playlists stay. *Not now* keeps an unsaved edit for next time, and *Recover* shows it right away. *Replace* in Export takes the old file away only when the new one is finished.
- **The right script.** Two different videos with the same name each keep their own. A video you replaced is read anew by Beat and Hero. Undo and the *T* key can't change a script behind your back.
- **The app lock holds.** Locked by hand, it stays locked when somebody closes steamytoy and starts it again. *After a Windows restart* counts a normal shutdown too, and signing out.
- **Hides by the clock** pauses the video in export too. An upscale queue keeps your PC awake until it's done.

## 1.188.0 — 2026-12-25

- **steamytoy tells you when your PC is busy.** Before Beat, Hero or the queue starts, it looks at how much of your processor and graphics card other programs are using, and how much memory is left on both. Is it tight? Then a popup says so, names the programs, and you choose: *Not now* or *Start anyway*. A script made beside something heavy can take many times as long.
- **The popup keeps looking.** Once the other program is done, it says that your PC is free again.
- Nothing about your programs is saved or sent. Only the plain numbers go into steamytoy's own log.

## 1.187.3 — 2026-12-25

- **Fixed: Hero no longer misses the beginning.** Since 1.181.0 it only read from the spot where you stopped the video. Now it reads the whole video again, from the start to the end, so you can stop anywhere you see beats.
- **A Hero script without its beginning?** Press *Read it again* under *Where Hero looks*, and the missing beats come back.

## 1.187.2 — 2026-12-25

- **Hero knows when a video just ends.** An outro without beats is no question any more: Hero reads to the end and makes the script. Once a beat has landed at your arrow, it never stops by itself.
- **The bar did move?** *Where Hero looks* says where the beats end. *Look at it* takes you there, you move the arrow, and Hero reads that part. Made for both toys? Then both scripts get the new part.
- **A big ring fits at the edge of the picture.** Only its middle has to stay inside, so scrolling never pushes it away from the beats.

## 1.187.1 — 2026-12-25

- **A break in a Cock Hero may be as long as it likes.** Hero reads on until the beats come back at your arrow, after half a minute or after ten, and asks nothing. Before, it stopped after 30 seconds and wanted you to move the arrow.
- **It only asks when the beats never come back.** While nothing lands it says so, with a button for you: *The beats moved*. Press it when you can see that they're somewhere else, and Hero asks right away.
- **Where Hero looks** says how long each break was.
- **The ring hangs on your mouse again** while you draw Hero's arrow, so you see where it will sit. Scroll to make it as big as the spot where the beats land.

## 1.187.0 — 2026-12-25

- **The library stays smooth while it works.** steamytoy makes the pictures of your clips beside the window now, so you can go on scrolling while it syncs a new folder.
- **Smoother scrolling with many clips.** Clips you can't see cost nothing any more.
- **The search keeps up with your typing.** The letter shows first, and the clips that stay in the list only move.
- **Opening a clip works beside the window**, so steamytoy answers while a clip that repeats is prepared.
- **Less memory after a Beat.** The AI leaves the memory a minute and a half after it was last needed, and comes back by itself.
- **The list keeps your place** when you make the window wider or narrower.

## 1.186.0 — 2026-12-25

- **Point at an effect and a popup plays it.** Looks and effects of steamyhelper play in a small window right above the one you point at, on the picture your video shows right now, in a loop. Your video itself isn't touched any more.
- **steamyhelper's sliders glide.** They follow the mouse in small steps and are easier to grab. Before, the slider was drawn again under your mouse after every step.
- **Drag the row of looks and effects** with the mouse, it glides out softly. A click still picks. Vibe's patterns can do it too.
- **Hero knows a pause.** The beats stop and come back at your arrow within 30 seconds: Hero reads on without a question. The list says where it was. Gone for longer, or somewhere else: it asks as before.
- **Cancel for Hero stands in the top bar** as long as Hero asks or reads. The one in the steps looks like a button now.
- **Hero's steps show only Hero.** The line, the name and the buttons of the clip's other script go away until you're done. The bar under the video shows the beats Hero has found so far.
- **What it saw shows every moment.** Open a finding and all of them are there, each with its picture and time; a click goes there. Fixed: the pictures stayed empty. They're clear now, and in censored mode there are none.
- **Fixed: help texts stand beside the name you point at**, also in All settings.
- **Fixed: no false Bluetooth warnings.** "Skipped 4 bytes of junk" came from opening a video, not from your toy.

## 1.185.0 — 2026-12-24

- **Fixed: Fix opens when you pick it.** *＋ → Fix* on a clip in the library often left you on the plain funscript. Now Fix opens and gets to work. *Fix it* in gen goes straight there too, without a question in between.
- **Fixed: nothing is offered for renaming that has the right name.** Settings said that a fresh script "still has its old name", and *Rename them* would have given it a worse one.
- **Hero tells you when the cover is in the way.** In censored mode the cover hides the beats that Hero asks you to find. The step says so now, with two ways out: show the video until Hero is done, or leave a window for the beat bar. After that everything is covered again.
- **Both looks of the editor agree.** For a vibrator script the old one counted hundreds of points as "too close", the new one said all is good. The new one was right: that's how a vibrator's hit starts.
- **Export says what it writes** before you press it: the file's name, and where it goes.
- **Censored mode covers names, not steamytoy's own words.** *Watch later* and a hint in upscale were blurred. A playlist you named is covered in the player's bar now, before it wasn't.
- **Thrown away means nothing is left.** A tiny empty file stayed behind and showed up as "1 script" under *Privacy & backup*. Copies in other folders take their steamyhelper look along too.
- **Slowing down…** On a stroker, vibe says so while it glides to rest after Pause.
- **Clearer words.** *Stop the queue* and *Stop upscaling*, so plain *Stop* is always your toy. *Press Play* instead of "it plays now" while the video stands still. *Making a script for* only while one is made. Esc closes What's new on home. The four cards no longer stand behind Hero's steps when you come back to gen. In the first-start tour the reason stands beside the button that waits.

## 1.184.1 — 2026-12-24

- **The library's bar fits in every window.** In a small window, or with Windows at 125 %, *Make steamyscripts* slid out over the right edge. Now what has no room moves into a **⋯** at the end of the bar: tiles or list and the size of the pictures first, then *Surprise me*, *Check scripts* and *Resync*. In a wide window nothing changes.
- The box beside your toy that says what plays was squeezed in middle-sized windows. It shows whole now, or not at all.

## 1.184.0 — 2026-12-24

- **Stop is easy to hit, and it says so.** The button is bigger and stands clear of the window's own buttons. Press it and it turns red for a moment, and a line on the video says that your toy is off and that Play goes on from here.
- **Esc keeps you in your video.** Esc closes what's open or leaves fullscreen, nothing else. Before, it jumped to the library, so Esc twice (Stop) threw you out of the clip. Now Esc twice stops, and you stay where you are.
- **One Export, and you're free again.** The library and vibe open as soon as you exported a script, also when an older version of it still waits as a draft. The line over the video says where the script went.
- **Throwing a script away says what it does.** The question names it plainly, the button that deletes stands apart in quiet red, and beside the gen tab it's called *Throw away* instead of *Cancel*. A fresh Fix asks now too.
- **Undo for a script you threw away.** For ten seconds the message has an *Undo*: the script comes back exactly as it was.
- **All four ways to a script fit in a small window.** When the picture is too low for the cards, each way becomes one row. With Windows at 125 % half of them were cut off before.
- **Fixed: Export could send the wrong version.** Opened the export window, closed it, edited the script and exported then? The version from before the edit went out. Now it's always the one that plays.

## 1.183.3 — 2026-12-24

- **The mouse moves smoothly over the library's clips.** Every time it reached another clip, the window worked out all clips of the library again. With a thousand clips on a slow PC that stuttered with every move. Now only the clip under the mouse is worked out.
- For the same reason scrolling, looking around while pictures are being made and changing between the tabs stutter less.

## 1.183.2 — 2026-12-24

- **steamytoy rests when nothing happens.** On home and in the library the window no longer draws all the time while nothing moves.
- **Fixed: needless work that grew the longer it was open.** A part of Hero that should run once at the start ran again with every picture, on every tab, since 1.116.0.
- The first look around while pictures are still being made stutters less on a slow PC.

## 1.183.1 — 2026-12-24

- **All texts read once more.** The guide, the README and the list of toys had names of buttons that are called something else by now, and a few things that are gone.
- In the app: the big news for people coming from an old version shows all four ways to a script, Hero too. Two old stories on home are out, about numbered tabs and a sidebar that no longer exist.

## 1.183.0 — 2026-12-24

- **One thrust per peak, if you want it.** An option for toys that vibrate and thrust, off until you switch it on: the toy thrusts as often as the script has peaks. *Settings → Toys*, on that toy, under *Thrusting*: **One thrust per peak**, *Measure it*.
- Measuring takes about a minute. Set **Starts at** first, then take the toy in your hand and tap along: seven thrusts slowly, seven a bit faster.
- These toys only know faster and slower, so the number of thrusts fits, but they don't always land right on a peak. Are there more peaks than your toy can do, it thrusts on every second one.
- Your limit still always wins, and quiet parts still rest. Switched off, everything thrusts exactly like before. Not tried with a real toy yet.
- The menu *tools* in the top bar is called **video tools** now.

## 1.182.0 — 2026-12-24

- **Toys that thrust: slow parts thrust too.** Many of these motors only move above a certain speed and just hum below it. *Settings → Toys*, on that toy: **Starts at**, *Find it*. Take the toy in your hand; it gives short pushes, each a little stronger, until you press *It thrusts now*.
- From then on it gets that speed or more, or nothing at all. It no longer creeps up from almost nothing, where a motor hums and stalls.
- Slow parts thrust slowly, wild ones go up to **Max thrusting**, only really quiet parts rest. The limit still always wins, and Stop, a pause, *Rest* and *I'm close* end it at once.
- Not tried with a real toy yet. Not set, it works like before.
- Fixed: home's news still said Hero has five steps. It's three.

## 1.181.0 — 2026-12-24

- **Hero in three steps.** 1. Find the first beats: drag the bar under the video until you see them. 2. Draw **one arrow**: press where the beats land, drag to where they come from. 3. Hero reads the video.
- **Hero stops and asks.** Where no beat lands at your arrow for 10 seconds, it stops and shows you the spot. Drag the arrow onto the beats and read on, or say *No beats here*. No more guessing beforehand where the bar moves.
- **It's always the same one arrow.** Moved, it counts from the last beat that landed; before that it stays where it was. *Put it back* undoes the move.
- **Nothing plays by itself any more,** and the big first message is gone. *Watch 5 seconds* tells you how many beats landed at your arrow.
- **The beats can be any shape:** hearts, stars, icons. Hero says *beats* now, not dots.
- The list in gen's sidebar shows your arrow, where you moved it and the parts where nothing landed. *Read again and ask me* goes through the video once more.
- Making takes longer than before: Hero reads the video once to ask you and once more, in one go, to write the script. Bars that pulse in one place, without beats that move, aren't tried yet.

## 1.180.0 — 2026-12-24

- **The library is much smoother.** Scrolling, typing in the search and pointing at videos while steamytoy reads your folders no longer gets stuck the way it did. Measured with 1,000 videos on a slowed-down PC: while it syncs, the picture stood still for 0.4 seconds in all, before it was 5.7.
- **steamytoy starts in about half the time** with a big library. It remembers what it found out about each script and only opens the ones that changed. The very first start after this update still reads all of them once.
- **Videos stay where they are while the library reads.** Before, the whole list was drawn again every few seconds. Now only a video that really changed is.
- Making the pictures for new videos and making a Beat still take as long as before.

## 1.179.0 — 2026-12-24

- **Toys that vibrate and thrust can do both now.** About 90 toys have a second motor that thrusts (a JoyHub Firedragon or a Sexverse BuCUE, for example); steamytoy only used the vibration. *Settings → Toys*, on that toy: switch on **Thrusting**. It's off until you do.
  It follows the parts of the script, not every beat: faster in wild parts, still in calm ones.
- **It starts slowly and has a limit of its own.** *Max thrusting* starts at 30 %, and it takes seconds to get there. *Try it* moves it for 6 seconds.
- **It only moves while a script plays.** Pause, *Rest*, *I'm close*, Stop, a lost connection or closing steamytoy end it at once. Not tried with a real toy yet: start low.
- **Fixed: steamytoy could freeze at the start** (*Not Responding*) while it read a big library. It reads beside the window now, so you can click right away.

## 1.178.0 — 2026-12-24

- **A stroker's script looks like strokes.** It's a strong line now with a dot at every turn, a vibrator's script stays the filled waves. That goes by what the script is made for, not by the toy that's connected.
- **Fixed: with a vibrator connected, a click on the stroker's script opened the vibrator's** (and the other way round), from its *draft →*, its mark on the video and in gen. Now the one you click opens.
- **In gen, the list beside the time opens every script of the video,** also the one for the other toy.
- **Every script says its version, always.** *Beat v32*, *Hero v11*, *Fix v4*: under each video, beside the time, on top of gen, in the export window and in edit's list. In the library it only showed when you pointed at a video.
- **Fixed: Hero scripts were counted with Beat's versions,** so they had no number and could be offered an update they don't need. Fix has its own versions now too; a Fix from an older steamytoy may not know its own.

## 1.177.0 — 2026-12-24

- **Export both scripts at once.** Made one for a vibrator and one for a stroker? The export window asks: *Both toys*, *Only vibrator* or *Only stroker*. *Both toys* is picked at first.
  Before, only one of them went out, and the video still counted as a draft.
- **Fixed: in a folder of your own, a clip's two steamyscripts pushed each other out**, because both have the same name. The second one is called
  *Clip (2)* now, and a new export only replaces the older one for the same toy.
- **The library says what's a draft and what's done.** Every script mark on a video has its word now: *draft →* on a coloured plate, or a green *✓ done*. A click on *draft →* opens that one in gen.
- **Fixed: the library jumped when you came back** from gen, vibe or another tab. It stays exactly where you left it.

## 1.176.1 — 2026-12-24

- **Fixed: the library's *steamyheroscript* button was gone** while no video had a Hero script. *Funscript, steamybeatscript, steamyheroscript* and
  *steamyfixscript* always stand there now, with a 0 too.

## 1.176.0 — 2026-12-23

- **Hero's first step is impossible to miss.** *Where is the beat bar?* stands big in the middle of the video with a moving example and one button, *Play the video*. While it plays, one line asks if you see the dots.
- **Hero's little test plays without sound,** and says so on the video, in the step and on the volume. Your sound comes back the moment you're done, as loud as before. The same when Hero asks about a stretch without beats.
- **Fixed: making a Hero script looked stuck at 23 %.** The percent and the time now move all the way through the beat bar. Reading it is quicker too: about three times on a 17 minute video.
- **Fixed: after *Cancel* only Beat was offered.** The four cards are back, and Hero still knows the place you showed it as long as the video is open.
- **Fixed: with the sidebar folded, Hero's steps stood half outside the window.**
- **All settings only takes the room it needs,** right beside the sidebar. The rest of the video stays in view, and while it plays the window stays whole. Before, its background went dark with the lights and only its words hung over the video.
- **Deleting a script shows that it's working:** a little trash can beside the tile's script marks and on top, then *gone for good*. It always says that your video stays. A video with two scripts has *Delete both…* in its right-click menu.

## 1.175.0 — 2026-12-23

- **Hero is five short steps now, in the sidebar beside the video.** 1 Find the beat bar. 2 Put the ring where the dots land: click, drag, scroll for its size. 3 Put the triangle where they come from, it points at the ring. 4 Watch a few: do they land in the ring? 5 Does the bar move later? Then show that spot too, or make it. Done steps get a tick, *Back* takes one step back.
- **Hero no longer searches for the beat bar.** It was wrong too often and made you wait. You show it once, that's quicker.
- **Fixed: dragging Hero's ring or its other end started the video.** Both can be dragged in every step now, and a click beside them never plays or pauses the video.
- **New Hero scripts start with the hit shape *Fade*** instead of *Block*: straight up, then a long soft fall. Very fast dots stay apart better with it, too. Hero scripts you have keep their shape, and so does *Use these for every Hero script*.

## 1.174.2 — 2026-12-23

- **upscale › Pick the look for me:** the bars fill look by look while it tries them. Before, every look said "waiting…" and all bars came at the very end. Pressing the button again while it's trying no longer starts everything twice.

## 1.174.1 — 2026-12-23

- **upscale: copies keep the original's colours.** Red and skin came out a little warmer in a finished copy and in *Try 5 seconds*. Now the copy looks like the original, whatever kind of video it's made from: old, new, small, HD, from a phone. HDR videos stay HDR instead of turning pale. A copy you stopped with an older version finishes in the colours it started with. Copies you already have don't change; make them again if it bothers you.

## 1.174.0 — 2026-12-23

- **upscale: Try 5 seconds.** Put the time bar where you want to look and press the button: only those five seconds are made, with the settings as they are, and play in a loop with before and after on the picture. Drag the line while it moves, hold it with Play or Space. A click on the time bar ends it, ready for the next spot. Your toy rests meanwhile, and nothing of it stays on your PC.
- **The queue in upscale is on top now,** over the picture, and the settings keep the full height.

## 1.173.1 — 2026-12-23

- **A menu in the top bar isn't covered by a message any more.** For a few seconds *upscale* in the *tools* menu couldn't be clicked while a message was shown.

## 1.173.0 — 2026-12-23

**A round of repairs: thirteen bugs from a check of the whole app.**

- **edit › Tap: a pad you hold keeps going.** After a moment the old script came back in, in the middle of a take. Now the toy stays with your finger, and rests between taps. The same for *Record* when the mouse stands still. A take ends when you leave the window.
- **Cancel in gen stops only gen.** When the queue was watching another video at the same time, its script came out without what the AI sees. If that ever happens for another reason, the queue says so.
- **Hero keeps the right places.** Made again with other places and then cancelled, the old script comes back with its old places.
- **One draft, not two,** when you change the helper twice quickly on a script you exported. An export right after a change has the new helper in it.
- **A renamed video keeps its things:** the window you drew in censored mode, Hero's places and the small choices, also after *Undo*.
- **The backup knows more:** Hero's places, the slim sidebar and the queue's toy. An older backup leaves them as they are.
- **Deleted is deleted.** Drafts and scripts from Fix that you delete in *Privacy & backup* leave no hidden copy behind, and copies from before are cleared at the next start. A damaged library that was put aside can be deleted too.
- **export's player keeps the toy** while the queue updates that video or you switch toys.
- The queue's ✕ can't take out a video that's just starting.
- **If steamytoy's engine crashes,** your toy is stopped and a message says that steamytoy has to be opened again.

## 1.172.0 — 2026-12-23

**Stop got stricter: it reaches the toy in more cases, and says so when it doesn't.**

- **The Handy halts in the middle of a stroke.** On strokers that only know positions (the Handy with firmware 4 and newer, and others), Stop sent nothing before: the stroke that was running went on to its end, with a slow script for many seconds. The Handy gets a real halt now. Many other strokers have no such command: there the running stroke still ends where it was going, and nothing comes after it.
- **"Stopped" only when it's true.** A Stop that got lost on the way counted as done. Now steamytoy notices, tries again, and tells you when the toy didn't confirm it. The same when the toy didn't answer at all.
- **One lost signal no longer cuts the line.** For some toys a single failed message meant that nothing got through any more, no strength and no Stop, while the toy still looked connected.
- **Stop works after a crash too.** If the part of steamytoy that talks to your toy ever crashes, it stops the toy directly and starts again. If that keeps happening, it stays off and a message says so.
- **Backwards isn't full speed.** On four kinds of rotating toys, turning slowly backwards came out as nearly full speed.
- Checked with made-up toys. The Handy's halt still has to prove itself on a real one.

## 1.171.0 — 2026-12-23

**While a script is made, gen's sidebar says what is happening.**

- **The path:** what steamytoy does right now and why, how far it is, and every step with what it found: the tempo and the drops, how much of the video it has watched with its cuts and hot moments, the number of hits, a Hero's beats. The song's parts are drawn as soon as they're heard.
- **What goes in:** the style, the strength, what Beat adds and the helper. Under it stands what stays as it is.
- **One for both toys:** the first one plays as soon as it's ready, and you can press Play right away. One slim line on top of the sidebar says how far the other one is.
- The tempo and the song's parts are found before the video is watched, so you see them early. The script comes out the same.
- **Fixed: the wrong script at the toy.** After making one for both toys (since 1.169.0), the toy could follow the other toy's script while the screen showed yours. Opening the video again put it right. The same could happen when the queue made a script for the video you had open.

## 1.170.0 — 2026-12-23

**Helper effects can wait for the hard hits, and Cancel is instant.**

- ***Only from*,** a new slider for the helper's effects: from which strength of a hit an effect shows. At 90 %, Edges stays dark until a hit is that strong. Under the slider stands how many hits of the script that is. On a stroker it goes by how long the stroke is. Every effect has its own; it's saved with the script, with your style and on export. Without it, every hit counts, as before. Effects about the song's parts (Words, Aurora and the like) don't have it.
- **Cancel while a script is made stops at once,** in every step. Before, it waited for the step that was running.
- **Throwing a draft away is quick:** steamytoy says so right on the video, and the clip is back in a moment. Before, it read the whole library again first, without a word.
- **Making one for both toys?** The list of steps says that the other toy's script comes right after.
- **Text with room to breathe:** the small words under a slider in *All settings* no longer run into the next row, *nothing plays* sits in the middle of its box, the words on the script line have a dark plate, and two tight buttons got more room.

## 1.169.0 — 2026-12-23

**Every script has its own steamyhelper now, and one click makes a script for both toys.**

- **The helper belongs to the script.** Give a script a look, and only that script has it: its effects, colours, how much, and the place on the video. Videos you never gave a helper show none.
- **It travels with the script.** Export writes the look into the funscript and the steamyscript. Open the video in vibe or gen and it plays with exactly that helper; two scripts of one video can look different, also when you swap them while it plays.
- **A style with a helper** gives it to every script you make with it, in the queue too.
- **Changed in gen, an exported script gets a draft** with the new look. The exported file stays as it is until you export again. Showing or hiding the helper (`M`) never changes a file.
- A handmade script is never written to: steamytoy remembers its look by itself, and forgets it when the script is deleted.
- **Scripts from before** start without a helper. Press *Helper* once and the look you used last is back, for that script.
- ***both*,** a third button beside *vibrator* and *stroker* on Beat, Hero and Fix: in the ＋ list, on gen's cards, while you drag a video, and on top of the queue. The one for your toy opens as usual, the other one is made right after it and waits in export. Hero asks about the beat bar only once.
- The toy that's connected has a small green dot on its button now. The line under it looked as if it was picked already.
- A Fix made by the queue no longer replaces the Fix the video had. Both stay.

## 1.168.1 — 2026-12-23

- ***Set it for me* is gone.** The styles do that job: pick one, change what you like, save it as your own. Every style stays, and scripts made with the button play as before. What it had learned about you is deleted from your PC.

## 1.168.0 — 2026-12-23

**A vibrator or a stroker: every script has a way to your toy now.** The whole app was walked through with both.

- **Fix works both ways.** A funscript made for vibrators becomes real strokes for your stroker, inside the stroker guard. Before, Fix only went from strokers to vibrators.
- **Your stroker stays still? vibe says why,** right beside the video, with the button that solves it: *Fix it for my stroker* or *Make one for my stroker*.
- **gen knows when a script is only for the other toy.** It said *This video has no script yet*, and its button did nothing. Now it says who the script is for and makes one for your toy beside it.
- **Parts without a script:** *The music* fills them for a stroker too.
- **edit** starts a new script for the toy you use, not always for a vibrator, and shows your toy's scripts first. A new vibrator script is saved as `.vib.funscript`, so no stroker plays it by mistake.
- **Another toy, same video:** when a video has a script for each toy, steamytoy takes the right one as soon as you connect the other toy.
- The toy you chose for one video no longer sticks to the next one.
- **All settings** always sits at the very bottom of gen's sidebar, with nothing empty under it.
- The queue and the library's filter know Fix in both directions.
- **The small AIs belong to setup now.** The first start goes on once they're downloaded, and Beat no longer asks if you'd rather go without. Only an older install without the files is asked, once; the queue asks too, instead of quietly making a poorer Beat. *Use AI* in Settings still switches them off.

## 1.167.0 — 2026-12-23

**Vibrator or stroker: you choose it wherever a script is made. And the new edit can do what the old one can.**

- **The ＋ on a video** has two buttons, *vibrator* and *stroker*, on Beat, Hero and Fix. The toy that's connected is marked, the other one works too. The cards in gen have them as well when a video already has scripts.
- **Dragging a video into the sidebar** shows a field for each: Beat, Fix and Hero, for a vibrator or a stroker.
- **The queue** has the same choice on top for every waiting video, and a click on a video's toy changes only that one. The same video can wait for both.
- **Fix works in the queue.** Every Fix there failed before.
- **The new edit got the old one's tools:** *Place points* (also with the number keys), *Compare with*, a steamyscript's own card, video speed and frame lines, one dot's exact time and height. They wait folded in the sidebar.
- ***More tools*** for what you picked: Copy, Paste, Even out, Snap to beat, Smooth, Smooth curves, Simplify, From loudness, Half tempo, Double, Clean this part, To home and *Fill this part…*
- ***Written from the music*** in Paint: a song part, or what you see now, gets a new script in the style you pick.
- *What you did* calls all of these by their names.
- gen's cards no longer lie over the video in edit.
- *Old edit* stays one click away, unchanged.

## 1.166.0 — 2026-12-23

**edit is new, and the old one is still there.** One look for vibrators and strokers, with the clear dots and coloured lines you know, on a higher timeline (drag its top edge). The whole script always stays visible at the bottom. *Old edit* in the bar brings back edit as it was, with the same script and the same undo; *New edit* takes you back.

- **Pick the script first.** A video with several scripts shows them as cards, vibrator on the left, stroker on the right, each with a picture of the whole script. With only one script, or from gen's *Edit →*, it opens straight away. *＋ New script* makes one in gen or starts empty.
- **Grab:** a hit or a stroke is one thing now. Click it, drag it, pull its top or its end (a stroke: also its bottom). One dot by itself still works. Softer, Stronger, Shorter, Longer, *Again →*, *Loop* and *Delete* float right above what you picked.
- **"This one comes 12 more times. Change them too?"** Change a hit that repeats in the other bars, and edit offers to change all of them.
- **Paint:** pick a pattern and drag over the beats, or put it on every drop at once. Keep your own patterns.
- **Tap:** press a pad or F and J while the video plays; the toy follows your fingers. Your taps land on the beat, and every take is a suggestion until you keep it.
- **The sidebar** shows what's picked, shapes a whole stretch (*Slow build*, *Wave*, *Tease and drop* …), picks for you (*Strong ones*, *Every other*, *Same spot in every bar*), finds problems and lists what you did, with *Before* and *Now*.
- **Nothing gets lost:** while a change isn't saved, gen, the library and vibe wait behind a lock and ask: *Keep editing*, *Throw them away* or *Save*. While gen makes a script, edit waits.
- Only in the old edit for now: *Compare with*, filling a part with a pattern from the music, and the number keys for heights.

## 1.165.1 — 2026-12-23

- **Choosing another script works again for every clip.** In 1.165.0 it stopped halfway, with a strange message about *insertAdjacentHTML*, when the clip wasn't on the screen in the library.

## 1.165.0 — 2026-12-23

**The library is fast again, and steamyhelper's tray is easier to use.**

- **The library no longer lags.** With hundreds of videos every move of the mouse made steamytoy work out all of them again. Now only what's near the screen is built: measured with 600 videos, scrolling and pointing stay at 60 pictures a second, and the list opens in a twelfth of the time.
- **steamyhelper's tray sits under the video.** The video makes room for it, so nothing you want to try is covered.
- **Two pages: *Looks* and *Effects*.** Every effect has its own small moving picture and says when it shows. *Circle*, *Glow* and *Dot* come first, under *Circles*.
- **Click an effect that's on to change it.** It stays on. Its small switch takes it off, and on again as strong as it was.
- ***Save*, *Save as new* and *Undo changes*:** you see when something isn't saved. Type a name for your look right there. A changed look you leave waits as *Not saved yet*.
- ***Show me*** plays an effect that only comes at certain moments, like the finale or the steam in a rest.
- **Zoom punch, Shake and Sway really move the video**, more than before, and everything on it moves along: *Glitch* no longer leaves a second picture standing still, and it also works while a part of the video is covered.
- The *Finale* has more and bigger sparks.

## 1.164.0 — 2026-12-23

**steamyhelper is new: ten looks and 27 new effects.** The ▾ beside *Helper* opens a tray along the bottom of the video, so you see the video while you choose.

- **Point at a look to try it, click to keep it:** Circle + Edges, Just the sides, Rhythm game, Runway, Club, Barely there, Hard hits, Slow burn, Tell me, Fireworks. What you had before is still there as *Yours so far*.
- **27 new effects** beside the seven from before: rings that close in on every hit, lights that run around the picture, what's coming as a strip of hills, sparks, soft waves from the sides, a countdown before a drop, a finale and more. They follow your script, every hit of it.
- **Change this look:** switch effects on and off, set how strong each one is, and *Keep as my look*. *How much* turns everything up or down, *Colours* counts for all of them.
- **Easy on the eyes:** one switch takes out shake, zoom and flashes, in every look. It's off until you switch it on.
- **Fixed:** *Flash on hits* could miss fast hits when *Smoothing* was on · the helper's settings no longer open under the window's buttons.

## 1.163.3 — 2026-12-23

- **steamyhelper flashes on the hits again as before 1.163.2:** the limit of about two flashes a second is gone. *Flash on hits* can be switched off in the Helper popup.

## 1.163.2 — 2026-12-23

- **Gentler on the eyes:** steamyhelper's flash on hits comes about twice a second at most, however fast the hits are. In a fast drop it could flash with every one before.

## 1.163.1 — 2026-12-23

- **Export stays where it is.** Pausing a video no longer moves the *Export* button in the top bar: the small field beside your toy that says who drives it always has its place and its width now.
- **New built-in style: Steamy Mode.** Full range, the strongest accents, variety and cuts, everything *What Beat adds*, and glowing edges on the video.
- **★ on the built-in styles too:** new videos can start with any of them.

## 1.163.0 — 2026-12-22

**Hero asks, you answer.** You no longer have to know what a beat bar is, find it yourself or place dots.

- **Is this the beat bar?** Hero looks for it, then shows you each place it found, one at a time: the video goes round where the bar shows, everything else is dark. *Yes, that's it*, *Not quite* or *No beat bar here*.
- **A bar that moves:** Hero finds the second it moves and asks about the new place too. Right after making, it tells you when a long stretch has no beats: *Did the bar move?*
- **Nothing found?** Three short steps: go to a moment where dots slide, click where they land, click where they come from. No beat bar at all? *Use Beat instead*.
- **Where Hero looks**, first in the sidebar: every place with a small picture and its beats, and the stretches where nothing landed. Change, remove or add one there. Your thickness, shape, shift and own hits stay when it's made again.
- **Fixed:** a click on the video no longer stops Hero's search · the time a place counts from can be changed · the last place can be removed · the words no longer run under the card in a small window · the toy stays quiet while Hero asks.

## 1.162.0 — 2026-12-22

**Beat's settings are calmer: one line each, and you always see what you changed.**

- **What Beat adds** is one line now (*6 of 9 on*). A click opens the list: what each one does in a few words, *All on* and *All off*, and why some of them wait, with the button that ends it.
- **All settings** shows every setting as one line with its value. A click opens it, one at a time.
- **What you changed stands on top:** before and now for each, a way back for just one, and *Put all back*. *Changed* shows only those.
- **Fill a part in edit** starts like the video's own script. Click the name for another style; the sliders wait behind *Adjust* and count for that part only.
- **Fixed:** picking a style in edit no longer drops *What Beat adds* and *Watch the video* · edit remembers which style a script is in · the number on *All settings* counts only what really shows · grey switches say why they're grey · Esc in the search clears the search first.

## 1.161.0 — 2026-12-22

**The Style section in gen is new: the style's name is the menu.**

- **One list for everything:** click the name and pick a style, built in or yours. There you also mark the one new videos start with (★), rename, sort (drag or arrows), share, delete and import. The Styles window is gone.
- **What changed:** after you move a slider the name says *3 changes*. Click it to see each one, before and now, and put back just one. *Save*, *Save as new* and *Back* sit right under it.
- **Deleting has Undo** in the message, instead of a second click.
- **A script remembers its style,** also after a restart. The styles you gave it by name stay on your PC: a shared script doesn't say the name.
- **Set it for me** and *Calmer · Like this · Wilder* are one row now, its three switches behind the gear.
- **Fixed:** Gentle, Balanced and the other built-in styles are recognised again · a new Beat no longer counts as changed · the ★ no longer saves your changes into the style · two styles with the same settings are no longer mixed up · a style without a helper look no longer always looks changed.

## 1.160.2 — 2026-12-22

- **Censored mode covers four more spots:** home's tiles and their hover preview at the moment you switch it on (before, only after changing tabs), the coloured glitch edges around the video while only boxes, body parts or a window are covered, and the censored picture (Ctrl + Shift + D) now checks home too. A small Hero video's cover grows with its size like every other picture.

## 1.160.1 — 2026-12-22

- **Hero no longer misses slow dots between fast ones.** Where the dots came fast, Hero could learn two or three of them as one wide dot, and then a slower stretch looked like a rest. Make your Hero script again to get them.
- **A window: everything outside it now has your censored look** (blur, pixels or cover) instead of plain black.
- The censored menu is wider, so *On the video*'s four choices fit.

## 1.160.0 — 2026-12-22

- **Censored mode has a fourth choice for the video: *A window*.** The whole picture is black except one rectangle you draw, for example over a Cock Hero's beat bar. It stays for that video while it plays, after a jump and in fullscreen. *Darken* makes what's behind a see-through bar darker. A video without a window stays fully covered.

## 1.159.1 — 2026-12-22

- **FFmpeg is one fixed, tested build** with its fingerprints written into steamytoy, like every AI file. Before, the fingerprint came from the same place as the file. If you already have FFmpeg, nothing changes.

## 1.159.0 — 2026-12-22

**A new first start: one tour instead of many small popups.**

- **Ten steps in one window:** hello, Stop, privacy, your toy, timing & speed, a short try, your videos, the AIs, the look, ready. Back, Skip and Next, with the whole road on the left.
- **Stop first:** you press Stop once (and Esc twice) before anything can move. Every step has its own Stop, and the top bar's Stop is never covered.
- **A new toy starts at 60 %,** saved at once, also when you skip. Feel it, the timing test and the speed test stay inside your limits.
- **The small AIs are part of the start:** one download, which you can pause.
- *Settings → About* opens the tour again. If you set steamytoy up before, you won't see it by itself.
- **A crash net:** if a part of steamytoy ever crashes, the toy is stopped first.
- **The log file names no folders or clips,** and the update row says honestly that *Check now* goes online.

## 1.158.1 — 2026-12-22

The last part of the safety check: about 80 lines of old code nobody used are gone. Nothing you can see changes.

## 1.158.0 — 2026-12-22

The seventh part of the safety check: things that did the wrong thing.

- **The toy stops sooner:** *I'm close* and a pause also end the soft wave in a quiet part, and *Feel it* never goes over your toy's saved maximum.
- **Reading files:** a broken MP4 no longer stops the reading, a failed save leaves no stray file, and *where it stopped* is kept per clip.
- **Playlists:** no list carries on by itself after a restart.
- **edit** writes the script's own kind (vibrator or stroker), whatever toy is connected.
- Export, upscale, the queue, the player and the toy setup: many small fixes.

## 1.157.0 — 2026-12-22

The sixth part of the safety check: the window and its words.

- **The app lock:** a trigger stops waiting for its key, dropped files are ignored, the tray icon says *Locked* while a job runs, and Esc closes the toy setup.
- **Wording:** Hero shows in the mini list, playlist names with & look right, old words from before are gone, and the two reset rows say they also switch censored mode off.
- **Window:** the close button stays above questions, a missing page part shows one plain line, a double click on the cards no longer goes fullscreen, and several small slips are fixed.

## 1.156.0 — 2026-12-22

The fifth part of the safety check: privacy.

- **An exported steamyscript carries no folder paths** any more, only file names. Funscripts were already clean.
- **Censored mode covers more:** upscale's target folder and its error texts, and export's still picture. Export's folder no longer shows as a tooltip.
- **Show in Explorer** passes the path as one piece, so a comma or a space in a folder name can't open the wrong place.
- The window's player opens only video files.

## 1.155.0 — 2026-12-22

The fourth part of the safety check: broken things and crashes.

- **The app lock stops the trigger keys** too: behind the lock only the stop keys work. Its choice now reads *After a Windows Restart*, and says that a normal shut down doesn't count.
- **The player's keys ignore Ctrl and Alt:** Ctrl + X is no longer Finish, Ctrl + = no longer raises the strength.
- **A damaged library file no longer stops steamytoy:** it is put aside (nothing is deleted) and an empty library starts; your folders stay set, so Resync brings the videos back. A file that is only busy for a moment is never touched.
- **Tap along sets the timing to what it measured,** instead of adding it to the old setting each time. Holding Space counts as one tap.
- **A clip with an upscaled copy** starts where you left it again.
- **edit:** the steamyscript card belongs to the script you chose; Save after a recovery asks for the place instead of failing.
- **What's new** shows every version properly, also older ones, and its search can be emptied with Backspace.
- Right-click menus scroll when the window is small, the upscale queue no longer hangs on "Running…", folders that point at each other no longer freeze the library, and "Stop making it?" closes when the script is done.
- Beat no longer crashes on a hand-changed file with beats out of order.

## 1.154.0 — 2026-12-22

The third part of the safety check: every script stays with its own clip. Beat, Hero and Fix write exactly what they wrote before.

- **Beat keeps time on videos with lower-quality sound** (22 or 11 kHz): before, it drifted away from the video, about 1.4 seconds after ten minutes. Videos with normal sound are read exactly as before.
- **The right script stays with the right clip:** a funscript dropped onto the player, a Make that ends after you switched clips, Fix's sliders and late answers, and steamyhero's songs no longer land on the clip or project that is open by then.
- **A cancelled Hero** no longer turns the next *Start over* into a Hero.
- **Fix's "+ a new one"** is only for the clip you pressed it on.
- **Two clips with the same file name** in different folders: a draft finds its own one.
- **An imported style** is used fully, like a click on one of your own, and keeps a Hero's settings.
- **Tapping the tempo** waits until the new script plays again, instead of changing it behind the compare switch.
- **Moving a Beat onto another cut** moves your own tapped tempo along.
- **Hero's beat count and ticks** show exactly the beats the script plays.

## 1.153.0 — 2026-12-22

The second part of the safety check: nothing of yours gets lost by accident.

- **One question before drafts go for good:** *Cancel* in gen and *Cancel* / *Delete drafts* on the export page ask first and say how many. The answer that keeps everything has the focus, so Enter or Space can't delete.
- **A double-click can't do both steps** of a two-step delete (*Forget*, *Delete all*, and the like).
- **Delete all leaves your upscaled videos and the app lock**, as its text always said.
- **Undo the renames** keeps the files that couldn't go back yet on its list, so you can try again.
- **edit:** a funscript that can't be read starts empty instead of being saved over with another script's points; a change made while saving stays "not saved"; opening two scripts at once can't mix them.
- **A script whose first save failed** says so and is saved again with your next change, instead of being lost when you leave the clip.
- **The blind test** keeps its tallies when a look-up fails.
- **steamyhero** saves the project you changed, also when you switch projects right after.

## 1.152.0 — 2026-12-22

A big safety check: the whole code read line by line and every button tried. This version fixes everything where the toy could start, run on or get too strong by itself.

- **Stop is always clickable**, also over the toy setup and every other popup.
- **A held trigger key stops when the PC locks** (Win + L, a Windows prompt, Ctrl + Alt + Del), instead of running on behind the lock screen.
- **The stop key always works**, also while a trigger waits for its key. Waiting for a key ends by itself after 10 seconds, and a stop key can't become a trigger's key.
- **Recording in edit ends with Stop**, with the video, and when you leave edit. Before, a mouse move after Stop drove the toy again.
- **After Stop nothing starts again by itself:** not when you let go of the bar under the video, not when a video reloads, and not the quiet-part pattern.
- **A toy that comes back doesn't pick up where it was.** A held Finish ends when the toy drops, and a toy that connects mid-video waits for Play, also in quiet parts.
- **Sound mode stops when the sound device goes away**, instead of keeping the last strength. Its "From" slider can't crash the listening any more.
- **One video's script can't reach another video:** a slow clip that answers late, a slider, a preview or a save for the clip before no longer land on the one that's open now. The same goes for vibe's mix sliders.
- **The gamepad does nothing behind the app lock or a popup**, except Stop.
- **A video that breaks stops the toy at once**, also on Loop.
- **Deleting the settings or loading a backup keeps the connected toy's limits.**
- **Home's stroker range** belongs to the toy it was opened for.

## 1.151.6 — 2026-12-21

- **Hero hits dots in several colours.** When a beat bar mixes colours (red, pink, white), Hero took the usual colour for the only one and left out part of the others. Now every colour counts.
- Videos with one dot colour play exactly as before.
- Make a Hero script again to get it; scripts you already have stay as they are.

## 1.151.5 — 2026-12-21

- **Deleting a clip's last script now clears everything kept for it:** how you set the player for that clip, its timing, the sound kept of it, and the note that it was exported. A clip that still has another script, or a funscript of its own, keeps its settings.
- What earlier deletes left behind goes the next time steamytoy starts.
- Fixed: a new script could say it was exported because an older, deleted one of the same clip was.

## 1.151.4 — 2026-12-21

- **Beat waits for the real drop.** When the bass runs up to a drop at the very end of a pause or a build-up, the big hit came one beat too early. Now your toy stays quiet until the drop lands.
- Most scripts stay exactly the same: it only happens in a few songs. Make a Beat script again to get it.

## 1.151.3 — 2026-12-21

- **The export popup stays open** while you pick something in it: the script, the format, the way or the folder. A click outside or Esc closes it.
- **The small chip beside the script's name says what you exported:** *exported: funscript*, *steamyscript* or both, *not exported yet*, and *changed since* when the script is newer than the exported file. In vibe and gen.
- **The export page's own player** shows Pause while it plays again.
- Exported as *Both* into a folder: delete the script in steamytoy and both files go to the recycle bin (before: only one).

## 1.151.2 — 2026-12-21

- **Hero plays every dot on a vibrator.** The top speed from the speed test no longer takes dots out of a Hero script. Beat, funscripts and strokers keep it.
- **Fast dots stay apart:** at about eight a second nearly all of them reach the toy as hits of their own (before: about half). That needs *Fast* sending and a quick Bluetooth link. Your toy's motor may still blur the fastest ones.
- Dots very close together play as short, clear on and off, whatever hit shape you picked. Your scripts stay as they are, nothing to make again.

## 1.151.1 — 2026-12-21

- **steamytoy never drops your toy by itself any more.** When Bluetooth stayed slow, it let the toy go to connect it again, even while a video played. Now the toy stays connected and keeps playing.

## 1.151.0 — 2026-12-21

- **Hero finds the dots first, all of them.** It learns what this video's dots look like (discs, hearts, hands, light cones, see-through ones …) and hits every one it finds at its middle. Everything else only comes on top.
- **Your dot can sit a little off:** the script comes out the same.
- **Ten hit shapes for Hero too:** Fade, Block, Spike, Peak, Step, Swell, Bell, Kick, Double and Throb, as in Beat.
- **Beat looks at every frame of the video** at the video's own frame rate, and catches quick cuts it missed. Its look takes about twice as long on a 60 fps video.
- **Placing Hero's dot:** the dot and the line's end stay on the picture, each moves on its own, and the card steps aside when a dot is under it.
- Make a Hero or Beat script again to get the new reading; scripts you already have stay as they are.

## 1.150.5 — 2026-12-21

- **Hero reads every beat of a bar that moves in small jumps** (a bar drawn at 30 frames a second in a 60 fps video). Before, it could miss half of them.
- **Slow, even beats stay:** a calm part with a beat every two seconds is no longer taken for a rest.
- **Beats packed close together** no longer turn into the gaps between them.
- **Hero reads each video at its own exact frame rate** (23.976, 29.97, 59.94 …), so nothing drifts in a long one.
- Make a Hero script again to get the new reading; scripts you already have stay as they are.

## 1.150.4 — 2026-12-21

- **What it saw folds** again, and it starts in *All settings*; its pin puts it in your sidebar.
- **The player stays in view while All settings is open:** the sheet covers only the video, so the script line, the play bar and its buttons stay usable.
- **The All settings button stands out:** the script's colour, an icon and the count as a badge.

## 1.150.3 — 2026-12-21

- **All settings fills its columns from the top:** a section only goes on in the next column when the one it's in is really full, also after a search or at another window size.
- **A section that goes on is easy to follow:** its head says *continues →*, and the next column starts with its name, an accent bar and *CONTINUED*.

## 1.150.2 — 2026-12-21

- **Style keeps all of its own settings together:** *It watches the video too*, *Three to feel*, *It learns you* and your styles' list (start with it, rename, share) are back in the Style section.
- **The pins for whole sections are always visible** in *All settings*; before, they only showed while the mouse was on a section's name.
- **All settings** covers the whole video area, its sections about as wide as the sidebar's. A section whose settings are all on your short list no longer shows there as an empty box.
- **The All settings button stays at the bottom of the sidebar** while you scroll, and shows as soon as a script opens.
- **A long section runs on into the next column** of *All settings*, so no column stays half empty; where it goes on, its name stands on top (*Your toy · continued*).
- **Nothing hides behind More** any more: every setting of gen's sidebar and *All settings* is always shown.

## 1.150.1 — 2026-12-21

- **Your own styles keep everything you set.** A saved style now also keeps *What Beat adds* (the switches you turned off), whether Beat watches the video, and how your toy plays it (Strength, Hit shape, Bump width, Curve …; not your toy's limits or timing). Styles saved before change only what they kept.
- **Saving a style is in the Style section** again, under your styles, not in *All settings*.
- **Calmer · Like this · Wilder** only pick: the video no longer jumps to the hottest part, plays 15 seconds and stops by itself.
- A style you just used no longer says it was changed.

## 1.150.0 — 2026-12-21

- **Every slider in Beat and Hero now does something.** A new check moves each control through all its positions and measures the script. What it found is fixed:
  - **Break strength** works: it sets how strong a break's soft waves are, the ones Beat adds while it watches the video and *Breaks › Waves / Hold*. *Breaks › Silent* now really keeps a break silent.
  - **Every beat between the drops**, switched off, now really hits every other beat in grooves and build-ups, at any Detail.
  - **Cut accents** works in drops too: the hits between cuts get a little softer, so the cut stands out.
  - **Skip long holds** switches again: it was tied to the Skip button of the first toy test and did nothing.
  - **Back to the default** keeps what Beat heard and saw in the video, so the switches that need the video keep working after it.
  - Controls that can't change anything here are hidden: *After a hit* and *Quick hits reach full strength* for Beat and Hero (they play without the hold), *Dynamics* for Hero.
- **Whole sections on and off your short list.** Every section in *All settings* has a pin for the whole section, also small ones. *Style*, *What Beat adds*, *The beat* and *On the beat?* can leave your short list for *All settings* and come back. Each *What Beat adds* switch can be pinned on its own.

## 1.149.1 — 2026-12-21

- **Bump width keeps the hit's shape.** It used to hold each bump at its top and then drop straight down, so every hit became a flat block. Now the whole hit is stretched wider: a hit that fades still fades, only slower. Bumps that reach each other still melt into one.

## 1.149.0 — 2026-12-20

- **Ten hit shapes for Beat.** *Hit shape › Shape* picks how each hit feels on a vibrator: Fade (new default: straight up, a short top, a long soft fall), Block, Spike, Peak, Step, Swell, Bell, Kick, Double and Throb. *How thick each hit is* sets their size. Every hit stays on the beat and never runs into the next one.
- **Back to the default really resets now.** With your own style starred it used to go back to that style; now every setting goes back to how steamytoy comes, and your style is no longer selected.

## 1.148.0 — 2026-12-20

- **Crisp hits, like Hero's.** A new Beat for vibrators draws every hit as a clean block (straight up, a short top, straight down) and plays it without the long hold, so hits stay thin and clearly apart. Stronger hits are a bit thicker than soft ones.
- **How thick each hit is**, the same slider as in Hero, is now in Beat's *Hit shape* card (20–300 ms, 80 by default). It takes the place of *Ring-out*. Older Beat scripts play as before until you make them again.

## 1.147.1 — 2026-12-20

- **Drops follow the bass.** 1.147.0 turned busy drops into a rattle of tiny hits. Now a drop only goes twice a beat where the bass itself does, and every hit keeps its full length. A hit holds as long as it did before 1.147.0 again.
- **Big and small hits** are gentler: the first hit of each bar is the strongest and longest, the others only a little smaller.

## 1.147.0 — 2026-12-20

- **Faster where the music is.** When a drop gets busier, a new Beat on a vibrator gets small hits between the beats too, so the toy speeds up with the song. A hit now lets go a little sooner when the next one comes right after it, so the motor can keep them apart.
- **Big and small hits.** In a drop each bar has a big, long hit on its first beat and smaller, shorter ones after it, instead of every hit at nearly full strength.
- Both are new switches in *What Beat adds*, on by default.

## 1.146.3 — 2026-12-20

- **Hits start where they did again.** 1.146.2's 50 ms head start for drops is taken back out: it didn't fix what you felt.

## 1.146.2 — 2026-12-20

- **Drops land on time.** A vibrator's motor needs a moment to spin up, most of all from standstill. A big hit that comes out of quiet (like a drop) now starts 50 ms early, so you feel it on the beat. Every other hit stays where it was.

## 1.146.1 — 2026-12-19

- **Tidier code.** Notes inside the code are written more plainly, and a stray working note left the repository. Nothing in the app changes.

## 1.146.0 — 2026-12-19

- **A blind test for your scripts.** A clip with two or more scripts has *Blind test* at the end of the script button's list. Two of them play as A and B, in a fresh order each time, without their names, colours or script line. Swap with A / B or V as often as you like, then say which felt better (or that they felt the same). Only then steamytoy shows which was which, and the list remembers how each one did. *Play it from now on* keeps the winner; *Done* goes back to what played before.

## 1.145.0 — 2026-12-19

- **Hero looks for the bar by itself.** When you click Hero on a video, it starts looking for the beat bar right away while you watch the card: the row or column where dots slide steadily, where they stop (the ring), and where they come from. When it finds one, the dot and its line are already placed; you check them, drag what's off, and press Make it. If the bar moves somewhere else later, each place gets its own dot. You can always place the dot yourself instead: touching it stops the search.

## 1.144.0 — 2026-12-19

- **Hero learns each video's dots.** Hero first takes the hits it's sure of, learns what this video's dots look like from them (their colour, and how much they stand out from the bar), then judges every other maybe-hit against that: something that looks like a dot comes in, a title or a shirt that only flashed goes. On six Cock Hero videos with handmade scripts it found more of the beats (70 → 72.5 %) and made up fewer hits (456 → 385); on one video twice as many. Hero scripts made before can be updated.

## 1.143.0 — 2026-12-19

- **Beat's eyes soften, never mute.** When Beat watches the video, a calm picture made some hits so weak (about a tenth of their strength) that a vibrator barely moved. Now the picture can make a hit softer, but never less than half of what the music gives; hot moments still get stronger. On 59 music videos the hits too weak to feel between the drops went from a quarter to 1 %. Beat scripts made before can be updated.

## 1.142.0 — 2026-12-19

- **Another cut finds its Beat.** Open a video without a script that is another cut of a video you made a Beat for (a longer intro, a shorter cut, a copy encoded again): under the cards steamytoy says which one it sounds like and how many seconds later the song starts here. *Use its Beat here* moves that Beat onto this video as a new draft, to a few milliseconds. The other one stays as it is. Found by the sound alone, never by the name.
- New steamyscripts keep a finer fingerprint of their video's sound (ten steps a second, no names, nothing that plays back) so they are found in other cuts.

## 1.141.0 — 2026-12-19

- **Beat is closer to handmade PMV scripts.** We put Beat next to 58 handmade scripts of music videos: people move about once on every beat, also between the drops, where Beat hit only every other beat. Now grooves and build-ups hit on every beat too, still softer than the drop. Timing was already right (the two sit about 2 ms apart).
- **A switch for it:** gen → *What Beat adds* → *Every beat between the drops*. Off brings back every other beat there. Beat scripts made before can be updated (Filters → *Can be updated*).

## 1.140.1 — 2026-12-19

- **One word per place.** Buttons, links, hints and messages now use the same short word as the top bar: *library*, *gen*, *edit*, *upscale*, *home*, *export* (for example *Open the library*, *Add to upscale*). The steamy names stay as the tabs' titles and headings.

## 1.140.0 — 2026-12-19

- **Sound mode follows quiet and loud songs alike.** Each part of the chosen range (bass, kick, voice …) now has its own auto level: a quiet song moves the toy as much as a loud one, a song with a weak bass still moves it fully, and after a loud song a quiet one comes back within a few seconds instead of about fifteen.
- **Steady hum stays still.** A soft gate listens for each part's own noise floor: a microphone's room noise, hiss or a steady hum no longer runs the toy (before, a steady sound was full strength). Real silence stays still as before.
- **Bass punch.** A sharp kick or bass drop gives a short extra push on top, about a tenth of a second.
- **Smoother start and calm-down.** The toy reacts within about 12 ms; *Calm down* is now a time, from 25 ms to about 0.75 s. Same controls as before.

## 1.139.0 — 2026-12-19

- **A sign for every kind of script.** Beside its colour, each kind has a shape and a letter: Funscript a square F, Beat a round B, Hero a triangle H, Fix a diamond X. On the library's tiles, in the queue and on the script button under the video, so they tell apart without colour too.
- **Suggestions are dashed until you keep them.** In edit, *Clean this part* and the check list's *Fix all* first show what you'd get as a thin dashed line over the script; nothing changes yet. One bar says what it is: **Keep it** (Enter) makes it so, Ctrl + Z takes it back, **Undo** (Esc) drops it.
- **Edit's check list in groups.** *too close · 52* instead of 52 lines: a click on a group steps through them one by one (‹ ›, *Fix this one*), *Fix all* proposes the whole group.
- **No drag without a click.** Strength's two grips in gen have a number with − and ＋ beside each (Shift: 10 at a time). One picked point in edit shows its time and height the same way: ＋ moves it a frame or one higher, or type the number.
- **What it saw.** When Beat watched the video, a card in gen's sidebar says what it saw: one small blurred still and three words each (what · from when · how sure), and every number says where it comes from: ■ measured, ~ guessed or ✎ set by you. A click opens it bigger; *No, it isn't* takes that thing out and Beat makes the script again without it. In censored mode no still shows.
- **Clearer empty screens.** The library says what's going on and offers one button: *No videos yet* (Add a folder…), *Nothing matches* (Clear filters), *Still reading*, and a hatched strip when a library folder is offline (its videos are kept; Look again).
- **When a setting applies.** The toy settings have a small grey line under the name: *this toy · at once*, *all your vibrators · from the next pattern*.
- Little loops beside the video (the Export dot and the like) hold still while a video plays.

## 1.138.0 — 2026-12-19

- **Run through a clip on its picture.** Move the mouse across a tile's picture in the library: the clip shows that moment, with a white line and the time. Leave the tile and its picture is back. The preview starts at the clip's hottest moment, and a small white tick marks that moment on the heat line.
- **Calmer tiles.** At rest a tile shows its picture, name, length, script marks, where you stopped (or the new dot) and the stars you gave. Plays, version and tags come back when you point at it.
- **Focus, selected, playing: three looks.** The arrow keys only move the white outline now; **Space** selects (a pink frame and a ✓), Shift + arrows still selects a row. The clip that's open has a white *playing* / *paused* label and its name in bold.
- **Share card.** Export → *Share card…*: a wide picture of the script's heat in five steps, with length, kind and toy, and *made with steamytoy*. No video, no file; *Copy the picture* puts it on the clipboard. The clip's name can be left out (it starts left out in censored mode).

## 1.137.0 — 2026-12-19

- **Tap the tempo.** gen's new card *The beat*: when Beat hears the wrong tempo, tap along (the button or **T**), halve or double it, and press *Beat one is here* on a downbeat. What you set becomes the script's beat; *back to what it heard* undoes it. *Click on the beat* lets you check it by ear. edit's grid then says *set by you*.
- **Pin and compare.** *Pin to compare* beside the script button keeps the line you have. Change a setting, then press **C** to feel the pinned one at the same second, and **C** again for the new one. The pinned line lies dashed on the script line.
- **Tap along.** Settings → your toy → *Timing* has a second test beside *Sync test*: the toy buzzes once a second, you press **Space** each time you feel it, and after 8 taps one button sets *Timing* to what you felt.
- **Parts without a script.** vibe's column shows what your toy does where the script has nothing for a while: *Rest*, *The music*, *A pattern* (a soft wave, on a vibrator) or *Skip ahead*. Those parts are hatched on the line under the video.

## 1.136.0 — 2026-12-19

- **The line under the video in five clear steps.** How wild each moment is now shows as five strengths in the script's own colour, from nearly dark to white-hot, instead of a soft glow. Easier to read at a glance, never a rainbow.
- **See who drives your toy.** Right after your toy's name in the top bar: *the video · Funscript* (or Beat, Fix, Hero), *a pattern*, *the PC's sound*, *the sync test*, or *stopped · the next start is soft*. Nothing drives = nothing shown.
- **Get your edit back after a crash.** If steamytoy closes by itself while edit has changes that aren't saved, the next start shows one line under the top bar: *Recover from 14:32* or *Not now* (it asks again next time). Recover opens the clip in edit with your work back, not saved yet.

## 1.135.0 — 2026-12-19

- **Filter by your toy.** The library's *Filters* has *Your toy*: *Plays on your vibrator* (or stroker), *Needs Fix first* (a stroker's funscript, on a vibrator) and *Not for your …* (only scripts for the other toy). It follows the toy you use now.
- **A fair *pick up again*.** home's *pick up again* and the library's *Continue watching* show a video once you're 30 % in (or 5 minutes into a long one), not when you're past 95 %, and forget it after 30 days. The right click's *Continue at …* still offers any spot.
- **Steady numbers.** Every number in the window takes the same width per digit, so a time, a % or a slider's value doesn't wiggle while it changes.

## 1.134.0 — 2026-12-19

- **After Stop, a vibrator starts softly too.** Strokers already did: the first Play after Stop now comes in over at least 6 seconds on a vibrator as well, whatever *Soft start* is set to.
- **Every steamyscript says which steamytoy wrote it**, inside the file, so a later steamytoy knows what it reads.
- **A hiccup never brings a catch-up.** When the PC stalls for a moment the toy simply goes on at the video's *now*; missed commands are dropped, never sent late in a burst. (It always worked like this; now the log says when it happened.)

## 1.133.0 — 2026-12-19

- **Pin whole sections.** In *All settings* a section's head has a pin too (point at its name): it puts the whole section on your short list, under its own small heading. The pin on that heading sends it all back. Unpin one setting of it and only that one goes back; the rest stay pinned. A section with nothing to show for your toy or script has no pin.

## 1.132.0 — 2026-12-19

- **The top bar is your command center.** The tab you're in has its own buttons right beside it, each group on a small dark plate: in gen *↶ ↷ · ＋ New script · Cancel · ⋯*, in edit *Copy · Paste · Delete*, in the library *Add a folder · Make scripts…*. gen's sidebar now ends at *All settings*: no more buttons at its bottom.
- **One Export that says what it exports.** The export tab is gone; one **Export** button sits left of your toy. It reads *this steamybeatscript*, *the edited script*, *save it first*, *being made…* or *3 drafts waiting*, and lights up in the script's colour only when there is something new to export. A click opens the same export popup as before; with nothing new it opens all your drafts.
- **tools ▾.** *upscale* moved into a small *tools* menu, with room for more video tools later. The numbers and arrows on gen and edit are gone.

## 1.131.0 — 2026-12-19

- **Hero listens to the song now.** New Hero scripts still hit exactly on the beat bar, but how hard follows the music: the drops hit full, a build-up climbs, the calmer parts and the breaks go softer. Beat's finale is in too (the last fifth climbs, holds back two bars, the last 10 seconds are the strongest), and every hit about 20 % stronger. Each is a switch under *How strong* in Hero's sidebar, with **Edge mode** beside them: every other drop held back, the last one always hits. Hero scripts made before stay as they were.
- **On the beat? for Beat.** Feels a whole Beat early or late? *On the beat?* in All settings moves the whole line, −300 to +300 ms, like Hero's. Only that script moves; your toy's timing stays.
- **Every section in its own box.** In gen's sidebar and in All settings each section has a thin frame in the script's colour, so you see at a glance where one ends.
- **Fun says what Fix would change.** A handmade funscript for strokers playing on your vibrator: Fun's card now lists what Fix would change (*Tiny quick moves · 1 spot* …) before you press *Fix it →*.

## 1.130.6 — 2026-12-19

- **AI view stays the way you set it.** A fresh Hero script showed its dot blinking by switching AI view on, and that was kept as your choice, so Beat then opened with it on too. Now Hero turns it on only for that moment.
- **Fix's Timing is back in All settings.** It sat in a hidden box and never showed there.
- **All settings is as wide as what's in it.** One column of settings, one column wide; the width follows your search too.

## 1.130.5 — 2026-12-19

- **A steamytoy with its own data folder.** Started with `--data="<folder>"` (for example from a shortcut), steamytoy keeps everything in that folder: settings, library, scripts' drafts, AI files, window memory and logs. Two shortcuts can be two separate steamytoys, say one for you and one to try things as a new user. Only one runs at a time.

## 1.130.4 — 2026-12-19

- **Dragging Hero's dot always moves it.** Dragging the dot onto the bar later in the video made a second dot from that moment, and the part before was still read where the dot had been, so Hero went wrong there. Now the dot moves. A bar that really jumps gets its new dot from the card's *＋ A new dot from here*.

## 1.130.3 — 2026-12-19

- **Hero's dot, calmer.** The loupe is gone. The words on the dot and the line go away once you've placed them, and the dot and the line turn green instead.
- **Make it always works once a line is set.** A dot without a line of its own (say the one at 0:00 when you set the line at a later dot) takes the line of the nearest dot. Before, *Make it* stayed grey with no reason given.

## 1.130.2 — 2026-12-19

- **What a script kind needs comes first.** On a new PC the first click on Hero opens a download window for FFmpeg (it comes with the two small AIs) and Hero starts by itself once it's here; before, *Make it* said "Nothing bursts inside your dot". Beat asks once too: download its helpers, or go without them.
- **The loupe fits the dot.** While you place Hero's dot, the loupe zooms out as you scroll the dot bigger, so the whole ring always shows in it.

## 1.130.1 — 2026-12-19

- **The password switch on the first-start screen works.** Its window opened behind the first-start screen, so nothing seemed to happen. It now opens on top.

## 1.130.0 — 2026-12-19

- **The mix: more music or more action, while it plays.** A Beat steamyscript now knows why each hit is there: the beat, a drop, what's shown in the video, or your own hand in edit. In vibe's column two sliders, *Music* and *Action*, make those hits stronger or softer, up to 150 %; pull one to 0 and it's off, so you feel only the beat or only what's shown. *as made* puts both back. The mix is kept in the script, so it plays the same everywhere, and an exported funscript is exactly the mix you hear.
- **The beat lives in the file.** A Beat steamyscript keeps the song's tempo, every beat and the downbeats. edit snaps its dots to that beat straight from the file, without listening again, and draws the downbeats. Exported funscripts stay plain: the beat stays behind.
- **A script finds its video.** A steamyscript keeps a small fingerprint of its video: its length, its size and the shape of its sound, no names. Rename the video or move it to another folder, and its drafts and steamytoy's own scripts still find it.

## 1.129.0 — 2026-12-19

- **Playlists in vibe.** vibe's column has two tabs: *Playlist* and *All videos*. Make as many playlists as you like, give them names, drag the videos into your order, shuffle and repeat. *Watch later* is always there; a video leaves it once it has played. In *All videos*, ＋ add puts a video into the playlist you're looking at.
- **Into a playlist from the library.** Drag a video and the sidebar that slides in has *Add to a playlist* with your playlists and *New playlist*; or right click a video → *Add to playlist* → its name. Playlists replace *What plays next*: what was in it is now in *Watch later*.
- **A video you take into gen plays alone.** The playlist waits in vibe and goes on when you come back.
- **Hero's dot and line lie on the video.** Drag the dot onto the ring and pull the line's end to where the beats come from; the loupe shows while you drag, and scrolling sizes the dot. The words stay on the picture, a small card ticks off what's done, and *Make it* waits until both are placed. Drop the tool somewhere else later in the video and a new dot starts from that moment.
- **Stop holds.** After Stop, a script stays stopped until the video has really paused, also when the window is slow to answer.
- **Vibrator scripts export as `.vib.funscript`**, so other players never take a vibrator script for a stroker one.

## 1.128.0 — 2026-12-18

- **A jump in the video comes in softly.** When you jump to another spot or swap the script while a vibrator plays, the toy climbs to the new strength over a moment instead of slamming in. A stroker glides to the new spot no faster than half its top speed.
- **After Stop, a stroker always starts gently.** The first Play after Stop grows the strokes over at least six seconds, whatever the soft start is set to.
- **The toy stops by itself if steamytoy freezes.** Every vibration has to be renewed within 0.6 s; when steamytoy stops renewing it (a frozen window, a hang), the toy goes quiet on its own.
- **Hero's loupe.** While you place the dot, a small magnifier beside the mouse shows the picture three times as big with a crosshair and your dot, so it sits right on a small ring. In censored mode it stays covered.
- **Hero rests where there is no rhythm.** Three lone flashes in a quiet stretch are no beat any more: the toy rests there. Your own ＋ hits always stay.
- **Sliders answer faster.** gen waits a shorter moment after a slider moves, and an answer that comes back after a newer change is thrown away, so the line never jumps back to an older setting.
- **Safer saves.** Every script steamytoy writes is read back before it takes the old one's place; if it doesn't read right, the old one stays. steamytoy keeps the last good version of its own drafts, and it goes with the script when you delete it.

## 1.127.1 — 2026-12-18

- **You always see which file plays.** A small chip after the clip's name says *steamyscript* (in the script's colour) or *funscript* (plain grey), in gen and in vibe's column.

## 1.127.0 — 2026-12-18

- **steamytoy has its own script file: the .steamyscript.** Inside it is a normal funscript, plus what steamytoy knows about it: which toy it's for, how it was made, every hit with its shape, the song's parts, the version it made before you changed it, extra motors and the fastest move. The name stays plain, `Clip.steamyscript`; a second one is `Clip (2).steamyscript`. New Beat, Hero and Fix scripts are steamyscripts.
- **Export as a funscript, a steamyscript or both.** steamyexport and the export popup ask which: *Funscript* for every player and for uploading, *steamyscript* with everything steamytoy knows, or *Both* side by side. A funscript from a steamyscript is always plain and safe to share: whole numbers from 0 to 100, in order, never two points at once, no folder paths from your PC, and it is checked to feel the same before it's written. Extra motors go out as their own funscripts.
- **steamyscripts play anywhere.** A steamyscript beside a clip plays like a funscript, also one somebody gave you. A steamyscript and the funscript exported with it count as one script in the clip's list.
- **steamyedit knows what's inside.** With a steamyscript open, a new card shows its hits and the toy it's for, and lets you give every hit one shape (Spike, Block, Swell, Fade, or back as made), make every drop or break stronger or softer at once, compare your edit with the version steamytoy made or go back to it, and smooth curves between picked points. steamyscripts keep half steps; a funscript gets whole numbers when it's written.
- **Safer on a stroker.** A steamyscript knows its fastest move, so steamytoy says once when that's faster than your stroker is set to (the guard slows it down, as always). A steamyscript's air line drives the air pump.

## 1.126.1 — 2026-12-18

- **The buttons beside the tab you're in look like steamytoy now.** No grey box: plain words on the bar, with the script's colour as one line under them. Pointing at one splits it into cyan and magenta for a blink, and a white line grows under it.

## 1.126.0 — 2026-12-18

- **gen's sidebar is a short list.** It only holds what you use: your pinned settings, and the cards a script is about (Beat's *Style* and *What Beat adds*, Hero's *On the beat?*, Fix's own list). Beat starts with Strength, Dynamics and Drop pinned, Fix with Strength; Hero keeps a short list of its own. *What Beat adds* is a row of small buttons now, and the sidebar no longer scrolls.
- **Everything else is in *All settings*.** The button under the list opens one sheet beside the sidebar, in columns, with a search on top. Pin a setting there and it moves into your short list, for every script of that kind. *Set it for me*'s switches and your own styles are in there too; the button itself stays under Style. Esc, × or a click on the video closes it.
- **One way to export from gen.** The foot is *Cancel · Edit → · Export*; Export opens the export popup. *Fast export* and its line are gone, since the popup does the same.

## 1.125.0 — 2026-12-18

- **Scripts for strokers again.** Fix, Beat and Hero make scripts for strokers too. Each of their cards in gen has two buttons, *vibrator* and *stroker*; the toy that's connected is marked, and a click on the card itself makes it for that toy.
- **Beat for a stroker** lands every stroke's bottom on the beat, slams in the drops, waits at the top in a break and speeds up at the end of a build-up. On a fast song it strokes every other beat.
- **Fix for a stroker** keeps a stroker funscript's rhythm and makes it gentle for your toy: too fast strokes start down a little earlier, tiny shaking goes out, and it can use your toy's whole way.
- **Hero for a stroker:** one stroke on every beat of the bar, the bottom on the beat. Beats too close for a whole stroke are left out, so it never makes half strokes, and where the bar stops it waits in the middle.
- **Every new stroker script stays inside the stroker guard,** with the gentle top speed and the soft pause as always. Stroker scripts from before 1.109.0 still play as they were made.
- *Set it for me* stays for vibrator scripts for now.

## 1.124.0 — 2026-12-18

- **Undo, redo and the tab's own buttons, right beside the tab you're in.** In library, gen and edit a small strip grows out of the white tab: ↶ ↷ first, then only what that tab does itself – library: *Add a folder* and the queue; gen: *＋ New script* and *Set it for me*; edit: Copy, Paste, Delete and *Clean this part*, moved up from edit's tool row so nothing is there twice. Every button is always there and greyed when it can't do anything, so nothing jumps. When the window is narrow the buttons fold into ≡, with their keys.
- **gen has real undo now.** Ctrl + Z and Ctrl + Y walk back and forth through every change to the script you are making, one step at a time.
- **The app lock:** Ctrl + L locks steamytoy, and the recovery code has a Copy button.

## 1.123.0 — 2026-12-18

- **Lock steamytoy with a password.** The first start and *Settings → Privacy & backup* offer an app lock. When it is locked, nobody sees or does anything in steamytoy without the password: a plain grey screen with one field, no name, no logo, and the task bar just says *Locked*. Locking stops the toy and pauses the video.
- **You choose when it locks:** every start, only after Windows restarts, or only when you lock it yourself with the lock button beside the gear.
- **Three wrong tries and it waits** 30 seconds, then a minute, 5 and 15 minutes.
- **Forgot it?** At the setup steamytoy shows a recovery code once: write it down. It opens steamytoy and sets a new password, with no internet. The password is never stored, only a salted fingerprint of it.

## 1.122.0 — 2026-12-18

- **Script marks on the tiles.** Every script a video has is a small mark under its ＋, in its kind's colour, with the toy it was made for in its corner. The filled one is what plays. Point at one for its name; a click plays the video with that script. The first start and *Settings → Scripts* explain the marks.
- **Drag a video, the queue comes to you.** As soon as you drag a video in the library, *Make steamyscripts* slides in over the tiles without moving them. Drop the video in and it becomes the open sidebar.
- **Beat, Fix or Hero for many videos.** While you drag, the sidebar shows three fields, Beat · Fix · Hero: drop a video on one and it gets that kind. *Make* on top sets the kind for every waiting video, and a click on a video's mark changes just that one. Fix is made right in the queue. A Hero waits for its dot: its button opens the video in gen, ready for the dot.
- **Fix a Hero script while it plays.** Point at the script line: a small square **＋** sits on the white line. Click it and a hit lands there; inside a hit it turns into **−** and takes that hit out. Your hits have a white dot, a hit you took out stays as a faint dashed ghost. *What plays* switches between yours and how Hero made it, with *Undo* and *Back to how Hero made it*. How Hero made it is always kept with the script.
- **Export is a button with a popup.** The *export* tab drops a small popup right under it: the script, the four ways and the folder, then *Export*. It is grey on home, library and vibe and while nothing is new; when you make or change a script it wakes up, and after the export it is grey again until you change something. *All drafts…* still opens the full list.

## 1.121.0 — 2026-12-18

- **Hero's hits keep their thickness.** At a big thickness the hits used to break apart or get shorter. Now each hit is as thick as you set it, and only where two would touch they melt into one long vibration.
- **Bump width works.** Wider bumps stay at their top longer, and bumps that reach each other melt into one. Each one still starts on the beat.
- **Hero remembers your thickness.** With *Use these for every Hero script* on, every change to the thickness or the shape is kept for the next Hero script.
- **Script versions in plain words.** A tile's script tag no longer shows a bare number; the line under the title says *script version 23*. Hero scripts have their own version now.
- **Fix asks nothing.** Fix turns a stroker funscript into a vibrator script right away, and a Fix from a tile or a Fix draft opens straight in gen.
- **No other script line while one is made.** While Beat or Hero makes a script, the line under the video stays empty.
- **The library, tidier.** *Resync* and *Check scripts* are real buttons next to the folder button. The sync note sits on the right of the saved searches' line, so the tiles no longer jump, and it says *synced just now* after a sync. A saved search has an × to delete it. The number on *Make steamyscripts* is easy to see in every colour mode, and the pictures start bigger.
- **Your own folders only.** steamytoy reads the video folders you add and nothing else. Another program's media library in your folder list is left out, and steamytoy never writes into it.
- **A clean start.** steamyhome fades in once it's ready, instead of showing empty boxes for a second.
- **Quicker lights.** While a video plays, the colours come back faster when you move the mouse and leave faster.
- **No battery notes.** The battery stays in the top bar, without pop-up notes.
- Beat now says *about a minute*: it watches the video, so it takes longer than seconds.

## 1.120.1 — 2026-12-15

- **Hero's hit shapes stay in order** where hits come very close and unevenly: a soft tail never reaches back over the next hit.

## 1.120.0 — 2026-12-15

- **Hit shapes for Hero.** Under *How thick each hit is* you now pick how each hit feels: Block (as before), Spike (a soft rise, a sharp top, a soft tail), Peak (builds up to the beat, fades out slowly) or Step (a softer shoulder before and after the full hit).
- **Use these for every Hero script.** One button keeps the thickness and the hit shape, and every new Hero script starts with them.
- **Hero keeps close hits.** Where two dots come close together, Hero kept only every other one; both are hits now.
- **No hits during a title.** Once the line has seen the dots, the ring no longer makes up hits where nothing slides along the line, like a video's title at the start.
- **A clear line while you place it.** The line runs from your ring to the arrow as you move the mouse, and the old script under the video is hidden while you place the dot.
- **The progress no longer hangs at 92 %.** Hero reads your dot twice (the ring and the line); each read now fills its own half of the bar.

## 1.119.2 — 2026-12-15

- **Hero's line works on faint rings.** Where the ring is hard to see, Hero threw out the line's right hits because the ring alone couldn't confirm them. The line now counts on its own wherever a dot clearly slides along it, and where the line sees no dots at all, it also stops the ring from making up hits (a video's first part without a bar stays quiet now). Make the Hero script again to get it.
- **The second click is an arrow.** While Hero asks where the dots come from, the mouse is an arrow that points at your ring.

## 1.119.1 — 2026-12-15

- **Hero's line can't make a mess any more.** A line that pointed a bit off, or over a busy picture, made hits out of the picture moving behind it. Hero now uses the line only where its hits come at a steady pace that fits what the ring sees, and it tries the straight ways left, right, up and down too, so your click is a hint, not a must. Elsewhere it reads the ring as before. Each hit is timed by the line again, without the extra step that made them wobble. Make the Hero script again to get it.

## 1.119.0 — 2026-12-15

- **Hero follows the dots along their way.** After the ring, Hero asks for one more click: where the dots come from. It then follows every dot along that line into the ring, so a scene cut, a flash or a picture that changes behind the ring can't fake a beat or hide one, and two dots of different colours both count. Where the line shows nothing, Hero still reads the ring as before. Place the dot again and make the Hero script again to get it.
- **The toy gets a quick Bluetooth link.** Windows sometimes kept the toy on its slow Bluetooth timing, and on a fast script hits ran together until the link broke. steamytoy now keeps asking for the quick timing, and if it stays slow it reconnects the toy once by itself. On a slow link it sends one command at a time, and the toy line says *slow link*.

## 1.118.3 — 2026-12-15

- **A Lovense toy no longer chokes on fast hits.** Two levels sent a few milliseconds apart went to the toy in the same Bluetooth moment, and on a dense script the toy fell behind: hits ran together and some went missing, while the timeline looked right. Now each level waits for the next free moment and for the toy's answer, and a newer level replaces one that is still waiting.
- **Hero's hits end at once.** A hit drops straight to nothing instead of over 30 ms, so each hit is one command on and one off. Make a Hero script again, or move *How thick each hit is* once, to get it.

## 1.118.2 — 2026-12-15

- **Hero's hits, steady.** Where the ring stays filled for a few frames on each beat, Hero picked any one of them, so the hits wobbled by up to a tenth of a second and felt scrambled on the toy. Each hit now lands on the first frame the ring fills. Make a Hero script again to get it.

## 1.118.1 — 2026-12-15

- **Hero misses fewer beats.** A beat that landed right on the edge of one of the 10-second stretches Hero reads (0:10, 0:20 …) was lost, and a clear beat over a scene that looked different from the rest of its stretch could be missed too. Both are found now. Make a Hero script again to get them.
- **An exported steamyheroscript stays a steamyheroscript.** Exported as `Clip.vib.funscript`, its tile in steamylib said steamybeatscript; it says steamyheroscript now.

## 1.118.0 — 2026-12-15

- **Folders from a folder list file.** A library folder with a `.folders.json` file in it (format `folders`, version 1) shows that file's folders in steamylib's folder list: their names, colours and nesting; a video in two folders shows in both, the others under *In no folder*. Real subfolders still show beside them. steamytoy only reads the file and never moves a video, so a flat folder of videos sorted by another program stays as it is. A folder without the file works as always.

## 1.117.11 — 2026-12-15

- **Scripts kept for testing beside a clip can be left out.** Name words listed in `skip tails.txt` in steamytoy's data folder (one per line): a `Clip.<word>….funscript` beside a video is then not shown as one of its scripts.

## 1.117.10 — 2026-12-15

- **Hero reads the bar better.** It learns what a beat looks like per stretch of the video, so a ring over a changing picture no longer loses its beats, and a beat is never counted twice.
- **Hero, calmer to make.** While you place the dot the sidebar shows Hero (no Beat offer), the player doesn't jump when it starts, the finished script starts from 0:00, and Beat's *Style* isn't shown for Hero.
- **Closing with a draft open** also offers *Cancel the script and close*.

## 1.117.9 — 2026-12-15

- **Hero plays only the bar's beats.** A switch under *What Beat adds* that was left on let Beat write the script and fill the bar's gaps with hits of its own. Now a steamyheroscript is always one hit per beat of your dot, nothing else; *What Beat adds* isn't shown for Hero.

## 1.117.8 — 2026-12-15

- **Hero's dots, simpler.** No more *＋ The bar moves here*: click the ring where the bar is right now. A click near the dot moves it; go on to where the bar jumps and click it there, and a new dot starts from that moment. × in the list takes one away.

## 1.117.7 — 2026-12-15

- **A warning for sound steamytoy can't play.** A video whose sound is AC-3, E-AC-3, DTS or TrueHD plays silent in steamytoy's player. Now a note on the video says so. Beat still hears the sound and makes its script.

## 1.117.6 — 2026-12-15

- **A deleted script leaves nothing behind.** When a clip's last Hero script goes, its dots and Hero's readings of the bar go too, and Hero starts with an empty picture. When a clip's last steamyscript goes, what Beat's eyes and ears noted about it goes as well.
- **Tidier at every start.** What older deleted scripts left behind (notes, Hero's readings, the sound of videos that are no longer in your library) is cleaned up when steamytoy starts, and so is what each clip remembered once it has left the library.

## 1.117.5 — 2026-12-15

- **Deleting a script takes its exported copies along.** A script you exported with *Only the script, into a folder* left its copy behind when you deleted the script in steamytoy. Now the copies go too, into the Windows recycle bin. A copy you changed since stays.
- **Exporting again replaces steamytoy's own copy** in that folder instead of adding “ (2)”, “ (3)” … The old one goes to the recycle bin. A handmade script of that name is never replaced.

## 1.117.4 — 2026-12-15

- **Hero: a new dot takes the time you click it.** Press *＋ The bar moves here*, go on to the moment the bar jumps and click its ring there: the dot starts from that moment, not from where you pressed the button. Its time runs along while it waits.

## 1.117.3 — 2026-12-15

- **Hero's second dot works.** 1.117.0 threw a dot away when its bar hardly stood out from the picture, and missed beats in the first part too. Now a dot only stays quiet when its beats don't look alike at all, and every beat 1.116.3 found is back. Hero reads your clip fresh.

## 1.117.2 — 2026-12-15

- **Support steamycorner:** steamytoy stays free and without ads. If you love it and want to help, *Settings → About* and the README have a link to steamycorner on Fansly.
- The list of AI models in the licences names only the ones steamytoy still downloads.

## 1.117.1 — 2026-12-15

- **steamylib has a steamyheroscript chip** beside the other kinds, in red. A clip's second Hero script no longer counts as a steamybeatscript (the number at the end of its name hid what it was).
- The README, the guide and the help texts now describe Hero, and no longer Pro's old ways.

## 1.117.0 — 2026-12-15

- **Hero: a dot for every place the bar goes.** When the beat bar jumps to another spot during the video, go to that moment, press *＋ The bar moves here* and click it there. Each dot is listed with its time; click a time to jump there, × to take it away. Hero reads once you press *Make it*.
- **No made-up beats.** Where your dot sees no bar (the bar moved away, a fade, the end), Hero stays quiet instead of finding beats that only look a little alike.

## 1.116.4 — 2026-12-15

- **Hero has its own colour everywhere.** steamylib's tile and the player's colour bar say steamyheroscript in red, no longer steamybeatscript in violet.
- **Making a Hero script says so.** "Making the steamyheroscript" with its own steps (Reading your dot), and it no longer watches the whole video first.
- **Cancel stops at once.** One press stops a Hero script while it's made.

## 1.116.3 — 2026-12-15

- **Hero reads your dot far more exactly.** It first learns what the ring looks like on a beat (on most bars: the dot sitting right in the ring), then finds every frame that looks like that, to a fraction of a frame. Fast stretches with dots a sixth of a second apart are no longer lost, and a dot leaving the ring no longer counts as a beat. Reading takes a little longer.
- **How thick each hit is.** A new slider under *On the beat?*: from a short tap (20 ms) to a long buzz (300 ms).

## 1.116.2 — 2026-12-15

- **Hero's beats don't run together any more.** Each beat is a short, sharp spike now, and the toy plays them as they are, so fast stretches stay separate hits instead of one long buzz. Once you switch on something in *What Beat adds*, it plays like Beat again.
- **Hero is in steamylib's ＋ script menu**, next to Beat and Fix. It opens the clip in gen, where you click the beat bar's ring.

## 1.116.1 — 2026-12-15

- **Hero follows the bar strictly.** A new steamyheroscript is one hit on every beat of your dot, all the same strength, and nothing in between. Beat no longer skips beats or makes some hits softer. *What Beat adds* and *Style* start all off for Hero; switch one on and Beat adds it on top. *Strength* still sets how strong the hits are. Changing them for Hero leaves your Beat settings alone.

## 1.116.0 — 2026-12-15

- **Hero: you place the dot.** A click on the red Hero card pauses the video and asks you to click the beat bar's ring, the spot the dots run into; scroll to fit the dot to the ring. Hero reads only what bursts inside your dot, so it works with any cockhero bar: any colour, any shape, anywhere on the picture. Your dot is kept per clip.
- **On the beat?** After Hero made its script, the AI view turns on by itself and your dot blinks on every beat Hero read. Too early or too late: move the whole line with the slider (−10 / +10 ms, Back to 0) at the top of the sidebar, or drag the red beats above the script line sideways. *Move the dot* places it again.
- **Hero's hits sit exactly on the beats** and follow the line when you move it; before, a hit could slide onto a drum hit nearby.
- **The window is red from the first click on Hero**, also while it reads your dot, and the sidebar says Hero, not Beat.
- Beat's update offer no longer shows on a steamyheroscript.

## 1.115.0 — 2026-12-15

- **steamyheroscript, for cockheroes.** A fourth card in gen, **Hero**, in red. It finds the video's beat bar by itself (dots sliding into a ring), and every dot that reaches the ring is one hit. Where the bar has no dots, the toy rests. Everything else is Beat: song parts, what's shown, the cuts, the finale, and all of Beat's switches. A video without a beat bar says so.
- **The blink.** With the AI view on, a red ring sits on the video's own ring and fills on every beat Hero read, so you can see that it matches. While Hero makes its script, the steam and STEAMING are red too.
- **Beat's card no longer says "no AI" by mistake.** It asked before steamytoy had looked for the small AIs and never asked again.

## 1.114.0 — 2026-12-15

- **upscale cleans first.** Small, often shared clips are full of blocks and grain, and the AI made those bigger too. *Clean it first* takes them out before (Auto: only where a clip needs it · On · Off). Before and after shows it cleaned too.
- **Pick the look for me.** Pause a picture and it tries every look you have on it, one after the other. Each one gets two bars you can watch fill: how much sharper it is than plain enlarging, and how true it stays to the original. The best one is marked and picked; a click takes another.
- **Goes on where it stopped.** A video you stopped halfway goes on from there next time (same settings), instead of starting over. The queue says how far it got.

## 1.113.2 — 2026-12-15

- **Before and after on a finished copy.** In *upscale*, pause the original of a video that's done and drag the line: the right side is your real copy at the same second. Before, the line only showed a test picture while the video was still waiting.

## 1.113.1 — 2026-12-15

- **Fix's list is tidy again.** Since 1.109.0 the switches of *Fix found …* sat in the middle of their rows and pushed the words aside. Each row has its name, its number and its switch again.

## 1.113.0 — 2026-12-15

- **Set it for me watches too.** It rates the video as well: strong where something is shown, on the cuts and at the end. Before, it measured only against the music and pushed those back.
- **Three to feel.** After *Set it for me*: *Calmer · Like this · Wilder*. Each plays 15 seconds of the hottest part on your toy, and your pick stays.
- **It learns you.** Your picks among the three, the scripts you export, *I'm close* and *Rest* tell it what you like, and *Set it for me* leans that way. It stays on your PC; *Forget what it learned* starts fresh.
- Each of these has its own switch under *Set it for me*.
- **Update to the newest Beat.** An older Beat script shows one button on top of gen's sidebar, with *Never show again*. steamylib doesn't ask any more.

## 1.112.0 — 2026-12-15

- **Cuts on the beat.** PMVs are cut on the beat. A cut that lands on a hit makes it an accent, and where the cuts come faster than usual, every hit is a step stronger.
- **The speed of the action.** Hard, fast action hits stronger and snappier. In slow motion or a still shot there are fewer hits, and they ring out longer.
- **What Beat adds.** A new card on top of gen's sidebar, above *Style*: one switch for each thing Beat adds to the song (what's shown, the spikes, the cuts, the action, the finale, 20 % stronger). Switch them all off and Beat goes by the song alone. Your choice counts for the next scripts too.

## 1.111.1 — 2026-12-15

- **Right on the beat.** The full hit for bare boobs, an ass or a pussy lands on the beat where it shows. There's no quiet beat before it any more, which made it feel one beat late.

## 1.111.0 — 2026-12-15

- **A spike every time.** Bare boobs, an ass or a pussy get a full hit every time they come into view, not only the first time. The first time is still four full beats.
- **Beat from a tile opens in gen.** *Beat* in a tile's ＋ list opens the clip in gen and starts making the script there, with its wait on the video. *Fix* from a tile still stays in steamylib.

## 1.110.0 — 2026-12-15

- **Save it for the end.** On a vibrator the last fifth of a video climbs, whatever the song does. Two bars before the last 10 seconds it holds back, then the last 10 seconds are the strongest of the whole video.
- **The first time counts.** The first time the video shows more than ever before (the first bare boobs, the first ass, the first pussy), Beat goes quiet for a beat, then hits at full power for four beats.
- **Stronger hits.** Every hit of a Beat script is about 20 % stronger. The strongest ones stay apart, nothing gets cut off.
- Beat scripts you have can be updated to get all three.
- **The steam's colour.** While a script is made, the steam has the script's colour, no longer a warm gold.

## 1.109.2 — 2026-12-15

- **The steam is back.** While Beat makes a script, the player steams again; it only did that for Pro. The text in the middle is smaller, and STEAMING has the colour of the script being made.

## 1.109.1 — 2026-12-15

- **Your other programs' AI files stay.** The deletes in *Settings → Privacy & backup* leave a JoyCaption folder in steamytoy's AI models alone now, in case another program of yours uses it. *Old AI models from Pro* and *Delete all* used to take it too.

## 1.109.0 — 2026-12-14

- **One thing, done well.** steamytoy makes scripts for vibrators now, from the music. It's a smaller, simpler app.
- **Pro is out.** The big AI that wrote scripts from the picture is gone, with its cards, settings and its 10 GB download.
- **No new scripts for strokers.** Beat and Fix are for vibrators only. A stroker still plays every script made for strokers, with the same gentle top speed, soft pause and *Stop*.
- **Every script you have stays.** Scripts from Pro, scripts that follow a voice and Beat's old ones for strokers still play. You can rename, edit, export and delete them. In gen they have one card, *Plays as it is*.
- **Two small AIs.** One hears the beat, one watches the video. Who made them and the download (about 0.3 GB) are under *Settings → Scripts → What they are*, and *Use AI* switches all of it off.
- **Treats for Beat.** The hearts come with a Beat script now, when its AI watched the video.
- **Three cards instead of four** on a video without a script: Fun, Fix and Beat.

## 1.108.0 — 2026-12-14

- **The beat stays the beat.** On a vibrator the waves, thrusts and long hits of 1.107.0 are gone. Every hit sits where the song has it, and only its strength goes with the picture.
- **Big steps.** From light to full power: clothed tits, clothed crotch, bare tits, a naked ass, an ass that shows everything, a pussy. It changes exactly as long as you see it.
- **No long blocks any more.** "Hit, hit, looong" and the long finale broke the rhythm, so they're out, in every Beat script for a vibrator.
- **AI view is on the cut.** The boxes came a picture or two too early and sometimes twice. Both are fixed, and the script changes on the right picture too.
- Update a script you have to get it. Scripts for strokers stay as they were.

## 1.107.0 — 2026-12-14

- **Every picture has its own feel.** On a vibrator Beat changes with what's in view: soft round waves for tits, a smack that jiggles back for an ass, a smack and a wave for both, quick thrusts for sex, and long deep hits at full power for a pussy.
- **Only while you see it.** The feel starts and ends with the picture, also between two cuts.
- **The song's rhythm stays.** The hits are still the song's. The picture only changes how they feel.
- **No big hits out of nowhere.** The two long hits at "the hottest moment" are gone. In a calm part everything stays close to the song.
- **Better eyes.** A bigger AI looks along on your graphics card and finds things the small one misses. On a slow card it's left out, so you don't wait longer.
- **AI view for Beat.** Switch on *AI view* under the player in gen and you see boxes around what Beat saw.
- All of it needs Pro's files. Update a script you have to get it. Scripts for strokers stay as they were.

## 1.106.0 — 2026-12-14

- **Beat bounces along.** When something in the video goes up and down again and again, a vibrator does it too: hard down, light back up, as often as it bounces, on the song's beat.
- **Close-ups hit harder** and ring out longer than something small in the background.
- **It teases in steps.** While everything is covered, the soft waves get stronger the more there is to look at.
- **The hottest moment.** Beat finds it, goes quiet right before it, and then hits twice, long.
- **No second look.** The cuts of the video are found in the same go, so the script doesn't change a little a few minutes later any more.
- **Says clearly where AI helps.** The eyes are a small AI (NudeNet), and another one finds the beat. Both run on your PC and have a switch under *What it heard*. The hits themselves are written without AI.
- All of it needs Pro's files and takes hardly longer than before. Update a script you have to get it. Scripts for strokers stay as they were.

## 1.105.0 — 2026-12-14

- **Beat watches the video.** Until now it only heard the song. With Pro's files on your PC a small AI looks at the whole video first, 20 times a second, and plays its story: it teases while everything is covered, holds its breath, and hits when something shows. A quick flash is one hard hit. It takes about 20 seconds for a 3 minute video, only the first time, and everything stays on your PC. Switch it off with *Watch the video* under *What it heard*.
- **Six moves instead of one.** Soft waves that tease you, a climb, a reveal, the straight beat, an almost that stops right before it, and a finale with long hits close together. Without Pro's files Beat uses them by the song alone.
- The hits stay on the song's beat. Update a script you have to get it. Scripts for strokers stay as they were.

## 1.104.0 — 2026-12-14

- **Every part has its own pattern.** On a vibrator a long drop doesn't play the same thing all the way any more: "hit, hit, looong" takes turns with the straight beat.
- **The chorus comes back bigger.** The last time a drop returns there are more of the long ones.
- **Calm parts are slow.** Fewer hits, and each one rings out, so you feel it more when the action starts.
- **The song's own rhythm.** Where the kicks leave beats out, like in hip-hop, the hits are the kicks, and the same part plays the same every time.
- Update a script you have to get it. Scripts for strokers stay as they were.

## 1.103.3 — 2026-12-14

- **Falling bass, falling hits.** Some songs take the kick away and let one long bass note slide down. On a vibrator the hits go down with it now, step by step, and when the kick is back it hits big. Update a script you have to get it.

## 1.103.2 — 2026-12-14

- **A drop hits at full strength from its first beat.** On a vibrator it sometimes took a few seconds to get there.
- **The fake-out.** When the bass slams in, stops for a moment and comes back, your toy does the same: hit, pause, big hit.
- **Even kicks feel even.** A heavy kick isn't a light hit any more just because there's no clap on it.
- **A steady song keeps its beat**, also in build-ups where the beat finder stumbled. Update a script you have to get all of it.

## 1.103.1 — 2026-12-14

- **Build-ups climb.** On a vibrator a build-up now gets stronger beat by beat until the drop. Before, it stayed too soft.
- **Beat hears more of them.** When the bass goes away before a drop and the song goes on, that's a build-up too. Update a script you have to get it.

## 1.103.0 — 2026-12-14

- **Beat tells the song's story.** On a vibrator the script now goes up and down with the whole song: a quiet start, a tease, the real action, a cool down and a grand finale. Before, it only knew "drop" and "no drop".
- **The real action hits.** Where a song clearly gets bigger, your toy goes quiet for a moment, then comes a big hit, also when the song has no classic drop there.
- **Calmer parts don't go limp.** A part with a beat in it keeps a good share of its strength.
- **Long videos start at full strength.** Over 5 minutes, Beat turned the first minutes down by itself. Not any more on a vibrator. *Slow burn* is still there if you want it.
- The melody patterns and the fourth bar's twist from 1.102.0 are gone again: they made songs feel uneven. The song's own kicks between the beats stay.
- Update a script you have to get all of it. Scripts for strokers stay as they were.

## 1.102.0 — 2026-12-14

- **Beat plays the tune.** On a vibrator, when a song has a clear melody that repeats, the hits go along with it, also between the beats. The strong kicks stay. A song without such a melody keeps every beat.
- **The chorus comes back.** A part that sounds like one before it gets the same pattern again, and a drop that returns is a bit bigger the last time.
- **Three bars the same, the fourth with a twist.** In drops and pumps the last two beats of every fourth bar step back, then the next one hits big.
- **No more buzzing where a song has no beat.** An intro, talking or a quiet bridge was one long buzz on a vibrator. Now you feel single hits on its loudest moments.
- Update a script you have to get all of it. Scripts for strokers stay as they were.

## 1.101.0 — 2026-12-14

- **steamytoy measures your toy's Bluetooth delay, live.** A Lovense vibrator says OK to every command, and steamytoy times each answer. When Bluetooth gets slower or faster, the toy timing follows by itself, in scripts and in the sync test. Toys that don't answer keep the timing you set.
- **The sync test shows it:** the last answers as bars, how long they take, and whether they come even or uneven.
- **A little looping clip in the sync test**, always there for vibrators: four short buzzes, a long one and a rest, with its own little script. The steady beat with 60, 90 and 120 is still there.
- When Windows makes the Bluetooth link slow again later on, steamytoy asks for the quick one again.
- The log says how quick the link is. That line was missing in 1.100.2.

## 1.100.2 — 2026-12-14

- **Every vibration is as long as it should be.** Windows woke steamytoy less often than it needs, so the same short vibration was sometimes a fifth shorter or longer, in the sync test and in every script. Now they go out even, to a few thousandths of a second.
- **A quicker Bluetooth link.** steamytoy asks Windows for a link with less waiting, so a command reaches your toy sooner and more evenly. If your toy doesn't support that, nothing changes. Not for The Handy, which keeps its link as it was.
- Do the sync test once more after this update.

## 1.100.1 — 2026-12-14

- **Every hit is on time again.** On a vibrator the hits came about a tenth of a second after the music. The toy got a piece of each hit first and the full strength a moment later (since 1.98.0), and Beat itself placed the hits a little behind the sound (since 1.97.0). Both are gone: the full hit goes out at once, right on the beat. It helps every script on a vibrator, also funscripts. For the second half, update your Beat scripts or make new ones.
- **Fast export brings you back to the library** when it's done.

## 1.100.0 — 2026-12-14

Beat on a vibrator:

- **The drop starts where the music jumps.** It could come seconds too late, with silence where the bass came in, or much too early. Now steamytoy looks further for the moment the music gets clearly bigger and stays there. Also after *Set it for me*.
- **What leads into a big drop builds up to it.** A part that was only a little stronger got full hits already, and the real drop had nothing left. Now it rises, and the toy goes quiet right before the hit, also when the music takes a short breath there.
- **Each hit is as strong as the song's own beat.** A clap on top of a kick lands hardest, a soft beat is a soft hit. Before, every song got the same strong, weak, medium, weak. Where a song's beats are all alike, that pattern stays. A kick between two beats gets its hit too, where your toy has room for it.
- **The song map and *next drop*** show the same drops you feel.
- Update a script you have to get it.

## 1.99.2 — 2026-12-14

- **An exported Fix keeps playing.** Beside a handmade script it goes out as *Clip (2)*, and the next time you opened the clip the handmade one played again. Now the newest Fix for your toy plays. Pick another script with the button beside the time or V, and that one stays your pick, also an older Fix.
- **It comes along** when you move or rename the clip in the library, and the library shows its Fix mark.
- **＋ a new one** on the Fix card starts a fresh Fix again. It showed the one you had saved.

## 1.99.1 — 2026-12-14

- **Fast export, right in gen.** One click under the sidebar and your script is out, the way and into the folder you used last in *export*. You stay with your clip, the video plays on, and a note has *Open folder*. The line above the buttons says where it goes before you click. A file that's there already always stays.
- **Export →** beside it still opens *export*, for another way or folder. *Edit it* is called *Edit →* now. Fix has the same buttons.
- **Fixed: a draft nobody asked for.** If you exported a fresh Beat script while steamytoy was still looking at the video for cuts, it made a new draft a moment later.
- **Fixed: a change after exporting into a folder** was easy to miss. The script waits for export again now.

## 1.99.0 — 2026-12-14

- **New Pro scripts take a break.** A new, better version of Pro is being worked on and comes back in the next public release. Until then everything that would make a Pro script is blurred behind a padlock: the card on the video, the ＋ in the library, the queue, Settings and edit. Point at one and it says why.
- **What you have stays.** Scripts Pro made before still play, and their settings still work. Pro's AI models still help too: Beat's beat finder, censored mode on body parts and *What's shown*.
- **The queue makes Beat instead.** If it was set to Pro, it makes Beat scripts for the same toys now.

## 1.98.0 — 2026-12-14

- **Fast hits reach your vibrator.** From 5 hits a second on, many got lost on their way: a newer command replaced the one before it, and two hits melted into one. With *Fast* sending up to 6 a second go through one by one now.
- **Your toy rests and stops sooner.** The "off" between two hits, and at the end of a loud part, reaches it about 60 ms earlier. *Stop* goes out at once, as before.
- **Your sync test still counts.** Scripts wait the few milliseconds the toy got faster, so a hit lands when it did before. Patterns, keys and sound mode simply react quicker. Strokers don't change.
- **The speed test goes to 6 a second** on a vibrator. Faster than that, steamytoy can't keep hits apart.
- **Set it for me feels with you.** On a vibrator it asks what the toy's motor really does, not what the line looks like, and takes settings where you feel single hits instead of a buzz. Its reason and *Mine again* stay now, also in a clip you just made the first script for.

## 1.97.4 — 2026-12-14

- **export keeps the way you clicked.** *Only the script, into a folder* asks for a folder the first time. When you closed that question, export jumped back to the way from before without a word. Now your pick stays, also after a restart, and *Export* asks for the folder when it needs it.

## 1.97.3 — 2026-12-14

- **Your toy does what the line shows, also for a clip's very first script.** If the clip had feel settings of its own, like *Quiet below*, a brand-new script played without them: the line was empty while the toy vibrated.
- **A clip's first script starts fresh.** Feel settings left over from a script you deleted don't come along any more.
- **Closing asks about a script that isn't exported yet.** Nothing was ever lost, it stays as a draft. Now steamytoy says so and offers *Export*. A Fix you haven't kept becomes a draft too when you close.

## 1.97.2 — 2026-12-14

- **Beat on a vibrator: the big hit lands on the real drop.** A single loud boom a bar before the drop could make it start too early. Now steamytoy looks for where the music comes in and stays.
- **A drop that comes back is a drop again.** After a quiet bar inside a long drop the toy goes light, rests and hits with the music. When the music drops out for two beats or more, the toy rests too instead of going on.
- The same goes for **Pro** on a vibrator where the music leads. *Update* a script to get it. Scripts for strokers don't change.

## 1.97.1 — 2026-12-14

- **Tell a clip's scripts apart.** With several handmade scripts for one clip, the list called them all the same. Now each one says its file ending, like *Funscript · vib3*, or the name you gave it with *Rename…*. The button in the player's bar, the Fun card and gen's sidebar say it too.
- Scripts made by steamytoy say which version made them, and two of the same kind from the same minute show the seconds.

## 1.97.0 — 2026-12-14

- **Beat on a vibrator: every beat is a hit of its own.** A hit goes straight up, stays up for a moment and then rings out, with a real pause before the next one. Before, hits ran into each other and a whole drop could feel like one long buzz. The accents come in fours, with the strongest on the first beat.
- **Quiet, then the drop.** The toy goes quiet right before a big hit, and the first hit lands on the kick you hear. Before, a ramp ran up to the drop and the hit came up to half a second late.
- **Never faster than your toy can follow.** Hits a vibrator can't keep apart are never written, whatever *Detail* says. In very fast songs it plays every other beat, and *2×* only adds hits where there's room for them.
- The settings do what they say in the new way too: *Detail* goes from every other beat to every beat, *Fills* are a short breath and then a big hit, *Slam* is a longer quiet before the drop. *Picked by itself* doesn't pick *Big drops* for a vibrator any more, because every drop gets its quiet now.
- **Pro** uses the same hits where the music leads.
- **Your PC rests while a video is paused.** With a long list beside the player, steamytoy kept a whole processor core busy, even on pause. Now it needs a few percent.
- **No more stutter after Play.** The script's timeline hung for about 3 seconds after every Play while the window around the video went dark. Now it runs smoothly from the start, and needs less while a video plays too.
- Scripts you already have stay as they are. *Update* on a steamybeatscript or a steamyproscript for a vibrator writes it the new way. Scripts for strokers don't change.

## 1.96.0 — 2026-12-13

- **Beat on a vibrator: you feel the drop.** The steady part of a song and its drop felt nearly the same, and now and then the drop was even weaker. Now the steady part is a short, lighter tap on each beat, and in the drop every hit is stronger and longer, with a clear gap after it. The way up to a drop starts low and grows, so there's room above it. Measured on 57 music videos: a drop has about 3.4 times the power of the calmer part before it (before: 2 times), and none is weaker than that part any more. It isn't faster than before.
- **Pro** uses the same engine where the music leads, so its drops on a vibrator are clearer too.
- **export says what it writes.** The four ways are called *Only the script, beside the video*, *Only the script, into a folder*, *Video + script, into a folder* and *Video + script, as one zip*. *It writes* lists every file, the copy of the video with its size, and *where* is a row of its own. The way you picked last is still picked.
- Scripts you already have stay as they are. *Update* on a steamybeatscript or a steamyproscript for a vibrator writes it the new way. Scripts for strokers don't change.

## 1.95.2 — 2026-12-13

- **library: a calmer line under every picture.** The line that shows where a script gets wild keeps its color and its bright parts. It's a little slimmer, and the blurry glow around it is gone, so your videos stand out and not the lines.

## 1.95.1 — 2026-12-13

- **A clip without sound: the four cards stay with you.** Beat can't make a script without sound. It said so and left you on a page whose button couldn't work. Now the four cards are back right away, Beat is grey with *needs sound*, and one line says why. Most of the time Beat is grey before you click it. A clip whose sound track is there but silent is told the same way, and when you make a new script beside one you have, that one stays and plays.
- **steamyedit: the keys wait behind a ?.** The two lines of shortcuts under the timeline are gone, so the video has more room. The **?** at the right end of the timeline's bar (or the `?` key) opens the whole list in four short groups. Every key works while it's open. `Esc`, `?` or × closes it.

## 1.95.0 — 2026-12-13

- **Pro: the kind of clip you pick steers the script.** Until now it only set where *Balance* starts. Now it says what your toy follows: a blowjob = the head, a handjob = the hand's strokes, sex = the hips, a dildo or toy = the toy, a hand on herself = that hand. What Pro clearly sees in between (another act for 6 seconds or more, a finish, the dressed part before it starts) still counts.
- **Pro: a dance follows her body where she moves in a rhythm,** also when she's dressed. Where she doesn't, the music leads. The same goes for stripping and teasing.
- **Pro knows better by itself what happens.** Pick nothing and it looks for one of twelve things in every picture it describes. It now tells a toy, a titjob, licking, teasing and talking apart from sex.
- **Pro: strokes that fit.** On a stroker a blowjob goes as deep as the head goes (before: only short strokes at the top), a titjob is softer, licking stays light and near the top.
- **Pro: a music video keeps its beat.** The thrusts lead a part only when they go on for 3 seconds or more.
- Scripts you already have stay as they are. *Update* on a steamyproscript writes it the new way: the AI only describes its pictures again, the rest of what it saw is kept.

## 1.94.0 — 2026-12-13

- **Pro: down is always down.** Each of Pro's ways to see the movement used to decide by itself which way is *in*, so in many videos the stroke went up while the body came down. Now they all share one rule: when the body or the hand comes down in the picture, the stroke goes down. Compared with 40 videos that have a handmade script, the stretches that run upside down are about 60 % fewer, and about 60 % more run the same way as the person's. On a vibrator the hits land on the thrust in, not on the way out.
- **Pro: the same video always gives the same script.** The AI that describes the scenes picked its words a little by chance. Now it always says the same about the same picture. It looks at one picture after the other for that, which takes a little longer.
- **Pro: a clip that changes its tempo keeps its strokes.** In a clip that repeats, Pro could lay one even rhythm over strokes it had already seen well. Now it only fills in where it really lost them, and small clear strokes are made bigger instead of replaced.
- Scripts you already have stay as they are. *Update* on a steamyproscript writes it the new way.

## 1.93.1 — 2026-12-13

- **Fixed: Stop is always in view.** In a small window at 150 % and more, *Stop* and the window's buttons at the top right were outside the window. Now they never give way, at any width and any size: the toy's words go first, then the arrows and numbers, and the tabs slide sideways with the mouse wheel when they don't all fit. The tab you're in always stays in view.
- **Fixed:** the lists of the queue and the censored mode at the top are all in view in a small window.
- **Fixed:** steamyhome said *Every video has a script* while there were no videos. Now that step waits for your videos.

## 1.93.0 — 2026-12-13

- **A new first-start screen.** Everything is on one page now: the promise on the left, what you decide on the right, the legal words behind *The fine print*. It starts under the top bar, so *Stop* up there stays bright and works, and the *Stop* on the page is a real one too. It names the stop keys you have set. In a small window or at a bigger size its button always stays in view. See it again in *Settings → About → The first-start screen*.
- **steamyhome without videos is calm.** Instead of a big empty field with a cut-off glow there is a plain page with one short text and *Open the library*.
- **steamyhome notices your first folder right away**, and when the last one goes, also while it's open.

## 1.92.1 — 2026-12-13

- **Fixed: a new video without its length.** When the picture format of a video can't be shown in the library (some older MPEG-4 files), its length stayed empty until steamytoy was started again. Now it's there right away.
- **Fixed: What's new.** In the news of 1.90.0 to 1.92.0, titles and sentences ran together, and the window opened as a plain list. The lines are whole sentences again, and the big news have their headlines back.
- **Fixed:** the welcome window said the size is changed in *Settings → Interface*. It's *Settings → Look*.

## 1.92.0 — 2026-12-13

- **A soft pause for strokers.** Pause a video and the stroke that's running slows down, glides gently to the middle of your stroke range and rests there. Before, it simply stopped wherever it was. The same happens at the end of a video and when you open another one.
- **Play starts small.** The strokes grow from the middle and are back at full length after about 3 seconds. Before, a stroker went on at full strength a third of a second after Play. A longer *Soft start* counts for strokers too, a shorter one (or 0) doesn't make it quicker. In steamyedit it's the same.
- **Stop still stops at once,** in the middle of all of this too: the button, the Pause key and Esc twice don't slow down or glide anywhere. After a Stop, Play first takes the stroker slowly to the middle.
- Jumping around in a video that plays is no pause, and a repeating video goes round as before. Vibrators are the same as before.
- **Fixed:** if a stroker's connection was lost and came back within seconds, steamytoy thought it still knew where the toy was. Now it starts carefully.

## 1.91.0 — 2026-12-13

- **Filters beside your videos.** In the library, *Filters* no longer lies over your videos. It's the second tab of the folder list, and the videos change while you pick. Every choice says how many videos it leaves, a choice with nothing in it steps back into one quiet line, and long lists show five with *more* under them. Click a choice again, or *any*, to take it off. While you drag a video, the folders come back so you can drop it there.
- **The AI's quick look is one line** at the end of the filters, until you want it.
- **Stars you can always see.** A script tag could lie over the stars of a small tile. With a script on it, a small tile shows one star with its number now; point at it and all five open. The ⋯ button moved down beside Play.
- **Fixed:** the library forgot a picked star filter when steamytoy closed.

## 1.90.0 — 2026-12-13

- **One clip, one tile.** The same video in two folders, like after exporting *A folder* into a folder of your library, shows once now. The scripts of both places, the plays, stars and tags are together, and it counts as one video. In the folder list both folders still show it. The same means the same name, size and length: two different videos with one name stay two tiles.
- **Its menu says where its files are.** Right-click the clip: every folder it lies in, and a click opens that one in Explorer. *Move to a folder…* says which of the files goes, *Rename clip + script…* renames them all, and one Undo takes it back. steamytoy never moves or deletes a file for this.
- **If one of the files goes,** the other one keeps the stars, tags, plays and settings.
- **The speed test only says what it knows.** Its Bluetooth line said that every hit gets through, whatever the toy did, because it timed the wrong thing. It now shows how long your toy really took to answer, or says that it didn't. Whether the hits stay apart is for you to feel.
- **An old battery number looks old.** When your toy stops answering, its battery turns grey and steamytoy says how old the number is.
- **Fixed:** in a small window the library's search lay under *Filters* and *Sort*.

## 1.89.1 — 2026-12-13

- **Edges in the picture's own colors.** steamyhelper's *Edges* has a new row, *Colour from: Mine · The picture*. With *The picture*, each side of the player glows in the color of that side of the video, frame by frame, as strong as your toy runs. A black side takes the color of the whole picture. *Mine* stays the default.
- **export remembers how you export.** *Beside the video*, *Only the script*, *A folder* or *A zip* stays picked with its folder, for the next draft and after a restart. If the folder isn't there (a drive that's off), steamytoy says so and asks. It never picks another place by itself.
- **Fixed:** a saved style forgot where Edges sits (the player or the picture).

## 1.89.0 — 2026-12-13

- **Get a look with one click.** In upscale, a look that isn't on your PC yet has its own button: *Get Clean · 2 MB*, on the picture and beside the look. When it's there, before and after comes by itself. Before, you had to start a whole upscale to get it. *Smoother* has its button too.
- **Pro asks with tags that fit.** *What kind of clip?* is one row now: sex, blowjob, handjob, titjob, licking, dildo or toy, hand on herself, teasing and stripping, dancing, PMV. The question *What happens?* is gone. What you told Pro about a clip before still counts.
- **Draw on a feedback picture.** Where a feedback helper runs on the same PC, its key can let you draw first: an arrow, a box or a line, in four colors. Enter sends it, Esc doesn't. *Stop* and your stop keys work while you draw. The choice is in Settings under *Keys* and in the eye's ▾ menu. Without it, the key sends at once, as before.
- **Fixed:** gen's four cards could lie over the picture in upscale. And on a new PC, before and after works before the first upscale.

## 1.88.1 — 2026-12-13

- **Beat's settings are back.** After Pro was used, gen could show Pro's sidebar while a Beat script played, so Style, Waves and Song parts were missing. The sidebar always belongs to the script that plays now.
- **No offers for another kind of script.** The box *Make a steamyproscript* is gone from the sidebar, and so is the one for Beat. *＋ new script* makes another one when you want it.
- **export has a normal player.** Click the picture to play and pause, with a bar for the time, the volume and fullscreen. Space, the arrow keys and F work too, and *Stop* also stops the clip, not only your toy.
- **Take a draft off the list in export.** Point at it and click the ×, it asks first.
- **The library calls a script by its real kind.** An exported Pro script was shown as a steamybeatscript. The ones you exported before are right now too.
- **The script keeps its color while a video plays.** With lights out it was grey, so you couldn't tell what plays. Now it's calm, in its own color, fading down to nothing.
- **STEAMING.** That's what it says in the middle while a script is made.
- **No more text on text** at the bottom of gen's sidebar, while Pro works and with lights out.

## 1.88.0 — 2026-12-13

- **What's new, to look at.** The window after an update looks like the new Settings now: the big news on the left, each with a moving picture on the right, the small things under them. *Every version* is a page of its own with a search. Coming from a much older version you get the ten biggest things instead of hundreds of lines. It also opens when steamytoy starts on home, which it didn't before.
- **vibe: now and next.** One column on the right: what you're watching, your toy with its live level and big buttons for *Rest*, *I'm close* and *Finish*, and the next videos under it. In a small window one button swaps your toy and the list.
- **upscale: see it.** The picture is the page, with before and after right on it. The queue sits under it, the settings beside it.
- **gen's sidebar is one list.** One left edge and one kind of row for Beat, Pro, Fix and Fun. The script's name stays at the top and what you can do with it at the bottom; file name, start over and delete are behind *⋯*.
- **New tab names.** *lib* is called **library** and *4k* is called **upscale**.
- **What the AI saw is back.** Pro's notes about a video opened empty in gen. Now they say something again.
- **The play button works in upscale.** It did nothing there.

## 1.87.0 — 2026-12-13

- **Every setting, tried out.** All of them were changed, looked at and looked at again after a restart. What didn't do its job is fixed, below.
- **Quiet parts are skipped every time.** With *Skip quiet parts* on, a part was only jumped over the first time you got there.
- **A folder you take out of the library is really gone.** Its videos could stay in the list when you removed it right after adding it.
- **The key for a covered picture stays.** The one you picked was forgotten when steamytoy closed.
- **Older backups come back whole.** A backup from an older version gets the same small changes an update makes, like the new script names.
- **Pro hidden means hidden.** No Pro card in gen and no word about AI there, and *The queue makes* follows at once.
- **Esc closes the pure view** too.
- **Pause always stops your toy.** The switch *Stop the toy when the video pauses* is gone: it had no effect any more.
- **Coming from an old version, steamytoy tells you what's new.** If you started with 1.17, the update said nothing about it.
- **Help with the Windows warning.** The README says what to click when Windows doesn't want to open steamytoy, and every release has the fingerprints of its files (`SHA256SUMS.txt`), so you can check that yours is the real one.

## 1.86.0 — 2026-12-13

- **New Settings.** Eight short pages instead of seven long ones: *Toys · Watching · Library · Scripts · Look · Keys · Privacy & backup · About*. One line per setting, its switch or slider always at the right. Everything you set before is still set.
- **See what a setting does.** Rest the mouse on a row and the right side shows it as a small moving picture, with your own value: your limit as a line, the soft start, the rest after *I'm close*. Where there's nothing to show, steam rises in the page's color. It makes room for Pro and steamy4k: no steam while they work.
- **Find a setting.** Type a word at the top and every row that fits is there, from all pages. Older names work too.
- **Your toys first.** Each toy has its limits, its timing and the sync test in one place. A stroker's range is one slider with two handles now, and *Invert the stroke* and *Ramp-up* are here too.
- **All keys on one page.** Every key of the player, to look up. The ones for screenshots can be changed there.
- **A backup takes everything along.** It left out stars, favorites, tags, watch later, pinned sliders, saved searches and the window's own choices. They're all in the file now and come back with it. Older files still work.
- **Delete all really deletes all.** Drafts, scripts from Fix, steamyhero's projects and the names you gave scripts stayed behind after *Delete all*. Now they go too, and they're listed under *Stored on this PC* with their size, each with its own Delete.

## 1.85.0 — 2026-12-13

- **Pro rests where nothing happens yet.** Walking in, chatting, undressing to background music: where the AI sees nothing uncovered and nothing going on for 6 seconds or more, your toy takes a break, in videos the action leads. In a music video or a dance the beat is the show, so it plays on. A reveal and a finish still play. It's a switch, **Rest while nothing happens**, under *Reactions* in gen, and it says how long and where. Older Pro scripts offer the update.
- **Stars in steamylib.** The star in a video's corner grows to five: point at it and click how many. One star or more makes it a favorite, the same star again takes them off, and your favorites from before start with three. Keys **1** to **5** give stars to what's picked, **0** takes them off. New: *Sort → How much you like it* and the filter *Stars*.
- **Watch later, and what you haven't seen.** A small clock under the star marks a video for later; playing it to the end takes the clock off. A video you haven't seen has a small dot before its name. Right click → *Mark as seen / not seen*. The filters have *Not seen yet*, *Seen* and *Watch later*.
- **Saved searches.** Set kinds, filters and a search word, then **＋ Save this search**: it becomes a chip of your own under the bar, with the number of videos that fit right now. It fills itself when a new video fits. Right click a chip to rename it, update it or delete it. *Watch later* has its chip there too.
- **steamy4k is faster.** A video goes through the AI once now, never twice: a small video to 4K is done several times sooner. And a fourth look, **Quick** (2xNomosUni SPAN, 2 MB): half as fast again as Natural, a touch softer.
- **Smoother: twice the pictures a second.** A new switch in steamy4k: it makes a new picture between every two, so 24 or 30 pictures a second become 48 or 60 and movement looks smoother. It never mixes two scenes across a cut. It takes about twice as long and needs one more file (RIFE 4.25, 22 MB), downloaded the first time.

## 1.84.0 — 2026-12-13

- **Pro rests while somebody only talks.** Somebody talks, no music plays and nothing happens: your toy takes a break and starts again when they do. Talking during sex doesn't stop it. It's a switch, **Rest while they only talk**, under *Reactions* in gen, and it says how long and where it rests in your video. For a JOI, or when you tell Pro the clip is about talking, it starts off.
- **Two small new AI files for Pro** (8 MB together), because Pro needs ears for this: CED-tiny hears music and voices, Silero VAD hears who's talking. They run on your PC like the others. If they're missing, the switch tells you and *Get them* opens the list. Older Pro scripts offer the update.
- **Vibrator or stroker, right on the Funscript tag.** A handmade funscript's tag in steamylib has two small icons now, the same ones a steamyscript's tag has: the one it's made for is lit, both when the video has one of each. The clip's list of scripts in gen shows them too.
- **steamy4k's player is tidier.** *Treats*, *I'm close* and *Finish* are gone there, because steamy4k is for looking at the picture. *Stop*, *Rest* and the keys work as before.
- **A calm sign while a big video opens.** A long video takes a moment to open, and the player was just black meanwhile. Now a thin line in the script's colour glides along the bottom of the picture and says *Opening the video*, with its length and size. It only shows after half a second, so short clips never flash it.
- **Stop stands out more.** The Stop button top right has a soft red fill now, so you find it without aiming. Same size, same place.

## 1.83.0 — 2026-12-12

- **Pin your favourite sliders.** Point at a slider's name in gen's sidebar and click the pin: the slider moves up into **Pinned**, right at the top, and another click sends it back. It works for switches, choices and the song parts too. Beat, Pro, Fix and Fun each keep their own pins.
- **No more mixed strokes on a stroker.** In Pro, the music and the action could melt into small double strokes. Now each part of a video is played by one of them, and the change from one to the other is a single clean stroke. *Balance* sets how much of the time the action plays. Older Pro scripts for strokers offer the update.
- **Export only the script.** steamyexport has a new choice, **Only the script**: a copy of it goes into a folder you pick, and steamytoy remembers the folder. The draft stays in the list. *Beside the video* now always means beside the video.
- **You always see where you are.** The tab you're in is a small white label with a cyan and a pink edge, so vibe and gen can't be mixed up any more. In gen the label holds *1 gen*, and the arrow to *edit* lights up. The line above the video says what you're doing: *Watching* in vibe, *Making a script for* in gen. *← back to vibe* takes you back. The tabs glitch once when the mouse touches them, never with fewer animations in Windows.
- **A lock you can't miss.** A tab that has to wait has a little golden padlock hanging from its word. Give it a click and it rattles, and once the tab is free it springs open and drops off.

## 1.82.1 — 2026-12-12

- **Short arrows in the top bar.** The arrows between *gen*, *edit* and *export* were far too long. Now they sit right beside the words, and the version number keeps a little distance from the logo.

## 1.82.0 — 2026-12-12

- **A new top bar.** Three groups instead of seven equal words: **home · lib · vibe** are the places, **1 gen → 2 edit → 3 export** is the path of a script, and **4k** stands on its own. A small square in the script's colour shows where your clip is on the path. *Stop* is in the same place all the time.
- **One button swaps a clip's scripts.** The player's bar says which script plays, *Beat · 3 Dec* for example, in vibe, gen and fullscreen. Click it and pick another one: it plays on at the same second, toy included, and your pick is remembered for the clip. **V** plays the next one, **Shift + V** the one before.
- **Give a script its own name, or delete it.** The **⋯** beside each script in that list has *Rename…* ("slow one") and *Delete…*, which asks first. A handmade funscript can't be deleted there.
- **No drafts out of nowhere.** Opening a finished script could write a new draft of it by itself after a few seconds. That's gone.
- **The player's bar stays put.** It's one row, or two tidy ones in a small window, and no longer moves when *Rest* and *Finish* show up.

## 1.81.1 — 2026-12-12

- **Steam on the pause screen.** Pause a video and leave it: after a moment soft steam creeps up, very slowly, in the colour of the script that plays. It's gone as soon as the video goes on. It stays away while a script is made or a queue is working, and if Windows shows fewer animations.

## 1.81.0 — 2026-12-12

- **A new script never replaces the old one.** Make a second Beat, Pro or Fix for a clip and it becomes a draft beside what you have. The old script stays exactly as it was, also the file beside your video.
- **The four cards know what the clip has.** *＋ new script* above the video (it was *another kind*) shows each script with its date and whether it's exported, *▶ play* to pick it, and *＋ a new one*.
- **Feel the new one against the old one.** While a new draft waits, *what plays* in gen's sidebar swaps between the two at the same second. *Cancel* takes the draft away and the old one plays again.
- **Make a script right at the thumbnail.** Every video in steamylib has a small **＋** beside its mark: Beat and Fix are made right there while you keep browsing, Pro opens gen with its questions. The video shows how far it is, then *draft →* opens the new one. It's in the right-click menu too, as *New script…*.
- **Export keeps both.** If there's already a script beside the video, steamyexport shows both files and leaves the old one alone. *Replace the old one instead…* is still there and asks once more.
- **Lights out while a video plays.** The colours and buttons around the video go dark after a moment, so nothing pulls your eyes away. Move the mouse and they're back.

## 1.80.1 — 2026-12-12

- **Save first, then move on.** A script you just made waits for *Export* or *Cancel* before vibe, steamylib, another clip or another kind opens. That counts for Fix too: before, a new Fix could be left behind without saving it.
- **A pause stays a pause.** Pro could put made-up strokes into a part where nobody moves, when the clip had a steady rhythm before and after it. Now it checks the pause by itself. And when the action leads (*Balance* past the middle), the music steps back there too, instead of playing its beat at full strength. Your older Pro scripts are offered the short update.
- **Long videos keep their strokes.** In videos over 10 minutes Pro's tracker got only half or a third of the pictures and lost fast strokes. It gets twice as many now, so it finds almost as many strokes as in short videos. Pro takes longer for these videos. For one you already have, delete the Pro script and make it again.
- **The AI view only where it belongs.** Its boxes show in gen, on a finished Pro script. Never while a script is made, and never in vibe, edit or steamy4k.
- **A folder of its own for the export.** *A folder* asks right away where the copy of the clip and its script should go, and steamytoy remembers the place, also for *A zip*.

## 1.80.0 — 2026-12-12

- **A safeguard for deleting.** Every way to delete a script goes through one place now. It deletes the script, what the AI saw in the video and every entry in steamylib, then looks again. If something is still in use, steamytoy says so and removes it at the next start.
- **Deleted stays deleted, also after a restart.** steamytoy remembers what you deleted (only as fingerprints, no names). Old AI notes are never used again, and a late save can't bring a script back.
- **No ghosts in steamylib.** At every start and sync, steamytoy takes out scripts whose files are gone. Scripts on a drive that's switched off stay in the list.

## 1.79.0 — 2026-12-12

- **Steam while Pro works.** Soft steam rises in gen's player behind the big number, and it gets thicker the further Pro is. It's drawn small and slowly on purpose, because Pro needs your graphics card. It rests when steamytoy is minimised or another tab is open, gives way by itself if the card is too busy, and stays away if Windows shows fewer animations.
- **The right colour while a script is made.** The whole window turns gold while Pro works and violet while Beat works. Before, it fell back to pink until the script was ready.

## 1.78.0 — 2026-12-12

- **The vibe tab: just watch.** Your video big, steamylib as a narrow list beside it, with or without a script. Nothing is locked and nothing pops up. Click a video in steamylib or on steamyhome and it opens here.
- **gen is for making.** The four cards, the sidebar and the lock on steamylib are only there, and the narrow steamylib is gone from it. *Make a script →* or *change it in gen →* beside the clip's name takes you there, *← vibe* takes you back: same clip, same second.
- **A draft plays in vibe too.** While it waits in gen you can watch and feel it here first. *Back to gen →* takes you back to it.
- **The script line is yours to show.** vibe starts without it, so the video gets the room. *Script hidden* or **H** shows it at any moment, and vibe remembers that for itself.
- **Small windows.** steamylib folds away by itself and its button says what's behind it, like *steamylib · 12*. Click it or press **B** and it stays open until the window is big again.
- **New order of the tabs:** home · lib · vibe · gen · edit · export · 4k. Only steamy4k moved, to the end.
- steamyhome with more than three toys: *+ add a toy* is never cut off.

## 1.77.0 — 2026-12-12

- **Fix ends like Beat and Pro.** Under its sidebar you now find **Cancel · Edit it · Export →**. *Edit it* and *Export* keep the fixed version as a draft first. Did you fix this one before, steamytoy asks: keep both, or save over it. *Save for vibrators* is still there, just quieter.
- **Fix's list is shorter.** Everything with nothing to fix is one row, like *6 checks with nothing to fix*. Click it to see them all.
- **Beat is called Beat everywhere.** The bar over the video, the script list, the queue and the popups still said *Classic*. Pro's first question has no step number any more.
- **One loud button.** In Beat and Pro only *Export* is filled; *Save as new preset* is quiet.
- **Pro: less to read.** The long text about Balance opens with a click on *How does Balance work?*, and *not in your folders yet* shows only once.
- **Quiet while the cards ask.** *Rest*, *I'm close*, *Finish* and *Treats* show up with the script. They stay while anything plays, and their keys always work. *Stop* is always there.
- **steamytoy opens on steamyhome.** If you never picked a start tab in *Settings → Playback*, the setting still said *steamyvibe*. That tab became part of steamyhome a while ago, so it now says what really happens. steamyedit's button is called **To steamyhome**, and a pattern you send there shows up right away.
- **steamyhome: Play leads.** Only tonight's *Play* is filled now. *Pick a clip in steamylib* and *Start* are outlines, and *Start* fills while it plays, as *Stop*. The patterns moved up, right under *my toys*, and a small window shows all eight of them.
- Cancelling a fixed version keeps what Pro's AI saw in the same video.

## 1.76.4 — 2026-12-12

- **Delete and Cancel really delete now.** The script is gone for good, together with what the AI saw in the video. Before, a script only moved to *deleted steamyscripts*, and cancelling a draft left the AI's notes behind.
- **A deleted script doesn't come back.** If a change wasn't saved yet, steamytoy saved it when the video opened again, and the script was back.
- **Delete both deletes both.** It stopped with an error after the first one.
- **Nothing stays behind after an export.** steamytoy kept a hidden copy of the draft.
- A script that a newer one *replaces* still goes to *deleted steamyscripts*, so you can get it back.

## 1.76.3 — 2026-12-12

- **Censored mode keeps the video covered while a script is made.** It only got darker then, so you could still see the clip. Fixed for every look.
- **Your very first Pro script is really made.** After *Who turns you on?* nothing happened and you had to press *Make it* again. Now it starts by itself.
- **The picked cover everywhere.** The small list beside steamygen's player always showed a blur, also with *Cover* or *Pixels*.
- **The scripter keeps their credit.** A script made with Fix, or saved from steamyedit with *Save as…*, carries on the name, licence and links of the funscript it's made from. Versions you saved before get it when you save them again.
- **Every script says how it was made.** Pro's also said "from the video's audio" inside the file.
- **With a stroker, the line under your toy's name glides** along with the strokes instead of jumping.
- **Labels under the video no longer lie on each other** (Fix's own one, and *start* at the beginning).
- **steamyhome in a smaller window:** the news line keeps its headline when a draft waits in steamyexport.

## 1.76.2 — 2026-12-12

- **Sharp pictures of your videos.** The preview pictures were small (384 × 216), and upright clips had black bars in them. Now they're up to 960 pixels and in the clip's own shape. Your old ones are made again in the background, steamyhome's first, while no video plays. *Tonight's pick* gets an even sharper one.
- **steamyhome's wall fits its clips.** Tonight's pick and the tiles beside it keep their shape: a row takes two wide clips or a handful of upright ones, so hardly anything is cut off. With only a few favourites, your newest videos fill the rest.

## 1.76.1 — 2026-12-12

- **Making a steamyscript again always replaces the old one now.** The *Keep both* choice (Settings → Library → steamyscripts) is gone: its copies had no place in the slim sidebar any more. The old script goes to *deleted steamyscripts*, you can get it back there. Scripts you exported stay as they are, and Fix still has *Save as a copy*.

## 1.76.0 — 2026-12-12

- **Fix: stroker funscripts feel like the strokes on a vibrator.** Until now every stroke in was one hit, always strongest at the deepest point. But you feel the sliding, not the depth. Now Fix looks at what kind of stroke it is first: a hard thrust rises and hits, a slow one swells softly, short ones at the tip are light taps, short and deep ones are heavy, grinding is a steady wave.
- **In between:** held inside it hums and fades out after a few seconds, outside it's off. In again after a pause you feel the tip going in, and slipping out is a short pop.
- **Gentle scripts stay gentle.** *A calm script* used to be lifted to full strength, now to about 65. Normal strokes leave the top free, so the hard ones stand out.
- **Your saved versions stay as they are.** Open one in Fix and *Save as a copy* to have the old and the new feel side by side.
- **Fix's copies are back:** the versions you keep with *Save as a copy* are small rows right under *Save*, with **Play** and **×**. They were hidden since the slim sidebar.
- Fixed: with the original playing, Fix forgot the version you had saved, and *Save* went over it without asking.
- Fixed: a script that never goes all the way in was turned around by mistake, its hits came on the way out.

## 1.75.0 — 2026-12-12

- **Deeper strokes on a stroker, right on the beat.** The stroker guard keeps every move gentle, but Beat's strokes were written faster than it allows: they turned on the beat before they were down. At 120 BPM a stroke that should reach 10 only got to 40. Now the way down starts earlier, and the stroke goes all the way (12 at 120 BPM). Where there's no time, it gets shorter from the bottom and keeps its tip. The guard itself is unchanged, and no move is faster than before.
- **The same for every script on a stroker:** Pro, Fix and funscripts played as made. A funscript's file is never changed; a top moves at most two frames (66 ms).
- **No short stroke on the half beat above about 103 BPM.** There's no time for it next to a deep one.
- **Patterns, sound mode and the sync test** use the same top speed, so their strokes go the whole way too.
- **steamyedit** marks a part as too fast with the same top speed, and *Fit them to its top speed* cuts from the bottom.
- Older stroker steamyscripts offer the update. Scripts for vibrators stay as they are.
- Fixed: before a pause at the bottom a stroker could creep the rest of the way for the whole pause. A long slow move now also stops when you pause the video, and a top speed from the speed test counts from the first second.

## 1.74.0 — 2026-12-12

- **steamyexport: Change… on the folder row.** Pick any folder for what Export writes – the script, the folder with the clip, or the zip. With another folder picked, the first choice reads *Just the script*: a copy goes there and the draft stays in the list, greyed, so the clip keeps playing it. A small arrow takes you back to *next to the clip*. The pick counts until you close steamytoy.
- **Rename clip + script…** in the name notice. A clip with é, # or other odd characters in its name can get a plain one right there: steamytoy suggests it, you can change it, and nothing happens before you press *Rename*. The clip, its funscripts, subtitles and drafts all take the new name, favourites and play counts stay, and *Undo* takes it back. For clips in your own folders.
- **An exported draft stays in the list for now:** greyed, with a ✓ and *exported just now*. A click shows where it went, with *Open the folder*.
- **steamylib's 4k mark is a small white *4k* in the tile's top right corner** (under the script's mark). Point at the tile and it becomes the switch *original · 4k* – it no longer slides under the play button. The real size is in its tip.
- Fixed: *Undo* after a move could fail when one of the clip's scripts had gone since; now the rest goes back.

## 1.73.0 — 2026-12-12

- **While the four cards ask, the sidebar waits with you.** It says *Pick a kind. Its controls show up here.*; once a kind is picked, its name and *Answer on the video, then shape it here.* The line above the video says *Picked* instead of *Now playing*, and a clip without any script says *no script yet* under the video. Each of the four cards carries a small wave of its kind.
- **Fix's question sits beside its card,** and the answer isn't final: Fix's sidebar says *It follows the music* (or *the sex*) with *change* next to it.
- **Fix for a stroker:** a stroker funscript can now be fitted to your stroker (before, Fix only made a vibrator version). *Gentle top speed* and *No sudden turns* are always on there – shown as facts with a shield, no switch – and *Fit my range* and *Ignore small moves* are fixes of their own. A vibrator funscript for a stroker still stays out.
- **Beat's sidebar:** Style is a row of chips, a new card **Waves** holds Range and Dynamics, and **Song parts** is one card – the song's speed in its head, the four parts as sliders, *the drop comes in*; *How the song plays* and *Groove* moved inside it, under *more*. With a stroker the ½× 1× 2× buttons and the Intense style are gone, and a line says *speed stays gentle in every part*.
- **Pro's sidebar:** *What leads* (Balance), **This video** as a strip with every part in its leader's colour – **click a part to flip it** between the music and the action, click again to take it back – **Reactions** (Claps and spanks), and **Who turns you on** right there. While Pro works, the sidebar shows its steps and *What you told Pro*.
- **Fun:** *Plays as made* has a **Strength** slider – the same live intensity as in the bar, where you look.
- **The 4k switch moved into the bar under the video** (*original · 4k upscaled*), and steamyedit has it too. The clip's name carries a small *4k* mark while the upscaled copy plays.
- Fixed: a stray line in the folded *Your toy* and *Timing* rows, and a draft that came back when you cancelled it right after a change.

## 1.72.0 — 2026-12-12

- **steamyhome shows your toy moving.** A vibrator is a ring with its strength as a live number, a stroker a tall track with a ring that moves with it. Both follow the toy while a pattern, the sound or a video runs.
- **This toy's profile got slim rows and two new things:** *Ramp-up* for a vibrator (how softly it comes up when something starts, 0 to 3 s) and *Invert the stroke* for a stroker (up is down, inside the toy's own range – for a toy that sits the other way round). A stroker's range is one track with two handles; on steamyhome it only gets narrower, wider goes through the toy's setup. Top speed and sudden turns stay what they are: gentle, always.
- **Click a toy in *my toys* and its profile shows above,** also for a toy that's switched off. A second toy that is on shows as *connected*, with *Make it the active toy*.
- **While steamytoy looks for toys** the column shows a turning ring and *stop looking*. A second toy that's switched on gets its own row with a button.
- **Sound and Keys right on steamyhome:** *play without a video* has Patterns · Sound · Keys in the column, each with its own controls – no trip to another page.
- **The right side:** the headline *tonight – pick a clip, then make its script*, Tonight's pick with four more beside it, *pick up again* (with how much is left) and *most played* in one row, and the Discord link in the bottom line.
- Fixed: in a small window *most played* lay over its numbers. The toy column is wider there now and shows four patterns.
- Not in yet: two toys playing along at the same time. steamytoy drives one toy at a time.

## 1.71.0 — 2026-12-12

- **steamygen's sidebar is one slim column.** The five sub-tabs (1 Script · 2 Shape · 3 Toy · 4 Timing · Video) and the list of scripts are gone: on top is the head – the kind as a coloured chip (Fun, Fix, Beat, Pro), the script's name, whether it's a draft, and vibrator or stroker (click it to switch). Below come the cards that shape the waves, open – Beat: Style and Song parts, Pro: How it's made and Style – and everything else folded to one line with its value: What it heard, How it moves, Hit shape, What it listens to, Your toy, Timing. Every card opens and closes by itself, and steamytoy remembers what you open for each kind. Fun has two cards of its own: *Plays as made* and *Doesn't fit your toy? Fix it →*.
- **Another kind:** a button in the bar above the video brings the four cards back, to give the clip a different kind of script. While a draft waits, it asks first (Export or Cancel).
- **Pro's first step asks a little more:** besides what kind of clip, *what happens* (slow, then faster · the same all through · many cuts · a toy · ends big) and *anything else* in your own words. Pro's sidebar shows it as *What you told Pro*. While the cards ask, the window takes the kind's colour – mint for Fix, amber for Pro.
- **While Pro works,** the clip dims behind the big number and a thin bar shows how far it is.
- **Play to check plays right in steamyexport:** the clip plays in the middle with the draft's script, your toy follows it, a white line runs over the script line and a click on the line jumps there. Leaving the tab stops it.
- **Change your toy's profile right on steamyhome:** *change* opens it in the left column – a vibrator's max vibration, a stroker's lowest and highest point (top speed and sudden turns stay gentle, always: they're facts, not settings), the sync & speed test and a short try. **Play without a video** has the pattern tiles, the strength and Start / Stop right there; Sound and Keys stay on steamyvibe's page. In a small window *my toys* folds into one button.
- steamyhome has a **Pick a clip in steamylib →** button, and its bottom line says how many drafts wait in export.
- **The 4k mark on a tile is a switch:** point at a clip with an upscaled copy and the mark turns into *original · 4k* – a click sets which one that clip opens. While steamy4k still works on a clip, its tile shows *4k · 42 %* and a thin bar.
- The mini steamylib shows *🔒 to look* while a draft you just made waits; steamygen and steamyedit show a lock until a clip is picked. The script view says what its line means (*the height = how strong* or *the line = where the stroker is*). In steamyexport a draft made on another PC says so.
- Fixed: cancelling a draft left its script mark on the clip's tile in steamylib until the next resync.

## 1.70.0 — 2026-12-11

- **Your toy lives on steamyhome now.** steamyvibe is no tab any more: steamyhome's left column is your toy – its name, connected or not, battery and timing, *Test buzz*; **this toy's profile** (max vibration, or a stroker's range and its gentle top speed, shown as facts) with *change*; **my toys**, every toy you've connected, the active one marked; and **play without a video** with *Start* for patterns, sound and keys. No toy yet: *Find my toy*. The right column keeps your videos: Tonight's pick, pick up again, most played.
- **Short tab labels:** `00 home · 01 lib · 02 4k · 03 gen · 04 edit · 05 export`, in the order you'd go: a clip, maybe sharper, its script, maybe edited, then out. Each tab keeps its steamy name when you point at it.
- **The 4k switch is remembered per clip.** A clip with an upscaled copy opens the sharper one – unless you switched that clip to its original under the video; then it opens as the original next time, and its tile's `4k` mark is drawn as an outline.

## 1.69.0 — 2026-12-11

- **A clip without a script asks how it should get one.** Open a clip that has no script made by steamytoy and four big cards sit on the video: **Fun** plays its handmade funscript as it is, **Fix** fits that funscript to your toy, **Beat** writes a script from the music in seconds, **Pro** lets the local AI watch the picture. Each card says what it does and how long it takes; Fun and Fix are greyed when the clip has no funscript, Pro when it isn't set up. Picking Fun plays at once, and that clip doesn't ask again.
- **Fix asks what the script follows:** the music, the sex, or *not sure – look for me*. Following the sex, Fix leaves the beat fixes off.
- **Pro asks one thing first:** what kind of clip it is (sex, solo, dance, tease, music video, talking, animated). That's where Pro's Balance starts between the music and the action – you can still move it after.
- **A draft you just made has its own foot** under steamygen's sidebar: **Cancel** · **Edit it** · **Export →**. While it waits, steamylib's tab shows a lock: opening steamylib or another clip first asks *Keep working*, *Cancel the draft* or *Export →*.
- **New steamyjoiscripts aren't made any more.** The ones you have still play, in their own colour.

## 1.68.0 — 2026-12-11

- **New tab: 06 steamyexport.** Every script steamytoy makes – steamybeatscript, steamyproscript, steamyjoiscript, steamyfixscript – is now a draft first. It plays and can be shaped as before, but it waits in steamytoy's own folder instead of landing beside your video. steamyexport lists the drafts on the left, the clip with its script line in the middle and the choices on the right; the tab shows how many wait.
- **Export writes the names every player finds:** `Clip.funscript` for strokers and `Clip.vib.funscript` for vibrators, next to the clip (points sorted, whole numbers, UTF-8). Or **a folder** with a copy of the clip and its script, or **a zip** with both, to pass on.
- **Never over a file without asking.** When a funscript is already there, a card says so: **Keep both** (the new one gets “ (2)”, chosen at first), **Replace** (the old one goes to the Windows recycle bin) or **Skip** (the draft stays). Names with characters some players and the Handy can't read (é, #, …) get a note; nothing is renamed by itself.
- **steamytoy's mark stays inside every exported script**, always – there's no option to remove it. A short hint reminds you that EroScripts doesn't allow unedited AI scripts: edit and check it first, and say how you made it.
- **Cancel the draft** moves it to steamytoy's *deleted steamyscripts* folder, so you can get it back. Many drafts (the queue overnight) are exported or cancelled together; an exported script you change again becomes a new draft, the one in your folder stays as it is.
- Scripts that are already beside your videos stay there and keep playing. Settings → Library → steamyscripts says where new ones go now.

## 1.67.0 — 2026-12-11

- **Under the hood: every tab has its own files.** The window used to be one long page, one style file and one list of commands for everything. Now each tab has its own folder in `app/src/tabs` (its page, its look, its code), Settings and the popups have theirs, and the commands are split the same way in `app/src-tauri/src/cmd`. Nothing changes on screen: every tab was compared before and after, element by element. It makes the next bigger steps easier and safer.

## 1.66.23 — 2026-12-11

- **A stroker's line shows under the video again.** With *The script line* switched off in the script view's menu, a stroker showed nothing at all – a vibrator still had its area. For a stroker the line is what the toy does, so it now shows whenever that layer (now called *What the toy does* with a stroker) is on.

## 1.66.22 — 2026-12-11

- **Strokers move more gently.** Every stroker now has a safety guard, whatever the script, pattern or speed limit asks: never faster than a full stroke in about a third of a second, a move that turns back half way gets extra time instead of a sudden jolt, and the toy keeps a little away from both ends. Strokers that only take a position glide there in small steps. Fast scripts feel shorter now – that's the guard.

## 1.66.21 — 2026-12-11

- **A video keeps the feel you gave it.** Change Curve, Lows, Quiet below or any other feel setting in steamygen's sidebar, watch another video and come back: your settings are back. A video you never changed still starts fresh, and Reset forgets it again.

## 1.66.20 — 2026-12-08

- **steamyedit saves a steamyfixscript again.** Editing a fix that sits beside the video (`Clip.vib.funscript`) or in steamytoy's own folder and pressing Save no longer says the funscript doesn't belong to the video. The fix keeps its card, so it stays a steamyfixscript.

## 1.66.19 — 2026-12-08

- **Videos you fixed show steamyfixscript in steamylib again**, also when their fix for vibrators sits beside the video as `Clip.vib.funscript`.

## 1.66.18 — 2026-12-08

- **Every handmade script of a video gets its own row:** a video with `Clip.funscript`, `Clip.vib.funscript` and `Clip.vib2.funscript` shows three Funscript rows in steamygen's script list, each saying what it's made for. Click one to play it; steamytoy remembers your pick for that video. What a script is made for comes from its name first (`.vib`, `.vib2` … are for vibrators), then from what its maker wrote, then from its shape.
- **Fix starts from the stroker script** when a video has both kinds.

## 1.66.17 — 2026-12-08

- **Fix goes one way for now: stroker funscripts, made to fit your vibrator.** The *This funscript is for* / *Make it for* switches are gone; the top of Fix says *Stroker → Vibrator*. With a stroker, or a funscript made for vibrators already, there's no Fix row and the Fix button says why. Fixes for strokers come later.
- **The Funscript row after Fix plays the funscript again**, not the fitted points Fix was playing.

## 1.66.16 — 2026-12-08

- **A hand-edited copy says where it's edited:** steamygen shows one plain note with *Edit it in steamyedit* as the main button and *Use the sliders on the original* next to it, instead of dimmed sliders that looked broken.

## 1.66.15 — 2026-12-08

- **Your hand edits are safe from steamygen's settings:** while a copy you edited in steamyedit plays, its settings don't change it. *Use the sliders on the original* (1.66.16) plays the one it came from, where the settings work as before.

## 1.66.14 — 2026-12-08

- **Kept copies stop multiplying:** a copy that plays ("– 2", "– edited") is updated in place when you change a setting, instead of making one more copy each time.
- **steamygen's script list says which copy plays:** "steamybeatscript – edited" in its row, and the plain one is called *original*.

## 1.66.13 — 2026-12-08

- **steamyedit shows if your edits are saved:** a small chip in its bar says *Not saved* while you edit and *Saved · edited copy* (or *funscript*) after Save, and steamytoy's logo lights up once in the script's colour when it saves.

## 1.66.12 — 2026-12-08

- **An edited steamyscript stays a steamyscript:** Save in steamyedit keeps it as a copy next to it ("… steamybeatscript vibe – edited"), which plays from then on. The one it came from stays as a small row under it in steamygen's script list, and the video's funscript isn't touched.

## 1.66.11 — 2026-12-08

- **steamyedit starts from the script steamygen plays:** a steamyscript when one plays, the funscript otherwise. Opening steamyedit no longer switches steamygen back to the funscript.

## 1.66.10 — 2026-12-08

- **Make works on a video that plays its funscript:** the Make buttons in steamygen's script list make the steamyscript, whichever sidebar tab is open.

## 1.66.9 — 2026-12-08

- **Your edit of a steamyscript stays:** saved from steamyedit into the video's funscript, it is the script steamygen plays from then on.
- **Picking a script after Fix sticks:** leaving Fix no longer puts back the script that played before it.

## 1.66.8 — 2026-12-08

- **The bar under a tile takes the same colour as its tag:** the colour of the script that opens.

## 1.66.7 — 2026-12-08

- **A video with several scripts opens with the best one, and you can change it.** The order is steamyproscript, then steamybeatscript, then steamyfixscript, then the funscript. Pick another one in steamygen's script list and it's kept for that video. steamylib's tag shows the one that opens, in its colour; the funscript is the small + after it.

## 1.66.6 — 2026-12-08

- **A video with a funscript opens as itself, not in Fix.** Fix stayed on after you used it, so the next video with a funscript opened in Fix too. Now Fix belongs to the video you used it on; another video plays its funscript, and Fix comes only when you pick it.

## 1.66.5 — 2026-12-08

- **The mouse pointer is in steamytoy's pictures.** Ctrl + D and the feedback key's picture now show the pointer where it is (an arrow, a hand …), so you can point at what you mean.

## 1.66.4 — 2026-12-07

- **Funscripts made for vibrators are known even without .vib in their name.** Before, only *Clip.vib.funscript* counted as a vibrator script; every other handmade funscript was taken for a stroker. Now steamytoy also reads the file: when its maker says it's for a vibrator (for example "Made for Lovense Gush"), or every hit goes up to at most half and back to 0, it's a vibrator script. It then plays the way it was made (the line is the strength), says *handmade · for vibrator*, and a stroker doesn't move with it (like with every vibrator script).

## 1.66.3 — 2026-12-07

- **A long video no longer closes steamytoy when its sound is read.** Some videos have a part steamytoy's own sound reader turns down (for example an HEVC video with a large header), so they went the old way: the whole file into the window. steamytoy looked at the file's size only after reading it, and a 1.4 GB video closed the app while Fix checked its beat. Now the size comes first, and with FFmpeg set up (Pro's, or one you picked) such videos are read through FFmpeg, piece by piece.
- **steamyhero is hidden for now.** Its tab and *Add to steamyhero* are gone until it's further along; your projects stay.

## 1.66.2 — 2026-12-07

- **The band at the bottom of the timeline shows only real off.** 1.66.1 guessed that a vibrator can't be felt below 15 %, which was wrong: even 3 % is felt. Now the band marks only what really goes out as 0 (below 2.5 %, because vibrators get their strength in 5 % steps). The slider *Too weak to feel below* in Settings → Toys is gone again.

## 1.66.1 — 2026-12-07

- **See what your vibrator can't feel.** steamygen's timeline has a striped grey band at the bottom: below it your toy is on, but too weak to feel, so those parts feel like off. Set its height per toy in Settings → Toys → *Too weak to feel below* (it starts at 15 %, 0 hides it). It only shows; nothing plays differently.

## 1.66.0 — 2026-12-07

- **Peaks and Lows instead of Contrast.** Contrast is now two sliders for vibrator scripts (steamygen → Toy): *Peaks* pushes the strong parts up towards full strength, *Lows* pushes the weak parts down towards off, each on its own. The timing stays the same. If you had Contrast set, both start at that value.
- **Fix: Slips off the beat.** A new row under Timing. Where a funscript's hits land between the beats for a while, at the song's own speed, those parts move back onto the beat. Off: they stay where the maker put them. Needs the music, like *Skipped beats*.
- **Fix's timeline is calmer.** Only the version your toy plays is drawn. Point at the timeline to see the other one over it.

## 1.65.4 — 2026-12-07

- **Edges glows on the player's edge again.** steamyhelper's Edges look now lights up the edge of the whole player, black bars included. If you liked it on the picture itself, Edges' settings have *Sits on: The player / The picture*.

## 1.65.3 — 2026-12-07

- **steamytoy never opens on a screen that's off.** If the place it remembers is on a screen that's switched off or unplugged (a TV, a second monitor), it now starts in the middle of your main screen instead of somewhere nobody sees it.

## 1.65.2 — 2026-12-07

- **No browser extras.** steamytoy's window is drawn by Microsoft Edge, and some of Edge's own extras still showed: the little picture menu (hide / copy / visual search) when you point at a picture, dragging pictures out, the blue text highlight, picture-in-picture on hover videos. All gone; typing fields work as before, and steamytoy's own right-click menus stay.

## 1.65.1 — 2026-12-07

- **The feedback picture key can be changed.** Where a feedback helper runs on the same PC, Settings → Playback and the eye's ▾ menu have a *Feedback picture* key next to the other two (F19 to start; Ctrl + Shift + F still works while no other key of yours is it). No key is used twice.

## 1.65.0 — 2026-12-07

- **Fix: save over it, or keep a copy.** Once a funscript has a fixed version for your toy and you change a switch, Fix's button splits in two: **Save over it** replaces the version that plays, **Save as a copy** keeps it too. The copies are small rows under *steamyfixscript* in steamygen's script list, with when they were made: **Play** switches to one, **×** deletes it (it goes to *deleted steamyscripts*). The one that plays keeps its name, so other players still find it.
- **Any key for the covered picture.** Setting the covered-picture key (or censored mode's on/off key) to F19 or Ctrl + Shift + F took a feedback picture instead; now the key is taken.

## 1.64.0 — 2026-12-07

- **Pick between kept copies.** With *Keep both* (Settings → Library → steamyscripts → Making one again), every script you make again is kept as a copy. The copies now show as small rows under their script in steamygen's script list, with their name (`– Wild`, `– 2`) and when they were made: **Play** makes that copy the one that plays, **×** deletes it (it goes to *deleted steamyscripts*, you can get it back). The one that plays can't be deleted. Before, only the newest could be played and the others just stayed in the folder. The example under the setting says steamybeatscript now.

## 1.63.3 — 2026-12-07

- No more test switches: *Song speed sets the strokes* (steamygen Pro → How it's made) and *The faster tracker* (Settings → Playback → steamygen Pro) are gone. Both were off unless you switched them on, so nothing changes for most people; if you had one on, new and updated steamyproscripts are made the normal way again. Ideas like these are measured first now and only come into steamytoy once they're clearly better.

## 1.63.2 — 2026-12-07

- When steamytoy saves a steamyscript again, its log now says which settings changed (for example "shape rhythm → sound, density 1 → 0"), or that they stayed the same. It helps find out later why a script changed.

## 1.63.1 — 2026-12-07

- Bump width no longer chops a bump into many small ones: small dents on the way up or on top of a bump (common in steamyproscripts) don't count as the end of a bump any more. Each bump stays one bump, just shorter.

## 1.63.0 — 2026-12-07

- **Bump width**, a new slider under Contrast for vibrator scripts (steamygen → 3 Toy): a sideways Contrast. Each bump ends sooner and drops straight down, so you feel every one on its own. Its start stays on the beat and its top stays as strong; the quiet between the bumps gets longer. The script view shows it.

## 1.62.2 — 2026-12-07

- Making a steamyproscript again now really uses the pose backup: what Pro's AI saw before 1.62.0 is looked at again once the pose backup is downloaded, instead of being reused (the script came back at once, without the new AI). It takes as long as a new steamyproscript the first time.
- A delete really deletes now. *Delete all steamyscripts* also deletes everything steamytoy noted about them – what Pro's AI saw, its beats, Classic's sound notes, what a JOI said – so making a script again starts from the beginning. Afterwards it looks again and says *checked: everything is gone ✓*, or what's still there. Deleting one steamyproscript always takes what the AI saw in its video along.

## 1.62.1 — 2026-12-07

- Settings → Playback → steamygen Pro → **AI models…** opens Pro's model list: which models are here, the new optional ones (like the pose backup of 1.62.0) and the speed test. Before, the way in was hidden since the script list came in 1.47.0.

## 1.62.0 — 2026-12-07

- Pro keeps seeing the body where its pose AI used to lose it, often in 3D and animated clips: when the first pose AI (RTMO) finds nobody on a frame, a second one (DWPose, Apache-2.0) looks. RTMO stays first, because it finds couples better. Two new optional downloads in Pro's model list (335 MB); without them Pro works as before. Older steamyproscripts offer the update (the AI looks at the video again).
- steamyhome has a story for steamylib's new bar.

## 1.61.1 — 2026-12-07

- Links are calm grey-white now (bold, underlined, white when you point at them), so the one pink thing on a screen stands out.

## 1.61.0 — 2026-12-07

- Easier to read everywhere: the main button of each screen has near-black writing on its colour, text uses three clear greys (nothing dimmer), and second buttons have a border you can see.
- Buttons that can't be pressed yet are plain dark instead of see-through, and *Make the video* in steamyhero says why next to it (*Comes in a later step*).
- Empty pages (*No video open*, *Pick a video from the queue*, *Drop a video here*) have filled words with one word in pink; *Open steamylib* is the main button there.
- Pink is kept for the most important thing on a screen.

## 1.60.0 — 2026-12-07

- steamylib has a new bar, in two calm rows. On top the tools: search (it also finds folders and offers kinds, tags and folders while you type; **Ctrl + F** jumps in), **Filters**, **Sort**, the tile size, Tiles / List, *Surprise me* and *Make steamyscripts*; *Check scripts* and *Resync library* are behind ⋯.
- Below it, what you're looking at: the kinds as chips with their counts and colours – Funscript, steamybeatscript, steamyproscript, steamyfixscript, JOI, No script yet – one or several at once. The filters that are on show next to them with ✕, and *58 of 1110* with *Clear all*.
- Filters open as one wide sheet under the bar: Played (not played yet, played, favorites), Length, Intensity, Your tags, Script version, What's shown and Folder, every choice with how many videos it leaves, and *Show hidden videos*. *Not played yet* and *Hidden* moved here from the old dropdown.
- Sort is one button that says what it does (*Recently added · newest first*); in its menu, the line you're on turns the order round. Length has new steps: under 5 · 5–15 · 15–40 · over 40 minutes.

## 1.59.1 — 2026-12-07

- Smaller tidy-ups in the texts (the version history, the guide and What's new).

## 1.59.0 — 2026-12-07

- Settings → Library → steamyscripts: **Delete all steamyscripts**. One button deletes every script steamytoy made (steamybeatscripts, steamyproscripts, steamyjoiscripts, steamyfixscripts – tick which kinds), for good. Funscripts and steamyscripts you changed by hand or in steamyedit stay. The popup counts them first, says what stays, and only deletes on a second click. Each file is checked by what's inside right before it goes, so a funscript is never touched. What Pro's AI saw stays, so making them again is quicker.

## 1.58.0 — 2026-12-07

- steamyjoiscript: a pussy or butthole in view hits harder. The vibrator goes about +30 up and stays there while it's in the picture (before: about +10, then it faded); the stroker goes the whole way and faster there.
- steamyjoiscript: naughtier and more playful. Many more naughty words and phrases count (*good boy*, *so wet*, *edge*, *tight* …), and the stroker answers them too: a quick little burst, or one deep slow stroke. Teasing livens up for a few seconds after a naughty line. Older steamyjoiscripts offer the update (a quick read, no new watching).

## 1.57.0 — 2026-12-07

- steamyjoiscript: a hand holding a toy (a Fleshlight, a dildo) is followed too. Before, only an open, empty hand counted as the stroking hand, so the strokes of a hand around a toy were missed. Older steamyjoiscripts offer the update (a quick read, no new watching).
- steamyjoiscript: a JOI where only a few orders are heard is no longer dropped quietly. Pro leads, and the hand and the naughty words go over it; the card says so.
- steamyhome: a small *Talk to steamycorner* box with a button to the Discord.
- The air pump's label *untested* is gone: it was tried with a real Lovense Max 2.
- A steamyjoiscript's "new version" bar sits in its own card now (it was hidden with the sound tools).

## 1.56.4 — 2026-12-07

- Pro keeps a hand's strokes when the camera moves along with it (a POV handjob). The trackers saw the hand stand still and the script went flat. Now, where the line is lost but the picture still changes in the stroke rhythm, that rhythm fills the gap. The strokes the AI did follow stay as they were. Older steamyproscripts offer the update (a quick read, no new watching).

## 1.56.3 — 2026-12-06

- The AI's body part tags above the script view: parts that come into the picture within a second of each other share one tag, the most important first (*Pussy · Anus*). Before, only one of them showed its word, so a smaller part could seem to come first.
- Pro's Balance on a sex loop: the slapping sounded like a steady beat, so new steamyproscripts started with a bit of music. A PMV is cut every few seconds, so a video that's hardly cut (under 8 cuts a minute) now starts at *all the action*. The sound check also hears it earlier: music fills the sound, while slaps and moans leave quiet gaps. *How it's made* says why.

## 1.56.2 — 2026-12-06

- steamyhome: the wall of videos reaches the right column again (it could stop at two thirds of the width), and a tall video no longer squeezes the Most played row.
- steamyhome's bottom line shows the newest big news from What's new (it could still show an old story); *Show me* takes you to its tab, the title opens What's new.
- Without favourites, the line next to *your newest videos* says so, and that favourites take their place once you give a video a ♥.

## 1.56.1 — 2026-12-06

- The Funscript and steamyfixscript tags on steamylib's tiles look like the steamyscript ones now: a dark tag with a line in their colour (Funscript cyan, steamyfixscript mint), no capitals. The small "+" for a video that has a steamyscript too shows that script's colour.

## 1.56.0 — 2026-12-06

- **steamyhero shows the video.** A small picture of the round's video sits next to its beats, muted and in step with the song, so you see where each beat lands while you fix or tap it. Click it to make it bigger or smaller. A sharper steamy4k copy is used when there is one.
- **What's new is easier to read:** the biggest news on top as a headline, with one button that takes you to its tab; then one line per change with the tab it belongs to and its version. Everything earlier is folded away, Esc closes it.

## 1.55.0 — 2026-12-06

- **steamyhero takes its songs from steamylib.** The tabs are one path now: a small steamylib on the left of 06 steamyhero; click a song or drag it to the middle and it becomes a round. In steamylib, right-click → *Add to steamyhero*, or drag videos onto the 06 tab.
- **The beats come from the song's own script** made in steamygen: a funscript, steamyfixscript or steamyjoiscript gives its strokes, a steamyproscript Pro's beat finder, a steamybeatscript what Classic hears. Each round takes its script's colour, in the strip on top and in the list.
- A song without a script: steamyhero listens itself and offers to make its steamybeatscript. A sharper steamy4k copy of the song is noted for the video.
- The file picker is gone: songs outside steamylib, add their folder to steamylib first.

## 1.54.0 — 2026-12-06

- **Classic hears soft beats.** Its beat finder listens to the hi-hats and snares too, not mostly the bass drum, so songs without a hard kick get a beat (before, some got none at all). It also keeps up better when a PMV changes tempo and pulls less towards 120 BPM. Tuned overnight against a beat AI on 128 music videos: it now finds about 69 % of their beats instead of 60 %.
- steamybeatscripts made before 1.54.0 show that a newer version can make them better (*Update* writes them again in seconds). steamyhero's beats get better the same way.

## 1.53.0 — 2026-12-06

- New tab **06 steamyhero** *(experimental)*: make your own Cock Hero, step by step. Step 1 is here: pick your songs, each becomes a round, and steamyhero finds the beat (Classic, or Pro's beat finder if Pro is set up).
- Fix the beat where it's off: click a beat to pick it, drag it, double-click to add one, Delete to remove. ½× and 2× for the whole song, −10 / +10 ms, *Find again*.
- **Tap the beat:** press Space on every beat while the song plays; your taps become an even beat there.
- Breaks between the rounds, words at their time, horizontal or vertical, a length goal, and an optional click on every beat. Everything saves by itself, with Undo and Redo.
- Next steps: the climb (how hard each round gets), your clips on the beat, the look of the beat bar, and making the video.

## 1.52.1 — 2026-12-06

- *Soften the colours* now calms every script mark too: the lines under the videos in steamylib, the mini steamylib and steamyhome, the small squares, the tags and the Now playing plate. Videos and pictures stay as they are.

## 1.52.0 — 2026-12-06

- Classic's colour is **Ultraviolet** now (violet to deep blue-violet) instead of Acid: the window while a steamybeatscript plays and all its marks. It's far from every other kind and from steamy's pink.
- New in Settings → Playback: **Keep steamytoy's own colours**. The window stays pink and cyan whatever plays; only the things that name the script (the Now playing plate, the squares and lines in the lists) show its kind's colour.
- New in Settings → Playback: **Soften the colours**, a slider (off – 80 %) that makes the colours calmer when they're too much in your face.

## 1.51.1 — 2026-12-06

- When your toy connects, steamyvibe's heart lights up with a big **ON** for a second and the toy's name gives a short split jolt. Not when it goes away or you press Stop; Windows' *reduce motion* turns it off.

## 1.51.0 — 2026-12-06

- New colours, the first step of the new look: with nothing playing, steamytoy wears its own pink and cyan – the main buttons and the line under the tab you're in run from cyan to pink.
- Classic's colour is **Acid** now (a bright yellow-green) instead of pink: the whole window while a steamybeatscript plays, and its marks everywhere – the squares in the lists, the line under each tile, the tags, the Now playing plate and the dot on tab 03. Pink stays steamy's own colour.

## 1.50.3 — 2026-12-06

- Fixed: fullscreen (double click or F) kept steamygen's sidebar while a steamyfixscript played, so the video was squeezed into a thin strip on the left. The video fills the screen again.

## 1.50.2 — 2026-12-06

- steamyvibe: the vibrator's circle has a trail like the stroker's ring – a soft pink afterglow that stays at the size it just had and sinks back slowly when the strength drops.
- Fixed: *Edit "…"* still named the pattern you had before you clicked another one.

## 1.50.1 — 2026-12-06

- steamyvibe: the stroker's heart looks like the design now – a glowing track with a bright ring as wide as the track, a soft trail that fades away from it, rings behind and your range written beside it.
- The *try it once* test-clip card is gone from steamyvibe.
- Sound mode no longer squashes the glow: its settings sit side by side below it.
- Fixed: while steamytoy looked for your toy, *Searching… 12 s* was dark on a dark button. The toy line looks the same in every state now (no frame when it isn't connected), and *Connect my toy* is a button like the others.

## 1.50.0 — 2026-12-06

- steamyvibe is new: **the glow.** Your toy's heart is in the middle. For a vibrator it's a glowing circle that grows and lights up as strong as the toy runs right now, with the strength in it. For a stroker it's an upright track with a ring where the toy is, a trail behind it, your range marked, and the strokes a minute next to it. Under it, one big Start.
- Your toy is one line on top: its name, connected, battery, timing, and *Test buzz* (*Test stroke*), *Sync & speed test* and *Toys & connection*. *Disconnect* is inside *Toys & connection* now.
- *Limits*, *Triggers* and *Session timer* are three small buttons that say what's set; each opens its settings over the page, one at a time (× or Esc closes it).
- The patterns are one row at the bottom. *Edit "…"* opens the editor above them; on this page it starts closed.
- Sound mode keeps the glow: it follows the sound, and the sound settings take the patterns' place.

## 1.49.0 — 2026-12-06

- steamyhome is new: **your favourites** fill most of the page – one big *Tonight's pick* with *Play* and *Another one*, and six more favourites next to it. Every picture keeps its video's shape (wide, upright or square), nothing is cut. Without hearts yet, your newest videos are there and it says how to add one.
- **Most played** is a row of six with big rank numbers and how often you played each, *this month* (played in the last 30 days) or *all time*.
- Pointing at a tile plays it silently for a moment; a click opens it. In censored mode the tiles are covered and the names hidden.
- What's new is one slim line at the bottom: the newest story, *Show me*, and *Everything new* (the stories with their moving pictures), *Keys* and *Known issues*.
- The right column: *Pick up again*, your toy, making scripts, your library. *Get going* only shows until its three steps are done.
- *Show me* on something in steamygen with no video open opens the video you played last (paused), so the button is there to light up.
- An upscaled copy stays on its original's tile when you renamed the original (it's found by its length next to the copy).

## 1.48.0 — 2026-12-06

- Fix's list is the same for every video now: *Fix checked this script*, with how much it found and fixed, then every check in three groups (Timing · Feel · Clean-up), always in the same order for the kind of toy. What wasn't found is grey and says *not found*; the beat checks say *needs the music* for scripts that follow the action.
- One line per check: its switch, its name and what it found (spots, ms, max %). Click a line to read what it does, one at a time; a grey line says what Fix looked for.

## 1.47.2 — 2026-12-06

- Fix's *A bit early / A bit late* switch says what it does: on, the hits are moved onto the beat; off, they stay where the maker put them. Before, it said "Now they land on it" even when it was off.
- The check for early or late could match a script's hits with the next beat and call it far too late (more than a whole beat). Of the shifts that fit nearly as well, it takes the smallest now; this also helps the timing check. A saved fix is looked at again when you open Fix, and your switch stays as you set it.

## 1.47.1 — 2026-12-06

- Fix has a new switch, *Skipped beats*: where a funscript hits on every beat (or every second one) and then leaves out one to three beats, each gets a hit (or a stroke) shaped like the one before the gap. Longer pauses stay as they are. It needs the song's beat, which Fix reads when it checks if the script is early or late, so it only shows for scripts that follow the music. Off: the gap stays.

## 1.47.0 — 2026-12-06

- One list at the top of steamygen's sidebar, *Scripts for this video*, instead of the small script buttons and the Classic · Pro · Fix row. Every script the video has or could have is one row: its colour, its full name, how it's made, and *ready*, *▶ playing* or *Make*.
- Click a row to play that script and see its settings below. A row that isn't made yet shows its settings, and *Make* starts it.
- The order: the funscript, its steamyfixscript right under it, then steamybeatscript, steamyproscript and steamyjoiscript (only for videos where someone gives orders). The steamyfixscript row only shows for videos with somebody else's funscript; the AI rows hide with the AI.

## 1.46.3 — 2026-12-06

- Fixed: a steamyfixscript saved in steamytoy's own folder (every stroker one, and vibrator ones when the name beside the video was taken) still showed as a cyan Funscript in steamylib, the mini steamylib and while it played. It's mint now, like the ones saved beside the video.

## 1.46.2 — 2026-12-06

- A steamyfixscript takes your Toy feel settings (strength, curve, smoothing …) like a steamybeatscript does; it no longer plays locked "as made".
- In Fix, the Toy feel card sits in steamygen's sidebar under the switches. After takes your settings, Before still plays as made.
- While a fitted funscript plays, its colours are mint everywhere: the line in steamylib's tiles and their label, the mini steamylib, and steamygen's lines.

## 1.46.1 — 2026-12-06

- The rename shows how far it is ("Renaming 12 of 275…").
- The window's buttons (minimise, maximise, close) sit flat in the top bar, without their own box.

## 1.46.0 — 2026-12-06

**New script names**
- Classic's scripts are called **steamybeatscripts** now (`Clip steamybeatscript vibe.funscript`). steamyproscript and steamyjoiscript stay as they are.
- A funscript fitted to your toy by Fix is a **steamyfixscript**, with its own colour: mint.
- Once after the update, steamytoy offers to rename your old steamyscripts: one click, nothing is written over, and Undo in Settings → Library puts the old names back. You can say *Not now*: the old names keep working, and the rename stays in Settings → Library.
- Fixed: closing steamytoy while the video filled the screen saved that size as the window's normal size.

## 1.45.0 — 2026-12-06

**steamyfix moves into steamygen**
- steamygen's row is now **Classic · Pro · Fix**. Fix makes a funscript somebody else made fit your toy, right next to the video, with the same switches as before. The top bar has six tabs now.
- Fix is only lit when the video has a funscript somebody else made; otherwise it says why.
- When you pick Fix, it checks by itself if the funscript is early or late against the music.
- Before and After on the script timeline: the version your toy plays is the filled wave, the other one a thin white line over it, with a small legend.
- With all AI hidden, steamygen's row stays with Classic and Fix (only Pro goes).

## 1.44.0 — 2026-12-06

**A calmer top bar**
- The tabs aren't boxes any more: only the tab you're in is white, with one thin line under it in the colour of the script that plays.
- steamylib's count is small and grey, and the kind of script that plays shows as a small square in its colour on steamygen's tab (amber for Pro, pink for Classic, red for JOI, cyan for a funscript).

## 1.43.1 — 2026-12-06

**steamyfix**
- **Check if it's early or late** listens with Pro's beat AI first, when Pro is set up. It hears soft beats and songs that change tempo, so a music video with a gentle beat isn't "no beat" any more.
- Without Pro, the note says plainly that Classic can't hear a steady beat in this song.
- **Start every funscript like this** (new switch under Save): your switches and Thrust strength become the start for every funscript that goes the same way (stroker to vibrator, say). Changes you make while it's on are kept too.

## 1.43.0 — 2026-12-06

**steamyfix: stroker scripts on a vibrator feel every thrust**
- **Thrust strength** (new slider, stroker → vibrator): how far the vibration drops between two thrusts. Low is an even buzz that follows the speed; high drops deep after every thrust, so each one stands out.
- **A calm script** (new fix, on by itself): when a script's fastest strokes are slower than full speed, they now reach full strength instead of staying weak.
- **Long even stretches** (new fix, on by itself): 10 seconds or more of the same thrusts drift slowly a little stronger and weaker, so they don't numb you.

**× always works**
- The window's buttons (minimise, maximise, ×) stay on top of every popup, also What's new and the welcome screen.

## 1.42.0 — 2026-12-06

**Quick hits: Punchy or Smooth**
- Under *Quick hits reach full strength* there's a new choice, **After a hit**: **Punchy** (new, the default) drops fast after each hit, so the short pauses between hits stay and every hit feels like its own punch. **Smooth** fades slowly like before, and the hits melt into one strong stretch.
- Pro's vibrator scripts felt flat mostly because of the slow fade, not the scripts: no need to make them again.

**The script timeline keeps its height**
- With *AI view* on, the wave doesn't get smaller any more. The line under it is now the wave's floor: pink where the music leads, amber where the action leads (split by how much each leads), the playing part brighter, the part's name just above it.
- What the AI saw stands on the wave itself: a thin line at the moment and the word on a small plate at the top.

## 1.41.0 — 2026-12-06

**Live controls while you watch**
- **Rest** – hold **Z** (or the button): the toy is quiet, the video goes on. Let go and it comes back in softly.
- **I'm close** – **E**: the toy stops at once, rests 10–15 s (a little different each time), then comes back in. Press again while it rests and it rests longer.
- **Finish** – hold **X**: full, inside your toy's limits; let go and the script comes back in softly. It ends by itself after 90 seconds, and when steamytoy loses the keyboard.
- **Intensity** – **−** / **=** in 10 % steps (finer at the low end for vibrators). A stroker's strokes get shorter or longer around their own middle.
- **Stroke window** (strokers) – **↑** / **↓** longer or shorter strokes, with Shift they move up or down. Always inside your toy's range.
- **Stop now checks itself:** it goes out again three times in the first second, and says so if the toy didn't confirm it. Stop also clears all live controls.
- The rest and coming-back times are in Settings → Playback → Live controls. Your toy's limits always come last.

## 1.40.2 — 2026-12-06

- Without a script the look is fully neutral: the empty stage and the chosen Pro tab lost their last violet tint (with a script they take a dark tone of its colour).

## 1.40.1 — 2026-12-06

**The feedback key**
- It's **F19** now; **Ctrl + Shift + F** still works for keyboards without it. If you gave F19 to a trigger, a stop key or censored mode, only Ctrl + Shift + F sends.
- Feedback pictures cover only the video and the pictures from it (thumbnails, the AI view), so names and words stay readable. Censored mode and its picture (Ctrl + Shift + D) still cover everything.

## 1.40.0 — 2026-12-06

**The script sets the colours**
- **The whole app takes the colour of the script that plays:** cyan for a funscript, pink for a steamyscript, amber for a steamyproscript, red for a steamyjoiscript. Without a video or a script it stays white. The top bar, buttons, sliders, the frame, the script wave and the little things follow, and it changes as soon as you switch scripts or make a new one.
- Kind markers (the coloured squares and lines in the list, the script tags, the Now playing line), the wordmark and the red Stop keep their own colours.

## 1.39.1 — 2026-12-06

**A feedback key for testing**
- **Ctrl + Shift + F** sends a covered picture of the window (like censored mode) with the version and the tab to a feedback helper on the same PC (`localhost`), if one is running. Nothing leaves your PC; without the helper it just says it isn't open.

## 1.39.0 — 2026-12-06

**A calmer, darker look inside the tabs**
- **Darker, neutral blocks and backgrounds** in every tab and popup, with plain grey lines between them instead of glowing pink ones. The video's frame is one thin line.
- **Pink stays where you act:** buttons and their effects, chosen chips, sliders, the play button, the script line and the empty stage's horizon look as before.
- **The bold display font only a little:** the wordmark and the word on an empty stage. The tab numbers on top, the sidebar's numbers and the big numbers inside the tabs use the normal font.

## 1.38.2 — 2026-12-05

**Fix: the air pump froze steamytoy**
- **Switching on the air pump** (Lovense Max / Max 2) froze the window a second later ("Not Responding"). steamytoy waited on itself while asking for the pump's level. It doesn't any more.

## 1.38.1 — 2026-12-05

**Pro: the song's speed sets the strokes (test switch)**
- **New switch in Pro's *How it's made*: *Song speed sets the strokes*.** In the parts the music leads, slower songs (under about 128 BPM) get two strokes per beat and faster ones one, landing on the beat. Off by default. Measured on music videos with handmade scripts: the music's parts matched them clearly better (0.41 → 0.49), and the whole script beat the plain metronome for the first time. Eight videos are few, so it's a test first.

## 1.38.0 — 2026-12-05

**You always see which script plays**
- **In the Now playing line:** after the video's name, a coloured plate says what plays and where it comes from: *Funscript* (handmade, cyan), *steamyscript* (Classic, from the music, pink), *steamyproscript* (Pro, from the video, amber), *steamyjoiscript* (JOI, from the voice, red) or a *Funscript · fitted* by steamyfix, each for vibrator or stroker. In a narrow window the longer part goes first.
- **The pill next to the 03 tab** shows the same kind in its colour while something plays.

**A new empty stage**
- **Without a video,** steamygen, steamyedit and steamy4k show a quiet horizon: a violet floor under one magenta line, the words above it. The block pattern is gone, and the neon frame waits until a video plays.

## 1.37.0 — 2026-12-05

**steamygen's sidebar: you can see what's clickable**
- **Every card is a row you can click:** a border, a boxed arrow in front, the title in white and its value in a small box on the right. Under the mouse the row lights up in the tab's colour (Script pink, Shape violet, Toy green, Timing orange, Video white); an open card has that colour on its edge.
- **The five tabs are buttons now,** the one you're on joins the panel below it. The script chips on top have a border, one that isn't made yet is dashed with a **+**.

**Changes**
- **The mini steamylib sorts on its own:** the same choices as steamylib (recently added, name, length, most played, last played, intensity) and a button to turn the order round.
- **Pick how big steamytoy is on the first start:** 100 to 200 %, the same as in Settings.
- **Edit a funscript:** when the video's own funscript plays, steamygen's sidebar has *Edit it in steamyedit*.

**Fixes**
- **Classic stood at 99 % for a while** when the video's sound was read already: finding the beat counted as the wrong step. It shows *Finding the beat and the parts* now.

## 1.36.1 — 2026-12-05

**Changes**
- **steamyfix without a video shows its real screen, dimmed:** the switches on the left, the place for the video and the before/after line are there in grey, each with a small label of what it does. In the middle a card lists your last videos with a funscript; one click opens one in steamyfix. With none yet, it says how to add one.

## 1.36.0 — 2026-12-05

**A mini steamylib next to the player**
- **steamylib on the left of steamygen:** a narrow list of your videos, with the folder, a search and *All · With script · No script*. Each row shows the picture, its length, the kind of script, how often you played it and its heat line. The playing one is marked, *Play later* sits on top. One click plays a video, right-click opens its menu.
- **One button at each end of the bar under the video:** the left one folds the list, the right one folds the sidebar (keys **B** and **S**). Both are remembered.

**Changes**
- **steamytoy starts on steamyvibe again.** steamyhome can still be picked: *Settings → Playback → When steamytoy starts*.
- **steamyfix comes after steamygen** in the tabs.
- **steamytreats catch more reveals:** the hearts now also come where Pro saw the pussy appear without marking it as a reveal.
- **The coloured bar on the left of steamygen's sidebar is gone.**

**Fixes**
- **The play button after Esc:** holding it, pressing Esc and letting go started the video and the toy in steamylib. Now it only works while you see the player.

## 1.35.0 — 2026-12-05

**steamytreats: little effects on very sexy moments**
- **Hearts on a reveal:** when Pro sees the pussy revealed, and it stays in view (not just a blip), small neon hearts come in from the edges of the picture and beat twice. Right on the frame of the reveal, because Pro knows the whole video ahead. Not while there's a penis in the picture or sex going on.
- **Treats**, a new button next to *Helper* under the video, turns them on and off. They need a steamyproscript of the video (steamygen Pro). More treats will follow.

**Fixes**
- **Ctrl + D switches censored mode on and off, and it stays that way.** The censored picture on the clipboard moved to **Ctrl + Shift + D**. Both keys can be changed in *Settings* and in the eye's ▾ menu.
- **The AI view doesn't hold the video any more:** it plays at once, and the AI's boxes come in while it looks. A small note in the corner says how far it is.
- **The speed test says when Bluetooth can't keep up:** while a speed plays, it shows how fast your toy answers, and warns when hits merge into one burst. Pick a slower speed as your top then.
- **steamyfix without a video** explains what it does in three steps and lists your videos with a funscript, one click opens one.
- **The edge glow** (steamyhelper's *Edges*) stays on the picture and doesn't spill onto the black bars beside it.
- **No more labels in the corners** of the video and the other live pictures.

## 1.34.1 — 2026-12-05

**Calmer**
- **The neon frame around the video stands still** instead of pulsing, and you can switch it off: *Settings → Playback*, and on the first-start screen.
- **No moving line under the tabs** any more. The thin line under the top bar stays, without the part that stepped along.

## 1.34.0 — 2026-12-05

**The fresh look, finished**
- **Labels on the live pictures:** small corner labels on the player, steamyfix, steamy4k, steamyedit, the toy view in steamyvibe and steamyhome's picture: what it does, ● LIVE, and the tab's number and name.
- **A short jolt when a script is saved** after it was made, on *✓ saved for this video*.
- **One colour list:** the song map, the Heat lines, the AI view, the steamyjoiscript strip and steamyedit's parts take their colours from one place now. They look the same as before.
- **More of the window follows the wine-violet colours,** and the cyan side lines on a few notes (older script versions, library updates) show again.

## 1.33.0 — 2026-12-05

**A fresher look** (the layout stays where it was)
- **Numbered tabs:** 00 to 06 in front of every tab's name. The tab you're in lights up.
- **A neon frame** around the playing video, the live toy view and steamyhome's picture, softly pulsing.
- **The top bar keeps time:** a thin magenta line under it, one part of it lit, stepping on at 110 beats a minute.
- **What's on glows:** the chosen button in a row, a switch that's on, progress bars, the level steps, the main button.
- **Big words in one bold face,** only on a few things: the wordmark, the number of the tab you're in, the one big number of a view, steamyhome's headline. An empty player says *Drop a video here* as a neon sign.
- **Colours lean wine-violet** instead of grey, with glowing magenta lines between the big panels.
- **Censored mode starts with Pixels** for new users (square blocks). If you already picked a look, it stays.
- **Popups, Settings, Stop and warnings stay plain,** as they were.

## 1.32.0 — 2026-12-05

**steamygen's sidebar is short now**
- **Five tabs instead of one long column:** 1 Script (make it, its style) · 2 Shape (fine-tune how it moves) · 3 Toy (how your toy plays it) · 4 Timing (toy and video in sync) · Video (this video, its story, the AI view). The column was about 7 screens long, in the order script → toy → script again. Now no tab is longer than one short scroll.
- **One card open at a time** in each tab. A click on a card's title opens it and closes the others; a click on the open one closes it. steamytoy remembers the tab and the open cards.
- **Nothing was taken away:** every setting is still there, with the same name.
- **A steamyjoiscript has four tabs** (1 Script · 2 Toy · 3 Timing · Video): it has nothing to shape. Its card with the four sliders is on tab 1.
- **The folded sidebar** shows the tabs as buttons. A click opens the sidebar on that tab.
- **Show me** on steamyhome goes to the right tab and opens the card first.
- **While a script is made,** the sidebar goes to tab 1, where you see its steps.

**Fixed**
- **Saving your own style as a preset** ignored the name you typed (and Enter didn't save). It reads your name now.
- **The script's version line** under its name ("Script version … made with steamytoy …") could be overwritten by the style box's text.
- **Classic's video card** sat at the very bottom of the sidebar. It has its own place now: the Video tab.

## 1.31.0 — 2026-12-05

**New look**
- **steamyhome fills any window:** three columns now. On the left what's new, the handy keys and the known issues. In the middle one story with a moving picture and three steps. On the right your next steps, your toy, the scripts being made, the videos you stopped halfway, and a few numbers.
- **Pictures made of steamytoy itself:** the drawings are gone. Each story now shows a real piece of steamytoy, moving: the script line from steamygen, how strong your toy feels it, the library tiles, the toy card.
- **steamyvibe shows what your toy really does:** in place of the drawn toy, the last 8 seconds as a filled line, the next 4 seconds of a pattern as a dotted one, your max as a dashed line, and a level in 20 steps. A stroker gets a rail with its position and its stroke range.
- **This session** in steamyvibe: how long it runs, the time left on the timer, the average and the highest strength, and the last 5 minutes.
- **It always stops:** steamyvibe lists every way to stop the toy, right above the big Stop button.
- **The pattern cards** and the first-start test clip show their script as a filled line too.

## 1.30.3 — 2026-12-05

**Better**
- **A quicker zap when steamytoy closes:** the glitches stay, but the last moment, when the window folds into a line and is gone, is about twice as fast.

## 1.30.2 — 2026-12-05

**Better**
- **Scripts play stronger on a vibrator:** a vibrator's motor needs a moment to spin up. The quick hits in steamygen's scripts
  were often over before it got there, so they never felt as strong as the script asked, and steamyvibe's patterns felt much stronger.
  Now each quick hit stays up a little longer (0.15 s), then falls fast. The beat stays, but the strong parts reach full strength:
  on music videos it feels like full strength about four times as often.
- **Quick hits reach full strength** is a new switch in the toy settings next to the video (on by default). Off plays exactly as fast as the line.

## 1.30.1 — 2026-12-05

**Fixed**
- **steamytoy didn't start when videos were waiting in *What plays next*:** the list was drawn before your library was loaded, so its videos
  weren't found and the start stopped with an error. Now the list waits for the library, and a video that's really gone leaves it.
- **Closing isn't a flash any more:** the last moment of the close animation lit the whole window in bright light pink. It glows dark magenta now.

## 1.30.0 — 2026-12-05

**New: 00 steamyhome, the first tab**
- **What steamytoy can do, in pictures:** steamytoy now opens on steamyhome. On top, one big story about a new feature with a moving
  drawing and three simple steps (‹ › shows the other big ones). Below, four smaller cards, each with its own drawing and one sentence.
  Only drawings, never pictures from your videos, so it's always safe to show.
- **Show me:** opens the right tab, and the button you need glows for a few seconds with a line that says what to do.
- **Get going:** a row with your next step. Connect your toy, add your videos, go on with your last video, or make scripts for videos that have none.
- **NEW and a dot:** a story you haven't seen says NEW, and a tab with something new gets a small pink dot until you open it (two at most).
- **Your choice where it opens:** *Settings → Playback → When steamytoy starts, open* – steamyhome, steamylib, steamyvibe or the last tab.
- After a big update, steamyhome shows what's new, so the What's new window doesn't pop up any more when steamytoy opens there. It's still in *Settings → About*.
- Without Pro set up (or with Pro hidden), Pro's stories don't show.

## 1.29.1 — 2026-12-05

**steamygen Pro**
- **Several pictures at once:** two of Pro's AI models (the bodies and what's shown) now look at up to four pictures in one go on the
  graphics card, instead of one after the other. The picture part takes about a sixth less time (30 s of video: 21.5 s → 17.7 s), a 15 s
  music video about 28 s instead of 31 s. What Pro sees is exactly the same, so your scripts don't change.

## 1.29.0 — 2026-12-05

**steamygen Pro**
- **Faster, and the same scene words every time:** JoyCaption (the scene words) now waits until the other AI models have looked at
  every picture, instead of slowing them all down next to them. A 15 s music video took 34 s and takes about 32 s now, and the
  words it finds are the same every time you make a script again.
- **The faster tracker (test):** a new switch in *Settings → Playback → steamygen Pro*. BootsTAPIR (Google DeepMind, Apache 2.0)
  follows the movement instead of CoTracker3, about 3 times as fast (11 s → 4 s for 15 s of video). Its scripts come out different,
  so it's off until you've felt both. A video Pro has watched already only follows the movement again (seconds to a minute), and each
  tracker's result is kept, so you can switch back and forth.

## 1.28.2 — 2026-12-05

**steamyedit**
- **Start from has the make boxes:** the same three boxes as in *Make steamyscripts* and the settings (steamyscript, steamyproscript, steamyjoiscript,
  each with Vibrator and Stroker). Each box says which versions this video has. Click one it has, and it opens in the editor. Click one it doesn't
  have, and it goes into the queue (only that one), and opens in the editor by itself when it's done. *Funscript* and *Empty* stay below.

## 1.28.1 — 2026-12-05

**steamygen Pro**
- **Double time in slow songs:** where a song is slow (under about 107 BPM) and the picture is busy for 3 seconds or more, the script plays twice per
  beat. Before, Pro's movement line couldn't see such fast thrusting, and the script stayed on the slow beat.
- **Split screens:** where the picture shows two or three scenes at once and each part cuts on its own, the music leads. Pro's trackers jumped between
  the parts there and the script got messy.
- **Fast cuts:** the action no longer stops for half a second at every cut. Short gaps between two action parts stay with the action, so the script
  doesn't jump back and forth between the music and the action.
- **A slow, small hand counts:** a hand that strokes slowly (one stroke every 2 seconds) and only moves a little was taken out as if it were drift.
  Now it leads in handjobs where it swings steadily.
- Scripts made before get it with an update (the picture is read again, that takes seconds).

## 1.28.0 — 2026-12-05

**steamyedit**
- **Compare with:** put a second script of the same video over the one you edit, as a thin cyan line. A small table says how many strokes each has, their
  range, how far apart their timing is, and where one is too fast for your toy. The strip under the timeline marks where they differ most; click it to jump there.
- **✦ Clean this part:** pick a part and press it. Tiny wiggles go, and strokes far off the beat go too (only where the music has a steady beat). The old
  line stays as a faint ghost until you press *Keep it*, and *Undo* puts every point back. A note says what was taken out. Hidden with the AI.

**steamylib**
- **Upscaled copies on one tile:** a copy from steamy4k ("Name (upscaled 1440p)") is no longer a second tile. The original gets a small badge, opening it
  plays the sharper one, and a switch in the player goes back to the original at the same moment. Both play the original's scripts.
- **Fixed:** a new video with a funscript next to it could keep the length 0:00.

**steamyvibe**
- **Try it now:** right after you set up your first toy, one card plays a 20-second test clip, and your toy follows it gently. Then press *Stop* or *Esc*
  once, so you know it always works. It shows only once.

**steamygen Pro**
- **Double time where the bodies are much faster than the beat:** in music videos with short clips, a part where the action is far faster than the
  song now follows the action. Scripts you have stay as they are; *Update* brings this in.

## 1.27.0 — 2026-12-05

**steamylib**
- **What's shown (with Pro set up):** steamylib can look through all your videos once: *Filters → What's shown → Look through my library*. It looks at one
  picture every 2 seconds, on your PC's processor, about 45 times as fast as the videos play. Then you can filter by what's shown and how much of it, and
  right-click a video to play from there. It waits while a video plays or a script is made, *Stop* works at once, and new videos can come along by themselves.
  It's a quick look, so it can miss something.

**steamygen Pro**
- **A hand that strokes fast keeps its strokes:** in handjobs Pro follows more of the hand's quick strokes and doesn't fall back to a slow sway. A body part that's
  shown in the middle of the action keeps the rhythm going, without a slow tease.
- **The speed test says what slows your PC down:** where the time goes (the graphics card, reading the video, the scene words, the processor), how much of the
  PC's and the card's memory was left, and *Test again*. The AI's first start isn't counted any more, so the number is closer to a real video. Before the
  download, a PC with little memory gets a note.

## 1.26.0 — 2026-12-05

**steamygen Pro**
- **It goes on where it was stopped.** When you press Cancel, stop the queue or close steamytoy in the middle of a video, what the AI has seen so far is kept.
  The next try goes on there, and the script is the same as in one go. After an update of steamytoy, or when the video file changed, it starts anew.

**Closing**
- **× asks what you want:** keep steamytoy running next to the clock, or close it. *Don't ask again* remembers it, and Settings → Playback → *When you press ×*
  changes it. Closing always turns your toy off first.
- **The – button minimises to the taskbar.** Before, steamytoy was only next to the clock then, and it looked closed.

**Censored mode**
- **Body parts (Pro), also while it plays:** the covers move with the body parts on every frame, so you can record the screen. *Faces too* is a switch. Where the AI
  hasn't looked yet, the whole picture stays covered. The AI can miss something, so look through a recording before you show it to anyone.

**Fixed**
- **Privacy → Delete the library** also forgets which of a video's scripts you picked.
- **Who turns you on** comes along when you put a settings backup back.
- **Cancel** doesn't show a warning about the AI any more.
- **Deleted scripts:** two with the same name, deleted in the same second, are both kept.
- **A drive or NAS that doesn't answer for a moment** isn't taken for missing files any more.

## 1.25.1 — 2026-12-05

**steamygen Classic**
- **It finds the beat better if you have Pro set up:** Classic then uses Pro's beat finder (Beat This!), also in the queue. It runs on your PC and takes a second or
  a few. Without Pro, or with Pro hidden, Classic works as before, without AI.
- **Your choice:** *Beat from Pro's AI* under *What it heard* switches it on or off. Your choice counts for new scripts too. Scripts you have stay as they are until you
  switch it on or update them.

**Fixed**
- **The style in use** wasn't shown any more once steamytoy had looked for cuts in the video, or when you opened the video again.

## 1.25.0 — 2026-12-05

**steamyfix, a new tab: funscripts that fit your toy**
- **It looks through a funscript somebody else made** and lists what doesn't work on your toy: made for a stroker, quiet when it's in, tiny quick moves, faster
  than you can feel or than your stroker's speed limit, long steady vibration, points too close together, or going on after the video.
- **Both ways:** a script for strokers becomes one for vibrators, and the other way round. For vibrators every stroke in is a hit, stronger the further and
  faster it goes. For strokers every hit is a stroke in, and steady vibration gets strokes of its own.
- **Every fix has a switch,** and a button that jumps to the next spot. The old line and the new one are under each other, and *Before / After* changes what your
  toy plays right now.
- **Early or late?** One button compares it with the music and moves it.
- **Nothing is lost:** the funscript stays as it is, the new version is a second file. *Play the original again* brings it back.
- It takes the place of *Save a version for vibrators*, which only knew one way to do it.

**steamygen Classic**
- ***Set it for me*** (under *Style*) makes the script with many settings, measures each one against the music and takes the best. It takes a second or two and
  uses no AI. Your favourites and your own styles count a little. *Mine again* puts yours back.
- **It stays on the beat when a song slowly speeds up or slows down.** Before, some long songs were up to half a beat off by the end. Scripts you have stay as they are.

**The queue at the top**
- **Drag a video up or down** to change the order, or Alt + ↑ / ↓.

**Fixed**
- **The line under the video** of a funscript made for vibrators was dark where it vibrates steadily.
- **The note when the battery gets low** could be gone too soon after you changed the toy.
- The tip about the sound could still be the one of the video before.

## 1.24.0 — 2026-12-05

**Your scripts have their own version**
- **Classic, Pro and JOI each have a number,** and it only goes up when the scripts get better. The tile in steamylib shows it, so an update of steamytoy
  doesn't make every script look old.
- **Update old ones:** *Filters → Can be updated* shows them, a bar at the bottom updates them all or lets you pick. They keep your settings, and the old
  files go to the trash. Scripts you changed by hand are never touched.
- **A very old script asks first:** when you open one, steamytoy says what got better since then. *Update it*, or *Play the old one*. While the queue plays on
  by itself, it's only a short note.

**Better steamyproscripts (Pro 7)**
- **It follows the movement more closely.** Before, it sometimes played a steady rhythm of its own where the movement was clear.
- **A very fast reveal gets its big moment too.** Pro took some of them for a cut in the video.
- **Claps and spanks:** when one is heard, your toy gives a short, hard hit right there. *How it's made* has a slider for how hard, all the way left is off.
  It's only used in videos without a steady beat, because drums sound the same.

**The queue**
- **In order, random, newest script or oldest script first.**
- **The next video starts without a gap.** The last picture stays until the next one is there, and the big pause sign is gone.
- ***Make steamyscripts*** says under the button what it makes, like "1 video, for vibrators and strokers".

**New**
- **Ctrl + D copies a censored picture of the window.** Everything is covered just for the picture, then it's as before. You can pick another key in
  censored mode's menu.
- **The action line** (how they move, in the script view) is off to begin with. Switch it on in Settings → Playback or under *Script shown*.
- **steamytoy closes better:** a few glitches, then the whole window folds up like an old TV. Alt + F4 and *Quit* next to the clock do the same.

**Fixed**
- **The toy could stand still for a few seconds** while a big folder was added. The toy has its own part of the program now.
- **Bluetooth that hears nothing any more** is noticed, and steamytoy says what to do. A toy that doesn't tell its battery isn't dropped any more.
- **Pro's download** tries again by itself when a connection gets very slow or stops, and the time left is right.
- **Pictures right after a folder was added** could stay empty.
- **steamy4k** says when a video is cut off or damaged and its picture ends early.
- In censored mode, names in steamy4k and in the script queue stayed readable until something changed there.

## 1.23.0 — 2026-12-04

**steamyvibe: your toy is in the middle**
- **You see what it does right now.** A vibrator shakes and glows as strong as the real one, a stroker's ring moves up and down with it. The number says
  how strong, or how many strokes a minute, and the corner says what moves it: the pattern, a trigger, the sound or a script.
- **On every tab,** a thin line under the toy's name at the top shows it too.
- **The pattern editor is out of the way:** the patterns are a strip at the bottom. *Edit this pattern* or a double-click makes it big, *Make smaller*
  puts it away again.
- **The toy and its connection** have their own place on the right.

**What plays next**
- **A small pill at the top, on every tab:** how many videos, and how long. Click it for the list. It's gone while nothing is queued.
- **Drag videos onto it,** from steamylib or from Explorer. It shows up as soon as you drag.
- **In steamy4k you stay in steamy4k** when the next one starts. In steamyedit nothing starts by itself, only when you click it.
- ***Play on by itself*** can be switched off.

**Make steamyscripts**
- **Three boxes,** steamyscript, steamyproscript and steamyjoiscript, each with a switch for vibrators and one for strokers. So you can have, say, a
  steamyscript for both and a steamyproscript only for your stroker. The button says how many scripts it will make.
- **The queue makes steamyjoiscripts.** In a video without orders, or not in English, it says so and goes on with the next.
- ***Play the finished ones*** plays them one after another, and what gets done meanwhile joins the end.

**Fixed**
- In censored mode, the line in the stroke pattern editor was blurred too.

## 1.22.0 — 2026-12-04

**You see what's going on**
- **Light runs around the player while a script is made,** with a big number, what is being made and how long it still takes. In steamygen, steamyedit
  and steamy4k, and also when the queue works on the open video. Before, it was a small note that was easy to miss.
- **The script under the video:** 100 % is a clear dotted line with its own label, half is a thin one. With *AI view*, who leads (pink = the music,
  amber = the action) and what the AI sees stand under the wave now, so nothing covers it.
- **steamyjoiscripts have their own view:** the strokes as you should do them, and the order as a word under them (*slowly*, *faster*, *only the tip*,
  *like the hand*, *stop*). What a vibrator does is faint behind it.
- **The small lines in steamylib and under the player glow:** dark is calm, bright is wild. For a vibrator's script that's how strong it is, for a
  stroker's how much it moves. The colour says what it is: pink steamyscript, amber steamyproscript, red steamyjoiscript, cyan funscript.

**Changed**
- ***The bodies* are *the action* now:** in Balance, in who leads, everywhere.
- **steamytoy closes like an old TV.** The toy stops first. If the queue or steamy4k is still working, it asks before it closes.

## 1.21.0 — 2026-12-04

**steamygen Pro**
- **About a third faster:** a minute of video takes about 2 minutes on an RTX 4090, before it was about 3. Pro only looks up close where it has to,
  and the AI models run better on the graphics card. Nothing new to download, and what it sees stays the same.

**Safer**
- **Strokers: the speed limit right after a stop.** Where the toy stands isn't known then. The first move was slow enough for that, but a second one
  right behind it could be faster than your limit. Now the limit counts for every move.

**Fixed**
- **Calm moments end before a drop.** They always took 20 seconds, so one could take most of a drop's strength.
- **The first hit of a drop** in a fast song had a small bump right behind it (vibrators).
- **steamygen's note** could say *1:60* instead of *2:00*.

## 1.20.0 — 2026-12-04

**steamygen Pro**
- **A clip's own rhythm:** clips that repeat, most of all animated ones, are found with their exact rhythm. Where Pro lost the bodies, the
  script now goes on with it instead of getting uneven.
- **Cumming:** where somebody cums, the toy goes all the way up, in pulses that get slower. The last one is the big one. For vibrators, and not in loops.
- **Fixed: a face that only looks horny** counted as cumming. That gave hits in the wrong places and hid what really happens in the scene.
- **More kinds of scenes get their right name:** oral, handjobs and sex are told apart better. Videos Pro has already watched get this too.
- **The bodies keep leading** while somebody is hidden for a moment, and where each move takes longer. Before, the music took over for a second or two.
- **Music videos with hardly any cuts** start with a Balance more on the bodies.
- **Fixed:** the last move before a cut could reach into the next clip, and a reveal in the first or last moment of a video could reach outside of it.
- **Scripts you have stay as they are.** Make them again to get all this. Pro has already watched the video, so it only takes a minute or two.

**steamyjoiscript**
- **Fixed: a question is no finish.** *"You wanna come now?"* only asks. The finish comes when you're told to.
- **After a stop it goes on about as fast as before,** not from the slowest again.

## 1.19.0 — 2026-12-04

**Your toy**
- **Safer: a toy that connects while a video is playing waits.** A note on the video says so. It starts when you press Play or *Start my toy*.
- **Fixed: only the open video moves the toy.** Making scripts in the queue, or changing one, could replace the script your toy was playing.
- **Fixed: your keys now work while steamytoy is in front.** Before, you had to click somewhere else first. The stop keys had the same problem.
- **Stop keys also work** while you hold Shift, Ctrl or Alt.
- **Fixed: closing steamytoy** waits until every connected toy has stopped, also when one was just connecting.
- **Fixed: *Forget* on a toy that is running** stops and disconnects it first, so it can't get stronger without its limit.
- **Fixed: a stroker in a long, slow move** stops when you pause, not at the end of the move.
- **The battery:** a small picture next to the toy's name, and a note at 50, 25, 10, 5 and 1 %.

**steamylib**
- **Delete the steamyscripts of several videos at once:** pick them, right-click, *Delete steamyscripts*. They go to *Deleted steamyscripts*.
- **Each tile shows which version made its script.**
- **Adding a folder** can show you the videos while you look for it.
- **The search** has an ✕ to clear it.
- **Classic or Pro?** says clearly that both stay on your PC.

**steamygen Pro**
- **AI view uses plain words:** pussy, cock, boobs.
- **Tags above the script:** you pick which ones show. Covered parts and faces are off to begin with.

**steamy4k**
- **It asks before it adds the open video,** and never starts while a script is being made.

**Everywhere**
- **How far it is:** while a script or a bigger video is made, the taskbar and the icon next to the clock show it.
- **Safer files:** a script that couldn't be saved where you want it is kept in steamytoy's own folder. Scripts waiting for a moved video aren't
  forgotten, and the pictures Pro kept of a video that was replaced by another one with the same name aren't used any more.
- **Fixed:** steamy4k could hang at its first start. *Stop* in the speed test could leave it running. Dragging the open video in steamylib could
  fail. The script view's end was cut off when *Loop* was off. The update check waits only an hour after it couldn't reach GitHub.

## 1.18.0 — 2026-12-03

- **New: the steamyjoiscript**, for JOIs, videos where someone tells you what to do. steamygen Pro listens to every word, on your PC. Your toy follows the
  orders: faster, slower, stop, and when you may finish.
- **It copies the hand:** where a hand shows you how to stroke, every stroke it finds is in the script. For vibrators and for strokers.
- **Four sliders:** *Copy the hand*, *Naughty words*, *Teasing* and *Finish*. Changing them takes a moment, nothing is watched again.
- **Its own colour** in the timeline, on the tile and in the quick swap. The timeline shows what leads: the words, the hand, a stop or a finish.
- **How to make one:** *Make a steamyjoiscript* in the Pro tab. If *JOI* is in the video's name, Pro asks by itself. Your other scripts stay.
- **One more download**, only when you make the first one: an AI that understands speech (Whisper, 1.6 GB). It understands orders in English so far.
- **Fixed:** making another script right after moving a slider could stop without a word.
- **Fixed:** of a video outside your library folders, steamytoy could forget a script it had made before. The file was still there.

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
  - **Settings** per video: **size** ×2 · 1080p · 1440p · 4K, **look** *Natural* (Real-ESRGAN x2plus) · *Sharp* · *Clean* (Real-ESRGAN general, light / strong denoise), **where** next to it or a folder of your own, **file size**, **the scripts come along** (the funscript and steamyscripts, renamed to fit the copy – same timing), *hide the original in steamylib*.
- Replaces 1.3.19's Upscale ×2 window.

## 1.3.19 — 2026-12-01

- **Upscale ×2** (steamylib → right-click a video → *Upscale ×2…*): a sharper copy at twice the size (720p → 1440p), made on your graphics card with **Real-ESRGAN x2plus** (Xintao Wang, BSD-3-Clause). Edges and fine texture come out clearer, compression blocks go; the sound is copied over. The original stays as it is – the copy is saved next to it (*… (upscaled 1440p).mp4*). The model (34 MB) is downloaded once, with its maker and license shown first; videos bigger than 1080p are left alone.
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

- **Delete a steamyscript** – in its card under *More · file name, reset, delete*. It asks first and never deletes for good: it goes to steamytoy's *deleted steamyscripts* folder. Your videos and real funscripts are never touched.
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

**steamylib** – your video folders (remembered with your filters, sort and tile size): which videos have a script, intensity, a script strip per video, tags, filters, list view, queue, continue watching, *Surprise me*, and **Check scripts** (funscripts that don't fit their video, missing files, duplicates).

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
