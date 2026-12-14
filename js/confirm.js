/**
 * Asks through the page's single <confirm-modal>.
 * @param {string} title
 * @param {string} message
 * @param {{ confirm?: string, cancel?: string, dismissable?: boolean }} [options]
 *   button labels; `dismissable: false` forces a button choice
 * @returns {Promise<boolean>} true when accepted
 */
export function confirmAction(title, message, options) {
  return document.querySelector('confirm-modal').open(title, message, options);
}
