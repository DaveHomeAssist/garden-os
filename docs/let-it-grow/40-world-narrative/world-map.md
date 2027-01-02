# World Map as Built

Status: BUILT. Written 2026-12-22 by Grow Light (queue Q-010) from `main` at
`bea47e1`. Every table below is generated from `specs/WORLD_MAP.json`
(version 1, last updated 2027-01-02) and checked against the code
named in each section. The proposed Oaklyn layout is in
[oaklyn-world-plan.md](oaklyn-world-plan.md); this page describes only what is
in the game today, and marks plan items as PROPOSED where it mentions them.

Privacy: per Dave's Dec 15 rule, real Oaklyn streets and places stay in the
docs. This page names no house numbers.

## 1. Overview

- `specs/WORLD_MAP.json` lists 8 zones. Your Cottage (`cottage_interior`) is a
  ninth playable interior that the file does not list (section 6).
- The Village (`village`) is the hub. Your Garden (`player_plot`) links to it,
  and the Meadow, Forest Edge, Market Square and Festival Grounds open from the
  Village street. Riverside opens from the Meadow, and The Greenhouse from
  Forest Edge.
- By default, travel between zones is fade travel through exit points
  (section 3). Seamless walking, where the Meadow streams in beside the Village,
  is on only with `?seamless=1` (section 5).
- Coordinates are metres in each zone's own local frame. In the world frame the
  Village is the origin, +x right, +z toward the viewer, no rotation
  (`story-mode/src/scene/world/world-layout.js`). The `edge` labels in
  `exitPoints` are data labels; `story-mode/docs/seamless-walking.md` notes that
  the "south" edge is the top of the screen.

## 2. Zones

| Zone | Id | Biome | Hub | Gate | Local bounds | Spawn | Connects to |
|---|---|---|---|---|---|---|---|
| Your Garden | `player_plot` | suburban |  | Open | x -9..9, z -9..9 | (0, 3) | `village` |
| Sun-drenched Meadow | `meadow` | grassland |  | Skill: foraging level 2 | x -10..10, z -10..10 | (-8, 0) | `village`, `riverside` |
| Riverside | `riverside` | wetland |  | Quest: `gus_river_path` completed | x -8..8, z -12..12 | (-6, 0) | `meadow` |
| Forest Edge | `forest_edge` | woodland |  | Reputation: old_gus friend (50) | x -10..10, z -10..10 | (8, 0) | `village`, `greenhouse` |
| The Greenhouse | `greenhouse` | indoor |  | Skill: crafting level 5 | x -6..6, z -8..8 | (0, 6) | `forest_edge` |
| Festival Grounds | `festival_grounds` | festive |  | Event: a festival is running | x -12..12, z -12..12 | (0, 10) | `village` |
| Market Square | `market_square` | urban |  | Skill: social level 2 | x -8..8, z -6..6 | (0, 5) | `village` |
| The Village | `village` | town | yes | Open | x -50..41, z -29..41 | (-18.46, 14.18) | `player_plot`, `meadow`, `forest_edge`, `market_square`, `festival_grounds` |

Solid props come from `zones.<id>.blockers`: one x/z rectangle for each drawn
prop big enough to hide the gardener (stalls, trees, boulders, tables). The
Village takes its footprints from the placement layout instead. A prop added to
or moved in an outer zone scene needs its rectangle updated too;
`story-mode/src/scene/zones/zone-footprints.test.js` fails when they disagree.

Gate rules come from `zones.<id>.gate` and are read by `evaluateZoneAccess`
(`story-mode/src/scene/zone-manager.js`), which builds its gate table from
`WORLD_MAP.json`. A zone with no gate is open.

Gate messages as written in `WORLD_MAP.json`:

- `meadow`: "The meadow trails are overgrown. Practice foraging in the village before navigating them."
- `riverside`: "The path to the river is blocked. Ask around the village for help."
- `forest_edge`: "Gus hasn't told you about this place yet. Build your friendship with him."
- `greenhouse`: "The greenhouse needs repairs. Reach Crafting level 5 to fix it up."
- `festival_grounds`: "The festival grounds are quiet between events. Come back during a festival!"
- `market_square`: "You don't know anyone at the market yet. Build your social skills first."

## 3. Connections and exits (fade travel)

Top-level `connections`:

| From | To | Direction |
|---|---|---|
| `player_plot` | `village` | both ways |
| `village` | `meadow` | both ways |
| `village` | `forest_edge` | both ways |
| `village` | `market_square` | both ways |
| `village` | `festival_grounds` | both ways |
| `meadow` | `riverside` | both ways |
| `forest_edge` | `greenhouse` | both ways |

Exit points. Standing in the trigger of an exit travels to the destination and
places the player at the spawn point. The trigger is derived from the edge and
position: 1.5 m half-width along the edge and 0.5 m half-depth
(`story-mode/src/scene/zones/world-zone-contract.js`).

| Zone | Edge label | Exit position | Destination | Arrival spawn |
|---|---|---|---|---|
| `player_plot` | south | (0, -8.5) | `village` (The Village) | (-14, 11) |
| `meadow` | west | (-9.5, 0) | `village` (The Village) | (-5.5, 5.4) |
| `meadow` | east | (9.5, 0) | `riverside` (Riverside) | (-6, 0) |
| `riverside` | west | (-8.5, 0) | `meadow` (Sun-drenched Meadow) | (8, 0) |
| `forest_edge` | east | (8.5, 0) | `village` (The Village) | (-20, 5.4) |
| `forest_edge` | south | (0, -8.5) | `greenhouse` (The Greenhouse) | (0, 6.5) |
| `greenhouse` | north | (0, 7.5) | `forest_edge` (Forest Edge) | (0, -8) |
| `festival_grounds` | south | (0, -11.5) | `village` (The Village) | (-9, -1.2) |
| `market_square` | north | (0, 5.5) | `village` (The Village) | (-14, -3) |
| `village` | north | (-14, 11.5) | `player_plot` (Your Garden) | (0, 3) |
| `village` | east | (-5.5, 5.4) | `meadow` (Sun-drenched Meadow) | (-8, 0) |
| `village` | west | (-20, 5.4) | `forest_edge` (Forest Edge) | (8, 0) |
| `village` | south | (-14, -4.5) | `market_square` (Market Square) | (0, 6.5) |
| `village` | south | (-9, -4.5) | `festival_grounds` (Festival Grounds) | (0, 10) |

## 4. Gates summary

| Destination | Opens when |
|---|---|
| Your Garden, The Village | Always |
| Sun-drenched Meadow | Foraging level 2 |
| Riverside | Quest `gus_river_path` completed |
| Forest Edge | Old Gus reputation 50 (Friend) |
| The Greenhouse | Crafting level 5 |
| Market Square | Social level 2 |
| Festival Grounds | A festival is running |

The Village street signs show each exit's gate state
(`gateSignLines` in `story-mode/src/scene/village/village-signs.js`).

## 5. Seamless layout: the `world` block

The `world` block is separate from `connections` and `exitPoints`, which drive
fade travel and the pause map. It is read by
`story-mode/src/scene/world/world-layout.js` and checked by
`world-layout.test.js` (no overlapping rects, seams on shared edges, corridors
inside both edges, offsets on the 0.5 m grid).

Chunks built today:

| Zone | Chunk offset | World rect |
|---|---|---|
| `village` | origin (0, 0) | x -50..41, z -29..41 |
| `meadow` | (51, -1) | x 41..61, z -11..9 |

Seams built today:

| Seam | Joins | Line | Walkable corridor | Gate zone |
|---|---|---|---|---|
| `village_meadow` | `village` to `meadow` | x = 41 | z -5..3 (width 8) | `meadow` |

- Only the Village and the Meadow are in the seamless layout today. The other
  zones are reached by fade travel.
- Slice 1 streams only chunks whose seam starts at the Village
  (`getSeamlessChunks` in `story-mode/src/scene/world/world-streamer.js`).
- Straight-line walk from the Village spawn (-18.46, 14.18) to the Meadow seam
  at x = 41 is 61 m, about 33 s at 1.85 m/s
  (`story-mode/docs/seamless-walking.md`).
- Ownership: Grow Light owns lock rules and sign copy, keyed by seam id; the
  scene owns gate geometry, blockers and lock visuals (`WORLD_MAP.json`
  `world._comment`).

## 6. Your Cottage

Your Cottage (`cottage_interior`) is an interior entered from the backyard
porch steps in Your Garden, in both Story and Free Play
(`story-mode/src/ui/zone-travel.js`). It holds the kitchen counter and stove,
keepsake shelf, garden journal desk, wardrobe mirror and Calvin's bed
(`story-mode/src/scene/zones/cottage-interior.js`). It shows on the pause map
but is not a fast-travel stop, and its map card is added in code because
`WORLD_MAP.json` does not list it (`story-mode/src/ui/world-map.js`).

## 7. NPC slots and forage spots in the zone data

NPC slots listed in `WORLD_MAP.json`:

| Zone | NPC | Position | Seasons |
|---|---|---|---|
| `forest_edge` | `old_gus` | (-4, 3) | fall, winter |
| `greenhouse` | `maya` | (3, -4) | winter |
| `festival_grounds` | `old_gus` | (-5, 3) | spring, summer, fall, winter |
| `festival_grounds` | `maya` | (5, 3) | spring, summer, fall, winter |
| `festival_grounds` | `lila` | (0, 6) | spring, summer, fall, winter |
| `market_square` | `lila` | (-3, -2) | spring, summer |

Village neighbours stand at slots from the Village layout instead; when an
NPC's scheduled zone is locked, `npc-presence.js` places them in the Village.

Forage spots:

| Zone | Spots |
|---|---|
| `meadow` | `meadow_herbs`, `meadow_rocks`, `meadow_flowers` |
| `riverside` | `riverside_berries`, `riverside_driftwood`, `riverside_watercress` |
| `forest_edge` | `forest_herbs`, `forest_berries`, `forest_mushrooms` |
| `village` | `neighborhood_mailbox_mint`, `neighborhood_corner_bed`, `neighborhood_curb_stones` |

## 8. Real Oaklyn anchors (from the Oaklyn world plan)

Dave decided on 2026-12-06 that the game is set in Oaklyn, New Jersey. The
plan's real anchors for the built zones are PROPOSED mappings, not labels shown
in the game:

| Zone | Real anchor (PROPOSED in the plan) |
|---|---|
| The Village | Oaklyn residential street (built trace) |
| Sun-drenched Meadow | Newton Lake Park lawns |
| Riverside | Newton Lake shore |
| Forest Edge | Oaklyn Veterans Memorial Park, Manor Ave, on Newton Creek |
| Festival Grounds | Knight Park |
| Market Square | Collingswood farmers market by PATCO |
| The Greenhouse, Your Garden | No real anchor yet (plan open question 4) |

The plan also proposes two new areas, School Garden (`schoolyard`, Oaklyn
Public School) and Haddon Avenue (`haddon_avenue`, downtown Collingswood), and
more seams. None of those are built; see sections 4, 5 and 7 of the plan.

## 9. Sources

- `specs/WORLD_MAP.json`
- `story-mode/src/scene/world/world-layout.js`, `world-streamer.js`
- `story-mode/src/scene/zones/world-zone-contract.js`, `zone-registry.js`, `cottage-interior.js`
- `story-mode/src/scene/zone-manager.js` (`evaluateZoneAccess`)
- `story-mode/src/ui/world-map.js`
- `story-mode/docs/seamless-walking.md`
- `docs/let-it-grow/40-world-narrative/oaklyn-world-plan.md`
