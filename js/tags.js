/**
 * @param {string} str
 * @returns {string}
 */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The timestamp styles Discord knows; a tag with any other style letter is left as written.
export const STYLE_LETTERS = 'tTdDfFR';

/**
 * Matches every `{label}` and `{label:X}` in a template, X (captured) being one of `styles`.
 * @param {string} label
 * @param {string} [styles] regex character-class body
 * @returns {RegExp} a new global regex
 */
export function tagPattern(label, styles = STYLE_LETTERS) {
  return new RegExp(`\\{${escapeRegExp(label)}(?::([${styles}]))?\\}`, 'g');
}

// Rewrites {oldId} / {oldId:X} tags to the new id, keeping any style letter (even one Discord doesn't know).
/**
 * @param {string} text
 * @param {string} oldId
 * @param {string} newId
 * @returns {string}
 */
export function renameSlotTag(text, oldId, newId) {
  return text.replace(tagPattern(oldId, 'a-zA-Z'), (_, style) => `{${newId}${style ? `:${style}` : ''}}`);
}

/**
 * Cuts a template into plain text and `{tag}` pieces for highlighting: [{ text, kind }] where kind
 * is 'text', 'ok' (a known label, optionally with a valid :style) or 'bad' (anything else).
 * @param {string} text
 * @param {string[]} labels the known slot labels
 * @returns {{ text: string, kind: 'text' | 'ok' | 'bad' }[]}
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
