/**
 * Reading view for a single article.
 *
 * We show only what the publisher syndicated: headline, byline, timestamps,
 * their image and their own excerpt. We never scrape the article body and we
 * never generate a summary, so there is nothing here that the publisher did
 * not write. The provenance block makes the boundary explicit and always
 * offers the original link.
 */

import { el } from '../util/dom.js';
import { relativeTime, absoluteTime, isoTime } from '../util/time.js';
import { hostOf } from '../util/url.js';
import { Icon } from './icons.js';
import { isSaved } from '../core/store.js';
import { stateView } from './card.js';

/**
 * @param {object|null} article
 * @param {object} handlers
 * @param {(article: object, el: HTMLElement) => void} handlers.onToggleSave
 * @returns {HTMLElement}
 */
export function readerView(article, handlers = {}) {
  if (!article) {
    return el('div', { class: 'reader' }, [
      stateView({
        icon: () => Icon.alert({ size: 40 }),
        title: 'That article is not in the current feed',
        body: 'It may have scrolled out of the publisher’s feed, or the link was shared from an older session. Try refreshing, or browse the latest stories.',
        action: el('a', { class: 'btn btn--primary', href: '#/top', text: 'Back to top stories' })
      })
    ]);
  }

  const saved = isSaved(article.id);
  const saveBtn = el('button', {
    type: 'button',
    class: 'btn',
    'aria-pressed': String(saved),
    onclick: (event) => handlers.onToggleSave?.(article, event.currentTarget)
  }, [
    Icon.bookmark({ size: 15, fill: saved ? 'currentColor' : 'none' }),
    el('span', { text: saved ? 'Saved' : 'Save' })
  ]);

  return el('article', { class: 'reader' }, [
    el('a', { class: 'btn reader__back', href: '#/top' }, [
      Icon.back({ size: 15 }), el('span', { text: 'Back to news' })
    ]),

    el('div', { class: 'reader__kicker' }, [
      article.sourceHomepage
        ? el('a', {
            href: article.sourceHomepage,
            target: '_blank',
            rel: 'noopener noreferrer external',
            class: 'card__source',
            text: article.sourceName
          })
        : el('span', { class: 'card__source', text: article.sourceName }),
      ...(article.topics || []).map((topic) =>
        el('a', { class: 'pill', href: `#/topic/${encodeURIComponent(topic)}`, text: topic }))
    ]),

    el('h1', { class: 'reader__title', text: article.title }),

    el('div', { class: 'reader__byline' }, [
      article.author ? el('span', { text: `By ${article.author}` }) : null,
      article.publishedAt
        ? el('time', {
            datetime: isoTime(article.publishedAt),
            title: absoluteTime(article.publishedAt),
            text: `Published ${relativeTime(article.publishedAt)}`
          })
        : el('span', { class: 'pill pill--warn', text: 'Publication time not supplied' }),
      article.updatedAt
        ? el('time', {
            class: 'pill',
            datetime: isoTime(article.updatedAt),
            title: absoluteTime(article.updatedAt),
            text: `Updated ${relativeTime(article.updatedAt)}`
          })
        : null
    ]),

    article.image
      ? el('figure', { class: 'reader__media', style: 'margin:1.75rem 0' }, [
          el('img', {
            src: article.image,
            alt: '',
            loading: 'lazy',
            decoding: 'async',
            referrerpolicy: 'no-referrer'
          })
        ])
      : null,

    article.summary
      ? el('p', { class: 'reader__excerpt', text: article.summary })
      : el('p', { class: 'reader__excerpt', text: 'This publisher’s feed did not include an excerpt for this story.' }),

    el('section', { class: 'provenance' }, [
      el('p', { class: 'provenance__label', text: 'Source and attribution' }),
      el('p', {
        class: 'provenance__note',
        text: `The text above is the excerpt ${article.sourceName} publishes in its own feed. `
          + 'This app does not reproduce full articles and does not generate summaries. '
          + 'Open the original for the complete reporting.'
      }),
      el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' }, [
        el('a', {
          class: 'btn btn--primary',
          href: article.url,
          target: '_blank',
          rel: 'noopener noreferrer external'
        }, [
          el('span', { text: `Read at ${hostOf(article.url) || article.sourceName}` }),
          Icon.external({ size: 14 })
        ]),
        saveBtn
      ])
    ])
  ]);
}
