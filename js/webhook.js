import { formatDiscordTag } from './timestamps.js';

export const STORAGE_WEBHOOK_KEY = 'dc_event_poster_webhook_v1';
export const STORAGE_STATE_KEY = 'dc_event_poster_state_v1';

export function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Rewrites {oldId} / {oldId:X} tags to the new id, keeping any style override.
export function renameSlotTag(text, oldId, newId) {
  const pattern = new RegExp(`\\{${escapeRegExp(oldId)}(:[a-zA-Z])?\\}`, 'g');
  return text.replace(pattern, (_, style) => `{${newId}${style || ''}}`);
}

// The timestamp styles Discord knows; a tag with any other style letter is left as written.
const STYLE_LETTERS = 'tTdDfFR';

export function renderMessageText(state) {
  let text = state.template || '';
  for (const slot of state.slots) {
    const styledTag = formatDiscordTag(slot, state.globalFormat, slot.style || null);
    if (!slot.label) continue;
    text = text.replaceAll('{' + slot.label + '}', styledTag);
    const overridePattern = new RegExp('\\{' + escapeRegExp(slot.label) + ':([' + STYLE_LETTERS + '])\\}', 'g');
    text = text.replace(overridePattern, (_, styleCode) => formatDiscordTag(slot, state.globalFormat, styleCode));
  }
  if (state.embedLinks?.length) {
    text = (text ? text + '\n' : '') + state.embedLinks.join('\n');
  }
  return text;
}

export function buildWebhookPayload(state, embedTitleOverride) {
  const content = renderMessageText(state);
  if (!state.embedMode) {
    return { content: content };
  }

  const hex = (state.embedColor || '#5865f2').replace('#', '');
  const parsedColor = parseInt(hex, 16);

  const embed = {
    title: (embedTitleOverride && embedTitleOverride.trim()) || state.embedTitle || 'Event',
    description: content,
    color: Number.isNaN(parsedColor) ? 5793266 : parsedColor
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
 * Cuts a template into plain text and `{tag}` pieces for highlighting: [{ text, kind }] where kind
 * is 'text', 'ok' (a known label, optionally with a valid :style) or 'bad' (anything else).
 */
export function splitTemplate(text, labels) {
  const known = new Set(labels.filter(Boolean));
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(/\{[^{}\n]+\}/g)) {
    const inner = match[0].slice(1, -1);
    const colon = inner.lastIndexOf(':');
    const styled = colon > 0 && inner.length - colon === 2
      && known.has(inner.slice(0, colon)) && STYLE_LETTERS.includes(inner[colon + 1]);
    if (match.index > last) parts.push({ text: text.slice(last, match.index), kind: 'text' });
    parts.push({ text: match[0], kind: known.has(inner) || styled ? 'ok' : 'bad' });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), kind: 'text' });
  return parts;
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
