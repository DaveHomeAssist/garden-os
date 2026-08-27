# Resumable Free Play Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give standalone Free Play one durable browser-local world that resumes through the existing local/authority persistence pipeline without consuming or modifying a Story Mode save slot.

**Architecture:** Introduce a pure save-target module that recognizes Story Mode slots `0..2` and the single named target `freeplay`. Route save keys, authority-session pointers, title-screen start/continue behavior, and pause-menu backup/delete language through that contract while keeping all existing numeric keys compatible.

**Tech Stack:** Vanilla JavaScript ES modules, localStorage, IndexedDB, the existing optional authority API, Vitest/jsdom, Vite.

---

## File Map

- Create `story-mode/src/game/save-target.js`: fixed save-target identifiers,
  validation, storage-key mapping, display copy, and backup filenames.
- Create `story-mode/src/game/save-target.test.js`: pure contract coverage.
- Modify `story-mode/src/game/save.js`: named-target persistence, restore,
  backup/import/delete, and existence detection.
- Modify `story-mode/src/game/save.test.js`: Free Play round-trip, isolation,
  authority restore, and invalid-target coverage.
- Modify `story-mode/src/engine/authority-cache.js`: accept only persistent save
  targets and create an independent Free Play session pointer.
- Modify `story-mode/src/engine/authority-cache.test.js`: target validation and
  Free Play authority-session coverage.
- Modify `story-mode/src/game/state.js`: mark new sandbox campaigns with the
  existing `gameMode: "sandbox"` value.
- Modify `story-mode/src/game/game-init.js`: Start/Continue Free Play and
  immediate first-snapshot persistence.
- Modify `story-mode/src/game/game-init.test.js`: new-world, resume, fallback,
  and immediate-persistence coverage.
- Modify `story-mode/src/ui/pause-controller.js`: target-aware profile,
  backup/import/delete copy and filenames.
- Modify `CHANGELOG.md`: one user-facing Unreleased entry.
- Modify `docs/HANDOFF.md`: document the independent Free Play save target.

### Task 1: Define the Save-Target Contract

**Files:**
- Create: `story-mode/src/game/save-target.js`
- Create: `story-mode/src/game/save-target.test.js`

- [ ] **Step 1: Write the failing save-target tests**

```js
import { describe, expect, it } from 'vitest';
import {
  FREEPLAY_SAVE_TARGET,
  STORY_SAVE_SLOT_COUNT,
  campaignStorageKey,
  isPersistentSaveTarget,
  isStorySaveSlot,
  saveBackupFilename,
  saveTargetDescription,
  seasonStorageKey,
} from './save-target.js';

describe('save target contract', () => {
  it('keeps exactly three numeric Story Mode slots', () => {
    expect(STORY_SAVE_SLOT_COUNT).toBe(3);
    expect([0, 1, 2].every(isStorySaveSlot)).toBe(true);
    expect(isStorySaveSlot(3)).toBe(false);
    expect(isStorySaveSlot(FREEPLAY_SAVE_TARGET)).toBe(false);
  });

  it('accepts only Story Mode slots and the fixed Free Play target', () => {
    expect(isPersistentSaveTarget(0)).toBe(true);
    expect(isPersistentSaveTarget(FREEPLAY_SAVE_TARGET)).toBe(true);
    expect(isPersistentSaveTarget('another-world')).toBe(false);
    expect(isPersistentSaveTarget(-1)).toBe(false);
  });

  it('maps Free Play to keys that cannot collide with Story Mode', () => {
    expect(campaignStorageKey(0)).toBe('gos-story-slot-0-campaign');
    expect(seasonStorageKey(0)).toBe('gos-story-slot-0-season');
    expect(campaignStorageKey(FREEPLAY_SAVE_TARGET)).toBe('gos-freeplay-campaign');
    expect(seasonStorageKey(FREEPLAY_SAVE_TARGET)).toBe('gos-freeplay-season');
    expect(campaignStorageKey('unknown')).toBeNull();
  });

  it('provides mode-aware copy and backup filenames', () => {
    expect(saveTargetDescription(1)).toBe('save slot');
    expect(saveTargetDescription(FREEPLAY_SAVE_TARGET)).toBe('Free Play world');
    expect(saveBackupFilename(1, '2026-08-27')).toBe('garden-os-save-slot-2-2026-08-27.json');
    expect(saveBackupFilename(FREEPLAY_SAVE_TARGET, '2026-08-27')).toBe('garden-os-freeplay-2026-08-27.json');
  });
});
```

- [ ] **Step 2: Run the test and verify the missing module failure**

Run: `npm test -- src/game/save-target.test.js`

Expected: FAIL because `save-target.js` does not exist.

- [ ] **Step 3: Implement the pure save-target module**

```js
export const STORY_SAVE_SLOT_COUNT = 3;
export const FREEPLAY_SAVE_TARGET = 'freeplay';

export function isStorySaveSlot(target) {
  return Number.isInteger(target) && target >= 0 && target < STORY_SAVE_SLOT_COUNT;
}

export function isPersistentSaveTarget(target) {
  return isStorySaveSlot(target) || target === FREEPLAY_SAVE_TARGET;
}

export function campaignStorageKey(target) {
  if (isStorySaveSlot(target)) return `gos-story-slot-${target}-campaign`;
  if (target === FREEPLAY_SAVE_TARGET) return 'gos-freeplay-campaign';
  return null;
}

export function seasonStorageKey(target) {
  if (isStorySaveSlot(target)) return `gos-story-slot-${target}-season`;
  if (target === FREEPLAY_SAVE_TARGET) return 'gos-freeplay-season';
  return null;
}

export function saveTargetDescription(target) {
  return target === FREEPLAY_SAVE_TARGET ? 'Free Play world' : 'save slot';
}

export function saveBackupFilename(target, stamp) {
  if (target === FREEPLAY_SAVE_TARGET) return `garden-os-freeplay-${stamp}.json`;
  if (isStorySaveSlot(target)) return `garden-os-save-slot-${target + 1}-${stamp}.json`;
  return `garden-os-save-${stamp}.json`;
}
```

- [ ] **Step 4: Run the save-target tests**

Run: `npm test -- src/game/save-target.test.js`

Expected: 1 file passed, 4 tests passed.

- [ ] **Step 5: Commit the contract**

```bash
git add story-mode/src/game/save-target.js story-mode/src/game/save-target.test.js
git commit -m "feat(story-mode): define persistent free play save target"
```

### Task 2: Extend Save/Restore to Free Play

**Files:**
- Modify: `story-mode/src/game/save.js`
- Modify: `story-mode/src/game/save.test.js`

- [ ] **Step 1: Add failing Free Play save tests**

Add `createSandboxState` and the save-target exports to the existing imports,
then add these tests inside `describe('save')`:

```js
it('round-trips Free Play independently from Story Mode slots', () => {
  const state = createSandboxState();
  state.campaign.worldState.currentZone = 'market_square';
  state.season.activeTool = 'water';

  expect(saveCampaign(state.campaign, FREEPLAY_SAVE_TARGET)).not.toBeNull();
  expect(saveSeasonState(state.season, FREEPLAY_SAVE_TARGET)).not.toBeNull();

  expect(loadCampaign(FREEPLAY_SAVE_TARGET)).toMatchObject({
    currentChapter: 99,
    gameMode: 'sandbox',
    sandbox: true,
    worldState: { currentZone: 'market_square' },
  });
  expect(loadSeasonState(FREEPLAY_SAVE_TARGET).activeTool).toBe('water');
  expect(localStorage.getItem('gos-freeplay-campaign')).not.toBeNull();
  expect(localStorage.getItem('gos-story-slot-0-campaign')).toBeNull();
  expect(listSaves()).toHaveLength(3);
});

it('rejects unknown named save targets without writing keys', () => {
  const state = createSandboxState();
  expect(saveCampaign(state.campaign, 'another-world')).toBeNull();
  expect(saveSeasonState(state.season, 'another-world')).toBeNull();
  expect(loadCampaign('another-world')).toBeNull();
  expect(hasSaveTarget('another-world')).toBe(false);
});

it('exports, imports, and deletes Free Play without touching Story Mode', () => {
  const story = createGameState();
  const freePlay = createSandboxState();
  saveCampaign(story.campaign, 0);
  saveCampaign(freePlay.campaign, FREEPLAY_SAVE_TARGET);
  saveSeasonState(freePlay.season, FREEPLAY_SAVE_TARGET);

  const backup = exportSaveSlot(FREEPLAY_SAVE_TARGET);
  deleteCampaign(FREEPLAY_SAVE_TARGET);
  expect(hasSaveTarget(FREEPLAY_SAVE_TARGET)).toBe(false);
  expect(loadCampaign(0)).not.toBeNull();

  expect(importSaveSlot(backup, FREEPLAY_SAVE_TARGET)).toMatchObject({ ok: true });
  expect(loadCampaign(FREEPLAY_SAVE_TARGET).sandbox).toBe(true);
  expect(loadCampaign(0)).not.toBeNull();
});
```

- [ ] **Step 2: Run the save tests and verify failure**

Run: `npm test -- src/game/save.test.js`

Expected: FAIL because the save module rejects `freeplay` and does not export
`hasSaveTarget`.

- [ ] **Step 3: Route persistence through the save-target contract**

In `save.js`, import:

```js
import {
  STORY_SAVE_SLOT_COUNT,
  campaignStorageKey,
  isPersistentSaveTarget,
  isStorySaveSlot,
  seasonStorageKey,
} from './save-target.js';
```

Remove the local `SAVE_SLOTS`, `isValidSlot`, `campaignKey`, and `seasonKey`
definitions. Replace their usages as follows:

```js
// isValidSlot(target) -> isPersistentSaveTarget(target)
// campaignKey(target) -> campaignStorageKey(target)
// seasonKey(target) -> seasonStorageKey(target)
// SAVE_SLOTS -> STORY_SAVE_SLOT_COUNT
```

Keep the active Story Mode slot numeric-only:

```js
export function setActiveSaveSlot(slot) {
  if (!isStorySaveSlot(slot)) return false;
  localStorage.setItem(ACTIVE_SLOT_KEY, String(slot));
  return true;
}
```

Add existence detection without parsing potentially corrupt state:

```js
export function hasSaveTarget(target, storage = globalThis.localStorage) {
  if (!isPersistentSaveTarget(target) || !storage?.getItem) return false;
  return storage.getItem(campaignStorageKey(target)) !== null
    || Boolean(getSessionPointer(target, storage));
}
```

Change the three-slot loops to:

```js
export async function listSavesWithAuthoritySnapshots(options = {}) {
  const authoritySaves = {};
  await Promise.all(Array.from({ length: STORY_SAVE_SLOT_COUNT }, async (_entry, slot) => {
    const authority = await loadAuthoritySnapshotSave(slot, options);
    if (authority?.campaign) authoritySaves[slot] = authority.campaign;
  }));
  return listSaves({ authoritySaves });
}

export function listSaves({ authoritySaves = {} } = {}) {
  const saves = [];
for (let slot = 0; slot < STORY_SAVE_SLOT_COUNT; slot++) {
    const rawCampaign = localStorage.getItem(campaignStorageKey(slot));
    const campaign = loadCampaign(slot) ?? authoritySaves[slot] ?? null;
    if (!campaign) {
      const hasPointer = Boolean(getSessionPointer(slot));
      const isCorrupt = rawCampaign !== null || corruptCampaignSlots.has(slot) || hasPointer;
      saves.push(buildSaveEntry(slot, null, { isCorrupt }));
    } else {
      const rawSeason = localStorage.getItem(seasonStorageKey(slot));
      const seasonCorrupt = rawSeason !== null && loadSeasonState(slot) === null;
      saves.push(buildSaveEntry(slot, campaign, { isCorrupt: seasonCorrupt }));
    }
  }
  return saves;
}
```

Validate deletion before resolving keys:

```js
export function deleteCampaign(target) {
  if (!isPersistentSaveTarget(target)) return false;
  localStorage.removeItem(campaignStorageKey(target));
  localStorage.removeItem(seasonStorageKey(target));
  deleteAuthoritySessionPointer(target);
  corruptCampaignSlots.delete(target);
  corruptSeasonSlots.delete(target);
  return true;
}
```

Preserve the existing public test constant with:

```js
export { STORY_SAVE_SLOT_COUNT as SAVE_SLOTS };
```

- [ ] **Step 4: Run save and save-target tests**

Run: `npm test -- src/game/save-target.test.js src/game/save.test.js`

Expected: both files pass and Story Mode enumeration remains 3 entries.

- [ ] **Step 5: Commit named-target persistence**

```bash
git add story-mode/src/game/save.js story-mode/src/game/save.test.js
git commit -m "feat(story-mode): persist free play independently"
```

### Task 3: Give Free Play Its Own Authority Session

**Files:**
- Modify: `story-mode/src/engine/authority-cache.js`
- Modify: `story-mode/src/engine/authority-cache.test.js`
- Modify: `story-mode/src/game/save.test.js`

- [ ] **Step 1: Write failing authority-target tests**

Add imports for `FREEPLAY_SAVE_TARGET`, then add:

```js
it('persists Free Play under an independent authority session pointer', async () => {
  const indexedDB = createFakeIndexedDB();
  const storage = createLocalStorage();
  const store = new Store(createSandboxState());
  const persistence = createStoryAuthorityPersistence(store, {
    indexedDB,
    slot: FREEPLAY_SAVE_TARGET,
    storage,
  });

  expect(persistence.available).toBe(true);
  expect(storage.getItem('gos-story-authority-session-freeplay')).toBe(persistence.sessionId);
  expect(storage.getItem('gos-story-authority-session-0')).toBeNull();

  await persistence.flush();
  persistence.cleanup();
});

it('rejects unknown authority save targets', () => {
  const persistence = createStoryAuthorityPersistence(new Store(createGameState()), {
    indexedDB: createFakeIndexedDB(),
    slot: 'another-world',
    storage: createLocalStorage(),
  });
  expect(persistence.available).toBe(false);
  expect(persistence.sessionId).toBeNull();
});
```

In `save.test.js`, add this authority snapshot round-trip:

```js
it('restores Free Play from its independent authority snapshot', async () => {
  const indexedDB = createFakeIndexedDB();
  const state = createSandboxState();
  state.campaign.worldState.currentZone = 'forest_edge';
  const sessionId = 'session-freeplay';
  localStorage.setItem(sessionPointerKey(FREEPLAY_SAVE_TARGET), sessionId);

  await writeAuthoritySnapshot({
    indexedDB,
    sessionId,
    slot: FREEPLAY_SAVE_TARGET,
    state,
  });

  const restored = await loadBestAvailableSave(FREEPLAY_SAVE_TARGET, {
    indexedDB,
    storage: localStorage,
  });
  expect(restored.source).toBe('authority');
  expect(restored.campaign).toMatchObject({
    sandbox: true,
    worldState: { currentZone: 'forest_edge' },
  });
});
```

- [ ] **Step 2: Run the focused authority tests and verify failure**

Run: `npm test -- src/engine/authority-cache.test.js src/game/save.test.js`

Expected: the unknown string target is incorrectly accepted until validation is
added.

- [ ] **Step 3: Validate authority persistence targets**

In `authority-cache.js`, import:

```js
import { isPersistentSaveTarget } from '../game/save-target.js';
```

Make pointer construction fail closed:

```js
function sessionPointerKey(saveTarget) {
  if (!isPersistentSaveTarget(saveTarget)) return null;
  return `${SESSION_POINTER_PREFIX}-${saveTarget}`;
}

function ensureSessionPointer(saveTarget, storage = globalThis.localStorage) {
  const safeStorage = storage?.getItem && storage?.setItem ? storage : null;
  const key = sessionPointerKey(saveTarget);
  if (!key) return null;
  const existing = safeStorage?.getItem(key);
  if (existing) return existing;
  const sessionId = randomSessionId();
  safeStorage?.setItem(key, sessionId);
  return sessionId;
}
```

Replace the persistence guard with:

```js
if (!store?.subscribe || !isPersistentSaveTarget(slot) || !journal.available) {
  return {
    available: false,
    cleanup() {},
    drain: async () => ({ sent: 0, acked: 0, pending: 0, online: false }),
    flush: async () => null,
    journal: null,
    saveSnapshot: async () => null,
    sessionId: null,
  };
}
```

- [ ] **Step 4: Run save and authority tests**

Run: `npm test -- src/game/save.test.js src/engine/authority-cache.test.js`

Expected: both files pass, including numeric compatibility and Free Play
session isolation.

- [ ] **Step 5: Commit authority isolation**

```bash
git add story-mode/src/engine/authority-cache.js story-mode/src/engine/authority-cache.test.js story-mode/src/game/save.test.js
git commit -m "feat(story-mode): isolate free play authority state"
```

### Task 4: Start or Resume Free Play from the Title

**Files:**
- Modify: `story-mode/src/game/state.js`
- Modify: `story-mode/src/game/game-init.js`
- Modify: `story-mode/src/game/game-init.test.js`

- [ ] **Step 1: Update title-screen tests for the persistent contract**

Import `createSandboxState`, `saveCampaign`, `saveSeasonState`, and
`FREEPLAY_SAVE_TARGET`. Replace the old `slot: -1` expectation with:

```js
expect(onStart).toHaveBeenCalledWith(expect.objectContaining({
  slot: FREEPLAY_SAVE_TARGET,
  sandbox: true,
  initialState: expect.objectContaining({
    campaign: expect.objectContaining({
      sandbox: true,
      gameMode: 'sandbox',
      currentChapter: 99,
    }),
  }),
}));
```

Add resume coverage:

```js
it('labels and resumes an existing Free Play world', async () => {
  const saved = createSandboxState();
  saved.campaign.worldState.currentZone = 'market_square';
  saved.season.activeTool = 'water';
  saveCampaign(saved.campaign, FREEPLAY_SAVE_TARGET);
  saveSeasonState(saved.season, FREEPLAY_SAVE_TARGET);
  const onStart = vi.fn();

  showTitleScreen(onStart);
  document.querySelector('[data-mode="freeplay"]').click();
  expect(document.querySelector('.freeplay-start-btn').textContent).toBe('Continue Free Play');
  document.querySelector('.freeplay-start-btn').click();
  await vi.runAllTimersAsync();

  expect(onStart).toHaveBeenCalledWith(expect.objectContaining({
    slot: FREEPLAY_SAVE_TARGET,
    initialState: expect.objectContaining({
      campaign: expect.objectContaining({
        sandbox: true,
        worldState: expect.objectContaining({ currentZone: 'market_square' }),
      }),
      season: expect.objectContaining({ activeTool: 'water' }),
    }),
  }));
});
```

Add fallback persistence coverage using `indexedDB = null`:

```js
it('writes the initial Free Play snapshot before the first action', () => {
  vi.stubGlobal('indexedDB', null);
  const initialState = createSandboxState();
  const session = initGame(initialState, { slot: FREEPLAY_SAVE_TARGET });
  expect(localStorage.getItem('gos-freeplay-campaign')).not.toBeNull();
  expect(localStorage.getItem('gos-freeplay-season')).not.toBeNull();
  session.cleanup();
});
```

- [ ] **Step 2: Run the title tests and verify failure**

Run: `npm test -- src/game/game-init.test.js`

Expected: FAIL because the title still sends `slot: -1`, always starts fresh,
and the sandbox game mode remains `story`.

- [ ] **Step 3: Mark new sandbox state explicitly**

In `createSandboxState()` add:

```js
campaign.gameMode = 'sandbox';
```

- [ ] **Step 4: Implement title Start/Continue behavior**

In `game-init.js`, import `FREEPLAY_SAVE_TARGET` and import `hasSaveTarget` from
`save.js`. Make `createInitialState` choose a sandbox-shaped base when restoring:

```js
function createInitialState(slot, savedCampaign, savedSeason = undefined, options = {}) {
  const initialState = savedCampaign?.sandbox ? createSandboxState() : createGameState();

  if (!savedCampaign) {
    initialState.campaign.playerProfile = normalizePlayerProfile(options.playerProfile);
    return initialState;
  }

  Object.assign(initialState.campaign, savedCampaign);
  const defaultCols = initialState.season.gridCols;
  const defaultRows = initialState.season.gridRows;
  const savedSeasonState = savedSeason === undefined ? loadSeasonState(slot) : savedSeason;

  if (savedSeasonState) {
    Object.assign(initialState.season, savedSeasonState);
    initialState.season.campaign = initialState.campaign;
  } else {
    initialState.season = createSeasonState(
      initialState.campaign.currentChapter,
      initialState.campaign.currentSeason ?? 'spring',
      initialState.campaign,
      defaultCols,
      defaultRows,
    );
  }

  return initialState;
}
```

Set the button label at render time:

```js
freeplayBtn.textContent = hasSaveTarget(FREEPLAY_SAVE_TARGET)
  ? 'Continue Free Play'
  : 'Start Free Play';
```

Replace the click handler with:

```js
freeplayBtn.addEventListener('click', async () => {
  freeplayBtn.disabled = true;
  const restored = await loadBestAvailableSave(FREEPLAY_SAVE_TARGET);
  const initialState = restored.campaign?.sandbox
    ? createInitialState(FREEPLAY_SAVE_TARGET, restored.campaign, restored.season)
    : createSandboxState();
  dismissTitleScreen(titleScreen, () => {
    onStart({
      slot: FREEPLAY_SAVE_TARGET,
      viewport: document.getElementById('viewport'),
      initialState,
      sandbox: true,
    });
  });
});
```

Immediately persist fallback sessions in `initGame` after persistence selection:

```js
if (!authorityPersistence.available) {
  saveCampaign(initialState.campaign, slot);
  saveSeasonState(initialState.season, slot);
}
```

The calls fail closed for Planner's `slot: -1`, preserving ephemeral Planner
behavior.

- [ ] **Step 5: Run state/title/save tests**

Run: `npm test -- src/game/save-target.test.js src/game/save.test.js src/game/game-init.test.js`

Expected: all focused files pass.

- [ ] **Step 6: Commit resumable title behavior**

```bash
git add story-mode/src/game/state.js story-mode/src/game/game-init.js story-mode/src/game/game-init.test.js
git commit -m "feat(story-mode): resume free play from the title"
```

### Task 5: Make Pause-Menu Save Actions Mode-Aware

**Files:**
- Modify: `story-mode/src/ui/pause-controller.js`
- Test: `story-mode/src/game/save-target.test.js`

- [ ] **Step 1: Extend pure copy-helper assertions**

Keep the Task 1 filename and description test as the regression contract. Run
it before changing the pause controller:

Run: `npm test -- src/game/save-target.test.js`

Expected: PASS; these helpers are the inputs to the pause UI change.

- [ ] **Step 2: Use save-target helpers in the pause controller**

Import:

```js
import { saveBackupFilename, saveTargetDescription } from '../game/save-target.js';
```

Inside `createPauseController`, add:

```js
const targetDescription = saveTargetDescription(slot);
```

Use `targetDescription` in profile, export-empty, import-confirmation, and delete
copy. Use the helper for downloads:

```js
sheet.querySelector('.read-only-sheet__subtitle').textContent = `Saved with this ${targetDescription}`;
// Player-profile editor subtitle:
subtitle: `These choices update the in-scene character and this ${targetDescription}.`,
// Empty export toast:
showToast(`Nothing saved in this ${targetDescription} to export yet.`, 2200);
link.download = saveBackupFilename(slot, stamp);
// Import confirmation:
if (!confirm(`Replace the ${targetDescription} with the imported backup? Current progress will be overwritten.`)) return;
// Delete confirmation:
if (!confirm(`Delete this ${targetDescription} and return to the title screen? This cannot be undone. Tip: use Export Save Backup first if you want a copy.`)) return;
```

The resulting Free Play strings must read:

```text
Saved with this Free Play world
Nothing saved in this Free Play world to export yet.
Replace the Free Play world with the imported backup?
Delete this Free Play world and return to the title screen?
```

Story Mode retains its existing slot-oriented wording.

- [ ] **Step 3: Run save-target and pause-panel regressions**

Run: `npm test -- src/game/save-target.test.js src/ui/pause-panels.test.js`

Expected: both files pass.

- [ ] **Step 4: Commit target-aware save controls**

```bash
git add story-mode/src/ui/pause-controller.js
git commit -m "fix(story-mode): label free play save controls"
```

### Task 6: Document the Shipped Persistence Boundary

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `docs/HANDOFF.md`

- [ ] **Step 1: Add the Unreleased user-facing change**

Under `## [Unreleased]` → `### Added`, add:

```markdown
- Added resumable Free Play with an independent local and authority-backed save,
  so returning players continue the same sandbox world without consuming a
  Story Mode slot.
```

- [ ] **Step 2: Update the handoff persistence section**

Add this factual note beside the Story Mode save architecture:

```markdown
- Free Play is a standalone persistent mode. It uses the named save target
  `freeplay` (`gos-freeplay-campaign` / `gos-freeplay-season`) and an independent
  authority-session pointer; it is not connected to Story Mode chapter progress.
```

- [ ] **Step 3: Verify documentation formatting**

Run:

```bash
git diff --check -- CHANGELOG.md docs/HANDOFF.md
```

Expected: exit 0 and no output.

- [ ] **Step 4: Commit documentation**

```bash
git add CHANGELOG.md docs/HANDOFF.md
git commit -m "docs: record resumable free play"
```

### Task 7: Full Verification

**Files:**
- Verify only; no planned source changes.

- [ ] **Step 1: Install the locked dependencies**

Run from `story-mode/`: `npm ci`

Expected: Vite `7.1.7` and Vitest `3.2.4` install from the current lockfile.

- [ ] **Step 2: Run focused persistence tests**

Run from `story-mode/`:

```bash
npm test -- src/game/save-target.test.js src/game/save.test.js src/engine/authority-cache.test.js src/game/game-init.test.js src/ui/pause-panels.test.js
```

Expected: all selected files pass with zero failed tests.

- [ ] **Step 3: Run the full Story Mode suite**

Run from `story-mode/`: `npm test`

Expected: zero failed test files and zero failed tests.

- [ ] **Step 4: Build production Story Mode**

Run from `story-mode/`: `npm run build`

Expected: Vite exits 0 and `dist/build-meta.json` is written.

- [ ] **Step 5: Run repository verification**

Run from repo root: `node scripts/verify-all.mjs`

Expected: exit 0 with Story Mode tests, production build, and root regressions
passing.

- [ ] **Step 6: Inspect final scope**

Run:

```bash
git status --short --branch
git diff --stat HEAD~5..HEAD
git log -7 --oneline --decorate
```

Expected: only pre-existing untracked files remain; implementation commits are
on the current branch; no unrelated tracked files changed.

- [ ] **Step 7: Correct any verification failure test-first**

For every failing verification command: capture the exact failure, add or
identify the smallest reproducing regression test, confirm that test fails,
make the smallest correction, rerun the reproducer and the original command,
then commit the verified correction with a `fix(story-mode): ...` message.
