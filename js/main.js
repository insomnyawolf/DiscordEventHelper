import { cloneSlots, toShareable } from './presets.js';
import { STORAGE_STATE_KEY } from './webhook.js';
import { loadSavedState } from './share.js';
import { debounce } from './util.js';
import { confirmAction } from './confirm.js';
import { showToast } from './ui.js';
import { syncLibraryAcrossTabs } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';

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
  // things settle, and on the way out). Nothing is written, and no other tab woken up, when the
  // library is what was already stored.
  const withoutStamp = (raw) => {
    try {
      const { savedAt, ...rest } = JSON.parse(raw);
      return JSON.stringify(rest);
    } catch {
      return null;
    }
  };
  let lastWritten = withoutStamp(localStorage.getItem(STORAGE_STATE_KEY));
  const persist = debounce(() => {
    const body = JSON.stringify(templateSystem.persistable);
    if (body !== lastWritten) {
      lastWritten = body;
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify({ ...templateSystem.persistable, savedAt: Date.now() }));
    }
    templateSystem.setSaveStatus('saved');
  }, 300);
  window.addEventListener('pagehide', persist.flush);

  const sync = () => {
    const state = getCurrentState();
    livePreview.updatePreview(state);
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    templateSystem.setSaveStatus('saving');
    persist();
  };

  // Loading is silent (no change events fire while the editor is half-updated), so it ends with
  // one explicit sync.
  const applyPreset = (preset) => {
    templateSystem.applyData(preset);
    timestampManager.globalFormat = preset.globalFormat || 'f';
    timestampManager.setSlots(cloneSlots(preset.slots));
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
  document.addEventListener('webhook-change', (e) => navBar.setWebhookStatus(Boolean(e.detail.url)));
  document.addEventListener('slots-change', sync);
  document.addEventListener('slot-label-change', (e) => {
    templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel);
    sync();
  });
  document.addEventListener('template-change', () => sync());
  document.addEventListener('preset-select', (e) => applyPreset(e.detail.preset));

  syncLibraryAcrossTabs({ templateSystem, applyPreset, sync, persist });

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

  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
