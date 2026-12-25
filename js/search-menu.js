import { clamp } from './util.js';

/**
 * A drop-down menu with a search box over a list (the time zone picker, the preset picker): opening it clears the
 * search and starts on the selected option, the arrows move the highlight, and Enter picks the highlighted one.
 * The options are buttons with an id, and `aria-selected` on the selected one; clicking them is up to the caller.
 * @param {object} parts
 * @param {HTMLButtonElement} parts.button opens the menu
 * @param {HTMLElement} parts.menu the popover
 * @param {HTMLInputElement} parts.search
 * @param {HTMLElement} parts.empty shown when nothing matches
 * @param {() => { option: HTMLElement, row?: HTMLElement, matches: (word: string) => boolean }[]} parts.entries every
 *   option, the row to hide with it (itself, unless given) and whether it matches a searched word (lower case)
 * @param {boolean} [parts.touchFocus] false: opening it on a touch screen leaves the on-screen keyboard closed
 * @returns {{ refresh: () => void }} refresh: filters again if it is open, after the options changed
 */
export function setupSearchMenu({ button, menu, search, empty, entries, touchFocus = true }) {
  /** @type {HTMLElement[]} the options the search leaves visible */
  let shown = [];
  /** @type {number} index in `shown` of the highlighted one (-1 = none) */
  let active = -1;

  function highlight(index) {
    shown[active]?.classList.remove('active');
    active = index;
    const option = shown[index];
    option?.classList.add('active');
    // The search box keeps focus, so tell assistive tech which option the arrows are on.
    if (option) search.setAttribute('aria-activedescendant', option.id);
    else search.removeAttribute('aria-activedescendant');
    option?.scrollIntoView({ block: 'nearest' });
  }

  function refresh() {
    highlight(-1); // the highlight belongs to the old list
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = [];
    for (const { option, row = option, matches } of entries()) {
      row.hidden = !words.every(matches);
      if (!row.hidden) shown.push(option);
    }
    empty.hidden = shown.length > 0;
    // Not searching: start where we are. Searching: the first match (if any).
    const selected = words.length ? -1 : shown.findIndex(option => option.ariaSelected === 'true');
    highlight(clamp(selected, 0, shown.length - 1));
  }

  // The browser opens and closes the menu (and keeps aria-expanded on the button in step).
  button.popoverTargetElement = menu;
  menu.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open') {
      search.value = '';
      refresh();
    } else if (menu.contains(document.activeElement)) {
      button.focus(); // do not strand keyboard focus in the closed menu
    }
  });
  menu.addEventListener('toggle', (e) => {
    if (e.newState !== 'open') return;
    shown[active]?.scrollIntoView({ block: 'nearest' }); // it could not scroll before it was on screen
    if (touchFocus || !matchMedia('(hover: none)').matches) search.focus();
  });
  search.addEventListener('input', refresh);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') highlight(Math.min(active + 1, shown.length - 1));
    else if (e.key === 'ArrowUp') highlight(Math.max(active - 1, 0));
    else if (e.key === 'Enter') shown[active]?.click();
    else return;
    e.preventDefault();
  });

  // Closed, there is nothing to filter: opening it does that.
  return { refresh: () => { if (menu.matches(':popover-open')) refresh(); } };
}
