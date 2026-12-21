// Automatic messages (birthday, slipping away, win-back, review ask) + a scheduled offer, proven end to end on the
// deployed STAGING Worker and its real 5-minute cron (synthetic data only), or locally with overlapping cron runs.
//
//   Staging:  OWNER_EMAIL=... OWNER_PASSWORD=... [REUSE_OWNER=1 TID=...] OUT=<json outside the repo> \
//             node scripts/staging-automation-proof.mjs
//   Local:    MODE=local (wrangler dev --test-scheduled on :8788) fires the scheduled handler (/cdn-cgi/handler/scheduled) several times AT ONCE instead of
//             waiting for the cron, to prove overlapping runs never send twice.
//
// What it sets up: one synthetic shop whose time zone is chosen from the data (a zone where it is daytime now, so the
// 10:00 send hour has passed), weekly cap 1, birthday / slipping-away / win-back / review ask switched on, and six
// customers who saved a pass. Their visit dates and counts are then set straight in D1:
//   bday    consent, birthday today                         -> birthday: one bonus stamp, then a message ending in 7 days
//   slip    consent, 3 visits, last ~25 days ago            -> slipping away
//   winb    consent, 2 visits, last ~70 days ago            -> win-back
//   review  consent, 1 visit ~1.5 days ago                  -> review ask
//   nocon   NO consent, 3 visits, last ~25 days ago         -> nothing (would be slipping away)
//   cap     consent, birthday today AND visit ~1.5 days ago -> only the birthday (weekly cap 1 stops the review ask)
// Phases: quiet hours cover now -> cron run(s) send nothing (deferred) -> quiet hours lifted -> one run sends -> at
// least two more runs send nothing twice. A scheduled offer (everyone) is sent by the cron once.
// The evidence file keeps no ids (labels only), no card links, no JWTs; the owner login goes only to OWNER_OUT.
import fs from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';

const LOCAL = process.env.MODE === 'local';
const BASE = LOCAL ? (process.env.LOCAL_URL ?? 'http://localhost:8788') : (process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev');
const TT = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's public always-pass Turnstile TEST key (local + staging only)
const DAY = 86400_000;
const CRON = '*/5 * * * *';
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (t) => (t ? new Date(Number(t)).toISOString() : null);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const must = (cond, what) => { if (!cond) throw new Error(`FAILED: ${what}`); };

let cookie = '';
async function call(method, path, body, extra = {}, keep = true, tries = 0) {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, 'content-type': 'application/json', ...(cookie && keep ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (keep && sc && /hp_session=/.test(sc)) cookie = sc.split(';')[0];
  const t = await r.text();
  // join + save share the per-IP join limit (20 per 10 minutes): wait it out rather than fail the proof
  if (r.status === 429 && tries < 12) { log(`rate limited on ${method} ${path.split('/').slice(0, 4).join('/')}, waiting 60 s`); await sleep(60_000); return call(method, path, body, extra, keep, tries + 1); }
  if (!r.ok) throw new Error(`${method} ${path.replace(/\/(ten|mbr|cmp)_[\w-]+/g, '/$1_…')} -> ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

// ---------------------------------------------------------------- D1 (staging remote or local), ids bound as quoted literals
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(Math.trunc(v)) : `'${String(v).replace(/'/g, "''")}'`);
function d1(sql) {
  const args = ['wrangler', 'd1', 'execute', ...(LOCAL ? ['DB', '--local'] : ['huhperks-staging', '-c', 'wrangler.embedded.jsonc', '--env', 'staging', '--remote']), '--json', '--command', sql];
  for (let i = 0; i < 3; i++) {
    try {
      const out = execFileSync('npx', args, { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 110_000 });
      const j = JSON.parse(out.slice(out.indexOf('[')));
      return j.flatMap((b) => b.results ?? []);
    } catch (e) {
      if (i === 2) throw new Error(`d1 failed: ${String(e.stderr ?? e.message).slice(0, 300)}`);
    }
  }
}

// ---------------------------------------------------------------- redaction: labels for every id this run touches
const labels = new Map();
const label = (id, name) => { if (id) labels.set(String(id), name); };
function redact(v) {
  let s = JSON.stringify(v);
  for (const [id, name] of [...labels].sort((a, b) => b[0].length - a[0].length)) s = s.split(id).join(`<${name}>`);
  s = s.replace(/\b(ten|mbr|prg|cus|cmp|led|obx|dlv|aut|usr|ses|vis)_[A-Za-z0-9_-]{8,}/g, '$1_<redacted>');
  s = s.replace(/\b\d{16,}\.[\w.-]+/g, '<wallet-id>');
  s = s.replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+/g, '<jwt>');
  return JSON.parse(s);
}

// ---------------------------------------------------------------- shop time zone from the data: daytime now and for the next hour
const hourIn = (tz, t) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(new Date(t))) % 24;
const partsIn = (tz, t) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
const T0 = Date.now();
const TZ = process.env.SHOP_TZ ?? Intl.supportedValuesOf('timeZone').filter((z) => /^(Asia|Australia|Pacific|Europe|America|Africa)\//.test(z))
  .find((z) => [0, 30, 60, 90].every((m) => { const h = hourIn(z, T0 + m * 60_000); return h >= 11 && h <= 17; }));
must(TZ, 'a time zone where it is daytime for the next 90 minutes');
const today = partsIn(TZ, T0);
const lastDay = (() => { const p = partsIn(TZ, T0 + 6 * DAY); return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`; })();
log(`shop time zone ${TZ} (local hour ${hourIn(TZ, T0)}), birthday today = ${today.day}/${today.month}`);

// ---------------------------------------------------------------- wrangler tail (staging): which cron runs happened, and what each did
const TAIL = '/tmp/hp-autoproof-tail.log';
let tail = null;
if (!LOCAL) {
  fs.writeFileSync(TAIL, '');
  const fd = fs.openSync(TAIL, 'a');
  tail = spawn('npx', ['wrangler', 'tail', '-c', 'wrangler.embedded.jsonc', '--env', 'staging', '--format', 'json'], { stdio: ['ignore', fd, fd], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, detached: true });
}
function cronRuns() {
  const txt = fs.existsSync(TAIL) ? fs.readFileSync(TAIL, 'utf8') : '';
  const runs = [];
  for (const block of txt.split(/^\}\s*$/m)) {
    const st = block.match(/"scheduledTime":\s*(\d+)/);
    if (!st || !block.includes(`"cron": "${CRON}"`)) continue;
    const auto = block.match(/\{\\"evt\\":\\"auto-run\\".*?\}\}/);
    const outcome = block.match(/"outcome":\s*"(\w+)"/);
    runs.push({ scheduledTime: iso(st[1]), outcome: outcome?.[1] ?? null, autoRun: auto ? JSON.parse(auto[0].replace(/\\"/g, '"')) : null });
  }
  return runs;
}
async function waitForCron(after) {
  // next */5 boundary after `after`, then until tail shows its run (give it up to 4 min past the boundary)
  const boundary = Math.ceil((after + 1000) / 300_000) * 300_000;
  log(`waiting for the cron run at ${iso(boundary)}`);
  await sleep(Math.max(0, boundary - Date.now()) + 20_000);
  for (let i = 0; i < 22; i++) {
    // Cloudflare's scheduledTime can sit a few seconds off the boundary (and this machine's clock may drift)
    const r = cronRuns().find((x) => Math.abs(Date.parse(x.scheduledTime) - boundary) < 120_000 && x.autoRun);
    if (r) { await sleep(5000); return r; }
    await sleep(10_000);
  }
  return { scheduledTime: iso(boundary), outcome: 'not seen in tail', autoRun: null };
}
// Local: fire the scheduled handler N times at once (truly overlapping runs on one D1). wrangler dev --test-scheduled
// answers on /__scheduled too, but with Static Assets the SPA fallback shadows it, so use /cdn-cgi/handler/scheduled.
async function fireLocal(n) {
  const rs = await Promise.all(Array.from({ length: n }, () => fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(CRON)}`).then(async (r) => ({ status: r.status, body: (await r.text()).slice(0, 60) }))));
  await sleep(4000); // ctx.waitUntil work finishes after the response
  return rs;
}

// ---------------------------------------------------------------- owner + shop
const email = process.env.OWNER_EMAIL ?? `ram.autoproof.${Date.now()}@example.com`;
const password = process.env.OWNER_PASSWORD ?? `stg-${crypto.randomUUID().replace(/-/g, '')}`;
if (process.env.REUSE_OWNER === '1') await call('POST', '/api/auth/login', { email, password, turnstileToken: TT });
else await call('POST', '/api/auth/signup', { email, password, displayName: 'Ram', turnstileToken: TT });
if (process.env.OWNER_OUT) fs.writeFileSync(process.env.OWNER_OUT, JSON.stringify({ base: BASE, email, password }, null, 2));
const program = { template: 'cafe', shopName: process.env.SHOP_NAME ?? 'HuhPerks Automation Proof', accent: '#2B4C3F', stampIcon: 'cup', stampsRequired: 10, rewardText: 'A free coffee', rewardTerms: 'Synthetic test card on HuhPerks staging. No cash value.', bookingUrl: null };
const tid = process.env.TID ?? (await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 10, reward: 'A free coffee', earn: { cooldownHours: 0 } }, design: { cardColor: '#2B4C3F', stampColor: '#F2C14E' }, placeType: 'cafe' } }, { 'idempotency-key': `ap-${rnd()}${rnd()}` })).tenantId;
label(tid, 'shop');
await call('PUT', `/api/t/${tid}/settings/money`, { value: { avgSpendCents: 450, currency: 'EUR', timezone: TZ } });
const h = hourIn(TZ, Date.now());
const quietOn = { quietFrom: h, quietUntil: (h + 3) % 24, maxPerWeek: 1 };
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: quietOn });
const autos = {
  birthday: { message: 'Happy birthday! There is a bonus stamp on your card.', bonusStamps: 1 },
  slipping_away: { message: 'We miss you! Drop in this week for a bonus stamp.', bonusStamps: 1 },
  win_back: { message: 'It has been a while. Come by for a bonus stamp.', bonusStamps: 1, afterDays: 30 },
  review_request: { message: 'How was your visit? Tap to tell us.', bonusStamps: 0, afterDays: 1 },
};
for (const [kind, config] of Object.entries(autos)) await call('PUT', `/api/t/${tid}/automations/${kind}`, { enabled: true, config });
const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
const walletMode = st.program.wallet.mode;
must(LOCAL ? walletMode === 'mock' : walletMode === 'google', `wallet mode (got ${walletMode})`);
label(st.program.id, 'program');
log(`shop ready, wallet ${walletMode}, quiet hours ${quietOn.quietFrom}-${quietOn.quietUntil} local, weekly cap 1`);

// ---------------------------------------------------------------- customers (join + save the pass), then dates in D1
const now = Date.now();
const CASES = [
  { key: 'bday', consent: true, birthday: true, visits: 1, lastVisit: now - 2 * 3600_000, expect: ['birthday'] },
  { key: 'slip', consent: true, birthday: false, visits: 3, lastVisit: now - 25 * DAY, expect: ['slipping_away'] },
  { key: 'winb', consent: true, birthday: false, visits: 2, lastVisit: now - 70 * DAY, expect: ['win_back'] },
  { key: 'review', consent: true, birthday: false, visits: 1, lastVisit: now - 1.5 * DAY, expect: ['review_request'] },
  { key: 'nocon', consent: false, birthday: false, visits: 3, lastVisit: now - 25 * DAY, expect: [] },
  { key: 'cap', consent: true, birthday: true, visits: 1, lastVisit: now - 1.5 * DAY, expect: ['birthday'], blocked: ['review_request'] },
];
for (const c of CASES) {
  const cardToken = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const details = c.consent ? { firstName: `Proof ${c.key}`, consent: true, marketing: true, ...(c.birthday ? { birthdayMonth: today.month, birthdayDay: today.day } : {}) } : {};
  const join = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken, turnstileToken: TT, details }, {}, false);
  await call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT }, {}, false);
  const m = (await call('POST', `/api/t/${tid}/lookup`, { code: join.card.memberCode })).member;
  c.memberId = m.id;
  label(m.id, `member:${c.key}`);
  label(join.card.memberCode, `code:${c.key}`);
  d1(`UPDATE members SET visit_count = ${q(c.visits)}, last_visit_at = ${q(c.lastVisit)} WHERE id = ${q(m.id)} AND tenant_id = ${q(tid)}`);
  const row = d1(`SELECT m.customer_id, m.stamps, w.object_id, cu.consent_at, cu.birthday_month, cu.birthday_day FROM members m JOIN wallet_refs w ON w.member_id = m.id LEFT JOIN customers cu ON cu.id = m.customer_id WHERE m.id = ${q(m.id)}`)[0];
  must(row?.object_id, `${c.key}: pass saved (wallet_refs)`);
  label(row.customer_id, `customer:${c.key}`);
  label(row.object_id, `object:${c.key}`);
  c.objectId = row.object_id;
  c.stampsBefore = row.stamps;
  must(Boolean(row.consent_at) === c.consent, `${c.key}: consent stored = ${c.consent}`);
  must((row.birthday_month === today.month && row.birthday_day === today.day) === c.birthday, `${c.key}: birthday`);
}
log(`6 customers joined + saved, dates set in D1`);

// ---------------------------------------------------------------- scheduled offer (everyone), sent by the cron
const offerAt = Date.now() + 90_000;
const offer = await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Proof offer for card holders this week.', offer: { kind: 'free_item', value: 1, onWhat: 'coffee', lastDay }, keepDays: 7, sendAt: offerAt, send: true });
label(offer.id, 'offer-campaign');
must(offer.status === 'scheduled', `offer scheduled (${offer.status})`);

const snap = () => {
  const ids = CASES.map((c) => q(c.memberId)).join(',');
  return {
    autoSends: d1(`SELECT slot, member_id, kind, phase, created_at, updated_at FROM auto_sends WHERE tenant_id = ${q(tid)} ORDER BY created_at, slot`),
    messages: d1(`SELECT target_id, target_type AS type, message_id, campaign_id, notify, status, created_at FROM wallet_messages WHERE tenant_id = ${q(tid)} AND message_id NOT LIKE 'welcome_%' ORDER BY created_at, message_id`),
    dupMessages: d1(`SELECT target_id, message_id, COUNT(*) AS n FROM wallet_messages WHERE tenant_id = ${q(tid)} AND status = 'sent' GROUP BY target_id, message_id HAVING COUNT(*) > 1`),
    bonus: d1(`SELECT member_id, ref, quantity, created_at FROM ledger_events WHERE tenant_id = ${q(tid)} AND kind = 'bonus' AND source_type = 'automation' ORDER BY created_at`),
    stamps: d1(`SELECT id AS member_id, stamps FROM members WHERE id IN (${ids})`),
    offer: d1(`SELECT status, send_at, sent_at FROM campaigns WHERE id = ${q(offer.id)}`)[0],
    offersIssued: d1(`SELECT COUNT(*) AS n FROM customer_rewards WHERE tenant_id = ${q(tid)} AND source_type = 'campaign' AND source_id = ${q(offer.id)}`)[0]?.n ?? null,
  };
};
const safeSnap = () => { try { return snap(); } catch (e) { return { error: String(e.message).slice(0, 200) }; } };

const evidence = { generatedAt: new Date().toISOString(), mode: LOCAL ? 'local wrangler dev --test-scheduled' : 'staging (deployed Worker, real 5-minute cron, Google Wallet demo issuer)', base: BASE, shopTimeZone: TZ, sendFromHourLocal: 10, weeklyCap: 1, phases: [] };

// ---------------------------------------------------------------- phase 1: quiet hours cover now -> deferred
if (LOCAL) {
  evidence.phases.push({ phase: 'quiet hours on: 3 overlapping runs', fired: await fireLocal(3), after: safeSnap() });
} else {
  const run = await waitForCron(Date.now());
  evidence.phases.push({ phase: 'quiet hours on (deferred)', cronRun: run, after: safeSnap() });
}
const p1 = evidence.phases.at(-1).after;
must(p1.autoSends?.length === 0, `quiet hours: nothing reserved or sent (${p1.error ?? p1.autoSends?.length})`);
log('phase 1: quiet hours -> nothing sent');

// ---------------------------------------------------------------- phase 2: lift quiet hours -> one run sends
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 1 } });
if (LOCAL) {
  await sleep(Math.max(0, offerAt - Date.now()) + 2000); // let the scheduled offer fall due, as the cron would find it
  evidence.phases.push({ phase: 'quiet hours off: 4 overlapping runs', fired: await fireLocal(4), after: safeSnap() });
  evidence.phases.push({ phase: 'two more overlapping pairs', fired: [...(await fireLocal(2)), ...(await fireLocal(2))], after: safeSnap() });
} else {
  const run = await waitForCron(Date.now());
  evidence.phases.push({ phase: 'quiet hours lifted (send run)', cronRun: run, after: safeSnap() });
  for (let i = 0; i < 2; i++) {
    const r2 = await waitForCron(Date.now());
    evidence.phases.push({ phase: `repeat run ${i + 1} (must send nothing new)`, cronRun: r2, after: safeSnap() });
  }
}
const fin = evidence.phases.at(-1).after;
const sendRun = evidence.phases[1].after;

// ---------------------------------------------------------------- Google readback (staging) of each pass's messages
const readback = {};
if (!LOCAL) {
  for (const c of CASES) {
    try {
      const g = await call('GET', `/api/t/${tid}/dev/wallet/${c.memberId}`);
      readback[c.key] = { balance: g.object?.loyaltyPoints?.balance?.string ?? null, messages: (g.object?.messages ?? []).map((m) => ({ kind: String(m.id).split('_')[0], messageType: m.messageType, end: m.displayInterval?.end?.date ?? null, body: m.body })) };
    } catch (e) { readback[c.key] = { error: String(e.message).slice(0, 120) }; }
  }
}

// ---------------------------------------------------------------- verdicts, case by case
const kindOf = (slot) => ({ bday: 'birthday', slip: 'slipping_away', winb: 'win_back', rev: 'review_request' })[slot.split('_')[0]];
const verdicts = [];
for (const c of CASES) {
  const sends = (fin.autoSends ?? []).filter((r) => r.member_id === c.memberId);
  const msgs = (fin.messages ?? []).filter((r) => r.target_id === c.objectId && r.type === 'object' && !r.campaign_id);
  const bonus = (fin.bonus ?? []).filter((r) => r.member_id === c.memberId);
  const stampsAfter = (fin.stamps ?? []).find((r) => r.member_id === c.memberId)?.stamps;
  const kinds = sends.map((r) => kindOf(r.slot));
  const expBonus = c.expect.reduce((n, k) => n + (autos[k]?.bonusStamps ?? 0), 0);
  const checks = {
    sentKinds: kinds,
    expected: c.expect,
    phases: sends.map((r) => r.phase),
    walletMessages: msgs.map((m) => ({ kind: kindOf(m.message_id), status: m.status, notify: !!m.notify, at: iso(m.created_at) })),
    bonusLedgerRows: bonus.length,
    stampsBefore: c.stampsBefore,
    stampsAfter,
    ...(c.blocked ? { blockedByWeeklyCap: c.blocked } : {}),
    ...(readback[c.key] ? { googleReadback: readback[c.key] } : {}),
  };
  let ok = JSON.stringify(kinds.sort()) === JSON.stringify([...c.expect].sort()) && sends.every((r) => r.phase === 'accepted') && msgs.length === c.expect.length && msgs.every((m) => m.status === 'sent') && bonus.length === (expBonus > 0 ? c.expect.length : 0) && stampsAfter === c.stampsBefore + expBonus;
  if (c.key === 'bday' || c.key === 'cap') {
    // bonus first, then the message, and the message leaves the pass after 7 days
    const b = bonus[0], m = msgs[0];
    checks.bonusThenMessage = Boolean(b && m && Number(b.created_at) <= Number(m.created_at));
    if (!LOCAL) {
      const gm = readback[c.key]?.messages?.find((x) => x.kind === 'bday');
      const end = gm?.end ? Date.parse(gm.end) : NaN;
      const sentAt = Number(m?.created_at);
      checks.messageEndDays = Number.isFinite(end) && sentAt ? +((end - sentAt) / DAY).toFixed(3) : null;
      ok = ok && checks.bonusThenMessage && checks.messageEndDays === 7;
    } else ok = ok && checks.bonusThenMessage;
  }
  verdicts.push({ case: c.key, pass: ok, ...checks });
}
// v4 round 5: a campaign goes per pass to consenting customers only, never as a class message.
const offerObjects = (fin.messages ?? []).filter((m) => m.campaign_id && m.type === 'object');
const noconObject = CASES.filter((c) => !c.consent).map((c) => c.objectId).filter(Boolean);
const offerOk = fin.offer?.status === 'sent' && (fin.messages ?? []).filter((m) => m.campaign_id && m.type === 'class').length === 0
  && offerObjects.length === CASES.filter((c) => c.consent).length && !offerObjects.some((m) => noconObject.includes(m.target_id));
const sentByPhase = evidence.phases.map((p) => ({ phase: p.phase, autoSends: p.after.autoSends?.length ?? null, walletMessages: p.after.messages?.length ?? null, bonusRows: p.after.bonus?.length ?? null }));
const noRepeat = (fin.dupMessages ?? []).length === 0 && JSON.stringify((fin.autoSends ?? []).map((r) => r.slot)) === JSON.stringify((sendRun.autoSends ?? []).map((r) => r.slot)) && (fin.messages ?? []).length === (sendRun.messages ?? []).length;
evidence.summary = {
  verdicts,
  offer: { pass: offerOk, status: fin.offer?.status, scheduledFor: iso(fin.offer?.send_at), sentAt: iso(fin.offer?.sent_at), classMessages: (fin.messages ?? []).filter((m) => m.campaign_id && m.type === 'class').map((m) => ({ notify: !!m.notify, status: m.status, at: iso(m.created_at) })), objectMessages: offerObjects.length, cardOffersIssued: fin.offersIssued },
  quietHoursDeferred: { pass: (p1.autoSends ?? []).length === 0, note: 'quiet hours covered the run: nothing reserved, nothing sent; the same customers were sent to once quiet hours were lifted' },
  nothingSentTwice: { pass: noRepeat, duplicateRows: fin.dupMessages ?? [], byPhase: sentByPhase },
  cronRunsSeen: LOCAL ? null : cronRuns(),
};
evidence.allPass = verdicts.every((v) => v.pass) && offerOk && evidence.summary.quietHoursDeferred.pass && noRepeat;
if (tail) try { process.kill(-tail.pid); } catch { /* already gone */ }
const out = redact(evidence);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
for (const v of out.summary.verdicts) log(`${v.pass ? 'PASS' : 'FAIL'} ${v.case}: sent ${JSON.stringify(v.sentKinds)} (expected ${JSON.stringify(v.expected)}), bonus rows ${v.bonusLedgerRows}, stamps ${v.stampsBefore}->${v.stampsAfter}${v.messageEndDays !== undefined ? `, message ends after ${v.messageEndDays} days` : ''}`);
log(`${out.summary.offer.pass ? 'PASS' : 'FAIL'} offer: ${out.summary.offer.status}, class messages ${out.summary.offer.classMessages.length} (must be 0), pass messages ${out.summary.offer.objectMessages} (consenting cards only)`);
log(`${out.summary.quietHoursDeferred.pass ? 'PASS' : 'FAIL'} quiet hours deferred`);
log(`${out.summary.nothingSentTwice.pass ? 'PASS' : 'FAIL'} nothing sent twice: ${JSON.stringify(out.summary.nothingSentTwice.byPhase)}`);
log(out.allPass ? 'ALL PASS' : 'SOME CHECKS FAILED');
process.exit(out.allPass ? 0 : 1);
