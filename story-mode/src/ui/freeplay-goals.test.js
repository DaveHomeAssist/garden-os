// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { FestivalEngine } from '../game/festivals.js';
import { QuestEngine } from '../game/quest-engine.js';
import { createGameState, createSandboxState } from '../game/state.js';
import { Store } from '../game/store.js';
import { addItemToInventoryState } from '../game/inventory.js';
import { talkToVillageNpc } from '../game/village/village-npc-bridge.js';
import { createQuestController, deliveryZoneForTalk } from './quest-controller.js';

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

  it('shows the goals button on a story save', () => {
    const state = createGameState();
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
    const tracker = document.querySelector('.quest-tracker');
    expect(tracker.querySelector('[data-freeplay-goals]').textContent).toMatch(/Goals 0\//);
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

  it('lets Gus take forest-edge materials while he stands in the village', () => {
    const state = createSandboxState();
    state.campaign.worldState.currentZone = 'village';
    state.campaign.questLog.gus_mushroom_logs = { state: 'IN_PROGRESS' };
    state.campaign.inventory = addItemToInventoryState(state.campaign.inventory, 'wood', 4).inventory;
    state.campaign.inventory = addItemToInventoryState(state.campaign.inventory, 'compost', 2).inventory;
    const store = new Store(state);
    const questEngine = new QuestEngine(store);
    const scenes = [];
    controller = createQuestController({
      store,
      questEngine,
      festivalEngine: new FestivalEngine(store),
      cutsceneMachine: { isActive: () => false, start: (scene) => { scenes.push(scene); return true; } },
      getZoneId: () => 'village',
      hudRoot: document.body,
      showToast: () => {},
    });
    const quest = questEngine.getQuestById('gus_mushroom_logs');
    expect(deliveryZoneForTalk(quest, 'village', store.getState())).toBe('forest_edge');
    expect(questEngine.getDeliverableItems('gus_mushroom_logs', 'village')).toEqual([]);
    controller.talkTo('old_gus');
    const labels = scenes.at(-1).beats[0].choices.map((choice) => choice.label);
    expect(labels.some((label) => label.startsWith('Hand over'))).toBe(true);
  });

  it('still opens the Bloom Festival after the story already celebrated year 1', () => {
    const state = createSandboxState();
    state.campaign.postCampaign = true;
    state.campaign.freePlaySeasonIndex = 0;
    state.campaign.questLedger = {
      ...state.campaign.questLedger,
      festivalsCompleted: [{ festivalId: 'bloom_festival', season: 'spring', year: 1, chapter: 1 }],
    };
    const store = new Store(state);
    controller = createQuestController({
      store,
      questEngine: new QuestEngine(store),
      festivalEngine: new FestivalEngine(store),
      cutsceneMachine: { isActive: () => false, start: () => true },
      hudRoot: document.body,
      showToast: () => {},
    });
    controller.evaluateNow();
    expect(store.getState().campaign.activeFestival?.id).toBe('bloom_festival');
  });
});
