/**
 * One source of truth for "is this card in a Wallet" (card-section N14). The hub ("N in their Wallet"), the customer
 * detail ("Saved / Not saved yet"), Today and the Messages composer all count the same thing: a wallet_refs row made
 * by the CURRENT provider (mock or google) for an active card. prepareSave (services/wallet-save.ts) writes it, and
 * stamps saved_at, when the customer taps Save and the pass object is created, the same way in mock and google mode.
 * A ref left by another provider (a card prepared while the server ran the simulated wallet) is not counted: there is
 * no pass for it at the current provider yet.
 */
export async function savedPassCount(db: D1Database, tenantId: string, providerMode: string | null): Promise<number> {
  const r = await db
    .prepare(`SELECT COUNT(*) AS n FROM wallet_refs w JOIN members m ON m.id = w.member_id AND m.tenant_id = w.tenant_id
              WHERE w.tenant_id = ? AND m.status = 'active' AND (? IS NULL OR w.provider = ?)`)
    .bind(tenantId, providerMode, providerMode)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export interface MemberWallet { provider: string; saved: boolean; savedAt: string | null }

export async function memberWallet(db: D1Database, tenantId: string, memberId: string, providerMode: string | null): Promise<MemberWallet | null> {
  const w = await db.prepare(`SELECT provider, saved_at, created_at FROM wallet_refs WHERE member_id = ? AND tenant_id = ?`).bind(memberId, tenantId)
    .first<{ provider: string; saved_at: number | null; created_at: number }>();
  if (!w) return null;
  const saved = providerMode === null || w.provider === providerMode;
  const at = w.saved_at ?? w.created_at;
  return { provider: w.provider, saved, savedAt: saved && at ? new Date(at).toISOString() : null };
}
