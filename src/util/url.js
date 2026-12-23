/**
 * URL safety helpers.
 *
 * Feed content is third-party and untrusted. Any URL that reaches an `href`
 * or `src` attribute must pass through here first, so that a malicious or
 * compromised feed cannot inject `javascript:` or `data:` URLs.
 */

const SAFE_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Returns an absolute http(s) URL string, or '' if the input is unusable.
 * @param {unknown} value
 * @param {string} [base]
 * @returns {string}
 */
export function safeUrl(value, base) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  let parsed;
  try {
    parsed = base ? new URL(raw, base) : new URL(raw);
  } catch {
    return '';
  }
  if (!SAFE_PROTOCOLS.has(parsed.protocol)) return '';
  return parsed.href;
}

/**
 * Upgrades a known-safe http URL to https where the host is known to serve it.
 * Mixed content is blocked on our https origin, so an http image is dead weight.
 * @param {string} url
 * @returns {string}
 */
export function preferHttps(url) {
  if (!url) return '';
  return url.startsWith('http://') ? 'https://' + url.slice('http://'.length) : url;
}

/**
 * The registrable-ish hostname of a URL, for display ("9to5mac.com").
 * @param {string} url
 * @returns {string}
 */
export function hostOf(url) {
  const safe = safeUrl(url);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * A stable identity for an article, used for dedupe and for storage keys.
 * Strips tracking parameters and fragments so the same story shared with
 * different UTM tags collapses to one entry.
 * @param {string} url
 * @returns {string}
 */
export function canonicalUrl(url) {
  const safe = safeUrl(url);
  if (!safe) return '';
  let u;
  try {
    u = new URL(safe);
  } catch {
    return '';
  }
  u.hash = '';
  const drop = [];
  u.searchParams.forEach((_, key) => {
    if (/^(utm_|ref$|ref_|fbclid$|gclid$|mc_cid$|mc_eid$|at_)/i.test(key)) drop.push(key);
  });
  drop.forEach((key) => u.searchParams.delete(key));
  u.hostname = u.hostname.replace(/^www\./, '');
  let out = u.href;
  if (out.endsWith('?')) out = out.slice(0, -1);
  if (out.endsWith('/') && u.pathname !== '/') out = out.slice(0, -1);
  return out;
}
