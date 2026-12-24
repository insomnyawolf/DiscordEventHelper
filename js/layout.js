// Page layout choices, kept per browser (index.html applies them before the first paint, same keys):
// - the desktop layout: three columns side by side, or the one column small screens use;
// - whether the top bar stays pinned while scrolling (it does by default).
const LAYOUT_KEY = 'dc_event_poster_layout_v1';
const PIN_KEY = 'dc_event_poster_pin_nav_v1';
const DESKTOP = window.matchMedia('(min-width: 1024px)');
const root = document.documentElement;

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
  root.classList.toggle('single-column', single);
  if (single) localStorage.setItem(LAYOUT_KEY, 'single');
  else localStorage.removeItem(LAYOUT_KEY);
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
  root.classList.toggle('nav-unpinned', !pinned);
  if (pinned) localStorage.removeItem(PIN_KEY);
  else localStorage.setItem(PIN_KEY, 'unpinned');
}
