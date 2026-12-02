/**
 * Free Play village residents.
 *
 * The seven neighbours stand in the village. Six of them tend the reserved
 * plots. A plotSnapshots entry with source "player" replaces that NPC gardener
 * later (async visits) without changing the plot layout.
 */
import { getNPC } from '../../data/npcs.js';
import { cropData } from '../../data/loader.js';
import { getVillageLayout, pointInsideBlocker } from '../../scene/village/village-layout.js';
import { normalizePlotSnapshots } from '../freeplay-progress.js';

export const PLOT_GARDENER_IDS = Object.freeze({
  np_1: 'neighbor_pat',
  np_2: 'neighbor_sam',
  np_3: 'neighbor_jo',
  np_4: 'neighbor_robin',
  np_5: 'maya',
  np_6: 'lila',
});

export const VILLAGE_ROAMER_ID = 'old_gus';

export const VILLAGE_RESIDENT_IDS = Object.freeze([
  ...Object.values(PLOT_GARDENER_IDS),
  VILLAGE_ROAMER_ID,
]);

const CROP_IDS = Object.keys(cropData.crops);

function hashString(value) {
  let hash = 2166136261;
  const text = String(value ?? '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function cropName(cropId) {
  return cropData.crops[cropId]?.name ?? cropId;
}

function insideBounds(layout, x, z, margin = 0.8) {
  const { bounds } = layout;
  return x >= bounds.minX + margin && x <= bounds.maxX - margin
    && z >= bounds.minZ + margin && z <= bounds.maxZ - margin;
}

function blocked(layout, x, z) {
  return layout.blockers.some((blocker) => pointInsideBlocker(x, z, blocker, 0.35));
}

function walkable(layout, x, z) {
  return insideBounds(layout, x, z) && !blocked(layout, x, z);
}

function standBeyondExit(layout, anchor, exit) {
  const dx = exit.x - anchor.x;
  const dz = exit.z - anchor.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  for (const extra of [1.8, 1.2, 0.6, 0]) {
    const x = exit.x + ux * extra;
    const z = exit.z + uz * extra;
    if (!walkable(layout, x, z)) continue;
    const side = { x: x - uz * 0.7, z: z + ux * 0.7 };
    const wander = walkable(layout, side.x, side.z) ? [{ x: side.x, z: side.z }] : [];
    return { x, z, wander };
  }
  return { x: exit.x, z: exit.z, wander: [] };
}

function clearOfTriggers(layout, x, z, radius = 1.15) {
  return layout.interactables.every((item) => {
    const gap = Math.hypot(x - item.position.x, z - item.position.z);
    if (gap <= item.radius + radius + 0.6) return false;
    // The village restore test walks in along +x at the trigger's z.
    const onWalk = Math.abs(z - item.position.z) <= radius + 0.4
      && x >= item.position.x - 0.5
      && x <= item.position.x + item.radius + 3.5;
    return !onWalk;
  });
}

function standNear(layout, origin) {
  for (const distance of [4.2, 5.4, 6.6, 3.2]) {
    for (let step = 0; step < 8; step += 1) {
      const angle = (Math.PI / 4) + step * (Math.PI / 4);
      const x = origin.x + Math.cos(angle) * distance;
      const z = origin.z + Math.sin(angle) * distance;
      if (!walkable(layout, x, z) || !clearOfTriggers(layout, x, z)) continue;
      const wanderPoint = { x: x + Math.cos(angle + Math.PI / 2) * 0.6, z: z + Math.sin(angle + Math.PI / 2) * 0.6 };
      const wander = walkable(layout, wanderPoint.x, wanderPoint.z) && clearOfTriggers(layout, wanderPoint.x, wanderPoint.z)
        ? [wanderPoint]
        : [];
      return { x, z, wander };
    }
  }
  return { x: origin.x, z: origin.z, wander: [] };
}

function npcGarden(npcId, season, seasonIndex) {
  const beds = [];
  const seen = new Set();
  for (let i = 0; i < 4 && beds.length < 4; i += 1) {
    const cropId = CROP_IDS[hashString(`${npcId}|${season}|${seasonIndex}|${i}`) % CROP_IDS.length];
    if (seen.has(cropId)) continue;
    seen.add(cropId);
    beds.push({ cropId, name: cropName(cropId) });
  }
  const score = 48 + (hashString(`${npcId}|${season}|score|${seasonIndex}`) % 40);
  return { beds, score };
}

function contextOf(context = {}) {
  return {
    season: context.season ?? 'spring',
    seasonIndex: Number.isInteger(context.seasonIndex) ? context.seasonIndex : 0,
    snapshots: normalizePlotSnapshots(context.snapshots ?? context.plotSnapshots),
  };
}

export function resolvePlotSnapshot(plotId, context = {}) {
  const { season, seasonIndex, snapshots } = contextOf(context);
  const player = snapshots[plotId];
  if (player) {
    return {
      source: 'player',
      npcId: null,
      displayName: player.displayName,
      season: player.season ?? season,
      beds: player.beds,
      score: player.score,
      note: player.note,
    };
  }
  const npcId = PLOT_GARDENER_IDS[plotId] ?? null;
  const npc = npcId ? getNPC(npcId) : null;
  const garden = npcGarden(npcId ?? plotId, season, seasonIndex);
  const name = npc?.name ?? 'A neighbour';
  return {
    source: 'npc',
    npcId,
    displayName: name,
    season,
    beds: garden.beds,
    score: garden.score,
    note: `${name} is tending ${garden.beds.map((bed) => bed.name).slice(0, 2).join(' and ')}.`,
  };
}

export function describeNeighbourPlot(plotId, context = {}) {
  if (!plotId || (!PLOT_GARDENER_IDS[plotId] && !contextOf(context).snapshots[plotId])) return null;
  const snapshot = resolvePlotSnapshot(plotId, context);
  return {
    plotId,
    ...snapshot,
    prompt: `${snapshot.displayName}'s garden — stop by`,
    toast: `${snapshot.displayName} is gardening here`,
  };
}

export function neighbourPrompt(plotId, context = {}) {
  return describeNeighbourPlot(plotId, context)?.prompt ?? null;
}

/**
 * Where each resident stands, plus the garden a visitor sees on that plot.
 * layout defaults to the shipped village.
 */
export function listVillageResidents(layout = getVillageLayout(), context = {}) {
  const ctx = contextOf(context);
  const plots = layout.interactables.filter((item) => item.type === 'neighbour_plot_reserved');
  const residents = plots.map((plot) => {
    const plotId = plot.plotId ?? plot.id;
    const entry = layout.plots?.find((item) => (item.plotId ?? item.id) === plotId) ?? plot;
    const snapshot = resolvePlotSnapshot(plotId, ctx);
    const stand = standBeyondExit(layout, plot.position, plot.exit ?? plot.position);
    const npcId = snapshot.source === 'player' ? (PLOT_GARDENER_IDS[plotId] ?? null) : snapshot.npcId;
    return {
      plotId,
      npcId,
      label: snapshot.displayName,
      source: snapshot.source,
      position: { x: stand.x, z: stand.z },
      wander: stand.wander,
      snapshot,
      plot: entry,
    };
  });
  const shop = layout.interactables.find((item) => item.type === 'open_shop');
  const origin = shop?.position ?? layout.spawn;
  const gus = standNear(layout, origin);
  const gusNpc = getNPC(VILLAGE_ROAMER_ID);
  residents.push({
    plotId: null,
    npcId: VILLAGE_ROAMER_ID,
    label: gusNpc?.name ?? 'Old Gus',
    source: 'npc',
    position: { x: gus.x, z: gus.z },
    wander: gus.wander,
    snapshot: null,
    plot: null,
  });
  return residents;
}

export function villageResidentPresence(npcId) {
  if (!VILLAGE_RESIDENT_IDS.includes(npcId)) return null;
  const resident = listVillageResidents().find((entry) => entry.npcId === npcId);
  if (!resident) return null;
  return {
    zone: 'village',
    position: { ...resident.position },
    fallback: false,
  };
}
