import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createZoneFollowCamera } from './zone-camera.js';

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

});
