import { clamp, debounce } from './util.js';

const LIMIT_KEY = 'dc_event_poster_undo_limit_v1';
const DEFAULT_LIMIT = 250;
const MAX_UNDO_LIMIT = 1000;

/** @returns {number} how many steps can be undone (kept per browser) */
export function getUndoLimit() {
  return Number(localStorage.getItem(LIMIT_KEY)) || DEFAULT_LIMIT;
}

/** @param {number} limit from 1 to MAX_UNDO_LIMIT; it counts from the next edit on */
export function setUndoLimit(limit) {
  localStorage.setItem(LIMIT_KEY, String(clamp(Math.round(limit), 1, MAX_UNDO_LIMIT)));
}

/**
 * An undo history, in memory only: every step there has been, up to the limit.
 * It replaces the browser's own, which knows only about typing and forgets it all when a script changes the text.
 * @template Step what a step is, up to the caller; it is never changed in place
 * @param {object} options
 * @param {(a: Step, b: Step) => boolean} options.same whether two steps hold the same: then there is nothing to undo between them
 * @param {(step: Step) => void} options.load puts a step back on the page; what it records meanwhile is no new step
 * @param {() => boolean} options.held whether something is going on that can't be cut short, like dragging: until it ends it is one step
 * @param {(can: { undo: boolean, redo: boolean }) => void} options.onChange after every edit, undo and redo
 * @param {() => void} options.onSettled once an edit, undo or redo is over: a good time to save
 */
export function createHistory({ same, load, held, onChange, onSettled }) {
  /** @type {Step[]} oldest first; the ones after `index` are for redoing */
  let steps = [];
  let index = -1;
  /** @type {Step | null} an edit still going on (typing, dragging), not a step yet */
  let pending = null;
  /** @type {EventTarget | null} where that edit is going on */
  let field = null;
  let loading = false;

  const settle = debounce(() => {
    if (held()) return settle();
    if (!pending) return;
    const step = pending;
    pending = null;
    add(step);
    announce(); // also when it ended as it began
  }, 500);

  function announce() {
    onChange({ undo: index > 0 || Boolean(pending), redo: !pending && index < steps.length - 1 });
  }

  function add(step) {
    if (steps.length && same(step, steps[index])) {
      steps[index] = step; // the slots may be in another order
    } else {
      steps = [...steps.slice(0, index + 1), step].slice(-1 - getUndoLimit());
      index = steps.length - 1;
      announce();
    }
    onSettled();
  }

  function go(delta) {
    if (held()) return;
    settle.flush();
    if (!steps[index + delta]) return;
    index += delta;
    announce();
    loading = true;
    load(steps[index]);
    loading = false;
    onSettled();
  }

  return {
    /**
     * Takes note of how the page is after an edit.
     * @param {Step} step
     * @param {EventTarget | null} typedIn the field being typed in: its edits are one step until there is a pause
     */
    record(step, typedIn) {
      if (loading) {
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

    /** @param {(step: Step) => boolean} test @returns {Step | undefined} the latest step so far that passes */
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
      steps.forEach((old, i) => {
        const step = change(old);
        // Steps that only differed in what was replaced are one now.
        if (step && !(kept.length && same(step, kept.at(-1)))) kept.push(step);
        if (i === index) current = kept.length - 1;
      });
      steps = kept;
      index = steps.length ? Math.max(current, 0) : -1;
      pending = pending && change(pending);
      announce();
    },
  };
}

// Text fields that are not part of the history: they keep the browser's own undo. An empty search has nothing to undo,
// and it is where the focus is right after deleting or renaming a preset.
const OTHER_FIELDS = 'dialog *, .search-menu input:not(:placeholder-shown), .settings-menu [type="number"]';

/**
 * Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z (Cmd on a Mac), and the browser's own Undo and Redo menu entries, for the whole page.
 * @param {ReturnType<typeof createHistory>} history
 */
export function setupHistoryKeys({ undo, redo }) {
  /** @param {Event} e @param {(() => void) | undefined} action */
  function run(e, action) {
    if (!action || e.target.matches?.(OTHER_FIELDS) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    action();
  }

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (key === 'z') run(e, e.shiftKey ? redo : undo);
    else if (key === 'y' && e.ctrlKey) run(e, redo);
  });
  document.addEventListener('beforeinput', (e) => run(e, { historyUndo: undo, historyRedo: redo }[e.inputType]));
}
