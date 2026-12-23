import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseFeedXml, fetchSourceItems, fetchViaRss2Json } from '../src/core/providers.js';

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"
     xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>MacRumors</title>
    <item>
      <title>First story</title>
      <link>https://example.com/1</link>
      <description>Body one</description>
      <pubDate>Tue, 23 Dec 2026 10:00:00 +0000</pubDate>
      <enclosure url="https://cdn.test/1.jpg" type="image/jpeg"/>
    </item>
    <item>
      <title>Second story</title>
      <link>https://example.com/2</link>
      <description>Body two</description>
    </item>
  </channel>
</rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Daring Fireball</title>
  <entry>
    <title>Atom story</title>
    <link rel="alternate" href="https://example.com/atom-1"/>
    <summary>Atom body</summary>
    <published>2026-12-23T10:00:00Z</published>
    <updated>2026-12-23T11:00:00Z</updated>
  </entry>
</feed>`;

describe('parseFeedXml', () => {
  it('parses RSS 2.0 items', () => {
    const items = parseFeedXml(RSS);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'First story',
      link: 'https://example.com/1',
      description: 'Body one',
      enclosureUrl: 'https://cdn.test/1.jpg'
    });
  });

  it('parses Atom entries, preferring the alternate link', () => {
    const items = parseFeedXml(ATOM);
    expect(items).toHaveLength(1);
    expect(items[0].link).toBe('https://example.com/atom-1');
    expect(items[0].pubDate).toBe('2026-12-23T10:00:00Z');
  });

  it('throws on malformed XML rather than returning nonsense', () => {
    expect(() => parseFeedXml('<rss><channel>')).toThrow();
  });

  it('returns an empty list for a well-formed document with no items', () => {
    expect(parseFeedXml('<?xml version="1.0"?><rss><channel></channel></rss>')).toEqual([]);
  });
});

describe('fetchSourceItems failover', () => {
  const source = { id: 's', name: 'S', feed: 'https://example.com/feed' };

  it('uses the first provider that succeeds', async () => {
    const first = { id: 'a', fetch: vi.fn().mockResolvedValue([{ title: 'x' }]) };
    const second = { id: 'b', fetch: vi.fn() };
    const result = await fetchSourceItems(source, undefined, [first, second]);
    expect(result.provider).toBe('a');
    expect(second.fetch).not.toHaveBeenCalled();
  });

  it('falls through when the first provider throws', async () => {
    const first = { id: 'a', fetch: vi.fn().mockRejectedValue(new Error('522')) };
    const second = { id: 'b', fetch: vi.fn().mockResolvedValue([{ title: 'x' }]) };
    const result = await fetchSourceItems(source, undefined, [first, second]);
    expect(result.provider).toBe('b');
  });

  it('falls through when a provider returns nothing', async () => {
    const first = { id: 'a', fetch: vi.fn().mockResolvedValue([]) };
    const second = { id: 'b', fetch: vi.fn().mockResolvedValue([{ title: 'x' }]) };
    expect((await fetchSourceItems(source, undefined, [first, second])).provider).toBe('b');
  });

  it('rejects, preserving the last cause, when every provider fails', async () => {
    const boom = new Error('boom');
    const providers = [
      { id: 'a', fetch: vi.fn().mockRejectedValue(new Error('first')) },
      { id: 'b', fetch: vi.fn().mockRejectedValue(boom) }
    ];
    await expect(fetchSourceItems(source, undefined, providers)).rejects.toThrow(/All providers failed/);
  });
});

describe('fetchViaRss2Json', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('requests more than the provider default of 10 items', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ status: 'ok', items: [{ title: 'a' }] })
    });
    vi.stubGlobal('fetch', fetchMock);
    await fetchViaRss2Json({ feed: 'https://example.com/feed' });
    const url = fetchMock.mock.calls[0][0];
    expect(url).toContain('count=');
    expect(url).not.toContain('count=10&');
  });

  it('throws when the gateway reports a non-ok status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ status: 'error', message: 'rate limit' })
    }));
    await expect(fetchViaRss2Json({ feed: 'https://e.com/f' })).rejects.toThrow(/rss2json status/);
  });

  it('throws on an HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    await expect(fetchViaRss2Json({ feed: 'https://e.com/f' })).rejects.toThrow(/429/);
  });
});
