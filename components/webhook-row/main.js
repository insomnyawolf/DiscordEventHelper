import Component from '../component.js';
import { isHttpUrl } from '../../js/util.js';

/** What a Discord webhook URL looks like (discord.com, its canary/ptb builds or the old discordapp.com). */
const DISCORD_WEBHOOK = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/;

// One webhook target: selection tick, name, URL, the identity it posts as, and last-send status. Announces itself through events.
export default class WebhookRow extends Component {
  get Name() { return this.DataRef.nameInput.value.trim(); }
  set Name(val) { this.DataRef.nameInput.value = val ?? ''; this.#refreshIdentity(); }

  /** The name to show for this entry: the one typed, else the webhook's own name in Discord. */
  get DisplayName() { return this.Name || this.#discordName; }

  /** The name posts will show: the "post as" override, else the webhook's own name in Discord (empty until checked). */
  get PostName() { return this.Username || this.#discordName; }

  /** The picture posts will show: the avatar override, else the webhook's own picture in Discord (empty if none). */
  get PostAvatar() { return this.AvatarUrl || this.#discordAvatar; }

  get Url() { return this.DataRef.urlInput.value.trim(); }
  set Url(val) { this.DataRef.urlInput.value = val ?? ''; this.#markUrl(); this.#checkWebhook(); }

  /** Flags a URL that is not a Discord webhook. Only a hint: test servers and proxies still send. */
  #markUrl() {
    const url = this.Url;
    this.DataRef.urlInput.classList.toggle('invalid', Boolean(url) && !DISCORD_WEBHOOK.test(url));
  }

  /** @type {number} delays the webhook check while the URL is being typed */
  #checkTimer = 0;
  /** @type {number} bumped for each check, so an older answer never overwrites a newer one */
  #checkId = 0;
  /** @type {string} the webhook's own name in Discord, once checked */
  #discordName = '';
  /** @type {string} the webhook's own picture in Discord (from its CDN), once checked; empty if it has none */
  #discordAvatar = '';

  /**
   * Asks Discord about the webhook (a GET on its URL needs no login): its own name becomes the
   * placeholder and preview name, and a deleted or mistyped webhook shows an error line.
   */
  async #checkWebhook() {
    const id = ++this.#checkId;
    const url = this.Url;
    this.#discordName = '';
    this.#discordAvatar = '';
    this.#refreshIdentity();
    if (!DISCORD_WEBHOOK.test(url)) return;
    let message = '';
    try {
      const res = await fetch(url);
      if (res.ok) {
        const hook = await res.json();
        if (id !== this.#checkId) return;
        this.#discordName = hook.name ?? '';
        this.#discordAvatar = hook.avatar ? `https://cdn.discordapp.com/avatars/${hook.id}/${hook.avatar}.png?size=64` : '';
      }
      else if (res.status === 404 || res.status === 401) message = 'Discord does not know this webhook: it was deleted or the URL is wrong.';
      else if (res.status !== 429) message = `Could not check this webhook (HTTP ${res.status}).`;
    } catch {
      return; // offline or blocked: say nothing, sending will report it
    }
    if (id !== this.#checkId) return;
    this.#refreshIdentity();
    this.Emit('webhook-row-identity');
    // Only the error line: the webhook hasn't failed a send, so the toolbar keeps offering Send rather than Retry.
    if (this.Failed) return;
    const { errorLine } = this.DataRef;
    errorLine.hidden = !message;
    errorLine.textContent = message;
  }

  /** @type {number} clears the "✓" sent mark after a moment */
  #statusTimer = 0;
  /** @type {string} the entry's own id (see StoredWebhook): never the name or URL */
  #id = crypto.randomUUID();

  /** Stable identifier of this entry. Not derived from the name or URL, so look-alike webhooks (same name, other server) never get mixed up. */
  get Id() { return this.#id; }
  set Id(val) { this.#id = val || crypto.randomUUID(); }

  /** The display name posts are sent as (empty: the webhook's own name). */
  get Username() { return this.DataRef.usernameInput.value.trim(); }
  set Username(val) { this.DataRef.usernameInput.value = val ?? ''; this.#refreshIdentity(); }

  /** The avatar image URL posts are sent with, as typed (empty: the webhook's own picture). */
  get AvatarUrl() { return this.DataRef.avatarInput.value.trim(); }
  set AvatarUrl(val) { this.DataRef.avatarInput.value = val ?? ''; this.#refreshIdentity(); }

  /** Whether the toolbar actions (send, setup link, remove) apply to this webhook. */
  get Included() { return this.DataRef.includeInput.checked; }
  set Included(val) { this.DataRef.includeInput.checked = val !== false; }

  /** Everything stored about this webhook (see StoredWebhook in webhook-input). */
  get Data() {
    return { id: this.Id, name: this.Name, url: this.Url, included: this.Included, username: this.Username, avatarUrl: this.AvatarUrl };
  }
  set Data({ id, name, url, included, username, avatarUrl }) {
    Object.assign(this, { Id: id, Name: name, Url: url, Included: included, Username: username, AvatarUrl: avatarUrl });
  }

  /** True when the last send to this webhook failed (and the URL hasn't been edited since). */
  get Failed() { return this.DataRef.status.dataset.state === 'error'; }

  /** Shows the outcome of a send: 'sending' | 'ok' (fades) | 'error' (stays, message in the tooltip) | ''. */
  SetStatus(state, message = '') {
    clearTimeout(this.#statusTimer);
    const el = this.DataRef.status;
    el.dataset.state = state;
    el.hidden = !state;
    el.textContent = { sending: '...', ok: '✓', error: '✗' }[state] ?? '';
    el.title = message;
    el.setAttribute('aria-label', { sending: 'Sending', ok: 'Sent', error: 'Failed' }[state] ?? '');
    const { errorLine } = this.DataRef;
    errorLine.hidden = state !== 'error';
    errorLine.textContent = state === 'error' ? (message || 'Sending failed.') : '';
    if (state === 'ok') this.#statusTimer = setTimeout(() => this.SetStatus(''), 5000);
    this.Emit('webhook-row-status');
  }

  /** Whether the settings line (URL, name and avatar, setup link) is open. */
  get Expanded() { return !this.DataRef.identity.hidden; }
  set Expanded(open) {
    const { identity, identityBtn } = this.DataRef;
    identity.hidden = !open;
    identityBtn.setAttribute('aria-expanded', String(open));
  }

  /** Redraws the "posts as" preview and flags the gear when an identity is set. */
  #refreshIdentity() {
    const dr = this.DataRef;
    const name = this.Username;
    const avatar = this.AvatarUrl;
    const validAvatar = isHttpUrl(avatar);

    const fallback = this.#discordName || this.Name;
    dr.nameInput.placeholder = this.#discordName || 'Name';
    dr.usernameInput.placeholder = `Optional: post as... (empty = ${this.#discordName ? `"${this.#discordName}"` : "the webhook's own name"})`;
    dr.previewName.textContent = name || fallback || 'Webhook';
    dr.previewName.classList.toggle('default', !name);
    dr.avatar.Letter = (name || fallback || '?').charAt(0).toUpperCase();
    dr.avatar.Src = avatar || this.#discordAvatar;

    dr.avatarInput.classList.toggle('invalid', Boolean(avatar) && !validAvatar);
    // Discord answers 400 to these; say so before the send fails.
    dr.usernameInput.classList.toggle('invalid', /discord|clyde/i.test(name));
    dr.identityBtn.classList.toggle('has-identity', Boolean(name || avatar));
  }

  ComponentReady() {
    const dr = this.DataRef;
    const changed = () => this.Emit('webhook-row-change');
    dr.includeInput.addEventListener('change', changed);
    for (const input of [dr.nameInput, dr.usernameInput, dr.avatarInput]) {
      input.addEventListener('input', () => {
        this.#refreshIdentity();
        changed();
      });
    }
    // A picture that cannot load shows as the letter; flag its URL.
    dr.avatar.addEventListener('avatar-error', () => { if (this.AvatarUrl) dr.avatarInput.classList.add('invalid'); });
    dr.avatar.addEventListener('avatar-load', () => dr.avatarInput.classList.remove('invalid'));
    dr.identityBtn.addEventListener('click', () => { this.Expanded = dr.identity.hidden; });
    this.#refreshIdentity();
    this.#markUrl();
    dr.urlInput.addEventListener('input', () => {
      if (this.Failed) this.SetStatus('');
      this.#markUrl();
      clearTimeout(this.#checkTimer);
      this.#checkTimer = setTimeout(() => this.#checkWebhook(), 600);
      changed();
    });

    dr.toggleBtn.addEventListener('click', () => {
      const show = dr.urlInput.type === 'password';
      dr.urlInput.type = show ? 'text' : 'password';
      dr.toggleBtn.setAttribute('aria-pressed', String(show));
      dr.toggleBtn.setAttribute('aria-label', show ? 'Hide webhook URL' : 'Show webhook URL');
    });
    dr.copySetupBtn.addEventListener('click', () => this.Emit('webhook-row-copy-setup'));
  }
}
