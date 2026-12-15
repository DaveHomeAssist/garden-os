import { describe, expect, it } from 'vitest';

import { getNPC } from '../data/npcs.js';
import { createGameState, createSandboxState } from '../game/state.js';
import { DEFAULT_VILLAGE_FALLBACK, getNPCsPresentInZone, resolveNpcPresence } from './npc-presence.js';

function stateFor(season, mutate) {
  const state = createGameState();
  state.season.season = season;
  state.campaign.currentSeason = season;
  mutate?.(state);
  return state;
}

describe('npc presence', () => {
  it('keeps NPCs at their scheduled zone when the player can enter it', () => {
    const state = stateFor('fall', (s) => { s.campaign.reputation.old_gus = 60; });
    expect(resolveNpcPresence('old_gus', state)).toMatchObject({ zone: 'forest_edge', fallback: false });
    expect(resolveNpcPresence('maya', state)).toMatchObject({ zone: 'village', fallback: true }); // market locked
  });

  it('falls back to the neighborhood when the scheduled zone is locked', () => {
    // Gus in fall before the forest opens: previously nobody could reach him.
    expect(resolveNpcPresence('old_gus', stateFor('fall'))).toMatchObject({ zone: 'village', fallback: true });
    // Maya in spring before the meadow opens.
    expect(resolveNpcPresence('maya', stateFor('spring'))).toMatchObject({ zone: 'village', fallback: true });
    // Lila in winter before the greenhouse opens.
    expect(resolveNpcPresence('lila', stateFor('winter'))).toMatchObject({ zone: 'village', fallback: true });
  });

  it('gives Maya a place to stand in winter, when the meadow and market are closed', () => {
    const presence = resolveNpcPresence('maya', stateFor('winter'));
    expect(presence.zone).toBe('village');
    expect(presence.position).toMatchObject({ x: DEFAULT_VILLAGE_FALLBACK.x, z: DEFAULT_VILLAGE_FALLBACK.z });
  });

  it('stands Maya in her yard, west of the door, when the meadow is locked', () => {
    const presence = resolveNpcPresence('maya', stateFor('spring'));
    expect(presence).toMatchObject({ zone: 'village', fallback: true });
    expect(presence.position.x).toBeCloseTo(-11.5);
    expect(presence.position.z).toBeCloseTo(-3.0);
    expect(presence.position.x).toBeLessThan(-10.5);
  });

  it('keeps Maya on her meadow schedule once foraging opens the meadow', () => {
    const state = stateFor('spring', (s) => {
      s.campaign.skills.foraging = { xp: 250, level: 2 };
    });
    const scheduled = getNPC('maya').schedule.spring;
    const presence = resolveNpcPresence('maya', state);
    expect(presence).toMatchObject({ zone: 'meadow', fallback: false, position: scheduled.position });
    expect(presence.position).not.toMatchObject({
      x: DEFAULT_VILLAGE_FALLBACK.x,
      z: DEFAULT_VILLAGE_FALLBACK.z,
    });
    expect(getNPCsPresentInZone('meadow', state).map((npc) => npc.id)).toContain('maya');
    expect(getNPCsPresentInZone('village', state).map((npc) => npc.id)).not.toContain('maya');
  });

  it('lists everyone present in a zone exactly once across all seasons', () => {
    ['spring', 'summer', 'fall', 'winter'].forEach((season) => {
      const state = stateFor(season);
      const zones = ['village', 'meadow', 'forest_edge', 'market_square', 'greenhouse', 'riverside'];
      const seen = zones.flatMap((zone) => getNPCsPresentInZone(zone, state).map((npc) => npc.id));
      expect(seen.sort()).toEqual(['lila', 'maya', 'neighbor_jo', 'neighbor_pat', 'neighbor_robin', 'neighbor_sam', 'old_gus']);
    });
  });

  it('moves the seven neighbours into the Free Play village', () => {
    const state = createSandboxState();
    expect(resolveNpcPresence('neighbor_robin', state)).toMatchObject({ zone: 'village', fallback: false });
    expect(resolveNpcPresence('old_gus', state).zone).toBe('village');
    const present = getNPCsPresentInZone('village', state).map((npc) => npc.id).sort();
    expect(present).toEqual(['lila', 'maya', 'neighbor_jo', 'neighbor_pat', 'neighbor_robin', 'neighbor_sam', 'old_gus']);
    expect(getNPCsPresentInZone('meadow', state).some((npc) => npc.id === 'old_gus')).toBe(false);
  });

  it('leaves post-campaign neighbours on their story schedules', () => {
    const state = createSandboxState();
    state.campaign.postCampaign = true;
    expect(resolveNpcPresence('old_gus', state).zone).toBe('village');
    expect(getNPCsPresentInZone('village', state).map((npc) => npc.id)).toContain('old_gus');
  });
});
