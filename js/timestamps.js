import { DEFAULT_FORMAT } from './defaults.js';
import { utcToUnix } from './timezone.js';
/**
 * Fills in the `utc` of every relative slot from the slot it refers to (in place).
 * @param {import('./presets.js').SlotData[]} slots
 * @returns {void}
 */
export function recomputeRelativeTimestamps(slots) {
  const byId = new Map((slots || []).map(s => [s.id, s]));

  for (const slot of (slots || [])) {
    if (slot.mode === 'relative') {
      slot.utc = '';
    }
  }

  // Resolve chains (up to slots.length passes)
  for (let pass = 0; pass < (slots || []).length; pass++) {
    let changed = false;
    for (const slot of slots) {
      if (slot.mode !== 'relative' || slot.utc) continue;
      const ref = byId.get(slot.refId);
      if (!ref || !ref.utc) continue;
      const refMs = Date.parse(ref.utc);
      if (Number.isNaN(refMs)) continue;
      const offsetMs = (Number(slot.offsetMinutes) || 0) * 60 * 1000;
      slot.utc = new Date(refMs + offsetMs).toISOString();
      changed = true;
    }
    if (!changed) break;
  }
}

// How Discord shows each timestamp style, in the viewer's locale. Built once: formatters are costly
// to make, and the locale does not change while the page is open.
const TIME = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });
const DATE_LONG = new Intl.DateTimeFormat([], { dateStyle: 'long' });
const DATE_FULL = new Intl.DateTimeFormat([], { dateStyle: 'full' });
const STYLE_FORMATS = {
  t: TIME,
  T: new Intl.DateTimeFormat([], { timeStyle: 'medium' }),
  d: new Intl.DateTimeFormat([], { year: 'numeric', month: '2-digit', day: '2-digit' }),
  D: DATE_LONG,
  // Discord joins date and time with a plain space ("April 20, 2021 4:20 PM"), not "at".
  f: { format: (date) => `${DATE_LONG.format(date)} ${TIME.format(date)}` },
  F: { format: (date) => `${DATE_FULL.format(date)} ${TIME.format(date)}` },
};
const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });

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
  const diffDay = Math.round(diffHr / 24);
  if (Math.abs(diffDay) < 30) return RELATIVE.format(diffDay, 'day');
  if (Math.abs(diffDay) < 365) return RELATIVE.format(Math.round(diffDay / 30.44), 'month');
  return RELATIVE.format(Math.round(diffDay / 365), 'year');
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
  const unix = utcToUnix(slot?.utc);
  if (unix === null) {
    return `[unset: ${slot?.label || '?'}]`;
  }
  const style = styleOverride || globalFormat || DEFAULT_FORMAT;
  return `<t:${unix}:${style}>`;
}
