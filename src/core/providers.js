/**
 * Feed providers.
 *
 * GitHub Pages serves static files only, so there is no server of ours to
 * proxy RSS through, and publishers' feeds do not send CORS headers. We
 * therefore depend on a public RSS-to-JSON gateway.
 *
 * Provider health measured while building this (Dec 2026):
 *   - api.rss2json.com   200, ~0.3s, sends Access-Control-Allow-Origin. Primary.
 *   - api.allorigins.win intermittent (observed 200 and 522). Fallback only.
 * Both are free and keyless, so no secret ever reaches the browser.
 *
 * Each provider is an async function `(source, signal) => rawItem[]`.
 */

import { FETCH } from '../config.js';

/**
 * fetch() with a hard timeout, chained to an optional outer abort signal.
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<Response>}
 */
async function fetchWithTimeout(url, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), FETCH.timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await fetch(url, { signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Primary provider: rss2json returns parsed JSON with CORS enabled.
 * `count` lifts the default 10-item cap.
 * @param {{feed: string}} source
 * @param {AbortSignal} [signal]
 * @returns {Promise<any[]>}
 */
export async function fetchViaRss2Json(source, signal) {
  const url = 'https://api.rss2json.com/v1/api.json'
    + `?rss_url=${encodeURIComponent(source.feed)}`
    + `&count=${FETCH.itemsPerFeed}`;
  const res = await fetchWithTimeout(url, signal);
  if (!res.ok) throw new Error(`rss2json HTTP ${res.status}`);
  const data = await res.json();
  if (!data || data.status !== 'ok' || !Array.isArray(data.items)) {
    throw new Error(`rss2json status ${data?.status || 'unknown'}`);
  }
  return data.items;
}

/**
 * Parses an RSS 2.0 or Atom document into raw item objects.
 *
 * Uses DOMParser in XML mode, which neither executes script nor fetches
 * subresources. Namespaced tags are read via getElementsByTagName, because
 * querySelector cannot match prefixed names reliably across parsers.
 * @param {string} xmlText
 * @returns {any[]}
 */
export function parseFeedXml(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('malformed XML');

  const text = (node, tag) => {
    const found = node.getElementsByTagName(tag)[0];
    return found ? (found.textContent || '').trim() : '';
  };
  const attr = (node, tag, name) => {
    const found = node.getElementsByTagName(tag)[0];
    return found ? found.getAttribute(name) || '' : '';
  };

  const items = Array.from(doc.getElementsByTagName('item'));
  if (items.length) {
    return items.map((node) => ({
      title: text(node, 'title'),
      link: text(node, 'link') || text(node, 'guid'),
      description: text(node, 'description') || text(node, 'encoded'),
      content: text(node, 'encoded'),
      pubDate: text(node, 'pubDate') || text(node, 'date'),
      author: text(node, 'creator') || text(node, 'author'),
      enclosureUrl: attr(node, 'enclosure', 'url'),
      mediaContentUrl: attr(node, 'content', 'url'),
      mediaThumbnailUrl: attr(node, 'thumbnail', 'url')
    }));
  }

  return Array.from(doc.getElementsByTagName('entry')).map((node) => {
    const links = Array.from(node.getElementsByTagName('link'));
    const alternate = links.find((l) => (l.getAttribute('rel') || 'alternate') === 'alternate');
    return {
      title: text(node, 'title'),
      link: (alternate || links[0])?.getAttribute('href') || text(node, 'id'),
      description: text(node, 'summary') || text(node, 'content'),
      content: text(node, 'content'),
      pubDate: text(node, 'published') || text(node, 'updated'),
      updated: text(node, 'updated'),
      author: text(node, 'name'),
      mediaThumbnailUrl: attr(node, 'thumbnail', 'url')
    };
  });
}

/**
 * Fallback provider: raw XML through AllOrigins, parsed in-browser.
 * @param {{feed: string}} source
 * @param {AbortSignal} [signal]
 * @returns {Promise<any[]>}
 */
export async function fetchViaAllOrigins(source, signal) {
  const url = `https://api.allorigins.win/raw?url=${encodeURIComponent(source.feed)}`;
  const res = await fetchWithTimeout(url, signal);
  if (!res.ok) throw new Error(`allorigins HTTP ${res.status}`);
  const xmlText = await res.text();
  const items = parseFeedXml(xmlText);
  if (!items.length) throw new Error('allorigins returned no items');
  return items;
}

/** Providers in attempt order. */
export const PROVIDERS = [
  { id: 'rss2json', label: 'rss2json', fetch: fetchViaRss2Json },
  { id: 'allorigins', label: 'AllOrigins', fetch: fetchViaAllOrigins }
];

/**
 * Tries each provider in turn until one yields items.
 * @param {object} source
 * @param {AbortSignal} [signal]
 * @param {typeof PROVIDERS} [providers]
 * @returns {Promise<{items: any[], provider: string}>}
 * @throws {Error} when every provider fails; `cause` holds the last error
 */
export async function fetchSourceItems(source, signal, providers = PROVIDERS) {
  let lastError;
  for (const provider of providers) {
    if (signal?.aborted) throw new Error('aborted');
    try {
      const items = await provider.fetch(source, signal);
      if (Array.isArray(items) && items.length) {
        return { items, provider: provider.id };
      }
      lastError = new Error(`${provider.id} returned no items`);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`All providers failed for ${source.name || source.id}`, { cause: lastError });
}
