import { debounce } from './util.js';

export const STORAGE_WEBHOOK_KEY = 'dc_event_poster_webhook_v1';
export const STORAGE_STATE_KEY = 'dc_event_poster_state_v1';

/**
 * Parsed localStorage[key], or `fallback` when it is missing or corrupt.
 * @param {string} key
 * @param {any} [fallback]
 * @returns {any}
 */
export function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Stores `value` as JSON in localStorage[key].
 * @param {string} key
 * @param {any} value
 * @returns {void}
 */
export function writeJSON(key, value) {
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
 * `save()` schedules a write of `read()` once edits settle (and on the way out of the page); nothing is
 * written, and no other tab woken, when it is the `same` as what storage already holds.
 * `onRemote(handler)` hears another tab's change: handler(value, pending), where `value` is the parsed
 * new value (null when the key was removed; corrupt entries are ignored) and `pending` is true while
 * an edit made here has not been written yet.
 * @param {string} key
 * @param {object} options
 * @param {() => any} options.read what to store
 * @param {any} [options.initial] what storage holds now (default: read from it)
 * @param {(a: any, b: any) => boolean} [options.same] whether two values need no write (default: same JSON)
 * @param {() => void} [options.onSave] runs after every scheduled save, written or not
 * @param {number} [options.delay] ms of quiet before saving
 * @returns {{ save: () => void, onRemote: (handler: (value: any, pending: boolean) => void) => void }}
 */
export function createStore(key, { read, initial = readJSON(key), same = sameJSON, onSave, delay = 300 }) {
  let stored = initial; // what localStorage holds, as far as this tab knows
  let pending = false;
  const handlers = [];

  const write = debounce(() => {
    pending = false;
    const value = read();
    if (!same(value, stored)) {
      writeJSON(key, value);
      stored = value;
    }
    onSave?.();
  }, delay);
  window.addEventListener('pagehide', write.flush);

  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    try {
      stored = e.newValue === null ? null : JSON.parse(e.newValue);
    } catch {
      return; // corrupt entry: ignore
    }
    for (const handler of handlers) handler(stored, pending);
  });

  return {
    save() {
      pending = true;
      write();
    },
    /** @param {(value: any, pending: boolean) => void} handler */
    onRemote(handler) { handlers.push(handler); },
  };
}
