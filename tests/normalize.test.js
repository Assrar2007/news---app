import { describe, it, expect } from 'vitest';
import { normalizeItem, normalizeFeed, dedupe, sortByRecency, rankTopStories, pickImage } from '../src/core/normalize.js';

const SOURCE = { id: 'mac', name: 'MacRumors', homepage: 'https://www.macrumors.com/', weight: 6 };

const item = (over = {}) => ({
  title: 'Apple releases macOS update',
  link: 'https://example.com/story',
  description: '<p>Apple has <b>released</b> an update.</p>',
  pubDate: 'Tue, 23 Dec 2026 10:00:00 +0000',
  ...over
});

describe('normalizeItem', () => {
  it('produces the canonical article shape', () => {
    const a = normalizeItem(item(), SOURCE);
    expect(a).toMatchObject({
      title: 'Apple releases macOS update',
      url: 'https://example.com/story',
      sourceId: 'mac',
      sourceName: 'MacRumors',
      sourceWeight: 6
    });
    expect(a.summary).toBe('Apple has released an update.');
    expect(a.publishedAt).toBe(Date.parse('2026-12-23T10:00:00Z'));
    expect(Array.isArray(a.topics)).toBe(true);
  });

  it('strips HTML from the title rather than trusting it', () => {
    const a = normalizeItem(item({ title: '<img src=x onerror=alert(1)>Hello' }), SOURCE);
    expect(a.title).not.toContain('<');
    expect(a.title).toContain('Hello');
  });

  // An article we cannot link to is an article we cannot attribute.
  it('drops items with no usable link', () => {
    expect(normalizeItem(item({ link: '', guid: '' }), SOURCE)).toBeNull();
    expect(normalizeItem(item({ link: 'javascript:alert(1)', guid: '' }), SOURCE)).toBeNull();
  });

  it('drops items with no title', () => {
    expect(normalizeItem(item({ title: '   ' }), SOURCE)).toBeNull();
  });

  it('parses the non-standard rss2json date format', () => {
    const a = normalizeItem(item({ pubDate: '2026-12-23 10:00:00' }), SOURCE);
    expect(a.publishedAt).toBe(Date.parse('2026-12-23T10:00:00Z'));
  });

  it('tolerates an unparseable date instead of inventing one', () => {
    const a = normalizeItem(item({ pubDate: 'sometime last week' }), SOURCE);
    expect(a.publishedAt).toBeNull();
  });

  it('only reports updatedAt when it is meaningfully later', () => {
    const base = 'Tue, 23 Dec 2026 10:00:00 +0000';
    expect(normalizeItem(item({ pubDate: base, updated: base }), SOURCE).updatedAt).toBeNull();
    const later = normalizeItem(item({ pubDate: base, updated: 'Tue, 23 Dec 2026 12:00:00 +0000' }), SOURCE);
    expect(later.updatedAt).toBeGreaterThan(later.publishedAt);
  });
});

describe('pickImage', () => {
  it('prefers an explicit thumbnail', () => {
    expect(pickImage({ thumbnail: 'https://cdn.test/a.jpg' }, 'https://e.com/p'))
      .toBe('https://cdn.test/a.jpg');
  });

  it('falls back to the first img in the body', () => {
    expect(pickImage({ description: '<p>hi</p><img src="https://cdn.test/b.jpg">' }, 'https://e.com/p'))
      .toBe('https://cdn.test/b.jpg');
  });

  it('refuses a hostile image URL', () => {
    expect(pickImage({ thumbnail: 'javascript:alert(1)' }, 'https://e.com/p')).toBe('');
  });

  it('returns empty when nothing is available', () => {
    expect(pickImage({}, 'https://e.com/p')).toBe('');
  });
});

describe('dedupe', () => {
  const make = (over) => normalizeItem(item(over), { ...SOURCE, ...over.source });

  it('collapses the same URL with different tracking parameters', () => {
    const a = make({ link: 'https://example.com/x?utm_source=rss' });
    const b = make({ link: 'https://www.example.com/x#comments' });
    expect(dedupe([a, b])).toHaveLength(1);
  });

  it('keeps the higher-weighted source when a story is syndicated', () => {
    const low = normalizeItem(item({ link: 'https://low.com/a' }), { id: 'low', name: 'Low', weight: 1 });
    const high = normalizeItem(item({ link: 'https://high.com/a' }), { id: 'high', name: 'High', weight: 9 });
    const result = dedupe([low, high]);
    expect(result).toHaveLength(1);
    expect(result[0].sourceId).toBe('high');
  });

  it('leaves genuinely distinct stories alone', () => {
    const a = make({ link: 'https://example.com/a', title: 'First story' });
    const b = make({ link: 'https://example.com/b', title: 'Second story' });
    expect(dedupe([a, b])).toHaveLength(2);
  });
});

describe('sorting and ranking', () => {
  const at = (ms, weight = 1, title = 't') => ({
    title, publishedAt: ms, sourceWeight: weight, id: title
  });

  it('sorts newest first', () => {
    const out = sortByRecency([at(100, 1, 'old'), at(300, 1, 'new'), at(200, 1, 'mid')]);
    expect(out.map((a) => a.title)).toEqual(['new', 'mid', 'old']);
  });

  it('does not mutate its input', () => {
    const input = [at(100, 1, 'a'), at(300, 1, 'b')];
    sortByRecency(input);
    expect(input[0].title).toBe('a');
  });

  it('lets a primary source outrank a slightly newer aggregator post', () => {
    const now = Date.now();
    const official = at(now - 6 * 3600e3, 10, 'official');
    const blog = at(now - 1 * 3600e3, 1, 'blog');
    expect(rankTopStories([blog, official], now)[0].title).toBe('official');
  });

  it('still favours recency within one source tier', () => {
    const now = Date.now();
    const older = at(now - 40 * 3600e3, 6, 'older');
    const newer = at(now - 1 * 3600e3, 6, 'newer');
    expect(rankTopStories([older, newer], now)[0].title).toBe('newer');
  });
});

describe('normalizeFeed', () => {
  it('skips unusable entries without throwing', () => {
    const out = normalizeFeed([item(), { title: 'no link' }, null, 'junk'], SOURCE);
    expect(out).toHaveLength(1);
  });

  it('returns an empty array for a non-array input', () => {
    expect(normalizeFeed(null, SOURCE)).toEqual([]);
  });
});

describe('link identity versus link target', () => {
  // The outbound link must be the publisher's own URL. Only the dedupe key is
  // canonicalised, so we never send a reader to a URL we invented.
  it('keeps the publisher URL for linking and canonicalises only the id', () => {
    const a = normalizeItem(
      item({ link: 'https://www.macrumors.com/2026/12/23/story?utm_source=rss' }),
      SOURCE
    );
    expect(a.url).toBe('https://www.macrumors.com/2026/12/23/story?utm_source=rss');
    expect(a.id).toBe('https://macrumors.com/2026/12/23/story');
  });

  it('still collapses www and non-www duplicates via the id', () => {
    const a = normalizeItem(item({ link: 'https://www.example.com/x', title: 'One' }), SOURCE);
    const b = normalizeItem(item({ link: 'https://example.com/x/', title: 'Two' }), SOURCE);
    expect(dedupe([a, b])).toHaveLength(1);
  });
});
