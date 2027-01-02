/**
 * Click / tap to walk routing (Nov 30 town update).
 *
 * The walk autopilot steers in a straight line, so a click behind the bed or
 * around a house used to grind into the wall and stop. This plans a short
 * route around axis-aligned blockers: a visibility graph over the blockers'
 * corners (inflated by the player's clearance) plus start and goal, searched
 * with Dijkstra. Zones have at most a dozen blockers, so this is a few hundred
 * segment tests per click. Pure and deterministic.
 */

const EPS = 1e-6;

/** Does segment a->b pass through the open interior of the rect? (Liang-Barsky) */
export function segmentHitsRect(a, b, rect) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, a.x - rect.minX],
    [dx, rect.maxX - a.x],
    [-dz, a.z - rect.minZ],
    [dz, rect.maxZ - a.z],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < EPS) {
      if (q <= EPS) return false; // parallel and outside (or on the edge)
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return t1 - t0 > EPS;
}

function inflate(blocker, clearance) {
  return {
    minX: blocker.minX - clearance,
    maxX: blocker.maxX + clearance,
    minZ: blocker.minZ - clearance,
    maxZ: blocker.maxZ + clearance,
  };
}

function insideAny(point, rects) {
  return rects.some((r) => point.x > r.minX + EPS && point.x < r.maxX - EPS && point.z > r.minZ + EPS && point.z < r.maxZ - EPS);
}

function inBounds(point, bounds) {
  if (!bounds) return true;
  return point.x >= bounds.minX && point.x <= bounds.maxX && point.z >= bounds.minZ && point.z <= bounds.maxZ;
}

/**
 * Waypoints from start to goal (goal included, start excluded). Falls back to
 * [goal] when the straight line is clear or no route exists. A goal inside a
 * blocker (the middle of a stall) is used from its edge: that blocker is left
 * out, so the route still goes round everything else on the way.
 * @param {{x:number,z:number}} start
 * @param {{x:number,z:number}} goal
 * @param {Array<{minX:number,maxX:number,minZ:number,maxZ:number,rotationY?:number}>} blockers
 * @param {{ clearance?: number, bounds?: object }} [options]
 */
export function planWalkRoute(start, goal, blockers = [], { clearance = 0.3, bounds = null } = {}) {
  const rects = blockers.filter((b) => !b.rotationY).map((b) => inflate(b, clearance))
    .filter((r) => !insideAny(goal, [r]));
  // Test against slightly smaller rects so paths may hug the inflated corners.
  const solid = rects.map((r) => ({ minX: r.minX + 0.01, maxX: r.maxX - 0.01, minZ: r.minZ + 0.01, maxZ: r.maxZ - 0.01 }));
  const clear = (a, b) => !solid.some((r) => segmentHitsRect(a, b, r));
  if (clear(start, goal)) return [{ x: goal.x, z: goal.z }];

  const nodes = [start, goal];
  rects.forEach((r) => {
    const margin = 0.02;
    [
      { x: r.minX - margin, z: r.minZ - margin },
      { x: r.maxX + margin, z: r.minZ - margin },
      { x: r.minX - margin, z: r.maxZ + margin },
      { x: r.maxX + margin, z: r.maxZ + margin },
    ].forEach((corner) => {
      if (!insideAny(corner, rects) && inBounds(corner, bounds)) nodes.push(corner);
    });
  });

  const count = nodes.length;
  const dist = new Array(count).fill(Infinity);
  const prev = new Array(count).fill(-1);
  const done = new Array(count).fill(false);
  dist[0] = 0;
  for (let iter = 0; iter < count; iter += 1) {
    let u = -1;
    for (let i = 0; i < count; i += 1) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    if (u === 1) break;
    done[u] = true;
    for (let v = 0; v < count; v += 1) {
      if (done[v] || v === u) continue;
      const length = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
      if (dist[u] + length >= dist[v]) continue;
      if (!clear(nodes[u], nodes[v])) continue;
      dist[v] = dist[u] + length;
      prev[v] = u;
    }
  }
  if (prev[1] < 0) return [{ x: goal.x, z: goal.z }];
  const route = [];
  for (let v = 1; v > 0; v = prev[v]) route.unshift({ x: nodes[v].x, z: nodes[v].z });
  return route;
}

/**
 * How close a walk to an interactable has to get. A solid one (a market stall)
 * is used from its edge, so its whole use radius counts; stopping only near the
 * middle would leave the gardener pushing against the counter.
 */
export function interactableArriveRadius(entry, blockers = []) {
  const radius = entry.radius ?? 0.8;
  const { x, z } = entry.position;
  const solid = blockers.some((b) => !b.rotationY && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
  return Math.max(solid ? radius * 0.95 : Math.min(radius * 0.8, 1.0), 0.5);
}
