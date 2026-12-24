# Visual pass, stage 2: all buildings

The original is on the left, now on the right: [High day](stage-2/high-day.webp), [High evening](stage-2/high-evening.webp), [Balanced day](stage-2/balanced-day.webp), [Balanced evening](stage-2/balanced-evening.webp). Rows: spawn, C-Block front, OYO Garden, futsal, hostel street, E-Block front, Library front.

More: [hostels](stage-2/hostels.webp) (BH-9, BH-8, BH-10, BH-7, LH-1, BH-6) and [academic blocks](stage-2/blocks.webp) (Auditorium, Admin, Cafeteria, Data Science, E-Block rear, Library rear, A-Block, S-Block).

## Hostel designs

There are no photos of the hostels, so these are invented. The first word is the name in `designs.ts`.

| Design | Used by | Balconies | Stair tower | Roof edge | Windows |
|---|---|---|---|---|---|
| classic | BH-4, BH-9 | separate, parapet and rail; BH-9 barred, in columns | gridded glass; two, BH-9 one | coping; BH-9 pierced blocks | single, barred |
| gallery | BH-1, BH-8, BH-10 | one long gallery on columns; BH-10 white tubes | one, pierced brick; BH-10 glass and fins | pipe rail | pairs, barred |
| modern | BH-7, BH-5 | framed boxes in columns, coloured panels | glass behind fins; two, BH-5 one | slab that sails out | threes between fins |
| screened | LH-1, LH-2, BH-3 | pierced screens | narrow glass slit; LH-2 two | pierced blocks | pairs, barred |
| chequer | BH-2, BH-6 | tube rails, every other bay | two, narrow glass slit | coping | tall, in white boxes |

## Landmarks against their photos

What still differs, apart from trees, parked cars and people.

- **E-Block**: matches in the lavender pilasters, tall paired windows in white boxes, stacked white balconies with black rails, tiled E-Gallery steps, skybridge, and the finned rear bay under a teal roof. Differs: the real corner is an open stair well several floors high, with a wide dark granite stair; ours is a solid wall with balconies and has no granite stair. The real stair core is a lavender block of its own, taller than its neighbours. The real end wing stands on open columns; ours reaches the ground.
- **Library**: matches in the staggered stone courses, deep portal with dark ceiling, four tall panes, blue sign and rear mirror wall on a blue base. Differs: the real side walls of the portal are slanted and about twice as deep. The real courses are longer and uneven; ours are regular. The sloping white buttress on the right and the raised palm planter are missing. We show a column of windows on the left that the photo does not.
- **Auditorium**: matches in the maroon cladding, slate core with small white windows, cyan glass, dark hanging fins and white ground floor. Differs: the real fins hang over an open lobby you can walk under; ours is a wall with glass doors. The real cladding is thin horizontal strips and less red; ours looks like large bricks. The slate should be stone tiles and the entrance steps and ramp are missing.
- **Admin**: matches in the curved maroon canopy with white letters, round columns, deep lobby with blue plaque, square top windows and tall paired glazing. Differs: the real canopy is wider and shallower, and its columns slimmer. The two small windows between the tall ones are missing, and so are the angled walls beside the entrance, the granite steps and the blue notice boards. Our futsal cage is closer than the real one.
- **Cafeteria**: matches in the white panel grid, ledge fins and recessed barred windows. Differs: the real one has a taller blank tower at one end and a lower wing with plain windows; ours is symmetrical with open corridors. The big ITER CAFETERIA sign and front stalls are ours; the real sign is a small blue plate by the door.

## Cost (1440 x 810, whole frame)

Draw calls / triangles.

| View | Balanced day, original | Balanced day, now | Calls | Balanced evening, calls | High day, original | High day, now |
|---|---|---|---|---|---|---|
| spawn | 119.5 / 493k | 104 / 535k | -13% | 121.5 to 105 | 181.5 / 530k | 166 / 550k |
| C-Block front | 102 / 488k | 88 / 580k | -14% | 103.5 to 86 | 155 / 524k | 141 / 583k |
| OYO Garden | 95.5 / 493k | 81.5 / 510k | -15% | 97 to 83.5 | 145.5 / 530k | 131.5 / 543k |
| futsal | 52 / 454k | 45 / 495k | -13% | 54 to 41 | 88 / 454k | 80 / 500k |
| hostel street | 53 / 454k | 45.5 / 621k | -14% | 54 to 45.5 | 89 / 454k | 81.5 / 630k |
| E-Block front | 101 / 488k | 83 / 584k | -18% | 103 to 85 | 154 / 525k | 137 / 593k |
| Library front | 82.5 / 480k | 67.5 / 497k | -18% | 84 to 69 | 128.5 / 517k | 113.5 / 519k |

Calls fell because one batch replaced about 20 meshes. That batch counts as one call but holds about 3,000 visible parts, so it is not as cheap as the number suggests.

**Frames are slower.** Original and new measured in turn, twice, Balanced day, median milliseconds:

| View | Original | Now |
|---|---|---|
| spawn | 6.5, 6.4 | 9.0, 10.3 |
| C-Block front | 5.8, 6.1 | 10.4, 11.3 |
| hostel street | 5.2, 4.6 | 10.2, 11.1 |
| E-Block front | 6.2, 8.2 | 10.2, 10.8 |

That covers stages 1 and 2 together. It is still inside the 16.7 ms of 60 frames a second on this Mac. High takes 19 to 22 ms (16 to 20 originally). No phone was tested.

New downloads: 2.3 MB of the 8 MB allowed; the kit is 0.32 MB of it.

## Still looks bad

- Shaded lower walls look grey and grimy on the white blocks, Admin most of all.
- From a low angle the deep window boxes hide most lit panes, so E-Block looks darker in the evening than its 40%.
- Doors at Admin, Data Science and C-Block are flat dark rectangles, and flat yellow ones in the evening.
- S-Block's parking is still painted dark bays, not a real opening.
- The Auditorium cladding is too red and its joints too large.
- Some Cafeteria windows sit half behind the corridor columns.
- BH-1 and BH-2 face each other across a narrow lane, so their fronts are hard to see from anywhere.
- Trees, shrubs, the student and vehicles are unchanged and now look the simplest.
