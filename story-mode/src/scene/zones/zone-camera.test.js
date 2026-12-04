import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createGameState } from '../../game/state.js';
import { createNeighborhood } from './neighborhood.js';
import { createZoneFollowCamera } from './zone-camera.js';

function stubTracker() {
  return { track() {}, trackObject() {}, disposeObject() {} };
}

describe('zone follow camera', () => {
  it('smoothly follows the player and clamps within the diorama footprint', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { clampX: 4.5, clampZ: 4.5 });

    rig.snap({ x: 0, z: 0 });
    const startX = camera.position.x;
    const startZ = camera.position.z;

    for (let i = 0; i < 40; i += 1) {
      rig.update(0.05, { x: 8, z: -7 });
    }

    expect(camera.position.x).toBeGreaterThan(startX + 4);
    expect(camera.position.x).toBeLessThanOrEqual(4.51);
    expect(rig.getTarget().x).toBeCloseTo(4.5, 2);
    expect(rig.getTarget().z).toBeCloseTo(-4.5, 2);
    expect(camera.position.z).toBeLessThan(startZ - 4);
  });

  it('pulls back on portrait viewports while preserving the current look target', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { clampX: 4.6, clampZ: 4.6, minSpanWidth: 14 });
    rig.snap({ x: 2, z: 1 });
    const desktopDist = camera.position.distanceTo(new THREE.Vector3(2, 0.8, 1));

    rig.fit(390 / 844);
    const phoneDist = camera.position.distanceTo(new THREE.Vector3(2, 0.8, 1));
    expect(phoneDist).toBeGreaterThan(desktopDist * 1.5);
  });

  it('moves the Neighborhood camera as the player walks around the street', () => {
    const zone = createNeighborhood({ getState: () => createGameState() }, stubTracker());
    zone.setSpawnPoint({ x: 0, z: 0 });
    const before = zone.camera.position.clone();

    zone.setPlayerPosition({ x: 3.5, z: -3.0 });
    for (let i = 0; i < 30; i += 1) {
      zone.update(0.05);
    }

    expect(zone.camera.position.x).toBeGreaterThan(before.x + 2.5);
    expect(zone.camera.position.z).toBeLessThan(before.z - 2.0);
    zone.dispose();
  });
});
