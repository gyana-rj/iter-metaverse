# ITER Campus

A multiplayer 3D walk around ITER, Siksha 'O' Anusandhan (Bhubaneswar), built from OpenStreetMap footprints.

Needs Node 24 or newer (it runs TypeScript directly) and pnpm.

```sh
pnpm install
pnpm dev          # game server on :8787, web app on http://localhost:5173
pnpm map:convert  # rebuild packages/shared/src/campusLayout.ts from the GeoJSON
pnpm test         # layout, collision, game and server tests
pnpm build        # typecheck everything, then build apps/web/dist
```

`pnpm dev` also prints a network address, so phones on the same Wi-Fi can join. Add `?room=name` to the URL for a separate room.

The campus follows the clock in India. To try another hour with `pnpm dev`, add `?time=17:00`, `?speed=60` or both; `?time=now` puts it right. See docs/time/report.md.

## Things to do

- **Futsal**: walk onto the court (or fast travel there) and join. Bots fill each side to two and leave as people arrive. Matches last 3 minutes or 5 goals, then a golden goal if tied, then a rematch.
- **EV scooters**: ride from any parked scooter, the EV bay or the race start line. 16 m/s on roads, 7 m/s on grass.
- **Time trial**: the Gate to Library Loop, 415 m, starts beside the Main Gate. Ride through the glowing gates in order. You can chase your own ghost or the course record.
- **Group race**: up to 8 riders. Anyone on the start line can open a 15 second lobby.
- **Relic Rush**: a 60 second hunt across campus.
- **The Woods**: a misty forest behind the open leaf of the Back Gate, with a 5 to 6 minute loop path. It is always night there, and everyone carries a lantern. Deer, a fox, owls and bats live in it. It is frightening unless you choose calm mode at the gate or in Settings. Light the Way: find and light five old lanterns, alone or with friends. Recordings put in `apps/web/public/audio/woods/` replace the sounds made in code, see [docs/woods/fear.md](docs/woods/fear.md).
- **The camp** (in The Woods): sit round the fire, toast marshmallows, pour chai, play the guitar, start a party, tell a story, take a group photo, and talk by text or voice. Nothing frightening may happen within `CAMP_SAFE` (25 m) of it.
- **Progress**: goals, matches, laps and relics earn XP, levels and cosmetics. Three daily challenges, and a weekly hostel league that ranks each hostel's best five players. Only the main room counts; `?room=` rooms save nothing.

There are no logins. Each browser keeps a random secret that identifies the player, so clearing site data starts again from zero.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move, steer a scooter | W A S D or arrows (S brakes) | Stick |
| Sprint | Shift | Stick at its edge |
| Jump | Space | Jump |
| Kick (on the pitch) | Space, hold up to 0.8 s for power | Kick, hold |
| Join match, ride, get off, read a board | E | The button that appears |
| Group race | R at the start line | Group race |
| Swap ghost | G at the start line | Ghost |
| Leaderboard and unlocks | L | Ranks |
| Emotes | 1, 2, 3 | Emotes |
| Lantern (in The Woods) | F | Lantern |
| Sit, things to do (at the camp) | E | The button that appears |
| Guitar | 1 to 6 for chords, E to strum | Chord row |
| Talk in voice chat (at the camp) | Hold V | Hold Talk |
| Chat | Enter | Chat |
| Look, zoom | Drag, scroll | Drag, pinch |

## Camp manual

The same steps are in the game under **Controls** (Help on a phone). On a phone, tap the button that appears instead of pressing E.

**Light the fire**

1. Stand up, with empty hands.
2. At the pile of firewood, press E: Take a log.
3. Beside the fire, press E: Add the log.

A full fire sinks to red embers in 10 minutes and never goes out completely. Each log adds 3 minutes; four bring it back from embers. Everyone sees the same fire.

**Talk**

1. At the camp, click **Join voice** and allow the microphone.
2. Hold V (phone: hold Talk) while you speak. "Mic is off" turns green: "Mic is live".
3. To keep it on, click "Mic is off" and tick **Microphone always on**.

If nobody hears you: click the scene first, since V in the chat box only types a letter, and check that Sound is on in Controls, because turning it off also closes the microphone. How it works is under [Voice chat](#voice-chat).

**Try it alone with two players:** use a normal and a private window side by side. Two normal tabs are the same person, so the second replaces the first.

## Tuning

| What | Constant | Where |
| --- | --- | --- |
| Match, golden goal and leave timers | `FUTSAL_TIMINGS`, `TARGET_GOALS` | `apps/server/src/futsal.ts` |
| Ball speed, friction, bounce | `BALL` | `apps/server/src/futsal.ts` |
| Bot speed, reaction, aim | `BOT`, `TEAM_MIN` | `apps/server/src/futsal.ts` |
| Kick reach, cooldown, charge time | `KICK_REACH`, `KICK_COOLDOWN`, `KICK_CHARGE` | `packages/shared/src/pitch.ts` |
| Scooter speeds, grip, reach | `SCOOTER` | `packages/shared/src/ride.ts` |
| Checkpoints and their size | `GATES`, `GATE_RADIUS` | `packages/shared/src/course.ts` |
| Lap anti-cheat allowance | `SPEED_SLACK`, `SLACK_METRES` | `apps/server/src/trial.ts` |
| Race lobby and finish timers | `RACE_TIMINGS` | `apps/server/src/race.ts` |
| XP, unlock levels, challenges, league | `XP`, `COSMETICS`, `CHALLENGES`, `LEAGUE_TOP` | `packages/shared/src/progress.ts` |
| How often progress is saved | `SAVE_EVERY` | `apps/server/src/profiles.ts` |

Bots play in every match with fewer than two people a side. Keep `GATES` odd: one checkpoint must sit on the hairpin at half way, or riders can cut it.

`node apps/server/test/load.ts 30 60` runs 30 simulated players for 60 seconds and prints tick times and bandwidth. Add a port (`30 60 8787`) and they all walk about the main gate instead, so you can join from the dev site and look.

## Graphics presets

The top-left panel has a **Graphics** switch. **High** (the desktop default) adds ambient occlusion, bloom, evening clouds, sharper shadows and denser grass. **Balanced (Mobile)** (the default on touch screens) skips those and never downloads the post-processing code. **Low** also drops the grass tufts, shrinks the shadows and lowers the resolution; a phone that stays below 30 FPS for 5 seconds switches to it once and tells the player. All use the same sky, materials and lighting, all drawn in code. If High is too slow, it first swaps 4x multisampling for SMAA, then lowers the resolution. Add `?fps=1` to the URL to see FPS, frame time, draw calls and triangles.

`three` is held at 0.187 because `postprocessing` 6.39 does not support 0.188 yet.

## Moving things on the map

`campusLayout.ts` is generated, so do not edit it.

**Buildings** (any BH, LH, the Cafeteria, E-Block and so on):

1. Run `pnpm dev` and open http://localhost:5173/?edit=1 (development only).
2. Click a building. Arrow keys move it 0.5 m, Q and E rotate it, `[` and `]` change floors. Hold Shift for bigger steps.
3. Press **Copy Override JSON** and paste it over `packages/shared/data/campus-overrides.geojson` (create the file the first time).
4. Run `pnpm map:convert`.

Overrides replace a building by name, may lie outside the current map (it grows to fit), and only warn about overlaps. The file is plain GeoJSON, so a polygon traced in another tool works too. To add a building, use a new `name` such as `LH-3` with `"kind": "ladies"` (or `hostel`, `academic`).

**Main Gate model**: edit `assets/blender/main_gate.py` and run `blender --background --python assets/blender/main_gate.py`. It rebuilds `main_gate.blend` and `apps/web/public/models/main-gate.glb`, and stops if the model breaks its size limits. Keep its sizes in step with `GATE`, which sets the colliders.

**Student, scooter and bus**: edit `student.py`, `scooter.py` or `bus.py` in `assets/blender/` and run it the same way; they share `smooth.py`. In `apps/web/src/players/`, `model.ts` colours and merges one student into a single mesh, `pose.ts` decides where every joint goes, and `rig.ts` moves the bones there. Hair styles and skin tones are `HAIR_STYLES` and `SKIN_TONES` in `packages/shared/src/protocol.ts`; a new hair style also needs its shapes in `student.py`. Beyond 25 m a simpler student and scooter are drawn. If a model cannot load, the old simple figure is shown.

**Plants**: edit `assets/blender/plants.py` and run it the same way. It rebuilds `plants.blend` and `apps/web/public/models/plants.glb`: three trees, a palm, two shrubs and a flower bed, each with a simple version for a distance. `Foliage.tsx` paints the leaves, places the plants and swaps the versions. If the model cannot load, the old trees and palms are shown.

**Lawns and surroundings**: `lawns.ts` works out the footpaths, benches, bins, noticeboards, cycles, shrubs and flower beds from the map, so they follow any building you move. None of it is solid, and a test checks that it blocks no road, race route, footpath or door. Outside the wall, `treeLine.ts` and `Outside.tsx` draw the trees and houses; the house outlines are in `packages/shared/src/neighbours.ts`, which `pnpm map:convert` writes.

**Building kit**: edit `assets/blender/building_kit.py` and run it the same way. It rebuilds `building_kit.blend` and `apps/web/public/models/building-kit.glb`. In `apps/web/src/world/`, `designs.ts` picks each building's colours and parts, `marks.ts` holds what only one landmark has, and `kitPlan.ts` works out which part goes where on a wall. On High, parts get simpler beyond 38 m, and beyond 60 m each stretch of wall is one flat sketch (`sketch.ts`); Balanced and Low switch sooner (`RANGE` in `KitBlocks.tsx`). If the model cannot load, every building keeps the plain look.

**Baked light** (OYO Garden and the Main Gate): after moving a building there, run `node scripts/bake-light.mjs`. It needs Blender and takes a few minutes. `assets/blender/skies.py` prepares the two sky photographs, `scripts/encode-textures.sh` the KTX2 textures, and `apps/web/src/world/grading.ts` holds the colour grading.

**Screenshots and frame costs**: with the dev server running, `PLAYWRIGHT=<path to playwright> node scripts/shots.mjs <folder>` photographs seven fixed views and prints draw calls, triangles and frame time. Texture sources are in [CREDITS.md](CREDITS.md).

**Everything else** (gates, OYO Garden, cricket ground, Cafeteria stalls and tables): change `PROCEDURAL` at the top of `scripts/convert-map.ts` and run `pnpm map:convert`. It stops with an error if something overlaps a building or road, or cannot be reached on foot.

E-Block, BH-3 to BH-6, BH-8 to BH-10, LH-1, LH-2, the cricket ground and the Back Gate are **not** in OpenStreetMap, so their positions are estimates until you override them.

## Moderation

Tap a name in chat, or "N online" at the top left and then a name. Everyone can **mute** a person for themselves and **report** them; neither is shown to that person.

**The Guardian** is the one owner of the game, who logs in under "N online", Owner, with the key in `OWNER_KEY` (`openssl rand -hex 32`; see `.env.example`). Without it nobody can. The Guardian has the admin tools too, needs no card at the gate, and has a gold name with a badge. Admins get none of that. A newer login ends the older one. "Remember this device" keeps a signed pass in that browser for 30 days, never the key; it is useless in another browser, and a new `OWNER_KEY` cancels all of them. Nobody else can use Guardian, Owner or Admin in a name.

The Guardian wears a long coat with a cape and a lantern staff (`assets/blender/guardian.py`), fetched only when a Guardian is online, and has a small bar of powers. In the woods: **Q** strikes the ground and drives the animals off, holding **E** makes a circle of light nobody can be caught in, **T** goes to whoever is in danger. On campus: running faster, an announcement, calling everyone, fireworks, and momos for all once a day. The server decides and times every one of them. They are off in futsal, races, time trials and Relic Rush, and earn no XP or records. "Normal student", in the same box as the login, hides the costume, badge and gold name and turns the powers off. The number of people saved and the day of the last free momos are kept in `data/guardian.json`. See `docs/guardian/report.md`.

**Admins** log in under "N online", Admin, with the key in the server's `ADMIN_KEY`. Without that setting there are no admins. Use a long random one (`openssl rand -hex 24`), and set it in the host's settings, not in a file here. An admin can also mute someone for everyone, remove them, ban them for 24 hours, delete notices, and read the reports. They keep the last 200, each with the last 20 chat lines.

- Bans are stored under the same hash as player progress. There are no accounts, so someone who clears their browser data gets past a ban. To lift one early, stop the server, take its entry out of `bans.json` and start it again. Mutes for everyone end when the server restarts.
- **Blocked words** are in `apps/server/words.txt`, with the format explained at its top. They apply to names, chat and notices, in English, Hindi and Odia. After adding one, run `pnpm test`: it checks that common names and every hostel still pass.
- **Limits per internet address** are `PER_ADDRESS` in `apps/server/src/limiter.ts`: 100 open connections, 120 new ones and 120 joins a minute, and 5 tries at the admin key. The college Wi-Fi counts as one address. On Render the address comes from `CF-Connecting-IP`, which Cloudflare writes itself; anywhere else headers are ignored. Behind a different proxy everybody therefore shares one address until `addressHeader` is set in `apps/server/src/index.ts`.

## Voice chat

Within 12 m of the camp fire, up to 8 people can talk. Browsers connect to each other with WebRTC; the game server only passes on the messages that set up a call, and only between two people who are both at the camp and in voice. No sound reaches the game server, and nothing is recorded or stored.

Each voice comes from where its speaker stands and gets softer with distance. Leaving the camp ends the call for you. Camp music and the fire get quieter while someone speaks.

In a direct call browsers can see each other's internet address. So on a real server voice works **only through a TURN server**, which passes the sound on and hides the addresses. Without one, voice stays off and the button is not shown. `pnpm dev` allows direct calls, for development only.

### Setting up TURN

You need a small machine with its own public address and open UDP ports. Render and similar web hosts cannot run it. [coturn](https://github.com/coturn/coturn) is free; the machine may not be.

1. Point a name such as `turn.example.org` at the machine, and get a certificate for it (for example with certbot).
2. Install it: `sudo apt install coturn`.
3. Make a secret: `openssl rand -hex 32`. Keep it out of this repository and out of any chat.
4. Write `/etc/turnserver.conf`:

   ```
   listening-port=3478
   tls-listening-port=5349
   realm=turn.example.org
   use-auth-secret
   static-auth-secret=THE_SECRET
   cert=/etc/letsencrypt/live/turn.example.org/fullchain.pem
   pkey=/etc/letsencrypt/live/turn.example.org/privkey.pem
   min-port=49160
   max-port=50159
   user-quota=40
   total-quota=1000
   no-multicast-peers
   # Nobody may use it to reach private machines.
   denied-peer-ip=10.0.0.0-10.255.255.255
   denied-peer-ip=172.16.0.0-172.31.255.255
   denied-peer-ip=192.168.0.0-192.168.255.255
   denied-peer-ip=169.254.0.0-169.254.255.255
   ```

   If the machine only sees a private address of its own (most cloud machines), add `external-ip=PUBLIC/PRIVATE`. The user that coturn runs as must be able to read the certificate.
5. Open 3478 (UDP and TCP), 5349 (TCP) and 49160 to 50159 (UDP) in the firewall, then `sudo systemctl restart coturn`.
6. In the **game server's** settings at the host, not in a file here, set:

   | Setting | Value |
   | --- | --- |
   | `TURN_URLS` | `turn:turn.example.org:3478,turns:turn.example.org:5349?transport=tcp` |
   | `TURN_SECRET` | the same secret |

7. Restart the game server. "Join voice" now appears at the camp. Try it with two phones on different networks, one of them on mobile data.

The game server gives each player a user name and password that end after an hour (`apps/server/src/voice.ts`). The secret itself is never sent to anyone. To change it, change both places and restart both.

Browsers allow the microphone only on `https` or `localhost`, so voice does not work on a phone that opens the `pnpm dev` network address.

Three different people in voice who report the same person remove them from voice for 10 minutes, and admins see it marked in the reports. An admin's mute, kick or ban ends voice at once.

## Hosting

One process serves everything:

```sh
pnpm install
pnpm build
PORT=8787 pnpm start   # web app and game together on http://localhost:8787
```

Any host that runs Node 24 and allows WebSockets works (Render, Railway, Fly, a VPS). Build command: `pnpm install && pnpm build`; start command: `pnpm start`. Run a single instance, because players and rooms live in its memory.

`GET /healthz` answers 200 and `ok`, for the host's health check. Shared links show `apps/web/public/preview.jpg`; the picture needs the site's full address, which the server takes from `SITE_URL` (for example `https://campus.example`) or, on Render, from `RENDER_EXTERNAL_URL`.

The server saves these files, all written beside the real file and then swapped in:

| File | Setting | Holds |
| --- | --- | --- |
| `apps/server/data/notices.json` | `NOTICES_FILE` | Noticeboard posts |
| `apps/server/data/profiles.json` | `PROFILES_FILE` | Player progress under a SHA-256 hash of their secret, and the course record with its ghost |
| `apps/server/data/bans.json` | `BANS_FILE` | Hashed secrets of banned players, and when each ban ends |
| `apps/server/data/reports.json` | `REPORTS_FILE` | The last 200 reports, with names and chat lines. Keep it private |

Progress is written at most every 5 seconds and on SIGTERM. A damaged profiles file is renamed to `profiles.json.bad` and the server starts empty. On hosts with a temporary disk, point all four settings at a persistent one or everything resets on each deploy. Rush scores and `?room=` rooms are not saved. Your own best lap and ghost stay in your browser. So does which desktop panels (chat, fast travel, settings) you left open.

Map data © OpenStreetMap contributors, ODbL.
