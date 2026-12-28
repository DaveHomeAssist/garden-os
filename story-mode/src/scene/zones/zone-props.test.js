import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { getSceneryForZone } from '../../data/scenery-inspectables.js';
import { ResourceTracker } from '../resource-tracker.js';
import { createGreenhouse } from './greenhouse.js';
import { createMarketSquare } from './market-square.js';

const store = {
  getState: () => ({ season: { season: 'spring' }, campaign: { currentChapter: 1, reputation: {} } }),
  subscribe: () => () => {},
};

const CASES = [
  { create: createGreenhouse, zoneId: 'greenhouse', mesh: 'greenhouse-seed-vendor', specId: 'seed_vendor_booth' },
  { create: createMarketSquare, zoneId: 'market_square', mesh: 'market-notice-board', specId: 'market_notice_board' },
];

describe('inspectable zone props', () => {
  it.each(CASES)('draws $specId where its inspect sheet opens, clear of the other props', ({ create, zoneId, mesh, specId }) => {
    const zone = create(store, new ResourceTracker());
    zone.scene.updateMatrixWorld(true);
    const prop = zone.scene.getObjectByName(mesh);
    expect(prop).toBeTruthy();
    const bounds = new THREE.Box3().setFromObject(prop);

    const entry = getSceneryForZone(zoneId).find((candidate) => candidate.specIds?.includes(specId));
    entry.points.forEach((point) => {
      expect(bounds.containsPoint(new THREE.Vector3(point.x, point.y, point.z)), JSON.stringify(point)).toBe(true);
    });

    const root = prop.parent;
    root.children.filter((child) => child !== prop).forEach((child) => {
      const other = new THREE.Box3().setFromObject(child);
      const size = other.getSize(new THREE.Vector3());
      if (size.y < 0.2) return; // ground and roof
      expect(bounds.intersectsBox(other), `${child.name || child.geometry?.type} at ${child.position.toArray()}`).toBe(false);
    });

    // Look-only: neither prop adds a walk-up prompt.
    expect(zone.interactables.some(({ id }) => id === specId)).toBe(false);
    zone.dispose();
  });
});
