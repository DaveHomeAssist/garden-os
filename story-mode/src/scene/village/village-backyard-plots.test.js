import { describe, expect, it } from 'vitest';
import PLACEMENTS from '../../data/village-placements.json';
import {
  loadVillageLayout, pointInsideBlocker, validateVillagePlacements, footprintIntersectsPath, pathRibbonHalfWidth,
  triggerAnchor, TRIGGER_HYSTERESIS,
} from './village-layout.js';
import { buildWalkGrid, findPath } from '../../game/village-path.js';

// Dave, Dec 29 2026: the village gardens belong behind the houses ("Mom's Backyard"),
// not in the front yards between each house and the street.
const LOTS = {
  plot_home: 'house_home',
  np_1: 'house_np_1',
  np_2: 'house_np_2',
  np_3: 'house_np_3',
  np_4: 'house_np_4',
  np_5: 'house_np_5',
  np_6: 'house_np_6',
};

const byId = (doc, id) => doc.entries.find((e) => e.id === id);

function corners(entry) {
  const { w, d } = entry.footprint;
  const r = entry.rotation ?? 0;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => ({
    x: entry.x + (lx * c) + (lz * s),
    z: entry.z - (lx * s) + (lz * c),
  }));
}

function polygonsOverlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i += 1) {
      const dx = poly[(i + 1) % poly.length].x - poly[i].x;
      const dz = poly[(i + 1) % poly.length].z - poly[i].z;
      const n = Math.hypot(dx, dz) || 1;
      const axis = { x: -dz / n, z: dx / n };
      const pa = a.map((p) => (p.x * axis.x) + (p.z * axis.z));
      const pb = b.map((p) => (p.x * axis.x) + (p.z * axis.z));
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  }
  return true;
}

/** Local coordinates of (x, z) in the house frame: +z faces the street, so the backyard is -z. */
function localTo(house, x, z) {
  const r = house.rotation ?? 0;
  const dx = x - house.x;
  const dz = z - house.z;
  return { x: (dx * Math.cos(r)) - (dz * Math.sin(r)), z: (dx * Math.sin(r)) + (dz * Math.cos(r)) };
}

describe('village garden plots sit in the backyards', () => {
  const layout = loadVillageLayout(PLACEMENTS);
  const { bounds } = layout;

  it('passes the layout validator', () => {
    expect(validateVillagePlacements(PLACEMENTS)).toEqual([]);
  });

  it.each(Object.entries(LOTS))('%s is fully behind %s, aligned with the house', (plotId, houseId) => {
    const plot = byId(PLACEMENTS, plotId);
    const house = byId(PLACEMENTS, houseId);
    expect(plot.rotation).toBeCloseTo(house.rotation, 6);
    const forward = { x: Math.sin(house.rotation), z: Math.cos(house.rotation) };
    const dot = ((plot.x - house.x) * forward.x) + ((plot.z - house.z) * forward.z);
    expect(dot).toBeLessThan(0);
    // Every plot corner is behind the house's back wall.
    const backWall = -(house.footprint.d / 2);
    corners(plot).forEach((corner) => {
      expect(localTo(house, corner.x, corner.z).z).toBeLessThan(backWall);
    });
    // Centred on the house, with a walkable gap between the back wall and the plot.
    const centre = localTo(house, plot.x, plot.z);
    expect(Math.abs(centre.x)).toBeLessThan(0.1);
    const gap = backWall - (centre.z + (plot.footprint.d / 2));
    expect(gap).toBeGreaterThanOrEqual(0.8);
  });

  it.each(Object.keys(LOTS))('%s stays inside the village bounds and clear of buildings, props, paths and other plots', (plotId) => {
    const plot = byId(PLACEMENTS, plotId);
    const plotCorners = corners(plot);
    plotCorners.forEach(({ x, z }) => {
      expect(x).toBeGreaterThanOrEqual(bounds.minX);
      expect(x).toBeLessThanOrEqual(bounds.maxX);
      expect(z).toBeGreaterThanOrEqual(bounds.minZ);
      expect(z).toBeLessThanOrEqual(bounds.maxZ);
    });
    const hits = [];
    PLACEMENTS.entries.forEach((other) => {
      if (other.id === plotId || !other.footprint || other.kind === 'path') return;
      if (polygonsOverlap(plotCorners, corners(other))) hits.push(other.id);
    });
    layout.paths.forEach((path) => {
      if (footprintIntersectsPath(plot, path, pathRibbonHalfWidth(path, { includeSidewalk: true }))) hits.push(path.id);
    });
    expect(hits).toEqual([]);
  });

  it.each(Object.entries(LOTS))('%s can be reached on foot from the village spawn, and its exit is a clear spot beside it', (plotId, houseId) => {
    const plot = byId(PLACEMENTS, plotId);
    const house = byId(PLACEMENTS, houseId);
    const grid = buildWalkGrid({ bounds, blockers: layout.blockers });
    expect(findPath(grid, layout.spawn, { x: plot.x, z: plot.z })).not.toBeNull();
    expect(findPath(grid, layout.spawn, { x: plot.exit.x, z: plot.exit.z })).not.toBeNull();
    // The exit is beside the backyard plot, not back on the front sidewalk.
    expect(Math.hypot(plot.exit.x - plot.x, plot.exit.z - plot.z)).toBeLessThan(10);
    expect(localTo(house, plot.exit.x, plot.exit.z).z).toBeLessThan(0);
    layout.blockers.forEach((bl) => {
      expect(pointInsideBlocker(plot.exit.x, plot.exit.z, bl, 0.35)).toBe(false);
    });
    layout.interactables.forEach((t) => {
      const a = triggerAnchor(byId(PLACEMENTS, t.id));
      expect(Math.hypot(plot.exit.x - a.x, plot.exit.z - a.z)).toBeGreaterThan(t.radius + TRIGGER_HYSTERESIS);
    });
  });

  it('keeps every plot sign on the street side of its house', () => {
    Object.entries(LOTS).forEach(([plotId, houseId]) => {
      const sign = byId(PLACEMENTS, plotId === 'plot_home' ? 'sign_plot_home' : `sign_${plotId}`);
      const house = byId(PLACEMENTS, houseId);
      expect(sign, plotId).toBeTruthy();
      expect(localTo(house, sign.x, sign.z).z).toBeGreaterThan(house.footprint.d / 2);
    });
  });

  it('leaves every plot sign and the street-side home props where they stood by the street', () => {
    // Signs stay at the street (Q-029 done_when). Houses that had to step forward to make
    // room for a backyard plot must not drag their signs or the front-yard props onto the road.
    const streetSide = {
      sign_np_1: [-31.5, 22.32],
      sign_np_2: [-36.33, 13.1],
      sign_np_3: [-5.34, 8.88],
      sign_np_4: [-7.04, -2.06],
      sign_np_5: [3.37, -7.02],
      sign_np_6: [17.09, -6.59],
      sign_plot_home: [-22.02, 17.58],
      seed_box: [-13.64, 13.71],
      prop_garden_bench: [-21.21, 18.74],
      prop_birdhouse: [-12.66, 15.34],
      prop_rain_barrel: [-9.34, 21.62],
    };
    Object.entries(streetSide).forEach(([id, [x, z]]) => {
      const entry = byId(PLACEMENTS, id);
      expect(entry, id).toBeTruthy();
      expect([entry.x, entry.z], id).toEqual([x, z]);
    });
  });
});
