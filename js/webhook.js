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

export function renderMessageText(state) {
  let text = state.template || '';
  for (const slot of state.slots) {
    const styledTag = formatDiscordTag(slot, state.globalFormat, slot.style || null);
    const keys = [slot.label, slot.id].filter(Boolean);
    for (const key of keys) {
      text = text.replaceAll('{' + key + '}', styledTag);
      const overridePattern = new RegExp('\\{' + escapeRegExp(key) + ':([a-zA-Z])\\}', 'g');
      text = text.replace(overridePattern, function (_, styleCode) {
        return formatDiscordTag(slot, state.globalFormat, styleCode);
      });
    }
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

export async function postWebhookPayload(webhookUrl, payload) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
  }
}

// Posts one payload to every target in parallel; throws if any of them failed.
export async function postToTargets(targets, payload) {
  const results = await Promise.allSettled(targets.map(t => postWebhookPayload(t.url, payload)));
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length === 0) return;
  const reason = failed[0].reason?.message || 'unknown error';
  throw new Error(targets.length === 1 ? reason : `${failed.length}/${targets.length} failed: ${reason}`);
}
