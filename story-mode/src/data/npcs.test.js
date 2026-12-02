import { describe, expect, it } from 'vitest';

import { getActiveNeighbors, getNPC, getNPCGreeting, getNPCsInZone } from './npcs.js';

describe('npcs', () => {
  it('returns known NPC data', () => {
    expect(getNPC('old_gus')).toMatchObject({
      id: 'old_gus',
      name: 'Old Gus',
      role: 'Veteran Gardener',
    });
  });

  it('returns NPCs for a zone and season', () => {
    const springNeighborhood = getNPCsInZone('neighborhood', 'spring').map((npc) => npc.id);
    expect(springNeighborhood).toEqual(expect.arrayContaining(['old_gus', 'lila']));
    // Maya moved to meadow in spring
    const springMeadow = getNPCsInZone('meadow', 'spring').map((npc) => npc.id);
    expect(springMeadow).toContain('maya');
  });

  it('returns reputation-aware greetings', () => {
    expect(getNPCGreeting('old_gus', 'stranger')).toBe('Hmm? New around here?');
    expect(getNPCGreeting('old_gus', 'friend')).toBe('Good to see you, kid.');
  });

  it('returns deterministic active neighbors', () => {
    expect(getActiveNeighbors({}).map((entry) => entry.id)).toEqual([
      'neighbor_pat',
      'neighbor_sam',
    ]);
    expect(getActiveNeighbors({ activeNeighbors: ['neighbor_gardener', 'neighbor_pat'] }).map((entry) => entry.id)).toEqual([
      'neighbor_pat',
    ]);
    expect(getNPC('neighbor_birdwatcher')?.id).toBe('neighbor_robin');
  });
});
