import { asSafeStorage, safeLocalStorage } from './safe-storage.js';

/**
 * One-world flag (plan slices S0–S1). Off by default, so Story Mode stays
 * exactly as it ships today.
 *
 * Turn it on once, then reload:
 *   ?oneworld=1
 * That writes localStorage `gos-oneworld=1`, so later loads (including a
 * save reload) keep it without the query. Turn it off with `?oneworld=0`.
 *
 * With the flag on, a Story save can travel to the Village and back. Quests
 * stay chapter-gated and neighbours stay on their story schedules. Free Play
 * does not need the flag.
 */

export const ONE_WORLD_QUERY = 'oneworld';
export const ONE_WORLD_STORAGE_KEY = 'gos-oneworld';

let forced;

function readStoredFlag(storage) {
  try {
    return storage?.getItem?.(ONE_WORLD_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredFlag(storage, on) {
  try {
    storage?.setItem?.(ONE_WORLD_STORAGE_KEY, on ? '1' : '0');
  } catch {
    // Storage can be blocked. The query value still applies for this call.
  }
}

/**
 * Reading `window.localStorage` itself throws a SecurityError when third-party
 * storage is blocked. That access has to sit inside a guard. The page uses
 * the shared safe store, which keeps the flag in memory for this tab when
 * the real store is blocked. A caller-supplied window is wrapped the same way.
 */
function flagStorage(env) {
  if (env === globalThis) return safeLocalStorage;
  try {
    return asSafeStorage(env?.localStorage);
  } catch {
    return null;
  }
}

/**
 * @param {object} [env] defaults to globalThis so tests can pass a fake window
 */
export function readOneWorldFlag(env = globalThis) {
  const params = new URLSearchParams(env?.location?.search ?? '');
  const storage = flagStorage(env);
  if (params.has(ONE_WORLD_QUERY)) {
    const raw = params.get(ONE_WORLD_QUERY);
    const on = raw === '1' || raw === 'true';
    writeStoredFlag(storage, on);
    return on;
  }
  return readStoredFlag(storage);
}

/** Test hook. Pass undefined to follow the URL and localStorage again. */
export function setOneWorldEnabled(value) {
  forced = value;
}

export function isOneWorldEnabled(env = globalThis) {
  if (forced !== undefined) return forced === true;
  return readOneWorldFlag(env);
}

/**
 * Free Play (and Keep Gardening, which is sandbox on a story slot) can use
 * the village without the flag. A story campaign can use it only while the
 * flag is on.
 */
export function campaignMayUseVillage(campaign) {
  if (!campaign) return false;
  if (campaign.sandbox === true) return true;
  return isOneWorldEnabled();
}
