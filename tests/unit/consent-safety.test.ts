// ROADMAP-2 Phase 1 (16 Dec 2026): schema-level defaults for the consent split and the self-redeem security fix.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { rewardMoment } from '../../src/shared/schemas/programs';
import { joinDetails } from '../../src/shared/schemas/settings';

describe('self-redeem default (security High)', () => {
  it('is off when a card says nothing about it', () => {
    expect(rewardMoment.parse({}).selfRedeem).toBe(false);
    expect(rewardMoment.parse({ effect: 'confetti' }).selfRedeem).toBe(false);
    expect(rewardMoment.parse({ selfRedeem: true }).selfRedeem).toBe(true);
  });
  it('the server fallback is off too, and migration 0017 only fills in missing values on stamp/spin cards', () => {
    expect(readFileSync('src/worker/services/programs.ts', 'utf8')).toMatch(/selfRedeem: m\.selfRedeem \?\? false/);
    const sql = readFileSync('migrations/0017_self_redeem_default.sql', 'utf8');
    expect(sql).toMatch(/json_type\(config_json, '\$\.moment\.selfRedeem'\) IS NULL/);
    expect(sql).toMatch(/kind IN \('stamps', 'spin'\)/);
  });
});

describe('join consent split', () => {
  it('the marketing tick is never on unless sent, and is independent of the details tick', () => {
    expect(joinDetails.parse({}).marketing).toBe(false);
    expect(joinDetails.parse({}).consent).toBe(false);
    expect(joinDetails.safeParse({ marketing: true }).success).toBe(true);
    expect(joinDetails.parse({ marketing: true }).consent).toBe(false);
    expect(joinDetails.parse({ consent: true, firstName: 'Ana' }).marketing).toBe(false);
  });
  it('details without the details tick are refused on the consent field, even with the marketing tick', () => {
    const r = joinDetails.safeParse({ firstName: 'Ana', marketing: true });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.path.join('.'))).toContain('consent');
  });
  it('the join form starts with both boxes unticked', () => {
    // card-section (join): the form lives in JoinScreen (one component for /j/<code> and the editor's preview)
    const src = readFileSync('src/web/pages/join/JoinScreen.tsx', 'utf8');
    expect(src).toMatch(/consent: false, marketing: false \}\)/);
    expect(src).toMatch(/type="checkbox" name="marketing"[^>]*checked=\{d\.marketing\}/);
    expect(src).toMatch(/type="checkbox" name="consent"[^>]*checked=\{d\.consent\}/);
  });
});
