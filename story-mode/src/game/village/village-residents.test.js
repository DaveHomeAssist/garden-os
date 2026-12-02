import { describe, expect, it } from 'vitest';

import { getVillageLayout, pointInsideBlocker } from '../../scene/village/village-layout.js';
import {
  PLOT_GARDENER_IDS,
  VILLAGE_RESIDENT_IDS,
  describeNeighbourPlot,
  listVillageResidents,
  resolvePlotSnapshot,
} from './village-residents.js';

describe('village residents', () => {
  const layout = getVillageLayout();

  it('stations all seven neighbours on walkable ground', () => {
    const residents = listVillageResidents(layout);
    expect(residents.map((resident) => resident.npcId).sort()).toEqual([...VILLAGE_RESIDENT_IDS].sort());
    residents.forEach((resident) => {
      const { x, z } = resident.position;
      expect(x).toBeGreaterThan(layout.bounds.minX);
      expect(x).toBeLessThan(layout.bounds.maxX);
      expect(layout.blockers.some((blocker) => pointInsideBlocker(x, z, blocker, 0.3))).toBe(false);
    });
    expect(residents.filter((resident) => resident.plotId)).toHaveLength(6);
  });

  it('names the six plots after their gardeners', () => {
    expect(describeNeighbourPlot('np_1').displayName).toBe('Pat');
    expect(describeNeighbourPlot('np_4').prompt).toMatch(/Robin/);
    expect(describeNeighbourPlot('np_1').beds.length).toBeGreaterThan(0);
    expect(describeNeighbourPlot('np_1').toast).toBe('Pat is gardening here');
  });

  it('lets a player snapshot replace an NPC gardener', () => {
    const visit = resolvePlotSnapshot('np_2', {
      season: 'summer',
      seasonIndex: 1,
      snapshots: {
        np_2: {
          source: 'player',
          displayName: 'Ada',
          beds: [{ cropId: 'basil', name: 'Basil' }],
          score: 91,
          note: 'Ada left this bed.',
        },
      },
    });
    expect(visit.source).toBe('player');
    expect(visit.displayName).toBe('Ada');
    expect(visit.score).toBe(91);
    expect(describeNeighbourPlot('np_2', { snapshots: { np_2: { source: 'player', displayName: 'Ada', beds: [] } } }).prompt).toBe("Ada's garden — stop by");
    expect(PLOT_GARDENER_IDS.np_2).toBe('neighbor_sam');
    const standing = listVillageResidents(layout, {
      snapshots: { np_2: { source: 'player', displayName: 'Ada', beds: [{ cropId: 'basil' }] } },
    }).find((resident) => resident.plotId === 'np_2');
    expect(standing.label).toBe('Ada');
    expect(standing.npcId).toBe('neighbor_sam');
  });
});
