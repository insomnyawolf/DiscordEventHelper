import Component from '../component.js';
import { setupSearchMenu } from '../../js/search-menu.js';
import { pickFiles } from '../../js/ui.js';

/** What can be done to a preset from its line in the list; each asks with a `<action>-preset-request` event. */
const ROW_ACTIONS = [
  { action: 'rename', icon: '✎', label: 'Rename' },
  { action: 'duplicate', icon: '⧉', label: 'Duplicate' },
  { action: 'delete', icon: '✕', label: 'Delete' },
];

/**
 * The open preset's name in the top bar, and the menu behind it: the presets (searchable, each with its own
 * rename, duplicate and delete), a new one, back up and restore. It only shows and asks:
 * <template-system> owns the presets and js/preset-actions.js does the rest.
 */
export default class PresetPicker extends Component {
  /** @type {number} clears the "✓ Saved" status after a moment */
  #statusTimer = 0;
  /** @type {ReturnType<typeof setupSearchMenu>} */
  #searchMenu;

  ComponentReady() {
    const dr = this.DataRef;
    this.#searchMenu = setupSearchMenu({
      button: dr.button,
      menu: dr.menu,
      search: dr.search,
      empty: dr.empty,
      filter: words => this.#filter(words),
      touchFocus: false, // the keyboard would cover the list, and most of the time it is one tap away
    });

    // Every button in the menu closes it first: what they open (dialogs) would end up under it.
    const onClick = (el, action) => el.addEventListener('click', () => { dr.menu.hidePopover(); action(); });
    onClick(dr.newBtn, () => this.Emit('new-preset-request'));
    onClick(dr.exportBtn, () => this.Emit('export-presets-request'));
    onClick(dr.importBtn, async () => {
      const [file] = await pickFiles('.json,application/json');
      if (file) this.Emit('import-presets-request', { file });
    });
    // One listener for every preset and its buttons.
    dr.list.addEventListener('click', (e) => {
      const target = e.target.closest('button');
      if (!target) return;
      const { id } = target.closest('.preset-row').dataset;
      const { action } = target.dataset;
      dr.menu.hidePopover();
      this.Emit(action ? `${action}-preset-request` : 'preset-select', { id });
    });
  }

  /** Opens the menu (again: after renaming or deleting a preset, to go on with the next one). */
  open() {
    this.DataRef.menu.showPopover();
  }

  /**
   * Lists the presets and shows the open one's name.
   * @param {{ presets: import('../../js/presets.js').Preset[], selectedId: string }} library
   */
  showPresets({ presets, selectedId }) {
    const dr = this.DataRef;
    const { name } = presets.find(p => p.id === selectedId);
    dr.name.textContent = name;
    dr.button.ariaLabel = `Preset: ${name}`;
    dr.list.replaceChildren(...presets.map((p, i) => presetRow(p, i, p.id === selectedId)));
    this.#searchMenu.refresh();
  }

  /** Shows 'saving' while a write is pending and 'saved' (briefly) once it landed. */
  setSaveStatus(state) {
    const { saveStatus } = this.DataRef;
    if (state === 'saving' && saveStatus.dataset.state === 'saving') return; // already says so
    clearTimeout(this.#statusTimer);
    saveStatus.dataset.state = state;
    saveStatus.textContent = state === 'saving' ? 'Saving...' : '✓ Saved';
    if (state === 'saved') {
      this.#statusTimer = setTimeout(() => {
        saveStatus.dataset.state = '';
        saveStatus.textContent = '';
      }, 2500);
    }
  }

  /** Shows the presets whose name has every word, and returns their buttons. */
  #filter(words) {
    const shown = [];
    for (const row of this.DataRef.list.children) {
      const pick = row.querySelector('.preset-pick');
      const name = pick.textContent.toLowerCase();
      row.hidden = !words.every(word => name.includes(word));
      if (!row.hidden) shown.push(pick);
    }
    return shown;
  }
}

/**
 * A preset's line in the list: its name (opens it), then a button per action.
 * @param {import('../../js/presets.js').Preset} preset
 * @param {number} index
 * @param {boolean} selected
 * @returns {HTMLElement}
 */
function presetRow({ id, name }, index, selected) {
  const row = document.createElement('div');
  row.className = 'preset-row';
  row.role = 'row';
  row.dataset.id = id;

  const pick = menuButton('menu-item preset-pick truncate', name);
  pick.id = `preset-${index}`;
  pick.role = 'gridcell';
  pick.title = name;
  pick.ariaSelected = String(selected);

  const actions = document.createElement('span');
  actions.className = 'preset-actions';
  actions.role = 'gridcell';
  for (const { action, icon, label } of ROW_ACTIONS) {
    const button = menuButton('preset-action', icon);
    button.dataset.action = action;
    button.title = label;
    button.ariaLabel = `${label} "${name}"`;
    actions.append(button);
  }
  row.append(pick, actions);
  return row;
}

/**
 * @param {string} className
 * @param {string} text
 * @returns {HTMLButtonElement}
 */
function menuButton(className, text) {
  return Object.assign(document.createElement('button'), { type: 'button', className, textContent: text });
}
