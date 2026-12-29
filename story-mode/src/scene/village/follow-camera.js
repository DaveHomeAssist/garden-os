/**
 * Village follow camera: pitch and distance chosen for the viewport aspect,
 * frame-rate independent damping, and a helper for the house cutaway test.
 *
 * Damping uses 1 - exp(-k * dt): N small steps land exactly where one big
 * step of the same total time does, so 30 fps and 144 fps feel the same and
 * a long frame can't overshoot or snap.
 *
 * Heading follow (Dec 2026, Dave picked "the camera turns to face the way the
 * gardener is walking"): the camera starts at the fixed home yaw (0, behind
 * the default view) and stays there while the gardener stands or shuffles.
 * While the gardener walks, and the player has not orbited for a moment, the
 * yaw eases round behind the walking direction: rate capped, accelerating in
 * and slowing out, never when the gardener walks toward the camera (no spins).
 * A drag on the view (or Z / X) orbits it by hand. getAzimuth() is the live
 * yaw, so WASD, the touch stick and the objective arrow follow the view.
 * Reduced motion or ?camera=fixed keeps the old fixed yaw.
 */
import { dampFactor } from '../camera-feel.js';

const DEG = Math.PI / 180;

export { dampFactor };

export const FOLLOW_DEFAULTS = Object.freeze({
  pitchDeg: 50,
  distance: 11,
  yaw: 0, // home yaw: camera sits on +z of the player, looking toward -z (the default app view)
  lookHeight: 0.7,
  lookAhead: 0, // metres: aim in front of the player, along the view, so the street leads the frame
  stiffness: 6, // 1/s
  // Speed-scaled look-ahead along the walking direction (eased so a reversal never snaps).
  leadTime: 0.4, // s of travel to lead by
  leadMax: 2, // m (portrait blends to PORTRAIT_FOLLOW.leadMax)
  leadMinSpeed: 0.3, // m/s: below this the lead eases back to 0
  leadRate: 3, // 1/s
  // Dead zone: small steps and turning on the spot leave the camera still.
  deadZone: 0.5, // m: the follow engages once the player is this far from the target
  settle: 0.05, // m: ...and lets go once it is back this close with the player stopped
  deadZoneRelease: 2, // 1/s: on engaging, the dead-zone slack is let out at this rate, so the camera eases off instead of lurching
  // A jump bigger than this in one update is a teleport: snap, no smear.
  snapDistance: 4, // m
  velocityRate: 10, // 1/s smoothing for the walk-velocity estimate
  // Heading follow (auto recenter behind the walking direction).
  headingFollow: true,
  recenterWait: 1, // s after the last manual orbit
  recenterMinSpeed: 1, // m/s
  recenterMaxError: 120 * DEG, // walking more toward the camera than this: leave the yaw alone
  yawGain: 2.5, // 1/s: wanted turn rate per radian of error (slows into the target)
  yawRateMax: 90 * DEG, // rad/s cap
  yawAccel: 240 * DEG, // rad/s^2: eases into and out of a turn
});

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(a) {
  const t = Math.PI * 2;
  let r = ((a + Math.PI) % t + t) % t - Math.PI;
  if (r === -Math.PI) r = Math.PI;
  return r;
}

/**
 * Raw input (x right, z down the screen, as WASD / the stick give it) to a
 * world walk vector for camera yaw `azimuth`. Yaw 0 is the identity.
 */
export function cameraRelativeInput(x, z, azimuth = 0) {
  if (!azimuth || (x === 0 && z === 0)) return { x, z };
  const cos = Math.cos(azimuth);
  const sin = Math.sin(azimuth);
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}

/** Yaw that puts the camera behind a player walking with velocity (vx, vz). */
export function yawBehindHeading(vx, vz) {
  return wrapAngle(Math.atan2(vx, vz) + Math.PI);
}

/**
 * Wide viewports (aspect >= 1, including desktop and phone landscape) keep
 * FOLLOW_DEFAULTS: 50° pitch, 11 m, 45° vertical FOV. Narrower viewports
 * blend toward PORTRAIT_FOLLOW and are fully there at NARROW_ASPECT (a
 * 390×844 phone is 0.46).
 *
 * The old portrait policy held a 44° horizontal view by opening the vertical
 * FOV to 68°. On a tall screen that aimed the whole frame downward: the
 * horizon was off screen and the character was about 3% of the screen height.
 * PORTRAIT_FOLLOW uses 27° and 42° so the street ahead sits in the upper
 * frame and the character is about 10% of the height. The camera stays near
 * 5 m up so a garden bed between it and the player does not hide the body.
 */
export const WIDE_ASPECT = 1;
export const NARROW_ASPECT = 0.55;
export const PORTRAIT_FOLLOW = Object.freeze({
  // 27° keeps the camera about 5 m up: high enough that a bed between the
  // camera and the player does not hide their body, low enough that the
  // street ahead is in the upper frame instead of a top-down ground fill.
  pitchDeg: 27,
  distance: 9.2,
  lookAhead: 1,
  leadMax: 1,
  fov: 42,
});

/** Camera position for a look target. */
export function followOffset({ pitchDeg, distance, yaw } = FOLLOW_DEFAULTS) {
  const pitch = (pitchDeg * Math.PI) / 180;
  const horizontal = Math.cos(pitch) * distance;
  return {
    x: Math.sin(yaw) * horizontal,
    y: Math.sin(pitch) * distance,
    z: Math.cos(yaw) * horizontal,
  };
}

function clamp01(t) {
  return Math.min(1, Math.max(0, t));
}

function smoothstep(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Vertical FOV (degrees) that holds `baseHfov` horizontal, clamped.
 * This is the wide-viewport policy: landscape and desktop stay at 45°.
 */
export function verticalFovForAspect(aspect, {
  baseHfov = 44,
  minVfov = 45,
  maxVfov = 68,
} = {}) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const halfV = Math.atan(Math.tan((baseHfov * Math.PI) / 360) / a);
  const fov = (halfV * 2 * 180) / Math.PI;
  return Math.min(maxVfov, Math.max(minVfov, fov));
}

/** Follow rig for a viewport aspect (width / height). Wide aspects match FOLLOW_DEFAULTS. */
export function resolveFollowFrame(aspect, defaults = FOLLOW_DEFAULTS) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const wideFov = verticalFovForAspect(a);
  const wide = {
    pitchDeg: defaults.pitchDeg,
    distance: defaults.distance,
    yaw: defaults.yaw,
    lookHeight: defaults.lookHeight,
    lookAhead: defaults.lookAhead ?? 0,
    leadMax: defaults.leadMax ?? FOLLOW_DEFAULTS.leadMax,
    fov: wideFov,
    narrow: 0,
  };
  if (a >= WIDE_ASPECT) return wide;
  const t = smoothstep((WIDE_ASPECT - a) / (WIDE_ASPECT - NARROW_ASPECT));
  return {
    pitchDeg: lerp(defaults.pitchDeg, PORTRAIT_FOLLOW.pitchDeg, t),
    distance: lerp(defaults.distance, PORTRAIT_FOLLOW.distance, t),
    yaw: defaults.yaw,
    lookHeight: defaults.lookHeight,
    lookAhead: lerp(defaults.lookAhead ?? 0, PORTRAIT_FOLLOW.lookAhead, t),
    leadMax: lerp(defaults.leadMax ?? FOLLOW_DEFAULTS.leadMax, PORTRAIT_FOLLOW.leadMax, t),
    fov: lerp(wideFov, PORTRAIT_FOLLOW.fov, t),
    narrow: t,
  };
}

export function createFollowRig(options = {}) {
  const cfg = { ...FOLLOW_DEFAULTS, ...options };
  const target = { x: 0, y: cfg.lookHeight, z: 0 };
  const prev = { x: 0, z: 0 };
  const vel = { x: 0, z: 0 };
  const lead = { x: 0, z: 0 };
  let yaw = cfg.yaw ?? 0; // live yaw; cfg.yaw is the home yaw
  let yawRate = 0;
  let manualIdle = Infinity; // s since the last manual orbit
  let following = false;
  let slack = 0; // m of dead-zone slack still held after engaging
  let inputLatch = null; // yaw held for camera-relative input while a move is held
  let orbitedSinceLatch = false;
  let initialised = false;
  let offset = followOffset({ ...cfg, yaw });
  // Zone-return handoff: camera starts at the outgoing pose and damps onto the follow rig.
  let handoffCam = null;

  function refreshOffset() { offset = followOffset({ ...cfg, yaw }); }

  function aim() {
    const ahead = cfg.lookAhead ?? 0;
    return {
      x: target.x - Math.sin(yaw) * ahead + lead.x,
      y: target.y,
      z: target.z - Math.cos(yaw) * ahead + lead.z,
    };
  }

  /**
   * Hard cut to a pose (teleport, zone change, restore): no damping, no lead,
   * no turn in flight. `{ yaw }` also cuts the yaw; `{ resetYaw: true }` cuts
   * it back to the home yaw.
   */
  function snap(pos, opts = {}) {
    target.x = pos.x;
    target.y = (pos.y ?? 0) + cfg.lookHeight;
    target.z = pos.z;
    prev.x = pos.x;
    prev.z = pos.z;
    vel.x = 0; vel.z = 0;
    lead.x = 0; lead.z = 0;
    following = false;
    slack = 0;
    yawRate = 0;
    if (Number.isFinite(opts.yaw)) yaw = wrapAngle(opts.yaw);
    else if (opts.resetYaw) yaw = wrapAngle(cfg.yaw ?? 0);
    refreshOffset();
    handoffCam = null;
    initialised = true;
  }

  /**
   * Keep the outgoing zone camera pose and yaw, then let update() damp onto
   * the Village follow rig. Used when fade-travel returns from an outer zone.
   */
  function seedHandoff({ yaw: nextYaw, camera: camPos, player } = {}) {
    if (!player || !camPos) return;
    snap(player, Number.isFinite(nextYaw) ? { yaw: nextYaw } : {});
    handoffCam = { x: camPos.x, y: camPos.y, z: camPos.z };
  }

  function updateYaw(dt, speed) {
    manualIdle += dt;
    let want = 0;
    if (cfg.headingFollow && manualIdle >= cfg.recenterWait && speed >= cfg.recenterMinSpeed) {
      const err = wrapAngle(yawBehindHeading(vel.x, vel.z) - yaw);
      if (Math.abs(err) <= cfg.recenterMaxError) {
        want = Math.max(-cfg.yawRateMax, Math.min(cfg.yawRateMax, err * cfg.yawGain));
      }
    }
    const step = cfg.yawAccel * dt;
    yawRate += Math.max(-step, Math.min(step, want - yawRate));
    if (Math.abs(yawRate) < 1e-5 && want === 0) yawRate = 0;
    if (yawRate !== 0) {
      yaw = wrapAngle(yaw + yawRate * dt);
      refreshOffset();
    }
  }

  return {
    config: cfg,
    snap,
    /** Replace pitch, distance, look-ahead (and optional home yaw / look height). Offset updates immediately. */
    setFrame(next = {}) {
      if (Number.isFinite(next.pitchDeg)) cfg.pitchDeg = next.pitchDeg;
      if (Number.isFinite(next.distance)) cfg.distance = next.distance;
      if (Number.isFinite(next.yaw)) cfg.yaw = next.yaw;
      if (Number.isFinite(next.lookHeight)) cfg.lookHeight = next.lookHeight;
      if (Number.isFinite(next.lookAhead)) cfg.lookAhead = next.lookAhead;
      if (Number.isFinite(next.leadMax)) cfg.leadMax = next.leadMax;
      refreshOffset();
    },
    /** Turn heading follow on or off (off keeps whatever yaw the camera has). */
    setHeadingFollow(on) { cfg.headingFollow = Boolean(on); if (!on) yawRate = 0; },
    /** Manual orbit by `delta` radians (drag / keys). Pauses the recenter for recenterWait. */
    orbit(delta) {
      if (!Number.isFinite(delta) || delta === 0) return;
      yaw = wrapAngle(yaw + delta);
      yawRate = 0;
      manualIdle = 0;
      orbitedSinceLatch = true;
      refreshOffset();
    },
    /** Move the smoothed look target toward the player. */
    update(pos, dt) {
      if (!pos) return;
      if (!initialised) { snap(pos); return; }
      const d = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
      const jump = Math.hypot(pos.x - prev.x, pos.z - prev.z);
      if (jump > cfg.snapDistance) { snap(pos); return; }
      if (d <= 0) return;

      // Walk velocity from position deltas (works for keys, stick and tap-to-move alike).
      const kv = dampFactor(cfg.velocityRate, d);
      vel.x += (((pos.x - prev.x) / d) - vel.x) * kv;
      vel.z += (((pos.z - prev.z) / d) - vel.z) * kv;
      prev.x = pos.x;
      prev.z = pos.z;
      const speed = Math.hypot(vel.x, vel.z);

      // Dead zone with hysteresis: engage past deadZone, let go once settled.
      // On engaging, the follow goal starts where the camera already is (the
      // slack) and the slack is let out over time, so the camera picks up
      // speed smoothly instead of jumping at k x deadZone.
      const gap = Math.hypot(pos.x - target.x, pos.z - target.z);
      if (!following && gap > cfg.deadZone) {
        following = true;
        slack = cfg.deadZoneRelease > 0 ? gap : 0;
      }
      if (following && gap < cfg.settle && speed < cfg.leadMinSpeed) { following = false; slack = 0; }
      if (following) {
        slack = Math.min(gap, slack * Math.exp(-cfg.deadZoneRelease * d));
        const hold = gap > 1e-9 ? slack / gap : 0;
        const k = dampFactor(cfg.stiffness, d);
        target.x += (pos.x - (pos.x - target.x) * hold - target.x) * k;
        target.z += (pos.z - (pos.z - target.z) * hold - target.z) * k;
      }
      target.y += ((pos.y ?? 0) + cfg.lookHeight - target.y) * dampFactor(cfg.stiffness, d);

      // Speed-scaled look-ahead, eased.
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

      updateYaw(d, speed);
      if (handoffCam) {
        const dest = (() => {
          const at = aim();
          return { x: at.x + offset.x, y: at.y + offset.y, z: at.z + offset.z };
        })();
        const k = dampFactor(cfg.stiffness, d);
        handoffCam.x += (dest.x - handoffCam.x) * k;
        handoffCam.y += (dest.y - handoffCam.y) * k;
        handoffCam.z += (dest.z - handoffCam.z) * k;
        if (Math.hypot(dest.x - handoffCam.x, dest.y - handoffCam.y, dest.z - handoffCam.z) < 0.04) {
          handoffCam = null;
        }
      }
    },
    seedHandoff,
    getTarget: () => ({ ...target }),
    getLead: () => ({ ...lead }),
    getVelocity: () => ({ ...vel }),
    isFollowing: () => following,
    getPosition() {
      const at = aim();
      return { x: at.x + offset.x, y: at.y + offset.y, z: at.z + offset.z };
    },
    getAim: () => aim(),
    /** Live camera yaw for camera-relative input and the objective arrow (0 = identity mapping). */
    getAzimuth: () => yaw,
    getYawRate: () => yawRate,
    /**
     * Yaw to map held movement input with. It is latched when a move starts and
     * kept while the move is held, so holding D while the camera swings round
     * walks a straight line instead of a spiral; a manual orbit while held
     * re-latches. Pass moving=false when no move key / stick is held.
     */
    getInputAzimuth(moving) {
      if (!moving) { inputLatch = null; return yaw; }
      if (inputLatch === null || orbitedSinceLatch) { inputLatch = yaw; orbitedSinceLatch = false; }
      return inputLatch;
    },
    /** Apply to a three.js camera. */
    apply(camera) {
      const at = aim();
      if (handoffCam) {
        camera.position.set(handoffCam.x, handoffCam.y, handoffCam.z);
        camera.lookAt(at.x, at.y, at.z);
        return;
      }
      camera.position.set(at.x + offset.x, at.y + offset.y, at.z + offset.z);
      camera.lookAt(at.x, at.y, at.z);
    },
  };
}

/**
 * Boundary-tree cutaway. The follow camera sits ~7 m behind the player (+z),
 * so at the north edge it backs over the treeline and canopies slice across
 * the bottom of the frame. Clamping the camera inside the bounds would push the
 * player off screen at this pitch, so instead any tree standing in the
 * foreground corridor between the camera and the player (plan view) is cut.
 *
 * Corridor: along the camera->player axis from just behind the camera to just
 * short of the player, and up to halfWidth (frame half-width near the bottom
 * edge) to either side, both widened by the canopy radius. Trees level with or
 * beyond the player stay, so the side and far treelines remain visible.
 */
export const TREE_CUT_DEFAULTS = Object.freeze({
  halfWidth: 6.5, // m either side of the view axis
  behindCamera: 1.5, // m behind the camera still counted (canopy overhang)
  shortOfPlayer: 0.6, // m: trees this close to (or past) the player's depth stay
  canopyRadius: 1.1, // per unit tree scale
});

export function treeInViewCorridor(tree, cam, player, opts = TREE_CUT_DEFAULTS) {
  const o = { ...TREE_CUT_DEFAULTS, ...opts };
  const ax = player.x - cam.x;
  const az = player.z - cam.z;
  const len = Math.hypot(ax, az);
  if (len < 1e-6) return false;
  const ux = ax / len;
  const uz = az / len;
  const dx = tree.x - cam.x;
  const dz = tree.z - cam.z;
  const along = (dx * ux) + (dz * uz);
  const side = Math.abs((dx * -uz) + (dz * ux));
  const r = o.canopyRadius * (tree.scale ?? 1);
  return along >= -(o.behindCamera + r) && along <= len - o.shortOfPlayer && side <= o.halfWidth + r;
}

/**
 * Does the segment a->b pass through an oriented box (footprint rect + height)?
 * Slab test in the box's local frame. Used for the house cutaway.
 */
export function segmentHitsOrientedBox(a, b, box) {
  const c = Math.cos(box.rotationY ?? 0);
  const s = Math.sin(box.rotationY ?? 0);
  const toLocal = (p) => {
    const dx = p.x - box.x;
    const dz = p.z - box.z;
    return { x: (dx * c) - (dz * s), y: p.y, z: (dx * s) + (dz * c) };
  };
  const la = toLocal(a);
  const lb = toLocal(b);
  const min = { x: -box.w / 2, y: 0, z: -box.d / 2 };
  const max = { x: box.w / 2, y: box.h, z: box.d / 2 };
  let t0 = 0;
  let t1 = 1;
  for (const axis of ['x', 'y', 'z']) {
    const d = lb[axis] - la[axis];
    if (Math.abs(d) < 1e-9) {
      if (la[axis] < min[axis] || la[axis] > max[axis]) return false;
      continue;
    }
    let ta = (min[axis] - la[axis]) / d;
    let tb = (max[axis] - la[axis]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}
