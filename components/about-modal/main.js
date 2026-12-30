import Modal from '../modal.js';
import { renderDiscordMarkdown } from '../../js/discord-markdown.js';

const README_URL = new URL('../../README.md', import.meta.url);

/** The page's README in a dialog, drawn the way the preview draws Discord messages. Fetched on first open. */
export default class AboutModal extends Modal {
  /** @type {boolean} whether the README is already in the body */
  #isLoaded = false;

  ComponentReady() {
    super.ComponentReady();
    this.DataRef.closeBtn.addEventListener('click', () => this.close(null));
  }

  /** @returns {Promise<void>} once the dialog is closed */
  async open() {
    if (!this.#isLoaded) await this.#load();
    await this.ask(() => { this.DataRef.body.scrollTop = 0; });
  }

  async #load() {
    const { body } = this.DataRef;
    try {
      const response = await fetch(README_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      body.innerHTML = renderDiscordMarkdown(await response.text()).html;
      this.#isLoaded = true;
    } catch (error) {
      console.error(`Could not load ${README_URL}:`, error);
      body.textContent = 'The README could not be loaded. It is on GitHub too (Help > GitHub).';
    }
  }
}
