import Component from '../component.js';
import { renderMessageText } from '../../js/webhook.js';
import { copyText } from '../../js/ui.js';
import { DEFAULT_COLOR, DEFAULT_FORMAT } from '../../js/defaults.js';

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

// Formatters are costly to build, so they are made once (the locale does not change while the page is open).
const RTF = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const FORMATS = {
  t: new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }),
  T: new Intl.DateTimeFormat([], { timeStyle: 'medium' }),
  d: new Intl.DateTimeFormat([], { dateStyle: 'short' }),
  D: new Intl.DateTimeFormat([], { dateStyle: 'long' }),
  F: new Intl.DateTimeFormat([], { dateStyle: 'full', timeStyle: 'short' }),
  f: new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short' }),
};

function formatRelative(unixSec) {
  const diffSec = Math.round(unixSec - Date.now() / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return RTF.format(diffSec, 'second');
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return RTF.format(diffMin, 'minute');
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 24) return RTF.format(diffHr, 'hour');
  return RTF.format(Math.round(diffHr / 24), 'day');
}

function formatTimestampPreview(unixSec, style) {
  const date = new Date(unixSec * 1000);
  if (style === 'R') return formatRelative(unixSec);
  return (FORMATS[style] ?? FORMATS.f).format(date);
}

function renderDiscordMarkdown(text) {
  let html = escapeHtml(text || '');

  // Discord timestamp tags: <t:1234567890:F>
  html = html.replace(/&lt;t:(\d+)(?::([tTdDfFR]))?&gt;/g, (_, unix, style) => {
    const formatted = formatTimestampPreview(Number(unix), style || DEFAULT_FORMAT);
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

    dr.copyBtn.addEventListener('click', async () => {
      const text = dr.rawOutput.textContent;
      if (!text) return;
      await copyText(text, 'Markdown copied to clipboard!');
    });
  }

  updatePreview(state) {
    const dr = this.DataRef;
    const text = renderMessageText(state);
    const html = renderDiscordMarkdown(text);

    dr.embedContainer.hidden = !state.embedMode;
    dr.plainContainer.hidden = state.embedMode;
    if (state.embedMode) {
      dr.embedContainer.style.borderLeftColor = state.embedColor || DEFAULT_COLOR;
      dr.embedTitle.textContent = state.embedTitle || 'Event';
      dr.embedDesc.innerHTML = html;
    } else {
      dr.plainContainer.innerHTML = html;
    }

    dr.rawOutput.textContent = text;
    dr.charBadge.textContent = `${text.length} / 2000 chars`;

    const overLimit = text.length > 2000;
    dr.warningBox.hidden = !overLimit;
    if (overLimit) {
      dr.warningText.textContent = `Message is ${text.length} characters (Discord limit is 2000).`;
    }
  }

  #setTab(raw) {
    const dr = this.DataRef;
    dr.renderedPane.hidden = raw;
    dr.rawPane.hidden = !raw;
    dr.tabRenderedBtn.style.background = raw ? 'transparent' : 'var(--discord-blurple)';
    dr.tabRenderedBtn.style.color = raw ? 'var(--discord-muted)' : 'var(--discord-text)';
    dr.tabRawBtn.style.background = raw ? 'var(--discord-blurple)' : 'transparent';
    dr.tabRawBtn.style.color = raw ? 'var(--discord-text)' : 'var(--discord-muted)';
  }
}
