export function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Rewrites {oldId} / {oldId:X} tags to the new id, keeping any style override.
export function renameSlotTag(text, oldId, newId) {
  const pattern = new RegExp(`\\{${escapeRegExp(oldId)}(:[a-zA-Z])?\\}`, 'g');
  return text.replace(pattern, (_, style) => `{${newId}${style || ''}}`);
}

// The timestamp styles Discord knows; a tag with any other style letter is left as written.
export const STYLE_LETTERS = 'tTdDfFR';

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
