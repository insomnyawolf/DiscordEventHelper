import Component from '../component.js';

export default class ConfirmModal extends Component {
  #resolver = null;
  #queue = Promise.resolve();
  #dismissable = true;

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
      if (e.target === this.modal && this.#dismissable) this.#close(false);
    });
  }

  /**
   * Questions wait their turn, so a second one can never orphan the first.
   * @param {string} title
   * @param {string} message
   * @param {{ confirm?: string, cancel?: string, dismissable?: boolean }} [options]
   *   `dismissable: false` makes the buttons the only way out (a click outside does nothing)
   * @returns {Promise<boolean>}
   */
  open(title, message, options = {}) {
    const answer = this.#queue.then(() => this.#show(title, message, options));
    this.#queue = answer;
    return answer;
  }

  #show(title, message, { confirm = 'Confirm', cancel = 'Cancel', dismissable = true }) {
    this.titleEl.textContent = title || 'Confirm Action';
    this.msgEl.textContent = message || '';
    this.acceptBtn.textContent = confirm;
    this.cancelBtn.textContent = cancel;
    this.#dismissable = dismissable;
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
