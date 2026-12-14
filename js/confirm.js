// Asks through the page's single <confirm-modal>; resolves true when accepted.
export function confirmAction(title, message) {
  return document.querySelector('confirm-modal').open(title, message);
}
