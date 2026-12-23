/**
 * The settings / preferences drawer.
 *
 * Implemented as a focus-trapped dialog: Escape closes it, Tab cycles inside
 * it, and focus returns to the control that opened it.
 */

import { el, replaceChildren } from '../util/dom.js';
import { Icon } from './icons.js';
import { SOURCES } from '../config.js';
import { getPrefs, setPrefs, toggleSource, clearHistory, clearSaved, getHistory, getSaved } from '../core/store.js';
import { clearFeeds } from '../core/cache.js';
import { relativeTime } from '../util/time.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Opens the preferences panel.
 * @param {object} ctx
 * @param {import('../core/feedService.js').SourceStatus[]} ctx.statuses
 * @param {() => void} ctx.onChange called when a preference changes
 * @param {() => void} ctx.onRefresh
 */
export function openPanel(ctx) {
  const opener = document.activeElement;
  const prefs = getPrefs();

  const backdrop = el('div', { class: 'panel-backdrop', onclick: close });
  const body = el('div', { class: 'panel__body' });

  const panel = el('div', {
    class: 'panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'panel-title'
  }, [
    el('div', { class: 'panel__head' }, [
      el('h2', { id: 'panel-title', style: 'font-size:1.1rem', text: 'Settings' }),
      el('button', {
        type: 'button', class: 'icon-btn', 'aria-label': 'Close settings', onclick: close
      }, [Icon.close({ size: 16 })])
    ]),
    body
  ]);

  render();

  function render() {
    const current = getPrefs();
    const statusById = new Map((ctx.statuses || []).map((s) => [s.id, s]));

    replaceChildren(body,
      /* ------------------------------------------------------ appearance */
      el('div', { class: 'panel__group' }, [
        el('h3', { text: 'Appearance' }),
        el('div', { class: 'switch-row' }, [
          el('span', { text: 'Theme' }),
          segmented(['system', 'light', 'dark'], current.theme, (value) => {
            setPrefs({ theme: value });
            ctx.onChange?.();
            render();
          })
        ]),
        el('div', { class: 'switch-row' }, [
          el('span', { text: 'Density' }),
          segmented(['comfortable', 'compact'], current.density, (value) => {
            setPrefs({ density: value });
            ctx.onChange?.();
            render();
          })
        ])
      ]),

      /* --------------------------------------------------------- sources */
      el('div', { class: 'panel__group' }, [
        el('h3', { text: 'Sources' }),
        el('p', { class: 'switch-row__meta', text: 'Turn a publisher off to hide it from every feed and search result.' }),
        ...SOURCES.map((source) => {
          const muted = current.mutedSources.includes(source.id);
          const status = statusById.get(source.id);
          const id = `src-${source.id}`;
          return el('div', { class: 'switch-row' }, [
            el('label', { for: id, style: 'display:flex;flex-direction:column;gap:.1rem;cursor:pointer' }, [
              el('span', { text: source.name }),
              el('span', { class: 'switch-row__meta', text: statusLabel(status) })
            ]),
            el('input', {
              type: 'checkbox',
              id,
              checked: !muted,
              style: 'width:1.1rem;height:1.1rem;accent-color:var(--accent)',
              onchange: () => { toggleSource(source.id); ctx.onChange?.(); render(); }
            })
          ]);
        })
      ]),

      /* ------------------------------------------------------- your data */
      el('div', { class: 'panel__group' }, [
        el('h3', { text: 'Your data' }),
        el('p', { class: 'switch-row__meta', text: `${getSaved().length} saved · ${getHistory().length} in reading history. All of it stays in this browser; nothing is uploaded.` }),
        el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' }, [
          el('button', { type: 'button', class: 'btn', onclick: () => { clearHistory(); ctx.onChange?.(); render(); } },
            [Icon.trash({ size: 14 }), el('span', { text: 'Clear history' })]),
          el('button', { type: 'button', class: 'btn', onclick: () => { clearSaved(); ctx.onChange?.(); render(); } },
            [Icon.trash({ size: 14 }), el('span', { text: 'Clear saved' })]),
          el('button', { type: 'button', class: 'btn', onclick: () => { clearFeeds(); ctx.onRefresh?.(); } },
            [Icon.refresh({ size: 14 }), el('span', { text: 'Clear cache & refresh' })])
        ])
      ]),

      /* -------------------------------------------------------- shortcuts */
      el('div', { class: 'panel__group' }, [
        el('h3', { text: 'Keyboard shortcuts' }),
        ...[['/', 'Focus search'], ['g then t', 'Top stories'], ['g then s', 'Saved'], ['r', 'Refresh feeds'], ['Esc', 'Close / clear search']]
          .map(([key, label]) => el('div', { class: 'switch-row' }, [
            el('span', { class: 'switch-row__meta', text: label }),
            el('kbd', { class: 'pill', text: key })
          ]))
      ])
    );
  }

  document.body.append(backdrop, panel);
  document.body.style.overflow = 'hidden';
  panel.querySelector(FOCUSABLE)?.focus();
  document.addEventListener('keydown', onKeydown, true);

  function onKeydown(event) {
    if (event.key === 'Escape') { event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const items = [...panel.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function close() {
    document.removeEventListener('keydown', onKeydown, true);
    backdrop.remove();
    panel.remove();
    document.body.style.overflow = '';
    if (opener instanceof HTMLElement) opener.focus();
  }
}

function segmented(values, active, onPick) {
  return el('div', { class: 'seg', role: 'group' }, values.map((value) =>
    el('button', {
      type: 'button',
      'aria-pressed': String(value === active),
      text: value[0].toUpperCase() + value.slice(1),
      onclick: () => onPick(value)
    })));
}

function statusLabel(status) {
  if (!status) return 'Not loaded yet';
  if (status.state === 'failed') return 'Unavailable right now';
  const when = status.fetchedAt ? relativeTime(status.fetchedAt) : 'unknown';
  if (status.state === 'cached') return `Showing cached copy from ${when}`;
  return `${status.count} stories · updated ${when}`;
}
