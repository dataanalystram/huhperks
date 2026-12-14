/**
 * Public identifiers (v5). One registry for every entity's id prefix.
 *
 * Every id HuhPerks mints is `<prefix>_<suffix>` where the suffix is 16 random bytes (128 bits, base64url, 22 chars)
 * from crypto.getRandomValues (src/worker/lib/crypto.ts `id()`), or 32 hex chars for ids minted inside SQL triggers.
 * Ids are therefore stable (never reused or re-derived), prefixed (the type is visible) and not guessable.
 *
 * Some internal prefixes predate this registry (`ten_`, `mbr_`, `usr_`, `red_`, `wms_`). They stay as the INTERNAL
 * keys (database rows, foreign keys, Google Wallet object ids already saved on phones). The PUBLIC id of such an
 * entity is the same suffix under its public prefix, e.g. `ten_AbC...` <-> `shop_AbC...`. Integrations (events,
 * webhooks, the v5 API) only ever see public ids; the /api router accepts either form in a URL path segment.
 */
export const ENTITY_IDS = {
  shop: { internal: 'ten', public: 'shop' },
  location: { internal: 'loc', public: 'loc' },
  program: { internal: 'prg', public: 'prg' },
  programRevision: { internal: 'rev', public: 'rev' },
  card: { internal: 'mbr', public: 'crd' },
  customer: { internal: 'cus', public: 'cus' },
  visit: { internal: 'vis', public: 'vis' },
  reward: { internal: 'red', public: 'rwd' },
  campaign: { internal: 'cmp', public: 'cmp' },
  walletMessage: { internal: 'wms', public: 'msg' },
  staff: { internal: 'usr', public: 'stf' },
  invite: { internal: 'inv', public: 'inv' },
  station: { internal: 'stn', public: 'stn' },
  feedback: { internal: 'fbk', public: 'fbk' },
  offer: { internal: 'cof', public: 'cof' },
  gift: { internal: 'gft', public: 'gft' },
  asset: { internal: 'ast', public: 'ast' },
  media: { internal: 'med', public: 'med' },
  audit: { internal: 'aud', public: 'aud' },
  event: { internal: 'evt', public: 'evt' },
  webhook: { internal: 'whk', public: 'whk' },
  webhookDelivery: { internal: 'whd', public: 'whd' },
  integration: { internal: 'int', public: 'int' },
  applePass: { internal: 'apl', public: 'apl' },
  // restaurant module (tables only, migration 0013)
  diningTable: { internal: 'tbl', public: 'tbl' },
  tableQr: { internal: 'tqr', public: 'tqr' },
  order: { internal: 'ord', public: 'ord' },
} as const satisfies Record<string, { internal: string; public: string }>;

export type EntityKind = keyof typeof ENTITY_IDS;

const SUFFIX = /^[A-Za-z0-9_-]{16,64}$/;
const BY_INTERNAL = new Map<string, string>(Object.values(ENTITY_IDS).map((e) => [e.internal, e.public]));
const BY_PUBLIC = new Map<string, string>(Object.values(ENTITY_IDS).map((e) => [e.public, e.internal]));

function split(id: string): [string, string] | null {
  const i = id.indexOf('_');
  if (i < 2) return null;
  const p = id.slice(0, i), s = id.slice(i + 1);
  return SUFFIX.test(s) ? [p, s] : null;
}

/** Internal id -> public id. Unknown prefixes and malformed ids come back unchanged (never throws). */
export function toPublicId(internalId: string): string {
  const x = split(internalId);
  if (!x) return internalId;
  const pub = BY_INTERNAL.get(x[0]);
  return pub ? `${pub}_${x[1]}` : internalId;
}

/** Public id -> internal id. An internal id passes through unchanged; anything else is returned as-is. */
export function fromPublicId(publicId: string): string {
  const x = split(publicId);
  if (!x) return publicId;
  const internal = BY_PUBLIC.get(x[0]);
  return internal ? `${internal}_${x[1]}` : publicId;
}

/** True when `id` is a well-formed public id of `kind`. */
export function isPublicId(kind: EntityKind, id: string): boolean {
  const x = split(id);
  return !!x && x[0] === ENTITY_IDS[kind].public;
}

/**
 * Rewrite public ids in an /api URL path to internal ids (segment by segment). Used once, in the Worker's fetch
 * entry, so every existing route and every tenant check keeps working on internal keys.
 */
export function internalisePath(path: string): string {
  if (!path.startsWith('/api/')) return path;
  return path
    .split('/')
    .map((seg) => (REWRITABLE.test(seg) ? fromPublicId(seg) : seg))
    .join('/');
}
/** Only prefixes whose public form differs, and only the exact 22-char suffix `id()` mints (tokens are 43 chars). */
const REWRITABLE = new RegExp(
  `^(${Object.values(ENTITY_IDS).filter((e) => e.public !== e.internal).map((e) => e.public).join('|')})_[A-Za-z0-9_-]{22}$`,
);
