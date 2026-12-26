# The Guardian

One role for the owner of the game: a login of its own, a costume, and powers the server decides. How to set it up is in the [README](../../README.md).

**The costume is waiting for the owner's OK.** It was built after the powers, so nobody has approved it yet.

## Costume

![Day](day.webp)
![Night](night.webp)
![The gate](gate.webp)
![The woods: standing, raising the staff, striking, helping up](woods.webp)

A long green and black coat, a short cape, light shoulder plates, gloves, boots and a lantern staff. The wheel on the cape, belt, shoulders and staff has the eight broad and eight thin spokes and the beaded rim of the wheels at Konark; the borders are stepped diamonds and temple points from Sambalpuri ikat. On campus the hood is down and the staff is on the back. In the woods the hood is up and the staff is in the hand, and its lantern replaces the hand lantern.

"Guardian look" and "Normal student" are in the owner's box under "N online". Third and fourth: Balanced and Low graphics.

![Guardian look, Normal student, Balanced, Low](look.webp)

| Cost | |
| --- | --- |
| Download | 772 KB (limit 800), only when a Guardian in costume is online |
| Triangles, costume only | up to 10,974 near, 2,214 far away |
| Compared with a normal student | 2 more draw calls and about 9,000 more triangles, the same on High, Balanced and Low |
| Simpler version | from 25 m, on Low from 10 m |

Made by `assets/blender/guardian.py` in Blender without a window, because the Blender MCP add-on was not connected.

### References

No character was copied. Looked at: [ranger coat](https://burgschneider.com/products/dungeons-dragons-ranger-coat-black), [long hooded vest](https://darkknightarmoury.com/product/dungeons-dragons-ranger-long-hooded-vest), [US park ranger uniforms](https://www.nps.gov/articles/breeches-blouses.htm), [clothes in Baldur's Gate 3](https://80.lv/articles/art-of-designing-clothes-for-baldur-s-gate-3-characters) (long cloth and big shoulders are hard to animate, so both are kept short and light), [how cloaks hang](https://discover.oreateai.com/discover/mastering-the-physics-and-visual-language-of-cloak-design-for-character-illustration), [the wheel at Konark](https://worldhistory.org/image/5270), [Konark temple](https://www.wikiwand.com/en/articles/Konark_Temple), [Sambalpuri ikat motifs](https://www.sahapedia.org/sambalpuri-ikat-patterns-motifs).

## Powers

![Pinned, saved, strike, circle of light](powers-woods.webp)
![Invitation and announcement, fireworks and momos](powers-campus.webp)
![On a phone: campus, and after "Go"](phone.webp)

| Power | Key | Wait |
| --- | --- | --- |
| Go to someone in danger | T | 20 s |
| Strike, 15 m | Q | 25 s |
| Circle of light, 6 m for 15 s | hold E | 45 s |
| Announcement, call everyone | buttons | 60 s each |
| Fireworks | button | 2 min |
| Momos on me | button | once a day |

E keeps its usual meaning whenever there is something to do with it. The bar has a button for every power on phones.

## Checked

- All 257 tests, typecheck and the production build pass. The Guardian tests cover the login rules, a save at every stage of a hunt, two people in danger, a pinned player who disconnects, the Guardian disconnecting during a rescue, and every Guardian message from a normal player, all refused.
- Two browsers: every power above, the look switch, and the gate.

Found and fixed while checking:

- The saved player's picture stopped for 2.9 s the first time, while the costume's shaders were built. They are built ahead now: 0.17 s. The game's own warm-up prepared the wrong shaders on High, so the werewolf and bear had the same fault; `world/prepare.ts` fixes both.
- "Go to them" could end in the fog at the gate of the woods, with the screen covered. It no longer picks a spot there.

## Not checked

- A real phone. The phone pictures are from a phone-sized browser on a computer.
- Frame rate with many players around the Guardian.
- Pictures of the costume in the woods by day.
