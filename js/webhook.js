import { formatDiscordTag } from './timestamps.js';
import { escapeRegExp, STYLE_LETTERS } from './tags.js';
import { DEFAULT_COLOR, DEFAULT_COLOR_INT } from './defaults.js';

export function renderMessageText(state) {
  let text = state.template || '';
  for (const slot of state.slots) {
    if (!slot.label) continue;
    text = text.replaceAll('{' + slot.label + '}', formatDiscordTag(slot, state.globalFormat, slot.style || null));
    const overridePattern = new RegExp('\\{' + escapeRegExp(slot.label) + ':([' + STYLE_LETTERS + '])\\}', 'g');
    text = text.replace(overridePattern, (_, styleCode) => formatDiscordTag(slot, state.globalFormat, styleCode));
  }
  if (state.embedLinks?.length) {
    text = (text ? text + '\n' : '') + state.embedLinks.join('\n');
  }
  return text;
}

export function buildWebhookPayload(state) {
  const content = renderMessageText(state);
  if (!state.embedMode) {
    return { content: content };
  }

  const parsedColor = parseInt((state.embedColor || DEFAULT_COLOR).replace('#', ''), 16);

  const embed = {
    title: state.embedTitle || 'Event',
    description: content,
    color: Number.isNaN(parsedColor) ? DEFAULT_COLOR_INT : parsedColor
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

// Posts one payload to every URL in parallel. Resolves to one entry per URL, in order:
// null when it was delivered, the Error when it was not.
export async function postToTargets(urls, payload) {
  const results = await Promise.allSettled(urls.map(url => postWebhookPayload(url, payload)));
  return results.map(r => (r.status === 'fulfilled' ? null : r.reason));
}
