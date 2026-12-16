import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createWalkTargetRing, WALK_RING_NAME } from './walk-target-ring.js';
import { createVillageScene } from './village-scene.js';

const frames = (ring, n, dt = 1 / 30) => { for (let i = 0; i < n; i += 1) ring.update(dt); };

describe('walk target ring', () => {
  it('is one hidden mesh until a target is set, and reuses its geometry and material', () => {
    const ring = createWalkTargetRing();
    const meshes = [];
    ring.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    expect(meshes).toHaveLength(1);
    expect(ring.group.name).toBe(WALK_RING_NAME);
    expect(ring.group.visible).toBe(false);
    const geometry = meshes[0].geometry;
    const material = meshes[0].material;
    ring.setTarget({ x: 1, z: 2 });
    frames(ring, 6);
    ring.setTarget(null);
    frames(ring, 20);
    ring.setTarget({ x: 4, z: 5 });
    frames(ring, 6);
    const after = [];
    ring.group.traverse((o) => { if (o.isMesh) after.push(o); });
    expect(after).toHaveLength(1);
    expect(after[0].geometry).toBe(geometry);
    expect(after[0].material).toBe(material);
    ring.dispose();
  });

  it('shows at the target, fades out when cleared, and restarts on retarget', () => {
    const ring = createWalkTargetRing();
    ring.setTarget({ x: 1, z: 2 });
    frames(ring, 6);
    let s = ring.getDebugState();
    expect(s.visible).toBe(true);
    expect(s.active).toBe(true);
    expect(s.position).toEqual({ x: 1, z: 2 });
    const serial = s.serial;
    ring.setTarget({ x: -3, z: 0 });
    frames(ring, 6);
    s = ring.getDebugState();
    expect(s.position).toEqual({ x: -3, z: 0 });
    expect(s.serial).toBe(serial + 1);
    ring.setTarget(null);
    frames(ring, 20);
    s = ring.getDebugState();
    expect(s.visible).toBe(false);
    expect(s.active).toBe(false);
    ring.dispose();
  });
});

describe('village click-to-walk ring lifecycle', () => {
  const make = () => createVillageScene({ renderer: null, quality: { tier: 'low', choice: 'low', source: 'test' }, overlayParent: null, loadProps: false });
  const ringOf = (v) => v.getDebugState().walkRing;

  it('appears at the tap destination, moves on retarget, and hides when the walk is cancelled', () => {
    const v = make();
    v.setPlayerPose({ x: -14, z: 11.5, facingY: 0 });
    v.update(1 / 60);
    expect(ringOf(v).visible).toBe(false);
    expect(v.walkTo({ x: -14, z: 8.5 })).toBeTruthy();
    for (let i = 0; i < 6; i += 1) v.update(1 / 30);
    let s = ringOf(v);
    expect(s.visible).toBe(true);
    expect(Math.hypot(s.position.x + 14, s.position.z - 8.5)).toBeLessThan(0.6);
    // retarget
    expect(v.walkTo({ x: -11.5, z: 11.5 })).toBeTruthy();
    for (let i = 0; i < 6; i += 1) v.update(1 / 30);
    s = ringOf(v);
    expect(s.visible).toBe(true);
    expect(Math.hypot(s.position.x + 11.5, s.position.z - 11.5)).toBeLessThan(0.6);
    // cancel (keys / stick call clearWalk)
    v.clearWalk();
    for (let i = 0; i < 20; i += 1) v.update(1 / 30);
    expect(ringOf(v).visible).toBe(false);
    // one ring mesh in the scene
    let count = 0;
    v.scene.traverse((o) => { if (o.name === WALK_RING_NAME && o.isGroup) count += 1; });
    expect(count).toBe(1);
    v.dispose();
  });

  it('hides once the walk arrives', () => {
    const v = make();
    v.setPlayerPose({ x: -14, z: 11.5, facingY: 0 });
    v.update(1 / 60);
    v.walkTo({ x: -14, z: 9.5 });
    for (let i = 0; i < 6; i += 1) v.update(1 / 30);
    expect(ringOf(v).visible).toBe(true);
    // Drive the walker like the walk sim does, moving the player along its vector.
    let pos = { x: -14, z: 11.5 };
    for (let i = 0; i < 600 && v.hasWalkTarget(); i += 1) {
      const dir = v.getMovementVector(1 / 30);
      pos = { x: pos.x + dir.x * 3 / 30, z: pos.z + dir.z * 3 / 30 };
      v.setPlayerState({ position: pos, facing: 0 });
      v.update(1 / 30);
    }
    expect(v.hasWalkTarget()).toBe(false);
    for (let i = 0; i < 20; i += 1) v.update(1 / 30);
    expect(ringOf(v).visible).toBe(false);
    v.dispose();
  });

  it('hides when tap-to-move is switched off (panel open)', () => {
    const v = make();
    v.setPlayerPose({ x: -14, z: 11.5, facingY: 0 });
    v.walkTo({ x: -14, z: 8.5 });
    for (let i = 0; i < 6; i += 1) v.update(1 / 30);
    expect(ringOf(v).visible).toBe(true);
    v.setTapToMoveEnabled(false);
    for (let i = 0; i < 20; i += 1) v.update(1 / 30);
    expect(ringOf(v).visible).toBe(false);
    v.dispose();
  });
});
