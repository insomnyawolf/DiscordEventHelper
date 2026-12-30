import Modal from '../modal.js';

export default class ConfirmModal extends Modal {
  /** @type {boolean} whether Escape or a click outside may close the question (as a "no") */
  #isDismissable = true;

  ComponentReady() {
    super.ComponentReady();
    const refs = this.DataRef;
    refs.cancelBtn.addEventListener('click', () => this.close(false));
    refs.acceptBtn.addEventListener('click', () => this.close(true));
  }

  /** Escape or a click outside counts as Cancel, unless the question was asked with `dismissable: false`. */
  dismiss() {
    if (this.#isDismissable) this.close(false);
  }

  /**
   * @param {string} title
   * @param {string} message
   * @param {{ confirm?: string, cancel?: string, dismissable?: boolean }} [options]
   *   `dismissable: false` makes the buttons the only way out (Escape and a click outside do nothing)
   * @returns {Promise<boolean>}
   */
  open(title, message, { confirm = 'Confirm', cancel = 'Cancel', dismissable = true } = {}) {
    return this.ask(() => {
      const refs = this.DataRef;
      refs.title.textContent = title;
      refs.message.textContent = message;
      refs.acceptBtn.textContent = confirm;
      refs.cancelBtn.textContent = cancel;
      this.#isDismissable = dismissable;
    });
  }
}
