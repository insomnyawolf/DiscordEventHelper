import { formatDiscordTag } from './timestamps.js';
import { tagPattern } from './tags.js';
import { DEFAULT_COLOR_INT } from './defaults.js';

/**
 * The message text: slot tags resolved to Discord timestamps, embed links appended.
 * @param {import('./presets.js').PresetContent} state
 * @returns {string}
 */
export function renderMessageText(state) {
  let text = state.template || '';
  for (const slot of state.slots) {
    if (!slot.label) continue;
    text = text.replace(tagPattern(slot.label), (_, styleCode) =>
      formatDiscordTag(slot, state.globalFormat, styleCode || slot.style || null));
  }
  if (state.embedLinks?.length) {
    text = (text ? text + '\n' : '') + state.embedLinks.join('\n');
  }
  return text;
}

/**
 * The JSON body posted to a webhook (and what the preview shows).
 * @param {import('./presets.js').PresetContent} state
 * @returns {{ content: string, embeds?: { title: string, description: string, color: number, image?: { url: string } }[] }}
 */
export function buildWebhookPayload(state) {
  const content = renderMessageText(state);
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
 * Posts one payload to every URL in parallel. Resolves to one entry per URL, in order:
 * null when it was delivered, the Error when it was not.
 * @param {string[]} urls
 * @param {object} payload
 * @returns {Promise<(Error | null)[]>}
 */
export async function postToTargets(urls, payload) {
  const results = await Promise.allSettled(urls.map(url => postWebhookPayload(url, payload)));
  return results.map(r => (r.status === 'fulfilled' ? null : r.reason));
}
