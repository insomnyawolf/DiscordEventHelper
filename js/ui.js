// Small page-level UI helpers shared by the orchestrator and the components.

/**
 * Shows a toast. `action` ({ label, onClick }) adds a button and keeps the toast up a bit longer.
 * Looks live in styles/app.css (.toast).
 * @param {string} message
 * @param {boolean} [isError] shown in the error colour
 * @param {{ label: string, onClick: () => void } | null} [action]
 * @returns {void}
 */
export function showToast(message, isError = false, action = null) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = isError ? 'toast error' : 'toast';
  const text = document.createElement('span');
  text.textContent = message;
  toast.append(text);

  const timer = setTimeout(() => toast.remove(), action ? 8000 : 3500);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      clearTimeout(timer);
      toast.remove();
      action.onClick();
    });
    toast.append(button);
  }
  container.appendChild(toast);
}

/**
 * Copies text (or what a promise of text resolves to) to the clipboard and says how it went.
 * @param {string | Promise<string>} text what to copy; a rejected promise shows the "Copy failed" toast
 * @param {string} successMessage toast shown once the text is on the clipboard
 * @returns {Promise<void>}
 */
export async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(await text);
    showToast(successMessage);
  } catch (err) {
    showToast(`Copy failed: ${err.message}`, true);
  }
}
