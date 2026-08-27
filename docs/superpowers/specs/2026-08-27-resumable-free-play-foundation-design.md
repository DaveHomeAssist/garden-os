# Resumable Free Play Foundation Design

**Date:** 2026-08-27  
**Status:** Implementation-ready  
**Scope:** First persistent-world slice for the standalone Free Play mode

## Product Direction

Free Play is a standalone mode and the foundation for Garden OS's long-term
persistent online world. It is not unlocked by Story Mode, does not inherit
Story Mode progress, and does not begin at Chapter 12.

This slice makes one Free Play world resumable on the current browser. It keeps
the existing offline-first behavior and reuses the server-authority cache when
available. Account authentication, cross-device identity, and live multiplayer
are later slices built on this persistence boundary.

## Goals

- A new Free Play world is persisted independently from all three Story Mode
  save slots.
- Returning players can continue the same Free Play world after refresh or a
  later browser session.
- The current season, grid, gardener profile, position, inventory, quests,
  reputation, skills, market, zones, and other existing campaign fields resume
  through the current full-state save contract.
- Free Play retains its current sandbox behavior: an 8x8 bed, all crops
  unlocked, no chapter intro, no campaign planting minimum, and continuous
  seasonal rollover.
- Free Play uses the existing IndexedDB authority journal and optional server
  authority without sharing a Story Mode authority session.
- Existing Story Mode saves, active-slot behavior, Planner mode, and backup
  files remain compatible.

## Non-Goals

- Connecting Free Play to Chapter 12 or any Story Mode outcome.
- User accounts, passwords, OAuth, cross-device cloud saves, or character
  selection.
- Multiple Free Play worlds on one browser.
- Synchronous multiplayer, garden visits, chat, parties, guilds, trading, or
  shared-world simulation.
- Migrating an old `slot: -1` Free Play session; those sessions were never
  persisted and therefore have no durable state to migrate.

## Approaches Considered

### 1. Hidden numeric save slot

Reserve slot 3 for Free Play while keeping Story Mode's visible slots 0-2.

This is the smallest code change, but it leaks Story Mode's slot model into the
persistent-world product. It also makes later character/account identity a
second migration problem.

### 2. Named Free Play save target — selected

Extend the existing save functions to accept the fixed target `freeplay` in
addition to Story Mode slots 0-2. Numeric Story Mode keys stay unchanged;
Free Play receives explicit keys and its own authority-session pointer.

This reuses tested persistence, backup, conflict, and authority paths while
keeping the products independent. A future account/character adapter can map a
server identity to the same save-target interface without rewriting gameplay.

### 3. Account-backed identity immediately

Require authentication and store Free Play solely on the server.

This is ultimately necessary for an MMORPG, but doing it first would combine
authentication, account recovery, privacy, cloud conflict resolution, and
persistence into one release. It would also violate the current offline-first
contract before a local durable baseline exists.

## Save-Target Contract

The save module accepts only these targets:

- Story Mode: integer `0`, `1`, or `2`
- Free Play: string `freeplay`

Arbitrary strings are rejected. This prevents user-controlled key creation and
keeps storage migration bounded.

Existing Story Mode keys remain:

- `gos-story-slot-<n>-campaign`
- `gos-story-slot-<n>-season`
- `gos-story-authority-session-<n>`

Free Play uses:

- `gos-freeplay-campaign`
- `gos-freeplay-season`
- `gos-story-authority-session-freeplay`

The authority session key keeps the existing prefix because it belongs to the
shared authority journal. Its `freeplay` suffix makes the session independent
from all Story Mode slots.

## Runtime Flow

### New world

1. The player chooses Free Play on the title screen.
2. If no valid Free Play save or authority pointer exists, the primary action
   reads `Start Free Play`.
3. The game creates `createSandboxState()` with `campaign.sandbox = true`,
   `campaign.gameMode = "sandbox"`, and chapter sentinel `99`.
4. The session starts with save target `freeplay`.
5. The initial snapshot is persisted immediately, before the player must take
   a gameplay action.

### Returning world

1. The title screen detects either a local Free Play campaign or a Free Play
   authority-session pointer.
2. The primary action reads `Continue Free Play`.
3. On selection, `loadBestAvailableSave("freeplay")` chooses the newest valid
   local or authority snapshot using the existing timestamp rules.
4. A valid sandbox campaign resumes with its saved season and reattached
   campaign reference.
5. If the pointer is stale and no valid state remains, the runtime creates and
   immediately persists a fresh Free Play world rather than loading Story Mode.

### Ongoing persistence

Store actions continue through the existing subscription:

- IndexedDB authority persistence when available.
- Local campaign and season persistence as the fallback.
- Optional remote authority actions through the existing server URL.

## UI Behavior

- Story Mode continues to show its three save cards only.
- Free Play shows one primary action beneath the selected mode:
  `Start Free Play` or `Continue Free Play`.
- Planner remains ephemeral and continues using `slot: -1`.
- The pause menu's save backup, import, profile editor, and delete actions work
  with the named Free Play target.
- Free Play backup filenames use `garden-os-freeplay-<date>.json`; Story Mode
  keeps `garden-os-save-slot-<n>-<date>.json`.
- Destructive pause-menu copy says `Free Play world` instead of `save slot`
  when the active target is Free Play.

## Data and Compatibility

- `campaign.gameMode` is explicitly `sandbox` for newly created Free Play
  worlds. The existing `campaign.sandbox` boolean remains the current runtime
  compatibility flag.
- The campaign schema version does not change because this slice uses existing
  fields and changes only the storage address.
- Story Mode save enumeration remains numeric and never displays the Free Play
  target as a fourth campaign slot.
- Existing numeric backup payloads remain valid. Free Play backups store
  `slot: "freeplay"`, but import writes only to the currently selected compatible
  target rather than trusting the payload's source target. Cross-mode imports
  are rejected so Story campaigns cannot become Free Play worlds and Free Play
  worlds cannot occupy Story slots.

## Error Handling

- Invalid save targets fail closed and do not create storage keys.
- Corrupt local data does not shadow a newer valid authority snapshot.
- A stale authority pointer without a snapshot falls back to a new sandbox
  world; it never creates or resumes a Story Mode campaign.
- Storage quota or IndexedDB failures preserve the existing warning behavior
  and keep the active in-memory session playable.
- Import clears the current target's authority pointer so an older authority
  snapshot cannot overwrite the imported local state.

## Test Strategy

### Save contract

- Round-trip Free Play campaign and season state through the named target.
- Reject unknown string targets and keep Story Mode enumeration at three slots.
- Export, import, and delete the Free Play target without affecting Story Mode.
- Load the newest Free Play authority snapshot through its independent session
  pointer.

### Title and runtime

- A new Free Play selection starts with target `freeplay`, sandbox state, and
  explicit sandbox game mode.
- A saved Free Play selection changes the action label to Continue and restores
  the saved campaign/season.
- Re-rendering the title does not duplicate Free Play controls.
- Planner remains target `-1` and non-persistent.

### Regression and release

- Run focused save, title-screen, authority-cache, and pause-controller tests.
- Run the full Story Mode test suite.
- Run the production build.
- Run the repository verifier before any deployment claim.

## Success Criteria

- Start Free Play, change durable state, refresh, select Free Play, and observe
  the same world state.
- Story Mode's three save slots remain byte-for-byte address-compatible.
- Free Play and Story Mode have different local keys and authority session IDs.
- Delete or import in one mode cannot alter the other mode's state.
- All focused tests, the full Story Mode suite, and the production build pass.

## Next MMORPG Slice

After this foundation ships, the next design slice is portable player identity:
link the local Free Play world to an authenticated account and assign stable
server-owned player, character, and world IDs. That slice precedes social
presence or real-time multiplayer because every networked action must first
have an authenticated owner and authoritative world target.
