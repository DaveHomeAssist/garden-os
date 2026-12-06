import { describe, expect, it } from 'vitest';

import { cropData } from '../data/loader.js';
import { createGameState, createSandboxState } from './state.js';
import { advance, enterPostCampaignFreePlay } from './phase-machine.js';
import { normalizeGameState } from './store.js';
import { migrateCampaignSave } from './save.js';
import { progressYear } from './quest-ledger.js';
import { resolveNpcPresence } from '../scene/npc-presence.js';
import {
  CANONICAL_CROP_IDS,
  applyFreePlayHarvest,
  normalizeFreePlayProgress,
  refreshFreePlayBounties,
  summarizeFreePlayGoals,
} from './freeplay-progress.js';

function linked(state) {
  state.season.campaign = state.campaign;
  return state;
}

describe('Free Play goals', () => {
  it('tracks the canonical crop roster from the spec', () => {
    const declared = Number(cropData.description.match(/(\d+)\s+crops/)?.[1]);
    expect(CANONICAL_CROP_IDS.length).toBe(declared);
    expect(CANONICAL_CROP_IDS.length).toBe(Object.keys(cropData.crops).length);
  });

  it('logs harvested crops, the bed score, and pays a met bounty once', () => {
    const state = linked(createSandboxState());
    const bounty = state.campaign.freePlay.bounties.find((entry) => entry.kind === 'harvest');
    const yieldCounts = { [bounty.cropId]: bounty.target, basil: 1 };
    const first = applyFreePlayHarvest(state.campaign, {
      yieldCounts,
      score: 82,
      grade: 'A',
      season: 'spring',
    });
    expect(first.coins).toBeGreaterThan(0);
    expect(state.campaign.freePlay.collection).toEqual(expect.arrayContaining([bounty.cropId, 'basil']));
    expect(state.campaign.freePlay.bestScore).toBe(82);
    expect(state.campaign.freePlay.scoreHistory).toHaveLength(1);
    const balance = state.campaign.currency.balance;
    const second = applyFreePlayHarvest(state.campaign, {
      yieldCounts,
      score: 70,
      grade: 'B',
      season: 'spring',
    });
    expect(second.coins).toBe(0);
    expect(state.campaign.currency.balance).toBe(balance);
    expect(state.campaign.currency.ledger.at(-1).type).toBe('freeplay_bounty');
  });

  it('refreshes bounties on the next season and keeps the collection', () => {
    const state = linked(createSandboxState());
    applyFreePlayHarvest(state.campaign, { yieldCounts: { basil: 2 }, score: 61, grade: 'C', season: 'spring' });
    const previousIds = state.campaign.freePlay.bounties.map((bounty) => bounty.id);
    state.campaign.currentSeason = 'summer';
    state.campaign.freePlaySeasonIndex = 1;
    refreshFreePlayBounties(state.campaign);
    expect(state.campaign.freePlay.bountySeasonIndex).toBe(1);
    expect(state.campaign.freePlay.bounties.map((bounty) => bounty.id)).not.toEqual(previousIds);
    expect(state.campaign.freePlay.bounties.every((bounty) => bounty.claimed === false)).toBe(true);
    expect(state.campaign.freePlay.collection).toContain('basil');
    expect(summarizeFreePlayGoals(state.campaign).found).toBe(1);
  });

  it('gives an old Free Play save goals without dropping its season index', () => {
    const legacy = createSandboxState();
    delete legacy.campaign.freePlay;
    legacy.campaign.freePlaySeasonIndex = 3;
    legacy.campaign.currentSeason = 'winter';
    const normalized = normalizeGameState(legacy);
    expect(normalized.campaign.freePlay.bountySeasonIndex).toBe(3);
    expect(normalized.campaign.freePlay.bounties).toHaveLength(3);
    expect(normalized.campaign.freePlay.collection).toEqual([]);
    const roundTrip = normalizeFreePlayProgress(normalized.campaign.freePlay, {
      season: 'winter',
      seasonIndex: 3,
    });
    expect(roundTrip.bounties.map((bounty) => bounty.id)).toEqual(normalized.campaign.freePlay.bounties.map((bounty) => bounty.id));
  });

  it('keeps the all-time best after the recent score window fills', () => {
    const state = linked(createSandboxState());
    applyFreePlayHarvest(state.campaign, { yieldCounts: {}, score: 95, grade: 'A+', season: 'spring' });
    for (let i = 0; i < 12; i += 1) {
      applyFreePlayHarvest(state.campaign, { yieldCounts: {}, score: 60, grade: 'C', season: 'summer' });
    }
    expect(state.campaign.freePlay.scoreHistory).toHaveLength(12);
    expect(state.campaign.freePlay.scoreHistory.some((row) => row.score === 95)).toBe(false);
    expect(state.campaign.freePlay.bestScore).toBe(95);
    const normalized = normalizeFreePlayProgress(state.campaign.freePlay, { season: 'summer', seasonIndex: 0 });
    expect(normalized.bestScore).toBe(95);
  });

  it('records a score when a Free Play season is harvested', () => {
    const state = linked(createSandboxState());
    state.season.grid[0].cropId = 'basil';
    for (let i = 0; i < 4; i += 1) {
      state.season.eventActive = null;
      advance(state);
    }
    expect(state.season.phase).toBe('HARVEST');
    expect(state.campaign.freePlay.collection).toContain('basil');
    expect(state.campaign.freePlay.scoreHistory.length).toBe(1);
    for (let i = 0; i < 2; i += 1) advance(state);
    expect(state.campaign.freePlaySeasonIndex).toBe(1);
    expect(state.campaign.freePlay.bountySeasonIndex).toBe(1);
    expect(state.campaign.freePlay.collection).toContain('basil');
  });
});

describe('story goals', () => {
  it('records a story harvest in the shared collection and summarizes it', () => {
    const state = linked(createGameState());
    expect(summarizeFreePlayGoals(state.campaign).total).toBe(CANONICAL_CROP_IDS.length);
    expect(summarizeFreePlayGoals(state.campaign).found).toBe(0);
    applyFreePlayHarvest(state.campaign, { yieldCounts: { basil: 1 }, score: 70, grade: 'B', season: 'spring' });
    expect(state.campaign.freePlay.collection).toContain('basil');
    expect(summarizeFreePlayGoals(state.campaign).found).toBe(1);
    state.campaign.currentSeason = 'summer';
    state.campaign.freePlaySeasonIndex = 1;
    refreshFreePlayBounties(state.campaign);
    expect(state.campaign.freePlay.bountySeasonIndex).toBe(1);
    expect(state.campaign.freePlay.collection).toContain('basil');
  });
});

describe('post-campaign Free Play', () => {
  it('counts festival years after the story ledger and leaves neighbours in story zones', () => {
    expect(progressYear({ sandbox: true, freePlaySeasonIndex: 0 })).toBe(1);
    expect(progressYear({ sandbox: true, postCampaign: true, freePlaySeasonIndex: 0 })).toBe(4);
    expect(progressYear({ sandbox: true, postCampaign: true, freePlaySeasonIndex: 4 })).toBe(5);
    expect(progressYear({ currentChapter: 12 })).toBe(3);

    const state = linked(createGameState());
    state.campaign.currentChapter = 12;
    state.season.season = 'winter';
    enterPostCampaignFreePlay(state);
    expect(state.campaign.sandbox).toBe(false);
    expect(state.campaign.currentChapter).toBe(12);
    expect(state.campaign.freePlaySeasonIndex).toBe(0);
    expect(state.campaign.postCampaignSeasonBase).toBe(0);
    expect(state.campaign.postCampaign).toBe(true);
    expect(progressYear(state.campaign)).toBe(4);
    expect(resolveNpcPresence('old_gus', state).zone).not.toBe('village');
  });

  it('keeps one festival year together after story seasons bumped the index', () => {
    const state = linked(createGameState());
    state.campaign.currentChapter = 12;
    state.campaign.freePlaySeasonIndex = 11;
    state.season.season = 'winter';
    enterPostCampaignFreePlay(state);
    expect(state.campaign.freePlaySeasonIndex).toBe(11);
    expect(state.campaign.postCampaignSeasonBase).toBe(11);
    expect(progressYear(state.campaign)).toBe(4);
    state.campaign.freePlaySeasonIndex = 14;
    expect(progressYear(state.campaign)).toBe(4);
    state.campaign.freePlaySeasonIndex = 15;
    expect(progressYear(state.campaign)).toBe(5);
    enterPostCampaignFreePlay(state);
    expect(state.campaign.postCampaignSeasonBase).toBe(11);
  });
});

describe('neighbour id migration', () => {
  it('folds legacy neighbour ids into the quest ids', () => {
    const loaded = migrateCampaignSave({
      sandbox: true,
      currentChapter: 99,
      currentSeason: 'summer',
      freePlaySeasonIndex: 2,
      version: 11,
      reputation: { neighbor_gardener: 12, neighbor_pat: 3, old_gus: 1 },
      activeNeighbors: ['neighbor_gardener', 'neighbor_beekeeper', 'neighbor_pat'],
    });
    expect(loaded.reputation.neighbor_pat).toBe(12);
    expect(loaded.reputation.neighbor_gardener).toBeUndefined();
    expect(loaded.reputation.old_gus).toBe(1);
    expect(loaded.activeNeighbors).toEqual(['neighbor_pat', 'neighbor_sam']);
    expect(loaded.freePlay.bountySeasonIndex).toBe(2);
    expect(loaded.freePlay.bounties).toHaveLength(3);
  });
});
