import { formatAsDiscord } from './timestamps.js';
import { STYLE_LETTERS } from './tags.js';
import { DEFAULT_FORMAT } from './defaults.js';
import { isHttpUrl } from './util.js';

// Turns a Discord message into safe HTML, the way Discord shows it: code blocks, headings, small text,
// quotes, lists, links, spoilers, mentions, timestamps and the usual bold / italic / underline / strike.
// Everything the user typed is escaped first; only the tags built here ever reach the page.

/**
 * Text made safe to put in HTML, inside an element or a quoted attribute.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// The picture formats Discord previews and a browser can draw.
const IMAGE_PATH = /\.(?:png|apng|jpe?g|gif|webp|avif|bmp)$/i;

/**
 * Whether a link points at a picture: judged by the path alone, so "?ex=…&hm=…" and "#…" do not matter.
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
function link(url, labelHtml, cls = '') {
  return `<a${cls ? ` class="${cls}"` : ''} href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer nofollow">${labelHtml}</a>`;
}

const PAPERCLIP = '<svg class="md-clip" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';

/**
 * The file name of a link to a Discord upload (".../attachments/<id>/<id>/image.png?ex=…"), which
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
 * Pieces of finished HTML parked behind placeholders, so later steps cannot format or escape them again.
 * @returns {{ put: (html: string) => string, restore: (text: string) => string }} `put` parks HTML and
 *   returns its placeholder; `restore` puts every parked piece back
 */
function stash() {
  const parked = [];
  return {
    put: (html) => `\u0001${parked.push(html) - 1}\u0002`,
    restore: (text) => text.replace(/\u0001(\d+)\u0002/g, (_, i) => parked[i]),
  };
}

/**
 * One run of text (no block syntax): escapes, links, mentions, timestamps, then emphasis.
 * `images` collects image links; null (inside a link label) turns off automatic links.
 * @param {string} raw the text as typed
 * @param {string[] | null} images image links found are pushed here
 * @returns {string} HTML
 */
function inline(raw, images) {
  const { put, restore } = stash();
  let s = raw.replace(/[\u0001\u0002]/g, '');
  const park = (re, toHtml) => { s = s.replace(re, (...m) => put(toHtml(...m))); };

  park(/\\([\\*_~|`<>#[\]()@:-])/g, (_, ch) => escapeHtml(ch)); // \* shows a plain *
  park(/``([^`]+)``|`([^`]+)`/g, (_, a, b) => `<code class="md-code">${escapeHtml(a ?? b)}</code>`);
  park(new RegExp(`<t:(-?\\d+)(?::([${STYLE_LETTERS}]))?>`, 'g'), (_, unix, style) =>
    `<span class="md-timestamp">${escapeHtml(formatAsDiscord(new Date(Number(unix) * 1000), style || DEFAULT_FORMAT))}</span>`);
  park(/<@!?\d+>/g, () => '<span class="md-mention">@user</span>');
  park(/<@&\d+>/g, () => '<span class="md-mention">@role</span>');
  park(/<#\d+>/g, () => '<span class="md-mention">#channel</span>');
  park(/<a?:(\w{2,32}):\d+>/g, (_, name) => `<span class="md-emoji">:${escapeHtml(name)}:</span>`);
  park(/(?<![\w@])@(everyone|here)\b/g, (_, who) => `<span class="md-mention">@${who}</span>`);
  park(/<(https?:\/\/[^>\s]+)>/g, (_, url) => link(url, escapeHtml(url))); // <url>: a link without a preview
  park(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/g, (_, label, url) => link(url, inline(label, null)));
  if (images) {
    park(/https?:\/\/[^\s<>\u0001]+/g, (url) => {
      const trail = url.match(/[.,!?;:'")\]]+$/)?.[0] ?? '';
      const clean = trail ? url.slice(0, -trail.length) : url;
      if (isImageUrl(clean)) images.push(clean);
      const file = attachmentName(clean);
      const shown = file ? link(clean, PAPERCLIP + escapeHtml(file), 'md-attachment') : link(clean, escapeHtml(clean));
      return shown + escapeHtml(trail);
    });
  }

  s = escapeHtml(s)
    .replace(/\*\*\*(?!\s)(.+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?!\s)(.+?)(?<!\s)__/g, '<u>$1</u>')
    .replace(/\*(?!\s)(.+?)(?<!\s)\*/g, '<em>$1</em>')
    .replace(/(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '<em>$1</em>')
    .replace(/~~(?!\s)(.+?)(?<!\s)~~/g, '<s>$1</s>')
    .replace(/\|\|(.+?)\|\|/g, '<span class="md-spoiler" tabindex="0" role="button" aria-label="Spoiler: activate to show">$1</span>');

  return restore(s);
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
 * @param {string} text a Discord message
 * @returns {{ html: string, images: string[] }} the message as HTML, and the image links in it (Discord previews them under the message)
 */
export function renderDiscordMarkdown(text) {
  const images = [];

  // Code blocks first: nothing inside them is formatted. Each goes on a line of its own.
  const blocks = [];
  const src = String(text ?? '').replace(/[\u0005\u0006]/g, '')
    .replace(/```(?:([\w+#.-]+)\n)?([\s\S]*?)```/g, (_, lang, code) =>
      `\n\u0005${blocks.push(`<pre class="md-codeblock"><code>${escapeHtml(code.replace(/^\n|\n$/g, ''))}</code></pre>`) - 1}\u0006\n`)
    .trim();
  if (!src) return { html: '', images };
  // A message that is nothing but one picture link shows just the picture; Discord hides the link text.
  if (isHttpUrl(src) && isImageUrl(src)) return { html: '', images: [src] };

  const out = [];
  let kind = null; // what the lines being collected become: 'p' | 'quote' | 'list'
  let items = [];
  const GROUPS = {
    p: (a) => `<div class="md-p">${a.join('<br>')}</div>`,
    quote: (a) => `<blockquote class="md-quote">${a.join('<br>')}</blockquote>`,
    list: listHtml,
  };
  const flush = () => {
    if (kind) out.push(GROUPS[kind](items));
    kind = null;
    items = [];
  };
  const add = (k, html) => {
    if (k !== kind) flush();
    kind = k;
    items.push(html);
  };
  const text1 = (t) => inline(t, images);

  let quoteRest = false; // ">>> " quotes everything after it
  for (const line of src.split('\n')) {
    let m;
    if (quoteRest) add('quote', text1(line));
    else if ((m = /^\u0005(\d+)\u0006$/.exec(line.trim()))) { flush(); out.push(blocks[m[1]]); }
    else if ((m = /^>>> (.*)/.exec(line))) { quoteRest = true; add('quote', text1(m[1])); }
    else if ((m = /^> (.*)/.exec(line))) add('quote', text1(m[1]));
    else if ((m = /^(#{1,3}) +(\S.*)/.exec(line))) { flush(); out.push(`<h${m[1].length} class="md-h">${text1(m[2])}</h${m[1].length}>`); }
    else if ((m = /^-# +(\S.*)/.exec(line))) { flush(); out.push(`<div class="md-sub">${text1(m[1])}</div>`); }
    else if ((m = /^( *)[-*] +(\S.*)/.exec(line))) add('list', { tag: 'ul', depth: m[1].length >> 1, html: text1(m[2]) });
    else if ((m = /^( *)(\d+)[.)] +(\S.*)/.exec(line))) add('list', { tag: 'ol', depth: m[1].length >> 1, start: m[2], html: text1(m[3]) });
    else add('p', text1(line));
  }
  flush();

  return { html: out.join(''), images };
}

/**
 * The image previews Discord shows under a plain message.
 * @param {string[]} urls picture links, in order
 * @returns {string} HTML
 */
export function imagesHtml(urls) {
  return urls.map(url => `<img class="md-image" src="${escapeHtml(url)}" alt="" referrerpolicy="no-referrer">`).join('');
}
