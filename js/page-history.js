import { createHistory, setupHistoryKeys } from './history.js';
import { normalizePreset, samePreset } from './presets.js';
import { sameJSON, sameList } from './storage.js';
import { showToast } from './ui.js';

/**
 * What a step of the history is: everything on the page that can be undone. The presets are never changed in place,
 * so the steps share the ones that are the same. Files are in memory only, so this is also where they are kept while
 * another preset is open.
 * @typedef {object} PageStep
 * @property {import('./presets.js').Preset[]} customPresets
 * @property {string} selectedPresetId the open one
 * @property {(File | null)[]} files the uploaded picture of each of its embeds
 * @property {{ file: File, spoiler: boolean }[]} attachments the files under its message
 * @property {import('../components/webhook-input/main.js').StoredWebhook[]} webhooks
 */

/**
 * @param {PageStep} a
 * @param {PageStep} b
 * @returns {boolean} whether two steps hold the same
 */
function sameStep(a, b) {
  return a.selectedPresetId === b.selectedPresetId
    && sameList(a.customPresets, b.customPresets, samePreset)
    && sameList(a.files, b.files, Object.is)
    && sameList(a.attachments, b.attachments, (x, y) => x.file === y.file && x.spoiler === y.spoiler)
    && sameJSON(a.webhooks, b.webhooks);
}

/**
 * The undo history of the whole page: edits of the open preset, which preset is open, the list of presets and the
 * webhooks. It also decides when they are saved: with each step.
 * @param {object} deps
 * @param {HTMLElement & Record<string, any>} deps.templateSystem
 * @param {HTMLElement & Record<string, any>} deps.timestampManager
 * @param {HTMLElement & Record<string, any>} deps.webhookInput
 * @param {(can: { undo: boolean, redo: boolean }) => void} deps.showHistory shows what there is to undo and redo
 * @param {() => void} deps.sync refreshes everything from the editor
 * @param {() => void} deps.onSettled an edit is over: time to save
 */
export function setupPageHistory({ templateSystem, timestampManager, webhookInput, showHistory, sync, onSettled }) {
  // What was said about the last step goes away at the next one: its Undo button would undo that one instead.
  let dismissToasts = [];
  const history = createHistory({
    same: sameStep,
    load,
    // A send reports back on the webhooks it went to: they stay until it is over.
    held: () => webhookInput.Busy || Boolean(document.querySelector('slot-timeline .dragging')),
    onChange: (can) => {
      dismissToasts.forEach(dismiss => dismiss());
      dismissToasts = [];
      showHistory(can);
    },
    onSettled,
  });
  setupHistoryKeys(history);
  document.addEventListener('undo-request', history.undo);
  document.addEventListener('redo-request', history.redo);

  // Where the edit being handled is typed (or dragged): those come in many small changes.
  let typedIn = null;
  const isTyped = (e) => e.type === 'timeline-move' || (e.isTrusted && !e.target.matches('select, [type="checkbox"]'));
  for (const type of ['input', 'timeline-move']) {
    window.addEventListener(type, (e) => { typedIn = isTyped(e) ? e.target : null; }, { capture: true });
    window.addEventListener(type, () => { typedIn = null; });
  }

  /** @returns {PageStep} */
  function capture() {
    const { embeds, attachments } = templateSystem.state;
    return { ...templateSystem.persistable, files: embeds.map(embed => embed.file), attachments, webhooks: webhookInput.items };
  }

  /**
   * Puts a state in the editor. Silent (no change events fire while the editor is half-updated): the caller ends with
   * one `sync`.
   * @param {object} state a preset's content and its files, see `withFiles`
   * @param {'applyData' | 'restore'} how `restore` when it is the preset already open: also shows what is different
   */
  function show(state, how) {
    templateSystem[how](state);
    timestampManager[how](state);
  }

  /**
   * The files the open preset had when it was last open here. An embed that has changed since (in another tab, from a
   * backup) may be another one, so it comes without its picture.
   * @param {import('./presets.js').Preset} preset
   * @returns {Pick<PageStep, 'files' | 'attachments'>}
   */
  function filesOf(preset) {
    const id = templateSystem.selectedId;
    const step = history.findLast(({ selectedPresetId }) => selectedPresetId === id);
    const old = step?.customPresets.find(known => known.id === id).embeds ?? [];
    return {
      files: normalizePreset(preset).embeds.map((embed, i) => (sameJSON(embed, old[i]) ? step.files[i] : null)),
      attachments: step?.attachments ?? [],
    };
  }

  /** @param {PageStep} step */
  function load(step) {
    const before = capture();
    const preset = templateSystem.restoreLibrary(step);
    show(withFiles(preset, step), preset.id === before.selectedPresetId ? 'restore' : 'applyData');
    webhookInput.restore(step.webhooks);
    sync();
    dismissToasts = describe(before, step).map(note => showToast(note));
  }

  /** Loads a changed version of the editor's own state. */
  function applyState(state) {
    show(state, 'applyData');
    sync();
  }

  return {
    /** Takes note of an edit, once templateSystem and webhookInput have it. */
    record: () => history.record(capture(), typedIn),
    rebase: history.rebase,

    applyState,
    /** Loads the preset that was just selected (or a new version of it), with the files it had when it was last open. */
    applyPreset: preset => applyState(withFiles(preset, filesOf(preset))),

    /**
     * Shows a message about what was just removed, with a button to bring it back.
     * @param {string} message
     */
    offerUndo(message) {
      dismissToasts = [showToast(message, false, { label: 'Undo', onClick: history.undo })];
    },
  };
}

/**
 * A preset's content as the editor's state, which has the files too.
 * @param {import('./presets.js').Preset} preset
 * @param {Pick<PageStep, 'files' | 'attachments'>} uploads
 */
function withFiles(preset, { files, attachments }) {
  const content = normalizePreset(preset);
  return { ...content, embeds: content.embeds.map((embed, i) => ({ ...embed, file: files[i] })), attachments };
}

/**
 * What an undo or redo did out of sight, in words: to the list of presets or the webhooks, or taking the user to
 * another preset.
 * @param {PageStep} before
 * @param {PageStep} after
 * @returns {string[]}
 */
function describe(before, after) {
  const notes = [];
  const old = new Map(before.customPresets.map(preset => [preset.id, preset.name]));
  const now = new Map(after.customPresets.map(preset => [preset.id, preset.name]));
  if (after.selectedPresetId !== before.selectedPresetId) {
    notes.push(`Now in "${now.get(after.selectedPresetId)}"`);
  } else {
    for (const [id, name] of now) {
      if (!old.has(id)) notes.push(`"${name}" is back`);
      else if (old.get(id) !== name) notes.push(`"${old.get(id)}" is "${name}" again`);
    }
    for (const [id, name] of old) if (!now.has(id)) notes.push(`"${name}" is gone again`);
  }
  if (!sameJSON(before.webhooks, after.webhooks)) notes.push('Your webhooks changed');
  return notes;
}
