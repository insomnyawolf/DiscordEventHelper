/**
 * @param {string} str
 * @returns {string}
 */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The timestamp styles Discord knows; a tag with any other style letter is left as written.
export const STYLE_LETTERS = 'tTdDfFR';

// Discord's own inline syntax as regex sources, shared by the preview's parser and the editor's highlighting
// so both always agree on what counts. Capture groups: timestamp (seconds, style), emoji (name), everyone (who).
export const DISCORD_SYNTAX = {
  timestamp: `<t:(-?\\d+)(?::([${STYLE_LETTERS}]))?>`, // <t:1767225600> or <t:1767225600:R>
  user: '<@!?\\d+>', // <@123> or <@!123>
  role: '<@&\\d+>', // <@&123>
  channel: '<#\\d+>', // <#123>
  emoji: '<a?:(\\w{2,32}):\\d+>', // <:name:123> or <a:name:123>
  everyone: '(?<![\\w@])@(everyone|here)\\b', // @everyone or @here, not inside a word or an email address
};

// What splitTemplate highlights: {tags}, mentions that ping, and Discord syntax that pings no one.
const TEMPLATE_PIECES = new RegExp(
  `(?<tag>\\{[^{}\\n]+\\})` +
  `|(?<mention>${[DISCORD_SYNTAX.user, DISCORD_SYNTAX.role, DISCORD_SYNTAX.everyone].join('|')})` +
  `|(?<ref>${[DISCORD_SYNTAX.channel, DISCORD_SYNTAX.emoji, DISCORD_SYNTAX.timestamp].join('|')})`,
  'g');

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
 * Cuts a template into plain text and highlightable pieces: [{ text, kind }] where kind is 'text',
 * 'ok' (a `{tag}` naming a known label, optionally with a valid :style), 'bad' (any other `{tag}`)
 * 'mention' (`<@123>`, `<@!123>`, `<@&123>`, `@everyone` or `@here`: it pings people when sent) or 'ref'
 * (a channel `<#123>`, custom emoji `<:name:123>` / `<a:name:123>` or typed timestamp `<t:1767225600:R>`:
 * Discord syntax that pings no one).
 * @param {string} text
 * @param {string[]} labels the known slot labels
 * @returns {{ text: string, kind: 'text' | 'ok' | 'bad' | 'mention' | 'ref' }[]}
 */
export function splitTemplate(text, labels) {
  const known = new Set(labels.filter(Boolean));
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(TEMPLATE_PIECES)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), kind: 'text' });
    last = match.index + match[0].length;
    if (!match.groups.tag) {
      parts.push({ text: match[0], kind: match.groups.mention ? 'mention' : 'ref' });
      continue;
    }
    const inner = match[0].slice(1, -1);
    const colon = inner.lastIndexOf(':');
    const styled = colon > 0 && inner.length - colon === 2
      && known.has(inner.slice(0, colon)) && STYLE_LETTERS.includes(inner[colon + 1]);
    parts.push({ text: match[0], kind: known.has(inner) || styled ? 'ok' : 'bad' });
  }
  if (last < text.length) parts.push({ text: text.slice(last), kind: 'text' });
  return parts;
}
