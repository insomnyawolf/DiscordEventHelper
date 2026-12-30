export const STORAGE_WEBHOOK_KEY = 'dc_event_poster_webhook_v1';
export const STORAGE_STATE_KEY = 'dc_event_poster_state_v1';

/**
 * What a localStorage entry holds. A corrupt one is reported in the console, and undefined.
 * @param {string} key
 * @param {string | null} text the entry as stored; null (a missing entry) gives null
 * @returns {any}
 */
function parseEntry(key, text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(`Ignored localStorage["${key}"], it is not valid JSON:`, error);
    return undefined;
  }
}

/**
 * Parsed localStorage[key], or null when it is missing or corrupt.
 * @param {string} key
 * @returns {any}
 */
function readJSON(key) {
  return parseEntry(key, localStorage.getItem(key)) ?? null;
}

/**
 * Stores `value` as JSON in localStorage[key].
 * @param {string} key
 * @param {any} value
 * @returns {void}
 */
function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/**
 * Same content, compared as JSON.
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
export function sameJSON(a, b) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Same items in the same order. Items that are the very same object cost nothing to compare.
 * @template T
 * @param {T[]} a
 * @param {T[]} b
 * @param {(a: T, b: T) => boolean} [same] what makes two items the same (default: same JSON)
 * @returns {boolean}
 */
export function sameList(a, b, same = sameJSON) {
  return a.length === b.length && a.every((item, index) => same(item, b[index]));
}

/**
 * One localStorage entry this tab writes and other tabs may change.
 * `stored` is what storage held when the store was made. `save()` writes `read()`, unless it is the `same` as what
 * storage already holds: then no other tab is woken. When to call it is up to the caller.
 * Another tab's change reaches `onRemote(value)` after `accept` has checked and shaped it, unless it is the `same`
 * as what this tab already has.
 * @param {string} key
 * @param {object} options
 * @param {() => any} options.read what to store
 * @param {(value: any) => any} options.accept shapes a value read from storage (null when the
 *   key is missing); returns undefined for one to ignore
 * @param {(a: any, b: any) => boolean} [options.same] whether two values hold the same content
 *   (default: same JSON)
 * @param {(value: any) => void} options.onRemote hears another tab's change
 * @returns {{ stored: any, save: () => void }}
 */
export function createStore(key, { read, accept, same = sameJSON, onRemote }) {
  let stored = accept(readJSON(key)); // what localStorage holds, as far as this tab knows

  window.addEventListener('storage', (event) => {
    if (event.key !== key) return;
    const entry = parseEntry(key, event.newValue);
    if (entry === undefined) return;
    const value = accept(entry);
    if (value === undefined) return;
    stored = value;
    if (!same(value, read())) onRemote(value);
  });

  return {
    get stored() { return stored; },
    save() {
      const value = read();
      if (same(value, stored)) return;
      writeJSON(key, value);
      stored = value;
    },
  };
}
