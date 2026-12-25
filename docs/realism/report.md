# Realism report

Branch `realism`, started from `woods`. One commit per step, so any step can be taken out alone. In every picture the left side is before and the right side is after.

![Everything together, day and evening](all-steps.webp)

## Result

| | Limit | Measured |
|---|---|---|
| Balanced, all steps, day | at most +10% | −18% to 0% over ten views |
| Balanced, all steps, evening (4 views) | | −10% to +2% |
| High, all steps, day | | −6% to +2% over ten views |
| New downloads | under 5 MB | 1.75 MB on arrival, +0.26 MB in the evening, +0.07 MB in the woods |

No step was removed.

## How it was measured

MacBook, Chrome, 1440 x 810, both versions open side by side and timed in turn in batches of 14 frames; the fastest quarter counts. A second copy of the old version ran as a control. It usually agreed within 3 to 5%, once only within 9%, so smaller differences than that mean little. Graphics memory is counted from the WebGL calls and leaves out the screen itself. No phone was tested.

### Before and after, Balanced by day

| View | Before | After | Change | Control | Draw calls | Texture memory before → after |
|---|---|---|---|---|---|---|
| spawn | 3.48 ms | 3.03 ms | −13% | −2% | 177 | 152 → 148 MB |
| c-block | 3.61 | 3.43 | −5% | −3% | 141 | 154 → 150 |
| oyo-garden | 3.50 | 3.51 | 0% | +3% | 125 | 155 → 151 |
| futsal | 3.09 | 2.82 | −9% | −3% | 93 | 157 → 153 |
| hostel-street | 3.96 | 3.36 | −15% | +9% | 102 | 157 → 153 |
| e-block | 3.57 | 3.47 | −3% | 0% | 141 | 153 → 141 |
| library | 3.72 | 3.18 | −15% | 0% | 108 | 153 → 141 |
| woods-meadow | 3.27 | 2.93 | −10% | −3% | 76 | 173 → 153 |
| woods-pines | 2.78 | 2.59 | −7% | +5% | 64 | 173 → 153 |
| woods-stream | 3.78 | 3.09 | −18% | −3% | 63 | 173 → 153 |

### Before and after, High by day

| View | Before | After | Change | Draw calls | Texture memory before → after |
|---|---|---|---|---|---|
| spawn | 8.93 ms | 8.43 ms | −6% | 250 → 252 | 267 → 275 MB |
| c-block | 9.43 | 9.19 | −3% | 216 | 278 → 277 |
| oyo-garden | 9.15 | 8.95 | −2% | 199 | 279 → 277 |
| futsal | 8.58 | 8.41 | −2% | 147 | 281 → 279 |
| hostel-street | 9.50 | 9.54 | 0% | 154 | 282 → 280 |
| e-block | 10.14 | 10.02 | −1% | 213 | 282 → 280 |
| library | 9.23 | 9.04 | −2% | 183 | 282 → 280 |
| woods-meadow | 7.85 | 7.97 | +2% | 112 | 276 → 267 |
| woods-pines | 8.49 | 8.22 | −3% | 102 | 276 → 267 |
| woods-stream | 9.28 | 9.07 | −2% | 96 | 276 → 267 |

High had already turned its multisampling off, as it does by itself on a busy computer. Buffers grew by about 2 MB in all. Files on arrival went from 4.23 to 5.98 MB, and from 6.49 to 8.30 MB with the woods.

## Each step

| Step | Cost on Balanced | Texture memory | Download |
|---|---|---|---|
| 2. Baked light | +2 to +3% where it shows | +8 to +12 MB | +0.47 MB |
| 3. Skies | +1 to +2% | about +5 MB | +0.80 MB, evening +0.26 MB |
| 4. Colour grading | 0 to +4%, usually +1 to +2% | under 0.1 MB | none |
| 5. KTX2 | −4 to −13% | −20 MB | +0.48 MB (mostly the decoder), woods +0.07 MB |

In OYO Garden, the view nearest the limit, steps 2 and 3 together cost +4.9%, steps 2 to 4 +5.3%, and all of them −2.6% (control −0.3%). A second, noisier run gave up to +12% for steps 2 to 4 there, while the unchanged version itself moved by up to 18% between views; it is not used above.

### 2. Baked light round OYO Garden and the Main Gate

![](step-2-baked-light.webp)

- `node scripts/bake-light.mjs` reads the map and the building shapes from the game's own code, bakes in Blender (2 minutes 20 seconds) and writes one 1K picture per place. Run it again after moving a building.
- Walls and their parts have a second UV set (`light`). The ground uses its place on the map.
- Direct sun is left out, so the moving shadow is the only sun shadow. The old painted shade along walls switches off where the bake covers it. The bounced sunlight fades out in the evening, when the sun stands elsewhere.
- It is the subtlest step: look under balconies, at the foot of walls and under trees.

### 3. Photographed skies

![](step-3-skies.webp)

- Day: Autumn Park. Evening: Belfast Sunset. Both 1K from Poly Haven, CC0.
- `assets/blender/skies.py` turns each to our sun. The day photo's sun is 34° up and ours 30°. It also takes the sun disc out, so the sun does not light things twice.
- I lowered the colour strength of the day sky, because it turned shaded grass teal.
- Low keeps the old light panels and downloads nothing.

### 4. Colour grading

![](step-4-grading.webp)

- Three 16 x 16 x 16 tables, made in code (`world/grading.ts`). On Balanced and Low they work inside the normal shaders, with no extra pass; High uses the same table in its effects.
- Day is slightly less green, the evening a little cooler in its shadows, the woods greyer and colder.

### 5. KTX2

![](step-5-ktx2.webp)

- Converted: grass, dry grass, concrete, pavers, woods leaves, far trees.
- Kept as WebP: every normal map (blocky when small, 3 to 7 times the download when good), plaster (faint yellow specks, 1.7 times the download), bark (2.2 times) and the small ridge picture.
- The decoder is our own copy in `public/basis/`. With the decoder, the baked light and the skies all blocked, the game still showed the WebP pictures and the old lighting.

## Still wrong

- The baked light covers two places only, and changes little in full sun.
- The Main Gate model itself gets no baked light, only the ground and the buildings round it.
- Ledges and canopies from `LandmarkDetails.tsx` cast no baked shade.
- Grass blades and players do not darken under trees in the baked areas.
- The sky you see is still the painted one, so reflections in glass show another sky and a line of autumn trees that is not on campus.
- Shaded grass is still a little blue-green.
- Leaves, people and the plain far buildings still look stylised. Light cannot fix that; better models would.
- The evening was timed at four views only. Low was looked at, but not timed. No phone was tested.

## Moving to WebGPU: what would need changing

Not started. WebGPU in three.js does not accept GLSL shaders or `onBeforeCompile`, so each of these would be rewritten in its node language (TSL). Small is under half a day for a person, medium about a day, large two days or more; these are guesses.

| File in `apps/web/src/` | Why | Work |
|---|---|---|
| `App.tsx` | create the new renderer, wait for it to start, keep WebGL as the fallback | medium |
| `world/groundMaterial.ts` | whole ground shader | large |
| `world/plaster.ts` | wall shader: joints, streaks | large |
| `world/KitBlocks.tsx` | part shader; draw range is changed for the shadow pass | large |
| `world/bakedLight.ts` | changes how indirect light is added | medium |
| `world/grading.ts` | edits three.js shader pieces; would become a final node | medium |
| `world/Effects.tsx` | `postprocessing` and N8AO are WebGL only; replace every effect | large |
| `world/Lighting.tsx` | patched sky shader; three.js has a node version to start from | medium |
| `world/Foliage.tsx`, `world/Scatter.tsx` | wind; Foliage also changes its count for shadows | medium each |
| `world/Ground.tsx` | kerb shader | small |
| `world/Landmarks.tsx` | only uses the baked light | small |
| `world/textures.ts` | KTX2 support check | small |
| `woods/leaves.ts` | leaves, wind, fading | large |
| `woods/air.ts`, `woods/Terrain.tsx`, `woods/Air.tsx`, `woods/Far.tsx` | mist, ground, stream, fog sheets, sky, hills | large together |
| `woods/Lanterns.tsx`, `game/Relics.tsx` | small shaders | small each |

Stars from drei would also need replacing, and three.js, React Three Fiber and drei must all support the same version. Every view would then need checking again on both renderers.
