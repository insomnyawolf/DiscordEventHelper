import { createHistory } from './history.js';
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
 * @param {PageStep['attachments'][number]} a
 * @param {PageStep['attachments'][number]} b
 * @returns {boolean}
 */
function sameAttachment(a, b) {
  return a.file === b.file && a.spoiler === b.spoiler;
}

/**
 * @param {PageStep} a
 * @param {PageStep} b
 * @returns {boolean} whether two steps hold the same
 */
function sameStep(a, b) {
  return a.selectedPresetId === b.selectedPresetId
    && sameList(a.customPresets, b.customPresets, samePreset)
    && sameList(a.files, b.files, Object.is)
    && sameList(a.attachments, b.attachments, sameAttachment)
    && sameJSON(a.webhooks, b.webhooks);
}

/**
 * The undo history of the whole page: edits of the open preset, which preset is open, the list of presets and the
 * webhooks. It also decides when they are saved: with each step.
 * @param {object} deps
 * @param {import('./preset-library.js').PresetLibrary} deps.library
 * @param {HTMLElement & Record<string, any>} deps.presetEditor
 * @param {HTMLElement & Record<string, any>} deps.webhookInput
 * @param {(can: { undo: boolean, redo: boolean }) => void} deps.showHistory shows what there is to undo and redo
 * @param {() => void} deps.sync refreshes everything from the editor
 * @param {() => void} deps.onSettled an edit is over: time to save
 */
export function setupPageHistory({ library, presetEditor, webhookInput, showHistory, sync, onSettled }) {
  // What was said about the last step goes away at the next one: its Undo button would undo that one instead.
  let dismissToasts = [];
  const history = createHistory({
    same: sameStep,
    load,
    // A send reports back on the webhooks it went to: they stay until it is over.
    isHeld: () => webhookInput.Busy || Boolean(document.querySelector('slot-timeline .dragging')),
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
  document.addEventListener('undo-offer', (event) => offerUndo(event.detail.message));
  document.addEventListener('webhook-edit', record);
  document.addEventListener('webhooks-remote', () => {
    const webhooks = webhookInput.items;
    history.rebase(step => ({ ...step, webhooks }));
  });

  // Where the edit being handled is typed (or dragged): those come in many small changes.
  let typedIn = null;
  function isTyped(event) {
    if (event.type === 'timeline-move') return true;
    return event.isTrusted && !event.target.matches('select, [type="checkbox"]');
  }
  for (const type of ['input', 'timeline-move']) {
    window.addEventListener(type, (event) => {
      typedIn = isTyped(event) ? event.target : null;
    }, { capture: true });
    window.addEventListener(type, () => { typedIn = null; });
  }

  /** @returns {PageStep} */
  function capture() {
    const { embeds, attachments } = presetEditor.state;
    return {
      ...library.persistable,
      files: embeds.map(embed => embed.file),
      attachments,
      webhooks: webhookInput.items,
    };
  }

  /**
   * The files a preset had when it was last open here. An embed that has changed since (in another tab, from a
   * backup) may be another one, so it comes without its picture.
   * @param {import('./presets.js').Preset} preset
   * @returns {Pick<PageStep, 'files' | 'attachments'>}
   */
  function filesOf(preset) {
    const { id } = preset;
    const step = history.findLast(({ selectedPresetId }) => selectedPresetId === id);
    const oldEmbeds = step?.customPresets.find(known => known.id === id).embeds ?? [];
    const { embeds } = normalizePreset(preset);
    return {
      files: embeds.map((embed, index) => (sameJSON(embed, oldEmbeds[index]) ? step.files[index] : null)),
      attachments: step?.attachments ?? [],
    };
  }

  /** @param {PageStep} step */
  function load(step) {
    const before = capture();
    library.restoreLibrary(step);
    const preset = library.selectedPreset;
    const state = withFiles(preset, step);
    if (preset.id === before.selectedPresetId) presetEditor.restore(state);
    else presetEditor.applyData(state);
    webhookInput.restore(step.webhooks);
    sync();
    dismissToasts = describe(before, step).map(note => showToast(note));
  }

  /** Takes note of an edit, once the library and the webhooks have it. */
  function record() {
    history.record(capture(), typedIn);
  }

  /** After any change to the library: loads its open preset, with the files it had when it was last open. */
  function openPreset() {
    const preset = library.selectedPreset;
    presetEditor.applyData(withFiles(preset, filesOf(preset)));
    sync();
  }

  /**
   * Says what was just done (and recorded), with a button to undo it.
   * @param {string} message
   */
  function offerUndo(message) {
    dismissToasts = [showToast(message, false, { label: 'Undo', onClick: history.undo })];
  }

  return { record, rebase: history.rebase, openPreset, offerUndo };
}

/**
 * A preset's content as the editor's state, which has the files too.
 * @param {import('./presets.js').Preset} preset
 * @param {Pick<PageStep, 'files' | 'attachments'>} uploads
 */
function withFiles(preset, { files, attachments }) {
  const content = normalizePreset(preset);
  const embeds = content.embeds.map((embed, index) => ({ ...embed, file: files[index] }));
  return { ...content, embeds, attachments };
}

/**
 * What an undo or redo did out of sight, in words: to the list of presets or the webhooks, or taking the user to
 * another preset.
 * @param {PageStep} before
 * @param {PageStep} after
 * @returns {string[]}
 */
function describe(before, after) {
  const notes = after.selectedPresetId === before.selectedPresetId
    ? describePresets(before.customPresets, after.customPresets)
    : [`Now in "${namesById(after.customPresets).get(after.selectedPresetId)}"`];
  if (!sameJSON(before.webhooks, after.webhooks)) notes.push('Your webhooks changed');
  return notes;
}

/**
 * @param {import('./presets.js').Preset[]} before
 * @param {import('./presets.js').Preset[]} after
 * @returns {string[]} which presets are back, renamed or gone
 */
function describePresets(before, after) {
  const notes = [];
  const oldNames = namesById(before);
  const newNames = namesById(after);
  for (const [id, name] of newNames) {
    const oldName = oldNames.get(id);
    if (oldName === undefined) notes.push(`"${name}" is back`);
    else if (oldName !== name) notes.push(`"${oldName}" is "${name}" again`);
  }
  for (const [id, name] of oldNames) {
    if (!newNames.has(id)) notes.push(`"${name}" is gone again`);
  }
  return notes;
}

/**
 * @param {import('./presets.js').Preset[]} presets
 * @returns {Map<string, string>}
 */
function namesById(presets) {
  return new Map(presets.map(preset => [preset.id, preset.name]));
}

// Text fields that are not part of the history: they keep the browser's own undo. An empty search has nothing to undo,
// and it is where the focus is right after deleting or renaming a preset.
const OTHER_FIELDS = 'dialog *, .search-menu input:not(:placeholder-shown), .settings-menu [type="number"]';

/**
 * Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z (Cmd on a Mac), and the browser's own Undo and Redo menu entries, for the whole page.
 * @param {{ undo: () => void, redo: () => void }} history
 */
function setupHistoryKeys({ undo, redo }) {
  /**
   * @param {Event} event
   * @param {(() => void) | undefined} action
   */
  function run(event, action) {
    if (!action) return;
    const isOtherField = event.target.matches?.(OTHER_FIELDS);
    if (isOtherField || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    action();
  }

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key === 'z') run(event, event.shiftKey ? redo : undo);
    else if (key === 'y' && event.ctrlKey) run(event, redo);
  });
  document.addEventListener('beforeinput', (event) => {
    const actions = { historyUndo: undo, historyRedo: redo };
    run(event, actions[event.inputType]);
  });
}
