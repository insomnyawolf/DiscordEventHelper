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
    text = text.replace(tagPattern(slot.label), (_, styleCode) =>
      formatDiscordTag(slot, styleCode || slot.style || state.globalFormat));
  }
  return text;
}

/** The biggest file a webhook accepts (on a server without boosts). */
export const UPLOAD_LIMIT = 10 * 1024 * 1024;
/** The upload limit as people read it, e.g. "10 MB". */
export const UPLOAD_LIMIT_TEXT = `${UPLOAD_LIMIT / 1024 / 1024} MB`;

/** The most files one message can carry, embed pictures included. */
export const MAX_FILES = 10;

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
  for (let n = 2; used.has(name); n++) name = `${n}_${safe}`;
  used.add(name);
  return `${spoiler ? 'SPOILER_' : ''}${name}`;
}

/**
 * The name an uploaded embed picture is sent under: plain, so `attachment://` can point at it.
 * @param {File} file
 * @param {number} index which embed it belongs to (0-based)
 * @returns {string} e.g. 'embed-image-1.jpg'
 */
function uploadName(file, index) {
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  return `embed-image-${index + 1}.${ext}`;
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
  const counts = embeds.map(e => ({ title: e.title?.length ?? 0, description: e.description?.length ?? 0 }));
  return { embeds: counts, total: counts.reduce((sum, c) => sum + c.title + c.description, 0) };
}

/**
 * What is too long in this payload, in words; '' when it all fits.
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {string}
 */
export function limitProblem(payload) {
  const { content, embeds = [], files = [], sources } = payload;
  if (files.length > MAX_FILES) return `The message has ${files.length} files (Discord's limit is ${MAX_FILES}, embed pictures included).`;
  if (content.length > LIMITS.content) return `The message is ${content.length} characters (Discord's limit is ${LIMITS.content}).`;
  const { embeds: counts, total } = embedCounts(payload);
  const name = (i) => (embeds.length > 1 ? `Embed ${(sources?.[i] ?? i) + 1}'s` : 'The embed');
  for (const [i, { title, description }] of counts.entries()) {
    if (title > LIMITS.title) return `${name(i)} title is ${title} characters (Discord's limit is ${LIMITS.title}).`;
    if (description > LIMITS.description) return `${name(i)} text is ${description} characters (Discord's limit is ${LIMITS.description}).`;
  }
  if (total > LIMITS.embed) return `The embeds are ${total} characters in total (Discord's limit is ${LIMITS.embed}).`;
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
 * @param {string} content
 * @returns {string[]}
 */
function linkedPictures(content) {
  return [...new Set(renderDiscordMarkdown(content).images.map(image => image.url))];
}

/**
 * The JSON body posted to a webhook (and what the preview shows): the main text, the embeds that have
 * something in them, the message flags and who may be pinged.
 * An embed's uploaded picture (its `file`) travels in `files` and the embed points at it. `sources` says
 * which of `state.embeds` each sent embed is (empty ones are skipped); like `files`, it is not posted as JSON.
 * Discord doesn't preview picture links in a message that has embeds, so each gets an embed of its own (PICTURE in
 * `sources`), before the others and only while there is room.
 * Files attached to the message (`state.attachments`) go in `files` too, marked `attached`.
 * @param {import('./presets.js').PresetContent & { embeds: (import('./presets.js').EmbedData & { file?: File | null })[] }} state
 * @returns {{ content: string, embeds?: object[], files?: { name: string, file: File }[], sources?: number[],
 *   flags?: number, allowed_mentions?: { parse: import('./presets.js').PingKind[] } }}
 */
export function buildWebhookPayload(state) {
  const payload = { content: fillTags(state, state.template) };
  const embeds = [];
  const files = [];
  const sources = [];
  state.embeds.forEach((data, i) => {
    const upload = data.file ? { name: uploadName(data.file, i), file: data.file } : null;
    const embed = buildEmbed(state, data, upload);
    if (!embed) return;
    embeds.push(embed);
    sources.push(i);
    if (upload) files.push(upload);
  });
  if (embeds.length) {
    const pictures = state.hidePreviews ? [] : linkedPictures(payload.content).slice(0, MAX_EMBEDS - embeds.length);
    payload.embeds = [...pictures.map(url => ({ color: PICTURE_COLOR, image: { url } })), ...embeds];
    payload.sources = [...pictures.map(() => PICTURE), ...sources];
  }
  // Files attached to the message itself: Discord shows those no embed points at under the text.
  const used = new Set(files.map(f => f.name));
  for (const { file, spoiler } of state.attachments) {
    files.push({ name: attachmentName(file, spoiler, used), file, attached: true });
  }
  if (files.length) payload.files = files;

  const flags = (state.silent ? FLAGS.SUPPRESS_NOTIFICATIONS : 0) | (state.hidePreviews ? FLAGS.SUPPRESS_EMBEDS : 0);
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

/**
 * The payload as one target should receive it: the shared message plus its own name and avatar.
 * @param {object} payload
 * @param {WebhookTarget} target
 * @returns {object}
 */
function payloadFor(payload, { username, avatarUrl }) {
  const body = { ...payload };
  if (username) body.username = username.slice(0, 80);
  if (isHttpUrl(avatarUrl)) body.avatar_url = avatarUrl;
  return body;
}

/**
 * Posts one message to one webhook. Rejects with a message fit to show when it fails.
 * @param {string} webhookUrl
 * @param {object} payload the message as Discord takes it, plus `files` to upload next to it
 * @param {{ name: string, file: File }[]} [payload.files]
 * @returns {Promise<void>}
 */
async function postWebhookPayload(webhookUrl, { files, sources, ...json }) {
  // With files the post is a form: the JSON goes in `payload_json`, each file next to it.
  let body = JSON.stringify(json);
  let headers = { 'Content-Type': 'application/json' };
  if (files?.length) {
    body = new FormData();
    body.append('payload_json', JSON.stringify({ ...json, attachments: files.map((f, id) => ({ id, filename: f.name })) }));
    files.forEach((f, i) => body.append(`files[${i}]`, f.file, f.name));
    headers = {};
  }
  let res;
  try {
    res = await fetch(webhookUrl, { method: 'POST', headers, body });
  } catch {
    throw new Error('Could not reach Discord: check your connection and the webhook URL.');
  }
  if (!res.ok) throw new Error(await failureText(res));
}

/**
 * Why Discord refused a post, in words (Discord's reply carries the details as JSON).
 * @param {Response} res a reply that is not ok
 * @returns {Promise<string>}
 */
async function failureText(res) {
  const data = await res.json().catch(() => ({}));
  switch (res.status) {
    case 400: return `Discord refused the message${data.message ? `: ${data.message}` : '.'}`;
    case 401:
    case 403: return 'The webhook URL is wrong (its token does not match).';
    case 404: return 'This webhook no longer exists (it was deleted, or the URL is wrong).';
    case 413: return 'The uploaded picture is too big for this server.';
    case 429: return `Too many posts at once: wait ${Math.ceil(data.retry_after ?? 1)} s and retry.`;
    default: return res.status >= 500
      ? `Discord is having problems (error ${res.status}): try again later.`
      : `Discord answered with error ${res.status}.`;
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
  const results = await Promise.allSettled(targets.map(t => postWebhookPayload(t.url, payloadFor(payload, t))));
  return results.map(r => (r.status === 'fulfilled' ? null : r.reason));
}

// Mentions that notify someone, by the `allowed_mentions` kind that lets them: the same patterns the preview and the editor use.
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
  const pattern = new RegExp(kinds.map(kind => PINGS[kind]).join('|'), 'g');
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
    const silently = payload.flags & FLAGS.SUPPRESS_NOTIFICATIONS ? ' (silently: no push or desktop notification)' : '';
    warnings.push(`This message will mention: ${pings.join(', ')}${silently}.`);
  }
  const embedsShown = payload.embeds?.length && !(payload.flags & FLAGS.SUPPRESS_EMBEDS);
  // Without a || there is no spoiler to look for.
  if (embedsShown && payload.content.includes('||') && renderDiscordMarkdown(payload.content).spoilerLink) {
    warnings.push('A link in the message is inside a spoiler, so Discord hides every embed behind a spoiler too.');
  }
  if (embedsShown) {
    const left = linkedPictures(payload.content).length - payload.sources.filter(source => source === PICTURE).length;
    if (left) warnings.push(`${left} picture link(s) in the message won't show as pictures: with embeds, each one takes an embed, and Discord allows ${MAX_EMBEDS}.`);
  }
  return warnings;
}
