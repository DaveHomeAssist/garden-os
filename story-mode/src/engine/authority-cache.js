import { isPersistentSaveTarget } from '../game/save-target.js';
import { createActionEnvelope } from './authoritative-engine.js';
import { isModdedQuest } from '../content/content-registry.js';
import { asSafeStorage, readGlobalIndexedDB, safeLocalStorage } from '../game/safe-storage.js';

const DB_NAME = 'gos-story-authority-v1';
const DB_VERSION = 1;
const STORES = {
  ACKS: 'acks',
  META: 'meta',
  OUTBOUND: 'outbound',
  SNAPSHOTS: 'snapshots',
};
const SESSION_POINTER_PREFIX = 'gos-story-authority-session';
const AUTHORITY_URL_KEY = 'gos-story-authority-url';
const AUTHORITY_META_NAME = 'garden-os-authority-url';
const BUILD_AUTHORITY_URL = import.meta.env?.VITE_GARDEN_OS_AUTHORITY_URL ?? null;
const AUTHORITY_ROUTED_REMOVE_ITEM_IDS = new Set(['fertilizer_bag', 'mulch_bag', 'pest_spray']);
// ADD_ITEM is not routed: the authority grants items only through its own
// checked actions, and foraging reports itself with FORAGE.
const ROUTED_ACTION_TYPES = new Set(['ACQUIRE_BED', 'APPLY_TOOL_INTERVENTION', 'CARRY_FORWARD', 'COMPLETE_QUEST', 'CRAFT_ITEM', 'FESTIVAL_ACTIVITY', 'FESTIVAL_END', 'FESTIVAL_START', 'FORAGE', 'HARVEST_CELL', 'MARKET_TRADE', 'PLANT_CROP', 'REMOVE_CROP', 'REMOVE_ITEM', 'REPAIR_TOOL', 'SET_ACTIVE_TOOL', 'SET_COOLDOWN', 'SET_DAMAGE', 'SET_PROTECTION', 'SET_SELECTED_CROP', 'SWITCH_BED', 'UPDATE_SOIL', 'USE_TOOL', 'WATER_CELL', 'ZONE_CHANGED']);
const MAX_DRAIN_ACTIONS = 20;

function cloneValue(value) {
  return value == null ? value : structuredClone(value);
}

function isoNow(now = Date.now) {
  const value = typeof now === 'function' ? now() : now;
  return new Date(value).toISOString();
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionStore(db, storeName, mode = 'readonly') {
  return db.transaction(storeName, mode).objectStore(storeName);
}

function storeKey(sessionId, id) {
  return `${sessionId}:${id}`;
}

function isValidSnapshot(record, sessionId) {
  return (
    record
    && record.sessionId === sessionId
    && record.state
    && typeof record.state === 'object'
  );
}

// H2: never-throwing storage; blocked third-party storage falls back to memory.
function getStorage(storage = safeLocalStorage) {
  return asSafeStorage(storage);
}

function getGlobalIndexedDB(indexedDB = readGlobalIndexedDB()) {
  return indexedDB && typeof indexedDB.open === 'function' ? indexedDB : null;
}

function normalizeAuthorityUrl(url) {
  return typeof url === 'string' && url.trim() ? url.trim().replace(/\/$/, '') : null;
}

function sessionPointerKey(slot) {
  return isPersistentSaveTarget(slot) ? `${SESSION_POINTER_PREFIX}-${slot}` : null;
}

function randomSessionId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto?.getRandomValues?.(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function ensureSessionPointer(slot, storage = safeLocalStorage) {
  const safeStorage = getStorage(storage);
  const key = sessionPointerKey(slot);
  if (!key) return null;
  const existing = safeStorage?.getItem(key);
  if (existing) return existing;
  const sessionId = randomSessionId();
  safeStorage?.setItem(key, sessionId);
  return sessionId;
}

function resolveAuthorityUrl({
  authorityUrl,
  document = globalThis.document,
  globalScope = globalThis,
  storage = safeLocalStorage,
} = {}) {
  const explicit = normalizeAuthorityUrl(authorityUrl);
  if (explicit) return explicit;

  const configured = normalizeAuthorityUrl(getStorage(storage)?.getItem(AUTHORITY_URL_KEY));
  if (configured) return configured;

  const runtimeGlobal = normalizeAuthorityUrl(globalScope?.GARDEN_OS_AUTHORITY_URL);
  if (runtimeGlobal) return runtimeGlobal;

  const metaUrl = normalizeAuthorityUrl(
    document?.querySelector?.(`meta[name="${AUTHORITY_META_NAME}"]`)?.getAttribute?.('content'),
  );
  if (metaUrl) return metaUrl;

  return normalizeAuthorityUrl(BUILD_AUTHORITY_URL);
}

function isAuthorityRoutedAction(action) {
  // Content-pack quests are player-installed data; the authority cannot vouch
  // for their rewards, so their completions stay local and unsigned.
  if (action?.type === 'COMPLETE_QUEST' && isModdedQuest(action.payload?.questId)) return false;
  if (action?.type === 'REMOVE_ITEM') {
    return AUTHORITY_ROUTED_REMOVE_ITEM_IDS.has(action.payload?.itemId);
  }
  return ROUTED_ACTION_TYPES.has(action?.type);
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function buildAuthorityEnvelope(action, state, {
  clientSeq,
  now = Date.now,
  sessionId,
} = {}) {
  return createActionEnvelope({
    clientSentAt: isoNow(now),
    clientSeq,
    expectedTick: state?.authorityTick,
    id: `${sessionId}:${clientSeq}:${action.type}`,
    idempotencyKey: `${sessionId}:${clientSeq}:${action.type}`,
    payload: action.payload ?? {},
    sessionId,
    type: action.type,
  });
}

function clonePosition(value) {
  if (!value || typeof value !== 'object') return null;
  const x = Number(value.x);
  const z = Number(value.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z };
}

function inferAckActionType(ack) {
  if (typeof ack?.actionType === 'string') return ack.actionType;
  const actionId = String(ack?.actionId ?? '');
  if (actionId.endsWith(':ACQUIRE_BED')) return 'ACQUIRE_BED';
  if (actionId.endsWith(':ADD_ITEM')) return 'ADD_ITEM';
  if (actionId.endsWith(':SWITCH_BED')) return 'SWITCH_BED';
  if (actionId.endsWith(':APPLY_TOOL_INTERVENTION')) return 'APPLY_TOOL_INTERVENTION';
  if (actionId.endsWith(':COMPLETE_QUEST')) return 'COMPLETE_QUEST';
  if (actionId.endsWith(':CRAFT_ITEM')) return 'CRAFT_ITEM';
  if (actionId.endsWith(':FESTIVAL_ACTIVITY')) return 'FESTIVAL_ACTIVITY';
  if (actionId.endsWith(':FESTIVAL_END')) return 'FESTIVAL_END';
  if (actionId.endsWith(':FESTIVAL_START')) return 'FESTIVAL_START';
  if (actionId.endsWith(':MARKET_TRADE')) return 'MARKET_TRADE';
  if (actionId.endsWith(':PLANT_CROP')) return 'PLANT_CROP';
  if (actionId.endsWith(':REMOVE_CROP')) return 'REMOVE_CROP';
  if (actionId.endsWith(':REMOVE_ITEM')) return 'REMOVE_ITEM';
  if (actionId.endsWith(':REPAIR_TOOL')) return 'REPAIR_TOOL';
  if (actionId.endsWith(':HARVEST_CELL')) return 'HARVEST_CELL';
  if (actionId.endsWith(':SET_DAMAGE')) return 'SET_DAMAGE';
  if (actionId.endsWith(':SET_SELECTED_CROP')) return 'SET_SELECTED_CROP';
  if (actionId.endsWith(':SET_ACTIVE_TOOL')) return 'SET_ACTIVE_TOOL';
  if (actionId.endsWith(':SET_COOLDOWN')) return 'SET_COOLDOWN';
  if (actionId.endsWith(':SET_PROTECTION')) return 'SET_PROTECTION';
  if (actionId.endsWith(':UPDATE_SOIL')) return 'UPDATE_SOIL';
  if (actionId.endsWith(':CARRY_FORWARD')) return 'CARRY_FORWARD';
  if (actionId.endsWith(':USE_TOOL')) return 'USE_TOOL';
  if (actionId.endsWith(':WATER_CELL')) return 'WATER_CELL';
  if (actionId.endsWith(':ZONE_CHANGED')) return 'ZONE_CHANGED';
  return null;
}

function samePosition(left, right) {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.x === right.x && left.z === right.z;
}

function getInventoryItemCount(inventoryState, itemId) {
  return (inventoryState?.slots ?? []).reduce((total, slot) => (
    slot?.itemId === itemId ? total + Number(slot.count ?? 0) : total
  ), 0);
}

function sameToolIntervention(intervention, currentState) {
  const toolId = intervention?.toolId;
  const cellIndex = Number(intervention?.cellIndex);
  if (!['protect', 'mulch', 'water'].includes(toolId) || !Number.isInteger(cellIndex)) return false;
  const cell = currentState?.season?.grid?.[cellIndex];
  if (!cell) return false;

  if (toolId === 'protect' && Boolean(cell.protected) !== Boolean(intervention.protected)) return false;
  if (toolId === 'mulch') {
    if (Boolean(cell.mulched) !== Boolean(intervention.mulched)) return false;
    if ((cell.carryForwardType ?? null) !== (intervention.carryForwardType ?? null)) return false;
    if (Number(cell.interventionBonus ?? 0) !== Number(intervention.interventionBonus ?? 0)) return false;
  }
  if (toolId === 'water') {
    const wateredAt = Number.isFinite(intervention.wateredAt) ? intervention.wateredAt : null;
    if (Number(cell.interventionBonus ?? 0) !== Number(intervention.interventionBonus ?? 0)) return false;
    if ((cell.lastWateredAt ?? null) !== wateredAt) return false;
  }

  const cooldown = intervention.cooldown ?? {};
  if (typeof cooldown.key === 'string' && Number.isFinite(cooldown.until)) {
    if ((currentState?.season?.toolCooldowns?.[cooldown.key] ?? 0) !== cooldown.until) return false;
  }

  const toolSlotIndex = Number(intervention.toolSlotIndex);
  const toolDurability = Number(intervention.toolDurability);
  if (Number.isInteger(toolSlotIndex) && Number.isFinite(toolDurability)) {
    const slot = currentState?.campaign?.inventory?.slots?.[toolSlotIndex];
    if (!slot) return false;
    if (typeof intervention.toolItemId === 'string' && intervention.toolItemId && slot.itemId !== intervention.toolItemId) {
      return false;
    }
    if (Number(slot.durability ?? 0) !== toolDurability) return false;
  }

  const itemId = typeof intervention.itemId === 'string' ? intervention.itemId : null;
  const remainingCount = Number(intervention.remainingCount);
  if (itemId && Number.isFinite(remainingCount)) {
    return getInventoryItemCount(currentState?.campaign?.inventory, itemId) <= remainingCount;
  }
  return true;
}

function authorityAckToStoreAction(ack, currentState = null, record = null) {
  if (!ack?.accepted) return null;
  const data = ack.authoritativePatch?.data;
  if (!data || typeof data !== 'object') return null;
  const actionType = inferAckActionType(ack);

  if (actionType === 'PLANT_CROP') {
    const planting = data.lastPlanting;
    const cellIndex = Number(planting?.cellIndex);
    const cropId = typeof planting?.cropId === 'string' ? planting.cropId : null;
    if (!Number.isInteger(cellIndex) || !cropId) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if (currentCell?.cropId === cropId && (currentCell.damageState ?? null) === null) return null;
    return {
      meta: { authorityAck: true },
      payload: { cellIndex, cropId },
      type: 'PLANT_CROP',
    };
  }

  if (actionType === 'APPLY_TOOL_INTERVENTION') {
    const intervention = data.lastToolIntervention;
    const toolId = typeof intervention?.toolId === 'string' ? intervention.toolId : null;
    const cellIndex = Number(intervention?.cellIndex);
    const itemId = typeof intervention?.itemId === 'string' ? intervention.itemId : null;
    const remainingCount = Number(intervention?.remainingCount);
    if (!['protect', 'mulch', 'water'].includes(toolId) || !Number.isInteger(cellIndex)) return null;
    if (sameToolIntervention(intervention, currentState)) return null;
    const currentCount = itemId ? getInventoryItemCount(currentState?.campaign?.inventory, itemId) : 0;
    const itemCount = itemId && Number.isFinite(remainingCount)
      ? Math.max(0, currentCount - remainingCount)
      : Number(intervention?.itemCount ?? 0);
    return {
      meta: { authorityAck: true },
      payload: {
        appliedAt: Number.isFinite(intervention?.appliedAt) ? intervention.appliedAt : undefined,
        bonus: Number.isFinite(intervention?.bonus) ? intervention.bonus : undefined,
        carryForwardType: intervention?.carryForwardType ?? undefined,
        cellIndex,
        cooldown: intervention?.cooldown ?? undefined,
        cooldownUntil: intervention?.cooldown?.until,
        interventionBonus: Number.isFinite(intervention?.interventionBonus) ? intervention.interventionBonus : undefined,
        itemCount,
        itemId,
        mulched: typeof intervention?.mulched === 'boolean' ? intervention.mulched : undefined,
        protected: typeof intervention?.protected === 'boolean' ? intervention.protected : undefined,
        toolDurability: Number.isFinite(intervention?.toolDurability) ? intervention.toolDurability : undefined,
        toolDurabilityCost: Number.isFinite(intervention?.toolDurabilityCost) ? intervention.toolDurabilityCost : undefined,
        toolId,
        toolItemId: typeof intervention?.toolItemId === 'string' ? intervention.toolItemId : undefined,
        toolSlotIndex: Number.isInteger(intervention?.toolSlotIndex) ? intervention.toolSlotIndex : undefined,
        wateredAt: Number.isFinite(intervention?.wateredAt) ? intervention.wateredAt : undefined,
      },
      type: 'APPLY_TOOL_INTERVENTION',
    };
  }

  if (actionType === 'REMOVE_CROP') {
    const removal = data.lastRemoval;
    const cellIndex = Number(removal?.cellIndex);
    const cropId = typeof removal?.cropId === 'string' ? removal.cropId : null;
    const removedAt = Number.isFinite(removal?.removedAt) ? removal.removedAt : null;
    if (!Number.isInteger(cellIndex) || !cropId) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if (!currentCell?.cropId) return null;
    if (currentCell.cropId !== cropId) return null;
    return {
      meta: { authorityAck: true },
      payload: { cellIndex, cropId, removedAt },
      type: 'REMOVE_CROP',
    };
  }

  if (actionType === 'SET_PROTECTION') {
    const protection = data.lastProtection;
    const cellIndex = Number(protection?.cellIndex);
    if (!Number.isInteger(cellIndex) || typeof protection?.protected !== 'boolean') return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if (!currentCell) return null;
    if (Boolean(currentCell.protected) === protection.protected) return null;
    return {
      meta: { authorityAck: true },
      payload: { cellIndex, protected: protection.protected },
      type: 'SET_PROTECTION',
    };
  }

  if (actionType === 'SET_DAMAGE') {
    const damage = data.lastDamage;
    const cellIndex = Number(damage?.cellIndex);
    const damageState = typeof damage?.damageState === 'string' ? damage.damageState : null;
    if (!Number.isInteger(cellIndex)) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if ((currentCell?.damageState ?? null) === damageState) return null;
    return {
      meta: { authorityAck: true },
      payload: { cellIndex, damageState },
      type: 'SET_DAMAGE',
    };
  }

  if (actionType === 'UPDATE_SOIL') {
    const soil = data.lastSoil;
    const cellIndex = Number(soil?.cellIndex);
    const soilFatigue = Number(soil?.soilFatigue);
    if (!Number.isInteger(cellIndex) || !Number.isFinite(soilFatigue)) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if ((currentCell?.soilFatigue ?? 0) === soilFatigue) return null;
    return {
      meta: { authorityAck: true },
      payload: { cellIndex, soilFatigue },
      type: 'UPDATE_SOIL',
    };
  }

  if (actionType === 'CARRY_FORWARD') {
    const carryForward = data.lastCarryForward;
    const cellIndex = Number(carryForward?.cellIndex);
    const carryForwardType = typeof carryForward?.carryForwardType === 'string' ? carryForward.carryForwardType : null;
    const hasMulched = hasOwn(carryForward ?? {}, 'mulched');
    const mulched = Boolean(carryForward?.mulched);
    if (!Number.isInteger(cellIndex)) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    const sameCarryForward = (currentCell?.carryForwardType ?? null) === carryForwardType;
    const sameMulched = !hasMulched || Boolean(currentCell?.mulched) === mulched;
    if (sameCarryForward && sameMulched) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        carryForwardType,
        cellIndex,
        ...(hasMulched ? { mulched } : {}),
      },
      type: 'CARRY_FORWARD',
    };
  }

  if (actionType === 'WATER_CELL') {
    const watering = data.lastWatering;
    const cellIndex = Number(watering?.cellIndex);
    const interventionBonus = Number(watering?.interventionBonus);
    const wateredAt = Number.isFinite(watering?.wateredAt) ? watering.wateredAt : null;
    if (!Number.isInteger(cellIndex) || !Number.isFinite(interventionBonus)) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    const currentBonus = currentCell?.interventionBonus ?? 0;
    if (currentBonus === interventionBonus && (currentCell?.lastWateredAt ?? null) === wateredAt) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        bonus: Math.max(0, interventionBonus - currentBonus),
        cellIndex,
        wateredAt,
      },
      type: 'WATER_CELL',
    };
  }

  if (actionType === 'HARVEST_CELL') {
    const harvesting = data.lastHarvesting;
    const cellIndex = Number(harvesting?.cellIndex);
    const cropId = typeof harvesting?.cropId === 'string' ? harvesting.cropId : null;
    const harvestedAt = Number.isFinite(harvesting?.harvestedAt) ? harvesting.harvestedAt : null;
    const yieldCount = Number.isFinite(harvesting?.yieldCount) ? harvesting.yieldCount : 1;
    if (!Number.isInteger(cellIndex) || !cropId || yieldCount !== 1) return null;
    const currentCell = currentState?.season?.grid?.[cellIndex];
    if (!currentCell?.cropId) return null;
    if (currentCell.cropId !== cropId) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        cellIndex,
        cropId,
        harvestedAt,
        yieldCount,
      },
      type: 'HARVEST_CELL',
    };
  }

  if (actionType === 'SET_SELECTED_CROP' && hasOwn(data, 'selectedCropId')) {
    return {
      meta: { authorityAck: true },
      payload: { cropId: typeof data.selectedCropId === 'string' ? data.selectedCropId : null },
      type: 'SET_SELECTED_CROP',
    };
  }

  if (actionType === 'SET_ACTIVE_TOOL' && hasOwn(data, 'activeTool')) {
    return {
      meta: { authorityAck: true },
      payload: { toolId: typeof data.activeTool === 'string' ? data.activeTool : null },
      type: 'SET_ACTIVE_TOOL',
    };
  }

  if (actionType === 'SET_COOLDOWN') {
    const cooldown = data.lastCooldown;
    const key = typeof cooldown?.key === 'string' && cooldown.key ? cooldown.key : null;
    const until = Number(cooldown?.until);
    if (!key || !Number.isFinite(until)) return null;
    if ((currentState?.season?.toolCooldowns?.[key] ?? 0) === until) return null;
    const payload = { key, until };
    if (Number.isInteger(cooldown.cellIndex)) payload.cellIndex = cooldown.cellIndex;
    if (typeof cooldown.toolId === 'string') payload.toolId = cooldown.toolId;
    return {
      meta: { authorityAck: true },
      payload,
      type: 'SET_COOLDOWN',
    };
  }

  if (actionType === 'REMOVE_ITEM') {
    const itemRemoval = data.lastItemRemoval;
    const itemId = typeof itemRemoval?.itemId === 'string' ? itemRemoval.itemId : null;
    const remainingCount = Number(itemRemoval?.remainingCount);
    if (!itemId || !Number.isFinite(remainingCount)) return null;
    const currentCount = getInventoryItemCount(currentState?.campaign?.inventory, itemId);
    if (currentCount <= remainingCount) return null;
    return {
      meta: { authorityAck: true },
      payload: { count: currentCount - remainingCount, itemId },
      type: 'REMOVE_ITEM',
    };
  }

  if (actionType === 'MARKET_TRADE') {
    const trade = data.lastMarketTrade;
    if (!trade || typeof trade !== 'object') return null;
    const balance = Number(trade.balance);
    const localBalance = Number(currentState?.campaign?.currency?.balance ?? 0);
    const itemTotals = {};
    Object.entries(trade.itemTotals ?? {}).forEach(([itemId, total]) => {
      const serverTotal = Number(total);
      if (!Number.isInteger(serverTotal) || serverTotal < 0) return;
      if (getInventoryItemCount(currentState?.campaign?.inventory, itemId) !== serverTotal) {
        itemTotals[itemId] = serverTotal;
      }
    });
    const balanceDiffers = Number.isFinite(balance) && balance !== localBalance;
    if (!balanceDiffers && !Object.keys(itemTotals).length) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        balance: balanceDiffers ? balance : undefined,
        itemTotals,
      },
      type: 'MARKET_RECONCILE',
    };
  }

  if (actionType === 'ADD_ITEM') {
    const itemAddition = data.lastItemAddition;
    const itemId = typeof itemAddition?.itemId === 'string' ? itemAddition.itemId : null;
    const totalCount = Number(itemAddition?.totalCount);
    if (!itemId || !Number.isFinite(totalCount)) return null;
    const currentCount = getInventoryItemCount(currentState?.campaign?.inventory, itemId);
    if (currentCount >= totalCount) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        count: totalCount - currentCount,
        durability: Number.isFinite(itemAddition?.durability) ? itemAddition.durability : undefined,
        itemId,
        maxDurability: Number.isFinite(itemAddition?.maxDurability) ? itemAddition.maxDurability : undefined,
        metadata: itemAddition?.metadata && typeof itemAddition.metadata === 'object'
          ? cloneValue(itemAddition.metadata)
          : undefined,
      },
      type: 'ADD_ITEM',
    };
  }

  if (actionType === 'REPAIR_TOOL') {
    const toolRepair = data.lastToolRepair;
    const slotIndex = Number(toolRepair?.slotIndex);
    const durability = Number(toolRepair?.durability);
    const itemId = typeof toolRepair?.itemId === 'string' ? toolRepair.itemId : null;
    if (!Number.isInteger(slotIndex) || !Number.isFinite(durability)) return null;
    const currentSlot = currentState?.campaign?.inventory?.slots?.[slotIndex];
    if (!currentSlot || (itemId && currentSlot.itemId !== itemId)) return null;

    const remainingMaterials = toolRepair?.remainingMaterials && typeof toolRepair.remainingMaterials === 'object'
      ? toolRepair.remainingMaterials
      : {};
    const materialsConsumed = Array.isArray(toolRepair?.materialsConsumed)
      ? toolRepair.materialsConsumed
      : [];
    const pendingMaterials = materialsConsumed
      .map((material) => {
        const materialItemId = typeof material?.itemId === 'string' ? material.itemId : null;
        const fallbackCount = Number(material?.count ?? 1);
        const remainingCount = Number(remainingMaterials[materialItemId]);
        if (!materialItemId) return null;
        if (Number.isFinite(remainingCount)) {
          const currentCount = getInventoryItemCount(currentState?.campaign?.inventory, materialItemId);
          const count = Math.max(0, currentCount - remainingCount);
          return count > 0 ? { count, itemId: materialItemId } : null;
        }
        return Number.isInteger(fallbackCount) && fallbackCount > 0
          ? { count: fallbackCount, itemId: materialItemId }
          : null;
      })
      .filter(Boolean);

    const currentDurability = Number(currentSlot.durability ?? 0);
    if (currentDurability === durability && pendingMaterials.length === 0) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        itemId,
        materialsConsumed: pendingMaterials,
        restoredTo: durability,
        slotIndex,
      },
      type: 'REPAIR_TOOL',
    };
  }

  if (actionType === 'COMPLETE_QUEST') {
    const questReward = data.lastQuestReward;
    const questId = typeof questReward?.questId === 'string' ? questReward.questId : null;
    if (!questId) return null;
    if (currentState?.campaign?.questLog?.[questId]?.state === 'COMPLETED') return null;
    return {
      meta: { authorityAck: true },
      payload: {
        choiceId: typeof questReward.choiceId === 'string' ? questReward.choiceId : null,
        completedAt: Number.isFinite(questReward.completedAt) ? questReward.completedAt : null,
        questId,
        rewards: Array.isArray(questReward.rewards) ? cloneValue(questReward.rewards) : [],
      },
      type: 'COMPLETE_QUEST',
    };
  }

  if (actionType === 'FESTIVAL_START') {
    const festivalId = typeof data.lastFestivalStart?.festivalId === 'string' ? data.lastFestivalStart.festivalId : null;
    if (!festivalId) return null;
    if (currentState?.campaign?.activeFestival?.id === festivalId) return null;
    return {
      meta: { authorityAck: true },
      payload: { festivalId },
      type: 'FESTIVAL_START',
    };
  }

  if (actionType === 'FESTIVAL_ACTIVITY') {
    const festivalReward = data.lastFestivalReward;
    const activityId = typeof festivalReward?.activityId === 'string' ? festivalReward.activityId : null;
    if (!activityId) return null;
    const completed = currentState?.campaign?.activeFestival?.activitiesCompleted ?? [];
    if (completed.includes(activityId)) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        activityId,
        festivalId: typeof festivalReward.festivalId === 'string' ? festivalReward.festivalId : null,
        rewards: Array.isArray(festivalReward.rewards) ? cloneValue(festivalReward.rewards) : [],
      },
      type: 'FESTIVAL_ACTIVITY',
    };
  }

  if (actionType === 'FESTIVAL_END') {
    const festivalId = typeof data.lastFestivalEnd?.festivalId === 'string' ? data.lastFestivalEnd.festivalId : null;
    if (!festivalId) return null;
    if (!currentState?.campaign?.activeFestival) return null;
    return {
      meta: { authorityAck: true },
      payload: { festivalId },
      type: 'FESTIVAL_END',
    };
  }

  if (actionType === 'CRAFT_ITEM') {
    const crafting = data.lastCrafting;
    const itemId = typeof crafting?.itemId === 'string' ? crafting.itemId : null;
    const totalCount = Number(crafting?.totalCount);
    if (!itemId || !Number.isFinite(totalCount)) return null;

    const remainingMaterials = crafting?.remainingMaterials && typeof crafting.remainingMaterials === 'object'
      ? crafting.remainingMaterials
      : {};
    const materialsConsumed = Array.isArray(crafting?.materialsConsumed)
      ? crafting.materialsConsumed
      : [];
    const pendingMaterials = materialsConsumed
      .map((material) => {
        const materialItemId = typeof material?.itemId === 'string' ? material.itemId : null;
        const fallbackCount = Number(material?.count ?? 1);
        const remainingCount = Number(remainingMaterials[materialItemId]);
        if (!materialItemId) return null;
        if (Number.isFinite(remainingCount)) {
          const currentCount = getInventoryItemCount(currentState?.campaign?.inventory, materialItemId);
          const count = Math.max(0, currentCount - remainingCount);
          return count > 0 ? { count, itemId: materialItemId } : null;
        }
        return Number.isInteger(fallbackCount) && fallbackCount > 0
          ? { count: fallbackCount, itemId: materialItemId }
          : null;
      })
      .filter(Boolean);

    const currentCount = getInventoryItemCount(currentState?.campaign?.inventory, itemId);
    const addCount = Math.max(0, totalCount - currentCount);
    if (addCount === 0 && pendingMaterials.length === 0) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        itemProduced: {
          count: addCount,
          durability: Number.isFinite(crafting?.durability) ? crafting.durability : null,
          itemId,
          masterwork: crafting?.masterwork === true,
          maxDurability: Number.isFinite(crafting?.maxDurability) ? crafting.maxDurability : null,
        },
        materialsConsumed: pendingMaterials,
        recipeId: typeof crafting?.recipeId === 'string' ? crafting.recipeId : null,
        xpGained: 0,
      },
      type: 'CRAFT_ITEM',
    };
  }

  if (actionType === 'USE_TOOL') {
    const toolUse = data.lastToolUse;
    const slotIndex = Number(toolUse?.slotIndex);
    const durability = Number(toolUse?.durability);
    const itemId = typeof toolUse?.itemId === 'string' ? toolUse.itemId : null;
    if (!Number.isInteger(slotIndex) || !Number.isFinite(durability)) return null;
    const currentSlot = currentState?.campaign?.inventory?.slots?.[slotIndex];
    if (!currentSlot || (itemId && currentSlot.itemId !== itemId)) return null;
    const currentDurability = Number(currentSlot.durability ?? 0);
    if (!Number.isFinite(currentDurability) || currentDurability <= durability) return null;
    return {
      meta: { authorityAck: true },
      payload: {
        durabilityCost: currentDurability - durability,
        itemId,
        slotIndex,
      },
      type: 'USE_TOOL',
    };
  }

  if (actionType === 'ZONE_CHANGED' && typeof data.currentZone === 'string' && data.currentZone) {
    const spawnPoint = clonePosition(data.lastSpawnPoint);
    const worldState = currentState?.campaign?.worldState ?? {};
    // A late ack for a trip the player already took must not pull them back:
    // they asked for this zone, saw it, and have since travelled on.
    const requestedZone = record?.envelope?.payload?.toZone ?? data.currentZone;
    const movedOn = (
      requestedZone === data.currentZone
      && typeof worldState.currentZone === 'string'
      && worldState.currentZone !== data.currentZone
      && Array.isArray(worldState.visitedZones)
      && worldState.visitedZones.includes(data.currentZone)
    );
    if (movedOn) return null;
    const alreadyApplied = (
      worldState.currentZone === data.currentZone
      && samePosition(clonePosition(worldState.lastSpawnPoint), spawnPoint)
      && (Array.isArray(data.visitedZones)
        ? data.visitedZones.every((zoneId) => worldState.visitedZones?.includes(zoneId))
        : true)
    );
    if (alreadyApplied) return null;
    return {
      meta: { authorityAck: true },
      // A seamless crossing's ack must not reset the player either (zone-travel.js).
      payload: {
        spawnPoint,
        toZone: data.currentZone,
        ...(record?.envelope?.payload?.seamless === true ? { seamless: true } : {}),
      },
      type: 'ZONE_CHANGED',
    };
  }

  if (!actionType && hasOwn(data, 'selectedCropId') && !hasOwn(data, 'activeTool')) {
    return {
      meta: { authorityAck: true },
      payload: { cropId: typeof data.selectedCropId === 'string' ? data.selectedCropId : null },
      type: 'SET_SELECTED_CROP',
    };
  }

  if (!actionType && hasOwn(data, 'activeTool') && !hasOwn(data, 'selectedCropId')) {
    return {
      meta: { authorityAck: true },
      payload: { toolId: typeof data.activeTool === 'string' ? data.activeTool : null },
      type: 'SET_ACTIVE_TOOL',
    };
  }

  return null;
}

class IndexedDbAuthorityJournal {
  constructor({ databaseName = DB_NAME, indexedDB = readGlobalIndexedDB() } = {}) {
    this.databaseName = databaseName;
    this.indexedDB = getGlobalIndexedDB(indexedDB);
    this.openPromise = null;
  }

  get available() {
    return Boolean(this.indexedDB);
  }

  /** True once an open has succeeded at least once in this journal. */
  get connected() {
    return this.everConnected === true;
  }

  async open() {
    if (!this.indexedDB) {
      throw new Error('IndexedDB is unavailable');
    }
    if (!this.openPromise) {
      // H2: a failed open is not cached (the next call retries), a blocked
      // upgrade rejects instead of hanging, and a synchronous SecurityError
      // from open() (blocked third-party storage) becomes a rejection.
      const attempt = new Promise((resolve, reject) => {
        let request;
        try {
          request = this.indexedDB.open(this.databaseName, DB_VERSION);
        } catch (error) {
          reject(error);
          return;
        }
        request.onupgradeneeded = () => {
          try {
            const db = request.result;
            for (const storeName of Object.values(STORES)) {
              if (!db.objectStoreNames.contains(storeName)) {
                db.createObjectStore(storeName, { keyPath: 'key' });
              }
            }
          } catch (error) {
            reject(error);
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          // If another tab upgrades or the browser drops the connection, forget
          // it so the next call opens a fresh one instead of reusing a dead db.
          try {
            db.onversionchange = () => {
              try { db.close(); } catch { /* already closed */ }
              if (this.openPromise === attempt) this.openPromise = null;
            };
            db.onclose = () => {
              if (this.openPromise === attempt) this.openPromise = null;
            };
          } catch { /* fake / limited IDB implementations */ }
          this.everConnected = true;
          resolve(db);
        };
        request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
        request.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
      });
      this.openPromise = attempt;
      attempt.catch(() => {
        if (this.openPromise === attempt) this.openPromise = null;
      });
    }
    return this.openPromise;
  }

  async close() {
    const pending = this.openPromise;
    if (!pending) return;
    this.openPromise = null;
    try {
      const db = await pending;
      db?.close?.();
    } catch {
      // The open had failed; there is nothing to close.
    }
  }

  async putSnapshot({ ledgerCursor = '0', savedAt = isoNow(), sessionId, slot, state }) {
    if (!sessionId || !state) return null;
    const db = await this.open();
    const record = {
      key: sessionId,
      ledgerCursor,
      savedAt,
      sessionId,
      slot,
      state: cloneValue(state),
    };
    await requestResult(transactionStore(db, STORES.SNAPSHOTS, 'readwrite').put(record));
    return cloneValue(record);
  }

  async readSnapshot(sessionId) {
    if (!sessionId) return null;
    const db = await this.open();
    const record = await requestResult(transactionStore(db, STORES.SNAPSHOTS).get(sessionId));
    if (!record) return null;
    if (!isValidSnapshot(record, sessionId)) {
      // Clean up in its own transaction; a failed delete must not hide the
      // fact that the snapshot is unusable.
      try {
        await requestResult(transactionStore(db, STORES.SNAPSHOTS, 'readwrite').delete(sessionId));
      } catch (error) {
        console.warn('[GOS] Could not drop invalid snapshot:', error?.message ?? error);
      }
      return null;
    }
    return cloneValue(record);
  }

  async enqueueAction(envelope, { queuedAt = isoNow() } = {}) {
    if (!envelope?.sessionId || !envelope?.id) return null;
    const db = await this.open();
    const store = transactionStore(db, STORES.OUTBOUND, 'readwrite');
    const key = storeKey(envelope.sessionId, envelope.idempotencyKey ?? envelope.id);
    const existing = await requestResult(store.get(key));
    if (existing?.status === 'acked') return cloneValue(existing);
    const record = {
      ...(existing ?? {}),
      actionId: envelope.id,
      attempts: existing?.attempts ?? 0,
      envelope: cloneValue(envelope),
      idempotencyKey: envelope.idempotencyKey ?? envelope.id,
      key,
      queuedAt: existing?.queuedAt ?? queuedAt,
      sessionId: envelope.sessionId,
      status: 'pending',
    };
    await requestResult(store.put(record));
    return cloneValue(record);
  }

  async listPendingActions(sessionId) {
    const db = await this.open();
    const records = await requestResult(transactionStore(db, STORES.OUTBOUND).getAll());
    return records
      .filter((record) => record.sessionId === sessionId && record.status === 'pending')
      .sort((left, right) => (
        (left.envelope?.clientSeq ?? 0) - (right.envelope?.clientSeq ?? 0)
        || String(left.queuedAt).localeCompare(String(right.queuedAt))
      ))
      .map((record) => cloneValue(record));
  }

  async markActionAcked(record, ack, { ackedAt = isoNow() } = {}) {
    const db = await this.open();
    const outbound = {
      ...record,
      ackedAt,
      attempts: (record.attempts ?? 0) + 1,
      status: 'acked',
    };
    const ackRecord = {
      ack: cloneValue(ack),
      ackedAt,
      actionId: ack.actionId,
      key: storeKey(ack.sessionId, ack.actionId),
      sessionId: ack.sessionId,
    };
    // One transaction across both stores, so the outbound record is never
    // marked acked without its ack (or the reverse).
    // (A failing put aborts the whole transaction, which rolls back the other.)
    const tx = db.transaction([STORES.OUTBOUND, STORES.ACKS], 'readwrite');
    await Promise.all([
      requestResult(tx.objectStore(STORES.OUTBOUND).put(outbound)),
      requestResult(tx.objectStore(STORES.ACKS).put(ackRecord)),
    ]);
    return cloneValue(ackRecord);
  }

  async recordAttempt(record, { attemptedAt = isoNow() } = {}) {
    const db = await this.open();
    const updated = {
      ...record,
      attempts: (record.attempts ?? 0) + 1,
      lastAttemptAt: attemptedAt,
    };
    await requestResult(transactionStore(db, STORES.OUTBOUND, 'readwrite').put(updated));
    return cloneValue(updated);
  }

  async listAcks(sessionId) {
    const db = await this.open();
    const records = await requestResult(transactionStore(db, STORES.ACKS).getAll());
    return records
      .filter((record) => record.sessionId === sessionId)
      .sort((left, right) => String(left.ackedAt).localeCompare(String(right.ackedAt)))
      .map((record) => cloneValue(record));
  }
}

async function drainAuthorityQueue({
  authorityUrl,
  fetchFn = globalThis.fetch,
  journal,
  maxActions = MAX_DRAIN_ACTIONS,
  now = Date.now,
  onAck,
  sessionId,
  verifyAck,
} = {}) {
  const url = resolveAuthorityUrl({ authorityUrl });
  if (!url || typeof fetchFn !== 'function' || !journal || !sessionId) {
    return { sent: 0, acked: 0, pending: 0, online: false };
  }

  const pending = (await journal.listPendingActions(sessionId)).slice(0, maxActions);
  let sent = 0;
  let acked = 0;

  for (const record of pending) {
    sent += 1;
    let response;
    try {
      response = await fetchFn(`${url}/action`, {
        body: JSON.stringify(record.envelope),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      });
    } catch {
      return { sent: sent - 1, acked, pending: pending.length - acked, online: false };
    }

    const body = await response.json().catch(() => null);
    if (!body?.ack || body.ack.actionId !== record.actionId) {
      await journal.recordAttempt(record, { attemptedAt: isoNow(now) });
      return { sent, acked, pending: pending.length - acked, online: response.ok };
    }

    const verified = await verifyAuthorityAck(body.ack, { authorityUrl: url, fetchFn, verifyAck });
    if (!verified) {
      await journal.recordAttempt(record, { attemptedAt: isoNow(now) });
      return {
        acked,
        online: response.ok,
        pending: pending.length - acked,
        sent,
        verificationFailed: true,
      };
    }

    await journal.markActionAcked(record, body.ack, { ackedAt: isoNow(now) });
    if (onAck) await onAck(body.ack, record);
    acked += 1;
  }

  return { sent, acked, pending: Math.max(0, pending.length - acked), online: true };
}

async function verifyAuthorityAck(ack, {
  authorityUrl,
  fetchFn = globalThis.fetch,
  verifyAck,
} = {}) {
  if (!ack?.signature?.startsWith('hmac-sha256:')) return false;
  if (verifyAck) return Boolean(await verifyAck(ack));

  const url = resolveAuthorityUrl({ authorityUrl });
  if (!url || typeof fetchFn !== 'function') return false;

  const response = await fetchFn(`${url}/ack/verify`, {
    body: JSON.stringify({ ack }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  if (!response.ok) return false;

  const body = await response.json().catch(() => null);
  return body?.verified === true;
}

async function createAuthoritySession({
  authorityUrl,
  fetchFn = globalThis.fetch,
  sessionId,
} = {}) {
  const url = resolveAuthorityUrl({ authorityUrl });
  if (!url || typeof fetchFn !== 'function' || !sessionId) return null;

  const response = await fetchFn(`${url}/session`, {
    body: JSON.stringify({ sessionId }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.ok !== true || body?.session?.sessionId !== sessionId) {
    throw new Error(body?.error ?? body?.rejection?.message ?? 'Authority session creation failed.');
  }
  return body.session;
}

function createStoryAuthorityPersistence(store, {
  authorityUrl,
  fetchFn = globalThis.fetch,
  indexedDB = readGlobalIndexedDB(),
  now = Date.now,
  onUnavailable = null,
  slot = 0,
  storage = safeLocalStorage,
  verifyAck,
} = {}) {
  const journal = new IndexedDbAuthorityJournal({ indexedDB });
  if (!store?.subscribe || !isPersistentSaveTarget(slot) || !journal.available) {
    return {
      available: false,
      cleanup() {},
      drain: async () => ({ sent: 0, acked: 0, pending: 0, online: false }),
      flush: async () => null,
      journal: null,
      saveSnapshot: async () => null,
      sessionId: null,
    };
  }

  let active = true;
  let clientSeq = 0;
  let chain = Promise.resolve();
  const sessionId = ensureSessionPointer(slot, storage);
  const resolvedAuthorityUrl = resolveAuthorityUrl({ authorityUrl, storage });
  let sessionPromise = null;

  async function reconcileAck(ack, record = null) {
    const action = authorityAckToStoreAction(ack, store.getState?.(), record);
    if (action) store.dispatch(action);
    if (Number.isInteger(ack?.tick)) {
      store.dispatch({
        meta: { authorityAck: true },
        payload: {
          actionId: ack.actionId,
          checksum: ack.checksum,
          serverTime: ack.serverTime,
          sessionId: ack.sessionId,
          tick: ack.tick,
        },
        type: 'RECORD_AUTHORITY_ACK',
      });
    }
  }

  async function ensureServerSession() {
    if (!resolvedAuthorityUrl) return null;
    if (!sessionPromise) {
      sessionPromise = createAuthoritySession({
        authorityUrl: resolvedAuthorityUrl,
        fetchFn,
        sessionId,
      }).catch((error) => {
        sessionPromise = null;
        throw error;
      });
    }
    return sessionPromise;
  }

  let unavailableReported = false;
  function reportUnavailable(error) {
    if (unavailableReported || typeof onUnavailable !== 'function') return;
    unavailableReported = true;
    try { onUnavailable(error); } catch (callbackError) {
      console.warn('[GOS] Authority fallback failed:', callbackError?.message ?? callbackError);
    }
  }

  function enqueue(work, { force = false } = {}) {
    chain = chain
      .then(() => (active || force ? work() : null))
      .catch((error) => {
        console.warn('[GOS] Authority cache unavailable:', error?.message ?? error);
        // H2: IndexedDB exists but cannot be opened or written (blocked
        // third-party storage, private mode). Let the caller fall back to the
        // local save path so progress is not silently dropped.
        if (!journal.connected) reportUnavailable(error);
      });
    return chain;
  }

  async function flushSettled() {
    let pending = chain;
    while (true) {
      await pending;
      if (pending === chain) return null;
      pending = chain;
    }
  }

  // Snapshot writes coalesce: a queued write stores the newest state seen so
  // far, and later queued writes with nothing newer skip the clone + put. On a
  // slow device every store action used to clone and write the full state in
  // turn, and the saved slot fell minutes (whole chapters) behind play.
  let latestSnapshotState = null;

  function persistState(state, action = null, { force = false } = {}) {
    latestSnapshotState = state;
    return enqueue(async () => {
      const snapshotState = latestSnapshotState;
      if (snapshotState) {
        latestSnapshotState = null;
        await journal.putSnapshot({
          ledgerCursor: String(snapshotState?.authorityTick ?? 0),
          savedAt: isoNow(now),
          sessionId,
          slot,
          state: snapshotState,
        });
      }

      if (isAuthorityRoutedAction(action) && action?.meta?.authorityAck !== true) {
        clientSeq += 1;
        const envelope = buildAuthorityEnvelope(action, state, { clientSeq, now, sessionId });
        await journal.enqueueAction(envelope, { queuedAt: isoNow(now) });
        if (resolvedAuthorityUrl) {
          await ensureServerSession();
          await drainAuthorityQueue({
            authorityUrl: resolvedAuthorityUrl,
            fetchFn,
            journal,
            now,
            onAck: reconcileAck,
            sessionId,
            verifyAck,
          });
        }
      }
    }, { force });
  }

  void persistState(store.getState());
  const unsubscribe = store.subscribe((state, action) => {
    if (action?.meta?.persist === false) return;
    void persistState(state, action);
  });

  return {
    available: true,
    cleanup() {
      active = false;
      unsubscribe();
      // Returned so the title screen can wait for the last snapshot to land
      // before it reads the slot back (a backlog here showed stale chapters).
      return flushSettled().finally(() => journal.close());
    },
    drain() {
      return enqueue(async () => {
        await ensureServerSession();
        return drainAuthorityQueue({
          authorityUrl: resolvedAuthorityUrl,
          fetchFn,
          journal,
          now,
          onAck: reconcileAck,
          sessionId,
          verifyAck,
        });
      });
    },
    flush() {
      return flushSettled();
    },
    journal,
    saveSnapshot(state = store.getState()) {
      return persistState(state, null, { force: true });
    },
    sessionId,
  };
}

export {
  AUTHORITY_URL_KEY,
  DB_NAME,
  IndexedDbAuthorityJournal,
  authorityAckToStoreAction,
  buildAuthorityEnvelope,
  createAuthoritySession,
  createStoryAuthorityPersistence,
  drainAuthorityQueue,
  ensureSessionPointer,
  isAuthorityRoutedAction,
  resolveAuthorityUrl,
  sessionPointerKey,
  verifyAuthorityAck,
};
