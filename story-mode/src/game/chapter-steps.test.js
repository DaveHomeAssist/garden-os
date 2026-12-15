import { describe, expect, it } from 'vitest';

import questDeck from 'specs/QUEST_DECK.json';
import { evaluateZoneAccess } from '../scene/zone-manager.js';
import { requirementTarget } from '../ui/wayfinding.js';
import { QuestEngine } from './quest-engine.js';
import { createGameState } from './state.js';
import { Store } from './store.js';

const SEASONS = ['spring', 'summer', 'fall', 'winter'];

function bestGusList(quest) {
  const lists = [quest.rewards, ...(quest.outcomes ?? []).map((outcome) => outcome.rewards)];
  return lists.reduce((best, list) => {
    const gain = {};
    (list ?? []).forEach((reward) => {
      if (reward.type === 'reputation') gain[reward.id] = (gain[reward.id] ?? 0) + reward.amount;
    });
    const gus = gain.old_gus ?? 0;
    return gus > (best.old_gus ?? 0) ? gain : best;
  }, {});
}

/**
 * At the start of each chapter, every newly available story quest's zone
 * steps must be open. Reputation and quest gates count. Foraging is treated
 * as already practiced, because the village spots teach it.
 */
describe('chapter main steps', () => {
  it('never points a chapter at an area that is still locked', () => {
    const rep = {};
    const completed = {};
    const problems = [];
    let seen = new Set();
    for (let chapter = 1; chapter <= 12; chapter += 1) {
      const season = SEASONS[(chapter - 1) % 4];
      const state = createGameState();
      state.campaign.currentChapter = chapter;
      state.campaign.currentSeason = season;
      state.season.season = season;
      state.campaign.reputation = { ...rep };
      state.campaign.questLog = { ...completed };
      state.campaign.skills.foraging = { level: 2, xp: 200 };
      const store = new Store(state);
      const engine = new QuestEngine(store);
      const story = questDeck.quests.filter((quest) => !quest.errand);
      const available = story.filter((quest) => engine.meetsPrerequisites(quest, store.getState()));
      const fresh = available.filter((quest) => !seen.has(quest.id));
      seen = new Set(available.map((quest) => quest.id));
      fresh.forEach((quest) => {
        (quest.requirements ?? []).forEach((requirement) => {
          const target = requirementTarget(requirement);
          if (!target) return;
          const access = evaluateZoneAccess(target.zoneId, store.getState());
          const hard = access.blockers.filter((blocker) => blocker.type === 'reputation' || blocker.type === 'quest');
          if (hard.length) {
            problems.push(`chapter ${chapter} ${quest.id} → ${target.zoneId} (${hard[0].type})`);
          }
        });
      });
      available.forEach((quest) => {
        if (completed[quest.id]) return;
        const blocked = (quest.requirements ?? []).some((requirement) => {
          const target = requirementTarget(requirement);
          if (!target) return false;
          const access = evaluateZoneAccess(target.zoneId, store.getState());
          return access.blockers.some((blocker) => blocker.type === 'reputation' || blocker.type === 'quest');
        });
        if (blocked) return;
        completed[quest.id] = { state: 'COMPLETED' };
        const gain = bestGusList(quest);
        Object.entries(gain).forEach(([npcId, amount]) => {
          rep[npcId] = (rep[npcId] ?? 0) + amount;
        });
      });
    }
    expect(problems).toEqual([]);
  });
});
