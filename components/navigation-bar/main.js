import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';

export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    if (dr.localTzBadge) {
      dr.localTzBadge.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    }
    this.dot = dr.dot;
    this.text = dr.text;
    this.#buildExamplesMenu();
    // Backup/restore are handled in js/main.js, which owns the files.
    dr.exportBtn.addEventListener('click', () => this.Emit('export-presets-request'));
    dr.importBtn.addEventListener('click', () => this.Emit('import-presets-request'));
  }

  // Examples are not presets themselves: picking one adds a copy to the user's own presets.
  #buildExamplesMenu() {
    const { examplesBtn, examplesMenu } = this.DataRef;
    const title = document.createElement('p');
    title.className = 'menu-title';
    title.textContent = 'Add an example as a new preset';
    examplesMenu.append(title, ...EXAMPLES.map(example => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'menu-item';
      item.textContent = example.name;
      item.addEventListener('click', () => {
        setOpen(false);
        this.Emit('example-select', { example });
      });
      return item;
    }));

    const setOpen = (open) => {
      examplesMenu.hidden = !open;
      examplesBtn.setAttribute('aria-expanded', String(open));
    };
    examplesBtn.addEventListener('click', () => setOpen(examplesMenu.hidden));
    document.addEventListener('click', (e) => { if (!this.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /** @param {boolean} hasWebhook */
  setWebhookStatus(hasWebhook) {
    if (!this.dot || !this.text) return;
    this.dot.style.background = hasWebhook ? 'var(--discord-green)' : 'var(--discord-yellow)';
    this.text.textContent = hasWebhook ? 'Webhook Ready' : 'No Webhook Set';
  }
}
