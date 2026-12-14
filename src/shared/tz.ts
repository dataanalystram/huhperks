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
