import { describe, expect, it } from 'vitest';

import WORLD_MAP from 'specs/WORLD_MAP.json';
import {
  FIXED_SIMULATION_DT,
  PLAYER_RADIUS,
  circleIntersectsRect,
  createSimulationState,
  stepSimulationState,
} from '../engine/simulation-core.js';
import {
  WORLD_ZONE_INTERACTABLES,
  getZoneMovementBlockers,
  resolveZoneSpawnPoint,
} from './zone-travel.js';
import { listAllNPCs } from '../data/npcs.js';
import { resolveNpcPresence } from '../scene/npc-presence.js';
import { getQuestSitesForZone } from '../data/quest-sites.js';

// Simulation-heavy (~0.5 s locally, ~9 s on the slowest self-hosted Windows runner).
const SLOW_RUNNER_MS = 30_000;

// The Neighborhood street now sits in the Village, just south of the home plot.
// These tests drive the real movement code in fixed steps: a grid planner finds
// a route around the houses and the simulation has to follow it to every street
// exit, NPC, quest site and forage spot, from every place the player can arrive.
// The planner stays on the street window so it does not path the whole graybox.

const ZONE = 'village';
const STREET = { minX: -30, maxX: -4, minZ: -6, maxZ: 13 };
const SEASONS = ['spring', 'summer', 'fall', 'winter'];
const NPC_RADIUS = 1.2;
const FORAGE_RADIUS = 0.8;
const EXIT_RADIUS = 1.4;

const blockers = getZoneMovementBlockers(ZONE).filter((b) => (
  b.maxX >= STREET.minX && b.minX <= STREET.maxX && b.maxZ >= STREET.minZ && b.minZ <= STREET.maxZ
));
const config = { bounds: STREET, blockers };

function collides(x, z, pad = PLAYER_RADIUS) {
  return blockers.some((b) => circleIntersectsRect(x, z, pad, b));
}

function clampToBounds({ x, z }) {
  return {
    x: Math.min(Math.max(x, STREET.minX), STREET.maxX),
    z: Math.min(Math.max(z, STREET.minZ), STREET.maxZ),
  };
}

const STEP = 0.1;
function plan(start, goal, goalRadius) {
  const { minX, maxX, minZ, maxZ } = STREET;
  const cols = Math.round((maxX - minX) / STEP) + 1;
  const rows = Math.round((maxZ - minZ) / STEP) + 1;
  const toCell = (p) => [Math.round((p.x - minX) / STEP), Math.round((p.z - minZ) / STEP)];
  const toPoint = (c, r) => ({ x: minX + c * STEP, z: minZ + r * STEP });
  const free = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !collides(toPoint(c, r).x, toPoint(c, r).z, PLAYER_RADIUS + 0.06);
  const done = (c, r) => {
    const p = toPoint(c, r);
    return Math.hypot(p.x - goal.x, p.z - goal.z) <= goalRadius - 0.1;
  };
  const [sc, sr] = toCell(start);
  const key = (c, r) => r * cols + c;
  const g = new Map([[key(sc, sr), 0]]);
  const parent = new Map();
  const open = [[0, sc, sr]];
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[best][0]) best = i;
    const [, c, r] = open.splice(best, 1)[0];
    if (done(c, r)) {
      const path = [];
      for (let k = key(c, r); k !== undefined; k = parent.get(k)) path.unshift(toPoint(k % cols, Math.floor(k / cols)));
      return path.filter((_, i) => i % 3 === 0 || i === path.length - 1);
    }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (!free(nc, nr)) continue;
      const ng = g.get(key(c, r)) + Math.hypot(dc, dr);
      if (ng >= (g.get(key(nc, nr)) ?? Infinity)) continue;
      g.set(key(nc, nr), ng);
      parent.set(key(nc, nr), key(c, r));
      const p = toPoint(nc, nr);
      open.push([ng + Math.hypot(p.x - goal.x, p.z - goal.z) / STEP, nc, nr]);
    }
  }
  return null;
}

function follow(start, waypoints, goal, goalRadius) {
  let state = createSimulationState({ ...config, position: start });
  state = { ...state, position: { x: start.x, y: 0, z: start.z } };
  for (const wp of waypoints) {
    let stalled = 0;
    let best = Infinity;
    for (let t = 0; t < 40; t += FIXED_SIMULATION_DT) {
      const { x, z } = state.position;
      if (Math.hypot(goal.x - x, goal.z - z) <= goalRadius) return state.position;
      const d = Math.hypot(wp.x - x, wp.z - z);
      if (d <= 0.06) break;
      if (d < best - 0.002) { best = d; stalled = 0; } else { stalled += FIXED_SIMULATION_DT; }
      if (stalled > 0.5) return null;
      state = stepSimulationState(state, { config, input: { x: (wp.x - x) / d, z: (wp.z - z) / d } });
    }
  }
  const { x, z } = state.position;
  return Math.hypot(goal.x - x, goal.z - z) <= goalRadius ? state.position : null;
}

function reach(start, target) {
  const from = clampToBounds(start);
  const path = plan(from, target.position, target.radius);
  if (!path) return { ok: false, why: 'no route', target: target.id };
  const end = follow(from, path, target.position, target.radius);
  return end ? { ok: true } : { ok: false, why: 'simulation got stuck', target: target.id };
}

function npcTargets() {
  const targets = new Map();
  for (const season of SEASONS) {
    for (const open of [true, false]) {
      const state = { season: { season }, campaign: { currentSeason: season } };
      for (const npc of listAllNPCs()) {
        const presence = resolveNpcPresence(npc.id, state, { canEnterZone: () => open });
        if (presence?.zone !== ZONE) continue;
        const id = `npc:${npc.id}@${presence.position.x},${presence.position.z}`;
        targets.set(id, { id, position: presence.position, radius: NPC_RADIUS });
      }
    }
  }
  return [...targets.values()];
}

function allTargets() {
  const zone = WORLD_MAP.zones[ZONE];
  return [
    ...WORLD_ZONE_INTERACTABLES[ZONE].map((exit) => ({ id: `exit:${exit.zoneId}`, position: exit.position, radius: EXIT_RADIUS })),
    ...npcTargets(),
    ...getQuestSitesForZone(ZONE).map((site) => ({ id: `site:${site.id}`, position: site.position, radius: site.radius ?? 1.0 })),
    ...(zone.foraging?.spots ?? []).map((spot) => ({ id: `forage:${spot.id}`, position: spot.position, radius: FORAGE_RADIUS })),
  ];
}

function arrivals() {
  return WORLD_MAP.zones[ZONE].connections.map((from) => ({ from, point: resolveZoneSpawnPoint(from, ZONE) }));
}

describe('village street collision', () => {
  it('has the three solid houses from the old street', () => {
    const solid = [
      { x: -26.0, z: 1.5 }, // Gus
      { x: -9.5, z: -3.0 }, // Maya
      { x: -21.5, z: 2.5 }, // Lila
    ];
    for (const p of solid) expect(collides(p.x, p.z, 0.01), `${p.x},${p.z}`).toBe(true);
  });

  it('cannot walk straight through Gus\'s house', () => {
    let state = createSimulationState({ ...config, position: { x: -28.0, z: 1.5 } });
    state = { ...state, position: { x: -28.0, y: 0, z: 1.5 } };
    for (let t = 0; t < 4; t += FIXED_SIMULATION_DT) {
      state = stepSimulationState(state, { config, input: { x: 1, z: 0 } });
    }
    expect(state.position.x).toBeLessThan(-27.2 - PLAYER_RADIUS + 0.01);
  });

  it('keeps every arrival point clear of the blockers', () => {
    for (const { from, point } of arrivals()) {
      const p = clampToBounds(point);
      expect(collides(p.x, p.z), `arrival from ${from} at ${p.x},${p.z}`).toBe(false);
    }
  });

  it('returns from Festival Grounds clear of Maya\'s house', () => {
    const point = resolveZoneSpawnPoint('festival_grounds', ZONE);
    expect(collides(point.x, point.z)).toBe(false);
    expect(point.z).toBeGreaterThan(-2.2);
  });

  it('keeps the street open', () => {
    for (const p of [{ x: -14, z: 11.5 }, { x: -14, z: 7 }, { x: -14, z: 4 }, { x: -14, z: 0 }, { x: -14, z: -4 }]) {
      expect(collides(p.x, p.z), `${p.x},${p.z}`).toBe(false);
    }
  });
});

describe('village street reachability (scripted walk)', () => {
  const targets = allTargets();

  it('covers every exit, NPC, quest site and forage spot on the street', () => {
    const ids = targets.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining([
      'exit:player_plot', 'exit:meadow', 'exit:forest_edge', 'exit:market_square', 'exit:festival_grounds',
      'site:neighborhood_notice_board', 'site:big_oak_hollow',
    ]));
    expect(ids.some((id) => id.startsWith('npc:lila@'))).toBe(true);
    expect(ids.some((id) => id.startsWith('npc:maya@'))).toBe(true);
    expect(ids.some((id) => id.startsWith('npc:old_gus@'))).toBe(true);
    expect(ids.filter((id) => id.startsWith('forage:'))).toHaveLength(3);
  });

  for (const { from, point } of arrivals()) {
    it(`reaches every street target after arriving from ${from}`, { timeout: SLOW_RUNNER_MS }, () => {
      const failures = targets.map((target) => reach(point, target)).filter((r) => !r.ok);
      expect(failures).toEqual([]);
    });
  }

  it('walks from the home plot gate to Lila around the cottage', () => {
    const start = resolveZoneSpawnPoint('player_plot', ZONE);
    const lila = npcTargets().find((t) => t.id.startsWith('npc:lila@'));
    expect(reach(start, lila)).toEqual({ ok: true });
  });
});
