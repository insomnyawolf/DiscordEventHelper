import Modal from '../modal.js';
import { renderDiscordMarkdown } from '../../js/discord-markdown.js';

const README_URL = new URL('../../README.md', import.meta.url);

/** The page's README in a dialog, drawn the way the preview draws Discord messages. Fetched on first open. */
export default class AboutModal extends Modal {
  /** @type {boolean} whether the README is already in the body */
  #loaded = false;

  ComponentReady() {
    super.ComponentReady();
    this.DataRef.closeBtn.addEventListener('click', () => this.close(null));
  }

  /** @returns {Promise<void>} once the dialog is closed */
  async open() {
    if (!this.#loaded) {
      const { body } = this.DataRef;
      try {
        const res = await fetch(README_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        body.innerHTML = renderDiscordMarkdown(await res.text()).html;
        this.#loaded = true;
      } catch {
        body.textContent = 'The README could not be loaded. It is on GitHub too (Help > GitHub).';
      }
    }
    await this.ask(() => { this.DataRef.body.scrollTop = 0; });
  }
}
