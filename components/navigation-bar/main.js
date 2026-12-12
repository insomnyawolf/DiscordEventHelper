import Component from '../component.js';

export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    if (dr.localTzBadge) {
      dr.localTzBadge.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    }
    this.dot = dr.dot;
    this.text = dr.text;
  }

  /** @param {boolean} hasWebhook */
  setWebhookStatus(hasWebhook) {
    if (!this.dot || !this.text) return;
    this.dot.style.background = hasWebhook ? 'var(--discord-green)' : 'var(--discord-yellow)';
    this.text.textContent = hasWebhook ? 'Webhook Ready' : 'No Webhook Set';
  }
}
