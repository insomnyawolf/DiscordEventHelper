import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY } from '../../js/webhook.js';

export default class WebhookInput extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    this.list = dr.webhookList;
    this.addBtn = dr.addWebhookBtn;
    this.copyBtn = dr.copyBtn;
    this.clearBtn = dr.clearBtn;
    this.copyEditBtn = dr.copyEditBtn;

    this.#loadInitial();

    this.addBtn.addEventListener('click', () => {
      this.#addRow({ url: '' });
      this.#saveAndEmit();
    });

    this.copyBtn.addEventListener('click', async () => {
      const first = this.webhooks[0]?.url;
      if (!first) return;
      const link = `${window.location.origin}${window.location.pathname}#webhook=${encodeURIComponent(first)}`;
      await navigator.clipboard.writeText(link);
      this.dispatchEvent(new CustomEvent('toast', { detail: { message: 'Setup link copied to clipboard!' }, bubbles: true }));
    });

    this.copyEditBtn.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('copy-edit-link', { bubbles: true }));
    });

    this.clearBtn.addEventListener('click', () => {
      this.list.innerHTML = '';
      this.#addRow({ url: '' });
      localStorage.removeItem(STORAGE_WEBHOOK_KEY);
      this.#emitChange();
    });
  }

  get webhooks() {
    if (!this.list) return [];
    return [...this.list.querySelectorAll('.webhook-row')]
      .map(row => ({
        name: row.querySelector('input[data-role="name"]').value.trim(),
        url: row.querySelector('input[data-role="url"]').value.trim(),
      }))
      .filter(w => w.url.length > 0);
  }

  get value() {
    return this.webhooks[0]?.url || '';
  }

  #addRow({ name = '', url = '' }) {
    const row = document.createElement('div');
    row.className = 'webhook-row';
    row.innerHTML = `
      <div class="webhook-input-row">
        <input data-role="name" type="text" placeholder="Name" />
        <input data-role="url" type="password" autocomplete="off" spellcheck="false"
          placeholder="https://discord.com/api/webhooks/..." />
        <button data-role="toggle" type="button" class="btn-secondary" title="Show/hide URL">👁</button>
        <button data-role="sendLink" type="button" class="btn-secondary" title="Send only the edit link to this webhook">🔗</button>
        <button data-role="send" type="button" class="btn-send" title="Send message to this webhook">➤</button>
        <button data-role="remove" type="button" class="btn-reset" title="Remove webhook">✕</button>
      </div>
    `;

    const nameInput = row.querySelector('input[data-role="name"]');
    const urlInput = row.querySelector('input[data-role="url"]');
    const toggleBtn = row.querySelector('button[data-role="toggle"]');
    const removeBtn = row.querySelector('button[data-role="remove"]');
    const sendBtn = row.querySelector('button[data-role="send"]');
    const sendLinkBtn = row.querySelector('button[data-role="sendLink"]');

    nameInput.value = name;
    urlInput.value = url;

    nameInput.addEventListener('input', () => this.#saveAndEmit());
    urlInput.addEventListener('input', () => this.#saveAndEmit());
    toggleBtn.addEventListener('click', () => {
      urlInput.type = urlInput.type === 'password' ? 'text' : 'password';
    });
    sendBtn.addEventListener('click', () => {
      const targetUrl = urlInput.value.trim();
      if (!targetUrl) return;
      this.dispatchEvent(new CustomEvent('send-discord', {
        detail: {
          target: {
            name: nameInput.value.trim(),
            url: targetUrl,
          }
        },
        bubbles: true
      }));
    });
    sendLinkBtn.addEventListener('click', () => {
      const targetUrl = urlInput.value.trim();
      if (!targetUrl) return;
      this.dispatchEvent(new CustomEvent('send-edit-link', {
        detail: { target: { name: nameInput.value.trim(), url: targetUrl } },
        bubbles: true
      }));
    });
    removeBtn.addEventListener('click', () => {
      row.remove();
      if (this.list.children.length === 0) {
        this.#addRow({ url: '' });
      }
      this.#saveAndEmit();
    });

    this.list.appendChild(row);
  }

  #loadInitial() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#webhook=')) {
      const decoded = decodeURIComponent(hash.slice('#webhook='.length)).trim();
      if (decoded) {
        localStorage.setItem(STORAGE_WEBHOOK_KEY, JSON.stringify([{ url: decoded }]));
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }

    let items = [];
    const raw = localStorage.getItem(STORAGE_WEBHOOK_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        items = Array.isArray(parsed) ? parsed : [{ url: String(parsed) }];
      } catch {
        items = [{ url: raw }];
      }
    }

    if (items.length === 0) {
      items = [{ url: '' }];
    }
    for (const item of items) {
      this.#addRow(item);
    }
    this.#emitChange();
  }

  #saveAndEmit() {
    const all = [...this.list.querySelectorAll('.webhook-row')].map(row => ({
      name: row.querySelector('input[data-role="name"]').value.trim(),
      url: row.querySelector('input[data-role="url"]').value.trim(),
    }));
    localStorage.setItem(STORAGE_WEBHOOK_KEY, JSON.stringify(all));
    this.#emitChange();
  }

  #emitChange() {
    this.dispatchEvent(new CustomEvent('webhook-change', {
      detail: { url: this.value, webhooks: this.webhooks },
      bubbles: true
    }));
  }
}
