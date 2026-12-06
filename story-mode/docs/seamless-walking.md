# Seamless walking: slice A (enablers)

Nothing in this slice is visible to a player. It is the groundwork so areas can
later stream in beside the Village instead of loading behind a fade. The
flag-gated walk itself (`?seamless=1`) is slice 1.

## World layout data: `specs/WORLD_MAP.json` → `world`
Separate from `zones.*.connections`, the top-level `connections` and `exitPoints`,
which drive fade travel, the pause map and the authority tables (the generator reads
only `zones[*].bedSlots` and `.gate`, so this block never changes generated tables).

- `world.chunks.<zoneId>.offset {x, z}`: metres. World position = the zone's local
  position + offset. No rotation. The Village is the frame origin and has no entry.
- `world.seams[]`: `{ id, from, to, axis: "x"|"z", at, center, width, gateZone }`. The
  seam is the shared edge line `axis = at`, with a walkable corridor of `width`
  centred on `center` along the other axis. `gateZone` names the zone whose
  `zones[id].gate` rules lock it. Grow Light owns lock rules and sign copy, keyed by
  seam `id`; the scene owns gate geometry, blockers and lock visuals.
- Axes: +x right, +z toward the viewer. Use coordinates, never "north/south" (the
  WORLD_MAP "south" edge, z = -8.5, is the top of the screen).
- `src/scene/world/world-layout.js` reads and checks it (`validateWorldLayout`):
  no overlapping rects, seams on shared edges, corridors inside both edges, offsets on
  the 0.5 m grid. `world-layout.test.js` runs it on the real file.

Walk time: straight-line from the Village spawn (-18.46, 14.18) to the Meadow seam
at x = 41 is 61 m, 33 s at the 1.85 m/s walk speed. The nearest point of the Village
east edge is 59.5 m away, so no `offset` or `at` value changes that by more than a
second.

## Per-zone resource trackers
`ZoneManager` creates a `ResourceTracker` for every zone activation and passes it to
the factory as `{ zoneId, tracker }`; leaving the zone frees that tracker only.
`registerAllZones` hands it to each zone. The shared tracker given to the constructor
is still freed on every change for anything tracked in it (nothing in the game does).
Streamed chunks must create their own tracker the same way and must never keep
materials or geometry at module level (a kit is created per zone: `createTownKit()`).

## Town props kit
`buildTownDressing(layout, zoneDef, { kit, bake })` merges every prop into one opaque
mesh and one glass mesh on the kit's two vertex-colour materials. Name plaques stay
separate textured meshes. Same footprints and positions (`town-props.test.js` checks the
boxes). Pass `bake: false` for the old one-mesh-per-part build.

## Scene budget gate
`node tests/scene-budget.mjs` (CI: `scripts/scene-budget-ci.sh` on the self-hosted
runner) renders each zone at 390×844, reads `renderer.info`, and compares with
`tests/scene-budget.json`: a per-scene ceiling for the ~2020 phone at 30 fps (the `low`
tier), a Village + largest chunk frame ceiling, and a ratchet at the measured values.
Counts do not depend on the GPU, so software GL matches a phone. Lower a baseline with
`node tests/scene-budget.mjs --write` in the same change that improves it.

## Seamless crossing flag
A `ZONE_CHANGED` with `payload.seamless === true` (and its authority ack, which carries
it) does not reset the player, re-sync the walk bounds, or re-spawn. Interactables, HUD
and the save still refresh. Slice 1 is the first caller.
