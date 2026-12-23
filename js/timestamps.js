import { DEFAULT_FORMAT } from './defaults.js';
import { utcToUnix } from './timezone.js';
import { DISCORD_SYNTAX } from './tags.js';
/**
 * Fills in the `utc` of every relative slot from the slot it refers to (in place).
 * @param {import('./presets.js').SlotData[]} slots
 * @returns {void}
 */
export function recomputeRelativeTimestamps(slots) {
  const byId = new Map(slots.map(s => [s.id, s]));

  for (const slot of slots) {
    if (slot.mode === 'relative') {
      slot.utc = '';
    }
  }

  // Resolve chains (up to slots.length passes)
  for (let pass = 0; pass < slots.length; pass++) {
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
export const TIME = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });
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
 * @param {import('./presets.js').SlotData} slot
 * @param {string} style '' for the default
 * @returns {string} `[unset: label]` when the slot has no usable time
 */
export function formatDiscordTag(slot, style) {
  const unix = utcToUnix(slot.utc);
  return unix === null ? `[unset: ${slot.label}]` : `<t:${unix}:${style || DEFAULT_FORMAT}>`;
}

const RAW_TIMESTAMP = new RegExp(DISCORD_SYNTAX.timestamp, 'g');
const HAS_RAW_TIMESTAMP = new RegExp(DISCORD_SYNTAX.timestamp);

/**
 * @param {{ template: string, embeds: { description: string }[] }} content
 * @returns {boolean} whether the message or an embed has a typed Discord timestamp like <t:1767225600:F>
 */
export function hasRawTimestamps({ template, embeds }) {
  return [template, ...embeds.map(e => e.description)].some(text => HAS_RAW_TIMESTAMP.test(text));
}

/**
 * Turns typed Discord timestamps (<t:1767225600:F>) in the message and the embeds into slot tags. Each distinct
 * time reuses a fixed slot already at that instant, or gets a new fixed slot "Time N". The style letter is kept;
 * a tag without one keeps Discord's default (f), so the posted message reads the same.
 * @param {{ template: string, embeds: import('./presets.js').EmbedData[], slots: import('./presets.js').SlotData[], globalFormat: string }} content
 * @returns {{ template: string, embeds: import('./presets.js').EmbedData[], slots: import('./presets.js').SlotData[], converted: number }}
 */
export function convertRawTimestamps({ template, embeds, slots, globalFormat }) {
  const result = [...slots];
  /** @type {Map<number, import('./presets.js').SlotData>} */
  const bySecond = new Map();
  for (const slot of slots) {
    const seconds = slot.mode === 'fixed' ? utcToUnix(slot.utc) : null;
    if (seconds !== null && !bySecond.has(seconds)) bySecond.set(seconds, slot);
  }
  const ids = new Set(slots.map(s => s.id));
  const labels = new Set(slots.map(s => s.label));
  let converted = 0;

  /** @param {number} seconds */
  function slotAt(seconds) {
    if (bySecond.has(seconds)) return bySecond.get(seconds);
    const id = nextSlotId(ids);
    let k = result.length + 1;
    while (labels.has(`Time ${k}`)) k++;
    const slot = { id, label: `Time ${k}`, mode: 'fixed', style: '', utc: new Date(seconds * 1000).toISOString(), refId: '', offsetMinutes: 0 };
    ids.add(slot.id);
    labels.add(slot.label);
    result.push(slot);
    bySecond.set(seconds, slot);
    return slot;
  }

  /** @param {string} text */
  function convert(text) {
    return text.replace(RAW_TIMESTAMP, (_, seconds, style = 'f') => {
      converted++;
      const { label } = slotAt(Number(seconds));
      return style === globalFormat ? `{${label}}` : `{${label}:${style}}`;
    });
  }

  return {
    template: convert(template),
    embeds: embeds.map(embed => ({ ...embed, description: convert(embed.description) })),
    slots: result,
    converted,
  };
}

/**
 * The first free slot id (t1, t2...) at or after `start`.
 * @param {Set<string>} taken
 * @param {number} [start]
 * @returns {string}
 */
export function nextSlotId(taken, start = 1) {
  let n = start;
  while (taken.has(`t${n}`)) n++;
  return `t${n}`;
}
