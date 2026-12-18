/**
 * design-3: the reporting rules of Ram's Numbers page (chatgpt/dist merchant-operations.js hpOpsRange,
 * hpOpsNiceVisitScale, hpOpsRatio, hpOpsRateDifference; tests check_custom_reporting_period / check_numbers_presentation)
 * and the Messages lock-screen clock (merchant-messaging.js previewClockParts; check_preview_clock).
 * Pure functions on calendar days (YYYY-MM-DD in the shop's time zone), shared by the Worker and the page.
 */
const DAY = 86_400_000;
export const MAX_REPORT_DAYS = 366;
export const RETURN_WINDOWS = [30, 60] as const;
export type ReturnWindow = typeof RETURN_WINDOWS[number];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** A calendar day moved by n days (UTC arithmetic on the date only, so DST never shifts it). */
export function shiftDay(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
/** True for a real, zero-padded calendar day from 1900 on (2026-02-29 and 2026-6-02 are not). */
export function isDay(day: unknown): day is string {
  return typeof day === 'string' && ISO.test(day) && day >= '1900-01-01' && Number.isFinite(Date.parse(`${day}T12:00:00Z`)) && shiftDay(day, 0) === day;
}
/** Days between two calendar days (b - a), exact across leap and DST days. */
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);

export interface ReportRange { start: string; end: string; days: number; prev: string; prevEnd: string; partial: boolean }
/**
 * An inclusive custom range, or null when it is not a valid choice (bad day, start after end, end after today).
 * The comparison period has the same length and ends the day before `start`. Only a range ending today is partial.
 */
export function customRange(start: unknown, end: unknown, today: string): ReportRange | null {
  if (!isDay(start) || !isDay(end) || start > end || end > today) return null;
  const days = dayDiff(start, end) + 1;
  return { start, end, days, prev: shiftDay(start, -days), prevEnd: shiftDay(start, -1), partial: end === today };
}
/** The last `days` days up to today (7, 30 or 90 in the period buttons). */
export function lastDays(days: number, today: string): ReportRange {
  return customRange(shiftDay(today, 1 - days), today, today)!;
}

/** Bucket length in days: daily up to a week, else whole weeks so a range never draws more than 13 bars. */
export const bucketStep = (days: number) => (days <= 7 ? 1 : 7 * Math.ceil(days / 91));
/** The bucket start days for a range (the first bucket starts on `start`). */
export function bucketStarts(r: Pick<ReportRange, 'start' | 'days'>): string[] {
  const step = bucketStep(r.days);
  const out: string[] = [];
  for (let i = 0; i < r.days; i += step) out.push(shiftDay(r.start, i));
  return out;
}

/** Five integer ticks (top → 0) that fit the larger of both series, in 1-2-2.5-3-4-5-6-8-10 steps. */
export function niceVisitScale(buckets: { visits: number; previous: number }[]): number[] {
  const peak = Math.max(0, ...buckets.flatMap((b) => [b.visits, b.previous]));
  const raw = Math.max(1, peak / 4);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.ceil([1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * power >= raw)! * power);
  return [step * 4, step * 3, step * 2, step, 0];
}
/** Whole percent, or null when there is nothing to divide by (0 of 0 is not 0%). */
export const ratio = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 100) : null);
/** Percentage-point change between two unrounded rates, one decimal; null without both denominators. */
export const rateDifference = (n: number, d: number, previous: number, base: number): number | null =>
  d > 0 && base > 0 ? Math.round((n / d - previous / base) * 1000) / 10 : null;

/** "15 Nov to 14 Dec", with years once either end is outside the current year. */
export function rangeLabel(start: string, end: string, today: string): string {
  const year = start.slice(0, 4) !== today.slice(0, 4) || end.slice(0, 4) !== today.slice(0, 4);
  const f = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  const d = (x: string) => f.format(new Date(`${x}T12:00:00Z`));
  return d(start) + (start === end ? '' : ` to ${d(end)}`);
}

/** A human day for the UI ("Sunday 20 December"); data keeps the ISO day. */
export function humanDay(day: string, withYear = false): string {
  return new Intl.DateTimeFormat('en-IE', { weekday: 'long', day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`)).replace(',', '');
}

/** Lock-screen clock parts in the viewer's locale and zone: long date, the hour:minute face, and AM/PM if any. */
export function previewClockParts(now = new Date(), locale?: string, options: Intl.DateTimeFormatOptions = {}): { date: string; face: string; period: string } {
  const date = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', ...options }).format(now);
  const fields = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', ...options }).formatToParts(now);
  const a = fields.findIndex((x) => x.type === 'hour'), b = fields.findIndex((x) => x.type === 'minute');
  return {
    date,
    face: fields.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.value).join(''),
    period: fields.find((x) => x.type === 'dayPeriod')?.value ?? '',
  };
}
