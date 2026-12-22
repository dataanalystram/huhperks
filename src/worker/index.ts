import { Hono } from 'hono';
import type { AppEnv } from './http/types';
import type { Env } from './env';
import { ApiError, errorBody, sendError } from './lib/errors';
import { loadSession, requireRole } from './http/session';
import { originGuard, secureHeaders, readJson } from './http/security';
import { authRoutes } from './routes/auth';
import { publicRoutes } from './routes/public';
import { shopRoutes, tenantRoutes } from './routes/merchant';
import { v2Routes } from './routes/v2';
import { stationAdminRoutes, stationDeviceRoutes, stationPublicRoutes } from './routes/station';
import { walletProvider, googleConfigured, walletModeOf } from './wallet';
import { processOutbox } from './services/outbox';
import { resyncTenantClasses } from './services/wallet-class';
import { runWalletRefresh } from './services/wallet-refresh';
import { sendDueCampaigns, withdrawBatch } from './services/wallet-messages';
import { openapi } from './openapi';
import { LIMITS, rateLimit } from './http/ratelimit';
import { authProviderName } from './auth/adapter';
import { errorPage } from './http/error-page';
import { turnstileConfigured } from './http/turnstile';
import { genHeroResponse } from './wallet/hero-gen';
import { GOOGLE_ART_ROOT } from './wallet/google-art-spec';
import { ART_KEEP_MS, d1ArtStore } from './wallet/google-art-store';
import { runAutomations } from './services/auto-run';
import { resolveThemeAsset } from './wallet/artwork';
import { v5Routes } from './routes/v5';
import { appleRoutes } from './routes/apple';
import { SCHEMA_VERSION, dbSchemaVersion } from './services/schema';
import { runChallengeJobs } from './services/challenge-jobs';
import { deliverWebhooks, fanOutEvents } from './services/webhooks';
import { runRetention } from './services/retention';
import { retryPendingExpiries } from './services/wallet-expire';
import { internalisePath } from '../shared/ids';
import { isKnownPage } from '../shared/routes';

export const app = new Hono<AppEnv>();

app.use('*', secureHeaders);
app.use('/api/*', originGuard);
app.use('/api/*', loadSession);

app.get('/healthz', async (c) => {
  const db = await dbSchemaVersion(c.env.DB);
  return c.json({ ok: db >= SCHEMA_VERSION, env: c.env.APP_ENV, walletMode: walletModeOf(c.env), schema: { code: SCHEMA_VERSION, database: db } }, db >= SCHEMA_VERSION ? 200 : 503);
});
/** v5: tenant routes refuse to run on a database whose migrations are behind this code (schema_meta, 0012). */
app.use('/api/t/*', async (c, next) => {
  if ((await dbSchemaVersion(c.env.DB)) < SCHEMA_VERSION) {
    return sendError(c, new ApiError(503, 'SCHEMA_OUTDATED', 'The server is being updated. Please try again in a minute.', undefined, true));
  }
  return next();
});
app.route('/apple', appleRoutes);
app.get('/openapi.json', (c) => c.json(openapi(c.env.APP_ORIGIN)));

app.get('/api/config', (c) => {
  const p = walletProvider(c.env);
  return c.json({
    env: c.env.APP_ENV,
    walletMode: p?.mode ?? 'off',
    walletLabel: p?.label ?? (walletModeOf(c.env) === 'google' && !googleConfigured(c.env) ? 'Google Wallet credentials not configured' : 'Wallet off'),
    appleWallet: c.env.APPLE_WALLET_ENABLED === 'true' ? 'enabled' : 'design-preview-only',
    signupEnabled: c.env.SIGNUP_ENABLED === 'true',
    // Public widget key; null when the server cannot verify tokens (forms then explain that sign-in is unavailable).
    turnstileSiteKey: turnstileConfigured(c.env) ? c.env.TURNSTILE_SITE_KEY : null,
    auth: { provider: authProviderName(c.env), clerkPublishableKey: authProviderName(c.env) === 'clerk' ? (c.env.CLERK_PUBLISHABLE_KEY ?? null) : null },
  });
});

app.route('/api/auth', authRoutes);
app.route('/api/public', publicRoutes);
app.route('/api/public', stationPublicRoutes);
app.route('/api/station', stationDeviceRoutes);
app.route('/api/shops', shopRoutes);
/**
 * Shop edits that change what the Wallet class shows (card design/program, logo, locations, Shop details,
 * review prompt) re-push the classes of passes already out there, after the response is sent.
 */
const CLASS_INPUTS = /^\/api\/t\/[^/]+\/(program|program\/logo|shop\/name|locations(\/[^/]+)?|settings\/(details|reviews|money))$/;
app.use('/api/t/:tid/*', async (c, next) => {
  await next();
  if (c.req.method === 'GET' || c.res.status >= 300 || !CLASS_INPUTS.test(c.req.path) || c.get('skipClassResync')) return;
  const provider = walletProvider(c.env);
  const a = c.get('actor');
  if (!provider || !a) return;
  c.executionCtx.waitUntil(resyncTenantClasses(c.env.DB, provider, a.tenantId, c.env.APP_ORIGIN).then(() => undefined, () => undefined));
});
app.route('/api/t/:tid', tenantRoutes);
app.route('/api/t/:tid', v2Routes);
app.route('/api/t/:tid', stationAdminRoutes);
app.route('/api/t/:tid', v5Routes);

/** Non-production only: make the next N mock wallet calls fail, to rehearse provider outages. */
app.post('/api/t/:tid/dev/mock-wallet-faults', requireRole('owner-only'), async (c) => {
  if (c.env.APP_ENV === 'production' || walletModeOf(c.env) !== 'mock') throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const b = await readJson(c.req.raw);
  const n = Number(b.remaining);
  if (!Number.isInteger(n) || n < 0 || n > 50) throw new ApiError(400, 'VALIDATION_FAILED', 'remaining must be 0-50');
  // HP-SEC-02 (v5): per shop, so one shop can never make another shop's simulated wallet calls fail.
  await c.env.DB.prepare(`INSERT INTO mock_wallet_faults_t (tenant_id, remaining) VALUES (?, ?) ON CONFLICT(tenant_id) DO UPDATE SET remaining = excluded.remaining`).bind(c.req.param('tid'), n).run();
  return c.json({ remaining: n });
});
/**
 * Non-production diagnostics: read this member's pass and its card class back from the wallet provider, to prove
 * a stamp or a message really landed (Google GET). Owner only; returns pass fields, never credentials.
 */
app.get('/api/t/:tid/dev/wallet/:memberId', requireRole('owner-only'), async (c) => {
  if (c.env.APP_ENV === 'production') throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const provider = walletProvider(c.env);
  if (!provider) throw new ApiError(503, 'WALLET_UNAVAILABLE', 'Wallet is not configured on this server');
  const tid = c.req.param('tid');
  const m = await c.env.DB.prepare(`SELECT id, program_id FROM members WHERE id = ? AND tenant_id = ?`).bind(c.req.param('memberId'), tid).first<{ id: string; program_id: string }>();
  if (!m) throw new ApiError(404, 'NOT_FOUND', 'Card not found');
  const pick = (o: Record<string, any> | null, keys: string[]) => (o ? Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]])) : null);
  try {
    const obj = await provider.readBack({ type: 'object', id: provider.objectId(tid, m.id) });
    const cls = await provider.readBack({ type: 'class', id: provider.classId(tid, m.program_id) });
    return c.json({
      mode: provider.mode,
      object: pick(obj, ['id', 'classId', 'state', 'hasUsers', 'accountId', 'accountName', 'heroImage', 'loyaltyPoints', 'secondaryLoyaltyPoints', 'barcode', 'messages', 'textModulesData']),
      class: pick(cls, ['id', 'reviewStatus', 'programName', 'issuerName', 'accountIdLabel', 'hexBackgroundColor', 'classTemplateInfo', 'programLogo', 'heroImage', 'merchantLocations', 'linksModuleData', 'textModulesData', 'messages']),
    });
  } catch (e) {
    throw new ApiError(502, 'WALLET_UNAVAILABLE', e instanceof Error ? e.message.slice(0, 200) : 'read failed', undefined, true);
  }
});
/** Owner: process this shop's pending wallet updates now (the cron also does it every 5 minutes). */
app.post('/api/t/:tid/wallet/process', requireRole('owner'), rateLimit(LIMITS.walletProcess), async (c) => {
  const provider = walletProvider(c.env);
  if (!provider) throw new ApiError(503, 'WALLET_UNAVAILABLE', 'Wallet is not configured on this server');
  const tid = c.req.param('tid');
  const now = Date.now();
  // "Now" means now: pull this shop's pending jobs forward past their backoff, then run them at the real clock
  // (leases and versions still guard against double pushes and stale overwrites).
  await c.env.DB.prepare(`UPDATE outbox SET next_attempt_at = ? WHERE tenant_id = ? AND status = 'pending' AND next_attempt_at > ?`).bind(now, tid, now).run();
  const ids = await c.env.DB.prepare(`SELECT DISTINCT member_id FROM outbox WHERE tenant_id = ? AND status = 'pending' LIMIT 25`).bind(tid).all<{ member_id: string }>();
  const total = { picked: 0, done: 0, superseded: 0, retried: 0, dead: 0, skipped: 0 };
  for (const { member_id } of ids.results) {
    const r = await processOutbox(c.env.DB, provider, c.env.APP_ORIGIN, { memberId: member_id, now });
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];
  }
  return c.json(total);
});

/**
 * Wallet artwork (Static Assets deploys; the embedded entry does the same itself). The current folder is served from
 * ASSETS as-is; an OLDER folder of a theme that still exists is served from the current folder, so a pass saved before
 * a re-render never shows a broken hero (see resolveThemeAsset). Anything else is a 404.
 */
app.get('/brand/wallet/themes/*', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  const url = new URL(c.req.url);
  const direct = await c.env.ASSETS.fetch(new Request(url.toString(), { method: 'GET' }));
  if (direct.ok && (direct.headers.get('content-type') ?? '').startsWith('image/')) {
    const out = new Response(direct.body, direct); // ASSETS responses are immutable; the header middleware must edit them
    out.headers.set('cross-origin-resource-policy', 'cross-origin');
    return out;
  }
  const alias = resolveThemeAsset(url.pathname);
  if (!alias) return c.notFound();
  const r = await c.env.ASSETS.fetch(new Request(new URL(alias, url).toString(), { method: 'GET' }));
  if (!r.ok) return c.notFound();
  const out = new Response(r.body, r);
  out.headers.set('cache-control', 'public, max-age=86400');
  out.headers.set('cross-origin-resource-policy', 'cross-origin');
  return out;
});

/**
 * Generated Wallet hero for designs without pre-rendered artwork (v3.2, hero-gen.ts): design + balance in the path,
 * no member data, immutable. Anything that is not an exact valid spec is a 404.
 */
app.get('/brand/wallet/gen/*', async (c) => {
  // Edge cache first: each design + balance is drawn once per colo, so Google's repeated fetches cost no CPU.
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  const key = new Request(new URL(c.req.url).toString(), { method: 'GET' });
  const hit = cache ? await cache.match(key).catch(() => undefined) : undefined;
  if (hit) return new Response(hit.body, hit); // mutable copy: the security-header middleware sets headers on it
  const pathname = new URL(c.req.url).pathname;
  const r = pathname.startsWith(GOOGLE_ART_ROOT) ? await (await import('./wallet/google-art-render')).googleArtResponse(pathname, async (path) => {
    if (path.startsWith('/media/')) {
      const a = await c.env.DB.prepare('SELECT mime, bytes FROM assets WHERE id = ?').bind(path.slice(7)).first<{ mime: string; bytes: ArrayBuffer }>();
      return a && /^image\/(?:png|jpeg|webp)$/.test(a.mime) ? { mime: a.mime, bytes: new Uint8Array(a.bytes) } : null;
    }
    const asset = await c.env.ASSETS?.fetch(new Request(new URL(path, c.req.url)));
    if (!asset?.ok) return null;
    return { bytes: new Uint8Array(await asset.arrayBuffer()), mime: asset.headers.get('content-type')?.split(';')[0] ?? '' };
  }, d1ArtStore(c.env.DB)) : await genHeroResponse(pathname, async (id) => {
    // v3 "Your logo" stamps: the same public bytes /media/<id> serves; only PNGs are drawn (png-decode.ts)
    const a = await c.env.DB.prepare(`SELECT mime, bytes FROM assets WHERE id = ?`).bind(id).first<{ mime: string; bytes: ArrayBuffer }>();
    return a && a.mime === 'image/png' ? new Uint8Array(a.bytes as ArrayBuffer) : null;
  }, async (photoId) => {
    // v5 photo backdrops: the pre-scaled 40-colour plate (scripts/wallet-plates.py) from the static assets
    if (!c.env.ASSETS || !/^[a-z0-9-]{1,40}$/.test(photoId)) return null;
    const res = await c.env.ASSETS.fetch(new Request(new URL(`/brand/wallet/plate/${photoId}.png`, c.req.url)));
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  });
  if (!r) return c.notFound();
  if (cache && r.ok) c.executionCtx.waitUntil(cache.put(key, r.clone()).catch(() => undefined));
  return r;
});

/** Logos for passes and pages. Strict headers: served as an image only, never as a document. */
app.get('/media/:id', async (c) => {
  const id = c.req.param('id');
  if (!/^ast_[A-Za-z0-9_-]{22}$/.test(id)) return c.notFound();
  const a = await c.env.DB.prepare(`SELECT mime, bytes, sha256 FROM assets WHERE id = ?`).bind(id).first<{ mime: string; bytes: ArrayBuffer; sha256: string }>();
  if (!a) return c.notFound();
  return new Response(new Uint8Array(a.bytes as ArrayBuffer), {
    headers: {
      'content-type': a.mime,
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${a.sha256.slice(0, 32)}"`,
      'content-security-policy': "default-src 'none'; sandbox",
      'cross-origin-resource-policy': 'cross-origin', // Google fetches pass logos
      'content-disposition': 'inline',
    },
  });
});

/**
 * SPA page URLs (Static Assets deploy, `not_found_handling: "none"`). Cloudflare serves real files from ASSETS before
 * the Worker runs; anything else lands here. A known page (src/shared/routes.ts) gets the app shell with 200, any other
 * path gets the shell with HTTP 404 (it draws the not-found page), and a missing /assets/ or /brand/ file is a plain
 * 404, never HTML posing as a script. Same answers as the embedded entry (src/worker/embedded-entry.ts).
 */
app.on(['GET', 'HEAD'], '*', async (c, next) => {
  const path = c.req.path;
  if (!c.env.ASSETS || /^\/(api|apple|media|assets|brand)\//.test(path) || path === '/openapi.json' || path === '/healthz') return next();
  const shell = await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url).toString(), { method: 'GET' }));
  if (!shell.ok) return next();
  const headers = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
  return new Response(c.req.method === 'HEAD' ? null : shell.body, { status: isKnownPage(path) ? 200 : 404, headers });
});

app.notFound((c) => (c.req.path.startsWith('/api/') ? sendError(c, new ApiError(404, 'NOT_FOUND', 'Not found')) : errorPage(404, c.req.method)));

app.onError((err, c) => {
  if (err instanceof ApiError) return sendError(c, err);
  // Never echo internals; log only the message (no request bodies, tokens or links).
  console.error('unhandled', err instanceof Error ? err.message : 'unknown');
  if (!c.req.path.startsWith('/api/')) return errorPage(500, c.req.method);
  return c.json(errorBody(new ApiError(500, 'INTERNAL', 'Something went wrong on our side. Please try again.', undefined, true)), 500);
});

/**
 * v5: public ids (shop_, crd_, rwd_, stf_, msg_) are accepted anywhere an internal id is in an /api path; they are
 * rewritten once here so every route and tenant check runs on the internal keys (src/shared/ids.ts).
 */
export function handle(req: Request, env: Env, ctx: ExecutionContext) {
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) {
    const p = internalisePath(url.pathname);
    if (p !== url.pathname) {
      url.pathname = p;
      return app.fetch(new Request(url.toString(), req), env, ctx);
    }
  }
  return app.fetch(req, env, ctx);
}

export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => handle(req, env, ctx),
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runMaintenance(env));
  },
} satisfies ExportedHandler<Env>;

export async function runMaintenance(env: Env, now = Date.now()) {
  const provider = walletProvider(env);
  // card-section fix 1: queue the next slice of any publish's saved-pass refresh first, within this run's budget
  if (provider) {
    const rf = await runWalletRefresh(env.DB, provider.mode, now).catch((e) => (console.error('wallet refresh', e instanceof Error ? e.message : 'error'), null));
    if (rf && rf.queued) console.log(JSON.stringify({ evt: 'wallet-refresh', ...rf }));
  }
  const report = provider ? await processOutbox(env.DB, provider, env.APP_ORIGIN, { now, limit: 20 }) : null;
  // B2: expire the passes of deleted cards whose first expire did not get through (bounded, backoff, until confirmed)
  if (provider) {
    const ex = await retryPendingExpiries(env.DB, provider, now).catch((e) => (console.error('wallet expire', e instanceof Error ? e.message : 'error'), null));
    if (ex && ex.picked) console.log(JSON.stringify({ evt: 'wallet-expire', ...ex }));
  }
  if (provider) await sendDueCampaigns(env.DB, provider, env.APP_ORIGIN, now).catch(() => undefined);
  if (provider) await withdrawBatch(env.DB, provider).catch(() => undefined); // Y2: finish capped withdrawals
  // v3.2: birthday, slipping-away and win-back messages (consent, quiet hours, weekly cap, de-duplicated)
  if (provider) {
    const auto = await runAutomations(env.DB, provider, now).catch((e) => (console.error('automations', e instanceof Error ? e.message : 'error'), null));
    // Counts only (no ids): lets `wrangler tail` show what each cron run did with the automatic messages.
    if (auto) console.log(JSON.stringify({ evt: 'auto-run', considered: auto.considered, sent: auto.sent, skipped: auto.skipped }));
  }
  // design-2: Challenge cards: settle finished days (rest days, broken streaks) and send due evening reminders
  const ch = await runChallengeJobs(env.DB, provider, now).catch((e) => (console.error('challenge', e instanceof Error ? e.message : 'error'), null));
  if (ch && (ch.settle.runs || ch.reminders.due)) console.log(JSON.stringify({ evt: 'challenge', ...ch.settle, reminders: ch.reminders.sent, due: ch.reminders.due }));
  // v5: domain events -> webhook deliveries (idempotent), then deliver what is due (bounded, backoff, dead letter)
  await fanOutEvents(env.DB, now).catch((e) => console.error('webhook fan-out', e instanceof Error ? e.message : 'error'));
  const hooks = await deliverWebhooks(env.DB, env.WEBHOOK_SIGNING_MASTER, { now }).catch(() => null);
  if (hooks && hooks.picked) console.log(JSON.stringify({ evt: 'webhooks', ...hooks }));
  // v5: retention promised by the privacy draft (24-month inactive cards, 30-day logs)
  const ret = await runRetention(env.DB, now).catch((e) => (console.error('retention', e instanceof Error ? e.message : 'error'), null));
  if (ret && (ret.cardsDeleted || ret.logsDeleted)) console.log(JSON.stringify({ evt: 'retention', ...ret }));
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(now - 2 * 3600_000),
    env.DB.prepare(`DELETE FROM idempotency_keys WHERE created_at < ?`).bind(now - 24 * 3600_000),
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(now),
  ]);
  // QA 21 Dec 2026: stored Google artwork (design + balance only) is drawn again on demand after ART_KEEP_MS
  await env.DB.prepare(`DELETE FROM google_art WHERE created_at < ?`).bind(now - ART_KEEP_MS).run().catch(() => undefined);
  return report;
}
