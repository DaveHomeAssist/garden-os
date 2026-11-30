import { describe, expect, it } from 'vitest';

import { planWalkRoute, segmentHitsRect } from './walk-route.js';

const BED = { minX: -2.28, maxX: 2.28, minZ: -1.42, maxZ: 1.42 };

describe('walk route', () => {
  it('detects segments crossing a rect and ignores ones that miss it', () => {
    expect(segmentHitsRect({ x: -5, z: 0 }, { x: 5, z: 0 }, BED)).toBe(true);
    expect(segmentHitsRect({ x: -5, z: 3 }, { x: 5, z: 3 }, BED)).toBe(false);
    expect(segmentHitsRect({ x: 0, z: 2.55 }, { x: 3.3, z: 0.6 }, BED)).toBe(true);
  });

  it('goes straight when nothing is in the way', () => {
    expect(planWalkRoute({ x: 0, z: 2.55 }, { x: 3, z: 3 }, [BED])).toEqual([{ x: 3, z: 3 }]);
  });

  it('routes around the bed instead of into it', () => {
    const route = planWalkRoute({ x: 0, z: 2.55 }, { x: 0, z: -2.6 }, [BED], { clearance: 0.3 });
    expect(route.length).toBeGreaterThan(1);
    expect(route.at(-1)).toEqual({ x: 0, z: -2.6 });
    let from = { x: 0, z: 2.55 };
    route.forEach((point) => {
      expect(segmentHitsRect(from, point, BED)).toBe(false);
      from = point;
    });
  });

  it('falls back to the goal when no route exists', () => {
    const wall = { minX: -10, maxX: 10, minZ: -0.5, maxZ: 0.5 };
    const bounds = { minX: -9, maxX: 9, minZ: -9, maxZ: 9 };
    expect(planWalkRoute({ x: 0, z: 3 }, { x: 0, z: -3 }, [wall], { bounds })).toEqual([{ x: 0, z: -3 }]);
  });
});
