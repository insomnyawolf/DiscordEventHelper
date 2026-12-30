import Component from './component.js';

/**
 * Base for overlay dialogs: the template's `[data-ref="modal"]` element is a <dialog> as big as the window
 * (the dark overlay), with the card inside. The browser keeps the page behind it out of reach and gives the focus back.
 *
 * `ask(fill)` waits until any dialog already open here has been answered (so a second question can
 * never orphan the first), runs `fill` to set the texts, shows the overlay and resolves with whatever
 * `close(result)` is given. A click on the backdrop or Escape calls `dismiss()`, which closes
 * with null; override it to answer differently, or not at all.
 */
export default class Modal extends Component {
  /** @type {((result: any) => void) | null} answers the question now open; null while closed */
  #resolve = null;
  /** @type {Promise<any>} the last question asked: the next one opens only once it is answered */
  #queue = Promise.resolve();

  ComponentReady() {
    const { modal } = this.DataRef;
    modal.addEventListener('click', (event) => {
      if (event.target === modal) this.dismiss();
    });
    // Escape.
    modal.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.dismiss();
    });
    // Browsers may close it anyway when Escape is pressed again and again: a question without an answer comes back.
    modal.addEventListener('close', () => {
      const isUnanswered = Boolean(this.#resolve) && !modal.open;
      if (isUnanswered) this.#show();
    });
  }

  /** Opens it. Keyboard users land on its text field if it has one, else on its main button, else on its first control. */
  #show() {
    const { modal } = this.DataRef;
    modal.showModal();
    const target = modal.querySelector('input') ?? modal.querySelector('.btn-primary');
    target?.focus();
  }

  /** @param {() => void} fill */
  ask(fill) {
    const open = () => new Promise((resolve) => {
      this.#resolve = resolve;
      fill();
      this.#show();
    });
    const answer = this.#queue.then(open);
    this.#queue = answer;
    return answer;
  }

  close(result) {
    this.DataRef.modal.close();
    this.#resolve?.(result);
    this.#resolve = null;
  }

  dismiss() {
    this.close(null);
  }
}
