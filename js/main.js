import { normalizePreset } from './presets.js';
import { STORAGE_STATE_KEY, createStore, sameJSON } from './storage.js';
import { loadSavedState } from './share.js';
import { showToast } from './ui.js';
import { libraryMerger } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions } from './preset-actions.js';
import { buildWebhookPayload, embedCounts, messageWarnings } from './webhook.js';
import { hasRawTimestamps, convertRawTimestamps } from './timestamps.js';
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
    accept: value => Array.isArray(value?.customPresets) ? value : undefined,
    // `savedAt` is when, not what: it alone changing is nothing to write.
    same: (a, b) => a.selectedPresetId === b?.selectedPresetId && sameJSON(a.customPresets, b?.customPresets),
    onRemote: (remote) => mergeRemote(remote),
    onSave: () => templateSystem.setSaveStatus('saved'),
  });

  let lastSources = [];
  const sync = () => {
    const state = getCurrentState();
    const payload = buildWebhookPayload(state);
    livePreview.updatePreview(payload);
    lastSources = payload.sources ?? [];
    templateSystem.showEmbedCounts(embedCounts(payload), payload.sources);
    templateSystem.showWarnings(messageWarnings(payload));
    templateSystem.showConvertTimestamps(hasRawTimestamps(state));
    templateSystem.setTagLabels(state.slots.map(s => s.label));
    templateSystem.commit(state);
    templateSystem.setSaveStatus('saving');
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

  // Typed <t:...> timestamps become slots and {tags}; loaded like a preset, so the embeds keep their uploads.
  document.addEventListener('convert-timestamps-request', () => {
    const state = getCurrentState();
    const { converted, ...changes } = convertRawTimestamps(state);
    if (!converted) return;
    applyPreset({ ...state, ...changes });
    showToast(`Converted ${converted} timestamp(s) into slots.`);
  });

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
    navBar.setWebhookStatus(webhookInput.HasWebhook);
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
  // The preview names its embed by place among the sent ones; `sources` says which embed that is.
  document.addEventListener('preview-embed-select', (e) => {
    const source = lastSources[e.detail.index];
    if (source !== undefined) templateSystem.SelectEmbed(source, { focus: true });
  });

  const mergeRemote = libraryMerger({ templateSystem, library, applyPreset, sync });

  setupPresetActions({ templateSystem, saveModal, importInput, applyPreset, sync, getState: getCurrentState });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
