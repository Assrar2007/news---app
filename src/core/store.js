/**
 * User state: saved articles, reading history and preferences.
 *
 * All of it is local to the browser. Nothing is uploaded anywhere, and the
 * app has no account system, no analytics and no third-party trackers.
 */

import { STORAGE_PREFIX } from '../config.js';

const KEYS = {
  saved: `${STORAGE_PREFIX}saved`,
  history: `${STORAGE_PREFIX}history`,
  prefs: `${STORAGE_PREFIX}prefs`
};

const HISTORY_LIMIT = 200;
const SAVED_LIMIT = 500;

/**
 * Resolves the usable Storage. jsdom and browsers expose it on window; Node's
 * experimental globalThis.localStorage is unusable without a backing file.
 * @returns {Storage|undefined}
 */
function store() {
  return globalThis.window?.localStorage ?? globalThis.localStorage;
}

function read(key, fallback) {
  try {
    const raw = store()?.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    store()?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------------------------------------------------------- saved articles */

/** @returns {any[]} newest save first */
export function getSaved() {
  const list = read(KEYS.saved, []);
  return Array.isArray(list) ? list : [];
}

/** @param {string} id @returns {boolean} */
export function isSaved(id) {
  return getSaved().some((a) => a && a.id === id);
}

/**
 * Toggles an article's saved state.
 * @param {{id: string}} article
 * @returns {boolean} the new saved state
 */
export function toggleSaved(article) {
  if (!article || !article.id) return false;
  const list = getSaved();
  const index = list.findIndex((a) => a && a.id === article.id);
  if (index >= 0) {
    list.splice(index, 1);
    write(KEYS.saved, list);
    return false;
  }
  list.unshift({ ...article, savedAt: Date.now() });
  write(KEYS.saved, list.slice(0, SAVED_LIMIT));
  return true;
}

export function clearSaved() {
  write(KEYS.saved, []);
}

/* -------------------------------------------------------- reading history */

/** @returns {any[]} most recently read first */
export function getHistory() {
  const list = read(KEYS.history, []);
  return Array.isArray(list) ? list : [];
}

/**
 * Records that an article was opened. Re-reading moves it to the front
 * rather than creating a duplicate entry.
 * @param {{id: string}} article
 */
export function recordRead(article) {
  if (!article || !article.id) return;
  const list = getHistory().filter((a) => a && a.id !== article.id);
  list.unshift({ ...article, readAt: Date.now() });
  write(KEYS.history, list.slice(0, HISTORY_LIMIT));
}

/** @param {string} id */
export function hasRead(id) {
  return getHistory().some((a) => a && a.id === id);
}

export function clearHistory() {
  write(KEYS.history, []);
}

/* ---------------------------------------------------------------- prefs */

/**
 * @typedef {object} Prefs
 * @property {'system'|'light'|'dark'} theme
 * @property {string[]} mutedSources  source ids excluded from the feed
 * @property {'comfortable'|'compact'} density
 */

/** @type {Prefs} */
const DEFAULT_PREFS = {
  theme: 'system',
  mutedSources: [],
  density: 'comfortable'
};

/** @returns {Prefs} */
export function getPrefs() {
  const stored = read(KEYS.prefs, {});
  return {
    ...DEFAULT_PREFS,
    ...(stored && typeof stored === 'object' ? stored : {}),
    mutedSources: Array.isArray(stored?.mutedSources) ? stored.mutedSources : []
  };
}

/**
 * Merges a partial update into stored preferences.
 * @param {Partial<Prefs>} patch
 * @returns {Prefs} the merged result
 */
export function setPrefs(patch) {
  const next = { ...getPrefs(), ...(patch || {}) };
  write(KEYS.prefs, next);
  return next;
}

/** Toggles whether a source is excluded from the feed. */
export function toggleSource(sourceId) {
  const prefs = getPrefs();
  const muted = new Set(prefs.mutedSources);
  if (muted.has(sourceId)) muted.delete(sourceId);
  else muted.add(sourceId);
  return setPrefs({ mutedSources: [...muted] });
}

export const STORE_KEYS = KEYS;
