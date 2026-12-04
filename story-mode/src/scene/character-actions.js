/**
 * Expressive gardener action state machine & pose curves (pure JS, no Three.js).
 *
 * Complements plant-action.js with tool & social animations:
 *  - water:     leans forward and sweeps the watering can side-to-side
 *  - harvest:   crouches slightly and tugs upward with a double-hand lift
 *  - mulch:     scoops low and flicks a wide scatter arc across the soil
 *  - protect:   leans forward with both arms extending to settle a cloche/cover
 *  - pet:       crouches warmly and gives gentle patting strokes (Calvin!)
 *  - wave:      friendly overhead hand wave with head tilt & light bounce
 *  - celebrate: joyful hop with double-fist pump
 *
 * Every action is non-blocking (walking immediately cancels it) and respects
 * `reducedMotion` (skipped cleanly).
 */
import { smoothstep } from './plant-action.js';

export const ACTION_KINDS = Object.freeze([
  'water',
  'harvest',
  'mulch',
  'protect',
  'pet',
  'wave',
  'celebrate',
]);

export const ACTION_DURATIONS = Object.freeze({
  water: 0.95,
  harvest: 0.9,
  mulch: 0.85,
  protect: 0.9,
  pet: 1.05,
  wave: 1.15,
  celebrate: 1.1,
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Compute smooth envelope + action-specific motion weights for progress p in [0, 1]. */
export function evaluateActionPose(kind, p) {
  const x = clamp01(p);
  const env = smoothstep(0, 0.18, x) * (1 - smoothstep(0.8, 1, x));
  const turn = smoothstep(0, 0.16, x) * (1 - smoothstep(0.84, 1, x));

  switch (kind) {
    case 'water': {
      const pour = smoothstep(0.14, 0.3, x) * (1 - smoothstep(0.76, 0.94, x));
      const sweep = Math.sin((x - 0.2) * Math.PI * 3.2) * pour;
      return { kind, progress: x, env, turn, pour, sweep };
    }
    case 'harvest': {
      const crouch = smoothstep(0, 0.25, x) * (1 - smoothstep(0.5, 0.72, x));
      const lift = smoothstep(0.42, 0.65, x) * (1 - smoothstep(0.82, 1, x));
      const tug = x >= 0.22 && x <= 0.52 ? Math.sin(((x - 0.22) / 0.3) * Math.PI * 2) : 0;
      return { kind, progress: x, env, turn, crouch, lift, tug };
    }
    case 'mulch': {
      const scoop = smoothstep(0, 0.24, x) * (1 - smoothstep(0.45, 0.65, x));
      const scatter = smoothstep(0.32, 0.56, x) * (1 - smoothstep(0.78, 1, x));
      const arc = Math.sin(clamp01((x - 0.3) / 0.52) * Math.PI) * scatter;
      return { kind, progress: x, env, turn, scoop, scatter, arc };
    }
    case 'protect': {
      const place = smoothstep(0.12, 0.42, x) * (1 - smoothstep(0.74, 0.96, x));
      const press = x >= 0.36 && x <= 0.68 ? Math.sin(((x - 0.36) / 0.32) * Math.PI) : 0;
      return { kind, progress: x, env, turn, place, press };
    }
    case 'pet': {
      const crouch = smoothstep(0, 0.22, x) * (1 - smoothstep(0.76, 0.98, x));
      const patWindow = x >= 0.2 && x <= 0.8 ? (x - 0.2) / 0.6 : -1;
      const pat = patWindow < 0 ? 0 : Math.sin(patWindow * Math.PI * 6) * crouch;
      return { kind, progress: x, env, turn, crouch, pat };
    }
    case 'wave': {
      const raise = smoothstep(0, 0.2, x) * (1 - smoothstep(0.78, 1, x));
      const wag = Math.sin(x * Math.PI * 6) * raise;
      return { kind, progress: x, env, turn, raise, wag };
    }
    case 'celebrate': {
      const cheer = smoothstep(0, 0.16, x) * (1 - smoothstep(0.8, 1, x));
      const hop1 = x >= 0.12 && x <= 0.48 ? Math.sin(((x - 0.12) / 0.36) * Math.PI) : 0;
      const hop2 = x >= 0.5 && x <= 0.84 ? Math.sin(((x - 0.5) / 0.34) * Math.PI) : 0;
      const hop = Math.max(hop1, hop2 * 0.72);
      const pump = Math.sin(x * Math.PI * 5) * cheer;
      return { kind, progress: x, env, turn, cheer, hop, pump };
    }
    default:
      return { kind, progress: x, env, turn };
  }
}

export function createCharacterActions() {
  let active = null;

  function trigger(kind, { target = null, reducedMotion = false, duration = null } = {}) {
    if (!ACTION_KINDS.includes(kind)) return { skipped: true, kind };
    if (reducedMotion) return { skipped: true, kind };
    const cleanTarget = target && Number.isFinite(target.x) && Number.isFinite(target.z)
      ? { x: target.x, z: target.z }
      : null;
    active = {
      kind,
      t: 0,
      duration: Number.isFinite(duration) && duration > 0 ? duration : ACTION_DURATIONS[kind],
      target: cleanTarget,
    };
    return { skipped: false, kind, duration: active.duration };
  }

  function cancel() {
    active = null;
  }

  function update(dt, { moving = false } = {}) {
    if (moving) cancel();
    if (!active) return null;
    active.t += Math.max(0, dt);
    if (active.t >= active.duration) {
      active = null;
      return null;
    }
    return getPose();
  }

  function getPose() {
    if (!active) return null;
    const progress = clamp01(active.t / active.duration);
    return {
      ...evaluateActionPose(active.kind, progress),
      target: active.target,
    };
  }

  return {
    trigger,
    cancel,
    update,
    getPose,
    isActive: () => active !== null,
    getKind: () => active?.kind ?? null,
  };
}
