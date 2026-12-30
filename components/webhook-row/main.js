import Component from '../component.js';
import { isHttpUrl, debounce } from '../../js/util.js';

/** What a Discord webhook URL looks like (discord.com, its canary/ptb builds or the old discordapp.com). */
const DISCORD_WEBHOOK = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/;

/** How long after the last key the URL being typed is checked. */
const CHECK_DELAY_MS = 600;
/** How long the "sent" mark stays. */
const SENT_MARK_MS = 5000;
/** Discord refuses a post under a name with one of these in it. */
const REFUSED_NAMES = /discord|clyde/i;

/** How the outcome of a send looks, and how a screen reader names it. */
const STATUS_MARKS = {
  sending: { icon: '...', label: 'Sending' },
  ok: { icon: '✓', label: 'Sent' },
  error: { icon: '✗', label: 'Failed' },
};

/**
 * Asks Discord about a webhook (a GET on its URL needs no login).
 * @param {string} url
 * @returns {Promise<{ name: string, avatar: string, problem: string } | null>} its own name and picture in Discord, and
 *   what is wrong with it, in words; null when Discord could not be asked
 */
async function lookUpWebhook(url) {
  const found = { name: '', avatar: '', problem: '' };
  try {
    const response = await fetch(url);
    if (response.ok) {
      const { id, name, avatar } = await response.json();
      found.name = name ?? '';
      if (avatar) found.avatar = `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64`;
    } else if (response.status === 404 || response.status === 401) {
      found.problem = 'Discord does not know this webhook: it was deleted or the URL is wrong.';
    } else if (response.status !== 429) { // too many checks in a row says nothing about the webhook
      found.problem = `Could not check this webhook (HTTP ${response.status}).`;
    }
    return found;
  } catch {
    return null; // offline or blocked: this was only a check, and sending says so when it matters
  }
}

// One webhook target: selection tick, name, URL, the identity it posts as, and last-send status. Announces itself
// through events.
export default class WebhookRow extends Component {
  get Name() { return this.DataRef.nameInput.value.trim(); }

  /** The name to show for this entry: the one typed, else the webhook's own name in Discord. */
  get DisplayName() { return this.Name || this.#discordName || 'unnamed'; }

  /** The name posts will show: the "post as" override, else the webhook's own name in Discord (empty until checked). */
  get PostName() { return this.Username || this.#discordName; }

  /** The picture posts will show: the avatar override, else the webhook's own picture in Discord (empty if none). */
  get PostAvatar() { return this.AvatarUrl || this.#discordAvatar; }

  get Url() { return this.DataRef.urlInput.value.trim(); }

  /** Flags a URL that is not a Discord webhook. Only a hint: test servers and proxies still send. */
  #markUrl() {
    const url = this.Url;
    this.DataRef.urlInput.classList.toggle('invalid', Boolean(url) && !DISCORD_WEBHOOK.test(url));
  }

  /** Delays the webhook check while the URL is being typed */
  #checkSoon = debounce(() => this.#checkWebhook(), CHECK_DELAY_MS);
  /** @type {number} bumped for each check, so an older answer never overwrites a newer one */
  #checkId = 0;
  /** @type {string} the webhook's own name in Discord, once checked */
  #discordName = '';
  /** @type {string} the webhook's own picture in Discord (from its CDN), once checked; empty if it has none */
  #discordAvatar = '';

  /**
   * Asks Discord about the webhook: its own name becomes the placeholder and preview name, and a deleted or mistyped
   * webhook shows an error line.
   */
  async #checkWebhook() {
    this.#checkId++;
    const id = this.#checkId;
    const url = this.Url;
    this.#discordName = '';
    this.#discordAvatar = '';
    this.#refreshIdentity();
    if (!DISCORD_WEBHOOK.test(url)) return;
    const found = await lookUpWebhook(url);
    if (!found || id !== this.#checkId) return;
    this.#discordName = found.name;
    this.#discordAvatar = found.avatar;
    this.#refreshIdentity();
    this.Emit('webhook-row-identity');
    // Only the error line: the webhook hasn't failed a send, so the toolbar keeps offering Send rather than Retry.
    if (this.Failed) return;
    const { errorLine } = this.DataRef;
    errorLine.hidden = !found.problem;
    errorLine.textContent = found.problem;
  }

  /** @type {number} clears the "✓" sent mark after a moment */
  #statusTimer = 0;

  /** The display name posts are sent as (empty: the webhook's own name). */
  get Username() { return this.DataRef.usernameInput.value.trim(); }

  /** The avatar image URL posts are sent with, as typed (empty: the webhook's own picture). */
  get AvatarUrl() { return this.DataRef.avatarInput.value.trim(); }

  /** Whether the toolbar actions (send, post edit link, remove) apply to this webhook. */
  get Included() { return this.DataRef.includeInput.checked; }
  set Included(isIncluded) { this.DataRef.includeInput.checked = isIncluded !== false; }

  /** Everything stored about this webhook (see StoredWebhook in webhook-input). */
  get Data() {
    return {
      name: this.Name,
      url: this.Url,
      included: this.Included,
      username: this.Username,
      avatarUrl: this.AvatarUrl,
    };
  }
  set Data({ name, url, included, username, avatarUrl }) {
    const refs = this.DataRef;
    const isSameUrl = url === this.Url;
    refs.nameInput.value = name ?? '';
    refs.urlInput.value = url ?? '';
    refs.usernameInput.value = username ?? '';
    refs.avatarInput.value = avatarUrl ?? '';
    this.Included = included;
    if (isSameUrl) {
      this.#refreshIdentity();
      return;
    }
    this.MessageFailed = false; // that was the other URL
    this.SetStatus('');
    this.#markUrl();
    this.#checkWebhook(); // redraws the identity too
  }

  /** True when the last send to this webhook failed (and the URL hasn't been edited since). */
  get Failed() { return this.DataRef.status.dataset.state === 'error'; }

  /**
   * True while the last message sent here failed: what "Retry Failed" goes by. Apart from `Failed`, which an
   * edit link sets too.
   */
  MessageFailed = false;

  /** Shows the outcome of a send: 'sending' | 'ok' (fades) | 'error' (stays, message in the tooltip) | ''. */
  SetStatus(state, message = '') {
    clearTimeout(this.#statusTimer);
    const { status, errorLine } = this.DataRef;
    const { icon, label } = STATUS_MARKS[state] ?? { icon: '', label: '' };
    status.dataset.state = state;
    status.hidden = !state;
    status.textContent = icon;
    status.title = message;
    status.setAttribute('aria-label', label);

    const hasFailed = state === 'error';
    errorLine.hidden = !hasFailed;
    errorLine.textContent = hasFailed ? (message || 'Sending failed.') : '';
    if (state === 'ok') this.#statusTimer = setTimeout(() => this.SetStatus(''), SENT_MARK_MS);
  }

  /** Opens or closes the settings line (URL, name and avatar, setup link). */
  set Expanded(isExpanded) {
    const { identity, identityBtn } = this.DataRef;
    identity.hidden = !isExpanded;
    identityBtn.setAttribute('aria-expanded', String(isExpanded));
  }

  /** Redraws the "posts as" preview and flags the gear when an identity is set. */
  #refreshIdentity() {
    const refs = this.DataRef;
    const name = this.Username;
    const avatar = this.AvatarUrl;
    const shownName = this.PostName || this.Name;
    const defaultName = this.#discordName ? `"${this.#discordName}"` : "the webhook's own name";

    refs.nameInput.placeholder = this.#discordName || 'Name';
    refs.usernameInput.placeholder = `Optional: post as... (empty = ${defaultName})`;
    refs.previewName.textContent = shownName || 'Webhook';
    refs.previewName.classList.toggle('default', !name);
    refs.avatar.Letter = (shownName || '?').charAt(0).toUpperCase();
    refs.avatar.Src = this.PostAvatar;

    refs.avatarInput.classList.toggle('invalid', Boolean(avatar) && !isHttpUrl(avatar));
    // Discord answers 400 to these; say so before the send fails.
    refs.usernameInput.classList.toggle('invalid', REFUSED_NAMES.test(name));
    refs.identityBtn.classList.toggle('has-identity', Boolean(name || avatar));
  }

  ComponentReady() {
    const refs = this.DataRef;
    const changed = () => this.Emit('webhook-row-change');
    refs.includeInput.addEventListener('change', changed);
    for (const input of [refs.nameInput, refs.usernameInput, refs.avatarInput]) {
      input.addEventListener('input', () => {
        this.#refreshIdentity();
        changed();
      });
    }
    // A picture that cannot load shows as the letter; flag its URL.
    refs.avatar.addEventListener('avatar-error', () => {
      if (this.AvatarUrl) refs.avatarInput.classList.add('invalid');
    });
    refs.avatar.addEventListener('avatar-load', () => refs.avatarInput.classList.remove('invalid'));
    refs.identityBtn.addEventListener('click', () => { this.Expanded = refs.identity.hidden; });
    refs.urlInput.addEventListener('input', () => {
      this.MessageFailed = false;
      if (this.Failed) this.SetStatus('');
      this.#markUrl();
      this.#checkSoon();
      changed();
    });

    refs.toggleBtn.addEventListener('click', () => {
      const willShow = refs.urlInput.type === 'password';
      refs.urlInput.type = willShow ? 'text' : 'password';
      refs.toggleBtn.setAttribute('aria-pressed', String(willShow));
      refs.toggleBtn.setAttribute('aria-label', willShow ? 'Hide webhook URL' : 'Show webhook URL');
    });
    refs.copySetupBtn.addEventListener('click', () => this.Emit('webhook-row-copy-setup'));
  }
}
