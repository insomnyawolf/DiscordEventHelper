import { STORAGE_STATE_KEY } from './storage.js';
import { confirmAction } from './confirm.js';
import { showToast } from './ui.js';

/**
 * Calls handler(value) when another tab changes localStorage[key]. `value` is the parsed new
 * value (null when the key was removed); corrupt entries are ignored.
 */
export function onRemoteChange(key, handler) {
  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    try {
      handler(e.newValue === null ? null : JSON.parse(e.newValue));
    } catch {
      // corrupt entry: ignore
    }
  });
}

/**
 * Keeps this tab's preset library in step with the other tabs' saves (merging is
 * TemplateSystem.mergeRemote). If another tab changed the preset open here, a modal blocks the
 * page until one version is chosen; saves that arrive meanwhile are merged once it is answered.
 */
export function syncLibraryAcrossTabs({ templateSystem, applyPreset, sync, persist }) {
  let resolvingConflict = false;
  let queuedRemote = null;

  const merge = async (remote) => {
    if (resolvingConflict) {
      queuedRemote = remote;
      return;
    }
    // After a modal, the newest save that arrived meanwhile is merged next.
    for (let next = remote; next; next = queuedRemote) {
      queuedRemote = null;
      const { needsWrite, selectionChanged, conflict } = templateSystem.mergeRemote(next);
      if (selectionChanged) {
        applyPreset(templateSystem.getPreset(templateSystem.select.value));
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
          applyPreset(templateSystem.adoptRemote(conflict));
        } else {
          templateSystem.keepMine();
          sync();
        }
      } else if (needsWrite) {
        persist();
      }
    }
  };

  onRemoteChange(STORAGE_STATE_KEY, (remote) => remote && merge(remote));
}
