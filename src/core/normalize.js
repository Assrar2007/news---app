/**
 * Turns raw provider payloads into the app's single `Article` shape.
 *
 * Attribution rule: the publisher name and the canonical link always come
 * from the feed itself and are never synthesised. If an item has no usable
 * link we drop it rather than render an article we cannot attribute.
 *
 * @typedef {object} Article
 * @property {string} id            canonical URL, used only as the stable key
 * @property {string} title
 * @property {string} url           the publisher's own link, http(s) only
 * @property {string} summary       plain-text excerpt supplied by the publisher
 * @property {number|null} publishedAt
 * @property {number|null} updatedAt
 * @property {string} sourceId
 * @property {string} sourceName
 * @property {string} sourceHomepage
 * @property {number} sourceWeight
 * @property {string} author
 * @property {string} image         http(s) only, '' when absent
 * @property {string[]} topics
 */

import { safeUrl, preferHttps, canonicalUrl, hostOf } from '../util/url.js';
import { toPlainText, truncate } from '../util/dom.js';
import { parseFeedDate } from '../util/time.js';
import { classify } from './classify.js';

const MAX_SUMMARY = 280;

/**
 * Picks the best image URL available on a raw feed item.
 * @param {Record<string, any>} item
 * @param {string} articleUrl used as a base for relative image paths
 * @returns {string}
 */
export function pickImage(item, articleUrl) {
  const candidates = [
    item?.thumbnail,
    item?.enclosure?.link,
    item?.enclosure?.url,
    item?.enclosureUrl,
    item?.mediaContentUrl,
    item?.mediaThumbnailUrl,
    item?.image
  ];
  for (const candidate of candidates) {
    const url = preferHttps(safeUrl(candidate, articleUrl || undefined));
    if (url) return url;
  }
  // Last resort: the first <img> in the publisher-supplied HTML body.
  const html = typeof item?.content === 'string' ? item.content
    : typeof item?.description === 'string' ? item.description : '';
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (match) {
    const url = preferHttps(safeUrl(match[1], articleUrl || undefined));
    if (url) return url;
  }
  return '';
}

/**
 * Normalises one raw item against the source it came from.
 * @param {Record<string, any>} item
 * @param {{id: string, name: string, homepage?: string, weight?: number}} source
 * @returns {Article|null} null when the item cannot be attributed or linked
 */
export function normalizeItem(item, source) {
  if (!item || typeof item !== 'object' || !source) return null;

  // Two different URLs, deliberately:
  //   `url` is exactly what the publisher syndicated, so the outbound link is
  //         theirs and nothing we rewrote (some hosts do not serve the
  //         www-less form we would otherwise link to).
  //   `id`  is the canonical form, used only for dedupe and storage keys.
  const rawLink = item.link || item.url || item.guid;
  const url = safeUrl(rawLink);
  const id = canonicalUrl(rawLink);
  if (!url || !id) return null;

  const title = toPlainText(item.title);
  if (!title) return null;

  const summaryHtml = item.description || item.summary || item.content || '';
  const summary = truncate(toPlainText(summaryHtml), MAX_SUMMARY);

  const publishedAt = parseFeedDate(item.pubDate ?? item.published ?? item.date);
  const updatedAt = parseFeedDate(item.updated ?? item.lastUpdated);

  return {
    id,
    title,
    url,
    summary,
    publishedAt,
    // Only treat "updated" as meaningful when it is genuinely later.
    updatedAt: updatedAt && publishedAt && updatedAt > publishedAt + 60000 ? updatedAt : null,
    sourceId: source.id,
    sourceName: source.name || hostOf(url) || 'Unknown source',
    sourceHomepage: safeUrl(source.homepage) || '',
    sourceWeight: Number.isFinite(source.weight) ? source.weight : 1,
    author: toPlainText(item.author || item.creator || ''),
    image: pickImage(item, url),
    topics: classify({ title, summary })
  };
}

/**
 * Normalises a batch, dropping unusable entries.
 * @param {any[]} items
 * @param {object} source
 * @returns {Article[]}
 */
export function normalizeFeed(items, source) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    const article = normalizeItem(item, source);
    if (article) out.push(article);
  }
  return out;
}

/**
 * Removes duplicate stories.
 *
 * Two entries collide when they share a canonical URL, or when they share a
 * normalised title (the same story syndicated by two outlets). The copy from
 * the higher-weighted source wins, so Apple's own Newsroom post beats an
 * aggregator's rewrite of it.
 * @param {Article[]} articles
 * @returns {Article[]}
 */
export function dedupe(articles) {
  /** @type {Map<string, Article>} */
  const byKey = new Map();
  const keyFor = (a) => 'u:' + a.id;
  const titleKey = (a) => 't:' + a.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  for (const article of articles) {
    const keys = [keyFor(article), titleKey(article)];
    const existingKey = keys.find((k) => byKey.has(k));
    if (!existingKey) {
      keys.forEach((k) => byKey.set(k, article));
      continue;
    }
    const existing = byKey.get(existingKey);
    const better = article.sourceWeight > existing.sourceWeight
      || (article.sourceWeight === existing.sourceWeight
        && (article.publishedAt || 0) > (existing.publishedAt || 0));
    if (better) {
      for (const [k, v] of byKey) if (v === existing) byKey.delete(k);
      keys.forEach((k) => byKey.set(k, article));
    }
  }
  return [...new Set(byKey.values())];
}

/**
 * Sorts newest first. Ties (and undated items) fall back to source weight so
 * ordering stays stable rather than arbitrary.
 * @param {Article[]} articles
 * @returns {Article[]} a new array
 */
export function sortByRecency(articles) {
  return [...articles].sort((a, b) => {
    const at = a.publishedAt || 0;
    const bt = b.publishedAt || 0;
    if (at !== bt) return bt - at;
    if (a.sourceWeight !== b.sourceWeight) return b.sourceWeight - a.sourceWeight;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Ranks "top stories": recency decayed over 48h, lifted by source weight.
 *
 * score = sourceWeight * exp(-ageHours / 24)
 *
 * This favours fresh reporting while letting a primary source stay visible a
 * little longer than an aggregator's rewrite.
 * @param {Article[]} articles
 * @param {number} [now]
 * @returns {Article[]} a new array
 */
export function rankTopStories(articles, now = Date.now()) {
  const score = (a) => {
    const ageHours = a.publishedAt ? Math.max(0, (now - a.publishedAt) / 3600000) : 72;
    return (a.sourceWeight || 1) * Math.exp(-ageHours / 24);
  };
  return [...articles].sort((a, b) => {
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return (b.publishedAt || 0) - (a.publishedAt || 0);
  });
}
