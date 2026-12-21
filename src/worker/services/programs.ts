import type { ProgramInput, WalletMode } from '../../shared/program';
import { ApiError, notFound } from '../lib/errors';
import { humanCode, id as newId, sha256Hex } from '../lib/crypto';
import type { ProgramSnapshot, WalletExtras } from '../wallet/provider';
import { parseSection } from '../../shared/schemas/settings';
import { parseKindConfig, type ProgramKind, type AnyKindConfig } from '../../shared/schemas/programs';
import { parseDesign, type CardDesign } from '../../shared/schemas/design';
import { parseStudio } from '../../shared/schemas/studio';
import type { StudioConfig } from '../../shared/studio';
import { cardNameOf, heroColorOf, heroPatternOf, photoHeroPath } from '../../shared/schemas/design';
import { heroBandOf, ORIGINAL_HEADER } from '../../shared/card-scene';

export { heroPatternOf } from '../../shared/schemas/design';

export interface RevisionV2 {
  kind: ProgramKind;
  config: AnyKindConfig;
  design: CardDesign;
  placeType: string | null;
}

/** Typed view of a revision's v2 columns (defaults filled in; v1 rows read as stamp cards). */
export function revisionV2(r: RevisionRow): RevisionV2 {
  const kind = (r.kind ?? 'stamps') as ProgramKind;
  let cfgRaw: unknown = {};
  let desRaw: unknown = {};
  try { cfgRaw = JSON.parse(r.config_json || '{}'); } catch { /* default */ }
  try { desRaw = JSON.parse(r.design_json || '{}'); } catch { /* default */ }
  if ((kind === 'stamps' || kind === 'spin') && typeof cfgRaw === 'object' && cfgRaw) {
    const c = cfgRaw as Record<string, unknown>;
    if (typeof c.stamps !== 'number' || c.stamps < 4 || c.stamps > 12) c.stamps = Math.min(12, Math.max(4, r.stamps_required));
    if (typeof c.reward !== 'string') c.reward = r.reward_text;
    // v1 cards had no wait between stamps; only cards saved with earn rules get the cooldown.
    if (c.earn === undefined) c.earn = { cooldownHours: 0 };
    // v3.2: likewise, cards saved before the reward moment existed get no thank-you stamps unless the owner sets them.
    if (c.moment === undefined) c.moment = { thankYouStamps: 0 };
  }
  const cfg = parseKindConfig(kind, cfgRaw);
  const des = parseDesign(desRaw);
  return {
    kind,
    config: cfg.ok ? cfg.value : parseKindConfig(kind, {}).ok ? (parseKindConfig(kind, {}) as { value: AnyKindConfig }).value : ({} as AnyKindConfig),
    design: des.ok ? des.value : (parseDesign({}) as { value: CardDesign }).value,
    placeType: r.place_type ?? null,
  };
}

export interface ProgramRow {
  id: string;
  tenant_id: string;
  join_code: string;
  status: 'draft' | 'test' | 'live' | 'paused';
  current_revision_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface RevisionRow {
  id: string;
  program_id: string;
  revision: number;
  template: ProgramInput['template'];
  shop_name: string;
  accent: string;
  stamp_icon: ProgramInput['stampIcon'];
  stamps_required: number;
  reward_text: string;
  reward_terms: string;
  booking_url: string | null;
  logo_asset_id: string | null;
  created_at: number;
  kind?: string;
  config_json?: string;
  design_json?: string;
  place_type?: string | null;
}

export function revisionToInput(r: RevisionRow): ProgramInput {
  return {
    template: r.template,
    shopName: r.shop_name,
    accent: r.accent,
    stampIcon: r.stamp_icon,
    stampsRequired: r.stamps_required,
    rewardText: r.reward_text,
    rewardTerms: r.reward_terms,
    bookingUrl: r.booking_url,
  };
}

/** Owner sign-up creates a tenant, a first location and an owner role in one batch. */
export async function createTenantWithOwner(
  db: D1Database,
  a: { userId: string; tenantName: string; locationName?: string; now?: number },
): Promise<{ tenantId: string; locationId: string }> {
  const now = a.now ?? Date.now();
  const tenantId = newId('ten');
  const locationId = newId('loc');
  await db.batch([
    db.prepare(`INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)`).bind(tenantId, a.tenantName, now),
    db
      .prepare(`INSERT INTO locations (id, tenant_id, name, created_at) VALUES (?, ?, ?, ?)`)
      .bind(locationId, tenantId, a.locationName ?? 'Main shop', now),
    db
      .prepare(`INSERT INTO tenant_users (tenant_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)`)
      .bind(tenantId, a.userId, now),
  ]);
  return { tenantId, locationId };
}

export async function getProgramForTenant(db: D1Database, tenantId: string): Promise<ProgramRow | null> {
  return db.prepare(`SELECT * FROM programs WHERE tenant_id = ? ORDER BY created_at LIMIT 1`).bind(tenantId).first<ProgramRow>();
}

export async function getRevision(db: D1Database, revisionId: string): Promise<RevisionRow | null> {
  return db.prepare(`SELECT * FROM program_revisions WHERE id = ?`).bind(revisionId).first<RevisionRow>();
}

/**
 * Save a new immutable revision of the tenant's program (creating the program on first save).
 * Changing stamps_required never changes anyone's stamp count; it changes when the next reward is ready.
 *
 * Card name vs shop name (19 Dec 2026): a save never renames the shop (tenants.name changes only through
 * PUT /shop/name). The revision's shop_name column records the shop's name at the time; the card's own name is
 * design.cardName (absent = the shop name). A `program.shopName` that differs from the shop name is the client's
 * "Name on the card" and becomes design.cardName when the v2 block does not carry one.
 */
export async function saveRevision(
  db: D1Database,
  a: { tenantId: string; userId: string; input: ProgramInput; logoAssetId?: string | null; v2?: RevisionV2 | null; counter?: { cooldownMinutes: number | null }; now?: number },
): Promise<{ program: ProgramRow; revision: RevisionRow }> {
  const now = a.now ?? Date.now();
  let program = await getProgramForTenant(db, a.tenantId);
  // A v1-style save (no v2 block) keeps the current kind, config and design.
  let v2 = a.v2 ?? null;
  if (!v2 && program?.current_revision_id) {
    const cur = await getRevision(db, program.current_revision_id);
    if (cur) {
      v2 = revisionV2(cur);
      if (v2.kind === 'stamps' || v2.kind === 'spin') {
        const c = v2.config as { stamps: number; reward: string };
        if (a.input.stampsRequired >= 4 && a.input.stampsRequired <= 12) c.stamps = a.input.stampsRequired;
        c.reward = a.input.rewardText;
      }
    }
  }
  const stmts: D1PreparedStatement[] = [];
  if (!program) {
    const pid = newId('prg');
    stmts.push(
      db
        .prepare(`INSERT INTO programs (id, tenant_id, join_code, status, created_at, updated_at) VALUES (?, ?, ?, 'draft', ?, ?)`)
        .bind(pid, a.tenantId, `J${humanCode(11)}`, now, now),
    );
    program = { id: pid } as ProgramRow;
  }
  if (a.logoAssetId) {
    const ok = await db.prepare(`SELECT 1 FROM assets WHERE id = ? AND tenant_id = ?`).bind(a.logoAssetId, a.tenantId).first();
    if (!ok) throw notFound('Logo not found');
  }
  const revId = newId('rev');
  const tenantName = (await db.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(a.tenantId).first<{ name: string | null }>())?.name ?? null;
  const shopName = shopNameOf(tenantName, a.input.shopName);
  const i = { ...a.input, shopName };
  if (v2) {
    const same = (x: string, y: string) => x.trim().toLowerCase().replace(/\s+/g, ' ') === y.trim().toLowerCase().replace(/\s+/g, ' ');
    const asked = v2.design.cardName ?? (a.input.shopName && !same(a.input.shopName, shopName) ? a.input.shopName : undefined);
    const design = { ...v2.design };
    // The same as the shop name = "use the shop name": stored as absent so a later shop rename carries over.
    if (asked && asked.trim().length >= 2 && !same(asked, shopName)) design.cardName = asked.trim().replace(/\s+/g, ' ').slice(0, 40);
    else delete design.cardName;
    v2 = { ...v2, design };
  }
  stmts.push(
    db
      .prepare(
        `INSERT INTO program_revisions (id, tenant_id, program_id, revision, template, shop_name, accent, stamp_icon, stamps_required,
           reward_text, reward_terms, booking_url, logo_asset_id, created_by, created_at, kind, config_json, design_json, place_type)
         SELECT ?, ?, ?, COALESCE(MAX(revision), 0) + 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM program_revisions WHERE program_id = ?`,
      )
      .bind(
        revId, a.tenantId, program.id, i.template, i.shopName, i.accent, i.stampIcon, i.stampsRequired,
        i.rewardText, i.rewardTerms, i.bookingUrl ?? null, a.logoAssetId ?? null, a.userId, now,
        v2?.kind ?? 'stamps',
        JSON.stringify(v2?.config ?? { stamps: Math.min(12, Math.max(4, i.stampsRequired)), reward: i.rewardText }),
        JSON.stringify(v2?.design ?? {}),
        v2?.placeType ?? null,
        program.id,
      ),
    db.prepare(`UPDATE programs SET kind = ? WHERE id = ? AND tenant_id = ?`).bind(v2?.kind ?? 'stamps', program.id, a.tenantId),
    db
      .prepare(`UPDATE programs SET current_revision_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
      .bind(revId, now, program.id, a.tenantId),
    db
      .prepare(
        `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
         VALUES (?, ?, ?, 'owner', 'program.revised', 'program', ?, ?, ?)`,
      )
      .bind(newId('aud'), a.tenantId, a.userId, program.id, JSON.stringify({ revision_id: revId }), now),
  );
  if (a.counter) {
    stmts.push(db.prepare(`INSERT INTO tenant_settings (tenant_id, section, json, updated_by, updated_at) VALUES (?, 'counter', ?, ?, ?)
      ON CONFLICT(tenant_id, section) DO UPDATE SET json = excluded.json, version = version + 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
      .bind(a.tenantId, JSON.stringify(a.counter), a.userId, now));
  }
  await db.batch(stmts);
  const p = (await getProgramForTenant(db, a.tenantId))!;
  const r = (await getRevision(db, revId))!;
  return { program: p, revision: r };
}

export interface PublishCheck {
  key: 'rules' | 'join_flow' | 'issuer' | 'location';
  ok: boolean;
  message: string;
}

/**
 * Publishing gate. "live" needs a verified Google issuer; mock mode can only reach "test".
 * The join flow check is the server proving it can render the join page for this program.
 */
export function publishChecks(a: {
  hasRevision: boolean;
  hasLocation: boolean;
  walletMode: WalletMode;
  issuerVerified: boolean;
  target: 'test' | 'live';
}): PublishCheck[] {
  return [
    { key: 'rules', ok: a.hasRevision, message: a.hasRevision ? 'Card rules saved.' : 'Save your card first.' },
    { key: 'location', ok: a.hasLocation, message: a.hasLocation ? 'Shop location set.' : 'Add a shop location.' },
    {
      key: 'join_flow',
      ok: a.hasRevision && a.walletMode !== 'off',
      message: a.walletMode === 'off' ? 'Wallet is switched off on this server.' : 'Join page ready.',
    },
    {
      key: 'issuer',
      ok: a.target === 'test' ? a.walletMode !== 'off' : a.walletMode === 'google' && a.issuerVerified,
      message:
        a.target === 'test'
          ? a.walletMode === 'google'
            ? 'Google demo issuer (allow-listed test accounts only).'
            : 'Simulated wallet — safe for rehearsals, not a real pass.'
          : a.walletMode === 'google' && a.issuerVerified
            ? 'Google Wallet issuer verified.'
            : 'Going live needs a verified Google Wallet issuer. Ask HuhPerks support.',
    },
  ];
}

export async function setStatus(
  db: D1Database,
  a: { tenantId: string; userId: string; status: ProgramRow['status']; checks?: PublishCheck[]; now?: number },
): Promise<ProgramRow> {
  if (a.checks && a.checks.some((c) => !c.ok)) {
    throw new ApiError(409, 'PUBLISH_BLOCKED', 'Some launch checks are not passing yet.', a.checks.filter((c) => !c.ok).map((c) => ({ field: c.key, message: c.message })));
  }
  const now = a.now ?? Date.now();
  const p = await getProgramForTenant(db, a.tenantId);
  if (!p) throw notFound('Program not found');
  await db.batch([
    db.prepare(`UPDATE programs SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`).bind(a.status, now, p.id, a.tenantId),
    db
      .prepare(
        `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
         VALUES (?, ?, ?, 'owner', 'program.status', 'program', ?, ?, ?)`,
      )
      .bind(newId('aud'), a.tenantId, a.userId, p.id, JSON.stringify({ from: p.status, to: a.status }), now),
  ]);
  return (await getProgramForTenant(db, a.tenantId))!;
}

export async function loadProgramSnapshot(
  db: D1Database,
  tenantId: string,
  programId: string,
  origin: string,
): Promise<ProgramSnapshot | null> {
  const row = await db
    .prepare(
      `SELECT p.id AS program_id, p.tenant_id, r.*, t.name AS tenant_name FROM programs p JOIN program_revisions r ON r.id = p.current_revision_id
       JOIN tenants t ON t.id = p.tenant_id
       WHERE p.id = ? AND p.tenant_id = ?`,
    )
    .bind(programId, tenantId)
    .first<RevisionRow & { tenant_id: string; tenant_name: string | null }>();
  if (!row) return null;
  const v2 = revisionV2(row);
  // Card name vs shop name (19 Dec 2026): the pass issuer is the SHOP (tenants.name, changed only in Shop settings);
  // the card's own name rides in wallet.cardName. Older revisions stored the card name in shop_name and renamed the
  // shop to match, so for them tenants.name == shop_name and nothing changes (read-time migration, no backfill).
  const shopName = shopNameOf(row.tenant_name, row.shop_name);
  return {
    ...revisionToInput(row),
    shopName,
    tenantId,
    programId,
    revisionId: row.id,
    revision: row.revision,
    logoUrl: row.logo_asset_id ? `${origin}/media/${row.logo_asset_id}` : null,
    privacyUrl: `${origin}/privacy`,
    wallet: { ...(await loadWalletExtras(db, tenantId, v2, origin)), cardName: cardNameOf(v2.design, shopName) },
  };
}

/** The shop's own name (tenants.name); a revision's shop_name only when the shop row has none. */
export function shopNameOf(tenantName: string | null | undefined, revisionShopName: string): string {
  const t = (tenantName ?? '').trim();
  return t.length >= 2 ? t : revisionShopName;
}

/** https-only public link, or null (a bare domain gets https:// in front). */
export function httpsLink(raw: string | null | undefined): string | null {
  const t = (raw ?? '').trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\/.*)?$/.test(t) ? `https://${t}` : '';
  try {
    const u = new URL(withScheme);
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The design part of the Wallet snapshot (pure). The card designer's preview (src/web/app/pass.tsx walletHero) and the
 * Wallet pass (google.ts objectBody/genHero) both read the hero from these same inputs; tests/unit/hero-parity.test.ts
 * proves the two pictures are the same file for every design.
 */
export function walletDesignFields(kind: ProgramKind, d: CardDesign, origin: string, config?: unknown) {
  // roadmap3: the stamps config's halfway gift reaches the hero (and the Reward line) exactly as the editor previews it
  const c = (kind === 'stamps' || kind === 'spin') && config && typeof config === 'object' ? (config as { stamps?: number; gift?: { on?: boolean; atStamp?: number | null; text?: string } }) : null;
  return {
    kind,
    cardName: d.cardName || null,
    cardColor: d.cardColor,
    heroBand: heroBandOf(d, c?.gift ?? null, c?.stamps),
    ...(d.background !== 'photo' && d.pattern === 'legacy' ? { headerColor: ORIGINAL_HEADER } : {}),
    stampColor: d.stampColor,
    symbol: d.symbol,
    fallbackLogoUrl: `${origin}/brand/wallet/logo-${d.symbol}.png`,
    heroImageUrl: d.background === 'photo' ? `${origin}${photoHeroPath(d.photo)}` : null,
    heroColor: heroColorOf(d),
    heroPattern: d.background === 'photo' ? undefined : heroPatternOf(d),
    heroFace: { stampStyle: d.stampStyle, watermark: d.watermark },
    googleArt: { pattern: d.pattern, base: d.cardColor, edge: d.stampEdge, ...(d.background === 'photo' ? { photo: { id: d.photo, shade: d.photoShade, crop: d.photoCrop } } : {}) },
  };
}
/** design-2: the Challenge part of the Wallet snapshot (layout, closed days, length, reward). */
export function walletChallengeFields(v2: RevisionV2) {
  if (v2.kind !== 'challenge') return {};
  const c = v2.config as import('../../shared/schemas/programs').KindConfig['challenge'];
  return { challenge: { layout: c.layout, closedWeekdays: c.closedWeekdays, days: c.days, reward: c.reward } };
}

/** Shop settings, design and locations that the Wallet class shows (Shop settings -> class modules). */
export async function loadWalletExtras(db: D1Database, tenantId: string, v2: RevisionV2, origin: string): Promise<WalletExtras> {
  const sections = await db
    .prepare(`SELECT section, json FROM tenant_settings WHERE tenant_id = ? AND section IN ('details', 'reviews', 'money')`)
    .bind(tenantId)
    .all<{ section: string; json: string }>();
  const get = (k: 'details' | 'reviews' | 'money') => {
    const r = sections.results.find((x) => x.section === k);
    const p = parseSection(k, r ? JSON.parse(r.json) : {});
    return p.ok ? (p.value as Record<string, unknown>) : {};
  };
  const details = get('details') as { address?: string; hours?: string; website?: string };
  const reviews = get('reviews') as { askGoogle?: boolean; googleLink?: string | null };
  let currency = (get('money') as { currency?: string }).currency || '';
  if (!currency) currency = (await db.prepare(`SELECT currency FROM tenants WHERE id = ?`).bind(tenantId).first<{ currency: string | null }>())?.currency || 'EUR';
  const earn = v2.kind === 'stamps' || v2.kind === 'spin' ? (v2.config as import('../../shared/schemas/programs').KindConfig['stamps']).earn : null;
  const locs = await db
    .prepare(`SELECT lat, lng, address, hours_text FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 10`)
    .bind(tenantId)
    .all<{ lat: number | null; lng: number | null; address: string | null; hours_text: string | null }>();
  return {
    ...walletDesignFields(v2.kind, v2.design, origin, v2.config),
    ...walletChallengeFields(v2),
    earn: earn ? { model: earn.model, amountPerStampCents: earn.amountPerStampCents } : null,
    currency,
    website: httpsLink(details.website),
    reviewUrl: reviews.askGoogle ? httpsLink(reviews.googleLink ?? null) : null,
    address: details.address || locs.results[0]?.address || null,
    hours: details.hours || locs.results[0]?.hours_text || null,
    locations: locs.results
      .filter((l) => typeof l.lat === 'number' && typeof l.lng === 'number' && Math.abs(l.lat) <= 90 && Math.abs(l.lng) <= 180)
      .map((l) => ({ latitude: l.lat!, longitude: l.lng! })),
  };
}

// ---------------------------------------------------------------- members (customer side)

export const LINK_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export interface JoinResult {
  memberId: string;
  tenantId: string;
  programId: string;
  created: boolean;
}

/**
 * Join a program with a browser-generated card token. Retrying with the same token returns the same
 * member (no silent duplicate). A different browser/device makes a new card: we say so in the UI.
 */
export async function joinProgram(db: D1Database, a: { joinCode: string; cardToken: string; now?: number }): Promise<JoinResult> {
  if (!LINK_TOKEN_RE.test(a.cardToken)) throw new ApiError(400, 'BAD_REQUEST', 'Invalid card token');
  const program = await db
    .prepare(`SELECT p.id, p.tenant_id, p.status FROM programs p JOIN tenants t ON t.id = p.tenant_id WHERE p.join_code = ? AND t.deleted_at IS NULL`)
    .bind(a.joinCode)
    .first<{ id: string; tenant_id: string; status: ProgramRow['status'] }>();
  if (!program) throw notFound('This join link is not valid.');
  if (program.status !== 'test' && program.status !== 'live') {
    throw new ApiError(409, 'PROGRAM_NOT_ACCEPTING', 'This shop is not taking new members right now.');
  }
  const now = a.now ?? Date.now();
  const hash = await sha256Hex(a.cardToken);
  const memberId = newId('mbr');
  const ins = await db
    .prepare(
      `INSERT INTO members (id, tenant_id, program_id, member_code, link_token_hash, stamps, version, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?) ON CONFLICT(link_token_hash) DO NOTHING`,
    )
    .bind(memberId, program.tenant_id, program.id, `HP${humanCode(10)}`, hash, now)
    .run();
  const m = await db
    .prepare(`SELECT id, tenant_id, program_id, status FROM members WHERE link_token_hash = ?`)
    .bind(hash)
    .first<{ id: string; tenant_id: string; program_id: string; status: string }>();
  if (!m || m.program_id !== program.id || m.status !== 'active') {
    throw new ApiError(409, 'CONFLICT', 'This card token is already used. Start again from the shop QR.');
  }
  const created = ins.meta.changes > 0;
  if (created) {
    await db
      .prepare(
        `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
         VALUES (?, ?, NULL, 'customer', 'member.joined', 'member', ?, '{}', ?)`,
      )
      .bind(newId('aud'), program.tenant_id, m.id, now)
      .run();
  }
  return { memberId: m.id, tenantId: m.tenant_id, programId: m.program_id, created };
}

export interface CardRow {
  id: string;
  tenant_id: string;
  program_id: string;
  member_code: string;
  stamps: number;
  version: number;
  wallet_synced_version: number;
  status: string;
  created_at: number;
}

export async function memberByToken(db: D1Database, cardToken: string): Promise<CardRow | null> {
  if (!LINK_TOKEN_RE.test(cardToken)) return null;
  const hash = await sha256Hex(cardToken);
  return db
    .prepare(`SELECT id, tenant_id, program_id, member_code, stamps, version, wallet_synced_version, status, created_at FROM members WHERE link_token_hash = ? AND status = 'active'`)
    .bind(hash)
    .first<CardRow>();
}

/** Staff lookup by the code in the Wallet barcode. Always scoped to the staff member's tenant. */
export async function memberByCode(db: D1Database, tenantId: string, code: string): Promise<CardRow | null> {
  const norm = code.trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^HP[A-Z0-9]{10}$/.test(norm)) return null;
  return db
    .prepare(`SELECT id, tenant_id, program_id, member_code, stamps, version, wallet_synced_version, status, created_at FROM members WHERE member_code = ? AND tenant_id = ? AND status = 'active'`)
    .bind(norm, tenantId)
    .first<CardRow>();
}

/** Customer deletes their card: scrub link + code, keep pseudonymous ledger rows for the shop's records. */
export async function deleteMember(db: D1Database, a: { tenantId: string; memberId: string; actorRole: 'customer' | 'owner' | 'manager' | 'system'; actorUserId: string | null; now?: number }) {
  const now = a.now ?? Date.now();
  const scrub = `deleted-${newId('x')}`;
  const res = await db.batch([
    db
      .prepare(
        `UPDATE members SET status = 'deleted', deleted_at = ?, member_code = ?, link_token_hash = ?, version = version + 1
         WHERE id = ? AND tenant_id = ? AND status = 'active'`,
      )
      .bind(now, scrub, scrub, a.memberId, a.tenantId),
    // Both follow-ups are tenant-scoped and only fire if the UPDATE above deleted this member now,
    // so a foreign or unknown member id cannot touch another shop's outbox or write a false audit row.
    db
      .prepare(
        `UPDATE outbox SET status = 'superseded', updated_at = ? WHERE member_id = ? AND tenant_id = ? AND status = 'pending'
           AND EXISTS (SELECT 1 FROM members WHERE id = ? AND tenant_id = ? AND status = 'deleted' AND deleted_at = ?)`,
      )
      .bind(now, a.memberId, a.tenantId, a.memberId, a.tenantId, now),
    db
      .prepare(
        `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
         SELECT ?, ?, ?, ?, 'member.deleted', 'member', ?, '{}', ?
         WHERE EXISTS (SELECT 1 FROM members WHERE id = ? AND tenant_id = ? AND status = 'deleted' AND deleted_at = ?)`,
      )
      .bind(newId('aud'), a.tenantId, a.actorUserId, a.actorRole, a.memberId, now, a.memberId, a.tenantId, now),
    // B2: a card with a Wallet pass gets a durable pending expire, in the same batch as the delete, so the pass is
    // expired at the wallet even if the request's own attempt fails (services/wallet-expire.ts; the cron retries).
    db
      .prepare(
        `INSERT INTO wallet_expiries (member_id, tenant_id, attempts, next_attempt_at, created_at, updated_at)
         SELECT member_id, tenant_id, 0, ?, ?, ? FROM wallet_refs WHERE member_id = ? AND tenant_id = ?
           AND EXISTS (SELECT 1 FROM members WHERE id = ? AND tenant_id = ? AND status = 'deleted' AND deleted_at = ?)
         ON CONFLICT(member_id) DO NOTHING`,
      )
      .bind(now, now, now, a.memberId, a.tenantId, a.memberId, a.tenantId, now),
    // Personal details given at join (first name, birthday, email, notes) go with the card, unless the same
    // customer still holds another active card at this shop.
    db
      .prepare(
        `UPDATE customers SET first_name = NULL, email = NULL, birthday_month = NULL, birthday_day = NULL, notes = NULL,
           consent_at = NULL, marketing_consent_at = NULL, marketing_consent_version = NULL, deleted_at = ?
         WHERE tenant_id = ? AND id = (SELECT customer_id FROM members WHERE id = ? AND tenant_id = ? AND status = 'deleted' AND deleted_at = ?)
           AND NOT EXISTS (SELECT 1 FROM members m2 WHERE m2.customer_id = customers.id AND m2.tenant_id = ? AND m2.status = 'active')`,
      )
      .bind(now, a.tenantId, a.memberId, a.tenantId, now, a.tenantId),
  ]);
  if ((res[0]?.meta.changes ?? 0) === 0) throw notFound('Card not found');
}

/** The customer's first name for their pass, only while their consent is on record (else null: the field is hidden). */
export async function consentedFirstName(db: D1Database, tenantId: string, memberId: string): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT cu.first_name FROM members m JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
       WHERE m.id = ? AND m.tenant_id = ? AND cu.consent_at IS NOT NULL AND cu.deleted_at IS NULL`,
    )
    .bind(memberId, tenantId)
    .first<{ first_name: string | null }>();
  return r?.first_name ?? null;
}

/** v3.2: the "When it is full" settings of a program's current revision (stamp-like kinds only; others get none). */
export interface MomentSettings { effect: string; headline: string; message: string; thankYouStamps: number; selfRedeem: boolean; studio: StudioConfig | null }
export async function momentFor(db: D1Database, tenantId: string, programId: string): Promise<MomentSettings | null> {
  const row = await db
    .prepare(`SELECT pr.* FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.id = ? AND p.tenant_id = ?`)
    .bind(programId, tenantId)
    .first<RevisionRow>();
  if (!row) return null;
  const v = revisionV2(row);
  if (v.kind !== 'stamps' && v.kind !== 'spin') return null;
  const m = (v.config as { moment?: Partial<MomentSettings> }).moment ?? {};
  return {
    effect: m.effect ?? 'confetti',
    headline: m.headline ?? '{name}, the card is full!',
    message: m.message ?? '{visits} visits, thank you. {reward} is ready for you.',
    thankYouStamps: Math.max(0, Math.min(5, m.thankYouStamps ?? 0)),
    // ROADMAP-2 Phase 1: off unless the shop turned it on (migration 0017 kept older cards' implicit `true`)
    selfRedeem: m.selfRedeem ?? false,
    // Reward Studio: the published look (null = never published: the card page keeps the legacy celebration)
    studio: m.studio ? parseStudio(m.studio) : null,
  };
}
