// Small page-level UI helpers shared by the orchestrator and the components.

/**
 * Shows a toast through the page's single <toast-stack>. `action` ({ label, onClick }) adds a
 * button and keeps the toast up a bit longer.
 * @param {string} message
 * @param {boolean} [isError] shown in the error colour
 * @param {{ label: string, onClick: () => void } | null} [action]
 * @returns {void}
 */
export function showToast(message, isError = false, action = null) {
  // Waits for the component, so a toast asked for while the page is still loading is not lost.
  customElements.whenDefined('toast-stack')
    .then(() => document.querySelector('toast-stack').Show(message, isError, action));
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

/**
 * Opens the browser's file picker. Call it from a click, browsers block it otherwise.
 * @param {string} accept the input's accept list ('' = any file)
 * @param {boolean} [multiple]
 * @returns {Promise<File[]>} the chosen files, empty when cancelled
 */
export function pickFiles(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept, multiple });
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}
