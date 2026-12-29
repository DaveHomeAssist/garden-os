/**
 * Shared camera for Story Mode outer zones and the cottage.
 *
 * Outer zones keep their diorama framing (offset, clamp, portrait pull-back)
 * and pick up the Village heading-follow behaviour: yaw eases behind the
 * walking direction, Z/X and drag orbit, dead-zone free follow, exponential
 * damping. The cottage stays a clamped indoor follow with the same damping
 * and yaw orbit, without heading follow.
 */
import * as THREE from 'three';
import { dampFactor, headingFollowWanted } from '../camera-feel.js';
import { FOLLOW_DEFAULTS, wrapAngle, yawBehindHeading } from '../village/follow-camera.js';

export const ZONE_CAMERA_DEFAULTS = Object.freeze({
  baseOffset: Object.freeze({ x: 0, y: 7.8, z: 9.6 }),
  lookHeight: 0.8,
  stiffness: FOLLOW_DEFAULTS.stiffness,
  clampX: 4.6,
  clampZ: 4.6,
  minSpanWidth: 14,
  headingFollow: true,
  recenterWait: FOLLOW_DEFAULTS.recenterWait,
  recenterMinSpeed: FOLLOW_DEFAULTS.recenterMinSpeed,
  recenterMaxError: FOLLOW_DEFAULTS.recenterMaxError,
  yawGain: FOLLOW_DEFAULTS.yawGain,
  yawRateMax: FOLLOW_DEFAULTS.yawRateMax,
  yawAccel: FOLLOW_DEFAULTS.yawAccel,
  velocityRate: FOLLOW_DEFAULTS.velocityRate,
});

// A held move keeps its yaw until the raw input turns by more than this. Under
// the 45 degrees between neighbouring key directions, over a thumb's wobble.
const RELATCH_ANGLE = 40 * Math.PI / 180;

export function createZoneFollowCamera(camera, options = {}) {
  const diorama = options.diorama === true;
  const baseOffset = { ...ZONE_CAMERA_DEFAULTS.baseOffset, ...(options.baseOffset ?? {}) };
  const lookHeight = options.lookHeight ?? ZONE_CAMERA_DEFAULTS.lookHeight;
  const stiffness = options.stiffness ?? ZONE_CAMERA_DEFAULTS.stiffness;
  const clampX = options.clampX ?? ZONE_CAMERA_DEFAULTS.clampX;
  const clampZ = options.clampZ ?? ZONE_CAMERA_DEFAULTS.clampZ;
  const minSpanWidth = options.minSpanWidth ?? ZONE_CAMERA_DEFAULTS.minSpanWidth;
  const headingFollowDefault = options.headingFollow ?? (!diorama && headingFollowWanted());
  const recenterWait = options.recenterWait ?? ZONE_CAMERA_DEFAULTS.recenterWait;
  const recenterMinSpeed = options.recenterMinSpeed ?? ZONE_CAMERA_DEFAULTS.recenterMinSpeed;
  const recenterMaxError = options.recenterMaxError ?? ZONE_CAMERA_DEFAULTS.recenterMaxError;
  const yawGain = options.yawGain ?? ZONE_CAMERA_DEFAULTS.yawGain;
  const yawRateMax = options.yawRateMax ?? ZONE_CAMERA_DEFAULTS.yawRateMax;
  const yawAccel = options.yawAccel ?? ZONE_CAMERA_DEFAULTS.yawAccel;
  const velocityRate = options.velocityRate ?? ZONE_CAMERA_DEFAULTS.velocityRate;

  const baseDistance = Math.hypot(baseOffset.y, baseOffset.z);
  let aspectScale = 1;
  let initialised = false;
  let yaw = 0;
  let yawRate = 0;
  let headingFollow = Boolean(headingFollowDefault);
  let manualIdle = Infinity;
  const orbitAllowed = options.orbit !== false;
  let orbitEnabled = orbitAllowed;
  let inputLatch = null;
  let latchHeading = null; // raw input heading the latch was taken for
  let orbitedSinceLatch = false;
  const target = { x: 0, y: lookHeight, z: 0 };
  const prev = { x: 0, z: 0 };
  const vel = { x: 0, z: 0 };

  function clamp(value, limit) {
    if (!Number.isFinite(limit) || limit <= 0) return value;
    return Math.max(-limit, Math.min(limit, value));
  }

  function apply() {
    const ox = baseOffset.x * aspectScale;
    const oy = baseOffset.y * aspectScale;
    const oz = baseOffset.z * aspectScale;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    camera.position.set(
      target.x + ox * cos + oz * sin,
      target.y + oy,
      target.z - ox * sin + oz * cos,
    );
    camera.lookAt(target.x, target.y, target.z);
  }

  function snap(pos) {
    if (!pos) return;
    target.x = clamp(pos.x ?? 0, clampX);
    target.y = lookHeight;
    target.z = clamp(pos.z ?? 0, clampZ);
    prev.x = pos.x ?? 0;
    prev.z = pos.z ?? 0;
    vel.x = 0;
    vel.z = 0;
    yaw = 0;
    yawRate = 0;
    manualIdle = Infinity;
    initialised = true;
    apply();
  }

  function fit(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    if (Math.abs(camera.aspect - aspect) > 0.001) {
      camera.aspect = aspect;
    }
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const minDistance = (minSpanWidth * 0.5) / (halfTan * aspect);
    aspectScale = Math.max(1, minDistance / baseDistance);
    apply();
    camera.updateProjectionMatrix();
  }

  function updateYaw(dt, speed) {
    manualIdle += dt;
    let want = 0;
    if (headingFollow && manualIdle >= recenterWait && speed >= recenterMinSpeed) {
      const err = wrapAngle(yawBehindHeading(vel.x, vel.z) - yaw);
      if (Math.abs(err) <= recenterMaxError) {
        want = Math.max(-yawRateMax, Math.min(yawRateMax, err * yawGain));
      }
    }
    const step = yawAccel * dt;
    yawRate += Math.max(-step, Math.min(step, want - yawRate));
    if (Math.abs(yawRate) < 1e-5 && want === 0) yawRate = 0;
    if (yawRate !== 0) yaw = wrapAngle(yaw + yawRate * dt);
  }

  function update(dt, pos) {
    if (!pos) return;
    const goalX = clamp(pos.x ?? 0, clampX);
    const goalZ = clamp(pos.z ?? 0, clampZ);
    if (!initialised) {
      snap({ x: goalX, z: goalZ, y: pos.y });
      return;
    }
    const d = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (d <= 0) {
      apply();
      return;
    }
    const kv = dampFactor(velocityRate, d);
    vel.x += ((((pos.x ?? 0) - prev.x) / d) - vel.x) * kv;
    vel.z += ((((pos.z ?? 0) - prev.z) / d) - vel.z) * kv;
    prev.x = pos.x ?? 0;
    prev.z = pos.z ?? 0;
    const speed = Math.hypot(vel.x, vel.z);

    const k = dampFactor(stiffness, d);
    target.x += (goalX - target.x) * k;
    target.z += (goalZ - target.z) * k;
    updateYaw(d, speed);
    apply();
  }

  apply();

  return {
    snap,
    fit,
    update,
    getTarget: () => ({ ...target }),
    getAzimuth: () => yaw,
    /**
     * Yaw to map held movement with, latched so a steady hold walks a straight
     * line while the camera swings. `dir` is the raw input ({ x, z }): a new
     * direction (D rolled into W) latches again, so it means what is on screen.
     */
    getInputAzimuth(moving, dir = null) {
      if (!moving) { inputLatch = null; latchHeading = null; return yaw; }
      const heading = dir && (dir.x || dir.z) ? Math.atan2(dir.x, dir.z) : null;
      const turned = heading !== null && latchHeading !== null
        && Math.abs(wrapAngle(heading - latchHeading)) > RELATCH_ANGLE;
      if (inputLatch === null || orbitedSinceLatch || turned) {
        inputLatch = yaw;
        latchHeading = heading;
        orbitedSinceLatch = false;
      }
      return inputLatch;
    },
    orbit(delta) {
      if (!orbitEnabled || !Number.isFinite(delta) || delta === 0) return;
      yaw = wrapAngle(yaw + delta);
      yawRate = 0;
      manualIdle = 0;
      orbitedSinceLatch = true;
      apply();
    },
    setOrbitEnabled(on) { orbitEnabled = orbitAllowed && Boolean(on); },
    setHeadingFollow(on) { headingFollow = Boolean(on); if (!headingFollow) yawRate = 0; },
  };
}
