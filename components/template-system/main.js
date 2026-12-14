import Component from '../component.js';
import { toShareable, parseLinks, cloneSlots, blankPreset, newPresetId, contentKey } from '../../js/presets.js';
import { renameSlotTag } from '../../js/webhook.js';

const DEFAULT_COLOR = '#5865f2';
const WIDE_LAYOUT = window.matchMedia('(min-width: 1024px)');
const AUTO_SIZES_ITSELF = CSS.supports('field-sizing', 'content');

// Owns the preset library and the template editor. Every preset is the user's own, and edits
// are saved straight into the selected one (see `commit`). Examples live in the nav bar.
export default class TemplateSystem extends Component {
  #presets = [];
  #statusTimer = 0;
  #conflict = null; // the other tab's version of the open preset, while the banner is up

  ComponentReady() {
    const dr = this.DataRef;
    this.select = dr.select;
    this.textarea = dr.textarea;
    this.embedToggle = dr.embedToggle;
    this.embedPanel = dr.embedPanel;
    this.embedTitleInput = dr.embedTitleInput;
    this.embedColorInput = dr.embedColorInput;
    this.embedColorHex = dr.embedColorHex;
    this.embedLinksInput = dr.embedLinksInput;
    this.saveStatus = dr.saveStatus;
    this.conflictBanner = dr.conflictBanner;
    dr.loadTheirsBtn.addEventListener('click', () => this.#loadTheirs());
    dr.keepMineBtn.addEventListener('click', () => this.#keepMine());

    // Slots announce `insert-tag`; the editor decides where it goes.
    document.addEventListener('insert-tag', (e) => this.#insertAtCursor(`{${e.detail.tag}}`));

    this.select.addEventListener('change', () => {
      const preset = this.getPreset(this.select.value);
      if (preset) this.Emit('preset-select', { preset });
    });

    const emitChange = () => this.#emitChange();
    for (const input of [this.textarea, this.embedTitleInput, this.embedLinksInput]) {
      input.addEventListener('input', emitChange);
    }
    this.textarea.addEventListener('input', () => this.#fitEditor());
    WIDE_LAYOUT.addEventListener('change', () => this.#fitEditor());
    this.embedToggle.addEventListener('change', () => {
      this.#syncEmbedFields();
      emitChange();
    });
    this.#syncEmbedFields();
    this.embedColorInput.addEventListener('input', () => {
      this.embedColorHex.textContent = this.embedColorInput.value.toUpperCase();
      emitChange();
    });

    // Buttons that only ask main.js to do something (it owns modals, toasts and files).
    const requests = {
      newBtn: 'new-preset-request',
      duplicateBtn: 'duplicate-preset-request',
      renameBtn: 'rename-preset-request',
      deleteBtn: 'delete-preset-request',
    };
    for (const [ref, type] of Object.entries(requests)) {
      dr[ref].addEventListener('click', () => this.Emit(type, { id: this.select.value }));
    }
  }

  // ---- editor state -------------------------------------------------------

  get state() {
    return {
      template: this.textarea?.value || '',
      embedMode: Boolean(this.embedToggle?.checked),
      embedTitle: this.embedTitleInput?.value || '',
      embedColor: this.embedColorInput?.value || DEFAULT_COLOR,
      embedLinks: parseLinks(this.embedLinksInput?.value),
    };
  }

  applyData({ template, embedMode, embedTitle, embedColor, embedLinks }) {
    this.textarea.value = template || '';
    this.#fitEditor();
    this.embedToggle.checked = Boolean(embedMode);
    this.#syncEmbedFields();
    this.embedTitleInput.value = embedTitle || '';
    const color = embedColor || DEFAULT_COLOR;
    this.embedColorInput.value = color;
    this.embedColorHex.textContent = color.toUpperCase();
    this.embedLinksInput.value = (embedLinks || []).join('\n');
  }

  renameTag(oldId, newId) {
    if (oldId === newId) return;
    this.textarea.value = renameSlotTag(this.textarea.value, oldId, newId);
  }

  // ---- preset library -----------------------------------------------------

  /** What main.js persists. */
  get persistable() {
    return {
      selectedPresetId: this.select.value,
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

  /** Auto-save: writes the editor's content into the selected preset (stamped only if it really changed). */
  commit(data) {
    const id = this.select.value;
    const key = contentKey(data);
    this.#presets = this.#presets.map(p => (
      p.id !== id || contentKey(p) === key ? p : { ...p, ...toShareable(data), updatedAt: Date.now() }
    ));
  }

  /** Adds a preset built from `data` (an example, the current editor, nothing = blank) and selects it. */
  createPreset(name, data = blankPreset()) {
    const preset = {
      ...toShareable(data),
      embedLinks: data.embedLinks || [],
      slots: cloneSlots(data.slots),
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
    clearTimeout(this.#statusTimer);
    this.saveStatus.dataset.state = state;
    this.saveStatus.textContent = state === 'saving' ? 'Saving…' : '✓ Saved';
    if (state === 'saved') {
      this.#statusTimer = setTimeout(() => {
        this.saveStatus.dataset.state = '';
        this.saveStatus.textContent = '';
      }, 2500);
    }
  }

  /**
   * Upserts presets by name: a preset with the same name (case-insensitive) is
   * updated in place, anything else is added as new (ids re-issued on collision).
   */
  #merge(list) {
    const key = (name) => name.trim().toLowerCase();
    const custom = [...this.#presets];
    const taken = new Set(custom.map(p => p.id));
    let added = 0;
    let updated = 0;
    let last = null;

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || typeof item.template !== 'string') continue;
      const index = custom.findIndex(p => key(p.name) === key(item.name));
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
    this.#render(this.select.value);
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
    const preset = this.#presets.find(p => p.id === wantedId) ?? this.#presets[0];
    this.select.replaceChildren(...this.#presets.map(p => new Option(p.name, p.id)));
    this.select.value = preset.id;
    if (this.#conflict && this.#conflict.id !== preset.id) this.#clearConflict();
    return preset;
  }

  // ---- other tabs ---------------------------------------------------------

  /**
   * Merges the library another tab just saved into this one, preset by preset (newer `updatedAt`
   * wins). The preset open here is never replaced silently: if the other tab changed it, a banner
   * asks. Returns { needsWrite, selectionChanged } for the caller to act on.
   */
  mergeRemote({ customPresets, savedAt = 0 }) {
    if (!Array.isArray(customPresets)) return { needsWrite: false, selectionChanged: false };
    const selectedId = this.select.value;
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
    const selectionChanged = this.select.value !== selectedId;
    if (conflict && !selectionChanged) this.#showConflict(conflict);
    return { needsWrite, selectionChanged };
  }

  #showConflict(theirs) {
    this.#conflict = theirs;
    this.DataRef.conflictText.textContent =
      `"${this.getPreset(theirs.id).name}" was changed in another tab. Keeping yours replaces theirs.`;
    this.conflictBanner.hidden = false;
  }

  #clearConflict() {
    this.#conflict = null;
    this.conflictBanner.hidden = true;
  }

  #loadTheirs() {
    const theirs = this.#conflict;
    if (!theirs) return;
    this.#clearConflict();
    this.#presets = this.#presets.map(p => (p.id === theirs.id ? theirs : p));
    this.#render(theirs.id);
    this.Emit('preset-select', { preset: theirs });
  }

  #keepMine() {
    this.#clearConflict();
    const id = this.select.value;
    this.#presets = this.#presets.map(p => (p.id === id ? { ...p, updatedAt: Date.now() } : p));
    this.Emit('template-change', this.state); // main.js persists, which publishes ours as the newest
  }

  // Names stay unique (case-insensitive) because imports and edit links match presets by name.
  #uniqueName(name, exceptId) {
    const taken = new Set(this.#presets.filter(p => p.id !== exceptId).map(p => p.name.trim().toLowerCase()));
    const base = name.trim() || 'Untitled';
    let candidate = base;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base} (${n})`;
    return candidate;
  }

  // Title and color are always visible (so the layout never jumps); they only apply to embeds.
  #syncEmbedFields() {
    const on = this.embedToggle.checked;
    this.embedTitleInput.disabled = !on;
    this.embedColorInput.disabled = !on;
    this.embedPanel.classList.toggle('is-off', !on);
  }

  // Narrow layout only: size the editor to its content (browsers without `field-sizing` need this).
  // On the wide layout the editor fills the column, so any inline height is cleared.
  #fitEditor() {
    if (AUTO_SIZES_ITSELF && !WIDE_LAYOUT.matches) return;
    this.textarea.style.height = 'auto';
    if (!WIDE_LAYOUT.matches) this.textarea.style.height = `${this.textarea.scrollHeight}px`;
  }

  #insertAtCursor(text) {
    const start = this.textarea.selectionStart ?? this.textarea.value.length;
    const end = this.textarea.selectionEnd ?? this.textarea.value.length;
    this.textarea.setRangeText(text, start, end, 'end');
    this.textarea.focus();
    this.#emitChange();
  }

  #emitChange() {
    this.Emit('template-change', this.state);
  }
}
