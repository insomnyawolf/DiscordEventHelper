import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';
import { isOn, setSetting } from '../../js/settings.js';
import { getUndoLimit, setUndoLimit } from '../../js/history.js';

/**
 * The top bar: the name (back to the top), the preset picker, undo and redo, two menus and the time zone dates are typed in.
 * - Settings: one or three columns (desktop), pinning the bar, how much can be undone, and the experimental features.
 * - Help: About (the README), Discord's webhook guide, the source on GitHub, and the examples.
 */
export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    // The browser opens and closes each menu (and keeps aria-expanded on its button in step).
    dr.settingsBtn.popoverTargetElement = dr.settingsMenu;
    dr.helpBtn.popoverTargetElement = dr.helpMenu;

    // Everything in Help that is not a link closes the menu first.
    const onHelpClick = (el, action) => el.addEventListener('click', () => { dr.helpMenu.hidePopover(); action(); });
    onHelpClick(dr.aboutBtn, () => document.querySelector('about-modal').open());
    // Examples are not presets themselves: picking one adds a copy to the user's own presets.
    for (const example of EXAMPLES) {
      const item = Object.assign(document.createElement('button'), { type: 'button', className: 'menu-item', textContent: example.name });
      onHelpClick(item, () => this.Emit('example-select', { example }));
      dr.examplesList.append(item);
    }
    dr.brand.addEventListener('click', scrollToTop);
    dr.undoBtn.addEventListener('click', () => this.Emit('undo-request'));
    dr.redoBtn.addEventListener('click', () => this.Emit('redo-request'));

    for (const input of dr.settingsMenu.querySelectorAll('[data-setting]')) {
      input.checked = isOn(input.dataset.setting);
      input.addEventListener('change', () => setSetting(input.dataset.setting, input.checked));
    }
    dr.undoLimitInput.value = String(getUndoLimit());
    dr.undoLimitInput.addEventListener('change', () => {
      if (dr.undoLimitInput.value) setUndoLimit(Number(dr.undoLimitInput.value));
      dr.undoLimitInput.value = String(getUndoLimit()); // as it was taken
    });
  }

  /** @param {{ undo: boolean, redo: boolean }} can what there is to undo and redo */
  showHistory({ undo, redo }) {
    this.DataRef.undoBtn.disabled = !undo;
    this.DataRef.redoBtn.disabled = !redo;
  }
}

/** Back to the top: the page, and on the three-column layout every column and panel that scrolls on its own. */
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  for (const el of document.querySelectorAll('main *')) {
    if (el.scrollTop > 0 && !el.closest('tag-editor')) el.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
