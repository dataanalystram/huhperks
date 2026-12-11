/**
 * Google Wallet adapter (Loyalty Class/Object, REST v1).
 * Docs: https://developers.google.com/wallet/retail/loyalty-cards
 *
 * - OAuth2 service-account JWT bearer flow, scope wallet_object.issuer, token cached in-isolate.
 * - Class per program (issuer.hp-<env>-<programId>); Object per member (issuer.hp-<env>-<memberId>):
 *   a stable member -> object mapping, so a saved pass is UPDATED, never re-added.
 * - Save link: signed JWT (typ savetowallet) referencing the already-created object.
 * - Errors are classified: 429/5xx/network = retryable, 4xx = permanent (job goes dead with detail).
 * Secrets come only from wrangler secrets; nothing here logs a token or key.
 */
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletProvider } from './provider';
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

  classId(programId: string) {
    return `${this.cfg.issuerId}.hp-${this.cfg.envTag}-${safeSuffix(programId)}`;
  }
  objectId(memberId: string) {
    return `${this.cfg.issuerId}.hp-${this.cfg.envTag}-${safeSuffix(memberId)}`;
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
    const links = [{ uri: p.privacyUrl, description: 'Privacy', id: 'privacy' }];
    if (p.bookingUrl) links.push({ uri: p.bookingUrl, description: 'Book your next visit', id: 'booking' });
    return {
      id: this.classId(p.programId),
      issuerName: p.shopName,
      programName: `${p.shopName} stamp card`,
      programLogo: {
        sourceUri: { uri: p.logoUrl ?? `${this.cfg.origin}/brand/stamp-${p.template}.png` },
        contentDescription: { defaultValue: { language: 'en-IE', value: `${p.shopName} logo` } },
      },
      hexBackgroundColor: p.accent,
      countryCode: 'IE',
      reviewStatus: 'UNDER_REVIEW',
      multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
      textModulesData: [
        { id: 'reward', header: 'Reward', body: `${p.rewardText} after ${p.stampsRequired} paid visits` },
        { id: 'terms', header: 'Terms', body: p.rewardTerms },
      ],
      linksModuleData: { uris: links },
    };
  }

  objectBody(p: ProgramSnapshot, m: MemberSnapshot) {
    return {
      id: this.objectId(m.memberId),
      classId: this.classId(p.programId),
      state: 'ACTIVE',
      accountId: m.memberCode,
      accountName: 'Member',
      barcode: { type: 'QR_CODE', value: m.memberCode, alternateText: m.memberCode },
      loyaltyPoints: { label: 'Stamps', balance: { string: `${m.view.filled}/${m.view.required}` } },
      secondaryLoyaltyPoints: { label: 'Rewards ready', balance: { int: m.view.rewardsReady } },
      textModulesData: [{ id: 'status', header: 'Your card', body: m.view.label }],
    };
  }

  async ensureClass(p: ProgramSnapshot): Promise<ProviderResult> {
    return this.guard(async () => {
      const body = this.classBody(p);
      const put = await this.call('PUT', `/loyaltyClass/${encodeURIComponent(body.id)}`, body);
      if (put.ok) return { ok: true, retryable: false, detail: 'class updated' };
      if (put.status !== 404) return classify(put.status, `class update ${put.status}`);
      const ins = await this.call('POST', `/loyaltyClass`, body);
      if (ins.ok || ins.status === 409) return { ok: true, retryable: false, detail: 'class created' };
      return classify(ins.status, `class insert ${ins.status}`);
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
        payload: { loyaltyObjects: [{ id: this.objectId(m.memberId), classId: this.classId(p.programId) }] },
      },
      this.cfg.saKey,
    );
    return `https://pay.google.com/gp/v/save/${jwt}`;
  }

  async expireObject(m: Pick<MemberSnapshot, 'memberId'>): Promise<ProviderResult> {
    return this.guard(async () => {
      const res = await this.call('PATCH', `/loyaltyObject/${encodeURIComponent(this.objectId(m.memberId))}`, { state: 'EXPIRED' });
      if (res.ok || res.status === 404) return { ok: true, retryable: false, detail: 'expired' };
      return classify(res.status, `object expire ${res.status}`);
    });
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

export function classify(status: number, detail: string): ProviderResult {
  const retryable = status === 408 || status === 429 || status >= 500;
  return { ok: false, retryable, detail };
}
