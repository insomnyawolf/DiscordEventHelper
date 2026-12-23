import { normalizePreset, PING_KINDS } from './presets.js';
import { DEFAULT_FORMAT, DEFAULT_COLOR } from './defaults.js';
import { utcToUnix } from './timezone.js';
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
async function pipeThrough(bytes, stream) {
  const writer = stream.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Response(stream.readable).arrayBuffer();
}

/**
 * Bytes as base64url: URL-safe characters and no padding, so they can sit in a link as they are.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function toBase64Url(bytes) {
  // In slices: spreading a large array into fromCharCode overflows the call stack.
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/**
 * The bytes back from `toBase64Url`'s text.
 * @param {string} text
 * @returns {Uint8Array}
 */
function fromBase64Url(text) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}

/**
 * A value as short link-safe text: JSON, deflated, then base64url.
 * @param {any} obj anything JSON can hold
 * @returns {Promise<string>}
 */
async function compress(obj) {
  const buf = await pipeThrough(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('deflate-raw'));
  return toBase64Url(new Uint8Array(buf));
}

/**
 * The value back from `compress`'s text. Rejects when the text is damaged.
 * @param {string} text
 * @returns {Promise<any>}
 */
async function decompress(text) {
  const buf = await pipeThrough(fromBase64Url(text), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(buf));
}

/**
 * The template in as few characters as possible: one-letter keys, nothing that is empty or the
 * default, each embed as `[title, description, color, image, url]` and each slot as
 * `[label, mode, a, b, style]`, both with the trailing empty values cut off. Pings travel as the
 * first letters of the kinds allowed ('er' = everyone and roles), only when some are off. Slots:
 * fixed `[label, 0, unixSeconds]`, relative `[label, 1, referenceIndex, offsetMinutes]`.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} s
 * @returns {object} the packed shape, ready for `compress`
 */
function pack(s) {
  const index = new Map(s.slots.map((slot, i) => [slot.id, i]));
  return { // undefined keys vanish in JSON
    n: s.presetName || undefined,
    m: s.template || undefined,
    g: s.globalFormat !== DEFAULT_FORMAT ? s.globalFormat : undefined,
    E: s.embeds.length ? s.embeds.map(e => trimTrailing(
      [e.title, e.description, e.color !== DEFAULT_COLOR ? e.color : '', e.image, e.url])) : undefined,
    q: s.silent ? 1 : undefined,
    h: s.hidePreviews ? 1 : undefined,
    p: s.pings.length < PING_KINDS.length ? s.pings.map(k => k[0]).join('') : undefined,
    s: s.slots.length ? s.slots.map(slot => {
      const relative = slot.mode === 'relative';
      return trimTrailing(relative
        ? [slot.label, 1, index.get(slot.refId) ?? -1, slot.offsetMinutes, slot.style]
        : [slot.label, 0, utcToUnix(slot.utc) ?? 0, 0, slot.style]);
    }) : undefined,
  };
}

/**
 * The other way round: a full template (plus its name) from `pack`'s shape.
 * @param {Record<string, any>} p what `pack` made
 * @returns {import('./presets.js').PresetContent & { name: string }}
 */
function unpack(p) {
  const id = (i) => `t${i + 1}`;
  return {
    name: p.n || '',
    ...normalizePreset({
      template: p.m,
      globalFormat: p.g,
      embeds: (p.E || []).map(([title, description, color, image, url]) => ({ title, description, color, image, url })),
      silent: p.q,
      hidePreviews: p.h,
      pings: p.p === undefined ? undefined : PING_KINDS.filter(k => p.p.includes(k[0])),
      slots: (p.s || []).map(([label, mode = 0, a = 0, b = 0, style = ''], i) => (mode === 1
        ? { id: id(i), label, mode: 'relative', refId: a >= 0 ? id(a) : '', offsetMinutes: b, style }
        : { id: id(i), label, mode: 'fixed', utc: a ? new Date(a * 1000).toISOString() : '', style })),
    }),
  };
}

/**
 * The preset name travels with the link so the receiver can merge into / create that preset.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} state
 * @returns {Promise<string>} a link ending in `#v1=<compressed template>`
 */
export async function buildTemplateEditUrl(state) {
  return pageLink(`v${LINK_VERSION}=${await compress(pack(state))}`);
}

/**
 * The template in the page's edit link (#v1=), taken out of the address bar.
 * @returns {Promise<{ shared?: import('./presets.js').PresetContent & { name: string }, problem?: string }>}
 *   `problem` says why a link can't be opened; empty when there is no link
 */
export async function takeSharedTemplate() {
  const match = takeFragment(LINK_PATTERN);
  if (!match) return {};

  const version = Number(match[1]);
  if (version !== LINK_VERSION) {
    return { problem: `This edit link is from a ${version > LINK_VERSION ? 'newer' : 'different'} version of the page, so it can't be opened here.` };
  }
  try {
    return { shared: unpack(await decompress(match[2])) };
  } catch {
    return { problem: 'This edit link is damaged or incomplete (it may have been cut off when copied).' };
  }
}
