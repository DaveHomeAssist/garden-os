import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  FOLLOW_DEFAULTS,
  PORTRAIT_FOLLOW,
  createFollowRig,
  dampFactor,
  followOffset,
  resolveFollowFrame,
  segmentHitsOrientedBox,
  verticalFovForAspect,
} from './follow-camera.js';
import { createTriggerTracker } from './village-triggers.js';
import { createVillageScene } from './village-scene.js';

describe('follow camera', () => {
  it('damps independently of frame rate', () => {
    const run = (fps, seconds) => {
      // Exact damping check: no dead-zone slack, and a step under the teleport snap distance.
      const rig = createFollowRig({ deadZoneRelease: 0 });
      rig.snap({ x: 0, z: 0 });
      for (let i = 0; i < fps * seconds; i += 1) rig.update({ x: 3, z: -1.2 }, 1 / fps);
      return rig.getTarget();
    };
    const a = run(30, 0.5);
    const b = run(144, 0.5);
    const c = run(60, 0.5);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.z).toBeCloseTo(c.z, 6);
    expect(a.x).toBeGreaterThan(0);
    expect(a.x).toBeLessThan(3);
    expect(dampFactor(6, 0)).toBe(0);
  });

  it('uses a fixed yaw and the planned pitch/distance', () => {
    const off = followOffset({ pitchDeg: 50, distance: 11, yaw: 0 });
    expect(off.x).toBeCloseTo(0, 9);
    expect(Math.hypot(off.x, off.y, off.z)).toBeCloseTo(11, 9);
    expect(Math.atan2(off.y, off.z) * 180 / Math.PI).toBeCloseTo(50, 6);
    expect(createFollowRig().getAzimuth()).toBe(0);
  });

  it('seeds a zone-return handoff and damps onto the follow pose without snapping', () => {
    const rig = createFollowRig({ headingFollow: false });
    const camera = { position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, lookAt() {} };
    rig.snap({ x: 0, z: 0 });
    const rest = rig.getPosition();
    rig.seedHandoff({
      yaw: Math.PI / 2,
      player: { x: -9, z: -4.5 },
      camera: { x: 2, y: 8.6, z: 3.6 },
    });
    rig.apply(camera);
    expect(rig.getAzimuth()).toBeCloseTo(Math.PI / 2, 9);
    expect(camera.position.x).toBeCloseTo(2, 6);
    expect(camera.position.z).toBeCloseTo(3.6, 6);
    const dest = followOffset({ ...FOLLOW_DEFAULTS, yaw: Math.PI / 2 });
    const destPos = { x: -9 + dest.x, z: -4.5 + dest.z };
    const startGap = Math.hypot(camera.position.x - destPos.x, camera.position.z - destPos.z);
    rig.update({ x: -9, z: -4.5 }, 1 / 60);
    rig.apply(camera);
    const midGap = Math.hypot(camera.position.x - destPos.x, camera.position.z - destPos.z);
    expect(midGap).toBeGreaterThan(0.2);
    expect(midGap).toBeLessThan(startGap);
    expect(rest.z).toBeGreaterThan(0);
    for (let i = 0; i < 180; i += 1) {
      rig.update({ x: -9, z: -4.5 }, 1 / 60);
      rig.apply(camera);
    }
    const settled = followOffset({ ...FOLLOW_DEFAULTS, yaw: Math.PI / 2 });
    expect(camera.position.x).toBeCloseTo(-9 + settled.x, 1);
    expect(camera.position.z).toBeCloseTo(-4.5 + settled.z, 1);
  });

  it('keeps the 50° / 11 m rig on desktop and phone landscape', () => {
    for (const aspect of [16 / 9, 1280 / 800, 844 / 390, 1]) {
      const frame = resolveFollowFrame(aspect);
      expect(frame.pitchDeg).toBe(FOLLOW_DEFAULTS.pitchDeg);
      expect(frame.distance).toBe(FOLLOW_DEFAULTS.distance);
      expect(frame.lookAhead).toBe(0);
      expect(frame.yaw).toBe(0);
      expect(frame.narrow).toBe(0);
      expect(frame.fov).toBeCloseTo(45, 5);
    }
  });

  it('frames a 390×844 phone lower and closer than the old 68° top-down view', () => {
    const aspect = 390 / 844;
    // The previous policy opened the vertical FOV to its cap on this aspect.
    expect(verticalFovForAspect(aspect)).toBeCloseTo(68, 4);
    const frame = resolveFollowFrame(aspect);
    expect(frame.narrow).toBe(1);
    expect(frame.pitchDeg).toBe(PORTRAIT_FOLLOW.pitchDeg);
    expect(frame.distance).toBe(PORTRAIT_FOLLOW.distance);
    expect(frame.lookAhead).toBe(PORTRAIT_FOLLOW.lookAhead);
    expect(frame.fov).toBe(PORTRAIT_FOLLOW.fov);
    expect(frame.pitchDeg).toBeLessThan(35);
    expect(frame.fov).toBeLessThan(50);
    expect(frame.yaw).toBe(0);
  });

  it('blends between the wide rig and the portrait rig', () => {
    const mid = resolveFollowFrame(0.75);
    expect(mid.narrow).toBeGreaterThan(0);
    expect(mid.narrow).toBeLessThan(1);
    expect(mid.pitchDeg).toBeGreaterThan(PORTRAIT_FOLLOW.pitchDeg);
    expect(mid.pitchDeg).toBeLessThan(FOLLOW_DEFAULTS.pitchDeg);
    expect(mid.distance).toBeGreaterThan(PORTRAIT_FOLLOW.distance);
    expect(mid.distance).toBeLessThan(FOLLOW_DEFAULTS.distance);
  });

  it('places a portrait phone camera so the character and the street ahead are both in frame', () => {
    const village = createVillageScene({
      renderer: null,
      quality: { tier: 'high', choice: 'high', source: 'test' },
      overlayParent: null,
      loadProps: false,
    });
    village.setPlayerPose({ x: 0, z: 0, facingY: 0 });
    village.camera.aspect = 390 / 844;
    village.update(1 / 30);
    const cam = village.camera;
    cam.updateMatrixWorld(true);
    const project = (y, z) => new THREE.Vector3(0, y, z).project(cam);
    const head = project(0.8, 0);
    const feet = project(0.02, 0);
    const ahead = project(0, -8);
    const body = Math.abs(head.y - feet.y);
    // Was ~0.065 of NDC (about 3% of a 844 px screen) at 50° / 68°.
    expect(body).toBeGreaterThan(0.18);
    expect(feet.y).toBeGreaterThan(-0.55);
    expect(ahead.y).toBeGreaterThan(head.y + 0.25);
    expect(Math.abs(ahead.x)).toBeLessThan(1);
    expect(Math.abs(ahead.y)).toBeLessThan(1);
    expect(cam.position.y).toBeGreaterThan(4.5);
    expect(cam.position.y).toBeLessThan(7);
    expect(cam.fov).toBeCloseTo(PORTRAIT_FOLLOW.fov, 4);
    expect(village.getCameraAzimuth()).toBe(0);
    village.dispose();
  });

  it('does not move the wide-aspect follow camera', () => {
    const village = createVillageScene({
      renderer: null,
      quality: { tier: 'high', choice: 'high', source: 'test' },
      overlayParent: null,
      loadProps: false,
    });
    village.setPlayerPose({ x: 0, z: 0, facingY: 0 });
    village.camera.aspect = 16 / 9;
    village.update(1 / 30);
    const off = followOffset(FOLLOW_DEFAULTS);
    expect(village.camera.fov).toBeCloseTo(45, 4);
    expect(village.camera.position.x).toBeCloseTo(off.x, 5);
    expect(village.camera.position.y).toBeCloseTo(FOLLOW_DEFAULTS.lookHeight + off.y, 5);
    expect(village.camera.position.z).toBeCloseTo(off.z, 5);
    village.dispose();
  });

  it('finds houses between camera and player (cutaway test)', () => {
    const house = { x: 0, z: 4, w: 8, d: 7, h: 4.7, rotationY: 0.4 };
    const player = { x: 0, y: 1, z: 0 };
    const camBehindHouse = { x: 0, y: 8.4, z: 7.1 };
    expect(segmentHitsOrientedBox(camBehindHouse, player, house)).toBe(true);
    expect(segmentHitsOrientedBox({ x: 0, y: 8.4, z: -7 }, { x: 0, y: 1, z: -14 }, house)).toBe(false);
  });
});

describe('trigger API (matches #77 adapter)', () => {
  const seedBox = { id: 'seed_box', type: 'open_seeds', position: { x: 0, y: 0, z: 0 }, radius: 1.2, prompt: 'Seed box', plotId: null, target: null, exit: null };
  const plot = { id: 'plot_home', type: 'enter_plot', position: { x: 1.5, y: 0, z: 0 }, radius: 1.8, prompt: 'Your garden', plotId: 'home', target: null, exit: { x: 1.5, z: 4, facingY: 0.3 } };

  it('calls listener(phase, trigger) with 0.3 m hysteresis and no repeat while lingering', () => {
    const tracker = createTriggerTracker([seedBox]);
    const cb = vi.fn();
    const off = tracker.onTrigger(cb);
    tracker.update({ x: 2, z: 0 });
    expect(cb).not.toHaveBeenCalled();
    tracker.update({ x: 1.15, z: 0 });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toBe('enter');
    expect(cb.mock.calls[0][1]).toMatchObject({ id: 'seed_box', type: 'open_seeds', prompt: 'Seed box' });
    for (const x of [1.25, 1.19, 1.45, 1.21, 1.49]) tracker.update({ x, z: 0 });
    expect(cb).toHaveBeenCalledTimes(1);
    tracker.update({ x: 1.51, z: 0 });
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb.mock.calls[1][0]).toBe('leave');
    off();
    tracker.update({ x: 0, z: 0 });
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('emits overlapping triggers separately, in the order they are entered', () => {
    const tracker = createTriggerTracker([plot, seedBox]);
    const seen = [];
    tracker.onTrigger((phase, t) => seen.push(`${phase}:${t.id}`));
    tracker.update({ x: 3.0, z: 0 }); // inside plot only
    tracker.update({ x: 1.0, z: 0 }); // now inside both
    expect(seen).toEqual(['enter:plot_home', 'enter:seed_box']);
    // same-update double enter: deepest (crossed first) fires first
    const t2 = createTriggerTracker([plot, seedBox]);
    const seen2 = [];
    t2.onTrigger((phase, t) => seen2.push(t.id));
    t2.update({ x: 0.1, z: 0 });
    expect(seen2).toEqual(['seed_box', 'plot_home']);
  });

  it('passes the plot exit spot on the trigger', () => {
    const tracker = createTriggerTracker([plot]);
    const cb = vi.fn();
    tracker.onTrigger(cb);
    tracker.update({ x: 1.5, z: 0 });
    expect(cb.mock.calls[0][1].exit).toEqual({ x: 1.5, z: 4, facingY: 0.3 });
  });

  it('reseed() moves without stale enter/leave events', () => {
    const tracker = createTriggerTracker([plot, seedBox]);
    const cb = vi.fn();
    tracker.onTrigger(cb);
    tracker.update({ x: 0, z: 0 });
    expect(cb).toHaveBeenCalledTimes(2);
    tracker.reseed({ x: 1.5, z: 4 }); // teleport to the exit spot
    tracker.update({ x: 1.5, z: 4 });
    expect(cb).toHaveBeenCalledTimes(2);
    tracker.reseed({ x: 1.5, z: 0.5 }); // land inside the plot: no enter either
    tracker.update({ x: 1.5, z: 0.5 });
    expect(cb).toHaveBeenCalledTimes(2);
    tracker.update({ x: 1.5, z: 3 }); // walking out still leaves normally
    expect(cb).toHaveBeenLastCalledWith('leave', expect.objectContaining({ id: 'plot_home' }));
  });
});
