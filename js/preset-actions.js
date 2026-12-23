import { confirmAction } from './confirm.js';
import { showToast } from './ui.js';
import { downloadBackup, readBackup } from './backup.js';
import { convertRawTimestamps } from './timestamps.js';

/**
 * Wires the preset library's requests: examples, new, duplicate, rename, delete, backup and restore.
 * TemplateSystem owns the data; this asks for names, confirms, loads the result and says what happened.
 * @param {object} deps
 * @param {HTMLElement & Record<string, any>} deps.templateSystem the <template-system> element
 * @param {HTMLElement & Record<string, any>} deps.saveModal the <save-template> name dialog
 * @param {(preset: object) => void} deps.applyPreset loads a preset into the editor
 * @param {() => void} deps.sync refreshes everything from the editor
 * @param {() => object} deps.getState the current editor state
 * @returns {void}
 */
export function setupPresetActions({ templateSystem, saveModal, applyPreset, sync, getState }) {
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

  document.addEventListener('duplicate-preset-request', async () => {
    const current = templateSystem.selectedPreset;
    const name = await saveModal.open(`${current.name} (copy)`, {
      title: 'Duplicate Preset',
      hint: 'Copies the template, timestamps and embed settings.',
      confirm: 'Duplicate',
    });
    if (!name) return;
    const preset = templateSystem.createPreset(name, getState());
    applyPreset(preset);
    showToast(`Duplicated as "${preset.name}"`);
  });

  document.addEventListener('rename-preset-request', async () => {
    const current = templateSystem.selectedPreset;
    const name = await saveModal.open(current.name, { title: 'Rename Preset', confirm: 'Rename' });
    if (!name) return;
    const preset = templateSystem.renamePreset(current.id, name);
    sync();
    showToast(`Renamed preset to "${preset.name}"`);
  });

  document.addEventListener('delete-preset-request', async () => {
    const target = templateSystem.selectedPreset;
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

  // Typed <t:...> timestamps become slots and {tags}; loaded like a preset, so the embeds keep their uploads.
  document.addEventListener('convert-timestamps-request', () => {
    const state = getState();
    const { converted, ...changes } = convertRawTimestamps(state);
    if (!converted) return;
    applyPreset({ ...state, ...changes });
    showToast(`Converted ${converted} timestamp(s) into slots.`);
  });

  document.addEventListener('export-presets-request', () => downloadBackup(templateSystem.Presets));

  document.addEventListener('import-presets-request', async (e) => {
    let list;
    try {
      list = await readBackup(e.detail.file);
    } catch {
      showToast('That file is not a presets backup', true);
      return;
    }
    const replaced = templateSystem.replacedNames(list);
    if (replaced.length) {
      const ok = await confirmAction('Restore Presets',
        `${replaced.length} of your presets will be replaced by the ones in the file: ${replaced.join(', ')}.`,
        { confirm: 'Restore' });
      if (!ok) return;
    }
    const { added, updated } = templateSystem.importPresets(list);
    // The selected preset may have just been updated: reload it so the editor can't overwrite it.
    applyPreset(templateSystem.selectedPreset);
    showToast(`Restored presets: ${added} new, ${updated} updated`);
  });
}
