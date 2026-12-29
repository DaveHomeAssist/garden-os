// Server-checked foraging for both authority runtimes (Node service and the
// fetch-compatible worker). The client names only the spot (and its season);
// the server checks the spot belongs to the zone the session is in, enforces
// the spot cooldown, reads the foraging level from its own XP record, and
// rolls the loot itself from the generated content-pack tables. Client-sent
// items, counts, XP, levels, or cooldown values are never used.
//
// The roll mirrors story-mode/src/game/foraging.js so an honest client and the
// server agree on the same day, season, and level.

import {
  AUTHORITY_FORAGE_RARITY_RULES,
  AUTHORITY_FORAGE_SPOT_TYPES,
  AUTHORITY_FORAGE_ZONES,
  AUTHORITY_FORAGING_XP_TABLE,
} from './authority-forage-tables.js';

const FORAGE_SEASONS = ['spring', 'summer', 'fall', 'winter'];
const LOOT_TIERS_RARE = ['uncommon', 'rare'];
const SPOT_ID_RE = /^[a-z][a-z0-9_]{1,63}$/;
const DEFAULT_COOLDOWN_MINUTES = 5;
const DEFAULT_XP = 20;
const RARE_EARTH_BONUS_XP = 10;
function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value ?? {}, key);
}

function reject(code, message) {
  return { code, message };
}

function hashString(input) {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) - hash) + input.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

function pickWeighted(items, seed) {
  const total = items.reduce((sum, entry) => sum + entry.weight, 0);
  let target = seed % total;
  for (const entry of items) {
    if (target < entry.weight) return entry;
    target -= entry.weight;
  }
  return items[0];
}

function entryInSeason(entry, season) {
  return !Array.isArray(entry.seasons) || entry.seasons.includes(season);
}

function foragingLevelForXp(xp, table = AUTHORITY_FORAGING_XP_TABLE) {
  const value = Math.max(0, Number(xp) || 0);
  let level = 1;
  table.forEach((threshold, index) => {
    if (value >= threshold) level = index + 1;
  });
  return Math.min(10, level);
}

function findSpot(zoneId, spotId, zones = AUTHORITY_FORAGE_ZONES) {
  const zone = zones[zoneId];
  if (!zone) return null;
  const spot = zone.spots.find((entry) => entry.id === spotId);
  return spot ? { spot, zone } : null;
}

function validateForage(data, payload, { nowMs = Date.now(), zones = AUTHORITY_FORAGE_ZONES } = {}) {
  // The local FORAGE action also records the client's own items, XP, and
  // cooldown for its save. Those fields are ignored here: the outcome below
  // is rolled by the server.
  const spotId = payload?.spotId;
  if (typeof spotId !== 'string' || !SPOT_ID_RE.test(spotId)) {
    return reject('BAD_FORAGE_SPOT', 'Forage action requires a forage spot id.');
  }
  const zoneId = typeof data?.currentZone === 'string' ? data.currentZone : 'player_plot';
  if (hasOwn(payload, 'zoneId') && payload.zoneId !== zoneId) {
    return reject('FORAGE_WRONG_ZONE', 'Forage spot is not in the zone this session is in.');
  }
  if (!findSpot(zoneId, spotId, zones)) {
    return reject('BAD_FORAGE_SPOT', 'Forage action requires a forage spot in the current zone.');
  }
  if (hasOwn(payload, 'season') && !FORAGE_SEASONS.includes(payload.season)) {
    return reject('BAD_SEASON', 'Forage action requires a season of spring, summer, fall, or winter.');
  }
  const until = Number(data?.forageState?.cooldowns?.[spotId] ?? 0);
  if (Number.isFinite(until) && until > nowMs) {
    return reject('FORAGE_COOLDOWN', 'This patch needs time to recover.');
  }
  return null;
}

// Pure roll: same inputs as the client roll in game/foraging.js.
function rollForageLoot({ zoneId, spotId, spotType, season, level, dayNumber }) {
  const seedBase = hashString(`${zoneId}:${spotId}:${season}:${dayNumber}:${level}`);
  const table = AUTHORITY_FORAGE_SPOT_TYPES[spotType] ?? { common: [] };
  const rules = AUTHORITY_FORAGE_RARITY_RULES ?? {};
  const rareRule = rules.rareWeightMultiplierAtLevel ?? { level: 5, multiplier: 2 };
  const bonusRule = rules.bonusRareEarthAtLevel ?? { level: 10, weight: 2 };
  const commonPool = (table.common ?? []).filter((entry) => entryInSeason(entry, season));
  const rarePool = [...(table.uncommon ?? []), ...(table.rare ?? [])].filter((entry) => entryInSeason(entry, season));
  const lootPool = [...commonPool, ...rarePool.map((entry) => ({
    ...entry,
    weight: entry.weight * (level >= rareRule.level ? rareRule.multiplier : 1),
  }))];
  if (level >= bonusRule.level) {
    lootPool.push({ itemId: 'rare_earth', count: [1, 1], weight: bonusRule.weight });
  }
  const pulls = 1 + (level >= (rules.secondPullAtLevel ?? 3) ? 1 : 0);
  const multiplier = level >= (rules.doubleCountAtLevel ?? 7) ? 2 : 1;
  const items = [];
  for (let pull = 0; pull < pulls; pull += 1) {
    const choice = pickWeighted(lootPool, seedBase + (pull * 17));
    const [min, max] = choice.count;
    const spread = max - min + 1;
    const amount = (min + ((seedBase + pull) % spread)) * multiplier;
    items.push({ itemId: choice.itemId, count: amount, ...(choice.biomeCrop ? { biomeCrop: choice.biomeCrop } : {}) });
  }
  return { items, lootPool };
}

function applyForage(data, payload, { addItem, nowMs = Date.now(), zones = AUTHORITY_FORAGE_ZONES } = {}) {
  const zoneId = typeof data?.currentZone === 'string' ? data.currentZone : 'player_plot';
  const found = findSpot(zoneId, payload.spotId, zones);
  if (!found) return data;
  const { spot, zone } = found;
  const season = FORAGE_SEASONS.includes(payload?.season) ? payload.season : 'spring';
  const xpBefore = Math.max(0, Number(data?.forageState?.foragingXp ?? 0) || 0);
  const level = foragingLevelForXp(xpBefore);
  const dayNumber = Math.floor(nowMs / 86_400_000);
  const { items: rolled } = rollForageLoot({ zoneId, spotId: spot.id, spotType: spot.type, season, level, dayNumber });

  let inventory = data.inventory;
  const items = [];
  for (const pull of rolled) {
    const added = addItem(inventory, pull.itemId, pull.count);
    if (!added.success) {
      items.push({ itemId: pull.itemId, count: pull.count, dropped: true });
    } else {
      inventory = added.inventory;
      items.push({ itemId: pull.itemId, count: pull.count });
    }
  }
  const xpGained = (spot.xpGained ?? DEFAULT_XP) + (items.some((entry) => entry.itemId === 'rare_earth') ? RARE_EARTH_BONUS_XP : 0);
  const cooldownMinutes = Math.max(1, Number(zone.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES));
  const cooldownUntil = nowMs + cooldownMinutes * 60_000;
  const forageState = data?.forageState && typeof data.forageState === 'object' ? data.forageState : {};
  const foragingXp = xpBefore + xpGained;
  return {
    ...data,
    inventory,
    forageState: {
      ...forageState,
      cooldowns: { ...(forageState.cooldowns ?? {}), [spot.id]: cooldownUntil },
      foragingXp,
    },
    lastForage: {
      cooldownUntil,
      foragingLevel: foragingLevelForXp(foragingXp),
      items,
      season,
      spotId: spot.id,
      timestamp: nowMs,
      xpGained,
      zoneId,
    },
  };
}

export {
  applyForage,
  foragingLevelForXp,
  rollForageLoot,
  validateForage,
};
