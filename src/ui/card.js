/**
 * Article card and its states.
 *
 * Nothing here uses innerHTML: every feed-derived string is inserted as text
 * and every feed-derived URL has already passed the http(s) allowlist in
 * util/url.js, so a hostile feed cannot inject markup or a javascript: URL.
 */

import { el } from '../util/dom.js';
import { relativeTime, absoluteTime, isoTime } from '../util/time.js';
import { Icon } from './icons.js';
import { isSaved, hasRead } from '../core/store.js';

/**
 * @param {object} article
 * @param {object} [options]
 * @param {boolean} [options.lead] render as the oversized lead story
 * @param {(article: object, saved: boolean) => void} [options.onToggleSave]
 * @param {(article: object) => void} [options.onOpen]
 * @returns {HTMLElement}
 */
export function articleCard(article, options = {}) {
  const { lead = false, onToggleSave, onOpen } = options;
  const saved = isSaved(article.id);
  const read = hasRead(article.id);

  const media = article.image
    ? el('div', { class: 'card__media' }, [
        el('img', {
          src: article.image,
          alt: '',
          loading: 'lazy',
          decoding: 'async',
          // Publishers' CDNs can be referrer-sensitive; sending no referrer is
          // the safest default and also leaks less about our readers.
          referrerpolicy: 'no-referrer',
          onerror: (event) => {
            const wrapper = event.currentTarget.parentElement;
            if (wrapper) {
              wrapper.classList.add('card__media--empty');
              event.currentTarget.remove();
              wrapper.append(Icon.newspaper({ size: 28 }));
            }
          }
        })
      ])
    : el('div', { class: 'card__media card__media--empty' }, [Icon.newspaper({ size: 28 })]);

  const time = article.publishedAt
    ? el('time', {
        datetime: isoTime(article.publishedAt),
        title: absoluteTime(article.publishedAt),
        text: relativeTime(article.publishedAt)
      })
    : null;

  const saveBtn = el('button', {
    type: 'button',
    class: 'icon-btn',
    'aria-pressed': String(saved),
    'aria-label': saved ? `Remove “${article.title}” from saved` : `Save “${article.title}” to read later`,
    onclick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (onToggleSave) onToggleSave(article, event.currentTarget);
    }
  }, [Icon.bookmark({ size: 16, fill: saved ? 'currentColor' : 'none' })]);

  const openLink = el('a', {
    class: 'card__link',
    href: `#/article/${encodeURIComponent(article.id)}`,
    text: article.title
  });

  const card = el('article', {
    class: `card${lead ? ' card--lead' : ''}`,
    dataset: { id: article.id, read: String(read) }
  }, [
    media,
    el('div', { class: 'card__body' }, [
      el('div', { class: 'card__kicker' }, [
        el('span', { class: 'card__source', text: article.sourceName }),
        time ? el('span', { 'aria-hidden': 'true', text: '·' }) : null,
        time,
        article.updatedAt ? el('span', { class: 'pill', text: 'Updated' }) : null
      ]),
      el('h3', { class: 'card__title' }, [openLink]),
      article.summary ? el('p', { class: 'card__summary', text: article.summary }) : null,
      el('div', { class: 'card__foot' }, [
        saveBtn,
        el('a', {
          class: 'btn',
          href: article.url,
          target: '_blank',
          rel: 'noopener noreferrer external',
          'aria-label': `Read “${article.title}” at ${article.sourceName} (opens in a new tab)`,
          onclick: () => { if (onOpen) onOpen(article); }
        }, [el('span', { text: article.sourceName }), Icon.external({ size: 14 })])
      ])
    ])
  ]);

  openLink.addEventListener('click', () => { if (onOpen) onOpen(article); });
  return card;
}

/** A grid of placeholder cards, used while the first load is in flight. */
export function skeletonGrid(count = 9) {
  const grid = el('div', { class: 'feed-grid', 'aria-hidden': 'true' });
  for (let i = 0; i < count; i += 1) {
    grid.append(el('div', { class: 'skeleton' }, [
      el('div', { class: 'skeleton__media' }),
      el('div', { class: 'skeleton__body' }, [
        el('div', { class: 'skeleton__line skeleton__line--short' }),
        el('div', { class: 'skeleton__line skeleton__line--title' }),
        el('div', { class: 'skeleton__line' }),
        el('div', { class: 'skeleton__line skeleton__line--short' })
      ])
    ]));
  }
  return grid;
}

/**
 * An empty / error / offline surface.
 * @param {{icon?: () => Node, title: string, body?: string, action?: HTMLElement}} spec
 */
export function stateView({ icon, title, body, action }) {
  return el('div', { class: 'state', role: 'status' }, [
    icon ? el('div', { class: 'state__icon' }, [icon()]) : null,
    el('p', { class: 'state__title', text: title }),
    body ? el('p', { class: 'state__body', text: body }) : null,
    action
  ]);
}
