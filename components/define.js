import Component from './component.js';

const root = new URL('./', import.meta.url);   // components/

// --- Hide each tag until defined ------------------------------------------
const pending = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, pending];

function hideUntilDefined(name) {
  const selector = `${name}:not(:defined)`;
  pending.insertRule(`${selector} { visibility: hidden; }`);
  return () => {
    const i = [...pending.cssRules].findIndex(r => r.selectorText === selector);
    if (i !== -1) pending.deleteRule(i);
  };
}

// --- Helpers --------------------------------------------------------------
const text = (url) => fetch(url).then(r => (r.ok ? r.text() : null));
const exists = async (url) => (await fetch(url, { method: 'HEAD' })).ok;

// Optional main.css → added to the page (global, so prefix selectors with the tag)
async function loadStyle(url) {
  const css = await text(url);
  if (css === null) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

// Optional main.js → its exported class, or a plain element
async function loadClass(url) {
  try {
    const m = await import(url.href);
    const Base = m.default ?? Object.values(m).find(v => typeof v === 'function');
    if (!Base) throw new Error('main.js must export a class');
    return Base;
  } catch (err) {
    if (await exists(url)) throw err;   // real bug in main.js → report it
    return HTMLElement;                 // no main.js → plain component
  }
}

// Emulated <slot>: move the element's original children into place
function fillSlots(fragment, children) {
  for (const slot of fragment.querySelectorAll('slot')) {
    const name = slot.getAttribute('name');
    const matches = children.filter(n =>
      name ? n.nodeType === 1 && n.getAttribute('slot') === name
        : !(n.nodeType === 1 && n.hasAttribute('slot')));
    slot.replaceWith(...(matches.length ? matches : slot.childNodes)); // fallback content
  }
}


// --- Define one component from its folder ---------------------------------
// /** @param {string | string[] | null | undefined} names */
/** @param {string | string[]} names */
export function define(names) {
  if (names == null) return Promise.resolve();          // covers null and undefined
  const list = Array.isArray(names) ? names : [names];
  return Promise.all(list.map(defineInternal));
}

/** @param {string} name */
async function defineInternal(name) {
  const dir = new URL(`${name}/`, root);
  const unhide = hideUntilDefined(name);

  try {
    if (!/^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(name)) {
      throw new Error(`"${name}" is not a valid tag name: use lowercase kebab-case`);
    }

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

    // No main.js → use a fresh subclass so each component gets its own static template
    const Class = Base === HTMLElement ? class extends Component { } : Base;

    if (!(Class.prototype instanceof Component)) {
      throw new Error(`main.js must export a class that extends Component`);
    }

    Class.template = template;
    customElements.define(name, Class);

  } catch (err) {
    console.error(`[components] ${name} failed:`, err);
  } finally {
    unhide();
  }
}

/** @param {...string} names folder names under components/ */
export const load = (...names) => Promise.all(names.map(define));

