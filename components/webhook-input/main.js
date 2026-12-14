import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY, readJSON, writeJSON, onRemoteChange } from '../../js/storage.js';
import { debounce } from '../../js/util.js';
import { confirmAction } from '../../js/confirm.js';
import { showToast, copyText } from '../../js/ui.js';

export default class WebhookInput extends Component {
  #saveAndEmit = () => {};
  #pendingSave = false; // an edit made here that has not reached localStorage yet
  #busy = false; // a send is in flight

  ComponentReady() {
    const dr = this.DataRef;

    // Typing fires per keystroke; persist/announce once things settle (and on the way out).
    this.#saveAndEmit = debounce(() => {
      this.#pendingSave = false;
      writeJSON(STORAGE_WEBHOOK_KEY, this.#readRows());
      this.#emitChange();
    }, 250);
    window.addEventListener('pagehide', () => this.#saveAndEmit.flush());

    dr.webhookList.addEventListener('webhook-row-change', () => {
      this.#updateToolbar();
      this.#queueSave();
    });
    dr.webhookList.addEventListener('webhook-row-status', () => this.#updateToolbar());
    dr.selectAll.addEventListener('change', () => {
      this.rows.forEach(row => { row.Included = dr.selectAll.checked; });
      this.#updateToolbar();
      this.#queueSave();
    });

    dr.removeBtn.addEventListener('click', async () => {
      const picked = this.rows.filter(row => row.Included);
      // Empty rows have nothing to lose, so they go without asking.
      const filled = picked.filter(row => row.Name || row.Url);
      if (filled.length) {
        const names = filled.map(row => row.Name || 'unnamed').join(', ');
        if (!await confirmAction('Remove Webhooks', `Remove ${filled.length} webhook(s) (${names}) from this browser?`)) return;
      }
      picked.forEach(row => row.remove());
      if (!this.rows.length) this.#addRow();
      this.#updateToolbar();
      this.#queueSave();
    });

    this.#loadInitial();

    // Another tab changed the list: follow it, unless an edit made here is still on its way out.
    onRemoteChange(STORAGE_WEBHOOK_KEY, (value) => {
      const items = value ?? [];
      if (this.#pendingSave || !Array.isArray(items)) return;
      const normalized = items.map(i => ({ name: i.name ?? '', url: i.url ?? '', included: i.included !== false }));
      if (JSON.stringify(normalized) === JSON.stringify(this.#readRows())) return;

      dr.webhookList.replaceChildren();
      for (const item of items.length ? items : [{}]) this.#addRow(item);
      this.#emitChange();
      showToast('Webhooks updated from another tab');
    });

    dr.addWebhookBtn.addEventListener('click', () => {
      this.#addRow();
      this.#updateToolbar();
      this.#queueSave();
    });

    dr.copyBtn.addEventListener('click', async () => {
      // Only selected webhooks travel in the link.
      const picked = this.webhooks.filter(w => w.included).map(({ name, url }) => ({ name, url }));
      if (!picked.length) return showToast('Select at least one webhook with a URL to build a setup link.');
      const names = picked.map(w => w.name || 'unnamed').join(', ');
      const ok = await confirmAction(
        'Copy Setup Link',
        `This link contains the secret URL of ${picked.length} webhook(s) (${names}). Anyone who has it can post to those channels, so only share it with people you trust. Copy it?`,
      );
      if (!ok) return;
      const link = `${window.location.origin}${window.location.pathname}#webhooks=${encodeURIComponent(JSON.stringify(picked))}`;
      await copyText(link, `Setup link copied (${picked.length} webhook${picked.length === 1 ? '' : 's'})!`);
    });

    // The sending itself lives in js/webhook-actions.js.
    dr.sendBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'message' }));
    dr.sendLinkBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'link' }));
  }

  #queueSave() {
    this.#pendingSave = true;
    this.#saveAndEmit();
  }

  #readRows() {
    return this.rows.map(row => ({ name: row.Name, url: row.Url, included: row.Included }));
  }

  /** @returns {HTMLElement[]} every webhook-row, filled in or not */
  get rows() {
    return [...this.DataRef.webhookList.children];
  }

  /** Who a send posts to: selected rows with a URL; for the message, only the ones that failed last time if any did. */
  targetRows(kind) {
    const targets = this.rows.filter(row => row.Url && row.Included);
    const failed = kind === 'message' ? targets.filter(row => row.Failed) : [];
    return failed.length ? failed : targets;
  }

  /** True while a send is in flight; setting it locks the send buttons. */
  get Busy() { return this.#busy; }
  set Busy(value) {
    this.#busy = value;
    this.#updateToolbar();
  }

  /** Counts, labels and enabled state of the toolbar, from the current selection. */
  #updateToolbar() {
    const dr = this.DataRef;
    const rows = this.rows;
    const selected = rows.filter(row => row.Included);
    const withUrl = selected.filter(row => row.Url);
    const failed = this.targetRows('message').filter(row => row.Failed).length;

    dr.sendBtn.textContent = failed ? `↻ Retry Failed (${failed})` : `➤ Send (${withUrl.length})`;
    dr.sendBtn.title = failed
      ? 'Re-send only to the webhooks that failed last time'
      : 'Post the message to the selected webhooks that have a URL';
    dr.sendBtn.disabled = this.#busy || !withUrl.length;
    dr.sendLinkBtn.disabled = this.#busy || !withUrl.length;
    dr.copyLabel.textContent = `Setup (${withUrl.length})`;
    dr.copyBtn.disabled = !withUrl.length;
    dr.removeBtn.textContent = `Remove (${selected.length})`;
    dr.removeBtn.disabled = this.#busy || !selected.length;
    dr.selectAll.checked = selected.length === rows.length;
    dr.selectAll.indeterminate = selected.length > 0 && selected.length < rows.length;
  }

  get webhooks() {
    return this.#readRows().filter(w => w.url.length > 0);
  }

  get value() {
    return this.webhooks[0]?.url || '';
  }

  #addRow({ name = '', url = '', included = true } = {}) {
    const row = document.createElement('webhook-row');
    this.DataRef.webhookList.appendChild(row);
    row.Name = name;
    row.Url = url;
    row.Included = included;
  }

  #loadInitial() {
    this.#importSetupLink();

    const items = readJSON(STORAGE_WEBHOOK_KEY, []);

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
      const stored = readJSON(STORAGE_WEBHOOK_KEY, []);
      const known = new Set(stored.map(w => w.url));
      const added = incoming.filter(w => typeof w?.url === 'string' && w.url.trim() && !known.has(w.url.trim()))
        .map(w => ({ name: String(w.name ?? ''), url: w.url.trim() }));
      writeJSON(STORAGE_WEBHOOK_KEY, [...stored, ...added]);
    } catch {
      // malformed link: ignore it
    }
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  #emitChange() {
    this.#updateToolbar();
    this.Emit('webhook-change', { url: this.value });
  }
}
