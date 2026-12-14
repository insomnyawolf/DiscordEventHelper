import { formatDiscordTag } from './timestamps.js';
import { tagPattern } from './tags.js';
import { DEFAULT_COLOR_INT } from './defaults.js';

/**
 * A text with its slot tags resolved to Discord timestamps.
 * @param {import('./presets.js').PresetContent} state
 * @param {string} [template]
 * @returns {string}
 */
export function fillTags(state, template) {
  let text = template || '';
  for (const slot of state.slots) {
    if (!slot.label) continue;
    text = text.replace(tagPattern(slot.label), (_, styleCode) =>
      formatDiscordTag(slot, state.globalFormat, styleCode || slot.style || null));
  }
  return text;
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
 * @returns {{ content: string, embeds?: { title?: string, url?: string, description?: string, color: number, image?: { url: string } }[] }}
 */
export function buildWebhookPayload(state) {
  const payload = { content: fillTags(state, state.template) };
  if (!state.embedMode) return payload;

  const title = (state.embedTitle || '').trim();
  const description = fillTags(state, state.embedDescription);
  const image = (state.embedImage || '').trim();
  const hasImage = /^https?:\/\/\S+$/i.test(image);
  if (!title && !description.trim() && !hasImage) return payload;

  const color = parseInt(state.embedColor?.replace('#', ''), 16);
  const embed = { color: Number.isNaN(color) ? DEFAULT_COLOR_INT : color };
  if (title) embed.title = title;
  // The link belongs to the title: without a title there is nothing to click.
  const url = (state.embedUrl || '').trim();
  if (title && /^https?:\/\/\S+$/i.test(url)) embed.url = url;
  if (description.trim()) embed.description = description;
  if (hasImage) embed.image = { url: image };
  return { ...payload, embeds: [embed] };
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
export function payloadFor(payload, { username, avatarUrl }) {
  const body = { ...payload };
  if (username) body.username = username.slice(0, 80);
  if (avatarUrl && /^https?:\/\/\S+$/i.test(avatarUrl)) body.avatar_url = avatarUrl;
  return body;
}

async function postWebhookPayload(webhookUrl, payload) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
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

/**
 * What a message would notify when posted: everyone, a role, or named people. Only the message
 * text pings; embeds never do, so they are not looked at.
 * @param {{ content?: string }} payload
 * @returns {string[]} the distinct mentions found, e.g. ['@everyone', '<@&123>']
 */
export function findPings({ content = '' }) {
  return [...new Set(content.match(/@everyone|@here|<@[&!]?\d+>/g) ?? [])];
}
