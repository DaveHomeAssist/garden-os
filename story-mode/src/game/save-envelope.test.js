// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import { createGameState, createSandboxState } from './state.js';
import { resetSafeStorageForTests } from './safe-storage.js';
import { sessionPointerKey } from '../engine/authority-cache.js';
import {
  getSandboxSaveEntry,
  loadCampaign,
  loadSeasonState,
  saveCampaign,
  saveSeasonState,
} from './save.js';
import { readStoredZone } from './save-envelope.js';
import { getVillageLayout, pointInsideBlocker } from '../scene/village/village-layout.js';

const STORY_KEY = 'gos-story-slot-0-campaign';

beforeEach(() => {
  localStorage.clear();
  resetSafeStorageForTests();
});

function backups(storageKey) {
  return Object.keys(localStorage).filter((key) => key.startsWith(`gos-backup-${storageKey}-`)).sort();
}

describe('save envelope migration', () => {
  it('reads a stored neighborhood zone as the village', () => {
    expect(readStoredZone('neighborhood')).toBe('village');
    expect(readStoredZone('meadow')).toBe('meadow');
    localStorage.setItem(STORY_KEY, JSON.stringify({
      version: 11,
      currentChapter: 2,
      currentSeason: 'spring',
      sandbox: false,
      worldState: {
        currentZone: 'neighborhood',
        visitedZones: ['player_plot', 'neighborhood'],
        forageState: { cooldowns: {}, history: { neighborhood_mailbox_mint: { zoneId: 'neighborhood', items: [] } } },
      },
    }));
    const loaded = loadCampaign(0);
    expect(loaded.worldState.currentZone).toBe('village');
    expect(loaded.worldState.visitedZones).toEqual(['player_plot', 'village']);
    expect(loaded.worldState.forageState.history.neighborhood_mailbox_mint.zoneId).toBe('village');
    expect(loaded.mode).toBe('story');
  });

  it('restores a save standing in the Neighborhood to a walkable Village pose', () => {
    localStorage.setItem(STORY_KEY, JSON.stringify({
      version: 11,
      currentChapter: 4,
      currentSeason: 'summer',
      sandbox: false,
      worldState: {
        currentZone: 'neighborhood',
        visitedZones: ['player_plot', 'neighborhood'],
        lastSpawnPoint: { x: -4.7, y: 0, z: 4.8 },
      },
    }));
    const loaded = loadCampaign(0);
    const pose = loaded.worldState.lastSpawnPoint;
    const layout = getVillageLayout();
    expect(loaded.worldState.currentZone).toBe('village');
    expect(pose.x).not.toBe(-4.7);
    expect(layout.blockers.some((blocker) => pointInsideBlocker(pose.x, pose.z, blocker, 0.35))).toBe(false);
    expect(pose.x).toBeGreaterThan(layout.bounds.minX);
    expect(pose.x).toBeLessThan(layout.bounds.maxX);
    expect(pose.z).toBeGreaterThan(layout.bounds.minZ);
    expect(pose.z).toBeLessThan(layout.bounds.maxZ);
  });

  it('migrates a minimal v9 story save and a v11 sandbox save', () => {
    localStorage.setItem('gos-story-slot-1-campaign', JSON.stringify({ version: 9, currentChapter: 3 }));
    const story = loadCampaign(1);
    expect(story.currentChapter).toBe(3);
    expect(story.mode).toBe('story');
    expect(story.sandbox).toBe(false);
    expect(story.version).toBe(12);
    expect(JSON.parse(localStorage.getItem('gos-story-slot-1-campaign')).mode).toBe('story');

    localStorage.setItem('gos-freeplay-campaign', JSON.stringify({
      version: 11,
      sandbox: true,
      currentChapter: 99,
      currentSeason: 'fall',
      worldState: { currentZone: 'player_plot', visitedZones: ['player_plot'] },
    }));
    const sandbox = loadCampaign('freeplay');
    expect(sandbox.mode).toBe('sandbox');
    expect(sandbox.sandbox).toBe(true);
    expect(sandbox.currentChapter).toBe(99);
    expect(sandbox.currentSeason).toBe('fall');
    expect(JSON.parse(localStorage.getItem('gos-freeplay-campaign')).zone).toBe('player_plot');
  });

  it('backs up the untouched legacy save once and is idempotent', () => {
    const legacy = JSON.stringify({
      version: 11,
      currentChapter: 4,
      currentSeason: 'summer',
      sandbox: false,
      worldState: { currentZone: 'player_plot', visitedZones: ['player_plot'] },
    });
    localStorage.setItem(STORY_KEY, legacy);
    const first = loadCampaign(0);
    expect(first.currentChapter).toBe(4);
    const copies = backups(STORY_KEY);
    expect(copies).toHaveLength(1);
    expect(localStorage.getItem(copies[0])).toBe(legacy);

    const second = loadCampaign(0);
    expect(second.currentChapter).toBe(4);
    expect(second.mode).toBe('story');
    expect(second.worldState.currentZone).toBe('player_plot');
    expect(backups(STORY_KEY)).toEqual(copies);
  });

  it('keeps only the last 3 untouched backups', () => {
    for (const chapter of [1, 2, 3, 4]) {
      localStorage.setItem(STORY_KEY, JSON.stringify({ version: 9, currentChapter: chapter }));
      expect(loadCampaign(0).currentChapter).toBe(chapter);
    }
    expect(backups(STORY_KEY)).toHaveLength(3);
    expect(loadCampaign(0).currentChapter).toBe(4);
  });

  it('restores a corrupt save from its backup instead of dropping it', () => {
    const legacy = JSON.stringify({
      version: 11,
      currentChapter: 6,
      currentSeason: 'winter',
      sandbox: false,
    });
    localStorage.setItem(STORY_KEY, legacy);
    loadCampaign(0);
    localStorage.setItem(STORY_KEY, '{not-json');
    const restored = loadCampaign(0);
    expect(restored.currentChapter).toBe(6);
    expect(restored.mode).toBe('story');
    expect(localStorage.getItem(STORY_KEY)).not.toBe('{not-json');
    expect(backups(STORY_KEY).some((key) => localStorage.getItem(key) === legacy)).toBe(true);
  });

  it('round-trips story garden state through the envelope', () => {
    const state = createGameState();
    state.campaign.worldState.currentZone = 'meadow';
    state.campaign.worldState.visitedZones = ['player_plot', 'meadow'];
    state.season.grid[3].cropId = 'lettuce';
    saveCampaign(state.campaign, 2);
    saveSeasonState(state.season, 2);

    const stored = JSON.parse(localStorage.getItem('gos-story-slot-2-campaign'));
    expect(stored).toMatchObject({
      version: 12,
      mode: 'story',
      chapter: 1,
      season: 'spring',
      zone: 'meadow',
    });
    expect(stored.garden.campaign.worldState.currentZone).toBe('meadow');
    expect(stored.garden.season.grid.cells[3].cropId).toBe('lettuce');

    const loaded = loadCampaign(2);
    const season = loadSeasonState(2);
    expect(loaded.mode).toBe('story');
    expect(loaded.worldState.currentZone).toBe('meadow');
    expect(season.grid.cells[3].cropId).toBe('lettuce');
    expect(loadCampaign(2).worldState.currentZone).toBe('meadow');
  });

  it('round-trips a sandbox world separately from story slots', () => {
    const sandbox = createSandboxState();
    sandbox.season.grid[1].cropId = 'basil';
    saveCampaign(sandbox.campaign, 'freeplay');
    saveSeasonState(sandbox.season, 'freeplay');
    const loaded = loadCampaign('freeplay');
    expect(loaded.mode).toBe('sandbox');
    expect(loaded.currentChapter).toBe(99);
    expect(loadSeasonState('freeplay').grid.cells[1].cropId).toBe('basil');
    expect(loadCampaign(0)).toBeNull();
  });

  it('shows a Sandbox world that exists only as an authority snapshot', () => {
    localStorage.setItem(sessionPointerKey('freeplay'), 'sandbox-session');
    expect(getSandboxSaveEntry().isCorrupt).toBe(true);
    const campaign = createSandboxState().campaign;
    const entry = getSandboxSaveEntry({ authorityCampaign: campaign });
    expect(entry.isCorrupt).toBe(false);
    expect(entry.isEmpty).toBe(false);
    expect(entry.chapter).toBe(99);
    expect(entry.slot).toBe('freeplay');
  });

  it('does not keep a new season when the envelope write fails', () => {
    const state = createGameState();
    state.season.grid[0].cropId = 'basil';
    saveCampaign(state.campaign, 0);
    saveSeasonState(state.season, 0);
    expect(loadSeasonState(0).grid.cells[0].cropId).toBe('basil');

    const originalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(key, value) {
      if (String(key).includes('campaign') && !String(key).includes('backup')) {
        const error = new Error('quota');
        error.name = 'QuotaExceededError';
        error.code = 22;
        throw error;
      }
      return originalSet.call(this, key, value);
    };
    try {
      state.season.grid[0].cropId = 'lettuce';
      expect(saveSeasonState(state.season, 0)).toBeNull();
    } finally {
      Storage.prototype.setItem = originalSet;
    }
    expect(loadSeasonState(0).grid.cells[0].cropId).toBe('basil');
  });
});

describe('phone title logo', () => {
  it('stays on screen at a phone width', () => {
    const css = readFileSync(resolve('assets/css/layout.css'), 'utf8');
    expect(css).not.toMatch(/\.title-mark\s*\{\s*display:\s*none/);
    expect(css).toMatch(/\.title-mark\s*\{\s*display:\s*block/);
  });
});
