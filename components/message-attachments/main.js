import Component from '../component.js';
import { MAX_FILES, UPLOAD_LIMIT, UPLOAD_LIMIT_TEXT, formatSize } from '../../js/webhook.js';
import { showToast, pickFiles } from '../../js/ui.js';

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
  /** Silent, unlike the user's own changes. */
  set Files(items) {
    this.#items = items.map(item => ({ ...item }));
    this.#draw();
  }

  ComponentReady() {
    this.DataRef.addBtn.addEventListener('click', async () => {
      const files = await pickFiles('', true);
      if (files.length) this.#add(files);
    });
  }

  /** Adds the files that fit, and says why another one doesn't. */
  #add(files) {
    for (const file of files) {
      if (this.#items.length >= MAX_FILES) {
        showToast(`Discord takes up to ${MAX_FILES} files per message.`, true);
        break;
      }
      if (file.size > UPLOAD_LIMIT) {
        showToast(`"${file.name}" is too big: webhooks take up to ${UPLOAD_LIMIT_TEXT} per file.`, true);
        continue;
      }
      this.#items.push({ file, spoiler: false });
    }
    this.#changed();
  }

  #changed() {
    this.#draw();
    this.Emit('attachments-change');
  }

  #draw() {
    const { list, note } = this.DataRef;
    const rows = this.#items.map(item => this.#itemRow(item));
    list.replaceChildren(...rows);
    note.hidden = !this.#items.length;
  }

  /**
   * One attached file's line: its name and size, whether it is a spoiler, and a button to remove it.
   * @param {{ file: File, spoiler: boolean }} item
   * @returns {HTMLElement}
   */
  #itemRow(item) {
    const { name, size } = item.file;
    const row = /** @type {HTMLElement} */ (this.DataRef.row.content.firstElementChild.cloneNode(true));
    const nameElement = row.querySelector('.attach-name');
    nameElement.textContent = name;
    nameElement.title = name;
    row.querySelector('.attach-size').textContent = formatSize(size);

    const spoilerInput = row.querySelector('input');
    spoilerInput.checked = item.spoiler;
    spoilerInput.addEventListener('change', () => {
      item.spoiler = spoilerInput.checked;
      this.Emit('attachments-change');
    });
    row.querySelector('button').addEventListener('click', () => {
      this.#items.splice(this.#items.indexOf(item), 1);
      this.#changed();
    });
    return row;
  }
}
