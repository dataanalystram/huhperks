import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Banner } from '@astryxdesign/core/Banner';
import { Page, ErrorNote } from '../components/chrome';
import { AuthPanel } from '../components/AuthPanel';
import { api, type Me } from '../lib/api';
import { navigate, useLocation, useTitle } from '../lib/router';
import { useSession } from '../lib/session';
import { privacyMessageBullets } from '../../shared/messaging-policy';
import { useTurnstile } from '../lib/turnstile';

const SAFE_NEXT = /^\/(create(\/[a-z_]+)?|app(\/[a-z-]+)*)$/;
const hasWizardDraft = () => { try { return Boolean(localStorage.getItem('huhperks.wizard.v2')); } catch { return false; } };

export function SignInPage() {
  useTitle('Sign in');
  const { search } = useLocation();
  const next = search.get('next') ?? '';
  const draft = hasWizardDraft();
  const go = (me: Me) => {
    if (SAFE_NEXT.test(next)) return navigate(next, { replace: true });
    if (me.shops.some((s) => s.role === 'owner')) return navigate('/app', { replace: true });
    if (me.shops.length) return navigate('/app/stamp', { replace: true });
    navigate(draft ? '/create/save' : '/create', { replace: true });
  };
  return (
    <Page narrow>
      <Heading level={1}>Sign in</Heading>
      {draft && <Banner status="info" title="Your card draft is safe" description="It is saved on this device. We'll bring you back to it." />}
      <AuthPanel initialMode="signin" onDone={go} />
      <Text as="p"><a className="k-link" href="/reset" onClick={(e) => { e.preventDefault(); navigate('/reset'); }}>Forgot your password? Use a recovery code</a></Text>
    </Page>
  );
}

/** v5: reset a forgotten password with one of the recovery codes made on Your account (no email needed). */
export function ResetPage() {
  useTitle('Reset your password');
  const { refresh } = useSession();
  const [config, setConfig] = useState<{ turnstileSiteKey: string | null } | null>(null);
  useEffect(() => { api<{ turnstileSiteKey: string | null }>('GET', '/api/config').then(setConfig, () => setConfig({ turnstileSiteKey: null })); }, []);
  const human = useTurnstile(config?.turnstileSiteKey, 'login');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const turnstileToken = await human.getToken();
      await api('POST', '/api/auth/reset', { email, code, password, turnstileToken });
      await refresh();
      navigate('/app', { replace: true });
    } catch (e) {
      setError((e as Error).message);
      human.reset();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page narrow>
      <Heading level={1}>Reset your password</Heading>
      <Text as="p">Use one of the recovery codes you saved from Your account. Each code works once. Lost them all? Ask HuhPerks support to check it is you.</Text>
      <form className="hp-auth" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextInput label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} />
        <TextInput label="Recovery code" placeholder="ABCD-EFGH-JKMN" autoComplete="one-time-code" value={code} onChange={setCode} />
        <TextInput label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword} />
        <div ref={human.ref} className="hp-humancheck" />
        <ErrorNote error={error} />
        <Button label={busy ? 'Saving…' : 'Set the new password'} type="submit" isDisabled={busy || !email || !code || password.length < 10} />
      </form>
    </Page>
  );
}

export function InvitePage({ token }: { token: string }) {
  useTitle('Staff invite');
  const { me, setMe, refresh } = useSession();
  const [info, setInfo] = useState<{ shopName: string; expiresAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => {
    // HP-SEC-06 (v5): the invite token goes in the JSON body, never in a URL path
    api<{ shopName: string; expiresAt: number }>('POST', '/api/auth/invite/describe', { token }).then(setInfo, (e) => setError((e as Error).message));
  }, [token]);
  const accept = async (body?: object) => {
    setError(null);
    try {
      const r = await api<{ shops: Me['shops'] }>('POST', '/api/auth/invite/accept', { ...(body ?? {}), token });
      await refresh();
      void r;
      history.replaceState(null, '', '/invite');
      navigate('/app/stamp', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  void setMe;
  if (error && !info) {
    return (
      <Page narrow>
        <Banner status="error" title="Invite not valid" description={error} />
      </Page>
    );
  }
  if (!info) return <Page narrow>Checking your invite…</Page>;
  return (
    <Page narrow>
      <Heading level={1}>Join {info.shopName} as staff</Heading>
      <Text as="p" color="secondary">
        This link works once and expires {new Date(info.expiresAt).toLocaleString('en-IE')}.
      </Text>
      {me?.user ? (
        <Button label={`Join as ${me.user.email}`} variant="primary" clickAction={() => accept()} />
      ) : (
        <form
          className="hp-auth"
          onSubmit={(e) => {
            e.preventDefault();
            void accept({ email, password, displayName: name });
          }}
        >
          <TextInput label="Your first name" description="Shown to the owner in the activity log." value={name} onChange={setName} isRequired autoComplete="given-name" />
          <TextInput label="Email" type="email" value={email} onChange={setEmail} isRequired autoComplete="email" />
          <TextInput label="Password" type="password" description="At least 10 characters." value={password} onChange={setPassword} isRequired autoComplete="new-password" />
          <Button type="submit" label="Create staff account" variant="primary" />
          <Text size="sm" color="secondary">
            Already have a HuhPerks account? <a className="hp-nowrap" href={`/signin?next=/app/stamp`}>Sign in first</a>, then open this link again.
          </Text>
        </form>
      )}
      <ErrorNote error={error} />
    </Page>
  );
}

export function PrivacyPage() {
  useTitle('Privacy');
  return (
    <Page narrow>
      <article className="hp-prose">
        <Heading level={1}>Privacy notice (draft)</Heading>
        <Banner status="warning" title="Draft for legal review" description="This notice has not been reviewed by a lawyer yet. It describes how the product works today (14 December 2026)." />
        <h2>Who is responsible</h2>
        <p>
          Each shop decides to run its loyalty card and is the <strong>controller</strong> of its customers&apos; card data. Huhbyte (HuhPerks) runs the service for the shop as a <strong>processor</strong>. For shop
          owner and staff accounts, Huhbyte is the controller.
        </p>
        <h2>What we keep about customers</h2>
        <ul>
          <li>A random card code and a private card link stored on your phone. You can get a card without giving any personal details.</li>
          <li>
            <strong>Only if you choose to give them and tick the consent box:</strong> your first name, your birthday (day and month, no year) and, if the shop asks for it, your email. The box is separate
            from getting the card and is not ticked for you. Without the tick, nothing you typed is kept.
          </li>
          <li>Why: staff see your first name when they stamp your card; your birthday lets the shop add a birthday stamp or treat; your email lets the shop reach you about your card. Legal basis: your consent, which you can withdraw at any time by deleting your card or asking the shop.</li>
          <li>
            <strong>Only if you tick &quot;Send me offers&quot;:</strong> the time you agreed and which wording you agreed to, so the shop may send offers and messages to your card. This is a
            second box, separate from getting the card and from keeping your details, never ticked for you. Legal basis: your consent, which you can withdraw at any time from your card page
            (&quot;Offers and messages&quot;) without losing your card.
          </li>
          <li>Your visits and rewards: when a staff member confirmed a paid visit, stamps or points added, and when a reward was used or undone.</li>
          <li>Taps on the shop&apos;s booking link, if the shop added one (counted, not linked to a booking).</li>
          <li>If you save the card to Google Wallet, Google receives the shop&apos;s name, the card code and your balance. Google&apos;s own privacy policy applies to Google Wallet.</li>
        </ul>
        <h2>Messages from the shop</h2>
        <ul>
          {privacyMessageBullets().map((b) => <li key={b}>{b}</li>)}
        </ul>
        <h2>What we don&apos;t do</h2>
        <ul>
          <li>No selling or sharing data for advertising. No tracking cookies. No payment card details.</li>
          <li>We don&apos;t log card links, sign-in tokens or the details you give.</li>
        </ul>
        <h2>How long</h2>
        <p>Card data, including any details you gave, is kept while the shop&apos;s card runs and for up to 24 months of inactivity, then deleted. Security logs are kept for 30 days. (Retention periods to be confirmed in legal review; the automatic deletion job is not built yet.)</p>
        <h2>Your choices</h2>
        <ul>
          <li>Delete your card any time from the card page. Your stamps and any details you gave are removed, your link stops working and the Wallet pass is marked expired.</li>
          <li>The shop can also delete your card and details at your request.</li>
          <li>For a copy of your data, ask the shop or contact us with your card code.</li>
          <li>You can complain to the Data Protection Commission (Ireland).</li>
        </ul>
        <h2>Shop owners and staff</h2>
        <p>We keep your email, a hashed password, your name if you give it, your role and an audit log of actions such as stamps, undos and reward redemptions, so the shop can check what happened.</p>
        <h2>Where data is processed</h2>
        <p>Cloudflare (hosting and database, EU jurisdiction for stored data; Turnstile checks that a person, not a bot, signs up or joins) and Google (only if you save the card to Google Wallet). See the subprocessor list in our documentation.</p>
        <h2>Contact</h2>
        <p>Huhbyte. Contact details to be added before launch.</p>
      </article>
    </Page>
  );
}

const CREDITS: { name: string; by: string; url: string; licence: string; use: string }[] = [
  { name: 'Astryx design system', by: 'Meta (meta/astryx)', url: 'https://github.com/meta/astryx', licence: 'MIT', use: 'Components and tokens behind the forms and dialogs.' },
  { name: 'Figtree typeface', by: 'The Figtree Project Authors (Erik Kennedy)', url: 'https://github.com/erikdkennedy/figtree', licence: 'SIL Open Font License 1.1', use: 'The type across HuhPerks. Licence text: /fonts/figtree-OFL.txt' },
  { name: 'unslop', by: 'Damir Sokolovsky (@heydamir)', url: 'https://github.com/heydamir/unslop', licence: 'CC BY 4.0', use: 'The design review checklist we follow. Not changed.' },
  { name: 'lottie-web 5.13.0', by: 'Bodymovin (Hernan Torrisi) and contributors', url: 'https://github.com/airbnb/lottie-web', licence: 'MIT', use: 'Plays the short celebration animations, loaded only when one plays.' },
  { name: 'violet stamp (animation)', by: '주현 이', url: 'https://lottiefiles.com/free-animation/violetstamp-0YqiE6oeX7', licence: 'Lottie Simple License', use: 'The stamp press when a stamp is added. Changed: text bubble removed, recoloured. Licence: /lottie/LICENCE.txt' },
  { name: 'Gift Box Opening Animation', by: 'Goodeisgn', url: 'https://lottiefiles.com/free-animation/gift-box-opening-animation-unvQpnOiEv', licence: 'Lottie Simple License', use: 'The gift that opens when a reward is ready. Recoloured.' },
  { name: 'Success Checkmark (animation)', by: 'Pipzen', url: 'https://lottiefiles.com/free-animation/success-checkmark-jN6a1IDXvg', licence: 'Lottie Simple License', use: 'The tick on a redeemed reward. Recoloured.' },
  { name: 'Confetti Burst (animation)', by: 'Ann Sniechowski', url: 'https://lottiefiles.com/free-animation/confetti-burst-4zag06zOt1', licence: 'Lottie Simple License', use: 'Extra confetti for the Arcade Finale reward moment. Recoloured.' },
  { name: 'Trail of Bits skills and Semgrep rules', by: 'Trail of Bits', url: 'https://github.com/trailofbits/skills', licence: 'CC BY-SA 4.0', use: 'Security review guidance and the supply-chain report in our docs. Not changed.' },
];

export function CreditsPage() {
  useTitle('Credits');
  return (
    <Page narrow>
      <article className="hp-prose">
        <Heading level={1}>Credits</Heading>
        <p>HuhPerks is built with open-source work by these people and teams. Thank you.</p>
        <ul>
          {CREDITS.map((c) => (
            <li key={c.name}>
              <strong>{c.name}</strong> by {c.by}. <a href={c.url} target="_blank" rel="noreferrer">{c.url.replace('https://', '')}</a>. Licence: {c.licence}. {c.use}
            </li>
          ))}
        </ul>
        <p>Licence texts: <a href="https://opensource.org/license/mit" target="_blank" rel="noreferrer">MIT</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>, <a href="https://openfontlicense.org" target="_blank" rel="noreferrer">SIL OFL 1.1</a>.</p>
        <p>Card artwork, illustrations and the landing page design are HuhPerks&apos; own.</p>
      </article>
    </Page>
  );
}

