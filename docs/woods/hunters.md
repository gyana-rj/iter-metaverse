# The hunters: a werewolf and a sloth bear

The server decides everything (`apps/server/src/hunter.ts`, paths in `nav.ts`); clients draw (`apps/web/src/woods/Hunters.tsx`, movement in `prowl.ts`).
Only one of Watcher, werewolf and bear is about at a time, for the whole room.

## Models
Built by `assets/blender/animals/build.py -- hunters` in a background Blender. ![Werewolf, before and after](hunters/werewolf.webp) ![Bear, before and after](hunters/bear.webp)

Three weakest points after the first comparison with the photos, all fixed: fur that looked like wood grain, bald arms and legs, and a bear with an anteater's snout. Still weak: the werewolf's head is smoother than its body.

At 5, 15 and 30 m by lantern: ![Distances](hunters/distances.webp)

| | near | from 16 m |
|---|---|---|
| Triangles added | about 12,700 | about 2,500 |
| Draw calls added | 4 (6 on High) | 4 (6 on High) |

Download 1,443,316 bytes (limit 1,500,000), only in the woods with scares on. 60 frames a second on High, Balanced, Low and at phone size on the development Mac; not measured on a real phone.

## Hunts
![Stages](hunters/werewolf-stages.webp) ![Torch and bear](hunters/torch-and-bear.webp) ![Eyes, enlarged](hunters/eyes.webp)

Simulated walks. The runner reacts after 0.9 to 2.5 s, turns away from it, and stumbles now and then: these are guesses about people, so watch real players and change `HUNT.speed`.

| Walk | Minutes in danger | Hunts per 10 min | Caught |
|---|---|---|---|
| Alone | 991 | 1.61 | 36% |
| Group of 4, staying together | 251 | 1.60 | 25% |
| With a torch | 261 | 1.65 | 0% |
| Standing still, runs when hunted | 100 | 2.01 | 40% |
| Calm mode | 262 | 0 | 0% |

At 4.2 m/s 26% were caught alone, at 4.3 (used) 36%. Nobody in these walks strays to the bear, whose ground is 25 m off the path; it has its own tests. In every walk the hunters never stood in a tree, water, the hut or a rail.

## What other games taught
- Alien: Isolation has a director that lets the pressure fall again, and a monster that must still reach you by itself: [Game Developer](https://www.gamedeveloper.com/design/the-perfect-organism-the-ai-of-alien-isolation), [revisited](https://www.gamedeveloper.com/design/revisiting-the-ai-of-alien-isolation). Here: danger fills up slowly, empties after a hunt, and two minutes of peace follow being caught.
- The Long Dark: light holds a wolf [for a while, not for ever](https://thelongdark.gamepedia.com/Wolves). Here: three times a torch.
- Don't Starve: [light is safety](https://dontstarve.wiki.gg/wiki/Light_sources). Here: the fire always, old lanterns for 12 s.

## References for the models
Wikimedia Commons, looked at only, nothing copied into the game: Standing_Sloth_Bear.jpg (Chengappabb), The_Power_of_Sloth_Bear.jpg (Shiv's fotografia), Hair_over_Bear.jpg (Aadishbahulikar18), Sloth_Bear_Washington_DC.JPG (Asiir), Indian_Sloth_Bear.jpg (Samadkottur), Lippenbaer-24.jpg (Petra Karstedt), Canis_lupus_baileyi_running.jpg (Jim Clark), WolfRunningInSnow.jpg (Barry O'Neill), Canis_lupus_occidentalis.jpg (Ellie Attebery), Canis_lupus_standing_in_snow.jpg (Tracy Brooks); folklore: Werwolf.png (Cranach, about 1512), GermanWoodcut1722.jpg, Lycaon_Transformed_into_a_Wolf (Goltzius), La-Bete_3.jpg.
Movement: [sloth bear](https://en.wikipedia.org/wiki/Sloth_bear), [wolf](https://en.wikipedia.org/wiki/Wolf), [bears walking](https://doi.org/10.1242/jeb.121806), [dog gaits](https://pmc.ncbi.nlm.nih.gov/articles/PMC7576586/), [sloth bear defence](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11239324/).
Real sloth bears bluff less often than other bears; ours always warns first, to be fair.
