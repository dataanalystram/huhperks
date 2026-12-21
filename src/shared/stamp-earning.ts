/** Shared checkout preview and server limits; the server always calculates the award. */
export const MAX_BASE_STAMPS = 3;
export const MAX_BILL_CENTS = 10_000_000;

export function stampsForBill(cents: number, threshold: number): number {
  return Math.min(MAX_BASE_STAMPS, Math.floor(cents / threshold));
}

export function billCents(input: string): number | null {
  const match = input.trim().match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents <= MAX_BILL_CENTS ? cents : null;
}

export const STAMP_WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'] as const;

export function earningLines(rules: { model: string; amountPerStampCents: number; doubleDays: number[] }, currency: string): string[] {
  return [
    rules.model === 'per_visit' ? '1 stamp per visit' : rules.model === 'per_item' ? '1 stamp per item'
      : `1 stamp per ${new Intl.NumberFormat('en-IE', { style: 'currency', currency, minimumFractionDigits: rules.amountPerStampCents % 100 ? 2 : 0 }).format(rules.amountPerStampCents / 100)} spent`,
    ...(rules.model !== 'per_visit' ? [`Up to ${MAX_BASE_STAMPS} stamps per checkout before any doubling`] : []),
    ...(rules.doubleDays.length ? [`Double stamps on ${rules.doubleDays.map((day) => STAMP_WEEKDAYS[day]).join(', ')}`] : []),
  ];
}
