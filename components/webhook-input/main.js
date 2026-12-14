import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY } from '../../js/webhook.js';
import { debounce } from '../../js/util.js';
import { confirmAction } from '../../js/confirm.js';

export default class WebhookInput extends Component {
  #saveAndEmit = () => {};

  ComponentReady() {
    const dr = this.DataRef;
    this.list = dr.webhookList;

    // Typing fires per keystroke; persist/announce once things settle (and on the way out).
    this.#saveAndEmit = debounce(() => {
      localStorage.setItem(STORAGE_WEBHOOK_KEY, JSON.stringify(this.#readRows()));
      this.#emitChange();
    }, 250);
    window.addEventListener('pagehide', () => this.#saveAndEmit.flush());

    this.list.addEventListener('webhook-row-change', () => this.#saveAndEmit());
    this.list.addEventListener('webhook-row-remove', async (e) => {
      const row = e.target;
      // An empty row has nothing to lose, so it goes without asking.
      if ((row.Name || row.Url) && !await confirmAction('Remove Webhook', `Remove webhook "${row.Name || 'unnamed'}"?`)) return;
      row.remove();
      if (this.list.children.length === 0) this.#addRow();
      this.#saveAndEmit();
    });

    this.#loadInitial();

    dr.addWebhookBtn.addEventListener('click', () => {
      this.#addRow();
      this.#saveAndEmit();
    });

    dr.copyBtn.addEventListener('click', async () => {
      const first = this.webhooks[0]?.url;
      if (!first) return;
      const link = `${window.location.origin}${window.location.pathname}#webhook=${encodeURIComponent(first)}`;
      await navigator.clipboard.writeText(link);
      this.dispatchEvent(new CustomEvent('toast', { detail: { message: 'Setup link copied to clipboard!' }, bubbles: true }));
    });

    dr.clearBtn.addEventListener('click', async () => {
      if (this.webhooks.length && !await confirmAction('Reset Webhooks', `Remove all ${this.webhooks.length} webhook(s) from this browser?`)) return;
      this.list.innerHTML = '';
      this.#addRow();
      localStorage.removeItem(STORAGE_WEBHOOK_KEY);
      this.#emitChange();
    });
  }

  #readRows() {
    return [...this.list.children].map(row => ({ name: row.Name, url: row.Url }));
  }

  get webhooks() {
    return this.list ? this.#readRows().filter(w => w.url.length > 0) : [];
  }

  get value() {
    return this.webhooks[0]?.url || '';
  }

  #addRow({ name = '', url = '' } = {}) {
    const row = document.createElement('webhook-row');
    this.list.appendChild(row);
    row.Name = name;
    row.Url = url;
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
    try {
      items = JSON.parse(localStorage.getItem(STORAGE_WEBHOOK_KEY)) || [];
    } catch {
      // corrupt entry: start empty
    }

    for (const item of items.length ? items : [{}]) {
      this.#addRow(item);
    }
    this.#emitChange();
  }

  #emitChange() {
    this.dispatchEvent(new CustomEvent('webhook-change', {
      detail: { url: this.value, webhooks: this.webhooks },
      bubbles: true
    }));
  }
}
