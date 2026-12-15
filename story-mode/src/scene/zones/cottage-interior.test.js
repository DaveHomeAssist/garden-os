import { describe, expect, it, vi } from 'vitest';
import WORLD_MAP from 'specs/WORLD_MAP.json';

import { createGameState } from '../../game/state.js';
import {
  COTTAGE_BLOCKERS,
  COTTAGE_BOUNDS,
  COTTAGE_OUTSIDE_DOOR,
  COTTAGE_SEASON_AMBIANCE,
  COTTAGE_SPAWN,
  COTTAGE_STATIONS,
  COTTAGE_ZONE_ID,
  createCottageInterior,
} from './cottage-interior.js';
import { registerAllZones } from './zone-registry.js';
import { getZoneMovementBlockers, getZoneMovementBounds, ZONE_NAMES } from '../../ui/zone-travel.js';
import { buildMinimapSceneData } from '../../ui/minimap.js';
import { buildObjectiveText } from '../../ui/plain-text.js';

function stubTracker() {
  return { track() {}, trackObject() {}, disposeObject() {} };
}

function insideRect(x, z, rect) {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

describe('playable V1 Cottage Interior', () => {
  it('places every station and spawn point inside room bounds and clear of furniture blockers', () => {
    expect(insideRect(COTTAGE_SPAWN.x, COTTAGE_SPAWN.z, COTTAGE_BOUNDS)).toBe(true);
    COTTAGE_BLOCKERS.forEach((blocker) => {
      expect(insideRect(COTTAGE_SPAWN.x, COTTAGE_SPAWN.z, blocker)).toBe(false);
    });

    COTTAGE_STATIONS.forEach((station) => {
      expect(insideRect(station.position.x, station.position.z, COTTAGE_BOUNDS)).toBe(true);
      COTTAGE_BLOCKERS.forEach((blocker) => {
        expect(insideRect(station.position.x, station.position.z, blocker)).toBe(false);
      });
    });

    const yard = WORLD_MAP.zones.player_plot;
    expect(insideRect(COTTAGE_OUTSIDE_DOOR.x, COTTAGE_OUTSIDE_DOOR.z, yard.bounds)).toBe(true);
    yard.blockers.forEach((blocker) => {
      expect(insideRect(COTTAGE_OUTSIDE_DOOR.x, COTTAGE_OUTSIDE_DOOR.z, blocker)).toBe(false);
    });
  });

  it('builds the 3D interior with follow camera, indoor Calvin petting, and all six stations', () => {
    const state = createGameState();
    state.campaign.keepsakes = [{ id: 'the_photo' }, { id: 'moms_trowel' }];
    const zone = createCottageInterior({ getState: () => state }, stubTracker());

    expect(zone.zoneId).toBe(COTTAGE_ZONE_ID);
    expect(zone.interactables.map((s) => s.kind)).toEqual(expect.arrayContaining([
      'crafting', 'keepsakes', 'calvin', 'journal', 'profile', 'exit',
    ]));

    const beforeCam = zone.camera.position.clone();
    zone.setPlayerPosition({ x: -2.8, z: -1.8 });
    for (let i = 0; i < 30; i += 1) zone.update(0.05);
    expect(zone.camera.position.x).toBeLessThan(beforeCam.x - 1.0);

    expect(zone.getCalvinState().petting).toBe(false);
    expect(zone.petCalvin()).toBe(true);
    expect(zone.getCalvinState().petting).toBe(true);
    zone.setSeason('winter');
    zone.dispose();
  });

  it('wires zone registry, travel bounds/blockers, minimap floorplan, and objective copy', () => {
    const registered = [];
    const fakeManager = {
      registerZone: vi.fn((id) => registered.push(id)),
      addZoneExit: vi.fn(),
    };
    registerAllZones(fakeManager, { getState: () => createGameState() }, stubTracker());
    expect(registered).toContain(COTTAGE_ZONE_ID);

    expect(ZONE_NAMES[COTTAGE_ZONE_ID]).toBe('Your Cottage');
    expect(getZoneMovementBounds(COTTAGE_ZONE_ID)).toEqual(COTTAGE_BOUNDS);
    expect(getZoneMovementBlockers(COTTAGE_ZONE_ID).length).toBe(COTTAGE_BLOCKERS.length);

    const mapData = buildMinimapSceneData(COTTAGE_ZONE_ID);
    expect(mapData.zoneName).toBe('Your Cottage');
    expect(mapData.stations.length).toBe(5);
    expect(mapData.exits.length).toBe(1);

    expect(buildObjectiveText({ zoneId: COTTAGE_ZONE_ID })).toContain('Inside your cottage');
  });
});

describe('cottage ambiance follows the season', () => {
  it('varies the hearth, sun and window sky by season, with spring as the original look', () => {
    const state = createGameState();
    const zone = createCottageInterior({ getState: () => state }, stubTracker());
    const read = (season) => { zone.setSeason(season); return zone.getAmbiance(); };
    const spring = read('spring');
    const summer = read('summer');
    const fall = read('fall');
    const winter = read('winter');
    expect(spring.hearth).toBe(1.35);
    expect(spring.sun).toBeCloseTo(0.95, 5);
    expect(summer.hearth).toBeLessThan(spring.hearth);
    expect(fall.hearth).toBeGreaterThan(spring.hearth);
    expect(winter.hearth).toBeGreaterThan(fall.hearth);
    expect(summer.sun).toBeGreaterThan(winter.sun);
    expect(new Set([spring.sky, summer.sky, fall.sky, winter.sky]).size).toBe(4);
    expect(new Set([spring.sunColor, summer.sunColor, fall.sunColor, winter.sunColor]).size).toBe(4);
    zone.update(0.05);
    expect(Math.abs(zone.getAmbiance().hearthNow - winter.hearth)).toBeLessThan(0.3); // flicker rides on the base
    expect(Object.keys(COTTAGE_SEASON_AMBIANCE)).toEqual(['spring', 'summer', 'fall', 'winter']);
    zone.dispose();
  });
});
