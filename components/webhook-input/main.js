import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY, readJSON, writeJSON, onRemoteChange } from '../../js/storage.js';
import { debounce } from '../../js/util.js';
import { confirmAction } from '../../js/confirm.js';
import { showToast, copyText } from '../../js/ui.js';

/**
 * One saved webhook. The `id` belongs to the entry itself (never the name or URL), so two webhooks
 * that look alike, say the same channel name in two servers, stay two entries.
 * @typedef {object} StoredWebhook
 * @property {string} id
 * @property {string} name label for the user
 * @property {string} url the webhook URL (a secret)
 * @property {boolean} included ticked: the toolbar actions apply to it
 * @property {string} username display name posts are sent as ('' = the webhook's own)
 * @property {string} avatarUrl avatar posts are sent with ('' = the webhook's own)
 */

/**
 * Fills in whatever an entry lacks (an imported one has no id).
 * @param {Partial<StoredWebhook>} [item]
 * @returns {StoredWebhook}
 */
const normalizeWebhook = (item = {}) => ({
  id: item.id || crypto.randomUUID(),
  name: String(item.name ?? ''),
  url: String(item.url ?? '').trim(),
  included: item.included !== false,
  username: String(item.username ?? ''),
  avatarUrl: String(item.avatarUrl ?? ''),
});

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
    dr.webhookList.addEventListener('webhook-row-copy-setup', (e) => this.#copySetup(e.target));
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

    // Opened from the nav bar's pill: stays open while focus is inside, closes when it leaves or on Escape.
    this.addEventListener('focusout', (e) => {
      if (!this.contains(e.relatedTarget)) this.removeAttribute('data-open');
    });
    this.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.hasAttribute('data-open')) return;
      this.removeAttribute('data-open');
      document.activeElement?.blur();
    });

    this.#loadInitial();

    // Another tab changed the list: follow it, unless an edit made here is still on its way out.
    onRemoteChange(STORAGE_WEBHOOK_KEY, (value) => {
      const items = value ?? [];
      if (this.#pendingSave || !Array.isArray(items)) return;
      if (JSON.stringify(items.map(normalizeWebhook)) === JSON.stringify(this.#readRows())) return;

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

    // The sending itself lives in js/webhook-actions.js.
    dr.sendBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'message' }));
    dr.sendLinkBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'link' }));
  }

  /** Copies a link that adds this one webhook to someone else's browser (it carries the secret URL, hence the warning). */
  async #copySetup(row) {
    if (!row.Url) return showToast('Enter this webhook\'s URL first.', true);
    const ok = await confirmAction(
      'Copy Setup Link',
      `This link contains the secret URL of the webhook "${row.Name || 'unnamed'}". Anyone who has it can post to that channel, so only share it with people you trust. Copy it?`,
    );
    if (!ok) return;
    const entry = { name: row.Name, url: row.Url, username: row.Username, avatarUrl: row.AvatarUrl };
    const link = `${window.location.origin}${window.location.pathname}#webhooks=${encodeURIComponent(JSON.stringify([entry]))}`;
    await copyText(link, 'Setup link copied!');
  }

  #queueSave() {
    this.#pendingSave = true;
    this.#saveAndEmit();
  }

  #readRows() {
    return this.rows.map(row => ({
      id: row.Id, name: row.Name, url: row.Url, included: row.Included, username: row.Username, avatarUrl: row.AvatarUrl,
    }));
  }

  /** Brings the panel up and puts focus in it (the first webhook's name), e.g. from the nav bar's status pill. */
  Reveal() {
    this.setAttribute('data-open', '');
    this.scrollIntoView({ block: 'nearest' });
    this.rows[0]?.DataRef.nameInput.focus({ preventScroll: true });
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

  /** Who the preview should show as posting: the first ticked webhook that has a name or picture of its own, else null. */
  get previewIdentity() {
    const row = this.rows.find(r => r.Included && (r.Username || r.AvatarUrl));
    return row ? { name: row.Username, avatarUrl: row.AvatarUrl } : null;
  }

  #addRow(item) {
    const { id, name, url, included, username, avatarUrl } = normalizeWebhook(item);
    const row = document.createElement('webhook-row');
    this.DataRef.webhookList.appendChild(row);
    row.Id = id;
    row.Name = name;
    row.Url = url;
    row.Included = included;
    row.Username = username;
    row.AvatarUrl = avatarUrl;
    row.Expanded = !url; // a new entry opens so the URL can be pasted; a filled one stays tidy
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
        .map(w => normalizeWebhook(w)); // new ids: an imported webhook is a new entry here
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
