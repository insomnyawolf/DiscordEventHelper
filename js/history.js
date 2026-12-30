import { clamp, debounce } from './util.js';

const LIMIT_KEY = 'dc_event_poster_undo_limit_v1';
const DEFAULT_LIMIT = 250;
const MAX_UNDO_LIMIT = 1000;
/** How long after the last key typing counts as over, and is one step. */
const TYPING_PAUSE_MS = 500;

/** @returns {number} how many steps can be undone (kept per browser) */
export function getUndoLimit() {
  return Number(localStorage.getItem(LIMIT_KEY)) || DEFAULT_LIMIT;
}

/** @param {number} limit from 1 to MAX_UNDO_LIMIT; it counts from the next edit on */
export function setUndoLimit(limit) {
  const steps = clamp(Math.round(limit), 1, MAX_UNDO_LIMIT);
  localStorage.setItem(LIMIT_KEY, String(steps));
}

/**
 * An undo history, in memory only: every step there has been, up to the limit.
 * It replaces the browser's own, which knows only about typing and forgets it all when a script changes the text.
 * @template Step what a step is, up to the caller; it is never changed in place
 * @param {object} options
 * @param {(a: Step, b: Step) => boolean} options.same whether two steps hold the same: then there is nothing to undo
 *   between them
 * @param {(step: Step) => void} options.load puts a step back on the page; what it records meanwhile is no new step
 * @param {() => boolean} options.isHeld whether something is going on that can't be cut short, like dragging: until it
 *   ends it is one step
 * @param {(can: { undo: boolean, redo: boolean }) => void} options.onChange after every edit, undo and redo
 * @param {() => void} options.onSettled once an edit, undo or redo is over: a good time to save
 */
export function createHistory({ same, load, isHeld, onChange, onSettled }) {
  /** @type {Step[]} oldest first; the ones after `index` are for redoing */
  let steps = [];
  let index = -1;
  /** @type {Step | null} an edit still going on (typing, dragging), not a step yet */
  let pending = null;
  /** @type {EventTarget | null} where that edit is going on */
  let field = null;
  let isLoading = false;

  const settle = debounce(() => {
    if (isHeld()) return settle();
    if (!pending) return;
    const step = pending;
    pending = null;
    add(step);
    announce(); // also when it ended as it began
  }, TYPING_PAUSE_MS);

  function announce() {
    const isEditing = Boolean(pending);
    onChange({
      undo: index > 0 || isEditing,
      redo: !isEditing && index < steps.length - 1,
    });
  }

  function add(step) {
    if (steps.length && same(step, steps[index])) {
      steps[index] = step; // the slots may be in another order
    } else {
      const undoneTo = steps.slice(0, index + 1);
      const mostSteps = getUndoLimit() + 1; // the oldest one is only there to go back to
      steps = [...undoneTo, step].slice(-mostSteps);
      index = steps.length - 1;
      announce();
    }
    onSettled();
  }

  function go(delta) {
    if (isHeld()) return;
    settle.flush();
    if (!steps[index + delta]) return;
    index += delta;
    announce();
    isLoading = true;
    load(steps[index]);
    isLoading = false;
    onSettled();
  }

  return {
    /**
     * Takes note of how the page is after an edit.
     * @param {Step} step
     * @param {EventTarget | null} typedIn the field being typed in: its edits are one step until there is a pause
     */
    record(step, typedIn) {
      if (isLoading) {
        steps[index] = step;
        return;
      }
      if (typedIn !== field) settle.flush();
      field = typedIn;
      if (!typedIn) return add(step);
      pending = step;
      settle();
      announce();
    },
    undo: () => go(-1),
    redo: () => go(1),

    /**
     * @param {(step: Step) => boolean} test
     * @returns {Step | undefined} the latest step so far that passes
     */
    findLast(test) {
      settle.flush();
      return steps.slice(0, index + 1).findLast(test);
    },

    /**
     * Works a change made elsewhere (another tab) into every step, so undoing here never undoes it.
     * @param {(step: Step) => Step | null} change null drops the step
     */
    rebase(change) {
      const kept = [];
      let current = -1;
      steps.forEach((old, oldIndex) => {
        const step = change(old);
        // Steps that only differed in what was replaced are one now.
        const isRepeated = step && kept.length && same(step, kept.at(-1));
        if (step && !isRepeated) kept.push(step);
        if (oldIndex === index) current = kept.length - 1;
      });
      steps = kept;
      index = steps.length ? Math.max(current, 0) : -1;
      pending = pending && change(pending);
      announce();
    },
  };
}
