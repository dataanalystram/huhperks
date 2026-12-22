/**
 * Google Wallet adapter (Loyalty Class/Object, REST v1).
 * Docs: https://developers.google.com/wallet/retail/loyalty-cards
 *
 * - OAuth2 service-account JWT bearer flow, scope wallet_object.issuer, token cached in-isolate.
 * - Class per shop+program (issuer.huhperks_<shopId>_<programId>); Object per member (issuer.huhperks_<shopId>_<memberId>):
 *   a stable member -> object mapping, so a saved pass is UPDATED, never re-added.
 * - Save link: signed JWT (typ savetowallet) referencing the already-created object.
 * - Errors are classified: 429/5xx/network = retryable, 4xx = permanent (job goes dead with detail).
 * Secrets come only from wrangler secrets; nothing here logs a token or key.
 */
import { googleChallengeFields, googleChallengeTitle } from '../../shared/google-challenge';
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletMessage, WalletProvider } from './provider';
import { signJwtRS256 } from './jwt';
import { badgeUrl, heroImage, heroUrl, themeFor, type WalletTheme } from './artwork';
import { genSpecFor, genUrl, STAMP_LIKE } from './hero-gen';
import { googleArtworkUrl, type GoogleArtStatus } from './google-art-spec';
import { logoAssetOf, plainBand, plainHero, type HeroBand } from '../../shared/card-scene';
import { cardDesign } from '../../shared/schemas/design';
const DEFAULT_DESIGN = cardDesign.parse({});
import { LINK_SCHEME, WALLET_LIMITS, fit, notificationTitle, passFirstName, programTitle, rewardLine, walletBackground } from '../../shared/wallet-rules';

/** Messages kept on a class or object (and referenced by the details template). Oldest are trimmed first. */
export const MAX_MESSAGES = 3;

/**
 * Bumped whenever classBody/objectBody change shape, so every existing class is re-pushed once (the stored class hash
 * covers this) and the next object update lands the new layout on passes already saved.
 * v2 (12 Dec 2026): stamp artwork hero, short programName, no "Card" row / accountId, first name only with consent,
 * "Rewards ready" only when > 0.
 */
export const BODY_VERSION = 7;
// v4 (12 Dec 2026, v3.2): designs without theme artwork get the Worker-generated hero (hero-gen.ts).
// v3 (12 Dec 2026): centred stamp hero with a reward-ready state, merchantLocations cleared with null when the shop has
// none, optional motion-test hero for listed shops.

/** The name drawn on the card face (seal stamps): the card's own name, as in the designer preview. */
const faceName = (p: ProgramSnapshot) => p.wallet?.cardName || p.shopName;
/** roadmap3: the halfway gift on the Reward line, as the preview's "Halfway gift" field shows it (text, stamp N). */
const giftLine = (x: ProgramSnapshot['wallet']) => (x?.heroBand?.gift ? ` · Halfway gift: ${x.heroBand.gift.text} at stamp ${x.heroBand.gift.at}` : '');

/** Explicit null in a PATCH clears a field Google already holds (e.g. "Rewards ready" after a redeem). */
const CLEAR = null;
export const dropNulls = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null)) as T;

/** programTitle / passFirstName live in shared/wallet-rules (the web previews use the same headline). */
export { programTitle, passFirstName };

export interface GoogleConfig {
  issuerId: string;
  saEmail: string;
  saKey: string;
  envTag: string; // stg | prd | loc
  origin: string;
  apiBase?: string;
  tokenUrl?: string;
  fetchImpl?: typeof fetch;
  /** Shops whose FULL card uses the theme's animated GIF hero (device test only; staging var WALLET_HERO_MOTION_TENANTS). */
  motionTenants?: string[];
}

const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
const API = 'https://walletobjects.googleapis.com/walletobjects/v1';
const TOKEN = 'https://oauth2.googleapis.com/token';

const tokenCache = new Map<string, { token: string; exp: number }>();

const safeSuffix = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, '_');

export class GoogleWalletProvider implements WalletProvider {
  readonly mode = 'google' as const;
  readonly label: string;
  private f: typeof fetch;
  constructor(private cfg: GoogleConfig) {
    this.f = cfg.fetchImpl ?? fetch.bind(globalThis);
    this.label = 'Google Wallet (demo issuer: allow-listed test accounts only)';
  }

  classId(tenantId: string, programId: string) {
    return `${this.cfg.issuerId}.huhperks_${safeSuffix(tenantId)}_${safeSuffix(programId)}`;
  }
  objectId(tenantId: string, memberId: string) {
    return `${this.cfg.issuerId}.huhperks_${safeSuffix(tenantId)}_${safeSuffix(memberId)}`;
  }

  private async accessToken(force = false): Promise<string> {
    const key = this.cfg.saEmail;
    const now = Math.floor(Date.now() / 1000);
    const hit = tokenCache.get(key);
    if (!force && hit && hit.exp - 60 > now) return hit.token;
    const tokenUrl = this.cfg.tokenUrl ?? TOKEN;
    const assertion = await signJwtRS256(
      { iss: this.cfg.saEmail, scope: SCOPE, aud: tokenUrl, iat: now, exp: now + 3600 },
      this.cfg.saKey,
    );
    const res = await this.f(tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (!res.ok) throw new ProviderError(res.status, `token endpoint ${res.status}`);
    const j = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) throw new ProviderError(502, 'token endpoint returned no access_token');
    tokenCache.set(key, { token: j.access_token, exp: now + (j.expires_in ?? 3600) });
    return j.access_token;
  }

  private async call(method: string, path: string, body?: unknown, retried = false): Promise<Response> {
    const token = await this.accessToken(retried);
    const res = await this.f(`${this.cfg.apiBase ?? API}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 401 && !retried) return this.call(method, path, body, true);
    return res;
  }

  async verifyIssuer(): Promise<ProviderResult> {
    return this.guard(async () => {
      const res = await this.call('GET', `/loyaltyClass?issuerId=${encodeURIComponent(this.cfg.issuerId)}&maxResults=1`);
      if (res.ok) return { ok: true, retryable: false, detail: 'issuer reachable' };
      return classify(res.status, `issuer check ${res.status}`);
    });
  }

  classBody(p: ProgramSnapshot) {
    const x = p.wallet;
    const challenge = x?.kind === 'challenge' ? x.challenge : undefined;
    const en = (value: string) => ({ defaultValue: { language: 'en-IE', value } });
    // Links (<= 4, http(s)/tel/mailto only so Google shows its icons; Title Case descriptions < 20 characters).
    // Privacy always stays; then booking, review, website, map, in that order of usefulness.
    const extra: { uri: string; description: string; id: string }[] = [];
    if (p.bookingUrl) extra.push({ uri: p.bookingUrl, description: 'Book A Visit', id: 'booking' });
    if (x?.reviewUrl) extra.push({ uri: x.reviewUrl, description: 'Google Review', id: 'review' });
    if (x?.website) extra.push({ uri: x.website, description: 'Website', id: 'website' });
    if (x?.address) extra.push({ uri: `https://maps.google.com/?q=${encodeURIComponent(x.address)}`, description: 'Find Us', id: 'map' });
    const links = [...extra.filter((l) => LINK_SCHEME.test(l.uri)).slice(0, WALLET_LIMITS.linkUris - 1), { uri: p.privacyUrl, description: 'Privacy', id: 'privacy' }];
    // Text modules: exactly two on the whole pass (class: Reward + Terms; the object has none). Shop news goes in messages[].
    const modules = [
      // N12: the line says how stamps are earned (per visit, per item, per amount), never "paid visits" regardless
      { id: 'reward', header: x?.kind === 'spin' ? 'Prizes' : 'Reward', body: x?.challenge ? rewardLine({ kind: 'challenge', rewardText: x.challenge.reward, stampsRequired: p.stampsRequired, challengeDays: x.challenge.days }) : rewardLine({ kind: x?.kind ?? 'stamps', rewardText: p.rewardText, stampsRequired: p.stampsRequired, earn: x?.earn ?? null, currency: x?.currency ?? null }) + giftLine(x) },
      { id: 'terms', header: 'Terms', body: p.rewardTerms },
    ];
    // Challenge uses one class module and one per-object module (Google's two-module recommendation).
    const text = challenge ? [{ id: 'reward', header: 'Reward & Terms', body: [modules[0]!.body, p.rewardTerms].filter(Boolean).join('\n\n') }] : modules;
    const theme = this.theme(p);
    // Logo: the shop's own upload first; else the theme badge (matches the stamp artwork); else the symbol logo.
    const logo = p.logoUrl ?? (theme ? badgeUrl(this.cfg.origin, theme) : null) ?? x?.fallbackLogoUrl ?? `${this.cfg.origin}/brand/wallet/logo-cup.png`;
    // Class hero = the empty card in the theme artwork (each object overrides it with its own balance).
    // v3.2: designs without theme art get the Worker-generated hero (never an empty or broken picture); photo
    // backgrounds of non-stamp kinds keep their photo banner.
    const hero = STAMP_LIKE.has(x?.kind ?? '') && x?.googleArt && !(theme && this.motionFor(p.tenantId)) ? this.genHero(p, 0) : theme
      ? heroImage(heroUrl(this.cfg.origin, theme, 0), theme, 0)
      : x?.heroImageUrl && !STAMP_LIKE.has(x.kind)
        ? { sourceUri: { uri: x.heroImageUrl }, contentDescription: en(`${p.shopName} card background`) }
        : this.genHero(p, 0);
    const ref = (...paths: string[]) => ({ fields: paths.map((fieldPath) => ({ fieldPath })) });
    const item = (...paths: string[]) => ({ item: { firstValue: ref(...paths) } });
    return {
      id: this.classId(p.tenantId, p.programId),
      issuerName: fit(p.shopName, 41), // the shop, as named (Google recommends <= 20 to avoid wrapping; we never mangle the name)
      programName: challenge ? googleChallengeTitle(p.shopName, x?.cardName, challenge.days) : programTitle(p),
      programLogo: { sourceUri: { uri: logo }, contentDescription: en(`${p.shopName} logo`) },
      heroImage: hero ?? CLEAR,
      hexBackgroundColor: walletBackground(x?.headerColor ?? x?.cardColor ?? p.accent),
      countryCode: 'IE',
      reviewStatus: 'UNDER_REVIEW',
      multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
      // accountId carries the card code; it is shown once, under the QR. No custom "Card" label, no details row.
      accountIdLabel: CLEAR,
      textModulesData: text,
      linksModuleData: { uris: links },
      // Google's loyalty template (classTemplateInfo), built only from documented field paths.
      classTemplateInfo: {
        // Row 1: Stamps | Rewards (the Rewards item hides itself when there is none). Row 2: the consented first name
        // (hidden when absent). The hero image sits after row 1.
        cardTemplateOverride: {
          cardRowTemplateInfos: [
            { twoItems: { startItem: { firstValue: ref('object.loyaltyPoints.balance') }, endItem: { firstValue: ref('object.secondaryLoyaltyPoints.balance') } } },
            challenge
              ? { twoItems: { startItem: { firstValue: ref("object.textModulesData['streak']") }, endItem: { firstValue: ref('object.accountName') } } }
              : { oneItem: { item: { firstValue: ref('object.accountName') } } },
          ],
        },
        // Details: messages first (newest few; Google keeps at most MAX_MESSAGES here), then Reward, Terms, links.
        detailsTemplateOverride: {
          detailsItemInfos: [
            ...Array.from({ length: MAX_MESSAGES }, (_, i) => item(`class.messages[${i}]`)),
            ...Array.from({ length: MAX_MESSAGES }, (_, i) => item(`object.messages[${i}]`)),
            item("class.textModulesData['reward']"),
            challenge ? item("object.textModulesData['streak']") : item("class.textModulesData['terms']"),
            ...links.map((l) => item(`class.linksModuleData.uris['${l.id}']`)),
          ],
        },
        listTemplateOverride: { firstRowOption: { fieldOption: ref('object.loyaltyPoints.balance') } },
      },
      // Up to 10 points (Google's limit). None left = null, so a PATCH clears Google's old list (dropped on insert).
      merchantLocations: x?.locations.length ? x.locations.slice(0, 10).map((l) => ({ latitude: l.latitude, longitude: l.longitude })) : CLEAR,
    };
  }

  /** Device test only: this shop's full card shows the animated GIF hero instead of the static PNG. */
  motionFor(tenantId: string): boolean {
    return (this.cfg.motionTenants ?? []).includes(tenantId);
  }

  /**
   * Generated hero (src/worker/wallet/hero-gen.ts) for a design without pre-rendered artwork: design + balance only,
   * public https on this server. Null without an https origin (local dev) or a usable design.
   */
  genHero(p: ProgramSnapshot, filled: number) {
    // https for Google; plain http only for a localhost dev server (the simulated wallet shows the same picture)
    if (!this.cfg.origin.startsWith('https://') && !/^http:\/\/localhost(:\d+)?$/.test(this.cfg.origin)) return null;
    const d = p.wallet ?? { kind: 'stamps', cardColor: DEFAULT_DESIGN.cardColor, stampColor: /^#[0-9a-fA-F]{6}$/.test(p.accent) ? p.accent : DEFAULT_DESIGN.stampColor };
    const hp = 'heroPattern' in d ? d.heroPattern : undefined;
    const hf = 'heroFace' in d ? d.heroFace : undefined;
    const face = hf ? { stampStyle: hf.stampStyle, watermark: hf.watermark, shopName: faceName(p), logoAsset: logoAssetOf(p.logoUrl) } : {};
    const { challenge: _days, heroBand: band, ...look } = d as typeof d & { challenge?: unknown; heroBand?: HeroBand }; // the one-badge hero never draws days
    const spec = genSpecFor({ ...look, cardColor: ('heroColor' in d && d.heroColor) || d.cardColor, ...(hp ? { pattern: hp.generator, lineColor: hp.line, lineOpacity: hp.opacity } : {}), ...face, ...(band && (!p.wallet?.googleArt || !STAMP_LIKE.has(d.kind)) ? { band } : {}) }, p.stampsRequired, filled);
    if (!spec) return null;
    const uri = spec.mode === 's' && p.wallet?.googleArt
      ? googleArtworkUrl(this.cfg.origin, p.wallet.kind === 'spin' ? 'spin' : 'stamps', spec, p.wallet.googleArt, 'check', band?.gift?.at)
      : genUrl(this.cfg.origin, spec);
    const what = spec.mode === 's' ? `${spec.filled} of ${spec.total} stamps` : `${p.shopName} card`;
    return { sourceUri: { uri }, contentDescription: { defaultValue: { language: 'en', value: what } } };
  }

  /** Pre-rendered stamp artwork for this program, only when the server has a public https origin Google can fetch. */
  theme(p: ProgramSnapshot): WalletTheme | null {
    if (!this.cfg.origin.startsWith('https://') || !p.wallet?.symbol) return null;
    // A stamp face or watermark the theme art does not have: the generated hero draws it (preview = Wallet).
    const hf = p.wallet.heroFace;
    if (hf && !plainHero({ stampStyle: hf.stampStyle, watermark: hf.watermark, shopName: faceName(p), logoAsset: logoAssetOf(p.logoUrl) })) return null;
    return themeFor({ kind: p.wallet.kind, symbol: p.wallet.symbol, cardColor: p.wallet.cardColor, stampColor: p.wallet.stampColor }, p.stampsRequired);
  }

  /**
   * roadmap3 (21 Dec 2026): the theme art only for the HERO picture. Stamp-like cards always get the generated v5 hero,
   * which is the editor preview band (two rows of ceil(N/2), edge, halfway gift, backdrop); the theme art keeps the older
   * 4/6-column grid, so it no longer stands in for them. The theme's badge still serves as the class logo (theme()).
   * The device-test motion shops (WALLET_HERO_MOTION_TENANTS, staging only) keep their theme GIF hero.
   */
  heroTheme(p: ProgramSnapshot, motion = false): WalletTheme | null {
    const t = this.theme(p);
    if (!t || motion || !p.wallet?.heroBand) return t;
    return STAMP_LIKE.has(p.wallet.kind) || !plainBand(p.wallet.heroBand) ? null : t;
  }

  /**
   * The object body, used as-is for PATCH (null = clear what an older version of the pass held) and without the nulls
   * for insert. Structured fields only (no object text modules): loyaltyPoints "Stamps", secondaryLoyaltyPoints
   * "Rewards" when > 0, accountName = consented first name, accountId = barcode value = card code (never changes).
   */
  /** design-2: the Challenge hero (v4: the day layout drawn for this card's days done, weekday of day 1 and closed days). */
  challengeHero(p: ProgramSnapshot, m: MemberSnapshot) {
    const x = p.wallet, ch = m.challenge;
    if (!x?.challenge || !ch || x.kind !== 'challenge') return null;
    if (!this.cfg.origin.startsWith('https://') && !/^http:\/\/localhost(:\d+)?$/.test(this.cfg.origin)) return null;
    const hp = x.heroPattern, hf = x.heroFace;
    const spec = genSpecFor({
      kind: 'challenge', cardColor: x.heroColor || x.cardColor, stampColor: x.stampColor, symbol: x.symbol,
      ...(hp ? { pattern: hp.generator, lineColor: hp.line, lineOpacity: hp.opacity } : {}),
      ...(hf ? { stampStyle: hf.stampStyle, watermark: hf.watermark, shopName: faceName(p) } : {}),
      logoAsset: logoAssetOf(p.logoUrl),
      challenge: { layout: x.challenge.layout, startWeekday: ch.startWeekday ?? 0, closedWeekdays: x.challenge.closedWeekdays },
    }, ch.days, ch.done);
    if (!spec) return null;
    const status: GoogleArtStatus = ch.status === 'ready' || ch.status === 'redeemed' || ch.status === 'broken' || ch.status === 'closed' || ch.status === 'pending'
      ? ch.status : ch.todayDone ? 'counted' : 'check';
    const uri = googleArtworkUrl(this.cfg.origin, 'challenge', spec, x.googleArt, status);
    return { sourceUri: { uri }, contentDescription: { defaultValue: { language: 'en', value: googleChallengeFields(ch, x.challenge.layout === 'weeks').alt } } };
  }

  objectBody(p: ProgramSnapshot, m: MemberSnapshot) {
    const ready = m.view.rewardsReady;
    const theme = this.heroTheme(p, this.motionFor(m.tenantId));
    const name = passFirstName(m.firstName);
    const ch = p.wallet?.kind === 'challenge' && m.challenge ? m.challenge : null;
    if (ch) {
      const fields = googleChallengeFields(ch, p.wallet?.challenge?.layout === 'weeks');
      return {
        id: this.objectId(m.tenantId, m.memberId),
        classId: this.classId(p.tenantId, p.programId),
        state: 'ACTIVE',
        accountId: m.memberCode,
        accountName: name ?? CLEAR,
        barcode: { type: 'QR_CODE', value: m.memberCode, alternateText: m.memberCode },
        heroImage: this.challengeHero(p, m) ?? CLEAR,
        loyaltyPoints: { label: 'Day', balance: { string: fields.day } },
        secondaryLoyaltyPoints: { label: 'Today', balance: { string: fields.today } },
        textModulesData: [{ id: 'streak', header: 'Streak', body: fields.streak }],
      };
    }
    return {
      id: this.objectId(m.tenantId, m.memberId),
      classId: this.classId(p.tenantId, p.programId),
      state: 'ACTIVE',
      accountId: m.memberCode,
      accountName: name ?? CLEAR,
      barcode: { type: 'QR_CODE', value: m.memberCode, alternateText: m.memberCode },
      heroImage: STAMP_LIKE.has(p.wallet?.kind ?? '') && p.wallet?.googleArt && !(theme && this.motionFor(m.tenantId)) ? this.genHero(p, m.view.filled) ?? CLEAR : theme
        ? heroImage(heroUrl(this.cfg.origin, theme, m.view.filled, this.motionFor(m.tenantId)), theme, m.view.filled)
        : p.wallet?.heroImageUrl && !STAMP_LIKE.has(p.wallet.kind)
          ? CLEAR // the class photo banner shows through
          : (this.genHero(p, m.view.filled) ?? CLEAR),
      loyaltyPoints: { label: 'Stamps', balance: { string: `${m.view.filled}/${m.view.required}` } },
      secondaryLoyaltyPoints: ready > 0 ? { label: p.wallet?.kind === 'spin' ? 'Spins' : 'Rewards', balance: { int: ready } } : CLEAR,
      // Clears the "Your card" text module older versions put on the object (2 text modules max per pass).
      textModulesData: CLEAR,
    };
  }
  async ensureClass(p: ProgramSnapshot): Promise<ProviderResult> {
    return this.guard(async () => {
      const body = this.classBody(p);
      const patch = await this.call('PATCH', `/loyaltyClass/${encodeURIComponent(body.id)}`, body);
      if (patch.ok) return { ok: true, retryable: false, detail: 'class updated' };
      if (patch.status !== 404) return classify(patch.status, `class patch ${patch.status}${await errText(patch)}`);
      const ins = await this.call('POST', `/loyaltyClass`, dropNulls(body));
      if (ins.ok || ins.status === 409) return { ok: true, retryable: false, detail: 'class created' };
      return classify(ins.status, `class insert ${ins.status}${await errText(ins)}`);
    });
  }

  async upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult> {
    return this.guard(async () => {
      const body = this.objectBody(p, m);
      const patch = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(body.id)}`, body);
      if (patch.ok) return { ok: true, retryable: false, detail: `object v${m.version}` };
      if (patch.status !== 404) return classify(patch.status, `object patch ${patch.status}${await errText(patch)}`);
      const ins = await this.call('POST', `/loyaltyObject`, dropNulls(body));
      if (ins.ok) return { ok: true, retryable: false, detail: `object created v${m.version}` };
      if (ins.status === 409) {
        const again = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(body.id)}`, body);
        if (again.ok) return { ok: true, retryable: false, detail: `object v${m.version}` };
        return classify(again.status, `object patch ${again.status}${await errText(again)}`);
      }
      return classify(ins.status, `object insert ${ins.status}${await errText(ins)}`);
    });
  }

  async saveUrl(p: ProgramSnapshot, m: MemberSnapshot): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const jwt = await signJwtRS256(
      {
        iss: this.cfg.saEmail,
        aud: 'google',
        typ: 'savetowallet',
        iat: now,
        origins: [this.cfg.origin],
        payload: { loyaltyObjects: [{ id: this.objectId(m.tenantId, m.memberId), classId: this.classId(p.tenantId, p.programId) }] },
      },
      this.cfg.saKey,
    );
    return `https://pay.google.com/gp/v/save/${jwt}`;
  }

  /**
   * Card deleted: expire the pass AND take the customer's personal details off it (B1, privacy). Google keeps an
   * expired pass on the phone, so the consented first name (accountName), per-pass text modules and per-pass messages
   * (which can greet by name) are cleared with explicit nulls in the same PATCH.
   */
  expireBody() {
    return { state: 'EXPIRED', accountName: CLEAR, textModulesData: CLEAR, messages: CLEAR };
  }

  async expireObject(m: Pick<MemberSnapshot, 'memberId' | 'tenantId'>): Promise<ProviderResult> {
    return this.guard(async () => {
      const path = `/loyaltyObject/${encodeURIComponent(this.objectId(m.tenantId, m.memberId))}`;
      let res = await this.call('PATCH', path, this.expireBody());
      // Belt and braces: if Google ever refuses a cleared list field (400), still expire and still drop the name.
      if (res.status === 400) res = await this.call('PATCH', path, { state: 'EXPIRED', accountName: CLEAR });
      if (res.ok || res.status === 404) return { ok: true, retryable: false, detail: 'expired' };
      return classify(res.status, `object expire ${res.status}`);
    });
  }

  messageBody(msg: WalletMessage, notify = msg.notify) {
    return {
      id: msg.id,
      header: notificationTitle(msg.header),
      body: fit(msg.body, WALLET_LIMITS.notifyExpanded),
      messageType: notify ? 'TEXT_AND_NOTIFY' : 'TEXT',
      ...(msg.until ? { displayInterval: { end: { date: new Date(msg.until).toISOString() } } } : {}),
    };
  }

  /**
   * addMessage on a class (every holder) or an object (one pass). HuhPerks keeps at most MAX_MESSAGES on a
   * resource (the details template shows exactly those), so the oldest are trimmed first. When Google refuses the notification (3 per pass per 24 h),
   * the message is still added as plain TEXT and the detail says so.
   */
  async addMessage(target: { type: 'class' | 'object'; id: string }, msg: WalletMessage): Promise<ProviderResult> {
    return this.guard(async () => {
      const base = `/${target.type === 'class' ? 'loyaltyClass' : 'loyaltyObject'}/${encodeURIComponent(target.id)}`;
      const cur = await this.call('GET', base);
      if (!cur.ok) return classify(cur.status, `${target.type} read ${cur.status}`);
      const existing = (((await cur.json()) as { messages?: { id?: string }[] }).messages ?? []).filter((x) => x.id !== msg.id);
      if (existing.length >= MAX_MESSAGES) {
        // A class PATCH must carry reviewStatus (Google answers 400 without it); objects take messages alone.
        const trim = await this.call('PATCH', base, { ...(target.type === 'class' ? { reviewStatus: 'UNDER_REVIEW' } : {}), messages: existing.slice(-(MAX_MESSAGES - 1)) });
        if (!trim.ok) return classify(trim.status, `message trim ${trim.status}${await errText(trim)}`);
      }
      const res = await this.call('POST', `${base}/addMessage`, { message: this.messageBody(msg) });
      if (res.ok) return { ok: true, retryable: false, detail: msg.notify ? 'message added with notification' : 'message added' };
      const why = await errText(res);
      if (msg.notify && (res.status === 429 || /quota/i.test(why))) {
        const plain = await this.call('POST', `${base}/addMessage`, { message: this.messageBody(msg, false) });
        if (plain.ok) return { ok: true, retryable: false, detail: 'message added without notification (Google allows 3 per pass per 24 hours)' };
        return classify(plain.status, `addMessage ${plain.status}`);
      }
      return classify(res.status, `addMessage ${res.status}${why}`);
    });
  }

  async removeMessage(target: { type: 'class' | 'object'; id: string }, messageId: string): Promise<ProviderResult> {
    return this.guard(async () => {
      const base = `/${target.type === 'class' ? 'loyaltyClass' : 'loyaltyObject'}/${encodeURIComponent(target.id)}`;
      const cur = await this.call('GET', base);
      if (cur.status === 404) return { ok: true, retryable: false, detail: `${target.type} not found; nothing to withdraw` };
      if (!cur.ok) return classify(cur.status, `${target.type} read ${cur.status}`);
      const all = ((await cur.json()) as { messages?: { id?: string }[] }).messages ?? [];
      const kept = all.filter((x) => x.id !== messageId);
      if (kept.length === all.length) return { ok: true, retryable: false, detail: 'message already gone' };
      // Same PATCH shape as the trim in addMessage: a class PATCH must carry reviewStatus.
      const res = await this.call('PATCH', base, { ...(target.type === 'class' ? { reviewStatus: 'UNDER_REVIEW' } : {}), messages: kept });
      return res.ok ? { ok: true, retryable: false, detail: 'message withdrawn' } : classify(res.status, `message withdraw ${res.status}${await errText(res)}`);
    });
  }

  async readBack(target: { type: 'class' | 'object'; id: string }): Promise<Record<string, unknown> | null> {
    const res = await this.call('GET', `/${target.type === 'class' ? 'loyaltyClass' : 'loyaltyObject'}/${encodeURIComponent(target.id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new ProviderError(res.status, `${target.type} read ${res.status}${await errText(res)}`);
    return (await res.json()) as Record<string, unknown>;
  }

  private async guard(fn: () => Promise<ProviderResult>): Promise<ProviderResult> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ProviderError) return classify(e.status, e.message);
      return { ok: false, retryable: true, detail: 'network error contacting Google' };
    }
  }
}

class ProviderError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

/** Short, credential-free summary of a Google error body (status + message only). */
async function errText(res: Response): Promise<string> {
  try {
    const j = (await res.clone().json()) as { error?: { message?: string } };
    const m = j.error?.message ? cleanGoogleMessage(j.error.message) : '';
    return m ? `: ${m}` : '';
  } catch {
    return '';
  }
}

/**
 * QA 21 Dec 2026: Google's message, safe for last_error and logs: one line, no issuer/class/object ids, no member ids,
 * no query strings, at most 160 characters.
 */
export function cleanGoogleMessage(m: string): string {
  return m.replace(/[\r\n]+/g, ' ')
    .replace(/(https?:\/\/[^\s"'?]+)\?[^\s"']*/g, '$1')
    .replace(/\b\d{6,}\.[A-Za-z0-9_.~-]+/g, '<id>')
    .replace(/\b(?:mbr|ten|prg|ast)_[A-Za-z0-9_-]{22}\b/g, '<id>')
    .replace(/\b\d{10,}\b/g, '<id>')
    .slice(0, 160);
}

/**
 * QA 21 Dec 2026 (P0 #2): Google answers 400 "Image cannot be loaded" when it could not fetch our artwork (cold
 * render, Cloudflare 1102). That is transient: the same push succeeds once the artwork is drawn, so it is retried
 * with backoff instead of going dead after one try.
 */
export const TRANSIENT_GOOGLE_400 = /image cannot be loaded|could not (?:be )?(?:fetch|load|download)|unable to (?:fetch|load|download)|backend error|try again later/i;

export function classify(status: number, detail: string): ProviderResult {
  const retryable = status === 408 || status === 429 || status >= 500 || (status === 400 && TRANSIENT_GOOGLE_400.test(detail));
  return { ok: false, retryable, detail };
}
