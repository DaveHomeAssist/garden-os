import { FREEPLAY_SAVE_TARGET } from './save-target.js';
import { createGameState, createSandboxState, createSeasonState, createPlannerState } from './state.js';
import { Store } from './store.js';
import {
  deleteCampaign,
  hasSaveTarget,
  listSaves,
  listSavesWithAuthoritySnapshots,
  loadBestAvailableSave,
  loadSeasonState,
  saveCampaign,
  saveSeasonState,
  setActiveSaveSlot,
  subscribeToStoreSaves,
} from './save.js';
import { getCropById, getCropsForChapter, getRecipeById, getRecipes } from '../data/crops.js';
import { getKeepsakeById, getKeepsakeSlots } from '../data/keepsakes.js';
import { createStoryAuthorityPersistence } from '../engine/authority-cache.js';
import { showGameplayGuide } from '../ui/gameplay-guide.js';
import { setButtonInteractive, setElementInteractive } from '../ui/focus-state.js';
import { normalizePlayerProfile } from '../data/player-profile.js';
import { describeSlotsForImportWithSnapshots, exportStoredSlots } from './save-file.js';
import { downloadSaveFile, runImportFlow, showSaveFileError } from '../ui/save-transfer.js';
import { createPlayerProfileEditor } from '../ui/player-profile-editor.js';
import { showLoadingScreen } from '../ui/loading-screen.js';

// Daily Challenge and Speedrun have no implementation and no unlock condition
// anywhere in the code (no chapter, score or flag gates them), so the copy says
// "Coming soon" rather than inventing a requirement. Matches the gameplay
// guide's "Coming soon · Locked in this release" rows.
export const LOCKED_MODE_COPY = {
  daily: 'Daily Challenge · Coming soon. Not available in this release, and nothing in Story Mode unlocks it yet.',
  speedrun: 'Speedrun · Coming soon. Not available in this release, and nothing in Story Mode unlocks it yet.',
};


const GRADE_DOT_CLASS = {
  'A+': 'sparkline-dot--a', A: 'sparkline-dot--a',
  'B+': 'sparkline-dot--b', B: 'sparkline-dot--b',
  'C+': 'sparkline-dot--c', C: 'sparkline-dot--c',
  D: 'sparkline-dot--d',
  F: 'sparkline-dot--f',
};

const GAME_DATA = {
  getCropById,
  getCropsForChapter,
  getRecipeById,
  getRecipes,
  getKeepsakeById,
  getKeepsakeSlots,
};

function getProgressClass(campaign) {
  const entries = campaign.journalEntries ?? [];
  if (!entries.length) return '';
  const lastGrade = entries[entries.length - 1]?.grade ?? '';
  if (['A+', 'A', 'B+', 'B'].includes(lastGrade)) return '';
  if (['C+', 'C'].includes(lastGrade)) return 'progress-mid';
  return 'progress-low';
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createInitialState(slot, savedCampaign, savedSeason = undefined, options = {}) {
  const initialState = savedCampaign?.sandbox ? createSandboxState() : createGameState();

  if (!savedCampaign) {
    initialState.campaign.playerProfile = normalizePlayerProfile(options.playerProfile);
    return initialState;
  }

  Object.assign(initialState.campaign, savedCampaign);
  const savedSeasonState = savedSeason === undefined ? loadSeasonState(slot) : savedSeason;

  if (savedSeasonState) {
    Object.assign(initialState.season, savedSeasonState);
    if (!Array.isArray(savedSeasonState.grid) && Array.isArray(savedSeasonState.grid?.cells)) {
      initialState.season.grid = savedSeasonState.grid.cells;
      initialState.season.gridCols = savedSeasonState.grid.cols;
      initialState.season.gridRows = savedSeasonState.grid.rows;
    }
    initialState.season.campaign = initialState.campaign;
  } else {
    initialState.season = createSeasonState(
      initialState.campaign.currentChapter,
      initialState.campaign.currentSeason ?? 'spring',
      initialState.campaign,
      initialState.season.gridCols,
      initialState.season.gridRows,
    );
  }

  return initialState;
}

// Set when a session is torn down: the authority snapshot queue may still be
// writing. Readers of saved slots wait on it so they never see an old chapter.
let pendingSessionFlush = Promise.resolve();

function waitForSessionFlush() {
  return pendingSessionFlush.catch(() => null);
}

async function createInitialStateFromSave(slot) {
  await waitForSessionFlush();
  const restored = await loadBestAvailableSave(slot);
  return createInitialState(slot, restored.campaign, restored.season);
}

function formatSeasonLabel(season) {
  // Save-derived: may be a number, object or markup in a crafted save (H3).
  if (!season || typeof season !== 'string') return 'Spring';
  return season.charAt(0).toUpperCase() + season.slice(1);
}

function titleSaveSignature(entries) {
  return JSON.stringify(entries.map((entry) => ({
    chapter: entry.chapter ?? null,
    isCorrupt: Boolean(entry.isCorrupt),
    isEmpty: Boolean(entry.isEmpty),
    season: entry.season ?? null,
    slot: entry.slot,
    updatedAt: entry.updatedAt ?? null,
  })));
}

function shouldRefreshTitleSaves(currentEntries, hydratedEntries) {
  return titleSaveSignature(currentEntries) !== titleSaveSignature(hydratedEntries);
}

function dismissTitleScreen(titleScreen, callback) {
  document.body.dataset.storyScreen = 'play';
  // Belt-and-braces: never carry a leftover How To Play blur overlay into play.
  document.querySelectorAll('.title-guide-overlay').forEach((el) => el.remove());
  syncTitleInteractivity(false);
  titleScreen.classList.add('is-exiting');
  // The loading screen covers the fade-out too, so the start never shows a
  // dimmed, empty screen; startSession (main.js) carries it to the first frame.
  showLoadingScreen();
  setTimeout(() => {
    titleScreen.style.display = 'none';
    callback();
  }, 400);
}

function syncTitleInteractivity(isTitle) {
  setElementInteractive(document.getElementById('title-screen'), isTitle);
  setElementInteractive(document.getElementById('hud'), !isTitle);
  setElementInteractive(document.getElementById('phase-dots'), !isTitle);
  setElementInteractive(document.getElementById('panel-container'), !isTitle);
  setElementInteractive(document.getElementById('overlay-container'), !isTitle);
  setElementInteractive(document.getElementById('cutscene-layer'), false);
  setElementInteractive(document.getElementById('pause-menu'), false);
  setElementInteractive(document.getElementById('bug-panel'), false);

  if (isTitle) {
    setButtonInteractive(document.getElementById('fab-bug'), false);
    setButtonInteractive(document.getElementById('fab-plant'), false);
    setButtonInteractive(document.getElementById('fab-backpack'), false);
    setButtonInteractive(document.getElementById('fab-advance'), false);
  }
}

function renderTitleScreen(onStart, { saveEntries = listSaves(), hydrateAuthority = true } = {}) {
  const titleScreen = document.getElementById('title-screen');
  const slotsContainer = document.getElementById('save-slots');
  const modesContainer = document.getElementById('title-modes');
  const actionsContainer = document.getElementById('title-actions');
  if (!titleScreen || !slotsContainer) return;

  document.body.dataset.storyScreen = 'title';
  delete document.body.dataset.season;
  titleScreen.classList.remove('is-exiting');
  titleScreen.style.display = '';
  syncTitleInteractivity(true);

  slotsContainer.innerHTML = saveEntries.map((entry) => {
    if (entry.isCorrupt) {
      return `
        <div class="save-slot-card save-slot-card--corrupt progress-low" data-slot="${entry.slot}">
          <div class="save-slot-label">Slot ${entry.slot + 1}</div>
          <div class="save-slot-empty-copy">This save data is unreadable. Start over or delete the damaged slot.</div>
          <div class="save-slot-empty-label">Save Unreadable</div>
          <div class="save-slot-actions">
            <button type="button" class="save-slot-btn save-slot-btn--primary" data-action="new" data-slot="${entry.slot}">New Game</button>
            <button type="button" class="save-slot-btn save-slot-btn--danger" data-action="delete" data-slot="${entry.slot}">Delete</button>
          </div>
        </div>`;
    }

    if (entry.isEmpty) {
      return `
        <div class="save-slot-card save-slot-card--empty" data-slot="${entry.slot}">
          <div class="save-slot-label">Slot ${entry.slot + 1}</div>
          <div class="save-slot-empty-copy">Start a fresh neighborhood garden ledger.</div>
          <div class="save-slot-empty-label">Empty Slot</div>
          <button type="button" class="save-slot-btn save-slot-btn--primary" data-action="new" data-slot="${entry.slot}">New Game</button>
        </div>`;
    }

    // H3: every value below comes from a save file and is escaped before it
    // reaches innerHTML, so a crafted save cannot inject markup or script.
    const gradeHistory = Array.isArray(entry.gradeHistory) ? entry.gradeHistory : [];
    const sparkline = gradeHistory.map((gh) => {
      const cls = Object.prototype.hasOwnProperty.call(GRADE_DOT_CLASS, gh?.grade) ? GRADE_DOT_CLASS[gh.grade] : '';
      return `<span class="sparkline-dot ${escapeHtml(cls)}" title="Ch${escapeHtml(gh?.chapter ?? '')}: ${escapeHtml(gh?.grade ?? '')}"></span>`;
    }).join('');
    const updatedDate = entry.updatedAt ? new Date(entry.updatedAt) : null;
    const dateStr = updatedDate && Number.isFinite(updatedDate.getTime()) ? updatedDate.toLocaleDateString() : 'unknown';
    const progressCls = getProgressClass(entry.campaign);
    const seasonLabel = formatSeasonLabel(entry.season);
    const gradeLabel = entry.grade ? `Last grade ${entry.grade}` : 'No harvest grade yet';
    const gardenerName = normalizePlayerProfile(entry.playerProfile ?? entry.campaign?.playerProfile).displayName;

    return `
      <div class="save-slot-card save-slot-card--occupied ${progressCls}" data-slot="${entry.slot}">
        <div>
          <div class="save-slot-label">Slot ${entry.slot + 1}</div>
          <div class="save-slot-stamps">
            <span class="save-slot-stamp">${escapeHtml(gardenerName)}</span>
            <span class="save-slot-stamp">${escapeHtml(seasonLabel)}</span>
            <span class="save-slot-stamp">${escapeHtml(gradeLabel)}</span>
          </div>
          <div class="save-slot-chapter">
            <span class="season-emoji">${escapeHtml(entry.seasonEmoji ?? '')}</span>
            ${entry.campaign?.postCampaign || entry.chapter === 99
              ? 'Free Play · story complete'
              : entry.campaign?.complete ? 'Story complete' : `Chapter ${escapeHtml(Math.min(Number(entry.chapter) || 1, 12))}`}
          </div>
          <div class="save-slot-meta">Score ${escapeHtml(entry.score ?? 0)} &middot; Updated ${escapeHtml(dateStr)}</div>
          <div class="save-slot-ledger">
            <span>Quests ${escapeHtml(entry.activeQuests ?? 0)}</span>
            <span>Zones ${escapeHtml(entry.zonesVisited ?? 0)}</span>
            <span>Archive ${gradeHistory.length}</span>
          </div>
          ${sparkline ? `<div class="save-slot-sparkline">${sparkline}</div>` : ''}
        </div>
        <div class="save-slot-actions">
          <button type="button" class="save-slot-btn save-slot-btn--primary" data-action="continue" data-slot="${entry.slot}">Continue</button>
          <button type="button" class="save-slot-btn" data-action="export" data-slot="${entry.slot}" aria-label="Export Slot ${entry.slot + 1} to a file">Export</button>
          <button type="button" class="save-slot-btn save-slot-btn--danger" data-action="delete" data-slot="${entry.slot}">Delete</button>
        </div>
      </div>`;
  }).join('');

  const freshSlots = slotsContainer.cloneNode(true);
  slotsContainer.parentNode.replaceChild(freshSlots, slotsContainer);

  if (modesContainer) {
    const freshModes = modesContainer.cloneNode(false);
    modesContainer.parentNode.replaceChild(freshModes, modesContainer);
    freshModes.setAttribute('role', 'group');
    freshModes.setAttribute('aria-label', 'Choose a play mode');
    freshModes.innerHTML = `
      <button type="button" class="mode-card mode-card--active" data-mode="story" aria-pressed="true">
        <span class="mode-card__lead"><span class="mode-icon" aria-hidden="true">📖</span><span>Story Mode</span></span>
        <span class="mode-desc">3 save slots · local with optional signed backup</span>
      </button>
      <button type="button" class="mode-card mode-card--selectable" data-mode="freeplay" aria-pressed="false">
        <span class="mode-card__lead"><span class="mode-icon" aria-hidden="true">🌿</span><span>Free Play</span></span>
        <span class="mode-desc">Saved independently · resume after refresh</span>
      </button>
      <button type="button" class="mode-card mode-card--selectable" data-mode="planner" aria-pressed="false">
        <span class="mode-card__lead"><span class="mode-icon" aria-hidden="true">📐</span><span>Planner</span></span>
        <span class="mode-desc">Session only · use the main Planner for saved beds</span>
      </button>
      <button type="button" class="mode-card mode-card--locked" data-locked-mode="daily" aria-disabled="true" aria-describedby="mode-availability-note">
        <span class="mode-card__lead"><span class="mode-icon" aria-hidden="true">📅</span><span>Daily Challenge</span></span>
        <span class="mode-soon">Coming soon · not available in this release</span>
      </button>
      <button type="button" class="mode-card mode-card--locked" data-locked-mode="speedrun" aria-disabled="true" aria-describedby="mode-availability-note">
        <span class="mode-card__lead"><span class="mode-icon" aria-hidden="true">⏱</span><span>Speedrun</span></span>
        <span class="mode-soon">Coming soon · not available in this release</span>
      </button>
    `;

    titleScreen.querySelector('.mode-availability-note')?.remove();
    const modeStatus = document.createElement('p');
    modeStatus.className = 'mode-availability-note';
    modeStatus.id = 'mode-availability-note';
    modeStatus.setAttribute('role', 'status');
    modeStatus.setAttribute('aria-live', 'polite');
    freshModes.insertAdjacentElement('afterend', modeStatus);

    let selectedMode = 'story';
    const modeCopy = {
      story: 'Story Mode uses three persistent save slots.',
      freeplay: 'Free Play saves its own world separately from your Story slots.',
      planner: 'Story Planner is session only. Use the main Garden OS Planner to save beds.',
    };

    function explainLockedMode(card) {
      const copy = LOCKED_MODE_COPY[card?.dataset.lockedMode];
      if (!copy) return false;
      modeStatus.textContent = copy;
      return true;
    }

    function selectMode(card, { focus = false } = {}) {
      if (!card) return;
      if (card.getAttribute('aria-disabled') === 'true') {
        if (!explainLockedMode(card)) {
          modeStatus.textContent = `${card.textContent.trim()}: not available in this release.`;
        }
        if (focus) card.focus();
        return;
      }
      selectedMode = card.dataset.mode;
      freshModes.querySelectorAll('.mode-card').forEach((c) => {
        c.classList.toggle('mode-card--active', c.dataset.mode === selectedMode);
        if (c.dataset.mode) {
          c.classList.toggle('mode-card--selectable', c.dataset.mode !== selectedMode);
          c.setAttribute('aria-pressed', String(c.dataset.mode === selectedMode));
        }
      });
      modeStatus.textContent = modeCopy[selectedMode];
      updateSlotsVisibility();
      if (focus) card.focus();
    }

    freshModes.addEventListener('click', (event) => {
      selectMode(event.target.closest('.mode-card'));
    });

    // Locked modes explain themselves on hover and on keyboard focus too, not
    // only on click. freshModes is rebuilt on every title render, so these
    // listeners go away with it.
    freshModes.addEventListener('focusin', (event) => {
      explainLockedMode(event.target.closest('[data-locked-mode]'));
    });
    freshModes.addEventListener('pointerover', (event) => {
      explainLockedMode(event.target.closest('[data-locked-mode]'));
    });

    freshModes.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const cards = [...freshModes.querySelectorAll('[data-mode]')];
      const currentIndex = cards.indexOf(event.target.closest('[data-mode]'));
      if (currentIndex < 0) return;
      event.preventDefault();
      const nextIndex = event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? cards.length - 1
          : (currentIndex + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + cards.length) % cards.length;
      selectMode(cards[nextIndex], { focus: true });
    });

    titleScreen.querySelector('.freeplay-start-btn')?.remove();
    const freeplayBtn = document.createElement('button');
    freeplayBtn.type = 'button';
    freeplayBtn.className = 'save-slot-btn save-slot-btn--primary freeplay-start-btn';
    freeplayBtn.textContent = hasSaveTarget(FREEPLAY_SAVE_TARGET) ? 'Continue Free Play' : 'Start Free Play';
    freeplayBtn.style.display = 'none';
    freeplayBtn.addEventListener('click', async () => {
      freeplayBtn.disabled = true;
      let restored = { campaign: null, season: null };
      try {
        await waitForSessionFlush();
        restored = await loadBestAvailableSave(FREEPLAY_SAVE_TARGET);
      } catch (error) {
        // H2: blocked IndexedDB / storage must not leave the button dead.
        console.warn('[GOS] Free Play save unavailable, starting fresh:', error?.message ?? error);
      }
      const initialState = restored.campaign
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
    freshSlots.parentNode.insertBefore(freeplayBtn, freshSlots.nextSibling);

    titleScreen.querySelector('.planner-start-btn')?.remove();
    const plannerBtn = document.createElement('button');
    plannerBtn.type = 'button';
    plannerBtn.className = 'save-slot-btn save-slot-btn--primary planner-start-btn';
    plannerBtn.textContent = 'Start Unsaved Story Planner';
    plannerBtn.style.display = 'none';
    plannerBtn.addEventListener('click', () => {
      dismissTitleScreen(titleScreen, () => {
        onStart({
          slot: -1,
          viewport: document.getElementById('viewport'),
          initialState: createPlannerState(),
          planner: true,
        });
      });
    });
    freshSlots.parentNode.insertBefore(plannerBtn, freshSlots.nextSibling);

    function updateSlotsVisibility() {
      const isFreeplay = selectedMode === 'freeplay';
      const isPlanner = selectedMode === 'planner';
      freshSlots.style.display = (isFreeplay || isPlanner) ? 'none' : '';
      freeplayBtn.style.display = isFreeplay ? '' : 'none';
      plannerBtn.style.display = isPlanner ? '' : 'none';
    }

    selectMode(freshModes.querySelector('[data-mode="story"]'));
  }

  if (actionsContainer) {
    const guideButton = actionsContainer.querySelector('#title-how-to-play');
    if (guideButton) {
      const freshGuideButton = guideButton.cloneNode(true);
      guideButton.parentNode.replaceChild(freshGuideButton, guideButton);
      freshGuideButton.addEventListener('click', (event) => {
        showGameplayGuide({ launcher: event.currentTarget });
      });
    }

    // Save files (D4 part A): carry saves between origins, e.g. the direct
    // GitHub Pages URL and the mixmash.games embed. These are static
    // index.html buttons, so they are cloned like the guide button above to
    // drop the previous render's listeners instead of stacking them.
    const exportButton = actionsContainer.querySelector('#title-export-saves');
    if (exportButton) {
      const freshExport = exportButton.cloneNode(true);
      exportButton.parentNode.replaceChild(freshExport, exportButton);
      freshExport.addEventListener('click', (event) => {
        void exportFromTitle(null, event.currentTarget);
      });
    }
    const importButton = actionsContainer.querySelector('#title-import-save');
    if (importButton) {
      const freshImport = importButton.cloneNode(true);
      importButton.parentNode.replaceChild(freshImport, importButton);
      freshImport.addEventListener('click', (event) => {
        void importFromTitle(event.currentTarget);
      });
    }
  }

  async function exportFromTitle(slot, launcher) {
    const file = await exportStoredSlots({ slots: Number.isInteger(slot) ? [slot] : null });
    if (!file) {
      await showSaveFileError('There are no saves to export yet. Start a game in a slot first.', { launcher });
      return;
    }
    downloadSaveFile(file, { slot: Number.isInteger(slot) ? slot : null });
  }

  async function importFromTitle(launcher) {
    const result = await runImportFlow({
      // Read slots (incl. IndexedDB snapshots) only after the file picker opened.
      slots: () => describeSlotsForImportWithSnapshots(),
      launcher,
    });
    if (result.ok && document.body.dataset.storyScreen === 'title') {
      renderTitleScreen(onStart);
      document.querySelector(`#save-slots [data-action="continue"][data-slot="${result.slot}"]`)?.focus();
    }
  }

  if (hydrateAuthority) {
    void waitForSessionFlush()
      .then(() => listSavesWithAuthoritySnapshots())
      .then((hydratedEntries) => {
        if (
          document.body.dataset.storyScreen === 'title'
          && !titleScreen.classList.contains('is-exiting')
          && shouldRefreshTitleSaves(saveEntries, hydratedEntries)
        ) {
          renderTitleScreen(onStart, { saveEntries: hydratedEntries, hydrateAuthority: false });
        }
      })
      .catch((error) => {
        console.warn('[GOS] Authority save list unavailable:', error?.message ?? error);
      });
  }

  function beginNewGame(slot, playerProfile) {
    setActiveSaveSlot(slot);
    dismissTitleScreen(titleScreen, () => {
      onStart({
        slot,
        viewport: document.getElementById('viewport'),
        initialState: createInitialState(slot, null, undefined, { playerProfile }),
      });
    });
  }

  function openCharacterCreator(slot) {
    titleScreen.querySelector('.title-profile-setup')?.remove();
    const shell = document.createElement('div');
    shell.className = 'title-profile-setup';
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', 'Choose your gardener');
    const editor = createPlayerProfileEditor({
      initialProfile: normalizePlayerProfile(),
      title: 'Choose Your Gardener',
      subtitle: 'Mom is the default gardener. Change the name, look, or clothes if this is your household.',
      submitLabel: 'Start Story',
      cancelLabel: 'Back',
      onSubmit(profile) {
        shell.remove();
        beginNewGame(slot, profile);
      },
      onCancel() {
        shell.remove();
        titleScreen.querySelector(`[data-action="new"][data-slot="${slot}"]`)?.focus();
      },
    });
    shell.appendChild(editor.element);
    titleScreen.querySelector('.title-screen__poster')?.appendChild(shell);
    editor.focus();
  }

  freshSlots.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const action = button.dataset.action;
    const slot = parseInt(button.dataset.slot, 10);

    if (action === 'delete') {
      if (!confirm(`Delete save in Slot ${slot + 1}? This cannot be undone.`)) return;
      deleteCampaign(slot);
      renderTitleScreen(onStart);
      return;
    }

    if (action === 'export') {
      void exportFromTitle(slot, button);
      return;
    }

    if (action === 'new') {
      openCharacterCreator(slot);
      return;
    }

    if (action === 'continue') {
      button.disabled = true;
      const initialState = await createInitialStateFromSave(slot);
      setActiveSaveSlot(slot);
      dismissTitleScreen(titleScreen, () => {
        onStart({
          slot,
          viewport: document.getElementById('viewport'),
          initialState,
        });
      });
    }
  });
}

function showTitleScreen(onStart) {
  const titleScreen = document.getElementById('title-screen');
  if (titleScreen) {
    titleScreen.classList.remove('is-exiting');
    titleScreen.style.display = '';
  }
  renderTitleScreen(onStart);
}

function initGame(initialState, { slot }) {
  const store = new Store(initialState);
  // H2: if IndexedDB is present but cannot be opened (blocked third-party
  // storage in the mixmash.games iframe, private mode), switch this session to
  // the local save path (localStorage, or memory when that is blocked too).
  let localFallbackUnsubscribe = null;
  function startLocalSaves() {
    if (localFallbackUnsubscribe) return;
    localFallbackUnsubscribe = subscribeToStoreSaves(store, () => slot, {
      shouldPersist: (_nextState, action) => action?.meta?.persist !== false,
    });
    const current = store.getState();
    saveCampaign(current.campaign, slot);
    saveSeasonState(current.season, slot);
  }
  const authorityPersistence = createStoryAuthorityPersistence(store, {
    slot,
    onUnavailable: () => startLocalSaves(),
  });
  const unsubscribePersistence = authorityPersistence.available
    ? () => { localFallbackUnsubscribe?.(); }
    : subscribeToStoreSaves(store, () => slot, {
      shouldPersist: (_nextState, action) => action?.meta?.persist !== false,
    });

  if (!authorityPersistence.available) {
    saveCampaign(initialState.campaign, slot);
    saveSeasonState(initialState.season, slot);
  }

  function persistGameState(state = store.getState()) {
    if (authorityPersistence.available && !localFallbackUnsubscribe) {
      return authorityPersistence.saveSnapshot(state);
    }
    saveCampaign(state.campaign, slot);
    saveSeasonState(state.season, slot);
    return Promise.resolve(null);
  }

  return {
    store,
    data: GAME_DATA,
    persistGameState,
    cleanup() {
      unsubscribePersistence();
      pendingSessionFlush = Promise.resolve(authorityPersistence.cleanup());
    },
  };
}

export {
  initGame,
  waitForSessionFlush,
  showTitleScreen,
};
