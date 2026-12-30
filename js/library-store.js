import { confirmAction } from './confirm.js';
import { STORAGE_STATE_KEY, createStore, sameList } from './storage.js';
import { showToast } from './ui.js';

/**
 * Where the preset library is saved, in step with the other tabs' saves (merging is PresetLibrary.mergeRemote). If
 * another tab changed the preset open here, a modal blocks the page until one version is chosen; saves that arrive
 * meanwhile are merged once it is answered.
 * @param {object} deps
 * @param {import('./preset-library.js').PresetLibrary} deps.library
 * @param {ReturnType<typeof import('./page-history.js').setupPageHistory>} deps.history
 * @returns {ReturnType<typeof createStore>}
 */
export function createLibraryStore({ library, history }) {
  let isResolvingConflict = false;
  let queuedRemote = null;

  const store = createStore(STORAGE_STATE_KEY, {
    read: () => ({ ...library.persistable, savedAt: Date.now() }),
    accept: value => (Array.isArray(value?.customPresets) ? value : undefined),
    // `savedAt` is when, not what: it alone changing is nothing to write.
    same: (a, b) => a.selectedPresetId === b?.selectedPresetId
      && sameList(a.customPresets, b.customPresets),
    onRemote: merge,
  });

  async function merge(remote) {
    if (isResolvingConflict) {
      queuedRemote = remote;
      return;
    }
    // After a modal, the newest save that arrived meanwhile is merged next.
    for (let next = remote; next; next = queuedRemote) {
      queuedRemote = null;
      const { needsWrite, hasSelectionChanged, conflict, changes } = library.mergeRemote(next);
      if (changes.size) history.rebase(step => withChanges(step, changes));
      if (hasSelectionChanged) {
        history.openPreset();
        showToast('The preset you had open was deleted in another tab');
      } else if (conflict) {
        isResolvingConflict = true;
        await resolveConflict(conflict);
        isResolvingConflict = false;
        history.openPreset();
      } else if (needsWrite) {
        store.save();
      }
    }
  }

  /**
   * Asks which version of the open preset to keep, and takes it.
   * @param {import('./presets.js').Preset} theirs the other tab's version
   */
  async function resolveConflict(theirs) {
    const { name } = library.getPreset(theirs.id);
    const shouldLoadTheirs = await confirmAction(
      'Changed in Another Tab',
      `"${name}" was edited in another tab. Load that version, or keep the one in this tab? `
        + 'Keeping yours replaces theirs.',
      { confirm: 'Load theirs', cancel: 'Keep mine', dismissable: false },
    );
    if (shouldLoadTheirs) library.adoptRemote(theirs);
    else library.keepMine();
  }

  return store;
}

/**
 * A step of the history with what another tab did to the presets.
 * @param {import('./page-history.js').PageStep} step
 * @param {Map<string, import('./presets.js').Preset | null>} changes see PresetLibrary.mergeRemote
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
