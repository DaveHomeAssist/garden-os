# Oaklyn World Plan

Status: PROPOSED layout, DECIDED hometown. Written 2026-12-06 against `main`
at `1217759` (S4 merged). Sections 3, 4, 5, 6 and 7 refreshed 2026-12-20
against `main` at `79e0ade` (seamless walking slice 1 is on main behind
`?seamless=1`, and the Village houses moved in #136).

Labels: DECIDED = Dave's call. BUILT = in the game today. PROPOSED = this plan,
not decided. CHECKED = read from a named source on 2026-12-06.

The world map as built (zones, exits, gates, seamless seam) is described in
[world-map.md](world-map.md).

## 1. Decision

- DECIDED (Dave, 2026-12-06): the game is set in **Oaklyn, New Jersey**, not
  Philadelphia. Story text anchors to Oaklyn.
- DECIDED (Dave, 2026-12-06): the world also reaches the other way, toward the
  school and downtown Collingswood, for more variety.
- Kept on purpose: the Phillies. Oaklyn is South Jersey, one bridge from the
  ballpark, and Onion Man's baseball voice is part of his character
  (`docs/VOICE_BIBLE.md`). Only place references change.

## 2. The real map

Distances and bearings are straight lines from the Oaklyn borough coordinate
(39.9023 N, 75.0806 W, Wikipedia). Map data for the Village street trace:
© OpenStreetMap contributors (ODbL).

| Place | Coordinate (CHECKED) | From Oaklyn centre | Game use |
|---|---|---|---|
| Oaklyn Public School, 136 Kendall Blvd (pre-K to 5) | 39.9024 N, 75.0814 W (address geocode) | 75 m, about due west: the middle of the borough | New area: School Garden (PROPOSED) |
| Oaklyn Veterans Memorial Park, Manor Ave, on Newton Creek | 39.9048 N, 75.0886 W | 740 m, west-northwest | Forest Edge (PROPOSED) |
| Newton Lake Park, Oaklyn / Collingswood / Haddon Twp line | 39.9043 N, 75.0649 W | 1.36 km, east | Meadow lawns, Riverside water (PROPOSED) |
| Knight Park, main entrance at Park Ave and Collings Ave, across from Collingswood High School | 39.9153 N, 75.0723 W | 1.6 km, north-northeast | Festival Grounds (PROPOSED) |
| Downtown Collingswood: Haddon Ave from Madison Ave to Homestead Ave, PATCO station, Saturday farmers market | PATCO: 39.9136 N, 75.0647 W | 1.85 km, northeast | New area: Haddon Avenue; Market Square at its east end (PROPOSED) |

Two schools fit "the school":

- **Oaklyn Public School** (default here) is Oaklyn's own school and sits at
  the centre of the borough, so most Oaklyn blocks pass it on the way to
  Collingswood.
- **Collingswood High School** is where Oaklyn students go for grades 6 to 12
  (sending and receiving district). It faces Knight Park, so it already sits
  beside the proposed Festival Grounds. It could be a landmark there with no
  extra area.

Sources: Oaklyn and the Oaklyn Public School District on Wikipedia; school
geocode from HometownLocator; Knight Park entrance from Waymarking; Newton Lake
Park from TopoZone; Collingswood station on Wikipedia; Haddon Avenue district
extent from the American Planning Association "Great Places" listing.

## 3. Game scale and axes

- The Village stays the frame origin (`specs/WORLD_MAP.json` `world` block):
  metres, +x right, +z toward the viewer, no rotation.
- Directions in game space are coordinates only, as
  `story-mode/docs/seamless-walking.md` asks. `WORLD_MAP.json` names the Village
  exits at z = -4.5 "south" (Market Square, Festival Grounds); this plan does not
  rename them. Real-world bearings in section 2 stay in compass words. In game
  space the School Garden, Haddon Avenue, Festival Grounds and Market Square lie
  toward -z, Forest Edge and The Greenhouse toward -x, and Meadow and Riverside
  toward +x (BUILT: the Meadow seam at x = 41).
- PROPOSED compression: about 1:20. Real order and bearings are kept; real
  distances are not. Downtown Collingswood is 1.85 km away in life and about
  80 m (43 s at walk speed) in the game.
- Real street names stay out of the walkable streets (the Village keeps its
  fictional names). Real place names appear in story text and area cards.

## 4. Proposed area layout

World rects are zone bounds plus the chunk offset. Every rect and seam below
was checked against the rules in `story-mode/src/scene/world/world-layout.js`
(no overlap, 0.5 m grid, seams on shared edges, corridor inside both edges).

| Area | Zone id | Real anchor | Offset (x, z) | World rect x / z | Gate (BUILT unless new) |
|---|---|---|---|---|---|
| The Village | `village` | Oaklyn residential street (BUILT trace) | origin | -50..41 / -29..41 | Open |
| Sun-drenched Meadow | `meadow` | Newton Lake Park lawns | (51, -1) BUILT | 41..61 / -11..9 | Foraging 2 |
| Riverside | `riverside` | Newton Lake shore | (69, -1) | 61..77 / -13..11 | Quest `gus_river_path` |
| Forest Edge | `forest_edge` | Veterans Memorial Park on Newton Creek | (-60, 8) | -70..-50 / -2..18 | Gus at Friend (50) |
| The Greenhouse | `greenhouse` | No real anchor (open question) | (-60, -10) | -66..-54 / -18..-2 | Crafting 5 |
| School Garden | `schoolyard` NEW, PROPOSED | Oaklyn Public School grounds (default school) | (-18, -37) | -28..-8 / -45..-29 | PROPOSED: gate rule to be written; not open until it exists |
| Haddon Avenue | `haddon_avenue` NEW, PROPOSED | Downtown Collingswood main street | (2, -51) | -22..26 / -57..-45 | PROPOSED: gate rule to be written; not open until it exists |
| Festival Grounds | `festival_grounds` | Knight Park | (-4, -69) | -16..8 / -81..-57 | A festival is running |
| Market Square | `market_square` | Collingswood farmers market by PATCO | (34, -51) | 26..42 / -57..-45 | Social 2 |

New zone bounds (PROPOSED): `schoolyard` x -10..10, z -8..8;
`haddon_avenue` x -24..24, z -6..6.

### Seams and walk times

Walk times are straight lines from the Village spawn (-18.46, 14.18) at
1.85 m/s.

| Seam | Line | Corridor | From spawn |
|---|---|---|---|
| `village_meadow` (BUILT) | x = 41 | z -5..3 | 61 m, 33 s |
| `meadow_riverside` | x = 61 | z -5..3 | 81 m, 44 s |
| `village_forest_edge` | x = -50 | z 5.5..10.5 | 32 m, 17 s |
| `forest_edge_greenhouse` | z = -2 | x -63..-57 | 45 m, 24 s |
| `village_schoolyard` | z = -29 | x -20.5..-15.5 | 43 m, 23 s |
| `schoolyard_haddon_avenue` | z = -45 | x -20.5..-15.5 | 59 m, 32 s |
| `haddon_avenue_festival_grounds` | z = -57 | x -8..0 | 73 m, 39 s |
| `haddon_avenue_market_square` | x = 26 | z -54..-48 | 79 m, 43 s |

Village edits each seam needs (PROPOSED, check against building footprints
before building):

- Toward -z (z = -29): extend Bramble Lane from its north end (-18.08, -5.99)
  to the edge, between `house_np_4` (-9.59, -16.41) and the shop building
  (-28.81, -6.08). Checked on `79e0ade`: after #136 no placement sits in that
  corridor (Maya's house is at (-9.5, -3.0), Lila's cottage at (-21.5, 2.5)).
- Toward -x (x = -50): run Creekside Way from (-46.12, 8.16) to the edge. No
  placement sits in that corridor on `79e0ade`.
- Toward +x (x = 41): Clover Street already ends at (37.18, -0.82), beside the
  BUILT Meadow seam.

### Proposed `world` block

Not applied. This is the shape the block takes when the layout is approved;
the two new zones need `zones.*` entries first.

```json
{
  "version": 1,
  "chunks": {
    "meadow": { "offset": { "x": 51, "z": -1 } },
    "riverside": { "offset": { "x": 69, "z": -1 } },
    "forest_edge": { "offset": { "x": -60, "z": 8 } },
    "greenhouse": { "offset": { "x": -60, "z": -10 } },
    "schoolyard": { "offset": { "x": -18, "z": -37 } },
    "haddon_avenue": { "offset": { "x": 2, "z": -51 } },
    "festival_grounds": { "offset": { "x": -4, "z": -69 } },
    "market_square": { "offset": { "x": 34, "z": -51 } }
  },
  "seams": [
    { "id": "village_meadow", "from": "village", "to": "meadow", "axis": "x", "at": 41, "center": -1, "width": 8, "gateZone": "meadow" },
    { "id": "meadow_riverside", "from": "meadow", "to": "riverside", "axis": "x", "at": 61, "center": -1, "width": 8, "gateZone": "riverside" },
    { "id": "village_forest_edge", "from": "village", "to": "forest_edge", "axis": "x", "at": -50, "center": 8, "width": 5, "gateZone": "forest_edge" },
    { "id": "forest_edge_greenhouse", "from": "forest_edge", "to": "greenhouse", "axis": "z", "at": -2, "center": -60, "width": 6, "gateZone": "greenhouse" },
    { "id": "village_schoolyard", "from": "village", "to": "schoolyard", "axis": "z", "at": -29, "center": -18, "width": 5, "gateZone": "schoolyard" },
    { "id": "schoolyard_haddon_avenue", "from": "schoolyard", "to": "haddon_avenue", "axis": "z", "at": -45, "center": -18, "width": 5, "gateZone": "haddon_avenue" },
    { "id": "haddon_avenue_festival_grounds", "from": "haddon_avenue", "to": "festival_grounds", "axis": "z", "at": -57, "center": -4, "width": 8, "gateZone": "festival_grounds" },
    { "id": "haddon_avenue_market_square", "from": "haddon_avenue", "to": "market_square", "axis": "x", "at": 26, "center": -51, "width": 6, "gateZone": "market_square" }
  ]
}
```

## 5. The two new areas

### School Garden (`schoolyard`)

- What it is: the schoolyard garden beds and fence line at Oaklyn Public
  School. Kid-sized raised beds, a rain barrel, a bulletin board.
- What players do: teaching quests (show a class how a crop scores), seed
  donations, a spring planting day. It is the natural home for the planned
  Tutorial Island lesson if that stays a place rather than a mode (open
  question 1).
- Gate (PROPOSED): undecided. Before any Village gate or seam points here, the
  zone needs a real gate in `specs/WORLD_MAP.json` that `evaluateZoneAccess`
  (`story-mode/src/scene/zone-manager.js`) can read. A zone with no gate reads
  as allowed, and the Village gate signs (`village-signs.js` `gateSignLines`)
  would then show it as open.
- It must not put a new requirement in front of Market Square or Festival
  Grounds, which keep their own gates.

### Haddon Avenue (`haddon_avenue`)

- What it is: a short main street of storefront facades, street trees,
  benches and the clock. One walkable street, no interiors.
- What players do: pass through to the Market and Knight Park, read shop
  windows for event hints, meet neighbours on errands. The Saturday farmers
  market is Market Square at its east end.
- Gate (PROPOSED): undecided. Before any Village gate or seam points here, the
  zone needs a real gate in `specs/WORLD_MAP.json` that `evaluateZoneAccess`
  (`story-mode/src/scene/zone-manager.js`) can read. A zone with no gate reads
  as allowed, and the Village gate signs (`village-signs.js` `gateSignLines`)
  would then show it as open.

## 6. Phone budgets

Source: `story-mode/tests/scene-budget.json` at `main` `79e0ade`, low tier,
390 x 844, tolerance 3 calls.

| Budget | Ceiling | Today on `79e0ade` |
|---|---|---|
| One scene (`ceiling`) | 120 draw calls, 100,000 triangles | Village 62 calls, 54,158 triangles |
| Seamless frame, Village plus streamed chunks (`frameCeiling`, measured as `frameScenes`) | 150 draw calls, 120,000 triangles | `village_meadow` 21 calls, 44,578 triangles |
| Largest built chunk alone | 120 calls | Forest Edge 42 calls, 1,218 triangles |

Room left, counted the worst way (every draw call added, no culling):

| Frame | Sum today | Room for the new chunk |
|---|---|---|
| Village plus School Garden | 62 | 58 calls under the 120 scene figure, 88 under the 150 frame ceiling |
| Village plus Forest Edge plus School Garden (both stream in from points such as (-30, -10), within the 24 m `LOAD_RADIUS` of both) | 104 | 46 calls under the 150 frame ceiling |

Targets (PROPOSED): School Garden 30 calls or fewer, Haddon Avenue 45 calls or
fewer, triangles under 10,000 each. Both are built on the town props kit
(`buildTownDressing` with `bake: true`, one opaque and one glass mesh). Each
seamless pose gets its own `frameScenes` entry, the way `village_meadow` did.

Open for Dave or Scaler: the repo now judges seamless frames against the 150
frame ceiling, while the build-order notes agreed on the 120 phone ceiling. The
targets above fit under both.

Architecture flag: slice 1 streams only chunks whose seam starts at the Village
(`getSeamlessChunks` in `story-mode/src/scene/world/world-streamer.js` keeps
seams with `from: "village"`). School Garden and Forest Edge would stream as
they stand. Haddon Avenue, Festival Grounds, Market Square, Riverside and The
Greenhouse sit behind another chunk, so they stay fade travel until the
streamer follows a chain of seams and the budget gate measures the frames along
it.

## 7. Build order (PROPOSED, after Dave's yes)

Checked against `main` `79e0ade`. Seamless walking slice 1 is on `main` behind
`?seamless=1` (#138), so the streamer these areas depend on exists. Fade travel
stays the fallback.

Prerequisites, agreed with Scaler:

1. Seams in the world block. Each new seam gets an entry in the `world` block of
   `specs/WORLD_MAP.json` and must pass `world-layout.test.js` against the real
   Village edges. The Village west edge is about 31.5 m from spawn, so a walk to
   x = -50 is about 17 s.
2. Budget baselines. Each new area gets a baseline in
   `story-mode/tests/scene-budget.json`, joins `chunkScenes`, and each seamless
   pose joins `frameScenes` (section 6).
3. Real gate rules. `schoolyard` and `haddon_avenue` get gates in
   `specs/WORLD_MAP.json` that `evaluateZoneAccess` reads, before any gate, seam
   or sign points at them, with a test that a zone with no gate is not shown as
   open.

Then:

4. Add both zones to `specs/WORLD_MAP.json` `zones` with bounds, gate,
   connections and exit points. Update the Village exitPoints and connections
   assertion in `world-layout.test.js`. Regenerate the authority tables
   (`story-mode/scripts/generate-authority-tables.mjs`). Keep zone ids additive
   in saves.
5. Build both scenes as fade-travel zones on the town props kit and record
   their baselines.
6. Add the School Garden and Forest Edge offsets and seams from section 4 and
   the two Village street extensions. These stream with slice 1 as it stands.
7. Teach the streamer to follow a chain of seams and measure those frames, then
   add the Haddon Avenue, Festival Grounds and Market Square seams.

## 8. Story text

### Changed in this PR

| Where | Was | Now |
|---|---|---|
| `story-mode/src/ui/chapter-text.js` (chapter 2 intro) | Broad Street feels close. | The ballpark is one bridge away. |
| `story-mode/src/audio/music-engine.js` (summer track) | South Philly Sun | Oaklyn Sun |
| `story-mode/index.html` (share card) | South Philly backyard scene | Oaklyn, New Jersey backyard scene |
| `specs/DIALOGUE_ENGINE.json` (11 lines) | Ninth Street; Philadelphia backyard; the city; October in Philadelphia; October in South Philly | Newton Avenue; Oaklyn backyard; South Jersey, the borough, the block; October in Oaklyn |
| `specs/EVENT_DECK.json` S07 | Seed Swap on Passyunk | Seed Swap on Haddon Avenue |
| `specs/EVENT_DECK.json` (wind event) | the alley between the rowhomes | the driveway between the twins |
| `specs/EVENT_DECK.json` (fall warm spell) | Indian summer hits South Philly. | Indian summer hits Oaklyn. |
| `specs/NARRATIVE_SPEC.md` | traffic on Broad Street; Philadelphia October; hum of Broad Street | the White Horse Pike; South Jersey October; hum of the White Horse Pike |
| `specs/UI_SPEC.md`, `specs/PROMPT_CHAIN.md` | Philadelphia / South Philly rowhome backyard | Oaklyn, New Jersey backyard behind a twin house |
| `garden-league-simulator-v4.html` | Same lines as the specs above | Same Oaklyn lines, kept in step |

### Not changed yet (follow ups)

- Art: the yard's flat-roofed rowhouse mass and party wall
  (`story-mode/src/scene/scenery.js`), the title screen's rowhomes
  (`ts-rowhomes` in `story-mode/index.html`) and "Philly grit" in
  `docs/ART_DIRECTION.md`. Oaklyn housing is mostly twins and single homes with
  pitched roofs. Ids such as the `rowhouse` blocker and place cues stay as they
  are so saves and tests do not move.
- Root planner tools (planner, doctor, brand guide and others) still say
  Philadelphia in places. They describe the real garden tools, not the game
  story, and need their own pass.
- Climate: the yard text uses Philadelphia-area frost and heat timing. Oaklyn
  is a few miles away with the same climate, so no numbers change.

## 9. Open questions for Dave

1. Which school: Oaklyn Public School (default) or Collingswood High School by
   Knight Park?
2. Which real block does the Village trace? The plan assumes it sits south or
   west of Kendall Boulevard, so the school lies on the way to Collingswood.
3. Should the School Garden host the Tutorial Island lesson?
4. Should The Greenhouse and Your Garden echo real places, and which?
5. Keep the Phillies lines (default yes)?
