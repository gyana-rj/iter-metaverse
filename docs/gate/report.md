# The check at the Main Gate

![Day](day.webp)
![Evening](evening.webp)

## How it goes

1. You arrive on the road outside, as before. Near the barrier a guard raises a hand: "ID card or gate pass, please."
2. **E** (or the button on phones) opens one box. Enter shows your college ID; one of four buttons takes a visitor pass.
3. The card is in your hand, then in the guard's for two seconds. The booms open, and the guard says a line with your name.

From arriving to being let in took 3.7 seconds in the browser test, walking straight up and choosing at once.

![The check](check.webp)

The college ID holds only what you typed on the join screen, and a picture of your avatar. Both cards say "Game card, not a real ID".
**Show my ID** in Settings holds your card up for 12 seconds; anyone within 6 metres gets **C: Look at the ID card**.

![On a phone](phone.webp)

## Rules (all on the server)

- Until you have shown a card you can only be in the yard: the road outside the gate, west of BH-7. Walking, jumping, scooters, fast travel, futsal, races and Relic Rush are all refused.
- A card counts until midnight in India, for that browser, in every room, also after a server restart. Someone already inside at midnight, or coming back into the woods after a dropped connection, is not asked.
- Everyone has their own two-second clock, so there is no queue to get stuck in.
- Anyone who stands at the barrier for 20 seconds without a menu open is let in, whatever went wrong.
- A browser that blocks storage has nothing to be recognised by, so it is asked on every visit.

## Every way from the road onto campus

| Way | Now |
| --- | --- |
| The gateway | Booms and guards |
| West of the clock tower, x -50 to -38 | Railing |
| The gap between tower and gate pillar, x -30.4 to -29.3 | Railing |
| **The road east of the gate, x -13.6** | Railing, "Closed, use the Main Gate", and the guard on patrol |
| South of BH-7, round the back | Railing |

The four railings are solid for everybody, also for people with a card. `packages/shared/test/gate.test.ts` floods the map from the arrival point in 20 cm steps: with the gateway closed nothing behind it can be reached, and with a card every fast travel stop still can.

## Tests

- 20 simulated players arriving together: all inside, the slowest after 4.4 s.
- Two browsers, one of them phone sized: check, visitor pass, showing a card to a friend, and joining again without being asked.
- A real server is asked for every way in without a card, and refuses each one.

![Twenty players](twenty-players.webp)

## Cost

Measured from the arrival point, with and without the whole check:

| | Draw calls | Triangles | Frames a second (this Mac) |
| --- | --- | --- | --- |
| High | 233 to 255 | 567 k to 580 k | 60 |
| Balanced | 164 to 181 | 485 k to 500 k | 60 |
| Low | 145 to 162 | 438 k to 452 k | 60 |
| Phone size | 179 to 195 | 488 k to 500 k | 60 |

Close to the guards it is about 40 k triangles. Nothing is drawn from 95 m away. Download: `guard.glb` 409 KB and `gate.glb` 125 KB.
Models: `assets/blender/guard.py` (on the student's skeleton) and `assets/blender/gate.py`.
