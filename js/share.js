import { toShareable } from './presets.js';
import { STORAGE_STATE_KEY, readJSON } from './storage.js';

async function pipeThrough(bytes, stream) {
  const writer = stream.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Response(stream.readable).arrayBuffer();
}

async function compressState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  const buf = await pipeThrough(bytes, new CompressionStream('deflate-raw'));
  const bin = String.fromCharCode(...new Uint8Array(buf));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function decompressState(b64) {
  const bin = atob(b64.replaceAll('-', '+').replaceAll('_', '/'));
  const buf = await pipeThrough(Uint8Array.from(bin, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(buf));
}

/**
 * The preset name travels with the link so the receiver can merge into / create that preset.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} state
 * @returns {Promise<string>} a link ending in `#t=<compressed template>`
 */
export async function buildTemplateEditUrl(state) {
  const compressed = await compressState({ ...toShareable(state), name: state.presetName || '' });
  return `${window.location.origin}${window.location.pathname}#t=${compressed}`;
}

/**
 * State from a share link (#t=) or, failing that, from localStorage.
 * A link carries one template, so the receiver's own preset library is kept alongside it.
 * @returns {Promise<any | null>} the stored library (plus the link's template and `sharedName`), or null
 */
export async function loadSavedState() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#t=')) {
    try {
      const shared = await decompressState(hash.slice(3));
      history.replaceState(null, '', window.location.pathname + window.location.search);
      const stored = readJSON(STORAGE_STATE_KEY);
      return {
        ...shared,
        sharedName: typeof shared.name === 'string' ? shared.name.trim() : '',
        customPresets: stored?.customPresets || [],
        selectedPresetId: stored?.selectedPresetId,
      };
    } catch {
      // ignore invalid share hash
    }
  }
  return readJSON(STORAGE_STATE_KEY);
}
