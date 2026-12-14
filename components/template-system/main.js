import Component from '../component.js';
import { resolveSelection, toShareable, parseLinks } from '../../js/presets.js';
import { renameSlotTag } from '../../js/webhook.js';

const DEFAULT_COLOR = '#5865f2';
const WIDE_LAYOUT = window.matchMedia('(min-width: 1024px)');
const AUTO_SIZES_ITSELF = CSS.supports('field-sizing', 'content');

// Owns the whole preset library (custom presets, hidden built-ins, selection) and the template editor.
export default class TemplateSystem extends Component {
  #custom = [];
  #hidden = [];
  #all = [];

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
    this.updateBtn = dr.updateBtn;
    this.renameBtn = dr.renameBtn;
    this.restoreBuiltInsBtn = dr.restoreBuiltInsBtn;

    // Slots announce `insert-tag`; the editor decides where it goes.
    document.addEventListener('insert-tag', (e) => this.#insertAtCursor(`{${e.detail.tag}}`));

    this.select.addEventListener('change', () => {
      const preset = this.getPreset(this.select.value);
      if (!preset) return;
      this.#updateButtons();
      this.dispatchEvent(new CustomEvent('preset-select', { detail: { preset }, bubbles: true }));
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
      saveBtn: 'save-preset-request',
      updateBtn: 'update-preset-request',
      renameBtn: 'rename-preset-request',
      deleteBtn: 'delete-preset-request',
      exportBtn: 'export-presets-request',
      importBtn: 'import-presets-request',
      restoreBuiltInsBtn: 'restore-builtins-request',
      copyLinkBtn: 'copy-edit-link',
    };
    for (const [ref, type] of Object.entries(requests)) {
      dr[ref].addEventListener('click', () => {
        this.dispatchEvent(new CustomEvent(type, { detail: { id: this.select.value }, bubbles: true }));
      });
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

  /** What main.js persists alongside the editor state. */
  get persistable() {
    return {
      selectedPresetId: this.select.value,
      customPresets: this.#custom,
      hiddenPresetIds: this.#hidden,
    };
  }

  getPreset(id) {
    return this.#all.find(p => p.id === id);
  }

  isCustom(id) {
    return this.#custom.some(p => p.id === id);
  }

  /** Loads the library once at startup; returns the preset that ended up selected. */
  loadPresets(saved) {
    this.#custom = saved?.customPresets || [];
    this.#hidden = saved?.hiddenPresetIds || [];
    return this.#render(saved?.selectedPresetId);
  }

  savePreset(name, data) {
    const preset = { id: 'custom-' + Date.now(), name, ...toShareable(data) };
    this.#custom = [...this.#custom, preset];
    return this.#render(preset.id);
  }

  updatePreset(id, data) {
    if (!this.isCustom(id)) return null;
    this.#custom = this.#custom.map(p => (p.id === id ? { ...p, ...toShareable(data) } : p));
    return this.#render(id);
  }

  renamePreset(id, name) {
    this.#custom = this.#custom.map(p => (p.id === id ? { ...p, name } : p));
    return this.#render(id);
  }

  /** Deletes a custom preset or hides a built-in; returns the preset to show next. */
  deletePreset(id) {
    if (this.isCustom(id)) this.#custom = this.#custom.filter(p => p.id !== id);
    else this.#hidden = [...this.#hidden, id];
    return this.#render();
  }

  restoreBuiltIns() {
    this.#hidden = [];
    return this.#render(this.select.value);
  }

  /**
   * Upserts presets by name: a custom preset with the same name (case-insensitive) is
   * updated in place, anything else is added as new (ids re-issued on collision).
   */
  #merge(list) {
    const key = (name) => name.trim().toLowerCase();
    const custom = [...this.#custom];
    const taken = new Set(this.#all.map(p => p.id));
    let added = 0;
    let updated = 0;
    let last = null;

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || typeof item.template !== 'string') continue;
      const index = custom.findIndex(p => key(p.name) === key(item.name));
      if (index !== -1) {
        last = custom[index] = { ...item, id: custom[index].id, name: custom[index].name };
        updated++;
        continue;
      }
      const id = item.id && !taken.has(item.id) ? item.id : `custom-${Date.now()}-${added}`;
      taken.add(id);
      last = { ...item, id };
      custom.push(last);
      added++;
    }

    this.#custom = custom;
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
    const blob = new Blob([JSON.stringify(this.#custom, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'discord-event-presets.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---- internals ----------------------------------------------------------

  #render(wantedId) {
    const { preset, all, hidden } = resolveSelection(this.#custom, this.#hidden, wantedId);
    this.#hidden = hidden;
    this.#all = all;
    this.select.replaceChildren(...all.map(p => new Option(p.name, p.id)));
    if (preset) this.select.value = preset.id;
    this.restoreBuiltInsBtn.classList.toggle('hidden', hidden.length === 0);
    this.#updateButtons();
    return preset;
  }

  #updateButtons() {
    const hide = !this.isCustom(this.select.value);
    this.updateBtn.classList.toggle('hidden', hide);
    this.renameBtn.classList.toggle('hidden', hide);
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
    this.dispatchEvent(new CustomEvent('template-change', {
      detail: this.state,
      bubbles: true
    }));
  }
}
