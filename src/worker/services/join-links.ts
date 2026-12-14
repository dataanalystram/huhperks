/** v3.2 custom join links: /j/<slug> → the program's join code. Old slugs keep working (printed posters). */
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
const RESERVED = new Set(['app', 'api', 'admin', 'card', 'create', 'station', 'privacy', 'terms', 'credits', 'login', 'signup', 'huhperks', 'join', 'brand', 'assets', 'media', 'help', 'support']);
export const JOIN_CODE_RE = /^J[A-Z0-9]{11}$/;

export function slugProblem(slug: string): string | null {
  if (!SLUG_RE.test(slug) || slug.includes('--')) return 'Use 3 to 30 letters, numbers or dashes, like quay-street-barbers.';
  if (RESERVED.has(slug)) return 'That word is kept for HuhPerks. Pick another.';
  return null;
}

/** The join code behind /j/<x>: an opaque code as-is, or a shop's custom slug. */
export async function resolveJoinCode(db: D1Database, x: string): Promise<string | null> {
  if (JOIN_CODE_RE.test(x)) return x;
  const slug = x.toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  const r = await db.prepare(`SELECT p.join_code FROM join_slugs s JOIN programs p ON p.id = s.program_id AND p.tenant_id = s.tenant_id WHERE s.slug = ?`).bind(slug).first<{ join_code: string }>();
  return r?.join_code ?? null;
}

/** The program's current custom slug (newest), if any. */
export async function currentSlug(db: D1Database, programId: string): Promise<string | null> {
  return (await db.prepare(`SELECT slug FROM join_slugs WHERE program_id = ? ORDER BY created_at DESC LIMIT 1`).bind(programId).first<{ slug: string }>())?.slug ?? null;
}

export async function joinPath(db: D1Database, p: { id: string; join_code: string }): Promise<string> {
  return `/j/${(await currentSlug(db, p.id)) ?? p.join_code}`;
}
