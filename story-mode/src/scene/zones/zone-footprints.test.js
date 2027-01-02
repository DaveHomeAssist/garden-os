import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import WORLD_MAP from 'specs/WORLD_MAP.json';
import {
  FIXED_SIMULATION_DT, PLAYER_RADIUS, circleIntersectsRect, createSimulationState, stepSimulationState,
} from '../../engine/simulation-core.js';
import { createWalkAutopilot, standBesideBlocker } from '../../game/walk-autopilot.js';
import { interactableArriveRadius, planWalkRoute } from '../../game/walk-route.js';
import { listAllNPCs } from '../../data/npcs.js';
import {
  WORLD_ZONE_INTERACTABLES, getZoneMovementBlockers, getZoneMovementBounds, resolveSavedSpawnPoint, resolveZoneSpawnPoint,
} from '../../ui/zone-travel.js';
import { ResourceTracker } from '../resource-tracker.js';
import { createFestivalGrounds } from './festival-grounds.js';
import { createForestEdge } from './forest-edge.js';
import { createGreenhouse } from './greenhouse.js';
import { createMarketSquare } from './market-square.js';
import { createMeadow } from './meadow.js';
import { createRiverside } from './riverside.js';

// Props big enough to hide or clip the gardener are solid: they have a
// footprint in WORLD_MAP zones[id].blockers. Grass, ferns, reeds, planters,
// poles and things you walk up to (forage, neighbours) stay open.

const CLEARANCE = 0.25; // ui-binder WALK_CLEARANCE
const store = {
  getState: () => ({
    season: { season: 'spring' },
    campaign: { currentChapter: 1, reputation: {}, playerProfile: null },
  }),
  subscribe: () => () => {},
};
const ZONES = [
  ['meadow', createMeadow],
  ['riverside', createRiverside],
  ['forest_edge', createForestEdge],
  ['greenhouse', createGreenhouse],
  ['market_square', createMarketSquare],
  ['festival_grounds', createFestivalGrounds],
];

const touching = (p, blockers, pad = PLAYER_RADIUS) => blockers.filter((b) => circleIntersectsRect(p.x, p.z, pad, b));
const inBounds = (p, b) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;

/** World boxes of the drawn meshes tall and wide enough to hide the gardener. */
function bulkyProps(zone) {
  zone.scene.updateMatrixWorld(true);
  const found = [];
  zone.scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    for (let p = mesh; p; p = p.parent) {
      const isProp = String(p.name).startsWith('quest-site:');
      if (p.name === 'player-character' || (p.userData.interactable && !isProp)) return;
    }
    const box = new THREE.Box3().setFromObject(mesh, true);
    const size = box.getSize(new THREE.Vector3());
    const wide = Math.max(size.x, size.z);
    const thin = Math.min(size.x, size.z);
    const overhead = box.min.y >= 0.95;
    const shell = box.max.y >= 3.9; // the glass walls have no door, so they stay open
    const bulk = thin >= 0.5 && box.max.y >= 0.4;
    const upright = wide >= 0.3 && box.max.y >= 1.2;
    if (!overhead && !shell && (bulk || upright)) found.push(box);
  });
  return found;
}

/** The game's own click-to-walk: routed legs, autopilot steering, real collision. */
function routedWalk(zoneId, start, goal, { radius = 0.12, reachDistance = 0, maxSeconds = 40 } = {}) {
  const bounds = getZoneMovementBounds(zoneId);
  const config = { bounds, blockers: getZoneMovementBlockers(zoneId) };
  let state = { ...createSimulationState({ ...config, position: start }), position: { x: start.x, y: 0, z: start.z } };
  let arrived = false;
  const pilot = createWalkAutopilot({ getPosition: () => state.position });
  const route = planWalkRoute(start, goal, config.blockers, { clearance: CLEARANCE, bounds });
  const stepTo = (i) => pilot.queue(i >= route.length - 1
    ? { ...goal, radius, reachDistance, onArrive: () => { arrived = true; } }
    : { ...route[i], radius: 0.3, reachDistance: 0.6, onArrive: () => stepTo(i + 1) });
  stepTo(0);
  let seconds = 0;
  let idle = 0;
  while (pilot.hasTarget() && seconds < maxSeconds) {
    const before = state.position;
    const input = pilot.getVector(FIXED_SIMULATION_DT) ?? { x: 0, z: 0 };
    state = stepSimulationState(state, { config, input });
    if (Math.hypot(state.position.x - before.x, state.position.z - before.z) < 1e-4) idle += FIXED_SIMULATION_DT;
    seconds += FIXED_SIMULATION_DT;
  }
  return { arrived, idle, at: state.position };
}

function startsOf(zoneId, zone) {
  const arrivals = Object.keys(WORLD_MAP.zones)
    .filter((from) => WORLD_ZONE_INTERACTABLES[from].some((exit) => exit.zoneId === zoneId))
    .map((from) => resolveZoneSpawnPoint(from, zoneId));
  const bounds = getZoneMovementBounds(zoneId);
  return [WORLD_MAP.zones[zoneId].spawnPoint, zone.spawnPoints, ...arrivals].map((p) => ({
    x: Math.min(bounds.maxX, Math.max(bounds.minX, p.x)), z: Math.min(bounds.maxZ, Math.max(bounds.minZ, p.z)),
  }));
}

function targetsOf(zoneId, zone) {
  const npcs = listAllNPCs().flatMap((npc) => Object.entries(npc.schedule ?? {})
    .filter(([, spot]) => spot?.zone === zoneId)
    .map(([season, spot]) => ({ id: `${npc.id}:${season}`, position: spot.position, radius: 1.2 })));
  const authored = (WORLD_MAP.zones[zoneId].interactables ?? []).map((i) => ({ id: i.id, position: i.position, radius: 1.2 }));
  return [...zone.interactables, ...npcs, ...authored];
}

describe.each(ZONES)('solid props in %s', (zoneId, create) => {
  const zone = create(store, new ResourceTracker());
  const blockers = getZoneMovementBlockers(zoneId);
  const bounds = getZoneMovementBounds(zoneId);

  it('covers every bulky prop, and nothing that is not drawn', () => {
    const props = bulkyProps(zone);
    expect(props.length).toBeGreaterThan(0);
    const open = props.filter((box) => !blockers.some((b) => (
      // What sticks out past the footprint is less than the gardener's own radius.
      box.min.x >= b.minX - PLAYER_RADIUS && box.max.x <= b.maxX + PLAYER_RADIUS
      && box.min.z >= b.minZ - PLAYER_RADIUS && box.max.z <= b.maxZ + PLAYER_RADIUS
    )));
    expect(open.map((b) => [b.min.toArray(), b.max.toArray()])).toEqual([]);
    const ghosts = blockers.filter((b) => !props.some((box) => (
      box.min.x < b.maxX && box.max.x > b.minX && box.min.z < b.maxZ && box.max.z > b.minZ
    )));
    expect(ghosts).toEqual([]);
  });

  it('keeps every start clear and every target in reach by click-to-walk', () => {
    const problems = [];
    for (const start of startsOf(zoneId, zone)) {
      if (touching(start, blockers).length) problems.push(`start ${start.x},${start.z} is inside a prop`);
      for (const { id, position, radius } of targetsOf(zoneId, zone)) {
        const entry = { position, radius };
        const walk = routedWalk(zoneId, start, { x: position.x, z: position.z }, {
          radius: interactableArriveRadius(entry, blockers), reachDistance: radius + 0.4,
        });
        const left = Math.hypot(walk.at.x - position.x, walk.at.z - position.z);
        if (!walk.arrived || left > radius || walk.idle > 0.2) {
          problems.push(`${id} from ${start.x},${start.z}: ${left.toFixed(2)} m off, idle ${walk.idle.toFixed(1)} s`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('walks a click on any prop, or anywhere on the map, to open ground', () => {
    const start = startsOf(zoneId, zone)[0];
    const clicks = blockers.map((b) => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }));
    for (let x = bounds.minX + 0.5; x < bounds.maxX; x += 1.5) {
      for (let z = bounds.minZ + 0.5; z < bounds.maxZ; z += 1.5) clicks.push({ x, z });
    }
    const problems = [];
    for (const click of clicks) {
      const spot = standBesideBlocker(click, start, blockers, CLEARANCE, bounds);
      const walk = routedWalk(zoneId, start, {
        x: Math.min(bounds.maxX - 0.3, Math.max(bounds.minX + 0.3, spot.x)),
        z: Math.min(bounds.maxZ - 0.3, Math.max(bounds.minZ + 0.3, spot.z)),
      });
      if (!walk.arrived) problems.push(`${click.x},${click.z} stopped at ${walk.at.x.toFixed(2)},${walk.at.z.toFixed(2)}`);
    }
    expect(problems).toEqual([]);
  });

  it('moves a save standing inside a prop to the open ground beside it', () => {
    for (const b of blockers) {
      const saved = { x: (b.minX + b.maxX) / 2, y: 0, z: (b.minZ + b.maxZ) / 2, facing: 1 };
      const spot = resolveSavedSpawnPoint(zoneId, saved);
      expect(touching(spot, blockers)).toEqual([]);
      expect(inBounds(spot, bounds)).toBe(true);
      expect(spot.facing).toBe(1);
      expect(touching(spot, [b], 1)).toHaveLength(1); // beside it, not back at the gate
      expect(spot.z).toBeGreaterThan(b.maxZ); // the camera side, so the prop does not hide the gardener
    }
    const open = { x: zone.spawnPoints.x, y: 0, z: zone.spawnPoints.z };
    expect(resolveSavedSpawnPoint(zoneId, open)).toEqual(open);
  });
});
