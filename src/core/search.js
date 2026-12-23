/**
 * Client-side search and filtering.
 *
 * Search runs over the corpus already in memory, so typing never triggers a
 * network request. Scoring is simple and explainable: title matches outrank
 * summary matches, whole-word matches outrank substrings, and every query
 * term must appear somewhere (AND semantics).
 */

/**
 * Splits a raw query into lowercase terms, honouring "quoted phrases".
 * @param {string} query
 * @returns {string[]}
 */
export function parseQuery(query) {
  if (typeof query !== 'string') return [];
  const terms = [];
  const re = /"([^"]+)"|(\S+)/g;
  let match;
  while ((match = re.exec(query)) !== null) {
    const term = (match[1] || match[2] || '').toLowerCase().trim();
    if (term) terms.push(term);
  }
  return terms;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Scores one article against parsed terms. 0 means "does not match".
 * @param {{title?: string, summary?: string, sourceName?: string}} article
 * @param {string[]} terms
 * @returns {number}
 */
export function scoreArticle(article, terms) {
  if (!terms.length) return 1;
  const title = (article?.title || '').toLowerCase();
  const summary = (article?.summary || '').toLowerCase();
  const source = (article?.sourceName || '').toLowerCase();
  let total = 0;
  for (const term of terms) {
    const word = new RegExp(`\\b${escapeRe(term)}\\b`);
    let termScore = 0;
    if (word.test(title)) termScore = 10;
    else if (title.includes(term)) termScore = 6;
    else if (word.test(summary)) termScore = 4;
    else if (summary.includes(term)) termScore = 2;
    else if (source.includes(term)) termScore = 1;
    if (termScore === 0) return 0; // AND semantics
    total += termScore;
  }
  return total;
}

/**
 * Filters and ranks a corpus.
 * @param {any[]} articles
 * @param {{query?: string, topic?: string, sources?: string[]}} [options]
 * @returns {any[]}
 */
export function searchArticles(articles, options = {}) {
  const { query = '', topic = '', sources = [] } = options;
  const terms = parseQuery(query);
  const sourceFilter = sources && sources.length ? new Set(sources) : null;

  const scored = [];
  for (const article of articles || []) {
    if (!article) continue;
    if (sourceFilter && !sourceFilter.has(article.sourceId)) continue;
    if (topic && topic !== 'top' && topic !== 'latest') {
      if (!Array.isArray(article.topics) || !article.topics.includes(topic)) continue;
    }
    const score = scoreArticle(article, terms);
    if (score === 0) continue;
    scored.push({ article, score });
  }

  if (!terms.length) return scored.map((s) => s.article);

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.article.publishedAt || 0) - (a.article.publishedAt || 0);
  });
  return scored.map((s) => s.article);
}
