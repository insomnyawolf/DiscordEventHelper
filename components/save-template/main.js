import Modal from '../modal.js';

export default class SaveTemplateModal extends Modal {
  ComponentReady() {
    super.ComponentReady();
    const dr = this.DataRef;
    dr.cancelBtn.addEventListener('click', () => this.dismiss());
    dr.confirmBtn.addEventListener('click', () => this.#submit());
    dr.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.#submit();
      else if (e.key === 'Escape') this.dismiss();
    });
  }

  /**
   * @param {string} [initialName]
   * @param {{ title?: string, hint?: string, confirm?: string }} [text] wording for what the name is for
   * @returns {Promise<string | null>} the trimmed name, or null when cancelled
   */
  open(initialName = '', { title = 'Preset Name', hint = '', confirm = 'Save' } = {}) {
    return this.ask(() => {
      const dr = this.DataRef;
      dr.title.textContent = title;
      dr.hint.textContent = hint;
      dr.hint.hidden = !hint;
      dr.confirmBtn.textContent = confirm;
      dr.input.value = initialName;
      setTimeout(() => dr.input.focus(), 0);
    });
  }

  #submit() {
    const name = this.DataRef.input.value.trim();
    if (name) this.close(name);
  }
}
