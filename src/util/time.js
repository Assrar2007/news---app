/** Date/time formatting helpers. */

const RTF = typeof Intl !== 'undefined' && Intl.RelativeTimeFormat
  ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  : null;

const UNITS = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000]
];

/**
 * "3 hours ago" / "in 2 days". Returns '' for an unusable timestamp.
 * @param {number|null|undefined} ts epoch millis
 * @param {number} [now]
 * @returns {string}
 */
export function relativeTime(ts, now = Date.now()) {
  if (!Number.isFinite(ts)) return '';
  const diff = ts - now;
  const abs = Math.abs(diff);
  if (abs < 45 * 1000) return RTF ? RTF.format(0, 'second').replace('in 0 seconds', 'just now') : 'just now';
  for (const [unit, ms] of UNITS) {
    if (abs >= ms) {
      const value = Math.round(diff / ms);
      return RTF ? RTF.format(value, unit) : `${Math.abs(value)} ${unit}${Math.abs(value) === 1 ? '' : 's'} ${diff < 0 ? 'ago' : 'from now'}`;
    }
  }
  return 'just now';
}

/**
 * Absolute, locale-aware timestamp for tooltips and <time> titles.
 * @param {number|null|undefined} ts
 * @returns {string}
 */
export function absoluteTime(ts) {
  if (!Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

/**
 * ISO 8601 string for the datetime attribute, or '' if unusable.
 * @param {number|null|undefined} ts
 * @returns {string}
 */
export function isoTime(ts) {
  if (!Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toISOString();
  } catch {
    return '';
  }
}

/**
 * Parses a feed date string defensively. Feeds carry RFC 822, ISO 8601 and
 * the non-standard "YYYY-MM-DD HH:MM:SS" that rss2json emits.
 * @param {unknown} value
 * @returns {number|null}
 */
export function parseFeedDate(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  // rss2json emits "YYYY-MM-DD HH:MM:SS" with no zone. Date.parse would read
  // that as *local* time, which shifts every timestamp by the reader's offset,
  // so normalise it to UTC explicitly before parsing.
  const bare = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(raw);
  const ts = bare ? Date.parse(`${bare[1]}T${bare[2]}Z`) : Date.parse(raw);
  return Number.isNaN(ts) ? null : ts;
}
