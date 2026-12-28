import { describe, expect, it } from 'vitest';

import worldMap from 'specs/WORLD_MAP.json';

import { NPC_REGISTRY, listAllNPCs } from '../data/npcs.js';
import { createGameState, createSandboxState } from '../game/state.js';
import { villageResidentPresence } from '../game/village/village-residents.js';
import {
  DEFAULT_VILLAGE_FALLBACK,
  getNPCsPresentInZone,
  getNeighborhoodSlot,
  resolveNpcPresence,
} from './npc-presence.js';

/**
 * Q-005 schedule matrix. Every official NPC x every season x Story (locked and
 * unlocked zones) x Free Play x Keep Gardening (post-campaign).
 *
 * Rule under test (npc-presence.js, world-map.md section 7):
 *   - Story / Keep Gardening: an NPC stands at its data/npcs.js schedule slot
 *     when that zone is the Village or the player can enter it; otherwise it
 *     waits at its Village slot (Maya in winter has no schedule and waits there).
 *   - Free Play: all seven neighbours stand at their Village resident spots.
 */
const SEASONS = ['spring', 'summer', 'fall', 'winter'];
const OFFICIAL_IDS = ['lila', 'maya', 'neighbor_jo', 'neighbor_pat', 'neighbor_robin', 'neighbor_sam', 'old_gus'];
const ALL_ZONES = [...Object.keys(worldMap.zones), 'cottage_interior'];

function storyState(season, { postCampaign = false } = {}) {
  const state = postCampaign ? createSandboxState() : createGameState();
  if (postCampaign) state.campaign.postCampaign = true;
  state.season.season = season;
  state.campaign.currentSeason = season;
  return state;
}

function sandboxState(season) {
  const state = createSandboxState();
  state.season.season = season;
  state.campaign.currentSeason = season;
  return state;
}

const locked = { canEnterZone: () => false };
const unlocked = { canEnterZone: () => true };

function zonesHolding(npcId, state, options) {
  return ALL_ZONES.filter((zone) => getNPCsPresentInZone(zone, state, options).some((npc) => npc.id === npcId));
}

describe('Q-005 NPC schedule matrix', () => {
  it('covers the seven official neighbours and only WORLD_MAP zones', () => {
    expect(Object.keys(NPC_REGISTRY).sort()).toEqual(OFFICIAL_IDS);
    for (const npc of listAllNPCs()) {
      for (const season of SEASONS) {
        const entry = npc.schedule?.[season];
        if (!entry) continue;
        expect(worldMap.zones[entry.zone], `${npc.id} ${season} zone ${entry.zone}`).toBeTruthy();
        expect(Number.isFinite(entry.position?.x) && Number.isFinite(entry.position?.z)).toBe(true);
      }
    }
  });

  for (const postCampaign of [false, true]) {
    const mode = postCampaign ? 'Keep Gardening' : 'Story';

    describe(`${mode}, scheduled zones locked`, () => {
      for (const season of SEASONS) {
        it(`${season}: each NPC stands at its schedule slot or its Village fallback`, () => {
          const state = storyState(season, { postCampaign });
          for (const id of OFFICIAL_IDS) {
            const npc = NPC_REGISTRY[id];
            const scheduled = npc.schedule?.[season] ?? null;
            const presence = resolveNpcPresence(id, state, locked);
            if (scheduled?.zone === 'village') {
              expect(presence, `${id} ${season}`).toMatchObject({ zone: 'village', fallback: false });
              expect(presence.position).toEqual(scheduled.position);
            } else {
              expect(presence, `${id} ${season}`).toMatchObject({ zone: 'village', fallback: true });
              expect(presence.position).toEqual(getNeighborhoodSlot(npc));
            }
            expect(zonesHolding(id, state, locked)).toEqual(['village']);
          }
        });
      }
    });

    describe(`${mode}, scheduled zones unlocked`, () => {
      for (const season of SEASONS) {
        it(`${season}: each NPC stands exactly where data/npcs.js schedules it`, () => {
          const state = storyState(season, { postCampaign });
          for (const id of OFFICIAL_IDS) {
            const scheduled = NPC_REGISTRY[id].schedule?.[season] ?? null;
            const presence = resolveNpcPresence(id, state, unlocked);
            if (scheduled?.zone) {
              expect(presence, `${id} ${season}`).toEqual({
                zone: scheduled.zone,
                position: scheduled.position,
                fallback: false,
              });
              expect(zonesHolding(id, state, unlocked)).toEqual([scheduled.zone]);
            } else {
              // Maya in winter: no schedule, so she waits in her yard.
              expect(id).toBe('maya');
              expect(season).toBe('winter');
              expect(presence).toEqual({ zone: 'village', position: { ...DEFAULT_VILLAGE_FALLBACK }, fallback: true });
              expect(zonesHolding(id, state, unlocked)).toEqual(['village']);
            }
          }
        });
      }
    });
  }

  it('uses the real zone gates when no canEnterZone override is given', () => {
    expect(resolveNpcPresence('maya', storyState('spring'))).toMatchObject({ zone: 'village', fallback: true });
    expect(resolveNpcPresence('old_gus', storyState('fall'))).toMatchObject({ zone: 'village', fallback: true });
    expect(resolveNpcPresence('maya', storyState('fall'))).toMatchObject({ zone: 'village', fallback: true });
    expect(resolveNpcPresence('lila', storyState('winter'))).toMatchObject({ zone: 'village', fallback: true });

    const open = (season) => {
      const state = storyState(season);
      state.campaign.skills = {
        ...(state.campaign.skills ?? {}),
        foraging: { xp: 9999, level: 5 },
        crafting: { xp: 9999, level: 6 },
        social: { xp: 9999, level: 5 },
      };
      state.campaign.reputation = { ...(state.campaign.reputation ?? {}), old_gus: 100 };
      return state;
    };
    expect(resolveNpcPresence('maya', open('spring'))).toMatchObject({ zone: 'meadow', fallback: false });
    expect(resolveNpcPresence('maya', open('summer'))).toMatchObject({ zone: 'meadow', fallback: false });
    expect(resolveNpcPresence('old_gus', open('fall'))).toMatchObject({ zone: 'forest_edge', fallback: false });
    expect(resolveNpcPresence('old_gus', open('winter'))).toMatchObject({ zone: 'forest_edge', fallback: false });
    expect(resolveNpcPresence('maya', open('fall'))).toMatchObject({ zone: 'market_square', fallback: false });
    expect(resolveNpcPresence('lila', open('winter'))).toMatchObject({ zone: 'greenhouse', fallback: false });
    expect(resolveNpcPresence('maya', open('winter'))).toMatchObject({ zone: 'village', fallback: true });
  });

  it('reads the season from season.season, then campaign.currentSeason', () => {
    const state = storyState('fall');
    delete state.season.season;
    state.campaign.currentSeason = 'fall';
    expect(resolveNpcPresence('old_gus', state, unlocked)).toMatchObject({ zone: 'forest_edge' });
    state.campaign.currentSeason = 'spring';
    expect(resolveNpcPresence('old_gus', state, unlocked)).toMatchObject({ zone: 'village', fallback: false });
  });

  describe('Free Play', () => {
    for (const season of SEASONS) {
      it(`${season}: all seven neighbours stand at their Village resident spots, locked or unlocked`, () => {
        const state = sandboxState(season);
        for (const options of [locked, unlocked, {}]) {
          for (const id of OFFICIAL_IDS) {
            expect(resolveNpcPresence(id, state, options)).toEqual(villageResidentPresence(id));
            expect(zonesHolding(id, state, options)).toEqual(['village']);
          }
          expect(getNPCsPresentInZone('village', state, options).map((npc) => npc.id).sort()).toEqual(OFFICIAL_IDS);
        }
      });
    }
  });

  it('lists every official NPC in exactly one zone for every mode, lock state and season', () => {
    for (const season of SEASONS) {
      const states = [storyState(season), storyState(season, { postCampaign: true }), sandboxState(season)];
      for (const state of states) {
        for (const options of [locked, unlocked]) {
          const seen = ALL_ZONES.flatMap((zone) => getNPCsPresentInZone(zone, state, options).map((npc) => npc.id));
          expect(seen.sort()).toEqual(OFFICIAL_IDS);
        }
      }
    }
  });
});
