import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY } from '../../js/webhook.js';
import { debounce } from '../../js/util.js';
import { confirmAction } from '../../js/confirm.js';

export default class WebhookInput extends Component {
  #saveAndEmit = () => {};
  #pendingSave = false; // an edit made here that has not reached localStorage yet

  ComponentReady() {
    const dr = this.DataRef;
    this.list = dr.webhookList;

    // Typing fires per keystroke; persist/announce once things settle (and on the way out).
    this.#saveAndEmit = debounce(() => {
      this.#pendingSave = false;
      localStorage.setItem(STORAGE_WEBHOOK_KEY, JSON.stringify(this.#readRows()));
      this.#emitChange();
    }, 250);
    window.addEventListener('pagehide', () => this.#saveAndEmit.flush());

    this.list.addEventListener('webhook-row-change', () => this.#queueSave());
    this.list.addEventListener('webhook-row-status', () => this.#updateSendAll());
    this.list.addEventListener('webhook-row-remove', async (e) => {
      const row = e.target;
      // An empty row has nothing to lose, so it goes without asking.
      if ((row.Name || row.Url) && !await confirmAction('Remove Webhook', `Remove webhook "${row.Name || 'unnamed'}"?`)) return;
      row.remove();
      if (this.list.children.length === 0) this.#addRow();
      this.#queueSave();
    });

    this.#loadInitial();

    // Another tab changed the list: follow it, unless an edit made here is still on its way out.
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_WEBHOOK_KEY || this.#pendingSave) return;
      let items;
      try {
        items = JSON.parse(e.newValue) || [];
      } catch {
        return; // corrupt entry: ignore
      }
      if (!Array.isArray(items)) return;
      const normalized = items.map(i => ({ name: i.name ?? '', url: i.url ?? '', included: i.included !== false }));
      if (JSON.stringify(normalized) === JSON.stringify(this.#readRows())) return;

      this.list.replaceChildren();
      for (const item of items.length ? items : [{}]) this.#addRow(item);
      this.#emitChange();
      this.Emit('toast', { message: 'Webhooks updated from another tab' });
    });

    dr.addWebhookBtn.addEventListener('click', () => {
      this.#addRow();
      this.#queueSave();
    });

    // Same action as the Templates panel button (handled in js/main.js).
    dr.copyEditBtn.addEventListener('click', () => this.Emit('copy-edit-link'));

    dr.copyBtn.addEventListener('click', async () => {
      // Only ticked webhooks travel in the link (same rule as Send to All).
      const picked = this.webhooks.filter(w => w.included).map(({ name, url }) => ({ name, url }));
      const toast = (message) => this.Emit('toast', { message });
      if (!picked.length) return toast('Tick at least one webhook with a URL to build a setup link.');
      const names = picked.map(w => w.name || 'unnamed').join(', ');
      const ok = await confirmAction(
        'Copy Setup Link',
        `This link contains the secret URL of ${picked.length} webhook(s) (${names}). Anyone who has it can post to those channels, so only share it with people you trust. Copy it?`,
      );
      if (!ok) return;
      const link = `${window.location.origin}${window.location.pathname}#webhooks=${encodeURIComponent(JSON.stringify(picked))}`;
      await navigator.clipboard.writeText(link);
      toast(`Setup link copied (${picked.length} webhook${picked.length === 1 ? '' : 's'})!`);
    });

    // No target = every webhook with a URL (handled in js/main.js).
    dr.sendAllBtn.addEventListener('click', () => this.Emit('webhook-action', { action: 'send' }));

    dr.clearBtn.addEventListener('click', async () => {
      if (this.webhooks.length && !await confirmAction('Reset Webhooks', `Remove all ${this.webhooks.length} webhook(s) from this browser?`)) return;
      this.list.innerHTML = '';
      this.#addRow();
      localStorage.removeItem(STORAGE_WEBHOOK_KEY);
      this.#emitChange();
    });
  }

  #busy = false;

  #queueSave() {
    this.#pendingSave = true;
    this.#saveAndEmit();
  }

  #readRows() {
    return this.rows.map(row => ({ name: row.Name, url: row.Url, included: row.Included }));
  }

  /** @returns {HTMLElement[]} every webhook-row, filled in or not */
  get rows() {
    return this.list ? [...this.list.children] : [];
  }

  /** Who "Send to All" posts to: only the rows that failed last time, if any, else every ticked row with a URL. */
  get sendAllRows() {
    const withUrl = this.rows.filter(row => row.Url && row.Included);
    const failed = withUrl.filter(row => row.Failed);
    return failed.length ? failed : withUrl;
  }

  /** Locks every send button (rows and Send to All) while a request is in flight. */
  set Busy(value) {
    this.#busy = value;
    this.rows.forEach(row => { row.Busy = value; });
    this.#updateSendAll();
  }

  #updateSendAll() {
    const btn = this.DataRef.sendAllBtn;
    const targets = this.sendAllRows;
    const failed = targets.filter(row => row.Failed).length;
    btn.textContent = failed ? `↻ Retry Failed (${failed})` : '➤ Send to All';
    btn.title = failed
      ? 'Re-send only to the webhooks that failed last time'
      : 'Post the message to every ticked webhook that has a URL (needs two or more)';
    btn.disabled = this.#busy || (!failed && targets.length < 2);
  }

  get webhooks() {
    return this.#readRows().filter(w => w.url.length > 0);
  }

  get value() {
    return this.webhooks[0]?.url || '';
  }

  #addRow({ name = '', url = '', included = true } = {}) {
    const row = document.createElement('webhook-row');
    this.list.appendChild(row);
    row.Name = name;
    row.Url = url;
    row.Included = included;
  }

  #loadInitial() {
    this.#importSetupLink();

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

  /** Opening a #webhooks= link adds its webhooks (new URLs only) to the ones already stored. */
  #importSetupLink() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#webhooks=')) return;
    try {
      const incoming = JSON.parse(decodeURIComponent(hash.slice('#webhooks='.length)));
      const stored = JSON.parse(localStorage.getItem(STORAGE_WEBHOOK_KEY)) || [];
      const known = new Set(stored.map(w => w.url));
      const added = incoming.filter(w => typeof w?.url === 'string' && w.url.trim() && !known.has(w.url.trim()))
        .map(w => ({ name: String(w.name ?? ''), url: w.url.trim() }));
      localStorage.setItem(STORAGE_WEBHOOK_KEY, JSON.stringify([...stored, ...added]));
    } catch {
      // malformed link: ignore it
    }
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  #emitChange() {
    this.#updateSendAll();
    this.dispatchEvent(new CustomEvent('webhook-change', {
      detail: { url: this.value, webhooks: this.webhooks },
      bubbles: true
    }));
  }
}
