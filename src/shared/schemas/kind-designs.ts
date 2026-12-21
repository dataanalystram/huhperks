/**
 * Saved designs per card kind (tenant_settings section `kind_designs`, one JSON object keyed by kind).
 *
 * Two jobs (card-section fixes, 19 Dec 2026):
 *  - A design-only kind (points, levels, prepaid, membership, visit pack, coupon) saved while the shop has a
 *    counter-ready card is stored HERE and never replaces the active revision ("Browsing won't change your active card").
 *  - Every save also keeps that kind's config, so switching spin -> stamps -> spin brings the custom prizes back.
 *
 * Internal section: it is not in SETTINGS_SECTIONS, so PUT /settings/:section cannot write it and loadSettings skips it.
 * Every entry is re-validated on read with the kind's own schema; an entry that no longer parses is dropped.
 */
import { PROGRAM_KINDS, parseKindConfig, type AnyKindConfig, type ProgramKind } from './programs';
import { parseDesign, type CardDesign } from './design';

export const KIND_DESIGNS_SECTION = 'kind_designs';

export interface KindDesign {
  config: AnyKindConfig;
  design: CardDesign;
  placeType: string | null;
  /** ISO 8601 time of the save. */
  savedAt: string;
}
export type KindDesigns = Partial<Record<ProgramKind, KindDesign>>;

export function parseKindDesigns(raw: unknown): KindDesigns {
  const out: KindDesigns = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const kind of PROGRAM_KINDS) {
    const e = (raw as Record<string, unknown>)[kind];
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    const cfg = parseKindConfig(kind, r.config);
    const des = parseDesign(r.design);
    if (!cfg.ok || !des.ok) continue;
    out[kind] = {
      config: cfg.value,
      design: des.value,
      placeType: typeof r.placeType === 'string' && /^[a-z_]{2,20}$/.test(r.placeType) ? r.placeType : null,
      savedAt: typeof r.savedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(r.savedAt) ? r.savedAt : new Date(0).toISOString(),
    };
  }
  return out;
}
