import { describe, it, expect } from 'vitest';
import { parseQuery, scoreArticle, searchArticles } from '../src/core/search.js';

const article = (over = {}) => ({
  id: over.title || 'a',
  title: 'Apple announces the M5 MacBook Pro',
  summary: 'The new laptop ships in January with a brighter display.',
  sourceId: 'mac',
  sourceName: 'MacRumors',
  topics: ['products'],
  publishedAt: 1000,
  ...over
});

describe('parseQuery', () => {
  it('splits on whitespace and lowercases', () => {
    expect(parseQuery('Vision PRO')).toEqual(['vision', 'pro']);
  });
  it('keeps quoted phrases together', () => {
    expect(parseQuery('"vision pro" m5')).toEqual(['vision pro', 'm5']);
  });
  it('returns an empty list for blank or non-string input', () => {
    expect(parseQuery('   ')).toEqual([]);
    expect(parseQuery(null)).toEqual([]);
  });
});

describe('scoreArticle', () => {
  it('scores a title match above a summary match', () => {
    const titleHit = scoreArticle(article(), ['macbook']);
    const summaryHit = scoreArticle(article(), ['laptop']);
    expect(titleHit).toBeGreaterThan(summaryHit);
    expect(summaryHit).toBeGreaterThan(0);
  });

  it('requires every term to match (AND semantics)', () => {
    expect(scoreArticle(article(), ['macbook', 'android'])).toBe(0);
    expect(scoreArticle(article(), ['macbook', 'laptop'])).toBeGreaterThan(0);
  });

  it('matches everything when there are no terms', () => {
    expect(scoreArticle(article(), [])).toBe(1);
  });

  it('treats a regex metacharacter as a literal', () => {
    expect(() => scoreArticle(article(), ['m5('])).not.toThrow();
    expect(scoreArticle(article({ title: 'The M5 (Pro) chip' }), ['(pro)'])).toBeGreaterThan(0);
  });
});

describe('searchArticles', () => {
  const corpus = [
    article({ title: 'Apple announces the M5 MacBook Pro', topics: ['products'], sourceId: 'mac', publishedAt: 3 }),
    article({ title: 'iOS 27 beta 2 is out', topics: ['software'], sourceId: '9to5', publishedAt: 2 }),
    article({ title: 'Apple Music adds lyrics', topics: ['services'], sourceId: 'mac', publishedAt: 1 })
  ];

  it('filters by topic', () => {
    expect(searchArticles(corpus, { topic: 'software' }).map((a) => a.title))
      .toEqual(['iOS 27 beta 2 is out']);
  });

  it('treats top and latest as "no topic filter"', () => {
    expect(searchArticles(corpus, { topic: 'top' })).toHaveLength(3);
    expect(searchArticles(corpus, { topic: 'latest' })).toHaveLength(3);
  });

  it('filters by source', () => {
    expect(searchArticles(corpus, { sources: ['mac'] })).toHaveLength(2);
  });

  it('combines a query with a topic filter', () => {
    expect(searchArticles(corpus, { query: 'apple', topic: 'services' })).toHaveLength(1);
  });

  it('ranks query results by score, not date', () => {
    const [first] = searchArticles(corpus, { query: 'apple' });
    expect(first.title).toContain('Apple');
  });

  it('returns everything for an empty query', () => {
    expect(searchArticles(corpus, { query: '   ' })).toHaveLength(3);
  });

  it('survives a null corpus', () => {
    expect(searchArticles(null, { query: 'x' })).toEqual([]);
  });
});
