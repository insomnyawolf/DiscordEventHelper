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

    button.addEventListener('click', () => this.#setOpen(!menu.matches(':popover-open')));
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
    document.addEventListener('click', (e) => { if (!this.contains(e.target)) this.#setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#setOpen(false); });
    this.#showZone();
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
    this.#setOpen(false);
    this.Emit('timezone-change', { zone: getZone() });
  }

  #setOpen(open) {
    const { button, menu, search } = this.DataRef;
    if (open === menu.matches(':popover-open')) return;
    if (!open) {
      menu.hidePopover();
      button.setAttribute('aria-expanded', 'false');
      if (menu.contains(document.activeElement)) button.focus(); // do not strand keyboard focus in the closed menu
      return;
    }
    menu.showPopover();
    button.setAttribute('aria-expanded', 'true');
    // Under the button, but never off the right edge of the window.
    const at = button.getBoundingClientRect();
    menu.style.top = `${at.bottom + 6}px`;
    menu.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    search.value = '';
    this.#render();
    search.focus();
  }

  /** Lists the zones that match the search (all of them when it is empty). */
  #render() {
    const { search, list } = this.DataRef;
    this.#zones ??= listZones().map(zone => {
      const { abbreviations, alias, offsets } = zoneTags(zone);
      const haystack = `${zone.replace(/[_/]/g, ' ')} ${zone} ${alias}`.toLowerCase();
      return { zone, offset: offsetLabel(zone), haystack, abbreviations, offsets };
    });

    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    this.#shown = this.#zones.filter(z => words.every(w => wordMatchesZone(w, z))).map(({ zone, offset }) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'tz-item';
      item.dataset.zone = zone;
      item.id = `tz-${zone.replace(/\W/g, '-')}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(zone === getZone()));
      item.append(zone === LOCAL_ZONE ? `${zone} (yours)` : zone);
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

/** "GMT+9": the offset a zone has right now. */
function offsetLabel(zone) {
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
    .formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value ?? '';
}
