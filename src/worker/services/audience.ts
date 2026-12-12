/** Audience segments for Messages (members m, programs p, current revision pr, customers cu). */
import type { Audience } from '../../shared/schemas/settings';

const DAY = 86400_000;
export const REGULAR_AFTER = 4; // a regular = came for the fourth time

/** SQL condition per audience segment (members m joined to customers cu; :now and :dayStart bound in order). */
export function audienceSql(a: Audience): { where: string; binds: (now: number, dayStart: number) => unknown[] } {
  const ago = (d: number) => ({ where: `(m.last_visit_at IS NULL OR m.last_visit_at < ?)`, binds: (now: number) => [now - d * DAY] });
  switch (a) {
    case 'everyone': return { where: '1=1', binds: () => [] };
    case 'new': return { where: `m.visit_count <= 1`, binds: () => [] };
    case 'regulars': return { where: `m.visit_count >= ${REGULAR_AFTER}`, binds: () => [] };
    case 'close_to_reward': return { where: `m.stamps < pr.stamps_required AND m.stamps >= pr.stamps_required - 2`, binds: () => [] };
    case 'one_away': return { where: `m.stamps = pr.stamps_required - 1`, binds: () => [] };
    case 'reward_waiting': return { where: `m.stamps >= pr.stamps_required`, binds: () => [] };
    case 'slipping_away': return { where: `m.visit_count >= 2 AND m.last_visit_at < ? AND m.last_visit_at >= ?`, binds: (now) => [now - 21 * DAY, now - 60 * DAY] };
    case 'no_visit_14': return ago(14);
    case 'no_visit_30': return ago(30);
    case 'no_visit_60': return ago(60);
    case 'no_visit_90': return ago(90);
    case 'birthday_month': return { where: `cu.birthday_month = ?`, binds: (now) => [Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Dublin', month: 'numeric' }).format(new Date(now)))] };
  }
}

export const MEMBER_FROM = `FROM members m
  JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
  JOIN program_revisions pr ON pr.id = p.current_revision_id
  LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
  WHERE m.tenant_id = ? AND m.status = 'active'`;

