# Visual pass, stage 1: look test

Before is on the left, after on the right: [High day](stage-1/high-day.webp), [High evening](stage-1/high-evening.webp), [Balanced day](stage-1/balanced-day.webp), [Balanced evening](stage-1/balanced-evening.webp). Rows: spawn, C-Block front, OYO Garden, futsal, hostel street.

## The ten ugliest things before

1. Neon green grass with visible brush-stroke tiling.
2. Clean blue and white kerbs on every road, even small lanes.
3. Cartoon cracks and heavy black joints on bluish roads.
4. Windows painted flat on the walls, with toy-like white frames.
5. Hostel fronts made of flat grey door and window rectangles.
6. Razor-sharp edges between road and grass, and walls that meet the ground without any shade or dirt.
7. High, harsh sun with dull grey shaded walls and a generic blue sky.
8. Ball-shaped shrubs with pink blobs, and palms made of big flat blades.
9. A blocky capsule student and box-shaped scooters.
10. Empty land and a bare wall at the horizon.

Stage 1 deals with 1 to 7; 4 and 5 only on C-Block and BH-4.

## Cost (1440 x 810, whole frame)

Draw calls / triangles / median milliseconds.

| View | Balanced day before | Balanced day after | Calls | High day before | High day after |
|---|---|---|---|---|---|
| spawn | 119.5 / 493k / 9.6 | 124.5 / 516k / 10.8 | +4% | 181.5 / 530k / 18.6 | 186.5 / 531k / 25.1 |
| C-Block front | 102 / 488k / 9.5 | 108.5 / 564k / 9.8 | +6% | 155 / 524k / 16.9 | 163.5 / 568k / 17.2 |
| OYO Garden | 95.5 / 493k / 8.0 | 98.5 / 509k / 9.0 | +3% | 145.5 / 530k / 18.0 | 150.5 / 533k / 15.2 |
| futsal | 52 / 454k / 7.8 | 61.5 / 509k / 9.0 | +18% | 88 / 454k / 20.1 | 98.5 / 515k / 16.9 |
| hostel street | 53 / 454k / 6.3 | 58.5 / 528k / 9.8 | +10% | 89 / 454k / 15.8 | 96.5 / 538k / 16.7 |

Frame times move by about 3 ms between runs. New downloads: 2.3 MB of the 8 MB allowed.

## Still looks bad

- C-Block and BH-4 now stand out: every other building still has flat painted windows.
- The lavender portico, round columns and blue lobby glass on C-Block are plain, untextured shapes.
- Shrubs, palms, the student and the scooters are unchanged, apart from duller greens.
- The land beyond the wall is still empty.
- At the futsal view a new sunshade sits right in front of the camera and fills the corner of the picture.
- The day sky is a little grey away from the sun.
