// The presets backup file: writing it, picking it and reading it back. Holds presets only (no webhooks).

/**
 * Downloads the presets as a dated JSON file, e.g. discord-event-presets-2026-12-23.json.
 * @param {object[]} presets
 * @returns {void}
 */
export function downloadBackup(presets) {
  const blob = new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `discord-event-presets-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Opens the browser's file picker. Call it from a click, browsers block it otherwise.
 * @param {string} accept the input's accept list
 * @returns {Promise<File | null>} the chosen file, null when cancelled
 */
export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Reads a backup file's preset list.
 * @param {File} file
 * @returns {Promise<object[]>}
 * @throws when the file isn't JSON or isn't a list
 */
export async function readBackup(file) {
  const list = JSON.parse(await file.text());
  if (!Array.isArray(list)) throw new Error('Not a presets backup');
  return list;
}
