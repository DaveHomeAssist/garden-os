import craftingRecipeSpec from 'specs/CRAFTING_RECIPES.json';
import { normalizeVillageState } from './village/village-state.js';
import { campaignMayUseVillage } from './one-world.js';
import { normalizeFreePlayProgress } from './freeplay-progress.js';
import { isSandboxRules } from './play-rules.js';
import { migrateNeighborIdentity } from '../data/npcs.js';
import { applyPantrySale, foldLegacyTokens, LEDGER_LIMIT, VILLAGE_SHOP_LEDGER_TYPE } from './village/village-economy.js';
import questDeckSpec from 'specs/QUEST_DECK.json';

import { ACTIVITY_REWARD_TABLE, FESTIVALS } from '../data/festivals-data.js';
import { quoteMarketTrade } from '../server/authority-market.js';
import { getPackQuest } from '../content/content-registry.js';
import {
  BED_KIT_ITEM_ID,
  canSwitchBed,
  checkBedAcquisition,
  createBedRecord,
  ensureActiveBedRecord,
  HOME_BED_ID,
  switchActiveBedInState,
} from './beds.js';

import {
  attachGridMeta,
  createCampaignState,
  createGameState,
  createGrid,
  createSeasonState,
  CAMPAIGN_SCHEMA_VERSION,
  DEFAULT_AUTHORITY_STATE,
  DEFAULT_CONTENT_PACK_STATE,
  DEFAULT_CURRENCY_STATE,
  DEFAULT_MARKET_STATE,
  DEFAULT_REPUTATION,
  DEFAULT_WORLD_STATE,
  getAvailableGridSizes,
  getGridCols,
  getGridRows,
  GRID_UNLOCKS,
  PHASES,
} from './state.js';
import { scoreBed } from '../scoring/bed-score.js';
import { checkRecipeComplete, getRecipeById, getRecipes } from '../data/crops.js';
import { normalizePlayerProfile } from '../data/player-profile.js';
import {
  addItemToInventoryState,
  applyToolDurabilityToInventoryState,
  getInventoryItemCount,
  moveInventorySlot,
  normalizeInventoryState,
  removeItemFromInventoryState,
  repairToolInInventoryState,
  splitInventoryStack,
  upgradeInventoryState,
} from './inventory.js';
import {
  applyQuestDelivery,
  applyQuestItemFound,
  applyQuestSiteHarvest,
  applyQuestSitePlant,
  normalizeQuestLedger,
  recordFestivalIfComplete,
  recordForagedItems,
} from './quest-ledger.js';
import {
  awardXPToSkillsState,
  getDefaultSkillsState,
  getSkillXpMap,
  normalizeSkillsState,
} from './skills.js';

function getCraftingRecipeById(recipeId) {
  if (typeof recipeId !== 'string' || !recipeId) return null;
  return (craftingRecipeSpec.recipes ?? []).find((entry) => entry.id === recipeId) ?? null;
}

function getQuestDeckEntry(questId) {
  if (typeof questId !== 'string' || !questId) return null;
  return (questDeckSpec.quests ?? []).find((entry) => entry.id === questId) ?? getPackQuest(questId) ?? null;
}

function getFestivalActivityRewards(festivalId, activityId) {
  const activity = (FESTIVALS[festivalId]?.activities ?? []).find((entry) => entry.id === activityId);
  if (!activity) return [];
  return (ACTIVITY_REWARD_TABLE[activity.rewardType] ?? []).map((reward) => ({ ...reward }));
}

const DEFAULT_CELL = {
  cropId: null,
  protected: false,
  mulched: false,
  damageState: null,
  carryForwardType: null,
  eventModifier: 0,
  interventionBonus: 0,
  soilFatigue: 0,
  lastWateredAt: null,
};

const Actions = {
  ADVANCE_PHASE: 'ADVANCE_PHASE',
  PLANT_CROP: 'PLANT_CROP',
  REMOVE_CROP: 'REMOVE_CROP',
  APPLY_EVENT: 'APPLY_EVENT',
  APPLY_TOOL_INTERVENTION: 'APPLY_TOOL_INTERVENTION',
  USE_INTERVENTION: 'USE_INTERVENTION',
  SET_DAMAGE: 'SET_DAMAGE',
  SET_PROTECTION: 'SET_PROTECTION',
  UPDATE_SOIL: 'UPDATE_SOIL',
  CARRY_FORWARD: 'CARRY_FORWARD',
  ADVANCE_CHAPTER: 'ADVANCE_CHAPTER',
  AWARD_KEEPSAKE: 'AWARD_KEEPSAKE',
  PUSH_JOURNAL: 'PUSH_JOURNAL',
  LOAD_SAVE: 'LOAD_SAVE',
  NEW_GAME: 'NEW_GAME',
  REPLACE_STATE: 'REPLACE_STATE',
  RESET_SEASON: 'RESET_SEASON',
  SET_SELECTED_CROP: 'SET_SELECTED_CROP',
  WATER_CELL: 'WATER_CELL',
  HARVEST_CELL: 'HARVEST_CELL',
  SET_COOLDOWN: 'SET_COOLDOWN',
  ACCEPT_QUEST: 'ACCEPT_QUEST',
  ABANDON_QUEST: 'ABANDON_QUEST',
  UPDATE_QUEST_STATE: 'UPDATE_QUEST_STATE',
  COMPLETE_QUEST: 'COMPLETE_QUEST',
  ADD_REPUTATION: 'ADD_REPUTATION',
  DECAY_REPUTATION: 'DECAY_REPUTATION',
  ZONE_CHANGED: 'ZONE_CHANGED',
  ZONE_VISITED: 'ZONE_VISITED',
  SET_VILLAGE_STATE: 'SET_VILLAGE_STATE',
  FESTIVAL_START: 'FESTIVAL_START',
  FESTIVAL_END: 'FESTIVAL_END',
  FESTIVAL_ACTIVITY: 'FESTIVAL_ACTIVITY',
  ADD_ITEM: 'ADD_ITEM',
  REMOVE_ITEM: 'REMOVE_ITEM',
  MOVE_SLOT: 'MOVE_SLOT',
  SPLIT_STACK: 'SPLIT_STACK',
  UPGRADE_INVENTORY: 'UPGRADE_INVENTORY',
  AWARD_XP: 'AWARD_XP',
  LEVEL_UP: 'LEVEL_UP',
  CRAFT_ITEM: 'CRAFT_ITEM',
  USE_TOOL: 'USE_TOOL',
  REPAIR_TOOL: 'REPAIR_TOOL',
  FORAGE: 'FORAGE',
  EXPAND_GRID: 'EXPAND_GRID',
  UNLOCK_BIOME_CROP: 'UNLOCK_BIOME_CROP',
  SET_GAME_MODE: 'SET_GAME_MODE',
  SET_ACTIVE_TOOL: 'SET_ACTIVE_TOOL',
  ACQUIRE_BED: 'ACQUIRE_BED',
  SWITCH_BED: 'SWITCH_BED',
  EXPAND_BED_GRID: 'EXPAND_BED_GRID',
  SET_TOKENS: 'SET_TOKENS',
  VILLAGE_SHOP_BUY: 'VILLAGE_SHOP_BUY',
  VILLAGE_SHOP_SELL: 'VILLAGE_SHOP_SELL',
  ADD_STORY_LOG: 'ADD_STORY_LOG',
  RECORD_QUEST_CHOICE: 'RECORD_QUEST_CHOICE',
  ADJUST_CURRENCY: 'ADJUST_CURRENCY',
  RECORD_MARKET_PRICES: 'RECORD_MARKET_PRICES',
  RECORD_MARKET_TRANSACTION: 'RECORD_MARKET_TRANSACTION',
  MARKET_TRADE: 'MARKET_TRADE',
  MARKET_RECONCILE: 'MARKET_RECONCILE',
  REGISTER_CONTENT_PACK: 'REGISTER_CONTENT_PACK',
  REJECT_CONTENT_PACK: 'REJECT_CONTENT_PACK',
  MARK_CUTSCENE_SEEN: 'MARK_CUTSCENE_SEEN',
  RECORD_AUTHORITY_ACK: 'RECORD_AUTHORITY_ACK',
  UPDATE_PLAYER_PROFILE: 'UPDATE_PLAYER_PROFILE',
  QUEST_ITEM_FOUND: 'QUEST_ITEM_FOUND',
  QUEST_DELIVER: 'QUEST_DELIVER',
  QUEST_SITE_PLANT: 'QUEST_SITE_PLANT',
  QUEST_SITE_HARVEST: 'QUEST_SITE_HARVEST',
};

const REPUTATION_ZONE_EFFECTS = {
  old_gus: ['village', 'forest_edge'],
  maya: ['meadow', 'greenhouse', 'market_square'],
  lila: ['village', 'market_square', 'festival_grounds'],
  neighbor_pat: ['village'],
  neighbor_sam: ['meadow'],
  neighbor_jo: ['market_square'],
  neighbor_robin: ['riverside', 'forest_edge'],
  // Legacy ids, kept so a reward that still names the old record applies.
  neighbor_beekeeper: ['meadow'],
  neighbor_composter: ['market_square'],
  neighbor_birdwatcher: ['riverside', 'forest_edge'],
};

function cloneValue(value) {
  return value == null ? value : structuredClone(value);
}

function cloneArray(value) {
  return Array.isArray(value) ? value.map((entry) => cloneValue(entry)) : [];
}

function createStoryLogEntry(type, payload = {}) {
  return {
    id: payload.id ?? `${type}:${payload.questId ?? payload.npcId ?? payload.zoneId ?? 'event'}:${payload.timestamp ?? Date.now()}`,
    type,
    timestamp: payload.timestamp ?? Date.now(),
    ...cloneValue(payload),
  };
}

function normalizeStoryLogEntry(entry, fallback = {}) {
  return createStoryLogEntry(entry?.type ?? fallback.type ?? 'story', {
    ...fallback,
    ...(entry ?? {}),
  });
}

function normalizeCell(cell = {}) {
  return {
    ...DEFAULT_CELL,
    ...cell,
  };
}

function normalizeGrid(grid, fallbackGrid, cols, rows) {
  const sourceCells = Array.isArray(grid?.cells)
    ? grid.cells
    : (Array.isArray(grid) && grid.length ? grid : fallbackGrid);
  const targetCount = cols * rows;
  const nextGrid = [];
  for (let i = 0; i < targetCount; i++) {
    nextGrid.push(normalizeCell(sourceCells[i] ?? {}));
  }
  return attachGridMeta(nextGrid, cols, rows);
}

function normalizeForageState(rawForageState) {
  return {
    ...cloneValue(DEFAULT_WORLD_STATE.forageState),
    ...(rawForageState ?? {}),
    cooldowns: {
      ...(DEFAULT_WORLD_STATE.forageState?.cooldowns ?? {}),
      ...(rawForageState?.cooldowns ?? {}),
    },
    history: {
      ...(DEFAULT_WORLD_STATE.forageState?.history ?? {}),
      ...(rawForageState?.history ?? {}),
    },
  };
}

function findPreferredBedIdForZone(campaign, zoneId) {
  const beds = campaign?.beds ?? {};
  const activeId = campaign?.activeBedId ?? HOME_BED_ID;
  // The active bed has no parked record until it is first parked; it lives
  // in the home plot. Keep it when the player is in its zone.
  const activeZone = beds[activeId]?.zone ?? HOME_BED_ID;
  if (activeZone === zoneId) {
    return activeId;
  }

  return Object.entries(beds).find(([, bed]) => bed?.zone === zoneId)?.[0] ?? null;
}

function normalizeCampaign(rawCampaign) {
  const fallbackCampaign = createCampaignState();
  // v10 -> v11: leftover shop tokens fold into currency.balance (village-economy.js).
  const campaign = foldLegacyTokens(rawCampaign ?? {});
  const identity = migrateNeighborIdentity(campaign);
  const worldState = {
    ...fallbackCampaign.worldState,
    ...(campaign.worldState ?? {}),
  };
  const currentZone = worldState.currentZone ?? DEFAULT_WORLD_STATE.currentZone;
  const visitedZones = Array.from(new Set([
    ...(Array.isArray(worldState.visitedZones) ? worldState.visitedZones : DEFAULT_WORLD_STATE.visitedZones),
    currentZone,
  ]));
  const skills = normalizeSkillsState(campaign.skills ?? campaign.skillXp ?? getDefaultSkillsState());
  const normalized = {
    ...fallbackCampaign,
    ...campaign,
    version: CAMPAIGN_SCHEMA_VERSION,
    playerProfile: normalizePlayerProfile(campaign.playerProfile ?? fallbackCampaign.playerProfile),
    pantry: { ...(fallbackCampaign.pantry ?? {}), ...(campaign.pantry ?? {}) },
    completedChapters: cloneArray(campaign.completedChapters),
    seasonHistory: cloneArray(campaign.seasonHistory),
    recipesCompleted: cloneArray(campaign.recipesCompleted),
    keepsakes: cloneArray(campaign.keepsakes),
    cropsUnlocked: cloneArray(campaign.cropsUnlocked ?? fallbackCampaign.cropsUnlocked),
    journalEntries: cloneArray(campaign.journalEntries),
    seenCutsceneIds: cloneArray(campaign.seenCutsceneIds),
    soilHealth: (() => {
      const base = Array.isArray(campaign.soilHealth) ? [...campaign.soilHealth] : [...fallbackCampaign.soilHealth];
      const gardeningLevel = (normalizeSkillsState(campaign.skills ?? {})).gardening?.level ?? 1;
      const sizes = isSandboxRules(campaign) ? [] : getAvailableGridSizes(campaign.currentChapter ?? 1, gardeningLevel);
      const best = sizes[sizes.length - 1];
      const needed = best ? best.cols * best.rows : base.length;
      while (base.length < needed) base.push(1.0);
      return base;
    })(),
    previousGrid: Array.isArray(campaign.previousGrid)
      ? campaign.previousGrid.map((cell) => normalizeCell(cell))
      : null,
    lastSeasonReview: campaign.lastSeasonReview ?? null,
    questLog: { ...(fallbackCampaign.questLog ?? {}), ...(campaign.questLog ?? {}) },
    choiceLog: { ...(fallbackCampaign.choiceLog ?? {}), ...(campaign.choiceLog ?? {}) },
    storyLog: cloneArray(campaign.storyLog ?? fallbackCampaign.storyLog),
    reputation: { ...DEFAULT_REPUTATION, ...identity.reputation },
    zoneReputation: { ...(fallbackCampaign.zoneReputation ?? {}), ...(campaign.zoneReputation ?? {}) },
    worldState: {
      ...worldState,
      currentZone,
      visitedZones,
      forageState: normalizeForageState(worldState.forageState),
    },
    activeNeighbors: cloneArray(identity.activeNeighbors ?? fallbackCampaign.activeNeighbors),
    inventory: normalizeInventoryState(campaign.inventory ?? fallbackCampaign.inventory),
    craftedItems: { ...(fallbackCampaign.craftedItems ?? {}), ...(campaign.craftedItems ?? {}) },
    skills,
    skillXp: getSkillXpMap(skills),
    activeFestival: cloneValue(campaign.activeFestival) ?? null,
    questLedger: normalizeQuestLedger(campaign.questLedger),
    lastLevelUp: cloneValue(campaign.lastLevelUp) ?? null,
    tokens: 0,
    currency: {
      ...DEFAULT_CURRENCY_STATE,
      ...(campaign.currency ?? {}),
      balance: Number(campaign.currency?.balance ?? campaign.currencyBalance ?? fallbackCampaign.currency.balance),
      ledger: cloneArray(campaign.currency?.ledger ?? fallbackCampaign.currency.ledger),
    },
    market: {
      ...DEFAULT_MARKET_STATE,
      ...(campaign.market ?? {}),
      seed: campaign.market?.seed ?? fallbackCampaign.market.seed,
      priceHistory: cloneArray(campaign.market?.priceHistory ?? fallbackCampaign.market.priceHistory).slice(-3),
      transactions: cloneArray(campaign.market?.transactions ?? fallbackCampaign.market.transactions),
    },
    contentPacks: {
      ...DEFAULT_CONTENT_PACK_STATE,
      ...(campaign.contentPacks ?? {}),
      loaded: cloneArray(campaign.contentPacks?.loaded ?? fallbackCampaign.contentPacks.loaded),
      rejected: cloneArray(campaign.contentPacks?.rejected ?? fallbackCampaign.contentPacks.rejected),
    },
    contentProvenance: cloneArray(campaign.contentProvenance ?? fallbackCampaign.contentProvenance),
    beds: cloneValue(campaign.beds ?? fallbackCampaign.beds ?? {}),
    activeBedId: campaign.activeBedId ?? fallbackCampaign.activeBedId ?? 'player_plot',
  };
  if (isSandboxRules(campaign) || campaign.freePlay) {
    normalized.freePlay = normalizeFreePlayProgress(campaign.freePlay, {
      season: campaign.currentSeason ?? 'spring',
      seasonIndex: Number.isInteger(campaign.freePlaySeasonIndex) ? campaign.freePlaySeasonIndex : 0,
    });
  }
  return normalized;
}

function normalizeSeason(rawSeason, campaign) {
  const chapter = rawSeason?.chapter ?? campaign.currentChapter ?? 1;
  const seasonId = rawSeason?.season ?? campaign.currentSeason ?? 'spring';
  let gridCols = rawSeason?.gridCols ?? rawSeason?.grid?.cols ?? 8;
  let gridRows = rawSeason?.gridRows ?? rawSeason?.grid?.rows ?? 4;

  // Legacy grid migration: expand grid if chapter warrants larger size.
  // Not for Free Play: its chapter is the sentinel 99, which would always
  // unlock the 8×8 grid even though the scene draws only the 8×4 bed.
  const gardeningLevel = campaign.skills?.gardening?.level ?? 1;
  const available = isSandboxRules(campaign) ? [] : getAvailableGridSizes(chapter, gardeningLevel);
  const best = available[available.length - 1];
  if (best && (best.cols > gridCols || best.rows > gridRows)) {
    gridCols = Math.max(gridCols, best.cols);
    gridRows = Math.max(gridRows, best.rows);
  }

  const fallbackSeason = createSeasonState(chapter, seasonId, campaign, gridCols, gridRows);
  const season = rawSeason ?? {};

  const normalized = {
    ...fallbackSeason,
    ...season,
    month: season.month ?? fallbackSeason.month,
    gridCols,
    gridRows,
    siteConfig: { ...fallbackSeason.siteConfig, ...(season.siteConfig ?? {}) },
    grid: normalizeGrid(season.grid, fallbackSeason.grid, gridCols, gridRows),
    eventsDrawn: cloneArray(season.eventsDrawn),
    eventTitles: cloneArray(season.eventTitles),
    harvestResult: cloneValue(season.harvestResult),
    lastResolvedEvent: cloneValue(season.lastResolvedEvent),
    lastEventEffectSummary: cloneValue(season.lastEventEffectSummary),
    newlyEarnedKeepsakes: cloneArray(season.newlyEarnedKeepsakes),
    toolCooldowns: { ...(fallbackSeason.toolCooldowns ?? {}), ...(season.toolCooldowns ?? {}) },
    eventActive: cloneValue(season.eventActive),
    campaign,
  };

  if (normalized.phase === 'REVIEW') {
    normalized.phase = PHASES.TRANSITION;
  }
  if (normalized.winterReviewSeen == null) {
    normalized.winterReviewSeen = false;
  }

  return normalized;
}

function normalizeGameState(rawState) {
  const fallbackState = createGameState();
  const inputState = rawState ? structuredClone(rawState) : fallbackState;
  const campaign = normalizeCampaign(inputState.campaign);
  const season = normalizeSeason(inputState.season, campaign);
  const authorityTick = Number.isInteger(inputState.authorityTick)
    ? Math.max(0, inputState.authorityTick)
    : DEFAULT_AUTHORITY_STATE.authorityTick;

  return {
    ...fallbackState,
    ...inputState,
    campaign,
    season,
    settings: {
      ...fallbackState.settings,
      ...(inputState.settings ?? {}),
      audio: {
        ...fallbackState.settings.audio,
        ...(inputState.settings?.audio ?? {}),
      },
    },
    selectedCropId: inputState.selectedCropId ?? null,
    cameraMode: inputState.cameraMode ?? fallbackState.cameraMode,
    cameraWeight: inputState.cameraWeight ?? fallbackState.cameraWeight,
    selectedWeight: inputState.selectedWeight ?? fallbackState.selectedWeight,
    panelOpen: inputState.panelOpen ?? fallbackState.panelOpen,
    showChapterIntro: inputState.showChapterIntro ?? fallbackState.showChapterIntro,
    authorityChecksum: typeof inputState.authorityChecksum === 'string' ? inputState.authorityChecksum : null,
    authorityLastAckAt: typeof inputState.authorityLastAckAt === 'string' ? inputState.authorityLastAckAt : null,
    authorityLastActionId: typeof inputState.authorityLastActionId === 'string' ? inputState.authorityLastActionId : null,
    authoritySessionId: typeof inputState.authoritySessionId === 'string' ? inputState.authoritySessionId : null,
    authorityTick,
  };
}

function cloneGameState(state) {
  return normalizeGameState(state);
}

function replaceState(nextState) {
  return normalizeGameState(nextState);
}

function updateCell(state, cellIndex, updater) {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= state.season.grid.length) {
    return state;
  }

  const nextState = cloneGameState(state);
  updater(nextState.season.grid[cellIndex], nextState);
  return nextState;
}

function applyToolInterventionToState(state, payload = {}) {
  const cellIndex = payload.cellIndex;
  const toolId = payload.toolId;
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= state.season.grid.length) {
    return state;
  }
  if (!['protect', 'mulch', 'water'].includes(toolId)) return state;

  const nextState = cloneGameState(state);
  const cell = nextState.season.grid[cellIndex];
  const defaultItemId = toolId === 'protect' ? 'pest_spray' : (toolId === 'mulch' ? 'mulch_bag' : null);
  const itemId = payload.itemId ?? defaultItemId;
  const itemCount = itemId ? Math.max(0, Number(payload.itemCount ?? payload.count ?? 1)) : 0;

  if (toolId === 'protect') {
    cell.protected = payload.protected ?? true;
  }

  if (toolId === 'mulch') {
    cell.carryForwardType = payload.carryForwardType ?? 'enriched';
    cell.mulched = payload.mulched ?? true;
    const bonus = Number.isFinite(payload.bonus) ? payload.bonus : 0.2;
    const targetBonus = Number.isFinite(payload.interventionBonus) ? payload.interventionBonus : null;
    cell.interventionBonus = targetBonus ?? Math.min(1, (cell.interventionBonus ?? 0) + bonus);
  }

  if (toolId === 'water') {
    const bonus = Number.isFinite(payload.bonus) ? payload.bonus : 0;
    const targetBonus = Number.isFinite(payload.interventionBonus) ? payload.interventionBonus : null;
    cell.interventionBonus = targetBonus ?? Math.min(1, (cell.interventionBonus ?? 0) + bonus);
    cell.lastWateredAt = Number.isFinite(payload.wateredAt) ? payload.wateredAt : (payload.appliedAt ?? null);
  }

  if (itemId && itemCount > 0) {
    nextState.campaign.inventory = removeItemFromInventoryState(
      nextState.campaign.inventory,
      itemId,
      itemCount,
    ).inventory;
  }

  const toolSlotIndex = Number.isInteger(payload.toolSlotIndex)
    ? payload.toolSlotIndex
    : (Number.isInteger(payload.slotIndex) ? payload.slotIndex : null);
  const toolDurability = Number.isFinite(payload.toolDurability) ? payload.toolDurability : null;
  const toolDurabilityCost = Number.isFinite(payload.toolDurabilityCost)
    ? payload.toolDurabilityCost
    : (Number.isFinite(payload.durabilityCost) ? payload.durabilityCost : null);
  if (toolSlotIndex != null && toolDurability != null) {
    const slot = nextState.campaign.inventory.slots?.[toolSlotIndex];
    if (slot) {
      nextState.campaign.inventory.slots[toolSlotIndex] = {
        ...slot,
        durability: Math.max(0, toolDurability),
        maxDurability: slot.maxDurability ?? toolDurability,
      };
    }
  } else if (toolSlotIndex != null && toolDurabilityCost != null) {
    nextState.campaign.inventory = applyToolDurabilityToInventoryState(
      nextState.campaign.inventory,
      toolSlotIndex,
      toolDurabilityCost,
    ).inventory;
  }

  const cooldown = payload.cooldown ?? {};
  const key = payload.cooldownKey ?? cooldown.key ?? `${toolId}_${cellIndex}`;
  const until = payload.cooldownUntil ?? cooldown.until;
  if (key && Number.isFinite(until)) {
    nextState.season.toolCooldowns = {
      ...(nextState.season.toolCooldowns ?? {}),
      [key]: until,
    };
  }

  return nextState;
}

function awardKeepsakeToState(state, awarded, includeSeasonQueue = true) {
  if (!awarded?.id) return state;
  if ((state.campaign.keepsakes ?? []).some((entry) => entry.id === awarded.id)) {
    return state;
  }

  const nextState = cloneGameState(state);
  const nextAwarded = { ...awarded };
  nextState.campaign.keepsakes = [...(nextState.campaign.keepsakes ?? []), nextAwarded];
  if (includeSeasonQueue) {
    nextState.season.newlyEarnedKeepsakes = [
      ...(nextState.season.newlyEarnedKeepsakes ?? []),
      nextAwarded,
    ];
  }
  return nextState;
}

function clampReputation(value) {
  return Math.max(0, Math.min(100, value));
}

function clampCurrency(value) {
  return Math.max(0, Math.round(Number(value ?? 0)));
}

function applyZoneReputation(nextState, npcId, amount) {
  const zones = REPUTATION_ZONE_EFFECTS[npcId] ?? [];
  if (!zones.length) return;
  const delta = Number(amount ?? 0);
  nextState.campaign.zoneReputation = { ...(nextState.campaign.zoneReputation ?? {}) };
  zones.forEach((zoneId) => {
    nextState.campaign.zoneReputation[zoneId] = clampReputation(
      (nextState.campaign.zoneReputation[zoneId] ?? 0) + delta,
    );
  });
}

function applyQuestRewards(nextState, rewards = []) {
  for (const reward of rewards) {
    if (!reward?.type || !reward.id) continue;
    const amount = reward.amount ?? 1;
    switch (reward.type) {
      case 'reputation':
        nextState.campaign.reputation = {
          ...(nextState.campaign.reputation ?? {}),
          [reward.id]: clampReputation((nextState.campaign.reputation?.[reward.id] ?? 0) + amount),
        };
        applyZoneReputation(nextState, reward.id, amount);
        break;
      case 'seed': {
        const unlocked = new Set(nextState.campaign.cropsUnlocked ?? []);
        unlocked.add(reward.id);
        nextState.campaign.cropsUnlocked = [...unlocked];
        break;
      }
      case 'item':
        nextState.campaign.inventory = addItemToInventoryState(
          nextState.campaign.inventory,
          reward.id,
          amount,
        ).inventory;
        break;
      case 'xp':
        if (nextState.campaign.skills?.[reward.id]) {
          const awarded = awardXPToSkillsState(nextState.campaign.skills, reward.id, amount);
          nextState.campaign.skills = awarded.skills;
          nextState.campaign.skillXp = getSkillXpMap(awarded.skills);
        }
        break;
      default:
        break;
    }
  }
}

// Same mapping as LEGACY_ZONE_ALIAS in save-envelope.js. A live zone change
// must not land the player in the retired Neighborhood.
function canonicalZoneId(zoneId) {
  return zoneId === 'neighborhood' ? 'village' : zoneId;
}

function canonicalVisited(state) {
  return (state.campaign.worldState?.visitedZones ?? DEFAULT_WORLD_STATE.visitedZones).map(canonicalZoneId);
}

function gameReducer(state, action = {}) {
  const { type, payload = {} } = action;

  switch (type) {
    case Actions.NEW_GAME:
      return replaceState(payload.state ?? createGameState());

    case Actions.LOAD_SAVE:
    case Actions.REPLACE_STATE:
      return payload.state ? replaceState(payload.state) : state;

    case Actions.SET_SELECTED_CROP: {
      const nextState = cloneGameState(state);
      nextState.selectedCropId = payload.cropId ?? null;
      return nextState;
    }

    case Actions.MARK_CUTSCENE_SEEN: {
      if (!payload.sceneId) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.seenCutsceneIds = [
        ...new Set([
          ...(nextState.campaign.seenCutsceneIds ?? []),
          payload.sceneId,
        ]),
      ];
      return nextState;
    }

    case Actions.UPDATE_PLAYER_PROFILE: {
      const nextState = cloneGameState(state);
      nextState.campaign.playerProfile = normalizePlayerProfile({
        ...(nextState.campaign.playerProfile ?? {}),
        ...(payload.profile ?? payload),
      });
      return nextState;
    }

    case Actions.RECORD_AUTHORITY_ACK: {
      if (!Number.isInteger(payload.tick) || payload.tick < 0) return state;
      const nextState = cloneGameState(state);
      if (payload.tick < (nextState.authorityTick ?? 0)) return nextState;
      nextState.authorityTick = payload.tick;
      nextState.authorityChecksum = typeof payload.checksum === 'string' ? payload.checksum : nextState.authorityChecksum;
      nextState.authorityLastAckAt = typeof payload.serverTime === 'string' ? payload.serverTime : nextState.authorityLastAckAt;
      nextState.authorityLastActionId = typeof payload.actionId === 'string' ? payload.actionId : nextState.authorityLastActionId;
      nextState.authoritySessionId = typeof payload.sessionId === 'string' ? payload.sessionId : nextState.authoritySessionId;
      return nextState;
    }

    case Actions.SET_COOLDOWN: {
      const nextState = cloneGameState(state);
      const key = payload.key ?? `${payload.toolId}_${payload.cellIndex}`;
      if (!key) return nextState;
      nextState.season.toolCooldowns = {
        ...(nextState.season.toolCooldowns ?? {}),
        [key]: payload.until ?? 0,
      };
      return nextState;
    }

    case Actions.ADD_ITEM: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = addItemToInventoryState(
        nextState.campaign.inventory,
        payload.itemId,
        payload.count ?? 1,
        payload,
      ).inventory;
      return nextState;
    }

    case Actions.REMOVE_ITEM: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = removeItemFromInventoryState(
        nextState.campaign.inventory,
        payload.itemId,
        payload.count ?? 1,
      ).inventory;
      return nextState;
    }

    case Actions.APPLY_TOOL_INTERVENTION:
      return applyToolInterventionToState(state, payload);

    case Actions.MOVE_SLOT: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = moveInventorySlot(
        nextState.campaign.inventory,
        payload.fromIndex,
        payload.toIndex,
      ).inventory;
      return nextState;
    }

    case Actions.SPLIT_STACK: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = splitInventoryStack(
        nextState.campaign.inventory,
        payload.fromIndex,
        payload.count,
        payload.toIndex,
      ).inventory;
      return nextState;
    }

    case Actions.UPGRADE_INVENTORY: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = upgradeInventoryState(nextState.campaign.inventory).inventory;
      return nextState;
    }

    case Actions.AWARD_XP: {
      if (!payload.skillId || !payload.amount) return state;
      const nextState = cloneGameState(state);
      const awarded = awardXPToSkillsState(nextState.campaign.skills, payload.skillId, payload.amount);
      nextState.campaign.skills = awarded.skills;
      nextState.campaign.skillXp = getSkillXpMap(awarded.skills);
      return nextState;
    }

    case Actions.LEVEL_UP: {
      if (!payload.skillId || !payload.newLevel) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.lastLevelUp = cloneValue({
        skillId: payload.skillId,
        newLevel: payload.newLevel,
        unlockedBuffs: cloneValue(payload.unlockedBuffs) ?? [],
        timestamp: Date.now(),
      });
      return nextState;
    }

    case Actions.PLANT_CROP:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.cropId = payload.cropId ?? null;
        cell.damageState = null;
      });

    case Actions.REMOVE_CROP:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.cropId = null;
        cell.damageState = null;
      });

    case Actions.WATER_CELL:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.interventionBonus = Math.min(1, (cell.interventionBonus ?? 0) + (payload.bonus ?? 0));
        if ('wateredAt' in payload) {
          cell.lastWateredAt = payload.wateredAt ?? null;
        }
      });

    case Actions.HARVEST_CELL: {
      const cellIndex = payload.cellIndex;
      if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= state.season.grid.length) {
        return state;
      }

      const sourceCell = state.season.grid[cellIndex];
      if (!sourceCell?.cropId) {
        return state;
      }

      const nextState = cloneGameState(state);
      const cropId = sourceCell.cropId;
      const nextCell = nextState.season.grid[cellIndex];
      nextCell.cropId = null;
      nextCell.damageState = null;
      nextCell.protected = false;

      nextState.campaign.pantry = {
        ...(nextState.campaign.pantry ?? {}),
        [cropId]: (nextState.campaign.pantry?.[cropId] ?? 0) + 1,
      };
      nextState.campaign.inventory = addItemToInventoryState(
        nextState.campaign.inventory,
        cropId,
        payload.yieldCount ?? 1,
      ).inventory;

      const completed = new Set(nextState.campaign.recipesCompleted ?? []);
      Object.keys(getRecipes()).forEach((recipeId) => {
        if (checkRecipeComplete(recipeId, nextState.campaign.pantry)) {
          const recipe = getRecipeById(recipeId);
          if (recipe) {
            completed.add(recipeId);
          }
        }
      });
      nextState.campaign.recipesCompleted = [...completed];
      nextState.season.harvestResult = scoreBed(
        nextState.season.grid,
        nextState.season.siteConfig,
        nextState.season.season,
        nextState.campaign.pantry,
      );
      return nextState;
    }

    case Actions.SET_DAMAGE:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.damageState = payload.damageState ?? null;
      });

    case Actions.SET_PROTECTION:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.protected = Boolean(payload.protected);
      });

    case Actions.UPDATE_SOIL:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.soilFatigue = payload.soilFatigue ?? cell.soilFatigue;
      });

    case Actions.CARRY_FORWARD:
      return updateCell(state, payload.cellIndex, (cell) => {
        cell.carryForwardType = payload.carryForwardType ?? null;
        if ('mulched' in payload) {
          cell.mulched = Boolean(payload.mulched);
        }
      });

    case Actions.ADVANCE_PHASE: {
      if (payload.state) return replaceState(payload.state);
      if (!payload.phase) return state;
      const nextState = cloneGameState(state);
      nextState.season.phase = payload.phase;
      if (payload.winterReviewSeen != null) {
        nextState.season.winterReviewSeen = Boolean(payload.winterReviewSeen);
      }
      return nextState;
    }

    case Actions.ADVANCE_CHAPTER: {
      if (payload.state) return replaceState(payload.state);
      const nextState = cloneGameState(state);
      nextState.campaign.currentChapter = payload.chapter ?? (nextState.campaign.currentChapter + 1);
      if (payload.season) {
        nextState.campaign.currentSeason = payload.season;
      }
      return nextState;
    }

    case Actions.ACCEPT_QUEST: {
      const questId = payload.questId;
      if (!questId) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.questLog = {
        ...(nextState.campaign.questLog ?? {}),
        [questId]: {
          ...(nextState.campaign.questLog?.[questId] ?? {}),
          state: 'ACCEPTED',
          acceptedAt: payload.acceptedAt ?? Date.now(),
          acceptedSeason: payload.acceptedSeason ?? nextState.season.season,
          acceptedChapter: payload.acceptedChapter ?? nextState.campaign.currentChapter,
          completedAt: null,
          abandonedAt: null,
          failedAt: null,
        },
      };
      return nextState;
    }

    case Actions.ABANDON_QUEST: {
      const questId = payload.questId;
      if (!questId) return state;
      const entry = state.campaign.questLog?.[questId];
      if (!entry) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.questLog = {
        ...(nextState.campaign.questLog ?? {}),
        [questId]: {
          ...entry,
          state: 'ABANDONED',
          abandonedAt: payload.abandonedAt ?? Date.now(),
        },
      };
      return nextState;
    }

    case Actions.UPDATE_QUEST_STATE: {
      const questId = payload.questId;
      if (!questId || !payload.newState) return state;
      const nextState = cloneGameState(state);
      const current = nextState.campaign.questLog?.[questId] ?? {};
      nextState.campaign.questLog = {
        ...(nextState.campaign.questLog ?? {}),
        [questId]: {
          ...current,
          state: payload.newState,
          updatedAt: payload.updatedAt ?? Date.now(),
          ...(payload.meta ?? {}),
        },
      };
      return nextState;
    }

    case Actions.COMPLETE_QUEST: {
      const questId = payload.questId;
      if (!questId) return state;
      const nextState = cloneGameState(state);
      const current = nextState.campaign.questLog?.[questId] ?? {};
      const quest = getQuestDeckEntry(questId);
      const outcome = cloneValue(payload.outcome)
        ?? cloneValue((quest?.outcomes ?? []).find((entry) => entry.id === payload.choiceId))
        ?? null;
      nextState.campaign.questLog = {
        ...(nextState.campaign.questLog ?? {}),
        [questId]: {
          ...current,
          state: 'COMPLETED',
          completedAt: payload.completedAt ?? Date.now(),
          outcomeId: outcome?.id ?? current.outcomeId ?? null,
          choiceId: payload.choiceId ?? outcome?.id ?? current.choiceId ?? null,
        },
      };
      if (outcome?.id) {
        nextState.campaign.choiceLog = {
          ...(nextState.campaign.choiceLog ?? {}),
          [questId]: {
            questId,
            outcomeId: outcome.id,
            choiceId: payload.choiceId ?? outcome.id,
            label: outcome.label ?? outcome.id,
            resolvedAt: payload.completedAt ?? Date.now(),
          },
        };
        nextState.campaign.worldState = {
          ...DEFAULT_WORLD_STATE,
          ...(nextState.campaign.worldState ?? {}),
          questOutcomes: {
            ...(nextState.campaign.worldState?.questOutcomes ?? {}),
            [questId]: {
              outcomeId: outcome.id,
              choiceId: payload.choiceId ?? outcome.id,
              ...(outcome.worldState ?? {}),
            },
          },
          forageState: normalizeForageState(nextState.campaign.worldState?.forageState),
        };
      }
      applyQuestRewards(nextState, payload.rewards ?? outcome?.rewards ?? quest?.rewards ?? []);
      const storyEntries = payload.storyEntries ?? outcome?.storyLog ?? null;
      nextState.campaign.storyLog = [
        ...(nextState.campaign.storyLog ?? []),
        createStoryLogEntry('quest_complete', {
          questId,
          title: payload.title ?? quest?.title ?? questId,
          outcomeId: outcome?.id ?? null,
          label: outcome?.label ?? null,
          reputation: cloneValue(nextState.campaign.reputation ?? {}),
          zoneReputation: cloneValue(nextState.campaign.zoneReputation ?? {}),
          timestamp: payload.completedAt ?? Date.now(),
        }),
        ...(storyEntries ? cloneArray(storyEntries).map((entry) => normalizeStoryLogEntry(entry, {
          type: 'choice',
          questId,
          outcomeId: outcome?.id ?? null,
          timestamp: payload.completedAt ?? Date.now(),
        })) : []),
      ];
      return nextState;
    }

    case Actions.CRAFT_ITEM: {
      const recipe = getCraftingRecipeById(payload.recipeId);
      const produced = payload.itemProduced?.itemId
        ? {
          count: Number.isInteger(payload.itemProduced.count) ? payload.itemProduced.count : 1,
          durability: Number.isFinite(payload.itemProduced.durability) ? payload.itemProduced.durability : null,
          itemId: payload.itemProduced.itemId,
          masterwork: payload.itemProduced.masterwork === true,
        }
        : (recipe?.output?.itemId
          ? {
            count: recipe.output.count ?? 1,
            durability: recipe.output.durability == null
              ? null
              : recipe.output.durability + (Number.isInteger(payload.durabilityBonus) ? payload.durabilityBonus : 0),
            itemId: recipe.output.itemId,
            masterwork: payload.masterwork === true,
          }
          : null);
      if (!produced?.itemId) return state;
      const nextState = cloneGameState(state);
      const materialsConsumed = Array.isArray(payload.materialsConsumed)
        ? payload.materialsConsumed
        : (payload.itemProduced?.itemId ? [] : (recipe?.materials ?? []));
      let inventory = nextState.campaign.inventory;
      materialsConsumed.forEach((material) => {
        if (typeof material?.itemId !== 'string' || !Number.isInteger(material.count) || material.count <= 0) return;
        inventory = removeItemFromInventoryState(inventory, material.itemId, material.count).inventory;
      });
      if (produced.count > 0) {
        inventory = addItemToInventoryState(inventory, produced.itemId, produced.count, {
          durability: produced.durability,
          maxDurability: produced.durability,
          metadata: produced.masterwork ? { masterwork: true } : {},
        }).inventory;
        nextState.campaign.craftedItems = {
          ...(nextState.campaign.craftedItems ?? {}),
          [produced.itemId]: (nextState.campaign.craftedItems?.[produced.itemId] ?? 0) + produced.count,
        };
      }
      nextState.campaign.inventory = inventory;
      return nextState;
    }

    case Actions.USE_TOOL: {
      const nextState = cloneGameState(state);
      nextState.campaign.inventory = applyToolDurabilityToInventoryState(
        nextState.campaign.inventory,
        payload.slotIndex,
        payload.durabilityCost ?? 1,
      ).inventory;
      return nextState;
    }

    case Actions.REPAIR_TOOL: {
      const nextState = cloneGameState(state);
      const materialsConsumed = Array.isArray(payload.materialsConsumed)
        ? payload.materialsConsumed
        : (Array.isArray(payload.repairCost) ? payload.repairCost : []);
      let inventory = nextState.campaign.inventory;
      materialsConsumed.forEach((material) => {
        if (typeof material?.itemId !== 'string' || !Number.isInteger(material.count) || material.count <= 0) return;
        inventory = removeItemFromInventoryState(
          inventory,
          material.itemId,
          material.count,
        ).inventory;
      });
      nextState.campaign.inventory = repairToolInInventoryState(
        inventory,
        payload.slotIndex,
        payload.restoredTo,
      ).inventory;
      return nextState;
    }

    case Actions.ADD_REPUTATION: {
      const npcId = payload.npcId;
      if (!npcId) return state;
      const nextState = cloneGameState(state);
      const amount = payload.amount ?? 0;
      nextState.campaign.reputation = {
        ...(nextState.campaign.reputation ?? {}),
        [npcId]: clampReputation((nextState.campaign.reputation?.[npcId] ?? 0) + amount),
      };
      applyZoneReputation(nextState, npcId, amount);
      nextState.campaign.storyLog = [
        ...(nextState.campaign.storyLog ?? []),
        createStoryLogEntry('reputation', {
          npcId,
          amount,
          value: nextState.campaign.reputation[npcId],
          zoneReputation: cloneValue(nextState.campaign.zoneReputation ?? {}),
          timestamp: payload.timestamp ?? Date.now(),
        }),
      ];
      return nextState;
    }

    case Actions.DECAY_REPUTATION: {
      const nextState = cloneGameState(state);
      const nextReputation = { ...(nextState.campaign.reputation ?? DEFAULT_REPUTATION) };
      Object.keys(nextReputation).forEach((npcId) => {
        nextReputation[npcId] = clampReputation((nextReputation[npcId] ?? 0) - 1);
      });
      nextState.campaign.reputation = nextReputation;
      return nextState;
    }

    case Actions.ZONE_CHANGED: {
      const toZone = canonicalZoneId(payload.toZone);
      if (!toZone) return state;
      const nextState = cloneGameState(state);
      const visitedZones = new Set(canonicalVisited(nextState));
      visitedZones.add(toZone);
      nextState.campaign.worldState = {
        ...DEFAULT_WORLD_STATE,
        ...(nextState.campaign.worldState ?? {}),
        currentZone: toZone,
        visitedZones: [...visitedZones],
        lastSpawnPoint: payload.spawnPoint ?? null,
        forageState: normalizeForageState(nextState.campaign.worldState?.forageState),
      };
      const preferredBedId = findPreferredBedIdForZone(nextState.campaign, toZone);
      if (preferredBedId && preferredBedId !== nextState.campaign.activeBedId && canSwitchBed(nextState)) {
        switchActiveBedInState(nextState, preferredBedId);
      }
      return nextState;
    }

    case Actions.SET_VILLAGE_STATE: {
      // Free Play always. Story writes a pose only while the one-world flag
      // is on, and the field is one the save already carries.
      if (!campaignMayUseVillage(state.campaign)) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.village = normalizeVillageState({
        ...(nextState.campaign.village ?? {}),
        ...(payload ?? {}),
      });
      return nextState;
    }

    case Actions.ZONE_VISITED: {
      const zoneId = canonicalZoneId(payload.zoneId);
      if (!zoneId) return state;
      const nextState = cloneGameState(state);
      const visitedZones = new Set(canonicalVisited(nextState));
      visitedZones.add(zoneId);
      nextState.campaign.worldState = {
        ...DEFAULT_WORLD_STATE,
        ...(nextState.campaign.worldState ?? {}),
        visitedZones: [...visitedZones],
        forageState: normalizeForageState(nextState.campaign.worldState?.forageState),
      };
      return nextState;
    }

    case Actions.FESTIVAL_START: {
      const festivalId = payload.festivalId;
      if (!festivalId) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.activeFestival = {
        id: festivalId,
        season: payload.season ?? nextState.season.season,
        month: payload.month ?? nextState.season.month ?? 1,
        startedAt: payload.startedAt ?? Date.now(),
        chapter: Number.isInteger(payload.chapter) ? payload.chapter : (nextState.campaign.currentChapter ?? 1),
        activitiesCompleted: cloneArray(payload.activitiesCompleted),
        mechanics: cloneValue(payload.mechanics) ?? cloneValue(FESTIVALS[festivalId]?.mechanics) ?? {},
      };
      return nextState;
    }

    case Actions.FESTIVAL_END: {
      if (!state.campaign.activeFestival) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.activeFestival = null;
      return nextState;
    }

    case Actions.FESTIVAL_ACTIVITY: {
      if (!state.campaign.activeFestival || !payload.activityId) return state;
      const nextState = cloneGameState(state);
      const festivalId = payload.festivalId ?? nextState.campaign.activeFestival?.id ?? null;
      nextState.campaign.activeFestival = {
        ...(nextState.campaign.activeFestival ?? {}),
        activitiesCompleted: [
          ...new Set([
            ...(nextState.campaign.activeFestival?.activitiesCompleted ?? []),
            payload.activityId,
          ]),
        ],
      };
      applyQuestRewards(nextState, payload.rewards ?? getFestivalActivityRewards(festivalId, payload.activityId));
      recordFestivalIfComplete(nextState.campaign);
      return nextState;
    }

    case Actions.QUEST_ITEM_FOUND: {
      if (!payload.itemId) return state;
      const nextState = cloneGameState(state);
      return applyQuestItemFound(nextState.campaign, payload) ? nextState : state;
    }

    case Actions.QUEST_DELIVER: {
      const nextState = cloneGameState(state);
      return applyQuestDelivery(nextState.campaign, payload) ? nextState : state;
    }

    case Actions.QUEST_SITE_PLANT: {
      const nextState = cloneGameState(state);
      return applyQuestSitePlant(nextState.campaign, payload) ? nextState : state;
    }

    case Actions.QUEST_SITE_HARVEST: {
      const nextState = cloneGameState(state);
      return applyQuestSiteHarvest(nextState.campaign, payload) ? nextState : state;
    }

    case Actions.FORAGE: {
      if (!payload.items?.length) return state;
      const nextState = cloneGameState(state);
      const timestamp = payload.timestamp ?? Date.now();
      const forageState = normalizeForageState(nextState.campaign.worldState?.forageState);
      nextState.campaign.worldState = {
        ...DEFAULT_WORLD_STATE,
        ...(nextState.campaign.worldState ?? {}),
        lastForage: {
          spotId: payload.spotId,
          zoneId: payload.zoneId,
          items: cloneValue(payload.items),
          xpGained: payload.xpGained ?? 0,
          timestamp,
        },
        forageState: {
          ...forageState,
          cooldowns: {
            ...(forageState.cooldowns ?? {}),
            [payload.spotId]: payload.cooldownUntil ?? timestamp,
          },
          history: {
            ...(forageState.history ?? {}),
            [payload.spotId]: {
              zoneId: payload.zoneId,
              items: cloneValue(payload.items),
              xpGained: payload.xpGained ?? 0,
              timestamp,
            },
          },
        },
      };
      recordForagedItems(nextState.campaign, payload);
      return nextState;
    }

    case Actions.EXPAND_GRID: {
      const newRows = payload.rows;
      const maxRows = Math.max(...GRID_UNLOCKS.map((u) => u.rows));
      const currentRows = state.season.gridRows ?? state.season.grid?.rows ?? 4;
      const currentCols = state.season.gridCols ?? state.season.grid?.cols ?? 8;

      if (!Number.isInteger(newRows) || newRows <= currentRows || newRows > maxRows) {
        return state;
      }

      const nextState = cloneGameState(state);
      const newGrid = createGrid(currentCols, newRows);

      // Copy existing cell data into the new grid (preserve planted crops)
      for (let i = 0; i < nextState.season.grid.length; i++) {
        newGrid[i] = { ...newGrid[i], ...nextState.season.grid[i] };
      }

      nextState.season.grid = attachGridMeta(newGrid, currentCols, newRows);
      nextState.season.gridRows = newRows;
      nextState.season.gridCols = currentCols;
      return nextState;
    }

    case Actions.UNLOCK_BIOME_CROP: {
      const cropId = payload.cropId;
      if (!cropId) return state;
      const nextState = cloneGameState(state);
      const unlocked = new Set(nextState.campaign.biomeCropsUnlocked ?? []);
      if (unlocked.has(cropId)) return state;
      unlocked.add(cropId);
      nextState.campaign.biomeCropsUnlocked = [...unlocked];
      return nextState;
    }

    case Actions.AWARD_KEEPSAKE:
      return awardKeepsakeToState(state, payload.awarded ?? payload.keepsake, payload.includeSeasonQueue !== false);

    case Actions.PUSH_JOURNAL: {
      if (!payload.entry) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.journalEntries = [
        ...(nextState.campaign.journalEntries ?? []),
        cloneValue(payload.entry),
      ];
      return nextState;
    }

    case Actions.APPLY_EVENT: {
      if (payload.state) return replaceState(payload.state);
      const nextState = cloneGameState(state);
      if (Array.isArray(payload.grid)) {
        nextState.season.grid = payload.grid.map((cell) => normalizeCell(cell));
      }
      if ('eventActive' in payload) {
        nextState.season.eventActive = cloneValue(payload.eventActive);
      }
      if ('resolvedEvent' in payload) {
        nextState.season.lastResolvedEvent = cloneValue(payload.resolvedEvent);
      }
      if ('summary' in payload) {
        nextState.season.lastEventEffectSummary = cloneValue(payload.summary);
      }
      return nextState;
    }

    case Actions.USE_INTERVENTION: {
      if (payload.state) return replaceState(payload.state);
      const nextState = cloneGameState(state);
      if (Array.isArray(payload.grid)) {
        nextState.season.grid = payload.grid.map((cell) => normalizeCell(cell));
      }
      if ('interventionId' in payload) {
        nextState.season.interventionChosen = payload.interventionId;
      }
      if ('interventionTokens' in payload) {
        nextState.season.interventionTokens = payload.interventionTokens;
      }
      if ('resolvedEvent' in payload) {
        nextState.season.lastResolvedEvent = cloneValue(payload.resolvedEvent);
      }
      if ('summary' in payload) {
        nextState.season.lastEventEffectSummary = cloneValue(payload.summary);
      }
      if ('eventActive' in payload) {
        nextState.season.eventActive = cloneValue(payload.eventActive);
      }
      return nextState;
    }

    case Actions.RESET_SEASON: {
      if (payload.state) return replaceState(payload.state);
      const nextState = cloneGameState(state);
      const nextSeason = payload.season
        ? normalizeSeason(payload.season, nextState.campaign)
        : createSeasonState(nextState.campaign.currentChapter, nextState.season.season, nextState.campaign);
      nextSeason.campaign = nextState.campaign;
      nextState.season = nextSeason;
      nextState.selectedCropId = payload.selectedCropId ?? null;
      return nextState;
    }

    case Actions.SET_GAME_MODE: {
      const nextState = cloneGameState(state);
      nextState.campaign.gameMode = payload.mode;
      return nextState;
    }

    case Actions.SET_ACTIVE_TOOL: {
      const nextState = cloneGameState(state);
      nextState.season.activeTool = payload.toolId;
      return nextState;
    }

    case Actions.ACQUIRE_BED: {
      // Building a bed spends one raised bed kit and claims a bed slot from
      // WORLD_MAP. The payload names the bed; the record is built here.
      const check = checkBedAcquisition(state, {
        bedId: payload.bedId,
        name: payload.name,
        zone: payload.zone,
      }, {
        getItemCount: (itemId) => getInventoryItemCount(state.campaign.inventory, itemId),
      });
      if (!check.ok) return state;
      const removed = removeItemFromInventoryState(state.campaign.inventory, BED_KIT_ITEM_ID, 1);
      if (!removed.success) return state;
      const nextState = ensureActiveBedRecord(cloneGameState(state));
      nextState.campaign.inventory = removed.inventory;
      nextState.campaign.beds[check.bedId] = createBedRecord({
        bedId: check.bedId,
        name: check.name,
        zone: check.zone,
      });
      return nextState;
    }

    case Actions.SWITCH_BED: {
      const { bedId } = payload;
      if (!bedId || !canSwitchBed(state)) return state;
      const nextState = cloneGameState(state);
      return switchActiveBedInState(nextState, bedId) ? nextState : state;
    }

    case Actions.EXPAND_BED_GRID: {
      const { bedId, rows: newRows } = payload;
      if (!bedId || !Number.isInteger(newRows)) return state;
      const nextState = ensureActiveBedRecord(cloneGameState(state));
      const bed = nextState.campaign.beds?.[bedId];
      if (!bed) return state;
      const bedIsActive = bedId === nextState.campaign.activeBedId;

      const currentRows = (bedIsActive ? nextState.season.gridRows : bed.gridRows) ?? 4;
      const currentCols = (bedIsActive ? nextState.season.gridCols : bed.gridCols) ?? 8;
      const maxRows = Math.max(...GRID_UNLOCKS.map((u) => u.rows));

      if (newRows <= currentRows || newRows > maxRows) return state;

      const isActive = bedId === (nextState.campaign.activeBedId ?? 'player_plot');
      const newGrid = createGrid(currentCols, newRows);
      // Copy existing cell data into the new grid; the active bed lives in the
      // season projection, so expand that copy.
      const oldGrid = isActive ? (nextState.season.grid ?? []) : (bed.grid ?? []);
      for (let i = 0; i < oldGrid.length; i++) {
        newGrid[i] = { ...newGrid[i], ...oldGrid[i] };
      }

      bed.grid = attachGridMeta(newGrid, currentCols, newRows);
      bed.gridRows = newRows;
      bed.gridCols = currentCols;
      if (isActive) {
        nextState.season.grid = attachGridMeta(newGrid.map((cell) => ({ ...cell })), currentCols, newRows);
        nextState.season.gridCols = currentCols;
        nextState.season.gridRows = newRows;
      }
      return nextState;
    }

    case Actions.SET_TOKENS: {
      const nextState = cloneGameState(state);
      nextState.campaign.tokens = Math.max(0, Number(payload.tokens ?? 0));
      return nextState;
    }

    case Actions.VILLAGE_SHOP_BUY: {
      // One atomic village purchase: coins out, item in, or nothing changes.
      const itemId = typeof payload.itemId === 'string' ? payload.itemId : '';
      const price = Math.floor(Number(payload.price));
      const count = Math.max(1, Math.floor(Number(payload.count ?? 1)) || 1);
      if (!itemId || !Number.isFinite(price) || price < 0) return state;
      const before = clampCurrency(state.campaign?.currency?.balance ?? 0);
      if (before < price) return state;
      const added = addItemToInventoryState(state.campaign.inventory, itemId, count);
      if (!added.success) return state;
      const nextState = cloneGameState(state);
      const after = clampCurrency(before - price);
      nextState.campaign.inventory = added.inventory;
      nextState.campaign.currency = {
        ...(nextState.campaign.currency ?? DEFAULT_CURRENCY_STATE),
        balance: after,
        ledger: [
          ...(nextState.campaign.currency?.ledger ?? []),
          {
            type: VILLAGE_SHOP_LEDGER_TYPE,
            itemId,
            count,
            delta: -price,
            before,
            after,
            timestamp: Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now(),
          },
        ].slice(-LEDGER_LIMIT),
      };
      return nextState;
    }


    case Actions.VILLAGE_SHOP_SELL: {
      // Free Play only: sell pantry crops at the seed stand for coins.
      const nextState = cloneGameState(state);
      const result = applyPantrySale(nextState.campaign, payload.cropId, payload.count, {
        timestamp: payload.timestamp,
      });
      if (!result.ok) return state;
      nextState.campaign = result.campaign;
      return nextState;
    }

    case Actions.ADD_STORY_LOG: {
      if (!payload.entry && !payload.type) return state;
      const nextState = cloneGameState(state);
      const entry = payload.entry ? cloneValue(payload.entry) : createStoryLogEntry(payload.type, payload);
      nextState.campaign.storyLog = [...(nextState.campaign.storyLog ?? []), entry];
      return nextState;
    }

    case Actions.RECORD_QUEST_CHOICE: {
      if (!payload.questId || !payload.outcomeId) return state;
      const nextState = cloneGameState(state);
      nextState.campaign.choiceLog = {
        ...(nextState.campaign.choiceLog ?? {}),
        [payload.questId]: {
          questId: payload.questId,
          outcomeId: payload.outcomeId,
          choiceId: payload.choiceId ?? payload.outcomeId,
          label: payload.label ?? payload.outcomeId,
          resolvedAt: payload.resolvedAt ?? Date.now(),
        },
      };
      return nextState;
    }

    case Actions.ADJUST_CURRENCY: {
      const nextState = cloneGameState(state);
      const delta = Number(payload.delta ?? 0);
      const before = nextState.campaign.currency?.balance ?? 0;
      const after = clampCurrency(before + delta);
      nextState.campaign.currency = {
        ...(nextState.campaign.currency ?? DEFAULT_CURRENCY_STATE),
        balance: after,
        ledger: [
          ...(nextState.campaign.currency?.ledger ?? []),
          { type: payload.reason ?? 'adjustment', delta, before, after, timestamp: payload.timestamp ?? Date.now() },
        ],
      };
      return nextState;
    }

    case Actions.RECORD_MARKET_PRICES: {
      if (!payload.season || !payload.prices) return state;
      const nextState = cloneGameState(state);
      const entry = {
        seed: payload.seed ?? nextState.campaign.market?.seed ?? DEFAULT_MARKET_STATE.seed,
        season: payload.season,
        prices: cloneValue(payload.prices),
        timestamp: payload.timestamp ?? Date.now(),
      };
      // One entry per season, most recent last, so the history covers the
      // last three distinct seasons instead of three repeats of today.
      const previous = (nextState.campaign.market?.priceHistory ?? [])
        .filter((existing) => !(existing?.season === entry.season && existing?.seed === entry.seed));
      nextState.campaign.market = {
        ...(nextState.campaign.market ?? DEFAULT_MARKET_STATE),
        priceHistory: [...previous, entry].slice(-3),
      };
      return nextState;
    }

    case Actions.MARKET_TRADE: {
      // One atomic trade: canonical prices, inventory, credits, and the
      // transaction record change together or not at all. The payload carries
      // only the request; every total is derived from the shared market math
      // so the client and the authority settle identically.
      const campaign = state.campaign ?? {};
      const balance = clampCurrency(campaign.currency?.balance ?? 0);
      const quote = quoteMarketTrade({
        count: payload.count,
        itemId: payload.itemId,
        kind: payload.kind,
        season: payload.season,
        wantItemId: payload.wantItemId,
      }, {
        balance,
        getItemCount: (itemId) => getInventoryItemCount(campaign.inventory, itemId),
        seed: campaign.market?.seed ?? DEFAULT_MARKET_STATE.seed,
      });
      if (!quote.ok) return state;

      let inventory = campaign.inventory;
      for (const give of quote.gives) {
        const removed = removeItemFromInventoryState(inventory, give.itemId, give.count);
        if (!removed.success) return state;
        inventory = removed.inventory;
      }
      for (const get of quote.gets) {
        const added = addItemToInventoryState(inventory, get.itemId, get.count);
        if (!added.success) return state;
        inventory = added.inventory;
      }

      const nextState = cloneGameState(state);
      const timestamp = Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now();
      const after = clampCurrency(balance + quote.balanceDelta);
      nextState.campaign.inventory = inventory;
      nextState.campaign.currency = {
        ...(nextState.campaign.currency ?? DEFAULT_CURRENCY_STATE),
        balance: after,
        ledger: [
          ...(nextState.campaign.currency?.ledger ?? []),
          { type: `market_${quote.kind}`, delta: quote.balanceDelta, before: balance, after, timestamp },
        ].slice(-50),
      };
      const transaction = {
        type: quote.kind,
        itemId: quote.itemId,
        count: quote.count,
        unitPrice: quote.unitPrice,
        total: quote.kind === 'buy' ? quote.cost : quote.revenue,
        season: quote.season,
        timestamp,
      };
      if (quote.kind === 'barter') {
        transaction.offerItemId = quote.itemId;
        transaction.offerCount = quote.count;
        transaction.wantItemId = quote.wantItemId;
        transaction.wantCount = quote.wantCount;
      }
      nextState.campaign.market = {
        ...(nextState.campaign.market ?? DEFAULT_MARKET_STATE),
        transactions: [...(nextState.campaign.market?.transactions ?? []), transaction],
      };
      return nextState;
    }

    case Actions.MARKET_RECONCILE: {
      // Applied only from a signed authority ack whose totals disagree with the
      // optimistic local trade: credits and the traded items snap to the
      // server-owned totals.
      const nextState = cloneGameState(state);
      let changed = false;
      if (Number.isFinite(payload.balance)) {
        const balance = clampCurrency(payload.balance);
        if (balance !== clampCurrency(nextState.campaign.currency?.balance ?? 0)) {
          nextState.campaign.currency = {
            ...(nextState.campaign.currency ?? DEFAULT_CURRENCY_STATE),
            balance,
          };
          changed = true;
        }
      }
      Object.entries(payload.itemTotals ?? {}).forEach(([itemId, total]) => {
        if (!Number.isInteger(total) || total < 0) return;
        const current = getInventoryItemCount(nextState.campaign.inventory, itemId);
        if (current > total) {
          nextState.campaign.inventory = removeItemFromInventoryState(nextState.campaign.inventory, itemId, current - total).inventory;
          changed = true;
        } else if (current < total) {
          const added = addItemToInventoryState(nextState.campaign.inventory, itemId, total - current);
          if (added.success) {
            nextState.campaign.inventory = added.inventory;
            changed = true;
          }
        }
      });
      return changed ? nextState : state;
    }

    case Actions.RECORD_MARKET_TRANSACTION: {
      if (!payload.transaction?.type) return state;
      const nextState = cloneGameState(state);
      const transaction = { timestamp: payload.transaction.timestamp ?? Date.now(), ...cloneValue(payload.transaction) };
      nextState.campaign.market = {
        ...(nextState.campaign.market ?? DEFAULT_MARKET_STATE),
        transactions: [...(nextState.campaign.market?.transactions ?? []), transaction],
      };
      nextState.campaign.currency = {
        ...(nextState.campaign.currency ?? DEFAULT_CURRENCY_STATE),
        balance: clampCurrency(payload.balance ?? nextState.campaign.currency?.balance ?? 0),
      };
      return nextState;
    }

    case Actions.REGISTER_CONTENT_PACK: {
      if (!payload.pack?.id) return state;
      const nextState = cloneGameState(state);
      const pack = cloneValue(payload.pack);
      const loaded = new Map((nextState.campaign.contentPacks?.loaded ?? []).map((entry) => [entry.id, entry]));
      loaded.set(pack.id, {
        id: pack.id,
        version: pack.version,
        title: pack.title ?? pack.id,
        registeredAt: payload.registeredAt ?? Date.now(),
      });
      nextState.campaign.contentPacks = {
        ...(nextState.campaign.contentPacks ?? DEFAULT_CONTENT_PACK_STATE),
        loaded: [...loaded.values()],
      };
      nextState.campaign.contentProvenance = [
        ...(nextState.campaign.contentProvenance ?? []),
        ...(payload.provenance ? cloneArray(payload.provenance) : []),
      ];
      return nextState;
    }

    case Actions.REJECT_CONTENT_PACK: {
      const nextState = cloneGameState(state);
      nextState.campaign.contentPacks = {
        ...(nextState.campaign.contentPacks ?? DEFAULT_CONTENT_PACK_STATE),
        rejected: [
          ...(nextState.campaign.contentPacks?.rejected ?? []),
          {
            id: payload.id ?? 'unknown-pack',
            errors: cloneArray(payload.errors ?? []),
            rejectedAt: payload.rejectedAt ?? Date.now(),
          },
        ],
      };
      return nextState;
    }

    default:
      return state;
  }
}

class Store {
  constructor(initialState) {
    this.state = normalizeGameState(initialState);
    this.subscribers = new Set();
  }

  getState() {
    return cloneGameState(this.state);
  }

  dispatch(action) {
    const nextState = gameReducer(this.state, action);
    if (nextState === this.state) {
      return this.getState();
    }

    this.state = normalizeGameState(nextState);
    const snapshot = this.getState();
    this.subscribers.forEach((callback) => callback(snapshot, action));
    return snapshot;
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    return () => this.unsubscribe(callback);
  }

  unsubscribe(callback) {
    this.subscribers.delete(callback);
  }
}

export {
  Actions,
  Store,
  cloneGameState,
  gameReducer,
  normalizeGameState,
};
