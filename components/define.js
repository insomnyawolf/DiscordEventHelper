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
    const i = [...pending.cssRules].findIndex(r => r.selectorText === selector);
    if (i !== -1) pending.deleteRule(i);
  };
}

// --- Helpers --------------------------------------------------------------
/**
 * A file's text, or null when it cannot be fetched (an optional file that is missing).
 * @param {URL} url
 * @returns {Promise<string | null>}
 */
function text(url) {
  return fetch(url).then(r => (r.ok ? r.text() : null));
}

/**
 * Whether a file is there, without downloading it.
 * @param {URL} url
 * @returns {Promise<boolean>}
 */
async function exists(url) {
  return (await fetch(url, { method: 'HEAD' })).ok;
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
    const m = await import(url.href);
    const Base = m.default ?? Object.values(m).find(v => typeof v === 'function');
    if (!Base) throw new Error('main.js must export a class');
    return Base;
  } catch (err) {
    if (await exists(url)) throw err;   // real bug in main.js -> report it
    return HTMLElement;                 // no main.js -> plain component
  }
}

// --- Define components from their folders --------------------------------
/**
 * Fetches every component's files in parallel and registers each one as soon as its files are in
 * (in any order: Component copes with children created before their class is defined).
 * Resolves once all have been tried; one that fails says why in the console and stays undefined.
 * @param {string[]} names folder names under components/
 * @returns {Promise<void[]>}
 */
export function load(names) {
  return Promise.all(names.map(name => prepare(name).then(register)));
}

/**
 * @typedef {object} ComponentJob a component ready to register
 * @property {string} name
 * @property {typeof Component} Class
 * @property {HTMLTemplateElement} template
 * @property {() => void} unhide
 */

/**
 * Fetches one component's files and checks them. A failure is reported in the console.
 * @param {string} name the folder (and tag) name
 * @returns {Promise<ComponentJob | null>} null when it failed
 */
async function prepare(name) {
  const unhide = hideUntilDefined(name);
  try {
    if (!/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name)) {
      throw new Error(`"${name}" is not a valid tag name: use lowercase kebab-case`);
    }
    const dir = new URL(`${name}/`, root);

    const [html, Base] = await Promise.all([
      text(new URL('main.html', dir)).then(h => {
        if (h === null) throw new Error('missing main.html');
        return h;
      }),
      loadClass(new URL('main.js', dir)),
      loadStyle(new URL('main.css', dir)),
    ]);

    const template = document.createElement('template');
    template.innerHTML = html;

    // No main.js -> use a fresh subclass so each component gets its own static template
    const Class = Base === HTMLElement ? class extends Component { } : Base;
    if (!(Class.prototype instanceof Component)) {
      throw new Error('main.js must export a class that extends Component');
    }
    return { name, Class, template, unhide };
  } catch (err) {
    console.error(`[components] ${name} failed:`, err);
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
  } catch (err) {
    console.error(`[components] ${job.name} failed:`, err);
  } finally {
    job.unhide();
  }
}
