import { describe, it, expect } from 'vitest';
import { parseFeedDate, relativeTime, isoTime, absoluteTime } from '../src/util/time.js';

describe('parseFeedDate', () => {
  it('parses RFC 822', () =>
    expect(parseFeedDate('Tue, 23 Dec 2026 10:00:00 +0000')).toBe(Date.parse('2026-12-23T10:00:00Z')));
  it('parses ISO 8601', () =>
    expect(parseFeedDate('2026-12-23T10:00:00Z')).toBe(Date.parse('2026-12-23T10:00:00Z')));
  it('parses the rss2json "YYYY-MM-DD HH:MM:SS" form as UTC', () =>
    expect(parseFeedDate('2026-12-23 10:00:00')).toBe(Date.parse('2026-12-23T10:00:00Z')));
  it('passes through a numeric timestamp', () =>
    expect(parseFeedDate(1700000000000)).toBe(1700000000000));
  it('returns null rather than NaN or a guess', () => {
    expect(parseFeedDate('not a date')).toBeNull();
    expect(parseFeedDate('')).toBeNull();
    expect(parseFeedDate(null)).toBeNull();
    expect(parseFeedDate({})).toBeNull();
  });
});

describe('relativeTime', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  it('reports hours ago', () =>
    expect(relativeTime(now - 3 * 3600e3, now)).toMatch(/3 hours ago/));
  it('reports days ago', () =>
    expect(relativeTime(now - 2 * 86400e3, now)).toMatch(/2 days ago/));
  it('returns empty for an unusable timestamp', () => {
    expect(relativeTime(null)).toBe('');
    expect(relativeTime(NaN)).toBe('');
  });
});

describe('isoTime / absoluteTime', () => {
  it('formats a valid timestamp', () => {
    expect(isoTime(Date.parse('2026-12-23T10:00:00Z'))).toBe('2026-12-23T10:00:00.000Z');
    expect(absoluteTime(Date.parse('2026-12-23T10:00:00Z'))).toBeTruthy();
  });
  it('returns empty for an unusable timestamp', () => {
    expect(isoTime(null)).toBe('');
    expect(absoluteTime(undefined)).toBe('');
  });
});
