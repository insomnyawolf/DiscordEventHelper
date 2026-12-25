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
 * js/preset-library.js has the presets and js/preset-actions.js does the rest.
 */
export default class PresetPicker extends Component {
  /** @type {ReturnType<typeof setupSearchMenu>} */
  #searchMenu;

  ComponentReady() {
    const dr = this.DataRef;
    this.#searchMenu = setupSearchMenu({
      button: dr.button,
      menu: dr.menu,
      search: dr.search,
      empty: dr.empty,
      entries: () => this.#entries(),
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
   * @param {import('../../js/preset-library.js').PresetLibrary['persistable']} library
   */
  showPresets({ customPresets, selectedPresetId }) {
    const dr = this.DataRef;
    const { name } = customPresets.find(p => p.id === selectedPresetId);
    dr.name.textContent = name;
    dr.button.ariaLabel = `Preset: ${name}`;
    dr.list.replaceChildren(...customPresets.map((p, i) => presetRow(p, i, p.id === selectedPresetId)));
    this.#searchMenu.refresh();
  }

  /**
   * Shows 'saving' while an edit is going on and 'saved' once it is written: in words for a moment, then only the
   * icon stays, until the next edit.
   */
  setSaveStatus(state) {
    const { saveStatus } = this.DataRef;
    if (state === 'saving' && saveStatus.dataset.state === 'saving') return; // already says so
    saveStatus.dataset.state = state;
    const word = Object.assign(document.createElement('span'), { textContent: state === 'saving' ? 'Saving' : ' Saved' });
    saveStatus.replaceChildren(...(state === 'saving' ? [word, '...'] : ['✓', word]));
    if (state === 'saved') setTimeout(() => { word.hidden = true; }, 2500);
  }

  /** What the search goes through: each preset's button, found by its name. */
  #entries() {
    return [...this.DataRef.list.children].map((row) => {
      const option = row.querySelector('.preset-pick');
      const name = option.textContent.toLowerCase();
      return { option, row, matches: word => name.includes(word) };
    });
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
