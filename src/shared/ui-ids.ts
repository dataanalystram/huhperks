/**
 * Stable analytics / test ids for the UI (v5): `data-hp-id="page.section.element"`, lower-case, dot-separated,
 * words joined by '-'. docs/ANALYTICS-IDS.md explains the convention.
 *
 * Two sources, one scheme:
 *  1. UI (below): typed constants for the elements people and analytics care about most. JSX uses these, never a
 *     string literal: `data-hp-id={UI.counter.scan.button}`.
 *  2. Every other interactive element gets its id from ONE rule (`deriveHpId`), applied by src/web/lib/hp-ids.ts:
 *     page key (src/shared/routes.ts) + section (nearest `data-hp-section`, landmark or labelled region) + element
 *     (its accessible name, slugged). Same label, same id, across releases.
 * Analytics events use the same id (`ui.click` / `ui.change` with `id`), so a dashboard query and a Playwright
 * locator name the same thing.
 */
/** D2: the words every owner surface uses for a stamp given inside the cooldown by an owner or manager. */
export const OVERRIDE_LABEL = 'Stamp again (override)';

export const HP_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*){2,}$/;

export const UI = {
  nav: {
    brand: { home: 'nav.brand.home' },
    tabs: { today: 'nav.tabs.today', counter: 'nav.tabs.counter', customers: 'nav.tabs.customers', messages: 'nav.tabs.messages', card: 'nav.tabs.card', numbers: 'nav.tabs.numbers', shop: 'nav.tabs.shop' },
    actions: { openCounter: 'nav.actions.open-counter', more: 'nav.actions.more' },
  },
  counter: {
    scan: { button: 'counter.scan.button', manual: 'counter.scan.manual-code' },
    stamp: { give: 'counter.stamp.give', give2: 'counter.stamp.give-2', give3: 'counter.stamp.give-3', bill: 'counter.stamp.bill', again: 'counter.stamp.again', undo: 'counter.stamp.undo' },
    /** retest C: the selected customer's controls (their derived ids took the customer's name) */
    selected: { open: 'counter.selected.open', done: 'counter.selected.done' },
    offer: { use: 'counter.offer.use' },
    gift: { give: 'counter.gift.give' },
    cooldown: { notice: 'counter.cooldown.notice' },
    reward: { redeem: 'counter.reward.redeem' },
    /** design-2: Challenge cards at the counter */
    challenge: { state: 'counter.challenge.state', checkin: 'counter.challenge.checkin', claim: 'counter.challenge.claim' },
  },
  card: {
    /** the card hub (/app/card): the section and its five tiles */
    hub: { section: 'card.hub.section', design: 'card.hub.tile.design', earn: 'card.hub.tile.earn', full: 'card.hub.tile.full', join: 'card.hub.tile.join', print: 'card.hub.tile.print' },
    preview: { scene: 'card.preview.scene', slot: 'card.preview.slot', step: 'card.preview.step' },
    designer: {
      publish: 'card.designer.publish',
      colourPrimary: 'card.designer.colour.primary',
      colourStamp: 'card.designer.colour.stamp',
      previewGoogle: 'card.designer.preview.google',
      previewApple: 'card.designer.preview.apple',
      done: 'card.designer.done',
    },
    /** card port step 5: the ported programme phone (every kind but Stamps) and the prototype structure around it. */
    programme: {
      scope: 'card.programme.scope',
      preview: 'card.programme.preview',
      wallet: 'card.programme.wallet',
      phone: 'card.programme.phone',
      viewport: 'card.programme.viewport',
    },
  },
  /** design-2: the card-type setup stepper (/app/card/setup/<kind>/<step>). Repeated controls add `-<step>-<name>`. */
  setup: {
    page: 'card.setup.page',
    preview: { panel: 'card.setup.preview', back: 'card.setup.preview-back', apple: 'card.setup.preview-apple', google: 'card.setup.preview-google', publish: 'card.setup.publish' },
    step: { panel: 'card.setup.panel', kicker: 'card.setup.kicker', progress: 'card.setup.progress', back: 'card.setup.back', next: 'card.setup.next', end: 'card.setup.actions-end', done: 'card.setup.done', error: 'card.setup.done-error' },
    control: 'card.setup.control',
    review: { list: 'card.setup.review', change: 'card.setup.review-change', publish: 'card.setup.review-publish' },
    practice: { panel: 'card.setup.practice', action: 'card.setup.practice-action', result: 'card.setup.practice-result' },
  },
  settings: {
    counter: { off: 'settings.counter.off', amount: 'settings.counter.amount', unit: 'settings.counter.unit', save: 'settings.counter.save' },
    photos: { upload: 'settings.photos.upload' },
    close: { exportJson: 'settings.close.export-json', confirmName: 'settings.close.confirm-name', button: 'settings.close.button' },
  },
  /** design-2: one id per element: `${UI.activity.override}-${n}` (n = the row's position, from 1). */
  activity: { override: 'activity.feed.override' },
  poster: {
    format: { a4: 'poster.format.a4', a5: 'poster.format.a5', tent: 'poster.format.tent' },
    style: { arcade: 'poster.style.arcade', paper: 'poster.style.paper', brand: 'poster.style.brand', bold: 'poster.style.bold' },
    field: { headline: 'poster.tools.headline', line: 'poster.tools.line' },
    print: 'poster.tools.print',
    sheet: { front: 'poster.preview.front', back: 'poster.preview.back' },
    story: { download: 'poster.story.download', copy: 'poster.story.copy', link: 'poster.story.link' },
  },
  /** The join page port (/app/join-page): link, website buttons, settings form and the practice phone. Style buttons add `-<style>`. */
  joinPage: {
    hero: { back: 'join-page.hero.back' },
    link: { url: 'join-page.link.url', copy: 'join-page.link.copy', open: 'join-page.link.open' },
    widgets: { style: 'join-page.widgets.style', copy: 'join-page.widgets.copy', viewHtml: 'join-page.widgets.view-html', html: 'join-page.widgets.html' },
    settings: { headline: 'join-page.settings.headline', welcome: 'join-page.settings.welcome', welcomeStamp: 'join-page.settings.welcome-stamp', birthday: 'join-page.settings.birthday', email: 'join-page.settings.email', hours: 'join-page.settings.hours', instagram: 'join-page.settings.instagram', address: 'join-page.settings.address', save: 'join-page.settings.save', discard: 'join-page.settings.discard' },
    preview: { phone: 'join-page.preview.phone', open: 'join-page.preview.open', firstName: 'join-page.preview.first-name', birthdayMonth: 'join-page.preview.birthday-month', birthdayDay: 'join-page.preview.birthday-day', email: 'join-page.preview.email', consent: 'join-page.preview.consent', getCard: 'join-page.preview.get-card', privacy: 'join-page.preview.privacy', walletApple: 'join-page.preview.wallet-apple', walletGoogle: 'join-page.preview.wallet-google', tryAgain: 'join-page.preview.try-again' },
  },
  /** The signed-out card wizard (/create/<step>). */
  wizard: { done: 'wizard.actions.done' },
  /** Every card preview's Apple / Google switch remembers the owner's last pick (this browser). */
  previewPlatform: { hubGroup: 'card.hub.preview-platform', hubApple: 'card.hub.preview-apple', hubGoogle: 'card.hub.preview-google', counterApple: 'counter.preview.apple', counterGoogle: 'counter.preview.google' },
  /** The customer join screen (/j/<code>), ported from the prototype. */
  join: {
    form: { firstName: 'join.form.first-name', birthdayMonth: 'join.form.birthday-month', birthdayDay: 'join.form.birthday-day', email: 'join.form.email', consent: 'join.form.consent', getCard: 'join.form.get-card', privacy: 'join.form.privacy',
      /** ROADMAP-2 Phase 1: the separate, optional, unticked "send me offers" box and its label text. */
      marketing: 'join.form.marketing', marketingText: 'join.form.marketing-text', consentText: 'join.form.consent-text' },
    card: { open: 'join.card.open', another: 'join.card.another' },
  },
  messages: {
    composer: { serviceNotice: 'messages.composer.service-notice', send: 'messages.composer.send' },
    history: { newer: 'messages.history.newer', older: 'messages.history.older' },
  },
  account: {
    recovery: { make: 'account.recovery.make' },
    delete: { button: 'account.delete.button' },
  },
  /** design-2: the customer's own card page (/c/<token>) */
  customerCard: {
    /** retest C: stable ids for the customer's card page; derived ids took the "N to go." heading (count-bearing) */
    section: 'customer-card', title: 'customer-card.title',
    manage: { panel: 'customer-card.manage.panel', lostLink: 'customer-card.manage.lost-link', terms: 'customer-card.manage.terms', delete: 'customer-card.manage.delete', deleteFoot: 'customer-card.manage.delete-foot' },
    rate: { form: 'customer-card.rate', send: 'customer-card.rate.send' },
    invite: { link: 'customer-card.invite.link', share: 'customer-card.invite.share' },
    note: 'customer-card.note',
    challenge: { state: 'customer-card.challenge.state', line: 'customer-card.challenge.line' },
    /** feat/customer-detail: the prototype's card face for every kind but Stamps, in the customer's real state */
    plan: { face: 'customer-card.plan.face', phone: 'customer-card.plan.phone' },
    /** ROADMAP-2 Phase 1: offers consent on the customer's own card (give or withdraw it any time). */
    marketing: { panel: 'customer-card.marketing.panel', summary: 'customer-card.marketing.summary', toggle: 'customer-card.marketing.toggle', status: 'customer-card.marketing.status', note: 'customer-card.marketing.note' },
    /** ROADMAP-2 Phase 1: the un-gated Google review ask (any rating) and the plain link for every eligible card. */
    /** Reward Studio: reopen the reward (premium flow or legacy moment) and show the live ticket again. */
    studio: { useReward: 'customer-card.studio.use-reward', ticketAgain: 'customer-card.studio.ticket-again' },
    review: { ask: 'customer-card.review.ask', askLink: 'customer-card.review.ask-link', notNow: 'customer-card.review.not-now', panel: 'customer-card.review.panel', link: 'customer-card.review.link' },
  },
  /** feat/customer-detail: the owner's customer page (/app/customers/<id>), ported from the prototype's member view */
  customerDetail: {
    page: 'customer-detail.page.root', back: 'customer-detail.head.back', name: 'customer-detail.head.name',
    card: { panel: 'customer-detail.card.panel', number: 'customer-detail.card.number', copy: 'customer-detail.card.copy' },
    till: { panel: 'customer-detail.till.panel', give1: 'customer-detail.till.give-1', give2: 'customer-detail.till.give-2', give3: 'customer-detail.till.give-3', counter: 'customer-detail.till.counter', delete: 'customer-detail.till.delete' },
    kpi: { visits: 'customer-detail.kpi.visits', rewards: 'customer-detail.kpi.rewards', spend: 'customer-detail.kpi.spend' },
    details: 'customer-detail.details.panel',
    /** ROADMAP-2 Phase 1: the customer's consent status (details kept / offers) on the owner's customer page. */
    consent: { details: 'customer-detail.details.details-consent', marketing: 'customer-detail.details.marketing-consent' },
    activity: { panel: 'customer-detail.activity.panel', filter: 'customer-detail.activity.filter', row: 'customer-detail.activity.row', older: 'customer-detail.activity.older' },
    messages: { panel: 'customer-detail.messages.panel', row: 'customer-detail.messages.row', range: 'customer-detail.messages.range', newer: 'customer-detail.messages.newer', older: 'customer-detail.messages.older', empty: 'customer-detail.messages.empty' },
  },
  /** ROADMAP-2 Phase 1: Reviews page, Google review settings (the ask is never gated on the rating). */
  reviews: { google: { panel: 'reviews.google.panel', rule: 'reviews.google.rule', ask: 'reviews.google.ask', afterVisits: 'reviews.google.after-visits', link: 'reviews.google.link', save: 'reviews.google.save' } },
  /** ROADMAP-2 Phase 1: "When it is full" self-redeem switch and its security warning. */
  /**
   * "When it's full" (/app/reward, card spec §2.11). Repeated tiles add `-<id>`: `reward.presets.preset-<preset>`,
   * `reward.effect.<classic>` / `reward.effect.studio-<effect>`, `reward.celebration.mode-<m>`,
   * `reward.celebration.intensity-<v>`, `reward.words.token-<name|visits|reward>`, `reward.ticket.finish-<f>`,
   * `reward.colours.mode-<mode>`, `reward.events.<event>-effect|-intensity`, `reward.preview.state-<state>`.
   */
  reward: {
    selfRedeem: { toggle: 'reward.self-redeem.toggle', warning: 'reward.self-redeem.warning' },
    page: 'reward.page.root',
    header: { back: 'reward.header.back', status: 'reward.header.status', saveDraft: 'reward.header.save-draft', publish: 'reward.header.publish' },
    dock: { status: 'reward.dock.status', saveDraft: 'reward.dock.save-draft', publish: 'reward.dock.publish' },
    words: { headline: 'reward.words.headline', message: 'reward.words.message' },
    celebration: { length: 'reward.celebration.length', haptics: 'reward.celebration.haptics' },
    ticket: { seal: 'reward.ticket.seal', pattern: 'reward.ticket.pattern', useMetal: 'reward.ticket.use-metal' },
    thanks: { stepper: 'reward.thanks.stepper' },
    pass: { toggle: 'reward.pass.toggle', message: 'reward.pass.message' },
    preview: { phone: 'reward.preview.phone', replay: 'reward.preview.replay', live: 'reward.preview.live', alert: 'reward.preview.alert', spin: 'reward.preview.spin' },
  },
  /**
   * Reward Studio (/app/reward/studio). Repeated tiles add `-<id>`: `${UI.rewardStudio.preset}-${presetId}`,
   * `${UI.rewardStudio.effect}-${effect}`, `${UI.rewardStudio.finish}-${finish}`, `reward-studio.preview.state-<state>`.
   */
  rewardStudio: {
    page: 'reward-studio.page.root', back: 'reward-studio.header.back', saveDraft: 'reward-studio.header.save-draft', publish: 'reward-studio.header.publish', status: 'reward-studio.header.status',
    preset: 'reward-studio.presets.preset', section: 'reward-studio.sections.tab',
    mode: 'reward-studio.celebration.mode', effect: 'reward-studio.celebration.effect', intensity: 'reward-studio.celebration.intensity', duration: 'reward-studio.celebration.duration', haptics: 'reward-studio.celebration.haptics', sound: 'reward-studio.celebration.sound', palette: 'reward-studio.celebration.palette',
    finish: 'reward-studio.card.finish', seal: 'reward-studio.card.seal', pattern: 'reward-studio.card.pattern',
    events: 'reward-studio.advanced.events', classic: 'reward-studio.advanced.classic',
    preview: { phone: 'reward-studio.preview.phone', replay: 'reward-studio.preview.replay', swipe: 'reward-studio.preview.swipe' },
    open: 'reward.studio.open',
  },
  /** Reward Studio: staff check the reference on a customer's metal reward card (counter). */
  rewardCheck: { panel: 'counter.reward-check.panel', summary: 'counter.reward-check.summary', form: 'counter.reward-check.form', input: 'counter.reward-check.input', button: 'counter.reward-check.button', result: 'counter.reward-check.result' },
  /**
   * card-section (earn): What they earn (/app/programs). Field controls are `programs.<kind>.<field>` (kind with '-',
   * e.g. `programs.visit-pack.price-amount`); other saved designs `${UI.programs.other}-<kind>`.
   */
  programs: {
    save: 'programs.actions.save', discard: 'programs.actions.discard', status: 'programs.actions.status', bar: 'programs.actions.bar',
    changeKind: 'programs.header.change-kind', notYet: 'programs.header.not-yet',
    summary: 'programs.summary.lines', card: 'programs.summary.card', summaryToggle: 'programs.summary.toggle',
    other: 'programs.designs.open',
  },
  /** card-section (earn): the shop's own name (Shop details) and the designer's publish state. */
  shopName: { input: 'settings.shop.name', save: 'settings.shop.name-save', status: 'settings.shop.name-status' },
  cardDesigner: { flash: 'card.designer.flash', unpublished: 'card.designer.unpublished', miniPreview: 'card.designer.mini-preview', miniPreviewShow: 'card.designer.mini-preview.show' },
  /** card-section (join): the redesigned join page, its "You're in" screen, the editor's extras and the card page's visit block. */
  joinSection: {
    success: { title: 'join.success.title', card: 'join.success.card', google: 'join.success.google', apple: 'join.success.apple', mock: 'join.success.mock', skip: 'join.success.skip', delete: 'join.success.delete' },
    visit: { address: 'join.visit.address', instagram: 'join.visit.instagram' }, footerPrivacy: 'join.footer.privacy',
    editor: { suggested: 'join-page.settings.suggested', screenForm: 'join-page.preview.screen-form', screenIn: 'join-page.preview.screen-in', words: 'join-page.link.words', wordsInput: 'join-page.link.words-input', wordsSave: 'join-page.link.words-save', poster: 'join-page.link.poster', frame: 'join-page.widgets.preview-frame', marketing: 'join-page.preview.marketing', address: 'join-page.preview.address', instagram: 'join-page.preview.instagram' },
    card: { apple: 'customer-card.wallet.apple', address: 'customer-card.visit.address', instagram: 'customer-card.visit.instagram' },
  },
  notFound: { links: { home: 'not-found.links.home', app: 'not-found.links.app' }, public: { brand: 'not-found.public.brand', home: 'not-found.public.home', app: 'not-found.public.app' } },
} as const;

export function slugPart(s: string, max = 40): string {
  const x = s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return x || 'item';
}

/** The single rule for elements without an explicit id. */
export function deriveHpId(page: string, section: string, element: string): string {
  return `${slugPart(page, 30)}.${slugPart(section, 30)}.${slugPart(element)}`;
}

/** Flatten UI to a list (for tests and docs). */
export function allUiIds(o: unknown = UI): string[] {
  if (typeof o === 'string') return [o];
  return Object.values(o as Record<string, unknown>).flatMap((v) => allUiIds(v));
}
