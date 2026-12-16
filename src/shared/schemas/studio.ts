/**
 * Reward Studio config (16 Dec 2026), validated by zod on the server like every other programme field.
 *  - PUBLISHED: `config.moment.studio` of the programme's current revision (PUT /api/t/:tid/program). Absent on every
 *    card made before the studio, and then the card page plays the legacy celebration exactly as before.
 *  - DRAFT: tenant_settings section `reward_studio` (PUT /api/t/:tid/settings/reward_studio), so an owner can save
 *    work in progress without changing what customers see. No migration: both stores already exist.
 */
import { z } from 'zod';
import { EVENTS, FINISHES, PRESET_IDS, STUDIO_EFFECTS, type StudioConfig, type StudioEvent } from '../studio';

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

/** The draft store: one per shop, null until the owner saves a draft. */
export const rewardStudioSection = z.object({ draft: studioConfig.nullable().default(null), savedAt: z.iso.datetime().nullable().default(null) }).prefault({});

export function parseStudio(raw: unknown): StudioConfig | null {
  const r = studioConfig.safeParse(raw);
  return r.success ? (r.data as StudioConfig) : null;
}
