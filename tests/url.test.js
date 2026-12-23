import { describe, it, expect } from 'vitest';
import { safeUrl, canonicalUrl, hostOf, preferHttps } from '../src/util/url.js';

describe('safeUrl', () => {
  it('accepts http and https', () => {
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeUrl('http://example.com/a')).toBe('http://example.com/a');
  });

  // This is the core XSS guard: feed content must never reach href/src
  // with a scripting scheme.
  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '  javascript:alert(1)  ',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd'
  ])('rejects %s', (hostile) => {
    expect(safeUrl(hostile)).toBe('');
  });

  it('rejects non-strings and junk', () => {
    expect(safeUrl(null)).toBe('');
    expect(safeUrl(42)).toBe('');
    expect(safeUrl('')).toBe('');
    expect(safeUrl('not a url')).toBe('');
  });

  it('resolves relative URLs against a base', () => {
    expect(safeUrl('/img.png', 'https://example.com/post')).toBe('https://example.com/img.png');
  });
});

describe('canonicalUrl', () => {
  it('strips tracking parameters, fragments and www', () => {
    expect(canonicalUrl('https://www.example.com/post?utm_source=rss&utm_medium=feed#top'))
      .toBe('https://example.com/post');
  });

  it('keeps meaningful query parameters', () => {
    expect(canonicalUrl('https://example.com/p?id=7&utm_source=x')).toBe('https://example.com/p?id=7');
  });

  it('collapses a trailing slash but keeps the root', () => {
    expect(canonicalUrl('https://example.com/a/')).toBe('https://example.com/a');
    expect(canonicalUrl('https://example.com/')).toBe('https://example.com/');
  });

  it('returns empty for an unsafe URL', () => {
    expect(canonicalUrl('javascript:alert(1)')).toBe('');
  });
});

describe('hostOf / preferHttps', () => {
  it('strips www', () => expect(hostOf('https://www.9to5mac.com/x')).toBe('9to5mac.com'));
  it('upgrades http to https', () =>
    expect(preferHttps('http://a.com/i.png')).toBe('https://a.com/i.png'));
  it('leaves https alone', () =>
    expect(preferHttps('https://a.com/i.png')).toBe('https://a.com/i.png'));
});
