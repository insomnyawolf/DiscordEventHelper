// The desktop layout: three columns side by side, or the one column small screens use, chosen with the
// layout button. The choice is kept per browser; index.html applies it before the first paint (same key).
const LAYOUT_KEY = 'dc_event_poster_layout_v1';
const DESKTOP = window.matchMedia('(min-width: 1024px)');
const root = document.documentElement;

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
