import Component from '../component.js';

// One webhook target: name + URL + its own actions. Announces itself through events.
export default class WebhookRow extends Component {
  get Name() { return this.DataRef.nameInput.value.trim(); }
  set Name(val) { this.DataRef.nameInput.value = val ?? ''; }

  get Url() { return this.DataRef.urlInput.value.trim(); }
  set Url(val) { this.DataRef.urlInput.value = val ?? ''; }

  ComponentReady() {
    const dr = this.DataRef;
    const changed = () => this.Emit('webhook-row-change');
    dr.nameInput.addEventListener('input', changed);
    dr.urlInput.addEventListener('input', changed);

    dr.toggleBtn.addEventListener('click', () => {
      dr.urlInput.type = dr.urlInput.type === 'password' ? 'text' : 'password';
    });
    dr.removeBtn.addEventListener('click', () => this.Emit('webhook-row-remove'));

    const act = (action) => () => {
      if (!this.Url) return;
      this.Emit('webhook-action', { action, target: { name: this.Name, url: this.Url } });
    };
    dr.sendBtn.addEventListener('click', act('send'));
    dr.sendLinkBtn.addEventListener('click', act('send-link'));
  }
}
