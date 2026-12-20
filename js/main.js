import { normalizePreset } from './presets.js';
import { STORAGE_STATE_KEY, createStore } from './storage.js';
import { loadSavedState } from './share.js';
import { showToast } from './ui.js';
import { syncLibraryAcrossTabs } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions } from './preset-actions.js';
import { buildWebhookPayload, embedCounts } from './webhook.js';
import { componentsReady } from '../components/main.js';

/**
 * Starts the page: waits for the components and the saved state, loads the preset, then wires the
 * components together.
 * @returns {Promise<void>}
 */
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

  // Every edit goes straight into the selected preset: in memory at once, to localStorage once things settle.
  const library = createStore(STORAGE_STATE_KEY, {
    read: () => ({ ...templateSystem.persistable, savedAt: Date.now() }),
    initial: saved,
    // TemplateSystem replaces its preset list whenever anything in it changes, so the same list and
    // selection as in storage means there is nothing to write.
    same:(a, b) => a.customPresets === b?.customPresets && a.selectedPresetId === b?.selectedPresetId,
    onSave: () => templateSystem.setSaveStatus('saved'),
  });

  const sync = () => {
    const state = getCurrentState();
    const payload = buildWebhookPayload(state);
    livePreview.updatePreview(payload);
    templateSystem.showEmbedCounts(embedCounts(payload));
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    templateSystem.setSaveStatus('saving');
    library.save();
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
  const showWebhooks = () => {
    navBar.setWebhookStatus(webhookInput.webhooks.length > 0);
    livePreview.setIdentity(webhookInput.previewIdentity);
  };
  showWebhooks();
  applyPreset(initial);

  // Editor + slot events
  document.addEventListener('timezone-change', () => timestampManager.RefreshZone());
  document.addEventListener('show-webhooks-request', () => webhookInput.Reveal());
  document.addEventListener('webhook-change', showWebhooks);
  document.addEventListener('slots-change', sync);
  // No sync here: the slot announces `slots-change` right after this.
  document.addEventListener('slot-label-change', (e) => templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel));
  document.addEventListener('template-change', sync);
  document.addEventListener('preset-select', (e) => applyPreset(e.detail.preset));

  syncLibraryAcrossTabs({ templateSystem, library, applyPreset, sync });

  setupPresetActions({ templateSystem, saveModal, importInput, applyPreset, sync, getState: getCurrentState });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
