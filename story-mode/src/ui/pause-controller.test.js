// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { saveCampaign, saveSeasonState } from '../game/save.js';
import { FREEPLAY_SAVE_TARGET } from '../game/save-target.js';
import { createSandboxState } from '../game/state.js';
import { createPauseController } from './pause-controller.js';

const localStorageMock = (() => {
  let store = {};
  return {
    getItem(key) {
      return store[key] ?? null;
    },
    setItem(key, value) {
      store[key] = String(value);
    },
    removeItem(key) {
      delete store[key];
    },
    clear() {
      store = {};
    },
  };
})();

function mountPauseDom() {
  document.body.innerHTML = `
    <button id="hud-pause" type="button">Pause</button>
    <div id="pause-menu">
      <button id="pause-resume" type="button">Resume</button>
      <button id="pause-journal" type="button">Journal</button>
      <button id="pause-story-log" type="button">Story Log</button>
      <button id="pause-bugs" type="button">Bugs</button>
      <button id="pause-export" type="button">Export</button>
      <button id="pause-import" type="button">Import</button>
      <button id="pause-restart" type="button"><span class="pause-action__title">Restart Chapter</span></button>
      <button id="pause-main-menu" type="button">Main Menu</button>
      <button id="pause-profile" type="button">Profile</button>
      <button id="pause-new" type="button">Delete</button>
      <button id="pause-close" type="button">Close</button>
      <span id="pause-status"></span>
    </div>
    <div id="panel-container"></div>
    <button id="fab-bug" type="button">Bug</button>
    <div id="bug-panel">
      <textarea id="bug-text"></textarea>
      <span id="bug-meta"></span>
      <button id="bug-send" type="button">Save Bug</button>
      <button id="bug-cancel" type="button">Cancel</button>
    </div>
    <span id="hud-score">--</span>
  `;
}

function createHarness({ persistState: persistStateOverride } = {}) {
  const state = createSandboxState();
  const dispatch = vi.fn();
  const persistState = vi.fn(() => (
    persistStateOverride
      ? persistStateOverride(state)
      : (() => {
        saveCampaign(state.campaign, FREEPLAY_SAVE_TARGET);
        saveSeasonState(state.season, FREEPLAY_SAVE_TARGET);
      })()
  ));
  const cleanupGame = vi.fn();
  const remount = vi.fn();
  const stopLoop = vi.fn();
  const showToast = vi.fn();
  const controller = createPauseController({
    cleanupGame,
    closePalette: vi.fn(),
    closePanelSheets: vi.fn(),
    dispatch,
    getState: () => state,
    isCropPaletteOpen: () => false,
    isInterventionTargeting: () => false,
    persistState,
    remount,
    showToast,
    slot: FREEPLAY_SAVE_TARGET,
    stopLoop,
    syncToolHUDVisibility: vi.fn(),
    updateHUD: vi.fn(),
  });
  return { cleanupGame, controller, dispatch, persistState, remount, showToast, stopLoop };
}

beforeEach(() => {
  localStorageMock.clear();
  vi.stubGlobal('localStorage', localStorageMock);
  vi.stubGlobal('confirm', vi.fn(() => true));
  mountPauseDom();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('Free Play pause persistence controls', () => {
  it('describes the gardener profile as part of the Free Play world', () => {
    const { controller } = createHarness();

    document.getElementById('pause-profile').click();

    expect(document.querySelector('#gardener-profile-sheet .read-only-sheet__subtitle').textContent)
      .toBe('Saved with this Free Play world');
    controller.dispose();
  });

  it('waits for persistence before downloading the current Free Play backup', async () => {
    let downloadedFilename = null;
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:freeplay-backup'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordDownload() {
      downloadedFilename = this.download;
    });
    const { controller } = createHarness({
      async persistState(state) {
        await Promise.resolve();
        saveCampaign(state.campaign, FREEPLAY_SAVE_TARGET);
        saveSeasonState(state.season, FREEPLAY_SAVE_TARGET);
      },
    });

    document.getElementById('pause-export').click();

    await vi.waitFor(() => {
      expect(downloadedFilename).toMatch(/^garden-os-freeplay-\d{4}-\d{2}-\d{2}\.json$/);
    });
    controller.dispose();
  });

  it('names the Free Play world in destructive delete confirmation', () => {
    const { controller } = createHarness();

    document.getElementById('pause-new').click();

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Delete this Free Play world'));
    controller.dispose();
  });

  it('preserves the 8x8 Free Play bed when restarting the season', () => {
    const { controller, dispatch } = createHarness();

    document.getElementById('pause-restart').click();

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({
        season: expect.objectContaining({
          gridCols: 8,
          gridRows: 8,
          grid: expect.arrayContaining([expect.any(Object)]),
        }),
      }),
    }));
    expect(dispatch.mock.calls[0][0].payload.season.grid).toHaveLength(64);
    controller.dispose();
  });

  it('uses season language when restarting Free Play', () => {
    const { controller, showToast } = createHarness();

    expect(document.querySelector('#pause-restart .pause-action__title').textContent)
      .toBe('Restart Season');
    document.getElementById('pause-restart').click();

    expect(confirm).toHaveBeenCalledWith(
      'Restart this Free Play season? Your current grid progress will be lost.',
    );
    expect(showToast).toHaveBeenCalledWith('Free Play season restarted.', 1800);
    controller.dispose();
  });
});
