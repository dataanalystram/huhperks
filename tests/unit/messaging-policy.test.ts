// v4 round 5: the privacy notice and join consent line about messages are built from the sending code's own rules.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { joinConsentText, MESSAGING_POLICY, privacyMessageBullets } from '../../src/shared/messaging-policy';
import { AUTO_SEND_FROM_HOUR, messagingSection } from '../../src/shared/schemas/settings';
import { WALLET_LIMITS } from '../../src/shared/wallet-rules';

describe('messaging policy wording', () => {
  it('quotes the real defaults, not hand-typed numbers', () => {
    const d = messagingSection.parse({});
    const text = privacyMessageBullets().join(' ');
    expect(text).toContain(`${String(d.quietFrom).padStart(2, '0')}:00 to ${String(d.quietUntil).padStart(2, '0')}:00`);
    expect(text).toContain(`stop at ${d.maxPerWeek} a week`);
    expect(text).toContain(`at most ${WALLET_LIMITS.notifyPerDay} alerts`);
    expect(text).toContain(`from ${String(AUTO_SEND_FROM_HOUR).padStart(2, '0')}:00`);
    expect(MESSAGING_POLICY.alertsPerDay).toBe(3);
  });
  it('says messages need the consent tick and how to stop them; never claims none are sent', () => {
    const text = privacyMessageBullets().join(' ');
    expect(text).toMatch(/only if you ticked the consent box/);
    expect(text).toMatch(/delete your card/);
    expect(text).not.toMatch(/No marketing messages are sent/);
    const misc = readFileSync('src/web/pages/Misc.tsx', 'utf8');
    expect(misc).not.toMatch(/No marketing messages are sent today/);
    expect(misc).toMatch(/privacyMessageBullets\(\)/);
  });
  it('the join consent line names messages, so the tick that gates them covers them', () => {
    expect(joinConsentText('Flat Out Coffee')).toMatch(/^Flat Out Coffee may keep these details .* send me occasional offers and messages/);
  });
  it('campaigns and automations share one consent rule', () => {
    const auto = readFileSync('src/worker/services/auto-run.ts', 'utf8');
    const msgs = readFileSync('src/worker/services/wallet-messages.ts', 'utf8');
    expect(auto).toMatch(/\$\{MESSAGE_CONSENT_SQL\}/);
    expect(msgs).toMatch(/export const MESSAGE_CONSENT_SQL = 'cu\.consent_at IS NOT NULL AND cu\.deleted_at IS NULL'/);
    expect(msgs).not.toMatch(/type: 'class', id: classId/);
  });
});
