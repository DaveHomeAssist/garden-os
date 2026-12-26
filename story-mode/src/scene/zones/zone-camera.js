/**
 * Shared smooth player-follow camera for Story Mode outer zones
 * (Neighborhood, Meadow, Forest Edge, Market Square, Riverside, Greenhouse,
 * Festival Grounds).
 *
 * Uses the same frame-rate-independent exponential damping as the Village
 * follow camera while softly clamping the look target inside each zone's
 * diorama footprint and pulling back on narrow portrait viewports so
 * street-edge NPC tags stay in view.
 */
import * as THREE from 'three';
import { dampFactor, wrapAngle, yawBehindHeading } from '../village/follow-camera.js';

const DEG = Math.PI / 180;

export const ZONE_CAMERA_MODES = Object.freeze([
  'fixed',
  'polished-fixed',
  'manual-orbit',
  'soft-nudge',
  'heading-follow',
]);

export const ZONE_CAMERA_DEFAULTS = Object.freeze({
  mode: 'fixed',
  baseOffset: Object.freeze({ x: 0, y: 7.8, z: 9.6 }),
  lookHeight: 0.8,
  stiffness: 5.5,
  clampX: 4.6,
  clampZ: 4.6,
  minSpanWidth: 14,
  // Optional yaw limit (e.g. walled interiors like cottage)
  maxYawDeg: null,
  // Polished-fixed options
  deadZone: 0.45,
  settle: 0.05,
  leadTime: 0.35,
  leadMax: 1.4,
  leadMinSpeed: 0.3,
  leadRate: 3,
  velocityRate: 10,
  // Soft-nudge options
  nudgeMaxDeg: 20,
  nudgeRate: 2.2,
  // Heading-follow options
  recenterWait: 1.2,
  recenterMinSpeed: 0.9,
  recenterMaxError: 120 * DEG,
  yawGain: 2.0,
  yawRateMax: 70 * DEG,
  yawAccel: 180 * DEG,
});

// Shared live override for test harness so switching zones keeps active tuning
let globalOverride = {};
const activeRigs = new Set();

export function setGlobalZoneCameraOverride(patch = {}) {
  globalOverride = { ...globalOverride, ...patch };
  for (const rig of activeRigs) {
    rig.setConfig(patch);
  }
}

export function getGlobalZoneCameraOverride() {
  return { ...globalOverride };
}

export function clearGlobalZoneCameraOverride() {
  globalOverride = {};
  for (const rig of activeRigs) {
    rig.resetConfig();
  }
}

export function zoneCameraHooks(followCamera) {
  return {
    getCameraAzimuth: () => followCamera.getAzimuth(),
    getCameraInputAzimuth: (moving) => followCamera.getInputAzimuth(moving),
    orbitCamera: (delta) => followCamera.orbit(delta),
    getCameraRig: () => followCamera,
  };
}

export function createZoneFollowCamera(camera, options = {}) {
  const initialCfg = {
    ...ZONE_CAMERA_DEFAULTS,
    ...options,
    baseOffset: { ...ZONE_CAMERA_DEFAULTS.baseOffset, ...(options.baseOffset ?? {}) },
  };
  const cfg = {
    ...initialCfg,
    ...globalOverride,
    baseOffset: {
      ...initialCfg.baseOffset,
      ...(globalOverride.baseOffset ?? {}),
    },
  };

  let aspectScale = 1;
  let initialised = false;
  let lastAspect = camera.aspect || (16 / 9);
  const target = { x: 0, y: cfg.lookHeight, z: 0 };
  const prev = { x: 0, z: 0 };
  const vel = { x: 0, z: 0 };
  const lead = { x: 0, z: 0 };
  let following = false;
  let yaw = 0;
  let yawRate = 0;
  let manualIdle = Infinity;
  let inputLatch = null;
  let orbitedSinceLatch = false;

  function clamp(value, limit) {
    if (!Number.isFinite(limit) || limit <= 0) return value;
    return Math.max(-limit, Math.min(limit, value));
  }

  function clampYaw(nextYaw) {
    const wrapped = wrapAngle(nextYaw);
    if (Number.isFinite(cfg.maxYawDeg) && cfg.maxYawDeg >= 0) {
      const lim = cfg.maxYawDeg * DEG;
      return Math.max(-lim, Math.min(lim, wrapped));
    }
    return wrapped;
  }

  function baseDistance() {
    return Math.hypot(cfg.baseOffset.y, cfg.baseOffset.z);
  }

  function recomputeAspectScale() {
    if (!Number.isFinite(lastAspect) || lastAspect <= 0) return;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const minDistance = (cfg.minSpanWidth * 0.5) / (halfTan * lastAspect);
    const dist = Math.max(0.1, baseDistance());
    aspectScale = Math.max(1, minDistance / dist);
  }

  function apply() {
    const bx = cfg.baseOffset.x * aspectScale;
    const by = cfg.baseOffset.y * aspectScale;
    const bz = cfg.baseOffset.z * aspectScale;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const ox = bx * c + bz * s;
    const oz = -bx * s + bz * c;
    const aimX = target.x + lead.x;
    const aimY = target.y;
    const aimZ = target.z + lead.z;
    camera.position.set(aimX + ox, aimY + by, aimZ + oz);
    camera.lookAt(aimX, aimY, aimZ);
  }

  function snap(pos) {
    if (!pos) return;
    target.x = clamp(pos.x ?? 0, cfg.clampX);
    target.y = cfg.lookHeight;
    target.z = clamp(pos.z ?? 0, cfg.clampZ);
    prev.x = pos.x ?? 0;
    prev.z = pos.z ?? 0;
    vel.x = 0;
    vel.z = 0;
    lead.x = 0;
    lead.z = 0;
    following = false;
    yawRate = 0;
    initialised = true;
    apply();
  }

  function fit(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    lastAspect = aspect;
    if (Math.abs(camera.aspect - aspect) > 0.001) {
      camera.aspect = aspect;
    }
    recomputeAspectScale();
    apply();
    camera.updateProjectionMatrix();
  }

  function orbit(delta) {
    if (!Number.isFinite(delta) || delta === 0) return;
    if (cfg.mode !== 'manual-orbit' && cfg.mode !== 'heading-follow') return;
    yaw = clampYaw(yaw + delta);
    yawRate = 0;
    manualIdle = 0;
    orbitedSinceLatch = true;
    apply();
  }

  function update(dt, pos) {
    if (!pos) return;
    const goalX = clamp(pos.x ?? 0, cfg.clampX);
    const goalZ = clamp(pos.z ?? 0, cfg.clampZ);
    if (!initialised) {
      snap({ x: goalX, z: goalZ });
      return;
    }
    const d = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (d <= 0) { apply(); return; }

    // Estimate walk velocity from raw player position
    const kv = dampFactor(cfg.velocityRate, d);
    vel.x += (((pos.x - prev.x) / d) - vel.x) * kv;
    vel.z += (((pos.z - prev.z) / d) - vel.z) * kv;
    prev.x = pos.x;
    prev.z = pos.z;
    const speed = Math.hypot(vel.x, vel.z);

    // Position follow
    if (cfg.mode === 'polished-fixed') {
      const gap = Math.hypot(goalX - target.x, goalZ - target.z);
      if (!following && gap > cfg.deadZone) following = true;
      if (following && gap < cfg.settle && speed < cfg.leadMinSpeed) following = false;
      if (following) {
        const k = dampFactor(cfg.stiffness, d);
        target.x += (goalX - target.x) * k;
        target.z += (goalZ - target.z) * k;
      }
      let gx = 0;
      let gz = 0;
      if (speed > cfg.leadMinSpeed) {
        const len = Math.min(cfg.leadMax, cfg.leadTime * speed);
        gx = (vel.x / speed) * len;
        gz = (vel.z / speed) * len;
      }
      const kl = dampFactor(cfg.leadRate, d);
      lead.x += (gx - lead.x) * kl;
      lead.z += (gz - lead.z) * kl;
    } else {
      const k = dampFactor(cfg.stiffness, d);
      target.x += (goalX - target.x) * k;
      target.z += (goalZ - target.z) * k;
      if (lead.x !== 0 || lead.z !== 0) {
        const kl = dampFactor(cfg.leadRate, d);
        lead.x += (0 - lead.x) * kl;
        lead.z += (0 - lead.z) * kl;
        if (Math.hypot(lead.x, lead.z) < 1e-4) { lead.x = 0; lead.z = 0; }
      }
    }
    target.y = cfg.lookHeight;

    // Yaw behavior by mode
    manualIdle += d;
    if (cfg.mode === 'fixed' || cfg.mode === 'polished-fixed') {
      if (yaw !== 0) {
        yaw += (0 - yaw) * dampFactor(6, d);
        if (Math.abs(yaw) < 1e-4) yaw = 0;
      }
      yawRate = 0;
    } else if (cfg.mode === 'soft-nudge') {
      const maxRad = (cfg.nudgeMaxDeg ?? 20) * DEG;
      let desired = 0;
      if (speed > cfg.leadMinSpeed) {
        // Lean slightly toward the horizontal travel direction
        desired = clampYaw(Math.max(-maxRad, Math.min(maxRad, (vel.x / Math.max(speed, 1)) * maxRad)));
      }
      const kn = dampFactor(cfg.nudgeRate, d);
      yaw = clampYaw(yaw + (desired - yaw) * kn);
      yawRate = 0;
    } else if (cfg.mode === 'heading-follow') {
      let want = 0;
      if (manualIdle >= cfg.recenterWait && speed >= cfg.recenterMinSpeed) {
        const err = wrapAngle(yawBehindHeading(vel.x, vel.z) - yaw);
        if (Math.abs(err) <= cfg.recenterMaxError) {
          want = Math.max(-cfg.yawRateMax, Math.min(cfg.yawRateMax, err * cfg.yawGain));
        }
      }
      const step = cfg.yawAccel * d;
      yawRate += Math.max(-step, Math.min(step, want - yawRate));
      if (Math.abs(yawRate) < 1e-5 && want === 0) yawRate = 0;
      if (yawRate !== 0) {
        yaw = clampYaw(yaw + yawRate * d);
      }
    }

    apply();
  }

  function setConfig(patch = {}) {
    if (!patch) return;
    if (patch.mode && ZONE_CAMERA_MODES.includes(patch.mode)) {
      cfg.mode = patch.mode;
      if (cfg.mode === 'fixed' || cfg.mode === 'polished-fixed') {
        yaw = 0;
        yawRate = 0;
      }
    }
    if (patch.baseOffset) {
      if (Number.isFinite(patch.baseOffset.x)) cfg.baseOffset.x = patch.baseOffset.x;
      if (Number.isFinite(patch.baseOffset.y)) cfg.baseOffset.y = patch.baseOffset.y;
      if (Number.isFinite(patch.baseOffset.z)) cfg.baseOffset.z = patch.baseOffset.z;
    }
    for (const key of [
      'lookHeight', 'stiffness', 'clampX', 'clampZ', 'minSpanWidth',
      'deadZone', 'leadMax', 'leadTime', 'nudgeMaxDeg', 'nudgeRate',
      'recenterWait', 'yawGain', 'yawRateMax', 'yawAccel',
    ]) {
      if (Number.isFinite(patch[key])) cfg[key] = patch[key];
    }
    recomputeAspectScale();
    apply();
  }

  function resetConfig() {
    Object.assign(cfg, initialCfg, { baseOffset: { ...initialCfg.baseOffset } });
    yaw = 0;
    yawRate = 0;
    lead.x = 0;
    lead.z = 0;
    recomputeAspectScale();
    apply();
  }

  apply();

  const rig = {
    config: cfg,
    snap,
    fit,
    update,
    orbit,
    resetYaw() { yaw = 0; yawRate = 0; apply(); },
    setConfig,
    resetConfig,
    getConfig: () => ({ ...cfg, baseOffset: { ...cfg.baseOffset } }),
    getTarget: () => ({ ...target }),
    getAzimuth: () => yaw,
    getInputAzimuth(moving) {
      if (cfg.mode === 'fixed' || cfg.mode === 'polished-fixed') return 0;
      if (!moving) { inputLatch = null; return yaw; }
      if (inputLatch === null || orbitedSinceLatch) { inputLatch = yaw; orbitedSinceLatch = false; }
      return inputLatch;
    },
    getTelemetry: () => ({
      mode: cfg.mode,
      yawDeg: Math.round((yaw / DEG) * 10) / 10,
      speed: Math.round(Math.hypot(vel.x, vel.z) * 100) / 100,
      targetX: Math.round(target.x * 100) / 100,
      targetZ: Math.round(target.z * 100) / 100,
      offsetY: cfg.baseOffset.y,
      offsetZ: cfg.baseOffset.z,
      stiffness: cfg.stiffness,
    }),
    dispose() { activeRigs.delete(rig); },
  };
  activeRigs.add(rig);
  return rig;
}
