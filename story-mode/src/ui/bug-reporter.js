/**
 * In-game bug reporter context collector, error ring buffer, local storage
 * helpers, and Cloudflare Worker submission client.
 */

import { FREEPLAY_SAVE_TARGET } from '../game/save-target.js';

export const BUGS_STORAGE_KEY = 'gos-story-bugs';
export const MAX_RECENT_ERRORS = 10;
export const DEFAULT_SUBMIT_TIMEOUT_MS = 10_000;

/**
 * Set this to the deployed Cloudflare Worker URL (e.g.
 * 'https://garden-os-bug-reporter.<subdomain>.workers.dev') once deployed.
 * Leaving it null keeps local-only saving active without dead network calls.
 */
export const DEFAULT_BUG_REPORT_ENDPOINT = null;

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'id_token',
  'key',
  'apikey',
  'api_key',
  'secret',
  'auth',
  'code',
  'email',
  'password',
]);

const recentErrors = [];
let errorCollectorInstalled = false;
let uninstallErrorCollector = null;

function trimString(value, maxLength = 300) {
  if (value === null || value === undefined) return '';
  const text = String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
}

function pushError(entry) {
  recentErrors.push({
    type: entry.type || 'error',
    message: trimString(entry.message, 300),
    source: entry.source ? trimString(entry.source, 160) : null,
    timestamp: new Date().toISOString(),
  });
  while (recentErrors.length > MAX_RECENT_ERRORS) {
    recentErrors.shift();
  }
}

export function getRecentErrors() {
  return recentErrors.map((entry) => ({ ...entry }));
}

export function clearRecentErrors() {
  recentErrors.length = 0;
}

export function installErrorCollector(targetWindow = globalThis.window, targetConsole = globalThis.console) {
  if (errorCollectorInstalled) {
    return uninstallErrorCollector || (() => {});
  }
  errorCollectorInstalled = true;

  const onError = (event) => {
    const message = event?.message || event?.error?.message || 'Window error';
    const source = event?.filename
      ? `${event.filename}:${event.lineno ?? 0}:${event.colno ?? 0}`
      : null;
    pushError({ type: 'error', message, source });
  };

  const onRejection = (event) => {
    const reason = event?.reason;
    const message = reason instanceof Error
      ? `${reason.name}: ${reason.message}`
      : typeof reason === 'string'
        ? reason
        : 'Unhandled promise rejection';
    pushError({ type: 'unhandledrejection', message });
  };

  if (targetWindow && typeof targetWindow.addEventListener === 'function') {
    targetWindow.addEventListener('error', onError);
    targetWindow.addEventListener('unhandledrejection', onRejection);
  }

  const originalConsoleError = targetConsole && typeof targetConsole.error === 'function'
    ? targetConsole.error
    : null;

  if (originalConsoleError) {
    targetConsole.error = (...args) => {
      try {
        const message = args
          .map((arg) => {
            if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
            if (typeof arg === 'string') return arg;
            try {
              return JSON.stringify(arg);
            } catch {
              return String(arg);
            }
          })
          .join(' ');
        pushError({ type: 'console.error', message });
      } catch {
        // Never break caller logging.
      }
      return originalConsoleError.apply(targetConsole, args);
    };
  }

  uninstallErrorCollector = () => {
    if (targetWindow && typeof targetWindow.removeEventListener === 'function') {
      targetWindow.removeEventListener('error', onError);
      targetWindow.removeEventListener('unhandledrejection', onRejection);
    }
    if (originalConsoleError && targetConsole) {
      targetConsole.error = originalConsoleError;
    }
    errorCollectorInstalled = false;
    uninstallErrorCollector = null;
  };

  return uninstallErrorCollector;
}

function roundCoord(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value * 100) / 100
    : null;
}

function extractPose(candidate) {
  if (!candidate || typeof candidate !== 'object') return null;
  const pos = candidate.position && typeof candidate.position === 'object' ? candidate.position : candidate;
  const x = roundCoord(pos.x);
  const z = roundCoord(pos.z);
  if (x === null && z === null) return null;
  const facingY = roundCoord(
    candidate.facingY ?? candidate.facing ?? candidate.rotationY ?? pos.facingY,
  );
  return { x, z, facingY };
}

export function readGameDebugSnapshot(win = globalThis.window) {
  let gameText = null;
  try {
    if (typeof win?.render_game_to_text === 'function') {
      const raw = win.render_game_to_text();
      gameText = typeof raw === 'string' ? JSON.parse(raw) : raw;
    }
  } catch {
    gameText = null;
  }

  let villageDebug = null;
  let zoneDebug = null;
  let worldStats = null;
  try {
    villageDebug = win?.gardenOS?.village?.getDebugState?.() ?? null;
  } catch {
    villageDebug = null;
  }
  try {
    zoneDebug = win?.gardenOS?.village?.getZoneDebug?.() ?? null;
  } catch {
    zoneDebug = null;
  }
  try {
    worldStats = win?.gardenOS?.village?.getWorld?.() ?? null;
  } catch {
    worldStats = null;
  }

  const zone =
    worldStats?.derivedZone ??
    villageDebug?.zone ??
    gameText?.currentZone ??
    null;

  const playerPose =
    extractPose(zoneDebug?.player) ??
    extractPose(gameText?.player) ??
    null;

  return { zone, playerPose };
}

export function getSafeUrl(win = globalThis.window) {
  try {
    const href = win?.location?.href;
    if (!href) return null;
    const parsed = new URL(href);
    const safeParams = new URLSearchParams();
    for (const [key, value] of parsed.searchParams.entries()) {
      if (!SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        safeParams.append(key, value);
      }
    }
    const query = safeParams.toString();
    return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ''}`;
  } catch {
    return null;
  }
}

export function detectBuildVersion(win = globalThis.window, doc = globalThis.document, nav = globalThis.navigator) {
  try {
    const metaContent = doc?.querySelector?.('meta[name="garden-os-build"]')?.getAttribute?.('content');
    if (metaContent) return trimString(metaContent, 120);
  } catch {
    // ignore
  }
  if (typeof win?.__GARDEN_OS_BUILD__ === 'string' && win.__GARDEN_OS_BUILD__.trim()) {
    return trimString(win.__GARDEN_OS_BUILD__, 120);
  }
  try {
    const swUrl = nav?.serviceWorker?.controller?.scriptURL;
    if (swUrl) return trimString(swUrl, 160);
  } catch {
    // ignore
  }
  return null;
}

export function detectInIframe(win = globalThis.window) {
  try {
    if (!win) return false;
    return win.self !== win.top;
  } catch {
    return true;
  }
}

export function collectBugContext({
  text,
  state,
  hudScore = null,
  slot = null,
  win = globalThis.window,
  doc = globalThis.document,
  nav = globalThis.navigator,
  now = new Date(),
} = {}) {
  const { zone, playerPose } = readGameDebugSnapshot(win);
  const scoreText = typeof hudScore === 'string'
    ? hudScore
    : hudScore?.textContent ?? '--';

  const hasTouch = Boolean(
    (nav && typeof nav.maxTouchPoints === 'number' && nav.maxTouchPoints > 0) ||
    (win && 'ontouchstart' in win),
  );

  const viewport = {
    width: typeof win?.innerWidth === 'number' ? win.innerWidth : null,
    height: typeof win?.innerHeight === 'number' ? win.innerHeight : null,
    dpr: typeof win?.devicePixelRatio === 'number' ? Math.round(win.devicePixelRatio * 100) / 100 : null,
    hasTouch,
  };

  const grid = Array.isArray(state?.season?.grid) ? state.season.grid : [];
  const mode = slot === FREEPLAY_SAVE_TARGET ? 'sandbox' : 'story';

  return {
    text: String(text ?? '').trim(),
    chapter: state?.campaign?.currentChapter ?? null,
    phase: state?.season?.phase ?? null,
    season: state?.season?.season ?? null,
    beatIndex: state?.season?.beatIndex ?? null,
    score: scoreText,
    cropsPlanted: grid.filter((cell) => cell?.cropId).map((cell) => cell.cropId),
    interventionChosen: state?.season?.interventionChosen ?? null,
    interventionTokens: state?.season?.interventionTokens ?? null,
    eventActive: state?.season?.eventActive
      ? { id: state.season.eventActive.id, title: state.season.eventActive.title }
      : null,
    lastResolvedEvent: state?.season?.lastResolvedEvent
      ? { id: state.season.lastResolvedEvent.id, title: state.season.lastResolvedEvent.title }
      : null,
    keepsakes: (state?.campaign?.keepsakes ?? []).map((entry) => entry.id),
    recipesCompleted: [...(state?.campaign?.recipesCompleted ?? [])],
    zone,
    playerPose,
    viewport,
    inIframe: detectInIframe(win),
    url: getSafeUrl(win),
    slot: slot ?? null,
    mode,
    buildVersion: detectBuildVersion(win, doc, nav),
    recentErrors: getRecentErrors(),
    timestamp: now.toISOString(),
    userAgent: nav?.userAgent ?? '',
    synced: false,
    issueNumber: null,
    issueUrl: null,
  };
}

export function loadSavedBugReports(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(BUGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBugReports(reports, storage = globalThis.localStorage) {
  try {
    storage?.setItem?.(BUGS_STORAGE_KEY, JSON.stringify(reports));
    return true;
  } catch (error) {
    console.warn('Bug save failed:', error);
    return false;
  }
}

export function clearSavedBugReports(storage = globalThis.localStorage) {
  try {
    storage?.removeItem?.(BUGS_STORAGE_KEY);
    return true;
  } catch (error) {
    console.warn('Bug clear failed:', error);
    return false;
  }
}

export function resolveBugReportEndpoint(explicitEndpoint = null, win = globalThis.window) {
  const candidate = explicitEndpoint ?? win?.__GARDEN_OS_BUG_ENDPOINT__ ?? DEFAULT_BUG_REPORT_ENDPOINT;
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  return trimmed ? trimmed : null;
}

export async function submitBugReport(report, {
  endpoint = resolveBugReportEndpoint(),
  website = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_SUBMIT_TIMEOUT_MS,
} = {}) {
  if (!endpoint) {
    return { ok: false, skipped: true, error: 'No bug-report endpoint configured.' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Fetch API unavailable.' };
  }

  const normalizedUrl = endpoint.endsWith('/report')
    ? endpoint
    : `${endpoint.replace(/\/+$/, '')}/report`;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const body = website ? { ...report, website } : report;
    const response = await fetchImpl(normalizedUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        status: response.status,
        error: data?.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      issueNumber: data.issueNumber ?? null,
      issueUrl: data.issueUrl ?? null,
      ignored: Boolean(data.ignored),
    };
  } catch (error) {
    return {
      ok: false,
      error: error?.name === 'AbortError' ? 'Request timed out.' : (error?.message || 'Network error'),
    };
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}
