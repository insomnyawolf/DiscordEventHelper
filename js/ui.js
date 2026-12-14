// Small page-level UI helpers shared by the orchestrator and the components.

/**
 * Shows a toast. `action` ({ label, onClick }) adds a button and keeps the toast up a bit longer.
 * Looks live in components/shared.css (.toast).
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

/** Copies text to the clipboard and says how it went. */
export async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMessage);
  } catch (err) {
    showToast(`Copy failed: ${err.message}`, true);
  }
}
