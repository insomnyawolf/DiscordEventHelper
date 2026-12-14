import Component from './component.js';

/**
 * Base for overlay dialogs: the template's `[data-ref="modal"]` element is the overlay, shown and
 * hidden through its `hidden` attribute.
 *
 * `ask(fill)` waits until any dialog already open here has been answered (so a second question can
 * never orphan the first), runs `fill` to set the texts, shows the overlay and resolves with whatever
 * `close(result)` is given. A click on the backdrop calls `dismiss()`, which closes with null;
 * override it to answer differently, or not at all.
 */
export default class Modal extends Component {
  #resolve = null;
  #queue = Promise.resolve();

  ComponentReady() {
    const { modal } = this.DataRef;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.dismiss();
    });
  }

  /** @param {() => void} fill */
  ask(fill) {
    const answer = this.#queue.then(() => new Promise((resolve) => {
      this.#resolve = resolve;
      fill();
      this.DataRef.modal.hidden = false;
    }));
    this.#queue = answer;
    return answer;
  }

  close(result) {
    this.DataRef.modal.hidden = true;
    this.#resolve?.(result);
    this.#resolve = null;
  }

  dismiss() {
    this.close(null);
  }
}
