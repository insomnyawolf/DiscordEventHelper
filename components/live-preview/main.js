import Component from '../component.js';
import { limitProblem, LIMITS } from '../../js/webhook.js';
import { renderDiscordMarkdown, imagesHtml } from '../../js/discord-markdown.js';
import { copyText } from '../../js/ui.js';
import { isHttpUrl } from '../../js/util.js';

export default class LivePreview extends Component {
  ComponentReady() {
    const dr = this.DataRef;

    dr.tabRenderedBtn.addEventListener('click', () => this.#setTab(false));
    dr.tabRawBtn.addEventListener('click', () => this.#setTab(true));

    // Needs the editor state, so js/webhook-actions.js answers it.
    dr.copyEditBtn.addEventListener('click', () => this.Emit('copy-edit-link'));

    // Like Discord's own clock on a fresh message.
    dr.msgTime.textContent = `Today at ${new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).format(new Date())}`;

    // Spoilers stay hidden until clicked (or activated with the keyboard).
    const reveal = (e) => e.target.closest?.('.md-spoiler')?.classList.toggle('revealed');
    dr.renderedPane.addEventListener('click', reveal);
    dr.renderedPane.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        reveal(e);
      }
    });
    // A picture that cannot load just disappears, as it would in Discord.
    dr.embedImage.addEventListener('error', () => { dr.embedImage.hidden = true; });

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
    const picture = isHttpUrl(identity?.avatarUrl) ? identity.avatarUrl : '';
    dr.botName.textContent = name;
    dr.avatarLetter.textContent = identity ? name.charAt(0).toUpperCase() : 'BOT';
    dr.avatarLetter.hidden = Boolean(picture);
    dr.avatarImg.hidden = !picture;
    if (picture && dr.avatarImg.getAttribute('src') !== picture) dr.avatarImg.src = picture;
    this.#paintAvatar();
  }

  #embedColor = ''; // '#rrggbb' of the embed being shown, '' when there is none
  #upload = { file: null, src: '' }; // the uploaded picture being shown, and its local address

  /** What the preview loads for an embed image: an `attachment://` name becomes the picked file itself. */
  #imageSrc(url, files) {
    if (!url.startsWith('attachment://')) return url;
    const file = files?.find(f => `attachment://${f.name}` === url)?.file ?? null;
    if (file !== this.#upload.file) {
      if (this.#upload.src) URL.revokeObjectURL(this.#upload.src);
      this.#upload = { file, src: file ? URL.createObjectURL(file) : '' };
    }
    return this.#upload.src;
  }

  /** The avatar is see-through behind a picture; otherwise it takes the embed colour (if any). */
  #paintAvatar() {
    const dr = this.DataRef;
    dr.avatar.style.background = !dr.avatarImg.hidden ? 'transparent' : this.#embedColor;
  }

  /** @param {ReturnType<typeof buildWebhookPayload>} payload exactly what would be posted, fallbacks (color) included */
  updatePreview(payload) {
    const dr = this.DataRef;
    const embed = payload.embeds?.[0];

    // The main text, then the embed under it, as Discord stacks them.
    const main = renderDiscordMarkdown(payload.content);
    dr.plainContainer.hidden = !payload.content.trim();
    dr.plainContainer.innerHTML = main.html + imagesHtml(main.images);

    this.#embedColor = embed ? `#${embed.color.toString(16).padStart(6, '0')}` : '';
    this.#paintAvatar();

    dr.embedContainer.hidden = !embed;
    if (embed) {
      dr.embedContainer.style.borderLeftColor = this.#embedColor;
      // With a picture the card is see-through; without one it is tinted with the embed colour.
      dr.embedContainer.style.background = embed.image ? 'transparent' : `${this.#embedColor}26`;
      dr.embedTitle.hidden = !embed.title;
      dr.embedTitle.replaceChildren();
      if (embed.url) {
        // A clickable title, as Discord draws it.
        const a = document.createElement('a');
        a.href = embed.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer nofollow';
        a.textContent = embed.title;
        dr.embedTitle.append(a);
      } else {
        dr.embedTitle.textContent = embed.title ?? '';
      }
      dr.embedDesc.hidden = !embed.description;
      dr.embedDesc.innerHTML = embed.description ? renderDiscordMarkdown(embed.description).html : '';
      const image = this.#imageSrc(embed.image?.url ?? '', payload.files);
      dr.embedImage.hidden = !image;
      if (image && dr.embedImage.getAttribute('src') !== image) dr.embedImage.src = image;
    }

    // The exact text that is posted (the embed's part labelled), and how full each part is.
    const embedText = embed ? [embed.title, embed.url, embed.description, embed.image?.url].filter(Boolean).join('\n') : '';
    dr.rawOutput.textContent = embed ? `${payload.content}${payload.content ? '\n\n' : ''}[Embed]\n${embedText}` : payload.content;
    dr.charBadge.textContent = `${payload.content.length} / ${LIMITS.content} chars` +
      (embed ? ` · embed ${(embed.description?.length ?? 0)} / ${LIMITS.description}` : '');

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
