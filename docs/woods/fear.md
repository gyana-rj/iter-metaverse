# The Woods: fear and animals

[Every event](fear-events.webp), [the animals](fear-animals.webp), [gate, screen and waking](fear-screens.webp).

Events, left to right: a figure passes behind the fog and your lantern sinks; birds; the extra pine; hands on the hut window; lamps before and after going out; a shadow nobody throws; the Watcher as a far glimpse; the Watcher close; the Watcher in the open; an old lantern lit; the way home.

## Decisions you should know

- It is always night in the woods, whatever the Lighting setting says. This includes the camp. The campus is unchanged.
- Nothing frightening happens within 25 m of the camp fire. The Watcher leaves anyone who walks in.
- Until someone has chosen at the gate, the server treats them as calm. Light the Way works in calm mode too.
- The extra shadow is drawn on High only. On other settings that event passes unseen.

## Three walks round the loop

A scripted player walks the path at walking speed and looks back now and then, with the same director and animals as the server. Time is simulated.

| Lap | Time | Place | What happened |
|---|---|---|---|
| 1 | 0:00 | camp | phase calm |
| 1 | 1:22 | Pine Hall | phase uneasy |
| 1 | 1:44 | Pine Hall | twig |
| 1 | 2:35 | forest | phase dread |
| 1 | 2:53 | forest | call |
| 1 | 3:28 | clearing | shadow |
| 1 | 3:59 | forest | breath |
| 1 | 4:21 | hut | (silence falls) |
| 1 | 4:21 | hut | phase peak |
| 1 | 4:24 | hut | Watcher, close, behind |
| 1 | 4:46 | hut | Watcher gone |
| 1 | 4:46 | hut | phase relief |
| 2 | 6:46 | Pine Hall | phase calm |
| 2 | 7:29 | forest | phase uneasy |
| 2 | 7:48 | forest | steps |
| 2 | 8:41 | forest | phase dread |
| 2 | 8:55 | forest | dim |
| 2 | 9:34 | forest | knock |
| 2 | 10:09 | hut | (silence falls) |
| 2 | 10:09 | hut | phase peak |
| 2 | 10:12 | hut | birds |
| 2 | 10:12 | hut | phase relief |
| 3 | 12:12 | Pine Hall | phase calm |
| 3 | 12:56 | Pine Hall | phase uneasy |
| 3 | 13:16 | forest | whistle |
| 3 | 14:08 | forest | phase dread |
| 3 | 14:20 | forest | bell |
| 3 | 15:05 | clearing | lamps |
| 3 | 15:35 | forest | (silence falls) |
| 3 | 15:35 | forest | phase peak |
| 3 | 15:38 | forest | phase relief |

11 events in 16.5 minutes. The last silence ended with nothing, because the events that suit a peak had been used. Over 30 such walks there were 10 to 13 events each, so none were removed. The Watcher caught the player 22 times in 30 walks: this player rarely looks back.

## Sound

Measured in Chrome at the last step before the speakers, with each sound 1 m away and the volume sliders at their defaults. The limit is 0.8 of full scale.

"Before" was measured again in the same way as "now", so it differs a little from the 0.21 this table used to give.

| | Before | Now |
|---|---|---|
| Quiet forest: Pine Hall, forest, clearing, hut, 30 m from the camp | 0.23 to 0.25 | 0.06 to 0.08 |
| Beside the stream | 0.30 | 0.09 to 0.11 |
| Loudest single sounds: twig, knock, flame | 0.80, 0.79, 0.78 | 0.80, 0.69, 0.65 |
| Bell, hoot | 0.72, 0.54 | 0.49, 0.36 |
| All 14 sounds, three times over, at once, with the game's own sounds | 0.80 | 0.80 |
| Silence before a big moment (only the hum stays) | 0.15 | 0.04 |
| Muted | 0 | 0 |
| While the Watcher has you | 0 | 0 |

The twig at 1 m still reaches the limiter, so its peak hides that it went down by 35% like the rest.

What you hear with the camera 5 m behind you, over a quiet forest of at most 0.08:

| | Before | Now |
|---|---|---|
| Your own step, walking and running | 0.03, 0.05 | 0.08, 0.11 |
| A step behind you | 0.32 | 0.20 |
| Twig, knock, 6 m behind you | 0.71, 0.70 | 0.55, 0.49 |
| Deer's alarm, 12 m away | 0.15 | 0.10 |
| Call, 42 m away | 0.09 | 0.06 |

Your own steps went up, not down: they were far below the wind. The call is no louder than the wind at its loudest, but it lies much higher. Without the lowest notes (below 180 Hz) its loudest 50 ms are twice as strong as the wind's.

The party music is 40% lower and fades from 12 m to nothing at 30 m from the fire: 0.053 at 5 m, 0.024 at 12 m, 0.007 at 20 m, 0 at 30 m.

Entering the woods, unmuting there and waking at the gate all fade in over 3 seconds. **Settings** has [three sliders](sound-settings.webp), kept in the browser: Music and ambience (60%), Effects (80%), Voices (100%). The numbers above are for these defaults. At 100% ambience is 1.67 times as loud and effects 1.25 times. The limiter comes after the sliders.

One limiter stands in front of the speakers, and everything, voice included, goes through it. The dimming lantern takes a second to sink and two to recover, and nothing flashes.

### Your recordings

Put files in `apps/web/public/audio/woods/`, named after the sound: `twig.mp3`, or `twig-1.mp3` and `twig-2.mp3` for variety. mp3, ogg, m4a and wav work. Restart `pnpm dev`, or build again. The ones that would help most, in order:

1. `call`: a far voice or animal that is almost human. The made one sounds synthetic.
2. `breath`: one breath, close to the microphone.
3. `birds`: a flock taking off.
4. `wind` and `insects`: loops of 30 seconds or more.
5. `step`: footsteps on needles, four or more.

Also: `hoot`, `bark` (deer), `squeak` (bats), `creak`, `knock`, `bell`, `whistle`, `pass`, `flame`, `water`, `hum`. A recorded whistle cannot repeat your steps' rhythm.

## Speed

Balanced, 1440 x 810, one Mac, five places, nine rounds in turn. "Busy" is every event, every animal close by, the Watcher and all five lanterns at once. That is more than can really happen together.

Quiet 2.9 to 3.6 ms, busy 2.7 to 3.3 ms. The same scene measured twice differs by 3 to 6%, so the difference is within the noise and no slowdown was found. Draw calls go from about 86 to 111. On High, the first frame with deer, birds or the Watcher takes about 28 ms once.

## Tests

142 pass. New: timing rules, nothing in calm mode or on campus, nothing near the camp, the Watcher off the path and only moving unseen, waking at the gate on a real server, dropping out halfway, joining and leaving, 40 XP once a day, every sound, the limiter, and the animals' feet.

## What is not scary enough, or looks wrong

- The far glimpse is often half hidden by trees, and easy to miss.
- The extra pine looks like every other pine. Few will notice it.
- Voices are the weakest sounds. I measured levels but could not listen, so judge them with headphones.
- Deer staring behind you is rare: once or twice in 30 walks. Hands on the window came 3 times.
- The birds are the bat model, stretched. You see them for four seconds in the dark.
- You can walk through the extra pine and the lanterns' stones.
- The owl is very pale when a lantern lights it from close by.
- Not tried on a real phone, or with several real people.
