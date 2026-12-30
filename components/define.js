import Component from './component.js';

const root = new URL('./', import.meta.url);   // components/

// --- Hide each tag until defined ------------------------------------------
const pending = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, pending];

/**
 * Keeps a tag invisible until its class is defined, so it never flashes unstyled.
 * @param {string} name the tag name
 * @returns {() => void} shows the tag again
 */
function hideUntilDefined(name) {
  const selector = `${name}:not(:defined)`;
  pending.insertRule(`${selector} { visibility: hidden; }`);
  return () => {
    const index = [...pending.cssRules].findIndex(rule => rule.selectorText === selector);
    if (index !== -1) pending.deleteRule(index);
  };
}

// --- Helpers --------------------------------------------------------------
/**
 * A file's text, or null when it cannot be fetched (an optional file that is missing).
 * @param {URL} url
 * @returns {Promise<string | null>}
 */
async function text(url) {
  const response = await fetch(url);
  return response.ok ? response.text() : null;
}

/**
 * Whether a file is there, without downloading it.
 * @param {URL} url
 * @returns {Promise<boolean>}
 */
async function exists(url) {
  const response = await fetch(url, { method: 'HEAD' });
  return response.ok;
}

/**
 * Optional main.css -> added to the page (global, so prefix selectors with the tag).
 * @param {URL} url
 * @returns {Promise<void>}
 */
async function loadStyle(url) {
  const css = await text(url);
  if (css === null) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/**
 * Optional main.js -> its exported class, or a plain element. A main.js that exists but fails to load rejects.
 * @param {URL} url
 * @returns {Promise<CustomElementConstructor>} the class, or HTMLElement when there is no main.js
 */
async function loadClass(url) {
  try {
    const module = await import(url.href);
    const Base = module.default ?? Object.values(module).find(value => typeof value === 'function');
    if (!Base) throw new Error('main.js must export a class');
    return Base;
  } catch (error) {
    if (await exists(url)) throw error;   // real bug in main.js -> report it
    return HTMLElement;                 // no main.js -> plain component
  }
}

// --- Define components from their folders --------------------------------
/**
 * Fetches every component's files in parallel, then registers them in the order given: a component that uses
 * another one while it sets itself up goes after it.
 * Resolves once all have been tried; one that fails says why in the console and stays undefined.
 * @param {string[]} names folder names under components/
 * @returns {Promise<void>}
 */
export async function load(names) {
  const jobs = await Promise.all(names.map(prepare));
  jobs.forEach(register);
}

/**
 * @typedef {object} ComponentJob a component ready to register
 * @property {string} name
 * @property {typeof Component} Class
 * @property {HTMLTemplateElement} template
 * @property {() => void} unhide
 */

const TAG_NAME = /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/;

/**
 * Fetches one component's files and checks them. A failure is reported in the console.
 * @param {string} name the folder (and tag) name
 * @returns {Promise<ComponentJob | null>} null when it failed
 */
async function prepare(name) {
  const unhide = hideUntilDefined(name);
  try {
    if (!TAG_NAME.test(name)) {
      throw new Error(`"${name}" is not a valid tag name: use lowercase kebab-case`);
    }
    const folder = new URL(`${name}/`, root);

    const [html, Base] = await Promise.all([
      text(new URL('main.html', folder)),
      loadClass(new URL('main.js', folder)),
      loadStyle(new URL('main.css', folder)),
    ]);

    if (html === null) throw new Error('missing main.html');

    const template = document.createElement('template');
    template.innerHTML = html;

    // No main.js -> use a fresh subclass so each component gets its own static template
    const Class = Base === HTMLElement ? class extends Component { } : Base;
    if (!(Class.prototype instanceof Component)) {
      throw new Error('main.js must export a class that extends Component');
    }
    return { name, Class, template, unhide };
  } catch (error) {
    console.error(`[components] ${name} failed:`, error);
    unhide();
    return null;
  }
}

/**
 * Defines the tag and shows it. A failure is reported in the console.
 * @param {ComponentJob | null} job from `prepare` (null: it already failed)
 * @returns {void}
 */
function register(job) {
  if (!job) return;
  try {
    job.Class.template = job.template;
    customElements.define(job.name, job.Class);
  } catch (error) {
    console.error(`[components] ${job.name} failed:`, error);
  } finally {
    job.unhide();
  }
}
