import Component from '../component.js';
import { buildWebhookPayload, renderMessageText } from '../../js/webhook.js';

export default class LivePreview extends Component {
  #lastText = '';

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
      if (!this.#lastText) return;
      await navigator.clipboard.writeText(this.#lastText);
      this.dispatchEvent(new CustomEvent('toast', { detail: { message: 'Markdown copied to clipboard!' }, bubbles: true }));
    });

    this.sendBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('send-discord', { bubbles: true }));
    });
  }

  updatePreview(state) {
    const text = renderMessageText(state);
    this.#lastText = text;

    if (state.embedMode) {
      this.plainContainer.classList.add('hidden');
      this.embedContainer.classList.remove('hidden');
      this.embedContainer.style.borderLeftColor = state.embedColor || '#5865f2';
      this.embedTitle.textContent = state.embedTitle || 'Event';
      this.embedDesc.textContent = text;
    } else {
      this.embedContainer.classList.add('hidden');
      this.plainContainer.classList.remove('hidden');
      this.plainContainer.textContent = text;
    }

    const payload = buildWebhookPayload(state);
    this.rawOutput.textContent = JSON.stringify(payload, null, 2);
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
