/**
 * Test setup.
 *
 * Node 22 ships an experimental `globalThis.localStorage` that resolves to
 * `undefined` unless the process is started with --localstorage-file, and it
 * shadows the implementation jsdom would otherwise provide. That leaves the
 * suite with no Storage at all, so we install a small spec-compliant
 * in-memory one. Behaviour matches the browser closely enough for the
 * persistence tests, including the string coercion that real Storage does.
 */

class MemoryStorage {
  #map = new Map();

  get length() { return this.#map.size; }
  key(index) { return [...this.#map.keys()][index] ?? null; }
  getItem(key) { return this.#map.has(String(key)) ? this.#map.get(String(key)) : null; }
  setItem(key, value) { this.#map.set(String(key), String(value)); }
  removeItem(key) { this.#map.delete(String(key)); }
  clear() { this.#map.clear(); }
}

function install(target) {
  if (!target) return;
  const existing = (() => { try { return target.localStorage; } catch { return undefined; } })();
  if (existing && typeof existing.setItem === 'function') return;
  Object.defineProperty(target, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
    writable: true
  });
}

install(globalThis);
if (typeof window !== 'undefined' && window !== globalThis) install(window);
// Keep the two references identical, so source code reading either one sees
// the same data.
if (typeof window !== 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', {
    value: window.localStorage, configurable: true, writable: true
  });
}
