/**
 * Durable per-feed cache backed by localStorage.
 *
 * Purpose is twofold: the app paints instantly on a repeat visit
 * (stale-while-revalidate), and we make far fewer provider requests, which
 * keeps us inside free-tier rate limits.
 *
 * Every read is defensive: storage can be disabled (private browsing), full,
 * or hold data written by an older version of the app.
 */

import { STORAGE_PREFIX, FETCH } from '../config.js';

/** @returns {Storage|null} */
function storage() {
  try {
    // jsdom and browsers expose it on window. Node's experimental
    // globalThis.localStorage is unusable without --localstorage-file, so
    // window takes priority.
    const s = globalThis.window?.localStorage ?? globalThis.localStorage;
    if (!s) return null;
    const probe = STORAGE_PREFIX + 'probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const keyFor = (feedId) => `${STORAGE_PREFIX}feed:${feedId}`;

/**
 * @typedef {object} CacheEntry
 * @property {any[]} articles
 * @property {number} fetchedAt
 */

/**
 * Reads a cached feed.
 * @param {string} feedId
 * @returns {CacheEntry|null}
 */
export function readFeed(feedId) {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(keyFor(feedId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.articles) || !Number.isFinite(parsed.fetchedAt)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Writes a cached feed. Silently drops the write when storage is unavailable
 * or full -- a cache miss is never a user-visible failure.
 * @param {string} feedId
 * @param {any[]} articles
 * @param {number} [fetchedAt]
 */
export function writeFeed(feedId, articles, fetchedAt = Date.now()) {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(keyFor(feedId), JSON.stringify({ articles, fetchedAt }));
  } catch {
    // Most likely QuotaExceededError. Drop the oldest feed entries and retry once.
    try {
      pruneOldest(s, 3);
      s.setItem(keyFor(feedId), JSON.stringify({ articles, fetchedAt }));
    } catch {
      /* give up quietly */
    }
  }
}

function pruneOldest(s, count) {
  const entries = [];
  for (let i = 0; i < s.length; i += 1) {
    const key = s.key(i);
    if (!key || !key.startsWith(`${STORAGE_PREFIX}feed:`)) continue;
    try {
      const parsed = JSON.parse(s.getItem(key) || '{}');
      entries.push({ key, fetchedAt: parsed.fetchedAt || 0 });
    } catch {
      entries.push({ key, fetchedAt: 0 });
    }
  }
  entries.sort((a, b) => a.fetchedAt - b.fetchedAt);
  entries.slice(0, count).forEach((e) => s.removeItem(e.key));
}

/** Age classification for a cache entry. */
export const Freshness = { FRESH: 'fresh', STALE: 'stale', EXPIRED: 'expired' };

/**
 * @param {CacheEntry|null} entry
 * @param {number} [now]
 * @returns {'fresh'|'stale'|'expired'}
 */
export function freshnessOf(entry, now = Date.now()) {
  if (!entry || !Number.isFinite(entry.fetchedAt)) return Freshness.EXPIRED;
  const age = now - entry.fetchedAt;
  if (age < FETCH.freshMs) return Freshness.FRESH;
  if (age < FETCH.staleMs) return Freshness.STALE;
  return Freshness.EXPIRED;
}

/** Removes every cached feed. */
export function clearFeeds() {
  const s = storage();
  if (!s) return;
  const keys = [];
  for (let i = 0; i < s.length; i += 1) {
    const key = s.key(i);
    if (key && key.startsWith(`${STORAGE_PREFIX}feed:`)) keys.push(key);
  }
  keys.forEach((k) => s.removeItem(k));
}
