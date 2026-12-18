/**
 * Mock wallet adapter (WALLET_MODE=mock). Stores the exact Class/Object bodies the Google adapter
 * would send, in D1, so staging can rehearse join -> save -> stamp -> update end to end.
 * Labelled "Simulated wallet" everywhere. It is NOT evidence that Google Wallet works.
 */
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletMessage, WalletProvider } from './provider';
import { GoogleWalletProvider, MAX_MESSAGES, dropNulls } from './google';

export class MockWalletProvider implements WalletProvider {
  readonly mode = 'mock' as const;
  readonly label = 'Simulated wallet (test only — nothing is added to Google Wallet)';
  private shape: GoogleWalletProvider;
  constructor(private db: D1Database, private origin: string, envTag: string) {
    // Reuse the real body builders with a fake issuer so payloads match production shape.
    this.shape = new GoogleWalletProvider({ issuerId: '3388000000000000000', saEmail: 'mock@invalid', saKey: '', envTag, origin });
  }
  classId(tenantId: string, programId: string) {
    return this.shape.classId(tenantId, programId);
  }
  objectId(tenantId: string, memberId: string) {
    return this.shape.objectId(tenantId, memberId);
  }
  /** HP-SEC-02 (v5): faults are per shop (mock_wallet_faults_t); the global row 1 stays for local test fixtures only. */
  private async fault(tenantId?: string): Promise<ProviderResult | null> {
    const own = tenantId ? await this.db.prepare(`UPDATE mock_wallet_faults_t SET remaining = remaining - 1 WHERE tenant_id = ? AND remaining > 0`).bind(tenantId).run() : null;
    const r = own && own.meta.changes > 0 ? own : await this.db.prepare(`UPDATE mock_wallet_faults SET remaining = remaining - 1 WHERE id = 1 AND remaining > 0`).run();
    return r.meta.changes > 0 ? { ok: false, retryable: true, detail: 'mock 503 (injected)' } : null;
  }
  async verifyIssuer(): Promise<ProviderResult> {
    return { ok: true, retryable: false, detail: 'mock issuer' };
  }
  async ensureClass(p: ProgramSnapshot): Promise<ProviderResult> {
    const f = await this.fault(p.tenantId);
    if (f) return f;
    const body = dropNulls(this.shape.classBody(p)); // a cleared field (null) is simply absent, as on Google
    await this.db
      .prepare(`INSERT INTO mock_wallet_classes (class_id, body_json, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(class_id) DO UPDATE SET body_json = CASE WHEN json_extract(mock_wallet_classes.body_json, '$.messages') IS NULL THEN excluded.body_json ELSE json_set(excluded.body_json, '$.messages', json(json_extract(mock_wallet_classes.body_json, '$.messages'))) END, updated_at = excluded.updated_at`)
      .bind(body.id, JSON.stringify(body), Date.now())
      .run();
    return { ok: true, retryable: false, detail: 'mock class saved' };
  }
  async upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult> {
    const f = await this.fault(m.tenantId);
    if (f) return f;
    const body = dropNulls(this.shape.objectBody(p, m));
    await this.db
      .prepare(`INSERT INTO mock_wallet_objects (object_id, class_id, body_json, version, updated_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(object_id) DO UPDATE SET body_json = CASE WHEN json_extract(mock_wallet_objects.body_json, '$.messages') IS NULL THEN excluded.body_json ELSE json_set(excluded.body_json, '$.messages', json(json_extract(mock_wallet_objects.body_json, '$.messages'))) END, version = excluded.version, updated_at = excluded.updated_at`)
      .bind(body.id, body.classId, JSON.stringify(body), m.version, Date.now())
      .run();
    return { ok: true, retryable: false, detail: `mock object v${m.version}` };
  }
  async saveUrl(_p: ProgramSnapshot, m: MemberSnapshot): Promise<string> {
    return `${this.origin}/mock-wallet?object=${encodeURIComponent(this.objectId(m.tenantId, m.memberId))}`;
  }
  async expireObject(m: Pick<MemberSnapshot, 'memberId' | 'tenantId'>): Promise<ProviderResult> {
    const f = await this.fault(m.tenantId);
    if (f) return f;
    // Same PATCH as Google (expireBody): EXPIRED, and the fields sent as null (name, text modules, messages) are gone.
    const cleared = Object.keys(this.shape.expireBody()).filter((k) => k !== 'state').map((k) => `'$.${k}'`).join(', ');
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant JSON paths from code are interpolated; every value is a ? binding
    await this.db.prepare(`UPDATE mock_wallet_objects SET state = 'EXPIRED', body_json = json_set(json_remove(body_json, ${cleared}), '$.state', 'EXPIRED'), updated_at = ? WHERE object_id = ?`)
      .bind(Date.now(), this.objectId(m.tenantId, m.memberId)).run();
    return { ok: true, retryable: false, detail: 'mock expired' };
  }
  async readBack(target: { type: 'class' | 'object'; id: string }): Promise<Record<string, unknown> | null> {
    const table = target.type === 'class' ? 'mock_wallet_classes' : 'mock_wallet_objects';
    const key = target.type === 'class' ? 'class_id' : 'object_id';
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    const row = await this.db.prepare(`SELECT body_json FROM ${table} WHERE ${key} = ?`).bind(target.id).first<{ body_json: string }>();
    return row ? (JSON.parse(row.body_json) as Record<string, unknown>) : null;
  }
  async removeMessage(target: { type: 'class' | 'object'; id: string }, messageId: string): Promise<ProviderResult> {
    const f = await this.fault();
    if (f) return f;
    const table = target.type === 'class' ? 'mock_wallet_classes' : 'mock_wallet_objects';
    const key = target.type === 'class' ? 'class_id' : 'object_id';
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    const row = await this.db.prepare(`SELECT body_json FROM ${table} WHERE ${key} = ?`).bind(target.id).first<{ body_json: string }>();
    if (!row) return { ok: true, retryable: false, detail: `mock ${target.type} not found; nothing to withdraw` };
    const body = JSON.parse(row.body_json) as { messages?: { id?: string }[] };
    const before = body.messages ?? [];
    body.messages = before.filter((x) => x.id !== messageId);
    if (body.messages.length === before.length) return { ok: true, retryable: false, detail: 'mock message already gone' };
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    await this.db.prepare(`UPDATE ${table} SET body_json = ?, updated_at = ? WHERE ${key} = ?`).bind(JSON.stringify(body), Date.now(), target.id).run();
    return { ok: true, retryable: false, detail: 'mock message withdrawn' };
  }
  /** Appends the exact message body Google would get to the stored class/object (max MAX_MESSAGES, oldest dropped). */
  async addMessage(target: { type: 'class' | 'object'; id: string }, msg: WalletMessage): Promise<ProviderResult> {
    const f = await this.fault();
    if (f) return f;
    const table = target.type === 'class' ? 'mock_wallet_classes' : 'mock_wallet_objects';
    const key = target.type === 'class' ? 'class_id' : 'object_id';
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    const row = await this.db.prepare(`SELECT body_json FROM ${table} WHERE ${key} = ?`).bind(target.id).first<{ body_json: string }>();
    if (!row) return { ok: false, retryable: false, detail: `mock ${target.type} not found` };
    const body = JSON.parse(row.body_json) as { messages?: unknown[] };
    body.messages = [...(body.messages ?? []), this.shape.messageBody(msg)].slice(-MAX_MESSAGES);
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    await this.db.prepare(`UPDATE ${table} SET body_json = ?, updated_at = ? WHERE ${key} = ?`).bind(JSON.stringify(body), Date.now(), target.id).run();
    return { ok: true, retryable: false, detail: msg.notify ? 'mock message added with notification' : 'mock message added' };
  }
}
