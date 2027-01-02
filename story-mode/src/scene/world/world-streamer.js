/**
 * Seamless walking, slice 1: stream outer-area chunks into the Village scene.
 *
 * The Village is the world frame (see world-layout.js). An outer zone that has
 * a chunk entry in the WORLD_MAP world block is built with its existing zone
 * factory, its content (not its lights, fog, sky or camera) is moved into one
 * Group at the chunk offset, and that Group is added to the Village scene when
 * the player comes within LOAD_RADIUS of it. It is removed and freed past
 * UNLOAD_RADIUS. The Village keeps its own camera, light rig, fog and tone
 * mapping for the whole frame, so nothing changes at the seam.
 *
 * Pure helpers (no three.js scene needed) are exported for unit tests:
 *   isSeamlessEnabled, getSeamlessChunks, distanceToRect, buildWorldMovement,
 *   createSeamTracker, resolveSeamlessStart, toChunkLocal, toChunkWorld.
 * createWorldStreamer owns the load/unload state machine and takes the
 * three.js work (build, prepare, attach, detach) as callbacks.
 *
 * Off by default: ?seamless=1 turns it on (slice plan, SCOPE 3). Zone travel
 * with the fade stays the fallback for everything else.
 */
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { VILLAGE_FRAME_ID, getWorldRects } from './world-layout.js';

/** Start loading a chunk when the player is this close to its rect (metres). About 13 s of walking. */
export const LOAD_RADIUS = 24;
/** Free a chunk once the player is this far from its rect. 16 m of hysteresis stops thrash. */
export const UNLOAD_RADIUS = 40;
/** The zone id flips this far past the seam line, not on it. */
export const SEAM_HYSTERESIS = 0.75;
/** No second zone change for this long after one (walking back and forth on the line). */
export const SEAM_LOCKOUT_MS = 2000;
/** Depth of the hedge wall on the chunk side of a seam, either side of the corridor. */
export const SEAM_WALL_DEPTH = 2;
const EPS = 1e-6;

/** ?seamless=1 opts in; anything else (or no window) is off. */
export function isSeamlessEnabled(env = globalThis) {
  try {
    const search = env?.location?.search ?? '';
    return new URLSearchParams(search).get('seamless') === '1';
  } catch {
    return false;
  }
}

/**
 * Chunks that join the Village frame through a seam, with world rect, offset
 * that seam, and the zone's solid props at their world spots:
 * [{ zoneId, offset, rect, seam, props }].
 */
export function getSeamlessChunks(worldMap = WORLD_MAP) {
  const rects = getWorldRects(worldMap);
  const chunks = worldMap?.world?.chunks ?? {};
  return (worldMap?.world?.seams ?? [])
    .filter((seam) => seam.from === VILLAGE_FRAME_ID && chunks[seam.to] && rects[seam.to])
    .map((seam) => ({
      zoneId: seam.to,
      offset: { x: chunks[seam.to].offset.x, z: chunks[seam.to].offset.z },
      rect: { ...rects[seam.to] },
      seam: { ...seam },
      props: (worldMap.zones?.[seam.to]?.blockers ?? []).map((b) => ({
        id: `prop:${seam.to}:${b.id}`,
        minX: b.minX + chunks[seam.to].offset.x,
        maxX: b.maxX + chunks[seam.to].offset.x,
        minZ: b.minZ + chunks[seam.to].offset.z,
        maxZ: b.maxZ + chunks[seam.to].offset.z,
      })),
    }));
}

export function toChunkLocal(point, offset) {
  if (!point) return point;
  return { ...point, x: point.x - offset.x, z: point.z - offset.z };
}

export function toChunkWorld(point, offset) {
  if (!point) return point;
  return { ...point, x: point.x + offset.x, z: point.z + offset.z };
}

export function distanceToRect(point, rect) {
  const dx = Math.max(rect.minX - point.x, 0, point.x - rect.maxX);
  const dz = Math.max(rect.minZ - point.z, 0, point.z - rect.maxZ);
  return Math.hypot(dx, dz);
}

function insideRect(point, rect, pad = 0) {
  return point.x >= rect.minX - pad && point.x <= rect.maxX + pad
    && point.z >= rect.minZ - pad && point.z <= rect.maxZ + pad;
}

/** Which side of a seam's line a rect lies on: +1 when the rect starts at the line. */
function sideOf(seam, rect) {
  const lo = seam.axis === 'x' ? rect.minX : rect.minZ;
  return Math.abs(lo - seam.at) < EPS ? 1 : -1;
}

/**
 * Walk space for the base frame plus the loaded chunks, in the shape the walk
 * sim already takes ({ bounds, blockers }): bounds is the AABB of every rect,
 * and blockers are the base blockers plus negative-space rects (the parts of
 * the AABB no rect covers) plus a hedge wall along each seam on the chunk side,
 * open only across the corridor. No engine change: simulation-core keeps one
 * bounds clamp and a blocker list.
 *
 * chunks: [{ zoneId, rect, seam, props }] (props: the zone's own solid footprints)
 */
export function buildWorldMovement({ baseBounds, baseBlockers = [], chunks = [], wallDepth = SEAM_WALL_DEPTH }) {
  const rects = [baseBounds, ...chunks.map((c) => c.rect)];
  const bounds = {
    minX: Math.min(...rects.map((r) => r.minX)),
    maxX: Math.max(...rects.map((r) => r.maxX)),
    minZ: Math.min(...rects.map((r) => r.minZ)),
    maxZ: Math.max(...rects.map((r) => r.maxZ)),
  };
  const blockers = baseBlockers.map((b) => ({ ...b }));
  if (!chunks.length) return { bounds, blockers };

  // Negative space on a compressed grid, merged along x within each row.
  const xs = [...new Set(rects.flatMap((r) => [r.minX, r.maxX]))].sort((a, b) => a - b);
  const zs = [...new Set(rects.flatMap((r) => [r.minZ, r.maxZ]))].sort((a, b) => a - b);
  for (let j = 0; j < zs.length - 1; j += 1) {
    let runStart = null;
    for (let i = 0; i < xs.length - 1; i += 1) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cz = (zs[j] + zs[j + 1]) / 2;
      const covered = rects.some((r) => cx > r.minX && cx < r.maxX && cz > r.minZ && cz < r.maxZ);
      if (!covered && runStart === null) runStart = xs[i];
      const endRun = covered || i === xs.length - 2;
      if (endRun && runStart !== null) {
        const maxX = covered ? xs[i] : xs[i + 1];
        blockers.push({ id: 'world:void', minX: runStart, maxX, minZ: zs[j], maxZ: zs[j + 1] });
        runStart = null;
      }
    }
  }

  chunks.forEach(({ props = [] }) => blockers.push(...props.map((b) => ({ ...b }))));

  // Seam walls: the shared edge minus the corridor, wallDepth deep on the chunk side.
  chunks.forEach(({ zoneId, rect, seam }) => {
    if (!seam) return;
    const side = sideOf(seam, rect);
    const [alo, ahi] = seam.axis === 'x' ? ['minZ', 'maxZ'] : ['minX', 'maxX'];
    const edgeLo = Math.max(rect[alo], baseBounds[alo]);
    const edgeHi = Math.min(rect[ahi], baseBounds[ahi]);
    const corridorLo = seam.center - seam.width / 2;
    const corridorHi = seam.center + seam.width / 2;
    const depthLo = side > 0 ? seam.at : seam.at - wallDepth;
    const depthHi = side > 0 ? seam.at + wallDepth : seam.at;
    [[edgeLo, corridorLo], [corridorHi, edgeHi]].forEach(([lo, hi], index) => {
      if (hi - lo <= EPS) return;
      const wall = seam.axis === 'x'
        ? { minX: depthLo, maxX: depthHi, minZ: lo, maxZ: hi }
        : { minX: lo, maxX: hi, minZ: depthLo, maxZ: depthHi };
      blockers.push({ id: `seam:${seam.id}:wall${index}`, ...wall, zoneId });
    });
  });
  return { bounds, blockers };
}

/**
 * Derives the gameplay zone id from the player's position. The id flips to a
 * chunk only after the player is SEAM_HYSTERESIS past the seam line and inside
 * the corridor's span of the chunk, and back the same way. After a flip no
 * other flip happens for SEAM_LOCKOUT_MS (it is deferred, not dropped: the next
 * update after the lockout reports where the player really is).
 */
export function createSeamTracker({
  chunks = [],
  frameId = VILLAGE_FRAME_ID,
  hysteresis = SEAM_HYSTERESIS,
  lockoutMs = SEAM_LOCKOUT_MS,
  startZone = frameId,
} = {}) {
  let zone = startZone;
  let lastChange = -Infinity;
  let changes = 0;

  function across(chunk, point) {
    const { seam, rect } = chunk;
    const side = sideOf(seam, rect);
    const along = seam.axis === 'x' ? point.x : point.z;
    return (along - seam.at) * side; // > 0 on the chunk side
  }

  function zoneFor(point) {
    if (zone === frameId) {
      const into = chunks.find((c) => c.loaded !== false && across(c, point) > hysteresis && insideRect(point, c.rect));
      return into ? into.zoneId : zone;
    }
    const current = chunks.find((c) => c.zoneId === zone);
    if (!current) return frameId;
    if (across(current, point) < -hysteresis) return frameId;
    if (!insideRect(point, current.rect, hysteresis)) return frameId;
    return zone;
  }

  return {
    getZone: () => zone,
    getChangeCount: () => changes,
    /** Returns { from, to } when the zone id changes, else null. */
    update(point, nowMs) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return null;
      const next = zoneFor(point);
      if (next === zone) return null;
      if (nowMs - lastChange < lockoutMs) return null;
      const change = { from: zone, to: next, initial: changes === 0 };
      zone = next;
      lastChange = nowMs;
      changes += 1;
      return change;
    },
    /** Teleports and restores: set the zone without an event. */
    reset(nextZone = frameId) {
      zone = nextZone;
      lastChange = -Infinity;
    },
  };
}

/**
 * Where a seamless session should start for a save whose current zone is a
 * chunk zone: the Village instance, with the player at a world position inside
 * that chunk. Prefers the precise world pose (campaign.village.position, saved
 * every 10 s) when it lies in the chunk, then lastSpawnPoint (world, or local
 * from a fade-travel save), then the zone's authored spawn. Returns null when
 * the zone is not a seamless chunk.
 */
export function resolveSeamlessStart(campaign, worldMap = WORLD_MAP) {
  const zoneId = campaign?.worldState?.currentZone;
  const chunk = getSeamlessChunks(worldMap).find((c) => c.zoneId === zoneId);
  if (!chunk) return null;
  const inner = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z) && insideRect(p, chunk.rect, -0.5);
  const pose = Array.isArray(campaign?.village?.position)
    ? { x: Number(campaign.village.position[0]), z: Number(campaign.village.position[1]), facing: campaign.village.facingY }
    : null;
  const last = campaign?.worldState?.lastSpawnPoint ?? null;
  const localBounds = worldMap?.zones?.[zoneId]?.bounds;
  let spawn = null;
  if (inner(pose)) spawn = pose;
  else if (inner(last)) spawn = { x: last.x, z: last.z };
  else if (last && localBounds && insideRect(last, localBounds)) spawn = toChunkWorld({ x: last.x, z: last.z }, chunk.offset);
  else {
    const authored = worldMap?.zones?.[zoneId]?.spawnPoint ?? { x: 0, z: 0 };
    spawn = toChunkWorld({ x: authored.x, z: authored.z }, chunk.offset);
  }
  return {
    zoneId,
    spawn: { x: spawn.x, y: 0, z: spawn.z, ...(Number.isFinite(spawn.facing) ? { facing: spawn.facing } : {}) },
  };
}

/**
 * Load/unload state machine. Callbacks:
 *   build(zoneId, chunkInfo) -> chunk { root, dispose(), ... } (sync; the zone factories are sync)
 *   prepare(chunk) -> Promise   (shader compile before the chunk is shown; optional)
 *   attach(chunk) / detach(chunk)
 *   canLoad(zoneId) -> boolean  (zone gate; a locked chunk is never built)
 *   onChange({ type: 'loaded'|'unloaded'|'access'|'failed', zoneId })
 */
export function createWorldStreamer({
  chunks = getSeamlessChunks(),
  build,
  prepare = null,
  attach = () => {},
  detach = () => {},
  canLoad = () => true,
  onChange = () => {},
  loadRadius = LOAD_RADIUS,
  unloadRadius = UNLOAD_RADIUS,
  maxConcurrent = 1,
  accessCheckSeconds = 0.5,
  defer = (fn) => setTimeout(fn, 0),
  now = () => (globalThis.performance?.now?.() ?? Date.now()),
} = {}) {
  const slots = chunks.map((info) => ({
    ...info, state: 'unloaded', chunk: null, token: 0, allowed: null, loads: 0, failures: 0, buildMs: null, prepareMs: null,
  }));
  let accessTimer = 0;
  let disposed = false;

  function refreshAccess(force = false) {
    slots.forEach((slot) => {
      const allowed = Boolean(canLoad(slot.zoneId));
      if (slot.allowed !== allowed) {
        const first = slot.allowed === null;
        slot.allowed = allowed;
        if (!first || force) onChange({ type: 'access', zoneId: slot.zoneId, allowed });
      }
    });
  }

  function finishLoad(slot, chunk) {
    slot.chunk = chunk;
    slot.state = 'ready';
    slot.loads += 1;
    attach(chunk, slot);
    onChange({ type: 'loaded', zoneId: slot.zoneId });
  }

  function fail(slot, error) {
    slot.state = 'failed';
    slot.failures += 1;
    onChange({ type: 'failed', zoneId: slot.zoneId, error: String(error?.message ?? error) });
  }

  function startLoad(slot) {
    slot.state = 'loading';
    const token = ++slot.token;
    // Build on a later task, never inside the frame that noticed the player.
    defer(() => {
      if (disposed || slot.token !== token) return;
      let chunk;
      const t0 = now();
      try {
        chunk = build(slot.zoneId, slot);
      } catch (error) {
        fail(slot, error);
        return;
      }
      const t1 = now();
      slot.buildMs = t1 - t0;
      const ready = prepare ? Promise.resolve().then(() => prepare(chunk, slot)) : Promise.resolve();
      ready.catch(() => {}).then(() => {
        slot.prepareMs = now() - t1;
        if (disposed || slot.token !== token) {
          chunk?.dispose?.();
          return;
        }
        finishLoad(slot, chunk);
      });
    });
  }

  function unload(slot) {
    slot.token += 1; // cancels an in-flight load
    if (slot.state === 'ready' && slot.chunk) {
      detach(slot.chunk, slot);
      slot.chunk.dispose?.();
      slot.chunk = null;
      slot.state = 'unloaded';
      onChange({ type: 'unloaded', zoneId: slot.zoneId });
      return;
    }
    slot.chunk = null;
    if (slot.state === 'loading') slot.state = 'unloaded';
  }

  function update(point, dt = 0) {
    if (disposed || !point) return;
    accessTimer -= dt;
    if (accessTimer <= 0 || slots.some((s) => s.allowed === null)) {
      accessTimer = accessCheckSeconds;
      refreshAccess();
    }
    let loading = slots.filter((s) => s.state === 'loading').length;
    slots.forEach((slot) => {
      const d = distanceToRect(point, slot.rect);
      if (slot.state === 'unloaded' && slot.allowed && d <= loadRadius && loading < maxConcurrent) {
        loading += 1;
        startLoad(slot);
      } else if ((slot.state === 'ready' || slot.state === 'loading') && d > unloadRadius) {
        unload(slot);
      } else if (slot.state === 'failed' && d > unloadRadius) {
        slot.state = 'unloaded'; // walking away and back retries once more
      }
    });
  }

  /** Restore path: build (no compile wait) every allowed chunk that contains the point, now. */
  function ensureLoadedAt(point) {
    if (disposed || !point) return [];
    refreshAccess();
    const loaded = [];
    slots.forEach((slot) => {
      if (!slot.allowed || slot.state === 'ready' || !insideRect(point, slot.rect)) return;
      slot.token += 1;
      try {
        finishLoad(slot, build(slot.zoneId, slot));
        loaded.push(slot.zoneId);
      } catch (error) {
        fail(slot, error);
      }
    });
    return loaded;
  }

  return {
    update,
    ensureLoadedAt,
    refreshAccess: () => refreshAccess(true),
    isAllowed: (zoneId) => Boolean(slots.find((s) => s.zoneId === zoneId)?.allowed),
    getLoaded: () => slots.filter((s) => s.state === 'ready').map((s) => ({
      zoneId: s.zoneId, rect: { ...s.rect }, offset: { ...s.offset }, seam: { ...s.seam }, props: s.props, chunk: s.chunk,
    })),
    getChunk: (zoneId) => slots.find((s) => s.zoneId === zoneId && s.state === 'ready')?.chunk ?? null,
    /** buildMs: synchronous build on its own task; prepareMs: wall time until shaders were ready. */
    getStats: () => slots.map((s) => ({
      zoneId: s.zoneId, state: s.state, allowed: s.allowed, loads: s.loads, failures: s.failures,
      buildMs: s.buildMs, prepareMs: s.prepareMs,
    })),
    dispose() {
      if (disposed) return;
      slots.forEach((slot) => unload(slot));
      disposed = true;
    },
  };
}
