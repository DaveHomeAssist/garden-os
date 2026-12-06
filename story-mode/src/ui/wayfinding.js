/**
 * Where the current objective is, and the point in this zone that leads there.
 * A target in another area resolves to the first gate or seam on the way.
 */
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { ZONE_SPOTS } from '../game/foraging.js';
import { getZoneExitPoints } from '../scene/zones/world-zone-contract.js';

const ZONE_NAMES = Object.fromEntries(
  Object.entries(WORLD_MAP.zones ?? {}).map(([id, zone]) => [id, zone.name]),
);

export function zoneDisplayName(zoneId) {
  return ZONE_NAMES[zoneId] ?? String(zoneId ?? '').replace(/_/g, ' ');
}

/** The zone a quest requirement is asking the player to go to, if it has one. */
export function requirementTarget(requirement) {
  if (!requirement) return null;
  if (requirement.type === 'zone_visited' && requirement.id && requirement.id !== 'player_plot') {
    return { zoneId: requirement.id };
  }
  if (requirement.zone && requirement.zone !== 'player_plot') return { zoneId: requirement.zone };
  if (requirement.type === 'crop_harvested' || requirement.type === 'crop_planted') {
    return { zoneId: 'player_plot' };
  }
  if (requirement.type === 'spot_foraged') {
    const zoneId = Object.entries(ZONE_SPOTS).find(([, spots]) => spots.some((spot) => spot.id === requirement.id))?.[0];
    return zoneId ? { zoneId } : null;
  }
  return null;
}

/** First hop from `fromZone` toward `targetZone`, or null when there is no path. */
export function routeToZone(fromZone, targetZone, worldMap = WORLD_MAP) {
  if (!fromZone || !targetZone || fromZone === targetZone) return null;
  const seen = new Set([fromZone]);
  const queue = [[fromZone, null]];
  while (queue.length) {
    const [zoneId, firstHop] = queue.shift();
    for (const exit of getZoneExitPoints(zoneId, worldMap)) {
      const next = exit.destination;
      if (!next || seen.has(next)) continue;
      const hop = firstHop ?? { from: zoneId, to: next, exit };
      if (next === targetZone) return hop;
      seen.add(next);
      queue.push([next, hop]);
    }
  }
  return null;
}

function seamMidpoint(from, to, worldMap) {
  const seam = (worldMap.world?.seams ?? []).find((entry) => (
    (entry.from === from && entry.to === to) || (entry.from === to && entry.to === from)
  ));
  if (!seam) return null;
  const world = seam.axis === 'x'
    ? { x: seam.at, z: seam.center }
    : { x: seam.center, z: seam.at };
  if (from === 'village') return world;
  const offset = worldMap.world?.chunks?.[from]?.offset ?? { x: 0, z: 0 };
  return { x: world.x - (offset.x ?? 0), z: world.z - (offset.z ?? 0) };
}

/**
 * Point to stand toward. Same zone: the local spot. Otherwise the seam on
 * the first hop, or that hop's gate.
 */
export function pointerPoint({ fromZone, targetZone, localPoint = null, worldMap = WORLD_MAP } = {}) {
  if (!targetZone) return localPoint ? { x: localPoint.x, z: localPoint.z, via: 'here', destination: fromZone } : null;
  if (fromZone === targetZone) {
    return localPoint ? { x: localPoint.x, z: localPoint.z, via: 'here', destination: targetZone } : null;
  }
  const hop = routeToZone(fromZone, targetZone, worldMap);
  if (!hop) return null;
  const seam = seamMidpoint(hop.from, hop.to, worldMap);
  const point = seam ?? hop.exit.position;
  return {
    x: point.x,
    z: point.z,
    via: seam ? 'seam' : 'gate',
    viaZone: hop.to,
    destination: targetZone,
  };
}

/** Radians, 0 = up the screen when the camera looks down -z (yaw 0). */
export function screenBearing(dx, dz, yaw = 0) {
  return Math.atan2(dx, -dz) - yaw;
}

export function formatPointerLabel(pointer, destinationName) {
  if (!pointer) return '';
  const metres = `${Math.max(0, Math.round(pointer.distance))} m`;
  if (pointer.via === 'here') return `${metres} · ${destinationName}`;
  if (pointer.viaZone && pointer.viaZone !== pointer.destination) {
    return `${metres} to ${destinationName}`;
  }
  return `${metres} · ${destinationName}`;
}
