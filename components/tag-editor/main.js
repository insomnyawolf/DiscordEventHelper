import Component from '../component.js';
import { splitTemplate } from '../../js/tags.js';
import { sameJSON } from '../../js/storage.js';

/** The width of the textarea's borders, both sides together, in pixels. */
const TEXTAREA_BORDERS = 2;

/**
 * @param {string} a
 * @param {string} b
 * @returns {number} how many characters at the end are the same in both
 */
function sameAtEnd(a, b) {
  const shortest = Math.min(a.length, b.length);
  let count = 0;
  while (count < shortest && a.at(-1 - count) === b.at(-1 - count)) count++;
  return count;
}

/**
 * A plain-text editor that tints the {tags} in it: blue when they name a timestamp, red when they
 * don't. Mentions that notify people (<@user>, <@&role>, @everyone, @here) are tinted
 * orange; channels, custom emoji and typed <t:...> timestamps green. It is a normal textarea underneath
 * (typing and selection are native, undo is js/history.js) with a transparent overlay on top, so a failing overlay can
 * never get in the way of typing.
 *
 * With the `message` attribute, links inside ||spoilers|| are tinted yellow (in a message they put every embed
 * behind a spoiler too).
 *
 * With the `compact` attribute it is a nine-line box instead of filling the space it is given.
 *
 * API: `value`, `Labels` (the known tag names), `insertAtCursor(text)`. The `placeholder`
 * and `label` (its name for screen readers) attributes are passed through. Native `input` events bubble out of the
 * element as usual.
 */
export default class TagEditor extends Component {
  /** @type {string[]} the slot labels that count as known tags (highlighted as valid) */
  #labels = [];

  ComponentReady() {
    const { textarea } = this.DataRef;
    if (this.hasAttribute('placeholder')) textarea.placeholder = this.getAttribute('placeholder');
    textarea.ariaLabel = this.getAttribute('label');

    textarea.addEventListener('input', () => this.#paint());
    textarea.addEventListener('scroll', () => { this.DataRef.overlay.scrollTop = textarea.scrollTop; });
    new ResizeObserver(() => this.#syncBox()).observe(textarea);
  }

  get value() { return this.DataRef.textarea.value; }
  /** Puts the cursor where the text changed: the browser would leave it at the very end. */
  set value(text) {
    const { textarea } = this.DataRef;
    const old = textarea.value;
    if (text === old) return;
    const cursor = text.length - sameAtEnd(text, old);
    textarea.value = text;
    textarea.setSelectionRange(cursor, cursor);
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
    const { textarea } = this.DataRef;
    textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
    textarea.focus();
    textarea.dispatchEvent(new Event('input', { bubbles: true })); // repaints here, and lets listeners react
  }

  // Tints every {tag} and mention in the overlay.
  #paint() {
    const { textarea, overlay } = this.DataRef;
    const value = textarea.value;
    const pieces = splitTemplate(value, this.#labels, { spoilerLinks: this.hasAttribute('message') });
    overlay.replaceChildren(...pieces.map(({ text, kind }) => {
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
    const { clientWidth, offsetHeight, scrollTop } = textarea; // all read before writing: one layout, not two
    overlay.style.width = `${clientWidth + TEXTAREA_BORDERS}px`;
    overlay.style.height = `${offsetHeight}px`;
    overlay.scrollTop = scrollTop;
  }
}
