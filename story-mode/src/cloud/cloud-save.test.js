import { describe, expect, it, vi } from 'vitest';
import { createGameState, createSandboxState } from '../game/state.js';
import {
  CLOUD_ANON_KEY_STORAGE_KEY,
  CLOUD_URL_STORAGE_KEY,
  PRIVACY_NOTE_VERSION,
  buildCloudGardenPayload,
  createCloudSaveClient,
  parseCloudGardenEnvelope,
  resolveCloudConfig,
  validateHandle,
} from './cloud-save.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body == null ? '' : JSON.stringify(body)),
  };
}

describe('M2.1 cloud save client', () => {
  it('resolves config from storage, global, and meta tags and makes zero network calls when unconfigured', async () => {
    const storage = memoryStorage();
    const fetchFn = vi.fn();
    const doc = {
      querySelector: (sel) => {
        if (sel === 'meta[name="garden-os-supabase-url"]') return { getAttribute: () => 'https://meta.supabase.co/' };
        if (sel === 'meta[name="garden-os-supabase-anon-key"]') return { getAttribute: () => 'meta-key' };
        return null;
      },
    };

    expect(resolveCloudConfig({ storage, document: doc, globalScope: {} })).toEqual({
      configured: true,
      url: 'https://meta.supabase.co',
      anonKey: 'meta-key',
    });

    storage.setItem(CLOUD_URL_STORAGE_KEY, 'https://stored.supabase.co/');
    storage.setItem(CLOUD_ANON_KEY_STORAGE_KEY, 'stored-key');
    expect(resolveCloudConfig({ storage, document: doc, globalScope: {} }).url).toBe('https://stored.supabase.co');

    const unconfiguredClient = createCloudSaveClient({
      storage: memoryStorage(),
      document: { querySelector: () => null },
      globalScope: {},
      fetchFn,
    });
    expect(unconfiguredClient.getStatus().configured).toBe(false);
    const res = await unconfiguredClient.enableAndSignIn({ privacyAcceptedVersion: PRIVACY_NOTE_VERSION });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('not-configured');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('requires Privacy Note v1 acceptance before any sign-in network request', async () => {
    const fetchFn = vi.fn();
    const client = createCloudSaveClient({
      url: 'https://xzyrmxljzxnthxenbeoq.supabase.co',
      anonKey: 'anon-test-key',
      storage: memoryStorage(),
      fetchFn,
    });

    const blocked = await client.enableAndSignIn({ privacyAcceptedVersion: 0 });
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe('privacy-required');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('rejects Story Mode saves and accepts valid Free Play saves under the 256 KB limit', () => {
    const story = createGameState();
    expect(buildCloudGardenPayload(story).code).toBe('not-freeplay');

    const freeplay = createSandboxState();
    const built = buildCloudGardenPayload(freeplay, { now: new Date('2026-12-04T05:00:00Z') });
    expect(built.ok).toBe(true);
    expect(built.bytes).toBeLessThan(262144);
    expect(built.payload.checksum).toMatch(/^[0-9a-f]{8}$/);

    const parsed = parseCloudGardenEnvelope({
      revision: 3,
      updated_at: '2026-12-04T05:01:00Z',
      envelope: built.payload.envelope,
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.revision).toBe(3);
    expect(parsed.record.campaign.sandbox).toBe(true);
  });

  it('signs in anonymously, upserts profile, syncs Free Play garden, and resolves optimistic revision conflicts', async () => {
    const storage = memoryStorage();
    const freeplay = createSandboxState();
    const remoteState = createSandboxState();
    remoteState.campaign.currency.balance = 777;
    const remoteEnvelope = buildCloudGardenPayload(remoteState).payload.envelope;

    let patchAttempt = 0;
    const fetchFn = vi.fn(async (url, init) => {
      if (url.endsWith('/auth/v1/signup')) {
        return jsonResponse({
          access_token: 'jwt-1',
          refresh_token: 'ref-1',
          expires_in: 3600,
          user: { id: '00000000-0000-4000-8000-00000000000a' },
        });
      }
      if (url.includes('/rest/v1/profiles?on_conflict=id')) {
        const body = JSON.parse(init.body);
        expect(body.privacy_accepted_version).toBe(PRIVACY_NOTE_VERSION);
        return jsonResponse([{ id: body.id, handle: body.handle ?? null, privacy_accepted_version: body.privacy_accepted_version }]);
      }
      if (url.endsWith('/rest/v1/cloud_gardens') && init.method === 'POST') {
        const body = JSON.parse(init.body);
        expect(body.revision).toBe(1);
        return jsonResponse([{ ...body, updated_at: '2026-12-04T05:02:00Z' }], 201);
      }
      if (url.includes('/rest/v1/cloud_gardens?user_id=eq.') && init.method === 'PATCH') {
        patchAttempt += 1;
        const body = JSON.parse(init.body);
        if (patchAttempt === 1) {
          return jsonResponse({ code: '40001', message: 'revision_conflict: expected 5, got 2' }, 409);
        }
        expect(body.revision).toBe(5);
        return jsonResponse([{ ...body, revision: 5, updated_at: '2026-12-04T05:04:00Z' }]);
      }
      if (url.includes('/rest/v1/cloud_gardens?user_id=eq.') && init.method === 'GET') {
        return jsonResponse([{
          user_id: '00000000-0000-4000-8000-00000000000a',
          schema_version: 11,
          engine_version: 1,
          revision: 4,
          envelope: remoteEnvelope,
          updated_at: '2026-12-04T05:03:00Z',
        }]);
      }
      return jsonResponse({ message: `unexpected ${init.method} ${url}` }, 404);
    });

    const writeLocalRecord = vi.fn(() => ({ ok: true }));
    const client = createCloudSaveClient({
      url: 'https://xzyrmxljzxnthxenbeoq.supabase.co',
      anonKey: 'anon-key',
      storage,
      fetchFn,
      writeLocalRecord,
    });

    const enabled = await client.enableAndSignIn({
      privacyAcceptedVersion: PRIVACY_NOTE_VERSION,
      handle: 'Tomato_Ann',
    });
    expect(enabled.ok).toBe(true);
    expect(client.getStatus().signedIn).toBe(true);
    expect(client.getStatus().handle).toBe('Tomato_Ann');

    // Initial insert at revision 1
    const firstPush = await client.pushCloudGarden(freeplay);
    expect(firstPush.ok).toBe(true);
    expect(firstPush.revision).toBe(1);

    // Second push hits revision_conflict (remote is at 4) and returns remote snapshot
    const conflict = await client.pushCloudGarden(freeplay);
    expect(conflict.ok).toBe(false);
    expect(conflict.code).toBe('revision-conflict');
    expect(conflict.remote.revision).toBe(4);
    expect(conflict.remote.record.campaign.currency.balance).toBe(777);

    // Resolving with expectedRevision: 4 succeeds at revision 5
    const resolved = await client.pushCloudGarden(freeplay, { expectedRevision: conflict.remote.revision });
    expect(resolved.ok).toBe(true);
    expect(resolved.revision).toBe(5);

    // Restoring remote snapshot to local Free Play slot delegates to importSaveRecord
    const restored = client.applyCloudGardenToLocal(conflict.remote);
    expect(restored.ok).toBe(true);
    expect(writeLocalRecord).toHaveBeenCalledWith(conflict.remote.record, 'freeplay');
  });

  it('validates handles, maps reserved/taken errors, exports data, deletes account, and stays offline-safe', async () => {
    expect(validateHandle('ab').code).toBe('invalid-handle');
    expect(validateHandle('Bad Name!').code).toBe('invalid-handle');
    expect(validateHandle('Basil_Bob')).toEqual({ ok: true, handle: 'Basil_Bob' });

    const storage = memoryStorage();
    let mode = 'normal';
    const fetchFn = vi.fn(async (url, init) => {
      if (mode === 'offline') throw new TypeError('Failed to fetch');
      if (url.endsWith('/auth/v1/signup')) {
        return jsonResponse({
          access_token: 'jwt-2',
          refresh_token: 'ref-2',
          expires_in: 3600,
          user: { id: '00000000-0000-4000-8000-00000000000b' },
        });
      }
      if (url.includes('/rest/v1/profiles?on_conflict=id')) {
        return jsonResponse([{ id: '00000000-0000-4000-8000-00000000000b', handle: null, privacy_accepted_version: 1 }]);
      }
      if (url.includes('/rest/v1/profiles?id=eq.') && init.method === 'PATCH') {
        const { handle } = JSON.parse(init.body);
        if (handle === 'Admin_99') return jsonResponse({ code: '22023', message: 'handle_not_allowed' }, 400);
        if (handle === 'Taken_One') return jsonResponse({ code: '23505', message: 'duplicate key value violates unique constraint "profiles_handle_unique"' }, 409);
        return jsonResponse([{ id: '00000000-0000-4000-8000-00000000000b', handle }]);
      }
      if (url.endsWith('/rest/v1/rpc/export_my_data')) {
        return jsonResponse({ exported_at: '2026-12-04T05:10:00Z', user_id: '00000000-0000-4000-8000-00000000000b', profile: { handle: 'Basil_Bob' }, cloud_garden: null });
      }
      if (url.endsWith('/rest/v1/rpc/delete_my_account')) {
        return jsonResponse(null, 204);
      }
      return jsonResponse({ message: 'not found' }, 404);
    });

    const client = createCloudSaveClient({
      url: 'https://xzyrmxljzxnthxenbeoq.supabase.co',
      anonKey: 'anon-key',
      storage,
      fetchFn,
    });
    await client.enableAndSignIn({ privacyAcceptedVersion: PRIVACY_NOTE_VERSION });

    expect((await client.updateHandle('Admin_99')).code).toBe('handle-not-allowed');
    expect((await client.updateHandle('Taken_One')).code).toBe('handle-taken');
    expect((await client.updateHandle('Basil_Bob')).ok).toBe(true);

    const exported = await client.exportCloudData();
    expect(exported.ok).toBe(true);
    expect(exported.data.profile.handle).toBe('Basil_Bob');

    mode = 'offline';
    const offline = await client.pullCloudGarden();
    expect(offline.ok).toBe(false);
    expect(offline.code).toBe('offline');

    mode = 'normal';
    const deleted = await client.deleteCloudAccount();
    expect(deleted.ok).toBe(true);
    expect(client.getStatus().enabled).toBe(false);
    expect(client.getStatus().signedIn).toBe(false);
  });
});
