/**
 * Applies `data-hp-id` to every interactive element that has no explicit one (src/shared/ui-ids.ts, deriveHpId):
 * page key + section + accessible name, unique per page (a repeated name gets -2, -3 in document order).
 * Also emits analytics events with the same ids into `window.__hpAnalytics` (first-party, in-memory; no third party).
 * Purely additive: no class, style or layout is touched.
 */
import { deriveHpId, slugPart } from '../../shared/ui-ids';
import { pageFor } from '../../shared/routes';

const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab], [role=link], [role=checkbox], [role=radio], [role=menuitem], [role=option], [contenteditable=true]';

function pageKey(): string {
  return pageFor(location.pathname)?.key ?? 'not-found';
}
function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
function sectionOf(el: Element): string {
  let n: Element | null = el.parentElement;
  while (n && n !== document.body) {
    const explicit = n.getAttribute('data-hp-section');
    if (explicit) return explicit;
    const tag = n.tagName.toLowerCase();
    if (tag === 'nav' || n.getAttribute('role') === 'navigation') return n.getAttribute('aria-label') || 'nav';
    if (tag === 'header') return 'header';
    if (tag === 'footer') return 'footer';
    if (tag === 'dialog' || n.getAttribute('role') === 'dialog') return n.getAttribute('aria-label') || text(document.getElementById(n.getAttribute('aria-labelledby') ?? '')) || 'dialog';
    if (/^(section|article|form|fieldset|aside)$/.test(tag)) {
      const lb = n.getAttribute('aria-labelledby');
      const name = n.getAttribute('aria-label') || (lb ? text(document.getElementById(lb.split(' ')[0]!)) : '') || text(n.querySelector(':scope > legend, :scope > h1, :scope > h2, :scope > h3, :scope > header h2, :scope > div > h2'));
      if (name) return name;
    }
    n = n.parentElement;
  }
  return 'main';
}
function nameOf(el: Element): string {
  const h = el as HTMLElement & { labels?: NodeListOf<HTMLLabelElement>; placeholder?: string; name?: string; type?: string; value?: string };
  const lb = el.getAttribute('aria-labelledby');
  const label =
    el.getAttribute('aria-label') ||
    (lb ? text(document.getElementById(lb.split(' ')[0]!)) : '') ||
    (h.labels && h.labels[0] ? text(h.labels[0]) : '') ||
    (el.tagName === 'INPUT' && (h.type === 'submit' || h.type === 'button') ? h.value ?? '' : '') ||
    text(el) ||
    el.getAttribute('title') ||
    h.placeholder ||
    h.name ||
    (el.tagName === 'A' ? (el.getAttribute('href') ?? '').replace(/^[/#]+/, '').split(/[?#]/)[0] : '') ||
    `${el.tagName.toLowerCase()}${h.type ? `-${h.type}` : ''}`;
  return label;
}

let scheduled = false;
export function tagAll(root: ParentNode = document): number {
  const page = pageKey();
  const taken = new Set<string>();
  document.querySelectorAll('[data-hp-id]').forEach((e) => taken.add(e.getAttribute('data-hp-id')!));
  let n = 0;
  root.querySelectorAll(INTERACTIVE).forEach((el) => {
    if (el.hasAttribute('data-hp-id')) return;
    // Shared chrome (the workspace nav) names its own page key, so the same nav link has the same id on every tab.
    const base = deriveHpId(el.closest('[data-hp-page]')?.getAttribute('data-hp-page') || page, sectionOf(el), nameOf(el));
    let id = base;
    for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
    taken.add(id);
    el.setAttribute('data-hp-id', id);
    el.setAttribute('data-hp-derived', '');
    n++;
  });
  return n;
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    tagAll();
  });
}

let lastPage = '';
export function startHpIds() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  const w = window as unknown as { __hpAnalytics?: { t: number; type: string; id: string; page: string }[] };
  w.__hpAnalytics ??= [];
  const reset = () => {
    // a new page: derived ids are recomputed so they follow the page key, explicit ones stay
    if (pageKey() === lastPage) return;
    lastPage = pageKey();
    document.querySelectorAll('[data-hp-derived]').forEach((e) => { e.removeAttribute('data-hp-id'); e.removeAttribute('data-hp-derived'); });
    schedule();
  };
  new MutationObserver(() => { reset(); schedule(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label', 'href'] });
  addEventListener('popstate', reset);
  const emit = (type: string) => (e: Event) => {
    const el = (e.target as Element | null)?.closest?.('[data-hp-id]');
    if (!el) return;
    const ev = { t: Date.now(), type, id: el.getAttribute('data-hp-id')!, page: pageKey() };
    w.__hpAnalytics!.push(ev);
    if (w.__hpAnalytics!.length > 500) w.__hpAnalytics!.shift();
  };
  addEventListener('click', emit('ui.click'), { capture: true });
  addEventListener('change', emit('ui.change'), { capture: true });
  lastPage = pageKey();
  tagAll();
}
export { slugPart };
