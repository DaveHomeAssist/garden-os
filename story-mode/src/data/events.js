/**
 * Event Registry — weighted draws from the canonical event deck.
 */
import eventDeck from 'specs/EVENT_DECK.json';

function normalizeAlreadyDrawn(alreadyDrawn) {
  return new Set(Array.isArray(alreadyDrawn) ? alreadyDrawn : []);
}

/** Free Play's chapter sentinel. Story chapters stay 1–12. */
export const SANDBOX_CHAPTER = 99;

/** Weather, critters, and neighbour beats. Story-only categories stay out. */
const SANDBOX_EVENT_CATEGORIES = new Set(['weather', 'critter', 'neighbor']);

function usesSandboxPool(chapter, sandboxRules) {
  return sandboxRules === true || chapter === SANDBOX_CHAPTER;
}

function isAvailableForChapter(event, chapter, sandboxRules = false) {
  if (usesSandboxPool(chapter, sandboxRules)) {
    return SANDBOX_EVENT_CATEGORIES.has(event.category);
  }
  if (!Array.isArray(event.chapterAvailability) || event.chapterAvailability.length === 0) {
    return true;
  }
  return event.chapterAvailability.includes(chapter);
}

function isAvailableForSeason(event, season) {
  if (!event.season) return true;
  return event.season === season;
}

function getMonthlyRestriction(event) {
  if (Array.isArray(event.months) && event.months.length) {
    return event.months;
  }
  const fallbackById = {
    S01: [1],
    U05: [2, 3],
    F01: [3],
    W08: [3],
  };
  return fallbackById[event.id] ?? null;
}

function isAvailableForMonth(event, month) {
  const months = getMonthlyRestriction(event);
  if (!months) return true;
  return months.includes(month);
}

function hashSeed(value) {
  const text = String(value ?? '');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function weightedPick(events, seed) {
  const totalWeight = events.reduce((sum, event) => sum + (event.drawWeight ?? 1), 0);
  if (totalWeight <= 0) {
    if (!events.length) return null;
    const idx = hashSeed(`${seed}|${events.map((event) => event.id).join(',')}`) % events.length;
    return events[idx] ?? null;
  }

  let cursor = (hashSeed(`${seed}|${events.map((event) => event.id).join(',')}`) / 0xFFFFFFFF) * totalWeight;
  for (const event of events) {
    cursor -= event.drawWeight ?? 1;
    if (cursor <= 0) return event;
  }

  return events[events.length - 1] ?? null;
}

export function drawEvent(season, chapter, alreadyDrawn = [], month = null, seedKey = null, options = {}) {
  const sandboxRules = options?.sandboxRules === true;
  const drawnIds = normalizeAlreadyDrawn(alreadyDrawn);
  const pool = (eventDeck.events ?? []).filter((event) => {
    if (!isAvailableForSeason(event, season)) return false;
    if (!isAvailableForChapter(event, chapter, sandboxRules)) return false;
    if (month !== null && !isAvailableForMonth(event, month)) return false;
    return !drawnIds.has(event.id);
  });

  const drawn = weightedPick(pool, `${season}|${seedKey ?? chapter}|${Array.from(drawnIds).sort().join(',')}`);
  return drawn ? { ...drawn } : null;
}

export function getMonthlyEvents(season, month, chapter, drawnThisSeason = [], options = {}) {
  const sandboxRules = options?.sandboxRules === true;
  const drawnIds = normalizeAlreadyDrawn(drawnThisSeason);
  return (eventDeck.events ?? [])
    .filter((event) => (
      isAvailableForSeason(event, season)
      && isAvailableForChapter(event, chapter, sandboxRules)
      && isAvailableForMonth(event, month)
      && !drawnIds.has(event.id)
    ))
    .sort((a, b) => (b.drawWeight ?? 1) - (a.drawWeight ?? 1))
    .map((event) => ({ ...event }));
}
