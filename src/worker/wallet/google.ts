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
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletMessage, WalletProvider } from './provider';
import { signJwtRS256 } from './jwt';

export interface GoogleConfig {
  issuerId: string;
  saEmail: string;
  saKey: string;
  envTag: string; // stg | prd | loc
  origin: string;
  apiBase?: string;
  tokenUrl?: string;
  fetchImpl?: typeof fetch;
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
    const en = (value: string) => ({ defaultValue: { language: 'en-IE', value } });
    const links: { uri: string; description: string; id: string }[] = [];
    if (x?.reviewUrl) links.push({ uri: x.reviewUrl, description: 'Leave us a Google review', id: 'review' });
    if (p.bookingUrl) links.push({ uri: p.bookingUrl, description: 'Book your next visit', id: 'booking' });
    if (x?.website) links.push({ uri: x.website, description: 'Website', id: 'website' });
    links.push({ uri: p.privacyUrl, description: 'Privacy', id: 'privacy' });
    const text = [
      { id: 'reward', header: x?.kind === 'spin' ? 'Prizes' : 'Reward', body: `${p.rewardText} after ${p.stampsRequired} paid visits` },
      { id: 'terms', header: 'Terms', body: p.rewardTerms },
    ];
    if (x?.hours) text.push({ id: 'hours', header: 'Opening hours', body: x.hours });
    if (x?.address) text.push({ id: 'address', header: 'Find us', body: x.address });
    const logo = p.logoUrl ?? x?.fallbackLogoUrl ?? `${this.cfg.origin}/brand/wallet/logo-cup.png`;
    return {
      id: this.classId(p.tenantId, p.programId),
      issuerName: p.shopName.slice(0, 40),
      programName: (x?.cardName || `${p.shopName} stamp card`).slice(0, 60),
      programLogo: { sourceUri: { uri: logo }, contentDescription: en(`${p.shopName} logo`) },
      ...(x?.heroImageUrl ? { heroImage: { sourceUri: { uri: x.heroImageUrl }, contentDescription: en(`${p.shopName} card background`) } } : {}),
      hexBackgroundColor: (x?.cardColor ?? p.accent).toLowerCase(),
      countryCode: 'IE',
      reviewStatus: 'UNDER_REVIEW',
      multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
      accountIdLabel: 'Card',
      textModulesData: text,
      linksModuleData: { uris: links },
      ...(x?.locations.length ? { merchantLocations: x.locations.slice(0, 10).map((l) => ({ latitude: l.latitude, longitude: l.longitude })) } : {}),
    };
  }

  objectBody(p: ProgramSnapshot, m: MemberSnapshot) {
    const ready = m.view.rewardsReady;
    return {
      id: this.objectId(m.tenantId, m.memberId),
      classId: this.classId(p.tenantId, p.programId),
      state: 'ACTIVE',
      accountId: m.memberCode,
      accountName: 'Member',
      barcode: { type: 'QR_CODE', value: m.memberCode, alternateText: m.memberCode },
      loyaltyPoints: { label: 'Stamps', balance: { string: `${m.view.filled}/${m.view.required}` } },
      secondaryLoyaltyPoints: { label: p.wallet?.kind === 'spin' ? 'Spins ready' : 'Rewards ready', balance: { int: ready } },
      textModulesData: [{ id: 'status', header: 'Your card', body: m.view.label }],
    };
  }

  async ensureClass(p: ProgramSnapshot): Promise<ProviderResult> {
    return this.guard(async () => {
      const body = this.classBody(p);
      const patch = await this.call('PATCH', `/loyaltyClass/${encodeURIComponent(body.id)}`, body);
      if (patch.ok) return { ok: true, retryable: false, detail: 'class updated' };
      if (patch.status !== 404) return classify(patch.status, `class patch ${patch.status}${await errText(patch)}`);
      const ins = await this.call('POST', `/loyaltyClass`, body);
      if (ins.ok || ins.status === 409) return { ok: true, retryable: false, detail: 'class created' };
      return classify(ins.status, `class insert ${ins.status}${await errText(ins)}`);
    });
  }

  async upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult> {
    return this.guard(async () => {
      const body = this.objectBody(p, m);
      const patch = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(body.id)}`, body);
      if (patch.ok) return { ok: true, retryable: false, detail: `object v${m.version}` };
      if (patch.status !== 404) return classify(patch.status, `object patch ${patch.status}`);
      const ins = await this.call('POST', `/loyaltyObject`, body);
      if (ins.ok) return { ok: true, retryable: false, detail: `object created v${m.version}` };
      if (ins.status === 409) {
        const again = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(body.id)}`, body);
        if (again.ok) return { ok: true, retryable: false, detail: `object v${m.version}` };
        return classify(again.status, `object patch ${again.status}`);
      }
      return classify(ins.status, `object insert ${ins.status}`);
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

  async expireObject(m: Pick<MemberSnapshot, 'memberId' | 'tenantId'>): Promise<ProviderResult> {
    return this.guard(async () => {
      const res = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(this.objectId(m.tenantId, m.memberId))}`, { state: 'EXPIRED' });
      if (res.ok || res.status === 404) return { ok: true, retryable: false, detail: 'expired' };
      return classify(res.status, `object expire ${res.status}`);
    });
  }

  messageBody(msg: WalletMessage, notify = msg.notify) {
    return {
      id: msg.id,
      header: msg.header.slice(0, 60),
      body: msg.body.slice(0, 500),
      messageType: notify ? 'TEXT_AND_NOTIFY' : 'TEXT',
      ...(msg.until ? { displayInterval: { end: { date: new Date(msg.until).toISOString() } } } : {}),
    };
  }

  /**
   * addMessage on a class (every holder) or an object (one pass). Google keeps at most 10 messages on a
   * resource, so the oldest are trimmed first. When Google refuses the notification (3 per pass per 24 h),
   * the message is still added as plain TEXT and the detail says so.
   */
  async addMessage(target: { type: 'class' | 'object'; id: string }, msg: WalletMessage): Promise<ProviderResult> {
    return this.guard(async () => {
      const base = `/${target.type === 'class' ? 'loyaltyClass' : 'loyaltyObject'}/${encodeURIComponent(target.id)}`;
      const cur = await this.call('GET', base);
      if (!cur.ok) return classify(cur.status, `${target.type} read ${cur.status}`);
      const existing = (((await cur.json()) as { messages?: { id?: string }[] }).messages ?? []).filter((x) => x.id !== msg.id);
      if (existing.length >= 10) {
        const trim = await this.call('PATCH', base, { messages: existing.slice(-9) });
        if (!trim.ok) return classify(trim.status, `message trim ${trim.status}`);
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
    const m = j.error?.message?.replace(/[\r\n]+/g, ' ').slice(0, 160);
    return m ? `: ${m}` : '';
  } catch {
    return '';
  }
}

export function classify(status: number, detail: string): ProviderResult {
  const retryable = status === 408 || status === 429 || status >= 500;
  return { ok: false, retryable, detail };
}
