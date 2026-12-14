import { DEFAULT_FORMAT } from './defaults.js';
/**
 * @param {number} num
 * @returns {string} at least two digits
 */
export function pad2(num) {
  return String(num).padStart(2, '0');
}

/**
 * A date as a `datetime-local` input value (local time, "YYYY-MM-DDTHH:mm").
 * @param {Date} dateObj
 * @returns {string} empty when the date is invalid
 */
export function toLocalDatetimeInputValue(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
    return '';
  }
  return (
    dateObj.getFullYear() +
    '-' +
    pad2(dateObj.getMonth() + 1) +
    '-' +
    pad2(dateObj.getDate()) +
    'T' +
    pad2(dateObj.getHours()) +
    ':' +
    pad2(dateObj.getMinutes())
  );
}

/**
 * @param {string} datetimeLocal a `datetime-local` input value
 * @returns {number | null} Unix seconds, or null when empty or invalid
 */
export function datetimeLocalToUnix(datetimeLocal) {
  if (!datetimeLocal) return null;
  const ms = new Date(datetimeLocal).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

/**
 * Fills in the `datetimeLocal` of every relative slot from the slot it refers to (in place).
 * @param {import('./presets.js').SlotData[]} slots
 * @returns {void}
 */
export function recomputeRelativeTimestamps(slots) {
  const byId = new Map((slots || []).map(s => [s.id, s]));

  for (const slot of (slots || [])) {
    if (slot.mode === 'relative') {
      slot.datetimeLocal = '';
    }
  }

  // Resolve chains (up to slots.length passes)
  for (let pass = 0; pass < (slots || []).length; pass++) {
    let changed = false;
    for (const slot of slots) {
      if (slot.mode !== 'relative' || slot.datetimeLocal) continue;
      const ref = byId.get(slot.refId);
      if (!ref || !ref.datetimeLocal) continue;
      const refMs = new Date(ref.datetimeLocal).getTime();
      if (Number.isNaN(refMs)) continue;
      const offsetMs = (Number(slot.offsetMinutes) || 0) * 60 * 1000;
      slot.datetimeLocal = toLocalDatetimeInputValue(new Date(refMs + offsetMs));
      changed = true;
    }
    if (!changed) break;
  }
}

// How Discord shows each timestamp style, in the viewer's locale. Built once: formatters are costly
// to make, and the locale does not change while the page is open.
const STYLE_FORMATS = {
  t: new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }),
  T: new Intl.DateTimeFormat([], { timeStyle: 'medium' }),
  d: new Intl.DateTimeFormat([], { dateStyle: 'short' }),
  D: new Intl.DateTimeFormat([], { dateStyle: 'long' }),
  F: new Intl.DateTimeFormat([], { dateStyle: 'full', timeStyle: 'short' }),
  f: new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short' }),
};
const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/**
 * @param {Date} date
 * @returns {string}
 */
function formatRelative(date) {
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  if (Math.abs(diffSec) < 60) return RELATIVE.format(diffSec, 'second');
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return RELATIVE.format(diffMin, 'minute');
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 24) return RELATIVE.format(diffHr, 'hour');
  return RELATIVE.format(Math.round(diffHr / 24), 'day');
}

/**
 * A date the way Discord shows it in `style` (a style letter; 'R' is relative, "in 2 hours").
 * @param {Date} date
 * @param {string} style one of tTdDfFR
 * @returns {string}
 */
export function formatAsDiscord(date, style) {
  return style === 'R' ? formatRelative(date) : STYLE_FORMATS[style].format(date);
}

/**
 * The `<t:unix:style>` tag Discord turns into a timestamp.
 * @param {import('./presets.js').SlotData | undefined} slot
 * @param {string} globalFormat style used when there is no override and the slot has none
 * @param {string | null} [styleOverride]
 * @returns {string} `[unset: label]` when the slot has no usable time
 */
export function formatDiscordTag(slot, globalFormat, styleOverride) {
  const unix = datetimeLocalToUnix(slot?.datetimeLocal);
  if (unix === null) {
    return `[unset: ${slot?.label || '?'}]`;
  }
  const style = styleOverride || globalFormat || DEFAULT_FORMAT;
  return `<t:${unix}:${style}>`;
}
