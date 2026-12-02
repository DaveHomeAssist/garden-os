/**
 * Free Play goals: the 51-crop collection, repeatable seasonal bounties,
 * and best-bed score history.
 *
 * Stored on campaign.freePlay inside the existing gos-freeplay-* save.
 * Missing on older saves; normalizeFreePlayProgress fills the defaults.
 * Outcomes are deterministic from season index and harvest results.
 */
import { cropData } from '../data/loader.js';

export const CANONICAL_CROP_IDS = Object.freeze(Object.keys(cropData.crops));
const CANONICAL_CROP_SET = new Set(CANONICAL_CROP_IDS);
const HISTORY_LIMIT = 12;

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

function finiteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function buildFreePlayBounties(season, seasonIndex) {
  const index = Math.max(0, finiteNumber(seasonIndex, 0));
  const cropId = CANONICAL_CROP_IDS[hashString(`${index}|harvest`) % CANONICAL_CROP_IDS.length];
  const harvestTarget = 3 + (index % 3);
  const varietyTarget = 2 + (index % 3);
  const scoreTarget = 55 + (index % 5) * 5;
  return [
    {
      id: `fp-${index}-harvest`,
      kind: 'harvest',
      season,
      title: `Harvest ${harvestTarget} ${cropName(cropId)}`,
      cropId,
      target: harvestTarget,
      progress: 0,
      reward: 20 + harvestTarget * 2,
      claimed: false,
    },
    {
      id: `fp-${index}-variety`,
      kind: 'variety',
      season,
      title: `Harvest ${varietyTarget} different crops`,
      cropId: null,
      target: varietyTarget,
      progress: 0,
      reward: 25,
      claimed: false,
    },
    {
      id: `fp-${index}-score`,
      kind: 'score',
      season,
      title: `Finish a bed scoring ${scoreTarget} or better`,
      cropId: null,
      target: scoreTarget,
      progress: 0,
      reward: 30,
      claimed: false,
    },
  ];
}

function normalizeBounty(raw, season) {
  if (!raw || typeof raw !== 'object') return null;
  if (!['harvest', 'variety', 'score'].includes(raw.kind)) return null;
  const target = Math.max(1, Math.round(finiteNumber(raw.target, 1)));
  return {
    id: String(raw.id ?? `${raw.kind}-${season}`),
    kind: raw.kind,
    season: raw.season ?? season,
    title: String(raw.title ?? raw.kind),
    cropId: raw.cropId && CANONICAL_CROP_SET.has(raw.cropId) ? raw.cropId : null,
    target,
    progress: Math.max(0, finiteNumber(raw.progress, 0)),
    reward: Math.max(0, Math.round(finiteNumber(raw.reward, 0))),
    claimed: raw.claimed === true,
  };
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row) => row && typeof row === 'object' && Number.isFinite(Number(row.score)))
    .map((row) => ({
      seasonIndex: Math.max(0, Math.round(finiteNumber(row.seasonIndex, 0))),
      season: row.season ?? 'spring',
      score: finiteNumber(row.score, 0),
      grade: row.grade ?? null,
    }))
    .slice(-HISTORY_LIMIT);
}

function normalizeCollection(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id) => CANONICAL_CROP_SET.has(id)))].sort();
}

/** Player snapshots that can later replace an NPC gardener on a village plot. */
export function normalizePlotSnapshots(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  Object.entries(raw).forEach(([plotId, snap]) => {
    if (!snap || snap.source !== 'player') return;
    const displayName = typeof snap.displayName === 'string' ? snap.displayName.trim() : '';
    if (!displayName) return;
    const beds = Array.isArray(snap.beds)
      ? snap.beds
        .filter((bed) => bed && typeof bed.cropId === 'string')
        .slice(0, 8)
        .map((bed) => ({ cropId: bed.cropId, name: bed.name ?? cropName(bed.cropId) }))
      : [];
    out[plotId] = {
      source: 'player',
      displayName,
      season: snap.season ?? null,
      beds,
      score: Number.isFinite(Number(snap.score)) ? Number(snap.score) : null,
      note: typeof snap.note === 'string' ? snap.note : 'A gardener left this bed here.',
    };
  });
  return out;
}

export function normalizeFreePlayProgress(raw, { season = 'spring', seasonIndex = 0 } = {}) {
  const index = Math.max(0, Math.round(finiteNumber(seasonIndex, 0)));
  const storedIndex = Number.isInteger(raw?.bountySeasonIndex) ? raw.bountySeasonIndex : null;
  const storedBounties = storedIndex === index && Array.isArray(raw?.bounties)
    ? raw.bounties.map((bounty) => normalizeBounty(bounty, season)).filter(Boolean)
    : [];
  const scoreHistory = normalizeHistory(raw?.scoreHistory);
  const bestFromHistory = scoreHistory.reduce((best, row) => Math.max(best, row.score), null);
  const storedBest = Number.isFinite(Number(raw?.bestScore)) ? Number(raw.bestScore) : null;
  const bestScore = bestFromHistory == null
    ? storedBest
    : Math.max(bestFromHistory, storedBest ?? bestFromHistory);
  return {
    collection: normalizeCollection(raw?.collection),
    scoreHistory,
    bestScore,
    bounties: storedBounties.length ? storedBounties : buildFreePlayBounties(season, index),
    bountySeasonIndex: index,
    plotSnapshots: normalizePlotSnapshots(raw?.plotSnapshots),
  };
}

export function ensureFreePlayProgress(campaign) {
  if (!campaign?.sandbox) return null;
  const seasonIndex = Number.isInteger(campaign.freePlaySeasonIndex) ? campaign.freePlaySeasonIndex : 0;
  campaign.freePlay = normalizeFreePlayProgress(campaign.freePlay, {
    season: campaign.currentSeason ?? 'spring',
    seasonIndex,
  });
  return campaign.freePlay;
}

function grantBountyCoins(campaign, amount, bounty, seasonIndex) {
  const before = Math.max(0, Math.round(finiteNumber(campaign.currency?.balance, 0)));
  const after = before + amount;
  const ledger = Array.isArray(campaign.currency?.ledger) ? campaign.currency.ledger : [];
  campaign.currency = {
    ...(campaign.currency ?? {}),
    balance: after,
    ledger: [...ledger, {
      type: 'freeplay_bounty',
      id: bounty.id,
      delta: amount,
      before,
      after,
      seasonIndex,
    }],
  };
}

/**
 * Record a Free Play harvest: collection, score history, and bounty payouts.
 * Claiming a bounty pays its coins once. Safe to call again; claimed bounties
 * are not paid twice.
 */
export function applyFreePlayHarvest(campaign, { yieldCounts = {}, score = 0, grade = null, season = null } = {}) {
  if (!campaign?.sandbox) return { claimed: [], coins: 0 };
  const progress = ensureFreePlayProgress(campaign);
  const seasonIndex = progress.bountySeasonIndex;
  const seasonName = season ?? campaign.currentSeason ?? 'spring';
  Object.entries(yieldCounts ?? {}).forEach(([cropId, count]) => {
    if (finiteNumber(count, 0) > 0 && CANONICAL_CROP_SET.has(cropId) && !progress.collection.includes(cropId)) {
      progress.collection.push(cropId);
    }
  });
  progress.collection.sort();
  const numericScore = finiteNumber(score, 0);
  const previousBest = Number.isFinite(Number(progress.bestScore)) ? Number(progress.bestScore) : numericScore;
  progress.scoreHistory.push({
    seasonIndex,
    season: seasonName,
    score: numericScore,
    grade: grade ?? null,
  });
  progress.scoreHistory = progress.scoreHistory.slice(-HISTORY_LIMIT);
  // The recent window drops old seasons. The personal best stays.
  progress.bestScore = Math.max(previousBest, numericScore);
  const distinct = Object.entries(yieldCounts ?? {})
    .filter(([cropId, count]) => finiteNumber(count, 0) > 0 && CANONICAL_CROP_SET.has(cropId))
    .length;
  const claimed = [];
  progress.bounties.forEach((bounty) => {
    if (bounty.kind === 'harvest') bounty.progress = finiteNumber(yieldCounts?.[bounty.cropId], 0);
    else if (bounty.kind === 'variety') bounty.progress = distinct;
    else if (bounty.kind === 'score') bounty.progress = numericScore;
    if (!bounty.claimed && bounty.progress >= bounty.target) {
      bounty.claimed = true;
      claimed.push(bounty);
    }
  });
  const coins = claimed.reduce((sum, bounty) => sum + bounty.reward, 0);
  if (coins > 0) {
    claimed.forEach((bounty) => grantBountyCoins(campaign, bounty.reward, bounty, seasonIndex));
  }
  campaign.freePlay = progress;
  return { claimed, coins };
}

/** New repeatable bounties for the season index already stored on the campaign. */
export function refreshFreePlayBounties(campaign) {
  if (!campaign?.sandbox) return null;
  const seasonIndex = Number.isInteger(campaign.freePlaySeasonIndex) ? campaign.freePlaySeasonIndex : 0;
  const season = campaign.currentSeason ?? 'spring';
  const previous = campaign.freePlay ?? {};
  campaign.freePlay = normalizeFreePlayProgress({
    ...previous,
    bountySeasonIndex: seasonIndex - 1,
  }, { season, seasonIndex });
  return campaign.freePlay;
}

export function summarizeFreePlayGoals(campaign) {
  const progress = campaign?.sandbox
    ? normalizeFreePlayProgress(campaign.freePlay, {
      season: campaign.currentSeason ?? 'spring',
      seasonIndex: Number.isInteger(campaign.freePlaySeasonIndex) ? campaign.freePlaySeasonIndex : 0,
    })
    : normalizeFreePlayProgress(null);
  return {
    found: progress.collection.length,
    total: CANONICAL_CROP_IDS.length,
    foundIds: progress.collection,
    bestScore: progress.bestScore,
    recent: [...progress.scoreHistory].reverse(),
    bounties: progress.bounties.map((bounty) => ({ ...bounty })),
  };
}
