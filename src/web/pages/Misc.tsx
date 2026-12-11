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
import { loadDraft } from '../lib/draft';

const SAFE_NEXT = /^\/(create(\/[a-z]+)?|dashboard(\/[a-z-]+)?|staff)$/;

export function SignInPage() {
  useTitle('Sign in');
  const { search } = useLocation();
  const next = search.get('next') ?? '';
  const draft = loadDraft();
  const go = (me: Me) => {
    if (SAFE_NEXT.test(next)) return navigate(next, { replace: true });
    if (me.shops.some((s) => s.role === 'owner')) return navigate('/dashboard', { replace: true });
    if (me.shops.length) return navigate('/staff', { replace: true });
    navigate(draft ? '/create/launch' : '/create', { replace: true });
  };
  return (
    <Page narrow>
      <Heading level={1}>Sign in</Heading>
      {draft && <Banner status="info" title="Your card draft is safe" description={`"${draft.program.shopName}" is saved on this device. We'll bring you back to it.`} />}
      <AuthPanel initialMode="signin" onDone={go} />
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
    api<{ shopName: string; expiresAt: number }>('GET', `/api/auth/invite/${encodeURIComponent(token)}`).then(setInfo, (e) => setError((e as Error).message));
  }, [token]);
  const accept = async (body?: object) => {
    setError(null);
    try {
      const r = await api<{ shops: Me['shops'] }>('POST', `/api/auth/invite/${encodeURIComponent(token)}/accept`, body ?? {});
      await refresh();
      void r;
      history.replaceState(null, '', '/invite');
      navigate('/staff', { replace: true });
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
            Already have a HuhPerks account? <a className="hp-nowrap" href={`/signin?next=/staff`}>Sign in first</a>, then open this link again.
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
        <Banner status="warning" title="Draft for legal review" description="This notice has not been reviewed by a lawyer yet. It describes how the product actually works today." />
        <h2>Who is responsible</h2>
        <p>
          Each shop decides to run its stamp card and is the <strong>controller</strong> of its customers' card data. Huhbyte (HuhPerks) runs the service for the shop as a <strong>processor</strong>. For shop
          owner and staff accounts, Huhbyte is the controller.
        </p>
        <h2>What we keep about customers</h2>
        <ul>
          <li>A random card code and a private card link stored on your phone. We never ask for your name, email, phone number or payment details.</li>
          <li>The stamps on your card: when a staff member confirmed a paid visit, and when a reward was redeemed.</li>
          <li>Taps on the shop's booking link, if the shop added one (counted, not linked to a booking).</li>
          <li>If you save the card to Google Wallet, Google receives the shop's name, the card code and your stamp count. Google's own privacy policy applies to Google Wallet.</li>
        </ul>
        <h2>What we don't do</h2>
        <ul>
          <li>No marketing messages. No selling or sharing data for advertising. No tracking cookies.</li>
          <li>We don't log card links or sign-in tokens.</li>
        </ul>
        <h2>How long</h2>
        <p>Card data is kept while the shop's programme runs and for up to 24 months of inactivity, then deleted. Security logs are kept for 30 days. (Retention periods to be confirmed in legal review.)</p>
        <h2>Your choices</h2>
        <ul>
          <li>Delete your card any time from the card page. Your link stops working and the Wallet pass is marked expired.</li>
          <li>For a copy of your data, ask the shop or contact us with your card code.</li>
          <li>You can complain to the Data Protection Commission (Ireland).</li>
        </ul>
        <h2>Where data is processed</h2>
        <p>Cloudflare (hosting and database, EU jurisdiction for stored data) and Google (only if you save the card to Google Wallet). See the subprocessor list in our documentation.</p>
        <h2>Contact</h2>
        <p>Huhbyte — contact details to be added before launch.</p>
      </article>
    </Page>
  );
}

export function NotFound() {
  useTitle('Not found');
  return (
    <Page narrow>
      <Heading level={1}>We couldn't find that page</Heading>
      <Button label="Go home" onClick={() => navigate('/')} />
    </Page>
  );
}
