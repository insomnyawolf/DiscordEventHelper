import { formatDiscordTag } from './timestamps.js';
import { tagPattern } from './tags.js';
import { DEFAULT_COLOR_INT } from './defaults.js';

/**
 * The message text: slot tags resolved to Discord timestamps, embed links appended.
 * @param {import('./presets.js').PresetContent} state
 * @param {string[]} [links] the links to append (default: all of the state's)
 * @returns {string}
 */
export function renderMessageText(state, links = state.embedLinks) {
  let text = state.template || '';
  for (const slot of state.slots) {
    if (!slot.label) continue;
    text = text.replace(tagPattern(slot.label), (_, styleCode) =>
      formatDiscordTag(slot, state.globalFormat, styleCode || slot.style || null));
  }
  if (links?.length) {
    text = (text ? text + '\n' : '') + links.join('\n');
  }
  return text;
}

/** Discord's text limits: a plain message vs. an embed description. */
export const CONTENT_LIMIT = 2000;
export const EMBED_LIMIT = 4096;

/**
 * The text Discord counts against its limit for this payload, and that limit.
 * @param {ReturnType<typeof buildWebhookPayload>} payload
 * @returns {{ text: string, limit: number }}
 */
export function textLimit({ content, embeds: [embed] = [] }) {
  return embed ? { text: embed.description, limit: EMBED_LIMIT } : { text: content, limit: CONTENT_LIMIT };
}

/**
 * The JSON body posted to a webhook (and what the preview shows).
 * @param {import('./presets.js').PresetContent} state
 * @returns {{ content: string, embeds?: { title: string, description: string, color: number, image?: { url: string } }[] }}
 */
export function buildWebhookPayload(state) {
  // In an embed the first link is its picture, so it is not repeated as text.
  const content = renderMessageText(state, state.embedMode ? state.embedLinks?.slice(1) : state.embedLinks);
  if (!state.embedMode) {
    return { content: content };
  }

  const color = parseInt(state.embedColor?.replace('#', ''), 16);
  const embed = {
    title: state.embedTitle || 'Event',
    description: content,
    color: Number.isNaN(color) ? DEFAULT_COLOR_INT : color
  };
  if (state.embedLinks?.length) {
    embed.image = { url: state.embedLinks[0] };
  }

  return {
    content: '',
    embeds: [embed]
  };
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
