/** Pure presentation and rehearsal rules. These do not post to the ledger. */
type Reward = { cost: number; name: string };
export function pointsPreview(tiers: Reward[], balance: number) {
  const sorted = [...tiers].sort((a, b) => a.cost - b.cost);
  const ready = sorted.filter(r => r.cost <= balance).at(-1);
  const next = sorted.find(r => r.cost > balance);
  const left = next ? next.cost - balance : 0;
  const amount = (n: number) => n + (n === 1 ? ' point' : ' points');
  const main = ready ?? next;
  const fields: [string, string][] = main ? [
    [ready ? 'Reward ready' : 'Next reward', main.name || 'Unnamed reward'],
    next ? [ready ? 'Next reward' : 'To go', ready ? amount(left) + ' to ' + (next.name || 'the next reward') : amount(left)] : ['To go', 'Ready'],
  ] : [];
  const max = sorted.at(-1)?.cost ?? 1;
  const progress = (n: number) => Math.min(100, Math.max(0, n / max * 100));
  return { fields, hint: ready ? 'Ready: ' + (ready.name || 'Unnamed reward') : next ? left + ' to ' + (next.name || 'the next reward') : '', progress, stops: [...new Set(sorted.map(r => r.cost))] };
}

/** The sample balance expires at the start of the inactivity anniversary in the shop's local calendar. */
export function pointsLapseDay(lastVisitDay: number, months: number | null): number | null {
  if (months !== 6 && months !== 12 && months !== 24) return null;
  const dayMs = 86_400_000;
  const date = new Date(lastVisitDay * dayMs);
  const year = date.getUTCFullYear(), month = date.getUTCMonth() + months;
  const limit = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), limit)) / dayMs;
}
