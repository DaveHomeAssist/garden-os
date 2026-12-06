// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The collapse choice is remembered (HUD declutter); start each test fresh.
beforeEach(() => { try { localStorage.removeItem('gos-minimap-collapsed'); } catch { /* no storage */ } });

import {
  buildMinimapSceneData,
  createMinimap,
  forageSpotMarkers,
  resolveMinimapViewport,
  worldToMinimap,
} from './minimap.js';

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
