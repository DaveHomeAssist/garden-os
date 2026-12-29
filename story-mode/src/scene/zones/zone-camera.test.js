import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createZoneFollowCamera } from './zone-camera.js';

describe('zone follow camera', () => {
  it('smoothly follows the player and clamps within the diorama footprint', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { clampX: 4.5, clampZ: 4.5, headingFollow: false });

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
    expect(camera.aspect).toBeCloseTo(390 / 844, 5);
  });

  it('turns behind a walking gardener when heading follow is on', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { headingFollow: true, clampX: 20, clampZ: 20 });
    rig.snap({ x: 0, z: 0 });
    expect(rig.getAzimuth()).toBe(0);
    const dt = 1 / 60;
    let x = 0;
    for (let i = 0; i < 180; i += 1) {
      x += 1.85 * dt;
      rig.update(dt, { x, z: 0 });
    }
    expect(rig.getAzimuth()).toBeLessThan(-80 * Math.PI / 180);
  });

  it('orbits on a manual yaw and holds through a portrait fit', () => {
    const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
    const rig = createZoneFollowCamera(camera, { headingFollow: false });
    rig.snap({ x: 0, z: 0 });
    rig.orbit(0.6);
    expect(rig.getAzimuth()).toBeCloseTo(0.6, 9);
    rig.fit(390 / 844);
    expect(rig.getAzimuth()).toBeCloseTo(0.6, 9);
    expect(camera.aspect).toBeCloseTo(390 / 844, 5);
  });

  it('keeps cottage orbit locked so indoor walls cannot hide the gardener', () => {
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 60);
    const rig = createZoneFollowCamera(camera, {
      diorama: true,
      headingFollow: false,
      orbit: false,
      clampX: 2.1,
      clampZ: 1.7,
    });
    rig.snap({ x: 0, z: 0 });
    rig.setOrbitEnabled(true);
    rig.orbit(Math.PI);
    expect(rig.getAzimuth()).toBe(0);
  });

  it('damps independently of frame rate', () => {
    const run = (fps) => {
      const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 100);
      const rig = createZoneFollowCamera(camera, { headingFollow: false, clampX: 20, clampZ: 20 });
      rig.snap({ x: 0, z: 0 });
      const dt = 1 / fps;
      for (let i = 0; i < fps; i += 1) rig.update(dt, { x: 3, z: 0 });
      return rig.getTarget().x;
    };
    expect(run(30)).toBeCloseTo(run(144), 5);
  });
});
