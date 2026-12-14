/**
 * v5 tenant routes (/api/t/:tid/...): domain events (outbox reads), webhooks, integrations, own-photo media.
 * Every statement binds the caller's tenant id (requireRole resolved it); foreign ids answer 404.
 * Responses use PUBLIC ids (src/shared/ids.ts).
 */
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../http/types';
import { requireRole } from '../http/session';
import { readJson } from '../http/security';
import { ApiError, notFound } from '../lib/errors';
import { audit } from '../services/ledger';
import { toPublicId } from '../../shared/ids';
import { EVENT_TYPES, WEBHOOK_MAX_ENDPOINTS, createEndpoint, endpointJson, masterOk, rotateEndpoint, webhookUrlProblem, type EndpointRow } from '../services/webhooks';
import { D1MediaStore, MEDIA_MAX_BYTES, MEDIA_PURPOSES, type MediaPurpose } from '../services/media';
import { webhookCreate, eventsQuery } from '../../shared/schemas/v5';
import { appleModeOf } from './apple';
import { walletModeOf } from '../wallet';
import { closeShop, exportedRecently, PURGE_AFTER_MS } from '../services/shop-delete';

const actor = (c: Context<AppEnv>) => c.get('actor');
const zodFail = (issues: { path: PropertyKey[]; message: string }[]) => new ApiError(400, 'VALIDATION_FAILED', 'Some details need fixing', issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
const WHK_RE = /^whk_[A-Za-z0-9_-]{22}$/;
const MED_RE = /^med_[A-Za-z0-9_-]{22}$/;

export function mediaStore(db: D1Database) {
  return new D1MediaStore(db);
}

export const v5Routes = new Hono<AppEnv>()
  // ------------------------------------------------------------ domain events (append-only log; cursor = seq)
  .get('/events', requireRole('owner'), async (c) => {
    const q = eventsQuery.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
    if (!q.success) throw zodFail(q.error.issues);
    const rows = await c.env.DB.prepare(
      `SELECT seq, id, type, version, subject_type, subject_id, payload_json, occurred_at FROM domain_events
       WHERE tenant_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
    ).bind(actor(c).tenantId, q.data.after, q.data.limit).all<{ seq: number; id: string; type: string; version: number; subject_type: string; subject_id: string; payload_json: string; occurred_at: number }>();
    const events = rows.results.map((r) => ({ id: r.id, cursor: r.seq, type: r.type, version: r.version, subject: { type: r.subject_type, id: r.subject_id }, data: JSON.parse(r.payload_json), occurredAt: r.occurred_at }));
    return c.json({ events, next: events.length ? events[events.length - 1]!.cursor : q.data.after });
  })
  // ------------------------------------------------------------ webhooks (owner only: they send shop data out)
  .get('/webhooks', requireRole('owner-only'), async (c) => {
    const rows = await c.env.DB.prepare(`SELECT * FROM webhook_endpoints WHERE tenant_id = ? ORDER BY created_at`).bind(actor(c).tenantId).all<EndpointRow>();
    return c.json({ available: masterOk(c.env.WEBHOOK_SIGNING_MASTER), eventTypes: EVENT_TYPES, endpoints: rows.results.map(endpointJson) });
  })
  .post('/webhooks', requireRole('owner-only'), async (c) => {
    if (!masterOk(c.env.WEBHOOK_SIGNING_MASTER)) throw new ApiError(503, 'FEATURE_UNAVAILABLE', 'Webhooks are not set up on this server yet.');
    const p = webhookCreate.safeParse(await readJson(c.req.raw));
    if (!p.success) throw zodFail(p.error.issues);
    const bad = webhookUrlProblem(p.data.url);
    if (bad) throw new ApiError(400, 'VALIDATION_FAILED', bad, [{ field: 'url', message: bad }]);
    const t = actor(c).tenantId;
    const n = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM webhook_endpoints WHERE tenant_id = ? AND status = 'active'`).bind(t).first<{ n: number }>())?.n ?? 0;
    if (n >= WEBHOOK_MAX_ENDPOINTS) throw new ApiError(409, 'CONFLICT', `A shop can have up to ${WEBHOOK_MAX_ENDPOINTS} webhooks.`);
    const r = await createEndpoint(c.env.DB, c.env.WEBHOOK_SIGNING_MASTER!, { tenantId: t, userId: actor(c).userId, url: p.data.url, description: p.data.description, events: p.data.events });
    await audit(c.env.DB, { tenantId: t, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'webhook.created', subjectType: 'webhook', subjectId: r.endpoint.id, detail: { host: new URL(p.data.url).hostname } });
    // The secret is shown ONCE; only its fingerprint is kept.
    return c.json({ endpoint: r.endpoint, secret: r.secret }, 201);
  })
  .post('/webhooks/:id/rotate', requireRole('owner-only'), async (c) => {
    if (!masterOk(c.env.WEBHOOK_SIGNING_MASTER)) throw new ApiError(503, 'FEATURE_UNAVAILABLE', 'Webhooks are not set up on this server yet.');
    const id = c.req.param('id');
    if (!WHK_RE.test(id)) throw notFound('Webhook not found');
    const r = await rotateEndpoint(c.env.DB, c.env.WEBHOOK_SIGNING_MASTER!, actor(c).tenantId, id);
    if (!r) throw notFound('Webhook not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'webhook.rotated', subjectType: 'webhook', subjectId: id });
    return c.json({ endpoint: r.endpoint, secret: r.secret });
  })
  .post('/webhooks/:id/disable', requireRole('owner-only'), async (c) => {
    const id = c.req.param('id');
    const r = await c.env.DB.prepare(`UPDATE webhook_endpoints SET status = 'disabled', updated_at = ? WHERE id = ? AND tenant_id = ?`).bind(Date.now(), id, actor(c).tenantId).run();
    if (!WHK_RE.test(id) || r.meta.changes === 0) throw notFound('Webhook not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'webhook.disabled', subjectType: 'webhook', subjectId: id });
    return c.json({ disabled: true });
  })
  .get('/webhooks/:id/deliveries', requireRole('owner-only'), async (c) => {
    const id = c.req.param('id');
    const own = await c.env.DB.prepare(`SELECT 1 FROM webhook_endpoints WHERE id = ? AND tenant_id = ?`).bind(id, actor(c).tenantId).first();
    if (!WHK_RE.test(id) || !own) throw notFound('Webhook not found');
    const rows = await c.env.DB.prepare(
      `SELECT id, event_id, status, attempts, last_status, last_error, next_attempt_at, created_at, delivered_at FROM webhook_deliveries
       WHERE endpoint_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 50`,
    ).bind(id, actor(c).tenantId).all<Record<string, unknown>>();
    return c.json({ deliveries: rows.results.map((r) => ({ id: r.id, eventId: r.event_id, status: r.status, attempts: r.attempts, lastStatus: r.last_status, lastError: r.last_error, nextAttemptAt: r.next_attempt_at, createdAt: r.created_at, deliveredAt: r.delivered_at })) });
  })
  // ------------------------------------------------------------ integrations (connected providers; read-only for now)
  .get('/integrations', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const rows = await c.env.DB.prepare(`SELECT id, provider, status, config_json, connected_at, updated_at FROM integrations WHERE tenant_id = ?`).bind(t).all<Record<string, any>>();
    const hooks = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM webhook_endpoints WHERE tenant_id = ? AND status = 'active'`).bind(t).first<{ n: number }>())?.n ?? 0;
    // Built-in providers are reported from the server's own configuration; stored rows add per-shop settings later.
    const builtIn = [
      { provider: 'google_wallet', status: walletModeOf(c.env) === 'google' ? 'connected' : walletModeOf(c.env) === 'mock' ? 'simulated' : 'disconnected' },
      { provider: 'apple_wallet', status: appleModeOf(c.env) === 'live' ? 'connected' : appleModeOf(c.env) === 'simulated' ? 'simulated' : 'off' },
      { provider: 'webhooks', status: hooks > 0 ? 'connected' : 'disconnected', endpoints: hooks },
    ];
    return c.json({ shop: toPublicId(t), builtIn, connected: rows.results.map((r) => ({ id: r.id, provider: r.provider, status: r.status, config: JSON.parse(r.config_json), connectedAt: r.connected_at, updatedAt: r.updated_at })) });
  })
  // ------------------------------------------------------------ own photos (D5): EU D1, tenant-scoped
  .get('/media', requireRole('owner'), async (c) => {
    return c.json({ backend: mediaStore(c.env.DB).backend, maxBytes: MEDIA_MAX_BYTES, media: await mediaStore(c.env.DB).list(actor(c).tenantId) });
  })
  .post('/media', requireRole('owner'), async (c) => {
    const len = Number(c.req.header('content-length') ?? '0');
    if (len > MEDIA_MAX_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Photos must be 200 KB or smaller');
    const purpose = (c.req.query('purpose') ?? 'photo') as MediaPurpose;
    if (!MEDIA_PURPOSES.includes(purpose)) throw new ApiError(400, 'VALIDATION_FAILED', 'Unknown purpose');
    const buf = new Uint8Array(await c.req.arrayBuffer());
    const m = await mediaStore(c.env.DB).put({ tenantId: actor(c).tenantId, userId: actor(c).userId, bytes: buf, declaredMime: (c.req.header('content-type') ?? '').toLowerCase(), purpose });
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'media.uploaded', subjectType: 'media', subjectId: m.id, detail: { bytes: m.byteLength } });
    return c.json({ media: m, url: `/api/t/${toPublicId(actor(c).tenantId)}/media/${m.id}` }, 201);
  })
  .get('/media/:id', requireRole('owner', 'staff'), async (c) => {
    const id = c.req.param('id');
    if (!MED_RE.test(id)) throw notFound('Photo not found');
    const r = await mediaStore(c.env.DB).get(actor(c).tenantId, id);
    if (!r) throw notFound('Photo not found');
    return new Response(r.bytes as BufferSource, {
      headers: {
        'content-type': r.meta.mime,
        // private: the route needs the shop's session, so shared caches must not keep it
        'cache-control': 'private, max-age=86400, immutable',
        etag: `"${r.meta.sha256.slice(0, 32)}"`,
        'content-security-policy': "default-src 'none'; sandbox",
        'x-content-type-options': 'nosniff',
        'content-disposition': 'inline',
      },
    });
  })
  .post('/media/:id/delete', requireRole('owner'), async (c) => {
    const id = c.req.param('id');
    if (!MED_RE.test(id) || !(await mediaStore(c.env.DB).remove(actor(c).tenantId, id))) throw notFound('Photo not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'media.deleted', subjectType: 'media', subjectId: id });
    return c.json({ deleted: true });
  })
  // ------------------------------------------------------------ close the shop (owner only): export first
  .get('/shop/close', requireRole('owner-only'), async (c) => {
    const shop = await c.env.DB.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(actor(c).tenantId).first<{ name: string }>();
    return c.json({ shopName: shop?.name ?? '', exportedRecently: await exportedRecently(c.env.DB, actor(c).tenantId), purgeAfterDays: PURGE_AFTER_MS / 86_400_000 });
  })
  .post('/shop/close', requireRole('owner-only'), async (c) => {
    const t = actor(c).tenantId;
    const b = await readJson(c.req.raw);
    const shop = await c.env.DB.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(t).first<{ name: string }>();
    if (!shop || typeof b.confirmName !== 'string' || b.confirmName.trim() !== shop.name) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Type the shop name exactly to confirm', [{ field: 'confirmName', message: 'Type the shop name exactly' }]);
    }
    if (!(await exportedRecently(c.env.DB, t))) throw new ApiError(409, 'CONFLICT', 'Download your shop data first (Shop > Download the list), then close the shop.');
    await closeShop(c.env.DB, { tenantId: t, userId: actor(c).userId });
    return c.json({ closed: true, purgeAfterDays: PURGE_AFTER_MS / 86_400_000 });
  });
