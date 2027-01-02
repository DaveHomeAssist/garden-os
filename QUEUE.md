# Garden OS Queue (`DaveHomeAssist/garden-os`)

> **One task list:** `DB | Agent Work Queue` in Dave's Notion is the task list for every agent, and its page holds the full rules. This file is this repo's claim lock and working copy of those rows. Claim here first by push, then set the matching row (Queue Key `garden-os/Q-001`) to agree. Every new task gets a row too. Close both in the same session, with the date, the result and a commit or PR link. If the two disagree, check git and the PR, then correct both. If you cannot write to Notion, update this file and say so in your report.

> **How to Claim (Cross-Agent Protocol — Grok Bot, Codex, Claude):**
> Canonical protocol: `/home/box/Dave/queues/CLAIM-PROTOCOL.md`.
> 1. Sync first: `git fetch origin && git pull --rebase origin main`.
> 2. Pick the highest-priority `open` task whose dependencies are `done` (or reclaim a `claimed` task whose `lease_until` is expired by >15m with no branch/PR commits in 30m).
> 3. Set `status: claimed`, `claimed_by: <agent>:<host-or-bot>`, `claimed_at`, `lease_until` (+2h). Commit `queue: claim Q-XXX (<agent>)` and push to `main`. On conflict, rebase and pick another `open` task — never force-push or overwrite an active claim.
> 4. Work on a feature branch (Garden OS standard: tested fast-forward to `main`, no PRs), verify, merge when green, then mark `[x]` / `status: done` (or `status: blocked` with exact blocker) and push `queue: complete Q-XXX (<agent>)`.
> 5. **Never run autonomously:** spending, destructive deletions, external sends, runner registration, or hardware-rig changes. Notion writes are allowed.

- **Window:** Mon Dec 21, 2026 – Mon Jan 4, 2027 (2-week scope is an estimate; no capacity figure recorded)
- **Baseline:** `main` at `8bad649` (Oaklyn world plan refresh, Dec 20, 5:43 PM ET; Pages deployed `8bad649`)
- **Sprint baseline, Jan 2, 2027:** `main` at [`3b53b84`](https://github.com/DaveHomeAssist/garden-os/commit/3b53b84); last product commit [`bae8816`](https://github.com/DaveHomeAssist/garden-os/commit/bae8816), live through [Pages 53111002174](https://github.com/DaveHomeAssist/garden-os/actions/runs/53111002174). [Tests 53111002150](https://github.com/DaveHomeAssist/garden-os/actions/runs/53111002150): Verify PASS, Village e2e SKIPPED. Open PR: [#150](https://github.com/DaveHomeAssist/garden-os/pull/150) (Grow Light).
- **Sprint deploy readback, Jan 2, 2027:** Dave read [Pages run 603](https://github.com/DaveHomeAssist/garden-os/actions/runs/53248967258) for [`0fa7adc`](https://github.com/DaveHomeAssist/garden-os/commit/0fa7adc) as green for build, deploy and smoke, 196 files / 1,760 tests passed, and opened the landing page in desktop Vivaldi. Not exercised: outer zone gardener, planting panel, mobile, full journey; deployed SHA not confirmed by Dave. Not feature acceptance for Q-032, Q-033 or Q-034. Separate agent check: GitHub's deployment record shows `0fa7adc` as the latest Pages deployment (04:43 UTC).
- **Sources:** Notion phased plan 12-14 (one-world plan page), Phase 1 verification 12-14, DB | Garden OS | Issue Backlog (7 open rows on Dec 21), `docs/let-it-grow/40-world-narrative/oaklyn-world-plan.md`, Dec 20 village first-click investigation
- **Lanes:** Grow Light = planner/Story Mode, quests, saves, playtests, docs. Scaler (3D) = three.js/engine, `ui-binder.js`, `zone-travel.js`, models, chunks. Mixmash Multiviewer = mixmash.games wrapper. Dave = D1–D9 follow-ups, Supabase/privacy, subdomain cutover.

---

## Phase A: Phase 3 bug fixes

- [x] **Q-001** — Re-verify the Phase 3 bugs (Q-002..Q-005) on current `main` (proposed)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-21T23:47:51-05:00`
  - `lease_until:` `2026-12-22T01:47:51-05:00`
  - `branch_or_pr:` `main` (verification only, no code change)
  - `done_when:` Each of Q-002..Q-005 is confirmed still present or already fixed on current `main`, with evidence recorded in that task's `notes:`.
  - `notes:` Verified Dec 21, 2026 ~11:48-11:54 PM ET on local `8bad649` (vite dev, port 4328, headless Chromium under the shared browser lock). vitest 174 files / 1520 tests passed. Results: Q-002 fixed; Q-003 still reproduces; Q-004 still reproduces; Q-005 no itemized mismatch found, differences are the documented locked-zone fallback. Evidence in /workspace/gl30-queue/.

- [x] **Q-002** — ARIA tap-to-walk stalls at the bed fence (Medium, phone)
  - `status:` `done`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `main`
  - `done_when:` A normal tap on ARIA walks the gardener to her and Pet ARIA appears, at 390x844 and on desktop.
  - `notes:` Fixed on current main (verified by Q-001, Dec 21, 2026). Phone 390x844 touch: tap on ARIA registered inspect:aria, gardener walked around the bed from (0, 2.55) to (1.26, -2.79), petting=true, `Tap Pet ARIA` prompt and ARIA card with Pet ARIA shown. Desktop 1280x800 click: walked around the bed to (1.96, -2.75), `E Pet ARIA` prompt shown (distance 0.97). No stall at z=2.55.

- [x] **Q-003** — Tablet quest tracker header overlaps the Goals chip
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-21T23:57:10-05:00`
  - `lease_until:` `2026-12-22T01:57:10-05:00`
  - `branch_or_pr:` `main` `c90d634`
  - `done_when:` "QUESTS" header and "Goals" chip are both readable at tablet sizes (820x1180 portrait and 1180x820 landscape), with a regression test.
  - `notes:` Fixed in `c90d634` (Dec 22, 2026 ~12:23 AM ET): at 900px and below the tracker was 220px wide, so on touch (44px collapse button, 12px header text) the header count and Q key spilled over the Goals chip. `assets/css/hud-quests.css` now keeps the tracker at min(270px, 100vw - 24px) at <=900px; regression test added in `quest-tracker-layout.test.js`. Local Playwright bounding boxes, header children vs Goals chip overlap: 820x1180 none (Q key ends x 665, Goals starts x 669; before, count 658-683 overlapped Goals 669-751), 1180x820 none, 1280x800 none, 768x1024 none, 390x844 none (tracker bar hidden until the status chip opens; with it open: Q key ends x 235, Goals starts x 239; before, count 228-253 overlapped Goals from x 239), 844x390 landscape phone with status open none (Q key ends x 689, Goals starts x 693). Screenshots show QUESTS 0/3, Q and Goals 0/51 all readable. npm test 174 files / 1521 tests passed; npm run build passed.

- [x] **Q-004** — Tablet Skills dock clips yard prompts
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T00:23:52-05:00`
  - `lease_until:` `2026-12-22T02:23:52-05:00`
  - `branch_or_pr:` `main` `45b172c`
  - `done_when:` With Skills docked on tablet, yard prompts (Enter Cottage, Inspect Cottage Doorstep Pots, Cottage, Rain Barrel) stay fully on screen, legible and tappable, and the objective banner does not run under the docked panel.
  - `notes:` Fixed in `45b172c` (Dec 22, 2026 ~1:20 AM ET). Cause of the left clip: a placed prompt appearing from `[hidden]` kept the old centring `translate(-50%, -105%)` while its transform transition stayed pending (style `left: 6px`, drawn at x -114), so it sat half a width too far left. `hud-interactions.css` no longer transitions transform on `.is-placed`. Cause of the panel overlap: placement used the full viewport width. `interaction-prompt.js` now finds a right-docked sheet in `#panel-container` (`dockedRightPanelLeft`) and clamps the prompt to the open area (`keepPromptClearOfDock`, left >= 6 and right <= dock left - 6); on tablet/desktop a prompt that then sits under the left HUD cards (status card, objective line) steps off them with `dodgeHudRects`. 9 unit tests added. Local Playwright (touch, Skills docked, vite port 4328): 1180x820, 19 samples over Garden Tool Corner, Cedar Wheelbarrow, Enter Cottage, Fence-Post Birdhouse, Copper Watering Can: min left 6, max right 834 vs panel left 840, 0 transformed, 0 covered; Birdhouse and Watering Can shifted left of the panel (right edge 834). 820x1180: `Tap Pet ARIA` at x 352-474 vs panel left 480 (before x 631-753, behind the panel), fully visible in screenshot. Objective banner ends x 377 / 368, clear of the panel. npm test 174 files / 1530 tests passed; npm run build passed.

- [x] **Q-005** — NPC schedule mismatches
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-28T00:11:00-05:00`
  - `lease_until:` `2026-12-28T02:11:00-05:00`
  - `branch_or_pr:` `main` `8ba6a78`
  - `done_when:` NPC presence in the Village and yard matches the NPC schedule data for each time/season slot, with a test covering the mismatches found.
  - `notes:` Checked by Q-001 (Dec 21, 2026) on `8bad649`: audited `data/npcs.js` schedules vs `resolveNpcPresence` for all 7 NPCs x 4 seasons, Story and Sandbox. Differences: Maya spring/summer (meadow), Old Gus fall/winter (forest_edge), Maya fall (market_square), Lila winter (greenhouse), Maya winter (no schedule) all stand in the Village instead. `npc-presence.js` documents this as the intended fallback when the scheduled zone is locked. The plan pages name no specific mismatch. npc-presence tests pass. Stays open until the intended schedule source is confirmed; not a confirmed defect. Done Dec 28, 2026 ~12:12 AM ET (Dave's Dec 28 12:05 AM ET request via Sgt Pepper). Re-audited on `71543b9`: 7 NPCs x 4 seasons x Story, Keep Gardening and Free Play, with scheduled zones locked and unlocked. No real mismatch. With zones unlocked, Story and Keep Gardening presence equals the `data/npcs.js` schedule zone and position for every slot; the only exception is Maya in winter, who has no schedule and waits in her yard, as `npcs.js` documents. With zones locked, NPCs scheduled outside the Village wait at their Village slot, the fallback documented in `npc-presence.js` and world-map.md section 7. Free Play keeps all seven at their Village resident spots in every season. Schedules are per season only; there are no time-of-day slots. Every schedule zone exists in `WORLD_MAP.json`. The Village story neighbours (`village-residents-view.js`), the meadow, forest edge, greenhouse and market scenes, and the quest tracker/objective zones (`quest-controller.js`) all read `getNPCsPresentInZone` / `resolveNpcPresence`. Data note, not changed: `WORLD_MAP.json` npcSlots list Maya in the greenhouse (winter) and Lila in the market (spring/summer), plus festival slots, which no schedule uses; slots only supply positions when a schedule names that NPC in that zone. Added `story-mode/src/scene/npc-schedule-matrix.test.js` (24 tests). npm test 179 files / 1579 tests passed; npm run build passed.

- [ ] **Q-006** — Clover Street dead end at x=41 (Meadow seam)
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` In default play, Clover Street's east end either crosses into the Meadow or shows a sign or gate explaining the end.
  - `notes:` needs decision: seamless slice 1 (#138) is live only behind `?seamless=1`. Whether the crossing goes on by default, or a sign goes up for default play, is still open (Phase 1 review, Dec 15 note).

## Phase B: Village first-click bug

- [ ] **Q-007** — Village first-click bug: first tap after arriving in the Village leaves the Village
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Reproduced with exact steps, then fixed and verified on live at phone size in portrait and landscape.
  - `notes:` Blocked: no new `player-bug` issues since smoke test #141; not reproduced locally on Dec 20 (`79e0ade`). Top suspect `isTapAwayFromHighlighted` in `ui-binder.js` (Scaler lane). Waiting on Dave's pick in the Notion row (Jan 2, 2027).

## Phase C: Phase 4 tutorial island

- [ ] **Q-008** — Tutorial island: wire starter steps into free roam
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` A new Story save completes the starter loop (plant, water, harvest, pick up a quest), the gate opens into the Village, returning players get a skip, existing saves skip it, verified on phone.
  - `notes:` Blocked: needs Scaler's island chunk first (phased plan Phase 4).

## Phase D: Phase 5 quests and docs

- [x] **Q-009** — Confirm and wire any remaining D7 dead-end quests
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T01:32:28-05:00`
  - `lease_until:` `2026-12-22T03:32:28-05:00`
  - `branch_or_pr:` `main` (verification only, no code change; `cdf515e`)
  - `done_when:` Every quest in the quest deck can be completed or shows a next step; any remaining dead ends are listed with evidence (and fixed if in Grow Light's lane).
  - `notes:` Verified Dec 22, 2026 ~1:35 AM ET on `main` `cdf515e`: no remaining dead ends. The deck has 40 quests (25 story + 15 town errands). `quest-deadend-audit.test.js` (data-level D7 audit, all 40 quests incl. the 12 original dead ends by name, zone reachability, standable sites/spots/NPC slots/exits, recipe unlocks) and `quest-deadend-guard.test.js` (headless playthrough accepts and turns in every quest, gus_frost timed guard, reward content check) pass: 50/50. `quest-playthrough` and both `quest-reachability-*` suites pass. Remaining gap, not a dead end: 18 quests list rewards with no crop or item behind them (`REWARD_CONTENT_PENDING`, e.g. seed:heritage_pepper, item:honey_jar, item:legendary_trowel_recipe); turn-in still succeeds and grants a generic placeholder item or an unlock id. Those wait on a content decision from Dave (as #112 recorded). npm test 174 files / 1530 tests passed; npm run build passed.

- [x] **Q-010** — Write world-map docs for the repo
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T01:36:39-05:00`
  - `lease_until:` `2026-12-22T03:36:39-05:00`
  - `branch_or_pr:` `main` (docs only)
  - `done_when:` A repo doc describes the world map (zones, seams, exits, gates) as built, consistent with `specs/WORLD_MAP.json` and the Oaklyn world plan.
  - `notes:` Done Dec 22, 2026 ~1:45 AM ET: added `docs/let-it-grow/40-world-narrative/world-map.md`, tables generated from `specs/WORLD_MAP.json`: 8 zones with bounds, spawns, connections and gates (Meadow Foraging 2, Riverside quest gus_river_path, Forest Edge Gus Friend 50, Greenhouse Crafting 5, Market Social 2, Festival Grounds during a festival), all 14 exit points with arrival spawns, the `world` block (Meadow chunk offset (51, -1), seam `village_meadow` at x = 41, corridor z -5..3), Your Cottage, NPC slots, forage spots, and the Oaklyn plan real anchors marked PROPOSED. Real Oaklyn places kept; no house numbers, no personal email. Added a pointer from oaklyn-world-plan.md; nothing removed. world-layout.test.js 6/6; npm test 174 files / 1530 tests passed; npm run build passed.

## Phase E: Phase 6 polish

- [ ] **Q-011** — 30 fps check on a 2020-class phone, with Scaler
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Frame rate recorded in the yard and Village on a 2020-class physical phone, with pass/fail against 30 fps.
  - `notes:` Blocked: needs a physical phone; perf is Scaler's lane.

- [ ] **Q-012** — Festival Grounds quiet state
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `2026-12-22T01:41:21-05:00`
  - `lease_until:` `2026-12-22T03:41:21-05:00`
  - `branch_or_pr:` `none`
  - `done_when:` Festival Grounds shows its quiet (no-event) state correctly when no festival is running, verified on phone and desktop.
  - `notes:` Blocked Dec 22, 2026 ~2:30 AM ET, waiting on Scaler handoff. Current behavior on main `b88cf17`, checked with Playwright on local vite port 4328, desktop 1280x800 and phone 390x844 touch. A fresh Story save is in spring PLANNING with the Bloom Festival on (`syncFestival` in `quest-controller.js` starts the season festival), so Festival Grounds is open then. With no festival (test save: `activeFestival` cleared and `bloom_festival` recorded in `questLedger.festivalsCompleted`), the grounds are closed: `evaluateZoneAccess` blocks on the event gate, and the World Map card reads Locked with "The festival grounds are quiet between events. Come back during a festival!" on both desktop and phone. A save that loads standing in Festival Grounds with no festival keeps `currentZone` `festival_grounds`, but the gate stops the zone loading, so the garden scene is drawn while the minimap says FESTIVAL GROUNDS (desktop and phone). There is no quiet state anywhere: `story-mode/src/scene/zones/festival-grounds.js` always builds the festive dressing (stage and backdrop, banner poles and flags, emissive string lights, hay bales, coloured ground patches, booths, steward stall), and nothing reads `activeFestival` to change it. Dave's Dec 6 pick was "Festival Grounds open/quiet" (open between festivals, shown quiet). Split needed. Scaler: (1) `story-mode/src/scene/zones/festival-grounds.js`, add a quiet variant (mowed grass, locked bandstand per the WORLD_MAP description; hide flags, string lights, booths, steward stall) chosen from the save's `activeFestival`; (2) `story-mode/src/main.js` start-zone load and `story-mode/src/scene/zone-manager.js` `transitionTo`, so a save standing in the grounds with no festival shows the quiet grounds (or is moved to the Village) instead of the garden scene under the Festival Grounds minimap label. Grow Light, after Scaler: (3) `specs/WORLD_MAP.json` `zones.festival_grounds.gate`, drop or relax the `activeFestival` event gate so the grounds open between festivals, then regenerate `story-mode/src/server/authority-world-tables.js` (`scripts/generate-authority-tables.mjs`) so authority travel agrees; (4) `story-mode/src/scene/village/village-signs.js` `lockLine` and World Map lock text only if the gate stays for some cases; (5) tests for quiet vs festive and saves. Opening the gate before the quiet variant exists would show full festival dressing between festivals, so no Grow Light change was shipped. No code changed.

- [x] **Q-013** — Visited-only fast travel
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T02:07:43-05:00`
  - `lease_until:` `2026-12-22T04:07:43-05:00`
  - `branch_or_pr:` `main` (verified, no code change)
  - `done_when:` Fast travel offers only places the save has visited; unvisited places are not offered; saves keep working; covered by tests.
  - `notes:` Done Dec 22, 2026 ~2:25 AM ET: already built on main `907c1a7`, verified, no code change. The World Map sheet (`story-mode/src/ui/world-map.js`, Grow Light panel) enables Travel on a card only when the zone is not current, allowed, visited in `worldState.visitedZones`, and not an interior; an allowed unvisited zone shows a disabled "Not visited". The drawn map nodes (`world-map-graph.js`) become travel buttons only when status is visited. Playwright on local vite port 4328, desktop 1280x800 and phone 390x844 touch, same results on both: a fresh save offers no Travel (The Village and Festival Grounds read "Not visited" and are disabled, the rest Locked, Your Cottage "Through your garden"); clicking The Village node while unvisited stays in player_plot. After adding `village` to the save's visitedZones and reloading, The Village card reads Travel and its node "Travel to The Village, visited"; clicking it arrives in village. After another reload the save loads in village and Your Garden is offered as Travel, so visited places persist across saves. Tests: world-map.test.js "fast travel only offers a zone after it has been visited"; world-map-graph.test.js "only open, non-current zones are travel buttons" and "a locked node in the sheet never travels"; save.test.js and save-envelope.test.js. Targeted 4 files / 46 tests passed; npm test 174 files / 1530 tests passed; npm run build passed. No Scaler files touched.

## Verification gaps (device or decision needed)

- [ ] **Q-014** — Cottage and garden return loop on a physical phone
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Cottage entry, exit, camera and resuming garden play pass on a physical phone.
  - `notes:` Blocked: needs a physical phone. Automated 390x844 check passed Dec 11.

- [ ] **Q-015** — Crossword launch and saved progress on the Galaxy Note 20
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Crossword launches and keeps saved progress on the physical Galaxy Note 20 without clearing data.
  - `notes:` Blocked: needs the physical Galaxy Note 20.

- [ ] **Q-016** — Journal and game backup restores across origins
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Both backup types restore independently across origins with safe test data; source/destination origins, versions and results recorded.
  - `notes:` needs Dave: options are in the Notion row (Jan 2, 2027). One is a local restore test that does not need the cutover.

## Proposed housekeeping

- [x] **Q-017** — Review unmerged branch `claude/walter-slow-gpu-1221` (`d18ffc0`) (proposed)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T01:39:01-05:00`
  - `lease_until:` `2026-12-22T03:39:01-05:00`
  - `branch_or_pr:` `claude/walter-slow-gpu-1221` `d18ffc0` (reviewed, not merged)
  - `done_when:` Review recorded: whether `d18ffc0` ("Let the Village e2e GPU gates pass on a slow-GPU runner") is correct and should land, and whether it touches workflows or Scaler files.
  - `notes:` Reviewed Dec 22, 2026 ~1:50 AM ET. Branch tip `d18ffc0`, one commit on `8bad649`; merges cleanly into current `main` (`git merge-tree` exit 0, none of the 7 files changed on main since). Files: `.github/workflows/test.yml` (sets `GOS_SLOW_GPU` for runners named in `GARDEN_OS_SLOW_GPU_RUNNERS`, default walter-garden-os; GPU gates job limit 30 -> 60 min), `tests/slow-gpu.mjs` (new: slow GPU = 1 screenshot lane, waits x3, `waitForRenderedFrames`), `tests/slow-gpu.test.mjs` (new, 3 tests), `tests/story-mode-screenshot-regression.mjs` (every wait timeout through `scaledTimeout`, 4 fixed settle sleeps replaced by frame waits), `story-mode/tests/seamless-e2e.mjs` (waitZone 90 s and walk 120 s scaled), `scripts/verify-all.mjs`, `CHANGELOG.md`. Local check of branch merged with main: slow-gpu tests 3/3, story-mode npm test 174 files / 1530 tests, build passed. Assessment: the approach is sound and screenshots, assertions and budgets are unchanged, but it touches `.github/workflows/test.yml` and is CI/GPU test-runner performance work, outside Grow Light lane, so not merged by Grow Light. Recommendation: Scaler (3D) or whoever owns CI runners decides; landing looks safe. Minor notes: on fast runners the 4 replaced settle sleeps now wait for frames instead of 250/500 ms, a small behaviour change for every runner; one dialogue poll sleep is scaled (x3 on slow); `waitForRenderedFrames` returns at once if `getLoopStats` is missing. Scaler ping needed for the merge decision.

- [x] **Q-018** — Verify planner short crop ID conversion (proposed)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-22T01:34:21-05:00`
  - `lease_until:` `2026-12-22T03:34:21-05:00`
  - `branch_or_pr:` `main` (verification only, no code change)
  - `done_when:` Confirmed whether the planner normalizes legacy short crop IDs (tom, bas, let, rad, ...) to `specs/CROP_SCORING_DATA.json` IDs at runtime, with evidence.
  - `notes:` Verified Dec 22, 2026 ~1:45 AM ET on `main`: the planner does NOT rewrite legacy short IDs; it resolves them through aliases at runtime. `garden-planner-v5.html` defines `LEGACY_CROP_IDS` (tom->cherry_tom, bas->basil, let->lettuce, rad->radish, car->carrot, pep->pepper, cuc->slicing_cucumber, kal->kale, oni->onion, spi->spinach, chv->chives, mar->marigold) and `normalizeCatalogPayload` copies each spec crop onto its short alias key in `CROPS`, so `getCrop(shortId)` returns the spec crop. Local browser check (static server port 4328, Playwright): seeded `gos.bed.q018-legacy` with the 12 short IDs plus `cherry_tom`; after reload the stored IDs were unchanged (still tom, bas, let, ...), every cell rendered its spec crop name and a suitability score (e.g. r0c0 tom -> "Cherry Tomato (climbing) ... suitability 8.2 of 10", r0c2 let -> "Leaf Lettuce"), and no "Unknown crop" appeared. Side finding, not changed: because the aliases stay in `CROPS`, the bed edit toolbar lists some crops twice (Carrots, Kale, Slicing Cucumber, Leaf Lettuce, Spinach, Onions, Basil, Peppers, Marigold, Cherry Tomato). Evidence: /workspace/gl30-queue/q018-planner.png, q018.mjs.

---

## Security

- [x] **Q-019** Resolve four Daybreak priority findings
  - status: done
  - claimed_by: codex:air
  - claimed_at: 2026-12-26T10:10:11+00:00
  - lease_until: none
  - Scope covers archived planner links, CI runner isolation, sync revocation and backup destinations. Verify with regression tests.
  - notes: Done 2026-12-26 in [65e4997](https://github.com/DaveHomeAssist/garden-os/commit/65e4997) and [4104e4d](https://github.com/DaveHomeAssist/garden-os/commit/4104e4d), checks passed. Follow-up check: Q-021.

- [x] **DAYBREAK-authority-redis-growth** — Daybreak follow-up (details in Notion)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-29T05:33:53-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main`
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` [e9ea036](https://github.com/DaveHomeAssist/garden-os/commit/e9ea0367717de030efb33e115b7f6e93b4b654ce), regression test added.

- [ ] **DAYBREAK-cloudflare-session-allocation** — Daybreak follow-up (details in Notion)
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` See `garden-os/DAYBREAK-cloudflare-session-allocation` in DB, Agent Work Queue. This repository is public, so keep the finding's details out of this file. Added 2026-12-28. Claim released 2027-01-01, no code change merged: blocked on a decision from Dave, recorded in Notion.

- [x] **DAYBREAK-concurrent-authority-actions** — Daybreak follow-up (details in Notion)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-29T05:49:15-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main`
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` [ce86b7c](https://github.com/DaveHomeAssist/garden-os/commit/ce86b7cc5303b49570137a1c680ef04035b101e4), regression test added.

- [x] **DAYBREAK-content-pack-labels** — Daybreak follow-up (details in Notion)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-29T06:03:43-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main`
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` [7b8f7b9](https://github.com/DaveHomeAssist/garden-os/commit/7b8f7b9b090ac0082af8bd193ca25a91d4af9bc4), regression test added.

- [x] **DAYBREAK-server-foraging** — Server-checked foraging (supersedes blocked DAYBREAK-public-add-item)
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-29T08:57:49-05:00`
  - `lease_until:` `2026-12-29T10:57:49-05:00`
  - `branch_or_pr:` `main` (direct push, `486dd0d`)
  - `done_when:` The authority decides forage outcomes itself (spot and zone, cooldown, loot roll from the content pack tables, foraging level from server-held state), the public add-item path no longer grants client-named items, client foraging uses the server-checked path when an authority is configured, offline play and saves are unchanged, with regression tests on `main`. Approved by Dave Dec 29, 2026 8:54 AM ET as its own job.
  - `notes:` Added 2026-12-29. Supersedes `DAYBREAK-public-add-item`, which was blocked earlier today pending this design change. Done 2026-12-29 in [486dd0d](https://github.com/DaveHomeAssist/garden-os/commit/486dd0d): server-checked foraging with regression tests on main and green CI. Verified live 2026-12-29 on https://davehomeassist.github.io/garden-os/story-mode/ (build acd5460, contains 486dd0d): foraging in three zones persisted after reload.

- [x] **DAYBREAK-public-add-item** — Daybreak follow-up (details in Notion)
  - `status:` `done`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `main` (direct push, `486dd0d`)
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` See `garden-os/DAYBREAK-public-add-item` in DB, Agent Work Queue. Blocked 2026-12-29: the fix needs a design change larger than this follow-up; reason is in Notion. Resolved 2026-12-29 by `DAYBREAK-server-foraging` in [486dd0d](https://github.com/DaveHomeAssist/garden-os/commit/486dd0d); regression tests on main, green CI, and live Story Mode smoke test passed.

- [x] **DAYBREAK-sprite-viewer-metadata** — Daybreak follow-up (details in Notion)
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-28T06:11:00+00:00`
  - `lease_until:` `2026-12-28T08:11:00+00:00`
  - `branch_or_pr:` `main` (direct push, `2c87985`)
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` See `garden-os/DAYBREAK-sprite-viewer-metadata` in DB, Agent Work Queue. This repository is public, so keep the finding's details out of this file. Added 2026-12-28.

- [ ] **DAYBREAK-sync-creation-limiter** — Daybreak follow-up (details in Notion)
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` The matching Notion row's done condition is met, with a regression test on `main`.
  - `notes:` See `garden-os/DAYBREAK-sync-creation-limiter` in DB, Agent Work Queue. Blocked 2026-12-29: the fix needs a Cloudflare change; reason is in Notion. Dave decided 2026-12-29: Durable Object limiter goes in with the first garden-os-sync worker deploy (the deploy itself still needs his yes)

- [x] **Q-021** — Record the Cloudflare sync worker deployment state
  - `status:` `done`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` The deployment state is recorded in the matching Notion row.
  - `notes:` Done 2026-12-28; result recorded in Notion (read-only check)

## Story Mode follow-ups

- [x] **Q-020** — Finish right-click inspect coverage in Story Mode
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-28T05:15:00+00:00`
  - `lease_until:` `2026-12-28T07:15:00+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` The right-click menu works in Story chapters, walks around the bed, opens an inspect sheet for bed cells, and covers the drawn scenery in the yard, cottage, village and outer zones.

- [x] **Q-022** — Walk to a spot by clicking the Story Mode minimap
  - `status:` `done`
  - `claimed_by:` `claude:cloud-minimap`
  - `claimed_at:` `2026-12-28T05:15:33+00:00`
  - `lease_until:` `2026-12-28T07:15:33+00:00`
  - `branch_or_pr:` `main` `0d2de99`
  - `done_when:` Clicking or tapping the minimap walks the gardener there in the Village, the cottage and the outer zones, and the World Map opens from its own Map button.
  - `notes:` Done Dec 28, 2026 in `0d2de99`, deployed with Q-020 in `9d2d1ed` (Tests and Pages green). Clicking the minimap walks there, snapping to a station, exit, forage spot or neighbour under the pointer; the World Map opens from the Map button or M. Checked in a local browser in the Village (desktop and 390x844 touch) and the cottage; the Meadow and other outer zones share the cottage's walk path and were not walked separately.

- [x] **Q-023** — Draw the seed vendor booth and market notice board
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-28T05:58:00+00:00`
  - `lease_until:` `2026-12-28T07:58:00+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` Both `specs/WORLD_MAP.json` objects are drawn in their zones, open an inspect sheet by right click, and have regression tests on `main`.
  - `notes:` Follow-up from Q-020. Touches the Greenhouse and Market Square scenes and the scenery inspect data only.

- [x] **Q-024** — Fix the Free Play season test failure on festival pop-ups
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-28T05:58:00+00:00`
  - `lease_until:` `2026-12-28T07:58:00+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` The cause is identified and fixed in the right layer, with a focused regression and the season checks still running.
  - `notes:` The failure predates Q-020 (reproduced at `e354236`). Cause: the test banned festival pop-ups as campaign text, but festivals are a world event Free Play shares.

- [x] **Q-025** — Land the unmerged backpack keyboard fix
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-29T11:36:00+00:00`
  - `lease_until:` `2026-12-29T13:36:00+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` Enter on a focused backpack tab, Close, Use or Drop button works that button instead of using the selected item, with regression tests on `main`.
  - `notes:` From Dave's Dec 29, 2026 request to deploy all green work. The fix sat on `codex/backpack-keyboard` (`4921cad`, Nov 1) and never had a PR; the bug was still on `main`. npm test 187 files / 1623 tests, build, and village-e2e passed.

- [x] **Q-026** — Finish the requests dropped since Dec 11
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-29T11:48:01+00:00`
  - `lease_until:` `2026-12-29T13:48:01+00:00`
  - `branch_or_pr:` `main` `84e295f`, `dd37f45`
  - `done_when:` Painting keeps planting details through erase and undo, How It Thinks states the season fit the game scores with, CLAUDE.md matches Dave's push rule, minimap click-to-walk is checked in every outer zone, and the three-season Free Play test passes.
  - `notes:` From Dave's Dec 29, 2026 request to finish what was forgotten. Touches `garden-painting.html`, `how-it-thinks-v5.html`, `CLAUDE.md` and tests; no camera files. Done Dec 29, 2026. Painting undo is issue 075. Minimap walks: 18 of 18 across the six outer zones on desktop, plus phone taps in the Meadow and Market Square; the streamed Meadow (`?seamless=1`) was not walked. Free Play: spring, summer and fall pass with all 32 squares planted each season; the run exposed Calvin's prompt blocking bed squares, fixed as issue 078. Waiting on Dave: issues 073, 076 and 077. npm test 187 files / 1626 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI).

- [x] **Q-027** — Score season fit from each crop's own multiplier everywhere the spec applies
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-29T13:47:54+00:00`
  - `lease_until:` `2026-12-29T15:47:54+00:00`
  - `branch_or_pr:` `main` `0ab6a73`
  - `done_when:` `specs/SCORING_RULES.md` gives one season fit rule (section 5c), and the v4 season simulator and Fairness Tester score by it, with a regression on `main`.
  - `notes:` Dave chose section 5c on Dec 29, 2026 (issue 076). Story Mode scores are identical before and after for all 51 crops. npm test 1628 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI). Follow-up: issue 079, the Fairness Tester season cutoff.

- [x] **Q-028** — Put the E interactions in the Story Mode right-click menu
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-29T08:57:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main` [cedd13d](https://github.com/DaveHomeAssist/garden-os/commit/cedd13d38a4231b5d06d8100e1678d5141cfb54d)
  - `done_when:` Right-clicking (or long-pressing) in Story Mode while an E prompt is showing lists that E action with the same label, choosing it runs the same handler as pressing E, nothing is listed when no E prompt shows, every existing menu entry stays, and the change is live on story-mode with tests green.
  - `notes:` Dave asked Dec 29, 2026 8:55 AM ET: "also the right click menu should inclue the "e" interactions". Completed 2026-12-29. Local suite passed: 189 files, 1,644 tests. Verified live on https://davehomeassist.github.io/garden-os/story-mode/ at build e3ebe25: desktop 1280x720 right-click and phone 390x844 long-press both list "Travel: Your Garden", and choosing it travels to the garden just like pressing E; no E entry appears when no E prompt shows. https://mixmash.games/garden/ loads Story Mode.

- [x] **Q-029** — Move every village garden plot from the front yard to the backyard
  - `status:` `done`
  - `claimed_by:` `grokbot:grow-light`
  - `lease_until:` `2026-12-29T11:05:00-05:00`
  - `claimed_at:` `2026-12-29T09:05:00-05:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` Every plot (home and np_1..np_6) sits behind its house, inside bounds, clear of buildings, props, paths and other plots; the player can walk from the street to each backyard plot and back out; signs stay at the street; layout validator and full suite pass; live on story-mode.
  - `notes:` Dave asked Dec 29, 2026 8:57 AM ET why the plots are in the front yards, then said to move them. Data change in `story-mode/src/data/village-placements.json`; no camera files. Completed 2026-12-29 in [280d197](https://github.com/DaveHomeAssist/garden-os/commit/280d197). Live on https://davehomeassist.github.io/garden-os/story-mode/ (build 280d197) and https://mixmash.games/garden/: new story to the Village, desktop 1440x900 and phone 390x844 touch; home plot, np_1 and np_3 sit behind the houses, were entered and exited, and the exit spots are sensible. On phone, the gardener at the Village arrival / home exit spot is mostly covered by the arrival toast.

- [x] **Q-030** — Raise the Fairness Tester season flexibility cutoff
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2026-12-30T21:45:15+00:00`
  - `lease_until:` `2026-12-30T23:45:15+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` The season flexibility test separates crops again under the section 5c scores, with a regression on `main`.
  - `notes:` Dave approved raising the cutoff on Dec 30, 2026 (issue 079). Cutoff is now 6.0: four crops show as summer only, 16 still pass all year. npm test 1684 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI).

- [x] **Q-031** — Compare each crop to its own best season in the Fairness Tester
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-01T08:04:12+00:00`
  - `lease_until:` `2027-01-01T10:04:12+00:00`
  - `branch_or_pr:` `main` (direct push)
  - `done_when:` A season counts as viable when it scores within 0.5 points of that crop's best season, with a regression on `main`.
  - `notes:` Dave chose this on Jan 1, 2027. Replaces the fixed cutoff from Q-030 (issue 079). Seven crops show one season, ten two, three all. npm test 1713 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI).

- [x] **Q-035** — Retest ARIA walk-up, tablet quest header and docked Skills prompts
  - `status:` `done`
  - `claimed_by:` `claude:cloud-tablet`
  - `claimed_at:` `2027-01-02T04:16:45+00:00`
  - `lease_until:` `2027-01-02T06:16:45+00:00`
  - `branch_or_pr:` `main` `565720a`
  - `done_when:` Each of the three backlog bugs is retested on current `main` at the filed sizes; any that still reproduces is fixed with a regression test, and its backlog row carries the evidence.
  - `notes:` Done Jan 2, 2027 in `565720a` (Tests, Pages and post-deploy smoke passed), from Dave's Jan 2 sprint request. ARIA walk-up (4 sizes) and the quest header (6 sizes, Story and Free Play) no longer reproduce. Yard prompts stay on screen with Skills docked, but the objective banner still ran under the panel (Q-004's note had missed it); fixed as issue 084. New browser check: `story-mode/tests/tablet-yard-e2e.mjs`. npm test 197 files / 1793 tests, build and verify-all passed (GPU screenshot gates skipped). Not checked on a real tablet or phone.

- [x] **Q-033** — Add open and close sounds to Story Mode windows (issue 057)
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-02T04:17:08+00:00`
  - `lease_until:` `2027-01-02T06:17:08+00:00`
  - `branch_or_pr:` `main` [d8232f3](https://github.com/DaveHomeAssist/garden-os/commit/d8232f3a7ca04283eabd9df4c97a726b072121a3)
  - `done_when:` Journal, story log, gardener profile and the other Story Mode windows play one soft sound when opened and one when closed, mute and volume settings still apply, with regressions, and the change is live.
  - `notes:` Dave's Jan 1, 2027 sprint. GitHub issue [#42](https://github.com/DaveHomeAssist/garden-os/issues/42). Done Jan 2, 2027 UTC. `window-sounds.js` plays one sound per window change. npm test 1723 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI); 19 browser steps each played exactly one sound. Deployed with 0fa7adc: [Tests](https://github.com/DaveHomeAssist/garden-os/actions/runs/53248967381), [Pages](https://github.com/DaveHomeAssist/garden-os/actions/runs/53248967258). Not checked by ear or on a phone.

- [x] **Q-032** — Draw the gardener in the remaining outer zones
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-02T04:18:34+00:00`
  - `lease_until:` `2027-01-02T06:18:34+00:00`
  - `branch_or_pr:` `main` `0fa7adc`
  - `done_when:` The gardener is drawn, walks and turns in the Meadow, Greenhouse, Forest Edge, Market Square and Riverside, the streamed Meadow still shows one gardener, with regression tests, and the change is live.
  - `notes:` From Dave's Jan 2, 2027 sprint request (issue 081). PR #146 drew the gardener in Festival Grounds only. Camera behavior is unchanged. Done Jan 2, 2027: all six outer zones share `zone-player.js`. npm test 1760 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI); 18 of 18 minimap walks and the streamed Meadow walk passed locally. The scene budget gate still fails on the Village baselines, as it did before this change. Open: outer zones have no collision, so the gardener can walk through props and is hidden inside a Market Square stall.

- [x] **Q-036** — Reconcile the queue, backlog, open decisions and repo docs with main
  - `status:` `done`
  - `claimed_by:` `claude:cloud-docs`
  - `claimed_at:` `2027-01-02T04:23:12+00:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main` (direct push, docs only)
  - `done_when:` The sprint baseline is recorded, stale queue and backlog rows match commit and test evidence, Dave's open decisions are multiple-choice rows in Notion, the Dec 26 camera branch has a per-change review, and stale repo docs link to commits and runs.
  - `notes:` From Dave's Jan 2, 2027 sprint request. No product code changes. Done Jan 2, 2027: docs in [2e903bb](https://github.com/DaveHomeAssist/garden-os/commit/2e903bb); six backlog rows closed from commit evidence; six new decision rows and two rewritten ones (see Conflicts and open decisions). Dec 26 camera branch [fdbb0d1](https://github.com/DaveHomeAssist/garden-os/commit/fdbb0d1) reviewed: nothing landed, branch kept, reasons in its Notion row. Docs only, so no tests were run.

- [x] **Q-034** — Show only real scoring factors in Painting's placement panel
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-02T04:25:38+00:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main` [c186d8e](https://github.com/DaveHomeAssist/garden-os/commit/c186d8eb80f41fdd1ac692a6ed95811dc95ea7f6)
  - `done_when:` "Why this placement" in Painting lists only factors `gos-suitability-core.js` returns, each once, scores are unchanged, a regression is on `main`, and the change is live.
  - `notes:` From Dave's Jan 2, 2027 sprint request (issue 082). Display only; found by the Jan 1 daily report. Done Jan 2, 2027: the panel lists Sun, Position and Season fit once each. Deployed in `0fa7adc`, which contains it; [Tests](https://github.com/DaveHomeAssist/garden-os/actions/runs/53248967381) and [Pages](https://github.com/DaveHomeAssist/garden-os/actions/runs/53248967258) passed. The new regression also passed on a local copy of the deploy build. The live page was not opened from the cloud container (host blocked).

- [x] **Q-037** — Give outer zone props solid footprints
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-02T04:47:47+00:00`
  - `lease_until:` `2027-01-02T06:47:47+00:00`
  - `branch_or_pr:` `main` `bb8e34d`
  - `done_when:` The gardener walks around the large props in all six outer zones and is never hidden inside a stall; every exit, forage spot, neighbour, quest site, stall, spawn and minimap destination stays reachable; a save standing inside a prop gets out; with regression tests, and the change is live.
  - `notes:` Follow-up from Q-032 in Dave's Jan 2, 2027 sprint (issue 086). Camera behavior is unchanged. Done Jan 2, 2027: footprints are in `specs/WORLD_MAP.json` `blockers`, checked against the drawn models by `zone-footprints.test.js`. npm test 1790 tests, build and verify-all passed (GPU screenshot gates skipped, as on hosted CI); 18 of 18 minimap walks and the 12 streamed Meadow checks passed locally. Tests run 53252330919 passed; the live smoke check passed in Pages run 53253215338, on the next commit `565720a`. Unchecked: these zones on the live site, a real phone.

- [x] **Q-038** — Show the neighbor bonus or penalty in Painting's placement panel
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-02T04:59:08+00:00`
  - `lease_until:` `none`
  - `branch_or_pr:` `main` [006a315](https://github.com/DaveHomeAssist/garden-os/commit/006a31540f5d1a929603822d1974366023251656)
  - `done_when:` "Why this placement" in Painting shows the neighbor adjustment the score uses, scores are unchanged, a regression covers bonus, penalty and no effect, and the change is live.
  - `notes:` Follow-up to Q-034 (issue 082) in Dave's Jan 2, 2027 sprint. Display only. Done Jan 2, 2027: a Neighbors row shows the points touching crops add or take away. [Tests](https://github.com/DaveHomeAssist/garden-os/actions/runs/53251649094) passed on `006a315`; its Pages run was superseded, and the deploy job for `bb8e34d`, which contains it, [succeeded](https://github.com/DaveHomeAssist/garden-os/actions/runs/53252330889) (the Story Mode smoke in that run was cancelled by the next push). The live page was not opened from the cloud container (host blocked).

## Conflicts and open decisions

- #134 and Oaklyn vs Philadelphia are settled: #134 merged Dec 15 (`f79bea3`); Dave chose Oaklyn Dec 15. Some Notion pages still list it as pending.
- The plan's "scrubbed world-map docs" conflicts with Dave's Dec 15 privacy ruling; Q-010 follows the Dec 15 rule.
- Multiple-choice questions for Dave are in `DB | Agent Work Queue`, each with a recommended option (Jan 2, 2027). Row keys: `Q-006` (Clover Street), `Q-007` (Village first tap), `Q-016` (D4/D9 cutover and restore test), `DECISION-daily-maintenance-pages`, `DECISION-crop-id-cleanup` (issue 073), `DECISION-painting-date-stamp` (issue 077), `DECISION-outer-zone-camera`, `DECISION-access-fit-direction` (issue 083), `DECISION-existing-authority-limits`, and the `DAYBREAK-cloudflare-session-allocation` row.
- No caps, quotas, rate limits or other restrictions without Dave's written consent (Jan 2, 2027). Analytics are not removed or disabled.
- Also needs Dave, no row yet: Supabase sign-in and privacy page (off until approved); Oaklyn world plan section 9 questions and its build order "after Dave's yes".
- Notion writes are allowed. Dave never asked for a hold (Dec 24).
