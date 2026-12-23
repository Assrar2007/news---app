/**
 * Router tests. app.js is imported for parseHash only; start() is never
 * called, so no feed request or timer is created.
 */
import { describe, it, expect } from 'vitest';
import { parseHash } from '../src/app.js';

describe('parseHash', () => {
  it.each([
    ['', 'top'],
    ['#', 'top'],
    ['#/', 'top'],
    ['#/top', 'top'],
    ['#/latest', 'latest'],
    ['#/saved', 'saved'],
    ['#/history', 'history']
  ])('maps %s to the %s route', (hash, name) => {
    expect(parseHash(hash).name).toBe(name);
  });

  it('reads a topic id', () => {
    expect(parseHash('#/topic/software')).toEqual({ name: 'topic', params: { topic: 'software' } });
  });

  it('reads a source id', () => {
    expect(parseHash('#/source/9to5mac').params.source).toBe('9to5mac');
  });

  it('reads a search query, decoded', () => {
    expect(parseHash('#/search?q=vision%20pro').params.q).toBe('vision pro');
  });

  it('decodes an article id that is itself a URL', () => {
    const id = 'https://example.com/a?b=1';
    expect(parseHash(`#/article/${encodeURIComponent(id)}`).params.id).toBe(id);
  });

  it('falls back to top for an unknown route', () => {
    expect(parseHash('#/nonsense/deep').name).toBe('top');
  });

  it('handles a missing search query', () => {
    expect(parseHash('#/search').params.q).toBe('');
  });
});
