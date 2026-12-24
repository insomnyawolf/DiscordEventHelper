import Component from './component.js';

/**
 * Base for overlay dialogs: the template's `[data-ref="modal"]` element is the overlay, shown and
 * hidden through its `hidden` attribute.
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
  /** @type {Element | null} what had focus before opening, given it back on close */
  #opener = null;

  ComponentReady() {
    const { modal } = this.DataRef;
    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.dismiss();
    });
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.dismiss();
      if (e.key === 'Tab') this.#keepFocusInside(e, modal);
    });
  }

  /** Tab and Shift+Tab wrap around the dialog's own controls instead of reaching the page behind it. */
  #keepFocusInside(e, modal) {
    const controls = [...modal.querySelectorAll('input, button, select, textarea, [tabindex]')].filter(el => !el.disabled && el.tabIndex >= 0);
    if (!controls.length) return;
    const [first, last] = [controls[0], controls.at(-1)];
    if (e.shiftKey && document.activeElement === first) last.focus();
    else if (!e.shiftKey && document.activeElement === last) first.focus();
    else return;
    e.preventDefault();
  }

  /** @param {() => void} fill */
  ask(fill) {
    const answer = this.#queue.then(() => new Promise((resolve) => {
      this.#resolve = resolve;
      fill();
      this.#opener = document.activeElement;
      this.DataRef.modal.hidden = false;
      // Keyboard users land in the dialog: on its text field if it has one, else on its main button.
      (this.DataRef.modal.querySelector('input') ?? this.DataRef.modal.querySelector('.btn-primary'))?.focus();
    }));
    this.#queue = answer;
    return answer;
  }

  close(result) {
    this.DataRef.modal.hidden = true;
    this.#opener?.focus?.();
    this.#opener = null;
    this.#resolve?.(result);
    this.#resolve = null;
  }

  dismiss() {
    this.close(null);
  }
}
