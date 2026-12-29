// Follow camera, Dec 2026: heading follow (Dave's option b), look-ahead, dead
// zone, teleport snap and camera-relative input. Section 6 of the follow-camera
// research report (tests 1-6) plus the input and sign checks for a turning view.
// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import {
  FOLLOW_DEFAULTS,
  PORTRAIT_FOLLOW,
  cameraRelativeInput,
  createFollowRig,
  resolveFollowFrame,
  wrapAngle,
  yawBehindHeading,
} from './follow-camera.js';
import { createVillageScene, headingFollowWanted } from './village-scene.js';
import { screenBearing } from '../../ui/wayfinding.js';
import { getVillageLayout } from './village-layout.js';
import { buildVillageSigns } from './village-signs.js';
import WORLD_MAP from 'specs/WORLD_MAP.json';

const DEG = Math.PI / 180;
const K = FOLLOW_DEFAULTS.stiffness;

/** Walk a straight line at `speed` m/s along `dir` for `seconds` at `fps`. */
function walk(rig, { from = { x: 0, z: 0 }, dir = { x: 1, z: 0 }, speed = 1.85, seconds = 3, fps = 60, onStep } = {}) {
  const len = Math.hypot(dir.x, dir.z) || 1;
  const pos = { x: from.x, z: from.z };
  const dt = 1 / fps;
  const steps = Math.round(seconds * fps);
  for (let i = 0; i < steps; i += 1) {
    pos.x += (dir.x / len) * speed * dt;
    pos.z += (dir.z / len) * speed * dt;
    rig.update(pos, dt);
    onStep?.(pos, i);
  }
  return pos;
}

function stand(rig, pos, seconds, fps = 60, onStep) {
  for (let i = 0; i < Math.round(seconds * fps); i += 1) { rig.update(pos, 1 / fps); onStep?.(i); }
}

const lagOf = (rig, pos) => Math.hypot(pos.x - rig.getTarget().x, pos.z - rig.getTarget().z);

describe('follow camera: report section 6', () => {
  it('1. frame-rate independent: 10 s walks at 30, 60 and 144 fps end within 0.10 m', () => {
    for (const speed of [1.85, 4.7]) {
      const lags = [30, 60, 144].map((fps) => {
        const rig = createFollowRig({ headingFollow: false });
        rig.snap({ x: 0, z: 0 });
        const end = walk(rig, { speed, seconds: 10, fps, dir: { x: 0, z: -1 } });
        return lagOf(rig, end);
      });
      expect(Math.max(...lags) - Math.min(...lags)).toBeLessThanOrEqual(0.1);
    }
  });

  it('2. steady-state lag at k = 6 is within 10% of v / k (3 and 4.7 m/s)', () => {
    for (const speed of [3, 4.7]) {
      const rig = createFollowRig({ headingFollow: false });
      rig.snap({ x: 0, z: 0 });
      const end = walk(rig, { speed, seconds: 10, dir: { x: 0, z: -1 } });
      const ideal = speed / K;
      expect(Math.abs(lagOf(rig, end) - ideal) / ideal).toBeLessThan(0.1);
    }
  });

  it('3. never overshoots a step, even with 0.1 s frames', () => {
    for (const dt of [1 / 144, 1 / 30, 0.1]) {
      const rig = createFollowRig();
      rig.snap({ x: 0, z: 0 });
      const goal = { x: 3, z: -2 };
      for (let i = 0; i < 100; i += 1) {
        rig.update(goal, dt);
        const t = rig.getTarget();
        expect(t.x).toBeLessThanOrEqual(goal.x + 1e-9);
        expect(t.z).toBeGreaterThanOrEqual(goal.z - 1e-9);
      }
    }
  });

  it('4. settles within 0.05 m of the gardener within 1.5 s of a stop, and the look-ahead eases out', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    const end = walk(rig, { speed: 4.7, seconds: 4, dir: { x: 0, z: -1 } });
    stand(rig, end, 1.5);
    expect(lagOf(rig, end)).toBeLessThan(0.05);
    stand(rig, end, 1.5);
    expect(Math.hypot(rig.getLead().x, rig.getLead().z)).toBeLessThan(0.05);
  });

  it('5. a jump over 4 m snaps: no smear frames, no lead, no turn in flight', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    const end = walk(rig, { speed: 1.85, seconds: 3 });
    const far = { x: end.x + 20, z: end.z - 9 };
    rig.update(far, 1 / 60);
    expect(rig.getTarget().x).toBeCloseTo(far.x, 9);
    expect(rig.getTarget().z).toBeCloseTo(far.z, 9);
    expect(rig.getLead()).toEqual({ x: 0, z: 0 });
    expect(rig.getYawRate()).toBe(0);
    // A normal stride (well under 4 m) is still damped.
    rig.update({ x: far.x + 1, z: far.z }, 1 / 60);
    expect(rig.getTarget().x).toBeLessThan(far.x + 1);
  });

  it('6. heading held 3 s: yaw ends within 10° of behind the gardener, rate capped and eased', () => {
    for (const dir of [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 1, z: -1 }]) {
      const rig = createFollowRig();
      rig.snap({ x: 0, z: 0 });
      let maxRate = 0;
      let maxAccel = 0;
      let lastRate = 0;
      walk(rig, {
        dir,
        seconds: 3,
        onStep: () => {
          const r = rig.getYawRate();
          maxRate = Math.max(maxRate, Math.abs(r));
          maxAccel = Math.max(maxAccel, Math.abs(r - lastRate) * 60);
          lastRate = r;
        },
      });
      const goal = yawBehindHeading(dir.x, dir.z);
      expect(Math.abs(wrapAngle(goal - rig.getAzimuth()))).toBeLessThan(10 * DEG);
      expect(maxRate).toBeLessThanOrEqual(FOLLOW_DEFAULTS.yawRateMax + 1e-9);
      expect(maxAccel).toBeLessThanOrEqual(FOLLOW_DEFAULTS.yawAccel + 1e-6);
    }
  });
});

describe('follow camera: heading follow rules', () => {
  it('starts at the fixed home yaw (0) and holds it while the gardener stands', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    stand(rig, { x: 0, z: 0 }, 3);
    expect(rig.getAzimuth()).toBe(0);
  });

  it('does not turn while walking toward the camera (no spin), or slower than 1 m/s', () => {
    const toward = createFollowRig();
    toward.snap({ x: 0, z: 0 });
    walk(toward, { dir: { x: 0, z: 1 }, seconds: 3 });
    expect(toward.getAzimuth()).toBe(0);
    const slow = createFollowRig();
    slow.snap({ x: 0, z: 0 });
    walk(slow, { dir: { x: 1, z: 0 }, speed: 0.8, seconds: 3 });
    expect(slow.getAzimuth()).toBe(0);
  });

  it('does not overshoot the heading', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    const goal = yawBehindHeading(1, 0); // -90°
    let worst = 0;
    walk(rig, { dir: { x: 1, z: 0 }, seconds: 6, onStep: () => { worst = Math.min(worst, rig.getAzimuth()); } });
    expect(worst).toBeGreaterThan(goal - 2 * DEG);
  });

  it('a manual orbit holds for recenterWait, then the camera swings back behind the gardener', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    let pos = walk(rig, { dir: { x: 0, z: -1 }, seconds: 2 }); // already behind: yaw 0
    rig.orbit(60 * DEG);
    pos = walk(rig, { from: pos, dir: { x: 0, z: -1 }, seconds: FOLLOW_DEFAULTS.recenterWait * 0.9 });
    expect(rig.getAzimuth()).toBeCloseTo(60 * DEG, 9);
    walk(rig, { from: pos, dir: { x: 0, z: -1 }, seconds: 3 });
    expect(Math.abs(rig.getAzimuth())).toBeLessThan(10 * DEG);
  });

  it('heading follow off (reduced motion, ?camera=fixed) keeps the yaw fixed; manual orbit still works', () => {
    const rig = createFollowRig({ headingFollow: false });
    rig.snap({ x: 0, z: 0 });
    walk(rig, { dir: { x: 1, z: 0 }, seconds: 3 });
    expect(rig.getAzimuth()).toBe(0);
    rig.orbit(0.5);
    expect(rig.getAzimuth()).toBeCloseTo(0.5, 9);
    expect(headingFollowWanted({ matchMedia: () => ({ matches: true }), location: { search: '' } })).toBe(false);
    expect(headingFollowWanted({ matchMedia: () => ({ matches: false }), location: { search: '?camera=fixed' } })).toBe(false);
    expect(headingFollowWanted({ matchMedia: () => ({ matches: false }), location: { search: '' } })).toBe(true);
  });

  it('frame changes (syncFov every frame) never reset the live yaw; snap keeps it unless asked', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    rig.orbit(1);
    rig.setFrame(resolveFollowFrame(16 / 9));
    expect(rig.getAzimuth()).toBeCloseTo(1, 9);
    rig.snap({ x: 5, z: 5 });
    expect(rig.getAzimuth()).toBeCloseTo(1, 9);
    rig.snap({ x: 5, z: 5 }, { resetYaw: true });
    expect(rig.getAzimuth()).toBe(0);
  });
});

describe('follow camera: dead zone and look-ahead', () => {
  it('a shuffle inside the dead zone leaves the camera still; a real step moves it', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    stand(rig, { x: 0.3, z: -0.2 }, 1);
    expect(rig.getTarget().x).toBe(0);
    expect(rig.getTarget().z).toBe(0);
    stand(rig, { x: 1.2, z: 0 }, 2);
    expect(rig.getTarget().x).toBeGreaterThan(1.15);
  });

  it('engaging the follow ramps in (no lurch faster than the gardener)', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    let last = 0;
    let maxCamSpeed = 0;
    walk(rig, {
      speed: 1.85,
      dir: { x: 0, z: -1 },
      seconds: 2,
      onStep: () => { const z = rig.getTarget().z; maxCamSpeed = Math.max(maxCamSpeed, Math.abs(z - last) * 60); last = z; },
    });
    expect(maxCamSpeed).toBeLessThan(1.85 * 1.35);
  });

  it('leads by min(leadMax, 0.4 s x speed) along the walk, eased on a reversal', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    let pos = walk(rig, { speed: 1.85, dir: { x: 1, z: 0 }, seconds: 4 });
    expect(rig.getLead().x).toBeCloseTo(0.4 * 1.85, 1);
    pos = walk(rig, { from: pos, speed: 4.7, dir: { x: 1, z: 0 }, seconds: 4 });
    expect(rig.getLead().x).toBeCloseTo(Math.min(FOLLOW_DEFAULTS.leadMax, 0.4 * 4.7), 1);
    let maxJump = 0;
    let prev = rig.getLead().x;
    walk(rig, {
      from: pos,
      speed: 4.7,
      dir: { x: -1, z: 0 },
      seconds: 1,
      onStep: () => { const x = rig.getLead().x; maxJump = Math.max(maxJump, Math.abs(x - prev)); prev = x; },
    });
    expect(maxJump).toBeLessThan(0.15); // eased: no snap across the player
  });

  it('portrait frames cap the lead at PORTRAIT_FOLLOW.leadMax', () => {
    expect(resolveFollowFrame(390 / 844).leadMax).toBe(PORTRAIT_FOLLOW.leadMax);
    const rig = createFollowRig();
    rig.setFrame(resolveFollowFrame(390 / 844));
    rig.snap({ x: 0, z: 0 });
    walk(rig, { speed: 4.7, dir: { x: 0, z: -1 }, seconds: 4 });
    expect(Math.hypot(rig.getLead().x, rig.getLead().z)).toBeLessThanOrEqual(PORTRAIT_FOLLOW.leadMax + 1e-6);
  });
});

describe('camera-relative input and the objective arrow on a turning camera', () => {
  /** Unit vector the camera looks along (plan view), from the rig itself. */
  function viewForward(rig) {
    const cam = rig.getPosition();
    const at = rig.getAim();
    const len = Math.hypot(at.x - cam.x, at.z - cam.z);
    return { x: (at.x - cam.x) / len, z: (at.z - cam.z) / len };
  }

  it('W walks where the camera looks and D walks to screen right, at any yaw', () => {
    for (const yaw of [0, 0.7, -1.4, Math.PI / 2, Math.PI, -2.5]) {
      const rig = createFollowRig({ headingFollow: false });
      rig.snap({ x: 0, z: 0 });
      rig.orbit(yaw);
      const f = viewForward(rig);
      const w = cameraRelativeInput(0, -1, rig.getAzimuth());
      expect(w.x).toBeCloseTo(f.x, 6);
      expect(w.z).toBeCloseTo(f.z, 6);
      const d = cameraRelativeInput(1, 0, rig.getAzimuth());
      // screen right = forward rotated 90° clockwise in plan: (-f.z, f.x)
      expect(d.x).toBeCloseTo(-f.z, 6);
      expect(d.z).toBeCloseTo(f.x, 6);
    }
    expect(cameraRelativeInput(1, -1, 0)).toEqual({ x: 1, z: -1 });
  });

  it('holds the input yaw while a move is held (no spiral), re-latches on release or a manual orbit', () => {
    const rig = createFollowRig();
    rig.snap({ x: 0, z: 0 });
    const start = rig.getInputAzimuth(true);
    walk(rig, { dir: { x: 1, z: 0 }, seconds: 3, onStep: () => rig.getInputAzimuth(true) });
    expect(rig.getAzimuth()).toBeLessThan(-80 * DEG); // camera swung behind
    expect(rig.getInputAzimuth(true)).toBe(start); // D still walks east
    expect(rig.getInputAzimuth(false)).toBe(rig.getAzimuth());
    expect(rig.getInputAzimuth(true)).toBe(rig.getAzimuth());
    rig.orbit(0.3);
    expect(rig.getInputAzimuth(true)).toBe(rig.getAzimuth());
  });

  it('the objective arrow points at a spot straight ahead of the camera as "up", at any yaw', () => {
    for (const yaw of [0, 1, -2, Math.PI]) {
      const rig = createFollowRig({ headingFollow: false });
      rig.snap({ x: 0, z: 0 });
      rig.orbit(yaw);
      const f = viewForward(rig);
      expect(screenBearing(f.x * 10, f.z * 10, rig.getAzimuth())).toBeCloseTo(0, 6);
      // ...and a spot to screen right reads as +90°.
      expect(screenBearing(-f.z * 10, f.x * 10, rig.getAzimuth())).toBeCloseTo(Math.PI / 2, 6);
    }
  });
});

describe('village signs read from behind', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function getContext() {
      return { clearRect() {}, fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 10 }), canvas: this };
    };
  });

  it('prints each caption on the back face too, in the one label mesh', () => {
    const { group } = buildVillageSigns(getVillageLayout(), { state: null });
    expect(group.children.length).toBe(1);
    const geo = group.children[0].geometry;
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const exit = WORLD_MAP.zones.village.exitPoints[0].position;
    let front = 0;
    let back = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const near = Math.abs(pos.getX(i) - (exit.x + 0.35)) < 0.5 && Math.abs(pos.getY(i) - 2.32) < 0.3;
      if (!near) continue;
      if (Math.abs(pos.getZ(i) - (exit.z + 0.03)) < 1e-3 && nrm.getZ(i) > 0.99) front += 1;
      if (Math.abs(pos.getZ(i) - (exit.z - 0.03)) < 1e-3 && nrm.getZ(i) < -0.99) back += 1;
    }
    expect(front).toBeGreaterThan(0);
    expect(back).toBe(front);
    group.traverse((child) => { child.geometry?.dispose?.(); child.material?.map?.dispose?.(); child.material?.dispose?.(); });
  });
});

describe('village view drag orbit', () => {
  function fakeCanvas() {
    const el = new EventTarget();
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 });
    el.setPointerCapture = () => {};
    return el;
  }
  const fire = (el, type, init) => {
    const ev = new Event(type);
    Object.assign(ev, { button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerType: 'touch', isPrimary: true, ...init });
    el.dispatchEvent(ev);
  };
  function scene(el) {
    return createVillageScene({
      renderer: null, quality: { tier: 'low', choice: 'low', source: 'test' }, overlayParent: null, loadProps: false, inputElement: el,
    });
  }

  it('a sideways drag orbits and is not a tap; a second finger (stick held) can orbit too', () => {
    const el = fakeCanvas();
    const village = scene(el);
    fire(el, 'pointerdown', { pointerId: 2, clientX: 300, clientY: 400, isPrimary: false });
    for (let x = 290; x >= 100; x -= 10) fire(el, 'pointermove', { pointerId: 2, clientX: x, clientY: 400, isPrimary: false });
    fire(el, 'pointerup', { pointerId: 2, clientX: 100, clientY: 400, isPrimary: false });
    // Dragging left by half the width turns the view by about a quarter turn (yaw up).
    expect(village.getCameraAzimuth()).toBeGreaterThan(1);
    expect(village.hasWalkTarget()).toBe(false);
    // Another finger moving meanwhile is ignored by the tracked gesture.
    const yaw = village.getCameraAzimuth();
    fire(el, 'pointerdown', { pointerId: 3, clientX: 200, clientY: 400 });
    fire(el, 'pointermove', { pointerId: 4, clientX: 20, clientY: 400 });
    expect(village.getCameraAzimuth()).toBe(yaw);
    fire(el, 'pointercancel', { pointerId: 3 });
    village.setCameraOrbitEnabled(false);
    fire(el, 'pointerdown', { pointerId: 5, clientX: 300, clientY: 400 });
    for (let x = 290; x >= 100; x -= 10) fire(el, 'pointermove', { pointerId: 5, clientX: x, clientY: 400 });
    expect(village.getCameraAzimuth()).toBe(yaw);
    village.dispose();
  });

  // PR 145 review, Dec 29 2026: phones orbit through the touch overlay, which
  // calls orbitCamera directly, so a swipe turned the view mid-conversation.
  it('orbitCamera (keys and the touch overlay) respects the camera lock', () => {
    const village = scene(fakeCanvas());
    village.orbitCamera(0.4);
    const yaw = village.getCameraAzimuth();
    expect(yaw).toBeCloseTo(0.4, 9);
    village.setCameraOrbitEnabled(false);
    village.orbitCamera(0.5);
    expect(village.getCameraAzimuth()).toBe(yaw);
    village.setCameraOrbitEnabled(true);
    village.orbitCamera(0.5);
    expect(village.getCameraAzimuth()).toBeCloseTo(0.9, 9);
    village.dispose();
  });
});
