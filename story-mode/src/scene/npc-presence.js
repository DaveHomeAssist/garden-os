/**
 * Where an NPC actually stands right now.
 *
 * `data/npcs.js` schedules can put an NPC in a zone the player cannot enter
 * yet (Maya in the gated meadow in spring/summer, Gus at the gated forest
 * edge in fall, Lila in the gated greenhouse in winter) or nowhere at all
 * (Maya in winter). That made their quests unreachable. When the scheduled
 * zone is missing or still locked for the player, the NPC waits in a
 * Village yard instead, so they can always be talked to.
 */
import { getNPC, listAllNPCs } from '../data/npcs.js';
import { villageResidentPresence } from '../game/village/village-residents.js';
import { MAYA_YARD_STAND_LOCAL, townStreetToVillage } from './town-street.js';
import { evaluateZoneAccess } from './zone-manager.js';

const FALLBACK_ZONE = 'village';

/** West of Maya's door, off Hollyhock Avenue and Bramble Lane. Village metres. */
export const DEFAULT_VILLAGE_FALLBACK = Object.freeze(townStreetToVillage(MAYA_YARD_STAND_LOCAL));

export function getNeighborhoodSlot(npc) {
  const scheduled = Object.values(npc.schedule ?? {}).find((entry) => entry?.zone === FALLBACK_ZONE);
  return scheduled?.position ? { ...scheduled.position } : { ...DEFAULT_VILLAGE_FALLBACK };
}

function resolveNpcPresence(npcId, state, { canEnterZone } = {}) {
  const npc = getNPC(npcId);
  if (!npc) return null;
  // Title-screen Free Play keeps the seven neighbours in the village. Story
  // schedules stay put, including "Keep gardening", which stays on its Story
  // slot and never registers the village zone.
  if (state?.campaign?.sandbox && state.campaign.postCampaign !== true) {
    const villageSpot = villageResidentPresence(npc.id);
    if (villageSpot) return villageSpot;
  }
  const season = state?.season?.season ?? state?.campaign?.currentSeason ?? 'spring';
  const scheduled = npc.schedule?.[season] ?? null;
  const isOpen = canEnterZone ?? ((zoneId) => evaluateZoneAccess(zoneId, state).allowed);
  if (scheduled?.zone && (scheduled.zone === FALLBACK_ZONE || isOpen(scheduled.zone))) {
    return { zone: scheduled.zone, position: { ...scheduled.position }, fallback: false };
  }
  if (npc.modded) {
    // Pack NPCs keep to their own seasons; out of season they are not around.
    if (!scheduled?.zone) return null;
    return { zone: FALLBACK_ZONE, position: { ...scheduled.position }, fallback: true };
  }
  return { zone: FALLBACK_ZONE, position: getNeighborhoodSlot(npc), fallback: true };
}

function getNPCsPresentInZone(zoneId, state, options = {}) {
  // Content-pack NPCs only appear where their pack placed them; with no zone
  // they are met through the notice board instead.
  return listAllNPCs()
    .filter((npc) => !npc.modded || Object.keys(npc.schedule ?? {}).length)
    .map((npc) => {
      const presence = resolveNpcPresence(npc.id, state, options);
      if (!presence || presence.zone !== zoneId) return null;
      return {
        ...npc,
        activeSchedule: { zone: presence.zone, position: presence.position },
        presenceFallback: presence.fallback,
      };
    })
    .filter(Boolean);
}

export {
  getNeighborhoodSlot,
  getNPCsPresentInZone,
  resolveNpcPresence,
};
