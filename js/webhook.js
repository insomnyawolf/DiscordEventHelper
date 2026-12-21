import { formatDiscordTag } from './timestamps.js';
import { tagPattern, DISCORD_SYNTAX } from './tags.js';
import { DEFAULT_COLOR_INT } from './defaults.js';
import { isHttpUrl, hexToInt } from './util.js';

/**
 * A text with its slot tags resolved to Discord timestamps.
 * @param {import('./presets.js').PresetContent} state
 * @param {string} [template]
 * @returns {string}
 */
function fillTags(state, template) {
  let text = template || '';
  for (const slot of state.slots) {
    if (!slot.label) continue;
    text = text.replace(tagPattern(slot.label), (_, styleCode) =>
      formatDiscordTag(slot, state.globalFormat, styleCode || slot.style || null));
  }
  return text;
}

/** The biggest file a webhook accepts (on a server without boosts). */
export const UPLOAD_LIMIT = 10 * 1024 * 1024;

/**
 * The name an uploaded embed picture is sent under: plain, so `attachment://` can point at it.
 * @param {File} file
 * @returns {string} e.g. 'embed-image.jpg'
 */
function uploadName(file) {
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  return `embed-image.${ext}`;
}

/** Discord's text limits: the message, the embed's title and text, and everything in the embed together. */
export const LIMITS = { content: 2000, title: 256, description: 4096, embed: 6000 };

/**
 * How much of the embed's text is used, as Discord counts it (after the timestamp tags are filled in).
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {{ title: number, description: number, total: number }}
 */
export function embedCounts({ embeds: [embed] = [] }) {
  const title = embed?.title?.length ?? 0;
  const description = embed?.description?.length ?? 0;
  return { title, description, total: title + description };
}

/**
 * What is too long in this payload, in words; '' when it all fits.
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {string}
 */
export function limitProblem({ content, embeds: [embed] = [] }) {
  if (content.length > LIMITS.content) return `The message is ${content.length} characters (Discord's limit is ${LIMITS.content}).`;
  if (!embed) return '';
  const { title, description, total } = embedCounts({ embeds: [embed] });
  if (title > LIMITS.title) return `The embed title is ${title} characters (Discord's limit is ${LIMITS.title}).`;
  if (description > LIMITS.description) return `The embed text is ${description} characters (Discord's limit is ${LIMITS.description}).`;
  if (total > LIMITS.embed) return `The embed is ${total} characters in total (Discord's limit is ${LIMITS.embed}).`;
  return '';
}

/**
 * The JSON body posted to a webhook (and what the preview shows): the main text, plus an embed
 * when one is switched on and has something in it. Empty embed fields are left out.
 * @param {import('./presets.js').PresetContent} state
 * An uploaded picture (`state.embedFile`) travels in `files` and the embed points at it.
 * @returns {{ content: string, embeds?: { title?: string, url?: string, description?: string, color: number, image?: { url: string } }[], files?: { name: string, file: File }[] }}
 */
export function buildWebhookPayload(state) {
  const payload = { content: fillTags(state, state.template) };
  if (!state.embedMode) return payload;

  const title = (state.embedTitle || '').trim();
  const description = fillTags(state, state.embedDescription);
  const image = (state.embedImage || '').trim();
  const upload = state.embedFile ? { name: uploadName(state.embedFile), file: state.embedFile } : null;
  const hasImage = Boolean(upload) || isHttpUrl(image);
  if (!title && !description.trim() && !hasImage) return payload;

  const embed = { color: hexToInt(state.embedColor) ?? DEFAULT_COLOR_INT };
  if (title) embed.title = title;
  // The link belongs to the title: without a title there is nothing to click.
  const url = (state.embedUrl || '').trim();
  if (title && isHttpUrl(url)) embed.url = url;
  if (description.trim()) embed.description = description;
  if (upload) embed.image = { url: `attachment://${upload.name}` };
  else if (hasImage) embed.image = { url: image };
  return upload ? { ...payload, embeds: [embed], files: [upload] } : { ...payload, embeds: [embed] };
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
async function postWebhookPayload(webhookUrl, { files, ...json }) {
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

// Mentions that notify someone: the same patterns the preview and the editor use.
const PINGS = new RegExp([DISCORD_SYNTAX.user, DISCORD_SYNTAX.role, DISCORD_SYNTAX.everyone].join('|'), 'g');

/**
 * What a message would notify when posted: everyone, a role, or named people. Only the message
 * text pings; embeds never do, so they are not looked at.
 * @param {{ content?: string }} payload
 * @returns {string[]} the distinct mentions found, e.g. ['@everyone', '<@&123>']
 */
export function findPings({ content = '' }) {
  return [...new Set(content.match(PINGS) ?? [])];
}
