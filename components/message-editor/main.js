import Component from '../component.js';
import { MAX_EMBEDS } from '../../js/presets.js';
import { moveSibling } from '../../js/util.js';
import { renameSlotTag } from '../../js/tags.js';
import { LIMITS, embedCounts, messageWarnings } from '../../js/webhook.js';
import { sameJSON } from '../../js/storage.js';

/** Brings something into view only as far as needed. */
const GENTLE_SCROLL = { block: 'nearest', behavior: 'smooth' };

/**
 * The tab of an embed: its title, with its colour.
 * @param {import('../embed-item/main.js').default} item
 * @param {number} index
 * @param {boolean} isSelected
 * @returns {HTMLButtonElement}
 */
function embedTab(item, index, isSelected) {
  const { title, color } = item.Data;
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.role = 'tab';
  tab.className = 'embed-tab';
  tab.dataset.index = String(index);
  tab.tabIndex = isSelected ? 0 : -1;
  tab.ariaSelected = String(isSelected);
  tab.title = title.trim() || `Embed ${index + 1}`;
  tab.style.setProperty('--tab-color', color);

  const label = document.createElement('span');
  label.className = 'truncate';
  label.textContent = tab.title;
  tab.append(label);
  return tab;
}

/** Edits the message of the open preset: its text, files, options and embeds. Announces `template-change`. */
export default class MessageEditor extends Component {
  /** @type {HTMLElement | null} the embed being edited: only it is shown, the others wait behind their tabs */
  #selectedEmbed = null;
  /** @type {import('../tag-editor/main.js').default} the text box that was last used: tags are inserted there */
  #lastEditor;

  ComponentReady() {
    const refs = this.DataRef;
    refs.convertTimestampsBtn.addEventListener('click', () => this.Emit('convert-timestamps-request'));

    this.#lastEditor = refs.editor;
    this.addEventListener('focusin', (event) => {
      const editor = event.target.closest?.('tag-editor');
      if (editor) this.#lastEditor = editor;
    });

    refs.editor.addEventListener('input', () => this.#changed());
    refs.attachments.addEventListener('attachments-change', () => this.#changed());
    for (const input of [refs.silentInput, refs.hidePreviewsInput, ...this.#pingInputs()]) {
      input.addEventListener('change', () => this.#changed());
    }

    this.#setupEmbedList();
    this.#setupEmbedTabs();
    this.#refreshEmbeds();
  }

  #changed() {
    this.Emit('template-change');
  }

  /** What the embeds ask of the list they are in. */
  #setupEmbedList() {
    const { addEmbedBtn, embedList } = this.DataRef;
    addEmbedBtn.addEventListener('click', () => {
      this.#selectedEmbed = this.#addEmbed();
      this.#embedsChanged();
      this.#selectedEmbed.FocusTitle();
    });
    embedList.addEventListener('embed-change', () => this.#embedsChanged()); // a new title or colour shows on its tab
    embedList.addEventListener('embed-move', (event) => {
      moveSibling(event.target, event.detail.delta);
      this.#embedsChanged();
    });
    embedList.addEventListener('embed-remove', (event) => {
      const items = this.#embedItems;
      const index = items.indexOf(event.target);
      event.target.remove();
      // The neighbour takes its place: the next one, or the one before when it was the last.
      this.#selectedEmbed = items[index + 1] ?? items[index - 1] ?? null;
      this.#embedsChanged();
    });
  }

  #setupEmbedTabs() {
    const { embedTabs } = this.DataRef;
    embedTabs.addEventListener('click', (event) => {
      const tab = event.target.closest('[role="tab"]');
      if (tab) this.SelectEmbed(Number(tab.dataset.index));
    });
    // Arrow keys move between tabs, as in any tab list.
    embedTabs.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      const items = this.#embedItems;
      const selectedIndex = items.indexOf(this.#selectedEmbed);
      const nextIndex = (selectedIndex + step + items.length) % items.length;
      this.SelectEmbed(nextIndex);
      embedTabs.children[nextIndex]?.focus();
      event.preventDefault();
    });
  }

  #embedsChanged() {
    this.#refreshEmbeds();
    this.#changed();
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
    const refs = this.DataRef;
    const items = this.#embedItems;
    const checkedPings = this.#pingInputs().filter(input => input.checked);
    return {
      template: refs.editor.value,
      // The uploaded picture rides along with its embed; presets keep only the saved fields (see normalizePreset).
      embeds: items.map(item => ({ ...item.Data, file: item.File })),
      // Files under the message: in memory only, like the embeds' uploads.
      attachments: refs.attachments.Files,
      silent: refs.silentInput.checked,
      hidePreviews: refs.hidePreviewsInput.checked,
      pings: checkedPings.map(input => input.dataset.kind),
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
    const refs = this.DataRef;
    const items = this.#embedItems;
    if (!items.includes(this.#selectedEmbed)) this.#selectedEmbed = items[0] ?? null;
    refs.embedTabs.replaceChildren(...items.map((item, index) => embedTab(item, index, item === this.#selectedEmbed)));
    items.forEach((item, index) => {
      item.hidden = item !== this.#selectedEmbed;
      item.SetPosition(index, items.length);
    });
    refs.addEmbedBtn.disabled = items.length >= MAX_EMBEDS;
    refs.embedPanel.hidden = !items.length;
  }

  /**
   * Loads a preset's content and the files that go with it.
   * @param {MessageEditor['state']} state
   */
  applyData({ template, embeds, attachments, silent, hidePreviews, pings }) {
    const refs = this.DataRef;
    refs.editor.value = template;
    refs.silentInput.checked = silent;
    refs.hidePreviewsInput.checked = hidePreviews;
    for (const input of this.#pingInputs()) {
      input.checked = pings.includes(input.dataset.kind);
    }
    refs.attachments.Files = attachments;
    // Embeds already on the page are reused in order.
    const items = this.#embedItems;
    items.slice(embeds.length).forEach(item => item.remove());
    embeds.forEach((data, index) => {
      const item = items[index] ?? this.#addEmbed();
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
    const refs = this.DataRef;
    const current = this.state;
    const changedIndex = state.embeds.findIndex((data, index) => {
      const currentData = current.embeds[index];
      return !sameJSON(data, currentData) || data.file !== currentData.file;
    });
    this.applyData(state);
    if (changedIndex >= 0) {
      this.SelectEmbed(changedIndex);
      this.#selectedEmbed.scrollIntoView(GENTLE_SCROLL);
    }
    if (state.template !== current.template) refs.editor.scrollIntoView(GENTLE_SCROLL);
  }

  /**
   * Writes a slot's {tag} into the text box that was last used (the message, unless an embed's was and is still
   * there).
   */
  insertTag(tag) {
    const editor = this.#lastEditor.isConnected ? this.#lastEditor : this.DataRef.editor;
    editor.insertAtCursor(`{${tag}}`);
  }

  renameTag(oldLabel, newLabel) {
    for (const editor of this.#editors) {
      const text = renameSlotTag(editor.value, oldLabel, newLabel);
      if (text !== editor.value) editor.value = text; // setting it repaints the editor
    }
  }

  /**
   * Shows how full the embeds are, and under the message what there is to know before sending it.
   * @param {ReturnType<typeof import('../../js/webhook.js').buildWebhookPayload>} payload what would be sent. Empty
   *   embeds are not, so they have no counts
   */
  showLimits(payload) {
    const refs = this.DataRef;
    const items = this.#embedItems;
    const { embeds, total } = embedCounts(payload);
    items.forEach((item, index) => {
      const sentIndex = payload.sources?.indexOf(index);
      item.Counts = embeds[sentIndex] ?? null;
    });
    refs.embedTotal.hidden = !items.length;
    refs.embedTotal.textContent = `${items.length} / ${MAX_EMBEDS} | Total ${total} / ${LIMITS.embed}`;
    refs.embedTotal.classList.toggle('over', total > LIMITS.embed);

    const warnings = messageWarnings(payload);
    refs.warnings.replaceChildren(...warnings.map((text) => {
      const line = document.createElement('li');
      line.textContent = `⚠️ ${text}`;
      return line;
    }));
    refs.warnings.hidden = !warnings.length;
  }

  /** @param {boolean} canConvert whether to offer converting typed <t:...> timestamps (see hasRawTimestamps) */
  showConvertTimestamps(canConvert) {
    this.DataRef.convertTimestampsBtn.hidden = !canConvert;
  }

  /** The slot labels that count as known tags in the editors; call whenever the slots change. */
  setTagLabels(labels) {
    for (const editor of this.#editors) editor.Labels = labels;
  }
}
