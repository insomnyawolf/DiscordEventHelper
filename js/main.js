import { normalizePreset } from './presets.js';
import { STORAGE_STATE_KEY, writeJSON, onRemoteChange } from './storage.js';
import { loadSavedState } from './share.js';
import { debounce } from './util.js';
import { showToast } from './ui.js';
import { syncLibraryAcrossTabs } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions } from './preset-actions.js';
import { buildWebhookPayload, embedCounts } from './webhook.js';
import { componentsReady } from '../components/main.js';

async function init() {
  const [, saved] = await Promise.all([componentsReady, loadSavedState()]);

  const navBar = document.querySelector('navigation-bar');
  const webhookInput = document.querySelector('webhook-input');
  const templateSystem = document.querySelector('template-system');
  const timestampManager = document.querySelector('timestamp-manager');
  const livePreview = document.querySelector('live-preview');
  const saveModal = document.querySelector('save-template');
  const importInput = document.getElementById('importJsonInput');

  const getCurrentState = () => ({
    ...templateSystem.state,
    presetName: templateSystem.selectedPreset.name,
    ...timestampManager.state,
  });

  // Every edit goes straight into the selected preset (in memory at once, to localStorage once
  // things settle, and on the way out). TemplateSystem replaces its preset list whenever anything
  // in it changes, so the same list and selection as in storage means there is nothing to write
  // (and no other tab to wake up).
  let stored = saved; // what localStorage holds, as far as this tab knows
  onRemoteChange(STORAGE_STATE_KEY, (remote) => { stored = remote; });
  const persist = debounce(() => {
    const library = templateSystem.persistable;
    if (library.customPresets !== stored?.customPresets || library.selectedPresetId !== stored?.selectedPresetId) {
      writeJSON(STORAGE_STATE_KEY, { ...library, savedAt: Date.now() });
      stored = library;
    }
    templateSystem.setSaveStatus('saved');
  }, 300);
  window.addEventListener('pagehide', persist.flush);

  const sync = () => {
    const state = getCurrentState();
    const payload = buildWebhookPayload(state);
    livePreview.updatePreview(payload);
    templateSystem.showEmbedCounts(embedCounts(payload));
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    templateSystem.setSaveStatus('saving');
    persist();
  };

  // Loading is silent (no change events fire while the editor is half-updated), so it ends with
  // one explicit sync.
  const applyPreset = (preset) => {
    templateSystem.applyData(preset);
    timestampManager.applyData(preset);
    sync();
  };

  // Initial hydration
  let initial = templateSystem.loadPresets(saved);
  if (saved && 'sharedName' in saved) {
    // Edit link: merge into the preset with this name, or create it.
    const shared = templateSystem.upsertPreset({ ...normalizePreset(saved), name: saved.sharedName || 'Shared template' });
    if (shared) {
      initial = shared.preset;
      showToast(`${shared.isNew ? 'Added' : 'Updated'} preset "${shared.preset.name}" from link`);
    }
  }
  if (saved?.linkProblem) showToast(saved.linkProblem, true);
  navBar.setWebhookStatus(Boolean(webhookInput.value));
  livePreview.setIdentity(webhookInput.previewIdentity);
  applyPreset(initial);

  // Editor + slot events
  document.addEventListener('timezone-change', () => timestampManager.RefreshZone());
  document.addEventListener('show-webhooks-request', () => webhookInput.Reveal());
  document.addEventListener('webhook-change', (e) => {
    navBar.setWebhookStatus(Boolean(e.detail.url));
    livePreview.setIdentity(webhookInput.previewIdentity);
  });
  document.addEventListener('slots-change', sync);
  // No sync here: the slot announces `slots-change` right after this.
  document.addEventListener('slot-label-change', (e) => templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel));
  document.addEventListener('template-change', sync);
  document.addEventListener('preset-select', (e) => applyPreset(e.detail.preset));

  syncLibraryAcrossTabs({ templateSystem, applyPreset, sync, persist });

  setupPresetActions({ templateSystem, saveModal, importInput, applyPreset, sync, getState: getCurrentState });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
