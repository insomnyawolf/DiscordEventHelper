import Component from '../component.js';

export default class SaveTemplateModal extends Component {
  #resolver = null;

  ComponentReady() {
    const dr = this.DataRef;
    this.modal = dr.modal;
    this.input = dr.input;
    this.cancelBtn = dr.cancelBtn;
    this.confirmBtn = dr.confirmBtn;

    this.cancelBtn.addEventListener('click', () => this.#close(null));
    this.confirmBtn.addEventListener('click', () => {
      const name = this.input.value.trim();
      if (name) this.#close(name);
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const name = this.input.value.trim();
        if (name) this.#close(name);
      } else if (e.key === 'Escape') {
        this.#close(null);
      }
    });
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.#close(null);
    });
  }

  /**
   * @param {string} [initialName]
   * @param {{ title?: string, hint?: string, confirm?: string }} [text] wording for what the name is for
   * @returns {Promise<string | null>}
   */
  open(initialName = '', { title = 'Preset Name', hint = '', confirm = 'Save' } = {}) {
    this.DataRef.title.textContent = title;
    this.DataRef.hint.textContent = hint;
    this.DataRef.hint.hidden = !hint;
    this.confirmBtn.textContent = confirm;
    this.input.value = initialName;
    this.modal.classList.remove('hidden');
    this.modal.style.display = 'flex';
    setTimeout(() => this.input.focus(), 0);
    return new Promise((resolve) => {
      this.#resolver = resolve;
    });
  }

  #close(result) {
    this.modal.classList.add('hidden');
    this.modal.style.display = '';
    if (this.#resolver) {
      this.#resolver(result);
      this.#resolver = null;
    }
  }
}
