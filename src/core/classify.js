/**
 * Rule-based topic classification.
 *
 * This is deliberately transparent keyword matching rather than a model:
 * every assignment is explainable, deterministic and testable, and it cannot
 * invent facts about an article. Articles that match nothing fall back to
 * 'company', and an article may belong to several topics.
 */

/** @type {Array<{topic: string, patterns: RegExp[]}>} */
const RULES = [
  {
    topic: 'products',
    patterns: [
      /\b(iphone|ipad|mac ?book|imac|mac mini|mac studio|mac pro|apple watch|airpods|vision pro|apple tv|homepod|airtag|magic (keyboard|mouse|trackpad)|studio display|pro display)\b/i,
      /\b(m[1-9]\s?(pro|max|ultra)?|a1[0-9]\s?(pro|bionic)?)\b/i,
      /\b(hardware|chip|silicon|battery|display|camera)\b/i
    ]
  },
  {
    topic: 'software',
    patterns: [
      /\b(ios|ipados|macos|watchos|tvos|visionos|audioos)\s?\d*/i,
      /\b(beta|release candidate|update|firmware|software update|bug fix|patch)\b/i,
      /\b(sequoia|sonoma|ventura|monterey|tahoe)\b/i
    ]
  },
  {
    topic: 'services',
    patterns: [
      /\bapple (music|tv\+|arcade|news\+?|fitness\+?|pay|card|one|books|podcasts|maps|icloud)\b/i,
      /\b(icloud|app store|subscription|streaming|siri|apple intelligence)\b/i
    ]
  },
  {
    topic: 'company',
    patterns: [
      /\b(earnings|revenue|quarterly|antitrust|lawsuit|regulator|eu |dma|ftc|doj|tariff|supply chain|foxconn|tim cook|shareholder|acquisition|layoff)\b/i,
      /\b(stock|market cap|investor)\b/i
    ]
  },
  {
    topic: 'developer',
    patterns: [
      /\b(xcode|swift|swiftui|objective-c|wwdc|sdk|api|testflight|app review|developer program|framework)\b/i
    ]
  },
  {
    topic: 'reviews',
    patterns: [
      /\b(review|hands-on|first look|deal|discount|sale|best (buy|price)|% off|roundup|comparison|vs\.?)\b/i
    ]
  }
];

/**
 * Returns the set of topic ids an article belongs to.
 * @param {{title?: string, summary?: string}} article
 * @returns {string[]}
 */
export function classify(article) {
  const haystack = `${article?.title || ''} ${article?.summary || ''}`;
  const topics = [];
  for (const rule of RULES) {
    if (rule.patterns.some((re) => re.test(haystack))) topics.push(rule.topic);
  }
  return topics.length ? topics : ['company'];
}

/** The topic ids this module can produce. */
export const TOPIC_IDS = RULES.map((r) => r.topic);
