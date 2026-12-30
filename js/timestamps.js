import { DEFAULT_FORMAT } from './defaults.js';
import { utcToUnix, unixToUtc } from './timezone.js';
import { DISCORD_SYNTAX } from './tags.js';
import { SECOND_MS, MINUTE_MS, HOUR_MINUTES, DAY_HOURS } from './time-units.js';

/**
 * Fills in the `utc` of every relative slot from the slot it refers to (in place).
 * @param {import('./presets.js').SlotData[]} slots
 * @returns {void}
 */
export function recomputeRelativeTimestamps(slots) {
  const slotsById = new Map(slots.map(slot => [slot.id, slot]));

  for (const slot of slots) {
    if (slot.mode === 'relative') {
      slot.utc = '';
    }
  }

  // Resolve chains (up to slots.length passes)
  for (let pass = 0; pass < slots.length; pass++) {
    let hasChanged = false;
    for (const slot of slots) {
      if (slot.mode !== 'relative' || slot.utc) continue;
      const reference = slotsById.get(slot.refId);
      const referenceMs = Date.parse(reference?.utc);
      if (Number.isNaN(referenceMs)) continue;
      slot.utc = new Date(referenceMs + slot.offsetMinutes * MINUTE_MS).toISOString();
      hasChanged = true;
    }
    if (!hasChanged) break;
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

const MINUTE_SECONDS = 60;
const MONTH_DAYS = 30.44;
const YEAR_DAYS = 365;
/** From this many days on, Discord counts in months. */
const MONTHS_FROM_DAYS = 30;

/**
 * @param {Date} date
 * @returns {string}
 */
function formatRelative(date) {
  const seconds = Math.round((date.getTime() - Date.now()) / SECOND_MS);
  if (Math.abs(seconds) < MINUTE_SECONDS) return RELATIVE.format(seconds, 'second');
  const minutes = Math.round(seconds / MINUTE_SECONDS);
  if (Math.abs(minutes) < HOUR_MINUTES) return RELATIVE.format(minutes, 'minute');
  const hours = Math.round(minutes / HOUR_MINUTES);
  if (Math.abs(hours) < DAY_HOURS) return RELATIVE.format(hours, 'hour');
  const days = Math.round(hours / DAY_HOURS);
  if (Math.abs(days) < MONTHS_FROM_DAYS) return RELATIVE.format(days, 'day');
  if (Math.abs(days) < YEAR_DAYS) return RELATIVE.format(Math.round(days / MONTH_DAYS), 'month');
  return RELATIVE.format(Math.round(days / YEAR_DAYS), 'year');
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
  const seconds = utcToUnix(slot.utc);
  if (seconds === null) return `[unset: ${slot.label}]`;
  return `<t:${seconds}:${style || DEFAULT_FORMAT}>`;
}

const RAW_TIMESTAMP = new RegExp(DISCORD_SYNTAX.timestamp, 'g');
const HAS_RAW_TIMESTAMP = new RegExp(DISCORD_SYNTAX.timestamp);

/**
 * @param {{ template: string, embeds: { description: string }[] }} content
 * @returns {boolean} whether the message or an embed has a typed Discord timestamp like <t:1767225600:F>
 */
export function hasRawTimestamps({ template, embeds }) {
  const texts = [template, ...embeds.map(embed => embed.description)];
  return texts.some(text => HAS_RAW_TIMESTAMP.test(text));
}

/**
 * Turns typed Discord timestamps (<t:1767225600:F>) in the message and the embeds into slot tags. Each distinct
 * time reuses a fixed slot already at that instant, or gets a new fixed slot "Time N". The style letter is kept;
 * a tag without one keeps Discord's default (f), so the posted message reads the same.
 * @param {Pick<import('./presets.js').PresetContent, 'template' | 'embeds' | 'slots' | 'globalFormat'>} content
 * @returns {Pick<import('./presets.js').PresetContent, 'template' | 'embeds' | 'slots'> & { converted: number }}
 */
export function convertRawTimestamps({ template, embeds, slots, globalFormat }) {
  const result = [...slots];
  /** @type {Map<number, import('./presets.js').SlotData>} */
  const bySecond = new Map();
  for (const slot of slots) {
    const seconds = slot.mode === 'fixed' ? utcToUnix(slot.utc) : null;
    if (seconds !== null && !bySecond.has(seconds)) bySecond.set(seconds, slot);
  }
  const ids = new Set(slots.map(slot => slot.id));
  const labels = new Set(slots.map(slot => slot.label));
  let converted = 0;

  /** @param {number} seconds */
  function slotAt(seconds) {
    if (bySecond.has(seconds)) return bySecond.get(seconds);
    let number = result.length + 1;
    while (labels.has(`Time ${number}`)) number++;
    const slot = {
      id: nextSlotId(ids),
      label: `Time ${number}`,
      mode: 'fixed',
      style: '',
      utc: unixToUtc(seconds),
      refId: '',
      offsetMinutes: 0,
    };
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
  let number = start;
  while (taken.has(`t${number}`)) number++;
  return `t${number}`;
}
