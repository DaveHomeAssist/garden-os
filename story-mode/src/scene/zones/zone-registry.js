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
import { ResourceTracker } from '../resource-tracker.js';
import { Actions } from '../../game/store.js';
import { adaptZoneAsChunk } from '../world/chunk-adapter.js';
import { getSeamlessChunks, isSeamlessEnabled, resolveSeamlessStart, toChunkWorld } from '../world/world-streamer.js';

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
 * Seamless walking (?seamless=1): what the Village needs to host chunks. Each
 * chunk is built with its zone's own factory and its own ResourceTracker, then
 * adapted (chunk-adapter.js). A walk across a seam dispatches the same
 * ZONE_CHANGED + ZONE_VISITED the fade does, flagged seamless, so the store,
 * quests, audio and the save see an ordinary zone change and the player stays put.
 */
export function createSeamlessWorldOptions({
  store = null,
  canEnter = () => true,
  factories = ZONE_FACTORIES,
  worldMap = WORLD_MAP,
} = {}) {
  return {
    chunks: getSeamlessChunks(worldMap),
    canEnter,
    buildChunk(zoneId, slot) {
      const factory = factories[zoneId];
      if (!factory) throw new Error(`no zone factory for chunk ${zoneId}`);
      const tracker = new ResourceTracker();
      let instance;
      try {
        instance = factory(store, tracker);
      } catch (error) {
        tracker.disposeAll();
        throw error;
      }
      return adaptZoneAsChunk(instance, { zoneId, offset: slot.offset, seamPeers: [slot.seam.from], tracker });
    },
    onCrossing({ from, to, position }) {
      store?.dispatch?.({
        type: Actions.ZONE_CHANGED,
        payload: { fromZone: from, toZone: to, spawnPoint: { x: position.x, y: 0, z: position.z }, seamless: true },
      });
      store?.dispatch?.({ type: Actions.ZONE_VISITED, payload: { zoneId: to } });
    },
  };
}

/**
 * Seamless only: travel into a chunk zone from anywhere but the Village lands
 * in the Village, standing at the same spot inside the streamed chunk, so there
 * is one Meadow, not a second toy copy. Returns null to travel as before.
 */
export function seamlessTravelRedirect(zoneId, spawnPoint, fromZone, worldMap = WORLD_MAP) {
  if (fromZone === VILLAGE_ZONE_ID) return null;
  const chunk = getSeamlessChunks(worldMap).find((c) => c.zoneId === zoneId);
  if (!chunk) return null;
  const local = spawnPoint ?? worldMap?.zones?.[zoneId]?.spawnPoint ?? { x: 0, z: 0 };
  const world = toChunkWorld({ x: local.x ?? 0, y: 0, z: local.z ?? 0 }, chunk.offset);
  return { zoneId: VILLAGE_ZONE_ID, spawnPoint: { ...world, ...(Number.isFinite(local.facing) ? { facing: local.facing } : {}) } };
}

/**
 * The Village is the town. Every save registers it: the Neighborhood street
 * now lives here, so story travel and Free Play both need the scene.
 * Returns true when registered.
 */
export function registerVillageZone(zoneManager, { store = null, options = {}, seamless = isSeamlessEnabled() } = {}) {
  if (!zoneManager) return false;
  zoneManager.registerZone(VILLAGE_ZONE_ID, () => createVillageScene({
    renderer: zoneManager.renderer,
    profile: store?.getState?.()?.campaign?.playerProfile ?? null,
    store,
    world: seamless ? createSeamlessWorldOptions({
      store,
      canEnter: (zoneId) => zoneManager.canEnterZone?.(zoneId)?.allowed !== false,
    }) : null,
    ...options,
  }));
  if (seamless) {
    const chunkZones = new Set(getSeamlessChunks().map((c) => c.zoneId));
    // The seam replaces the Village's walk-in exits to streamed zones.
    zoneManager.setExitFilter?.((fromZone, exit) => !(fromZone === VILLAGE_ZONE_ID && chunkZones.has(exit.toZone)));
    zoneManager.setTravelRedirect?.(seamlessTravelRedirect);
  }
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

export { WORLD_MAP, ZONE_FACTORIES, isSeamlessEnabled, resolveSeamlessStart };
