/**
 * Game State — campaign + season state objects.
 */
import { getAllCrops, getCropsForChapter } from '../data/crops.js';
import { normalizePlayerProfile } from '../data/player-profile.js';
import { addItemToInventoryState, createInventoryState } from './inventory.js';
import { getDefaultSkillsState, getSkillXpMap } from './skills.js';
import { createQuestLedger } from './quest-ledger.js';
import { createDefaultVillageState } from './village/village-state.js';
import { ensureFreePlayProgress } from './freeplay-progress.js';

const PHASES = {
  PLANNING: 'PLANNING',
  EARLY_SEASON: 'EARLY_SEASON',
  MID_SEASON: 'MID_SEASON',
  LATE_SEASON: 'LATE_SEASON',
  HARVEST: 'HARVEST',
  TRANSITION: 'TRANSITION',
};

const BEAT_PHASES = [PHASES.EARLY_SEASON, PHASES.MID_SEASON, PHASES.LATE_SEASON];

const SEASONS = ['spring', 'summer', 'fall', 'winter'];

const COLS = 8;
const ROWS = 4;
const CELL_COUNT = COLS * ROWS;
// v10: campaign.village { position [x,z], facingY, insidePlot } (Free Play village).
// v11: the village shops spend currency.balance; legacy campaign.tokens fold into it on load.
// v12: one envelope (version, mode, chapter, season, zone, pose, garden) for Story and Sandbox.
const CAMPAIGN_SCHEMA_VERSION = 12;
const GRID_UNLOCKS = [
  { cols: 8, rows: 4, chapter: 1, gardeningLevel: 1 },
  { cols: 8, rows: 6, chapter: 6, gardeningLevel: 5 },
  { cols: 8, rows: 8, chapter: 10, gardeningLevel: 8 },
];
const DEFAULT_SITE_CONFIG = { sunHours: 6, trellis: true, orientation: 'ew' };
const DEFAULT_REPUTATION = { old_gus: 0, maya: 0, lila: 0 };
const DEFAULT_WORLD_STATE = {
  currentZone: 'player_plot',
  visitedZones: ['player_plot'],
  lastSpawnPoint: null,
  forageState: {
    cooldowns: {},
    history: {},
  },
};
const DEFAULT_CURRENCY_STATE = { balance: 100, ledger: [] };
const DEFAULT_MARKET_STATE = { seed: 'garden-os-market', priceHistory: [], transactions: [] };
const DEFAULT_CONTENT_PACK_STATE = { loaded: [], rejected: [] };
const DEFAULT_AUTHORITY_STATE = {
  authorityChecksum: null,
  authorityLastAckAt: null,
  authorityLastActionId: null,
  authoritySessionId: null,
  authorityTick: 0,
};

// All phases in order for progress indicator
const PHASE_ORDER = [
  PHASES.PLANNING,
  PHASES.EARLY_SEASON,
  PHASES.MID_SEASON,
  PHASES.LATE_SEASON,
  PHASES.HARVEST,
  PHASES.TRANSITION,
];

function attachGridMeta(cells, cols = COLS, rows = ROWS) {
  cells.cols = cols;
  cells.rows = rows;
  return cells;
}

function createGrid(cols = COLS, rows = ROWS) {
  return attachGridMeta(Array.from({ length: cols * rows }, () => ({
    cropId: null,
    protected: false,
    mulched: false,
    damageState: null,
    carryForwardType: null,
    eventModifier: 0,
    interventionBonus: 0,
    soilFatigue: 0,
    lastWateredAt: null,
  })), cols, rows);
}

function createEmptyGrid(cols = COLS, rows = ROWS) {
  return createGrid(cols, rows);
}

function getGridCols(grid, fallback = COLS) {
  return Number.isInteger(grid?.cols) ? grid.cols : fallback;
}

function getGridRows(grid, fallback = ROWS) {
  return Number.isInteger(grid?.rows) ? grid.rows : fallback;
}

function getAvailableGridSizes(chapter = 1, gardeningLevel = 1) {
  return GRID_UNLOCKS.filter((unlock) => (
    chapter >= unlock.chapter || gardeningLevel >= unlock.gardeningLevel
  ));
}

function createSeasonState(chapter, season, campaign = null, cols = COLS, rows = ROWS) {
  return {
    chapter,
    season,
    month: 1,
    phase: PHASES.PLANNING,
    beatIndex: 0,
    siteConfig: { ...DEFAULT_SITE_CONFIG },
    grid: createEmptyGrid(cols, rows),
    gridCols: cols,
    gridRows: rows,
    interventionTokens: 3,
    eventsDrawn: [],
    eventTitles: [],
    eventActive: null,
    interventionChosen: null,
    harvestResult: null,
    lastResolvedEvent: null,
    lastEventEffectSummary: null,
    newlyEarnedKeepsakes: [],
    winterReviewSeen: false,
    toolCooldowns: {},
    campaign,
  };
}

function createCampaignState() {
  const skills = getDefaultSkillsState();
  let inventory = createInventoryState();
  inventory = addItemToInventoryState(inventory, 'watering_can', 1).inventory;
  inventory = addItemToInventoryState(inventory, 'pruning_shears', 1).inventory;
  inventory = addItemToInventoryState(inventory, 'fertilizer_bag', 3).inventory;
  inventory = addItemToInventoryState(inventory, 'pest_spray', 3).inventory;
  inventory = addItemToInventoryState(inventory, 'mulch_bag', 3).inventory;
  return {
    version: CAMPAIGN_SCHEMA_VERSION,
    mode: 'story',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    currentChapter: 1,
    currentSeason: 'spring',
    playerProfile: normalizePlayerProfile(),
    complete: false,
    completedChapters: [],
    seasonHistory: [],
    pantry: {},
    recipesCompleted: [],
    keepsakes: [],
    sandbox: false,
    cropsUnlocked: getCropsForChapter(1).map((crop) => crop.id),
    journalEntries: [],
    lastSeasonReview: null,
    seenCutsceneIds: [],
    masteryRank: 0,
    soilHealth: Array(CELL_COUNT).fill(1.0),
    previousGrid: null,
    questLog: {},
    questLedger: createQuestLedger(),
    choiceLog: {},
    storyLog: [],
    reputation: { ...DEFAULT_REPUTATION },
    zoneReputation: {},
    worldState: { ...DEFAULT_WORLD_STATE, visitedZones: [...DEFAULT_WORLD_STATE.visitedZones] },
    activeNeighbors: ['neighbor_pat', 'neighbor_sam'],
    inventory,
    craftedItems: {},
    skills,
    skillXp: getSkillXpMap(skills),
    activeFestival: null,
    lastLevelUp: null,
    gameMode: 'story',
    // Legacy (v10 and earlier shop tokens, never credited). Always 0 now; see village-economy.js.
    tokens: 0,
    currency: { ...DEFAULT_CURRENCY_STATE, ledger: [] },
    market: { ...DEFAULT_MARKET_STATE, priceHistory: [], transactions: [] },
    contentPacks: { ...DEFAULT_CONTENT_PACK_STATE, loaded: [], rejected: [] },
    contentProvenance: [],
    beds: {},
    activeBedId: 'player_plot',
    village: createDefaultVillageState(),
  };
}

function createGameState() {
  const campaign = createCampaignState();
  const season = createSeasonState(1, 'spring', campaign);
  return {
    campaign,
    season,
    settings: {
      dayNightEnabled: false,
      audio: {
        masterVolume: 1,
        musicVolume: 0.5,
        sfxVolume: 0.7,
        ambientVolume: 0.3,
        muted: false,
      },
    },
    selectedCropId: null,
    cameraMode: 'overview',
    cameraWeight: 'overview',
    selectedWeight: 'overview',
    panelOpen: null,
    showChapterIntro: true,
    ...DEFAULT_AUTHORITY_STATE,
  };
}

function createPlannerState() {
  const campaign = createCampaignState();
  const PLANNER_COLS = 8;
  const PLANNER_ROWS = 6;
  campaign.sandbox = false;
  campaign.plannerMode = true;
  campaign.currentChapter = 1;
  campaign.cropsUnlocked = getAllCrops().map((c) => c.id);
  campaign.soilHealth = Array(PLANNER_COLS * PLANNER_ROWS).fill(1.0);
  campaign.gameMode = 'planner';
  const season = createSeasonState(1, 'spring', campaign, PLANNER_COLS, PLANNER_ROWS);
  // Lock phase to PLANNING — planner never advances
  season.phase = PHASES.PLANNING;
  season.interventionTokens = 0;
  season.eventsDrawn = [];
  season.eventActive = null;
  return {
    campaign,
    season,
    settings: {
      dayNightEnabled: false,
      audio: {
        masterVolume: 1,
        musicVolume: 0.5,
        sfxVolume: 0.7,
        ambientVolume: 0.3,
        muted: false,
      },
    },
    selectedCropId: null,
    cameraMode: 'overview',
    cameraWeight: 'overview',
    selectedWeight: 'overview',
    panelOpen: null,
    showChapterIntro: false,
    ...DEFAULT_AUTHORITY_STATE,
  };
}

function createSandboxState() {
  const campaign = createCampaignState();
  // Free Play scores exactly the bed the scene draws (8×4, see garden-scene.js
  // COLS/ROWS). A larger state grid left half the cells invisible and the
  // "0 / 64" counter impossible to fill. Bed size becomes an option later.
  const SANDBOX_COLS = COLS;
  const SANDBOX_ROWS = ROWS;
  campaign.sandbox = true;
  campaign.mode = 'sandbox';
  campaign.currentChapter = 99;
  campaign.freePlaySeasonIndex = 0;
  ensureFreePlayProgress(campaign);
  campaign.cropsUnlocked = getAllCrops().map((c) => c.id);
  campaign.soilHealth = Array(SANDBOX_COLS * SANDBOX_ROWS).fill(1.0);
  const season = createSeasonState(99, 'spring', campaign, SANDBOX_COLS, SANDBOX_ROWS);
  return {
    campaign,
    season,
    settings: {
      dayNightEnabled: false,
      audio: {
        masterVolume: 1,
        sfxVolume: 1,
        ambientVolume: 0.3,
        muted: false,
      },
    },
    selectedCropId: null,
    cameraMode: 'overview',
    cameraWeight: 'overview',
    selectedWeight: 'overview',
    panelOpen: null,
    showChapterIntro: false,
    ...DEFAULT_AUTHORITY_STATE,
  };
}

export {
  PHASES,
  BEAT_PHASES,
  SEASONS,
  COLS,
  ROWS,
  CELL_COUNT,
  GRID_UNLOCKS,
  CAMPAIGN_SCHEMA_VERSION,
  PHASE_ORDER,
  DEFAULT_SITE_CONFIG,
  attachGridMeta,
  createGrid,
  createEmptyGrid,
  createSeasonState,
  createCampaignState,
  createGameState,
  createSandboxState,
  createPlannerState,
  DEFAULT_REPUTATION,
  DEFAULT_WORLD_STATE,
  DEFAULT_CURRENCY_STATE,
  DEFAULT_MARKET_STATE,
  DEFAULT_CONTENT_PACK_STATE,
  DEFAULT_AUTHORITY_STATE,
  getGridCols,
  getGridRows,
  getAvailableGridSizes,
};
