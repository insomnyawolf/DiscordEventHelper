import Component from '../component.js';
import { blankPreset, makePreset, newPresetId, contentKey, samePreset, normalizePreset, MAX_EMBEDS } from '../../js/presets.js';
import { uniqueName, moveSibling } from '../../js/util.js';
import { renameSlotTag } from '../../js/tags.js';
import { LIMITS } from '../../js/webhook.js';
import { sameJSON } from '../../js/storage.js';

/**
 * What preset names are compared by: case-insensitive, surrounding spaces ignored.
 * @param {string} name
 * @returns {string}
 */
function nameKey(name) {
  return name.trim().toLowerCase();
}

// Owns the preset library and the template editor. Every preset is the user's own, and edits
// are saved straight into the selected one (see `commit`).
// The preset picker shows the list: every change to it (or to which preset is selected) is announced as `library-change`.
export default class TemplateSystem extends Component {
  /** @type {import('../../js/presets.js').Preset[]} the library; replaced (never changed in place) on every edit */
  #presets = [];
  /** @type {string} the id of the preset being edited */
  #selectedId = '';
  /** @type {HTMLElement | null} the embed being edited: only it is shown, the others wait behind their tabs */
  #selectedEmbed = null;

  ComponentReady() {
    const dr = this.DataRef;
    dr.convertTimestampsBtn.addEventListener('click', () => this.Emit('convert-timestamps-request'));

    // Slots announce `insert-tag`: it goes into the text box that was last used (the message, unless an embed's was and is still there).
    let lastEditor = dr.editor;
    this.addEventListener('focusin', (e) => {
      const editor = e.target.closest?.('tag-editor');
      if (editor) lastEditor = editor;
    });
    document.addEventListener('insert-tag', (e) => {
      (lastEditor.isConnected ? lastEditor : dr.editor).insertAtCursor(`{${e.detail.tag}}`);
    });

    const emitChange = () => this.Emit('template-change');
    dr.editor.addEventListener('input', emitChange);
    dr.attachments.addEventListener('attachments-change', emitChange);
    for (const input of [dr.silentInput, dr.hidePreviewsInput, ...this.#pingInputs()]) input.addEventListener('change', emitChange);

    // What the embeds ask of their list.
    dr.addEmbedBtn.addEventListener('click', () => {
      this.#selectedEmbed = this.#addEmbed();
      this.#refreshEmbeds();
      emitChange();
      this.#selectedEmbed.FocusTitle();
    });
    dr.embedList.addEventListener('embed-change', () => {
      this.#refreshEmbeds(); // a new title or colour shows on its tab
      emitChange();
    });
    dr.embedList.addEventListener('embed-move', (e) => {
      const item = e.target;
      moveSibling(item, e.detail.delta);
      this.#refreshEmbeds();
      emitChange();
    });
    dr.embedList.addEventListener('embed-remove', (e) => {
      const items = this.#embedItems;
      const index = items.indexOf(e.target);
      e.target.remove();
      // The neighbour takes its place: the next one, or the one before when it was the last.
      this.#selectedEmbed = items[index + 1] ?? items[index - 1] ?? null;
      this.#refreshEmbeds();
      emitChange();
    });
    dr.embedTabs.addEventListener('click', (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (tab) this.SelectEmbed(Number(tab.dataset.index));
    });
    // Arrow keys move between tabs, as in any tab list.
    dr.embedTabs.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      const items = this.#embedItems;
      const next = (items.indexOf(this.#selectedEmbed) + step + items.length) % items.length;
      this.SelectEmbed(next);
      dr.embedTabs.children[next]?.focus();
      e.preventDefault();
    });
    this.#refreshEmbeds();
  }

  get selectedId() {
    return this.#selectedId;
  }

  get selectedPreset() {
    return this.getPreset(this.#selectedId);
  }

  // ---- editor state -------------------------------------------------------

  /** @returns {import('../../components/embed-item/main.js').default[]} the embeds, in list order */
  get #embedItems() {
    return /** @type {any[]} */ ([...this.DataRef.embedList.children]);
  }

  /** @returns {HTMLInputElement[]} the ping checkboxes; each names its kind in `data-kind` */
  #pingInputs() {
    return [...this.querySelectorAll('input[data-kind]')];
  }

  /** @returns {import('../../components/tag-editor/main.js').default[]} every text box: the message's, then each embed's */
  get #editors() {
    return [this.DataRef.editor, ...this.#embedItems.map(item => item.Editor)];
  }

  get state() {
    const dr = this.DataRef;
    const items = this.#embedItems;
    return {
      template: dr.editor.value,
      // The uploaded picture rides along with its embed; presets keep only the saved fields (see normalizePreset).
      embeds: items.map(item => ({ ...item.Data, file: item.File })),
      // Files under the message: in memory only, like the embeds' uploads.
      attachments: dr.attachments.Files,
      silent: dr.silentInput.checked,
      hidePreviews: dr.hidePreviewsInput.checked,
      pings: this.#pingInputs().filter(input => input.checked).map(input => input.dataset.kind),
    };
  }

  /** Adds an empty embed at the end of the list (no event: the caller announces the change). */
  #addEmbed() {
    const item = /** @type {any} */ (document.createElement('embed-item'));
    this.DataRef.embedList.append(item);
    item.Data = {};
    return item;
  }

  /**
   * Shows the embed at `index` (in list order) in the panel.
   * @param {number} index
   * @param {{ focus?: boolean }} [options] focus: also put the cursor in its title (opens the hover panel on wide screens)
   */
  SelectEmbed(index, { focus = false } = {}) {
    const item = this.#embedItems[index];
    if (!item) return;
    this.#selectedEmbed = item;
    this.#refreshEmbeds();
    if (focus) item.FocusTitle();
  }

  /**
   * After the list or an embed changed: one tab per embed (its colour and title), only the selected
   * embed shown, the move buttons at the ends turned off, the Add button and the panel itself.
   */
  #refreshEmbeds() {
    const dr = this.DataRef;
    const items = this.#embedItems;
    if (!items.includes(this.#selectedEmbed)) this.#selectedEmbed = items[0] ?? null;
    dr.embedTabs.replaceChildren(...items.map((item, i) => {
      const { title, color } = item.Data;
      const selected = item === this.#selectedEmbed;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.role = 'tab';
      tab.className = 'embed-tab';
      tab.dataset.index = String(i);
      tab.tabIndex = selected ? 0 : -1;
      tab.ariaSelected = String(selected);
      tab.title = title.trim() || `Embed ${i + 1}`;
      tab.style.setProperty('--tab-color', color);
      tab.append(Object.assign(document.createElement('span'), { className: 'truncate', textContent: tab.title }));
      return tab;
    }));
    items.forEach((item, i) => {
      item.hidden = item !== this.#selectedEmbed;
      item.SetPosition(i, items.length);
    });
    dr.addEmbedBtn.disabled = items.length >= MAX_EMBEDS;
    dr.embedPanel.hidden = !items.length;
  }

  /**
   * Loads a preset's content and the files that go with it.
   * @param {TemplateSystem['state']} state
   */
  applyData({ template, embeds, attachments, silent, hidePreviews, pings }) {
    const dr = this.DataRef;
    dr.editor.value = template;
    dr.silentInput.checked = silent;
    dr.hidePreviewsInput.checked = hidePreviews;
    for (const input of this.#pingInputs()) input.checked = pings.includes(input.dataset.kind);
    dr.attachments.Files = attachments;
    // Embeds already on the page are reused in order.
    const items = this.#embedItems;
    items.slice(embeds.length).forEach(item => item.remove());
    embeds.forEach((data, i) => {
      const item = items[i] ?? this.#addEmbed();
      item.Data = data;
      item.File = data.file;
    });
    this.#refreshEmbeds();
  }

  /**
   * Puts back an earlier `state` of the preset that is open, and shows what is different. Silent, like applyData.
   * @param {TemplateSystem['state']} state
   */
  restore(state) {
    const dr = this.DataRef;
    const now = this.state;
    const embed = state.embeds.findIndex((data, i) => !sameJSON(data, now.embeds[i]) || data.file !== now.embeds[i].file);
    this.applyData(state);
    if (embed >= 0) {
      this.SelectEmbed(embed);
      this.#selectedEmbed.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    if (state.template !== now.template) dr.editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  renameTag(oldLabel, newLabel) {
    for (const editor of this.#editors) {
      const text = renameSlotTag(editor.value, oldLabel, newLabel);
      if (text !== editor.value) editor.value = text; // setting it repaints the editor
    }
  }

  /**
   * Shows how full the embeds are: `counts` from embedCounts() of the payload that would be sent, and
   * `sources` from that payload (which embed each sent one is). Empty embeds are not sent, so they have no counts.
   * @param {ReturnType<typeof import('../../js/webhook.js').embedCounts>} counts
   * @param {number[]} [sources]
   */
  showEmbedCounts({ embeds, total }, sources = []) {
    const dr = this.DataRef;
    const items = this.#embedItems;
    items.forEach((item, i) => { item.Counts = embeds[sources.indexOf(i)] ?? null; });
    dr.embedTotal.hidden = !items.length;
    dr.embedTotal.textContent = `${items.length} / ${MAX_EMBEDS} | Total ${total} / ${LIMITS.embed}`;
    dr.embedTotal.classList.toggle('over', total > LIMITS.embed);
  }

  /** @param {string[]} warnings shown under the message editor, one per line (see messageWarnings) */
  showWarnings(warnings) {
    const list = this.DataRef.warnings;
    list.replaceChildren(...warnings.map(text => Object.assign(document.createElement('li'), { textContent: `⚠️ ${text}` })));
    list.hidden = !warnings.length;
  }

  /** @param {boolean} show whether to offer converting typed <t:...> timestamps (see hasRawTimestamps) */
  showConvertTimestamps(show) {
    this.DataRef.convertTimestampsBtn.hidden = !show;
  }

  /** The slot labels that count as known tags in the editors; call whenever the slots change. */
  setTagLabels(labels) {
    for (const editor of this.#editors) editor.Labels = labels;
  }

  // ---- preset library -----------------------------------------------------

  /** What main.js persists. Presets are never edited in place: any change replaces the list. */
  get persistable() {
    return {
      selectedPresetId: this.#selectedId,
      customPresets: this.#presets,
    };
  }

  getPreset(id) {
    return this.#presets.find(p => p.id === id);
  }

  /** Loads the library once at startup (an empty one gets a blank preset); returns the selected preset. */
  loadPresets(saved) {
    return this.#setLibrary(saved?.customPresets?.length ? saved.customPresets : [blankPreset()], saved?.selectedPresetId);
  }

  /**
   * Every change the preset picker shows goes through here: takes the new list, selects a preset (the first
   * one when there is none with that id) and announces both.
   * It does not load the preset into the editor: the caller does.
   * @param {import('../../js/presets.js').Preset[]} presets
   * @param {string} [selectedId] the one already selected, unless given
   * @returns {import('../../js/presets.js').Preset} the selected preset
   */
  #setLibrary(presets, selectedId = this.#selectedId) {
    this.#presets = presets;
    const preset = this.getPreset(selectedId) ?? presets[0];
    this.#selectedId = preset.id;
    this.Emit('library-change', { presets, selectedId: preset.id });
    return preset;
  }

  /**
   * Puts back an earlier list of presets and the one open then. What differs from the list there is now is stamped
   * as changed now, so it also wins in the other tabs.
   * @param {TemplateSystem['persistable']} library
   * @returns {import('../../js/presets.js').Preset} the open one, for the caller to load
   */
  restoreLibrary({ customPresets, selectedPresetId }) {
    const presets = customPresets.map((preset) => {
      const now = this.getPreset(preset.id);
      return now && samePreset(now, preset) ? now : { ...preset, updatedAt: Date.now() };
    });
    return this.#setLibrary(presets, selectedPresetId);
  }

  /** Selects a preset and returns it, for the caller to load. */
  selectPreset(id) {
    return this.#setLibrary(this.#presets, id);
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

  /** Adds a preset built from `data` (an example, another preset, nothing = blank) and selects it. */
  createPreset(name, data = {}) {
    const preset = makePreset(this.#uniqueName(name), data);
    return this.#setLibrary([...this.#presets, preset], preset.id);
  }

  renamePreset(id, name) {
    this.#setLibrary(this.#withChanges(id, { name: this.#uniqueName(name, id) }));
    return this.getPreset(id);
  }

  /**
   * Deletes a preset (a blank one stands in if the library would be empty).
   * Returns the preset to show next: the open one, unless that was deleted.
   */
  deletePreset(id) {
    const rest = this.#presets.filter(p => p.id !== id);
    return this.#setLibrary(rest.length ? rest : [blankPreset()]);
  }

  /**
   * Upserts presets by name: a preset with the same name (case-insensitive) is
   * updated in place (unless it is the same already), anything else is added as new (ids re-issued on collision).
   * Returns the merged list for the caller to set, how many were added and updated, and the last one.
   */
  #merge(list) {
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

    return { presets: custom, added, updated, last };
  }

  /** Merges a backup file's presets; returns { added, updated }. */
  importPresets(list) {
    const { presets, added, updated } = this.#merge(list);
    this.#setLibrary(presets);
    return { added, updated };
  }

  /** Merges a single preset (e.g. from an edit link) and selects it; returns { preset, added, updated }. */
  upsertPreset(item) {
    const { presets, last, ...counts } = this.#merge([item]);
    return { preset: this.#setLibrary(presets, last.id), ...counts };
  }

  /** @returns {import('../../js/presets.js').Preset[]} every preset, for a backup */
  get Presets() {
    return this.#presets;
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

    if (changes.size) {
      if (!merged.length) {
        merged.push(blankPreset());
        needsWrite = true;
      }
      this.#setLibrary(merged);
    }
    const selectionChanged = this.#selectedId !== selectedId;
    return { needsWrite, selectionChanged, conflict: selectionChanged ? null : conflict, changes };
  }

  /** Takes the other tab's version of a preset (the conflict answer "load theirs"); returns it. */
  adoptRemote(theirs) {
    return this.#setLibrary(this.#presets.map(p => (p.id === theirs.id ? theirs : p)), theirs.id);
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
