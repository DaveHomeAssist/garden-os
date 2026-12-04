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
import { dampFactor } from '../village/follow-camera.js';

export const ZONE_CAMERA_DEFAULTS = Object.freeze({
  baseOffset: Object.freeze({ x: 0, y: 7.8, z: 9.6 }),
  lookHeight: 0.8,
  stiffness: 5.5,
  clampX: 4.6,
  clampZ: 4.6,
  minSpanWidth: 14,
});

export function createZoneFollowCamera(camera, options = {}) {
  const baseOffset = { ...ZONE_CAMERA_DEFAULTS.baseOffset, ...(options.baseOffset ?? {}) };
  const lookHeight = options.lookHeight ?? ZONE_CAMERA_DEFAULTS.lookHeight;
  const stiffness = options.stiffness ?? ZONE_CAMERA_DEFAULTS.stiffness;
  const clampX = options.clampX ?? ZONE_CAMERA_DEFAULTS.clampX;
  const clampZ = options.clampZ ?? ZONE_CAMERA_DEFAULTS.clampZ;
  const minSpanWidth = options.minSpanWidth ?? ZONE_CAMERA_DEFAULTS.minSpanWidth;

  const baseDistance = Math.hypot(baseOffset.y, baseOffset.z);
  let aspectScale = 1;
  let initialised = false;
  const target = { x: 0, y: lookHeight, z: 0 };

  function clamp(value, limit) {
    if (!Number.isFinite(limit) || limit <= 0) return value;
    return Math.max(-limit, Math.min(limit, value));
  }

  function apply() {
    camera.position.set(
      target.x + baseOffset.x * aspectScale,
      target.y + baseOffset.y * aspectScale,
      target.z + baseOffset.z * aspectScale,
    );
    camera.lookAt(target.x, target.y, target.z);
  }

  function snap(pos) {
    if (!pos) return;
    target.x = clamp(pos.x ?? 0, clampX);
    target.y = lookHeight;
    target.z = clamp(pos.z ?? 0, clampZ);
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

  function update(dt, pos) {
    if (!pos) return;
    const goalX = clamp(pos.x ?? 0, clampX);
    const goalZ = clamp(pos.z ?? 0, clampZ);
    if (!initialised) {
      snap({ x: goalX, z: goalZ });
      return;
    }
    const k = dampFactor(stiffness, dt);
    target.x += (goalX - target.x) * k;
    target.z += (goalZ - target.z) * k;
    apply();
  }

  apply();

  return {
    snap,
    fit,
    update,
    getTarget: () => ({ ...target }),
  };
}
