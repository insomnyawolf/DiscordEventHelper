import { DEFAULT_PRESETS, cloneSlots, toShareable } from './presets.js';
import {
  buildWebhookPayload,
  postToTargets,
  STORAGE_STATE_KEY,
} from './webhook.js';
import { buildTemplateEditUrl, loadSavedState } from './share.js';
import { debounce } from './util.js';
import { confirmAction } from './confirm.js';

function showToast(message, isError = false) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.cssText = `
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: #fff;
    background: ${isError ? '#f23f42' : '#23a55a'};
    box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
    pointer-events: auto;
  `;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// Runs an async action and reports the outcome as a toast.
async function report(action, failPrefix) {
  try {
    showToast(await action());
  } catch (err) {
    showToast(`${failPrefix}: ${err.message}`, true);
  }
}

async function init() {
  const [, saved] = await Promise.all([
    Promise.all([
      'navigation-bar', 'webhook-row', 'webhook-input', 'template-system', 'timestamp-manager',
      'timestamp-manager-item', 'live-preview', 'confirm-modal', 'save-template',
    ].map(name => customElements.whenDefined(name))),
    loadSavedState(),
  ]);

  const navBar = document.querySelector('navigation-bar');
  const webhookInput = document.querySelector('webhook-input');
  const templateSystem = document.querySelector('template-system');
  const timestampManager = document.querySelector('timestamp-manager');
  const livePreview = document.querySelector('live-preview');
  const saveModal = document.querySelector('save-template');
  const importInput = document.getElementById('importJsonInput');

  const BASE = DEFAULT_PRESETS[0];

  const getCurrentState = () => ({
    ...templateSystem.state,
    ...templateSystem.persistable,
    presetName: templateSystem.getPreset(templateSystem.select.value)?.name || '',
    globalFormat: timestampManager.globalFormat,
    slots: timestampManager.getSlots(),
  });

  // Persisting is debounced: it runs at most once per burst of edits, and on the way out.
  let pendingState = null;
  const persist = debounce(() => {
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(pendingState));
  }, 300);
  window.addEventListener('pagehide', persist.flush);

  const sync = () => {
    const state = getCurrentState();
    livePreview.updatePreview(state);
    pendingState = state;
    persist();
  };

  const applyPreset = (preset) => {
    templateSystem.applyData(preset);
    timestampManager.globalFormat = preset.globalFormat || BASE.globalFormat;
    timestampManager.setSlots(cloneSlots(preset.slots));
  };

  // Initial hydration
  const start = templateSystem.loadPresets(saved);
  if (saved?.sharedName) {
    // Edit link: merge into the preset with this name, or create it.
    const shared = templateSystem.upsertPreset({
      ...toShareable(saved),
      slots: cloneSlots(saved.slots),
      name: saved.sharedName,
    });
    if (shared) showToast(`${shared.isNew ? 'Added' : 'Updated'} preset "${shared.preset.name}" from link`);
  }
  navBar.setWebhookStatus(Boolean(webhookInput.value));
  applyPreset(saved || start);
  sync(); // listeners are not wired yet, so slots-change from applyPreset was missed

  // Editor + slot events
  document.addEventListener('toast', (e) => showToast(e.detail.message, e.detail.isError));
  document.addEventListener('webhook-change', (e) => navBar.setWebhookStatus(Boolean(e.detail.url)));
  document.addEventListener('slots-change', sync);
  document.addEventListener('slot-label-change', (e) => {
    templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel);
    sync();
  });
  document.addEventListener('template-change', () => sync());
  document.addEventListener('preset-select', (e) => applyPreset(e.detail.preset));

  // Preset library: TemplateSystem owns the data, we only confirm, toast and persist.
  document.addEventListener('save-preset-request', async () => {
    const name = await saveModal.open();
    if (!name) return;
    templateSystem.savePreset(name, getCurrentState());
    sync();
    showToast(`Saved preset "${name}"`);
  });

  document.addEventListener('update-preset-request', (e) => {
    const preset = templateSystem.updatePreset(e.detail.id, getCurrentState());
    if (!preset) return;
    sync();
    showToast(`Updated preset "${preset.name}"`);
  });

  document.addEventListener('rename-preset-request', async (e) => {
    const current = templateSystem.getPreset(e.detail.id);
    if (!current || !templateSystem.isCustom(current.id)) return;
    const name = await saveModal.open(current.name);
    if (!name) return;
    templateSystem.renamePreset(current.id, name);
    sync();
    showToast(`Renamed preset to "${name}"`);
  });

  document.addEventListener('delete-preset-request', async (e) => {
    const target = templateSystem.getPreset(e.detail.id);
    if (!target) return;
    const kind = templateSystem.isCustom(target.id) ? 'custom' : 'built-in';
    const ok = await confirmAction('Delete Preset', `Delete ${kind} preset "${target.name}"?`);
    if (!ok) return;
    applyPreset(templateSystem.deletePreset(target.id));
    showToast('Preset deleted');
  });

  document.addEventListener('restore-builtins-request', () => {
    templateSystem.restoreBuiltIns();
    sync();
    showToast('Built-in presets restored');
  });

  document.addEventListener('export-presets-request', () => templateSystem.exportPresets());
  document.addEventListener('import-presets-request', () => importInput.click());

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const { added, updated } = templateSystem.importPresets(JSON.parse(await file.text()));
      sync();
      showToast(`Restored presets: ${added} new, ${updated} updated`);
    } catch {
      showToast('Failed to restore presets from file', true);
    } finally {
      importInput.value = '';
    }
  });

  // Sharing / sending
  document.addEventListener('copy-edit-link', () => report(async () => {
    await navigator.clipboard.writeText(await buildTemplateEditUrl(getCurrentState()));
    return 'Edit link copied to clipboard!';
  }, 'Failed to copy link'));

  let sending = false;
  document.addEventListener('webhook-action', async (e) => {
    if (sending) return;
    const { action } = e.detail;
    // A row announces itself; Send to All comes from the webhook-input and carries no row.
    const single = e.target.matches('webhook-row');
    const rows = single ? [e.target] : webhookInput.sendAllRows;
    if (!rows.length) {
      showToast('Please enter at least one Discord webhook URL.', true);
      return;
    }
    if (!single) {
      const retry = rows.some(row => row.Failed);
      const names = rows.map(row => row.Name || 'unnamed').join(', ');
      const ok = await confirmAction(
        retry ? 'Retry Failed Webhooks' : 'Send to All Webhooks',
        `${retry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?`,
      );
      if (!ok) return;
    }

    sending = true;
    webhookInput.Busy = true;
    try {
      const payload = action === 'send-link'
        ? { content: `[Edit Template](${await buildTemplateEditUrl(getCurrentState())})` }
        : buildWebhookPayload(getCurrentState());
      rows.forEach(row => row.SetStatus('sending'));
      const errors = await postToTargets(rows.map(row => row.Url), payload);
      rows.forEach((row, i) => row.SetStatus(errors[i] ? 'error' : 'ok', errors[i]?.message ?? ''));

      const failed = errors.filter(Boolean);
      if (failed.length) {
        showToast(`Failed to send (${failed.length}/${rows.length}): ${failed[0].message}`, true);
      } else {
        const what = action === 'send-link' ? 'Edit link' : 'Message';
        showToast(`${what} sent to ${single ? (rows[0].Name || 'webhook') : `${rows.length} webhook(s)`}!`);
      }
    } catch (err) {
      rows.forEach(row => row.SetStatus(''));
      showToast(`Failed to send: ${err.message}`, true);
    } finally {
      sending = false;
      webhookInput.Busy = false;
    }
  });
}

init();
