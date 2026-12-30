import { formatAsDiscord } from './timestamps.js';
import { DISCORD_SYNTAX } from './tags.js';
import { DEFAULT_FORMAT } from './defaults.js';
import { isHttpUrl } from './util.js';
import { SECOND_MS } from './time-units.js';

// Turns a Discord message into safe HTML, the way Discord shows it: code blocks, headings, small text,
// quotes, lists, links, spoilers, mentions, timestamps and the usual bold / italic / underline / strike.
// A small recursive parser, like Discord's own: it reads the text left to right, trying the block rules at the
// start of each line and the inline rules everywhere else. Quotes and formatting parse their inside again, so
// formatting left open runs on through the lists and headings after it, as in Discord. Plain text is escaped as it is
// copied; only the tags built here ever reach the page.

/**
 * Text made safe to put in HTML, inside an element or a quoted attribute.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// The picture formats Discord previews and a browser can draw.
const IMAGE_PATH = /\.(?:png|apng|jpe?g|gif|webp|avif|bmp)$/i;

/**
 * Whether a link points at a picture: judged by the path alone, so "?ex=...&hm=..." and "#..." do not matter.
 * @param {string} url
 * @returns {boolean}
 */
function isImageUrl(url) {
  if (!URL.canParse(url)) return false;
  return IMAGE_PATH.test(new URL(url).pathname);
}

/**
 * A link that opens in a new tab, as Discord's do.
 * @param {string} url the address (escaped here)
 * @param {string} labelHtml what the link shows, already safe HTML
 * @param {string} [className] class for the <a>
 * @returns {string} HTML
 */
export function link(url, labelHtml, className = '') {
  const classAttribute = className ? ` class="${className}"` : '';
  const target = 'target="_blank" rel="noopener noreferrer nofollow"';
  return `<a${classAttribute} href="${escapeHtml(url)}" ${target}>${labelHtml}</a>`;
}

const PAPERCLIP = '<svg class="md-clip" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
  + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49'
  + '-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';

const UPLOAD_HOST = /^(?:cdn\.discordapp\.com|media\.discordapp\.net)$/i;
const UPLOAD_PATH = /^\/attachments\/\d+\/\d+\/([^/]+)$/;

/**
 * The file name of a link to a Discord upload (".../attachments/<id>/<id>/image.png?ex=..."), which
 * Discord shows as a paperclip and the name, not the URL.
 * @param {string} url
 * @returns {string} the file name, or '' when the link is not a Discord upload
 */
function attachmentName(url) {
  if (!URL.canParse(url)) return '';
  const { hostname, pathname } = new URL(url);
  if (!UPLOAD_HOST.test(hostname)) return '';
  const encodedName = UPLOAD_PATH.exec(pathname)?.[1];
  if (!encodedName) return '';
  try {
    return decodeURIComponent(encodedName);
  } catch {
    return ''; // a stray % in a link still being typed: it shows as any other link
  }
}

/**
 * A code block: nothing inside it is formatted.
 * @param {string} code the text between the fences
 * @returns {string} HTML
 */
function codeBlockHtml(code) {
  const trimmed = code.replace(/^\n|\n$/g, '');
  return `<pre class="md-codeblock"><code>${escapeHtml(trimmed)}</code></pre>`;
}

/**
 * @typedef {object} ParseState
 * @property {MessageImage[]} images image links found so far (Discord previews them under the message)
 * @property {boolean} links whether bare and masked links are made (off inside a link label)
 * @property {boolean} inQuote whether we are inside a quote (Discord does not nest quotes)
 * @property {boolean} spoiler whether we are inside a spoiler (its pictures are hidden too)
 * @property {boolean} longItalic whether we are inside an italic of several lines: Discord then makes no spoilers
 * @property {{ spoilerLink: boolean }} found shared by the whole parse: whether a bare link sat inside a spoiler
 */

/**
 * @typedef {object} MessageImage
 * @property {string} url
 * @property {boolean} spoiler whether the link was inside a spoiler, so the preview starts hidden
 */

/**
 * A parsing rule: a sticky (y) regex, so it only matches right where the parser is (lookbehinds still see
 * the text before), what to make of a match, and optionally when the rule is allowed at all.
 * @typedef {[RegExp, (match: RegExpExecArray, state: ParseState) => string, ((state: ParseState) => boolean)?]} Rule
 */

/**
 * The first rule that is allowed and matches at a position.
 * @param {Rule[]} rules in order
 * @param {string} source
 * @param {number} position
 * @param {ParseState} state
 * @returns {{ match: RegExpExecArray, toHtml: Rule[1] } | null}
 */
function matchAt(rules, source, position, state) {
  for (const [pattern, toHtml, isAllowed] of rules) {
    if (isAllowed && !isAllowed(state)) continue;
    pattern.lastIndex = position;
    const match = pattern.exec(source);
    if (match) return { match, toHtml };
  }
  return null;
}

/**
 * Rule condition: links are made here (not inside a link label).
 * @param {ParseState} state
 * @returns {boolean}
 */
function linksOn(state) {
  return state.links;
}

/**
 * Rule condition: spoilers are made here (not inside an italic of several lines).
 * @param {ParseState} state
 * @returns {boolean}
 */
function spoilersOn(state) {
  return !state.longItalic;
}

/**
 * Rule condition: we are not inside a quote already (Discord does not nest them).
 * @param {ParseState} state
 * @returns {boolean}
 */
function outsideQuote(state) {
  return !state.inQuote;
}

const CODE_FENCE = '```(?:[\\w+#.-]+\\n)?([\\s\\S]*?)```';
// The inside of bold, italic, underline, strike or a spoiler: as short as possible, and an escaped
// character (\\*) is taken as a pair, so it can never be the closing marker.
const BODY = String.raw`(?:\\[\s\S]|[^\\])+?`;

/**
 * A timestamp tag as the date it stands for.
 * @param {RegExpExecArray} match of DISCORD_SYNTAX.timestamp
 * @returns {string} HTML
 */
function timestampHtml([, seconds, style]) {
  const date = new Date(Number(seconds) * SECOND_MS);
  const shown = formatAsDiscord(date, style || DEFAULT_FORMAT);
  return `<span class="md-timestamp">${escapeHtml(shown)}</span>`;
}

/**
 * An *italic*. One of several lines makes no spoilers inside.
 * @param {string} inner
 * @param {ParseState} state
 * @returns {string} HTML
 */
function starItalicHtml(inner, state) {
  const longItalic = state.longItalic || inner.includes('\n');
  return `<em>${inline(inner, { ...state, longItalic })}</em>`;
}

/**
 * The inline rules, tried in order at each position; the first that matches there wins.
 * Formatting rules parse their inside again, so nesting always gives well-formed HTML.
 * @type {Rule[]}
 */
const INLINE_RULES = [
  // \* \_ \~ ...: an escaped markdown character, shown as itself (\* shows a plain *)
  [/\\([\\*_~|`<>#[\]()@:-])/y, (match) => escapeHtml(match[1])],
  // ```lang\ncode```: a code block that starts mid-line (one at the start of a line is a block rule)
  [new RegExp(CODE_FENCE, 'y'), (match) => codeBlockHtml(match[1])],
  // `code` or ``code with ` inside``: inline code, nothing in it is formatted
  [/``((?:[^`]|`(?!`))+)``|`([^`]+)`/y, (match) => `<code class="md-code">${escapeHtml(match[1] ?? match[2])}</code>`],
  // <t:1767225600> or <t:1767225600:R>: a timestamp, with an optional style letter
  [new RegExp(DISCORD_SYNTAX.timestamp, 'y'), timestampHtml],
  // <@123> or <@!123>: a user mention
  [new RegExp(DISCORD_SYNTAX.user, 'y'), () => '<span class="md-mention">@user</span>'],
  // <@&123>: a role mention
  [new RegExp(DISCORD_SYNTAX.role, 'y'), () => '<span class="md-mention">@role</span>'],
  // <#123>: a channel mention
  [new RegExp(DISCORD_SYNTAX.channel, 'y'), () => '<span class="md-mention">#channel</span>'],
  // <:name:123> or <a:name:123>: a custom emoji (animated with a:)
  [new RegExp(DISCORD_SYNTAX.emoji, 'y'), (match) => `:${escapeHtml(match[1])}:`],
  // @everyone or @here, not inside a word or an email address
  [new RegExp(DISCORD_SYNTAX.everyone, 'y'), (match) => `<span class="md-mention">@${match[1]}</span>`],
  // <https://...>: a link without a preview
  [/<(https?:\/\/[^>\s]+)>/y, (match) => link(match[1], escapeHtml(match[1])), linksOn],
  // [label](https://... "optional title"): a masked link; the label can be formatted but holds no links
  [/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/y, (match, state) =>
    link(match[2], inline(match[1], { ...state, links: false })), linksOn],
  // https://...: a bare link, up to the next space (picture links are also previewed under the message)
  [/https?:\/\/[^\s<>]+/y, (match, state) => autoLink(match[0], state), linksOn],
  // **bold** (***both*** is bold around *italic*)
  [new RegExp(`\\*\\*(${BODY})\\*\\*(?!\\*)`, 'y'), (match, state) => `<strong>${inline(match[1], state)}</strong>`],
  // __underline__
  [new RegExp(`__(${BODY})__(?!_)`, 'y'), (match, state) => `<u>${inline(match[1], state)}</u>`],
  // *italic*, with no space after the first star; a ** inside is taken as a pair, never as the end (as in Discord)
  [/\*(?=\S)((?:\*\*|\\[\s\S]|[^*\\])+?)\*(?!\*)/y, (match, state) => starItalicHtml(match[1], state)],
  // _italic_, only when not inside a word (snake_case_name stays as it is)
  [/\b_((?:__|\\[\s\S]|[^\\_])+?)_\b/y, (match, state) => `<em>${inline(match[1], state)}</em>`],
  // ~~strikethrough~~
  [new RegExp(`~~(${BODY})~~(?!~)`, 'y'), (match, state) => `<s>${inline(match[1], state)}</s>`],
  // ||spoiler||: hidden until clicked; picture links inside are hidden too
  [new RegExp(`\\|\\|(${BODY})\\|\\|`, 'y'), (match, state) =>
    spoilerHtml('md-spoiler', 'Spoiler', inline(match[1], { ...state, spoiler: true })), spoilersOn],
];

// The characters an inline rule can start with; any other character is plain text, skipped over in one go.
const INLINE_START = /[\\`<@[h*_~|\n]/g;

/**
 * Hidden content that shows when clicked or activated with the keyboard (the live preview handles that).
 * @param {string} className md-spoiler for text, md-spoiler-image for a box (a picture, a file, an embed)
 * @param {string} what how a screen reader names it
 * @param {string} innerHtml what it hides
 * @returns {string} HTML
 */
export function spoilerHtml(className, what, innerHtml) {
  const button = `tabindex="0" role="button" aria-label="${what}: activate to show"`;
  return `<span class="${className}" ${button}>${innerHtml}</span>`;
}

/**
 * A bare link: shown as a paperclip and file name for Discord uploads, kept for the picture previews when
 * it points at an image. Punctuation right after it ("see https://x.png.") is not part of it, nor is a || that hides
 * nothing.
 * @param {string} url the link as matched
 * @param {ParseState} state image links found are pushed to its images
 * @returns {string} HTML
 */
function autoLink(url, { images, spoiler, found }) {
  const trail = url.match(/[.,!?;:'")\]|]+$/)?.[0] ?? '';
  const clean = url.slice(0, url.length - trail.length);
  if (spoiler) found.spoilerLink = true;
  if (isImageUrl(clean)) images.push({ url: clean, spoiler });

  const fileName = attachmentName(clean);
  const linkHtml = fileName
    ? link(clean, PAPERCLIP + escapeHtml(fileName), 'md-attachment')
    : link(clean, escapeHtml(clean));
  return linkHtml + escapeHtml(trail);
}

/**
 * The inside of formatting, a heading, a list item...: text that starts in the middle of a line, though a line
 * further on can still start a list, a heading or a quote.
 * @param {string} source
 * @param {ParseState} state
 * @returns {string} HTML
 */
function inline(source, state) {
  const { html, end } = paragraph(source, 0, state);
  if (end === source.length) return html;
  return html + blocks(source.slice(end), state);
}

/**
 * Reads text with the inline rules, up to the end or to a line that a block rule takes.
 * @param {string} source
 * @param {number} position where to start
 * @param {ParseState} state
 * @returns {{ html: string, end: number }} `end` is where that line starts (the line break before it is dropped)
 */
function paragraph(source, position, state) {
  let html = '';
  let plainStart = position; // where the text not yet copied out starts
  for (;;) {
    INLINE_START.lastIndex = position;
    if (!INLINE_START.exec(source)) break;
    position = INLINE_START.lastIndex - 1;
    if (source[position] === '\n') {
      html += escapeHtml(source.slice(plainStart, position));
      position++;
      plainStart = position;
      if (matchAt(BLOCK_RULES, source, position, state)) return { html, end: position };
      html += '<br>';
      continue;
    }
    const hit = matchAt(INLINE_RULES, source, position, state);
    if (!hit) {
      position++;
      continue;
    }
    html += escapeHtml(source.slice(plainStart, position));
    html += hit.toHtml(hit.match, state);
    position += hit.match[0].length;
    plainStart = position;
  }
  return { html: html + escapeHtml(source.slice(plainStart)), end: source.length };
}

/**
 * Nested <ul>/<ol> from list lines: each item has a depth (two spaces of indent = one level), a list
 * type and its own number.
 * @param {{ depth: number, tag: 'ul' | 'ol', start?: string, html: string }[]} items the list lines, in order
 * @returns {string} HTML
 */
function listHtml(items) {
  const open = []; // the lists currently open, innermost last
  let html = '';
  for (const item of items) {
    const depth = Math.min(item.depth, open.length); // a list can only go one level deeper than the one before
    while (open.length > depth + 1) {
      html += `</li></${open.pop()}>`;
    }
    if (open.length === depth + 1) {
      const isSameList = open.at(-1) === item.tag;
      html += isSameList ? '</li>' : `</li></${open.pop()}>`;
    }
    if (open.length === depth) {
      const start = item.tag === 'ol' ? ` start="${item.start}"` : '';
      html += `<${item.tag} class="md-list"${start}>`;
      open.push(item.tag);
    }
    html += `<li>${item.html}`;
  }
  while (open.length) {
    html += `</li></${open.pop()}>`;
  }
  return html;
}

/** A list line: its indent, then a bullet or a number, then the text. */
const LIST_LINE = /^( *)(?:([-*])|(\d+)[.)]) +(.*)/;
const INDENT_PER_LEVEL = 2;

/**
 * @param {string} line a line that matches LIST_LINE
 * @param {ParseState} state
 * @returns {Parameters<typeof listHtml>[0][number]}
 */
function listItem(line, state) {
  const [, indent, bullet, number, text] = LIST_LINE.exec(line);
  return {
    tag: bullet ? 'ul' : 'ol',
    depth: Math.floor(indent.length / INDENT_PER_LEVEL),
    start: number,
    html: inline(text, state),
  };
}

/**
 * List lines in a row, as one list.
 * @param {string} text
 * @param {ParseState} state
 * @returns {string} HTML
 */
function listBlockHtml(text, state) {
  const lines = text.trimEnd().split('\n');
  return listHtml(lines.map(line => listItem(line, state)));
}

/**
 * One line of heading.
 * @param {RegExpExecArray} match the hashes, then the text
 * @param {ParseState} state
 * @returns {string} HTML
 */
function headingHtml([, hashes, text], state) {
  const tag = `h${hashes.length}`;
  return `<${tag} class="md-h">${inline(text, state)}</${tag}>`;
}

/**
 * A quote: its inside is parsed again as blocks.
 * @param {string} inner the text without the quote markers
 * @param {ParseState} state
 * @returns {string} HTML
 */
function quoteHtml(inner, state) {
  const innerHtml = blocks(inner.trimEnd(), { ...state, inQuote: true });
  return `<blockquote class="md-quote">${innerHtml}</blockquote>`;
}

/**
 * The block rules, tried in order at the start of each line. Each one eats its lines and the line break
 * after them; whatever no rule takes becomes a paragraph, which runs until a line one of them takes.
 * @type {Rule[]}
 */
const BLOCK_RULES = [
  // ```lang\ncode``` with nothing after the closing fence on its line: a code block, nothing in it is formatted
  [new RegExp(`${CODE_FENCE}[^\\S\\n]*(?:\\n|$)`, 'y'), (match) => codeBlockHtml(match[1])],
  // >>> text: quotes everything after it, to the end of the message
  [/>>> ([\s\S]*)/y, (match, state) => quoteHtml(match[1], state), outsideQuote],
  // > text: one or more lines in a row starting with "> ", quoted together
  [/(?:> [^\n]*(?:\n|$))+/y, (match, state) => quoteHtml(match[0].replace(/^> /gm, ''), state), outsideQuote],
  // # Big, ## Medium or ### Small: a heading (one line, needs a space and some text after the #)
  [/(#{1,3}) +(\S[^\n]*)(?:\n|$)/y, headingHtml],
  // -# text: small grey text (one line)
  [/-# +(\S[^\n]*)(?:\n|$)/y, (match, state) => `<div class="md-sub">${inline(match[1], state)}</div>`],
  // - item, * item, 1. item or 1) item: list lines in a row; two spaces of indent go one level deeper
  [/(?: *(?:[-*]|\d+[.)]) +\S[^\n]*(?:\n|$))+/y, (match, state) => listBlockHtml(match[0], state)],
];

/**
 * Text with block syntax: code blocks, quotes, headings, small text, lists and paragraphs.
 * @param {string} source
 * @param {ParseState} state
 * @returns {string} HTML
 */
function blocks(source, state) {
  let html = '';
  let position = 0;
  while (position < source.length) {
    const hit = matchAt(BLOCK_RULES, source, position, state);
    if (hit) {
      html += hit.toHtml(hit.match, state);
      position += hit.match[0].length;
      continue;
    }
    const text = paragraph(source, position, state);
    html += `<div class="md-p">${text.html}</div>`;
    position = text.end;
  }
  return html;
}

/**
 * Turns a Discord message into HTML, the way Discord shows it.
 * @param {string} text a Discord message
 * @returns {{ html: string, images: MessageImage[], spoilerLink: boolean }} the message as HTML, the image links in
 *   it (Discord previews them under the message), and whether a bare link is spoilered (then Discord hides every
 *   embed of the message behind a spoiler too, as it can't tell which one the link was)
 */
export function renderDiscordMarkdown(text) {
  const source = text.replace(/\r\n?/g, '\n').trim();
  // A message that is nothing but one picture link shows just the picture; Discord hides the link text.
  if (isHttpUrl(source) && isImageUrl(source)) {
    return { html: '', images: [{ url: source, spoiler: false }], spoilerLink: false };
  }
  /** @type {ParseState} */
  const state = {
    images: [],
    links: true,
    inQuote: false,
    spoiler: false,
    longItalic: false,
    found: { spoilerLink: false },
  };
  return { html: blocks(source, state), images: state.images, spoilerLink: state.found.spoilerLink };
}

/**
 * The image previews Discord shows under a plain message.
 * @param {MessageImage[]} images the pictures, in order; spoilered ones start blurred until clicked
 * @returns {string} HTML
 */
export function imagesHtml(images) {
  const pictures = images.map(({ url, spoiler }) => {
    const img = `<img class="md-image" src="${escapeHtml(url)}" alt="" referrerpolicy="no-referrer">`;
    return spoiler ? spoilerHtml('md-spoiler-image', 'Spoiler picture', img) : img;
  });
  return pictures.join('');
}
