/**
 * Where the current objective is, and the point in this zone that leads there.
 * A target in another area resolves to the first gate or seam on the way.
 */
import WORLD_MAP from 'specs/WORLD_MAP.json';
import { QUEST_SITES } from '../data/quest-sites.js';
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

/**
 * The quest site in this zone that satisfies the requirement, when one exists.
 * An item find matches the site that holds that item, not the first site in the zone.
 */
export function siteForRequirement(requirement, zoneId) {
  if (!requirement || !zoneId) return null;
  return QUEST_SITES.find((site) => {
    if (site.zoneId !== zoneId) return false;
    if (requirement.type === 'item_found' && site.itemId === requirement.id) return true;
    if ((requirement.type === 'crop_planted' || requirement.type === 'crop_harvested') && site.zoneId === requirement.zone) return true;
    return false;
  }) ?? null;
}

/**
 * Point to stand toward. Same zone: the local spot. Another zone: the
 * authored exit on the first hop. The seamless-world seam is not a gate yet.
 */
export function pointerPoint({ fromZone, targetZone, localPoint = null, worldMap = WORLD_MAP } = {}) {
  if (!targetZone) return localPoint ? { x: localPoint.x, z: localPoint.z, via: 'here', destination: fromZone } : null;
  if (fromZone === targetZone) {
    return localPoint ? { x: localPoint.x, z: localPoint.z, via: 'here', destination: targetZone } : null;
  }
  const hop = routeToZone(fromZone, targetZone, worldMap);
  if (!hop) return null;
  return {
    x: hop.exit.position.x,
    z: hop.exit.position.z,
    via: 'gate',
    viaZone: hop.to,
    destination: targetZone,
  };
}

/**
 * Radians, 0 = up the screen. Yaw is the camera orbit used by walking:
 * screen-up at yaw 0 is world -z, and a positive yaw turns that forward
 * toward -x, the same rotation as getMovementVector.
 */
export function screenBearing(dx, dz, yaw = 0) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const screenRight = dx * cos - dz * sin;
  const screenUp = -dx * sin - dz * cos;
  return Math.atan2(screenRight, screenUp);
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
