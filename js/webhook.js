import { formatDiscordTag } from './timestamps.js';
import { tagPattern, DISCORD_SYNTAX } from './tags.js';
import { isHttpUrl, hexToInt } from './util.js';
import { MAX_EMBEDS, PING_KINDS } from './presets.js';
import { renderDiscordMarkdown } from './discord-markdown.js';

/**
 * A text with its slot tags resolved to Discord timestamps.
 * @param {import('./presets.js').PresetContent} state
 * @param {string} template
 * @returns {string}
 */
function fillTags(state, template) {
  let text = template;
  for (const slot of state.slots) {
    if (!slot.label) continue;
    const defaultStyle = slot.style || state.globalFormat;
    text = text.replace(tagPattern(slot.label), (_, style) => formatDiscordTag(slot, style || defaultStyle));
  }
  return text;
}

const KILOBYTE = 1024;
const MEGABYTE = 1024 * KILOBYTE;

/**
 * @param {number} bytes
 * @returns {string} e.g. "1.2 MB" or "340 KB"
 */
export function formatSize(bytes) {
  if (bytes >= MEGABYTE) return `${(bytes / MEGABYTE).toFixed(1)} MB`;
  const kilobytes = Math.max(1, Math.round(bytes / KILOBYTE));
  return `${kilobytes} KB`;
}

/** The biggest file a webhook accepts (on a server without boosts). */
export const UPLOAD_LIMIT = 10 * MEGABYTE;
/** The upload limit as people read it, e.g. "10 MB". */
export const UPLOAD_LIMIT_TEXT = `${UPLOAD_LIMIT / MEGABYTE} MB`;

/** The most files one message can carry, embed pictures included. */
export const MAX_FILES = 10;

/** What Discord goes by to blur an attached file: its name starts with this. */
export const SPOILER_PREFIX = 'SPOILER_';

/**
 * The name a file attached to the message is sent under: its own, made safe for `attachment://` and
 * unique in the message, with `SPOILER_` in front when Discord should blur it.
 * @param {File} file
 * @param {boolean} spoiler
 * @param {Set<string>} used names already in the message (the new one is added)
 * @returns {string}
 */
function attachmentName(file, spoiler, used) {
  const safe = file.name.replace(/[^\w.-]+/g, '_') || 'file';
  let name = safe;
  for (let number = 2; used.has(name); number++) {
    name = `${number}_${safe}`;
  }
  used.add(name);
  return spoiler ? SPOILER_PREFIX + name : name;
}

/**
 * The name an uploaded embed picture is sent under: plain, so `attachment://` can point at it.
 * @param {File} file
 * @param {number} index which embed it belongs to (0-based)
 * @returns {string} e.g. 'embed-image-1.jpg'
 */
function uploadName(file, index) {
  const subtype = file.type.split('/')[1] || 'png';
  const extension = subtype.replace('jpeg', 'jpg');
  return `embed-image-${index + 1}.${extension}`;
}

/** Discord's text limits: the message, each embed's title and text, and everything in all the embeds together. */
export const LIMITS = { content: 2000, title: 256, description: 4096, embed: 6000 };

/** Message flags a webhook may set (see Discord's Message Flags). */
export const FLAGS = { SUPPRESS_EMBEDS: 1 << 2, SUPPRESS_NOTIFICATIONS: 1 << 12 };

/**
 * How much of the embeds' text is used, as Discord counts it (after the timestamp tags are filled in).
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {{ embeds: { title: number, description: number }[], total: number }} per embed, and all of them together
 */
export function embedCounts({ embeds = [] }) {
  const counts = embeds.map(({ title = '', description = '' }) => ({
    title: title.length,
    description: description.length,
  }));
  const total = counts.reduce((sum, { title, description }) => sum + title + description, 0);
  return { embeds: counts, total };
}

/**
 * @param {string} part what is counted, e.g. 'The message'
 * @param {number} length
 * @param {number} limit
 * @returns {string} the sentence that says it is too long; '' when it fits
 */
function lengthProblem(part, length, limit) {
  return length > limit ? `${part} is ${length} characters (Discord's limit is ${limit}).` : '';
}

/**
 * What is too long in this payload, in words; '' when it all fits.
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {string}
 */
export function limitProblem(payload) {
  const { content, files = [], sources = [] } = payload;
  if (files.length > MAX_FILES) {
    return `The message has ${files.length} files (Discord's limit is ${MAX_FILES}, embed pictures included).`;
  }
  const contentProblem = lengthProblem('The message', content.length, LIMITS.content);
  if (contentProblem) return contentProblem;

  const { embeds, total } = embedCounts(payload);
  for (const [index, { title, description }] of embeds.entries()) {
    const owner = embeds.length > 1 ? `Embed ${sources[index] + 1}'s` : 'The embed';
    const embedProblem = lengthProblem(`${owner} title`, title, LIMITS.title)
      || lengthProblem(`${owner} text`, description, LIMITS.description);
    if (embedProblem) return embedProblem;
  }
  if (total > LIMITS.embed) {
    return `The embeds are ${total} characters in total (Discord's limit is ${LIMITS.embed}).`;
  }
  return '';
}

/**
 * One embed as Discord takes it, or null when it has nothing to show. Empty fields are left out.
 * @param {import('./presets.js').PresetContent} state for the timestamp tags
 * @param {import('./presets.js').EmbedData} data
 * @param {{ name: string, file: File } | null} upload a picture picked for it (wins over the image link)
 */
function buildEmbed(state, data, upload) {
  const title = data.title.trim();
  const description = fillTags(state, data.description);
  const image = data.image.trim();
  const hasImage = Boolean(upload) || isHttpUrl(image);
  if (!title && !description.trim() && !hasImage) return null;

  const embed = { color: hexToInt(data.color) };
  if (title) embed.title = title;
  // The link belongs to the title: without a title there is nothing to click.
  const url = data.url.trim();
  if (title && isHttpUrl(url)) embed.url = url;
  if (description.trim()) embed.description = description;
  if (upload) embed.image = { url: `attachment://${upload.name}` };
  else if (hasImage) embed.image = { url: image };
  return embed;
}

/** The `sources` entry of an embed the app added for a picture link in the message. */
export const PICTURE = -1;
/** The bar beside those embeds: a plain grey. */
const PICTURE_COLOR = 0x4e5058;

/**
 * The addresses of the pictures linked in a message, each one once.
 * @param {{ url: string }[]} images from renderDiscordMarkdown()
 * @returns {string[]}
 */
function pictureUrls(images) {
  const urls = images.map(image => image.url);
  return [...new Set(urls)];
}

/**
 * The embeds that have something in them, with the pictures uploaded for them.
 * @param {Parameters<typeof buildWebhookPayload>[0]} state
 * @returns {{ embeds: object[], files: { name: string, file: File }[], sources: number[] }} sources: which of
 *   `state.embeds` each one is
 */
function buildEmbeds(state) {
  const embeds = [];
  const files = [];
  const sources = [];
  state.embeds.forEach((data, index) => {
    const upload = data.file ? { name: uploadName(data.file, index), file: data.file } : null;
    const embed = buildEmbed(state, data, upload);
    if (!embed) return;
    embeds.push(embed);
    sources.push(index);
    if (upload) files.push(upload);
  });
  return { embeds, files, sources };
}

/**
 * Discord doesn't preview picture links in a message that has embeds: an embed for each, while there is room.
 * @param {string} content the message, tags filled in
 * @param {number} embedCount how many embeds it has already
 * @returns {object[]}
 */
function buildPictureEmbeds(content, embedCount) {
  const { images } = renderDiscordMarkdown(content);
  const shownUrls = pictureUrls(images).slice(0, MAX_EMBEDS - embedCount);
  return shownUrls.map(url => ({ color: PICTURE_COLOR, image: { url } }));
}

/**
 * @param {import('./presets.js').PresetContent} state
 * @returns {number} the message's FLAGS, combined
 */
function messageFlags({ silent, hidePreviews }) {
  let flags = 0;
  if (silent) flags |= FLAGS.SUPPRESS_NOTIFICATIONS;
  if (hidePreviews) flags |= FLAGS.SUPPRESS_EMBEDS;
  return flags;
}

/**
 * The JSON body posted to a webhook (and what the preview shows): the main text, the embeds that have
 * something in them, the message flags and who may be pinged.
 * An embed's uploaded picture (its `file`) travels in `files` and the embed points at it. `sources` says
 * which of `state.embeds` each sent embed is (empty ones are skipped); like `files`, it is not posted as JSON.
 * The embeds made for picture links in the message (PICTURE in `sources`) go before the others.
 * Files attached to the message (`state.attachments`) go in `files` too, marked `attached`.
 * @param {import('./presets.js').PresetContent & {
 *   embeds: (import('./presets.js').EmbedData & { file?: File | null })[],
 *   attachments: { file: File, spoiler: boolean }[] }} state
 * @returns {{ content: string, embeds?: object[], files?: { name: string, file: File, attached?: boolean }[],
 *   sources?: number[], flags?: number, allowed_mentions?: { parse: import('./presets.js').PingKind[] } }}
 */
export function buildWebhookPayload(state) {
  const payload = { content: fillTags(state, state.template) };
  const { embeds, files, sources } = buildEmbeds(state);
  if (embeds.length) {
    const pictures = state.hidePreviews ? [] : buildPictureEmbeds(payload.content, embeds.length);
    payload.embeds = [...pictures, ...embeds];
    payload.sources = [...pictures.map(() => PICTURE), ...sources];
  }
  // Files attached to the message itself: Discord shows those no embed points at under the text.
  const usedNames = new Set(files.map(file => file.name));
  for (const { file, spoiler } of state.attachments) {
    files.push({ name: attachmentName(file, spoiler, usedNames), file, attached: true });
  }
  if (files.length) payload.files = files;

  const flags = messageFlags(state);
  if (flags) payload.flags = flags;
  // Left out when everything may ping: that is Discord's default anyway.
  if (state.pings.length < PING_KINDS.length) payload.allowed_mentions = { parse: state.pings };
  return payload;
}

/**
 * Who a post is sent to, and as whom.
 * @typedef {object} WebhookTarget
 * @property {string} url the webhook URL (a secret)
 * @property {string} [username] display name override (empty: the webhook's own)
 * @property {string} [avatarUrl] avatar image override, http(s) only (empty: the webhook's own)
 */

/** The longest display name a post can have; Discord refuses a longer one. */
const MAX_USERNAME = 80;

/**
 * The payload as one target should receive it: the shared message plus its own name and avatar.
 * @param {object} payload
 * @param {WebhookTarget} target
 * @returns {object}
 */
function payloadFor(payload, { username, avatarUrl }) {
  const body = { ...payload };
  if (username) body.username = username.slice(0, MAX_USERNAME);
  if (isHttpUrl(avatarUrl)) body.avatar_url = avatarUrl;
  return body;
}

/**
 * The request that posts a message: plain JSON or, with files, a form with that JSON in `payload_json` and each file
 * next to it.
 * @param {object} json the message as Discord takes it
 * @param {{ name: string, file: File }[]} files
 * @returns {RequestInit}
 */
function postRequest(json, files) {
  if (!files.length) {
    return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) };
  }
  const attachments = files.map(({ name }, id) => ({ id, filename: name }));
  const form = new FormData();
  form.append('payload_json', JSON.stringify({ ...json, attachments }));
  files.forEach(({ name, file }, index) => form.append(`files[${index}]`, file, name));
  return { method: 'POST', body: form };
}

/**
 * Posts one message to one webhook. Rejects with a message fit to show when it fails.
 * @param {string} webhookUrl
 * @param {object} payload the message as Discord takes it, plus `files` to upload next to it
 * @param {{ name: string, file: File }[]} [payload.files]
 * @returns {Promise<void>}
 */
async function postWebhookPayload(webhookUrl, { files = [], sources, ...json }) {
  const request = postRequest(json, files);
  let response;
  try {
    response = await fetch(webhookUrl, request);
  } catch (error) {
    throw new Error('Could not reach Discord: check your connection and the webhook URL.', { cause: error });
  }
  if (!response.ok) throw new Error(await failureText(response));
}

/**
 * Why Discord refused a post, in words (Discord's reply carries the details as JSON).
 * @param {Response} response a reply that is not ok
 * @returns {Promise<string>}
 */
async function failureText(response) {
  const { status } = response;
  // Not every refusal comes with JSON (a proxy answers with a page): the status alone says enough then.
  const details = await response.json().catch(() => ({}));
  switch (status) {
    case 400: return `Discord refused the message${details.message ? `: ${details.message}` : '.'}`;
    case 401:
    case 403: return 'The webhook URL is wrong (its token does not match).';
    case 404: return 'This webhook no longer exists (it was deleted, or the URL is wrong).';
    case 413: return 'The uploaded picture is too big for this server.';
    case 429: return `Too many posts at once: wait ${Math.ceil(details.retry_after ?? 1)} s and retry.`;
    default: return status >= 500
      ? `Discord is having problems (error ${status}): try again later.`
      : `Discord answered with error ${status}.`;
  }
}

/**
 * Posts the payload to every target in parallel, each under its own name and avatar. Resolves to
 * one entry per target, in order: null when it was delivered, the Error when it was not.
 * @param {WebhookTarget[]} targets
 * @param {object} payload
 * @returns {Promise<(Error | null)[]>}
 */
export async function postToTargets(targets, payload) {
  const posts = targets.map(target => postWebhookPayload(target.url, payloadFor(payload, target)));
  const results = await Promise.allSettled(posts);
  return results.map(result => (result.status === 'fulfilled' ? null : result.reason));
}

// Mentions that notify someone, by the `allowed_mentions` kind that lets them: the same patterns the preview and the
// editor use.
const PINGS = { everyone: DISCORD_SYNTAX.everyone, roles: DISCORD_SYNTAX.role, users: DISCORD_SYNTAX.user };

/**
 * What a message would notify when posted: everyone, a role, or named people, as far as its
 * `allowed_mentions` lets them. Only the message text pings; embeds never do, so they are not looked at.
 * @param {{ content?: string, allowed_mentions?: { parse: string[] } }} payload
 * @returns {string[]} the distinct mentions that will ping, e.g. ['@everyone', '<@&123>']
 */
export function findPings({ content = '', allowed_mentions: allowed }) {
  const kinds = PING_KINDS.filter(kind => !allowed || allowed.parse.includes(kind));
  if (!kinds.length) return [];
  const sources = kinds.map(kind => PINGS[kind]);
  const pattern = new RegExp(sources.join('|'), 'g');
  return [...new Set(content.match(pattern) ?? [])];
}

/**
 * What sending would do that is easy to miss, as sentences: who gets pinged, embeds a spoilered link hides,
 * and picture links that won't show.
 * Shown under the message editor.
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {string[]} empty when there is nothing to point out
 */
export function messageWarnings(payload) {
  const warnings = [];
  const pings = findPings(payload);
  if (pings.length) {
    const isSilent = payload.flags & FLAGS.SUPPRESS_NOTIFICATIONS;
    const silently = isSilent ? ' (silently: no push or desktop notification)' : '';
    warnings.push(`This message will mention: ${pings.join(', ')}${silently}.`);
  }
  if (payload.embeds?.length && !(payload.flags & FLAGS.SUPPRESS_EMBEDS)) {
    const { images, spoilerLink } = renderDiscordMarkdown(payload.content);
    if (spoilerLink) {
      warnings.push('A link in the message is inside a spoiler, so Discord hides every embed behind a spoiler too.');
    }
    const shownCount = payload.sources.filter(source => source === PICTURE).length;
    const leftOut = pictureUrls(images).length - shownCount;
    if (leftOut) {
      warnings.push(`${leftOut} picture link(s) in the message won't show as pictures: with embeds, each one takes `
        + `an embed, and Discord allows ${MAX_EMBEDS}.`);
    }
  }
  return warnings;
}
