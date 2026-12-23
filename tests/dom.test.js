import { describe, it, expect } from 'vitest';
import { el, toPlainText, truncate, replaceChildren, clear } from '../src/util/dom.js';

describe('el', () => {
  it('sets text as text, never as markup', () => {
    const node = el('p', { text: '<script>alert(1)</script>' });
    expect(node.textContent).toBe('<script>alert(1)</script>');
    expect(node.querySelector('script')).toBeNull();
    expect(node.children).toHaveLength(0);
  });

  it('escapes a hostile attribute value instead of breaking out', () => {
    const node = el('a', { href: 'https://e.com/a', title: '" onmouseover="alert(1)' });
    expect(node.getAttribute('title')).toBe('" onmouseover="alert(1)');
    expect(node.getAttribute('onmouseover')).toBeNull();
  });

  it('skips null and false attributes', () => {
    const node = el('div', { 'aria-current': null, hidden: false, 'data-x': undefined });
    expect(node.hasAttribute('aria-current')).toBe(false);
    expect(node.hasAttribute('hidden')).toBe(false);
  });

  it('sets boolean attributes only when truthy', () => {
    expect(el('input', { disabled: true }).hasAttribute('disabled')).toBe(true);
    expect(el('input', { disabled: false }).hasAttribute('disabled')).toBe(false);
  });

  it('attaches event handlers', () => {
    let clicked = 0;
    const node = el('button', { onclick: () => { clicked += 1; } });
    node.click();
    expect(clicked).toBe(1);
  });

  it('appends children and ignores nullish ones', () => {
    const node = el('div', {}, [el('span', { text: 'a' }), null, 'plain', undefined, false]);
    expect(node.textContent).toBe('aplain');
    expect(node.childNodes).toHaveLength(2);
  });

  it('writes dataset entries', () => {
    expect(el('div', { dataset: { id: 'x', read: 'true' } }).dataset.read).toBe('true');
  });
});

describe('toPlainText', () => {
  it('strips tags and collapses whitespace', () => {
    expect(toPlainText('<p>Hello   <b>world</b></p>\n<p>again</p>')).toBe('Hello world again');
  });

  it('decodes entities', () => {
    expect(toPlainText('AT&amp;T &quot;quoted&quot;')).toBe('AT&T "quoted"');
  });

  // Parsing happens in an inert document, so a script tag contributes no text
  // and certainly does not run.
  it('neutralises embedded script', () => {
    const out = toPlainText('<img src=x onerror=alert(1)>safe');
    expect(out).toBe('safe');
  });

  it('returns empty for non-strings', () => {
    expect(toPlainText(null)).toBe('');
    expect(toPlainText(123)).toBe('');
  });
});

describe('truncate', () => {
  it('leaves short text alone', () => expect(truncate('short', 20)).toBe('short'));
  it('cuts on a word boundary and appends an ellipsis', () => {
    const out = truncate('the quick brown fox jumps over the lazy dog', 20);
    expect(out.endsWith('\u2026')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(21);
    expect(out).not.toContain('jum\u2026');
  });
});

describe('replaceChildren / clear', () => {
  it('replaces everything', () => {
    const node = el('div', {}, [el('span', { text: 'old' })]);
    replaceChildren(node, el('span', { text: 'new' }));
    expect(node.textContent).toBe('new');
  });
  it('clears everything', () => {
    const node = el('div', {}, [el('span', { text: 'x' })]);
    clear(node);
    expect(node.childNodes).toHaveLength(0);
  });
});
