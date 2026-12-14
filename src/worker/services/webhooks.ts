/**
 * Domain events + webhooks (v5).
 *
 * Events: `domain_events` is written by SQL triggers in the same transaction as each business fact (migration 0012).
 * Webhooks: every active endpoint subscribed to an event type gets one `webhook_deliveries` row per event
 * (UNIQUE(endpoint_id, event_id) makes fan-out idempotent). The cron delivers due rows with a lease, bounded
 * exponential backoff and a dead-letter state after MAX_ATTEMPTS.
 *
 * Signing (crypto agility, docs/security/crypto-inventory.md):
 *   secret     = HMAC-SHA-256(WEBHOOK_SIGNING_MASTER, `${endpointId}:${keyVersion}`)  -- derived, never stored
 *   stored     = 'sha256:' + hex(SHA-256(secret))                                    -- fingerprint only
 *   header     HuhPerks-Signature: t=<unix s>,kid=<endpointId>.v<keyVersion>,alg=hmac-sha256,v1=<hex HMAC(secret, `${t}.${body}`)>
 *   receivers  recompute the HMAC, compare in constant time and reject a `t` older than 5 minutes (replay window),
 *              and de-duplicate on HuhPerks-Event-Id.
 */
import { b64url, hex, randomBytes, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { id as newId } from '../lib/crypto';

export const WEBHOOK_ALG = 'hmac-sha256';
export const WEBHOOK_TOLERANCE_S = 300;
export const WEBHOOK_MAX_ATTEMPTS = 8;
export const WEBHOOK_LEASE_MS = 30_000;
export const WEBHOOK_TIMEOUT_MS = 10_000;
export const WEBHOOK_MAX_ENDPOINTS = 5;

/** Event types a shop can subscribe to (the triggers in 0012 write exactly these). */
export const EVENT_TYPES = [
  'card.joined', 'card.deleted',
  'visit.recorded', 'visit.reversed',
  'reward.redeemed', 'reward.reversed',
  'campaign.scheduled', 'campaign.sent', 'campaign.cancelled',
  'service_notice.scheduled', 'service_notice.sent', 'service_notice.cancelled',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export function webhookBackoffMs(attempt: number): number {
  // 1m, 2m, 4m, 8m ... capped at 6h
  return Math.min(60_000 * 2 ** Math.max(0, attempt - 1), 6 * 3600_000);
}

/** Master key must be >= 256 bits of entropy (>= 43 base64url chars / 64 hex chars). */
export function masterOk(master: string | undefined): master is string {
  return typeof master === 'string' && master.length >= 43;
}

async function hmacKey(raw: string | Uint8Array): Promise<CryptoKey> {
  const bytes = typeof raw === 'string' ? new TextEncoder().encode(raw) : raw;
  return crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
async function hmacHex(key: CryptoKey, msg: string): Promise<string> {
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg)));
}

/** The endpoint's signing secret, derived from the master key. Shown to the owner once (create / rotate). */
export async function deriveSecret(master: string, endpointId: string, keyVersion: number): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(master), new TextEncoder().encode(`${endpointId}:${keyVersion}`));
  return `whsec_${b64url(mac)}`;
}
export async function secretFingerprint(secret: string): Promise<string> {
  return `sha256:${await sha256Hex(secret)}`;
}

export async function signPayload(secret: string, body: string, t: number, kid: string): Promise<string> {
  const v1 = await hmacHex(await hmacKey(secret), `${t}.${body}`);
  return `t=${t},kid=${kid},alg=${WEBHOOK_ALG},v1=${v1}`;
}

/** Receiver-side verification (also used by tests and documented for integrators). */
export async function verifySignature(secret: string, body: string, header: string, nowS = Math.floor(Date.now() / 1000)): Promise<boolean> {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=', 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || Math.abs(nowS - t) > WEBHOOK_TOLERANCE_S) return false;
  if (parts.alg !== WEBHOOK_ALG || !parts.v1) return false;
  const want = await hmacHex(await hmacKey(secret), `${t}.${body}`);
  return timingSafeEqual(want, parts.v1);
}

/** https only, a DNS name (no IP literals), no local/internal names, no credentials, default port. */
export function webhookUrlProblem(u: string): string | null {
  let x: URL;
  try { x = new URL(u); } catch { return 'Use a full https:// address'; }
  if (x.protocol !== 'https:') return 'Webhooks must use https://';
  if (x.username || x.password) return 'No user name or password in the address';
  if (x.port && x.port !== '443') return 'Use the standard https port';
  const h = x.hostname.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('[') || h.includes(':')) return 'Use a host name, not an IP address';
  if (!h.includes('.') || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|example|invalid)$/.test(h)) return 'Use a public host name';
  if (u.length > 500) return 'Address is too long';
  return null;
}

export interface EndpointRow { id: string; tenant_id: string; url: string; description: string; events_json: string; secret_hash: string; key_version: number; status: string; created_at: number; updated_at: number }

export function endpointJson(r: EndpointRow) {
  return { id: r.id, url: r.url, description: r.description, events: JSON.parse(r.events_json) as string[], status: r.status, keyVersion: r.key_version, secretFingerprint: r.secret_hash.slice(-8), createdAt: r.created_at, updatedAt: r.updated_at };
}

export async function createEndpoint(db: D1Database, master: string, a: { tenantId: string; userId: string; url: string; description: string; events: string[]; now?: number }) {
  const now = a.now ?? Date.now();
  const id = newId('whk');
  const secret = await deriveSecret(master, id, 1);
  await db.prepare(
    `INSERT INTO webhook_endpoints (id, tenant_id, url, description, events_json, secret_hash, key_version, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 'active', ?, ?, ?)`,
  ).bind(id, a.tenantId, a.url, a.description, JSON.stringify(a.events), await secretFingerprint(secret), a.userId, now, now).run();
  const row = await db.prepare(`SELECT * FROM webhook_endpoints WHERE id = ? AND tenant_id = ?`).bind(id, a.tenantId).first<EndpointRow>();
  return { endpoint: endpointJson(row!), secret };
}

export async function rotateEndpoint(db: D1Database, master: string, tenantId: string, id: string, now = Date.now()) {
  const row = await db.prepare(`SELECT * FROM webhook_endpoints WHERE id = ? AND tenant_id = ?`).bind(id, tenantId).first<EndpointRow>();
  if (!row) return null;
  const v = row.key_version + 1;
  const secret = await deriveSecret(master, id, v);
  await db.prepare(`UPDATE webhook_endpoints SET key_version = ?, secret_hash = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`).bind(v, await secretFingerprint(secret), now, id, tenantId).run();
  return { endpoint: endpointJson({ ...row, key_version: v, secret_hash: await secretFingerprint(secret), updated_at: now }), secret };
}

/** Fan new events out to subscribed endpoints (idempotent). Returns the number of deliveries created. */
export async function fanOutEvents(db: D1Database, now = Date.now(), limit = 200): Promise<number> {
  const evts = await db.prepare(`SELECT seq, id, tenant_id, type FROM domain_events WHERE fanned_out = 0 ORDER BY seq LIMIT ?`).bind(limit).all<{ seq: number; id: string; tenant_id: string; type: string }>();
  if (!evts.results.length) return 0;
  const tenants = [...new Set(evts.results.map((e) => e.tenant_id))];
  const eps = new Map<string, EndpointRow[]>();
  for (const t of tenants) {
    eps.set(t, (await db.prepare(`SELECT * FROM webhook_endpoints WHERE tenant_id = ? AND status = 'active'`).bind(t).all<EndpointRow>()).results);
  }
  const stmts: D1PreparedStatement[] = [];
  for (const e of evts.results) {
    for (const ep of eps.get(e.tenant_id) ?? []) {
      const want = JSON.parse(ep.events_json) as string[];
      if (!want.includes('*') && !want.includes(e.type)) continue;
      stmts.push(
        db.prepare(`INSERT OR IGNORE INTO webhook_deliveries (id, tenant_id, endpoint_id, event_id, status, attempts, next_attempt_at, created_at) VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)`)
          .bind(newId('whd'), e.tenant_id, ep.id, e.id, now, now),
      );
    }
    stmts.push(db.prepare(`UPDATE domain_events SET fanned_out = 1 WHERE seq = ? AND tenant_id = ?`).bind(e.seq, e.tenant_id));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length - evts.results.length;
}

export interface DeliverReport { picked: number; succeeded: number; retried: number; dead: number }

/** Deliver due webhook rows. `fetcher` is injectable for tests. */
export async function deliverWebhooks(
  db: D1Database,
  master: string | undefined,
  o: { now?: number; limit?: number; tenantId?: string; fetcher?: typeof fetch } = {},
): Promise<DeliverReport> {
  const now = o.now ?? Date.now();
  const rep: DeliverReport = { picked: 0, succeeded: 0, retried: 0, dead: 0 };
  if (!masterOk(master)) return rep; // webhooks are off without a master key; deliveries wait
  const f = o.fetcher ?? fetch;
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const due = await db.prepare(
    `SELECT d.id, d.tenant_id, d.endpoint_id, d.event_id, d.attempts FROM webhook_deliveries d
     WHERE d.status IN ('pending','delivering') AND d.next_attempt_at <= ? AND d.lease_until <= ?${o.tenantId ? ' AND d.tenant_id = ?' : ''}
     ORDER BY d.next_attempt_at LIMIT ?`,
  ).bind(now, now, ...(o.tenantId ? [o.tenantId] : []), o.limit ?? 25).all<{ id: string; tenant_id: string; endpoint_id: string; event_id: string; attempts: number }>();
  for (const d of due.results) {
    const lease = await db.prepare(`UPDATE webhook_deliveries SET status = 'delivering', lease_until = ? WHERE id = ? AND tenant_id = ? AND lease_until <= ? AND status IN ('pending','delivering')`)
      .bind(now + WEBHOOK_LEASE_MS, d.id, d.tenant_id, now).run();
    if (lease.meta.changes === 0) continue;
    rep.picked++;
    const ep = await db.prepare(`SELECT * FROM webhook_endpoints WHERE id = ? AND tenant_id = ?`).bind(d.endpoint_id, d.tenant_id).first<EndpointRow>();
    const ev = await db.prepare(`SELECT id, type, version, subject_type, subject_id, payload_json, occurred_at FROM domain_events WHERE id = ? AND tenant_id = ?`).bind(d.event_id, d.tenant_id)
      .first<{ id: string; type: string; version: number; subject_type: string; subject_id: string; payload_json: string; occurred_at: number }>();
    if (!ep || !ev || ep.status !== 'active') {
      await db.prepare(`UPDATE webhook_deliveries SET status = 'dead', last_error = ?, lease_until = 0 WHERE id = ? AND tenant_id = ?`).bind(!ep || ep.status !== 'active' ? 'endpoint disabled' : 'event missing', d.id, d.tenant_id).run();
      rep.dead++;
      continue;
    }
    const body = JSON.stringify({ id: ev.id, type: ev.type, version: ev.version, occurredAt: new Date(ev.occurred_at).toISOString(), subject: { type: ev.subject_type, id: ev.subject_id }, data: JSON.parse(ev.payload_json) });
    const t = Math.floor(now / 1000);
    const secret = await deriveSecret(master, ep.id, ep.key_version);
    let status = 0;
    let err: string | null = null;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), WEBHOOK_TIMEOUT_MS);
      const r = await f(ep.url, {
        method: 'POST',
        redirect: 'manual',
        signal: ctl.signal,
        headers: {
          'content-type': 'application/json',
          'user-agent': 'HuhPerks-Webhooks/1',
          'huhperks-event-id': ev.id,
          'huhperks-event-type': ev.type,
          'huhperks-delivery-id': d.id,
          'huhperks-signature': await signPayload(secret, body, t, `${ep.id}.v${ep.key_version}`),
        },
        body,
      });
      clearTimeout(timer);
      status = r.status;
      await r.body?.cancel().catch(() => undefined);
    } catch (e) {
      err = e instanceof Error ? e.message.slice(0, 200) : 'network error';
    }
    const attempts = d.attempts + 1;
    if (status >= 200 && status < 300) {
      await db.prepare(`UPDATE webhook_deliveries SET status = 'succeeded', attempts = ?, last_status = ?, last_error = NULL, delivered_at = ?, lease_until = 0 WHERE id = ? AND tenant_id = ?`).bind(attempts, status, now, d.id, d.tenant_id).run();
      rep.succeeded++;
    } else {
      const dead = attempts >= WEBHOOK_MAX_ATTEMPTS || (status >= 400 && status < 500 && status !== 408 && status !== 429);
      await db.prepare(`UPDATE webhook_deliveries SET status = ?, attempts = ?, last_status = ?, last_error = ?, next_attempt_at = ?, lease_until = 0 WHERE id = ? AND tenant_id = ?`)
        .bind(dead ? 'dead' : 'pending', attempts, status || null, err ?? `HTTP ${status}`, now + webhookBackoffMs(attempts), d.id, d.tenant_id).run();
      if (dead) rep.dead++;
      else rep.retried++;
    }
  }
  return rep;
}

/** Random >= 256-bit value (used by tests and by the master-key setup instructions). */
export function newMasterKey(): string {
  return b64url(randomBytes(32));
}
