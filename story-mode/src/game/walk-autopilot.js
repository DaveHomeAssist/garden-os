/**
 * Walk-then-act autopilot — queues a destination the player auto-walks to,
 * with an optional action fired on arrival. RuneScape-style: manual input
 * cancels the walk (callers invoke clear()), arrivals re-validate zone and a
 * caller-supplied predicate before acting, and stall time accrues only while
 * the autopilot is actually stepping — pausing or hiding the tab never
 * cancels a walk on wall-clock time.
 */

const PROGRESS_EPSILON = 0.02;
const STALL_TIMEOUT_SECONDS = 1.2;

/**
 * Clamp a destination out of collision blockers: targets inside a blocker
 * (bed cells, click-throughs onto furniture) are pushed to the nearest edge,
 * with `clearance` covering the player's collision radius plus margin. The
 * straight-line autopilot can then actually arrive instead of grinding
 * against the wall until the stall timeout fires.
 */
/**
 * Oriented blocker (`rotationY` set, see simulation-core): same nearest-edge
 * push, done in the rect's local frame and rotated back.
 */
function pushOutOfOrientedBlocker(x, z, blocker, clearance) {
  const cx = (blocker.minX + blocker.maxX) / 2;
  const cz = (blocker.minZ + blocker.maxZ) / 2;
  const cos = Math.cos(blocker.rotationY);
  const sin = Math.sin(blocker.rotationY);
  const dx = x - cx;
  const dz = z - cz;
  let lx = (dx * cos) - (dz * sin);
  let lz = (dx * sin) + (dz * cos);
  const halfW = (blocker.maxX - blocker.minX) / 2 + clearance;
  const halfD = (blocker.maxZ - blocker.minZ) / 2 + clearance;
  if (lx <= -halfW || lx >= halfW || lz <= -halfD || lz >= halfD) return { x, z };
  const pushLeft = lx + halfW;
  const pushRight = halfW - lx;
  const pushBack = lz + halfD;
  const pushFront = halfD - lz;
  const smallest = Math.min(pushLeft, pushRight, pushBack, pushFront);
  if (smallest === pushLeft) lx = -halfW;
  else if (smallest === pushRight) lx = halfW;
  else if (smallest === pushBack) lz = -halfD;
  else lz = halfD;
  return { x: cx + (lx * cos) + (lz * sin), z: cz - (lx * sin) + (lz * cos) };
}

export function nearestPointOutsideBlockers(x, z, blockers = [], clearance = 0.25) {
  let px = x;
  let pz = z;
  for (const blocker of blockers) {
    if (blocker.rotationY) {
      ({ x: px, z: pz } = pushOutOfOrientedBlocker(px, pz, blocker, clearance));
      continue;
    }
    const minX = blocker.minX - clearance;
    const maxX = blocker.maxX + clearance;
    const minZ = blocker.minZ - clearance;
    const maxZ = blocker.maxZ + clearance;
    if (px <= minX || px >= maxX || pz <= minZ || pz >= maxZ) continue;

    const pushLeft = px - minX;
    const pushRight = maxX - px;
    const pushBack = pz - minZ;
    const pushFront = maxZ - pz;
    const smallest = Math.min(pushLeft, pushRight, pushBack, pushFront);
    if (smallest === pushLeft) px = minX;
    else if (smallest === pushRight) px = maxX;
    else if (smallest === pushBack) pz = minZ;
    else pz = maxZ;
  }
  return { x: px, z: pz };
}

/**
 * Where to stand for a point in the middle of a prop: the side facing `toward`
 * (the walker, or the camera), so the gardener does not end up hidden behind a
 * stall. Sides that are out of bounds or taken by another blocker are skipped.
 * Any other point is only pushed off the nearest edge.
 */
export function standBesideBlocker(point, toward, blockers = [], clearance = 0.25, bounds = null) {
  const { x, z } = point;
  const prop = blockers.find((b) => !b.rotationY && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
  const nearest = () => nearestPointOutsideBlockers(x, z, blockers, clearance);
  if (!prop) return nearest();
  const free = (p) => {
    const pushed = nearestPointOutsideBlockers(p.x, p.z, blockers, clearance);
    return pushed.x === p.x && pushed.z === p.z
      && (!bounds || (p.x >= bounds.minX && p.x <= bounds.maxX && p.z >= bounds.minZ && p.z <= bounds.maxZ));
  };
  const away = (p) => Math.hypot(p.x - toward.x, p.z - toward.z);
  return [
    { x, z: prop.maxZ + clearance },
    { x, z: prop.minZ - clearance },
    { x: prop.minX - clearance, z },
    { x: prop.maxX + clearance, z },
  ].filter(free).sort((a, b) => away(a) - away(b))[0] ?? nearest();
}

/** `toward` for a fresh view: zone cameras start on the +z side, looking in. */
export function cameraSideOf(point) {
  return { x: point.x, z: point.z + 100 };
}

const OVERSHOOT_ARRIVE_DISTANCE = 0.6;

export function createWalkAutopilot({ getPosition, getZoneId = () => null, onUnreachable = null }) {
  let target = null;

  function clear() {
    target = null;
  }

  function queue({ x, z, radius = 0.6, onArrive = null, stillValid = null, reachDistance = 0, reportBlocked = false }) {
    clear();
    const zoneAtQueue = getZoneId();
    const arrive = onArrive
      ? () => {
        if (getZoneId() !== zoneAtQueue) return;
        if (stillValid && !stillValid()) return;
        onArrive();
      }
      : null;

    const position = getPosition();
    if (position && Math.hypot(x - position.x, z - position.z) <= radius) {
      arrive?.();
      return;
    }

    target = {
      x,
      z,
      radius,
      reachDistance,
      reportBlocked,
      onArrive: arrive,
      bestDistance: Infinity,
      stallSeconds: 0,
    };
  }

  function getVector(dt = 1 / 60) {
    if (!target) return { x: 0, z: 0 };
    const position = getPosition();
    if (!position) return { x: 0, z: 0 };

    const dx = target.x - position.x;
    const dz = target.z - position.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= target.radius) {
      const arrived = target;
      clear();
      arrived.onArrive?.();
      return { x: 0, z: 0 };
    }

    // Overshoot guard: on a slow frame one step can carry the walker past a
    // tight target, then it ping-pongs around it. Once close (≤0.6 m) and
    // moving away again, call it arrived.
    if (distance <= Math.max(target.radius, OVERSHOOT_ARRIVE_DISTANCE) && distance > target.bestDistance + PROGRESS_EPSILON) {
      const arrived = target;
      clear();
      arrived.onArrive?.();
      return { x: 0, z: 0 };
    }

    if (distance < target.bestDistance - PROGRESS_EPSILON) {
      target.bestDistance = distance;
      target.stallSeconds = 0;
    } else {
      target.stallSeconds += dt;
      if (target.stallSeconds > STALL_TIMEOUT_SECONDS) {
        const stalled = target;
        clear();
        // Stalled against a wall but plausibly within arm's reach: act
        // anyway (RuneScape reaches over the bed edge). Otherwise give up.
        if (stalled.onArrive && distance <= stalled.reachDistance) {
          stalled.onArrive();
        } else if (stalled.onArrive || stalled.reportBlocked) {
          onUnreachable?.({ groundWalk: stalled.reportBlocked });
        }
        return { x: 0, z: 0 };
      }
    }

    return { x: dx / distance, z: dz / distance };
  }

  return {
    queue,
    clear,
    getVector,
    hasTarget: () => target !== null,
  };
}
