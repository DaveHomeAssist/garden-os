/**
 * One save format (schema v12).
 *
 * On disk, a slot is an envelope: version, mode, chapter, season, zone, pose,
 * and the garden (campaign + season). In memory the game still uses the
 * campaign and season objects. Legacy saves are the campaign object itself
 * (schema v11 and earlier) plus a separate season key.
 *
 * `neighborhood` is the old name for the Village wherever a world-map zone id
 * is stored on the campaign. Quest-site ids stay as they are until those
 * sites move.
 */

import { townStreetToVillage } from '../scene/town-street.js';
import { getVillageLayout, pointInsideBlocker } from '../scene/village/village-layout.js';

export const SAVE_FORMAT_VERSION = 12;

export const LEGACY_ZONE_ALIAS = Object.freeze({ neighborhood: 'village' });

function walkableVillagePoint(position) {
  const layout = getVillageLayout();
  const { bounds, blockers, spawn } = layout;
  const clear = (point) => point.x > bounds.minX + 0.5 && point.x < bounds.maxX - 0.5
    && point.z > bounds.minZ + 0.5 && point.z < bounds.maxZ - 0.5
    && !blockers.some((blocker) => pointInsideBlocker(point.x, point.z, blocker, 0.35));
  const start = Number.isFinite(position?.x) && Number.isFinite(position?.z)
    ? position
    : { x: spawn.x, z: spawn.z };
  if (clear(start)) return { x: start.x, y: position?.y ?? 0, z: start.z };
  for (let radius = 0.5; radius <= 4; radius += 0.5) {
    for (let step = 0; step < 8; step += 1) {
      const angle = (step / 8) * Math.PI * 2;
      const candidate = { x: start.x + Math.cos(angle) * radius, z: start.z + Math.sin(angle) * radius };
      if (clear(candidate)) return { x: candidate.x, y: position?.y ?? 0, z: candidate.z };
    }
  }
  return { x: spawn.x, y: 0, z: spawn.z };
}

export function readStoredZone(zoneId) {
  if (typeof zoneId !== 'string') return zoneId;
  return LEGACY_ZONE_ALIAS[zoneId] ?? zoneId;
}

export function saveModeOf(campaign) {
  if (campaign?.mode === 'sandbox' || campaign?.sandbox === true) return 'sandbox';
  return 'story';
}

function aliasForageState(forage) {
  if (!forage || typeof forage !== 'object') return forage;
  const history = {};
  Object.entries(forage.history ?? {}).forEach(([id, entry]) => {
    history[id] = entry && typeof entry === 'object'
      ? { ...entry, zoneId: readStoredZone(entry.zoneId) }
      : entry;
  });
  return { ...forage, cooldowns: { ...(forage.cooldowns ?? {}) }, history };
}

/** Copy world-state zone ids through the neighborhood → village alias. */
export function aliasStoredZones(worldState) {
  if (!worldState || typeof worldState !== 'object') return worldState;
  const visited = Array.isArray(worldState.visitedZones)
    ? [...new Set(worldState.visitedZones.map(readStoredZone))]
    : worldState.visitedZones;
  const stoodOnTheOldStreet = worldState.currentZone === 'neighborhood';
  return {
    ...worldState,
    currentZone: readStoredZone(worldState.currentZone ?? 'player_plot'),
    visitedZones: visited,
    forageState: aliasForageState(worldState.forageState),
    ...(stoodOnTheOldStreet ? {
      lastSpawnPoint: walkableVillagePoint(townStreetToVillage(worldState.lastSpawnPoint ?? { x: 0, y: 0, z: 0 })),
    } : {}),
  };
}

export function isSaveEnvelope(value) {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && value.version === SAVE_FORMAT_VERSION
    && (value.mode === 'story' || value.mode === 'sandbox')
    && value.garden
    && typeof value.garden.campaign === 'object'
    && !Array.isArray(value.garden.campaign);
}

/** Legacy campaign objects, or the campaign inside an envelope. */
export function campaignFromStored(raw) {
  if (isSaveEnvelope(raw)) return raw.garden.campaign;
  return raw;
}

export function seasonFromStored(raw) {
  if (isSaveEnvelope(raw)) return raw.garden.season ?? null;
  return null;
}

export function villagePoseOf(campaign) {
  const village = campaign?.village;
  const position = Array.isArray(village?.position) ? [...village.position] : null;
  return {
    position,
    facingY: Number.isFinite(village?.facingY) ? village.facingY : 0,
    insidePlot: village?.insidePlot === true,
    spawn: campaign?.worldState?.lastSpawnPoint ?? null,
  };
}

export function buildSaveEnvelope(campaign, season = null) {
  const mode = saveModeOf(campaign);
  const worldState = aliasStoredZones(campaign.worldState);
  const storedCampaign = {
    ...campaign,
    version: SAVE_FORMAT_VERSION,
    mode,
    sandbox: mode === 'sandbox',
    worldState,
  };
  return {
    version: SAVE_FORMAT_VERSION,
    mode,
    chapter: storedCampaign.currentChapter,
    season: storedCampaign.currentSeason,
    zone: worldState?.currentZone ?? 'player_plot',
    pose: villagePoseOf(storedCampaign),
    garden: {
      campaign: storedCampaign,
      season: season ?? null,
    },
  };
}
