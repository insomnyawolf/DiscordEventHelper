import Component from '../component.js';
import { blankPreset, newPresetId, contentKey, normalizePreset } from '../../js/presets.js';
import { uniqueName } from '../../js/util.js';
import { renameSlotTag } from '../../js/tags.js';
import { DEFAULT_COLOR } from '../../js/defaults.js';
import { LIMITS, UPLOAD_LIMIT } from '../../js/webhook.js';
import { showToast } from '../../js/ui.js';

/**
 * What preset names are compared by: case-insensitive, surrounding spaces ignored.
 * @param {string} name
 * @returns {string}
 */
function nameKey(name) {
  return name.trim().toLowerCase();
}

// Owns the preset library and the template editor. Every preset is the user's own, and edits
// are saved straight into the selected one (see `commit`). Examples live in the nav bar.
export default class TemplateSystem extends Component {
  /** @type {import('../../js/presets.js').Preset[]} the library; replaced (never changed in place) on every edit */
  #presets = [];
  /** @type {number} clears the "✓ Saved" status after a moment */
  #statusTimer = 0;
  /** @type {File | null} a picture picked for the embed: kept in memory only, never saved, shared or linked */
  #embedFile = null;

  ComponentReady() {
    const dr = this.DataRef;

    // Slots announce `insert-tag`: it goes into the text box that was last used (the message, unless the embed's is open and was).
    let lastEditor = dr.editor;
    for (const editor of [dr.editor, dr.embedEditor]) editor.addEventListener('focusin', () => { lastEditor = editor; });
    document.addEventListener('insert-tag', (e) => {
      const target = lastEditor === dr.embedEditor && dr.embedToggle.checked ? dr.embedEditor : dr.editor;
      target.insertAtCursor(`{${e.detail.tag}}`);
    });

    dr.select.addEventListener('change', () => this.Emit('preset-select', { preset: this.selectedPreset }));

    const emitChange = () => this.Emit('template-change');
    for (const input of [dr.editor, dr.embedTitleInput, dr.embedUrlInput, dr.embedEditor, dr.embedImageInput]) {
      input.addEventListener('input', emitChange);
    }
    dr.embedToggle.addEventListener('change', () => {
      this.#syncEmbedFields();
      emitChange();
    });
    this.#syncEmbedFields();
    dr.embedFileBtn.addEventListener('click', () => dr.embedFileInput.click());
    dr.embedFileInput.addEventListener('change', () => {
      const file = dr.embedFileInput.files?.[0];
      dr.embedFileInput.value = ''; // picking the same file again still counts as a change
      if (!file) return;
      if (!file.type.startsWith('image/')) return showToast('That file is not a picture.', true);
      if (file.size > UPLOAD_LIMIT) return showToast(`The picture is too big: webhooks take up to ${UPLOAD_LIMIT / 1024 / 1024} MB.`, true);
      this.#setEmbedFile(file);
      emitChange();
    });
    dr.embedFileClear.addEventListener('click', () => {
      this.#setEmbedFile(null);
      emitChange();
    });
    dr.embedColorInput.addEventListener('input', () => {
      dr.embedColorHex.textContent = dr.embedColorInput.value.toUpperCase();
      emitChange();
    });

    // Buttons that only ask js/preset-actions.js to do something (it owns modals, toasts and files).
    const requests = {
      newBtn: 'new-preset-request',
      duplicateBtn: 'duplicate-preset-request',
      renameBtn: 'rename-preset-request',
      deleteBtn: 'delete-preset-request',
    };
    for (const [ref, type] of Object.entries(requests)) {
      dr[ref].addEventListener('click', () => this.Emit(type, { id: this.selectedId }));
    }
  }

  get selectedId() {
    return this.DataRef.select.value;
  }

  get selectedPreset() {
    return this.getPreset(this.selectedId);
  }

  // ---- editor state -------------------------------------------------------

  get state() {
    const dr = this.DataRef;
    return {
      template: dr.editor.value,
      embedMode: dr.embedToggle.checked,
      embedTitle: dr.embedTitleInput.value,
      embedUrl: dr.embedUrlInput.value.trim(),
      embedColor: dr.embedColorInput.value,
      embedDescription: dr.embedEditor.value,
      embedImage: dr.embedImageInput.value.trim(),
      embedFile: this.#embedFile,
    };
  }

  /** Shows the uploaded picture's name (or the link field again when there is none). */
  #setEmbedFile(file) {
    const dr = this.DataRef;
    this.#embedFile = file;
    dr.embedFileName.textContent = file ? file.name : '';
    dr.embedFileName.hidden = !file;
    dr.embedFileClear.hidden = !file;
    dr.embedFileNote.hidden = !file;
    dr.embedFileBtn.textContent = file ? '📎 Change' : '📎 Upload picture';
    dr.embedImageInput.disabled = Boolean(file);
  }

  applyData({ template, embedMode, embedTitle, embedUrl, embedColor, embedDescription, embedImage }) {
    const dr = this.DataRef;
    dr.editor.value = template || '';
    dr.embedToggle.checked = Boolean(embedMode);
    this.#syncEmbedFields();
    dr.embedTitleInput.value = embedTitle || '';
    dr.embedUrlInput.value = embedUrl || '';
    const color = embedColor || DEFAULT_COLOR;
    dr.embedColorInput.value = color;
    dr.embedColorHex.textContent = color.toUpperCase();
    dr.embedEditor.value = embedDescription || '';
    dr.embedImageInput.value = embedImage || '';
  }

  renameTag(oldId, newId) {
    const dr = this.DataRef;
    if (oldId === newId) return;
    for (const editor of [dr.editor, dr.embedEditor]) editor.value = renameSlotTag(editor.value, oldId, newId);
  }

  /** Shows how full the embed is: `counts` from embedCounts() of the payload that would be sent. */
  showEmbedCounts({ title, description, total }) {
    const el = this.DataRef.embedCounts;
    el.textContent = `Title ${title} / ${LIMITS.title} | Text ${description} / ${LIMITS.description} | Total ${total} / ${LIMITS.embed}`;
    el.classList.toggle('over', title > LIMITS.title || description > LIMITS.description || total > LIMITS.embed);
  }

  /** The slot labels that count as known tags in the editor; call whenever the slots change. */
  setTagLabels(labels) {
    this.DataRef.editor.Labels = labels;
    this.DataRef.embedEditor.Labels = labels;
  }

  // ---- preset library -----------------------------------------------------

  /** What main.js persists. Presets are never edited in place: any change replaces the list. */
  get persistable() {
    return {
      selectedPresetId: this.selectedId,
      customPresets: this.#presets,
    };
  }

  getPreset(id) {
    return this.#presets.find(p => p.id === id);
  }

  /** Loads the library once at startup (an empty one gets a blank preset); returns the selected preset. */
  loadPresets(saved) {
    this.#presets = saved?.customPresets?.length ? saved.customPresets : [blankPreset()];
    return this.#render(saved?.selectedPresetId);
  }

  /** Auto-save: writes the editor's content into the selected preset. Nothing changes (not even the list) unless the content did. */
  commit(data) {
    const index = this.#presets.findIndex(p => p.id === this.selectedId);
    const preset = this.#presets[index];
    const content = normalizePreset(data);
    if (contentKey(preset) === JSON.stringify(content)) return;
    this.#presets = this.#presets.with(index, { ...preset, ...content, updatedAt: Date.now() });
  }

  /** Adds a preset built from `data` (an example, the current editor, nothing = blank) and selects it. */
  createPreset(name, data = blankPreset()) {
    const preset = {
      ...normalizePreset(data),
      id: newPresetId(),
      name: this.#uniqueName(name),
      updatedAt: Date.now(),
    };
    this.#presets = [...this.#presets, preset];
    return this.#render(preset.id);
  }

  renamePreset(id, name) {
    const unique = this.#uniqueName(name, id);
    this.#presets = this.#presets.map(p => (p.id === id ? { ...p, name: unique, updatedAt: Date.now() } : p));
    return this.#render(id);
  }

  /**
   * Deletes a preset (a blank one stands in if the library would be empty).
   * Returns the preset to show next and `restore()`, which puts the deleted one back and returns it.
   */
  deletePreset(id) {
    const index = this.#presets.findIndex(p => p.id === id);
    const removed = this.#presets[index];
    const rest = this.#presets.filter(p => p.id !== id);
    const placeholder = rest.length ? null : blankPreset();
    this.#presets = placeholder ? [placeholder] : rest;
    return {
      next: this.#render(),
      restore: () => this.#restore(removed, index, placeholder?.id),
    };
  }

  #restore(preset, index, placeholderId) {
    // The stand-in blank preset goes away again, unless it has been used in the meantime.
    const list = this.#presets.filter(p => p.id !== placeholderId || p.template || p.slots.length);
    const restored = { ...preset, name: this.#uniqueName(preset.name) };
    list.splice(Math.min(index, list.length), 0, restored);
    this.#presets = list;
    return this.#render(restored.id);
  }

  /** Shows 'saving' while a write is pending and 'saved' (briefly) once it landed. */
  setSaveStatus(state) {
    const dr = this.DataRef;
    if (state === 'saving' && dr.saveStatus.dataset.state === 'saving') return; // already says so
    clearTimeout(this.#statusTimer);
    dr.saveStatus.dataset.state = state;
    dr.saveStatus.textContent = state === 'saving' ? 'Saving...' : '✓ Saved';
    if (state === 'saved') {
      this.#statusTimer = setTimeout(() => {
        dr.saveStatus.dataset.state = '';
        dr.saveStatus.textContent = '';
      }, 2500);
    }
  }

  /**
   * Upserts presets by name: a preset with the same name (case-insensitive) is
   * updated in place, anything else is added as new (ids re-issued on collision).
   */
  #merge(list) {
    const custom = [...this.#presets];
    const taken = new Set(custom.map(p => p.id));
    let added = 0;
    let updated = 0;
    let last = null;

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || typeof item.template !== 'string') continue;
      const index = custom.findIndex(p => nameKey(p.name) === nameKey(item.name));
      if (index !== -1) {
        last = custom[index] = { ...item, id: custom[index].id, name: custom[index].name, updatedAt: Date.now() };
        updated++;
        continue;
      }
      const id = item.id && !taken.has(item.id) ? item.id : newPresetId();
      taken.add(id);
      last = { ...item, id, updatedAt: Date.now() };
      custom.push(last);
      added++;
    }

    this.#presets = custom;
    return { added, updated, last };
  }

  /** Merges a backup file's presets; returns { added, updated }. */
  importPresets(list) {
    if (!Array.isArray(list)) throw new Error('Invalid format');
    const { added, updated } = this.#merge(list);
    this.#render(this.selectedId);
    return { added, updated };
  }

  /** Merges a single preset (e.g. from an edit link) and selects it; returns { preset, isNew }. */
  upsertPreset(item) {
    const { added, last } = this.#merge([item]);
    if (!last) return null;
    return { preset: this.#render(last.id), isNew: added > 0 };
  }

  exportPresets() {
    const blob = new Blob([JSON.stringify(this.#presets, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'discord-event-presets.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---- internals ----------------------------------------------------------

  #render(wantedId) {
    const { select } = this.DataRef;
    const preset = this.#presets.find(p => p.id === wantedId) ?? this.#presets[0];
    select.replaceChildren(...this.#presets.map(p => new Option(p.name, p.id)));
    select.value = preset.id;
    return preset;
  }

  // ---- other tabs ---------------------------------------------------------

  /**
   * Merges the library another tab just saved into this one, preset by preset (newer `updatedAt`
   * wins). The preset open here is never replaced silently: if the other tab changed it, its
   * version comes back as `conflict` for the caller to ask about (then `adoptRemote` or `keepMine`).
   * Returns { needsWrite, selectionChanged, conflict }.
   */
  mergeRemote({ customPresets, savedAt = 0 }) {
    if (!Array.isArray(customPresets)) return { needsWrite: false, selectionChanged: false, conflict: null };
    const selectedId = this.selectedId;
    const remote = new Map(customPresets.map(p => [p.id, p]));
    const merged = [];
    let conflict = null;
    let changed = false;
    let needsWrite = false;

    for (const local of this.#presets) {
      const theirs = remote.get(local.id);
      remote.delete(local.id);
      const mine = local.updatedAt || 0;
      if (!theirs) {
        // Missing from their library: deleted there, unless it was touched here after they saved.
        if (mine <= savedAt) {
          changed = true;
          continue;
        }
        needsWrite = true;
        merged.push(local);
      } else if ((theirs.updatedAt || 0) > mine) {
        if (local.id === selectedId && contentKey(theirs) !== contentKey(local)) {
          conflict = theirs;
          merged.push(local);
        } else {
          merged.push(theirs);
          changed = true;
        }
      } else {
        if (mine > (theirs.updatedAt || 0)) needsWrite = true;
        merged.push(local);
      }
    }
    for (const theirs of remote.values()) {
      merged.push(theirs); // created in the other tab
      changed = true;
    }

    if (changed) {
      this.#presets = merged.length ? merged : [blankPreset()];
      if (!merged.length) needsWrite = true;
      this.#render(selectedId);
    }
    const selectionChanged = this.selectedId !== selectedId;
    return { needsWrite, selectionChanged, conflict: selectionChanged ? null : conflict };
  }

  /** Takes the other tab's version of a preset (the conflict answer "load theirs"); returns it. */
  adoptRemote(theirs) {
    this.#presets = this.#presets.map(p => (p.id === theirs.id ? theirs : p));
    return this.#render(theirs.id);
  }

  /** The conflict answer "keep mine": stamps the open preset as the newest version. */
  keepMine() {
    const id = this.selectedId;
    this.#presets = this.#presets.map(p => (p.id === id ? { ...p, updatedAt: Date.now() } : p));
  }

  // Names stay unique (case-insensitive) because imports and edit links match presets by name.
  #uniqueName(name, exceptId) {
    const taken = new Set(this.#presets.filter(p => p.id !== exceptId).map(p => nameKey(p.name)));
    return uniqueName(name.trim() || 'Untitled', candidate => taken.has(nameKey(candidate)));
  }

  // The embed's fields only show while the embed is on.
  #syncEmbedFields() {
    const dr = this.DataRef;
    dr.embedPanel.hidden = !dr.embedToggle.checked;
  }

}
