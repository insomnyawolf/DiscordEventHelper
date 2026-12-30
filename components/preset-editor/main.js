import Component from '../component.js';
import { convertRawTimestamps, hasRawTimestamps } from '../../js/timestamps.js';

/**
 * Edits the content of the open preset: its timestamp slots and its message, a column each. To the rest of the page it
 * is one editor, and what one column needs of the other goes through here.
 * - `preset-change`: the user edited something, in either.
 * - `undo-offer` with `{ message }`: something big was just done (and announced) that is worth a quick way back.
 */
export default class PresetEditor extends Component {
  ComponentReady() {
    const { slots, message } = this.DataRef;
    for (const type of ['slots-change', 'template-change']) {
      this.addEventListener(type, () => this.#changed());
    }

    // What the slots ask of the message. A rename announces no change: the slot's `slots-change` comes right after.
    slots.addEventListener('slot-label-change', (event) => {
      const { oldLabel, newLabel } = event.detail;
      message.renameTag(oldLabel, newLabel);
    });
    slots.addEventListener('insert-tag', (event) => message.insertTag(event.detail.tag));
    message.addEventListener('convert-timestamps-request', () => this.#convertTimestamps());

    // Already removed by the list it was in.
    slots.addEventListener('slot-remove', event => this.#offerUndo(`Removed "${event.target.Label}"`));
    message.addEventListener('embed-remove', (event) => {
      if (!event.target.HasContent) return;
      const title = event.target.Data.title.trim() || 'Untitled';
      this.#offerUndo(`Removed the embed "${title}"`);
    });
  }

  /** Everything being edited: a preset's content (see PresetContent), with the files too. */
  get state() {
    const { slots, message } = this.DataRef;
    return { ...message.state, ...slots.state };
  }

  /**
   * Loads a preset's content and the files that go with it. Silent: no `preset-change`.
   * @param {PresetEditor['state']} state
   */
  applyData(state) {
    const { slots, message } = this.DataRef;
    message.applyData(state);
    slots.applyData(state);
    this.#refreshMessage();
  }

  /**
   * Puts back an earlier `state` of the preset that is open, and shows what is different. Silent, like applyData.
   * @param {PresetEditor['state']} state
   */
  restore(state) {
    const { slots, message } = this.DataRef;
    message.restore(state);
    slots.restore(state);
    this.#refreshMessage();
  }

  /**
   * @param {ReturnType<typeof import('../../js/webhook.js').buildWebhookPayload>} payload what would be sent, for the
   *   message to show its limits and warnings
   */
  showLimits(payload) {
    this.DataRef.message.showLimits(payload);
  }

  /**
   * Opens an embed to edit it.
   * @param {number} index in list order
   */
  editEmbed(index) {
    this.DataRef.message.SelectEmbed(index, { focus: true });
  }

  #changed() {
    this.#refreshMessage();
    this.Emit('preset-change');
  }

  /** The message colours the {tags} that name a slot, and offers to convert the timestamps typed by hand. */
  #refreshMessage() {
    const { message } = this.DataRef;
    const { state } = this;
    message.setTagLabels(state.slots.map(slot => slot.label));
    message.showConvertTimestamps(hasRawTimestamps(state));
  }

  /** Typed <t:...> timestamps become slots and {tags}. */
  #convertTimestamps() {
    const { state } = this;
    const { converted, ...changes } = convertRawTimestamps(state);
    if (!converted) return;
    this.applyData({ ...state, ...changes });
    this.Emit('preset-change');
    this.#offerUndo(`Converted ${converted} timestamp(s) into slots.`);
  }

  #offerUndo(message) {
    this.Emit('undo-offer', { message });
  }
}
