# Garden OS Queue (`DaveHomeAssist/garden-os`)

> **How to Claim (Cross-Agent Protocol — Grok Bot, Codex, Claude):**
> Canonical protocol: `/home/box/Dave/queues/CLAIM-PROTOCOL.md`.
> 1. Sync first: `git fetch origin && git pull --rebase origin main`.
> 2. Pick the highest-priority `open` task whose dependencies are `done` (or reclaim a `claimed` task whose `lease_until` is expired by >15m with no branch/PR commits in 30m).
> 3. Set `status: claimed`, `claimed_by: <agent>:<host-or-bot>`, `claimed_at`, `lease_until` (+2h). Commit `queue: claim Q-XXX (<agent>)` and push to `main`. On conflict, rebase and pick another `open` task — never force-push or overwrite an active claim.
> 4. Work on a feature branch (Garden OS standard: tested fast-forward to `main`, no PRs), verify, merge when green, then mark `[x]` / `status: done` (or `status: blocked` with exact blocker) and push `queue: complete Q-XXX (<agent>)`.
> 5. **Never run autonomously:** spending, destructive deletions, external sends, Notion writes (Dec 20 hold), runner registration, or hardware-rig changes.

- **Window:** Mon Dec 21, 2026 – Mon Jan 4, 2027 (2-week scope is an estimate; no capacity figure recorded)
- **Baseline:** `main` at `8bad649` (Oaklyn world plan refresh, Dec 20, 5:43 PM ET; Pages deployed `8bad649`)
- **Sources:** Notion phased plan 12-14 (one-world plan page), Phase 1 verification 12-14, DB | Garden OS | Issue Backlog (7 open rows), `docs/let-it-grow/40-world-narrative/oaklyn-world-plan.md`, Dec 20 village first-click investigation
- **Lanes:** Grow Light = planner/Story Mode, quests, saves, playtests, docs. Scaler (3D) = three.js/engine, `ui-binder.js`, `zone-travel.js`, models, chunks. Mixmash Multiviewer = mixmash.games wrapper. Dave = D1–D9 follow-ups, Supabase/privacy, subdomain cutover.

---

## Phase A: Phase 3 bug fixes

- [ ] **Q-001** — Re-verify the Phase 3 bugs (Q-002..Q-005) on current `main` (proposed)
  - `status:` `claimed`
  - `claimed_by:` `grokbot:grow-light`
  - `claimed_at:` `2026-12-21T23:47:51-05:00`
  - `lease_until:` `2026-12-22T01:47:51-05:00`
  - `branch_or_pr:` `none`
  - `done_when:` Each of Q-002..Q-005 is confirmed still present or already fixed on current `main`, with evidence recorded in that task's `notes:`.
  - `notes:` Phase 1 findings are from `0ab7b9c` (Dec 14). Later commits `0ab7b9c` (Dec 10, ARIA) and `9e7fbf9` (Dec 16, walk-up prompts in every season phase) may have changed them. Verification only; no product code change.

- [ ] **Q-002** — ARIA tap-to-walk stalls at the bed fence (Medium, phone)
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` A normal tap on ARIA walks the gardener to her and Pet ARIA appears, at 390x844 and on desktop.
  - `notes:` Dec 14 on `0ab7b9c`: tap registered as inspect:aria, but the walk went straight and stopped at z=2.55 (ARIA at z=-2.9). Needs a path around the bed or a longer reach. Recheck via Q-001 first. Pathing may touch Scaler files; hand off rather than edit them.

- [ ] **Q-003** — Tablet quest tracker header overlaps the Goals chip
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` "QUESTS" header and "Goals" chip are both readable at tablet sizes (820x1180 portrait and 1180x820 landscape), with a regression test.
  - `notes:` Found Dec 14 on live `0ab7b9c` at 820x1180 touch in the yard; not seen at 390x844. Recheck via Q-001 first.

- [ ] **Q-004** — Tablet Skills dock clips yard prompts
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` With Skills docked on tablet, yard prompts (Enter Cottage, Inspect Cottage Doorstep Pots, Cottage, Rain Barrel) stay fully on screen, legible and tappable, and the objective banner does not run under the docked panel.
  - `notes:` Dec 14 at 1180x820: not reproduced as filed, but Enter Cottage prompt extended 73 px past the left edge and the objective banner ran under the docked panel. Recheck via Q-001 first.

- [ ] **Q-005** — NPC schedule mismatches
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` NPC presence in the Village and yard matches the NPC schedule data for each time/season slot, with a test covering the mismatches found.
  - `notes:` Listed under "To build" on the one-world plan page (phased plan Phase 3). Exact mismatches not itemized there; Q-001 records what is found.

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
  - `notes:` Blocked: no new `player-bug` issues since smoke test #141; not reproduced locally on Dec 20 (`79e0ade`). Top suspect `isTapAwayFromHighlighted` in `ui-binder.js` (Scaler lane). Waiting on a live bug-report issue, Dave's phone repro details, or a go-ahead to hand Scaler the fix.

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

- [ ] **Q-009** — Confirm and wire any remaining D7 dead-end quests
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Every quest in the quest deck can be completed or shows a next step; any remaining dead ends are listed with evidence (and fixed if in Grow Light's lane).
  - `notes:` D7 is recorded as done earlier; this is a verification pass.

- [ ] **Q-010** — Write world-map docs for the repo
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` A repo doc describes the world map (zones, seams, exits, gates) as built, consistent with `specs/WORLD_MAP.json` and the Oaklyn world plan.
  - `notes:` The plan says "scrubbed, no home details"; follow Dave's Dec 15 privacy rule instead: real Oaklyn streets and places stay, only his house numbers or markers of his house are off-limits, and his personal email stays off public surfaces.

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
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Festival Grounds shows its quiet (no-event) state correctly when no festival is running, verified on phone and desktop.
  - `notes:` Phased plan Phase 6. Confirm current behavior first.

- [ ] **Q-013** — Visited-only fast travel
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Fast travel offers only places the save has visited; unvisited places are not offered; saves keep working; covered by tests.
  - `notes:` Phased plan Phase 6. Travel code is partly Scaler lane; keep changes to Grow Light files or hand off.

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
  - `notes:` needs Dave: waits on the D4/D9 cutover decision.

## Proposed housekeeping

- [ ] **Q-017** — Review unmerged branch `claude/walter-slow-gpu-1221` (`d18ffc0`) (proposed)
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `claude/walter-slow-gpu-1221`
  - `done_when:` Review recorded: whether `d18ffc0` ("Let the Village e2e GPU gates pass on a slow-GPU runner") is correct and should land, and whether it touches workflows or Scaler files.
  - `notes:` CI on `d18ffc0` green (Tests 50811303591, Dec 21). Review only unless landing is clearly safe and in lane.

- [ ] **Q-018** — Verify planner short crop ID conversion (proposed)
  - `status:` `open`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` Confirmed whether the planner normalizes legacy short crop IDs (tom, bas, let, rad, ...) to `specs/CROP_SCORING_DATA.json` IDs at runtime, with evidence.
  - `notes:` From Garden OS daily run 2026-12-21 (B2/B3).

---

## Conflicts and open decisions

- #134 and Oaklyn vs Philadelphia are settled: #134 merged Dec 15 (`f79bea3`); Dave chose Oaklyn Dec 15. Some Notion pages still list it as pending.
- The plan's "scrubbed world-map docs" conflicts with Dave's Dec 15 privacy ruling; Q-010 follows the Dec 15 rule.
- needs Dave: D4/D9 garden.mixmash.games cutover (held); Supabase sign-in and privacy page (off until approved); Oaklyn world plan section 9 questions and its build-order "after Dave's yes"; Q-006 seam default vs sign; Q-007 Scaler handoff.
- Notion writes stay paused (Dec 20 hold).
