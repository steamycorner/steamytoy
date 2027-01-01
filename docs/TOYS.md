# Toys that work with steamytoy

steamytoy has the [Buttplug](https://buttplug.io) engine built in, and that one knows the toys. Around 180 of them vibrate or
stroke over Bluetooth, which is what steamytoy uses. We own two. Everything else depends on people telling us.

**A toy that isn't in the first two lists isn't a bad sign.** It only means nobody told us yet. steamytoy marks it *untested*.

## Tested by us

| Toy | Kind | Windows | Bluetooth adapter | Good to know |
|---|---|---|---|---|
| **Lovense Gush 2** | vibrator | 11 | RZ616 (MediaTek, built in) | Nothing special. |
| **The Handy 2 Pro** (Bluetooth) | stroker | 11 | RZ616 (MediaTek, built in) | Leaves Bluetooth mode whenever a connection ends. Hold its Action button to connect it again. steamytoy drives its up and down, nothing else. |

Their firmware isn't written down yet. Windows 10 wasn't tried.

## Reported by users

| Toy | Kind | Good to know |
|---|---|---|
| **Sexverse BuCUE** | vibrates and thrusts | Both work, the thrusting only above a certain speed. Set *Starts at* in Settings → Toys. |
| **JoyHub Firedragon** | vibrates and thrusts | Vibration works. The thrusting stopped by itself before 1.182.0; since then not tried again. |

## Untested

| What | Good to know |
|---|---|
| About 170 other vibrators Buttplug knows | They should work. Every vibration motor is used, heating, lights and other functions stay off. |
| About 12 other strokers Buttplug knows | They should work. Try them empty first, with a low speed limit. |
| The air pump of the Lovense Max and Max 2 | Built in, off until you switch it on. Tried with a real Max 2. |
| About 90 other toys that vibrate and thrust | Both motors, the thrusting off until you switch it on. |
| Toys that only rotate or thrust | steamytoy uses that function like a vibration. |

**Doesn't work:** toys without Bluetooth, toys Buttplug doesn't know, and toys that only talk to their maker's app.

## Tell us about yours

In steamytoy: *Settings → About → Problem report…* (also in *Toys & connection*, at the *Log*). It writes down your version, Windows,
Bluetooth adapter and toy, you read it and take out what you like, and copy it. Nothing is sent by itself. Paste it in the
[Discord](https://discord.gg/Udg9sNTBHb) or in an [issue on GitHub](https://github.com/steamycorner/steamytoy/issues) and add:

- Does it connect, and again after you switched it off and on?
- Does *Stop* stop it at once?
- Does a script play in time? What did the sync test say?
- Its firmware, if its maker's app shows it.

**When something goes wrong while it runs:** what the toy does then is in the guide, under
[What happens when something fails](GUIDE.md#what-happens-when-something-fails).
