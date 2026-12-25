import { confirmAction } from './confirm.js';
import { showToast } from './ui.js';

/**
 * Keeps this tab's preset library in step with the other tabs' saves (merging is
 * TemplateSystem.mergeRemote). If another tab changed the preset open here, a modal blocks the
 * page until one version is chosen; saves that arrive meanwhile are merged once it is answered.
 * @param {object} deps
 * @param {HTMLElement & Record<string, any>} deps.templateSystem the <template-system> element
 * @param {ReturnType<typeof import('./storage.js').createStore>} deps.library the stored preset library
 * @param {() => void} deps.sync pushes the editor state to the preview and the library
 * @param {ReturnType<typeof import('./page-history.js').setupPageHistory>} deps.history
 * @returns {(remote: object) => Promise<void>} the library store's `onRemote`
 */
export function libraryMerger({ templateSystem, library, sync, history }) {
  let resolvingConflict = false;
  let queuedRemote = null;

  return async function merge(remote) {
    if (resolvingConflict) {
      queuedRemote = remote;
      return;
    }
    // After a modal, the newest save that arrived meanwhile is merged next.
    for (let next = remote; next; next = queuedRemote) {
      queuedRemote = null;
      const { needsWrite, selectionChanged, conflict, changes } = templateSystem.mergeRemote(next);
      if (changes.size) history.rebase(step => withChanges(step, changes));
      if (selectionChanged) {
        history.applyPreset(templateSystem.selectedPreset);
        showToast('The preset you had open was deleted in another tab');
      } else if (conflict) {
        resolvingConflict = true;
        const name = templateSystem.getPreset(conflict.id).name;
        const loadTheirs = await confirmAction(
          'Changed in Another Tab',
          `"${name}" was edited in another tab. Load that version, or keep the one in this tab? Keeping yours replaces theirs.`,
          { confirm: 'Load theirs', cancel: 'Keep mine', dismissable: false },
        );
        resolvingConflict = false;
        if (loadTheirs) {
          history.applyPreset(templateSystem.adoptRemote(conflict));
        } else {
          templateSystem.keepMine();
          sync();
        }
      } else if (needsWrite) {
        library.save();
      }
    }
  };
}

/**
 * A step of the history with what another tab did to the presets.
 * @param {import('./page-history.js').PageStep} step
 * @param {Map<string, import('./presets.js').Preset | null>} changes see TemplateSystem.mergeRemote
 * @returns {import('./page-history.js').PageStep | null} null when the preset it had open is gone
 */
function withChanges(step, changes) {
  if (changes.get(step.selectedPresetId) === null) return null;
  const presets = new Map(step.customPresets.map(preset => [preset.id, preset]));
  for (const [id, preset] of changes) {
    if (preset) presets.set(id, preset);
    else presets.delete(id);
  }
  return { ...step, customPresets: [...presets.values()] };
}
