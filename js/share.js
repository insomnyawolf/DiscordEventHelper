import { normalizePreset, PING_KINDS } from './presets.js';
import { DEFAULT_FORMAT, DEFAULT_COLOR } from './defaults.js';
import { utcToUnix, unixToUtc } from './timezone.js';
import { pageLink, takeFragment } from './util.js';

/**
 * Drops trailing empty cells (keeping the first) so links stay short.
 * @param {any[]} row
 * @returns {any[]}
 */
function trimTrailing(row) {
  while (row.length > 1 && !row.at(-1)) row.pop();
  return row;
}

// Edit links: `#v<version>=<data>`. The data is the template in a compact shape (see `pack`),
// deflated, then base64url. The fragment never leaves the browser. A new shape gets a new version.
const LINK_VERSION = 1;
const LINK_PATTERN = /^#v(\d+)=(.*)$/;

/**
 * Runs bytes through a (de)compression stream.
 * @param {Uint8Array} bytes
 * @param {CompressionStream | DecompressionStream} stream
 * @returns {Promise<ArrayBuffer>}
 */
function pipeThrough(bytes, stream) {
  const output = new Blob([bytes]).stream().pipeThrough(stream);
  return new Response(output).arrayBuffer();
}

/**
 * Bytes as base64url: URL-safe characters and no padding, so they can sit in a link as they are.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function toBase64Url(bytes) {
  // In slices: spreading a large array into fromCharCode overflows the call stack.
  const sliceSize = 0x8000;
  let binary = '';
  for (let start = 0; start < bytes.length; start += sliceSize) {
    binary += String.fromCharCode(...bytes.subarray(start, start + sliceSize));
  }
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/**
 * The bytes back from `toBase64Url`'s text.
 * @param {string} text
 * @returns {Uint8Array}
 */
function fromBase64Url(text) {
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

/**
 * A value as short link-safe text: JSON, deflated, then base64url.
 * @param {any} value anything JSON can hold
 * @returns {Promise<string>}
 */
async function compress(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const deflated = await pipeThrough(bytes, new CompressionStream('deflate-raw'));
  return toBase64Url(new Uint8Array(deflated));
}

/**
 * The value back from `compress`'s text. Rejects when the text is damaged.
 * @param {string} text
 * @returns {Promise<any>}
 */
async function decompress(text) {
  const inflated = await pipeThrough(fromBase64Url(text), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(inflated));
}

/** How a slot's mode is written in a link. */
const FIXED = 0;
const RELATIVE = 1;
/** Stands for the slot counted from when there is none. */
const NO_REFERENCE = -1;

/**
 * @param {import('./presets.js').EmbedData} embed
 * @returns {string[]} `[title, description, color, image, url]`
 */
function packEmbed({ title, description, color, image, url }) {
  const ownColor = color === DEFAULT_COLOR ? '' : color;
  return trimTrailing([title, description, ownColor, image, url]);
}

/**
 * @param {any[]} row what `packEmbed` made
 * @returns {Partial<import('./presets.js').EmbedData>}
 */
function unpackEmbed([title, description, color, image, url]) {
  return { title, description, color, image, url };
}

/**
 * @param {import('./presets.js').SlotData} slot
 * @param {Map<string, number>} indexById where each slot is in the list
 * @returns {any[]} `[label, FIXED, unixSeconds, 0, style]` or `[label, RELATIVE, referenceIndex, offsetMinutes, style]`
 */
function packSlot({ label, mode, utc, refId, offsetMinutes, style }, indexById) {
  if (mode === 'relative') {
    const referenceIndex = indexById.get(refId) ?? NO_REFERENCE;
    return trimTrailing([label, RELATIVE, referenceIndex, offsetMinutes, style]);
  }
  const unixSeconds = utcToUnix(utc) ?? 0;
  return trimTrailing([label, FIXED, unixSeconds, 0, style]);
}

/**
 * The id a slot from a link gets: links don't carry the ids.
 * @param {number} index
 * @returns {string}
 */
function slotIdAt(index) {
  return `t${index + 1}`;
}

/**
 * @param {any[]} row what `packSlot` made
 * @param {number} index
 * @returns {Partial<import('./presets.js').SlotData>}
 */
function unpackSlot([label, mode = FIXED, target = 0, offsetMinutes = 0, style = ''], index) {
  const id = slotIdAt(index);
  if (mode === RELATIVE) {
    const refId = target >= 0 ? slotIdAt(target) : '';
    return { id, label, mode: 'relative', refId, offsetMinutes, style };
  }
  const utc = target ? unixToUtc(target) : '';
  return { id, label, mode: 'fixed', utc, style };
}

/**
 * The template in as few characters as possible: one-letter keys, nothing that is empty or the
 * default, and each embed and slot as a row (see `packEmbed`, `packSlot`) with the trailing empty values cut off.
 * Pings travel as the first letters of the kinds allowed ('er' = everyone and roles), only when some are off.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} content
 * @returns {object} the packed shape, ready for `compress`
 */
function pack({ presetName, template, globalFormat, embeds, silent, hidePreviews, pings, slots }) {
  const indexById = new Map(slots.map((slot, index) => [slot.id, index]));
  const pingLetters = pings.map(kind => kind[0]).join('');
  return { // undefined keys vanish in JSON
    n: presetName || undefined,
    m: template || undefined,
    g: globalFormat === DEFAULT_FORMAT ? undefined : globalFormat,
    E: embeds.length ? embeds.map(packEmbed) : undefined,
    q: silent ? 1 : undefined,
    h: hidePreviews ? 1 : undefined,
    p: pings.length < PING_KINDS.length ? pingLetters : undefined,
    s: slots.length ? slots.map(slot => packSlot(slot, indexById)) : undefined,
  };
}

/**
 * The other way round: a full template (plus its name) from `pack`'s shape.
 * @param {Record<string, any>} packed what `pack` made
 * @returns {import('./presets.js').PresetContent & { name: string }}
 */
function unpack(packed) {
  const { n: name, m: template, g: globalFormat, q: silent, h: hidePreviews, p: pingLetters } = packed;
  const { E: embedRows = [], s: slotRows = [] } = packed;
  // Without letters every kind is allowed, the default.
  const pings = pingLetters === undefined ? undefined : PING_KINDS.filter(kind => pingLetters.includes(kind[0]));
  const content = normalizePreset({
    template,
    globalFormat,
    embeds: embedRows.map(unpackEmbed),
    silent,
    hidePreviews,
    pings,
    slots: slotRows.map(unpackSlot),
  });
  return { name: name || '', ...content };
}

/**
 * The preset name travels with the link so the receiver can merge into / create that preset.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} state
 * @returns {Promise<string>} a link ending in `#v1=<compressed template>`
 */
export async function buildTemplateEditUrl(state) {
  const data = await compress(pack(state));
  return pageLink(`v${LINK_VERSION}=${data}`);
}

/**
 * The template in the page's edit link (#v1=), taken out of the address bar.
 * @returns {Promise<{ shared?: import('./presets.js').PresetContent & { name: string }, problem?: string }>}
 *   `problem` says why a link can't be opened; empty when there is no link
 */
export async function takeSharedTemplate() {
  const match = takeFragment(LINK_PATTERN);
  if (!match) return {};

  const [, versionText, data] = match;
  const version = Number(versionText);
  if (version !== LINK_VERSION) {
    const age = version > LINK_VERSION ? 'newer' : 'different';
    return { problem: `This edit link is from a ${age} version of the page, so it can't be opened here.` };
  }
  try {
    return { shared: unpack(await decompress(data)) };
  } catch (error) {
    console.error('Could not read the edit link:', error);
    return { problem: 'This edit link is damaged or incomplete (it may have been cut off when copied).' };
  }
}
