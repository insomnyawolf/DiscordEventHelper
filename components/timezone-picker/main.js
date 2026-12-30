import Component from '../component.js';
import { setupSearchMenu } from '../../js/search-menu.js';
import { LOCAL_ZONE, getZone, setZone, isLocalZone, listZones, zoneTags, wordMatchesZone } from '../../js/timezone.js';

/** Building a zone takes about this long: with less idle time left, it waits for the next moment. */
const MIN_IDLE_MS = 1;

/**
 * The time zone dates are typed in: a button showing it, and a searchable list to change it. Only
 * how the dates display changes; everything stored and posted stays UTC. Announces a change with
 * a bubbling `timezone-change` event; the zone itself lives in js/timezone.js.
 */
export default class TimezonePicker extends Component {
  /**
   * The zones built so far, each with its button and what it can be searched by (see #loadZones).
   * @type {{ zone: string, item: HTMLButtonElement, haystack: string, abbreviations: string[], offsets: string[] }[]}
   */
  #zones = [];
  /** @type {string[] | null} the zones still to build (null: not started) */
  #pendingZones = null;

  ComponentReady() {
    const { button, menu, search, empty, reset } = this.DataRef;

    setupSearchMenu({ button, menu, search, empty, entries: () => this.#entries() });
    reset.addEventListener('click', () => this.#choose(LOCAL_ZONE));
    // One listener for every option.
    this.DataRef.list.addEventListener('click', (event) => {
      const item = event.target.closest('.tz-item');
      if (item) this.#choose(item.dataset.zone);
    });
    this.#showZone();
    requestIdleCallback(idle => this.#loadZones(idle));
  }

  /**
   * Builds a button per zone, kept in the list and hidden when the search excludes it. All of them take a
   * good moment, so they are made in the page's idle time, a few at a time; opening the menu finishes the rest.
   * @param {IdleDeadline} [idle] stop when this runs out, and go on at the next idle moment
   */
  #loadZones(idle) {
    this.#pendingZones ??= listZones();
    const hasTime = () => !idle || idle.timeRemaining() > MIN_IDLE_MS;
    while (this.#pendingZones.length && hasTime()) {
      const zone = this.#pendingZones.shift();
      const { abbreviations, alias, offsets, offset } = zoneTags(zone);
      const haystack = `${zone.replace(/[_/]/g, ' ')} ${zone} ${alias}`.toLowerCase();
      const item = zoneButton(zone, offset);
      this.#zones.push({ zone, item, haystack, abbreviations, offsets });
      this.DataRef.list.append(item);
    }
    if (this.#pendingZones.length) requestIdleCallback(next => this.#loadZones(next));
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

  /** What the search goes through: each zone's button, with the one in use marked. */
  #entries() {
    return this.#loadZones().map((entry) => {
      const { zone, item } = entry;
      item.ariaSelected = String(zone === getZone());
      return { option: item, matches: word => wordMatchesZone(word, entry) };
    });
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
  zone.split('/').forEach((part, index) => {
    if (index > 0) name.append('/', document.createElement('wbr'));
    name.append(part);
  });
  if (zone === LOCAL_ZONE) name.append(' (yours)');
  const small = document.createElement('small');
  small.textContent = offset;
  item.append(name, small);
  return item;
}
