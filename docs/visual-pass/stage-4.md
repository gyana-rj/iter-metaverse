# Visual pass, stage 4: speed, small fixes, plants and surroundings

Left to right: original, stage 3, now. Rows: spawn, C-Block front, OYO Garden, futsal, hostel street, E-Block front, Library front.

[Balanced day](stage-4/balanced-day.webp), [Balanced evening](stage-4/balanced-evening.webp), [High day](stage-4/high-day.webp), [High evening](stage-4/high-evening.webp). Close-ups of [plants, lawns and the view over the wall](stage-4/plants.webp).

## Frame time

Balanced, day, 1440 x 810, whole frame, on one Mac. The versions were measured in turn, 6 or 7 rounds of 30 frames. Percentages compare frames of the same round, so they do not always match the medians beside them. The computer was in use, so treat a few percent either way as noise.

Against the original (the limit was +25%):

| View | Original | Stage 3 | After part A | After part B | After part C |
|---|---|---|---|---|---|
| spawn | 9.9 ms | 11.1 ms, +20% | +8% | 10.5 ms, +9% | 10.6 ms, +7% |
| C-Block front | 9.7 ms | 11.6 ms, +29% | +13% | 10.5 ms, +2% | 10.1 ms, +6% |
| hostel street | 9.4 ms | 12.7 ms, +37% | +13% | 9.5 ms, +3% | 10.1 ms, +9% |
| E-Block front | 10.0 ms | 12.7 ms, +32% | +10% | 11.4 ms, +10% | 10.4 ms, +7% |

Part A was measured in an earlier session, so compare it with the original, not with the columns beside it.

What part C adds to parts A and B (the limit was +10%):

| View | Before part C | With part C | Added | Draw calls | Triangles |
|---|---|---|---|---|---|
| spawn | 11.2 ms | 10.6 ms | -4% | 164 to 177 | 538k to 628k |
| C-Block front | 10.5 ms | 10.6 ms | 0% | 130 to 141 | 528k to 614k |
| OYO Garden | 9.7 ms | 10.2 ms | +7% | 111 to 125 | 506k to 603k |
| futsal | 10.0 ms | 10.0 ms | +1% | 80 to 93 | 482k to 580k |
| hostel street | 9.8 ms | 9.9 ms | 0% | 87 to 102 | 517k to 619k |
| E-Block front | 10.2 ms | 10.3 ms | +4% | 129 to 141 | 550k to 637k |
| Library front | 10.2 ms | 9.3 ms | +2% | 96 to 109 | 472k to 568k |
| open lawn, south | 7.8 ms | 8.4 ms | +9% | 17 to 35 | 387k to 499k |
| open lawn, east | 8.4 ms | 8.3 ms | +7% | 36 to 51 | 443k to 548k |

Evening, High and Low were looked at but not timed. No real phone was tested.

## Plants

| Model | Triangles close (limit 2,500) | Triangles far (limit 300) |
|---|---|---|
| Rain tree | 1,958 | 264 |
| Mango tree | 1,842 | 248 |
| Gulmohar | 1,722 | 248 |
| Palm | 1,018 | 164 |
| Shrub | 1,016 | 144 |
| Bougainvillea | 1,392 | 192 |
| Flower bed | 954 | 118 |

Trees and palms turn simple beyond 32 m on High, 18 m on Balanced and 9 m on Low; shrubs and flower beds at 60% of that. `plants.glb` is 0.83 MB. All textures and models together are 4.2 MB of the 8 MB allowed.

## Good to know

- No collider, road, zone or position in `campusLayout.ts` changed. Lawn furniture is not solid, like the benches before it, so players walk through it.
- The four brick planters in OYO Garden stood on the garden walk. They now stand beside the terraces.
- The map has unused houses mostly to the north and west. East and south get trees only. The map gives no heights, so floors are invented.

## What still looks bad

- By day, distant palms look pale and washed out.
- Trees change shape a little when they switch between the simple and full model.
- Shadows of trees do not sway with the leaves.
- The band of treetops behind the wall is flat, and reads as a clipped hedge from high up.
- Flowers on the gulmohar and bougainvillea come in patches, a whole spray at a time.
- Lawn papers are blank, and all the cycles are one model.
- The big southern and eastern lawns are still plain between the footpaths.
- Everything listed under stage 3 about hands, faces and body shape still stands, and so do the differences from the photos listed under stage 2, apart from the doors, grime and Auditorium cladding fixed here.
