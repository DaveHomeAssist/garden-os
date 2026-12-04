import { FREEPLAY_SAVE_TARGET } from '../game/save-target.js';
import { PRIVACY_NOTE_VERSION } from '../cloud/cloud-save.js';
import { escapeHtml, showReadOnlySheet } from './read-only-sheet.js';

function downloadJsonFile(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatTimestamp(iso) {
  if (!iso) return 'Not synced yet';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Saved';
  return parsed.toLocaleString();
}

export function showCloudSaveSheet(container, {
  cloudClient,
  slot,
  getState,
  persistState = () => {},
  showToast = () => {},
  onStatusChange = () => {},
  onRestoreCloud = () => {},
  onClose,
} = {}) {
  const isFreePlay = slot === FREEPLAY_SAVE_TARGET;
  let notice = '';
  let noticeTone = 'info';
  let pendingConflict = null;
  let busy = false;

  const sheet = showReadOnlySheet(container, {
    id: 'cloud-save-sheet',
    title: 'Cloud Save',
    subtitle: isFreePlay
      ? 'Optional online backup for your Free Play garden'
      : 'Free Play online backup · Story slots stay local',
    bodyHtml: '',
    closeLabel: 'Close cloud save',
    onClose,
  });

  const body = sheet.querySelector('.read-only-sheet__body');

  function setNotice(text, tone = 'info') {
    notice = text;
    noticeTone = tone;
  }

  function render() {
    if (!body) return;
    const status = cloudClient.getStatus();

    if (!isFreePlay) {
      body.innerHTML = `
        <div class="read-only-sheet__list">
          <article class="read-only-sheet__card">
            <div class="read-only-sheet__card-top">
              <div class="read-only-sheet__card-title">Free Play Only</div>
              <span class="read-only-sheet__chip">Local Story Slot</span>
            </div>
            <div class="read-only-sheet__card-copy">
              Cloud Save backs up your independent Free Play world. Story Mode slots stay on this device and can be moved anytime with Export Save Backup and Import Save Backup.
            </div>
          </article>
        </div>
      `;
      return;
    }

    const noticeHtml = notice
      ? `<div class="read-only-sheet__card" role="status" data-cloud-notice="${escapeHtml(noticeTone)}">
           <div class="read-only-sheet__card-copy">${escapeHtml(notice)}</div>
         </div>`
      : '';

    if (!status.configured) {
      body.innerHTML = `
        <div class="read-only-sheet__list">
          ${noticeHtml}
          <article class="read-only-sheet__card">
            <div class="read-only-sheet__card-top">
              <div class="read-only-sheet__card-title">Local-Only Mode Active</div>
              <span class="read-only-sheet__chip">Staged · M2.1</span>
            </div>
            <div class="read-only-sheet__card-copy">
              Your Free Play garden is saved locally on this device and nothing is sent online. Cloud Save (Supabase <code>garden-os-online</code>, anonymous sign-in) activates automatically once this build is connected to the online project.
            </div>
            <div class="read-only-sheet__card-row">
              <a class="pause-footer-link" href="privacy.html" target="_blank" rel="noopener">Read Privacy Note v${PRIVACY_NOTE_VERSION}</a>
            </div>
          </article>
        </div>
      `;
      return;
    }

    if (!status.enabled || !status.signedIn) {
      body.innerHTML = `
        <div class="read-only-sheet__list">
          ${noticeHtml}
          <article class="read-only-sheet__card">
            <div class="read-only-sheet__card-top">
              <div class="read-only-sheet__card-title">Turn On Optional Cloud Save</div>
              <span class="read-only-sheet__chip">Off by default</span>
            </div>
            <div class="read-only-sheet__card-copy">
              Creates an anonymous account with a random ID so you can back up your Free Play garden. No email, no ads, and no chat. You can download your data or delete your cloud account at any time.
            </div>
            <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:0.9rem;cursor:pointer;">
              <input type="checkbox" id="cloud-privacy-accept" data-cloud-privacy-accept />
              <span>I am 13 or older and accept <a class="pause-footer-link" href="privacy.html" target="_blank" rel="noopener">Privacy Note v${PRIVACY_NOTE_VERSION}</a>.</span>
            </label>
            <label style="display:block;margin-top:10px;font-size:0.85rem;">
              Optional gardener handle (3–20 letters, numbers, or _)
              <input type="text" id="cloud-handle-init" data-cloud-handle-init maxlength="20" placeholder="e.g. Tomato_Ann" style="display:block;width:100%;margin-top:4px;padding:8px 10px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;" />
            </label>
            <div style="margin-top:12px;">
              <button type="button" class="pause-action pause-action--primary" id="cloud-enable-btn" data-cloud-action="enable" disabled>
                <span class="pause-action__icon" aria-hidden="true">☁</span>
                <span>
                  <span class="pause-action__title">Enable Anonymous Cloud Save</span>
                  <span class="pause-action__copy">Sign in anonymously and back up this Free Play world.</span>
                </span>
              </button>
            </div>
          </article>
        </div>
      `;
      const checkbox = body.querySelector('[data-cloud-privacy-accept]');
      const enableBtn = body.querySelector('[data-cloud-action="enable"]');
      checkbox?.addEventListener('change', () => {
        if (enableBtn) enableBtn.disabled = busy || !checkbox.checked;
      });
      return;
    }

    const conflictHtml = pendingConflict
      ? `
        <article class="read-only-sheet__card read-only-sheet__card--bug" data-cloud-conflict="true">
          <div class="read-only-sheet__card-top">
            <div class="read-only-sheet__card-title">Cloud Save Conflict</div>
            <span class="read-only-sheet__chip">Remote rev ${escapeHtml(pendingConflict.revision)}</span>
          </div>
          <div class="read-only-sheet__card-copy">
            Another device saved revision ${escapeHtml(pendingConflict.revision)} (${escapeHtml(formatTimestamp(pendingConflict.updatedAt))}). Choose which version to keep:
          </div>
          <div style="display:grid;gap:8px;margin-top:10px;">
            <button type="button" class="pause-action pause-action--primary" data-cloud-action="resolve-local" ${busy ? 'disabled' : ''}>
              <span class="pause-action__icon" aria-hidden="true">⬆</span>
              <span>
                <span class="pause-action__title">Keep This Device's Garden</span>
                <span class="pause-action__copy">Save local Free Play over the cloud as revision ${escapeHtml(pendingConflict.revision + 1)}.</span>
              </span>
            </button>
            <button type="button" class="pause-action" data-cloud-action="resolve-cloud" ${busy ? 'disabled' : ''}>
              <span class="pause-action__icon" aria-hidden="true">⬇</span>
              <span>
                <span class="pause-action__title">Load Cloud Garden</span>
                <span class="pause-action__copy">Replace this device's Free Play world with revision ${escapeHtml(pendingConflict.revision)}.</span>
              </span>
            </button>
          </div>
        </article>
      `
      : '';

    const shortId = status.userId ? status.userId.slice(-8) : 'anon';
    body.innerHTML = `
      <div class="read-only-sheet__list">
        ${noticeHtml}
        ${conflictHtml}
        <article class="read-only-sheet__card">
          <div class="read-only-sheet__card-top">
            <div>
              <div class="read-only-sheet__card-title">Cloud Save Active</div>
              <div class="read-only-sheet__card-meta">Account …${escapeHtml(shortId)} · Last synced: ${escapeHtml(formatTimestamp(status.lastSyncedAt))}</div>
            </div>
            <span class="read-only-sheet__chip">${status.lastRevision ? `Rev ${escapeHtml(status.lastRevision)}` : 'Ready'}</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap;">
            <input type="text" id="cloud-handle-edit" data-cloud-handle-edit maxlength="20" value="${escapeHtml(status.handle ?? '')}" placeholder="Optional handle (e.g. Basil_Bob)" aria-label="Gardener handle" style="flex:1;min-width:160px;padding:8px 10px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;" />
            <button type="button" class="pause-action" data-cloud-action="save-handle" style="flex:0 0 auto;padding:8px 12px;" ${busy ? 'disabled' : ''}>
              <span class="pause-action__title">Save Handle</span>
            </button>
          </div>
        </article>

        <div style="display:grid;gap:8px;">
          <button type="button" class="pause-action pause-action--primary" data-cloud-action="sync-now" ${busy ? 'disabled' : ''}>
            <span class="pause-action__icon" aria-hidden="true">☁</span>
            <span>
              <span class="pause-action__title">Sync Now</span>
              <span class="pause-action__copy">Upload this Free Play garden to your cloud backup.</span>
            </span>
          </button>
          <button type="button" class="pause-action" data-cloud-action="pull-cloud" ${busy ? 'disabled' : ''}>
            <span class="pause-action__icon" aria-hidden="true">⬇</span>
            <span>
              <span class="pause-action__title">Load From Cloud</span>
              <span class="pause-action__copy">Check your cloud backup and restore it to this device.</span>
            </span>
          </button>
          <button type="button" class="pause-action" data-cloud-action="export-data" ${busy ? 'disabled' : ''}>
            <span class="pause-action__icon" aria-hidden="true">📄</span>
            <span>
              <span class="pause-action__title">Download My Cloud Data</span>
              <span class="pause-action__copy">Export your profile and cloud garden as a JSON file.</span>
            </span>
          </button>
          <button type="button" class="pause-action" data-cloud-action="disable" ${busy ? 'disabled' : ''}>
            <span class="pause-action__icon" aria-hidden="true">⏸</span>
            <span>
              <span class="pause-action__title">Stop Syncing</span>
              <span class="pause-action__copy">Disconnect this browser from Cloud Save. Your local save stays intact.</span>
            </span>
          </button>
          <button type="button" class="pause-action pause-action--danger" data-cloud-action="delete-account" ${busy ? 'disabled' : ''}>
            <span class="pause-action__icon" aria-hidden="true">🗑</span>
            <span>
              <span class="pause-action__title">Delete Cloud Account</span>
              <span class="pause-action__copy">Permanently erase your cloud profile and cloud garden. Local browser save stays.</span>
            </span>
          </button>
        </div>
      </div>
    `;
  }

  async function runAction(action) {
    if (busy) return;
    busy = true;
    render();
    try {
      if (action === 'enable') {
        const handleInput = body?.querySelector('[data-cloud-handle-init]')?.value ?? '';
        const res = await cloudClient.enableAndSignIn({
          privacyAcceptedVersion: PRIVACY_NOTE_VERSION,
          handle: handleInput.trim() ? handleInput.trim() : null,
        });
        if (!res.ok) {
          setNotice(res.error, 'error');
        } else {
          persistState();
          const syncRes = await cloudClient.pushCloudGarden(getState());
          if (syncRes.ok) {
            setNotice(`Cloud Save enabled and synced (revision ${syncRes.revision}).`, 'success');
            showToast('Cloud Save enabled.', 2200, 'success');
          } else if (syncRes.conflict && syncRes.remote) {
            pendingConflict = syncRes.remote;
            setNotice(syncRes.error, 'warn');
          } else {
            setNotice(`Cloud Save enabled, but initial sync paused: ${syncRes.error}`, 'warn');
          }
          onStatusChange();
        }
      } else if (action === 'save-handle') {
        const handleInput = body?.querySelector('[data-cloud-handle-edit]')?.value ?? '';
        const res = await cloudClient.updateHandle(handleInput);
        setNotice(res.ok ? (res.handle ? `Handle saved as ${res.handle}.` : 'Handle cleared.') : res.error, res.ok ? 'success' : 'error');
        if (res.ok) onStatusChange();
      } else if (action === 'sync-now') {
        persistState();
        const res = await cloudClient.pushCloudGarden(getState());
        if (res.ok) {
          pendingConflict = null;
          setNotice(`Free Play garden synced (revision ${res.revision}).`, 'success');
          showToast('Cloud garden synced.', 2000, 'success');
          onStatusChange();
        } else if (res.conflict && res.remote) {
          pendingConflict = res.remote;
          setNotice(res.error, 'warn');
        } else {
          setNotice(res.error, 'error');
        }
      } else if (action === 'resolve-local' && pendingConflict) {
        persistState();
        const res = await cloudClient.pushCloudGarden(getState(), { expectedRevision: pendingConflict.revision });
        if (res.ok) {
          pendingConflict = null;
          setNotice(`Local garden saved to cloud as revision ${res.revision}.`, 'success');
          showToast('Cloud conflict resolved (kept local).', 2200, 'success');
          onStatusChange();
        } else if (res.conflict && res.remote) {
          pendingConflict = res.remote;
          setNotice(res.error, 'warn');
        } else {
          setNotice(res.error, 'error');
        }
      } else if (action === 'resolve-cloud' && pendingConflict) {
        const applied = cloudClient.applyCloudGardenToLocal(pendingConflict);
        if (applied.ok) {
          pendingConflict = null;
          showToast('Cloud garden restored to this device.', 2200, 'success');
          onStatusChange();
          onRestoreCloud();
          return;
        }
        setNotice(applied.error, 'error');
      } else if (action === 'pull-cloud') {
        const res = await cloudClient.pullCloudGarden();
        if (!res.ok) {
          setNotice(res.error, 'error');
        } else if (!res.exists) {
          setNotice('No cloud garden saved yet. Tap Sync Now to upload this garden.', 'info');
        } else {
          pendingConflict = res.garden;
          setNotice(`Found cloud backup at revision ${res.garden.revision}. Choose Load Cloud Garden to restore it.`, 'info');
        }
      } else if (action === 'export-data') {
        const res = await cloudClient.exportCloudData();
        if (!res.ok) {
          setNotice(res.error, 'error');
        } else {
          const stamp = new Date().toISOString().slice(0, 10);
          downloadJsonFile(res.data, `garden-os-cloud-data-${stamp}.json`);
          setNotice('Cloud data exported to a JSON file.', 'success');
          showToast('Cloud data downloaded.', 2200, 'success');
        }
      } else if (action === 'disable') {
        cloudClient.disableCloudSync();
        pendingConflict = null;
        setNotice('Cloud sync stopped. Your local Free Play save is untouched.', 'info');
        showToast('Cloud Save turned off.', 2000);
        onStatusChange();
      } else if (action === 'delete-account') {
        if (typeof globalThis.confirm === 'function' && !globalThis.confirm('Delete your cloud account, handle, and cloud garden permanently? Your local browser save will stay.')) {
          return;
        }
        const res = await cloudClient.deleteCloudAccount();
        if (!res.ok) {
          setNotice(res.error, 'error');
        } else {
          pendingConflict = null;
          setNotice('Your cloud account and cloud garden were deleted. Local browser save stays.', 'success');
          showToast('Cloud account deleted.', 2400, 'success');
          onStatusChange();
        }
      }
    } finally {
      busy = false;
      render();
    }
  }

  body?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cloud-action]');
    if (!btn || btn.disabled) return;
    runAction(btn.getAttribute('data-cloud-action'));
  });

  render();
  return sheet;
}
