# Campus Coins and buying things

Campus Coins are pretend money kept by the server. Everyone gets 100 on each day (IST) they come, and 10 for each daily challenge they finish. Coins carry over. There is no way to buy, trade or cash them out, and no payment field, link or code anywhere.

**How to use it:** walk up to a counter and press E (on phones tap *Shop menu*). E eats, R takes a momo from a friend's plate or looks at a printed page, F puts things away or sets the ice down. Things you keep are under Ranks, You, My bag.

| Shop | Open | Items (coins) |
|---|---|---|
| DAHI | 9 AM to 8 PM | Cup of ice cubes 10, HUGE ice block 40 |
| MAMAN MOMOS | 4 PM to 9 PM | Steamed 20, fried 25, spicy 25 |
| BOOK ISLAND | 9 AM to 8 PM | Game ID card 5, fee receipt 5, camp group photo 10, spiral-bound notes 20 |
| GAYATRI | 9 AM to 8 PM | Pen 5, notebook 15, file 10, hair clip 30, sunglasses 40, bindi 15, noticeboard poster 10 |

Items and prices are in `packages/shared/src/trade.ts`, hours in `packages/shared/src/schedule.ts`.

## Rules the server keeps
- It checks the hours, the distance, the coins and the limits when you order and again when the thing is ready.
- Coins are taken in the same step that hands the thing over. If the connection drops before that, nothing was paid. If it drops after, food and goods are in your hands when you come back, and a carried ice block is paid back.
- One order at a time per shop, in the order they came. Two people who buy together both get theirs.
- Students in line are drawn from the time and never enter the server's line, so players are always served first.
- Ice blocks: at most 6, gone 90 seconds after purchase. They have no solid body at all, so they cannot trap anyone. They stop at walls, the futsal pitch, the race route, the fee hall and the woods; carried there, they stay behind.
- Posters use the noticeboard's word filter, mute and 15 second limit.

## Pictures
![Momos](use-momos.webp)
![Ice](use-ice.webp)
![Book Island](use-books.webp)
![Gayatri](use-gayatri.webp)
![Phone](use-phone.webp)

## Tests
11 new tests: buying at the same moment, closed, too far, too poor, walking off, dropped connections, shared plates, cosmetics, posters, daily coins, sliding and melting, six blocks, and 60 random pushes towards the pitch and the race route. In real browsers: two at once at MAMAN MOMOS, DAHI and GAYATRI, one at BOOK ISLAND, phone sizes 390 x 844 and 844 x 390, closed, and out of coins.

## Cost at the shops when they are busiest
Six blocks out, customers in every line and a plate in hand, at 1280 x 800 on this computer. "Without" hides the whole row of shops.

| Graphics | Frame with / without | Extra draw calls | Extra triangles |
|---|---|---|---|
| High | 13.1 / 12.2 ms | 45 | 89,000 |
| Balanced | 3.0 / 2.4 ms | 37 | 78,000 |
| Low | 2.2 / 1.9 ms | 34 | 74,000 |

No new model files: goods are built in code.

## Known limits
- Not tried on a real phone.
- The printed camp photo stays on the device that took it. Other players see a generic camp picture.
- A visitor whose browser gives no token loses coins and goods on leaving.
