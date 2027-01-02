import WORLD_MAP from 'specs/WORLD_MAP.json';

import { PLAYER_RADIUS, circleIntersectsRect } from '../engine/simulation-core.js';
import { Actions } from '../game/store.js';
import { cameraSideOf, standBesideBlocker } from '../game/walk-autopilot.js';
import { getZoneExitPoints } from '../scene/zones/world-zone-contract.js';
import { VILLAGE_ZONE_ID, getVillageLayout } from '../scene/village/village-layout.js';
import { getSeamlessChunks, toChunkLocal } from '../scene/world/world-streamer.js';
import {
  COTTAGE_BLOCKERS,
  COTTAGE_BOUNDS,
  COTTAGE_SPAWN,
  COTTAGE_ZONE_ID,
} from '../scene/zones/cottage-interior.js';

function clonePosition(position) {
  if (!position) return null;
  const cloned = {
    x: position.x ?? 0,
    y: position.y ?? 0,
    z: position.z ?? 0,
  };
  if (Number.isFinite(position.facing)) cloned.facing = position.facing;
  return cloned;
}

function cloneBounds(bounds) {
  if (!bounds) return null;
  return {
    minX: bounds.minX,
    maxX: bounds.maxX,
    minZ: bounds.minZ,
    maxZ: bounds.maxZ,
  };
}

function toWorldPosition(position) {
  return {
    x: position?.x ?? 0,
    y: position?.y ?? 0,
    z: position?.z ?? 0,
  };
}

function buildZoneNames(worldMap = WORLD_MAP) {
  return Object.fromEntries(
    Object.entries(worldMap.zones ?? {}).map(([zoneId, zone]) => [zoneId, zone.name ?? zoneId]),
  );
}

function buildDefaultZoneSpawnPoints(worldMap = WORLD_MAP) {
  return Object.fromEntries(
    Object.entries(worldMap.zones ?? {}).map(([zoneId, zone]) => [zoneId, toWorldPosition(zone.spawnPoint)]),
  );
}

function getZoneExitInteractables(zoneId, worldMap = WORLD_MAP) {
  return getZoneExitPoints(zoneId, worldMap).map((exit) => ({
    id: exit.id,
    zoneId: exit.destination,
    label: `${ZONE_NAMES[exit.destination] ?? exit.destination} Path`,
    position: toWorldPosition(exit.position),
    radius: 1.1,
    spawnPoint: clonePosition(exit.spawnPoint),
  }));
}

function buildWorldZoneInteractables(worldMap = WORLD_MAP) {
  return Object.fromEntries(
    Object.keys(worldMap.zones ?? {}).map((zoneId) => [zoneId, getZoneExitInteractables(zoneId, worldMap)]),
  );
}

const ZONE_NAMES = buildZoneNames(WORLD_MAP);
const DEFAULT_ZONE_SPAWN_POINTS = buildDefaultZoneSpawnPoints(WORLD_MAP);
const WORLD_ZONE_INTERACTABLES = buildWorldZoneInteractables(WORLD_MAP);

// The cottage interior is entered from the backyard porch steps in both Story and Free Play.
if (!ZONE_NAMES[COTTAGE_ZONE_ID]) ZONE_NAMES[COTTAGE_ZONE_ID] = 'Your Cottage';
if (!DEFAULT_ZONE_SPAWN_POINTS[COTTAGE_ZONE_ID]) {
  DEFAULT_ZONE_SPAWN_POINTS[COTTAGE_ZONE_ID] = { ...COTTAGE_SPAWN };
}

function getZoneMovementBounds(zoneId, worldMap = WORLD_MAP) {
  const fromMap = worldMap.zones?.[zoneId]?.bounds;
  if (fromMap) return cloneBounds(fromMap);
  if (zoneId === VILLAGE_ZONE_ID) return cloneBounds(getVillageLayout().bounds);
  if (zoneId === COTTAGE_ZONE_ID) return cloneBounds(COTTAGE_BOUNDS);
  return null;
}

function villageLayoutBlockers() {
  // Oriented footprints are derived from village-placements.json. Copying them
  // into WORLD_MAP would drop rotationY (the spec blockers are axis-aligned),
  // so the layout stays the collision source even though the zone itself is
  // now in the world map.
  return getVillageLayout().blockers.map(({ minX, maxX, minZ, maxZ, rotationY }) => (
    rotationY ? { minX, maxX, minZ, maxZ, rotationY } : { minX, maxX, minZ, maxZ }
  ));
}

// Solid footprints (x/z rectangles) the player can't walk through, authored
// next to the zone's bounds so collision and visible scenery stay in one place.
// Zones without a list are open ([]). The village is the exception: its
// oriented footprints come from the placement layout, not this list.
function getZoneMovementBlockers(zoneId, worldMap = WORLD_MAP) {
  if (zoneId === VILLAGE_ZONE_ID) return villageLayoutBlockers();
  if (zoneId === COTTAGE_ZONE_ID && !worldMap.zones?.[zoneId]) {
    return COTTAGE_BLOCKERS.map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ }));
  }
  const blockers = worldMap.zones?.[zoneId]?.blockers;
  if (!Array.isArray(blockers)) return [];
  return blockers.map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ }));
}

function resolveZoneSpawnPoint(fromZone, toZone) {
  if (!toZone) return null;

  const forwardExit = (WORLD_ZONE_INTERACTABLES[fromZone] ?? []).find((entry) => entry.zoneId === toZone);
  // Both the automatic exit and the interaction use the authored garden arrival.
  if ((fromZone === 'village' || fromZone === 'neighborhood') && toZone === 'player_plot' && forwardExit?.spawnPoint) {
    return clonePosition(forwardExit.spawnPoint);
  }
  // Festival Grounds: the reverse exit sits behind the stage wall. Map travel
  // uses the same open-side arrival as walking in from the Village path.
  if (toZone === 'festival_grounds' && forwardExit?.spawnPoint) {
    return clonePosition(forwardExit.spawnPoint);
  }
  // Walking back from Festival Grounds uses the authored Village spawn. Map
  // travel must land on that same open road spot, not inside Maya's house.
  if (fromZone === 'festival_grounds' && toZone === 'village' && forwardExit?.spawnPoint) {
    return clonePosition(forwardExit.spawnPoint);
  }

  const reverseExit = (WORLD_ZONE_INTERACTABLES[toZone] ?? []).find((entry) => entry.zoneId === fromZone);
  if (reverseExit?.position) {
    return clonePosition(reverseExit.position);
  }

  if (forwardExit?.spawnPoint) {
    return clonePosition(forwardExit.spawnPoint);
  }

  return clonePosition(DEFAULT_ZONE_SPAWN_POINTS[toZone] ?? null);
}

// A save made before a prop was solid can stand inside it, where every step
// collides. Move it to the open ground beside the prop, in view, or to the zone's own
// spawn when there is none.
function stepOutOfProps(zoneId, position) {
  const blockers = getZoneMovementBlockers(zoneId);
  const stuck = (p) => blockers.some((blocker) => circleIntersectsRect(p.x, p.z, PLAYER_RADIUS, blocker));
  if (!stuck(position)) return position;
  const bounds = getZoneMovementBounds(zoneId);
  const spot = { ...position, ...standBesideBlocker(position, cameraSideOf(position), blockers, PLAYER_RADIUS + 0.07, bounds) };
  const inside = spot.x >= bounds.minX && spot.x <= bounds.maxX && spot.z >= bounds.minZ && spot.z <= bounds.maxZ;
  return inside && !stuck(spot) ? spot : clonePosition(DEFAULT_ZONE_SPAWN_POINTS[zoneId]);
}

function resolveSavedSpawnPoint(zoneId, position) {
  if (!position) return position;
  // A seamless walk saves world coordinates (Village frame). Fade travel into
  // the same zone (no ?seamless=1 on this load) needs the zone-local spot.
  const chunk = getSeamlessChunks().find((entry) => entry.zoneId === zoneId);
  if (chunk) {
    const local = WORLD_MAP.zones?.[zoneId]?.bounds;
    const { x, z } = position;
    const inLocal = local && x >= local.minX && x <= local.maxX && z >= local.minZ && z <= local.maxZ;
    const r = chunk.rect;
    const inWorld = !inLocal && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
    return stepOutOfProps(zoneId, inWorld ? toChunkLocal(position, chunk.offset) : position);
  }
  if (zoneId !== 'player_plot') return WORLD_MAP.zones?.[zoneId]?.blockers ? stepOutOfProps(zoneId, position) : position;

  const { x, z } = position;
  const bounds = getZoneMovementBounds(zoneId);
  const blocked = getZoneMovementBlockers(zoneId).some((blocker) => (
    circleIntersectsRect(x, z, PLAYER_RADIUS, blocker)
  ));
  if (Number.isFinite(x) && Number.isFinite(z)
    && x >= bounds.minX && x <= bounds.maxX
    && z >= bounds.minZ && z <= bounds.maxZ && !blocked) {
    return position;
  }
  return clonePosition(DEFAULT_ZONE_SPAWN_POINTS[zoneId]);
}

/**
 * A walk across a seamless seam: the player is already standing where they
 * should be, in the one world, so nothing may be reset or re-spawned. The flag
 * rides in the ZONE_CHANGED payload (and on its authority ack).
 */
function isSeamlessCrossing(action) {
  return action?.type === Actions.ZONE_CHANGED && action.payload?.seamless === true;
}

function applyZoneTravelState(action, nextState, controllers = {}) {
  if (action?.type !== Actions.ZONE_CHANGED) {
    return null;
  }
  // Seamless crossings keep the walk sim where it is. Returning null (no reset)
  // is the contract; callers still refresh interactables, HUD and the save.
  if (isSeamlessCrossing(action)) {
    return null;
  }

  const spawnPoint = clonePosition(nextState?.campaign?.worldState?.lastSpawnPoint ?? null);
  if (!spawnPoint) {
    return null;
  }

  const playerState = controllers.playerController?.reset?.(spawnPoint) ?? null;
  controllers.scene?.setPlayerState?.(playerState);
  controllers.scene?.clearPointerHover?.();
  controllers.interactionSystem?.update?.(0);
  return playerState;
}

export {
  DEFAULT_ZONE_SPAWN_POINTS,
  WORLD_ZONE_INTERACTABLES,
  ZONE_NAMES,
  applyZoneTravelState,
  buildDefaultZoneSpawnPoints,
  buildWorldZoneInteractables,
  buildZoneNames,
  getZoneExitInteractables,
  getZoneMovementBounds,
  getZoneMovementBlockers,
  isSeamlessCrossing,
  resolveSavedSpawnPoint,
  resolveZoneSpawnPoint,
};
