import { describe, it, expect } from 'vitest';
import { classify, TOPIC_IDS } from '../src/core/classify.js';

describe('classify', () => {
  it.each([
    ['Apple unveils the M5 MacBook Pro', 'products'],
    ['iOS 27 beta 3 released to developers', 'software'],
    ['Apple Music gains a new playlist feature', 'services'],
    ['Apple reports record Q1 earnings', 'company'],
    ['Xcode 18 adds a new SwiftUI preview', 'developer'],
    ['Review: the AirPods Pro 4 are a modest upgrade', 'reviews']
  ])('puts %s in %s', (title, topic) => {
    expect(classify({ title, summary: '' })).toContain(topic);
  });

  it('can assign several topics to one story', () => {
    const topics = classify({ title: 'Review: iOS 27 on the iPhone 18 Pro', summary: '' });
    expect(topics.length).toBeGreaterThan(1);
  });

  it('falls back to company rather than returning nothing', () => {
    expect(classify({ title: 'An unremarkable headline', summary: '' })).toEqual(['company']);
  });

  it('handles missing input without throwing', () => {
    expect(classify(undefined)).toEqual(['company']);
    expect(classify({})).toEqual(['company']);
  });

  it('only ever emits known topic ids', () => {
    const topics = classify({ title: 'iPhone 18 review and iOS 27 deal', summary: 'Xcode' });
    topics.forEach((t) => expect(TOPIC_IDS).toContain(t));
  });
});
