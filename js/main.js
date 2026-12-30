import { takeSharedTemplate } from './share.js';
import { showToast } from './ui.js';
import { createLibraryStore } from './library-store.js';
import { setupWebhookActions } from './webhook-actions.js';
import { setupPresetActions, openSharedPreset } from './preset-actions.js';
import { buildWebhookPayload } from './webhook.js';
import { PresetLibrary } from './preset-library.js';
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
  const presetEditor = document.querySelector('preset-editor');
  const livePreview = document.querySelector('live-preview');
  const saveModal = document.querySelector('save-template');
  const navigationBar = document.querySelector('navigation-bar');

  const library = new PresetLibrary(changed => presetPicker.showPresets(changed));
  const history = setupPageHistory({
    library,
    presetEditor,
    webhookInput,
    showHistory: can => navigationBar.showHistory(can),
    sync,
    onSettled,
  });
  const store = createLibraryStore({ library, history });

  function getCurrentState() {
    return { ...presetEditor.state, presetName: library.selectedPreset.name };
  }

  /** After every edit: it goes straight into the open preset, and the rest of the page shows it. */
  function sync() {
    const state = getCurrentState();
    const payload = buildWebhookPayload(state);
    livePreview.updatePreview(payload);
    presetEditor.showLimits(payload);
    library.commit(state);
    presetPicker.setSaveStatus('saving');
    history.record(); // `onSettled` once it is a step
  }

  function onSettled() {
    save();
    showWebhooks();
    presetPicker.setSaveStatus('saved');
  }

  function save() {
    store.save();
    webhookInput.save();
  }

  function showWebhooks() {
    livePreview.setIdentity(webhookInput.previewIdentity);
  }

  library.loadPresets(store.stored);
  history.openPreset();
  if (shared) openSharedPreset(shared, { library, history });
  if (problem) showToast(problem, true);

  window.addEventListener('pagehide', save); // an edit still going on
  document.addEventListener('preset-change', sync);
  document.addEventListener('preview-embed-select', (event) => presetEditor.editEmbed(event.detail.index));
  // Discord answered with the webhook's own name and picture, or another tab changed the list.
  for (const type of ['webhook-row-identity', 'webhooks-remote']) {
    document.addEventListener(type, showWebhooks);
  }

  setupPresetActions({ library, presetPicker, saveModal, history });
  setupWebhookActions({ webhookInput, getState: getCurrentState });
}

init();
