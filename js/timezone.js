import { SECOND_MS, MINUTE_MS } from './time-units.js';

// The time zone dates are typed in. Everything stored and sent is UTC; this zone only decides how
// the date fields read and show it. It starts as the browser's own zone and is not remembered.

/** The browser's own time zone, e.g. "Europe/Madrid". */
export const LOCAL_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

let currentZone = LOCAL_ZONE;

/** @returns {string} the zone dates are currently typed in */
export function getZone() {
  return currentZone;
}

/** @returns {boolean} true when dates are typed in the browser's own zone */
export function isLocalZone() {
  return currentZone === LOCAL_ZONE;
}

/**
 * @param {string} zone one of listZones()
 * @returns {void}
 */
export function setZone(zone) {
  currentZone = zone;
}

/** @returns {string[]} every zone the browser knows, the browser's own first, UTC included */
export function listZones() {
  const all = Intl.supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([LOCAL_ZONE, 'UTC', ...all])];
}

const clockFormatters = new Map(); // one formatter per zone, built on first use

/**
 * @param {string} zone an IANA time zone
 * @returns {Intl.DateTimeFormat} formats an instant as the numbers on the clock and calendar of that zone
 */
function clockFormatter(zone) {
  if (!clockFormatters.has(zone)) {
    clockFormatters.set(zone, new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }));
  }
  return clockFormatters.get(zone);
}

/**
 * The wall clock of `zone` at `ms`, read as if it were UTC (so the difference to `ms` is the zone's offset).
 * @param {number} ms milliseconds since the epoch
 * @param {string} zone an IANA time zone
 * @returns {number} milliseconds since the epoch, whole seconds
 */
function wallClockAsUtc(ms, zone) {
  const parts = clockFormatter(zone).formatToParts(new Date(ms));
  const numbers = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const { year, month, day, hour, minute, second } = numbers;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

/**
 * How far `zone`'s clock is ahead of UTC at the instant `ms`.
 * @param {number} ms milliseconds since the epoch
 * @param {string} zone an IANA time zone
 * @returns {number} the offset in milliseconds (negative west of Greenwich)
 */
function offsetAt(ms, zone) {
  const wholeSeconds = Math.floor(ms / SECOND_MS) * SECOND_MS;
  return wallClockAsUtc(ms, zone) - wholeSeconds;
}

/** How much of an ISO string a `datetime-local` field takes: "YYYY-MM-DDTHH:mm". */
const INPUT_LENGTH = 16;

/**
 * An instant as a `datetime-local` value ("YYYY-MM-DDTHH:mm") on the wall clock of `zone`.
 * @param {string} utc ISO UTC string
 * @param {string} [zone] an IANA time zone (the one in use, unless given)
 * @returns {string} empty when `utc` is empty or invalid
 */
export function utcToInput(utc, zone = currentZone) {
  const ms = Date.parse(utc);
  if (Number.isNaN(ms)) return '';
  return new Date(wallClockAsUtc(ms, zone)).toISOString().slice(0, INPUT_LENGTH);
}

/**
 * The instant a `datetime-local` value means on the wall clock of the zone in use. In the hour that daylight
 * saving repeats, the first one is taken; in the hour it skips, the time moves forward.
 * @param {string} input "YYYY-MM-DDTHH:mm"
 * @returns {string} ISO UTC string, empty when `input` is empty or invalid
 */
export function inputToUtc(input) {
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(input || '');
  if (!match) return '';
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  // The offset depends on the instant, which is what we are after: a first guess gets near enough to know it.
  const guess = wallClock - offsetAt(wallClock, currentZone);
  return new Date(wallClock - offsetAt(guess, currentZone)).toISOString();
}

/**
 * @param {string} utc ISO UTC string
 * @returns {number | null} Unix seconds, or null when empty or invalid
 */
export function utcToUnix(utc) {
  const ms = Date.parse(utc);
  return Number.isNaN(ms) ? null : Math.floor(ms / SECOND_MS);
}

/**
 * The other way round.
 * @param {number} seconds Unix seconds
 * @returns {string} ISO UTC string
 */
export function unixToUtc(seconds) {
  return new Date(seconds * SECOND_MS).toISOString();
}

/** @returns {string} the current minute, as an ISO UTC string */
export function nowUtc() {
  const minutes = Math.floor(Date.now() / MINUTE_MS);
  return new Date(minutes * MINUTE_MS).toISOString();
}

// Where each abbreviation is the usual one: EST/PST in the US, CET/CEST and BST in Europe, AEST in
// Australia, IST in India. A zone reads as plain "GMT+9" in locales that have no name for it.
const ABBREVIATION_LOCALES = ['en-US', 'en-GB', 'en-AU', 'en-IN'];
const WINTER = new Date(Date.UTC(2026, 0, 15));
const SUMMER = new Date(Date.UTC(2026, 6, 15));

// The browser lists some zones under their old names; people search for the current ones.
const RENAMED = {
  'Asia/Calcutta': 'kolkata', 'Asia/Katmandu': 'kathmandu', 'Asia/Saigon': 'ho chi minh', 'Asia/Rangoon': 'yangon',
  'Europe/Kiev': 'kyiv', 'America/Buenos_Aires': 'buenos aires', 'Atlantic/Faeroe': 'faroe', 'Pacific/Truk': 'chuuk',
};

// Abbreviations the browser's English names do not have (they read "GMT+9"), for the zones people
// look up most. Where a zone lists an old name too, both are here.
const COMMON_ABBREVIATIONS = {
  'Asia/Tokyo': ['jst'], 'Asia/Seoul': ['kst'], 'Asia/Hong_Kong': ['hkt'], 'Asia/Singapore': ['sgt'],
  'Asia/Manila': ['pht'], 'Asia/Jakarta': ['wib'], 'Asia/Makassar': ['wita'], 'Asia/Jayapura': ['wit'],
  'Asia/Karachi': ['pkt'], 'Asia/Shanghai': ['cst'], 'Asia/Taipei': ['cst'], 'Asia/Bangkok': ['ict'],
  'Asia/Saigon': ['ict'], 'Asia/Ho_Chi_Minh': ['ict'], 'Asia/Dubai': ['gst'], 'Asia/Tehran': ['irst', 'irdt'],
  'Asia/Jerusalem': ['ist', 'idt'], 'Europe/Moscow': ['msk'], 'Europe/Istanbul': ['trt'],
  'Africa/Johannesburg': ['sast'], 'Africa/Lagos': ['wat'], 'Africa/Nairobi': ['eat'], 'Africa/Maputo': ['cat'],
  'America/Sao_Paulo': ['brt'], 'America/Buenos_Aires': ['art'], 'America/Argentina/Buenos_Aires': ['art'],
  'America/Bogota': ['cot'], 'America/Lima': ['pet'], 'America/Santiago': ['clt', 'clst'],
  'Pacific/Auckland': ['nzst', 'nzdt'], 'Pacific/Honolulu': ['hst'],
};

/**
 * The zone-name part ("CET", "GMT+9"...) of a date formatted with `formatter`.
 * @param {Intl.DateTimeFormat} formatter a formatter that includes timeZoneName
 * @param {Date} date
 * @returns {string} '' when there is none
 */
function zoneNameIn(formatter, date) {
  const parts = formatter.formatToParts(date);
  return parts.find(part => part.type === 'timeZoneName')?.value ?? '';
}

/** A zone without a name of its own: "GMT+9". */
const NAMELESS_ZONE = /^(GMT|UTC)[+\u2212-]/;

/**
 * @param {string} zone
 * @returns {string[]} its abbreviations in both seasons (EST, EDT, CET, CEST...), lower case
 */
function abbreviationsOf(zone) {
  const abbreviations = new Set();
  for (const locale of ABBREVIATION_LOCALES) {
    const formatter = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' });
    for (const date of [WINTER, SUMMER]) {
      const name = zoneNameIn(formatter, date);
      if (name && !NAMELESS_ZONE.test(name)) abbreviations.add(name.toLowerCase());
    }
  }
  for (const abbreviation of COMMON_ABBREVIATIONS[zone] ?? []) abbreviations.add(abbreviation);
  return [...abbreviations];
}

/**
 * What a zone can be found by besides its name: its abbreviations, its current name when the browser lists an old one,
 * and its UTC offsets in both seasons ("+1", "+2", "+5:30", "-6"). Also the offset it has right now, as shown ("GMT+9").
 * @param {string} zone
 * @returns {{ abbreviations: string[], alias: string, offsets: string[], offset: string }} all but
 *   `offset` lower case
 */
export function zoneTags(zone) {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' });
  const offsets = [WINTER, SUMMER].map((date) => {
    // "GMT+5:30", "GMT-6", or plain "GMT" for offset zero
    const name = zoneNameIn(formatter, date);
    return name.replace(/^GMT/, '').replace('\u2212', '-') || '+0';
  });
  return {
    abbreviations: abbreviationsOf(zone),
    alias: RENAMED[zone] ?? '',
    offsets: [...new Set(offsets)],
    offset: zoneNameIn(formatter, new Date()),
  };
}

/**
 * Whether one search word finds a zone: a word like "+1", "-6", "gmt+9" or "utc-3:30" means exactly
 * that offset; any other word must appear in the name, or start an abbreviation.
 * @param {string} word lower case
 * @param {{ haystack: string, abbreviations: string[], offsets: string[] }} entry `haystack` is the
 *   zone's name (and alias) in lower case
 * @returns {boolean}
 */
export function wordMatchesZone(word, { haystack, abbreviations, offsets }) {
  const offset = word.replace(/^(gmt|utc)(?=[+-]|$)/, '');
  if (/^[+-]\d{1,2}(:\d\d)?$/.test(offset)) {
    return offsets.includes(offset.replace(/^([+-])0(\d)/, '$1$2'));
  }
  if (offset === '') return true; // a bare "gmt" or "utc" narrows nothing
  // Abbreviations only match from their start: "est" is EST, not the end of EEST or CEST.
  return haystack.includes(word) || abbreviations.some(abbreviation => abbreviation.startsWith(word));
}
