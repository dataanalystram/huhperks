// design-3: the whole shop journey against STAGING, repeatable, with a synthetic shop (real Google Wallet demo issuer).
//   sign up -> pick one of Ram's 11 shop templates (src/themes/landing.json) -> design -> publish -> poster
//   -> a customer joins and gets a Google save link (object created, hero PNG 200)
//   -> staff counter stamp, a second stamp inside the cooldown is refused, then the owner's override
//   -> the card fills -> reward claimed and the Wallet object updated -> a message reaches consenting customers only
//   -> Numbers reflect the visits -> a Challenge check-in (second synthetic shop).
// Usage: node scripts/staging-e2e-full.mjs [proof.json]       (TEMPLATE=<id> picks the template; default: a different
//        one each run). Writes non-secret evidence only: no session cookies, passwords, save-link JWTs or card links.
// Rate limits: sign-up 5/hour per IP (this run uses 2 owners + 1 staff accept); joins 20 per 10 minutes per IP
// (this run uses 3). Space runs at least 10 minutes apart.
import fs from 'node:fs';

const BASE = process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const TT = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's public always-pass Turnstile TEST key (staging only)
const OUT = process.argv[2] ?? process.env.OUT ?? 'e2e-proof.json';
if (/^https:\/\/perks\.huhbyteai\.com/.test(BASE) || !/staging|localhost/.test(BASE)) throw new Error('staging only');
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const RUN = rnd();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (u) => (u ?? '').split('/').pop();
const token = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const idem = () => ({ 'idempotency-key': `full-${rnd()}${rnd()}` });

class Client {
  constructor(name) { this.name = name; this.cookie = ''; }
  async raw(method, path, body, extra = {}) {
    const r = await fetch(BASE + path, { method, headers: { origin: BASE, 'content-type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc && /hp_session=/.test(sc)) this.cookie = sc.split(';')[0];
    const t = await r.text();
    let json = null; try { json = t ? JSON.parse(t) : null; } catch { /* html */ }
    return { status: r.status, json, text: t, type: r.headers.get('content-type') };
  }
  async call(method, path, body, extra = {}) {
    let r = await this.raw(method, path, body, extra);
    // a public join right after another suite can meet the per-IP join limit: wait once for it (at most 2 minutes)
    if (r.status === 429 && /\/api\/public\/join\//.test(path)) {
      console.log('join rate limited: waiting 120 s once');
      await sleep(120_000);
      r = await this.raw(method, path, body, extra);
    }
    if (r.status >= 400) throw new Error(`${this.name} ${method} ${path.replace(/[A-Za-z0-9_-]{30,}/g, '…')} -> ${r.status} ${r.text.slice(0, 240)}`);
    return r.json;
  }
}

const proof = { script: 'scripts/staging-e2e-full.mjs', base: BASE, startedAt: new Date().toISOString(), run: RUN, steps: [] };
const step = (name, detail = {}) => { proof.steps.push({ step: name, ok: true, ...detail }); console.log(`✔ ${name} ${JSON.stringify(detail)}`); };
const must = (cond, what) => { if (!cond) throw new Error(`FAILED: ${what}`); };
/** The proof must never hold a JWT, a session, a password or a card link. */
function writeProof() {
  const s = JSON.stringify(proof, null, 2);
  const bad = [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, /hp_session=/, /password/i, /\/card#/, /pay\.google\.com\/gp\/v\/save\/[A-Za-z0-9]/, /-----BEGIN/];
  for (const re of bad) if (re.test(s)) throw new Error(`proof would leak a secret (${re})`);
  fs.writeFileSync(OUT, s + '\n');
}

try {
  // ------------------------------------------------------------ template
  const landing = JSON.parse(fs.readFileSync(new URL('../src/themes/landing.json', import.meta.url), 'utf8'));
  const usable = landing.templates.filter((t) => t.id !== 'custom');
  const tpl = usable.find((t) => t.id === process.env.TEMPLATE) ?? usable[Math.floor(Date.now() / 600_000) % usable.length];
  const STAMPS = 6;
  const shopName = `Synthetic ${tpl.name.split(' ')[0]} ${RUN.slice(0, 4).toUpperCase()}`;
  step('template picked from Ram\'s gallery', { templates: landing.templates.length, picked: tpl.id, name: tpl.name, colour: tpl.colour });

  // ------------------------------------------------------------ sign up -> shop
  const owner = new Client('owner');
  const ownerEmail = `full-${RUN}@example.invalid`;
  await owner.call('POST', '/api/auth/signup', { email: ownerEmail, password: `Syn-${crypto.randomUUID()}`, displayName: 'Synthetic Owner', turnstileToken: TT });
  const program = { template: tpl.place in { barber: 1, cafe: 1, beauty: 1, bakery: 1, fitness: 1, pet: 1 } ? tpl.place : 'cafe', shopName, accent: tpl.colour, stampIcon: 'mark', stampsRequired: STAMPS, rewardText: 'A free treat', rewardTerms: 'Synthetic staging test card. No cash value.', bookingUrl: null };
  const shop = await owner.call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: STAMPS, reward: 'A free treat', earn: { cooldownHours: 0 } }, design: {}, placeType: tpl.place } }, idem());
  const tid = shop.tenantId;
  step('signed up and created the shop from the template', { owner: 'synthetic (.invalid)', placeType: tpl.place, stamps: STAMPS });

  // ------------------------------------------------------------ design -> publish
  const cur = await owner.call('GET', `/api/t/${tid}/program`);
  const rev0 = cur.program?.revision ?? cur.revision;
  const design = { ...rev0.design, cardColor: '#14141a', stampColor: tpl.colour, background: 'pattern', pattern: 'rings', cardName: shopName };
  const pub = await owner.call('PUT', `/api/t/${tid}/program`, { program, v2: { kind: 'stamps', config: { ...rev0.config, stamps: STAMPS, reward: 'A free treat', earn: { cooldownHours: 0 } }, design, placeType: tpl.place } });
  must(pub.program.revision.number > rev0.number, 'design saved as a new revision');
  const st = await owner.call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
  must(st.program.status === 'test', 'published (test)');
  step('designed and published', { revision: `${rev0.number} -> ${pub.program.revision.number}`, status: st.program.status, walletMode: st.program.wallet.mode });
  const google = st.program.wallet.mode === 'google';

  // ------------------------------------------------------------ poster
  await owner.call('PUT', `/api/t/${tid}/settings/poster`, { value: { format: 'a4', style: 'arcade', headline: 'Collect stamps here', line: '' } });
  const set = await owner.call('GET', `/api/t/${tid}/settings`);
  must(set.settings?.poster?.style === 'arcade' && set.settings?.poster?.format === 'a4', 'poster choices saved');
  const joinPath = new URL(st.program.joinUrl).pathname;
  const page = await owner.raw('GET', `${joinPath}?src=poster`);
  must(page.status === 200 && /text\/html/.test(page.type ?? ''), 'poster QR opens the join page');
  step('poster saved; its QR opens the join page', { poster: 'a4 / arcade', joinPage: page.status });

  // ------------------------------------------------------------ customer joins -> Google save link
  const anon = new Client('customer');
  const cardToken = token();
  const join = await anon.call('POST', `/api/public/join/${st.program.joinCode}?src=poster`, { cardToken, turnstileToken: TT, details: { firstName: 'Synth', consent: true, marketing: true } });
  const member = (await owner.call('POST', `/api/t/${tid}/lookup`, { code: join.card.memberCode })).member;
  const save = await anon.call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT });
  const read = () => owner.call('GET', `/api/t/${tid}/dev/wallet/${member.id}`);
  let g = null, hero = null;
  if (google) {
    must(String(save.saveUrl).startsWith('https://pay.google.com/gp/v/save/'), 'Google save link');
    for (let i = 0; i < 6 && !g?.object; i++) { g = await read().catch(() => null); if (!g?.object) await sleep(1500); }
    must(g?.object?.id, 'Wallet object created (Google GET)');
    const heroUri = g.object.heroImage?.sourceUri?.uri;
    const h = await fetch(heroUri);
    const b = new Uint8Array(await h.arrayBuffer());
    hero = { status: h.status, type: h.headers.get('content-type'), png: b[1] === 80 && b[2] === 78 && b[3] === 71, bytes: b.length, file: file(heroUri) };
    must(hero.status === 200 && hero.png, 'hero PNG 200');
  }
  step('customer joined and got a Google save link', { saveLink: google ? `pay.google.com/gp/v/save/<jwt ${String(save.saveUrl).length} chars, not recorded>` : 'simulated', object: g?.object ? { created: true, balance: g.object.loyaltyPoints?.balance?.string } : null, hero });
  const waitFor = async (want) => {
    let r;
    for (let i = 0; i < 10; i++) {
      await owner.call('POST', `/api/t/${tid}/wallet/process`).catch(() => null);
      r = await read();
      if (r.object?.loyaltyPoints?.balance?.string === want) return r;
      await sleep(1500);
    }
    throw new Error(`Wallet object never reached ${want} (at ${r?.object?.loyaltyPoints?.balance?.string})`);
  };

  // a second customer who does not consent to messages
  const anon2 = new Client('customer2');
  const join2 = await anon2.call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken: token(), turnstileToken: TT, details: { consent: false } }); // no consent: the form keeps no details (a name needs the box ticked)
  const member2 = (await owner.call('POST', `/api/t/${tid}/lookup`, { code: join2.card.memberCode })).member;

  // ------------------------------------------------------------ staff counter stamp, cooldown, override
  const inv = await owner.call('POST', `/api/t/${tid}/invites`, { label: 'Counter' });
  const staff = new Client('staff');
  await staff.call('POST', `/api/auth/invite/${inv.inviteUrl.split('#')[1]}/accept`, { email: `staff-${RUN}@example.invalid`, password: `Syn-${crypto.randomUUID()}`, displayName: 'Synthetic Staff' });
  await owner.call('PUT', `/api/t/${tid}/settings/counter`, { value: { cooldownMinutes: 60 } });
  const s1 = await staff.call('POST', `/api/t/${tid}/visits`, { memberId: member.id, checkoutRef: `full-s1-${RUN}` }, idem());
  must(s1.member.stamps === 1, 'staff stamp');
  const s2 = await staff.raw('POST', `/api/t/${tid}/visits`, { memberId: member.id, checkoutRef: `full-s2-${RUN}` }, idem());
  const cd = Object.fromEntries((s2.json?.error?.fields ?? []).map((f) => [f.field, f.message]));
  must(s2.status === 409 && s2.json?.error?.code === 'COOLDOWN' && cd.mayOverride === 'false' && cd.cooldownMinutes === '60', `second stamp inside the cooldown refused for staff (${s2.status})`);
  const s3 = await owner.call('POST', `/api/t/${tid}/visits`, { memberId: member.id, checkoutRef: `full-s3-${RUN}`, stampAgain: true }, idem());
  must(s3.member.stamps === 2, 'owner override stamp');
  const audit = await owner.raw('GET', `/api/t/${tid}/audit`);
  const overrides = (audit.json?.events ?? audit.json?.audit ?? audit.json?.entries ?? []).filter((e) => (e.action ?? '') === 'visit.cooldown_override').length;
  if (google) await waitFor(`2/${STAMPS}`);
  step('staff stamp, cooldown refusal, owner override', { staffStamp: 201, secondStampByStaff: `${s2.status} ${s2.json?.error?.code} (mayOverride ${cd.mayOverride}, ${cd.cooldownMinutes} min)`, ownerOverride: 'stamped (stampAgain)', overrideAudited: audit.status === 200 ? overrides : `audit ${audit.status}`, wallet: google ? `2/${STAMPS}` : 'simulated' });

  // ------------------------------------------------------------ fill the card -> reward
  await owner.call('PUT', `/api/t/${tid}/settings/counter`, { value: { cooldownMinutes: 0 } });
  for (let i = 3; i <= STAMPS; i++) await owner.call('POST', `/api/t/${tid}/visits`, { memberId: member.id, checkoutRef: `full-f${i}-${RUN}` }, idem());
  if (google) {
    g = await waitFor(`${STAMPS}/${STAMPS}`);
    must(g.object.secondaryLoyaltyPoints?.balance?.int === 1, 'Rewards 1 on the pass');
  }
  step('card filled', { balance: `${STAMPS}/${STAMPS}`, rewardsOnPass: google ? g.object.secondaryLoyaltyPoints.balance.int : null, hero: google ? file(g.object.heroImage?.sourceUri?.uri) : null });
  const red = await owner.call('POST', `/api/t/${tid}/redemptions`, { memberId: member.id, redemptionRef: `full-red-${RUN}` }, idem());
  must(red.member.stamps === 0, 'reward claimed, card reset');
  if (google) {
    g = await waitFor(`0/${STAMPS}`);
    must(!g.object.secondaryLoyaltyPoints, 'Rewards cleared on the pass');
  }
  step('reward claimed; Wallet object updated', { reward: red.redemption.rewardText, walletBalance: google ? g.object.loyaltyPoints.balance.string : 'simulated', rewardsCleared: google ? true : null });

  // ------------------------------------------------------------ message to consenting customers
  const msg = await owner.call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Synthetic test: thanks for visiting.', send: true });
  must(msg.status === 'sent' && msg.failures.length === 0, `message sent (${msg.status})`);
  must(msg.reachedPasses === 1, `reached only the consenting saved pass (reached ${msg.reachedPasses})`);
  if (google) {
    for (let i = 0; i < 6 && !(g.object.messages ?? []).some((x) => /Synthetic test/.test(x.body ?? '')); i++) { await sleep(2000); g = await read(); }
    must((g.object.messages ?? []).some((x) => /Synthetic test/.test(x.body ?? '')), 'message on the consenting pass');
  }
  step('message sent to consenting customers only', { status: msg.status, reachedPasses: msg.reachedPasses, skippedNoConsent: msg.skippedNoConsent ?? null, classMessages: msg.classMessages ?? null, onPass: google });

  // ------------------------------------------------------------ Numbers
  const visits = STAMPS; // staff 1 + override 1 + fill (STAMPS - 2)
  const n7 = await owner.call('GET', `/api/t/${tid}/numbers?days=7`);
  const today = n7.report.range.today;
  const n1 = await owner.call('GET', `/api/t/${tid}/numbers?from=${today}&to=${today}`);
  const sum = (r, k) => r.buckets.reduce((a, b) => a + b[k], 0);
  must(n7.report.visits === visits && n1.report.visits === visits, `Numbers count ${visits} paid visits (7 days ${n7.report.visits}, today ${n1.report.visits})`);
  must(sum(n7.report, 'visits') === n7.report.visits && n7.report.active === 1, 'buckets add up; one active customer');
  must(n7.report.funnel.saved === 2 && n7.report.funnel.firstVisit === 1, `funnel saved 2 / first visit 1 (${JSON.stringify(n7.report.funnel)})`);
  step('Numbers reflect the visits', { paidVisits7d: n7.report.visits, paidVisitsToday: n1.report.visits, activeCustomers: n7.report.active, bucketsSum: sum(n7.report, 'visits'), funnel: n7.report.funnel, rewardsWaiting: n7.report.rewardsWaiting, partialToday: n1.report.range.partial });

  // ------------------------------------------------------------ Challenge check-in (second synthetic shop)
  const owner2 = new Client('owner2');
  await owner2.call('POST', '/api/auth/signup', { email: `full-ch-${RUN}@example.invalid`, password: `Syn-${crypto.randomUUID()}`, displayName: 'Synthetic Owner', turnstileToken: TT });
  const ch = await owner2.call('POST', '/api/shops', { program: { ...program, shopName: `${shopName} Streak` }, v2: { kind: 'challenge', config: { days: 7, reward: 'A free treat', countAfterMinutes: 0, restPerWeek: 1, restTotal: 2, closedWeekdays: [], reminderHour: null, layout: 'weeks' }, design: {}, placeType: tpl.place } }, idem());
  const st2 = await owner2.call('POST', `/api/t/${ch.tenantId}/program/status`, { status: 'test' });
  const anon3 = new Client('customer3');
  const join3 = await anon3.call('POST', `/api/public/join/${st2.program.joinCode}`, { cardToken: token(), turnstileToken: TT, details: { firstName: 'Streak', consent: true, marketing: true } });
  const m3 = (await owner2.call('POST', `/api/t/${ch.tenantId}/lookup`, { code: join3.card.memberCode })).member;
  const ci = await owner2.raw('POST', `/api/t/${ch.tenantId}/members/${m3.id}/checkin`);
  must(ci.status === 201 && ci.json.challenge.done === 1 && ci.json.challenge.todayDone === true, `check-in counted (${ci.status} ${ci.json?.outcome})`);
  const again = await owner2.raw('POST', `/api/t/${ch.tenantId}/members/${m3.id}/checkin`);
  const list = await owner2.call('GET', `/api/t/${ch.tenantId}/members?status=everyone`);
  const chip = list.members.find((x) => x.id === m3.id)?.challenge;
  must(again.status === 200 && chip?.done === 1 && chip?.days === 7, 'second check-in the same day changes nothing; Counter chip Day 1 / 7');
  step('Challenge check-in', { outcome: ci.json.outcome, day: `${ci.json.challenge.done} / ${ci.json.challenge.days}`, secondTapSameDay: again.status, counterChip: `Day ${chip.done} / ${chip.days}` });

  proof.result = 'pass';
} catch (e) {
  proof.result = 'fail';
  proof.error = String(e.message ?? e).replace(/[A-Za-z0-9_-]{40,}/g, '…');
  console.error(proof.error);
  process.exitCode = 1;
} finally {
  proof.finishedAt = new Date().toISOString();
  writeProof();
  console.log(`proof written: ${OUT} (${proof.result}, ${proof.steps.length} steps)`);
}
