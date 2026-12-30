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
  let activeIndex = -1;

  function highlight(index) {
    shown[activeIndex]?.classList.remove('active');
    activeIndex = index;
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
    const selectedIndex = shown.findIndex(option => option.ariaSelected === 'true');
    const startIndex = words.length ? 0 : selectedIndex;
    highlight(clamp(startIndex, 0, shown.length - 1));
  }

  // The browser opens and closes the menu (and keeps aria-expanded on the button in step).
  button.popoverTargetElement = menu;
  menu.addEventListener('beforetoggle', (event) => {
    if (event.newState === 'open') {
      search.value = '';
      refresh();
    } else if (menu.contains(document.activeElement)) {
      button.focus(); // do not strand keyboard focus in the closed menu
    }
  });
  menu.addEventListener('toggle', (event) => {
    if (event.newState !== 'open') return;
    shown[activeIndex]?.scrollIntoView({ block: 'nearest' }); // it could not scroll before it was on screen
    const isTouchScreen = matchMedia('(hover: none)').matches;
    if (touchFocus || !isTouchScreen) search.focus();
  });
  search.addEventListener('input', refresh);
  search.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') highlight(Math.min(activeIndex + 1, shown.length - 1));
    else if (event.key === 'ArrowUp') highlight(Math.max(activeIndex - 1, 0));
    else if (event.key === 'Enter') shown[activeIndex]?.click();
    else return;
    event.preventDefault();
  });

  // Closed, there is nothing to filter: opening it does that.
  function refreshIfOpen() {
    if (menu.matches(':popover-open')) refresh();
  }
  return { refresh: refreshIfOpen };
}
