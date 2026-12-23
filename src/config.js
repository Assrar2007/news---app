/**
 * Application configuration.
 *
 * Every source here is a publicly advertised RSS/Atom feed offered by the
 * publisher for syndication. We never scrape article bodies: we display only
 * the headline, the publisher-supplied excerpt, the publisher-supplied image
 * and a prominent link back to the original reporting.
 */

export const APP_NAME = 'Apple & Mac News';

/**
 * Curated Apple/Mac sources.
 *
 * `weight` nudges ranking when two stories are equally fresh. It encodes
 * "how close to the primary source" a publisher is -- Apple's own Newsroom
 * outranks aggregation. It is NOT an editorial quality judgement.
 *
 * `homepage` is used for attribution links.
 */
export const SOURCES = [
  {
    id: 'apple-newsroom',
    name: 'Apple Newsroom',
    homepage: 'https://www.apple.com/newsroom/',
    feed: 'https://www.apple.com/newsroom/rss-feed.rss',
    weight: 10,
    kind: 'official'
  },
  {
    id: 'apple-developer',
    name: 'Apple Developer News',
    homepage: 'https://developer.apple.com/news/',
    feed: 'https://developer.apple.com/news/rss/news.rss',
    weight: 9,
    kind: 'official'
  },
  {
    id: 'macrumors',
    name: 'MacRumors',
    homepage: 'https://www.macrumors.com/',
    feed: 'https://feeds.macrumors.com/MacRumors-All',
    weight: 6,
    kind: 'press'
  },
  {
    id: '9to5mac',
    name: '9to5Mac',
    homepage: 'https://9to5mac.com/',
    feed: 'https://9to5mac.com/feed/',
    weight: 6,
    kind: 'press'
  },
  {
    id: 'appleinsider',
    name: 'AppleInsider',
    homepage: 'https://appleinsider.com/',
    feed: 'https://appleinsider.com/rss/news/',
    weight: 5,
    kind: 'press'
  },
  {
    id: 'macworld',
    name: 'Macworld',
    homepage: 'https://www.macworld.com/',
    feed: 'https://www.macworld.com/feed',
    weight: 5,
    kind: 'press'
  },
  {
    id: 'cultofmac',
    name: 'Cult of Mac',
    homepage: 'https://www.cultofmac.com/',
    feed: 'https://www.cultofmac.com/feed',
    weight: 4,
    kind: 'press'
  },
  {
    id: 'techcrunch-apple',
    name: 'TechCrunch (Apple)',
    homepage: 'https://techcrunch.com/tag/apple/',
    feed: 'https://techcrunch.com/tag/apple/feed/',
    weight: 5,
    kind: 'press'
  },
  {
    id: 'sixcolors',
    name: 'Six Colors',
    homepage: 'https://sixcolors.com/',
    feed: 'https://sixcolors.com/feed/',
    weight: 4,
    kind: 'analysis'
  },
  {
    id: 'daringfireball',
    name: 'Daring Fireball',
    homepage: 'https://daringfireball.net/',
    feed: 'https://daringfireball.net/feeds/main',
    weight: 4,
    kind: 'analysis'
  }
];

/** Topic sections shown in the UI, in display order. */
export const TOPICS = [
  { id: 'top', label: 'Top Stories' },
  { id: 'latest', label: 'Latest' },
  { id: 'products', label: 'Products' },
  { id: 'software', label: 'Software' },
  { id: 'services', label: 'Services' },
  { id: 'company', label: 'Company' },
  { id: 'developer', label: 'Developer' },
  { id: 'reviews', label: 'Reviews & Deals' }
];

/** Feed fetch + cache tuning. */
export const FETCH = {
  /** Items requested per feed from the provider. */
  itemsPerFeed: 40,
  /** Hard timeout for a single provider attempt. */
  timeoutMs: 12000,
  /** How long a cached feed is considered fresh. */
  freshMs: 10 * 60 * 1000,
  /** After this, a cached feed is too old to display without warning. */
  staleMs: 6 * 60 * 60 * 1000,
  /** Max concurrent feed requests, to stay polite to the provider. */
  concurrency: 4
};

export const STORAGE_PREFIX = 'amn:v2:';
