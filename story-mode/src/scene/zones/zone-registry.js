import { createPlayerPlot } from './player-plot.js';
import { createMarketSquare } from './market-square.js';
import { createMeadow } from './meadow.js';
import { createForestEdge } from './forest-edge.js';
import { createRiverside } from './riverside.js';
import { createGreenhouse } from './greenhouse.js';
import { createFestivalGrounds } from './festival-grounds.js';
import { COTTAGE_ZONE_ID, createCottageInterior } from './cottage-interior.js';
import { WORLD_MAP, getZoneExitPoints } from './world-zone-contract.js';
import { createVillageScene } from '../village/village-scene.js';
import { VILLAGE_ZONE_ID } from '../village/village-layout.js';

const ZONE_FACTORIES = {
  player_plot: createPlayerPlot,
  market_square: createMarketSquare,
  meadow: createMeadow,
  forest_edge: createForestEdge,
  riverside: createRiverside,
  greenhouse: createGreenhouse,
  festival_grounds: createFestivalGrounds,
};

// `tracker` is the fallback for callers that build a zone without the manager
// (tests, the dev labs). Through the ZoneManager every zone gets its own tracker.
export function registerAllZones(zoneManager, store, tracker) {
  const zones = WORLD_MAP.zones;

  Object.keys(zones).forEach((zoneId) => {
    const factory = ZONE_FACTORIES[zoneId];
    if (!factory) return;

    zoneManager.registerZone(zoneId, (context) => factory(store, context?.tracker ?? tracker));

    getZoneExitPoints(zoneId, WORLD_MAP).forEach((exit) => {
      zoneManager.addZoneExit(
        zoneId,
        exit.triggerBounds,
        exit.destination,
        exit.spawnPoint ?? null,
      );
    });
  });

  zoneManager.registerZone(COTTAGE_ZONE_ID, (context) => createCottageInterior(store, context?.tracker ?? tracker));
}

/**
 * The Village is the town. Every save registers it: the Neighborhood street
 * now lives here, so story travel and Free Play both need the scene.
 * Returns true when registered.
 */
export function registerVillageZone(zoneManager, { store = null, options = {} } = {}) {
  if (!zoneManager) return false;
  zoneManager.registerZone(VILLAGE_ZONE_ID, () => createVillageScene({
    renderer: zoneManager.renderer,
    profile: store?.getState?.()?.campaign?.playerProfile ?? null,
    store,
    ...options,
  }));
  if (typeof zoneManager.addZoneExit === 'function') {
    getZoneExitPoints(VILLAGE_ZONE_ID).forEach((exit) => {
      zoneManager.addZoneExit(
        VILLAGE_ZONE_ID,
        exit.triggerBounds,
        exit.destination,
        exit.spawnPoint ?? null,
      );
    });
  }
  return true;
}

export { WORLD_MAP, ZONE_FACTORIES };
