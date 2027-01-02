import { describe, expect, it } from 'vitest';

import { PLAYER_RADIUS, circleIntersectsRect } from '../../engine/simulation-core.js';
import { ResourceTracker } from '../resource-tracker.js';
import { createVillageScene } from '../village/village-scene.js';
import { createFestivalGrounds } from './festival-grounds.js';
import { createForestEdge } from './forest-edge.js';
import { createGreenhouse } from './greenhouse.js';
import { createMarketSquare } from './market-square.js';
import { createMeadow } from './meadow.js';
import { createRiverside } from './riverside.js';
import { createSeamlessWorldOptions } from './zone-registry.js';

const store = {
  getState: () => ({
    season: { season: 'spring' },
    campaign: { currentChapter: 1, reputation: {}, playerProfile: null },
  }),
  subscribe: () => () => {},
};

const ZONES = [
  ['meadow', createMeadow],
  ['greenhouse', createGreenhouse],
  ['forest_edge', createForestEdge],
  ['market_square', createMarketSquare],
  ['riverside', createRiverside],
  ['festival_grounds', createFestivalGrounds],
];

function gardenersIn(object) {
  const found = [];
  object.traverse((o) => { if (o.name === 'player-character') found.push(o); });
  return found;
}

const walking = (x, z, facing) => ({ position: { x, y: 0, z }, facing, moving: true, speed: 1.7, time: 0 });

describe.each(ZONES)('the gardener in %s', (zoneId, create) => {
  const build = () => {
    const tracker = new ResourceTracker();
    const zone = create(store, tracker);
    return { tracker, zone, gardener: gardenersIn(zone.scene)[0] };
  };

  it('is drawn once, standing at the zone spawn', () => {
    const { zone, gardener } = build();
    expect(gardenersIn(zone.scene)).toHaveLength(1);
    expect(gardener.visible).toBe(true);
    expect(gardener.position.x).toBeCloseTo(zone.spawnPoints.x);
    expect(gardener.position.z).toBeCloseTo(zone.spawnPoints.z);
    zone.dispose();
  });

  it('moves to the arrival spot on travel', () => {
    const { zone, gardener } = build();
    zone.setPlayerState(walking(3, 3, 0));
    zone.setSpawnPoint({ x: 1.5, z: -2 });
    expect(gardener.position.toArray()).toEqual([1.5, 0, -2]);
    expect(zone.getPlayerPosition()).toMatchObject({ x: 1.5, z: -2 });
    zone.dispose();
  });

  it('walks and turns with the player', () => {
    const { zone, gardener } = build();
    zone.setPlayerState(walking(2, 1, 0.8));
    zone.update(1 / 60);
    expect(gardener.position.toArray()).toEqual([2, 0, 1]);
    expect(gardener.rotation.y).toBeCloseTo(0.8);
    expect(zone.getPlayerPosition()).toMatchObject({ x: 2, z: 1 });
    const limbs = () => {
      const angles = [];
      gardener.traverse((o) => angles.push(o.rotation.x));
      return angles;
    };
    const before = limbs();
    for (let i = 0; i < 6; i += 1) zone.update(1 / 60);
    expect(limbs()).not.toEqual(before);
    zone.dispose();
  });

  it('is still there in every season', () => {
    const { zone, gardener } = build();
    for (const season of ['summer', 'fall', 'winter', 'spring']) {
      zone.setSeason(season);
      let node = gardener;
      expect(node).toBeTruthy();
      while (node) { expect(node.visible, season).toBe(true); node = node.parent; }
    }
    zone.dispose();
  });

  it('accepts a new look while the zone is open', () => {
    const { zone } = build();
    expect(zone.setPlayerProfile).toBeTypeOf('function');
    expect(() => zone.setPlayerProfile(null)).not.toThrow();
    zone.dispose();
  });

  it('frees its geometry with the zone', () => {
    const { tracker, zone, gardener } = build();
    const freed = new Set();
    const geometries = new Set();
    gardener.traverse((o) => {
      if (!o.geometry) return;
      geometries.add(o.geometry);
      o.geometry.addEventListener('dispose', () => freed.add(o.geometry));
    });
    expect(geometries.size).toBeGreaterThan(0);
    zone.dispose();
    tracker.disposeAll();
    expect(freed.size).toBe(geometries.size);
  });
});

describe('the streamed Meadow (?seamless=1)', () => {
  it('leaves the gardener to the Village, so only one is on screen', () => {
    const world = createSeamlessWorldOptions({ store });
    const slot = world.chunks.find((entry) => entry.zoneId === 'meadow');
    const chunk = world.buildChunk('meadow', slot);
    const gardeners = gardenersIn(chunk.root);
    expect(gardeners.filter((g) => g.visible)).toHaveLength(0);
    chunk.dispose();
  });

  it('restores a save standing inside a boulder to the ground beside it', () => {
    const world = createSeamlessWorldOptions({ store, canEnter: () => true });
    const village = createVillageScene({
      renderer: null, quality: { tier: 'low', choice: 'low', source: 'test' }, overlayParent: null, loadProps: false, world,
    });
    const boulder = world.chunks.find((entry) => entry.zoneId === 'meadow').props[0];
    village.setPlayerPose({ x: (boulder.minX + boulder.maxX) / 2, z: (boulder.minZ + boulder.maxZ) / 2, facingY: 0 });
    const { x, z } = village.getPlayerPosition();
    expect(circleIntersectsRect(x, z, PLAYER_RADIUS, boulder)).toBe(false);
    expect(circleIntersectsRect(x, z, 1, boulder)).toBe(true);
    expect(z).toBeGreaterThan(boulder.maxZ);
    village.dispose();
  });
});
