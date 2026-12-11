import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Banner } from '@astryxdesign/core/Banner';
import { Badge } from '@astryxdesign/core/Badge';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Table } from '@astryxdesign/core/Table';
import { TabList, Tab } from '@astryxdesign/core/TabList';
import { Page, ErrorNote } from '../components/chrome';
import { AuthPanel } from '../components/AuthPanel';
import { GooglePassPreview, Qr, WebStampCard } from '../components/cards';
import { Wordmark } from '../components/brand';
import { api } from '../lib/api';
import { navigate, useTitle } from '../lib/router';
import { ownerShop, useSession } from '../lib/session';
import { saveDraft, freshDraft } from '../lib/draft';
import { Checklist, type ProgramState } from './Launch';

const TABS = [
  ['', 'Overview'],
  ['program', 'Card & branding'],
  ['qr', 'Counter QR'],
  ['staff', 'Staff access'],
  ['activity', 'Activity'],
  ['audit', 'Audit log'],
  ['data', 'Data & settings'],
] as const;

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      setData(await fn());
    } catch (e) {
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}

export function DashboardPage({ tab }: { tab: string }) {
  const label = TABS.find(([s]) => s === tab)?.[1] ?? 'Overview';
  useTitle(`${label} | Dashboard`);
  const { me, loading, refresh } = useSession();
  const shop = ownerShop(me);
  if (loading) return <Page>Loading…</Page>;
  if (!me?.user) {
    return (
      <Page narrow>
        <Heading level={1}>Sign in to your dashboard</Heading>
        <AuthPanel initialMode="signin" onDone={() => void refresh()} />
      </Page>
    );
  }
  if (!shop) {
    return (
      <Page narrow>
        <EmptyState title="No card yet" description="Design your stamp card first. It takes about two minutes." actions={<Button label="Design your loyalty card" variant="primary" onClick={() => navigate('/create')} />} />
      </Page>
    );
  }
  const tid = shop.tenantId;
  if (tab === 'qr-print') return <PrintQr tid={tid} />;
  return (
    <Page>
      <div className="hp-dash">
        <header className="hp-dash-head">
          <Heading level={1}>{shop.name}</Heading>
          <TabList value={tab} onChange={(v) => navigate(`/dashboard${v ? `/${v}` : ''}`)} overflow="scroll">
            {TABS.map(([s, l]) => (
              <Tab key={s} value={s} label={l} />
            ))}
          </TabList>
        </header>
        {tab === '' && <Overview tid={tid} />}
        {tab === 'program' && <ProgramTab tid={tid} />}
        {tab === 'qr' && <QrTab tid={tid} />}
        {tab === 'staff' && <StaffTab tid={tid} />}
        {tab === 'activity' && <ActivityTab tid={tid} />}
        {tab === 'audit' && <AuditTab tid={tid} />}
        {tab === 'data' && <DataTab tid={tid} />}
      </div>
    </Page>
  );
}

const STATUS_LABEL: Record<string, string> = { draft: 'Draft', test: 'Test mode', live: 'Live', paused: 'Paused' };

function Stat({ k, v, note, lead = false, wide = false }: { k: string; v: ReactNode; note?: string; lead?: boolean; wide?: boolean }) {
  return (
    <div className={`hp-stat${lead ? ' hp-stat--lead' : ''}${wide ? ' hp-stat--wide' : ''}`}>
      <dt>{k}</dt>
      <dd className="hp-stat-v">{v}</dd>
      {note && <dd className="hp-stat-note">{note}</dd>}
    </div>
  );
}

function Overview({ tid }: { tid: string }) {
  const d = useLoad(() => api<any>('GET', `/api/t/${tid}/dashboard`), [tid]);
  const p = useLoad(() => api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`), [tid]);
  if (d.error || p.error) return <ErrorNote error={d.error ?? p.error} onRetry={() => (void d.reload(), void p.reload())} />;
  if (!d.data || !p.data) return <Skeleton height={260} />;
  const x = d.data;
  const prog = p.data.program;
  return (
    <div className="hp-overview">
      <section aria-labelledby="ov-status" className={`hp-statuspanel hp-statuspanel--${prog.status}`}>
        <p className="hp-statuspanel-kicker">
          <span className="hp-statuspanel-dot" aria-hidden="true" />
          <span id="ov-status">{STATUS_LABEL[prog.status] ?? 'Status'}</span>
        </p>
        <p className="hp-statuspanel-text">{prog.statusText}</p>
        <div className="hp-statuspanel-actions">
          <Button label="Print counter QR" variant="primary" onClick={() => navigate('/dashboard/qr')} />
          <Button label="Open the counter" onClick={() => navigate('/staff')} />
        </div>
        {x.members === 0 && <EmptyState isCompact title="No customers yet" description="Put the counter QR by the till. The first scan shows up here." />}
      </section>
      <section aria-labelledby="ov-30">
        <Heading level={2} id="ov-30">
          Last 30 days
        </Heading>
        <dl className="hp-statgrid">
          <Stat k="Paid visits" v={x.paidVisits} note="Confirmed by staff at checkout. Not revenue." lead />
          <Stat k="Rewards redeemed" v={x.rewardsRedeemed} />
          <Stat k="Rewards ready to claim" v={x.rewardsReady} />
          <Stat k="Customers with a card" v={x.members} />
          <Stat k="Booking-link taps" v={x.bookingLinkOpens} note="Taps on your booking link from the card. Not confirmed bookings." />
          <Stat k="Visits undone" v={x.reversedVisits} />
          <Stat
            k="Checkout speed"
            v={x.checkoutTiming.samples ? `${(x.checkoutTiming.medianMs / 1000).toFixed(1)} s` : '—'}
            note={x.checkoutTiming.samples ? `Typical, scan to confirmed. Slowest 10%: ${(x.checkoutTiming.p90Ms / 1000).toFixed(1)} s. Target under 5 s.` : 'No checkouts yet. Target: under 5 s from scan to confirmed.'}
            wide
          />
        </dl>
      </section>
      <section aria-labelledby="ov-wallet">
        <Heading level={2} id="ov-wallet">
          Wallet updates
        </Heading>
        {x.walletSyncFailed > 0 ? (
          <Banner
            status="warning"
            title={`${x.walletSyncFailed} pass update${x.walletSyncFailed === 1 ? '' : 's'} could not be delivered`}
            description="The stamps are safe here. Only the Wallet pass is behind."
            endContent={
              <Button
                label="Retry now"
                size="sm"
                clickAction={async () => {
                  await api('POST', `/api/t/${tid}/wallet/retry`);
                  await api('POST', `/api/t/${tid}/wallet/process`);
                  await d.reload();
                }}
              />
            }
          />
        ) : (
          <Text as="p" color="secondary">
            {x.walletSyncPending > 0 ? `${x.walletSyncPending} pass update(s) on their way.` : 'All saved passes are up to date.'}
          </Text>
        )}
      </section>
    </div>
  );
}

function ProgramTab({ tid }: { tid: string }) {
  const p = useLoad(() => api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`), [tid]);
  if (p.error) return <ErrorNote error={p.error} onRetry={p.reload} />;
  if (!p.data) return <Skeleton height={300} />;
  const prog = p.data.program;
  const rev = prog.revision!;
  const input = { template: rev.template, shopName: rev.shopName, accent: rev.accent, stampIcon: rev.stampIcon, stampsRequired: rev.stampsRequired, rewardText: rev.rewardText, rewardTerms: rev.rewardTerms, bookingUrl: rev.bookingUrl };
  return (
    <div className="hp-program">
      <div className="hp-program-previews">
        <WebStampCard program={input} stamps={Math.floor(rev.stampsRequired / 2)} logoUrl={rev.logoUrl} />
        <GooglePassPreview program={input} stamps={Math.floor(rev.stampsRequired / 2)} logoUrl={rev.logoUrl} />
      </div>
      <div>
        <Button
          label="Edit card"
          variant="primary"
          onClick={() => {
            saveDraft({ ...freshDraft(rev.template), program: input, logoDataUrl: null });
            navigate('/create/brand');
          }}
        />
        <Text size="sm" color="secondary">
          Edits save as version {rev.number + 1}. Earned stamps are kept. Your current logo stays unless you upload a new one.
        </Text>
        <Checklist program={prog} tid={tid} onChange={() => void p.reload()} />
      </div>
    </div>
  );
}

function QrTab({ tid }: { tid: string }) {
  const p = useLoad(() => api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`), [tid]);
  if (!p.data) return <Skeleton height={300} />;
  return (
    <div className="hp-qrtab">
      <Qr value={p.data.program.joinUrl} label={`Join QR for ${p.data.program.joinUrl}`} size={220} />
      <div>
        <Text as="p">This QR only lets customers join. It can never add a stamp, so it's safe to leave on the counter.</Text>
        <code className="hp-mono">{p.data.program.joinUrl}</code>
        <div className="hp-row">
          <Button label="Open printable sign" variant="primary" onClick={() => navigate('/dashboard/qr-print')} />
        </div>
      </div>
    </div>
  );
}

function PrintQr({ tid }: { tid: string }) {
  useTitle('Counter QR');
  const p = useLoad(() => api<{ program: ProgramState }>('GET', `/api/t/${tid}/program`), [tid]);
  if (!p.data) return <main className="hp-print">Loading…</main>;
  const prog = p.data.program;
  return (
    <main className="hp-print">
      <div className="hp-print-actions">
        <Button label="Print" variant="primary" onClick={() => window.print()} />
        <Button label="Back to dashboard" variant="ghost" onClick={() => navigate('/dashboard/qr')} />
      </div>
      <article className="hp-sign" style={{ ['--accent' as string]: prog.revision?.accent }}>
        <p className="hp-sign-shop">{prog.revision?.shopName}</p>
        <h1 className="hp-sign-title">Get your stamp card</h1>
        <p className="hp-sign-reward">
          {prog.revision?.rewardText} after {prog.revision?.stampsRequired} paid visits
        </p>
        <Qr value={prog.joinUrl} label="Scan to join" size={300} />
        <p className="hp-sign-steps">Scan with your phone camera, save it to Google Wallet, and show it when you pay.</p>
        <p className="hp-sign-foot">
          No app, no sign-up. Powered by <Wordmark size={14} />
        </p>
      </article>
    </main>
  );
}

function StaffTab({ tid }: { tid: string }) {
  const s = useLoad(() => api<{ staff: any[]; invites: any[] }>('GET', `/api/t/${tid}/staff`), [tid]);
  const [label, setLabel] = useState('');
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const [revoke, setRevoke] = useState<{ kind: 'staff' | 'invite'; id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!s.data) return s.error ? <ErrorNote error={s.error} onRetry={s.reload} /> : <Skeleton height={200} />;
  const now = Date.now();
  return (
    <div className="hp-stafftab">
      <section aria-labelledby="st-people">
        <Heading level={2} id="st-people">
          People with access
        </Heading>
        <Table
          density="compact"
          idKey="user_id"
          data={s.data.staff}
          columns={[
            { key: 'display_name', header: 'Name' },
            { key: 'email', header: 'Email' },
            { key: 'role', header: 'Role', renderCell: (r: any) => <Badge label={r.role === 'owner' ? 'Owner' : 'Staff'} variant={r.role === 'owner' ? 'info' : 'neutral'} /> },
            { key: 'actions', header: '', renderCell: (r: any) => (r.role === 'staff' ? <Button label="Remove" size="sm" variant="destructive" onClick={() => setRevoke({ kind: 'staff', id: r.user_id, name: r.display_name })} /> : null) },
          ]}
        />
      </section>
      <section aria-labelledby="st-invite">
        <Heading level={2} id="st-invite">
          Invite staff
        </Heading>
        <Text as="p" color="secondary">
          Each invite link works once and expires in 72 hours. Staff can scan, confirm visits, redeem rewards and undo their own visits within 30 minutes. They can't see reports, export data or change the card.
        </Text>
        <div className="hp-row">
          <TextInput label="Label (optional)" description="e.g. Saturday chair" value={label} onChange={setLabel} width={260} />
          <Button
            label="Create invite link"
            variant="primary"
            clickAction={async () => {
              setError(null);
              try {
                const r = await api<{ inviteUrl: string; expiresAt: number }>('POST', `/api/t/${tid}/invites`, { label: label || undefined });
                setLink({ url: r.inviteUrl, expiresAt: r.expiresAt });
                setLabel('');
                await s.reload();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
        </div>
        {link && (
          <Banner
            status="success"
            title="Send this link to your staff member"
            description={`${link.url} — shown once. Expires ${new Date(link.expiresAt).toLocaleString('en-IE')}.`}
            endContent={<Button label="Copy" size="sm" onClick={() => void navigator.clipboard?.writeText(link.url)} />}
          />
        )}
        <ErrorNote error={error} />
        <Table
          density="compact"
          idKey="id"
          data={s.data.invites}
          columns={[
            { key: 'label', header: 'Invite', renderCell: (r: any) => r.label ?? 'Staff invite' },
            {
              key: 'state',
              header: 'Status',
              renderCell: (r: any) => (r.accepted_at ? <Badge label="Accepted" variant="success" /> : r.revoked_at ? <Badge label="Revoked" /> : r.expires_at < now ? <Badge label="Expired" variant="warning" /> : <Badge label="Waiting" variant="info" />),
            },
            { key: 'expires_at', header: 'Expires', renderCell: (r: any) => new Date(r.expires_at).toLocaleString('en-IE') },
            { key: 'actions', header: '', renderCell: (r: any) => (!r.accepted_at && !r.revoked_at && r.expires_at > now ? <Button label="Revoke" size="sm" variant="destructive" onClick={() => setRevoke({ kind: 'invite', id: r.id, name: r.label ?? 'this invite' })} /> : null) },
          ]}
        />
      </section>
      <AlertDialog
        isOpen={Boolean(revoke)}
        onOpenChange={(o) => !o && setRevoke(null)}
        title={revoke?.kind === 'staff' ? `Remove ${revoke?.name}?` : 'Revoke this invite?'}
        description={revoke?.kind === 'staff' ? 'They lose access to the counter immediately. Their past visits stay in the log.' : 'The link stops working straight away.'}
        actionLabel={revoke?.kind === 'staff' ? 'Remove access' : 'Revoke invite'}
        actionVariant="destructive"
        onAction={async () => {
          if (!revoke) return;
          await api('POST', revoke.kind === 'staff' ? `/api/t/${tid}/staff/${revoke.id}/revoke` : `/api/t/${tid}/invites/${revoke.id}/revoke`);
          setRevoke(null);
          await s.reload();
        }}
      />
    </div>
  );
}

function ActivityTab({ tid }: { tid: string }) {
  const a = useLoad(() => api<{ visits: any[]; redemptions: any[] }>('GET', `/api/t/${tid}/activity`), [tid]);
  const [target, setTarget] = useState<{ kind: 'visit' | 'redemption'; id: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!a.data) return a.error ? <ErrorNote error={a.error} onRetry={a.reload} /> : <Skeleton height={240} />;
  const when = (t: number) => new Date(t).toLocaleString('en-IE', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <div className="hp-activity">
      <Heading level={2}>Paid visits</Heading>
      {a.data.visits.length === 0 ? (
        <EmptyState isCompact title="No visits yet" description="Confirmed visits from the counter appear here." />
      ) : (
        <Table
          density="compact"
          idKey="id"
          data={a.data.visits}
          columns={[
            { key: 'created_at', header: 'When', renderCell: (r: any) => when(r.created_at) },
            { key: 'card_tail', header: 'Card', renderCell: (r: any) => `ends ${r.card_tail}` },
            { key: 'staff_name', header: 'Staff' },
            { key: 'status', header: 'Status', renderCell: (r: any) => (r.status === 'reversed' ? <Badge label="Undone" variant="warning" /> : <Badge label="Stamped" variant="success" />) },
            { key: 'actions', header: '', renderCell: (r: any) => (r.status === 'recorded' ? <Button label="Undo" size="sm" variant="destructive" onClick={() => setTarget({ kind: 'visit', id: r.id })} /> : null) },
          ]}
        />
      )}
      <Heading level={2}>Rewards</Heading>
      {a.data.redemptions.length === 0 ? (
        <EmptyState isCompact title="No rewards redeemed yet" description="When a full card is redeemed it's logged here, once." />
      ) : (
        <Table
          density="compact"
          idKey="id"
          data={a.data.redemptions}
          columns={[
            { key: 'created_at', header: 'When', renderCell: (r: any) => when(r.created_at) },
            { key: 'card_tail', header: 'Card', renderCell: (r: any) => `ends ${r.card_tail}` },
            { key: 'reward_text', header: 'Reward' },
            { key: 'staff_name', header: 'Staff' },
            { key: 'status', header: 'Status', renderCell: (r: any) => (r.status === 'reversed' ? <Badge label="Reversed" variant="warning" /> : <Badge label="Redeemed" variant="success" />) },
            { key: 'actions', header: '', renderCell: (r: any) => (r.status === 'redeemed' ? <Button label="Reverse" size="sm" variant="destructive" onClick={() => setTarget({ kind: 'redemption', id: r.id })} /> : null) },
          ]}
        />
      )}
      <ErrorNote error={error} />
      <AlertDialog
        isOpen={Boolean(target)}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target?.kind === 'visit' ? 'Undo this paid visit?' : 'Reverse this reward?'}
        description={target?.kind === 'visit' ? 'Removes one stamp. If that stamp was already used for a reward, reverse the reward first.' : 'Puts the stamps back on the card, as if the reward was never redeemed.'}
        actionLabel={target?.kind === 'visit' ? 'Undo visit' : 'Reverse reward'}
        actionVariant="destructive"
        onAction={async () => {
          if (!target) return;
          setError(null);
          try {
            await api('POST', `/api/t/${tid}/${target.kind === 'visit' ? 'visits' : 'redemptions'}/${target.id}/reverse`, { reason: 'Owner correction' });
          } catch (e) {
            setError((e as Error).message);
          }
          setTarget(null);
          await a.reload();
        }}
      />
    </div>
  );
}

function AuditTab({ tid }: { tid: string }) {
  const a = useLoad(() => api<{ events: any[] }>('GET', `/api/t/${tid}/audit`), [tid]);
  if (!a.data) return a.error ? <ErrorNote error={a.error} onRetry={a.reload} /> : <Skeleton height={240} />;
  return (
    <Table
      density="compact"
      idKey="id"
      data={a.data.events}
      columns={[
        { key: 'created_at', header: 'When', renderCell: (r: any) => new Date(r.created_at).toLocaleString('en-IE', { dateStyle: 'short', timeStyle: 'medium' }) },
        { key: 'actor', header: 'Who', renderCell: (r: any) => r.actor_name ?? (r.actor_role === 'customer' ? 'Customer' : 'System') },
        { key: 'action', header: 'What', renderCell: (r: any) => <code className="hp-mono">{r.action}</code> },
        { key: 'subject_type', header: 'On' },
      ]}
    />
  );
}

function DataTab({ tid }: { tid: string }) {
  const { config } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const download = async (fmt: 'json' | 'csv') => {
    const r = await fetch(`/api/t/${tid}/export${fmt === 'csv' ? '?format=csv' : ''}`, { credentials: 'same-origin' });
    if (!r.ok) return setMsg('Export failed. Try again.');
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = fmt === 'csv' ? 'huhperks-visits.csv' : 'huhperks-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="hp-datatab">
      <section>
        <Heading level={2}>Export</Heading>
        <Text as="p" color="secondary">
          Your shop's records: card versions, visits, rewards and the audit log. Customer cards appear only by their last four characters.
        </Text>
        <div className="hp-row">
          <Button label="Download everything (JSON)" onClick={() => void download('json')} />
          <Button label="Download visits (CSV)" onClick={() => void download('csv')} />
        </div>
      </section>
      <section>
        <Heading level={2}>Account</Heading>
        <Text as="p" color="secondary">
          Plan: free pilot. There is no billing and nothing to pay. To close your shop's account or ask for deletion, email the HuhPerks team (see the privacy notice).
        </Text>
      </section>
      {config && config.env !== 'production' && config.walletMode === 'mock' && (
        <section>
          <Heading level={2}>Rehearse a Wallet outage (test only)</Heading>
          <Text as="p" color="secondary">
            Makes the next 3 simulated wallet updates fail, so you can see visits recorded while passes catch up.
          </Text>
          <Button
            label="Simulate 3 failures"
            clickAction={async () => {
              await api('POST', `/api/t/${tid}/dev/mock-wallet-faults`, { remaining: 3 });
              setMsg('The next 3 simulated wallet updates will fail, then recover.');
            }}
          />
        </section>
      )}
      {msg && <Banner status="info" title={msg} />}
    </div>
  );
}
