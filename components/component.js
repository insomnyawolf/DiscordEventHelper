/** @template {Record<string, HTMLElement>} [RefDictionary=Record<string, HTMLElement>] */

export default class Component extends HTMLElement {
  /** @type {HTMLTemplateElement | null} set by define.js for each component */
  static template = null;

  /** @type {boolean} the template has been stamped in (it happens once, on first connect) */
  #IsRendered = false;
  /** @type {RefDictionary} the elements marked data-ref in the template, by name */
  #DataRef = {};

  /** Render once, on first need (connect, refs access) */
  Render() {
    if (this.#IsRendered) return;
    this.#IsRendered = true;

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
  }

  /** One-time setup hook: override in your component */
  ComponentReady() { }

  get DataRef() { this.Render(); return this.#DataRef; }

  Emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }

  connectedCallback() {
    this.Render();
  }

  #CollectRefs() {
    for (const element of this.querySelectorAll('[data-ref]')) {
      let owner = element.parentElement;
      while (owner && !owner.localName.includes('-')) owner = owner.parentElement;
      if (owner === this) this.#DataRef[/** @type {HTMLElement} */(element).dataset.ref] = element;
    }
  }
}

/**
 * @param {ChildNode} node
 * @returns {string | null} the slot it asks for (null: the unnamed one)
 */
function SlotNameOf(node) {
  return node instanceof Element ? node.getAttribute('slot') : null;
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
    const matches = children.filter(child => SlotNameOf(child) === name);
    slot.replaceWith(...(matches.length ? matches : slot.childNodes));
  }
}