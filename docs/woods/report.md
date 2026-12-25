# The Woods: the place

No scares yet. Reached through the open leaf of the Back Gate.

[By day](day.webp), [at night](evening.webp), [arriving, two players, phones](play.webp). The nine views follow the nine reference photos in order. The photos are not in the repository; the side-by-side sheets are in `refs/woods/compare/` on the computer that has them.

## What was built

- A separate 180 x 180 m place with its own bounds, ground height, trunks, rocks, hut and bridge in `packages/shared/src/woods.ts`. `campusLayout.ts` and `BOUNDS` are unchanged.
- An 827 m loop, about 5.5 minutes at a walk, with two side trails. Walking (2.5 m/s) and sprinting (5 m/s) are slower than on campus.
- The server decides who is where. Players in the other place are never sent with a position.
- 21 models, each made by a script in `assets/blender/woods/`. Fog, light, sky, ground, water and particles are made in Three.js.
- A lantern for everyone: F, or the Lantern button.

## Two rounds against the photos

| Round | Five biggest differences | Fix |
|---|---|---|
| 1 | Spruces showed a smooth dark cone. Crowns were round balls. The needle floor was orange and the path too pale. Pine Hall was too open and its fog too white. Meadow bushes looked clipped. | More boughs and a thinner core. Every third leaf card on its edge and wider crowns. New ground colours. A third more trunks and darker fog. Flatter, looser bushes and shorter grass. |
| 2 | The stream had no stones or white water. It was too bright under the trees. Grass stood out from the ground. The night sky had no glow behind the two trees. View 1 looked at the wrong place. | Stones, crests and rust bushes. Less sky light. Matched colours. A paler horizon. A view up the wooded slope. |

## Speed

Balanced, 1440 x 810, one Mac, 5 rounds in turn with the campus spawn view, 45 frames each. Eight places along the loop, seen through the game's own camera.

| | Campus spawn | Woods, middle of eight | Slowest place |
|---|---|---|---|
| Day | 3.4 ms | 3.3 ms, -2% | 3.5 ms, +5% (meadow) |
| Night | 3.7 ms | 3.4 ms, -7% | 3.6 ms, -3% |

So by day two of the eight places, the meadow (+5%) and the clearing (+3%), are slightly slower than spawn. Repeated runs differ by a few percent. High and Low were looked at but not timed.

New downloads: 2.3 MB, fetched only within 45 m of the Back Gate.

## Checked

- With real players on a real server: in through the gate and out again, two players in different places who cannot see each other, both inside, the lantern, reloading the page inside, and fast travel out.
- 740 x 360 and 360 x 740, day and evening, touch lantern button included.
- Tests: the whole path can be walked both ways, nobody can leave the bounds or stand in a trunk or the hut, no speeding or flying, and campus games ignore players in the woods.

## What still looks wrong

- Leaf crowns are flat cards. Close up, pines and the two huge trees look cut out of paper.
- Lit leaves are yellow-green, not the deep amber of the night photo.
- The dark path is less dark and less closed in than its photo.
- The far valley is smaller than in the photos, and its ridges repeat the same treeline.
- Trees change detail with a dotted fade, which can be seen on a large screen when standing still.
- At night a player's back is almost black, because the lantern shines ahead of them.
- With the lantern off at night, only the path can be made out. No real phone was tested, so its brightness there is a guess.
