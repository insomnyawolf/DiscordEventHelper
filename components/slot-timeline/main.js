import Component from '../component.js';
import { timeScale } from '../../js/time-scale.js';
import { utcToInput } from '../../js/timezone.js';
import { SETTINGS, isOn } from '../../js/settings.js';
import { clamp, splitMinutes } from '../../js/util.js';

const MINUTE = 60 * 1000;
/** Room for half a dot at both ends of the line, in pixels: the furthest a mark goes. */
const EDGE = 10;
/** Where the first and the last time rest, in pixels from the ends: there is some line left to drag them outwards. */
const MARGIN = 32;
/** The most pixels a unit of the scale takes, so a couple of close slots don't end up at opposite ends. */
const MAX_UNIT = 90;
/** How far from its centre a dot can be grabbed, in pixels: up to half way to the next dot, but always the dot itself. */
const MIN_REACH = 6;
const MAX_REACH = 12;
/** How far the pointer may slip during a click, in pixels, before it is a drag. */
const CLICK_SLACK = 8;
const DAY_MINUTES = 24 * 60;
/** What dragging snaps to, in minutes: the finest that a pixel's worth of time allows. */
const STEPS = [5, 15, 30, 60];

const DATE = new Intl.DateTimeFormat([], { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * @param {number} minutes
 * @returns {string} its two largest units: "45m", "2h 30m", "3d 4h"
 */
function formatGap(minutes) {
  const parts = splitMinutes(Math.round(minutes)).map((n, i) => [n, 'dhm'[i]]);
  const first = parts.findIndex(([n]) => n);
  return parts.slice(first, first + 2).filter(([n]) => n).map(([n, unit]) => n + unit).join(' ');
}

/**
 * The slots on a line, in order, with the time between them written above and their labels below (see js/time-scale.js for the distances).
 * It only shows and asks. Dragging a slot, or the arrow keys on it (both only when Settings allows it), announces `timeline-move` with `{ id, minutes }`:
 * a relative slot's new offset, or a fixed one's new time (in minutes since 1970). Clicking it announces
 * `timeline-pick` with `{ id }`.
 * With three columns the labels only show while the pointer or the keyboard is on it (main.css).
 */
export default class SlotTimeline extends Component {
  /** @type {{ id: string, label: string, mode: string, utc: string, time: number, value: number }[]} the slots that have a time, earliest first; value: what dragging changes */
  #slots = [];
  /** @type {Map<string, HTMLElement>} each slot's mark, by slot id: kept, so it can glide to its new place (and stay grabbed) */
  #marks = new Map();
  /** @type {ReturnType<typeof timeScale>} */
  #scale;
  /** @type {number} pixels per unit of the scale */
  #unit = 1;
  /** @type {number} where the scale starts, in pixels */
  #origin = 0;
  /** @type {{ slot: { id: string, time: number, value: number }, x: number, pointerX: number, sent: number } | null} the drag going on */
  #drag = null;
  /** @type {boolean} the last press became a drag, so its click is not one */
  #dragged = false;

  /** @param {import('../../js/presets.js').SlotData[]} slots with relative times resolved */
  set Slots(slots) {
    this.#slots = slots
      .filter(slot => slot.utc)
      .map(({ id, label, mode, utc, offsetMinutes }) => {
        const time = Date.parse(utc) / MINUTE;
        return { id, label, mode, utc, time, value: mode === 'relative' ? offsetMinutes : time };
      })
      .sort((a, b) => a.time - b.time);
    this.#draw();
  }

  ComponentReady() {
    const { marks } = this.DataRef;
    new ResizeObserver(() => this.#draw()).observe(this.DataRef.axis);
    document.addEventListener('settings-change', () => this.#draw());

    // The mouse leaves the focus where it was, say in the message being written.
    this.addEventListener('mousedown', (e) => e.preventDefault());
    marks.addEventListener('pointerdown', (e) => {
      const slot = this.#slotOf(e.target);
      if (!slot || e.button) return;
      this.#dragged = false;
      this.#marks.get(slot.id).setPointerCapture(e.pointerId);
      if (isOn(SETTINGS.timelineDrag)) this.#drag = { slot, x: this.#toX(slot.time), pointerX: e.clientX, sent: slot.value };
    });
    marks.addEventListener('pointermove', (e) => this.#dragTo(e.clientX));
    for (const type of ['pointerup', 'pointercancel']) marks.addEventListener(type, () => this.#endDrag());
    marks.addEventListener('click', (e) => {
      const slot = this.#slotOf(e.target);
      if (!slot || this.#dragged) return;
      this.classList.add('is-picked');
      this.Emit('timeline-pick', { id: slot.id });
    });
    // Picking a slot hides the labels where they cover the list; coming back shows them again.
    for (const type of ['pointerenter', 'focusin']) this.addEventListener(type, () => this.classList.remove('is-picked'));
    marks.addEventListener('keydown', (e) => {
      const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const slot = this.#slotOf(e.target);
      if (!direction || !slot || this.#drag || !isOn(SETTINGS.timelineDrag)) return;
      e.preventDefault();
      this.Emit('timeline-move', { id: slot.id, minutes: slot.value + direction * (e.shiftKey ? 60 : 5) });
    });
    // Escape while dragging: back to where it was.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.#drag || !this.#dragged) return;
      const { id, value } = this.#drag.slot;
      this.#endDrag();
      this.Emit('timeline-move', { id, minutes: value });
    });
  }

  /** The slot whose mark `target` is in. */
  #slotOf(target) {
    const id = target.closest('.mark')?.dataset.id;
    return this.#slots.find(slot => slot.id === id);
  }

  #toX(time) {
    return this.#origin + this.#scale.toPosition(time) * this.#unit;
  }

  #toTime(x) {
    return this.#scale.toTime((x - this.#origin) / this.#unit);
  }

  /** The scale stays still during a drag, so the mark follows the pointer; past the ends, time goes faster and faster. */
  #dragTo(pointerX) {
    const drag = this.#drag;
    if (!drag) return;
    const distance = pointerX - drag.pointerX;
    if (!this.#dragged) {
      if (Math.abs(distance) < CLICK_SLACK) return;
      this.#dragged = true;
      this.#marks.get(drag.slot.id).classList.add('dragging');
    }
    const x = drag.x + distance;
    const time = this.#toTime(x);
    const change = time - drag.slot.time;
    const pixel = Math.abs(this.#toTime(x + 1) - time);
    // From a day on, whole days: the event moves to another date and keeps its hour.
    const step = Math.abs(change) >= DAY_MINUTES ? DAY_MINUTES : STEPS.find(minutes => minutes >= pixel) ?? STEPS.at(-1);
    const minutes = Math.round(drag.slot.value / 5) * 5 + Math.round(change / step) * step;
    if (minutes === drag.sent) return;
    drag.sent = minutes;
    this.Emit('timeline-move', { id: drag.slot.id, minutes });
  }

  #endDrag() {
    if (!this.#drag) return;
    this.#marks.get(this.#drag.slot.id)?.classList.remove('dragging');
    this.#drag = null;
    this.#draw();
  }

  /** Puts everything in its place. One slot alone has nothing to be compared with, so it takes two to show the line. */
  #draw() {
    this.hidden = this.#slots.length < 2;
    // Turned off, it doesn't even measure; turning it on resizes the line, and that draws it.
    if (this.hidden || !isOn(SETTINGS.timeline)) return;
    const width = this.DataRef.axis.clientWidth;
    if (!width) return;

    const now = Date.now() / MINUTE;
    if (!this.#drag) {
      this.#scale = timeScale(this.#slots.map(slot => slot.time));
      this.#unit = Math.min((width - 2 * MARGIN) / (this.#scale.size || 1), MAX_UNIT);
      this.#origin = (width - this.#scale.size * this.#unit) / 2;
    }
    // Dragged beyond the ends of the line, a mark waits at the edge.
    const place = time => clamp(this.#toX(time), EDGE, width - EDGE);

    // How much of the line is behind us: none or all of it when now is outside the slots.
    const [first, last] = [this.#slots[0].time, this.#slots.at(-1).time];
    this.style.setProperty('--now', now <= first ? '0px' : now >= last ? '100%' : `${place(now) / width * 100}%`);
    this.#drawMarks(place, width, now);
    this.#drawGaps(place);
  }

  #drawMarks(place, width, now) {
    for (const [id, mark] of this.#marks) {
      if (this.#slots.some(slot => slot.id === id)) continue;
      mark.remove();
      this.#marks.delete(id);
    }

    let day = '';
    const labels = this.#slots.map((slot) => {
      let mark = this.#marks.get(slot.id);
      if (!mark) {
        mark = this.DataRef.mark.content.firstElementChild.cloneNode(true);
        mark.dataset.id = slot.id;
        this.DataRef.marks.append(mark);
        this.#marks.set(slot.id, mark);
      }
      const [date, time] = utcToInput(slot.utc).split('T');
      // The day only where it changes.
      const when = date === day ? time : `${DATE.format(new Date(date))}, ${time}`;
      day = date;

      mark.dataset.mode = slot.mode;
      mark.classList.toggle('is-past', slot.time < now);
      const label = /** @type {HTMLElement} */ (mark.lastElementChild);
      label.children[0].textContent = slot.label;
      label.children[1].textContent = when;
      label.title = `${slot.label}: click it to see its slot${isOn(SETTINGS.timelineDrag) ? ', drag it to move it (or use the arrow keys, with Shift for hours)' : ''}`;
      return { mark, label, x: place(slot.time) };
    });

    const placed = placeLabels(labels.map(({ label, x }) => ({ x, size: label.offsetWidth })), width);
    labels.forEach(({ mark, x }, i) => {
      const { lane, left, foot } = placed.places[i];
      const toNext = Math.min(x - (labels[i - 1]?.x ?? -Infinity), (labels[i + 1]?.x ?? Infinity) - x);
      mark.style.setProperty('--reach', `${clamp(toNext / 2, MIN_REACH, MAX_REACH)}px`);
      mark.style.setProperty('--x', `${x}px`);
      mark.style.setProperty('--shift', `${left - x}px`);
      mark.style.setProperty('--lean', `${foot - x}px`);
      mark.style.setProperty('--row', String(lane));
    });
    // It may grow during a drag, but not shrink: what is below would keep jumping.
    const lanes = this.#drag ? Math.max(placed.lanes, Number(this.style.getPropertyValue('--lanes'))) : placed.lanes;
    this.style.setProperty('--lanes', String(lanes));
  }

  /** The time between neighbours, where there is room to write it. */
  #drawGaps(place) {
    this.DataRef.gaps.replaceChildren(...this.#slots.slice(1).flatMap(({ time }, i) => {
      const before = this.#slots[i].time;
      const [from, to] = [place(before), place(time)];
      const text = formatGap(time - before);
      if (!text || to - from < text.length * 6 + 4) return []; // about 6 pixels a letter
      const gap = Object.assign(document.createElement('span'), { textContent: text });
      gap.style.setProperty('--x', `${(from + to) / 2}px`);
      return [gap];
    }));
  }
}

/**
 * Spreads the labels over as few lanes as they fit in, each as near its dot as its neighbours allow. They take
 * turns between the lanes, so every lane is in order and the stems of a lane never cross.
 * @param {{ x: number, size: number }[]} labels each one's dot and width, in order
 * @param {number} room the width of a lane
 * @returns {{ lanes: number, places: { lane: number, left: number, foot: number }[] }} foot: where its stem meets it
 */
function placeLabels(labels, room) {
  const GAP = 4;
  const inLane = (lane, lanes) => labels.filter((_, i) => i % lanes === lane);
  const fits = lane => lane.reduce((sum, { size }) => sum + size + GAP, -GAP) <= room;
  let lanes = 1;
  while (lanes < labels.length && !Array.from({ length: lanes }, (_, lane) => inLane(lane, lanes)).every(fits)) lanes++;

  const lefts = [];
  // Centred on its dot, or right after the one before in its lane...
  labels.forEach(({ x, size }, i) => {
    const min = i < lanes ? 0 : lefts[i - lanes] + labels[i - lanes].size + GAP;
    lefts[i] = Math.max(x - size / 2, min);
  });
  // ...and from the end, back inside the room they have.
  for (let i = labels.length - 1; i >= 0; i--) {
    const max = i + lanes < labels.length ? lefts[i + lanes] - GAP : room;
    lefts[i] = Math.min(lefts[i], max - labels[i].size);
  }
  return {
    lanes,
    places: labels.map(({ x, size }, i) => ({
      lane: i % lanes,
      left: lefts[i],
      foot: clamp(x, lefts[i] + 8, lefts[i] + size - 8),
    })),
  };
}
