import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY, createStore } from '../../js/storage.js';
import { confirmAction } from '../../js/confirm.js';
import { showToast, copyText } from '../../js/ui.js';
import { pageLink, takeFragment } from '../../js/util.js';

/**
 * One saved webhook.
 * @typedef {object} StoredWebhook
 * @property {string} name label for the user
 * @property {string} url the webhook URL (a secret)
 * @property {boolean} included ticked: the toolbar actions apply to it
 * @property {string} username display name posts are sent as ('' = the webhook's own)
 * @property {string} avatarUrl avatar posts are sent with ('' = the webhook's own)
 */

/**
 * Fills in whatever an entry lacks.
 * @param {Partial<StoredWebhook>} item
 * @returns {StoredWebhook}
 */
function normalizeWebhook(item) {
  return {
    name: String(item.name ?? ''),
    url: String(item.url ?? '').trim(),
    included: item.included !== false,
    username: String(item.username ?? ''),
    avatarUrl: String(item.avatarUrl ?? ''),
  };
}

export default class WebhookInput extends Component {
  /** @type {ReturnType<typeof createStore> | null} the saved webhook list, shared with other tabs */
  #store = null;
  /** @type {boolean} a send is in flight */
  #busy = false;

  ComponentReady() {
    const dr = this.DataRef;

    dr.webhookList.addEventListener('webhook-row-change', () => this.#changed());
    dr.webhookList.addEventListener('webhook-row-identity', () => this.Emit('webhook-change'));
    dr.webhookList.addEventListener('webhook-row-status', () => this.#updateToolbar());
    dr.webhookList.addEventListener('webhook-row-copy-setup', (e) => this.#copySetup(e.target));
    dr.selectAll.addEventListener('change', () => {
      this.rows.forEach(row => { row.Included = dr.selectAll.checked; });
      this.#changed();
    });

    dr.removeBtn.addEventListener('click', async () => {
      const picked = this.rows.filter(row => row.Included);
      // Empty rows have nothing to lose, so they go without asking.
      const filled = picked.filter(row => row.Name || row.Url);
      if (filled.length) {
        const names = filled.map(row => row.DisplayName).join(', ');
        if (!await confirmAction('Remove Webhooks', `Remove ${filled.length} webhook(s) (${names}) from this browser?`)) return;
      }
      picked.forEach(row => row.remove());
      if (!this.rows.length) this.#addRow();
      this.#changed();
    });

    // Typing fires per keystroke; the list is saved and announced once things settle.
    this.#store = createStore(STORAGE_WEBHOOK_KEY, {
      read: () => this.rows.map(row => row.Data),
      accept: value => value === null ? [] : Array.isArray(value) ? value.map(normalizeWebhook) : undefined,
      // Another tab changed the list: follow it, unless an edit made here is still on its way out.
      onRemote: (items, pending) => {
        if (pending) return;
        this.#renderRows(items);
        showToast('Webhooks updated from another tab');
      },
      onSave: () => this.#emitChange(),
    });
    const imported = this.#importSetupLink(this.#store.stored ?? []);
    this.#renderRows(imported ?? this.#store.stored ?? []);
    if (imported) this.#store.save();
    // The rows' class may load after this one; until then they can't be counted.
    customElements.whenDefined('webhook-row').then(() => this.#updateToolbar());

    dr.addWebhookBtn.addEventListener('click', () => {
      this.#addRow();
      this.#changed();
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
      `This link contains the secret URL of the webhook "${row.DisplayName}". Anyone who has it can post to that channel, so only share it with people you trust. Copy it?`,
    );
    if (!ok) return;
    const { name, url, username, avatarUrl } = row.Data;
    const entry = { name, url, username, avatarUrl };
    const link = pageLink(`webhooks=${encodeURIComponent(JSON.stringify([entry]))}`);
    await copyText(link, 'Setup link copied!');
  }

  /** An edit made here: refresh the toolbar now, save once things settle. */
  #changed() {
    this.#updateToolbar();
    this.#store.save();
  }

  /** @returns {HTMLElement[]} every webhook-row, filled in or not */
  get rows() {
    return [...this.DataRef.webhookList.children];
  }

  /** Who a send posts to: selected rows with a URL; for the message, only the ones that failed last time if any did. */
  targetRows(kind) {
    const targets = this.rows.filter(row => row.Url && row.Included);
    const failed = kind === 'message' ? targets.filter(row => row.MessageFailed) : [];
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
    const failed = withUrl.filter(row => row.MessageFailed).length;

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

  /** Who the preview should show as posting: the first ticked webhook with a name or picture (its override, else its own in Discord), else null. */
  get previewIdentity() {
    const row = this.rows.find(r => r.Included && (r.PostName || r.PostAvatar));
    return row ? { name: row.PostName, avatarUrl: row.PostAvatar } : null;
  }

  #addRow(item = {}) {
    const row = document.createElement('webhook-row');
    this.DataRef.webhookList.appendChild(row);
    row.Data = item;
    row.Expanded = !item.url; // a new entry opens so the URL can be pasted; a filled one stays tidy
  }

  /** Replaces the list with these entries (one empty row when there are none) and announces it. */
  #renderRows(items) {
    this.DataRef.webhookList.replaceChildren();
    for (const item of items.length ? items : [{}]) this.#addRow(item);
    this.#emitChange();
  }

  /**
   * Opening a #webhooks= link adds its webhooks (new URLs only) to the stored ones.
   * @param {StoredWebhook[]} stored
   * @returns {StoredWebhook[] | null} the combined list, or null when there was no (readable) link
   */
  #importSetupLink(stored) {
    const match = takeFragment(/^#webhooks=(.*)$/);
    if (!match) return null;
    try {
      const incoming = JSON.parse(decodeURIComponent(match[1]));
      const known = new Set(stored.map(w => w.url));
      const added = incoming.filter(w => typeof w?.url === 'string' && w.url.trim() && !known.has(w.url.trim())).map(normalizeWebhook);
      return [...stored, ...added];
    } catch {
      return null; // malformed link: ignore it
    }
  }

  #emitChange() {
    this.#updateToolbar();
    this.Emit('webhook-change');
  }
}
