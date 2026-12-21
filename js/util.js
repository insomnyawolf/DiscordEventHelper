// Trailing-edge debounce; call .flush() to run a pending call immediately.
/**
 * @template {(...args: any[]) => void} F
 * @param {F} fn
 * @param {number} ms
 * @returns {F & { flush: () => void }}
 */
/**
 * Moves an element one place up (delta < 0) or down among its siblings.
 * @param {Element} el
 * @param {number} delta
 */
export function moveSibling(el, delta) {
  if (delta < 0) el.previousElementSibling?.before(el);
  else el.nextElementSibling?.after(el);
}

export function debounce(fn, ms) {
  let timer = null;
  let args = null;
  const run = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    fn(...args);
  };
  const debounced = (...a) => {
    args = a;
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  debounced.flush = run;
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
  for (let n = 2; isTaken(name); n++) name = `${base} (${n})`;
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
 * '#5865f2' -> 0x5865f2; null when it is not a hex colour.
 * @param {string | null | undefined} hex with or without the '#'
 * @returns {number | null}
 */
export function hexToInt(hex) {
  const n = parseInt(String(hex ?? '').replace('#', ''), 16);
  return Number.isNaN(n) ? null : n;
}

/**
 * The other way round: a colour as Discord sends it (a number) as `#rrggbb`.
 * @param {number} n
 * @returns {string}
 */
export function intToHex(n) {
  return `#${n.toString(16).padStart(6, '0')}`;
}
