/**
 * Every page URL the SPA serves (v5). One table, used by the browser router (page keys for analytics ids and titles),
 * by the Worker (an unknown path gets the app shell with HTTP 404, not 200) and by the deep-link e2e test.
 * Paths are human-readable and stable; sub-pages, card designer parts, wizard steps and settings sections each have
 * their own URL, so back/forward and sharing a link work.
 */
export interface PageRoute { key: string; pattern: RegExp; example: string; auth: 'public' | 'signed-in' }

const CARD_PARTS = 'kind|stamps|reward|prizes|gift|earn|rewards|levels|topups|bonus|visits|price|pack|offer|days|print|colours|background|stamp|name|length|link|timer|rest|closed|reminder|layout';
/** design-2: setup stepper kinds and steps (src/shared/card-model.ts setupSteps). */
const SETUP_KINDS = 'stamps|challenge|spin|points|levels|prepaid|membership|visit_pack|coupon';
const WIZARD_STEPS = '[a-z_]+';
export const SETTINGS_SECTIONS_URL = ['shop', 'money', 'counter', 'photos', 'data', 'close', 'phone'] as const;

export const PAGE_ROUTES: PageRoute[] = [
  { key: 'landing', pattern: /^\/$/, example: '/', auth: 'public' },
  { key: 'create', pattern: new RegExp(`^/create(?:/(${WIZARD_STEPS}))?/?$`), example: '/create/place', auth: 'public' },
  { key: 'join', pattern: /^\/j\/([A-Z0-9]{12}|[a-z0-9][a-z0-9-]{1,28}[a-z0-9])$/, example: '/j/<code>', auth: 'public' },
  { key: 'card', pattern: /^\/card$/, example: '/card', auth: 'public' },
  { key: 'station', pattern: /^\/station$/, example: '/station', auth: 'public' },
  { key: 'station-stamp', pattern: /^\/s$/, example: '/s', auth: 'public' },
  { key: 'mock-wallet', pattern: /^\/mock-wallet$/, example: '/mock-wallet', auth: 'public' },
  { key: 'signin', pattern: /^\/signin$/, example: '/signin', auth: 'public' },
  { key: 'reset', pattern: /^\/reset$/, example: '/reset', auth: 'public' },
  { key: 'invite', pattern: /^\/invite$/, example: '/invite', auth: 'public' },
  { key: 'privacy', pattern: /^\/privacy$/, example: '/privacy', auth: 'public' },
  { key: 'credits', pattern: /^\/credits$/, example: '/credits', auth: 'public' },
  // legacy redirects
  { key: 'staff', pattern: /^\/staff$/, example: '/staff', auth: 'public' },
  { key: 'dashboard', pattern: /^\/dashboard(\/.*)?$/, example: '/dashboard', auth: 'public' },
  // signed-in app
  { key: 'today', pattern: /^\/app\/?$/, example: '/app', auth: 'signed-in' },
  { key: 'counter', pattern: /^\/app\/stamp$/, example: '/app/stamp', auth: 'signed-in' },
  { key: 'counter-rehearsal', pattern: /^\/app\/stamp\/rehearsal$/, example: '/app/stamp/rehearsal', auth: 'signed-in' },
  { key: 'customers', pattern: /^\/app\/customers$/, example: '/app/customers', auth: 'signed-in' },
  { key: 'customer', pattern: /^\/app\/customers\/[A-Za-z0-9_-]+$/, example: '/app/customers/<id>', auth: 'signed-in' },
  { key: 'messages', pattern: /^\/app\/(campaigns|messages)$/, example: '/app/messages', auth: 'signed-in' },
  { key: 'messages-history', pattern: /^\/app\/messages\/history$/, example: '/app/messages/history?page=2', auth: 'signed-in' },
  { key: 'card-hub', pattern: /^\/app\/card$/, example: '/app/card', auth: 'signed-in' },
  { key: 'card-design', pattern: /^\/app\/card\/design$/, example: '/app/card/design', auth: 'signed-in' },
  { key: 'card-design-part', pattern: new RegExp(`^/app/card/design/(${CARD_PARTS})$`), example: '/app/card/design/stamps', auth: 'signed-in' },
  { key: 'card-setup', pattern: new RegExp(`^/app/card/setup/(${SETUP_KINDS})(?:/(${CARD_PARTS}|review|[1-9][0-9]?))?$`), example: '/app/card/setup/challenge/length', auth: 'signed-in' },
  { key: 'programs', pattern: /^\/app\/programs$/, example: '/app/programs', auth: 'signed-in' },
  { key: 'reward', pattern: /^\/app\/reward$/, example: '/app/reward', auth: 'signed-in' },
  { key: 'reward-studio', pattern: /^\/app\/reward\/studio$/, example: '/app/reward/studio', auth: 'signed-in' },
  { key: 'join-page', pattern: /^\/app\/join-page$/, example: '/app/join-page', auth: 'signed-in' },
  { key: 'poster', pattern: /^\/app\/poster$/, example: '/app/poster', auth: 'signed-in' },
  { key: 'numbers', pattern: /^\/app\/numbers$/, example: '/app/numbers', auth: 'signed-in' },
  { key: 'shop', pattern: /^\/app\/shop$/, example: '/app/shop', auth: 'signed-in' },
  { key: 'shop-guides', pattern: /^\/app\/shop\/guides$/, example: '/app/shop/guides', auth: 'signed-in' },
  { key: 'shop-videos', pattern: /^\/app\/shop\/videos$/, example: '/app/shop/videos', auth: 'signed-in' },
  { key: 'settings', pattern: new RegExp(`^/app/settings(?:/(${SETTINGS_SECTIONS_URL.join('|')}))?$`), example: '/app/settings/counter', auth: 'signed-in' },
  { key: 'feedback', pattern: /^\/app\/feedback$/, example: '/app/feedback', auth: 'signed-in' },
  { key: 'station-admin', pattern: /^\/app\/station$/, example: '/app/station', auth: 'signed-in' },
  { key: 'friends', pattern: /^\/app\/friends$/, example: '/app/friends', auth: 'signed-in' },
  { key: 'team', pattern: /^\/app\/team$/, example: '/app/team', auth: 'signed-in' },
  { key: 'locations', pattern: /^\/app\/locations$/, example: '/app/locations', auth: 'signed-in' },
  { key: 'account', pattern: /^\/app\/account$/, example: '/app/account', auth: 'signed-in' },
  { key: 'billing', pattern: /^\/app\/billing$/, example: '/app/billing', auth: 'signed-in' },
];

export function pageFor(path: string): PageRoute | null {
  const p = path.length > 1 ? path.replace(/\/+$/, '') || '/' : path;
  return PAGE_ROUTES.find((r) => r.pattern.test(p)) ?? null;
}
export const isKnownPage = (path: string) => pageFor(path) !== null;
