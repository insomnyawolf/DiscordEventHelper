import Component from '../component.js';

// One webhook target: selection tick, name, URL and last-send status. Announces itself through events.
export default class WebhookRow extends Component {
  get Name() { return this.DataRef.nameInput.value.trim(); }
  set Name(val) { this.DataRef.nameInput.value = val ?? ''; }

  get Url() { return this.DataRef.urlInput.value.trim(); }
  set Url(val) { this.DataRef.urlInput.value = val ?? ''; }

  #statusTimer = 0;

  /** Whether the toolbar actions (send, setup link, remove) apply to this webhook. */
  get Included() { return this.DataRef.includeInput.checked; }
  set Included(val) { this.DataRef.includeInput.checked = val !== false; }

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
    if (state === 'ok') this.#statusTimer = setTimeout(() => this.SetStatus(''), 5000);
    this.Emit('webhook-row-status');
  }

  ComponentReady() {
    const dr = this.DataRef;
    const changed = () => this.Emit('webhook-row-change');
    dr.includeInput.addEventListener('change', changed);
    dr.nameInput.addEventListener('input', changed);
    dr.urlInput.addEventListener('input', () => {
      if (this.Failed) this.SetStatus('');
      changed();
    });

    dr.toggleBtn.addEventListener('click', () => {
      dr.urlInput.type = dr.urlInput.type === 'password' ? 'text' : 'password';
    });
    dr.copySetupBtn.addEventListener('click', () => this.Emit('webhook-row-copy-setup'));
  }
}
