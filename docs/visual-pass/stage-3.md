# Visual pass, stage 3: character and vehicles

Before on the left, now on the right: [before and after](stage-3/before-after.webp).

More: [skin tones, hair and caps](stage-3/looks.webp), [poses and riding](stage-3/poses.webp), [walk and run, frame by frame](stage-3/walk-run.webp), [kick at 0, 17, 50, 85, 130, 190 and 250 ms](stage-3/kick.webp), [group of 10 in every mode, futsal, race ghost, start line](stage-3/groups-futsal.webp), [join screen](stage-3/join.webp), [30 simulated players](stage-3/crowd.webp).

## Models

| Model | Triangles close | Triangles far | File |
|---|---|---|---|
| Student, fullest outfit | 5,916 (limit 6,000) | 1,122 (limit 1,200) | 450 KB (limit 500) |
| EV scooter | 2,716 (limit 3,000) | 492 (limit 500) | 127 KB |
| College bus | 3,958 (limit 4,000) | same model | 214 KB |

## Draw calls per player, shadows not counted

| | Walking | Riding |
|---|---|---|
| Near | 2: body, name tag | 3: body, scooter, name tag |
| Beyond 25 m | 2: body, name tag | 2: body with scooter, name tag |

The target for a distant player was 1. The body is 1; the other is the name tag, which is meant to stay readable from far away, so it was kept.

## Frame time with 30 simulated players near the camera

Balanced, 1280 x 720, whole frame, old and new site measured in turn against the same server, 8 rounds of 40 frames.

| | Before | Now |
|---|---|---|
| Median, quiet computer | 9.7 ms | 9.9 ms (+2%) |
| Median, busy computer | 21.8 ms | 23.0 ms (+6%) |
| Draw calls | 300 | 108 |
| Triangles | 570k | 759k |

This is under the 20% limit, so the switch to the simple student stays at 25 m and distant players are animated at full rate.

Memory: after 10 riders join and leave three times, geometries (104) and textures (98) are back where they started.

## Good to know

- The bus keeps its words, size and place, but the letters are now white on the blue band, as in the photo. They were blue on yellow.
- The file has the two materials asked for. In the game they are merged into one per player, which is what keeps the draw calls down.
- Bots get hair and skin from their number, so everyone sees the same bot.

## What still looks bad

- The kickstand stays down while riding.
- The walk is 5.5 m/s, which is really a jog. Feet do not slide, but the steps are long and a little floaty.
- The game changes from walk to run at once, so the arms bend quickly there.
- Fingers do not close: hands rest on the grips more than they hold them.
- Everyone has the same build, face and backpack.
- Very dark skin loses the eyebrows and mouth in shade.
- Name tags hide the people behind them in a crowd, as before.
