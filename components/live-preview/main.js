import Component from '../component.js';
import { buildWebhookPayload, textLimit } from '../../js/webhook.js';
import { renderDiscordMarkdown, imagesHtml } from '../../js/discord-markdown.js';
import { copyText } from '../../js/ui.js';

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

  updatePreview(state) {
    const dr = this.DataRef;
    // Exactly what would be posted, fallbacks (title, color) included.
    const payload = buildWebhookPayload(state);
    const embed = payload.embeds?.[0];
    const { text, limit } = textLimit(payload);
    const { html, images } = renderDiscordMarkdown(text);

    dr.embedContainer.hidden = !embed;
    dr.plainContainer.hidden = !!embed;
    if (embed) {
      dr.embedContainer.style.borderLeftColor = `#${embed.color.toString(16).padStart(6, '0')}`;
      dr.embedTitle.textContent = embed.title;
      dr.embedDesc.innerHTML = html;
      // The embed's own picture goes under the text, as Discord shows it; links in the text stay links.
      const image = embed.image?.url ?? '';
      dr.embedImage.hidden = !image;
      if (image && dr.embedImage.getAttribute('src') !== image) dr.embedImage.src = image;
    } else {
      // Discord previews image links under a plain message.
      dr.plainContainer.innerHTML = html + imagesHtml(images);
    }

    dr.rawOutput.textContent = text;
    dr.charBadge.textContent = `${text.length} / ${limit} chars`;

    const overLimit = text.length > limit;
    dr.warningBox.hidden = !overLimit;
    if (overLimit) {
      dr.warningText.textContent = `Message is ${text.length} characters (Discord limit is ${limit}).`;
    }
  }

  #setTab(raw) {
    const dr = this.DataRef;
    dr.renderedPane.hidden = raw;
    dr.rawPane.hidden = !raw;
    dr.tabRenderedBtn.setAttribute('aria-pressed', !raw);
    dr.tabRawBtn.setAttribute('aria-pressed', raw);
  }
}
