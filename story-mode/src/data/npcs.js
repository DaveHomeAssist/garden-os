import worldMap from 'specs/WORLD_MAP.json';
import { getPackNpc, listPackNpcs } from '../content/content-registry.js';
import { townStreetToVillage } from '../scene/town-street.js';

/**
 * One record per neighbour. Legacy ids (neighbor_gardener and the rest) were
 * a second identity beside the quest ids. Canonical ids are the quest ids.
 * Legacy ids still resolve, and saves migrate onto the canonical id.
 */
export const LEGACY_NEIGHBOR_IDS = Object.freeze({
  neighbor_gardener: 'neighbor_pat',
  neighbor_beekeeper: 'neighbor_sam',
  neighbor_composter: 'neighbor_jo',
  neighbor_birdwatcher: 'neighbor_robin',
});

export function canonicalNeighborId(id) {
  return LEGACY_NEIGHBOR_IDS[id] ?? id;
}

export function migrateNeighborIdentity(campaign = {}) {
  const reputation = { ...(campaign.reputation ?? {}) };
  Object.entries(LEGACY_NEIGHBOR_IDS).forEach(([legacy, canonical]) => {
    if (reputation[legacy] == null) return;
    const legacyValue = Number(reputation[legacy]) || 0;
    const current = Number(reputation[canonical]) || 0;
    reputation[canonical] = Math.max(current, legacyValue);
    delete reputation[legacy];
  });
  const source = Array.isArray(campaign.activeNeighbors) ? campaign.activeNeighbors : null;
  const seen = new Set();
  const activeNeighbors = source
    ? source.map(canonicalNeighborId).filter((id) => {
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    : undefined;
  return { reputation, activeNeighbors };
}

const NEIGHBOR_TEMPLATES = [
  { id: 'neighbor_pat', name: 'Pat', role: 'Weekend Gardener', questType: 'assist' },
  { id: 'neighbor_sam', name: 'Sam', role: 'Beekeeper', questType: 'fetch' },
  { id: 'neighbor_jo', name: 'Jo', role: 'Composter', questType: 'assist' },
  { id: 'neighbor_robin', name: 'Robin', role: 'Birdwatcher', questType: 'discover' },
];

function getZoneNpcPosition(zoneId, npcId, fallbackPosition) {
  const zone = worldMap?.zones?.[zoneId];
  const slot = zone?.npcSlots?.find((entry) => entry.npcId === npcId);
  return slot?.position ?? fallbackPosition;
}

const NEIGHBOR_SEASONS = ['spring', 'summer', 'fall', 'winter'];

function neighborEntry({ id, name, role, personality, questFocus, emotion, home, greeting, farewell }) {
  return {
    id,
    name,
    role,
    personality,
    questFocus,
    defaultEmotion: emotion,
    portrait: null,
    neighbor: true,
    schedule: Object.fromEntries(NEIGHBOR_SEASONS.map((season) => [season, { zone: 'village', position: townStreetToVillage(home) }])),
    reputation: { initial: 0, decayPerSeason: 1 },
    dialogueDefaults: { greeting, farewell },
  };
}

const NPC_REGISTRY = {
  old_gus: {
    id: 'old_gus',
    name: 'Old Gus',
    role: 'Veteran Gardener',
    personality: 'Gruff, wise, nostalgic',
    questFocus: 'Rare seed hunts, heritage techniques',
    defaultEmotion: 'neutral',
    portrait: 'old_gus',
    schedule: {
      spring: { zone: 'village', position: townStreetToVillage({ x: -10.0, z: -2.5 }) },
      summer: { zone: 'village', position: townStreetToVillage({ x: -10.0, z: -2.5 }) },
      fall: { zone: 'forest_edge', position: getZoneNpcPosition('forest_edge', 'old_gus', { x: -4, z: 3 }) },
      winter: { zone: 'forest_edge', position: getZoneNpcPosition('forest_edge', 'old_gus', { x: -4, z: 3 }) },
    },
    reputation: { initial: 0, decayPerSeason: 1 },
    dialogueDefaults: {
      greeting: {
        stranger: 'Hmm? New around here?',
        acquaintance: 'You again. Good.',
        friend: 'Good to see you, kid.',
        trusted: "Soil's listening today. Pay attention.",
        family: 'There you are. Grab your gloves.',
      },
      farewell: {
        stranger: "Don't trample the beds.",
        acquaintance: 'Mind the roots on your way out.',
        friend: 'Take care of that soil.',
        trusted: 'Keep those hands busy.',
        family: 'Come back before sunset.',
      },
    },
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    role: 'Inventor/Tinkerer',
    personality: 'Enthusiastic, scattered',
    questFocus: 'Tool crafting, experiments',
    defaultEmotion: 'excited',
    portrait: 'maya',
    schedule: {
      spring: { zone: 'meadow', position: getZoneNpcPosition('meadow', 'maya', { x: -4, z: 3 }) },
      summer: { zone: 'meadow', position: getZoneNpcPosition('meadow', 'maya', { x: -4, z: 3 }) },
      fall: { zone: 'market_square', position: getZoneNpcPosition('market_square', 'maya', { x: 3, z: 0 }) },
      // No winter schedule. npc-presence stands her in her yard (west of the
      // door) whenever the meadow or market is locked, or in winter.
      winter: null,
    },
    reputation: { initial: 0, decayPerSeason: 1 },
    dialogueDefaults: {
      greeting: {
        stranger: 'Oh! Hi! I was just... never mind.',
        acquaintance: 'You showed up at exactly the right moment.',
        friend: 'Perfect timing! I need someone to test this!',
        trusted: "Don't move. I need your opinion on three prototypes.",
        family: 'There you are. Help me break science again.',
      },
      farewell: {
        stranger: 'Wait, actually... no, go ahead.',
        acquaintance: 'If you find any spare parts, bring them back.',
        friend: 'Come back when you find more parts!',
        trusted: "I'll have version two ready by tomorrow. Probably.",
        family: 'If this explodes, it is technically our fault now.',
      },
    },
  },
  lila: {
    id: 'lila',
    name: 'Lila',
    role: 'Chef',
    personality: 'Warm, demanding, precise',
    questFocus: 'Ingredient farming, recipe completion',
    defaultEmotion: 'warm',
    portrait: 'lila',
    schedule: {
      spring: { zone: 'village', position: townStreetToVillage({ x: -5.2, z: -1.5 }) },
      summer: { zone: 'village', position: townStreetToVillage({ x: -5.2, z: -1.5 }) },
      fall: { zone: 'village', position: townStreetToVillage({ x: -5.2, z: -1.5 }) },
      winter: { zone: 'greenhouse', position: getZoneNpcPosition('greenhouse', 'lila', { x: 0, z: -2 }) },
    },
    reputation: { initial: 0, decayPerSeason: 1 },
    dialogueDefaults: {
      greeting: {
        stranger: "The kitchen's not open yet.",
        acquaintance: 'If you brought herbs, we can talk.',
        friend: 'Tell me you brought basil.',
        trusted: 'You smell like tomato vines. Good.',
        family: "I've got a burner open and a sharp knife waiting.",
      },
      farewell: {
        stranger: 'Come back with something fresh.',
        acquaintance: "Don't bruise the leaves on the way home.",
        friend: "I'll save you a plate.",
        trusted: 'Next time, bring twice as much.',
        family: 'Come eat when the pans start singing.',
      },
    },
  },

  // The four neighbors from the notice board, out on the street in person
  // (Nov 30 town update). Their requests still post to the board too.
  neighbor_pat: neighborEntry({
    id: 'neighbor_pat', name: 'Pat', role: 'Weekend Gardener', personality: 'Chatty, generous, competitive about carrots',
    questFocus: 'Starter plantings, block swaps', emotion: 'warm', home: { x: 2.4, z: -8.0 },
    greeting: {
      stranger: 'Hey, neighbor! You the one with the cedar bed?',
      acquaintance: 'There you are. Got a minute? I always have a minute.',
      friend: 'My favorite neighbor! Do not tell Jo I said that.',
      trusted: 'I saved you the good trowel. Do not lose it.',
      family: 'Pull up a bucket. Let me tell you about my week.',
    },
    farewell: { stranger: 'Holler over the fence any time.', friend: 'Water at dawn! Trust me.' },
  }),
  neighbor_sam: neighborEntry({
    id: 'neighbor_sam', name: 'Sam', role: 'Beekeeper', personality: 'Calm, patient, a little bee-obsessed',
    questFocus: 'Pollinator flowers, hive health', emotion: 'neutral', home: { x: 7.0, z: -6.0 },
    greeting: {
      stranger: 'Easy steps. The bees can tell when you rush.',
      acquaintance: 'Hello again. The hive is in a good mood today.',
      friend: 'The bees know your scent now. That is a compliment.',
      trusted: 'Want to see the new queen? Slowly.',
      family: 'Honey on the porch, as always. Help yourself.',
    },
    farewell: { stranger: 'Mind the flight path on your way out.', friend: 'Plant flowers. Always more flowers.' },
  }),
  neighbor_jo: neighborEntry({
    id: 'neighbor_jo', name: 'Jo', role: 'Composter', personality: 'Blunt, funny, proud of the pile',
    questFocus: 'Compost, scraps, soil', emotion: 'neutral', home: { x: -10.4, z: -4.0 },
    greeting: {
      stranger: 'Watch your step. That pile has opinions.',
      acquaintance: 'Got scraps? No? Still nice to see you.',
      friend: 'The pile hit 140 degrees today. I am emotional about it.',
      trusted: 'You and me, we are the soil people of this block.',
      family: 'Grab a fork. We turn it together.',
    },
    farewell: { stranger: 'Bring greens next time.', friend: 'Everything rots eventually. That is the good news.' },
  }),
  neighbor_robin: neighborEntry({
    id: 'neighbor_robin', name: 'Robin', role: 'Birdwatcher', personality: 'Quiet, observant, keeps a notebook',
    questFocus: 'Bird counts, pollinators, foraging', emotion: 'neutral', home: { x: -12.5, z: -0.8 },
    greeting: {
      stranger: 'Shh. Oh, sorry. You scared off a wren. It is fine.',
      acquaintance: 'Hello. I logged a goldfinch in your yard yesterday.',
      friend: 'I named a sparrow after you. It is very brave.',
      trusted: 'Sit with me a minute. Just listen.',
      family: 'The whole block sounds different since you started growing.',
    },
    farewell: { stranger: 'Keep your eyes up.', friend: 'Tell me if you see anything with yellow wings.' },
  }),
};

const TIER_KEY_MAP = {
  stranger: 'stranger',
  acquaintance: 'acquaintance',
  friend: 'friend',
  trusted: 'trusted',
  family: 'family',
};

const PACK_NPC_SEASONS = ['spring', 'summer', 'fall', 'winter'];

/** Shape a content-pack NPC like an official one so the same code can host it. */
function toRuntimeNpc(packNpc) {
  if (!packNpc) return null;
  const seasons = Array.isArray(packNpc.seasons) && packNpc.seasons.length ? packNpc.seasons : PACK_NPC_SEASONS;
  const position = packNpc.position ? { x: packNpc.position.x, z: packNpc.position.z } : { x: 2, z: -2 };
  const schedule = packNpc.zone
    ? Object.fromEntries(seasons.map((season) => [season, { zone: packNpc.zone, position: { ...position } }]))
    : {};
  return {
    id: packNpc.id,
    name: packNpc.name,
    role: packNpc.role,
    personality: packNpc.personality ?? '',
    modded: true,
    provenance: packNpc.provenance ?? null,
    schedule,
    reputation: { initial: 0, decayPerSeason: 0 },
    dialogueDefaults: {
      greeting: { stranger: packNpc.greeting ?? `${packNpc.name}, ${packNpc.role}, nods hello.` },
      farewell: { stranger: packNpc.farewell ?? 'See you around.' },
    },
  };
}

function getNPC(id) {
  const canonical = canonicalNeighborId(id);
  return NPC_REGISTRY[canonical] ?? NPC_REGISTRY[id] ?? toRuntimeNpc(getPackNpc(canonical) ?? getPackNpc(id));
}

/** Official NPCs plus installed content-pack NPCs. */
function listAllNPCs() {
  const packNpcs = listPackNpcs().map(toRuntimeNpc);
  return [...Object.values(NPC_REGISTRY), ...packNpcs];
}

function getNPCsInZone(zone, season) {
  return listAllNPCs()
    .filter((npc) => npc.schedule?.[season]?.zone === zone)
    .map((npc) => ({
      ...npc,
      activeSchedule: npc.schedule?.[season] ?? null,
    }));
}

function getActiveNeighbors(campaignState = {}) {
  const activeIds = Array.isArray(campaignState.activeNeighbors) && campaignState.activeNeighbors.length
    ? campaignState.activeNeighbors.map(canonicalNeighborId)
    : NEIGHBOR_TEMPLATES.slice(0, 2).map((entry) => entry.id);
  const seen = new Set();
  return activeIds
    .filter((id) => {
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => NEIGHBOR_TEMPLATES.find((entry) => entry.id === id))
    .filter(Boolean);
}

function getNPCGreeting(npcId, reputationTier = 'stranger') {
  const npc = getNPC(npcId);
  if (!npc) return '';
  const tierKey = TIER_KEY_MAP[String(reputationTier).toLowerCase()] ?? 'stranger';
  return npc.dialogueDefaults?.greeting?.[tierKey] ?? npc.dialogueDefaults?.greeting?.stranger ?? '';
}

function getNPCFarewell(npcId, reputationTier = 'stranger') {
  const npc = getNPC(npcId);
  if (!npc) return '';
  const tierKey = TIER_KEY_MAP[String(reputationTier).toLowerCase()] ?? 'stranger';
  return npc.dialogueDefaults?.farewell?.[tierKey] ?? npc.dialogueDefaults?.farewell?.stranger ?? '';
}

export {
  NPC_REGISTRY,
  listAllNPCs,
  NEIGHBOR_TEMPLATES,
  getNPC,
  getNPCsInZone,
  getActiveNeighbors,
  getNPCGreeting,
  getNPCFarewell,
};
