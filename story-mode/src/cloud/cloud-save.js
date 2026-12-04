/**
 * M2.1 Opt-in Cloud Save client for Free Play (Supabase `garden-os-online`).
 *
 * Zero runtime dependencies: talks directly to Supabase Auth + PostgREST using
 * `fetch`, matching `supabase/migrations/20261021070000_m2_1_profiles_cloud_gardens.sql`.
 *
 * Guarantees:
 * - Dormant by default: zero network requests unless configured AND the user
 *   explicitly accepts Privacy Note v1 and turns Cloud Save on.
 * - Offline-safe: every network error resolves to `{ ok: false, code: 'offline' }`
 *   without disturbing local `gos-freeplay-*` storage.
 * - Optimistic concurrency: sends `revision = lastRevision + 1` and surfaces
 *   `40001 revision_conflict` with the remote row so the player chooses how to resolve.
 */
import { CAMPAIGN_SCHEMA_VERSION } from '../game/state.js';
import { FREEPLAY_SAVE_TARGET, isCampaignCompatibleWithTarget } from '../game/save-target.js';
import { exportLiveState, importSaveRecord, parseSaveFile } from '../game/save-file.js';
import { asSafeStorage, safeLocalStorage } from '../game/safe-storage.js';

export const PRIVACY_NOTE_VERSION = 1;
export const CLOUD_ENGINE_VERSION = 1;
export const MAX_CLOUD_ENVELOPE_BYTES = 262144;
export const HANDLE_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

export const CLOUD_URL_STORAGE_KEY = 'gos-cloud-supabase-url';
export const CLOUD_ANON_KEY_STORAGE_KEY = 'gos-cloud-supabase-anon-key';
export const CLOUD_SESSION_STORAGE_KEY = 'gos-cloud-session-v1';

const SUPABASE_URL_META_NAME = 'garden-os-supabase-url';
const SUPABASE_ANON_KEY_META_NAME = 'garden-os-supabase-anon-key';
const BUILD_SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL ?? '';
const BUILD_SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY ?? '';
const TOKEN_REFRESH_BUFFER_MS = 30_000;

function normalizeUrl(value) {
  return typeof value === 'string' && value.trim() ? value.trim().replace(/\/+$/, '') : '';
}

function normalizeText(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function fail(error, code = 'cloud-error', extra = {}) {
  return { ok: false, code, error, ...extra };
}

function utf8ByteLength(text) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export function validateHandle(raw) {
  if (raw == null || String(raw).trim() === '') {
    return { ok: true, handle: null };
  }
  const trimmed = String(raw).trim();
  if (!HANDLE_PATTERN.test(trimmed)) {
    return fail('Handles must be 3–20 letters, numbers, or underscores.', 'invalid-handle');
  }
  return { ok: true, handle: trimmed };
}

export function resolveCloudConfig({
  url,
  anonKey,
  document = globalThis.document,
  globalScope = globalThis,
  storage = safeLocalStorage,
} = {}) {
  const safeStore = asSafeStorage(storage);
  const resolvedUrl = normalizeUrl(
    url
    || safeStore?.getItem(CLOUD_URL_STORAGE_KEY)
    || globalScope?.GARDEN_OS_SUPABASE_URL
    || document?.querySelector?.(`meta[name="${SUPABASE_URL_META_NAME}"]`)?.getAttribute?.('content')
    || BUILD_SUPABASE_URL,
  );
  const resolvedKey = normalizeText(
    anonKey
    || safeStore?.getItem(CLOUD_ANON_KEY_STORAGE_KEY)
    || globalScope?.GARDEN_OS_SUPABASE_ANON_KEY
    || document?.querySelector?.(`meta[name="${SUPABASE_ANON_KEY_META_NAME}"]`)?.getAttribute?.('content')
    || BUILD_SUPABASE_ANON_KEY,
  );
  return {
    configured: Boolean(resolvedUrl && resolvedKey),
    url: resolvedUrl,
    anonKey: resolvedKey,
  };
}

export function buildCloudGardenPayload(state, { now = new Date() } = {}) {
  if (!state?.campaign || !isCampaignCompatibleWithTarget(state.campaign, FREEPLAY_SAVE_TARGET)) {
    return fail('Cloud Save only backs up the independent Free Play world.', 'not-freeplay');
  }
  const envelope = exportLiveState(state, FREEPLAY_SAVE_TARGET, { now });
  if (!envelope) {
    return fail('Could not build a Free Play save snapshot.', 'empty-state');
  }
  const serialized = JSON.stringify(envelope);
  const bytes = utf8ByteLength(serialized);
  if (bytes > MAX_CLOUD_ENVELOPE_BYTES) {
    return fail('This Free Play save exceeds the 256 KB cloud limit.', 'too-large', { bytes });
  }
  return {
    ok: true,
    bytes,
    payload: {
      schema_version: envelope.campaignSchemaVersion ?? CAMPAIGN_SCHEMA_VERSION,
      engine_version: CLOUD_ENGINE_VERSION,
      envelope,
      checksum: envelope.checksum?.value ?? null,
      client_saved_at: now.toISOString(),
    },
  };
}

export function parseCloudGardenEnvelope(row) {
  if (!row || typeof row !== 'object' || !row.envelope) {
    return fail('Cloud garden record is missing its save data.', 'missing-envelope');
  }
  const parsed = parseSaveFile(row.envelope);
  if (!parsed.ok) {
    return fail(parsed.error, parsed.code || 'invalid-envelope');
  }
  const record = parsed.records.find((entry) =>
    isCampaignCompatibleWithTarget(entry.campaign, FREEPLAY_SAVE_TARGET),
  );
  if (!record) {
    return fail('Cloud save did not contain a compatible Free Play garden.', 'not-freeplay');
  }
  return {
    ok: true,
    revision: Number.isInteger(Number(row.revision)) ? Number(row.revision) : 1,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    clientSavedAt: typeof row.client_saved_at === 'string' ? row.client_saved_at : null,
    record,
  };
}

function emptySession() {
  return {
    enabled: false,
    privacyAcceptedVersion: null,
    accessToken: null,
    refreshToken: null,
    expiresAt: null,
    userId: null,
    handle: null,
    lastRevision: null,
    lastSyncedAt: null,
  };
}

function loadSession(safeStore) {
  try {
    const raw = safeStore?.getItem(CLOUD_SESSION_STORAGE_KEY);
    if (!raw) return emptySession();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptySession();
    return {
      ...emptySession(),
      enabled: Boolean(parsed.enabled),
      privacyAcceptedVersion: Number.isInteger(parsed.privacyAcceptedVersion) ? parsed.privacyAcceptedVersion : null,
      accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : null,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: Number.isFinite(Number(parsed.expiresAt)) ? Number(parsed.expiresAt) : null,
      userId: typeof parsed.userId === 'string' ? parsed.userId : null,
      handle: typeof parsed.handle === 'string' ? parsed.handle : null,
      lastRevision: Number.isInteger(parsed.lastRevision) ? parsed.lastRevision : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return emptySession();
  }
}

function saveSession(safeStore, session) {
  try {
    safeStore?.setItem(CLOUD_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Never throw from storage persistence.
  }
}

function clearSession(safeStore) {
  try {
    safeStore?.removeItem(CLOUD_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

async function readJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function extractPgError(body) {
  const code = String(body?.code ?? '');
  const message = String(body?.message ?? body?.error_description ?? body?.error ?? '');
  return { code, message };
}

export function createCloudSaveClient({
  url,
  anonKey,
  fetchFn = (...args) => globalThis.fetch(...args),
  storage = safeLocalStorage,
  document = globalThis.document,
  globalScope = globalThis,
  now = () => new Date(),
  writeLocalRecord = importSaveRecord,
} = {}) {
  const safeStore = asSafeStorage(storage);
  let session = loadSession(safeStore);

  function config() {
    return resolveCloudConfig({ url, anonKey, document, globalScope, storage: safeStore });
  }

  function getStatus() {
    const cfg = config();
    return {
      configured: cfg.configured,
      enabled: Boolean(session.enabled),
      signedIn: Boolean(session.accessToken && session.userId),
      userId: session.userId,
      handle: session.handle,
      privacyAcceptedVersion: session.privacyAcceptedVersion,
      privacyVersionRequired: PRIVACY_NOTE_VERSION,
      lastRevision: session.lastRevision,
      lastSyncedAt: session.lastSyncedAt,
    };
  }

  function persist(next) {
    session = next;
    saveSession(safeStore, session);
    return session;
  }

  async function requestJson(path, { method = 'GET', body = undefined, headers = {}, auth = true } = {}) {
    const cfg = config();
    if (!cfg.configured) {
      return fail('Cloud Save is not connected to Supabase yet.', 'not-configured');
    }
    const reqHeaders = {
      apikey: cfg.anonKey,
      ...headers,
    };
    if (body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (auth && session.accessToken) {
      reqHeaders.Authorization = `Bearer ${session.accessToken}`;
    }
    let response;
    try {
      response = await fetchFn(`${cfg.url}${path}`, {
        method,
        headers: reqHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      return fail('Cloud Save could not reach the server. Your local save is safe.', 'offline');
    }
    const data = await readJsonSafe(response);
    return { ok: response.ok, status: response.status, data };
  }

  async function refreshSessionIfNeeded(force = false) {
    if (!session.refreshToken) return { ok: false, code: 'no-refresh-token' };
    const nowMs = now().getTime();
    if (!force && session.accessToken && session.expiresAt && session.expiresAt - nowMs > TOKEN_REFRESH_BUFFER_MS) {
      return { ok: true };
    }
    const res = await requestJson('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      auth: false,
      body: { refresh_token: session.refreshToken },
    });
    if (!res.ok) {
      return fail('Your cloud session expired. Re-enable Cloud Save to reconnect.', res.code || 'auth-expired');
    }
    const authPayload = res.data ?? {};
    const accessToken = authPayload.access_token;
    const refreshToken = authPayload.refresh_token ?? session.refreshToken;
    const userId = authPayload.user?.id ?? session.userId;
    const expiresIn = Number(authPayload.expires_in ?? 3600);
    if (!accessToken || !userId) {
      return fail('Cloud sign-in returned an incomplete session.', 'auth-invalid');
    }
    persist({
      ...session,
      accessToken,
      refreshToken,
      userId,
      expiresAt: now().getTime() + expiresIn * 1000,
    });
    return { ok: true };
  }

  async function authedRequest(path, options = {}) {
    if (!session.accessToken || !session.userId) {
      return fail('Sign in to Cloud Save first.', 'not-signed-in');
    }
    const refreshed = await refreshSessionIfNeeded(false);
    if (!refreshed.ok && session.expiresAt && session.expiresAt <= now().getTime()) {
      return refreshed;
    }
    let res = await requestJson(path, { ...options, auth: true });
    if (!res.ok && res.status === 401 && session.refreshToken) {
      const retryRefresh = await refreshSessionIfNeeded(true);
      if (retryRefresh.ok) {
        res = await requestJson(path, { ...options, auth: true });
      }
    }
    return res;
  }

  async function enableAndSignIn({ privacyAcceptedVersion, handle = undefined } = {}) {
    const cfg = config();
    if (!cfg.configured) {
      return fail('Cloud Save is staged for garden-os-online and not configured in this build yet.', 'not-configured');
    }
    if (!Number.isInteger(privacyAcceptedVersion) || privacyAcceptedVersion < PRIVACY_NOTE_VERSION) {
      return fail(`Please review and accept Privacy Note v${PRIVACY_NOTE_VERSION} before turning on Cloud Save.`, 'privacy-required');
    }
    let validatedHandle;
    if (handle !== undefined) {
      const check = validateHandle(handle);
      if (!check.ok) return check;
      validatedHandle = check.handle;
    }

    if (!session.accessToken || !session.userId) {
      const signup = await requestJson('/auth/v1/signup', {
        method: 'POST',
        auth: false,
        body: {},
      });
      if (!signup.ok) {
        const { message } = extractPgError(signup.data);
        return fail(message || 'Could not start an anonymous Cloud Save session.', signup.code || 'signup-failed');
      }
      const authData = signup.data ?? {};
      const accessToken = authData.access_token;
      const refreshToken = authData.refresh_token ?? null;
      const userId = authData.user?.id ?? null;
      const expiresIn = Number(authData.expires_in ?? 3600);
      if (!accessToken || !userId) {
        return fail('Anonymous sign-in is not enabled on this Supabase project yet.', 'anon-disabled');
      }
      persist({
        ...session,
        enabled: true,
        privacyAcceptedVersion,
        accessToken,
        refreshToken,
        userId,
        expiresAt: now().getTime() + expiresIn * 1000,
      });
    } else {
      persist({
        ...session,
        enabled: true,
        privacyAcceptedVersion,
      });
    }

    const profileRow = {
      id: session.userId,
      privacy_accepted_version: privacyAcceptedVersion,
      ...(validatedHandle !== undefined ? { handle: validatedHandle } : {}),
    };
    const upsert = await authedRequest('/rest/v1/profiles?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: profileRow,
    });
    if (!upsert.ok) {
      const { code, message } = extractPgError(upsert.data);
      if (code === '22023' || message.includes('handle_not_allowed')) {
        return fail('That handle is reserved or not allowed. Pick another name.', 'handle-not-allowed');
      }
      if (code === '23505' || message.includes('profiles_handle_unique')) {
        return fail('That handle is already taken. Try a different gardener name.', 'handle-taken');
      }
      return fail(message || 'Could not save your Cloud Save profile.', upsert.code || 'profile-failed');
    }
    const savedProfile = Array.isArray(upsert.data) ? upsert.data[0] : upsert.data;
    persist({
      ...session,
      enabled: true,
      privacyAcceptedVersion,
      handle: savedProfile?.handle ?? session.handle ?? null,
    });
    return { ok: true, status: getStatus(), profile: savedProfile ?? profileRow };
  }

  async function updateHandle(rawHandle) {
    const check = validateHandle(rawHandle);
    if (!check.ok) return check;
    const res = await authedRequest(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.userId ?? '')}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: { handle: check.handle },
    });
    if (!res.ok) {
      const { code, message } = extractPgError(res.data);
      if (code === '22023' || message.includes('handle_not_allowed')) {
        return fail('That handle is reserved or not allowed. Pick another name.', 'handle-not-allowed');
      }
      if (code === '23505' || message.includes('profiles_handle_unique')) {
        return fail('That handle is already taken. Try a different gardener name.', 'handle-taken');
      }
      return fail(message || 'Could not update your gardener handle.', res.code || 'handle-failed');
    }
    const updated = Array.isArray(res.data) ? res.data[0] : res.data;
    persist({ ...session, handle: updated?.handle ?? check.handle });
    return { ok: true, handle: session.handle, status: getStatus() };
  }

  async function pullCloudGarden() {
    if (!session.enabled) {
      return fail('Cloud Save is turned off.', 'disabled');
    }
    const res = await authedRequest(
      `/rest/v1/cloud_gardens?user_id=eq.${encodeURIComponent(session.userId ?? '')}&select=user_id,schema_version,engine_version,revision,envelope,checksum,client_saved_at,updated_at`,
      { method: 'GET' },
    );
    if (!res.ok) {
      const { message } = extractPgError(res.data);
      return fail(message || 'Could not check your cloud garden.', res.code || 'pull-failed');
    }
    const rows = Array.isArray(res.data) ? res.data : [];
    if (rows.length === 0) {
      return { ok: true, exists: false, garden: null };
    }
    const parsed = parseCloudGardenEnvelope(rows[0]);
    if (!parsed.ok) return parsed;
    return { ok: true, exists: true, garden: parsed, raw: rows[0] };
  }

  async function pushCloudGarden(state, { expectedRevision = null } = {}) {
    if (!session.enabled || (session.privacyAcceptedVersion ?? 0) < PRIVACY_NOTE_VERSION) {
      return fail('Enable Cloud Save and accept the Privacy Note first.', 'disabled');
    }
    const built = buildCloudGardenPayload(state, { now: now() });
    if (!built.ok) return built;

    const baseRevision = Number.isInteger(expectedRevision) ? expectedRevision : session.lastRevision;
    let res;
    if (baseRevision == null) {
      res = await authedRequest('/rest/v1/cloud_gardens', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: {
          user_id: session.userId,
          ...built.payload,
          revision: 1,
        },
      });
    } else {
      res = await authedRequest(
        `/rest/v1/cloud_gardens?user_id=eq.${encodeURIComponent(session.userId ?? '')}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: {
            ...built.payload,
            revision: baseRevision + 1,
          },
        },
      );
    }

    if (!res.ok) {
      const { code, message } = extractPgError(res.data);
      const isConflict = code === '40001'
        || code === '23505'
        || message.includes('revision_conflict')
        || message.includes('duplicate key');
      if (isConflict) {
        const latest = await pullCloudGarden();
        return fail(
          'Another device saved a newer version of your Free Play garden.',
          'revision-conflict',
          { conflict: true, remote: latest.ok && latest.exists ? latest.garden : null },
        );
      }
      return fail(message || 'Could not sync your Free Play garden to the cloud.', res.code || 'push-failed');
    }

    const savedRow = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!savedRow && baseRevision != null) {
      // Row was deleted remotely while we had a cached revision; insert fresh.
      return pushCloudGarden(state, { expectedRevision: null });
    }
    const nextRevision = Number.isInteger(Number(savedRow?.revision))
      ? Number(savedRow.revision)
      : (baseRevision == null ? 1 : baseRevision + 1);
    const syncedAt = savedRow?.updated_at ?? now().toISOString();
    persist({
      ...session,
      lastRevision: nextRevision,
      lastSyncedAt: syncedAt,
    });
    return {
      ok: true,
      revision: nextRevision,
      updatedAt: syncedAt,
      bytes: built.bytes,
      status: getStatus(),
    };
  }

  function applyCloudGardenToLocal(parsedGarden) {
    if (!parsedGarden?.record) {
      return fail('Nothing to restore from the cloud.', 'empty-cloud-record');
    }
    const write = writeLocalRecord(parsedGarden.record, FREEPLAY_SAVE_TARGET);
    if (!write?.ok) {
      return fail(write?.error || 'Could not write the cloud garden into local storage.', 'local-write-failed');
    }
    persist({
      ...session,
      lastRevision: parsedGarden.revision,
      lastSyncedAt: parsedGarden.updatedAt ?? now().toISOString(),
    });
    return { ok: true, revision: parsedGarden.revision, status: getStatus() };
  }

  async function exportCloudData() {
    const res = await authedRequest('/rest/v1/rpc/export_my_data', {
      method: 'POST',
      body: {},
    });
    if (!res.ok) {
      const { message } = extractPgError(res.data);
      return fail(message || 'Could not export your cloud data.', res.code || 'export-failed');
    }
    return { ok: true, data: res.data };
  }

  async function deleteCloudAccount() {
    const res = await authedRequest('/rest/v1/rpc/delete_my_account', {
      method: 'POST',
      body: {},
    });
    if (!res.ok) {
      const { message } = extractPgError(res.data);
      return fail(message || 'Could not delete your cloud account.', res.code || 'delete-failed');
    }
    session = emptySession();
    clearSession(safeStore);
    return { ok: true, status: getStatus() };
  }

  function disableCloudSync() {
    session = emptySession();
    clearSession(safeStore);
    return { ok: true, status: getStatus() };
  }

  return {
    getStatus,
    enableAndSignIn,
    updateHandle,
    pullCloudGarden,
    pushCloudGarden,
    applyCloudGardenToLocal,
    exportCloudData,
    deleteCloudAccount,
    disableCloudSync,
  };
}
