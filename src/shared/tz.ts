/**
 * Shop-local time helpers (v3.2). Every shop has its own IANA time zone (tenants.timezone, overridable in Shop details);
 * nothing here assumes a place.
 */
export function isTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function zoneParts(tz: string, now: number) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short', hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!);
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute), second: Number(p.second), weekday };
}

/** Start of the current local day in the zone, as epoch ms. */
export function dayStartIn(tz: string, now = Date.now()): number {
  const p = zoneParts(tz, now);
  return now - ((p.hour * 3600 + p.minute * 60 + p.second) * 1000 + (now % 1000));
}

/** Currency codes are ISO 4217 (three capital letters). */
export const isCurrency = (c: string) => /^[A-Z]{3}$/.test(c);

/**
 * A calendar day (YYYY-MM-DD, as stored) written for people: "19 Dec 2026". Data, APIs and logs keep ISO; owner-facing
 * text uses this (AGENTS.md hard rule 4). An invalid input is returned unchanged.
 */
export function peopleDay(iso: string, locale = 'en-IE'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Today's (or `ms`'s) calendar day in a shop's time zone, for people: "19 Dec 2026". */
export function peopleDayIn(tz: string, ms: number, locale = 'en-IE'): string {
  try {
    return new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz });
  } catch {
    return new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
}
