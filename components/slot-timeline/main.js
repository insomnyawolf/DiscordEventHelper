import Component from '../component.js';
import { timeScale } from '../../js/time-scale.js';
import { utcToInput } from '../../js/timezone.js';
import { SETTINGS, isOn } from '../../js/settings.js';
import { clamp, splitMinutes } from '../../js/util.js';
import { MINUTE_MS, HOUR_MINUTES, DAY_MINUTES } from '../../js/time-units.js';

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
/** What dragging snaps to, in minutes: the finest that a pixel's worth of time allows. */
const STEPS = [5, 15, 30, 60];
/** The slots are kept on whole steps of the finest kind; it is also what an arrow key moves one. */
const FINEST_STEP = STEPS[0];
/** About how wide a letter of the time between two slots is, and the room around it, in pixels. */
const GAP_LETTER = 6;
const GAP_PADDING = 4;
/** The space between two labels in a lane, in pixels. */
const LABEL_GAP = 4;
/** How far from a label's corners its stem stays, in pixels. */
const STEM_INSET = 8;

const DATE = new Intl.DateTimeFormat([], { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * @param {number} minutes
 * @returns {string} its two largest units: "45m", "2h 30m", "3d 4h"
 */
function formatGap(minutes) {
  const [days, hours, restMinutes] = splitMinutes(Math.round(minutes));
  const parts = [[days, 'd'], [hours, 'h'], [restMinutes, 'm']];
  const largest = parts.findIndex(([amount]) => amount);
  const shown = parts.slice(largest, largest + 2).filter(([amount]) => amount);
  return shown.map(([amount, unit]) => amount + unit).join(' ');
}

/**
 * The slots on a line, in order, with the time between them written above and their labels below (see js/time-scale.js
 * for the distances).
 * It only shows and asks. Dragging a slot, or the arrow keys on it (both only when Settings allows it), announces
 * `timeline-move` with `{ id, minutes }`: a relative slot's new offset, or a fixed one's new time (in minutes since
 * 1970). Clicking it announces `timeline-pick` with `{ id }`.
 * With three columns the labels only show while the pointer or the keyboard is on it (main.css).
 */
export default class SlotTimeline extends Component {
  /**
   * The slots that have a time, earliest first; value: what dragging changes.
   * @type {{ id: string, label: string, mode: string, utc: string, time: number, value: number }[]}
   */
  #slots = [];
  /**
   * Each slot's mark, by slot id: kept, so it can glide to its new place (and stay grabbed).
   * @type {Map<string, HTMLElement>}
   */
  #marks = new Map();
  /** @type {ReturnType<typeof timeScale>} */
  #scale;
  /** @type {number} pixels per unit of the scale */
  #unit = 1;
  /** @type {number} where the scale starts, in pixels */
  #origin = 0;
  /**
   * The drag going on.
   * @type {{ slot: { id: string, time: number, value: number }, x: number, pointerX: number, sent: number } | null}
   */
  #drag = null;
  /** @type {boolean} the last press became a drag, so its click is not one */
  #wasDragged = false;

  /** @param {import('../../js/presets.js').SlotData[]} slots with relative times resolved */
  set Slots(slots) {
    this.#slots = slots
      .filter(slot => slot.utc)
      .map(({ id, label, mode, utc, offsetMinutes }) => {
        const time = Date.parse(utc) / MINUTE_MS;
        return { id, label, mode, utc, time, value: mode === 'relative' ? offsetMinutes : time };
      })
      .sort((a, b) => a.time - b.time);
    this.#draw();
  }

  ComponentReady() {
    new ResizeObserver(() => this.#draw()).observe(this.DataRef.axis);
    document.addEventListener('settings-change', () => this.#draw());

    // The mouse leaves the focus where it was, say in the message being written.
    this.addEventListener('mousedown', event => event.preventDefault());
    this.#setupDragging();
    this.#setupPicking();
    this.#setupKeys();
  }

  #setupDragging() {
    const { marks } = this.DataRef;
    marks.addEventListener('pointerdown', (event) => {
      const slot = this.#slotOf(event.target);
      const isMainButton = event.button === 0;
      if (!slot || !isMainButton) return;
      this.#wasDragged = false;
      this.#marks.get(slot.id).setPointerCapture(event.pointerId);
      if (!isOn(SETTINGS.timelineDrag)) return;
      this.#drag = { slot, x: this.#toX(slot.time), pointerX: event.clientX, sent: slot.value };
    });
    marks.addEventListener('pointermove', event => this.#dragTo(event.clientX));
    for (const type of ['pointerup', 'pointercancel']) {
      marks.addEventListener(type, () => this.#endDrag());
    }
  }

  #setupPicking() {
    this.DataRef.marks.addEventListener('click', (event) => {
      const slot = this.#slotOf(event.target);
      if (!slot || this.#wasDragged) return;
      this.classList.add('is-picked');
      this.Emit('timeline-pick', { id: slot.id });
    });
    // Picking a slot hides the labels where they cover the list; coming back shows them again.
    for (const type of ['pointerenter', 'focusin']) {
      this.addEventListener(type, () => this.classList.remove('is-picked'));
    }
  }

  #setupKeys() {
    this.DataRef.marks.addEventListener('keydown', (event) => {
      const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const slot = this.#slotOf(event.target);
      if (!direction || !slot || this.#drag || !isOn(SETTINGS.timelineDrag)) return;
      event.preventDefault();
      const step = event.shiftKey ? HOUR_MINUTES : FINEST_STEP;
      this.Emit('timeline-move', { id: slot.id, minutes: slot.value + direction * step });
    });
    // Escape while dragging: back to where it was.
    document.addEventListener('keydown', (event) => {
      const isDragging = this.#drag && this.#wasDragged;
      if (event.key !== 'Escape' || !isDragging) return;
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
    if (!this.#wasDragged) {
      if (Math.abs(distance) < CLICK_SLACK) return;
      this.#wasDragged = true;
      this.#marks.get(drag.slot.id).classList.add('dragging');
    }
    const x = drag.x + distance;
    const time = this.#toTime(x);
    const change = time - drag.slot.time;
    const pixelMinutes = Math.abs(this.#toTime(x + 1) - time);
    const step = dragStep(change, pixelMinutes);
    const start = roundTo(drag.slot.value, FINEST_STEP);
    const minutes = start + roundTo(change, step);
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

    if (!this.#drag) this.#fitScale(width);
    // Dragged beyond the ends of the line, a mark waits at the edge.
    const toPlace = time => clamp(this.#toX(time), EDGE, width - EDGE);

    const now = Date.now() / MINUTE_MS;
    this.style.setProperty('--now', `${this.#pastPercent(now, toPlace, width)}%`);
    this.#removeOldMarks();
    const labels = this.#drawMarks(toPlace, now);
    this.#spreadLabels(labels, width);
    this.#drawGaps(toPlace);
  }

  /** Makes the scale take the width there is, with the slots in the middle of it. */
  #fitScale(width) {
    this.#scale = timeScale(this.#slots.map(slot => slot.time));
    const { size } = this.#scale;
    this.#unit = Math.min((width - 2 * MARGIN) / (size || 1), MAX_UNIT);
    this.#origin = (width - size * this.#unit) / 2;
  }

  /** How much of the line is behind us, in percent: none or all of it when now is outside the slots. */
  #pastPercent(now, toPlace, width) {
    if (now <= this.#slots[0].time) return 0;
    if (now >= this.#slots.at(-1).time) return 100;
    return toPlace(now) / width * 100;
  }

  #removeOldMarks() {
    const ids = new Set(this.#slots.map(slot => slot.id));
    for (const [id, mark] of this.#marks) {
      if (ids.has(id)) continue;
      mark.remove();
      this.#marks.delete(id);
    }
  }

  /** @returns {HTMLElement} the mark of a slot, made the first time */
  #markOf(id) {
    if (!this.#marks.has(id)) {
      const mark = /** @type {HTMLElement} */ (this.DataRef.mark.content.firstElementChild.cloneNode(true));
      mark.dataset.id = id;
      this.DataRef.marks.append(mark);
      this.#marks.set(id, mark);
    }
    return this.#marks.get(id);
  }

  /**
   * What each mark says.
   * @param {(time: number) => number} toPlace
   * @param {number} now
   * @returns {{ mark: HTMLElement, label: HTMLElement, x: number }[]} in the order of the slots
   */
  #drawMarks(toPlace, now) {
    const dragHint = isOn(SETTINGS.timelineDrag)
      ? ', drag it to move it (or use the arrow keys, with Shift for hours)'
      : '';
    let previousDate = '';
    return this.#slots.map((slot) => {
      const [date, clock] = utcToInput(slot.utc).split('T');
      // The day only where it changes.
      const when = date === previousDate ? clock : `${DATE.format(new Date(date))}, ${clock}`;
      previousDate = date;

      const mark = this.#markOf(slot.id);
      mark.dataset.mode = slot.mode;
      mark.classList.toggle('is-past', slot.time < now);
      const label = /** @type {HTMLElement} */ (mark.lastElementChild);
      const [nameElement, whenElement] = label.children;
      nameElement.textContent = slot.label;
      whenElement.textContent = when;
      label.title = `${slot.label}: click it to see its slot${dragHint}`;
      return { mark, label, x: toPlace(slot.time) };
    });
  }

  /**
   * Puts the marks in their places, with their labels where they don't cover each other.
   * @param {{ mark: HTMLElement, label: HTMLElement, x: number }[]} labels
   * @param {number} width
   */
  #spreadLabels(labels, width) {
    const sizes = labels.map(({ label, x }) => ({ x, size: label.offsetWidth }));
    const { lanes, places } = placeLabels(sizes, width);
    labels.forEach(({ mark, x }, index) => {
      const { lane, left, foot } = places[index];
      const toPrevious = x - (labels[index - 1]?.x ?? -Infinity);
      const toNext = (labels[index + 1]?.x ?? Infinity) - x;
      const reach = clamp(Math.min(toPrevious, toNext) / 2, MIN_REACH, MAX_REACH);
      mark.style.setProperty('--reach', `${reach}px`);
      mark.style.setProperty('--x', `${x}px`);
      mark.style.setProperty('--shift', `${left - x}px`);
      mark.style.setProperty('--lean', `${foot - x}px`);
      mark.style.setProperty('--row', String(lane));
    });
    // It may grow during a drag, but not shrink: what is below would keep jumping.
    const oldLanes = Number(this.style.getPropertyValue('--lanes'));
    const shownLanes = this.#drag ? Math.max(lanes, oldLanes) : lanes;
    this.style.setProperty('--lanes', String(shownLanes));
  }

  /** The time between neighbours, where there is room to write it. */
  #drawGaps(toPlace) {
    const gaps = [];
    for (let i = 1; i < this.#slots.length; i++) {
      const before = this.#slots[i - 1].time;
      const after = this.#slots[i].time;
      const from = toPlace(before);
      const to = toPlace(after);
      const text = formatGap(after - before);
      const hasRoom = to - from >= text.length * GAP_LETTER + GAP_PADDING;
      if (!text || !hasRoom) continue;
      const gap = document.createElement('span');
      gap.textContent = text;
      gap.style.setProperty('--x', `${(from + to) / 2}px`);
      gaps.push(gap);
    }
    this.DataRef.gaps.replaceChildren(...gaps);
  }
}

/**
 * @param {number} value
 * @param {number} step
 * @returns {number} the nearest multiple of `step`
 */
function roundTo(value, step) {
  return Math.round(value / step) * step;
}

/**
 * What a drag snaps to.
 * @param {number} change how far it has gone, in minutes
 * @param {number} pixelMinutes the time a pixel takes up there
 * @returns {number} minutes
 */
function dragStep(change, pixelMinutes) {
  // From a day on, whole days: the event moves to another date and keeps its hour.
  if (Math.abs(change) >= DAY_MINUTES) return DAY_MINUTES;
  return STEPS.find(minutes => minutes >= pixelMinutes) ?? STEPS.at(-1);
}

/**
 * @param {{ size: number }[]} labels
 * @param {number} laneCount
 * @param {number} room the width of a lane
 * @returns {boolean} whether they all fit when they take turns between that many lanes
 */
function fitsInLanes(labels, laneCount, room) {
  const widths = new Array(laneCount).fill(-LABEL_GAP);
  labels.forEach(({ size }, index) => { widths[index % laneCount] += size + LABEL_GAP; });
  return widths.every(width => width <= room);
}

/**
 * Spreads the labels over as few lanes as they fit in, each as near its dot as its neighbours allow. They take
 * turns between the lanes, so every lane is in order and the stems of a lane never cross.
 * @param {{ x: number, size: number }[]} labels each one's dot and width, in order
 * @param {number} room the width of a lane
 * @returns {{ lanes: number, places: { lane: number, left: number, foot: number }[] }} foot: where its stem meets it
 */
function placeLabels(labels, room) {
  let lanes = 1;
  while (lanes < labels.length && !fitsInLanes(labels, lanes, room)) lanes++;

  const lefts = [];
  // Centred on its dot, or right after the one before in its lane...
  labels.forEach(({ x, size }, index) => {
    const previous = index - lanes;
    const min = previous < 0 ? 0 : lefts[previous] + labels[previous].size + LABEL_GAP;
    lefts[index] = Math.max(x - size / 2, min);
  });
  // ...and from the end, back inside the room they have.
  for (let i = labels.length - 1; i >= 0; i--) {
    const next = i + lanes;
    const max = next < labels.length ? lefts[next] - LABEL_GAP : room;
    lefts[i] = Math.min(lefts[i], max - labels[i].size);
  }
  return {
    lanes,
    places: labels.map(({ x, size }, index) => ({
      lane: index % lanes,
      left: lefts[index],
      foot: clamp(x, lefts[index] + STEM_INSET, lefts[index] + size - STEM_INSET),
    })),
  };
}
