// The presets backup file: writing it and reading it back. Holds presets only (no webhooks).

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
