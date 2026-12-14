import { cloneSlots, toShareable } from './presets.js';
import {
  buildWebhookPayload,
  postToTargets,
  STORAGE_STATE_KEY,
} from './webhook.js';
import { buildTemplateEditUrl, loadSavedState } from './share.js';
import { debounce } from './util.js';
import { confirmAction } from './confirm.js';

// `action` ({ label, onClick }) adds a button to the toast and keeps it up a bit longer.
function showToast(message, isError = false, action = null) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.style.cssText = `
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: #fff;
    background: ${isError ? '#f23f42' : '#23a55a'};
    box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
    pointer-events: auto;
  `;
  const text = document.createElement('span');
  text.textContent = message;
  toast.append(text);

  const timer = setTimeout(() => toast.remove(), action ? 8000 : 3500);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.style.cssText = 'padding: 0.25rem 0.75rem; border-radius: 0.375rem; border: 0; font-weight: 700; cursor: pointer; color: #fff; background: rgb(255 255 255 / 0.22);';
    button.addEventListener('click', () => {
      clearTimeout(timer);
      toast.remove();
      action.onClick();
    });
    toast.append(button);
  }
  container.appendChild(toast);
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
      'navigation-bar', 'webhook-row', 'tag-editor', 'webhook-input', 'template-system', 'timestamp-manager',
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

  const getCurrentState = () => ({
    ...templateSystem.state,
    presetName: templateSystem.getPreset(templateSystem.select.value)?.name || '',
    globalFormat: timestampManager.globalFormat,
    slots: timestampManager.getSlots(),
  });

  // Every edit goes straight into the selected preset (in memory at once, to localStorage once
  // things settle, and on the way out).
  const persist = debounce(() => {
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify({ ...templateSystem.persistable, savedAt: Date.now() }));
    templateSystem.setSaveStatus('saved');
  }, 300);
  window.addEventListener('pagehide', persist.flush);

  // While a preset is being loaded the editor is half-updated: nothing may be saved from it.
  let loading = false;
  const sync = () => {
    if (loading) return;
    const state = getCurrentState();
    livePreview.updatePreview(state);
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    templateSystem.setSaveStatus('saving');
    persist();
  };

  const applyPreset = (preset) => {
    loading = true;
    try {
      templateSystem.applyData(preset);
      timestampManager.globalFormat = preset.globalFormat || 'f';
      timestampManager.setSlots(cloneSlots(preset.slots));
    } finally {
      loading = false;
    }
    sync();
  };

  // Initial hydration
  let initial = templateSystem.loadPresets(saved);
  if (saved && 'sharedName' in saved) {
    // Edit link: merge into the preset with this name, or create it.
    const shared = templateSystem.upsertPreset({
      ...toShareable(saved),
      slots: cloneSlots(saved.slots),
      name: saved.sharedName || 'Shared template',
    });
    if (shared) {
      initial = shared.preset;
      showToast(`${shared.isNew ? 'Added' : 'Updated'} preset "${shared.preset.name}" from link`);
    }
  }
  navBar.setWebhookStatus(Boolean(webhookInput.value));
  applyPreset(initial);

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

  // Another tab saved: merge its presets into ours (see TemplateSystem.mergeRemote). If it changed
  // the preset open here, a modal blocks the page until one version is chosen; saves that arrive
  // meanwhile are merged once it is answered.
  let resolvingConflict = false;
  let queuedRemote = null;
  const mergeFromOtherTab = async (remote) => {
    if (resolvingConflict) {
      queuedRemote = remote;
      return;
    }
    const { needsWrite, selectionChanged, conflict } = templateSystem.mergeRemote(remote);
    if (selectionChanged) {
      applyPreset(templateSystem.getPreset(templateSystem.select.value));
      showToast('The preset you had open was deleted in another tab');
    } else if (conflict) {
      resolvingConflict = true;
      const name = templateSystem.getPreset(conflict.id).name;
      const loadTheirs = await confirmAction(
        'Changed in Another Tab',
        `"${name}" was edited in another tab. Load that version, or keep the one in this tab? Keeping yours replaces theirs.`,
        { confirm: 'Load theirs', cancel: 'Keep mine', dismissable: false },
      );
      resolvingConflict = false;
      if (loadTheirs) {
        applyPreset(templateSystem.adoptRemote(conflict));
      } else {
        templateSystem.keepMine();
        sync();
      }
      if (queuedRemote) {
        const next = queuedRemote;
        queuedRemote = null;
        mergeFromOtherTab(next);
      }
    } else if (needsWrite) {
      persist();
    }
  };

  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_STATE_KEY || !e.newValue) return;
    try {
      mergeFromOtherTab(JSON.parse(e.newValue));
    } catch {
      // corrupt entry: ignore
    }
  });

  // Preset library: TemplateSystem owns the data, we only ask for names, confirm, toast and load.
  document.addEventListener('example-select', (e) => {
    const preset = templateSystem.createPreset(e.detail.example.name, e.detail.example);
    applyPreset(preset);
    showToast(`Added "${preset.name}" from the examples`);
  });

  document.addEventListener('new-preset-request', async () => {
    const name = await saveModal.open('', { title: 'New Preset', hint: 'Starts with an empty template.', confirm: 'Create' });
    if (!name) return;
    const preset = templateSystem.createPreset(name);
    applyPreset(preset);
    showToast(`Created preset "${preset.name}"`);
  });

  document.addEventListener('duplicate-preset-request', async (e) => {
    const current = templateSystem.getPreset(e.detail.id);
    if (!current) return;
    const name = await saveModal.open(`${current.name} (copy)`, {
      title: 'Duplicate Preset',
      hint: 'Copies the template, timestamps and embed settings.',
      confirm: 'Duplicate',
    });
    if (!name) return;
    const preset = templateSystem.createPreset(name, getCurrentState());
    applyPreset(preset);
    showToast(`Duplicated as "${preset.name}"`);
  });

  document.addEventListener('rename-preset-request', async (e) => {
    const current = templateSystem.getPreset(e.detail.id);
    if (!current) return;
    const name = await saveModal.open(current.name, { title: 'Rename Preset', confirm: 'Rename' });
    if (!name) return;
    const preset = templateSystem.renamePreset(current.id, name);
    sync();
    showToast(`Renamed preset to "${preset.name}"`);
  });

  document.addEventListener('delete-preset-request', async (e) => {
    const target = templateSystem.getPreset(e.detail.id);
    if (!target) return;
    const ok = await confirmAction('Delete Preset', `Delete preset "${target.name}"?`);
    if (!ok) return;
    const { next, restore } = templateSystem.deletePreset(target.id);
    applyPreset(next);
    showToast(`Deleted "${target.name}"`, false, {
      label: 'Undo',
      onClick: () => {
        const back = restore();
        applyPreset(back);
        showToast(`Restored "${back.name}"`);
      },
    });
  });

  document.addEventListener('export-presets-request', () => templateSystem.exportPresets());
  document.addEventListener('import-presets-request', () => importInput.click());

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const { added, updated } = templateSystem.importPresets(JSON.parse(await file.text()));
      // The selected preset may have just been updated: reload it so the editor can't overwrite it.
      applyPreset(templateSystem.getPreset(templateSystem.select.value));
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
