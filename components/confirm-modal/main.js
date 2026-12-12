import Component from '../component.js';

export default class ConfirmModal extends Component {
  #resolver = null;

  ComponentReady() {
    const dr = this.DataRef;
    this.modal = dr.modal;
    this.titleEl = dr.title;
    this.msgEl = dr.message;
    this.cancelBtn = dr.cancelBtn;
    this.acceptBtn = dr.acceptBtn;

    this.cancelBtn.addEventListener('click', () => this.#close(false));
    this.acceptBtn.addEventListener('click', () => this.#close(true));
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.#close(false);
    });
  }

  /**
   * @param {string} title
   * @param {string} message
   * @returns {Promise<boolean>}
   */
  open(title, message) {
    this.titleEl.textContent = title || 'Confirm Action';
    this.msgEl.textContent = message || '';
    this.modal.classList.remove('hidden');
    this.modal.style.display = 'flex';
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
