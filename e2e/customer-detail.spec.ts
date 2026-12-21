// feat/customer-detail: the owner's customer page (ported prototype member view) and the customer's own card page per kind.
import { expect, test, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('customer page: card, till, activity and the messages they were sent, newest first, five a page', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Maeve', visits: 2 }] });
  const m = s.members[0]!;
  // a saved (simulated) pass and consent, so Messages-tab sends reach this card
  await s.api.call('POST', '/api/public/card/save', { cardToken: m.token, turnstileToken: TT }, {}, false);
  const sent: string[] = [];
  for (let i = 0; i < 7; i++) {
    const text = `Synthetic note ${i + 1} & "friends"`; // the API refuses angle brackets; quotes and & must show as typed
    const c = await s.api.call('POST', `/api/t/${s.tid}/campaigns`, { message: text, audience: 'everyone' });
    await s.api.call('POST', `/api/t/${s.tid}/campaigns/${c.campaign?.id ?? c.id}/send`, {});
    sent.push(text);
  }
  await signIn(context, s.api);
  await page.goto(`/app/customers/${m.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Maeve' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('2 of 8 stamps');
  const panel = page.locator('[data-hp-id="customer-detail.messages.panel"]');
  const rows = panel.locator('[data-hp-id="customer-detail.messages.row"]');
  await expect(rows).toHaveCount(5);
  // newest first, the text as typed (escaped, never markup), a readable time with an ISO machine-readable value, the channel and status
  await expect(rows.first()).toContainText(sent[6]!);
  await expect(rows.first()).toContainText('Message to everyone');
  await expect(rows.first()).toContainText('Sent');
  await expect(rows.first().locator('time')).toHaveAttribute('dateTime', /^\d{4}-\d{2}-\d{2}T/);
  await expect(panel.locator('[data-hp-id="customer-detail.messages.range"]')).toHaveText('Showing 1–5');
  await panel.locator('[data-hp-id="customer-detail.messages.older"]').click();
  // page 2: the two oldest notes, then the automatic welcome message the saved pass got first (8 messages in all)
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(sent[0]!);
  await expect(rows.last()).toContainText('Welcome (automatic)');
  await expect(panel.locator('[data-hp-id="customer-detail.messages.range"]')).toHaveText('Showing 6–8');
  await expect(panel.locator('[data-hp-id="customer-detail.messages.older"]')).toBeDisabled();
  await panel.locator('[data-hp-id="customer-detail.messages.newer"]').click();
  await expect(rows.first()).toContainText(sent[6]!);
  // till + activity
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('3 of 8 stamps');
  const act = page.locator('[data-hp-id="customer-detail.activity.row"]');
  await expect(act.first()).toContainText('Got a stamp');
  await expect(act.first().locator('time')).toHaveAttribute('dateTime', /^\d{4}-\d{2}-\d{2}T/);
  await page.locator('[data-hp-id="customer-detail.activity.filter-rewards"]').click();
  await expect(act).toHaveCount(0);
  await noOverflow(page);
});

test('customer page: staff see the card and activity, not the messages', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Rory', visits: 1 }] });
  const inv = await s.api.call('POST', `/api/t/${s.tid}/invites`, { label: 'Chair 2' });
  const tok = (inv.inviteUrl as string).split('#')[1]!;
  const { Api } = await import('./v2-seed');
  const staff = new Api();
  await staff.call('POST', `/api/auth/invite/${tok}/accept`, { email: `staff-${Date.now()}@example.test`, password: 'staff-password-1', displayName: 'Aoife' });
  await signIn(context, staff);
  await page.goto(`/app/customers/${s.members[0]!.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Rory' })).toBeVisible();
  await expect(page.locator('[data-hp-id="customer-detail.activity.panel"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="customer-detail.messages.panel"]')).toHaveCount(0);
  await noOverflow(page);
});

// The customer's own card for the kinds with no counter flow yet: the prototype's card face in its START state
// (never a sample customer's "2 visits left until …"), the real code under a real QR, no horizontal overflow.
for (const [kind, config, big, field] of [
  ['membership', { period: 'month', visits: 4, priceCents: 3000, planName: 'Monthly membership' }, 'Not started', 'Monthly membership'],
  ['visit_pack', { visits: 10, priceCents: 9000, validDays: 90, packName: '10 visit pack' }, 'Not issued', '10 visit pack'],
  ['points', { earnBy: 'visit', pointsPerVisit: 10, rewards: [{ title: 'Free coffee', points: 200 }] }, '0', 'Free coffee'],
] as const) {
  test(`customer card page (${kind}): the prototype face in the customer's real state`, async ({ page }) => {
    const s = await seedShop({ kind, config: config as Record<string, unknown>, customers: [{ name: 'Nia', visits: 0 }] });
    await page.goto(`/card#${s.members[0]!.token}`);
    const face = page.locator('[data-hp-id="customer-card.plan.face"]');
    await expect(face).toHaveAttribute('data-kind', kind);
    await expect(face.locator('#programme-balance')).toHaveText(big);
    await expect(face).toContainText(field);
    await expect(face).toContainText('Nia');
    await expect(face).not.toContainText('SAMPLE');
    if (kind === 'points') {
      await expect(face.locator('.studio-scan small')).toHaveText(s.members[0]!.code);
      await expect(face.locator('.studio-scan-paper svg path')).not.toHaveCount(0);
    } else {
      await expect(face.locator('.studio-scan')).toHaveCount(0); // these cards cannot be issued yet
      if (kind === 'visit_pack') await expect(face.locator('[data-slot][data-state="empty"]')).toHaveCount(10);
    }
    const font = await face.locator('.studio-pass').evaluate((el) => getComputedStyle(el).fontFamily);
    expect(font).toMatch(/system-ui/);
    await noOverflow(page);
  });
}
