import { describe, it, expect, vi, beforeEach } from 'vitest';
import { pooled, summarise, loadCorpus } from '../src/core/feedService.js';
import { writeFeed } from '../src/core/cache.js';
import * as providers from '../src/core/providers.js';

beforeEach(() => { window.localStorage.clear(); vi.restoreAllMocks(); });

describe('pooled', () => {
  it('runs every task and preserves order', async () => {
    const tasks = [1, 2, 3, 4, 5].map((n) => async () => n);
    expect(await pooled(tasks, 2)).toEqual([1, 2, 3, 4, 5]);
  });

  it('never exceeds the concurrency limit', async () => {
    let active = 0;
    let peak = 0;
    const tasks = Array.from({ length: 8 }, () => async () => {
      active += 1; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return true;
    });
    await pooled(tasks, 3);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it('handles an empty task list', async () => {
    expect(await pooled([], 4)).toEqual([]);
  });
});

describe('summarise', () => {
  it('counts states and finds the oldest fetch', () => {
    const summary = summarise([
      { state: 'ok', fetchedAt: 300 },
      { state: 'cached', fetchedAt: 100 },
      { state: 'failed', fetchedAt: null }
    ]);
    expect(summary).toMatchObject({ ok: 1, cached: 1, failed: 1, total: 3, oldestFetch: 100 });
  });
});

describe('loadCorpus resilience', () => {
  const sources = [
    { id: 'good', name: 'Good', feed: 'https://good.test/f', weight: 5 },
    { id: 'bad', name: 'Bad', feed: 'https://bad.test/f', weight: 5 }
  ];

  const okItems = [{
    title: 'A story', link: 'https://good.test/1',
    description: 'Body', pubDate: 'Tue, 23 Dec 2026 10:00:00 +0000'
  }];

  it('keeps serving the working source when another one fails', async () => {
    vi.spyOn(providers, 'fetchSourceItems').mockImplementation(async (source) => {
      if (source.id === 'bad') throw new Error('gateway 522');
      return { items: okItems, provider: 'rss2json' };
    });

    const result = await loadCorpus({ sources, force: true });
    expect(result.articles).toHaveLength(1);
    expect(result.statuses.find((s) => s.id === 'bad').state).toBe('failed');
    expect(result.statuses.find((s) => s.id === 'good').state).toBe('ok');
  });

  // The whole point of the cache: a publisher being down must not blank it out.
  it('falls back to the cached copy of a failing source', async () => {
    writeFeed('bad', [{
      id: 'https://bad.test/old', title: 'Cached story', url: 'https://bad.test/old',
      summary: '', publishedAt: 1, sourceId: 'bad', sourceName: 'Bad', sourceWeight: 5, topics: ['company']
    }], Date.now() - 60 * 60 * 1000);

    vi.spyOn(providers, 'fetchSourceItems').mockRejectedValue(new Error('down'));

    const result = await loadCorpus({ sources, force: true });
    expect(result.articles.map((a) => a.title)).toContain('Cached story');
    expect(result.statuses.find((s) => s.id === 'bad').state).toBe('cached');
  });

  it('serves a fresh cache without hitting the network at all', async () => {
    const spy = vi.spyOn(providers, 'fetchSourceItems').mockResolvedValue({ items: okItems, provider: 'x' });
    const fresh = [{
      id: 'https://good.test/c', title: 'Fresh cached', url: 'https://good.test/c',
      summary: '', publishedAt: 2, sourceId: 'good', sourceName: 'Good', sourceWeight: 5, topics: ['company']
    }];
    writeFeed('good', fresh, Date.now());
    writeFeed('bad', fresh, Date.now());

    const result = await loadCorpus({ sources, force: false });
    expect(spy).not.toHaveBeenCalled();
    expect(result.articles.length).toBeGreaterThan(0);
  });

  it('paints from cache before the network resolves', async () => {
    writeFeed('good', [{
      id: 'https://good.test/c', title: 'Cached', url: 'https://good.test/c',
      summary: '', publishedAt: 2, sourceId: 'good', sourceName: 'Good', sourceWeight: 5, topics: ['company']
    }], Date.now() - 60 * 60 * 1000);
    vi.spyOn(providers, 'fetchSourceItems').mockResolvedValue({ items: okItems, provider: 'x' });

    const onPartial = vi.fn();
    await loadCorpus({ sources, force: true, onPartial });
    expect(onPartial).toHaveBeenCalledOnce();
    expect(onPartial.mock.calls[0][0].articles.map((a) => a.title)).toContain('Cached');
  });

  it('reports every source failed when there is no cache at all', async () => {
    vi.spyOn(providers, 'fetchSourceItems').mockRejectedValue(new Error('down'));
    const result = await loadCorpus({ sources, force: true });
    expect(result.articles).toEqual([]);
    expect(result.statuses.every((s) => s.state === 'failed')).toBe(true);
  });
});
