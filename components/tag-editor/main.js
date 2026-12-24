import Component from '../component.js';
import { splitTemplate } from '../../js/tags.js';
import { isWideLayout } from '../../js/layout.js';
import { sameJSON } from '../../js/storage.js';

const AUTO_SIZES_ITSELF = CSS.supports('field-sizing', 'content');

/**
 * A plain-text editor that tints the {tags} in it: blue when they name a timestamp, red when they
 * don't. Mentions that notify people (<@user>, <@&role>, @everyone, @here) are tinted
 * orange; channels, custom emoji and typed <t:...> timestamps green. It is a normal textarea underneath
 * (typing, selection and undo are native) with a transparent overlay on top, so a failing overlay can never
 * get in the way of typing.
 *
 * With the `message` attribute, links inside ||spoilers|| are tinted yellow (in a message they put every embed
 * behind a spoiler too).
 *
 * With the `compact` attribute it is a nine-line box instead of filling the space it is given.
 *
 * API: `value`, `Labels` (the known tag names), `insertAtCursor(text)`. The `placeholder`
 * and `label` (its name for screen readers) attributes are passed through. Native `input` events bubble out of the element as usual.
 */
export default class TagEditor extends Component {
  /** @type {string[]} the slot labels that count as known tags (highlighted as valid) */
  #labels = [];

  ComponentReady() {
    const { textarea } = this.DataRef;
    if (this.hasAttribute('placeholder')) textarea.placeholder = this.getAttribute('placeholder');
    textarea.ariaLabel = this.getAttribute('label');

    textarea.addEventListener('input', () => {
      this.#fit();
      this.#paint();
    });
    textarea.addEventListener('scroll', () => { this.DataRef.overlay.scrollTop = textarea.scrollTop; });
    new ResizeObserver(() => this.#syncBox()).observe(textarea);
  }

  // Listens to the page only while it is on it, so a removed editor can be freed.
  #onLayoutChange = () => this.#fit();

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('layout-change', this.#onLayoutChange);
  }

  disconnectedCallback() {
    document.removeEventListener('layout-change', this.#onLayoutChange);
  }

  get value() { return this.DataRef.textarea.value; }
  set value(text) {
    this.DataRef.textarea.value = text ?? '';
    this.#fit();
    this.#paint();
  }

  /** The slot labels that count as known tags; set whenever the slots change. */
  set Labels(labels) {
    if (sameJSON(labels, this.#labels)) return;
    this.#labels = labels;
    this.#paint();
  }

  /** Types `text` at the caret (replacing a selection), like a paste would. */
  insertAtCursor(text) {
    const ta = this.DataRef.textarea;
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true })); // repaints here, and lets listeners react
  }

  // Tints every {tag} and mention in the overlay.
  #paint() {
    const { textarea, overlay } = this.DataRef;
    const value = textarea.value;
    overlay.replaceChildren(...splitTemplate(value, this.#labels, { spoilerLinks: this.hasAttribute('message') }).map(({ text, kind }) => {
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
    overlay.style.width = `${textarea.clientWidth + 2}px`; // + the textarea's 1px borders
    overlay.style.height = `${textarea.offsetHeight}px`;
    overlay.scrollTop = textarea.scrollTop;
  }

  // Narrow layout only: size the editor to its content (browsers without `field-sizing` need this).
  // On the wide layout the editor fills the column, so any inline height is cleared.
  #fit() {
    const ta = this.DataRef.textarea;
    if (isWideLayout()) {
      ta.style.height = '';
      return;
    }
    if (AUTO_SIZES_ITSELF) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  }
}
