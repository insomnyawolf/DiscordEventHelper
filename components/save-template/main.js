import Modal from '../modal.js';

export default class SaveTemplateModal extends Modal {
  #resolver = null;

  ComponentReady() {
    const dr = this.DataRef;
    super.ComponentReady();

    dr.cancelBtn.addEventListener('click', () => this.#close(null));
    dr.confirmBtn.addEventListener('click', () => {
      const name = dr.input.value.trim();
      if (name) this.#close(name);
    });
    dr.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const name = dr.input.value.trim();
        if (name) this.#close(name);
      } else if (e.key === 'Escape') {
        this.#close(null);
      }
    });
  }

  onBackdrop() {
    this.#close(null);
  }

  /**
   * @param {string} [initialName]
   * @param {{ title?: string, hint?: string, confirm?: string }} [text] wording for what the name is for
   * @returns {Promise<string | null>}
   */
  open(initialName = '', { title = 'Preset Name', hint = '', confirm = 'Save' } = {}) {
    const dr = this.DataRef;
    dr.title.textContent = title;
    dr.hint.textContent = hint;
    dr.hint.hidden = !hint;
    dr.confirmBtn.textContent = confirm;
    dr.input.value = initialName;
    this.show();
    setTimeout(() => dr.input.focus(), 0);
    return new Promise((resolve) => {
      this.#resolver = resolve;
    });
  }

  #close(result) {
    this.hide();
    if (this.#resolver) {
      this.#resolver(result);
      this.#resolver = null;
    }
  }
}
