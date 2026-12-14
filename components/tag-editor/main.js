import Component from '../component.js';
import { splitTemplate } from '../../js/webhook.js';

const WIDE_LAYOUT = window.matchMedia('(min-width: 1024px)');
const AUTO_SIZES_ITSELF = CSS.supports('field-sizing', 'content');

/**
 * A plain-text editor that tints the {tags} in it: blue when they name a timestamp, red when they
 * don't. It is a normal textarea underneath (typing, selection and undo are native) with a
 * transparent overlay on top, so a failing overlay can never get in the way of typing.
 *
 * API: `value`, `Labels` (the known tag names), `insertAtCursor(text)`. The `placeholder`
 * attribute is passed through. Native `input` events bubble out of the element as usual.
 */
export default class TagEditor extends Component {
  #labels = [];
  #boxWidth = 0;
  #boxHeight = 0;

  ComponentReady() {
    const { textarea } = this.DataRef;
    if (this.hasAttribute('placeholder')) textarea.placeholder = this.getAttribute('placeholder');

    textarea.addEventListener('input', () => {
      this.#fit();
      this.#paint();
    });
    textarea.addEventListener('scroll', () => { this.DataRef.overlay.scrollTop = textarea.scrollTop; });
    new ResizeObserver(() => this.#syncBox()).observe(textarea);
    WIDE_LAYOUT.addEventListener('change', () => this.#fit());
  }

  get value() { return this.DataRef.textarea.value; }
  set value(text) {
    this.DataRef.textarea.value = text ?? '';
    this.#fit();
    this.#paint();
  }

  /** The slot labels that count as known tags; set whenever the slots change. */
  set Labels(labels) {
    if (labels.length === this.#labels.length && labels.every((l, i) => l === this.#labels[i])) return;
    this.#labels = labels;
    this.#paint();
  }

  /** Types `text` at the caret (replacing a selection), like a paste would. */
  insertAtCursor(text) {
    const ta = this.DataRef.textarea;
    ta.setRangeText(text, ta.selectionStart ?? ta.value.length, ta.selectionEnd ?? ta.value.length, 'end');
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true })); // repaints here, and lets listeners react
  }

  // Tints every {tag} in the overlay.
  #paint() {
    const { textarea, overlay } = this.DataRef;
    const value = textarea.value;
    overlay.replaceChildren(...splitTemplate(value, this.#labels).map(({ text, kind }) => {
      if (kind === 'text') return document.createTextNode(text);
      const mark = document.createElement('mark');
      mark.className = kind;
      mark.textContent = text;
      return mark;
    }));
    if (value.endsWith('\n')) overlay.append('\u200b'); // a trailing newline still gets its line
    this.#syncBox();
  }

  // Same box as the textarea's text area: its width without the scrollbar, its height, its scroll.
  #syncBox() {
    const { textarea, overlay } = this.DataRef;
    const width = textarea.clientWidth + 2; // + the textarea's 1px borders
    const height = textarea.offsetHeight;
    if (width !== this.#boxWidth) overlay.style.width = `${(this.#boxWidth = width)}px`;
    if (height !== this.#boxHeight) overlay.style.height = `${(this.#boxHeight = height)}px`;
    overlay.scrollTop = textarea.scrollTop;
  }

  // Narrow layout only: size the editor to its content (browsers without `field-sizing` need this).
  // On the wide layout the editor fills the column, so any inline height is cleared.
  #fit() {
    const ta = this.DataRef.textarea;
    if (WIDE_LAYOUT.matches) {
      ta.style.height = '';
      return;
    }
    if (AUTO_SIZES_ITSELF) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  }
}
