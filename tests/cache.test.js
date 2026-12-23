import { describe, it, expect, beforeEach } from 'vitest';
import { readFeed, writeFeed, freshnessOf, clearFeeds, Freshness } from '../src/core/cache.js';
import { FETCH } from '../src/config.js';

beforeEach(() => { window.localStorage.clear(); });

describe('feed cache', () => {
  it('round-trips articles', () => {
    writeFeed('mac', [{ id: 'a' }], 123);
    expect(readFeed('mac')).toEqual({ articles: [{ id: 'a' }], fetchedAt: 123 });
  });

  it('returns null for an unknown feed', () => {
    expect(readFeed('nope')).toBeNull();
  });

  it('rejects a malformed entry instead of returning junk', () => {
    window.localStorage.setItem('amn:v2:feed:bad', '{"articles":"not an array"}');
    expect(readFeed('bad')).toBeNull();
    window.localStorage.setItem('amn:v2:feed:bad2', 'not json at all');
    expect(readFeed('bad2')).toBeNull();
  });

  it('clears only feed keys', () => {
    writeFeed('mac', [{ id: 'a' }]);
    window.localStorage.setItem('amn:v2:saved', '[]');
    clearFeeds();
    expect(readFeed('mac')).toBeNull();
    expect(window.localStorage.getItem('amn:v2:saved')).toBe('[]');
  });
});

describe('freshnessOf', () => {
  const now = 1_000_000_000;
  it('is fresh inside the fresh window', () =>
    expect(freshnessOf({ fetchedAt: now - 1000, articles: [] }, now)).toBe(Freshness.FRESH));
  it('is stale past the fresh window', () =>
    expect(freshnessOf({ fetchedAt: now - FETCH.freshMs - 1, articles: [] }, now)).toBe(Freshness.STALE));
  it('is expired past the stale window', () =>
    expect(freshnessOf({ fetchedAt: now - FETCH.staleMs - 1, articles: [] }, now)).toBe(Freshness.EXPIRED));
  it('treats a missing entry as expired', () =>
    expect(freshnessOf(null, now)).toBe(Freshness.EXPIRED));
});
