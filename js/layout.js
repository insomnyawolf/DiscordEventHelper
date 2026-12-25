// Page layout choices, kept per browser (index.html applies them before the first paint, same keys):
// - the desktop layout: three columns side by side, or the one column small screens use;
// - whether the top bar stays pinned while scrolling (it does by default);
// - experimental, both off by default: the timeline of the slots, and moving them by dragging them on it.
const LAYOUT_KEY = 'dc_event_poster_layout_v1';
const PIN_KEY = 'dc_event_poster_pin_nav_v1';
const TIMELINE_KEY = 'dc_event_poster_timeline_v1';
const TIMELINE_DRAG_KEY = 'dc_event_poster_timeline_drag_v1';
const DESKTOP = window.matchMedia('(min-width: 1024px)');
const root = document.documentElement;

/**
 * Turns a choice that isn't the default on or off: a class on the page, and a value in localStorage while it is on.
 * @param {string} className
 * @param {string} key
 * @param {string} value
 * @param {boolean} on
 */
function setChoice(className, key, value, on) {
  root.classList.toggle(className, on);
  if (on) localStorage.setItem(key, value);
  else localStorage.removeItem(key);
}

/** @returns {boolean} whether the screen is wide enough to offer the three-column layout */
export function isDesktop() {
  return DESKTOP.matches;
}

/** @returns {boolean} whether the three columns are showing right now */
export function isWideLayout() {
  return DESKTOP.matches && !root.classList.contains('single-column');
}

/**
 * Switches between one and three columns on desktop, and remembers it. Fires `layout-change` on document.
 * @param {boolean} single
 */
export function setSingleColumn(single) {
  setChoice('single-column', LAYOUT_KEY, 'single', single);
  document.dispatchEvent(new Event('layout-change'));
}

// Resizing across the breakpoint changes the layout too.
DESKTOP.addEventListener('change', () => document.dispatchEvent(new Event('layout-change')));

/** @returns {boolean} whether the top bar stays at the top while the page scrolls */
export function isNavPinned() {
  return !root.classList.contains('nav-unpinned');
}

/**
 * Pins the top bar (or lets it scroll away with the page), and remembers it.
 * @param {boolean} pinned
 */
export function setNavPinned(pinned) {
  setChoice('nav-unpinned', PIN_KEY, 'unpinned', !pinned);
}

/** @returns {boolean} whether the timeline of the slots is turned on */
export function isTimelineShown() {
  return root.classList.contains('show-timeline');
}

/**
 * Shows or hides the timeline of the slots, and remembers it.
 * @param {boolean} shown
 */
export function setTimelineShown(shown) {
  setChoice('show-timeline', TIMELINE_KEY, 'shown', shown);
}

/** @returns {boolean} whether slots can be moved on the timeline, not only looked up */
export function canDragTimeline() {
  return root.classList.contains('timeline-drag');
}

/**
 * Lets slots be moved on the timeline or not, and remembers it. Fires `timeline-drag-change` on document.
 * @param {boolean} allowed
 */
export function setTimelineDrag(allowed) {
  setChoice('timeline-drag', TIMELINE_DRAG_KEY, 'on', allowed);
  document.dispatchEvent(new Event('timeline-drag-change'));
}
