import Component from '../component.js';
import { confirmAction } from '../../js/confirm.js';
import { DEFAULT_COLOR } from '../../js/defaults.js';
import { LIMITS, UPLOAD_LIMIT, UPLOAD_LIMIT_TEXT } from '../../js/webhook.js';
import { showToast, pickFiles } from '../../js/ui.js';
import { hasMention } from '../../js/tags.js';

// One embed of the message: title (and its link), colour, text, and a picture from a link or an upload.
// Announces `embed-change` on every edit, and `embed-move` / `embed-remove` for its list to handle.
export default class EmbedItem extends Component {
  /** @type {File | null} a picture picked for this embed: kept in memory only, never saved, shared or linked */
  #file = null;

  /** @returns {import('../../js/presets.js').EmbedData} what is saved of this embed */
  get Data() {
    const dr = this.DataRef;
    return {
      title: dr.titleInput.value,
      url: dr.urlInput.value.trim(),
      color: dr.colorInput.value,
      description: dr.editor.value,
      image: dr.imageInput.value.trim(),
    };
  }
  set Data({ title, url, color, description, image }) {
    const dr = this.DataRef;
    dr.titleInput.value = title || '';
    dr.urlInput.value = url || '';
    dr.colorInput.value = color || DEFAULT_COLOR;
    dr.colorHex.textContent = dr.colorInput.value.toUpperCase();
    dr.editor.value = description || '';
    dr.imageInput.value = image || '';
    this.#showMentionNote();
  }

  // Warns, only while the text has one, that mentions in an embed ping no one.
  #showMentionNote() {
    this.DataRef.mentionNote.hidden = !hasMention(this.DataRef.editor.value);
  }

  /** The uploaded picture (null: none); it wins over the image link while it is set. */
  get File() { return this.#file; }
  set File(file) {
    const dr = this.DataRef;
    this.#file = file;
    dr.fileName.textContent = file ? file.name : '';
    dr.fileName.hidden = !file;
    dr.fileClear.hidden = !file;
    dr.fileNote.hidden = !file;
    dr.fileBtn.textContent = file ? '📎 Change' : '📎 Upload picture';
    dr.imageInput.disabled = Boolean(file);
  }

  /** The text box, so tags can be inserted, renamed and highlighted in it. */
  get Editor() { return this.DataRef.editor; }

  /** Puts the cursor in the title. */
  FocusTitle() { this.DataRef.titleInput.focus(); }

  /** Where it is among the `count` embeds: the move buttons are off at the ends. */
  SetPosition(index, count) {
    this.DataRef.moveUpBtn.disabled = index === 0;
    this.DataRef.moveDownBtn.disabled = index === count - 1;
  }

  /** True when there is something in it worth asking about before removing it. */
  get HasContent() {
    const { title, url, description, image } = this.Data;
    return Boolean(title.trim() || url || description.trim() || image || this.#file);
  }

  /** Shows how full this embed is (from embedCounts() of the payload that would be sent); null when it is empty and not sent. */
  set Counts(counts) {
    const { counts: el } = this.DataRef;
    const { title = 0, description = 0 } = counts ?? {};
    el.textContent = counts ? `Title ${title} / ${LIMITS.title} | Text ${description} / ${LIMITS.description}` : 'Empty: not sent';
    el.classList.toggle('over', title > LIMITS.title || description > LIMITS.description);
  }

  ComponentReady() {
    const dr = this.DataRef;
    const changed = () => this.Emit('embed-change');
    for (const input of [dr.titleInput, dr.urlInput, dr.editor, dr.imageInput]) input.addEventListener('input', changed);
    dr.editor.addEventListener('input', () => this.#showMentionNote());
    dr.colorInput.addEventListener('input', () => {
      dr.colorHex.textContent = dr.colorInput.value.toUpperCase();
      changed();
    });

    dr.fileBtn.addEventListener('click', async () => {
      const [file] = await pickFiles('image/png,image/jpeg,image/gif,image/webp');
      if (!file) return;
      if (!file.type.startsWith('image/')) return showToast('That file is not a picture.', true);
      if (file.size > UPLOAD_LIMIT) return showToast(`The picture is too big: webhooks take up to ${UPLOAD_LIMIT_TEXT}.`, true);
      this.File = file;
      changed();
    });
    dr.fileClear.addEventListener('click', () => {
      this.File = null;
      changed();
    });

    dr.moveUpBtn.addEventListener('click', () => this.Emit('embed-move', { delta: -1 }));
    dr.moveDownBtn.addEventListener('click', () => this.Emit('embed-move', { delta: 1 }));
    dr.removeBtn.addEventListener('click', async () => {
      const title = dr.titleInput.value.trim();
      if (this.HasContent && !await confirmAction('Remove Embed', `Remove ${title ? `the embed "${title}"` : 'this embed'} and everything in it?`)) return;
      this.Emit('embed-remove');
    });
  }
}
