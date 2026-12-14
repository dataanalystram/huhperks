import { describe, expect, it } from 'vitest';
import { TEMPLATES, statusCopy, validateProgram } from '../../src/shared/program';

describe('program validation', () => {
  it('all three templates are valid as shipped', () => {
    for (const t of Object.values(TEMPLATES)) {
      const r = validateProgram(t.defaults);
      expect(r.ok, t.id).toBe(true);
    }
  });
  it('templates are distinct (colour, icon, reward)', () => {
    const d = Object.values(TEMPLATES).map((t) => t.defaults);
    expect(new Set(d.map((x) => x.accent)).size).toBe(3);
    expect(new Set(d.map((x) => x.stampIcon)).size).toBe(3);
    expect(new Set(d.map((x) => x.rewardText)).size).toBe(3);
  });
  it('normalises and uppercases accent', () => {
    const r = validateProgram({ ...TEMPLATES.cafe.defaults, accent: '#abcdef', shopName: '  Little   Milk  ' });
    expect(r.ok && r.value.accent).toBe('#ABCDEF');
    expect(r.ok && r.value.shopName).toBe('Little Milk');
  });
  it('rejects bad fields with field-level errors', () => {
    const r = validateProgram({ template: 'gym', shopName: 'x', accent: 'red', stampIcon: 'star', stampsRequired: 2, rewardText: '', rewardTerms: 'short' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const f = r.errors.map((e) => e.field).sort();
      expect(f).toEqual(['accent', 'rewardTerms', 'rewardText', 'shopName', 'stampIcon', 'stampsRequired', 'template'].sort());
    }
  });
  it('booking url must be https without credentials', () => {
    const base = TEMPLATES.barber.defaults;
    expect(validateProgram({ ...base, bookingUrl: 'http://x.ie' }).ok).toBe(false);
    expect(validateProgram({ ...base, bookingUrl: 'javascript:alert(1)' }).ok).toBe(false);
    expect(validateProgram({ ...base, bookingUrl: 'https://u:p@x.ie' }).ok).toBe(false);
    const ok = validateProgram({ ...base, bookingUrl: 'https://book.example.ie/shannon' });
    expect(ok.ok && ok.value.bookingUrl).toBe('https://book.example.ie/shannon');
  });
  it('rejects markup in text', () => {
    expect(validateProgram({ ...TEMPLATES.barber.defaults, rewardText: '<script>' }).ok).toBe(false);
  });
  it('rejects non-object input', () => {
    expect(validateProgram(null).ok).toBe(false);
    expect(validateProgram('x').ok).toBe(false);
  });
  it('status copy is plain language and mode-aware', () => {
    expect(statusCopy('test', 'mock')).toMatch(/simulated/i);
    expect(statusCopy('test', 'google')).toMatch(/allow-listed/i);
    expect(statusCopy('draft', 'mock')).toMatch(/cannot join/);
  });
});
