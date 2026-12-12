import Component from '../component.js';
import { renderMessageText } from '../../js/webhook.js';

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function formatRelative(unixSec) {
  const diffSec = Math.round(unixSec - Date.now() / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60) return rtf.format(diffSec, 'second');
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 24) return rtf.format(diffHr, 'hour');
  return rtf.format(Math.round(diffHr / 24), 'day');
}

function formatTimestampPreview(unixSec, style) {
  const date = new Date(unixSec * 1000);
  switch (style) {
    case 't': return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    case 'T': return date.toLocaleTimeString();
    case 'd': return date.toLocaleDateString();
    case 'D': return date.toLocaleDateString([], { dateStyle: 'long' });
    case 'F': return date.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' });
    case 'R': return formatRelative(unixSec);
    case 'f':
    default:
      return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
}

function renderDiscordMarkdown(text) {
  let html = escapeHtml(text || '');

  // Discord timestamp tags: <t:1234567890:F>
  html = html.replace(/&lt;t:(\d+)(?::([tTdDfFR]))?&gt;/g, (_, unix, style) => {
    const formatted = formatTimestampPreview(Number(unix), style || 'f');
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
    this.tabRenderedBtn = dr.tabRenderedBtn;
    this.tabRawBtn = dr.tabRawBtn;
    this.renderedPane = dr.renderedPane;
    this.rawPane = dr.rawPane;

    this.plainContainer = dr.plainContainer;
    this.embedContainer = dr.embedContainer;
    this.embedTitle = dr.embedTitle;
    this.embedDesc = dr.embedDesc;

    this.rawOutput = dr.rawOutput;
    this.charBadge = dr.charBadge;
    this.warningBox = dr.warningBox;
    this.warningText = dr.warningText;

    this.sendBtn = dr.sendBtn;
    this.sendLabel = dr.sendLabel;
    this.copyBtn = dr.copyBtn;

    this.tabRenderedBtn.addEventListener('click', () => this.#setTab(false));
    this.tabRawBtn.addEventListener('click', () => this.#setTab(true));

    this.copyBtn.addEventListener('click', async () => {
      const text = this.rawOutput.textContent;
      if (!text) return;
      await navigator.clipboard.writeText(text);
      this.dispatchEvent(new CustomEvent('toast', { detail: { message: 'Markdown copied to clipboard!' }, bubbles: true }));
    });

    this.sendBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('send-discord', { bubbles: true }));
    });
  }

  updatePreview(state) {
    const text = renderMessageText(state);
    const html = renderDiscordMarkdown(text);

    if (state.embedMode) {
      this.plainContainer.classList.add('hidden');
      this.embedContainer.classList.remove('hidden');
      this.embedContainer.style.borderLeftColor = state.embedColor || '#5865f2';
      this.embedTitle.textContent = state.embedTitle || 'Event';
      this.embedDesc.innerHTML = html;

      let img = this.embedContainer.querySelector('.embed-preview-img');
      if (state.embedImage) {
        if (!img) {
          img = document.createElement('img');
          img.className = 'embed-preview-img';
          img.style.cssText = 'margin-top: 0.5rem; max-width: 100%; border-radius: 0.375rem;';
          this.embedContainer.appendChild(img);
        }
        img.src = state.embedImage;
      } else if (img) {
        img.remove();
      }
    } else {
      this.embedContainer.classList.add('hidden');
      this.plainContainer.classList.remove('hidden');
      this.plainContainer.innerHTML = html;
    }

    this.rawOutput.textContent = text;
    this.charBadge.textContent = `${text.length} / 2000 chars`;

    const overLimit = text.length > 2000;
    this.warningBox.classList.toggle('hidden', !overLimit);
    if (overLimit) {
      this.warningText.textContent = `Message is ${text.length} characters (Discord limit is 2000).`;
    }
  }

  setSending(sending) {
    this.sendBtn.disabled = sending;
    this.sendLabel.textContent = sending ? 'Sending...' : 'Send to Discord';
  }

  #setTab(raw) {
    this.renderedPane.classList.toggle('hidden', raw);
    this.rawPane.classList.toggle('hidden', !raw);
    this.tabRenderedBtn.style.background = raw ? 'transparent' : 'var(--discord-blurple)';
    this.tabRenderedBtn.style.color = raw ? 'var(--discord-muted)' : 'var(--discord-text)';
    this.tabRawBtn.style.background = raw ? 'var(--discord-blurple)' : 'transparent';
    this.tabRawBtn.style.color = raw ? 'var(--discord-text)' : 'var(--discord-muted)';
  }
}
