# The fee hall in A-Block

![The door](door.webp)
![The hall](hall.webp)

Everything here is pretend. There is no payment, no card, UPI, bank or roll-number field and no link. The slip and the receipt both say "Game receipt, not valid for any real payment".

## How it goes

1. Walk in under the A-BLOCK sign. The desk with the slips is on the left. **E** takes a slip: name, branch, batch, Academic Session 2026-27, and made-up amounts (tuition 4,200, library 300, exam 500).
2. **Join a line.** You walk to your place by yourself and move up as the line does. Steering takes over at any time; **F** leaves the line.
3. At the counter **E** gives the slip. The clerk reads it, stamps it and hands you the receipt after 3.5 seconds.
4. Your ID card says "Fees paid", and so do the guards at the Main Gate.

![The line](queue.webp)
![The counter](counter.webp)
![The receipt](receipt.webp)

Visitors can look around. At the desk they hear "Only students pay fees. You are welcome to look around!"

## Rules of the line (all on the server)

- About nine regulars wait when no player does. They give up places as players come, so players never queue behind a crowd that is not real.
- A new player stands behind at most two regulars. Whoever has waited 41.5 seconds is served where they stand, so nobody waits longer than 45.
- More than 3 metres from your place for 4 seconds, a lost connection, or 15 seconds at the counter without giving the slip: the place is free again.
- Standing ahead of your place, or at a counter without having queued: to the back, with a line such as "Even the Director waits in this line."
- 40 XP once per academic session, which starts in July. New daily challenge: "Get a receipt at the Fee Counter in A-Block".

## The room

- The door opens on the strip of ground in front of A-Block. The whole line stands inside, so none of it is on the time trial's road. Scooters cannot go in.
- `campusLayout.ts` is untouched. Only A-Block's own walls changed: the front has a doorway, and the room behind it has solid walls, counter, rails, desk and benches.
- The camera was turned all the way round at nine places in the room, 576 views: never through a wall or the ceiling.
- The room is only drawn from inside or from in front of the door, up to 34 metres away. From further off the doorway is dark.

![Evening](evening.webp)
![On a phone](phone.webp)

## Tests

- 15 simulated players and two browsers, one of them phone sized, in the same lines. One player dropped out in line, one left, and one never gave the slip. The other 12 were all paid, the slowest after 25.5 seconds; the phone after 23.
- `apps/server/test/fees.test.ts`: order, longest wait, cutting in, walking off, idling, visitors, and 15 players on a real server.
- `packages/shared/test/gate.test.ts` and `apps/web/test/fees.test.ts`: the hall can be walked into, its walls hold, and the way to every line and out again hits nothing.

## Cost

Measured inside, looking at the counters, with and without the hall and its people:

| | Draw calls | Triangles | Frames a second (this Mac) |
| --- | --- | --- | --- |
| High | 259 to 301 | 602 k to 649 k | 60 |
| Balanced | 180 to 217 | 501 k to 550 k | 60 |
| Low | 151 to 186 | 457 k to 494 k | 60 |
| Phone size | 177 to 213 | 491 k to 561 k | 60 |

People walk in and out while this is measured, so the triangles vary by some thousands. Low and phones draw only the regulars who stand in front of a player, and at least two a line. Download: `hall.glb` 432 KB (`assets/blender/hall.py`); clerks and students reuse models already loaded.

## Known limits

- Receipts are remembered with the rest of a player's progress. Like XP, that counts in the main room only: in a room with its own name you can pay, but it is forgotten when you leave. A browser that blocks storage starts without one each time.
- If the building models fail to load, the plain stand-in for A-Block shows a wall where the door is. You can still walk through.
