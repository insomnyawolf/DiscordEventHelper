// The on/off settings, kept per browser. Each one is a class on <html>, for the CSS and `isOn`, and the ones that are on
// are saved as they stand there, so index.html can put them back before the first paint (it also has the defaults).
// A new one needs its class in SETTINGS, and a checkbox in the Settings menu with that class in `data-setting`.
const KEY = 'dc_event_poster_settings_v1';

/** Every setting: the class it puts on <html>. The CSS and the checkboxes have to write it out. */
export const SETTINGS = {
  singleColumn: 'single-column',
  navPinned: 'nav-pinned',
  timeline: 'show-timeline',
  timelineDrag: 'timeline-drag',
  slotGroups: 'slot-groups',
};

const { classList } = document.documentElement;

/**
 * @param {string} setting one of SETTINGS
 * @returns {boolean}
 */
export function isOn(setting) {
  return classList.contains(setting);
}

/**
 * Turns a setting on or off, and remembers it. Fires `settings-change` on document.
 * @param {string} setting one of SETTINGS
 * @param {boolean} on
 */
export function setSetting(setting, on) {
  classList.toggle(setting, on);
  localStorage.setItem(KEY, classList.value);
  document.dispatchEvent(new Event('settings-change'));
}
