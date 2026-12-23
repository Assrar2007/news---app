/**
 * Application controller: state, routing, rendering and events.
 *
 * Routes are hash-based because GitHub Pages serves static files only and
 * cannot rewrite deep paths to index.html. Hash routing keeps every view
 * linkable and shareable without any server configuration.
 *
 *   #/top                 top stories
 *   #/latest              newest first
 *   #/topic/<id>          a topic section
 *   #/source/<id>         one publisher
 *   #/search?q=...        search results
 *   #/saved               saved articles
 *   #/history             reading history
 *   #/article/<url>       reading view
 */

import { SOURCES, TOPICS, APP_NAME, FETCH } from './config.js';
import { el, replaceChildren } from './util/dom.js';
import { relativeTime } from './util/time.js';
import { loadCorpus, summarise } from './core/feedService.js';
import { rankTopStories, sortByRecency } from './core/normalize.js';
import { searchArticles } from './core/search.js';
import { getPrefs, setPrefs, getSaved, getHistory, toggleSaved, recordRead } from './core/store.js';
import { articleCard, skeletonGrid, stateView } from './ui/card.js';
import { readerView } from './ui/reader.js';
import { openPanel } from './ui/panel.js';
import { Icon } from './ui/icons.js';

const PAGE_SIZE = 24;

const state = {
  /** @type {any[]} every article we have, before user filters */
  corpus: [],
  /** @type {import('./core/feedService.js').SourceStatus[]} */
  statuses: [],
  route: { name: 'top', params: {} },
  query: '',
  loading: true,
  error: null,
  visible: PAGE_SIZE,
  lastFetch: null,
  online: navigator.onLine
};

/** @type {Record<string, HTMLElement>} */
const dom = {};
let refreshTimer = null;
let searchDebounce = null;

/* ------------------------------------------------------------- bootstrap */

export function start() {
  cacheDom();
  applyTheme();
  wireEvents();
  renderTopics();
  window.addEventListener('hashchange', onRoute);
  onRoute();
  refresh({ initial: true });
  scheduleAutoRefresh();
  registerServiceWorker();
}

function cacheDom() {
  dom.main = document.getElementById('main');
  dom.status = document.getElementById('statusbar');
  dom.topics = document.getElementById('topic-list');
  dom.search = document.getElementById('search-input');
  dom.searchClear = document.getElementById('search-clear');
  dom.refresh = document.getElementById('refresh-btn');
  dom.theme = document.getElementById('theme-btn');
  dom.settings = document.getElementById('settings-btn');
  dom.saved = document.getElementById('saved-btn');
  dom.savedCount = document.getElementById('saved-count');
  dom.offline = document.getElementById('offline-banner');
  dom.live = document.getElementById('live-region');
  dom.sources = document.getElementById('source-credits');
}

/* ----------------------------------------------------------------- theme */

function applyTheme() {
  const { theme, density } = getPrefs();
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.density = density;
  const dark = theme === 'dark'
    || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (dom.theme) {
    replaceChildren(dom.theme, dark ? Icon.sun({ size: 17 }) : Icon.moon({ size: 17 }));
    dom.theme.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  }
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#121110' : '#f6f5f3');
}

function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const next = order[(order.indexOf(getPrefs().theme) + 1) % order.length];
  setPrefs({ theme: next });
  applyTheme();
  announce(`Theme: ${next}`);
}

/* ---------------------------------------------------------------- events */

function wireEvents() {
  dom.search?.addEventListener('input', (event) => {
    const value = event.target.value;
    dom.searchClear.hidden = !value;
    clearTimeout(searchDebounce);
    // Search is purely local, but debouncing still avoids re-rendering the
    // grid on every keystroke.
    searchDebounce = setTimeout(() => {
      state.query = value;
      if (value.trim()) {
        location.hash = `#/search?q=${encodeURIComponent(value.trim())}`;
      } else if (state.route.name === 'search') {
        location.hash = '#/top';
      }
    }, 200);
  });

  dom.searchClear?.addEventListener('click', () => {
    dom.search.value = '';
    dom.searchClear.hidden = true;
    state.query = '';
    dom.search.focus();
    if (state.route.name === 'search') location.hash = '#/top';
  });

  dom.refresh?.addEventListener('click', () => refresh({ force: true }));
  dom.theme?.addEventListener('click', cycleTheme);
  dom.settings?.addEventListener('click', () => openPanel({
    statuses: state.statuses,
    onChange: () => { applyTheme(); render(); updateSavedCount(); },
    onRefresh: () => refresh({ force: true })
  }));

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getPrefs().theme === 'system') applyTheme();
  });

  window.addEventListener('online', () => { state.online = true; updateOffline(); refresh({ force: true }); });
  window.addEventListener('offline', () => { state.online = false; updateOffline(); });

  document.addEventListener('keydown', onShortcut);
}

let pendingG = false;
function onShortcut(event) {
  const target = event.target;
  const typing = target instanceof HTMLElement
    && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

  if (event.key === 'Escape' && typing && target === dom.search) {
    dom.search.value = '';
    dom.searchClear.hidden = true;
    dom.search.blur();
    if (state.route.name === 'search') location.hash = '#/top';
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

  if (pendingG) {
    pendingG = false;
    if (event.key === 't') { location.hash = '#/top'; return; }
    if (event.key === 's') { location.hash = '#/saved'; return; }
    if (event.key === 'h') { location.hash = '#/history'; return; }
  }
  if (event.key === 'g') { pendingG = true; setTimeout(() => { pendingG = false; }, 900); return; }
  if (event.key === '/') { event.preventDefault(); dom.search?.focus(); return; }
  if (event.key === 'r') { refresh({ force: true }); }
}

/* --------------------------------------------------------------- routing */

function parseHash(hash) {
  const raw = (hash || '').replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const segments = path.split('/').filter(Boolean);
  const params = new URLSearchParams(qs || '');
  const [head, tail] = segments;

  switch (head) {
    case 'topic': return { name: 'topic', params: { topic: decodeURIComponent(tail || '') } };
    case 'source': return { name: 'source', params: { source: decodeURIComponent(tail || '') } };
    case 'article': return { name: 'article', params: { id: decodeURIComponent(tail || '') } };
    case 'search': return { name: 'search', params: { q: params.get('q') || '' } };
    case 'saved': return { name: 'saved', params: {} };
    case 'history': return { name: 'history', params: {} };
    case 'latest': return { name: 'latest', params: {} };
    case 'top':
    case undefined:
    case '': return { name: 'top', params: {} };
    default: return { name: 'top', params: {} };
  }
}

function onRoute() {
  state.route = parseHash(location.hash);
  state.visible = PAGE_SIZE;

  // Keep the query, the search field and the route in step. Leaving the
  // search route must clear the query, or the rest of the app keeps behaving
  // as though a search were still active.
  state.query = state.route.name === 'search' ? state.route.params.q : '';
  if (dom.search && dom.search.value !== state.query) {
    dom.search.value = state.query;
  }
  if (dom.searchClear) dom.searchClear.hidden = !state.query;
  renderTopics();
  render();
  document.title = `${routeTitle()} · ${APP_NAME}`;
  if (state.route.name !== 'article') window.scrollTo({ top: 0, behavior: 'auto' });
}

function routeTitle() {
  const { name, params } = state.route;
  if (name === 'search') return `Search: ${params.q}`;
  if (name === 'topic') return TOPICS.find((t) => t.id === params.topic)?.label || params.topic;
  if (name === 'source') return SOURCES.find((s) => s.id === params.source)?.name || params.source;
  if (name === 'article') return currentArticle()?.title || 'Article';
  if (name === 'saved') return 'Saved';
  if (name === 'history') return 'Reading history';
  if (name === 'latest') return 'Latest';
  return 'Top stories';
}

/* ----------------------------------------------------------- data access */

/** Corpus after the user's muted-source preference. */
function visibleCorpus() {
  const muted = new Set(getPrefs().mutedSources);
  return state.corpus.filter((a) => !muted.has(a.sourceId));
}

function currentArticle() {
  const id = state.route.params.id;
  if (!id) return null;
  return state.corpus.find((a) => a.id === id)
    || getSaved().find((a) => a.id === id)
    || getHistory().find((a) => a.id === id)
    || null;
}

/** Resolves the article list for the active route. */
function listForRoute() {
  const { name, params } = state.route;
  const corpus = visibleCorpus();
  switch (name) {
    case 'latest': return sortByRecency(corpus);
    case 'topic': return searchArticles(corpus, { topic: params.topic });
    case 'source': return sortByRecency(corpus.filter((a) => a.sourceId === params.source));
    case 'search': return searchArticles(corpus, { query: params.q });
    case 'saved': return getSaved();
    case 'history': return getHistory();
    case 'top':
    default: return rankTopStories(corpus);
  }
}

/* ------------------------------------------------------------- rendering */

function renderTopics() {
  if (!dom.topics) return;
  const active = state.route;
  const tabs = TOPICS.map((topic) => {
    const href = topic.id === 'top' ? '#/top'
      : topic.id === 'latest' ? '#/latest'
      : `#/topic/${topic.id}`;
    const current = (active.name === 'top' && topic.id === 'top')
      || (active.name === 'latest' && topic.id === 'latest')
      || (active.name === 'topic' && active.params.topic === topic.id);
    return el('li', {}, [
      el('a', { class: 'topic-tab', href, text: topic.label, 'aria-current': current ? 'page' : null })
    ]);
  });
  replaceChildren(dom.topics, tabs);
}

function render() {
  updateSavedCount();
  updateOffline();
  renderStatus();

  if (state.route.name === 'article') {
    const article = currentArticle();
    if (article) recordRead(article);
    replaceChildren(dom.main, readerView(article, { onToggleSave: onToggleSave }));
    return;
  }

  if (state.loading && !state.corpus.length) {
    replaceChildren(dom.main,
      el('div', { class: 'shell' }, [
        el('div', { class: 'section-head' }, [el('h2', { text: routeTitle() })]),
        skeletonGrid()
      ]));
    return;
  }

  const list = listForRoute();
  if (!list.length) {
    replaceChildren(dom.main, el('div', { class: 'shell' }, [emptyState()]));
    return;
  }

  const page = list.slice(0, state.visible);
  const lead = state.route.name === 'top' && !state.query;

  const grid = el('div', { class: `feed-grid${lead ? ' feed-grid--lead' : ''}` },
    page.map((article, index) => articleCard(article, {
      lead: lead && index === 0,
      onToggleSave,
      onOpen: (a) => { recordRead(a); }
    })));

  const children = [
    el('div', { class: 'section-head' }, [
      el('h2', { text: routeTitle() }),
      el('p', { class: 'section-head__note', text: `${list.length} ${list.length === 1 ? 'story' : 'stories'}` })
    ]),
    grid
  ];

  if (list.length > state.visible) {
    children.push(el('div', { class: 'load-more' }, [
      el('button', {
        type: 'button',
        class: 'btn btn--primary',
        text: `Show ${Math.min(PAGE_SIZE, list.length - state.visible)} more`,
        onclick: () => { state.visible += PAGE_SIZE; render(); }
      })
    ]));
  }

  replaceChildren(dom.main, el('div', { class: 'shell' }, children));
}

function emptyState() {
  const { name, params } = state.route;
  if (state.error && !state.corpus.length) {
    return stateView({
      icon: () => Icon.alert({ size: 40 }),
      title: 'We could not reach the news providers',
      body: `${state.error} Your connection may be blocking the feed gateway, or it may be temporarily down. Nothing is cached yet, so there is nothing to fall back on.`,
      action: el('button', { type: 'button', class: 'btn btn--primary', text: 'Try again', onclick: () => refresh({ force: true }) })
    });
  }
  if (!state.online) {
    return stateView({
      icon: () => Icon.wifiOff({ size: 40 }),
      title: 'You are offline',
      body: 'Stories you have already loaded stay available. New ones will appear once you reconnect.'
    });
  }
  if (name === 'search') {
    return stateView({
      icon: () => Icon.search({ size: 40 }),
      title: `No stories match “${params.q}”`,
      body: 'Try a shorter query, or a different spelling. Search covers the headlines and excerpts currently loaded from your enabled sources.',
      action: el('a', { class: 'btn', href: '#/top', text: 'Clear search' })
    });
  }
  if (name === 'saved') {
    return stateView({
      icon: () => Icon.bookmark({ size: 40 }),
      title: 'Nothing saved yet',
      body: 'Use the bookmark button on any story to keep it here. Saved stories live in this browser only.',
      action: el('a', { class: 'btn btn--primary', href: '#/top', text: 'Browse top stories' })
    });
  }
  if (name === 'history') {
    return stateView({
      icon: () => Icon.clock({ size: 40 }),
      title: 'No reading history yet',
      body: 'Stories you open are listed here, most recent first.'
    });
  }
  const allMuted = getPrefs().mutedSources.length >= SOURCES.length;
  return stateView({
    icon: () => Icon.inbox({ size: 40 }),
    title: allMuted ? 'Every source is switched off' : 'No stories in this section right now',
    body: allMuted
      ? 'Turn at least one publisher back on in Settings to see the news.'
      : 'Publishers have not filed anything matching this section recently. Try Latest, or refresh.',
    action: el('a', { class: 'btn', href: '#/latest', text: 'See the latest' })
  });
}

function renderStatus() {
  if (!dom.status) return;
  const summary = summarise(state.statuses);
  const parts = [];

  if (state.loading) {
    parts.push(el('span', { class: 'pill' }, [el('span', { class: 'pill__dot' }), el('span', { text: 'Updating…' })]));
  } else if (state.lastFetch) {
    parts.push(el('span', { class: 'pill pill--ok' }, [
      el('span', { class: 'pill__dot' }),
      el('span', { text: `Updated ${relativeTime(state.lastFetch)}` })
    ]));
  }

  if (summary.failed) {
    parts.push(el('span', { class: 'pill pill--danger', text: `${summary.failed} source${summary.failed === 1 ? '' : 's'} unavailable` }));
  }
  if (summary.cached) {
    parts.push(el('span', { class: 'pill pill--warn', text: `${summary.cached} showing cached stories` }));
  }
  if (state.corpus.length) {
    parts.push(el('span', { text: `${visibleCorpus().length} stories from ${summary.total - getPrefs().mutedSources.length} sources` }));
  }

  replaceChildren(dom.status, parts);
}

function updateSavedCount() {
  if (!dom.savedCount) return;
  const count = getSaved().length;
  dom.savedCount.hidden = count === 0;
  dom.savedCount.textContent = count > 99 ? '99+' : String(count);
}

function updateOffline() {
  if (dom.offline) dom.offline.hidden = state.online;
}

function onToggleSave(article, button) {
  const saved = toggleSaved(article);
  updateSavedCount();
  if (button instanceof HTMLElement) {
    button.setAttribute('aria-pressed', String(saved));
    replaceChildren(button, Icon.bookmark({ size: button.classList.contains('btn') ? 15 : 16, fill: saved ? 'currentColor' : 'none' }));
    if (button.classList.contains('btn')) button.append(el('span', { text: saved ? 'Saved' : 'Save' }));
  }
  announce(saved ? 'Saved to read later' : 'Removed from saved');
  if (state.route.name === 'saved') render();
}

function announce(message) {
  if (!dom.live) return;
  dom.live.textContent = '';
  // A fresh text node in the next frame makes screen readers re-announce.
  requestAnimationFrame(() => { dom.live.textContent = message; });
}

/* ----------------------------------------------------------------- data */

async function refresh({ force = false, initial = false } = {}) {
  state.loading = true;
  state.error = null;
  dom.refresh?.setAttribute('aria-busy', 'true');
  renderStatus();

  try {
    const result = await loadCorpus({
      force,
      onPartial: initial
        ? ({ articles, statuses }) => {
            // Paint cached stories immediately, then let the network update.
            state.corpus = articles;
            state.statuses = statuses;
            state.loading = true;
            render();
          }
        : undefined
    });
    state.corpus = result.articles;
    state.statuses = result.statuses;
    state.lastFetch = result.fetchedAt;

    const summary = summarise(result.statuses);
    if (!result.articles.length && summary.failed === summary.total) {
      state.error = 'Every source failed to load.';
    }
    announce(`${result.articles.length} stories loaded`);
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    state.loading = false;
    dom.refresh?.removeAttribute('aria-busy');
    render();
    renderSourceCredits();
  }
}

function scheduleAutoRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    // Only refresh a visible, online tab, so a backgrounded tab costs nothing.
    if (document.visibilityState === 'visible' && navigator.onLine) refresh();
  }, FETCH.freshMs);
}

function renderSourceCredits() {
  if (!dom.sources) return;
  replaceChildren(dom.sources, SOURCES.map((source) =>
    el('li', {}, [
      el('a', {
        href: source.homepage,
        target: '_blank',
        rel: 'noopener noreferrer external',
        text: source.name
      })
    ])));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // Scope is the directory the app is served from, which keeps this working
  // under the /news---app/ path on GitHub Pages.
  const url = new URL('sw.js', document.baseURI).href;
  navigator.serviceWorker.register(url).catch(() => { /* offline support is optional */ });
}

export { parseHash, state };
