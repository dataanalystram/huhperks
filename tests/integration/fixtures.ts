import { env } from 'cloudflare:test';
import { TEMPLATES, type ProgramInput } from '../../src/shared/program';
import { hashPassword, token } from '../../src/worker/lib/crypto';
import { createTenantWithOwner, joinProgram, saveRevision, setStatus } from '../../src/worker/services/programs';

export const db = () => env.DB;

export interface Shop {
  tenantId: string;
  locationId: string;
  ownerId: string;
  staffId: string;
  programId: string;
  joinCode: string;
}

let n = 0;
/** Synthetic shop: owner + staff + saved program in TEST status. Data is fake. */
export async function makeShop(input: Partial<ProgramInput> = {}, name = 'Synthetic Barbers'): Promise<Shop> {
  const D = db();
  n++;
  const now = Date.now();
  const ownerId = `usr_owner${n}_${Math.random().toString(36).slice(2, 8)}`;
  const staffId = `usr_staff${n}_${Math.random().toString(36).slice(2, 8)}`;
  const ph = await hashPassword('fixture-password-123', 1000);
  await D.batch([
    D.prepare(`INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, 'Owner', ?)`).bind(ownerId, `${ownerId}@example.test`, ph, now),
    D.prepare(`INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, 'Staff', ?)`).bind(staffId, `${staffId}@example.test`, ph, now),
  ]);
  const { tenantId, locationId } = await createTenantWithOwner(D, { userId: ownerId, tenantName: name });
  await D.prepare(`INSERT INTO tenant_users (tenant_id, user_id, role, location_id, created_at) VALUES (?, ?, 'staff', ?, ?)`).bind(tenantId, staffId, locationId, now).run();
  const { program } = await saveRevision(D, { tenantId, userId: ownerId, input: { ...TEMPLATES.barber.defaults, stampsRequired: 8, shopName: name, ...input } });
  await setStatus(D, { tenantId, userId: ownerId, status: 'test' });
  return { tenantId, locationId, ownerId, staffId, programId: program.id, joinCode: program.join_code };
}

export async function makeMember(shop: Shop) {
  const cardToken = token();
  const j = await joinProgram(db(), { joinCode: shop.joinCode, cardToken });
  return { ...j, cardToken };
}

export async function stamps(memberId: string): Promise<number> {
  const r = await db().prepare(`SELECT stamps FROM members WHERE id = ?`).bind(memberId).first<{ stamps: number }>();
  return r!.stamps;
}
