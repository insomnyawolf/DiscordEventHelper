import Modal from '../modal.js';

export default class ConfirmModal extends Modal {
  #resolver = null;
  #queue = Promise.resolve();
  #dismissable = true;

  ComponentReady() {
    const dr = this.DataRef;
    super.ComponentReady();

    dr.cancelBtn.addEventListener('click', () => this.#close(false));
    dr.acceptBtn.addEventListener('click', () => this.#close(true));
  }

  onBackdrop() {
    if (this.#dismissable) this.#close(false);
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
    const dr = this.DataRef;
    dr.title.textContent = title || 'Confirm Action';
    dr.message.textContent = message || '';
    dr.acceptBtn.textContent = confirm;
    dr.cancelBtn.textContent = cancel;
    this.#dismissable = dismissable;
    this.show();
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
