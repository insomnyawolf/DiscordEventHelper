import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';

export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    this.#buildExamplesMenu();
    // Backup/restore are handled in js/preset-actions.js, which owns the files.
    dr.exportBtn.addEventListener('click', () => this.Emit('export-presets-request'));
    dr.importBtn.addEventListener('click', () => this.Emit('import-presets-request'));
    // The webhooks live in their own component; js/main.js brings them up.
    dr.webhookPill.addEventListener('click', () => this.Emit('show-webhooks-request'));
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
      if (open) keepOnScreen(examplesMenu);
    };
    examplesBtn.addEventListener('click', () => setOpen(examplesMenu.hidden));
    document.addEventListener('click', (e) => { if (!this.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /** @param {boolean} hasWebhook */
  setWebhookStatus(hasWebhook) {
    const dr = this.DataRef;
    dr.dot.classList.toggle('ready', hasWebhook);
    dr.text.textContent = hasWebhook ? 'Webhook Ready' : 'No Webhook Set';
  }
}

/** Slides an open menu sideways so it stays inside the window (its text can grow, e.g. when translated). */
function keepOnScreen(menu) {
  menu.style.translate = '';
  const { left, right } = menu.getBoundingClientRect();
  const margin = 8;
  const shift = left < margin ? margin - left : Math.min(0, window.innerWidth - margin - right);
  if (shift) menu.style.translate = `${shift}px 0`;
}
