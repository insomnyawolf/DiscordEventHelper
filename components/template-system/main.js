import Component from '../component.js';
import { getAllPresets } from '../../js/presets.js';

export default class TemplateSystem extends Component {
  #customPresets = [];
  #hiddenIds = [];

  ComponentReady() {
    const dr = this.DataRef;
    this.select = dr.select;
    this.textarea = dr.textarea;
    this.chipsContainer = dr.chipsContainer;
    this.embedToggle = dr.embedToggle;
    this.embedPanel = dr.embedPanel;
    this.embedTitleInput = dr.embedTitleInput;
    this.embedColorInput = dr.embedColorInput;
    this.embedColorHex = dr.embedColorHex;

    this.saveBtn = dr.saveBtn;
    this.updateBtn = dr.updateBtn;
    this.exportBtn = dr.exportBtn;
    this.importBtn = dr.importBtn;
    this.renameBtn = dr.renameBtn;
    this.deleteBtn = dr.deleteBtn;

    this.select.addEventListener('change', () => {
      const preset = getAllPresets(this.#customPresets, this.#hiddenIds).find(p => p.id === this.select.value);
      if (preset) {
        this.#updateCustomButtons(preset.id);
        this.dispatchEvent(new CustomEvent('preset-select', { detail: { preset }, bubbles: true }));
      }
    });

    const emitChange = () => this.#emitChange();
    this.textarea.addEventListener('input', emitChange);
    this.embedTitleInput.addEventListener('input', emitChange);
    this.embedToggle.addEventListener('change', () => {
      this.embedPanel.classList.toggle('hidden', !this.embedToggle.checked);
      emitChange();
    });
    this.embedColorInput.addEventListener('input', () => {
      this.embedColorHex.textContent = this.embedColorInput.value.toUpperCase();
      emitChange();
    });

    this.saveBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('save-preset-request', { bubbles: true }));
    });
    this.updateBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('update-preset-request', { detail: { id: this.select.value }, bubbles: true }));
    });
    this.renameBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('rename-preset-request', { detail: { id: this.select.value }, bubbles: true }));
    });
    this.deleteBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('delete-preset-request', { detail: { id: this.select.value }, bubbles: true }));
    });
    this.exportBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('export-presets-request', { bubbles: true }));
    });
    this.importBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('import-presets-request', { bubbles: true }));
    });
  }

  get state() {
    return {
      selectedPresetId: this.select?.value || '',
      template: this.textarea?.value || '',
      embedMode: Boolean(this.embedToggle?.checked),
      embedTitle: this.embedTitleInput?.value || '',
      embedColor: this.embedColorInput?.value || '#5865f2',
    };
  }

  setPresets(customPresets, selectedId, hiddenIds) {
    this.#customPresets = customPresets || [];
    this.#hiddenIds = hiddenIds || [];
    const all = getAllPresets(this.#customPresets, this.#hiddenIds);
    this.select.replaceChildren(...all.map(p => new Option(p.name, p.id)));
    if (selectedId && all.some(p => p.id === selectedId)) {
      this.select.value = selectedId;
    }
    this.#updateCustomButtons(this.select.value);
  }

  applyData({ template, embedMode, embedTitle, embedColor }) {
    this.textarea.value = template || '';
    this.embedToggle.checked = Boolean(embedMode);
    this.embedPanel.classList.toggle('hidden', !embedMode);
    this.embedTitleInput.value = embedTitle || '';
    const color = embedColor || '#5865f2';
    this.embedColorInput.value = color;
    this.embedColorHex.textContent = color.toUpperCase();
  }

  updateChips(slots) {
    const label = this.chipsContainer.querySelector('.hint');
    this.chipsContainer.replaceChildren(...(label ? [label] : []));

    for (const slot of (slots || [])) {
      const tag = slot.label || slot.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `{${tag}}`;
      btn.title = tag;
      btn.style.cssText = 'padding: 2px 8px; font-size: 11px; border-radius: 4px; background: var(--discord-elevated); color: var(--discord-text); border: 1px solid var(--discord-border);';
      btn.addEventListener('click', () => this.#insertAtCursor(`{${tag}}`));
      this.chipsContainer.appendChild(btn);
    }
  }

  renameTag(oldId, newId) {
    const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`\\{${escaped}(:[a-zA-Z])?\\}`, 'g');
    this.textarea.value = this.textarea.value.replace(pattern, (_, style) => `{${newId}${style || ''}}`);
  }

  #insertAtCursor(text) {
    const start = this.textarea.selectionStart ?? this.textarea.value.length;
    const end = this.textarea.selectionEnd ?? this.textarea.value.length;
    this.textarea.setRangeText(text, start, end, 'end');
    this.textarea.focus();
    this.#emitChange();
  }

  #updateCustomButtons(selectedId) {
    const isCustom = this.#customPresets.some(p => p.id === selectedId);
    this.updateBtn.classList.toggle('hidden', !isCustom);
    this.renameBtn.classList.toggle('hidden', !isCustom);
    this.deleteBtn.classList.toggle('hidden', !selectedId);
  }

  #emitChange() {
    this.dispatchEvent(new CustomEvent('template-change', {
      detail: this.state,
      bubbles: true
    }));
  }
}
