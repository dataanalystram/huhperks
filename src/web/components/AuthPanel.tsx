import { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { api, ApiFailure, type Me } from '../lib/api';
import { useSession } from '../lib/session';
import { ErrorNote } from './chrome';
import { ClerkSignIn } from './ClerkSignIn';
import { useTurnstile } from '../lib/turnstile';

export function AuthPanel({ intro, onDone, initialMode = 'signup' }: { intro?: string; onDone?: (me: Me) => void; initialMode?: 'signup' | 'signin' }) {
  const { config, setMe } = useSession();
  const [mode, setMode] = useState<'signup' | 'signin'>(config && !config.signupEnabled ? 'signin' : initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const human = useTurnstile(config?.auth?.provider === 'clerk' ? null : config?.turnstileSiteKey, mode === 'signup' ? 'signup' : 'login');

  if (config?.auth?.provider === 'clerk' && config.auth.clerkPublishableKey) {
    return (
      <section className="hp-auth" aria-label="Sign in">
        {intro && <Text as="p">{intro}</Text>}
        <ClerkSignIn
          publishableKey={config.auth.clerkPublishableKey}
          onSignedIn={async () => {
            const me = await api<Me>('GET', '/api/auth/me');
            if (me.user) {
              setMe(me);
              onDone?.(me);
            }
          }}
        />
      </section>
    );
  }

  const inFlight = useRef(false);
  const submit = async () => {
    // One request per press: the button's clickAction runs this; the form's submit event only cancels navigation
    // (Enter in a field clicks the submit button, so keyboard users still land here exactly once).
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setFieldErr({});
    try {
      const turnstileToken = await human.getToken();
      const me = await api<Me>('POST', mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', mode === 'signup' ? { email, password, displayName: name || undefined, turnstileToken } : { email, password, turnstileToken });
      setMe(me);
      onDone?.(me);
    } catch (e) {
      if (e instanceof ApiFailure && e.fields) setFieldErr(Object.fromEntries(e.fields.map((f) => [f.field, f.message])));
      setError((e as Error).message);
    } finally {
      human.reset(); // tokens are single-use
      inFlight.current = false;
    }
  };

  return (
    <form
      className="hp-auth"
      onSubmit={(e) => e.preventDefault()}
      aria-label={mode === 'signup' ? 'Create your owner account' : 'Sign in'}
    >
      {intro && <Text as="p">{intro}</Text>}
      {config?.signupEnabled !== false && (
        <SegmentedControl label="Account" value={mode} onChange={(v) => setMode(v as typeof mode)} size="sm">
          <SegmentedControlItem value="signup" label="New to HuhPerks" />
          <SegmentedControlItem value="signin" label="I have an account" />
        </SegmentedControl>
      )}
      {mode === 'signup' && <TextInput label="Your name" value={name} onChange={setName} autoComplete="name" isOptional />}
      <TextInput label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" isRequired status={fieldErr.email ? { type: 'error', message: fieldErr.email } : undefined} />
      <TextInput
        label="Password"
        type="password"
        value={password}
        onChange={setPassword}
        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
        description={mode === 'signup' ? 'At least 10 characters.' : undefined}
        isRequired
        status={fieldErr.password ? { type: 'error', message: fieldErr.password } : undefined}
      />
      <div ref={human.ref} className="hp-humancheck" />
      <ErrorNote error={error} />
      <Button type="submit" label={mode === 'signup' ? 'Create account and continue' : 'Sign in and continue'} variant="primary" clickAction={submit} />
      <Text size="sm" color="secondary">
        We only use your email to sign you in. No marketing.
      </Text>
    </form>
  );
}
