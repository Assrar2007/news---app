/**
 * Minimal, safe DOM construction helpers.
 *
 * The app never assigns untrusted strings to `innerHTML`. Text always goes in
 * through `textContent`, and attributes are set with `setAttribute`, so feed
 * content cannot break out of its slot or inject markup.
 */

const BOOLEAN_ATTRS = new Set(['hidden', 'disabled', 'checked', 'open', 'required']);

/**
 * Creates an element.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs] attribute map; `class`, `text`,
 *   `dataset`, `on<Event>` handlers and `aria-*` are supported.
 * @param {Array<Node|string|null|undefined>} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'class') {
      node.className = String(value);
    } else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(/** @type {object} */ (value))) {
        if (dv != null) node.dataset[dk] = String(dv);
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (BOOLEAN_ATTRS.has(key)) {
      if (value) node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** Removes every child of a node. */
export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Replaces a node's children in one shot. */
export function replaceChildren(node, ...children) {
  clear(node);
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
}

/**
 * Strips HTML tags and decodes entities from a feed-supplied string.
 *
 * Parsing happens in an inert document (`DOMParser` with text/html), which
 * never executes script and never loads subresources, so this is safe for
 * untrusted input. The result is plain text used only via `textContent`.
 * @param {unknown} html
 * @returns {string}
 */
export function toPlainText(html) {
  if (typeof html !== 'string' || !html) return '';
  let text;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    text = doc.body ? doc.body.textContent || '' : '';
  } catch {
    text = html.replace(/<[^>]*>/g, ' ');
  }
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Truncates on a word boundary, appending an ellipsis.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function truncate(text, max) {
  if (typeof text !== 'string') return '';
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + '\u2026';
}
