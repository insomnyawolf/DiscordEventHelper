import { STORAGE_STATE_KEY, createStore, sameList } from './storage.js';
import { takeSharedTemplate } from './share.js';
import { showToast } from './ui.js';
import { libraryMerger } from './cross-tab.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions } from './preset-actions.js';
import { buildWebhookPayload, embedCounts, messageWarnings } from './webhook.js';
import { hasRawTimestamps } from './timestamps.js';
import { setupPageHistory } from './page-history.js';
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
  const navigationBar = document.querySelector('navigation-bar');

  const getCurrentState = () => ({
    ...templateSystem.state,
    presetName: templateSystem.selectedPreset.name,
    ...timestampManager.state,
  });

  // Every edit goes straight into the selected preset: in memory at once, to localStorage with each step of the history (like the webhooks).
  const library = createStore(STORAGE_STATE_KEY, {
    read: () => ({ ...templateSystem.persistable, savedAt: Date.now() }),
    accept: value => Array.isArray(value?.customPresets) ? value : undefined,
    // `savedAt` is when, not what: it alone changing is nothing to write.
    same: (a, b) => a.selectedPresetId === b?.selectedPresetId && sameList(a.customPresets, b.customPresets),
    onRemote: (remote) => mergeRemote(remote),
  });
  const save = () => {
    library.save();
    webhookInput.save();
  };
  window.addEventListener('pagehide', save); // an edit still going on

  const showWebhooks = () => livePreview.setIdentity(webhookInput.previewIdentity);

  const history = setupPageHistory({
    templateSystem,
    timestampManager,
    webhookInput,
    showHistory: can => navigationBar.showHistory(can),
    sync: () => sync(),
    onSettled: () => {
      save();
      showWebhooks();
      presetPicker.setSaveStatus('saved');
    },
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
    history.record(); // saves it, once it is a step
  };

  // Before the first load, which already announces the list.
  document.addEventListener('library-change', (e) => presetPicker.showPresets(e.detail));

  // Initial hydration
  const initial = templateSystem.loadPresets(library.stored);
  history.applyPreset(initial);
  if (shared) {
    // Edit link: merge into the preset with this name, or create it. As a step of its own, so undo brings back the user's.
    const { preset, added, updated } = templateSystem.upsertPreset({ ...shared, name: shared.name.trim() || 'Shared template' });
    history.applyPreset(preset);
    if (added || updated) history.offerUndo(`${added ? 'Added' : 'Updated'} preset "${preset.name}" from link`);
    else showToast(`You already have "${preset.name}" as it is in the link`);
  }
  if (problem) showToast(problem, true);

  // Editor + slot events
  document.addEventListener('webhook-row-identity', showWebhooks); // Discord answered with the webhook's own
  document.addEventListener('webhook-edit', history.record);
  document.addEventListener('webhooks-remote', () => {
    const webhooks = webhookInput.items;
    history.rebase(step => ({ ...step, webhooks }));
    showWebhooks();
  });
  document.addEventListener('slots-change', sync);
  // No sync here: the slot announces `slots-change` right after this.
  document.addEventListener('slot-label-change', (e) => templateSystem.renameTag(e.detail.oldLabel, e.detail.newLabel));
  document.addEventListener('template-change', sync);
  // Already removed, and recorded, by the list it was in.
  document.addEventListener('slot-remove', (e) => history.offerUndo(`Removed "${e.target.Label}"`));
  document.addEventListener('embed-remove', (e) => {
    if (e.target.HasContent) history.offerUndo(`Removed the embed "${e.target.Data.title.trim() || 'Untitled'}"`);
  });
  document.addEventListener('webhooks-remove', (e) => history.offerUndo(`Removed ${e.detail.names}`));
  document.addEventListener('preset-select', (e) => history.applyPreset(templateSystem.selectPreset(e.detail.id)));
  document.addEventListener('preview-embed-select', (e) => templateSystem.SelectEmbed(e.detail.index, { focus: true }));

  const mergeRemote = libraryMerger({ templateSystem, library, sync, history });

  setupPresetActions({ templateSystem, presetPicker, saveModal, sync, getState: getCurrentState, history });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
