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
 * Calls handler(value) when another tab changes localStorage[key]. `value` is the parsed new
 * value (null when the key was removed); corrupt entries are ignored.
 * @param {string} key
 * @param {(value: any) => void} handler
 * @returns {void}
 */
export function onRemoteChange(key, handler) {
  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    let value;
    try {
      value = e.newValue === null ? null : JSON.parse(e.newValue);
    } catch {
      return; // corrupt entry: ignore
    }
    handler(value);
  });
}
