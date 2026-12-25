import Component from '../component.js';
import { EXAMPLES } from '../../js/presets.js';
import {
  isDesktop, isSingleColumn, setSingleColumn, isNavPinned, setNavPinned, isTimelineShown, setTimelineShown,
  canDragTimeline, setTimelineDrag, areSlotsGrouped, setSlotsGrouped,
} from '../../js/layout.js';

/**
 * The top bar: the name (back to the top), the preset picker, two menus and the time zone dates are typed in.
 * - Settings: one or three columns (desktop), pinning the bar, and the experimental features.
 * - Help: About (the README), Discord's webhook guide, the source on GitHub, and the examples.
 */
export default class NavigationBar extends Component {
  ComponentReady() {
    const dr = this.DataRef;
    // The browser opens and closes each menu (and keeps aria-expanded on its button in step).
    dr.settingsBtn.popoverTargetElement = dr.settingsMenu;
    dr.helpBtn.popoverTargetElement = dr.helpMenu;

    // Everything in Help that is not a link closes the menu first.
    const onHelpClick = (el, action) => el.addEventListener('click', () => { dr.helpMenu.hidePopover(); action(); });
    onHelpClick(dr.aboutBtn, () => document.querySelector('about-modal').open());
    // Examples are not presets themselves: picking one adds a copy to the user's own presets.
    for (const example of EXAMPLES) {
      const item = Object.assign(document.createElement('button'), { type: 'button', className: 'menu-item', textContent: example.name });
      onHelpClick(item, () => this.Emit('example-select', { example }));
      dr.examplesList.append(item);
    }
    dr.brand.addEventListener('click', scrollToTop);

    dr.singleColumnInput.addEventListener('change', () => setSingleColumn(dr.singleColumnInput.checked));
    dr.pinInput.addEventListener('change', () => setNavPinned(dr.pinInput.checked));
    dr.timelineInput.addEventListener('change', () => setTimelineShown(dr.timelineInput.checked));
    dr.timelineDragInput.addEventListener('change', () => setTimelineDrag(dr.timelineDragInput.checked));
    dr.slotGroupsInput.addEventListener('change', () => setSlotsGrouped(dr.slotGroupsInput.checked));
    // The menu shows the current choices each time it opens (the layout can change with the window size).
    dr.settingsMenu.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') this.#showSettings(); });
  }

  #showSettings() {
    const dr = this.DataRef;
    dr.layoutOption.hidden = !isDesktop(); // one or three columns is a choice only where three fit
    dr.singleColumnInput.checked = isSingleColumn();
    dr.pinInput.checked = isNavPinned();
    dr.timelineInput.checked = isTimelineShown();
    dr.timelineDragInput.checked = canDragTimeline();
    dr.slotGroupsInput.checked = areSlotsGrouped();
  }
}

/** Back to the top: the page, and on the three-column layout every column and panel that scrolls on its own. */
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  for (const el of document.querySelectorAll('main *')) {
    if (el.scrollTop > 0 && !el.closest('tag-editor')) el.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
