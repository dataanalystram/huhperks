import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Banner } from '@astryxdesign/core/Banner';
import { Spinner } from '@astryxdesign/core/Spinner';
import type { FieldError } from '../../shared/program';
import { AuthPanel } from '../components/AuthPanel';
import { ErrorNote } from '../components/chrome';
import { A, navigate } from '../lib/router';
import { api, newKey } from '../lib/api';
import { ownerShop, useSession } from '../lib/session';
import type { Draft } from '../lib/draft';

export interface ProgramState {
  id: string;
  status: 'draft' | 'test' | 'live' | 'paused';
  statusText: string;
  joinUrl: string;
  joinCode: string;
  revision: (Record<string, any> & { number: number; logoUrl: string | null }) | null;
  checks: { test: { key: string; ok: boolean; message: string }[]; live: { key: string; ok: boolean; message: string }[] };
  wallet: { mode: string; label: string };
}

async function dataUrlToBlob(u: string): Promise<Blob> {
  return (await fetch(u)).blob();
}

export async function pushLogo(tid: string, logoDataUrl: string | null): Promise<string | null> {
  if (!logoDataUrl) return null;
  const blob = await dataUrlToBlob(logoDataUrl);
  const r = await api<{ assetId: string }>('POST', `/api/t/${tid}/program/logo`, undefined, { raw: blob, contentType: blob.type });
  return r.assetId;
}

export function Launch({ draft, update, errors }: { draft: Draft; update: (fn: (d: Draft) => Draft) => void; errors: FieldError[] }) {
  const { me, loading, refresh } = useSession();
  const shop = ownerShop(me);
  const [program, setProgram] = useState<ProgramState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);


  if (errors.length) {
    return (
      <section className="hp-step">
        <Banner status="warning" title="A few details need fixing first" description={errors.map((e) => `${e.field}: ${e.message}`).join(' · ')} />
        <Button label="Back to the reward step" onClick={() => navigate('/create/reward')} />
      </section>
    );
  }
  if (loading) return <Spinner label="Checking your account" />;

  if (!me?.user) {
    return (
      <section className="hp-step" aria-labelledby="save-title">
        <Heading level={2} id="save-title">
          Save your card
        </Heading>
        <AuthPanel intro="Sign in to save. Your draft stays on this device and comes straight back after you sign in." onDone={() => void refresh()} />
      </section>
    );
  }

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const key = draft.saveKey ?? newKey('save');
      if (!draft.saveKey) update((d) => ({ ...d, saveKey: key }));
      let tid = shop?.tenantId;
      if (!tid) {
        const r = await api<{ tenantId: string }>('POST', '/api/shops', { program: draft.program }, { idempotencyKey: key });
        tid = r.tenantId;
      }
      const logoAssetId = await pushLogo(tid, draft.logoDataUrl);
      await api('PUT', `/api/t/${tid}/program`, { program: draft.program, ...(logoAssetId ? { logoAssetId } : {}) });
      const st = await api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`);
      if (st.program.status === 'draft') await api('POST', `/api/t/${tid}/program/status`, { status: 'test' });
      await refresh();
      update((d) => ({ ...d, saveKey: null }));
      setProgram((await api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`)).program);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!program) {
    return (
      <section className="hp-step" aria-labelledby="save-title">
        <Heading level={2} id="save-title">
          {shop ? `Update ${shop.name}` : 'Save your card'}
        </Heading>
        <Text as="p" color="secondary">
          Signed in as {me.user.email}. {shop ? 'Saving creates a new version of your card. Stamps already earned are kept.' : 'Saving creates your shop, its first location and your card, in test mode.'}
        </Text>
        <ErrorNote error={error} onRetry={save} />
        <Button label={shop ? 'Save changes' : 'Save my card'} variant="primary" size="lg" isLoading={busy} onClick={() => void save()} />
      </section>
    );
  }
  return <Checklist program={program} tid={shop!.tenantId} onChange={setProgram} />;
}

export function Checklist({ program, tid, onChange }: { program: ProgramState; tid: string; onChange: (p: ProgramState) => void }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liveBlocked = program.checks.live.filter((c) => !c.ok);
  const setStatus = async (status: 'test' | 'live' | 'paused') => {
    setError(null);
    try {
      onChange((await api<{ program: ProgramState }>('POST', `/api/t/${tid}/program/status`, { status })).program);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="hp-step" aria-labelledby="check-title">
      <Heading level={2} id="check-title">
        Launch checklist
      </Heading>
      <p className={`hp-status hp-status--${program.status}`} role="status">
        <strong>{program.status === 'live' ? 'Live' : program.status === 'test' ? 'Test mode' : program.status === 'paused' ? 'Paused' : 'Draft'}</strong> {program.statusText}
      </p>
      <ol className="hp-checklist">
        <li className="is-done">
          <strong>Rules confirmed.</strong> {program.revision?.rewardText} after {program.revision?.stampsRequired} paid visits. Version {program.revision?.number}.
        </li>
        <li>
          <strong>See it as a customer.</strong>{' '}
          <a href={`/j/${program.joinCode}`} target="_blank" rel="noopener">
            Open your join page
          </a>{' '}
          on your phone, join, and save the card.
        </li>
        <li>
          <strong>Print your counter QR.</strong> <A href="/dashboard/qr">Open the printable QR</A>. It only lets people join; it can never add a stamp.
        </li>
        <li>
          <strong>Share the join link.</strong> <code className="hp-mono">{program.joinUrl}</code>{' '}
          <Button
            label={copied ? 'Copied' : 'Copy link'}
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(program.joinUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setError('Copy is blocked in this browser. Select the link and copy it by hand.');
              }
            }}
          />
        </li>
        <li>
          <strong>Open the staff counter.</strong> <A href="/staff">Go to the counter screen</A>. Invite staff from your <A href="/dashboard/staff">dashboard</A>.
        </li>
      </ol>
      <ErrorNote error={error} />
      <div className="hp-golive">
        {program.status !== 'live' ? (
          <>
            <Button label="Go live" variant="primary" isDisabled={liveBlocked.length > 0} onClick={() => void setStatus('live')} />
            {liveBlocked.length > 0 && (
              <Text size="sm" color="secondary">
                Not yet: {liveBlocked.map((c) => c.message).join(' ')}
              </Text>
            )}
          </>
        ) : (
          <Button label="Pause new joins" variant="destructive" onClick={() => void setStatus('paused')} />
        )}
        {program.status === 'paused' && <Button label="Back to test mode" onClick={() => void setStatus('test')} />}
        <Button label="Go to dashboard" variant="ghost" onClick={() => navigate('/dashboard')} />
      </div>
    </section>
  );
}
