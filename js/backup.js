// The presets backup file: writing it and reading it back. Holds presets only (no webhooks).

/** Marks a file as one of our backups. */
const APP = 'discord-event-poster';
/** The backup format: raise it when a change means this page could no longer read the new files. */
const VERSION = 1;

/**
 * Downloads the presets as a dated JSON file, e.g. discord-event-presets-2026-12-23.json.
 * @param {object[]} presets
 * @returns {void}
 */
export function downloadBackup(presets) {
  const json = JSON.stringify({ app: APP, version: VERSION, presets }, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const today = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `discord-event-presets-${today}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Reads a backup file's preset list.
 * @param {File} file
 * @returns {Promise<{ presets?: object[], problem?: string }>} the presets, or why they can't be read
 */
export async function readBackup(file) {
  const notBackup = { problem: `"${file.name}" is not a presets backup` };
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch (error) {
    console.error(`"${file.name}" is not valid JSON:`, error);
    return notBackup;
  }
  if (backup?.app !== APP) return notBackup;
  if (backup.version > VERSION) {
    return { problem: `"${file.name}" is from a newer version of the page, so it can't be restored here.` };
  }
  if (!Array.isArray(backup.presets)) return notBackup;
  return { presets: backup.presets };
}
