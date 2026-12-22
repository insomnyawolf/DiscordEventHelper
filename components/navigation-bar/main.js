import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';
import { isWideLayout, setSingleColumn } from '../../js/layout.js';

export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    this.#buildExamplesMenu();
    // Backup/restore are handled in js/preset-actions.js, which owns the files.
    dr.exportBtn.addEventListener('click', () => this.Emit('export-presets-request'));
    dr.importBtn.addEventListener('click', () => this.Emit('import-presets-request'));
    // The webhooks live in their own component; js/main.js brings them up.
    dr.webhookPill.addEventListener('click', () => this.Emit('show-webhooks-request'));
    dr.layoutBtn.addEventListener('click', () => setSingleColumn(isWideLayout()));
    document.addEventListener('layout-change', () => this.#showLayout());
    this.#showLayout();
  }

  // The layout button names the layout it switches to.
  #showLayout() {
    const wide = isWideLayout();
    this.DataRef.layoutBtn.textContent = wide ? '1 Column' : '3 Columns';
    this.DataRef.layoutBtn.title = wide ? 'Stack the panels in one column' : 'Show the panels side by side in three columns';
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
        examplesMenu.hidePopover();
        this.Emit('example-select', { example });
      });
      return item;
    }));
    // The browser opens and closes it (and keeps aria-expanded on the button in step).
    examplesBtn.popoverTargetElement = examplesMenu;
  }

  /** @param {boolean} hasWebhook */
  setWebhookStatus(hasWebhook) {
    const dr = this.DataRef;
    dr.dot.classList.toggle('ready', hasWebhook);
    dr.text.textContent = hasWebhook ? 'Webhook Ready' : 'No Webhook Set';
  }
}
