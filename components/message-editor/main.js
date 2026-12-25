import Component from '../component.js';
import { MAX_EMBEDS } from '../../js/presets.js';
import { moveSibling } from '../../js/util.js';
import { renameSlotTag } from '../../js/tags.js';
import { LIMITS, embedCounts, messageWarnings } from '../../js/webhook.js';
import { sameJSON } from '../../js/storage.js';

/** Edits the message of the open preset: its text, files, options and embeds. Announces `template-change`. */
export default class MessageEditor extends Component {
  /** @type {HTMLElement | null} the embed being edited: only it is shown, the others wait behind their tabs */
  #selectedEmbed = null;
  /** @type {import('../tag-editor/main.js').default} the text box that was last used: tags are inserted there */
  #lastEditor;

  ComponentReady() {
    const dr = this.DataRef;
    dr.convertTimestampsBtn.addEventListener('click', () => this.Emit('convert-timestamps-request'));

    this.#lastEditor = dr.editor;
    this.addEventListener('focusin', (e) => {
      const editor = e.target.closest?.('tag-editor');
      if (editor) this.#lastEditor = editor;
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
   * @param {MessageEditor['state']} state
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
   * @param {MessageEditor['state']} state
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

  /** Writes a slot's {tag} into the text box that was last used (the message, unless an embed's was and is still there). */
  insertTag(tag) {
    (this.#lastEditor.isConnected ? this.#lastEditor : this.DataRef.editor).insertAtCursor(`{${tag}}`);
  }

  renameTag(oldLabel, newLabel) {
    for (const editor of this.#editors) {
      const text = renameSlotTag(editor.value, oldLabel, newLabel);
      if (text !== editor.value) editor.value = text; // setting it repaints the editor
    }
  }

  /**
   * Shows how full the embeds are, and under the message what there is to know before sending it.
   * @param {ReturnType<typeof import('../../js/webhook.js').buildWebhookPayload>} payload what would be sent. Empty embeds are not, so they have no counts
   */
  showLimits(payload) {
    const dr = this.DataRef;
    const items = this.#embedItems;
    const { embeds, total } = embedCounts(payload);
    items.forEach((item, i) => { item.Counts = embeds[payload.sources?.indexOf(i)] ?? null; });
    dr.embedTotal.hidden = !items.length;
    dr.embedTotal.textContent = `${items.length} / ${MAX_EMBEDS} | Total ${total} / ${LIMITS.embed}`;
    dr.embedTotal.classList.toggle('over', total > LIMITS.embed);

    const warnings = messageWarnings(payload);
    dr.warnings.replaceChildren(...warnings.map(text => Object.assign(document.createElement('li'), { textContent: `⚠️ ${text}` })));
    dr.warnings.hidden = !warnings.length;
  }

  /** @param {boolean} show whether to offer converting typed <t:...> timestamps (see hasRawTimestamps) */
  showConvertTimestamps(show) {
    this.DataRef.convertTimestampsBtn.hidden = !show;
  }

  /** The slot labels that count as known tags in the editors; call whenever the slots change. */
  setTagLabels(labels) {
    for (const editor of this.#editors) editor.Labels = labels;
  }
}
