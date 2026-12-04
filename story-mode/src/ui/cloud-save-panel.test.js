// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, createSandboxState } from '../game/state.js';
import { buildCloudGardenPayload, createCloudSaveClient } from '../cloud/cloud-save.js';
import { showCloudSaveSheet } from './cloud-save-panel.js';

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

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('Cloud Save pause sheet', () => {
  it('explains Free Play scope in Story slots and shows Local-Only Mode when Supabase is unconfigured', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const client = createCloudSaveClient({
      storage: memoryStorage(),
      document: { querySelector: () => null },
      globalScope: {},
      fetchFn: vi.fn(),
    });

    showCloudSaveSheet(container, {
      cloudClient: client,
      slot: 0,
      getState: () => createGameState(),
    });
    expect(container.textContent).toContain('Free Play Only');

    showCloudSaveSheet(container, {
      cloudClient: client,
      slot: 'freeplay',
      getState: () => createSandboxState(),
    });
    expect(container.textContent).toContain('Local-Only Mode Active');
    expect(container.textContent).toContain('Privacy Note v1');
  });

  it('gates Enable button on Privacy Note v1 checkbox, syncs, and resolves revision conflicts', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const localState = createSandboxState();
    const remoteState = createSandboxState();
    remoteState.campaign.currency.balance = 555;
    const remoteEnvelope = buildCloudGardenPayload(remoteState).payload.envelope;

    let pushes = 0;
    const fetchFn = vi.fn(async (url, init) => {
      if (url.endsWith('/auth/v1/signup')) {
        return jsonResponse({
          access_token: 'tok-1',
          refresh_token: 'ref-1',
          expires_in: 3600,
          user: { id: '00000000-0000-4000-8000-0000000000aa' },
        });
      }
      if (url.includes('/rest/v1/profiles?on_conflict=id')) {
        return jsonResponse([{ id: '00000000-0000-4000-8000-0000000000aa', handle: 'Tomato_Ann', privacy_accepted_version: 1 }]);
      }
      if (url.endsWith('/rest/v1/cloud_gardens') && init.method === 'POST') {
        pushes += 1;
        return jsonResponse([{ revision: 1, updated_at: '2026-12-04T05:10:00Z' }], 201);
      }
      if (url.includes('/rest/v1/cloud_gardens?user_id=eq.') && init.method === 'PATCH') {
        pushes += 1;
        if (pushes === 2) {
          return jsonResponse({ code: '40001', message: 'revision_conflict: expected 3, got 2' }, 409);
        }
        return jsonResponse([{ revision: 3, updated_at: '2026-12-04T05:12:00Z' }]);
      }
      if (url.includes('/rest/v1/cloud_gardens?user_id=eq.') && init.method === 'GET') {
        return jsonResponse([{
          user_id: '00000000-0000-4000-8000-0000000000aa',
          revision: 2,
          updated_at: '2026-12-04T05:11:00Z',
          envelope: remoteEnvelope,
        }]);
      }
      return jsonResponse({}, 404);
    });

    const onRestoreCloud = vi.fn();
    const writeLocalRecord = vi.fn(() => ({ ok: true }));
    const client = createCloudSaveClient({
      url: 'https://xzyrmxljzxnthxenbeoq.supabase.co',
      anonKey: 'anon-key',
      storage: memoryStorage(),
      fetchFn,
      writeLocalRecord,
    });

    showCloudSaveSheet(container, {
      cloudClient: client,
      slot: 'freeplay',
      getState: () => localState,
      onRestoreCloud,
    });

    const enableBtn = container.querySelector('[data-cloud-action="enable"]');
    const checkbox = container.querySelector('[data-cloud-privacy-accept]');
    expect(enableBtn.disabled).toBe(true);

    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    expect(enableBtn.disabled).toBe(false);

    container.querySelector('[data-cloud-handle-init]').value = 'Tomato_Ann';
    enableBtn.click();
    await vi.waitFor(() => {
      expect(container.textContent).toContain('Cloud Save Active');
      expect(container.textContent).toContain('Rev 1');
    });

    // Trigger a conflict on next sync
    container.querySelector('[data-cloud-action="sync-now"]').click();
    await vi.waitFor(() => {
      expect(container.querySelector('[data-cloud-conflict="true"]')).not.toBeNull();
    });

    // Resolve by loading the cloud garden
    container.querySelector('[data-cloud-action="resolve-cloud"]').click();
    await vi.waitFor(() => {
      expect(writeLocalRecord).toHaveBeenCalledTimes(1);
      expect(onRestoreCloud).toHaveBeenCalledTimes(1);
    });
  });
});
