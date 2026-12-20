import Component from '../component.js';

/**
 * The page's short messages, stacked in the bottom corner. Each goes away by itself. The element is
 * the live region (role="status" in index.html), so screen readers read each message out.
 * js/ui.js `showToast` is the way in.
 */
export default class ToastStack extends Component {
  /**
   * Shows a message. `action` ({ label, onClick }) adds a button and keeps the toast up a bit longer.
   * @param {string} message
   * @param {boolean} [isError] shown in the error colour
   * @param {{ label: string, onClick: () => void } | null} [action]
   * @returns {void}
   */
  Show(message, isError = false, action = null) {
    const toast = this.DataRef.toast.content.firstElementChild.cloneNode(true);
    const [text, button] = toast.children;
    toast.classList.toggle('error', isError);
    text.textContent = message;

    const timer = setTimeout(() => toast.remove(), action ? 8000 : 3500);
    if (action) {
      button.hidden = false;
      button.textContent = action.label;
      button.addEventListener('click', () => {
        clearTimeout(timer);
        toast.remove();
        action.onClick();
      });
    }
    this.append(toast);
  }
}
