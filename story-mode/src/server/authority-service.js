import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  applyAuthoritativeAction,
  createEngineState,
  stableStringify,
} from '../engine/authoritative-engine.js';
import {
  AUTHORITY_FESTIVAL_ACTIVITY_REWARDS,
  AUTHORITY_FESTIVALS,
  AUTHORITY_QUEST_REWARDS,
  AUTHORITY_RECIPE_TABLE,
} from './authority-reward-tables.js';
import {
  AUTHORITY_MARKET_STARTING_BALANCE,
  marketTradeAckMetadata,
  settleMarketTrade,
} from './authority-market.js';
import { AUTHORITY_CRAFTING_RECIPES } from './authority-crafting-tables.js';
import {
  applyAcquireBed,
  applySwitchBed,
  applyZoneChange,
  validateAcquireBed,
  validateSwitchBed,
  validateZoneChange,
} from './authority-world.js';

const ACK_SIGNATURE_PREFIX = 'hmac-sha256:';
const DEFAULT_GAME_ID = 'garden';
const DEFAULT_SECRET = 'dev-only-garden-os-authority-secret';
const AUTHORITY_GRID_SIZE = 32;
const AUTHORITY_INVENTORY_CAPACITY = 20;
const AUTHORITY_ITEM_CATEGORIES = {
  MATERIALS: 'materials',
  TOOLS: 'tools',
};
const AUTHORITY_ITEM_DEFS = {
  auto_composter: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 5, stackable: true },
  basic_sprinkler: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 10, stackable: true },
  raised_bed_kit: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 3, stackable: true },
  companion_patch_kit: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 10, stackable: true },
  compost: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  dried_leaves: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  fertilizer_bag: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 20, stackable: true },
  crystal_shard: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  garden_twine: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 50, stackable: true },
  greenhouse_panel: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 5, stackable: true },
  herb_extract: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 30, stackable: true },
  hybrid_seed: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 20, stackable: true },
  legendary_trowel: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, stackable: false },
  lens: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 20, stackable: true },
  masterwork_fertilizer: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 20, stackable: true },
  mechanism: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 20, stackable: true },
  mulch_bag: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 10, stackable: true },
  plant_fiber: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  plant_matter: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  pest_spray: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 10, stackable: true },
  pruning_shears: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, durability: 50, stackable: false },
  rare_earth: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 25, stackable: true },
  scrap_metal: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
  seed_hybridizer: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, durability: 20, stackable: false },
  smart_watering_can: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, durability: 80, stackable: false },
  soil_scanner: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, durability: 30, stackable: false },
  trellis_kit: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 5, stackable: true },
  watering_can: { category: AUTHORITY_ITEM_CATEGORIES.TOOLS, durability: 100, stackable: false },
  wood: { category: AUTHORITY_ITEM_CATEGORIES.MATERIALS, maxStack: 99, stackable: true },
};
const AUTHORITY_REPAIR_COSTS = {
  pruning_shears: [{ itemId: 'scrap_metal', count: 1 }],
  smart_watering_can: [
    { itemId: 'plant_matter', count: 2 },
    { itemId: 'crystal_shard', count: 1 },
  ],
  soil_scanner: [{ itemId: 'crystal_shard', count: 1 }],
  watering_can: [{ itemId: 'plant_matter', count: 2 }],
};
// Mirrors specs/CRAFTING_RECIPES.json; authority runtimes must stay import-free of browser spec aliases.
// Bounds derived from specs/SKILL_TREE.json crafting buffs; skills stay client-side until skill authority lands.
const AUTHORITY_MAX_MATERIAL_REDUCTION = 0.2;
const AUTHORITY_MAX_CRAFTED_DURABILITY_BONUS = 10;
const DEFAULT_AUTHORITY_CELL = {
  carryForwardType: null,
  cropId: null,
  damageState: null,
  interventionBonus: 0,
  lastWateredAt: null,
  mulched: false,
  protected: false,
  soilFatigue: 0,
};
const BLOCKED_SESSION_KEYS = new Set(['data', 'entityTotals', 'entities', 'fullState', 'gameState', 'players', 'resourceTotals', 'resources', 'state']);
// Caller-selected session ids are allowed (clients mint their own UUIDs), but
// they must look like generated ids so the public API cannot be used to write
// arbitrary keys or unbounded identifiers into persistent storage.
const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const MAX_SEED_LENGTH = 200;
const MAX_GAME_ID_LENGTH = 64;

function isValidSessionId(value) {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

function normalizeRequestedGameId(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_GAME_ID_LENGTH) return null;
  return trimmed;
}
const BLOCKED_HARVEST_PAYLOAD_KEYS = new Set(['currency', 'harvestResult', 'inventory', 'pantry', 'recipesCompleted', 'yield', 'yieldCount']);
const BLOCKED_CRAFT_PAYLOAD_KEYS = new Set(['craftedItems', 'itemProduced', 'output']);
const BLOCKED_QUEST_PAYLOAD_KEYS = new Set(['currency', 'inventory', 'outcome', 'pantry', 'reputation', 'rewards', 'skills', 'slots']);
const BLOCKED_FESTIVAL_PAYLOAD_KEYS = new Set(['activitiesCompleted', 'inventory', 'mechanics', 'rewards', 'slots']);
const ACTIONS = {
  ACQUIRE_BED: 'ACQUIRE_BED',
  ADD_ITEM: 'ADD_ITEM',
  APPLY_TOOL_INTERVENTION: 'APPLY_TOOL_INTERVENTION',
  CARRY_FORWARD: 'CARRY_FORWARD',
  COMPLETE_QUEST: 'COMPLETE_QUEST',
  CRAFT_ITEM: 'CRAFT_ITEM',
  FESTIVAL_ACTIVITY: 'FESTIVAL_ACTIVITY',
  FESTIVAL_END: 'FESTIVAL_END',
  FESTIVAL_START: 'FESTIVAL_START',
  HARVEST_CELL: 'HARVEST_CELL',
  MARKET_TRADE: 'MARKET_TRADE',
  PLANT_CROP: 'PLANT_CROP',
  REMOVE_CROP: 'REMOVE_CROP',
  REMOVE_ITEM: 'REMOVE_ITEM',
  REPAIR_TOOL: 'REPAIR_TOOL',
  SET_ACTIVE_TOOL: 'SET_ACTIVE_TOOL',
  SET_COOLDOWN: 'SET_COOLDOWN',
  SET_DAMAGE: 'SET_DAMAGE',
  SET_PROTECTION: 'SET_PROTECTION',
  SET_SELECTED_CROP: 'SET_SELECTED_CROP',
  SWITCH_BED: 'SWITCH_BED',
  UPDATE_SOIL: 'UPDATE_SOIL',
  USE_TOOL: 'USE_TOOL',
  WATER_CELL: 'WATER_CELL',
  ZONE_CHANGED: 'ZONE_CHANGED',
};
const ROUTED_ACTION_TYPES = new Set([
  ACTIONS.ACQUIRE_BED,
  ACTIONS.ADD_ITEM,
  ACTIONS.APPLY_TOOL_INTERVENTION,
  ACTIONS.CARRY_FORWARD,
  ACTIONS.COMPLETE_QUEST,
  ACTIONS.CRAFT_ITEM,
  ACTIONS.FESTIVAL_ACTIVITY,
  ACTIONS.FESTIVAL_END,
  ACTIONS.FESTIVAL_START,
  ACTIONS.HARVEST_CELL,
  ACTIONS.MARKET_TRADE,
  ACTIONS.PLANT_CROP,
  ACTIONS.REMOVE_CROP,
  ACTIONS.REMOVE_ITEM,
  ACTIONS.REPAIR_TOOL,
  ACTIONS.SET_DAMAGE,
  ACTIONS.SET_SELECTED_CROP,
  ACTIONS.SET_ACTIVE_TOOL,
  ACTIONS.SET_COOLDOWN,
  ACTIONS.SET_PROTECTION,
  ACTIONS.SWITCH_BED,
  ACTIONS.UPDATE_SOIL,
  ACTIONS.USE_TOOL,
  ACTIONS.WATER_CELL,
  ACTIONS.ZONE_CHANGED,
]);
const COOLDOWN_KEY_RE = /^[A-Za-z0-9_-]+_[0-9]+$/;

function cloneValue(value) {
  return value == null ? value : structuredClone(value);
}

function clampUnitNumber(value, fallback = 0) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value ?? {}, key);
}

function getAuthorityItemDef(itemId) {
  return AUTHORITY_ITEM_DEFS[itemId] ?? {
    category: AUTHORITY_ITEM_CATEGORIES.MATERIALS,
    maxStack: 99,
    stackable: true,
  };
}

function createAuthorityInventoryState(capacity = AUTHORITY_INVENTORY_CAPACITY, tier = 1) {
  return {
    capacity,
    equippedToolId: null,
    slots: Array.from({ length: capacity }, () => null),
    tier,
  };
}

function normalizeAuthorityInventorySlot(slot) {
  if (!slot?.itemId) return null;
  const itemDef = getAuthorityItemDef(slot.itemId);
  return {
    category: slot.category ?? itemDef.category,
    count: Math.max(1, Number(slot.count ?? 1)),
    durability: slot.durability ?? itemDef.durability ?? null,
    itemId: slot.itemId,
    maxDurability: slot.maxDurability ?? itemDef.durability ?? null,
    metadata: cloneValue(slot.metadata ?? {}),
  };
}

function normalizeAuthorityInventoryState(raw) {
  if (raw?.slots && Array.isArray(raw.slots)) {
    const capacity = Math.max(Number(raw.capacity ?? raw.slots.length ?? AUTHORITY_INVENTORY_CAPACITY), AUTHORITY_INVENTORY_CAPACITY);
    const inventory = createAuthorityInventoryState(capacity, Number(raw.tier ?? 1));
    raw.slots.slice(0, capacity).forEach((slot, index) => {
      inventory.slots[index] = normalizeAuthorityInventorySlot(slot);
    });
    inventory.equippedToolId = raw.equippedToolId ?? null;
    return inventory;
  }

  let inventory = createAuthorityInventoryState();
  for (const [itemId, count] of Object.entries(raw ?? {})) {
    if (['capacity', 'equippedToolId', 'slots', 'tier'].includes(itemId) || Number(count) <= 0) continue;
    inventory = addAuthorityInventoryItem(inventory, itemId, Number(count)).inventory;
  }
  return inventory;
}

function cloneAuthorityInventory(inventoryState) {
  const inventory = normalizeAuthorityInventoryState(inventoryState);
  return {
    ...inventory,
    slots: inventory.slots.map((slot) => cloneValue(slot)),
  };
}

function addAuthorityInventoryItem(inventoryState, itemId, count = 1, options = {}) {
  const inventory = cloneAuthorityInventory(inventoryState);
  const itemDef = getAuthorityItemDef(itemId);
  let remaining = Math.max(1, Number(count ?? 1));
  let firstSlotIndex = -1;

  if (itemDef.stackable) {
    for (let index = 0; index < inventory.slots.length; index += 1) {
      const slot = inventory.slots[index];
      if (!slot || slot.itemId !== itemId || remaining <= 0) continue;
      const room = Math.max(0, (itemDef.maxStack ?? 99) - (slot.count ?? 0));
      const added = Math.min(room, remaining);
      slot.count += added;
      remaining -= added;
      if (added > 0 && firstSlotIndex < 0) firstSlotIndex = index;
    }
  }

  while (remaining > 0) {
    const emptyIndex = inventory.slots.findIndex((slot) => !slot);
    if (emptyIndex < 0) break;
    const added = itemDef.stackable ? Math.min(itemDef.maxStack ?? 99, remaining) : 1;
    inventory.slots[emptyIndex] = normalizeAuthorityInventorySlot({
      itemId,
      category: itemDef.category,
      count: added,
      durability: options.durability ?? itemDef.durability ?? null,
      maxDurability: options.maxDurability ?? itemDef.durability ?? null,
      metadata: options.metadata ?? {},
    });
    remaining -= added;
    if (firstSlotIndex < 0) firstSlotIndex = emptyIndex;
  }

  return {
    added: Math.max(0, Number(count ?? 1) - remaining),
    inventory,
    slotIndex: firstSlotIndex,
    success: remaining === 0,
  };
}

function getAuthorityInventoryItemCount(inventoryState, itemId) {
  const inventory = normalizeAuthorityInventoryState(inventoryState);
  return inventory.slots.reduce((total, slot) => (
    slot?.itemId === itemId ? total + Number(slot.count ?? 0) : total
  ), 0);
}

function removeAuthorityInventoryItem(inventoryState, itemId, count = 1) {
  const inventory = cloneAuthorityInventory(inventoryState);
  let remaining = Math.max(1, Math.floor(Number(count ?? 1)));
  const before = getAuthorityInventoryItemCount(inventory, itemId);

  for (let index = inventory.slots.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const slot = inventory.slots[index];
    if (!slot || slot.itemId !== itemId) continue;
    const removed = Math.min(Number(slot.count ?? 0), remaining);
    const nextCount = Number(slot.count ?? 0) - removed;
    remaining -= removed;
    inventory.slots[index] = nextCount > 0 ? { ...slot, count: nextCount } : null;
  }

  return {
    inventory,
    removed: before - getAuthorityInventoryItemCount(inventory, itemId),
    success: remaining === 0,
  };
}

function applyAuthorityToolDurability(inventoryState, slotIndex, durabilityCost = 1) {
  const inventory = cloneAuthorityInventory(inventoryState);
  const slot = inventory.slots[slotIndex];
  if (!slot) return { inventory, reason: 'Missing tool slot', success: false };
  const itemDef = getAuthorityItemDef(slot.itemId);
  if ((slot.category ?? itemDef.category) !== AUTHORITY_ITEM_CATEGORIES.TOOLS) {
    return { inventory, reason: 'Not a tool', success: false };
  }
  inventory.slots[slotIndex] = {
    ...slot,
    durability: Math.max(0, (slot.durability ?? slot.maxDurability ?? itemDef.durability ?? 0) - durabilityCost),
    maxDurability: slot.maxDurability ?? itemDef.durability ?? null,
  };
  return { inventory, success: true };
}

function repairAuthorityTool(inventoryState, slotIndex) {
  const inventory = cloneAuthorityInventory(inventoryState);
  const slot = inventory.slots[slotIndex];
  if (!slot) return { inventory, reason: 'Missing tool slot', success: false };
  const itemDef = getAuthorityItemDef(slot.itemId);
  if ((slot.category ?? itemDef.category) !== AUTHORITY_ITEM_CATEGORIES.TOOLS) {
    return { inventory, reason: 'Not a tool', success: false };
  }
  const restoredTo = Number.isFinite(slot.maxDurability)
    ? slot.maxDurability
    : (itemDef.durability ?? slot.durability ?? 0);
  inventory.slots[slotIndex] = {
    ...slot,
    durability: restoredTo,
    maxDurability: restoredTo,
  };
  return { inventory, restoredTo, success: true };
}

function createStarterAuthorityInventory() {
  let inventory = createAuthorityInventoryState();
  inventory = addAuthorityInventoryItem(inventory, 'watering_can', 1).inventory;
  inventory = addAuthorityInventoryItem(inventory, 'pruning_shears', 1).inventory;
  inventory = addAuthorityInventoryItem(inventory, 'fertilizer_bag', 3).inventory;
  inventory = addAuthorityInventoryItem(inventory, 'pest_spray', 3).inventory;
  inventory = addAuthorityInventoryItem(inventory, 'mulch_bag', 3).inventory;
  return inventory;
}

function createAuthorityInventory(inventory) {
  return normalizeAuthorityInventoryState(inventory ?? createStarterAuthorityInventory());
}

function createAuthorityCell(cell = {}) {
  return {
    ...DEFAULT_AUTHORITY_CELL,
    carryForwardType: typeof cell.carryForwardType === 'string' && cell.carryForwardType.trim() ? cell.carryForwardType : null,
    cropId: typeof cell.cropId === 'string' ? cell.cropId : null,
    damageState: typeof cell.damageState === 'string' && cell.damageState.trim() ? cell.damageState : null,
    interventionBonus: clampUnitNumber(cell.interventionBonus),
    lastWateredAt: Number.isFinite(cell.lastWateredAt) ? cell.lastWateredAt : null,
    mulched: Boolean(cell.mulched),
    protected: Boolean(cell.protected),
    soilFatigue: clampUnitNumber(cell.soilFatigue),
  };
}

function createAuthorityGrid(grid = []) {
  const cells = Array.isArray(grid) ? grid : [];
  return Array.from({ length: AUTHORITY_GRID_SIZE }, (_, index) => createAuthorityCell(cells[index]));
}

function createAuthorityCooldowns(cooldowns = {}) {
  return Object.fromEntries(
    Object.entries(cooldowns ?? {}).filter(([key, until]) => (
      COOLDOWN_KEY_RE.test(key) && Number.isFinite(until) && until >= 0
    )),
  );
}

function createAuthorityCurrency(currency) {
  const balance = Number(currency?.balance);
  return {
    balance: Number.isFinite(balance) ? Math.max(0, Math.round(balance)) : AUTHORITY_MARKET_STARTING_BALANCE,
  };
}

function settleAuthorityMarketTrade(data, payload) {
  return settleMarketTrade(payload ?? {}, {
    addItem: addAuthorityInventoryItem,
    balance: createAuthorityCurrency(data?.currency).balance,
    getItemCount: getAuthorityInventoryItemCount,
    inventory: createAuthorityInventory(data?.inventory),
    removeItem: removeAuthorityInventoryItem,
  });
}

function createInitialAuthorityData({
  activeFestival = null,
  activeBedId = 'player_plot',
  activeTool = 'hand',
  beds = {},
  claimedQuests = {},
  currency = null,
  currentZone = 'player_plot',
  grid = [],
  inventory = null,
  lastBedChange = null,
  lastCarryForward = null,
  lastCooldown = null,
  lastCrafting = null,
  lastDamage = null,
  lastFestivalEnd = null,
  lastFestivalReward = null,
  lastFestivalStart = null,
  lastHarvesting = null,
  lastQuestReward = null,
  lastItemAddition = null,
  lastItemRemoval = null,
  lastMarketTrade = null,
  lastPlanting = null,
  lastProtection = null,
  lastRemoval = null,
  lastSoil = null,
  lastToolIntervention = null,
  lastToolRepair = null,
  lastToolUse = null,
  lastWatering = null,
  lastSpawnPoint = null,
  pantry = {},
  recipesCompleted = [],
  selectedCropId = null,
  toolCooldowns = {},
  visitedZones = ['player_plot'],
} = {}) {
  return {
    activeFestival: createAuthorityActiveFestival(activeFestival),
    activeBedId: typeof activeBedId === 'string' ? activeBedId : 'player_plot',
    activeTool,
    beds: beds && typeof beds === 'object' ? structuredClone(beds) : {},
    claimedQuests: createAuthorityClaimedQuests(claimedQuests),
    currency: createAuthorityCurrency(currency),
    currentZone,
    grid: createAuthorityGrid(grid),
    inventory: createAuthorityInventory(inventory),
    lastBedChange,
    lastCarryForward,
    lastCooldown,
    lastCrafting,
    lastDamage,
    lastFestivalEnd,
    lastFestivalReward,
    lastFestivalStart,
    lastHarvesting,
    lastQuestReward,
    lastItemAddition,
    lastItemRemoval,
    lastMarketTrade,
    lastPlanting,
    lastProtection,
    lastRemoval,
    lastSoil,
    lastToolIntervention,
    lastToolRepair,
    lastToolUse,
    lastWatering,
    lastSpawnPoint,
    pantry: createAuthorityPantry(pantry),
    recipesCompleted: Array.isArray(recipesCompleted) ? [...new Set(recipesCompleted)] : [],
    selectedCropId,
    toolCooldowns: createAuthorityCooldowns(toolCooldowns),
    visitedZones: Array.isArray(visitedZones) && visitedZones.length ? [...new Set(visitedZones)] : ['player_plot'],
  };
}

function isoNow(now = Date.now) {
  const value = typeof now === 'function' ? now() : now;
  return new Date(value).toISOString();
}

function normalizeSecret(secret = process.env.GOS_AUTHORITY_HMAC_SECRET) {
  return String(secret || DEFAULT_SECRET);
}

function ackSigningPayload(ack) {
  const { signature, ...unsigned } = ack ?? {};
  return unsigned;
}

function signAuthorityAck(ack, secret = process.env.GOS_AUTHORITY_HMAC_SECRET) {
  const digest = createHmac('sha256', normalizeSecret(secret))
    .update(stableStringify(ackSigningPayload(ack)))
    .digest('hex');
  return `${ACK_SIGNATURE_PREFIX}${digest}`;
}

function verifyAuthorityAckSignature(ack, secret = process.env.GOS_AUTHORITY_HMAC_SECRET) {
  if (!ack?.signature?.startsWith(ACK_SIGNATURE_PREFIX)) return false;
  const expected = Buffer.from(signAuthorityAck(ack, secret));
  const actual = Buffer.from(ack.signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function signAck(ack, secret) {
  return {
    ...ack,
    signature: signAuthorityAck(ack, secret),
  };
}

function normalizeCooldownPayload(payload = {}) {
  const explicitKey = typeof payload.key === 'string' && payload.key.trim() ? payload.key.trim() : null;
  const toolId = typeof payload.toolId === 'string' && payload.toolId.trim() ? payload.toolId.trim() : null;
  const cellIndex = Number.isInteger(payload.cellIndex) && payload.cellIndex >= 0 ? payload.cellIndex : null;
  const key = explicitKey ?? (toolId && cellIndex != null ? `${toolId}_${cellIndex}` : null);
  const until = Number(payload.until ?? 0);
  return {
    cellIndex,
    key,
    toolId,
    until,
  };
}

function normalizeToolInterventionPayload(payload = {}) {
  const toolId = typeof payload.toolId === 'string' ? payload.toolId.trim() : '';
  const cellIndex = Number.isInteger(payload.cellIndex) ? payload.cellIndex : null;
  const defaultItemId = toolId === 'protect' ? 'pest_spray' : (toolId === 'mulch' ? 'mulch_bag' : null);
  const itemId = typeof payload.itemId === 'string' && payload.itemId.trim()
    ? payload.itemId.trim()
    : defaultItemId;
  const countValue = payload.itemCount ?? payload.count ?? (itemId ? 1 : 0);
  const itemCount = Number.isInteger(countValue) ? countValue : Number(countValue);
  const cooldown = payload.cooldown ?? {};
  const explicitKey = typeof payload.cooldownKey === 'string' && payload.cooldownKey.trim()
    ? payload.cooldownKey.trim()
    : (typeof cooldown.key === 'string' && cooldown.key.trim() ? cooldown.key.trim() : null);
  const key = explicitKey ?? (toolId && cellIndex != null ? `${toolId}_${cellIndex}` : null);
  const until = Number(payload.cooldownUntil ?? cooldown.until);
  const toolSlotIndex = Number.isInteger(payload.toolSlotIndex)
    ? payload.toolSlotIndex
    : (Number.isInteger(payload.slotIndex) ? payload.slotIndex : null);
  const toolItemId = typeof payload.toolItemId === 'string' && payload.toolItemId.trim()
    ? payload.toolItemId.trim()
    : null;
  const toolDurabilityCostValue = payload.toolDurabilityCost ?? payload.durabilityCost;
  const toolDurabilityCost = Number.isFinite(toolDurabilityCostValue)
    ? Math.max(0, Number(toolDurabilityCostValue))
    : (toolSlotIndex != null ? 1 : null);
  return {
    appliedAt: Number.isFinite(payload.appliedAt) ? payload.appliedAt : null,
    bonus: Number.isFinite(payload.bonus) ? payload.bonus : (toolId === 'mulch' ? 0.2 : 0),
    carryForwardType: typeof payload.carryForwardType === 'string' && payload.carryForwardType.trim()
      ? payload.carryForwardType.trim()
      : 'enriched',
    cellIndex,
    cooldown: {
      cellIndex,
      key,
      toolId,
      until,
    },
    itemCount,
    itemId,
    toolDurabilityCost,
    toolId,
    toolItemId,
    toolSlotIndex,
    wateredAt: Number.isFinite(payload.wateredAt)
      ? payload.wateredAt
      : (Number.isFinite(payload.appliedAt) ? payload.appliedAt : null),
  };
}

function normalizeAddItemPayload(payload = {}) {
  const itemId = typeof payload.itemId === 'string' && payload.itemId.trim()
    ? payload.itemId.trim()
    : null;
  const count = Number(payload.count ?? 1);
  const durability = Number(payload.durability);
  const maxDurability = Number(payload.maxDurability);
  return {
    count,
    durability: Number.isFinite(durability) ? durability : null,
    itemId,
    maxDurability: Number.isFinite(maxDurability) ? maxDurability : null,
    metadata: payload.metadata && typeof payload.metadata === 'object' && !Array.isArray(payload.metadata)
      ? cloneValue(payload.metadata)
      : {},
  };
}

function normalizeRepairMaterialPayload(value) {
  if (!Array.isArray(value)) return null;
  return value.map((material) => ({
    count: Number(material?.count ?? 1),
    itemId: typeof material?.itemId === 'string' && material.itemId.trim()
      ? material.itemId.trim()
      : null,
  }));
}

function normalizeRepairToolPayload(payload = {}) {
  const slotIndex = Number.isInteger(payload.slotIndex) ? payload.slotIndex : null;
  const itemId = typeof payload.itemId === 'string' && payload.itemId.trim()
    ? payload.itemId.trim()
    : (typeof payload.toolItemId === 'string' && payload.toolItemId.trim() ? payload.toolItemId.trim() : null);
  const materialPayload = hasOwn(payload, 'materialsConsumed')
    ? payload.materialsConsumed
    : (hasOwn(payload, 'repairCost') ? payload.repairCost : null);
  return {
    itemId,
    materialsConsumed: normalizeRepairMaterialPayload(materialPayload),
    slotIndex,
  };
}

function getAuthorityRepairCost(itemId) {
  return (AUTHORITY_REPAIR_COSTS[itemId] ?? []).map((material) => ({ ...material }));
}

function normalizeCraftItemPayload(payload = {}) {
  const recipeId = typeof payload.recipeId === 'string' && payload.recipeId.trim()
    ? payload.recipeId.trim()
    : null;
  const durabilityBonusValue = Number(payload.durabilityBonus ?? 0);
  return {
    durabilityBonus: Number.isFinite(durabilityBonusValue) ? durabilityBonusValue : null,
    masterwork: payload.masterwork === true,
    materialsConsumed: hasOwn(payload, 'materialsConsumed')
      ? normalizeRepairMaterialPayload(payload.materialsConsumed)
      : null,
    recipeId,
  };
}

function reducedCraftMaterialFloor(count) {
  return Math.max(1, Math.ceil(count * (1 - AUTHORITY_MAX_MATERIAL_REDUCTION)));
}

function resolveCraftMaterials(submitted, recipe) {
  const base = (recipe?.materials ?? []).map((material) => ({ ...material }));
  if (submitted == null) return base;
  if (!Array.isArray(submitted) || submitted.length !== base.length) return null;
  const submittedCounts = new Map();
  for (const material of submitted) {
    if (
      typeof material?.itemId !== 'string'
      || !Number.isInteger(material.count)
      || material.count <= 0
      || submittedCounts.has(material.itemId)
    ) {
      return null;
    }
    submittedCounts.set(material.itemId, material.count);
  }
  const resolved = [];
  for (const material of base) {
    const count = submittedCounts.get(material.itemId);
    if (!Number.isInteger(count) || count < reducedCraftMaterialFloor(material.count) || count > material.count) {
      return null;
    }
    resolved.push({ count, itemId: material.itemId });
  }
  return resolved;
}

function resolveCraftedDurability(recipe, durabilityBonus) {
  if (recipe?.output?.durability == null) return null;
  const bonus = Number.isInteger(durabilityBonus) ? durabilityBonus : 0;
  return recipe.output.durability + bonus;
}

function createAuthorityPantry(pantry = {}) {
  return Object.fromEntries(
    Object.entries(pantry ?? {}).filter(([cropId, count]) => (
      typeof cropId === 'string' && cropId && Number.isInteger(count) && count > 0
    )),
  );
}

function createAuthorityClaimedQuests(claimedQuests = {}) {
  return Object.fromEntries(
    Object.entries(claimedQuests ?? {}).filter(([questId, entry]) => (
      typeof questId === 'string' && questId && entry && typeof entry === 'object'
    )).map(([questId, entry]) => [questId, { choiceId: entry.choiceId ?? null }]),
  );
}

function createAuthorityActiveFestival(activeFestival) {
  if (!activeFestival?.id || !AUTHORITY_FESTIVALS[activeFestival.id]) return null;
  return {
    activitiesCompleted: [...new Set((activeFestival.activitiesCompleted ?? []).filter((id) => typeof id === 'string' && id))],
    id: activeFestival.id,
  };
}

function getAuthorityQuestRewards(questId, choiceId) {
  const quest = AUTHORITY_QUEST_REWARDS[questId];
  if (!quest) return null;
  const outcomeRewards = choiceId ? quest.outcomes?.[choiceId] : null;
  return (outcomeRewards ?? quest.rewards ?? []).map((reward) => ({ ...reward }));
}

function getAuthorityFestivalActivityRewards(festivalId, activityId) {
  const rewardType = AUTHORITY_FESTIVALS[festivalId]?.activities?.[activityId];
  if (!rewardType) return null;
  return (AUTHORITY_FESTIVAL_ACTIVITY_REWARDS[rewardType] ?? []).map((reward) => ({ ...reward }));
}

function grantAuthorityItemRewards(inventoryState, rewards = []) {
  let inventory = cloneAuthorityInventory(inventoryState);
  const itemTotals = {};
  let success = true;
  for (const reward of rewards) {
    if (reward?.type !== 'item' || typeof reward.id !== 'string' || !reward.id) continue;
    const amount = Math.max(1, Math.floor(Number(reward.amount ?? 1)));
    const result = addAuthorityInventoryItem(inventory, reward.id, amount);
    inventory = result.inventory;
    if (!result.success) success = false;
    itemTotals[reward.id] = getAuthorityInventoryItemCount(inventory, reward.id);
  }
  return { inventory, itemTotals, success };
}

function deriveAuthorityRecipes(pantry = {}) {
  return Object.entries(AUTHORITY_RECIPE_TABLE)
    .filter(([, crops]) => crops.every((cropId) => (pantry[cropId] ?? 0) > 0))
    .map(([recipeId]) => recipeId);
}

function repairMaterialsMatch(submitted, expected) {
  if (submitted == null) return true;
  if (
    submitted.length !== expected.length
    || submitted.some((material) => (
      typeof material.itemId !== 'string'
      || !Number.isInteger(material.count)
      || material.count <= 0
    ))
  ) {
    return false;
  }
  const key = (material) => `${material.itemId}:${material.count}`;
  return submitted.map(key).sort().join('|') === expected.map(key).sort().join('|');
}

function createMemoryLedgerStore() {
  const entries = [];
  return {
    async append(entry) {
      entries.push(cloneValue(entry));
    },
    entries,
  };
}

function createMemorySessionStore() {
  const sessions = new Map();
  return {
    async get(sessionId) {
      return cloneValue(sessions.get(sessionId));
    },
    async set(state) {
      sessions.set(state.sessionId, cloneValue(state));
      return cloneValue(state);
    },
    // Saves only if the stored session is still the one the update was built
    // from. Runs without awaiting, so it is atomic within this process.
    async compareAndSet(state, expected) {
      const current = sessions.get(state.sessionId);
      if (current && (current.tick !== expected.tick || current.checksum !== expected.checksum)) return false;
      sessions.set(state.sessionId, cloneValue(state));
      return true;
    },
    sessions,
  };
}

function createFileLedgerStore({
  directory = process.env.GOS_AUTHORITY_LEDGER_DIR ?? join(process.cwd(), '.garden-os-authority'),
  filename = 'ledger.jsonl',
} = {}) {
  const filePath = join(directory, filename);
  return {
    async append(entry) {
      await mkdir(directory, { recursive: true });
      await appendFile(filePath, `${stableStringify(entry)}\n`, 'utf8');
    },
    filePath,
  };
}

function resolveUpstashConfig({
  fetchFn = globalThis.fetch,
  token = process.env.GOS_AUTHORITY_REDIS_REST_TOKEN
    ?? process.env.UPSTASH_REDIS_REST_TOKEN
    ?? process.env.KV_REST_API_TOKEN,
  url = process.env.GOS_AUTHORITY_REDIS_REST_URL
    ?? process.env.UPSTASH_REDIS_REST_URL
    ?? process.env.KV_REST_API_URL,
} = {}) {
  return {
    fetchFn,
    token,
    url: typeof url === 'string' ? url.replace(/\/$/, '') : '',
  };
}

async function upstashCommand(config, command) {
  if (!config.url || !config.token) {
    throw new Error('Upstash REST URL and token are required.');
  }
  if (typeof config.fetchFn !== 'function') {
    throw new Error('fetch is required for Upstash REST storage.');
  }
  const response = await config.fetchFn(config.url, {
    body: JSON.stringify(command),
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.error) {
    throw new Error(body?.error ?? `Upstash command failed with HTTP ${response.status}.`);
  }
  return body?.result;
}

// Persistent keys expire so anonymous callers cannot grow storage without
// bound at owner cost. Override with env; 0 disables the expiry or cap.
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 60; // 60 days
const DEFAULT_LEDGER_MAX_ENTRIES = 20000;
const DEFAULT_SESSION_LEDGER_MAX_ENTRIES = 1000;
// Accepted acks are kept for idempotent retries; only the most recent ones
// are needed, so older entries are dropped to keep session state small.
const MAX_STORED_ACKS = 64;

function resolveNonNegativeIntEnv(name, fallback, env = process.env) {
  const parsed = Number.parseInt(env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

const SESSION_COMPARE_AND_SET_SCRIPT = [
  'local current = redis.call("GET", KEYS[1])',
  'if current then',
  '  local ok, saved = pcall(cjson.decode, current)',
  '  if not ok or tostring(saved.tick) ~= ARGV[2] or saved.checksum ~= ARGV[3] then return 0 end',
  'end',
  'if tonumber(ARGV[4]) > 0 then',
  '  redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[4])',
  'else',
  '  redis.call("SET", KEYS[1], ARGV[1])',
  'end',
  'return 1',
].join('\n');

function createUpstashSessionStore({
  keyPrefix = process.env.GOS_AUTHORITY_REDIS_PREFIX ?? 'gos:story-authority',
  ttlSeconds = resolveNonNegativeIntEnv('GOS_AUTHORITY_SESSION_TTL_SECONDS', DEFAULT_SESSION_TTL_SECONDS),
  ...configOptions
} = {}) {
  const config = resolveUpstashConfig(configOptions);
  const keyFor = (sessionId) => `${keyPrefix}:session:${sessionId}`;
  return {
    async get(sessionId) {
      if (!sessionId) return null;
      const result = await upstashCommand(config, ['GET', keyFor(sessionId)]);
      if (!result) return null;
      return JSON.parse(result);
    },
    async set(state) {
      if (!state?.sessionId) return null;
      const command = ['SET', keyFor(state.sessionId), stableStringify(state)];
      if (ttlSeconds > 0) command.push('EX', String(ttlSeconds));
      await upstashCommand(config, command);
      return cloneValue(state);
    },
    // Saves only if the stored session still has the tick and checksum the
    // update was built from, checked and written in one Redis script.
    async compareAndSet(state, expected) {
      if (!state?.sessionId) return false;
      const result = await upstashCommand(config, [
        'EVAL',
        SESSION_COMPARE_AND_SET_SCRIPT,
        '1',
        keyFor(state.sessionId),
        stableStringify(state),
        String(expected.tick),
        String(expected.checksum),
        String(ttlSeconds),
      ]);
      return Number(result) === 1;
    },
  };
}

function createUpstashLedgerStore({
  keyPrefix = process.env.GOS_AUTHORITY_REDIS_PREFIX ?? 'gos:story-authority',
  maxEntries = resolveNonNegativeIntEnv('GOS_AUTHORITY_LEDGER_MAX_ENTRIES', DEFAULT_LEDGER_MAX_ENTRIES),
  sessionMaxEntries = resolveNonNegativeIntEnv('GOS_AUTHORITY_SESSION_LEDGER_MAX_ENTRIES', DEFAULT_SESSION_LEDGER_MAX_ENTRIES),
  ttlSeconds = resolveNonNegativeIntEnv('GOS_AUTHORITY_SESSION_TTL_SECONDS', DEFAULT_SESSION_TTL_SECONDS),
  ...configOptions
} = {}) {
  const config = resolveUpstashConfig(configOptions);
  return {
    async append(entry) {
      const serialized = stableStringify(entry);
      await upstashCommand(config, ['RPUSH', `${keyPrefix}:ledger`, serialized]);
      if (maxEntries > 0) {
        await upstashCommand(config, ['LTRIM', `${keyPrefix}:ledger`, String(-maxEntries), '-1']);
      }
      if (entry?.sessionId) {
        const sessionLedgerKey = `${keyPrefix}:ledger:${entry.sessionId}`;
        await upstashCommand(config, ['RPUSH', sessionLedgerKey, serialized]);
        if (sessionMaxEntries > 0) {
          await upstashCommand(config, ['LTRIM', sessionLedgerKey, String(-sessionMaxEntries), '-1']);
        }
        if (ttlSeconds > 0) {
          await upstashCommand(config, ['EXPIRE', sessionLedgerKey, String(ttlSeconds)]);
        }
      }
    },
  };
}

function reduceStoryAction(data, payload, envelope) {
  if (envelope.type === ACTIONS.MARKET_TRADE) {
    const settlement = settleAuthorityMarketTrade(data, payload);
    if (!settlement.ok) return data;
    return {
      ...data,
      currency: { balance: settlement.balance },
      inventory: settlement.inventory,
      lastMarketTrade: marketTradeAckMetadata(settlement, getAuthorityInventoryItemCount),
    };
  }
  if (envelope.type === ACTIONS.ADD_ITEM) {
    const addition = normalizeAddItemPayload(payload);
    const inventory = createAuthorityInventory(data.inventory);
    const result = addAuthorityInventoryItem(inventory, addition.itemId, addition.count, {
      durability: addition.durability ?? undefined,
      maxDurability: addition.maxDurability ?? undefined,
      metadata: addition.metadata,
    });
    return {
      ...data,
      inventory: result.inventory,
      lastItemAddition: {
        addedCount: result.added,
        count: addition.count,
        durability: addition.durability ?? undefined,
        itemId: addition.itemId,
        maxDurability: addition.maxDurability ?? undefined,
        metadata: Object.keys(addition.metadata ?? {}).length ? addition.metadata : undefined,
        slotIndex: result.slotIndex,
        totalCount: getAuthorityInventoryItemCount(result.inventory, addition.itemId),
      },
    };
  }
  if (envelope.type === ACTIONS.APPLY_TOOL_INTERVENTION) {
    const intervention = normalizeToolInterventionPayload(payload);
    const grid = createAuthorityGrid(data.grid);
    const cell = grid[intervention.cellIndex];
    const nextCell = { ...cell };
    if (intervention.toolId === 'protect') {
      nextCell.protected = true;
    }
    if (intervention.toolId === 'mulch') {
      nextCell.carryForwardType = intervention.carryForwardType;
      nextCell.mulched = true;
      nextCell.interventionBonus = Math.min(1, Math.max(0, (nextCell.interventionBonus ?? 0) + intervention.bonus));
    }
    if (intervention.toolId === 'water') {
      nextCell.interventionBonus = Math.min(1, Math.max(0, (nextCell.interventionBonus ?? 0) + intervention.bonus));
      nextCell.lastWateredAt = intervention.wateredAt;
    }
    grid[intervention.cellIndex] = nextCell;

    const baseInventory = createAuthorityInventory(data.inventory);
    const itemCount = intervention.itemId ? Math.max(1, Math.floor(Number(intervention.itemCount ?? 1))) : 0;
    const itemRemoval = intervention.itemId
      ? removeAuthorityInventoryItem(baseInventory, intervention.itemId, itemCount)
      : { inventory: baseInventory, success: true };
    let inventory = itemRemoval.inventory;
    let toolUse = null;
    if (intervention.toolSlotIndex != null) {
      const beforeSlot = inventory.slots[intervention.toolSlotIndex];
      const toolResult = applyAuthorityToolDurability(
        inventory,
        intervention.toolSlotIndex,
        intervention.toolDurabilityCost ?? 1,
      );
      inventory = toolResult.inventory;
      const afterSlot = inventory.slots[intervention.toolSlotIndex];
      toolUse = {
        durability: Number.isFinite(afterSlot?.durability) ? afterSlot.durability : null,
        durabilityCost: intervention.toolDurabilityCost ?? 1,
        itemId: beforeSlot?.itemId ?? intervention.toolItemId ?? null,
        slotIndex: intervention.toolSlotIndex,
      };
    }
    const toolCooldowns = {
      ...createAuthorityCooldowns(data.toolCooldowns),
      [intervention.cooldown.key]: intervention.cooldown.until,
    };

    return {
      ...data,
      grid,
      inventory,
      lastToolIntervention: {
        appliedAt: intervention.appliedAt,
        bonus: ['mulch', 'water'].includes(intervention.toolId) ? intervention.bonus : 0,
        carryForwardType: intervention.toolId === 'mulch' ? intervention.carryForwardType : null,
        cellIndex: intervention.cellIndex,
        cooldown: intervention.cooldown,
        interventionBonus: nextCell.interventionBonus,
        itemCount,
        itemId: intervention.itemId,
        mulched: intervention.toolId === 'mulch' ? true : undefined,
        protected: intervention.toolId === 'protect' ? true : undefined,
        remainingCount: intervention.itemId
          ? getAuthorityInventoryItemCount(inventory, intervention.itemId)
          : null,
        toolDurability: toolUse?.durability ?? undefined,
        toolDurabilityCost: toolUse?.durabilityCost ?? undefined,
        toolId: intervention.toolId,
        toolItemId: toolUse?.itemId ?? undefined,
        toolSlotIndex: toolUse?.slotIndex ?? undefined,
        wateredAt: intervention.toolId === 'water' ? intervention.wateredAt : undefined,
      },
      toolCooldowns,
    };
  }
  if (envelope.type === ACTIONS.SET_DAMAGE) {
    const cellIndex = payload.cellIndex;
    const damageState = typeof payload.damageState === 'string' ? payload.damageState : null;
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      damageState,
    };
    return {
      ...data,
      grid,
      lastDamage: { cellIndex, damageState },
    };
  }
  if (envelope.type === ACTIONS.UPDATE_SOIL) {
    const cellIndex = payload.cellIndex;
    const soilFatigue = clampUnitNumber(payload.soilFatigue);
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      soilFatigue,
    };
    return {
      ...data,
      grid,
      lastSoil: { cellIndex, soilFatigue },
    };
  }
  if (envelope.type === ACTIONS.CARRY_FORWARD) {
    const cellIndex = payload.cellIndex;
    const carryForwardType = typeof payload.carryForwardType === 'string' ? payload.carryForwardType : null;
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      carryForwardType,
    };
    if (hasOwn(payload, 'mulched')) {
      grid[cellIndex].mulched = Boolean(payload.mulched);
    }
    return {
      ...data,
      grid,
      lastCarryForward: {
        carryForwardType,
        cellIndex,
        mulched: grid[cellIndex].mulched,
      },
    };
  }
  if (envelope.type === ACTIONS.PLANT_CROP) {
    const cellIndex = payload.cellIndex;
    const cropId = payload.cropId;
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      cropId,
      damageState: null,
    };
    return {
      ...data,
      grid,
      lastPlanting: { cellIndex, cropId },
    };
  }
  if (envelope.type === ACTIONS.REMOVE_CROP) {
    const cellIndex = payload.cellIndex;
    const grid = createAuthorityGrid(data.grid);
    const cropId = grid[cellIndex]?.cropId;
    const removedAt = Number.isFinite(payload.removedAt) ? payload.removedAt : null;
    grid[cellIndex] = {
      ...grid[cellIndex],
      cropId: null,
      damageState: null,
    };
    return {
      ...data,
      grid,
      lastRemoval: { cellIndex, cropId, removedAt },
    };
  }
  if (envelope.type === ACTIONS.SET_PROTECTION) {
    const cellIndex = payload.cellIndex;
    const protectedValue = Boolean(payload.protected);
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      protected: protectedValue,
    };
    return {
      ...data,
      grid,
      lastProtection: { cellIndex, protected: protectedValue },
    };
  }
  if (envelope.type === ACTIONS.WATER_CELL) {
    const cellIndex = payload.cellIndex;
    const bonus = Number.isFinite(payload.bonus) ? payload.bonus : 0;
    const wateredAt = Number.isFinite(payload.wateredAt) ? payload.wateredAt : null;
    const grid = createAuthorityGrid(data.grid);
    grid[cellIndex] = {
      ...grid[cellIndex],
      interventionBonus: Math.min(1, Math.max(0, (grid[cellIndex].interventionBonus ?? 0) + bonus)),
      lastWateredAt: wateredAt,
    };
    return {
      ...data,
      grid,
      lastWatering: {
        bonus,
        cellIndex,
        interventionBonus: grid[cellIndex].interventionBonus,
        wateredAt,
      },
    };
  }
  if (envelope.type === ACTIONS.HARVEST_CELL) {
    const cellIndex = payload.cellIndex;
    const grid = createAuthorityGrid(data.grid);
    const cropId = grid[cellIndex]?.cropId;
    const harvestedAt = Number.isFinite(payload.harvestedAt) ? payload.harvestedAt : null;
    grid[cellIndex] = createAuthorityCell();
    const pantry = createAuthorityPantry(data.pantry);
    pantry[cropId] = (pantry[cropId] ?? 0) + 1;
    const inventoryResult = addAuthorityInventoryItem(createAuthorityInventory(data.inventory), cropId, 1);
    const previousRecipes = new Set(Array.isArray(data.recipesCompleted) ? data.recipesCompleted : []);
    const recipesCompleted = [...new Set([...previousRecipes, ...deriveAuthorityRecipes(pantry)])];
    const newRecipes = recipesCompleted.filter((recipeId) => !previousRecipes.has(recipeId));
    return {
      ...data,
      grid,
      inventory: inventoryResult.inventory,
      lastHarvesting: {
        cellIndex,
        cropId,
        harvestedAt,
        newRecipes,
        pantryCount: pantry[cropId],
        totalCount: getAuthorityInventoryItemCount(inventoryResult.inventory, cropId),
        yieldCount: 1,
      },
      pantry,
      recipesCompleted,
    };
  }
  if (envelope.type === ACTIONS.COMPLETE_QUEST) {
    const questId = payload.questId;
    const choiceId = typeof payload.choiceId === 'string' && payload.choiceId ? payload.choiceId : null;
    const rewards = getAuthorityQuestRewards(questId, choiceId) ?? [];
    const grant = grantAuthorityItemRewards(data.inventory, rewards);
    return {
      ...data,
      claimedQuests: {
        ...createAuthorityClaimedQuests(data.claimedQuests),
        [questId]: { choiceId },
      },
      inventory: grant.inventory,
      lastQuestReward: {
        choiceId,
        completedAt: Number.isFinite(payload.completedAt) ? payload.completedAt : null,
        itemTotals: grant.itemTotals,
        questId,
        rewards,
      },
    };
  }
  if (envelope.type === ACTIONS.FESTIVAL_START) {
    const festivalId = payload.festivalId;
    return {
      ...data,
      activeFestival: { activitiesCompleted: [], id: festivalId },
      lastFestivalStart: { festivalId },
    };
  }
  if (envelope.type === ACTIONS.FESTIVAL_ACTIVITY) {
    const activeFestival = createAuthorityActiveFestival(data.activeFestival);
    const activityId = payload.activityId;
    const rewards = getAuthorityFestivalActivityRewards(activeFestival?.id, activityId) ?? [];
    const grant = grantAuthorityItemRewards(data.inventory, rewards);
    return {
      ...data,
      activeFestival: {
        activitiesCompleted: [...new Set([...(activeFestival?.activitiesCompleted ?? []), activityId])],
        id: activeFestival?.id ?? null,
      },
      inventory: grant.inventory,
      lastFestivalReward: {
        activityId,
        festivalId: activeFestival?.id ?? null,
        itemTotals: grant.itemTotals,
        rewards,
      },
    };
  }
  if (envelope.type === ACTIONS.FESTIVAL_END) {
    const activeFestival = createAuthorityActiveFestival(data.activeFestival);
    return {
      ...data,
      activeFestival: null,
      lastFestivalEnd: { festivalId: activeFestival?.id ?? null },
    };
  }
  if (envelope.type === ACTIONS.SET_SELECTED_CROP) {
    return {
      ...data,
      selectedCropId: payload.cropId ?? null,
    };
  }
  if (envelope.type === ACTIONS.SET_ACTIVE_TOOL) {
    return {
      ...data,
      activeTool: payload.toolId ?? null,
    };
  }
  if (envelope.type === ACTIONS.SET_COOLDOWN) {
    const cooldown = normalizeCooldownPayload(payload);
    return {
      ...data,
      lastCooldown: cooldown,
      toolCooldowns: {
        ...createAuthorityCooldowns(data.toolCooldowns),
        [cooldown.key]: cooldown.until,
      },
    };
  }
  if (envelope.type === ACTIONS.REMOVE_ITEM) {
    const inventory = createAuthorityInventory(data.inventory);
    const itemId = payload.itemId;
    const count = Math.max(1, Math.floor(Number(payload.count ?? 1)));
    const result = removeAuthorityInventoryItem(inventory, itemId, count);
    return {
      ...data,
      inventory: result.inventory,
      lastItemRemoval: {
        count,
        itemId,
        remainingCount: getAuthorityInventoryItemCount(result.inventory, itemId),
      },
    };
  }
  if (envelope.type === ACTIONS.USE_TOOL) {
    const inventory = createAuthorityInventory(data.inventory);
    const slotIndex = payload.slotIndex;
    const durabilityCost = Number.isFinite(payload.durabilityCost) ? Math.max(0, payload.durabilityCost) : 1;
    const beforeSlot = inventory.slots[slotIndex];
    const result = applyAuthorityToolDurability(inventory, slotIndex, durabilityCost);
    const afterSlot = result.inventory.slots[slotIndex];
    return {
      ...data,
      inventory: result.inventory,
      lastToolUse: {
        durability: Number.isFinite(afterSlot?.durability) ? afterSlot.durability : null,
        durabilityCost,
        itemId: beforeSlot?.itemId ?? null,
        slotIndex,
      },
    };
  }
  if (envelope.type === ACTIONS.REPAIR_TOOL) {
    const repair = normalizeRepairToolPayload(payload);
    let inventory = createAuthorityInventory(data.inventory);
    const beforeSlot = inventory.slots[repair.slotIndex];
    const repairCost = getAuthorityRepairCost(beforeSlot?.itemId);
    const materialsConsumed = [];
    const remainingMaterials = {};
    repairCost.forEach((material) => {
      const result = removeAuthorityInventoryItem(inventory, material.itemId, material.count);
      inventory = result.inventory;
      materialsConsumed.push({ count: material.count, itemId: material.itemId });
      remainingMaterials[material.itemId] = getAuthorityInventoryItemCount(inventory, material.itemId);
    });
    const result = repairAuthorityTool(inventory, repair.slotIndex);
    const afterSlot = result.inventory.slots[repair.slotIndex];
    return {
      ...data,
      inventory: result.inventory,
      lastToolRepair: {
        durability: Number.isFinite(afterSlot?.durability) ? afterSlot.durability : null,
        itemId: afterSlot?.itemId ?? beforeSlot?.itemId ?? repair.itemId ?? null,
        materialsConsumed,
        maxDurability: Number.isFinite(afterSlot?.maxDurability) ? afterSlot.maxDurability : null,
        remainingMaterials,
        slotIndex: repair.slotIndex,
      },
    };
  }
  if (envelope.type === ACTIONS.CRAFT_ITEM) {
    const craft = normalizeCraftItemPayload(payload);
    const recipe = AUTHORITY_CRAFTING_RECIPES[craft.recipeId];
    const materials = resolveCraftMaterials(craft.materialsConsumed, recipe) ?? [];
    let inventory = createAuthorityInventory(data.inventory);
    const materialsConsumed = [];
    const remainingMaterials = {};
    materials.forEach((material) => {
      const result = removeAuthorityInventoryItem(inventory, material.itemId, material.count);
      inventory = result.inventory;
      materialsConsumed.push({ count: material.count, itemId: material.itemId });
      remainingMaterials[material.itemId] = getAuthorityInventoryItemCount(inventory, material.itemId);
    });
    const durability = resolveCraftedDurability(recipe, craft.durabilityBonus);
    const outputItemId = recipe?.output?.itemId ?? null;
    const outputCount = recipe?.output?.count ?? 1;
    const result = addAuthorityInventoryItem(inventory, outputItemId, outputCount, {
      durability: durability ?? undefined,
      maxDurability: durability ?? undefined,
      metadata: craft.masterwork ? { masterwork: true } : {},
    });
    return {
      ...data,
      inventory: result.inventory,
      lastCrafting: {
        count: outputCount,
        durability,
        itemId: outputItemId,
        masterwork: craft.masterwork ? true : undefined,
        materialsConsumed,
        maxDurability: durability,
        recipeId: craft.recipeId,
        remainingMaterials,
        slotIndex: result.slotIndex,
        totalCount: getAuthorityInventoryItemCount(result.inventory, outputItemId),
      },
    };
  }
  if (envelope.type === ACTIONS.ZONE_CHANGED) {
    return applyZoneChange(data, payload);
  }
  if (envelope.type === ACTIONS.ACQUIRE_BED) {
    return applyAcquireBed(data, payload, { createGrid: createAuthorityGrid, removeItem: removeAuthorityInventoryItem });
  }
  if (envelope.type === ACTIONS.SWITCH_BED) {
    return applySwitchBed(data, payload, { createGrid: createAuthorityGrid });
  }

  return data;
}

function validateStoryActionPayload(envelope, state) {
  const grid = createAuthorityGrid(state?.data?.grid);
  const cellIndex = envelope.payload?.cellIndex;
  if (envelope?.type === ACTIONS.ZONE_CHANGED) {
    return validateZoneChange(state?.data, envelope.payload);
  }
  if (envelope?.type === ACTIONS.ACQUIRE_BED) {
    return validateAcquireBed(state?.data, envelope.payload, {
      getItemCount: (inventory, itemId) => getAuthorityInventoryItemCount(createAuthorityInventory(inventory), itemId),
    });
  }
  if (envelope?.type === ACTIONS.SWITCH_BED) {
    return validateSwitchBed(state?.data, envelope.payload);
  }
  if (envelope?.type === ACTIONS.MARKET_TRADE) {
    const settlement = settleAuthorityMarketTrade(state?.data, envelope.payload);
    if (!settlement.ok) return { code: settlement.code, message: settlement.message };
    return null;
  }
  if (envelope?.type === ACTIONS.ADD_ITEM) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Add item action cannot submit trusted inventory state.' };
    }
    const addition = normalizeAddItemPayload(envelope.payload);
    if (typeof addition.itemId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,79}$/.test(addition.itemId)) {
      return { code: 'BAD_ITEM_ID', message: 'Add item action requires a valid item id.' };
    }
    if (!Number.isInteger(addition.count) || addition.count <= 0 || addition.count > 99) {
      return { code: 'BAD_ITEM_COUNT', message: 'Add item action requires an integer count from 1 to 99.' };
    }
    if (
      (hasOwn(envelope.payload, 'durability') && (addition.durability == null || addition.durability < 0 || addition.durability > 500))
      || (hasOwn(envelope.payload, 'maxDurability') && (addition.maxDurability == null || addition.maxDurability < 0 || addition.maxDurability > 500))
    ) {
      return { code: 'BAD_DURABILITY', message: 'Add item action requires bounded durability values from 0 to 500.' };
    }
    const inventory = createAuthorityInventory(state?.data?.inventory);
    const preview = addAuthorityInventoryItem(inventory, addition.itemId, addition.count, {
      durability: addition.durability ?? undefined,
      maxDurability: addition.maxDurability ?? undefined,
      metadata: addition.metadata,
    });
    if (!preview.success) {
      return { code: 'INVENTORY_FULL', message: 'Add item action requires enough server-owned inventory space.' };
    }
    return null;
  }
  if (envelope?.type === ACTIONS.APPLY_TOOL_INTERVENTION) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Tool intervention cannot submit trusted inventory state.' };
    }
    if (hasOwn(envelope.payload, 'grid') || hasOwn(envelope.payload, 'cell') || hasOwn(envelope.payload, 'state')) {
      return { code: 'TRUSTED_CELL_PAYLOAD', message: 'Tool intervention cannot submit trusted cell state.' };
    }
    if (hasOwn(envelope.payload, 'interventionBonus')) {
      return { code: 'CLIENT_INTERVENTION_TOTAL', message: 'Tool intervention cannot submit trusted intervention totals.' };
    }
    const intervention = normalizeToolInterventionPayload(envelope.payload);
    if (!['protect', 'mulch', 'water'].includes(intervention.toolId)) {
      return { code: 'BAD_TOOL_INTERVENTION', message: 'Tool intervention requires protect, mulch, or water.' };
    }
    if (!Number.isInteger(intervention.cellIndex) || intervention.cellIndex < 0 || intervention.cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Tool intervention requires a valid starter-grid cell index.' };
    }
    if (['protect', 'water'].includes(intervention.toolId) && !grid[intervention.cellIndex]?.cropId) {
      return {
        code: 'CELL_EMPTY',
        message: intervention.toolId === 'water'
          ? 'Water intervention requires a planted crop.'
          : 'Protect intervention requires a planted crop.',
      };
    }
    if (
      hasOwn(envelope.payload, 'protected')
      && (envelope.payload.protected !== true || intervention.toolId !== 'protect')
    ) {
      return { code: 'BAD_PROTECTION_VALUE', message: 'Protect intervention requires protected true.' };
    }
    if (
      hasOwn(envelope.payload, 'mulched')
      && (envelope.payload.mulched !== true || intervention.toolId !== 'mulch')
    ) {
      return { code: 'BAD_MULCHED_VALUE', message: 'Mulch intervention requires mulched true.' };
    }
    if (
      hasOwn(envelope.payload, 'carryForwardType')
      && (
        intervention.toolId !== 'mulch'
        || typeof envelope.payload.carryForwardType !== 'string'
        || !envelope.payload.carryForwardType.trim()
      )
    ) {
      return { code: 'BAD_CARRY_FORWARD_TYPE', message: 'Mulch intervention requires a non-empty carryForwardType.' };
    }
    if (!Number.isFinite(intervention.bonus) || intervention.bonus < 0 || intervention.bonus > 1) {
      return { code: 'BAD_INTERVENTION_BONUS', message: 'Tool intervention requires a finite bonus from 0 to 1.' };
    }
    const expectedItemId = intervention.toolId === 'protect'
      ? 'pest_spray'
      : (intervention.toolId === 'mulch' ? 'mulch_bag' : null);
    if (expectedItemId && intervention.itemId !== expectedItemId) {
      return { code: 'ITEM_MISMATCH', message: 'Tool intervention item must match the selected tool.' };
    }
    if (!expectedItemId && (intervention.itemId !== null || intervention.itemCount !== 0)) {
      return { code: 'ITEM_MISMATCH', message: 'Water intervention cannot submit an item payload.' };
    }
    if (
      expectedItemId
      && (!Number.isInteger(intervention.itemCount) || intervention.itemCount <= 0 || intervention.itemCount > 99)
    ) {
      return { code: 'BAD_ITEM_COUNT', message: 'Tool intervention requires an integer item count from 1 to 99.' };
    }
    const cooldown = intervention.cooldown;
    const expectedKey = `${intervention.toolId}_${intervention.cellIndex}`;
    if (!cooldown.key || !COOLDOWN_KEY_RE.test(cooldown.key) || cooldown.key !== expectedKey) {
      return { code: 'BAD_COOLDOWN_KEY', message: 'Tool intervention cooldown key must match toolId and cellIndex.' };
    }
    if (!Number.isFinite(cooldown.until) || cooldown.until < 0) {
      return { code: 'BAD_COOLDOWN_UNTIL', message: 'Tool intervention requires a finite non-negative cooldown expiry.' };
    }
    if ('appliedAt' in (envelope.payload ?? {}) && envelope.payload.appliedAt !== null && !Number.isFinite(envelope.payload.appliedAt)) {
      return { code: 'BAD_APPLIED_AT', message: 'Tool intervention requires appliedAt to be a finite timestamp or null.' };
    }
    if ('wateredAt' in (envelope.payload ?? {}) && envelope.payload.wateredAt !== null && !Number.isFinite(envelope.payload.wateredAt)) {
      return { code: 'BAD_WATERED_AT', message: 'Tool intervention requires wateredAt to be a finite timestamp or null.' };
    }
    const hasToolDurabilityPayload = (
      hasOwn(envelope.payload, 'durabilityCost')
      || hasOwn(envelope.payload, 'slotIndex')
      || hasOwn(envelope.payload, 'toolDurabilityCost')
      || hasOwn(envelope.payload, 'toolItemId')
      || hasOwn(envelope.payload, 'toolSlotIndex')
    );
    if (hasToolDurabilityPayload && intervention.toolId !== 'water') {
      return { code: 'BAD_TOOL_DURABILITY_PAYLOAD', message: 'Only water interventions can submit tool durability.' };
    }
    if (hasToolDurabilityPayload) {
      if (!Number.isInteger(intervention.toolSlotIndex) || intervention.toolSlotIndex < 0) {
        return { code: 'BAD_TOOL_SLOT', message: 'Water intervention requires a valid tool slot index.' };
      }
      if (!Number.isFinite(intervention.toolDurabilityCost) || intervention.toolDurabilityCost < 0 || intervention.toolDurabilityCost > 100) {
        return { code: 'BAD_DURABILITY_COST', message: 'Water intervention requires a finite tool durability cost from 0 to 100.' };
      }
      const inventory = createAuthorityInventory(state?.data?.inventory);
      if (intervention.toolSlotIndex >= inventory.slots.length) {
        return { code: 'BAD_TOOL_SLOT', message: 'Water intervention tool slot is outside the server-owned inventory.' };
      }
      const toolSlot = inventory.slots[intervention.toolSlotIndex];
      if (!toolSlot) {
        return { code: 'MISSING_TOOL_SLOT', message: 'Water intervention requires a populated server-owned tool slot.' };
      }
      if (toolSlot.category !== AUTHORITY_ITEM_CATEGORIES.TOOLS) {
        return { code: 'NOT_TOOL', message: 'Water intervention requires a tool slot.' };
      }
      if (intervention.toolItemId && intervention.toolItemId !== toolSlot.itemId) {
        return { code: 'TOOL_MISMATCH', message: 'Water intervention tool id must match the server-owned tool slot.' };
      }
      if ((toolSlot.durability ?? 0) <= 0) {
        return { code: 'TOOL_BROKEN', message: 'Water intervention requires a usable tool.' };
      }
    }
    if (expectedItemId) {
      const inventory = createAuthorityInventory(state?.data?.inventory);
      if (getAuthorityInventoryItemCount(inventory, intervention.itemId) < intervention.itemCount) {
        return { code: 'NOT_ENOUGH_ITEM', message: 'Tool intervention requires enough server-owned inventory.' };
      }
    }
    return null;
  }
  if (envelope?.type === ACTIONS.SET_DAMAGE) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Damage action requires a valid starter-grid cell index.' };
    }
    if (
      envelope.payload?.damageState !== null
      && (typeof envelope.payload?.damageState !== 'string' || !envelope.payload.damageState.trim())
    ) {
      return { code: 'BAD_DAMAGE_STATE', message: 'Damage action requires damageState to be a non-empty string or null.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.UPDATE_SOIL) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Soil action requires a valid starter-grid cell index.' };
    }
    const soilFatigue = envelope.payload?.soilFatigue;
    if (!Number.isFinite(soilFatigue) || soilFatigue < 0 || soilFatigue > 1) {
      return { code: 'BAD_SOIL_FATIGUE', message: 'Soil action requires a finite soilFatigue from 0 to 1.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.CARRY_FORWARD) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Carry-forward action requires a valid starter-grid cell index.' };
    }
    if (!hasOwn(envelope.payload, 'carryForwardType') && !hasOwn(envelope.payload, 'mulched')) {
      return { code: 'BAD_CARRY_FORWARD_PAYLOAD', message: 'Carry-forward action requires carryForwardType or mulched.' };
    }
    if (
      hasOwn(envelope.payload, 'carryForwardType')
      && envelope.payload.carryForwardType !== null
      && (typeof envelope.payload.carryForwardType !== 'string' || !envelope.payload.carryForwardType.trim())
    ) {
      return { code: 'BAD_CARRY_FORWARD_TYPE', message: 'Carry-forward action requires carryForwardType to be a non-empty string or null.' };
    }
    if (hasOwn(envelope.payload, 'mulched') && typeof envelope.payload.mulched !== 'boolean') {
      return { code: 'BAD_MULCHED_VALUE', message: 'Carry-forward action requires mulched to be boolean.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.PLANT_CROP) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Plant action requires a valid starter-grid cell index.' };
    }
    if (typeof envelope.payload?.cropId !== 'string' || !envelope.payload.cropId.trim()) {
      return { code: 'BAD_CROP_ID', message: 'Plant action requires a crop id.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.REMOVE_CROP) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Remove crop action requires a valid starter-grid cell index.' };
    }
    if (!grid[cellIndex]?.cropId) {
      return { code: 'CELL_EMPTY', message: 'Remove crop action requires a planted crop.' };
    }
    if (
      typeof envelope.payload?.cropId === 'string'
      && envelope.payload.cropId
      && envelope.payload.cropId !== grid[cellIndex].cropId
    ) {
      return { code: 'CROP_MISMATCH', message: 'Remove crop action crop id must match the server-owned cell crop.' };
    }
    if ('removedAt' in (envelope.payload ?? {}) && envelope.payload.removedAt !== null && !Number.isFinite(envelope.payload.removedAt)) {
      return { code: 'BAD_REMOVED_AT', message: 'Remove crop action requires removedAt to be a finite timestamp or null.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.SET_PROTECTION) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Protection action requires a valid starter-grid cell index.' };
    }
    if (typeof envelope.payload?.protected !== 'boolean') {
      return { code: 'BAD_PROTECTION_VALUE', message: 'Protection action requires a boolean protected value.' };
    }
    if (envelope.payload.protected && !grid[cellIndex]?.cropId) {
      return { code: 'CELL_EMPTY', message: 'Protection action requires a planted crop.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.WATER_CELL) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Water action requires a valid starter-grid cell index.' };
    }
    if (!grid[cellIndex]?.cropId) {
      return { code: 'CELL_EMPTY', message: 'Water action requires a planted crop.' };
    }
    const bonus = envelope.payload?.bonus ?? 0;
    if (!Number.isFinite(bonus) || bonus < 0 || bonus > 1) {
      return { code: 'BAD_WATER_BONUS', message: 'Water action requires a finite bonus from 0 to 1.' };
    }
    if ('wateredAt' in (envelope.payload ?? {}) && envelope.payload.wateredAt !== null && !Number.isFinite(envelope.payload.wateredAt)) {
      return { code: 'BAD_WATERED_AT', message: 'Water action requires wateredAt to be a finite timestamp or null.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.HARVEST_CELL) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= grid.length) {
      return { code: 'BAD_CELL_INDEX', message: 'Harvest action requires a valid starter-grid cell index.' };
    }
    if (!grid[cellIndex]?.cropId) {
      return { code: 'CELL_EMPTY', message: 'Harvest action requires a planted crop.' };
    }
    const blockedKey = Object.keys(envelope.payload ?? {}).find((key) => BLOCKED_HARVEST_PAYLOAD_KEYS.has(key));
    if (blockedKey) {
      return { code: 'CLIENT_HARVEST_TOTAL', message: `Harvest action cannot submit trusted harvest field "${blockedKey}".` };
    }
    if (
      typeof envelope.payload?.cropId === 'string'
      && envelope.payload.cropId
      && envelope.payload.cropId !== grid[cellIndex].cropId
    ) {
      return { code: 'CROP_MISMATCH', message: 'Harvest action crop id must match the server-owned cell crop.' };
    }
    if ('harvestedAt' in (envelope.payload ?? {}) && envelope.payload.harvestedAt !== null && !Number.isFinite(envelope.payload.harvestedAt)) {
      return { code: 'BAD_HARVESTED_AT', message: 'Harvest action requires harvestedAt to be a finite timestamp or null.' };
    }
    const harvestPreview = addAuthorityInventoryItem(createAuthorityInventory(state?.data?.inventory), grid[cellIndex].cropId, 1);
    if (!harvestPreview.success) {
      return { code: 'INVENTORY_FULL', message: 'Harvest action requires enough server-owned inventory space for the harvested crop.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.SET_COOLDOWN) {
    const cooldown = normalizeCooldownPayload(envelope.payload);
    const derivedKey = cooldown.toolId && cooldown.cellIndex != null ? `${cooldown.toolId}_${cooldown.cellIndex}` : null;
    if (!cooldown.key || !COOLDOWN_KEY_RE.test(cooldown.key)) {
      return { code: 'BAD_COOLDOWN_KEY', message: 'Cooldown action requires a tool_cell key.' };
    }
    if (derivedKey && cooldown.key !== derivedKey) {
      return { code: 'BAD_COOLDOWN_KEY', message: 'Cooldown key must match toolId and cellIndex.' };
    }
    if (!Number.isFinite(cooldown.until) || cooldown.until < 0) {
      return { code: 'BAD_COOLDOWN_UNTIL', message: 'Cooldown action requires a finite non-negative expiry timestamp.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.USE_TOOL) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Tool use action cannot submit trusted inventory state.' };
    }
    const slotIndex = envelope.payload?.slotIndex;
    if (!Number.isInteger(slotIndex) || slotIndex < 0) {
      return { code: 'BAD_TOOL_SLOT', message: 'Tool use action requires a valid inventory slot index.' };
    }
    const durabilityCost = envelope.payload?.durabilityCost ?? 1;
    if (!Number.isFinite(durabilityCost) || durabilityCost < 0 || durabilityCost > 100) {
      return { code: 'BAD_DURABILITY_COST', message: 'Tool use action requires a finite durability cost from 0 to 100.' };
    }
    const inventory = createAuthorityInventory(state?.data?.inventory);
    if (slotIndex >= inventory.slots.length) {
      return { code: 'BAD_TOOL_SLOT', message: 'Tool use slot index is outside the server-owned inventory.' };
    }
    const slot = inventory.slots[slotIndex];
    if (!slot) {
      return { code: 'MISSING_TOOL_SLOT', message: 'Tool use action requires a populated server-owned tool slot.' };
    }
    if (slot.category !== 'tools') {
      return { code: 'NOT_TOOL', message: 'Tool use action requires a tool slot.' };
    }
    if (typeof envelope.payload?.itemId === 'string' && envelope.payload.itemId && envelope.payload.itemId !== slot.itemId) {
      return { code: 'TOOL_MISMATCH', message: 'Tool use item id must match the server-owned tool slot.' };
    }
    if ((slot.durability ?? 0) <= 0) {
      return { code: 'TOOL_BROKEN', message: 'Tool use action requires a usable tool.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.REPAIR_TOOL) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Tool repair action cannot submit trusted inventory state.' };
    }
    if (hasOwn(envelope.payload, 'restoredTo') || hasOwn(envelope.payload, 'durability') || hasOwn(envelope.payload, 'maxDurability')) {
      return { code: 'CLIENT_REPAIR_TOTAL', message: 'Tool repair action cannot submit trusted durability totals.' };
    }
    const repair = normalizeRepairToolPayload(envelope.payload);
    if (!Number.isInteger(repair.slotIndex) || repair.slotIndex < 0) {
      return { code: 'BAD_TOOL_SLOT', message: 'Tool repair action requires a valid inventory slot index.' };
    }
    const inventory = createAuthorityInventory(state?.data?.inventory);
    if (repair.slotIndex >= inventory.slots.length) {
      return { code: 'BAD_TOOL_SLOT', message: 'Tool repair slot index is outside the server-owned inventory.' };
    }
    const slot = inventory.slots[repair.slotIndex];
    if (!slot) {
      return { code: 'MISSING_TOOL_SLOT', message: 'Tool repair action requires a populated server-owned tool slot.' };
    }
    if (slot.category !== AUTHORITY_ITEM_CATEGORIES.TOOLS) {
      return { code: 'NOT_TOOL', message: 'Tool repair action requires a tool slot.' };
    }
    if (repair.itemId && repair.itemId !== slot.itemId) {
      return { code: 'TOOL_MISMATCH', message: 'Tool repair item id must match the server-owned tool slot.' };
    }
    const repairCost = getAuthorityRepairCost(slot.itemId);
    if (!repairCost.length) {
      return { code: 'NO_REPAIR_RECIPE', message: 'Tool repair action requires a known repair recipe.' };
    }
    if (!repairMaterialsMatch(repair.materialsConsumed, repairCost)) {
      return { code: 'REPAIR_COST_MISMATCH', message: 'Tool repair material payload must match the server repair recipe.' };
    }
    const missing = repairCost.find((material) => getAuthorityInventoryItemCount(inventory, material.itemId) < material.count);
    if (missing) {
      return { code: 'NOT_ENOUGH_ITEM', message: 'Tool repair action requires enough server-owned repair materials.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.COMPLETE_QUEST) {
    const blockedQuestKey = Object.keys(envelope.payload ?? {}).find((key) => BLOCKED_QUEST_PAYLOAD_KEYS.has(key));
    if (blockedQuestKey) {
      return { code: 'CLIENT_REWARD_PAYLOAD', message: `Quest completion cannot submit trusted reward field "${blockedQuestKey}".` };
    }
    const questId = envelope.payload?.questId;
    if (typeof questId !== 'string' || !AUTHORITY_QUEST_REWARDS[questId]) {
      return { code: 'BAD_QUEST_ID', message: 'Quest completion requires a known quest id.' };
    }
    const claimedQuests = createAuthorityClaimedQuests(state?.data?.claimedQuests);
    if (claimedQuests[questId]) {
      return { code: 'QUEST_ALREADY_CLAIMED', message: 'Quest rewards can be claimed once per quest.' };
    }
    const quest = AUTHORITY_QUEST_REWARDS[questId];
    const outcomeIds = Object.keys(quest.outcomes ?? {});
    const choiceId = envelope.payload?.choiceId;
    if (outcomeIds.length && (typeof choiceId !== 'string' || !quest.outcomes[choiceId])) {
      return { code: 'BAD_QUEST_CHOICE', message: 'Quest completion requires a valid outcome choice id.' };
    }
    if (!outcomeIds.length && choiceId != null) {
      return { code: 'BAD_QUEST_CHOICE', message: 'Quest completion cannot submit a choice for a quest without outcomes.' };
    }
    if ('completedAt' in (envelope.payload ?? {}) && envelope.payload.completedAt !== null && !Number.isFinite(envelope.payload.completedAt)) {
      return { code: 'BAD_COMPLETED_AT', message: 'Quest completion requires completedAt to be a finite timestamp or null.' };
    }
    const rewards = getAuthorityQuestRewards(questId, typeof choiceId === 'string' ? choiceId : null) ?? [];
    const grant = grantAuthorityItemRewards(state?.data?.inventory, rewards);
    if (!grant.success) {
      return { code: 'INVENTORY_FULL', message: 'Quest completion requires enough server-owned inventory space for item rewards.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.FESTIVAL_START) {
    const blockedFestivalKey = Object.keys(envelope.payload ?? {}).find((key) => BLOCKED_FESTIVAL_PAYLOAD_KEYS.has(key));
    if (blockedFestivalKey) {
      return { code: 'CLIENT_REWARD_PAYLOAD', message: `Festival start cannot submit trusted festival field "${blockedFestivalKey}".` };
    }
    const festivalId = envelope.payload?.festivalId;
    if (typeof festivalId !== 'string' || !AUTHORITY_FESTIVALS[festivalId]) {
      return { code: 'BAD_FESTIVAL_ID', message: 'Festival start requires a known festival id.' };
    }
    if (createAuthorityActiveFestival(state?.data?.activeFestival)) {
      return { code: 'FESTIVAL_ALREADY_ACTIVE', message: 'Festival start requires no active festival.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.FESTIVAL_ACTIVITY) {
    const blockedFestivalKey = Object.keys(envelope.payload ?? {}).find((key) => BLOCKED_FESTIVAL_PAYLOAD_KEYS.has(key));
    if (blockedFestivalKey) {
      return { code: 'CLIENT_REWARD_PAYLOAD', message: `Festival activity cannot submit trusted festival field "${blockedFestivalKey}".` };
    }
    const activeFestival = createAuthorityActiveFestival(state?.data?.activeFestival);
    if (!activeFestival) {
      return { code: 'NO_ACTIVE_FESTIVAL', message: 'Festival activity requires an active festival.' };
    }
    if (
      typeof envelope.payload?.festivalId === 'string'
      && envelope.payload.festivalId
      && envelope.payload.festivalId !== activeFestival.id
    ) {
      return { code: 'FESTIVAL_MISMATCH', message: 'Festival activity festival id must match the server-owned active festival.' };
    }
    const activityId = envelope.payload?.activityId;
    if (typeof activityId !== 'string' || !AUTHORITY_FESTIVALS[activeFestival.id]?.activities?.[activityId]) {
      return { code: 'BAD_ACTIVITY_ID', message: 'Festival activity requires a known activity for the active festival.' };
    }
    if (activeFestival.activitiesCompleted.includes(activityId)) {
      return { code: 'ACTIVITY_ALREADY_CLAIMED', message: 'Festival activity rewards can be claimed once per festival.' };
    }
    const rewards = getAuthorityFestivalActivityRewards(activeFestival.id, activityId) ?? [];
    const grant = grantAuthorityItemRewards(state?.data?.inventory, rewards);
    if (!grant.success) {
      return { code: 'INVENTORY_FULL', message: 'Festival activity requires enough server-owned inventory space for item rewards.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.FESTIVAL_END) {
    if (!createAuthorityActiveFestival(state?.data?.activeFestival)) {
      return { code: 'NO_ACTIVE_FESTIVAL', message: 'Festival end requires an active festival.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.CRAFT_ITEM) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Craft action cannot submit trusted inventory state.' };
    }
    const blockedCraftKey = Object.keys(envelope.payload ?? {}).find((key) => BLOCKED_CRAFT_PAYLOAD_KEYS.has(key));
    if (blockedCraftKey) {
      return { code: 'CLIENT_CRAFT_TOTAL', message: `Craft action cannot submit trusted crafted field "${blockedCraftKey}".` };
    }
    const craft = normalizeCraftItemPayload(envelope.payload);
    if (!craft.recipeId || !AUTHORITY_CRAFTING_RECIPES[craft.recipeId]) {
      return { code: 'BAD_RECIPE_ID', message: 'Craft action requires a known crafting recipe id.' };
    }
    const recipe = AUTHORITY_CRAFTING_RECIPES[craft.recipeId];
    const materials = resolveCraftMaterials(craft.materialsConsumed, recipe);
    if (!materials) {
      return { code: 'CRAFT_COST_MISMATCH', message: 'Craft action material payload must match the server crafting recipe.' };
    }
    if (hasOwn(envelope.payload, 'durabilityBonus')) {
      if (recipe.output.durability == null) {
        return { code: 'BAD_DURABILITY_BONUS', message: 'Craft action durability bonus requires a durable tool recipe.' };
      }
      if (
        !Number.isInteger(craft.durabilityBonus)
        || craft.durabilityBonus < 0
        || craft.durabilityBonus > AUTHORITY_MAX_CRAFTED_DURABILITY_BONUS
      ) {
        return { code: 'BAD_DURABILITY_BONUS', message: `Craft action requires an integer durability bonus from 0 to ${AUTHORITY_MAX_CRAFTED_DURABILITY_BONUS}.` };
      }
    }
    if (hasOwn(envelope.payload, 'masterwork') && typeof envelope.payload.masterwork !== 'boolean') {
      return { code: 'BAD_MASTERWORK_VALUE', message: 'Craft action requires masterwork to be boolean.' };
    }
    let inventory = createAuthorityInventory(state?.data?.inventory);
    const missing = materials.find((material) => getAuthorityInventoryItemCount(inventory, material.itemId) < material.count);
    if (missing) {
      return { code: 'NOT_ENOUGH_ITEM', message: 'Craft action requires enough server-owned crafting materials.' };
    }
    materials.forEach((material) => {
      inventory = removeAuthorityInventoryItem(inventory, material.itemId, material.count).inventory;
    });
    const durability = resolveCraftedDurability(recipe, craft.durabilityBonus);
    const preview = addAuthorityInventoryItem(inventory, recipe.output.itemId, recipe.output.count ?? 1, {
      durability: durability ?? undefined,
      maxDurability: durability ?? undefined,
      metadata: craft.masterwork ? { masterwork: true } : {},
    });
    if (!preview.success) {
      return { code: 'INVENTORY_FULL', message: 'Craft action requires enough server-owned inventory space for the crafted item.' };
    }
    return null;
  }

  if (envelope?.type === ACTIONS.REMOVE_ITEM) {
    if (hasOwn(envelope.payload, 'inventory') || hasOwn(envelope.payload, 'slots')) {
      return { code: 'TRUSTED_INVENTORY_PAYLOAD', message: 'Remove item action cannot submit trusted inventory state.' };
    }
    const itemId = envelope.payload?.itemId;
    if (typeof itemId !== 'string' || !itemId.trim()) {
      return { code: 'BAD_ITEM_ID', message: 'Remove item action requires an item id.' };
    }
    const count = envelope.payload?.count ?? 1;
    if (!Number.isInteger(count) || count <= 0 || count > 99) {
      return { code: 'BAD_ITEM_COUNT', message: 'Remove item action requires an integer count from 1 to 99.' };
    }
    const inventory = createAuthorityInventory(state?.data?.inventory);
    if (getAuthorityInventoryItemCount(inventory, itemId) < count) {
      return { code: 'NOT_ENOUGH_ITEM', message: 'Remove item action requires enough server-owned inventory.' };
    }
    return null;
  }

  return null;
}

function sessionSummary(state) {
  return {
    checksum: state.checksum,
    gameId: state.gameId,
    ledgerCursor: state.ledger?.cursor ?? '0',
    sessionId: state.sessionId,
    stateVersion: state.version,
    tick: state.tick,
  };
}

function ledgerActionEntry({ ack, duplicate, envelope, previousState, serverTime, state }) {
  return {
    accepted: ack.accepted,
    actionId: envelope?.id ?? ack.actionId,
    checksum: ack.checksum,
    duplicate: Boolean(duplicate),
    idempotencyKey: envelope?.idempotencyKey ?? null,
    nextTick: state.tick,
    previousChecksum: previousState?.checksum ?? null,
    recordType: 'action',
    rejection: ack.rejection ?? null,
    serverTime,
    sessionId: ack.sessionId,
    signature: ack.signature,
  };
}

function createRejectedAck({
  actionId = 'unknown',
  actionType,
  checksum = 'unavailable',
  code,
  message,
  serverTime,
  sessionId = 'unknown',
  stateVersion = 1,
  tick = 0,
}, secret) {
  return signAck({
    accepted: false,
    actionId,
    actionType,
    checksum,
    rejection: { code, message },
    serverTime,
    sessionId,
    stateVersion,
    tick,
  }, secret);
}

function keepRecentAcks(acks = {}) {
  const keys = Object.keys(acks);
  if (keys.length <= MAX_STORED_ACKS) return acks;
  const kept = {};
  for (const key of keys.slice(-MAX_STORED_ACKS)) kept[key] = acks[key];
  return kept;
}

function createAuthorityService({
  ledgerStore = createMemoryLedgerStore(),
  now = Date.now,
  secret = process.env.GOS_AUTHORITY_HMAC_SECRET,
  sessionIdFactory = randomUUID,
  sessionStore = createMemorySessionStore(),
} = {}) {
  const hmacSecret = normalizeSecret(secret);

  async function createSession(body = {}) {
    const serverTime = isoNow(now);
    const blockedKey = Object.keys(body ?? {}).find((key) => BLOCKED_SESSION_KEYS.has(key));
    if (blockedKey) {
      return {
        ok: false,
        rejection: {
          code: 'TRUSTED_SESSION_PAYLOAD',
          message: `Session request cannot include trusted state field "${blockedKey}".`,
        },
      };
    }
    if (body.sessionId !== undefined && !isValidSessionId(body.sessionId)) {
      return {
        ok: false,
        rejection: {
          code: 'BAD_SESSION_ID',
          message: 'Session id must be 8-128 characters of letters, numbers, ".", "_", ":", or "-".',
        },
      };
    }
    if (body.seed !== undefined && (typeof body.seed !== 'string' || body.seed.length > MAX_SEED_LENGTH)) {
      return {
        ok: false,
        rejection: {
          code: 'BAD_SEED',
          message: `Session seed must be a string of at most ${MAX_SEED_LENGTH} characters.`,
        },
      };
    }
    if (body.gameId !== undefined && normalizeRequestedGameId(body.gameId) === null) {
      return {
        ok: false,
        rejection: {
          code: 'BAD_GAME_ID',
          message: `Game id must be a non-empty string of at most ${MAX_GAME_ID_LENGTH} characters.`,
        },
      };
    }
    const sessionId = body.sessionId || sessionIdFactory();
    const existingState = body.sessionId ? await sessionStore.get(sessionId) : null;
    if (existingState) {
      return {
        ok: true,
        session: sessionSummary(existingState),
      };
    }
    const state = createEngineState({
      data: createInitialAuthorityData(),
      gameId: body.gameId ?? DEFAULT_GAME_ID,
      seed: body.seed ?? `garden-os:${sessionId}`,
      sessionId,
      now: serverTime,
    });
    await sessionStore.set(state);
    await ledgerStore.append({
      checksum: state.checksum,
      gameId: state.gameId,
      recordType: 'session',
      seed: state.seed,
      serverTime,
      sessionId,
      tick: state.tick,
    });
    return {
      ok: true,
      session: sessionSummary(state),
    };
  }

  async function getSessionState(envelope) {
    if (!isValidSessionId(envelope?.sessionId)) return null;
    let state = await sessionStore.get(envelope.sessionId);
    if (!state) {
      state = createEngineState({
        data: createInitialAuthorityData(),
        gameId: normalizeRequestedGameId(envelope.gameId) ?? DEFAULT_GAME_ID,
        seed: `garden-os:${envelope.sessionId}`,
        sessionId: envelope.sessionId,
        now: isoNow(now),
      });
      await sessionStore.set(state);
    }
    return state;
  }

  async function applyAction(envelope = {}) {
    const previousState = await getSessionState(envelope);
    if (!previousState) {
      const ack = createRejectedAck({
        actionId: envelope?.id,
        actionType: envelope?.type,
        code: 'BAD_SESSION',
        message: 'A valid session id is required.',
        serverTime: isoNow(now),
        sessionId: envelope?.sessionId,
      }, hmacSecret);
      return { ack, ok: false, session: null };
    }

    const serverTime = isoNow(now);
    const ackKey = envelope?.idempotencyKey ?? envelope?.id;
    const duplicateAck = ackKey ? previousState.ledger?.acks?.[ackKey] : null;
    if (duplicateAck) {
      const signedAck = signAck(duplicateAck, hmacSecret);
      await ledgerStore.append(ledgerActionEntry({
        ack: signedAck,
        duplicate: true,
        envelope,
        previousState,
        serverTime,
        state: previousState,
      }));
      return { ack: signedAck, duplicate: true, ok: signedAck.accepted, session: sessionSummary(previousState) };
    }

    if (!ROUTED_ACTION_TYPES.has(envelope?.type)) {
      const ack = createRejectedAck({
        actionId: envelope?.id,
        actionType: envelope?.type,
        checksum: previousState.checksum,
        code: 'UNSUPPORTED_ACTION_TYPE',
        message: 'Action type is not routed through Story Mode authority yet.',
        serverTime,
        sessionId: previousState.sessionId,
        stateVersion: previousState.version,
        tick: previousState.tick,
      }, hmacSecret);
      await ledgerStore.append(ledgerActionEntry({
        ack,
        duplicate: false,
        envelope,
        previousState,
        serverTime,
        state: previousState,
      }));
      return { ack, duplicate: false, ok: false, session: sessionSummary(previousState) };
    }

    const payloadError = validateStoryActionPayload(envelope, previousState);
    if (payloadError) {
      const ack = createRejectedAck({
        actionId: envelope?.id,
        actionType: envelope?.type,
        checksum: previousState.checksum,
        code: payloadError.code,
        message: payloadError.message,
        serverTime,
        sessionId: previousState.sessionId,
        stateVersion: previousState.version,
        tick: previousState.tick,
      }, hmacSecret);
      await ledgerStore.append(ledgerActionEntry({
        ack,
        duplicate: false,
        envelope,
        previousState,
        serverTime,
        state: previousState,
      }));
      return { ack, duplicate: false, ok: false, session: sessionSummary(previousState) };
    }

    const result = applyAuthoritativeAction(previousState, envelope, reduceStoryAction, { now: serverTime });
    const signedAck = signAck(result.ack, hmacSecret);
    const nextState = {
      ...result.state,
      ledger: {
        ...(result.state.ledger ?? { acks: {}, cursor: '0', entries: [] }),
        acks: { ...(result.state.ledger?.acks ?? {}) },
      },
    };
    if (ackKey && signedAck.accepted) {
      nextState.ledger.acks[ackKey] = signedAck;
    }
    nextState.ledger.acks = keepRecentAcks(nextState.ledger.acks);
    const saved = typeof sessionStore.compareAndSet === 'function'
      ? await sessionStore.compareAndSet(nextState, { checksum: previousState.checksum, tick: previousState.tick })
      : (await sessionStore.set(nextState), true);
    if (!saved) {
      const ack = createRejectedAck({
        actionId: envelope?.id,
        actionType: envelope?.type,
        checksum: previousState.checksum,
        code: 'SESSION_CHANGED',
        message: 'The session changed while this action was applied. Refresh and retry.',
        serverTime,
        sessionId: previousState.sessionId,
        stateVersion: previousState.version,
        tick: previousState.tick,
      }, hmacSecret);
      await ledgerStore.append(ledgerActionEntry({
        ack,
        duplicate: false,
        envelope,
        previousState,
        serverTime,
        state: previousState,
      }));
      return { ack, duplicate: false, ok: false, session: sessionSummary(previousState) };
    }
    await ledgerStore.append(ledgerActionEntry({
      ack: signedAck,
      duplicate: result.duplicate,
      envelope,
      previousState,
      serverTime,
      state: nextState,
    }));
    return {
      ack: signedAck,
      duplicate: result.duplicate,
      ok: signedAck.accepted,
      session: sessionSummary(nextState),
    };
  }

  async function verifyAck(ack) {
    return {
      ok: true,
      verified: verifyAuthorityAckSignature(ack, hmacSecret),
    };
  }

  return {
    applyAction,
    createSession,
    ledgerStore,
    sessions: sessionStore.sessions ?? null,
    sessionStore,
    verifyAck,
  };
}

export {
  ACK_SIGNATURE_PREFIX,
  AUTHORITY_CRAFTING_RECIPES,
  AUTHORITY_REPAIR_COSTS,
  createAuthorityService,
  createFileLedgerStore,
  createMemoryLedgerStore,
  createMemorySessionStore,
  createUpstashLedgerStore,
  createUpstashSessionStore,
  signAuthorityAck,
  upstashCommand,
  verifyAuthorityAckSignature,
};
