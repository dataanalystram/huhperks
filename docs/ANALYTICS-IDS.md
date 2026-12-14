# Analytics and test ids (`data-hp-id`) — v5, 2026-12-14

Every button, link, input, select, text area, switch, tab and other interactive element in HuhPerks carries a stable `data-hp-id`. The same id is used by:

- **analytics** events (`ui.click` / `ui.change` with `{ id }`), and
- **Playwright** tests (`page.locator('[data-hp-id="counter.stamp.give"]')`).

So a dashboard query and a test name the same thing.

## 1. The format

`page.section.element` — at least three parts, lower case, dots between parts, words joined by `-`.

Regular expression (`HP_ID_RE` in `src/shared/ui-ids.ts`):

```
^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){2,}$
```

Examples: `nav.tabs.today`, `counter.stamp.give`, `counter.stamp.again`, `settings.counter.save`, `settings.photos.upload`, `not-found.links.app`.

## 2. Where ids come from

1. **Named ids (typed constants)** — `src/shared/ui-ids.ts` exports `UI`. JSX uses the constant, never a string literal: `data-hp-id={UI.counter.scan.button}`. These cover the elements that matter most: the nav tabs, the counter (scan, give stamp, stamp again, undo, redeem), the card designer (publish, colours, Google/Apple preview), the cooldown settings, photo upload, close shop, the service-notice composer, message history paging, recovery codes, account deletion and the not-found links.
2. **Derived ids (one rule for everything else)** — `src/web/lib/hp-ids.ts` tags every other interactive element after each render with `deriveHpId(page, section, name)`:
   - **page** = the route's key from `src/shared/routes.ts` (`not-found` for unknown URLs). Shared chrome names its own page key with `data-hp-page`: the workspace nav is `data-hp-page="nav"`, so a nav link has the **same id on every tab** (`e2e/v4-nav.spec.ts` compares the nav markup, ids included, across 13 tabs);
   - **section** = the nearest `data-hp-section`, else the nearest landmark (`nav` with its label, `header`, `footer`, a dialog's label, or a labelled `section`/`form`/`fieldset`), else `main`;
   - **element** = the element's accessible name (aria-label, label, text, placeholder), slugged.
   - A name repeated on one page gets `-2`, `-3` in document order, so ids are unique per page.
   - Derived elements also get `data-hp-derived`, so a test can tell named from derived ids.
3. The tagger only adds attributes. It never touches classes, styles or layout (the Today arcade UI is unchanged).

**Stability rule:** same page, same section, same label → same id, across reloads and releases. Renaming a button's label changes its derived id; if analytics depends on it, give it a named id in `UI` first.

## 3. Analytics events

- First-party and in memory only: events go to `window.__hpAnalytics` (`{ t, type: 'ui.click' | 'ui.change', id, page }`, keeping the last 500). No third-party analytics script, no cookies, nothing sent off the device today.
- Events carry **ids only**: never the value typed into a field, never a customer's name, code or email.
- If a server-side collector is added later it must keep the same shape, store in EU D1, and be listed in the privacy notice first.

## 4. How it is tested

`e2e/v5-ids.spec.ts` (desktop, Pixel 7, iPhone 14 viewport) opens every public page and every app tab (25 app URLs + 7 public, including a not-found page) and fails if any interactive element has **no** id, if any id is **duplicated** on a page, or if any id breaks the format. It also checks an id survives a reload and that clicking `counter.scan.manual-code` emits an analytics event with that id. Counts per page are written to `test-results/hp-ids-<project>.json`.

## 5. Deep links (same route table)

`src/shared/routes.ts` is the single list of app URLs. Every tab, designer part (`/app/card/design/<part>`), settings section (`/app/settings/<section>`) and message-history page (`/app/messages/history?page=N`) opens directly by URL, back/forward work, and unknown URLs show a real "We couldn't find that page" screen (HTTP 404 on the deployed Worker). Tested in `e2e/v5-deeplinks.spec.ts`.
