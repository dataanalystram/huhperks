/**
 * Reward Studio config (16 Dec 2026), validated by zod on the server like every other programme field.
 *  - PUBLISHED: `config.moment.studio` of the programme's current revision (PUT /api/t/:tid/program). Absent on every
 *    card made before the studio; the card page and the editor then read the studio equivalent of the saved classic
 *    effect (effectiveStudio in shared/studio.ts), so nothing stored needs a migration.
 *  - DRAFT: tenant_settings section `reward_studio` (PUT /api/t/:tid/settings/reward_studio), so an owner can save
 *    work in progress without changing what customers see. No migration: both stores already exist.
 */
import { z } from 'zod';
import { EVENTS, FINISHES, LEGACY_EFFECTS, PRESET_IDS, STUDIO_EFFECTS, type StudioConfig, type StudioEvent } from '../studio';
import { WALLET_LIMITS } from '../wallet-rules';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1B2A41').transform((s) => s.toUpperCase());
const intensity = z.enum(['low', 'medium', 'high']);
const eventChoice = z.enum([...STUDIO_EFFECTS, 'auto', 'none']);
const override = z.object({ effect: eventChoice.default('auto'), intensity: intensity.default('medium') });

export const studioConfig = z.object({
  v: z.literal(1).default(1),
  preset: z.enum([...PRESET_IDS, 'custom']).default('signature'),
  celebration: z
    .object({
      mode: z.enum(['auto', 'pick', 'surprise', 'none', 'seasonal']).default('pick'),
      effect: z.enum(STUDIO_EFFECTS).default('confetti'),
      intensity: intensity.default('medium'),
      duration: z.number().int().min(2).max(8).default(4),
      haptics: z.boolean().default(true),
      // optional and off by default; no audio files ship, so this only records the owner's choice for later
      sound: z.boolean().default(false),
    })
    .prefault({}),
  palette: z.object({ mode: z.enum(['brand', 'original', 'custom']).default('brand'), custom: z.array(hex).max(4).default([]) }).prefault({}),
  card: z.object({ finish: z.enum(FINISHES).default('lavender-titanium'), seal: z.boolean().default(true), pattern: z.boolean().default(false) }).prefault({}),
  events: z
    .object({
      mode: z.enum(['simple', 'advanced']).default('simple'),
      overrides: z.object(Object.fromEntries(EVENTS.map((e) => [e, override.optional()])) as Record<StudioEvent, z.ZodOptional<typeof override>>).prefault({}),
    })
    .prefault({}),
});

/** Same rule as the programme's text fields (programs.ts): trimmed, single-spaced, no angle brackets. */
const draftText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(1).max(max).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed'));

/**
 * "When it's full" (card spec §2.6): the words and the swipe draft too, so one Save draft keeps the whole page.
 * `engine` is kept for drafts saved before 2026-12-19, when an owner could still pick a classic effect; it is read
 * and ignored now (every card plays a studio celebration), and new drafts write 'studio'.
 */
export const momentDraft = z.object({
  engine: z.enum(['classic', 'studio']).default('studio'),
  effect: z.enum(LEGACY_EFFECTS),
  headline: draftText(60),
  message: draftText(200),
  thankYouStamps: z.number().int().min(0).max(5),
  selfRedeem: z.boolean(),
});
/** The reward-ready pass message (the `reward_ready` automation), within Google's expanded alert limit (< 80). */
export const passDraft = z.object({
  enabled: z.boolean(),
  message: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(WALLET_LIMITS.notifyExpanded - 1).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed')),
});

/** The draft store: one per shop, null until the owner saves a draft. Customers never see it. */
export const rewardStudioSection = z
  .object({
    draft: studioConfig.nullable().default(null),
    savedAt: z.iso.datetime().nullable().default(null),
    moment: momentDraft.nullable().default(null),
    pass: passDraft.nullable().default(null),
  })
  .prefault({});
export type MomentDraft = z.infer<typeof momentDraft>;
export type PassDraft = z.infer<typeof passDraft>;

export function parseStudio(raw: unknown): StudioConfig | null {
  const r = studioConfig.safeParse(raw);
  return r.success ? (r.data as StudioConfig) : null;
}
