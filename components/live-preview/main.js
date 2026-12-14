import Component from '../component.js';
import { buildWebhookPayload, textLimit } from '../../js/webhook.js';
import { formatAsDiscord } from '../../js/timestamps.js';
import { STYLE_LETTERS } from '../../js/tags.js';
import { copyText } from '../../js/ui.js';
import { DEFAULT_FORMAT } from '../../js/defaults.js';

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

// A Discord timestamp tag (<t:1234567890:F>) as it reads once the text is escaped.
const TIMESTAMP_TAG = new RegExp(`&lt;t:(\\d+)(?::([${STYLE_LETTERS}]))?&gt;`, 'g');

function renderDiscordMarkdown(text) {
  let html = escapeHtml(text || '');

  html = html.replace(TIMESTAMP_TAG, (_, unix, style) => {
    const formatted = formatAsDiscord(new Date(Number(unix) * 1000), style || DEFAULT_FORMAT);
    return `<span class="discord-ts" style="background:rgba(88,101,242,0.2);color:#dee0fc;padding:0 4px;border-radius:3px;">${formatted}</span>`;
  });

  // Inline code, bold, italic, underline, strikethrough, and inline image URLs
  html = html
    .replace(/`([^`]+)`/g, '<code class="discord-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(https?:\/\/\S+\.(?:png|jpe?g|gif|webp)(?:\?\S*)?)/gi, '<br><img src="$1" style="margin:0.35rem 0;max-width:100%;max-height:260px;border-radius:0.375rem;" /><br>')
    .replace(/\n/g, '<br>');

  return html;
}

export default class LivePreview extends Component {
  ComponentReady() {
    const dr = this.DataRef;

    dr.tabRenderedBtn.addEventListener('click', () => this.#setTab(false));
    dr.tabRawBtn.addEventListener('click', () => this.#setTab(true));

    // Needs the editor state, so js/webhook-actions.js answers it.
    dr.copyEditBtn.addEventListener('click', () => this.Emit('copy-edit-link'));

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
    const html = renderDiscordMarkdown(text);

    dr.embedContainer.hidden = !embed;
    dr.plainContainer.hidden = !!embed;
    if (embed) {
      dr.embedContainer.style.borderLeftColor = `#${embed.color.toString(16).padStart(6, '0')}`;
      dr.embedTitle.textContent = embed.title;
      dr.embedDesc.innerHTML = html;
    } else {
      dr.plainContainer.innerHTML = html;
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
