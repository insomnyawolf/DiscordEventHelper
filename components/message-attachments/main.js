import Component from '../component.js';
import { MAX_FILES, UPLOAD_LIMIT } from '../../js/webhook.js';
import { showToast } from '../../js/ui.js';

/**
 * @param {number} bytes
 * @returns {string} e.g. "1.2 MB" or "340 KB"
 */
function formatSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Files sent under the message, as normal Discord attachments (pictures show, other files as a download), each
 * optionally as a spoiler. Kept in memory only, like the embeds' uploads. Announces `attachments-change`.
 */
export default class MessageAttachments extends Component {
  /** @type {{ file: File, spoiler: boolean }[]} */
  #items = [];

  /** @returns {{ file: File, spoiler: boolean }[]} the attached files, in order */
  get Files() {
    return this.#items.map(item => ({ ...item }));
  }

  ComponentReady() {
    const dr = this.DataRef;
    dr.addBtn.addEventListener('click', () => dr.fileInput.click());
    dr.fileInput.addEventListener('change', () => {
      for (const file of dr.fileInput.files ?? []) {
        if (this.#items.length >= MAX_FILES) {
          showToast(`Discord takes up to ${MAX_FILES} files per message.`, true);
          break;
        }
        if (file.size > UPLOAD_LIMIT) {
          showToast(`"${file.name}" is too big: webhooks take up to ${UPLOAD_LIMIT / 1024 / 1024} MB per file.`, true);
          continue;
        }
        this.#items.push({ file, spoiler: false });
      }
      dr.fileInput.value = ''; // picking the same file again still counts as a change
      this.#changed();
    });
  }

  // Redraws the list and tells the editor.
  #changed() {
    const dr = this.DataRef;
    dr.list.replaceChildren(...this.#items.map(item => {
      const row = /** @type {HTMLElement} */ (dr.row.content.firstElementChild.cloneNode(true));
      row.querySelector('.attach-name').textContent = item.file.name;
      row.querySelector('.attach-name').title = item.file.name;
      row.querySelector('.attach-size').textContent = formatSize(item.file.size);
      const spoiler = row.querySelector('input');
      spoiler.checked = item.spoiler;
      spoiler.addEventListener('change', () => {
        item.spoiler = spoiler.checked;
        this.Emit('attachments-change');
      });
      row.querySelector('button').addEventListener('click', () => {
        this.#items.splice(this.#items.indexOf(item), 1);
        this.#changed();
      });
      return row;
    }));
    dr.note.hidden = !this.#items.length;
    this.Emit('attachments-change');
  }
}
