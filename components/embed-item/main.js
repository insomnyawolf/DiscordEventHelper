import Component from '../component.js';
import { DEFAULT_COLOR } from '../../js/defaults.js';
import { LIMITS, UPLOAD_LIMIT, UPLOAD_LIMIT_TEXT } from '../../js/webhook.js';
import { showToast, pickFiles } from '../../js/ui.js';
import { hasMention } from '../../js/tags.js';

/**
 * @param {File} file
 * @returns {string} why it can't be an embed's picture; '' when it can
 */
function pictureProblem(file) {
  if (!file.type.startsWith('image/')) return `"${file.name}" is not a picture.`;
  if (file.size > UPLOAD_LIMIT) return `"${file.name}" is too big: webhooks take up to ${UPLOAD_LIMIT_TEXT}.`;
  return '';
}

// One embed of the message: title (and its link), colour, text, and a picture from a link or an upload.
// Announces `embed-change` on every edit, and `embed-move` / `embed-remove` for its list to handle.
export default class EmbedItem extends Component {
  /** @type {File | null} a picture picked for this embed: kept in memory only, never saved, shared or linked */
  #file = null;

  /** @returns {import('../../js/presets.js').EmbedData} what is saved of this embed */
  get Data() {
    const refs = this.DataRef;
    return {
      title: refs.titleInput.value,
      url: refs.urlInput.value.trim(),
      color: refs.colorInput.value,
      description: refs.editor.value,
      image: refs.imageInput.value.trim(),
    };
  }
  set Data({ title, url, color, description, image }) {
    const refs = this.DataRef;
    refs.titleInput.value = title || '';
    refs.urlInput.value = url || '';
    refs.colorInput.value = color || DEFAULT_COLOR;
    refs.colorHex.textContent = refs.colorInput.value.toUpperCase();
    refs.editor.value = description || '';
    refs.imageInput.value = image || '';
    this.#showMentionNote();
  }

  // Warns, only while the text has one, that mentions in an embed ping no one.
  #showMentionNote() {
    this.DataRef.mentionNote.hidden = !hasMention(this.DataRef.editor.value);
  }

  /** The uploaded picture (null: none); it wins over the image link while it is set. */
  get File() { return this.#file; }
  set File(file) {
    const refs = this.DataRef;
    this.#file = file;
    refs.fileName.textContent = file ? file.name : '';
    refs.fileName.hidden = !file;
    refs.fileClear.hidden = !file;
    refs.fileNote.hidden = !file;
    refs.fileBtn.textContent = file ? '📎 Change' : '📎 Upload picture';
    refs.imageInput.disabled = Boolean(file);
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

  /** True when there is something in it to miss after removing it. */
  get HasContent() {
    const { title, url, description, image } = this.Data;
    return Boolean(title.trim() || url || description.trim() || image || this.#file);
  }

  /**
   * Shows how full this embed is (from embedCounts() of the payload that would be sent); null when it is empty and not
   * sent.
   */
  set Counts(counts) {
    const { counts: note } = this.DataRef;
    const { title = 0, description = 0 } = counts ?? {};
    const isOver = title > LIMITS.title || description > LIMITS.description;
    note.textContent = counts
      ? `Title ${title} / ${LIMITS.title} | Text ${description} / ${LIMITS.description}`
      : 'Empty: not sent';
    note.classList.toggle('over', isOver);
  }

  ComponentReady() {
    const refs = this.DataRef;
    const changed = () => this.Emit('embed-change');
    for (const input of [refs.titleInput, refs.urlInput, refs.editor, refs.imageInput]) {
      input.addEventListener('input', changed);
    }
    refs.editor.addEventListener('input', () => this.#showMentionNote());
    refs.colorInput.addEventListener('input', () => {
      refs.colorHex.textContent = refs.colorInput.value.toUpperCase();
      changed();
    });

    refs.fileBtn.addEventListener('click', async () => {
      const [file] = await pickFiles('image/png,image/jpeg,image/gif,image/webp');
      if (!file) return;
      const problem = pictureProblem(file);
      if (problem) {
        showToast(problem, true);
        return;
      }
      this.File = file;
      changed();
    });
    refs.fileClear.addEventListener('click', () => {
      this.File = null;
      changed();
    });

    refs.moveUpBtn.addEventListener('click', () => this.Emit('embed-move', { delta: -1 }));
    refs.moveDownBtn.addEventListener('click', () => this.Emit('embed-move', { delta: 1 }));
    refs.removeBtn.addEventListener('click', () => this.Emit('embed-remove'));
  }
}
