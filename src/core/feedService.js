/**
 * Orchestrates loading every source into one corpus.
 *
 * Strategy is stale-while-revalidate with bounded concurrency:
 *   1. Cached articles are returned immediately so the UI paints at once.
 *   2. Sources whose cache is not fresh are refetched in the background.
 *   3. A source that fails keeps serving its cached copy, flagged as stale.
 *
 * One failing publisher therefore never empties the feed.
 */

import { SOURCES, FETCH } from '../config.js';
import { fetchSourceItems } from './providers.js';
import { normalizeFeed, dedupe, sortByRecency } from './normalize.js';
import { readFeed, writeFeed, freshnessOf, Freshness } from './cache.js';

/**
 * @typedef {object} SourceStatus
 * @property {string} id
 * @property {string} name
 * @property {'ok'|'cached'|'failed'} state
 * @property {'fresh'|'stale'|'expired'} freshness
 * @property {number|null} fetchedAt
 * @property {number} count
 * @property {string} [provider]
 * @property {string} [error]
 */

/**
 * Runs tasks with a concurrency cap, so we never open ten sockets to the
 * same gateway at once.
 * @template T
 * @param {Array<() => Promise<T>>} tasks
 * @param {number} limit
 * @returns {Promise<T[]>}
 */
export async function pooled(tasks, limit) {
  const results = new Array(tasks.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, tasks.length)) }, async () => {
    while (cursor < tasks.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await tasks[index]();
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Builds the corpus for the given sources.
 *
 * @param {object} [options]
 * @param {object[]} [options.sources]
 * @param {boolean} [options.force] ignore cache freshness and refetch all
 * @param {AbortSignal} [options.signal]
 * @param {(partial: {articles: any[], statuses: SourceStatus[]}) => void} [options.onPartial]
 *   called once with the cached corpus before any network request, when a
 *   usable cache exists
 * @returns {Promise<{articles: any[], statuses: SourceStatus[], fetchedAt: number}>}
 */
export async function loadCorpus(options = {}) {
  const {
    sources = SOURCES,
    force = false,
    signal,
    onPartial
  } = options;

  const now = Date.now();
  const cached = sources.map((source) => {
    const entry = readFeed(source.id);
    return { source, entry, freshness: freshnessOf(entry, now) };
  });

  // 1. Paint from cache immediately when we have anything at all.
  const anyCached = cached.some((c) => c.entry && c.entry.articles.length);
  if (anyCached && typeof onPartial === 'function') {
    onPartial({
      articles: assemble(cached.flatMap((c) => c.entry?.articles || [])),
      statuses: cached.map((c) => toStatus(c, c.entry ? 'cached' : 'failed'))
    });
  }

  // 2. Refetch what is not fresh.
  const tasks = cached.map((entry) => async () => {
    const needsFetch = force || entry.freshness !== Freshness.FRESH;
    if (!needsFetch) {
      return { ...entry, state: 'ok', articles: entry.entry.articles, provider: 'cache' };
    }
    try {
      const { items, provider } = await fetchSourceItems(entry.source, signal);
      const articles = normalizeFeed(items, entry.source);
      if (!articles.length) throw new Error('no usable items after normalisation');
      writeFeed(entry.source.id, articles);
      return {
        ...entry,
        state: 'ok',
        freshness: Freshness.FRESH,
        entry: { articles, fetchedAt: Date.now() },
        articles,
        provider
      };
    } catch (error) {
      // Keep serving the cached copy rather than dropping the publisher.
      return {
        ...entry,
        state: entry.entry?.articles?.length ? 'cached' : 'failed',
        articles: entry.entry?.articles || [],
        error: error instanceof Error ? error.message : String(error)
      };
    }
  });

  const settled = await pooled(tasks, FETCH.concurrency);

  return {
    articles: assemble(settled.flatMap((s) => s.articles || [])),
    statuses: settled.map((s) => toStatus(s, s.state)),
    fetchedAt: Date.now()
  };
}

function assemble(articles) {
  return sortByRecency(dedupe(articles));
}

/**
 * @param {any} entry
 * @param {'ok'|'cached'|'failed'} state
 * @returns {SourceStatus}
 */
function toStatus(entry, state) {
  return {
    id: entry.source.id,
    name: entry.source.name,
    state,
    freshness: entry.freshness,
    fetchedAt: entry.entry?.fetchedAt ?? null,
    count: entry.entry?.articles?.length ?? 0,
    provider: entry.provider,
    error: entry.error
  };
}

/**
 * Summarises source statuses for the status bar.
 * @param {SourceStatus[]} statuses
 * @returns {{ok: number, cached: number, failed: number, total: number, oldestFetch: number|null}}
 */
export function summarise(statuses) {
  const summary = { ok: 0, cached: 0, failed: 0, total: statuses.length, oldestFetch: null };
  for (const status of statuses) {
    summary[status.state] = (summary[status.state] || 0) + 1;
    if (status.fetchedAt && (summary.oldestFetch === null || status.fetchedAt < summary.oldestFetch)) {
      summary.oldestFetch = status.fetchedAt;
    }
  }
  return summary;
}
