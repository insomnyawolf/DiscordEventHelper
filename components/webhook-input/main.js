import Component from '../component.js';
import { STORAGE_WEBHOOK_KEY } from '../../js/webhook.js';

export default class WebhookInput extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    this.input = dr.input;
    this.toggleBtn = dr.toggleBtn;
    this.eyeOpen = dr.eyeOpen;
    this.eyeClosed = dr.eyeClosed;
    this.copyBtn = dr.copyBtn;
    this.clearBtn = dr.clearBtn;

    this.#loadInitial();

    this.input.addEventListener('input', () => {
      const val = this.value;
      if (val) {
        localStorage.setItem(STORAGE_WEBHOOK_KEY, val);
      } else {
        localStorage.removeItem(STORAGE_WEBHOOK_KEY);
      }
      this.#emitChange();
    });

    this.toggleBtn.addEventListener('click', () => {
      const hidden = this.input.type === 'password';
      this.input.type = hidden ? 'text' : 'password';
      this.eyeOpen.classList.toggle('hidden', hidden);
      this.eyeClosed.classList.toggle('hidden', !hidden);
    });

    this.copyBtn.addEventListener('click', async () => {
      const url = this.value;
      if (!url) return;
      const link = `${window.location.origin}${window.location.pathname}#webhook=${encodeURIComponent(url)}`;
      await navigator.clipboard.writeText(link);
      this.dispatchEvent(new CustomEvent('toast', { detail: { message: 'Setup link copied to clipboard!' }, bubbles: true }));
    });

    this.clearBtn.addEventListener('click', () => {
      this.input.value = '';
      localStorage.removeItem(STORAGE_WEBHOOK_KEY);
      this.#emitChange();
    });
  }

  get value() {
    return this.input ? this.input.value.trim() : '';
  }

  #loadInitial() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#webhook=')) {
      const decoded = decodeURIComponent(hash.slice('#webhook='.length)).trim();
      if (decoded) {
        localStorage.setItem(STORAGE_WEBHOOK_KEY, decoded);
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
    this.input.value = localStorage.getItem(STORAGE_WEBHOOK_KEY) || '';
    this.#emitChange();
  }

  #emitChange() {
    this.dispatchEvent(new CustomEvent('webhook-change', {
      detail: { url: this.value },
      bubbles: true
    }));
  }
}
