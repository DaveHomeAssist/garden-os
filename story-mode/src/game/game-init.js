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
import { FREEPLAY_SAVE_TARGET } from './save-target.js';
import { getCropById, getCropsForChapter, getRecipeById, getRecipes } from '../data/crops.js';
import { getKeepsakeById, getKeepsakeSlots } from '../data/keepsakes.js';
import { createStoryAuthorityPersistence } from '../engine/authority-cache.js';
import { showGameplayGuide } from '../ui/gameplay-guide.js';
import { setButtonInteractive, setElementInteractive } from '../ui/focus-state.js';
import { normalizePlayerProfile } from '../data/player-profile.js';
import { createPlayerProfileEditor } from '../ui/player-profile-editor.js';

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
    .replace(/"/g, '&quot;');
}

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
    if (!Array.isArray(savedSeasonState.grid) && Array.isArray(savedSeasonState.grid?.cells)) {
      initialState.season.grid = savedSeasonState.grid.cells;
      initialState.season.gridCols = savedSeasonState.grid.cols ?? defaultCols;
      initialState.season.gridRows = savedSeasonState.grid.rows ?? defaultRows;
    }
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

async function createInitialStateFromSave(slot) {
  const restored = await loadBestAvailableSave(slot);
  return createInitialState(slot, restored.campaign, restored.season);
}

function formatSeasonLabel(season) {
  if (!season) return 'Spring';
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
  syncTitleInteractivity(false);
  titleScreen.classList.add('is-exiting');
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

    const sparkline = (entry.gradeHistory ?? []).map((gh) => {
      const cls = GRADE_DOT_CLASS[gh.grade] ?? '';
      return `<span class="sparkline-dot ${cls}" title="Ch${gh.chapter}: ${gh.grade}"></span>`;
    }).join('');
    const dateStr = entry.updatedAt ? new Date(entry.updatedAt).toLocaleDateString() : 'unknown';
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
            <span class="save-slot-stamp">${seasonLabel}</span>
            <span class="save-slot-stamp">${gradeLabel}</span>
          </div>
          <div class="save-slot-chapter">
            <span class="season-emoji">${entry.seasonEmoji}</span>
            Chapter ${entry.chapter}
          </div>
          <div class="save-slot-meta">Score ${entry.score} &middot; Updated ${dateStr}</div>
          <div class="save-slot-ledger">
            <span>Quests ${entry.activeQuests}</span>
            <span>Zones ${entry.zonesVisited}</span>
            <span>Archive ${(entry.gradeHistory ?? []).length}</span>
          </div>
          ${sparkline ? `<div class="save-slot-sparkline">${sparkline}</div>` : ''}
        </div>
        <div class="save-slot-actions">
          <button type="button" class="save-slot-btn save-slot-btn--primary" data-action="continue" data-slot="${entry.slot}">Continue</button>
          <button type="button" class="save-slot-btn save-slot-btn--danger" data-action="delete" data-slot="${entry.slot}">Delete</button>
        </div>
      </div>`;
  }).join('');

  const freshSlots = slotsContainer.cloneNode(true);
  slotsContainer.parentNode.replaceChild(freshSlots, slotsContainer);

  if (modesContainer) {
    const freshModes = modesContainer.cloneNode(false);
    modesContainer.parentNode.replaceChild(freshModes, modesContainer);
    freshModes.innerHTML = `
      <div class="mode-card mode-card--active" data-mode="story">
        <span class="mode-icon">📖</span>
        <span>Story Mode</span>
      </div>
      <div class="mode-card mode-card--selectable" data-mode="freeplay">
        <span class="mode-icon">🌿</span>
        <span>Free Play</span>
      </div>
      <div class="mode-card mode-card--selectable" data-mode="planner">
        <span class="mode-icon">📐</span>
        <span>Planner</span>
        <span class="mode-desc">Design your bed. See instant score feedback. No seasons, no pressure.</span>
      </div>
      <div class="mode-card mode-card--locked">
        <span class="mode-icon">📅</span>
        <span>Daily Challenge</span>
        <span class="mode-lock">🔒</span>
        <span class="mode-soon">Coming Soon</span>
      </div>
      <div class="mode-card mode-card--locked">
        <span class="mode-icon">⏱</span>
        <span>Speedrun</span>
        <span class="mode-lock">🔒</span>
        <span class="mode-soon">Coming Soon</span>
      </div>
    `;

    let selectedMode = 'story';
    freshModes.addEventListener('click', (event) => {
      const card = event.target.closest('[data-mode]');
      if (!card || card.classList.contains('mode-card--locked')) return;
      selectedMode = card.dataset.mode;
      freshModes.querySelectorAll('.mode-card').forEach((c) => {
        c.classList.toggle('mode-card--active', c.dataset.mode === selectedMode);
        if (c.dataset.mode && !c.classList.contains('mode-card--locked')) {
          c.classList.toggle('mode-card--selectable', c.dataset.mode !== selectedMode);
        }
      });
      updateSlotsVisibility();
    });

    titleScreen.querySelector('.freeplay-start-btn')?.remove();
    const freeplayBtn = document.createElement('button');
    freeplayBtn.type = 'button';
    freeplayBtn.className = 'save-slot-btn save-slot-btn--primary freeplay-start-btn';
    freeplayBtn.textContent = hasSaveTarget(FREEPLAY_SAVE_TARGET)
      ? 'Continue Free Play'
      : 'Start Free Play';
    freeplayBtn.style.display = 'none';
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
    freshSlots.parentNode.insertBefore(freeplayBtn, freshSlots.nextSibling);

    titleScreen.querySelector('.planner-start-btn')?.remove();
    const plannerBtn = document.createElement('button');
    plannerBtn.type = 'button';
    plannerBtn.className = 'save-slot-btn save-slot-btn--primary planner-start-btn';
    plannerBtn.textContent = 'Start Planner';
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

    updateSlotsVisibility();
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
  }

  if (hydrateAuthority) {
    void listSavesWithAuthoritySnapshots()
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
  const authorityPersistence = createStoryAuthorityPersistence(store, { slot });
  const unsubscribePersistence = authorityPersistence.available
    ? () => {}
    : subscribeToStoreSaves(store, () => slot, {
      shouldPersist: (_nextState, action) => action?.meta?.persist !== false,
    });

  if (!authorityPersistence.available) {
    saveCampaign(initialState.campaign, slot);
    saveSeasonState(initialState.season, slot);
  }

  function persistGameState(state = store.getState()) {
    if (authorityPersistence.available) {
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
      authorityPersistence.cleanup();
    },
  };
}

export {
  initGame,
  showTitleScreen,
};
