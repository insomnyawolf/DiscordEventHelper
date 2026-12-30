import Component from '../component.js';
import { limitProblem, embedCounts, LIMITS, FLAGS, PICTURE, SPOILER_PREFIX } from '../../js/webhook.js';
import { renderDiscordMarkdown, imagesHtml, spoilerHtml, escapeHtml, link } from '../../js/discord-markdown.js';
import { intToHex } from '../../js/util.js';
import { copyText } from '../../js/ui.js';
import { TIME } from '../../js/timestamps.js';

/**
 * Covers or uncovers a spoiler. Nothing in a covered embed can be clicked or focused.
 * @param {Element} cover
 * @param {boolean} isRevealed
 */
function setRevealed(cover, isRevealed) {
  cover.classList.toggle('revealed', isRevealed);
  cover.querySelector(':scope > .embed')?.toggleAttribute('inert', !isRevealed);
}

/** Whatever hides its content until clicked, or activated with the keyboard. */
const SPOILER = '.md-spoiler, .md-spoiler-image';

/**
 * Covers or uncovers the spoiler an element is in, if any.
 * @param {Element} target
 */
function toggleSpoiler(target) {
  const cover = target.closest(SPOILER);
  if (cover) setRevealed(cover, !cover.classList.contains('revealed'));
}

/**
 * An embed behind a spoiler cover, the same markup as a spoilered picture: blurred until clicked.
 * @param {HTMLElement} embed
 * @param {boolean} isRevealed already uncovered (the cover it replaces was)
 * @returns {HTMLElement}
 */
function spoilerCover(embed, isRevealed) {
  const template = document.createElement('template');
  template.innerHTML = spoilerHtml('md-spoiler-image md-spoiler-embed', 'Spoiler embed', '');
  const cover = /** @type {HTMLElement} */ (template.content.firstElementChild);
  cover.append(embed);
  setRevealed(cover, isRevealed);
  return cover;
}

/**
 * @param {string} name the name a file is sent under
 * @returns {boolean} whether Discord blurs it
 */
function isSpoilerFile(name) {
  return name.startsWith(SPOILER_PREFIX);
}

/**
 * A picture that disappears when it cannot load, as it would in Discord (it is kept, so typing doesn't load it again).
 * @param {string} src
 * @returns {HTMLImageElement}
 */
function pictureElement(src) {
  const img = document.createElement('img');
  img.className = 'md-image';
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => { img.hidden = true; });
  img.src = src;
  return img;
}

export default class LivePreview extends Component {
  ComponentReady() {
    const refs = this.DataRef;

    refs.tabRenderedBtn.addEventListener('click', () => this.#setTab(false));
    refs.tabRawBtn.addEventListener('click', () => this.#setTab(true));

    // Needs the editor state, so js/webhook-actions.js answers it.
    refs.copyEditBtn.addEventListener('click', () => this.Emit('copy-edit-link'));
    refs.copyBtn.addEventListener('click', () => {
      const text = refs.rawOutput.textContent;
      if (text) copyText(text, 'Markdown copied to clipboard!');
    });

    // Like Discord's own clock on a fresh message.
    refs.msgTime.textContent = `Today at ${TIME.format(new Date())}`;

    refs.renderedPane.addEventListener('click', event => this.#onMessageClick(event));
    refs.renderedPane.addEventListener('keydown', (event) => {
      const isActivation = event.key === 'Enter' || event.key === ' ';
      // Only on the spoiler itself: Enter on a link inside it opens the link.
      if (!isActivation || !event.target.matches(SPOILER)) return;
      event.preventDefault();
      toggleSpoiler(event.target);
    });
  }

  /** A click on an embed asks for it to be edited; on a spoiler it shows or hides it. */
  #onMessageClick({ target }) {
    if (target.closest('a')) return; // a link just opens: its spoiler stays as it is
    // A covered embed is inert, so the click lands on its cover.
    const embed = target.closest('.embed');
    if (!embed || target.closest('.md-spoiler')) {
      toggleSpoiler(target);
      return;
    }
    const index = Number(embed.dataset.source);
    if (index !== PICTURE) this.Emit('preview-embed-select', { index });
  }

  /**
   * Shows who the posts come from: a webhook's own name and picture (`identity`), or the stand-in.
   * @param {{ name?: string, avatarUrl?: string } | null} identity
   */
  setIdentity(identity) {
    const refs = this.DataRef;
    const name = identity?.name || 'Event Organizer';
    refs.botName.textContent = name;
    refs.avatar.Letter = identity ? name.charAt(0).toUpperCase() : 'BOT';
    refs.avatar.Src = identity?.avatarUrl;
  }

  /** @type {Map<File, string>} the uploaded pictures being shown, and their local (blob:) addresses */
  #uploads = new Map();

  /** What the preview loads for an embed image: an `attachment://` name becomes the picked file itself. */
  #imageSrc(url, files = []) {
    if (!url.startsWith('attachment://')) return url;
    const file = files.find(({ name }) => `attachment://${name}` === url)?.file;
    return file ? this.#localUrl(file) : '';
  }

  /** A local (blob:) address for a picked file, made once and kept while it is shown. */
  #localUrl(file) {
    if (!this.#uploads.has(file)) this.#uploads.set(file, URL.createObjectURL(file));
    return this.#uploads.get(file);
  }

  /** @type {Map<HTMLElement, string>} the HTML last drawn in each part */
  #drawn = new Map();

  /**
   * Fills `element` with `html`, unless it already shows it: redrawing would reload its pictures and hide opened
   * spoilers.
   */
  #draw(element, html) {
    if (this.#drawn.get(element) === html) return;
    this.#drawn.set(element, html);
    element.innerHTML = html;
  }

  /** The files attached to the message, as Discord lists them under the text: pictures, then the other files. */
  #drawAttachments(files = []) {
    const attached = files.filter(entry => entry.attached);
    const isPicture = ({ file }) => file.type.startsWith('image/');
    const pictures = attached.filter(isPicture);
    const others = attached.filter(entry => !isPicture(entry));

    const images = pictures.map(({ name, file }) => ({ url: this.#localUrl(file), spoiler: isSpoilerFile(name) }));
    const fileLines = others.map(({ name, file }) => {
      const line = `<div class="attach-file">📄 ${escapeHtml(file.name)}</div>`;
      return isSpoilerFile(name) ? spoilerHtml('md-spoiler-image', 'Spoiler file', line) : line;
    });
    this.#draw(this.DataRef.attachList, imagesHtml(images) + fileLines.join(''));
  }

  /** Lets go of the local addresses of pictures that are no longer picked. */
  #releaseUploads(files = []) {
    const kept = new Set(files.map(({ file }) => file));
    for (const [file, src] of this.#uploads) {
      if (kept.has(file)) continue;
      URL.revokeObjectURL(src);
      this.#uploads.delete(file);
    }
  }

  /**
   * One embed, drawn the way Discord draws it.
   * @param {object} embed as in the payload
   * @param {{ name: string, file: File }[] | undefined} files
   * @param {Map<string, HTMLImageElement[]>} oldImages pictures from the last drawing, by address: reused, so they
   *   don't flicker
   * @returns {HTMLElement}
   */
  #embedElement(embed, files, oldImages) {
    const color = intToHex(embed.color);
    const box = document.createElement('div');
    box.className = 'embed';
    box.style.borderLeftColor = color;
    // With a picture the card is see-through; without one it is tinted with the embed colour.
    box.style.background = embed.image ? 'transparent' : `${color}26`;

    if (embed.title) {
      const title = document.createElement('div');
      title.className = 'embed-title';
      const text = escapeHtml(embed.title);
      title.innerHTML = embed.url ? link(embed.url, text) : text;
      box.append(title);
    }
    if (embed.description) {
      const description = document.createElement('div');
      description.className = 'embed-desc';
      description.innerHTML = renderDiscordMarkdown(embed.description).html;
      box.append(description);
    }
    const src = this.#imageSrc(embed.image?.url ?? '', files);
    if (!src) return box;
    const oldImage = oldImages.get(src)?.shift(); // two embeds can show the same picture
    box.append(oldImage ?? pictureElement(src));
    return box;
  }

  /**
   * @param {ReturnType<typeof import('../../js/webhook.js').buildWebhookPayload>} payload exactly what would be posted,
   *   fallbacks (color) included
   */
  updatePreview(payload) {
    const refs = this.DataRef;
    // With SUPPRESS_EMBEDS Discord shows no embeds at all: neither these nor the previews of links.
    const isHidingEmbeds = Boolean(payload.flags & FLAGS.SUPPRESS_EMBEDS);
    const hasEmbeds = Boolean(payload.embeds);
    const message = renderDiscordMarkdown(payload.content);

    // The main text, then the embeds under it, as Discord stacks them.
    refs.plainContainer.hidden = !payload.content.trim();
    this.#draw(refs.plainContainer, message.html);
    // Discord previews picture links only in a message without embeds; with them, the payload has an embed for each.
    const linkedImages = isHidingEmbeds || hasEmbeds ? [] : message.images;
    this.#draw(refs.pictureList, imagesHtml(linkedImages));
    this.#drawAttachments(payload.files);
    this.#drawEmbeds(payload, isHidingEmbeds, message.spoilerLink);
    this.#releaseUploads(payload.files);
    refs.hiddenNote.hidden = !isHidingEmbeds || !(hasEmbeds || message.images.length);

    this.#showRaw(payload);
    const problem = limitProblem(payload);
    refs.warningBox.hidden = !problem;
    refs.warningText.textContent = problem;
  }

  /**
   * The embeds, rebuilt on every change but for the pictures that are still there.
   * @param {Parameters<LivePreview['updatePreview']>[0]} payload
   * @param {boolean} isHidingEmbeds
   * @param {boolean} isSpoilered hides each behind a spoiler, as Discord does when the message has a spoilered link
   */
  #drawEmbeds({ embeds = [], sources = [], files }, isHidingEmbeds, isSpoilered) {
    const { avatar, embedList } = this.DataRef;
    // The avatar's letter circle takes the colour of the first embed written in the editor (if any).
    const firstWritten = embeds.find((_, index) => sources[index] !== PICTURE);
    avatar.style.setProperty('--avatar-bg', firstWritten ? intToHex(firstWritten.color) : null);

    const oldImages = Map.groupBy(embedList.querySelectorAll('.embed img'), img => img.getAttribute('src'));
    const shownEmbeds = isHidingEmbeds ? [] : embeds;
    const boxes = shownEmbeds.map((embed, index) => {
      const box = this.#embedElement(embed, files, oldImages);
      box.dataset.source = String(sources[index]); // which embed of the editor it is, or PICTURE
      return box;
    });
    if (!isSpoilered) {
      embedList.replaceChildren(...boxes);
      return;
    }
    // A cover that was clicked open stays open while typing (each redraw makes new covers).
    const wereRevealed = [...embedList.children].map(cover => cover.classList.contains('revealed'));
    embedList.replaceChildren(...boxes.map((box, index) => spoilerCover(box, wereRevealed[index] ?? false)));
  }

  /**
   * The exact text that is posted (each embed's part labelled), and how full each part is.
   * @param {Parameters<LivePreview['updatePreview']>[0]} payload
   */
  #showRaw(payload) {
    const { rawOutput, charBadge } = this.DataRef;
    const { content, embeds = [], sources = [] } = payload;
    const embedTexts = embeds.map(({ title, url, description, image }, index) => {
      const source = sources[index];
      const heading = source === PICTURE ? '[Picture]' : `[Embed ${source + 1}]`;
      const lines = [title, url, description, image?.url].filter(Boolean);
      return `${heading}\n${lines.join('\n')}`;
    });
    rawOutput.textContent = [content, ...embedTexts].filter(Boolean).join('\n\n');

    const messageCount = `${content.length} / ${LIMITS.content} chars`;
    const embedCount = `${embeds.length} embed(s) ${embedCounts(payload).total} / ${LIMITS.embed}`;
    charBadge.textContent = embeds.length ? `${messageCount} | ${embedCount}` : messageCount;
  }

  /** @param {boolean} isRaw the raw text instead of the message as Discord shows it */
  #setTab(isRaw) {
    const refs = this.DataRef;
    refs.renderedPane.hidden = isRaw;
    refs.rawPane.hidden = !isRaw;
    refs.tabRenderedBtn.setAttribute('aria-pressed', !isRaw);
    refs.tabRawBtn.setAttribute('aria-pressed', isRaw);
  }
}
