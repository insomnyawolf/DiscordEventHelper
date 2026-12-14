// Asks through the page's single <confirm-modal>; resolves true when accepted.
// `options`: { confirm, cancel } button labels, `dismissable: false` to force a button choice.
export function confirmAction(title, message, options) {
  return document.querySelector('confirm-modal').open(title, message, options);
}
