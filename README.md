# Apple &amp; Mac News

A fast, readable Apple and Mac news reader. It gathers reporting from ten
publishers' own RSS feeds, de-duplicates it, sorts it, and presents it with
clear attribution and a link to every original story.

**Live:** <https://assrar2007.github.io/news---app/>

It is a static site with **no build step and no runtime dependencies** — plain
ES modules, served directly by GitHub Pages.

---

## Features

**Reading**
- Top Stories ranked by recency with a lift for primary sources, plus a
  Latest view sorted purely by time.
- Topic sections — Products, Software, Services, Company, Developer and
  Reviews &amp; Deals — assigned by transparent keyword rules.
- A reading view for every story with publisher, author, publication time,
  "updated" time where the feed supplies one, and a prominent link to the
  original.
- Instant client-side search over loaded headlines and excerpts, with
  `"quoted phrases"` and AND semantics across terms.
- Per-publisher browsing and the ability to switch any publisher off.

**Personal, and local only**
- Saved articles, reading history (read stories are visually dimmed), theme
  and density preferences.
- All of it lives in `localStorage`. There is no account, no server, no
  analytics and no third-party tracker.

**Interface**
- Light, dark and system themes; every text style meets WCAG AA contrast in
  both (verified — see [Verification](#verification)).
- Responsive from 320 px up, with a wide lead story on larger screens.
- Keyboard shortcuts: `/` focus search, `g t` top, `g s` saved, `g h`
  history, `r` refresh, `Esc` close or clear.
- Skip link, landmark regions, a focus-trapped settings dialog, `aria-live`
  announcements, visible focus rings, and full `prefers-reduced-motion`
  support.
- Loading skeletons and distinct empty, no-results, offline, stale-data and
  total-failure states.
- Installable as a PWA, with the app shell cached for offline reading.

---

## Sourcing and attribution

This app is a reader, not a publisher. The rules it follows:

- Headlines, excerpts, images and timestamps come **verbatim from the
  publisher's own feed**. Nothing is rewritten, and nothing is invented.
- **No summaries are generated.** The reading view shows only the excerpt the
  publisher syndicated, labelled as such.
- **Full article text is never fetched or reproduced.** Every story links out
  to the original.
- The outbound link is the publisher's own URL, exactly as syndicated. (A
  separate canonicalised form is used internally for de-duplication, so we
  never send readers to a URL we rewrote.)
- An item with no usable link is **dropped**, because it cannot be attributed.
- Feeds are polled at most once every 10 minutes per source, with results
  cached locally, to stay well within provider rate limits.

Headlines, excerpts and images remain the copyright of their publishers.

### Sources

| Publisher | Feed |
|---|---|
| [Apple Newsroom](https://www.apple.com/newsroom/) | `apple.com/newsroom/rss-feed.rss` |
| [Apple Developer News](https://developer.apple.com/news/) | `developer.apple.com/news/rss/news.rss` |
| [MacRumors](https://www.macrumors.com/) | `feeds.macrumors.com/MacRumors-All` |
| [9to5Mac](https://9to5mac.com/) | `9to5mac.com/feed/` |
| [AppleInsider](https://appleinsider.com/) | `appleinsider.com/rss/news/` |
| [Macworld](https://www.macworld.com/) | `macworld.com/feed` |
| [Cult of Mac](https://www.cultofmac.com/) | `cultofmac.com/feed` |
| [TechCrunch (Apple)](https://techcrunch.com/tag/apple/) | `techcrunch.com/tag/apple/feed/` |
| [Six Colors](https://sixcolors.com/) | `sixcolors.com/feed/` |
| [Daring Fireball](https://daringfireball.net/) | `daringfireball.net/feeds/main` |

Edit `SOURCES` in [`src/config.js`](src/config.js) to change this list.

---

## How feeds are fetched

GitHub Pages serves static files only, so there is no server of ours to proxy
RSS through — and publishers' feeds do not send CORS headers. The app
therefore uses a public RSS-to-JSON gateway:

| Provider | Role | Measured (Dec 2026) |
|---|---|---|
| [rss2json](https://rss2json.com/) | primary | HTTP 200, ~0.3 s, correct CORS headers |
| [AllOrigins](https://allorigins.win/) | fallback (raw XML, parsed in-browser) | intermittent — observed both 200 and 522 |

Both are free and **keyless**, so no secret ever reaches browser code. Two
details worth knowing:

- rss2json defaults to **10 items per feed**; the app passes `count` to raise
  that. Without it the feed looks sparse for no obvious reason.
- Public CORS proxies are unreliable as a class. While building this,
  AllOrigins returned 522, corsproxy.io returned 403 and codetabs returned
  521. The app is built to degrade rather than break: see below.

### If you want a backend

Static hosting cannot keep an API key secret — anything the browser can read,
a user can read. If you later adopt a provider that requires a key (NewsAPI,
Bing News, a paid RSS service), you **must** put a small proxy in front of it
(Cloudflare Worker, Netlify/Vercel function) holding the key server-side, and
point `src/core/providers.js` at that. Do not commit a key and do not ship one
in client code. GitHub Pages alone cannot do this.

---

## Reliability

Loading uses **stale-while-revalidate** with bounded concurrency:

1. Cached stories render immediately, so a repeat visit paints without waiting
   on the network.
2. Only sources whose cache is older than 10 minutes are refetched, at most
   4 at a time.
3. A source that fails **keeps serving its cached copy**, flagged in the
   status bar as cached rather than silently shown as current.
4. Each source tries rss2json, then AllOrigins, before being marked failed.

One failing publisher therefore never empties the feed, and a total outage
produces an explicit error state rather than a blank page.

---

## Security and privacy

- **No `innerHTML` anywhere.** All rendering goes through the builders in
  [`src/util/dom.js`](src/util/dom.js), which set text via `textContent` and
  attributes via `setAttribute`. Feed content cannot inject markup.
  *(The previous version interpolated feed-supplied URLs straight into an
  `innerHTML` template — a genuine XSS hole. This was the main reason for the
  rewrite.)*
- **URL allowlist.** Every feed-supplied URL passes through `safeUrl()`, which
  accepts only `http:` and `https:`. `javascript:` and `data:` URLs are
  rejected before they can reach an `href` or `src`.
- **Content Security Policy** with `script-src 'self'` and no
  `'unsafe-inline'` for scripts — which is why the bootstrap lives in
  `src/main.js` rather than an inline `<script>`. `connect-src` is limited to
  the two feed gateways.
- `referrerpolicy="no-referrer"` on article images and a page-level
  `no-referrer` policy, so browsing habits are not leaked to publisher CDNs.
- `rel="noopener noreferrer"` on every outbound link.
- No secrets in the repository or in browser code; CI checks for them.

---

## Getting started

```bash
git clone https://github.com/Assrar2007/news---app.git
cd news---app
npm install     # dev dependencies only (vitest, jsdom) — nothing ships
npm run serve   # http://localhost:5173
```

A real HTTP origin is required: ES modules and service workers do not work
over `file://`.

| Command | What it does |
|---|---|
| `npm run serve` | Static dev server on port 5173 |
| `npm test` | Unit tests (Vitest) |
| `npm run test:watch` | Tests in watch mode |
| `npm run coverage` | Coverage report |
| `npm run check` | Static consistency checks (see below) |

### Configuration

| Where | What |
|---|---|
| `SOURCES` in `src/config.js` | Publishers, feed URLs, ranking weight |
| `TOPICS` in `src/config.js` | Section list and labels |
| `FETCH` in `src/config.js` | Items per feed, timeout, cache TTLs, concurrency |
| `RULES` in `src/core/classify.js` | Topic keyword rules |

---

## Architecture

```
index.html              app shell, CSP, static markup
src/
  main.js               entry point (separate file so CSP needs no 'unsafe-inline')
  app.js                state, hash router, rendering, events
  config.js             sources, topics, fetch tuning
  core/
    providers.js        rss2json + AllOrigins, XML/Atom parsing, failover
    feedService.js      stale-while-revalidate orchestration, concurrency pool
    normalize.js        raw feed item -> Article; dedupe; ranking
    classify.js         rule-based topic assignment
    search.js           query parsing, scoring, filtering
    cache.js            localStorage feed cache with freshness states
    store.js            saved, history, preferences
  ui/
    card.js             article cards, skeletons, state surfaces
    reader.js           reading view and provenance block
    panel.js            focus-trapped settings dialog
    icons.js            inline SVG icons
  util/
    dom.js              safe element builders, HTML-to-text
    url.js              URL allowlist and canonicalisation
    time.js             feed date parsing, relative/absolute formatting
sw.js                   service worker (app shell only)
scripts/check-build.mjs  static consistency checks
tests/                  142 unit tests
```

Routing is hash-based (`#/topic/software`, `#/article/<url>`) because GitHub
Pages cannot rewrite deep paths to `index.html`. Every view is linkable.

### Performance

- Zero runtime dependencies; no bundler; no framework. The whole app is about
  90 KB of uncompressed source.
- Search and filtering run against the in-memory corpus — typing never issues
  a network request.
- Feeds are fetched at most 4 at a time, once per 10 minutes per source, and
  cached across visits.
- Background tabs skip the auto-refresh entirely.
- Images are lazy-loaded with `decoding="async"` and fixed aspect ratios, so
  there is no layout shift; cards use `content-visibility: auto`.
- `preconnect` to the feed gateway while CSS parses.

---

## Testing

```bash
npm test        # 142 tests
npm run check
```

Tests cover the logic layer: URL safety (including hostile-scheme rejection),
normalisation and attribution rules, de-duplication, ranking, search scoring,
topic classification, date parsing, the cache's freshness states, the
preferences store, provider failover, the concurrency pool, feed-service
resilience, DOM-builder escaping, and routing.

`npm run check` is the stand-in for a build. Because there is no bundler,
nothing else would catch a module renamed but left stale in the service
worker's precache list, a missing asset, a broken relative import or a
committed credential — all invisible in development and broken only for users
offline. It exits non-zero on any of these.

`tests/setup.js` installs an in-memory `Storage`: Node 22 ships an
experimental `globalThis.localStorage` that resolves to `undefined` without
`--localstorage-file` and shadows the one jsdom would provide.

---

## Deployment

GitHub Pages builds from the **`main` branch, root directory** (classic Pages,
no Actions deploy step). Because there is no build output, deploying is just:

```bash
git push origin main
```

Pages publishes within a minute or so. `.github/workflows/ci.yml` runs the
tests and static checks on every push and pull request; it does **not** deploy,
so the existing Pages setup is untouched.

Nothing under `node_modules/` is committed, and no build artefact needs to be.

---

## Verification

Checked on the live and local builds while building this:

- 142/142 unit tests pass; `npm run check` passes (and was confirmed to fail
  on a deliberately broken precache entry).
- End-to-end in-browser: 367 stories loaded from all 10 sources; search,
  topic filtering, routing, reading view, save/unsave, reading history,
  source muting, theme switching and the settings dialog all exercised.
- Contrast audited programmatically in both themes after a clean load — every
  sampled text style passes WCAG AA (lowest measured 5.4:1).
- Mobile (375 × 812) and desktop layouts checked.
- Deployed and re-checked on the live site: CI green, Pages rebuilt, 367
  stories serving from all 10 sources.

### Known limitations

- **Offline mode is unconfirmed in a normal browser.** The embedded preview
  browser used during development refuses service worker registration, on
  both `localhost` and the live HTTPS origin, with
  `An unknown error occurred when fetching the script`.

  This was isolated rather than assumed. GitHub Pages serves `sw.js` over
  HTTPS with `Content-Type: application/javascript`, from the same origin and
  within scope, so the real prerequisites are met. To rule out this project's
  own Content Security Policy, a probe page carrying **no CSP at all**
  registered the same worker and failed with a byte-identical error. That
  excludes both the application code and the CSP, leaving the preview
  browser's own sandbox as the cause.

  What remains unverified is the positive case: that registration *succeeds*
  elsewhere. Open the live site in a regular browser and check
  DevTools → Application → Service Workers to close the gap.
- The app depends on third-party CORS gateways, which are free and
  occasionally unavailable. The cache and failover limit the damage but cannot
  eliminate it. A self-hosted proxy would be the robust fix.
- Breaking-news push notifications are **not** implemented. Web Push needs a
  server to hold VAPID keys and send messages; GitHub Pages cannot host one,
  so claiming the feature would be dishonest. The app auto-refreshes every 10
  minutes while visible instead.
- Topic classification is keyword-based, so an occasional story lands in a
  less apt section. It is deliberately transparent and auditable rather than
  opaque.
- Search covers only stories currently loaded from enabled sources, not a
  historical archive.
- Publishers can change or withdraw feed URLs at any time; The Verge's Apple
  feed returned 404 during this work and was excluded for that reason.

---

## License

Application code is available under the MIT License. Article content,
headlines and images belong to their respective publishers and are not covered
by it.
