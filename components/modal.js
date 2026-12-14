import Component from './component.js';

/**
 * Base for overlay dialogs: the template's `[data-ref="modal"]` element is the overlay, shown and
 * hidden through its `hidden` attribute. Subclasses call `show()`/`hide()` and decide what a click
 * on the backdrop does by overriding `onBackdrop()`.
 */
export default class Modal extends Component {
  /** @type {HTMLElement} */
  modal;

  ComponentReady() {
    this.modal = this.DataRef.modal;
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.onBackdrop();
    });
  }

  show() { this.modal.hidden = false; }
  hide() { this.modal.hidden = true; }
  onBackdrop() {}
}
