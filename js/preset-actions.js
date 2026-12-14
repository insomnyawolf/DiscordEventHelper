import { confirmAction } from './confirm.js';
import { showToast } from './ui.js';

/**
 * Wires the preset library's requests: examples, new, duplicate, rename, delete, backup and restore.
 * TemplateSystem owns the data; this asks for names, confirms, loads the result and says what happened.
 * @param {object} deps
 * @param {HTMLElement & Record<string, any>} deps.templateSystem the <template-system> element
 * @param {HTMLElement & Record<string, any>} deps.saveModal the <save-template> name dialog
 * @param {HTMLInputElement} deps.importInput the hidden file input used to restore a backup
 * @param {(preset: object) => void} deps.applyPreset loads a preset into the editor
 * @param {() => void} deps.sync refreshes everything from the editor
 * @param {() => object} deps.getState the current editor state
 * @returns {void}
 */
export function setupPresetActions({ templateSystem, saveModal, importInput, applyPreset, sync, getState }) {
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
    const preset = templateSystem.createPreset(name, getState());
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
      applyPreset(templateSystem.selectedPreset);
      showToast(`Restored presets: ${added} new, ${updated} updated`);
    } catch {
      showToast('Failed to restore presets from file', true);
    } finally {
      importInput.value = '';
    }
  });
}
