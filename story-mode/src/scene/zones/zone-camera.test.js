import { describe, expect, it, afterEach } from 'vitest';
import * as THREE from 'three';

import {
  createZoneFollowCamera,
  setGlobalZoneCameraOverride,
  clearGlobalZoneCameraOverride,
} from './zone-camera.js';

describe('zone follow camera', () => {
  afterEach(() => {
    clearGlobalZoneCameraOverride();
  });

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
    rig.dispose();
  });

  it('pulls back on portrait viewports while preserving the current look target', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { clampX: 4.6, clampZ: 4.6, minSpanWidth: 14 });
    rig.snap({ x: 2, z: 1 });
    const desktopDist = camera.position.distanceTo(new THREE.Vector3(2, 0.8, 1));

    rig.fit(390 / 844);
    const phoneDist = camera.position.distanceTo(new THREE.Vector3(2, 0.8, 1));
    expect(phoneDist).toBeGreaterThan(desktopDist * 1.5);
    rig.dispose();
  });

  it('supports manual-orbit mode and clamps yaw when maxYawDeg is set', () => {
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 60);
    const rig = createZoneFollowCamera(camera, { mode: 'manual-orbit', maxYawDeg: 25 });
    rig.snap({ x: 0, z: 0 });

    rig.orbit(Math.PI / 2); // 90 deg requested
    const deg = (rig.getAzimuth() * 180) / Math.PI;
    expect(deg).toBeCloseTo(25, 1);
    rig.dispose();
  });

  it('supports soft-nudge and global override propagation across active rigs', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { clampX: 6, clampZ: 6 });
    rig.snap({ x: 0, z: 0 });

    setGlobalZoneCameraOverride({ mode: 'soft-nudge', nudgeMaxDeg: 20 });
    expect(rig.getConfig().mode).toBe('soft-nudge');

    for (let i = 1; i <= 20; i += 1) {
      rig.update(0.05, { x: i * 0.25, z: 0 });
    }
    expect(Math.abs(rig.getAzimuth())).toBeGreaterThan(0.05);
    expect((Math.abs(rig.getAzimuth()) * 180) / Math.PI).toBeLessThanOrEqual(20.1);
    rig.dispose();
  });
});
