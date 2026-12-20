import Component from '../component.js';
import { LOCAL_ZONE, getZone, setZone, isLocalZone, listZones, zoneTags, wordMatchesZone } from '../../js/timezone.js';

/**
 * The time zone dates are typed in: a button showing it, and a searchable list to change it. Only
 * how the dates display changes; everything stored and posted stays UTC. Announces a change with
 * a bubbling `timezone-change` event; the zone itself lives in js/timezone.js.
 */
export default class TimezonePicker extends Component {
  #zones = null; // built when the menu first opens: a formatter per zone is not free
  #shown = []; // the buttons now in the list
  #active = -1; // the keyboard-highlighted one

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
    // One listener for every option, however often the list is rebuilt.
    this.DataRef.list.addEventListener('click', (e) => {
      const item = e.target.closest('.tz-item');
      if (item) this.#choose(item.dataset.zone);
    });
    this.#showZone();
    // Building the zone list takes a moment; do it while the page is idle, not on the first click.
    requestIdleCallback(() => this.#loadZones());
  }

  #loadZones() {
    this.#zones ??= listZones().map(zone => {
      const { abbreviations, alias, offsets } = zoneTags(zone);
      const haystack = `${zone.replace(/[_/]/g, ' ')} ${zone} ${alias}`.toLowerCase();
      return { zone, offset: offsetLabel(zone), haystack, abbreviations, offsets };
    });
    return this.#zones;
  }

  /** The button, the label and the reset button, from the zone in use. */
  #showZone() {
    const { button, label, reset } = this.DataRef;
    button.textContent = getZone();
    button.classList.toggle('custom', !isLocalZone());
    label.textContent = isLocalZone() ? 'Local timezone:' : 'Entering times in:';
    reset.disabled = isLocalZone();
  }

  #choose(zone) {
    setZone(zone);
    this.#showZone();
    this.DataRef.menu.hidePopover();
    this.Emit('timezone-change', { zone: getZone() });
  }

  /** Lists the zones that match the search (all of them when it is empty). */
  #render() {
    const { search, list } = this.DataRef;
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    this.#shown = this.#loadZones().filter(z => words.every(w => wordMatchesZone(w, z))).map(({ zone, offset }) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'menu-item tz-item';
      item.dataset.zone = zone;
      item.id = `tz-${zone.replace(/\W/g, '-')}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(zone === getZone()));
      // A long name may wrap after any "/" (America/North_Dakota/New_Salem), not mid-word.
      const name = document.createElement('span');
      zone.split('/').forEach((part, i) => {
        if (i) name.append('/', document.createElement('wbr'));
        name.append(part);
      });
      if (zone === LOCAL_ZONE) name.append(' (yours)');
      item.append(name);
      const small = document.createElement('small');
      small.textContent = offset;
      item.append(small);
      return item;
    });

    if (this.#shown.length) {
      list.replaceChildren(...this.#shown);
    } else {
      const none = document.createElement('p');
      none.className = 'tz-empty';
      none.textContent = 'No time zone matches.';
      list.replaceChildren(none);
    }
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
 * "GMT+9": the offset a zone has right now.
 * @param {string} zone an IANA time zone
 * @returns {string}
 */
function offsetLabel(zone) {
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
    .formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value ?? '';
}
