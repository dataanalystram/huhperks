/** v5 request/response schemas (zod 4). Shared by the Worker, the SPA and the route-contract test. */
import { z } from 'zod';

const EVENT_TYPE = z.enum([
  'card.joined', 'card.deleted', 'visit.recorded', 'visit.reversed', 'reward.redeemed', 'reward.reversed',
  'campaign.scheduled', 'campaign.sent', 'campaign.cancelled', 'service_notice.scheduled', 'service_notice.sent', 'service_notice.cancelled',
]);

export const webhookCreate = z.object({
  url: z.string().trim().max(500),
  description: z.string().trim().max(80).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed').default(''),
  events: z.array(z.union([z.literal('*'), EVENT_TYPE])).min(1).max(20).default(['*']),
}).strict();

export const eventsQuery = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const publicEvent = z.object({
  id: z.string().regex(/^evt_[0-9a-f]{32}$/),
  cursor: z.number().int(),
  type: EVENT_TYPE,
  version: z.number().int().min(1),
  subject: z.object({ type: z.string(), id: z.string() }),
  data: z.record(z.string(), z.unknown()),
  occurredAt: z.number().int(),
});
export const eventsResponse = z.object({ events: z.array(publicEvent), next: z.number().int() });

export const webhookEndpoint = z.object({
  id: z.string().regex(/^whk_[A-Za-z0-9_-]{22}$/),
  url: z.string().url(),
  description: z.string(),
  events: z.array(z.string()),
  status: z.enum(['active', 'disabled']),
  keyVersion: z.number().int().min(1),
  secretFingerprint: z.string().length(8),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

/** D2 (14 Dec 2026): the counter's wait between stamps for the same card, per shop. 0 = off. Max 7 days. */
export const COOLDOWN_MAX_MINUTES = 7 * 24 * 60;
export const COOLDOWN_DEFAULT_MINUTES = 4 * 60;
export const counterSection = z
  .object({
    /** null = not set yet: the card's own wait (v4 "What they earn") still applies. */
    cooldownMinutes: z.number().int().min(0).max(COOLDOWN_MAX_MINUTES).nullable().default(null),
  })
  .prefault({});

/** D7 service notice: a non-marketing message to every saved pass. No offer, no audience choice. */
export const SERVICE_NOTICE_TOPICS = ['terms', 'closure', 'hours', 'other'] as const;
export const SERVICE_NOTICE_EVERY_DAYS = 30;

export const mediaMeta = z.object({
  id: z.string().regex(/^med_[A-Za-z0-9_-]{22}$/),
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  byteLength: z.number().int().min(1).max(204_800),
  width: z.number().int(), height: z.number().int(), sha256: z.string(), purpose: z.enum(['photo', 'background', 'logo']), createdAt: z.number().int(),
});

/** The wait that applies at the counter: the shop setting when set, else the card's own (legacy, hours). */
export function effectiveCooldownMinutes(counter: { cooldownMinutes: number | null } | null | undefined, earn: { cooldownHours: number } | null | undefined): number {
  if (counter && counter.cooldownMinutes !== null && counter.cooldownMinutes !== undefined) return counter.cooldownMinutes;
  return Math.max(0, (earn?.cooldownHours ?? 0) * 60);
}
/** "4 hours", "90 minutes", "1 hour 30 minutes" */
export function cooldownLabel(minutes: number): string {
  if (minutes <= 0) return 'off';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const hs = h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '';
  const ms = m ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : '';
  return [hs, ms].filter(Boolean).join(' ');
}
