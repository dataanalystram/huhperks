/**
 * "What they earn" (/app/programs): the rules a customer reads, one exact list per card kind, built from a DRAFT
 * config (so the page's summary is live) or the saved one. Card spec §3.3 gives the templates. Stamp-based kinds reuse
 * earningLines (the customer card's "How you earn stamps"), and the pass back uses rewardLine (src/shared/wallet-rules),
 * so all three say the same thing.
 */
import { WEEKDAYS } from '../../../shared/challenge';
import { delayLabel, lowerFirst } from '../../../shared/card-model';
import {
  COUNTER_READY_KINDS, prepaidBonusCents, prizeChances, welcomeStampAllowed,
  type AnyKindConfig, type KindConfig, type ProgramKind,
} from '../../../shared/schemas/programs';
import { earningLines, STAMP_WEEKDAYS } from '../../../shared/stamp-earning';
import { rewardLine } from '../../../shared/wallet-rules';
import { previewStampGift } from '../../../shared/proto-card';

export const isProgrammeDesignOnly = (kind: ProgramKind): boolean => !COUNTER_READY_KINDS.includes(kind);

const qty = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** €10, €7.50 (whole amounts drop the cents, as the counter shows them). */
export function moneyText(cents: number, currency: string): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat('en-IE', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: safe % 100 ? 2 : 0 }).format(safe / 100);
  } catch {
    return `${(safe / 100).toFixed(safe % 100 ? 2 : 0)} ${currency}`;
  }
}
/** Always two decimals, for computed prices ("€4.50 per visit"). */
export function moneyExact(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IE', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export interface EarnContext {
  currency: string;
  /** Join page setting: the welcome stamp is on (combined with the card's own firstStampFree). */
  welcomeStamp: boolean;
}

/** Per-visit price of a pack or plan, rounded to the cent. */
export const perVisitCents = (priceCents: number, visits: number) => (visits > 0 ? Math.round(priceCents / visits) : 0);

/** The spin odds as whole-number percentages, the same numbers the wheel shows. */
export const spinChances = (prizes: KindConfig['spin']['prizes']) => prizeChances(prizes);

/**
 * "What customers see": every line a customer is told about this card, in order. Exact for each kind (spec §3.3).
 * Stamp lines use earningLines so the customer card's "How you earn stamps" list says the same.
 */
export function whatCustomersSee(kind: ProgramKind, config: AnyKindConfig, ctx: EarnContext): string[] {
  const money = (c: number) => moneyText(c, ctx.currency);
  switch (kind) {
    case 'stamps':
    case 'spin': {
      const c = config as KindConfig['spin'];
      const gift = previewStampGift(c.gift, c.stamps);
      const e = c.earn;
      return [
        ...earningLines(e, ctx.currency),
        kind === 'spin' ? `${c.stamps} stamps unlock a spin` : `${c.stamps} stamps for ${lowerFirst(c.reward)}`,
        ...(kind === 'spin' && c.prizes?.length ? [`Prizes: ${c.prizes.map((p) => p.title).join(', ')}`] : []),
        ...(welcomeStampAllowed(kind, c, ctx.welcomeStamp) ? ['One free stamp on joining'] : []),
        ...(gift ? [`Gift at stamp ${gift.at}: ${gift.text}`] : []),
        ...(e.vip.on ? [
          `Silver after ${e.vip.silverAfter} visits${e.vip.silverPerk ? `: ${e.vip.silverPerk}` : ''}`,
          `Gold after ${e.vip.goldAfter} visits${e.vip.goldPerk ? `: ${e.vip.goldPerk}` : ''}`,
        ] : []),
      ];
    }
    case 'challenge': {
      const c = config as KindConfig['challenge'];
      const closed = [...c.closedWeekdays].sort((a, b) => a - b).map((d) => `${WEEKDAYS[d]}s`);
      return [
        `Come in ${c.days} days in a row`,
        c.countAfterMinutes === 0 ? 'A day counts at the scan' : `A day counts ${delayLabel(c.countAfterMinutes).replace(/^After/, '').trim()} after the scan`,
        `${qty(c.restTotal, 'rest day')}, up to ${c.restPerWeek} a week`,
        ...(closed.length ? [`Closed ${list(closed)}: these still count`] : []),
        `Finish for ${lowerFirst(c.reward)}`,
        ...(c.lastDayLink ? [`On the last day: ${c.lastDayLink.label}`] : []),
      ];
    }
    case 'points': {
      const c = config as KindConfig['points'];
      return [
        c.earnBy === 'visit' ? `${qty(c.pointsPerVisit, 'point')} per visit` : `${qty(c.pointsPerEuro, 'point')} per ${money(100)}`,
        ...(c.welcomePoints > 0 ? [`${qty(c.welcomePoints, 'point')} for joining`] : []),
        ...[...c.rewards].sort((a, b) => a.points - b.points).map((r) => `${qty(r.points, 'point')}: ${r.title}`),
        ...(c.expiryMonths ? [`Points expire after ${c.expiryMonths} months`] : []),
      ];
    }
    case 'levels': {
      const c = config as KindConfig['levels'];
      return c.levels.map((l) => `${l.name}: ${l.after > 0 ? `from visit ${l.after}` : 'from the first visit'}${l.perk ? `, ${lowerFirst(l.perk)}` : ''}`);
    }
    case 'prepaid': {
      const c = config as KindConfig['prepaid'];
      return [...c.amountsCents].sort((a, b) => a - b).map((a) => c.bonusPercent
        ? `Top up ${money(a)}, get ${money(a + prepaidBonusCents(a, c.bonusPercent))}`
        : `Top up ${money(a)}`);
    }
    case 'membership': {
      const c = config as KindConfig['membership'];
      return [`${c.planName}: ${money(c.priceCents)} a ${c.period}`, `${qty(c.visits, 'visit')} each ${c.period}`];
    }
    case 'visit_pack': {
      const c = config as KindConfig['visit_pack'];
      return [`${c.visits} visits for ${money(c.priceCents)}`, c.validDays == null ? 'No end date' : `Use within ${c.validDays} days`];
    }
    case 'coupon': {
      const c = config as KindConfig['coupon'];
      return [c.offer, c.days == null ? 'No end date' : `Valid ${qty(c.days, 'day')} from joining`, ...(c.smallPrint ? [c.smallPrint] : [])];
    }
  }
}

/** The Reward line on the back of the pass (google.ts uses the same rewardLine). Null for kinds without one. */
export function passBackLine(kind: ProgramKind, config: AnyKindConfig, currency: string): string | null {
  if (kind === 'stamps' || kind === 'spin') {
    const c = config as KindConfig['spin'];
    return rewardLine({ kind, rewardText: kind === 'spin' ? c.line : c.reward, stampsRequired: c.stamps, earn: c.earn, currency });
  }
  if (kind === 'challenge') {
    const c = config as KindConfig['challenge'];
    return rewardLine({ kind, rewardText: c.reward, stampsRequired: c.days, challengeDays: c.days });
  }
  return null;
}

/** Double stamp days as words ("Tuesdays and Fridays"); doubleDays are Sunday = 0. */
export const doubleDaysText = (days: number[]) => (days.length ? list([...days].sort((a, b) => a - b).map((d) => STAMP_WEEKDAYS[d]!)) : 'None');
