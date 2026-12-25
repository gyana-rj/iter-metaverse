# Campus time

The campus follows the real clock in India and the real sun over Bhubaneswar. The server owns the time, so everyone sees the same hour, whatever their device says.

These pictures are for 25 December. The chrome ball at the gate was only there to check that the sky's bright side faces the sun.

| | At the gate | Campus |
| --- | --- | --- |
| 6 AM | ![](0600.webp) | ![](0600-campus.webp) |
| 9 AM | ![](0900.webp) | ![](0900-campus.webp) |
| 1 PM | ![](1300.webp) | ![](1300-campus.webp) |
| 5 PM | ![](1700.webp) | ![](1700-campus.webp) |
| 7 PM | ![](1900.webp) | ![](1900-campus.webp) |
| 11 PM | ![](2300.webp) | ![](2300-campus.webp) |

## How it works

- **Schedule**: `packages/shared/src/schedule.ts` holds the clock text, the sun's place, sunrise and sunset for any date, the seven parts of the day and when lamps burn. Shops, crowds and buses can be added there.
- **Time**: the server sends it on joining and again every 15 seconds. The device's own date is never read.
- **Light**: `PHASES` in `Lighting.tsx` has a look for night, dawn, morning, noon, afternoon, golden hour and dusk, and blends between them. The sun moves in steps of ten seconds. After dusk the moon takes over.
- **Lamps**, windows and lit signs come on at sunset and go off at sunrise. The Woods stay always night.
- **Settings, Light**: Campus time, Day or Evening. The last two change only your own picture. The clock keeps campus time.

![Evening for one player, at 1 PM](setting.webp)

## Noon in winter

The sun follows the date, so noon shadows are shortest in summer. On 25 December the noon sun is 46 degrees up and a shadow is about as long as the thing is tall. On 21 June it is 87 degrees up and shadows nearly vanish:

![Noon on 21 June](june-noon.webp)

## Trying any hour

With `pnpm dev` only:

- `?time=13:00` sets the hour, for everyone on that server.
- `?speed=60` makes a minute pass every second (1 to 3600). Both work together: `?time=17:00&speed=60`.
- `?time=now` puts the clock right. So does restarting the server.

The built page does not contain this, and a server started without `--dev` ignores such a request, also on Render. Day-bound things (gate check, challenges, league) keep to the real date.

## Tests

- Midnight, sunrise and sunset, every seventh day of a year, sun heights on three dates, daylight length against published figures.
- Two browsers, one set to Los Angeles with its clock two years behind: the same minute, day and lamps, through midnight, sunrise and a dropped connection. They were at most 5 ms apart, except just after joining, when a busy page was 0.7 s behind until the next correction.
- A production build and server with `?time=13:00&speed=60`: the real time is shown, and a request sent by hand is ignored.

## Cost

Milliseconds a frame / draw calls / thousand triangles, over the campus view above at 1280 x 800 on this Mac:

| | High | Balanced | Low |
| --- | --- | --- | --- |
| 6 AM | 12.6 / 263 / 509 | 3.8 / 170 / 475 | 2.6 / 153 / 450 |
| 9 AM | 11.4 / 258 / 507 | 3.4 / 168 / 475 | 2.8 / 155 / 454 |
| 1 PM | 11.4 / 257 / 505 | 3.6 / 167 / 473 | 2.5 / 154 / 451 |
| 5 PM | 12.0 / 257 / 506 | 2.9 / 166 / 472 | 2.4 / 153 / 452 |
| 7 PM | 12.5 / 264 / 511 | 3.7 / 171 / 475 | 3.0 / 152 / 449 |
| 11 PM | 12.8 / 264 / 511 | 3.4 / 170 / 475 | 3.0 / 153 / 450 |

1 PM was measured three times and gave 11.2 to 14.0 on High, so differences between hours are within the noise. The lamps need other shaders: they are made while you join, because making them at sunset froze High for 0.37 s.

No new files to download. The evening sky picture (262 KB) is now fetched by everyone who plays from mid-afternoon to morning, not only by those who chose Evening. Low uses neither sky picture.
