/**
 * Garden OS In-Game Bug Reporter — Cloudflare Worker
 *
 * Accepts POST /report from allowed Garden OS origins, validates & rate-limits
 * submissions, and creates a labeled GitHub Issue on DaveHomeAssist/garden-os.
 *
 * Secrets (set via `wrangler secret put GITHUB_TOKEN`):
 *   GITHUB_TOKEN — fine-grained PAT scoped ONLY to DaveHomeAssist/garden-os (Issues: Read and write)
 */

export const MAX_BODY_BYTES = 16 * 1024; // 16 KB
export const DEFAULT_RATE_LIMIT_MAX = 5;
export const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 600; // 10 minutes
export const DEFAULT_GITHUB_OWNER = 'DaveHomeAssist';
export const DEFAULT_GITHUB_REPO = 'garden-os';
export const DEFAULT_ISSUE_LABEL = 'player-bug';

const ALLOWED_ORIGINS = new Set([
  'https://davehomeassist.github.io',
  'https://garden.mixmash.games',
  'https://mixmash.games',
  'https://www.mixmash.games',
]);

const LOCALHOST_ORIGIN_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

const isolateRateLimitStore = new Map();

export function isOriginAllowed(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return LOCALHOST_ORIGIN_RE.test(origin);
}

export function buildCorsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (isOriginAllowed(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function jsonResponse(body, status = 200, origin = null, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(origin),
      ...extraHeaders,
    },
  });
}

export function sanitizeText(value, maxLength = 4000) {
  if (value === null || value === undefined) return '';
  const cleaned = String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

function escapeTableCell(value, maxLength = 160) {
  const text = sanitizeText(value, maxLength);
  if (!text) return '—';
  return text.replace(/\|/g, '\\|').replace(/\r?\n+/g, ' ');
}

function safeCodeFence(content, lang = '') {
  const safe = String(content).replace(/`{3}/g, '`\u200b``');
  return `\`\`\`${lang}\n${safe}\n\`\`\``;
}

export function formatIssueTitle(report) {
  const raw = sanitizeText(report?.text, 200).replace(/\s+/g, ' ');
  if (!raw) return '[Bug] In-game bug report';
  const summary = raw.length > 70 ? `${raw.slice(0, 69).trimEnd()}…` : raw;
  return `[Bug] ${summary}`;
}

function formatPose(pose) {
  if (!pose || typeof pose !== 'object') return '—';
  const x = typeof pose.x === 'number' && Number.isFinite(pose.x) ? pose.x.toFixed(2) : null;
  const z = typeof pose.z === 'number' && Number.isFinite(pose.z) ? pose.z.toFixed(2) : null;
  if (x === null && z === null) return '—';
  const facing = typeof pose.facingY === 'number' && Number.isFinite(pose.facingY)
    ? `, facing ${pose.facingY.toFixed(2)}`
    : '';
  return `(${x ?? '?'}, ${z ?? '?'})${facing}`;
}

function formatViewport(viewport, inIframe) {
  if (!viewport || typeof viewport !== 'object') {
    return inIframe ? 'iframe' : '—';
  }
  const w = Number.isFinite(viewport.width) ? Math.round(viewport.width) : '?';
  const h = Number.isFinite(viewport.height) ? Math.round(viewport.height) : '?';
  const parts = [`${w}×${h}`];
  if (Number.isFinite(viewport.dpr)) parts.push(`@${viewport.dpr}x`);
  if (typeof viewport.hasTouch === 'boolean') parts.push(viewport.hasTouch ? 'touch' : 'no-touch');
  if (typeof inIframe === 'boolean') parts.push(inIframe ? 'iframe' : 'top-level');
  return parts.join(', ');
}

export function formatIssueBody(report) {
  const note = sanitizeText(report?.text, 3000) || '(No description provided)';
  const modeSlot = [report?.mode, report?.slot].filter(Boolean).join(' / ') || '—';
  const gameProgress = [
    report?.chapter != null ? `Ch ${report.chapter}` : null,
    report?.phase || null,
    report?.season || null,
    report?.score != null ? `Score ${report.score}` : null,
  ].filter(Boolean).join(' · ') || '—';

  const rows = [
    ['Zone', escapeTableCell(report?.zone)],
    ['Pose (x, z)', escapeTableCell(formatPose(report?.playerPose))],
    ['Mode / Slot', escapeTableCell(modeSlot)],
    ['Viewport', escapeTableCell(formatViewport(report?.viewport, report?.inIframe))],
    ['URL', escapeTableCell(report?.url, 240)],
    ['Build / SW', escapeTableCell(report?.buildVersion, 160)],
    ['Progress', escapeTableCell(gameProgress)],
    ['Timestamp', escapeTableCell(report?.timestamp, 80)],
  ];

  const table = [
    '| Field | Value |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| **${k}** | ${v} |`),
  ].join('\n');

  const recentErrors = Array.isArray(report?.recentErrors) ? report.recentErrors.slice(-10) : [];
  const errorsSection = recentErrors.length
    ? [
        '<details>',
        `<summary>Recent Errors (${recentErrors.length})</summary>`,
        '',
        safeCodeFence(JSON.stringify(recentErrors, null, 2), 'json'),
        '',
        '</details>',
      ].join('\n')
    : '<details><summary>Recent Errors (0)</summary>\n\nNone captured.\n\n</details>';

  const sanitizedPayload = { ...report };
  delete sanitizedPayload.website;

  const payloadSection = [
    '<details>',
    '<summary>Full JSON Payload</summary>',
    '',
    safeCodeFence(JSON.stringify(sanitizedPayload, null, 2), 'json'),
    '',
    '</details>',
  ].join('\n');

  return [
    '### Player Note',
    '',
    note,
    '',
    '### Context',
    '',
    table,
    '',
    errorsSection,
    '',
    payloadSection,
  ].join('\n');
}

export function checkRateLimit(ip, {
  now = Date.now(),
  max = DEFAULT_RATE_LIMIT_MAX,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_SECONDS * 1000,
  store = isolateRateLimitStore,
} = {}) {
  const key = ip || 'unknown';
  const cutoff = now - windowMs;
  const timestamps = (store.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= max) {
    store.set(key, timestamps);
    const oldest = timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  timestamps.push(now);
  store.set(key, timestamps);

  // Light opportunistic cleanup so the Map stays bounded in long-lived isolates.
  if (store.size > 500) {
    for (const [entryKey, list] of store.entries()) {
      const fresh = list.filter((ts) => ts > cutoff);
      if (fresh.length === 0) store.delete(entryKey);
      else store.set(entryKey, fresh);
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, max - timestamps.length),
    retryAfterSeconds: 0,
  };
}

function getClientIp(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export async function handleRequest(request, env = {}, ctx = null, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const nowFn = deps.nowFn || Date.now;
  const rateLimitStore = deps.rateLimitStore || isolateRateLimitStore;

  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(origin),
    });
  }

  if (method === 'GET' && url.pathname === '/health') {
    return jsonResponse(
      {
        ok: true,
        service: 'garden-os-bug-reporter',
        configured: Boolean(env?.GITHUB_TOKEN),
      },
      200,
      origin,
    );
  }

  if (method !== 'POST' || url.pathname !== '/report') {
    return jsonResponse({ ok: false, error: 'Not found.' }, 404, origin);
  }

  if (origin && !isOriginAllowed(origin)) {
    return jsonResponse({ ok: false, error: 'Origin not allowed.' }, 403, origin);
  }

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: 'Payload too large (max 16 KB).' }, 413, origin);
    }
  }

  let rawBytes;
  try {
    rawBytes = await request.arrayBuffer();
  } catch {
    return jsonResponse({ ok: false, error: 'Could not read request body.' }, 400, origin);
  }

  if (rawBytes.byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Payload too large (max 16 KB).' }, 413, origin);
  }

  let payload;
  try {
    const rawText = new TextDecoder().decode(rawBytes);
    payload = JSON.parse(rawText);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400, origin);
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return jsonResponse({ ok: false, error: 'Payload must be a JSON object.' }, 400, origin);
  }

  // Honeypot: silently succeed without creating a GitHub issue.
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return jsonResponse({ ok: true, ignored: true }, 200, origin);
  }

  const text = sanitizeText(payload.text, 3000);
  if (!text) {
    return jsonResponse({ ok: false, error: 'Bug report text is required.' }, 400, origin);
  }

  const maxReports = Number(env?.RATE_LIMIT_MAX) || DEFAULT_RATE_LIMIT_MAX;
  const windowSeconds = Number(env?.RATE_LIMIT_WINDOW_SECONDS) || DEFAULT_RATE_LIMIT_WINDOW_SECONDS;
  const limit = checkRateLimit(getClientIp(request), {
    now: nowFn(),
    max: maxReports,
    windowMs: windowSeconds * 1000,
    store: rateLimitStore,
  });

  if (!limit.allowed) {
    return jsonResponse(
      { ok: false, error: 'Too many bug reports. Please wait a few minutes and try again.' },
      429,
      origin,
      { 'Retry-After': String(limit.retryAfterSeconds) },
    );
  }

  if (!env?.GITHUB_TOKEN) {
    return jsonResponse({ ok: false, error: 'Bug reporter is not configured.' }, 503, origin);
  }

  const owner = env.GITHUB_OWNER || DEFAULT_GITHUB_OWNER;
  const repo = env.GITHUB_REPO || DEFAULT_GITHUB_REPO;
  const label = env.ISSUE_LABEL || DEFAULT_ISSUE_LABEL;

  const issuePayload = {
    title: formatIssueTitle(payload),
    body: formatIssueBody(payload),
    labels: [label],
  };

  let ghResponse;
  try {
    ghResponse = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'garden-os-bug-reporter',
      },
      body: JSON.stringify(issuePayload),
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Could not reach GitHub Issues API.' }, 502, origin);
  }

  if (!ghResponse.ok) {
    return jsonResponse(
      { ok: false, error: `GitHub Issues API returned ${ghResponse.status}.` },
      502,
      origin,
    );
  }

  let ghData;
  try {
    ghData = await ghResponse.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid response from GitHub Issues API.' }, 502, origin);
  }

  return jsonResponse(
    {
      ok: true,
      issueNumber: ghData.number,
      issueUrl: ghData.html_url,
    },
    201,
    origin,
  );
}

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
