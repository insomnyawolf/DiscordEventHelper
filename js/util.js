import { DAY_MINUTES, HOUR_MINUTES } from './time-units.js';

/**
 * Moves an element one place up (delta < 0) or down among its siblings.
 * @param {Element} el
 * @param {number} delta
 */
export function moveSibling(element, delta) {
  if (delta < 0) element.previousElementSibling?.before(element);
  else element.nextElementSibling?.after(element);
}

/**
 * Puts an element's children in the given order. Only the ones out of place are moved: a list keeps its scroll, and
 * what is being edited its focus.
 * @param {Element} parent
 * @param {Element[]} children
 * @returns {boolean} whether any changed place
 */
export function arrangeChildren(parent, children) {
  let hasMoved = false;
  children.forEach((child, index) => {
    const current = parent.children[index];
    if (current === child) return;
    parent.insertBefore(child, current ?? null);
    hasMoved = true;
  });
  return hasMoved;
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max wins if the two cross
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * @param {number} total whole minutes, not negative
 * @returns {[number, number, number]} the same as days, hours and minutes
 */
export function splitMinutes(total) {
  const days = Math.floor(total / DAY_MINUTES);
  const hours = Math.floor((total % DAY_MINUTES) / HOUR_MINUTES);
  const minutes = total % HOUR_MINUTES;
  return [days, hours, minutes];
}

/**
 * Trailing-edge debounce; call .flush() to run a pending call immediately.
 * @param {() => void} action
 * @param {number} delayMs
 * @returns {(() => void) & { flush: () => void }}
 */
export function debounce(action, delayMs) {
  let timer = null;
  function flush() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    action();
  }
  function debounced() {
    clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  }
  debounced.flush = flush;
  return debounced;
}

/**
 * `base`, or `base (2)`, `base (3)`... until isTaken(candidate) is false.
 * @param {string} base
 * @param {(candidate: string) => boolean} isTaken
 * @returns {string}
 */
export function uniqueName(base, isTaken) {
  let name = base;
  for (let number = 2; isTaken(name); number++) {
    name = `${base} (${number})`;
  }
  return name;
}

/**
 * True for an http(s) link with no spaces.
 * @param {string | null | undefined} text
 * @returns {boolean}
 */
export function isHttpUrl(text) {
  return /^https?:\/\/\S+$/i.test(text ?? '');
}

/**
 * A link to this page carrying `fragment` (which never leaves the browser).
 * @param {string} fragment without the '#'
 * @returns {string}
 */
export function pageLink(fragment) {
  return `${location.origin}${location.pathname}#${fragment}`;
}

/**
 * Reads the page's fragment when it matches, and clears it from the address bar.
 * @param {RegExp} pattern matched against the fragment, '#' included
 * @returns {RegExpExecArray | null}
 */
export function takeFragment(pattern) {
  const match = pattern.exec(location.hash);
  if (match) history.replaceState(null, '', location.pathname + location.search);
  return match;
}

/**
 * '#5865f2' -> 0x5865f2.
 * @param {string} hex "#rrggbb"
 * @returns {number}
 */
export function hexToInt(hex) {
  return parseInt(hex.slice(1), 16);
}

/**
 * The other way round: a colour as Discord sends it (a number) as `#rrggbb`.
 * @param {number} color
 * @returns {string}
 */
export function intToHex(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}
