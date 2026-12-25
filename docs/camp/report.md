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
