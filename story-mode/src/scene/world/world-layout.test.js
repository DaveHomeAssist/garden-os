import { describe, expect, it } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import {
  getSeamCorridor,
  getWorldRects,
  straightLineSeamSeconds,
  validateWorldLayout,
} from './world-layout.js';

const clone = () => structuredClone(WORLD_MAP);

describe('WORLD_MAP world block', () => {
  it('is consistent: no overlaps, seams on shared edges, offsets on the 0.5 m grid', () => {
    expect(validateWorldLayout(WORLD_MAP)).toEqual([]);
  });

  it('places the Meadow against the Village east edge', () => {
    const rects = getWorldRects(WORLD_MAP);
    expect(rects.village).toEqual({ minX: -50, maxX: 41, minZ: -29, maxZ: 41 });
    expect(rects.meadow).toEqual({ minX: 41, maxX: 61, minZ: -11, maxZ: 9 });
    const seam = WORLD_MAP.world.seams.find((entry) => entry.id === 'village_meadow');
    expect(getSeamCorridor(seam)).toEqual({ a: { x: 41, z: -5 }, b: { x: 41, z: 3 } });
  });

  it('leaves connections, exitPoints and the authority gates to the existing fade graph', () => {
    expect(WORLD_MAP.zones.village.exitPoints.map((exit) => exit.destination).sort()).toEqual(['festival_grounds', 'forest_edge', 'market_square', 'meadow', 'player_plot']);
    expect(WORLD_MAP.zones.village.connections).toEqual(['player_plot', 'meadow', 'forest_edge', 'market_square', 'festival_grounds']);
    expect(WORLD_MAP.world.chunks.meadow.offset).toEqual({ x: 51, z: -1 });
  });

  it('uses only zone ids that exist, and the Meadow gate stays the existing Foraging gate', () => {
    WORLD_MAP.world.seams.forEach((seam) => {
      [seam.from, seam.to, seam.gateZone].forEach((id) => expect(WORLD_MAP.zones[id], id).toBeTruthy());
    });
    expect(WORLD_MAP.zones.meadow.gate).toBeTruthy();
  });

  it('reports a clear problem for each way the data can be wrong', () => {
    const overlap = clone();
    overlap.world.chunks.meadow.offset.x = 45;
    expect(validateWorldLayout(overlap).join('\n')).toMatch(/meadow overlap|village and meadow overlap/);

    const gap = clone();
    gap.world.chunks.meadow.offset.x = 53;
    expect(validateWorldLayout(gap).join('\n')).toMatch(/not on the shared edge/);

    const wide = clone();
    wide.world.seams[0].width = 30;
    expect(validateWorldLayout(wide).join('\n')).toMatch(/sticks out/);

    const offGrid = clone();
    offGrid.world.chunks.meadow.offset.z = -1.3;
    expect(validateWorldLayout(offGrid).join('\n')).toMatch(/0.5 m grid/);

    const missing = clone();
    delete missing.world;
    expect(validateWorldLayout(missing)).toEqual(['world block is missing']);
  });

  it('records the straight-line walk from the Village spawn to the Meadow seam', () => {
    const spawn = WORLD_MAP.zones.village.spawnPoint;
    const seam = WORLD_MAP.world.seams[0];
    // The nearest point of the Village east edge is 59.5 m from the spawn, so no
    // offset or `at` value can bring this under the 10 to 15 s walk target.
    expect(Math.hypot(41 - spawn.x, 0)).toBeGreaterThan(59);
    expect(straightLineSeamSeconds(spawn, seam)).toBeCloseTo(33.1, 0);
  });
});
