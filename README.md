# ITER Campus

A multiplayer 3D walk around ITER, Siksha 'O' Anusandhan (Bhubaneswar), built from OpenStreetMap footprints.

Needs Node 24 or newer (it runs TypeScript directly) and pnpm.

```sh
pnpm install
pnpm dev          # game server on :8787, web app on http://localhost:5173
pnpm map:convert  # rebuild packages/shared/src/campusLayout.ts from the GeoJSON
pnpm test         # layout, collision and server tests
pnpm build        # typecheck everything, then build apps/web/dist
```

`pnpm dev` also prints a network address, so phones on the same Wi-Fi can join. Add `?room=name` to the URL for a separate room.

## Graphics presets

The top-left panel has a **Graphics** switch. **High** (the desktop default) adds ambient occlusion, bloom, clouds, sharper shadows and denser grass. **Balanced (Mobile)** (the default on touch screens) skips those and never downloads the post-processing code. Both use the same sky, materials and lighting, all drawn in code. If High is too slow, it first swaps 4x multisampling for SMAA, then lowers the resolution.

`three` is held at 0.187 because `postprocessing` 6.39 does not support 0.188 yet.

## Moving things on the map

`campusLayout.ts` is generated, so do not edit it.

**Buildings** (any BH, LH, the Cafeteria, E-Block and so on):

1. Run `pnpm dev` and open http://localhost:5173/?edit=1 (development only).
2. Click a building. Arrow keys move it 0.5 m, Q and E rotate it, `[` and `]` change floors. Hold Shift for bigger steps.
3. Press **Copy Override JSON** and paste it over `packages/shared/data/campus-overrides.geojson` (create the file the first time).
4. Run `pnpm map:convert`.

Overrides replace a building by name, may lie outside the current map (it grows to fit), and only warn about overlaps. The file is plain GeoJSON, so a polygon traced in another tool works too. To add a building, use a new `name` such as `LH-3` with `"kind": "ladies"` (or `hostel`, `academic`).

**Everything else** (gates, OYO Garden, cricket ground, Cafeteria stalls and tables): change `PROCEDURAL` at the top of `scripts/convert-map.ts` and run `pnpm map:convert`. It stops with an error if something overlaps a building or road, or cannot be reached on foot.

E-Block, BH-3 to BH-6, BH-8 to BH-10, LH-1, LH-2, the cricket ground and the Back Gate are **not** in OpenStreetMap, so their positions are estimates until you override them.

## Hosting

One process serves everything:

```sh
pnpm install
pnpm build
PORT=8787 pnpm start   # web app and game together on http://localhost:8787
```

Any host that runs Node 24 and allows WebSockets works (Render, Railway, Fly, a VPS). Build command: `pnpm install && pnpm build`; start command: `pnpm start`. Run a single instance, because players and rooms live in its memory.

The main room's notices are saved to `apps/server/data/notices.json`, or to `NOTICES_FILE` if set. On hosts with a temporary disk, point that at a persistent one or notices reset on each deploy. Rush scores and `?room=` rooms are not saved.

Map data © OpenStreetMap contributors, ODbL.
