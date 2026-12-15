// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import WORLD_MAP from 'specs/WORLD_MAP.json';
import { createWorldMapGraph, WORLD_MAP_LAYOUT, zoneStatus } from './world-map-graph.js';
import {
  buildWorldMapModel,
  createWorldMapPanel,
  describeZoneArrival,
  HUB_NOTES,
} from './world-map.js';

function state(currentZone = 'player_plot', visitedZones = ['player_plot']) {
  return { campaign: { worldState: { currentZone, visitedZones }, reputation: {}, skills: {}, questLog: {} } };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('visual world map', () => {
  it('lays out every WORLD_MAP zone at a fixed screen position', () => {
    Object.keys(WORLD_MAP.zones).forEach((zoneId) => {
      expect(WORLD_MAP_LAYOUT[zoneId], zoneId).toBeTruthy();
    });
  });

  it('puts Your Garden below the Market, with the Meadow east of the Forest', () => {
    expect(WORLD_MAP_LAYOUT.player_plot.y).toBeGreaterThan(WORLD_MAP_LAYOUT.market_square.y);
    expect(WORLD_MAP_LAYOUT.meadow.x).toBeGreaterThan(WORLD_MAP_LAYOUT.forest_edge.x);
  });

  it('draws one node per zone and one line per path', () => {
    const model = buildWorldMapModel(state());
    const graph = createWorldMapGraph(model);
    expect(graph.querySelectorAll('[data-map-node]').length).toBe(model.zones.length);
    expect(graph.querySelectorAll('[data-edge]').length).toBe(model.connections.length);
    expect(model.connections.some((link) => link.from === 'village' || link.to === 'village')).toBe(true);
    expect(graph.querySelector('[data-map-node="player_plot"]').dataset.status).toBe('current');
    expect(graph.getAttribute('aria-label')).toMatch(/Your Garden/);
  });

  it('only open, non-current zones are travel buttons', () => {
    const onSelect = vi.fn();
    const model = buildWorldMapModel(state('player_plot', ['player_plot', 'village']));
    const graph = createWorldMapGraph(model, { interactive: true, onSelect });
    document.body.appendChild(graph);
    const buttons = [...graph.querySelectorAll('[role="button"]')].map((node) => node.dataset.mapNode);
    model.zones.forEach((zone) => {
      expect(buttons.includes(zone.id), zone.id).toBe(zoneStatus(zone) === 'visited');
    });
    graph.querySelector('[data-map-node="village"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith('village');
    graph.querySelector('[data-map-node="riverside"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('a locked node in the sheet never travels', () => {
    const onTravel = vi.fn();
    const panel = createWorldMapPanel(buildWorldMapModel(state('player_plot', ['player_plot', 'village'])), onTravel);
    document.body.appendChild(panel);
    panel.querySelector('[data-map-node="riverside"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTravel).not.toHaveBeenCalled();
    panel.querySelector('[data-map-node="village"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTravel).toHaveBeenCalledTimes(1);
    expect(onTravel).toHaveBeenCalledWith('village');
  });
});

describe('Neighborhood vs Village', () => {
  it('Story and Free Play both show the Village, linked to Your Garden', () => {
    const story = buildWorldMapModel(state());
    expect(story.zones.some((zone) => zone.id === 'village')).toBe(true);
    expect(story.zones.find((zone) => zone.id === 'player_plot').connectionCount).toBe(1);
    const free = buildWorldMapModel(state(), {}, WORLD_MAP, { includeVillage: true });
    const village = free.zones.find((zone) => zone.id === 'village');
    expect(village).toMatchObject({ name: 'The Village', allowed: true, hub: true });
    expect(village.mapPosition).toEqual(WORLD_MAP.zones.village.mapPosition);
    expect(free.connections).toContainEqual(expect.objectContaining({ from: 'player_plot', to: 'village' }));
    const graph = createWorldMapGraph(free);
    const node = graph.querySelector('[data-map-node="village"]');
    expect(node.getAttribute('transform')).toBe(`translate(${village.mapPosition.x} ${village.mapPosition.y})`);
    expect(node.classList.contains('is-hub')).toBe(true);
  });

  it('says what is at each hub on the map card', () => {
    const model = buildWorldMapModel(state(), {}, WORLD_MAP, { includeVillage: true });
    const village = model.zones.find((zone) => zone.id === 'village');
    expect(village.role).toBe(HUB_NOTES.village.summary);
    const panel = createWorldMapPanel(model, () => {});
    expect(panel.querySelector('[data-zone-card="village"] .world-map__role').textContent).toMatch(/seed stand/i);
    expect(panel.querySelector('[data-zone-card="village"] .world-map__role').textContent).toMatch(/Gus/);
  });

  it('never tells players the two places are kept apart (one-world plan, Dec 6)', () => {
    const lines = [
      ...Object.values(HUB_NOTES).map((note) => note.summary),
      describeZoneArrival('village', 'The Village'),
      describeZoneArrival('village', 'The Village'),
    ];
    lines.forEach((line) => expect(line).not.toMatch(/story|free play|separate|only in/i));
  });

  it('arrival toasts say what is at a hub, plain zones keep the short form', () => {
    expect(describeZoneArrival('village', 'The Village')).toMatch(/^Entered The Village\. Seed stand/);
    expect(describeZoneArrival('village', 'The Village')).toMatch(/Gus/);
    expect(describeZoneArrival('meadow', 'Sun-drenched Meadow')).toBe('Entered Sun-drenched Meadow.');
  });

  it('ui-binder shows the Village on the map only when a Free Play village session exists', () => {
    const binder = readFileSync(resolve(__dirname, 'ui-binder.js'), 'utf8');
    expect(binder).toMatch(/includeVillage: Boolean\(villageSession\)/);
    expect(binder).toMatch(/describeZoneArrival\(zoneId/);
  });
});

describe('pause screen map', () => {
  it('index.html has the map preview at the top of the pause menu', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    const pause = html.slice(html.indexOf('id="pause-menu"'));
    const preview = pause.indexOf('id="pause-world-map"');
    const session = pause.indexOf('>Session<');
    expect(preview).toBeGreaterThan(-1);
    expect(preview).toBeLessThan(session);
  });

  it('the pause controller renders it on every open', () => {
    const binder = readFileSync(resolve(__dirname, 'ui-binder.js'), 'utf8');
    expect(binder).toMatch(/onOpen: renderPauseWorldMap/);
    const controller = readFileSync(resolve(__dirname, 'pause-controller.js'), 'utf8');
    expect(controller).toMatch(/onOpen\(\)/);
  });
});

describe('data-driven layout (one-world plan: the Village can be the centre)', () => {
  it('a zone mapPosition from the world map data beats the default table', () => {
    const worldMap = {
      ...WORLD_MAP,
      zones: { ...WORLD_MAP.zones, village: { id: 'village', name: 'The Village', biome: 'town', hub: true, mapPosition: { x: 200, y: 148 } } },
      connections: [...WORLD_MAP.connections, { from: 'village', to: 'meadow', bidirectional: true }],
    };
    const model = buildWorldMapModel(state('village', ['village']), {}, worldMap, { includeVillage: true });
    expect(model.zones.filter((zone) => zone.id === 'village')).toHaveLength(1);
    const graph = createWorldMapGraph(model);
    const node = graph.querySelector('[data-map-node="village"]');
    expect(node.getAttribute('transform')).toBe('translate(200 148)');
    expect(node.classList.contains('is-hub')).toBe(true);
    expect(graph.querySelector('[data-edge="meadow|village"]')).not.toBeNull();
  });

  it('a layout passed in the model overrides the default table', () => {
    const model = buildWorldMapModel(state(), {}, WORLD_MAP, { layout: { meadow: { x: 10, y: 20 } } });
    const graph = createWorldMapGraph(model);
    expect(graph.querySelector('[data-map-node="meadow"]').getAttribute('transform')).toBe('translate(10 20)');
    expect(graph.querySelector('[data-map-node="player_plot"]').getAttribute('transform')).toBe(`translate(${WORLD_MAP_LAYOUT.player_plot.x} ${WORLD_MAP_LAYOUT.player_plot.y})`);
  });
});

describe('Your Cottage on the world map', () => {
  it('shows the cottage beside the garden: "you are here" inside, never a fast-travel stop', () => {
    const outside = buildWorldMapModel(state('player_plot', ['player_plot', 'cottage_interior']));
    const cottage = outside.zones.find((zone) => zone.id === 'cottage_interior');
    expect(cottage).toMatchObject({ name: 'Your Cottage', interior: true, allowed: true, visited: true, current: false });
    expect(cottage.mapPosition).toEqual({ x: 200, y: 174 });
    expect(outside.connections).toContainEqual(expect.objectContaining({ from: 'player_plot', to: 'cottage_interior' }));
    // Path counts on real zones are unchanged.
    expect(outside.zones.find((zone) => zone.id === 'player_plot').connectionCount).toBe(1);
    // WORLD_MAP itself is not touched.
    expect(WORLD_MAP.zones.cottage_interior).toBeUndefined();

    const onTravel = vi.fn();
    const panel = createWorldMapPanel(outside, onTravel);
    document.body.appendChild(panel);
    const button = panel.querySelector('[data-zone-card="cottage_interior"] button');
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Through your garden');
    panel.querySelector('[data-map-node="cottage_interior"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTravel).not.toHaveBeenCalled();

    const inside = buildWorldMapModel(state('cottage_interior', ['player_plot', 'cottage_interior']));
    expect(inside.zones.find((zone) => zone.id === 'cottage_interior').current).toBe(true);
    const graph = createWorldMapGraph(inside);
    expect(graph.querySelector('[data-map-node="cottage_interior"]').getAttribute('data-status')).toBe('current');
  });
});
