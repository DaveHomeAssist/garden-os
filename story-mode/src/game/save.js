import { isPersistentSaveTarget, isStorySaveSlot, campaignStorageKey, seasonStorageKey, isCampaignCompatibleWithTarget, FREEPLAY_SAVE_TARGET } from './save-target.js';
import {
  aliasStoredZones,
  buildSaveEnvelope,
  campaignFromStored,
  isSaveEnvelope,
  saveModeOf,
  seasonFromStored,
} from './save-envelope.js';
import { isSandboxRules } from './play-rules.js';
/**
 * Save System — Multi-slot localStorage persistence.
 * 3 independent save slots, each storing campaign + season state.
 */
import {
  CAMPAIGN_SCHEMA_VERSION,
  DEFAULT_CONTENT_PACK_STATE,
  DEFAULT_CURRENCY_STATE,
  DEFAULT_MARKET_STATE,
  DEFAULT_REPUTATION,
  DEFAULT_WORLD_STATE,
} from './state.js';
import {
  IndexedDbAuthorityJournal,
  sessionPointerKey,
} from '../engine/authority-cache.js';
import { normalizePlayerProfile } from '../data/player-profile.js';
import { normalizeQuestLedger } from './quest-ledger.js';
import { normalizeVillageState } from './village/village-state.js';
import { foldLegacyTokens } from './village/village-economy.js';
import { normalizeFreePlayProgress } from './freeplay-progress.js';
import { migrateNeighborIdentity } from '../data/npcs.js';
import { asSafeStorage, safeLocalStorage } from './safe-storage.js';

// Every storage access in this module goes through the never-throwing wrapper
// (H2): blocked third-party storage in the mixmash.games iframe must not stop
// Story Mode from booting. Saves fall back to memory for the tab's lifetime.
const store = safeLocalStorage;

const SAVE_SLOTS = 3;
const ACTIVE_SLOT_KEY = 'gos-story-active-slot';
const BACKUP_KEEP = 3;
const corruptCampaignSlots = new Set();
const corruptSeasonSlots = new Set();

const isValidSlot = isPersistentSaveTarget;

const campaignKey = campaignStorageKey;

const seasonKey = seasonStorageKey;

const VALID_SEASONS = ['spring', 'summer', 'fall', 'winter'];

function isPlainRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Array fields that always exist on a campaign: non-arrays become []. */
const REQUIRED_ARRAY_FIELDS = [
  'completedChapters',
  'seasonHistory',
  'recipesCompleted',
  'seenCutsceneIds',
];

/** Array fields that may be absent (callers default them): non-arrays are dropped. */
const OPTIONAL_ARRAY_FIELDS = ['cropsUnlocked', 'activeNeighbors', 'soilHealth'];

/**
 * H4 (bug pass 2026-11-25): a save file or edited localStorage value can parse
 * as JSON but carry `keepsakes: "x"` or `journalEntries: {}`. Later code calls
 * .find / .map / .push / .length on these, so harvest threw and left input
 * locked. Coerce every array field here, keep only object entries in the
 * keepsake and journal lists, and keep chapter / season in their real ranges.
 */
function coerceCampaignShape(parsed) {
  const out = {};
  for (const field of REQUIRED_ARRAY_FIELDS) {
    out[field] = Array.isArray(parsed[field]) ? [...parsed[field]] : [];
  }
  for (const field of OPTIONAL_ARRAY_FIELDS) {
    if (parsed[field] === undefined || parsed[field] === null) continue;
    out[field] = Array.isArray(parsed[field]) ? [...parsed[field]] : undefined;
  }
  out.keepsakes = Array.isArray(parsed.keepsakes)
    ? parsed.keepsakes.filter((entry) => isPlainRecord(entry) && entry.id != null)
    : [];
  out.journalEntries = Array.isArray(parsed.journalEntries)
    ? parsed.journalEntries.filter(isPlainRecord)
    : [];
  const chapter = Number.parseInt(parsed.currentChapter, 10);
  out.currentChapter = Number.isFinite(chapter) && chapter >= 1 ? chapter : 1;
  if (parsed.currentSeason !== undefined) {
    out.currentSeason = VALID_SEASONS.includes(parsed.currentSeason)
      ? parsed.currentSeason
      : VALID_SEASONS[(out.currentChapter - 1) % 4];
  }
  return out;
}

function normalizeCampaignSave(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = campaignFromStored(raw);
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  // v10 -> v11: shop tokens (never credited) fold into the shared coin balance.
  const parsed = foldLegacyTokens(source);
  const identity = migrateNeighborIdentity(parsed);
  const normalized = {
    ...parsed,
    ...coerceCampaignShape(parsed),
    version: CAMPAIGN_SCHEMA_VERSION,
    playerProfile: normalizePlayerProfile(parsed.playerProfile),
    questLog: parsed.questLog ?? {},
    // Saves from before the quest ledger existed get an empty ledger here.
    questLedger: normalizeQuestLedger(parsed.questLedger),
    choiceLog: parsed.choiceLog ?? {},
    storyLog: Array.isArray(parsed.storyLog) ? [...parsed.storyLog] : [],
    reputation: { ...DEFAULT_REPUTATION, ...identity.reputation },
    zoneReputation: { ...(parsed.zoneReputation ?? {}) },
    mode: saveModeOf(parsed),
    sandbox: saveModeOf(parsed) === 'sandbox',
    worldState: aliasStoredZones({
      ...DEFAULT_WORLD_STATE,
      ...(parsed.worldState ?? {}),
      visitedZones: [...new Set(parsed.worldState?.visitedZones ?? DEFAULT_WORLD_STATE.visitedZones)],
    }),
    currency: {
      ...DEFAULT_CURRENCY_STATE,
      ...(parsed.currency ?? {}),
      ledger: Array.isArray(parsed.currency?.ledger) ? [...parsed.currency.ledger] : [],
    },
    market: {
      ...DEFAULT_MARKET_STATE,
      ...(parsed.market ?? {}),
      priceHistory: Array.isArray(parsed.market?.priceHistory) ? [...parsed.market.priceHistory].slice(-3) : [],
      transactions: Array.isArray(parsed.market?.transactions) ? [...parsed.market.transactions] : [],
    },
    contentPacks: {
      ...DEFAULT_CONTENT_PACK_STATE,
      ...(parsed.contentPacks ?? {}),
      loaded: Array.isArray(parsed.contentPacks?.loaded) ? [...parsed.contentPacks.loaded] : [],
      rejected: Array.isArray(parsed.contentPacks?.rejected) ? [...parsed.contentPacks.rejected] : [],
    },
    contentProvenance: Array.isArray(parsed.contentProvenance) ? [...parsed.contentProvenance] : [],
    beds: parsed.beds ?? {},
    activeBedId: parsed.activeBedId ?? 'player_plot',
    biomeCropsUnlocked: Array.isArray(parsed.biomeCropsUnlocked)
      ? [...parsed.biomeCropsUnlocked]
      : [],
    gameMode: parsed.gameMode ?? 'story',
    // v9 -> v10: saves from before the village spawn at the village spawn point.
    village: normalizeVillageState(parsed.village),
    ...(identity.activeNeighbors ? { activeNeighbors: identity.activeNeighbors } : {}),
  };
  if (parsed.sandbox || parsed.freePlay) {
    normalized.freePlay = normalizeFreePlayProgress(parsed.freePlay, {
      season: normalized.currentSeason ?? parsed.currentSeason ?? 'spring',
      seasonIndex: Number.isInteger(parsed.freePlaySeasonIndex) ? parsed.freePlaySeasonIndex : 0,
    });
  }
  return normalized;
}

function normalizeSeasonSave(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (Array.isArray(parsed?.grid)) {
    return {
      ...parsed,
      grid: {
        cells: parsed.grid,
        cols: parsed.gridCols ?? 8,
        rows: parsed.gridRows ?? 4,
      },
    };
  }
  return parsed;
}

function getSessionPointer(slot, storage = safeLocalStorage) {
  const safe = asSafeStorage(storage);
  if (!isValidSlot(slot) || !safe) return null;
  return safe.getItem(sessionPointerKey(slot));
}

function deleteAuthoritySessionPointer(slot, storage = safeLocalStorage) {
  const safe = asSafeStorage(storage);
  if (!isValidSlot(slot) || !safe) return;
  safe.removeItem(sessionPointerKey(slot));
}

function savedAtMs(value) {
  const ms = Date.parse(value ?? '');
  return Number.isFinite(ms) ? ms : 0;
}

function campaignSavedAtMs(campaign) {
  return savedAtMs(campaign?.updatedAt ?? campaign?.createdAt);
}

function snapshotSavedAtMs(snapshot) {
  return savedAtMs(
    snapshot?.savedAt
      ?? snapshot?.state?.campaign?.updatedAt
      ?? snapshot?.state?.campaign?.createdAt,
  );
}

function buildSaveEntry(slot, campaign, { isCorrupt = false } = {}) {
  if (!campaign) {
    return { slot, campaign: null, isEmpty: !isCorrupt, isCorrupt };
  }

  const seasonOrder = ['spring', 'summer', 'fall', 'winter'];
  const seasonIdx = ((campaign.currentChapter - 1) % 4);
  const season = campaign.currentSeason ?? seasonOrder[seasonIdx] ?? 'spring';
  const journal = Array.isArray(campaign.journalEntries) ? campaign.journalEntries.filter(isPlainRecord) : [];
  const lastEntry = journal.slice(-1)[0] ?? null;
  return {
    slot,
    campaign,
    playerProfile: normalizePlayerProfile(campaign.playerProfile),
    isEmpty: false,
    isCorrupt,
    chapter: campaign.currentChapter,
    season,
    seasonEmoji: SEASON_EMOJIS[season] ?? '🌱',
    score: lastEntry?.score ?? 0,
    grade: lastEntry?.grade ?? null,
    updatedAt: campaign.updatedAt ?? campaign.createdAt,
    activeQuests: Object.values(campaign.questLog ?? {}).filter((entry) => (
      entry?.state === 'ACCEPTED' || entry?.state === 'IN_PROGRESS'
    )).length,
    zonesVisited: (campaign.worldState?.visitedZones ?? DEFAULT_WORLD_STATE.visitedZones).length,
    gradeHistory: journal.map((e) => ({
      chapter: e.chapter,
      grade: e.grade,
    })),
  };
}

export function getActiveSaveSlot() {
  const raw = store.getItem(ACTIVE_SLOT_KEY);
  const slot = raw !== null ? parseInt(raw, 10) : 0;
  return isStorySaveSlot(slot) ? slot : 0;
}

export function setActiveSaveSlot(slot) {
  if (!isStorySaveSlot(slot)) return;
  store.setItem(ACTIVE_SLOT_KEY, String(slot));
}

/**
 * Shape a live campaign into the object that gets persisted (and exported).
 * Pure: does not touch storage. `touch: false` keeps the campaign's own
 * updatedAt (export) instead of stamping now (save).
 */
export function prepareCampaignForSave(campaign, { touch = true } = {}) {
  if (!campaign || typeof campaign !== 'object') return null;
  const identity = migrateNeighborIdentity(campaign);
  const worldState = aliasStoredZones({
    ...DEFAULT_WORLD_STATE,
    ...(campaign.worldState ?? {}),
    visitedZones: [...new Set(campaign.worldState?.visitedZones ?? DEFAULT_WORLD_STATE.visitedZones)],
  });
  const mode = saveModeOf(campaign);
  return {
    ...campaign,
    version: CAMPAIGN_SCHEMA_VERSION,
    mode,
    sandbox: mode === 'sandbox',
    playerProfile: normalizePlayerProfile(campaign.playerProfile),
    questLog: { ...(campaign.questLog ?? {}) },
    questLedger: normalizeQuestLedger(campaign.questLedger),
    choiceLog: { ...(campaign.choiceLog ?? {}) },
    storyLog: Array.isArray(campaign.storyLog) ? [...campaign.storyLog] : [],
    reputation: { ...DEFAULT_REPUTATION, ...identity.reputation },
    ...(identity.activeNeighbors ? { activeNeighbors: identity.activeNeighbors } : {}),
    zoneReputation: { ...(campaign.zoneReputation ?? {}) },
    worldState,
    currency: {
      ...DEFAULT_CURRENCY_STATE,
      ...(campaign.currency ?? {}),
      ledger: Array.isArray(campaign.currency?.ledger) ? [...campaign.currency.ledger] : [],
    },
    market: {
      ...DEFAULT_MARKET_STATE,
      ...(campaign.market ?? {}),
      priceHistory: Array.isArray(campaign.market?.priceHistory) ? [...campaign.market.priceHistory].slice(-3) : [],
      transactions: Array.isArray(campaign.market?.transactions) ? [...campaign.market.transactions] : [],
    },
    contentPacks: {
      ...DEFAULT_CONTENT_PACK_STATE,
      ...(campaign.contentPacks ?? {}),
      loaded: Array.isArray(campaign.contentPacks?.loaded) ? [...campaign.contentPacks.loaded] : [],
      rejected: Array.isArray(campaign.contentPacks?.rejected) ? [...campaign.contentPacks.rejected] : [],
    },
    contentProvenance: Array.isArray(campaign.contentProvenance) ? [...campaign.contentProvenance] : [],
    beds: campaign.beds ?? {},
    activeBedId: campaign.activeBedId ?? 'player_plot',
    biomeCropsUnlocked: Array.isArray(campaign.biomeCropsUnlocked)
      ? [...campaign.biomeCropsUnlocked]
      : [],
    gameMode: campaign.gameMode ?? 'story',
    village: normalizeVillageState(campaign.village),
    ...(isSandboxRules(campaign) || campaign.freePlay ? {
      freePlay: normalizeFreePlayProgress(campaign.freePlay, {
        season: campaign.currentSeason ?? 'spring',
        seasonIndex: Number.isInteger(campaign.freePlaySeasonIndex) ? campaign.freePlaySeasonIndex : 0,
      }),
    } : {}),
    updatedAt: touch ? new Date().toISOString() : (campaign.updatedAt ?? new Date().toISOString()),
  };
}

function parseStoredJson(raw) {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (error) {
    return { ok: false, error };
  }
}

function storageKeys() {
  const keys = [];
  const count = store.length ?? 0;
  for (let index = 0; index < count; index += 1) {
    const key = store.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

function backupPrefix(storageKey) {
  return `gos-backup-${storageKey}-`;
}

function backupKeysFor(storageKey) {
  const prefix = backupPrefix(storageKey);
  return storageKeys().filter((key) => key.startsWith(prefix)).sort();
}

let backupSequence = 0;

/** Keep the untouched raw string. Newest keys sort last; only 3 remain. */
function writeUntouchedBackup(storageKey, raw) {
  if (typeof raw !== 'string') return;
  backupSequence += 1;
  const key = `${backupPrefix(storageKey)}${Date.now()}-${String(backupSequence).padStart(4, '0')}`;
  store.setItem(key, raw);
  const keys = backupKeysFor(storageKey);
  keys.slice(0, Math.max(0, keys.length - BACKUP_KEEP)).forEach((old) => store.removeItem(old));
}

function latestBackupRaw(storageKey) {
  const keys = backupKeysFor(storageKey);
  if (!keys.length) return null;
  return store.getItem(keys[keys.length - 1]);
}

function readEnvelope(slot) {
  const raw = store.getItem(campaignKey(slot));
  const parsed = parseStoredJson(raw);
  return parsed.ok && isSaveEnvelope(parsed.value) ? parsed.value : null;
}

function writeEnvelope(slot, campaign, season) {
  const envelope = buildSaveEnvelope(campaign, season ?? null);
  if (!store.setItem(campaignKey(slot), JSON.stringify(envelope))) return null;
  corruptCampaignSlots.delete(slot);
  return envelope;
}

function seasonFromEnvelopeOrKey(slot) {
  const envelope = readEnvelope(slot);
  if (envelope && Object.prototype.hasOwnProperty.call(envelope.garden, 'season') && envelope.garden.season) {
    return normalizeSeasonSave(envelope.garden.season);
  }
  return null;
}

function migrateLegacyCampaign(slot, raw, value) {
  const campaign = normalizeCampaignSave(value);
  if (!campaign || !isCampaignCompatibleWithTarget(campaign, slot)) return null;
  const seasonKeyName = seasonKey(slot);
  const seasonRaw = store.getItem(seasonKeyName);
  writeUntouchedBackup(campaignKey(slot), raw);
  if (typeof seasonRaw === 'string' && parseStoredJson(seasonRaw).ok) writeUntouchedBackup(seasonKeyName, seasonRaw);
  const seasonParsed = typeof seasonRaw === 'string' ? parseStoredJson(seasonRaw) : { ok: false };
  const season = seasonParsed.ok ? normalizeSeasonSave(seasonParsed.value) : null;
  if (!writeEnvelope(slot, campaign, season)) return null;
  return campaign;
}

function campaignFromRaw(slot, raw, { fromBackup = false } = {}) {
  const parsed = parseStoredJson(raw);
  if (!parsed.ok) return null;
  if (isSaveEnvelope(parsed.value)) {
    const campaign = normalizeCampaignSave(parsed.value);
    if (!campaign || !isCampaignCompatibleWithTarget(campaign, slot)) return null;
    if (fromBackup) store.setItem(campaignKey(slot), raw);
    corruptCampaignSlots.delete(slot);
    return campaign;
  }
  if (fromBackup) {
    const campaign = normalizeCampaignSave(parsed.value);
    if (!campaign || !isCampaignCompatibleWithTarget(campaign, slot)) return null;
    const season = seasonFromStored(parsed.value) ?? seasonFromEnvelopeOrKey(slot);
    if (!writeEnvelope(slot, campaign, season)) return null;
    return campaign;
  }
  return migrateLegacyCampaign(slot, raw, parsed.value);
}

export function saveCampaign(campaign, slot) {
  if (!isCampaignCompatibleWithTarget(campaign, slot)) return null;
  const toSave = prepareCampaignForSave(campaign);
  if (!toSave) return null;
  try {
    const season = seasonFromEnvelopeOrKey(slot);
    if (!writeEnvelope(slot, toSave, season)) return null;
    return toSave;
  } catch (e) {
    console.warn('[GOS] Save failed:', e.message);
    return null;
  }
}

export function loadCampaign(slot) {
  if (!isValidSlot(slot)) return null;
  const key = campaignKey(slot);
  try {
    const raw = store.getItem(key);
    if (!raw) {
      corruptCampaignSlots.delete(slot);
      return null;
    }
    const campaign = campaignFromRaw(slot, raw);
    if (campaign) return campaign;
    const backup = latestBackupRaw(key);
    if (typeof backup === 'string' && backup !== raw) {
      const restored = campaignFromRaw(slot, backup, { fromBackup: true });
      if (restored) return restored;
    }
    corruptCampaignSlots.add(slot);
    console.warn('[GOS] Campaign save unreadable.');
    return null;
  } catch (error) {
    corruptCampaignSlots.add(slot);
    console.warn('[GOS] Campaign save unreadable:', error?.message ?? error);
    return null;
  }
}

/**
 * Overwrite one slot with an already-validated campaign + season pair (used
 * by save-file import). Both go through the same migration a normal load
 * uses, so older saves are brought up to the current schema on the way in.
 */
export function writeSlotSave(slot, { campaign, season = null } = {}) {
  if (!isValidSlot(slot)) {
    return { ok: false, error: 'Invalid save slot.' };
  }
  const migratedCampaign = normalizeCampaignSave(campaign);
  if (!migratedCampaign) {
    return { ok: false, error: 'This backup has no campaign data.' };
  }
  if (!isCampaignCompatibleWithTarget(migratedCampaign, slot)) {
    return { ok: false, error: 'Story saves and the independent Free Play world cannot replace each other.' };
  }
  const migratedSeason = normalizeSeasonSave(season);
  const campaignJson = JSON.stringify(buildSaveEnvelope(migratedCampaign, migratedSeason));
  const seasonJson = migratedSeason ? JSON.stringify(migratedSeason) : null;
  const previousCampaign = store.getItem(campaignKey(slot));
  const previousSeason = store.getItem(seasonKey(slot));
  try {
    if (!store.setItem(campaignKey(slot), campaignJson)) {
      throw new Error('storage is full');
    }
    if (seasonJson) {
      if (!store.setItem(seasonKey(slot), seasonJson)) throw new Error('storage is full');
    } else {
      store.removeItem(seasonKey(slot));
    }
  } catch (error) {
    // Do not leave a half-written slot behind (e.g. quota hit on the season).
    try {
      if (previousCampaign === null) store.removeItem(campaignKey(slot));
      else store.setItem(campaignKey(slot), previousCampaign);
      if (previousSeason === null) store.removeItem(seasonKey(slot));
      else store.setItem(seasonKey(slot), previousSeason);
    } catch {
      // Best effort only.
    }
    return { ok: false, error: `Could not write the save to this browser's storage (${error?.message ?? 'storage error'}).` };
  }
  // The imported local save is now the source of truth for this slot; drop any
  // stale authority-session pointer so an older IndexedDB snapshot cannot shadow it.
  deleteAuthoritySessionPointer(slot);
  corruptCampaignSlots.delete(slot);
  corruptSeasonSlots.delete(slot);
  return { ok: true, campaign: migratedCampaign, season: migratedSeason };
}

export function deleteCampaign(slot) {
  if (!isValidSlot(slot)) return;
  store.removeItem(campaignKey(slot));
  store.removeItem(seasonKey(slot));
  deleteAuthoritySessionPointer(slot);
  corruptCampaignSlots.delete(slot);
  corruptSeasonSlots.delete(slot);
}

/**
 * Copy of a live season without the circular campaign reference, with the
 * grid in its persisted { cells, cols, rows } shape. Pure.
 */
export function prepareSeasonForSave(season) {
  if (!season || typeof season !== 'object') return null;
  return {
    ...season,
    campaign: undefined,
    grid: {
      cells: Array.isArray(season.grid) ? season.grid : (season.grid?.cells ?? []),
      cols: season.gridCols ?? season.grid?.cols ?? 8,
      rows: season.gridRows ?? season.grid?.rows ?? 4,
    },
  };
}

export function saveSeasonState(season, slot) {
  if (!season || !isValidSlot(slot)) return null;
  try {
    const toSave = prepareSeasonForSave(season);
    const seasonJson = JSON.stringify(toSave);
    const previousSeason = store.getItem(seasonKey(slot));
    if (!store.setItem(seasonKey(slot), seasonJson)) return null;
    const envelope = readEnvelope(slot);
    if (envelope) {
      envelope.garden.season = toSave;
      if (toSave.season) envelope.season = toSave.season;
      if (!store.setItem(campaignKey(slot), JSON.stringify(envelope))) {
        if (previousSeason === null) store.removeItem(seasonKey(slot));
        else store.setItem(seasonKey(slot), previousSeason);
        console.warn('[GOS] Season save failed: the garden envelope could not be updated.');
        return null;
      }
    }
    corruptSeasonSlots.delete(slot);
    return toSave;
  } catch (e) {
    console.warn('[GOS] Season save failed:', e.message);
    return null;
  }
}

export function loadSeasonState(slot) {
  if (!isValidSlot(slot)) return null;
  try {
    const fromEnvelope = seasonFromEnvelopeOrKey(slot);
    if (fromEnvelope) {
      corruptSeasonSlots.delete(slot);
      return fromEnvelope;
    }
    const key = seasonKey(slot);
    const raw = store.getItem(key);
    if (!raw) {
      corruptSeasonSlots.delete(slot);
      return null;
    }
    const parsed = parseStoredJson(raw);
    if (!parsed.ok) {
      const backup = latestBackupRaw(key);
      const restored = typeof backup === 'string' ? parseStoredJson(backup) : { ok: false };
      if (!restored.ok) {
        corruptSeasonSlots.add(slot);
        console.warn('[GOS] Season save unreadable:', parsed.error?.message ?? parsed.error);
        return null;
      }
      store.setItem(key, backup);
      corruptSeasonSlots.delete(slot);
      return normalizeSeasonSave(restored.value);
    }
    corruptSeasonSlots.delete(slot);
    return normalizeSeasonSave(parsed.value);
  } catch (error) {
    corruptSeasonSlots.add(slot);
    console.warn('[GOS] Season save unreadable:', error?.message ?? error);
    return null;
  }
}

const SEASON_EMOJIS = { spring: '🌱', summer: '☀️', fall: '🍂', winter: '❄️' };

export async function loadAuthoritySnapshotSave(slot, {
  indexedDB = globalThis.indexedDB,
  storage = safeLocalStorage,
} = {}) {
  const sessionId = getSessionPointer(slot, storage);
  if (!sessionId) return null;
  const journal = new IndexedDbAuthorityJournal({ indexedDB });
  if (!journal.available) return null;

  try {
    const snapshot = await journal.readSnapshot(sessionId);
    if (!snapshot?.state || snapshot.slot !== slot
      || !isCampaignCompatibleWithTarget(snapshot.state.campaign, slot)) return null;
    return {
      campaign: normalizeCampaignSave(snapshot.state.campaign),
      season: normalizeSeasonSave(snapshot.state.season),
      sessionId,
      snapshot,
    };
  } catch (error) {
    console.warn('[GOS] Authority snapshot unreadable:', error?.message ?? error);
    return null;
  } finally {
    await journal.close().catch(() => {});
  }
}

export async function listSavesWithAuthoritySnapshots(options = {}) {
  const authoritySaves = {};
  await Promise.all(Array.from({ length: SAVE_SLOTS }, async (_entry, slot) => {
    const authority = await loadAuthoritySnapshotSave(slot, options);
    if (authority?.campaign) authoritySaves[slot] = authority.campaign;
  }));
  return listSaves({ authoritySaves });
}

export async function loadBestAvailableSave(slot, options = {}) {
  const localCampaign = loadCampaign(slot);
  const authority = await loadAuthoritySnapshotSave(slot, options);

  if (!authority?.campaign) {
    return {
      campaign: localCampaign,
      season: localCampaign ? loadSeasonState(slot) : null,
      source: localCampaign ? 'localStorage' : 'empty',
    };
  }

  if (!localCampaign || campaignSavedAtMs(localCampaign) <= snapshotSavedAtMs(authority.snapshot)) {
    return {
      campaign: authority.campaign,
      season: authority.season,
      source: 'authority',
    };
  }

  return {
    campaign: localCampaign,
    season: loadSeasonState(slot),
    source: 'localStorage',
  };
}

export function listSaves({ authoritySaves = {} } = {}) {
  const saves = [];
  for (let slot = 0; slot < SAVE_SLOTS; slot++) {
    const rawCampaign = store.getItem(campaignKey(slot));
    const campaign = loadCampaign(slot) ?? authoritySaves[slot] ?? null;
    if (!campaign) {
      const hasPointer = Boolean(getSessionPointer(slot));
      const isCorrupt = rawCampaign !== null || corruptCampaignSlots.has(slot) || hasPointer;
      saves.push(buildSaveEntry(slot, null, { isCorrupt }));
    } else {
      const rawSeason = store.getItem(seasonKey(slot));
      const seasonCorrupt = rawSeason !== null && loadSeasonState(slot) === null;
      saves.push(buildSaveEntry(slot, campaign, { isCorrupt: seasonCorrupt }));
    }
  }
  return saves;
}

/** The Free Play key, shown on the title as the Sandbox world. */
export function getSandboxSaveEntry({ authorityCampaign = null } = {}) {
  const slot = FREEPLAY_SAVE_TARGET;
  const rawCampaign = store.getItem(campaignKey(slot));
  const campaign = loadCampaign(slot) ?? authorityCampaign ?? null;
  if (!campaign) {
    const hasPointer = Boolean(getSessionPointer(slot));
    const isCorrupt = rawCampaign !== null || corruptCampaignSlots.has(slot) || hasPointer;
    return buildSaveEntry(slot, null, { isCorrupt });
  }
  const seasonCorrupt = loadSeasonState(slot) === null && store.getItem(seasonKey(slot)) !== null;
  return buildSaveEntry(slot, campaign, { isCorrupt: seasonCorrupt });
}

export function awardKeepsake(campaign, keepsakeId, meta = {}) {
  if (!campaign || typeof campaign !== 'object') return null;
  if (!Array.isArray(campaign.keepsakes)) {
    campaign.keepsakes = [];
  }
  const existing = campaign.keepsakes.find((entry) => entry?.id === keepsakeId);
  if (existing) return null;

  const awarded = {
    id: keepsakeId,
    earnedAt: new Date().toISOString(),
    ...meta,
  };
  campaign.keepsakes.push(awarded);
  return awarded;
}

export function pushJournalEntry(campaign, entry) {
  if (!campaign || typeof campaign !== 'object' || !entry || typeof entry !== 'object') return;
  if (!Array.isArray(campaign.journalEntries)) {
    campaign.journalEntries = [];
  }

  campaign.journalEntries.push({
    chapter: entry.chapter,
    season: entry.season,
    score: entry.score,
    grade: entry.grade,
    eventsEncountered: [...(entry.eventsEncountered ?? [])],
    cropsPlanted: [...(entry.cropsPlanted ?? [])],
    timestamp: entry.timestamp ?? new Date().toISOString(),
  });
}

export function subscribeToStoreSaves(store, resolveSlot, options = {}) {
  if (!store?.subscribe) {
    return () => {};
  }

  const shouldPersist = options.shouldPersist ?? (() => true);

  return store.subscribe((state, action) => {
    const slot = typeof resolveSlot === 'function' ? resolveSlot(action, state) : resolveSlot;
    if (!isValidSlot(slot)) return;
    if (!shouldPersist(state, action)) return;
    saveCampaign(state.campaign, slot);
    saveSeasonState(state.season, slot);
  });
}

export {
  SAVE_SLOTS,
  normalizeCampaignSave as migrateCampaignSave,
  normalizeSeasonSave as migrateSeasonSave,
};

export function hasSaveTarget(target) {
  return isPersistentSaveTarget(target) && Boolean(store.getItem(campaignKey(target)) || getSessionPointer(target));
}
