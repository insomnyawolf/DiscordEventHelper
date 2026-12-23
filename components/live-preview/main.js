import Component from '../component.js';
import { limitProblem, embedCounts, LIMITS, FLAGS } from '../../js/webhook.js';
import { renderDiscordMarkdown, imagesHtml, spoilerHtml, escapeHtml } from '../../js/discord-markdown.js';
import { intToHex } from '../../js/util.js';
import { copyText } from '../../js/ui.js';
import { TIME } from '../../js/timestamps.js';

/**
 * An embed behind a spoiler cover, the same markup as a spoilered picture: blurred until clicked.
 * @param {HTMLElement} embed
 * @param {boolean} revealed already uncovered (the cover it replaces was)
 * @returns {HTMLElement}
 */
function spoilerCover(embed, revealed) {
  const tpl = document.createElement('template');
  tpl.innerHTML = spoilerHtml('md-spoiler-image md-spoiler-embed', 'Spoiler embed', '');
  const cover = /** @type {HTMLElement} */ (tpl.content.firstElementChild);
  cover.classList.toggle('revealed', revealed);
  cover.append(embed);
  return cover;
}

export default class LivePreview extends Component {
  ComponentReady() {
    const dr = this.DataRef;

    dr.tabRenderedBtn.addEventListener('click', () => this.#setTab(false));
    dr.tabRawBtn.addEventListener('click', () => this.#setTab(true));

    // Needs the editor state, so js/webhook-actions.js answers it.
    dr.copyEditBtn.addEventListener('click', () => this.Emit('copy-edit-link'));

    // Like Discord's own clock on a fresh message.
    dr.msgTime.textContent = `Today at ${TIME.format(new Date())}`;

    // Spoilers stay hidden until clicked (or activated with the keyboard).
    const reveal = (e) => e.target.closest?.('.md-spoiler, .md-spoiler-image')?.classList.toggle('revealed');
    dr.renderedPane.addEventListener('click', (e) => {
      // Clicking a shown embed (not a link in it) asks for it to be edited; a covered one is revealed first.
      const embed = e.target.closest?.('.embed');
      const covered = embed?.closest('.md-spoiler-embed:not(.revealed)');
      if (!embed || covered) return reveal(e); // an uncovered embed stays uncovered while it is edited
      if (e.target.closest('a')) return;
      if (e.target.closest('.md-spoiler')) return reveal(e);
      const index = [...dr.embedList.querySelectorAll('.embed')].indexOf(embed);
      this.Emit('preview-embed-select', { index });
    });
    dr.renderedPane.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        reveal(e);
      }
    });
    dr.copyBtn.addEventListener('click', async () => {
      const text = dr.rawOutput.textContent;
      if (!text) return;
      await copyText(text, 'Markdown copied to clipboard!');
    });
  }

  /**
   * Shows who the posts come from: a webhook's own name and picture (`identity`), or the stand-in.
   * @param {{ name?: string, avatarUrl?: string } | null} identity
   */
  setIdentity(identity) {
    const dr = this.DataRef;
    const name = identity?.name || 'Event Organizer';
    dr.botName.textContent = name;
    dr.avatar.Letter = identity ? name.charAt(0).toUpperCase() : 'BOT';
    dr.avatar.Src = identity?.avatarUrl;
  }

  /** @type {Map<File, string>} the uploaded pictures being shown, and their local (blob:) addresses */
  #uploads = new Map();

  /** What the preview loads for an embed image: an `attachment://` name becomes the picked file itself. */
  #imageSrc(url, files = []) {
    if (!url.startsWith('attachment://')) return url;
    const file = files.find(f => `attachment://${f.name}` === url)?.file;
    return file ? this.#localUrl(file) : '';
  }

  /** A local (blob:) address for a picked file, made once and kept while it is shown. */
  #localUrl(file) {
    if (!this.#uploads.has(file)) this.#uploads.set(file, URL.createObjectURL(file));
    return this.#uploads.get(file);
  }

  /** The files attached to the message, as Discord lists them under the text: pictures, then the other files. */
  #drawAttachments(files = []) {
    const attached = files.filter(f => f.attached);
    const pictures = attached.filter(f => f.file.type.startsWith('image/'));
    const others = attached.filter(f => !f.file.type.startsWith('image/'));
    const spoiler = (f) => f.name.startsWith('SPOILER_');
    this.DataRef.attachList.innerHTML =
      imagesHtml(pictures.map(f => ({ url: this.#localUrl(f.file), spoiler: spoiler(f) })))
      + others.map(f => {
        const line = `<div class="attach-file">📄 ${escapeHtml(f.file.name)}</div>`;
        return spoiler(f) ? spoilerHtml('md-spoiler-image', 'Spoiler file', line) : line;
      }).join('');
  }

  /** Lets go of the local addresses of pictures that are no longer picked. */
  #releaseUploads(files = []) {
    const kept = new Set(files.map(f => f.file));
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
   * @param {Map<string, HTMLImageElement>} oldImages pictures from the last drawing, by address: reused, so they don't flicker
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
      if (embed.url) {
        // A clickable title, as Discord draws it.
        const a = document.createElement('a');
        a.href = embed.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer nofollow';
        a.textContent = embed.title;
        title.append(a);
      } else {
        title.textContent = embed.title;
      }
      box.append(title);
    }
    if (embed.description) {
      const desc = document.createElement('div');
      desc.className = 'embed-desc';
      desc.innerHTML = renderDiscordMarkdown(embed.description).html;
      box.append(desc);
    }
    const src = this.#imageSrc(embed.image?.url ?? '', files);
    if (!src) return box;
    let img = oldImages.get(src);
    oldImages.delete(src);
    if (!img) {
      img = document.createElement('img');
      img.className = 'md-image embed-image';
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      // A picture that cannot load just disappears, as it would in Discord.
      img.addEventListener('error', () => img.remove());
      img.src = src;
    }
    box.append(img);
    return box;
  }

  /** @param {ReturnType<typeof buildWebhookPayload>} payload exactly what would be posted, fallbacks (color) included */
  updatePreview(payload) {
    const dr = this.DataRef;
    const embeds = payload.embeds ?? [];
    // With SUPPRESS_EMBEDS Discord shows no embeds at all: neither these nor the previews of links.
    const hidden = Boolean(payload.flags & FLAGS.SUPPRESS_EMBEDS);

    // The main text, then the embeds under it, as Discord stacks them.
    const main = renderDiscordMarkdown(payload.content);
    dr.plainContainer.hidden = !payload.content.trim();
    dr.plainContainer.innerHTML = main.html + (hidden ? '' : imagesHtml(main.images));
    this.#drawAttachments(payload.files);

    // The avatar's letter circle takes the first embed's colour (if any).
    const color = embeds[0] ? intToHex(embeds[0].color) : '';
    dr.avatar.style.setProperty('--avatar-bg', color || null);

    // Rebuilt on every change, keeping the pictures that are still there.
    const oldImages = new Map([...dr.embedList.querySelectorAll('.embed img')].map(img => [img.getAttribute('src'), img]));
    const drawn = hidden ? [] : embeds.map(embed => this.#embedElement(embed, payload.files, oldImages));
    // A spoilered link in the message hides every embed behind a spoiler, as Discord does.
    // A cover that was clicked open stays open while typing (each redraw makes new covers).
    const revealed = [...dr.embedList.children].map(el => el.classList.contains('revealed'));
    dr.embedList.replaceChildren(...(main.spoilerLink ? drawn.map((el, i) => spoilerCover(el, revealed[i] ?? false)) : drawn));
    this.#releaseUploads(payload.files);
    dr.hiddenNote.hidden = !hidden || !(embeds.length || main.images.length);

    // The exact text that is posted (each embed's part labelled), and how full each part is.
    const embedText = embeds.map((embed, i) => `[Embed ${i + 1}]\n` +
      [embed.title, embed.url, embed.description, embed.image?.url].filter(Boolean).join('\n'));
    dr.rawOutput.textContent = [payload.content, ...embedText].filter(Boolean).join('\n\n');
    dr.charBadge.textContent = `${payload.content.length} / ${LIMITS.content} chars` +
      (embeds.length ? ` | ${embeds.length} embed(s) ${embedCounts(payload).total} / ${LIMITS.embed}` : '');

    const problem = limitProblem(payload);
    dr.warningBox.hidden = !problem;
    dr.warningText.textContent = problem;
  }

  #setTab(raw) {
    const dr = this.DataRef;
    dr.renderedPane.hidden = raw;
    dr.rawPane.hidden = !raw;
    dr.tabRenderedBtn.setAttribute('aria-pressed', !raw);
    dr.tabRawBtn.setAttribute('aria-pressed', raw);
  }
}
