import { debounce } from './util.js';

export const STORAGE_WEBHOOK_KEY = 'dc_event_poster_webhook_v1';
export const STORAGE_STATE_KEY = 'dc_event_poster_state_v1';

/**
 * Parsed localStorage[key], or null when it is missing or corrupt.
 * @param {string} key
 * @returns {any}
 */
function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * One localStorage entry this tab saves in the background and other tabs may change.
 * `stored` is what storage held when the store was made. `save()` schedules a write of `read()` once
 * edits settle (and on the way out of the page); nothing is written, and no other tab woken, when it
 * is the `same` as what storage already holds.
 * Another tab's change reaches `onRemote(value, pending)` after `accept` has checked and shaped it,
 * unless it is the `same` as what this tab already has. `pending` is true while an edit made here
 * has not been written yet.
 * @param {string} key
 * @param {object} options
 * @param {() => any} options.read what to store
 * @param {(value: any) => any} options.accept shapes a value read from storage (null when the
 *   key is missing); returns undefined for one to ignore
 * @param {(a: any, b: any) => boolean} [options.same] whether two values hold the same content
 *   (default: same JSON)
 * @param {(value: any, pending: boolean) => void} [options.onRemote] hears another tab's change
 * @param {() => void} [options.onSave] runs after every scheduled save, written or not
 * @returns {{ stored: any, save: () => void }}
 */
export function createStore(key, { read, accept, same = sameJSON, onRemote, onSave }) {
  let stored = accept(readJSON(key)); // what localStorage holds, as far as this tab knows
  let pending = false;

  const write = debounce(() => {
    pending = false;
    const value = read();
    if (!same(value, stored)) {
      writeJSON(key, value);
      stored = value;
    }
    onSave?.();
  }, 300);
  window.addEventListener('pagehide', write.flush);

  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    let value;
    try {
      value = accept(e.newValue === null ? null : JSON.parse(e.newValue));
    } catch {
      return; // corrupt entry: ignore
    }
    if (value === undefined) return;
    stored = value;
    if (!same(value, read())) onRemote?.(value, pending);
  });

  return {
    get stored() { return stored; },
    save() {
      pending = true;
      write();
    },
  };
}
