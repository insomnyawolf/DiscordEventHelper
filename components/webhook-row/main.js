import Component from '../component.js';
import { isHttpUrl } from '../../js/util.js';

/** What a Discord webhook URL looks like (discord.com, its canary/ptb builds or the old discordapp.com). */
const DISCORD_WEBHOOK = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/;

// One webhook target: selection tick, name, URL, the identity it posts as, and last-send status. Announces itself through events.
export default class WebhookRow extends Component {
  get Name() { return this.DataRef.nameInput.value.trim(); }
  set Name(val) { this.DataRef.nameInput.value = val ?? ''; this.#refreshIdentity(); }

  get Url() { return this.DataRef.urlInput.value.trim(); }
  set Url(val) { this.DataRef.urlInput.value = val ?? ''; this.#markUrl(); }

  /** Flags a URL that is not a Discord webhook. Only a hint: test servers and proxies still send. */
  #markUrl() {
    const url = this.Url;
    this.DataRef.urlInput.classList.toggle('invalid', Boolean(url) && !DISCORD_WEBHOOK.test(url));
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
    el.textContent = { sending: '…', ok: '✓', error: '✗' }[state] ?? '';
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

    dr.previewName.textContent = name || this.Name || 'Webhook';
    dr.previewName.classList.toggle('default', !name);
    dr.avatar.Letter = (name || this.Name || '?').charAt(0).toUpperCase();
    dr.avatar.Src = avatar;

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
    dr.avatar.addEventListener('avatar-error', () => dr.avatarInput.classList.add('invalid'));
    dr.avatar.addEventListener('avatar-load', () => dr.avatarInput.classList.remove('invalid'));
    dr.identityBtn.addEventListener('click', () => { this.Expanded = dr.identity.hidden; });
    this.#refreshIdentity();
    this.#markUrl();
    dr.urlInput.addEventListener('input', () => {
      if (this.Failed) this.SetStatus('');
      this.#markUrl();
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
