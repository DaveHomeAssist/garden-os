/**
 * Reader and checker for the `world` block of specs/WORLD_MAP.json (seamless
 * walking). Pure data, no three.js, so the layout is tested without a scene.
 *
 * World frame: the Village is the origin, metres, +x right, +z toward the
 * viewer, no rotation. A chunk's world rect is its zone's local bounds moved by
 * the chunk offset. A seam is the shared edge between two rects: the line
 * `axis = at`, with a walkable corridor of `width` centred on `center` along the
 * other axis.
 */
import WORLD_MAP from 'specs/WORLD_MAP.json';

export const VILLAGE_FRAME_ID = 'village';
const EPSILON = 1e-6;

function toRect(bounds, offset = { x: 0, z: 0 }) {
  return {
    minX: bounds.minX + offset.x,
    maxX: bounds.maxX + offset.x,
    minZ: bounds.minZ + offset.z,
    maxZ: bounds.maxZ + offset.z,
  };
}

function overlapArea(a, b) {
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const d = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  return w > EPSILON && d > EPSILON ? w * d : 0;
}

/** Rect of every zone in the world block (plus the Village), in world coordinates. */
export function getWorldRects(worldMap = WORLD_MAP) {
  const rects = {};
  const zones = worldMap?.zones ?? {};
  const village = zones[VILLAGE_FRAME_ID]?.bounds;
  if (village) rects[VILLAGE_FRAME_ID] = toRect(village);
  Object.entries(worldMap?.world?.chunks ?? {}).forEach(([zoneId, chunk]) => {
    const bounds = zones[zoneId]?.bounds;
    if (bounds && chunk?.offset) rects[zoneId] = toRect(bounds, chunk.offset);
  });
  return rects;
}

/** The line-segment ends of a seam's walkable corridor, as { x, z } in world coordinates. */
export function getSeamCorridor(seam) {
  const half = seam.width / 2;
  if (seam.axis === 'x') {
    return { a: { x: seam.at, z: seam.center - half }, b: { x: seam.at, z: seam.center + half } };
  }
  return { a: { x: seam.center - half, z: seam.at }, b: { x: seam.center + half, z: seam.at } };
}

/** Straight-line seconds from a world point to the middle of a seam, at `speed` m/s. */
export function straightLineSeamSeconds(from, seam, speed = 1.85) {
  const target = seam.axis === 'x' ? { x: seam.at, z: seam.center } : { x: seam.center, z: seam.at };
  return Math.hypot(target.x - from.x, target.z - from.z) / speed;
}

/**
 * Returns a list of human-readable problems; an empty list means the layout is
 * consistent. Checks: ids exist, offsets are on the 0.5 m grid, no two rects
 * overlap, every seam lies on a shared edge of its two rects, and its corridor
 * fits inside the overlap of the two edges.
 */
export function validateWorldLayout(worldMap = WORLD_MAP) {
  const problems = [];
  const world = worldMap?.world;
  if (!world) return ['world block is missing'];
  if (world.version !== 1) problems.push(`unsupported world.version ${world.version}`);
  const zones = worldMap.zones ?? {};
  const rects = getWorldRects(worldMap);

  Object.entries(world.chunks ?? {}).forEach(([zoneId, chunk]) => {
    if (zoneId === VILLAGE_FRAME_ID) problems.push('the village is the frame origin and takes no chunk entry');
    if (!zones[zoneId]) problems.push(`chunk ${zoneId} is not a zone`);
    const { x, z } = chunk?.offset ?? {};
    if (!Number.isFinite(x) || !Number.isFinite(z)) problems.push(`chunk ${zoneId} needs a numeric offset { x, z }`);
    else if ((x * 2) % 1 !== 0 || (z * 2) % 1 !== 0) problems.push(`chunk ${zoneId} offset is off the 0.5 m grid`);
  });

  const ids = Object.keys(rects);
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      if (overlapArea(rects[ids[i]], rects[ids[j]]) > 0) problems.push(`${ids[i]} and ${ids[j]} overlap`);
    }
  }

  const seamIds = new Set();
  (world.seams ?? []).forEach((seam) => {
    if (!seam?.id || seamIds.has(seam.id)) problems.push(`seam id missing or duplicated: ${seam?.id}`);
    seamIds.add(seam?.id);
    const a = rects[seam.from];
    const b = rects[seam.to];
    if (!a || !b) {
      problems.push(`seam ${seam.id} joins a zone that has no rect (${seam.from}, ${seam.to})`);
      return;
    }
    if (seam.axis !== 'x' && seam.axis !== 'z') {
      problems.push(`seam ${seam.id} axis must be "x" or "z"`);
      return;
    }
    if (![seam.at, seam.center, seam.width].every(Number.isFinite) || seam.width <= 0) {
      problems.push(`seam ${seam.id} needs numeric at, center and a positive width`);
      return;
    }
    if (!zones[seam.gateZone]) problems.push(`seam ${seam.id} gateZone ${seam.gateZone} is not a zone`);
    const [lo, hi] = seam.axis === 'x' ? ['minX', 'maxX'] : ['minZ', 'maxZ'];
    const [alo, ahi] = seam.axis === 'x' ? ['minZ', 'maxZ'] : ['minX', 'maxX'];
    const touches = (Math.abs(a[hi] - seam.at) < EPSILON && Math.abs(b[lo] - seam.at) < EPSILON)
      || (Math.abs(b[hi] - seam.at) < EPSILON && Math.abs(a[lo] - seam.at) < EPSILON);
    if (!touches) problems.push(`seam ${seam.id} is not on the shared edge ${seam.axis}=${seam.at}`);
    const from = seam.center - seam.width / 2;
    const to = seam.center + seam.width / 2;
    if (from < Math.max(a[alo], b[alo]) - EPSILON || to > Math.min(a[ahi], b[ahi]) + EPSILON) {
      problems.push(`seam ${seam.id} corridor sticks out past the shared edge`);
    }
  });

  return problems;
}
