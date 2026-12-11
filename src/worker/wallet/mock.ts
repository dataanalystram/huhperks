/**
 * Mock wallet adapter (WALLET_MODE=mock). Stores the exact Class/Object bodies the Google adapter
 * would send, in D1, so staging can rehearse join -> save -> stamp -> update end to end.
 * Labelled "Simulated wallet" everywhere. It is NOT evidence that Google Wallet works.
 */
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletProvider } from './provider';
import { GoogleWalletProvider } from './google';

export class MockWalletProvider implements WalletProvider {
  readonly mode = 'mock' as const;
  readonly label = 'Simulated wallet (test only — nothing is added to Google Wallet)';
  private shape: GoogleWalletProvider;
  constructor(private db: D1Database, private origin: string, envTag: string) {
    // Reuse the real body builders with a fake issuer so payloads match production shape.
    this.shape = new GoogleWalletProvider({ issuerId: '3388000000000000000', saEmail: 'mock@invalid', saKey: '', envTag, origin });
  }
  classId(programId: string) {
    return this.shape.classId(programId);
  }
  objectId(memberId: string) {
    return this.shape.objectId(memberId);
  }
  private async fault(): Promise<ProviderResult | null> {
    const r = await this.db.prepare(`UPDATE mock_wallet_faults SET remaining = remaining - 1 WHERE id = 1 AND remaining > 0`).run();
    return r.meta.changes > 0 ? { ok: false, retryable: true, detail: 'mock 503 (injected)' } : null;
  }
  async verifyIssuer(): Promise<ProviderResult> {
    return { ok: true, retryable: false, detail: 'mock issuer' };
  }
  async ensureClass(p: ProgramSnapshot): Promise<ProviderResult> {
    const f = await this.fault();
    if (f) return f;
    const body = this.shape.classBody(p);
    await this.db
      .prepare(`INSERT INTO mock_wallet_classes (class_id, body_json, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(class_id) DO UPDATE SET body_json = excluded.body_json, updated_at = excluded.updated_at`)
      .bind(body.id, JSON.stringify(body), Date.now())
      .run();
    return { ok: true, retryable: false, detail: 'mock class saved' };
  }
  async upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult> {
    const f = await this.fault();
    if (f) return f;
    const body = this.shape.objectBody(p, m);
    await this.db
      .prepare(`INSERT INTO mock_wallet_objects (object_id, class_id, body_json, version, updated_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(object_id) DO UPDATE SET body_json = excluded.body_json, version = excluded.version, updated_at = excluded.updated_at`)
      .bind(body.id, body.classId, JSON.stringify(body), m.version, Date.now())
      .run();
    return { ok: true, retryable: false, detail: `mock object v${m.version}` };
  }
  async saveUrl(_p: ProgramSnapshot, m: MemberSnapshot): Promise<string> {
    return `${this.origin}/mock-wallet?object=${encodeURIComponent(this.objectId(m.memberId))}`;
  }
  async expireObject(m: Pick<MemberSnapshot, 'memberId'>): Promise<ProviderResult> {
    await this.db.prepare(`UPDATE mock_wallet_objects SET state = 'EXPIRED', updated_at = ? WHERE object_id = ?`)
      .bind(Date.now(), this.objectId(m.memberId)).run();
    return { ok: true, retryable: false, detail: 'mock expired' };
  }
}
