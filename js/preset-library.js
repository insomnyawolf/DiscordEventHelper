import { blankPreset, makePreset, newPresetId, contentKey, samePreset, normalizePreset } from './presets.js';
import { uniqueName } from './util.js';

/**
 * What preset names are compared by: case-insensitive, surrounding spaces ignored.
 * @param {string} name
 * @returns {string}
 */
function nameKey(name) {
  return name.trim().toLowerCase();
}

/**
 * The user's presets and which one is open. Edits go straight into that one (see `commit`). It knows nothing of the
 * page: after selecting or replacing the open preset, js/page-history.js `openPreset` puts it in the editor.
 */
export class PresetLibrary {
  /** @type {import('./presets.js').Preset[]} replaced (never changed in place) on every edit */
  #presets = [];
  /** @type {string} the id of the open preset */
  #selectedId = '';
  #onChange;

  /** @param {(library: PresetLibrary['persistable']) => void} onChange hears of every change the preset picker shows (see #setLibrary), not of edits to the content */
  constructor(onChange) {
    this.#onChange = onChange;
  }

  /** What is saved. */
  get persistable() {
    return { selectedPresetId: this.#selectedId, customPresets: this.#presets };
  }

  get selectedPreset() {
    return this.getPreset(this.#selectedId);
  }

  getPreset(id) {
    return this.#presets.find(p => p.id === id);
  }

  /** Takes the saved presets (if any), once at startup. */
  loadPresets(saved) {
    this.#setLibrary(saved?.customPresets ?? [], saved?.selectedPresetId);
  }

  /**
   * Every change the preset picker shows goes through here: takes the new list (a blank preset
   * stands in when it is empty) and selects a preset (the first one when there is none with that id).
   * @param {import('./presets.js').Preset[]} presets
   * @param {string} [selectedId] the one already selected, unless given
   */
  #setLibrary(presets, selectedId = this.#selectedId) {
    this.#presets = presets.length ? presets : [blankPreset()];
    this.#selectedId = (this.getPreset(selectedId) ?? this.#presets[0]).id;
    this.#onChange(this.persistable);
  }

  /**
   * Puts back an earlier list of presets and the one open then. What differs from the list there is now is stamped
   * as changed now, so it also wins in the other tabs.
   * @param {PresetLibrary['persistable']} library
   */
  restoreLibrary({ customPresets, selectedPresetId }) {
    const presets = customPresets.map((preset) => {
      const now = this.getPreset(preset.id);
      return now && samePreset(now, preset) ? now : { ...preset, updatedAt: Date.now() };
    });
    this.#setLibrary(presets, selectedPresetId);
  }

  selectPreset(id) {
    this.#setLibrary(this.#presets, id);
  }

  /** Auto-save: writes the editor's content into the selected preset. Nothing changes (not even the list) unless the content did. */
  commit(data) {
    const content = normalizePreset(data);
    if (contentKey(this.selectedPreset) !== JSON.stringify(content)) this.#presets = this.#withChanges(this.#selectedId, content);
  }

  /** The list with some fields of one preset changed, and that preset stamped as the newest version. */
  #withChanges(id, changes) {
    return this.#presets.map(p => (p.id === id ? { ...p, ...changes, updatedAt: Date.now() } : p));
  }

  /** Adds a preset built from `data` (an example, another preset, `{}` = blank), selects it and returns it. */
  createPreset(name, data) {
    const preset = makePreset(this.#uniqueName(name), data);
    this.#setLibrary([...this.#presets, preset], preset.id);
    return preset;
  }

  /** Returns the preset with its new name, which may have got a number to be unique. */
  renamePreset(id, name) {
    this.#setLibrary(this.#withChanges(id, { name: this.#uniqueName(name, id) }));
    return this.getPreset(id);
  }

  deletePreset(id) {
    this.#setLibrary(this.#presets.filter(p => p.id !== id));
  }

  /**
   * Upserts presets by name: a preset with the same name (case-insensitive) is
   * updated in place (unless it is the same already), anything else is added as new (ids re-issued on collision).
   * Returns how many were added and updated, and the last one.
   */
  importPresets(list) {
    const custom = [...this.#presets];
    const taken = new Set(custom.map(p => p.id));
    let added = 0;
    let updated = 0;
    let last = null;

    for (const item of list) {
      if (!item || typeof item.name !== 'string' || typeof item.template !== 'string') continue;
      const index = custom.findIndex(p => nameKey(p.name) === nameKey(item.name));
      if (index !== -1) {
        const old = custom[index];
        last = makePreset(old.name, item, old.id);
        if (samePreset(old, last)) last = old;
        else updated++;
        custom[index] = last;
        continue;
      }
      const id = item.id && !taken.has(item.id) ? item.id : newPresetId();
      taken.add(id);
      last = makePreset(item.name, item, id);
      custom.push(last);
      added++;
    }

    this.#setLibrary(custom);
    return { added, updated, last };
  }

  // ---- other tabs ---------------------------------------------------------

  /**
   * Merges the library another tab just saved into this one, preset by preset (newer `updatedAt`
   * wins). The preset open here is never replaced silently: if the other tab changed it, its
   * version comes back as `conflict` for the caller to ask about (then `adoptRemote` or `keepMine`).
   * Returns { needsWrite, selectionChanged, conflict, changes }: `changes` has the presets that were replaced or
   * added, by id, and null for the deleted ones.
   */
  mergeRemote({ customPresets, savedAt }) {
    const selectedId = this.#selectedId;
    const remote = new Map(customPresets.map(p => [p.id, p]));
    const merged = [];
    const changes = new Map();
    let conflict = null;
    let needsWrite = false;

    for (const local of this.#presets) {
      const theirs = remote.get(local.id);
      remote.delete(local.id);
      if (!theirs && local.updatedAt <= savedAt) {
        changes.set(local.id, null); // missing from their library, and not touched here since they saved: deleted there
      } else if (!theirs || theirs.updatedAt < local.updatedAt) {
        merged.push(local);
        needsWrite = true;
      } else if (theirs.updatedAt === local.updatedAt) {
        merged.push(local);
      } else if (local.id === selectedId && contentKey(theirs) !== contentKey(local)) {
        merged.push(local);
        conflict = theirs;
      } else {
        merged.push(theirs);
        changes.set(theirs.id, theirs);
      }
    }
    for (const theirs of remote.values()) {
      merged.push(theirs); // created in the other tab
      changes.set(theirs.id, theirs);
    }

    if (changes.size) this.#setLibrary(merged);
    const selectionChanged = this.#selectedId !== selectedId;
    return { needsWrite, selectionChanged, conflict, changes };
  }

  /** Takes the other tab's version of a preset (the conflict answer "load theirs"). */
  adoptRemote(theirs) {
    this.#setLibrary(this.#presets.map(p => (p.id === theirs.id ? theirs : p)));
  }

  /** The conflict answer "keep mine": stamps the open preset as the newest version. */
  keepMine() {
    this.#presets = this.#withChanges(this.#selectedId, {});
  }

  // Names stay unique (case-insensitive) because imports and edit links match presets by name.
  #uniqueName(name, exceptId) {
    const taken = new Set(this.#presets.filter(p => p.id !== exceptId).map(p => nameKey(p.name)));
    return uniqueName(name.trim() || 'Untitled', candidate => taken.has(nameKey(candidate)));
  }
}
