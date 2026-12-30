import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY, createStore, sameJSON } from '../../js/storage.js';
import { confirmAction } from '../../js/confirm.js';
import { showToast, copyText } from '../../js/ui.js';
import { pageLink, takeFragment, arrangeChildren } from '../../js/util.js';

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

/**
 * @param {StoredWebhook} webhook
 * @returns {boolean} whether there is anything in it
 */
function isFilled({ name, url, username, avatarUrl }) {
  return Boolean(name || url || username || avatarUrl);
}

/**
 * @param {StoredWebhook[]} a
 * @param {StoredWebhook[]} b
 * @returns {boolean} whether two lists are the same, but for entries without anything in them
 */
function sameWebhooks(a, b) {
  return sameJSON(a.filter(isFilled), b.filter(isFilled));
}

/**
 * A stored list with every entry complete.
 * @param {any} value null when nothing was stored yet
 * @returns {StoredWebhook[] | undefined} undefined when it is no list at all
 */
function acceptWebhooks(value) {
  if (value === null) return [];
  return Array.isArray(value) ? value.map(normalizeWebhook) : undefined;
}

/**
 * The webhooks to post to. It keeps them in localStorage, but js/page-history.js says when: each edit is announced as
 * `webhook-edit`.
 */
export default class WebhookInput extends Component {
  /** @type {ReturnType<typeof createStore> | null} the saved webhook list, shared with other tabs */
  #store = null;
  /** @type {boolean} there is an edit that has not been saved yet */
  #hasUnsavedEdit = false;
  /** @type {boolean} a send is in flight */
  #isBusy = false;

  ComponentReady() {
    this.#setupList();
    // The sending itself lives in js/webhook-actions.js.
    const { sendBtn, sendLinkBtn } = this.DataRef;
    sendBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'message' }));
    sendLinkBtn.addEventListener('click', () => this.Emit('webhook-send', { kind: 'link' }));

    this.#store = createStore(STORAGE_WEBHOOK_KEY, {
      read: () => this.items,
      same: sameWebhooks,
      accept: acceptWebhooks,
      // Another tab changed the list: follow it, unless an edit made here is still on its way out.
      onRemote: (items) => {
        if (this.#hasUnsavedEdit) return;
        this.restore(items);
        this.Emit('webhooks-remote');
        showToast('Webhooks updated from another tab');
      },
    });
    const stored = this.#store.stored ?? [];
    const imported = this.#importSetupLink(stored);
    this.restore(imported ?? stored);
    if (imported) this.#store.save();
  }

  #setupList() {
    const { webhookList, selectAll, addWebhookBtn, removeBtn } = this.DataRef;
    webhookList.addEventListener('webhook-row-change', () => this.#changed());
    webhookList.addEventListener('webhook-row-copy-setup', event => this.#copySetup(event.target));
    selectAll.addEventListener('change', () => {
      this.rows.forEach(row => { row.Included = selectAll.checked; });
      this.#changed();
    });
    addWebhookBtn.addEventListener('click', () => {
      this.#addRow();
      this.#changed();
    });
    removeBtn.addEventListener('click', () => this.#removeSelected());
  }

  #removeSelected() {
    const selected = this.rows.filter(row => row.Included);
    const filled = selected.filter(row => row.Name || row.Url); // nothing to miss in the empty ones
    const names = filled.map(row => `"${row.DisplayName}"`).join(', ');
    selected.forEach(row => row.remove());
    if (!this.rows.length) this.#addRow();
    this.#changed();
    if (names) this.Emit('undo-offer', { message: `Removed ${names}` });
  }

  /** Copies a link that adds this one webhook to someone else's browser (it carries the secret URL, hence the warning). */
  async #copySetup(row) {
    if (!row.Url) {
      showToast('Enter this webhook\'s URL first.', true);
      return;
    }
    const isConfirmed = await confirmAction(
      'Copy Setup Link',
      `This link contains the secret URL of the webhook "${row.DisplayName}". Anyone who has it can post to `
        + 'that channel, so only share it with people you trust. Copy it?',
    );
    if (!isConfirmed) return;
    const { included, ...entry } = row.Data;
    const data = encodeURIComponent(JSON.stringify([entry]));
    await copyText(pageLink(`webhooks=${data}`), 'Setup link copied!');
  }

  /** An edit made here: refresh the toolbar now, the rest once it is saved. */
  #changed() {
    this.#hasUnsavedEdit = true;
    this.#updateToolbar();
    this.Emit('webhook-edit');
  }

  /** Writes the list to localStorage, if it is not what is there. */
  save() {
    this.#hasUnsavedEdit = false;
    this.#store.save();
  }

  /** @returns {StoredWebhook[]} */
  get items() {
    return this.rows.map(row => row.Data);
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
  get Busy() { return this.#isBusy; }
  set Busy(value) {
    this.#isBusy = value;
    this.#updateToolbar();
  }

  /** Counts, labels and enabled state of the toolbar, from the current selection. */
  #updateToolbar() {
    const refs = this.DataRef;
    const rows = this.rows;
    const selected = rows.filter(row => row.Included);
    const withUrl = selected.filter(row => row.Url);
    const failed = withUrl.filter(row => row.MessageFailed).length;

    refs.sendBtn.textContent = failed ? `↻ Retry Failed (${failed})` : `➤ Send (${withUrl.length})`;
    refs.sendBtn.title = failed
      ? 'Re-send only to the webhooks that failed last time'
      : 'Post the message to the selected webhooks that have a URL';
    refs.sendBtn.disabled = this.#isBusy || !withUrl.length;
    refs.sendLinkBtn.disabled = this.#isBusy || !withUrl.length;
    refs.removeBtn.textContent = `Remove (${selected.length})`;
    refs.removeBtn.disabled = this.#isBusy || !selected.length;
    refs.selectAll.checked = selected.length === rows.length;
    refs.selectAll.indeterminate = selected.length > 0 && selected.length < rows.length;
  }

  /**
   * Who the preview should show as posting: the first ticked webhook with a name or picture (its override, else its own
   * in Discord), else null.
   */
  get previewIdentity() {
    const row = this.rows.find(({ Included, PostName, PostAvatar }) => Included && (PostName || PostAvatar));
    return row ? { name: row.PostName, avatarUrl: row.PostAvatar } : null;
  }

  #addRow(item = {}) {
    const row = document.createElement('webhook-row');
    this.DataRef.webhookList.appendChild(row);
    row.Data = item;
    row.Expanded = !item.url; // a new entry opens so the URL can be pasted; a filled one stays tidy
    return row;
  }

  /**
   * Shows these entries (one empty row when there are none), on the rows already there as far as possible: they keep
   * their status and the focus. Silent: no `webhook-edit`.
   * @param {StoredWebhook[]} items
   */
  restore(items) {
    const spare = this.rows;
    const entries = (items.length ? items : [{}]).map(normalizeWebhook);
    // First the rows that already show an entry, then any other for the entries left.
    const rows = entries.map((entry) => {
      const index = spare.findIndex(row => sameJSON(row.Data, entry));
      return index === -1 ? null : spare.splice(index, 1)[0];
    });
    entries.forEach((entry, index) => {
      if (rows[index]) return;
      const row = spare.shift();
      if (row) row.Data = entry;
      rows[index] = row ?? this.#addRow(entry);
    });
    spare.forEach(row => row.remove());
    arrangeChildren(this.DataRef.webhookList, rows);
    this.#updateToolbar();
  }

  /**
   * Opening a #webhooks= link adds its webhooks (new URLs only) to the stored ones.
   * @param {StoredWebhook[]} stored
   * @returns {StoredWebhook[] | null} the combined list, or null when there was no (readable) link
   */
  #importSetupLink(stored) {
    const match = takeFragment(/^#webhooks=(.*)$/);
    if (!match) return null;
    let incoming;
    try {
      incoming = JSON.parse(decodeURIComponent(match[1]));
    } catch {
      incoming = null;
    }
    if (!Array.isArray(incoming)) {
      // Said without its content: it carries webhook URLs, which are secrets.
      showToast('This setup link is damaged or incomplete (it may have been cut off when copied).', true);
      return null;
    }
    const knownUrls = new Set(stored.map(webhook => webhook.url));
    const added = incoming
      .filter(webhook => typeof webhook?.url === 'string')
      .map(normalizeWebhook)
      .filter(({ url }) => url && !knownUrls.has(url));
    return [...stored, ...added];
  }
}
