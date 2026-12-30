/**
 * @param {string} str
 * @returns {string}
 */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The timestamp styles Discord knows; a tag with any other style letter is left as written.
const STYLE_LETTERS = 'tTdDfFR';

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

const MENTION_SOURCE = [DISCORD_SYNTAX.user, DISCORD_SYNTAX.role, DISCORD_SYNTAX.everyone].join('|');
const MENTION = new RegExp(MENTION_SOURCE);

/**
 * @param {string} text
 * @returns {boolean} whether it has a mention that would ping in a message (<@123>, <@&123>, @everyone, @here)
 */
export function hasMention(text) {
  return MENTION.test(text);
}

// What splitTemplate highlights: {tags}, mentions that ping, Discord syntax that pings no one, and links
// (only those inside a ||spoiler|| are marked).
const TEMPLATE_PIECES = new RegExp(
  `(?<tag>\\{[^{}\\n]+\\})` +
  `|(?<mention>${MENTION_SOURCE})` +
  `|(?<ref>${[DISCORD_SYNTAX.channel, DISCORD_SYNTAX.emoji, DISCORD_SYNTAX.timestamp].join('|')})` +
  '|(?<link>https?://[^\\s<>|]+)',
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

/**
 * Rewrites {oldLabel} / {oldLabel:X} tags to the new label, keeping any style letter (even one Discord doesn't know).
 * @param {string} text
 * @param {string} oldLabel
 * @param {string} newLabel
 * @returns {string}
 */
export function renameSlotTag(text, oldLabel, newLabel) {
  const anyLetter = 'a-zA-Z';
  return text.replace(tagPattern(oldLabel, anyLetter), (_, style) => {
    const suffix = style ? `:${style}` : '';
    return `{${newLabel}${suffix}}`;
  });
}

/**
 * @param {string} tag with its braces
 * @param {Set<string>} known the slot labels
 * @returns {'ok' | 'bad'} 'ok' when it names a known label, optionally with a valid :style
 */
function tagKind(tag, known) {
  const inner = tag.slice(1, -1);
  if (known.has(inner)) return 'ok';
  const styled = /^(.+):(.)$/s.exec(inner);
  if (!styled) return 'bad';
  const [, label, style] = styled;
  return known.has(label) && STYLE_LETTERS.includes(style) ? 'ok' : 'bad';
}

/**
 * Whether a position is inside a spoiler: an odd number of || come before it (a close enough reading of Discord's rule).
 * @param {string} text
 * @param {number} index
 * @returns {boolean}
 */
function isInSpoiler(text, index) {
  const markerCount = text.slice(0, index).split('||').length - 1;
  return markerCount % 2 === 1;
}

/**
 * @param {Record<string, string | undefined>} groups which part of TEMPLATE_PIECES matched
 * @param {Set<string>} known the slot labels
 * @returns {'ok' | 'bad' | 'mention' | 'ref' | 'spoiler-link'}
 */
function pieceKind({ tag, mention, link }, known) {
  if (link) return 'spoiler-link';
  if (mention) return 'mention';
  if (tag) return tagKind(tag, known);
  return 'ref';
}

/**
 * Cuts a template into plain text and highlightable pieces: [{ text, kind }] where kind is 'text',
 * 'ok' (a `{tag}` naming a known label, optionally with a valid :style), 'bad' (any other `{tag}`),
 * 'mention' (`<@123>`, `<@!123>`, `<@&123>`, `@everyone` or `@here`: it pings people when sent) or 'ref'
 * (a channel `<#123>`, custom emoji `<:name:123>` / `<a:name:123>` or typed timestamp `<t:1767225600:R>`:
 * Discord syntax that pings no one) or 'spoiler-link' (a link inside `||...||`: in a message, Discord then
 * hides every embed behind a spoiler too; only with `spoilerLinks`, other links stay 'text').
 * @param {string} text
 * @param {string[]} labels the known slot labels
 * @param {{ spoilerLinks?: boolean }} [options]
 * @returns {{ text: string, kind: 'text' | 'ok' | 'bad' | 'mention' | 'ref' | 'spoiler-link' }[]}
 */
export function splitTemplate(text, labels, { spoilerLinks = false } = {}) {
  const known = new Set(labels.filter(Boolean));
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(TEMPLATE_PIECES)) {
    const isMarked = !match.groups.link || (spoilerLinks && isInSpoiler(text, match.index));
    if (!isMarked) continue; // a plain link stays part of the surrounding text
    if (match.index > last) parts.push({ text: text.slice(last, match.index), kind: 'text' });
    last = match.index + match[0].length;
    parts.push({ text: match[0], kind: pieceKind(match.groups, known) });
  }
  if (last < text.length) parts.push({ text: text.slice(last), kind: 'text' });
  return parts;
}
