/** @template {Record<string, HTMLElement>} [RefDictionary=Record<string, HTMLElement>] */

export default class Component extends HTMLElement {
  /** @type {HTMLTemplateElement | null} set by define.js for each component */
  static template = null;

  /** @type {boolean} the template has been stamped in (it happens once, on first connect) */
  #Rendered = false;
  /** @type {RefDictionary} the elements marked data-ref in the template, by name */
  #DataRef = {};
  /** @type {[string, any][]} properties set before the class was defined, re-applied after rendering */
  #Early;

  constructor() {
    super();
    // An element created before its class was defined (by a parent defined first, say) was a plain
    // element, so properties set on it then are its own and would hide the class's accessors (or be
    // reset by its fields). Lift them off now; Render re-applies them once the component is ready.
    this.#Early = Object.entries(this);
    for (const [key] of this.#Early) delete this[key];
  }

  /** Render once, on first need (connect, $ query, refs access) */
  Render() {
    if (this.#Rendered) return;
    this.#Rendered = true;

    const template = /** @type {typeof Component} */ (this.constructor).template;
    if (!template) throw new Error(`<${this.localName}> has no template. Was it registered with define()?`);

    if (!template.content.querySelector('slot') && this.children.length) {
      console.warn(`<${this.localName}> has children but no <slot>. Did you write <${this.localName}/>?`, this);
    }

    const content = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
    FillSlots(content, [...this.childNodes]);
    this.replaceChildren(content);

    this.#CollectRefs();
    this.ComponentReady();
    for (const [key, value] of this.#Early) this[key] = value;
  }

  /** One-time setup hook: override in your component */
  ComponentReady() { }

  get DataRef() { this.Render(); return this.#DataRef; }

  $(sel) { this.Render(); return this.querySelector(sel); }
  $$(sel) { this.Render(); return this.querySelectorAll(sel); }

  Emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }

  connectedCallback() {
    this.Render();
  }

  #CollectRefs() {
    for (const el of this.querySelectorAll('[data-ref]')) {
      let owner = el.parentElement;
      while (owner && !owner.localName.includes('-')) owner = owner.parentElement;
      if (owner === this) this.#DataRef[/** @type {HTMLElement} */(el).dataset.ref] = el;
    }
  }
}

/**
 * Emulated <slot>: moves the element's original children into place. A <slot name="x"> takes the
 * children with slot="x", an unnamed one the rest; a slot nobody fills keeps its own content.
 * @param {DocumentFragment} fragment the component's freshly cloned template
 * @param {ChildNode[]} children the element's children from before it rendered
 * @returns {void}
 */
function FillSlots(fragment, children) {
  for (const slot of fragment.querySelectorAll('slot')) {
    const name = slot.getAttribute('name');
    const matches = children.filter(n =>
      name ? n.nodeType === 1 && n.getAttribute('slot') === name
        : !(n.nodeType === 1 && n.hasAttribute('slot')));
    slot.replaceWith(...(matches.length ? matches : slot.childNodes));
  }
}