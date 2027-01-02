---
Status: Active
Document Version: 1.3
Compatible With: Garden OS v5, Story Mode v1, Schema v3, Season Engine v4 (legacy)
Owner: Dave Robertson
Last Updated: 2027-01-02
Artifact Class: Ref
---

# Garden OS — AI Handoff Document

> **Repository:** [github.com/DaveHomeAssist/garden-os](https://github.com/DaveHomeAssist/garden-os)
> **Live:** [davehomeassist.github.io/garden-os/](https://davehomeassist.github.io/garden-os/)

---

## MMO Architecture Decisions (Locked — 2026-12-04)

Approved product and technical calls governing `M2.1`–`M2.3` and later multiplayer phases:

1. **Single backend source of truth (Supabase):** Supabase (`garden-os-online`, `us-east-1`) owns Auth, `profiles`, `cloud_gardens`, and future public snapshots. Do not run a split session store alongside it — either retire the unauthenticated Vercel+Upstash authority endpoint (`garden-os-theta.vercel.app/api`) or narrow it to a stateless Supabase-JWT-verified worker writing back to Postgres. Reconcile `<meta name="garden-os-authority-url">` in `story-mode/index.html` and `story-mode/public/privacy.html` before enabling online features.
2. **Async social first (`M2.1` → `M2.2` → `M2.3`):** Ship cloud saves (`M2.1`), server verification (`M2.2`), and async social (`M2.3`: real-player snapshots in the 6 reserved Village V0 neighbor plots via `resolvePlotSnapshot()`, read-only garden visits, daily-capped neighbor gifts, weekly deterministic leaderboards) before building live 7-player rooms (`Phase 3`). Offline-first local play remains guaranteed.
3. **Accounts, privacy gate, & domain consolidation:** Enable Supabase Anonymous Auth first (optional cloud save) only after updating and activating `story-mode/public/privacy.html`. Move the canonical Story Mode origin to `garden.mixmash.games` (unifying storage/cookies with `mixmash.games` and eliminating third-party iframe partitioning) before enabling Google/Discord OAuth; keep `davehomeassist.github.io/garden-os/story-mode/` with a clean migration/export path.
4. **Character art direction (stylized procedural):** Keep characters stylized procedural, unifying NPCs (`npc-figure.js`) onto the `CHARACTER_TEMPLATE` / `buildCharacterModel()` pattern (`player-character.js`) so visiting player appearances serialize as tiny JSON palettes. Reserve Scaler's GLB/3D art budget for village buildings, props, and landmarks.
5. **Story Mode vs. Free Play:** Keep separate save targets (`0–2` for Story and post-campaign *Keep gardening*; `'freeplay'` for the persistent online Free Play world; `cloud_gardens` stores one Free Play garden per user). Add optional one-way Story → Free Play cosmetic/keepsake carryover later without gating Free Play behind Story completion.
6. **Economy & player safety:** Keep the already-unified single spendable currency (`campaign.currency.balance` coins) plus non-transferable `reputation`. **No open P2P trading** in Phases 1–3 (use daily-capped async neighbor gifts + server-verified NPC market + shared seasonal goals). **No free-text chat** — preset emotes/garden phrases only; expand `reserved_handles` with profanity filtering and a report flow before handles become public in `M2.3`.

## Local integration — 2026-12-06

Story and Sandbox share one ruleset (`story-mode/src/game/play-rules.js`). A story in progress still draws its chapter events, still needs eight crops to start a season, and still gates quests by chapter. Goals, bounties, and the crop collection are on every save. Keep Gardening sets `postCampaign` and leaves mode and chapter alone; later seasons rotate and draw the sandbox event pool. Older Keep Gardening saves that already set `sandbox` and chapter 99 still follow those rules. Selling pantry crops and compost scraps stay on the shared rules, so a story in progress still cannot sell. The save stays on its story slot.

## Local integration — 2026-12-02

Free Play (chapter 99) now runs the seasonal event deck (weather, critters,
neighbours), festivals, and neighbour errands. The seven neighbours stand in
Village V0, and the six reserved plots are tended by NPC gardeners whose
snapshots can later be replaced by a visiting player. Free Play also keeps a
51-crop collection, repeatable bounties, and bed-score history on
`campaign.freePlay` inside the existing `gos-freeplay-*` save. Legacy
neighbour ids fold into the quest ids on load.

## Local integration — 2026-10-27

Title-screen Free Play now persists under the `freeplay` save target, separate
from Story slots 0–2. It uses the existing authority journal and localStorage
fallback. Post-campaign **Keep gardening** stays in its original Story slot.
The current version 2 checksummed save files, migration, import confirmation,
live-state export and atomic storage rollback remain in use. Title exports
can include the three Story slots and the independent Free Play world. Imports
cannot cross between those modes; preserved version 1 Free Play backups can be
imported into the independent world. Planner remains session-only.

Browser regression: `story-mode/tests/freeplay-save-e2e.mjs` against a local
Vite server; set `GOS_URL` and `GOS_OUT` to override the URL/output directory.

## What This Is

Garden OS is now a hybrid browser-native repo with two active product layers:

1. **Root static tool suite**: planner, legacy season simulator, guides, explainers, and dev tools shipped as direct HTML files from repo root.
2. **`story-mode/` app**: a Three.js + Vite story-driven prototype published at the canonical `/garden-os/story-mode/` route from the `story-mode/` source tree.

The core mission remains the same: make garden decisions explainable, playable, and reusable across planning, simulation, and narrative surfaces.

### Active v5 recovery shipped 2026-07-11

- `garden-painting.html` is the active Beds editor and owns transient What-If
  trials plus A/B experiment commands.
- `gos-experiments.js` owns `gos.experiments.v1`, validates cross-bed links,
  preserves immutable baselines and observations, and retains missing-bed history.
- `garden-planner-v5.html` displays experiment status read-only.
- `GosBed.write(..., { expectedRevision })` remains the only What-If Apply path;
  trial editing and Discard do not write canonical bed state.
- `tests/experiments-contract.test.mjs` and
  `tests/what-if-experiments-regression.mjs` are wired into the full verifier.

### Story Mode open world closeout shipped 2026-10-13

- Phases 5 to 8 of `docs/GAME_PHASE_TIMELINE.md` are observable in play: 8 zone travel with gates, forage spots from `specs/FORAGE_TABLES.json`, up to 3 home plot beds, 25 two choice quests with cross zone echoes, a seasonal market with barter and price history, and installable content packs.
- Market math lives in `story-mode/src/server/authority-market.js` and is shared by the client facade, the Node authority, and the fetch worker. Sell and barter settle at the settlement value (cheapest buy across seasons), so no trade cycle makes credits.
- Multiple beds use an active bed projection: `season.grid`, `campaign.soilHealth`, and `campaign.previousGrid` always describe `campaign.activeBedId`; parked beds live in `campaign.beds` (`story-mode/src/game/beds.js`).
- Content packs register through `story-mode/src/content/content-registry.js`; official content is never replaced.
- Authority tables are generated from `specs/` by `story-mode/scripts/generate-authority-tables.mjs`; run it with `--check` after any spec edit.

**Architecture:** static root tools + canonical specs/docs + localStorage/file persistence + a separate `story-mode` runtime for richer 3D play. GitHub Pages remains the delivery model; Story Mode can use the signed Vercel authority API and falls back to local persistence.

### Shipped since 2026-12-06

Verified at [`bae8816`](https://github.com/DaveHomeAssist/garden-os/commit/bae8816): [Tests 53111002150](https://github.com/DaveHomeAssist/garden-os/actions/runs/53111002150) and [Pages 53111002174](https://github.com/DaveHomeAssist/garden-os/actions/runs/53111002174) passed. Open work and decisions are in [QUEUE.md](../QUEUE.md).

- Camera: the yard, Village and outer zones share `story-mode/src/scene/camera-feel.js` ([`ff9cdfc`](https://github.com/DaveHomeAssist/garden-os/commit/ff9cdfc), fixes in [`25a00de`](https://github.com/DaveHomeAssist/garden-os/commit/25a00de)). Outer zones follow the gardener's heading. `?camera=fixed` or reduced motion gives a fixed view.
- Foraging: the save authority rolls the loot from generated tables, so clients can no longer grant items with `ADD_ITEM` ([`486dd0d`](https://github.com/DaveHomeAssist/garden-os/commit/486dd0d)).
- Season fit: the spec, v4 simulator and Fairness Tester use each crop's own season multiplier, section 5c ([`0ab6a73`](https://github.com/DaveHomeAssist/garden-os/commit/0ab6a73)).
- Saved beds: the Planner resolves both legacy short crop IDs and spec IDs ([`58f7616`](https://github.com/DaveHomeAssist/garden-os/commit/58f7616)), and Painting no longer overwrites a newer save from a stale tab ([`2327453`](https://github.com/DaveHomeAssist/garden-os/commit/2327453)). Legacy ID cleanup elsewhere is on hold (issue 073).

## Current State Snapshot (2026-09-20, counts not refreshed)

### Repo Shape

- Repo root is the one canonical Garden OS Home; `index.html` forwards to the current `index-v5.html` implementation.
- `story-mode/` remains the flagship game runtime and has an obvious return to product Home.
- `specs/` remains the canonical contract layer for scoring, season flow, dialogue, progression, and UI.
- `docs/` remains the canonical repo-level context layer.
- `docs/story-mode/` is an imported story-mode package covering product, systems, technical, and roadmap material for the Let It Grow expansion path.

### Working Inventory

- Working source/assets excluding `.git`, `story-mode/dist`, and `story-mode/node_modules`: 1,438 files / 262 directories.
- Root HTML surfaces: 21 total; 9 routes are canonical and sitemap-listed.
- `docs/`: 109 files.
- `specs/`: 24 canonical or historical files.
- `story-mode/src/`: 160 source and test files.

### What Is Actually Live

- Primary public entry: `/`; `index.html` forwards into the current product Home and `index-v5.html` declares `/` as canonical.
- Current flagship playable build: `/story-mode/`; `/story-mode-live/` is a noindex redirect only.
- Active root planning is split between v5 Beds (`garden-painting.html`) and v5
  Planner (`garden-planner-v5.html`). The v4 season simulator remains
  live only as an archived reference. The v4 planner lives in `archive/`, which
  Pages does not publish. Neither proves active-v5 capability.
- Dev track tools remain important for inspection and validation, but the current `system-map.html` is planner-centric and no longer reflects the full repo accurately (see `docs/SYSTEM_MAP_PROPOSAL.md` for the redesign plan).

### Important Reality Checks

- Root `CLAUDE.md` now documents the `story-mode/` exception correctly. Older notes may still refer to the retired `/story-mode/` publish route or the renamed `system-map.html` route.
- Story Mode is the one active public game route. `garden-league-simulator-v4.html` remains an unlinked legacy reference, and `/story-mode-live/` redirects to `/story-mode/`.
- `gos-time.js` is the current date, ISO-week, day-of-year, season, and week-range authority for Home, Beds, Planner, Doctor, and Journal. Do not add mock dates or independent season defaults to those surfaces.
- Fresh storage is intentionally empty. Mom's garden is labelled sample data and loads only after the user explicitly chooses it; product counts and advice must come from the active saved bed.
- All canonical public routes now share a visible, light-default light/dark toggle and one PWA registration path. Browser coverage verifies saved theme persistence, 44px toggle targets, route-level dark contrast, service-worker activation, and an offline Home reload.
- Story Mode title choices are native keyboard buttons. Story saves persist in three slots, and Free Play persists as its own Sandbox world under the `freeplay` save target. Story Planner is explicitly session-only. At this snapshot Daily Challenge and Speedrun were unavailable; their backlog item, [#38](https://github.com/DaveHomeAssist/garden-os/issues/38), closed 2026-10-18.

---

## What Exists Today

### User-Facing Live Surfaces

#### Root Track (GitHub Pages repo root)

| Tool | File | Purpose |
|------|------|---------|
| Home | `index.html` + `index-v5.html` | One canonical public Home backed by the current v5 product surface |
| Beds (What-If / A/B) | `garden-painting.html` | Active v5 layout editor, transient What-If trials, A/B experiment lifecycle |
| Planner | `garden-planner-v5.html` | Active v5 seasonal planner with read-only experiment summaries |
| Garden Doctor | `garden-doctor-v5.html` | Symptom triage: symptom picker, diagnosis, action steps |
| Journal | `journal.html` | Durable activity log and experiment lifecycle events |
| How It Thinks | `how-it-thinks-v5.html` | Plain-English scoring walkthrough |
| Story Mode | `story-mode/` | Canonical Vite/Three.js narrative runtime and source route |
| Build Guide | `garden-cage-build-guide.html` | Interactive cage construction specs |
| Ops Guide | `garden-cage-ops-guide.html` | Seasonal maintenance checklist |
| Brand Guide | `brand-guide.html` | Design tokens and reference surface |
| Planner v4 *(archived, not published)* | `archive/WEB garden-planner-v4.html` | Historical standalone planner; not active-v5 proof |
| Season Engine v4 *(archived)* | `garden-league-simulator-v4.html` | Prior chapter-based season sandbox; still playable, not the active branch |

#### Developer / Analysis Track

| Tool | File | Purpose |
|------|------|---------|
| Scoring Visualizer | `scoring-visualizer.html` | Interactive per-cell scoring factor breakdown |
| Scoring Map | `scoring-map.html` | Scoring engine architecture reference |
| Fairness Tester | `fairness-tester.html` | Crop balance analysis across factions |
| System Map | `system-map.html` | Existing dark-mode ecosystem page; now outdated against current repo shape |
| System Topology | `system-topology.html` | D3-based interactive system graph (dark mode) |

### Story Mode Runtime (`story-mode/`)

| Area | Path | Purpose |
|------|------|---------|
| App entry | `story-mode/index.html` | Source shell used for local dev and Vite build entry |
| Runtime source | `story-mode/src/` | Scene, game, scoring, sync, data, and UI logic |
| Build output | `story-mode/dist/` | Generated deployable bundle |
| Published bundle | `story-mode/` | Vite output staged in place for the Pages artifact |
| Package manifest | `story-mode/package.json` | Vite + Three.js + Vitest toolchain |
| Implementation log | `story-mode/progress.md` | Most current build chronology |

Story Mode currently includes:
- chapter intros and cutscene-machine architecture
- animated speakers and portraits, including Calvin
- intervention targeting flow
- winter review flow
- keepsakes, recipe matches, and carry-forward campaign state
- mobile-responsive HUD/panel work
- front-of-bed camera/scenery reorientation
- 194 passing Vitest files / 1,713 passing tests as of 2027-01-01 ([Tests 53111002150](https://github.com/DaveHomeAssist/garden-os/actions/runs/53111002150))

### Navigation Structure

Two-track nav with bridge links:
- **User track:** Home → Beds → Planner → Doctor → Journal → [Dev Tools →]
- **Dev track:** Visualizer → Scoring Map → Fairness Tester → System Map → Topology + "← Garden" left-aligned at 55% opacity
- Shared nav bar style: dark soil (`#5c3d1e`) background, `DM Mono` font, sun (`#e8c84a`) accent

---

## Design System

### Canonical Font Stack (user-track pages)

- **Headings/Serif:** Fraunces (weight 600)
- **Body/Sans:** DM Sans (weight 300-500)
- **Labels/Mono:** DM Mono (weight 400-500)
- **Google Fonts import:** `Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,600;1,9..144,400&family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500`

### Color Palette

```
--soil: #5c3d1e        (dark earth brown — header, nav)
--soil-mid: #7a5230    (mid brown)
--soil-light: #9a6b42  (light brown)
--leaf: #3d7a4f        (forest green — primary accent)
--leaf-bright: #5aab6b (bright green — CTAs, active states)
--leaf-pale: #c8e6c9   (pale green — badges)
--sun: #e8c84a         (warm gold — nav accent, highlights)
--sun-pale: #fdf3c0    (pale gold — badges)
--cream: #f7f2ea       (off-white — page background)
--cream-dark: #ede5d8  (darker cream — panels)
--text: #1e110a        (near-black — headings)
--text-mid: #5a3e2b    (mid brown — body text)
--text-light: #7d5f45  (light brown — muted text)
--border: #c8b090      (tan — borders)
```

### Border Radius

Canonical: `8px` for cards, panels, inputs. Pill shapes (`999px`) for badges only.

### Dev-Track Aesthetic

Dev pages use their own visual language:
- Scoring visualizer/map: Inter + Georgia, 18px radius, light mode data dashboard
- System map/topology: system-ui + DM Mono, 6px radius, dark mode terminal aesthetic
- Fairness tester: canonical stack (Fraunces/DM Sans/DM Mono), 8px radius

---

## Crop Data Model

**Source:** `/specs/CROP_SCORING_DATA.json` — 51 crops, 8 factions, 8 scoring recipes

```json
{
  "id": "cherry_tom",
  "name": "Cherry Tomato",
  "emoji": "🍅",
  "faction": "climbers",
  "sunMin": 6,
  "sunIdeal": 8,
  "support": true,
  "shadeScore": 1,
  "coolSeason": false,
  "tall": true,
  "water": 3,
  "companions": ["basil", "marigold"],
  "conflicts": ["broccoli"],
  "chapterUnlock": 2,
  "recipes": ["tomato_sandwich", "weeknight_pasta", "moms_sauce"],
  "eventVulnerabilities": ["pest-target", "blight-prone", "heat-tolerant"],
  "seasonalMultipliers": { "spring": 0.5, "summer": 1.0, "fall": 0.3 }
}
```

### Key Fields for Scoring

| Field | Scoring Use |
|-------|-------------|
| `sunMin` / `sunIdeal` | Sun fit factor (weight 2x) |
| `support` | Hard constraint — if true and not in trellis row → score = 1.0 |
| `shadeScore` (1-5) | Shade tolerance factor |
| `tall` | Access fit + adjacency tall-tall penalty |
| `water` (1-3) | Soil fatigue + adjacency water mismatch |
| `companions` / `conflicts` | Adjacency bonuses (+0.5) / penalties (-1.2) |
| `coolSeason` | Cool-season label; does not set season fit |
| `seasonalMultipliers` | Season fit factor (0.0-1.0 per season, scored as 1 + sm × 4) |
| `eventVulnerabilities` | Tags for event damage |

### 8 Factions

Climbers, Fast Cycles, Brassicas, Roots, Greens, Herbs, Fruiting, Companions

### Recipes

8 recipes (herb_bowl, tomato_sandwich, weeknight_pasta, moms_sauce, stir_fry, garden_salad, foragers_stew, garden_deluxe_salsa). See `specs/PROGRESSION_SPEC.md` for narrative unlock context.

---

## Scoring Algorithm (Deterministic)

**Source:** `/specs/SCORING_RULES.md`

### Light Model

```
baseSunHours = site.sunHours (2-10 range)
shadowPenalty = max(0, (2 - rowFromWall) × 0.75)  // 0-1.5 hrs lost near wall
effectiveLight = max(1, baseSunHours - shadowPenalty)

// Tall-crop shading:
for each tall crop in adjacent row toward light source:
  effectiveLight -= 0.5
```

Grid: 8 cols × 4 rows (32 cells, row-major index). Wall orientation affects shadow direction.

### Six Scoring Factors (0-5 scale each)

1. **Sun Fit (weight 2x):** Reward ideal sun, smooth in viable range, penalize insufficient
2. **Support Fit (weight 1x):** Climbers need trellis (hard constraint); non-climbers neutral at 3.0
3. **Shade Tolerance (weight 1x):** Shade-lovers thrive in shadow; sun-demanding crops struggle
4. **Access Fit (weight 1x):** Short crops score higher in front (accessible) rows; tall indifferent
5. **Season Fit (weight 1x):** Cool crops dominate spring/fall; warm crops dominate summer
6. **Adjacency (additive, -2 to +2):** Companions +0.5, conflicts -1.2, tall-tall -0.75, monoculture -0.2, water mismatch -0.5

### Cell Score

```
weightedCore = (sunFit × 2 + supFit + shadeFit + accFit + seaFit) / 3
seaFit = clamp(1 + crop.seasonalMultipliers[season] × 4, 1, 5)
cellScore = clamp(weightedCore + adjScore, 0, 10)
```

### Bed Score Aggregation

```
cellAvg + diversityBonus + tallPenalty + trellisPenalty - fillPenalty + recipeBonus
```

Grades: A ≥ 8.5, B ≥ 7.0, C ≥ 5.5, D ≥ 4.0, F < 4.0

### Soil Fatigue

Heavy feeders (water ≥ 3) in consecutive seasons: -0.3 per season, capped at -0.9. Rotating in light feeders resets the counter.

---

## Cell Trait System (Derived, Not Stored)

Computed at runtime from CageConfig. Never persisted directly.

| Trait | Derivation | Scoring Use |
|-------|-----------|-------------|
| `isTrellisRow` | cell in trellis.climbZones | Support fit hard requirement |
| `hasVerticalSupport` | trellis.enabled && isTrellisRow | Support fit = 5 if true, 1 if false |
| `isProtected` | protection.enabled && in protectedZones | Structural bonus (future) |
| `accessScore` | proximity to front/door side, 0-1 | Access fit multiplier for short crops |

---

## Season Engine (Game Loop)

**Source:** `/specs/SEASON_ENGINE_SPEC.md`

### State Machine (8 Phases)

```
PLANNING → COMMIT → EARLY_SEASON → MID_SEASON → LATE_SEASON → HARVEST → REVIEW → TRANSITION → PLANNING
```

No backward transitions after COMMIT. All state persisted to localStorage.

### Carry-Forward Mechanics

1. **Soil fatigue map:** which crop family last occupied each cell — accumulates penalty for consecutive heavy feeders
2. **Event memory:** damage events carry -0.3 to -0.5 modifier into next season, expires after 2-3 seasons
3. **Infrastructure persistence:** mulch carries +0.3 bonus forward one season

---

## Narrative & Campaign (12 Chapters)

**Source:** `/specs/NARRATIVE_SPEC.md` + `/docs/CAMPAIGN_DESIGN.md`

**Setting (decided 2026-12-06):** Oaklyn, New Jersey, not Philadelphia. The Phillies lines stay. The proposed world layout toward Oaklyn Public School and downtown Collingswood is in `docs/let-it-grow/40-world-narrative/oaklyn-world-plan.md`.

**Year 1 — Learning:** First Light (Spring, target 4.0) → Vertical Law (Summer, 5.5) → Good Neighbors (Fall, 6.0) → Dormant (Winter, retrospective)

**Year 2 — Understanding:** Quick Harvest (Spring, 6.5) → Critter Pressure (Summer, 7.0) → Rotation and Rest (Fall, 7.5) → Long Reflection (Winter, comparison)

**Year 3 — Mastery:** Challenge Accepted (Spring, modifiers) → Double Crop (Summer, succession) → Sauce Season (Fall, Mom's Sauce climax) → The Circle (Winter, epilogue)

### Character Voices

| Character | Role | Tone | Speaks |
|-----------|------|------|--------|
| **Garden GURL** | Judge | Cold, sharp, legally annoyed | First, every trigger |
| **Onion Man** | Heart | Tender, reactive, sports-poisoned | Second, emotional framing |
| **Vegeman** | Temptation | Impulsive, overconfident, charismatic fool | Third, chapters 2/10 + tutorials |
| **Garden Critters** | Pressure | Collective, petty, territorial, deadpan | Fourth, event-driven only |

Fixed speaking order. Deterministic triggers — no random chatter. 80+ triggers mapped in `/specs/DIALOGUE_ENGINE.json`.

---

## Event System (40-Card Deck)

**Source:** `/specs/EVENT_DECK.json`

- **Positive:** early spring, rich soil, beneficial insects, pollinator arrival
- **Negative:** heat wave (-1.5), late frost (-2.0), pest surge (-1.0), blight (-1.5 for 2 rounds)
- **Mixed:** drought, neighbor's shade, urban runoff, stray cat

3 events drawn per season (early, mid, late beats). Deterministic draw from seed.

**Player interventions** (spend tokens): deep water, mulch, row cover, companion spray, succession replant.

---

## Story Mode Architecture (`story-mode/src/`)

### Source Organization

| Directory | Purpose |
|-----------|---------|
| `src/main.js` | Entry point, app initialization, game loop setup |
| `src/content/` | Content pack runtime registry, installed packs, official id list |
| `src/server/` | Save authority: Node service, shared market and world rules, generated authority tables |
| `src/data/` | Data loaders: crops, cutscenes, events, speakers, portraits, keepsakes |
| `src/game/` | Game logic: phase machine, state management, event engine, cutscene machine, interventions, save system |
| `src/scene/` | Three.js rendering: garden bed model, camera controller, scenery, weather effects |
| `src/scoring/` | Crop scoring: cell-score (6-factor), bed-score aggregation |
| `src/ui/` | UI components: dialogue panel, season calendar, harvest reveal, pause screens, winter review, backpack |

### Build & Test

- **Vite v7** for dev/build
- **Vitest** for unit tests
- **Three.js v0.180** for 3D rendering
- Output: `/dist/` → staged to `/story-mode/` on GitHub Pages via `.github/workflows/pages.yml`
- Node.js v22 required

### Key State Objects

**Campaign State** (persisted per slot):
- `currentChapter` (1-12), `currentSeason`, `complete` flag
- `pantry` (all crops ever harvested), `recipesCompleted`, `keepsakes`
- `journalEntries` (per-season records), `soilHealth` (per-cell fatigue map)
- `cropsUnlocked` (by chapter progression), `masteryRank`

**Season State** (persisted per slot):
- `phase` (8-phase enum), `beatIndex` (0-2), `grid` (32 cells)
- `interventionTokens`, `eventsDrawn`, `eventActive`
- `harvestResult`, `beatScores` (snapshots at each beat)

### Cross-Runtime Scoring

Both runtimes implement the same scoring algorithm from `specs/SCORING_RULES.md` independently:
- Active v5 surfaces: `gos-suitability-core.js` shared engine (Beds, Planner, Doctor)
- Story Mode: `story-mode/src/scoring/cell-score.js`

No code module is shared between root tools and Story Mode. The spec is the single source of truth.

---

## Schema

**Canonical:** `/gos-schema.json` (JSON Schema v2020-12)

Defines: Workspace, Bed, CageConfig, PlannerState, SiteSettings, CropRecord, ScoreSummaryCache. Version field for migration. See `docs/MIGRATION-CONTRACT.md` for migration rules.

**Note:** Story Mode uses an implicit schema in code (`story-mode/src/game/state.js`), not a formal JSON Schema file.

---

## Spec & Doc Index

### Canonical Source Hierarchy

1. `specs/` — gameplay and contract truth
2. `docs/HANDOFF.md` — repo-wide intake and current-state orientation (this file)
3. Root `docs/` — repo-level design, launch, migration, and audits
4. `docs/story-mode/` — story-mode and Let It Grow-specific expansion/technical planning
5. `progress.md` and `story-mode/progress.md` — implementation chronology, not canon

### Specs (`/specs/`)

| File | Content |
|------|---------|
| `CROP_SCORING_DATA.json` | 51 crops, 8 factions, 8 recipes, vulnerabilities |
| `SCORING_RULES.md` | Complete deterministic scoring algorithm (single source of truth) |
| `SEASON_ENGINE_SPEC.md` | State machine, phases, carry-forward |
| `NARRATIVE_SPEC.md` | 12 chapters, score targets, story beats |
| `PROGRESSION_SPEC.md` | Chapter unlocks, 7 campaign + 5 hidden Mom recipes, trophies |
| `DIALOGUE_SYSTEM.md` | Speaking order, timing, 80+ trigger rules |
| `DIALOGUE_ENGINE.json` | Character lines keyed by trigger |
| `EVENT_DECK.json` | 40+ event cards with modifiers |
| `UI_SPEC.md` | Complete UI layout, components, interactions |
| `INTERVENTION_LOGIC_TABLE.md` | Rules for each intervention type |
| `AUDIO_SPEC.md` | Audio design specification |

### Design Docs (`/docs/`)

| File | Content |
|------|---------|
| `ART_DIRECTION.md` | Visual pillars (worn surface, Philly grit, seasonal honesty), color by season, texture vocabulary |
| `VOICE_BIBLE.md` | 4 character voices, tone rules, sample lines, recognition test |
| `GAME_FEEL.md` | Juice layer — placement feedback, harvest payoff, seasonal transitions, commentary timing |
| `CAMPAIGN_DESIGN.md` | 12-chapter arc — Year 1 learn, Year 2 master, Year 3 challenge |
| `GAME_DESIGN_ANALYSIS.md` | System balance, progression pacing, emotional arcs |
| `GAME_DESIGN_CRITIQUE.md` | Strengths, high-impact gaps, improvement roadmap |
| `REPLAYABILITY.md` | Challenge modifiers, experimental A/B beds, difficulty modes |
| `SEASONAL_EVENT_SYSTEM.md` | Event deck design, decision trees, balancing rules |
| `MARKETING_STRATEGY.md` | Positioning, audience, distribution |
| `MIGRATION-CONTRACT.md` | Schema migration rules between versions |
| `active-hosted-urls.md` | Current deployment audit — all live URLs, nav structure |
| `UI_GRAPHICAL_IMPROVEMENT_AUDIT.md` | Visual polish roadmap |

---

## Roadmap

### Phases 1-9 Complete

All implementation plan phases shipped:
- Phases 1-3 (2026-03-31): Schema, explainable scores, export/import, Garden Doctor, season intelligence
- Phases 4-8 (2026-06-22): Structure-aware planner reasoning, temporal and multi-bed export contracts
- Phase 9 (2026-07-11): Active v5 What-If simulation and cross-bed A/B experiments

See `IMPLEMENTATION_PLAN.md` for full evidence and ship-gate records.

### Sequenced Follow-up Queue

1. Printable garden plan (local-only, bounded scope)
2. Live weather coach re-planned against v5 (offline, cache, CSP, location contracts required)
3. Docs reconciliation -- remaining v4 references in HANDOFF.md, FEATURES.md, README

---

## Deployment

**GitHub Pages:** Push to `main` → auto-deploys via `.github/workflows/pages.yml`.

- Root tools: currently served directly from repo root at `davehomeassist.github.io/garden-os/`
- Story Mode: Vite build → `story-mode/dist/` → staged at `story-mode/` → served at `davehomeassist.github.io/garden-os/story-mode/`

**Testing locally:**
- Root tools: `python3 -m http.server 8000` from repo root
- Story Mode: `cd story-mode && npm run dev`

---

## Code Entry Points

### Active v5 Scoring Engine (`gos-suitability-core.js`)

- `GardenScoringCore` / `GosSuitability` — deterministic scoring shared by Beds, Planner, Doctor
- Loads crop catalog from `specs/CROP_SCORING_DATA.json` via localStorage cache
- Falls back to `FALLBACK_CROPS` (12 crops) when spec is unavailable

### Active v5 Beds (`garden-painting.html`)

- What-If trial: clone → edit transient state → Apply via `GosBed.write(..., { expectedRevision })`
- A/B experiments: `gos-experiments.js` manages `gos.experiments.v1` records
- Scoring via `GosSuitability`

### Planner v4 (`archive/WEB garden-planner-v4.html`) -- *archived reference*

- `scoreCropInCell()`, `deriveCellTraits()`, `renderGrid()`, `exportWorkspace()` / `importWorkspace()`
- Historical surface; not an active v5 entry point

### Season Engine v4 (`garden-league-simulator-v4.html`) -- *archived reference*

- `mkSeason()`, `commitGrid()`, `advancePhase()`, `resolveEvent()`, `calculateHarvest()`
- `DIALOGUE_ENGINE`, `EVENT_DECK`, `carryForward()` -- all historical, still playable

### Story Mode (`story-mode/src/`)

- `main.js` — entry point, app initialization
- `game/phase-machine.js` — `advance()`, `drawEvent()`, `finalizeHarvest()`, `recordSeasonJournal()`
- `game/state.js` — campaign and season state constructors
- `game/intervention.js` — intervention types and resolution
- `scoring/cell-score.js` — 6-factor scoring (mirrors planner algorithm)
- `scoring/bed-score.js` — bed aggregation with bonuses/penalties
- `scene/garden-scene.js` — Three.js garden world setup
- `data/crops.js` — crop roster (should mirror `specs/CROP_SCORING_DATA.json`)
- `data/events.js` — event deck with draw algorithm

### Adding New Features

**Root tools:**
1. Add data to `/specs/` files (crops, events, dialogue)
2. Update the corresponding `.html` file
3. Test with `.gos.json` export/import for schema compatibility
4. Push to `main` → live in < 1 minute

**Story Mode:**
1. Update relevant spec in `/specs/`
2. Update the corresponding source file in `story-mode/src/`
3. Run `cd story-mode && npm test` for unit tests
4. Build with `npm run build` and verify `dist/`
5. Push to `main` → deployed via GitHub Actions

---

## File Naming Conventions

- All kebab-case (snake_case duplicates removed as of 2026-03-16)
- User-track: descriptive names (`how-it-thinks-v5.html`, `garden-planner-v5.html`)
- Dev-track: short functional names (`scoring-visualizer.html`, `fairness-tester.html`)
- Specs: UPPER_SNAKE_CASE markdown/json (`SCORING_RULES.md`, `EVENT_DECK.json`)

## Legacy / Unlinked Files (safe to ignore)

- `home.html` — noindex compatibility redirect to the canonical public root
- `garden-league-simulator.html`, `garden-league-simulator-v2.html`, `garden-league-simulator-v3.html`, `garden-os-simulator.html` — old game versions
- `archive/` folder — versioned HTML snapshots (v1-v7)
- `output/`, `reports/` — build artifacts and analysis reports

## Recent Work (March 2026)

### March 18-22: Issue Resolution Sprint
- Resolved 13 GitHub issues (001-013)
- Replaced planner confirmation modals with undo/restore pattern
- Split home and hub entry roles (`home.html` → archived, `index.html` as hub)
- Added simulator objective strip with CTA
- Shared manage menu pattern between planner and Season Engine
- Fixed tutorial tomato targeting
- Unified planner reasoning into single surface
- Hardened simulator phase restore semantics
- Added severity summary and cell-level risk guidance
- Added deterministic scenario pack and regression clauses

### March 21-22: Story Mode Emergence
- Story Mode established as primary CTA on `index.html`
- `story-mode/` Vite project created with Three.js scene, phase machine, and UI sheets
- `docs/story-mode/` documentation package imported
- Manifest updated to open Story Mode first
- Hero video added to hub landing page
