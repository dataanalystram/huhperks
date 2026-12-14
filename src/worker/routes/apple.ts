/**
 * Apple Wallet PassKit web service (v5) — OFF unless APPLE_WALLET_ENABLED === 'true'. Every route answers 404 when off.
 *
 * Apple calls these under the pass's webServiceURL (`${APP_ORIGIN}/apple`):
 *   POST   /apple/v1/devices/:device/registrations/:passType/:serial   register   (Authorization: ApplePass <token>)
 *   DELETE /apple/v1/devices/:device/registrations/:passType/:serial   unregister (Authorization: ApplePass <token>)
 *   GET    /apple/v1/devices/:device/registrations/:passType?passesUpdatedSince=<tag>   serial numbers to refresh
 *   GET    /apple/v1/passes/:passType/:serial                          latest .pkpass      (Authorization: ApplePass <token>)
 *   POST   /apple/v1/log                                                device error log (counted, never stored)
 *
 * Security: the authenticationToken is >= 256 bits (43 chars), stored as 'sha256:<hex>', looked up by serial number
 * (which fixes the tenant) and compared in constant time; a wrong token or another shop's serial is 401 with the same
 * body. Registrations carry the tenant_id of the pass, never one taken from the request.
 *
 * Mode: without the Pass Type ID certificate the bundle is signed by MockPassSigner (simulated, rejected by real
 * devices) and production refuses to serve Apple at all. Never claimed live-verified.
 */
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../http/types';
import type { Env } from '../env';
import { randomBytes, sha256Hex, timingSafeEqual, token as newToken, hex } from '../lib/crypto';
import { buildPassJson, type AppleConfig } from '../wallet/apple/passjson';
import { buildPkpass, MockPassSigner, UnconfiguredPkcs7Signer, type PassSigner } from '../wallet/apple/pkpass';
import { loadProgramSnapshot, consentedFirstName } from '../services/programs';
import { cardView } from '../../shared/rules';
import { encodePng } from '../wallet/hero-gen';

export type AppleMode = 'off' | 'simulated' | 'live';

/** off unless the flag is on; simulated until all signing material exists; production never runs simulated. */
export function appleModeOf(env: Env): AppleMode {
  if (env.APPLE_WALLET_ENABLED !== 'true') return 'off';
  const keys = Boolean(env.APPLE_PASS_TYPE_ID && env.APPLE_TEAM_ID && env.APPLE_PASS_CERT && env.APPLE_PASS_KEY && env.APPLE_WWDR_CERT);
  if (keys) return 'live';
  return env.APP_ENV === 'production' ? 'off' : 'simulated';
}

export function appleConfig(env: Env): AppleConfig {
  return {
    passTypeIdentifier: env.APPLE_PASS_TYPE_ID || 'pass.com.huhbyte.perks.simulated',
    teamIdentifier: env.APPLE_TEAM_ID || 'SIMULATED0',
    webServiceURL: `${env.APP_ORIGIN}/apple`,
  };
}

export function appleSigner(env: Env): PassSigner {
  // 'live' still needs a CMS/PKCS #7 signer implementation wired to the certificates (docs/APPLE-WALLET.md §7).
  return appleModeOf(env) === 'live' ? new UnconfiguredPkcs7Signer() : new MockPassSigner();
}

const AUTH_RE = /^ApplePass ([A-Za-z0-9_-]{43})$/;
const SERIAL_RE = /^apl[0-9a-f]{32}$/;
const DEVICE_RE = /^[A-Za-z0-9]{8,128}$/;
const PASSTYPE_RE = /^pass\.[A-Za-z0-9.-]{3,120}$/;

export const hashToken = async (t: string) => `sha256:${await sha256Hex(t)}`;

interface PassRow { serial_number: string; tenant_id: string; member_id: string; pass_type_id: string; auth_token_hash: string; updated_at: number; voided: number }

/** Constant-time check of the Authorization header against the pass identified by serial (tenant comes from the row). */
async function authorisedPass(c: Context<AppEnv>, passType: string, serial: string): Promise<PassRow | null> {
  const m = AUTH_RE.exec(c.req.header('authorization') ?? '');
  // Always hash something, so a missing header and a wrong token take the same path.
  const presented = await hashToken(m?.[1] ?? 'x'.repeat(43));
  if (!SERIAL_RE.test(serial) || !PASSTYPE_RE.test(passType)) return null;
  const row = await c.env.DB.prepare(`SELECT * FROM apple_passes WHERE serial_number = ? AND pass_type_id = ?`).bind(serial, passType).first<PassRow>();
  const stored = row?.auth_token_hash ?? `sha256:${'0'.repeat(64)}`;
  const ok = timingSafeEqual(presented, stored) && !!m && !!row;
  return ok ? row : null;
}

/** Issue (or re-issue) the Apple pass for a card: returns the bundle. A re-issue rotates the token. */
export async function issueApplePass(env: Env, tenantId: string, memberId: string, now = Date.now()) {
  const db = env.DB;
  const cfg = appleConfig(env);
  const m = await db.prepare(`SELECT id, tenant_id, program_id, member_code, stamps, version FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`)
    .bind(memberId, tenantId).first<{ id: string; tenant_id: string; program_id: string; member_code: string; stamps: number; version: number }>();
  if (!m) return null;
  const program = await loadProgramSnapshot(db, tenantId, m.program_id, env.APP_ORIGIN);
  if (!program) return null;
  const existing = await db.prepare(`SELECT serial_number FROM apple_passes WHERE tenant_id = ? AND member_id = ?`).bind(tenantId, memberId).first<{ serial_number: string }>();
  const serial = existing?.serial_number ?? `apl${hex(randomBytes(16))}`;
  const authToken = newToken(32);
  await db.prepare(
    `INSERT INTO apple_passes (serial_number, tenant_id, member_id, pass_type_id, auth_token_hash, updated_at, voided, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(serial_number) DO UPDATE SET auth_token_hash = excluded.auth_token_hash, updated_at = excluded.updated_at`,
  ).bind(serial, tenantId, memberId, cfg.passTypeIdentifier, await hashToken(authToken), now, now).run();
  const bundle = await renderBundle(env, program, m, serial, authToken, false);
  return { serial, ...bundle };
}

async function renderBundle(env: Env, program: NonNullable<Awaited<ReturnType<typeof loadProgramSnapshot>>>, m: { id: string; tenant_id: string; member_code: string; stamps: number; version: number }, serial: string, authToken: string, voided: boolean) {
  const snap = { tenantId: m.tenant_id, memberId: m.id, memberCode: m.member_code, firstName: await consentedFirstName(env.DB, m.tenant_id, m.id), stamps: m.stamps, version: m.version, view: cardView(m.stamps, program.stampsRequired) };
  const pass = buildPassJson(appleConfig(env), program, snap, { serialNumber: serial, authenticationToken: authToken, voided });
  return buildPkpass(pass, await iconImages(program.wallet?.cardColor ?? program.accent), appleSigner(env));
}

/** Solid icon in the card colour at @1x/@2x/@3x (38/76/114 px, Apple HIG). The shop logo replaces it once uploaded. */
async function iconImages(hexColour: string): Promise<Record<string, Uint8Array>> {
  const mm = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hexColour) ?? ['', '1b', '2a', '41'];
  const pal: [number, number, number][] = [[parseInt(mm[1]!, 16), parseInt(mm[2]!, 16), parseInt(mm[3]!, 16)]];
  const out: Record<string, Uint8Array> = {};
  for (const [name, s] of [['icon.png', 38], ['icon@2x.png', 76], ['icon@3x.png', 114]] as const) out[name] = await encodePng(pal, new Uint8Array(s * s), s, s);
  return out;
}

export const appleRoutes = new Hono<AppEnv>()
  .use('*', async (c, next) => {
    if (appleModeOf(c.env) === 'off') return c.json({ error: 'not found' }, 404);
    c.header('cache-control', 'no-store');
    c.header('x-huhperks-apple-mode', appleModeOf(c.env));
    return next();
  })
  .post('/v1/devices/:device/registrations/:passType/:serial', async (c) => {
    const { device, passType, serial } = c.req.param();
    const pass = await authorisedPass(c, passType, serial);
    if (!pass) return c.body(null, 401);
    if (!DEVICE_RE.test(device)) return c.body(null, 400);
    const body = (await c.req.json().catch(() => ({}))) as { pushToken?: unknown };
    const push = typeof body.pushToken === 'string' && /^[A-Za-z0-9]{8,200}$/.test(body.pushToken) ? body.pushToken : null;
    if (!push) return c.body(null, 400);
    const now = Date.now();
    const had = await c.env.DB.prepare(`SELECT 1 FROM apple_registrations WHERE device_library_id = ? AND pass_type_id = ? AND serial_number = ?`).bind(device, passType, serial).first();
    await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO apple_devices (tenant_id, device_library_id, push_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, device_library_id) DO UPDATE SET push_token = excluded.push_token, updated_at = excluded.updated_at`).bind(pass.tenant_id, device, push, now, now),
      c.env.DB.prepare(`INSERT OR IGNORE INTO apple_registrations (tenant_id, device_library_id, pass_type_id, serial_number, created_at) VALUES (?, ?, ?, ?, ?)`).bind(pass.tenant_id, device, passType, serial, now),
    ]);
    return c.body(null, had ? 200 : 201);
  })
  .delete('/v1/devices/:device/registrations/:passType/:serial', async (c) => {
    const { device, passType, serial } = c.req.param();
    const pass = await authorisedPass(c, passType, serial);
    if (!pass) return c.body(null, 401);
    await c.env.DB.prepare(`DELETE FROM apple_registrations WHERE device_library_id = ? AND pass_type_id = ? AND serial_number = ? AND tenant_id = ?`).bind(device, passType, serial, pass.tenant_id).run();
    return c.body(null, 200);
  })
  .get('/v1/devices/:device/registrations/:passType', async (c) => {
    const { device, passType } = c.req.param();
    if (!DEVICE_RE.test(device) || !PASSTYPE_RE.test(passType)) return c.body(null, 404);
    const since = Number(c.req.query('passesUpdatedSince') ?? '0');
    const rows = await c.env.DB.prepare(
      `SELECT p.serial_number, p.updated_at FROM apple_registrations r JOIN apple_passes p ON p.serial_number = r.serial_number AND p.tenant_id = r.tenant_id
       WHERE r.device_library_id = ? AND r.pass_type_id = ? AND p.updated_at > ? ORDER BY p.updated_at LIMIT 100`,
    ).bind(device, passType, Number.isFinite(since) ? since : 0).all<{ serial_number: string; updated_at: number }>();
    if (!rows.results.length) return c.body(null, 204);
    return c.json({ serialNumbers: rows.results.map((r) => r.serial_number), lastUpdated: String(Math.max(...rows.results.map((r) => r.updated_at))) });
  })
  .get('/v1/passes/:passType/:serial', async (c) => {
    const { passType, serial } = c.req.param();
    const pass = await authorisedPass(c, passType, serial);
    if (!pass) return c.body(null, 401);
    const ims = Date.parse(c.req.header('if-modified-since') ?? '');
    if (Number.isFinite(ims) && Math.floor(pass.updated_at / 1000) <= Math.floor(ims / 1000)) return c.body(null, 304);
    const m = await c.env.DB.prepare(`SELECT id, tenant_id, program_id, member_code, stamps, version FROM members WHERE id = ? AND tenant_id = ?`).bind(pass.member_id, pass.tenant_id)
      .first<{ id: string; tenant_id: string; program_id: string; member_code: string; stamps: number; version: number }>();
    const program = m ? await loadProgramSnapshot(c.env.DB, pass.tenant_id, m.program_id, c.env.APP_ORIGIN) : null;
    if (!m || !program) return c.body(null, 401);
    // The token the device holds is unchanged by an update (Apple: serial and token never change on update).
    const presented = AUTH_RE.exec(c.req.header('authorization') ?? '')![1]!;
    const b = await renderBundle(c.env, program, m, serial, presented, pass.voided === 1);
    return new Response(b.bytes as BufferSource, {
      headers: { 'content-type': 'application/vnd.apple.pkpass', 'last-modified': new Date(pass.updated_at).toUTCString(), 'cache-control': 'no-store', 'x-huhperks-apple-mode': appleModeOf(c.env), 'x-huhperks-signer': `${b.signer.alg};kid=${b.signer.kid}` },
    });
  })
  .post('/v1/log', async (c) => {
    // Apple sends device-side error strings. They can contain URLs and serials, so they are counted, not stored.
    const body = (await c.req.json().catch(() => ({}))) as { logs?: unknown };
    const n = Array.isArray(body.logs) ? Math.min(body.logs.length, 100) : 0;
    console.log(JSON.stringify({ evt: 'apple-log', entries: n }));
    return c.body(null, 200);
  });

/** Mark a card's Apple pass as changed (stamp, redeem, delete): devices fetch it on their next check / push. */
export async function touchApplePass(db: D1Database, tenantId: string, memberId: string, o: { voided?: boolean; now?: number } = {}) {
  await db.prepare(`UPDATE apple_passes SET updated_at = ?, voided = CASE WHEN ? THEN 1 ELSE voided END WHERE tenant_id = ? AND member_id = ?`)
    .bind(o.now ?? Date.now(), o.voided ? 1 : 0, tenantId, memberId).run();
}

