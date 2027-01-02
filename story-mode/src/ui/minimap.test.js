// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));

// The collapse choice is remembered (HUD declutter); start each test fresh.
beforeEach(() => { try { localStorage.removeItem('gos-minimap-collapsed'); } catch { /* no storage */ } });

import {
  buildMinimapSceneData,
  createMinimap,
  forageSpotMarkers,
  minimapToWorld,
  resolveMinimapViewport,
  worldToMinimap,
} from './minimap.js';

function stubCanvas() {
  const ctx = new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => {}), set: (target, key, value) => { target[key] = value; return true; } });
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = () => ctx;
  return () => { HTMLCanvasElement.prototype.getContext = original; };
}

describe('zone minimap data & projection', () => {
  it('builds roads, buildings, home plot, and stations for the Free Play Village', () => {
    const data = buildMinimapSceneData('village');
    expect(data).toBeTruthy();
    expect(data.zoneName).toBe('The Village');
    expect(data.roads.length).toBeGreaterThan(0);
    expect(data.buildings.length).toBeGreaterThan(0);
    expect(data.plots.some((p) => p.isHome)).toBe(true);
    expect(data.stations.length).toBeGreaterThanOrEqual(4);
  });

  it('builds roads and buildings for the Village and returns null for player_plot', () => {
    expect(buildMinimapSceneData('player_plot')).toBeNull();
    const data = buildMinimapSceneData('village');
    expect(data).toBeTruthy();
    expect(data.roads.length).toBeGreaterThan(0);
    expect(data.buildings.length).toBeGreaterThan(0);
    expect(data.exits.length).toBeGreaterThan(0);
  });

  it('centers a clamped local window on large zones and shows full bounds on small zones', () => {
    const small = resolveMinimapViewport({ minX: -9, maxX: 9, minZ: -9, maxZ: 9 }, { x: 4, z: 4 });
    expect(small.minX).toBe(-9);
    expect(small.maxX).toBe(9);

    const large = resolveMinimapViewport(
      { minX: -50, maxX: 41, minZ: -29, maxZ: 41 },
      { x: 0, z: 0 },
      { maxSpan: 52 },
    );
    expect(large.maxX - large.minX).toBe(52);
    expect(large.minX).toBeCloseTo(-26, 4);

    const pt = worldToMinimap(0, 0, large, 152, 8);
    expect(pt.x).toBeCloseTo(76, 1);
    expect(pt.y).toBeCloseTo(76, 1);
  });
});

describe('createMinimap HUD widget', () => {
  it('hides in player_plot, renders in walkable zones, toggles collapse, and opens World Map', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onOpenWorldMap = vi.fn();
    const minimap = createMinimap({ container: host, onOpenWorldMap });

    minimap.update({ zoneId: 'player_plot', playerState: { position: { x: 0, z: 0 }, facing: 0 } });
    expect(minimap.element.hidden).toBe(true);

    minimap.update({
      zoneId: 'village',
      zoneName: 'The Village',
      activeZone: {
        npcFigures: [
          { npcId: 'old_gus', getPosition: () => ({ x: -3, z: 4 }), getMarker: () => 'offer' },
        ],
      },
      playerState: { position: { x: 0, z: 2 }, facing: Math.PI },
    });
    expect(minimap.element.hidden).toBe(false);
    expect(minimap.getDebugState()).toMatchObject({
      visible: true,
      collapsed: false,
      zoneId: 'village',
      npcCount: 1,
    });

    minimap.element.querySelector('.hud-minimap__btn--toggle').click();
    expect(minimap.isCollapsed()).toBe(true);
    expect(minimap.element.classList.contains('is-collapsed')).toBe(true);

    minimap.element.querySelector('.hud-minimap__btn--map').click();
    expect(onOpenWorldMap).toHaveBeenCalledTimes(1);

    minimap.dispose();
    expect(host.querySelector('#hud-minimap')).toBeNull();
    host.remove();
  });
});

describe('minimap matches the zone (backlog: minimap inconsistencies)', () => {
  it('draws trees as trees and leaves gate posts out of the building list', () => {
    const data = buildMinimapSceneData('village');
    expect(data.buildings.some((building) => Math.hypot(building.x + 26.0, building.z - 1.5) < 0.2)).toBe(true);
    expect(data.trees).toEqual([]);
  });

  it('draws outer zone trees and bushes as green dots, and stalls as buildings', () => {
    expect(buildMinimapSceneData('forest_edge').trees).toHaveLength(8);
    expect(buildMinimapSceneData('riverside').trees).toHaveLength(3);
    expect(buildMinimapSceneData('riverside').buildings).toEqual([]);
    expect(buildMinimapSceneData('market_square').buildings.map((b) => b.id)).toContain('stall_seeds');
  });

  it('turns live forage spots into markers and drops spots with no position', () => {
    const markers = forageSpotMarkers([
      { id: 'a', position: { x: 1, z: 2 }, available: true },
      { id: 'b', position: { x: 3, z: 4 }, available: false },
      { id: 'c' },
    ]);
    expect(markers).toEqual([
      { id: 'a', x: 1, z: 2, available: true },
      { id: 'b', x: 3, z: 4, available: false },
    ]);
    expect(forageSpotMarkers(null)).toEqual([]);
  });

  it('shows the zone forage spots, an Exit key and no fixed compass badge', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const getForageSpots = vi.fn(() => [{ id: 'spot', position: { x: 2, z: 4 }, available: true }]);
    const minimap = createMinimap({ container: host, onOpenWorldMap: () => {}, getForageSpots });
    minimap.update({ zoneId: 'village', zoneName: 'The Village', activeZone: { npcFigures: [] }, playerState: { position: { x: 0, z: 0 }, facing: 0 } });
    expect(getForageSpots).toHaveBeenCalledWith('village');
    expect(minimap.getDebugState().forageCount).toBe(1);
    expect(minimap.element.querySelector('.hud-minimap__dot--exit')).not.toBeNull();
    expect(minimap.element.textContent).not.toMatch(/\bN\b/);
    minimap.dispose();
    host.remove();
  });
});

describe('minimap markers: station letters, home house, hover names', () => {
  it('gives each Village station a letter and a name, and flags the home plot', () => {
    const data = buildMinimapSceneData('village');
    const byKind = Object.fromEntries(data.stations.map((s) => [s.kind, s]));
    expect(byKind.open_shop).toMatchObject({ initial: 'S', name: 'Seed Stand' });
    expect(byKind.open_seeds).toMatchObject({ initial: 'B', name: 'Seed Box' });
    expect(byKind.open_tools).toMatchObject({ initial: 'T', name: 'Tool Shed' });
    expect(byKind.open_compost).toMatchObject({ initial: 'C', name: 'Compost Bin' });
    expect(data.plots.filter((p) => p.isHome)).toHaveLength(1);
    expect(data.exits.every((exit) => typeof exit.label === 'string' && exit.label.length > 0)).toBe(true);
    const cottage = buildMinimapSceneData('cottage_interior');
    expect(cottage.stations.every((s) => s.initial && s.name)).toBe(true);
  });

  it('shows a name tag when a mouse hovers a marker, never for touch', () => {
    const restore = stubCanvas();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onOpenWorldMap = vi.fn();
    const minimap = createMinimap({ container: host, onOpenWorldMap });
    try {
      minimap.update({ zoneId: 'village', zoneName: 'The Village', activeZone: { npcFigures: [] }, playerState: { position: { x: 0, z: 0 }, facing: 0 } });
      const wrap = minimap.element.querySelector('.hud-minimap__canvas-wrap');
      const tip = minimap.element.querySelector('.hud-minimap__tip');
      const canvas = minimap.element.querySelector('canvas');
      expect(tip.hidden).toBe(true);
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 152, height: 152, right: 152, bottom: 152 });
      // The player dot is drawn at the centre of the window around (0, 0).
      const move = (type, x, y) => {
        const event = new Event('pointermove', { bubbles: true });
        Object.assign(event, { pointerType: type, clientX: x, clientY: y });
        wrap.dispatchEvent(event);
      };
      move('mouse', 76, 76);
      expect(tip.hidden).toBe(false);
      expect(tip.textContent).toBe('You');
      expect(wrap.title).toBe('');
      move('touch', 76, 76);
      expect(tip.hidden).toBe(true);
      expect(wrap.title).toBe('Click a spot to walk there');
      move('mouse', 76, 76);
      wrap.dispatchEvent(new Event('pointerleave'));
      expect(tip.hidden).toBe(true);
    } finally {
      minimap.dispose();
      host.remove();
      restore();
    }
  });
});

describe('click the minimap to walk there', () => {
  it('turns a canvas point back into the world point it was drawn from', () => {
    const viewport = resolveMinimapViewport({ minX: -50, maxX: 41, minZ: -29, maxZ: 41 }, { x: 30, z: -20 });
    const pixel = worldToMinimap(22.5, -11, viewport, 152, 9);
    const world = minimapToWorld(pixel.x, pixel.y, viewport, 152, 9);
    expect(world.x).toBeCloseTo(22.5, 6);
    expect(world.z).toBeCloseTo(-11, 6);
  });

  function mount() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onNavigate = vi.fn();
    const onOpenWorldMap = vi.fn();
    const minimap = createMinimap({ container: host, onNavigate, onOpenWorldMap });
    minimap.update({ zoneId: 'village', zoneName: 'The Village', activeZone: { npcFigures: [] }, playerState: { position: { x: 0, z: 0 }, facing: 0 } });
    const canvas = minimap.element.querySelector('canvas');
    // Drawn at 76 CSS px, half the canvas size, and away from the page corner.
    canvas.getBoundingClientRect = () => ({ left: 100, top: 200, width: 76, height: 76, right: 176, bottom: 276 });
    const click = (x, y) => canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    return { minimap, onNavigate, onOpenWorldMap, click, done() { minimap.dispose(); host.remove(); } };
  }

  it('reports the clicked world spot and leaves the World Map shut', () => {
    const map = mount();
    try {
      map.click(138, 238);
      expect(map.onNavigate).toHaveBeenCalledTimes(1);
      expect(map.onNavigate.mock.calls[0][0].x).toBeCloseTo(0, 4);
      expect(map.onNavigate.mock.calls[0][0].z).toBeCloseTo(0, 4);
      map.click(155, 238);
      expect(map.onNavigate.mock.calls[1][0].x).toBeGreaterThan(5);
      expect(map.onNavigate.mock.calls[1][0].z).toBeCloseTo(0, 4);
      expect(map.onOpenWorldMap).not.toHaveBeenCalled();
    } finally { map.done(); }
  });

  it('keeps a click on the map rim inside the drawn world', () => {
    const map = mount();
    try {
      map.click(100, 200);
      const spot = map.onNavigate.mock.calls[0][0];
      expect(spot.x).toBeCloseTo(-26, 4);
      expect(spot.z).toBeCloseTo(-26, 4);
    } finally { map.done(); }
  });

  it('opens the World Map from a button that says Map', () => {
    const map = mount();
    try {
      const button = map.minimap.element.querySelector('.hud-minimap__btn--map');
      expect(button.textContent).toBe('Map');
      button.click();
      expect(map.onOpenWorldMap).toHaveBeenCalledTimes(1);
      expect(map.onNavigate).not.toHaveBeenCalled();
    } finally { map.done(); }
  });

  it('snaps a click on a named marker to that marker', () => {
    const restore = stubCanvas();
    const map = mount();
    try {
      const shed = buildMinimapSceneData('village').stations.find((s) => s.kind === 'open_tools');
      const viewport = resolveMinimapViewport(buildMinimapSceneData('village').bounds, { x: 0, z: 0 });
      const pixel = worldToMinimap(shed.x, shed.z, viewport, 152, 9);
      map.click(100 + (pixel.x + 3) / 2, 200 + pixel.y / 2);
      expect(map.onNavigate).toHaveBeenCalledWith({ x: shed.x, z: shed.z });
    } finally { map.done(); restore(); }
  });
});

describe('minimap walk wiring', () => {
  const binder = readFileSync(resolve(__dirname, 'ui-binder.js'), 'utf8');
  it('routes minimap clicks through the walk code, guarded like any other walk', () => {
    expect(binder).toMatch(/onNavigate: \(point\) => walkToMinimapPoint\(point\)/);
    const body = binder.slice(binder.indexOf('function walkToMinimapPoint'), binder.indexOf('function walkToInteractable'));
    expect(body).toMatch(/if \(!canMovePlayer\(\)\) return/);
    expect(body).toMatch(/toChunkWorld/);
  });
});
