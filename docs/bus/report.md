# College buses

Both buses leave every evening except Sunday and come home empty in the morning, by campus time. The server drives them (`apps/server/src/bus.ts`). The route, timetable and seats are in `packages/shared/src/bus.ts`, the student riders in `packages/shared/src/riders.ts`, and what you see and hear in `apps/web/src/bus/`.

![Boarding at 6:40 PM](boarding.webp)
![6:48 PM, last call: a student runs for it](last-call.webp)
![Inside, just before it leaves](inside.webp)
![6:50 PM: somebody stands in the road](stopped.webp)
![Out through the Main Gate](gate.webp)
![The empty parking at 7:00 PM](empty.webp)

## Does a bus fit?

Yes, along the whole route. The gate line in the request still said `[MAIN GATE / BACK GATE]`, so they use the Main Gate.

| | Tightest place | Room left, mirrors included |
|---|---|---|
| Out | between the posts of the Main Gate | 0.66 m |
| Home | behind the Cafeteria, where they turn to reverse in | 0.51 m |

The sharpest turn has a radius of 4.8 m at the rear axle. On the way out the wheels stay within 0.7 m of the tarmac, apart from the verge where the buses park. On the way home they cut across up to 4.5 m of ground behind the Cafeteria to turn round. A test drives both buses along both ways and fails if anything solid is ever touched.

The road used to end at the boundary wall, so there is now an opening in the wall with a sign, "College buses only", and a road outside. Players still cannot walk out.

## Timetable

| Time | What happens |
|---|---|
| 6:30 PM | Drivers get in, inside lights on, students start walking over and line up |
| 6:40 PM | Doors open, students climb in one at a time, HUD notice with "Go to bus" |
| 6:48 PM | Engines and headlights on, a horn and "Last call!", the last students run |
| 6:50 PM | Bus 1 leaves; it is out of sight at about 6:52 |
| 6:57 PM | Bus 2 leaves; it is out of sight at about 6:59 |
| 8:00 AM | Bus 2, then Bus 1 at 8:01:30, come in empty and reverse into the same places |

Bus 2 comes home first, because it parks behind Bus 1. Nobody travels on Sunday, so the buses stay parked until Monday evening.

## What the server does

- It moves each bus along its path and tells everyone a few times a second. Someone who joins late, or a server that starts again, gets the place from the timetable.
- It looks as far ahead as the bus needs to stop. If somebody is there the bus brakes, sounds the horn every 2.6 seconds, and after 8 seconds walks that person to the nearest free place beside the road that can be reached without crossing a wall. Fast travel ends that at once.
- Whoever steps out closer than 1.8 m makes the bus stop dead, so it never drives into anyone.
- Someone who was led aside and runs back in front is led away at once, without a new 8 seconds. They can still make a bus late, but not hold it.
- In the morning Bus 1 waits 120 m back until Bus 2 has parked, so the two cannot block each other.
- A bus that had to wait is late by that much, and stays late.
- It keeps the seats. A seat is saved with your purse, so a dropped connection or a restart puts you back in it. If the bus has gone by then, you are at the Main Gate, still let in.
- While a bus is on the road, new group races are refused, an open race lobby is closed, and scooter riders get a warning.

## Cost

This computer, headless Chrome, 6:49 PM, with both buses filling the view. Medians of three runs each, taking turns.

| | Frame with / without the buses | Draw calls | Triangles |
|---|---|---|---|
| High, 1280 x 800 | 10.7 / 9.6 ms | +23 | +19k |
| Balanced, 390 x 844 | 2.7 / 2.7 ms | +17 | +18k |
| Low, 390 x 844 | 2.2 / 2.1 ms | +17 | +19k |

The buses were 3 draw calls before. One bus has 6,818 triangles (3,958 before), because it is hollow now, with seats, doors, wheels and lamps. `bus.glb` is 382 KB (214 KB before). The student riders use the crowd's two draw calls.

## Tests

15 automatic tests: the whole route against everything solid, the timetable and Sundays, a server started in the middle, people in the road at many places, stepping out at full speed, one person who keeps running back, a morning bus held up for minutes, one seat each, a dropped connection, a restart, and fast travel while being led.

In real browsers, at normal speed from 6:39 to 7:01 PM, on the finished code:

| What | Result |
|---|---|
| Asha takes a window seat in Bus 1, gets off, gets on again, chats | works; Biju reads the message |
| 6:40, 6:48 and 6:50 PM | notice and doors, then engine, then Bus 1 leaves, each on time |
| Biju stands in the road | the bus stops 1.8 m in front and drives on after Biju was led aside, 8.8 s late. It never came closer than 1.0 m |
| The end of the ride | the fade at 6:51:50, then the Main Gate, still let in |
| Chitra joins at 6:53 | Bus 1 gone and Bus 2 boarding, as for the others |
| Group race and scooter while Bus 2 drives | the race is refused, the rider is warned |
| Asha reloads on board at 6:57 | back in the same seat of the moving bus |
| The server restarts at 6:57:50 | everybody is back within 5 s, Asha in the same seat, the bus where the timetable has it |
| 7:00 PM | both places are empty |

The only errors in the browsers were the lost connections during that restart.

![Back at the Main Gate](back.webp)
![What Chitra sees after joining at 6:53 PM](late.webp)

## Steps 6 to 10, and how to test each

Run `pnpm dev`, open http://localhost:5173 with the ending below, and show a card at the Main Gate. The time is set for everyone on that server, again on every reload, and `?time=now` puts it right. For a second player use a private window without an ending: two normal tabs are the same person.

| Step | Open | Do this | You should see |
|---|---|---|---|
| 6. Campus time ([report](../time/report.md)) | `?time=17:00&speed=60` | Watch for a minute | Sunset, then the lamps come on. A second browser shows the same minute |
| 7. Four shops ([report](../shops/models.md)) | `?time=17:00` | Fast travel to DAHI, MAMAN MOMOS, BOOK ISLAND and GAYATRI | A keeper at work in each. Their places are estimates |
| 8. Coins and buying ([report](../shops/report.md)) | `?time=17:00` | Press E at a counter and buy momos. With a second browser, press R beside the plate | Coins go down once, and the friend takes a momo |
| | `?time=21:30` | Press E at a counter | The shop is closed |
| 9. Students ([report](../crowd/report.md)) | `?time=12:54` | Stand near the Cafeteria for ten minutes, or add `&speed=10` | They come out of the blocks, queue, eat and talk |
| 10. Buses, the whole evening | `?time=18:39` | Press "Go to bus" at 6:40, E at the door, pick a window seat, wait for 6:50 | Boarding, the ride out, a short fade, and you at the Main Gate |
| Standing in the road | `?time=18:49` | Stand on the road ahead of Bus 1 | The bus stops and sounds its horn, and after 8 seconds you are walked aside |
| Joining late | `?time=18:53` | Open the private window | Bus 1 gone, Bus 2 still boarding |
| Dropped connection | `?time=18:55` | Board Bus 2. After 6:57 close the tab and open the page without an ending | The same seat, further along the road |
| Coming home | `?time=07:59` | Wait at the Cafeteria | Both come in empty and reverse into their places |

A restart of the dev server also puts its clock back to the real time, so the restart in the middle of a departure is easiest to see with the test `two players and a bus` in `apps/server/test/bus.test.ts`.

## Limits

- Not tried on a real phone. The phone layout was checked at 390 x 844 with touch.
- The engine, horn and door sounds were not checked by ear.
- From your seat you do not see your own body.
- On Low, and on a device that is too slow, fewer students are drawn. The runners at 6:48 go first, and a seat that says "Taken" can look empty.
- One person who keeps running back in front can still make a bus late.
- Students step aside for a bus on your own screen only; the bus does not wait for them.
- A race that has already started goes on when a bus sets off. The bus stops for the riders.
- A visitor without a saved profile loses the seat when the connection drops.
