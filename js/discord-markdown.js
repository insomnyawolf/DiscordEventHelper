import { formatAsDiscord } from './timestamps.js';
import { DISCORD_SYNTAX } from './tags.js';
import { DEFAULT_FORMAT } from './defaults.js';
import { isHttpUrl } from './util.js';

// Turns a Discord message into safe HTML, the way Discord shows it: code blocks, headings, small text,
// quotes, lists, links, spoilers, mentions, timestamps and the usual bold / italic / underline / strike.
// A small recursive parser, like Discord's own: it reads the text left to right, trying the block rules at the
// start of each line and the inline rules everywhere else. Quotes and formatting parse their inside again, so
// formatting left open runs on through the lists and headings after it, as in Discord. Plain text is escaped as it is copied; only the tags built here ever reach the page.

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
  try {
    return IMAGE_PATH.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * A link that opens in a new tab, as Discord's do.
 * @param {string} url the address (escaped here)
 * @param {string} labelHtml what the link shows, already safe HTML
 * @param {string} [cls] class for the <a>
 * @returns {string} HTML
 */
export function link(url, labelHtml, cls = '') {
  return `<a${cls ? ` class="${cls}"` : ''} href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer nofollow">${labelHtml}</a>`;
}

const PAPERCLIP = '<svg class="md-clip" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';

/**
 * The file name of a link to a Discord upload (".../attachments/<id>/<id>/image.png?ex=..."), which
 * Discord shows as a paperclip and the name, not the URL.
 * @param {string} url
 * @returns {string} the file name, or '' when the link is not a Discord upload
 */
function attachmentName(url) {
  try {
    const { hostname, pathname } = new URL(url);
    if (!/^(?:cdn\.discordapp\.com|media\.discordapp\.net)$/i.test(hostname)) return '';
    const name = /^\/attachments\/\d+\/\d+\/([^/]+)$/.exec(pathname)?.[1];
    return name ? decodeURIComponent(name) : '';
  } catch {
    return '';
  }
}

/**
 * A code block: nothing inside it is formatted.
 * @param {string} code the text between the fences
 * @returns {string} HTML
 */
function codeBlockHtml(code) {
  return `<pre class="md-codeblock"><code>${escapeHtml(code.replace(/^\n|\n$/g, ''))}</code></pre>`;
}

/**
 * @typedef {object} ParseState
 * @property {MessageImage[]} images image links found so far (Discord previews them under the message)
 * @property {boolean} links whether bare and masked links are made (off inside a link label)
 * @property {boolean} inQuote whether we are inside a quote (Discord does not nest quotes)
 * @property {boolean} spoiler whether we are inside a spoiler (its pictures are hidden too)
 * @property {boolean} longItalic whether we are inside an italic of several lines: Discord then makes no spoilers and previews no pictures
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
 * @typedef {[RegExp, (m: RegExpExecArray, state: ParseState) => string, ((state: ParseState) => boolean)?]} Rule
 */

/**
 * The first rule that is allowed and matches at a position.
 * @param {Rule[]} rules in order
 * @param {string} src
 * @param {number} pos
 * @param {ParseState} state
 * @returns {{ m: RegExpExecArray, html: Rule[1] } | null}
 */
function matchAt(rules, src, pos, state) {
  for (const [re, html, when] of rules) {
    if (when && !when(state)) continue;
    re.lastIndex = pos;
    const m = re.exec(src);
    if (m) return { m, html };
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
 * The inline rules, tried in order at each position; the first that matches there wins.
 * Formatting rules parse their inside again, so nesting always gives well-formed HTML.
 * @type {Rule[]}
 */
const INLINE_RULES = [
  // \* \_ \~ ...: an escaped markdown character, shown as itself (\* shows a plain *)
  [/\\([\\*_~|`<>#[\]()@:-])/y, (m) => escapeHtml(m[1])],
  // ```lang\ncode```: a code block that starts mid-line (one at the start of a line is a block rule)
  [new RegExp(CODE_FENCE, 'y'), (m) => codeBlockHtml(m[1])],
  // `code` or ``code with ` inside``: inline code, nothing in it is formatted
  [/``((?:[^`]|`(?!`))+)``|`([^`]+)`/y, (m) => `<code class="md-code">${escapeHtml(m[1] ?? m[2])}</code>`],
  // <t:1767225600> or <t:1767225600:R>: a timestamp, with an optional style letter
  [new RegExp(DISCORD_SYNTAX.timestamp, 'y'), (m) =>
    `<span class="md-timestamp">${escapeHtml(formatAsDiscord(new Date(Number(m[1]) * 1000), m[2] || DEFAULT_FORMAT))}</span>`],
  // <@123> or <@!123>: a user mention
  [new RegExp(DISCORD_SYNTAX.user, 'y'), () => '<span class="md-mention">@user</span>'],
  // <@&123>: a role mention
  [new RegExp(DISCORD_SYNTAX.role, 'y'), () => '<span class="md-mention">@role</span>'],
  // <#123>: a channel mention
  [new RegExp(DISCORD_SYNTAX.channel, 'y'), () => '<span class="md-mention">#channel</span>'],
  // <:name:123> or <a:name:123>: a custom emoji (animated with a:)
  [new RegExp(DISCORD_SYNTAX.emoji, 'y'), (m) => `<span class="md-emoji">:${escapeHtml(m[1])}:</span>`],
  // @everyone or @here, not inside a word or an email address
  [new RegExp(DISCORD_SYNTAX.everyone, 'y'), (m) => `<span class="md-mention">@${m[1]}</span>`],
  // <https://...>: a link without a preview
  [/<(https?:\/\/[^>\s]+)>/y, (m) => link(m[1], escapeHtml(m[1])), linksOn],
  // [label](https://... "optional title"): a masked link; the label can be formatted but holds no links
  [/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/y, (m, st) =>
    link(m[2], inline(m[1], { ...st, links: false })), linksOn],
  // https://...: a bare link, up to the next space (picture links are also previewed under the message)
  [/https?:\/\/[^\s<>]+/y, (m, st) => autoLink(m[0], st), linksOn],
  // **bold** (***both*** is bold around *italic*)
  [new RegExp(`\\*\\*(${BODY})\\*\\*(?!\\*)`, 'y'), (m, st) => `<strong>${inline(m[1], st)}</strong>`],
  // __underline__
  [new RegExp(`__(${BODY})__(?!_)`, 'y'), (m, st) => `<u>${inline(m[1], st)}</u>`],
  // *italic*, with no space after the first star; a ** inside is taken as a pair, never as the end (as in Discord)
  [/\*(?=\S)((?:\*\*|\\[\s\S]|[^*\\])+?)\*(?!\*)/y, (m, st) =>
    `<em>${inline(m[1], { ...st, longItalic: st.longItalic || m[1].includes('\n') })}</em>`],
  // _italic_, only when not inside a word (snake_case_name stays as it is)
  [/\b_((?:__|\\[\s\S]|[^\\_])+?)_\b/y, (m, st) => `<em>${inline(m[1], st)}</em>`],
  // ~~strikethrough~~
  [new RegExp(`~~(${BODY})~~(?!~)`, 'y'), (m, st) => `<s>${inline(m[1], st)}</s>`],
  // ||spoiler||: hidden until clicked; picture links inside are hidden too
  [new RegExp(`\\|\\|(${BODY})\\|\\|`, 'y'), (m, st) => spoilerHtml('md-spoiler', 'Spoiler', inline(m[1], { ...st, spoiler: true })), spoilersOn],
];

// The characters an inline rule can start with; any other character is plain text, skipped over in one go.
const INLINE_START = /[\\`<@[h*_~|\n]/g;

/**
 * Hidden content that shows when clicked or activated with the keyboard (the live preview handles that).
 * @param {string} cls md-spoiler for text, md-spoiler-image for a box (a picture, a file, an embed)
 * @param {string} what how a screen reader names it
 * @param {string} innerHtml what it hides
 * @returns {string} HTML
 */
export function spoilerHtml(cls, what, innerHtml) {
  return `<span class="${cls}" tabindex="0" role="button" aria-label="${what}: activate to show">${innerHtml}</span>`;
}

/**
 * A bare link: shown as a paperclip and file name for Discord uploads, kept for the picture previews when
 * it points at an image. Punctuation right after it ("see https://x.png.") is not part of it, nor is a || that hides nothing.
 * @param {string} url the link as matched
 * @param {ParseState} state image links found are pushed to its images
 * @returns {string} HTML
 */
function autoLink(url, { images, spoiler, longItalic, found }) {
  const trail = url.match(/[.,!?;:'")\]|]+$/)?.[0] ?? '';
  const clean = url.slice(0, url.length - trail.length);
  if (spoiler) found.spoilerLink = true;
  if (isImageUrl(clean) && !longItalic) images.push({ url: clean, spoiler });
  const file = attachmentName(clean);
  const shown = file ? link(clean, PAPERCLIP + escapeHtml(file), 'md-attachment') : link(clean, escapeHtml(clean));
  return shown + escapeHtml(trail);
}

/**
 * The inside of formatting, a heading, a list item...: text that starts in the middle of a line, though a line
 * further on can still start a list, a heading or a quote.
 * @param {string} src
 * @param {ParseState} state
 * @returns {string} HTML
 */
function inline(src, state) {
  const { html, end } = paragraph(src, 0, state);
  return end < src.length ? html + blocks(src.slice(end), state) : html;
}

/**
 * Reads text with the inline rules, up to the end or to a line that a block rule takes.
 * @param {string} src
 * @param {number} pos where to start
 * @param {ParseState} state
 * @returns {{ html: string, end: number }} `end` is where that line starts (the line break before it is dropped)
 */
function paragraph(src, pos, state) {
  let html = '';
  let plainStart = pos; // where the text not yet copied out starts
  for (;;) {
    INLINE_START.lastIndex = pos;
    if (!INLINE_START.exec(src)) break;
    pos = INLINE_START.lastIndex - 1;
    if (src[pos] === '\n') {
      html += escapeHtml(src.slice(plainStart, pos));
      plainStart = ++pos;
      if (matchAt(BLOCK_RULES, src, pos, state)) return { html, end: pos };
      html += '<br>';
      continue;
    }
    const hit = matchAt(INLINE_RULES, src, pos, state);
    if (!hit) {
      pos++;
      continue;
    }
    html += escapeHtml(src.slice(plainStart, pos)) + hit.html(hit.m, state);
    pos += hit.m[0].length;
    plainStart = pos;
  }
  return { html: html + escapeHtml(src.slice(plainStart)), end: src.length };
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
    while (open.length > depth + 1) html += `</li></${open.pop()}>`;
    if (open.length === depth + 1) html += open.at(-1) === item.tag ? '</li>' : `</li></${open.pop()}>`;
    if (open.length === depth) {
      html += `<${item.tag} class="md-list"${item.tag === 'ol' ? ` start="${item.start}"` : ''}>`;
      open.push(item.tag);
    }
    html += `<li>${item.html}`;
  }
  while (open.length) html += `</li></${open.pop()}>`;
  return html;
}

/**
 * A quote: its inside is parsed again as blocks.
 * @param {string} inner the text without the quote markers
 * @param {ParseState} state
 * @returns {string} HTML
 */
function quoteHtml(inner, state) {
  return `<blockquote class="md-quote">${blocks(inner.trimEnd(), { ...state, inQuote: true })}</blockquote>`;
}

/**
 * The block rules, tried in order at the start of each line. Each one eats its lines and the line break
 * after them; whatever no rule takes becomes a paragraph, which runs until a line one of them takes.
 * @type {Rule[]}
 */
const BLOCK_RULES = [
  // ```lang\ncode``` with nothing after the closing fence on its line: a code block, nothing in it is formatted
  [new RegExp(`${CODE_FENCE}[^\\S\\n]*(?:\\n|$)`, 'y'), (m) => codeBlockHtml(m[1])],
  // >>> text: quotes everything after it, to the end of the message
  [/>>> ([\s\S]*)/y, (m, st) => quoteHtml(m[1], st), outsideQuote],
  // > text: one or more lines in a row starting with "> ", quoted together
  [/(?:> [^\n]*(?:\n|$))+/y, (m, st) => quoteHtml(m[0].replace(/^> /gm, ''), st), outsideQuote],
  // # Big, ## Medium or ### Small: a heading (one line, needs a space and some text after the #)
  [/(#{1,3}) +(\S[^\n]*)(?:\n|$)/y, (m, st) => `<h${m[1].length} class="md-h">${inline(m[2], st)}</h${m[1].length}>`],
  // -# text: small grey text (one line)
  [/-# +(\S[^\n]*)(?:\n|$)/y, (m, st) => `<div class="md-sub">${inline(m[1], st)}</div>`],
  // - item, * item, 1. item or 1) item: list lines in a row; two spaces of indent go one level deeper
  [/(?: *(?:[-*]|\d+[.)]) +\S[^\n]*(?:\n|$))+/y, (m, st) => listHtml(m[0].trimEnd().split('\n').map((line) => {
    const [, indent, bullet, number, text] = /^( *)(?:([-*])|(\d+)[.)]) +(.*)/.exec(line);
    return { tag: bullet ? 'ul' : 'ol', depth: indent.length >> 1, start: number, html: inline(text, st) };
  }))],
];

/**
 * Text with block syntax: code blocks, quotes, headings, small text, lists and paragraphs.
 * @param {string} src
 * @param {ParseState} state
 * @returns {string} HTML
 */
function blocks(src, state) {
  let html = '';
  let pos = 0;
  while (pos < src.length) {
    const hit = matchAt(BLOCK_RULES, src, pos, state);
    if (hit) {
      html += hit.html(hit.m, state);
      pos += hit.m[0].length;
      continue;
    }
    const text = paragraph(src, pos, state);
    html += `<div class="md-p">${text.html}</div>`;
    pos = text.end;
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
  const src = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!src) return { html: '', images: [], spoilerLink: false };
  // A message that is nothing but one picture link shows just the picture; Discord hides the link text.
  if (isHttpUrl(src) && isImageUrl(src)) return { html: '', images: [{ url: src, spoiler: false }], spoilerLink: false };
  const state = { images: [], links: true, inQuote: false, spoiler: false, longItalic: false, found: { spoilerLink: false } };
  return { html: blocks(src, state), images: state.images, spoilerLink: state.found.spoilerLink };
}

/**
 * The image previews Discord shows under a plain message.
 * @param {MessageImage[]} images the pictures, in order; spoilered ones start blurred until clicked
 * @returns {string} HTML
 */
export function imagesHtml(images) {
  return images.map(({ url, spoiler }) => {
    const img = `<img class="md-image" src="${escapeHtml(url)}" alt="" referrerpolicy="no-referrer">`;
    return spoiler ? spoilerHtml('md-spoiler-image', 'Spoiler picture', img) : img;
  }).join('');
}
