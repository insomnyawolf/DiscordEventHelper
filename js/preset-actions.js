import { showToast } from './ui.js';
import { downloadBackup, readBackup } from './backup.js';

/**
 * Wires what can be asked of the preset library: open, examples, new, duplicate, rename, delete, backup and
 * restore. Each changes the library, opens what is selected then and says what happened.
 * @param {object} deps
 * @param {import('./preset-library.js').PresetLibrary} deps.library
 * @param {HTMLElement & Record<string, any>} deps.presetPicker the <preset-picker> element
 * @param {HTMLElement & Record<string, any>} deps.saveModal the <save-template> name dialog
 * @param {ReturnType<typeof import('./page-history.js').setupPageHistory>} deps.history
 * @returns {void}
 */
export function setupPresetActions({ library, presetPicker, saveModal, history }) {
  const { openPreset, offerUndo } = history;

  /** Adds a preset (see PresetLibrary.createPreset), opens it and says so. */
  function add(name, content, message) {
    const preset = library.createPreset(name, content);
    openPreset();
    showToast(message(`"${preset.name}"`));
  }

  document.addEventListener('preset-select', (event) => {
    library.selectPreset(event.detail.id);
    openPreset();
  });

  document.addEventListener('example-select', (event) => {
    const { example } = event.detail;
    add(example.name, example, name => `Added ${name} from the examples`);
  });

  document.addEventListener('new-preset-request', async () => {
    const name = await saveModal.open('', {
      title: 'New Preset',
      hint: 'Starts with an empty template.',
      confirm: 'Create',
    });
    if (name) add(name, {}, created => `Created preset ${created}`);
  });

  document.addEventListener('duplicate-preset-request', async (event) => {
    const current = library.getPreset(event.detail.id);
    const name = await saveModal.open(`${current.name} (copy)`, {
      title: 'Duplicate Preset',
      hint: 'Copies the template, timestamps and embed settings.',
      confirm: 'Duplicate',
    });
    if (name) add(name, current, copy => `Duplicated as ${copy}`);
  });

  document.addEventListener('rename-preset-request', async (event) => {
    const { id, name: oldName } = library.getPreset(event.detail.id);
    const name = await saveModal.open(oldName, { title: 'Rename Preset', confirm: 'Rename' });
    if (name) {
      const preset = library.renamePreset(id, name);
      openPreset();
      showToast(`Renamed preset to "${preset.name}"`);
    }
    presetPicker.open();
  });

  document.addEventListener('delete-preset-request', (event) => {
    const { id, name } = library.getPreset(event.detail.id);
    library.deletePreset(id);
    openPreset();
    offerUndo(`Deleted "${name}"`);
    presetPicker.open();
  });

  document.addEventListener('export-presets-request', () => downloadBackup(library.persistable.customPresets));

  document.addEventListener('import-presets-request', async (event) => {
    const { presets, problem } = await readBackup(event.detail.file);
    if (problem) {
      showToast(problem, true);
      return;
    }
    const { added, updated } = library.importPresets(presets);
    if (!added && !updated) {
      showToast('You already have everything in that backup');
      return;
    }
    openPreset(); // it may be one of the updated ones
    offerUndo(`Restored presets: ${added} new, ${updated} updated`);
  });
}

/**
 * Opens what an edit link brought: it goes into the preset with that name, or a new one. As a step of its own, so undo
 * brings back the user's version.
 * @param {import('./presets.js').PresetContent & { name: string }} shared
 * @param {object} deps
 * @param {import('./preset-library.js').PresetLibrary} deps.library
 * @param {ReturnType<typeof import('./page-history.js').setupPageHistory>} deps.history
 * @returns {void}
 */
export function openSharedPreset(shared, { library, history }) {
  const name = shared.name.trim() || 'Shared template';
  const { added, updated, last } = library.importPresets([{ ...shared, name }]);
  library.selectPreset(last.id);
  history.openPreset();
  if (!added && !updated) {
    showToast(`You already have "${last.name}" as it is in the link`);
    return;
  }
  const verb = added ? 'Added' : 'Updated';
  history.offerUndo(`${verb} preset "${last.name}" from link`);
}
