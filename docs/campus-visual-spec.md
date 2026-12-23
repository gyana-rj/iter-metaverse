# ITER (Siksha 'O' Anusandhan) Campus — Visual Specification

> **Source pack:** 22 curated reference frames in `refs/selected/` (gitignored, local-only visual references; never bundled into `apps/web/public/`).
> **Video sources:**
> - **VLOG1** (~9m59s, `598.68s`, 720p60): `vidssave.com ITER(SOA)Campus Tour 2025 _ Students' Real student experience...`
> - **VLOG2** (~15m09s, `908.50s`, 720p24): `Let's Explore My College _ ITER ,SOA Vlog...`
>
> **Coordinate & height baseline:** Cross-checked against [scripts/convert-map.ts](../scripts/convert-map.ts) (`LEVEL_HEIGHT = 3.6 m`, `SCALE = 0.6`), [packages/shared/src/campusLayout.ts](../packages/shared/src/campusLayout.ts), [packages/shared/data/iter-campus.geojson](../packages/shared/data/iter-campus.geojson), and existing Three.js renderers in [apps/web/src/world/Buildings.tsx](../apps/web/src/world/Buildings.tsx), [Ground.tsx](../apps/web/src/world/Ground.tsx), and [Landmarks.tsx](../apps/web/src/world/Landmarks.tsx).
>
> **Color note:** Hex palettes below are neutral **PBR albedo** values (`MeshStandardMaterial`) interpreted from the curated daylight/evening frames with overcast sky cast compensated so Three.js lighting doesn't double-tint them blue.

---

## 1. Building-by-Building Architectural Table

| Building (`campusLayout.ts` Label / ID) | `convert-map.ts` / GeoJSON Levels (`height`) | Observed Real Levels (Recommended) | Primary Wall Plaster | Accent / Trim / Pillars | Window Glass Tint | Roof / Parapet | Railings & Metalwork | Signature Structural Details | Visible Signage (Text · Board · Placement) | Reference Frames |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **ADMIN BLOCK** (`way/1043463349`) | `3` (OSM `building:levels=3`, `10.8 m`) | **3–4** (G + 2 main + penthouse parapet; keep `3`–`4` at `3.8 m`/floor) | Warm off-white / ivory `#ece8df` | Curved **maroon/terracotta fascia** `#7f4648`, white cylindrical portico columns `#f0ede6`, light-blue reveals `#9dbcd6` | Deep navy-black grid glass `#1e2f44` with crisp white mullions `#eef1f4` | Flat parapet `#e2dfd8`, dark-grey roof AC banks `#5d646e` | Stainless tubular lobby rail `#c5cbd1`; cyan-blue & white curved entrance curbs | Sweeping double-height curved drop-off portico on slender round pillars; tall recessed **two-bay vertical grid glazing** flanking solid white spandrel blocks with twin small punched windows; dark granite entry steps (`#2f353d`); rooftop HVAC/water banks. | `ADMINISTRATIVE BLOCK` — raised white 3D letters on maroon curved fascia above portico. Interior blue wall plaque: white `B` (`#1d5fb8`). Exterior standing blue pylon: `SIKSHA 'O' ANUSANDHAN \| ADMINISTRATIVE BLOCK` (`#1764c0` w/ white text). | `01_admin_block_wing.jpg`, `02_admin_block_entrance.jpg` |
| **A-BLOCK** (`way/1043463346`) | `4` (no OSM tag; `14.4 m`) | **3–4** (visually continuous courtyard height with Admin Block; keep `4` only if matching rear wing) | Cream-white plaster `#ebe7de` | Flat white pilasters & horizontal string bands `#f3f1ec` | Dark navy-blue grid `#1d3147` | Flat white parapet `#dfd9cd` | Same blue-white painted roadside curbs; stainless ramps | Seen adjoining/framing the Admin Block courtyard: rectilinear bays with tall double-height mullioned stair/lobby glass, side split-AC outdoor units mounted low on wall, red potted palms along curb. *(Note: front street facade not directly framed in these two vlogs.)* | No separate exterior `A-BLOCK` board visible in the curated clips (Admin signage dominates the courtyard). | `01_admin_block_wing.jpg` |
| **DATA SCIENCE** (`way/1523427652` — *Centre for Data Science*) | `4` (no OSM tag; `14.4 m`) | **2** (**major mismatch!** Low entrance pavilion ~`7.2–8 m` in front of Auditorium) | Bright crisp white `#f0f0ec` | Warm cream porte-cochère frame `#e4dfd2`, white square piers, chamfered upper corner bay | **Green-teal reflective** upper ribbon windows `#3b8b87` w/ white mullions on ground bay | Flat parapet `#e2e1dc` | Light stainless entrance rail `#c8cdd2` | Distinctive **2-story projecting entrance pavilion** with angled/beveled upper glass observation bay overlooking the Futsal plaza, plus an open cream drive-through porte-cochère connecting toward Bansuri Guru Auditorium. | `CENTRE FOR DATA SCIENCE` — compact **royal-blue rectangular sign** (`#1c62b5`) with white lettering mounted centered under the upper glass ribbon bay above the ground door. | `03_data_science_and_auditorium.jpg` |
| **BANSURI GURU AUDITORIUM** (`way/1043464922`) | `4` (OSM `building:levels=4`, `14.4 m`) | **4** (tall monumental volume; ~`16–18 m` matches 4 double-height levels) | **Terracotta-maroon textured panel/brick** `#6d3c41` + bright white lower portico `#eef0ee` | **Slate-grey vertical core** `#455464`; white grid block-glass side window frame | **Bright cyan-blue reflective curtain wall** `#1b94c4` (tall multi-floor vertical bay) | Flat dark coping `#3a4149` | **Dark charcoal vertical metal louvers** (`#2f3640`) wrapping the upper overhanging facade; stainless exterior ramp rails | Strongest color-contrast landmark on campus! Features (a) a tall **cyan-blue vertical curtain wall** embedded in maroon cladding, (b) a **deep vertical-fin black/charcoal brise-soleil screen** cantilevered over a bright white ground lobby & glass doors, and (c) dark-grey vertical stair core. *(Interior: warm wood/orange piers, blue-yellow geometric acoustic wall panels, dark charcoal seating.)* | Temporary white standee signage at entrance during events; no permanent large rooftop/facade sign visible from the Futsal angle. | `03_data_science_and_auditorium.jpg`, `04_auditorium_louvers.jpg` |
| **C-BLOCK** (`way/1043464921`) | `4` in `convert-map.ts`, **BUT OSM overrides to `3` (`10.8 m`)** | **4** (G + 3 clearly visible!) | Warm ivory / soft beige plaster `#e6e2d6` | Signature **periwinkle-lavender-mauve fascia band + upper tie beam** `#8c8db4`; tall slender white cylindrical columns `#f0eee8` | Dark charcoal-black tinted sliding glass `#1f2630` w/ dark frames | Flat cream parapet `#ddd8cb`, dark rooftop water tanks | Minimal dark steel corner trim; blue-glazed main lobby doors | Long academic wing facing the Futsal turf! Iconic **double horizontal lavender-mauve bands** (one deep portico fascia, one floating upper bridge-beam) tied by tall white round columns. Recessed ground lobby framed in black granite (`#22262b`) flanked by blue glass walls. | `ACADEMIC BLOCK` — raised white 3D letters centered on the lavender-mauve portico fascia. Inner entrance transom sign: **royal-blue board** (`#1e4d92`) reading `COMPUTER SCIENCE & ENGINEERING` in white. | `05_futsal_turf_courtyard.jpg`, `06_c_block_academic_front.jpg` |
| **S-BLOCK** (`way/1523416738` — *Sports Complex*) | `3` (no OSM tag; `10.8 m`) | **6 total (G stilt parking + 5 upper window rows; ~`19.5–21.6 m`)** — **major mismatch!** | Warm light cream / pale butter-beige plaster `#e4e0ce` | Subtle recessed horizontal plaster panel bands `#cfcbb8`, grey exposed vertical drain/utility pipe chases `#7d8a96` | Cool **sky-blue/grey tinted sliding glass** `#5f85a6` in silver aluminum frames `#aeb5bc` | Flat parapet `#d8d4c4` | Yellow wire-mesh scooter shed adjacent (`#c8a632`); red-edged paver ramp; painted **blue-grey & yellow ramp dado** (`#4a5c6c` / `#d9b53b`) inside parking bay | **Open semi-sunken / ground-floor stilt parking podium** with wide rectangular openings & concrete ramp, **5 stacked upper window stories** (top-hinged awning vents on stairwells), perforated metal screen panels on upper mezzanine, and a long row of split-AC condenser units hugging the ground plinth. *(Interior badminton court has mustard-yellow `#d9a426` / olive-green `#a6ad5a` walls.)* | No large exterior facade sign visible on the parking/courtyard sides. | `07_sports_complex_parking.jpg`, `08_sports_complex_exterior.jpg` |
| **CENTRAL LIBRARY** (`way/1327180956`) | `5` (OSM `building:levels=5`, `18.0 m`) | **5** (monumental ~`18–20 m`, recessed double-height portal) | **Horizontally grooved off-white / cool pearl stone cladding** `#e4e5e8` (NOT warm beige!) | Recessed dark-grey soffit `#6e747c`, crisp vertical masonry piers, **royal-blue rear plinth** `#1146a8` | Front portal: pale blue-green spider-fitted clear glass `#92b5c4`. **Rear mirror wall:** deep reflective **teal-blue curtain glass** `#14486b` w/ black mullions | High flat white parapet `#dcdde0` | Wide light-grey stone front **sitting steps** (`#9c9b99`); white horizontal tubular balcony rails on courtyard wing; stainless handrails | Monumental stepped atrium entry flanked by tall angled/flared grooved-stone masonry wings, huge **wide front hangout steps**, raised concrete corner palm planter, frameless double-height spider-glass lobby. **Rear side:** full-height **dark reflective mirror glass wall** students use for dance practice, resting on a vivid royal-blue painted curb base. Adjacent **courtyard wing** connects via a tall **blue glass elevator/stair tower** framed in royal-blue trim (`#1e70b8`). | `CENTRAL LIBRARY` — **royal-blue horizontal bar sign** (`#1b5ca8`) with crisp white uppercase text mounted centered above the sliding glass entry doors. | `09_library_front_steps.jpg`, `10_library_back_mirror.jpg`, `11_library_courtyard_tower.jpg` |
| **E-BLOCK** (`procedural/E-BLOCK`) | `5` (`18.0 m`) | **5** (G open colonnade + 4 upper; projecting bays reach ~`19 m`) | **Two-tone cool light grey-white** `#d9dce3` (NOT beige!) | **Cool slate-lavender vertical pilasters & stair cores** `#8d94ad`; crisp protruding **white box window surrounds** `#f0f2f5`; **teal-blue corrugated roof canopy** (`#1b78a8`) on projecting rear gallery bay | Front/side stair & corridor bays: dark smoked bronze-charcoal `#2e3138`. Rear garden-facing academic bays: cool **blue-green reflective glass** `#4d7d96` | Flat grey parapet `#bfc4cf`, rooftop AC/vent units | **Black tubular steel railings** (`#262b33`) on skybridge & cantilevered balconies; stainless steel horizontal rails (`#bfc5cc`) at E-Gallery ground terrace; **dark charcoal granite entrance stairs** (`#2c3038`) | Massive signature academic block: (a) open **ground-floor colonnade & steps (E-Gallery)** with alternating ochre (`#b88844`) & terracotta (`#a8643c`) tile step risers at evening entrance, (b) dramatic cantilevered white corner balconies, (c) **dark granite exterior stair bank**, (d) projecting rear **brise-soleil double-height vertical fin screen** topped by a **teal-blue overhanging canopy**, and (e) an upper-floor **curved/straight open-air skybridge connector** (cream floor tiles `#e7e4db` w/ **maroon center square stepping tiles** `#874b4e`) linking to the adjacent block. | Small royal-blue vertical directory plaque (`#1661b8`) beside front stair landing + maroon-red horizontal entrance banner (`#8f3848`) at side colonnade. | `13_eblock_facade_gallery.jpg`, `14_eblock_evening_gallery.jpg`, `15_eblock_skybridge.jpg`, `16_eblock_bridge_court_view.jpg`, `18_oyo_garden_eblock_rear.jpg` |
| **CAFETERIA** (`way/1043464923` — *ITER Cafeteria*) | **`1` (no OSM tag; `3.6 m` — CRITICAL ERROR!)** | **5** (~`18–20 m`, matches tall white tower flanking Back Gate!) | Bright cool-white **grooved architectural paneling & large grid seam tiles** `#eceff2` | Horizontal thin **cantilevered concrete ledge fins** `#f4f5f6` stepping along the blank side facade; vertical finely grooved corner pilaster | Recessed aluminum-framed multi-floor windows `#5e6e7d` w/ light frames `#cfd5dc` & interior security bars (ground/upper dining levels) | Flat white parapet `#dce0e4` with small rooftop water/vent housings | White-framed glass entrance doors; **green-framed EV canopy** & **yellow wire-mesh guard barrier** at rear plaza | **5-floor monolithic white tower** looming directly beside the Back Gate! Blank exterior flank uses clean large-format grid seams + staggered cantilevered white ledge fins. Ground-floor entry opens to food court stalls (**Amul Parlour** w/ glowing red 3D sign on rustic brown brick cladding `#6e4e44`; **Juice Centre** w/ red neon; **Halka Phulka** w/ green neon; **Anna's Biryani** exterior banner). Upper floors contain bright **`CANTEEN`** dining halls with **red square Coca-Cola tables & red/beige chairs** and dark grey floor tiles. | Exterior entrance: **royal-blue rectangular plaque** (`#204b8e`) `CAFETERIA` above white glass doors. Ground stall signage: glowing red **`Amul Parlour`**, red neon **`JUICE CENTRE`**, exterior `ANNA'S BIRYANI & RESTAURANT` + `Food & Fun` vertical yellow/black board. | `19_cafeteria_road_buses.jpg`, `20_backgate_ev_scooters.jpg`, `22_cafeteria_sign_entrance.jpg` *(plus `v1_cafeteria`/`v2_cafeteria` stall details)* |
| **D-BLOCK** (`way/1327180010`) | `4` (OSM `building:levels=4`, `14.4 m`) | *Partially seen / background only (~4 floors)* | Cool off-white / pale grey `#dde0e6` (seen across Basketball Court in `16_eblock_bridge_court_view.jpg`, NOT mauve!) | Simple recessed horizontal slab bands | Dark rectangular punched windows `#2e3540` | Flat grey parapet `#c8ccd4` | — | Seen obliquely across the E-Block / Basketball Court plaza in `16_eblock_bridge_court_view.jpg`: rectilinear 4-story cool-grey/white block with regular vertical punched-window rhythm. *(Full front facade not toured in vlogs.)* | Not clearly readable in curated frames. | `16_eblock_bridge_court_view.jpg` *(background)* |
| **F-BLOCK** (`way/1523416740`) & **G-BLOCK** (`way/1523416739`) | `F: 5` (`18 m`), `G: 4` (`14.4 m`) | *Not directly toured (check `v2_backgate_cricket_020` background)* | Cream / pale sandstone plaster `#e8e3d6` *(tentative from distant Cafeteria-road shot)* | Vertical recessed concrete fin grid on upper flank | Dark grey/brown framed sash windows | Flat parapet | — | Only partially glimpsed along the Cafeteria/Back Gate plaza (`G-Block` / nearby block edge). Recommend keeping OSM footprints & refining palette after a dedicated walk-through/photo pass. | Not visible. | *(indirect: `v2_backgate_cricket_020.jpg`)* |
| **BH-1 to BH-10 & LH** | `BH-1..6, 8..10: 4`, `BH-7: 6` (OSM) | **Not shown in either vlog** | *(keep placeholder / override later)* | — | — | — | — | Neither VLOG1 nor VLOG2 tours the Boys Hostels (`BH-1`–`BH-10`) or Ladies Hostels (`LH`). **Do not guess final palettes from these videos.** | — | *None* |

---

## 2. Ground, Roads & Hangout Micro-Details

### 2.1 Roads, Walkways & Curbs
- **Campus asphalt / brushed concrete roads:** Light warm-cool concrete grey **`#b8b2aa`** (dry midday) darkening slightly to `#7b7a78` in shade/evening. Noticeably **lighter and warmer** than dark highway asphalt — most internal campus plazas (Admin courtyard, Futsal apron, E-Block-to-Cafeteria road) read as **poured concrete / pale tarmac slabs with subtle expansion joints**.
- **Red & grey interlocking paver walkways:**
  - Terracotta-red concrete herringbone/rectangular pavers **`#b86f68`** (edges, aprons, walkways flanking blue curbs, ramp borders at S-Block & E-Block).
  - Neutral grey herringbone pavers **`#9d9994`** (S-Block stilt parking court & ramps).
  - Grass-block / perforated turf pavers **`#b4a48d` grid over `#5f8c39` grass** inside **OYO Garden** walkways! (Currently `Ground.tsx` uses flat sandy paver `#c9b496` — switching OYO Garden to a grass-block paver texture will instantly look authentic.)
- **Signature blue-and-white painted curbs:**
  - Alternating blocks roughly **0.5–0.7 m wide** (existing `Ground.tsx` uses `1.2 m`, slightly too long — halving to `0.6–0.75 m` matches real photo rhythm!).
  - Exact colors: bright sky/cerulean blue **`#1878d0`** (fading slightly to `#2474b8`) alternating with crisp off-white **`#f0f2f4`**.
  - Used **everywhere**: road edges, Admin Block curved portico planters, Basketball Court perimeter, S-Block lawn border, AND **circular/octagonal tree planter rings** along the Cafeteria bus road (`19_cafeteria_road_buses.jpg`)!

### 2.2 OYO Garden (Mini Garden / `way/1523416735`)
- **Ground cover:** Bright manicured turf grass **`#5d8d35`** (slightly richer green than current `#7fa650`) crossed by **grass-block paver walkways** rather than plain smooth beige ribbons.
- **Square stone seating platforms + umbrella trees:** Exact match to existing `GARDEN.platforms` idea, refined visually:
  - Raised ~`0.42–0.45 m` square slabs (`~4.0–4.4 m` wide) finished in **pale grey-cream grid stone tiles (`#cfd2d6`)** with dark recessed toe-kick/plinth shadow (`#585c60`), **circular tree cutout** in center hosting a single **low, wide, flat-topped manicured umbrella tree** (canopy `#4c8c2b`, trunk `#5c4636`).
- **Terraced shrubs & brick planters:** Multi-tier sculpted rounded **bright lime-green hedges (`#599e2d`)** bordered by **warm red-clay brick retaining walls (`#a65a42`)**, interspersed with **bougainvillea pink-magenta clusters (`#c84b6b`)**, royal palm trees, and fan palms.
- **Centerpiece memorial / statue pedestal:** Seen right behind the hedged lawn in `18_oyo_garden_eblock_rear.jpg` (far right): a **terracotta-red / sandstone vertical slab arch (`#a65a42`) with a circular cutout emblem window** mounted on a stepped base pedestal.
- **Evening park lamps:** Tall slender **dark charcoal-grey poles (`#3a4149`)** ~`4–4.5 m` high topped with a **modern hollow circular halo/ring LED head** (NOT classic globe lamps!).
- **Blue SOA pylon sign:** The real lawn pylon seen in `v2_eblock_oyo_079.jpg` is a tall **deep royal-blue vertical monolith (`#0e3e8a`)** bearing the **circular SOA University logo badge** (pink-magenta outer ring, lime-green/gold inner emblem) at the top — NOT an "OYO GARDEN" text board! (Keep the optional `OYO GARDEN` floating zone marker/label for gameplay, while making the physical pylon match the university emblem.)
- **Perimeter fencing:** Low **green-painted tubular steel picket fence (`#267c52`)** separating garden lawn from red-paver sidewalk & road.

### 2.3 Futsal Turf (`way/1523416741`)
- **Playing surface:** Alternating light & dark synthetic grass stripes — **`#2f8b46`** and **`#257039`** — with crisp white pitch markings (`#f2f5f2`) and white mini-goal frames/nets.
- **Plinth & perimeter cage:** Raised **low concrete curb wall (`#8f9396`, ~`0.9 m` tall)** with short side **concrete + stainless-railing entry stairs** facing the parking plaza. Tall **galvanized grey steel mesh poles (`#7b848e`)** wrapped at the lower ~`2.2 m` in **bright royal-blue foam safety padding (`#195cc4`)**.
- **Roof truss & net:** **Dark teal/black fine catch-netting** all around + **curved arched open steel truss bows** spanning overhead (no solid roof).
- **Floodlights:** Rectangular multi-LED bank fixtures mounted high on every second steel pole (`#232930` housing, cool-white glow at evening).
- **Visible signage:** Small blue board `"FUTSAL" 5 Versus 5` on corner post facing the car park.

### 2.4 Basketball Court (`way/1523416737`)
- **Surface colors (HUGE update vs. current flat grey `#a8a49b`!):**
  - Inner playing rectangle: **bright mint-teal / turquoise acrylic (`#4ec29b`–`#58c4a0`)**.
  - Outer apron & center circle / painted keys: **coral-terracotta / dusty salmon-red (`#c85c5c`–`#d46b68`)**.
  - Markings: crisp white lines (`#f4f6f7`).
- **Fencing & backdrop:** Tall **dark forest-green chainlink fence + green net backing (`#2a7554`)** wrapping the entire court, rimmed right outside by **blue-and-white painted curbs** and leafy shade trees.
- **Hoops & lighting:** **White curved gooseneck tubular steel poles (`#eef0f2`)** carrying white rectangular backboards with red/orange rims, plus tall twin-head **stadium floodlight masts** (`#8b9298`).

### 2.5 ~50m E-Block → Cafeteria Road, Back Gate, EV Bay & Cricket Ground
- **Bus corridor & SOA College Buses (`19_cafeteria_road_buses.jpg`):**
  - Wide sunlit concrete/asphalt plaza linking E-Block skybridge zone to the Back Gate & 5-floor Cafeteria.
  - Iconic parked **yellow-and-blue `SIKSHA 'O' ANUSANDHAN` College Buses**: bright mustard-yellow body (`#e0be3c`), royal-blue waist stripe & destination visor (`#1b4c9e`), white uppercase text `SIKSHA 'O' ANUSANDHAN` and `COLLEGE BUS`.
  - Low **circular tree planters** ringed in alternating blue-and-white curb blocks right along the plaza edge.
- **Back Gate (`v2_backgate_cricket_018.jpg`, `19_cafeteria_road_buses.jpg`):**
  - Tall cream-beige concrete **portal arch (`#ddd4be`)** with open **slatted concrete pergola beams overhead**, housing double **cream horizontal-slat steel gates (`#d8d2ba`)** and flanked by perimeter walls topped with **coiled concertina razor wire**.
  - Yellow steel **wire-mesh security/scooter rack** beside the gate post.
- **`driEV` Electric Scooter Stand (`20_backgate_ev_scooters.jpg`):**
  - Flush against the 5-floor Cafeteria's white side wall: **bright green tubular steel shed frame (`#3a943c`)** draped with a **light beige/khaki canvas tarp (`#b8b0a1`)**, green attendant desk, charging bollards, and a neat row of **white-and-green electric scooters** (plus `ANNA'S BIRYANI & RESTAURANT` banner right above on the wall overhang).
- **Cricket Ground (`21_cricket_ground_backgate.jpg`):**
  - Immediately across the parking road from the Cafeteria/EV bay: expansive **sandy terracotta-tan dirt outfield (`#c6a785`–`#cbb598`)** bordered by **black steel-framed chainlink fencing (`#252a30`)**, a line of dense **Areca/bottle palms**, and bright **red Coca-Cola / yellow burger promotional standees** at the fence line. Inside sits a green sight-screen/practice net tarp.

---

## 3. Observed Spatial Corrections vs. `scripts/convert-map.ts`

1. **Critical Floor-Count / Height Mismatches:**
   - **`CAFETERIA` (`way/1043464923`):** Currently `levels: 1` (`3.6 m`) in `convert-map.ts` (missing OSM tag). **Real height is 5 floors (`~18.0 m`).** Set `levels: 5` explicitly in `convert-map.ts` (and stop relying solely on `Number(t['building:levels']) || b.levels` when OSM is wrong).
   - **`S-BLOCK` (`way/1523416738`):** Currently `levels: 3` (`10.8 m`). **Real height is 6 levels total** (ground stilt parking + **5 upper window rows**, `~20–21.6 m`). Change to `levels: 5` or `6` (with ground-floor open stilt parking geometry!).
   - **`C-BLOCK` (`way/1043464921`):** `convert-map.ts` specifies `levels: 4`, **but OSM `building:levels=3` silently overrides it to `3` (`10.8 m`)** on line 173 (`Number(t['building:levels']) || b.levels`). Force `levels: 4` so C-Block rises accurately above the Futsal cage.
   - **`DATA SCIENCE` (`way/1523427652`):** Currently `levels: 4` (`14.4 m`). **Real pavilion shown in `03_data_science_and_auditorium.jpg` is 2 floors (`~7.2 m`)** tucked right in front of the taller Auditorium. Override to `levels: 2`.
2. **Color-Style Mismatches (`Building['style']` in `convert-map.ts`):**
   - **`E-BLOCK`:** Currently `'beige'` (`#e3d3b3`). Real building is **cool light grey-white with slate-lavender pilasters** — add a `'coolGrey'` style (or re-palette).
   - **`CENTRAL LIBRARY`:** Currently `'beige'`. Real building is **horizontally grooved cool pearl-white stone cladding** with a **royal-blue-trimmed rear mirror glass curtain wall**.
   - **`C-BLOCK`:** Currently `'white'` uniform walls. Real building needs **periwinkle-lavender-mauve horizontal fascia/tie beams (`#8c8db4`)** over warm ivory walls.
   - **`BANSURI GURU AUDITORIUM`:** Currently `'mauve'`. Real exterior is **deep terracotta-maroon (`#6d3c41`) + slate core (`#455464`) + cyan-blue glass (`#1b94c4`) + dark vertical louver screen (`#2f3640`)**.
   - **`CAFETERIA`:** Currently `'mustard'`. Real exterior is **crisp cool white paneled tower (`#eceff2`)**.
   - **`S-BLOCK`:** Currently `'mustard'`. Real exterior is **pale butter-cream (`#e4e0ce`)**; only the *interior* badminton corridor is mustard yellow!
   - **`D-BLOCK`:** Currently `'mauve'`. Glimpsed behind Basketball Court as **cool off-white / pale grey (`#dde0e6`)**.
3. **Missing Architectural Connectors & Landmarks:**
   - **E-Block Skybridge:** Not modeled at all! Add an elevated pedestrian bridge (at ~2nd/3rd floor, white parapet, black tubular steel railings, cream tiles w/ maroon center squares) connecting E-Block northward across the service lane toward **S-Block / adjacent academic block**.
   - **Futsal Courtyard Sightlines:** VLOG2 (`05_futsal_turf_courtyard.jpg`) confirms Futsal sits cleanly **between C-Block (south/west) and Admin Block (north/west)** with **Data Science + Bansuri Guru Auditorium** closing the **east side** — matches OSM adjacency closely! Add curved overhead truss arches & blue lower pole padding so the court reads immediately from afar.
   - **Back Gate, `driEV` EV Scooter Canopy & Cricket Ground:** Missing from `PROCEDURAL` in `convert-map.ts`. Place along the eastern campus edge next to **`CAFETERIA` (`x: ~110..145, z: ~25..50`)**: Back Gate arch on Cafeteria's north-east service road exit, `driEV` green tarp canopy flush on Cafeteria's white side flank, and Cricket Ground across the parking road (outside current `OSM_AREAS`).
   - **OYO Garden Pylon & Statue Arch:** Real blue pylon displays the circular SOA emblem (not `"OYO GARDEN"` text), and the garden features a terracotta-red circular-cutout memorial arch/pedestal plus **halo-ring LED lamp poles**.
   - **SOA College Buses:** Optional instanced prop along the ~50 m E-Block → Cafeteria plaza (`x: ~90..115, z: ~40..65`) adds instant ITER authenticity!
   - **Kerb Rhythm & Basketball Surface:** Shorten kerb instances from `1.2 m` to `0.65–0.75 m` (`#1878d0` / `#f0f2f4`) and repaint Basketball Court from flat grey `#a8a49b` to **mint-teal (`#4ec29b`) + coral-red apron/circle (`#c85c5c`)**.
   - **Side-face / Sign Placement:** `convert-map.ts` puts a dark-navy box sign on every building at `y = 4.7 m`, which obscures real architecture. Match real placement per table above (e.g., `ADMINISTRATIVE BLOCK` on curved maroon fascia, `ACADEMIC BLOCK` on lavender beam, `CENTRAL LIBRARY` small blue bar directly above sliding glass doors, `CAFETERIA` blue bar above ground glass entry).
4. **Areas NOT Shown in These Two Vlogs (Handle via `campus-overrides.geojson` / `?edit=1`):**
   - **Boys Hostels `BH-1` through `BH-10`** (including procedural `BH-3..6, BH-8..10` and OSM `BH-1, BH-2, BH-7`)
   - **Ladies Hostels (`LH`)** (not present in `convert-map.ts` or shown in either vlog)
   - **Main Gate arch & tilted glass clock/pylon tower** (only interior campus roads past the gate are visible in VLOG2; keep existing procedural Main Gate until dedicated gate photos are added)
   - **Full front facades of `D-BLOCK`, `F-BLOCK`, and `G-BLOCK`** (only partial/oblique background glances appear)

---

## 4. Procedural Canvas2D Texture Recipes (60 FPS, Zero Bundled Assets)

All recipes reuse the existing `canvasTexture(w, h, draw)` helper in [apps/web/src/world/labels.ts](../apps/web/src/world/labels.ts) with `RepeatWrapping`, `anisotropy = 4`, and matching `roughnessMap` / `emissiveMap` where needed. Keep total texture memory under ~4 MB!

### Recipe 1: Academic Plaster + Recessed Window Grid (`512×512`, 4×4 bays)
- **Use for:** A-Block, Admin Block wings, C-Block, D-Block, E-Block, S-Block upper floors.
- **Variants:** Pass `{ wall, pilaster, band, glass, frame, sill, grooved }` presets (`coolGrey`, `cream`, `ivory`, `groovedStone` for Central Library).
- **Draw recipe:**
  1. Fill base `wall` plaster; overlay ~1800 subtle `1–3 px` noise flecks at `alpha 0.04` (breaks flat CGI look).
  2. If `grooved` (Central Library): draw staggered horizontal ashlar groove lines every `12 px` (`rgba(0,0,0,0.08)` + `1 px` highlight below).
  3. Draw horizontal slab band (`band`, `8 px` tall) and optional vertical pilaster stripes (`pilaster`) at floor/bay seams.
  4. Per bay (`128×128`): soft recessed box drop shadow (`rgba(30,36,48,0.28)`), outer white/silver frame (`6 px`), dark/blue tinted glass gradient (`glass` top→bottom + diagonal specular band `rgba(220,240,255,0.22)`), center mullion (`3 px`), crisp projecting white sill (`#f2f3f5`, `6 px`).
  5. Generate companion `emissive` texture (black bg, warm `#f0b868` panes randomly on ~60% of bays) for evening mode (`Buildings.tsx` already supports this!).

### Recipe 2: 5-Floor Cafeteria Paneled Facade + Ground Food Stalls (`512×512` wall + `512×128` ground strip)
- **Use for:** `CAFETERIA` (`way/1043464923`) at updated `levels: 5`.
- **Upper tower texture (`512×512`):**
  1. Bright cool-white base `#eceff2`.
  2. Large-format architectural panel grid seams (`128×102 px` cells, `2 px` stroke `#c9cfd6` with `1 px` highlight `#f7f9fa`).
  3. Faint vertical corner groove ribbing strip (`24 px` wide, horizontal `2 px` striations) matching `20_backgate_ev_scooters.jpg`.
  4. Subtle weathering gradient at plinth (`rgba(90,85,78,0.12)` bottom `40 px`).
  5. Pair with real 3D thin cantilevered white ledge fins (`box(w, 0.22, 0.9)`) staggered along the blank flank facing the Back Gate.
- **Ground stall frontage (`512×128`, placed inside ground apron alcove / awning strip):**
  1. Warm brown running-bond brickwork `#6e4e44` (`4 px` pale mortar) for **Amul Parlour**.
  2. Emissive glowing fascia strips: red `#d82b24` (`Amul Parlour`), warm yellow/red (`JUICE CENTRE`), lime-green `#2fc854` (`HALKA PHULKA`).

### Recipe 3: Hostel Balcony Facade (`512×512`, 4×4 stacked bays)
- **Use for:** `BH-1` to `BH-10` (and future `LH`) until real hostel reference photos arrive.
- **Draw recipe:**
  1. Warm weathered plaster base (`#e2dac8` / `#d8c5a0` / `#e8e4dc`), subtle vertical rain-streak alpha noise at top edge below parapet.
  2. Per bay (`128×128`): deep dark recessed balcony cavity (`#3d3c42` top shadow gradient down to `#7a7672`), inner sliding door/window in bottom-back, low plastered parapet wall (`34 px` tall) in matching or accent trim color, thin horizontal metal railing bars (`#2d333b`) across upper gap, projecting slab nose highlight (`#f2efe8`) casting a `6 px` shadow strip onto the bay below.
  3. Optional clothesline/curtain color variation seeded per `(i, j)` in muted cloth tones so hostels look lived-in.

### Recipe 4: Blue-Glass Curtain Wall & Library Mirror Wall (`256×512`)
- **Use for:** Bansuri Guru Auditorium cyan glass bay, Library rear mirror wall, Courtyard elevator tower, Admin tall window bays, Data Science beveled glazing.
- **Draw recipe:**
  1. Vertical sky reflection linear gradient: `#1c8fc2` (top) → `#145c8a` (mid) → `#0d3859` (bottom) (or deeper `#185880` → `#0c2c44` for Library mirror wall).
  2. Soft diagonal cloud/horizon bands (`rgba(205,235,255,0.16)`) + subtle per-pane lightness jitter (`±6%`) so adjacent glass panels reflect slightly differently like real curtain walling.
  3. Crisp dark structural mullions (`#112233`, `4 px`) dividing `cols × rows` (`4×10` Auditorium/tower, `5×4` Library mirror).
  4. Apply with `MeshStandardMaterial({ roughness: 0.14, metalness: 0.45, emissiveIntensity: evening ? 0.55 : 0.06 })`.

### Recipe 5: Campus Signage & Wayfinding Boards (`512×128` / `256×512`)
- **Use for:** Raised 3D-look facade headers, blue SOA directional plaques, `CAFETERIA` / `CENTRAL LIBRARY` bars, `FUTSAL 5v5`, stall signs, and OYO Garden blue emblem pylon.
- **Draw recipe (extending `makeLabel` in `labels.ts`):**
  1. **Directional / Entry bars:** Solid royal-blue `#1a55a8` background, thin `3 px` white inner keyline border (`rgba(255,255,255,0.85)`), 4 corner rivet dots, bold geometric sans uppercase white lettering (`Inter`/`Helvetica`).
  2. **Raised fascia headers (`ADMINISTRATIVE BLOCK`, `ACADEMIC BLOCK`):** Transparent-background canvas with crisp white glyphs and a soft offset drop shadow (`rgba(0,0,0,0.45)`, `dx=3, dy=4`) placed slightly proud (`0.08 m`) of the curved maroon (`#7f4648`) or lavender-mauve (`#8c8db4`) concrete fascia band.
  3. **SOA Blue Pylon (`256×512`):** Deep royal-blue `#0e3e8a` vertical face with a circular top emblem badge (white outer ring, pink-magenta arc `#c4327a`, green/gold inner triangular motif `#4fa83c`) matching `v2_eblock_oyo_079.jpg`.
  4. **Bonus Ground Textures (`256×256`):** Add a **grass-block paver** generator (staggered `#b4a48d` concrete rings/bars over `#5f8c39` turf) specifically for `GARDEN.walkway`, and tighten blue-white kerb block length to `0.7 m` using `#1878d0` / `#f0f2f4`.
