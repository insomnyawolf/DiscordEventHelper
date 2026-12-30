import Modal from '../modal.js';

export default class SaveTemplateModal extends Modal {
  ComponentReady() {
    super.ComponentReady();
    const refs = this.DataRef;
    refs.cancelBtn.addEventListener('click', () => this.dismiss());
    refs.confirmBtn.addEventListener('click', () => this.#submit());
    // Escape is handled by Modal.
    refs.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.#submit();
    });
  }

  /**
   * @param {string} initialName
   * @param {{ title: string, hint?: string, confirm: string }} text wording for what the name is for
   * @returns {Promise<string | null>} the trimmed name, or null when cancelled
   */
  open(initialName, { title, hint = '', confirm }) {
    return this.ask(() => {
      const refs = this.DataRef;
      refs.title.textContent = title;
      refs.hint.textContent = hint;
      refs.hint.hidden = !hint;
      refs.confirmBtn.textContent = confirm;
      refs.input.value = initialName;
    });
  }

  #submit() {
    const name = this.DataRef.input.value.trim();
    if (name) this.close(name);
  }
}
