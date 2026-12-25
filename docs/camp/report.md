# The camp

## Stage 1: the place and the fire

![Bench, trail and meadow by day and in the evening, then the fire burnt down, then the guitar](place.webp)

- `CAMP` in `packages/shared/src/woods.ts`: x 1957, z 24, 7.5 m, level ground, a short trail from the loop.
- About 14 trees moved, not six: the circle needed some, four pines now stand where the string lights hang, and a line was opened so the fire shows from the meadow.
- Models: `assets/blender/camp/`, built in Blender through the MCP. 22,546 triangles, 798 KB. The limits are 25,000 and 800 KB, so there is almost no room left in the file.
- At most 9 extra draw calls: everything still, guitar, coals, bulbs, flames, sparks, smoke, glow, carried logs.
- The fire's fuel is kept by `apps/server/src/camp.ts`: full to embers in 10 minutes, a log adds 30%. E or the button takes a log from the pile and adds it.
- Flames, sparks and smoke are shaders. One real light, in the evening only. Its flicker is a few slow waves of at most 9%, below 3 a second.
- The crackle is made in code and placed in 3D at the fire.

### The five worst things, twice

| Round | Seen | Fixed |
|---|---|---|
| 1 | Everything but the fire was missing past the fade distance. The light burnt the ground white. Bulbs looked lit by day. The fire was hidden from the meadow by trees. Bench tops were too dark. | Drawn where it stands. A third of the light with a slower fall-off. Darker glass. A clear line to the meadow. Lighter wood. |
| 2 | Whoever held a lantern by the fire turned white. Flames were one narrow cone. The day fire was pale. The glow could not be seen from the meadow. Coals looked like orange plastic. | Lanterns add little near the fire. Nine tongues spread over the logs. The day fire covers more. The glow grows with distance. Deeper red coals. |

### Speed

Balanced, 1440 x 810, measured in turn with the campus spawn view, 5 rounds. Another program was using the graphics chip, so only the comparison counts: all times were about twice those in the woods report.

| | Slowest camp view against spawn | Slowest place in the woods report |
|---|---|---|
| Day | +4% (west bench) | +5% |
| Night | -2% (west bench) | -3% |

### What still looks wrong

- Tents are smooth shells without cloth folds, and the sleeping bag can only be seen from in front of the door.
- Nothing at the camp casts a moving shadow from the fire: one shadow light would cost more than the whole camp.
- Close to the fire at night, light clothes still go pale.
- The fire was heard only as numbers, not by ear. Its loudness against the campus sounds needs a listen.

## Stage 2: things to do together

![Day, evening, party and story, from a seat](together.webp)
![The same on a phone, 740 x 360](together-phone.webp)
![Torch, guitar, chai and the three dance moves](together-close.webp)

- 12 seats round the fire. The server (`apps/server/src/camp.ts`) decides seats, what people hold, the vote, the music and the story, and sends the whole state, so someone who arrives late sees the same as everyone else.
- E sits down, then opens "Things to do": marshmallow, chai, guitar, story, group photo, party. Moving or jumping stands you up.
- Marshmallow: golden from 7 to 10.5 seconds over the fire. Earlier is raw, later is burnt.
- Music: three original loops and the guitar are made in code. Everyone hears the same beat, because the server says how long the track has been playing.
- The string lights take 40 seconds for one turn through the colours. Nothing flashes.
- `CAMP_SAFE` (25 m) and `mayScare` in `packages/shared/src/camp.ts` are the one place that keeps the camp safe, with a test.
- XP: 5 for the first golden marshmallow and 5 for the first story each day. A story counts after 30 seconds of listening to at least one told line.
- Phones: at most three action buttons, right of the fire and away from the stick.

Tested on the server: seats, passing, votes, leaving while holding something, joining halfway through a party, the story, the photo and the daily XP. The pictures are from a real browser with 8 other real connections.

### What was seen and fixed

| Seen | Fixed |
|---|---|
| Name tags filled the screen from a seat. | Small tags while seated, none for yourself. |
| Faces in the photo looked at the fire. People who ran to their seat still counted as running. | Sitting down makes you idle. Heads and shoulders turn to the camera. |
| Names in the photo differed in size and covered faces. | All the same small size, just above the head. |
| The storyteller's speech bubble covered the large story text. | Listeners see only the large text. |

### What still looks wrong

- In the evening photo, the people nearest the camera are dark because the fire is behind them.
- Fingers do not close round the cup, the neck of the guitar or the torch.
- The simple figure shown while the student model loads cannot sit. It stands on the bench.
- The music, guitar and clinks were not judged by ear.

## Stage 3: talking by text

![Eight people talking at once: desktop, with one person muted, phone, phone with its keyboard up](talk.webp)

- Within 12 m of the fire the chat has a "Camp" tab, chosen by default. The server checks the distance of the sender and of every receiver, so walking away stops the messages. A dot marks news in the other tab.
- Bubbles are page text, not pictures, so small letters stay sharp. They wrap, sit above the name tags, and never cover each other. The newest is closest to its speaker. They stay for 4 seconds plus 55 ms a letter.
- Speakers nod and move their left hand. Seated players turn to whoever spoke last.
- Reactions: laugh, heart, fire, clap and shock, in the Camp tab and in the Emotes row on phones.
- With a phone's keyboard up, the chat moves to the top with the last three messages, and the picture shifts so the fire shows in what is left.
- Word filter, mutes, reports, slow mode and admin tools are the same code as for the normal chat. Muting someone also removes the bubble and reaction they are showing.

What still looks wrong:

- On a phone held sideways there is room for about four bubbles. When more people talk at once, the older ones are only in the chat.
- The keyboard was simulated: a smaller visible area with a grey block over the rest. Real phones have to be checked.

## Stage 4: voice

![The list, one person's box, someone speaking, and a phone with the microphone live](voice.webp)

- Plain WebRTC in the browser, no new library. The rules are in `apps/server/src/voice.ts`, the calls in `apps/web/src/voice.ts`, and the TURN steps in the README.
- Each voice comes from its speaker's place and fades with distance. The fire and the music drop to 30% while someone speaks.
- Hold V or Talk to speak, or choose "always on". The mic pill turns green while it is live. Speakers get a green name and nod and gesture. The student model has no mouth that can move.
- A personal mute leaves the call open, so the other person cannot notice it, but plays none of their sound.
- Reports count towards the 10 minutes only from people who were in voice too, so three strangers cannot remove someone they never heard.

### A real call between three separate browsers with fake microphones

| Moment | Loudest sample received (0 to 1) |
|---|---|
| All connected, nobody holds V | 0 for everyone |
| Asha holds V | Bibhu 0.42, Chitra 0.44 |
| Bibhu mutes Asha | Bibhu 0, Chitra still 0.42 |
| Asha lets go of V | 0 |
| Chitra holds Talk on the phone layout | Asha 0.33 |

The microphone was never asked for before the tap on "Join voice". Walking away and "Leave voice" both ended the calls and let go of the microphone.

### Not checked

- No real TURN server was used. Tested: the credentials follow coturn's rule, and addresses that are not a relay are taken out.
- Everything in "Still to check on real phones" below. The call ran on one computer, in Chrome.

### Still to check on real phones

1. Android Chrome and iPhone Safari over https, one on Wi-Fi and one on mobile data, through TURN.
2. Echo without earphones: voices play through Web Audio, and some phones cancel echo less well there.
3. iPhone: whether sound moves to the small earpiece or gets quieter once the microphone is on, and whether voices come back after a phone call or a locked screen.
4. Bluetooth earphones: quality often drops when the microphone is on.
5. Holding Talk while dragging to look around with another finger.
6. Battery, heat and frame rate with all 8 people in voice.
7. The real keyboard with the camp chat, held both ways.
