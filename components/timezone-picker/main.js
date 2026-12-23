import Component from '../component.js';
import { LOCAL_ZONE, getZone, setZone, isLocalZone, listZones, zoneTags, wordMatchesZone } from '../../js/timezone.js';

/**
 * The time zone dates are typed in: a button showing it, and a searchable list to change it. Only
 * how the dates display changes; everything stored and posted stays UTC. Announces a change with
 * a bubbling `timezone-change` event; the zone itself lives in js/timezone.js.
 */
export default class TimezonePicker extends Component {
  /**
   * Every zone with its button and what it can be searched by. Built once, while idle or on first
   * open: a formatter per zone is not free.
   * @type {{ zone: string, item: HTMLButtonElement, haystack: string, abbreviations: string[], offsets: string[] }[] | null}
   */
  #zones = null;
  /** @type {HTMLButtonElement[]} the buttons the search leaves visible */
  #shown = [];
  /** @type {number} index in #shown of the keyboard-highlighted one (-1 = none) */
  #active = -1;

  ComponentReady() {
    const { button, menu, search, reset } = this.DataRef;

    // The browser opens and closes the menu (and keeps aria-expanded on the button in step).
    button.popoverTargetElement = menu;
    menu.addEventListener('beforetoggle', (e) => {
      if (e.newState === 'open') {
        search.value = '';
        this.#render();
      } else if (menu.contains(document.activeElement)) {
        button.focus(); // do not strand keyboard focus in the closed menu
      }
    });
    menu.addEventListener('toggle', (e) => { if (e.newState === 'open') search.focus(); });
    search.addEventListener('input', () => this.#render());
    search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') this.#highlight(Math.min(this.#active + 1, this.#shown.length - 1));
      else if (e.key === 'ArrowUp') this.#highlight(Math.max(this.#active - 1, 0));
      else if (e.key === 'Enter') this.#shown[this.#active]?.click();
      else return;
      e.preventDefault();
    });
    reset.addEventListener('click', () => this.#choose(LOCAL_ZONE));
    // One listener for every option.
    this.DataRef.list.addEventListener('click', (e) => {
      const item = e.target.closest('.tz-item');
      if (item) this.#choose(item.dataset.zone);
    });
    this.#showZone();
    // Building the zone list takes a moment; do it while the page is idle, not on the first click.
    requestIdleCallback(() => this.#loadZones());
  }

  /** Builds the zone list once: a button per zone, kept in the list and hidden when the search excludes it. */
  #loadZones() {
    if (this.#zones) return this.#zones;
    this.#zones = listZones().map(zone => {
      const { abbreviations, alias, offsets, offset } = zoneTags(zone);
      const haystack = `${zone.replace(/[_/]/g, ' ')} ${zone} ${alias}`.toLowerCase();
      return { zone, item: zoneButton(zone, offset), haystack, abbreviations, offsets };
    });
    this.DataRef.list.replaceChildren(...this.#zones.map(z => z.item));
    return this.#zones;
  }

  /** The button (its label and zone) and the reset button, from the zone in use. */
  #showZone() {
    const { zone, label, reset } = this.DataRef;
    zone.textContent = getZone();
    zone.classList.toggle('custom', !isLocalZone());
    label.textContent = isLocalZone() ? 'Local timezone:' : 'Entering times in:';
    reset.disabled = isLocalZone();
  }

  #choose(zone) {
    setZone(zone);
    this.#showZone();
    this.DataRef.menu.hidePopover();
    this.Emit('timezone-change');
  }

  /** Lists the zones that match the search (all of them when it is empty). */
  #render() {
    this.#shown[this.#active]?.classList.remove('active'); // the highlight belongs to the old list
    const words = this.DataRef.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    this.#shown = [];
    for (const z of this.#loadZones()) {
      z.item.hidden = !words.every(w => wordMatchesZone(w, z));
      z.item.setAttribute('aria-selected', String(z.zone === getZone()));
      if (!z.item.hidden) this.#shown.push(z.item);
    }
    this.DataRef.empty.hidden = this.#shown.length > 0;
    this.#active = -1;
    this.#highlight(this.#shown.length ? 0 : -1);
  }

  #highlight(index) {
    this.#shown[this.#active]?.classList.remove('active');
    this.#active = index;
    this.#shown[index]?.classList.add('active');
    // The search box keeps focus, so tell assistive tech which option the arrows are on.
    if (this.#shown[index]) this.DataRef.search.setAttribute('aria-activedescendant', this.#shown[index].id);
    else this.DataRef.search.removeAttribute('aria-activedescendant');
    this.#shown[index]?.scrollIntoView({ block: 'nearest' });
  }
}

/**
 * One option of the list: the zone's name (marked when it is the browser's own) and its offset now.
 * @param {string} zone an IANA time zone
 * @param {string} offset e.g. "GMT+9"
 * @returns {HTMLButtonElement}
 */
function zoneButton(zone, offset) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'menu-item tz-item';
  item.dataset.zone = zone;
  item.id = `tz-${zone.replace(/\W/g, '-')}`;
  item.setAttribute('role', 'option');
  // A long name may wrap after any "/" (America/North_Dakota/New_Salem), not mid-word.
  const name = document.createElement('span');
  zone.split('/').forEach((part, i) => {
    if (i) name.append('/', document.createElement('wbr'));
    name.append(part);
  });
  if (zone === LOCAL_ZONE) name.append(' (yours)');
  const small = document.createElement('small');
  small.textContent = offset;
  item.append(name, small);
  return item;
}
