import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';
import { isDesktop, isWideLayout, setSingleColumn, isNavPinned, setNavPinned } from '../../js/layout.js';
import { pickFile } from '../../js/backup.js';

/**
 * The top bar: the name (back to the top), three menus and the time zone dates are typed in.
 * - Presets: add an example, back up or restore every preset (js/backup.js handles the file, js/preset-actions.js the rest).
 * - Settings: one or three columns (desktop), and pinning the bar.
 * - Help: About (the README), Discord's webhook guide and the source on GitHub.
 */
export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    // The browser opens and closes each menu (and keeps aria-expanded on its button in step).
    dr.presetsBtn.popoverTargetElement = dr.presetsMenu;
    dr.settingsBtn.popoverTargetElement = dr.settingsMenu;
    dr.helpBtn.popoverTargetElement = dr.helpMenu;

    this.#buildExamples();
    const fromMenu = (menu, action) => () => { menu.hidePopover(); action(); };
    dr.exportBtn.addEventListener('click', fromMenu(dr.presetsMenu, () => this.Emit('export-presets-request')));
    dr.importBtn.addEventListener('click', fromMenu(dr.presetsMenu, async () => {
      const file = await pickFile('.json,application/json');
      if (file) this.Emit('import-presets-request', { file });
    }));
    dr.aboutBtn.addEventListener('click', fromMenu(dr.helpMenu, () => document.querySelector('about-modal').open()));
    dr.brand.addEventListener('click', scrollToTop);

    dr.singleColumnInput.addEventListener('change', () => setSingleColumn(dr.singleColumnInput.checked));
    dr.pinInput.addEventListener('change', () => setNavPinned(dr.pinInput.checked));
    // The menu shows the current choices each time it opens (the layout can change with the window size).
    dr.settingsMenu.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') this.#showSettings(); });
  }

  #showSettings() {
    const dr = this.DataRef;
    dr.layoutOption.hidden = !isDesktop(); // one or three columns is a choice only where three fit
    dr.singleColumnInput.checked = !isWideLayout();
    dr.pinInput.checked = isNavPinned();
  }

  // Examples are not presets themselves: picking one adds a copy to the user's own presets.
  #buildExamples() {
    const { examplesList, presetsMenu } = this.DataRef;
    examplesList.replaceChildren(...EXAMPLES.map(example => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'menu-item';
      item.textContent = example.name;
      item.addEventListener('click', () => {
        presetsMenu.hidePopover();
        this.Emit('example-select', { example });
      });
      return item;
    }));
  }
}

/** Back to the top: the page, and on the three-column layout every column and panel that scrolls on its own. */
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  for (const el of document.querySelectorAll('main *')) {
    if (el.scrollTop > 0 && !(el instanceof HTMLTextAreaElement) && !el.classList.contains('tag-overlay')) {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}
