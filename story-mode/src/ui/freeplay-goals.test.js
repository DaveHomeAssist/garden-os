// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { FestivalEngine } from '../game/festivals.js';
import { QuestEngine } from '../game/quest-engine.js';
import { createSandboxState } from '../game/state.js';
import { Store } from '../game/store.js';
import { talkToVillageNpc } from '../game/village/village-npc-bridge.js';
import { createQuestController } from './quest-controller.js';

describe('Free Play errands, festivals, and goals', () => {
  let controller = null;

  afterEach(() => {
    controller?.dispose();
    controller = null;
    document.body.innerHTML = '';
  });

  function setup() {
    const state = createSandboxState();
    state.season.phase = 'PLANNING';
    const store = new Store(state);
    controller = createQuestController({
      store,
      questEngine: new QuestEngine(store),
      festivalEngine: new FestivalEngine(store),
      cutsceneMachine: { isActive: () => false, start: () => true },
      hudRoot: document.body,
      showToast: () => {},
    });
    return { store, controller };
  }

  it('shows the quest tracker, a festival, and a next step', () => {
    const { store, controller: quests } = setup();
    quests.evaluateNow();
    const tracker = document.querySelector('.quest-tracker');
    expect(tracker.hidden).toBe(false);
    expect(tracker.textContent).toMatch(/Next:/);
    expect(tracker.textContent).toMatch(/Goals 0\//);
    expect(store.getState().campaign.activeFestival?.id).toBe('bloom_festival');
    expect(quests.getGiverMarker('neighbor_pat')).toBe('offer');
    expect(talkToVillageNpc('neighbor_pat')).toBe(true);
  });

  it('opens the goals sheet from the tracker without hiding Next when folded', () => {
    const { controller: quests } = setup();
    const tracker = document.querySelector('.quest-tracker');
    tracker.querySelector('[data-freeplay-goals]').click();
    const sheet = document.querySelector('#freeplay-goals-sheet');
    expect(sheet.textContent).toMatch(/Collection/);
    expect(sheet.textContent).toMatch(/Bounties/);
    expect(sheet.textContent).toMatch(/Best bed/);
    sheet.querySelector('[data-close="true"]').click();
    expect(document.querySelector('#freeplay-goals-sheet')).toBeNull();
    tracker.querySelector('[data-quest-tracker-collapse]').click();
    expect(tracker.querySelector('.quest-tracker__list, .quest-tracker__empty')).toBeNull();
    expect(tracker.querySelector('.quest-tracker__next')).not.toBeNull();
    expect(quests.getNextObjective()?.text).toBeTruthy();
  });
});
