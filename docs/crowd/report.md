# Students on campus

Students who are not players walk, talk, queue, eat and sit by the campus clock. Where each one is follows from the time alone (`packages/shared/src/crowd.ts`), so everybody sees the same crowd and the server sends nothing.

![The Cafeteria at 1:06 PM](lunch-wide.webp)
![The same moment at walking height](lunch-walking.webp)
![12:50, 1:00, 1:30 and 1:55 PM](times.webp)

## How many

| Time | High | What they do |
|---|---|---|
| 6:30 to 8:30 | 8 | a few out for a walk |
| 8:30 to 9:15 | 42 | from the gate and the hostels to class, the last ones in a hurry |
| 9:15 to 12:55 | 13 | a few between buildings |
| 12:55 to 1:00 | rising | out of the academic blocks |
| 1:00 to 1:45 | 82 | lunch |
| 1:45 to 2:00 | falling | back in at the door they came from |
| 2:00 to 5:00 | 13 | a few between buildings |
| 5:00 to 6:30 | 37 | shops, futsal, benches, garden |
| 6:30 to 9:00 | 16 | on their way home |
| after 9:00 | 0 to 2 | |

Sundays have a quarter of this. Balanced shows about 55% and Low about 30% of the same crowd. The numbers are in `CROWD_HOURS` in `packages/shared/src/schedule.ts`.

## Cost

This computer, headless Chrome, 1:05 PM at the Cafeteria, 20 simulated players walking there as well. Medians of three runs each, taking turns. "Without" shows no students.

| | Frame with / without | Draw calls | Triangles | Students out |
|---|---|---|---|---|
| High, 1280 x 800 | 8.3 / 8.1 ms | +3 | +194k | 82 |
| Balanced, 1280 x 800 | 3.5 / 3.4 ms | +1 | +33k | 31 |
| Low, 390 x 844 | 2.3 / 2.2 ms | +1 | +17k | 22 |

| High, 20 simulated players | Received | Sent | Frame rate |
|---|---|---|---|
| 3:00 AM, 1 student | 12.2 and 12.5 KB/s | 2.0 KB/s | 60 |
| Lunch, 82 students | 12.5 and 12.3 KB/s | 2.0 KB/s | 60 |

At 1600 x 900 High runs at about 57 FPS with the crowd and 58 to 59 without it. Below 55 on a computer, or 28 on a phone, for four seconds, fewer students are shown; they come back slowly. A browser loads one more file for this, 196 KB before compression, in which a worker plans the day.

## How it works

- Groups leave by a building's door, follow roads and footpaths on the left, and go in at a door. Those from the gate walk in from the road outside the map.
- They have no colliders. Near players and other groups they step aside, up to a metre, on that device only.
- The nearest 14, 7 or 4 are posed every frame. The rest use poses made beforehand. All are drawn with two draw calls and their shadows.
- They have no name tag, are not on the map and do not count as online.

## Limits

- Not tried on a real phone.
- The murmur was checked as data, not by ear.
- A-Block's door is not used: it opens into the fee hall, where they would be seen to vanish.
- They walk into the space of a bench when they sit down at a table.
- The guards lift the booms for them. A player who has not shown a card is still stopped.
