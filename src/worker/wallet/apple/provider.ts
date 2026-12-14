/**
 * Apple Wallet provider in the same shape as the Google one (WalletProvider). OFF unless APPLE_WALLET_ENABLED.
 *
 * Apple has no server-side "object": the pass lives on the phone and the device pulls a fresh .pkpass from the
 * PassKit web service (routes/apple.ts) after an APNs push with an empty payload. So:
 *   upsertObject  -> bump apple_passes.updated_at, then push every registered device (empty JSON payload)
 *   expireObject  -> voided = 1 (+ push)
 *   ensureClass   -> nothing to do (the design is rendered into each pass)
 *   addMessage    -> Apple has no message API; the change is shown through a field's changeMessage on update
 *   saveUrl       -> the card page's "Add to Apple Wallet" download (issued per card, token rotated)
 * APNs: token-based (.p8 key, ES256 JWT issued to Apple, externally constrained), HTTP/2 to api.push.apple.com.
 * Until the key exists `SimulatedApns` records pushes instead of sending them.
 */
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletMessage, WalletProvider } from '../provider';

export interface ApnsClient {
  readonly kind: 'simulated' | 'apns';
  /** Empty-payload push for a pass update (apns-topic = pass type id). */
  push(pushToken: string, passTypeId: string): Promise<{ ok: boolean; status: number; unregistered?: boolean }>;
}

export class SimulatedApns implements ApnsClient {
  readonly kind = 'simulated' as const;
  readonly sent: { pushToken: string; passTypeId: string }[] = [];
  async push(pushToken: string, passTypeId: string) {
    this.sent.push({ pushToken, passTypeId });
    return { ok: true, status: 200 };
  }
}

export class AppleWalletProvider implements WalletProvider {
  readonly mode = 'apple' as const;
  readonly label: string;
  constructor(private db: D1Database, private cfg: { origin: string; passTypeId: string; simulated: boolean }, private apns: ApnsClient = new SimulatedApns()) {
    this.label = cfg.simulated ? 'Apple Wallet (simulated: not signed by Apple)' : 'Apple Wallet';
  }
  classId(tenantId: string, programId: string) { return `${this.cfg.passTypeId}:${tenantId}:${programId}`; }
  objectId(tenantId: string, memberId: string) { return `${this.cfg.passTypeId}:${tenantId}:${memberId}`; }
  async verifyIssuer(): Promise<ProviderResult> {
    return this.cfg.simulated ? { ok: false, retryable: false, detail: 'simulated: no Pass Type ID certificate' } : { ok: true, retryable: false, detail: 'certificates present' };
  }
  async ensureClass(_p: ProgramSnapshot): Promise<ProviderResult> { return { ok: true, retryable: false, detail: 'apple: no class' }; }
  async upsertObject(_p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult> { return this.touch(m.tenantId, m.memberId, false); }
  async expireObject(m: Pick<MemberSnapshot, 'memberId' | 'tenantId'>): Promise<ProviderResult> { return this.touch(m.tenantId, m.memberId, true); }
  async saveUrl(_p: ProgramSnapshot, _m: MemberSnapshot): Promise<string> { return `${this.cfg.origin}/card#apple`; }
  async addMessage(_t: { type: 'class' | 'object'; id: string }, _msg: WalletMessage): Promise<ProviderResult> {
    return { ok: true, retryable: false, detail: 'apple: no message API (shown via changeMessage on the next update)' };
  }
  async removeMessage(): Promise<ProviderResult> { return { ok: true, retryable: false, detail: 'apple: nothing to remove' }; }
  async readBack(t: { type: 'class' | 'object'; id: string }) {
    if (t.type !== 'object') return null;
    const [, tenantId, memberId] = t.id.split(':');
    return (await this.db.prepare(`SELECT serial_number, updated_at, voided FROM apple_passes WHERE tenant_id = ? AND member_id = ?`).bind(tenantId, memberId).first()) ?? null;
  }

  private async touch(tenantId: string, memberId: string, voided: boolean): Promise<ProviderResult> {
    const now = Date.now();
    const r = await this.db.prepare(`UPDATE apple_passes SET updated_at = ?, voided = CASE WHEN ? THEN 1 ELSE voided END WHERE tenant_id = ? AND member_id = ?`).bind(now, voided ? 1 : 0, tenantId, memberId).run();
    if (r.meta.changes === 0) return { ok: true, retryable: false, detail: 'apple: card has no Apple pass' };
    const devices = await this.db.prepare(
      `SELECT d.device_library_id, d.push_token, r.pass_type_id FROM apple_passes p
       JOIN apple_registrations r ON r.serial_number = p.serial_number AND r.tenant_id = p.tenant_id
       JOIN apple_devices d ON d.tenant_id = r.tenant_id AND d.device_library_id = r.device_library_id
       WHERE p.tenant_id = ? AND p.member_id = ?`,
    ).bind(tenantId, memberId).all<{ device_library_id: string; push_token: string; pass_type_id: string }>();
    let failed = 0;
    for (const d of devices.results) {
      const res = await this.apns.push(d.push_token, d.pass_type_id);
      if (res.unregistered) await this.db.prepare(`DELETE FROM apple_registrations WHERE tenant_id = ? AND device_library_id = ?`).bind(tenantId, d.device_library_id).run();
      else if (!res.ok) failed++;
    }
    return failed ? { ok: false, retryable: true, detail: `apns: ${failed} push(es) failed` } : { ok: true, retryable: false, detail: `apple: ${devices.results.length} device(s) notified (${this.apns.kind})` };
  }
}
