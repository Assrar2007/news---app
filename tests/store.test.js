import { describe, it, expect, beforeEach } from 'vitest';
import {
  getSaved, isSaved, toggleSaved, clearSaved,
  getHistory, recordRead, hasRead, clearHistory,
  getPrefs, setPrefs, toggleSource
} from '../src/core/store.js';

const article = (id) => ({ id, title: `Story ${id}`, url: id });

beforeEach(() => { window.localStorage.clear(); });

describe('saved articles', () => {
  it('toggles on and off', () => {
    expect(toggleSaved(article('a'))).toBe(true);
    expect(isSaved('a')).toBe(true);
    expect(toggleSaved(article('a'))).toBe(false);
    expect(isSaved('a')).toBe(false);
  });

  it('keeps the newest save first', () => {
    toggleSaved(article('a'));
    toggleSaved(article('b'));
    expect(getSaved().map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('stamps savedAt', () => {
    toggleSaved(article('a'));
    expect(getSaved()[0].savedAt).toBeTypeOf('number');
  });

  it('ignores an article with no id', () => {
    expect(toggleSaved({})).toBe(false);
    expect(getSaved()).toHaveLength(0);
  });

  it('clears', () => {
    toggleSaved(article('a'));
    clearSaved();
    expect(getSaved()).toEqual([]);
  });

  it('survives corrupt stored JSON', () => {
    window.localStorage.setItem('amn:v2:saved', '{not json');
    expect(getSaved()).toEqual([]);
  });
});

describe('reading history', () => {
  it('records and detects reads', () => {
    recordRead(article('a'));
    expect(hasRead('a')).toBe(true);
    expect(hasRead('b')).toBe(false);
  });

  it('moves a re-read article to the front without duplicating it', () => {
    recordRead(article('a'));
    recordRead(article('b'));
    recordRead(article('a'));
    expect(getHistory().map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('caps the history length', () => {
    for (let i = 0; i < 250; i += 1) recordRead(article(`a${i}`));
    expect(getHistory().length).toBe(200);
  });

  it('clears', () => {
    recordRead(article('a'));
    clearHistory();
    expect(getHistory()).toEqual([]);
  });
});

describe('preferences', () => {
  it('returns sane defaults', () => {
    expect(getPrefs()).toEqual({ theme: 'system', mutedSources: [], density: 'comfortable' });
  });

  it('merges a partial update', () => {
    setPrefs({ theme: 'dark' });
    const prefs = getPrefs();
    expect(prefs.theme).toBe('dark');
    expect(prefs.density).toBe('comfortable');
  });

  it('toggles a source on and off', () => {
    expect(toggleSource('mac').mutedSources).toContain('mac');
    expect(toggleSource('mac').mutedSources).not.toContain('mac');
  });

  it('repairs a corrupt mutedSources value', () => {
    window.localStorage.setItem('amn:v2:prefs', JSON.stringify({ mutedSources: 'oops' }));
    expect(getPrefs().mutedSources).toEqual([]);
  });
});
