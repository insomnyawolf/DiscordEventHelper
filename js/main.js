import { normalizePreset } from './presets.js';
import { STORAGE_STATE_KEY, createStore, sameJSON } from './storage.js';
import { takeSharedTemplate } from './share.js';
import { showToast } from './ui.js';
import { libraryMerger } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions } from './preset-actions.js';
import { buildWebhookPayload, embedCounts, messageWarnings } from './webhook.js';
import { hasRawTimestamps } from './timestamps.js';
import { componentsReady } from '../components/main.js';

/**
 * Starts the page: waits for the components and the edit link (if any), loads the preset, then wires the
 * components together.
 * @returns {Promise<void>}
 */
async function init() {
  const [, { shared, problem }] = await Promise.all([componentsReady, takeSharedTemplate()]);

  const webhookInput = document.querySelector('webhook-input');
  const presetPicker = document.querySelector('preset-picker');
  const templateSystem = document.querySelector('template-system');
  const timestampManager = document.querySelector('timestamp-manager');
  const livePreview = document.querySelector('live-preview');
  const saveModal = document.querySelector('save-template');

  const getCurrentState = () => ({
    ...templateSystem.state,
    presetName: templateSystem.selectedPreset.name,
    ...timestampManager.state,
  });

  // Every edit goes straight into the selected preset: in memory at once, to localStorage once things settle.
  const library = createStore(STORAGE_STATE_KEY, {
    read: () => ({ ...templateSystem.persistable, savedAt: Date.now() }),
    accept: value => Array.isArray(value?.customPresets) ? value : undefined,
    // `savedAt` is when, not what: it alone changing is nothing to write.
    same: (a, b) => a.selectedPresetId === b?.selectedPresetId && (a.customPresets === b?.customPresets || sameJSON(a.customPresets, b?.customPresets)),
    onRemote: (remote) => mergeRemote(remote),
    onSave: () => presetPicker.setSaveStatus('saved'),
  });

  const sync = () => {
    const state = getCurrentState();
    const payload = buildWebhookPayload(state);
    livePreview.updatePreview(payload);
    templateSystem.showEmbedCounts(embedCounts(payload), payload.sources);
    templateSystem.showWarnings(messageWarnings(payload));
    templateSystem.showConvertTimestamps(hasRawTimestamps(state));
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    presetPicker.setSaveStatus('saving');
    library.save();
  };

  // Loading is silent (no change events fire while the editor is half-updated), so it ends with
  // one explicit sync.
  const applyPreset = (preset) => {
    const content = normalizePreset(preset);
    templateSystem.applyData(content);
    timestampManager.applyData(content);
    sync();
  };

  // Before the first load, which already announces the list.
  document.addEventListener('library-change', (e) => presetPicker.showPresets(e.detail));

  // Initial hydration
  let initial = templateSystem.loadPresets(library.stored);
  if (shared) {
    // Edit link: merge into the preset with this name, or create it.
    const { preset, isNew } = templateSystem.upsertPreset({ ...shared, name: shared.name.trim() || 'Shared template' });
    initial = preset;
    showToast(`${isNew ? 'Added' : 'Updated'} preset "${preset.name}" from link`);
  }
  if (problem) showToast(problem, true);
  const showWebhooks = () => {
    livePreview.setIdentity(webhookInput.previewIdentity);
  };
  showWebhooks();
  applyPreset(initial);

  // Editor + slot events
  document.addEventListener('webhook-change', showWebhooks);
  document.addEventListener('slots-change', sync);
  // No sync here: the slot announces `slots-change` right after this.
  document.addEventListener('slot-label-change', (e) => templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel));
  document.addEventListener('template-change', sync);
  document.addEventListener('preset-select', (e) => applyPreset(templateSystem.selectPreset(e.detail.id)));
  document.addEventListener('preview-embed-select', (e) => templateSystem.SelectEmbed(e.detail.index, { focus: true }));

  const mergeRemote = libraryMerger({ templateSystem, library, applyPreset, sync });

  setupPresetActions({ templateSystem, presetPicker, saveModal, applyPreset, sync, getState: getCurrentState });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
